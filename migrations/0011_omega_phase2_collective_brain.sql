-- P2Media OMEGA — Phase 2 Collective Brain Additive-Only Migration (0011)
-- STRICT CONTRACT (OMEGA-INV-05):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables.
--   - All experimental discoveries and proposals remain strictly in SHADOW mode (`shadow_mode = 1`).

CREATE TABLE IF NOT EXISTS omega_knowledge (
  id TEXT PRIMARY KEY,
  scope_type TEXT NOT NULL,           -- EMPLOYEE | CHANNEL | COMPANY_WIDE
  scope_id TEXT NOT NULL,             -- agent_id | channel_id | 'company_authorized'
  channel_id TEXT NOT NULL DEFAULT '',
  knowledge_class TEXT NOT NULL,      -- FACT | OBSERVATION | HYPOTHESIS | PREDICTION | VALIDATED_LESSON | INVALIDATED
  topic_key TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  content_ar TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  provenance_json TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.5,
  limitations_ar TEXT NOT NULL DEFAULT '',
  contradicts_id TEXT,
  source_ref_id TEXT NOT NULL DEFAULT '',
  source_deleted_at TEXT,
  quarantined INTEGER NOT NULL DEFAULT 0,
  quarantine_reason TEXT NOT NULL DEFAULT '',
  embedding_version TEXT NOT NULL DEFAULT 'char_ngram_v1',
  vector_json TEXT NOT NULL DEFAULT '{}',
  observed_at TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_know_scope ON omega_knowledge(scope_type, scope_id, channel_id, knowledge_class);
CREATE INDEX IF NOT EXISTS idx_omega_know_hash ON omega_knowledge(scope_type, scope_id, content_hash);

CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  discovered_by_agent_id TEXT NOT NULL,
  discovery_type TEXT NOT NULL,       -- unanswered_audience_question | emerging_interest | underserved_topic | missing_knowledge | creative_opportunity | incorrect_company_assumption | production_inefficiency
  observation_ar TEXT NOT NULL,
  prediction_ar TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.5,
  limitations_ar TEXT NOT NULL DEFAULT '',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  untrusted_sources_sanitized INTEGER NOT NULL DEFAULT 1,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'SHADOW_DISCOVERY',
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_disc_ch ON omega_curiosity_discoveries(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_collab_events (
  event_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  correlation_id TEXT NOT NULL,
  sender_agent_id TEXT NOT NULL,
  recipient_agent_ids_json TEXT NOT NULL,
  channel_scope TEXT NOT NULL,
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  objective_ar TEXT NOT NULL,
  objective_hash TEXT NOT NULL,
  budget_calls_cap INTEGER NOT NULL DEFAULT 3,
  round_number INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_collab_ch ON omega_collab_events(channel_scope, status, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_collab_proposals (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  discovery_id TEXT,
  participants_json TEXT NOT NULL,
  rounds_executed INTEGER NOT NULL DEFAULT 1,
  independent_proposals_json TEXT NOT NULL DEFAULT '[]',
  discussion_critiques_json TEXT NOT NULL DEFAULT '[]',
  outcome TEXT NOT NULL,              -- SHADOW_PROPOSAL | NO_DECISION | DISAGREEMENT_RECORDED
  proposal_summary_ar TEXT NOT NULL,
  dissent_notes_ar TEXT NOT NULL DEFAULT '',
  evidence_ids_json TEXT NOT NULL DEFAULT '[]',
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  approved_for_live INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_prop_ch ON omega_collab_proposals(channel_id, outcome, created_at DESC);
