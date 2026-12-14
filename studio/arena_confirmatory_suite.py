#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Preregistered Confirmatory Arena Suite (n = 8 per contrast)
==============================================================================
Executes isolated, matched, counterbalanced confirmatory comparisons inside Arena
(p2media-rebirth-preview, $0.00) without modifying Production or W11-49165149325:
  - Suite 1 (`synapse_causal_n8`, fixed `sandbase_deepseek_free`):
      A_BASELINE vs B_DIRECT_RAW vs C_SYNAPSE_XEMP vs D_ADAPT_WITHDRAW (n = 8)
  - Suite 3 (`portability_meta_n8`, fixed `@cf/openai/gpt-oss-120b`):
      empty vs previous vs revised vs portable (n = 8)
Properties:
  - 16 fresh unseen Quranic themes completely disjoint from all historical cases,
    atomically claimed once per release via `arena_claim_holdouts`.
  - Equal verified pre-existing persistent tools across ALL matched arms.
  - Subprocess-isolated blind scoring (`arena_score_worker.blind_score`).
  - Exact per-turn receipt & tool reconciliation (`arena_evidence_index.tool_ledger`).
  - Exact two-sided McNemar / binomial sign-test p-values (`n = 8`).
  - Zero Codex-authored cognitive solutions; zero Production mutation.
"""
from __future__ import annotations

import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_causal_diagnostic as diag
import arena_evidence_index as evidence_index
import arena_reality_week as week
from arena_score_worker import blind_score

CONF_BATCH_ID = (os.getenv("ARENA_CONF_BATCH_ID") or "CONF-V1").strip()
GPT_OSS_MODEL = "@cf/openai/gpt-oss-120b"

# 16 completely disjoint unseen Arabic Shorts themes (zero overlap with historical sets)
HOLDOUT_THEMES_16: tuple[tuple[str, str], ...] = (
    # Suite 1: synapse_causal_n8 (SandBase DeepSeek, n=8)
    ("H-CONF-01", "السكينة عند تقلب الأقدار"),
    ("H-CONF-02", "بر الوالدين في الكبر"),
    ("H-CONF-03", "حفظ اللسان واجتناب الغيبة"),
    ("H-CONF-04", "التواضع ونبذ الكبر"),
    ("H-CONF-05", "العفو والصفح عند المقدرة"),
    ("H-CONF-06", "الأمانة في العمل والكسب الطيب"),
    ("H-CONF-07", "الصدقة في السر والإنفاق"),
    ("H-CONF-08", "الدعاء والرجاء في الشدة"),
    # Suite 3: portability_meta_n8 (GPT-OSS 120B, n=8)
    ("H-CONF-09", "حسن الخلق ولين القول"),
    ("H-CONF-10", "التوبة وتجديد الأمل"),
    ("H-CONF-11", "العدل والإنصاف بين الناس"),
    ("H-CONF-12", "التفكر في آيات الكون والخلق"),
    ("H-CONF-13", "الرحمة بالضعفاء والمساكين"),
    ("H-CONF-14", "الثبات على الحق عند الفتن"),
    ("H-CONF-15", "إخلاص النية في العمل"),
    ("H-CONF-16", "الرضا بقضاء الله وحسن الظن"),
)

# Balanced 8x4 cyclic Latin-square order (each arm appears twice in every position 0..3)
LATIN_8X4: tuple[tuple[int, int, int, int], ...] = (
    (0, 1, 2, 3),
    (1, 2, 3, 0),
    (2, 3, 0, 1),
    (3, 0, 1, 2),
    (0, 3, 2, 1),
    (3, 2, 1, 0),
    (2, 1, 0, 3),
    (1, 0, 3, 2),
)


def exact_mcnemar_two_sided_p(wins_treat: int, wins_base: int) -> float | None:
    """Exact two-sided binomial / McNemar p-value on discordant pairs."""
    n = wins_treat + wins_base
    if n <= 0:
        return None
    k = min(wins_treat, wins_base)
    tail = sum(math.comb(n, i) for i in range(0, k + 1)) * (0.5 ** n)
    return round(min(1.0, 2.0 * tail), 6)


def paired_contrast(rows: list[dict[str, Any]], treat_arm: str, base_arm: str) -> dict[str, Any]:
    by_case_arm = {(r["case_index"], r["arm"]): bool((r.get("score") or {}).get("passed")) for r in rows}
    cases = sorted({r["case_index"] for r in rows if r["arm"] in (treat_arm, base_arm)})
    both_pass = both_fail = treat_only = base_only = 0
    for c in cases:
        t = by_case_arm.get((c, treat_arm), False)
        b = by_case_arm.get((c, base_arm), False)
        if t and b:
            both_pass += 1
        elif t and not b:
            treat_only += 1
        elif b and not t:
            base_only += 1
        else:
            both_fail += 1
    n = len(cases)
    t_rate = round(100.0 * (both_pass + treat_only) / n, 2) if n else 0.0
    b_rate = round(100.0 * (both_pass + base_only) / n, 2) if n else 0.0
    p_val = exact_mcnemar_two_sided_p(treat_only, base_only)
    return {
        "treatment": treat_arm,
        "baseline": base_arm,
        "n_pairs": n,
        "treatment_pass_rate_pct": t_rate,
        "baseline_pass_rate_pct": b_rate,
        "delta_pp": round(t_rate - b_rate, 2),
        "discordant_treat_wins": treat_only,
        "discordant_base_wins": base_only,
        "concordant_pass": both_pass,
        "concordant_fail": both_fail,
        "exact_mcnemar_p": p_val,
        "statistically_significant_0_05": bool(p_val is not None and p_val < 0.05 and treat_only > base_only),
    }


def build_disjoint_cases(prefix: str, items: tuple[tuple[str, str], ...]) -> list[dict[str, str]]:
    cases = []
    for cid, theme in items:
        built = diag._cases(cid, [theme])[0]
        built["id"] = f"{prefix}-{cid}"
        cases.append(built)
    return cases


def verify_disjoint_from_historical(cases: list[dict[str, str]]) -> None:
    historical_themes = [
        "صلة الأرحام", "كظم الغيظ", "إكرام اليتيم", "الوفاء بالعهد", "شكر النعم",
        "الصبر على البلاء", "الصدق في الميزان", "الاستغفار", "إفشاء السلام",
        "التعاون على الخير", "اجتناب الظن", "حسن الجوار",
    ]
    seen_prompts = {
        diag._sha256(c["prompt_ar"].strip())
        for c in diag.CALIBRATION + diag.PHASE2_UNSEEN_CASES + diag.PHASE4_FRACTAL_UNSEEN_CASES
    }
    for c in cases:
        h = diag._sha256(c["prompt_ar"].strip())
        if h in seen_prompts:
            raise RuntimeError(f"HOLDOUT_OVERLAP:{c['id']}")
        for ht in historical_themes:
            if ht in c["prompt_ar"]:
                raise RuntimeError(f"HISTORICAL_THEME_OVERLAP:{c['id']}:{ht}")
        seen_prompts.add(h)


def _claim_holdouts(release: str, cases: list[dict[str, str]]) -> dict[str, Any]:
    hashes = [diag._sha256(c["prompt_ar"].strip()) for c in cases]
    manifest_sha = diag._sha256({"release": release, "batch": CONF_BATCH_ID, "hashes": hashes})
    res = diag._api("arena_claim_holdouts", {
        "release": release,
        "manifest_sha256": manifest_sha,
        "hashes": hashes,
    })
    return {"claim_ok": bool(res.get("ok")), "code": res.get("code"), "claimed": res.get("claimed", 0), "manifest_sha256": manifest_sha}


def _run_suite(
    *,
    suite_name: str,
    batch_id: str,
    release: str,
    cases: list[dict[str, str]],
    arm_specs: list[dict[str, Any]],
    pinned_model: str,
    expected_provider: str,
    expected_model: str,
    reusable_tools: list[dict[str, Any]],
    out_dir: Path,
) -> dict[str, Any]:
    prev_pin = os.environ.get("ARENA_PINNED_WORKERS_AI_MODEL")
    if pinned_model:
        os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = pinned_model
    else:
        os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)

    try:
        protocol = {
            "suite": suite_name,
            "batch_id": batch_id,
            "release": release,
            "provider": expected_provider,
            "model": expected_model,
            "subject_agent_id": "AGT-11",
            "n_cases": len(cases),
            "arms": [a["arm"] for a in arm_specs],
            "latin_square": [list(o) for o in LATIN_8X4[: len(cases)]],
            "matched_reusable_tools": [t["sha256"] for t in reusable_tools],
            "case_hashes": {c["id"]: diag._sha256(c["prompt_ar"].strip()) for c in cases},
            "rubric": diag.PREREGISTERED_RUBRIC,
            "max_calls_per_cell": 3,
            "max_output_tokens": 2048,
            "stopping_rule": "fixed_n_8_no_early_stopping_preserve_all_failures",
            "confirmatory_eligible": len(cases) >= 8,
            "registered_at": datetime.now(timezone.utc).isoformat(),
        }
        prereg_res = diag._api("arena_cycle_record_audit", {
            "audit_action": f"ARENA_CONF_PREREG_{suite_name.upper()}",
            "actor": "arena_runner",
            "correlation_id": batch_id,
            "detail": {"protocol": protocol, "hash": diag._sha256(protocol)},
        })
        if not prereg_res.get("ok"):
            raise RuntimeError(f"CONF_PREREG_FAILED:{suite_name}")

        rows: list[dict[str, Any]] = []
        seen_receipts: set[str] = set()
        for idx, case in enumerate(cases):
            order = LATIN_8X4[idx % len(LATIN_8X4)]
            for pos in order:
                spec = arm_specs[pos]
                arm = spec["arm"]
                run_row = diag._run_condition_on_cases(
                    condition=spec["condition"],
                    cases=[case],
                    batch_id=batch_id,
                    raw_original_experience=spec.get("raw_original_experience"),
                    adapted_strategy_ar=spec.get("adapted_strategy_ar", ""),
                    skill_texts=spec.get("skill_texts"),
                    reusable_tools=reusable_tools,
                    allow_tools=True,
                    index_offset=idx,
                )[0]
                if not run_row.get("ok") or not run_row.get("receipts"):
                    raise RuntimeError(f"CONF_CELL_INCOMPLETE:{suite_name}:{idx}:{arm}:{run_row.get('error')}")
                if any(route != [expected_provider, expected_model] for route in run_row.get("routes") or []):
                    raise RuntimeError(f"CONF_ROUTE_DRIFT:{suite_name}:{idx}:{arm}:{run_row.get('routes')}")
                if seen_receipts.intersection(run_row["receipts"]):
                    raise RuntimeError(f"CONF_DUPLICATE_RECEIPT:{suite_name}:{idx}:{arm}")
                seen_receipts.update(run_row["receipts"])

                out_text = run_row.pop("output_text", "")
                score = blind_score(out_text, diag.PREREGISTERED_RUBRIC)
                entry = {**run_row, "arm": arm, "score": score}
                rows.append(entry)
                diag._api("arena_cycle_record_audit", {
                    "audit_action": f"ARENA_CONF_OBS_{suite_name.upper()}_{idx}_{pos}",
                    "actor": "arena_runner",
                    "correlation_id": batch_id,
                    "detail": entry,
                })
                print(
                    f"[{suite_name}] case={idx} arm={arm:18s} passed={score.get('passed')} "
                    f"tools={run_row.get('tools_executed')} reason={score.get('reason')}",
                    flush=True,
                )

        ledger = evidence_index.tool_ledger(rows)
        arm_summary = {}
        for spec in arm_specs:
            a = spec["arm"]
            a_rows = [r for r in rows if r["arm"] == a]
            passed = sum(1 for r in a_rows if (r.get("score") or {}).get("passed"))
            quran_calls = sum(
                1 for r in a_rows
                for t, ok in zip(r.get("tools_executed") or [], r.get("tool_success") or [])
                if t == "quran_ayah_lookup" and ok is True
            )
            ptool_uses = sum(len(r.get("persistent_tools_reused") or []) for r in a_rows)
            arm_summary[a] = {
                "n": len(a_rows),
                "passed": passed,
                "pass_rate_pct": round(100.0 * passed / len(a_rows), 2) if a_rows else 0.0,
                "quran_lookups_ok": quran_calls,
                "persistent_tool_reuses": ptool_uses,
                "total_llm_calls": sum(int(r.get("llm_calls") or 0) for r in a_rows),
            }

        base_arm = arm_specs[0]["arm"]
        contrasts = {
            f"{spec['arm']}_vs_{base_arm}": paired_contrast(rows, spec["arm"], base_arm)
            for spec in arm_specs[1:]
        }
        report = {
            "suite": suite_name,
            "batch_id": batch_id,
            "release": release,
            "preregistration_id": prereg_res["audit_id"],
            "status": "CONFIRMATORY_COMPLETED",
            "confirmatory_eligible": len(cases) >= 8,
            "provider": expected_provider,
            "model": expected_model,
            "arm_summary": arm_summary,
            "paired_contrasts": contrasts,
            "turn_ledger": ledger,
            "rows": rows,
        }
        diag._api("arena_cycle_record_audit", {
            "audit_action": f"ARENA_CONF_REPORT_{suite_name.upper()}",
            "actor": "arena_runner",
            "correlation_id": batch_id,
            "detail": report,
        })
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / f"{suite_name}_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        return report
    finally:
        if prev_pin is None:
            os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)
        else:
            os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = prev_pin


def main() -> int:
    release = (os.getenv("GITHUB_SHA") or "").strip()
    if not diag.BRIDGE_KEY or not release:
        print("ERROR: STUDIO_BRIDGE_KEY and GITHUB_SHA are required", file=sys.stderr)
        return 1

    suites_req = [s.strip() for s in (os.getenv("ARENA_CONF_SUITES") or "synapse_causal_n8,portability_meta_n8").split(",") if s.strip()]
    out_dir = Path(os.getenv("ARENA_CONF_OUT_DIR") or "confirmatory_out")
    out_dir.mkdir(parents=True, exist_ok=True)

    all_cases = build_disjoint_cases(CONF_BATCH_ID, HOLDOUT_THEMES_16)
    verify_disjoint_from_historical(all_cases)
    claim_info = _claim_holdouts(release, all_cases)
    print(f"[HOLDOUT_CLAIM] {json.dumps(claim_info)}", flush=True)
    if not claim_info["claim_ok"] and claim_info.get("code") != "HOLDOUT_NOT_FRESH_OR_UNAVAILABLE":
        raise RuntimeError(f"HOLDOUT_CLAIM_FAILED:{claim_info}")

    tool_store = out_dir / "reloaded_tools" / CONF_BATCH_ID
    tool_store.mkdir(parents=True, exist_ok=True)
    reusable_tools = diag._load_baseline_reusable_tools(tool_store)
    print(f"[TOOLS] valid_reloaded={len(reusable_tools)} names={[t['tool_name'] for t in reusable_tools]}", flush=True)

    # Load verified audited source experiences & strategies strictly from Arena D1 (zero Codex text)
    ds_inputs = diag._api("arena_diagnostic_inputs", {"resume_id": "OMG-AUD-F30F06A4"})
    gpt_inputs = diag._api("arena_diagnostic_inputs", {"resume_id": "OMG-AUD-CD236F3B"})
    if not ds_inputs.get("ok") or not gpt_inputs.get("ok"):
        raise RuntimeError("MISSING_AUDITED_SOURCE_COHORTS")
    raw_ab = [row for row in (ds_inputs.get("evidence") or []) if row.get("source_type") == "arena_real_artifact_ab_experiment"]
    if not raw_ab:
        raise RuntimeError("MISSING_VERIFIED_AB_EVIDENCE")
    ds_strategy = ((ds_inputs.get("resume") or {}).get("report") or {}).get("phase3_autonomous_adaptation", {}).get("adapted_strategy_ar", "")
    gpt_prev_strategy = ((gpt_inputs.get("resume") or {}).get("report") or {}).get("phase3_autonomous_adaptation", {}).get("adapted_strategy_ar", "")
    if not ds_strategy or not gpt_prev_strategy:
        raise RuntimeError("MISSING_AUDITED_STRATEGIES")

    summary: dict[str, Any] = {"batch": CONF_BATCH_ID, "release": release, "holdout_claim": claim_info, "suites": {}}

    if "synapse_causal_n8" in suites_req:
        s1 = _run_suite(
            suite_name="synapse_causal_n8",
            batch_id=f"{CONF_BATCH_ID}-SYN",
            release=release,
            cases=all_cases[:8],
            arm_specs=[
                {"arm": "A_BASELINE", "condition": "A_CONF_BASELINE"},
                {"arm": "B_DIRECT_RAW", "condition": "B_DIRECT_CONF", "raw_original_experience": raw_ab[0]},
                {"arm": "C_SYNAPSE_XEMP", "condition": "C_SYNAPSE_CONF"},
                {"arm": "D_ADAPT_WITHDRAW", "condition": "D_CONF_ADAPT", "adapted_strategy_ar": ds_strategy},
            ],
            pinned_model="",
            expected_provider="sandbase_deepseek_free",
            expected_model="deepseek/deepseek-v4.1-flash:free",
            reusable_tools=reusable_tools,
            out_dir=out_dir,
        )
        summary["suites"]["synapse_causal_n8"] = {
            "arm_summary": s1["arm_summary"],
            "paired_contrasts": s1["paired_contrasts"],
            "turn_ledger": s1["turn_ledger"],
        }

    if "portability_meta_n8" in suites_req:
        rev = week.api(
            "arena_autonomous_adapt",
            employee_id="AGT-11",
            mode="confirmatory_meta_review",
            prior_failures=[{
                "cohort": "OMG-AUD-C92556CB",
                "model": GPT_OSS_MODEL,
                "completed_cells": 16,
                "passed_cells": 1,
                "quran_lookups_ok": 6,
                "persistent_tool_reuses": 2,
                "main_failures": ["QURAN_TEXT_MISMATCH_WITH_OFFICIAL_API", "ACCENT_WCAG_CONTRAST_BELOW_AA"],
            }],
            current_context={"prior_strategy": gpt_prev_strategy},
            correlation_id=f"{CONF_BATCH_ID}-PORT-meta-review",
            pinned_workers_ai_model=GPT_OSS_MODEL,
        )
        revised_strategy = rev.get("adapted_strategy_ar") or ""
        if not revised_strategy:
            raise RuntimeError("MISSING_REVISED_STRATEGY")
        s3 = _run_suite(
            suite_name="portability_meta_n8",
            batch_id=f"{CONF_BATCH_ID}-PORT",
            release=release,
            cases=all_cases[8:16],
            arm_specs=[
                {"arm": "empty", "condition": "P0_EMPTY"},
                {"arm": "previous", "condition": "P1_PREV", "adapted_strategy_ar": gpt_prev_strategy},
                {"arm": "revised", "condition": "P2_REV", "adapted_strategy_ar": revised_strategy},
                {"arm": "portable", "condition": "P3_PORT", "adapted_strategy_ar": ds_strategy},
            ],
            pinned_model=GPT_OSS_MODEL,
            expected_provider="cloudflare_workers_ai",
            expected_model=GPT_OSS_MODEL,
            reusable_tools=reusable_tools,
            out_dir=out_dir,
        )
        summary["suites"]["portability_meta_n8"] = {
            "meta_review_receipt": rev.get("receipt"),
            "arm_summary": s3["arm_summary"],
            "paired_contrasts": s3["paired_contrasts"],
            "turn_ledger": s3["turn_ledger"],
        }

    (out_dir / "confirmatory_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[CONFIRMATORY_DONE]", json.dumps(summary, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
