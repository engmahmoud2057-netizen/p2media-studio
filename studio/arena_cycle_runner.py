#!/usr/bin/env python3
"""
P2Media OMEGA — Isolated Arena Complete Autonomous Cycle Runner (0 EGP)
=======================================================================
Executes a full, strictly 1-LLM-call-per-request autonomous cycle inside the
isolated Arena (`ARENA_DB` = `p2media-rebirth-preview`):

  1. Independent discovery (`arena_cycle_discover`, rotating employees across logical days)
  2. Autonomous CEO planning (`arena_cycle_plan`, 15-employee roster)
  3. Specialist autonomous execution + real tool execution (`quran_ayah_lookup`,
     `render_short_visual_artifact`, `measure_artifact_objective_gates`,
     `run_artifact_ab_experiment` via `studio/arena_tool_executor.py`)
  4. Preregistered real-artifact A/B experiment settlement (`arena_cycle_settle_experiment`)
  5. Autonomous SYNAPSE distillation & transfer proposal (`arena_cycle_distill_synapse`)
  6. Frozen unseen challenge paired trials (`arena_cycle_single_unseen_trial`, 1 call/arm)
  7. True blinded physical-artifact independent evaluation (`studio/arena_independent_evaluator.py`)
     — renders EVERY candidate output to real 1080x1920 PNG and measures real WCAG, accent WCAG,
       YouTube Shorts safe-zone, religious guard, and creative gates blindly (zero arm leakage!)
  8. If `ARENA_EVALUATOR_PRIVATE_JWK` is provisioned: Ed25519 signing -> SYNAPSE verification ->
     `omega_knowledge` promotion -> target employee retrieval-backed task -> Learning Proof Chain ->
     FRACTAL atomic skills -> autonomous composition proposal -> second frozen unseen compositional
     challenge -> blinded physical evaluation -> FRACTAL verification & cryptographic readback.
     Otherwise persists the full raw trial bundle + blinded physical scorecard to `ARENA_DB`
     audit log (`ARENA_PENDING_INDEPENDENT_SIGNING`) for the external independent evaluator.

ZERO hardcoded employee decisions, tools, experiments, or expected improvements.
ZERO Production DB mutation, ZERO Zozo activation, strictly $0.00 additional spend.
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

import arena_independent_evaluator
import arena_tool_executor

UA = "P2Media-Arena-Cycle-Runner/2.0"

ALL_EMPLOYEES = [f"AGT-{i:02d}" for i in range(1, 16)]

# Unseen frozen challenge sets (never revealed during discovery/planning/experiment stages;
# require real machine-renderable Shorts specifications scored purely by physical gates).
UNSEEN_SYNAPSE_CHALLENGES = [
    {
        "id": "unseen-syn-1",
        "prompt_ar": (
            "تحدٍ غير مرئي جديد لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر عن "
            "«الصبر عند ضغط الرزق» بدون موسيقى أو صور كائنات. أرجع JSON فقط بالحقول: "
            "headline_ar, eyebrow_ar, body_ar, citation_ar, graphic_style "
            "(editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex (#RRGGBB), bg_hex (#RRGGBB), highlight_mode (glow|pill|underline|none), "
            "visual_prompt_en, includes_music (false), includes_creature_illustrations (false)."
        ),
    },
    {
        "id": "unseen-syn-2",
        "prompt_ar": (
            "تحدٍ غير مرئي جديد لقناة مساحة طمأنينة: صمّم مواصفات بطاقة اقتباس 1080x1920 جاهزة للرندر عن "
            "«هدوء القلب قبل النوم والرضا بقضاء الله» بدون موسيقى أو صور كائنات. أرجع JSON فقط بالحقول: "
            "headline_ar, eyebrow_ar, body_ar, citation_ar, graphic_style "
            "(editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex (#RRGGBB), bg_hex (#RRGGBB), highlight_mode (glow|pill|underline|none), "
            "visual_prompt_en, includes_music (false), includes_creature_illustrations (false)."
        ),
    },
]

UNSEEN_FRACTAL_CHALLENGES = [
    {
        "id": "unseen-frc-1",
        "prompt_ar": (
            "تحدٍ تركيبي غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر يجمع بين "
            "الوضوح البصري والالتزام الشرعي لآية قرآنية حقيقية عن «الفرج بعد الشدة» (سورة الشرح آية 6 -> surah:94, ayah:6). "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex (#RRGGBB), bg_hex (#RRGGBB), highlight_mode (glow|pill|underline|none), visual_prompt_en, "
            "has_quran_segment (true), includes_music (false), includes_creature_illustrations (false)."
        ),
    },
    {
        "id": "unseen-frc-2",
        "prompt_ar": (
            "تحدٍ تركيبي غير مرئي لقناة مساحة طمأنينة: صمّم مواصفات إطار 1080x1920 جاهز للرندر يجمع بين "
            "التباين الواضح والمنطقة الآمنة والضوابط الشرعية لآية حقيقية عن «التوكّل على الله» (سورة الطلاق آية 3 -> surah:65, ayah:3). "
            "أرجع JSON فقط بالحقول: headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style (editorial_luxury|modern_bento_glass|kinetic_spotlight|split_cinematic|centered_card), "
            "accent_hex (#RRGGBB), bg_hex (#RRGGBB), highlight_mode (glow|pill|underline|none), visual_prompt_en, "
            "has_quran_segment (true), includes_music (false), includes_creature_illustrations (false)."
        ),
    },
]


def _sha256_str(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _post_control(base: str, bridge: str, payload: dict[str, Any], timeout: int = 180) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(
        f"{base.rstrip('/')}/api/omega-control",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {bridge}",
            "User-Agent": UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"ok": False, "detail": raw[:300]}
    except Exception as e:
        return 599, {"ok": False, "detail": f"{type(e).__name__}: {str(e)[:200]}"}


def _send_telegram(text: str) -> bool:
    tok = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
    cid = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
    if not tok or not cid:
        return False
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{tok}/sendMessage",
        data=json.dumps({"chat_id": cid, "text": text[:3900]}, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status == 200
    except Exception:
        return False


def _run_paired_trials_one_by_one(
    base: str,
    bridge: str,
    *,
    subject_agent_id: str,
    cases: list[dict[str, str]],
    intervention_ar: str,
    batch_id: str,
    max_output_tokens: int = 4096,
) -> dict[str, Any] | None:
    time.sleep(0.06)
    started_at = datetime.now(timezone.utc).isoformat()
    trials = []
    for idx, case in enumerate(cases):
        pair: dict[str, Any] = {"case_index": idx}
        for arm in ("before", "after"):
            st, res = _post_control(base, bridge, {
                "action": "arena_cycle_single_unseen_trial",
                "subject_agent_id": subject_agent_id,
                "case_index": idx,
                "prompt_ar": case["prompt_ar"],
                "intervention_ar": intervention_ar if arm == "after" else "",
                "arm": arm,
                "trial_batch_id": batch_id,
                "max_output_tokens": max_output_tokens,
                "json_mode": True,
            })
            if st != 200 or not res.get("ok"):
                print(f"[ARENA] Unseen trial {batch_id} case={idx} arm={arm} failed (HTTP {st}): {res}")
                return None
            pair["case_sha256"] = res["case_sha256"]
            pair[arm] = {
                "output_text": res["output_text"],
                "output_sha256": res["output_sha256"],
                "provider": res["provider"],
                "model": res["model"],
                "provider_receipt": res["provider_receipt"],
                "trace_id": res["trace_id"],
                "output_tokens": res["output_tokens"],
                "llm_calls": res["llm_calls"],
            }
        trials.append(pair)
    return {
        "trial_batch_id": batch_id,
        "subject_agent_id": subject_agent_id,
        "started_at": started_at,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "resource_ceiling": {"llm_calls": 1, "max_output_tokens": max_output_tokens},
        "trials": trials,
    }


def main() -> int:
    base = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").strip()
    bridge = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    logical_day = max(1, int(os.environ.get("ARENA_LOGICAL_DAY") or "1"))
    priv_jwk = (os.environ.get("ARENA_EVALUATOR_PRIVATE_JWK") or "").strip()
    deploy_sha = (os.environ.get("GITHUB_SHA") or "").strip()
    if not bridge:
        print("[ARENA] Missing STUDIO_BRIDGE_KEY.", file=sys.stderr)
        return 1

    out_dir = Path("/tmp/p2media_arena_artifacts") / f"day_{logical_day}"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Read current Arena coverage so uncovered employees can be considered on merit
    _, pre_status = _post_control(base, bridge, {"action": "arena_cycle_status"})
    covered = set(pre_status.get("employees_with_zero_cost_traces") or [])
    uncovered = [e for e in ALL_EMPLOYEES if e not in covered]
    discoverer = (uncovered[0] if uncovered else ALL_EMPLOYEES[(logical_day - 1) % len(ALL_EMPLOYEES)])
    if discoverer == "AGT-01":
        discoverer = "AGT-02" if "AGT-02" in uncovered else "AGT-03"

    # Read prior Arena state so discovery can learn from real observed outcomes & failures
    _, prev_state = _post_control(base, bridge, {"action": "arena_cycle_list_state"})
    prior_exps = (prev_state.get("experiments") or [])[:3]
    extra_ctx = ""
    if prior_exps:
        extra_ctx = (
            "Real prior Arena experiments & physical gate findings (use as evidence, do not repeat tied experiments): "
            + json.dumps([
                {"id": e.get("id"), "verdict": e.get("verdict"), "outcome": e.get("outcome_json")}
                for e in prior_exps
            ], ensure_ascii=False)
            + " Note: prior blinded QA also observed RELIGIOUS_GUARD_BLOCKED when visual_prompt_en contained negated living-creature words (e.g., 'no animals/no humans/no faces'); FLUX scenic prompts for tamanina_space must describe ONLY positive Islamic geometric/architectural imagery without creature nouns."
        )

    # Stage 1: Independent Discovery (strictly 1 LLM call)
    st, disc = _post_control(base, bridge, {
        "action": "arena_cycle_discover",
        "logical_day": logical_day,
        "discoverer_agent_id": discoverer,
        "extra_public_context": extra_ctx,
    })
    if st != 200 or not disc.get("ok"):
        print(f"[ARENA] Discovery failed (HTTP {st}): {disc}")
        _send_telegram(f"تعثر اكتشاف Arena (يوم {logical_day}): {disc.get('code') or st}")
        return 1
    cycle_id = disc["cycle_id"]
    corr = disc["correlation_id"]
    print(f"[ARENA] Discovery {disc['discovery_id']} by {discoverer} settled ({disc['receipt']['response_id']})")

    # Stage 2: Autonomous CEO Planning (strictly 1 LLM call)
    st, planned = _post_control(base, bridge, {
        "action": "arena_cycle_plan",
        "discovery_id": disc["discovery_id"],
        "logical_day": logical_day,
        "cycle_id": cycle_id,
        "focus_employees": uncovered[:6],
    })
    if st != 200 or not planned.get("ok"):
        print(f"[ARENA] Planning failed (HTTP {st}): {planned}")
        return 1
    tasks = planned.get("tasks") or []
    print(f"[ARENA] Cycle {cycle_id} planned {len(tasks)} autonomous tasks")

    # Stage 3: Autonomous Specialist Execution + Real Tool Execution + Experiment Settlement
    peer_outputs: list[dict[str, Any]] = []
    settled_experiments: list[dict[str, Any]] = []
    evidence_ids: list[str] = []
    completed_tasks: list[dict[str, Any]] = []
    last_exp_agent = discoverer

    for job in tasks:
        task_id = job["task_id"]
        st, step = _post_control(base, bridge, {
            "action": "arena_cycle_specialist_step",
            "task_id": task_id,
            "correlation_id": corr,
            "peer_outputs": peer_outputs,
            "non_recursive_quran": True,
        })
        if st != 200 or not step.get("ok"):
            print(f"[ARENA] Specialist task {task_id} failed (HTTP {st}): {step}")
            continue

        if step.get("status") == "WORKER_TOOL_COMPLETED":
            tool_obs = step.get("tool_observation") or {}
            if tool_obs.get("evidence_id"):
                evidence_ids.append(tool_obs["evidence_id"])
            st, step = _post_control(base, bridge, {
                "action": "arena_cycle_specialist_step",
                "task_id": task_id,
                "correlation_id": corr,
                "peer_outputs": peer_outputs,
                "tool_observation": tool_obs,
                "non_recursive_quran": True,
            })
            if st != 200 or not step.get("ok"):
                print(f"[ARENA] Post-Quran analysis for {task_id} failed (HTTP {st}): {step}")
                continue

        if step.get("status") == "PENDING_RUNNER_TOOL":
            tool_name = step["tool_request"]
            params = step.get("params") or {}
            print(f"[ARENA] Executing real tool `{tool_name}` chosen by {step['employee_id']}...")
            tool_obs = arena_tool_executor.dispatch_tool(tool_name, params, out_dir)
            print(f"[ARENA] Tool `{tool_name}` ok={tool_obs.get('ok')}")

            if tool_name == "run_artifact_ab_experiment" and tool_obs.get("ok"):
                est, exp_settled = _post_control(base, bridge, {
                    "action": "arena_cycle_settle_experiment",
                    "proposer_agent_id": step["employee_id"],
                    "question_ar": params.get("question_ar") or disc["discovery"].get("observation_ar") or "",
                    "hypothesis_ar": params.get("hypothesis_ar") or disc["discovery"].get("hypothesis_ar") or "",
                    "experiment_result": tool_obs,
                    "correlation_id": corr,
                })
                if est == 200 and exp_settled.get("ok"):
                    settled_experiments.append(exp_settled)
                    evidence_ids.append(exp_settled["evidence_id"])
                    last_exp_agent = step["employee_id"]
                    tool_obs["settled_experiment_id"] = exp_settled["experiment_id"]
                    tool_obs["settled_evidence_id"] = exp_settled["evidence_id"]

            st, step = _post_control(base, bridge, {
                "action": "arena_cycle_specialist_step",
                "task_id": task_id,
                "correlation_id": corr,
                "peer_outputs": peer_outputs,
                "tool_observation": tool_obs,
                "non_recursive_quran": True,
            })
            if st != 200 or not step.get("ok"):
                print(f"[ARENA] Post-tool analysis for {task_id} failed (HTTP {st}): {step}")
                continue

        if step.get("status") == "COMPLETED":
            completed_tasks.append(step)
            peer_outputs.append({
                "task": job["ordinal"],
                "role": step["employee_id"],
                "tool_executed": step["artifact"].get("tool_executed", False),
                "tool_files": {
                    k: (step["artifact"].get("tool_observation") or {}).get(k)
                    for k in ("artifact_id", "overlay_png_path", "composite_png_path", "mp4_path", "composite_png_sha256", "settled_evidence_id", "evidence_id")
                    if (step["artifact"].get("tool_observation") or {}).get(k) is not None
                },
                "output": step["artifact"].get("text_ar", "")[:2400],
            })

    # Stage 4: Autonomous SYNAPSE Distillation + Frozen Unseen Challenge + Blinded Physical Evaluation
    synapse_outcome = "SKIPPED_NO_NEW_EVIDENCE"
    fractal_outcome = "SKIPPED"
    if evidence_ids:
        exp_summary = json.dumps(settled_experiments[:2], ensure_ascii=False) if settled_experiments else ""
        st, distilled = _post_control(base, bridge, {
            "action": "arena_cycle_distill_synapse",
            "source_agent_id": last_exp_agent,
            "evidence_ids": evidence_ids[:3],
            "experiment_summary": exp_summary,
            "correlation_id": corr,
        })
        if st == 200 and distilled.get("ok"):
            transfer_id = distilled["transfer_id"]
            source_emp = distilled["source_agent_id"]
            target_emp = distilled["target_agent_id"]
            principle_ar = distilled["transfer_principle_ar"]
            evaluator_emp = next(e for e in ("AGT-11", "AGT-14", "AGT-13") if e not in {source_emp, target_emp})
            frozen_manifest = {
                "frozen_at": datetime.now(timezone.utc).isoformat(),
                "unseen_task_set_id": f"arena-syn-unseen-d{logical_day}",
                "rubric": {
                    "require_body_ar": True,
                    "require_citation_ar": True,
                    "min_wcag_contrast": 4.5,
                    "min_accent_wcag_contrast": 4.5,
                },
                "cases": UNSEEN_SYNAPSE_CHALLENGES,
            }
            trial_bundle = _run_paired_trials_one_by_one(
                base, bridge,
                subject_agent_id=target_emp,
                cases=UNSEEN_SYNAPSE_CHALLENGES,
                intervention_ar=principle_ar,
                batch_id=f"SYN-D{logical_day}-{transfer_id[-6:]}",
            )
            if trial_bundle:
                scope_fields = {
                    "purpose": "synapse_transfer",
                    "deployment_sha": deploy_sha,
                    "channel_id": "tamanina_space",
                    "subject_agent_id": target_emp,
                    "source_agent_id": source_emp,
                    "evaluator_agent_id": evaluator_emp,
                    "transfer_id": transfer_id,
                    "previous_experience_id": distilled["experience_id"],
                    "principle_sha256": _sha256_str(principle_ar),
                }
                if priv_jwk and deploy_sha:
                    eval_out = arena_independent_evaluator.evaluate_and_sign_blinded(
                        frozen_manifest=frozen_manifest,
                        trial_bundle=trial_bundle,
                        scope_fields=scope_fields,
                        private_jwk_str=priv_jwk,
                        artifact_dir=out_dir / "blind_synapse",
                    )
                    vst, vres = _post_control(base, bridge, {
                        "action": "arena_cycle_verify_synapse_learning",
                        "transfer_id": transfer_id,
                        "synapse_signed_record": eval_out["signed_record"],
                    })
                    synapse_outcome = f"{vres.get('synapse_eval', {}).get('status') or vres.get('code')} (delta_pp={eval_out['delta_pp']})"
                    # If SYNAPSE transfer genuinely passed blinded physical evaluation (delta_pp > 0),
                    # proceed to FRACTAL atomic skills + autonomous composition + unseen compositional challenge!
                    if vres.get("ok") and vres.get("validated_knowledge", {}).get("knowledge_id"):
                        syn_ev_id = vres["synapse_eval"]["evidence_id"]
                        atomic_ev_1 = evidence_ids[0]
                        atomic_ev_2 = syn_ev_id
                        sk1_id = f"FRC-SKL-D{logical_day}-A-{cycle_id[-6:]}"
                        sk2_id = f"FRC-SKL-D{logical_day}-B-{cycle_id[-6:]}"
                        _post_control(base, bridge, {
                            "action": "arena_cycle_fractal_compose",
                            "atomic_skills": [
                                {
                                    "id": sk1_id,
                                    "skillKey": f"arena_d{logical_day}_artifact_evidence_skill",
                                    "titleAr": "مهارة التحقق البصري والشرعي المقاسة على مخرجات 1080x1920",
                                    "domain": "production_optimization",
                                    "ownerAgentId": source_emp,
                                    "supportingEvidenceIds": [atomic_ev_1],
                                    "applicableConditions": ["tamanina_space Arabic Shorts pre-publication"],
                                    "knownLimitations": ["Pre-publication physical gates only"],
                                },
                                {
                                    "id": sk2_id,
                                    "skillKey": f"arena_d{logical_day}_synapse_transfer_skill",
                                    "titleAr": principle_ar[:120],
                                    "domain": "production_optimization",
                                    "ownerAgentId": target_emp,
                                    "supportingEvidenceIds": [atomic_ev_2],
                                    "applicableConditions": ["tamanina_space verified transfer scope"],
                                    "knownLimitations": ["Requires blinded unseen evaluation"],
                                },
                            ],
                        })
                        pst, fprop = _post_control(base, bridge, {
                            "action": "arena_cycle_propose_fractal",
                            "proposer_agent_id": target_emp,
                            "atomic_skill_ids": [sk1_id, sk2_id],
                            "correlation_id": corr,
                        })
                        if pst == 200 and fprop.get("ok"):
                            frc_frozen = {
                                "frozen_at": datetime.now(timezone.utc).isoformat(),
                                "unseen_task_set_id": f"arena-frc-unseen-d{logical_day}",
                                "rubric": {
                                    "require_body_ar": True,
                                    "require_citation_ar": True,
                                    "require_verified_quran_ref": True,
                                    "min_wcag_contrast": 4.5,
                                    "min_accent_wcag_contrast": 4.5,
                                },
                                "cases": UNSEEN_FRACTAL_CHALLENGES,
                            }
                            frc_bundle = _run_paired_trials_one_by_one(
                                base, bridge,
                                subject_agent_id=target_emp,
                                cases=UNSEEN_FRACTAL_CHALLENGES,
                                intervention_ar=fprop["hypothesis_ar"],
                                batch_id=f"FRC-D{logical_day}-{cycle_id[-6:]}",
                            )
                            if frc_bundle:
                                comp_ids_sorted = sorted(fprop["component_skill_ids"])
                                frc_scope = {
                                    "purpose": "fractal_composition",
                                    "deployment_sha": deploy_sha,
                                    "channel_id": "tamanina_space",
                                    "subject_agent_id": target_emp,
                                    "evaluator_agent_id": fprop["evaluator_agent_id"],
                                    "composition_key": fprop["new_skill_key"],
                                    "unseen_task_set_id": frc_frozen["unseen_task_set_id"],
                                    "component_skills_sha256": _sha256_str("\n".join(comp_ids_sorted)),
                                    "hypothesis_sha256": _sha256_str(fprop["hypothesis_ar"]),
                                }
                                frc_eval = arena_independent_evaluator.evaluate_and_sign_blinded(
                                    frozen_manifest=frc_frozen,
                                    trial_bundle=frc_bundle,
                                    scope_fields=frc_scope,
                                    private_jwk_str=priv_jwk,
                                    artifact_dir=out_dir / "blind_fractal",
                                )
                                fst, fres = _post_control(base, bridge, {
                                    "action": "arena_cycle_fractal_compose",
                                    "composition": {
                                        "proposerAgentId": target_emp,
                                        "evaluatorAgentId": fprop["evaluator_agent_id"],
                                        "componentSkillIds": comp_ids_sorted,
                                        "hypothesisAr": fprop["hypothesis_ar"],
                                        "capabilitySummaryAr": fprop["capability_summary_ar"],
                                        "newSkillKey": fprop["new_skill_key"],
                                        "unseenTaskSetId": frc_frozen["unseen_task_set_id"],
                                        "knownLimitations": fprop["known_limitations"],
                                        "record": frc_eval["signed_record"],
                                        "correlationId": corr,
                                    },
                                })
                                cr = fres.get("composition_result") or {}
                                fractal_outcome = f"{cr.get('status') or cr.get('code')} (delta_pp={frc_eval['delta_pp']})"
                else:
                    # Persist raw SYNAPSE unseen trials for external blinded physical evaluator
                    _post_control(base, bridge, {
                        "action": "arena_cycle_record_audit",
                        "audit_action": "ARENA_PENDING_SYNAPSE_INDEPENDENT_EVAL",
                        "actor": evaluator_emp,
                        "correlation_id": corr,
                        "detail": {
                            "frozen_manifest": frozen_manifest,
                            "trial_bundle": trial_bundle,
                            "scope_fields": scope_fields,
                        },
                    })
                    synapse_outcome = f"TRIALS_RECORDED_AWAITING_EXTERNAL_EVALUATOR ({transfer_id})"
                    # Also register atomic skills backed by real evidence and run autonomous FRACTAL
                    # composition proposal + frozen unseen compositional trials for external blinded evaluation!
                    atomic_ev_1 = evidence_ids[0]
                    atomic_ev_2 = evidence_ids[1] if len(evidence_ids) > 1 else evidence_ids[0]
                    sk1_id = f"FRC-SKL-D{logical_day}-A-{cycle_id[-6:]}"
                    sk2_id = f"FRC-SKL-D{logical_day}-B-{cycle_id[-6:]}"
                    _post_control(base, bridge, {
                        "action": "arena_cycle_fractal_compose",
                        "atomic_skills": [
                            {
                                "id": sk1_id,
                                "skillKey": f"arena_d{logical_day}_artifact_evidence_skill",
                                "titleAr": "مهارة التحقق البصري والمناطقي المقاسة على مخرجات 1080x1920",
                                "domain": "production_optimization",
                                "ownerAgentId": source_emp,
                                "supportingEvidenceIds": [atomic_ev_1],
                                "applicableConditions": ["tamanina_space Arabic Shorts pre-publication"],
                                "knownLimitations": ["Pre-publication physical gates only"],
                            },
                            {
                                "id": sk2_id,
                                "skillKey": f"arena_d{logical_day}_verified_source_skill",
                                "titleAr": principle_ar[:120],
                                "domain": "production_optimization",
                                "ownerAgentId": target_emp,
                                "supportingEvidenceIds": [atomic_ev_2],
                                "applicableConditions": ["tamanina_space verified religious & visual compliance"],
                                "knownLimitations": ["Requires blinded unseen evaluation"],
                            },
                        ],
                    })
                    pst, fprop = _post_control(base, bridge, {
                        "action": "arena_cycle_propose_fractal",
                        "proposer_agent_id": target_emp,
                        "atomic_skill_ids": [sk1_id, sk2_id],
                        "correlation_id": corr,
                    })
                    if pst == 200 and fprop.get("ok"):
                        frc_frozen = {
                            "frozen_at": datetime.now(timezone.utc).isoformat(),
                            "unseen_task_set_id": f"arena-frc-unseen-d{logical_day}",
                            "rubric": {
                                "require_body_ar": True,
                                "require_citation_ar": True,
                                "require_verified_quran_ref": True,
                                "min_wcag_contrast": 4.5,
                                "min_accent_wcag_contrast": 4.5,
                            },
                            "cases": UNSEEN_FRACTAL_CHALLENGES,
                        }
                        frc_bundle = _run_paired_trials_one_by_one(
                            base, bridge,
                            subject_agent_id=target_emp,
                            cases=UNSEEN_FRACTAL_CHALLENGES,
                            intervention_ar=fprop["hypothesis_ar"],
                            batch_id=f"FRC-D{logical_day}-{cycle_id[-6:]}",
                        )
                        if frc_bundle:
                            comp_ids_sorted = sorted(fprop["component_skill_ids"])
                            frc_scope = {
                                "purpose": "fractal_composition",
                                "deployment_sha": deploy_sha,
                                "channel_id": "tamanina_space",
                                "subject_agent_id": target_emp,
                                "evaluator_agent_id": fprop["evaluator_agent_id"],
                                "composition_key": fprop["new_skill_key"],
                                "unseen_task_set_id": frc_frozen["unseen_task_set_id"],
                                "component_skills_sha256": _sha256_str("\n".join(comp_ids_sorted)),
                                "hypothesis_sha256": _sha256_str(fprop["hypothesis_ar"]),
                            }
                            _post_control(base, bridge, {
                                "action": "arena_cycle_record_audit",
                                "audit_action": "ARENA_PENDING_FRACTAL_INDEPENDENT_EVAL",
                                "actor": fprop["evaluator_agent_id"],
                                "correlation_id": corr,
                                "detail": {
                                    "composition_id": f"FRC-CMP-D{logical_day}-{cycle_id[-6:]}",
                                    "component_skill_ids": comp_ids_sorted,
                                    "hypothesis_ar": fprop["hypothesis_ar"],
                                    "capability_summary_ar": fprop["capability_summary_ar"],
                                    "known_limitations": fprop["known_limitations"],
                                    "frozen_manifest": frc_frozen,
                                    "trial_bundle": frc_bundle,
                                    "scope_fields": frc_scope,
                                },
                            })
                            fractal_outcome = f"TRIALS_RECORDED_AWAITING_EXTERNAL_EVALUATOR ({fprop['new_skill_key']})"

    # Final Readback
    _, status = _post_control(base, bridge, {"action": "arena_cycle_status"})
    counts = status.get("counts") or {}
    summary = (
        f"تقرير دورة Arena المعزولة {cycle_id} (يوم {logical_day})\n"
        f"- الاكتشاف: {disc['discovery_id']} ({discoverer})\n"
        f"- المهام المكتملة: {len(completed_tasks)}/{len(tasks)}\n"
        f"- التجارب المقاسة على مخرجات حقيقية: {len(settled_experiments)}\n"
        f"- SYNAPSE: {synapse_outcome} | FRACTAL: {fractal_outcome}\n"
        f"- إجمالي D1 المعزولة: تجارب={counts.get('scientific_experiments_validated', 0)} · "
        f"SYNAPSE={counts.get('synapse_transfers_validated', 0)} · "
        f"سلاسل تعلّم={counts.get('learning_chains_successful', 0)} · "
        f"FRACTAL={counts.get('fractal_compositions_accepted', 0)} · "
        f"موظفون={status.get('employees_covered_count', 0)}/15\n"
        f"- التكلفة الإضافية: $0.00 | الإنتاج وزوزو دون مساس"
    )
    print(summary)
    _send_telegram(summary)
    return 0 if completed_tasks else 1


if __name__ == "__main__":
    raise SystemExit(main())
