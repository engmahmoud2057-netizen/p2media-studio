#!/usr/bin/env python3
"""
OMEGA 12 — Live Self-Discovery Gate 1 Proposal + Open Multi-Mode Cinema Lab v3 Hybrid Preview
=============================================================================================
Executes on 100% Live Production (`https://p2media-studio.pages.dev`, ZERO YouTube publish, $0.00 spend):
  1. Runs `forge_autonomous_discovery` with live Trend Radar / Competitive Lab signals -> saves real
     agent-discovered proposal to `omega_forge_proposals` (`OMG-TRC-...`) + `record_autonomous_learning`
     and sends the REAL Gate 1 card (`✅ اعتماد البناء` / `❌ رفض`) directly to Telegram!
  2. Runs `Cinema Lab v3` (`render_cinema_v3_hybrid_multiscene`) -> mixes Mode A (real 4K Stock/NASA
     footage, `-an` audio stripped) + Mode B (Cloudflare FLUX AI + Ken Burns) + Mode C (agent-authored
     HTML5/CSS/Canvas Arabic kinetic typography) via FFmpeg `xfade` in ONE seamless 15s 9:16 video
     and sends the video + thumbnail to Telegram with honest Gemini Vision status (`DEFERRED_GEMINI_429`
     if quota is still exhausted — never fabricated!).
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
from cinematic_arabic_director import render_cinema_v3_hybrid_multiscene


def _post_json(url: str, payload: dict[str, Any], headers: dict[str, str], timeout: int | None = None) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _tg_multipart(token: str, method: str, fields: dict[str, str], file_field: str, file_path: Path) -> dict[str, Any]:
    cmd = ["curl", "-fsS", "--max-time", "120", "-X", "POST", f"https://api.telegram.org/bot{token}/{method}"]
    for k, v in fields.items():
        cmd += ["-F", f"{k}={v}"]
    cmd += ["-F", f"{file_field}=@{file_path}"]
    return json.loads(subprocess.check_output(cmd, text=True))


def main() -> int:
    out_dir = Path(os.environ.get("OMEGA12_V3_OUT_DIR") or "/tmp/omega12_v3_live")
    out_dir.mkdir(parents=True, exist_ok=True)
    base_url = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
    bridge_key = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    tg_token = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
    tg_chat = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
    rehearsal_path = Path(os.environ.get("OMEGA12_DRESS_REHEARSAL_OUT") or (out_dir / "dress_rehearsal_report.json"))

    if not bridge_key or not tg_token or not tg_chat:
        raise RuntimeError("STUDIO_BRIDGE_KEY, CREATOR_TELEGRAM_BOT_TOKEN, and CREATOR_TELEGRAM_CHAT_ID are required")

    bridge_headers = {
        "Authorization": f"Bearer {bridge_key}",
        "Content-Type": "application/json",
        "User-Agent": "P2Media-OMEGA12-V3Live/3.0",
    }

    radar_summary = None
    if rehearsal_path.exists():
        try:
            radar_summary = json.loads(rehearsal_path.read_text(encoding="utf-8")).get("data_and_radars_dry_run")
        except Exception:
            pass

    # 1) LIVE Autonomous Self-Discovery -> Real Agent-Discovered Gate 1 Card on Telegram!
    skip_discovery = (os.environ.get("SKIP_DISCOVERY") or "").strip().lower() == "true"
    if skip_discovery:
        disc_res = {"skipped": True, "reason": "SKIP_DISCOVERY_ENV_SET"}
    else:
        disc_res = _post_json(
            f"{base_url}/api/omega-control",
            {
                "action": "forge_autonomous_discovery",
                "channel_id": "tamanina_space",
                "allow_paid_proposals": True,
                "send_telegram_gate1": True,
                "force_live_discovery": True,
                "radar_summary": radar_summary,
            },
            bridge_headers,
            timeout=None,
        )

    # 2) LIVE Open Multi-Mode Cinema Lab v3 Hybrid Video (Stock 4K + FLUX Ken Burns + Generative Canvas)
    v3_res = render_cinema_v3_hybrid_multiscene(
        out_dir,
        base_url=base_url,
        bridge_key=bridge_key,
        channel_id="tamanina_space",
        surah=13,
        ayah=28,
        reciter="ar.alafasy",
        scout_principles=[
            {"id": "PRIN-01-OPENING-BREATH", "principle_ar": "0.45ث سكون درامي قبل التلاوة البشرية المعتمدة"},
            {"id": "PRIN-02-HYBRID-VISUAL-VARIETY", "principle_ar": "دمج لقطات فضاء/طبيعة حقيقية + FLUX Ken Burns + تايبوغرافي عربي متحرك بانتقالات xfade"},
        ],
    )
    vis = v3_res["vision_qa"]
    vis_label = (
        f"{vis.get('total_score')}/100 ({vis.get('status')})"
        if vis.get("total_score") is not None
        else f"مؤجّل ({vis.get('status')})"
    )
    modes_str = " + ".join(str(m) for m in v3_res["modes_used"])
    sources_str = " | ".join(str(s) for s in v3_res["sources_used"])

    vid_send = _tg_multipart(
        tg_token, "sendVideo",
        {
            "chat_id": tg_chat,
            "caption": (
                f"🎬 OMEGA 12 — Cinema Lab v3 الهجين متعدد الأساليب (15s، 9:16 — صفر قوالب ثابتة)\n"
                f"• الأوضاع المدمجة في فيديو واحد: {modes_str}\n"
                f"• المصادر المجانية ($0.00): {sources_str}\n"
                f"• أثر تأليف الوكيل AGT-15: {v3_res['agent_trace_id']} ({v3_res['agent_model']} | مسار: {v3_res['routing_tier']})\n"
                f"• تقييم Gemini Vision الصادق: {vis_label}\n"
                f"• سورة الرعد (28) • تلاوة ar.alafasy • حذف صوت اللقطات (-an) • صفر موسيقى • ضابط الحشمة الشرعية • صفر نشر يوتيوب"
            ),
            "supports_streaming": "true",
        },
        "video", Path(v3_res["showcase_video"]),
    )
    th_send = _tg_multipart(
        tg_token, "sendPhoto",
        {
            "chat_id": tg_chat,
            "caption": (
                f"🖼️ OMEGA 12 Cinema Lab v3 — الغلاف (Thumbnail)\n"
                f"• أثر الوكيل: {v3_res['agent_trace_id']} • Vision: {vis_label}"
            ),
        },
        "photo", Path(v3_res["thumbnail_png"]),
    )

    receipt = {
        "ok": True,
        "youtube_published": False,
        "additional_spend_usd": 0.0,
        "autonomous_discovery": {
            "proposal_id": disc_res.get("proposal_id"),
            "telegram_gate1_message_id": disc_res.get("telegram_message_id"),
            "discovery_trace_id": disc_res.get("discovery_trace_id"),
            "provider": disc_res.get("provider"),
            "model": disc_res.get("model"),
            "routing_tier": disc_res.get("routing_tier"),
            "lab": disc_res.get("lab"),
            "proposer_employee_id": disc_res.get("proposer_employee_id"),
            "title_ar": disc_res.get("title_ar"),
            "pricing_tier": disc_res.get("pricing_tier"),
            "estimated_cost_usd_monthly": disc_res.get("estimated_cost_usd_monthly"),
            "target_file_path": disc_res.get("target_file_path"),
            "autonomous_learning_id": disc_res.get("autonomous_learning_id"),
        },
        "cinema_v3_hybrid": {
            "agent_trace_id": v3_res["agent_trace_id"],
            "agent_provider": v3_res["agent_provider"],
            "agent_model": v3_res["agent_model"],
            "routing_tier": v3_res["routing_tier"],
            "routing_reason": v3_res["routing_reason"],
            "modes_used": v3_res["modes_used"],
            "sources_used": v3_res["sources_used"],
            "audio_stripped_from_stock": v3_res["audio_stripped_from_stock"],
            "duration_sec": v3_res["showcase_duration_sec"],
            "size_bytes": v3_res["showcase_size_bytes"],
            "vision_status": vis.get("status"),
            "vision_total_score": vis.get("total_score"),
            "video_telegram_message_id": (vid_send.get("result") or {}).get("message_id"),
            "thumbnail_telegram_message_id": (th_send.get("result") or {}).get("message_id"),
        },
    }
    (out_dir / "v3_self_evolution_report.json").write_text(json.dumps(receipt, ensure_ascii=False, indent=2), encoding="utf-8")
    print("::notice title=OMEGA12_V3_SELF_EVOLUTION_RECEIPTS::" + json.dumps(receipt, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        import traceback
        print(f"::error title=OMEGA12_V3_SELF_EVOLUTION_ERROR::{type(exc).__name__}: {exc}", flush=True)
        print(traceback.format_exc(), flush=True)
        raise SystemExit(1)
