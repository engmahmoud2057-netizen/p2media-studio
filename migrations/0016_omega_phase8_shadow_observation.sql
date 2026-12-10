-- P2Media OMEGA — Phase 8 Shadow Observation & Independent Validation Additive Migration (0016)
-- STRICT CONTRACT (OMEGA-INV-01..11):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - Preserves all production decisions; all observation records locked to shadow_mode = 1.

CREATE TABLE IF NOT EXISTS omega_shadow_observations (
  id TEXT PRIMARY KEY,
  window_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  category TEXT NOT NULL,                  -- independent_discovery | employee_collaboration | creative_proposal | rejected_hypothesis | skill_improvement | prediction | validated_lesson | baseline_decision_diff | deferred_quota_unavailable
  ref_id TEXT NOT NULL DEFAULT '',
  summary_ar TEXT NOT NULL,
  baseline_decision_summary TEXT NOT NULL DEFAULT '',
  shadow_decision_summary TEXT NOT NULL DEFAULT '',
  llm_calls_used INTEGER NOT NULL DEFAULT 0,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  cpu_ms REAL NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0.0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_shadow_win ON omega_shadow_observations(window_id, channel_id, category);

CREATE TABLE IF NOT EXISTS omega_validation_benchmarks (
  id TEXT PRIMARY KEY,
  benchmark_name TEXT NOT NULL,
  task_count INTEGER NOT NULL,
  held_out_count INTEGER NOT NULL,
  arms_json TEXT NOT NULL,
  uncertainty_json TEXT NOT NULL,
  resource_profile_json TEXT NOT NULL,
  verdict TEXT NOT NULL,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
