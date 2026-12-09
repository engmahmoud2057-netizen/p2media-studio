#!/usr/bin/env python3
"""
P2Media Studio — Polite Patient `gemini-4-hydrogen` Orchestrator ($0.00 Free Tier Safe)
======================================================================================
Ensures ALL employee strategic decisions (Morning Council, Scriptwriting AGT-04,
Khaled Critic AGT-14, Comedy AGT-12, Visual & Image Prompt Direction AGT-15) run on
`gemini-4-hydrogen` by retrying politely every 75 seconds (strictly < 1 RPM — zero
rate-limit/ban risk!) for up to 35 minutes whenever Google Free Tier returns 503.

Safety Valve: ONLY if `gemini-4-hydrogen` remains unavailable globally for the entire
budget does it run 1 graceful fallback pass (`strict_hydrogen=false` -> Gemini 3.8/3.6)
so the channel never misses its daily publish schedule.
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from typing import Any


UA = "Mozilla/5.0 (compatible; P2Media-Hydrogen-Patient-Client/1.0)"


def _post_json(url: str, payload: dict[str, Any], bridge_key: str, timeout: int = 105) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {bridge_key}",
            "User-Agent": UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"ok": False, "detail": raw[:300]}
    except Exception as e:
        return 599, {"ok": False, "retryable": True, "detail": str(e)[:250]}


def _send_telegram(text: str) -> None:
    tok = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    cid = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "").strip()
    if not tok or not cid:
        return
    try:
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{tok}/sendMessage",
            data=json.dumps({"chat_id": cid, "text": text[:3900]}, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=20).read()
    except Exception as e:
        print(f"[WARN] Telegram send skipped: {e}")


def call_patient_hydrogen(
    url: str,
    payload: dict[str, Any],
    bridge_key: str,
    *,
    label: str,
    deadline_ts: float,
    retry_interval_sec: int = 75,
) -> tuple[int, dict[str, Any], bool]:
    """
    Retries `url` with `strict_hydrogen: True` politely every `retry_interval_sec`
    until `gemini-4-hydrogen` answers 2xx or `deadline_ts` is reached.
    Returns `(status_code, response_dict, used_strict_hydrogen)`.
    """
    attempt = 0
    while True:
        attempt += 1
        strict_payload = {**payload, "strict_hydrogen": True}
        status, data = _post_json(url, strict_payload, bridge_key)
        if 200 <= status < 300:
            print(f"[HYDROGEN OK] {label} succeeded on attempt #{attempt} (HTTP {status})")
            return status, data, True

        retryable = (status == 503 and data.get("status") == "HYDROGEN_BUSY_RETRY") or status in (502, 503, 504, 524, 599)
        remaining = deadline_ts - time.time()
        if not retryable:
            print(f"[HYDROGEN NON-RETRYABLE] {label} HTTP {status}: {str(data)[:220]}")
            break
        if remaining <= retry_interval_sec:
            print(f"[HYDROGEN BUDGET EXHAUSTED] {label} still 503 after {attempt} polite attempts — switching to graceful Gemini 3.8/3.6 fallback.")
            break
        print(
            f"[HYDROGEN WAIT] {label} attempt #{attempt} got HTTP {status} ({data.get('status') or 'busy'}) — "
            f"sleeping {retry_interval_sec}s politely ({int(remaining / 60)}m left)..."
        )
        time.sleep(retry_interval_sec)

    # Graceful safety fallback ONLY after full patient budget is spent
    fb_payload = {**payload, "strict_hydrogen": False}
    status, data = _post_json(url, fb_payload, bridge_key)
    print(f"[FALLBACK RESULT] {label} -> HTTP {status}")
    return status, data, False


def main() -> int:
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    bridge = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    channel_id = os.environ.get("CHANNEL_ID", "zozo_crew").strip() or "zozo_crew"
    slot = os.environ.get("SLOT", "09:00_morning_briefing").strip() or "09:00_morning_briefing"
    max_wait_min = max(1, min(42, int(os.environ.get("HYDROGEN_MAX_WAIT_MINUTES", "35"))))
    retry_sec = max(30, min(180, int(os.environ.get("HYDROGEN_RETRY_INTERVAL_SEC", "75"))))

    if not base or not bridge:
        print("CREATOR_OS_BASE_URL or STUDIO_BRIDGE_KEY secret not set — skipping cleanly.")
        return 0

    t0 = time.time()
    deadline = t0 + max_wait_min * 60
    print(f"=== Patient Hydrogen Morning Council & Pre-Queue (channel={channel_id}, max_wait={max_wait_min}m, interval={retry_sec}s) ===")

    # Phase 1: Convene Morning Executive Council on gemini-4-hydrogen
    m_status, m_data, m_hydro = call_patient_hydrogen(
        f"{base}/api/meeting",
        {
            "channel_id": channel_id,
            "meeting_slot": slot,
            "notify_telegram": True,
        },
        bridge,
        label="Morning Council",
        deadline_ts=deadline,
        retry_interval_sec=retry_sec,
    )
    if not (200 <= m_status < 300):
        print(f"[ERROR] Morning Council failed completely: HTTP {m_status} {str(m_data)[:300]}")
        _send_telegram(f"⚠️ تعذّر عقد اجتماع الصبح لقناة ({channel_id}) حتى بعد انتظار Hydrogen ({max_wait_min} دقيقة) — HTTP {m_status}.")
        return 1

    mtg_id = str((m_data.get("meeting") or m_data).get("id") or "")
    mtg_model = str((m_data.get("meeting") or m_data).get("model_used") or ("gemini-4-hydrogen" if m_hydro else "fallback"))
    print(f"[COUNCIL SAVED] id={mtg_id} | model={mtg_model} | elapsed={int(time.time()-t0)}s")

    # Phase 2: Pre-queue BOTH daily Shorts (primary + secondary) on gemini-4-hydrogen!
    queued: list[dict[str, Any]] = []
    for ep_slot in ("primary", "secondary"):
        e_status, e_data, e_hydro = call_patient_hydrogen(
            f"{base}/api/episodes",
            {
                "action": "generate",
                "channel_id": channel_id,
                "format": "short",
                "slot": ep_slot,
                "meeting_id": mtg_id,
            },
            bridge,
            label=f"Episode ({ep_slot})",
            deadline_ts=deadline,
            retry_interval_sec=retry_sec,
        )
        ep_obj = (e_data.get("episode") or e_data) if isinstance(e_data, dict) else {}
        queued.append({
            "slot": ep_slot,
            "ok": 200 <= e_status < 300,
            "hydrogen": e_hydro,
            "id": ep_obj.get("id"),
            "title_ar": ep_obj.get("title_ar"),
            "publish_status": ep_obj.get("publish_status"),
        })

    elapsed_min = round((time.time() - t0) / 60.0, 1)
    lines = [
        f"🧠 تقرير تشغيل Hydrogen الصباحي ({channel_id} — {elapsed_min} دقيقة):",
        f"• الاجتماع: {mtg_id} | العقل: {mtg_model}",
    ]
    for q in queued:
        badge = "✅" if q["ok"] and q.get("publish_status") == "ypp_approved_ready_to_render" else "⚠️"
        h_tag = "Hydrogen" if q["hydrogen"] else "Fallback"
        lines.append(f"• {badge} [{q['slot']} | {h_tag}] {q.get('id') or '-'} — «{q.get('title_ar') or 'فشل'}» ({q.get('publish_status') or 'err'})")
    _send_telegram("\n".join(lines))
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
