-- P2Media OMEGA — Phase 11: FRACTAL Compounding Intelligence Engine
-- Strictly additive migration (0019). Reuses existing OMEGA Phases 1-10 registries
-- (omega_evidence_ledger, omega_events, omega_strategy_versions, omega_experiments,
--  omega_synapse_experiences, omega_synapse_playbooks, omega_audit_runs).
-- ZERO destructive DDL, ZERO edits to production tables, ZERO extra permanent employees or Cron triggers.

-- 1. Versioned Compositional Skill Graph
-- Connects validated skills, knowledge, strategies, experiences, experiments, evidence, and employee capabilities.
CREATE TABLE IF NOT EXISTS omega_fractal_skill_nodes (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  skill_key TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  domain TEXT NOT NULL,
  owner_agent_id TEXT NOT NULL,
  channel_scope TEXT NOT NULL,
  is_generalizable INTEGER NOT NULL DEFAULT 0,
  node_kind TEXT NOT NULL DEFAULT 'ATOMIC_SKILL', -- ATOMIC_SKILL | COMPOSED_SKILL | DISTILLED_SKILL
  supporting_evidence_ids_json TEXT NOT NULL,
  linked_experience_ids_json TEXT NOT NULL DEFAULT '[]',
  linked_strategy_ids_json TEXT NOT NULL DEFAULT '[]',
  linked_experiment_ids_json TEXT NOT NULL DEFAULT '[]',
  prerequisite_skill_ids_json TEXT NOT NULL DEFAULT '[]',
  applicable_conditions_json TEXT NOT NULL DEFAULT '[]',
  resource_requirements_json TEXT NOT NULL DEFAULT '{}',
  successful_outcomes_json TEXT NOT NULL DEFAULT '[]',
  known_limitations_json TEXT NOT NULL DEFAULT '[]',
  compatible_skill_ids_json TEXT NOT NULL DEFAULT '[]',
  incompatible_skill_ids_json TEXT NOT NULL DEFAULT '[]',
  rollback_parent_id TEXT,
  status TEXT NOT NULL DEFAULT 'VALIDATED', -- CANDIDATE | VALIDATED | INVALIDATED_CASCADE | QUARANTINED | STALE | ROLLED_BACK
  invalidation_reason TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_fractal_nodes_scope
  ON omega_fractal_skill_nodes (channel_scope, status, domain);

-- 2. Autonomous Skill Compositions & Independent Unseen Evaluations
CREATE TABLE IF NOT EXISTS omega_fractal_compositions (
  id TEXT PRIMARY KEY,
  channel_scope TEXT NOT NULL,
  proposer_agent_id TEXT NOT NULL,
  evaluator_agent_id TEXT NOT NULL,
  composed_skill_id TEXT,
  component_skill_ids_json TEXT NOT NULL,
  hypothesis_ar TEXT NOT NULL,
  capability_summary_ar TEXT NOT NULL,
  unseen_task_set_id TEXT NOT NULL,
  baseline_score REAL NOT NULL,
  composed_score REAL NOT NULL,
  delta_score REAL NOT NULL,
  resource_delta_units REAL NOT NULL DEFAULT 0,
  compounding_depth INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL, -- VALIDATED_COMPOSITION | REJECTED_NO_MEASURABLE_VALUE | REJECTED_INCOMPATIBLE | REJECTED_CIRCULAR | REJECTED_CROSS_CHANNEL | INVALIDATED_CASCADE
  rejection_reason TEXT,
  evidence_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_fractal_comp_scope
  ON omega_fractal_compositions (channel_scope, status, created_at);

-- 3. Experience Distillation (Compact Decision Rules / Playbooks / Declarative Workflows / Deterministic Ops)
CREATE TABLE IF NOT EXISTS omega_fractal_distillations (
  id TEXT PRIMARY KEY,
  channel_scope TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  artifact_kind TEXT NOT NULL, -- COMPACT_DECISION_RULE | REUSABLE_PLAYBOOK | DECLARATIVE_WORKFLOW | DETERMINISTIC_OPERATION | STRUCTURED_KNOWLEDGE
  problem_pattern_ar TEXT NOT NULL,
  distilled_rule_json TEXT NOT NULL,
  source_evidence_ids_json TEXT NOT NULL,
  source_experience_ids_json TEXT NOT NULL,
  llm_calls_before INTEGER NOT NULL DEFAULT 1,
  llm_calls_after INTEGER NOT NULL DEFAULT 0,
  cpu_ms_saved REAL NOT NULL DEFAULT 0,
  autonomous_code_modified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'VALIDATED', -- VALIDATED | QUARANTINED | ROLLED_BACK
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_fractal_distill_scope
  ON omega_fractal_distillations (channel_scope, status, created_at);

-- 4. Genuine Intelligence Reinvestment Ledger (Strictly Inside Existing Authorized Budgets)
CREATE TABLE IF NOT EXISTS omega_fractal_reinvestments (
  id TEXT PRIMARY KEY,
  day_key TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  saved_llm_calls REAL NOT NULL DEFAULT 0,
  saved_context_chars INTEGER NOT NULL DEFAULT 0,
  saved_processing_ms REAL NOT NULL DEFAULT 0,
  saved_repeated_work_count INTEGER NOT NULL DEFAULT 0,
  saved_failed_ops_count INTEGER NOT NULL DEFAULT 0,
  reinvested_experimental_calls INTEGER NOT NULL DEFAULT 0,
  global_budget_cap INTEGER NOT NULL,
  channel_budget_cap INTEGER NOT NULL,
  prod_reserve_touched INTEGER NOT NULL DEFAULT 0,
  external_spend_usd REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL, -- ALLOCATED | CAPPED_BY_BUDGET | DENIED_NO_SAVINGS | DENIED_KILL_SWITCH
  evidence_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_fractal_reinvest_day
  ON omega_fractal_reinvestments (day_key, channel_id, status);

-- 5. Longitudinal Intelligence Growth Measurement (Integrated with Phase 9 Continuous Audit)
CREATE TABLE IF NOT EXISTS omega_fractal_growth_metrics (
  id TEXT PRIMARY KEY,
  window_key TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  validated_knowledge_units INTEGER NOT NULL DEFAULT 0,
  validated_reusable_skills INTEGER NOT NULL DEFAULT 0,
  successful_skill_compositions INTEGER NOT NULL DEFAULT 0,
  successful_novel_tasks INTEGER NOT NULL DEFAULT 0,
  verified_knowledge_transfers INTEGER NOT NULL DEFAULT 0,
  avg_skill_acquisition_ms REAL,
  model_calls_per_success REAL,
  cost_per_success_usd REAL NOT NULL DEFAULT 0,
  creative_originality_score REAL,
  repeated_error_frequency REAL,
  learning_overhead_ratio REAL,
  production_compatible INTEGER NOT NULL DEFAULT 1,
  growth_model_verdict TEXT NOT NULL DEFAULT 'INSUFFICIENT_LONGITUDINAL_DATA',
  iq_scores_fabricated INTEGER NOT NULL DEFAULT 0,
  audit_run_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_fractal_growth_window
  ON omega_fractal_growth_metrics (channel_id, window_key, created_at);
