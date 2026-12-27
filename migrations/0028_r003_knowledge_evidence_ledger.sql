-- P2Media R003 Stage 5 — Strictly Additive Versioned Memory & Verified Learning Evidence Tables
-- ==============================================================================================
-- Strictly additive (OMEGA-INV-05): CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS ONLY.
-- Isolated r003_* namespace; zero FK cascades touching creator_* or omega_* tables.

CREATE TABLE IF NOT EXISTS r003_memory_versions (
  memory_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  author_agent_id TEXT NOT NULL,
  memory_type TEXT NOT NULL,
  title_full TEXT NOT NULL,
  title_hash TEXT NOT NULL,
  original_content TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  importance INTEGER NOT NULL DEFAULT 7,
  source_ref TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY(memory_id, version),
  UNIQUE(tenant_id, business_id, title_hash, version)
);

CREATE INDEX IF NOT EXISTS idx_r003_mem_scope
  ON r003_memory_versions(tenant_id, business_id, created_at);

CREATE TABLE IF NOT EXISTS r003_memory_application_events (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  memory_id TEXT NOT NULL,
  memory_version INTEGER NOT NULL,
  decision_id TEXT NOT NULL,
  artifact_id TEXT,
  artifact_accepted INTEGER NOT NULL DEFAULT 0,
  event_type TEXT NOT NULL,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  UNIQUE(tenant_id, business_id, decision_id, memory_id, memory_version, event_type)
);

CREATE INDEX IF NOT EXISTS idx_r003_mem_evt_scope
  ON r003_memory_application_events(tenant_id, business_id, memory_id, event_type);
