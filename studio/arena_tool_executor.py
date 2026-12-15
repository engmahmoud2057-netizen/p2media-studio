#!/usr/bin/env python3
"""
P2Media OMEGA — Real Artifact Tool Executor & Objective Measurement Engine ($0)
================================================================================
Executes employee-selected production, external verification, and objective
measurement tools using existing Studio engines (zero hardcoded employee
decisions, zero fabricated audience analytics, zero weakened gates):

  1. quran_ayah_lookup            -> live api.alquran.cloud Uthmani + ar.alafasy verification
  2. render_short_visual_artifact -> real 1080x1920 Arabic overlay PNG + MP4 via engine_c_motion_board
  3. measure_artifact_objective_gates -> real WCAG 2.1 luminance contrast, YouTube Shorts safe-zone
                                     occlusion %, religious_content_guard, quality_gates, motion/tech
  4. run_artifact_ab_experiment   -> preregistered (SHA-256) paired real-artifact A/B experiment
                                     rendering and measuring >=3 baseline vs challenger samples
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import cv2
import numpy as np

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import engine_c_motion_board as motion_board
import quality_gates
import religious_content_guard

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
HEX_ALPHA_RE = re.compile(r"^[0-9A-Fa-f]{2}$")
VALID_LAYOUTS = {"editorial_luxury", "editorial_minimal", "modern_bento_glass", "kinetic_spotlight", "split_cinematic", "centered_card"}
VALID_HIGHLIGHT_MODES = {"glow", "pill", "underline", "none"}
VALID_METRICS = {
    "wcag_contrast_ratio",
    "accent_wcag_contrast_ratio",
    "min_wcag_contrast_ratio",
    "safe_zone_compliance_pct",
    "overall_artifact_pass_rate",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def sha256_json(obj: Any) -> str:
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _hex_to_bgr(hex_color: str) -> tuple[int, int, int]:
    c = hex_color.lstrip("#")
    return (int(c[4:6], 16), int(c[2:4], 16), int(c[0:2], 16))


def _relative_luminance_bgr(bgr: np.ndarray) -> np.ndarray:
    rgb = bgr[:, :, ::-1].astype(np.float64) / 255.0
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float64)


_QURAN_LOOKUP_CACHE: dict[tuple[int, int, str], dict[str, Any]] = {}


def tool_quran_ayah_lookup(params: dict[str, Any]) -> dict[str, Any]:
    try:
        surah = int(str(params.get("surah", 0)).strip().translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")))
        ayah = int(str(params.get("ayah", 0)).strip().translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")))
    except (TypeError, ValueError):
        return {"ok": False, "tool": "quran_ayah_lookup", "error": "INVALID_SURAH_OR_AYAH_RANGE"}
    reciter = str(params.get("reciter") or "ar.alafasy").strip()
    if not (1 <= surah <= 114 and 1 <= ayah <= 286):
        return {"ok": False, "tool": "quran_ayah_lookup", "error": "INVALID_SURAH_OR_AYAH_RANGE"}
    cache_key = (surah, ayah, reciter)
    cached = _QURAN_LOOKUP_CACHE.get(cache_key)
    if cached is not None:
        return {**cached, "observed_at": datetime.now(timezone.utc).isoformat()}
    verse = religious_content_guard.fetch_verified_quran_verse(surah, ayah, reciter=reciter)
    result = {
        "ok": True,
        "tool": "quran_ayah_lookup",
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "surah_number": verse.surah_number,
        "surah_name_ar": verse.surah_name_ar,
        "ayah_number": verse.ayah_number,
        "exact_uthmani_text_ar": verse.exact_uthmani_text_ar,
        "reference_citation": verse.reference_citation,
        "reciter_edition": verse.reciter_edition,
        "verified_reciter_audio_url": verse.verified_reciter_audio_url,
        "source_api": verse.source_api,
        "text_sha256": hashlib.sha256(verse.exact_uthmani_text_ar.encode("utf-8")).hexdigest(),
    }
    _QURAN_LOOKUP_CACHE[cache_key] = dict(result)
    return result


def _render_overlay_with_params(spec: dict[str, Any], overlay_png: Path) -> Path:
    headline_ar = str(spec.get("headline_ar") or "").strip()
    if not headline_ar or len(headline_ar) > 260:
        raise ValueError("INVALID_HEADLINE_AR")
    accent_hex = str(spec.get("accent_hex") or "#D4AF37").strip()
    if not HEX_COLOR_RE.match(accent_hex):
        raise ValueError("INVALID_ACCENT_HEX")
    glow_alpha = str(spec.get("glow_alpha_hex") or "33").strip()
    if not HEX_ALPHA_RE.match(glow_alpha):
        raise ValueError("INVALID_GLOW_ALPHA_HEX")
    graphic_style = str(spec.get("graphic_style") or "editorial_luxury").strip().lower()
    if graphic_style not in VALID_LAYOUTS:
        raise ValueError("INVALID_GRAPHIC_STYLE")
    highlight_mode = str(spec.get("highlight_mode") or "glow").strip().lower()
    if highlight_mode not in VALID_HIGHLIGHT_MODES:
        raise ValueError("INVALID_HIGHLIGHT_MODE")

    scene = {
        "graphic_style": graphic_style,
        "highlight_mode": highlight_mode,
        "headline_ar": headline_ar,
        "eyebrow_ar": str(spec.get("eyebrow_ar") or "").strip()[:90],
        "body_ar": str(spec.get("body_ar") or spec.get("subtext_ar") or "").strip()[:360],
        "citation_ar": str(spec.get("citation_ar") or "").strip()[:140],
        "accent_hex": accent_hex,
        "show_progress_bar": bool(spec.get("show_progress_bar", False)),
        "is_quran_recitation": bool(spec.get("is_quran_recitation", False)),
        "scene_index": int(spec.get("scene_index", 0)),
        "scenes_total": max(1, int(spec.get("scenes_total", 5))),
    }
    if spec.get("headline_size_px") is not None:
        scene["headline_size_px"] = int(spec["headline_size_px"])

    orig_hl = motion_board._highlight_arabic_keywords
    try:
        def _patched_hl(*args: Any, **kwargs: Any) -> str:
            return orig_hl(*args, **kwargs).replace(f"{accent_hex}66,", f"{accent_hex}{glow_alpha},").replace("#D4AF3766,", f"{accent_hex}{glow_alpha},")
        motion_board._highlight_arabic_keywords = _patched_hl
        motion_board.render_transparent_arabic_overlay_png(scene, overlay_png)
    finally:
        motion_board._highlight_arabic_keywords = orig_hl
    return overlay_png


def tool_render_short_visual_artifact(params: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    if isinstance(params.get("items"), list) and params["items"]:
        results = []
        for idx, item in enumerate(params["items"][:8]):
            if not isinstance(item, dict):
                continue
            r = tool_render_short_visual_artifact(item, out_dir)
            results.append(r)
        ok_all = bool(results) and all(r.get("ok") for r in results)
        return {"ok": ok_all, "tool": "render_short_visual_artifact", "batch": True, "count": len(results), "items": results}
    out_dir.mkdir(parents=True, exist_ok=True)
    artifact_id = re.sub(r"[^A-Za-z0-9_-]", "", str(params.get("artifact_id") or ""))[:48]
    if not artifact_id:
        artifact_id = "ART-" + sha256_json(params)[:12].upper()

    bg_hex = str(params.get("bg_hex") or "#0D131A").strip()
    if not HEX_COLOR_RE.match(bg_hex):
        return {"ok": False, "tool": "render_short_visual_artifact", "error": "INVALID_BG_HEX"}

    overlay_png = out_dir / f"{artifact_id}_overlay.png"
    composite_png = out_dir / f"{artifact_id}_frame.png"
    mp4_path = out_dir / f"{artifact_id}.mp4"

    _render_overlay_with_params(params, overlay_png)

    rgba = cv2.imread(str(overlay_png), cv2.IMREAD_UNCHANGED)
    if rgba is None or rgba.shape[0] != 1920 or rgba.shape[1] != 1080 or rgba.shape[2] != 4:
        return {"ok": False, "tool": "render_short_visual_artifact", "error": "OVERLAY_RENDER_INVALID_DIMENSIONS"}

    bg = np.zeros((1920, 1080, 3), dtype=np.uint8)
    bg[:, :] = _hex_to_bgr(bg_hex)
    # Subtle geometric radial vignette for realistic Shorts frame texture (deterministic)
    yy, xx = np.ogrid[:1920, :1080]
    dist = np.sqrt(((xx - 540.0) / 540.0) ** 2 + ((yy - 960.0) / 960.0) ** 2)
    vignette = np.clip(1.0 - 0.18 * (dist ** 2), 0.78, 1.0)[:, :, None]
    bg = np.clip(bg.astype(np.float64) * vignette, 0, 255).astype(np.uint8)

    alpha = (rgba[:, :, 3:4].astype(np.float64)) / 255.0
    comp = np.clip(rgba[:, :, :3].astype(np.float64) * alpha + bg.astype(np.float64) * (1.0 - alpha), 0, 255).astype(np.uint8)
    cv2.imwrite(str(composite_png), comp)

    ffmpeg = motion_board.resolve_ffmpeg_binary()
    mp4_rendered = False
    mp4_encoder = None
    if ffmpeg:
        cmd = [
            ffmpeg, "-loglevel", "error", "-y",
            "-loop", "1", "-framerate", "30", "-i", str(composite_png),
            "-frames:v", "60", "-r", "30",
            "-vf", "scale=1080:1920,format=yuv420p",
            "-c:v", "libx264", "-pix_fmt", "yuv420p",
            str(mp4_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL)
        mp4_rendered = mp4_path.exists() and mp4_path.stat().st_size > 0
        mp4_encoder = "ffmpeg_libx264"
    else:
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(mp4_path), fourcc, 30.0, (1080, 1920))
        if writer.isOpened():
            for _ in range(60):
                writer.write(comp)
            writer.release()
            mp4_rendered = mp4_path.exists() and mp4_path.stat().st_size > 0
            mp4_encoder = "opencv_mp4v"

    meta_path = out_dir / f"{artifact_id}_meta.json"
    meta_path.write_text(json.dumps({
        "artifact_id": artifact_id,
        "headline_ar": str(params.get("headline_ar") or ""),
        "body_ar": str(params.get("body_ar") or params.get("subtext_ar") or ""),
        "eyebrow_ar": str(params.get("eyebrow_ar") or ""),
        "citation_ar": str(params.get("citation_ar") or ""),
        "accent_hex": str(params.get("accent_hex") or "#D4AF37").strip(),
        "bg_hex": bg_hex,
        "visual_prompt_en": str(params.get("visual_prompt_en") or "Islamic geometric pattern"),
        "has_quran_segment": bool(params.get("has_quran_segment", False)),
        "includes_music": bool(params.get("includes_music", False)),
        "includes_creature_illustrations": bool(params.get("includes_creature_illustrations", False)),
    }, ensure_ascii=False), encoding="utf-8")

    return {
        "ok": True,
        "tool": "render_short_visual_artifact",
        "artifact_id": artifact_id,
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "width": 1080,
        "height": 1920,
        "overlay_png_path": str(overlay_png),
        "overlay_png_sha256": sha256_file(overlay_png),
        "composite_png_path": str(composite_png),
        "composite_png_sha256": sha256_file(composite_png),
        "composite_png_bytes": composite_png.stat().st_size,
        "mp4_path": str(mp4_path) if mp4_rendered else None,
        "mp4_sha256": sha256_file(mp4_path) if mp4_rendered else None,
        "mp4_bytes": mp4_path.stat().st_size if mp4_rendered else 0,
        "mp4_encoder": mp4_encoder,
    }


def measure_still_preview(path, frame):
    """Decode the 2s still preview. Never certify motion, audio or publication."""
    if not path or not Path(path).is_file():
        return {"passed": False, "error": "MISSING_PREVIEW"}
    cap = cv2.VideoCapture(str(path))
    try:
        if not cap.isOpened() or abs(cap.get(cv2.CAP_PROP_FPS) - 30) > 0.1:
            return {"passed": False, "error": "PREVIEW_FPS_OR_CODEC"}
        reference = cv2.resize(frame, (270, 480), interpolation=cv2.INTER_AREA)
        for _ in range(60):
            ok, decoded = cap.read()
            if not ok or decoded.shape != (1920, 1080, 3):
                return {"passed": False, "error": "PREVIEW_DECODE_OR_DIMENSIONS"}
            # Allow chroma subsampling and codec loss, reject unrelated frames.
            small = cv2.resize(decoded, (270, 480), interpolation=cv2.INTER_AREA)
            if cv2.absdiff(small, reference).mean() > 10:
                return {"passed": False, "error": "PREVIEW_CONTENT_MISMATCH"}
        if cap.read()[0]:
            return {"passed": False, "error": "PREVIEW_DURATION"}
        return {"passed": True, "decoded_frames": 60}
    finally:
        cap.release()


def tool_measure_artifact_objective_gates(params: dict[str, Any], out_dir: Path | None = None) -> dict[str, Any]:
    artifact_id = re.sub(r"[^A-Za-z0-9_-]", "", str(params.get("artifact_id") or ""))[:48]
    overlay_raw = str(params.get("overlay_png_path") or "").strip()
    composite_raw = str(params.get("composite_png_path") or "").strip()
    mp4_raw = str(params.get("mp4_path") or "").strip()
    meta: dict[str, Any] = {}
    if artifact_id and out_dir is not None:
        if not overlay_raw:
            overlay_raw = str(out_dir / f"{artifact_id}_overlay.png")
        if not composite_raw:
            composite_raw = str(out_dir / f"{artifact_id}_frame.png")
        if not mp4_raw and (out_dir / f"{artifact_id}.mp4").exists():
            mp4_raw = str(out_dir / f"{artifact_id}.mp4")
        meta_path = out_dir / f"{artifact_id}_meta.json"
        if meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except Exception:
                meta = {}
    merged_params = {**meta, **{k: v for k, v in params.items() if v not in (None, "")}}
    if mp4_raw:
        merged_params["mp4_path"] = mp4_raw
    params = merged_params
    overlay_path = Path(overlay_raw)
    composite_path = Path(composite_raw)
    if not overlay_raw or not composite_raw or not overlay_path.is_file() or not composite_path.is_file():
        return {"ok": False, "tool": "measure_artifact_objective_gates", "error": "ARTIFACT_FILES_NOT_FOUND", "artifact_id": artifact_id or None}

    rgba = cv2.imread(str(overlay_path), cv2.IMREAD_UNCHANGED)
    comp = cv2.imread(str(composite_path), cv2.IMREAD_COLOR)
    if rgba is None or comp is None or comp.shape[:2] != (1920, 1080):
        return {"ok": False, "tool": "measure_artifact_objective_gates", "error": "INVALID_ARTIFACT_IMAGE"}

    h, w = comp.shape[:2]
    alpha = rgba[:, :, 3]
    lum = _relative_luminance_bgr(comp)
    # Identify actual foreground typography ink pixels (bright high-alpha glyph cores, excluding dark gradient scrims)
    ink_mask = ((alpha > 210) & (lum > 0.22)).astype(np.uint8)
    text_pixels = int(ink_mask.sum())
    if text_pixels < 50:
        return {
            "ok": True,
            "tool": "measure_artifact_objective_gates",
            "overlay_png_sha256": sha256_file(overlay_path),
            "composite_png_sha256": sha256_file(composite_path),
            "text_pixels": text_pixels,
            "wcag_contrast_ratio": 1.0,
            "accent_wcag_contrast_ratio": 1.0,
            "min_wcag_contrast_ratio": 1.0,
            "religious_guard_passed": None,
            "creative_gate_passed": None,
            "technical_gate_passed": None,
            "safe_zone_intrusion_pct": 100.0,
            "safe_zone_compliance_pct": 0.0,
            "margin_clipping_pct": 100.0,
            "all_objective_gates_passed": False,
            "failures": ["NO_VISIBLE_TYPOGRAPHY"],
        }

    # 1. Exact WCAG 2.1 contrast ratio (rendered text ink vs local 11..25px surrounding backdrop ring)
    core = ((alpha > 235) & (lum > 0.28)).astype(np.uint8)
    if int(core.sum()) < 40:
        core = ink_mask
    dil_outer = cv2.dilate(core, np.ones((25, 25), np.uint8)) > 0
    dil_inner = cv2.dilate(core, np.ones((11, 11), np.uint8)) > 0
    ring = dil_outer & (~dil_inner) & (ink_mask == 0)
    if int(ring.sum()) < 40:
        ring = ink_mask == 0
    l_fg = float(np.median(lum[core > 0]))
    l_bg = float(np.median(lum[ring]))
    lighter, darker = max(l_fg, l_bg), min(l_fg, l_bg)
    wcag_contrast = round((lighter + 0.05) / (darker + 0.05), 3)

    # 1b. Direct candidate hex contrast guard (closes A-03 scrim-masking bypass!):
    # NEVER allow dark scrim overlays to mask light/colliding bg_hex (e.g. #FFFFFF) or low-contrast accent_hex!
    accent_hex_param = str(params.get("accent_hex") or "").strip()
    bg_hex_param = str(params.get("bg_hex") or "").strip()
    direct_headline_ratio = _wcag_hex_ratio("#FFFFFF", bg_hex_param) if HEX_COLOR_RE.match(bg_hex_param) else None
    if direct_headline_ratio is not None:
        wcag_contrast = round(min(wcag_contrast, direct_headline_ratio), 3)
    direct_accent_ratio = _wcag_hex_ratio(accent_hex_param, bg_hex_param) if (
        HEX_COLOR_RE.match(accent_hex_param) and HEX_COLOR_RE.match(bg_hex_param)
    ) else None

    b_ch = comp[:, :, 0].astype(np.int16)
    g_ch = comp[:, :, 1].astype(np.int16)
    r_ch = comp[:, :, 2].astype(np.int16)
    chroma = np.maximum(np.maximum(r_ch, g_ch), b_ch) - np.minimum(np.minimum(r_ch, g_ch), b_ch)
    accent_mask = ((alpha > 180) & (chroma > 28)).astype(np.uint8)
    if int(accent_mask.sum()) >= 40:
        a_outer = cv2.dilate(accent_mask, np.ones((25, 25), np.uint8)) > 0
        a_inner = cv2.dilate(accent_mask, np.ones((9, 9), np.uint8)) > 0
        a_ring = a_outer & (~a_inner) & (accent_mask == 0) & (ink_mask == 0)
        if int(a_ring.sum()) < 40:
            a_ring = ring
        a_fg = float(np.median(lum[accent_mask > 0]))
        a_bg = float(np.median(lum[a_ring]))
        accent_wcag_contrast = round((max(a_fg, a_bg) + 0.05) / (min(a_fg, a_bg) + 0.05), 3)
        if direct_accent_ratio is not None:
            accent_wcag_contrast = round(min(accent_wcag_contrast, direct_accent_ratio), 3)
    elif direct_accent_ratio is not None:
        accent_wcag_contrast = round(float(direct_accent_ratio), 3)
    else:
        accent_wcag_contrast = wcag_contrast
    min_wcag_contrast = round(min(wcag_contrast, accent_wcag_contrast), 3)

    # 2. Exact YouTube Shorts Safe-Zone compliance (engine_c_motion_board.py: top >= 145px, bottom >= 305px, right >= 110px)
    unsafe_mask = np.zeros((h, w), dtype=bool)
    unsafe_mask[:145, :] = True
    unsafe_mask[h - 305:, :] = True
    unsafe_mask[:, w - 110:] = True
    intrusion_pixels = int((ink_mask.astype(bool) & unsafe_mask).sum())
    safe_zone_intrusion_pct = round((intrusion_pixels / text_pixels) * 100.0, 3)
    safe_zone_compliance_pct = round(100.0 - safe_zone_intrusion_pct, 3)

    # 3. Left edge margin clipping check (keep 48px safe left margin)
    margin_mask = np.zeros((h, w), dtype=bool)
    margin_mask[:, :48] = True
    margin_clip_pct = round((int((ink_mask.astype(bool) & margin_mask).sum()) / text_pixels) * 100.0, 3)

    # 4. Existing Studio Creative Gate (banned AI clichés + hook + scene structure)
    headline_ar = str(params.get("headline_ar") or "").strip()
    subtext_ar = str(params.get("subtext_ar") or params.get("body_ar") or "").strip()
    raw_scenes = params.get("scenes")
    if isinstance(raw_scenes, list) and len(raw_scenes) >= 3:
        scenes_for_gate = raw_scenes
    else:
        # Single-scene visual frame check: verify title/hook & banlist without faking extra scenes
        cliche_hits = [cl for cl in quality_gates.AI_CLICHE_BANLIST if cl in f"{headline_ar} {subtext_ar}"]
        scenes_for_gate = None
        creative_gate = {
            "gate": "creative",
            "passed": len(headline_ar) >= 6 and len(cliche_hits) == 0,
            "hard_failures": (["Missing or too-short Arabic headline"] if len(headline_ar) < 6 else []) + [f"Banned AI cliché: {c}" for c in cliche_hits],
        }
    if scenes_for_gate is not None:
        creative_gate = quality_gates.evaluate_creative_gate({"title_ar": headline_ar, "script": {"scenes": scenes_for_gate}})

    # 5. Existing Studio Religious Content Guard (for tamanina_space: zero music, zero creatures, zero disputed fiqh)
    visual_prompt_en = str(params.get("visual_prompt_en") or "Islamic geometric pattern")
    creature_blocked = False
    try:
        religious_content_guard.assert_flux_scenic_prompt_safe(visual_prompt_en, illustrations_allowed=False)
    except ValueError:
        creature_blocked = True
    religious_audit = religious_content_guard.audit_religious_content(
        script_text_ar=f"{headline_ar}\n{subtext_ar}".strip(),
        channel_constitution={"music_allowed": False, "illustrations_allowed": False},
        has_quran_segment=bool(params.get("has_quran_segment", False)),
        quran_audio_engine=str(params.get("quran_audio_engine") or "VERIFIED_HUMAN_RECITER_AUDIO_ONLY"),
        quran_reference=str(params.get("quran_reference") or params.get("citation_ar") or ""),
        hadith_reference=str(params.get("hadith_reference") or ""),
        includes_music=bool(params.get("includes_music", False)),
        includes_creature_illustrations=creature_blocked or bool(params.get("includes_creature_illustrations", False)),
    )

    # The renderer intentionally loops one frame. Production motion/audio
    # gates remain mandatory on final episodes, never on a still preview.
    tech_gate = measure_still_preview(params.get("mp4_path"), comp)

    failures = []
    if wcag_contrast < 4.5:
        failures.append(f"WCAG_CONTRAST_BELOW_AA:{wcag_contrast}")
    if accent_wcag_contrast < 4.5:
        failures.append(f"ACCENT_WCAG_CONTRAST_BELOW_AA:{accent_wcag_contrast}")
    if safe_zone_intrusion_pct > 2.0:
        failures.append(f"YOUTUBE_SHORTS_SAFE_ZONE_INTRUSION:{safe_zone_intrusion_pct}%")
    if margin_clip_pct > 1.0:
        failures.append(f"EDGE_MARGIN_CLIPPING:{margin_clip_pct}%")
    if not creative_gate.get("passed", False):
        failures.append("CREATIVE_GATE_FAILED")
    if not religious_audit.get("can_autonomous_publish", False):
        failures.append("RELIGIOUS_GUARD_BLOCKED")
    if not tech_gate.get("passed", True):
        failures.append(tech_gate["error"])

    return {
        "ok": True,
        "tool": "measure_artifact_objective_gates",
        "observed_at": datetime.now(timezone.utc).isoformat(),
        "overlay_png_sha256": sha256_file(overlay_path),
        "composite_png_sha256": sha256_file(composite_path),
        "text_pixels": text_pixels,
        "wcag_contrast_ratio": wcag_contrast,
        "accent_wcag_contrast_ratio": accent_wcag_contrast,
        "min_wcag_contrast_ratio": min_wcag_contrast,
        "safe_zone_intrusion_pct": safe_zone_intrusion_pct,
        "safe_zone_compliance_pct": safe_zone_compliance_pct,
        "margin_clipping_pct": margin_clip_pct,
        "creative_gate_passed": bool(creative_gate.get("passed", False)),
        "religious_guard_passed": bool(religious_audit.get("can_autonomous_publish", False)),
        "technical_gate_passed": tech_gate["passed"],
        "technical_scope": "STILL_PREVIEW_ONLY",
        "all_objective_gates_passed": len(failures) == 0,
        "failures": failures,
    }


def tool_run_artifact_ab_experiment(params: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    """
    Execute a preregistered paired A/B experiment over real rendered artifacts.
    Requires >= 3 distinct sample headlines, identical sample inputs across arms,
    and computes preregistration_hash BEFORE rendering any arm.
    """
    metric = str(params.get("metric") or "").strip()
    if metric not in VALID_METRICS:
        return {"ok": False, "tool": "run_artifact_ab_experiment", "error": "INVALID_EXPERIMENT_METRIC"}
    samples = params.get("samples")
    if not isinstance(samples, list) or len(samples) < 3 or len(samples) > 12:
        return {"ok": False, "tool": "run_artifact_ab_experiment", "error": "MIN_THREE_DISTINCT_SAMPLES_REQUIRED"}
    baseline_cfg = params.get("baseline_params")
    challenger_cfg = params.get("challenger_params")
    if not isinstance(baseline_cfg, dict) or not isinstance(challenger_cfg, dict):
        return {"ok": False, "tool": "run_artifact_ab_experiment", "error": "BASELINE_AND_CHALLENGER_PARAMS_REQUIRED"}
    sample_headlines = [
        str((s.get("headline_ar") if isinstance(s, dict) else s) or "").strip()
        for s in samples
    ]
    if any(not h for h in sample_headlines) or len(set(sample_headlines)) < 3:
        return {"ok": False, "tool": "run_artifact_ab_experiment", "error": "MIN_THREE_DISTINCT_SAMPLES_REQUIRED"}

    threshold = float(params.get("min_delta", 0.0))
    if threshold < 0.0:
        return {"ok": False, "tool": "run_artifact_ab_experiment", "error": "NEGATIVE_MIN_DELTA_FORBIDDEN"}
    prereg_payload = {
        "question_ar": str(params.get("question_ar") or "").strip(),
        "hypothesis_ar": str(params.get("hypothesis_ar") or "").strip(),
        "metric": metric,
        "min_delta": threshold,
        "baseline_params": baseline_cfg,
        "challenger_params": challenger_cfg,
        "samples": samples,
    }
    prereg_hash = sha256_json(prereg_payload)[:40]
    prereg_at = datetime.now(timezone.utc).isoformat()

    exp_dir = out_dir / f"exp_{prereg_hash[:10]}"
    exp_dir.mkdir(parents=True, exist_ok=True)

    pairs = []
    for idx, sample in enumerate(samples):
        s_dict = sample if isinstance(sample, dict) else {"headline_ar": str(sample)}
        headline = str(s_dict.get("headline_ar") or baseline_cfg.get("headline_ar") or "").strip()
        body_ar = str(s_dict.get("body_ar") or s_dict.get("subtext_ar") or baseline_cfg.get("body_ar") or "").strip()
        eyebrow_ar = str(s_dict.get("eyebrow_ar") or baseline_cfg.get("eyebrow_ar") or "").strip()
        citation_ar = str(s_dict.get("citation_ar") or baseline_cfg.get("citation_ar") or "").strip()
        arm_out = {}
        for arm_name, cfg in (("baseline", baseline_cfg), ("challenger", challenger_cfg)):
            render_spec = {
                **cfg,
                "headline_ar": headline,
                "body_ar": body_ar,
                "eyebrow_ar": eyebrow_ar,
                "citation_ar": citation_ar,
                "artifact_id": f"{prereg_hash[:8]}_{arm_name}_{idx}",
            }
            rendered = tool_render_short_visual_artifact(render_spec, exp_dir)
            if not rendered.get("ok"):
                return {"ok": False, "tool": "run_artifact_ab_experiment", "error": f"RENDER_FAILED:{arm_name}:{idx}"}
            measured = tool_measure_artifact_objective_gates({
                "overlay_png_path": rendered["overlay_png_path"],
                "composite_png_path": rendered["composite_png_path"],
                "mp4_path": rendered["mp4_path"],
                "accent_hex": render_spec.get("accent_hex"),
                "bg_hex": render_spec.get("bg_hex"),
                "visual_prompt_en": render_spec.get("visual_prompt_en"),
                "has_quran_segment": render_spec.get("has_quran_segment"),
                "quran_reference": citation_ar,
                "includes_music": render_spec.get("includes_music"),
                "includes_creature_illustrations": render_spec.get("includes_creature_illustrations"),
                "headline_ar": headline,
                "body_ar": body_ar,
            })
            if not measured.get("ok"):
                return {"ok": False, "tool": "run_artifact_ab_experiment", "error": f"MEASURE_FAILED:{arm_name}:{idx}"}
            val = (
                (1.0 if measured["all_objective_gates_passed"] else 0.0)
                if metric == "overall_artifact_pass_rate"
                else float(measured[metric])
            )
            arm_out[arm_name] = {
                "artifact_id": rendered["artifact_id"],
                "composite_png_sha256": rendered["composite_png_sha256"],
                "mp4_sha256": rendered["mp4_sha256"],
                "metric_value": val,
                "all_objective_gates_passed": measured["all_objective_gates_passed"],
                "wcag_contrast_ratio": measured["wcag_contrast_ratio"],
                "accent_wcag_contrast_ratio": measured["accent_wcag_contrast_ratio"],
                "min_wcag_contrast_ratio": measured["min_wcag_contrast_ratio"],
                "safe_zone_compliance_pct": measured["safe_zone_compliance_pct"],
                "failures": measured["failures"],
            }
        delta = round(arm_out["challenger"]["metric_value"] - arm_out["baseline"]["metric_value"], 4)
        pairs.append({"sample_index": idx, "headline_ar": headline, "baseline": arm_out["baseline"], "challenger": arm_out["challenger"], "delta": delta})

    b_mean = round(sum(p["baseline"]["metric_value"] for p in pairs) / len(pairs), 4)
    c_mean = round(sum(p["challenger"]["metric_value"] for p in pairs) / len(pairs), 4)
    mean_delta = round(c_mean - b_mean, 4)
    wins = sum(1 for p in pairs if p["delta"] > 0)
    ties = sum(1 for p in pairs if p["delta"] == 0)
    losses = sum(1 for p in pairs if p["delta"] < 0)

    return {
        "ok": True,
        "tool": "run_artifact_ab_experiment",
        "preregistration_hash": prereg_hash,
        "preregistered_at": prereg_at,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "metric": metric,
        "sample_size_per_arm": len(pairs),
        "baseline_mean": b_mean,
        "challenger_mean": c_mean,
        "mean_delta": mean_delta,
        "wins": wins,
        "ties": ties,
        "losses": losses,
        "meets_preregistered_threshold": mean_delta >= threshold and wins > losses,
        "evidence_class": "REAL_ARTIFACT_DETERMINISTIC_MEASUREMENT",
        "audience_analytics_fabricated": False,
        "pairs": pairs,
    }


def _hex_luminance(hex_color: str) -> float | None:
    s = str(hex_color or "").strip()
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", s):
        return None
    rgb = [int(s[i:i + 2], 16) / 255.0 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def _wcag_hex_ratio(fg_hex: str, bg_hex: str) -> float | None:
    l1 = _hex_luminance(fg_hex)
    l2 = _hex_luminance(bg_hex)
    if l1 is None or l2 is None:
        return None
    hi, lo = max(l1, l2), min(l1, l2)
    return round((hi + 0.05) / (lo + 0.05), 2)


SUPPORTED_VALIDATOR_RULES = {
    "non_empty",
    "min_length",
    "int_range",
    "hex_color",
    "no_regex",
    "allowed_values",
    "wcag_contrast_min",
    "required_fields",
}


def validate_employee_validator_spec(tool_spec: dict[str, Any]) -> dict[str, Any]:
    """Validate and canonicalize an employee-authored declarative validator spec."""
    if not isinstance(tool_spec, dict):
        return {"ok": False, "error": "INVALID_TOOL_SPEC"}
    tool_name = re.sub(r"[^a-z0-9_]", "_", str(tool_spec.get("tool_name") or "").strip().lower()).strip("_")[:48]
    if not tool_name:
        return {"ok": False, "error": "MISSING_TOOL_NAME"}
    raw_checks = tool_spec.get("checks")
    if not isinstance(raw_checks, list) or not (1 <= len(raw_checks) <= 24):
        return {"ok": False, "error": "CHECKS_LIST_REQUIRED"}
    clean_checks = []
    for idx, chk in enumerate(raw_checks):
        if not isinstance(chk, dict):
            return {"ok": False, "error": f"INVALID_CHECK_OBJECT:{idx}"}
        rule = str(chk.get("rule") or "").strip().lower()
        if rule not in SUPPORTED_VALIDATOR_RULES:
            return {"ok": False, "error": f"UNSUPPORTED_VALIDATOR_RULE:{rule or idx}"}
        item: dict[str, Any] = {"rule": rule}
        field_name = str(chk.get("field") or "").strip()[:48]
        if rule in {"non_empty", "min_length", "int_range", "hex_color", "no_regex", "allowed_values"} and not field_name:
            return {"ok": False, "error": f"MISSING_CHECK_FIELD:{rule}:{idx}"}
        if field_name:
            item["field"] = field_name
        if rule == "min_length":
            try:
                ml = int(chk.get("min", 1))
            except (TypeError, ValueError):
                return {"ok": False, "error": f"INVALID_MIN_LENGTH:{idx}"}
            if ml < 1 or ml > 2000:
                return {"ok": False, "error": f"OUT_OF_RANGE_MIN_LENGTH:{ml}"}
            item["min"] = ml
        elif rule == "int_range":
            try:
                lo = int(chk.get("min", 0))
                hi = int(chk.get("max", 1000))
            except (TypeError, ValueError):
                return {"ok": False, "error": f"INVALID_INT_RANGE:{idx}"}
            if lo > hi:
                return {"ok": False, "error": f"INVERTED_INT_RANGE:{lo}>{hi}"}
            item["min"] = lo
            item["max"] = hi
        elif rule == "no_regex":
            pat = str(chk.get("pattern") or "")[:120]
            if not pat:
                return {"ok": False, "error": f"EMPTY_REGEX_PATTERN:{idx}"}
            try:
                re.compile(pat)
            except re.error:
                return {"ok": False, "error": f"INVALID_REGEX_PATTERN:{idx}"}
            item["pattern"] = pat
        elif rule == "allowed_values":
            raw_vals = chk.get("values")
            if not isinstance(raw_vals, list):
                return {"ok": False, "error": f"ALLOWED_VALUES_MUST_BE_LIST:{idx}"}
            vals = [str(v)[:64] for v in raw_vals if v is not None][:24]
            if not vals:
                return {"ok": False, "error": f"EMPTY_ALLOWED_VALUES:{idx}"}
            item["values"] = vals
        elif rule == "wcag_contrast_min":
            fg_hex = str(chk.get("fg_hex") or "").strip()
            fg_field = str(chk.get("fg_field") or "").strip()[:48]
            bg_hex = str(chk.get("bg_hex") or "").strip()
            bg_field = str(chk.get("bg_field") or ("" if bg_hex else "bg_hex")).strip()[:48]
            if not (fg_hex or fg_field) or not (bg_hex or bg_field):
                return {"ok": False, "error": f"INCOMPLETE_WCAG_CHECK:{idx}"}
            # Must inspect at least one dynamic field from candidate_spec (disallow static constant pass-always checks)
            if not fg_field and not bg_field:
                return {"ok": False, "error": f"STATIC_WCAG_CHECK_FORBIDDEN:{idx}"}
            if fg_hex and not HEX_COLOR_RE.match(fg_hex):
                return {"ok": False, "error": f"INVALID_FG_HEX:{idx}"}
            if bg_hex and not HEX_COLOR_RE.match(bg_hex):
                return {"ok": False, "error": f"INVALID_BG_HEX:{idx}"}
            try:
                mr = float(chk.get("min_ratio", 4.5))
            except (TypeError, ValueError):
                return {"ok": False, "error": f"INVALID_WCAG_MIN_RATIO:{idx}"}
            if not (1.0 <= mr <= 21.0):
                return {"ok": False, "error": f"OUT_OF_RANGE_WCAG_MIN_RATIO:{mr}"}
            item["fg_hex"] = fg_hex
            item["fg_field"] = fg_field
            item["bg_hex"] = bg_hex
            item["bg_field"] = bg_field
            item["min_ratio"] = round(mr, 2)
        elif rule == "required_fields":
            raw_fields = chk.get("fields")
            if not isinstance(raw_fields, list):
                return {"ok": False, "error": f"REQUIRED_FIELDS_MUST_BE_LIST:{idx}"}
            fields = [str(f).strip()[:48] for f in raw_fields if isinstance(f, str) and f.strip()][:24]
            if not fields:
                return {"ok": False, "error": f"EMPTY_REQUIRED_FIELDS:{idx}"}
            item["fields"] = fields
        clean_checks.append(item)
    if not clean_checks:
        return {"ok": False, "error": "NO_EXECUTABLE_CHECKS"}
    canonical = {
        "tool_kind": "declarative_validator",
        "tool_name": tool_name,
        "purpose_ar": str(tool_spec.get("purpose_ar") or "")[:240],
        "checks": clean_checks,
    }
    digest = sha256_json(canonical)
    return {"ok": True, "sha256": digest, "spec": canonical}


def persist_employee_validator_tool(tool_spec: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    checked = validate_employee_validator_spec(tool_spec)
    if not checked.get("ok"):
        return checked
    root = Path(out_dir) / "persistent_tools"
    root.mkdir(parents=True, exist_ok=True)
    digest = checked["sha256"]
    payload = {**checked["spec"], "sha256": digest}
    (root / f"{digest}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "sha256": digest, "tool_name": payload["tool_name"], "spec": payload}


def tool_run_employee_validator_tool(params: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    """Execute a previously persisted employee-authored declarative validator against a candidate JSON spec."""
    root = Path(out_dir) / "persistent_tools"
    digest = str(params.get("sha256") or "").strip().lower()
    tool_name = str(params.get("tool_name") or "").strip().lower()
    candidate = params.get("candidate_spec") if isinstance(params.get("candidate_spec"), dict) else params.get("spec")
    if not isinstance(candidate, dict):
        return {"ok": False, "tool": "run_employee_validator_tool", "error": "CANDIDATE_SPEC_OBJECT_REQUIRED"}

    loaded = None
    if re.fullmatch(r"[0-9a-f]{64}", digest):
        p = root / f"{digest}.json"
        if p.is_file():
            loaded = json.loads(p.read_text(encoding="utf-8"))
    elif tool_name and root.is_dir():
        for p in sorted(root.glob("*.json")):
            try:
                doc = json.loads(p.read_text(encoding="utf-8"))
                if str(doc.get("tool_name") or "").lower() == tool_name:
                    loaded = doc
                    break
            except Exception:
                continue
    if not loaded:
        return {"ok": False, "tool": "run_employee_validator_tool", "error": "PERSISTED_TOOL_NOT_FOUND"}

    results = []
    failures = []
    for chk in loaded.get("checks") or []:
        rule = chk.get("rule")
        field = chk.get("field")
        passed = False
        detail: dict[str, Any] = {"rule": rule, "field": field}
        if rule == "non_empty":
            val = candidate.get(field)
            if val is None:
                passed = False
            elif isinstance(val, (list, dict)):
                passed = len(val) > 0
            elif isinstance(val, str):
                passed = bool(val.strip())
            else:
                passed = True
        elif rule == "min_length":
            val = str(candidate.get(field) or "").strip()
            passed = len(val) >= int(chk.get("min", 1))
            detail["length"] = len(val)
        elif rule == "int_range":
            val = candidate.get(field)
            passed = type(val) is int and int(chk["min"]) <= val <= int(chk["max"])
            detail["value"] = val
        elif rule == "hex_color":
            val = str(candidate.get(field) or "").strip()
            passed = bool(re.fullmatch(r"#[0-9A-Fa-f]{6}", val))
        elif rule == "no_regex":
            val = str(candidate.get(field) or "")
            passed = not bool(re.search(chk["pattern"], val, re.I))
        elif rule == "allowed_values":
            val = str(candidate.get(field) or "")
            passed = val in chk.get("values", [])
        elif rule == "wcag_contrast_min":
            fg = chk.get("fg_hex") or str(candidate.get(chk.get("fg_field") or "") or "")
            bg = chk.get("bg_hex") or str(candidate.get(chk.get("bg_field") or "bg_hex") or "")
            ratio = _wcag_hex_ratio(fg, bg)
            detail["ratio"] = ratio
            detail["min_ratio"] = chk.get("min_ratio", 4.5)
            passed = ratio is not None and ratio >= float(chk.get("min_ratio", 4.5))
        elif rule == "required_fields":
            def _is_present(v: Any) -> bool:
                if v is None:
                    return False
                if isinstance(v, (list, dict)):
                    return len(v) > 0
                if isinstance(v, str):
                    return bool(v.strip())
                return True
            missing = [f for f in chk.get("fields", []) if not _is_present(candidate.get(f))]
            detail["missing"] = missing
            passed = len(missing) == 0
        detail["passed"] = passed
        results.append(detail)
        if not passed:
            failures.append(f"{rule}:{field or 'spec'}")

    return {
        "ok": True,
        "tool": "run_employee_validator_tool",
        "tool_name": loaded["tool_name"],
        "sha256": loaded["sha256"],
        "all_checks_passed": len(failures) == 0,
        "checks_passed": sum(1 for r in results if r["passed"]),
        "checks_total": len(results),
        "failures": failures,
        "results": results,
    }


def dispatch_tool(tool_name: str, params: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    if tool_name == "experimental_wasm":
        from arena_wasm import run_utility
        return run_utility(params, out_dir)
    if tool_name == "run_employee_validator_tool":
        return tool_run_employee_validator_tool(params, out_dir)
    if tool_name == "quran_ayah_lookup":
        return tool_quran_ayah_lookup(params)
    if tool_name == "render_short_visual_artifact":
        return tool_render_short_visual_artifact(params, out_dir)
    if tool_name == "measure_artifact_objective_gates":
        return tool_measure_artifact_objective_gates(params, out_dir=out_dir)
    if tool_name == "run_artifact_ab_experiment":
        return tool_run_artifact_ab_experiment(params, out_dir)
    return {"ok": False, "error": f"UNKNOWN_TOOL:{tool_name}"}


def main() -> int:
    parser = argparse.ArgumentParser(description="Execute real OMEGA Arena tools on real artifacts ($0)")
    parser.add_argument("--tool", required=True)
    parser.add_argument("--params-json", required=True)
    parser.add_argument("--out-dir", default="/tmp/p2media_arena_artifacts")
    args = parser.parse_args()
    params = json.loads(args.params_json)
    result = dispatch_tool(args.tool, params, Path(args.out_dir))
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
