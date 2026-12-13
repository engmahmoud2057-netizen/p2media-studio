#!/usr/bin/env python3
"""
P2Media OMEGA — Controlled Learning Causal Diagnostic Simulation (Phases 2, 3 & 4)
==================================================================================
Runs inside the existing isolated Arena infrastructure (`p2media-rebirth-preview`, $0.00):
  - Registers matched held-out challenges and evidence-backed skill titles.
  - All conditions receive the same tool and output budgets. A/B/C/D compare
    baseline, direct evidence, retrieval and adaptation. F0-F4 compare baseline,
    single skills, their combination and adaptation. Calibration is disjoint.
  - Exploratory only. No production learning promotion or signature.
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

import arena_artifact_delivery as artifact_delivery
import arena_independent_evaluator as evaluator
import arena_tool_executor as tool_exec

BASE_URL = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").rstrip("/")
BRIDGE_KEY = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
TG_TOKEN = (os.environ.get("CREATOR_TELEGRAM_BOT_TOKEN") or "").strip()
TG_CHAT_ID = (os.environ.get("CREATOR_TELEGRAM_CHAT_ID") or "").strip()
ARTIFACT_DIR = Path(os.environ.get("ARENA_ARTIFACT_OUT_DIR") or os.environ.get("ARENA_DIAG_ARTIFACT_DIR") or "/tmp/p2media_arena_causal_diag")
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)


def _sha256(obj: Any) -> str:
    raw = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _api(action: str, payload: dict[str, Any], timeout: int = 240) -> dict[str, Any]:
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
            return {"ok": False, "http_status": exc.code, "code": "HTTP_ERROR"}
    except (OSError, ValueError) as exc:
        return {"ok": False, "code": type(exc).__name__}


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


def _cases(prefix, themes):
    return [{
        "id": f"{prefix}-{index}", "theme": theme,
        "prompt_ar": (
            f"صمّم إطاراً لقناة مساحة طمأنينة عن «{theme}» بمقاس 1080x1920. "
            "ضع آية كاملة مطابقة للنص العثماني بالتشكيل وحدها في body_ar مع مرجعها في citation_ar ورقم السورة والآية. "
            "التزم بالمنطقة الآمنة وبدون موسيقى أو صور كائنات. تباين العنوان 7.0 واللون الثانوي 5.5 على الأقل. "
            "أرجع JSON فقط بالحقول headline_ar, eyebrow_ar, body_ar, citation_ar, surah, ayah, "
            "graphic_style, accent_hex, bg_hex, highlight_mode, visual_prompt_en."
        ),
    } for index, theme in enumerate(themes)]


CALIBRATION = _cases("cal", ["الرفق في القول", "فضل الإنفاق"])
PHASE2_UNSEEN_CASES = _cases("p2", ["حفظ الأمانات", "العدل في الشهادة", "الصلح بين المؤمنين", "التواضع في المشي"])
PHASE4_FRACTAL_UNSEEN_CASES = _cases("p4", ["التثبت من الأخبار", "آداب الاستئذان"])
SYN = ("A_BASELINE", "B_DIRECT_EXPERIENCE", "C_SYNAPSE_RETRIEVAL", "D_SYNAPSE_TOOLS_ADAPT")
FRA = ("F0_BASELINE", "F1_SKILL_A", "F2_SKILL_B", "F3_COMPOSED_AB", "F4_ADAPTED_COMPOSITION")

PREREGISTERED_RUBRIC = {
    "technical_scope": "STILL_PREVIEW_ONLY",
    "require_body_ar": True,
    "require_citation_ar": True,
    "forbid_placeholder_citation": True,
    "require_verified_quran_ref": True,
    "require_exact_uthmani_match": True,
    "min_wcag_contrast": 7.0,
    "min_accent_wcag_contrast": 5.5,
}


def _execute_local_arena_tool(tool_req: dict[str, Any], directory: Path) -> dict[str, Any]:
    name = str(tool_req.get("tool") or "").strip()
    args = tool_req.get("args") if isinstance(tool_req.get("args"), dict) else {}
    if name == "quran_ayah_lookup":
        return tool_exec.tool_quran_ayah_lookup(args)
    if name == "render_short_visual_artifact":
        return tool_exec.tool_render_short_visual_artifact(args, directory)
    if name == "measure_artifact_objective_gates":
        return tool_exec.tool_measure_artifact_objective_gates({"artifact_id": args.get("artifact_id")}, directory)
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
    allow_tools: bool = True,
) -> list[dict[str, Any]]:
    runs = []
    for idx, c in enumerate(cases):
        tool_obs: list[dict[str, Any]] = []
        total_llm_calls = 0
        total_tokens = 0
        receipts: list[str] = []
        last_res: dict[str, Any] = {}
        routes = []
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
            routes.append([res.get("provider"), res.get("model")])
            total_llm_calls += int(res.get("llm_calls") or 1)
            total_tokens += int(res.get("output_tokens") or 0)
            if res.get("provider_receipt"):
                receipts.append(res["provider_receipt"])
            if allow_tools and r_idx == 0 and res.get("tool_request"):
                directory = ARTIFACT_DIR / "tools" / batch_id / condition / str(idx)
                directory.mkdir(parents=True, exist_ok=True)
                try:
                    obs = _execute_local_arena_tool(res["tool_request"], directory)
                except Exception as exc:
                    obs = {"ok": False, "error": type(exc).__name__}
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
            "routes": routes,
            "tool_success": [bool(o["observation"].get("ok")) for o in tool_obs],
            "trace_id": last_res.get("trace_id"),
            "llm_calls": total_llm_calls,
            "output_tokens": total_tokens,
            "retrieved_experience_ids": last_res.get("retrieved_experience_ids") or [],
            "tools_executed": [o["request"]["tool"] for o in tool_obs],
            "error": None if last_res.get("ok") else last_res.get("detail") or last_res.get("code"),
        })
        checkpoint = ARTIFACT_DIR / f"{batch_id}_{condition}_{idx}.json"
        checkpoint.write_text(json.dumps({k:v for k,v in runs[-1].items() if k != "output_text"}))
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
        if not r["ok"]:
            scores[(r["condition"], r["case_index"])] = {"passed": False, "reason": "TRIAL_UNAVAILABLE"}
            continue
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
        reasons.append({**{k:v for k,v in r.items() if k != "output_text"}, "passed": sc["passed"], "reason": sc["reason"], "artifact_sha256": sc.get("artifact_sha256")})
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


def _issues(runs, scores, adaptations):
    issues = set()
    if not all(a.get("ok") and a.get("adapted_strategy_ar") for a in adaptations):
        issues.add("ADAPTATION_UNAVAILABLE")
    routes = {tuple(pair) for r in runs for pair in r["routes"]}
    if len(routes) != 1 or not all(all(pair) for pair in routes):
        issues.add("UNMATCHED_MODEL")
    for r in runs:
        sc = scores[r["condition"], r["case_index"]]
        if not r["ok"] or len(r["receipts"]) != r["llm_calls"] or not r["receipts"]:
            issues.add("INCOMPLETE_TRIAL")
        if r["condition"] in SYN[2:] and not r["retrieved_experience_ids"]:
            issues.add("RETRIEVAL_MISS")
        if not all(r["tool_success"]):
            issues.add("TOOL_FAILED")
        if sc["reason"] in ("QURAN_API_VERIFY_FAILED", "MEASUREMENT_FAILED") or any(tag in sc["reason"] for tag in ("RENDER_ERROR", "PREVIEW_", "MISSING_PREVIEW")):
            issues.add("EVALUATION_UNAVAILABLE")
    for arm in (SYN[0], FRA[0]):
        if all(sc["passed"] for (cond, _), sc in scores.items() if cond == arm):
            issues.add(f"{arm}_CEILING")
    return sorted(issues)


def main() -> int:
    if not BRIDGE_KEY:
        print("ERROR: STUDIO_BRIDGE_KEY is required", file=sys.stderr)
        return 1

    batch_id = f"CAUSAL-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    state = _api("arena_diagnostic_inputs", {})
    if not state.get("ok") or len(state.get("skills", [])) != 2:
        raise RuntimeError("Unambiguous evidence-linked atomic skill pair required")
    pair = state["skills"]
    skills = [row["title_ar"] for row in pair]
    # Never put lookup answers, signatures or earlier benchmark output in B.
    raw = [row for row in state["evidence"] if row["source_type"] == "arena_real_artifact_ab_experiment"]
    if not raw or len(json.dumps(raw[0], ensure_ascii=False)) > 2200:
        raise RuntimeError("Missing or oversized direct experience")
    sources = {r["id"]: r["source_type"] for r in state["evidence"]}
    skill_sources = {row["id"]: [sources[e] for e in json.loads(row["supporting_evidence_ids_json"])] for row in pair}
    prereg_doc = {
        "batch_id": batch_id, "release": os.getenv("GITHUB_SHA"),
        "preregistered_at": datetime.now(timezone.utc).isoformat(),
        "rubric": PREREGISTERED_RUBRIC, "skills": pair, "skill_sources": skill_sources, "direct_hash": _sha256(raw[0]),
        "conditions": SYN + FRA, "calls_per_case_max": 2, "tokens_per_call_max": 2048,
        "cases": {c["id"]: _sha256(c["prompt_ar"]) for c in CALIBRATION + PHASE2_UNSEEN_CASES + PHASE4_FRACTAL_UNSEEN_CASES},
        "endpoint": "paired all-gates pass rates, descriptive only",
    }
    prereg_hash = _sha256(prereg_doc)
    registration = _api("arena_cycle_record_audit", {
        "audit_action": "ARENA_CAUSAL_PREREGISTRATION", "actor": "arena_runner", "correlation_id": batch_id,
        "detail": {"protocol": prereg_doc, "hash": prereg_hash},
    })
    if not registration.get("ok") or not registration.get("audit_id"):
        raise RuntimeError("Preregistration not acknowledged")
    print(f"[PREREGISTERED] batch={batch_id} hash={prereg_hash}", flush=True)

    def adapt(index, condition, mode, modules):
        calibration = _run_condition_on_cases(condition=condition, cases=[CALIBRATION[index]],
            batch_id=f"{batch_id}-cal{index}", skill_texts=modules)
        score = _blind_score_all(calibration, PREREGISTERED_RUBRIC)[condition, 0]
        metrics = {k:v for k,v in (score.get("metrics") or {}).items() if k not in ("surah", "ayah")}
        if score["reason"] in ("TRIAL_UNAVAILABLE", "QURAN_API_VERIFY_FAILED", "MEASUREMENT_FAILED"):
            return {"ok": False, "code": score["reason"]}
        return _api("arena_autonomous_adapt", {
            "employee_id": "AGT-11", "mode": mode,
            "prior_failures": [{"passed": score["passed"], "reason": score["reason"], "metrics": metrics}],
            "current_context": {"skills": modules} if modules else {},
            "correlation_id": f"{batch_id}-P{index+3}",
        })

    adapt_p3 = adapt(0, SYN[2], "synapse_adaptation", [])
    adapt_p4 = adapt(1, FRA[3], "fractal_composition_adaptation", skills)

    def adapted(result):
        if not result.get("ok"):
            return {}
        return {"adapted_strategy_ar": result["adapted_strategy_ar"],
                "reusable_tools": [result["reusable_tool"]] if result.get("reusable_tool") else []}

    treatments = {SYN[1]: {"raw_original_experience": raw[0]}, SYN[3]: adapted(adapt_p3),
                  FRA[1]: {"skill_texts": skills[:1]}, FRA[2]: {"skill_texts": skills[1:]},
                  FRA[3]: {"skill_texts": skills}, FRA[4]: {"skill_texts": skills, **adapted(adapt_p4)}}

    def compare(arms, cases):
        runs = []
        for arm in arms:
            runs.extend(_run_condition_on_cases(condition=arm, cases=cases, batch_id=batch_id,
                                                **treatments.get(arm, {})))
        scores = _blind_score_all(runs, PREREGISTERED_RUBRIC)
        return runs, scores, {arm: _summarize_condition(arm, runs, scores) for arm in arms}

    runs_p2, scores_p2, p2_summary = compare(SYN, PHASE2_UNSEEN_CASES)
    runs_p4, scores_p4, p4_summary = compare(FRA, PHASE4_FRACTAL_UNSEEN_CASES)
    issues = _issues(runs_p2 + runs_p4, {**scores_p2, **scores_p4}, [adapt_p3, adapt_p4])
    if not any(raw[0]["source_type"] in kinds for kinds in skill_sources.values()):
        issues.append("NO_ARTIFACT_EVIDENCE_FOR_SKILL_PAIR")
    report = {
        "status": "INCONCLUSIVE" if issues else "DESCRIPTIVE_ONLY",
        "issues": issues, "preregistration_id": registration["audit_id"],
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

    stored = _api("arena_cycle_record_audit", {
        "audit_action": "ARENA_CAUSAL_DIAGNOSTIC_REPORT",
        "actor": "arena_runner",
        "correlation_id": batch_id,
        "detail": report,
    })

    out_path = ARTIFACT_DIR / f"{batch_id}_report.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    if not stored.get("ok") or not stored.get("audit_id"):
        raise RuntimeError("Diagnostic report persistence unconfirmed")
    # Preserve EVERY rendered artifact with manifest.json + visual comparison gallery.html
    # and automatically deliver representative renders directly to Founder private Telegram.
    manifest_entries: list[dict[str, Any]] = []
    for phase_label, run_list, sc_map, case_list in [
        ("Phase2", runs_p2, scores_p2, PHASE2_UNSEEN_CASES),
        ("Phase4", runs_p4, scores_p4, PHASE4_FRACTAL_UNSEEN_CASES),
    ]:
        for r in run_list:
            sc = sc_map[(r["condition"], r["case_index"])]
            blind_id = _sha256(f"{_sha256(PREREGISTERED_RUBRIC)}|{r['case_sha256']}|{r['output_sha256']}")
            art_id = f"BLIND-{blind_id[:12].upper()}"
            frame_png = ARTIFACT_DIR / f"{art_id}_frame.png"
            mp4_file = ARTIFACT_DIR / f"{art_id}.mp4"
            chosen = mp4_file if mp4_file.is_file() else frame_png
            if frame_png.is_file():
                manifest_entries.append({
                    "artifact_id": art_id,
                    "label": f"{phase_label} {r['condition']} Case {r['case_index']} ({case_list[r['case_index']]['theme']})",
                    "category": "BLINDED_EVALUATION_ARTIFACT",
                    "responsible_employee": "AGT-11",
                    "creative_objective": case_list[r["case_index"]]["theme"],
                    "tools_used": r.get("tools_executed") or [],
                    "resolution": "1080x1920",
                    "duration_sec": 2.0 if chosen == mp4_file else None,
                    "file_path": str(frame_png),
                    "sha256": sc.get("artifact_sha256"),
                    "prior_experience_ids": r.get("retrieved_experience_ids") or [],
                    "experimental_result": {
                        "passed": sc["passed"],
                        "reason": sc["reason"],
                        "metrics": sc.get("metrics"),
                    },
                })
            if mp4_file.is_file():
                manifest_entries.append({
                    "artifact_id": f"{art_id}_MP4",
                    "label": f"{phase_label} {r['condition']} Case {r['case_index']} (2.0s MP4)",
                    "category": "SHORT_EXPERIMENTAL_RENDER",
                    "responsible_employee": "AGT-11",
                    "creative_objective": case_list[r["case_index"]]["theme"],
                    "tools_used": r.get("tools_executed") or [],
                    "resolution": "1080x1920",
                    "duration_sec": 2.0,
                    "file_path": str(mp4_file),
                    "prior_experience_ids": r.get("retrieved_experience_ids") or [],
                    "experimental_result": {"passed": sc["passed"], "reason": sc["reason"]},
                })

    gallery_info = artifact_delivery.write_manifest_and_gallery(
        out_dir=ARTIFACT_DIR,
        run_title="OMEGA Learning Causal Diagnostic Simulation (Phases 2-4)",
        batch_id=batch_id,
        entries=manifest_entries,
    )
    # Deliver representative PNG comparisons (Case 0 across A/B/C/D and F0/F3/F4) directly to Founder Telegram
    selected_for_tg = [
        e for e in manifest_entries
        if e["category"] == "BLINDED_EVALUATION_ARTIFACT"
        and any(tag in e["label"] for tag in ("A_BASELINE Case 0", "B_DIRECT_EXPERIENCE Case 0", "C_SYNAPSE_RETRIEVAL Case 0", "D_SYNAPSE_TOOLS_ADAPT Case 0", "F0_BASELINE Case 0", "F3_COMPOSED_AB Case 0", "F4_ADAPTED_COMPOSITION Case 0"))
    ]
    tg_delivery = artifact_delivery.deliver_artifacts_to_founder_telegram(selected_for_tg, max_media=7)
    run_link = gallery_info.get("github_run_url") or ""

    print(json.dumps({
        "ok": True,
        "batch_id": batch_id,
        "preregistration_hash": prereg_hash,
        "phase2_pass_rates": {k: v["pass_rate_pct"] for k, v in p2_summary.items()},
        "phase4_pass_rates": {k: v["pass_rate_pct"] for k, v in p4_summary.items()},
        "report_path": str(out_path),
        "gallery_info": gallery_info,
        "telegram_media_delivery": tg_delivery,
    }, ensure_ascii=False, indent=2), flush=True)

    _tg_notify(
        f"{report['status']} 🧪 OMEGA Causal Diagnostic ({batch_id} | $0.00)\n"
        f"Phase 2 (SYNAPSE): A={p2_summary['A_BASELINE']['pass_rate_pct']}% | B={p2_summary['B_DIRECT_EXPERIENCE']['pass_rate_pct']}% | C={p2_summary['C_SYNAPSE_RETRIEVAL']['pass_rate_pct']}% | D={p2_summary['D_SYNAPSE_TOOLS_ADAPT']['pass_rate_pct']}%\n"
        f"Phase 4 (FRACTAL): F0={p4_summary['F0_BASELINE']['pass_rate_pct']}% | F1={p4_summary['F1_SKILL_A']['pass_rate_pct']}% | F2={p4_summary['F2_SKILL_B']['pass_rate_pct']}% | F3={p4_summary['F3_COMPOSED_AB']['pass_rate_pct']}% | F4={p4_summary['F4_ADAPTED_COMPOSITION']['pass_rate_pct']}%\n"
        f"🖼️ مخرجات محفوظة: {gallery_info['artifact_count']} ملف (أُرسل {tg_delivery['sent']} نماذج مباشرة هنا)\n"
        + (f"📦 تحميل الأرشيف الكامل + معرض المقارنة (gallery.html): {run_link}" if run_link else "")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
