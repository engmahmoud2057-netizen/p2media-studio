-- P2Media OMEGA — Phase 4 Artificial Scientist & Audience Intelligence Additive Migration (0013)
-- STRICT CONTRACT (OMEGA-INV-05):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - Preserves official YouTube metric definitions strictly without replacing unavailable analytics with zero.

CREATE TABLE IF NOT EXISTS omega_channel_world_models (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  model_version INTEGER NOT NULL,
  metrics_json TEXT NOT NULL,             -- Distinct official metrics (nullable: shorts_views, engaged_views, thumbnail_impressions_ctr_pct, avg_pct_viewed, stayed_to_watch_pct)
  model_json TEXT NOT NULL,               -- Interests, formats, creative identity, publishing conditions, production constraints, uncertain assumptions
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  platform_retention_expires_at TEXT NOT NULL,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(channel_id, model_version)
);
CREATE INDEX IF NOT EXISTS idx_omega_wm_ch ON omega_channel_world_models(channel_id, model_version DESC);

CREATE TABLE IF NOT EXISTS omega_predictions (
  id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  domain_key TEXT NOT NULL,
  prediction_version INTEGER NOT NULL DEFAULT 1,
  metric_name TEXT NOT NULL,
  predicted_value REAL NOT NULL,
  uncertainty_low REAL NOT NULL,
  uncertainty_high REAL NOT NULL,
  rationale_ar TEXT NOT NULL,
  immutable_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  evaluated_at TEXT,
  actual_value REAL,
  abs_error REAL,
  within_interval INTEGER,
  correlation_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_pred_exp ON omega_predictions(experiment_id, agent_id);
CREATE INDEX IF NOT EXISTS idx_omega_pred_agent ON omega_predictions(agent_id, domain_key, evaluated_at);

CREATE TABLE IF NOT EXISTS omega_scientific_experiments (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  proposer_agent_id TEXT NOT NULL,
  evaluator_agent_id TEXT,
  experiment_fingerprint TEXT NOT NULL,
  evidence_mode TEXT NOT NULL,            -- HISTORICAL_REPLAY | OFFLINE_VALIDATION | FOUNDER_APPROVED_LIVE
  stage TEXT NOT NULL DEFAULT 'PREREGISTERED',
  question_ar TEXT NOT NULL,
  hypothesis_ar TEXT NOT NULL,
  baseline_spec_json TEXT NOT NULL,
  challenger_spec_json TEXT NOT NULL,
  success_criteria_json TEXT NOT NULL,
  preregistration_hash TEXT NOT NULL,
  preregistered_at TEXT NOT NULL,
  sample_size_baseline INTEGER NOT NULL DEFAULT 0,
  sample_size_challenger INTEGER NOT NULL DEFAULT 0,
  confounders_json TEXT NOT NULL DEFAULT '[]',
  resource_cost_json TEXT NOT NULL DEFAULT '{}',
  outcome_json TEXT,
  outcome_recorded_at TEXT,
  verdict TEXT,                           -- SUPPORTED | REJECTED | INCONCLUSIVE
  uncertainty_ar TEXT NOT NULL DEFAULT '',
  limitations_ar TEXT NOT NULL DEFAULT '',
  actual_live_improvement_claimed INTEGER NOT NULL DEFAULT 0,
  new_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_sci_ch ON omega_scientific_experiments(channel_id, verdict, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_omega_sci_fp ON omega_scientific_experiments(channel_id, experiment_fingerprint);

CREATE TABLE IF NOT EXISTS omega_bandit_arms (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  arm_key TEXT NOT NULL,
  context_bucket TEXT NOT NULL DEFAULT 'default',
  pulls INTEGER NOT NULL DEFAULT 0,
  discounted_pulls REAL NOT NULL DEFAULT 0,
  discounted_reward_sum REAL NOT NULL DEFAULT 0,
  pending_delayed_count INTEGER NOT NULL DEFAULT 0,
  discount_gamma REAL NOT NULL DEFAULT 0.85,
  updated_at TEXT NOT NULL,
  UNIQUE(channel_id, arm_key, context_bucket)
);

CREATE TABLE IF NOT EXISTS omega_synthetic_hypotheses (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  generated_by_agent_id TEXT NOT NULL,
  hypothesis_ar TEXT NOT NULL,
  synthetic_persona_note_ar TEXT NOT NULL,
  is_simulated INTEGER NOT NULL DEFAULT 1,
  real_audience_evidence INTEGER NOT NULL DEFAULT 0,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
