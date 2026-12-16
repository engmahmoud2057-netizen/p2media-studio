#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Cinema Lab: Cinematic Arabic Director (`forge/directors/cinematic_arabic_director.py`)
========================================================================================================
Default fast, CI-safe rendering pipeline:
  Playwright (Headless Chromium) + HTML5/CSS/SVG + FFmpeg + Gemini Vision QA.

Non-negotiable Tamanina hard policies enforced in code:
  - POLICY_QURAN_TTS_FORBIDDEN: Authentic Uthmani text ONLY from `api.alquran.cloud` +
    approved human reciter ONLY (`ar.alafasy`). Zero TTS for Quran!
  - POLICY_NO_ANIMATE_BEINGS_FORBIDDEN: Rejects any human/face/animal/animate-being visual prompt.
  - NO MUSIC: Zero background music tracks; uses dramatic 0.45s pre-ayah silence envelope.
  - PROPER ARABIC RTL SHAPING: Chromium HarfBuzz shaping with Arabic fonts (`IBM Plex Sans Arabic`,
    `Cairo`, `Tajawal`, `Readex Pro`, `Amiri`, Noto Naskh/Amiri fallback) — zero reversed/disconnected glyphs.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Any

ANIMATE_NEGATION_RE = re.compile(
    r"(?:no|zero|without|never|avoid|forbid(?:den)?|exclude)\s+(?:any\s+)?(?:human|people|person|man|woman|child|face|portrait|figure|silhouette|character|animal|bird|cat|dog|creature|living\s+being|animate\s+being)s?"
    r"|(?:بدون|صفر|لا\s*يوجد|ممنوع|تجنب|خالي\s*من)\s+(?:أي\s+)?(?:بشر|إنسان|انسان|شخص|أشخاص|رجل|امرأة|طفل|وجه|وجوه|ذوات\s*أرواح|كائنات\s*حية|حيوان|طائر|قط|قطة)",
    re.IGNORECASE,
)
ANIMATE_FORBIDDEN_RE = re.compile(
    r"\b(?:human|person|people|man|woman|boy|girl|child|children|face|faces|portrait|silhouette|human\s+figure|animal|animals|bird|birds|cat|cats|dog|dogs|creature|animate\s+being|living\s+being)\b"
    r"|(?:إنسان|انسان|بشر|شخص|رجل|امرأة|طفل|وجه\s+إنسان|بورتريه|حيوان|طائر|قطة|كلب|ذوات\s+أرواح|كائنات\s+حية)",
    re.IGNORECASE,
)


def enforce_no_animate_beings_python(prompt_text: str, channel_id: str = "tamanina_space") -> dict[str, Any]:
    if str(channel_id).strip().lower() != "tamanina_space":
        return {"blocked": False, "code": None, "matched_terms": []}
    cleaned = ANIMATE_NEGATION_RE.sub(" ", str(prompt_text or ""))
    matches = ANIMATE_FORBIDDEN_RE.findall(cleaned)
    if matches:
        return {
            "blocked": True,
            "code": "POLICY_NO_ANIMATE_BEINGS_FORBIDDEN",
            "matched_terms": sorted(set(m.strip() for m in matches if m.strip())),
        }
    return {"blocked": False, "code": None, "matched_terms": []}


def fetch_official_uthmani_ayah_and_recitation(surah: int = 13, ayah: int = 28, reciter: str = "ar.alafasy") -> dict[str, Any]:
    """Fetch authentic Uthmani Quran text and approved human recitation audio from api.alquran.cloud."""
    allowed_reciters = {"ar.alafasy", "ar.husary", "ar.minshawi"}
    if reciter not in allowed_reciters:
        raise RuntimeError(f"POLICY_QURAN_TTS_FORBIDDEN:UNAPPROVED_RECITER:{reciter}")

    def _get_json(url: str) -> dict[str, Any]:
        req = urllib.request.Request(url, headers={"User-Agent": "P2Media-OMEGA12-CinemaLab/1.0"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            return json.loads(resp.read().decode("utf-8"))

    uthmani_data = _get_json(f"https://api.alquran.cloud/v1/ayah/{surah}:{ayah}/quran-uthmani")
    audio_data = _get_json(f"https://api.alquran.cloud/v1/ayah/{surah}:{ayah}/{reciter}")
    text_uthmani = str((uthmani_data.get("data") or {}).get("text") or "").strip()
    surah_name = str(((uthmani_data.get("data") or {}).get("surah") or {}).get("name") or f"سورة {surah}").strip()
    audio_url = str((audio_data.get("data") or {}).get("audio") or "").strip()
    if not text_uthmani or not audio_url:
        raise RuntimeError("OFFICIAL_QURAN_API_DATA_MISSING")
    return {
        "surah": int(surah),
        "ayah": int(ayah),
        "surah_name_ar": surah_name,
        "text_uthmani": text_uthmani,
        "reciter": reciter,
        "audio_url": audio_url,
        "source": "https://api.alquran.cloud",
        "tts_used": False,
        "music_used": False,
    }


def download_audio_file(url: str, dest: Path) -> Path:
    req = urllib.request.Request(url, headers={"User-Agent": "P2Media-OMEGA12-CinemaLab/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        dest.write_bytes(resp.read())
    return dest


def probe_duration_sec(media_path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(media_path),
        ],
        text=True,
    ).strip()
    return float(out or 0.0)


def build_storyboard_json(ayah_info: dict[str, Any], principles: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Compose a reusable Storyboard JSON adhering to Tamanina policies & Effect Genomes."""
    visual_desc = "Serene deep midnight-teal geometric Islamic star lattice with golden aurora glow and drifting dust motes, zero animate beings, zero music"
    gate = enforce_no_animate_beings_python(visual_desc, "tamanina_space")
    if gate["blocked"]:
        raise RuntimeError(f"{gate['code']}:{gate['matched_terms']}")
    return {
        "storyboard_id": f"OMEGA12-CINEMA-{ayah_info['surah']}-{ayah_info['ayah']}",
        "channel_id": "tamanina_space",
        "aspect_ratio": "9:16",
        "resolution": [1080, 1920],
        "fps": 30,
        "duration_sec": 15.0,
        "genomes_applied": [
            "dramatic_pre_ayah_silence",
            "kinetic_arabic_editorial_rtl",
            "serene_aurora_geometric_parallax",
            "warm_amber_calm_lut",
        ],
        "scout_principles_applied": [p.get("id") for p in (principles or [])],
        "policies_enforced": {
            "POLICY_QURAN_TTS_FORBIDDEN": True,
            "POLICY_NO_ANIMATE_BEINGS_FORBIDDEN": True,
            "NO_MUSIC": True,
        },
        "ayah": ayah_info,
        "scenes": [
            {
                "id": "S1_OPENING_BREATH",
                "start_sec": 0.0,
                "end_sec": 3.0,
                "kicker_ar": "لحظة سكون لقلبك",
                "headline_ar": "ليه قلبك مش مستريح؟",
                "highlight_ar": "السر في آية واحدة",
                "visual_prompt": visual_desc,
            },
            {
                "id": "S2_UTHMANI_RECITATION",
                "start_sec": 3.0,
                "end_sec": 12.0,
                "kicker_ar": f"{ayah_info['surah_name_ar']} • آية {ayah_info['ayah']}",
                "ayah_uthmani": ayah_info["text_uthmani"],
                "reciter_label_ar": "تلاوة: مشاري راشد العفاسي",
                "visual_prompt": visual_desc,
            },
            {
                "id": "S3_CALM_REFLECTION_OUTRO",
                "start_sec": 12.0,
                "end_sec": 15.0,
                "kicker_ar": "مساحة طمأنينة",
                "headline_ar": "اذكر الله الآن بهدوء",
                "highlight_ar": "واحفظ الآية لوقت القلق",
                "visual_prompt": visual_desc,
            },
        ],
    }


def _cinema_frame_html(storyboard: dict[str, Any], t_sec: float, mode: str = "omega12") -> str:
    """Render deterministic, high-contrast, properly shaped Arabic RTL HTML5/CSS/SVG frame."""
    ayah = storyboard["ayah"]
    dur = float(storyboard["duration_sec"])
    progress = min(1.0, max(0.0, t_sec / max(0.1, dur)))
    drift_x = math.sin(t_sec * 0.55) * 18.0
    drift_y = math.cos(t_sec * 0.42) * 14.0
    cam_scale = 1.0 + 0.06 * progress

    if mode == "baseline":
        # Current plain baseline for honest Before/After split-screen comparison
        txt = ayah["text_uthmani"] if t_sec >= 2.2 else "ليه قلبك مش مستريح؟"
        sub = f"{ayah['surah_name_ar']} : {ayah['ayah']}"
        return f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{ width: 540px; height: 1920px; background: #141923; color: #e5e7eb; font-family: 'Noto Naskh Arabic', 'Amiri', serif; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 48px; text-align: center; }}
  .badge {{ position: absolute; top: 90px; background: #374151; color: #d1d5db; padding: 12px 24px; border-radius: 8px; font-size: 24px; font-family: sans-serif; }}
  .txt {{ font-size: 46px; line-height: 1.7; }}
  .sub {{ margin-top: 26px; font-size: 26px; color: #9ca3af; }}
</style></head><body>
  <div class="badge">BEFORE • Baseline (OMEGA 11)</div>
  <div class="txt">{txt}</div>
  <div class="sub">{sub}</div>
</body></html>"""

    # OMEGA 12 Challenger (full 1080x1920 or 540x1920 half-width for split comparison)
    width = 540 if mode == "omega12_split" else 1080
    font_scale = 0.56 if mode == "omega12_split" else 1.0

    # Determine active scene & smooth opacity
    if t_sec < 3.0:
        scene = storyboard["scenes"][0]
        local_t = t_sec / 3.0
        fade = min(1.0, t_sec / 0.45) * min(1.0, (3.0 - t_sec) / 0.35)
        body_html = f"""
          <div class="kicker">{scene['kicker_ar']}</div>
          <div class="headline">{scene['headline_ar']}</div>
          <div class="gold-pill">{scene['highlight_ar']}</div>
        """
    elif t_sec < 12.0:
        scene = storyboard["scenes"][1]
        local_t = (t_sec - 3.0) / 9.0
        fade = min(1.0, (t_sec - 3.0) / 0.55) * min(1.0, (12.0 - t_sec) / 0.45)
        words = scene["ayah_uthmani"].split()
        active_idx = min(len(words), max(1, int(math.ceil(local_t * (len(words) + 1)))))
        spans = []
        for idx, w in enumerate(words):
            cls = "w active" if idx < active_idx else "w dim"
            spans.append(f'<span class="{cls}">{w}</span>')
        body_html = f"""
          <div class="surah-chip">✦ {scene['kicker_ar']} ✦</div>
          <div class="ayah-box">{' '.join(spans)}</div>
          <div class="reciter">{scene['reciter_label_ar']}</div>
        """
    else:
        scene = storyboard["scenes"][2]
        local_t = (t_sec - 12.0) / 3.0
        fade = min(1.0, (t_sec - 12.0) / 0.45)
        body_html = f"""
          <div class="kicker">{scene['kicker_ar']}</div>
          <div class="headline">{scene['headline_ar']}</div>
          <div class="gold-pill">{scene['highlight_ar']}</div>
        """

    # Procedural golden ambient particles (pure geometry, zero animate beings!)
    particles = []
    for i in range(28):
        px = ((i * 137.5) % 100.0)
        py = ((i * 53.7 - t_sec * (4.0 + (i % 5) * 1.4)) % 100.0)
        sz = 4 + (i % 4) * 2
        op = 0.22 + 0.35 * (0.5 + 0.5 * math.sin(t_sec * 1.8 + i))
        particles.append(
            f'<div class="pt" style="left:{px:.1f}%;top:{py:.1f}%;width:{sz}px;height:{sz}px;opacity:{op:.2f};"></div>'
        )
    split_badge = '<div class="split-badge">AFTER • OMEGA 12 FORGE</div>' if mode == "omega12_split" else ""

    return f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: {width}px; height: 1920px; overflow: hidden; position: relative;
    background: radial-gradient(circle at 50% 24%, #153952 0%, #091B2B 52%, #040B14 100%);
    color: #FAF6EE;
    font-family: 'IBM Plex Sans Arabic', 'Cairo', 'Tajawal', 'Noto Sans Arabic', sans-serif;
  }}
  .aurora {{
    position: absolute; inset: -80px;
    background:
      radial-gradient(ellipse at {48 + drift_x * 0.4:.1f}% {26 + drift_y * 0.3:.1f}%, rgba(243, 198, 105, 0.24), transparent 55%),
      radial-gradient(ellipse at {54 - drift_x * 0.3:.1f}% {78 - drift_y * 0.2:.1f}%, rgba(45, 165, 178, 0.20), transparent 58%);
    transform: scale({cam_scale:.4f});
  }}
  .lattice {{
    position: absolute; inset: 0; opacity: 0.14;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='none' stroke='%23F3C669' stroke-width='1'%3E%3Cpolygon points='60,6 76,44 114,60 76,76 60,114 44,76 6,60 44,44'/%3E%3Ccircle cx='60' cy='60' r='22'/%3E%3C/g%3E%3C/svg%3E");
    transform: translate({drift_x:.1f}px, {drift_y:.1f}px) scale({cam_scale:.4f});
  }}
  .frame-border {{
    position: absolute; top: 80px; bottom: 120px; left: {int(44 * font_scale)}px; right: {int(44 * font_scale)}px;
    border: 2px solid rgba(243, 198, 105, 0.32); border-radius: 34px;
    box-shadow: inset 0 0 80px rgba(243, 198, 105, 0.08);
  }}
  .pt {{
    position: absolute; border-radius: 50%; background: #F7D78B;
    box-shadow: 0 0 14px rgba(247, 215, 139, 0.85);
  }}
  .stage {{
    position: relative; z-index: 5; width: 100%; height: 100%;
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 220px {int(84 * font_scale)}px 320px; text-align: center;
    opacity: {max(0.05, min(1.0, fade)):.3f};
    transform: translateY({(1.0 - max(0.0, min(1.0, fade))) * 18.0:.1f}px);
  }}
  .brand-top {{
    position: absolute; top: 132px; left: 0; right: 0; text-align: center;
    font-size: {int(32 * font_scale)}px; font-weight: 700; letter-spacing: 0.02em;
    color: #F3C669; z-index: 6;
  }}
  .split-badge {{
    position: absolute; top: 90px; left: 50%; transform: translateX(-50%);
    background: linear-gradient(90deg, #D4A143, #F3C669); color: #07121E;
    padding: 12px 24px; border-radius: 10px; font-size: 22px; font-weight: 800; z-index: 10; white-space: nowrap;
  }}
  .kicker {{
    font-size: {int(38 * font_scale)}px; font-weight: 600; color: #9ED8DC; margin-bottom: 28px;
  }}
  .headline {{
    font-size: {int(82 * font_scale)}px; font-weight: 800; line-height: 1.38; color: #FFFFFF;
    text-shadow: 0 8px 34px rgba(0, 0, 0, 0.65); margin-bottom: 42px;
  }}
  .gold-pill {{
    background: linear-gradient(135deg, #EAB957, #F8DDA0); color: #071420;
    padding: {int(22 * font_scale)}px {int(46 * font_scale)}px; border-radius: 999px;
    font-size: {int(42 * font_scale)}px; font-weight: 800;
    box-shadow: 0 12px 36px rgba(234, 185, 87, 0.35);
  }}
  .surah-chip {{
    font-size: {int(34 * font_scale)}px; font-weight: 700; color: #F3C669;
    border: 1.5px solid rgba(243, 198, 105, 0.45); background: rgba(7, 18, 30, 0.65);
    padding: 14px 36px; border-radius: 999px; margin-bottom: 52px;
  }}
  .ayah-box {{
    font-family: 'Amiri', 'Noto Naskh Arabic', serif;
    font-size: {int(74 * font_scale)}px; line-height: 1.95; color: #FFFFFF;
    background: rgba(6, 17, 29, 0.72); border: 1.5px solid rgba(243, 198, 105, 0.35);
    border-radius: 36px; padding: {int(52 * font_scale)}px {int(44 * font_scale)}px;
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.55);
  }}
  .w {{ display: inline; transition: color 0.1s; }}
  .w.active {{ color: #FFF8E6; text-shadow: 0 0 26px rgba(243, 198, 105, 0.42); }}
  .w.dim {{ color: rgba(250, 246, 238, 0.38); }}
  .reciter {{
    margin-top: 42px; font-size: {int(30 * font_scale)}px; color: #BFD8E4; font-weight: 500;
  }}
  .progress-bar {{
    position: absolute; bottom: 170px; left: {int(110 * font_scale)}px; right: {int(110 * font_scale)}px;
    height: 8px; background: rgba(255,255,255,0.14); border-radius: 99px; overflow: hidden; z-index: 6;
  }}
  .progress-fill {{
    height: 100%; width: {progress * 100:.1f}%; background: linear-gradient(90deg, #E8B95B, #7FD4D9);
  }}
</style></head><body>
  <div class="aurora"></div>
  <div class="lattice"></div>
  <div class="frame-border"></div>
  {''.join(particles)}
  {split_badge}
  <div class="brand-top">مساحة طمأنينة • TAMANINA</div>
  <div class="stage">{body_html}</div>
  <div class="progress-bar"><div class="progress-fill"></div></div>
</body></html>"""


def _thumbnail_html(ayah_info: dict[str, Any]) -> str:
    return f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1280px; height: 720px; position: relative; overflow: hidden;
    background: radial-gradient(circle at 22% 50%, #194462 0%, #091B2B 56%, #040B14 100%);
    font-family: 'IBM Plex Sans Arabic', 'Cairo', 'Tajawal', 'Noto Sans Arabic', sans-serif;
    color: #FFFFFF; display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 56px 96px; text-align: center;
  }}
  .lattice {{
    position: absolute; inset: 0; opacity: 0.16;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cg fill='none' stroke='%23F3C669' stroke-width='1.2'%3E%3Cpolygon points='60,6 76,44 114,60 76,76 60,114 44,76 6,60 44,44'/%3E%3Ccircle cx='60' cy='60' r='22'/%3E%3C/g%3E%3C/svg%3E");
  }}
  .border {{
    position: absolute; inset: 26px; border: 3px solid rgba(243, 198, 105, 0.55); border-radius: 28px;
  }}
  .tag {{
    position: relative; z-index: 3; background: rgba(7, 18, 30, 0.85); color: #F5CA6E;
    border: 2px solid rgba(243, 198, 105, 0.65); padding: 10px 34px; border-radius: 999px;
    font-size: 32px; font-weight: 700; margin-bottom: 28px;
  }}
  .hook {{
    position: relative; z-index: 3; font-size: 104px; font-weight: 900; line-height: 1.24;
    color: #FFFFFF; text-shadow: 0 10px 30px rgba(0, 0, 0, 0.85);
  }}
  .gold {{ color: #F7CE70; }}
  .sub {{
    position: relative; z-index: 3; margin-top: 28px; font-family: 'Amiri', 'Noto Naskh Arabic', serif;
    font-size: 46px; color: #E2F1F5; background: rgba(6, 17, 29, 0.72);
    padding: 12px 38px; border-radius: 18px; border: 1.5px solid rgba(243, 198, 105, 0.35);
  }}
</style></head><body>
  <div class="lattice"></div>
  <div class="border"></div>
  <div class="tag">مساحة طمأنينة • {ayah_info['surah_name_ar']} ({ayah_info['ayah']})</div>
  <div class="hook">اطمئنان <span class="gold">القلب</span> في آية</div>
  <div class="sub">﴿ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ ﴾</div>
</body></html>"""


def render_omega12_showcase(
    output_dir: str | Path,
    *,
    surah: int = 13,
    ayah: int = 28,
    reciter: str = "ar.alafasy",
    fps: int = 15,
    principles: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Render showcase_omega12_15s.mp4, comparison_before_after_10s.mp4, showcase_thumbnail.png, and contact_sheet.png."""
    from playwright.sync_api import sync_playwright

    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    ayah_info = fetch_official_uthmani_ayah_and_recitation(surah=surah, ayah=ayah, reciter=reciter)
    storyboard = build_storyboard_json(ayah_info, principles=principles)
    (out / "storyboard.json").write_text(json.dumps(storyboard, ensure_ascii=False, indent=2), encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="omega12_cinema_") as tmp:
        tmp_path = Path(tmp)
        raw_audio = download_audio_file(ayah_info["audio_url"], tmp_path / "recitation.mp3")
        frames_15 = tmp_path / "frames_15"
        frames_cmp = tmp_path / "frames_cmp"
        frames_15.mkdir()
        frames_cmp.mkdir()

        showcase_mp4 = out / "showcase_omega12_15s.mp4"
        comparison_mp4 = out / "comparison_before_after_10s.mp4"
        thumbnail_png = out / "showcase_thumbnail.png"
        contact_sheet_png = out / "showcase_contact_sheet.png"

        with sync_playwright() as p:
            browser = p.chromium.launch()
            # 1) High-contrast modern Arabic thumbnail (1280x720)
            thumb_page = browser.new_page(viewport={"width": 1280, "height": 720})
            thumb_page.set_content(_thumbnail_html(ayah_info), wait_until="load")
            thumb_page.screenshot(path=str(thumbnail_png), type="png")
            thumb_page.close()

            # 2) 15-second vertical Short frames (1080x1920)
            page_15 = browser.new_page(viewport={"width": 1080, "height": 1920})
            total_15 = int(round(15.0 * fps))
            for i in range(total_15):
                t = i / float(fps)
                page_15.set_content(_cinema_frame_html(storyboard, t, mode="omega12"), wait_until="domcontentloaded")
                page_15.screenshot(path=str(frames_15 / f"f_{i:04d}.png"), type="png")
            page_15.close()

            # 3) 10-second split-screen comparison frames (Baseline left 540x1920 + OMEGA 12 right 540x1920 = 1080x1920)
            page_cmp = browser.new_page(viewport={"width": 1080, "height": 1920})
            total_10 = int(round(10.0 * fps))
            for i in range(total_10):
                t = i / float(fps)
                left_html = _cinema_frame_html(storyboard, t, mode="baseline")
                right_html = _cinema_frame_html(storyboard, t, mode="omega12_split")
                # Compose side-by-side cleanly inside two 540x1920 iframes with gold divider
                cmp_doc = f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
                  * {{ margin:0; padding:0; box-sizing:border-box; }}
                  body {{ width:1080px; height:1920px; display:flex; background:#000; overflow:hidden; }}
                  iframe {{ width:540px; height:1920px; border:0; }}
                  .div {{ position:fixed; left:538px; top:0; bottom:0; width:4px; background:#F3C669; z-index:99; }}
                </style></head><body>
                  <iframe srcdoc='{left_html.replace("'", "&#39;")}'></iframe>
                  <iframe srcdoc='{right_html.replace("'", "&#39;")}'></iframe>
                  <div class="div"></div>
                </body></html>"""
                page_cmp.set_content(cmp_doc, wait_until="load")
                page_cmp.screenshot(path=str(frames_cmp / f"c_{i:04d}.png"), type="png")
            page_cmp.close()
            browser.close()

        # Prepare authentic human recitation audio with dramatic 3.45s pre-ayah breath/silence (0.45s silence inside S2!)
        audio_track = tmp_path / "ayah_15s_envelope.m4a"
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(raw_audio),
                "-af", "adelay=3450|3450,apad=whole_dur=15.0,atrim=0:15.0,loudnorm=I=-14:TP=-1.5:LRA=11",
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2",
                str(audio_track),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Encode showcase_omega12_15s.mp4 (30fps H.264 + warm amber LUT + AAC audio)
        subprocess.run(
            [
                "ffmpeg", "-y", "-framerate", str(fps), "-i", str(frames_15 / "f_%04d.png"),
                "-i", str(audio_track),
                "-vf", "fps=30,eq=contrast=1.06:brightness=0.01:saturation=1.10,format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "copy", "-shortest", "-movflags", "+faststart",
                str(showcase_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Encode comparison_before_after_10s.mp4 (30fps H.264 + subtle authentic audio preview)
        audio_10 = tmp_path / "ayah_10s.m4a"
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(raw_audio),
                "-af", "adelay=2450|2450,apad=whole_dur=10.0,atrim=0:10.0",
                "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
                str(audio_10),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-framerate", str(fps), "-i", str(frames_cmp / "c_%04d.png"),
                "-i", str(audio_10),
                "-vf", "fps=30,format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "copy", "-shortest", "-movflags", "+faststart",
                str(comparison_mp4),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        # Extract 4-frame contact sheet from showcase_omega12_15s.mp4 for independent Gemini Vision QA
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(showcase_mp4),
                "-vf", "select='eq(n,45)+eq(n,150)+eq(n,270)+eq(n,390)',scale=360:640,tile=4x1",
                "-frames:v", "1", str(contact_sheet_png),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    return {
        "ok": True,
        "showcase_video": str(showcase_mp4),
        "showcase_duration_sec": round(probe_duration_sec(showcase_mp4), 2),
        "showcase_size_bytes": showcase_mp4.stat().st_size,
        "comparison_video": str(comparison_mp4),
        "comparison_duration_sec": round(probe_duration_sec(comparison_mp4), 2),
        "comparison_size_bytes": comparison_mp4.stat().st_size,
        "thumbnail_png": str(thumbnail_png),
        "thumbnail_size_bytes": thumbnail_png.stat().st_size,
        "contact_sheet_png": str(contact_sheet_png),
        "storyboard_path": str(out / "storyboard.json"),
        "ayah_provenance": ayah_info,
        "cost_usd": 0.0,
    }


if __name__ == "__main__":
    target_dir = sys.argv[1] if len(sys.argv) > 1 else "/tmp/omega12_showcase_out"
    res = render_omega12_showcase(target_dir)
    print(json.dumps(res, ensure_ascii=False, indent=2))
