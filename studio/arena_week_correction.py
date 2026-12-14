"""Separate, fixed-budget follow-up. No promotion, no publication, no daily memory input."""
import json
import os
import random
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import arena_reality_week as week
import arena_causal_diagnostic as diag

MODEL = "@cf/openai/gpt-oss-120b"
BATCH = week.WEEK + "-correction-v1"
ARMS = ("empty", "previous", "revised", "portable")
# Each arm occupies every period. Empty/revised exposure alternates across
# independent stateless replicas. No strategy or expected text in any item.
ORDERS = ((0, 2, 1, 3), (2, 0, 3, 1), (1, 3, 0, 2), (3, 1, 2, 0))
SOURCES = {"previous": "OMG-AUD-CD236F3B", "portable": "OMG-AUD-F30F06A4"}


from arena_score_worker import blind_score

def main():
    if not week.RELEASE or os.getenv("ARENA_PINNED_WORKERS_AI_MODEL") != MODEL:
        raise RuntimeError("COHORT_NOT_PINNED")
    events = week.api("arena_week_history", week=week.WEEK, day=6)["finalization"]
    if events.get("CORRECTION_REPORT"):
        return
    if not events.get("FINAL_SUMMARY") or not events.get("DELIVERED"):
        raise RuntimeError("FINALIZATION_REQUIRED")
    strategies = {"empty": ""}
    for arm, source in SOURCES.items():
        previous = week.api("arena_diagnostic_inputs", resume_id=source)["resume"]["report"]
        record = previous["phase3_autonomous_adaptation"]
        receipt = week.receipt(record["receipt"])
        if not record["ok"] or not receipt["trace_id"] or (receipt["model"] == MODEL) != (arm == "previous"):
            raise RuntimeError("SOURCE_NOT_VERIFIED")
        strategies[arm] = record["adapted_strategy_ar"]
    # Summary metrics alone from a closed cohort. No holdout, reference or corrective hints.
    revision = week.api("arena_autonomous_adapt", employee_id="AGT-11", mode="learning_strategy_review",
                        prior_failures=[{"cohort": SOURCES["previous"], "completed":31, "passed":0,
                                         "tool_invocations_on_cases":1}],
                        current_context={"prior_strategy": strategies["previous"]},
                        correlation_id=BATCH+"-review", pinned_workers_ai_model=MODEL)
    if week.receipt(revision["receipt"])["model"] != MODEL:
        raise RuntimeError("REVISION_MODEL_CHANGED")
    strategies["revised"] = revision["adapted_strategy_ar"]
    if not all(0 < len(strategies[k]) <= 1200 for k in ARMS[1:]):
        raise RuntimeError("INCOMPLETE_STRATEGY")
    rng = random.Random(diag._sha256([BATCH, revision["receipt"]["response_id"]]))
    themes = rng.sample(["صلة الأرحام","كظم الغيظ","إكرام اليتيم","الوفاء بالعهد","شكر النعم","الصبر على البلاء",
                         "الصدق في الميزان","الاستغفار","إفشاء السلام","التعاون على الخير","اجتناب الظن","حسن الجوار"],4)
    cases = diag._cases(BATCH, themes)
    tools = week._hydrate_persisted_tools(diag.ARTIFACT_DIR / "reloaded_tools" / BATCH)
    if len(json.dumps(tools,ensure_ascii=False)) > 1500:
        raise RuntimeError("CATALOG_TOO_LARGE")
    protocol = dict(batch=BATCH, release=week.RELEASE, model=MODEL, subject="AGT-11", provider="cloudflare_workers_ai",
                    versions="provider alias only", sources=SOURCES, order=ORDERS, arms=ARMS,
                    strategies={k:diag._sha256(v) for k,v in strategies.items()}, revision=revision["receipt"]["trace_id"],
                    tools=diag._sha256(tools), prompts=[diag._sha256(c["prompt_ar"]) for c in cases],
                    n=4, outputs=16, calls_max=48, output_cap=2048, temperature=0.25, reasoning="low",
                    rubric=diag.PREREGISTERED_RUBRIC, endpoint="paired joint pass, secondary autonomous tool use",
                    stop="fixed N or safety/quota/invalid provenance, no replacements or exclusions, identical checkpoint retries only",
                    effect="positive paired change required, exploratory only, no promotion or relaxation of production thresholds")
    prereg = week.audit(6,"CORRECTION_PREREG",protocol)
    rows, seen = [], set()
    for i, order in enumerate(ORDERS):
        for pos in order:
            arm = ARMS[pos]
            # Distinct case index even for single-item calls. Neutral conditions
            # avoid the automatic SYNAPSE retrieval branches in the legacy experiment.
            row = diag._run_condition_on_cases(condition="R"+str(pos), cases=[cases[i]],
                        batch_id=BATCH, adapted_strategy_ar=strategies[arm], reusable_tools=tools, index_offset=i)[0]
            if (not row["ok"] or not row["trace_id"] or not row["receipts"]
                    or len(row["receipts"]) != len(row["routes"]) or seen.intersection(row["receipts"])
                    or len(set(row["receipts"])) != len(row["receipts"])
                    or any(route != ["cloudflare_workers_ai",MODEL] for route in row["routes"])
                    or row["retrieved_experience_ids"]):
                raise RuntimeError("INCOMPATIBLE_OBSERVATION")
            seen.update(row["receipts"])
            score = blind_score(row.pop("output_text"),diag.PREREGISTERED_RUBRIC)
            rows.append(dict(row, score=score, arm=arm))
            week.audit(6,"CORRECTION_OBS_"+str(i)+"_"+str(pos), rows[-1])
    week.audit(6, "CORRECTION_REPORT", dict(
        prereg=prereg,
        rows=rows,
        turn_ledger=diag.evidence_index.tool_ledger(rows),
        status="EXPLORATORY",
        confirmatory_eligible=False,
        min_confirmatory_discordant_pairs=8,
    ))


if __name__ == "__main__":
    main()
