/**
 * P2Media OMEGA — Phase 1 Shared Foundation Infrastructure
 *
 * Enforces OMEGA_CONTRACT.md programmatically (NOT prose alone):
 * - All OMEGA feature flags default strictly to FALSE (fail-closed; disabled OMEGA = baseline).
 * - Preserves all 15 existing employees (AGT-01..AGT-15) and all existing channels/engines/voices.
 * - Additional spend ceiling: strictly $0.00; zero GPU for intelligence research; zero billing activation.
 * - Hard experimental LLM ceiling: max 5 calls/active channel/day + separate global shared ceiling,
 *   counting ALL retries, evaluator calls, tool-mediated calls, and optimizer calls.
 * - Atomic concurrency-safe reservations, idempotency keys, deduplicated structured event bus,
 *   evidence ledger, versioned strategy registry, experiment registry, bounded task state machines,
 *   execution leases with fencing epochs, external request reconciliation, and immutable audit logs.
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import { utcDayKey } from './_budget-controller.js';
import { PROTECTED_CHANNELS } from './_feature-flags.js';

export const OMEGA_CONTRACT_POLICY = Object.freeze({
  version: '1.0.0-phase1',
  expected_employee_count: 15,
  additional_spend_usd_max: 0,
  billing_activation_allowed: false,
  autonomous_code_modification_allowed: false,
  research_gpu_seconds_max: 0,
  max_llm_calls_per_active_channel_day: 5,
  max_global_llm_calls_day: 10,
  max_task_depth: 3,
  max_task_retries: 2,
  production_priority_reserve_calls: 15,
  live_activation_requires_founder_auth: true,
});

export const OMEGA_SHARED_SANDBASE_CATEGORY = 'operations:primary_llm:provider:shared-sandbase:deepseek-v4.1-flash-free';

export const OMEGA_DEFAULT_FEATURE_FLAGS = Object.freeze({
  OMEGA_ENABLED: false,
  OMEGA_EVIDENCE_LEDGER: false,
  OMEGA_STRATEGY_REGISTRY: false,
  OMEGA_EXPERIMENT_REGISTRY: false,
  OMEGA_EVENT_BUS: false,
  OMEGA_RESEARCH_OPTIMIZER: false,
  OMEGA_UPLOAD_RECONCILER: false,
  OMEGA_TELEGRAM_EXECUTIVE: false,
  OMEGA_CONTINUOUS_AUDIT: false,
  OMEGA_SYNAPSE: false,
  OMEGA_FRACTAL: false,
});

export const OMEGA_ALLOWED_CALL_CATEGORIES = Object.freeze([
  'primary_llm',
  'retry',
  'evaluator',
  'tool_mediated',
  'optimizer',
]);
const ALLOWED_CALL_CATEGORY_SET = new Set(OMEGA_ALLOWED_CALL_CATEGORIES);

export const OMEGA_TASK_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['LEASED', 'CANCELLED_KILL_SWITCH']),
  LEASED: Object.freeze(['RUNNING', 'CHECKPOINTED', 'FAILED', 'CANCELLED_KILL_SWITCH']),
  RUNNING: Object.freeze(['CHECKPOINTED', 'COMPLETED', 'FAILED', 'CANCELLED_KILL_SWITCH']),
  CHECKPOINTED: Object.freeze(['LEASED', 'CANCELLED_KILL_SWITCH']),
  FAILED: Object.freeze(['PENDING', 'CANCELLED_KILL_SWITCH']),
  COMPLETED: Object.freeze([]),
  CANCELLED_KILL_SWITCH: Object.freeze([]),
});

export const OMEGA_EXPERIMENT_TRANSITIONS = Object.freeze({
  DRAFT: Object.freeze(['RUNNING', 'CANCELLED_KILL_SWITCH']),
  RUNNING: Object.freeze(['CHECKPOINTED', 'COMPLETED', 'FAILED', 'CANCELLED_KILL_SWITCH']),
  CHECKPOINTED: Object.freeze(['RUNNING', 'CANCELLED_KILL_SWITCH']),
  COMPLETED: Object.freeze([]),
  FAILED: Object.freeze([]),
  CANCELLED_KILL_SWITCH: Object.freeze([]),
});

// Per-DB in-process async mutex to guarantee atomic serialization across concurrent Promise.all callers
// in single-isolate Workers and Node tests, combined with SQL conditional guards for cross-isolate D1 safety.
const DB_MUTEX_MAP = new WeakMap();

async function withDbLock(db, fn) {
  const key = db || DB_MUTEX_MAP;
  const prev = DB_MUTEX_MAP.get(key) || Promise.resolve();
  let release;
  const next = new Promise((res) => { release = res; });
  DB_MUTEX_MAP.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function parseStrictBool(val) {
  if (val === true) return true;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === '1';
}

export function createCorrelationId(prefix = 'OMG-CORR') {
  return uid(prefix);
}

/**
 * Resolves OMEGA feature flags strictly fail-closed:
 * - Every flag defaults to FALSE unless explicitly enabled via `env.P2MEDIA_FF_<FLAG>`.
 * - If master `OMEGA_ENABLED` is FALSE (or `killSwitchActive === true`), ALL OMEGA flags resolve to FALSE!
 */
export function resolveOmegaFeatureFlags(env = {}, { killSwitchActive = false } = {}) {
  const masterOn = !killSwitchActive && env && Object.prototype.hasOwnProperty.call(env, 'P2MEDIA_FF_OMEGA_ENABLED')
    ? parseStrictBool(env.P2MEDIA_FF_OMEGA_ENABLED)
    : false;
  const resolved = { OMEGA_ENABLED: masterOn };
  for (const [name, defVal] of Object.entries(OMEGA_DEFAULT_FEATURE_FLAGS)) {
    if (name === 'OMEGA_ENABLED') continue;
    const envKey = `P2MEDIA_FF_${name}`;
    const rawOn = env && Object.prototype.hasOwnProperty.call(env, envKey)
      ? parseStrictBool(env[envKey])
      : Boolean(defVal);
    resolved[name] = masterOn && rawOn;
  }
  return Object.freeze(resolved);
}

export function isOmegaFeatureEnabled(env = {}, flagName = '', opts = {}) {
  const key = String(flagName || '').trim();
  if (!Object.prototype.hasOwnProperty.call(OMEGA_DEFAULT_FEATURE_FLAGS, key)) return false;
  return resolveOmegaFeatureFlags(env, opts)[key] === true;
}

/**
 * Runtime Preview Isolation Guard:
 * Prevents non-main Pages preview branches from touching production writes or shared Workers AI
 * unless explicitly running with isolated bindings (`P2MEDIA_PREVIEW_ISOLATED === 'true'`).
 */
export function inspectPreviewIsolation(env = {}) {
  const branch = String(env?.CF_PAGES_BRANCH || '').trim();
  const runtimeEnv = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase();
  const isPreview = Boolean(branch && branch !== 'main') || runtimeEnv === 'preview';
  const isolated = String(env?.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() === 'true';
  const aiAllowed = !isPreview || String(env?.P2MEDIA_ALLOW_PREVIEW_AI || '').trim().toLowerCase() === 'true';
  return {
    is_preview: isPreview,
    branch: branch || (isPreview ? 'preview' : 'production'),
    isolated: !isPreview || isolated,
    unsafe_shared_preview: isPreview && !isolated,
    workers_ai_allowed: aiAllowed,
  };
}

/**
 * Programmatic enforcement of OMEGA_CONTRACT.md invariants (OMEGA-INV-01..11).
 * Throws immediately if any permanent contract invariant is violated.
 */
export function assertOmegaContractInvariants({
  agents = CREATOR_AGENTS_10,
  env = {},
  requestedSpendUsd = 0,
  requestBillingActivation = false,
  requestAutonomousCodeEdit = false,
  requestResearchGpuSec = 0,
} = {}) {
  if (!Array.isArray(agents) || agents.length !== OMEGA_CONTRACT_POLICY.expected_employee_count) {
    throw new Error(`OMEGA_CONTRACT_VIOLATION (OMEGA-INV-01): expected exactly 15 employees, found ${agents?.length}`);
  }
  const ids = new Set(agents.map((a) => a?.id));
  for (let i = 1; i <= 15; i += 1) {
    const id = `AGT-${String(i).padStart(2, '0')}`;
    if (!ids.has(id)) {
      throw new Error(`OMEGA_CONTRACT_VIOLATION (OMEGA-INV-01): missing canonical employee identity ${id}`);
    }
  }
  if (Number(requestedSpendUsd) > OMEGA_CONTRACT_POLICY.additional_spend_usd_max) {
    throw new Error(`OMEGA_CONTRACT_VIOLATION (OMEGA-INV-03): additional spend $${requestedSpendUsd} exceeds $0.00 lock`);
  }
  if (requestBillingActivation) {
    throw new Error('OMEGA_CONTRACT_VIOLATION (OMEGA-INV-03): paid billing activation is strictly forbidden');
  }
  if (requestAutonomousCodeEdit) {
    throw new Error('OMEGA_CONTRACT_VIOLATION (OMEGA-INV-07): autonomous production code modification is strictly forbidden');
  }
  if (Number(requestResearchGpuSec) > OMEGA_CONTRACT_POLICY.research_gpu_seconds_max) {
    throw new Error(`OMEGA_GPU_FORBIDDEN_FOR_RESEARCH: GPU (${requestResearchGpuSec}s) is strictly forbidden for intelligence research`);
  }
  const defaultFlags = resolveOmegaFeatureFlags({});
  if (Object.values(defaultFlags).some((v) => v !== false)) {
    throw new Error('OMEGA_CONTRACT_VIOLATION (OMEGA-INV-10): experimental OMEGA flags must default strictly to false');
  }
  return {
    ok: true,
    contract_version: OMEGA_CONTRACT_POLICY.version,
    employees_verified: agents.length,
    protected_channels: [...PROTECTED_CHANNELS],
    flags_resolved: resolveOmegaFeatureFlags(env),
  };
}

/**
 * Additive-only D1 schema bootstrap for OMEGA Phase 1 tables (`omega_*` namespace ONLY).
 * Zero mutations to any existing `creator_*` or `studio_*` table.
 */
export async function ensureOmegaTables(db) {
  if (!db) throw new Error('OMEGA_DB_REQUIRED');
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_control_state (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_evidence_ledger (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_strategy_registry (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_experiments (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_idempotency_keys (
      idempotency_key TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT '',
      correlation_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
      response_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_events (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      correlation_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      producer TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_tasks (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_execution_leases (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_resource_reservations (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_external_reconciliation (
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
    )`,
    `CREATE TABLE IF NOT EXISTS omega_audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT '',
      correlation_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run();
  }
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT OR IGNORE INTO omega_control_state
     (id, omega_enabled, kill_switch_active, kill_epoch, kill_reason, killed_by, killed_at, global_llm_daily_cap, per_channel_llm_daily_cap, updated_at)
     VALUES ('global', 0, 0, 0, '', '', NULL, ?, ?, ?)`
  ).bind(
    OMEGA_CONTRACT_POLICY.max_global_llm_calls_day,
    OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day,
    now,
  ).run();
}

export async function getOmegaControlState(db) {
  await ensureOmegaTables(db);
  const row = await db.prepare("SELECT * FROM omega_control_state WHERE id = 'global'").first();
  return {
    omega_enabled: Number(row?.omega_enabled || 0) === 1,
    kill_switch_active: Number(row?.kill_switch_active || 0) === 1,
    kill_epoch: Number(row?.kill_epoch || 0),
    kill_reason: String(row?.kill_reason || ''),
    killed_by: String(row?.killed_by || ''),
    killed_at: row?.killed_at || null,
    global_llm_daily_cap: Math.min(
      OMEGA_CONTRACT_POLICY.max_global_llm_calls_day,
      Math.max(1, Number(row?.global_llm_daily_cap ?? OMEGA_CONTRACT_POLICY.max_global_llm_calls_day)),
    ),
    per_channel_llm_daily_cap: Math.min(
      OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day,
      Math.max(1, Number(row?.per_channel_llm_daily_cap ?? OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day)),
    ),
    updated_at: row?.updated_at || null,
  };
}

export async function writeOmegaAuditLog(db, { actor = 'system', action, channelId = '', correlationId = '', outcome = 'OK', detail = {} } = {}) {
  await ensureOmegaTables(db);
  const id = uid('OMG-AUD');
  const now = cairoNow().iso;
  const corr = correlationId || createCorrelationId();
  await db.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, String(actor), String(action), String(channelId), corr, String(outcome), JSON.stringify(detail || {}), now).run();
  return { id, actor, action, channel_id: channelId, correlation_id: corr, outcome, created_at: now };
}

/**
 * Atomic Idempotency Key claimer (exactly-once execution barrier).
 */
export async function claimIdempotencyKey(db, { idempotencyKey, scope = 'generic', channelId = '', correlationId = '' } = {}) {
  const key = String(idempotencyKey || '').trim();
  if (!key) throw new Error('OMEGA_IDEMPOTENCY_KEY_REQUIRED');
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const existing = await db.prepare('SELECT * FROM omega_idempotency_keys WHERE idempotency_key = ?').bind(key).first();
    if (existing) {
      return {
        claimed: false,
        duplicate: true,
        idempotency_key: key,
        status: existing.status,
        correlation_id: existing.correlation_id,
        response: existing.response_json ? JSON.parse(existing.response_json) : null,
      };
    }
    const corr = correlationId || createCorrelationId();
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
    ).bind(key, String(scope), String(channelId), corr, now, now).run();
    return { claimed: true, duplicate: false, idempotency_key: key, status: 'IN_PROGRESS', correlation_id: corr, response: null };
  });
}

export async function completeIdempotencyKey(db, { idempotencyKey, status = 'COMPLETED', response = {} } = {}) {
  const key = String(idempotencyKey || '').trim();
  if (!key) return;
  const now = cairoNow().iso;
  await db.prepare(
    'UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?'
  ).bind(String(status), JSON.stringify(response ?? {}), now, key).run();
}

/**
 * Structured Event Bus with strict idempotency deduplication.
 */
export async function publishOmegaEvent(db, { idempotencyKey, channelId = '', eventType, producer = 'omega_core', payload = {}, correlationId = '' } = {}) {
  const key = String(idempotencyKey || '').trim();
  const type = String(eventType || '').trim();
  if (!key || !type) throw new Error('OMEGA_EVENT_REQUIRES_IDEMPOTENCY_KEY_AND_TYPE');
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const existing = await db.prepare('SELECT * FROM omega_events WHERE idempotency_key = ?').bind(key).first();
    if (existing) {
      return {
        ok: true,
        inserted: false,
        deduplicated: true,
        event_id: existing.id,
        idempotency_key: key,
        correlation_id: existing.correlation_id,
      };
    }
    const id = uid('OMG-EVT');
    const corr = correlationId || createCorrelationId();
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO omega_events (id, idempotency_key, correlation_id, channel_id, event_type, producer, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, key, corr, String(channelId), type, String(producer), JSON.stringify(payload || {}), now).run();
    return { ok: true, inserted: true, deduplicated: false, event_id: id, idempotency_key: key, correlation_id: corr };
  });
}

/**
 * Evidence Ledger (OMEGA-INV-08: zero fabricated metrics — provenance & hash mandatory).
 */
async function sha256Hex(str) {
  const buf = new TextEncoder().encode(String(str));
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export async function recordOmegaEvidence(db, {
  channelId,
  sourceType,
  metricName,
  metricValue = null,
  sampleSize = 0,
  provenance = null,
  measuredAt = '',
  correlationId = '',
} = {}) {
  if (!channelId || !sourceType || !metricName || !provenance || typeof provenance !== 'object') {
    throw new Error('OMEGA_EVIDENCE_INVALID: channelId, sourceType, metricName, and provenance object are mandatory (zero fabrication)');
  }
  await ensureOmegaTables(db);
  const id = uid('OMG-EVD');
  const corr = correlationId || createCorrelationId();
  const now = cairoNow().iso;
  const provStr = JSON.stringify(provenance);
  const hash = await sha256Hex(`${channelId}|${sourceType}|${metricName}|${metricValue}|${sampleSize}|${provStr}`);
  const mVal = metricValue === null || metricValue === undefined ? null : Number(metricValue);
  await db.prepare(
    `INSERT INTO omega_evidence_ledger
     (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, String(channelId), corr, String(sourceType), String(metricName), mVal, Math.max(0, Number(sampleSize || 0)), provStr, hash, measuredAt || now, now).run();
  return { id, channel_id: channelId, correlation_id: corr, evidence_hash: hash, metric_value: mVal };
}

/**
 * Versioned Strategy Registry (immutable version increments, never auto-activates without founder approval).
 */
export async function registerOmegaStrategy(db, {
  channelId,
  strategyKey,
  config = {},
  evidenceIds = [],
  proposedByAgentId = 'AGT-03',
  correlationId = '',
} = {}) {
  if (!channelId || !strategyKey) throw new Error('OMEGA_STRATEGY_KEY_REQUIRED');
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const latest = await db.prepare(
      'SELECT MAX(version) AS max_v FROM omega_strategy_registry WHERE channel_id = ? AND strategy_key = ?'
    ).bind(String(channelId), String(strategyKey)).first();
    const prevVersion = Number(latest?.max_v || 0);
    const nextVersion = prevVersion + 1;
    const id = uid('OMG-STR');
    const corr = correlationId || createCorrelationId();
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO omega_strategy_registry
       (id, channel_id, strategy_key, version, status, config_json, evidence_ids_json, rollback_parent_version, proposed_by_agent_id, approved_by_founder, correlation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, 0, ?, ?, ?)`
    ).bind(
      id, String(channelId), String(strategyKey), nextVersion,
      JSON.stringify(config || {}), JSON.stringify(Array.isArray(evidenceIds) ? evidenceIds : []),
      prevVersion > 0 ? prevVersion : null, String(proposedByAgentId), corr, now, now,
    ).run();
    return { id, channel_id: channelId, strategy_key: strategyKey, version: nextVersion, rollback_parent_version: prevVersion > 0 ? prevVersion : null, status: 'DRAFT', correlation_id: corr };
  });
}

/**
 * Experiment Registry & Bounded Task State Machines.
 */
export async function createOmegaExperiment(db, {
  channelId,
  strategyId = null,
  hypothesisAr,
  budgetCapCalls = OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day,
  correlationId = '',
  env = {},
} = {}) {
  await ensureOmegaTables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    throw new Error('OMEGA_KILL_SWITCH_ACTIVE: cannot create new experimental work');
  }
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EXPERIMENT_REGISTRY', { killSwitchActive: ctrl.kill_switch_active }) && !ctrl.omega_enabled) {
    throw new Error('OMEGA_DISABLED: experimental registry is disabled by default (OMEGA-INV-10)');
  }
  const safeCap = Math.min(OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day, Math.max(1, Number(budgetCapCalls || 1)));
  const id = uid('OMG-EXP');
  const corr = correlationId || createCorrelationId();
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT INTO omega_experiments
     (id, channel_id, strategy_id, hypothesis_ar, status, budget_cap_calls, calls_consumed, checkpoint_json, correlation_id, kill_epoch, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'DRAFT', ?, 0, '{}', ?, ?, ?, ?)`
  ).bind(id, String(channelId), strategyId, String(hypothesisAr || ''), safeCap, corr, ctrl.kill_epoch, now, now).run();
  return { id, channel_id: channelId, status: 'DRAFT', budget_cap_calls: safeCap, kill_epoch: ctrl.kill_epoch, correlation_id: corr };
}

export async function transitionOmegaExperiment(db, { experimentId, nextStatus, checkpoint = null } = {}) {
  await ensureOmegaTables(db);
  const row = await db.prepare('SELECT * FROM omega_experiments WHERE id = ?').bind(String(experimentId)).first();
  if (!row) throw new Error(`OMEGA_EXPERIMENT_NOT_FOUND: ${experimentId}`);
  const allowed = OMEGA_EXPERIMENT_TRANSITIONS[row.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw new Error(`OMEGA_INVALID_EXPERIMENT_TRANSITION: ${row.status} -> ${nextStatus}`);
  }
  const now = cairoNow().iso;
  const cpStr = checkpoint ? JSON.stringify(checkpoint) : row.checkpoint_json;
  await db.prepare(
    'UPDATE omega_experiments SET status = ?, checkpoint_json = ?, updated_at = ? WHERE id = ?'
  ).bind(nextStatus, cpStr, now, String(experimentId)).run();
  return { id: experimentId, prev_status: row.status, status: nextStatus };
}

export async function createOmegaTask(db, {
  experimentId = null,
  channelId,
  taskType,
  depth = 0,
  maxRetries = OMEGA_CONTRACT_POLICY.max_task_retries,
  correlationId = '',
} = {}) {
  const d = Number(depth || 0);
  if (d > OMEGA_CONTRACT_POLICY.max_task_depth) {
    throw new Error(`OMEGA_RECURSION_BOUND_EXCEEDED (OMEGA-INV-06): depth ${d} > max ${OMEGA_CONTRACT_POLICY.max_task_depth}`);
  }
  await ensureOmegaTables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    throw new Error('OMEGA_KILL_SWITCH_ACTIVE: cannot enqueue experimental tasks');
  }
  const id = uid('OMG-TSK');
  const corr = correlationId || createCorrelationId();
  const now = cairoNow().iso;
  const boundedRetries = Math.min(OMEGA_CONTRACT_POLICY.max_task_retries, Math.max(0, Number(maxRetries)));
  await db.prepare(
    `INSERT INTO omega_tasks
     (id, experiment_id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, lease_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'PENDING', ?, 0, ?, ?, NULL, '{}', '', ?, ?)`
  ).bind(id, experimentId, String(channelId), String(taskType), d, boundedRetries, corr, now, now).run();
  return { id, channel_id: channelId, status: 'PENDING', depth: d, max_retries: boundedRetries, correlation_id: corr };
}

export async function transitionOmegaTask(db, { taskId, nextStatus, checkpoint = null, errorMsg = '', leaseId = undefined } = {}) {
  await ensureOmegaTables(db);
  const row = await db.prepare('SELECT * FROM omega_tasks WHERE id = ?').bind(String(taskId)).first();
  if (!row) throw new Error(`OMEGA_TASK_NOT_FOUND: ${taskId}`);
  const allowed = OMEGA_TASK_TRANSITIONS[row.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw new Error(`OMEGA_INVALID_TASK_TRANSITION: ${row.status} -> ${nextStatus}`);
  }
  let nextRetries = Number(row.retry_count || 0);
  if (row.status === 'FAILED' && nextStatus === 'PENDING') {
    if (nextRetries >= Number(row.max_retries ?? OMEGA_CONTRACT_POLICY.max_task_retries)) {
      throw new Error(`OMEGA_RETRY_BOUND_EXCEEDED (OMEGA-INV-06): retry_count=${nextRetries} >= max=${row.max_retries}`);
    }
    nextRetries += 1;
  }
  const now = cairoNow().iso;
  const cpStr = checkpoint ? JSON.stringify(checkpoint) : row.checkpoint_json;
  const nextLease = leaseId !== undefined ? leaseId : row.lease_id;
  await db.prepare(
    'UPDATE omega_tasks SET status = ?, retry_count = ?, lease_id = ?, checkpoint_json = ?, error_msg = ?, updated_at = ? WHERE id = ?'
  ).bind(nextStatus, nextRetries, nextLease, cpStr, String(errorMsg || row.error_msg || ''), now, String(taskId)).run();
  return { id: taskId, prev_status: row.status, status: nextStatus, retry_count: nextRetries };
}

/**
 * Execution Leases with Fencing Epochs (prevents stale jobs from executing external actions after Kill Switch).
 */
export async function acquireOmegaExecutionLease(db, {
  taskId = null,
  experimentId = null,
  channelId,
  holderId = 'worker',
  ttlSeconds = 300,
  correlationId = '',
} = {}) {
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const ctrl = await getOmegaControlState(db);
    if (ctrl.kill_switch_active) {
      return { ok: false, acquired: false, reason: 'OMEGA_KILL_SWITCH_ACTIVE', kill_epoch: ctrl.kill_epoch };
    }
    const id = uid('OMG-LSE');
    const corr = correlationId || createCorrelationId();
    const nowMs = Date.now();
    const acquiredAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + Math.max(10, Math.min(1800, Number(ttlSeconds || 300))) * 1000).toISOString();
    await db.prepare(
      `INSERT INTO omega_execution_leases
       (id, task_id, experiment_id, channel_id, holder_id, kill_epoch, status, correlation_id, acquired_at, expires_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, NULL)`
    ).bind(id, taskId, experimentId, String(channelId), String(holderId), ctrl.kill_epoch, corr, acquiredAt, expiresAt).run();
    return { ok: true, acquired: true, lease_id: id, kill_epoch: ctrl.kill_epoch, expires_at: expiresAt, correlation_id: corr };
  });
}

export async function assertOmegaLeaseActive(db, leaseId, expectedEpoch = null, { nowMs = Date.now() } = {}) {
  await ensureOmegaTables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    return { valid: false, reason: 'OMEGA_KILL_SWITCH_ACTIVE', current_epoch: ctrl.kill_epoch };
  }
  const lease = await db.prepare('SELECT * FROM omega_execution_leases WHERE id = ?').bind(String(leaseId || '')).first();
  if (!lease) {
    return { valid: false, reason: 'OMEGA_LEASE_NOT_FOUND', current_epoch: ctrl.kill_epoch };
  }
  if (lease.status !== 'ACTIVE') {
    return { valid: false, reason: `OMEGA_LEASE_NOT_ACTIVE:${lease.status}`, current_epoch: ctrl.kill_epoch };
  }
  if (Number(lease.kill_epoch) !== ctrl.kill_epoch) {
    return { valid: false, reason: 'OMEGA_STALE_FENCING_EPOCH', lease_epoch: Number(lease.kill_epoch), current_epoch: ctrl.kill_epoch };
  }
  if (expectedEpoch !== null && Number(expectedEpoch) !== ctrl.kill_epoch) {
    return { valid: false, reason: 'OMEGA_CALLER_STALE_EPOCH', caller_epoch: Number(expectedEpoch), current_epoch: ctrl.kill_epoch };
  }
  if (Date.parse(lease.expires_at) <= nowMs) {
    return { valid: false, reason: 'OMEGA_LEASE_EXPIRED', current_epoch: ctrl.kill_epoch };
  }
  return { valid: true, lease_id: lease.id, kill_epoch: ctrl.kill_epoch, channel_id: lease.channel_id };
}

/**
 * Atomic Resource Reservation & Hard Experimental Budget Enforcement (Section 6 of Phase 1 Spec):
 * - Max 5 additional LLM calls per active channel per day.
 * - Separate shared global daily ceiling enforced atomically.
 * - Counts ALL categories: primary_llm, retry, evaluator, tool_mediated, optimizer.
 * - Zero optional research when spare quota cannot be verified.
 * - Zero GPU consumption for intelligence research; zero paid billing; zero circumvention.
 */
// Internal only: trust must come from server configuration, not an HTTP body.
// Sign exact UTF-8 JSON bytes using ES256. The issuer attests current free-only
// remaining calls in a provider/account UTC-day pool, not catalog availability.
async function verifyProviderBudgetSnapshot(snapshot, trust, dayKey) {
  // An account shared with uncontrolled clients does not support atomic
  // headroom protection in this D1. Do not opt an existing shared key in.
  if (!snapshot || trust?.exclusivePool !== true || !trust?.publicKeyJwk || typeof snapshot.payload !== 'string'
      || typeof snapshot.signature !== 'string' || snapshot.payload.length > 4096
      || !/^[A-Za-z0-9_-]{86}$/.test(snapshot.signature)) return null;
  try {
    const claims = JSON.parse(snapshot.payload);
    const issued = Date.parse(claims.issued_at);
    const expires = Date.parse(claims.expires_at);
    const now = Date.now();
    if (claims.version !== 1 || !trust.issuer || claims.issuer !== trust.issuer
        || !trust.provider || claims.provider !== trust.provider
        || !trust.accountScope || claims.account_scope !== trust.accountScope
        || !trust.model || claims.model !== trust.model
        || claims.utc_day !== dayKey || dayKey !== utcDayKey()
        || claims.free_only !== true || claims.exclusive_pool !== true
        || !Number.isSafeInteger(claims.remaining_calls) || claims.remaining_calls < 0
        || !Number.isSafeInteger(trust.operationsReserveCalls) || trust.operationsReserveCalls < 1
        || !Number.isFinite(issued) || !Number.isFinite(expires) || issued > now || expires <= now
        || expires - issued > 5 * 60 * 1000
        || expires > Date.parse(dayKey + 'T00:00:00Z') + 86400000) return null;
    const key = await crypto.subtle.importKey('jwk', trust.publicKeyJwk,
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const signature = Uint8Array.from(atob(snapshot.signature.replace(/-/g, '+').replace(/_/g, '/') + '=='), c => c.charCodeAt(0));
    const encode = value => new TextEncoder().encode(value);
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, encode(snapshot.payload))) return null;
    const scopeHash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', encode(JSON.stringify(value))))]
      .map(x => x.toString(16).padStart(2, '0')).join('');
    // No model or snapshot ID in the shared pool: changing model or refreshing
    // the snapshot cannot mint a new pool within this UTC day.
    const pool = await scopeHash([trust.provider, trust.accountScope]);
    const model = await scopeHash(trust.model);
    return { pool, model, remaining: claims.remaining_calls, expiresAt: new Date(expires).toISOString(),
      operationsReserve: trust.operationsReserveCalls };
  } catch {
    return null;
  }
}

export async function reserveOmegaBudget(db, {
  idempotencyKey,
  channelId,
  callCategory = 'primary_llm',
  workloadLane = 'optional',
  units = 1,
  gpuSeconds = 0,
  estimatedCostUsd = 0,
  billingActivation = false,
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  providerBudgetSnapshot = null,
  providerBudgetTrust = null,
  productionReserveCalls = OMEGA_CONTRACT_POLICY.production_priority_reserve_calls,
  channelAutoPilotEnabled = 1,
  leaseId = null,
  expectedEpoch = null,
  correlationId = '',
  dayKey = utcDayKey(),
} = {}) {
  await ensureOmegaTables(db);
  const key = String(idempotencyKey || '').trim();
  const ch = String(channelId || '').trim();
  const category = String(callCategory || '').trim().toLowerCase();
  const lane = String(workloadLane || '').trim().toLowerCase();
  if (!['operations', 'optional'].includes(lane)) {
    return { ok: false, reserved: false, reason: 'OMEGA_INVALID_WORKLOAD_LANE' };
  }
  let cat = `${lane}:${category}`;
  const reqUnits = Number(units);
  const quota = Number(spareQuotaRemaining);
  const prodReserve = Number(productionReserveCalls);
  const corr = correlationId || createCorrelationId();

  // Fail-closed contract checks BEFORE touching DB reservations
  if (!key || !ch || !Number.isSafeInteger(reqUnits) || reqUnits < 1) {
    return { ok: false, reserved: false, reason: 'OMEGA_INVALID_RESERVATION_ARGS' };
  }
  if (!ALLOWED_CALL_CATEGORY_SET.has(category)) {
    return { ok: false, reserved: false, reason: `OMEGA_UNKNOWN_CALL_CATEGORY:${category}` };
  }
  if (Number(gpuSeconds || 0) > 0) {
    return { ok: false, reserved: false, reason: 'OMEGA_GPU_FORBIDDEN_FOR_RESEARCH' };
  }
  if (Number(estimatedCostUsd || 0) > 0 || billingActivation) {
    return { ok: false, reserved: false, reason: 'OMEGA_ZERO_SPEND_VIOLATION' };
  }
  if (Number(channelAutoPilotEnabled) === 0) {
    return { ok: false, reserved: false, reason: 'OMEGA_PAUSED_CHANNEL_BLOCKED' };
  }
  const providerBudgetRequested = !!providerBudgetSnapshot || !!providerBudgetTrust;
  const providerBudget = providerBudgetRequested
    ? await verifyProviderBudgetSnapshot(providerBudgetSnapshot, providerBudgetTrust, dayKey)
    : null;
  if (providerBudgetRequested && (Number(estimatedCostUsd) !== 0 || Number(gpuSeconds) !== 0)) {
    return { ok: false, reserved: false, reason: 'OMEGA_ZERO_SPEND_VIOLATION' };
  }
  if (providerBudgetRequested && !providerBudget) {
    return { ok: false, reserved: false, reason: 'OMEGA_PROVIDER_BUDGET_SNAPSHOT_UNVERIFIED' };
  }
  if (providerBudget) cat += `:provider:${providerBudget.pool}:${providerBudget.model}`;
  if (!providerBudget && (verifiedSpareQuota !== true || !Number.isSafeInteger(quota) || !Number.isSafeInteger(prodReserve)
      || prodReserve < 0 || quota < prodReserve + reqUnits)) {
    return {
      ok: false,
      reserved: false,
      reason: 'OMEGA_SPARE_QUOTA_UNVERIFIED',
      spare_quota_remaining: Number(spareQuotaRemaining || 0),
      production_reserve_required: Number(productionReserveCalls),
    };
  }

  return withDbLock(db, async () => {
    const ctrl = await getOmegaControlState(db);
    if (ctrl.kill_switch_active) {
      return { ok: false, reserved: false, reason: 'OMEGA_KILL_SWITCH_ACTIVE', kill_epoch: ctrl.kill_epoch };
    }
    if (leaseId) {
      const leaseCheck = await assertOmegaLeaseActive(db, leaseId, expectedEpoch);
      if (!leaseCheck.valid) {
        return { ok: false, reserved: false, reason: leaseCheck.reason };
      }
    }

    // Idempotent check: repeated reservation with same idempotencyKey returns existing reservation without double-charging!
    const existing = await db.prepare('SELECT * FROM omega_resource_reservations WHERE idempotency_key = ?').bind(key).first();
    if (existing) {
      if (existing.channel_id !== ch || existing.day_key !== dayKey || existing.call_category !== cat
          || Number(existing.units_reserved) !== reqUnits) {
        return { ok: false, reserved: false, reason: 'OMEGA_RESERVATION_IDEMPOTENCY_MISMATCH' };
      }
      return {
        ok: existing.status !== 'RELEASED',
        reserved: existing.status !== 'RELEASED',
        idempotent_replay: true,
        reservation_id: existing.id,
        units_reserved: Number(existing.units_reserved),
        status: existing.status,
      };
    }

    // Check paused channel directly in creator_channels if table exists (production truth takes priority!)
    const prodCh = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(ch).first().catch(() => null);
    if (prodCh && Number(prodCh.auto_pilot_enabled) === 0) {
      return { ok: false, reserved: false, reason: 'OMEGA_PAUSED_CHANNEL_BLOCKED' };
    }

    if (providerBudget) {
      const resId = uid('OMG-RES');
      const now = cairoNow().iso;
      const poolMarker = `:provider:${providerBudget.pool}:`;
      const protectedUnits = lane === 'optional' ? providerBudget.operationsReserve : 0;
      // Keep unscoped legacy reservations charged conservatively. Subtract
      // local reservations even if a refreshed issuer snapshot already saw
      // them: a pessimistic denial is safe; uncertain double-release is not.
      const inserted = await db.prepare(
        `INSERT INTO omega_resource_reservations
         (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, lease_id, created_at, updated_at)
         SELECT ?, ?, ?, ?, ?, ?, NULL, 0, 0, 'RESERVED', ?, ?, ?, ?
           FROM omega_control_state o
          WHERE o.id = 'global' AND o.kill_switch_active = 0 AND o.kill_epoch = ?
            AND date('now') = ? AND julianday(?) > julianday('now')
            AND EXISTS (SELECT 1 FROM creator_channels c WHERE c.id = ? AND c.auto_pilot_enabled = 1)
            AND (? IS NULL OR EXISTS (
              SELECT 1 FROM omega_execution_leases l
              WHERE l.id = ? AND l.channel_id = ? AND l.status = 'ACTIVE' AND l.kill_epoch = o.kill_epoch
                AND julianday(l.expires_at) > julianday('now')
            ))
            AND ? + (SELECT COALESCE(SUM(COALESCE(r.units_actual, r.units_reserved)), 0)
               FROM omega_resource_reservations r WHERE r.day_key = ?
                AND (instr(r.call_category, ':provider:') = 0 OR instr(r.call_category, ?) > 0)
                AND r.status IN ('RESERVED', 'RECONCILED')) <= ?
         ON CONFLICT(idempotency_key) DO NOTHING`
      ).bind(
        resId, key, dayKey, ch, cat, reqUnits, corr, leaseId, now, now,
        ctrl.kill_epoch, dayKey, providerBudget.expiresAt, ch, leaseId, leaseId, ch,
        reqUnits, dayKey, poolMarker, providerBudget.remaining - protectedUnits,
      ).run().catch(() => null);
      if (inserted?.success !== true || inserted?.meta?.changes !== 1) {
        return { ok: false, reserved: false, reason: 'OMEGA_ATOMIC_PROVIDER_RESERVATION_NOT_ACQUIRED' };
      }
      return {
        ok: true, reserved: true, idempotent_replay: false, reservation_id: resId,
        channel_id: ch, call_category: category, workload_lane: lane, units_reserved: reqUnits,
        provider_budget_verified: true, correlation_id: corr,
      };
    }

    // Legacy caps do not charge an independently admitted SandBase inference.
    // Both the estimate and the final atomic check use the same scope.
    const chSum = await db.prepare(
      `SELECT COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS used
       FROM omega_resource_reservations
       WHERE day_key = ? AND channel_id = ? AND status IN ('RESERVED', 'RECONCILED') AND call_category != '${OMEGA_SHARED_SANDBASE_CATEGORY}'`
    ).bind(dayKey, ch).first();
    const globalSum = await db.prepare(
      `SELECT COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS used
       FROM omega_resource_reservations
       WHERE day_key = ? AND status IN ('RESERVED', 'RECONCILED') AND call_category != '${OMEGA_SHARED_SANDBASE_CATEGORY}'`
    ).bind(dayKey).first();

    const channelUsed = Number(chSum?.used || 0);
    const globalUsed = Number(globalSum?.used || 0);
    const chCap = ctrl.per_channel_llm_daily_cap;
    const glCap = ctrl.global_llm_daily_cap;

    if (channelUsed + reqUnits > chCap) {
      return {
        ok: false,
        reserved: false,
        reason: 'OMEGA_CHANNEL_DAILY_CEILING_EXCEEDED',
        channel_used: channelUsed,
        channel_cap: chCap,
        global_used: globalUsed,
        global_cap: glCap,
      };
    }
    if (globalUsed + reqUnits > glCap) {
      return {
        ok: false,
        reserved: false,
        reason: 'OMEGA_GLOBAL_DAILY_CEILING_EXCEEDED',
        channel_used: channelUsed,
        channel_cap: chCap,
        global_used: globalUsed,
        global_cap: glCap,
      };
    }

    // All work still shares the existing hard/provider ceilings. Additionally,
    // optional work cannot consume the two-attempt operational headroom.
    // Count unclassified historic rows against optional until the UTC rollover.
    const operationalChannelReserve = 2;
    const operationalGlobalReserve = 4;
    if (lane === 'optional') {
      const usedOptional = await db.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN channel_id = ? THEN COALESCE(units_actual, units_reserved) ELSE 0 END), 0) AS channel_used,
           COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS global_used
         FROM omega_resource_reservations
         WHERE day_key = ? AND call_category NOT LIKE 'operations:%'
           AND status IN ('RESERVED', 'RECONCILED')`
      ).bind(ch, dayKey).first();
      const optionalChannelUsed = Number(usedOptional?.channel_used);
      const optionalGlobalUsed = Number(usedOptional?.global_used);
      if (!Number.isSafeInteger(optionalChannelUsed) || optionalChannelUsed < 0
          || !Number.isSafeInteger(optionalGlobalUsed) || optionalGlobalUsed < 0
          || optionalChannelUsed + reqUnits > Math.max(0, chCap - operationalChannelReserve)
          || optionalGlobalUsed + reqUnits > Math.max(0, glCap - operationalGlobalReserve)) {
        return { ok: false, reserved: false, reason: 'OMEGA_OPTIONAL_YIELDED_TO_OPERATIONS',
          channel_optional_cap: Math.max(0, chCap - operationalChannelReserve),
          global_optional_cap: Math.max(0, glCap - operationalGlobalReserve) };
      }
    }

    const resId = uid('OMG-RES');
    const now = cairoNow().iso;
    const inserted = await db.prepare(
      `INSERT INTO omega_resource_reservations
       (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, lease_id, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, NULL, 0, 0, 'RESERVED', ?, ?, ?, ?
         FROM omega_control_state o
        WHERE o.id = 'global' AND o.kill_switch_active = 0 AND o.kill_epoch = ?
          AND EXISTS (SELECT 1 FROM creator_channels c WHERE c.id = ? AND c.auto_pilot_enabled = 1)
          AND (? IS NULL OR EXISTS (
            SELECT 1 FROM omega_execution_leases l
             WHERE l.id = ? AND l.channel_id = ? AND l.status = 'ACTIVE' AND l.kill_epoch = o.kill_epoch
               AND julianday(l.expires_at) > julianday('now')
          ))
          AND ? + (SELECT COALESCE(SUM(COALESCE(r.units_actual, r.units_reserved)), 0)
             FROM omega_resource_reservations r WHERE r.day_key = ? AND r.channel_id = ?
              AND r.call_category != '${OMEGA_SHARED_SANDBASE_CATEGORY}'
              AND r.status IN ('RESERVED', 'RECONCILED')) <= MIN(?, MAX(1, o.per_channel_llm_daily_cap))
          AND ? + (SELECT COALESCE(SUM(COALESCE(r.units_actual, r.units_reserved)), 0)
             FROM omega_resource_reservations r WHERE r.day_key = ?
              AND r.call_category != '${OMEGA_SHARED_SANDBASE_CATEGORY}'
              AND r.status IN ('RESERVED', 'RECONCILED')) <= MIN(?, MAX(1, o.global_llm_daily_cap), ?)
          AND (? = 'operations' OR (
            ? + (SELECT COALESCE(SUM(COALESCE(r.units_actual, r.units_reserved)), 0)
                   FROM omega_resource_reservations r
                  WHERE r.day_key = ? AND r.channel_id = ? AND r.call_category NOT LIKE 'operations:%'
                    AND r.status IN ('RESERVED', 'RECONCILED'))
                 <= MAX(0, MIN(?, MAX(1, o.per_channel_llm_daily_cap)) - ?)
            AND ? + (SELECT COALESCE(SUM(COALESCE(r.units_actual, r.units_reserved)), 0)
                       FROM omega_resource_reservations r
                      WHERE r.day_key = ? AND r.call_category NOT LIKE 'operations:%'
                        AND r.status IN ('RESERVED', 'RECONCILED'))
                     <= MAX(0, MIN(?, MAX(1, o.global_llm_daily_cap)) - ?)
          ))
       ON CONFLICT(idempotency_key) DO NOTHING`
    ).bind(
      resId, key, dayKey, ch, cat, reqUnits, corr, leaseId, now, now,
      ctrl.kill_epoch, ch, leaseId, leaseId, ch,
      reqUnits, dayKey, ch, chCap, reqUnits, dayKey, glCap, quota - prodReserve,
      lane, reqUnits, dayKey, ch, chCap, operationalChannelReserve,
      reqUnits, dayKey, glCap, operationalGlobalReserve,
    ).run();
    if (inserted?.success !== true || inserted?.meta?.changes !== 1) {
      return { ok: false, reserved: false, reason: 'OMEGA_ATOMIC_RESERVATION_NOT_ACQUIRED' };
    }

    return {
      ok: true,
      reserved: true,
      idempotent_replay: false,
      reservation_id: resId,
      channel_id: ch,
      call_category: category,
      workload_lane: lane,
      units_reserved: reqUnits,
      channel_used_after: channelUsed + reqUnits,
      channel_cap: chCap,
      global_used_after: globalUsed + reqUnits,
      global_cap: glCap,
      correlation_id: corr,
    };
  });
}

export async function reconcileOmegaBudget(db, { reservationId, actualUnits = null } = {}) {
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const row = await db.prepare('SELECT * FROM omega_resource_reservations WHERE id = ?').bind(String(reservationId)).first();
    if (!row) return { ok: false, reason: 'RESERVATION_NOT_FOUND' };
    if (String(row.call_category || '').includes(':provider:')) {
      // Unknown outcome stays reserved. A known overage is recorded, not
      // clamped to the reservation; subsequent admissions see the full debit.
      if (!Number.isSafeInteger(actualUnits) || actualUnits < 0) {
        return { ok: false, reason: 'OMEGA_PROVIDER_ACTUAL_UNITS_UNVERIFIED', reservation_id: row.id };
      }
      if (row.status === 'RELEASED') {
        return { ok: false, reason: 'OMEGA_PROVIDER_RESERVATION_ALREADY_RELEASED', reservation_id: row.id };
      }
      if (row.status !== 'RECONCILED') {
        const updated = await db.prepare(
          "UPDATE omega_resource_reservations SET units_actual = ?, status = 'RECONCILED', updated_at = ? WHERE id = ? AND status = 'RESERVED'"
        ).bind(actualUnits, cairoNow().iso, row.id).run().catch(() => null);
        if (updated?.success === true && Number(updated.meta?.changes) === 1) {
          return { ok: actualUnits <= Number(row.units_reserved), idempotent_replay: false,
            reservation_id: row.id, units_actual: actualUnits, overage: actualUnits > Number(row.units_reserved) };
        }
      }
      const settled = row.status === 'RECONCILED' ? row
        : await db.prepare('SELECT * FROM omega_resource_reservations WHERE id = ?').bind(row.id).first().catch(() => null);
      const matches = settled?.status === 'RECONCILED' && Number(settled.units_actual) === actualUnits;
      return { ok: matches && actualUnits <= Number(row.units_reserved), idempotent_replay: matches,
        reservation_id: row.id, units_actual: settled?.units_actual ?? null,
        ...(matches ? { overage: actualUnits > Number(row.units_reserved) }
          : { reason: 'OMEGA_PROVIDER_RESERVATION_SETTLEMENT_UNVERIFIED' }) };
    }
    if (row.status === 'RECONCILED') {
      return { ok: true, idempotent_replay: true, reservation_id: row.id, units_actual: Number(row.units_actual) };
    }
    const units = actualUnits === null || actualUnits === undefined ? Number(row.units_reserved) : Math.max(0, Math.floor(Number(actualUnits)));
    const now = cairoNow().iso;
    await db.prepare(
      "UPDATE omega_resource_reservations SET units_actual = ?, status = 'RECONCILED', updated_at = ? WHERE id = ?"
    ).bind(units, now, row.id).run();
    return { ok: true, idempotent_replay: false, reservation_id: row.id, units_actual: units };
  });
}

export async function releaseOmegaBudget(db, { reservationId } = {}) {
  await ensureOmegaTables(db);
  return withDbLock(db, async () => {
    const row = await db.prepare('SELECT * FROM omega_resource_reservations WHERE id = ?').bind(String(reservationId)).first();
    if (!row) return { ok: false, reason: 'RESERVATION_NOT_FOUND' };
    if (row.status === 'RELEASED') return { ok: true, idempotent_replay: true, reservation_id: row.id };
    if (row.status !== 'RESERVED') return { ok: false, reason: 'OMEGA_RECONCILED_RESERVATION_IMMUTABLE', reservation_id: row.id };
    const now = cairoNow().iso;
    const released = await db.prepare(
      "UPDATE omega_resource_reservations SET units_actual = 0, status = 'RELEASED', updated_at = ? WHERE id = ? AND status = 'RESERVED'"
    ).bind(now, row.id).run();
    if (released?.success !== true || Number(released.meta?.changes) !== 1) {
      return { ok: false, reason: 'OMEGA_RESERVATION_RELEASE_NOT_APPLIED', reservation_id: row.id };
    }
    return { ok: true, idempotent_replay: false, reservation_id: row.id, released_units: Number(row.units_reserved) };
  });
}

export async function getOmegaBudgetSummary(db, { channelId = '', dayKey = utcDayKey() } = {}) {
  await ensureOmegaTables(db);
  const ctrl = await getOmegaControlState(db);
  const gl = await db.prepare(
    `SELECT COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS used
     FROM omega_resource_reservations WHERE day_key = ? AND status IN ('RESERVED', 'RECONCILED')`
  ).bind(dayKey).first();
  const ch = channelId
    ? await db.prepare(
        `SELECT COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS used
         FROM omega_resource_reservations WHERE day_key = ? AND channel_id = ? AND status IN ('RESERVED', 'RECONCILED')`
      ).bind(dayKey, String(channelId)).first()
    : null;
  const byCatRows = (await db.prepare(
    `SELECT call_category, COALESCE(SUM(COALESCE(units_actual, units_reserved)), 0) AS used
     FROM omega_resource_reservations WHERE day_key = ? AND status IN ('RESERVED', 'RECONCILED') GROUP BY call_category`
  ).bind(dayKey).all().catch(() => ({ results: [] }))).results || [];
  const byCategory = {};
  const byLane = { operations: 0, optional: 0 };
  for (const r of byCatRows) {
    const key = String(r.call_category);
    const i = key.indexOf(':');
    const category = i === -1 ? key : key.slice(i + 1).split(':provider:')[0];
    const used = Number(r.used || 0);
    byCategory[category] = Number(byCategory[category] || 0) + used;
    byLane[key.startsWith('operations:') ? 'operations' : 'optional'] += used;
  }
  return {
    day_key: dayKey,
    global_used: Number(gl?.used || 0),
    global_cap: ctrl.global_llm_daily_cap,
    channel_id: channelId || null,
    channel_used: ch ? Number(ch.used || 0) : null,
    per_channel_cap: ctrl.per_channel_llm_daily_cap,
    by_category: byCategory,
    by_workload_lane: byLane,
    additional_spend_usd: 0,
    research_gpu_seconds: 0,
  };
}

/**
 * External Request Intent & Reconciliation Ledger (prevents duplicate external actions & reconciles unknown outcomes).
 */
export async function recordExternalRequestIntent(db, {
  idempotencyKey,
  channelId,
  leaseId = null,
  expectedEpoch = null,
  experimentId = null,
  externalTarget,
  requestFingerprint,
  correlationId = '',
} = {}) {
  await ensureOmegaTables(db);
  const key = String(idempotencyKey || '').trim();
  if (!key || !channelId || !externalTarget) throw new Error('OMEGA_EXTERNAL_INTENT_ARGS_REQUIRED');
  return withDbLock(db, async () => {
    const ctrl = await getOmegaControlState(db);
    if (ctrl.kill_switch_active) {
      return { ok: false, allowed: false, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
    }
    if (leaseId) {
      const lCheck = await assertOmegaLeaseActive(db, leaseId, expectedEpoch);
      if (!lCheck.valid) {
        return { ok: false, allowed: false, reason: lCheck.reason };
      }
    }
    const existing = await db.prepare('SELECT * FROM omega_external_reconciliation WHERE idempotency_key = ?').bind(key).first();
    if (existing) {
      return {
        ok: true,
        allowed: false,
        duplicate_prevented: true,
        intent_id: existing.id,
        status: existing.status,
        external_ref_id: existing.external_ref_id,
      };
    }
    const id = uid('OMG-EXT');
    const corr = correlationId || createCorrelationId();
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO omega_external_reconciliation
       (id, idempotency_key, channel_id, lease_id, experiment_id, external_target, request_fingerprint, status, external_ref_id, reconciliation_note, correlation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_OUTCOME', NULL, '', ?, ?, ?)`
    ).bind(id, key, String(channelId), leaseId, experimentId, String(externalTarget), String(requestFingerprint || ''), corr, now, now).run();
    return { ok: true, allowed: true, duplicate_prevented: false, intent_id: id, status: 'PENDING_OUTCOME', correlation_id: corr };
  });
}

/**
 * OMEGA Emergency Kill Switch (Atomic, Concurrency-Safe, Production-Preserving):
 * 1) Sets `kill_switch_active = 1`, `omega_enabled = 0`, and increments `kill_epoch = kill_epoch + 1`.
 * 2) Atomically revokes ALL active `omega_execution_leases` (`status = 'REVOKED'`).
 * 3) Cancels/checkpoints ALL `DRAFT`/`RUNNING`/`CHECKPOINTED` experiments & active tasks (`CANCELLED_KILL_SWITCH`).
 * 4) Releases un-reconciled `RESERVED` experimental budget rows so zero quota leaks.
 * 5) Marks all `PENDING_OUTCOME` external requests as `RECONCILIATION_REQUIRED` and invokes optional reconciler callback.
 * 6) Writes immutable audit record.
 * 7) NEVER touches any production `creator_*` table!
 */
export async function triggerOmegaEmergencyKillSwitch(db, {
  actor = 'founder',
  reason = 'Emergency kill switch activated',
  correlationId = '',
  reconcileExternalFn = null,
} = {}) {
  await ensureOmegaTables(db);
  const corr = correlationId || createCorrelationId('OMG-KILL');
  return withDbLock(db, async () => {
    const now = cairoNow().iso;
    const prev = await getOmegaControlState(db);
    const nextEpoch = prev.kill_epoch + 1;

    await db.prepare(
      `UPDATE omega_control_state
       SET omega_enabled = 0, kill_switch_active = 1, kill_epoch = ?, kill_reason = ?, killed_by = ?, killed_at = ?, updated_at = ?
       WHERE id = 'global'`
    ).bind(nextEpoch, String(reason), String(actor), now, now).run();

    const activeLeases = (await db.prepare("SELECT id FROM omega_execution_leases WHERE status = 'ACTIVE'").all()).results || [];
    await db.prepare(
      "UPDATE omega_execution_leases SET status = 'REVOKED', revoked_at = ? WHERE status = 'ACTIVE'"
    ).bind(now).run();

    const activeExps = (await db.prepare(
      "SELECT id, status FROM omega_experiments WHERE status IN ('DRAFT', 'RUNNING', 'CHECKPOINTED')"
    ).all()).results || [];
    await db.prepare(
      "UPDATE omega_experiments SET status = 'CANCELLED_KILL_SWITCH', updated_at = ? WHERE status IN ('DRAFT', 'RUNNING', 'CHECKPOINTED')"
    ).bind(now).run();

    const activeTasks = (await db.prepare(
      "SELECT id, status FROM omega_tasks WHERE status IN ('PENDING', 'LEASED', 'RUNNING', 'CHECKPOINTED')"
    ).all()).results || [];
    await db.prepare(
      "UPDATE omega_tasks SET status = 'CANCELLED_KILL_SWITCH', error_msg = ?, updated_at = ? WHERE status IN ('PENDING', 'LEASED', 'RUNNING', 'CHECKPOINTED')"
    ).bind(`Kill switch epoch ${nextEpoch}: ${reason}`, now).run();

    const openRes = (await db.prepare("SELECT id FROM omega_resource_reservations WHERE status = 'RESERVED'").all()).results || [];
    await db.prepare(
      "UPDATE omega_resource_reservations SET units_actual = 0, status = 'RELEASED', updated_at = ? WHERE status = 'RESERVED'"
    ).bind(now).run();

    const pendingExt = (await db.prepare(
      "SELECT * FROM omega_external_reconciliation WHERE status = 'PENDING_OUTCOME'"
    ).all()).results || [];
    const reconciledExternal = [];
    for (const ext of pendingExt) {
      let nextSt = 'RECONCILIATION_REQUIRED';
      let extRef = ext.external_ref_id || null;
      let note = `Kill switch epoch ${nextEpoch}: queued for reconciliation`;
      if (typeof reconcileExternalFn === 'function') {
        try {
          const r = await reconcileExternalFn(ext);
          if (r?.status) nextSt = String(r.status);
          if (r?.external_ref_id) extRef = String(r.external_ref_id);
          if (r?.note) note = String(r.note);
        } catch (err) {
          note = `Reconciler error: ${String(err?.message || err).slice(0, 140)}`;
        }
      }
      await db.prepare(
        'UPDATE omega_external_reconciliation SET status = ?, external_ref_id = ?, reconciliation_note = ?, updated_at = ? WHERE id = ?'
      ).bind(nextSt, extRef, note, now, ext.id).run();
      reconciledExternal.push({ id: ext.id, external_target: ext.external_target, status: nextSt, external_ref_id: extRef, note });
    }

    const summary = {
      ok: true,
      kill_switch_active: true,
      omega_enabled: false,
      kill_epoch: nextEpoch,
      revoked_leases_count: activeLeases.length,
      cancelled_experiments_count: activeExps.length,
      cancelled_tasks_count: activeTasks.length,
      released_reservations_count: openRes.length,
      reconciled_external_requests: reconciledExternal,
      production_preserved: true,
      correlation_id: corr,
      killed_at: now,
    };

    await writeOmegaAuditLog(db, {
      actor,
      action: 'OMEGA_EMERGENCY_KILL_SWITCH',
      channelId: 'ALL',
      correlationId: corr,
      outcome: 'KILLED_AND_RECONCILED',
      detail: summary,
    });
    return summary;
  });
}
