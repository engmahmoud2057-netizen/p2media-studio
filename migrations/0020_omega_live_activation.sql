-- P2Media OMEGA — Controlled Live Intelligence Activation (Migration 0020)
-- Strictly additive DDL. Reuses all existing Phases 1-11 omega_* tables and production creator_* tables.
-- Default operating_mode is strictly 'LEGACY' until explicit Founder authorization.

-- 1. Explicit Operating Mode & Rollout Gate State (Singleton row id='global')
CREATE TABLE IF NOT EXISTS omega_activation_state (
  id TEXT PRIMARY KEY DEFAULT 'global',
  operating_mode TEXT NOT NULL DEFAULT 'LEGACY', -- LEGACY | SHADOW | LIVE_CANARY | LIVE_ADAPTIVE
  canary_channel_id TEXT,
  canary_episode_id TEXT,
  canary_meeting_replay_id TEXT,
  canary_started_at TEXT,
  canary_validated INTEGER NOT NULL DEFAULT 0,
  canary_validated_at TEXT,
  observation_window_hours INTEGER NOT NULL DEFAULT 24,
  founder_approval_ref TEXT,
  founder_approved_at TEXT,
  p0_blockers_cleared INTEGER NOT NULL DEFAULT 0,
  auto_protection_active INTEGER NOT NULL DEFAULT 0,
  last_fallback_reason TEXT,
  last_fallback_at TEXT,
  deployed_commit_sha TEXT,
  updated_at TEXT NOT NULL
);

-- 2. Real Live Execution Records (Tracks actual OMEGA+SYNAPSE+FRACTAL control over meetings, episodes, publishing, analytics)
CREATE TABLE IF NOT EXISTS omega_live_execution_records (
  id TEXT PRIMARY KEY,
  operating_mode TEXT NOT NULL,
  stage TEXT NOT NULL, -- pre_meeting | post_meeting | pre_generate | post_qa | pre_publish | post_publish_receipt | post_analytics_learning | telegram_executive
  channel_id TEXT NOT NULL,
  meeting_id TEXT,
  replay_of_meeting_id TEXT,
  episode_id TEXT,
  youtube_video_id TEXT,
  youtube_url TEXT,
  model_used TEXT,
  employees_invoked_json TEXT NOT NULL DEFAULT '[]',
  memories_used_count INTEGER NOT NULL DEFAULT 0,
  synapse_playbooks_used INTEGER NOT NULL DEFAULT 0,
  fractal_skills_used INTEGER NOT NULL DEFAULT 0,
  distilled_rules_used INTEGER NOT NULL DEFAULT 0,
  outcome_status TEXT NOT NULL DEFAULT 'EXECUTED', -- EXECUTED | SHADOW_OBSERVED | PENDING_OUTCOME | BLOCKED_SAFE | FALLBACK_LEGACY
  evidence_id TEXT,
  correlation_id TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_live_exec_channel_stage
  ON omega_live_execution_records (channel_id, stage, created_at);

-- 3. Automatic Protection Incidents (Non-destructive circuit breaker audit & evidence preservation)
CREATE TABLE IF NOT EXISTS omega_protection_incidents (
  id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL, -- SECURITY_VIOLATION | PRODUCTION_REGRESSION | PUBLISHING_FAILURE | RESOURCE_OVERRUN | DATA_INTEGRITY_ERROR
  severity TEXT NOT NULL, -- HIGH | CRITICAL
  previous_mode TEXT NOT NULL,
  fallback_mode TEXT NOT NULL DEFAULT 'LEGACY',
  channel_id TEXT,
  episode_id TEXT,
  reconciled_pending_external_count INTEGER NOT NULL DEFAULT 0,
  destructive_rollback_performed INTEGER NOT NULL DEFAULT 0,
  founder_notified INTEGER NOT NULL DEFAULT 0,
  evidence_id TEXT,
  detail_json TEXT NOT NULL DEFAULT '{}',
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_omega_protection_incidents_created
  ON omega_protection_incidents (created_at, trigger_type);
