"""One bounded JSON request from a Studio-side employee to the approved free Gemini chain ($0.00).

Scene writing may name its channel in `written_for`: the site then lets the Founder's Grok write first inside the daily cap,
and any refusal there continues on the free chain. Requests with pictures, which judge, never go that way.
"""
from __future__ import annotations

import base64
import json
import os
import urllib.error
import urllib.request
from typing import Any, Sequence

APPROVED_AGENT_MODELS = ("gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash")


def agent_keys() -> list[str]:
    names = ("GEMINI_API_KEY", "GEMINI_API_KEY_BACKUP", "GEMINI_API_KEY_BACKUP_2")
    keys = (os.environ.get(n, "").strip() for n in names)
    return [k for k in dict.fromkeys(keys) if k and not k.startswith(("test", "gem-"))]


def _ask_site_writer(prompt: str, channel_id: str, temperature: float) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    base, key = (os.environ.get(n, "").strip() for n in ("CREATOR_OS_BASE_URL", "STUDIO_BRIDGE_KEY"))
    if not base or not key:
        return None, {"model": "site_writer", "status": "NOT_CONNECTED"}
    request = urllib.request.Request(
        f"{base.rstrip('/')}/api/scene-author", method="POST",
        data=json.dumps({"prompt": prompt, "channel_id": channel_id, "temperature": temperature}, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}", "User-Agent": "P2Media-Studio/1.0"},
    )
    try:
        with urllib.request.urlopen(request, timeout=105) as response:
            answer = json.loads(response.read().decode("utf-8"))
        reply = json.loads(answer["text"]) if answer.get("ok") else None
        if isinstance(reply, dict):
            return reply, {"model": answer.get("model"), "cost_usd": answer.get("cost_usd")}
        return None, {"model": "site_writer", "status": str(answer.get("error") or "REPLY_NOT_OBJECT")[:60]}
    except Exception as exc:
        return None, {"model": "site_writer", "status": exc.code if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__}


def ask_agent_json(
    prompt: str,
    *,
    schema: dict[str, Any] | None = None,
    images: Sequence[bytes] = (),
    temperature: float = 0.2,
    timeout: int = 60,
    max_attempts: int = 4,
    written_for: str = "",
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """Returns (reply, receipt). `None` means no usable answer, never an invented one."""
    receipt: dict[str, Any] = {"ok": False, "attempts": []}
    if written_for and not images:
        reply, said = _ask_site_writer(prompt, written_for, temperature)
        if reply is not None:
            return reply, {**receipt, "ok": True, **said}
        receipt["attempts"].append(said)
    keys = agent_keys()
    if not keys:
        return None, {**receipt, "error": "NO_AGENT_KEY"}
    config: dict[str, Any] = {"temperature": temperature, "responseMimeType": "application/json"}
    if schema:
        config["responseSchema"] = schema
    parts = [{"inlineData": {"mimeType": "image/jpeg", "data": base64.b64encode(b).decode("ascii")}} for b in images]
    payload = json.dumps({
        "contents": [{"role": "user", "parts": [*parts, {"text": prompt}]}],
        "generationConfig": config,
    }, ensure_ascii=False).encode("utf-8")
    plans = [(model, key) for model in APPROVED_AGENT_MODELS for key in keys]
    for model, key in plans[:max_attempts]:
        try:
            request = urllib.request.Request(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                data=payload,
                headers={"Content-Type": "application/json", "x-goog-api-key": key},
                method="POST",
            )
            with urllib.request.urlopen(request, timeout=timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
            candidate = (data.get("candidates") or [{}])[0]
            if candidate.get("finishReason") != "STOP":
                raise ValueError(f"INCOMPLETE_{candidate.get('finishReason')}")
            text = "".join(
                p.get("text", "") for p in (candidate.get("content") or {}).get("parts", []) if not p.get("thought")
            )
            reply = json.loads(text)
            if not isinstance(reply, dict):
                raise ValueError("REPLY_NOT_OBJECT")
            return reply, {**receipt, "ok": True, "model": data.get("modelVersion") or model,
                           "response_id": data.get("responseId"), "usage": data.get("usageMetadata")}
        except Exception as exc:
            status = exc.code if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
            receipt["attempts"].append({"model": model, "status": status})
    return None, {**receipt, "error": "AGENT_UNAVAILABLE"}
