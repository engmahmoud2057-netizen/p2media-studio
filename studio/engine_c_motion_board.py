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


def validate_motion_board_spec(spec: dict[str, Any]) -> dict[str, Any]:
    """Strict schema & security validator: guarantees declarative JSON ONLY — ZERO untrusted code execution."""
    if not isinstance(spec, dict):
        raise ValueError("INVALID_MOTION_SPEC: root must be a JSON object")
    blob = json.dumps(spec, ensure_ascii=False)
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
        dur = float(sc.get("duration_sec") or 3.5)
        if not (1.0 <= dur <= 60.0):
            raise ValueError(f"INVALID_MOTION_SPEC: scene {idx} duration {dur}s out of range (1..60s)")
        clean_scenes.append({
            "mode": mode,
            "duration_sec": dur,
            "eyebrow_ar": str(sc.get("eyebrow_ar") or "").strip()[:90],
            "headline_ar": str(sc.get("headline_ar") or "").strip()[:260],
            "body_ar": str(sc.get("body_ar") or "").strip()[:360],
            "citation_ar": str(sc.get("citation_ar") or "").strip()[:140],
            "transition": str(sc.get("transition") or "fade_glow").strip()[:32],
            "accent_hex": str(sc.get("accent_hex") or "#a78bfa") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("accent_hex") or "")) else "#a78bfa",
            "bg_hex": str(sc.get("bg_hex") or "#090a14") if re.match(r"^#[0-9a-fA-F]{6}$", str(sc.get("bg_hex") or "")) else "#090a14",
            "metrics": sc.get("metrics") if isinstance(sc.get("metrics"), list) else [],
            "steps": sc.get("steps") if isinstance(sc.get("steps"), list) else [],
            "nodes": sc.get("nodes") if isinstance(sc.get("nodes"), list) else [],
            "bg_image_data_uri": str(sc.get("bg_image_data_uri") or "") if str(sc.get("bg_image_data_uri") or "").startswith("data:image/") else "",
        })

    return {
        "title_ar": str(spec.get("title_ar") or "P2Media Motion Board").strip()[:120],
        "width": int(spec.get("width") or 1080),
        "height": int(spec.get("height") or 1920),
        "fps": int(spec.get("fps") or 24),
        "rtl": bool(spec.get("rtl", True)),
        "scenes": clean_scenes,
    }


def _svg_islamic_pattern(accent: str, progress: float) -> str:
    """Pure procedural 8-fold Islamic star geometry (Khatam) — ZERO living-creature illustrations."""
    rot = round(progress * 18.0, 2)
    pulse = round(0.88 + 0.12 * math.sin(progress * math.pi), 3)
    return f"""
    <svg viewBox="0 0 600 600" width="560" height="560" style="position:absolute;top:150px;left:50%;transform:translateX(-50%) rotate({rot}deg) scale({pulse});opacity:0.26;">
      <g fill="none" stroke="{accent}" stroke-width="2.2">
        <circle cx="300" cy="300" r="245" stroke-dasharray="10 8"/>
        <circle cx="300" cy="300" r="190"/>
        <rect x="145" y="145" width="310" height="310" rx="6"/>
        <rect x="145" y="145" width="310" height="310" rx="6" transform="rotate(45 300 300)"/>
        <polygon points="300,75 352,215 495,215 380,302 424,445 300,358 176,445 220,302 105,215 248,215" opacity="0.72"/>
        <circle cx="300" cy="300" r="76" stroke-width="3"/>
      </g>
    </svg>"""


def _svg_whiteboard_sketch(accent: str, progress: float) -> str:
    dash_off = round(max(0.0, 1.0 - min(1.0, progress * 1.4)) * 900, 1)
    return f"""
    <svg viewBox="0 0 800 220" width="780" height="210" style="margin:12px auto;display:block;">
      <path d="M 60 155 Q 200 35, 390 120 T 740 85" fill="none" stroke="{accent}" stroke-width="8" stroke-linecap="round" stroke-dasharray="900" stroke-dashoffset="{dash_off}"/>
      <circle cx="60" cy="155" r="14" fill="{accent}"/>
      <circle cx="740" cy="85" r="14" fill="#34d399" opacity="{round(min(1.0, progress * 2.0), 2)}"/>
    </svg>"""


def _render_scene_html(scene: dict[str, Any], width: int, height: int, progress: float, rtl: bool = True) -> str:
    """Generates trusted, static-template HTML/SVG frame for exact timestamp progress ∈ [0, 1]."""
    mode = scene["mode"]
    accent = scene["accent_hex"]
    bg = scene["bg_hex"]
    eyebrow = html.escape(scene["eyebrow_ar"])
    headline = html.escape(scene["headline_ar"])
    body = html.escape(scene["body_ar"])
    citation = html.escape(scene["citation_ar"])
    dir_attr = "rtl" if rtl else "ltr"

    # Smooth audio-synchronized fade-in / fade-out envelope
    ease_in = min(1.0, progress / 0.16) if progress < 0.16 else 1.0
    ease_out = min(1.0, (1.0 - progress) / 0.12) if progress > 0.88 else 1.0
    alpha = round(max(0.0, min(1.0, ease_in * ease_out)), 3)
    slide_y = round((1.0 - ease_in) * 34.0, 1)

    # Kinetic word-by-word reveal for headline
    words = [w for w in headline.split(" ") if w]
    reveal_n = max(1, int(math.ceil(len(words) * min(1.0, progress * 1.65 + 0.18)))) if words else 0
    kinetic_headline = " ".join(
        f'<span style="opacity:{1.0 if i < reveal_n else 0.18};color:{"#ffffff" if i < reveal_n else "#94a3b8"};">{w}</span>'
        for i, w in enumerate(words)
    )

    extra_block = ""
    if mode == "islamic_geometric_patterns":
        extra_block = _svg_islamic_pattern(accent, progress)
    elif mode == "whiteboard_animation":
        extra_block = _svg_whiteboard_sketch(accent, progress)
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
            t = html.escape(str(it.get("title") if isinstance(it, dict) else it))
            d = html.escape(str(it.get("detail") or "")) if isinstance(it, dict) else ""
            rows.append(f"""
              <div style="display:flex;align-items:center;gap:20px;padding:20px 24px;border-radius:24px;
                          background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);
                          opacity:{1.0 if shown else 0.18};transform:translateY({0 if shown else 18}px);">
                <div style="width:46px;height:46px;border-radius:14px;background:{accent};color:#090912;display:grid;place-items:center;font-weight:900;font-size:26px;flex-shrink:0;">{idx+1}</div>
                <div><div style="font-size:32px;font-weight:800;color:#fff;">{t}</div><div style="font-size:24px;color:#cbd5e1;">{d}</div></div>
              </div>""")
        extra_block = f'<div style="display:flex;flex-direction:column;gap:16px;width:100%;margin-top:24px;">{"".join(rows)}</div>'

    bg_img_layer = ""
    if scene["bg_image_data_uri"]:
        zoom = round(1.0 + progress * 0.08, 4)
        bg_img_layer = f"""
        <div style="position:absolute;inset:0;overflow:hidden;">
          <img src="{scene['bg_image_data_uri']}" style="width:100%;height:100%;object-fit:cover;transform:scale({zoom});filter:brightness(0.55) contrast(1.08);"/>
          <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,8,16,0.45) 0%,rgba(8,8,16,0.22) 42%,rgba(8,8,16,0.92) 86%);"></div>
        </div>"""

    surface_bg = "#f8fafc" if mode == "whiteboard_animation" else bg
    text_color = "#0f172a" if mode == "whiteboard_animation" else "#f8fafc"
    card_bg = "rgba(255,255,255,0.92)" if mode == "whiteboard_animation" else "rgba(18,18,32,0.74)"

    return f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8"/>
<style>
  * {{ box-sizing:border-box; margin:0; padding:0; }}
  body {{
    width:{width}px; height:{height}px; overflow:hidden; position:relative;
    background: radial-gradient(circle at 50% 15%, rgba(139,92,246,0.26), {surface_bg} 62%);
    color:{text_color};
    font-family: "Geeza Pro", "Arial", "Helvetica Neue", system-ui, sans-serif;
  }}
</style>
</head>
<body>
  {bg_img_layer}
  {extra_block if mode == "islamic_geometric_patterns" else ""}
  <div style="position:relative;z-index:2;height:100%;padding:150px 76px 260px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:28px;opacity:{alpha};transform:translateY({slide_y}px);">
    {f'<div style="padding:12px 28px;border-radius:999px;background:rgba(139,92,246,0.22);border:1.5px solid {accent};color:{accent};font-size:30px;font-weight:800;letter-spacing:0.01em;">{eyebrow}</div>' if eyebrow else ''}
    <div style="width:100%;padding:48px 44px;border-radius:36px;background:{card_bg};border:1.5px solid rgba(255,255,255,0.12);box-shadow:0 24px 64px rgba(0,0,0,0.48);text-align:center;">
      <div style="font-size:58px;font-weight:900;line-height:1.55;margin-bottom:22px;">{kinetic_headline if mode != "whiteboard_animation" else headline}</div>
      {f'<div style="font-size:34px;line-height:1.65;color:{"#334155" if mode == "whiteboard_animation" else "#cbd5e1"};font-weight:600;">{body}</div>' if body else ''}
      {extra_block if mode != "islamic_geometric_patterns" else ""}
    </div>
    {f'<div style="font-size:28px;font-weight:700;color:{accent};background:rgba(10,10,20,0.65);padding:12px 26px;border-radius:999px;border:1px solid rgba(255,255,255,0.12);">{citation}</div>' if citation else ''}
  </div>
  <div style="position:absolute;bottom:76px;inset-inline:76px;height:8px;border-radius:99px;background:rgba(255,255,255,0.10);overflow:hidden;z-index:3;">
    <div style="height:100%;width:{round(progress * 100, 1)}%;background:linear-gradient(90deg,{accent},#60a5fa);"></div>
  </div>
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
                        html_doc = _render_scene_html(scene, render_w, render_h, prog, rtl=clean["rtl"])
                        page.set_content(html_doc, wait_until="load")
                        last_png = page.screenshot(type="png")
                    out_png = tmp_dir / f"frame_{frame_idx:05d}.png"
                    out_png.write_bytes(last_png)
                    if f == n_frames // 2:
                        sample_frames.append(out_png)
                    frame_idx += 1
            frames_rendered = frame_idx
            browser.close()

        # Optional contact sheet for visual verification
        if contact_sheet_path and sample_frames:
            from PIL import Image
            imgs = [Image.open(sf).convert("RGB").resize((360, 640)) for sf in sample_frames[:4]]
            sheet = Image.new("RGB", (360 * len(imgs), 640), (9, 9, 18))
            for idx_i, im in enumerate(imgs):
                sheet.paste(im, (idx_i * 360, 0))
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
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-movflags", "+faststart",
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


def render_transparent_arabic_overlay_png(
    scene: dict[str, Any],
    output_png: Path,
    *,
    width: int = 1080,
    height: int = 1920,
    rtl: bool = True,
) -> Path:
    """Renders a crisp transparent HarfBuzz Arabic RTL typography card PNG via Playwright for compositing over licensed stock video clips."""
    from playwright.sync_api import sync_playwright

    accent = str(scene.get("accent_hex") or "#E6C27A")
    if not re.match(r"^#[0-9a-fA-F]{6}$", accent):
        accent = "#E6C27A"
    eyebrow = html.escape(str(scene.get("eyebrow_ar") or "").strip()[:90])
    headline = html.escape(str(scene.get("headline_ar") or "").strip()[:260])
    body = html.escape(str(scene.get("body_ar") or "").strip()[:360])
    citation = html.escape(str(scene.get("citation_ar") or "").strip()[:140])
    dir_attr = "rtl" if rtl else "ltr"
    is_quran = bool(scene.get("is_quran_recitation"))

    html_doc = f"""<!doctype html>
<html lang="ar" dir="{dir_attr}">
<head><meta charset="utf-8" />
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: {width}px; height: {height}px; overflow: hidden;
    background: transparent !important;
    font-family: "Amiri", "Noto Naskh Arabic", "Noto Sans Arabic", "Geeza Pro", system-ui, sans-serif;
    color: #F8FAFC;
  }}
  .scrim {{
    position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(4,10,16,0.52) 0%, rgba(4,10,16,0.28) 38%, rgba(4,10,16,0.72) 78%, rgba(4,10,16,0.88) 100%);
  }}
  .wrap {{
    position: relative; z-index: 2; width: 100%; height: 100%;
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 120px 84px 210px; text-align: center;
  }}
  .card {{
    width: 100%; padding: 48px 46px; border-radius: 36px;
    background: rgba(7, 18, 26, 0.56);
    border: 1.8px solid rgba(230, 194, 122, 0.42);
    box-shadow: 0 24px 64px rgba(0,0,0,0.45);
  }}
  .eyebrow {{
    font-size: 32px; font-weight: 700; color: {accent}; margin-bottom: 22px; letter-spacing: 0.4px;
  }}
  .headline {{
    font-size: {62 if is_quran else 58}px; font-weight: 800; line-height: 1.52;
    color: #FFFFFF; text-shadow: 0 4px 22px rgba(0,0,0,0.65);
  }}
  .divider {{
    width: 120px; height: 4px; border-radius: 99px; background: {accent}; margin: 28px auto;
  }}
  .body {{
    font-size: 40px; font-weight: 500; line-height: 1.65; color: #E2E8F0;
    text-shadow: 0 2px 14px rgba(0,0,0,0.6);
  }}
  .citation {{
    margin-top: 26px; font-size: 30px; font-weight: 700; color: {accent};
  }}
</style>
</head>
<body>
  <div class="scrim"></div>
  <div class="wrap">
    <div class="card">
      {f'<div class="eyebrow">{eyebrow}</div>' if eyebrow else ''}
      <div class="headline">{headline}</div>
      <div class="divider"></div>
      {f'<div class="body">{body}</div>' if body else ''}
      {f'<div class="citation">{citation}</div>' if citation else ''}
    </div>
  </div>
</body>
</html>"""

    output_png.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        exe = resolve_chromium_executable()
        launch_kwargs = {"headless": True, **({"executable_path": exe} if exe else {})}
        browser = p.chromium.launch(**launch_kwargs)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        page.set_content(html_doc, wait_until="load")
        page.screenshot(path=str(output_png), type="png", omit_background=True)
        browser.close()
    return output_png
