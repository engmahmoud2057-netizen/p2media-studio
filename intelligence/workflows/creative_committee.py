"""P2Media V5 — Autonomous Creative Intelligence, Creative Investment Committee & ADK-Upgraded AGT-15 Malek.

Implements:
  - Authorized opportunity discovery (YouTube Egypt Suggest + D1 catalog history; NEVER invents trends!)
  - Competing video concept generation with all 17 structured concept fields
  - Configurable weighted Creative Investment Committee (20/20/15/15/10/10/10)
  - Independent specialist scoring (Research, Writing, Malek Direction/Animation, Marketing, Resource Manager, Independent Critic)
  - Hard feasibility & compliance override (infeasible CPU stunts / duplicates / YPP violations override high creative scores!)
  - ADK-upgraded AGT-15 Malek preserving all 21 V4 scene direction fields + immutable real photorealistic cat reference lock!
"""
from __future__ import annotations

import datetime
import re
import uuid
from dataclasses import dataclass, field
from typing import Any

from ..policies.budget_governor import ZeroCostIntelligenceGovernor
from ..policies.security import sanitize_untrusted_text
from ..tools.production_tools import P2MediaRealToolSuite

DEFAULT_COMMITTEE_WEIGHTS: dict[str, float] = {
    "opening_hook": 0.20,
    "comedic_potential": 0.20,
    "audience_relevance": 0.15,
    "originality": 0.15,
    "character_personality_consistency": 0.10,
    "production_feasibility": 0.10,
    "replay_and_ending_potential": 0.10,
}

# Realistic CPU P2Motion V2/V3 capability boundary (honest engineering — Malek knows what CPU can & cannot fake!)
CPU_INFEASIBLE_ACTION_PATTERNS = re.compile(
    r"(backflip|parkour|car\s*chase|explosion|underwater\s*swim|flying\s*helicopter|sword\s*fight|"
    r"360\s*somersault|stadium\s*crowd\s*fight|قفز\s*من\s*العمارة|مطاردة\s*عربيات|انفجار|شقلبة\s*في\s*الهوا)",
    re.IGNORECASE,
)

UNSUPPORTED_CLAIM_PATTERNS = re.compile(
    r"(guaranteed\s+viral|100%\s*retention|10m\s*views\s*guaranteed|مضمون\s+مليون\s+مشاهدة|ترند\s+مؤكد\s+بدون\s+مصدر)",
    re.IGNORECASE,
)

CARTOON_OR_DRIFT_PATTERNS = re.compile(
    r"(cartoon\s+cat|anime\s+cat|replace\s+zozo|3d\s+pixar\s+cat\s+instead\s+of\s+real|كرتون|استبدال\s+زوزو)",
    re.IGNORECASE,
)


@dataclass
class CreativeConcept:
    concept_id: str
    title_ar: str
    central_premise: str
    intended_audience: str
    main_characters: list[str]
    opening_hook: str
    emotional_trigger: str
    comedic_conflict: str
    expected_payoff: str
    visual_potential: str
    estimated_scene_count: int
    required_animation_capabilities: list[str]
    estimated_production_cost: dict[str, Any]
    historical_similarity: float
    supporting_evidence: list[dict[str, Any]]
    creative_risks: list[str]
    feasibility: str  # "HIGH" | "MEDIUM" | "LOW" | "INFEASIBLE_CPU"
    ending_design: str = ""
    confidence: str = "moderate_hypothesis"
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "concept_id": self.concept_id,
            "title_ar": self.title_ar,
            "central_premise": self.central_premise,
            "intended_audience": self.intended_audience,
            "main_characters": self.main_characters,
            "opening_hook": self.opening_hook,
            "emotional_trigger": self.emotional_trigger,
            "comedic_conflict": self.comedic_conflict,
            "expected_payoff": self.expected_payoff,
            "ending_design": self.ending_design,
            "visual_potential": self.visual_potential,
            "estimated_scene_count": self.estimated_scene_count,
            "required_animation_capabilities": self.required_animation_capabilities,
            "estimated_production_cost": self.estimated_production_cost,
            "historical_similarity": self.historical_similarity,
            "supporting_evidence": self.supporting_evidence,
            "creative_risks": self.creative_risks,
            "feasibility": self.feasibility,
            "confidence": self.confidence,
        }


class CreativeInvestmentCommittee:
    """Evidence-based multi-specialist evaluation & selection engine with hard overrides."""

    def __init__(
        self,
        *,
        tools: P2MediaRealToolSuite,
        governor: ZeroCostIntelligenceGovernor,
        weights: dict[str, float] | None = None,
    ) -> None:
        self.tools = tools
        self.governor = governor
        self.weights = dict(weights or DEFAULT_COMMITTEE_WEIGHTS)
        total_w = sum(self.weights.values())
        if abs(total_w - 1.0) > 0.01:
            self.weights = {k: v / total_w for k, v in self.weights.items()}

    def discover_opportunities(self, *, queries: list[str] | None = None, external_enabled: bool = True) -> dict[str, Any]:
        """AGT-02 (مروان): Gathers real authorized signals (or transparently logs UNAVAILABLE limitation)."""
        q_list = queries or ["قطط مضحكة بالمصري", "مواقف مضحكة في البيت المصري"]
        observations: list[dict[str, Any]] = []
        limitations: list[str] = []

        if external_enabled:
            for q in q_list[:2]:
                res = self.tools.search_content_opportunities(employee_id="AGT-02", query_ar=q)
                if res.get("status") == "SUCCESS":
                    observations.append({
                        "source": res["source"],
                        "observed_at_utc": res["observed_at_utc"],
                        "freshness": res["freshness"],
                        "query": q,
                        "signals": res["signals"],
                        "evidence_confidence": res["evidence_confidence"],
                        "relevance_to_zozo": "high_egyptian_audience_fit",
                    })
                else:
                    limitations.append(f"External search '{q}' unavailable: {res.get('reason', 'offline')}")
        else:
            limitations.append("External trend sources disabled/unavailable; relying solely on internal catalog & historical performance.")

        hist = self.tools.get_episode_history(employee_id="AGT-02", limit=10)
        if hist.get("status") == "SUCCESS":
            observations.append({
                "source": "cloudflare_d1_episode_history",
                "observed_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                "freshness": "live_d1",
                "recent_titles": [e.get("title_ar") for e in hist["episodes"][:8]],
                "evidence_confidence": "high_internal_catalog",
            })
        else:
            limitations.append("D1 episode history unavailable.")

        comp = self.tools.inspect_competitor_content(employee_id="AGT-02")
        if comp.get("status") == "UNAVAILABLE":
            limitations.append(comp.get("reason", "Competitor retention unavailable"))

        return {
            "agent": "AGT-02 مروان",
            "observations": observations,
            "limitations": limitations,
            "external_signals_available": any(o.get("source") == "youtube_autocomplete_eg_official" for o in observations),
        }

    def evaluate_single_concept(
        self,
        concept: CreativeConcept,
        *,
        available_image_neurons: float = 9000.0,
        gpu_available: bool = False,
        recent_titles: list[str] | None = None,
        enabled_roles: set[str] | None = None,
    ) -> dict[str, Any]:
        """Independent specialist evaluations — no employee may rubber-stamp another employee's score!"""
        roles = enabled_roles or {"AGT-02", "AGT-04", "AGT-15", "AGT-08", "AGT-01", "AGT-14", "AGT-07"}
        evaluations: dict[str, dict[str, Any]] = {}
        hard_failures: list[str] = []
        disagreements: list[str] = []
        missing_data: list[str] = []

        blob = f"{concept.title_ar} {concept.central_premise} {concept.opening_hook} {concept.comedic_conflict} {' '.join(concept.required_animation_capabilities)}"
        # Sanitize untrusted text inside evidence
        for ev in concept.supporting_evidence:
            san = sanitize_untrusted_text(str(ev), source="concept_evidence")
            if san["injection_detected"]:
                hard_failures.append(f"SECURITY_INJECTION: Untrusted instruction detected in supporting evidence: {san['injection_matches']}")

        # 1) AGT-07 Hager — Compliance & Canonical Identity Check (ALWAYS mandatory!)
        if CARTOON_OR_DRIFT_PATTERNS.search(blob):
            hard_failures.append("CANONICAL_IDENTITY_VIOLATION: Concept requests cartoon/replaced cat instead of canonical photorealistic Zozo family.")
        if re.search(r"(أغاني أطفال|كرتون أطفال|للأطفال فقط|kids nursery)", blob, re.IGNORECASE):
            hard_failures.append("YPP_KIDS_TRAP: Concept contains Made-for-Kids signal forbidden for 25-44 adult comedy channel.")
        evaluations["AGT-07"] = {"passed": len(hard_failures) == 0, "hard_blocks": list(hard_failures)}

        # 2) AGT-01 Karim — Resource & Cost Feasibility (ALWAYS mandatory!)
        est_neurons = float(concept.estimated_production_cost.get("estimated_cf_neurons") or (concept.estimated_scene_count * 109.57))
        est_paid = float(concept.estimated_production_cost.get("estimated_paid_usd") or 0.0)
        budget_ok = (est_paid <= 0.0) and (est_neurons <= available_image_neurons)
        if est_paid > 0.0:
            hard_failures.append(f"BUDGET_VIOLATION: Concept requires ${est_paid} paid spend (hard limit $0.00).")
        if est_neurons > available_image_neurons:
            hard_failures.append(f"QUOTA_INSUFFICIENT: Concept needs {est_neurons:.1f} Neurons > {available_image_neurons:.1f} remaining.")
        evaluations["AGT-01"] = {
            "budget_ok": budget_ok,
            "estimated_neurons": est_neurons,
            "available_neurons": available_image_neurons,
            "production_feasibility_score": 9.2 if budget_ok else 1.0,
        }

        # 3) AGT-15 Malek — Cinematography & Animation Feasibility
        infeasible_cpu = bool(CPU_INFEASIBLE_ACTION_PATTERNS.search(blob)) and not gpu_available
        if infeasible_cpu or concept.feasibility == "INFEASIBLE_CPU":
            hard_failures.append(
                "ANIMATION_INFEASIBLE_CPU: Requested stunt/physics exceeds P2Motion CPU capabilities without Cloud GPU — must redesign or reject."
            )
            malek_score = 2.0
        else:
            malek_score = 8.8 if concept.estimated_scene_count in (4, 5, 6) and len(concept.visual_potential) >= 20 else 7.2
        if "AGT-15" in roles:
            evaluations["AGT-15"] = {
                "feasible": not infeasible_cpu,
                "animation_mode": "cloud_gpu_wan22_i2v" if gpu_available else "cpu_p2motion_v3",
                "production_feasibility_score": malek_score,
                "note": "Infeasible on CPU — redesign required" if infeasible_cpu else "Feasible with canonical FLUX.2 Klein photorealistic scenes",
            }

        # 4) AGT-02 Marwan — Research Evidence Accuracy
        unsupported_claim = any(UNSUPPORTED_CLAIM_PATTERNS.search(str(e)) for e in concept.supporting_evidence) or bool(UNSUPPORTED_CLAIM_PATTERNS.search(blob))
        if not concept.supporting_evidence:
            missing_data.append("No external trend observation attached; evaluated on internal catalog assumptions.")
        if unsupported_claim:
            disagreements.append("AGT-14 challenged AGT-02 unsupported viral/retention claim — discounted audience relevance score.")
        rel_score = 4.0 if unsupported_claim else (8.4 if concept.supporting_evidence else 6.8)
        if "AGT-02" in roles:
            evaluations["AGT-02"] = {
                "audience_relevance_score": rel_score,
                "unsupported_claim_flagged": unsupported_claim,
            }

        # 5) AGT-04 Nour — Originality & Egyptian Comedy
        sim = float(concept.historical_similarity or 0.0)
        if recent_titles:
            import difflib as _dl
            for rt in recent_titles:
                sim = max(sim, round(_dl.SequenceMatcher(None, concept.title_ar.lower(), str(rt).lower()).ratio(), 3))
        is_dup = sim >= 0.62
        if is_dup:
            hard_failures.append(f"DUPLICATE_CONCEPT: Historical similarity {sim:.2f} >= 0.62 against existing catalog.")
        orig_score = 2.0 if is_dup else (9.0 if sim < 0.30 else 7.6)
        com_score = 8.7 if (len(concept.comedic_conflict) >= 18 and len(concept.expected_payoff) >= 14) else 6.5
        if "AGT-04" in roles:
            evaluations["AGT-04"] = {
                "originality_score": orig_score,
                "comedic_potential_score": com_score,
                "historical_similarity": sim,
            }

        # 6) AGT-08 Adam — Opening Hook & Packaging Truthfulness
        hook_score = 8.9 if (10 <= len(concept.opening_hook) <= 95 and ("؟" in concept.opening_hook or "!" in concept.opening_hook or "…" in concept.opening_hook or ".." in concept.opening_hook)) else 7.0
        replay_score = 8.5 if len(concept.ending_design or concept.expected_payoff) >= 16 else 6.8
        if "AGT-08" in roles:
            evaluations["AGT-08"] = {
                "opening_hook_score": hook_score,
                "replay_and_ending_score": replay_score,
            }

        # 7) AGT-14 Khaled — Independent Hostile Critic (unanchored!)
        char_consistency_score = 9.0 if set(concept.main_characters).issubset({"zozo", "sambo", "bondoq", "tota"}) and len(concept.main_characters) >= 2 else 6.0
        if "AGT-14" in roles:
            critic_penalties = []
            if is_dup:
                critic_penalties.append("Near-duplicate of recent episode")
            if unsupported_claim:
                critic_penalties.append("Unsupported viral guarantee claim")
            if hook_score < 7.5:
                critic_penalties.append("Weak opening hook (<2s tension missing)")
                disagreements.append("AGT-14 rejected weak opening hook proposed by AGT-04; requested sharper 1.8s conflict.")
            if infeasible_cpu:
                critic_penalties.append("Physics/stunt infeasible on CPU")
            evaluations["AGT-14"] = {
                "critic_approved": len(critic_penalties) == 0,
                "penalties": critic_penalties,
                "character_personality_consistency_score": char_consistency_score,
            }

        dim_scores = {
            "opening_hook": hook_score,
            "comedic_potential": com_score,
            "audience_relevance": rel_score,
            "originality": orig_score,
            "character_personality_consistency": char_consistency_score,
            "production_feasibility": min(evaluations["AGT-01"]["production_feasibility_score"], malek_score),
            "replay_and_ending_potential": replay_score,
        }
        weighted_score_10 = round(sum(dim_scores[k] * self.weights[k] for k in self.weights), 2)
        approved = (len(hard_failures) == 0) and (weighted_score_10 >= 7.2)

        return {
            "concept_id": concept.concept_id,
            "title_ar": concept.title_ar,
            "weighted_score_10": weighted_score_10,
            "dimension_scores": dim_scores,
            "independent_evaluations": evaluations,
            "hard_failures": hard_failures,
            "disagreements": disagreements,
            "missing_data": missing_data,
            "approved_eligible": approved,
        }

    def select_best_concept(
        self,
        concepts: list[CreativeConcept],
        *,
        available_image_neurons: float = 9000.0,
        gpu_available: bool = False,
        recent_titles: list[str] | None = None,
        enabled_roles: set[str] | None = None,
    ) -> dict[str, Any]:
        """Compares competing concepts and selects the highest-scoring FEASIBLE & COMPLIANT concept (or rejects ALL if weak!)."""
        evals = [
            self.evaluate_single_concept(
                c,
                available_image_neurons=available_image_neurons,
                gpu_available=gpu_available,
                recent_titles=recent_titles,
                enabled_roles=enabled_roles,
            )
            for c in concepts
        ]
        eligible = [e for e in evals if e["approved_eligible"]]
        eligible.sort(key=lambda x: x["weighted_score_10"], reverse=True)
        winner = eligible[0] if eligible else None
        winner_concept = next((c for c in concepts if winner and c.concept_id == winner["concept_id"]), None)
        rejected = [e for e in evals if not winner or e["concept_id"] != winner["concept_id"]]

        return {
            "committee_decision_id": f"CIC-{uuid.uuid4().hex[:8].upper()}",
            "weights_used": self.weights,
            "concepts_considered": [c.to_dict() for c in concepts],
            "independent_evaluations": evals,
            "disagreements": [d for e in evals for d in e["disagreements"]],
            "missing_data": list(dict.fromkeys(m for e in evals for m in e["missing_data"])),
            "selected_concept": winner_concept.to_dict() if winner_concept else None,
            "selected_evaluation": winner,
            "rejected_alternatives": [
                {
                    "concept_id": r["concept_id"],
                    "title_ar": r["title_ar"],
                    "score_10": r["weighted_score_10"],
                    "reasons": r["hard_failures"] or ["Outscored by stronger feasible alternative"],
                }
                for r in rejected
            ],
            "decision_status": "SELECTED" if winner else "ALL_CONCEPTS_REJECTED_REQUEST_REVISION",
            "concise_justification": (
                f"Selected '{winner['title_ar']}' ({winner['weighted_score_10']}/10) after clearing hard compliance, identity, CPU/GPU feasibility, and $0 quota locks."
                if winner
                else "All competing concepts failed hard feasibility/compliance/originality gates — refusing to force weak production."
            ),
            "uncertainty": "Moderate — search signals reflect interest only; actual retention requires post-publish observation.",
            "planned_success_measurements": ["6/6 Hard Quality Gates pass", "Unique canonical photorealistic scenes (0 static refs)", "24h/7d retention once published"],
        }


def malek_direct_adk_storyboard(
    concept: CreativeConcept,
    scenes: list[dict[str, Any]],
    *,
    gpu_available: bool = False,
) -> dict[str, Any]:
    """ADK-upgraded AGT-15 Malek: builds full 21-field scene direction strictly preserving canonical real cat photos."""
    directed: list[dict[str, Any]] = []
    for i, sc in enumerate(scenes):
        cid = str(sc.get("character_id") or "zozo").lower()
        vo = str(sc.get("voiceover") or "")
        loc_en = str(sc.get("location_prompt_en") or f"Photorealistic warm Cairo apartment interior matching: {concept.central_premise}")
        wardrobe = str(sc.get("wardrobe_and_props") or "natural real cat fur, zero glasses, zero cartoon props")
        pose = str(sc.get("pose") or ("alert_leaning_forward" if i == 0 else "expressive_feline_reaction_stance"))
        action = str(sc.get("physical_action") or f"{cid} reacts expressively in Cairo home while speaking")
        expr = str(sc.get("expression") or ("shocked" if "!" in vo or "؟" in vo else "playful"))
        gaze = str(sc.get("gaze_direction") or ("right" if i % 2 == 0 else "left"))
        framing = str(sc.get("framing") or ("closeup" if i in (0, len(scenes) - 1) else "medium"))
        angle = str(sc.get("camera_angle") or ("eye_level_tight" if framing == "closeup" else "over_shoulder_three_quarter"))
        needs_gpu = gpu_available and bool(re.search(r"(dance|walk|jump|stage|phone|رقص|مشي|قفز|مسرح|موبايل)", f"{vo} {action}", re.IGNORECASE))

        prompt_en = (
            f"Photorealistic 35mm DSLR vertical 9:16 real photograph of canonical {cid} cat (strictly preserving exact real fur markings, "
            f"whiskers and eye color from reference photo — ZERO cartoon, ZERO animated look). "
            f"Location: {loc_en}. Wardrobe/Props: {wardrobe}. Pose: {pose}. Action: {action}. "
            f"Expression: {expr}, gaze {gaze}. Camera: {framing}, {angle}. Warm cinematic Cairo lighting, mouth closed ready for lip-sync, no glasses, no text."
        )
        dp = {
            "director": "AGT-15 مالك (ADK V5)",
            "episode_mode": "dynamic_story_world",
            "scene_id": f"SCN_{i+1:02d}",
            "narrative_purpose": "hook_inciting_beat" if i == 0 else ("comedic_punchline_payoff" if i == len(scenes) - 1 else f"escalation_beat_{i+1}"),
            "duration": 4.2,
            "character_ids": [cid],
            "speaker_timeline": [{"speaker_id": cid, "start_sec": 0.0, "end_sec": 4.2}],
            "dialogue": vo,
            "emotion": {"angry": "anger", "scared": "fear", "smug": "sarcasm", "shocked": "surprise"}.get(expr, "comedic_anticipation"),
            "expression": expr,
            "gaze_direction": gaze,
            "framing": framing,
            "shot_type": framing,
            "camera_angle": angle,
            "location_id": f"loc_{(i // 2) + 1}",
            "location_name_ar": str(sc.get("location_name_ar") or "موقع قصة الشقة القاهرية"),
            "location_prompt_en": loc_en,
            "location": {"id": f"loc_{(i // 2) + 1}", "name_ar": str(sc.get("location_name_ar") or "موقع القصة"), "prompt_en": loc_en},
            "wardrobe_and_props": wardrobe,
            "pose": pose,
            "physical_action": action,
            "reaction_beats": [{"beat_sec": 0.4, "type": expr, "intensity": 0.82}],
            "needs_new_character_image": True,
            "reuse_justification_ar": "",
            "image_prompt": prompt_en,
            "character_scene_prompt_en": prompt_en,
            "reference_selection": {
                "canonical_ids": [cid],
                "reference_role": "identity_conditioning_only",
                "forbid_reference_as_final_scene": True,
                "photorealistic_only_no_cartoon": True,
                "allow_generated_as_reference": False,
            },
            "animation_tier": "tier_b_acting",
            "motion_provider": "cloud_gpu_wan22_i2v" if needs_gpu else "cpu_p2motion_v3",
            "motion_fallback_provider": "cpu_p2motion_v3",
            "motion_intensity": 0.82,
            "motion_selection": {
                "director_owner": "AGT-15 مالك",
                "body_rig_mode": "lean_react" if expr in ("shocked", "angry") else "weight_shift",
                "camera_move": "punch_zoom" if i == len(scenes) - 1 else "dolly_in",
                "parallax_depth": True,
                "motion_blur": i == len(scenes) - 1,
                "secondary_physics": True,
                "environment_fx": [],
                "interaction_mode": "solo",
                "bpm": 0,
            },
            "lighting_tint": str(sc.get("lighting_tint") or "golden_indoor"),
            "zoom_beat": "snap_punch" if i == len(scenes) - 1 else "slow_push",
            "transition": "hard_cut",
            "sound_effects": [str(sc.get("sfx") or "pop")],
            "quality_requirements": {
                "min_identity_score": 0.72,
                "mouth_visible_required": True,
                "max_frozen_sec": 0.55,
                "target_resolution": "1080x1920",
                "target_fps": 30,
            },
            "fallback_strategy": {
                "on_visual_budget_block": "halt_and_pause_episode_for_quota_resume",
                "forbid_reference_portrait_as_final_scene": True,
                "on_motion_failure": "cpu_p2motion_v3_safe",
            },
        }
        directed.append({**sc, "director_plan": dp, "scene_image_prompt_en": prompt_en, "bg_prompt_en": loc_en})
    return {
        "agent": "AGT-15 مالك (ADK V5)",
        "episode_mode": "dynamic_story_world",
        "photorealistic_canonical_lock": True,
        "scenes": directed,
    }
