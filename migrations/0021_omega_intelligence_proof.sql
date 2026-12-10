-- P2Media OMEGA — Mandatory Live Intelligence Proof & Evolution Monitoring (Migration 0021)
-- Strictly additive DDL extending Phase 9 Continuous Audit and Phase 11 Activation Workflow.
-- ZERO destructive DDL, ZERO edits to production creator_* tables, ZERO new permanent agents.

-- 1. 16-Field Intelligence Execution Trace (Feature flag alone NEVER proves usage!)
CREATE TABLE IF NOT EXISTS omega_execution_traces (
  execution_id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL,
  intelligence_architecture_version TEXT NOT NULL,
  activated_intelligence_modules_json TEXT NOT NULL DEFAULT '[]',
  actual_model_and_provider_json TEXT NOT NULL DEFAULT '{}',
  retrieved_knowledge_ids_json TEXT NOT NULL DEFAULT '[]',
  applied_skill_ids_json TEXT NOT NULL DEFAULT '[]',
  evidence_references_json TEXT NOT NULL DEFAULT '[]',
  original_decision_json TEXT NOT NULL DEFAULT '{}',
  final_decision_json TEXT NOT NULL DEFAULT '{}',
  intelligence_changed_decision INTEGER NOT NULL DEFAULT 0,
  decision_actually_executed INTEGER NOT NULL DEFAULT 0,
  resource_consumption_json TEXT NOT NULL DEFAULT '{}',
  observed_outcome TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',
  active_production_mode TEXT NOT NULL DEFAULT 'LEGACY',
  fallback_reason TEXT,
  provenance_class TEXT NOT NULL DEFAULT 'NOT_EXECUTED', -- LIVE_OMEGA | PARTIAL_OMEGA | LEGACY_FALLBACK | SHADOW | NOT_EXECUTED
  channel_id TEXT NOT NULL,
  meeting_id TEXT,
  episode_id TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_exec_traces_channel_mode
  ON omega_execution_traces (channel_id, provenance_class, created_at);

CREATE INDEX IF NOT EXISTS idx_omega_exec_traces_episode
  ON omega_execution_traces (episode_id, created_at);

-- 2. Production-to-Intelligence 10-Stage Video Lineage
-- Connects: Council -> Opportunity -> Idea -> Script -> Direction -> Production -> QA -> Publishing -> Analytics -> Learning
CREATE TABLE IF NOT EXISTS omega_video_intelligence_lineage (
  episode_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  council_meeting_id TEXT,
  stages_json TEXT NOT NULL DEFAULT '{}', -- keyed by the 10 canonical stages with module contributions & trace IDs
  youtube_video_id TEXT,
  youtube_url TEXT,
  omega_power_label TEXT NOT NULL DEFAULT 'NOT_OMEGA_POWERED_MODULES_BYPASSED', -- OMEGA_POWERED_VERIFIED | PARTIAL_OMEGA_VERIFIED | NOT_OMEGA_POWERED_MODULES_BYPASSED | LEGACY_BASELINE
  modules_participated_json TEXT NOT NULL DEFAULT '[]',
  decisions_changed_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_video_lineage_channel
  ON omega_video_intelligence_lineage (channel_id, omega_power_label, updated_at);

-- 3. 6-Link Causal Daily Learning Proof Chains
-- Previous experience -> Supporting evidence -> Validated knowledge -> Later retrieval -> New application -> Independently measured result
CREATE TABLE IF NOT EXISTS omega_learning_proof_chains (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  previous_experience_id TEXT NOT NULL,
  supporting_evidence_id TEXT NOT NULL,
  validated_knowledge_id TEXT NOT NULL,
  later_retrieval_trace_id TEXT,
  new_application_task_id TEXT,
  independent_eval_result_json TEXT,
  learning_status TEXT NOT NULL DEFAULT 'PROPOSED', -- PROPOSED | VALIDATED | APPLIED | SUCCESSFUL | REJECTED | PENDING
  counted_as_intelligence_improvement INTEGER NOT NULL DEFAULT 0, -- STRICTLY 1 ONLY when learning_status='SUCCESSFUL' with independent measurement!
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_learning_proof_channel
  ON omega_learning_proof_chains (channel_id, learning_status, created_at);

-- 4. Multi-Horizon Continuous Intelligence Evolution Rollups (Daily / Weekly / Monthly / Yearly)
CREATE TABLE IF NOT EXISTS omega_evolution_rollups (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  period_type TEXT NOT NULL, -- daily | weekly | monthly | yearly
  period_key TEXT NOT NULL,  -- e.g. 2026-12-10 | 2026-W50 | 2026-12 | 2026
  metrics_json TEXT NOT NULL, -- all 12 metrics (nullable when INSUFFICIENT_EVIDENCE — NEVER invented!)
  benchmark_coverage_pct REAL,
  uncertainty_margin_pts REAL,
  validated_capability_score REAL,
  live_execution_coverage_pct REAL,
  evolution_verdict TEXT NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE', -- IMPROVING | STABLE | STAGNATING | REGRESSING | INSUFFICIENT_EVIDENCE
  audit_run_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(channel_id, period_type, period_key)
);

CREATE INDEX IF NOT EXISTS idx_omega_evolution_rollups_lookup
  ON omega_evolution_rollups (channel_id, period_type, period_key);
