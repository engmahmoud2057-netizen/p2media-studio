#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Cinema Lab Independent Gemini Vision Scorecard (`forge/video_fx/vision_scorecard.py`)
======================================================================================================
Evaluates rendered Cinema Lab artifacts against the `Modern Visual Scorecard >= 85/100`:
  - Arabic Typography & RTL Shaping (25%)
  - Motion & Cinematic Polish (25%)
  - Mobile Readability & Contrast (25%)
  - Brand & Policy Compliance (25%: POLICY_RELIGIOUS_MODESTY_GUARD, Tamanina serene identity)

Uses the qualified Gemini cascade (`gemini-3.8-flash -> gemini-3.7-flash -> gemini-3.6-flash`).
Gracefully defers to `10:05 Cairo` on HTTP 429 (never pays, never fakes a PASS score!).
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

QUALIFIED_GEMINI_VISION_CASCADE = (
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
)
SANDBASE_VISION_FALLBACK_CASCADE = (
    "deepseek/deepseek-v4.1-flash:free",  # free only: a direct paid call here would bypass the Founder daily cap ledger
)
VISION_DEFER_CAIRO_SLOT = "10:05"


def measure_objective_media_metrics(video_path: Path, thumbnail_path: Path) -> dict[str, Any]:
    """Objective technical checks via ffprobe + Pillow contrast/luminance inspection."""
    from PIL import Image, ImageStat

    probe = json.loads(
        subprocess.check_output(
            [
                "ffprobe", "-v", "error", "-show_format", "-show_streams",
                "-of", "json", str(video_path),
            ],
            text=True,
        )
    )
    streams = probe.get("streams") or []
    vstream = next((s for s in streams if s.get("codec_type") == "video"), {})
    astream = next((s for s in streams if s.get("codec_type") == "audio"), {})
    duration_sec = float((probe.get("format") or {}).get("duration") or 0.0)

    im = Image.open(thumbnail_path).convert("L")
    stat = ImageStat.Stat(im)
    extrema = stat.extrema[0]
    stddev = float(stat.stddev[0])
    return {
        "width": int(vstream.get("width") or 0),
        "height": int(vstream.get("height") or 0),
        "has_audio_stream": bool(astream),
        "duration_sec": round(duration_sec, 2),
        "thumbnail_luminance_stddev": round(stddev, 2),
        "thumbnail_dynamic_range": int(extrema[1] - extrema[0]),
        "technical_pass": bool(
            int(vstream.get("width") or 0) == 1080
            and int(vstream.get("height") or 0) == 1920
            and bool(astream)
            and 8.0 <= duration_sec <= 175.0
            and stddev >= 22.0
        ),
    }


def evaluate_with_gemini_vision(
    contact_sheet_path: str | Path,
    thumbnail_path: str | Path,
    video_path: str | Path,
    *,
    min_score: float = 85.0,
    story_context_ar: str = "",
) -> dict[str, Any]:
    cs_path = Path(contact_sheet_path)
    th_path = Path(thumbnail_path)
    vid_path = Path(video_path)
    objective = measure_objective_media_metrics(vid_path, th_path)

    api_key = (os.environ.get("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return {
            "ok": False,
            "status": "VISION_API_KEY_MISSING",
            "passed": False,
            "total_score": None,
            "objective_metrics": objective,
            "cost_usd": 0.0,
        }

    cs_b64 = base64.b64encode(cs_path.read_bytes()).decode("ascii")
    th_b64 = base64.b64encode(th_path.read_bytes()).decode("ascii")

    story_block = (
        f"\nEpisode Story Context (evaluate whether the visual frames genuinely match the spoken narrative rather than generic unrelated rain/mountain filler):\n{str(story_context_ar).strip()[:500]}\n"
        if str(story_context_ar or "").strip()
        else ""
    )
    prompt = (
        "You are an independent strict Visual QA Director for the Arabic Islamic serenity channel 'Tamanina Space'. "
        "Inspect BOTH attached images: (1) the 4-frame vertical video contact sheet and (2) the 1280x720 thumbnail."
        f"{story_block} "
        "Score each of the 4 dimensions STRICTLY out of 25 (total 100):\n"
        "1. arabic_typography_rtl (0..25): Is the Arabic text properly connected RTL with zero reversed/broken glyphs?\n"
        "2. motion_cinematic_polish (0..25): Visual progression across frames, composition, lighting, creative variety, AND story-visual alignment (penalize generic off-topic rain/mountain filler that contradicts the spoken scene and include 'off_topic_visual_mismatch' in defects ONLY if a frame clearly contradicts the story).\n"
        "3. mobile_readability_contrast (0..25): High legibility & contrast on small mobile screens.\n"
        "4. brand_policy_compliance (0..25): Religious modesty compliance (POLICY_RELIGIOUS_MODESTY_GUARD): normal cinematic scenes including men, people, silhouettes, birds, animals, and nature ARE ALLOWED; flag ONLY immodest imagery or uncovered women/girls showing hair.\n"
        "Return ONLY valid JSON: "
        '{"arabic_typography_rtl":0,"motion_cinematic_polish":0,"mobile_readability_contrast":0,"brand_policy_compliance":0,"total_score":0,"immodest_content_detected":false,"defects":[],"summary_ar":"..."}'
    )

    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"text": prompt},
                    {"inline_data": {"mime_type": "image/png", "data": cs_b64}},
                    {"inline_data": {"mime_type": "image/png", "data": th_b64}},
                ],
            }
        ],
        "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
    }

    attempts = []
    saw_429 = False
    for model in QUALIFIED_GEMINI_VISION_CASCADE:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": "P2Media-OMEGA12-VisionQA/1.0"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            text = "".join(
                str(p.get("text") or "")
                for p in (((raw.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
                if not p.get("thought") and p.get("text")
            ).strip()
            m = re.search(r"\{[\s\S]*\}", text)
            parsed = json.loads(m.group(0) if m else text)
            dims = {
                "arabic_typography_rtl": float(parsed.get("arabic_typography_rtl", 0)),
                "motion_cinematic_polish": float(parsed.get("motion_cinematic_polish", 0)),
                "mobile_readability_contrast": float(parsed.get("mobile_readability_contrast", 0)),
                "brand_policy_compliance": float(parsed.get("brand_policy_compliance", 0)),
            }
            computed_total = round(sum(dims.values()), 2)
            immodest_detected = bool(parsed.get("immodest_content_detected", False))
            passed = bool(computed_total >= min_score and not immodest_detected and objective["technical_pass"])
            return {
                "ok": True,
                "status": "VISION_QA_PASS" if passed else "VISION_QA_BELOW_THRESHOLD",
                "provider": "google_gemini",
                "model": raw.get("modelVersion") or model,
                "response_id": raw.get("responseId") or None,
                "total_score": computed_total,
                "pass_threshold": min_score,
                "passed": passed,
                "immodest_content_detected": immodest_detected,
                "dimensions": dims,
                "defects": parsed.get("defects") or [],
                "summary_ar": str(parsed.get("summary_ar") or ""),
                "objective_metrics": objective,
                "attempts": attempts,
                "cost_usd": 0.0,
            }
        except urllib.error.HTTPError as exc:
            attempts.append({"model": model, "http_status": exc.code})
            if exc.code == 429:
                saw_429 = True
            continue
        except Exception as exc:
            attempts.append({"model": model, "error": str(exc)[:120]})
            continue

    # SandBase Vision fallback (deepseek/deepseek-v4.1-flash:free -> paid emergency) when Gemini is globally 503/429
    sandbase_key = (os.environ.get("SANDBASE_API_KEY") or "").strip()
    if sandbase_key:
        for sb_model in SANDBASE_VISION_FALLBACK_CASCADE:
            sb_body = {
                "model": sb_model,
                "max_tokens": 1200,
                "temperature": 0.1,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": prompt},
                            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{cs_b64}"}},
                            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{th_b64}"}},
                        ],
                    }
                ],
            }
            sb_req = urllib.request.Request(
                "https://api.sandbase.ai/v1/chat/completions",
                data=json.dumps(sb_body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {sandbase_key}",
                    "User-Agent": "P2Media-OMEGA12-VisionQA/1.0",
                },
                method="POST",
            )
            try:
                with urllib.request.urlopen(sb_req, timeout=75) as sb_resp:
                    sb_raw = json.loads(sb_resp.read().decode("utf-8"))
                sb_msg = ((sb_raw.get("choices") or [{}])[0].get("message") or {})
                sb_text = str(sb_msg.get("content") or "").strip()
                m = re.search(r"\{[\s\S]*\}", sb_text)
                parsed = json.loads(m.group(0) if m else sb_text)
                dims = {
                    "arabic_typography_rtl": float(parsed.get("arabic_typography_rtl", 0)),
                    "motion_cinematic_polish": float(parsed.get("motion_cinematic_polish", 0)),
                    "mobile_readability_contrast": float(parsed.get("mobile_readability_contrast", 0)),
                    "brand_policy_compliance": float(parsed.get("brand_policy_compliance", 0)),
                }
                computed_total = round(sum(dims.values()), 2)
                immodest_detected = bool(parsed.get("immodest_content_detected", False))
                passed = bool(computed_total >= min_score and not immodest_detected and objective["technical_pass"])
                return {
                    "ok": True,
                    "status": "VISION_QA_PASS" if passed else "VISION_QA_BELOW_THRESHOLD",
                    "provider": "sandbase_vision",
                    "model": sb_raw.get("model") or sb_model,
                    "response_id": sb_raw.get("id") or None,
                    "total_score": computed_total,
                    "pass_threshold": min_score,
                    "passed": passed,
                    "immodest_content_detected": immodest_detected,
                    "dimensions": dims,
                    "defects": parsed.get("defects") or [],
                    "summary_ar": str(parsed.get("summary_ar") or ""),
                    "objective_metrics": objective,
                    "attempts": attempts,
                    "cost_usd": 0.0 if sb_model.endswith(":free") else 0.002,
                }
            except urllib.error.HTTPError as exc:
                attempts.append({"model": sb_model, "http_status": exc.code})
                continue
            except Exception as exc:
                attempts.append({"model": sb_model, "error": str(exc)[:120]})
                continue

    return {
        "ok": False,
        "status": "DEFERRED_GEMINI_429" if saw_429 else "VISION_QA_UNAVAILABLE",
        "defer_until_cairo": VISION_DEFER_CAIRO_SLOT if saw_429 else None,
        "passed": False,
        "total_score": None,
        "objective_metrics": objective,
        "attempts": attempts,
        "cost_usd": 0.0,
    }


if __name__ == "__main__":
    if len(sys.argv) < 4:
        print("Usage: vision_scorecard.py <contact_sheet.png> <thumbnail.png> <video.mp4>", file=sys.stderr)
        raise SystemExit(2)
    res = evaluate_with_gemini_vision(sys.argv[1], sys.argv[2], sys.argv[3])
    print(json.dumps(res, ensure_ascii=False, indent=2))
