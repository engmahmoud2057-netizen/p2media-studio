-- P2Media OMEGA — Phase 1 Additive-Only Foundation Migration (0010)
-- STRICT CONTRACT (OMEGA-INV-05):
--   - 100% additive: CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS ONLY.
--   - Isolated exclusively in the `omega_*` namespace.
--   - ZERO modifications, drops, or foreign-key cascades on any existing `creator_*` or `studio_*` table.
--   - Rollback is a pure DROP TABLE IF EXISTS of `omega_*` tables — preserves 100% of pre-existing and newer production data.

CREATE TABLE IF NOT EXISTS omega_control_state (
  id TEXT PRIMARY KEY,
  omega_enabled INTEGER NOT NULL DEFAULT 0,
  kill_switch_active INTEGER NOT NULL DEFAULT 0,
  kill_epoch INTEGER NOT NULL DEFAULT 0,
  kill_reason TEXT NOT NULL DEFAULT '',
  killed_by TEXT NOT NULL DEFAULT '',
  killed_at TEXT,
  global_llm_daily_cap INTEGER NOT NULL DEFAULT 10,
  per_channel_llm_daily_cap INTEGER NOT NULL DEFAULT 5,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS omega_evidence_ledger (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  metric_name TEXT NOT NULL,
  metric_value REAL,
  sample_size INTEGER NOT NULL DEFAULT 0,
  provenance_json TEXT NOT NULL,
  evidence_hash TEXT NOT NULL,
  measured_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_evidence_ch ON omega_evidence_ledger(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_strategy_registry (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  strategy_key TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  config_json TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  rollback_parent_version INTEGER,
  proposed_by_agent_id TEXT NOT NULL,
  approved_by_founder INTEGER NOT NULL DEFAULT 0,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(channel_id, strategy_key, version)
);

CREATE TABLE IF NOT EXISTS omega_experiments (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  strategy_id TEXT,
  hypothesis_ar TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  budget_cap_calls INTEGER NOT NULL DEFAULT 5,
  calls_consumed INTEGER NOT NULL DEFAULT 0,
  checkpoint_json TEXT NOT NULL DEFAULT '{}',
  correlation_id TEXT NOT NULL,
  kill_epoch INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_exp_status ON omega_experiments(channel_id, status);

CREATE TABLE IF NOT EXISTS omega_idempotency_keys (
  idempotency_key TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  channel_id TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
  response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS omega_events (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  correlation_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  producer TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_events_ch ON omega_events(channel_id, event_type, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_tasks (
  id TEXT PRIMARY KEY,
  experiment_id TEXT,
  channel_id TEXT NOT NULL,
  task_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  depth INTEGER NOT NULL DEFAULT 0,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 2,
  correlation_id TEXT NOT NULL,
  lease_id TEXT,
  checkpoint_json TEXT NOT NULL DEFAULT '{}',
  error_msg TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_tasks_status ON omega_tasks(channel_id, status);

CREATE TABLE IF NOT EXISTS omega_execution_leases (
  id TEXT PRIMARY KEY,
  task_id TEXT,
  experiment_id TEXT,
  channel_id TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  kill_epoch INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  correlation_id TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_omega_leases_active ON omega_execution_leases(status, kill_epoch);

CREATE TABLE IF NOT EXISTS omega_resource_reservations (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  day_key TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  call_category TEXT NOT NULL,
  units_reserved INTEGER NOT NULL,
  units_actual INTEGER,
  gpu_seconds_reserved REAL NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'RESERVED',
  correlation_id TEXT NOT NULL,
  lease_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_res_day ON omega_resource_reservations(day_key, channel_id, status);

CREATE TABLE IF NOT EXISTS omega_external_reconciliation (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  channel_id TEXT NOT NULL,
  lease_id TEXT,
  experiment_id TEXT,
  external_target TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',
  external_ref_id TEXT,
  reconciliation_note TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_recon_status ON omega_external_reconciliation(status, channel_id);

CREATE TABLE IF NOT EXISTS omega_audit_log (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  channel_id TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL,
  outcome TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_audit_time ON omega_audit_log(created_at DESC);
