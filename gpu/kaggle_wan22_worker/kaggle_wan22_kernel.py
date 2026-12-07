#!/usr/bin/env python3
"""
P2Motion V3 — Kaggle Free Cloud GPU Batch Worker (30 GPU hrs/week = ~120 hrs/month of NVIDIA T4/P100, $0, NO CARD!)
Loads Apache-2.0 Wan-AI/Wan2.2-TI2V-5B-Diffusers ONCE per push and animates an ENTIRE episode batch
(1..N scenes) sequentially, exporting `scene_{idx}_wan22.mp4` + `p2media_batch_meta.json`.
Also remains 100% backward-compatible with single-scene `JOB` payloads (exporting `p2media_wan22_out.mp4`).
"""
from __future__ import annotations

import base64
import io
import json
import subprocess
import sys
import time
from pathlib import Path

JOB = json.loads(r'''__P2MEDIA_JOB_JSON__''')


def ensure_deps() -> None:
    subprocess.run(
        [
            sys.executable, "-m", "pip", "install", "-q", "--upgrade",
            "diffusers>=0.35.1", "transformers>=4.49.0", "accelerate>=1.3.0",
            "safetensors", "sentencepiece", "protobuf", "ftfy", "imageio[ffmpeg]",
        ],
        check=True,
    )


def main() -> int:
    t0 = time.perf_counter()
    ensure_deps()
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from PIL import Image

    gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU_NONE"
    gpu_count = torch.cuda.device_count() if torch.cuda.is_available() else 0
    print(f"[KAGGLE GPU INIT] cuda={torch.cuda.is_available()} count={gpu_count} gpu0={gpu_name}", flush=True)
    if not torch.cuda.is_available():
        raise RuntimeError("Kaggle GPU accelerator not attached — refusing slow CPU fallback!")

    # Support fast T4-friendly Apache-2.0 models:
    # - Lightricks/LTX-Video (~4.5 GB, ~30-45s/clip on Kaggle T4) when model_family == "ltx_video"
    # - Wan-AI/Wan2.2-TI2V-5B-Diffusers (default cinematic fidelity)
    model_family = str(JOB.get("model_family") or "wan22").strip().lower()
    t_load = time.perf_counter()
    if model_family == "ltx_video":
        from diffusers import LTXImageToVideoPipeline
        model_repo = "Lightricks/LTX-Video"
        pipe = LTXImageToVideoPipeline.from_pretrained(model_repo, torch_dtype=torch.bfloat16)
        pipe.enable_model_cpu_offload()
        if hasattr(pipe.vae, "enable_tiling"):
            pipe.vae.enable_tiling()
    else:
        model_repo = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
        model_sha = "b8fff7315c768468a5333511427288870b2e9635"
        vae = AutoencoderKLWan.from_pretrained(model_repo, subfolder="vae", revision=model_sha, torch_dtype=torch.float32)
        pipe = WanImageToVideoPipeline.from_pretrained(model_repo, vae=vae, revision=model_sha, torch_dtype=torch.float16)
        pipe.enable_model_cpu_offload()
        if hasattr(pipe.vae, "enable_tiling"):
            pipe.vae.enable_tiling()
    load_sec = round(time.perf_counter() - t_load, 2)
    print(f"[KAGGLE {model_family.upper()} LOADED] {model_repo} in {load_sec}s", flush=True)

    # Support BOTH batch mode (`scenes: [...]`) and single-scene mode (`image_base64: ...`)
    scene_jobs = JOB.get("scenes") if isinstance(JOB.get("scenes"), list) else [JOB]
    is_batch = isinstance(JOB.get("scenes"), list)

    results = []
    for idx, sc in enumerate(scene_jobs):
        ts = time.perf_counter()
        raw = base64.b64decode(sc["image_base64"])
        # 480x832 (9:16 vertical native Wan2.2 aspect) — crisp, fast on T4 16GB VRAM!
        w_out = int(sc.get("width") or 480)
        h_out = int(sc.get("height") or 832)
        img = Image.open(io.BytesIO(raw)).convert("RGB").resize((w_out, h_out), Image.Resampling.LANCZOS)

        dur = float(sc.get("duration_sec") or 3.0)
        fps = int(sc.get("fps") or 16)
        # Wan2.2 requires num_frames = 4k + 1 (e.g. 49 frames @ 16fps = 3.06s!)
        nf = max(17, min(65, ((int(dur * fps) - 1) // 4) * 4 + 1))
        steps = int(sc.get("steps") or 18)
        seed = 42 + int(sc.get("scene_index", idx))
        gen = torch.Generator(device="cuda").manual_seed(seed)

        prompt = str(sc.get("prompt") or "natural expressive photorealistic live cat animation, subtle head movement, ears twitching, smooth cinema camera")
        neg = "cartoon, 3d render, pixar, anime, blurry, static frozen frame, deformed cat face, melted eyes, extra limbs, glasses, text, watermark"

        frames = pipe(
            image=img,
            prompt=prompt,
            negative_prompt=neg,
            height=h_out,
            width=w_out,
            num_frames=nf,
            num_inference_steps=steps,
            guidance_scale=5.0,
            generator=gen,
        ).frames[0]

        out_name = f"scene_{idx + 1}_wan22.mp4" if is_batch else "p2media_wan22_out.mp4"
        out_mp4 = Path(out_name)
        export_to_video(frames, str(out_mp4), fps=fps)
        sc_sec = round(time.perf_counter() - ts, 2)
        rec = {
            "scene_index": int(sc.get("scene_index", idx)),
            "character_id": str(sc.get("character_id") or "zozo"),
            "file": out_name,
            "num_frames": nf,
            "fps": fps,
            "elapsed_sec": sc_sec,
            "size_kb": round(out_mp4.stat().st_size / 1024, 1),
        }
        results.append(rec)
        print(f"[KAGGLE SCENE {idx+1}/{len(scene_jobs)} OK] {json.dumps(rec)}", flush=True)
        torch.cuda.empty_cache()

    meta = {
        "ok": True,
        "provider": "kaggle_t4x2",
        "gpu_name": gpu_name,
        "gpu_count": gpu_count,
        "model": model_repo,
        "license": "apache-2.0",
        "model_load_sec": load_sec,
        "total_elapsed_sec": round(time.perf_counter() - t0, 2),
        "peak_vram_gb": round(torch.cuda.max_memory_allocated() / (1024 ** 3), 2),
        "scenes_rendered": len(results),
        "results": results,
    }
    meta_name = "p2media_batch_meta.json" if is_batch else "p2media_wan22_meta.json"
    Path(meta_name).write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print("[KAGGLE WAN2.2 BATCH DONE]", json.dumps(meta), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
