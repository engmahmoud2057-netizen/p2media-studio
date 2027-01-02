"""
P2Media Studio — Phase 4 Engine C: Lightweight CPU Motion Board ($0.00, 0s GPU)

Trusted Rendering Architecture (Benchmarked vs Motion Canvas / Manim / GiveMotion):
  - Trusted declarative HTML + SVG + Canvas templates rendered via Playwright Chromium (Apache-2.0,
    native HarfBuzz Arabic RTL cursive shaping!) and muxed via FFmpeg.
  - NEVER executes unrestricted Gemini-generated JS/Python code with access to production secrets!
  - Validates every Gemini-generated JSON MotionBoardSpec against a strict schema & injection denylist.

Supports all 8 motion graphics modes on 100% CPU:
  1. whiteboard_animation
  2. arabic_kinetic_typography
  3. animated_diagrams
  4. infographics
  5. timelines
  6. islamic_geometric_patterns
  7. audio_synchronized_transitions
  8. creative_cinematic_motion_graphics
"""

from __future__ import annotations

import glob
import html
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

SUPPORTED_MOTION_MODES = frozenset({
    "whiteboard_animation",
    "arabic_kinetic_typography",
    "animated_diagrams",
    "infographics",
    "timelines",
    "islamic_geometric_patterns",
    "audio_synchronized_transitions",
    "creative_cinematic_motion_graphics",
})

try:
    from studio.cinema_camera_engine import (
        CINEMA_CAMERA_MOTIONS,
        is_scene_eligible_for_cinema_camera,
        normalize_cinema_camera_motion,
        render_cinema_camera_scenes_to_mp4,
    )
except ImportError:
    from cinema_camera_engine import (
        CINEMA_CAMERA_MOTIONS,
        is_scene_eligible_for_cinema_camera,
        normalize_cinema_camera_motion,
        render_cinema_camera_scenes_to_mp4,
    )

SUPPORTED_CAMERA_MOTIONS = CINEMA_CAMERA_MOTIONS


def normalize_camera_motion(raw_cam: Any, *, default: str = "push_in") -> str:
    return normalize_cinema_camera_motion(raw_cam, default=default)


def _compute_camera_css_transform(camera_motion: str, progress: float, t_sec: float = 0.0) -> str:
    """Computes smooth CSS transform fallback for FLUX / still-image backdrops when DOM renderer is active."""
    p = max(0.0, min(1.0, float(progress)))
    t = max(0.0, float(t_sec))
    eased = round(p * p * (3.0 - 2.0 * p), 4)
    out_cubic = round(1.0 - (1.0 - p) ** 3, 4)
    cam = normalize_camera_motion(camera_motion)
    if cam == "pull_out":
        sc = round(1.18 - 0.16 * out_cubic, 4)
        return f"scale({sc})"
    if cam == "pan_right":
        tx = round(-5.2 + 10.4 * eased, 3)
        return f"scale(1.15) translateX({tx}%)"
    if cam == "pan_left":
        tx = round(5.2 - 10.4 * eased, 3)
        return f"scale(1.15) translateX({tx}%)"
    if cam == "tilt_up":
        ty = round(4.8 - 9.6 * eased, 3)
        return f"scale(1.15) translateY({ty}%)"
    if cam == "tilt_down":
        ty = round(-4.8 + 9.6 * eased, 3)
        return f"scale(1.15) translateY({ty}%)"
    if cam == "whip_push":
        punch = 1.0 - math.exp(-t * 4.2) if t > 0.0 else 0.0
        sc = round(1.01 + 0.09 * punch + 0.09 * out_cubic, 4)
        rot = round(0.45 * (1.0 - out_cubic), 3)
        return f"scale({sc}) rotate({rot}deg)"
    if cam == "orbit_arc":
        arc = math.sin(math.pi * p)
        sc = round(1.08 + 0.10 * out_cubic, 4)
        tx = round(-3.8 + 7.6 * eased, 3)
        ty = round(-2.0 * arc, 3)
        rot = round(-0.55 + 1.10 * eased, 3)
        return f"scale({sc}) translate({tx}%, {ty}%) rotate({rot}deg)"
    if cam == "dolly_zoom":
        sc = round(1.03 + 0.17 * out_cubic, 4)
        ty = round(-1.6 * eased, 3)
        return f"scale({sc}) translateY({ty}%)"
    if cam == "handheld_breath":
        sc = round(1.07 + 0.06 * eased, 4)
        tx = round(1.6 * math.sin(t * 0.85) + 0.8 * math.sin(t * 1.9), 3)
        ty = round(1.3 * math.cos(t * 0.72), 3)
        rot = round(0.32 * math.sin(t * 0.74), 3)
        return f"scale({sc}) translate({tx}%, {ty}%) rotate({rot}deg)"
    if cam == "dramatic_drift":
        sc = round(1.05 + 0.13 * out_cubic, 4)
        tx = round(2.8 * math.sin(t * 0.62), 3)
        ty = round(2.0 * math.cos(t * 0.48) - 1.8 * eased, 3)
        rot = round(0.42 * math.sin(t * 0.52), 3)
        return f"scale({sc}) translate({tx}%, {ty}%) rotate({rot}deg)"
    if cam == "static_clean":
        return "scale(1.0)"
    # Default: push_in
    sc = round(1.02 + 0.15 * out_cubic, 4)
    return f"scale({sc})"

UNSAFE_CODE_RE = re.compile(
    r"(?:<\s*script\b|javascript\s*:|on(?:load|error|click)\s*=|\beval\s*\(|\bFunction\s*\(|"
    r"\bfetch\s*\(|\bXMLHttpRequest\b|process\.env|os\.system|subprocess|__import__)",
    re.I,
)


def resolve_chromium_executable() -> str | None:
    """Finds any cached Playwright Chromium / headless shell or system Chrome binary across macOS & Linux."""
    for bin_name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        found = shutil.which(bin_name)
        if found and os.path.isfile(found) and os.access(found, os.X_OK):
            return found
    for pattern in [
        os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/**/chrome-headless-shell"),
        os.path.expanduser("~/Library/Caches/ms-playwright/chromium-*/**/Chromium"),
        os.path.expanduser("~/.cache/ms-playwright/chromium_headless_shell-*/**/chrome-headless-shell"),
        os.path.expanduser("~/.cache/ms-playwright/chromium-*/**/chrome"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ]:
        matches = sorted(glob.glob(pattern, recursive=True), reverse=True)
        for m in matches:
            if os.path.isfile(m) and os.access(m, os.X_OK):
                return m
    return None


def resolve_ffmpeg_binary() -> str | None:
    """Finds full system ffmpeg capable of libx264 MP4 muxing ($0.00)."""
    for cand in [
        shutil.which("ffmpeg"),
        shutil.which("ffmpeg", path="/opt/homebrew/bin:/usr/local/bin:" + os.environ.get("PATH", "")),
    ]:
        if cand:
            return cand
    return None


def sanitize_agent_custom_markup(
    raw_markup: Any,
    *,
    max_chars: int = 14000,
    allow_style: bool = True,
    require_closed_svg: bool = False,
) -> str:
    """Strict security & integrity sandbox for agent-authored HTML/SVG/CSS designs (AGT-05 Yara / AGT-15 Malek).
    Allows pure inline HTML/SVG/CSS & CSS variables (--p, --t, --accent, --bg, --text) + safe template placeholders,
    while stripping ALL scripts, event handlers, iframes, forms, external URLs, CSS expressions, and malformed/truncated blocks."""
    if not isinstance(raw_markup, str):
        return ""
    s = raw_markup.strip()
    if len(s) < 20 or len(s) > max_chars:
        return ""
    # Strip dangerous blocks entirely (including inner content)
    s = re.sub(r"<\s*(script|iframe|object|embed|form|foreignobject|audio|video)\b[^>]*>[\s\S]*?<\s*/\s*\1\s*>", "", s, flags=re.I)
    # Strip self-closing / dangling dangerous tags
    s = re.sub(r"<\s*/?\s*(script|iframe|object|embed|form|input|button|textarea|select|meta|link|base|foreignobject)\b[^>]*>", "", s, flags=re.I)
    # For pure SVG backdrop layers (custom_svg_art), forbid <style> completely so agent CSS can NEVER override page body/captions
    if not allow_style:
        s = re.sub(r"<\s*style\b[^>]*>[\s\S]*?<\s*/\s*style\s*>", "", s, flags=re.I)
        s = re.sub(r"<\s*/?\s*style\b[^>]*>", "", s, flags=re.I)
    else:
        # Guard against truncated/unbalanced <style> tags that would swallow the entire document in HTML5 parsing!
        open_styles = len(re.findall(r"<\s*style\b", s, flags=re.I))
        close_styles = len(re.findall(r"<\s*/\s*style\s*>", s, flags=re.I))
        if open_styles != close_styles:
            s = re.sub(r"<\s*style\b[\s\S]*$", "", s, flags=re.I)
            s = re.sub(r"<\s*/?\s*style\b[^>]*>", "", s, flags=re.I)
    # Strip SVG SMIL attribute-hijacking tags (<animate>/<set> targeting href/xlink:href/on*)
    s = re.sub(r"<\s*(?:animate|set)\b[^>]*attributeName\s*=\s*[\"']?(?:href|xlink:href|on[a-z]+)[\"']?[^>]*/?\s*>", "", s, flags=re.I)
    # Strip inline JS event handlers (onclick=, onload=, onerror=, etc.)
    s = re.sub(r"\s+on[a-z0-9_-]+\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)", "", s, flags=re.I)
    # Neutralize javascript:, vbscript:, data:text/html, data:image/svg+xml, CSS expression()
    s = re.sub(r"(?:javascript|vbscript)\s*:", "blocked:", s, flags=re.I)
    s = re.sub(r"data\s*:\s*(?:text/html|image/svg\+xml)", "blocked:", s, flags=re.I)
    s = re.sub(r"expression\s*\([^)]*\)", "none", s, flags=re.I)
    # Strip external network URLs in quoted AND unquoted src/href/xlink:href & CSS url(...) while keeping {{BG_IMAGE}} and data:image/
    s = re.sub(r"((?:src|href|xlink:href)\s*=\s*[\"'])(?:https?:|//)[^\"']*([\"'])", r"\1\2", s, flags=re.I)
    s = re.sub(r"((?:src|href|xlink:href)\s*=\s*)(?:https?:|//)[^\s>]+", r'\1""', s, flags=re.I)
    s = re.sub(r"url\(\s*[\"']?(?:https?:|//)[^)]*\)", "none", s, flags=re.I)
    # Strip @import in inline <style>
    s = re.sub(r"@import\b[^;]*;?", "", s, flags=re.I)
    # Reject truncated/unclosed <svg> (prevents half-parsed SVG breaking Playwright layout)
    open_svgs = len(re.findall(r"<\s*svg\b", s, flags=re.I))
    close_svgs = len(re.findall(r"<\s*/\s*svg\s*>", s, flags=re.I))
    if open_svgs != close_svgs:
        return ""
    if require_closed_svg and open_svgs == 0:
        return ""
    # Final defense-in-depth: if any executable JS/Python token survived inside custom markup, drop cleanly instead of crashing render
    if UNSAFE_CODE_RE.search(s):
        return ""
    if not re.search(r"<\s*(?:svg|div|section|article|path|rect|circle|ellipse|polygon|line|g)\b", s, flags=re.I):
        return ""
    return s.strip()


def sanitize_svg_subtitle_safe_zone(svg_markup: str) -> str:
    """Preserves employee creative freedom for short symbolic labels/numbers in the upper visual canvas (y < 62%),
    while stripping ONLY subtitle-zone colliding `<text>` (y >= 68% of viewBox height) or long multi-word paragraphs
    inside `custom_svg_art`, and ensures clean non-distorted scaling for square viewBoxes (e.g. 400x400)."""
    if not isinstance(svg_markup, str) or "<svg" not in svg_markup.lower():
        return svg_markup or ""
    s = svg_markup
    vb_match = re.search(r'viewBox\s*=\s*["\']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s*["\']', s, flags=re.I)
    vb_h = float(vb_match.group(2)) if vb_match else 1080.0
    if vb_h <= 0:
        vb_h = 1080.0

    # Ensure square/compact SVGs keep clean aspect ratio rather than stretching awkwardly across 1080x1920
    def _fix_svg_root(m: re.Match[str]) -> str:
        tag = m.group(0)
        if "preserveaspectratio" not in tag.lower():
            tag = tag[:-1] + ' preserveAspectRatio="xMidYMid meet">'
        return tag

    s = re.sub(r"<svg\b[^>]*>", _fix_svg_root, s, count=1, flags=re.I)

    def _filter_text_node(m: re.Match[str]) -> str:
        full_tag = m.group(0)
        open_tag = m.group(1)
        inner = re.sub(r"<[^>]+>", " ", m.group(2) or "").strip()
        words = [w for w in re.split(r"\s+", inner) if w]
        # Strip long paragraph text (>= 5 words) that fights timed captions
        if len(words) >= 5 or len(inner) >= 28:
            return ""
        y_m = re.search(r'\by\s*=\s*["\']\s*([0-9.]+)(%?)\s*["\']', open_tag, flags=re.I)
        if y_m:
            y_val = float(y_m.group(1))
            y_ratio = (y_val / 100.0) if y_m.group(2) == "%" else (y_val / vb_h)
            if y_ratio >= 0.68:
                return ""
        return full_tag

    s = re.sub(r"(<text\b[^>]*>)([\s\S]*?)</text>", _filter_text_node, s, flags=re.I)
    return s.strip()


def assess_custom_svg_richness(svg_markup: str) -> dict[str, Any]:
    """Pure visual-richness signal for AGT-05 (Yara) art review — NEVER replaces minimalist art with fixed templates.
    Flags `under_styled_wireframe=True` ONLY when an SVG has ZERO gradients/filters/opacity depth AND <= 4 raw shapes."""
    if not isinstance(svg_markup, str) or "<svg" not in svg_markup.lower():
        return {"has_svg": False, "under_styled_wireframe": False, "shape_count": 0, "has_depth_styling": False}
    shapes = re.findall(r"<\s*(?:path|rect|circle|ellipse|polygon|polyline|line)\b", svg_markup, flags=re.I)
    has_depth = bool(
        re.search(r"<\s*(?:lineargradient|radialgradient|filter|fegaussianblur|mask|clippath)\b|opacity\s*[:=]\s*[\"']?0?\.[1-9]", svg_markup, flags=re.I)
    )
    under_styled = (len(shapes) <= 4) and (not has_depth)
    return {
        "has_svg": True,
        "under_styled_wireframe": under_styled,
        "shape_count": len(shapes),
        "has_depth_styling": has_depth,
    }


def build_safe_custom_thumbnail_markup(
    safe_custom_thumb: str,
    img_data_uri: str,
    accent: str,
    bg_hex: str,
    *,
    preserve_requested_photo: bool = False,
) -> tuple[str, bool]:
    """Substitutes {{BG_IMAGE}} and protects employee-requested thumbnail photography from accidental burial.
    - If `preserve_requested_photo=True` (employee explicitly wrote `thumbnail_flux_prompt_en`) AND they omitted
      `{{BG_IMAGE}}` inside `custom_thumbnail_html`, mounts their generated photo underneath a soft translucent scrim
      so BOTH their requested photo and their custom HTML typography shine!
    - If `preserve_requested_photo=False` (intentional pure graphic/typographic cover), leaves their HTML 100% untouched!"""
    rendered = _substitute_safe_bg_image_placeholder(safe_custom_thumb, img_data_uri, accent, bg_hex)
    if not preserve_requested_photo or not img_data_uri or "{{BG_IMAGE}}" in safe_custom_thumb or "data:image/" in rendered:
        return rendered, False
    # Soften opaque root background/linear-gradient on the outer container so the requested photo shows through cleanly
    softened = re.sub(
        r"(style\s*=\s*['\"][^'\"]*?)background(?:-color)?\s*:\s*(?:linear-gradient\([^;'\"]+\)|#[0-9a-fA-F]{3,8}|rgb\([^)]+\))\s*;?",
        r"\1background:linear-gradient(180deg,rgba(6,14,22,0.38) 0%,rgba(6,14,22,0.22) 45%,rgba(6,14,22,0.74) 100%);",
        rendered,
        count=1,
        flags=re.I,
    )
    photo_layer = (
        f'<img src="{html.escape(img_data_uri, quote=True)}" '
        f'style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;'
        f'filter:brightness(0.76) contrast(1.12) saturate(1.08);z-index:0;"/>'
    )
    wrapped = (
        f'{photo_layer}'
        f'<div style="position:relative;z-index:2;width:100%;height:100%;">{softened}</div>'
    )
    return wrapped, True


def _substitute_safe_bg_image_placeholder(markup: str, bg_uri: str, accent: str, bg_hex: str) -> str:
    """Replaces {{BG_IMAGE}} safely; if bg_uri is empty, strips <img src='{{BG_IMAGE}}'> tags
    so Chromium NEVER renders a broken-image icon on scenes or thumbnails."""
    if bg_uri:
        return markup.replace("{{BG_IMAGE}}", html.escape(bg_uri, quote=True))
    cleaned = re.sub(
        r"<\s*img\b[^>]*src\s*=\s*[\"']\{\{BG_IMAGE\}\}[\"'][^>]*/?\s*>",
        f'<div style="position:absolute;inset:0;background:radial-gradient(circle at 35% 25%,{accent}28,{bg_hex} 75%);"></div>',
        markup,
        flags=re.I,
    )
    return cleaned.replace("{{BG_IMAGE}}", "")


def _modern_editorial_canvas_svg(accent: str, progress: float, t_sec: float | None = None) -> str:
    """Subtle animated modern architectural editorial SVG backdrop (fail-safe when a motion_board scene has no image and no custom_svg_art,
    so a scene is NEVER a blank flat gradient slide)."""
    t = float(t_sec) if t_sec is not None else (progress * 3.5)
    drift_x = round(38.0 * math.sin(t * 0.7), 1)
    drift_y = round(28.0 * math.cos(t * 0.55), 1)
    bar_w = round(140.0 + 260.0 * min(1.0, progress * 1.15), 1)
    sweep_y = round(260.0 + 680.0 * progress, 1)
    return f"""
    <svg viewBox="0 0 720 1280" width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;z-index:1;">
      <defs>
        <pattern id="edGrid" width="72" height="72" patternUnits="userSpaceOnUse">
          <path d="M 72 0 L 0 0 0 72" fill="none" stroke="{accent}" stroke-width="0.7" opacity="0.11"/>
        </pattern>
        <radialGradient id="edBeam" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="{accent}" stop-opacity="0.24"/>
          <stop offset="55%" stop-color="{accent}" stop-opacity="0.07"/>
          <stop offset="100%" stop-color="{accent}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="720" height="1280" fill="url(#edGrid)"/>
      <circle cx="{round(540 + drift_x, 1)}" cy="{round(310 + drift_y, 1)}" r="240" fill="url(#edBeam)"/>
      <circle cx="{round(170 - drift_x, 1)}" cy="{round(930 - drift_y, 1)}" r="210" fill="url(#edBeam)"/>
      <line x1="56" y1="210" x2="{round(56 + bar_w, 1)}" y2="210" stroke="{accent}" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
      <line x1="664" y1="1060" x2="{round(664 - bar_w * 0.75, 1)}" y2="1060" stroke="{accent}" stroke-width="2" stroke-linecap="round" opacity="0.35"/>
      <line x1="56" y1="{sweep_y}" x2="664" y2="{sweep_y}" stroke="{accent}" stroke-width="1" opacity="0.14"/>
      <rect x="44" y="185" width="632" height="900" rx="28" fill="none" stroke="{accent}" stroke-width="1" opacity="0.14"/>
    </svg>"""


def validate_motion_board_spec(spec: dict[str, Any]) -> dict[str, Any]:
    """Strict schema & security validator: guarantees declarative JSON ONLY — ZERO untrusted code execution.
    Agent custom_svg_art / custom_scene_html fields are sanitized first so noisy LLM markup strips safely
    instead of crashing renders, while ALL standard fields remain fail-closed against UNSAFE_CODE_RE."""
    if not isinstance(spec, dict):
        raise ValueError("INVALID_MOTION_SPEC: root must be a JSON object")
    spec_for_scan = dict(spec)
    if isinstance(spec.get("scenes"), list):
        scanned_scenes = []
        for sc in spec["scenes"]:
            if isinstance(sc, dict):
                sc_copy = dict(sc)
                if "custom_svg_art" in sc_copy:
                    sc_copy["custom_svg_art"] = sanitize_agent_custom_markup(
                        sc_copy.get("custom_svg_art") or "", allow_style=False, require_closed_svg=True
                    )
                if "custom_scene_html" in sc_copy:
                    sc_copy["custom_scene_html"] = sanitize_agent_custom_markup(
                        sc_copy.get("custom_scene_html") or "", allow_style=True, require_closed_svg=False
                    )
                scanned_scenes.append(sc_copy)
            else:
                scanned_scenes.append(sc)
        spec_for_scan["scenes"] = scanned_scenes
    blob = json.dumps(spec_for_scan, ensure_ascii=False)
    if UNSAFE_CODE_RE.search(blob):
        raise ValueError("UNSAFE_MOTION_SPEC_BLOCKED: executable script/code tokens are strictly forbidden")

    scenes = spec.get("scenes")
    if not isinstance(scenes, list) or not (1 <= len(scenes) <= 12):
        raise ValueError("INVALID_MOTION_SPEC: scenes must be a list of 1..12 scenes")

    clean_scenes: list[dict[str, Any]] = []
    for idx, sc in enumerate(scenes):
        if not isinstance(sc, dict):
            raise ValueError(f"INVALID_MOTION_SPEC: scene {idx} must be an object")
        mode = str(sc.get("mode") or "creative_cinematic_motion_graphics").strip()
        if mode not in SUPPORTED_MOTION_MODES:
            raise ValueError(f"INVALID_MOTION_SPEC: unsupported motion mode '{mode}'")
        dur = float(3.5 if sc.get("duration_sec") is None else sc.get("duration_sec"))
        if not (1.0 <= dur <= 60.0):
            raise ValueError(f"INVALID_MOTION_SPEC: scene {idx} duration {dur}s out of range (1..60s)")
        raw_bg_uri = str(sc.get("bg_image_data_uri") or "").strip()
        safe_bg_uri = (
            raw_bg_uri
            if raw_bg_uri.startswith("data:image/") and not re.search(r"[\"'<>\s]", raw_bg_uri)
            else ""
        )
        raw_gstyle = str(sc.get("graphic_style") or sc.get("layout_style") or "").strip().lower()
        clean_scenes.append({
            "mode": mode,
            "duration_sec": dur,
            "font_family": str(sc.get("font_family") or "").strip()[:40],
            "graphic_style": raw_gstyle if raw_gstyle in ("editorial_luxury", "editorial_minimal", "kinetic_spotlight", "split_cinematic", "modern_bento_glass", "dawn_glass", "centered_card") else ("centered_card" if bool(sc.get("is_quran_recitation")) else ("editorial_luxury" if safe_bg_uri else "kinetic_spotlight")),
            "layout_style": raw_gstyle if raw_gstyle in ("editorial_luxury", "editorial_minimal", "kinetic_spotlight", "split_cinematic", "modern_bento_glass", "dawn_glass", "centered_card") else ("centered_card" if bool(sc.get("is_quran_recitation")) else ("editorial_luxury" if safe_bg_uri else "kinetic_spotlight")),
            "highlight_keywords_ar": sc.get("highlight_keywords_ar") if isinstance(sc.get("highlight_keywords_ar"), (list, str)) else [],
            "highlight_mode": str(sc.get("highlight_mode") or "").strip().lower(),
            "show_progress_bar": bool(sc.get("show_progress_bar", False)),
            "scene_index": int(sc.get("scene_index") or 0),
            "scenes_total": max(1, int(sc.get("scenes_total") or 1)),
            "is_opening_hook": bool(sc.get("is_opening_hook", False)),
            "eyebrow_ar": str(sc.get("eyebrow_ar") or "").strip()[:90],
            "headline_ar": str(sc.get("headline_ar") or "").strip()[:260],
            "body_ar": str(sc.get("body_ar") or "").strip()[:360],
            "spoken_caption_ar": str(sc.get("spoken_caption_ar") or "").strip()[:600],
            "caption_phrases": [
                {
                    "text": str(ph.get("text") or "").strip()[:220],
                    "start": round(max(0.0, float(ph.get("start") or 0.0)), 3),
                    "end": round(max(0.05, min(dur, float(ph.get("end") or dur))), 3),
                    "index": int(ph.get("index", pi)),
                    "total": int(ph.get("total", len(sc["caption_phrases"]))),
                }
                for pi, ph in enumerate(sc.get("caption_phrases") or [])
                if isinstance(ph, dict) and str(ph.get("text") or "").strip()
            ][:24] if (not bool(sc.get("is_quran_recitation")) and isinstance(sc.get("caption_phrases"), list)) else [],
            "citation_ar": str(sc.get("citation_ar") or "").strip()[:140],
            "cta_ar": str(sc.get("cta_ar") or "").strip()[:120],
            "is_quran_recitation": bool(sc.get("is_quran_recitation")),
            "text_position": str(sc.get("text_position") or ("bottom" if safe_bg_uri and not bool(sc.get("is_quran_recitation")) else "center")).strip().lower() if str(sc.get("text_position") or "").strip().lower() in ("top", "center", "bottom") else ("bottom" if safe_bg_uri and not bool(sc.get("is_quran_recitation")) else "center"),
            "text_align": str(sc.get("text_align") or "center").strip().lower() if str(sc.get("text_align") or "").strip().lower() in ("center", "right", "left") else "center",
            "card_opacity": max(0.0, min(0.88, float(sc.get("card_opacity")))) if sc.get("card_opacity") is not None else (0.64 if bool(sc.get("is_quran_recitation")) else (0.0 if safe_bg_uri else 0.0)),
            "scrim_opacity": max(0.15, min(0.88, float(sc.get("scrim_opacity")))) if sc.get("scrim_opacity") is not None else 0.55,
            "show_ornament": bool(sc.get("show_ornament", False)),
            "headline_size_px": max(42, min(86, int(sc.get("headline_size_px") or 54))),
            "transition": str(sc.get("transition") or "fade_glow").strip()[:32],
            "accent_hex": str(sc.get("accent_hex") or "#a78bfa") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("accent_hex") or "")) else "#a78bfa",
            "bg_hex": str(sc.get("bg_hex") or "#090a14") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("bg_hex") or "")) else "#090a14",
            "text_hex": str(sc.get("text_hex") or "#f8fafc") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("text_hex") or "")) else "#f8fafc",
            "headline_text_hex": str(sc.get("headline_text_hex") or "") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("headline_text_hex") or "")) else "",
            "caption_text_hex": str(sc.get("caption_text_hex") or "") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("caption_text_hex") or "")) else "",
            "metrics": sc.get("metrics") if isinstance(sc.get("metrics"), list) else [],
            "steps": sc.get("steps") if isinstance(sc.get("steps"), list) else [],
            "nodes": sc.get("nodes") if isinstance(sc.get("nodes"), list) else [],
            "bg_image_data_uri": safe_bg_uri,
            "camera_motion": normalize_camera_motion(sc.get("camera_motion"), default="push_in"),
            "custom_svg_art": sanitize_agent_custom_markup(sc.get("custom_svg_art") or "", allow_style=False, require_closed_svg=True),
            "custom_scene_html": sanitize_agent_custom_markup(sc.get("custom_scene_html") or "", allow_style=True, require_closed_svg=False),
        })

    return {
        "title_ar": str(spec.get("title_ar") or "P2Media Motion Board").strip()[:120],
        "width": int(spec.get("width") or 1080),
        "height": int(spec.get("height") or 1920),
        "fps": int(spec.get("fps") or 24),
        "rtl": bool(spec.get("rtl", True)),
        "scenes": clean_scenes,
    }


def _svg_islamic_pattern(accent: str, progress: float, t_sec: float | None = None) -> str:
    """Pure procedural 8-fold Islamic star geometry (Khatam) + animated golden light motes — POLICY_RELIGIOUS_MODESTY_GUARD."""
    t = float(t_sec) if t_sec is not None else (progress * 3.5)
    rot = round(t * 14.0, 2)
    rot_rev = round(-t * 9.5, 2)
    pulse = round(0.92 + 0.08 * math.sin(t * 1.4), 3)
    mote1_y = round(240 + ((t * 58.0) % 900.0) * -0.45 + 160.0, 1)
    mote2_y = round(920 - ((t * 72.0) % 720.0), 1)
    mote3_y = round(680 - ((t * 52.0) % 520.0), 1)
    mote4_y = round(360 + 85.0 * math.sin(t * 1.15), 1)
    return f"""
    <svg viewBox="0 0 720 1280" width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;z-index:1;">
      <defs>
        <radialGradient id="gGlow" cx="50%" cy="32%" r="55%">
          <stop offset="0%" stop-color="{accent}" stop-opacity="0.24"/>
          <stop offset="55%" stop-color="{accent}" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="{accent}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="720" height="1280" fill="url(#gGlow)"/>
      <g transform="translate(360 420) rotate({rot}) scale({pulse})" fill="none" stroke="{accent}" stroke-width="1.8" opacity="0.28">
        <circle cx="0" cy="0" r="275" stroke-dasharray="10 8"/>
        <circle cx="0" cy="0" r="215"/>
        <rect x="-152" y="-152" width="304" height="304" rx="8"/>
        <rect x="-152" y="-152" width="304" height="304" rx="8" transform="rotate(45)"/>
        <polygon points="0,-240 56,-88 216,-88 88,8 136,160 0,68 -136,160 -88,8 -216,-88 -56,-88" opacity="0.72"/>
      </g>
      <g transform="translate(360 420) rotate({rot_rev})" fill="none" stroke="{accent}" stroke-width="1.2" opacity="0.16">
        <circle cx="0" cy="0" r="320" stroke-dasharray="4 10"/>
      </g>
      <circle cx="130" cy="{mote1_y}" r="4.5" fill="{accent}" opacity="0.45"/>
      <circle cx="595" cy="{mote2_y}" r="5.5" fill="{accent}" opacity="0.38"/>
      <circle cx="210" cy="{mote3_y}" r="3.5" fill="#ffffff" opacity="0.32"/>
      <circle cx="520" cy="{mote4_y}" r="3.2" fill="#ffffff" opacity="0.28"/>
      <!-- Ornamental Corner Frame -->
      <path d="M 44 120 L 44 54 L 110 54 M 676 120 L 676 54 L 610 54 M 44 1160 L 44 1226 L 110 1226 M 676 1160 L 676 1226 L 610 1226" fill="none" stroke="{accent}" stroke-width="2.4" opacity="0.45"/>
    </svg>"""


def _svg_whiteboard_sketch(accent: str, progress: float, t_sec: float | None = None) -> str:
    t = float(t_sec) if t_sec is not None else (progress * 3.5)
    dash_off = round(max(0.0, 1.0 - min(1.0, progress)) * 900.0, 1)
    pulse_x = round(80.0 + ((t * 170.0) % 640.0), 1)
    pulse_r = round(10.0 + 4.0 * math.sin(t * 3.2), 1)
    ring_op = round(0.45 + 0.45 * abs(math.sin(t * 2.1)), 2)
    return f"""
    <svg viewBox="0 0 800 220" width="780" height="210" style="margin:12px auto;display:block;">
      <path d="M 60 155 Q 200 35, 390 120 T 740 85" fill="none" stroke="{accent}" stroke-width="8" stroke-linecap="round" stroke-dasharray="900" stroke-dashoffset="{dash_off}"/>
      <line x1="60" y1="196" x2="740" y2="196" stroke="{accent}" stroke-width="3" opacity="0.22"/>
      <rect x="{pulse_x}" y="190" width="96" height="12" rx="6" fill="{accent}" opacity="{ring_op}"/>
      <circle cx="60" cy="155" r="{pulse_r}" fill="{accent}"/>
      <circle cx="740" cy="85" r="14" fill="#34d399" opacity="{round(0.35 + 0.65 * min(1.0, progress), 2)}"/>
    </svg>"""


def split_arabic_caption_phrases(
    text: str,
    duration_sec: float,
    max_words: int = 6,
    *,
    word_spans: list[tuple[float, float]] | None = None,
    speech_span: tuple[float, float] | None = None,
) -> list[dict[str, Any]]:
    """Splits spoken Arabic narration deterministically into short timed phrase chunks (4-6 words).
    Prefers real faster-whisper word_spans -> WAV speech_span -> char-weighted [0, duration_sec] fallback ($0.00)."""
    clean = re.sub(r"\s+", " ", str(text or "")).strip()
    dur = max(1.0, float(duration_sec or 1.0))
    if not clean:
        return []
    # Respect natural Arabic punctuation pauses before word-count chunking
    segments = [s.strip() for s in re.split(r"(?<=[،.,؟!…])\s+", clean) if s.strip()]
    raw_chunks: list[str] = []
    for seg in segments:
        words = seg.split()
        if len(words) <= max_words:
            raw_chunks.append(seg)
        else:
            for i in range(0, len(words), max_words):
                part = " ".join(words[i:i + max_words]).strip()
                if part:
                    raw_chunks.append(part)
    # Merge tiny trailing 1-word orphans into the previous chunk when safe
    chunks: list[str] = []
    for ch in raw_chunks:
        if chunks and len(ch.split()) == 1 and len(chunks[-1].split()) < max_words + 1:
            chunks[-1] = f"{chunks[-1]} {ch}".strip()
        else:
            chunks.append(ch)
    if not chunks:
        return []
    total_chunk_words = sum(len(c.split()) for c in chunks)
    if word_spans and len(word_spans) == total_chunk_words:
        raw_bounds: list[tuple[float, float]] = []
        wc = 0
        for c in chunks:
            nw = len(c.split())
            s0 = max(0.0, min(dur, float(word_spans[wc][0])))
            e0 = max(s0 + 0.05, min(dur, float(word_spans[wc + nw - 1][1])))
            raw_bounds.append((s0, e0))
            wc += nw
        out_w: list[dict[str, Any]] = []
        prev_end = 0.0
        for idx, (chunk, (_, cur_end)) in enumerate(zip(chunks, raw_bounds)):
            st = 0.0 if idx == 0 else prev_end
            if idx == len(chunks) - 1:
                en = dur
            else:
                next_start = raw_bounds[idx + 1][0]
                mid = (cur_end + next_start) * 0.5
                en = max(st + 0.15, min(dur - 0.15 * (len(chunks) - 1 - idx), mid))
            out_w.append({"text": chunk, "start": round(st, 3), "end": round(en, 3), "index": idx, "total": len(chunks)})
            prev_end = en
        return out_w

    span_start = 0.0
    span_end = dur
    if speech_span and len(speech_span) == 2:
        ts, te = float(speech_span[0]), float(speech_span[1])
        if te > ts + 0.35:
            span_start = max(0.0, min(dur - 0.35, ts))
            span_end = max(span_start + 0.35, min(dur, te))
    span_dur = max(0.35, span_end - span_start)
    weights = [max(4, len(re.sub(r"[\s،.,؟!…]", "", c))) for c in chunks]
    total_w = float(sum(weights))
    out: list[dict[str, Any]] = []
    cursor = span_start
    for idx, (chunk, w) in enumerate(zip(chunks, weights)):
        st = 0.0 if idx == 0 else cursor
        end = dur if idx == len(chunks) - 1 else round(cursor + span_dur * (w / total_w), 3)
        out.append({"text": chunk, "start": round(st, 3), "end": round(max(st + 0.15, min(dur, end)), 3), "index": idx, "total": len(chunks)})
        cursor = max(st + 0.15, min(dur, end))
    if out:
        out[-1]["end"] = round(dur, 3)
    return out


def _active_caption_at(phrases: list[dict[str, Any]], t_sec: float) -> dict[str, Any] | None:
    if not phrases:
        return None
    for ph in phrases:
        if ph["start"] <= t_sec <= ph["end"]:
            return ph
    return phrases[-1]


MODERN_ARABIC_FONT_REGISTRY: dict[str, tuple[str, str]] = {
    "cairo": ("Cairo", "https://fonts.googleapis.com/css2?family=Cairo:wght@500;700;800;900&display=block"),
    "tajawal": ("Tajawal", "https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700;800;900&display=block"),
    "ibm plex sans arabic": ("IBM Plex Sans Arabic", "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@500;600;700&display=block"),
    "readex pro": ("Readex Pro", "https://fonts.googleapis.com/css2?family=Readex+Pro:wght@500;600;700&display=block"),
    "alexandria": ("Alexandria", "https://fonts.googleapis.com/css2?family=Alexandria:wght@500;700;800;900&display=block"),
    "almarai": ("Almarai", "https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&display=block"),
    "amiri": ("Amiri", "https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&display=block"),
    "el messiri": ("El Messiri", "https://fonts.googleapis.com/css2?family=El+Messiri:wght@500;700&display=block"),
    "changa": ("Changa", "https://fonts.googleapis.com/css2?family=Changa:wght@500;700;800&display=block"),
    "rubik": ("Rubik", "https://fonts.googleapis.com/css2?family=Rubik:wght@500;700;800;900&display=block"),
    "lalezar": ("Lalezar", "https://fonts.googleapis.com/css2?family=Lalezar&display=block"),
    "marhey": ("Marhey", "https://fonts.googleapis.com/css2?family=Marhey:wght@500;700&display=block"),
    "reem kufi": ("Reem Kufi", "https://fonts.googleapis.com/css2?family=Reem+Kufi:wght@500;700&display=block"),
    "aref ruqaa": ("Aref Ruqaa", "https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@400;700&display=block"),
    "noto kufi arabic": ("Noto Kufi Arabic", "https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@500;700;800;900&display=block"),
    "noto naskh arabic": ("Noto Naskh Arabic", "https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@500;700&display=block"),
    "beiruti": ("Beiruti", "https://fonts.googleapis.com/css2?family=Beiruti:wght@500;700;800;900&display=block"),
    "vazirmatn": ("Vazirmatn", "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@500;700;800;900&display=block"),
    "baloo bhaijaan 2": ("Baloo Bhaijaan 2", "https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@500;700;800&display=block"),
}


def resolve_modern_arabic_font(font_family: str | None = None, *, is_quran: bool = False) -> tuple[str, str, str]:
    """Resolves ANY modern or editorial Arabic Google Font freely chosen by AGT-05 Yara / AGT-15 Malek.
    Returns `(canonical_name, google_fonts_link_tag, css_font_stack)`.
    Supports 19 curated Arabic fonts plus dynamic Google Fonts resolution for any safe valid family name
    so Yara is NEVER silently forced back to Cairo or Noto Sans Arabic!
    """
    raw_clean = re.sub(r"\s+", " ", str(font_family or "").strip().strip("'\""))
    raw = raw_clean.lower()
    default_key = "amiri" if is_quran else "cairo"
    if raw in MODERN_ARABIC_FONT_REGISTRY:
        canonical, url = MODERN_ARABIC_FONT_REGISTRY[raw]
    elif raw_clean and re.match(r"^[A-Za-z][A-Za-z0-9 ]{1,36}$", raw_clean):
        canonical = raw_clean
        encoded = raw_clean.replace(" ", "+")
        url = f"https://fonts.googleapis.com/css2?family={encoded}:wght@400;700;800&display=block"
    else:
        canonical, url = MODERN_ARABIC_FONT_REGISTRY[default_key]
    link_tag = f'<link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/><link href="{url}" rel="stylesheet"/>'
    fallback_chain = (
        '"Amiri", "Noto Naskh Arabic", "Noto Sans Arabic", "Geeza Pro", sans-serif'
        if canonical == "Amiri"
        else f'"{canonical}", "Cairo", "Noto Sans Arabic", "Geeza Pro", "Arial", sans-serif'
    )
    return canonical, link_tag, fallback_chain


def _set_html_and_wait_for_fonts(page: Any, html_doc: str, *, wait_fonts: bool = True, timeout_ms: int = 3200) -> None:
    """Loads HTML into Playwright and explicitly awaits `document.fonts.ready` so web fonts
    (Tajawal, Alexandria, El Messiri, Reem Kufi, Cairo, etc.) ACTUALLY render instead of silently
    falling back to Linux Noto Sans Arabic before `.woff2` finishes downloading!"""
    page.set_content(html_doc, wait_until="load")
    if not wait_fonts:
        return
    try:
        page.evaluate(
            """(maxMs) => new Promise((resolve) => {
                let done = false;
                const finish = () => { if (!done) { done = true; resolve(true); } };
                const t = setTimeout(finish, maxMs);
                if (document.fonts && document.fonts.ready) {
                    document.fonts.ready.then(() => { clearTimeout(t); setTimeout(finish, 40); }).catch(finish);
                } else {
                    clearTimeout(t);
                    finish();
                }
            })""",
            int(max(500, min(6000, timeout_ms))),
        )
    except Exception:
        pass


def infer_thumbnail_placement_from_prompt(
    text_position: str | None = None,
    text_align: str | None = None,
    bg_prompt_hint_en: str = "",
    style_key: str = "modern_minimal_clean",
) -> tuple[str, str]:
    """Resolves thumbnail headline placement `(position, align)` respecting Yara's explicit fields first,
    then reading her spatial composition cues in `thumbnail_flux_prompt_en` (e.g. 'negative space at top',
    'upper third', 'top right', 'center') so the headline lands where she designed space for it instead
    of always dumping at the bottom!"""
    raw_pos = str(text_position or "").strip().lower()
    raw_align = str(text_align or "").strip().lower()
    prompt_low = str(bg_prompt_hint_en or "").lower()

    if raw_pos in ("top", "upper", "upper_third", "top_third"):
        pos = "top"
    elif raw_pos in ("center", "middle", "mid"):
        pos = "center"
    elif raw_pos in ("bottom", "lower", "lower_third", "bottom_third"):
        pos = "bottom"
    else:
        if re.search(r"\b(?:upper\s+third|top\s+third|space\s+at\s+(?:the\s+)?top|top\s+(?:right|left|center|half|area|portion)\s+for|negative\s+space\s+(?:in\s+the\s+)?(?:upper|top)|headline\s+at\s+(?:the\s+)?top)\b", prompt_low):
            pos = "top"
        elif re.search(r"\b(?:center\s+space|negative\s+space\s+in\s+the\s+center|middle\s+for\s+(?:text|headline|typography))\b", prompt_low):
            pos = "center"
        elif re.search(r"\b(?:lower\s+third|bottom\s+third|space\s+at\s+(?:the\s+)?bottom|bottom\s+for\s+(?:text|headline))\b", prompt_low):
            pos = "bottom"
        elif style_key in ("cinematic_minimal_glow",):
            pos = "top"
        elif style_key in ("asymmetric_editorial",):
            pos = "center"
        else:
            pos = "bottom"

    if raw_align in ("right", "start"):
        align = "right"
    elif raw_align in ("left", "end"):
        align = "left"
    elif raw_align in ("center", "middle"):
        align = "center"
    else:
        if re.search(r"\b(?:top\s+right|upper\s+right|right\s+side\s+for|right\s+aligned)\b", prompt_low):
            align = "right"
        elif re.search(r"\b(?:top\s+left|upper\s+left|left\s+side\s+for|left\s+aligned)\b", prompt_low):
            align = "left"
        elif style_key in ("modern_minimal_clean", "asymmetric_editorial"):
            align = "right"
        else:
            align = "center"

    return pos, align


def _hex_luminance(hex_color: str) -> float:
    """Returns perceived Rec.601 luminance in [0..255] for a `#RRGGBB` color (defaults to 240 if invalid)."""
    m = re.fullmatch(r"#([0-9a-fA-F]{6})", str(hex_color or "").strip())
    if not m:
        return 240.0
    hx = m.group(1)
    r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
    return 0.299 * r + 0.587 * g + 0.114 * b


def _contrast_ink_for_hex(bg_hex: str) -> str:
    """Picks high-contrast dark ink on light fills or light ink on dark fills (never invisible dark-on-dark!)."""
    return "#06121A" if _hex_luminance(bg_hex) >= 135.0 else "#F8FAFC"


def _render_scene_html(scene: dict[str, Any], width: int, height: int, progress: float, rtl: bool = True, t_sec: float | None = None) -> str:
    """Generates trusted, static-template HTML/SVG frame for exact timestamp progress ∈ [0, 1]."""
    mode = scene["mode"]
    accent = scene["accent_hex"]
    bg = scene["bg_hex"]
    dur_s = float(scene.get("duration_sec") or 3.5)
    t = float(t_sec) if t_sec is not None else (progress * dur_s)
    eyebrow = html.escape(scene["eyebrow_ar"])
    headline = html.escape(scene["headline_ar"])
    is_quran = bool(scene.get("is_quran_recitation"))
    raw_body_src = str(scene.get("spoken_caption_ar") or scene["body_ar"] or "")
    pre_phrases = scene.get("caption_phrases") if isinstance(scene.get("caption_phrases"), list) else []
    caption_phrases = [] if is_quran else (pre_phrases or split_arabic_caption_phrases(raw_body_src, dur_s, max_words=6))
    active_ph = _active_caption_at(caption_phrases, t) if len(caption_phrases) > 1 else None
    body = html.escape(active_ph["text"] if active_ph else scene["body_ar"])
    ph_badge = (
        f'<div style="margin-top:12px;display:inline-flex;gap:8px;align-items:center;">'
        + "".join(
            f'<span style="width:{22 if i == active_ph["index"] else 8}px;height:6px;border-radius:99px;'
            f'background:{accent if i == active_ph["index"] else "rgba(255,255,255,0.22)"};display:inline-block;"></span>'
            for i in range(min(8, active_ph["total"]))
        )
        + "</div>"
    ) if active_ph else ""
    # Clean Uthmani small high sukun/marks ONLY in non-Quran citation badge so Surah names like "سورة الرعد" join cleanly on all Linux fonts!
    raw_cit = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]", "", str(scene["citation_ar"] or "")).strip()
    citation = html.escape(raw_cit)
    cta = html.escape(str(scene.get("cta_ar") or ""))
    dir_attr = "rtl" if rtl else "ltr"

    # Smooth audio-synchronized fade-in / fade-out envelope
    ease_in = min(1.0, progress / 0.16) if progress < 0.16 else 1.0
    ease_out = min(1.0, (1.0 - progress) / 0.12) if progress > 0.88 else 1.0
    alpha = round(max(0.0, min(1.0, ease_in * ease_out)), 3)
    slide_y = round((1.0 - ease_in) * 28.0, 1)

    surface_bg = "#f8fafc" if mode == "whiteboard_animation" else bg
    custom_txt = str(scene.get("text_hex") or "#f8fafc")
    text_color = "#0f172a" if mode == "whiteboard_animation" else (custom_txt if re.match(r"^#[0-9a-fA-F]{6}$", custom_txt) else "#f8fafc")
    raw_hl_txt = str(scene.get("headline_text_hex") or "").strip()
    raw_cap_txt = str(scene.get("caption_text_hex") or "").strip()
    headline_color = raw_hl_txt if (mode != "whiteboard_animation" and re.match(r"^#[0-9a-fA-F]{6}$", raw_hl_txt)) else text_color
    caption_color = raw_cap_txt if (mode != "whiteboard_animation" and re.match(r"^#[0-9a-fA-F]{6}$", raw_cap_txt)) else text_color

    # Smooth full-text opacity glow for Arabic (honoring Yara's chosen headline_color — ZERO hardcoded #ffffff!)
    if is_quran or mode == "whiteboard_animation":
        kinetic_headline = headline
    else:
        words = [w for w in headline.split(" ") if w]
        reveal_n = max(1, int(math.ceil(len(words) * min(1.0, progress * 1.55 + 0.22)))) if words else 0
        kinetic_headline = " ".join(
            f'<span style="opacity:{1.0 if i < reveal_n else 0.34};color:{headline_color};">{w}</span>'
            for i, w in enumerate(words)
        )

    extra_block = ""
    if mode == "islamic_geometric_patterns":
        extra_block = _svg_islamic_pattern(accent, progress, t_sec=t)
    elif mode == "whiteboard_animation":
        extra_block = _svg_whiteboard_sketch(accent, progress, t_sec=t)
    elif mode == "infographics" and scene["metrics"]:
        bars = []
        for m in scene["metrics"][:4]:
            lbl = html.escape(str(m.get("label") or ""))
            val = float(m.get("value") or 0)
            max_v = max(1.0, float(m.get("max") or 100))
            unit = html.escape(str(m.get("unit") or ""))
            pct = round(min(100.0, (val / max_v) * 100.0 * min(1.0, progress * 1.6 + 0.1)), 1)
            bars.append(f"""
              <div style="margin:16px 0;">
                <div style="display:flex;justify-content:space-between;font-size:32px;font-weight:800;margin-bottom:8px;">
                  <span>{lbl}</span><span style="color:{accent};">{round(val * min(1.0, progress * 1.6 + 0.1), 1)}{unit}</span>
                </div>
                <div style="height:18px;border-radius:99px;background:rgba(255,255,255,0.10);overflow:hidden;">
                  <div style="height:100%;width:{pct}%;background:linear-gradient(90deg,{accent},#60a5fa);border-radius:99px;"></div>
                </div>
              </div>""")
        extra_block = f'<div style="width:100%;margin-top:26px;">{"".join(bars)}</div>'
    elif mode in ("timelines", "animated_diagrams"):
        items = scene["steps"] or scene["nodes"] or [{"title": headline, "detail": body}]
        rows = []
        for idx, it in enumerate(items[:4]):
            shown = progress >= (idx * 0.20)
            item_title = html.escape(str(it.get("title") if isinstance(it, dict) else it))
            item_detail = html.escape(str(it.get("detail") or "")) if isinstance(it, dict) else ""
            rows.append(f"""
              <div style="display:flex;align-items:center;gap:20px;padding:20px 24px;border-radius:24px;
                          background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);
                          opacity:{1.0 if shown else 0.18};transform:translateY({0 if shown else 18}px);">
                <div style="width:46px;height:46px;border-radius:14px;background:{accent};color:{_contrast_ink_for_hex(accent)};display:grid;place-items:center;font-weight:900;font-size:26px;flex-shrink:0;">{idx+1}</div>
                <div><div style="font-size:32px;font-weight:800;color:{headline_color};">{item_title}</div><div style="font-size:24px;color:{caption_color};opacity:0.86;">{item_detail}</div></div>
              </div>""")
        extra_block = f'<div style="display:flex;flex-direction:column;gap:16px;width:100%;margin-top:24px;">{"".join(rows)}</div>'

    is_landscape_sc = width > height
    is_dark_scene_ink = (mode == "whiteboard_animation") or (_hex_luminance(headline_color) < 110.0)
    sc_h_shadow = "0 4px 18px rgba(255,255,255,0.68)" if is_dark_scene_ink else "0 12px 36px rgba(0,0,0,0.95)"
    sc_b_shadow = "0 2px 14px rgba(255,255,255,0.62)" if is_dark_scene_ink else "0 6px 24px rgba(0,0,0,0.95)"
    pad_sc_card = "60px 110px 80px" if is_landscape_sc else "125px 62px 175px"
    pad_sc_free = "64px 120px 88px" if is_landscape_sc else "150px 64px 190px"
    pad_sc_bento = "60px 110px 84px" if is_landscape_sc else "130px 52px 185px"
    bg_img_layer = ""
    has_bg_img = bool(scene.get("bg_image_data_uri"))
    gstyle = str(scene.get("graphic_style") or scene.get("layout_style") or ("centered_card" if is_quran else ("editorial_luxury" if has_bg_img else "kinetic_spotlight"))).strip().lower()
    if has_bg_img:
        cam_transform = _compute_camera_css_transform(str(scene.get("camera_motion") or "push_in"), progress, t)
        bg_uri_esc = html.escape(scene["bg_image_data_uri"], quote=True)
        scrim_rgb = "252,248,240" if is_dark_scene_ink else "4,9,16"
        if gstyle == "split_cinematic":
            bg_img_layer = f"""
            <div style="position:absolute;top:0;left:0;right:0;height:58%;overflow:hidden;">
              <img src="{bg_uri_esc}" style="width:100%;height:100%;object-fit:cover;transform:{cam_transform};transform-origin:center center;filter:brightness({"1.02" if is_dark_scene_ink else "0.92"}) contrast(1.08) saturate(1.08);"/>
              <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({scrim_rgb},0.14) 0%,rgba({scrim_rgb},0.02) 55%,{bg} 100%);"></div>
            </div>"""
        else:
            # Vibrant full-bleed cinema image (top 55%+ completely unobstructed, luminance-aware readability gradient!)
            bg_img_layer = f"""
            <div style="position:absolute;inset:0;overflow:hidden;">
              <img src="{bg_uri_esc}" style="width:100%;height:100%;object-fit:cover;transform:{cam_transform};transform-origin:center center;filter:brightness({"1.02" if is_dark_scene_ink else "0.86"}) contrast(1.07) saturate(1.08);"/>
              <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({scrim_rgb},0.16) 0%,rgba({scrim_rgb},0.04) 44%,rgba({scrim_rgb},0.78) 78%,{bg}f2 100%);"></div>
            </div>"""

    card_op = float(scene.get("card_opacity", 0.64 if is_quran else 0.0))
    pos = str(scene.get("text_position") or ("bottom" if has_bg_img and not is_quran else "center")).strip().lower()
    raw_align = str(scene.get("text_align") or "").strip().lower()
    align_css = raw_align if raw_align in ("right", "center", "left") else ("right" if gstyle in ("editorial_luxury", "split_cinematic") and has_bg_img else "center")
    justify_free = "flex-start" if pos == "top" else ("flex-end" if pos == "bottom" else "center")
    align_items_free = "flex-end" if align_css == "right" else ("flex-start" if align_css == "left" else "center")
    h_size = int(scene.get("headline_size_px") or (52 if is_quran else 58))
    ambient_bg = _svg_islamic_pattern(accent, progress, t_sec=t) if bool(scene.get("show_ornament", False)) else ""
    glow_x = round(50.0 + 18.0 * math.sin(t * 0.95), 1)
    glow_shift = round(18.0 + 26.0 * (0.5 + 0.5 * math.cos(t * 1.15)), 1)
    _, font_link_tag, font_css_stack = resolve_modern_arabic_font(scene.get("font_family"), is_quran=is_quran)

    # Highlight keywords on non-Quran headlines using Yara's chosen layout style
    if not is_quran and mode != "whiteboard_animation":
        h_pop = "pill" if gstyle == "kinetic_spotlight" else ("underline" if gstyle == "split_cinematic" else "glow")
        if scene.get("highlight_keywords_ar") or gstyle in ("kinetic_spotlight", "split_cinematic"):
            kinetic_headline = _highlight_arabic_keywords(scene["headline_ar"], scene.get("highlight_keywords_ar"), accent, mode=h_pop)

    show_pbar = bool(scene.get("show_progress_bar", False))
    top_story_bar = (
        _modern_scene_progress_bar(int(scene.get("scene_index") or 0), int(scene.get("scenes_total") or 1), accent)
        if (show_pbar and not is_quran and int(scene.get("scenes_total") or 1) > 1)
        else ""
    )
    if not show_pbar:
        ph_badge = ""

    # Build distinct modern layout compositions (ZERO forced dark-box template!)
    if mode == "whiteboard_animation" or is_quran or gstyle == "centered_card" or card_op > 0.12:
        card_bg = "rgba(255,255,255,0.92)" if (mode == "whiteboard_animation" or is_dark_scene_ink) else f"rgba(7,18,26,{round(max(0.45, card_op), 2)})"
        card_border = f"1.6px solid {accent}55"
        card_shadow = "0 28px 72px rgba(0,0,0,0.55)"
        justify_css = "flex-start" if pos == "top" else ("flex-end" if pos == "bottom" else "center")
        stage_html = f"""
        <div style="position:relative;z-index:2;height:100%;padding:{pad_sc_card};display:flex;flex-direction:column;justify-content:{justify_css};align-items:center;gap:24px;opacity:{alpha};transform:translateY({slide_y}px);">
          {f'<div style="padding:10px 28px;border-radius:999px;background:rgba(7,20,26,0.62);border:1.5px solid {accent};color:{accent};font-size:28px;font-weight:700;">{eyebrow}</div>' if eyebrow else ''}
          <div style="width:100%;padding:44px 40px;border-radius:32px;background:{card_bg};border:{card_border};box-shadow:{card_shadow};text-align:{align_css};">
            <div style="font-size:{h_size}px;font-weight:700;line-height:1.62;margin-bottom:{18 if body else 6}px;color:{headline_color};text-shadow:{sc_h_shadow};">{kinetic_headline}</div>
            {f'<div style="width:96px;height:3px;border-radius:99px;background:{accent};margin:{"14px 0 18px auto" if align_css == "right" else "14px auto 18px"};opacity:0.85;"></div>' if body else ''}
            {f'<div style="font-size:{36 if active_ph else 31}px;line-height:1.68;color:{caption_color};font-weight:{700 if active_ph else 500};text-shadow:{sc_b_shadow};">{body}</div>{ph_badge}' if body else ''}
            {extra_block if mode != "islamic_geometric_patterns" else ""}
          </div>
          {f'<div style="font-size:27px;font-weight:700;color:{accent};background:rgba(7,20,26,0.78);padding:11px 28px;border-radius:999px;border:1.4px solid {accent}77;">{citation}</div>' if citation else ''}
          {f'<div style="margin-top:8px;font-size:24px;font-weight:700;color:{text_color};text-align:center;line-height:1.5;background:linear-gradient(90deg,{accent}44,{accent}22);padding:13px 28px;border-radius:999px;border:1.5px solid {accent};box-shadow:0 10px 28px rgba(0,0,0,0.4);">{cta}</div>' if cta else ''}
        </div>"""
    elif gstyle == "split_cinematic":
        stage_html = f"""
        <div style="position:relative;z-index:2;height:100%;padding:{pad_sc_free};display:flex;flex-direction:column;justify-content:{justify_free};align-items:{align_items_free};gap:22px;opacity:{alpha};transform:translateY({slide_y}px);text-align:{align_css};">
          {f'<div style="font-size:26px;font-weight:800;color:{accent};letter-spacing:0 !important;">{eyebrow}</div>' if eyebrow else ''}
          <div style="width:100%;border-right:8px solid {accent};padding-right:28px;">
            {f'<div style="font-size:{h_size + 4}px;font-weight:900;line-height:1.34;color:{headline_color};text-shadow:{sc_h_shadow};">{kinetic_headline}</div>' if headline else ''}
            {f'<div style="margin-top:{16 if headline else 0}px;font-size:{38 if active_ph else 34}px;line-height:1.62;color:{caption_color};font-weight:{700 if active_ph else 600};text-shadow:{sc_b_shadow};">{body}</div>{ph_badge}' if body else ''}
            {extra_block if mode != "islamic_geometric_patterns" else ""}
          </div>
          {f'<div style="font-size:26px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
          {f'<div style="align-self:center;margin-top:8px;font-size:26px;font-weight:800;color:{text_color};padding:12px 30px;border-radius:999px;background:rgba(4,9,16,0.68);border:1.5px solid {accent};">{cta}</div>' if cta else ''}
        </div>"""
    elif gstyle in ("modern_bento_glass", "dawn_glass"):
        stage_html = f"""
        <div style="position:relative;z-index:2;height:100%;padding:{pad_sc_bento};display:flex;flex-direction:column;justify-content:{justify_free};align-items:center;gap:18px;opacity:{alpha};transform:translateY({slide_y}px);">
          {f'<div style="align-self:flex-end;padding:8px 22px;border-radius:999px;background:rgba(6,14,22,0.55);backdrop-filter:blur(12px);border:1px solid {accent}88;color:{accent};font-size:24px;font-weight:700;">{eyebrow}</div>' if eyebrow else ''}
          <div style="width:100%;padding:30px 32px;border-radius:28px;background:{"rgba(252,248,240,0.78)" if is_dark_scene_ink else "rgba(8,14,22,0.52)"};backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,0.16);box-shadow:0 20px 50px rgba(0,0,0,0.45);text-align:{align_css};">
            {f'<div style="font-size:{h_size}px;font-weight:800;line-height:1.38;color:{headline_color};text-shadow:{sc_h_shadow};">{kinetic_headline}</div>' if headline else ''}
            {f'<div style="margin-top:{14 if headline else 0}px;font-size:{36 if active_ph else 32}px;line-height:1.62;color:{caption_color};font-weight:{700 if active_ph else 600};">{body}</div>{ph_badge}' if body else ''}
            {extra_block if mode != "islamic_geometric_patterns" else ""}
          </div>
          {f'<div style="font-size:25px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
          {f'<div style="font-size:25px;font-weight:800;color:{text_color};padding:11px 28px;border-radius:999px;background:{accent}33;border:1.5px solid {accent};">{cta}</div>' if cta else ''}
        </div>"""
    elif gstyle == "kinetic_spotlight":
        stage_html = f"""
        <div style="position:relative;z-index:2;height:100%;padding:{pad_sc_free};display:flex;flex-direction:column;justify-content:{justify_free};align-items:{align_items_free};gap:24px;opacity:{alpha};transform:translateY({slide_y}px);text-align:{align_css};">
          {f'<div style="font-size:28px;font-weight:800;color:{accent};text-shadow:{sc_b_shadow};">{eyebrow}</div>' if eyebrow else ''}
          <div style="width:100%;">
            {f'<div style="font-size:{h_size + 10}px;font-weight:900;line-height:1.32;color:{headline_color};text-shadow:{sc_h_shadow};">{kinetic_headline}</div>' if headline else ''}
            {f'<div style="margin-top:{22 if headline else 0}px;font-size:{42 if active_ph else 36}px;line-height:1.58;color:{caption_color};font-weight:800;text-shadow:{sc_b_shadow};">{body}</div>{ph_badge}' if body else ''}
            {extra_block if mode != "islamic_geometric_patterns" else ""}
          </div>
          {f'<div style="font-size:27px;font-weight:700;color:{accent};text-shadow:{sc_b_shadow};">{citation}</div>' if citation else ''}
          {f'<div style="margin-top:10px;font-size:27px;font-weight:800;color:{text_color};padding:12px 32px;border-radius:999px;background:rgba(4,9,16,0.68);border:1.5px solid {accent};">{cta}</div>' if cta else ''}
        </div>"""
    else:
        # editorial_luxury / editorial_minimal / free custom style: Clean, borderless full-bleed cinema typography honoring text_position & text_align!
        stage_html = f"""
        <div style="position:relative;z-index:2;height:100%;padding:{pad_sc_free};display:flex;flex-direction:column;justify-content:{justify_free};align-items:{align_items_free};gap:20px;opacity:{alpha};transform:translateY({slide_y}px);text-align:{align_css};">
          {f'<div style="font-size:27px;font-weight:800;color:{accent};text-shadow:{sc_b_shadow};">{eyebrow}</div>' if eyebrow else ''}
          <div style="width:100%;">
            {f'<div style="font-size:{h_size + 6}px;font-weight:900;line-height:1.34;color:{headline_color};text-shadow:{sc_h_shadow};">{kinetic_headline}</div>' if headline else ''}
            {f'<div style="margin-top:{18 if headline else 0}px;font-size:{40 if active_ph else 35}px;line-height:1.62;color:{caption_color};font-weight:{800 if active_ph else 600};text-shadow:{sc_b_shadow};">{body}</div>{ph_badge}' if body else ''}
            {extra_block if mode != "islamic_geometric_patterns" else ""}
          </div>
          {f'<div style="font-size:27px;font-weight:700;color:{accent};text-shadow:{sc_b_shadow};">{citation}</div>' if citation else ''}
          {f'<div style="align-self:center;margin-top:10px;font-size:27px;font-weight:800;color:{text_color};padding:12px 32px;border-radius:999px;background:rgba(4,9,16,0.62);backdrop-filter:blur(10px);border:1.5px solid {accent};">{cta}</div>' if cta else ''}
        </div>"""

    custom_scene_html = sanitize_agent_custom_markup(scene.get("custom_scene_html") or "", allow_style=True, require_closed_svg=False)
    custom_svg_art = sanitize_agent_custom_markup(scene.get("custom_svg_art") or "", allow_style=False, require_closed_svg=True)
    prog_str = str(round(progress, 4))
    prog_pct_str = str(round(progress * 100.0, 2))
    t_str = str(round(t, 3))

    # Full Agent-Authored Generative HTML/SVG/CSS Scene (AGT-05 Yara / AGT-15 Malek — ZERO fixed template!)
    # Matches episode orientation (1920x1080 landscape vs 1080x1920 vertical) so 16:9 Long-Form is NEVER squashed!
    if custom_scene_html and not is_quran:
        stage_w, stage_h = (1920, 1080) if is_landscape_sc else (1080, 1920)
        scale_x = round(float(width) / float(stage_w), 5)
        scale_y = round(float(height) / float(stage_h), 5)
        rendered_custom = _substitute_safe_bg_image_placeholder(
            custom_scene_html,
            scene.get("bg_image_data_uri") or "",
            accent,
            surface_bg,
        )
        rendered_custom = (
            rendered_custom
            .replace("{{HEADLINE}}", kinetic_headline)
            .replace("{{CAPTION}}", body)
            .replace("{{CTA}}", cta)
            .replace("{{CITATION}}", citation)
            .replace("{{PROGRESS}}", prog_str)
            .replace("{{PROGRESS_PCT}}", prog_pct_str)
            .replace("{{TIME_SEC}}", t_str)
        )
        cta_guard_html = (
            f'<div style="position:absolute;bottom:330px;left:50%;transform:translateX(-50%);z-index:10;font-size:32px;font-weight:800;color:{text_color};padding:14px 36px;border-radius:999px;background:rgba(4,9,16,0.76);backdrop-filter:blur(10px);border:2px solid {accent};white-space:nowrap;">{cta}</div>'
            if (cta and "{{CTA}}" not in custom_scene_html and cta not in rendered_custom)
            else ""
        )
        caption_guard_html = (
            f'<div style="position:absolute;bottom:435px;inset-inline:84px;z-index:10;text-align:center;font-size:44px;font-weight:700;line-height:1.55;color:{caption_color};text-shadow:0 6px 24px rgba(0,0,0,0.96);">{body}</div>'
            if (body and "{{CAPTION}}" not in custom_scene_html and body not in rendered_custom)
            else ""
        )
        return f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8"/>
{font_link_tag}
<style>
  :root {{ --p: {round(progress, 4)}; --t: {round(t, 3)}; --accent: {accent}; --bg: {surface_bg}; --text: {text_color}; }}
  * {{ box-sizing:border-box; margin:0; padding:0; letter-spacing:0 !important; }}
  .agent-stage-1080 > svg {{ width:100%; height:100%; display:block; }}
  body {{
    width:{width}px; height:{height}px; overflow:hidden; position:relative;
    background: {surface_bg};
    color:{text_color};
    font-family: {font_css_stack};
    font-feature-settings: "liga" 1, "calt" 1;
  }}
</style>
</head>
<body>
  <div class="agent-stage-1080" style="position:absolute;top:0;left:0;width:{stage_w}px;height:{stage_h}px;transform:scale({scale_x},{scale_y});transform-origin:top left;overflow:hidden;opacity:{alpha};">
    {rendered_custom}
    {caption_guard_html}
    {cta_guard_html}
  </div>
</body></html>"""

    # Agent-Authored Custom SVG Visual Layer OR Modern Editorial Fail-Safe (so motion_board is NEVER an empty flat slide!)
    if custom_svg_art and not is_quran:
        safe_svg_art = sanitize_svg_subtitle_safe_zone(custom_svg_art)
        animated_svg_art = (
            safe_svg_art
            .replace("{{PROGRESS}}", prog_str)
            .replace("{{PROGRESS_PCT}}", prog_pct_str)
            .replace("{{TIME_SEC}}", t_str)
        )
        ambient_bg = f'<div class="agent-svg-layer" style="position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden;opacity:{round(min(1.0, 0.78 + 0.22 * progress), 3)};">{animated_svg_art}</div>'
        # Let employee's custom SVG artwork own the central stage cleanly without a giant duplicate middle text box colliding on top!
        if not has_bg_img and body:
            stage_html = f"""
            <div style="position:relative;z-index:3;height:100%;padding:120px 64px 175px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:16px;opacity:{alpha};text-align:center;">
              <div style="width:100%;padding:22px 28px;border-radius:22px;background:rgba(5,12,20,0.68);backdrop-filter:blur(10px);border:1px solid {accent}55;">
                <div style="font-size:{36 if active_ph else 32}px;line-height:1.58;color:{caption_color};font-weight:700;text-shadow:0 4px 16px rgba(0,0,0,0.92);">{body}</div>{ph_badge}
              </div>
              {f'<div style="font-size:26px;font-weight:800;color:{text_color};padding:11px 28px;border-radius:999px;background:rgba(4,9,16,0.72);border:1.5px solid {accent};">{cta}</div>' if cta else ''}
            </div>"""
    elif (not has_bg_img) and (not ambient_bg) and mode != "whiteboard_animation" and not is_quran:
        ambient_bg = _modern_editorial_canvas_svg(accent, progress, t_sec=t)

    return f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8"/>
{font_link_tag}
<style>
  :root {{ --p: {round(progress, 4)}; --t: {round(t, 3)}; --accent: {accent}; --bg: {surface_bg}; --text: {text_color}; }}
  * {{ box-sizing:border-box; margin:0; padding:0; letter-spacing:0 !important; }}
  .agent-svg-layer > svg {{ width:100%; height:100%; display:block; }}
  body {{
    width:{width}px; height:{height}px; overflow:hidden; position:relative;
    background: radial-gradient(circle at {glow_x}% {glow_shift}%, {accent}44, {surface_bg} 64%);
    color:{text_color};
    font-family: {font_css_stack};
    font-feature-settings: "liga" 1, "calt" 1;
  }}
</style>
</head>
<body>
  {bg_img_layer}
  {ambient_bg}
  {top_story_bar}
  {stage_html}
  {f'<div style="position:absolute;bottom:68px;inset-inline:68px;height:5px;border-radius:99px;background:rgba(255,255,255,0.14);overflow:hidden;z-index:3;"><div style="height:100%;width:{round(progress * 100, 1)}%;background:linear-gradient(90deg,{accent},{accent}cc);"></div></div>' if show_pbar else ''}
</body></html>"""


def render_motion_board_mp4(
    spec: dict[str, Any],
    output_mp4: Path,
    audio_path: Path | None = None,
    contact_sheet_path: Path | None = None,
) -> dict[str, Any]:
    """
    Renders a validated declarative MotionBoardSpec into a playable H.264 MP4 on 100% CPU (0s GPU, $0.00)
    using Playwright Chromium (Apache-2.0) + FFmpeg.
    """
    t0 = time.perf_counter()
    clean = validate_motion_board_spec(spec)
    ffmpeg_bin = resolve_ffmpeg_binary()
    output_mp4 = Path(output_mp4)
    output_mp4.parent.mkdir(parents=True, exist_ok=True)

    width, height, fps = clean["width"], clean["height"], clean["fps"]
    # Fast-path True 24/30fps Sub-Pixel 3D Homography Cinema Camera for FLUX / still-image backdrop scenes
    # (eliminates 8fps Playwright frame-hold judder & 720p upscaling while preserving exact Arabic RTL overlays & safe zones!)
    if clean["scenes"] and all(is_scene_eligible_for_cinema_camera(sc) for sc in clean["scenes"]):
        try:
            return render_cinema_camera_scenes_to_mp4(
                clean,
                output_mp4,
                audio_path=audio_path,
                contact_sheet_path=contact_sheet_path,
                ffmpeg_bin=ffmpeg_bin,
                render_single_overlay_fn=render_transparent_arabic_overlay_png,
                render_batch_overlays_fn=render_timed_caption_overlays_batch,
                split_phrases_fn=split_arabic_caption_phrases,
            )
        except Exception as cinema_err:
            print(f"[WARN] Cinema sub-pixel camera fallback to Playwright DOM renderer: {cinema_err}")

    # Render at crisp 720x1280 internally for ultra-fast CPU speed on Playwright, then upscale cleanly to 1080x1920 via FFmpeg lanczos
    render_w = min(width, 720)
    render_h = int(round(render_w * (height / width)))

    from playwright.sync_api import sync_playwright  # type: ignore

    frames_rendered = 0
    sample_frames: list[Path] = []
    with tempfile.TemporaryDirectory(prefix="p2_motion_board_") as tmp:
        tmp_dir = Path(tmp)
        with sync_playwright() as p:
            exe = resolve_chromium_executable()
            launch_kwargs = {"headless": True, **({"executable_path": exe} if exe else {})}
            browser = p.chromium.launch(**launch_kwargs)
            page = browser.new_page(viewport={"width": render_w, "height": render_h}, device_scale_factor=1)
            frame_idx = 0
            for s_idx, scene in enumerate(clean["scenes"]):
                n_frames = max(6, int(round(scene["duration_sec"] * fps)))
                # Keyframe sampling: render every 3rd frame (8 unique keyframes/sec, smoothly held for 24fps) to keep CPU fast!
                step = max(1, fps // 8)
                last_png: bytes | None = None
                for f in range(n_frames):
                    if f % step == 0 or last_png is None:
                        prog = f / max(1, n_frames - 1)
                        t_sec = f / float(max(1, fps))
                        html_doc = _render_scene_html(scene, render_w, render_h, prog, rtl=clean["rtl"], t_sec=t_sec)
                        _set_html_and_wait_for_fonts(page, html_doc, wait_fonts=(f == 0))
                        # Scrub SVG SMIL (<animate>, <animateTransform>, <animateMotion>) & CSS @keyframes Web Animations
                        # to exact timestamp `t_sec` so agent-authored motion graphics animate smoothly frame-by-frame!
                        page.evaluate(
                            """(tSec) => {
                                for (const svg of document.querySelectorAll('svg')) {
                                    if (typeof svg.setCurrentTime === 'function') {
                                        try { svg.setCurrentTime(tSec); } catch {}
                                    }
                                }
                                if (typeof document.getAnimations === 'function') {
                                    for (const anim of document.getAnimations({ subtree: true })) {
                                        try {
                                            anim.pause();
                                            anim.currentTime = tSec * 1000;
                                        } catch {}
                                    }
                                }
                            }""",
                            float(t_sec),
                        )
                        last_png = page.screenshot(type="png")
                    out_png = tmp_dir / f"frame_{frame_idx:05d}.png"
                    out_png.write_bytes(last_png)
                    if f == n_frames // 2:
                        sample_frames.append(out_png)
                    frame_idx += 1
            frames_rendered = frame_idx
            browser.close()

        # Optional contact sheet for visual verification (aspect-aware: 640x360 for 16:9, 360x640 for 9:16!)
        if contact_sheet_path and sample_frames:
            from PIL import Image
            cs_w, cs_h = (640, 360) if width > height else (360, 640)
            imgs = [Image.open(sf).convert("RGB").resize((cs_w, cs_h)) for sf in sample_frames[:4]]
            sheet = Image.new("RGB", (cs_w * len(imgs), cs_h), (9, 9, 18))
            for idx_i, im in enumerate(imgs):
                sheet.paste(im, (idx_i * cs_w, 0))
            Path(contact_sheet_path).parent.mkdir(parents=True, exist_ok=True)
            sheet.save(str(contact_sheet_path), quality=92)

        # Encode H.264 MP4: use full system FFmpeg (GitHub Actions / Linux) when available,
        # otherwise use native OpenCV H.264 (avc1) encoder cleanly on macOS CPU!
        encoder_used = "ffmpeg_libx264_aac"
        if ffmpeg_bin:
            cmd = [
                ffmpeg_bin, "-y",
                "-framerate", str(fps),
                "-i", str(tmp_dir / "frame_%05d.png"),
            ]
            if audio_path and Path(audio_path).exists():
                cmd += ["-i", str(audio_path), "-c:a", "aac", "-b:a", "128k", "-shortest"]
            else:
                cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100", "-c:a", "aac", "-shortest"]
            cmd += [
                "-vf", f"scale={width}:{height}:flags=lanczos,format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
                "-threads", "1", "-flags:v", "+bitexact", "-bitexact",
                "-movflags", "+faststart",
                str(output_mp4),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            if proc.returncode != 0:
                raise RuntimeError(f"FFMPEG_ENCODE_FAILED: {proc.stderr[-400:]}")
        else:
            import cv2  # type: ignore
            encoder_used = "opencv_avc1_h264"
            writer = cv2.VideoWriter(str(output_mp4), cv2.VideoWriter_fourcc(*"avc1"), float(fps), (width, height))
            if not writer.isOpened():
                writer = cv2.VideoWriter(str(output_mp4), cv2.VideoWriter_fourcc(*"mp4v"), float(fps), (width, height))
                encoder_used = "opencv_mp4v"
            for f_i in range(frames_rendered):
                bgr = cv2.imread(str(tmp_dir / f"frame_{f_i:05d}.png"))
                if bgr is not None:
                    if bgr.shape[1] != width or bgr.shape[0] != height:
                        bgr = cv2.resize(bgr, (width, height), interpolation=cv2.INTER_CUBIC)
                    writer.write(bgr)
            writer.release()

    elapsed = round(time.perf_counter() - t0, 2)
    return {
        "ok": True,
        "engine": "engine_c_motion_board",
        "camera_renderer": "playwright_dom",
        "encoder_used": encoder_used,
        "output_mp4": str(output_mp4),
        "audio_track_file": str(audio_path) if (audio_path and Path(audio_path).exists()) else None,
        "file_bytes": output_mp4.stat().st_size,
        "width": width,
        "height": height,
        "fps": fps,
        "frames_rendered": frames_rendered,
        "scenes_count": len(clean["scenes"]),
        "render_time_sec": elapsed,
        "gpu_seconds_used": 0.0,
        "cost_usd": 0.0,
        "contact_sheet": str(contact_sheet_path) if contact_sheet_path else None,
    }


def _highlight_arabic_keywords(
    raw_text: str,
    keywords: list[str] | tuple[str, ...] | str | None,
    accent_hex: str,
    *,
    mode: str = "glow",
) -> str:
    """Highlights 1-2 focal Arabic words safely (whole-word only, zero cursive breakage, HTML-escaped)."""
    text = str(raw_text or "").strip()
    if not text:
        return ""
    kw_list: list[str] = []
    if isinstance(keywords, str):
        kw_list = [k.strip() for k in re.split(r"[,،|]+", keywords) if len(k.strip()) >= 3]
    elif isinstance(keywords, (list, tuple)):
        kw_list = [str(k).strip() for k in keywords if len(str(k).strip()) >= 3]

    # Auto-pick 1 high-impact emotional/curiosity word if employees didn't supply explicit keywords
    if not kw_list:
        stop_words = {
            "في", "من", "على", "إلى", "الى", "عن", "مع", "هل", "ليه", "عشان", "اللي", "هذا", "هذه",
            "كل", "ما", "لا", "أن", "إن", "ان", "لو", "بس", "او", "أو", "كان", "حتى", "قبل", "بعد",
            "الذي", "التي", "لما", "ايه", "إيه", "ده", "دي", "كده", "جداً", "جدا", "دايماً", "دايما",
        }
        tokens = [w.strip(".,!؟،:«»\"'()ـ ") for w in text.split()]
        candidates = [w for w in tokens if len(w) >= 4 and w not in stop_words and not re.search(r"[\u064B-\u065F]", w)]
        if candidates:
            # Pick the most expressive/longest focal word from the middle/end of the hook
            best = max(candidates[-4:], key=len)
            kw_list = [best]

    escaped = html.escape(text)
    applied = 0
    for kw in kw_list[:2]:
        kw_esc = html.escape(kw)
        if not kw_esc or kw_esc not in escaped:
            continue
        if mode == "pill":
            pill_ink = _contrast_ink_for_hex(accent_hex)
            span = (
                f'<span style="color:{pill_ink};background:{accent_hex};padding:2px 22px 6px;margin:0 8px;'
                f'border-radius:16px;text-shadow:none;box-shadow:0 8px 28px rgba(0,0,0,0.45);display:inline-block;">{kw_esc}</span>'
            )
        elif mode == "underline":
            span = (
                f'<span style="color:{accent_hex};border-bottom:5px solid {accent_hex};'
                f'padding-bottom:4px;text-shadow:0 6px 26px rgba(0,0,0,0.92);">{kw_esc}</span>'
            )
        else:
            span = (
                f'<span style="color:{accent_hex};text-shadow:0 0 28px {accent_hex}66,0 6px 24px rgba(0,0,0,0.95);">{kw_esc}</span>'
            )
        escaped = escaped.replace(kw_esc, span, 1)
        applied += 1
    return escaped


def _modern_scene_progress_bar(scene_index: int, scenes_total: int, accent_hex: str) -> str:
    """Renders a sleek modern Shorts story progress bar (proven retention cue, Safe-Zone top)."""
    total = max(1, min(8, int(scenes_total or 1)))
    idx = max(0, min(total - 1, int(scene_index or 0)))
    bars = []
    for i in range(total):
        bg = accent_hex if i <= idx else "rgba(255,255,255,0.22)"
        glow = f"box-shadow:0 0 12px {accent_hex}88;" if i == idx else ""
        bars.append(f'<div style="flex:1;height:5px;border-radius:99px;background:{bg};{glow}"></div>')
    return (
        f'<div style="position:absolute;top:152px;left:64px;right:116px;z-index:5;'
        f'display:flex;gap:10px;direction:ltr;">{"".join(bars)}</div>'
    )


def render_transparent_arabic_overlay_png(
    scene: dict[str, Any],
    output_png: Path,
    *,
    width: int = 1080,
    height: int = 1920,
    rtl: bool = True,
) -> Path:
    """Renders a 2026 Modern Graphic transparent HarfBuzz Arabic RTL typography PNG via Playwright
    for compositing over licensed stock video clips, with strict YouTube Shorts Safe Zones.

    Supports 4+ modern graphic systems chosen freely by AGT-05 Yara & AGT-15 Malek:
      - `editorial_luxury` / `editorial_minimal`: Full-bleed cinema video with high-contrast editorial typography & keyword glow
      - `modern_bento_glass` / `dawn_glass`: Frosted bento glassmorphic lower-third stage keeping top 60% visual open
      - `kinetic_spotlight`: Viral Shorts thumb-stopper layout with oversized keyword highlight pill & story progress bar
      - `split_cinematic`: Modern split-tone cinema framing with rich editorial lower stage & accent hairline
      - `centered_card`: Upgraded luxury glass centerpiece for Quran / high-emphasis quotes
    """
    from playwright.sync_api import sync_playwright

    accent = str(scene.get("accent_hex") or "#E6C27A")
    if not re.match(r"^#[0-9a-fA-F]{6}$", accent):
        accent = "#E6C27A"
    raw_txt = str(scene.get("text_hex") or "#F8FAFC")
    ov_txt = raw_txt if re.match(r"^#[0-9a-fA-F]{6}$", raw_txt) else "#F8FAFC"
    raw_ov_hl = str(scene.get("headline_text_hex") or "").strip()
    raw_ov_cap = str(scene.get("caption_text_hex") or "").strip()
    ov_hl = raw_ov_hl if re.match(r"^#[0-9a-fA-F]{6}$", raw_ov_hl) else ov_txt
    ov_cap = raw_ov_cap if re.match(r"^#[0-9a-fA-F]{6}$", raw_ov_cap) else ov_txt
    layout_style = str(scene.get("graphic_style") or scene.get("layout_style") or "editorial_luxury").strip().lower()
    eyebrow = html.escape(str(scene.get("eyebrow_ar") or "").strip()[:90])
    raw_headline = str(scene.get("headline_ar") or "").strip()[:260]
    body = html.escape(str(scene.get("body_ar") or "").strip()[:360])
    raw_cit = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]", "", str(scene.get("citation_ar") or "")).strip()[:140]
    citation = html.escape(raw_cit)
    cta = html.escape(str(scene.get("cta_ar") or "").strip()[:120])
    dir_attr = "rtl" if rtl else "ltr"
    is_quran = bool(scene.get("is_quran_recitation"))
    is_opening_hook = bool(scene.get("is_opening_hook")) or int(scene.get("scene_index") or 0) == 0
    keywords = scene.get("highlight_keywords_ar")
    custom_size = scene.get("headline_size_px")
    scene_index = int(scene.get("scene_index") or 0)
    scenes_total = int(scene.get("scenes_total") or 3)

    # Highlight keywords only on non-Quran headlines (NEVER alter/fragment Uthmani Quran script!)
    explicit_pop = str(scene.get("highlight_mode") or "").strip().lower()
    if explicit_pop in ("glow", "pill", "underline", "none"):
        pop_mode = explicit_pop
    else:
        pop_mode = "pill" if layout_style == "kinetic_spotlight" else ("underline" if layout_style == "split_cinematic" else "glow")
    headline_html = html.escape(raw_headline) if (is_quran or pop_mode == "none") else _highlight_arabic_keywords(raw_headline, keywords, accent, mode=pop_mode)
    show_bar = bool(scene.get("show_progress_bar", False))
    progress_html = _modern_scene_progress_bar(scene_index, scenes_total, accent) if (show_bar and scenes_total >= 2) else ""
    is_landscape_ov = width > height
    ov_pad = "64px 120px 88px 120px" if is_landscape_ov else "150px 112px 315px 84px"
    raw_ov_pos = str(scene.get("text_position") or "").strip().lower()
    raw_ov_align = str(scene.get("text_align") or "").strip().lower()
    ov_justify_override = "flex-start" if raw_ov_pos == "top" else ("center" if raw_ov_pos == "center" else ("flex-end" if raw_ov_pos == "bottom" else ""))
    ov_align_override = raw_ov_align if raw_ov_align in ("right", "center", "left") else ""
    ov_dark_ink = _hex_luminance(ov_hl) < 110.0
    ov_scrim_rgb = "252,248,240" if ov_dark_ink else "4,9,15"
    ov_h_shadow = "0 4px 20px rgba(255,255,255,0.72)" if ov_dark_ink else "0 8px 36px rgba(0,0,0,0.94),0 2px 10px rgba(0,0,0,0.96)"
    ov_b_shadow = "0 3px 16px rgba(255,255,255,0.68)" if ov_dark_ink else "0 4px 22px rgba(0,0,0,0.95)"
    ov_cta_ink = _contrast_ink_for_hex(accent)

    # Micro architectural grain & subtle radial ambient depth (modern agency polish, zero visual noise)
    ambient_glow = (
        f'<div style="position:absolute;top:-120px;left:50%;transform:translateX(-50%);width:960px;height:520px;'
        f'background:radial-gradient(ellipse at center,{accent}26 0%,rgba(0,0,0,0) 70%);pointer-events:none;"></div>'
    )

    # Orientation-aware Safe Zones: Shorts 9:16 clears title/channel/buttons; Long-Form 16:9 uses clean widescreen margins!
    if layout_style in ("editorial_luxury", "editorial_minimal"):
        h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else (72 if is_opening_hook and not is_quran else (64 if is_quran else 66))
        j_css = ov_justify_override or "space-between"
        a_css = ov_align_override or "center"
        ai_css = "flex-end" if a_css == "right" else ("flex-start" if a_css == "left" else "center")
        body_html = f"""
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({ov_scrim_rgb},0.62) 0%,rgba({ov_scrim_rgb},0.08) 30%,rgba({ov_scrim_rgb},0.22) 56%,rgba({ov_scrim_rgb},0.92) 100%);"></div>
        {ambient_glow}
        {progress_html}
        <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{j_css};align-items:{ai_css};padding:{ov_pad};text-align:{a_css};">
          {f'<div style="padding:10px 28px;border-radius:999px;background:rgba(6,14,22,0.52);border:1.5px solid {accent}88;backdrop-filter:blur(12px);font-size:30px;font-weight:700;color:{accent};">{eyebrow}</div>' if eyebrow else '<div></div>'}
          <div style="width:100%;display:flex;flex-direction:column;align-items:{ai_css};gap:24px;">
            {f'<div style="font-size:{h_px}px;font-weight:700;line-height:1.46;color:{ov_hl};text-shadow:{ov_h_shadow};">{headline_html}</div>' if raw_headline else ''}
            {f'<div style="font-size:38px;font-weight:600;line-height:1.62;color:{ov_cap};text-shadow:{ov_b_shadow};">{body}</div>' if body else ''}
            {f'<div style="padding:8px 26px;border-radius:999px;background:rgba(6,14,22,0.62);border:1px solid {accent}66;font-size:30px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
            {f'<div style="margin-top:8px;font-size:30px;font-weight:700;color:{ov_txt};background:rgba(6,14,22,0.74);border:2px solid {accent};border-radius:999px;padding:14px 34px;box-shadow:0 12px 32px rgba(0,0,0,0.6);">{cta}</div>' if cta else ''}
          </div>
        </div>"""
    elif layout_style == "kinetic_spotlight":
        h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else (76 if is_opening_hook and not is_quran else 66)
        j_css = ov_justify_override or "center"
        a_css = ov_align_override or "center"
        ai_css = "flex-end" if a_css == "right" else ("flex-start" if a_css == "left" else "center")
        body_html = f"""
        <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,rgba({ov_scrim_rgb},0.22) 0%,rgba({ov_scrim_rgb},0.88) 88%);"></div>
        {ambient_glow}
        {progress_html}
        <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{j_css};align-items:{ai_css};padding:{ov_pad};text-align:{a_css};gap:28px;">
          {f'<div style="font-size:30px;font-weight:700;color:{accent};padding:10px 28px;border-radius:999px;background:rgba(6,14,22,0.64);border:1.5px solid {accent}77;">{eyebrow}</div>' if eyebrow else ''}
          {f'<div style="width:100%;font-size:{h_px}px;font-weight:700;line-height:1.48;color:{ov_hl};text-shadow:{ov_h_shadow};">{headline_html}</div>' if raw_headline else ''}
          {f'<div style="max-width:92%;padding:22px 30px;border-radius:24px;background:{"rgba(252,248,240,0.82)" if ov_dark_ink else "rgba(6,14,22,0.66)"};border:1px solid rgba(255,255,255,0.14);backdrop-filter:blur(14px);font-size:36px;font-weight:600;line-height:1.62;color:{ov_cap};">{body}</div>' if body else ''}
          {f'<div style="font-size:30px;font-weight:700;color:{accent};text-shadow:{ov_b_shadow};">{citation}</div>' if citation else ''}
          {f'<div style="font-size:30px;font-weight:700;color:{ov_cta_ink};background:{accent};border-radius:999px;padding:15px 38px;box-shadow:0 14px 36px {accent}55;">{cta}</div>' if cta else ''}
        </div>"""
    elif layout_style == "split_cinematic":
        h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else 62
        j_css = ov_justify_override or "flex-end"
        a_css = ov_align_override or "right"
        ai_css = "flex-end" if a_css == "right" else ("flex-start" if a_css == "left" else "center")
        body_html = f"""
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({ov_scrim_rgb},0.42) 0%,rgba({ov_scrim_rgb},0.0) 34%,rgba({ov_scrim_rgb},0.45) 54%,rgba({ov_scrim_rgb},0.96) 72%,rgba({ov_scrim_rgb},0.99) 100%);"></div>
        {progress_html}
        <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{j_css};align-items:{ai_css};padding:{ov_pad};text-align:{a_css};gap:20px;">
          {f'<div style="display:inline-flex;align-items:center;gap:12px;font-size:28px;font-weight:700;color:{accent};"><span style="width:36px;height:4px;border-radius:99px;background:{accent};display:inline-block;"></span>{eyebrow}</div>' if eyebrow else ''}
          {f'<div style="width:100%;font-size:{h_px}px;font-weight:700;line-height:1.5;color:{ov_hl};text-shadow:{ov_h_shadow};">{headline_html}</div>' if raw_headline else ''}
          {f'<div style="width:100%;font-size:35px;font-weight:600;line-height:1.62;color:{ov_cap};">{body}</div>' if body else ''}
          {f'<div style="font-size:29px;font-weight:700;color:{accent};margin-top:4px;">{citation}</div>' if citation else ''}
          {f'<div style="align-self:center;margin-top:10px;font-size:30px;font-weight:700;color:{ov_txt};background:rgba(255,255,255,0.08);border:2px solid {accent};border-radius:999px;padding:14px 36px;">{cta}</div>' if cta else ''}
        </div>"""
    elif layout_style in ("modern_bento_glass", "dawn_glass"):
        h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else (60 if is_quran else 58)
        j_css = ov_justify_override or "flex-end"
        a_css = ov_align_override or "right"
        body_html = f"""
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({ov_scrim_rgb},0.36) 0%,rgba({ov_scrim_rgb},0.0) 40%,rgba({ov_scrim_rgb},0.80) 100%);"></div>
        {ambient_glow}
        {progress_html}
        <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{j_css};align-items:center;padding:{ov_pad};text-align:{a_css};gap:22px;">
          <div style="width:100%;padding:40px 42px;border-radius:34px;background:{"rgba(252,248,240,0.82)" if ov_dark_ink else "rgba(7,16,26,0.68)"};backdrop-filter:blur(22px);border:1.5px solid rgba(255,255,255,0.16);border-right:6px solid {accent};box-shadow:0 26px 70px rgba(0,0,0,0.6),inset 0 1px 0 rgba(255,255,255,0.22);">
            {f'<div style="font-size:29px;font-weight:700;color:{accent};margin-bottom:14px;">{eyebrow}</div>' if eyebrow else ''}
            {f'<div style="font-size:{h_px}px;font-weight:700;line-height:1.52;color:{ov_hl};text-shadow:{ov_h_shadow};">{headline_html}</div>' if raw_headline else ''}
            {f'<div style="margin-top:16px;font-size:35px;font-weight:600;line-height:1.6;color:{ov_cap};">{body}</div>' if body else ''}
            {f'<div style="margin-top:18px;font-size:29px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
          </div>
          {f'<div style="font-size:30px;font-weight:700;color:{ov_txt};background:linear-gradient(90deg,{accent}44,rgba(16,185,129,0.34));border:2px solid {accent};border-radius:999px;padding:14px 36px;text-align:center;">{cta}</div>' if cta else ''}
        </div>"""
    else:
        h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else (64 if is_quran else 60)
        j_css = ov_justify_override or "center"
        a_css = ov_align_override or "center"
        body_html = f"""
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba({ov_scrim_rgb},0.52) 0%,rgba({ov_scrim_rgb},0.22) 38%,rgba({ov_scrim_rgb},0.74) 78%,rgba({ov_scrim_rgb},0.92) 100%);"></div>
        {ambient_glow}
        {progress_html}
        <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{j_css};align-items:center;padding:{ov_pad};text-align:{a_css};gap:26px;">
          <div style="width:100%;padding:48px 46px;border-radius:38px;background:{"rgba(252,248,240,0.82)" if ov_dark_ink else "rgba(7,18,28,0.64)"};backdrop-filter:blur(22px);border:1.8px solid {accent}77;box-shadow:0 28px 74px rgba(0,0,0,0.58),inset 0 1px 0 rgba(255,255,255,0.2);">
            {f'<div style="font-size:32px;font-weight:700;color:{accent};margin-bottom:18px;">{eyebrow}</div>' if eyebrow else ''}
            {f'<div style="font-size:{h_px}px;font-weight:700;line-height:1.56;color:{ov_hl};text-shadow:{ov_h_shadow};">{headline_html}</div>' if raw_headline else ''}
            {f'<div style="font-size:38px;font-weight:600;line-height:1.64;color:{ov_cap};text-shadow:{ov_b_shadow};">{body}</div>' if body else ''}
            {f'<div style="margin-top:22px;font-size:30px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
          </div>
          {f'<div style="font-size:31px;font-weight:700;color:{ov_txt};background:linear-gradient(90deg,{accent}44,rgba(16,185,129,0.34));border:2px solid {accent};border-radius:999px;padding:15px 36px;box-shadow:0 14px 36px rgba(0,0,0,0.52);">{cta}</div>' if cta else ''}
        </div>"""

    _, ov_font_link, ov_font_stack = resolve_modern_arabic_font(scene.get("font_family"), is_quran=is_quran)
    ov_svg_raw = "" if is_quran else sanitize_agent_custom_markup(scene.get("custom_svg_art") or "", allow_style=False, require_closed_svg=True)
    ov_svg_layer = (
        f'<div class="agent-svg-layer" style="position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;">'
        f'{ov_svg_raw.replace("{{PROGRESS}}", "0.6").replace("{{PROGRESS_PCT}}", "60.0").replace("{{TIME_SEC}}", "1.2")}'
        f'</div>'
    ) if ov_svg_raw else ""
    html_doc = f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8" />
{ov_font_link}
<style>
  :root {{ --accent: {accent}; --bg: transparent; --text: {ov_txt}; --p: 0.6; --t: 1.2; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; letter-spacing: 0 !important; }}
  .agent-svg-layer > svg {{ width: 100%; height: 100%; display: block; }}
  html, body {{
    width: {width}px; height: {height}px; overflow: hidden;
    background: transparent !important;
    font-family: {ov_font_stack};
    font-feature-settings: "liga" 1, "calt" 1;
    color: {ov_txt};
  }}
</style>
</head>
<body>
  {ov_svg_layer}
  {body_html}
</body>
</html>"""

    output_png.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        launch_kwargs = {"headless": True, **({"executable_path": exe} if exe else {})}
        browser = p.chromium.launch(**launch_kwargs)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        _set_html_and_wait_for_fonts(page, html_doc, wait_fonts=True)
        page.screenshot(path=str(output_png), type="png", omit_background=True)
        browser.close()
    return output_png


def _build_overlay_html_for_scene(
    scene: dict[str, Any],
    *,
    width: int = 1080,
    height: int = 1920,
    rtl: bool = True,
    progress: float = 0.5,
    t_sec: float = 1.0,
) -> str:
    accent = str(scene.get("accent_hex") or "#E6C27A")
    if not re.match(r"^#[0-9a-fA-F]{6}$", accent):
        accent = "#E6C27A"
    raw_b_txt = str(scene.get("text_hex") or "#F8FAFC")
    b_txt = raw_b_txt if re.match(r"^#[0-9a-fA-F]{6}$", raw_b_txt) else "#F8FAFC"
    raw_b_hl = str(scene.get("headline_text_hex") or "").strip()
    raw_b_cap = str(scene.get("caption_text_hex") or "").strip()
    b_hl = raw_b_hl if re.match(r"^#[0-9a-fA-F]{6}$", raw_b_hl) else b_txt
    b_cap = raw_b_cap if re.match(r"^#[0-9a-fA-F]{6}$", raw_b_cap) else b_txt
    layout_style = str(scene.get("graphic_style") or scene.get("layout_style") or "editorial_luxury").strip().lower()
    eyebrow = html.escape(str(scene.get("eyebrow_ar") or "").strip()[:90])
    raw_headline = str(scene.get("headline_ar") or "").strip()[:260]
    body = html.escape(str(scene.get("body_ar") or "").strip()[:360])
    raw_cit = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]", "", str(scene.get("citation_ar") or "")).strip()[:140]
    citation = html.escape(raw_cit)
    cta = html.escape(str(scene.get("cta_ar") or "").strip()[:120])
    dir_attr = "rtl" if rtl else "ltr"
    is_quran = bool(scene.get("is_quran_recitation"))
    is_opening_hook = bool(scene.get("is_opening_hook")) or int(scene.get("scene_index") or 0) == 0
    keywords = scene.get("highlight_keywords_ar")
    custom_size = scene.get("headline_size_px")
    scene_index = int(scene.get("scene_index") or 0)
    scenes_total = int(scene.get("scenes_total") or 3)
    show_bar = bool(scene.get("show_progress_bar", False))
    pop_mode = "pill" if layout_style == "kinetic_spotlight" else ("underline" if layout_style == "split_cinematic" else "glow")
    headline_html = (html.escape(raw_headline) if is_quran else _highlight_arabic_keywords(raw_headline, keywords, accent, mode=pop_mode)) if raw_headline else ""
    progress_html = _modern_scene_progress_bar(scene_index, scenes_total, accent) if (show_bar and scenes_total >= 2) else ""
    phrase_pill = str(scene.get("_phrase_pill_html") or "") if show_bar else ""
    _, b_font_link, b_font_stack = resolve_modern_arabic_font(scene.get("font_family"), is_quran=is_quran)
    ov_svg_raw = "" if is_quran else sanitize_agent_custom_markup(scene.get("custom_svg_art") or "", allow_style=False, require_closed_svg=True)
    custom_scene_html = "" if is_quran else sanitize_agent_custom_markup(scene.get("custom_scene_html") or "", allow_style=True, require_closed_svg=False)
    p_clamped = round(max(0.0, min(1.0, float(progress))), 4)
    p_pct = round(p_clamped * 100.0, 2)
    t_val = round(max(0.0, float(t_sec)), 3)
    if custom_scene_html:
        rendered_ov_custom = (
            custom_scene_html
            .replace("{{BG_IMAGE}}", "")
            .replace("{{HEADLINE}}", headline_html)
            .replace("{{CAPTION}}", body)
            .replace("{{CTA}}", cta)
            .replace("{{CITATION}}", citation)
            .replace("{{PROGRESS}}", str(p_clamped))
            .replace("{{PROGRESS_PCT}}", str(p_pct))
            .replace("{{TIME_SEC}}", str(t_val))
        )
        return f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8" />
{b_font_link}
<style>
  :root {{ --accent: {accent}; --bg: transparent; --text: {b_txt}; --p: {p_clamped}; --t: {t_val}; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; letter-spacing: 0 !important; }}
  html, body {{ width: {width}px; height: {height}px; overflow: hidden; background: transparent !important;
    font-family: {b_font_stack}; font-feature-settings: "liga" 1, "calt" 1; color: {b_txt}; }}
</style></head>
<body>{rendered_ov_custom}</body></html>"""

    ov_svg_layer = (
        f'<div class="agent-svg-layer" style="position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;">'
        f'{ov_svg_raw.replace("{{PROGRESS}}", str(p_clamped)).replace("{{PROGRESS_PCT}}", str(p_pct)).replace("{{TIME_SEC}}", str(t_val))}'
        f'</div>'
    ) if ov_svg_raw else ""

    raw_pos = str(scene.get("text_position") or "").strip().lower()
    pos = raw_pos if raw_pos in ("top", "center", "bottom") else ("center" if layout_style in ("kinetic_spotlight", "centered_card") else "bottom")
    raw_align = str(scene.get("text_align") or "").strip().lower()
    align = raw_align if raw_align in ("right", "center", "left") else ("right" if layout_style in ("split_cinematic", "modern_bento_glass", "editorial_luxury") else "center")
    justify_css = "flex-start" if pos == "top" else ("center" if pos == "center" else "flex-end")
    align_items_css = "flex-end" if align == "right" else ("flex-start" if align == "left" else "center")
    is_landscape_b = width > height
    b_pad = "64px 120px 88px 120px" if is_landscape_b else "155px 112px 320px 84px"
    b_dark_ink = _hex_luminance(b_cap) < 110.0
    b_scrim_rgb = "252,248,240" if b_dark_ink else "4,9,15"
    b_shadow = "0 4px 18px rgba(255,255,255,0.72)" if b_dark_ink else "0 6px 26px rgba(0,0,0,0.98),0 2px 8px rgba(0,0,0,0.95)"
    b_hl_shadow = "0 5px 22px rgba(255,255,255,0.72)" if (_hex_luminance(b_hl) < 110.0) else "0 8px 34px rgba(0,0,0,0.96)"
    scrim_css = (
        f"linear-gradient(180deg,rgba({b_scrim_rgb},0.82) 0%,rgba({b_scrim_rgb},0.34) 36%,rgba({b_scrim_rgb},0.0) 68%,rgba({b_scrim_rgb},0.18) 100%)"
        if pos == "top" else (
            f"radial-gradient(circle at 50% 48%,rgba({b_scrim_rgb},0.44) 0%,rgba({b_scrim_rgb},0.14) 64%,rgba({b_scrim_rgb},0.42) 100%)"
            if pos == "center" else
            f"linear-gradient(180deg,rgba({b_scrim_rgb},0.16) 0%,rgba({b_scrim_rgb},0.0) 44%,rgba({b_scrim_rgb},0.46) 72%,rgba({b_scrim_rgb},0.88) 100%)"
        )
    )
    h_px = int(custom_size) if isinstance(custom_size, (int, float)) and 42 <= custom_size <= 96 else (68 if is_opening_hook and not is_quran else 58)
    card_op = scene.get("card_opacity")
    use_glass_box = is_quran or layout_style in ("modern_bento_glass", "dawn_glass", "centered_card") or (isinstance(card_op, (int, float)) and float(card_op) > 0.12)
    border_rule = f"border-right:7px solid {accent};padding-right:24px;" if layout_style == "split_cinematic" and align == "right" else ""
    box_bg_rgb = "252,248,240" if b_dark_ink else "6,14,22"
    body_block = (
        f'<div style="max-width:94%;padding:20px 30px;border-radius:26px;background:rgba({box_bg_rgb},{round(float(card_op) if isinstance(card_op,(int,float)) else (0.80 if b_dark_ink else 0.62), 2)});backdrop-filter:blur(14px);border:1.5px solid {accent}55;font-size:40px;font-weight:700;line-height:1.56;color:{b_cap};text-shadow:{b_shadow};">{body}</div>{phrase_pill}'
        if (body and use_glass_box) else (
            f'<div style="max-width:96%;{border_rule}font-size:44px;font-weight:800;line-height:1.52;color:{b_cap};text-shadow:{b_shadow};">{body}</div>{phrase_pill}'
            if body else ""
        )
    )
    return f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8" />
{b_font_link}
<style>
  :root {{ --accent: {accent}; --bg: transparent; --text: {b_txt}; --p: {p_clamped}; --t: {t_val}; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; letter-spacing: 0 !important; }}
  .agent-svg-layer > svg {{ width: 100%; height: 100%; display: block; }}
  html, body {{ width: {width}px; height: {height}px; overflow: hidden; background: transparent !important;
    font-family: {b_font_stack};
    font-feature-settings: "liga" 1, "calt" 1; color: {b_txt}; }}
</style></head>
<body>
  <div style="position:absolute;inset:0;background:{scrim_css};"></div>
  {ov_svg_layer}
  {progress_html}
  <div style="position:relative;z-index:3;width:100%;height:100%;display:flex;flex-direction:column;justify-content:{justify_css};align-items:{align_items_css};padding:{b_pad};text-align:{align};gap:20px;">
    {f'<div style="padding:10px 28px;border-radius:999px;background:rgba(6,14,22,0.56);border:1.5px solid {accent}88;font-size:30px;font-weight:700;color:{accent};">{eyebrow}</div>' if eyebrow else ''}
    {f'<div style="width:100%;font-size:{h_px}px;font-weight:900;line-height:1.42;color:{b_hl};text-shadow:{b_hl_shadow};">{headline_html}</div>' if headline_html else ''}
    {body_block}
    {f'<div style="padding:8px 26px;border-radius:999px;background:rgba(6,14,22,0.68);border:1px solid {accent}66;font-size:30px;font-weight:700;color:{accent};">{citation}</div>' if citation else ''}
    {f'<div style="margin-top:6px;font-size:30px;font-weight:700;color:{b_txt};background:rgba(6,14,22,0.76);border:2px solid {accent};border-radius:999px;padding:13px 32px;">{cta}</div>' if cta else ''}
  </div>
</body></html>"""


def render_timed_caption_overlays_batch(
    scene: dict[str, Any],
    phrases: list[dict[str, Any]],
    out_dir: Path,
    *,
    width: int = 1080,
    height: int = 1920,
    rtl: bool = True,
) -> list[tuple[Path, float, float]]:
    """Renders 1 transparent RTL PNG per timed caption phrase inside a single Chromium session."""
    from playwright.sync_api import sync_playwright

    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    accent = str(scene.get("accent_hex") or "#E6C27A")
    if not re.match(r"^#[0-9a-fA-F]{6}$", accent):
        accent = "#E6C27A"
    results: list[tuple[Path, float, float]] = []
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        launch_kwargs = {"headless": True, **({"executable_path": exe} if exe else {})}
        browser = p.chromium.launch(**launch_kwargs)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        total_dur = max(0.5, max((float(x.get("end") or 0.5) for x in phrases), default=3.5))
        for ph in phrases:
            dots = (
                '<div style="display:inline-flex;gap:8px;align-items:center;margin-top:4px;">'
                + "".join(
                    f'<span style="width:{24 if i == ph["index"] else 9}px;height:6px;border-radius:99px;'
                    f'background:{accent if i == ph["index"] else "rgba(255,255,255,0.28)"};display:inline-block;"></span>'
                    for i in range(min(8, ph["total"]))
                )
                + "</div>"
            )
            t_mid = (float(ph["start"]) + float(ph["end"])) * 0.5
            p_mid = min(1.0, max(0.0, t_mid / total_dur))
            ph_scene = {**scene, "body_ar": ph["text"], "_phrase_pill_html": dots}
            html_doc = _build_overlay_html_for_scene(ph_scene, width=width, height=height, rtl=rtl, progress=p_mid, t_sec=t_mid)
            out_png = out_dir / f"cap_{ph['index']:02d}.png"
            _set_html_and_wait_for_fonts(page, html_doc, wait_fonts=(int(ph.get("index", 0)) == 0))
            page.evaluate(
                """(tSec) => {
                    for (const svg of document.querySelectorAll('svg')) {
                        if (typeof svg.setCurrentTime === 'function') {
                            try { svg.setCurrentTime(tSec); } catch {}
                        }
                    }
                }""",
                float(t_mid),
            )
            page.screenshot(path=str(out_png), type="png", omit_background=True)
            results.append((out_png, float(ph["start"]), float(ph["end"])))
        browser.close()
    return results


def render_tamanina_viral_thumbnail_jpg(
    *,
    headline_ar: str,
    citation_ar: str = "",
    channel_name_ar: str = "",
    accent_hex: str = "#E6C27A",
    bg_hex: str = "#07141A",
    text_hex: str = "#FFFFFF",
    bg_image_path: Path | None = None,
    output_jpg: Path,
    width: int = 1080,
    height: int = 1920,
    thumbnail_style: str = "modern_minimal_clean",
    highlight_keywords_ar: list[str] | str | None = None,
    cta_badge_ar: str = "",
    show_ornament: bool = False,
    show_channel_badge: bool = False,
    font_family: str | None = None,
    custom_thumbnail_html: str | None = None,
    preserve_requested_photo: bool = False,
    text_position: str | None = None,
    text_align: str | None = None,
    headline_size_px: int | None = None,
    bg_prompt_hint_en: str = "",
) -> Path:
    """Renders a 2026 Modern High-CTR Viral Cover / Thumbnail (9:16 1080x1920 OR 16:9 1280x720 JPEG)
    with 100% free placement (`text_position` + `text_align` + prompt-aware spatial inference),
    real awaited Arabic web fonts (`document.fonts.ready`), and full `custom_thumbnail_html` freedom
    (zero forced badges, zero forced bottom-only lock, zero fixed Noto fallback!)."""
    import base64 as _b64
    from playwright.sync_api import sync_playwright

    accent = accent_hex if re.match(r"^#[0-9a-fA-F]{6}$", str(accent_hex or "")) else "#E6C27A"
    bg = bg_hex if re.match(r"^#[0-9a-fA-F]{6}$", str(bg_hex or "")) else "#07141A"
    txt_color = text_hex if re.match(r"^#[0-9a-fA-F]{6}$", str(text_hex or "")) else "#FFFFFF"
    style_key = str(thumbnail_style or "modern_minimal_clean").strip().lower()
    raw_h = str(headline_ar or "").strip()[:88]
    raw_cit = re.sub(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]", "", str(citation_ar or "")).strip()[:80]
    c_esc = html.escape(raw_cit)
    ch_esc = html.escape(str(channel_name_ar or "").strip()[:48]) if show_channel_badge else ""
    cta_esc = html.escape(str(cta_badge_ar or "").strip()[:80])
    _, th_font_link, th_font_stack = resolve_modern_arabic_font(font_family, is_quran=False)

    th_pos, th_align = infer_thumbnail_placement_from_prompt(
        text_position=text_position,
        text_align=text_align,
        bg_prompt_hint_en=bg_prompt_hint_en,
        style_key=style_key,
    )
    justify_th = "flex-start" if th_pos == "top" else ("center" if th_pos == "center" else "flex-end")
    align_items_th = "flex-end" if th_align == "right" else ("flex-start" if th_align == "left" else "center")
    th_dark_ink = _hex_luminance(txt_color) < 110.0
    th_scrim_rgb = "252,248,240" if th_dark_ink else "4,9,16"
    th_h_shadow = "0 6px 26px rgba(255,255,255,0.72)" if th_dark_ink else "0 12px 40px rgba(0,0,0,0.92)"
    th_cta_ink = _contrast_ink_for_hex(accent)
    th_img_filter = "brightness(1.04) contrast(1.06) saturate(1.06)" if th_dark_ink else "brightness(0.76) contrast(1.14) saturate(1.10)"
    scrim_th = (
        f"linear-gradient(180deg,{bg}ee 0%,rgba({th_scrim_rgb},0.72) 28%,rgba({th_scrim_rgb},0.06) 62%,rgba({th_scrim_rgb},0.22) 100%)"
        if th_pos == "top" else (
            f"radial-gradient(circle at 50% 48%,rgba({th_scrim_rgb},0.68) 0%,rgba({th_scrim_rgb},0.26) 60%,rgba({th_scrim_rgb},0.64) 100%)"
            if th_pos == "center" else
            f"linear-gradient(180deg,rgba({th_scrim_rgb},0.16) 0%,rgba({th_scrim_rgb},0.04) 44%,rgba({th_scrim_rgb},0.82) 78%,{bg} 100%)"
        )
    )
    is_landscape = width > height
    pad_th = (
        "68px 82px 72px" if is_landscape else (
            "155px 84px 200px" if th_pos == "top" else ("140px 84px 190px" if th_pos == "center" else "130px 84px 220px")
        )
    )

    pop_mode = "pill" if style_key in ("split_contrast_badge", "bold_contrast_card") else ("underline" if style_key in ("editorial_poster", "asymmetric_editorial") else "glow")
    h_html = _highlight_arabic_keywords(raw_h, highlight_keywords_ar, accent, mode=pop_mode)
    auto_font_px = (92 if len(raw_h) <= 22 else (78 if len(raw_h) <= 36 else 64)) if is_landscape else (112 if len(raw_h) <= 22 else (96 if len(raw_h) <= 34 else (84 if len(raw_h) <= 50 else 72)))
    font_px = int(headline_size_px) if isinstance(headline_size_px, (int, float)) and 48 <= headline_size_px <= 140 else auto_font_px

    img_data_uri = ""
    if bg_image_path and Path(bg_image_path).exists() and Path(bg_image_path).stat().st_size > 5000:
        b64 = _b64.b64encode(Path(bg_image_path).read_bytes()).decode("ascii")
        img_data_uri = f"data:image/jpeg;base64,{b64}"

    ornament = _svg_islamic_pattern(accent, 0.22) if show_ornament else ""

    safe_custom_thumb = sanitize_agent_custom_markup(custom_thumbnail_html or "", allow_style=True, require_closed_svg=False)
    if safe_custom_thumb:
        rendered_thumb_custom, _photo_rescued = build_safe_custom_thumbnail_markup(
            safe_custom_thumb,
            img_data_uri,
            accent,
            bg,
            preserve_requested_photo=preserve_requested_photo,
        )
        rendered_thumb_custom = (
            rendered_thumb_custom
            .replace("{{HEADLINE}}", h_html)
            .replace("{{CTA}}", cta_esc)
            .replace("{{CITATION}}", c_esc)
            .replace("{{CHANNEL}}", ch_esc)
        )
        has_arabic_text_in_thumb = bool(re.search(r"[\u0600-\u06FF]{3,}", re.sub(r"<[^>]+>", " ", rendered_thumb_custom)))
        guard_pos_css = "top:150px;" if th_pos == "top" else ("top:44%;" if th_pos == "center" else "bottom:230px;")
        thumb_headline_guard = (
            f'<div style="position:absolute;{guard_pos_css}inset-inline:80px;z-index:10;text-align:{th_align};font-size:{font_px}px;font-weight:900;line-height:1.25;color:{txt_color};text-shadow:0 12px 38px rgba(0,0,0,0.92);">{h_html}</div>'
            if (raw_h and "{{HEADLINE}}" not in safe_custom_thumb and not has_arabic_text_in_thumb)
            else ""
        )
        inner_html = f'<div class="agent-thumb-custom" style="position:absolute;inset:0;width:100%;height:100%;">{rendered_thumb_custom}{thumb_headline_guard}</div>'
    elif style_key == "asymmetric_editorial":
        bg_layer = (
            f'<div style="position:absolute;inset:0;"><img src="{img_data_uri}" style="width:100%;height:100%;object-fit:cover;filter:{th_img_filter};"/><div style="position:absolute;inset:0;background:linear-gradient(255deg,{bg}eb 0%,{bg}b0 42%,rgba({th_scrim_rgb},0.18) 100%);"></div></div>'
            if img_data_uri else f'<div style="position:absolute;inset:0;background:linear-gradient(155deg,{bg} 0%,{bg}cc 100%);"></div>'
        )
        rule_side = f"border-left:10px solid {accent};padding-left:34px;" if th_align == "left" else f"border-right:10px solid {accent};padding-right:34px;"
        inner_html = f"""
        {bg_layer}
        {ornament}
        <div style="position:relative;z-index:3;height:100%;padding:{pad_th};display:flex;flex-direction:column;justify-content:{justify_th};align-items:{align_items_th};text-align:{th_align};gap:30px;">
          {f'<div style="font-size:30px;font-weight:800;color:{accent};">{ch_esc}</div>' if ch_esc else ''}
          <div style="{rule_side}max-width:92%;">
            <div style="font-size:{font_px}px;font-weight:900;line-height:1.24;color:{txt_color};text-shadow:{th_h_shadow};">{h_html}</div>
          </div>
          {f'<div style="font-size:34px;font-weight:700;color:{accent};">{c_esc}</div>' if c_esc else ''}
          {f'<div style="padding:12px 30px;border-radius:14px;background:{accent};color:{th_cta_ink};font-size:30px;font-weight:900;">{cta_esc}</div>' if cta_esc else ''}
        </div>"""
    elif style_key in ("bold_contrast_card", "split_contrast_badge"):
        img_on_bottom = (th_pos == "top")
        top_visual = (
            f'<img src="{img_data_uri}" style="width:100%;height:100%;object-fit:cover;filter:brightness(0.90) contrast(1.14) saturate(1.15);"/>'
            if img_data_uri else f'<div style="width:100%;height:100%;background:radial-gradient(circle at 50% 45%,{accent}44,{bg} 78%);"></div>'
        )
        grad_dir = f"linear-gradient(0deg,rgba({th_scrim_rgb},0.10) 0%,rgba({th_scrim_rgb},0.02) 56%,{bg} 100%)" if img_on_bottom else f"linear-gradient(180deg,rgba({th_scrim_rgb},0.12) 0%,rgba({th_scrim_rgb},0.02) 60%,{bg} 100%)"
        window_pos = "bottom:0;left:0;right:0;height:56%;" if img_on_bottom else "top:0;left:0;right:0;height:54%;"
        inner_html = f"""
        <div style="position:absolute;{window_pos}overflow:hidden;">
          {top_visual}
          <div style="position:absolute;inset:0;background:{grad_dir};"></div>
        </div>
        {ornament}
        <div style="position:relative;z-index:3;height:100%;padding:{pad_th};display:flex;flex-direction:column;justify-content:{justify_th};align-items:{align_items_th};text-align:{th_align};gap:24px;">
          {f'<div style="padding:10px 28px;border-radius:999px;background:rgba(6,14,22,0.72);backdrop-filter:blur(10px);color:{accent};font-size:30px;font-weight:800;">{ch_esc}</div>' if ch_esc else ''}
          <div style="width:100%;display:flex;flex-direction:column;align-items:{align_items_th};gap:24px;">
            <div style="font-size:{font_px}px;font-weight:900;line-height:1.26;color:{txt_color};text-shadow:{th_h_shadow};">{h_html}</div>
            {f'<div style="font-size:34px;font-weight:700;color:{accent};">{c_esc}</div>' if c_esc else ''}
            {f'<div style="padding:12px 34px;border-radius:999px;background:{accent};color:{th_cta_ink};font-size:30px;font-weight:900;">{cta_esc}</div>' if cta_esc else ''}
          </div>
        </div>"""
    elif style_key == "editorial_poster":
        bg_layer = (
            f'<div style="position:absolute;inset:0;"><img src="{img_data_uri}" style="width:100%;height:100%;object-fit:cover;filter:{th_img_filter};transform:scale(1.03);"/><div style="position:absolute;inset:0;background:{scrim_th};"></div></div>'
            if img_data_uri else ""
        )
        inner_html = f"""
        {bg_layer}
        {ornament}
        <div style="position:absolute;inset:{38 if is_landscape else 56}px;border:1.5px solid {accent}55;border-radius:30px;pointer-events:none;z-index:2;"></div>
        <div style="position:relative;z-index:3;height:100%;padding:{pad_th};display:flex;flex-direction:column;justify-content:{justify_th};align-items:{align_items_th};text-align:{th_align};gap:26px;">
          {f'<div style="display:flex;align-items:center;gap:18px;color:{accent};font-size:32px;font-weight:700;"><span style="width:40px;height:2px;background:{accent};"></span><span>{ch_esc}</span><span style="width:40px;height:2px;background:{accent};"></span></div>' if ch_esc else ''}
          <div style="font-size:{font_px}px;font-weight:900;line-height:1.28;color:{txt_color};text-shadow:{th_h_shadow};">{h_html}</div>
          {f'<div style="padding:10px 30px;border-radius:999px;background:rgba(5,12,20,0.72);border:1.5px solid {accent}88;font-size:34px;font-weight:700;color:{accent};">{c_esc}</div>' if c_esc else ''}
          {f'<div style="padding:14px 38px;border-radius:999px;background:{accent}36;border:2px solid {accent};font-size:30px;font-weight:700;color:{txt_color};">{cta_esc}</div>' if cta_esc else ''}
        </div>"""
    else:
        # Dynamic free placement for modern_minimal_clean, cinematic_minimal_glow, curiosity_spotlight,
        # OR ANY custom thumbnail_style name invented by Yara! Zero forced divider bar, zero fixed bottom lock!
        bg_layer = (
            f'<div style="position:absolute;inset:0;"><img src="{img_data_uri}" style="width:100%;height:100%;object-fit:cover;filter:{th_img_filter};"/><div style="position:absolute;inset:0;background:{scrim_th};"></div></div>'
            if img_data_uri else f'<div style="position:absolute;inset:0;background:radial-gradient(circle at 35% 30%,{accent}28,{bg} 74%);"></div>'
        )
        glow_overlay = (
            f'<div style="position:absolute;top:0;left:50%;transform:translateX(-50%);width:620px;height:100%;background:radial-gradient(ellipse at 50% {"22%" if th_pos == "top" else ("50%" if th_pos == "center" else "78%")},{accent}24 0%,transparent 65%);pointer-events:none;z-index:2;"></div>'
            if style_key in ("cinematic_minimal_glow", "curiosity_spotlight") else ""
        )
        inner_html = f"""
        {bg_layer}
        {glow_overlay}
        {ornament}
        <div style="position:relative;z-index:3;height:100%;padding:{pad_th};display:flex;flex-direction:column;justify-content:{justify_th};align-items:{align_items_th};text-align:{th_align};gap:24px;">
          {f'<div style="padding:10px 26px;border-radius:999px;background:rgba(5,12,20,0.58);backdrop-filter:blur(10px);border:1.5px solid {accent}99;color:{accent};font-size:30px;font-weight:700;">{ch_esc}</div>' if ch_esc else ''}
          <div style="width:100%;display:flex;flex-direction:column;align-items:{align_items_th};gap:22px;">
            <div style="font-size:{font_px}px;font-weight:900;line-height:1.24;color:{txt_color};text-shadow:{th_h_shadow};">{h_html}</div>
            {f'<div style="font-size:34px;font-weight:700;color:{accent};text-shadow:0 4px 18px rgba(0,0,0,0.92);">{c_esc}</div>' if c_esc else ''}
            {f'<div style="margin-top:8px;padding:14px 36px;border-radius:999px;background:rgba(5,12,20,0.72);border:2px solid {accent};font-size:30px;font-weight:700;color:{txt_color};">{cta_esc}</div>' if cta_esc else ''}
          </div>
        </div>"""

    html_doc = f"""<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8" />
{th_font_link}
<style>
  :root {{ --accent: {accent}; --bg: {bg}; --text: {txt_color}; }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; letter-spacing: 0 !important; }}
  .agent-thumb-custom > svg {{ width: 100%; height: 100%; display: block; }}
  html, body {{
    width: {width}px; height: {height}px; overflow: hidden; position: relative;
    background: radial-gradient(circle at 50% 25%, {accent}44, {bg} 66%);
    font-family: {th_font_stack};
    font-feature-settings: "liga" 1, "calt" 1;
    color: {txt_color};
  }}
</style>
</head>
<body>
  {inner_html}
</body>
</html>"""

    output_jpg = Path(output_jpg)
    output_jpg.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        launch_kwargs = {"headless": True, **({"executable_path": exe} if exe else {})}
        browser = p.chromium.launch(**launch_kwargs)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        _set_html_and_wait_for_fonts(page, html_doc, wait_fonts=True)
        page.screenshot(path=str(output_jpg), type="jpeg", quality=92)
        browser.close()
    return output_jpg
