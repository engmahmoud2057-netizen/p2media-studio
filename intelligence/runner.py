"""P2Media V5 — Unified ADK Runner for Shadow Mode, Unscripted Company Day & Live Acceptance Runs."""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from intelligence.memory.d1_session_service import D1CompanyMemoryStore
from intelligence.memory.decision_audit import DecisionAuditLedger
from intelligence.policies.budget_governor import ZeroCostIntelligenceGovernor
from intelligence.policies.feature_flags import V5FeatureFlags
from intelligence.tools.production_tools import P2MediaRealToolSuite
from intelligence.workflows.creative_committee import CreativeConcept
from intelligence.workflows.orchestrator import P2MediaADKOrchestrator


def run_shadow_comparison(out_path: Path | None = None) -> dict[str, Any]:
    """Runs ADK in Shadow Mode beside V4 without mutating V4 production or triggering live publishing."""
    flags = V5FeatureFlags(ENABLE_ADK_INTELLIGENCE=True, ENABLE_ADK_SHADOW_MODE=True, ENABLE_LIVE_PUBLISHING=False)
    mem = D1CompanyMemoryStore(sync_d1=False)
    gov = ZeroCostIntelligenceGovernor(max_llm_calls=35)
    aud = DecisionAuditLedger()
    tools = P2MediaRealToolSuite(memory_store=mem, budget_governor=gov, audit_ledger=aud)
    orch = P2MediaADKOrchestrator(flags=flags, memory=mem, governor=gov, audit=aud, tools=tools)

    # Probe live provider health & catalog (falls back cleanly if offline)
    health = tools.get_provider_health(employee_id="AGT-01")
    hist = tools.get_episode_history(employee_id="AGT-01", limit=10)
    recent_titles = [e.get("title_ar", "") for e in (hist.get("episodes") or [])] if hist.get("status") == "SUCCESS" else []

    sample_concepts = [
        CreativeConcept(
            concept_id="CON-SHADOW-01",
            title_ar="سمبو وبندق حاولوا يصلحوا الغسالة الأوتوماتيك قبل ما صاحب البيت يرجع!",
            central_premise="Sambo and Bondoq break the Cairo apartment washing machine trying to wash Tota's fancy scarf and panic as bubbles flood the hallway.",
            intended_audience="Egyptian adults 25-44 (Not Made for Kids)",
            main_characters=["bondoq", "sambo", "tota", "zozo"],
            opening_hook="يا لهوي يا بندق الرغوة غرّقت الصالة وصاحب البيت ع السلم!",
            emotional_trigger="relatable_home_disaster_comedy",
            comedic_conflict="Bondoq pretends to be a master repair engineer until the spin cycle explodes and he blames Sambo.",
            expected_payoff="Zozo walks in furious, freezes when the apartment key turns, and all 4 cats pose innocently inside foam bubbles.",
            ending_design="Instant freeze-frame innocent cat meow loop as homeowner opens door.",
            visual_potential="High photorealistic visual contrast: real canonical cats surrounded by soap foam in warm Cairo bathroom/hallway.",
            estimated_scene_count=6,
            required_animation_capabilities=["facial_lip_sync", "ear_head_tilt", "depth_parallax", "selective_motion"],
            estimated_production_cost={"estimated_cf_neurons": 657.42, "estimated_paid_usd": 0.0},
            historical_similarity=0.18,
            supporting_evidence=[{"source": "youtube_autocomplete_eg_official", "signal": "قطط مضحكة بالمصري مواقف البيت"}],
            creative_risks=["Must keep real canonical cat faces unobstructed by foam"],
            feasibility="HIGH",
        ),
        CreativeConcept(
            concept_id="CON-SHADOW-02",
            title_ar="زوزو عملت قفزة شقلبة في الهوا في مطاردة عربيات!",
            central_premise="High-speed car chase & parkour backflip across Cairo highway.",
            intended_audience="Adults 25-44",
            main_characters=["zozo", "bondoq"],
            opening_hook="اجري يا بندق العربيات بتطاردنا!",
            emotional_trigger="action",
            comedic_conflict="Unrealistic action stunt impossible on CPU.",
            expected_payoff="Explosion jump.",
            ending_design="Explosion.",
            visual_potential="Infeasible on CPU P2Motion.",
            estimated_scene_count=6,
            required_animation_capabilities=["parkour", "car chase", "backflip", "explosion"],
            estimated_production_cost={"estimated_cf_neurons": 657.42, "estimated_paid_usd": 0.0},
            historical_similarity=0.05,
            supporting_evidence=[],
            creative_risks=["Infeasible on CPU P2Motion"],
            feasibility="INFEASIBLE_CPU",
        ),
    ]
    res = orch.run_planning_cycle(
        episode_id="EP-SHADOW-PROBE",
        concepts=sample_concepts,
        available_image_neurons=9000.0,
        gpu_available=False,
        recent_titles=recent_titles,
        shadow_mode=True,
    )
    out = {
        "mode": "SHADOW_MODE",
        "live_provider_health": health,
        "planning_result": res,
        "adk_workflow_name": orch.adk_workflow.name,
        "adk_run_config_max_llm_calls": orch.build_adk_run_config().max_llm_calls,
    }
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description="P2Media V5 Google ADK Company Intelligence Runner")
    parser.add_argument("--mode", choices=["shadow"], default="shadow")
    parser.add_argument("--out", default="")
    args = parser.parse_args()
    res = run_shadow_comparison(Path(args.out) if args.out else None)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
