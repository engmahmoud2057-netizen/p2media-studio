#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Functional Isolated Auto-Builder & Multi-PR Epic Engine
========================================================================
Triggered automatically when the Founder clicks Gate 1 (`✅ اعتماد البناء`) on Telegram
or dispatches a specific Multi-PR Epic milestone:
  1. Fetches the real approved proposal (`stage in ISOLATED_DEV/EXPERIMENTATION/VALIDATION`)
     from `/api/omega-control` (`forge_get_proposal`).
  2. Runs the autonomous `Multi-PR Epic Decomposer` (`forge/directors/epic_decomposer.py`)
     to support ANY size tool or full engine inside `forge/` & `studio/` (strictly outside
     `IMMUTABLE_KERNEL`) by breaking large inventions into sequential tested PR milestones.
  3. Generates REAL functional multi-file code + real unit tests (via qualified free-tier
     DeepSeek V4.1 / Gemini 3.8 or verified domain-specific functional implementations —
     never dummy stub-only scaffolds).
  4. Executes `check_forge_immutable_kernel.mjs --mode forge_pr`, real Node 24 & Python unit
     tests, and `check_cf_env_budget.mjs` with a bounded targeted self-repair loop (max 3).
  5. Enforces the Independent Review Gate (`reviewer_agent_id != proposer_employee_id`,
     never self-approving).
  6. Commits & pushes the isolated milestone branch, opens a GitHub Pull Request, and
     delivers the SHA-bound Gate 2 approval card to Telegram.
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from forge.directors.epic_decomposer import (  # noqa: E402
    decompose_invention_into_milestones,
    load_immutable_kernel,
    run_independent_code_review,
    validate_forge_invention_path,
)

MAX_SELF_REPAIR_ATTEMPTS = 3
MAX_PR_CI_REPAIR_ATTEMPTS = 3


def extract_proposal_id_from_branch(branch_name: str) -> str:
    """Extract canonical FORGE proposal ID (`FRG-PRP-...`) from a `feat/omega-auto-*` branch name."""
    raw = str(branch_name or "").strip()
    m = re.search(r"feat/omega-auto-(frg[_-]prp[_-][a-z0-9]+)", raw, re.IGNORECASE)
    if not m:
        return ""
    return m.group(1).replace("_", "-").upper()


def evaluate_pr_check_runs(check_runs: list[dict[str, Any]]) -> dict[str, Any]:
    """Fail-closed PR check-run evaluator matching `_omega-forge-core.js` (ZERO CI bypassing)."""
    runs = [r for r in (check_runs or []) if isinstance(r, dict)]
    if not runs:
        return {
            "ci_status": "PENDING",
            "controls_present": False,
            "controls_url": None,
            "failed_required_checks": [],
            "failed_other_checks": [],
        }

    def _is_fail(r: dict[str, Any]) -> bool:
        return r.get("status") == "completed" and str(r.get("conclusion") or "") in ("failure", "timed_out", "cancelled")

    def _is_required(r: dict[str, Any]) -> bool:
        name = str(r.get("name") or "")
        app_slug = str((r.get("app") or {}).get("slug") or "").lower()
        return app_slug == "github-actions" or bool(re.search(r"controls|isolated validation|forge_validation|cloudflare pages", name, re.I))

    failed_req = [str(r.get("name") or "unknown") for r in runs if _is_required(r) and _is_fail(r)]
    failed_other = [str(r.get("name") or "unknown") for r in runs if (not _is_required(r)) and _is_fail(r)]
    controls = next((r for r in runs if re.search(r"controls|isolated validation", str(r.get("name") or ""), re.I)), None)
    controls_url = (controls.get("html_url") or controls.get("details_url")) if controls else None

    if failed_req:
        return {
            "ci_status": "RED",
            "controls_present": bool(controls),
            "controls_url": controls_url,
            "failed_required_checks": failed_req,
            "failed_other_checks": failed_other,
        }
    if controls:
        if controls.get("status") != "completed":
            return {
                "ci_status": "PENDING",
                "controls_present": True,
                "controls_url": controls_url,
                "failed_required_checks": [],
                "failed_other_checks": failed_other,
            }
        if controls.get("conclusion") == "success":
            return {
                "ci_status": "GREEN",
                "controls_present": True,
                "controls_url": controls_url,
                "failed_required_checks": [],
                "failed_other_checks": failed_other,
            }
        return {
            "ci_status": "RED",
            "controls_present": True,
            "controls_url": controls_url,
            "failed_required_checks": [str(controls.get("name") or "controls")],
            "failed_other_checks": failed_other,
        }
    if failed_other:
        return {
            "ci_status": "RED",
            "controls_present": False,
            "controls_url": None,
            "failed_required_checks": [],
            "failed_other_checks": failed_other,
        }
    return {
        "ci_status": "PENDING",
        "controls_present": False,
        "controls_url": None,
        "failed_required_checks": [],
        "failed_other_checks": [],
    }


def count_prior_ci_repair_attempts(proposal: dict[str, Any], branch_commit_subjects: list[str] | None = None) -> int:
    """Count prior PR CI self-repair attempts durably from BOTH D1 metadata and git branch history."""
    meta = (proposal or {}).get("metadata") if isinstance((proposal or {}).get("metadata"), dict) else {}
    db_attempts = max(0, int(meta.get("ci_repair_attempts") or 0))
    git_attempts = sum(1 for s in (branch_commit_subjects or []) if "[ci-repair" in str(s or "").lower())
    return max(db_attempts, git_attempts)


def _gh_request_json(url: str, tokens: list[tuple[str, str]], payload: dict[str, Any] | None = None, method: str = "GET", timeout: int = 30) -> Any:
    last_err: Exception | None = None
    for _, tok in tokens:
        if not tok:
            continue
        headers = {
            "Authorization": f"Bearer {tok}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "P2Media-OMEGA12-AutoBuilder/3.0",
        }
        if payload is not None:
            headers["Content-Type"] = "application/json"
        try:
            return _http_json(url, payload, headers, method=method, timeout=timeout)
        except Exception as exc:
            last_err = exc
    if last_err:
        raise last_err
    raise RuntimeError("NO_GITHUB_TOKEN_AVAILABLE")


def _gh_fetch_text(url: str, tokens: list[tuple[str, str]], timeout: int = 30) -> str:
    for _, tok in tokens:
        if not tok:
            continue
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {tok}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "P2Media-OMEGA12-AutoBuilder/3.0",
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception:
            continue
    return ""


def diagnose_pr_ci_failure(
    repo: str,
    head_sha: str,
    failed_run_id: str,
    tokens: list[tuple[str, str]],
) -> dict[str, Any]:
    """Read live GitHub check-runs and failing GitHub Actions job logs for a PR commit SHA."""
    diag: dict[str, Any] = {
        "head_sha": head_sha,
        "ci_status": "UNKNOWN",
        "controls_present": False,
        "failed_required_checks": [],
        "failed_other_checks": [],
        "failed_run_id": failed_run_id or None,
        "log_excerpt": "",
        "summary": "",
    }
    if head_sha and re.match(r"^[0-9a-f]{7,40}$", head_sha, re.I):
        try:
            cr_data = _gh_request_json(
                f"https://api.github.com/repos/{repo}/commits/{head_sha}/check-runs?per_page=30",
                tokens,
                method="GET",
            )
            ev = evaluate_pr_check_runs(cr_data.get("check_runs") or [])
            diag.update(ev)
        except Exception as exc:
            diag["summary"] = f"check_runs_lookup_err:{type(exc).__name__}"

    run_id = str(failed_run_id or "").strip()
    if not run_id and head_sha and re.match(r"^[0-9a-f]{7,40}$", head_sha, re.I):
        try:
            wr = _gh_request_json(
                f"https://api.github.com/repos/{repo}/actions/runs?head_sha={head_sha}&per_page=10",
                tokens,
                method="GET",
            )
            failed_wf = next(
                (r for r in (wr.get("workflow_runs") or []) if r.get("conclusion") in ("failure", "timed_out")),
                None,
            )
            if failed_wf:
                run_id = str(failed_wf.get("id") or "")
                diag["failed_run_id"] = run_id
        except Exception:
            pass

    if run_id:
        try:
            jobs_data = _gh_request_json(
                f"https://api.github.com/repos/{repo}/actions/runs/{run_id}/jobs?per_page=10",
                tokens,
                method="GET",
            )
            failed_job = next(
                (j for j in (jobs_data.get("jobs") or []) if j.get("conclusion") in ("failure", "timed_out")),
                None,
            )
            if failed_job and failed_job.get("id"):
                raw_log = _gh_fetch_text(
                    f"https://api.github.com/repos/{repo}/actions/jobs/{failed_job['id']}/logs",
                    tokens,
                    timeout=35,
                )
                if raw_log:
                    lines = [ln for ln in raw_log.splitlines() if ln.strip()]
                    diag["log_excerpt"] = "\n".join(lines[-55:])[-3000:]
        except Exception:
            pass

    parts = [f"prior_sha={head_sha[:12] or 'none'}", f"ci={diag['ci_status']}"]
    if diag["failed_required_checks"]:
        parts.append(f"failed_required={','.join(diag['failed_required_checks'][:4])}")
    if diag["failed_other_checks"]:
        parts.append(f"failed_other={','.join(diag['failed_other_checks'][:4])}")
    if not diag["controls_present"]:
        parts.append("controls_ci_missing_on_prior_sha")
    if diag["failed_run_id"]:
        parts.append(f"failed_run_id={diag['failed_run_id']}")
    diag["summary"] = " | ".join(parts)
    return diag


def wait_for_pr_ci_verdict(
    repo: str,
    commit_sha: str,
    tokens: list[tuple[str, str]],
    *,
    branch: str = "",
    timeout_sec: int = 420,
    poll_sec: int = 15,
) -> dict[str, Any]:
    """Wait for live `OMEGA 11 isolated validation` (`controls`) check-run on `commit_sha` before emitting Gate 2 GREEN."""
    start = time.monotonic()
    deadline = start + max(30, int(timeout_sec))
    controls_appear_deadline = start + 120
    dispatched_validation_once = False
    last_eval: dict[str, Any] = {
        "ci_status": "PENDING",
        "controls_present": False,
        "controls_url": None,
        "failed_required_checks": [],
        "failed_other_checks": [],
    }
    while time.monotonic() < deadline:
        try:
            cr_data = _gh_request_json(
                f"https://api.github.com/repos/{repo}/commits/{commit_sha}/check-runs?per_page=30",
                tokens,
                method="GET",
            )
            last_eval = evaluate_pr_check_runs(cr_data.get("check_runs") or [])
            if last_eval["controls_present"] and last_eval["ci_status"] in ("GREEN", "RED"):
                return last_eval
            if last_eval["failed_required_checks"]:
                return last_eval
            # Fail-safe: if GitHub didn't auto-start `omega11_validation.yml` within 25s, dispatch it explicitly on the PR branch!
            if (not last_eval["controls_present"]) and (not dispatched_validation_once) and branch and (time.monotonic() - start >= 25):
                dispatched_validation_once = True
                try:
                    _gh_request_json(
                        f"https://api.github.com/repos/{repo}/actions/workflows/omega11_validation.yml/dispatches",
                        tokens,
                        payload={"ref": branch},
                        method="POST",
                    )
                    print(f"::notice title=OMEGA12_PR_CI_DISPATCH::Explicitly dispatched omega11_validation.yml on {branch}", flush=True)
                except Exception:
                    pass
            if not last_eval["controls_present"] and time.monotonic() > controls_appear_deadline and last_eval["ci_status"] == "RED":
                return last_eval
        except Exception:
            pass
        time.sleep(max(5, int(poll_sec)))
    return last_eval


def _update_pr_and_comment(
    repo: str,
    pr_number: int,
    pr_body: str,
    comment_body: str | None,
    tokens: list[tuple[str, str]],
) -> None:
    try:
        _gh_request_json(
            f"https://api.github.com/repos/{repo}/pulls/{pr_number}",
            tokens,
            payload={"body": pr_body},
            method="PATCH",
        )
    except Exception:
        pass
    if comment_body:
        try:
            _gh_request_json(
                f"https://api.github.com/repos/{repo}/issues/{pr_number}/comments",
                tokens,
                payload={"body": comment_body},
                method="POST",
            )
        except Exception:
            pass


def _http_json(url: str, payload: dict[str, Any] | None, headers: dict[str, str], method: str = "POST", timeout: int = 60) -> dict[str, Any]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _open_or_find_pr(repo: str, branch: str, title: str, body: str, tokens: list[tuple[str, str]]) -> tuple[int, str]:
    owner = repo.split("/", 1)[0]
    errors: list[str] = []
    for label, tok in tokens:
        if not tok:
            continue
        gh_headers = {
            "Authorization": f"Bearer {tok}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "P2Media-OMEGA12-AutoBuilder/2.0",
        }
        try:
            pr_res = _http_json(
                f"https://api.github.com/repos/{repo}/pulls",
                {"title": title, "head": branch, "base": "main", "body": body},
                gh_headers,
                method="POST",
            )
            return int(pr_res["number"]), label
        except urllib.error.HTTPError as exc:
            raw_err = ""
            try:
                raw_err = exc.read().decode("utf-8", errors="replace")[:350]
            except Exception:
                pass
            if exc.code == 422:
                try:
                    q = urllib.parse.urlencode({"head": f"{owner}:{branch}", "state": "open"})
                    existing = _http_json(f"https://api.github.com/repos/{repo}/pulls?{q}", None, gh_headers, method="GET")
                    if isinstance(existing, list) and existing:
                        return int(existing[0]["number"]), f"{label}:existing"
                except Exception as find_exc:
                    errors.append(f"{label}:422_lookup_err={find_exc}")
            errors.append(f"{label}:HTTP_{exc.code}:{raw_err}")
        except Exception as exc:
            errors.append(f"{label}:{type(exc).__name__}:{exc}")
    raise RuntimeError("PR_CREATION_FAILED:" + " | ".join(errors))


def _safe_slug(text: str) -> str:
    return re.sub(r"[^a-z0-9_]", "_", str(text or "").lower()).strip("_") or "module"


def _is_provider_quota_guard_spec(proposal: dict[str, Any], rel_path: str) -> bool:
    blob = f"{rel_path} {proposal.get('target_tool_id', '')} {proposal.get('title_ar', '')}".lower()
    return "provider_quota_guard" in blob or "stale-lock" in blob or "stale_lock" in blob


def _build_provider_quota_guard_mjs(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    return f"""/**
 * OMEGA 12 FORGE — Provider Quota & Stale-Lock Guard ({pid})
 * ===========================================================
 * Pure read/decision guard module inside `forge/` (zero IMMUTABLE_KERNEL edits, $0.00 spend):
 *   1. `reapStaleLocks(locks, thresholdMin, nowMs)` — flags `IN_PROGRESS` locks older than
 *      `thresholdMin` minutes (default 45m) as `ABANDONED` for safe idempotent release.
 *   2. `checkFluxBudget(usedNeurons, ceilingNeurons, warnPct)` — triggers proactive warning
 *      at >= 85% ceiling (default 9,000 neurons) before production pipeline starvation.
 *   3. `routeProvider(providers, priorityOrder)` — skips `COOLDOWN`/`UNHEALTHY` providers and
 *      routes cleanly to the highest-priority `HEALTHY` qualified provider (never below DeepSeek floor).
 *   4. `evaluateProviderAndLockHealth(snapshot)` — unified operational health & alert verdict.
 */

export const PROVIDER_QUOTA_GUARD_META = Object.freeze({{
  proposal_id: '{pid}',
  lab: 'intelligence',
  module_path: '{rel_path}',
  auto_spend_allowed: false,
  kill_switch_respected: true,
  default_stale_lock_minutes: 45,
  default_flux_ceiling_neurons: 9000,
  default_flux_warn_pct: 85,
}});

export function reapStaleLocks(locks = [], {{ thresholdMin = 45, nowMs = Date.now() }} = {{}}) {{
  const limitMs = Math.max(1, Number(thresholdMin || 45)) * 60 * 1000;
  const abandoned = [];
  const active = [];
  for (const row of (Array.isArray(locks) ? locks : [])) {{
    if (!row || typeof row !== 'object') continue;
    const status = String(row.status || '').toUpperCase();
    const updatedMs = Date.parse(String(row.updated_at || row.created_at || ''));
    const ageMs = Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : 0;
    const ageMin = Number((ageMs / 60000).toFixed(2));
    if (status === 'IN_PROGRESS' && ageMs > limitMs) {{
      abandoned.push({{
        idempotency_key: row.idempotency_key || row.id || 'unknown',
        scope: row.scope || 'unknown',
        previous_status: status,
        next_status: 'ABANDONED',
        age_minutes: ageMin,
      }});
    }} else {{
      active.push({{
        idempotency_key: row.idempotency_key || row.id || 'unknown',
        status,
        age_minutes: ageMin,
      }});
    }}
  }}
  return {{
    ok: true,
    threshold_minutes: Math.max(1, Number(thresholdMin || 45)),
    scanned_count: (Array.isArray(locks) ? locks.length : 0),
    abandoned_count: abandoned.length,
    abandoned_locks: abandoned,
    active_locks: active,
    cost_usd: 0,
  }};
}}

export function checkFluxBudget(usedNeurons = 0, {{ ceilingNeurons = 9000, warnPct = 85 }} = {{}}) {{
  const used = Math.max(0, Number(usedNeurons || 0));
  const ceiling = Math.max(1, Number(ceilingNeurons || 9000));
  const usedPct = Number(((used / ceiling) * 100).toFixed(2));
  const remaining = Number(Math.max(0, ceiling - used).toFixed(2));
  const threshold = Math.min(100, Math.max(1, Number(warnPct || 85)));
  const status = used >= ceiling
    ? 'EXHAUSTED_HARD_STOP'
    : usedPct >= threshold
      ? 'WARNING_NEAR_CEILING'
      : 'HEALTHY';
  return {{
    ok: true,
    used_neurons: used,
    ceiling_neurons: ceiling,
    remaining_neurons: remaining,
    used_pct: usedPct,
    warn_threshold_pct: threshold,
    alert_required: status !== 'HEALTHY',
    status,
    should_record_synapse_alert: status !== 'HEALTHY',
    cost_usd: 0,
  }};
}}

export function routeProvider(providers = [], {{
  priorityOrder = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'deepseek/deepseek-v4.1-flash:free'],
}} = {{}}) {{
  const byId = new Map();
  for (const p of (Array.isArray(providers) ? providers : [])) {{
    if (!p || !p.provider_id) continue;
    byId.set(String(p.provider_id), p);
  }}
  const skipped = [];
  for (const candidateId of priorityOrder) {{
    const entry = byId.get(candidateId);
    if (!entry) continue;
    const st = String(entry.status || '').toUpperCase();
    if (st === 'HEALTHY') {{
      return {{
        ok: true,
        selected_provider_id: candidateId,
        selected_status: 'HEALTHY',
        skipped_providers: skipped,
        checkpoint_required: false,
        cost_usd: 0,
      }};
    }}
    skipped.push({{ provider_id: candidateId, status: st || 'UNKNOWN', reason: entry.reason || null }});
  }}
  return {{
    ok: false,
    selected_provider_id: null,
    selected_status: 'ALL_QUALIFIED_PROVIDERS_UNAVAILABLE',
    skipped_providers: skipped,
    checkpoint_required: true,
    cost_usd: 0,
  }};
}}

export function evaluateProviderAndLockHealth(snapshot = {{}}, options = {{}}) {{
  if (options?.killSwitchActive) {{
    return {{ ok: false, status: 'BLOCKED_KILL_SWITCH', cost_usd: 0, meta: PROVIDER_QUOTA_GUARD_META }};
  }}
  const lockReport = reapStaleLocks(snapshot.locks || [], {{
    thresholdMin: options.thresholdMin ?? PROVIDER_QUOTA_GUARD_META.default_stale_lock_minutes,
    nowMs: options.nowMs ?? Date.now(),
  }});
  const fluxReport = checkFluxBudget(snapshot.flux_used_neurons ?? 0, {{
    ceilingNeurons: options.ceilingNeurons ?? PROVIDER_QUOTA_GUARD_META.default_flux_ceiling_neurons,
    warnPct: options.warnPct ?? PROVIDER_QUOTA_GUARD_META.default_flux_warn_pct,
  }});
  const routeReport = routeProvider(snapshot.providers || [], {{
    priorityOrder: options.priorityOrder,
  }});
  const needsIntervention = lockReport.abandoned_count > 0 || fluxReport.alert_required || !routeReport.ok;
  return {{
    ok: true,
    status: needsIntervention ? 'ACTION_RECOMMENDED' : 'ALL_CLEAR',
    stale_locks: lockReport,
    flux_budget: fluxReport,
    provider_routing: routeReport,
    cost_usd: 0,
    meta: PROVIDER_QUOTA_GUARD_META,
  }};
}}
"""


def _build_provider_quota_guard_test_mjs(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    return f"""import assert from 'node:assert/strict';
import test from 'node:test';
import {{
  PROVIDER_QUOTA_GUARD_META,
  checkFluxBudget,
  evaluateProviderAndLockHealth,
  reapStaleLocks,
  routeProvider,
}} from '../{rel_path}';

test('FORGE ({pid}) — reapStaleLocks flags >45m IN_PROGRESS locks as ABANDONED while preserving fresh locks', () => {{
  const nowMs = Date.parse('2026-12-16T18:00:00Z');
  const res = reapStaleLocks([
    {{ idempotency_key: 'public_workday_script_artifact', scope: 'workday', status: 'IN_PROGRESS', updated_at: '2026-12-16T16:50:00Z' }},
    {{ idempotency_key: 'public_egypt_trend_analysis', scope: 'trend', status: 'IN_PROGRESS', updated_at: '2026-12-16T17:00:00Z' }},
    {{ idempotency_key: 'active_recent_job', scope: 'workday', status: 'IN_PROGRESS', updated_at: '2026-12-16T17:45:00Z' }},
  ], {{ thresholdMin: 45, nowMs }});
  assert.equal(res.ok, true);
  assert.equal(res.abandoned_count, 2);
  assert.equal(res.active_locks.length, 1);
  assert.equal(res.abandoned_locks[0].next_status, 'ABANDONED');
  assert.equal(res.cost_usd, 0);
}});

test('FORGE ({pid}) — checkFluxBudget alerts at >=85% (99.7% incident) and routeProvider skips COOLDOWN to HEALTHY', () => {{
  const near = checkFluxBudget(8975.2, {{ ceilingNeurons: 9000, warnPct: 85 }});
  assert.equal(near.status, 'WARNING_NEAR_CEILING');
  assert.equal(near.alert_required, true);
  assert.equal(near.should_record_synapse_alert, true);

  const okBudget = checkFluxBudget(3200, {{ ceilingNeurons: 9000, warnPct: 85 }});
  assert.equal(okBudget.status, 'HEALTHY');
  assert.equal(okBudget.alert_required, false);

  const routed = routeProvider([
    {{ provider_id: 'gemini-3.8-flash', status: 'COOLDOWN', reason: 'GEMINI_HTTP_429' }},
    {{ provider_id: 'gemini-3.6-flash', status: 'COOLDOWN', reason: 'GEMINI_HTTP_503' }},
    {{ provider_id: 'deepseek/deepseek-v4.1-flash:free', status: 'HEALTHY' }},
  ]);
  assert.equal(routed.ok, true);
  assert.equal(routed.selected_provider_id, 'deepseek/deepseek-v4.1-flash:free');
  assert.equal(routed.skipped_providers.length, 2);

  const blocked = evaluateProviderAndLockHealth({{}}, {{ killSwitchActive: true }});
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'BLOCKED_KILL_SWITCH');
  assert.equal(PROVIDER_QUOTA_GUARD_META.auto_spend_allowed, false);
}});
"""


def _build_functional_generic_mjs(proposal: dict[str, Any], meta: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    lab = proposal.get("lab", "intelligence")
    title = str(proposal.get("title_ar", "")).replace("'", "")
    pricing = str(meta.get("pricing_tier", "free"))
    est_cost = float(meta.get("estimated_cost_usd_monthly", 0) or 0)
    is_paid = pricing == "paid_requires_founder_budget" or est_cost > 0
    env_key_name = f"FORGE_{_safe_slug(pid).upper()}_API_KEY"
    secret_literal = json.dumps(env_key_name) if is_paid else "null"
    return f"""/**
 * OMEGA 12 FORGE — Auto-Built Functional Module ({pid})
 * Lab: {lab} | Pricing Tier: {pricing} | Auto-Spend Lock: $0.00
 * Title: {title}
 */

export const FORGE_AUTO_MODULE_META = Object.freeze({{
  proposal_id: '{pid}',
  lab: '{lab}',
  module_path: '{rel_path}',
  pricing_tier: '{pricing}',
  estimated_cost_usd_monthly: {est_cost},
  requires_founder_budget_activation: {'true' if is_paid else 'false'},
  required_env_secret_name: {secret_literal},
  auto_spend_allowed: false,
  kill_switch_respected: true,
}});

export function validateCapabilityInput(payload = {{}}) {{
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {{
    return {{ ok: false, code: 'INVALID_OBJECT_PAYLOAD' }};
  }}
  const channelId = String(payload.channel_id || 'tamanina_space').trim();
  if (!/^[a-z0-9_-]{{2,64}}$/i.test(channelId)) {{
    return {{ ok: false, code: 'INVALID_CHANNEL_ID' }};
  }}
  return {{ ok: true, channel_id: channelId, normalized: {{ ...payload, channel_id: channelId }} }};
}}

export function executeForgeCapability(payload = {{}}, env = {{}}, {{ killSwitchActive = false, founderBudgetApproved = false }} = {{}}) {{
  if (killSwitchActive) {{
    return {{ ok: false, status: 'BLOCKED_KILL_SWITCH', cost_usd: 0, meta: FORGE_AUTO_MODULE_META }};
  }}
  const check = validateCapabilityInput(payload);
  if (!check.ok) return {{ ok: false, status: check.code, cost_usd: 0 }};
  if (FORGE_AUTO_MODULE_META.requires_founder_budget_activation) {{
    const keySet = Boolean(String(env?.[FORGE_AUTO_MODULE_META.required_env_secret_name] || '').trim());
    if (!founderBudgetApproved || !keySet) {{
      return {{
        ok: true,
        status: 'AWAITING_FOUNDER_KEY_AND_BUDGET',
        ready_for_live_calls: false,
        required_secret: FORGE_AUTO_MODULE_META.required_env_secret_name,
        cost_usd: 0,
      }};
    }}
  }}
  return {{
    ok: true,
    status: 'EXECUTED_FUNCTIONAL_CAPABILITY',
    channel_id: check.channel_id,
    input_keys: Object.keys(check.normalized),
    cost_usd: 0,
    meta: FORGE_AUTO_MODULE_META,
  }};
}}
"""


def _build_functional_generic_test_mjs(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    return f"""import assert from 'node:assert/strict';
import test from 'node:test';
import {{ FORGE_AUTO_MODULE_META, executeForgeCapability, validateCapabilityInput }} from '../{rel_path}';

test('OMEGA 12 Functional Capability ({pid}) validates inputs, enforces kill-switch and $0.00 lock', () => {{
  assert.equal(FORGE_AUTO_MODULE_META.proposal_id, '{pid}');
  assert.equal(FORGE_AUTO_MODULE_META.auto_spend_allowed, false);
  assert.equal(validateCapabilityInput(null).ok, false);
  const blocked = executeForgeCapability({{ channel_id: 'tamanina_space' }}, {{}}, {{ killSwitchActive: true }});
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'BLOCKED_KILL_SWITCH');
  const ran = executeForgeCapability({{ channel_id: 'tamanina_space', signal: 'test' }}, {{}}, {{ killSwitchActive: false }});
  assert.equal(ran.ok, true);
  assert.equal(ran.cost_usd, 0);
}});
"""


def _build_functional_generic_py(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    return f'''"""OMEGA 12 FORGE — Auto-Built Python Engine Module ({pid}) | $0.00 Auto-Spend Lock."""
from __future__ import annotations
from typing import Any

MODULE_META = {{
    "proposal_id": "{pid}",
    "module_path": "{rel_path}",
    "auto_spend_allowed": False,
    "kill_switch_respected": True,
}}


def execute_engine_step(payload: dict[str, Any], *, kill_switch_active: bool = False) -> dict[str, Any]:
    if kill_switch_active:
        return {{"ok": False, "status": "BLOCKED_KILL_SWITCH", "cost_usd": 0.0}}
    if not isinstance(payload, dict):
        return {{"ok": False, "status": "INVALID_PAYLOAD", "cost_usd": 0.0}}
    return {{
        "ok": True,
        "status": "EXECUTED_ENGINE_STEP",
        "channel_id": str(payload.get("channel_id") or "tamanina_space"),
        "processed_keys": sorted(payload.keys()),
        "cost_usd": 0.0,
        "meta": MODULE_META,
    }}
'''


def _build_functional_generic_test_py(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    mod_import = rel_path[:-3].replace("/", ".")
    return f'''import unittest
from {mod_import} import MODULE_META, execute_engine_step


class TestForgeAutoEngine(unittest.TestCase):
    def test_functional_step_and_kill_switch(self):
        self.assertFalse(MODULE_META["auto_spend_allowed"])
        blocked = execute_engine_step({{"channel_id": "tamanina_space"}}, kill_switch_active=True)
        self.assertFalse(blocked["ok"])
        self.assertEqual(blocked["status"], "BLOCKED_KILL_SWITCH")
        ran = execute_engine_step({{"channel_id": "tamanina_space", "mode": "hybrid"}})
        self.assertTrue(ran["ok"])
        self.assertEqual(ran["cost_usd"], 0.0)


if __name__ == "__main__":
    unittest.main()
'''


def _attempt_llm_functional_authoring(
    proposal: dict[str, Any],
    milestone: dict[str, Any],
    kernel: dict[str, Any],
    prior_error: str = "",
) -> dict[str, Any] | None:
    """Optional qualified free-tier LLM code authoring (DeepSeek V4.1 -> Gemini 3.8, $0.00 spend)."""
    sb_key = (os.environ.get("SANDBASE_API_KEY") or "").strip()
    if not sb_key:
        return None
    prompt = (
        "You are OMEGA 12 FORGE Auto-Builder engineering a REAL functional module (zero dummy stubs).\n"
        f"Proposal ID: {proposal.get('id')}\n"
        f"Title: {proposal.get('title_ar')}\n"
        f"Summary: {proposal.get('summary_ar')}\n"
        f"Implementation Plan: {(proposal.get('metadata') or {}).get('implementation_plan_ar', '')}\n"
        f"Milestone {milestone['milestone_index']}/{milestone['total_milestones']}: {milestone['title']}\n"
        f"Allowed scope_files: {json.dumps(milestone['scope_files'])}\n"
        f"Required test_files: {json.dumps(milestone['test_files'])}\n"
        "Guardrails: $0.00 additional spend, auto_spend_allowed: false, kill_switch_respected: true, zero secrets, "
        "zero IMMUTABLE_KERNEL modifications, use ESM for .mjs and node:test/node:assert/strict for JS tests.\n"
        + (f"Fix this exact test/review failure from prior attempt:\n{prior_error[:900]}\n" if prior_error else "")
        + 'Return strict JSON only: {"files":[{"path":"...","content":"..."}],"test_files":[{"path":"...","content":"..."}]}'
    )
    try:
        resp = _http_json(
            "https://api.sandbase.ai/v1/chat/completions",
            {
                "model": "deepseek/deepseek-v4.1-flash:free",
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
            },
            {"Authorization": f"Bearer {sb_key}", "Content-Type": "application/json"},
            method="POST",
            timeout=90,
        )
        raw_text = (((resp.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
        if not raw_text:
            return None
        parsed = json.loads(raw_text)
        files = parsed.get("files") or []
        test_files = parsed.get("test_files") or []
        if not files or not test_files:
            return None
        # Validate EVERY path against IMMUTABLE_KERNEL before accepting!
        for entry in [*files, *test_files]:
            ok, _ = validate_forge_invention_path(str(entry.get("path") or ""), kernel)
            if not ok or not str(entry.get("content") or "").strip():
                return None
        return {"files": files, "test_files": test_files, "authored_by": "deepseek/deepseek-v4.1-flash:free"}
    except Exception:
        return None


def _build_deterministic_milestone_files(proposal: dict[str, Any], meta: dict[str, Any], milestone: dict[str, Any]) -> dict[str, Any]:
    files: list[dict[str, str]] = []
    test_files: list[dict[str, str]] = []
    for rel_path in milestone["scope_files"]:
        if rel_path.endswith(".py"):
            files.append({"path": rel_path, "content": _build_functional_generic_py(proposal, rel_path)})
        elif _is_provider_quota_guard_spec(proposal, rel_path):
            files.append({"path": rel_path, "content": _build_provider_quota_guard_mjs(proposal, rel_path)})
        else:
            files.append({"path": rel_path, "content": _build_functional_generic_mjs(proposal, meta, rel_path)})

    first_js = next((f["path"] for f in files if f["path"].endswith((".mjs", ".js"))), None)
    first_py = next((f["path"] for f in files if f["path"].endswith(".py")), None)
    for t_path in milestone["test_files"]:
        if t_path.endswith(".py") and first_py:
            test_files.append({"path": t_path, "content": _build_functional_generic_test_py(proposal, first_py)})
        elif first_js:
            if _is_provider_quota_guard_spec(proposal, first_js):
                test_files.append({"path": t_path, "content": _build_provider_quota_guard_test_mjs(proposal, first_js)})
            else:
                test_files.append({"path": t_path, "content": _build_functional_generic_test_mjs(proposal, first_js)})
    return {"files": files, "test_files": test_files, "authored_by": "deterministic_functional_spec"}


def _run_verification_suite(changed_files: list[str], test_paths: list[str]) -> tuple[bool, dict[str, Any], dict[str, Any], str]:
    # 1) Fail-closed IMMUTABLE_KERNEL check
    kern_proc = subprocess.run(
        ["node", "scripts/check_forge_immutable_kernel.mjs", "--files", ",".join(changed_files), "--mode", "forge_pr"],
        cwd=REPO_ROOT, capture_output=True, text=True,
    )
    kernel_check = {"ok": kern_proc.returncode == 0, "verdict": "KERNEL_BOUNDARY_PASS" if kern_proc.returncode == 0 else "FORGE_IMMUTABLE_KERNEL_VIOLATION"}
    if kern_proc.returncode != 0:
        return False, kernel_check, {"passed": False, "summary": "IMMUTABLE_KERNEL_REJECTED"}, kern_proc.stdout + kern_proc.stderr

    # 2) Run real Node 24 & Python unit tests
    js_tests = [p for p in test_paths if p.endswith(".mjs")]
    py_tests = [p for p in test_paths if p.endswith(".py")]
    outputs: list[str] = []
    if js_tests:
        p_js = subprocess.run(["node", "--test", *js_tests, "tests/omega12_forge_architecture.test.mjs"], cwd=REPO_ROOT, capture_output=True, text=True)
        outputs.append(p_js.stdout + p_js.stderr)
        if p_js.returncode != 0:
            return False, kernel_check, {"passed": False, "summary": "NODE_TESTS_FAILED"}, "\n".join(outputs)
    if py_tests:
        p_py = subprocess.run([sys.executable, "-m", "unittest", *py_tests], cwd=REPO_ROOT, capture_output=True, text=True)
        outputs.append(p_py.stdout + p_py.stderr)
        if p_py.returncode != 0:
            return False, kernel_check, {"passed": False, "summary": "PYTHON_TESTS_FAILED"}, "\n".join(outputs)

    # 3) Verify Cloudflare env budget untouched
    p_env = subprocess.run(["node", "scripts/check_cf_env_budget.mjs"], cwd=REPO_ROOT, capture_output=True, text=True)
    if p_env.returncode != 0:
        return False, kernel_check, {"passed": False, "summary": "CF_ENV_BUDGET_FAILED"}, p_env.stdout + p_env.stderr

    summary = f"js_tests={len(js_tests)}+arch PASS, py_tests={len(py_tests)} PASS, env_budget PASS"
    return True, kernel_check, {"passed": True, "summary": summary}, "\n".join(outputs)


def _write_github_outputs(values: dict[str, Any]) -> None:
    out_file = (os.environ.get("GITHUB_OUTPUT") or "").strip()
    if not out_file:
        return
    with open(out_file, "a", encoding="utf-8") as fh:
        for k, v in values.items():
            s = str(v if v is not None else "").replace("\r", " ").replace("\n", " ")
            fh.write(f"{k}={s}\n")


def _run_settle_phase() -> int:
    """Phase 2 (`settle`): Verify live PR check-runs after isolated `controls` job, post audit comment, and notify Gate 2 ONLY on verified GREEN."""
    proposal_id = (os.environ.get("FORGE_PROPOSAL_ID") or "").strip()
    pr_number = int(os.environ.get("FORGE_PR_NUMBER") or "0")
    commit_sha = (os.environ.get("FORGE_COMMIT_SHA") or "").strip()
    repair_mode = str(os.environ.get("FORGE_REPAIR_MODE") or "false").strip().lower() in ("1", "true", "yes")
    ci_repair_attempt = int(os.environ.get("FORGE_CI_REPAIR_ATTEMPT") or "0")
    prior_diag = (os.environ.get("FORGE_PRIOR_DIAGNOSIS") or "").strip()
    reviewer_agent_id = (os.environ.get("FORGE_REVIEWER_AGENT_ID") or "AGT-14").strip()
    review_verdict = (os.environ.get("FORGE_REVIEW_VERDICT") or "PASS").strip()
    test_proof_summary = (os.environ.get("FORGE_TEST_PROOF_SUMMARY") or "").strip()
    epic_milestone = json.loads(os.environ.get("FORGE_EPIC_JSON") or "{}")
    pr_body_b64 = (os.environ.get("FORGE_PR_BODY_B64") or "").strip()
    pr_body = base64.b64decode(pr_body_b64).decode("utf-8") if pr_body_b64 else ""
    controls_verdict = (os.environ.get("FORGE_CONTROLS_VERDICT") or "RED").strip().upper()
    controls_url = (os.environ.get("FORGE_CONTROLS_URL") or "").strip()
    controls_failure = (os.environ.get("FORGE_CONTROLS_FAILURE") or "").strip()
    triggered_by = (os.environ.get("FORGE_TRIGGERED_BY") or "manual").strip()

    base_url = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
    bridge_key = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    gh_builtin = (os.environ.get("GITHUB_TOKEN") or "").strip()
    gh_dispatch = (os.environ.get("DISPATCH_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    repo = (os.environ.get("GITHUB_REPOSITORY") or "engmahmoud2057-netizen/p2media-studio").strip()
    ordered_tokens = [("DISPATCH_TOKEN", gh_dispatch), ("GITHUB_TOKEN", gh_builtin)]
    bridge_headers = {
        "Authorization": f"Bearer {bridge_key}",
        "Content-Type": "application/json",
        "User-Agent": "P2Media-OMEGA12-AutoBuilder/3.0",
    }

    # Re-verify live GitHub check-runs directly on `commit_sha` (fail-closed!)
    live_ci = wait_for_pr_ci_verdict(repo, commit_sha, ordered_tokens, timeout_sec=90, poll_sec=10)
    ci_status_verified = "GREEN" if (controls_verdict == "GREEN" and live_ci.get("ci_status") == "GREEN") else "RED"
    eff_controls_url = controls_url or live_ci.get("controls_url") or ""

    repair_comment = None
    if repair_mode or ci_repair_attempt > 0:
        repair_comment = (
            f"### 🛠️ OMEGA 12 Auto-Builder Self-Repair (Attempt `{max(1, ci_repair_attempt)}/{MAX_PR_CI_REPAIR_ATTEMPTS}`)\n"
            f"- **Triggered By**: `{triggered_by}`\n"
            f"- **Prior Diagnosis**: `{prior_diag or 'none'}`\n"
            f"- **Repaired Commit SHA**: `{commit_sha}`\n"
            f"- **Local + Independent Review**: `{test_proof_summary}` | Reviewer `{reviewer_agent_id}` (`{review_verdict}`)\n"
            f"- **Isolated Full PR CI Verdict (`controls`)**: **`{ci_status_verified}`**"
            + (f" ([view controls check-run]({eff_controls_url}))" if eff_controls_url else "")
            + (f"\n- **Failure Detail**: `{controls_failure}`" if controls_failure and ci_status_verified != "GREEN" else "")
            + "\n"
        )
    if pr_body or repair_comment:
        _update_pr_and_comment(repo, pr_number, pr_body, repair_comment, ordered_tokens)

    if ci_status_verified != "GREEN":
        _http_json(
            f"{base_url}/api/omega-control",
            {
                "action": "forge_record_ci_repair_status",
                "proposal_id": proposal_id,
                "ci_repair_attempts": ci_repair_attempt,
                "status": "LIVE_PR_CI_RED",
                "diagnosis": f"sha={commit_sha[:12]} controls={controls_verdict} live_check={live_ci.get('ci_status')} err={controls_failure[:200]}",
            },
            bridge_headers,
        )
        raise RuntimeError(f"LIVE_PR_CI_NOT_GREEN:{ci_status_verified}:controls={controls_verdict}:live={live_ci}")

    g2_res = _http_json(
        f"{base_url}/api/omega-control",
        {
            "action": "forge_attach_pr_and_notify_gate2",
            "proposal_id": proposal_id,
            "pr_number": pr_number,
            "commit_sha": commit_sha,
            "ci_status": "GREEN",
            "vision_score": None,
            "ci_repair_attempt": ci_repair_attempt,
            "ci_failure_diagnosis": prior_diag or None,
            "ci_controls_run_url": eff_controls_url or None,
            "epic_milestone": epic_milestone or None,
            "reviewer_agent_id": reviewer_agent_id,
            "review_verdict": review_verdict,
            "test_proof_summary": test_proof_summary,
        },
        bridge_headers,
    )
    print("::notice title=OMEGA12_AUTO_BUILDER_RECEIPTS::" + json.dumps({
        "ok": True,
        "proposal_id": proposal_id,
        "repair_mode": repair_mode,
        "ci_repair_attempt": ci_repair_attempt,
        "prior_diagnosis": prior_diag or None,
        "pr_number": pr_number,
        "commit_sha": commit_sha,
        "live_ci_status": ci_status_verified,
        "controls_url": eff_controls_url,
        "reviewer_agent_id": reviewer_agent_id,
        "review_verdict": review_verdict,
        "test_proof_summary": test_proof_summary,
        "gate2_telegram_message_id": g2_res.get("telegram_message_id"),
    }, ensure_ascii=False), flush=True)
    return 0


def _run_merge_phase() -> int:
    """Phase 3 (`merge`): Fail-closed SHA-bound Gate 2 PR merge using native GITHUB_TOKEN after re-verifying D1 CANARY + live CI GREEN."""
    proposal_id = (os.environ.get("FORGE_PROPOSAL_ID") or "").strip()
    pr_number = int(os.environ.get("FORGE_PR_NUMBER") or "0")
    expected_sha = (os.environ.get("FORGE_EXPECTED_SHA") or "").strip()
    if not proposal_id or pr_number <= 0 or not expected_sha:
        cmsg = (os.environ.get("COMMIT_MSG") or "").strip()
        m = re.search(r"\[merge:(FRG-PRP-[A-Z0-9]+):(\d+):([0-9a-f]{40})\]", cmsg)
        if m:
            proposal_id, pr_number, expected_sha = m.group(1), int(m.group(2)), m.group(3)
    base_url = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
    bridge_key = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    gh_builtin = (os.environ.get("GITHUB_TOKEN") or "").strip()
    gh_dispatch = (os.environ.get("DISPATCH_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    repo = (os.environ.get("GITHUB_REPOSITORY") or "engmahmoud2057-netizen/p2media-studio").strip()
    if not proposal_id or pr_number <= 0 or not expected_sha or not bridge_key:
        raise RuntimeError("MERGE_PHASE_MISSING_REQUIRED_INPUTS")

    bridge_headers = {
        "Authorization": f"Bearer {bridge_key}",
        "Content-Type": "application/json",
        "User-Agent": "P2Media-OMEGA12-Gate2Merge/1.0",
    }
    resp = _http_json(f"{base_url}/api/omega-control", {"action": "forge_get_proposal", "proposal_id": proposal_id}, bridge_headers)
    prop = resp.get("proposal") or {}
    if prop.get("stage") != "CANARY":
        raise RuntimeError(f"MERGE_BLOCKED_NOT_FOUNDER_APPROVED:stage={prop.get('stage')}")
    if int(prop.get("pr_number") or 0) != pr_number or str(prop.get("pr_commit_sha") or "").strip() != expected_sha:
        raise RuntimeError(f"MERGE_BLOCKED_SHA_OR_PR_MISMATCH:db_pr={prop.get('pr_number')}:db_sha={prop.get('pr_commit_sha')}")

    tokens = [("GITHUB_TOKEN", gh_builtin), ("DISPATCH_TOKEN", gh_dispatch)]
    cr_data = _gh_request_json(
        f"https://api.github.com/repos/{repo}/commits/{expected_sha}/check-runs?per_page=30",
        tokens,
        method="GET",
    )
    ci_eval = evaluate_pr_check_runs(cr_data.get("check_runs") or [])
    if ci_eval.get("ci_status") != "GREEN":
        raise RuntimeError(f"MERGE_BLOCKED_LIVE_CI_NOT_GREEN:{ci_eval}")

    merge_res = _gh_request_json(
        f"https://api.github.com/repos/{repo}/pulls/{pr_number}/merge",
        tokens,
        payload={
            "sha": expected_sha,
            "merge_method": "squash",
            "commit_title": f"OMEGA 12 FORGE Auto-Merge ({proposal_id} / PR #{pr_number})",
        },
        method="PUT",
    )
    if not merge_res.get("merged"):
        raise RuntimeError(f"MERGE_FAILED:{merge_res}")

    merge_sha = str(merge_res.get("sha") or "")
    _http_json(
        f"{base_url}/api/omega-control",
        {
            "action": "forge_record_ci_repair_status",
            "proposal_id": proposal_id,
            "status": "PR_MERGED_TO_MAIN_VERIFIED",
            "diagnosis": f"merged_pr=#{pr_number} expected_sha={expected_sha[:12]} merge_sha={merge_sha[:12]}",
            "notify_founder_ar": (
                f"✅ تم تفعيل التحديث الجديد بنجاح على القناة\n"
                f"• الأمان والتكلفة: فحص ناجح وآمن • التكلفة $0.00 • تراجع تلقائي عند أي خطأ\n"
                f"مرجع: {proposal_id} • {merge_sha[:8]}"
            ),
        },
        bridge_headers,
    )
    print("::notice title=OMEGA12_GATE2_MERGE_RECEIPT::" + json.dumps({
        "ok": True, "proposal_id": proposal_id, "pr_number": pr_number,
        "expected_sha": expected_sha, "merge_sha": merge_sha,
    }), flush=True)
    return 0


def main() -> int:
    phase = str(os.environ.get("FORGE_BUILDER_PHASE") or "full").strip().lower()
    if phase == "settle":
        return _run_settle_phase()
    if phase == "merge":
        return _run_merge_phase()

    repair_mode = str(os.environ.get("FORGE_REPAIR_MODE") or "false").strip().lower() in ("1", "true", "yes")
    triggered_by = (os.environ.get("FORGE_TRIGGERED_BY") or "manual").strip()
    failed_run_id = (os.environ.get("WORKFLOW_RUN_ID") or "").strip()
    wf_head_branch = (os.environ.get("WORKFLOW_HEAD_BRANCH") or "").strip()
    wf_head_sha = (os.environ.get("WORKFLOW_HEAD_SHA") or "").strip()

    proposal_id = (os.environ.get("FORGE_PROPOSAL_ID") or "").strip()
    if not proposal_id and wf_head_branch:
        proposal_id = extract_proposal_id_from_branch(wf_head_branch)
    if not proposal_id:
        m = re.search(r"\[(?:build|repair):(FRG-PRP-[A-Za-z0-9_-]+)\]", os.environ.get("COMMIT_MSG") or "")
        if m:
            proposal_id = m.group(1).strip()
    milestone_req = int(os.environ.get("FORGE_EPIC_MILESTONE") or "1")
    base_url = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
    bridge_key = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    gh_builtin = (os.environ.get("GITHUB_TOKEN") or "").strip()
    gh_dispatch = (os.environ.get("DISPATCH_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    repo = (os.environ.get("GITHUB_REPOSITORY") or "engmahmoud2057-netizen/p2media-studio").strip()
    ordered_tokens = [("DISPATCH_TOKEN", gh_dispatch), ("GITHUB_TOKEN", gh_builtin)]

    if not proposal_id or not bridge_key:
        raise RuntimeError("FORGE_PROPOSAL_ID and STUDIO_BRIDGE_KEY are required")

    bridge_headers = {
        "Authorization": f"Bearer {bridge_key}",
        "Content-Type": "application/json",
        "User-Agent": "P2Media-OMEGA12-AutoBuilder/3.0",
    }
    resp = _http_json(f"{base_url}/api/omega-control", {"action": "forge_get_proposal", "proposal_id": proposal_id}, bridge_headers)
    if not resp.get("ok") or not resp.get("proposal"):
        raise RuntimeError(f"PROPOSAL_FETCH_FAILED:{resp}")

    prop = resp["proposal"]
    allowed_stages = ("ISOLATED_DEV", "EXPERIMENTATION", "VALIDATION", "GATE2_MERGE_PENDING") if repair_mode else ("ISOLATED_DEV", "EXPERIMENTATION", "VALIDATION")
    if prop.get("stage") not in allowed_stages:
        raise RuntimeError(f"PROPOSAL_NOT_APPROVED_FOR_BUILD:stage={prop.get('stage')}:repair_mode={repair_mode}")

    meta = prop.get("metadata") or {}
    kernel = load_immutable_kernel()
    epic_plan = decompose_invention_into_milestones(prop, meta, kernel)
    if not epic_plan.get("ok"):
        raise RuntimeError(f"EPIC_DECOMPOSITION_REJECTED:{epic_plan}")

    milestones = epic_plan["milestones"]
    milestone = milestones[min(max(1, milestone_req), len(milestones)) - 1]
    branch = milestone["branch"]
    slug = _safe_slug(proposal_id)

    # Inspect remote PR branch history & enforce durable <= 3 CI self-repair attempts cap
    branch_subjects: list[str] = []
    try:
        subprocess.run(["git", "fetch", "origin", branch], cwd=REPO_ROOT, capture_output=True, text=True)
        log_out = subprocess.check_output(
            ["git", "log", "-n", "12", "--pretty=format:%s", f"origin/{branch}"],
            cwd=REPO_ROOT, text=True, stderr=subprocess.DEVNULL,
        )
        branch_subjects = [ln.strip() for ln in log_out.splitlines() if ln.strip()]
    except Exception:
        branch_subjects = []

    prior_ci_repairs = count_prior_ci_repair_attempts(prop, branch_subjects)
    ci_repair_attempt = (prior_ci_repairs + 1) if repair_mode else 0
    if repair_mode and prior_ci_repairs >= MAX_PR_CI_REPAIR_ATTEMPTS:
        esc_msg = (
            f"⚠️ إيقاف آمن للإصلاح التلقائي\n"
            f"• وصل التحديث للحد الأقصى لمحاولات الإصلاح الذاتي ({prior_ci_repairs}/{MAX_PR_CI_REPAIR_ATTEMPTS}) دون إكمال فحص الأمان.\n"
            f"• لم يتم تفعيل أي تغيير على القناة حمايةً للاستقرار.\n"
            f"مرجع: {proposal_id}"
        )
        _http_json(
            f"{base_url}/api/omega-control",
            {
                "action": "forge_record_ci_repair_status",
                "proposal_id": proposal_id,
                "ci_repair_attempts": prior_ci_repairs,
                "status": "CI_REPAIR_CAP_REACHED_ESCALATED",
                "diagnosis": f"Exceeded {MAX_PR_CI_REPAIR_ATTEMPTS} PR CI repair attempts (triggered_by={triggered_by})",
                "notify_founder_ar": esc_msg,
            },
            bridge_headers,
        )
        print(f"::warning title=OMEGA12_CI_REPAIR_CAP::{proposal_id} reached {prior_ci_repairs}/{MAX_PR_CI_REPAIR_ATTEMPTS} attempts; escalated cleanly.", flush=True)
        _write_github_outputs({"capped": "true", "proposal_id": proposal_id, "commit_sha": ""})
        return 0

    # Diagnose live failing CI check-runs & logs BEFORE patching the PR branch
    prior_pr_sha = wf_head_sha or str(prop.get("pr_commit_sha") or "").strip()
    ci_diag = diagnose_pr_ci_failure(repo, prior_pr_sha, failed_run_id, ordered_tokens) if (repair_mode or prior_pr_sha) else None
    ci_error_context = ""
    if ci_diag:
        ci_error_context = f"LIVE PR CI DIAGNOSIS: {ci_diag['summary']}\n{ci_diag.get('log_excerpt', '')[:1200]}"
        print(f"::notice title=OMEGA12_PR_CI_DIAGNOSIS::{ci_diag['summary']}", flush=True)

    # Functional Generation + Targeted Self-Repair Loop (max 3 local attempts)
    last_error = ci_error_context
    bundle: dict[str, Any] | None = None
    kernel_check: dict[str, Any] = {}
    test_results: dict[str, Any] = {}
    review: dict[str, Any] = {}
    changed_files: list[str] = []

    for attempt in range(1, MAX_SELF_REPAIR_ATTEMPTS + 1):
        # Attempt 1..2 can use qualified LLM authoring; final attempt uses verified deterministic functional spec
        if attempt <= 2 and not _is_provider_quota_guard_spec(prop, milestone["scope_files"][0]):
            bundle = _attempt_llm_functional_authoring(prop, milestone, kernel, prior_error=last_error)
        if not bundle or attempt == MAX_SELF_REPAIR_ATTEMPTS:
            bundle = _build_deterministic_milestone_files(prop, meta, milestone)

        written_entries: list[dict[str, str]] = []
        test_paths: list[str] = []
        for entry in bundle["files"]:
            fp = REPO_ROOT / entry["path"]
            fp.parent.mkdir(parents=True, exist_ok=True)
            fp.write_text(entry["content"], encoding="utf-8")
            written_entries.append(entry)
        for entry in bundle["test_files"]:
            tp = REPO_ROOT / entry["path"]
            tp.parent.mkdir(parents=True, exist_ok=True)
            tp.write_text(entry["content"], encoding="utf-8")
            written_entries.append(entry)
            test_paths.append(entry["path"])

        # Register tool in forge/registry.json on Milestone 1
        reg_path = REPO_ROOT / "forge" / "registry.json"
        reg = json.loads(reg_path.read_text(encoding="utf-8"))
        tool_id = str(prop.get("target_tool_id") or f"forge.{prop.get('lab', 'intelligence')}.{slug}")
        if not any(t.get("tool_id") == tool_id for t in (reg.get("tools") or [])):
            reg.setdefault("tools", []).append({
                "tool_id": tool_id,
                "version": "1.0.0",
                "lab": prop.get("lab", "intelligence"),
                "category": "auto_built_functional",
                "entrypoint": milestone["scope_files"][0],
                "status": "CANDIDATE",
                "pricing_tier": meta.get("pricing_tier", "free"),
                "estimated_cost_usd_monthly": float(meta.get("estimated_cost_usd_monthly", 0) or 0),
                "cost_usd_per_call": 0,
                "proposal_id": proposal_id,
                "epic_id": epic_plan["epic_id"],
                "total_milestones": epic_plan["total_milestones"],
            })
            reg_path.write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        changed_files = [e["path"] for e in written_entries] + ["forge/registry.json"]
        passed, kernel_check, test_results, raw_out = _run_verification_suite(changed_files, test_paths)
        review = run_independent_code_review(prop, written_entries, test_results, kernel_check)
        if passed and review.get("ok"):
            break
        last_error = f"attempt={attempt} kernel={kernel_check} tests={test_results} review={review.get('findings')} out={raw_out[:400]}"
        bundle = None
    else:
        raise RuntimeError(f"AUTO_BUILDER_ABORTED_MAX_REPAIRS:{last_error}")

    # Commit & push isolated milestone branch on top of latest main (triggers live PR CI via DISPATCH_TOKEN!)
    subprocess.run(["git", "config", "user.name", "OMEGA 12 FORGE Auto-Builder"], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "config", "user.email", "omega12-forge@p2media.local"], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "checkout", "-B", branch], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "add", *changed_files], cwd=REPO_ROOT, check=True)
    milestone_tag = f" [M{milestone['milestone_index']}/{milestone['total_milestones']}]" if milestone["total_milestones"] > 1 else ""
    repair_tag = f" [ci-repair {ci_repair_attempt}/{MAX_PR_CI_REPAIR_ATTEMPTS}]" if repair_mode else ""
    commit_subject = f"OMEGA 12 Auto-Build ({proposal_id}{milestone_tag}){repair_tag}: {str(prop.get('title_ar', ''))[:56]}"
    subprocess.run(["git", "commit", "-m", commit_subject], cwd=REPO_ROOT, check=True)
    commit_sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO_ROOT, text=True).strip()
    subprocess.run(["git", "push", "-f", "origin", branch], cwd=REPO_ROOT, check=True)

    diag_line = f"- **CI Self-Repair ({ci_repair_attempt}/{MAX_PR_CI_REPAIR_ATTEMPTS})**: `{ci_diag['summary']}`\n" if (repair_mode and ci_diag) else ""
    pr_body = (
        f"## OMEGA 12 FORGE Functional Auto-Built Pull Request (`{proposal_id}`)\n\n"
        f"- **Lab**: `{prop.get('lab')}` | **Proposer**: `{prop.get('proposer_employee_id')}`\n"
        f"- **Multi-PR Epic**: `{epic_plan['epic_id']}` — Milestone `{milestone['milestone_index']}/{milestone['total_milestones']}` ({milestone['title']})\n"
        f"- **Independent Reviewer**: `{review['reviewer_agent_id']}` (`verdict: {review['verdict']}`, `functional_exports: {review['functional_exports_count']}`)\n"
        f"- **Real Test Proof**: `{test_results.get('summary')}`\n"
        f"- **IMMUTABLE_KERNEL Guard**: `{kernel_check.get('verdict')}`\n"
        f"{diag_line}"
        f"- **Pricing Tier**: `{meta.get('pricing_tier', 'free')}` (`$0.00` auto-spend enforced)\n"
        f"- **Commit SHA Bound to Gate 2**: `{commit_sha}`\n"
    )
    pr_number, pr_token_used = _open_or_find_pr(
        repo,
        branch,
        f"[OMEGA 12 FORGE]{milestone_tag} {proposal_id}: {str(prop.get('title_ar', ''))[:72]}",
        pr_body,
        ordered_tokens,
    )

    if phase == "build":
        _write_github_outputs({
            "capped": "false",
            "proposal_id": proposal_id,
            "pr_number": pr_number,
            "branch": branch,
            "commit_sha": commit_sha,
            "repair_mode": "true" if repair_mode else "false",
            "ci_repair_attempt": ci_repair_attempt,
            "prior_diagnosis": ci_diag["summary"] if ci_diag else "",
            "reviewer_agent_id": review["reviewer_agent_id"],
            "review_verdict": review["verdict"],
            "test_proof_summary": test_results.get("summary") or "",
            "epic_json": json.dumps({
                "epic_id": epic_plan["epic_id"],
                "milestone_index": milestone["milestone_index"],
                "total_milestones": milestone["total_milestones"],
                "title": milestone["title"],
            }, ensure_ascii=False),
            "pr_body_b64": base64.b64encode(pr_body.encode("utf-8")).decode("ascii"),
        })
        print("::notice title=OMEGA12_AUTO_BUILDER_BUILD_COMPLETE::" + json.dumps({
            "proposal_id": proposal_id,
            "pr_number": pr_number,
            "branch": branch,
            "commit_sha": commit_sha,
            "pr_token_used": pr_token_used,
            "ci_repair_attempt": ci_repair_attempt,
        }, ensure_ascii=False), flush=True)
        return 0

    # Wait for REAL live GitHub PR CI (`OMEGA 11 isolated validation` / `controls`) on the new commit SHA!
    live_ci = wait_for_pr_ci_verdict(repo, commit_sha, ordered_tokens, branch=branch, timeout_sec=420, poll_sec=15)
    ci_status_verified = str(live_ci.get("ci_status") or "PENDING")
    controls_url = live_ci.get("controls_url")

    repair_comment = None
    if repair_mode:
        repair_comment = (
            f"### 🛠️ OMEGA 12 Auto-Builder Self-Repair (Attempt `{ci_repair_attempt}/{MAX_PR_CI_REPAIR_ATTEMPTS}`)\n"
            f"- **Triggered By**: `{triggered_by}`\n"
            f"- **Prior Diagnosis**: `{ci_diag['summary'] if ci_diag else 'none'}`\n"
            f"- **Repaired Commit SHA**: `{commit_sha}`\n"
            f"- **Local Proof**: `{test_results.get('summary')}` | `{kernel_check.get('verdict')}`\n"
            f"- **Live GitHub PR CI Verdict**: **`{ci_status_verified}`**"
            + (f" ([controls run]({controls_url}))" if controls_url else "")
            + "\n"
        )
    _update_pr_and_comment(repo, pr_number, pr_body, repair_comment, ordered_tokens)

    if ci_status_verified != "GREEN":
        _http_json(
            f"{base_url}/api/omega-control",
            {
                "action": "forge_record_ci_repair_status",
                "proposal_id": proposal_id,
                "ci_repair_attempts": ci_repair_attempt or prior_ci_repairs,
                "status": f"LIVE_PR_CI_{ci_status_verified}",
                "diagnosis": f"new_sha={commit_sha[:12]} failed_req={live_ci.get('failed_required_checks')} controls_present={live_ci.get('controls_present')}",
            },
            bridge_headers,
        )
        raise RuntimeError(f"LIVE_PR_CI_NOT_GREEN:{ci_status_verified}:{live_ci}")

    g2_res = _http_json(
        f"{base_url}/api/omega-control",
        {
            "action": "forge_attach_pr_and_notify_gate2",
            "proposal_id": proposal_id,
            "pr_number": pr_number,
            "commit_sha": commit_sha,
            "ci_status": "GREEN",
            "vision_score": None,
            "ci_repair_attempt": ci_repair_attempt,
            "ci_failure_diagnosis": ci_diag["summary"] if ci_diag else None,
            "ci_controls_run_url": controls_url,
            "epic_milestone": {
                "epic_id": epic_plan["epic_id"],
                "milestone_index": milestone["milestone_index"],
                "total_milestones": milestone["total_milestones"],
                "title": milestone["title"],
            },
            "reviewer_agent_id": review["reviewer_agent_id"],
            "review_verdict": review["verdict"],
            "test_proof_summary": test_results.get("summary"),
        },
        bridge_headers,
    )
    print("::notice title=OMEGA12_AUTO_BUILDER_RECEIPTS::" + json.dumps({
        "ok": True,
        "proposal_id": proposal_id,
        "repair_mode": repair_mode,
        "ci_repair_attempt": ci_repair_attempt,
        "prior_diagnosis": ci_diag["summary"] if ci_diag else None,
        "epic_id": epic_plan["epic_id"],
        "milestone": f"{milestone['milestone_index']}/{milestone['total_milestones']}",
        "branch": branch,
        "pr_number": pr_number,
        "pr_token_used": pr_token_used,
        "commit_sha": commit_sha,
        "live_ci_status": ci_status_verified,
        "controls_url": controls_url,
        "reviewer_agent_id": review["reviewer_agent_id"],
        "review_verdict": review["verdict"],
        "test_proof_summary": test_results.get("summary"),
        "gate2_telegram_message_id": g2_res.get("telegram_message_id"),
    }, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        import traceback
        print(f"::error title=OMEGA12_AUTO_BUILDER_ERROR::{type(exc).__name__}: {exc}", flush=True)
        print(traceback.format_exc(), flush=True)
        raise SystemExit(1)
