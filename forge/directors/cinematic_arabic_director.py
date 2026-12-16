#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Cinema Lab v2: Safe Execution Harness (`forge/directors/cinematic_arabic_director.py`)
========================================================================================================
Zero Fixed Templates — Agent-Authored Creative Direction at Runtime:
  - Codex provides ONLY the safe execution harness:
    Playwright (Headless Chromium with fast direct DOM `window.__renderFrame(t)` updates)
    + FFmpeg + Independent Gemini Vision QA + Hard Policy Validators + Anti-Repetition Guard.
  - The actual creative direction, emotion-matched palette, multi-scene storyboard copy,
    motion/lighting effects, custom SVG ornament, and thumbnail direction are authored LIVE
    at runtime by OMEGA's own cognitive model (`AGT-15` via DeepSeek V4.1 / Gemini 3.8 on
    `/api/omega-control` `action=forge_author_cinema_v2`, logging exact `OMG-TRC-...` in D1!).
  - Vision-guided self-repair loop (up to 3 iterations) feeds exact Gemini Vision defects
    back to OMEGA's agent until honest `Gemini Vision >= 85/100` (never artificial PASS).

Non-negotiable Tamanina hard policies enforced in code:
  - POLICY_QURAN_TTS_FORBIDDEN: Authentic Uthmani text ONLY from `api.alquran.cloud` +
    approved human reciter ONLY (`ar.alafasy`). Zero TTS for Quran!
  - POLICY_NO_ANIMATE_BEINGS_FORBIDDEN: Blocks any human/face/animal/animate-being visual prompt or SVG.
  - NO MUSIC: Zero background music; dramatic 0.45s pre-ayah silence envelope.
"""
from __future__ import annotations

import hashlib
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
    r"(?:no|zero|without|never|avoid|forbid(?:den)?|exclude|free\s+of)\s+(?:any\s+)?(?:human|people|person|man|woman|child|face|portrait|figure|silhouette|character|animal|bird|cat|dog|creature|living\s+being|animate\s+being)s?"
    r"|(?:بدون|بلا|دون|صفر|لا\s*يوجد|عدم\s*وجود|ممنوع|تجنب|خالي(?:اً|ا)?\s*من|خالٍ\s*من|بعيد(?:اً|ا)?\s*عن)\s+(?:أي\s+)?(?:بشر|إنسان|انسان|شخص|أشخاص|رجل|امرأة|طفل|وجه|وجوه|ذوات\s*أرواح|كائنات\s*حية|حيوان|طائر|قط|قطة)",
    re.IGNORECASE,
)
ANIMATE_FORBIDDEN_RE = re.compile(
    r"\b(?:human|person|people|man|woman|boy|girl|child|children|face|faces|portrait|silhouette|human\s+figure|animal|animals|bird|birds|cat|cats|dog|dogs|creature|animate\s+being|living\s+being)\b"
    r"|(?<![\u0600-\u06FF])(?:ال)?(?:إنسان|انسان|بشر|شخص|أشخاص|رجل|امرأة|طفل|أطفال|وجه\s+إنسان|بورتريه|حيوان|حيوانات|طائر|طيور|قطة|كلب|ذوات\s+أرواح|كائنات\s+حية)(?![\u0600-\u06FF])",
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


def compute_design_signature_hash(authored_spec: dict[str, Any]) -> str:
    core = {
        "design_signature": authored_spec.get("design_signature"),
        "palette": authored_spec.get("palette"),
        "geometric_style": (authored_spec.get("motion_fx") or {}).get("geometric_style"),
        "hook_headline_ar": authored_spec.get("hook_headline_ar"),
    }
    return hashlib.sha256(json.dumps(core, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:16]


def verify_anti_repetition(authored_spec: dict[str, Any], prior_signatures: list[str] | None = None) -> dict[str, Any]:
    sig_hash = compute_design_signature_hash(authored_spec)
    slug = str(authored_spec.get("design_signature") or "").strip().lower()
    priors = {str(s).strip().lower() for s in (prior_signatures or []) if s}
    repeated = (sig_hash in priors) or (bool(slug) and slug in priors)
    return {
        "ok": not repeated,
        "signature_hash": sig_hash,
        "design_signature": slug or sig_hash,
        "code": "ANTI_REPETITION_DUPLICATE_DESIGN" if repeated else "UNIQUE_AGENT_AUTHORED_DESIGN",
    }


def fetch_official_uthmani_ayah_and_recitation(surah: int = 13, ayah: int = 28, reciter: str = "ar.alafasy") -> dict[str, Any]:
    allowed_reciters = {"ar.alafasy", "ar.husary", "ar.minshawi"}
    if reciter not in allowed_reciters:
        raise RuntimeError(f"POLICY_QURAN_TTS_FORBIDDEN:UNAPPROVED_RECITER:{reciter}")

    def _get_json(url: str) -> dict[str, Any]:
        req = urllib.request.Request(url, headers={"User-Agent": "P2Media-OMEGA12-CinemaLab/2.0"})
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


def request_agent_authored_cinema_spec(
    ayah_info: dict[str, Any],
    *,
    base_url: str,
    bridge_key: str,
    scout_principles: list[dict[str, Any]] | None = None,
    synapse_v2_hint: str = "",
    vision_feedback: dict[str, Any] | None = None,
    forbidden_signatures: list[str] | None = None,
    iteration: int = 1,
) -> dict[str, Any]:
    """Call live OMEGA cognitive engine (`forge_author_cinema_v2`) so OMEGA's own agent authors the scene!"""
    payload = {
        "action": "forge_author_cinema_v2",
        "channel_id": "tamanina_space",
        "ayah_uthmani": ayah_info["text_uthmani"],
        "surah_name_ar": ayah_info["surah_name_ar"],
        "ayah_num": ayah_info["ayah"],
        "scout_principles": scout_principles or [],
        "synapse_v2_hint": synapse_v2_hint,
        "vision_feedback": vision_feedback,
        "forbidden_signatures": forbidden_signatures or [],
        "iteration": iteration,
    }
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/omega-control",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {bridge_key}",
            "Content-Type": "application/json",
            "User-Agent": "P2Media-OMEGA12-CinemaHarness/2.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=180) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if not res.get("ok") or not isinstance(res.get("authored_spec"), dict):
        raise RuntimeError(f"AGENT_AUTHOR_FAILED:{res}")
    # Double-check hard policy gate locally in harness as defense-in-depth!
    gate = enforce_no_animate_beings_python(json.dumps(res["authored_spec"], ensure_ascii=False), "tamanina_space")
    if gate["blocked"]:
        raise RuntimeError(f"{gate['code']}:{gate['matched_terms']}")
    return res


def download_audio_file(url: str, dest: Path) -> Path:
    req = urllib.request.Request(url, headers={"User-Agent": "P2Media-OMEGA12-CinemaLab/2.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        dest.write_bytes(resp.read())
    return dest


def probe_duration_sec(media_path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(media_path)],
        text=True,
    ).strip()
    return float(out or 0.0)


def build_storyboard_json(
    ayah_info: dict[str, Any],
    principles: list[dict[str, Any]] | None = None,
    authored_spec: dict[str, Any] | None = None,
) -> dict[str, Any]:
    spec = authored_spec or {}
    pal = spec.get("palette") if isinstance(spec.get("palette"), dict) else {}
    fx = spec.get("motion_fx") if isinstance(spec.get("motion_fx"), dict) else {}
    visual_desc = f"Agent-authored serene geometry ({fx.get('geometric_style', 'octagram')}), zero animate beings, zero music"
    rendered_fields = {
        k: v for k, v in spec.items() if k not in ("rationale_ar",)
    }
    if isinstance(rendered_fields.get("custom_svg_ornament"), str):
        rendered_fields["custom_svg_ornament"] = re.sub(r"<!--.*?-->", "", rendered_fields["custom_svg_ornament"], flags=re.S)
    gate = enforce_no_animate_beings_python(json.dumps(rendered_fields, ensure_ascii=False) + " " + visual_desc, "tamanina_space")
    if gate["blocked"]:
        raise RuntimeError(f"{gate['code']}:{gate['matched_terms']}")
    return {
        "storyboard_id": f"OMEGA12-V2-{ayah_info['surah']}-{ayah_info['ayah']}-{compute_design_signature_hash(spec)[:8]}",
        "channel_id": "tamanina_space",
        "aspect_ratio": "9:16",
        "resolution": [1080, 1920],
        "fps": 30,
        "duration_sec": 15.0,
        "agent_authored": bool(authored_spec),
        "design_signature": str(spec.get("design_signature") or "agent-authored-v2"),
        "palette": {
            "bg_top": str(pal.get("bg_top") or "#0C273D"),
            "bg_mid": str(pal.get("bg_mid") or "#061626"),
            "bg_bottom": str(pal.get("bg_bottom") or "#020810"),
            "accent_gold": str(pal.get("accent_gold") or "#F6C967"),
            "accent_glow": str(pal.get("accent_glow") or "#5ED3DB"),
            "text_primary": str(pal.get("text_primary") or "#FFFFFF"),
            "text_secondary": str(pal.get("text_secondary") or "#CBE3EC"),
            "card_bg": str(pal.get("card_bg") or "rgba(5, 16, 28, 0.78)"),
        },
        "motion_fx": {
            "camera_zoom_end": float(fx.get("camera_zoom_end") or 1.09),
            "particle_count": min(90, max(24, int(fx.get("particle_count") or 56))),
            "light_rays_count": min(12, max(4, int(fx.get("light_rays_count") or 7))),
            "geometric_style": str(fx.get("geometric_style") or "arabesque_arch"),
            "glow_pulse_speed": float(fx.get("glow_pulse_speed") or 1.6),
        },
        "custom_svg_ornament": _sanitize_svg_ornament(str(spec.get("custom_svg_ornament") or "")),
        "scout_principles_applied": [p.get("id") for p in (principles or [])],
        "policies_enforced": {
            "POLICY_QURAN_TTS_FORBIDDEN": True,
            "POLICY_NO_ANIMATE_BEINGS_FORBIDDEN": True,
            "NO_MUSIC": True,
        },
        "ayah": ayah_info,
        "copy": {
            "hook_kicker_ar": str(spec.get("hook_kicker_ar") or "لحظة سكون لقلبك"),
            "hook_headline_ar": str(spec.get("hook_headline_ar") or "ليه قلبك لسه قلقان؟"),
            "hook_pill_ar": str(spec.get("hook_pill_ar") or "الطمأنينة في آية واحدة"),
            "outro_headline_ar": str(spec.get("outro_headline_ar") or "اذكر الله الآن بقلب هادئ"),
            "outro_pill_ar": str(spec.get("outro_pill_ar") or "احفظ الآية لوقت الضيق"),
            "thumbnail_badge_ar": str(spec.get("thumbnail_badge_ar") or f"مساحة طمأنينة • {ayah_info['surah_name_ar']}"),
            "thumbnail_hook_main_ar": str(spec.get("thumbnail_hook_main_ar") or "اطمئنان القلب"),
            "thumbnail_highlight_word_ar": str(spec.get("thumbnail_highlight_word_ar") or "بذكر الله"),
        },
    }


def _sanitize_svg_ornament(raw_svg: str) -> str:
    """Allow safe geometric SVG markup authored by the agent; strip scripts/event handlers."""
    s = raw_svg.strip()
    if not s.lower().startswith("<svg"):
        return ""
    s = re.sub(r"<script[\s\S]*?</script>", "", s, flags=re.IGNORECASE)
    s = re.sub(r"\son\w+\s*=\s*['\"][^'\"]*['\"]", "", s, flags=re.IGNORECASE)
    if enforce_no_animate_beings_python(s, "tamanina_space")["blocked"]:
        return ""
    return s[:4000]


def _build_direct_dom_v2_player_html(storyboard: dict[str, Any], *, split_compare: bool = False) -> str:
    """Single-load interactive HTML5/CSS/SVG/Canvas harness driven at ~15fps via `window.__renderFrame(t)`."""
    sb_json = json.dumps(storyboard, ensure_ascii=False)
    pal = storyboard["palette"]
    ayah = storyboard["ayah"]
    copy = storyboard["copy"]
    ornament = storyboard.get("custom_svg_ornament") or ""
    width = 1080
    stage_left = 540 if split_compare else 0
    stage_w = 540 if split_compare else 1080
    fscale = 0.56 if split_compare else 1.0

    baseline_panel = ""
    if split_compare:
        baseline_panel = f"""
        <div id="v1-panel">
          <div class="v1-tag">BEFORE • v1 Static Template</div>
          <div id="v1-text">{copy['hook_headline_ar']}</div>
          <div class="v1-sub">{ayah['surah_name_ar']} : {ayah['ayah']}</div>
        </div>
        <div id="split-divider"></div>
        """

    after_tag = '<div class="v2-tag">AFTER • OMEGA 12 v2 (Agent-Authored)</div>' if split_compare else ""

    return f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cairo:wght@700;900&family=IBM+Plex+Sans+Arabic:wght@500;700&display=swap" rel="stylesheet">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: {width}px; height: 1920px; overflow: hidden; background: #020810; position: relative;
    font-family: 'IBM Plex Sans Arabic', 'Cairo', 'Noto Sans Arabic', sans-serif;
    -webkit-font-smoothing: antialiased;
  }}
  #v1-panel {{
    position: absolute; left: 0; top: 0; width: 540px; height: 1920px;
    background: #141923; color: #d1d5db; display: flex; flex-direction: column;
    justify-content: center; align-items: center; padding: 48px; text-align: center;
    font-family: 'Amiri', 'Noto Naskh Arabic', serif; z-index: 4;
  }}
  .v1-tag {{
    position: absolute; top: 88px; background: #374151; color: #e5e7eb;
    padding: 12px 22px; border-radius: 10px; font-size: 22px; font-family: 'Cairo', sans-serif; font-weight: 700;
  }}
  #v1-text {{ font-size: 44px; line-height: 1.75; }}
  .v1-sub {{ margin-top: 22px; font-size: 24px; color: #9ca3af; }}
  #split-divider {{
    position: absolute; left: 538px; top: 0; width: 4px; height: 1920px;
    background: linear-gradient(180deg, transparent, {pal['accent_gold']}, transparent); z-index: 20;
  }}
  #v2-root {{
    position: absolute; left: {stage_left}px; top: 0; width: {stage_w}px; height: 1920px;
    overflow: hidden;
    background: radial-gradient(circle at 50% 22%, {pal['bg_top']} 0%, {pal['bg_mid']} 52%, {pal['bg_bottom']} 100%);
  }}
  #fx-canvas {{ position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; }}
  #agent-svg {{ position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.22; z-index: 2; pointer-events: none; }}
  #agent-svg svg {{ width: 100%; height: 100%; }}
  .arch-frame {{
    position: absolute; top: 76px; bottom: 118px; left: {int(46 * fscale)}px; right: {int(46 * fscale)}px;
    border: 2.5px solid rgba(246, 201, 103, 0.48); border-radius: 38px;
    box-shadow: inset 0 0 90px rgba(246, 201, 103, 0.14), 0 0 40px rgba(0, 0, 0, 0.55);
    z-index: 3; pointer-events: none;
  }}
  .arch-inner {{
    position: absolute; top: 92px; bottom: 134px; left: {int(62 * fscale)}px; right: {int(62 * fscale)}px;
    border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 28px; z-index: 3; pointer-events: none;
  }}
  .brand-top {{
    position: absolute; top: 130px; left: 0; right: 0; text-align: center; z-index: 8;
    font-family: 'Cairo', sans-serif; font-size: {int(36 * fscale)}px; font-weight: 900;
    color: {pal['accent_gold']}; text-shadow: 0 4px 18px rgba(0,0,0,0.7);
  }}
  .v2-tag {{
    position: absolute; top: 88px; left: 50%; transform: translateX(-50%); z-index: 12;
    background: linear-gradient(90deg, {pal['accent_gold']}, #FFE5A3); color: #05111E;
    padding: 12px 20px; border-radius: 10px; font-size: 20px; font-family: 'Cairo', sans-serif; font-weight: 900; white-space: nowrap;
  }}
  #stage {{
    position: relative; z-index: 7; width: 100%; height: 100%;
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 230px {int(86 * fscale)}px 310px; text-align: center;
  }}
  .kicker {{
    font-family: 'Cairo', sans-serif; font-size: {int(42 * fscale)}px; font-weight: 700;
    color: {pal['accent_glow']}; margin-bottom: 28px; text-shadow: 0 4px 20px rgba(0,0,0,0.75);
  }}
  .headline {{
    font-family: 'Cairo', sans-serif; font-size: {int(92 * fscale)}px; font-weight: 900;
    line-height: 1.32; color: {pal['text_primary']};
    text-shadow: 0 10px 36px rgba(0,0,0,0.85); margin-bottom: 44px;
  }}
  .gold-pill {{
    background: linear-gradient(135deg, {pal['accent_gold']}, #FFF0C4); color: #061320;
    padding: {int(24 * fscale)}px {int(52 * fscale)}px; border-radius: 999px;
    font-family: 'Cairo', sans-serif; font-size: {int(44 * fscale)}px; font-weight: 900;
    box-shadow: 0 14px 44px rgba(246, 201, 103, 0.42);
  }}
  .surah-chip {{
    font-family: 'Cairo', sans-serif; font-size: {int(36 * fscale)}px; font-weight: 700;
    color: {pal['accent_gold']}; background: rgba(4, 14, 25, 0.86);
    border: 2px solid rgba(246, 201, 103, 0.65); padding: 14px 40px; border-radius: 999px;
    margin-bottom: 48px; box-shadow: 0 8px 28px rgba(0,0,0,0.5);
  }}
  .ayah-card {{
    font-family: 'Amiri', 'Noto Naskh Arabic', serif;
    font-size: {int(82 * fscale)}px; font-weight: 700; line-height: 1.92;
    color: #FFFFFF; background: {pal['card_bg']};
    border: 2px solid rgba(246, 201, 103, 0.55); border-radius: 40px;
    padding: {int(58 * fscale)}px {int(48 * fscale)}px;
    box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72), inset 0 0 40px rgba(246, 201, 103, 0.08);
  }}
  .w.on {{ color: #FFF9EA; text-shadow: 0 0 28px rgba(246, 201, 103, 0.58); }}
  .w.dim {{ color: rgba(255, 255, 255, 0.36); }}
  .reciter {{
    margin-top: 40px; font-family: 'IBM Plex Sans Arabic', sans-serif;
    font-size: {int(34 * fscale)}px; font-weight: 700; color: {pal['text_secondary']};
    background: rgba(4, 14, 25, 0.72); padding: 12px 32px; border-radius: 999px;
  }}
  .prog-track {{
    position: absolute; bottom: 164px; left: {int(100 * fscale)}px; right: {int(100 * fscale)}px;
    height: 10px; background: rgba(255,255,255,0.16); border-radius: 99px; overflow: hidden; z-index: 9;
  }}
  #prog-fill {{
    height: 100%; width: 0%; background: linear-gradient(90deg, {pal['accent_gold']}, {pal['accent_glow']});
  }}
</style></head><body>
{baseline_panel}
<div id="v2-root">
  <canvas id="fx-canvas" width="{stage_w}" height="1920"></canvas>
  <div id="agent-svg">{ornament}</div>
  <div class="arch-frame"></div>
  <div class="arch-inner"></div>
  {after_tag}
  <div class="brand-top">✦ مساحة طمأنينة ✦</div>
  <div id="stage"></div>
  <div class="prog-track"><div id="prog-fill"></div></div>
</div>
<script>
const SB = {sb_json};
const SPLIT = {str(split_compare).lower()};
const canvas = document.getElementById('fx-canvas');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const progFill = document.getElementById('prog-fill');
const v1Text = document.getElementById('v1-text');
const words = SB.ayah.text_uthmani.split(/\\s+/);

function drawCanvas(t) {{
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const prog = Math.min(1, Math.max(0, t / SB.duration_sec));
  const zoom = 1 + (SB.motion_fx.camera_zoom_end - 1) * prog;

  ctx.save();
  ctx.translate(W/2, H/2);
  ctx.scale(zoom, zoom);
  ctx.translate(-W/2, -H/2);

  // 1) Volumetric golden & teal aurora light beams (pure geometry/light, zero animate beings!)
  const rays = SB.motion_fx.light_rays_count || 7;
  for (let i = 0; i < rays; i++) {{
    const angle = -0.35 + (i / Math.max(1, rays - 1)) * 0.7 + Math.sin(t * 0.45 + i) * 0.04;
    ctx.save();
    ctx.translate(W * 0.5, -140);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(0, 0, 0, H * 1.15);
    grad.addColorStop(0, 'rgba(246, 201, 103, 0.20)');
    grad.addColorStop(0.45, 'rgba(94, 211, 219, 0.07)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-58, 0, 116, H * 1.15);
    ctx.restore();
  }}

  // 2) Rotating luminous Islamic octagram / celestial rings watermark
  ctx.save();
  ctx.translate(W * 0.5, H * 0.46);
  ctx.rotate(t * 0.045);
  ctx.strokeStyle = 'rgba(246, 201, 103, 0.16)';
  ctx.lineWidth = 2;
  for (let r = 180; r <= 440; r += 85) {{
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }}
  for (let k = 0; k < 2; k++) {{
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-260, -260, 520, 520);
  }}
  ctx.restore();

  // 3) Atmospheric bokeh golden dust particles rising gently
  const n = SB.motion_fx.particle_count || 56;
  for (let i = 0; i < n; i++) {{
    const seed = i * 97.31;
    const px = ((seed * 13.7 + Math.sin(t * 0.5 + i) * 28) % W + W) % W;
    const speed = 18 + (i % 6) * 9;
    const py = ((seed * 29.3 - t * speed) % H + H) % H;
    const rad = 2.5 + (i % 5) * 2.2;
    const alpha = 0.18 + 0.52 * (0.5 + 0.5 * Math.sin(t * (SB.motion_fx.glow_pulse_speed || 1.6) + i));
    const g = ctx.createRadialGradient(px, py, 0, px, py, rad * 3.2);
    g.addColorStop(0, `rgba(255, 232, 168, ${{alpha.toFixed(2)}})`);
    g.addColorStop(1, 'rgba(246, 201, 103, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, rad * 3.2, 0, Math.PI * 2);
    ctx.fill();
  }}
  ctx.restore();
}}

window.__renderFrame = function(t) {{
  drawCanvas(t);
  const dur = SPLIT ? 10.0 : SB.duration_sec;
  progFill.style.width = `${{Math.min(100, Math.max(0, (t / dur) * 100)).toFixed(1)}}%`;
  if (v1Text) {{
    v1Text.textContent = t >= 2.2 ? SB.ayah.text_uthmani : SB.copy.hook_headline_ar;
  }}

  const s1End = SPLIT ? 2.4 : 3.0;
  const s2End = SPLIT ? 8.2 : 12.0;
  let fade = 1.0;
  let html = '';
  if (t < s1End) {{
    fade = Math.min(1, t / 0.45) * Math.min(1, (s1End - t) / 0.35);
    html = `<div class="kicker">${{SB.copy.hook_kicker_ar}}</div>
            <div class="headline">${{SB.copy.hook_headline_ar}}</div>
            <div class="gold-pill">${{SB.copy.hook_pill_ar}}</div>`;
  }} else if (t < s2End) {{
    const lt = (t - s1End) / (s2End - s1End);
    fade = Math.min(1, (t - s1End) / 0.5) * Math.min(1, (s2End - t) / 0.4);
    const activeCount = Math.min(words.length, Math.max(1, Math.ceil(lt * (words.length + 1))));
    const spans = words.map((w, idx) => `<span class="w ${{idx < activeCount ? 'on' : 'dim'}}">${{w}}</span>`).join(' ');
    html = `<div class="surah-chip">✦ ${{SB.ayah.surah_name_ar}} • آية ${{SB.ayah.ayah}} ✦</div>
            <div class="ayah-card">﴿ ${{spans}} ﴾</div>
            <div class="reciter">تلاوة: مشاري راشد العفاسي</div>`;
  }} else {{
    fade = Math.min(1, (t - s2End) / 0.45);
    html = `<div class="kicker">مساحة طمأنينة</div>
            <div class="headline">${{SB.copy.outro_headline_ar}}</div>
            <div class="gold-pill">${{SB.copy.outro_pill_ar}}</div>`;
  }}
  stage.style.opacity = Math.max(0.08, Math.min(1, fade)).toFixed(3);
  stage.style.transform = `translateY(${{((1 - Math.max(0, Math.min(1, fade))) * 18).toFixed(1)}}px)`;
  stage.innerHTML = html;
}};
window.__renderFrame(0);
</script></body></html>"""


def _build_v2_thumbnail_html(storyboard: dict[str, Any]) -> str:
    pal = storyboard["palette"]
    copy = storyboard["copy"]
    ayah = storyboard["ayah"]
    return f"""<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Amiri:wght@700&family=Cairo:wght@800;900&display=swap" rel="stylesheet">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1280px; height: 720px; position: relative; overflow: hidden;
    background: radial-gradient(circle at 50% 28%, {pal['bg_top']} 0%, {pal['bg_mid']} 55%, {pal['bg_bottom']} 100%);
    font-family: 'Cairo', 'Noto Sans Arabic', sans-serif; color: #FFFFFF;
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 48px 88px; text-align: center;
  }}
  .glow {{
    position: absolute; width: 920px; height: 420px; top: -110px; left: 180px;
    background: radial-gradient(ellipse, rgba(246, 201, 103, 0.34), transparent 70%);
  }}
  .arch {{
    position: absolute; inset: 22px; border: 3.5px solid rgba(246, 201, 103, 0.68); border-radius: 30px;
    box-shadow: inset 0 0 80px rgba(246, 201, 103, 0.14);
  }}
  .badge {{
    position: relative; z-index: 4; background: rgba(4, 14, 25, 0.9); color: {pal['accent_gold']};
    border: 2px solid rgba(246, 201, 103, 0.72); padding: 10px 38px; border-radius: 999px;
    font-size: 34px; font-weight: 800; margin-bottom: 24px;
  }}
  .hook {{
    position: relative; z-index: 4; font-size: 112px; font-weight: 900; line-height: 1.18;
    color: #FFFFFF; text-shadow: 0 12px 34px rgba(0,0,0,0.92);
  }}
  .gold {{ color: {pal['accent_gold']}; text-shadow: 0 0 36px rgba(246, 201, 103, 0.5); }}
  .ayah-pill {{
    position: relative; z-index: 4; margin-top: 26px; font-family: 'Amiri', 'Noto Naskh Arabic', serif;
    font-size: 50px; font-weight: 700; color: #FFF8E6; background: rgba(4, 14, 25, 0.84);
    padding: 12px 44px; border-radius: 20px; border: 2px solid rgba(246, 201, 103, 0.48);
  }}
</style></head><body>
  <div class="glow"></div>
  <div class="arch"></div>
  <div class="badge">✦ {copy['thumbnail_badge_ar']} ✦</div>
  <div class="hook">{copy['thumbnail_hook_main_ar']} <span class="gold">{copy['thumbnail_highlight_word_ar']}</span></div>
  <div class="ayah-pill">﴿ {ayah['text_uthmani']} ﴾</div>
</body></html>"""


def render_v2_from_storyboard(
    output_dir: str | Path,
    storyboard: dict[str, Any],
    *,
    fps: int = 15,
    render_comparison: bool = True,
) -> dict[str, Any]:
    """Ultra-fast direct DOM Playwright + FFmpeg harness rendering v2 video, thumbnail, and v1-vs-v2 comparison."""
    from playwright.sync_api import sync_playwright

    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    ayah_info = storyboard["ayah"]
    (out / "storyboard_v2.json").write_text(json.dumps(storyboard, ensure_ascii=False, indent=2), encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="omega12_v2_") as tmp:
        tmp_path = Path(tmp)
        raw_audio = download_audio_file(ayah_info["audio_url"], tmp_path / "recitation.mp3")
        frames_15 = tmp_path / "frames_15"
        frames_cmp = tmp_path / "frames_cmp"
        frames_15.mkdir()
        frames_cmp.mkdir()

        showcase_mp4 = out / "showcase_omega12_v2_15s.mp4"
        comparison_mp4 = out / "comparison_v1_vs_v2_10s.mp4"
        thumbnail_png = out / "showcase_v2_thumbnail.png"
        contact_sheet_png = out / "showcase_v2_contact_sheet.png"

        with sync_playwright() as p:
            browser = p.chromium.launch()
            # 1) High-contrast mobile-legible thumbnail (1280x720)
            tp = browser.new_page(viewport={"width": 1280, "height": 720})
            tp.set_content(_build_v2_thumbnail_html(storyboard), wait_until="networkidle")
            tp.evaluate("document.fonts.ready")
            tp.screenshot(path=str(thumbnail_png), type="png")
            tp.close()

            # 2) 15s Vertical Short via SINGLE-LOAD Direct DOM updates (fast!)
            p15 = browser.new_page(viewport={"width": 1080, "height": 1920})
            p15.set_content(_build_direct_dom_v2_player_html(storyboard, split_compare=False), wait_until="networkidle")
            p15.evaluate("document.fonts.ready")
            total_15 = int(round(15.0 * fps))
            for i in range(total_15):
                p15.evaluate(f"window.__renderFrame({i / float(fps):.4f})")
                p15.screenshot(path=str(frames_15 / f"f_{i:04d}.png"), type="png")
            p15.close()

            # 3) 10s v1 Template vs v2 Agent-Authored Split Comparison via SINGLE-LOAD Direct DOM!
            if render_comparison:
                pcmp = browser.new_page(viewport={"width": 1080, "height": 1920})
                pcmp.set_content(_build_direct_dom_v2_player_html(storyboard, split_compare=True), wait_until="networkidle")
                pcmp.evaluate("document.fonts.ready")
                total_10 = int(round(10.0 * fps))
                for i in range(total_10):
                    pcmp.evaluate(f"window.__renderFrame({i / float(fps):.4f})")
                    pcmp.screenshot(path=str(frames_cmp / f"c_{i:04d}.png"), type="png")
                pcmp.close()
            browser.close()

        # Authentic human recitation with 3.45s lead (0.45s dramatic silence inside S2), zero music
        audio_15 = tmp_path / "ayah_15s.m4a"
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(raw_audio),
                "-af", "adelay=3450|3450,apad=whole_dur=15.0,atrim=0:15.0,loudnorm=I=-14:TP=-1.5:LRA=11",
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", str(audio_15),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-framerate", str(fps), "-i", str(frames_15 / "f_%04d.png"),
                "-i", str(audio_15),
                "-vf", "fps=30,eq=contrast=1.05:brightness=0.01:saturation=1.08,format=yuv420p",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
                "-c:a", "copy", "-shortest", "-movflags", "+faststart", str(showcase_mp4),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

        if render_comparison:
            audio_10 = tmp_path / "ayah_10s.m4a"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", str(raw_audio),
                    "-af", "adelay=2450|2450,apad=whole_dur=10.0,atrim=0:10.0",
                    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", str(audio_10),
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-framerate", str(fps), "-i", str(frames_cmp / "c_%04d.png"),
                    "-i", str(audio_10),
                    "-vf", "fps=30,format=yuv420p",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-c:a", "copy", "-shortest", "-movflags", "+faststart", str(comparison_mp4),
                ],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )

        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(showcase_mp4),
                "-vf", "select='eq(n,45)+eq(n,150)+eq(n,270)+eq(n,390)',scale=360:640,tile=4x1",
                "-frames:v", "1", str(contact_sheet_png),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )

    return {
        "ok": True,
        "showcase_video": str(showcase_mp4),
        "showcase_duration_sec": round(probe_duration_sec(showcase_mp4), 2),
        "showcase_size_bytes": showcase_mp4.stat().st_size,
        "comparison_video": str(comparison_mp4) if render_comparison else None,
        "comparison_duration_sec": round(probe_duration_sec(comparison_mp4), 2) if render_comparison else None,
        "comparison_size_bytes": comparison_mp4.stat().st_size if render_comparison else None,
        "thumbnail_png": str(thumbnail_png),
        "thumbnail_size_bytes": thumbnail_png.stat().st_size,
        "contact_sheet_png": str(contact_sheet_png),
        "storyboard_path": str(out / "storyboard_v2.json"),
        "ayah_provenance": ayah_info,
        "cost_usd": 0.0,
    }


def render_agent_authored_v2_with_vision_repair(
    output_dir: str | Path,
    *,
    base_url: str,
    bridge_key: str,
    surah: int = 13,
    ayah: int = 28,
    reciter: str = "ar.alafasy",
    scout_principles: list[dict[str, Any]] | None = None,
    synapse_v2_hint: str = "",
    max_iterations: int = 3,
    min_vision_score: float = 85.0,
    fps: int = 15,
) -> dict[str, Any]:
    """Full Cinema Lab v2 Loop: Agent authors HTML5/CSS/SVG/Canvas -> Harness renders -> Gemini Vision QA -> up to 3 self-repair loops."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "video_fx"))
    from vision_scorecard import evaluate_with_gemini_vision

    ayah_info = fetch_official_uthmani_ayah_and_recitation(surah=surah, ayah=ayah, reciter=reciter)
    forbidden_sigs: list[str] = []
    history: list[dict[str, Any]] = []
    vision_feedback: dict[str, Any] | None = None
    best_bundle: dict[str, Any] | None = None

    for it in range(1, max(1, min(3, max_iterations)) + 1):
        try:
            author_res = request_agent_authored_cinema_spec(
                ayah_info,
                base_url=base_url,
                bridge_key=bridge_key,
                scout_principles=scout_principles,
                synapse_v2_hint=synapse_v2_hint,
                vision_feedback=vision_feedback,
                forbidden_signatures=forbidden_sigs,
                iteration=it,
            )
            spec = author_res["authored_spec"]
            anti_rep = verify_anti_repetition(spec, forbidden_sigs)
            forbidden_sigs.append(anti_rep["signature_hash"])
            if anti_rep["design_signature"]:
                forbidden_sigs.append(anti_rep["design_signature"])

            storyboard = build_storyboard_json(ayah_info, principles=scout_principles, authored_spec=spec)
            render_res = render_v2_from_storyboard(output_dir, storyboard, fps=fps, render_comparison=(it == 1))
            vision_res = evaluate_with_gemini_vision(
                render_res["contact_sheet_png"],
                render_res["thumbnail_png"],
                render_res["showcase_video"],
                min_score=min_vision_score,
            )
        except Exception as exc:
            if best_bundle is not None:
                history.append({"iteration": it, "repair_error": f"{type(exc).__name__}: {exc}"})
                break
            raise
        score_val = float(vision_res.get("total_score") or 0.0)
        entry = {
            "iteration": it,
            "trace_id": author_res["trace_id"],
            "provider": author_res.get("provider"),
            "model": author_res.get("model"),
            "response_id": author_res.get("response_id"),
            "design_signature": storyboard["design_signature"],
            "anti_repetition": anti_rep,
            "vision_status": vision_res.get("status"),
            "vision_model": vision_res.get("model"),
            "vision_response_id": vision_res.get("response_id"),
            "vision_total_score": vision_res.get("total_score"),
            "vision_passed": vision_res.get("passed"),
            "vision_dimensions": vision_res.get("dimensions"),
            "vision_defects": vision_res.get("defects"),
        }
        history.append(entry)
        if best_bundle is None or score_val >= float((best_bundle["vision_qa"].get("total_score") or 0.0)):
            best_bundle = {
                "author_receipt": author_res,
                "storyboard": storyboard,
                "render": render_res,
                "vision_qa": vision_res,
                "winning_iteration": it,
            }
        if vision_res.get("passed") is True or vision_res.get("status") == "DEFERRED_GEMINI_429":
            break
        vision_feedback = {
            "previous_score": vision_res.get("total_score"),
            "dimensions": vision_res.get("dimensions"),
            "defects": vision_res.get("defects"),
            "summary_ar": vision_res.get("summary_ar"),
        }

    assert best_bundle is not None
    # Re-render the winning iteration's full comparison_v1_vs_v2_10s.mp4 cleanly if winning_iteration > 1
    if best_bundle["winning_iteration"] > 1:
        best_bundle["render"] = render_v2_from_storyboard(
            output_dir, best_bundle["storyboard"], fps=fps, render_comparison=True
        )

    return {
        "ok": True,
        "iterations_executed": len(history),
        "self_repair_count": max(0, len(history) - 1),
        "winning_iteration": best_bundle["winning_iteration"],
        "agent_trace_id": best_bundle["author_receipt"]["trace_id"],
        "agent_provider": best_bundle["author_receipt"].get("provider"),
        "agent_model": best_bundle["author_receipt"].get("model"),
        "agent_response_id": best_bundle["author_receipt"].get("response_id"),
        "design_signature": best_bundle["storyboard"]["design_signature"],
        "render": best_bundle["render"],
        "vision_qa": best_bundle["vision_qa"],
        "iterations_history": history,
        "cost_usd": 0.0,
    }


# Backward-compatible helper for any direct callers
def render_omega12_showcase(output_dir: str | Path, *, surah: int = 13, ayah: int = 28, reciter: str = "ar.alafasy", fps: int = 15, principles: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    ayah_info = fetch_official_uthmani_ayah_and_recitation(surah=surah, ayah=ayah, reciter=reciter)
    sb = build_storyboard_json(ayah_info, principles=principles, authored_spec=None)
    return render_v2_from_storyboard(output_dir, sb, fps=fps, render_comparison=True)
