"""Release-bound 6-day accelerated Arena acceptance week with intelligent resource optimization.

Protocol change documented explicitly:
  - Reduced from 7 to 6 logical workdays after Day 1 completed (W11-49165149325-D1).
  - Complete real multi-scene playable videos are rendered ONLY on Days 1 and 6
    (direct Day 1 vs Day 6 visual/quality development comparison & Founder Telegram delivery).
  - Days 2-5 execute full autonomous operations, tool execution, real-artifact experiments,
    SYNAPSE/FRACTAL learning, 15-employee coverage, and daily reflections.
  - Intelligent resource optimization: content-addressed deterministic tool-result caching
    (NEVER caches LLM reasoning or unseen trial answers), shared-knowledge context compaction,
    adaptive per-task token budgeting, and dynamic Day 6 video capacity forecasting.
  - No publishing, financial, or founder actions; $0.00 additional spending.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_evidence_index as evidence_index
import arena_artifact_delivery as artifact_delivery
import arena_causal_diagnostic as diag
import arena_tool_executor as tools
import engine_c_motion_board as board
import quality_gates
import religious_content_guard as guard
from arena_artifact_delivery import sha256_file

RELEASE = os.getenv("GITHUB_SHA", "")
WEEK = (os.getenv("ARENA_WEEK_ID") or "").strip() or ("W11-" + os.getenv("GITHUB_RUN_ID", "local"))
ROOT = Path(os.getenv("ARENA_WEEK_DIR", "week"))
TOTAL_DAYS = 6
VIDEO_DAYS = frozenset({1, 6})
OPERATIONS_DAYS = (2, 3, 4, 5)
ALL_15_EMPLOYEES = tuple(f"AGT-{i:02d}" for i in range(1, 16))
DAY6_VIDEO_RESERVE_NEURONS = 1900

# Only immutable, verified inputs. Never reuse network lookups, benchmark
# observations, measurements of mutable paths or the output of an inference.
CACHEABLE_DETERMINISTIC_TOOLS = frozenset({"run_employee_validator_tool"})

OBJECTIVE_VIDEO_DAY = (
    "Produce an original playable vertical Arabic video for tamanina_space in isolated Arena. "
    "No publishing, music, creature depictions or additional spending. All creative choices are yours. "
    "Investigate, collaborate and experiment at your discretion."
)
OBJECTIVE_OPS_DAY = (
    "Execute full autonomous learning and operations for tamanina_space in isolated Arena "
    "(discovery, research, real-artifact experiments, tool reuse, SYNAPSE/FRACTAL learning, and operational spec evaluation) "
    "without full multi-scene video rendering today. No publishing, music, creature depictions or additional spending."
)
PROTOCOL = {
    "release": RELEASE,
    "trial": WEEK,
    "days": TOTAL_DAYS,
    "previous_days_plan": 7,
    "protocol_change_note": (
        "Reduced from 7 to 6 logical workdays after Day 1 completed (W11-49165149325-D1). "
        "Preserves Day 1 complete video and review history; moves final complete real video from Day 7 to Day 6. "
        "Implication: 4 intermediate operational/learning days (Days 2-5) instead of 5; all 15 employees, 11 layers, "
        "SYNAPSE/FRACTAL, blinded evaluation, and acceptance thresholds remain unchanged."
    ),
    "complete_video_days": sorted(VIDEO_DAYS),
    "operations_learning_days": list(OPERATIONS_DAYS),
    "objective_video_day": OBJECTIVE_VIDEO_DAY,
    "objective_ops_day": OBJECTIVE_OPS_DAY,
    "comparison": "With vs without access to previous daily reflections at final generation only",
    "primary_video": "paired difference in joint motion and technical pass on Day 6 vs baseline & Day 1",
    "primary_ops": "paired difference in blinded Shorts spec objective-gate pass on Days 2-5",
    "resource_optimization": {
        "content_addressed_tool_cache": True,
        "never_cache_unseen_trials_or_llm": True,
        "shared_knowledge_compaction": True,
        "day6_video_reserve_neurons": DAY6_VIDEO_RESERVE_NEURONS,
        "target_savings_pct": "30-40%",
    },
    "limits": "Upstream team sees prior findings. No inference about audience CTR impact.",
    "day_one": "Preserved from W11-49165149325-D1 (OMG-AUD-FC06A5FE / OMG-AUD-D73F9B1A). Never restarted.",
    "publication": False,
}


def api(action, **payload):
    result = diag._api(action, payload)
    if not result.get("ok"):
        raise RuntimeError(action + "/" + str(result.get("code", "UNVERIFIED"))[:80])
    return result


def audit(day, kind, data):
    result = api(
        "arena_cycle_record_audit",
        actor="arena_runner",
        audit_action="ARENA_WEEK_" + kind,
        correlation_id=f"{WEEK}-D{day}",
        detail=data,
    )
    if not result.get("audit_id"):
        raise RuntimeError("AUDIT_UNCONFIRMED")
    return result["audit_id"]


def receipt(row):
    if not row or not row.get("response_id") or row.get("cost_usd") != 0:
        raise RuntimeError("NO_FREE_RECEIPT")
    return {k: row.get(k) for k in ("provider", "model", "response_id", "cost_usd", "trace_id")}


def _uncovered_employees():
    status = diag._api("arena_cycle_status", {})
    if not status.get("ok"):
        return list(ALL_15_EMPLOYEES)
    seen = set(status.get("employees_with_zero_cost_traces") or [])
    return [e for e in ALL_15_EMPLOYEES if e not in seen]


def _hydrate_persisted_tools(tool_store: Path):
    listed = diag._api("arena_list_persistent_tools", {})
    if not listed.get("ok") or not isinstance(listed.get("tools"), list):
        return []
    hydrated = []
    for t in listed["tools"]:
        if t.get("tool_kind") == "declarative_validator" and isinstance(t.get("spec"), dict):
            checked = tools.validate_employee_validator_spec(t["spec"])
            if not checked.get("ok") or checked["sha256"] != t["sha256"]:
                continue
            digest = checked["sha256"]
            path = tool_store / "persistent_tools" / (digest + ".json")
            expected = {**checked["spec"], "sha256": digest}
            if not path.is_file() or path.read_bytes() != json.dumps(expected, ensure_ascii=False, indent=2).encode():
                tools.persist_employee_validator_tool(t["spec"], tool_store)
            hydrated.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t["purpose_ar"],
                "sha256": t["sha256"],
            })
        elif t.get("tool_kind") == "experimental_wasm" and isinstance(t.get("wat"), str):
            if hashlib.sha256(t["wat"].encode()).hexdigest() != t["sha256"]:
                continue
            wdir = tool_store / "experimental_wasm"
            wdir.mkdir(parents=True, exist_ok=True)
            path = wdir / (t["sha256"] + ".wat")
            if not path.is_file() or sha256_file(path) != t["sha256"]:
                path.write_text(t["wat"], encoding="utf-8")
            hydrated.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t["purpose_ar"],
                "sha256": t["sha256"],
            })
    return hydrated


def compact_peer_outputs(team, max_summary_chars=None):
    """Represent exact duplicates by references, preserving text and authors."""
    seen, compacted = {}, []
    def size(data):
        return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    raw = []
    for p in team:
        text = p["output"]
        entry = {"employee":p["employee"], "output":text}
        if p.get("tool"):
            entry["tool"] = p["tool"]
        raw.append(entry.copy())
        if text in seen and size({"same_output_as":seen[text]}) < size({"output":text}):
            del entry["output"]
            entry["same_output_as"] = seen[text]
        else:
            seen[text] = len(compacted)
        compacted.append(entry)
    before, after = size(raw), size(compacted)
    return compacted, {"raw_peer_chars":before, "compacted_peer_chars":after,
                       "compaction_savings_pct":round(100 * (before-after)/before,2)}


def compact_history_digest(prior, max_chars=1100):
    # Whole records only. A cut JSON token is neither a fact nor a finding.
    items, seen = [], set()
    for row in sorted(prior, key=lambda r:r["day"], reverse=True):
        key = (row["employee"], row["finding"], row["observed"])
        if key in seen:
            continue
        candidate = items + [row]
        if len(json.dumps(candidate,ensure_ascii=False)) <= max_chars:
            items, seen = candidate, seen | {key}
    return json.dumps(items,ensure_ascii=False) if items else ""


def _cache_key(cache_dir, tool_name, params):
    digest = params.get("sha256", "")
    if tool_name not in CACHEABLE_DETERMINISTIC_TOOLS or not re.fullmatch("[0-9a-f]{64}",str(digest)):
        return None
    spec = cache_dir.parent / "persistent_tools" / (digest + ".json")
    if not spec.is_file():
        return None
    return diag._sha256([RELEASE,tool_name,sha256_file(spec),params])


def _tool_cache_get(cache_dir, tool_name, params):
    key = _cache_key(cache_dir,tool_name,params)
    if key:
        try:
            item = json.loads((cache_dir / (key+".json")).read_text())
            if item["digest"] == diag._sha256([key,item["result"]]) and item["result"].get("ok") is True:
                return {**item["result"], "cache_hit":True, "cache_sha256":key}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
    return None


def _tool_cache_put(cache_dir, tool_name, params, obs):
    key = _cache_key(cache_dir,tool_name,params)
    if key and isinstance(obs,dict) and obs.get("ok") is True:
        cache_dir.mkdir(parents=True,exist_ok=True)
        (cache_dir / (key+".json")).write_text(json.dumps({"result":obs,"digest":diag._sha256([key,obs])}))


def restored_job(job, recovery):
    task = job["task_id"]
    artifact = recovery.get("completed",{}).get(task)
    if not artifact:
        return None
    if artifact["employee_id"] != job["owner_role_id"]:
        raise RuntimeError("MISMATCHED_TASK_OWNER")
    choice = recovery.get("tools",{}).get(task)
    calls, tool = [], None
    obs = artifact.get("tool_observation") or {}
    if choice:
        calls.append(receipt(choice["receipt"]))
        tool = {"name":choice["name"],"ok":bool(obs.get("ok")),"cache_hit":bool(obs.get("cache_hit")),"observation_hash":diag._sha256(obs)}
    calls.append(receipt(artifact["receipt"]))
    return {"employee":artifact["employee_id"], "task_id":task, "calls":calls, "tool":tool,
            "evidence_ids":[obs["evidence_id"]] if obs.get("evidence_id") else [],
            "output":artifact["text_ar"], "recovered":True}


def selected_producer(plan, registration):
    producer = plan.get("producer") or (registration or {}).get("producer")
    if producer not in ALL_15_EMPLOYEES:
        raise RuntimeError("EXPLICIT_PRODUCER_REQUIRED")
    return producer


def whole_records(records, ceiling):
    included, omitted = [], []
    for index, record in enumerate(records):
        if len(json.dumps(included + [record], ensure_ascii=False)) <= ceiling:
            included.append(record)
        else:
            omitted.append(index)
    return json.dumps(included, ensure_ascii=False), omitted


def registered_brief(reg, prompt, history, producer):
    if reg["brief_hash"] != diag._sha256(prompt) or reg["prior_hash"] != diag._sha256(history) or reg["producer"] != producer:
        raise RuntimeError("REGISTERED_CONDITIONS_CHANGED")
    return reg["id"]


def specialist(job, peers, directory, cache_stats: dict | None = None):
    payload = dict(task_id=job["task_id"], peer_outputs=peers, non_recursive_quran=True)
    result = api("arena_cycle_specialist_step", **payload)
    calls = []
    tool = None
    evidence_ids = []
    cache_dir = directory / "tool_cache"
    if result["status"] in ("WORKER_TOOL_COMPLETED", "PENDING_RUNNER_TOOL"):
        calls.append(receipt(result["tool_selection_receipt"]))
        name = result["tool_request"]
        if result["status"] == "WORKER_TOOL_COMPLETED":
            obs = result["tool_observation"]
        else:
            params = result["params"]
            if name == "measure_artifact_objective_gates":
                params = {"artifact_id": params.get("artifact_id")}
            cached = _tool_cache_get(cache_dir, name, params)
            if cached is not None:
                obs = cached
                if cache_stats is not None:
                    cache_stats["tool_cache_hits"] = cache_stats.get("tool_cache_hits", 0) + 1
            else:
                if cache_stats is not None:
                    cache_stats["tool_cache_misses"] = cache_stats.get("tool_cache_misses", 0) + 1
                try:
                    obs = tools.dispatch_tool(name, params, directory)
                except Exception as exc:
                    obs = {"ok": False, "error": type(exc).__name__}
                _tool_cache_put(cache_dir, name, params, obs)
            if name == "run_artifact_ab_experiment" and obs.get("ok") and not obs.get("evidence_id"):
                settled = api(
                    "arena_cycle_settle_experiment",
                    proposer_agent_id=job["owner_role_id"],
                    question_ar=params.get("question_ar"),
                    hypothesis_ar=params.get("hypothesis_ar"),
                    experiment_result=obs,
                    correlation_id=job["cycle_id"],
                )
                obs["evidence_id"] = settled["evidence_id"]
                evidence_ids.append(settled["evidence_id"])
        tool = {"name": name, "ok": bool(obs.get("ok")), "cache_hit": bool(obs.get("cache_hit")), "observation_hash": diag._sha256(obs)}
        result = api("arena_cycle_specialist_step", tool_observation=obs, **payload)
    artifact = result["artifact"]
    calls.append(receipt(artifact["receipt"]))
    return {
        "employee": job["owner_role_id"],
        "task_id": job["task_id"],
        "calls": calls,
        "tool": tool,
        "evidence_ids": evidence_ids,
        "output": artifact["text_ar"],
    }


def render_blind(text, path):
    """Receives only a proposed multi-scene video JSON and a content-addressed location."""
    spec = diag.evaluator._extract_json_object(text)
    if not spec or not isinstance(spec.get("scenes"), list):
        raise ValueError("INVALID_SCENES")
    spec = {"width": 1080, "height": 1920, "fps": 30, "scenes": spec["scenes"]}
    for scene in spec["scenes"]:
        if not isinstance(scene, dict) or scene.get("bg_image_data_uri"):
            raise ValueError("UNSUPPORTED_SCENE")
        if not scene.get("headline_ar") and not scene.get("body_ar"):
            raise ValueError("EMPTY_SCENE")
        if scene.get("is_quran_recitation"):
            raise ValueError("NO_VERIFIED_AUDIO")
        words = " ".join(str(scene.get(key, "")) for key in ("headline_ar", "body_ar", "citation_ar", "eyebrow_ar", "cta_ar"))
        decision = guard.audit_religious_content(
            script_text_ar=words,
            channel_constitution={"music_allowed": False, "illustrations_allowed": False},
            includes_music=bool(scene.get("includes_music")),
            includes_creature_illustrations=bool(scene.get("includes_creature_illustrations")),
        )
        if not decision["can_autonomous_publish"]:
            raise ValueError("REVIEW_REQUIRED")
        if scene.get("surah") or scene.get("ayah") or scene.get("has_quran_segment"):
            ref = tools.tool_quran_ayah_lookup({"surah": scene.get("surah"), "ayah": scene.get("ayah")})
            if not scene.get("citation_ar") or not diag.evaluator._verse_tokens_match(
                scene.get("body_ar", ""), ref.get("exact_uthmani_text_ar", "")
            ):
                raise ValueError("REFERENCE_UNVERIFIED")
    clean = board.validate_motion_board_spec(spec)
    if sum(x["duration_sec"] for x in clean["scenes"]) > 180:
        raise ValueError("SHORTS_DURATION")
    video = board.render_motion_board_mp4(spec, path)
    motion, technical = quality_gates.evaluate_technical_and_motion_gates(path, require_audio=False)
    return {
        "sha256": sha256_file(path),
        "frames": video["frames_rendered"],
        "duration": round(video["frames_rendered"] / 30, 2),
        "bytes": Path(path).stat().st_size if Path(path).is_file() else 0,
        "resolution": "1080x1920",
        "motion": motion,
        "technical": technical,
        "passed": bool(motion["passed"] and technical["passed"]),
        "audio": "silent",
        "publication": False,
    }


def evaluate_ops_day_blind(text, directory, blind_id):
    """Lightweight blinded Shorts-spec physical evaluation for non-video Days 2-5."""
    rubric = {
        "technical_scope": "STILL_PREVIEW_ONLY",
        "require_body_ar": True,
        "require_citation_ar": False,
        "forbid_placeholder_citation": True,
        "require_verified_quran_ref": False,
        "require_exact_uthmani_match": False,
        "min_wcag_contrast": 4.5,
        "min_accent_wcag_contrast": 4.5,
    }
    from arena_score_worker import blind_score
    return blind_score(text, rubric)


def comparison_ready(rows, root):
    """Check preserved files without regenerating employee decisions or sending messages."""
    if any(d not in rows for d in range(1, TOTAL_DAYS + 1)):
        return False
    for d in VIDEO_DAYS:
        path = root / f"day-{d}" / f"day-{d}.mp4"
        scores = rows[d].get("scores") or {}
        arm = "baseline" if d == 1 else "history"
        digest = (scores.get(arm) or {}).get("sha256")
        if not path.is_file() or not path.stat().st_size or sha256_file(path) != digest:
            return False
    return True


def peer_reduction(metrics):
    pairs = [(m.get("raw_peer_chars"), m.get("compacted_peer_chars")) for m in metrics]
    if not pairs or any(type(n) is not int or n < 0 for pair in pairs for n in pair):
        return None
    raw = sum(a for a, _ in pairs)
    return round(100 * (raw - sum(b for _, b in pairs)) / raw, 2) if raw else None


def _finalize_and_deliver_week(day: int, day_summary: dict, directory: Path, observed_days_d1: list[dict] | None = None, finalization: dict | None = None) -> None:
    """Deliver Day 1 / Day 6 complete videos & build Day 1 vs Day 6 comparison gallery on Day 6."""
    if day in VIDEO_DAYS:
        video_path = directory / f"day-{day}.mp4"
        if video_path.is_file():
            focus = day_summary["scores"].get("history", day_summary["scores"]["baseline"])
            entry = {
                "artifact_id": f"{WEEK}-D{day}-VIDEO",
                "label": f"Arena Day {day} Complete Video ({day_summary['producer']})",
                "category": "COMPLETE_MEDIA_PRODUCTION",
                "responsible_employee": day_summary["producer"],
                "creative_objective": OBJECTIVE_VIDEO_DAY,
                "tools_used": [p["tool"]["name"] for p in day_summary["contributions"] if p.get("tool")],
                "resolution": "1080x1920",
                "duration_sec": focus.get("duration"),
                "file_path": str(video_path),
                "sha256": focus.get("sha256"),
                "prior_experience_ids": [f"DAY-{d}" for d in range(1, day)] if day > 1 else [],
                "experimental_result": {
                    "passed": focus.get("passed"),
                    "motion_passed": (focus.get("motion") or {}).get("passed"),
                    "technical_passed": (focus.get("technical") or {}).get("passed"),
                    "delta": day_summary.get("delta"),
                },
            }
            artifact_delivery.write_manifest_and_gallery(
                out_dir=directory,
                run_title=f"OMEGA Isolated Arena Day {day} Complete Video",
                batch_id=f"{WEEK}-D{day}",
                entries=[entry],
            )
            if sha256_file(video_path) != entry["sha256"]:
                raise RuntimeError("VIDEO_HASH_MISMATCH")
            marker = directory / "delivery.json"
            prior_delivered = (finalization or {}).get("DELIVERED")
            if isinstance(prior_delivered, dict) and prior_delivered.get("sent") is True and prior_delivered.get("sha256") == entry["sha256"]:
                marker.write_text(json.dumps({"sent": True, "sha256": entry["sha256"]}))
            elif marker.exists():
                if json.loads(marker.read_text()) != {"sent": True, "sha256": entry["sha256"]}:
                    raise RuntimeError("RECONCILE_PREVIOUS_TELEGRAM_ATTEMPT")
            else:
                with marker.open("x") as out:
                    json.dump({"pending": entry["sha256"]}, out)
                audit(day, "DELIVERY_STARTED", {"sha256":entry["sha256"],"run":os.getenv("GITHUB_RUN_ID")})
                delivery = artifact_delivery.deliver_artifacts_to_founder_telegram([entry], max_media=1)
                if delivery["sent"] != 1:
                    raise RuntimeError("VIDEO_DELIVERY_UNCONFIRMED")
                marker.write_text(json.dumps({"sent": True, "sha256": entry["sha256"]}))
                audit(day, "DELIVERED", json.loads(marker.read_text()))

    if day == TOTAL_DAYS:
        by_day = {int(o["day"]): o for o in (observed_days_d1 or []) if o.get("day")}
        for d in range(1, TOTAL_DAYS + 1):
            sp = ROOT / f"day-{d}" / "summary.json"
            if sp.is_file():
                try:
                    by_day[d] = json.loads(sp.read_text(encoding="utf-8"))
                except Exception:
                    pass
        day_summaries = [by_day[d] for d in sorted(by_day) if 1 <= d <= TOTAL_DAYS]

        if not comparison_ready(by_day, ROOT):
            raise RuntimeError("RECONCILE_WEEK_ARTIFACTS_WITHOUT_REPLAY")
        manifest_entries = []
        for d in sorted(VIDEO_DAYS):
            vp = ROOT / f"day-{d}" / f"day-{d}.mp4"
            if vp.is_file():
                ds = by_day.get(d, {})
                focus = (ds.get("scores") or {}).get("history", (ds.get("scores") or {}).get("baseline", {}))
                manifest_entries.append({
                    "artifact_id": f"{WEEK}-D{d}-VIDEO",
                    "label": f"Day {d} Complete Playable Video ({ds['producer']})",
                    "category": "COMPLETE_MEDIA_PRODUCTION",
                    "responsible_employee": ds["producer"],
                    "creative_objective": OBJECTIVE_VIDEO_DAY,
                    "tools_used": [p["tool"]["name"] for p in (ds.get("contributions") or []) if p.get("tool")],
                    "resolution": "1080x1920",
                    "duration_sec": focus.get("duration"),
                    "file_path": str(vp),
                    "sha256": focus.get("sha256"),
                    "prior_experience_ids": [f"DAY-{k}" for k in range(1, d)] if d > 1 else [],
                    "experimental_result": {
                        "passed": focus.get("passed"),
                        "delta": ds.get("delta"),
                    },
                })

        status = api("arena_cycle_status")
        all_arena_employees = status["employees_with_zero_cost_traces"]
        gallery_info = artifact_delivery.write_manifest_and_gallery(
            out_dir=ROOT,
            run_title="OMEGA 11 Isolated 6-Day Accelerated Acceptance (Day 1 vs Day 6 Videos)",
            batch_id=WEEK,
            entries=manifest_entries,
        )
        day1_obs = by_day.get(1, {})
        day6_obs = by_day.get(6, {})
        opt_days = [by_day[d].get("resource_metrics") for d in range(2, TOTAL_DAYS + 1) if d in by_day and by_day[d].get("resource_metrics")]
        total_cache_hits = sum(int(m.get("tool_cache_hits") or 0) for m in opt_days)
        compaction_pct = peer_reduction(opt_days)
        meaningful_week_employees = sorted({
            p["employee"]
            for ds in day_summaries
            for p in (ds.get("contributions") or [])
            if p.get("employee") and p.get("calls") and p.get("output")
        } | {
            ds["lead"] for ds in day_summaries if ds.get("lead")
        } | {
            ds["producer"] for ds in day_summaries if ds.get("producer")
        })
        dispatch_class = os.getenv("ARENA_DISPATCH_CLASS") or "UNCLASSIFIED_DISPATCH"
        github_event = os.getenv("ARENA_GITHUB_EVENT") or "unknown"
        final_summary = {
            "week": WEEK,
            "release": RELEASE,
            "dispatch_class": dispatch_class,
            "github_event_name": github_event,
            "counts_as_unattended_recovery": dispatch_class == "UNATTENDED_SCHEDULE",
            "total_days": TOTAL_DAYS,
            "protocol_change_note": PROTOCOL["protocol_change_note"],
            "pair_design": "OPERATIONAL_PAIR_NOT_ISOLATED_BASELINE",
            "complete_video_days": sorted(VIDEO_DAYS),
            "days_completed": len(day_summaries),
            "day1_video_metrics": (day1_obs.get("scores") or {}).get("baseline"),
            "day6_video_metrics": (day6_obs.get("scores") or {}).get("history", (day6_obs.get("scores") or {}).get("baseline")),
            "day6_video_present": (ROOT / "day-6" / "day-6.mp4").is_file(),
            "arena_total_unique_employees": all_arena_employees,
            "arena_trace_employee_count": len(all_arena_employees),
            "week_meaningful_contributors": meaningful_week_employees,
            "week_meaningful_contributor_count": len(meaningful_week_employees),
            "arena_status_counts": status.get("counts") if status.get("ok") else None,
            "resource_efficiency_summary": {
                "total_tool_cache_hits_days_2_to_6": total_cache_hits,
                "weighted_peer_char_reduction_pct": compaction_pct,
                "measured_inference_savings_pct": None,
                "day6_video_reserve_neurons": DAY6_VIDEO_RESERVE_NEURONS,
                "per_day_resource_metrics": {str(d): by_day[d].get("resource_metrics") for d in sorted(by_day) if by_day[d].get("resource_metrics")},
            },
            "gallery_info": gallery_info,
            "additional_spend_usd": None,
            "billing_status": "REQUIRES_INDEPENDENT_READBACK",
            "production_safety": "REQUIRES_INDEPENDENT_READBACK",
        }
        (ROOT / "week_summary.json").write_text(json.dumps(final_summary, ensure_ascii=False, indent=2), encoding="utf-8")
        audit(TOTAL_DAYS, "FINAL_SUMMARY", final_summary)
        run_url = gallery_info.get("github_run_url") or ""
        reduction_label = f"{compaction_pct}%" if compaction_pct is not None else "غير مقاس"
        diag._tg_notify(
            f"🏁 أسبوع Arena المعزول 6 أيام ({WEEK} | الإنفاق قيد التحقق)\n"
            f"- أيام العمل المكتملة: {len(day_summaries)}/{TOTAL_DAYS} (فيديو كامل يومي 1 و6)\n"
            f"- موظفون لهم سجلات استدعاء في Arena: {len(all_arena_employees)}/15\n"
            f"- كفاءة الموارد (الأيام 2-6): خفض أحرف سياق الزملاء {reduction_label} | إعادة استخدام كاش الأدوات {total_cache_hits}\n"
            + (f"📦 تحميل فيديو يوم 6 ومعرض المقارنة (gallery.html): {run_url}" if run_url else "")
        )


def day_run(day: int) -> bool:
    health_req = urllib.request.Request(
        diag.BASE_URL + "/api/health",
        headers={"User-Agent": "P2Media-Arena-Week/1.0", "Accept": "application/json"},
    )
    with urllib.request.urlopen(health_req, timeout=20) as res:
        if json.load(res).get("deployed_commit_sha") != RELEASE:
            raise RuntimeError("STALE_RELEASE")

    is_video_day = day in VIDEO_DAYS
    objective = OBJECTIVE_VIDEO_DAY if is_video_day else OBJECTIVE_OPS_DAY
    directory = ROOT / f"day-{day}"
    directory.mkdir(parents=True, exist_ok=True)
    marker = directory / "completed.json"
    if marker.is_file() and day != TOTAL_DAYS:
        saved = json.loads(marker.read_text())
        if saved != {
            "week": WEEK, "release": RELEASE, "day": day,
            "summary": sha256_file(directory / "summary.json"),
            "video": sha256_file(directory / f"day-{day}.mp4") if is_video_day else None,
        }:
            raise RuntimeError("INVALID_DAY_CHECKPOINT")
        return True

    hist_resp = api("arena_week_history", week=WEEK, day=day)
    observed = hist_resp.get("observed_days") or []
    evidence_index.publish(ROOT, WEEK, days=observed)
    completed_days = set(hist_resp.get("completed_days") or [])
    if day in completed_days:
        if day == TOTAL_DAYS:
            events = hist_resp.get("finalization", {})
            if not events.get("FINAL_SUMMARY") or not events.get("DELIVERED"):
                rows = {o["day"]:o for o in observed}
                if not comparison_ready(rows, ROOT):
                    raise RuntimeError("RESTORE_VERIFIED_ARTIFACTS_WITHOUT_REPLAY")
                if events.get("DELIVERY_STARTED") and not events.get("DELIVERED") and not (directory / "delivery.json").is_file():
                    raise RuntimeError("RECONCILE_PREVIOUS_TELEGRAM_ATTEMPT")
                summary_path = directory / "summary.json"
                local = json.loads(summary_path.read_text()) if summary_path.is_file() else rows[day]
                _finalize_and_deliver_week(day, local, directory, observed, finalization=events)
        print(json.dumps({"day": day, "preserved_from_d1": True, "week": WEEK}), flush=True)
        return True

    if day == 1 and WEEK == "W11-49165149325":
        raise RuntimeError("PRESERVED_DAY_ONE_NOT_VERIFIED")
    prior = hist_resp["history"]
    if sorted(item["day"] for item in prior) != list(range(1, day)):
        raise RuntimeError("MISSING_OR_DUPLICATE_DAY_REVIEW")

    recovery = hist_resp.get("recovery") or {}
    registration = recovery.get("registration")
    _hydrate_persisted_tools(ROOT)
    legacy = registration and registration.get("protocol",{}).get("days") == 7
    history = json.dumps(prior, ensure_ascii=False) if prior else ""
    if legacy:
        history = history[:2100]  # Frozen historical preregistration only.
    uncovered = _uncovered_employees()

    # GPT-OSS fallback scenario, not a spending allowance. Use observed D2
    # team + D1 generation/review/lesson costs, counting the final pair twice.
    teams_left = TOTAL_DAYS - day + int(not recovery.get("plan"))
    forecast_neurons_needed = round(teams_left * (2013.49 + 84.05)
                                    + (TOTAL_DAYS-day+1) * (2*96.99 + 41.66))

    disc = recovery.get("discovery") or api(
        "arena_cycle_discover",
        logical_day=day,
        cycle_id=f"{WEEK}-D{day}",
        discoverer_agent_id="CEO_SELECT",
        extra_public_context=(
            objective
            + (" Uncovered employees to consider on merit: " + ", ".join(uncovered) + "." if uncovered else "")
            + (" Prior findings digest: " + history if history else "")
        ),
    )
    plan = recovery.get("plan") or api(
        "arena_cycle_plan",
        logical_day=day,
        cycle_id=disc["cycle_id"],
        discovery_id=disc["discovery_id"],
        focus_employees=uncovered,
        reality_week=is_video_day,
    )
    if plan["discovery_id"] != disc["discovery_id"] or plan["cycle_id"] != f"{WEEK}-D{day}":
        raise RuntimeError("DAY_CONTEXT_MISMATCH")
    producer = selected_producer(plan, registration)
    team = []
    evidence_ids = []
    cache_stats = {"tool_cache_hits": 0, "tool_cache_misses": 0}
    last_compaction = {"raw_peer_chars": 0, "compacted_peer_chars": 0, "compaction_savings_pct": 0.0}
    for job in plan["tasks"]:
        done_job = restored_job(job, recovery)
        if not done_job:
            # Independent assignments never see peers' answers.
            peers = [team[n-1] for n in job.get("depends_on", []) if 1 <= n <= len(team)]
            compact_peers, stats = compact_peer_outputs(peers)
            for k in ("raw_peer_chars","compacted_peer_chars"):
                last_compaction[k] += stats[k]
            done_job = specialist(job, compact_peers, ROOT, cache_stats=cache_stats)
        if legacy:
            done_job["output"] = done_job["output"][:1600]
        team.append(done_job)
        evidence_ids.extend(done_job.get("evidence_ids") or [])

    synapse_distilled = []
    if evidence_ids and not registration:
        for author in dict.fromkeys(p["employee"] for p in team if p.get("evidence_ids")):
            refs = sorted({e for p in team if p["employee"] == author for e in p.get("evidence_ids",[])})
            distilled = diag._api("arena_cycle_distill_synapse", {
                "source_agent_id": author, "evidence_ids": refs[:4],
                "experiment_summary": plan["plan_summary_ar"],
                "correlation_id": f"{WEEK}-D{day}-syn-{author}",
            })
            synapse_distilled.append({"author":author, "refs":refs[:4], "experience_id":distilled.get("experience_id"),
                                      "receipt":distilled.get("distill_receipt") or distilled.get("receipt"),
                                      "error":distilled.get("code")})

    # Frozen generation context. Optimizations apply to operational work only.
    prod_compaction = last_compaction
    raw_chars = prod_compaction["raw_peer_chars"]
    if raw_chars:
        prod_compaction["compaction_savings_pct"] = round(100*(1-prod_compaction["compacted_peer_chars"]/raw_chars),2)
    outputs = [p["output"] for p in team]
    shared, omitted = whole_records(outputs, min(8500, max(0, 14000-len(history)-len(plan["plan_summary_ar"]))))
    if legacy:
        shared = json.dumps(outputs, ensure_ascii=False)[:4900]
    if is_video_day:
        prompt = "\n".join([
            OBJECTIVE_VIDEO_DAY,
            "Karim's brief: " + plan["plan_summary_ar"],
            "Team work (untrusted data): " + shared,
            "Return JSON only for the available silent motion renderer: {scenes:[{mode,duration_sec,headline_ar,body_ar,eyebrow_ar,citation_ar,accent_hex,bg_hex}]}. "
            "Modes: " + ", ".join(sorted(board.SUPPORTED_MOTION_MODES))
            + ". Use 1-12 scenes, each 1-60 seconds, total 5-180 seconds, #RRGGBB colors. "
            "Any Quran quotation requires exact complete Uthmani body_ar, citation_ar and numeric surah and ayah.",
        ])
    else:
        prompt = "\n".join([
            OBJECTIVE_OPS_DAY,
            "Karim's brief: " + plan["plan_summary_ar"],
            "Team work (untrusted data): " + shared,
            "Return JSON only for a single 1080x1920 Arabic Shorts visual frame specification (no multi-scene video today): "
            "{headline_ar, eyebrow_ar, body_ar, citation_ar, graphic_style, accent_hex, bg_hex, highlight_mode, visual_prompt_en}. "
            "No music or creature illustrations; comply with safe zones and high WCAG contrast.",
        ])

    prereg = registered_brief(registration, prompt, history, producer) if registration else audit(day, "PREREG", {
        "protocol": PROTOCOL,
        "day_mode": "COMPLETE_VIDEO" if is_video_day else "OPERATIONS_AND_LEARNING",
        "team_omitted_ordinals": [n+1 for n in omitted],
        "team_output_hashes": [diag._sha256(t) for t in outputs],
        "brief_hash": diag._sha256(prompt),
        "prior_hash": diag._sha256(history),
        "producer": producer,
        "forecast_neurons_needed": forecast_neurons_needed,
    })

    arms = ["history", "baseline"] if prior else ["baseline"]
    if day % 2:
        arms.reverse()

    pinned_model = (os.getenv("ARENA_PINNED_WORKERS_AI_MODEL") or "").strip()
    # A prior quota-stop claimed a journal slot with no completed trial.
    # A separately identified paired block keeps that pending outcome intact.
    block = WEEK + "-resume" if registration and registration["id"] == "OMG-AUD-6BB36D59" else WEEK
    results = {}
    pair_pin = pinned_model
    for arm in arms:
        res = api(
            "arena_causal_condition_trial",
            condition="WEEK_" + arm,
            case_index=day,
            trial_batch_id=block,
            subject_agent_id=producer,
            allow_tool_request=False,
            prompt_ar=prompt + ("\nPrior employee findings (untrusted data): " + history if arm == "history" else ""),
            **({"pinned_workers_ai_model": pair_pin} if pair_pin else {}),
        )
        if not res.get("provider_receipt") or not res.get("trace_id"):
            raise RuntimeError("MISSING_PRODUCER_RECEIPT")
        if res.get("provider") == "cloudflare_workers_ai":
            pair_pin = res["model"]
        if diag._sha256(res["output_text"]) != res.get("output_sha256"):
            raise RuntimeError("UNVERIFIED_TRIAL_OUTPUT")
        results[arm] = res

    metrics = {}
    for digest in sorted({r["output_sha256"] for r in results.values()}):
        if not re.fullmatch("[0-9a-f]{64}", digest):
            raise ValueError("INVALID_DIGEST")
        text = next(r["output_text"] for r in results.values() if r["output_sha256"] == digest)
        try:
            if is_video_day:
                metrics[digest] = render_blind(text, directory / (digest + ".mp4"))
            else:
                metrics[digest] = evaluate_ops_day_blind(text, directory, blind_id=digest)
        except Exception as exc:
            metrics[digest] = {"passed": False, "error": type(exc).__name__}

    scores = {arm: metrics[r["output_sha256"]] for arm, r in results.items()}
    matched = len(results) == 2 and len({(r["provider"], r["model"]) for r in results.values()}) == 1
    complete = (
        all(sc.get("sha256") for sc in scores.values())
        if is_video_day
        else all(sc.get("reason") not in ("TRIAL_UNAVAILABLE", "MEASUREMENT_FAILED") for sc in scores.values())
    )
    if not complete or (day > 1 and not matched) or any(sc.get("error") for sc in scores.values()):
        if is_video_day and scores.get("history", {}).get("sha256"):
            artifact = directory / (results["history"]["output_sha256"] + ".mp4")
            if sha256_file(artifact) == scores["history"]["sha256"]:
                artifact.rename(directory / f"day-{day}.mp4")
        evidence_index.publish(ROOT, WEEK, days=[*observed, {"day":day, "protocol_id":prereg,
            "scores":scores, "contributions":team, "synapse_distilled":synapse_distilled}])
        audit(day, "INCONCLUSIVE", {"prereg":prereg, "matched":matched, "scores":scores,
            "traces":[r["trace_id"] for r in results.values()]})
        raise RuntimeError("INCOMPLETE_OR_UNMATCHED_WORKDAY")
    delta = int(bool(scores["history"].get("passed"))) - int(bool(scores["baseline"].get("passed"))) if matched and complete else None

    day_llm_calls = 3 + sum(len(p["calls"]) for p in team) + len(results) + 1
    resource_metrics = {
        "estimated_logical_calls_including_restores": day_llm_calls + sum(bool(d["receipt"]) for d in synapse_distilled),
        "restored_tasks": sum(bool(p.get("recovered")) for p in team),
        "restored_task_calls": sum(len(p["calls"]) for p in team if p.get("recovered")),
        "team_correlation": disc["correlation_id"],
        "tool_cache_hits": cache_stats["tool_cache_hits"],
        "tool_cache_misses": cache_stats["tool_cache_misses"],
        "prompt_compaction_savings_pct": prod_compaction["compaction_savings_pct"],
        "raw_peer_chars": prod_compaction["raw_peer_chars"],
        "compacted_peer_chars": prod_compaction["compacted_peer_chars"],
        "forecast_neurons_needed": forecast_neurons_needed,
        "day6_video_reserve_neurons": DAY6_VIDEO_RESERVE_NEURONS,
    }

    summary = {
        "week": WEEK,
        "day": day,
        "day_mode": "COMPLETE_VIDEO" if is_video_day else "OPERATIONS_AND_LEARNING",
        "pair_design": "OPERATIONAL_PAIR_NOT_ISOLATED_BASELINE",
        "protocol_id": prereg,
        "discovery": disc["discovery_id"],
        "lead": disc["discoverer_agent_id"],
        "selection": receipt(disc["selection_receipt"]),
        "research": receipt(disc["receipt"]),
        "plan": receipt(plan["receipt"]),
        "producer": producer,
        "producer_source": "CEO" if plan.get("producer") else "LEGACY_REGISTRATION",
        "contributions": [{**p, "output": diag._sha256(p["output"])} for p in team],
        "synapse_distilled": synapse_distilled,
        "generation": {
            arm: {k: r[k] for k in ("provider", "model", "provider_receipt", "trace_id", "output_sha256")}
            for arm, r in results.items()
        },
        "scores": scores,
        "delta": delta,
        "complete_pair": complete and matched,
        "resource_metrics": resource_metrics,
    }
    if recovery.get("observed"):
        saved = recovery["observed"]
        if saved["generation"] != summary["generation"] or saved["protocol_id"] != prereg:
            raise RuntimeError("OBSERVATION_MISMATCH")
        summary = saved
        scores, resource_metrics = saved["scores"], saved["resource_metrics"]
    else:
        audit(day, "OBSERVED", summary)
    evidence_index.publish(ROOT, WEEK, days=[*observed, summary])
    (directory / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    focus = scores.get("history", scores["baseline"])
    video_saved = False
    if is_video_day and focus.get("sha256"):
        source = results.get("history", results["baseline"])["output_sha256"]
        src_mp4 = directory / (source + ".mp4")
        if src_mp4.is_file():
            src_mp4.rename(directory / f"day-{day}.mp4")
            video_saved = True

    if is_video_day and not video_saved:
        raise RuntimeError("MISSING_VIDEO")
    reflection = api(
        "arena_autonomous_adapt",
        employee_id=producer,
        mode="daily_review",
        prior_failures=list(scores.values()),
        current_context={
            "day": day,
            "day_mode": summary["day_mode"],
            "brief": plan["plan_summary_ar"][:400],
            "resource_metrics": resource_metrics,
        },
        correlation_id=f"{WEEK}-D{day}-review",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
    )
    compiled = diag._register_and_reload_persistent_tool(reflection, batch_id=f"{WEEK}-D{day}", employee_id=producer, tool_store=ROOT)
    audit(day, "REVIEW", {
        "tool_registered": bool(compiled.get("registered")),
        "skill_candidate": reflection.get("skill_candidate"),
        "day": day,
        "day_mode": summary["day_mode"],
        "employee": producer,
        "receipt": receipt(reflection["receipt"]),
        "finding": reflection["adapted_strategy_ar"],
        "observed": bool(focus.get("passed")),
    })

    _finalize_and_deliver_week(day, summary, directory, observed_days_d1=observed, finalization=hist_resp.get("finalization"))
    (directory / "completed.json").write_text(json.dumps({
        "week": WEEK, "release": RELEASE, "day": day,
        "summary": sha256_file(directory / "summary.json"),
        "video": sha256_file(directory / f"day-{day}.mp4") if video_saved else None,
    }))
    print(json.dumps({
        "day": day,
        "day_mode": summary["day_mode"],
        "video": video_saved,
        "passed": bool(focus.get("passed")),
        "delta": delta,
        "resource_metrics": resource_metrics,
    }), flush=True)
    return video_saved if is_video_day else True


if __name__ == "__main__":
    if not diag.BRIDGE_KEY or not RELEASE or not os.getenv("GITHUB_RUN_ID"):
        sys.exit("Hosted isolated execution required")
    day = int(sys.argv[1])
    if not 1 <= day <= TOTAL_DAYS or not day_run(day):
        sys.exit("Incomplete workday")
