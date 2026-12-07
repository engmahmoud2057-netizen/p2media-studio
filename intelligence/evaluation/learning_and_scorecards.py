"""P2Media V5 — Evidence-Based Organizational Learning System & Role-Specific Employee Scorecards.

Strict Epistemic Discipline:
  - Compares episodes ONLY within comparable observation windows (e.g., 24h vs 24h, 7d vs 7d).
  - Separates correlation from causation — generates testable hypotheses with explicit uncertainty.
  - NEVER auto-rewrites employee system prompts from a single noisy/weak analytics signal!
  - Clearly distinguishes `LIVE_OBSERVED` vs `SIMULATED_SYNTHETIC` data.
  - Evaluates employee value by measurable outcomes (NOT task volume!), identifying low-value activations for consolidation.
"""
from __future__ import annotations

import datetime
import uuid
from dataclasses import dataclass
from typing import Any


@dataclass
class EpisodeOutcomeRecord:
    episode_id: str
    observation_window_hours: int
    data_source: str  # "LIVE_OBSERVED" | "SIMULATED_SYNTHETIC"
    story_category: str
    opening_hook_type: str
    characters: list[str]
    duration_sec: float
    views: int | None
    engaged_views: int | None
    avg_view_duration_sec: float | None
    avg_pct_viewed: float | None
    viewed_vs_swiped_pct: float | None
    likes: int | None
    comments: int | None
    shares: int | None
    subscribers_gained: int | None
    traffic_source: str = "UNAVAILABLE"


class OrganizationalLearningEngine:
    """Window-normalized outcome analyzer & hypothesis generator."""

    def __init__(self) -> None:
        self.hypotheses: list[dict[str, Any]] = []

    def analyze_comparable_window(
        self,
        records: list[EpisodeOutcomeRecord],
        *,
        target_window_hours: int = 24,
        tolerance_hours: int = 4,
    ) -> dict[str, Any]:
        """Filters strictly to comparable observation windows before computing any comparative signal."""
        comparable = [
            r for r in records
            if abs(r.observation_window_hours - target_window_hours) <= tolerance_hours
            and r.avg_pct_viewed is not None
        ]
        excluded_window_mismatch = [
            {"episode_id": r.episode_id, "window_h": r.observation_window_hours, "reason": "Non-comparable observation window"}
            for r in records
            if abs(r.observation_window_hours - target_window_hours) > tolerance_hours
        ]
        missing_metrics = [
            {"episode_id": r.episode_id, "reason": "avg_pct_viewed UNAVAILABLE (never coerced to 0)"}
            for r in records
            if r.avg_pct_viewed is None
        ]

        generated_hypotheses: list[dict[str, Any]] = []
        prompt_modification_allowed = False  # NEVER auto-mutate prompts on < 5 comparable live episodes!

        if len(comparable) >= 2:
            by_cat: dict[str, list[float]] = {}
            for r in comparable:
                by_cat.setdefault(r.story_category, []).append(float(r.avg_pct_viewed or 0.0))
            cat_avgs = {k: round(sum(v) / len(v), 2) for k, v in by_cat.items()}
            sorted_cats = sorted(cat_avgs.items(), key=lambda x: x[1], reverse=True)
            if len(sorted_cats) >= 2 and (sorted_cats[0][1] - sorted_cats[-1][1]) >= 8.0:
                best_c, best_v = sorted_cats[0]
                worst_c, worst_v = sorted_cats[-1]
                is_synth = any(r.data_source != "LIVE_OBSERVED" for r in comparable)
                hyp = {
                    "hypothesis_id": f"HYP-{uuid.uuid4().hex[:8].upper()}",
                    "statement": f"Story category '{best_c}' ({best_v}% avg viewed @ {target_window_hours}h) correlates with higher retention than '{worst_c}' ({worst_v}%); test 2 follow-up episodes before changing strategy.",
                    "correlation_not_causation": True,
                    "sample_size": len(comparable),
                    "data_origin": "SIMULATED_SYNTHETIC" if is_synth else "LIVE_OBSERVED",
                    "auto_prompt_mutation_blocked": True,
                    "uncertainty": "high_small_sample" if len(comparable) < 6 else "moderate",
                    "created_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                }
                generated_hypotheses.append(hyp)
                self.hypotheses.append(hyp)

        return {
            "target_window_hours": target_window_hours,
            "comparable_count": len(comparable),
            "excluded_window_mismatch": excluded_window_mismatch,
            "missing_metrics": missing_metrics,
            "generated_hypotheses": generated_hypotheses,
            "auto_prompt_modification_allowed": prompt_modification_allowed,
            "epistemic_note": "Single weak or synthetic analytics signals NEVER auto-modify employee instructions.",
        }


def compute_employee_scorecards(
    decision_records: list[dict[str, Any]],
    activation_log: list[dict[str, Any]],
    *,
    defect_counts: dict[str, int] | None = None,
) -> dict[str, Any]:
    """Role-specific employee performance scorecards measuring actual value (NOT vanity task counts)."""
    defects = defect_counts or {}
    by_emp: dict[str, list[dict[str, Any]]] = {}
    for rec in decision_records:
        by_emp.setdefault(str(rec.get("employee_id") or ""), []).append(rec)

    activations_count: dict[str, int] = {}
    for ev in activation_log:
        for emp in ev.get("activated", []):
            activations_count[emp] = activations_count.get(emp, 0) + 1

    scorecards: dict[str, dict[str, Any]] = {}
    for emp_id in sorted(set(list(by_emp.keys()) + list(activations_count.keys()))):
        recs = by_emp.get(emp_id, [])
        approved = sum(1 for r in recs if r.get("approval_status") in ("APPROVED", "SHADOW_PROPOSED"))
        rejected = sum(1 for r in recs if r.get("approval_status") == "REJECTED")
        total_paid = sum(float((r.get("actual_cost") or {}).get("paid_usd") or 0.0) for r in recs)
        scorecards[emp_id] = {
            "activations": activations_count.get(emp_id, 0),
            "recorded_decisions": len(recs),
            "approved_or_proposed": approved,
            "rejected_or_blocked": rejected,
            "defects_caught_or_attributed": defects.get(emp_id, 0),
            "actual_paid_usd": round(total_paid, 4),
            "value_assessment": "HIGH_VALUE" if (len(recs) > 0 or defects.get(emp_id, 0) > 0) else "CANDIDATE_FOR_SELECTIVE_DEACTIVATION",
        }
    return {
        "evaluated_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "scorecards": scorecards,
        "consolidation_recommendation": [
            emp for emp, sc in scorecards.items() if sc["activations"] > 2 and sc["recorded_decisions"] == 0 and sc["defects_caught_or_attributed"] == 0
        ],
    }
