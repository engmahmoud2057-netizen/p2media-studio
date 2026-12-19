#!/usr/bin/env python3
"""
OMEGA 12 FORGE — Autonomous Multi-PR Epic Decomposer & Independent Review Gate
==============================================================================
Removes single-file / small-connector scope limits inside Auto-Builder so OMEGA
employees can invent and build ANY tool or full engine regardless of size inside
`forge/` and `studio/` by breaking large inventions into sequential tested PR
milestones — each with real execution proof, independent review (never self-
approving), IMMUTABLE_KERNEL enforcement, and SHA-bound Founder Gate 2 approval.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import re
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
KERNEL_PATH = REPO_ROOT / "forge" / "IMMUTABLE_KERNEL.json"

SECRET_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z_-]{25,}"),
    re.compile(r"sk-or-v1-[a-f0-9]{32,}"),
    re.compile(r"(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}"),
    re.compile(r"ya29\.[0-9A-Za-z_-]{20,}"),
]

FORBIDDEN_CODE_PATTERNS = [
    (re.compile(r"auto_spend_allowed\s*[:=]\s*(?:true|True)"), "AUTO_SPEND_LOCK_BREACH"),
    (re.compile(r"POLICY_NO_ANIMATE_BEINGS_FORBIDDEN"), "DEPRECATED_ANIMATE_BEINGS_POLICY_REINTRODUCED"),
    (re.compile(r"quran_tts_allowed\s*[:=]\s*(?:true|True)"), "QURAN_TTS_POLICY_BREACH"),
]


def load_immutable_kernel(kernel_path: Path = KERNEL_PATH) -> dict[str, Any]:
    return json.loads(kernel_path.read_text(encoding="utf-8"))


def normalize_repo_path(rel_path: str) -> str:
    return str(rel_path or "").replace("\\", "/").lstrip("./").strip()


def validate_forge_invention_path(rel_path: str, kernel: dict[str, Any] | None = None) -> tuple[bool, str]:
    """Fail-closed path validator enforcing IMMUTABLE_KERNEL outside generated code."""
    k = kernel or load_immutable_kernel()
    norm = normalize_repo_path(rel_path)
    if not norm or norm.startswith("/") or ".." in norm.split("/"):
        return False, "INVALID_OR_TRAVERSAL_PATH"

    for pref in k.get("protected_path_prefixes") or []:
        p = normalize_repo_path(pref)
        if (p.endswith("/") and norm.startswith(p)) or norm == p:
            return False, f"FORGE_IMMUTABLE_KERNEL_VIOLATION:{pref}"

    allowed = k.get("allowed_forge_invention_prefixes") or []
    if not any((normalize_repo_path(a).endswith("/") and norm.startswith(normalize_repo_path(a))) or norm.startswith(normalize_repo_path(a)) for a in allowed):
        return False, "FORGE_PR_OUTSIDE_ALLOWED_SCOPE"

    if not norm.endswith((".mjs", ".js", ".py", ".json", ".css", ".html")):
        return False, "UNSUPPORTED_FILE_EXTENSION"

    return True, "ALLOWED"


def _safe_slug(text: str) -> str:
    return re.sub(r"[^a-z0-9_]+", "_", str(text or "").lower()).strip("_") or "invention"


def _extract_target_files_from_spec(proposal: dict[str, Any], meta: dict[str, Any], kernel: dict[str, Any]) -> list[str]:
    candidates: list[str] = []
    if isinstance(meta.get("target_files"), list):
        candidates.extend(str(p).strip() for p in meta["target_files"] if str(p).strip())
    if isinstance(meta.get("target_file_path"), str) and meta["target_file_path"].strip():
        candidates.append(meta["target_file_path"].strip())

    plan_blob = f"{meta.get('implementation_plan_ar', '')} {proposal.get('summary_ar', '')}"
    for m in re.finditer(r"\b((?:forge|studio)/[A-Za-z0-9_./-]+\.(?:mjs|py|js))\b", plan_blob):
        path_hit = m.group(1)
        if "/tests/" not in path_hit and not path_hit.endswith(".test.mjs"):
            candidates.append(path_hit)

    deduped: list[str] = []
    seen: set[str] = set()
    for c in candidates:
        norm = normalize_repo_path(c)
        ok, _ = validate_forge_invention_path(norm, kernel)
        if ok and norm not in seen:
            seen.add(norm)
            deduped.append(norm)

    if not deduped:
        slug = _safe_slug(proposal.get("id", "auto"))
        lab = str(proposal.get("lab", "intelligence")).lower()
        folder = "forge/directors" if lab == "cinema" else "forge/data_tools"
        deduped.append(f"{folder}/{slug}.mjs")
    return deduped


def _test_path_for_impl_files(slug: str, impl_files: list[str], milestone_idx: int, total_milestones: int) -> list[str]:
    suffix = f"_m{milestone_idx}" if total_milestones > 1 else ""
    has_py = any(p.endswith(".py") for p in impl_files)
    has_js = any(p.endswith((".mjs", ".js")) for p in impl_files)
    tests: list[str] = []
    if has_js or not has_py:
        tests.append(f"tests/omega12_forge_{slug}{suffix}.test.mjs")
    if has_py:
        tests.append(f"tests/test_omega12_forge_{slug}{suffix}.py")
    return tests


def decompose_invention_into_milestones(
    proposal: dict[str, Any],
    meta: dict[str, Any] | None = None,
    kernel: dict[str, Any] | None = None,
    max_files_per_pr: int = 2,
) -> dict[str, Any]:
    """
    Autonomous Multi-PR Epic Decomposer:
      - Accepts ANY size invention inside `forge/` & `studio/` (tools, connectors, full engines).
      - Small inventions (<= max_files_per_pr and not epic) -> 1 focused PR milestone.
      - Large / multi-subsystem inventions -> sequential tested PR milestones (M1..Mk),
        each strictly validated against IMMUTABLE_KERNEL and bound to its own Gate 2 SHA.
    """
    k = kernel or load_immutable_kernel()
    m = meta if isinstance(meta, dict) else (proposal.get("metadata") if isinstance(proposal.get("metadata"), dict) else {})
    pid = str(proposal.get("id") or "FRG-PRP-UNKNOWN")
    slug = _safe_slug(pid)
    epic_id = f"EPIC-{slug.upper()}"

    # 1) Honor explicit structured epic_milestones if proposed by employees (re-validating every path!)
    raw_explicit = m.get("epic_milestones")
    if isinstance(raw_explicit, list) and len(raw_explicit) > 0:
        milestones: list[dict[str, Any]] = []
        rejected_paths: list[dict[str, str]] = []
        total = len(raw_explicit)
        for idx, item in enumerate(raw_explicit, start=1):
            raw_files = [normalize_repo_path(p) for p in (item.get("scope_files") or []) if str(p).strip()]
            valid_files: list[str] = []
            for rf in raw_files:
                ok, reason = validate_forge_invention_path(rf, k)
                if ok:
                    valid_files.append(rf)
                else:
                    rejected_paths.append({"path": rf, "reason": reason})
            if not valid_files:
                continue
            test_files = _test_path_for_impl_files(slug, valid_files, idx, total)
            milestones.append({
                "milestone_index": idx,
                "total_milestones": total,
                "title": str(item.get("title") or f"Milestone {idx}/{total}").slice(0, 100) if hasattr(str, "slice") else str(item.get("title") or f"Milestone {idx}/{total}")[:100],
                "branch": f"feat/omega-auto-{slug}" if total == 1 else f"feat/omega-auto-{slug}-m{idx}",
                "scope_files": valid_files,
                "test_files": test_files,
                "depends_on_milestone": idx - 1 if idx > 1 else None,
                "gate2_required": True,
                "requires_real_execution_proof": True,
            })
        if rejected_paths:
            return {
                "ok": False,
                "code": "EPIC_CONTAINS_FORBIDDEN_KERNEL_PATHS",
                "epic_id": epic_id,
                "rejected_paths": rejected_paths,
            }
        if milestones:
            # Re-index cleanly in case an empty entry was skipped
            for i, ms in enumerate(milestones, start=1):
                ms["milestone_index"] = i
                ms["total_milestones"] = len(milestones)
                ms["depends_on_milestone"] = i - 1 if i > 1 else None
                ms["branch"] = f"feat/omega-auto-{slug}" if len(milestones) == 1 else f"feat/omega-auto-{slug}-m{i}"
            return {
                "ok": True,
                "is_epic": len(milestones) > 1,
                "epic_id": epic_id,
                "proposal_id": pid,
                "total_milestones": len(milestones),
                "milestones": milestones,
                "kernel_protected_respected": True,
                "founder_gate2_per_milestone_required": True,
            }

    # 2) Automatic decomposition from target_files / implementation plan
    all_impl_files = _extract_target_files_from_spec(proposal, m, k)
    # Check if raw requested target_files attempted to touch protected IMMUTABLE_KERNEL paths -> fail closed!
    if isinstance(m.get("target_files"), list):
        rejected_paths = []
        for raw_p in m["target_files"]:
            ok, reason = validate_forge_invention_path(str(raw_p), k)
            if not ok:
                rejected_paths.append({"path": str(raw_p), "reason": reason})
        if rejected_paths:
            return {
                "ok": False,
                "code": "EPIC_CONTAINS_FORBIDDEN_KERNEL_PATHS",
                "epic_id": epic_id,
                "rejected_paths": rejected_paths,
            }

    chunk_size = max(1, int(max_files_per_pr))
    chunks = [all_impl_files[i:i + chunk_size] for i in range(0, len(all_impl_files), chunk_size)]
    total = len(chunks)
    stage_titles = [
        "Core Architecture, Contracts & Deterministic Engine",
        "Pipeline Adapters, Processing & Integration",
        "End-to-End Orchestration, QA & Verification",
    ]
    milestones = []
    for idx, chunk in enumerate(chunks, start=1):
        title_label = stage_titles[min(idx - 1, len(stage_titles) - 1)] if total > 1 else str(proposal.get("title_ar") or "Single-Milestone Invention")[:90]
        milestones.append({
            "milestone_index": idx,
            "total_milestones": total,
            "title": title_label,
            "branch": f"feat/omega-auto-{slug}" if total == 1 else f"feat/omega-auto-{slug}-m{idx}",
            "scope_files": chunk,
            "test_files": _test_path_for_impl_files(slug, chunk, idx, total),
            "depends_on_milestone": idx - 1 if idx > 1 else None,
            "gate2_required": True,
            "requires_real_execution_proof": True,
        })

    return {
        "ok": True,
        "is_epic": total > 1,
        "epic_id": epic_id,
        "proposal_id": pid,
        "total_milestones": total,
        "milestones": milestones,
        "kernel_protected_respected": True,
        "founder_gate2_per_milestone_required": True,
    }


def _check_behavior(files):
    """Run base-owned contracts against exact candidate bytes, never the proposed tests."""
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp).resolve()
        (root / "tests").mkdir()
        commands = []
        for entry in files:
            path = entry["path"]
            if path.startswith("tests/") or path == "forge/registry.json":
                continue
            if path != normalize_repo_path(path) or not validate_forge_invention_path(path)[0] or ".." in Path(path).parts:
                return "UNTRUSTED_PATH:" + path
            source = root / path
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_text(entry["content"], encoding="utf-8")
            name = Path(path).stem
            python = path.endswith(".py")
            test = "test_contract_" + name + ".py" if python else "contract_" + name + ".test.mjs"
            contract = REPO_ROOT / "tests" / test
            if not contract.is_file():
                return "INDEPENDENT_CONTRACT_MISSING:" + path
            local = root / "tests" / test
            local.write_bytes(contract.read_bytes())
            commands.append((path, [sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", test]
                             if python else ["node", "--permission", "--allow-fs-read=" + str(root), "--test-reporter=tap", str(local)]))
        for path, cmd in commands:
            try:
                proc = subprocess.run(cmd, cwd=root, env={"PATH": os.environ["PATH"]},
                                      timeout=30, capture_output=True, text=True)
            except (OSError, subprocess.TimeoutExpired):
                return "CONTRACT_EXECUTION_FAILED:" + path
            output = proc.stdout + proc.stderr
            if proc.returncode or not re.search(r"(?m)^(?:# pass [1-9]|Ran [1-9])", output):
                return "BEHAVIOR_NOT_PROVEN:" + path
    return None


def run_independent_code_review(
    proposal: dict[str, Any],
    generated_files: list[dict[str, str]],
    test_results: dict[str, Any],
    kernel_check: dict[str, Any],
) -> dict[str, Any]:
    """
    Independent Review Gate (NEVER self-approving):
      - Assigns reviewer distinct from `proposer_employee_id`.
      - Rejects kernel violations, secrets, paid-spend breaches, deprecated policies,
        failed tests, or empty stub-only scaffolds lacking real functional exports.
    """
    proposer = str(proposal.get("proposer_employee_id") or "").strip()
    reviewer = "AGT-11" if proposer == "AGT-14" else "AGT-14"
    findings: list[str] = []

    if not proposer:
        findings.append("MISSING_PROPOSER")
    if proposer == reviewer:
        findings.append("SELF_REVIEW_FORBIDDEN")
    if not kernel_check.get("ok"):
        findings.append(f"KERNEL_CHECK_FAILED:{kernel_check.get('verdict')}")
    if not test_results.get("passed"):
        findings.append(f"TESTS_NOT_PASSING:{test_results.get('summary', 'failed')}")

    functional_exports_found = 0
    for gf in generated_files:
        rel_path = str(gf.get("path") or "")
        content = str(gf.get("content") or "")
        if not content.strip():
            findings.append(f"EMPTY_FILE:{rel_path}")
            continue
        for sp in SECRET_PATTERNS:
            if sp.search(content):
                findings.append(f"CREDENTIAL_LEAK_DETECTED:{rel_path}")
        for pat, code in FORBIDDEN_CODE_PATTERNS:
            if pat.search(content):
                findings.append(f"{code}:{rel_path}")
        if not rel_path.startswith("tests/") and rel_path != "forge/registry.json":
            # Verify genuine functional implementation (not just a trivial placeholder stub)
            fn_matches = re.findall(r"(?:export\s+(?:async\s+)?function\s+\w+|def\s+[a-zA-Z_]\w*\s*\()", content)
            non_stub_fns = [f for f in fn_matches if "evaluateModuleReadiness" not in f]
            functional_exports_found += len(non_stub_fns)

    if functional_exports_found == 0:
        findings.append("SCAFFOLD_ONLY_NO_FUNCTIONAL_EXPORTS")

    if not findings:
        failure = _check_behavior(generated_files)
        if failure:
            findings.append(failure)

    verdict = "PASS" if len(findings) == 0 else "REJECTED"
    return {
        "ok": verdict == "PASS",
        "verdict": verdict,
        "proposer_agent_id": proposer,
        "reviewer_agent_id": reviewer,
        "review_method": "AUTOMATED_BEHAVIOR_CONTRACT",
        "independent_reviewer_verified": False,
        "independent_contract_passed": verdict == "PASS",
        "functional_exports_count": functional_exports_found,
        "findings": findings,
        "summary_ar": (
            f"نجح الفحص الآلي للكود واختبار السلوك المنفصل. دور المراجعة المعيّن {reviewer}."
            if verdict == "PASS"
            else f"رفض الفحص الآلي الكود للأسباب التالية {', '.join(findings[:4])}"
        ),
    }
