#!/usr/bin/env python3
"""
P2Media OMEGA — Arena Artifact Preservation, Visual Gallery & Founder Telegram Delivery ($0)
===========================================================================================
Ensures EVERY real visual/video artifact produced in isolated Arena runs (diagnostic
simulations and autonomous cycles) is:
  1. Preserved permanently in the workflow's artifact upload directory (`ARENA_ARTIFACT_OUT_DIR`)
     with a complete machine-readable `manifest.json` (resolution, duration, file size, SHA-256,
     responsible employee, creative objective, tools used, experimental metrics, prior experience
     influence, and artifact category).
  2. Rendered into a self-contained visual comparison `gallery.html` for instant side-by-side
     inspection once downloaded from GitHub Actions.
  3. Delivered automatically to the authenticated Founder's private Telegram via Bot API
     `sendPhoto` / `sendVideo` with truthful captions and the direct GitHub Actions run/download URL.

ZERO hardcoded creative decisions, ZERO fabricated metrics, $0.00 additional spend.
"""
from __future__ import annotations

import hashlib
import html
import json
import mimetypes
import os
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def github_run_url() -> str | None:
    repo = (os.environ.get("GITHUB_REPOSITORY") or "engmahmoud2057-netizen/p2media-studio").strip()
    run_id = (os.environ.get("GITHUB_RUN_ID") or "").strip()
    if run_id:
        return f"https://github.com/{repo}/actions/runs/{run_id}"
    return None


def write_manifest_and_gallery(
    *,
    out_dir: Path,
    run_title: str,
    batch_id: str,
    entries: list[dict[str, Any]],
) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    run_url = github_run_url()
    enriched: list[dict[str, Any]] = []
    for entry in entries:
        item = dict(entry)
        p = Path(str(item.get("file_path") or ""))
        if p.is_file():
            item["file_size_bytes"] = p.stat().st_size
            item["sha256"] = item.get("sha256") or sha256_file(p)
            try:
                item["relative_path"] = str(p.relative_to(out_dir))
            except ValueError:
                item["relative_path"] = p.name
        item["github_run_url"] = run_url
        enriched.append(item)

    manifest = {
        "schema": "OMEGA_ARENA_ARTIFACT_MANIFEST_V1",
        "batch_id": batch_id,
        "run_title": run_title,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "github_run_url": run_url,
        "artifact_count": len(enriched),
        "artifacts": enriched,
    }
    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    cards_html = []
    for it in enriched:
        rel = html.escape(str(it.get("relative_path") or ""))
        is_video = rel.lower().endswith(".mp4")
        media_tag = (
            f'<video controls preload="metadata" src="{rel}" style="width:100%;max-height:420px;border-radius:8px;background:#000"></video>'
            if is_video
            else f'<a href="{rel}" target="_blank"><img src="{rel}" loading="lazy" style="width:100%;max-height:420px;object-fit:contain;border-radius:8px;background:#081018"/></a>'
        )
        metrics = it.get("experimental_result") or {}
        cards_html.append(
            f"""<div class="card">
  <div class="head"><strong>{html.escape(str(it.get('label') or it.get('artifact_id') or ''))}</strong>
  <span class="badge">{html.escape(str(it.get('category') or 'ARTIFACT'))}</span></div>
  {media_tag}
  <ul>
    <li><b>Employee:</b> {html.escape(str(it.get('responsible_employee') or 'N/A'))}</li>
    <li><b>Objective:</b> {html.escape(str(it.get('creative_objective') or 'N/A'))}</li>
    <li><b>Tools:</b> {html.escape(', '.join(it.get('tools_used') or []) or 'none')}</li>
    <li><b>Spec:</b> {html.escape(str(it.get('resolution') or '1080x1920'))} · {html.escape(str(it.get('duration_sec') if it.get('duration_sec') is not None else 'static'))} · {int(it.get('file_size_bytes') or 0):,} bytes</li>
    <li><b>Prior Experience:</b> {html.escape(', '.join(it.get('prior_experience_ids') or []) or 'None (Baseline)')}</li>
    <li><b>Result:</b> {html.escape(json.dumps(metrics, ensure_ascii=False)[:240])}</li>
    <li><b>SHA-256:</b> <code>{html.escape(str(it.get('sha256') or '')[:24])}</code></li>
  </ul>
</div>"""
        )

    gallery_html = f"""<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"/>
<title>{html.escape(run_title)} — {html.escape(batch_id)}</title>
<style>
body{{font-family:system-ui,-apple-system,sans-serif;background:#0b1118;color:#e6eef7;margin:0;padding:24px}}
h1{{margin:0 0 8px}} .meta{{color:#9bb0c6;margin-bottom:20px}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:18px}}
.card{{background:#121b26;border:1px solid #243447;border-radius:12px;padding:14px}}
.head{{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px}}
.badge{{font-size:11px;padding:2px 8px;border-radius:999px;background:#1d3557;color:#a8dadc}}
ul{{list-style:none;padding:0;margin:10px 0 0;font-size:13px;line-height:1.55}} li{{margin-bottom:4px}}
code{{color:#f4d35e}} a{{color:#72efdd}}
</style></head><body>
<h1>{html.escape(run_title)}</h1>
<div class="meta">Batch: <code>{html.escape(batch_id)}</code> · Artifacts: {len(enriched)} · Generated: {html.escape(manifest['generated_at_utc'])} {f'· <a href="{html.escape(run_url)}">GitHub Actions Run & Download</a>' if run_url else ''}</div>
<div class="grid">{''.join(cards_html)}</div>
</body></html>"""
    gallery_path = out_dir / "gallery.html"
    gallery_path.write_text(gallery_html, encoding="utf-8")
    return {
        "manifest_path": str(manifest_path),
        "gallery_path": str(gallery_path),
        "artifact_count": len(enriched),
        "github_run_url": run_url,
    }


def _send_telegram_multipart(endpoint: str, field_name: str, file_path: Path, caption: str) -> bool:
    token = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
    chat_id = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
    if not (token and chat_id and file_path.is_file()):
        return False
    boundary = f"----P2MediaBoundary{uuid.uuid4().hex}"
    ctype = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"chat_id\"\r\n\r\n{chat_id}\r\n".encode("utf-8"),
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"caption\"\r\n\r\n{caption[:980]}\r\n".encode("utf-8"),
        (
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field_name}\"; filename=\"{file_path.name}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n"
        ).encode("utf-8"),
        file_path.read_bytes(),
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    body = b"".join(parts)
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{endpoint}",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            result = json.load(resp)
            message = result.get("result") or {}
            chat = message.get("chat") or {}
            return (result.get("ok") is True and isinstance(message.get("message_id"), int)
                    and str(chat.get("id")) == chat_id and chat.get("type") == "private"
                    and bool(message.get(field_name)))
    except Exception:
        return False


def deliver_artifacts_to_founder_telegram(
    entries: list[dict[str, Any]],
    *,
    max_media: int = 8,
) -> dict[str, Any]:
    """Delivers actual rendered PNG/MP4 files directly to the Founder's private Telegram."""
    sent = 0
    attempted = 0
    for it in entries:
        if attempted >= max_media:
            break
        p = Path(str(it.get("file_path") or ""))
        if not p.is_file() or p.stat().st_size == 0 or p.stat().st_size > 45 * 1024 * 1024:
            continue
        is_video = p.suffix.lower() == ".mp4"
        attempted += 1
        metrics = it.get("experimental_result") or {}
        dur_part = f" | المدة: {it.get('duration_sec')}ث" if it.get('duration_sec') else ""
        caption = (
            f"🎨 {it.get('label') or it.get('artifact_id')}\n"
            f"• النوع: {it.get('category')} | الموظف: {it.get('responsible_employee')}\n"
            f"• المقاس: {it.get('resolution') or '1080x1920'} | الحجم: {p.stat().st_size:,} بايت{dur_part}\n"
            f"• الأدوات: {', '.join(it.get('tools_used') or []) or 'بدون'}\n"
            f"• النتيجة المقاسة: passed={metrics.get('passed')} | reason={metrics.get('reason')}\n"
            f"• SHA-256: {str(it.get('sha256') or '')[:16]}"
        )
        ok = _send_telegram_multipart(
            "sendVideo" if is_video else "sendPhoto",
            "video" if is_video else "photo",
            p,
            caption,
        )
        if ok:
            sent += 1
    return {"attempted": attempted, "sent": sent, "github_run_url": github_run_url()}
