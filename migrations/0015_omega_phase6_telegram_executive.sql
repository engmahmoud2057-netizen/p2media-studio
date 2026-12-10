-- P2Media OMEGA — Phase 6 Telegram Executive Intelligence Additive Migration (0015)
-- STRICT CONTRACT (OMEGA-INV-01..11):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - Upgrades existing @P2mediabot behind fail-closed OMEGA_TELEGRAM_EXECUTIVE flag (default FALSE).

CREATE TABLE IF NOT EXISTS omega_telegram_updates (
  update_id INTEGER PRIMARY KEY,
  chat_id TEXT NOT NULL,
  message_ts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PROCESSED',      -- PROCESSED | DUPLICATE_IGNORED | OUT_OF_ORDER_IGNORED | UNAUTHORIZED_BLOCKED | INTERRUPTED_CHECKPOINTED
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_tg_upd_chat ON omega_telegram_updates(chat_id, update_id DESC);

CREATE TABLE IF NOT EXISTS omega_telegram_conversations (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  employee_id TEXT NOT NULL,
  sender_role TEXT NOT NULL,                     -- founder | employee | collective_council
  intent_type TEXT NOT NULL DEFAULT 'direct',    -- direct | collective | challenge | evidence_audit | creative_format | autonomous_discovery | tracked_action
  message_text TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  task_id TEXT,
  interrupted_resume_token TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_tg_conv_chat ON omega_telegram_conversations(chat_id, channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  category TEXT NOT NULL,                        -- independent_discovery | validated_learning | improved_strategy | important_disagreement | production_incident | business_opportunity | decision_requiring_approval
  priority TEXT NOT NULL DEFAULT 'MEDIUM',       -- CRITICAL | HIGH | MEDIUM | LOW
  dedupe_hash TEXT NOT NULL UNIQUE,
  title_ar TEXT NOT NULL,
  body_ar TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'QUEUED',         -- QUEUED | SENT | FAILED_RETRYABLE | RATE_LIMITED | SUPPRESSED_EMPTY
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  sent_at TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_tg_outbox_ch ON omega_telegram_proactive_outbox(channel_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_telegram_action_approvals (
  approval_token TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  action_type TEXT NOT NULL,                     -- youtube_publish | live_flag_enable | strategy_live_promote | external_outreach | billing_change
  requested_by_chat_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_AUTH',   -- PENDING_AUTH | AUTHORIZED | REJECTED_STALE | DENIED
  expires_at TEXT NOT NULL,
  authorized_at TEXT,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_tg_appr_task ON omega_telegram_action_approvals(task_id, status);
