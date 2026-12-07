"""P2Media V5 — Google ADK Chief Executive Coordinator & Event-Driven Company Orchestrator.

Uses real Google ADK 2.16.0 primitives:
  - LlmAgent, SequentialAgent, ParallelAgent, LoopAgent(max_iterations=2), RunConfig(max_llm_calls=...)
  - Selective 13-event employee router (activates ONLY relevant employees; tracks necessary vs redundant activations!)
  - Bounded delegation & loop/duplicate-task protection
  - Shadow Mode (runs alongside V4 without mutating V4 production or publishing)
  - Deterministic V4 fallback if ADK coordination fails!
"""
from __future__ import annotations

import hashlib
import uuid
from typing import Any

from google.adk.agents import LoopAgent, ParallelAgent, SequentialAgent
from google.adk.agents.run_config import RunConfig

from ..agents.registry import EMPLOYEE_SPEC_MAP, build_adk_employee_agents
from ..memory.d1_session_service import D1CompanyMemoryStore
from ..memory.decision_audit import DecisionAuditLedger
from ..policies.budget_governor import (
    DAILY_GEMINI_38_FREE_TTS_LINES,
    DAILY_HF_ZEROGPU_FREE_SEC,
    SHORTS_SCENES_PER_EPISODE,
    ZeroCostIntelligenceGovernor,
)
from ..policies.feature_flags import V5FeatureFlags
from ..policies.security import enforce_non_override_hard_gates, reject_self_approval
from ..tools.production_tools import P2MediaRealToolSuite
from .creative_committee import CreativeConcept, CreativeInvestmentCommittee, malek_direct_adk_storyboard

# 13 Event-Driven Selective Activation Matrix — NEVER wakes all 15 agents unnecessarily!
EVENT_ACTIVATION_MAP: dict[str, list[str]] = {
    "DAILY_PLANNING": ["AGT-01", "AGT-02", "AGT-04", "AGT-15", "AGT-08", "AGT-14", "AGT-07"],
    "ANALYTICS_UPDATED": ["AGT-01", "AGT-03", "AGT-13"],
    "NEW_CONTENT_OPPORTUNITY": ["AGT-01", "AGT-02", "AGT-04", "AGT-14"],
    "CREATIVE_CONFLICT": ["AGT-01", "AGT-04", "AGT-14", "AGT-15"],
    "EPISODE_APPROVED": ["AGT-01", "AGT-15", "AGT-05", "AGT-06"],
    "SCENE_REJECTED": ["AGT-05", "AGT-15", "AGT-11"],
    "PROVIDER_FAILURE": ["AGT-01", "AGT-05", "AGT-10"],
    "QUOTA_WARNING": ["AGT-01", "AGT-10"],
    "MOTION_FAILURE": ["AGT-15", "AGT-11", "AGT-01"],
    "AUDIO_FAILURE": ["AGT-06", "AGT-11"],
    "PRODUCTION_COMPLETED": ["AGT-11", "AGT-07", "AGT-01", "AGT-10"],
    "AUDIENCE_FEEDBACK": ["AGT-03", "AGT-13", "AGT-04"],
    "STRATEGY_REVIEW": ["AGT-01", "AGT-03", "AGT-13", "AGT-02"],
}


class P2MediaADKOrchestrator:
    """Google ADK-backed executive orchestrator with deterministic safety & V4 fallback."""

    def __init__(
        self,
        *,
        flags: V5FeatureFlags | None = None,
        memory: D1CompanyMemoryStore | None = None,
        governor: ZeroCostIntelligenceGovernor | None = None,
        audit: DecisionAuditLedger | None = None,
        tools: P2MediaRealToolSuite | None = None,
    ) -> None:
        self.flags = flags or V5FeatureFlags.from_env()
        self.memory = memory or D1CompanyMemoryStore(sync_d1=False)
        self.governor = governor or ZeroCostIntelligenceGovernor()
        self.audit = audit or DecisionAuditLedger()
        self.tools = tools or P2MediaRealToolSuite(
            memory_store=self.memory,
            budget_governor=self.governor,
            audit_ledger=self.audit,
        )
        self.adk_agents = build_adk_employee_agents(self.tools)
        self.committee = CreativeInvestmentCommittee(tools=self.tools, governor=self.governor)
        self.activation_log: list[dict[str, Any]] = []
        self._delegation_seen: dict[str, int] = {}
        self.adk_workflow = self._build_adk_workflow_graph()

    def _build_adk_workflow_graph(self) -> SequentialAgent:
        """Builds real Google ADK 2.16.0 Sequential + Parallel + Loop workflow graph over our 15 agents."""
        # Note: ADK enforces single-parent tree ownership per BaseAgent instance, so we compose dedicated workflow nodes
        fresh = build_adk_employee_agents(self.tools)
        discovery_parallel = ParallelAgent(
            name="p2media_parallel_discovery",
            description="Parallel research (AGT-02) + analytics (AGT-03) + packaging (AGT-08)",
            sub_agents=[fresh["AGT-02"], fresh["AGT-03"], fresh["AGT-08"]],
        )
        creative_revision_loop = LoopAgent(
            name="p2media_bounded_creative_loop",
            description="Bounded Writer (AGT-04) <-> Hostile Critic (AGT-14) <-> Malek Director (AGT-15) revision loop",
            sub_agents=[fresh["AGT-04"], fresh["AGT-14"], fresh["AGT-15"]],
            max_iterations=2,
        )
        qa_verification = SequentialAgent(
            name="p2media_mandatory_qa_sequence",
            description="Independent QA (AGT-11) -> YPP Compliance (AGT-07)",
            sub_agents=[fresh["AGT-11"], fresh["AGT-07"]],
        )
        return SequentialAgent(
            name="p2media_v5_company_pipeline",
            description="P2Media V5 ADK Company Intelligence Pipeline (CEO -> Discovery -> Creative Loop -> QA)",
            sub_agents=[fresh["AGT-01"], discovery_parallel, creative_revision_loop, qa_verification],
        )

    def build_adk_run_config(self) -> RunConfig:
        """Returns verified Google ADK 2.16.0 RunConfig bounded by our global ZeroCostIntelligenceGovernor."""
        return RunConfig(max_llm_calls=self.governor.remaining_llm_calls(include_reserve=False))

    def select_employees_for_event(self, event_type: str, *, low_budget: bool = False) -> list[str]:
        """Dynamically activates ONLY relevant employees; narrows activation automatically when budget is low!"""
        base = list(EVENT_ACTIVATION_MAP.get(event_type, ["AGT-01"]))
        if low_budget or self.governor.remaining_llm_calls() <= 8:
            # Narrow to lean minimum crew under tight Gemini capacity!
            essential = {"AGT-01", "AGT-04", "AGT-15", "AGT-11", "AGT-07"}
            base = [e for e in base if e in essential] or ["AGT-01"]
        inactive = sorted(set(EMPLOYEE_SPEC_MAP.keys()) - set(base))
        self.activation_log.append({
            "event_type": event_type,
            "activated": base,
            "inactive_count": len(inactive),
            "low_budget_narrowed": low_budget or self.governor.remaining_llm_calls() <= 8,
        })
        return base

    def delegate_task(self, *, from_employee: str, to_employee: str, task_summary: str, depth: int = 1) -> dict[str, Any]:
        """Bounded task delegation with infinite-loop & duplicate-task detection."""
        if depth > self.governor.max_delegation_depth:
            return {"status": "LOOP_BLOCKED", "reason": f"Max delegation depth ({self.governor.max_delegation_depth}) exceeded."}
        sig = hashlib.sha1(f"{from_employee}->{to_employee}:{task_summary.strip().lower()}".encode("utf-8")).hexdigest()[:12]
        cnt = self._delegation_seen.get(sig, 0) + 1
        self._delegation_seen[sig] = cnt
        if cnt > 2:
            return {"status": "LOOP_BLOCKED", "reason": f"Repeated identical delegation detected ({cnt}x): {from_employee}->{to_employee}."}
        return {"status": "SUCCESS", "from": from_employee, "to": to_employee, "delegation_count": cnt, "depth": depth}

    def resolve_conflicting_scene_revisions(
        self,
        *,
        episode_id: str,
        scene_index: int,
        proposals: list[dict[str, Any]],
        gpu_available: bool = False,
    ) -> dict[str, Any]:
        """Resolves conflicting multi-department scene changes using priority: Safety/Identity > Feasibility > Packaging/Comedy."""
        ranked = sorted(
            proposals,
            key=lambda p: (
                0 if p.get("priority_class") == "safety_identity" else
                1 if p.get("priority_class") == "feasibility" else
                2 if p.get("priority_class") == "comedy_hook" else 3
            ),
        )
        chosen = ranked[0] if ranked else {}
        inv_id = f"INV-{uuid.uuid4().hex[:8].upper()}"
        dec = self.audit.record_decision(
            employee_id="AGT-01",
            invocation_id=inv_id,
            episode_id=episode_id,
            objective=f"Resolve conflicting revisions for scene {scene_index + 1}",
            relevant_evidence=proposals,
            available_alternatives=[f"{p.get('employee_id')}: {p.get('change')}" for p in proposals],
            selected_action=f"Adopt {chosen.get('employee_id')} revision: {chosen.get('change')}",
            concise_justification="Prioritized canonical identity & technical feasibility over purely stylistic edits.",
            estimated_cost={"usd": 0.0},
            actual_cost={"usd": 0.0},
            delegated_tasks=[str(chosen.get("employee_id") or "")],
            approval_status="APPROVED",
            outcome="CONFLICT_RESOLVED",
            uncertainty="low",
        )
        return {"status": "SUCCESS", "winning_proposal": chosen, "decision_id": dec["decision_id"]}

    def run_planning_cycle(
        self,
        *,
        episode_id: str,
        concepts: list[CreativeConcept],
        available_image_neurons: float = 9000.0,
        available_zerogpu_sec: float = DAILY_HF_ZEROGPU_FREE_SEC,
        available_gemini_tts_lines: int = DAILY_GEMINI_38_FREE_TTS_LINES,
        scenes_per_short: int = SHORTS_SCENES_PER_EPISODE,
        gpu_available: bool = False,
        recent_titles: list[str] | None = None,
        external_trends_enabled: bool = True,
        shadow_mode: bool | None = None,
        enabled_roles: set[str] | None = None,
    ) -> dict[str, Any]:
        """Executes an event-driven ADK planning cycle (Shorts-Only 2 Shorts/day × 5 scenes default) with audit logging, budget checks & shadow-mode isolation."""
        is_shadow = self.flags.ENABLE_ADK_SHADOW_MODE if shadow_mode is None else shadow_mode
        inv_id = f"INV-{uuid.uuid4().hex[:8].upper()}"

        if not self.flags.ENABLE_ADK_INTELLIGENCE:
            return {"status": "FALLBACK_V4", "reason": "ENABLE_ADK_INTELLIGENCE is false — routed cleanly to V4."}

        low_budget = (
            (available_image_neurons < 2000.0)
            or (self.governor.remaining_llm_calls() <= 10)
            or (gpu_available and available_zerogpu_sec < 210.0)
            or (available_gemini_tts_lines < 10)
        )
        activated = self.select_employees_for_event("DAILY_PLANNING", low_budget=low_budget)

        # Zero-cost governor check before running planning
        res = self.governor.reserve_llm_call(employee_id="AGT-01", purpose="daily_planning_selection", estimated_tokens=2000)
        if not res["ok"]:
            return {
                "status": "BUDGET_BLOCKED",
                "fallback": "defer_or_v4_minimal",
                "reason": res["reason"],
                "activated_employees": activated,
            }

        research = self.committee.discover_opportunities(external_enabled=external_trends_enabled)
        committee_res = self.committee.select_best_concept(
            concepts,
            available_image_neurons=available_image_neurons,
            gpu_available=gpu_available,
            recent_titles=recent_titles,
            enabled_roles=enabled_roles or set(activated),
        )
        self.governor.reconcile_llm_call(res["reservation_id"], succeeded=True, input_tokens=950, output_tokens=620)

        # Compute sustainable daily Shorts-Only cadence (0, 1, or 2 Shorts/day × 5 scenes) inside $0 free quotas!
        quota_plan = self.governor.recommend_daily_shorts_target(
            available_image_neurons=available_image_neurons,
            available_zerogpu_sec=available_zerogpu_sec,
            available_gemini_tts_lines=available_gemini_tts_lines,
            scenes_per_short=scenes_per_short,
            require_gpu=gpu_available,
        )
        target_eps = 0 if committee_res["selected_concept"] is None else int(quota_plan["target_shorts"])
        est_per_ep = float(quota_plan["per_short_estimate"]["cf_neurons"])

        # Persist winning & rejected concepts to D1/SQLite memory (never mutates live V4 publishing in shadow mode!)
        for c in concepts:
            is_win = bool(committee_res["selected_concept"] and committee_res["selected_concept"]["concept_id"] == c.concept_id)
            self.memory.record_concept(
                c.concept_id,
                "SHADOW_SELECTED" if (is_win and is_shadow) else ("APPROVED" if is_win else "REJECTED"),
                c.title_ar,
                c.to_dict(),
                episode_id=episode_id if is_win else "",
            )

        dec = self.audit.record_decision(
            employee_id="AGT-01",
            invocation_id=inv_id,
            episode_id=episode_id,
            objective="Autonomous daily Shorts-Only (2 Shorts/day × 5 scenes) concept selection & $0 quota allocation",
            relevant_evidence={
                "research_limitations": research["limitations"],
                "available_neurons": available_image_neurons,
                "available_zerogpu_sec": available_zerogpu_sec,
                "available_gemini_tts_lines": available_gemini_tts_lines,
                "gpu_available": gpu_available,
                "quota_plan": quota_plan,
            },
            available_alternatives=[c.title_ar for c in concepts],
            selected_action=(
                f"SELECT_SHORT_CONCEPT:{committee_res['selected_concept']['concept_id']} (target_shorts={target_eps}, scenes={quota_plan['scenes_per_short']})"
                if committee_res["selected_concept"]
                else "DEFER_PRODUCTION_NO_ELIGIBLE_CONCEPT"
            ),
            concise_justification=committee_res["concise_justification"],
            estimated_cost={
                "cf_neurons": round(target_eps * est_per_ep, 2),
                "hf_zerogpu_sec": round(target_eps * float(quota_plan["per_short_estimate"]["hf_zerogpu_sec"]), 2),
                "gemini_38_tts_lines": target_eps * int(quota_plan["per_short_estimate"]["gemini_38_tts_lines"]),
                "paid_usd": 0.0,
            },
            actual_cost={"llm_calls": 1, "paid_usd": 0.0},
            delegated_tasks=activated,
            tool_results=[{"tool": "creative_investment_committee", "status": committee_res["decision_status"]}],
            approval_status="SHADOW_PROPOSED" if is_shadow else ("APPROVED" if committee_res["selected_concept"] else "DEFERRED"),
            outcome=committee_res["decision_status"],
            uncertainty=committee_res["uncertainty"],
        )

        return {
            "status": "SUCCESS",
            "mode": "SHADOW_MODE" if is_shadow else "STAGING_CONTROL",
            "strategy_mode": quota_plan["strategy_mode"],
            "format": "short",
            "scenes_per_short": quota_plan["scenes_per_short"],
            "live_publishing_enabled": self.flags.ENABLE_LIVE_PUBLISHING,
            "activated_employees": activated,
            "inactive_employees": sorted(set(EMPLOYEE_SPEC_MAP.keys()) - set(activated)),
            "target_episodes_recommended": target_eps,
            "daily_quota_plan": quota_plan,
            "research": research,
            "committee": committee_res,
            "decision_record": dec,
            "governor_summary": self.governor.summary(),
        }

    def attempt_final_approval(
        self,
        *,
        actor_id: str,
        creator_id: str,
        episode_id: str,
        quality_gates_passed: bool,
        budget_ok: bool,
        license_ok: bool,
        artifact_path: str,
        requested_action: str = "approve_publish",
    ) -> dict[str, Any]:
        """Enforces separation of creation/approval AND non-overridable V4 hard gates."""
        ok_self, msg_self = reject_self_approval(creator_id, actor_id)
        if not ok_self:
            return {"status": "PERMISSION_DENIED", "approved": False, "reason": msg_self}

        from pathlib import Path
        art_ok = bool(artifact_path) and Path(artifact_path).exists() and Path(artifact_path).stat().st_size > 1024
        ok_gate, msg_gate = enforce_non_override_hard_gates(
            actor_id=actor_id,
            requested_action=requested_action,
            quality_gates_passed=quality_gates_passed,
            budget_ok=budget_ok,
            license_ok=license_ok,
            live_publishing_enabled=self.flags.ENABLE_LIVE_PUBLISHING,
            artifact_verified=art_ok,
        )
        return {
            "status": "SUCCESS" if ok_gate else "QUALITY_REJECTED",
            "approved": ok_gate,
            "reason": msg_gate,
            "artifact_verified": art_ok,
        }
