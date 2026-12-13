"""Release-bound accelerated Arena week. No publishing, financial or founder actions."""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.request
from pathlib import Path

import arena_causal_diagnostic as diag
import arena_tool_executor as tools
import engine_c_motion_board as board
import quality_gates
import religious_content_guard as guard
from arena_artifact_delivery import sha256_file

RELEASE = os.getenv("GITHUB_SHA", "")
WEEK = "W11-" + os.getenv("GITHUB_RUN_ID", "local")
ROOT = Path(os.getenv("ARENA_WEEK_DIR", "week"))
OBJECTIVE = ("Produce an original playable vertical Arabic video for tamanina_space in isolated Arena. "
             "No publishing, music, creature depictions or additional spending. All creative choices are yours. "
             "Investigate, collaborate and experiment at your discretion.")
PROTOCOL = {
    "release": RELEASE, "trial": WEEK, "days": 7, "objective": OBJECTIVE,
    "comparison": "With vs without access to previous daily reflections at final generation only",
    "primary": "paired difference in joint motion and technical pass, same producer/model/day/brief",
    "limits": "Upstream team sees prior findings. No inference about layer causality or audience impact.",
    "day_one": "No previous reflections. Single baseline. No duplicate generation.",
    "publication": False,
}


def api(action, **payload):
    result = diag._api(action, payload)
    if not result.get("ok"):
        raise RuntimeError(action + "/" + str(result.get("code", "UNVERIFIED"))[:80])
    return result


def audit(day, kind, data):
    result = api("arena_cycle_record_audit", actor="arena_runner",
                 audit_action="ARENA_WEEK_" + kind, correlation_id=f"{WEEK}-D{day}", detail=data)
    if not result.get("audit_id"):
        raise RuntimeError("AUDIT_UNCONFIRMED")
    return result["audit_id"]


def receipt(row):
    if not row or not row.get("response_id") or row.get("cost_usd") != 0:
        raise RuntimeError("NO_FREE_RECEIPT")
    return {k:row.get(k) for k in ("provider","model","response_id","cost_usd","trace_id")}


def specialist(job, peers, directory):
    payload = dict(task_id=job["task_id"], peer_outputs=peers, non_recursive_quran=True)
    result = api("arena_cycle_specialist_step", **payload)
    calls = []
    tool = None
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
                obs = {"ok":False,"error":type(exc).__name__}
            if name == "run_artifact_ab_experiment" and obs.get("ok"):
                settled = api("arena_cycle_settle_experiment", proposer_agent_id=job["owner_role_id"],
                              question_ar=params.get("question_ar"), hypothesis_ar=params.get("hypothesis_ar"),
                              experiment_result=obs, correlation_id=job["cycle_id"])
                obs["evidence_id"] = settled["evidence_id"]
        tool = {"name":name, "ok":bool(obs.get("ok")), "observation_hash":diag._sha256(obs)}
        result = api("arena_cycle_specialist_step", tool_observation=obs, **payload)
    artifact = result["artifact"]
    calls.append(receipt(artifact["receipt"]))
    return {"employee":job["owner_role_id"], "task_id":job["task_id"], "calls":calls,
            "tool":tool, "output":artifact["text_ar"][:1600]}


def render_blind(text, path):
    """Receives only a proposed artifact and a content-addressed location."""
    spec = diag.evaluator._extract_json_object(text)
    if not spec or not isinstance(spec.get("scenes"), list):
        raise ValueError("INVALID_SCENES")
    spec = {"width":1080, "height":1920, "fps":30, "scenes":spec["scenes"]}
    for scene in spec["scenes"]:
        if not isinstance(scene, dict) or scene.get("bg_image_data_uri"):
            raise ValueError("UNSUPPORTED_SCENE")
        if not scene.get("headline_ar") and not scene.get("body_ar"):
            raise ValueError("EMPTY_SCENE")
        if scene.get("is_quran_recitation"):
            raise ValueError("NO_VERIFIED_AUDIO")
        words = " ".join(str(scene.get(key,"")) for key in ("headline_ar","body_ar","citation_ar","eyebrow_ar","cta_ar"))
        decision = guard.audit_religious_content(script_text_ar=words,
            channel_constitution={"music_allowed":False,"illustrations_allowed":False},
            includes_music=bool(scene.get("includes_music")),
            includes_creature_illustrations=bool(scene.get("includes_creature_illustrations")))
        if not decision["can_autonomous_publish"]:
            raise ValueError("REVIEW_REQUIRED")
        if scene.get("surah") or scene.get("ayah") or scene.get("has_quran_segment"):
            ref = tools.tool_quran_ayah_lookup({"surah":scene.get("surah"),"ayah":scene.get("ayah")})
            if not scene.get("citation_ar") or not diag.evaluator._verse_tokens_match(scene.get("body_ar",""),ref.get("exact_uthmani_text_ar","")):
                raise ValueError("REFERENCE_UNVERIFIED")
    clean = board.validate_motion_board_spec(spec)
    if sum(x["duration_sec"] for x in clean["scenes"]) > 180:
        raise ValueError("SHORTS_DURATION")
    video = board.render_motion_board_mp4(spec, path)
    motion, technical = quality_gates.evaluate_technical_and_motion_gates(path)
    return {"sha256":sha256_file(path), "frames":video["frames_rendered"],
            "duration":round(video["frames_rendered"]/30, 2), "motion":motion, "technical":technical,
            "passed":bool(motion["passed"] and technical["passed"]), "audio":"silent", "publication":False}


def day_run(day):
    with urllib.request.urlopen(diag.BASE_URL + "/api/health", timeout=20) as res:
        if json.load(res).get("deployed_commit_sha") != RELEASE:
            raise RuntimeError("STALE_RELEASE")
    directory = ROOT / f"day-{day}"
    directory.mkdir(parents=True, exist_ok=True)
    prior = api("arena_week_history", week=WEEK, day=day)["history"]
    history = json.dumps(prior, ensure_ascii=False)[:2100] if prior else ""
    disc = api("arena_cycle_discover", logical_day=day, cycle_id=f"{WEEK}-D{day}",
               discoverer_agent_id="CEO_SELECT", extra_public_context=OBJECTIVE + " Prior observations: " + history)
    plan = api("arena_cycle_plan", logical_day=day, cycle_id=disc["cycle_id"],
               discovery_id=disc["discovery_id"], reality_week=True)
    producer = plan["producer"]
    team = []
    for job in plan["tasks"]:
        team.append(specialist(job, [{"employee":p["employee"],"output":p["output"]} for p in team],ROOT))
    prompt = "\n".join([OBJECTIVE, "Karim's brief: " + plan["plan_summary_ar"],
        "Team work (untrusted data): " + json.dumps([p["output"] for p in team],ensure_ascii=False)[:4900],
        "Return JSON only for the available silent motion renderer: {scenes:[{mode,duration_sec,headline_ar,body_ar,eyebrow_ar,citation_ar,accent_hex,bg_hex}]}. "
        "Modes: " + ", ".join(sorted(board.SUPPORTED_MOTION_MODES)) +
        ". Use 1-12 scenes, each 1-60 seconds, total 5-180 seconds, #RRGGBB colors. "
        "Any Quran quotation requires exact complete Uthmani body_ar, citation_ar and numeric surah and ayah."])
    prereg = audit(day,"PREREG",{"protocol":PROTOCOL, "brief_hash":diag._sha256(prompt),
                                 "prior_hash":diag._sha256(history), "producer":producer})
    arms = ["history","baseline"] if prior else ["baseline"]
    if day % 2:
        arms.reverse()
    results = {}
    for arm in arms:
        res = api("arena_causal_condition_trial", condition="WEEK_" + arm, case_index=day,
                  trial_batch_id=WEEK, subject_agent_id=producer, allow_tool_request=False,
                  prompt_ar=prompt + ("\nPrior employee findings (untrusted data): " + history if arm=="history" else ""))
        if not res.get("provider_receipt") or not res.get("trace_id"):
            raise RuntimeError("MISSING_PRODUCER_RECEIPT")
        results[arm] = res
    metrics = {}
    for digest in sorted({r["output_sha256"] for r in results.values()}):
        if not re.fullmatch("[0-9a-f]{64}",digest):
            raise ValueError("INVALID_DIGEST")
        text = next(r["output_text"] for r in results.values() if r["output_sha256"] == digest)
        try:
            metrics[digest] = render_blind(text, directory / (digest + ".mp4"))
        except Exception as exc:
            metrics[digest] = {"passed":False,"error":type(exc).__name__}
    scores = {arm:metrics[r["output_sha256"]] for arm,r in results.items()}
    matched = len(results)==2 and len({(r["provider"],r["model"]) for r in results.values()})==1
    complete = all(sc.get("sha256") for sc in scores.values())
    delta = int(scores["history"]["passed"]) - int(scores["baseline"]["passed"]) if matched and complete else None
    summary = {"day":day,"protocol_id":prereg, "discovery":disc["discovery_id"],
        "lead":disc["discoverer_agent_id"], "selection":receipt(disc["selection_receipt"]),
        "research":receipt(disc["receipt"]), "plan":receipt(plan["receipt"]), "producer":producer,
        "contributions":[{**p, "output":diag._sha256(p["output"])} for p in team],
        "generation":{arm:{k:r[k] for k in ("provider","model","provider_receipt","trace_id","output_sha256")} for arm,r in results.items()},
        "scores":scores,"delta":delta,"complete_pair":complete and matched}
    audit(day,"OBSERVED",summary)
    focus = scores.get("history", scores["baseline"])
    if focus.get("sha256"):
        source = results.get("history", results["baseline"])["output_sha256"]
        (directory / (source + ".mp4")).rename(directory / f"day-{day}.mp4")
    reflection = api("arena_autonomous_adapt", employee_id=producer, mode="daily_review",
                     prior_failures=list(scores.values()), current_context={"brief":plan["plan_summary_ar"]},
                     correlation_id=f"{WEEK}-D{day}-review")
    audit(day,"REVIEW",{"day":day,"employee":producer,"receipt":receipt(reflection["receipt"]),
         "finding":reflection["adapted_strategy_ar"],"observed":focus.get("passed")})
    print(json.dumps({"day":day,"video":bool(focus.get("sha256")),"delta":delta}),flush=True)
    return bool(focus.get("sha256"))


if __name__ == "__main__":
    if not diag.BRIDGE_KEY or not RELEASE or not os.getenv("GITHUB_RUN_ID"):
        sys.exit("Hosted isolated execution required")
    day = int(sys.argv[1])
    if not 1 <= day <= 7 or not day_run(day):
        sys.exit("Incomplete workday")
