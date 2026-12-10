-- P2Media OMEGA — Audited Founder-Approved Early-Rollout Governance Policy (Migration 0023)
-- Strictly additive DDL (ZERO ALTER/DROP/DELETE).
-- Records explicit founder-authorized early LIVE_ADAPTIVE rollout while NEVER falsifying elapsed 24h observation time.

CREATE TABLE IF NOT EXISTS omega_early_rollout_policies (
  id TEXT PRIMARY KEY,
  policy_ref TEXT NOT NULL UNIQUE,
  founder_approval_ref TEXT NOT NULL,
  canary_channel_id TEXT NOT NULL,
  canary_episode_id TEXT,
  canary_validation_evidence_id TEXT NOT NULL,
  real_elapsed_hours_at_activation REAL NOT NULL,
  mandatory_post_activation_hours INTEGER NOT NULL DEFAULT 24,
  post_activation_deadline_iso TEXT NOT NULL,
  reason_ar TEXT NOT NULL,
  p0_blockers_verified_cleared INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE_OBSERVING_24H', -- ACTIVE_OBSERVING_24H | COMPLETED_24H | REVOKED
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_early_rollout_status
  ON omega_early_rollout_policies (status, created_at);
