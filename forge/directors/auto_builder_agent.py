#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Isolated Auto-Builder Agent (`omega12_auto_builder.yml`)
=========================================================================
Triggered automatically when the Founder clicks Gate 1 (`✅ اعتماد البناء`) on Telegram:
  1. Fetches the real approved proposal (`stage == ISOLATED_DEV`) from `/api/omega-control` (`forge_get_proposal`).
  2. Creates an isolated branch `feat/omega-auto-<proposal_id>`.
  3. Generates the clean software foundation / connector / adapter under `forge/` ONLY
     (strictly honoring IMMUTABLE_KERNEL and enforcing $0.00 auto-spend lock for paid-tool scaffolds
     until the Founder supplies an API key and activates via Gate 2).
  4. Adds an automated Node 24 / Python verification test.
  5. Enforces `node scripts/check_forge_immutable_kernel.mjs --mode forge_pr` + Node 24 & Python tests.
  6. Pushes the branch, opens a GitHub Pull Request, and notifies Gate 2 (`forge_attach_pr_and_notify_gate2`)
     bound strictly to the PR's exact `head.sha`!
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]


def _http_json(url: str, payload: dict[str, Any] | None, headers: dict[str, str], method: str = "POST") -> dict[str, Any]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _open_or_find_pr(repo: str, branch: str, title: str, body: str, tokens: list[tuple[str, str]]) -> tuple[int, str]:
    """Open a PR trying workflow GITHUB_TOKEN (pull-requests:write) first, then DISPATCH_TOKEN, reusing existing open PR on 422."""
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
            "User-Agent": "P2Media-OMEGA12-AutoBuilder/1.0",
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


def _safe_slug(proposal_id: str) -> str:
    return re.sub(r"[^a-z0-9_]", "_", proposal_id.lower())


def _build_foundation_mjs(proposal: dict[str, Any], meta: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    lab = proposal.get("lab", "intelligence")
    title = str(proposal.get("title_ar", "")).replace("'", "")
    pricing = str(meta.get("pricing_tier", "free"))
    est_cost = float(meta.get("estimated_cost_usd_monthly", 0) or 0)
    is_paid = pricing == "paid_requires_founder_budget" or est_cost > 0
    env_key_name = f"FORGE_{_safe_slug(pid).upper()}_API_KEY"
    secret_literal = json.dumps(env_key_name) if is_paid else "null"
    return f"""/**
 * OMEGA 12 FORGE — Auto-Built Foundation Module ({pid})
 * Lab: {lab} | Pricing Tier: {pricing} | Est Monthly USD: ${est_cost}
 * Auto-Spend Lock: STRICTLY $0.00 (never executes paid external calls without Founder budget activation + API key).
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

export function evaluateModuleReadiness(env = {{}}, {{ killSwitchActive = false, founderBudgetApproved = false }} = {{}}) {{
  if (killSwitchActive) {{
    return {{ ok: false, status: 'BLOCKED_KILL_SWITCH', cost_usd: 0, meta: FORGE_AUTO_MODULE_META }};
  }}
  if (FORGE_AUTO_MODULE_META.requires_founder_budget_activation) {{
    const keySet = Boolean(String(env?.[FORGE_AUTO_MODULE_META.required_env_secret_name] || '').trim());
    if (!founderBudgetApproved || !keySet) {{
      return {{
        ok: true,
        status: 'SCAFFOLD_READY_AWAITING_FOUNDER_KEY_AND_BUDGET',
        ready_for_live_calls: false,
        required_secret: FORGE_AUTO_MODULE_META.required_env_secret_name,
        cost_usd: 0,
        meta: FORGE_AUTO_MODULE_META,
      }};
    }}
  }}
  return {{
    ok: true,
    status: 'READY',
    ready_for_live_calls: true,
    cost_usd: 0,
    meta: FORGE_AUTO_MODULE_META,
  }};
}}
"""


def _build_foundation_test_mjs(proposal: dict[str, Any], rel_path: str) -> str:
    pid = proposal["id"]
    import_rel = f"../{rel_path}"
    return f"""import assert from 'node:assert/strict';
import test from 'node:test';
import {{ FORGE_AUTO_MODULE_META, evaluateModuleReadiness }} from '{import_rel}';

test('OMEGA 12 Auto-Built Foundation ({pid}) enforces kill-switch and $0.00 auto-spend lock', () => {{
  assert.equal(FORGE_AUTO_MODULE_META.proposal_id, '{pid}');
  assert.equal(FORGE_AUTO_MODULE_META.auto_spend_allowed, false);
  const blocked = evaluateModuleReadiness({{}}, {{ killSwitchActive: true }});
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'BLOCKED_KILL_SWITCH');
  const ready = evaluateModuleReadiness({{}}, {{ killSwitchActive: false }});
  assert.equal(ready.ok, true);
  assert.equal(ready.cost_usd, 0);
}});
"""


def main() -> int:
    proposal_id = (os.environ.get("FORGE_PROPOSAL_ID") or "").strip()
    if not proposal_id:
        m = re.search(r"\[build:(FRG-PRP-[A-Za-z0-9_-]+)\]", os.environ.get("COMMIT_MSG") or "")
        if m:
            proposal_id = m.group(1).strip()
    base_url = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
    bridge_key = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    gh_builtin = (os.environ.get("GITHUB_TOKEN") or "").strip()
    gh_dispatch = (os.environ.get("DISPATCH_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    repo = (os.environ.get("GITHUB_REPOSITORY") or "engmahmoud2057-netizen/p2media-studio").strip()

    if not proposal_id or not bridge_key:
        raise RuntimeError("FORGE_PROPOSAL_ID and STUDIO_BRIDGE_KEY are required")

    bridge_headers = {
        "Authorization": f"Bearer {bridge_key}",
        "Content-Type": "application/json",
        "User-Agent": "P2Media-OMEGA12-AutoBuilder/1.0",
    }
    resp = _http_json(f"{base_url}/api/omega-control", {"action": "forge_get_proposal", "proposal_id": proposal_id}, bridge_headers)
    if not resp.get("ok") or not resp.get("proposal"):
        raise RuntimeError(f"PROPOSAL_FETCH_FAILED:{resp}")

    prop = resp["proposal"]
    if prop.get("stage") not in ("ISOLATED_DEV", "EXPERIMENTATION", "VALIDATION"):
        raise RuntimeError(f"PROPOSAL_NOT_APPROVED_FOR_BUILD:stage={prop.get('stage')}")

    meta = prop.get("metadata") or {}
    slug = _safe_slug(proposal_id)
    branch = f"feat/omega-auto-{slug}"
    raw_target = str(meta.get("target_file_path") or f"forge/data_tools/auto_{slug}.mjs").strip()
    if not raw_target.startswith("forge/") or ".." in raw_target or "IMMUTABLE_KERNEL" in raw_target or not raw_target.endswith(".mjs"):
        raw_target = f"forge/data_tools/auto_{slug}.mjs"

    target_file = REPO_ROOT / raw_target
    target_file.parent.mkdir(parents=True, exist_ok=True)
    target_file.write_text(_build_foundation_mjs(prop, meta, raw_target), encoding="utf-8")

    # Also update forge/registry.json cleanly with the new auto-built module
    reg_path = REPO_ROOT / "forge" / "registry.json"
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    tool_id = str(prop.get("target_tool_id") or f"forge.{prop.get('lab', 'intelligence')}.auto_{slug}")
    if not any(t.get("tool_id") == tool_id for t in (reg.get("tools") or [])):
        reg.setdefault("tools", []).append({
            "tool_id": tool_id,
            "version": "1.0.0",
            "lab": prop.get("lab", "intelligence"),
            "category": "auto_built_foundation",
            "entrypoint": raw_target,
            "status": "CANDIDATE",
            "pricing_tier": meta.get("pricing_tier", "free"),
            "estimated_cost_usd_monthly": float(meta.get("estimated_cost_usd_monthly", 0) or 0),
            "cost_usd_per_call": 0,
            "proposal_id": proposal_id,
        })
        reg_path.write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    changed_files = [raw_target, "forge/registry.json"]
    # 1) Fail-closed IMMUTABLE_KERNEL check
    subprocess.run(
        ["node", "scripts/check_forge_immutable_kernel.mjs", "--files", ",".join(changed_files), "--mode", "forge_pr"],
        cwd=REPO_ROOT, check=True,
    )
    # 2) Run a temporary test against the generated module (and run existing OMEGA 12 tests)
    tmp_test = REPO_ROOT / "forge" / f"verify_auto_{slug}.test.mjs"
    tmp_test.write_text(_build_foundation_test_mjs(prop, raw_target), encoding="utf-8")
    changed_files.append(f"forge/verify_auto_{slug}.test.mjs")
    subprocess.run(["node", "--test", str(tmp_test), "tests/omega12_forge_architecture.test.mjs"], cwd=REPO_ROOT, check=True)
    subprocess.run(["node", "scripts/check_cf_env_budget.mjs"], cwd=REPO_ROOT, check=True)

    # 3) Commit & push isolated branch
    subprocess.run(["git", "config", "user.name", "OMEGA 12 FORGE Auto-Builder"], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "config", "user.email", "omega12-forge@p2media.local"], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "checkout", "-B", branch], cwd=REPO_ROOT, check=True)
    subprocess.run(["git", "add", *changed_files], cwd=REPO_ROOT, check=True)
    subprocess.run(
        ["git", "commit", "-m", f"OMEGA 12 Auto-Build ({proposal_id}): {str(prop.get('title_ar', ''))[:72]}"],
        cwd=REPO_ROOT, check=True,
    )
    commit_sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO_ROOT, text=True).strip()
    subprocess.run(["git", "push", "-f", "origin", branch], cwd=REPO_ROOT, check=True)

    # 4) Open GitHub PR (trying workflow GITHUB_TOKEN first, then DISPATCH_TOKEN) & notify Gate 2 bound to `commit_sha`
    pr_body = (
        f"## OMEGA 12 FORGE Auto-Built Pull Request (`{proposal_id}`)\n\n"
        f"- **Lab**: `{prop.get('lab')}` | **Proposer**: `{prop.get('proposer_employee_id')}`\n"
        f"- **Discovery Trace**: `{meta.get('discovery_trace_id') or 'N/A'}`\n"
        f"- **Pricing Tier**: `{meta.get('pricing_tier', 'free')}` (`$0.00` auto-spend enforced)\n"
        f"- **IMMUTABLE_KERNEL Guard**: `KERNEL_BOUNDARY_PASS`\n"
        f"- **Commit SHA Bound to Gate 2**: `{commit_sha}`\n"
    )
    pr_number, pr_token_used = _open_or_find_pr(
        repo,
        branch,
        f"[OMEGA 12 FORGE] {proposal_id}: {str(prop.get('title_ar', ''))[:80]}",
        pr_body,
        [("GITHUB_TOKEN", gh_builtin), ("DISPATCH_TOKEN", gh_dispatch)],
    )

    g2_res = _http_json(
        f"{base_url}/api/omega-control",
        {
            "action": "forge_attach_pr_and_notify_gate2",
            "proposal_id": proposal_id,
            "pr_number": pr_number,
            "commit_sha": commit_sha,
            "ci_status": "GREEN",
            "vision_score": None,
        },
        bridge_headers,
    )
    print("::notice title=OMEGA12_AUTO_BUILDER_RECEIPTS::" + json.dumps({
        "ok": True,
        "proposal_id": proposal_id,
        "branch": branch,
        "pr_number": pr_number,
        "pr_token_used": pr_token_used,
        "commit_sha": commit_sha,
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
