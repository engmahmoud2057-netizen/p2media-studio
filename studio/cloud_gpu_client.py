#!/usr/bin/env python3
"""
P2Motion V3 — Cloud GPU Client (Fail-Closed $0 Out-of-Pocket Integration for GitHub Actions)
Coordinates with AGT-01 (/api/gpu-budget) before & after EVERY remote GPU call:
  1) Reserve budget atomically in Cloudflare D1 ($25/mo Modal ceiling w/ $5 reserve, $0 spend limit verified; or ZeroGPU 270s/day).
  2) Call Modal Serverless L4/A10/L40S endpoint OR HF ZeroGPU Space via authenticated Gradio API.
  3) Reconcile exact GPU seconds/USD in D1 (or release reservation cleanly on error!).
  4) Fail closed cleanly to CPU P2Motion V3 whenever zero-cost execution cannot be verified (NEVER paid!).
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

UA = "P2Motion-V3-CloudGPU/1.0"


def _api_gpu_budget(payload: dict[str, Any]) -> dict[str, Any]:
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if not base:
        return {"ok": False, "state": "NO_BRIDGE_URL", "fallback_backend": "cpu_p2motion_v3"}
    hdrs = {"Content-Type": "application/json", "User-Agent": UA}
    if key:
        hdrs["Authorization"] = f"Bearer {key}"
    req = urllib.request.Request(
        f"{base}/api/gpu-budget",
        data=json.dumps(payload).encode("utf-8"),
        headers=hdrs,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as he:
        try:
            return json.loads(he.read().decode("utf-8"))
        except Exception:
            return {"ok": False, "state": f"HTTP_{he.code}", "fallback_backend": "cpu_p2motion_v3"}
    except Exception as e:
        return {"ok": False, "state": f"NET_ERR:{e}", "fallback_backend": "cpu_p2motion_v3"}


def generate_cloud_gpu_clip(
    *,
    ref_image_path: Path,
    motion_prompt: str,
    out_mp4: Path,
    episode_id: str = "",
    scene_index: int = -1,
    gpu_type: str = "L4",
    num_frames: int = 49,
) -> dict[str, Any]:
    """Attempts verified $0 remote GPU animation (Modal -> HF ZeroGPU), failing closed to CPU P2Motion V3."""
    modal_url = os.environ.get("MODAL_ENDPOINT_URL", "").strip()
    modal_zero_ok = os.environ.get("MODAL_SPEND_LIMIT_ZERO_VERIFIED", "").strip() == "1"
    hf_space = os.environ.get("HF_ZEROGPU_SPACE_ID", "").strip()
    hf_token = os.environ.get("HF_TOKEN", "").strip()

    if not ((modal_url and modal_zero_ok) or (hf_space and hf_token)):
        return {
            "ok": False,
            "state": "ZERO_COST_UNVERIFIED",
            "fallback_backend": "cpu_p2motion_v3",
            "reason": "Fail-closed: neither MODAL_ENDPOINT_URL+MODAL_SPEND_LIMIT_ZERO_VERIFIED=1 nor HF_ZEROGPU_SPACE_ID+HF_TOKEN is configured.",
        }

    # 1) Atomic reservation through AGT-01 GPU Resource Manager
    res = _api_gpu_budget({
        "action": "reserve",
        "provider": "auto",
        "gpu_type": gpu_type,
        "model": "Wan-AI/Wan2.2-TI2V-5B",
        "estimated_inference_sec": 40,
        "cold_start_sec": 15,
        "episode_id": episode_id,
        "scene_index": scene_index,
    })
    if not res.get("ok"):
        return {
            "ok": False,
            "state": str(res.get("state") or "GPU_BUDGET_BLOCKED"),
            "fallback_backend": "cpu_p2motion_v3",
            "reason": str(res.get("reason") or "AGT-01 GPU budget guard blocked remote GPU call."),
        }

    reservation_id = str(res.get("reservation_id") or "")
    provider = str(res.get("provider") or "modal")
    t0 = time.perf_counter()

    # 2A) Modal Serverless GPU Execution
    if provider == "modal" and modal_url:
        try:
            key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
            hdrs = {"Content-Type": "application/json", "User-Agent": UA}
            if key:
                hdrs["Authorization"] = f"Bearer {key}"
            body = {
                "image_base64": base64.b64encode(ref_image_path.read_bytes()).decode("ascii"),
                "prompt": motion_prompt,
                "num_frames": num_frames,
                "steps": 24,
                "width": 480,
                "height": 832,
                "_auth": f"Bearer {key}" if key else "",
            }
            req = urllib.request.Request(modal_url, data=json.dumps(body).encode("utf-8"), headers=hdrs, method="POST")
            with urllib.request.urlopen(req, timeout=240) as r:
                data = json.loads(r.read().decode("utf-8"))
            vid_b64 = str(data.get("video_base64") or "")
            if data.get("ok") and len(vid_b64) > 2000:
                out_mp4.write_bytes(base64.b64decode(vid_b64))
                act_usd = float(data.get("estimated_credit_usd") or 0.015)
                _api_gpu_budget({"action": "reconcile", "reservation_id": reservation_id, "actual_amount": act_usd, "succeeded": True, "note": f"modal_{gpu_type}"})
                return {
                    "ok": True,
                    "provider": "modal",
                    "gpu_type": data.get("gpu_type", gpu_type),
                    "inference_sec": data.get("inference_sec"),
                    "peak_vram_gb": data.get("peak_vram_gb"),
                    "actual_credit_usd": act_usd,
                    "out_mp4": str(out_mp4),
                }
            raise RuntimeError(str(data.get("error") or "Empty Modal response"))
        except Exception as e:
            _api_gpu_budget({"action": "reconcile", "reservation_id": reservation_id, "actual_amount": 0, "succeeded": False, "note": f"modal_err:{str(e)[:120]}"})
            return {"ok": False, "state": "MODAL_EXEC_FAILED", "fallback_backend": "cpu_p2motion_v3", "reason": str(e)}

    # 2B) Hugging Face ZeroGPU Gradio API Execution
    if provider == "hf_zerogpu" and hf_space and hf_token:
        try:
            from gradio_client import Client, handle_file  # type: ignore

            client = Client(hf_space, hf_token=hf_token)
            res_video, telemetry = client.predict(
                ref_image=handle_file(str(ref_image_path)),
                prompt=motion_prompt,
                num_frames=num_frames,
                steps=24,
                seed=42,
                api_name="/animate_scene",
            )
            vid_src = Path(res_video["video"] if isinstance(res_video, dict) else str(res_video))
            if vid_src.exists() and vid_src.stat().st_size > 2000:
                shutil.copy2(vid_src, out_mp4)
                elapsed = round(time.perf_counter() - t0, 1)
                _api_gpu_budget({"action": "reconcile", "reservation_id": reservation_id, "actual_amount": elapsed, "succeeded": True, "note": str(telemetry)[:120]})
                return {"ok": True, "provider": "hf_zerogpu", "elapsed_sec": elapsed, "telemetry": telemetry, "out_mp4": str(out_mp4)}
            raise RuntimeError("ZeroGPU returned empty video")
        except Exception as e:
            _api_gpu_budget({"action": "reconcile", "reservation_id": reservation_id, "actual_amount": 0, "succeeded": False, "note": f"zerogpu_err:{str(e)[:120]}"})
            return {"ok": False, "state": "ZEROGPU_EXEC_FAILED", "fallback_backend": "cpu_p2motion_v3", "reason": str(e)}

    _api_gpu_budget({"action": "reconcile", "reservation_id": reservation_id, "actual_amount": 0, "succeeded": False, "note": "provider_mismatch"})
    return {"ok": False, "state": "PROVIDER_UNAVAILABLE", "fallback_backend": "cpu_p2motion_v3"}
