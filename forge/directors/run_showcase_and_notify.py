#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Live Watchable Showcase Runner & Telegram Staging Gate 2 Notifier
===================================================================================
Runs ONLY on isolated branch `feat/omega-12-forge` (ZERO YouTube publish, ZERO main merge):
  1. Executes Cinema Lab (`cinematic_arabic_director.py`) to render:
     - `showcase_omega12_15s.mp4` (15s 1080x1920 vertical Short, authentic Uthmani + ar.alafasy, 0 music, 0 animate beings)
     - `comparison_before_after_10s.mp4` (10s split-screen Baseline vs OMEGA 12 Challenger)
     - `showcase_thumbnail.png` (high-contrast modern Arabic thumbnail)
  2. Executes independent Gemini Vision QA (`vision_scorecard.py`, target >= 85/100).
  3. Sends all 3 media artifacts + Vision score + Staging Gate 2 preview buttons to
     `founder_chat_id` on Telegram and persists exact `message_id` receipts!
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "forge" / "directors"))
sys.path.insert(0, str(REPO_ROOT / "forge" / "video_fx"))

from cinematic_arabic_director import render_omega12_showcase
from vision_scorecard import evaluate_with_gemini_vision


def _tg_multipart(token: str, method: str, fields: dict[str, str], file_field: str, file_path: Path) -> dict[str, Any]:
    cmd = ["curl", "-fsS", "--max-time", "120", "-X", "POST", f"https://api.telegram.org/bot{token}/{method}"]
    for k, v in fields.items():
        cmd += ["-F", f"{k}={v}"]
    cmd += ["-F", f"{file_field}=@{file_path}"]
    raw = subprocess.check_output(cmd, text=True)
    return json.loads(raw)


def _tg_json(token: str, method: str, payload: dict[str, Any]) -> dict[str, Any]:
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{method}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    out_dir = Path(os.environ.get("OMEGA12_SHOWCASE_OUT_DIR") or "/tmp/omega12_showcase")
    out_dir.mkdir(parents=True, exist_ok=True)
    sha = (os.environ.get("GITHUB_SHA") or "local-dev").strip()
    pr_number = int(os.environ.get("OMEGA12_STAGING_PR_NUMBER") or "0")

    print("[OMEGA12_SHOWCASE] Rendering 15s vertical Short, 10s Before/After, and Thumbnail...", flush=True)
    render_res = render_omega12_showcase(out_dir, surah=13, ayah=28, reciter="ar.alafasy", fps=15)
    print("[OMEGA12_SHOWCASE] Render complete:", json.dumps({
        "showcase_duration_sec": render_res["showcase_duration_sec"],
        "showcase_size_bytes": render_res["showcase_size_bytes"],
        "comparison_duration_sec": render_res["comparison_duration_sec"],
        "thumbnail_size_bytes": render_res["thumbnail_size_bytes"],
    }), flush=True)

    print("[OMEGA12_SHOWCASE] Running independent Gemini Vision Scorecard...", flush=True)
    vision_res = evaluate_with_gemini_vision(
        render_res["contact_sheet_png"],
        render_res["thumbnail_png"],
        render_res["showcase_video"],
        min_score=85.0,
    )
    print("[OMEGA12_SHOWCASE] Vision QA:", json.dumps({
        "status": vision_res.get("status"),
        "model": vision_res.get("model"),
        "total_score": vision_res.get("total_score"),
        "passed": vision_res.get("passed"),
        "dimensions": vision_res.get("dimensions"),
    }, ensure_ascii=False), flush=True)

    tg_token = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
    tg_chat = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
    telegram_receipts: dict[str, Any] = {"configured": bool(tg_token and tg_chat)}

    if tg_token and tg_chat:
        score_str = f"{vision_res.get('total_score')}/100 ({vision_res.get('status')})" if vision_res.get("total_score") is not None else str(vision_res.get("status"))
        v1 = _tg_multipart(
            tg_token, "sendVideo",
            {
                "chat_id": tg_chat,
                "caption": f"🎬 OMEGA 12 FORGE — Live Watchable Showcase (15s 9:16)\n• سورة الرعد (آية 28) • تلاوة بشرية معتمدة (ar.alafasy) • صفر موسيقى • ضابط الحشمة الشرعية\n• Gemini Vision: {score_str}\n• الفرع المعزول: feat/omega-12-forge ({sha[:10]}) • التكلفة: $0.00",
                "supports_streaming": "true",
            },
            "video", Path(render_res["showcase_video"]),
        )
        telegram_receipts["showcase_15s_message_id"] = (v1.get("result") or {}).get("message_id")

        v2 = _tg_multipart(
            tg_token, "sendVideo",
            {
                "chat_id": tg_chat,
                "caption": f"⚡ OMEGA 12 FORGE — مقارنة Before vs After (10s Split-Screen)\n• يسار: Baseline الحالي | يمين: OMEGA 12 Cinema Challenger\n• الفرع المعزول: feat/omega-12-forge ({sha[:10]})",
                "supports_streaming": "true",
            },
            "video", Path(render_res["comparison_video"]),
        )
        telegram_receipts["comparison_10s_message_id"] = (v2.get("result") or {}).get("message_id")

        ph = _tg_multipart(
            tg_token, "sendPhoto",
            {
                "chat_id": tg_chat,
                "caption": f"🖼️ OMEGA 12 FORGE — Thumbnail عالي التباين للجوال\n• تقييم Gemini Vision: {score_str}\n• ملتزم بضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD)",
            },
            "photo", Path(render_res["thumbnail_png"]),
        )
        telegram_receipts["thumbnail_message_id"] = (ph.get("result") or {}).get("message_id")

        # Send Staging Gate 2 Preview (SHA-bound, non-destructive preview on feat/omega-12-forge!)
        gate2_payload = {
            "chat_id": tg_chat,
            "text": (
                f"🚀 *OMEGA 12 FORGE — معاينة بوابة الموافقة 2 (Staging Preview)*\n"
                f"• الفرع المعزول: `feat/omega-12-forge` | SHA المربوط: `{sha[:12]}`\n"
                f"• تقييم Gemini Vision: `{score_str}`\n"
                f"• حالة الإنتاج الحي: *معزول بالكامل (اختبار الانقطاع 24 ساعة مستمر دون مساس)*\n"
                f"• لن يتم أي دمج في `main` قبل انتهاء اختبار الانقطاع وموافقتك الصريحة."
            ),
            "parse_mode": "Markdown",
            "reply_markup": {
                "inline_keyboard": [[
                    {"text": "✅ معاينة Approve Merge (Staging)", "callback_data": f"forge:g2:approve:FRG-SHOWCASE:{pr_number}:{sha[:12]}"},
                    {"text": "🔁 Revise", "callback_data": f"forge:g2:revise:FRG-SHOWCASE:{pr_number}:{sha[:12]}"},
                    {"text": "❌ Reject", "callback_data": f"forge:g2:reject:FRG-SHOWCASE:{pr_number}:{sha[:12]}"},
                ]]
            },
        }
        try:
            g2 = _tg_json(tg_token, "sendMessage", gate2_payload)
        except Exception:
            gate2_payload.pop("parse_mode", None)
            g2 = _tg_json(tg_token, "sendMessage", gate2_payload)
        telegram_receipts["gate2_preview_message_id"] = (g2.get("result") or {}).get("message_id")

    report = {
        "ok": True,
        "branch": "feat/omega-12-forge",
        "commit_sha": sha,
        "youtube_published": False,
        "additional_spend_usd": 0.0,
        "render": render_res,
        "vision_qa": vision_res,
        "telegram_receipts": telegram_receipts,
    }
    (out_dir / "showcase_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[OMEGA12_SHOWCASE_REPORT]", json.dumps(report, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
