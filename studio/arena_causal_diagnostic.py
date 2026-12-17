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
import arena_evidence_index as evidence_index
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


def _api(action: str, payload: dict[str, Any], timeout: int = 240, max_attempts: int = 3) -> dict[str, Any]:
    last_err: dict[str, Any] = {"ok": False, "code": "UNAVAILABLE"}
    # Same operation across retries, even after a 524. Reject changed input server-side.
    if action in {'arena_cycle_discover','arena_cycle_plan','arena_cycle_specialist_step',
                  'arena_causal_condition_trial','arena_autonomous_adapt','arena_cycle_distill_synapse',
                  'arena_cycle_settle_experiment','arena_cycle_record_audit'}:
        identity = {k: payload.get(k) for k in ('cycle_id','task_id','trial_batch_id','case_index',
                    'condition','correlation_id','audit_action','proposer_agent_id')}
        identity['turn'] = len(payload.get('tool_observations', [])) + int('tool_observation' in payload)
        if action == 'arena_cycle_settle_experiment':
            identity['experiment'] = payload.get('question_ar')
        payload = {**payload, 'checkpoint_id': _sha256([action,identity])}
    for attempt in range(max_attempts):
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
                parsed = json.loads(body)
            except Exception:
                parsed = {"ok": False, "http_status": exc.code, "code": f"HTTP_{exc.code}"}
            last_err = parsed
            if exc.code in (429, 500, 502, 503, 504, 520, 522, 524) and attempt + 1 < max_attempts:
                time.sleep(6 * (attempt + 1))
                continue
            return parsed
        except (OSError, ValueError) as exc:
            last_err = {"ok": False, "code": type(exc).__name__}
            if attempt + 1 < max_attempts:
                time.sleep(6 * (attempt + 1))
                continue
            return last_err
    return last_err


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
PHASE4_FRACTAL_UNSEEN_CASES = _cases("p4", ["التثبت من الأخبار", "آداب الاستئذان", "بر الوالدين والإحسان"])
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


def _execute_local_arena_tool(tool_req: dict[str, Any], directory: Path, persistent_root: Path | None = None) -> dict[str, Any]:
    name = str(tool_req.get("tool") or "").strip()
    args = tool_req.get("args") if isinstance(tool_req.get("args"), dict) else {}
    tool_store = persistent_root or directory
    if name == "quran_ayah_lookup":
        return tool_exec.tool_quran_ayah_lookup(args)
    if name == "render_short_visual_artifact":
        return tool_exec.tool_render_short_visual_artifact(args, directory)
    if name == "measure_artifact_objective_gates":
        return tool_exec.tool_measure_artifact_objective_gates({"artifact_id": args.get("artifact_id")}, directory)
    if name == "experimental_wasm":
        return tool_exec.dispatch_tool("experimental_wasm", args, tool_store)
    if name == "run_employee_validator_tool":
        return tool_exec.tool_run_employee_validator_tool(args, tool_store)
    return {"ok": False, "error": f"UNSUPPORTED_DIAGNOSTIC_TOOL:{name}"}


def _register_and_reload_persistent_tool(
    adapt_result: dict[str, Any],
    *,
    batch_id: str,
    employee_id: str,
    tool_store: Path,
) -> dict[str, Any]:
    """Validate an employee-authored tool, persist it in Arena D1, and reload it fresh from Arena D1."""
    raw_tool = adapt_result.get("reusable_tool")
    if not adapt_result.get("ok") or not isinstance(raw_tool, dict):
        return {"registered": False, "reason": "NO_TOOL_AUTHORED", "reloaded_tools": []}

    receipt = adapt_result.get("receipt") or {}
    if not receipt.get("response_id") or receipt.get("cost_usd") != 0:
        return {"registered": False, "reason": "NO_FREE_RECEIPT", "reloaded_tools": []}

    kind = str(raw_tool.get("tool_kind") or ("experimental_wasm" if raw_tool.get("wat") else "declarative_validator")).strip()
    record_detail: dict[str, Any] | None = None
    if kind == "experimental_wasm" and isinstance(raw_tool.get("wat"), str):
        sample_args = raw_tool.get("sample_args") if isinstance(raw_tool.get("sample_args"), list) else []
        probe = tool_exec.dispatch_tool("experimental_wasm", {"wat": raw_tool["wat"], "args": sample_args}, tool_store)
        if not probe.get("ok") or not probe.get("sha256"):
            return {"registered": False, "reason": f"WASM_VALIDATION_FAILED:{probe.get('error')}", "reloaded_tools": []}
        record_detail = {
            "batch_id": batch_id,
            "author_agent_id": employee_id,
            "tool_kind": "experimental_wasm",
            "tool_name": str(raw_tool.get("tool_name") or "wasm_utility")[:48],
            "purpose_ar": str(raw_tool.get("purpose_ar") or "")[:240],
            "sha256": probe["sha256"],
            "wat": raw_tool["wat"],
            "receipt": receipt,
        }
    else:
        persisted = tool_exec.persist_employee_validator_tool(raw_tool, tool_store)
        if not persisted.get("ok"):
            return {"registered": False, "reason": f"VALIDATOR_INVALID:{persisted.get('error')}", "reloaded_tools": []}
        record_detail = {
            "batch_id": batch_id,
            "author_agent_id": employee_id,
            "tool_kind": "declarative_validator",
            "tool_name": persisted["tool_name"],
            "purpose_ar": persisted["spec"].get("purpose_ar", ""),
            "sha256": persisted["sha256"],
            "spec": persisted["spec"],
            "receipt": receipt,
        }

    saved = _api("arena_cycle_record_audit", {
        "audit_action": "ARENA_PERSISTENT_TOOL_REGISTERED",
        "actor": employee_id,
        "correlation_id": f"{batch_id}-tool-{record_detail['sha256'][:10]}",
        "detail": record_detail,
    })
    if not saved.get("ok") or not saved.get("audit_id"):
        return {"registered": False, "reason": "ARENA_TOOL_PERSISTENCE_UNCONFIRMED", "reloaded_tools": []}

    # Reload strictly from Arena D1 to prove cross-turn persistence (not in-memory carryover)
    listed = _api("arena_list_persistent_tools", {"batch_id": batch_id})
    reloaded = listed.get("tools") if listed.get("ok") and isinstance(listed.get("tools"), list) else []
    # Local validation is not proof of remote registration.
    reloaded = [t for t in reloaded if isinstance(t,dict)
                and all(t.get(k) == record_detail[k] for k in ("sha256","author_agent_id","tool_name","tool_kind"))
                and t.get("batch_id") == batch_id]
    key = "wat" if record_detail["tool_kind"] == "experimental_wasm" else "spec"
    if len(reloaded) != 1 or reloaded[0].get(key) != record_detail[key]:
        return {"registered":False, "reason":"REMOTE_TOOL_READBACK_MISMATCH",
                "audit_id":saved["audit_id"], "reloaded_tools":[]}
    if key == "wat":
        if hashlib.sha256(reloaded[0][key].encode()).hexdigest() != record_detail["sha256"]:
            return {"registered":False, "reason":"WASM_DIGEST_MISMATCH", "reloaded_tools":[]}
    else:
        checked = tool_exec.validate_employee_validator_spec(reloaded[0][key])
        if not checked.get("ok") or checked.get("sha256") != record_detail["sha256"]:
            return {"registered":False, "reason":"SPEC_DIGEST_MISMATCH", "reloaded_tools":[]}

    return {
        "registered": True,
        "audit_id": saved["audit_id"],
        "sha256": record_detail["sha256"],
        "tool_kind": record_detail["tool_kind"],
        "tool_name": record_detail["tool_name"],
        "reloaded_tools": [
            {
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t["purpose_ar"],
                "sha256": t["sha256"],
                "author_agent_id": t["author_agent_id"],
            }
            for t in reloaded
        ],
    }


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
    restored=None,
    index_offset=0,
    persistent_root: Path | None = None,
    cross_employee_only: bool = False,
    max_output_tokens: int = 2048,
) -> list[dict[str, Any]]:
    runs = []
    persisted_by_sha = {
        str(t.get("sha256") or "").lower(): t
        for t in (reusable_tools or [])
        if isinstance(t, dict) and t.get("sha256")
    }
    persisted_shas = set(persisted_by_sha.keys())
    persisted_names = {str(t.get("tool_name") or "").lower() for t in (reusable_tools or []) if isinstance(t, dict) and t.get("tool_name")}
    persistent_root = persistent_root or (ARTIFACT_DIR / "reloaded_tools" / batch_id)
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    for idx, c in enumerate(cases, start=index_offset):
        if (condition, idx) in (restored or {}):
            runs.append(restored[condition, idx])
            continue
        tool_obs: list[dict[str, Any]] = []
        seen_tool_calls: set[str] = set()
        persistent_reused: list[str] = []
        persistent_attribution: list[dict[str, Any]] = []
        total_llm_calls = 0
        total_tokens = 0
        total_input_tokens = 0
        total_cached_tokens = 0
        total_reasoning_tokens = 0
        total_combined_tokens = 0
        receipts: list[str] = []
        last_res: dict[str, Any] = {}
        routes = []
        turns = []
        max_rounds = 3 if allow_tools else 1
        for r_idx in range(max_rounds):
            can_call_tool = allow_tools and r_idx < (max_rounds - 1)
            res = _api("arena_causal_condition_trial", {
                "condition": condition,
                "subject_agent_id": subject_agent_id,
                "case_index": idx,
                "prompt_ar": c["prompt_ar"],
                "query_ar": c["prompt_ar"],
                "trial_batch_id": batch_id,
                "raw_original_experience": raw_original_experience,
                "skill_texts": skill_texts or [],
                "tool_observations": tool_obs,
                "adapted_strategy_ar": adapted_strategy_ar,
                "reusable_tools": reusable_tools or [],
                "allow_tool_request": can_call_tool,
                "cross_employee_only": bool(cross_employee_only),
                "max_output_tokens": int(max_output_tokens),
                **({"pinned_workers_ai_model": os.environ["ARENA_PINNED_WORKERS_AI_MODEL"]} if os.getenv("ARENA_PINNED_WORKERS_AI_MODEL") else {}),
                **({"pinned_gemini_model": os.environ["ARENA_PINNED_GEMINI_MODEL"]} if os.getenv("ARENA_PINNED_GEMINI_MODEL") else {}),
            })
            last_res = res
            if not res.get("ok"):
                if os.getenv("ARENA_REQUIRE_COMPLETE"):
                    raise RuntimeError("TRIAL_PAUSED/" + str(res.get("detail") or res.get("code"))[:80])
                break
            if condition in {"R0","R1","R2","R3"} and (
                    res.get("output_sha256") != _sha256(res["output_text"])
                    or res.get("case_sha256") != _sha256(c["prompt_ar"])
                    or not res.get("trace_id")):
                raise RuntimeError("UNVERIFIED_TURN")
            turns.append({k:res.get(k) for k in ("trace_id","strategy_sha256","prompt_sha256","tool_request_status")})
            routes.append([res.get("provider"), res.get("model")])
            total_llm_calls += int(res.get("llm_calls") or 1)
            total_tokens += int(res.get("output_tokens") or 0)
            total_input_tokens += int(res.get("input_tokens") or 0)
            total_cached_tokens += int(res.get("cached_tokens") or 0)
            total_reasoning_tokens += int(res.get("reasoning_tokens") or 0)
            total_combined_tokens += int(res.get("total_tokens") or (int(res.get("input_tokens") or 0) + int(res.get("output_tokens") or 0)))
            if res.get("provider_receipt"):
                receipts.append(res["provider_receipt"])
            raw_tool_reqs = res.get("tool_requests") if isinstance(res.get("tool_requests"), list) and res.get("tool_requests") else ([res["tool_request"]] if res.get("tool_request") else [])
            if can_call_tool and raw_tool_reqs:
                executed_any_new = False
                for request in raw_tool_reqs[:3]:
                    if not isinstance(request, dict):
                        continue
                    req_tool = str(request.get("tool") or "").strip()
                    req_args = request.get("args") if isinstance(request.get("args"), dict) else {}
                    call_sig = _sha256({"tool": req_tool, "args": req_args})
                    if call_sig in seen_tool_calls:
                        continue
                    seen_tool_calls.add(call_sig)
                    executed_any_new = True
                    has_inline_wat = isinstance(req_args.get("wat"), str) and bool(req_args.get("wat").strip())
                    if req_tool in ("experimental_wasm", "run_employee_validator_tool"):
                        if req_args.get("sha256") or req_tool == "run_employee_validator_tool":
                            want_sha = str(req_args.get("sha256") or "").strip().lower()
                            want_name = str(req_args.get("tool_name") or "").strip().lower()
                            matches = [
                                t for t in (reusable_tools or [])
                                if (str(t.get("sha256") or "").lower() == want_sha if want_sha else
                                    str(t.get("tool_name") or "").lower() == want_name)
                            ]
                            if len(matches) != 1:
                                tool_obs.append({"request": request, "observation": {"ok": False, "error": "TOOL_NOT_IN_FROZEN_CATALOG"}})
                                continue
                            req_args["sha256"] = matches[0]["sha256"]
                            request["args"] = req_args
                    directory = ARTIFACT_DIR / "tools" / batch_id / condition / str(idx)
                    directory.mkdir(parents=True, exist_ok=True)
                    # Keep ad-hoc inline WAT execution isolated to the single trial directory so it NEVER mutates frozen persistent_root
                    tool_store_for_call = directory if (req_tool == "experimental_wasm" and has_inline_wat) else persistent_root
                    try:
                        obs = _execute_local_arena_tool(request, directory, persistent_root=tool_store_for_call)
                    except Exception as exc:
                        obs = {"ok": False, "error": type(exc).__name__}
                    req_sha = str(req_args.get("sha256") or obs.get("sha256") or "").strip().lower()
                    req_name = str(req_args.get("tool_name") or obs.get("tool_name") or "").strip().lower()
                    if (obs.get("ok") and not obs.get("cache_hit") and not has_inline_wat
                            and req_tool in ("run_employee_validator_tool", "experimental_wasm")):
                        if req_sha in persisted_shas and str(obs.get("sha256") or "").lower() == req_sha:
                            persistent_reused.append(req_sha or req_name)
                            meta_tool = persisted_by_sha.get(req_sha) or {}
                            author_id = str(meta_tool.get("author_agent_id") or "")
                            persistent_attribution.append({
                                "sha256": req_sha,
                                "tool_name": str(meta_tool.get("tool_name") or req_name),
                                "author_agent_id": author_id or None,
                                "reused_by_agent_id": subject_agent_id,
                                "cross_employee": bool(author_id and author_id != subject_agent_id),
                            })
                    # Strip volatile wall-clock `observed_at` so replayed tool observations produce a deterministic checkpoint digest!
                    obs_stable = {k: v for k, v in obs.items() if k != "observed_at"} if isinstance(obs, dict) else obs
                    tool_obs.append({"request": request, "observation": obs_stable})
                if executed_any_new:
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
            "turns": turns,
            "tool_success": [bool(o["observation"].get("ok")) for o in tool_obs],
            "trace_id": last_res.get("trace_id"),
            "llm_calls": total_llm_calls,
            "input_tokens": total_input_tokens,
            "output_tokens": total_tokens,
            "cached_tokens": total_cached_tokens,
            "reasoning_tokens": total_reasoning_tokens,
            "total_tokens": total_combined_tokens,
            "retrieved_experience_ids": last_res.get("retrieved_experience_ids") or [],
            "retrieved_experience_authors": last_res.get("retrieved_experience_authors") or [],
            "tools_executed": [o["request"]["tool"] for o in tool_obs],
            "persistent_tools_reused": persistent_reused,
            "persistent_tool_attribution": persistent_attribution,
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
        if r.get("restored_from"):
            scores[r["condition"], r["case_index"]] = {k:r[k] for k in ("passed","reason","artifact_sha256")}
            continue
        if not r["ok"]:
            scores[(r["condition"], r["case_index"])] = {"passed": False, "reason": "TRIAL_UNAVAILABLE"}
            continue
        if key not in cache:
            from arena_score_worker import blind_score
            cache[key] = blind_score(r["output_text"], rubric, ARTIFACT_DIR, blind_id)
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
        "metrics_cases": len(wcag_vals),
        "mean_wcag_contrast": round(sum(wcag_vals) / len(wcag_vals), 2) if wcag_vals else None,
        "mean_accent_wcag": round(sum(acc_vals) / len(acc_vals), 2) if acc_vals else None,
        "total_llm_calls": sum(r["llm_calls"] for r in cond_runs),
        "total_output_tokens": sum(r["output_tokens"] for r in cond_runs),
        "tools_used": tools_used,
        "persistent_tools_reused": [t for r in cond_runs for t in r.get("persistent_tools_reused", [])],
        "persistent_tool_reuse_executions": sum(len(r.get("persistent_tools_reused") or []) for r in cond_runs),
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
    for adaptation in adaptations:
        receipt = adaptation.get("receipt")
        if receipt:
            routes.add((receipt.get("provider"), receipt.get("model")))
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
        arm_scores = [sc for (cond, _), sc in scores.items() if cond == arm]
        if arm_scores and all(sc["passed"] for sc in arm_scores):
            issues.add(f"{arm}_CEILING")
    return sorted(issues)


def _format_procedural_skill(row: dict[str, Any]) -> tuple[str, bool]:
    """Serialize employee-authored procedural skill content rather than bare title alone."""
    def _parse_list(raw_val: Any) -> list[str]:
        if isinstance(raw_val, list):
            return [str(x).strip() for x in raw_val if str(x).strip()]
        if isinstance(raw_val, str) and raw_val.strip():
            try:
                parsed = json.loads(raw_val)
                if isinstance(parsed, list):
                    return [str(x).strip() for x in parsed if str(x).strip()]
            except Exception:
                return [raw_val.strip()]
        return []
    title = str(row.get("title_ar") or "").strip()
    procedure = _parse_list(row.get("successful_outcomes_json"))
    conditions = _parse_list(row.get("applicable_conditions_json"))
    limitations = _parse_list(row.get("known_limitations_json"))
    parts = [f"العنوان: {title}"] if title else []
    if procedure:
        parts.append("الإجراء التطبيقي: " + " | ".join(procedure))
    if conditions:
        parts.append("شروط التطبيق: " + " | ".join(conditions))
    if limitations:
        parts.append("الحدود المعروفة: " + " | ".join(limitations))
    return "\n".join(parts), bool(procedure)


def _load_baseline_reusable_tools(tool_store: Path) -> list[dict[str, Any]]:
    """Reload pre-existing Arena persistent tools equally across all matched arms."""
    listed = _api("arena_list_persistent_tools", {})
    reloaded = []
    if not listed.get("ok") or not isinstance(listed.get("tools"), list):
        return reloaded
    for t in listed["tools"]:
        if t.get("tool_kind") == "declarative_validator" and isinstance(t.get("spec"), dict):
            checked = tool_exec.validate_employee_validator_spec(t["spec"])
            if not checked.get("ok") or checked.get("sha256") != t.get("sha256"):
                continue
            digest = checked["sha256"]
            path = tool_store / "persistent_tools" / (digest + ".json")
            expected = {**checked["spec"], "sha256": digest}
            if not path.is_file() or path.read_bytes() != json.dumps(expected, ensure_ascii=False, indent=2).encode():
                tool_exec.persist_employee_validator_tool(t["spec"], tool_store)
            reloaded.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t.get("purpose_ar") or "",
                "sha256": digest,
                "author_agent_id": t.get("author_agent_id") or None,
            })
        elif t.get("tool_kind") == "experimental_wasm" and isinstance(t.get("wat"), str):
            wat_sha = hashlib.sha256(t["wat"].encode("utf-8")).hexdigest()
            if wat_sha != t.get("sha256"):
                continue
            wdir = tool_store / "experimental_wasm"
            wdir.mkdir(parents=True, exist_ok=True)
            path = wdir / f"{wat_sha}.wat"
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != wat_sha:
                path.write_text(t["wat"], encoding="utf-8")
            reloaded.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t.get("purpose_ar") or "",
                "sha256": wat_sha,
                "author_agent_id": t.get("author_agent_id") or None,
            })
    return reloaded


def restore_trials(saved, protocol, resume_id):
    registration, report = saved["registration"], saved["report"]
    old = registration["protocol"]
    if (_sha256({**old, "rubric": protocol["rubric"]}) != registration["hash"] or registration["hash"] != report["preregistration_hash"]
            or old["batch_id"] != report["batch_id"] or any(old[k] != protocol[k] for k in
                ("conditions","rubric","calls_per_case_max","tokens_per_call_max",
                 "matched_tool_access_across_all_conditions","direct_hash","cases"))):
        raise RuntimeError("INCOMPATIBLE_CHECKPOINT")
    # Resume only within an unchanged implementation and treatment set.
    if old.get("cohort_model") != "sandbase_deepseek_free" or not protocol.get("release") or any(old.get(k) != protocol.get(k) for k in
            ("release", "cohort_model", "skills", "skill_sources", "endpoint", "matched_baseline_reusable_tools")):
        raise RuntimeError("INCOMPATIBLE_CHECKPOINT")
    restored, seen = {}, set()
    for phase, arms, cases in (("phase2_causal_synapse", SYN, PHASE2_UNSEEN_CASES),
                               ("phase4_fractal_composition", FRA, PHASE4_FRACTAL_UNSEEN_CASES)):
        for arm in arms:
            for row in report.get(phase, {}).get(arm, {}).get("case_details", []):
                if (not row["ok"] or not all(row["tool_success"]) or
                        row.get("reason") in ("MEASUREMENT_FAILED", "TRIAL_UNAVAILABLE", "QURAN_API_VERIFY_FAILED")):
                    continue
                # Negative pre-render measurements have no PNG by design.
                reason_str = str(row.get("reason") or "")
                pre_render = row.get("passed") is False and (
                    reason_str in {
                        "UNPARSEABLE_SPEC_JSON", "MISSING_HEADLINE_AR", "MISSING_REQUIRED_BODY_AR",
                        "MISSING_REQUIRED_CITATION_AR", "PLACEHOLDER_CITATION_REJECTED",
                        "MISSING_NUMERIC_QURAN_REF", "QURAN_TEXT_MISMATCH_WITH_OFFICIAL_API",
                    }
                    or reason_str.startswith("INVALID_SPEC:")
                    or reason_str.startswith("MISSING_EXPLICIT_FIELD:")
                )
                if not pre_render and not row.get("artifact_sha256"):
                    continue
                idx = row["case_index"]
                receipts = row["receipts"]
                if (type(idx) is not int or not 0 <= idx < len(cases) or (arm, idx) in restored
                        or row["condition"] != arm or row["case_id"] != cases[idx]["id"]
                        or row["case_sha256"] != protocol["cases"][row["case_id"]]
                        or not receipts or len(receipts) != row["llm_calls"]
                        or not all(isinstance(r, str) and r.strip() for r in receipts)
                        or len(set(receipts)) != len(receipts) or seen.intersection(receipts)
                        or type(row.get("passed")) is not bool or not row.get("reason")
                        or not all(isinstance(row.get(k), str) and len(row[k]) == 64
                                   and all(c in "0123456789abcdef" for c in row[k])
                                   for k in (("output_sha256",) if pre_render else ("output_sha256", "artifact_sha256")))
                        or row["routes"] != [["sandbase_deepseek_free","deepseek/deepseek-v4.1-flash:free"]]*row["llm_calls"]):
                    raise RuntimeError("UNVERIFIED_CHECKPOINT_RECEIPT")
                if arm in (SYN[3], FRA[4]):
                    key = "phase3_autonomous_adaptation" if arm == SYN[3] else "phase4_autonomous_adaptation"
                    adaptation = report.get(key) or {}
                    if not adaptation.get("ok") or not adaptation.get("adapted_strategy_ar"):
                        raise RuntimeError("MISSING_ADAPTATION_CHECKPOINT")
                seen.update(receipts)
                restored[arm, idx] = {**row, "restored_from":resume_id}
    return restored


def main() -> int:
    if not BRIDGE_KEY:
        print("ERROR: STUDIO_BRIDGE_KEY is required", file=sys.stderr)
        return 1

    pinned_model = (os.getenv("ARENA_PINNED_WORKERS_AI_MODEL") or "").strip()
    cohort_tag = "WAI-" if pinned_model else ""
    batch_id = (f"CAUSAL-{cohort_tag}" + os.environ["GITHUB_RUN_ID"]) if os.getenv("GITHUB_RUN_ID") else f"CAUSAL-{cohort_tag}{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"
    # Never mix a new Workers AI cohort with a prior SandBase checkpoint!
    resume_id = None if pinned_model else os.getenv("ARENA_RESUME_REPORT")
    state = _api("arena_diagnostic_inputs", {"resume_id": resume_id} if resume_id else {})
    if not state.get("ok") or len(state.get("skills", [])) != 2:
        raise RuntimeError("Unambiguous evidence-linked atomic skill pair required")
    pair = state["skills"]
    formatted_skills = [_format_procedural_skill(row) for row in pair]
    skills = [txt for txt, _ in formatted_skills]
    skills_have_procedural_body = all(has_proc for _, has_proc in formatted_skills)
    tool_store = ARTIFACT_DIR / "reloaded_tools" / batch_id
    tool_store.mkdir(parents=True, exist_ok=True)
    baseline_reusable_tools = _load_baseline_reusable_tools(tool_store)
    # Never put lookup answers, signatures or earlier benchmark output in B.
    raw = [row for row in state["evidence"] if row["source_type"] == "arena_real_artifact_ab_experiment"]
    if not raw or len(json.dumps(raw[0], ensure_ascii=False)) > 2200:
        raise RuntimeError("Missing or oversized direct experience")
    sources = {r["id"]: r["source_type"] for r in state["evidence"]}
    skill_sources = {row["id"]: [sources[e] for e in json.loads(row["supporting_evidence_ids_json"])] for row in pair}
    prereg_doc = {
        "batch_id": batch_id, "release": os.getenv("GITHUB_SHA"),
        "cohort_model": pinned_model or "sandbase_deepseek_free",
        "preregistered_at": os.getenv("ARENA_REGISTERED_AT") or datetime.now(timezone.utc).isoformat(),
        "rubric": PREREGISTERED_RUBRIC, "skills": pair, "skill_sources": skill_sources,
        "skills_have_procedural_body": skills_have_procedural_body,
        "direct_hash": _sha256(raw[0]),
        "conditions": list(SYN + FRA), "calls_per_case_max": 3, "tokens_per_call_max": 2048,
        "matched_tool_access_across_all_conditions": True,
        "new_tools_deferred_to_future_cohort": True,
        "matched_baseline_reusable_tools": [t["sha256"] for t in baseline_reusable_tools],
        "cases": {c["id"]: _sha256(c["prompt_ar"]) for c in CALIBRATION + PHASE2_UNSEEN_CASES + PHASE4_FRACTAL_UNSEEN_CASES},
        "endpoint": "paired all-gates pass rates (tools-only vs tools+SYNAPSE vs tools+adapt & FRACTAL vs strongest single skill), descriptive only",
    }
    restored = {}
    previous = {}
    if resume_id:
        restored = restore_trials(state["resume"], prereg_doc, resume_id)
        previous = state["resume"]["report"]
        prereg_doc["restored_from"] = resume_id
        prereg_doc["retained_outputs"] = sorted(r["output_sha256"] for r in restored.values())
    blocks = [("synapse", SYN, PHASE2_UNSEEN_CASES), ("fractal", FRA, PHASE4_FRACTAL_UNSEEN_CASES)]
    plan = evidence_index.missing_blocks(blocks, restored, prereg_doc["calls_per_case_max"])
    # Preserve the original block order for an in-progress preregistration.
    if resume_id:
        prior_order = state["resume"]["registration"]["protocol"].get("block_order", ["synapse", "fractal"])
        if sorted(prior_order) != ["fractal", "synapse"]:
            raise RuntimeError("INVALID_BLOCK_ORDER")
        plan.sort(key=lambda b: prior_order.index(b["block"]))
    prereg_doc["block_order"] = [b["block"] for b in plan]
    indexed = dict(evidence=state["evidence"], skills=pair, plan=plan)
    print(f"[GAPS] registered cells={sum(len(a)*len(c) for _,a,c in blocks)} "
          f"restored={len(restored)} remaining={sum(len(b['missing']) for b in plan)}", flush=True)
    evidence_index.publish(ARTIFACT_DIR, batch_id, trials=restored.values(), **indexed)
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
            batch_id=f"{batch_id}-cal{index}", skill_texts=modules, reusable_tools=baseline_reusable_tools)
        score = _blind_score_all(calibration, PREREGISTERED_RUBRIC)[condition, 0]
        metrics = {k:v for k,v in (score.get("metrics") or {}).items() if k not in ("surah", "ayah")}
        if score["reason"] in ("TRIAL_UNAVAILABLE", "QURAN_API_VERIFY_FAILED", "MEASUREMENT_FAILED"):
            return {"ok": False, "code": score["reason"]}
        return _api("arena_autonomous_adapt", {
            "employee_id": "AGT-11", "mode": mode,
            "prior_failures": [{"passed": score["passed"], "reason": score["reason"], "metrics": metrics}],
            "current_context": {"skills": modules} if modules else {},
            "correlation_id": f"{batch_id}-P{index+3}",
            **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
        })

    adapt_p3 = previous.get("phase3_autonomous_adaptation") or adapt(0, SYN[2], "synapse_adaptation", [])
    same_pair = resume_id and state["resume"]["registration"]["protocol"]["skills"] == pair
    adapt_p4 = (previous.get("phase4_autonomous_adaptation") if same_pair else None) or adapt(1, FRA[3], "fractal_composition_adaptation", skills)

    tool_reg_p3 = adapt_p3.get("persistent_tool_registration") or _register_and_reload_persistent_tool(adapt_p3, batch_id=f"{batch_id}-P3", employee_id="AGT-11", tool_store=tool_store)
    tool_reg_p4 = adapt_p4.get("persistent_tool_registration") or _register_and_reload_persistent_tool(adapt_p4, batch_id=f"{batch_id}-P4", employee_id="AGT-11", tool_store=tool_store)

    def adapted(result, tool_reg):
        if not result.get("ok"):
            return {"reusable_tools": baseline_reusable_tools}
        return {
            "adapted_strategy_ar": result["adapted_strategy_ar"],
            "reusable_tools": baseline_reusable_tools,
        }

    treatments = {
        SYN[0]: {"reusable_tools": baseline_reusable_tools},
        SYN[1]: {"raw_original_experience": raw[0], "reusable_tools": baseline_reusable_tools},
        SYN[2]: {"reusable_tools": baseline_reusable_tools},
        SYN[3]: adapted(adapt_p3, tool_reg_p3),
        FRA[0]: {"reusable_tools": baseline_reusable_tools},
        FRA[1]: {"skill_texts": skills[:1], "reusable_tools": baseline_reusable_tools},
        FRA[2]: {"skill_texts": skills[1:], "reusable_tools": baseline_reusable_tools},
        FRA[3]: {"skill_texts": skills, "reusable_tools": baseline_reusable_tools},
        FRA[4]: {"skill_texts": skills, **adapted(adapt_p4, tool_reg_p4)},
    }

    def compare(arms, cases):
        runs = []
        for arm in arms:
            runs.extend(_run_condition_on_cases(condition=arm, cases=cases, batch_id=batch_id,
                                                restored=restored, **treatments.get(arm, {})))
        scores = _blind_score_all(runs, PREREGISTERED_RUBRIC)
        return runs, scores, {arm: _summarize_condition(arm, runs, scores) for arm in arms}

    by_name = {name: (arms, cases) for name, arms, cases in blocks}
    outcomes = {}
    indexed_trials = dict(restored)
    for block in plan:
        name = block["block"]
        outcomes[name] = compare(*by_name[name])
        for arm, summary in outcomes[name][2].items():
            for trial in summary["case_details"]:
                indexed_trials[arm, trial["case_index"]] = trial
        evidence_index.publish(ARTIFACT_DIR, batch_id, trials=indexed_trials.values(), **indexed)
    runs_p2, scores_p2, p2_summary = outcomes["synapse"]
    runs_p4, scores_p4, p4_summary = outcomes["fractal"]
    issues = _issues(runs_p2 + runs_p4, {**scores_p2, **scores_p4}, [adapt_p3, adapt_p4])
    if not any(raw[0]["source_type"] in kinds for kinds in skill_sources.values()):
        issues.append("NO_ARTIFACT_EVIDENCE_FOR_SKILL_PAIR")
    if not skills_have_procedural_body:
        issues.append("FRACTAL_SKILLS_LACK_PROCEDURAL_BODY")

    a_rate = p2_summary[SYN[0]]["pass_rate_pct"]
    b_rate = p2_summary[SYN[1]]["pass_rate_pct"]
    c_rate = p2_summary[SYN[2]]["pass_rate_pct"]
    d_rate = p2_summary[SYN[3]]["pass_rate_pct"]
    f0_rate = p4_summary[FRA[0]]["pass_rate_pct"]
    f1_rate = p4_summary[FRA[1]]["pass_rate_pct"]
    f2_rate = p4_summary[FRA[2]]["pass_rate_pct"]
    f3_rate = p4_summary[FRA[3]]["pass_rate_pct"]
    f4_rate = p4_summary[FRA[4]]["pass_rate_pct"]
    strongest_single_name = FRA[1] if f1_rate >= f2_rate else FRA[2]
    strongest_single_rate = max(f1_rate, f2_rate)
    causal_contrasts = {
        "matched_tool_access": True,
        "phase2_tools_only_pass_rate_pct": a_rate,
        "phase2_tools_plus_direct_vs_tools_only_pp": round(b_rate - a_rate, 2),
        "phase2_tools_plus_synapse_vs_tools_only_pp": round(c_rate - a_rate, 2),
        "phase2_tools_plus_adapt_vs_tools_only_pp": round(d_rate - a_rate, 2),
        "phase2_tools_plus_adapt_vs_tools_synapse_pp": round(d_rate - c_rate, 2),
        "phase2_persistent_tool_registered": bool(tool_reg_p3.get("registered")),
        "phase2_persistent_tool_reuse_executions": p2_summary[SYN[3]]["persistent_tool_reuse_executions"],
        "phase4_baseline_pass_rate_pct": f0_rate,
        "phase4_strongest_single_skill": strongest_single_name,
        "phase4_strongest_single_skill_pass_rate_pct": strongest_single_rate,
        "phase4_fractal_composed_vs_strongest_single_pp": round(f3_rate - strongest_single_rate, 2),
        "phase4_fractal_adapted_vs_strongest_single_pp": round(f4_rate - strongest_single_rate, 2),
        "phase4_interference_detected": f3_rate < strongest_single_rate,
        "phase4_incremental_value_beyond_strongest_single": (f3_rate > strongest_single_rate) or (f4_rate > strongest_single_rate),
        "phase4_persistent_tool_registered": bool(tool_reg_p4.get("registered")),
        "phase4_persistent_tool_reuse_executions": p4_summary[FRA[4]]["persistent_tool_reuse_executions"],
    }

    report = {
        "status": "INCONCLUSIVE" if issues else "DESCRIPTIVE_ONLY",
        "issues": issues, "preregistration_id": registration["audit_id"],
        "batch_id": batch_id,
        "preregistration_hash": prereg_hash,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "additional_spend_usd": None, "billing_status": "REQUIRES_INDEPENDENT_READBACK",
        "causal_contrasts": causal_contrasts,
        "phase2_causal_synapse": p2_summary,
        "phase3_autonomous_adaptation": {
            "ok": bool(adapt_p3.get("ok")),
            "diagnosis_ar": adapt_p3.get("diagnosis_ar"),
            "adapted_strategy_ar": adapt_p3.get("adapted_strategy_ar"),
            "reusable_tool": adapt_p3.get("reusable_tool"),
            "persistent_tool_registration": tool_reg_p3,
            "receipt": adapt_p3.get("receipt"),
        },
        "phase4_fractal_composition": p4_summary,
        "phase4_autonomous_adaptation": {
            "ok": bool(adapt_p4.get("ok")),
            "interference_detected": adapt_p4.get("interference_detected"),
            "diagnosis_ar": adapt_p4.get("diagnosis_ar"),
            "adapted_strategy_ar": adapt_p4.get("adapted_strategy_ar"),
            "reusable_tool": adapt_p4.get("reusable_tool"),
            "persistent_tool_registration": tool_reg_p4,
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
        f"{report['status']} 🧪 OMEGA Matched Causal Diagnostic ({batch_id} | $0.00)\n"
        f"Phase 2 (Matched Tools): A(ToolsOnly)={a_rate}% | B(+Direct)={b_rate}% | C(+SYNAPSE)={c_rate}% | D(+Adapt)={d_rate}%\n"
        f"Δ(C-A)={causal_contrasts['phase2_tools_plus_synapse_vs_tools_only_pp']:+.1f}pp | Δ(D-A)={causal_contrasts['phase2_tools_plus_adapt_vs_tools_only_pp']:+.1f}pp | Δ(D-C)={causal_contrasts['phase2_tools_plus_adapt_vs_tools_synapse_pp']:+.1f}pp | PersistentToolReuse={causal_contrasts['phase2_persistent_tool_reuse_executions']}\n"
        f"Phase 4 (FRACTAL): F0={f0_rate}% | F1={f1_rate}% | F2={f2_rate}% | F3={f3_rate}% | F4={f4_rate}%\n"
        f"FRACTAL vs BestSingle({strongest_single_name}={strongest_single_rate}%): ΔF3={causal_contrasts['phase4_fractal_composed_vs_strongest_single_pp']:+.1f}pp | ΔF4={causal_contrasts['phase4_fractal_adapted_vs_strongest_single_pp']:+.1f}pp | ToolReuse={causal_contrasts['phase4_persistent_tool_reuse_executions']}\n"
        f"🖼️ مخرجات محفوظة: {gallery_info['artifact_count']} ملف (أُرسل {tg_delivery['sent']} نماذج مباشرة هنا)\n"
        + (f"📦 تحميل الأرشيف الكامل + معرض المقارنة (gallery.html): {run_link}" if run_link else "")
    )
    return 2 if issues and os.getenv("ARENA_REQUIRE_COMPLETE") else 0


if __name__ == "__main__":
    raise SystemExit(main())
