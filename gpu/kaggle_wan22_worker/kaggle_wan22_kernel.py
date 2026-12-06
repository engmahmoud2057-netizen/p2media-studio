#!/usr/bin/env python3
"""
P2Motion V3 — Kaggle Free Cloud GPU Worker (30 GPU hrs/week = ~120 hrs/month of 2x NVIDIA T4 32GB VRAM, $0, NO CARD!)
Runs Apache-2.0 Wan-AI/Wan2.2-TI2V-5B-Diffusers on Kaggle's free GPU accelerator when pushed by GitHub Actions
via `kaggle kernels push`, exporting `p2media_wan22_out.mp4` for `kaggle kernels output`.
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
            sys.executable, "-m", "pip", "install", "-q",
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

    model_repo = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
    model_sha = "b8fff7315c768468a5333511427288870b2e9635"

    raw = base64.b64decode(JOB["image_base64"])
    img = Image.open(io.BytesIO(raw)).convert("RGB").resize((480, 832), Image.Resampling.LANCZOS)

    vae = AutoencoderKLWan.from_pretrained(model_repo, subfolder="vae", revision=model_sha, torch_dtype=torch.float32)
    pipe = WanImageToVideoPipeline.from_pretrained(model_repo, vae=vae, revision=model_sha, torch_dtype=torch.float16)
    pipe.enable_model_cpu_offload()

    dur = float(JOB.get("duration_sec") or 3.5)
    nf = max(17, min(73, ((int(dur * 24) - 1) // 4) * 4 + 1))
    gen = torch.Generator(device="cuda").manual_seed(42 + int(JOB.get("scene_index") or 0))
    frames = pipe(
        image=img,
        prompt=str(JOB.get("prompt") or "natural expressive cat animation, smooth cinema camera"),
        negative_prompt="blurry, static frozen frame, deformed cat face, extra limbs, glasses, text, watermark",
        height=832,
        width=480,
        num_frames=nf,
        num_inference_steps=20,
        guidance_scale=5.0,
        generator=gen,
    ).frames[0]

    out_mp4 = Path("p2media_wan22_out.mp4")
    export_to_video(frames, str(out_mp4), fps=24)
    meta = {
        "ok": True,
        "provider": "kaggle_t4x2",
        "model": model_repo,
        "license": "apache-2.0",
        "elapsed_sec": round(time.perf_counter() - t0, 2),
        "peak_vram_gb": round(torch.cuda.max_memory_allocated() / (1024 ** 3), 2) if torch.cuda.is_available() else 0.0,
        "size_kb": round(out_mp4.stat().st_size / 1024, 1),
    }
    Path("p2media_wan22_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print("[KAGGLE WAN2.2 DONE]", json.dumps(meta))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
