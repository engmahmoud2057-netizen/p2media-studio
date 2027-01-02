"""One bounded JSON request from a Studio-side employee to the approved free Gemini chain ($0.00)."""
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


def ask_agent_json(
    prompt: str,
    *,
    schema: dict[str, Any] | None = None,
    images: Sequence[bytes] = (),
    temperature: float = 0.2,
    timeout: int = 60,
    max_attempts: int = 4,
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """Returns (reply, receipt). `None` means no usable answer, never an invented one."""
    receipt: dict[str, Any] = {"ok": False, "attempts": []}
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
