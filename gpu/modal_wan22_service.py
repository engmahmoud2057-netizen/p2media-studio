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
WAN22_TI2V_5B_REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
WAN22_TI2V_5B_SHA = "b8fff7315c768468a5333511427288870b2e9635"
WAN22_I2V_14B_REPO = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
WAN22_I2V_14B_SHA = "596658fd9ca6b7b71d5057529bbf319ecbc61d74"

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
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "git")
    .pip_install(
        "torch==2.5.1",
        "torchvision==0.20.1",
        "diffusers>=0.35.1",
        "transformers>=4.49.0",
        "accelerate>=1.3.0",
        "safetensors",
        "sentencepiece",
        "protobuf",
        "ftfy",
        "imageio[ffmpeg]",
        "pillow",
        "fastapi[standard]",
        "huggingface_hub",
    )
    .env({"HF_HOME": "/weights/hf_cache"})
)

_PIPE_CACHE: dict[str, object] = {}


def _get_wan22_pipe(model_repo: str, model_sha: str, gpu_label: str):
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline

    cache_key = f"{model_repo}@{model_sha}"
    if cache_key in _PIPE_CACHE:
        return _PIPE_CACHE[cache_key], 0.0

    t0 = time.perf_counter()
    vae = AutoencoderKLWan.from_pretrained(
        model_repo, subfolder="vae", revision=model_sha, torch_dtype=torch.float32, cache_dir="/weights/hf_cache"
    )
    pipe = WanImageToVideoPipeline.from_pretrained(
        model_repo, vae=vae, revision=model_sha, torch_dtype=torch.bfloat16, cache_dir="/weights/hf_cache"
    )
    # On 40GB+ GPUs (L40S / A100) keep full 5B model on GPU for max speed; on 24GB (L4 / A10) use CPU offload!
    if gpu_label in ("L40S", "A100-40GB", "A100-80GB") and "5B" in model_repo:
        pipe.to("cuda")
    else:
        pipe.enable_model_cpu_offload()
    load_sec = time.perf_counter() - t0
    _PIPE_CACHE[cache_key] = pipe
    return pipe, load_sec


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
    from diffusers.utils import export_to_video
    from PIL import Image

    # Wan2.2 VAE + patchification requires width & height divisible by 32 and num_frames = 4k + 1
    w_aligned = max(256, (int(width) // 32) * 32)
    h_aligned = max(256, (int(height) // 32) * 32)
    nf = max(17, min(97, ((int(num_frames) - 1) // 4) * 4 + 1))

    torch.cuda.reset_peak_memory_stats()
    raw = base64.b64decode(image_b64)
    img = Image.open(io.BytesIO(raw)).convert("RGB").resize((w_aligned, h_aligned), Image.Resampling.LANCZOS)

    pipe, load_sec = _get_wan22_pipe(model_repo, model_sha, gpu_label)

    t1 = time.perf_counter()
    gen = torch.Generator(device="cuda").manual_seed(int(seed))
    frames = pipe(
        image=img,
        prompt=prompt,
        negative_prompt=negative_prompt or "blurry, static frozen image, deformed cat face, extra limbs, glasses, text, watermark, cartoon distortion",
        height=h_aligned,
        width=w_aligned,
        num_frames=nf,
        num_inference_steps=max(12, min(40, int(num_inference_steps))),
        guidance_scale=5.0,
        generator=gen,
    ).frames[0]
    inf_sec = time.perf_counter() - t1

    out_mp4 = f"/tmp/wan22_{int(time.time() * 1000)}.mp4"
    fps_native = 24 if "5B" in model_repo else 16
    export_to_video(frames, out_mp4, fps=fps_native)
    mp4_bytes = Path(out_mp4).read_bytes()
    Path(out_mp4).unlink(missing_ok=True)
    if load_sec > 0.5:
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
        "resolution": f"{w_aligned}x{h_aligned}",
        "num_frames": nf,
        "fps": fps_native,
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
    timeout=360,
)
@modal.fastapi_endpoint(method="POST")
def generate_wan22_l4(payload: dict) -> dict:
    # Authenticate via STUDIO_BRIDGE_KEY passed in payload._auth (compatible with all Modal FastAPI versions without header dependency clashes)
    expected = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    auth_val = str(payload.get("_auth") or "").strip()
    if expected and auth_val != f"Bearer {expected}" and auth_val != expected:
        return {"ok": False, "error": "Unauthorized"}
    return _run_wan22_i2v_core(
        image_b64=str(payload.get("image_base64") or ""),
        prompt=str(payload.get("prompt") or ""),
        negative_prompt=str(payload.get("negative_prompt") or ""),
        num_frames=int(payload.get("num_frames") or 73),  # ~3.0s @ 24fps native Wan2.2 TI2V-5B
        num_inference_steps=int(payload.get("steps") or 24),
        width=int(payload.get("width") or 480),
        height=int(payload.get("height") or 832),
        seed=int(payload.get("seed") or 42),
        gpu_label="L4",
    )


# Benchmark Functions for L4, A10, L40S (also evaluates Wan2.2-I2V-A14B), and A100-40GB
@app.function(image=wan_image, gpu="L4", cpu=4.0, memory=24576, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=360)
def bench_l4(image_b64: str, prompt: str, num_frames: int = 49, steps: int = 24) -> dict:
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=num_frames, num_inference_steps=steps, width=480, height=832, seed=42, gpu_label="L4")


@app.function(image=wan_image, gpu="A10", cpu=4.0, memory=24576, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=360)
def bench_a10(image_b64: str, prompt: str, num_frames: int = 49, steps: int = 24) -> dict:
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=num_frames, num_inference_steps=steps, width=480, height=832, seed=42, gpu_label="A10")


@app.function(image=wan_image, gpu="L40S", cpu=4.0, memory=32768, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=420)
def bench_l40s(image_b64: str, prompt: str, use_14b: bool = False, num_frames: int = 49, steps: int = 24) -> dict:
    repo = WAN22_I2V_14B_REPO if use_14b else WAN22_TI2V_5B_REPO
    sha = WAN22_I2V_14B_SHA if use_14b else WAN22_TI2V_5B_SHA
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=num_frames, num_inference_steps=steps, width=480, height=832, seed=42, gpu_label="L40S", model_repo=repo, model_sha=sha)


@app.function(image=wan_image, gpu="A100-40GB", cpu=4.0, memory=32768, volumes={"/weights": weights_vol}, scaledown_window=15, timeout=360)
def bench_a100(image_b64: str, prompt: str, num_frames: int = 49, steps: int = 24) -> dict:
    return _run_wan22_i2v_core(image_b64=image_b64, prompt=prompt, negative_prompt="", num_frames=num_frames, num_inference_steps=steps, width=480, height=832, seed=42, gpu_label="A100-40GB")


@app.local_entrypoint()
def benchmark_gpus(image_path: str = "studio/puppets/zozo_podcast/zozo.jpg", save_dir: str = ""):
    """Runs real side-by-side GPU benchmark across L4, A10, L40S, and A100-40GB using canonical Zozo image."""
    import json

    raw_b64 = base64.b64encode(Path(image_path).read_bytes()).decode("ascii")
    prompt = "Canonical tricolor calico cat dancing joyfully on beat, full-body rhythmic groove, natural head bobbing, ear and tail movement, expressive eyes, warm Cairo stage spotlight, smooth 35mm cinema motion"
    results = []
    # Run L4 first so weights download ONCE to shared Volume; subsequent GPUs load from cached Volume!
    for name, fn in [("L4", bench_l4), ("A10", bench_a10), ("L40S", bench_l40s), ("A100-40GB", bench_a100)]:
        r = fn.remote(raw_b64, prompt)
        if save_dir and r.get("video_base64"):
            out_p = Path(save_dir) / f"bench_{name.lower().replace('-', '_')}.mp4"
            out_p.parent.mkdir(parents=True, exist_ok=True)
            out_p.write_bytes(base64.b64decode(r["video_base64"]))
        results.append({k: v for k, v in r.items() if k != "video_base64"})
    print(json.dumps(results, indent=2))
