# P2Media V5 — Organizational Learning & Employee Performance Scorecards

- **Code Enforcement**: `intelligence/evaluation/learning_and_scorecards.py`, `intelligence/memory/d1_session_service.py`

## 1. Anti-Hallucination Learning Rules
1. **Observation Window Normalization**: `OrganizationalLearningEngine` strictly refuses apples-to-oranges comparisons across mismatched post-publish windows (e.g., `1h` vs `7d` episodes are flagged `Non-comparable observation window`, verified in `ADV-V5-26`).
2. **Honest `UNAVAILABLE` Reporting**: When YouTube Analytics OAuth is not configured (`youtube_api_configured: false` in live `/api/health`), retention curves are reported explicitly as `status: "UNAVAILABLE", observed_metrics: None` — NEVER fabricated or silently coerced to `0` (`ADV-V5-18`).
3. **No Silent Prompt Mutation**: Performance anomalies generate structured, human-reviewable `LearningHypothesis` records (`test 2 follow-up episodes before changing strategy`) stored in `D1CompanyMemoryStore` scope `learning_hypotheses` — employee system prompts are NEVER silently mutated (`ADV-V5-24`).

## 2. Employee Performance Scorecards (`compute_employee_scorecards`)
- Tracks per-employee `activations`, `recorded_decisions`, `approved_or_proposed`, `rejected_or_blocked`, `defects_caught_or_attributed`, `actual_paid_usd`, and flags under-contributing roles (`CANDIDATE_FOR_SELECTIVE_DEACTIVATION`) versus high-signal roles (`HIGH_VALUE`).
- In controlled suite evaluation (`metrics_v5_suite.json`), `AGT-01` (CEO/Resource), `AGT-14` (Critic, `3` defects caught), and `AGT-15` (Director, `1` feasibility defect caught) scored `HIGH_VALUE`, confirming that selective event-driven activation (5–7 active agents per phase, 8–10 inactive) beats waking all 15 employees simultaneously.

## 3. What Remains Unproven (Honest Boundary)
- Because `ENABLE_LIVE_PUBLISHING=false` and YouTube Analytics OAuth is not connected on this pilot branch, **real audience retention lift and CTR improvement are NOT proven yet**. All organizational learning verification in V5 is currently `UNIT/SIMULATED_ONLY` until post-publish 24h/7d YouTube Analytics accumulate over 10+ published episodes.
