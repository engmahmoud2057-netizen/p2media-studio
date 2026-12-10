-- P2Media OMEGA — Phase 10 SYNAPSE Intelligence Layer Additive Migration (0018)
-- STRICT CONTRACT (OMEGA-INV-01..11):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_synapse_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables; ZERO additional permanent employees or Cron triggers.
--   - Reuses existing global & per-channel OMEGA budgets (5/channel/day, 10/global/day); strictly disabled by default (`OMEGA_SYNAPSE=false`).

CREATE TABLE IF NOT EXISTS omega_synapse_experiences (
  id TEXT PRIMARY KEY,
  channel_scope TEXT NOT NULL,                      -- Strict channel_id OR 'AUTHORIZED_GENERAL_PRINCIPLE'
  source_agent_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  rollback_parent_id TEXT,
  status TEXT NOT NULL DEFAULT 'CANDIDATE',         -- CANDIDATE | VALIDATED | INVALIDATED | ROLLED_BACK
  dedupe_hash TEXT NOT NULL UNIQUE,
  original_experience_json TEXT NOT NULL,
  problem_context_ar TEXT NOT NULL,
  supporting_evidence_ids_json TEXT NOT NULL,       -- Mandatory non-empty verified evidence IDs
  successful_solution_ar TEXT NOT NULL,
  failed_alternatives_json TEXT NOT NULL DEFAULT '[]',
  generalizable_principles_json TEXT NOT NULL DEFAULT '[]',
  applicable_conditions_json TEXT NOT NULL DEFAULT '[]',
  limitations_counterexamples_json TEXT NOT NULL DEFAULT '[]',
  confidence REAL NOT NULL DEFAULT 0.5,
  uncertainty_ar TEXT NOT NULL DEFAULT '',
  compressed_summary_ar TEXT NOT NULL DEFAULT '',
  vector_json TEXT NOT NULL DEFAULT '{}',
  expires_at TEXT,
  invalidation_reason TEXT NOT NULL DEFAULT '',
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_exp_ch ON omega_synapse_experiences(channel_scope, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS omega_synapse_playbooks (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  rollback_parent_id TEXT,
  bullets_json TEXT NOT NULL,                       -- ACE-inspired compact delta bullets (knowledge, decisions, successful/failed strategies, skills, founder prefs, evidence)
  char_count INTEGER NOT NULL DEFAULT 0,
  immutable_governance_touched INTEGER NOT NULL DEFAULT 0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(channel_id, employee_id, version)
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_pb_emp ON omega_synapse_playbooks(channel_id, employee_id, version DESC);

CREATE TABLE IF NOT EXISTS omega_synapse_transfers (
  id TEXT PRIMARY KEY,
  experience_id TEXT NOT NULL,
  source_agent_id TEXT NOT NULL,
  target_agent_id TEXT NOT NULL,
  source_channel_id TEXT NOT NULL,
  target_channel_id TEXT NOT NULL,
  transfer_scope TEXT NOT NULL,                     -- CROSS_EMPLOYEE | CROSS_FORMAT | CROSS_CHANNEL_GENERAL_PRINCIPLE | UNSEEN_BUSINESS | UNSEEN_PRODUCTION_FAILURE
  transferred_principle_ar TEXT NOT NULL,
  evaluator_agent_id TEXT,
  baseline_score REAL,
  transferred_score REAL,
  transfer_delta REAL,
  status TEXT NOT NULL DEFAULT 'PENDING_INDEPENDENT_EVAL', -- PENDING_INDEPENDENT_EVAL | VALIDATED_TRANSFER | NEGATIVE_TRANSFER_REJECTED | BLOCKED_ISOLATION
  reason_ar TEXT NOT NULL DEFAULT '',
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_tr_tgt ON omega_synapse_transfers(target_channel_id, target_agent_id, status);

CREATE TABLE IF NOT EXISTS omega_synapse_counterfactuals (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  experience_id TEXT,
  observed_outcome_ar TEXT NOT NULL,
  wrong_assumption_ar TEXT NOT NULL,
  alternative_explanation_ar TEXT NOT NULL,
  decision_changing_evidence_ar TEXT NOT NULL,
  uncontrolled_variables_json TEXT NOT NULL DEFAULT '[]',
  alternative_strategy_hypothesis_ar TEXT NOT NULL,
  is_hypothetical INTEGER NOT NULL DEFAULT 1,
  causal_conclusion_fabricated INTEGER NOT NULL DEFAULT 0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_cf_ch ON omega_synapse_counterfactuals(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_synapse_active_queue (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  question_ar TEXT NOT NULL,
  priority_score REAL NOT NULL,
  scoring_breakdown_json TEXT NOT NULL,
  requires_llm_calls INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PRIORITIZED',       -- PRIORITIZED | DEFERRED_QUOTA | REJECTED_REPETITIVE | COMPLETED
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_aq_ch ON omega_synapse_active_queue(channel_id, status, priority_score DESC);

CREATE TABLE IF NOT EXISTS omega_synapse_reasoning_outcomes (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  task_class TEXT NOT NULL,
  method_used TEXT NOT NULL,                        -- DIRECT_RETRIEVAL | DETERMINISTIC_COMPUTATION | COMPACT_REASONING | BOUNDED_COLLABORATION | INDEPENDENT_VERIFICATION
  outcome_score REAL NOT NULL,
  resource_units REAL NOT NULL DEFAULT 1.0,
  efficiency_ratio REAL NOT NULL,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_syn_ro_cls ON omega_synapse_reasoning_outcomes(channel_id, task_class, method_used);
