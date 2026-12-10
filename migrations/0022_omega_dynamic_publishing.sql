-- P2Media OMEGA — Autonomous Dynamic Publishing Authority (Migration 0022)
-- Strictly additive DDL. Reuses existing OMEGA Phases 1-11 & Activation registries.
-- Strictly GATED behind LIVE_ADAPTIVE mode (after LIVE_CANARY validation + 24h observation + explicit Founder approval).
-- ZERO edits to creator_* production tables, ZERO expansion of current LIVE_CANARY scope.

-- 1. Channel-Specific Dynamic Publishing Policy & Frequency Bounds
CREATE TABLE IF NOT EXISTS omega_channel_publish_policies (
  channel_id TEXT PRIMARY KEY,
  daily_publish_limit INTEGER NOT NULL DEFAULT 2,
  min_daily_frequency INTEGER NOT NULL DEFAULT 1,
  max_daily_frequency INTEGER NOT NULL DEFAULT 4,
  current_dynamic_frequency INTEGER NOT NULL DEFAULT 2,
  allow_event_driven_production INTEGER NOT NULL DEFAULT 1,
  allow_autonomous_reschedule INTEGER NOT NULL DEFAULT 1,
  allow_autonomous_publish_without_per_video_approval INTEGER NOT NULL DEFAULT 1,
  require_ypp_min_score INTEGER NOT NULL DEFAULT 80,
  require_copyright_clearance INTEGER NOT NULL DEFAULT 1,
  require_channel_identity_match INTEGER NOT NULL DEFAULT 1,
  additional_spend_usd_max REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 2. Autonomous Dynamic Publishing Decision Ledger (Every decision recorded & explained!)
CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  episode_id TEXT,
  decision_kind TEXT NOT NULL, -- EVENT_DRIVEN_PRODUCTION | OPTIMAL_TIME_SELECTION | FREQUENCY_ADJUSTMENT | RESCHEDULE_UNPUBLISHED | AUTONOMOUS_PUBLISH_EXECUTION
  operating_mode TEXT NOT NULL,
  initiated_by_agent_id TEXT NOT NULL,
  participating_agents_json TEXT NOT NULL DEFAULT '[]',
  outside_scheduled_meeting INTEGER NOT NULL DEFAULT 0,
  idempotency_key TEXT UNIQUE,
  trigger_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  analytics_basis_json TEXT NOT NULL DEFAULT '{}',
  previous_value_json TEXT NOT NULL DEFAULT '{}',
  new_value_json TEXT NOT NULL DEFAULT '{}',
  guard_checks_json TEXT NOT NULL DEFAULT '{}',
  verdict TEXT NOT NULL, -- APPROVED_EXECUTED | BLOCKED_POLICY | BLOCKED_MODE_GATE | BLOCKED_SAFETY | DEFERRED_INSUFFICIENT_DATA
  block_code TEXT,
  explanation_ar TEXT NOT NULL,
  execution_trace_id TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_dyn_pub_channel_kind
  ON omega_dynamic_publish_decisions (channel_id, decision_kind, created_at);
