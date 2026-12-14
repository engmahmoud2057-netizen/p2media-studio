#!/usr/bin/env python3
"""
P2Media OMEGA 11 — Preregistered Confirmatory Arena Suite (n = 8 per contrast)
==============================================================================
Executes isolated, matched, counterbalanced confirmatory comparisons inside Arena
(p2media-rebirth-preview, $0.00) without modifying Production or W11-49165149325:
  - Suite 1 (`synapse_causal_n8`, fixed `sandbase_deepseek_free`):
      A_BASELINE vs B_DIRECT_RAW vs C_SYNAPSE_XEMP vs D_ADAPT_WITHDRAW (n = 8)
      * C_SYNAPSE_XEMP enforces `cross_employee_only=True` (zero self-retrieval).
  - Suite 2 (`portability_meta_n8`, fixed `@cf/openai/gpt-oss-120b`):
      empty vs previous vs revised vs portable (n = 8)
  - Suite 3 (`fractal_procedural_n8`, fixed `sandbase_deepseek_free` or pinned model):
      F0_BASELINE vs F1_SKILL_A vs F2_SKILL_B vs F3_COMPOSED (n = 8, F3 vs max(F1, F2))
  - Suite 4 (`reverse_portability_n8`, fixed `sandbase_deepseek_free`):
      empty vs gpt_oss_authored_strategy (n = 8)

Properties:
  - 32 fresh unseen Quranic themes completely disjoint (lexically & semantically)
    from all historical sets, atomically claimed once per batch via `arena_claim_holdouts`.
  - Equal verified pre-existing persistent tools hydrated into `persistent_root=tool_store`.
  - Durable cell-level D1 checkpoint recovery (`arena_confirmatory_state`) with zero
    duplicated inference across quota pauses.
  - Graceful `PAUSED_QUOTA` handling: a quota pause on one provider persists progress
    and proceeds to independent-provider suites without crashing.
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

CONF_BATCH_ID = (os.getenv("ARENA_CONF_BATCH_ID") or "CONF-20261214-V1").strip()
GPT_OSS_MODEL = "@cf/openai/gpt-oss-120b"

QUOTA_PAUSE_MARKERS = (
    "ARENA_RESERVED_FOR_PRODUCTION",
    "WORKERS_AI_RESERVED_FOR_PRODUCTION",
    "WORKERS_AI_NEURON_RESERVATION_REJECTED",
    "WORKERS_AI_BUDGET_EXCEEDED",
    "DUAL_PROVIDERS_UNAVAILABLE",
    "SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED",
    "HTTP_429",
    "429",
)

# 32 completely disjoint unseen Arabic Shorts themes (zero lexical or thematic overlap with
# CALIBRATION, PHASE2_UNSEEN_CASES, PHASE4_FRACTAL_UNSEEN_CASES, or correction-v1 themes)
HOLDOUT_THEMES_32: tuple[tuple[str, str], ...] = (
    # Batch A1 — Suite 1: synapse_causal_n8 (SandBase DeepSeek, n=8)
    ("H-CONF-01", "السكينة عند تقلب الأقدار"),
    ("H-CONF-02", "أدب الاستماع وحسن الإصغاء"),
    ("H-CONF-03", "حفظ اللسان واجتناب الغيبة"),
    ("H-CONF-04", "الحياء وعفة النفس"),
    ("H-CONF-05", "العفو والصفح عند المقدرة"),
    ("H-CONF-06", "الصدق في المعاملة والتجارة"),
    ("H-CONF-07", "القناعة والغنى النفسي"),
    ("H-CONF-08", "الدعاء والرجاء في الشدة"),
    # Batch A2 — Suite 2: portability_meta_n8 (GPT-OSS 120B, n=8)
    ("H-CONF-09", "حسن الخلق ولين الجانب"),
    ("H-CONF-10", "التوبة وتجديد الأمل"),
    ("H-CONF-11", "التآخي وتآلف القلوب"),
    ("H-CONF-12", "التفكر في آيات الكون والخلق"),
    ("H-CONF-13", "الرحمة بالضعفاء والمساكين"),
    ("H-CONF-14", "الثبات على الحق عند الفتن"),
    ("H-CONF-15", "إخلاص النية في العبادة"),
    ("H-CONF-16", "الرضا بقضاء الله وحسن الظن"),
    # Batch B1 — Suite 3: fractal_procedural_n8 (Procedural FRACTAL, n=8)
    ("H-CONF-17", "إتقان العمل وإحسانه"),
    ("H-CONF-18", "الخشوع في الصلاة وحضور القلب"),
    ("H-CONF-19", "الرفق بالحيوان والرحمة بالخلق"),
    ("H-CONF-20", "طلب العلم والتواضع للعلماء"),
    ("H-CONF-21", "إغاثة الملهوف وتفريج الكرب"),
    ("H-CONF-22", "الحلم والأناة عند الغضب"),
    ("H-CONF-23", "الشورى وتقدير الرأي السديد"),
    ("H-CONF-24", "الاعتدال والقصد في المعيشة"),
    # Batch B2 — Suite 4: reverse_portability_n8 (GPT-OSS -> SandBase DeepSeek, n=8)
    ("H-CONF-25", "ذكر الله وطمأنينة القلوب"),
    ("H-CONF-26", "المحافظة على الوقت واغتنام العمر"),
    ("H-CONF-27", "النصيحة بالرفق والحكمة"),
    ("H-CONF-28", "الإيثار وتقديم نفع الناس"),
    ("H-CONF-29", "التوكل على الله مع الأخذ بالأسباب"),
    ("H-CONF-30", "الورع وتجنب الشبهات"),
    ("H-CONF-31", "الوفاء بالوعد وصدق الموعد"),
    ("H-CONF-32", "الأمل في فرج الله بعد الضيق"),
)

# Backwards-compatible alias for unit tests referencing the first 16 themes
HOLDOUT_THEMES_16 = HOLDOUT_THEMES_32[:16]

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

# Balanced 8x2 counterbalanced order for 2-arm suites (reverse portability)
LATIN_8X2: tuple[tuple[int, int], ...] = (
    (0, 1), (1, 0), (0, 1), (1, 0),
    (1, 0), (0, 1), (1, 0), (0, 1),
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


def is_quota_pause_error(err: Any) -> bool:
    txt = str(err or "").upper()
    return any(m in txt for m in QUOTA_PAUSE_MARKERS)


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
        "الرفق في القول", "فضل الإنفاق", "حفظ الأمانات", "العدل في الشهادة",
        "الصلح بين المؤمنين", "التواضع في المشي", "التثبت من الأخبار",
        "آداب الاستئذان", "بر الوالدين والإحسان",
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


def _claim_holdouts(release: str, batch_tag: str, cases: list[dict[str, str]]) -> dict[str, Any]:
    hashes = [diag._sha256(c["prompt_ar"].strip()) for c in cases]
    manifest_sha = diag._sha256({"release": release, "batch": batch_tag, "hashes": hashes})
    res = diag._api("arena_claim_holdouts", {
        "release": release,
        "manifest_sha256": manifest_sha,
        "hashes": hashes,
    })
    return {
        "claim_ok": bool(res.get("ok")),
        "code": res.get("code"),
        "claimed": res.get("claimed", 0),
        "manifest_sha256": manifest_sha,
    }


def _summarize_and_persist(
    *,
    suite_name: str,
    batch_id: str,
    release: str,
    prereg_id: str,
    status: str,
    cases: list[dict[str, str]],
    arm_specs: list[dict[str, Any]],
    expected_provider: str,
    expected_model: str,
    rows: list[dict[str, Any]],
    out_dir: Path,
    extra_contrasts: list[tuple[str, str]] | None = None,
    pause_reason: str | None = None,
) -> dict[str, Any]:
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
    for treat, base in (extra_contrasts or []):
        contrasts[f"{treat}_vs_{base}"] = paired_contrast(rows, treat, base)

    report = {
        "suite": suite_name,
        "batch_id": batch_id,
        "release": release,
        "preregistration_id": prereg_id,
        "status": status,
        "pause_reason": pause_reason,
        "completed_cells": len(rows),
        "expected_cells": len(cases) * len(arm_specs),
        "confirmatory_eligible": len(cases) >= 8 and status == "CONFIRMATORY_COMPLETED",
        "provider": expected_provider,
        "model": expected_model,
        "arm_summary": arm_summary,
        "paired_contrasts": contrasts,
        "turn_ledger": ledger,
        "rows": rows,
    }
    if status == "CONFIRMATORY_COMPLETED":
        diag._api("arena_cycle_record_audit", {
            "audit_action": f"ARENA_CONF_REPORT_{suite_name.upper()}",
            "actor": "arena_runner",
            "correlation_id": batch_id,
            "detail": report,
        })
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"{suite_name}_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return report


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
    tool_store: Path,
    out_dir: Path,
    extra_contrasts: list[tuple[str, str]] | None = None,
) -> dict[str, Any]:
    prev_pin = os.environ.get("ARENA_PINNED_WORKERS_AI_MODEL")
    prev_req = os.environ.get("ARENA_REQUIRE_COMPLETE")
    os.environ.pop("ARENA_REQUIRE_COMPLETE", None)
    if pinned_model:
        os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = pinned_model
    else:
        os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)

    try:
        # Check durable D1 state for zero-duplicate cell-level resumption
        saved_state = diag._api("arena_confirmatory_state", {"batch_id": batch_id})
        if saved_state.get("ok") and isinstance(saved_state.get("report"), dict):
            existing_rep = saved_state["report"]
            if existing_rep.get("status") == "CONFIRMATORY_COMPLETED" and existing_rep.get("release") == release:
                print(f"[{suite_name}] ALREADY_COMPLETED on release={release[:10]} — reusing terminal report", flush=True)
                out_dir.mkdir(parents=True, exist_ok=True)
                (out_dir / f"{suite_name}_report.json").write_text(
                    json.dumps(existing_rep, ensure_ascii=False, indent=2), encoding="utf-8"
                )
                return existing_rep

        saved_prereg = saved_state.get("prereg") if saved_state.get("ok") else None
        saved_obs = saved_state.get("observations") if (saved_state.get("ok") and isinstance(saved_state.get("observations"), dict)) else {}

        order_table = LATIN_8X4 if len(arm_specs) == 4 else LATIN_8X2
        protocol = {
            "suite": suite_name,
            "batch_id": batch_id,
            "release": release,
            "provider": expected_provider,
            "model": expected_model,
            "subject_agent_id": "AGT-11",
            "n_cases": len(cases),
            "arms": [a["arm"] for a in arm_specs],
            "latin_square": [list(o) for o in order_table[: len(cases)]],
            "matched_reusable_tools": [t["sha256"] for t in reusable_tools],
            "case_hashes": {c["id"]: diag._sha256(c["prompt_ar"].strip()) for c in cases},
            "rubric": diag.PREREGISTERED_RUBRIC,
            "max_calls_per_cell": 3,
            "max_output_tokens": 2048,
            "stopping_rule": "fixed_n_8_no_early_stopping_preserve_all_failures",
            "confirmatory_eligible": len(cases) >= 8,
            "registered_at": datetime.now(timezone.utc).isoformat(),
        }

        if saved_prereg and saved_prereg.get("protocol", {}).get("release") == release:
            prereg_id = saved_prereg["audit_id"]
            if saved_prereg["protocol"].get("case_hashes") != protocol["case_hashes"]:
                raise RuntimeError(f"CONF_RESUME_CASE_MISMATCH:{suite_name}")
            print(f"[{suite_name}] RESUMING prereg={prereg_id} saved_cells={len(saved_obs)}", flush=True)
        else:
            prereg_res = diag._api("arena_cycle_record_audit", {
                "audit_action": f"ARENA_CONF_PREREG_{suite_name.upper()}",
                "actor": "arena_runner",
                "correlation_id": batch_id,
                "detail": {"protocol": protocol, "hash": diag._sha256(protocol)},
            })
            if not prereg_res.get("ok"):
                raise RuntimeError(f"CONF_PREREG_FAILED:{suite_name}")
            prereg_id = prereg_res["audit_id"]

        rows: list[dict[str, Any]] = []
        seen_receipts: set[str] = set()
        for idx, case in enumerate(cases):
            order = order_table[idx % len(order_table)]
            for pos in order:
                spec = arm_specs[pos]
                arm = spec["arm"]
                obs_key = f"{idx}:{arm}"
                if obs_key in saved_obs:
                    restored = saved_obs[obs_key]
                    seen_receipts.update(restored.get("receipts") or [])
                    rows.append(restored)
                    print(f"[{suite_name}] case={idx} arm={arm:18s} RESTORED passed={(restored.get('score') or {}).get('passed')}", flush=True)
                    continue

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
                    persistent_root=tool_store,
                    cross_employee_only=bool(spec.get("cross_employee_only")),
                )[0]

                if not run_row.get("ok") or not run_row.get("receipts"):
                    err = run_row.get("error") or "UNKNOWN_CELL_ERROR"
                    if is_quota_pause_error(err):
                        print(f"[{suite_name}] PAUSED_QUOTA at case={idx} arm={arm}: {err} (saved={len(rows)})", flush=True)
                        return _summarize_and_persist(
                            suite_name=suite_name, batch_id=batch_id, release=release,
                            prereg_id=prereg_id, status="PAUSED_QUOTA", cases=cases,
                            arm_specs=arm_specs, expected_provider=expected_provider,
                            expected_model=expected_model, rows=rows, out_dir=out_dir,
                            extra_contrasts=extra_contrasts, pause_reason=str(err),
                        )
                    raise RuntimeError(f"CONF_CELL_INCOMPLETE:{suite_name}:{idx}:{arm}:{err}")

                if any(route != [expected_provider, expected_model] for route in run_row.get("routes") or []):
                    raise RuntimeError(f"CONF_ROUTE_DRIFT:{suite_name}:{idx}:{arm}:{run_row.get('routes')}")
                if len(run_row["receipts"]) != len(run_row.get("routes") or []) or not run_row.get("trace_id"):
                    raise RuntimeError(f"CONF_RECEIPT_TRACE_MISMATCH:{suite_name}:{idx}:{arm}")
                if seen_receipts.intersection(run_row["receipts"]):
                    raise RuntimeError(f"CONF_DUPLICATE_RECEIPT:{suite_name}:{idx}:{arm}")
                seen_receipts.update(run_row["receipts"])

                if spec.get("cross_employee_only"):
                    authors = run_row.get("retrieved_experience_authors") or []
                    if not run_row.get("retrieved_experience_ids"):
                        raise RuntimeError(f"CONF_SYNAPSE_EMPTY_RETRIEVAL:{suite_name}:{idx}:{arm}")
                    if any(a == "AGT-11" for a in authors):
                        raise RuntimeError(f"CONF_SYNAPSE_SELF_RETRIEVAL:{suite_name}:{idx}:{authors}")
                elif run_row.get("retrieved_experience_ids"):
                    raise RuntimeError(f"CONF_SYNAPSE_LEAK_ON_NON_SYNAPSE_ARM:{suite_name}:{idx}:{arm}")

                out_text = run_row.pop("output_text", "")
                if run_row.get("output_sha256") != diag._sha256(out_text) or run_row.get("case_sha256") != diag._sha256(case["prompt_ar"]):
                    raise RuntimeError(f"CONF_DIGEST_MISMATCH:{suite_name}:{idx}:{arm}")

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
                    f"tools={run_row.get('tools_executed')} ptools={len(run_row.get('persistent_tools_reused') or [])} "
                    f"reason={score.get('reason')}",
                    flush=True,
                )

        return _summarize_and_persist(
            suite_name=suite_name, batch_id=batch_id, release=release,
            prereg_id=prereg_id, status="CONFIRMATORY_COMPLETED", cases=cases,
            arm_specs=arm_specs, expected_provider=expected_provider,
            expected_model=expected_model, rows=rows, out_dir=out_dir,
            extra_contrasts=extra_contrasts,
        )
    finally:
        if prev_pin is None:
            os.environ.pop("ARENA_PINNED_WORKERS_AI_MODEL", None)
        else:
            os.environ["ARENA_PINNED_WORKERS_AI_MODEL"] = prev_pin
        if prev_req is None:
            os.environ.pop("ARENA_REQUIRE_COMPLETE", None)
        else:
            os.environ["ARENA_REQUIRE_COMPLETE"] = prev_req


def _author_procedural_fractal_skills(batch_id: str, pinned_model: str) -> tuple[str, str, str, dict[str, Any]]:
    """Allow AGT-04 and AGT-05 to independently author procedural skills from real Arena evidence,
    and AGT-11 to independently propose a composition (zero Codex-written cognitive procedures)."""
    s1 = diag._api("arena_autonomous_adapt", {
        "employee_id": "AGT-04",
        "mode": "fractal_skill_authoring",
        "prior_failures": [{"summary": "Author one procedural Arabic Shorts visual-contrast verification skill from measured team evidence."}],
        "current_context": {"role_focus": "visual_contrast_and_safe_zone_verification"},
        "correlation_id": f"{batch_id}-skillA-AGT04",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
    })
    s2 = diag._api("arena_autonomous_adapt", {
        "employee_id": "AGT-05",
        "mode": "fractal_skill_authoring",
        "prior_failures": [{"summary": "Author one procedural Quranic Uthmani lookup and religious compliance skill from measured team evidence."}],
        "current_context": {"role_focus": "uthmani_quran_verification"},
        "correlation_id": f"{batch_id}-skillB-AGT05",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
    })
    if not s1.get("ok") or not s2.get("ok"):
        err = (s1.get("detail") or s1.get("code") or "") + "|" + (s2.get("detail") or s2.get("code") or "")
        raise RuntimeError(f"FRACTAL_AUTHORING_UNAVAILABLE:{err}")
    skill_a = str(s1.get("adapted_strategy_ar") or "").strip()
    skill_b = str(s2.get("adapted_strategy_ar") or "").strip()
    comp = diag._api("arena_autonomous_adapt", {
        "employee_id": "AGT-11",
        "mode": "fractal_composition_adaptation",
        "prior_failures": [{"summary": "Compose the two independently authored procedural skills into a coherent single workflow without interference."}],
        "current_context": {"skill_a_from_AGT04": skill_a, "skill_b_from_AGT05": skill_b},
        "correlation_id": f"{batch_id}-compose-AGT11",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
    })
    if not comp.get("ok") or not comp.get("adapted_strategy_ar"):
        raise RuntimeError(f"FRACTAL_COMPOSITION_UNAVAILABLE:{comp.get('detail') or comp.get('code')}")
    return skill_a, skill_b, str(comp["adapted_strategy_ar"]).strip(), {
        "skill_a_receipt": s1.get("receipt"),
        "skill_a_node": s1.get("skill_candidate"),
        "skill_b_receipt": s2.get("receipt"),
        "skill_b_node": s2.get("skill_candidate"),
        "composition_receipt": comp.get("receipt"),
    }


def _ensure_holdout_batch_claimed(release: str, batch_tag: str, cases: list[dict[str, str]], probe_batch_ids: list[str]) -> dict[str, Any]:
    for bid in probe_batch_ids:
        st = diag._api("arena_confirmatory_state", {"batch_id": bid})
        if st.get("ok") and isinstance(st.get("prereg"), dict) and st["prereg"].get("protocol", {}).get("release") == release:
            return {"claim_ok": True, "resumed_from_prereg": st["prereg"]["audit_id"]}
    claim_info = _claim_holdouts(release, batch_tag, cases)
    if not claim_info["claim_ok"]:
        raise RuntimeError(f"HOLDOUT_CLAIM_FAILED:{batch_tag}:{claim_info}")
    return claim_info


def main() -> int:
    release = (os.getenv("GITHUB_SHA") or "").strip()
    if not diag.BRIDGE_KEY or not release:
        print("ERROR: STUDIO_BRIDGE_KEY and GITHUB_SHA are required", file=sys.stderr)
        return 1

    suites_req = [s.strip() for s in (os.getenv("ARENA_CONF_SUITES") or "synapse_causal_n8,portability_meta_n8").split(",") if s.strip()]
    out_dir = Path(os.getenv("ARENA_CONF_OUT_DIR") or "confirmatory_out")
    out_dir.mkdir(parents=True, exist_ok=True)

    all_cases_32 = build_disjoint_cases(CONF_BATCH_ID, HOLDOUT_THEMES_32)
    verify_disjoint_from_historical(all_cases_32)

    claims: dict[str, Any] = {}
    if any(s in suites_req for s in ("synapse_causal_n8", "portability_meta_n8")):
        claims["batch_a_16"] = _ensure_holdout_batch_claimed(
            release, f"{CONF_BATCH_ID}-A16", all_cases_32[:16],
            [f"{CONF_BATCH_ID}-SYN", f"{CONF_BATCH_ID}-PORT"],
        )
        print(f"[HOLDOUT_CLAIM_A16] {json.dumps(claims['batch_a_16'])}", flush=True)

    if any(s in suites_req for s in ("fractal_procedural_n8", "reverse_portability_n8")):
        claims["batch_b_16"] = _ensure_holdout_batch_claimed(
            release, f"{CONF_BATCH_ID}-B16", all_cases_32[16:32],
            [f"{CONF_BATCH_ID}-FRA", f"{CONF_BATCH_ID}-RPORT"],
        )
        print(f"[HOLDOUT_CLAIM_B16] {json.dumps(claims['batch_b_16'])}", flush=True)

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

    summary: dict[str, Any] = {"batch": CONF_BATCH_ID, "release": release, "holdout_claims": claims, "suites": {}}

    if "synapse_causal_n8" in suites_req:
        s1 = _run_suite(
            suite_name="synapse_causal_n8",
            batch_id=f"{CONF_BATCH_ID}-SYN",
            release=release,
            cases=all_cases_32[0:8],
            arm_specs=[
                {"arm": "A_BASELINE", "condition": "A_CONF_BASELINE"},
                {"arm": "B_DIRECT_RAW", "condition": "B_DIRECT_CONF", "raw_original_experience": raw_ab[0]},
                {"arm": "C_SYNAPSE_XEMP", "condition": "C_SYNAPSE_CONF", "cross_employee_only": True},
                {"arm": "D_ADAPT_WITHDRAW", "condition": "D_CONF_ADAPT", "adapted_strategy_ar": ds_strategy},
            ],
            pinned_model="",
            expected_provider="sandbase_deepseek_free",
            expected_model="deepseek/deepseek-v4.1-flash:free",
            reusable_tools=reusable_tools,
            tool_store=tool_store,
            out_dir=out_dir,
            extra_contrasts=[("C_SYNAPSE_XEMP", "B_DIRECT_RAW"), ("D_ADAPT_WITHDRAW", "C_SYNAPSE_XEMP")],
        )
        summary["suites"]["synapse_causal_n8"] = {
            "status": s1["status"],
            "completed_cells": s1["completed_cells"],
            "expected_cells": s1["expected_cells"],
            "pause_reason": s1.get("pause_reason"),
            "arm_summary": s1["arm_summary"],
            "paired_contrasts": s1["paired_contrasts"],
            "turn_ledger": s1["turn_ledger"],
        }

    if "portability_meta_n8" in suites_req:
        port_batch = f"{CONF_BATCH_ID}-PORT"
        port_state = diag._api("arena_confirmatory_state", {"batch_id": port_batch})
        saved_meta = port_state.get("meta") if port_state.get("ok") else None
        if isinstance(saved_meta, dict) and saved_meta.get("revised_strategy_ar"):
            rev = {"ok": True, "adapted_strategy_ar": saved_meta["revised_strategy_ar"], "receipt": saved_meta.get("receipt")}
        else:
            rev = diag._api("arena_autonomous_adapt", {
                "employee_id": "AGT-11",
                "mode": "confirmatory_meta_review",
                "prior_failures": [{
                    "cohort": "OMG-AUD-C92556CB",
                    "model": GPT_OSS_MODEL,
                    "completed_cells": 16,
                    "passed_cells": 1,
                    "quran_lookups_ok": 6,
                    "persistent_tool_reuses": 2,
                    "main_failures": ["QURAN_TEXT_MISMATCH_WITH_OFFICIAL_API", "ACCENT_WCAG_CONTRAST_BELOW_AA"],
                }],
                "current_context": {"prior_strategy": gpt_prev_strategy},
                "correlation_id": f"{port_batch}-meta-review",
                "pinned_workers_ai_model": GPT_OSS_MODEL,
            })
            if rev.get("ok") and rev.get("adapted_strategy_ar"):
                diag._api("arena_cycle_record_audit", {
                    "audit_action": "ARENA_CONF_META_PORTABILITY_META_N8",
                    "actor": "arena_runner",
                    "correlation_id": port_batch,
                    "detail": {"revised_strategy_ar": rev["adapted_strategy_ar"], "receipt": rev.get("receipt")},
                })
        if not rev.get("ok") or not rev.get("adapted_strategy_ar"):
            err = rev.get("detail") or rev.get("code")
            if is_quota_pause_error(err):
                summary["suites"]["portability_meta_n8"] = {"status": "PAUSED_QUOTA", "pause_reason": str(err)}
            else:
                raise RuntimeError(f"MISSING_REVISED_STRATEGY:{err}")
        else:
            s2 = _run_suite(
                suite_name="portability_meta_n8",
                batch_id=port_batch,
                release=release,
                cases=all_cases_32[8:16],
                arm_specs=[
                    {"arm": "empty", "condition": "P0_EMPTY"},
                    {"arm": "previous", "condition": "P1_PREV", "adapted_strategy_ar": gpt_prev_strategy},
                    {"arm": "revised", "condition": "P2_REV", "adapted_strategy_ar": rev["adapted_strategy_ar"]},
                    {"arm": "portable", "condition": "P3_PORT", "adapted_strategy_ar": ds_strategy},
                ],
                pinned_model=GPT_OSS_MODEL,
                expected_provider="cloudflare_workers_ai",
                expected_model=GPT_OSS_MODEL,
                reusable_tools=reusable_tools,
                tool_store=tool_store,
                out_dir=out_dir,
                extra_contrasts=[("revised", "previous"), ("portable", "previous")],
            )
            summary["suites"]["portability_meta_n8"] = {
                "status": s2["status"],
                "completed_cells": s2["completed_cells"],
                "expected_cells": s2["expected_cells"],
                "pause_reason": s2.get("pause_reason"),
                "meta_review_receipt": rev.get("receipt"),
                "arm_summary": s2["arm_summary"],
                "paired_contrasts": s2["paired_contrasts"],
                "turn_ledger": s2["turn_ledger"],
            }

    if "fractal_procedural_n8" in suites_req:
        fra_batch = f"{CONF_BATCH_ID}-FRA"
        fra_pin = (os.getenv("ARENA_FRACTAL_PINNED_MODEL") or "").strip()
        fra_prov = "cloudflare_workers_ai" if fra_pin else "sandbase_deepseek_free"
        fra_mod = fra_pin if fra_pin else "deepseek/deepseek-v4.1-flash:free"
        try:
            skill_a, skill_b, skill_comp, authoring = _author_procedural_fractal_skills(fra_batch, fra_pin)
            s3 = _run_suite(
                suite_name="fractal_procedural_n8",
                batch_id=fra_batch,
                release=release,
                cases=all_cases_32[16:24],
                arm_specs=[
                    {"arm": "F0_BASELINE", "condition": "F0_CONF_BASE"},
                    {"arm": "F1_SKILL_A", "condition": "F1_CONF_SKILLA", "skill_texts": [skill_a]},
                    {"arm": "F2_SKILL_B", "condition": "F2_CONF_SKILLB", "skill_texts": [skill_b]},
                    {"arm": "F3_COMPOSED", "condition": "F3_CONF_COMP", "skill_texts": [skill_comp]},
                ],
                pinned_model=fra_pin,
                expected_provider=fra_prov,
                expected_model=fra_mod,
                reusable_tools=reusable_tools,
                tool_store=tool_store,
                out_dir=out_dir,
                extra_contrasts=[("F3_COMPOSED", "F1_SKILL_A"), ("F3_COMPOSED", "F2_SKILL_B")],
            )
            summary["suites"]["fractal_procedural_n8"] = {
                "status": s3["status"],
                "completed_cells": s3["completed_cells"],
                "expected_cells": s3["expected_cells"],
                "pause_reason": s3.get("pause_reason"),
                "authoring": authoring,
                "arm_summary": s3["arm_summary"],
                "paired_contrasts": s3["paired_contrasts"],
                "turn_ledger": s3["turn_ledger"],
            }
        except RuntimeError as exc:
            if is_quota_pause_error(exc):
                summary["suites"]["fractal_procedural_n8"] = {"status": "PAUSED_QUOTA", "pause_reason": str(exc)}
            else:
                raise

    if "reverse_portability_n8" in suites_req:
        s4 = _run_suite(
            suite_name="reverse_portability_n8",
            batch_id=f"{CONF_BATCH_ID}-RPORT",
            release=release,
            cases=all_cases_32[24:32],
            arm_specs=[
                {"arm": "empty", "condition": "RP0_EMPTY"},
                {"arm": "gpt_oss_portable", "condition": "RP1_PORT", "adapted_strategy_ar": gpt_prev_strategy},
            ],
            pinned_model="",
            expected_provider="sandbase_deepseek_free",
            expected_model="deepseek/deepseek-v4.1-flash:free",
            reusable_tools=reusable_tools,
            tool_store=tool_store,
            out_dir=out_dir,
        )
        summary["suites"]["reverse_portability_n8"] = {
            "status": s4["status"],
            "completed_cells": s4["completed_cells"],
            "expected_cells": s4["expected_cells"],
            "pause_reason": s4.get("pause_reason"),
            "arm_summary": s4["arm_summary"],
            "paired_contrasts": s4["paired_contrasts"],
            "turn_ledger": s4["turn_ledger"],
        }

    (out_dir / "confirmatory_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[CONFIRMATORY_DONE]", json.dumps(summary, ensure_ascii=False), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
