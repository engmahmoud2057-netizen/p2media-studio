-- P2Media R003 Stage 1 — Strictly Additive Execution, Provider Attempt & Effect Intent Ledger
-- ===========================================================================================
-- Safety & Rollback Invariants (OMEGA-INV-05 & R003 Section 7):
--   1. Strictly additive: CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS ONLY.
--   2. Zero DROP, TRUNCATE, DELETE, or ALTER on existing creator_* or omega_* tables.
--   3. Zero foreign-key cascades touching existing creator_* or omega_* tables.
--   4. Rollback drops ONLY r003_* tables; 100% of pre-existing & newer V1 rows survive intact.

CREATE TABLE IF NOT EXISTS r003_operation_ledger (
  operation_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  capability TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  state TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  lease_owner TEXT,
  fence_epoch INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TEXT,
  max_attempts INTEGER NOT NULL DEFAULT 1,
  attempts_used INTEGER NOT NULL DEFAULT 0,
  deadline_at TEXT,
  cause_chain_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, business_id, operation_key)
);

CREATE INDEX IF NOT EXISTS idx_r003_op_scope_state
  ON r003_operation_ledger(tenant_id, business_id, state, updated_at);

CREATE INDEX IF NOT EXISTS idx_r003_op_lease_expiry
  ON r003_operation_ledger(state, lease_expires_at);

CREATE TABLE IF NOT EXISTS r003_provider_attempts (
  attempt_id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  attempt_index INTEGER NOT NULL,
  provider TEXT NOT NULL,
  model TEXT,
  route_class TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  http_status INTEGER,
  outcome_class TEXT NOT NULL,
  cost_usd REAL,
  cost_status TEXT NOT NULL DEFAULT 'COST_UNREPORTED',
  reservation_ref TEXT,
  error_code TEXT,
  cause_chain_json TEXT NOT NULL DEFAULT '[]',
  dispatched_at TEXT NOT NULL,
  settled_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_r003_att_op
  ON r003_provider_attempts(operation_id, attempt_index);

CREATE INDEX IF NOT EXISTS idx_r003_att_scope_time
  ON r003_provider_attempts(tenant_id, business_id, dispatched_at);

CREATE TABLE IF NOT EXISTS r003_effect_intents (
  intent_id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  effect_type TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL,
  fence_epoch INTEGER NOT NULL DEFAULT 0,
  external_receipt_id TEXT,
  receipt_verified INTEGER NOT NULL DEFAULT 0,
  receipt_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, business_id, effect_type, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_r003_effect_scope_status
  ON r003_effect_intents(tenant_id, business_id, status, updated_at);

CREATE TABLE IF NOT EXISTS r003_rollout_flags (
  flag_key TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  policy_version TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(flag_key, tenant_id, business_id)
);
