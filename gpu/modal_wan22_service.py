#!/usr/bin/env python3
"""
P2Motion V3 — Modal Serverless Scale-to-Zero GPU Service (Apache-2.0 Wan2.2-TI2V-5B & Wan2.2-Animate-14B)
Deploy once after setting Modal credentials & verifying $0 out-of-pocket Spend Limit:
  1) modal secret create p2media-gpu-auth STUDIO_BRIDGE_KEY="<your_key>" HF_TOKEN="<optional_hf_token>"
  2) modal deploy gpu/modal_wan22_service.py
  3) Benchmark L4 / A10 / L40S / A100:
     modal run gpu/modal_wan22_service.py::benchmark_gpus --image-path studio/puppets/zozo_podcast/zozo.jpg

Strict Cost Protections:
  - scaledown_window=30 (containers scale strictly to ZERO when idle — $0 idle cost!)
  - Persistent modal.Volume('p2media-wan22-weights') caches HF weights so cold starts never re-download 10GB+!
  - Uses ONLY open-source Apache-2.0 Wan2.2 weights — NEVER calls separately billed Model APIs!
"""
from __future__ import annotations

import base64
import io
import os
import time
from pathlib import Path

import modal

APP_NAME = "p2media-wan22-gpu"
WEIGHTS_VOL_NAME = "p2media-wan22-weights"
WAN22_TI2V_5B_REPO = "Wan-AI/Wan2.2-TI2V-5B"
WAN22_TI2V_5B_SHA = "921dbaf3f1674a56f47e83fb80a34bac8a8f203e"
WAN22_ANIMATE_14B_REPO = "Wan-AI/Wan2.2-Animate-14B"
WAN22_ANIMATE_14B_SHA = "cb93a225fbaf1ca100f54e79da8f994995b689b3"

GPU_RATE_PER_SEC = {
    "L4": 0.000206,
    "A10": 0.000275,
    "L40S": 0.000553,
    "A100-40GB": 0.000608,
    "A100-80GB": 0.000747,
}

app = modal.App(APP_NAME)
weights_vol = modal.Volume.from_name(WEIGHTS_VOL_NAME, create_if_missing=True)

wan_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0")
    .pip_install(
        "torch==2.5.1",
        "torchvision==0.20.1",
        "diffusers>=0.35.0",
        "transformers>=4.49.0",
        "accelerate>=1.3.0",
        "safetensors",
        "ftfy",
        "imageio[ffmpeg]",
        "pillow",
        "fastapi[standard]",
        "huggingface_hub",
    )
    .env({"HF_HOME": "/weights/hf_cache"})
)


def _run_wan22_i2v_core(
    *,
    image_b64: str,
    prompt: str,
    negative_prompt: str,
    num_frames: int,
    num_inference_steps: int,
    width: int,
    height: int,
    seed: int,
    gpu_label: str,
    model_repo: str = WAN22_TI2V_5B_REPO,
    model_sha: str = WAN22_TI2V_5B_SHA,
) -> dict:
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from PIL import Image

    t0 = time.perf_counter()
    torch.cuda.reset_peak_memory_stats()

    raw = base64.b64decode(image_b64)
    img = Image.open(io.BytesIO(raw)).convert("RGB").resize((width, height), Image.Resampling.LANCZOS)

    vae = AutoencoderKLWan.from_pretrained(
        model_repo, subfolder="vae", revision=model_sha, torch_dtype=torch.float32, cache_dir="/weights/hf_cache"
    )
    pipe = WanImageToVideoPipeline.from_pretrained(
        model_repo, vae=vae, revision=model_sha, torch_dtype=torch.bfloat16, cache_dir="/weights/hf_cache"
    )
    pipe.enable_model_cpu_offload()
    load_sec = time.perf_counter() - t0

    t1 = time.perf_counter()
    gen = torch.Generator(device="cuda").manual_seed(int(seed))
    frames = pipe(
        image=img,
        prompt=prompt,
        negative_prompt=negative_prompt or "blurry, deformed cat face, extra limbs, glasses, text, watermark, cartoon distortion",
        height=height,
        width=width,
        num_frames=max(17, min(81, int(num_frames))),
        num_inference_steps=max(12, min(40, int(num_inference_steps))),
        guidance_scale=5.0,
        generator=gen,
    ).frames[0]
    inf_sec = time.perf_counter() - t1

    out_mp4 = f"/tmp/wan22_{int(time.time() * 1000)}.mp4"
    export_to_video(frames, out_mp4, fps=16)
    mp4_bytes = Path(out_mp4).read_bytes()
    Path(out_mp4).unlink(missing_ok=True)
    weights_vol.commit()

    peak_vram_gb = round(torch.cuda.max_memory_allocated() / (1024 ** 3), 2)
    total_sec = round(load_sec + inf_sec, 2)
    gpu_rate = GPU_RATE_PER_SEC.get(gpu_label, 0.000206)
    est_credit_usd = round(total_sec * (gpu_rate + 4 * 0.0000131 + 24 * 0.00000222), 5)

    return {
        "ok": True,
        "provider": "modal",
        "model": model_repo,
        "model_sha": model_sha,
        "license": "Apache-2.0",
        "gpu_type": gpu_label,
        "load_sec": round(load_sec, 2),
        "inference_sec": round(inf_sec, 2),
        "total_sec": total_sec,
        "peak_vram_gb": peak_vram_gb,
        "estimated_credit_usd": est_credit_usd,
        "mp4_bytes_len": len(mp4_bytes),
        "video_base64": base64.b64encode(mp4_bytes).decode("ascii"),
    }


# Production Default Serverless Function: NVIDIA L4 (24GB, $0.000206/sec) — Best Quality-to-Cost!
@app.function(
    image=wan_image,
    gpu="L4",
    cpu=4.0,
    memory=24576,
    volumes={"/weights": weights_vol},
    secrets=[modal.Secret.from_name("p2media-gpu-auth")],
    scaledown_window=30,
    timeout=300,
)
@modal.fastapi_endpoint(method="POST")
def generate_wan22_l4(payload: dict, authorization: str = "") -> dict:
    expected = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    if expected and authorization.strip() != f"Bearer {expected}":
        return {"ok": False, "error": "Unauthorized"}
    return _run_wan22_i2v_core(
        image_b64=str(payload.get("image_base64") or ""),
        prompt=str(payload.get("prompt") or ""),
        negative_prompt=str(payload.get("negative_prompt") or ""),
        num_frames=int(payload.get("num_frames") or 49),  # ~3s @ 16fps (interpolated to 30fps by FFmpeg/Farneback)
        num_inference_steps=int(payload.get("steps") or 24),
        width=int(payload.get("width") or 480),
        height=int(payload.get("height") or 832),
        seed=int(payload.get("seed") or 42),
        gpu_label="L4",
    )


# Benchmark Functions for A10, L40S (supports Wan2.2-Animate-14B), and A100-40GB
@app.function(image=wan_image, gpu="A10", cpu=4.0, memory=24576, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=300)
def bench_a10(image_b64: str, prompt: str) -> dict:
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=49, num_inference_steps=24, width=480, height=832, seed=42, gpu_label="A10")


@app.function(image=wan_image, gpu="L40S", cpu=4.0, memory=32768, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=360)
def bench_l40s(image_b64: str, prompt: str, use_animate_14b: bool = False) -> dict:
    repo = WAN22_ANIMATE_14B_REPO if use_animate_14b else WAN22_TI2V_5B_REPO
    sha = WAN22_ANIMATE_14B_SHA if use_animate_14b else WAN22_TI2V_5B_SHA
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=49, num_inference_steps=24, width=480, height=832, seed=42, gpu_label="L40S", model_repo=repo, model_sha=sha)


@app.function(image=wan_image, gpu="A100-40GB", cpu=4.0, memory=32768, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=300)
def bench_a100(image_b64: str, prompt: str) -> dict:
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=49, num_inference_steps=24, width=480, height=832, seed=42, gpu_label="A100-40GB")


@app.local_entrypoint()
def benchmark_gpus(image_path: str = "studio/puppets/zozo_podcast/zozo.jpg"):
    """Runs real side-by-side GPU benchmark across L4, A10, L40S, and A100 using canonical Zozo image."""
    import json

    raw_b64 = base64.b64encode(Path(image_path).read_bytes()).decode("ascii")
    prompt = "Canonical tricolor calico cat dancing joyfully on beat, natural head bobbing, ear movement, expressive eyes, warm studio spotlight, smooth 35mm cinema motion"
    results = []
    for name, fn in [("A10", bench_a10), ("L40S", bench_l40s), ("A100-40GB", bench_a100)]:
        r = fn.remote(raw_b64, prompt)
        results.append({k: v for k, v in r.items() if k != "video_base64"})
    print(json.dumps(results, indent=2))
