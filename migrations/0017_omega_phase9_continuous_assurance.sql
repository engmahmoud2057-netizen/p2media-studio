-- P2Media OMEGA — Phase 9 Continuous Intelligence Assurance & Daily Independent Audit Additive Migration (0017)
-- STRICT CONTRACT (OMEGA-INV-01..11):
--   - 100% additive CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS in `omega_*` namespace ONLY.
--   - ZERO changes to existing `creator_*` or `studio_*` tables; ZERO additional permanent employees.
--   - Feature-flagged behind fail-closed OMEGA_CONTINUOUS_AUDIT (default FALSE).

CREATE TABLE IF NOT EXISTS omega_audit_runs (
  id TEXT PRIMARY KEY,
  audit_mode TEXT NOT NULL DEFAULT 'DAILY_LIGHTWEIGHT', -- DAILY_LIGHTWEIGHT | WEEKLY_DEEP | FOUNDER_ON_DEMAND
  channel_id TEXT NOT NULL,
  benchmark_version TEXT NOT NULL,
  overall_status TEXT NOT NULL,                         -- PASS | FAIL | PENDING_OUTCOME | INSUFFICIENT_EVIDENCE | NOT_EXECUTED
  score_awarded REAL,                                   -- Nullable when incomplete; NEVER coerced to 0 for missing delayed evidence
  score_possible REAL NOT NULL DEFAULT 0,
  evaluation_coverage_pct REAL NOT NULL DEFAULT 0,
  sample_size INTEGER NOT NULL DEFAULT 0,
  uncertainty_json TEXT NOT NULL DEFAULT '{}',
  rubric_breakdown_json TEXT NOT NULL,
  critical_override_triggered INTEGER NOT NULL DEFAULT 0,
  critical_override_reasons_json TEXT NOT NULL DEFAULT '[]',
  checks_json TEXT NOT NULL,
  resource_usage_json TEXT NOT NULL DEFAULT '{}',
  report_delivery_status TEXT NOT NULL DEFAULT 'NOT_SENT', -- NOT_SENT | SENT_VERIFIED | DELIVERY_FAILED
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_audit_ch ON omega_audit_runs(channel_id, created_at DESC);

CREATE TABLE IF NOT EXISTS omega_assurance_benchmarks (
  id TEXT PRIMARY KEY,
  benchmark_version TEXT NOT NULL,
  pool TEXT NOT NULL,                                   -- ROTATING_UNSEEN | LONGITUDINAL_STABLE
  domain TEXT NOT NULL,
  agent_modifiable INTEGER NOT NULL DEFAULT 0,          -- STRICTLY 0
  case_hash TEXT NOT NULL UNIQUE,
  case_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_bench_pool ON omega_assurance_benchmarks(benchmark_version, pool, domain);

CREATE TABLE IF NOT EXISTS omega_traceability_snapshots (
  id TEXT PRIMARY KEY,
  audit_run_id TEXT NOT NULL,
  capability_key TEXT NOT NULL,
  status TEXT NOT NULL,                                 -- VERIFIED_ACTIVE | UNUSED_INTELLIGENCE_MODULE | DISCONNECTED_MODULE | PLACEHOLDER_DETECTED | UNVERIFIED_CLAIM
  matrix_json TEXT NOT NULL,
  findings_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_trace_run ON omega_traceability_snapshots(audit_run_id, status);

CREATE TABLE IF NOT EXISTS omega_regression_alerts (
  id TEXT PRIMARY KEY,
  audit_run_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  regression_type TEXT NOT NULL,                        -- REDUCED_USEFULNESS | MEMORY_DEGRADATION | STRATEGY_DRIFT | INCREASED_HALLUCINATION | REPEATED_FAILED_DECISION | EXCESSIVE_RESOURCES | PRODUCTION_REGRESSION | CROSS_CHANNEL_LEAK
  severity TEXT NOT NULL,                               -- CRITICAL | HIGH | MEDIUM
  target_strategy_id TEXT,
  quarantined INTEGER NOT NULL DEFAULT 0,
  champion_preserved_id TEXT,
  evidence_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_omega_reg_ch ON omega_regression_alerts(channel_id, severity, created_at DESC);
