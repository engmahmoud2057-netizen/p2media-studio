-- P2Media OMEGA — Phase 5 Bounded Recursive Intelligence Additive Migration (0014)
-- STRICT CONTRACT (OMEGA-INV-05, OMEGA-INV-06, OMEGA-INV-07):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - ZERO autonomous production code modification; ZERO foundation-model training; ZERO GPU training.
--   - All experimental outputs remain strictly in shadow mode until explicit Founder authorization.

CREATE TABLE IF NOT EXISTS omega_strategy_genomes (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  domain TEXT NOT NULL,                       -- research | creative_reasoning | writing | directing | memory_retrieval | task_decomposition | collaboration | model_routing | experiment_design | learning_efficiency
  version INTEGER NOT NULL,
  parent_strategy_id TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',       -- DRAFT | CHAMPION_FROZEN | CHALLENGER | PENDING_FOUNDER_AUTH | PROMOTED_AUTHORIZED | REJECTED | ROLLED_BACK | SUPERSEDED
  strategy_spec_json TEXT NOT NULL,
  weakness_diagnosis_ar TEXT NOT NULL DEFAULT '',
  optimization_round INTEGER NOT NULL DEFAULT 0,
  immutable_governance_touched INTEGER NOT NULL DEFAULT 0,
  is_foundation_model_training INTEGER NOT NULL DEFAULT 0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  founder_authorized_by TEXT,
  founder_authorized_at TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_sg_agent ON omega_strategy_genomes(channel_id, agent_id, domain, version DESC);
CREATE INDEX IF NOT EXISTS idx_omega_sg_status ON omega_strategy_genomes(channel_id, status, domain);

CREATE TABLE IF NOT EXISTS omega_curriculum_challenges (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  target_agent_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  split TEXT NOT NULL,                        -- DEV | VALIDATION | HELD_OUT
  agent_accessible INTEGER NOT NULL DEFAULT 1,-- STRICTLY 0 for HELD_OUT
  weakness_tag TEXT NOT NULL,
  challenge_json TEXT NOT NULL,
  held_out_eval_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_curr_split ON omega_curriculum_challenges(channel_id, domain, split, agent_accessible);

CREATE TABLE IF NOT EXISTS omega_champion_challenger_runs (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  champion_strategy_id TEXT NOT NULL,
  challenger_strategy_id TEXT NOT NULL,
  proposer_agent_id TEXT NOT NULL,
  evaluator_agent_id TEXT NOT NULL,
  equivalent_budget_json TEXT NOT NULL,
  dev_champion_score REAL,
  dev_challenger_score REAL,
  val_champion_score REAL,
  val_challenger_score REAL,
  held_out_champion_score REAL,
  held_out_challenger_score REAL,
  held_out_delta_pp REAL,
  provisional_target_pp REAL NOT NULL DEFAULT 10.0,
  safety_checks_json TEXT NOT NULL,
  verdict TEXT NOT NULL,                      -- PENDING_FOUNDER_AUTH | PROMOTED_AUTHORIZED | REJECTED_SAFETY_REGRESSION | REJECTED_BELOW_PROVISIONAL_TARGET | INSUFFICIENT_EVIDENCE
  reason_codes_json TEXT NOT NULL DEFAULT '[]',
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_cc_ch ON omega_champion_challenger_runs(channel_id, domain, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_proposed_skills (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  proposer_agent_id TEXT NOT NULL,
  category TEXT NOT NULL,                     -- creative_workflow | research_method | analytical_formula | declarative_production_tool | improved_algorithm | architectural_enhancement
  name TEXT NOT NULL,
  execution_mode TEXT NOT NULL DEFAULT 'NON_EXECUTABLE_SPEC_ONLY', -- NON_EXECUTABLE_SPEC_ONLY | ISOLATED_SANDBOX_SPEC
  sandbox_verified INTEGER NOT NULL DEFAULT 0,
  spec_json TEXT NOT NULL,
  isolation_audit_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PROPOSED_SHADOW', -- PROPOSED_SHADOW | APPROVED_SHADOW | REJECTED_ISOLATION | REJECTED_GOVERNANCE
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_skills_ch ON omega_proposed_skills(channel_id, category, status);

CREATE TABLE IF NOT EXISTS omega_ablation_reports (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  baseline_score REAL NOT NULL,
  full_omega_score REAL NOT NULL,
  components_json TEXT NOT NULL,
  disabled_recommendations_json TEXT NOT NULL DEFAULT '[]',
  total_cost_usd REAL NOT NULL DEFAULT 0.0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_ablation_ch ON omega_ablation_reports(channel_id, created_at DESC);
