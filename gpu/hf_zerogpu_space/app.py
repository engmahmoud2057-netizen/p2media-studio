#!/usr/bin/env python3
"""P2Motion V3 — Hugging Face ZeroGPU Space (Apache-2.0 Wan2.2-TI2V-5B)
Authenticated via HF_TOKEN from GitHub Actions using gradio_client."""
from __future__ import annotations

import time
import gradio as gr
import spaces
import torch
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
from diffusers.utils import export_to_video
from PIL import Image

MODEL_REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
MODEL_SHA = "b8fff7315c768468a5333511427288870b2e9635"

_PIPE = None


def _get_pipe():
    global _PIPE
    if _PIPE is None:
        vae = AutoencoderKLWan.from_pretrained(MODEL_REPO, subfolder="vae", revision=MODEL_SHA, torch_dtype=torch.float32)
        _PIPE = WanImageToVideoPipeline.from_pretrained(MODEL_REPO, vae=vae, revision=MODEL_SHA, torch_dtype=torch.bfloat16)
        _PIPE.to("cuda")
    return _PIPE


@spaces.GPU(duration=90)
def animate_scene(ref_image: Image.Image, prompt: str, num_frames: int = 49, steps: int = 24, seed: int = 42):
    t0 = time.perf_counter()
    pipe = _get_pipe()
    img = ref_image.convert("RGB").resize((480, 832), Image.Resampling.LANCZOS)
    gen = torch.Generator(device="cuda").manual_seed(int(seed))
    frames = pipe(
        image=img,
        prompt=prompt,
        negative_prompt="blurry, deformed cat face, extra limbs, glasses, text, watermark",
        height=832,
        width=480,
        num_frames=max(17, min(65, int(num_frames))),
        num_inference_steps=max(12, min(32, int(steps))),
        guidance_scale=5.0,
        generator=gen,
    ).frames[0]
    out_path = f"/tmp/p2media_zerogpu_{int(time.time() * 1000)}.mp4"
    export_to_video(frames, out_path, fps=16)
    elapsed = round(time.perf_counter() - t0, 2)
    return out_path, f"ok|elapsed={elapsed}s|model={MODEL_REPO}"


demo = gr.Interface(
    fn=animate_scene,
    inputs=[
        gr.Image(type="pil", label="Canonical Character Frame"),
        gr.Textbox(label="Motion Prompt"),
        gr.Slider(17, 65, value=49, step=8, label="Frames (16fps)"),
        gr.Slider(12, 32, value=24, step=2, label="Steps"),
        gr.Number(value=42, precision=0, label="Seed"),
    ],
    outputs=[gr.Video(label="Animated Clip"), gr.Textbox(label="Telemetry")],
    title="P2Motion V3 — Wan2.2 ZeroGPU Animator (Apache-2.0)",
    api_name="animate_scene",
)

if __name__ == "__main__":
    demo.launch()
