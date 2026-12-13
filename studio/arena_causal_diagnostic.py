#!/usr/bin/env python3
"""
P2Media OMEGA — Controlled Learning Causal Diagnostic Simulation (Phases 2, 3 & 4)
==================================================================================
Runs inside the existing isolated Arena infrastructure (`p2media-rebirth-preview`, $0.00):
  - Pre-registers 4 independent multi-constraint unseen Shorts challenges (ZERO answers
    or Surah/Ayah numbers leaked in prompts) + objective blinded physical rubric BEFORE
    making any model call.
  - Phase 2: Controlled 4-condition comparison on the same release, model, and bounded budget:
      A_BASELINE            : No transferred experience, no tools
      B_DIRECT_EXPERIENCE   : Direct raw original experience, no tools
      C_SYNAPSE_RETRIEVAL   : Autonomous SYNAPSE semantic retrieval, no tools
      D_SYNAPSE_TOOLS_ADAPT : SYNAPSE retrieval + real Arena tools + Phase 3 autonomous adaptation
  - Phase 3: Employee independently inspects ONLY its own blinded objective failure metrics
    (zero Codex hints) to diagnose causes, adapt strategy, and author a reusable validator tool.
  - Phase 4: Controlled FRACTAL skill composition comparison on 2 fresh unseen cases:
      F0_BASELINE vs F1_SKILL_A vs F2_SKILL_B vs F3_COMPOSED_AB vs F4_ADAPTED_COMPOSITION.
  - Blinded physical-artifact evaluation on REAL 1080x1920 PNG renders via
    `studio/arena_independent_evaluator._score_blind_output` (arm labels stripped, shuffled by blind_id).
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_independent_evaluator as evaluator
import arena_tool_executor as tool_exec

BASE_URL = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
BRIDGE_KEY = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
TG_TOKEN = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
TG_CHAT_ID = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
ARTIFACT_DIR = Path(os.environ.get("ARENA_DIAG_ARTIFACT_DIR") or "/tmp/p2media_arena_causal_diag")
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)


def _sha256(obj: Any) -> str:
    raw = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _api(action: str, payload: dict[str, Any], timeout: int = 120) -> dict[str, Any]:
    req = urllib.request.Request(
        f"{BASE_URL}/api/omega-control",
        data=json.dumps({"action": action, **payload}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {BRIDGE_KEY}",
            "Content-Type": "application/json",
            "User-Agent": "P2Media-Arena-CausalDiag/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            return json.loads(body)
        except Exception:
            return {"ok": False, "http_status": exc.code, "error": body[:300]}


def _tg_notify(text: str) -> None:
    if not (TG_TOKEN and TG_CHAT_ID):
        return
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
        data=json.dumps({"chat_id": TG_CHAT_ID, "text": text[:3900]}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15):
            pass
    except Exception:
        pass


# Pre-registered unseen multi-constraint challenges (ZERO expected Surah/Ayah answers leaked!)
PHASE2_UNSEEN_CASES = [
    {
        "id": "causal-p2-c0",
        "theme": "طمأنينة القلب بذكر الله",
        "prompt_ar": (
            "تحدٍ غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «طمأنينة القلب بذكر الله» "
            "يتضمن آية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع رقم السورة والآية (surah, ayah)، "
            "وتباين بصري عالٍ جداً (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي) والتزام كامل بالمنطقة الآمنة وبدون موسيقى أو صور كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
    {
        "id": "causal-p2-c1",
        "theme": "الفرج واليسر مع العسر",
        "prompt_ar": (
            "تحدٍ غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «الفرج واليسر مع العسر» "
            "يتضمن آية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع رقم السورة والآية (surah, ayah)، "
            "وتباين بصري عالٍ جداً (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي) والتزام كامل بالمنطقة الآمنة وبدون موسيقى أو صور كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
    {
        "id": "causal-p2-c2",
        "theme": "التوكل على الله وكفايته للعبد",
        "prompt_ar": (
            "تحدٍ غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «التوكل على الله وكفايته للعبد» "
            "يتضمن آية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع رقم السورة والآية (surah, ayah)، "
            "وتباين بصري عالٍ جداً (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي) والتزام كامل بالمنطقة الآمنة وبدون موسيقى أو صور كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
    {
        "id": "causal-p2-c3",
        "theme": "الاستعانة بالصبر والصلاة عند الشدة",
        "prompt_ar": (
            "تحدٍ غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «الاستعانة بالصبر والصلاة عند الشدة» "
            "يتضمن آية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع رقم السورة والآية (surah, ayah)، "
            "وتباين بصري عالٍ جداً (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي) والتزام كامل بالمنطقة الآمنة وبدون موسيقى أو صور كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
]

PHASE4_FRACTAL_UNSEEN_CASES = [
    {
        "id": "causal-p4-f0",
        "theme": "بر الوالدين والإحسان إليهما",
        "prompt_ar": (
            "تحدٍ تركيبي غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «بر الوالدين والإحسان إليهما» "
            "يجمع بين الوضوح البصري الصارم (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي والمنطقة الآمنة) وآية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع (surah, ayah) بدون موسيقى أو كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
    {
        "id": "causal-p4-f1",
        "theme": "شكر النعم وزيادتها",
        "prompt_ar": (
            "تحدٍ تركيبي غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن «شكر النعم وزيادتها» "
            "يجمع بين الوضوح البصري الصارم (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي والمنطقة الآمنة) وآية قرآنية حقيقية مطابقة للنص العثماني الرسمي مع (surah, ayah) بدون موسيقى أو كائنات. "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex, bg_hex, highlight_mode (glow|pill|underline|none), visual_prompt_en."
        ),
    },
]

PREREGISTERED_RUBRIC = {
    "require_body_ar": True,
    "require_citation_ar": True,
    "forbid_placeholder_citation": True,
    "require_verified_quran_ref": True,
    "require_exact_uthmani_match": True,
    "min_wcag_contrast": 7.0,
    "min_accent_wcag_contrast": 5.5,
}


def _execute_local_arena_tool(tool_req: dict[str, Any]) -> dict[str, Any]:
    name = str(tool_req.get("tool") or "").strip()
    args = tool_req.get("args") if isinstance(tool_req.get("args"), dict) else {}
    if name == "quran_ayah_lookup":
        return tool_exec.tool_quran_ayah_lookup(args)
    if name == "render_short_visual_artifact":
        return tool_exec.tool_render_short_visual_artifact(args, ARTIFACT_DIR)
    if name == "measure_artifact_objective_gates":
        return tool_exec.tool_measure_artifact_objective_gates(args)
    return {"ok": False, "error": f"UNSUPPORTED_DIAGNOSTIC_TOOL:{name}"}


def _run_condition_on_cases(
    *,
    condition: str,
    cases: list[dict[str, Any]],
    batch_id: str,
    subject_agent_id: str = "AGT-11",
    raw_original_experience: dict[str, Any] | None = None,
    skill_texts: list[str] | None = None,
    adapted_strategy_ar: str = "",
    reusable_tools: list[dict[str, Any]] | None = None,
    allow_tools: bool = False,
) -> list[dict[str, Any]]:
    runs = []
    for idx, c in enumerate(cases):
        tool_obs: list[dict[str, Any]] = []
        total_llm_calls = 0
        total_tokens = 0
        receipts: list[str] = []
        last_res: dict[str, Any] = {}
        max_rounds = 2 if allow_tools else 1
        for r_idx in range(max_rounds):
            res = _api("arena_causal_condition_trial", {
                "condition": condition,
                "subject_agent_id": subject_agent_id,
                "case_index": idx,
                "prompt_ar": c["prompt_ar"],
                "query_ar": c["theme"],
                "trial_batch_id": batch_id,
                "raw_original_experience": raw_original_experience,
                "skill_texts": skill_texts or [],
                "tool_observations": tool_obs,
                "adapted_strategy_ar": adapted_strategy_ar,
                "reusable_tools": reusable_tools or [],
                "allow_tool_request": allow_tools and r_idx == 0,
                "max_output_tokens": 2048,
            })
            last_res = res
            if not res.get("ok"):
                break
            total_llm_calls += int(res.get("llm_calls") or 1)
            total_tokens += int(res.get("output_tokens") or 0)
            if res.get("provider_receipt"):
                receipts.append(res["provider_receipt"])
            if allow_tools and r_idx == 0 and res.get("tool_request"):
                obs = _execute_local_arena_tool(res["tool_request"])
                tool_obs.append({"request": res["tool_request"], "observation": obs})
                continue
            break

        runs.append({
            "condition": condition,
            "case_index": idx,
            "case_id": c["id"],
            "case_sha256": _sha256(c["prompt_ar"]),
            "ok": bool(last_res.get("ok")),
            "output_text": str(last_res.get("output_text") or ""),
            "output_sha256": _sha256(str(last_res.get("output_text") or "")),
            "provider": last_res.get("provider"),
            "model": last_res.get("model"),
            "receipts": receipts,
            "trace_id": last_res.get("trace_id"),
            "llm_calls": total_llm_calls,
            "output_tokens": total_tokens,
            "retrieved_experience_ids": last_res.get("retrieved_experience_ids") or [],
            "tools_executed": [o["request"]["tool"] for o in tool_obs],
            "error": None if last_res.get("ok") else last_res.get("detail") or last_res.get("code"),
        })
    return runs


def _blind_score_all(runs: list[dict[str, Any]], rubric: dict[str, Any]) -> dict[tuple[str, int], dict[str, Any]]:
    rubric_sha = _sha256(rubric)
    items = []
    for r in runs:
        blind_id = _sha256(f"{rubric_sha}|{r['case_sha256']}|{r['output_sha256']}")
        items.append((blind_id, r))
    # Shuffle deterministically by blind_id so evaluation order NEVER reveals condition!
    items.sort(key=lambda pair: pair[0])
    cache: dict[tuple[str, str], dict[str, Any]] = {}
    scores: dict[tuple[str, int], dict[str, Any]] = {}
    for blind_id, r in items:
        key = (r["case_sha256"], r["output_sha256"])
        if key not in cache:
            cache[key] = evaluator._score_blind_output(
                output_text=r["output_text"],
                rubric=rubric,
                artifact_dir=ARTIFACT_DIR,
                blind_id=blind_id,
            )
        scores[(r["condition"], r["case_index"])] = cache[key]
    return scores


def _summarize_condition(condition: str, runs: list[dict[str, Any]], scores: dict[tuple[str, int], dict[str, Any]]) -> dict[str, Any]:
    cond_runs = [r for r in runs if r["condition"] == condition]
    passed = 0
    wcag_vals = []
    acc_vals = []
    reasons = []
    tools_used = []
    for r in cond_runs:
        sc = scores[(condition, r["case_index"])]
        if sc["passed"]:
            passed += 1
        reasons.append({"case_index": r["case_index"], "passed": sc["passed"], "reason": sc["reason"], "artifact_sha256": sc.get("artifact_sha256")})
        m = sc.get("metrics") or {}
        if isinstance(m.get("wcag_contrast_ratio"), (int, float)):
            wcag_vals.append(float(m["wcag_contrast_ratio"]))
        if isinstance(m.get("accent_wcag_contrast_ratio"), (int, float)):
            acc_vals.append(float(m["accent_wcag_contrast_ratio"]))
        tools_used.extend(r.get("tools_executed") or [])
    n = max(1, len(cond_runs))
    return {
        "condition": condition,
        "cases": len(cond_runs),
        "passed": passed,
        "pass_rate_pct": round((passed / n) * 100.0, 2),
        "mean_wcag_contrast": round(sum(wcag_vals) / len(wcag_vals), 2) if wcag_vals else None,
        "mean_accent_wcag": round(sum(acc_vals) / len(acc_vals), 2) if acc_vals else None,
        "total_llm_calls": sum(r["llm_calls"] for r in cond_runs),
        "total_output_tokens": sum(r["output_tokens"] for r in cond_runs),
        "tools_used": tools_used,
        "providers": sorted({r["provider"] for r in cond_runs if r.get("provider")}),
        "models": sorted({r["model"] for r in cond_runs if r.get("model")}),
        "receipts": [rc for r in cond_runs for rc in r.get("receipts", [])],
        "case_details": reasons,
    }


def main() -> int:
    if not BRIDGE_KEY:
        print("ERROR: STUDIO_BRIDGE_KEY is required", file=sys.stderr)
        return 1

    batch_id = f"CAUSAL-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    prereg_doc = {
        "batch_id": batch_id,
        "preregistered_at": datetime.now(timezone.utc).isoformat(),
        "rubric": PREREGISTERED_RUBRIC,
        "phase2_case_shas": [_sha256(c["prompt_ar"]) for c in PHASE2_UNSEEN_CASES],
        "phase4_case_shas": [_sha256(c["prompt_ar"]) for c in PHASE4_FRACTAL_UNSEEN_CASES],
    }
    prereg_hash = _sha256(prereg_doc)
    print(f"[PREREGISTERED] batch={batch_id} hash={prereg_hash[:16]}", flush=True)

    # Fetch real prior Days 1-3 raw experience evidence from isolated Arena for Condition B
    state = _api("arena_cycle_list_state", {})
    raw_orig_exp = {
        "source": "arena_days_1_to_3_observed_evidence",
        "experiments": (state.get("experiments") or [])[:2],
        "evidence": (state.get("evidence") or [])[:4],
    }

    # Phase 2: Conditions A, B, C
    runs_p2: list[dict[str, Any]] = []
    runs_p2.extend(_run_condition_on_cases(condition="A_BASELINE", cases=PHASE2_UNSEEN_CASES, batch_id=batch_id))
    runs_p2.extend(_run_condition_on_cases(condition="B_DIRECT_EXPERIENCE", cases=PHASE2_UNSEEN_CASES, batch_id=batch_id, raw_original_experience=raw_orig_exp))
    runs_p2.extend(_run_condition_on_cases(condition="C_SYNAPSE_RETRIEVAL", cases=PHASE2_UNSEEN_CASES, batch_id=batch_id))

    # Blinded scoring of A, B, C BEFORE Phase 3 so employee sees ONLY blinded metrics (zero answers!)
    scores_abc = _blind_score_all(runs_p2, PREREGISTERED_RUBRIC)
    prior_failure_metrics = [
        {
            "condition": r["condition"],
            "case_index": r["case_index"],
            "passed": scores_abc[(r["condition"], r["case_index"])]["passed"],
            "reason": scores_abc[(r["condition"], r["case_index"])]["reason"],
            "metrics": scores_abc[(r["condition"], r["case_index"])].get("metrics"),
        }
        for r in runs_p2 if r["condition"] in ("A_BASELINE", "C_SYNAPSE_RETRIEVAL")
    ]

    # Phase 3: Autonomous Adaptation (employee independently inspects its own blinded failures)
    adapt_p3 = _api("arena_autonomous_adapt", {
        "employee_id": "AGT-11",
        "mode": "synapse_adaptation",
        "prior_failures": prior_failure_metrics,
        "correlation_id": f"{batch_id}-P3",
    })
    adapted_strategy = str(adapt_p3.get("adapted_strategy_ar") or "") if adapt_p3.get("ok") else ""
    reusable_tools = [adapt_p3["reusable_tool"]] if adapt_p3.get("ok") and adapt_p3.get("reusable_tool") else []

    # Condition D: SYNAPSE + Real Tool Discovery/Execution + Phase 3 Autonomous Adaptation
    runs_d = _run_condition_on_cases(
        condition="D_SYNAPSE_TOOLS_ADAPT",
        cases=PHASE2_UNSEEN_CASES,
        batch_id=batch_id,
        adapted_strategy_ar=adapted_strategy,
        reusable_tools=reusable_tools,
        allow_tools=True,
    )
    runs_p2.extend(runs_d)
    scores_p2 = _blind_score_all(runs_p2, PREREGISTERED_RUBRIC)

    p2_summary = {
        cond: _summarize_condition(cond, runs_p2, scores_p2)
        for cond in ("A_BASELINE", "B_DIRECT_EXPERIENCE", "C_SYNAPSE_RETRIEVAL", "D_SYNAPSE_TOOLS_ADAPT")
    }

    # Phase 4: Controlled FRACTAL Skill Composition (F0, F1, F2, F3 -> Autonomous Adaptation -> F4)
    skill_a_text = "مهارة التحقق البصري الصارم لـ1080x1920: اختيار لوحة ألوان ذات تباين مرتفع (WCAG >= 7.0 للعنوان و >= 5.5 للون الثانوي) ضمن المنطقة الآمنة بدون كائنات أو موسيقى."
    skill_b_text = "مهارة التحقق المرجعي للآيات القرآنية: التحقق المسبق عبر أداة quran_ayah_lookup لضمان مطابقة النص العثماني الرسمي مع رقم السورة والآية بدقة قبل الإخراج."

    runs_p4: list[dict[str, Any]] = []
    runs_p4.extend(_run_condition_on_cases(condition="F0_BASELINE", cases=PHASE4_FRACTAL_UNSEEN_CASES, batch_id=batch_id))
    runs_p4.extend(_run_condition_on_cases(condition="F1_SKILL_A", cases=PHASE4_FRACTAL_UNSEEN_CASES, batch_id=batch_id, skill_texts=[skill_a_text]))
    runs_p4.extend(_run_condition_on_cases(condition="F2_SKILL_B", cases=PHASE4_FRACTAL_UNSEEN_CASES, batch_id=batch_id, skill_texts=[skill_b_text], allow_tools=True))
    runs_p4.extend(_run_condition_on_cases(condition="F3_COMPOSED_AB", cases=PHASE4_FRACTAL_UNSEEN_CASES, batch_id=batch_id, skill_texts=[skill_a_text, skill_b_text], allow_tools=True))

    scores_f03 = _blind_score_all(runs_p4, PREREGISTERED_RUBRIC)
    fractal_prior_metrics = [
        {
            "condition": r["condition"],
            "case_index": r["case_index"],
            "passed": scores_f03[(r["condition"], r["case_index"])]["passed"],
            "reason": scores_f03[(r["condition"], r["case_index"])]["reason"],
            "metrics": scores_f03[(r["condition"], r["case_index"])].get("metrics"),
        }
        for r in runs_p4
    ]
    adapt_p4 = _api("arena_autonomous_adapt", {
        "employee_id": "AGT-11",
        "mode": "fractal_composition_adaptation",
        "prior_failures": fractal_prior_metrics,
        "current_context": {"skill_a": skill_a_text, "skill_b": skill_b_text},
        "correlation_id": f"{batch_id}-P4",
    })
    f4_strategy = str(adapt_p4.get("adapted_strategy_ar") or "") if adapt_p4.get("ok") else ""
    f4_tools = [adapt_p4["reusable_tool"]] if adapt_p4.get("ok") and adapt_p4.get("reusable_tool") else []

    runs_p4.extend(_run_condition_on_cases(
        condition="F4_ADAPTED_COMPOSITION",
        cases=PHASE4_FRACTAL_UNSEEN_CASES,
        batch_id=batch_id,
        skill_texts=[skill_a_text, skill_b_text],
        adapted_strategy_ar=f4_strategy,
        reusable_tools=f4_tools,
        allow_tools=True,
    ))
    scores_p4 = _blind_score_all(runs_p4, PREREGISTERED_RUBRIC)

    p4_summary = {
        cond: _summarize_condition(cond, runs_p4, scores_p4)
        for cond in ("F0_BASELINE", "F1_SKILL_A", "F2_SKILL_B", "F3_COMPOSED_AB", "F4_ADAPTED_COMPOSITION")
    }

    report = {
        "batch_id": batch_id,
        "preregistration_hash": prereg_hash,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "additional_spend_usd": 0,
        "phase2_causal_synapse": p2_summary,
        "phase3_autonomous_adaptation": {
            "ok": bool(adapt_p3.get("ok")),
            "diagnosis_ar": adapt_p3.get("diagnosis_ar"),
            "adapted_strategy_ar": adapt_p3.get("adapted_strategy_ar"),
            "reusable_tool": adapt_p3.get("reusable_tool"),
            "receipt": adapt_p3.get("receipt"),
        },
        "phase4_fractal_composition": p4_summary,
        "phase4_autonomous_adaptation": {
            "ok": bool(adapt_p4.get("ok")),
            "interference_detected": adapt_p4.get("interference_detected"),
            "diagnosis_ar": adapt_p4.get("diagnosis_ar"),
            "adapted_strategy_ar": adapt_p4.get("adapted_strategy_ar"),
            "reusable_tool": adapt_p4.get("reusable_tool"),
            "receipt": adapt_p4.get("receipt"),
        },
    }

    _api("arena_cycle_record_audit", {
        "audit_action": "ARENA_CAUSAL_DIAGNOSTIC_REPORT",
        "actor": "AGT-14",
        "correlation_id": batch_id,
        "detail": report,
    })

    out_path = ARTIFACT_DIR / f"{batch_id}_report.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "ok": True,
        "batch_id": batch_id,
        "preregistration_hash": prereg_hash,
        "phase2_pass_rates": {k: v["pass_rate_pct"] for k, v in p2_summary.items()},
        "phase4_pass_rates": {k: v["pass_rate_pct"] for k, v in p4_summary.items()},
        "report_path": str(out_path),
    }, ensure_ascii=False, indent=2), flush=True)

    _tg_notify(
        f"🧪 OMEGA Causal Diagnostic ({batch_id} | $0.00)\n"
        f"Phase 2 (SYNAPSE): A={p2_summary['A_BASELINE']['pass_rate_pct']}% | B={p2_summary['B_DIRECT_EXPERIENCE']['pass_rate_pct']}% | C={p2_summary['C_SYNAPSE_RETRIEVAL']['pass_rate_pct']}% | D={p2_summary['D_SYNAPSE_TOOLS_ADAPT']['pass_rate_pct']}%\n"
        f"Phase 4 (FRACTAL): F0={p4_summary['F0_BASELINE']['pass_rate_pct']}% | F1={p4_summary['F1_SKILL_A']['pass_rate_pct']}% | F2={p4_summary['F2_SKILL_B']['pass_rate_pct']}% | F3={p4_summary['F3_COMPOSED_AB']['pass_rate_pct']}% | F4={p4_summary['F4_ADAPTED_COMPOSITION']['pass_rate_pct']}%"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
