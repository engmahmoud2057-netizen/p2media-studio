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

import base64
import io
import json
import math
import os
import re
import shutil
import struct
import subprocess
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

try:
    from p2motion_v2 import (
        SpringDamper1D,
        apply_depth_parallax_and_camera,
        apply_full_body_motion_frame,
        apply_p2motion_v2_frame,
        apply_selective_environment_fx,
        build_feline_delaunay_mesh,
        build_full_body_feline_cage,
        get_tier_c_status,
        smooth_motion_trajectory,
    )
    from p2motion_v3 import (
        apply_depth_aware_environment_fx,
        apply_neural_depth_parallax_and_camera,
        estimate_neural_depth_map,
        route_scene_motion_backend,
    )
    HAS_P2MOTION_V2 = True
    HAS_P2MOTION_V3 = True
except Exception:
    HAS_P2MOTION_V2 = False
    HAS_P2MOTION_V3 = False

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
# Pixel-verified directly on the horizontal lip split ABOVE the lower chin (never on the nose/philtrum!)
PODCAST_LANDMARKS: dict[str, dict[str, Any]] = {
    "zozo": {
        "mouth": (0.514, 0.528),
        "mouth_w": 0.088,
        "max_drop": 0.025,
        "eye_l": (0.412, 0.422, 0.046, 0.022),
        "eye_r": (0.602, 0.418, 0.046, 0.022),
    },
    "bondoq": {
        "mouth": (0.608, 0.491),
        "mouth_w": 0.076,
        "max_drop": 0.023,
        "eye_l": (0.464, 0.408, 0.048, 0.023),
        "eye_r": (0.662, 0.390, 0.044, 0.022),
    },
    "tota": {
        "mouth": (0.495, 0.573),
        "mouth_w": 0.088,
        "max_drop": 0.024,
        "eye_l": (0.386, 0.472, 0.046, 0.022),
        "eye_r": (0.598, 0.470, 0.046, 0.022),
    },
    "sambo": {
        "mouth": (0.500, 0.461),
        "mouth_w": 0.082,
        "max_drop": 0.023,
        "eye_l": (0.428, 0.364, 0.038, 0.019),
        "eye_r": (0.592, 0.364, 0.038, 0.019),
    },
}

# Exact pixel-verified landmarks for studio/puppets/cctv_3am/*.jpg (9:16 Night-Vision Hallway)
# Placed strictly on the actual horizontal lip split between whisker pads and lower chin!
CCTV_3AM_LANDMARKS: dict[str, dict[str, Any]] = {
    "zozo": {
        "mouth": (0.516, 0.575),
        "mouth_w": 0.096,
        "max_drop": 0.025,
        "eye_l": (0.398, 0.448, 0.053, 0.025),
        "eye_r": (0.618, 0.445, 0.053, 0.025),
    },
    "bondoq": {
        "mouth": (0.516, 0.501),
        "mouth_w": 0.094,
        "max_drop": 0.025,
        "eye_l": (0.405, 0.390, 0.051, 0.024),
        "eye_r": (0.618, 0.390, 0.051, 0.024),
    },
    "sambo": {
        "mouth": (0.508, 0.525),
        "mouth_w": 0.090,
        "max_drop": 0.024,
        "eye_l": (0.408, 0.422, 0.048, 0.023),
        "eye_r": (0.608, 0.422, 0.048, 0.023),
    },
    "tota": {
        "mouth": (0.495, 0.529),
        "mouth_w": 0.092,
        "max_drop": 0.024,
        "eye_l": (0.392, 0.392, 0.048, 0.023),
        "eye_r": (0.592, 0.392, 0.048, 0.023),
    },
}


# 6 Distinct Motion & Camera Reference Profiles (so videos NEVER share one repetitive rhythm!)
MOTION_REFERENCE_PROFILES: dict[str, dict[str, float]] = {
    "podcast_hard_cut": {"zoom_start": 1.01, "zoom_delta": 0.06, "speech_push": 0.024, "sway_amp": 0.11, "sway_freq": 1.25, "nod_px": 14.0, "tilt_deg": 1.45},
    "cctv_night_scan": {"zoom_start": 1.02, "zoom_delta": 0.055, "speech_push": 0.024, "sway_amp": 0.24, "sway_freq": 0.95, "nod_px": 14.0, "tilt_deg": 1.75},
    "news_breaking_push": {"zoom_start": 1.00, "zoom_delta": 0.09, "speech_push": 0.022, "sway_amp": 0.05, "sway_freq": 0.9, "nod_px": 8.0, "tilt_deg": 0.5},
    "comedy_punch_zoom": {"zoom_start": 1.01, "zoom_delta": 0.08, "speech_push": 0.032, "sway_amp": 0.14, "sway_freq": 1.5, "nod_px": 14.0, "tilt_deg": 1.6},
    "dramatic_court_tilt": {"zoom_start": 1.02, "zoom_delta": 0.075, "speech_push": 0.024, "sway_amp": 0.12, "sway_freq": 0.85, "nod_px": 11.0, "tilt_deg": 1.8},
    "handheld_vlog_sway": {"zoom_start": 1.02, "zoom_delta": 0.05, "speech_push": 0.020, "sway_amp": 0.19, "sway_freq": 1.75, "nod_px": 12.0, "tilt_deg": 1.5},
}


def generate_scene_image_gemini(
    character_id: str,
    scene_prompt_en: str,
    out_jpg: Path,
    is_vertical: bool = True,
) -> Path | None:
    """Priority #1 Official Gemini Image Generation (Nano Banana 2 / gemini-3.1-flash-image -> preview -> lite -> 2.5)
    strictly locked to the canonical @ZozoAndCrew reference portrait — ZERO cutouts, ZERO GrabCut!"""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not (api_key and scene_prompt_en and len(scene_prompt_en.strip()) >= 12):
        return None
    ref_path = resolve_puppet_image("cctv_3am", character_id) or resolve_char_image(character_id)
    parts: list[dict[str, Any]] = []
    if ref_path and ref_path.exists():
        parts.append({"inlineData": {"mimeType": "image/jpeg", "data": base64.b64encode(ref_path.read_bytes()).decode("ascii")}})
    ar = "9:16" if is_vertical else "16:9"
    full_prompt = (
        f"Generate one ultra-photorealistic {ar} full-bleed DSLR cinema photograph starring ONLY the EXACT cat from the reference image "
        "(strictly preserve exact fur pattern, facial markings, whiskers, ear shape and eye color; ignore dark studio background). "
        f"Dynamic scene & pose directed by film director: {scene_prompt_en.strip()}. "
        "Natural matching scene lighting on the cat's fur, expressive natural pose facing toward camera, BOTH EYES WIDE OPEN, "
        "MOUTH RELAXED CLOSED ready for lip-sync, sharp focus, clean space at bottom for Arabic subtitles, "
        "STRICTLY NO glasses, NO hats, NO second cat, NO text, NO watermarks."
    )
    parts.append({"text": full_prompt})
    for model in ("gemini-3.1-flash-image", "gemini-3.1-flash-image-preview", "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        body = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "responseModalities": ["IMAGE"],
                "imageConfig": {"aspectRatio": ar},
            },
        }
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=55) as r:
                d = json.loads(r.read().decode("utf-8"))
            for p in d.get("candidates", [{}])[0].get("content", {}).get("parts", []):
                if "inlineData" in p and p["inlineData"].get("data"):
                    raw = base64.b64decode(p["inlineData"]["data"])
                    out_jpg.write_bytes(raw)
                    print(f"[GEMINI IMAGE #1] {character_id} -> {model} ({len(raw)} bytes, ZERO cutout!)")
                    return out_jpg
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print(f"[IMAGE GEN] {model} HTTP 429 (API project on Free Tier 0/day image quota)")
                continue
            print(f"[WARN] {model} image gen HTTP {e.code}")
        except Exception as e:
            print(f"[WARN] {model} image gen failed: {e}")
    return None


_CF_FLUX_EXHAUSTED: bool = False
_CF_FLUX_LAST_REASON: str = ""
_LAST_POLLINATIONS_TS: float = 0.0
_EPISODE_LAST_DYNAMIC_BG: Path | None = None


class QuotaExhaustedPauseError(RuntimeError):
    """Raised when daily image/generation quota is exhausted so the pipeline HALTS & SAVES resume state
    instead of ever falling back to static reference portraits or fixed office/studio images!"""
    def __init__(
        self,
        message: str,
        *,
        episode_id: str = "",
        scene_idx: int = 0,
        provider: str = "cloudflare_workers_ai",
        state: str = "PAUSED_QUOTA",
        reason: str = "",
    ) -> None:
        super().__init__(message)
        self.episode_id = episode_id
        self.scene_idx = scene_idx
        self.provider = provider
        self.state = state
        self.reason = reason or message


class SceneGenerationRequiredError(RuntimeError):
    """Raised when a dynamic story scene fails to produce a fresh generated image and static reference fallback is forbidden."""
    def __init__(self, message: str, *, episode_id: str = "", scene_idx: int = 0, reason: str = "") -> None:
        super().__init__(message)
        self.episode_id = episode_id
        self.scene_idx = scene_idx
        self.reason = reason or message


# Verified conservative solo-face crop boxes (read-only from immutable studio/characters/{cid}.jpg)
# Trims ONLY outer edges where neighboring cats' ears appear so FLUX.2 Klein 4B gets 100% pure solo identity!
_CANONICAL_SOLO_FACE_CROP_BOXES: dict[str, tuple[float, float, float, float]] = {
    "zozo": (0.14, 0.02, 0.94, 0.96),
    "bondoq": (0.14, 0.00, 0.90, 0.88),
    "sambo": (0.12, 0.02, 0.92, 0.78),
    "tota": (0.08, 0.02, 0.92, 0.96),
}


def prepare_clean_solo_face_ref_b64(character_id: str) -> str:
    """Reads immutable studio/characters/{cid}.jpg (read-only) and returns a 512x512 solo-face JPEG base64
    for 1:1 natural identity conditioning without ever modifying the canonical file on disk."""
    cid = characterId_safe(character_id)
    ref_p = Path(__file__).resolve().parent / "characters" / f"{cid}.jpg"
    if not ref_p.exists():
        return ""
    try:
        import io
        im = Image.open(ref_p).convert("RGB")
        w, h = im.size
        box_f = _CANONICAL_SOLO_FACE_CROP_BOXES.get(cid)
        if box_f:
            crop_box = (int(w * box_f[0]), int(h * box_f[1]), int(w * box_f[2]), int(h * box_f[3]))
            im = im.crop(crop_box)
        im = im.resize((512, 512), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=94)
        return base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return ""


def generate_scene_image_cloudflare(
    character_id: str,
    theme: str,
    scene_prompt_en: str,
    out_jpg: Path,
    is_vertical: bool = True,
    character_ids: list[str] | None = None,
    episode_id: str = "",
    scene_index: int = -1,
    director_shot: dict[str, Any] | None = None,
    status_out: dict[str, Any] | None = None,
) -> Path | None:
    """V4 Primary ($0 — <=90% daily free ceiling = 9,000 Neurons/day!):
    Calls P2Media Cloudflare Workers AI @cf/black-forest-labs/flux-2-klein-4b (Apache-2.0, multi-reference input_image_0..3)."""
    global _CF_FLUX_EXHAUSTED, _CF_FLUX_LAST_REASON
    if _CF_FLUX_EXHAUSTED:
        if isinstance(status_out, dict):
            status_out.update({"state": "QUOTA_EXHAUSTED", "provider": "cloudflare_workers_ai", "reason": _CF_FLUX_LAST_REASON or "Cloudflare daily neuron quota already exhausted"})
        return None
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    if not base:
        if isinstance(status_out, dict):
            status_out.update({"state": "CONFIG_MISSING", "provider": "cloudflare_workers_ai", "reason": "CREATOR_OS_BASE_URL is not configured"})
        return None
    key = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    hdrs = {"Content-Type": "application/json", "User-Agent": "CreatorOS-Flux2-Klein-Bridge/4.0"}
    if key:
        hdrs["Authorization"] = f"Bearer {key}"
    cids = [characterId_safe(c) for c in (character_ids or [character_id]) if str(c).strip()][:4]
    if not cids:
        cids = [characterId_safe(character_id)]
    payload: dict[str, Any] = {
        "character_id": cids[0],
        "character_ids": cids,
        "scene_theme": theme,
        "scene_image_prompt_en": scene_prompt_en,
        "is_vertical": is_vertical,
        "width": 576 if is_vertical else 1024,
        "height": 1024 if is_vertical else 576,
        "episode_id": episode_id,
        "scene_index": scene_index,
    }
    solo_ref_b64 = prepare_clean_solo_face_ref_b64(cids[0])
    if solo_ref_b64:
        payload["reference_image_base64"] = solo_ref_b64
    if isinstance(director_shot, dict) and director_shot:
        payload["director_shot"] = director_shot
    try:
        req = urllib.request.Request(
            f"{base}/api/scene-image",
            data=json.dumps(payload).encode("utf-8"),
            headers=hdrs,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=50) as r:
            d = json.loads(r.read().decode("utf-8"))
        b64 = str(d.get("image_base64") or "")
        if d.get("ok") and len(b64) > 1000:
            raw = base64.b64decode(b64)
            out_jpg.write_bytes(raw)
            if isinstance(status_out, dict):
                status_out.update({
                    "state": "OK",
                    "provider": "cloudflare_workers_ai",
                    "model": d.get("model") or "@cf/black-forest-labs/flux-2-klein-4b",
                    "reference_role": d.get("reference_role") or "identity_conditioning_only",
                    "reference_ids": d.get("character_manifest") or cids,
                    "prompt_sha256": d.get("prompt_sha256") or "",
                    "prompt_sent_preview": d.get("prompt_sent_preview") or scene_prompt_en[:240],
                    "director_shot_applied": d.get("director_shot_applied") or {},
                    "neurons_estimated": d.get("neurons_estimated"),
                    "budget_remaining_90pct": d.get("budget_remaining_90pct"),
                })
            print(
                f"[CLOUDFLARE FLUX.2 KLEIN 4B] {cids} ({theme}) -> {d.get('model')} "
                f"({len(raw)} bytes, sha={d.get('prompt_sha256')}, est={d.get('neurons_estimated')} neurons, rem={d.get('budget_remaining_90pct')})"
            )
            return out_jpg
    except urllib.error.HTTPError as he:
        err_txt = ""
        try:
            err_txt = he.read().decode("utf-8", errors="ignore")[:260]
        except Exception:
            pass
        if "BUDGET_BLOCKED" in err_txt or "4006" in err_txt or "allocation" in err_txt.lower() or he.code in (402, 429):
            _CF_FLUX_EXHAUSTED = True
            _CF_FLUX_LAST_REASON = f"HTTP {he.code}: {err_txt[:180]}"
            if isinstance(status_out, dict):
                status_out.update({"state": "QUOTA_EXHAUSTED", "http_code": he.code, "provider": "cloudflare_workers_ai", "reason": _CF_FLUX_LAST_REASON})
            print(f"[BUDGET/QUOTA GUARD] Cloudflare FLUX.2 Klein 4B halted safely ({he.code}: {err_txt[:140]}) — ZERO static-reference fallback!")
        else:
            if isinstance(status_out, dict):
                status_out.update({"state": "ERROR", "http_code": he.code, "provider": "cloudflare_workers_ai", "reason": f"HTTP {he.code}: {err_txt[:180]}"})
            print(f"[IMAGE GEN] Cloudflare FLUX.2 Klein bridge HTTP {he.code}: {err_txt}")
    except Exception as e:
        if isinstance(status_out, dict):
            status_out.update({"state": "ERROR", "provider": "cloudflare_workers_ai", "reason": str(e)[:180]})
        print(f"[IMAGE GEN] Cloudflare FLUX.2 Klein bridge unavailable ({e})")
    return None


def generate_scene_image_huggingface(
    character_id: str,
    scene_prompt_en: str,
    out_jpg: Path,
    is_vertical: bool = True,
) -> Path | None:
    """Tier 1C (FREE via HF_TOKEN + Inference Providers):
    Uses TRUE image-to-image editing (Qwen/Qwen-Image-Edit [ungated] -> FLUX.1-Kontext-dev) with our canonical cat photo
    so the EXACT same cat is rendered seamlessly inside AGT-15 Malek's dynamic location with ZERO ugly cutouts!"""
    hf_token = os.environ.get("HF_TOKEN", "").strip()
    if not hf_token or not scene_prompt_en.strip():
        return None
    char_descs = {
        "zozo": "calico tricolor shorthair cat (black patch over left eye/ear, orange tabby right cheek, white muzzle and chest, yellow-green eyes)",
        "sambo": "chubby chunky solid jet-black shorthair cat with wide bright yellow-green eyes",
        "bondoq": "ginger-orange and white bicolor tabby cat with white blaze on nose, white chest, amber-green eyes",
        "tota": "elegant chic seal-point Siamese cat with cream coat, dark chocolate-brown face mask and ears, icy blue eyes",
    }
    desc = char_descs.get(character_id, "expressive Egyptian house cat")
    ref_img_path = resolve_puppet_image("cctv_3am", character_id) or resolve_puppet_image("zozo_podcast", character_id)

    edit_prompt = (
        f"Keep ONLY this exact same {desc} from the input photo (exact fur pattern, facial markings, whiskers, ear shape and eye color), "
        f"and place this single cat naturally inside a brand-new full-bleed photorealistic 35mm DSLR vertical 9:16 scene: {scene_prompt_en.strip()}. "
        "Natural matching scene lighting on the cat's fur, expressive natural pose, clear unobstructed face looking toward camera, "
        "BOTH EYES OPEN, MOUTH RELAXED CLOSED ready for lip-sync, STRICTLY NO glasses, NO hats, NO text, NO watermark, NO second cat."
    )
    t2i_prompt = (
        f"Photorealistic 35mm DSLR {'vertical 9:16' if is_vertical else 'widescreen 16:9'} cinema photograph of a single {desc}, "
        f"{scene_prompt_en.strip()}, natural scene lighting on fur, clear unobstructed face with closed mouth ready for lip-sync, "
        "NO glasses, NO hats, NO text, NO watermark, NO second cat."
    )

    try:
        from huggingface_hub import InferenceClient  # type: ignore
        client = InferenceClient(provider="auto", api_key=hf_token, timeout=75)

        # 1) Best quality & 100% character identity lock: Image-to-Image (Qwen-Image-Edit [ungated] -> FLUX.1-Kontext-dev)
        if ref_img_path and ref_img_path.exists():
            ref_bytes = ref_img_path.read_bytes()
            for i2i_model in ("Qwen/Qwen-Image-Edit", "black-forest-labs/FLUX.1-Kontext-dev"):
                try:
                    img = client.image_to_image(ref_bytes, prompt=edit_prompt[:950], model=i2i_model)
                    if img is not None:
                        img.convert("RGB").save(out_jpg, format="JPEG", quality=93)
                        if out_jpg.exists() and out_jpg.stat().st_size > 10000:
                            print(f"[HF I2I FREE] {character_id} -> {i2i_model} ({out_jpg.stat().st_size} bytes, ZERO cutout!)")
                            return out_jpg
                except Exception as ie:
                    print(f"[WARN] HF I2I {i2i_model} failed for {character_id}: {ie}")

        # 2) Text-to-Image fallback on ungated live HF Router models (Qwen/Qwen-Image -> FLUX.1-schnell)
        for t2i_model in ("Qwen/Qwen-Image", "black-forest-labs/FLUX.1-schnell"):
            try:
                img = client.text_to_image(
                    t2i_prompt[:950],
                    model=t2i_model,
                    width=576 if is_vertical else 1024,
                    height=1024 if is_vertical else 576,
                )
                if img is not None:
                    img.convert("RGB").save(out_jpg, format="JPEG", quality=93)
                    if out_jpg.exists() and out_jpg.stat().st_size > 10000:
                        print(f"[HF T2I FREE] {character_id} -> {t2i_model} ({out_jpg.stat().st_size} bytes, ZERO cutout!)")
                        return out_jpg
            except Exception as te:
                print(f"[WARN] HF T2I {t2i_model} failed for {character_id}: {te}")
    except Exception as e:
        print(f"[WARN] HF InferenceClient unavailable ({e})")
    return None


def characterId_safe(cid: str) -> str:
    return re.sub(r"[^a-z0-9_-]", "", str(cid or "zozo").lower()) or "zozo"


def crop_to_canvas_aspect(img_path: Path, is_vertical: bool = True) -> Image.Image:
    """Crops source image cleanly to target 9:16 or 16:9 aspect BEFORE Vision landmark detection."""
    src = Image.open(img_path).convert("RGB")
    target_r = (9.0 / 16.0) if is_vertical else (16.0 / 9.0)
    src_r = src.width / src.height
    if abs(src_r - target_r) > 0.02:
        if src_r > target_r:
            nw = int(src.height * target_r)
            src = src.crop(((src.width - nw) // 2, 0, (src.width + nw) // 2, src.height))
        else:
            nh = int(src.width / target_r)
            src = src.crop((0, (src.height - nh) // 2, src.width, (src.height + nh) // 2))
    return src


def detect_cat_face_landmarks_vision(img_path: Path, fallback_char_id: str, is_vertical: bool = True) -> dict[str, Any]:
    """Uses Gemini Vision (free tier!) AFTER 9:16 crop to audit character match + extract IPD mouth/eye coordinates."""
    fallback = PODCAST_LANDMARKS.get(fallback_char_id, PODCAST_LANDMARKS["zozo"])
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not (api_key and img_path.exists()):
        return fallback
    cropped = crop_to_canvas_aspect(img_path, is_vertical=is_vertical)
    # Overwrite img_path with exact target aspect ratio so render_fullscreen_cinema_scene aligns 1:1!
    cropped.save(img_path, format="JPEG", quality=93)
    b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
    expected_map = {
        "zozo": "calico tricolor cat (black+orange+white patches, yellow-green eyes, NO glasses)",
        "sambo": "solid jet-black cat (yellow-green eyes, NO glasses)",
        "bondoq": "ginger-orange & white bicolor tabby cat (amber-green eyes, NO glasses)",
        "tota": "seal-point Siamese cat (cream body, dark brown face mask, bright icy blue eyes, NO glasses)",
    }
    expected_desc = expected_map.get(fallback_char_id, "clean natural cat face")
    prompt = (
        f"Check if this image matches '{expected_desc}' cleanly without glasses/deformities, and locate: "
        "(1) the EXACT horizontal mouth lip-split center where the lower jaw separates from the upper whisker pads (BELOW the philtrum/whisker pads, right ABOVE the lower chin — NEVER on the nose!), "
        "and (2) left/right pupil centers (0.0 to 1.0). "
        'Return STRICT JSON ONLY: {"match_ok":true/false,"mouth":[mx,my],"eye_l":[lx,ly],"eye_r":[rx,ry]}'
    )
    for model in ("gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-3.5-flash"):
        for attempt in range(2):
            try:
                if model.startswith("gemini-4"):
                    req = urllib.request.Request(
                        "https://generativelanguage.googleapis.com/v1beta/interactions",
                        data=json.dumps({
                            "model": model,
                            "input": [
                                {"type": "text", "text": prompt},
                                {"type": "image", "data": b64, "mime_type": "image/jpeg"},
                            ],
                            "generation_config": {"temperature": 0.1, "max_output_tokens": 2048, "thinking_level": "low"},
                        }).encode("utf-8"),
                        headers={"Content-Type": "application/json", "x-goog-api-key": api_key, "Api-Revision": "2026-05-20"},
                        method="POST",
                    )
                    with urllib.request.urlopen(req, timeout=32) as r:
                        d = json.loads(r.read().decode("utf-8"))
                    txt = "".join(
                        str(b.get("text", ""))
                        for st in (d.get("steps") or []) if st.get("type") == "model_output"
                        for b in (st.get("content") or []) if b.get("type") == "text"
                    ) or "".join(str(o.get("text", "")) for o in (d.get("outputs") or []) if o.get("text"))
                else:
                    gcfg = {"temperature": 0.1, "maxOutputTokens": 2048, "responseMimeType": "application/json", "thinkingConfig": {"thinkingLevel": "low"}}
                    body = {
                        "contents": [{"role": "user", "parts": [{"text": prompt}, {"inlineData": {"mimeType": "image/jpeg", "data": b64}}]}],
                        "generationConfig": gcfg,
                    }
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
                    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
                    with urllib.request.urlopen(req, timeout=28) as r:
                        d = json.loads(r.read().decode("utf-8"))
                    txt = "".join(p.get("text", "") for p in d["candidates"][0]["content"]["parts"] if not p.get("thought") and p.get("text"))
                s, e = txt.find("{"), txt.rfind("}")
                parsed = json.loads(txt[s : e + 1]) if (s != -1 and e > s) else {}
                if parsed.get("match_ok") is False:
                    return {"match_ok": False, **fallback}
                if isinstance(parsed.get("mouth"), list) and isinstance(parsed.get("eye_l"), list) and isinstance(parsed.get("eye_r"), list):
                    mx, my = float(parsed["mouth"][0]), float(parsed["mouth"][1])
                    lx, ly = float(parsed["eye_l"][0]), float(parsed["eye_l"][1])
                    rx, ry = float(parsed["eye_r"][0]), float(parsed["eye_r"][1])
                    ipd = math.hypot(rx - lx, ry - ly)
                    if 0.18 <= mx <= 0.82 and 0.18 <= my <= 0.82 and 0.08 <= ipd <= 0.45:
                        erx = round(ipd * 0.24, 4)
                        ery = round(ipd * 0.115, 4)
                        return {
                            "match_ok": True,
                            "mouth": (mx, my),
                            "mouth_w": round(max(0.055, min(0.11, ipd * 0.37)), 4),
                            "max_drop": round(max(0.018, min(0.032, ipd * 0.125)), 4),
                            "eye_l": (lx, ly, erx, ery),
                            "eye_r": (rx, ry, erx, ery),
                        }
            except Exception as e:
                print(f"[WARN] Vision landmarks ({model} try {attempt+1}): {e}")
    return fallback


def resolve_puppet_image(theme: str, char_id: str) -> Path | None:
    p = PUPPETS_DIR / theme / f"{char_id}.jpg"
    if p.exists():
        return p
    tl = theme.lower()
    if "podcast" in tl:
        p_pod = PUPPETS_DIR / "zozo_podcast" / f"{char_id}.jpg"
        if p_pod.exists():
            return p_pod
    # Never slap a podcast microphone onto non-podcast stories when Cloudflare Flux hits daily cap!
    p_clean = PUPPETS_DIR / "cctv_3am" / f"{char_id}.jpg"
    if p_clean.exists():
        return p_clean
    p2 = PUPPETS_DIR / "zozo_podcast" / f"{char_id}.jpg"
    return p2 if p2.exists() else None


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


# 9 Rhubarb Phonetic Viseme Mouth Geometries (open_amt, width_scale, roundness, tongue_amt)
RHUBARB_VISEME_SHAPES: dict[str, tuple[float, float, float, float]] = {
    "X": (0.00, 0.90, 0.0, 0.00),  # Silence / closed
    "A": (0.06, 0.92, 0.0, 0.00),  # M / B / P pressed lips
    "B": (0.30, 0.88, 0.0, 0.08),  # Tight consonants (S / T / K / ر / س)
    "C": (0.60, 1.06, 0.0, 0.20),  # E / I / ع medium horizontal open
    "D": (0.98, 1.14, 0.0, 0.45),  # AA / آ / أ wide open jaw + tongue
    "E": (0.68, 0.72, 0.85, 0.18), # O / أو rounded open
    "F": (0.36, 0.56, 1.00, 0.06), # U / F / V / وُ puckered narrow
    "G": (0.44, 0.98, 0.0, 0.15),  # F / V upper lip bite
    "H": (0.56, 0.96, 0.0, 0.52),  # L / N / ل visible tongue
}


def infer_scene_emotion(voiceover: str, character_id: str) -> str:
    """SyncToon-style emotion director: infers facial expression & camera energy from Arabic dialogue + cat persona."""
    txt = str(voiceover or "")
    if any(k in txt for k in ("الحق", "أغمى", "خايف", "ميت", "شفطت", "يستخبى", "الراجل", "المفتاح", "الكالون", "كبسة", "والله ما")):
        return "scared"
    if any(k in txt for k in ("انطق", "اكتموا", "هفضح", "حواوشي", "غدّار", "أرميك", "جريمة", "فوراً", "تصفية", "اثبت")):
        return "angry"
    if any(k in txt for k in ("بيئة", "شياكة", "يا لهوي", "يا نهار", "كومباوند", "بؤبؤ", "ورشة", "يا روحي")):
        return "smug"
    if "!" in txt or "؟!" in txt:
        return "shocked"
    return {"zozo": "angry", "sambo": "scared", "tota": "smug", "bondoq": "shocked"}.get(character_id, "playful")


def extract_rhubarb_visemes(wav_path: Path, total_frames: int, fps: int, env: list[float]) -> list[tuple[float, float, float, float]]:
    """Extracts true frame-by-frame phonetic mouth visemes via DanielSWolf/rhubarb-lip-sync (--recognizer phonetic),
    falling back smoothly to RMS-driven dynamic viseme cycling when rhubarb binary is absent."""
    rhubarb_bin = shutil.which("rhubarb")
    raw_shapes: list[tuple[float, float, float, float]] = []
    if rhubarb_bin and wav_path.exists():
        tmp_wav = wav_path.with_suffix(".rhub.wav")
        try:
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-i", str(wav_path), "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", str(tmp_wav)],
                check=True,
                timeout=20,
            )
            res = subprocess.run(
                [rhubarb_bin, "-r", "phonetic", "-f", "json", str(tmp_wav)],
                capture_output=True,
                text=True,
                check=True,
                timeout=35,
            )
            data = json.loads(res.stdout or "{}")
            cues = data.get("mouthCues") or []
            if cues:
                print(f"[RHUBARB PHONETIC] Extracted {len(cues)} Arabic viseme cues from {wav_path.name}")
                ci = 0
                for f in range(total_frames):
                    t = f / fps
                    while ci + 1 < len(cues) and float(cues[ci + 1].get("start", 0.0)) <= t:
                        ci += 1
                    code = str(cues[ci].get("value", "X")).upper()
                    o, w_s, rnd, tng = RHUBARB_VISEME_SHAPES.get(code, RHUBARB_VISEME_SHAPES["X"])
                    # Blend gently with real voice loudness so breath pauses always stay cleanly closed
                    v = env[f] if f < len(env) else 0.0
                    if v < 0.06 and code == "X":
                        raw_shapes.append((0.0, 0.90, 0.0, 0.0))
                    else:
                        # Hybrid Rhubarb phonetic viseme + real Arabic vocal energy so mouths open visibly on every syllable!
                        eff_open = min(1.0, max(o * (0.85 + 0.30 * v), v * 0.88))
                        raw_shapes.append((eff_open, w_s, rnd, max(tng, eff_open * 0.42)))
        except Exception as e:
            print(f"[WARN] Rhubarb phonetic fallback to RMS visemes: {e}")
        finally:
            tmp_wav.unlink(missing_ok=True)

    if not raw_shapes:
        # Smooth spectral-style fallback cycling C/D/E/B shapes cleanly with voice amplitude (zero harsh flicker)
        cycle = ["B", "C", "D", "E", "C", "F", "D", "H"]
        for f in range(total_frames):
            v = env[f] if f < len(env) else 0.0
            if v < 0.07:
                raw_shapes.append((0.0, 0.90, 0.0, 0.0))
            else:
                code = cycle[(f // 3) % len(cycle)]
                o, w_s, rnd, tng = RHUBARB_VISEME_SHAPES[code]
                raw_shapes.append((min(1.0, v * (0.60 + 0.45 * o)), w_s, rnd, tng * v))

    # Temporal smoothing across frames so mouth transitions glide organically like real animation (zero jitter!)
    smoothed: list[tuple[float, float, float, float]] = []
    co, cw, cr, ct = 0.0, 0.92, 0.0, 0.0
    for o, w_s, rnd, tng in raw_shapes:
        a = 0.58 if o > co else 0.44
        co = co + a * (o - co)
        cw = cw + 0.45 * (w_s - cw)
        cr = cr + 0.45 * (rnd - cr)
        ct = ct + 0.45 * (tng - ct)
        smoothed.append((co, cw, cr, ct))
    return smoothed


def _sanitize_bg_prompt_no_animals(raw_prompt: str) -> str:
    """Strips stray cat/character/animal nouns from AGT-15 Malek's dynamic location prompt WITHOUT hardcoding rooms!"""
    banned = (
        r"\b(cat|cats|kitten|kittens|feline|pet|pets|animal|animals|zozo|sambo|bondoq|tota|"
        r"calico|tabby|siamese|chubby|ginger|tricolor|fur|whiskers|paws|ears|eyes|muzzle|"
        r"portrait|close-up|closeup|headshot|face|talking|speaking|shouting|screaming|arguing|"
        r"laughing|staring|looking|sitting|standing|holding|running|chasing)\b"
    )
    cleaned = re.sub(banned, " ", str(raw_prompt or ""), flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,.-")
    if len(cleaned) < 12:
        return "Empty atmospheric architectural environment background matching Cairo daily life"
    return f"Empty unoccupied environment background: {cleaned[:180]}"


def generate_pollinations_background(bg_prompt_en: str, out_jpg: Path, is_vertical: bool = True, seed: int = 42) -> Path | None:
    """Fetches AGT-15 Malek's exact dynamic story location ($0) with deduplicated cache + polite spacing (anti-402!) +
    episode-location angle-variant fallback so scenes NEVER drop back to the dark cctv_3am router wall!"""
    global _LAST_POLLINATIONS_TS, _EPISODE_LAST_DYNAMIC_BG
    if not bg_prompt_en or not bg_prompt_en.strip():
        return None
    import hashlib
    import time as _ptime
    import urllib.parse
    w_req, h_req = (576, 1024) if is_vertical else (1024, 576)
    env_only = _sanitize_bg_prompt_no_animals(bg_prompt_en)
    cache_dir = out_jpg.parent / "pollinations_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    # Deduplicate by exact dynamic location prompt so scenes in the same room share 1 master location (ZERO HTTP 402!)
    ck = hashlib.sha1(f"v40|{env_only}|{w_req}x{h_req}".encode("utf-8")).hexdigest()[:16]
    cached_bg = cache_dir / f"{ck}.jpg"
    if cached_bg.exists() and cached_bg.stat().st_size > 6000:
        shutil.copy2(cached_bg, out_jpg)
        _EPISODE_LAST_DYNAMIC_BG = cached_bg
        return out_jpg
    clean_p = (
        f"{env_only}, empty architectural background only, soft shallow depth of field 85mm bokeh, "
        "cinematic realistic lighting, strictly uninhabited, zero creatures, zero people, zero text"
    )
    url = f"https://image.pollinations.ai/prompt/{urllib.parse.quote(clean_p)}?width={w_req}&height={h_req}&model=flux&nologo=true&seed={seed}"
    for attempt in range(2):
        # Polite 3.5s spacing between fresh Pollinations requests prevents burst HTTP 402 rate-limiting!
        gap = _ptime.time() - _LAST_POLLINATIONS_TS
        if _LAST_POLLINATIONS_TS > 0 and gap < 3.6:
            _ptime.sleep(3.6 - gap)
        _LAST_POLLINATIONS_TS = _ptime.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "P2Media-Director-V4/1.0"})
            with urllib.request.urlopen(req, timeout=25) as r:
                raw = r.read()
            if len(raw) < 6000 or "image" not in str(r.headers.get("Content-Type", "")).lower():
                continue
            tmp = out_jpg.with_suffix(".poll_raw.jpg")
            tmp.write_bytes(raw)
            im = Image.open(tmp).convert("RGB")
            # Crop bottom 9% cleanly so zero pollinations.ai corner badge ever appears!
            im = im.crop((0, 0, im.width, int(im.height * 0.91)))
            im.save(out_jpg, format="JPEG", quality=92)
            shutil.copy2(out_jpg, cached_bg)
            _EPISODE_LAST_DYNAMIC_BG = cached_bg
            tmp.unlink(missing_ok=True)
            print(f"[AGT-15 DYNAMIC BG] Generated location ({im.width}x{im.height}, {len(raw)} bytes): {env_only[:75]}")
            return out_jpg
        except Exception as e:
            print(f"[WARN] Dynamic BG try {attempt+1} ({e})")
            if attempt == 0:
                _ptime.sleep(5.0)
    # Anti-Dark-Room Fallback: if location #2 hit Pollinations 402, synthesize a reverse-angle / cropped variant of
    # this episode's own dynamic location #1 so ALL 6 scenes stay inside the episode's dynamic story world!
    if _EPISODE_LAST_DYNAMIC_BG and _EPISODE_LAST_DYNAMIC_BG.exists():
        try:
            base_bg = Image.open(_EPISODE_LAST_DYNAMIC_BG).convert("RGB").transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            bw2, bh2 = base_bg.size
            crop_bg = base_bg.crop((int(bw2 * 0.08), int(bh2 * 0.06), int(bw2 * 0.92), int(bh2 * 0.94))).resize((bw2, bh2), Image.Resampling.LANCZOS)
            crop_bg.save(out_jpg, format="JPEG", quality=92)
            print(f"[AGT-15 DYNAMIC BG] Reused episode dynamic location (reverse-angle variant) to avoid dark fallback!")
            return out_jpg
        except Exception:
            pass
    return None


def composite_cat_onto_story_bg(cat_rgb: Image.Image, bg_path: Path, lm: dict[str, Any]) -> Image.Image:
    """Segments canonical dark-studio cat cleanly via OpenCV GrabCut (protecting head, ears, whiskers & chest)
    and composites onto the Pollinations story background while preserving 100.0% exact mouth/eye pixel coordinates!"""
    try:
        import cv2
        import numpy as np

        w, h = cat_rgb.size
        bg = Image.open(bg_path).convert("RGB")
        # Cover-crop & softly defocus background for true DSLR 85mm f/1.8 portrait separation
        tr = w / h
        sr = bg.width / bg.height
        if sr > tr:
            nw = int(bg.height * tr)
            bg = bg.crop(((bg.width - nw) // 2, 0, (bg.width - nw) // 2 + nw, bg.height))
        else:
            nh = int(bg.width / tr)
            bg = bg.crop((0, (bg.height - nh) // 2, bg.width, (bg.height - nh) // 2 + nh))
        bg = bg.resize((w, h), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(radius=3.5))
        bg = ImageEnhance.Brightness(bg).enhance(0.76)

        # Downscale for ultra-fast CPU GrabCut (~0.45s) with ANATOMICAL CAT SILHOUETTE (ZERO rectangular halo behind ears!)
        sw, sh = 270, max(152, int(270 * h / w))
        small_bgr = cv2.cvtColor(np.array(cat_rgb.resize((sw, sh), Image.Resampling.BILINEAR)), cv2.COLOR_RGB2BGR)
        mask = np.full((sh, sw), cv2.GC_BGD, dtype=np.uint8)

        mx, my = float(lm["mouth"][0]), float(lm["mouth"][1])
        ey = (float(lm["eye_l"][1]) + float(lm["eye_r"][1])) * 0.5
        cx, cy_head = int(mx * sw), int(((ey + my) * 0.5) * sh)
        # Generous probable-foreground covering tall ears (up to ey - 0.28) AND grounded shoulders down to bottom!
        cv2.ellipse(mask, (cx, int((ey - 0.07) * sh)), (int(sw * 0.42), int(sh * 0.24)), 0, 0, 360, int(cv2.GC_PR_FGD), -1)
        cv2.ellipse(mask, (cx, int((my + 0.26) * sh)), (int(sw * 0.44), int(sh * 0.30)), 0, 0, 360, int(cv2.GC_PR_FGD), -1)
        # Definite foreground strictly inside face, ear bases & chest core
        cv2.ellipse(mask, (cx, cy_head), (int(sw * 0.21), int(sh * 0.11)), 0, 0, 360, int(cv2.GC_FGD), -1)
        cv2.ellipse(mask, (cx, int((my + 0.20) * sh)), (int(sw * 0.24), int(sh * 0.16)), 0, 0, 360, int(cv2.GC_FGD), -1)
        # Definite background only along the top ceiling strip & narrow outer left/right wall edges
        mask[0 : int(max(0.08, ey - 0.28) * sh), :] = cv2.GC_BGD
        mask[:, 0 : int(sw * 0.05)] = cv2.GC_BGD
        mask[:, int(sw * 0.95) : sw] = cv2.GC_BGD

        bgd_m = np.zeros((1, 65), np.float64)
        fgd_m = np.zeros((1, 65), np.float64)
        cv2.grabCut(small_bgr, mask, None, bgd_m, fgd_m, 5, cv2.GC_INIT_WITH_MASK)
        fg_bin = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

        # Keep largest connected component (the cat) & clean small stray islands
        num_l, labels, stats, _ = cv2.connectedComponentsWithStats(fg_bin)
        if num_l > 1:
            largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
            fg_bin = np.where(labels == largest, 255, 0).astype(np.uint8)
        fg_ratio = float(np.mean(fg_bin > 127))
        if fg_ratio < 0.16 or fg_ratio > 0.80:
            return cat_rgb

        # Smooth morphological close + light 3x3 inward trim + feather so fur blends cleanly with ZERO cyan rim halo!
        kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
        fg_bin = cv2.morphologyEx(fg_bin, cv2.MORPH_CLOSE, kern)
        fg_bin = cv2.erode(fg_bin, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)), iterations=1)
        fg_mask = cv2.resize(fg_bin, (w, h), interpolation=cv2.INTER_LINEAR)
        fg_mask = cv2.GaussianBlur(fg_mask, (13, 13), 0).astype(np.float32) / 255.0

        yy = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
        cat_arr = np.array(cat_rgb, dtype=np.float32)
        # De-spill cool cyan night-cam rim light on outer silhouette edge (especially black Sambo fur!)
        edge_ring = ((fg_mask > 0.04) & (fg_mask < 0.94))
        if np.any(edge_ring):
            r_c, g_c, b_c = cat_arr[..., 0], cat_arr[..., 1], cat_arr[..., 2]
            cyan_spill = edge_ring & ((b_c - r_c) > 16.0)
            if np.any(cyan_spill):
                cat_arr[..., 2] = np.where(cyan_spill, r_c + 6.0, b_c)
                cat_arr[..., 1] = np.where(cyan_spill, np.minimum(g_c, r_c + 8.0), g_c)
        bg_arr = np.array(bg, dtype=np.float32)
        comp = cat_arr * fg_mask[..., None] + bg_arr * (1.0 - fg_mask[..., None])
        # Subtle bottom dark gradient so captions & equalizer sit with ultra-clean readability
        bot_dark = np.clip((yy - 0.68) / 0.32, 0.0, 1.0) * 0.82
        comp = comp * (1.0 - bot_dark[..., None])
        return Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8))
    except Exception as e:
        print(f"[WARN] Cat background compositing fallback to original portrait ({e})")
        return cat_rgb


def apply_facial_lipsync_and_blink(
    base_rgb: Image.Image,
    lm: dict[str, Any],
    mouth_open: float,
    blink_amt: float,
    use_lip_sync: bool = True,
    viseme_shape: tuple[float, float, float, float] | None = None,
    emotion: str = "playful",
) -> Image.Image:
    """Applies Rhubarb viseme-driven OpenCV jaw-drop lip-sync + SyncToon emotion brows + sampled-fur eyelid blink."""
    w, h = base_rgb.size
    out = base_rgb.copy()

    v_open, v_wscale, v_round, v_tongue = viseme_shape if viseme_shape is not None else (mouth_open, 1.0, 0.0, 0.35 * mouth_open)

    # 1. GENIUS ANATOMICAL CPU FELINE JAW-DROP LIP-SYNC (Fur-Sampled Natural Shadow + Whisker-Pad Lift, ZERO solid sticker blobs!)
    if use_lip_sync and v_open > 0.06:
        mx = int(lm["mouth"][0] * w)
        my = int(lm["mouth"][1] * h)
        mw = int(lm["mouth_w"] * w * v_wscale)
        max_drop = int(lm["max_drop"] * h)
        # Calibrated natural feline vocal amplitude (keeps organic cat anatomy & eliminates harsh synthetic dark blobs!)
        drop = max(3, int(round(v_open * max_drop * (1.12 + 0.18 * v_round))))

        used_cv2_warp = False
        try:
            import cv2
            import numpy as np

            roi_hw = max(56, int(max(mw, int(lm["mouth_w"] * w)) * 1.85))
            roi_top = max(44, int(max_drop * 1.8))
            roi_bot = max(84, int(max_drop * 3.8))
            rx0 = max(0, mx - roi_hw)
            rx1 = min(w, mx + roi_hw)
            ry0 = max(0, my - roi_top)
            ry1 = min(h, my + roi_bot)

            roi_rgb = np.array(out.crop((rx0, ry0, rx1, ry1)), dtype=np.float32)
            rh, rw = roi_rgb.shape[:2]
            lmx = float(mx - rx0)
            lmy = float(my - ry0)

            yy, xx = np.mgrid[0:rh, 0:rw].astype(np.float32)
            dx = (xx - lmx) / max(12.0, float(mw) * 0.58)
            dy = yy - lmy

            # Horizontal bell-curve falloff + subtle organic whisker-pad lift on upper lip (dy < 0)
            gx = np.exp(-0.5 * (dx ** 2))
            jaw_sig = max(16.0, float(max_drop) * 2.05)
            lower_mask = np.where(dy >= 0.0, np.exp(-0.5 * ((dy - drop * 0.40) / jaw_sig) ** 2), 0.0)
            upper_pad_mask = np.where(
                (dy < 0.0) & (dy > -max(14.0, float(max_drop) * 1.3)),
                np.exp(-0.5 * ((dy + max(6.0, float(max_drop) * 0.55)) / max(8.0, float(max_drop) * 0.55)) ** 2),
                0.0,
            )

            disp_y = (drop * gx * lower_mask) - (drop * 0.22 * gx * upper_pad_mask)
            # Subtle cheek/muzzle outward expansion on wide vowels (A/AA)
            disp_x = ((xx - lmx) / max(18.0, float(mw))) * (drop * 0.14 * (1.0 - 0.5 * v_round)) * lower_mask * gx
            map_x = np.clip(xx - disp_x, 0.0, float(rw - 1)).astype(np.float32)
            map_y = np.clip(yy - disp_y, 0.0, float(rh - 1)).astype(np.float32)

            warped = cv2.remap(roi_rgb, map_x, map_y, interpolation=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT_101)

            # Sample real surrounding muzzle fur color so the mouth shadow blends seamlessly with lighting & fur tone
            sample_y0 = max(0, int(lmy - max(8, drop)))
            sample_y1 = min(rh, int(lmy + max(10, drop)))
            sample_x0 = max(0, int(lmx - mw * 0.6))
            sample_x1 = min(rw, int(lmx + mw * 0.6))
            muzzle_patch = roi_rgb[sample_y0:sample_y1, sample_x0:sample_x1]
            muzzle_mean = muzzle_patch.mean(axis=(0, 1)) if muzzle_patch.size else np.array([95.0, 82.0, 76.0], dtype=np.float32)
            natural_shadow = np.clip(muzzle_mean * 0.24 + np.array([14.0, 7.0, 9.0], dtype=np.float32), 12.0, 58.0)
            natural_tongue = np.clip(muzzle_mean * 0.35 + np.array([128.0, 58.0, 68.0], dtype=np.float32), 60.0, 185.0)

            gap_cy = lmy + drop * (0.42 + 0.06 * v_round)
            gap_rx = max(10.0, float(mw) * (0.48 + 0.12 * v_open) * (1.0 - 0.20 * v_round))
            gap_ry = max(3.2, drop * (0.38 + 0.12 * v_round))
            ell = ((xx - lmx) / gap_rx) ** 2 + ((yy - gap_cy) / gap_ry) ** 2
            upper_clip = np.clip((yy - (lmy - 0.5)) / 4.0, 0.0, 1.0)
            # Soft feathered alpha (max 0.72) preserves natural photographic texture & avoids synthetic solid-blob artifacts!
            cav_alpha = (np.clip(1.0 - ell, 0.0, 1.0) ** 1.35) * upper_clip
            cav_alpha *= min(0.72, 0.42 + 0.30 * v_open)

            tongue_ell = ((xx - lmx) / max(7.0, gap_rx * 0.54)) ** 2 + ((yy - (gap_cy + gap_ry * 0.38)) / max(2.8, gap_ry * 0.42)) ** 2
            tongue_w = np.clip(1.0 - tongue_ell, 0.0, 1.0) * min(0.50, max(v_tongue * 0.8, v_open * 0.35))
            inner_col = natural_shadow * (1.0 - tongue_w[..., None]) + natural_tongue * tongue_w[..., None]
            blended = warped * (1.0 - cav_alpha[..., None]) + inner_col * cav_alpha[..., None]
            out.paste(Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8)), (rx0, ry0))
            used_cv2_warp = True
        except Exception:
            used_cv2_warp = False

        if not used_cv2_warp:
            chin_w = int(mw * 1.18)
            chin_h = int(max_drop * 2.15)
            cx0 = max(0, mx - chin_w // 2)
            cy0 = max(0, my + 2)
            cx1 = min(w, cx0 + chin_w)
            cy1 = min(h, cy0 + chin_h)
            chin_patch = base_rgb.crop((cx0, cy0, cx1, cy1))

            cw, ch = chin_patch.size
            chin_mask = Image.new("L", (cw, ch), 0)
            ImageDraw.Draw(chin_mask).ellipse([int(cw * 0.14), 1, int(cw * 0.86), int(ch * 0.82)], fill=225)
            chin_mask = chin_mask.filter(ImageFilter.GaussianBlur(max(3, cw // 12)))

            cavity = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            cd = ImageDraw.Draw(cavity)
            half_w = int(mw * (0.40 + 0.16 * v_open))
            top_y = my
            bot_y = my + int(drop * 1.15) + 2
            cd.ellipse([mx - half_w, top_y, mx + half_w, bot_y], fill=(24, 12, 14, int(195 * min(1.0, v_open * 1.3))))
            cavity = cavity.filter(ImageFilter.GaussianBlur(3.8))
            out.paste(chin_patch, (cx0, min(h - ch, cy0 + drop)), chin_mask)
            out_rgba = out.convert("RGBA")
            out_rgba.alpha_composite(cavity)
            out = out_rgba.convert("RGB")

    # 2. SYNCTOON EMOTION EYE EXPRESSION + REAL SAMPLED-FUR EYELID BLINK
    eff_blink = blink_amt
    if emotion == "smug":
        eff_blink = max(eff_blink, 0.24)  # Cool chic half-lid sarcastic look
    elif emotion == "angry":
        eff_blink = max(eff_blink, 0.16)  # Fierce focused glare
    if eff_blink > 0.05:
        for key in ("eye_l", "eye_r"):
            ex_f, ey_f, rx_f, ry_f = lm[key]
            ex, ey = int(ex_f * w), int(ey_f * h)
            rx, ry = int(rx_f * w), int(ry_f * h)
            lid_h = max(4, int(ry * 2.15 * eff_blink))
            src_y0 = max(0, ey - ry - lid_h - 4)
            src_y1 = max(src_y0 + 4, ey - ry + 2)
            fur_patch = base_rgb.crop((max(0, ex - rx - 4), src_y0, min(w, ex + rx + 4), src_y1))
            fur_patch = fur_patch.resize((rx * 2 + 8, lid_h + 4), Image.Resampling.BILINEAR)
            fur_patch = ImageEnhance.Brightness(fur_patch).enhance(0.90)

            lmask = Image.new("L", fur_patch.size, 0)
            ImageDraw.Draw(lmask).ellipse([2, 0, fur_patch.width - 3, fur_patch.height - 1], fill=245)
            lmask = lmask.filter(ImageFilter.GaussianBlur(3.0))
            out.paste(fur_patch, (ex - rx - 4, ey - ry - 2), lmask)

            if eff_blink > 0.35:
                dr = ImageDraw.Draw(out)
                crease_y = ey - ry + lid_h - 1
                dr.arc([ex - rx + 2, crease_y - 6, ex + rx - 2, crease_y + 4], 15, 165, fill=(24, 18, 16), width=3)

    return out


def compute_blink_amount(t: float, scene_idx: int) -> float:
    """Guarantees at least 1 natural expressive blink ~1.1s into every short scene + organic follow-up blinks!"""
    first_blink_t = 1.05 + (scene_idx % 3) * 0.25
    blink_dur = 0.18
    if first_blink_t <= t <= first_blink_t + blink_dur:
        return math.sin(((t - first_blink_t) / blink_dur) * math.pi)
    if t > first_blink_t + 1.8:
        period = 2.6 + (scene_idx % 2) * 0.4
        phase = (t - first_blink_t) % period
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
    motion_ref: str = "podcast_hard_cut",
    custom_landmarks: dict[str, Any] | None = None,
    use_lip_sync: bool = True,
    voiceover: str = "",
    bg_prompt_en: str = "",
    director_plan: dict[str, Any] | None = None,
    is_flux_generated: bool = False,
) -> Path:
    """Renders light & fast 30fps DSLR studio video directed by AGT-15 Malek (Dynamic Locations + Locked Podcast Set +
    Rhubarb Phonetic Visemes + Expression/Framing/Gaze/Lighting Tint — ZERO hardcoded rooms!)."""
    w, h = (1080, 1920) if is_vertical else (1920, 1080)
    dp = director_plan or {}
    is_podcast_locked = str(dp.get("episode_mode") or "") == "podcast_locked" or "podcast" in theme.lower()
    total_frames = max(45, int(round(duration_sec * fps)))
    env = extract_voice_envelope(wav_path, total_frames, fps=fps)
    visemes = extract_rhubarb_visemes(wav_path, total_frames, fps=fps, env=env)
    if HAS_P2MOTION_V2:
        env = smooth_motion_trajectory(env, window=7, polyorder=2)
        vo_sm = smooth_motion_trajectory([v[0] for v in visemes], window=5, polyorder=2)
        visemes = [(vo_sm[i], visemes[i][1], visemes[i][2], visemes[i][3]) for i in range(len(visemes))]
    emotion = str(dp.get("expression") or "").strip().lower() or infer_scene_emotion(voiceover, character_id)
    gaze = str(dp.get("gaze_direction") or "camera").strip().lower()
    framing = str(dp.get("framing") or "medium").strip().lower()
    zoom_beat = str(dp.get("zoom_beat") or "slow_push").strip().lower()
    lighting_tint = str(dp.get("lighting_tint") or "neutral").strip().lower()
    accent = CHARACTER_ACCENTS.get(character_id, (250, 204, 21))
    lm = custom_landmarks or PODCAST_LANDMARKS.get(character_id, PODCAST_LANDMARKS["zozo"])
    prof = MOTION_REFERENCE_PROFILES.get(motion_ref, MOTION_REFERENCE_PROFILES["podcast_hard_cut"])

    # Prepare oversized 1.18x base portrait for light & fast framing (closeup/medium/wide) + gaze offset + zoom
    bw, bh = int(w * 1.18), int(h * 1.18)
    src = Image.open(puppet_path).convert("RGB")
    orig_w, orig_h = src.size
    target_r = bw / bh
    src_r = orig_w / orig_h
    if src_r > target_r:
        nw = int(orig_h * target_r)
        cx0 = (orig_w - nw) // 2
        src = src.crop((cx0, 0, cx0 + nw, orig_h))
        if abs(src_r - target_r) > 0.15:
            scale_x = orig_w / nw
            lm = {
                **lm,
                "mouth": ((lm["mouth"][0] * orig_w - cx0) / nw, lm["mouth"][1]),
                "mouth_w": lm["mouth_w"] * scale_x,
                "eye_l": ((lm["eye_l"][0] * orig_w - cx0) / nw, lm["eye_l"][1], lm["eye_l"][2] * scale_x, lm["eye_l"][3]),
                "eye_r": ((lm["eye_r"][0] * orig_w - cx0) / nw, lm["eye_r"][1], lm["eye_r"][2] * scale_x, lm["eye_r"][3]),
            }
    else:
        nh = int(orig_w / target_r)
        cy0 = max(0, min(orig_h - nh, int((orig_h - nh) * 0.36)))
        src = src.crop((0, cy0, orig_w, cy0 + nh))
        if abs(src_r - target_r) > 0.15:
            scale_y = orig_h / nh
            lm = {
                **lm,
                "mouth": (lm["mouth"][0], (lm["mouth"][1] * orig_h - cy0) / nh),
                "max_drop": lm["max_drop"] * scale_y,
                "eye_l": (lm["eye_l"][0], (lm["eye_l"][1] * orig_h - cy0) / nh, lm["eye_l"][2], lm["eye_l"][3] * scale_y),
                "eye_r": (lm["eye_r"][0], (lm["eye_r"][1] * orig_h - cy0) / nh, lm["eye_r"][2], lm["eye_r"][3] * scale_y),
            }
    base_over = src.resize((bw, bh), Image.Resampling.LANCZOS)

    # V4.3 ZERO-CUTOUT POLICY:
    # NEVER paste jagged OpenCV GrabCut cat stickers onto mismatched backgrounds!
    # New story scenes are generated seamlessly in ONE photograph via Cloudflare Flux.2 Dev (input_image_0) or
    # HuggingFace Qwen-Image-Edit / FLUX.1-Kontext-dev (image_to_image). When falling back to studio portraits,
    # keep the clean, intact, natural full-frame photograph with zero cutout halos!

    # Subtle color-grade matching AGT-15 Malek's lighting_tint (fast single-pass on base_over before frame loop!)
    if not is_podcast_locked and not is_flux_generated and lighting_tint in ("warm_sunset", "golden_indoor", "cool_night"):
        r, g, b = base_over.split()
        if lighting_tint == "warm_sunset":
            base_over = Image.merge("RGB", (r.point(lambda p: min(255, int(p * 1.07))), g, b.point(lambda p: int(p * 0.92))))
        elif lighting_tint == "golden_indoor":
            base_over = Image.merge("RGB", (r.point(lambda p: min(255, int(p * 1.04))), g.point(lambda p: min(255, int(p * 1.01))), b.point(lambda p: int(p * 0.94))))
        elif lighting_tint == "cool_night":
            base_over = Image.merge("RGB", (r.point(lambda p: int(p * 0.90)), g.point(lambda p: min(255, int(p * 1.02))), b.point(lambda p: min(255, int(p * 1.08)))))

    if "cctv" in theme and not bg_prompt_en and not is_podcast_locked:
        r, g, b = base_over.split()
        base_over = Image.merge("RGB", (r.point(lambda p: int(p * 0.72)), g.point(lambda p: min(255, int(p * 1.06))), b.point(lambda p: int(p * 0.80))))

    ffmpeg_bin = shutil.which("ffmpeg")
    proc = None
    cv_writer = None
    if ffmpeg_bin:
        proc = subprocess.Popen(
            [
                ffmpeg_bin, "-y", "-v", "error",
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
    else:
        import cv2 as _cv2_out
        cv_writer = _cv2_out.VideoWriter(str(out_mp4), _cv2_out.VideoWriter_fourcc(*"avc1"), float(fps), (w, h))

    # Light & Fast AGT-15 Malek Camera Framing, Gaze Offset & Zoom Beat (zero CPU bloat!)
    frame_base_zoom = {"closeup": 1.12, "medium": 1.04, "wide": 1.00}.get(framing, 1.04)
    gaze_bias_x = {"left": -int(w * 0.028), "right": int(w * 0.028), "camera": 0}.get(gaze, 0)
    beat_delta = {"steady": 0.015, "slow_push": 0.045, "snap_punch": 0.075}.get(zoom_beat, 0.04)
    emotion_v4 = str(dp.get("emotion") or emotion or "curiosity").strip().lower()
    motion_intensity = float(dp.get("motion_intensity") or 0.85)
    emo_tilt = {"angry": 1.25, "anger": 1.25, "scared": 1.45, "fear": 1.45, "shocked": 1.35, "surprise": 1.35, "smug": 0.75, "sarcasm": 0.75}.get(emotion_v4, 1.0)
    emo_zoom = {"angry": 0.026, "anger": 0.026, "shocked": 0.032, "surprise": 0.032, "scared": 0.024, "fear": 0.024, "smug": 0.014, "sarcasm": 0.014}.get(emotion_v4, prof["speech_push"])

    # P2Motion Engine V2.5: Read AGT-15 Malek's selective per-scene motion_selection!
    m_sel = dp.get("motion_selection") if isinstance(dp.get("motion_selection"), dict) else {}
    body_rig_mode = str(m_sel.get("body_rig_mode") or ("idle_breathe" if is_podcast_locked else "weight_shift"))
    cam_move = str(m_sel.get("camera_move") or ("dolly_in" if zoom_beat == "slow_push" else ("punch_zoom" if zoom_beat == "snap_punch" else "steady")))
    use_parallax = bool(m_sel.get("parallax_depth", not is_podcast_locked))
    use_mblur = bool(m_sel.get("motion_blur", False))
    use_physics = bool(m_sel.get("secondary_physics", True))
    env_fx = [str(x) for x in (m_sel.get("environment_fx") or []) if str(x).strip()]
    bpm_val = float(m_sel.get("bpm") or 0.0)

    # CRITICAL VISUAL INTEGRITY INVARIANT (AGT-15 + AGT-11 Gate 7):
    # NEVER stamp fixed PODCAST_LANDMARKS mouth/eyelid ovals onto dynamic FLUX scenes where the cat's head position,
    # scale, and camera angle differ from the fixed podcast portrait! Doing so paints fake mouths onto necks/noses/eyes.
    has_verified_dynamic_landmarks = (
        isinstance(custom_landmarks, dict) and bool(custom_landmarks.get("detected_dynamically"))
    )
    # Only apply 2D landmark mouth/eyelid warp when NOT a dynamic FLUX Short with use_lip_sync=False!
    allow_landmark_facial_warp = (not is_flux_generated) or (has_verified_dynamic_landmarks and bool(use_lip_sync))

    # Build articulated full-body Delaunay cage + Neural Depth-Anything-V2 map ONCE per scene!
    mesh_pts, tri_indices, char_maps = (None, None, None)
    depth_over = None
    spring_state: dict[str, Any] = {}
    if HAS_P2MOTION_V2 and allow_landmark_facial_warp:
        try:
            mesh_pts, tri_indices, char_maps = build_full_body_feline_cage(bw, bh, [lm])
        except Exception as mesh_err:
            print(f"[WARN] P2Motion V3 full-body cage build fallback: {mesh_err}")
            mesh_pts, tri_indices, char_maps = (None, None, None)
    if HAS_P2MOTION_V3 and (use_parallax or is_flux_generated):
        depth_over, depth_meta = estimate_neural_depth_map(base_over, auto_download=False)
        if depth_meta.get("executed"):
            print(f"[P2MOTION V3 DEPTH] Depth-Anything-V2-Small ONNX ran in {depth_meta.get('inference_ms')}ms")

    try:
        for f in range(total_frames):
            t = f / fps
            prog = f / max(1, total_frames - 1)
            vol = env[f]
            v_shape = visemes[f]
            blink = compute_blink_amount(t, scene_idx) if allow_landmark_facial_warp else 0.0

            # 1. P2Motion V2.5 Full-Body Cage + Feline Lip-Sync ONLY when landmarks match the portrait!
            if allow_landmark_facial_warp and HAS_P2MOTION_V2 and mesh_pts is not None and tri_indices and char_maps:
                rigged = apply_full_body_motion_frame(
                    base_over,
                    [{
                        "character_id": character_id,
                        "landmarks": lm,
                        "emotion": emotion_v4,
                        "is_active_speaker": use_lip_sync,
                        "mouth_open": vol,
                        "viseme_shape": v_shape,
                        "blink_amt": blink,
                        "gaze_direction": gaze,
                        "motion_intensity": motion_intensity,
                    }],
                    mesh_pts,
                    tri_indices,
                    char_maps,
                    t=t,
                    body_rig_mode=body_rig_mode,
                    bpm=bpm_val,
                    secondary_physics=use_physics,
                    spring_state=spring_state,
                )
            elif allow_landmark_facial_warp:
                rigged = apply_facial_lipsync_and_blink(
                    base_over, lm, vol, blink, use_lip_sync=use_lip_sync, viseme_shape=v_shape, emotion=emotion,
                )
            else:
                # Clean distortion-free dynamic FLUX photograph — animated strictly via Neural Depth 2.5D Parallax + Camera Move!
                rigged = base_over

            # 2. P2Motion V3 Neural Depth-Anything-V2 2.5D Parallax + Cinematic Camera Move + Depth-Aware FX!
            if HAS_P2MOTION_V3 and depth_over is not None:
                frame, d_crop = apply_neural_depth_parallax_and_camera(
                    rigged, depth_over, w, h,
                    t=t, prog=prog, vol=vol,
                    camera_move=cam_move,
                    motion_blur=use_mblur,
                    bpm=bpm_val,
                )
                if env_fx:
                    frame = apply_depth_aware_environment_fx(frame, d_crop, t=t, fx_list=env_fx, bpm=bpm_val or 116.0)
            elif HAS_P2MOTION_V2 and (use_parallax or use_mblur or cam_move in ("dance_orbit", "track_pan", "punch_zoom", "dolly_in")):
                frame = apply_depth_parallax_and_camera(
                    rigged, w, h,
                    t=t, prog=prog, vol=vol,
                    camera_move=cam_move,
                    parallax_depth=use_parallax,
                    motion_blur=use_mblur,
                    bpm=bpm_val,
                )
                if env_fx:
                    frame = apply_selective_environment_fx(frame, t=t, fx_list=env_fx, bpm=bpm_val or 116.0)
            else:
                speech_push = emo_zoom * vol if vol > 0.28 else 0.0
                zoom = min(1.17, frame_base_zoom + beat_delta * prog + speech_push)
                cw = int(w / zoom)
                ch = int(h / zoom)
                sway_x = int(math.sin(t * prof["sway_freq"] + scene_idx) * (bw - cw) * (prof["sway_amp"] * 0.75)) + gaze_bias_x
                jitter_x = int(math.sin(t * 28.0) * 3 * vol) if emotion == "scared" else 0
                nod_y = int(math.sin(t * 2.2) * 4 - vol * prof["nod_px"] * emo_tilt)
                tilt_angle = math.sin(t * 1.9 + scene_idx) * prof["tilt_deg"] * emo_tilt * (0.40 + 0.50 * vol)
                rigged_view = rigged.rotate(tilt_angle, resample=Image.Resampling.BILINEAR) if abs(tilt_angle) > 0.25 else rigged
                x0 = max(0, min(bw - cw, (bw - cw) // 2 + sway_x + jitter_x))
                y0 = max(0, min(bh - ch, (bh - ch) // 2 + nod_y))
                frame = rigged_view.crop((x0, y0, x0 + cw, y0 + ch)).resize((w, h), Image.Resampling.BILINEAR)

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

            if proc is not None and proc.stdin is not None:
                proc.stdin.write(frame.tobytes())
            elif cv_writer is not None:
                import cv2 as _cv2_w
                import numpy as _np_w
                cv_writer.write(_cv2_w.cvtColor(_np_w.array(frame, dtype=_np_w.uint8), _cv2_w.COLOR_RGB2BGR))
    finally:
        if proc is not None and proc.stdin is not None:
            proc.stdin.close()
            ret = proc.wait()
            if ret != 0:
                raise RuntimeError(f"FFmpeg full-screen lip-sync animation failed with code {ret}")
        elif cv_writer is not None:
            cv_writer.release()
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


def verify_character_fur_color(img_path: Path, character_id: str) -> tuple[bool, str]:
    """Immediate HSV fur-color identity pre-check mirroring AGT-11 quality_gates.py BEFORE GPU animation."""
    cid = str(character_id or "").strip().lower()
    if cid not in ("sambo", "bondoq"):
        return True, "ok"
    try:
        import cv2
        import numpy as np
        bgr = cv2.imread(str(img_path))
        if bgr is None or bgr.size < 1000:
            return False, f"Corrupt FLUX candidate image for {cid}"
        h, w = bgr.shape[:2]
        roi = bgr[int(h * 0.28):int(h * 0.62), int(w * 0.30):int(w * 0.70)]
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        orange_ratio = float(np.mean((hsv[..., 0] >= 5) & (hsv[..., 0] <= 26) & (hsv[..., 1] > 55) & (hsv[..., 2] > 55)))
        dark_ratio = float(np.mean(hsv[..., 2] < 55))
        if cid == "sambo" and orange_ratio > 0.35 and dark_ratio < 0.28:
            return False, f"Identity mismatch: Sambo (jet-black) image has {orange_ratio*100:.0f}% orange fur (dark={dark_ratio*100:.0f}%)"
        if cid == "bondoq" and dark_ratio > 0.78 and orange_ratio < 0.04:
            return False, f"Identity mismatch: Bondoq (ginger-white) image has almost zero orange fur (dark={dark_ratio*100:.0f}%)"
        return True, f"ok(orange={orange_ratio*100:.0f}%,dark={dark_ratio*100:.0f}%)"
    except Exception as e:
        return True, f"check_skipped:{e}"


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
    scene_image_prompt_en: str = "",
    motion_ref: str = "podcast_hard_cut",
    use_lip_sync: bool = True,
    voiceover: str = "",
    bg_prompt_en: str = "",
    director_plan: dict[str, Any] | None = None,
    episode_id: str = "",
    meta_out: dict[str, Any] | None = None,
    checkpoint_dir: Path | None = None,
) -> Path:
    """P2Media V4.5 AGT-15 Malek Strict Dynamic Cinema Engine (ZERO silent reference-photo fallbacks!):
    - If podcast_locked (explicitly justified podcast mode): uses canonical Podcast Studio set.
    - If dynamic_story_world:
        * Checks episode checkpoint cache first (so resumed paused episodes never waste duplicate FLUX quota).
        * Primary ($0): Cloudflare Workers AI @cf/black-forest-labs/flux-2-klein-4b (multi-reference identity conditioning ONLY).
        * Optional owner-authorized fallback if explicitly enabled (ALLOW_PAID_GEMINI_IMAGE=1 or HF_TOKEN).
        * STRICT FAIL-CLOSED ON QUOTA / FAILURE: Raises QuotaExhaustedPauseError / SceneGenerationRequiredError
          so production HALTS & SAVES resume state — NEVER silently falls back to static reference/office portraits!"""
    import hashlib as _sha

    dp = director_plan or {}
    is_podcast_locked = str(dp.get("episode_mode") or "") == "podcast_locked" or theme == "zozo_podcast"
    custom_lm = None
    puppet: Path | None = None
    is_flux_generated = False
    visual_provider = "canonical_podcast_studio" if is_podcast_locked else "unassigned"
    char_ids_manifest = dp.get("character_ids") if isinstance(dp.get("character_ids"), list) and dp.get("character_ids") else [character_id]
    flux_receipt: dict[str, Any] = {}
    resumed_from_checkpoint = False

    loc_obj = dp.get("location") if isinstance(dp.get("location"), dict) else {}
    director_shot: dict[str, Any] = {
        "location_name_ar": str(dp.get("location_name_ar") or loc_obj.get("name_ar") or "").strip(),
        "location_prompt_en": str(dp.get("location_prompt_en") or loc_obj.get("prompt_en") or bg_prompt_en or "").strip(),
        "wardrobe_and_props": str(dp.get("wardrobe_and_props") or "").strip(),
        "pose": str(dp.get("pose") or "").strip(),
        "physical_action": str(dp.get("physical_action") or "").strip(),
        "expression": str(dp.get("expression") or dp.get("emotion") or "").strip(),
        "gaze_direction": str(dp.get("gaze_direction") or "camera").strip(),
        "camera_angle": str(dp.get("camera_angle") or "").strip(),
        "shot_type": str(dp.get("shot_type") or dp.get("framing") or "medium").strip(),
        "lighting_tint": str(dp.get("lighting_tint") or "golden_indoor").strip(),
    }

    effective_img_prompt = str(dp.get("image_prompt") or dp.get("character_scene_prompt_en") or scene_image_prompt_en or "").strip()
    if not effective_img_prompt and not is_podcast_locked:
        # Compose deterministic prompt strictly from AGT-15's structured shot fields so nothing is ever lost in JSON!
        effective_img_prompt = ". ".join(
            p for p in [
                f"{character_id} cat in {director_shot['location_prompt_en'] or director_shot['location_name_ar'] or theme}",
                f"Pose: {director_shot['pose']}" if director_shot["pose"] else "",
                f"Action: {director_shot['physical_action']}" if director_shot["physical_action"] else "",
                f"Wardrobe/Props: {director_shot['wardrobe_and_props']}" if director_shot["wardrobe_and_props"] else "",
                f"Expression: {director_shot['expression']}" if director_shot["expression"] else "",
                f"Camera: {director_shot['shot_type']} {director_shot['camera_angle']}".strip(),
            ] if p
        ).strip()

    # Dynamic Story World ONLY (Podcast episodes explicitly justify their fixed podcast studio set)
    if not is_podcast_locked:
        ckpt_img = (checkpoint_dir / f"scene_{scene_idx}.gen.jpg") if checkpoint_dir else None
        ckpt_meta = (checkpoint_dir / f"scene_{scene_idx}.meta.json") if checkpoint_dir else None
        if ckpt_img and ckpt_img.exists() and ckpt_img.stat().st_size > 5000:
            gen_path = out_mp4.with_suffix(".gen.jpg")
            shutil.copy2(ckpt_img, gen_path)
            puppet = gen_path
            is_flux_generated = True
            resumed_from_checkpoint = True
            visual_provider = "resumed_flux_checkpoint"
            if ckpt_meta and ckpt_meta.exists():
                try:
                    saved_m = json.loads(ckpt_meta.read_text(encoding="utf-8"))
                    flux_receipt = saved_m.get("flux_receipt") or {}
                    custom_lm = saved_m.get("landmarks") or None
                except Exception:
                    pass
            if not custom_lm:
                custom_lm = detect_cat_face_landmarks_vision(gen_path, character_id, is_vertical=is_vertical)
            print(f"[CHECKPOINT RESUME] Scene {scene_idx+1} ({character_id}) restored from saved generated scene {ckpt_img.name}")
        else:
            if not effective_img_prompt or len(effective_img_prompt) < 12:
                raise SceneGenerationRequiredError(
                    f"Scene {scene_idx+1} ({character_id}) has no AGT-15 image_prompt — refusing static reference fallback!",
                    episode_id=episode_id,
                    scene_idx=scene_idx,
                    reason="missing_director_image_prompt",
                )
            gen_path = out_mp4.with_suffix(".gen.jpg")
            cf_status: dict[str, Any] = {}
            # 1) PRIMARY ($0): Cloudflare FLUX.2 Klein 4B (Apache-2.0, multi-reference identity conditioning ONLY)
            # Immediate real-time fur-color identity pre-check (mirrors AGT-11 Gate) with 1 fast reinforced retry!
            fur_lock_suffixes = {
                "sambo": "STRICT FUR COLOR LOCK: solid pitch-black jet-black cat fur ONLY, pure black face and head, ZERO orange fur, ZERO ginger patches, ZERO tabby stripes.",
                "bondoq": "STRICT FUR COLOR LOCK: bright ginger-orange and white tabby cat fur ONLY, orange ears and forehead, ZERO black fur.",
            }
            for fl_attempt in (1, 2):
                attempt_prompt = effective_img_prompt
                if fl_attempt == 2 and character_id in fur_lock_suffixes:
                    attempt_prompt = f"{fur_lock_suffixes[character_id]} {effective_img_prompt}"
                cf_status = {}
                cf_got = generate_scene_image_cloudflare(
                    character_id,
                    theme,
                    attempt_prompt,
                    gen_path,
                    is_vertical=is_vertical,
                    character_ids=char_ids_manifest,
                    episode_id=episode_id,
                    scene_index=scene_idx,
                    director_shot=director_shot,
                    status_out=cf_status,
                )
                if cf_got and cf_got.exists():
                    fur_ok, fur_note = verify_character_fur_color(cf_got, character_id)
                    cand_lm = detect_cat_face_landmarks_vision(cf_got, character_id, is_vertical=is_vertical)
                    if fur_ok and cand_lm.get("match_ok", True):
                        puppet = cf_got
                        is_flux_generated = True
                        visual_provider = "cloudflare_flux2_klein_4b"
                        custom_lm = cand_lm
                        flux_receipt = cf_status
                        if fl_attempt == 2:
                            print(f"[IDENTITY PRE-CHECK] Retry #2 succeeded for {character_id} ({fur_note})!")
                        break
                    mismatch_why = fur_note if not fur_ok else f"Vision critic rejected identity mismatch for {character_id}"
                    print(f"[IDENTITY PRE-CHECK] Attempt {fl_attempt}/2 rejected FLUX.2 Klein candidate for {character_id}: {mismatch_why}")
                    cf_status["state"] = "IDENTITY_MISMATCH"
                    cf_status["reason"] = mismatch_why
                    if fl_attempt == 1 and character_id in fur_lock_suffixes:
                        continue
                    break
                if str(cf_status.get("state") or "") in ("QUOTA_EXHAUSTED", "BUDGET_BLOCKED"):
                    break
                break
            if puppet is None and os.environ.get("ALLOW_PAID_GEMINI_IMAGE", "").strip() == "1":
                got = generate_scene_image_gemini(character_id, effective_img_prompt, gen_path, is_vertical=is_vertical)
                if got and got.exists():
                    puppet = got
                    is_flux_generated = True
                    visual_provider = "gemini_image_owner_authorized"
                    custom_lm = detect_cat_face_landmarks_vision(got, character_id, is_vertical=is_vertical)
                    flux_receipt = {"state": "OK", "provider": "gemini_image", "reference_role": "identity_conditioning_only"}

            # Persist newly generated scene immediately into episode checkpoint dir for crash/quota resume!
            if puppet is not None and checkpoint_dir is not None:
                checkpoint_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(puppet, checkpoint_dir / f"scene_{scene_idx}.gen.jpg")
                (checkpoint_dir / f"scene_{scene_idx}.meta.json").write_text(
                    json.dumps({
                        "scene_idx": scene_idx,
                        "character_id": character_id,
                        "visual_provider": visual_provider,
                        "flux_receipt": flux_receipt,
                        "director_shot": director_shot,
                        "landmarks": custom_lm,
                    }, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )

            # HARD FAIL-CLOSED INVARIANT: NEVER silently substitute static character reference or office/podcast portraits!
            if puppet is None:
                st_code = str(cf_status.get("state") or "GENERATION_FAILED")
                reason = str(cf_status.get("reason") or "Dynamic scene generation failed — static reference fallback is forbidden")
                if st_code in ("QUOTA_EXHAUSTED", "BUDGET_BLOCKED"):
                    raise QuotaExhaustedPauseError(
                        f"HALTED AT SCENE {scene_idx+1} ({character_id}): {reason}. Episode paused & saved for resume (ZERO static reference fallback!).",
                        episode_id=episode_id,
                        scene_idx=scene_idx,
                        provider=str(cf_status.get("provider") or "cloudflare_workers_ai"),
                        state="PAUSED_QUOTA",
                        reason=reason,
                    )
                raise SceneGenerationRequiredError(
                    f"HALTED AT SCENE {scene_idx+1} ({character_id}): {reason}. Refusing to substitute static reference/studio photo.",
                    episode_id=episode_id,
                    scene_idx=scene_idx,
                    reason=reason,
                )
    else:
        # Explicitly justified podcast_locked mode ONLY: fixed warm Podcast Studio set
        puppet = resolve_puppet_image("zozo_podcast", character_id)
        visual_provider = "canonical_podcast_studio"
        custom_lm = PODCAST_LANDMARKS.get(character_id, PODCAST_LANDMARKS["zozo"])

    img_sha256 = ""
    is_ref_as_final = False
    if puppet is not None and puppet.exists():
        img_sha256 = _sha.sha256(puppet.read_bytes()).hexdigest()[:16]
        p_str = str(puppet.resolve()).replace("\\", "/")
        is_ref_as_final = ("/studio/characters/" in p_str) or ("/studio/puppets/" in p_str)

    if isinstance(meta_out, dict):
        meta_out["scene_image_path"] = str(puppet) if puppet else ""
        meta_out["scene_image_sha256"] = img_sha256
        meta_out["visual_provider"] = visual_provider
        meta_out["is_reference_photo_used_as_final"] = is_ref_as_final
        meta_out["resumed_from_checkpoint"] = resumed_from_checkpoint
        meta_out["flux_receipt"] = flux_receipt
        meta_out["director_shot_executed"] = director_shot
        meta_out["effective_image_prompt"] = effective_img_prompt
        meta_out["motion_engine"] = "p2motion_v3_hybrid_cpu" if HAS_P2MOTION_V3 else ("p2motion_v2_delaunay_cpu" if HAS_P2MOTION_V2 else "legacy_opencv_warp")
        meta_out["tier_c_status"] = get_tier_c_status() if HAS_P2MOTION_V2 else {"tier_c_enabled": False}

    if puppet is not None:
        # P2Motion V3 Cloud GPU Acceleration (HF ZeroGPU Wan2.2-Fast -> Kaggle T4 -> Modal) — STRICT FAIL-CLOSED $0 GUARD!
        # Under Shorts-Only (2 Shorts/day x 5 scenes), route ALL dynamic Short scenes to Cloud GPU when HF_TOKEN/KAGGLE_API_TOKEN is set;
        # automatically fails closed to CPU P2Motion V3 if free GPU quota is exhausted.
        prefer_all_dynamic_gpu = (
            os.environ.get("SHORTS_ALL_SCENES_CLOUD_GPU", "1").strip() == "1"
            and bool(os.environ.get("HF_TOKEN", "").strip() or os.environ.get("KAGGLE_API_TOKEN", "").strip())
        )
        use_cloud_gpu = (not is_podcast_locked) and (
            str(dp.get("motion_provider") or "") == "cloud_gpu_wan22_i2v"
            or prefer_all_dynamic_gpu
        )
        if use_cloud_gpu:
            try:
                from cloud_gpu_client import generate_cloud_gpu_clip
                gpu_mp4 = out_mp4.with_suffix(".gpu_raw.mp4")
                gpu_prompt = str(dp.get("physical_action") or dp.get("image_prompt") or scene_image_prompt_en or "natural expressive cat motion")
                g_res = generate_cloud_gpu_clip(
                    ref_image_path=puppet,
                    motion_prompt=gpu_prompt,
                    out_mp4=gpu_mp4,
                    episode_id=episode_id,
                    scene_index=scene_idx,
                )
                if g_res.get("ok") and gpu_mp4.exists():
                    # Scale/conform GPU clip to exact 1080x1920 @ 30fps and target duration via FFmpeg
                    w_t, h_t = (1080, 1920) if is_vertical else (1920, 1080)
                    subprocess.run([
                        "ffmpeg", "-y", "-v", "error", "-stream_loop", "-1", "-i", str(gpu_mp4),
                        "-t", f"{duration_sec:.3f}",
                        "-vf", f"scale={w_t}:{h_t}:force_original_aspect_ratio=increase,crop={w_t}:{h_t},fps={fps}",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", str(out_mp4),
                    ], check=True)
                    if isinstance(meta_out, dict):
                        meta_out["motion_engine"] = f"cloud_gpu_{g_res.get('provider')}_{g_res.get('gpu_type', 'gpu')}"
                        meta_out["gpu_telemetry"] = g_res
                    print(f"[P2MOTION V3 CLOUD GPU OK] Scene {scene_idx+1} -> {g_res.get('provider')} ({g_res.get('gpu_type')})")
                    return out_mp4
                else:
                    print(f"[P2MOTION V3 CLOUD GPU FAIL-CLOSED -> CPU] Scene {scene_idx+1}: {g_res.get('state')} ({g_res.get('reason','')[:100]})")
            except Exception as gpu_err:
                print(f"[P2MOTION V3 CLOUD GPU FALLBACK -> CPU] Scene {scene_idx+1}: {gpu_err}")

        return render_fullscreen_cinema_scene(
            puppet_path=puppet,
            character_id=character_id,
            theme="zozo_podcast" if is_podcast_locked else theme,
            wav_path=wav_path,
            duration_sec=duration_sec,
            out_mp4=out_mp4,
            is_vertical=is_vertical,
            fps=fps,
            scene_idx=scene_idx,
            motion_ref=motion_ref,
            custom_landmarks=custom_lm,
            use_lip_sync=use_lip_sync,
            voiceover=voiceover,
            bg_prompt_en="" if is_podcast_locked else bg_prompt_en,
            director_plan=dp,
            is_flux_generated=is_flux_generated,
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
