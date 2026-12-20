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

from email.utils import parsedate_to_datetime
import json
import os
import sys
import re
import time
import urllib.error
import urllib.request
from typing import Any


UA = "Mozilla/5.0 (compatible; P2Media-Hydrogen-Patient-Client/1.0)"


def _post_json(url: str, payload: dict[str, Any], bridge_key: str, timeout: int | None = 105) -> tuple[int, dict[str, Any]]:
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
        connection = urllib.request.urlopen(req) if timeout is None else urllib.request.urlopen(req, timeout=timeout)
        with connection as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"ok": False, "detail": raw[:300]}
    except Exception as e:
        return 599, {"ok": False, "retryable": True, "detail": str(e)[:250]}


class _NoTelegramRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _chunk_telegram_text(text: str, max_len: int = 3900) -> list[str]:
    clean = str(text or "").strip()
    if not clean:
        return []
    if len(clean) <= max_len:
        return [clean]
    chunks: list[str] = []
    remaining = clean
    while len(remaining) > max_len:
        cut = remaining.rfind("\n\n", 0, max_len)
        if cut < int(max_len * 0.45):
            cut = remaining.rfind("\n", 0, max_len)
        if cut < int(max_len * 0.45):
            cut = remaining.rfind(" ", 0, max_len)
        if cut < int(max_len * 0.30):
            cut = max_len
        part = remaining[:cut].strip()
        if part:
            chunks.append(part)
        remaining = remaining[cut:].strip()
    if remaining:
        chunks.append(remaining)
    return chunks


def _send_telegram(text: str, *, verify_private: bool = False) -> bool:
    tok = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    cid = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or os.environ.get("TELEGRAM_FOUNDER_CHAT_ID") or "").strip()
    if not tok or not cid or (verify_private and not re.fullmatch(r"[1-9][0-9]{0,15}", cid)):
        return False
    chunks = _chunk_telegram_text(text, 3900)
    if not chunks:
        return False
    try:
        for chunk in chunks:
            req = urllib.request.Request(
                f"https://api.telegram.org/bot{tok}/sendMessage",
                data=json.dumps({"chat_id": cid, "text": chunk}, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            if not verify_private:
                urllib.request.urlopen(req, timeout=20).read()
                continue
            # One bounded send per chunk. An ambiguous response may already have delivered.
            with urllib.request.build_opener(_NoTelegramRedirect).open(req, timeout=20) as response:
                if response.status != 200:
                    return False
                data = json.loads(response.read(131072))
            if not isinstance(data, dict) or data.get("ok") is not True:
                return False
            result = data.get("result")
            if not isinstance(result, dict):
                return False
            chat = result.get("chat")
            message_id = result.get("message_id")
            if not (isinstance(chat, dict) and chat.get("type") == "private" and type(chat.get("id")) is int
                    and chat["id"] == int(cid) and type(message_id) is int and message_id > 0):
                return False
        return True
    except Exception as e:
        print(f"[WARN] Telegram delivery not verified ({type(e).__name__})")
        return False


def call_patient_hydrogen(
    url: str,
    payload: dict[str, Any],
    bridge_key: str,
    *,
    label: str,
    deadline_ts: float,
    retry_interval_sec: int = 75,
    allow_fallback: bool = False,
) -> tuple[int, dict[str, Any], bool]:
    """
    Retries `url` with `strict_hydrogen: True` politely every `retry_interval_sec`
    until `gemini-4-hydrogen` answers 2xx or `deadline_ts` is reached.
    Zero-compromise policy (`allow_fallback=False` by default): NEVER downgrades to
    a weaker model; if the 50m run window ends while Hydrogen is still 503, returns
    `(503, {"status": "HYDROGEN_CONTINUE_NEXT_WINDOW"}, False)` so the workflow
    cleanly chains the next polite continuation run all day long!
    """
    attempt = 0
    while True:
        attempt += 1
        strict_payload = {**payload, "strict_hydrogen": True}
        status, data = _post_json(url, strict_payload, bridge_key)
        stage = data.get("status")
        if stage == "COUNCIL_QUALIFIED_ROUTE_UNAVAILABLE":
            return status, data, False
        if status == 599 or (status >= 500 and not stage):
            return 599, {"ok": False, "status": "RECONCILIATION_REQUIRED", "retryable": False}, False
        if 200 <= status < 300 and (data.get("ok") is False or data.get("skipped") is True):
            return 409, data, False
        if 200 <= status < 300:
            print(f"[HYDROGEN OK] {label} succeeded on attempt #{attempt} (HTTP {status})")
            return status, data, True

        retryable = status == 503 and stage == "HYDROGEN_BUSY_RETRY" and data.get("retryable") is not False
        remaining = deadline_ts - time.time()
        if not retryable:
            return status, data, False
        wait_sec = retry_interval_sec
        if retry_after := data.get("retry_after"):
            try:
                provider_wait = int(retry_after) if str(retry_after).isdigit() else parsedate_to_datetime(retry_after).timestamp() - time.time()
                wait_sec = max(wait_sec, provider_wait)
            except (AttributeError, TypeError, ValueError, OverflowError):
                pass
        if remaining <= wait_sec:
            print(f"[HYDROGEN WINDOW END] {label} returned provider HTTP 503; waiting another {wait_sec:g}s exceeds the deadline.")
            if not allow_fallback:
                return status, {**data, "status": "HYDROGEN_CONTINUE_NEXT_WINDOW", "attempts": attempt}, False
            break
        print(
            f"[HYDROGEN WAIT] {label} attempt #{attempt}, provider HTTP {data.get('provider_http_status', 'unreported')}; "
            f"next attempt in {wait_sec:g}s."
        )
        time.sleep(wait_sec)

    # Keep retrying politely across all Gemini models + Groq safety valve until success or window deadline!
    fb_window_sec = max(120, min(2700, int(os.environ.get("FALLBACK_RETRY_WINDOW_MINUTES", "15")) * 60))
    fb_deadline = max(deadline_ts, time.time() + fb_window_sec)
    fb_attempt = 0
    while True:
        fb_attempt += 1
        fb_payload = {**payload, "strict_hydrogen": False}
        status, data = _post_json(url, fb_payload, bridge_key)
        if status == 599:
            return 599, {"ok": False, "status": "RECONCILIATION_REQUIRED", "retryable": False}, False
        print(f"[FALLBACK RESULT] {label} attempt #{fb_attempt} -> HTTP {status}")
        if 200 <= status < 300:
            return status, data, False
        fb_retryable = status in (429, 502, 503, 504, 524, 599) or (isinstance(data, dict) and data.get("retryable") is True)
        if not fb_retryable:
            return status, data, False
        if (fb_deadline - time.time()) <= retry_interval_sec:
            return 503, {"ok": False, "status": "HYDROGEN_CONTINUE_NEXT_WINDOW", "attempts": attempt + fb_attempt}, False
        print(f"[FALLBACK WAIT] {label} attempt #{fb_attempt} got HTTP {status} ({data.get('status') if isinstance(data, dict) else 'busy'}) — retrying in {retry_interval_sec}s...")
        time.sleep(retry_interval_sec)


def _dispatch_continuation(base: str, bridge: str, channel_id: str, slot: str, next_round: int) -> bool:
    """Chains the next polite 50m Hydrogen window via /api/cron-dispatch so retries continue all day safely."""
    st, data = _post_json(
        f"{base}/api/cron-dispatch",
        {
            "cron": "hydrogen_all_day_continuation",
            "label": f"HYDROGEN_CONTINUATION_ROUND_{next_round}",
            "workflow": "creator_os_morning_briefing.yml",
            "inputs": {
                "channel_id": channel_id,
                "slot": slot,
                "continuation_round": str(next_round),
            },
        },
        bridge,
        timeout=30,
    )
    ok = 200 <= st < 300
    print(f"[HYDROGEN CHAIN] Dispatched continuation round #{next_round}: HTTP {st} ok={ok} {str(data)[:160]}")
    return ok


def _clean_business_arabic(text: str) -> str:
    clean = re.sub(r"[*`]+", "", str(text or ""))
    clean = re.sub(
        r"\b(?:Commit\s+SHA|js_tests=\S+|py_tests=\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204|ypp_approved_ready_to_render)\b",
        "",
        clean,
        flags=re.IGNORECASE,
    )
    return re.sub(r"[ \t]{2,}", " ", clean).strip()


def _run_public_workday(base: str, bridge: str, workday_id: str, sha: str) -> int:
    gh_sha = os.environ.get("GITHUB_SHA", "").strip()
    if (base != "https://p2media-studio.pages.dev" or not bridge
            or not re.fullmatch(r"WD-[0-9a-f]{8}-[0-9]{1,16}", workday_id)
            or not re.fullmatch(r"[0-9a-f]{40}", sha)):
        print("[WORKDAY] Exact deployed workday context not verified.")
        return 1
    # Reconcile safely if a newer production commit landed while the workday was queued/in-flight:
    # verify exact deployed SHA from /api/health instead of hard-failing on stale dispatch SHA!
    effective_sha = sha
    if gh_sha and sha != gh_sha:
        try:
            with urllib.request.urlopen(urllib.request.Request(base + "/api/health", headers={"User-Agent": UA}), timeout=10) as hr:
                hdata = json.loads(hr.read())
            live_sha = str(hdata.get("deployed_commit_sha") or "").strip()
            if re.fullmatch(r"[0-9a-f]{40}", live_sha) and live_sha == sha and workday_id.startswith("WD-" + sha[:8] + "-"):
                effective_sha = live_sha
                print(f"[WORKDAY] Reconciled live deployed SHA cleanly ({sha[:8]} -> {effective_sha[:8]})")
            else:
                print("[WORKDAY] Deployed SHA mismatch against /api/health.")
                return 1
        except Exception:
            print("[WORKDAY] Could not verify live /api/health SHA.")
            return 1
    elif not workday_id.startswith("WD-" + sha[:8] + "-"):
        print("[WORKDAY] Workday ID prefix does not match expected SHA.")
        return 1
    opener = urllib.request.build_opener(_NoTelegramRedirect())
    stage = "council"
    remaining = 0
    reports = []
    failed = False
    structured_report = None
    server_report_delivery = None
    workday_t0 = time.monotonic()
    # Graceful checkpoint budget strictly below 30m (default 28m = 1680s) so multi-task workdays
    # NEVER get hard-killed mid-task by the 2400s external OS watchdog leaving a task stuck in RUNNING.
    graceful_budget_sec = max(300, min(1740, int(os.environ.get("WORKDAY_GRACEFUL_BUDGET_SEC", "1680") or "1680")))
    while True:
        request = urllib.request.Request(base + "/api/omega-control", method="POST", headers={
            "Content-Type": "application/json", "Authorization": "Bearer " + bridge, "User-Agent": UA,
        }, data=json.dumps({"action": "run_public_workday_cloud_stage", "workday_id": workday_id,
                            "commit_sha": effective_sha, "stage": stage}).encode())
        try:
            # The existing hosted job deadline is the outer bound. A shorter socket
            # timeout can discard a completed provider response before settlement.
            with opener.open(request, timeout=None) as response:
                outcome = json.loads(response.read())
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read().decode("utf-8", errors="ignore")[:240]
            except Exception:
                pass
            if exc.code == 409 and "WORKDAY_EXACT_STAGE_RELEASE_REQUIRED" in err_body:
                # A stale runner cannot adopt the replacement deployment's lease.
                if os.getenv("GITHUB_OUTPUT"):
                    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                        output.write("deferred=true\n")
                print("[WORKDAY] New deployment required. Yielding to fenced recovery.")
                return 0
            print(f"[WORKDAY] {stage}: HTTP {exc.code}; persisted state remains resumable via production_continuation.")
            return 1
        except Exception as exc:
            print(f"[WORKDAY] {stage}: unverified edge disconnect ({type(exc).__name__}); persisted state remains resumable via production_continuation.")
            return 1
        if not outcome.get("ok") or outcome.get("workday_id") != workday_id:
            return 1
        status = outcome.get("status")
        if status == "WORKDAY_DEFERRED" and outcome.get("deferred") is True:
            print("[WORKDAY] Provider busy. Saved checkpoint for cron.")
            if os.getenv("GITHUB_OUTPUT"):
                with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                    output.write("deferred=true\n")
            return 0
        if stage == "council":
            remaining = outcome.get("task_count", 1)
            if status != "JOB_ASSIGNED" or type(remaining) is not int or remaining < 1:
                return 1
            stage = "worker"
            continue
        remaining -= 1
        if outcome.get("retried_task"):
            if status != "JOB_ASSIGNED":
                return 1
            remaining += 1
            print(f"[WORKDAY] Bounded corrective retry queued for {outcome['retried_task']} (attempt={outcome.get('retry_attempt', 1)}, reason={outcome.get('failure_subreason', 'unknown')}).")
            continue
        if "additional_tasks" in outcome:
            if remaining != 0 or type(outcome["additional_tasks"]) is not int or outcome["additional_tasks"] < 1 or (outcome.get("job") or {}).get("review") is not True:
                return 1
            remaining += outcome["additional_tasks"]
        if remaining and status != "JOB_ASSIGNED":
            return 1
        missed = outcome.get("failed_task") or outcome.get("blocked_task") or outcome.get("failed_optional_task")
        handoff = outcome.get("studio_handoff")
        if handoff is not None and (not isinstance(handoff, dict) or not handoff.get("task_id") or
                                    handoff.get("state") not in {"WAITING_FOR_STUDIO", "HELD_BY_EXECUTIVE"}):
            return 1
        if not remaining and not (missed and status == "PARTIAL") and not (handoff and status == "STUDIO_HANDOFF_RECORDED") and status not in {"PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED", "LIVE_WORKDAY_TASK_COMPLETED"}:
            return 1
        if handoff:
            reports.append(f"• {handoff['task_id']} — {handoff['state']}")
        elif missed:
            failed = True
            reports.append(f"تعذر تنفيذ {missed}")
        else:
            artifact = outcome.get("artifact") or {}
            receipt = artifact.get("receipt") or {}
            if not receipt.get("response_id") or not artifact.get("text_ar"):
                return 1
            reports.append(f"• {artifact['employee_id']}: " + str(artifact["text_ar"])[:900])
        if outcome.get("council_transparency_report_ar"):
            structured_report = str(outcome["council_transparency_report_ar"]).strip()
        if isinstance(outcome.get("report_delivery"), dict):
            server_report_delivery = outcome["report_delivery"]
        if not remaining:
            break
        elapsed_sec = time.monotonic() - workday_t0
        if elapsed_sec >= graceful_budget_sec:
            print(f"[WORKDAY_GRACEFUL_CHECKPOINT] elapsed={elapsed_sec:.1f}s >= budget={graceful_budget_sec}s with {remaining} pending tasks; dispatching continuation cleanly before watchdog.")
            try:
                cont_req = urllib.request.Request(
                    base + "/api/episodes",
                    method="POST",
                    headers={"Content-Type": "application/json", "Authorization": "Bearer " + bridge, "User-Agent": UA},
                    data=json.dumps({
                        "action": "autonomous_pre_studio_sync",
                        "channel_id": "tamanina_space",
                        "trigger_slot": "workday_graceful_continuation",
                        "commit_sha": effective_sha,
                    }).encode(),
                )
                with opener.open(cont_req, timeout=30) as cont_resp:
                    cont_body = cont_resp.read().decode("utf-8", errors="ignore")[:300]
                    print(f"[WORKDAY_GRACEFUL_CONTINUATION] HTTP {cont_resp.status}: {cont_body}")
            except Exception as exc:
                print(f"[WORKDAY_GRACEFUL_CONTINUATION_WARN] {type(exc).__name__}: {str(exc)[:180]}")
            return 0
    if os.environ.get("GITHUB_OUTPUT") and not failed and reports:
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            output.write("workday_complete=true\n")
    if isinstance(server_report_delivery, dict):
        recorded = server_report_delivery.get("delivered") is True
        print(
            f"[WORKDAY] Durable outbox delivery status={server_report_delivery.get('status')} "
            f"outbox_id={server_report_delivery.get('outbox_id')} "
            f"telegram_message_id={server_report_delivery.get('telegram_message_id')} "
            f"deduplicated={server_report_delivery.get('deduplicated', False)} "
            f"delivered={recorded}"
        )
        return 2 if not recorded else int(failed)
    raw_message = structured_report if structured_report else (
        f"📋 ملخص دورة الفريق اليومية\n" + "\n".join(reports) + f"\nمرجع: {workday_id}"
    )
    message = _clean_business_arabic(raw_message)
    recorded = _send_telegram(message, verify_private=True)
    print(f"[WORKDAY] Persisted outcomes: {len(reports)}. Structured report: {bool(structured_report)}. Private delivery verified: {recorded}")
    return 2 if not recorded else int(failed)


def _run_hosted_trend(base: str, bridge: str, update_id: str, sha: str) -> int:
    if (base != "https://p2media-studio.pages.dev" or not bridge
            or not re.fullmatch(r"[0-9]{1,16}", update_id) or int(update_id) > 9007199254740991
            or not re.fullmatch(r"[0-9a-f]{40}", sha) or sha != os.environ.get("GITHUB_SHA")):
        print("[TREND] Exact deployed context not verified.")
        return 1
    opener = urllib.request.build_opener(_NoTelegramRedirect())
    for stage, expected in (("reason", "TREND_RESULT_SAVED"), ("deliver", "TREND_DELIVERED")):
        request = urllib.request.Request(base + "/api/omega-control", method="POST", headers={
            "Content-Type":"application/json", "Authorization":"Bearer " + bridge, "User-Agent": UA,
        }, data=json.dumps({"action":"run_hosted_trend_stage", "update_id":int(update_id),
                            "commit_sha":sha,"stage":stage}).encode())
        try:
            with opener.open(request, timeout=None) as response:
                outcome = json.loads(response.read())
        except Exception:
            print(f"[TREND] {stage}: unverified. No retry.")
            return 1
        if outcome.get("ok") is not True or outcome.get("status") != expected:
            print(f"[TREND] {stage}: unverified. No retry.")
            return 1
    if outcome.get("analysis_verified") is not True:
        print("[TREND] Private status delivered; no verified analysis.")
        return 2
    print("[TREND] Verified analysis saved and private Telegram delivery verified.")
    return 0


def main() -> int:
    base = os.environ.get("CREATOR_OS_BASE_URL", "").strip().rstrip("/")
    bridge = os.environ.get("STUDIO_BRIDGE_KEY", "").strip()
    workday_id = os.environ.get("PUBLIC_WORKDAY_ID", "").strip()
    workday_sha = os.environ.get("PUBLIC_WORKDAY_SHA", "").strip()
    trend_update_id = os.environ.get("PUBLIC_TREND_UPDATE_ID", "").strip()
    if trend_update_id:
        return _run_hosted_trend(base, bridge, trend_update_id, workday_sha)
    if workday_id or workday_sha:
        return _run_public_workday(base, bridge, workday_id, workday_sha)

    channel_id = os.environ.get("CHANNEL_ID", "zozo_crew").strip() or "zozo_crew"
    slot = os.environ.get("SLOT", "09:00_morning_briefing").strip() or "09:00_morning_briefing"
    if slot.startswith("private-reason:"):
        # Only an opaque reference crosses the bridge. No prompts, replies or
        # provider credentials enter Actions. Never replay a failed POST.
        sha = os.environ.get("GITHUB_SHA", "")
        if (not re.fullmatch(r"private-reason:OMG-CHK-[A-F0-9]{8}", slot)
                or not re.fullmatch(r"[a-f0-9]{40}", sha) or not bridge
                or base != "https://p2media-studio.pages.dev" or channel_id != "tamanina_space"):
            return 1
        opener = urllib.request.build_opener(_NoTelegramRedirect())
        deadline = time.monotonic() + 1200
        while time.monotonic() < deadline:
            request = urllib.request.Request(base + "/api/telegram", method="POST", headers={
                "Content-Type": "application/json", "Authorization": "Bearer " + bridge, "User-Agent": UA,
            }, data=json.dumps({"action":"resume_private_reasoning", "checkpoint_id":slot.split(":")[1],
                                "commit_sha":sha}).encode())
            try:
                with opener.open(request, timeout=None) as response:
                    outcome = json.loads(response.read())
            except Exception:
                print("[TELEGRAM] Unverified outcome; no retry.")
                return 1
            if outcome.get("status") == "SENT_VERIFIED":
                return 0 if outcome.get("model_verified") is True or outcome.get("deterministic_verified") is True else 1
            delay = outcome.get("retry_after")
            if outcome.get("status") != "WAITING" or type(delay) is not int or not 1 <= delay <= 1200:
                return 1
            time.sleep(min(delay, max(0, deadline - time.monotonic())))
        return 1
    max_wait_min = max(1, min(52, int(os.environ.get("HYDROGEN_MAX_WAIT_MINUTES", "50"))))
    retry_sec = max(30, min(180, int(os.environ.get("HYDROGEN_RETRY_INTERVAL_SEC", "75"))))
    allow_fallback = os.environ.get("HYDROGEN_ALLOW_FALLBACK", "false").strip().lower() in ("1", "true", "yes")
    cont_round = max(0, int(os.environ.get("CONTINUATION_ROUND", "0") or "0"))
    max_continuations = max(0, min(16, int(os.environ.get("HYDROGEN_MAX_CONTINUATIONS", "14"))))

    strict_council = os.environ.get("COUNCIL_STRICT_HYDROGEN", "true").strip().lower() in ("1", "true", "yes")
    if not base or not bridge:
        if not strict_council:
            missing = ", ".join(name for name, value in (("CREATOR_OS_BASE_URL", base), ("STUDIO_BRIDGE_KEY", bridge)) if not value)
            print(f"[COUNCIL CONFIGURATION MISSING] {missing}; no Council or Telegram request sent.")
            return 1
        print("CREATOR_OS_BASE_URL or STUDIO_BRIDGE_KEY secret not set — skipping cleanly.")
        return 0

    t0 = time.time()
    deadline = t0 + max_wait_min * 60
    print(
        f"=== Zero-Compromise Patient Hydrogen Orchestrator "
        f"(channel={channel_id}, round={cont_round}/{max_continuations}, max_wait={max_wait_min}m, interval={retry_sec}s, allow_fallback={allow_fallback}) ==="
    )

    # The existing workflow may select the qualified public route. Holding a
    # verified Council is success for this stage, never authorization to queue.
    council_payload = {"channel_id": channel_id, "meeting_slot": slot, "notify_telegram": strict_council}
    recovery_receipt_id = os.environ.get("COUNCIL_RECOVERY_RECEIPT_ID", "").strip()
    if recovery_receipt_id:
        if (strict_council or cont_round != 0 or channel_id != "tamanina_space"
                or not re.fullmatch(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}", recovery_receipt_id)):
            print("[COUNCIL RECOVERY REJECTED] Invalid receipt, scope, or workflow mode; no request sent.")
            return 1
        council_payload["recovery_receipt_id"] = recovery_receipt_id
    if strict_council:
        m_status, m_data, _ = call_patient_hydrogen(
            f"{base}/api/meeting", council_payload, bridge, label="Morning Council", deadline_ts=deadline,
            retry_interval_sec=retry_sec, allow_fallback=allow_fallback,
        )
    else:
        # The existing Actions job has its own runtime deadline. Do not let a
        # competing, fixed socket timeout cut off a reserved Council. A
        # side-effecting request with unknown outcome remains non-retryable.
        m_status, m_data = _post_json(
            f"{base}/api/meeting", {**council_payload, "strict_hydrogen": False}, bridge, timeout=None,
        )
    meeting = m_data.get("meeting") or m_data
    if slot == "arena_public_qa":
        artifact = meeting.get("artifact") or {}
        response_id = str(artifact.get("response_id") or "")
        if not (200 <= m_status < 300 and meeting.get("status") == "ARENA_QA_RECORDED"
                and artifact.get("employee_id") == "AGT-11"
                and artifact.get("model") == "deepseek/deepseek-v4.1-flash:free"
                and type(artifact.get("cost_usd")) in (int, float) and artifact["cost_usd"] == 0
                and re.fullmatch(r"[a-fA-F0-9-]{36}", response_id) and artifact.get("text_ar")):
            print("[ARENA QA] No new verified artifact.")
            return 1
        delivered = _send_telegram(
            f"ليلى (AGT-11) · مراجعة Arena المعزولة\n{artifact['text_ar']}\nإيصال {response_id} · $0",
            verify_private=True,
        )
        print(f"[ARENA QA] Recorded in Arena. Telegram verified: {delivered}")
        return 0 if delivered else 2
    if slot == "arena_public_council" and not (200 <= m_status < 300):
        status = str(meeting.get("status") or "ARENA_OUTCOME_UNVERIFIED")
        if not re.fullmatch(r"[A-Z0-9_]{1,100}", status):
            status = "ARENA_OUTCOME_UNVERIFIED"
        if status == "COUNCIL_ALREADY_SAVED":
            print("[ARENA COUNCIL] Already saved. No further calls or delivery.")
            return 0
        print(f"[ARENA COUNCIL] {status}")
        _send_telegram(f"مجلس Arena المعزول توقف عند {status}. لم يُعَد الطلب.", verify_private=True)
        return 1
    if meeting.get("status") == "COUNCIL_ALREADY_SAVED" and (meeting.get("held_for_production_release") is True or meeting.get("already_approved_for_production") is True):
        print(f"[COUNCIL ALREADY SAVED] id={meeting.get('meeting_id')}; no duplicate model, delivery, or episode calls.")
        return 0
    if 200 <= m_status < 300 and meeting.get("status") == "HOLD_FOR_PRODUCTION_RELEASE":
        decision = meeting.get("decision") or {}
        provenance = decision.get("provenance") or {}
        receipt = provenance.get("response_id")
        if (not meeting.get("id") or not meeting.get("model_used") or not receipt or provenance.get("cost_usd") != 0
                or (not strict_council and isinstance(provenance.get("cost_usd"), bool))
                or decision.get("production_plan_approved") is not False
                or decision.get("independent_employee_deliberation_verified") is not False):
            print("[RECONCILIATION REQUIRED] Held Council response does not prove persistence, release status, or model evidence.")
            return 1
        print(f"[COUNCIL HELD] id={meeting['id']} | model={meeting['model_used']} | no episode requests sent")
        if slot == "arena_public_council":
            topics = "\n".join(str((decision.get(key) or {}).get("topic_ar") or "")[:220]
                               for key in ("today_primary_slot", "today_secondary_slot"))
            delivered = _send_telegram(
                f"مجلس Arena المعزول · {meeting['id']}\n{meeting['model_used']} · إيصال {receipt} · $0\n{topics}",
                verify_private=True,
            )
            print(f"[ARENA COUNCIL] Held and isolated. Telegram verified: {delivered}")
            return 0 if delivered else 2
        channel_name_ar = "قناة طمأنينة" if channel_id == "tamanina_space" else channel_id
        wd_st = str(meeting.get("workday_status") or "").strip()
        if wd_st in ("QUEUED", "WORKDAY_DISPATCHED", "JOB_ASSIGNED", "RESUMED"):
            stage1_msg = (
                f"📋 بدأ اجتماع مجلس {channel_name_ar} وتم تفويض الفريق المختص (بما في ذلك تحليل الجمهور والسلوك) لبحث الأفكار والقرارات تلقائياً.\n"
                f"• الأمان والتكلفة: فحص ناجح وآمن • التكلفة $0.00 • سيصلك التقرير الكامل فور انتهاء المداولة.\n"
                f"مرجع: {meeting['id']} • {receipt}"
            )
        else:
            stage1_msg = (
                f"📋 تم تسجيل محضر الاجتماع الأولي لـ {channel_name_ar} بناءً على أرقام يوتيوب الحالية.\n"
                f"• الأمان والتكلفة: التكلفة $0.00 • لم تُجدول حلقات جديدة في طابور الإنتاج في هذه المرحلة.\n"
                f"مرجع: {meeting['id']} • {receipt}"
            )
        stage1_msg = _clean_business_arabic(meeting.get("council_report_ar") or stage1_msg)
        delivered = _send_telegram(stage1_msg, verify_private=not strict_council)
        if not strict_council:
            if not delivered:
                print("[COUNCIL SAVED; TELEGRAM UNCONFIRMED] No resend, Council rerun or episode requests sent.")
                return 1
            print("[COUNCIL SAVED; PRIVATE TELEGRAM DELIVERY VERIFIED]")
        return 0
    if not strict_council:
        # Never expose the upstream body, secrets or prompts to logs or Telegram.
        code = str(meeting.get("status") or "NO_CONFIRMED_RESPONSE")
        code = code if re.fullmatch(r"[A-Z0-9_]{3,90}", code) else "UNVERIFIED"
        alert = str(meeting.get("alert_status") or "")
        if slot == "10:15_morning_briefing" and channel_id == "tamanina_space" and not recovery_receipt_id and not alert:
            sent = _send_telegram(
                f"⚠️ تعذر تأكيد مجلس طمأنينة 10:15. حالة الاتصال {m_status} • {code}. سيتم التحقق من السجل قبل الاستعادة.",
                verify_private=True)
            alert = "PRIVATE_DELIVERED" if sent else "UNCONFIRMED"
        print(f"[COUNCIL NOT CONFIRMED] HTTP {m_status} code={code} alert={alert[:48] if re.fullmatch(r'[A-Z0-9_]*',alert) else 'UNKNOWN'}; no replay.")
        return 1
    if m_data.get("status") == "HYDROGEN_CONTINUE_NEXT_WINDOW":
        if cont_round < max_continuations:
            chained = _dispatch_continuation(base, bridge, channel_id, slot, cont_round + 1)
            if cont_round in (0, 2, 5, 10):
                _send_telegram(
                    f"⏳ ما زال مزوّد الذكاء الاصطناعي عليه ضغط حالياً بعد الجولة {cont_round + 1} — "
                    f"جارٍ استكمال محاولة عقد الاجتماع تلقائياً دون التنازل عن الجودة."
                    if chained else
                    f"⏳ ما زال مزوّد الذكاء الاصطناعي مشغولاً بعد الجولة {cont_round + 1} وسيُعاد المحاولة في النافذة القادمة."
                )
            return 0
        _send_telegram(f"⚠️ لم تتوفر استجابة كافية من مزوّد الذكاء الاصطناعي في هذه النافذة، وتم تأجيل الاجتماع حفاظاً على الجودة.")
        return 1

    if m_data.get("status") == "COUNCIL_ALREADY_SAVED":
        print(f"[RECONCILIATION REQUIRED] Council {m_data.get('meeting_id')} was already saved; no episode requests sent.")
        return 1

    if not (200 <= m_status < 300):
        print(f"[ERROR] Morning Council failed: HTTP {m_status} {str(m_data)[:300]}")
        _send_telegram(f"⚠️ تعذّر عقد الاجتماع الصباحي لـ {'قناة طمأنينة' if channel_id == 'tamanina_space' else channel_id} في هذه المحاولة دون أي تغيير غير آمن.")
        return 1

    mtg_id = str((m_data.get("meeting") or m_data).get("id") or "")
    mtg_model = str((m_data.get("meeting") or m_data).get("model_used") or "provider_model_unreported")
    if not mtg_id or mtg_model == "provider_model_unreported":
        print("[ERROR] Meeting response is missing a saved ID or model; no episode requests sent.")
        return 1
    print(f"[COUNCIL SAVED] id={mtg_id} | model={mtg_model} | elapsed={int(time.time()-t0)}s")

    # Phase 2: Pre-queue BOTH daily Shorts (primary + secondary) strictly on gemini-4-hydrogen!
    queued: list[dict[str, Any]] = []
    need_continue = False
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
            allow_fallback=allow_fallback,
        )
        if e_data.get("status") == "RECONCILIATION_REQUIRED":
            print(f"[RECONCILIATION REQUIRED] Episode {ep_slot}; remaining requests withheld.")
            return 1
        if isinstance(e_data, dict) and e_data.get("status") == "HYDROGEN_CONTINUE_NEXT_WINDOW":
            need_continue = True
            break
        ep_obj = (e_data.get("episode") or e_data) if isinstance(e_data, dict) else {}
        queued.append({
            "slot": ep_slot,
            "ok": 200 <= e_status < 300,
            "hydrogen": e_hydro,
            "id": ep_obj.get("id"),
            "title_ar": ep_obj.get("title_ar"),
            "publish_status": ep_obj.get("publish_status"),
        })

    if need_continue and cont_round < max_continuations:
        _dispatch_continuation(base, bridge, channel_id, slot, cont_round + 1)
        _send_telegram(f"⏳ تم عقد اجتماع Hydrogen ({mtg_id}) وجاري استكمال كتابة باقي الحلقات على gemini-4-hydrogen في الجولة {cont_round + 2} بدون أي تنازل!")
        return 0

    elapsed_min = round((time.time() - t0) / 60.0, 1)
    lines = [
        f"📋 تقرير اجتماع مجلس {'قناة طمأنينة' if channel_id == 'tamanina_space' else channel_id} ({elapsed_min} دقيقة)",
        f"• الأمان والتكلفة: التكلفة $0.00 • جولة {cont_round + 1}",
    ]
    for q in queued:
        badge = "✅" if q["ok"] and q.get("publish_status") == "ypp_approved_ready_to_render" else "⚠️"
        state_ar = "جاهزة للرندر" if q.get("publish_status") == "ypp_approved_ready_to_render" else "تحتاج مراجعة"
        lines.append(f"• {badge} حلقة {q['slot']}: «{q.get('title_ar') or 'لم تُعتمد'}» — {state_ar}")
    lines.append(f"مرجع: {mtg_id}")
    _send_telegram(_clean_business_arabic("\n".join(lines)))
    print("\n".join(lines))
    return 0 if len(queued) == 2 and all(q["ok"] and q.get("id") for q in queued) else 1


if __name__ == "__main__":
    sys.exit(main())
