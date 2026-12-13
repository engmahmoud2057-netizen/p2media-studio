#!/usr/bin/env python3
"""
P2Media OMEGA — Isolated Arena Autonomous Cycle Runner (0 EGP)
==============================================================
Orchestrates one real autonomous cycle inside the isolated Arena (`ARENA_DB`):
  1. Calls `/api/omega-control` (`arena_cycle_discover_plan`) so autonomous
     employees discover a real problem and AGT-01 Kareem creates tasks.
  2. Executes each specialist task (`arena_cycle_specialist_step`). Whenever a
     specialist autonomously selects a real Studio/measurement/experiment tool
     (`render_short_visual_artifact`, `measure_artifact_objective_gates`,
     `run_artifact_ab_experiment`), runs `studio/arena_tool_executor.py` on real
     1080x1920 PNG/MP4 files and feeds the real SHA-256 measurements back for
     the specialist's receipted interpretation turn.
  3. Settles any preregistered real-artifact A/B experiment via
     `arena_cycle_settle_experiment` into `ARENA_DB`.
  4. Reports exact verified Arena status (`arena_cycle_status`) to Telegram.

NEVER hardcodes employee decisions, tool selection, creative solutions,
experiments, or expected results. NEVER mutates Production DB or activates Zozo.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

STUDIO_DIR = Path(__file__).resolve().parent
if str(STUDIO_DIR) not in sys.path:
    sys.path.insert(0, str(STUDIO_DIR))

import arena_tool_executor

UA = "P2Media-Arena-Cycle-Runner/1.0"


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


def main() -> int:
    base = (os.environ.get("CREATOR_OS_BASE_URL") or "https://p2media-studio.pages.dev").strip()
    bridge = (os.environ.get("STUDIO_BRIDGE_KEY") or "").strip()
    logical_day = max(1, int(os.environ.get("ARENA_LOGICAL_DAY") or "1"))
    if not bridge:
        print("[ARENA] Missing STUDIO_BRIDGE_KEY.", file=sys.stderr)
        return 1

    out_dir = Path("/tmp/p2media_arena_artifacts") / f"day_{logical_day}"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Stage 1: Independent Discovery & Autonomous CEO Planning
    st, planned = _post_control(base, bridge, {
        "action": "arena_cycle_discover_plan",
        "logical_day": logical_day,
    })
    if st != 200 or not planned.get("ok"):
        print(f"[ARENA] Discovery/Planning failed (HTTP {st}): {planned}")
        _send_telegram(f"تعثر بدء دورة Arena المعزولة (يوم {logical_day}): {planned.get('code') or st}")
        return 1

    cycle_id = planned["cycle_id"]
    corr = planned["correlation_id"]
    tasks = planned.get("tasks") or []
    print(f"[ARENA] Cycle {cycle_id} planned {len(tasks)} autonomous tasks (discovery {planned['discovery_id']})")

    # Stage 2 & 3: Autonomous Specialist Execution + Real Studio Tool Dispatch + Experiment Settlement
    peer_outputs: list[dict[str, Any]] = []
    settled_experiments: list[dict[str, Any]] = []
    completed_tasks: list[dict[str, Any]] = []

    for job in tasks:
        task_id = job["task_id"]
        st, step = _post_control(base, bridge, {
            "action": "arena_cycle_specialist_step",
            "task_id": task_id,
            "correlation_id": corr,
            "peer_outputs": peer_outputs,
        })
        if st != 200 or not step.get("ok"):
            print(f"[ARENA] Specialist task {task_id} failed (HTTP {st}): {step}")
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
                    "question_ar": params.get("question_ar") or planned["discovery"].get("observation_ar") or "",
                    "hypothesis_ar": params.get("hypothesis_ar") or planned["discovery"].get("hypothesis_ar") or "",
                    "experiment_result": tool_obs,
                    "correlation_id": corr,
                })
                if est == 200 and exp_settled.get("ok"):
                    settled_experiments.append(exp_settled)
                    tool_obs["settled_experiment_id"] = exp_settled["experiment_id"]
                    tool_obs["settled_evidence_id"] = exp_settled["evidence_id"]

            st, step = _post_control(base, bridge, {
                "action": "arena_cycle_specialist_step",
                "task_id": task_id,
                "correlation_id": corr,
                "peer_outputs": peer_outputs,
                "tool_observation": tool_obs,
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
                "output": step["artifact"].get("text_ar", "")[:2400],
            })

    # Stage 4: Readback Arena Status
    _, status = _post_control(base, bridge, {"action": "arena_cycle_status"})
    counts = status.get("counts") or {}
    summary = (
        f"تقرير دورة Arena المعزولة {cycle_id} (يوم {logical_day})\n"
        f"- الاكتشاف: {planned['discovery_id']} ({planned['discovery'].get('discovery_type')})\n"
        f"- المهام المكتملة: {len(completed_tasks)}/{len(tasks)}\n"
        f"- التجارب المقاسة على مخرجات حقيقية: {len(settled_experiments)}\n"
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
