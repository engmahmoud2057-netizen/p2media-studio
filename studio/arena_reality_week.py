"""Release-bound 7-day accelerated Arena week.

Complete real multi-scene playable videos are rendered ONLY on Days 1 and 7
(for direct Day 1 vs Day 7 visual/quality development comparison and Founder
Telegram delivery). Days 2-6 execute full autonomous operations, tool execution,
real-artifact experiments, SYNAPSE/FRACTAL learning, 15-employee coverage, and
daily reflections without redundant multi-scene video rendering.
No publishing, financial, or founder actions; $0.00 additional spending.
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_artifact_delivery as artifact_delivery
import arena_causal_diagnostic as diag
import arena_tool_executor as tools
import engine_c_motion_board as board
import quality_gates
import religious_content_guard as guard
from arena_artifact_delivery import sha256_file

RELEASE = os.getenv("GITHUB_SHA", "")
WEEK = "W11-" + os.getenv("GITHUB_RUN_ID", "local")
ROOT = Path(os.getenv("ARENA_WEEK_DIR", "week"))
VIDEO_DAYS = frozenset({1, 7})
ALL_15_EMPLOYEES = tuple(f"AGT-{i:02d}" for i in range(1, 16))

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
    "days": 7,
    "complete_video_days": sorted(VIDEO_DAYS),
    "operations_learning_days": [2, 3, 4, 5, 6],
    "objective_video_day": OBJECTIVE_VIDEO_DAY,
    "objective_ops_day": OBJECTIVE_OPS_DAY,
    "comparison": "With vs without access to previous daily reflections at final generation only",
    "primary_video": "paired difference in joint motion and technical pass on Day 7 vs baseline & Day 1",
    "primary_ops": "paired difference in blinded Shorts spec objective-gate pass on Days 2-6",
    "limits": "Upstream team sees prior findings. No inference about audience CTR impact.",
    "day_one": "No previous reflections. Single baseline complete real video. No duplicate generation.",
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
    missing = [e for e in ALL_15_EMPLOYEES if e not in seen]
    return missing


def _hydrate_persisted_tools(tool_store: Path):
    listed = diag._api("arena_list_persistent_tools", {})
    if not listed.get("ok") or not isinstance(listed.get("tools"), list):
        return []
    hydrated = []
    for t in listed["tools"]:
        if t.get("tool_kind") == "declarative_validator" and isinstance(t.get("spec"), dict):
            tools.persist_employee_validator_tool(t["spec"], tool_store)
            hydrated.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t["purpose_ar"],
                "sha256": t["sha256"],
            })
        elif t.get("tool_kind") == "experimental_wasm" and isinstance(t.get("wat"), str):
            wdir = tool_store / "experimental_wasm"
            wdir.mkdir(parents=True, exist_ok=True)
            (wdir / f"{t['sha256']}.wat").write_text(t["wat"], encoding="utf-8")
            hydrated.append({
                "tool_kind": t["tool_kind"],
                "tool_name": t["tool_name"],
                "purpose_ar": t["purpose_ar"],
                "sha256": t["sha256"],
            })
    return hydrated


def specialist(job, peers, directory):
    payload = dict(task_id=job["task_id"], peer_outputs=peers, non_recursive_quran=True)
    result = api("arena_cycle_specialist_step", **payload)
    calls = []
    tool = None
    evidence_ids = []
    if result["status"] in ("WORKER_TOOL_COMPLETED", "PENDING_RUNNER_TOOL"):
        calls.append(receipt(result["tool_selection_receipt"]))
        name = result["tool_request"]
        if result["status"] == "WORKER_TOOL_COMPLETED":
            obs = result["tool_observation"]
        else:
            params = result["params"]
            if name == "measure_artifact_objective_gates":
                params = {"artifact_id": params.get("artifact_id")}
            try:
                obs = tools.dispatch_tool(name, params, directory)
            except Exception as exc:
                obs = {"ok": False, "error": type(exc).__name__}
            if name == "run_artifact_ab_experiment" and obs.get("ok"):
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
        tool = {"name": name, "ok": bool(obs.get("ok")), "observation_hash": diag._sha256(obs)}
        result = api("arena_cycle_specialist_step", tool_observation=obs, **payload)
    artifact = result["artifact"]
    calls.append(receipt(artifact["receipt"]))
    return {
        "employee": job["owner_role_id"],
        "task_id": job["task_id"],
        "calls": calls,
        "tool": tool,
        "evidence_ids": evidence_ids,
        "output": artifact["text_ar"][:1600],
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
    motion, technical = quality_gates.evaluate_technical_and_motion_gates(path)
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
    """Lightweight blinded Shorts-spec physical evaluation for non-video Days 2-6 (no multi-scene video)."""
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
    return diag.evaluator._score_blind_output(
        output_text=text,
        rubric=rubric,
        artifact_dir=directory,
        blind_id=blind_id,
    )


def _finalize_and_deliver_week(day: int, day_summary: dict, directory: Path) -> None:
    """Deliver Day 1 / Day 7 complete videos & build week comparison gallery on Day 7."""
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
            marker = directory / "delivery.json"
            if marker.exists():
                if json.loads(marker.read_text()) != {"sent":True, "sha256":entry["sha256"]}:
                    raise RuntimeError("RECONCILE_PREVIOUS_TELEGRAM_ATTEMPT")
            else:
                with marker.open("x") as out:
                    json.dump({"pending":entry["sha256"]},out)
                delivery = artifact_delivery.deliver_artifacts_to_founder_telegram([entry], max_media=1)
                if delivery["sent"] != 1:
                    raise RuntimeError("VIDEO_DELIVERY_UNCONFIRMED")
                marker.write_text(json.dumps({"sent":True, "sha256":entry["sha256"]}))

    if day == 7:
        day_summaries = []
        manifest_entries = []
        for d in range(1, 8):
            sp = ROOT / f"day-{d}" / "summary.json"
            if sp.is_file():
                try:
                    ds = json.loads(sp.read_text(encoding="utf-8"))
                    day_summaries.append(ds)
                except Exception:
                    pass
            vp = ROOT / f"day-{d}" / f"day-{d}.mp4"
            if d in VIDEO_DAYS and vp.is_file():
                ds = next((x for x in day_summaries if x.get("day") == d), {})
                focus = (ds.get("scores") or {}).get("history", (ds.get("scores") or {}).get("baseline", {}))
                manifest_entries.append({
                    "artifact_id": f"{WEEK}-D{d}-VIDEO",
                    "label": f"Day {d} Complete Playable Video ({ds.get('producer', 'AGT-11')})",
                    "category": "COMPLETE_MEDIA_PRODUCTION",
                    "responsible_employee": ds.get("producer") or "AGT-11",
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

        if len(day_summaries) != 7 or len(manifest_entries) != 2:
            raise RuntimeError("INCOMPLETE_WEEK_ARTIFACTS")
        status = api("arena_cycle_status")
        week_employees = sorted({
            emp
            for ds in day_summaries
            for emp in (["AGT-01", ds.get("lead"), ds.get("producer")] + [c.get("employee") for c in ds.get("contributions") or []])
            if isinstance(emp, str) and emp.startswith("AGT-")
        })
        all_arena_employees = status["employees_with_zero_cost_traces"]
        gallery_info = artifact_delivery.write_manifest_and_gallery(
            out_dir=ROOT,
            run_title="OMEGA 11 Isolated 7-Day Accelerated Week (Day 1 vs Day 7 Videos)",
            batch_id=WEEK,
            entries=manifest_entries,
        )
        final_summary = {
            "week": WEEK,
            "release": RELEASE,
            "complete_video_days": sorted(VIDEO_DAYS),
            "days_completed": len(day_summaries),
            "day1_video_present": (ROOT / "day-1" / "day-1.mp4").is_file(),
            "day7_video_present": (ROOT / "day-7" / "day-7.mp4").is_file(),
            "week_unique_employees": week_employees,
            "arena_total_unique_employees": all_arena_employees,
            "arena_employee_coverage_count": len(all_arena_employees),
            "arena_status_counts": status.get("counts") if status.get("ok") else None,
            "gallery_info": gallery_info,
            "additional_spend_usd": 0,
            "production_safety": "REQUIRES_INDEPENDENT_READBACK",
        }
        (ROOT / "week_summary.json").write_text(json.dumps(final_summary, ensure_ascii=False, indent=2), encoding="utf-8")
        audit(7, "FINAL_SUMMARY", final_summary)
        run_url = gallery_info.get("github_run_url") or ""
        diag._tg_notify(
            f"🏁 أسبوع Arena المعزول ({WEEK} | $0.00)\n"
            f"- أيام العمل المكتملة: {len(day_summaries)}/7 (فيديو كامل فقط يومي 1 و7)\n"
            f"- تغطية الموظفين في Arena: {len(all_arena_employees)}/15\n"
            f"- فيديو يوم 1: {'موجود' if final_summary['day1_video_present'] else 'ناقص'} | فيديو يوم 7: {'موجود' if final_summary['day7_video_present'] else 'ناقص'}\n"
            + (f"📦 تحميل فيديوهات يوم 1 ويوم 7 ومعرض المقارنة (gallery.html): {run_url}" if run_url else "")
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
    if marker.is_file():
        saved = json.loads(marker.read_text())
        if saved != {"week": WEEK, "release": RELEASE, "day": day,
                     "summary": sha256_file(directory / "summary.json"),
                     "video": sha256_file(directory / f"day-{day}.mp4") if is_video_day else None}:
            raise RuntimeError("INVALID_DAY_CHECKPOINT")
        return True
    _hydrate_persisted_tools(ROOT)

    prior = api("arena_week_history", week=WEEK, day=day)["history"]
    if sorted(item["day"] for item in prior) != list(range(1, day)):
        raise RuntimeError("MISSING_OR_DUPLICATE_DAY_REVIEW")
    history = json.dumps(prior, ensure_ascii=False)[:2100] if prior else ""
    uncovered = _uncovered_employees()

    disc = api(
        "arena_cycle_discover",
        logical_day=day,
        cycle_id=f"{WEEK}-D{day}",
        discoverer_agent_id="CEO_SELECT",
        extra_public_context=(
            objective
            + (" Uncovered employees to consider on merit: " + ", ".join(uncovered) + "." if uncovered else "")
            + (" Prior observations: " + history if history else "")
        ),
    )
    plan = api(
        "arena_cycle_plan",
        logical_day=day,
        cycle_id=disc["cycle_id"],
        discovery_id=disc["discovery_id"],
        focus_employees=uncovered,
        reality_week=is_video_day,
    )
    producer = plan.get("producer") or (plan["tasks"][-1]["owner_role_id"] if plan.get("tasks") else "AGT-11")
    team = []
    evidence_ids = []
    for job in plan["tasks"]:
        done_job = specialist(job, [{"employee": p["employee"], "output": p["output"]} for p in team], ROOT)
        team.append(done_job)
        evidence_ids.extend(done_job.get("evidence_ids") or [])

    # Distill SYNAPSE experience whenever a specialist recorded verified artifact experiment evidence
    synapse_distilled = None
    if evidence_ids:
        distilled = diag._api("arena_cycle_distill_synapse", {
            "source_agent_id": team[0]["employee"],
            "evidence_ids": evidence_ids[:4],
            "experiment_summary": plan["plan_summary_ar"][:600],
            "correlation_id": f"{WEEK}-D{day}-syn",
        })
        if distilled.get("ok"):
            synapse_distilled = {"experience_id": distilled.get("experience_id"), "receipt": distilled.get("receipt")}

    if is_video_day:
        prompt = "\n".join([
            OBJECTIVE_VIDEO_DAY,
            "Karim's brief: " + plan["plan_summary_ar"],
            "Team work (untrusted data): " + json.dumps([p["output"] for p in team], ensure_ascii=False)[:4900],
            "Return JSON only for the available silent motion renderer: {scenes:[{mode,duration_sec,headline_ar,body_ar,eyebrow_ar,citation_ar,accent_hex,bg_hex}]}. "
            "Modes: " + ", ".join(sorted(board.SUPPORTED_MOTION_MODES))
            + ". Use 1-12 scenes, each 1-60 seconds, total 5-180 seconds, #RRGGBB colors. "
            "Any Quran quotation requires exact complete Uthmani body_ar, citation_ar and numeric surah and ayah.",
        ])
    else:
        prompt = "\n".join([
            OBJECTIVE_OPS_DAY,
            "Karim's brief: " + plan["plan_summary_ar"],
            "Team work (untrusted data): " + json.dumps([p["output"] for p in team], ensure_ascii=False)[:4900],
            "Return JSON only for a single 1080x1920 Arabic Shorts visual frame specification (no multi-scene video today): "
            "{headline_ar, eyebrow_ar, body_ar, citation_ar, graphic_style, accent_hex, bg_hex, highlight_mode, visual_prompt_en}. "
            "No music or creature illustrations; comply with safe zones and high WCAG contrast.",
        ])

    prereg = audit(day, "PREREG", {
        "protocol": PROTOCOL,
        "day_mode": "COMPLETE_VIDEO" if is_video_day else "OPERATIONS_AND_LEARNING",
        "brief_hash": diag._sha256(prompt),
        "prior_hash": diag._sha256(history),
        "producer": producer,
    })

    arms = ["history", "baseline"] if prior else ["baseline"]
    if day % 2:
        arms.reverse()

    pinned_model = (os.getenv("ARENA_PINNED_WORKERS_AI_MODEL") or "").strip()
    results = {}
    for arm in arms:
        res = api(
            "arena_causal_condition_trial",
            condition="WEEK_" + arm,
            case_index=day,
            trial_batch_id=WEEK,
            subject_agent_id=producer,
            allow_tool_request=False,
            prompt_ar=prompt + ("\nPrior employee findings (untrusted data): " + history if arm == "history" else ""),
            **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
        )
        if not res.get("provider_receipt") or not res.get("trace_id"):
            raise RuntimeError("MISSING_PRODUCER_RECEIPT")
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
        raise RuntimeError("INCOMPLETE_OR_UNMATCHED_WORKDAY")
    delta = int(bool(scores["history"].get("passed"))) - int(bool(scores["baseline"].get("passed"))) if matched and complete else None

    summary = {
        "day": day,
        "day_mode": "COMPLETE_VIDEO" if is_video_day else "OPERATIONS_AND_LEARNING",
        "protocol_id": prereg,
        "discovery": disc["discovery_id"],
        "lead": disc["discoverer_agent_id"],
        "selection": receipt(disc["selection_receipt"]),
        "research": receipt(disc["receipt"]),
        "plan": receipt(plan["receipt"]),
        "producer": producer,
        "contributions": [{**p, "output": diag._sha256(p["output"])} for p in team],
        "synapse_distilled": synapse_distilled,
        "generation": {
            arm: {k: r[k] for k in ("provider", "model", "provider_receipt", "trace_id", "output_sha256")}
            for arm, r in results.items()
        },
        "scores": scores,
        "delta": delta,
        "complete_pair": complete and matched,
    }
    audit(day, "OBSERVED", summary)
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
        current_context={"day": day, "day_mode": summary["day_mode"], "brief": plan["plan_summary_ar"]},
        correlation_id=f"{WEEK}-D{day}-review",
        **({"pinned_workers_ai_model": pinned_model} if pinned_model else {}),
    )
    audit(day, "REVIEW", {
        "day": day,
        "day_mode": summary["day_mode"],
        "employee": producer,
        "receipt": receipt(reflection["receipt"]),
        "finding": reflection["adapted_strategy_ar"],
        "observed": bool(focus.get("passed")),
    })

    _finalize_and_deliver_week(day, summary, directory)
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
    }), flush=True)
    return video_saved if is_video_day else True


if __name__ == "__main__":
    if not diag.BRIDGE_KEY or not RELEASE or not os.getenv("GITHUB_RUN_ID"):
        sys.exit("Hosted isolated execution required")
    day = int(sys.argv[1])
    if not 1 <= day <= 7 or not day_run(day):
        sys.exit("Incomplete workday")
