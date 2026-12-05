#!/usr/bin/env python3
"""
P2Media (by P2Tech Holding) — 0-EGP Programmatic 30fps Audio-Reactive Character Animation Engine
Drives @ZozoAndCrew's 4 real canonical cat portraits (zozo.jpg, sambo.jpg, bondoq.jpg, tota.jpg)
directly from their actual Gemini Human Voice PCM waveform inside reusable signature sets:
  1. zozo_podcast  — 2-Cat Podcast Conversation Stage + Real-Time Dancing Audio Spectrum + ON AIR pulse
  2. cctv_3am      — Night-Vision Security Camera + Ticking 03:05:XX + Moving Scanline + MOTION ALERT target box
  3. shark_tank    — Dramatic Golden Spotlight Stage ("شارك تانك القطط / محكمة العيلة")
  4. home_pov      — Cozy Egyptian Apartment Home POV with expressive talking bounce & zoom parallax

100% deterministic, 0 EGP forever, ZERO random Pixabay cats for @ZozoAndCrew!
"""

from __future__ import annotations

import math
import struct
import subprocess
import wave
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CHARS_DIR = ROOT / "studio" / "characters"
SETS_DIR = ROOT / "studio" / "sets"

SET_FILES = {
    "zozo_podcast": "set_podcast_desk",
    "cctv_3am": "set_cctv_kitchen_3am",
    "shark_tank": "set_shark_tank_stage",
    "home_pov": "set_home_living_room",
}

CHARACTER_ACCENTS = {
    "zozo": (250, 204, 21),    # Golden Queen
    "sambo": (52, 211, 153),   # Night-Vision Emerald
    "bondoq": (251, 146, 60),  # Warm Ginger Orange
    "tota": (56, 189, 248),    # Siamese Icy Blue
}

COHOST_PAIR = {
    "zozo": "bondoq",
    "bondoq": "zozo",
    "sambo": "bondoq",
    "tota": "zozo",
}


def resolve_set_image(theme: str) -> Path | None:
    stem = SET_FILES.get(theme, "set_podcast_desk")
    for ext in (".jpg", ".png", ".jpeg", ".webp"):
        p = SETS_DIR / f"{stem}{ext}"
        if p.exists():
            return p
    for p in sorted(SETS_DIR.glob("*")):
        if p.suffix.lower() in (".jpg", ".png", ".jpeg"):
            return p
    return None


def resolve_char_image(char_id: str) -> Path | None:
    p = CHARS_DIR / f"{char_id}.jpg"
    if p.exists():
        return p
    fam = CHARS_DIR / "family_group.jpg"
    return fam if fam.exists() else None


def extract_voice_envelope(wav_path: Path, total_frames: int, fps: int = 30) -> list[float]:
    """Reads actual PCM voice WAV and returns smoothed 0.0..1.0 speech loudness per video frame."""
    if not wav_path.exists():
        return [0.35 + 0.25 * abs(math.sin(i * 0.25)) for i in range(total_frames)]

    # Normalize to 16-bit mono PCM via ffmpeg to handle any WAV container cleanly
    pcm_wav = wav_path.with_suffix(".env.wav")
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", str(wav_path), "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", str(pcm_wav)],
            check=True,
        )
        with wave.open(str(pcm_wav), "rb") as wf:
            rate = wf.getframerate()
            raw = wf.readframes(wf.getnframes())
    except Exception:
        return [0.35 + 0.25 * abs(math.sin(i * 0.25)) for i in range(total_frames)]
    finally:
        pcm_wav.unlink(missing_ok=True)

    n_samples = len(raw) // 2
    if n_samples == 0:
        return [0.0] * total_frames
    samples = struct.unpack(f"<{n_samples}h", raw)
    spf = max(1, rate // fps)

    raw_rms: list[float] = []
    for f in range(total_frames):
        s0 = f * spf
        s1 = min(n_samples, s0 + spf)
        if s0 >= n_samples:
            raw_rms.append(0.0)
            continue
        chunk = samples[s0:s1]
        rms = math.sqrt(sum(v * v for v in chunk) / max(1, len(chunk))) / 32768.0
        raw_rms.append(rms)

    peak = max(raw_rms) if raw_rms else 1.0
    norm_scale = 1.0 / max(0.08, peak * 0.85)
    smoothed: list[float] = []
    cur = 0.0
    for r in raw_rms:
        target = min(1.0, r * norm_scale)
        # Fast attack when speaking, gentle release for organic character bounce
        alpha = 0.55 if target > cur else 0.22
        cur = cur + alpha * (target - cur)
        smoothed.append(cur)
    return smoothed


def make_circle_portrait(img_path: Path, diameter: int, ring_rgb: tuple[int, int, int], ring_w: int = 10) -> Image.Image:
    im = Image.open(img_path).convert("RGBA")
    side = min(im.width, im.height)
    im = im.crop(((im.width - side) // 2, (im.height - side) // 2, (im.width + side) // 2, (im.height + side) // 2))
    inner_d = diameter - ring_w * 2
    im = im.resize((inner_d, inner_d), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (diameter, diameter), (0, 0, 0, 0))
    # Outer glowing ring
    draw = ImageDraw.Draw(canvas)
    draw.ellipse([0, 0, diameter - 1, diameter - 1], fill=(*ring_rgb, 255))
    draw.ellipse([ring_w - 2, ring_w - 2, diameter - ring_w + 1, diameter - ring_w + 1], fill=(10, 14, 24, 255))

    mask = Image.new("L", (inner_d, inner_d), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, inner_d - 1, inner_d - 1], fill=255)
    canvas.paste(im, (ring_w, ring_w), mask)
    return canvas


def prepare_oversized_bg(bg_path: Path | None, w: int, h: int, theme: str) -> Image.Image:
    """Prepares a 1.12x oversized background canvas for smooth zero-jitter camera parallax."""
    bw, bh = int(w * 1.12), int(h * 1.12)
    if bg_path and bg_path.exists():
        im = Image.open(bg_path).convert("RGB")
        target_r = bw / bh
        src_r = im.width / im.height
        if src_r > target_r:
            nw = int(im.height * target_r)
            im = im.crop(((im.width - nw) // 2, 0, (im.width + nw) // 2, im.height))
        else:
            nh = int(im.width / target_r)
            im = im.crop((0, (im.height - nh) // 2, im.width, (im.height + nh) // 2))
        bg = im.resize((bw, bh), Image.Resampling.LANCZOS)
    else:
        bg = Image.new("RGB", (bw, bh), (12, 18, 30))

    if theme == "cctv_3am":
        # Subtle atmospheric night-vision green-slate grade
        r, g, b = bg.split()
        r = r.point(lambda p: int(p * 0.68))
        g = g.point(lambda p: min(255, int(p * 1.04)))
        b = b.point(lambda p: int(p * 0.78))
        bg = Image.merge("RGB", (r, g, b))
        bg = ImageEnhance.Contrast(bg).enhance(1.12)
    else:
        bg = ImageEnhance.Brightness(bg).enhance(0.84)
    return bg


def render_animated_zozo_scene(
    *,
    character_id: str,
    theme: str,
    wav_path: Path,
    duration_sec: float,
    out_mp4: Path,
    is_vertical: bool = True,
    fps: int = 30,
    scene_idx: int = 0,
) -> Path:
    """Renders a full 30fps programmatically animated character scene piped directly into FFmpeg!"""
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    total_frames = max(60, int(round(duration_sec * fps)))
    env = extract_voice_envelope(wav_path, total_frames, fps=fps)

    bg_over = prepare_oversized_bg(resolve_set_image(theme), w, h, theme)
    bw, bh = bg_over.size
    accent = CHARACTER_ACCENTS.get(character_id, (250, 204, 21))

    # Main speaking character portrait + co-host portrait (for 2-cat podcast & CCTV!)
    main_d = 540 if is_vertical else 470
    co_d = 270 if is_vertical else 310
    main_path = resolve_char_image(character_id)
    co_id = COHOST_PAIR.get(character_id, "zozo")
    co_path = resolve_char_image(co_id)

    main_base = make_circle_portrait(main_path, main_d, accent, ring_w=12) if main_path else None
    co_base = make_circle_portrait(co_path, co_d, (148, 163, 184), ring_w=7) if co_path else None
    if co_base:
        # Gently dim the listening co-host so active speaker pops!
        co_base = ImageEnhance.Brightness(co_base).enhance(0.68)

    # Soft glowing aura behind active speaker
    glow_size = main_d + 110
    glow_base = Image.new("RGBA", (glow_size, glow_size), (0, 0, 0, 0))
    ImageDraw.Draw(glow_base).ellipse([36, 36, glow_size - 36, glow_size - 36], fill=(*accent, 115))
    glow_base = glow_base.filter(ImageFilter.GaussianBlur(28))

    # Pipe raw RGB24 frames straight to FFmpeg (super fast, zero temp PNGs!)
    proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-vcodec", "rawvideo",
            "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps),
            "-i", "-",
            "-t", f"{duration_sec:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
            str(out_mp4),
        ],
        stdin=subprocess.PIPE,
    )
    assert proc.stdin is not None

    cx_main = w // 2 if is_vertical else int(w * 0.38)
    cy_main = int(h * 0.45) if is_vertical else int(h * 0.48)
    cx_co = int(w * 0.83) if is_vertical else int(w * 0.72)
    cy_co = int(h * 0.55) if is_vertical else int(h * 0.56)

    try:
        for f in range(total_frames):
            t = f / fps
            prog = f / max(1, total_frames - 1)
            vol = env[f]

            # 1. Smooth cinematic camera parallax + punchline zoom pop on loud syllables!
            zoom = 1.0 + 0.065 * prog + (0.014 * vol if vol > 0.65 else 0.0)
            cw = int(w / zoom)
            ch = int(h / zoom)
            pan_x = int(math.sin(prog * math.pi + scene_idx) * (bw - cw) * 0.12)
            x0 = max(0, min(bw - cw, (bw - cw) // 2 + pan_x))
            y0 = max(0, min(bh - ch, (bh - ch) // 2))
            frame = bg_over.crop((x0, y0, x0 + cw, y0 + ch)).resize((w, h), Image.Resampling.BILINEAR).convert("RGBA")

            # 2. Listening co-host on side (in zozo_podcast & shark_tank!)
            if co_base and theme in ("zozo_podcast", "shark_tank"):
                co_bob = int(math.sin(t * 2.4 + 1.2) * 7)
                frame.alpha_composite(co_base, (cx_co - co_d // 2, cy_co - co_d // 2 + co_bob))

            # 3. Audio-reactive glowing speaking aura behind active hero cat!
            if vol > 0.08:
                alpha_boost = min(1.0, 0.35 + vol * 0.9)
                g_copy = glow_base.copy()
                r_c, g_c, b_c, a_c = g_copy.split()
                a_c = a_c.point(lambda p: int(p * alpha_boost))
                g_copy = Image.merge("RGBA", (r_c, g_c, b_c, a_c))
                frame.alpha_composite(g_copy, (cx_main - glow_size // 2, cy_main - glow_size // 2))

            # 4. Active Hero Cat — Real voice-driven talking bounce, squash-stretch & expressive tilt!
            if main_base:
                # Entrance slide-in over first 0.28s for snappy dynamic cuts!
                entry = min(1.0, t / 0.28)
                entry_ease = 1.0 - (1.0 - entry) ** 3
                entry_dy = int((1.0 - entry_ease) * (120 if theme == "cctv_3am" else 65))

                scale_x = 1.0 + 0.032 * vol + 0.008 * math.sin(t * 3.0)
                scale_y = 1.0 + 0.052 * vol - 0.008 * math.sin(t * 3.0)
                nw = max(64, int(main_d * scale_x))
                nh = max(64, int(main_d * scale_y))
                angle = math.sin(t * 5.8) * (1.2 + 3.4 * vol)
                bob_y = int(-vol * 24 + math.sin(t * 3.2) * 6) + entry_dy

                char_anim = main_base.resize((nw, nh), Image.Resampling.BILINEAR).rotate(angle, resample=Image.Resampling.BILINEAR, expand=True)
                px = cx_main - char_anim.width // 2
                py = cy_main - char_anim.height // 2 + bob_y
                frame.alpha_composite(char_anim, (px, py))

            # 5. Live 30fps Programmatic Audio Spectrum Equalizer Bars + Theme FX!
            fx = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            draw = ImageDraw.Draw(fx)

            # 15 real-time dancing voice bars centered cleanly below the active hero cat!
            n_bars = 15
            bar_w = 14
            bar_gap = 12
            total_bw = n_bars * (bar_w + bar_gap) - bar_gap
            bx0 = cx_main - total_bw // 2
            by_center = cy_main + main_d // 2 + 88
            for bi in range(n_bars):
                center_weight = 1.0 - abs(bi - (n_bars - 1) / 2) / (n_bars / 2)
                wave_mod = 0.45 + 0.55 * abs(math.sin(t * 14.0 + bi * 0.72 + scene_idx))
                bh_val = max(10, int((14 + 92 * vol * wave_mod) * (0.38 + 0.62 * center_weight)))
                bx = bx0 + bi * (bar_w + bar_gap)
                draw.rounded_rectangle(
                    [bx, by_center - bh_val // 2, bx + bar_w, by_center + bh_val // 2],
                    radius=7,
                    fill=(*accent, int(140 + 115 * vol)),
                )

            # Theme-specific live motion FX (CCTV moving scanline + pulsing target box!)
            if theme == "cctv_3am":
                scan_y = int(((t * 220) % h))
                draw.rectangle([0, scan_y, w, scan_y + 4], fill=(110, 231, 183, 48))
                if vol > 0.35:
                    # Pulsing green/red motion tracking target box around sneaky cat!
                    pad = 30
                    tx1, ty1 = cx_main - main_d // 2 - pad, cy_main - main_d // 2 - pad
                    tx2, ty2 = cx_main + main_d // 2 + pad, cy_main + main_d // 2 + pad
                    box_col = (239, 68, 68, 200) if int(t * 6) % 2 == 0 else (52, 211, 153, 190)
                    draw.rounded_rectangle([tx1, ty1, tx2, ty2], radius=24, outline=box_col, width=5)

            frame.alpha_composite(fx)
            proc.stdin.write(frame.convert("RGB").tobytes())
    finally:
        proc.stdin.close()
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg programmatic scene render failed (exit {ret})")

    return out_mp4
