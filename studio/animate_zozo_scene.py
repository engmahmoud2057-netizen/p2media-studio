#!/usr/bin/env python3
"""
P2Media (by P2Tech Holding) — V2 Full-Screen Cinema Facial Lip-Sync & Blink Animation Engine (0 EGP)
Drives full-screen photorealistic 9:16 DSLR studio portraits of @ZozoAndCrew's 4 locked cats
(zozo, bondoq, tota, sambo) directly from their actual Gemini Human Voice PCM waveform:
  - ZERO circular stickers — full-screen cinema camera at a real Shure SM7B podcast desk!
  - Real-time 30fps PCM audio-driven lower-jaw drop + photorealistic inner mouth & tongue lip-sync
  - Real sampled-fur upper-eyelid natural blinking every ~3 seconds
  - Organic speech-driven micro head-nod, breathing parallax, and punchline push-in zoom
  - Sleek desk-level voice spectrum + fallback to classic multi-set engine for CCTV / Shark Tank / Home POV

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
PUPPETS_DIR = ROOT / "studio" / "puppets"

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

# Calibrated normalized facial landmarks (x, y in 0..1) on the 4 full-screen 9:16 podcast portraits
PODCAST_LANDMARKS: dict[str, dict[str, Any]] = {
    "zozo": {
        "mouth": (0.514, 0.507),
        "mouth_w": 0.076,
        "max_drop": 0.026,
        "eye_l": (0.412, 0.422, 0.046, 0.022),
        "eye_r": (0.602, 0.418, 0.046, 0.022),
    },
    "bondoq": {
        "mouth": (0.598, 0.480),
        "mouth_w": 0.072,
        "max_drop": 0.025,
        "eye_l": (0.464, 0.408, 0.048, 0.023),
        "eye_r": (0.662, 0.390, 0.044, 0.022),
    },
    "tota": {
        "mouth": (0.494, 0.551),
        "mouth_w": 0.076,
        "max_drop": 0.025,
        "eye_l": (0.386, 0.472, 0.046, 0.022),
        "eye_r": (0.598, 0.470, 0.046, 0.022),
    },
    "sambo": {
        "mouth": (0.502, 0.448),
        "mouth_w": 0.072,
        "max_drop": 0.024,
        "eye_l": (0.428, 0.364, 0.038, 0.019),
        "eye_r": (0.592, 0.364, 0.038, 0.019),
    },
}


def resolve_puppet_image(theme: str, char_id: str) -> Path | None:
    p = PUPPETS_DIR / theme / f"{char_id}.jpg"
    if p.exists():
        return p
    # Reuse full-screen podcast DSLR portraits for home_pov / shark_tank too when no dedicated puppet exists yet
    p2 = PUPPETS_DIR / "zozo_podcast" / f"{char_id}.jpg"
    if theme in ("zozo_podcast", "home_pov", "shark_tank") and p2.exists():
        return p2
    return None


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
    """Reads actual PCM voice WAV and returns snappy syllable-accurate 0.0..1.0 speech loudness per frame."""
    if not wav_path.exists():
        return [0.35 + 0.35 * abs(math.sin(i * 0.38)) for i in range(total_frames)]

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
        return [0.35 + 0.35 * abs(math.sin(i * 0.38)) for i in range(total_frames)]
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
    norm_scale = 1.0 / max(0.07, peak * 0.80)
    smoothed: list[float] = []
    cur = 0.0
    for r in raw_rms:
        # Noise gate so pauses cleanly close the mouth
        raw_norm = r * norm_scale
        target = 0.0 if raw_norm < 0.09 else min(1.0, (raw_norm - 0.09) / 0.91)
        # Fast attack for crisp consonant/vowel lip-sync, responsive release
        alpha = 0.68 if target > cur else 0.42
        cur = cur + alpha * (target - cur)
        smoothed.append(cur)
    return smoothed


def apply_facial_lipsync_and_blink(
    base_rgb: Image.Image,
    lm: dict[str, Any],
    mouth_open: float,
    blink_amt: float,
) -> Image.Image:
    """Applies photorealistic lower-jaw drop, shaded inner mouth + tongue, and sampled-fur eyelid blink."""
    w, h = base_rgb.size
    out = base_rgb.copy()

    # 1. REAL PHOTOREALISTIC LOWER-JAW DROP + NATURAL FELINE V-MOUTH (LIP-SYNC)
    if mouth_open > 0.05:
        mx = int(lm["mouth"][0] * w)
        my = int(lm["mouth"][1] * h)
        mw = int(lm["mouth_w"] * w)
        max_drop = int(lm["max_drop"] * h)
        drop = max(2, int(round(mouth_open * max_drop)))

        # A. Capture compact real chin fur patch strictly inside the muzzle (never touches studio mic!)
        chin_w = int(mw * 1.48)
        chin_h = int(max_drop * 1.95)
        cx0 = max(0, mx - chin_w // 2)
        cy0 = max(0, my)
        cx1 = min(w, cx0 + chin_w)
        cy1 = min(h, cy0 + chin_h)
        chin_patch = base_rgb.crop((cx0, cy0, cx1, cy1))

        cw, ch = chin_patch.size
        chin_mask = Image.new("L", (cw, ch), 0)
        ImageDraw.Draw(chin_mask).ellipse([int(cw * 0.10), 1, int(cw * 0.90), int(ch * 0.85)], fill=230)
        chin_mask = chin_mask.filter(ImageFilter.GaussianBlur(max(3, cw // 14)))

        # B. Natural feline rounded-triangle / V-shape mouth cavity (wider on top lip, tapering cleanly to chin)
        cavity = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        cd = ImageDraw.Draw(cavity)
        half_w = int(mw * (0.42 + 0.14 * mouth_open))
        top_y = my + 1
        bot_y = my + int(drop * 1.18) + 2
        mid_y = (top_y + bot_y) // 2

        outer_poly = [
            (mx - half_w - 3, top_y + 2),
            (mx, top_y - 2),
            (mx + half_w + 3, top_y + 2),
            (mx + int(half_w * 0.62), mid_y + 2),
            (mx, bot_y + 3),
            (mx - int(half_w * 0.62), mid_y + 2),
        ]
        inner_poly = [
            (mx - half_w, top_y + 2),
            (mx, top_y),
            (mx + half_w, top_y + 2),
            (mx + int(half_w * 0.56), mid_y + 1),
            (mx, bot_y),
            (mx - int(half_w * 0.56), mid_y + 1),
        ]
        cd.polygon(outer_poly, fill=(24, 12, 14, int(175 * min(1.0, mouth_open * 1.3))))
        cd.polygon(inner_poly, fill=(32, 12, 16, int(242 * min(1.0, mouth_open * 1.5))))

        # Subtle natural pink cat tongue deep in lower mouth cavity (not overly bright)
        if mouth_open > 0.30 and (bot_y - top_y) >= 9:
            tx = int(half_w * 0.48)
            ty0 = mid_y - 1
            ty1 = bot_y - 2
            cd.ellipse(
                [mx - tx, ty0, mx + tx, ty1],
                fill=(158, 76, 88, int(185 * min(1.0, (mouth_open - 0.25) * 1.5))),
            )

        cavity = cavity.filter(ImageFilter.GaussianBlur(2.2))

        out.paste(chin_patch, (cx0, min(h - ch, cy0 + drop)), chin_mask)
        out_rgba = out.convert("RGBA")
        out_rgba.alpha_composite(cavity)
        out = out_rgba.convert("RGB")

    # 2. REAL NATURAL SAMPLED-FUR EYELID BLINK
    if blink_amt > 0.05:
        for key in ("eye_l", "eye_r"):
            ex_f, ey_f, rx_f, ry_f = lm[key]
            ex, ey = int(ex_f * w), int(ey_f * h)
            rx, ry = int(rx_f * w), int(ry_f * h)
            lid_h = max(4, int(ry * 2.15 * blink_amt))
            # Sample upper-eyelid fur right above the eye for exact fur texture & color match!
            src_y0 = max(0, ey - ry - lid_h - 4)
            src_y1 = max(src_y0 + 4, ey - ry + 2)
            fur_patch = base_rgb.crop((max(0, ex - rx - 4), src_y0, min(w, ex + rx + 4), src_y1))
            fur_patch = fur_patch.resize((rx * 2 + 8, lid_h + 4), Image.Resampling.BILINEAR)
            fur_patch = ImageEnhance.Brightness(fur_patch).enhance(0.90)

            lmask = Image.new("L", fur_patch.size, 0)
            ImageDraw.Draw(lmask).ellipse([2, 0, fur_patch.width - 3, fur_patch.height - 1], fill=245)
            lmask = lmask.filter(ImageFilter.GaussianBlur(3.0))
            out.paste(fur_patch, (ex - rx - 4, ey - ry - 2), lmask)

            # Subtle dark lash crease along bottom of closing eyelid
            if blink_amt > 0.35:
                dr = ImageDraw.Draw(out)
                crease_y = ey - ry + lid_h - 1
                dr.arc([ex - rx + 2, crease_y - 6, ex + rx - 2, crease_y + 4], 15, 165, fill=(24, 18, 16), width=3)

    return out


def compute_blink_amount(t: float, scene_idx: int) -> float:
    """Generates natural organic cat blinks (~every 3.1s, 170ms duration)."""
    period = 3.1 + (scene_idx % 3) * 0.45
    phase = (t + 0.9 + scene_idx * 0.6) % period
    blink_dur = 0.17
    if phase < blink_dur:
        return math.sin((phase / blink_dur) * math.pi)
    return 0.0


def render_fullscreen_cinema_scene(
    *,
    puppet_path: Path,
    character_id: str,
    theme: str,
    wav_path: Path,
    duration_sec: float,
    out_mp4: Path,
    is_vertical: bool = True,
    fps: int = 30,
    scene_idx: int = 0,
) -> Path:
    """Renders full-screen 30fps DSLR podcast/studio video with REAL lip-sync, eye-blinks & cinema motion!"""
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    total_frames = max(45, int(round(duration_sec * fps)))
    env = extract_voice_envelope(wav_path, total_frames, fps=fps)
    accent = CHARACTER_ACCENTS.get(character_id, (250, 204, 21))
    lm = PODCAST_LANDMARKS.get(character_id, PODCAST_LANDMARKS["zozo"])

    # Prepare oversized 1.12x base portrait for silky-smooth DSLR handheld push-in & breathing
    bw, bh = int(w * 1.12), int(h * 1.12)
    src = Image.open(puppet_path).convert("RGB")
    target_r = bw / bh
    src_r = src.width / src.height
    if src_r > target_r:
        nw = int(src.height * target_r)
        src = src.crop(((src.width - nw) // 2, 0, (src.width + nw) // 2, src.height))
    else:
        nh = int(src.width / target_r)
        src = src.crop((0, (src.height - nh) // 2, src.width, (src.height + nh) // 2))
    base_over = src.resize((bw, bh), Image.Resampling.LANCZOS)

    if theme == "cctv_3am":
        r, g, b = base_over.split()
        base_over = Image.merge("RGB", (r.point(lambda p: int(p * 0.72)), g.point(lambda p: min(255, int(p * 1.06))), b.point(lambda p: int(p * 0.80))))

    proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-vcodec", "rawvideo",
            "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps),
            "-i", "-",
            "-t", f"{duration_sec:.3f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
            str(out_mp4),
        ],
        stdin=subprocess.PIPE,
    )
    assert proc.stdin is not None

    try:
        for f in range(total_frames):
            t = f / fps
            prog = f / max(1, total_frames - 1)
            vol = env[f]
            blink = compute_blink_amount(t, scene_idx)

            # 1. Apply REAL jaw-drop lip-sync + eyelid blink directly onto the full-screen DSLR cat!
            rigged = apply_facial_lipsync_and_blink(base_over, lm, vol, blink)

            # 2. Organic DSLR handheld push-in + subtle speech-driven expressive head-nod/zoom impulse
            speech_push = 0.018 * vol if vol > 0.35 else 0.0
            zoom = 1.01 + 0.065 * prog + speech_push
            cw = int(w / zoom)
            ch = int(h / zoom)
            # Gentle handheld breathing sway + subtle nod on loud words
            sway_x = int(math.sin(t * 1.15 + scene_idx) * (bw - cw) * 0.10)
            nod_y = int(math.sin(t * 2.2) * 5 - vol * 11)
            x0 = max(0, min(bw - cw, (bw - cw) // 2 + sway_x))
            y0 = max(0, min(bh - ch, (bh - ch) // 2 + nod_y))
            frame = rigged.crop((x0, y0, x0 + cw, y0 + ch)).resize((w, h), Image.Resampling.BILINEAR)

            # 3. Subtle sleek desk-level 15-bar live voice equalizer (resting cleanly on dark desk, ZERO overlap with cat!)
            if is_vertical:
                overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                od = ImageDraw.Draw(overlay)
                n_bars = 15
                bar_w = 10
                gap = 12
                total_w = n_bars * bar_w + (n_bars - 1) * gap
                sx = (w - total_w) // 2
                eq_y = int(h * 0.825)
                for b_i in range(n_bars):
                    dist = 1.0 - abs(b_i - (n_bars - 1) / 2) / (n_bars / 2)
                    wave_mod = 0.45 + 0.55 * abs(math.sin(t * 12.5 + b_i * 0.72))
                    bh_px = int(8 + 52 * vol * dist * wave_mod)
                    bx = sx + b_i * (bar_w + gap)
                    od.rounded_rectangle(
                        [bx, eq_y - bh_px // 2, bx + bar_w, eq_y + bh_px // 2],
                        radius=5,
                        fill=(*accent, 210 if vol > 0.08 else 85),
                    )
                frame = Image.alpha_composite(frame.convert("RGBA"), overlay).convert("RGB")

            proc.stdin.write(frame.tobytes())
    finally:
        proc.stdin.close()
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg full-screen lip-sync animation failed with code {ret}")
    return out_mp4


def make_circle_portrait(img_path: Path, diameter: int, ring_rgb: tuple[int, int, int], ring_w: int = 10) -> Image.Image:
    im = Image.open(img_path).convert("RGBA")
    side = min(im.width, im.height)
    im = im.crop(((im.width - side) // 2, (im.height - side) // 2, (im.width + side) // 2, (im.height + side) // 2))
    inner_d = diameter - ring_w * 2
    im = im.resize((inner_d, inner_d), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (diameter, diameter), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.ellipse([0, 0, diameter - 1, diameter - 1], fill=(*ring_rgb, 255))
    draw.ellipse([ring_w - 2, ring_w - 2, diameter - ring_w + 1, diameter - ring_w + 1], fill=(10, 14, 24, 255))
    mask = Image.new("L", (inner_d, inner_d), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, inner_d - 1, inner_d - 1], fill=255)
    canvas.paste(im, (ring_w, ring_w), mask)
    return canvas


def prepare_oversized_bg(bg_path: Path | None, w: int, h: int, theme: str) -> Image.Image:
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
        r, g, b = bg.split()
        bg = Image.merge("RGB", (r.point(lambda p: int(p * 0.68)), g.point(lambda p: min(255, int(p * 1.04))), b.point(lambda p: int(p * 0.78))))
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
    """Dispatches to V2 Full-Screen Lip-Sync Cinema Engine whenever a full-screen DSLR studio puppet exists!"""
    puppet = resolve_puppet_image(theme, character_id)
    if puppet is not None:
        return render_fullscreen_cinema_scene(
            puppet_path=puppet,
            character_id=character_id,
            theme=theme,
            wav_path=wav_path,
            duration_sec=duration_sec,
            out_mp4=out_mp4,
            is_vertical=is_vertical,
            fps=fps,
            scene_idx=scene_idx,
        )

    # Fallback multi-set engine (e.g., CCTV 3AM kitchen until full-screen CCTV puppets are added)
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    total_frames = max(60, int(round(duration_sec * fps)))
    env = extract_voice_envelope(wav_path, total_frames, fps=fps)
    bg_over = prepare_oversized_bg(resolve_set_image(theme), w, h, theme)
    bw, bh = bg_over.size
    accent = CHARACTER_ACCENTS.get(character_id, (250, 204, 21))

    main_d = 540 if is_vertical else 470
    main_path = resolve_char_image(character_id)
    main_base = make_circle_portrait(main_path, main_d, accent, ring_w=12) if main_path else None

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

    try:
        for f in range(total_frames):
            t = f / fps
            prog = f / max(1, total_frames - 1)
            vol = env[f]
            zoom = 1.0 + 0.065 * prog + (0.014 * vol if vol > 0.65 else 0.0)
            cw, ch = int(w / zoom), int(h / zoom)
            pan_x = int(math.sin(prog * math.pi + scene_idx) * (bw - cw) * 0.12)
            x0 = max(0, min(bw - cw, (bw - cw) // 2 + pan_x))
            y0 = max(0, min(bh - ch, (bh - ch) // 2))
            frame = bg_over.crop((x0, y0, x0 + cw, y0 + ch)).resize((w, h), Image.Resampling.BILINEAR).convert("RGBA")
            if main_base:
                scale = 1.0 + 0.055 * vol
                rot = math.sin(t * 7.5 + scene_idx) * (2.6 * vol + 0.6)
                bob_y = int(-20 * vol + math.sin(t * 3.0) * 6)
                nw, nh = int(main_d * scale), int(main_d * scale)
                sp = main_base.resize((nw, nh), Image.Resampling.BILINEAR).rotate(rot, resample=Image.Resampling.BICUBIC, expand=True)
                frame.alpha_composite(sp, (cx_main - sp.width // 2, cy_main - sp.height // 2 + bob_y))
            if theme == "cctv_3am":
                dr = ImageDraw.Draw(frame)
                scan_y = int((t * 320) % h)
                dr.rectangle([0, scan_y, w, scan_y + 4], fill=(110, 231, 183, 60))
                if int(t * 4) % 2 == 0:
                    box_r = main_d // 2 + 28
                    dr.rectangle([cx_main - box_r, cy_main - box_r, cx_main + box_r, cy_main + box_r], outline=(239, 68, 68, 175), width=4)
            proc.stdin.write(frame.convert("RGB").tobytes())
    finally:
        proc.stdin.close()
        ret = proc.wait()
        if ret != 0:
            raise RuntimeError(f"FFmpeg fallback animation failed with code {ret}")
    return out_mp4
