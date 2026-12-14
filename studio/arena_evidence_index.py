"""Local projection only. No database, provider, employee prompts or acceptance votes."""
import hashlib
import json
from pathlib import Path
import sys

GATES = """participation layers six_days videos autonomy causal_learning synapse fractal
meta_learning tool_evolution knowledge_to_action creative_evolution scientist generalization
portability production_use recovery authenticity evaluator_isolation production_safety
zero_spend stability""".split()


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     ensure_ascii=False).encode()).hexdigest()


def project(scope, days=(), evidence=(), skills=(), trials=(), plan=()):
    nodes = {}
    links = {gate: [] for gate in GATES}

    def add(kind, group, source, gates, **facts):
        # Multiple observations of the same source stay in one correlation group.
        record = dict(kind=kind, group=group, source=source, **facts)
        key = digest(record)
        if key in nodes:
            return
        nodes[key] = record
        for gate in gates.split():
            links[gate].append(key)

    for row in evidence:
        gates = "authenticity"
        if row["source_type"] == "arena_real_artifact_ab_experiment":
            gates += " scientist"
        add("ledger", row["id"], row["id"], gates, source_type=row["source_type"],
            evidence_hash=row.get("evidence_hash"), metric=row.get("metric_name"), value=row.get("metric_value"))
    for skill in skills:
        refs = json.loads(skill["supporting_evidence_ids_json"])
        add("component_only", scope, skill["id"], "fractal", parents=refs)
    for day in days:
        group = f'{scope}-D{day["day"]}'
        add("observation", group, day.get("protocol_id") or group, "six_days",
            contributors=sorted(set(day.get("contributors") or
                                    [p["employee"] for p in day.get("contributions", [])])))
        if day.get("discovery"):
            add("discovery", group, day["discovery"], "autonomy scientist", employee=day.get("lead"))
        for p in day.get("contributions") or []:
            tool = p.get("tool") or {}
            gates = "participation authenticity"
            if p.get("recovered"):
                gates += " recovery"
            if p.get("evidence_ids"):
                gates += " scientist"
            if tool.get("name") in ("run_employee_validator_tool", "experimental_wasm") and (
                    tool.get("cache_hit") is False and tool.get("ok") is True and tool.get("observation_hash")):
                gates += " tool_evolution"
            add("task", group, p["task_id"], gates, employee=p["employee"],
                parents=p.get("evidence_ids") or [], receipt_hashes=[digest(c) for c in p.get("calls", [])],
                tool=tool.get("name"), cached=tool.get("cache_hit"), ok=tool.get("ok"),
                observation=tool.get("observation_hash"), restored=bool(p.get("recovered")))
        raw_syn = day.get("synapse_distilled")
        syn_items = raw_syn if isinstance(raw_syn, list) else ([raw_syn] if isinstance(raw_syn, dict) else [])
        for exp in syn_items:
            if isinstance(exp, dict) and exp.get("experience_id"):
                add("distillation_only", group, exp["experience_id"], "synapse", author=exp.get("author"))
        for arm, score in (day.get("scores") or {}).items():
            gen = (day.get("generation") or {}).get(arm) or {}
            gates = "videos creative_evolution" if day["day"] in (1, 6) else "creative_evolution"
            add("week_measurement", group, arm, gates, passed=score.get("passed"),
                measurement=digest(score), artifact=score.get("sha256") or score.get("artifact_sha256"),
                receipt_hash=digest(gen["provider_receipt"]) if gen.get("provider_receipt") else None)
    trials = list(trials)
    for row in trials:
        arm = row["condition"]
        gates = "causal_learning knowledge_to_action"
        if arm.startswith("F"):
            gates += " fractal"
        if row.get("retrieved_experience_ids"):
            gates += " synapse"
        if row.get("persistent_tools_reused"):
            gates += " tool_evolution"
        passed_val = row.get("passed")
        ok_val = row.get("ok")
        add("diagnostic", row["case_sha256"], arm, gates,
            receipts=[digest(r) for r in row.get("receipts", []) if isinstance(r, str) and r.strip()],
            routes=row.get("routes"),
            passed=passed_val if type(passed_val) is bool else None,
            ok=ok_val if type(ok_val) is bool else None,
            restored_from=row.get("restored_from"),
            artifact=row.get("artifact_sha256"), result=row.get("output_sha256"))
    # Only physical receipt counts, never estimated token/monetary savings.
    historical = {ref for node in nodes.values() if node.get("restored_from") for ref in node["receipts"]}
    current = {ref for node in nodes.values() if node["kind"] == "diagnostic" and not node.get("restored_from")
               for ref in node["receipts"]}
    # Direct comparison for the exact same registered cells only. This is a replay
    # accounting metric, not a forecast of how much a different workload would cost.
    restored = [r for r in trials if r.get("restored_from")]
    cells = {(r["condition"], r["case_sha256"]) for r in trials}
    expected = sum(len(b["missing"]) for b in plan) + len(restored)
    comparable = (plan and len(cells) == len(trials) == expected and not current & historical
                  and all(r.get("ok") and r.get("receipts") and len(r["receipts"]) == r.get("llm_calls")
                          and r.get("reason") not in ("MEASUREMENT_FAILED", "QURAN_API_VERIFY_FAILED")
                          for r in trials)
                  and len(historical | current) == sum(r["llm_calls"] for r in trials)
                  and len({tuple(route) for r in trials for route in r.get("routes", [])}) == 1)
    fraction = round(100 * len(historical) / len(current | historical), 2) if comparable and historical else None
    return dict(scope=scope, candidates_only=True, nodes=nodes,
                diagnostic_restored_call_share_pct=fraction,
                diagnostic_historical_receipts=len(historical), diagnostic_new_receipts=len(current - historical),
                overlapping_receipts=len(current & historical),
                candidate_links={k: sorted(v) for k, v in links.items()},
                no_candidate=[k for k, v in links.items() if not v],
                independent_sample_count=None, measured_inference_savings_pct=None,
                trial_plan=list(plan))


def publish(root, scope, **inputs):
    # Never consume this file as proof. A missing projection cannot invalidate a checkpoint.
    try:
        path = Path(root) / "evidence_index.json"
        path.parent.mkdir(exist_ok=True, parents=True)
        if "days" in inputs:
            # D1 returns a compact view. Enrich it only from corresponding same-week observations.
            days = []
            for day in inputs["days"]:
                file = path.parent / f'day-{day["day"]}' / "summary.json"
                if "contributions" not in day and file.is_file():
                    local = json.loads(file.read_text())
                    if (local.get("week") == scope and local.get("day") == day["day"]
                            and local.get("scores") == day.get("scores")):
                        day = local
                days.append(day)
            inputs["days"] = days
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(project(scope, **inputs), sort_keys=True, ensure_ascii=False))
        tmp.replace(path)
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        print("EVIDENCE_INDEX_UNAVAILABLE", type(error).__name__, file=sys.stderr)


def missing_blocks(blocks, restored, max_calls):
    """Rank whole registered contrasts. Never shrink samples or reorder cases inside a block."""
    queue = []
    for name, arms, cases in blocks:
        missing = [(arm, i) for arm in arms for i in range(len(cases)) if (arm, i) not in restored]
        cost = len(missing) * max_calls
        # Proxy for information gain: number of paired contrasts unlocked per reserved call.
        queue.append(dict(block=name, missing=missing, calls_ceiling=cost,
                          paired_contrasts=len(arms)-1))
    return sorted(queue, key=lambda b: -b["paired_contrasts"] / b["calls_ceiling"]
                  if b["calls_ceiling"] else 0)


def tool_ledger(rows, *, allow_incomplete=False):
    """Count turn observations, not just the last model response. No quality inference."""
    totals, receipts = {}, set()
    incomplete_rows = 0
    for row in rows:
        names, outcomes = row["tools_executed"], row["tool_success"]
        ids = row["receipts"]
        if (not isinstance(names, list) or not isinstance(outcomes, list) or not isinstance(ids, list)
                or len(names) != len(outcomes)
                or not all(isinstance(i, str) and bool(i.strip()) for i in ids)
                or not all(type(o) is bool for o in outcomes)
                or len(set(ids)) != len(ids) or receipts.intersection(ids)):
            raise ValueError("UNRECONCILED_TURNS")
        if len(ids) != len(names) + 1:
            if allow_incomplete and row.get("ok") is False and len(ids) <= len(names) + 1:
                incomplete_rows += 1
            else:
                raise ValueError("UNRECONCILED_TURNS")
        receipts.update(ids)
        for name, ok in zip(names, outcomes):
            item = totals.setdefault(name, dict(requested=0, successful=0))
            item["requested"] += 1
            item["successful"] += int(ok is True)
    out = {"provider_receipts": len(receipts), "tools": totals}
    if incomplete_rows:
        out["incomplete_rows"] = incomplete_rows
    return out
