"""OMEGA 12 — STEP 3: Permanent Preview Reliability Engine.

Guarantees:
1. Reuse existing valid rendered MP4 & thumbnail artifacts before consuming resources on another render.
2. Send rejected/unapproved previews ONLY to the authenticated private Founder Telegram chat (positive chat_id).
3. Label every preview clearly as `UNAPPROVED PREVIEW` (video + thumbnail).
4. Explicitly distinguish:
   - PROVIDER_QUOTA_EXHAUSTED
   - VISUAL_QUALITY_FAILURE
   - RELIGIOUS_POLICY_REJECTION
   - DIAGNOSTIC_UNAPPROVED_PREVIEW
5. If video > 48 MB, create a smaller deterministic FFmpeg Telegram preview copy without modifying the original artifact.
6. Persist preview delivery receipts in D1 via `/api/omega-control` (`preview_claim_delivery` / `preview_settle_delivery`),
   deduplicating strictly by `(episode_id, artifact_hash, rejection_reason)`.
7. Never blindly retry an ambiguous Telegram delivery outcome (`AMBIGUOUS_OUTCOME`).
8. Founder preview inspection NEVER bypasses mandatory QA or authorizes YouTube publication.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable

TELEGRAM_PREVIEW_MAX_BYTES = 48 * 1024 * 1024  # 48 MiB ceiling (< 50 MB Bot API limit)
PRIVATE_FOUNDER_CHAT_RE = re.compile(r"^[1-9]\d{4,18}$")
CREATOR_UA = "P2Media-Studio-Preview/12.0"

REJECTION_REASON_LABELS_AR: dict[str, str] = {
    "PROVIDER_QUOTA_EXHAUSTED": "استنفاد كوتا مزوّد الفحص (Provider Quota Exhausted)",
    "VISUAL_QUALITY_FAILURE": "فشل معيار الجودة البصرية/السمعية (Visual Quality Failure)",
    "RELIGIOUS_POLICY_REJECTION": "رفض بوابة السياسة الدينية والاحتشام (Religious Policy Rejection)",
    "DIAGNOSTIC_UNAPPROVED_PREVIEW": "معاينة تشخيصية غير معتمدة للنشر (Diagnostic Unapproved Preview)",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_private_founder_chat(chat_id: str | None) -> str | None:
    val = str(chat_id or "").strip()
    return val if PRIVATE_FOUNDER_CHAT_RE.match(val) else None


def is_valid_video_artifact(path: Path, min_bytes: int = 20_000) -> bool:
    try:
        if not path or not path.exists() or not path.is_file():
            return False
        if path.stat().st_size < min_bytes:
            return False
        head = path.read_bytes()[:64]
        head_l = head.lstrip().lower()
        if head_l.startswith((b"<!doctype", b"<html", b"<?xml", b"{", b"[")):
            return False
        return (b"ftyp" in head[:32]) or (b"moov" in head[:32]) or (b"mdat" in head[:32]) or head.startswith(b"\x1a\x45\xdf\xa3")
    except Exception:
        return False


def is_valid_image_artifact(path: Path | None, min_bytes: int = 1024) -> bool:
    try:
        if not path or not path.exists() or not path.is_file():
            return False
        if path.stat().st_size < min_bytes:
            return False
        head = path.read_bytes()[:16]
        return (
            head.startswith(b"\x89PNG\r\n\x1a\n")
            or head.startswith(b"\xff\xd8\xff")
            or (head.startswith(b"RIFF") and head[8:12] == b"WEBP")
        )
    except Exception:
        return False


def find_reusable_rendered_artifact(
    episode_id: str,
    search_dirs: list[Path],
) -> tuple[Path | None, Path | None]:
    """Find an existing valid rendered MP4 and matching thumbnail before re-rendering."""
    ep = str(episode_id or "").strip()
    if not ep:
        return None, None
    mp4_candidates: list[Path] = []
    thumb_candidates: list[Path] = []
    for base in search_dirs:
        if not base or not base.exists() or not base.is_dir():
            continue
        for p in base.rglob("*.mp4"):
            if p.name.endswith("_tg_preview_48mb.mp4"):
                continue
            if ep in p.name and is_valid_video_artifact(p):
                mp4_candidates.append(p)
        for pattern in ("*viral*.jpg", "*viral*.png", "*thumb*.jpg", "*thumb*.png", "*cover*.jpg", "*cover*.png"):
            for t in base.rglob(pattern):
                if ep in t.name and is_valid_image_artifact(t):
                    thumb_candidates.append(t)
    mp4_candidates.sort(key=lambda x: x.stat().st_mtime, reverse=True)
    thumb_candidates.sort(key=lambda x: x.stat().st_mtime, reverse=True)
    best_mp4 = mp4_candidates[0] if mp4_candidates else None
    best_thumb = thumb_candidates[0] if thumb_candidates else None
    if best_mp4 and not best_thumb:
        for pattern in ("*viral*.jpg", "*viral*.png", "*thumb*.jpg", "*thumb*.png", "*cover*.jpg", "*cover*.png"):
            for t in best_mp4.parent.glob(pattern):
                if is_valid_image_artifact(t):
                    best_thumb = t
                    break
            if best_thumb:
                break
    return best_mp4, best_thumb


class _StripAuthOnCrossHostRedirect(urllib.request.HTTPRedirectHandler):
    """GitHub Actions artifact downloads HTTP-302 redirect to Azure Blob Storage SAS URLs.
    Default urllib forwards the GitHub `Authorization: Bearer` header across hosts, which
    Azure Blob Storage rejects with HTTP 400/403. Strip Authorization when crossing hosts
    and strictly refuse non-HTTPS redirects."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        import urllib.parse as _up
        old_u = _up.urlsplit(req.full_url)
        new_u = _up.urlsplit(newurl)
        if new_u.scheme != "https":
            return None
        new_req = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new_req is not None and (old_u.netloc or "").lower() != (new_u.netloc or "").lower():
            for h_key in list(new_req.headers.keys()):
                if h_key.lower() == "authorization":
                    new_req.headers.pop(h_key, None)
            for h_key in list(new_req.unredirected_hdrs.keys()):
                if h_key.lower() == "authorization":
                    new_req.unredirected_hdrs.pop(h_key, None)
        return new_req


def download_github_actions_episode_artifact(
    episode_id: str,
    dest_dir: Path,
    *,
    gh_token: str,
    gh_repo: str,
    artifact_pointer: dict[str, Any] | None = None,
    expected_sha256: str = "",
    urlopen_fn: Callable[..., Any] | None = None,
) -> tuple[Path | None, Path | None, dict[str, Any]]:
    """Retrieve a previously rendered MP4 (+ thumbnail) from GitHub Actions Artifacts on a fresh runner.

    Security & integrity guarantees:
      - Strictly rejects path traversal in zip entries (writes flat validated basenames into `dest_dir`).
      - Verifies `is_valid_video_artifact(mp4)` before returning.
      - If `expected_sha256` is supplied, requires exact SHA-256 match; mismatched files are discarded.
    """
    import io
    import zipfile

    ep = str(episode_id or "").strip()
    token = str(gh_token or "").strip()
    repo = str(gh_repo or "").strip()
    exp_sha = str(expected_sha256 or "").strip().lower()
    if not ep or not token or not repo or "/" not in repo:
        return None, None, {"ok": False, "reason": "MISSING_GITHUB_ARTIFACT_CONTEXT"}

    opener = urlopen_fn or urllib.request.build_opener(_StripAuthOnCrossHostRedirect()).open
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": CREATOR_UA,
    }
    ptr = artifact_pointer if isinstance(artifact_pointer, dict) else {}
    run_id = str(ptr.get("github_run_id") or "").strip()
    preferred_name = str(ptr.get("artifact_name") or "").strip()

    urls: list[str] = []
    if run_id.isdigit():
        urls.append(f"https://api.github.com/repos/{repo}/actions/runs/{run_id}/artifacts?per_page=20")
    urls.append(f"https://api.github.com/repos/{repo}/actions/artifacts?per_page=30")

    artifacts: list[dict[str, Any]] = []
    seen_ids: set[int] = set()
    for api_url in urls:
        try:
            req = urllib.request.Request(api_url, headers=headers, method="GET")
            with opener(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            for item in (data.get("artifacts") or []):
                aid = int(item.get("id") or 0)
                if not aid or aid in seen_ids or item.get("expired") is True:
                    continue
                name = str(item.get("name") or "")
                if preferred_name and name == preferred_name:
                    artifacts.insert(0, item)
                    seen_ids.add(aid)
                elif name.startswith("creator-os-") or ep in name:
                    artifacts.append(item)
                    seen_ids.add(aid)
        except Exception:
            continue

    if not artifacts:
        return None, None, {"ok": False, "reason": "NO_MATCHING_GITHUB_ARTIFACTS"}

    dest_dir.mkdir(parents=True, exist_ok=True)
    last_dl_err = ""
    for art in artifacts[:8]:
        dl_url = str(art.get("archive_download_url") or "").strip()
        if not dl_url:
            continue
        try:
            req = urllib.request.Request(dl_url, headers=headers, method="GET")
            with opener(req, timeout=90) as resp:
                raw_zip = resp.read()
        except Exception as dl_exc:
            last_dl_err = f"{type(dl_exc).__name__}:{getattr(dl_exc, 'code', '')}"
            continue
        try:
            with zipfile.ZipFile(io.BytesIO(raw_zip)) as zf:
                extracted_mp4: Path | None = None
                extracted_thumb: Path | None = None
                for member in zf.infolist():
                    if member.is_dir():
                        continue
                    base_name = Path(member.filename).name
                    if not base_name or base_name.startswith(".") or ".." in member.filename:
                        continue
                    lower = base_name.lower()
                    if lower.endswith("_tg_preview_48mb.mp4"):
                        continue
                    if ep not in base_name:
                        continue
                    if lower.endswith(".mp4"):
                        out_p = dest_dir / base_name
                        out_p.write_bytes(zf.read(member))
                        if not is_valid_video_artifact(out_p):
                            out_p.unlink(missing_ok=True)
                            continue
                        actual_sha = sha256_file(out_p).lower()
                        if exp_sha and actual_sha != exp_sha:
                            out_p.unlink(missing_ok=True)
                            continue
                        extracted_mp4 = out_p
                    elif lower.endswith((".jpg", ".jpeg", ".png")):
                        out_t = dest_dir / base_name
                        out_t.write_bytes(zf.read(member))
                        if is_valid_image_artifact(out_t):
                            extracted_thumb = out_t
                        else:
                            out_t.unlink(missing_ok=True)
                if extracted_mp4:
                    return extracted_mp4, extracted_thumb, {
                        "ok": True,
                        "source": "github_actions_artifact",
                        "artifact_id": art.get("id"),
                        "artifact_name": art.get("name"),
                        "artifact_sha256": sha256_file(extracted_mp4),
                    }
        except Exception:
            continue

    return None, None, {
        "ok": False,
        "reason": "EPISODE_MP4_NOT_FOUND_OR_SHA_MISMATCH_IN_ARTIFACTS",
        **({"last_download_error": last_dl_err} if last_dl_err else {}),
    }


def classify_rejection_reason(
    studio_status: str = "",
    qa_report: dict[str, Any] | None = None,
    render_meta: dict[str, Any] | None = None,
    *,
    diagnostic_mode: bool = False,
) -> tuple[str, str]:
    """Strictly distinguish provider quota exhaustion, visual quality failure, and religious policy rejection."""
    st = str(studio_status or "").strip().lower()
    qa = qa_report or {}
    meta = render_meta or {}
    verdict = str(qa.get("verdict") or "").strip().upper()
    issues = [str(i) for i in (qa.get("issues") or []) if i]
    summary = str(qa.get("summary_ar") or "")
    cv = (
        qa.get("cinema_vision_self_repair")
        or (meta.get("cinema_lab_integration") or {}).get("vision_self_repair")
        or {}
    )
    cv_status = str(cv.get("status") or "").strip().upper()
    combined = " | ".join(issues + [summary, st, verdict, cv_status]).lower()

    religious_markers = (
        "blocked_by_religious_guard",
        "religious_review_required",
        "policy_religious_modesty_guard",
        "policy_quran_tts_forbidden",
        "no_music",
        "immodest",
        "uncovered",
        "religious",
        "الاحتشام",
        "دينية",
    )
    if (
        st == "blocked_by_religious_guard"
        or verdict == "RELIGIOUS_REVIEW_REQUIRED"
        or qa.get("immodest_content_detected") is True
        or (cv.get("vision_evaluation") or {}).get("immodest_content_detected") is True
        or any(m in combined for m in religious_markers)
    ):
        detail = issues[0] if issues else (summary or "Blocked by religious/modesty policy gate.")
        return "RELIGIOUS_POLICY_REJECTION", detail[:400]

    quota_markers = (
        "429",
        "deferred_gemini_429",
        "quota",
        "rate limit",
        "resource_exhausted",
        "vision qa unavailable",
        "free-tier binding",
        "كوتا",
    )
    if (
        verdict == "QA_UNVERIFIED"
        or cv_status in ("DEFERRED_GEMINI_429", "DEFERRED_QUOTA")
        or any(m in combined for m in quota_markers)
    ):
        if diagnostic_mode and cv_status == "VISION_SELF_REPAIR_PASS" and not issues:
            return "DIAGNOSTIC_UNAPPROVED_PREVIEW", "Diagnostic non-publishing preview (PUBLISH_YOUTUBE=false)."
        detail = issues[0] if issues else (summary or "Provider Vision QA quota exhausted / unavailable (429).")
        return "PROVIDER_QUOTA_EXHAUSTED", detail[:400]

    score = qa.get("score")
    if score is None:
        score = cv.get("total_score")
    if (
        st == "qa_blocked_needs_fix"
        or verdict in ("FAIL", "NEEDS_FIX", "VISION_QA_BELOW_THRESHOLD")
        or cv_status in ("VISION_QA_BELOW_THRESHOLD", "CHAMPION_FALLBACK_PRESERVED_BELOW_THRESHOLD")
        or (isinstance(score, (int, float)) and float(score) < 85.0)
        or qa.get("can_export_publish") is False
    ):
        detail = issues[0] if issues else (summary or f"Visual/audio quality below threshold (score={score}).")
        return "VISUAL_QUALITY_FAILURE", detail[:400]

    if diagnostic_mode:
        return "DIAGNOSTIC_UNAPPROVED_PREVIEW", "Diagnostic non-publishing preview (PUBLISH_YOUTUBE=false)."
    return "VISUAL_QUALITY_FAILURE", (issues[0] if issues else "Unapproved preview held before publication.")[:400]


def probe_video_duration_sec(mp4_path: Path, fallback_dur: float = 60.0) -> float:
    try:
        out = subprocess.check_output(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1", str(mp4_path),
            ],
            stderr=subprocess.DEVNULL,
            timeout=15,
        ).decode("utf-8", errors="ignore").strip()
        val = float(out)
        if val > 0:
            return val
    except Exception:
        pass
    return float(fallback_dur if fallback_dur and fallback_dur > 0 else 60.0)


def prepare_telegram_preview_video(
    mp4_path: Path,
    *,
    max_bytes: int = TELEGRAM_PREVIEW_MAX_BYTES,
    duration_sec: float | None = None,
    ffmpeg_bin: str = "ffmpeg",
) -> dict[str, Any]:
    """If video > 48 MB, generate a deterministic FFmpeg compressed sibling without modifying original."""
    orig_size = mp4_path.stat().st_size
    if orig_size <= max_bytes:
        return {
            "path": mp4_path,
            "compressed": False,
            "original_size_bytes": orig_size,
            "delivered_size_bytes": orig_size,
        }

    dur = max(1.0, float(duration_sec if duration_sec and duration_sec > 0 else probe_video_duration_sec(mp4_path)))
    out_path = mp4_path.with_name(f"{mp4_path.stem}_tg_preview_48mb.mp4")

    def _encode_once(target_ratio: float, audio_kbps: int) -> int:
        target_bits = int(max_bytes * target_ratio * 8)
        total_kbps = max(320, int(target_bits / dur / 1000))
        video_kbps = max(220, min(6000, total_kbps - audio_kbps))
        cmd = [
            ffmpeg_bin, "-y",
            "-i", str(mp4_path),
            "-map", "0:v:0", "-map", "0:a:0?",
            "-c:v", "libx264", "-preset", "medium",
            "-b:v", f"{video_kbps}k",
            "-maxrate", f"{video_kbps}k",
            "-bufsize", f"{video_kbps * 2}k",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", f"{audio_kbps}k",
            "-movflags", "+faststart",
            "-threads", "1",
            str(out_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=300)
        return out_path.stat().st_size

    audio_kbps = 96 if dur > 120 else 128
    comp_size = _encode_once(0.90, audio_kbps)
    if comp_size > max_bytes:
        comp_size = _encode_once(0.72, 64)
    if comp_size > max_bytes:
        raise RuntimeError(f"TELEGRAM_PREVIEW_COMPRESSION_EXCEEDED_LIMIT:{comp_size}>{max_bytes}")

    return {
        "path": out_path,
        "compressed": True,
        "original_size_bytes": orig_size,
        "delivered_size_bytes": comp_size,
    }


def build_unapproved_preview_caption(
    *,
    episode_id: str,
    title_ar: str,
    duration_sec: float,
    render_mode: str,
    rejection_reason: str,
    rejection_detail: str,
    artifact_hash: str,
    original_size_bytes: int,
    delivered_size_bytes: int,
    compressed_for_telegram: bool,
    reused_existing_artifact: bool,
) -> str:
    reason_ar = REJECTION_REASON_LABELS_AR.get(rejection_reason, rejection_reason)
    orig_mb = original_size_bytes / (1024 * 1024)
    del_mb = delivered_size_bytes / (1024 * 1024)
    size_line = (
        f"📦 الحجم: {del_mb:.2f} MB (مضغوط من {orig_mb:.2f} MB دون تعديل الأصل)"
        if compressed_for_telegram
        else f"📦 الحجم: {orig_mb:.2f} MB"
    )
    reuse_note = "نعم (إعادة استخدام أصل موجود)" if reused_existing_artifact else "لا (رندر جديد غير ناشر)"
    lines = [
        "⚠️ UNAPPROVED PREVIEW — معاينة غير معتمدة (لم يُنشر على يوتيوب)",
        f"• الحلقة: {episode_id} — «{title_ar or ''}»",
        f"• المدة: {duration_sec:.1f}ث | النمط: {render_mode or 'hybrid'}",
        f"• التصنيف: {rejection_reason} — {reason_ar}",
        f"• التفاصيل: {rejection_detail[:180]}" if rejection_detail else "",
        f"• {size_line} | إعادة استخدام: {reuse_note}",
        f"• البصمة (SHA-256): {artifact_hash[:16]}...",
        "• فحص المعاينة لا يتجاوز بوابة QA الإلزامية ولا يعتمد النشر على يوتيوب.",
    ]
    return "\n".join(l for l in lines if l)[:1000]


def build_unapproved_thumbnail_caption(
    *,
    episode_id: str,
    title_ar: str,
    rejection_reason: str,
    artifact_hash: str,
) -> str:
    reason_ar = REJECTION_REASON_LABELS_AR.get(rejection_reason, rejection_reason)
    return (
        f"🖼️ UNAPPROVED PREVIEW — الصورة المصغّرة (معاينة غير معتمدة — لم يُنشر على يوتيوب)\n"
        f"• الحلقة: {episode_id} — «{title_ar or ''}»\n"
        f"• التصنيف: {rejection_reason} — {reason_ar}\n"
        f"• البصمة: {artifact_hash[:16]}..."
    )[:900]


def classify_telegram_http_result(returncode: int, stdout_text: str, stderr_text: str = "") -> dict[str, Any]:
    """Strictly distinguish DELIVERED, FAILED_DEFINITIVE, and AMBIGUOUS_OUTCOME (never blindly retried)."""
    text = (stdout_text or "").strip()
    if returncode != 0:
        # curl exit 28=timeout, 18/52/56=transfer reset/EOF -> Telegram may have received bytes!
        return {
            "outcome": "AMBIGUOUS_OUTCOME",
            "message_id": None,
            "error": f"curl_exit_{returncode}:{(stderr_text or text)[:180]}",
        }
    lines = text.rsplit("\n", 1)
    body_str = lines[0] if len(lines) == 2 else text
    http_code = int(lines[1]) if (len(lines) == 2 and lines[1].strip().isdigit()) else 0
    try:
        parsed = json.loads(body_str)
    except Exception:
        return {
            "outcome": "AMBIGUOUS_OUTCOME",
            "message_id": None,
            "http_code": http_code,
            "error": f"non_json_response_http_{http_code}:{body_str[:160]}",
        }
    if http_code == 200 and parsed.get("ok") is True and (parsed.get("result") or {}).get("message_id") is not None:
        return {
            "outcome": "DELIVERED",
            "message_id": str(parsed["result"]["message_id"]),
            "http_code": 200,
        }
    if parsed.get("ok") is False and (400 <= http_code < 500 or isinstance(parsed.get("error_code"), int)):
        err_code = parsed.get("error_code", http_code)
        if int(err_code) >= 500:
            return {
                "outcome": "AMBIGUOUS_OUTCOME",
                "message_id": None,
                "http_code": http_code,
                "error": f"telegram_5xx_{err_code}:{str(parsed.get('description') or '')[:160]}",
            }
        return {
            "outcome": "FAILED_DEFINITIVE",
            "message_id": None,
            "http_code": http_code,
            "error": f"telegram_api_{err_code}:{str(parsed.get('description') or '')[:160]}",
        }
    return {
        "outcome": "AMBIGUOUS_OUTCOME",
        "message_id": None,
        "http_code": http_code,
        "error": f"unexpected_http_{http_code}:{body_str[:160]}",
    }


def _call_bridge(
    base_url: str,
    bridge_key: str,
    payload: dict[str, Any],
    *,
    timeout: int = 25,
) -> dict[str, Any]:
    url = f"{base_url.rstrip('/')}/api/omega-control"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "User-Agent": CREATOR_UA,
            **({"Authorization": f"Bearer {bridge_key}"} if bridge_key else {}),
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as he:
        raw = he.read().decode("utf-8", errors="ignore")
        try:
            return json.loads(raw)
        except Exception:
            return {"ok": False, "error": f"BRIDGE_HTTP_{he.code}", "raw": raw[:200]}


def _default_curl_telegram_upload(
    method: str,
    token: str,
    chat_id: str,
    file_field: str,
    file_path: Path,
    caption: str,
    extra_fields: list[tuple[str, str]] | None = None,
) -> dict[str, Any]:
    cmd = [
        "curl", "-sS",
        "--max-time", "120",
        "--write-out", "\n%{http_code}",
        "-X", "POST", f"https://api.telegram.org/bot{token}/{method}",
        "-F", f"chat_id={chat_id}",
        "-F", f"caption={caption}",
        "-F", f"{file_field}=@{file_path}",
    ]
    for k, v in (extra_fields or []):
        cmd.extend(["-F", f"{k}={v}"])
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    return classify_telegram_http_result(proc.returncode, proc.stdout, proc.stderr)


def deliver_unapproved_preview_to_founder(
    *,
    mp4_path: Path,
    thumbnail_path: Path | None = None,
    episode_id: str,
    channel_id: str = "tamanina_space",
    title_ar: str = "",
    duration_sec: float = 0.0,
    render_mode: str = "hybrid",
    rejection_reason: str,
    rejection_detail: str = "",
    reused_existing_artifact: bool = False,
    intervention_type: str = "AUTONOMOUS_STUDIO_REJECTED_PREVIEW",
    workflow_run_id: str = "",
    bot_token: str | None = None,
    founder_chat_id: str | None = None,
    bridge_base_url: str | None = None,
    bridge_key: str | None = None,
    bridge_fn: Callable[[dict[str, Any]], dict[str, Any]] | None = None,
    telegram_upload_fn: Callable[..., dict[str, Any]] | None = None,
    max_bytes: int = TELEGRAM_PREVIEW_MAX_BYTES,
) -> dict[str, Any]:
    """End-to-end reliable UNAPPROVED PREVIEW delivery with D1 receipts, dedup, 48MB compression & ambiguity guard."""
    token = (bot_token if bot_token is not None else (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "")).strip()
    raw_chat = founder_chat_id if founder_chat_id is not None else (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "")
    private_chat = validate_private_founder_chat(raw_chat)

    if not private_chat:
        return {
            "ok": False,
            "sent": False,
            "error": "FOUNDER_PRIVATE_CHAT_REQUIRED",
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }
    if not token:
        return {
            "ok": False,
            "sent": False,
            "error": "TELEGRAM_BOT_TOKEN_MISSING",
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }
    if not is_valid_video_artifact(mp4_path):
        return {
            "ok": False,
            "sent": False,
            "error": "INVALID_VIDEO_ARTIFACT",
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }

    # Always hash ORIGINAL artifact (before any 48 MB Telegram compression)
    artifact_hash = sha256_file(mp4_path)
    original_size = mp4_path.stat().st_size
    dur = float(duration_sec if duration_sec and duration_sec > 0 else probe_video_duration_sec(mp4_path))

    base = (bridge_base_url if bridge_base_url is not None else os.environ.get("CREATOR_OS_BASE_URL", "")).strip()
    bkey = (bridge_key if bridge_key is not None else os.environ.get("STUDIO_BRIDGE_KEY", "")).strip()
    call_d1 = bridge_fn or ((lambda p: _call_bridge(base, bkey, p)) if (base and bkey) else None)
    if call_d1 is None:
        return {
            "ok": False,
            "sent": False,
            "error": "D1_BRIDGE_REQUIRED_FOR_DEDUP",
            "artifact_hash": artifact_hash,
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }

    claim_res = call_d1({
        "action": "preview_claim_delivery",
        "episode_id": episode_id,
        "channel_id": channel_id,
        "artifact_hash": artifact_hash,
        "rejection_reason": rejection_reason,
        "rejection_detail": rejection_detail,
        "telegram_chat_id": private_chat,
        "original_size_bytes": original_size,
        "reused_existing_artifact": bool(reused_existing_artifact),
        "intervention_type": intervention_type,
        "workflow_run_id": workflow_run_id or os.environ.get("GITHUB_RUN_ID", ""),
    })
    if not claim_res.get("ok"):
        return {
            "ok": False,
            "sent": False,
            "error": claim_res.get("error") or "PREVIEW_CLAIM_FAILED",
            "artifact_hash": artifact_hash,
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }
    if not claim_res.get("allow_send"):
        return {
            "ok": bool(claim_res.get("deduplicated")),
            "sent": False,
            "deduplicated": bool(claim_res.get("deduplicated")),
            "blocked_ambiguous": bool(claim_res.get("blocked_ambiguous")),
            "reason": claim_res.get("reason"),
            "artifact_hash": artifact_hash,
            "receipt": claim_res.get("receipt"),
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }

    receipt_id = str(claim_res["receipt_id"])
    dedup_key = str(claim_res["dedup_key"])

    try:
        prep = prepare_telegram_preview_video(mp4_path, max_bytes=max_bytes, duration_sec=dur)
    except Exception as comp_exc:
        call_d1({
            "action": "preview_settle_delivery",
            "receipt_id": receipt_id,
            "delivery_status": "FAILED_DEFINITIVE",
            "rejection_detail": f"{rejection_detail} | compression_error: {comp_exc}"[:480],
            "original_size_bytes": original_size,
            "delivered_size_bytes": 0,
            "compressed_for_telegram": False,
            "reused_existing_artifact": bool(reused_existing_artifact),
        })
        return {
            "ok": False,
            "sent": False,
            "error": f"COMPRESSION_FAILED:{comp_exc}",
            "receipt_id": receipt_id,
            "artifact_hash": artifact_hash,
            "qa_bypassed": False,
            "youtube_publish_authorized": False,
        }

    send_fn = telegram_upload_fn or _default_curl_telegram_upload
    thumb_msg_id: str | None = None
    if thumbnail_path and is_valid_image_artifact(thumbnail_path):
        t_cap = build_unapproved_thumbnail_caption(
            episode_id=episode_id,
            title_ar=title_ar,
            rejection_reason=rejection_reason,
            artifact_hash=artifact_hash,
        )
        t_res = send_fn("sendPhoto", token, private_chat, "photo", thumbnail_path, t_cap, None)
        if t_res.get("outcome") == "DELIVERED":
            thumb_msg_id = str(t_res["message_id"])

    v_cap = build_unapproved_preview_caption(
        episode_id=episode_id,
        title_ar=title_ar,
        duration_sec=dur,
        render_mode=render_mode,
        rejection_reason=rejection_reason,
        rejection_detail=rejection_detail,
        artifact_hash=artifact_hash,
        original_size_bytes=prep["original_size_bytes"],
        delivered_size_bytes=prep["delivered_size_bytes"],
        compressed_for_telegram=prep["compressed"],
        reused_existing_artifact=reused_existing_artifact,
    )
    v_res = send_fn(
        "sendVideo",
        token,
        private_chat,
        "video",
        prep["path"],
        v_cap,
        [("supports_streaming", "true")],
    )
    outcome = str(v_res.get("outcome") or "AMBIGUOUS_OUTCOME")
    video_msg_id = v_res.get("message_id")

    settle_res = call_d1({
        "action": "preview_settle_delivery",
        "receipt_id": receipt_id,
        "delivery_status": outcome,
        "telegram_message_id": video_msg_id,
        "telegram_thumbnail_message_id": thumb_msg_id,
        "original_size_bytes": prep["original_size_bytes"],
        "delivered_size_bytes": prep["delivered_size_bytes"],
        "compressed_for_telegram": bool(prep["compressed"]),
        "reused_existing_artifact": bool(reused_existing_artifact),
        "rejection_detail": (
            rejection_detail if outcome == "DELIVERED"
            else f"{rejection_detail} | telegram={v_res.get('error', outcome)}"[:480]
        ),
    })

    return {
        "ok": outcome == "DELIVERED" and bool(settle_res.get("ok")),
        "sent": outcome == "DELIVERED",
        "delivery_status": outcome,
        "receipt_id": receipt_id,
        "dedup_key": dedup_key,
        "episode_id": episode_id,
        "artifact_hash": artifact_hash,
        "rejection_reason": rejection_reason,
        "telegram_message_id": video_msg_id,
        "telegram_thumbnail_message_id": thumb_msg_id,
        "original_size_bytes": prep["original_size_bytes"],
        "delivered_size_bytes": prep["delivered_size_bytes"],
        "compressed_for_telegram": bool(prep["compressed"]),
        "reused_existing_artifact": bool(reused_existing_artifact),
        "intervention_type": intervention_type,
        "qa_bypassed": False,
        "youtube_publish_authorized": False,
        "receipt": settle_res.get("receipt"),
    }
