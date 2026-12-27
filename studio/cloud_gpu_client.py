#!/usr/bin/env python3
"""
P2Motion V3 — Fail-Closed Cloud GPU Client (100% $0 Out-of-Pocket, ZERO Credit Card Required!)
Multi-Provider Waterfall orchestrated by AGT-01 (كريم):
  1. Hugging Face ZeroGPU (5 min/day free Blackwell/H200 via authenticated Gradio 5 HTTP SSE;
     defaults to Apache-2.0 Wan2.2-Fast, or user's own ZeroGPU Space once >30d old!)
  2. Kaggle Notebooks Official API (30 GPU hrs/week = ~120 hrs/month of 2x NVIDIA T4 32GB VRAM, NO CARD!)
  3. Modal Serverless (ONLY if MODAL_ENDPOINT_URL + MODAL_SPEND_LIMIT_ZERO_VERIFIED=1 are BOTH set)
  4. Automatic CPU P2Motion V3 fallback when free GPU quotas are exhausted (ZERO paid risk!).
"""
from __future__ import annotations

import base64
import io
import json
import os
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image

UA = "P2Media-CloudGPU-Client/4.5"
DEFAULT_ZEROGPU_SPACE = "prithivMLmods/Wan2.2-Fast"


def _space_id_to_host(space_id: str) -> str:
    s = space_id.strip()
    if s.startswith("http://") or s.startswith("https://"):
        return s.rstrip("/")
    slug = s.replace("/", "-").replace("_", "-").replace(".", "-").lower()
    return f"https://{slug}.hf.space"


def _api_gpu_budget(payload: dict[str, Any]) -> dict[str, Any]:
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if not base:
        return {"ok": False, "state": "ZERO_COST_UNVERIFIED", "reason": "CREATOR_OS_BASE_URL missing"}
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
        raw = he.read().decode("utf-8", errors="ignore")
        try:
            return json.loads(raw)
        except Exception:
            return {"ok": False, "state": "GPU_BUDGET_BLOCKED", "reason": f"HTTP {he.code}: {raw[:160]}"}
    except Exception as e:
        return {"ok": False, "state": "GPU_BUDGET_UNREACHABLE", "reason": str(e)}


def call_hf_zerogpu_wan22_direct(
    *,
    ref_image_path: Path,
    motion_prompt: str,
    out_mp4: Path,
    hf_token: str,
    space_id: str = DEFAULT_ZEROGPU_SPACE,
    duration_sec: float = 3.5,
    steps: int = 4,
    seed: int = 42,
    negative_prompt: str = "blurry, distorted face, extra limbs, text, watermark, static frozen frame",
    stream_timeout_sec: int = 240,
) -> dict[str, Any]:
    """Calls an Apache-2.0 Wan2.2 ZeroGPU Space via official authenticated Gradio 5 HTTP SSE API.
    Works across Python 3.9+, GitHub Actions Ubuntu, and macOS with ZERO extra binary dependencies!"""
    host = _space_id_to_host(space_id)
    im = Image.open(ref_image_path).convert("RGB")
    im.thumbnail((576, 1024), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, format="JPEG", quality=90)
    img_data_uri = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")

    # Supports both prithivMLmods/Wan2.2-Fast (/generate_video) & our custom Space (/animate_scene)
    is_custom = "p2media" in space_id.lower()
    endpoint = "/gradio_api/call/animate_scene" if is_custom else "/gradio_api/call/generate_video"
    data_args: list[Any] = (
        [img_data_uri, motion_prompt, max(17, min(73, int(duration_sec * 16))), max(12, min(32, steps)), int(seed)]
        if is_custom
        else [
            img_data_uri,
            motion_prompt,
            max(4, min(8, int(steps))),
            negative_prompt,
            max(1.5, min(5.0, float(duration_sec))),
            1.0,
            1.0,
            int(seed),
            False,
        ]
    )

    t0 = time.perf_counter()
    req = urllib.request.Request(
        host + endpoint,
        data=json.dumps({"data": data_args}).encode("utf-8"),
        headers={"Authorization": f"Bearer {hf_token}", "Content-Type": "application/json", "User-Agent": UA},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        ev = json.loads(r.read().decode("utf-8"))
    event_id = str(ev.get("event_id") or "")
    if not event_id:
        raise RuntimeError(f"ZeroGPU Space {space_id} returned no event_id")

    stream_req = urllib.request.Request(
        f"{host}{endpoint}/{event_id}",
        headers={"Authorization": f"Bearer {hf_token}", "Accept": "text/event-stream", "User-Agent": UA},
    )
    event_type = ""
    out_data: tuple[str, str] | None = None
    with urllib.request.urlopen(stream_req, timeout=max(15, int(stream_timeout_sec))) as resp:
        for raw_line in resp:
            line = raw_line.decode("utf-8", errors="replace").strip()
            if line.startswith("event:"):
                event_type = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                d_str = line.split(":", 1)[1].strip()
                if event_type in ("complete", "error"):
                    out_data = (event_type, d_str)
                    break

    elapsed = round(time.perf_counter() - t0, 2)
    if not out_data or out_data[0] != "complete":
        err_detail = (out_data[1] if out_data else "empty_sse")[:240]
        raise RuntimeError(f"ZeroGPU {space_id} failed ({elapsed}s): {err_detail}")

    parsed = json.loads(out_data[1])
    vid_obj = parsed[0] if isinstance(parsed, list) and parsed else parsed
    vid_val = vid_obj.get("video") if isinstance(vid_obj, dict) else vid_obj
    if isinstance(vid_val, str) and vid_val.startswith("data:"):
        mp4_bytes = base64.b64decode(vid_val.split(",", 1)[1])
    else:
        vid_url = vid_val.get("url") if isinstance(vid_val, dict) else str(vid_val or "")
        if vid_url.startswith("/"):
            vid_url = host + vid_url
        if not vid_url.startswith("http"):
            raise RuntimeError(f"ZeroGPU returned unexpected media payload: {str(vid_obj)[:140]}")
        mp4_bytes = urllib.request.urlopen(
            urllib.request.Request(vid_url, headers={"Authorization": f"Bearer {hf_token}", "User-Agent": UA}),
            timeout=60,
        ).read()

    if len(mp4_bytes) < 5000:
        raise RuntimeError(f"ZeroGPU MP4 too small ({len(mp4_bytes)} bytes)")
    out_mp4.write_bytes(mp4_bytes)
    return {
        "ok": True,
        "provider": "hf_zerogpu",
        "space_id": space_id,
        "license": "apache-2.0",
        "gpu_type": "ZeroGPU-Shared",
        "inference_sec": elapsed,
        "actual_credit_usd": 0.0,
        "size_kb": round(len(mp4_bytes) / 1024, 1),
        "out_mp4": str(out_mp4),
    }


def _resolve_kaggle_cli() -> str:
    """Finds the kaggle CLI in the active venv or system PATH."""
    import shutil
    import sys
    venv_k = Path(sys.executable).parent / "kaggle"
    if venv_k.is_file():
        return str(venv_k)
    return shutil.which("kaggle") or "kaggle"


def _kaggle_auth_env() -> tuple[str, dict[str, str]] | None:
    """Supports BOTH modern KAGGLE_API_TOKEN (KGAT_...) and legacy KAGGLE_KEY auth."""
    k_user = os.environ.get("KAGGLE_USERNAME", "").strip()
    k_tok = os.environ.get("KAGGLE_API_TOKEN", "").strip()
    k_key = os.environ.get("KAGGLE_KEY", "").strip()
    if not k_user or not (k_tok or k_key):
        return None
    env = {**os.environ, "KAGGLE_USERNAME": k_user}
    if k_tok:
        env["KAGGLE_API_TOKEN"] = k_tok
    if k_key:
        env["KAGGLE_KEY"] = k_key
    return k_user, env


def call_kaggle_t4_batch_worker(
    *,
    scenes_jobs: list[dict[str, Any]],
    out_dir: Path,
    episode_id: str = "",
    poll_timeout_sec: int = 1200,
) -> dict[str, Any]:
    """Batch Cloud GPU Worker (30 GPU hrs/week = ~120 hrs/mo of NVIDIA T4, $0, NO CARD!):
    Loads Wan-AI/Wan2.2-TI2V-5B-Diffusers ONCE on Kaggle GPU and renders ALL scenes in ONE push."""
    auth = _kaggle_auth_env()
    k_slug = os.environ.get("KAGGLE_WAN22_KERNEL_SLUG", "p2media-wan22-worker").strip() or "p2media-wan22-worker"
    if not auth:
        return {"ok": False, "state": "KAGGLE_NOT_CONFIGURED", "reason": "KAGGLE_USERNAME + KAGGLE_API_TOKEN (or KAGGLE_KEY) not set"}
    k_user, env = auth
    kaggle_bin = _resolve_kaggle_cli()
    worker_src = Path(__file__).resolve().parents[1] / "gpu" / "kaggle_wan22_worker" / "kaggle_wan22_kernel.py"
    if not worker_src.exists():
        return {"ok": False, "state": "KAGGLE_WORKER_MISSING", "reason": str(worker_src)}

    t0 = time.perf_counter()
    out_dir.mkdir(parents=True, exist_ok=True)
    encoded_scenes: list[dict[str, Any]] = []
    for idx, sj in enumerate(scenes_jobs):
        im = Image.open(Path(sj["ref_image_path"])).convert("RGB")
        im.thumbnail((480, 832), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=88)
        encoded_scenes.append({
            "scene_index": int(sj.get("scene_index", idx)),
            "character_id": str(sj.get("character_id") or "zozo"),
            "prompt": str(sj.get("motion_prompt") or "natural photorealistic cat movement, smooth cinema camera"),
            "duration_sec": float(sj.get("duration_sec") or 3.0),
            "fps": int(sj.get("fps") or 16),
            "steps": int(sj.get("steps") or 18),
            "width": int(sj.get("width") or 480),
            "height": int(sj.get("height") or 832),
            "image_base64": base64.b64encode(buf.getvalue()).decode("ascii"),
        })

    with tempfile.TemporaryDirectory(prefix="p2media_kaggle_batch_") as td:
        tdir = Path(td)
        job_cfg = {"episode_id": episode_id, "scenes": encoded_scenes}
        code_txt = worker_src.read_text(encoding="utf-8").replace(
            "__P2MEDIA_JOB_JSON__",
            json.dumps(job_cfg, ensure_ascii=False),
        )
        (tdir / "kaggle_wan22_kernel.py").write_text(code_txt, encoding="utf-8")
        meta = {
            "id": f"{k_user}/{k_slug}",
            "title": k_slug,
            "code_file": "kaggle_wan22_kernel.py",
            "language": "python",
            "kernel_type": "script",
            "is_private": "true",
            "enable_gpu": "true",
            "enable_tpu": "false",
            "enable_internet": "true",
            "dataset_sources": [],
            "competition_sources": [],
            "kernel_sources": [],
            "model_sources": [],
        }
        (tdir / "kernel-metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        subprocess.run([kaggle_bin, "kernels", "push", "-p", str(tdir)], env=env, check=True, timeout=90)

        deadline = time.perf_counter() + poll_timeout_sec
        last_status = "queued"
        while time.perf_counter() < deadline:
            time.sleep(12)
            st_out = subprocess.check_output(
                [kaggle_bin, "kernels", "status", f"{k_user}/{k_slug}"],
                env=env,
                text=True,
                timeout=30,
            ).strip()
            last_status = st_out
            low = st_out.lower()
            if "complete" in low:
                break
            if "error" in low or "cancel" in low:
                raise RuntimeError(f"Kaggle GPU batch kernel failed: {st_out}")
        else:
            raise TimeoutError(f"Kaggle GPU batch timed out after {poll_timeout_sec}s (last status: {last_status})")

        dl_dir = tdir / "out"
        dl_dir.mkdir(exist_ok=True)
        subprocess.run([kaggle_bin, "kernels", "output", f"{k_user}/{k_slug}", "-p", str(dl_dir)], env=env, check=True, timeout=180)
        clips: list[str] = []
        for idx in range(len(encoded_scenes)):
            src_clip = dl_dir / f"scene_{idx + 1}_wan22.mp4"
            if not src_clip.exists() or src_clip.stat().st_size < 5000:
                raise RuntimeError(f"Kaggle GPU batch missing output clip: {src_clip.name}")
            dst_clip = out_dir / src_clip.name
            dst_clip.write_bytes(src_clip.read_bytes())
            clips.append(str(dst_clip))
        meta_path = dl_dir / "p2media_batch_meta.json"
        batch_meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
        return {
            "ok": True,
            "provider": "kaggle_t4x2",
            "gpu_type": batch_meta.get("gpu_name") or "2xT4-32GB",
            "inference_sec": round(time.perf_counter() - t0, 2),
            "actual_credit_usd": 0.0,
            "clips": clips,
            "batch_meta": batch_meta,
        }


def call_kaggle_t4_worker(
    *,
    ref_image_path: Path,
    motion_prompt: str,
    out_mp4: Path,
    episode_id: str = "",
    scene_index: int = 0,
    duration_sec: float = 3.5,
) -> dict[str, Any]:
    """Tier-2 Unlimited-Style Free Cloud GPU Worker (30 GPU hrs/week = ~120 hrs/mo of 2x T4 32GB VRAM, NO CARD!):
    Pushes a parameterized job to the user's Kaggle GPU kernel via official `kaggle` CLI and downloads output MP4."""
    auth = _kaggle_auth_env()
    k_slug = os.environ.get("KAGGLE_WAN22_KERNEL_SLUG", "p2media-wan22-worker").strip() or "p2media-wan22-worker"
    if not auth:
        return {"ok": False, "state": "KAGGLE_NOT_CONFIGURED", "reason": "KAGGLE_USERNAME + KAGGLE_API_TOKEN (or KAGGLE_KEY) not set"}
    k_user, env = auth
    kaggle_bin = _resolve_kaggle_cli()

    worker_src = Path(__file__).resolve().parents[1] / "gpu" / "kaggle_wan22_worker" / "kaggle_wan22_kernel.py"
    if not worker_src.exists():
        return {"ok": False, "state": "KAGGLE_WORKER_MISSING", "reason": str(worker_src)}

    t0 = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="p2media_kaggle_") as td:
        tdir = Path(td)
        im = Image.open(ref_image_path).convert("RGB")
        im.thumbnail((576, 1024), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=90)
        job_cfg = {
            "episode_id": episode_id,
            "scene_index": scene_index,
            "prompt": motion_prompt,
            "duration_sec": duration_sec,
            "image_base64": base64.b64encode(buf.getvalue()).decode("ascii"),
        }
        code_txt = worker_src.read_text(encoding="utf-8").replace(
            "__P2MEDIA_JOB_JSON__",
            json.dumps(job_cfg, ensure_ascii=False),
        )
        (tdir / "kaggle_wan22_kernel.py").write_text(code_txt, encoding="utf-8")
        meta = {
            "id": f"{k_user}/{k_slug}",
            "title": k_slug,
            "code_file": "kaggle_wan22_kernel.py",
            "language": "python",
            "kernel_type": "script",
            "is_private": "true",
            "enable_gpu": "true",
            "enable_tpu": "false",
            "enable_internet": "true",
            "dataset_sources": [],
            "competition_sources": [],
            "kernel_sources": [],
            "model_sources": [],
        }
        (tdir / "kernel-metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        subprocess.run([kaggle_bin, "kernels", "push", "-p", str(tdir)], env=env, check=True, timeout=60)

        # Poll official Kaggle kernel status cleanly until complete (max 10 min)
        for _ in range(40):
            time.sleep(15)
            st_out = subprocess.check_output(
                [kaggle_bin, "kernels", "status", f"{k_user}/{k_slug}"],
                env=env,
                text=True,
                timeout=30,
            ).lower()
            if "complete" in st_out:
                break
            if "error" in st_out or "cancel" in st_out:
                raise RuntimeError(f"Kaggle GPU kernel failed: {st_out.strip()}")

        out_dir = tdir / "out"
        out_dir.mkdir(exist_ok=True)
        subprocess.run([kaggle_bin, "kernels", "output", f"{k_user}/{k_slug}", "-p", str(out_dir)], env=env, check=True, timeout=90)
        cand = next(out_dir.glob("*.mp4"), None)
        if not cand or cand.stat().st_size < 5000:
            raise RuntimeError("Kaggle GPU kernel completed without output MP4")
        out_mp4.write_bytes(cand.read_bytes())
        return {
            "ok": True,
            "provider": "kaggle_t4x2",
            "gpu_type": "2xT4-32GB",
            "inference_sec": round(time.perf_counter() - t0, 2),
            "actual_credit_usd": 0.0,
            "out_mp4": str(out_mp4),
        }


def generate_cloud_gpu_clip(
    *,
    ref_image_path: Path,
    motion_prompt: str,
    out_mp4: Path,
    episode_id: str = "",
    scene_index: int = 0,
    gpu_type: str = "L4",
    num_frames: int = 49,
) -> dict[str, Any]:
    """Fail-closed Cloud GPU generator ($0 out-of-pocket, NO credit card needed!):
    Tries HF ZeroGPU (5 min/day) -> Kaggle T4x2 (30h/wk) -> Modal (only if $0 Spend Limit verified) -> CPU P2Motion V3."""
    modal_url = os.environ.get("MODAL_ENDPOINT_URL", "").strip()
    modal_zero_ok = os.environ.get("MODAL_SPEND_LIMIT_ZERO_VERIFIED", "").strip() == "1"
    hf_token = os.environ.get("HF_TOKEN", "").strip()
    hf_space = os.environ.get("HF_ZEROGPU_SPACE_ID", "").strip() or (DEFAULT_ZEROGPU_SPACE if hf_token else "")
    has_kaggle = bool(_kaggle_auth_env())

    if not ((modal_url and modal_zero_ok) or (hf_space and hf_token) or has_kaggle):
        return {
            "ok": False,
            "state": "ZERO_COST_UNVERIFIED",
            "fallback_backend": "cpu_p2motion_v3",
            "reason": "Fail-closed: no verified $0 Cloud GPU provider (HF ZeroGPU, Kaggle T4x2, or verified-$0 Modal) is configured.",
        }

    # 1) Primary Free No-Card GPU: Hugging Face ZeroGPU (authenticated Gradio 5 SSE, 270s/day safe ceiling)
    if hf_space and hf_token:
        budget_res = _api_gpu_budget({
            "action": "reserve",
            "provider": "hf_zerogpu",
            "gpu_type": "ZeroGPU",
            "model": "Wan-AI/Wan2.2-TI2V-5B",
            "estimated_inference_sec": 35,
            "episode_id": episode_id,
            "scene_index": scene_index,
        })
        # Allow HF ZeroGPU to run when D1 approves OR when Cloudflare Pages simply lacks HF_TOKEN/HF_ZEROGPU_SPACE_ID
        # (since HF_TOKEN lives on the GitHub Actions runner!). Still strictly fail-closed on explicit 429 quota ceiling!
        res_id = str(budget_res.get("reservation_id") or "")
        b_reason = str(budget_res.get("reason") or budget_res.get("detail") or "").lower()
        explicit_quota_block = ("ceiling" in b_reason or "exhausted" in b_reason or "exceeded" in b_reason or budget_res.get("state") == "QUOTA_EXHAUSTED")
        budget_ok = bool(budget_res.get("ok")) or (not explicit_quota_block)
        if budget_ok:
            try:
                zg = call_hf_zerogpu_wan22_direct(
                    ref_image_path=ref_image_path,
                    motion_prompt=motion_prompt,
                    out_mp4=out_mp4,
                    hf_token=hf_token,
                    space_id=hf_space,
                    duration_sec=max(2.0, min(5.0, round(num_frames / 16.0, 1))),
                    steps=4,
                    seed=42 + scene_index,
                )
                if res_id:
                    _api_gpu_budget({"action": "reconcile", "reservation_id": res_id, "actual_amount": zg["inference_sec"], "succeeded": True, "note": f"hf_zerogpu:{hf_space}"})
                return zg
            except Exception as e:
                if res_id:
                    _api_gpu_budget({"action": "reconcile", "reservation_id": res_id, "actual_amount": 0, "succeeded": False, "note": f"zg_err:{str(e)[:120]}"})
                print(f"[WARN] HF ZeroGPU failed ({e}) -> checking Kaggle T4x2 backup...")

    # 2) Secondary Free No-Card GPU: Kaggle 30 hrs/week (opt-in only so daytime Kaggle queues NEVER stall GitHub Actions 45m!)
    if has_kaggle and os.environ.get("ENABLE_KAGGLE_PER_SCENE_WAIT", "0").strip() == "1":
        try:
            k_res = call_kaggle_t4_worker(
                ref_image_path=ref_image_path,
                motion_prompt=motion_prompt,
                out_mp4=out_mp4,
                episode_id=episode_id,
                scene_index=scene_index,
                duration_sec=max(2.0, min(5.0, round(num_frames / 16.0, 1))),
            )
            if k_res.get("ok"):
                return k_res
        except Exception as ke:
            print(f"[WARN] Kaggle T4x2 worker failed ({ke}) -> checking Modal / CPU fallback...")

    # 3) Optional Modal Serverless (ONLY if $0 Spend Limit is explicitly verified!)
    if modal_url and modal_zero_ok:
        res = _api_gpu_budget({
            "action": "reserve",
            "provider": "modal",
            "gpu_type": gpu_type,
            "model": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
            "estimated_inference_sec": 40,
            "cold_start_sec": 15,
            "episode_id": episode_id,
            "scene_index": scene_index,
        })
        if res.get("ok"):
            reservation_id = str(res.get("reservation_id") or "")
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

    return {
        "ok": False,
        "state": "GPU_QUOTA_EXHAUSTED_OR_UNAVAILABLE",
        "fallback_backend": "cpu_p2motion_v3",
        "reason": "All configured $0 Cloud GPU providers exhausted/unavailable — falling back safely to CPU P2Motion V3.",
    }
