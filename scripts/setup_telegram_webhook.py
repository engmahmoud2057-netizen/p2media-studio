#!/usr/bin/env python3
"""P2Media V5 — Secure Telegram Bot & Webhook Setup Utility (AGT-10 طارق).

Reads TELEGRAM_BOT_TOKEN (never printed!) + optional CREATOR_OS_BASE_URL from environment:
  1. Verifies bot identity via getMe
  2. Discovers Founder chat_id from recent /start message (getUpdates) if TELEGRAM_CHAT_ID not set
  3. Registers secure webhook -> https://p2media-studio.pages.dev/api/telegram with X-Telegram-Bot-Api-Secret-Token
  4. Sends an optional live Egyptian Arabic welcome confirmation from AGT-10 (طارق)
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import sys
import urllib.request


def _tg_call(token: str, method: str, payload: dict | None = None) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"} if data else {},
        method="POST" if data else "GET",
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default=os.environ.get("CREATOR_OS_BASE_URL", "https://p2media-studio.pages.dev"))
    ap.add_argument("--set-webhook", action="store_true", help="Register live Telegram webhook on /api/telegram")
    ap.add_argument("--send-test", action="store_true", help="Send a live welcome message from AGT-10 Tarek")
    args = ap.parse_args()

    token = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    if not token:
        print("ERROR: Set CREATOR_TELEGRAM_BOT_TOKEN or TELEGRAM_BOT_TOKEN in environment.", file=sys.stderr)
        return 1

    me = _tg_call(token, "getMe")
    if not me.get("ok"):
        print("ERROR: Telegram getMe failed.", file=sys.stderr)
        return 2
    bot_user = me["result"].get("username", "unknown")
    print(f"[OK] Connected Telegram Bot: @{bot_user} (id={me['result'].get('id')})")

    chat_id = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "").strip()
    if not chat_id:
        upd = _tg_call(token, "getUpdates", {"limit": 10})
        for item in reversed(upd.get("result") or []):
            msg = item.get("message") or item.get("edited_message") or {}
            cid = (msg.get("chat") or {}).get("id")
            if cid:
                chat_id = str(cid)
                first_name = (msg.get("from") or {}).get("first_name", "")
                print(f"[OK] Discovered Founder chat_id={chat_id} ({first_name})")
                break
    if not chat_id:
        print("[ACTION NEEDED] Open your bot on Telegram, press Start, send any message, then re-run.")

    if args.set_webhook:
        secret = (os.environ.get("CREATOR_TELEGRAM_WEBHOOK_SECRET") or "").strip() or secrets.token_urlsafe(24)
        wh_url = f"{args.base_url.rstrip('/')}/api/telegram"
        res = _tg_call(token, "setWebhook", {
            "url": wh_url,
            "secret_token": secret,
            "allowed_updates": ["message", "callback_query"],
        })
        print(f"[WEBHOOK] url={wh_url} ok={res.get('ok')} desc={res.get('description')}")

    if args.send_test and chat_id:
        welcome = (
            "أهلاً يا محمود! 👋 أنا طارق (AGT-10) — مدير عام استوديو P2Media لقناة «عائلة زوزو».\n\n"
            "✅ الربط شغال لايف دلوقتي على خطة **2 Shorts يومياً × 5 مشاهد** (6م و9م بتوقيت القاهرة) بـ $0.\n"
            "• كل يوم الساعة 9:00 صباحاً هبعتلك ملخص الاجتماع الصباحي وخطة الشورتين.\n"
            "• بعد كل رندر هبعتلك الفيديو نفسه + الـ Viral Thumbnail.\n"
            "• ابعتلي هنا أي سؤال (مثلاً: «إيه الأخبار؟»، «الكوتا»، «ترندات»، «ثامبنيل»، «اعمل شورت عن...») وهنفّذ فوراً! 🚀"
        )
        sent = _tg_call(token, "sendMessage", {"chat_id": chat_id, "text": welcome})
        print(f"[TEST MSG] ok={sent.get('ok')} message_id={(sent.get('result') or {}).get('message_id')}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
