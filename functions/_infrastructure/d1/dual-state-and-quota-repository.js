/**
 * P2Media Clean Architecture — Dual Intelligence D1 State, Health, Quota & Trace Repository
 * =========================================================================================
 */

import { requestContext } from "../../_studio-transport.js";
import {
  isComplexityRouterEnabled,
  isGeminiVisionOnlyPolicy,
} from "../../_omega-cognitive-policy.js";
import {
  cairoNow,
  detectCrossChannelContamination,
  getCanonicalEmployee,
  uid,
} from "../../_creator-core.js";
import {
  createCorrelationId,
  ensureOmegaTables,
  OMEGA_SHARED_SANDBASE_CATEGORY,
  publishOmegaEvent,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import {
  DEEPSEEK_OPENROUTER_ACCOUNT_POLICY,
  DUAL_FORBIDDEN_FALLBACK_PROVIDERS,
  EXTRA_SECRET_PATTERNS,
  isDbAvailable,
  sha256ShortHex,
  resolveTelegramFreeGeminiApiKey,
  privateTelegramHealthKey,
  resolveSandBaseDailyFreeLimit,
  utcDateKey,
  extractPriorCouncilTimeoutInfo,
  parseCairoOrIsoTimestampMs,
} from "../../_domain/provider/dual-routing-policies.js";
import { isApprovedPaidGrokReceipt } from "../../_domain/provider/paid-grok-policy.js";
import { parseQualifiedGeminiModels } from "../providers/provider-runtime-helpers.js";

export async function reserveStudioGemini(env,{model,channelId,key,correlationId}) {
  const deny=reason=>({reserved:false,reason});
  const allowedModels = parseQualifiedGeminiModels(env, env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL);
  const hasSignedAttestation = Boolean(env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_TRUST || env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT);
  const studioKey = resolveTelegramFreeGeminiApiKey(env);
  if(env.P2MEDIA_RUNTIME_ENV!=='production'||env.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER!=='true'
      ||env.P2MEDIA_GEMINI_PROVIDER_METERED!=='free-studio-only'||!studioKey
      ||hasSignedAttestation||channelId!=='tamanina_space'
      ||!model||!allowedModels.includes(model)||!key||!correlationId) return deny('STUDIO_FREE_ROUTE_UNAVAILABLE');
  const db=env.DB;
  const health=await getProviderHealth(db,'gemini_public_audience');
  if(health.cooldown_active) return deny(['GEMINI_HTTP_503','GEMINI_HTTP_504'].includes(health.last_error_code) ? 'GEMINI_SERVICE_COOLDOWN_ACTIVE' : 'GEMINI_COOLDOWN_ACTIVE');
  const id='OMG-RES-'+crypto.randomUUID(), now=cairoNow().iso;
  const proofModels = [...new Set([...allowedModels, model].filter(Boolean))];
  const placeholders = proofModels.map(() => '?').join(',');
  const row=await db.prepare(`INSERT INTO omega_resource_reservations
    (id,idempotency_key,day_key,channel_id,call_category,units_reserved,units_actual,gpu_seconds_reserved,estimated_cost_usd,status,correlation_id,created_at,updated_at)
    SELECT ?,?,date('now'),c.id,'operations:primary_llm:provider:studio-free:'||?,1,NULL,0,0,'RESERVED',?,?,?
    FROM creator_channels c JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.omega_enabled=1 AND o.kill_switch_active=0
      AND EXISTS(SELECT 1 FROM omega_idempotency_keys WHERE scope='studio_atomic_claim' AND status='COMPLETED'
        AND channel_id=c.id AND json_extract(response_json,'$.final_qa_model') IN (${placeholders}))
    ON CONFLICT(idempotency_key) DO NOTHING`).bind(id,key,model,correlationId,now,now,channelId,...proofModels).run();
  if(row?.success && row.meta?.changes===1) return {reserved:true,reservation_id:id};
  const old=await db.prepare('SELECT id FROM omega_resource_reservations WHERE idempotency_key=?').bind(key).first();
  return old ? {reserved:true,idempotent_replay:true} : deny('STUDIO_FREE_ROUTE_UNAVAILABLE');
}


export async function readPrivateTelegramProviderCooldown(db, env) {
  if (isGeminiVisionOnlyPolicy(env) || isComplexityRouterEnabled(env)) {
    return getProviderHealth(db, 'deepseek_free');
  }
  return getProviderHealth(db, privateTelegramHealthKey(env));
}


export async function ensureDualIntelligenceTables(db) {
  if (!isDbAvailable(db)) return false;
  await ensureOmegaTables(db);
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_provider_health (
      provider TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'HEALTHY',
      cooldown_until TEXT,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      last_error_code TEXT,
      last_error TEXT,
      last_success_at TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_reasoning_checkpoints (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT UNIQUE,
      channel_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      capability TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CHECKPOINTED_AWAITING_RESOURCES',
      prompt_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      resumed_trace_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_execution_traces (
      execution_id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      intelligence_architecture_version TEXT NOT NULL,
      activated_intelligence_modules_json TEXT NOT NULL DEFAULT '[]',
      actual_model_and_provider_json TEXT NOT NULL DEFAULT '{}',
      retrieved_knowledge_ids_json TEXT NOT NULL DEFAULT '[]',
      applied_skill_ids_json TEXT NOT NULL DEFAULT '[]',
      evidence_references_json TEXT NOT NULL DEFAULT '[]',
      original_decision_json TEXT NOT NULL DEFAULT '{}',
      final_decision_json TEXT NOT NULL DEFAULT '{}',
      intelligence_changed_decision INTEGER NOT NULL DEFAULT 0,
      decision_actually_executed INTEGER NOT NULL DEFAULT 0,
      resource_consumption_json TEXT NOT NULL DEFAULT '{}',
      observed_outcome TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',
      active_production_mode TEXT NOT NULL DEFAULT 'LEGACY',
      fallback_reason TEXT,
      provenance_class TEXT NOT NULL DEFAULT 'NOT_EXECUTED',
      channel_id TEXT NOT NULL,
      meeting_id TEXT,
      episode_id TEXT,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_deepseek_quota_reservations (
      usage_key TEXT PRIMARY KEY,
      requests_reserved INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS omega_deepseek_quota_daily (
      usage_key TEXT PRIMARY KEY,
      usage_date_utc TEXT NOT NULL,
      provider TEXT NOT NULL,
      requests_count INTEGER NOT NULL DEFAULT 0,
      error_429_count INTEGER NOT NULL DEFAULT 0,
      error_402_count INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      avg_latency_ms REAL NOT NULL DEFAULT 0,
      last_error_code TEXT,
      updated_at TEXT NOT NULL
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run();
  }
  return true;
}

/**
 * Strips secrets and blocks cross-channel context leakage before ANY provider call.
 */
export function sanitizeScopedReasoningContext(rawText, { channelId = '', maxChars = 56000, exemptRequestField = false } = {}) {
  const input = String(rawText || '');
  let sanitized = input;
  let redactedCount = 0;
  for (const rx of EXTRA_SECRET_PATTERNS) {
    const before = sanitized;
    sanitized = sanitized.replace(rx, () => {
      redactedCount += 1;
      return '[REDACTED_CREDENTIAL]';
    });
    if (before !== sanitized && redactedCount === 0) redactedCount = 1;
  }
  if (containsCredentialPattern(sanitized)) {
    throw new Error('DUAL_PRIVACY_CREDENTIAL_PATTERN_BLOCKED');
  }
  const cleanChannel = String(channelId || '').trim();
  // When Founder asks an operational question referencing a paused channel (e.g. AGT-12 asking about paused zozo_crew
  // while active channel is tamanina_space), still strictly guard all injected context/memories/assets while exempting the Founder's own "request" field.
  const scopeTextToCheck = (() => {
    if (!exemptRequestField) return sanitized;
    const reqIdx = sanitized.lastIndexOf(',"request":');
    return reqIdx > 0 ? sanitized.slice(0, reqIdx) : sanitized;
  })();
  const contamination = cleanChannel ? detectCrossChannelContamination(cleanChannel, scopeTextToCheck) : { contaminated: false };
  if (contamination.contaminated) {
    throw new Error(`DUAL_CROSS_CHANNEL_CONTEXT_BLOCKED:${contamination.reason || cleanChannel}`);
  }
  const clipped = sanitized.length > maxChars ? `${sanitized.slice(0, maxChars)}\n...[scoped-trimmed]` : sanitized;
  return {
    text: clipped,
    redacted_credentials_count: redactedCount,
    channel_id: cleanChannel || 'company_wide',
    contamination_checked: true,
    truncated: sanitized.length > maxChars,
  };
}

/**
 * Returns today's UTC date string (YYYY-MM-DD) for 00:00 UTC quota resets.
 */

export async function getDeepSeekDailyQuotaUsage(db, provider = 'sandbase', nowMs = Date.now(), env = {}) {
  const dateUtc = utcDateKey(nowMs);
  const cleanProvider = String(provider || 'sandbase').trim().toLowerCase();
  const limit = cleanProvider === 'sandbase'
    ? resolveSandBaseDailyFreeLimit(env)
    : DEEPSEEK_OPENROUTER_ACCOUNT_POLICY.daily_free_limit_under_10_usd_balance;
  if (!isDbAvailable(db)) {
    return {
      provider: cleanProvider,
      usage_date_utc: dateUtc,
      requests_count: 0,
      daily_limit: limit,
      remaining_estimate: limit,
      error_429_count: 0,
      error_402_count: 0,
      avg_latency_ms: 0,
    };
  }
  await ensureDualIntelligenceTables(db);
  const usageKey = `${dateUtc}:${cleanProvider}`;
  const row = await db.prepare('SELECT * FROM omega_deepseek_quota_daily WHERE usage_key = ?').bind(usageKey).first();
  const count = Number(row?.requests_count || 0);
  return {
    provider: cleanProvider,
    usage_date_utc: dateUtc,
    requests_count: count,
    daily_limit: limit,
    remaining_estimate: Math.max(0, limit - count),
    error_429_count: Number(row?.error_429_count || 0),
    error_402_count: Number(row?.error_402_count || 0),
    total_tokens: Number(row?.total_tokens || 0),
    avg_latency_ms: Number(row?.avg_latency_ms || 0),
    last_error_code: row?.last_error_code || null,
  };
}

/**
 * Records a completed or rejected DeepSeek free API call for UTC daily quota & latency monitoring.
 */
export async function recordDeepSeekQuotaTelemetry(db, {
  provider = 'sandbase',
  status = 200,
  tokens = 0,
  latencyMs = 0,
  errorCode = null,
  nowMs = Date.now(),
} = {}) {
  if (!isDbAvailable(db)) return null;
  await ensureDualIntelligenceTables(db);
  const dateUtc = utcDateKey(nowMs);
  const cleanProvider = String(provider || 'sandbase').trim().toLowerCase();
  const usageKey = `${dateUtc}:${cleanProvider}`;
  const is429 = Number(status) === 429 ? 1 : 0;
  const is402 = Number(status) === 402 ? 1 : 0;
  const countedReq = is429 || is402 ? 0 : 1;
  const nowIso = cairoNow().iso;
  const existing = await db.prepare('SELECT requests_count, avg_latency_ms FROM omega_deepseek_quota_daily WHERE usage_key = ?').bind(usageKey).first();
  const prevCount = Number(existing?.requests_count || 0);
  const prevAvg = Number(existing?.avg_latency_ms || 0);
  const nextCount = prevCount + countedReq;
  const nextAvg = countedReq && Number.isFinite(Number(latencyMs))
    ? Number((((prevAvg * prevCount) + Number(latencyMs)) / Math.max(1, nextCount)).toFixed(1))
    : prevAvg;

  await db.prepare(
    `INSERT INTO omega_deepseek_quota_daily
       (usage_key, usage_date_utc, provider, requests_count, error_429_count, error_402_count, total_tokens, avg_latency_ms, last_error_code, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(usage_key) DO UPDATE SET
       requests_count = omega_deepseek_quota_daily.requests_count + excluded.requests_count,
       error_429_count = omega_deepseek_quota_daily.error_429_count + excluded.error_429_count,
       error_402_count = omega_deepseek_quota_daily.error_402_count + excluded.error_402_count,
       total_tokens = omega_deepseek_quota_daily.total_tokens + excluded.total_tokens,
       avg_latency_ms = excluded.avg_latency_ms,
       last_error_code = COALESCE(excluded.last_error_code, omega_deepseek_quota_daily.last_error_code),
       updated_at = excluded.updated_at`
  ).bind(
    usageKey,
    dateUtc,
    cleanProvider,
    countedReq,
    is429,
    is402,
    Math.max(0, Number(tokens || 0)),
    nextAvg,
    errorCode ? String(errorCode).slice(0, 80) : null,
    nowIso
  ).run();
  return { usage_key: usageKey, requests_count: nextCount, avg_latency_ms: nextAvg };
}

/**
 * Verifies live DeepSeek V4.1 Flash (:free ONLY) availability, pricing ($0), privacy, and quota eligibility
 * for the selected qualified provider adapter ('sandbase' or 'openrouter').
 */

export async function healExpiredProviderCooldowns(db) {
  if (!db) return { ok: false, healed_count: 0 };
  await ensureDualIntelligenceTables(db);
  const nowIso = cairoNow().iso;
  const rows = (await db.prepare(
    `SELECT provider, cooldown_until FROM omega_provider_health WHERE status = 'COOLDOWN'`
  ).all().catch(() => ({ results: [] }))).results || [];
  const nowMs = Date.now();
  const healedProviders = [];
  for (const r of rows) {
    const cdMs = r.cooldown_until ? Date.parse(String(r.cooldown_until)) : NaN;
    if (!Number.isFinite(cdMs) || cdMs <= nowMs) {
      await db.prepare(
        `UPDATE omega_provider_health
           SET status = 'HEALTHY', cooldown_until = NULL, consecutive_failures = 0,
               last_error_code = NULL, last_error = NULL, updated_at = ?
         WHERE provider = ? AND status = 'COOLDOWN'`
      ).bind(nowIso, String(r.provider)).run().catch(() => {});
      healedProviders.push(String(r.provider));
    }
  }
  return { ok: true, healed_count: healedProviders.length, healed_providers: healedProviders };
}

export async function getProviderHealth(db, provider) {
  if (!isDbAvailable(db)) {
    return { provider, status: 'HEALTHY', cooldown_active: false, cooldown_until: null, consecutive_failures: 0 };
  }
  await ensureDualIntelligenceTables(db);
  const row = await db.prepare('SELECT * FROM omega_provider_health WHERE provider = ?').bind(String(provider)).first();
  if (!row) {
    return { provider, status: 'HEALTHY', cooldown_active: false, cooldown_until: null, consecutive_failures: 0 };
  }
  const cdMs = row.cooldown_until ? Date.parse(row.cooldown_until) : NaN;
  const active = row.status === 'COOLDOWN' && Number.isFinite(cdMs) && cdMs > Date.now();
  // Automatically heal expired stale COOLDOWN rows back to HEALTHY so old incidents never linger.
  if (row.status === 'COOLDOWN' && !active) {
    await db.prepare(
      `UPDATE omega_provider_health
         SET status = 'HEALTHY', cooldown_until = NULL, consecutive_failures = 0,
             last_error_code = NULL, last_error = NULL, updated_at = ?
       WHERE provider = ? AND status = 'COOLDOWN'
         AND (cooldown_until IS NULL OR julianday(cooldown_until) <= julianday('now'))`
    ).bind(cairoNow().iso, String(provider)).run().catch(() => {});
  }
  return {
    provider: row.provider,
    status: active ? 'COOLDOWN' : (row.status === 'COOLDOWN' ? 'HEALTHY' : row.status),
    cooldown_active: active,
    cooldown_until: active ? row.cooldown_until : null,
    consecutive_failures: active ? Number(row.consecutive_failures || 0) : 0,
    last_error_code: active ? (row.last_error_code || null) : null,
    last_error: active ? (row.last_error || null) : null,
    last_success_at: row.last_success_at || null,
  };
}

export async function markProviderCooldown(db, provider, {
  errorCode = 'HTTP_429',
  reason = 'quota_or_rate_limited',
  cooldownSeconds = 600,
} = {}) {
  const untilIso = new Date(Date.now() + Math.max(30, Number(cooldownSeconds || 600)) * 1000).toISOString();
  const nowIso = cairoNow().iso;
  if (!isDbAvailable(db)) {
    return { provider, status: 'COOLDOWN', cooldown_until: untilIso, last_error_code: errorCode };
  }
  await ensureDualIntelligenceTables(db);
  const written = await db.prepare(
    `INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, last_error, updated_at)
     VALUES (?, 'COOLDOWN', ?, 1, ?, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET
       status = 'COOLDOWN',
       cooldown_until = CASE WHEN julianday(omega_provider_health.cooldown_until) > julianday(excluded.cooldown_until)
         THEN omega_provider_health.cooldown_until ELSE excluded.cooldown_until END,
       consecutive_failures = omega_provider_health.consecutive_failures + 1,
       last_error_code = excluded.last_error_code,
       last_error = excluded.last_error,
       updated_at = excluded.updated_at`
  ).bind(String(provider), untilIso, String(errorCode), String(reason || '').slice(0, 400), nowIso).run();
  if (written?.success !== true || Number(written.meta?.changes) !== 1) {
    throw new Error('OMEGA_PROVIDER_COOLDOWN_NOT_PERSISTED');
  }
  return { provider, status: 'COOLDOWN', cooldown_until: untilIso, last_error_code: errorCode };
}

export async function recordSandBaseTransientFailure(db, {
  errorCode = 'SANDBASE_HTTP_503',
  reason = 'sandbase_transient_failure',
  threshold = 4,
  windowSeconds = 900,
  cooldownSeconds = 180,
  nowMs = Date.now(),
} = {}) {
  if (!isDbAvailable(db)) return { provider: 'sandbase', status: 'HEALTHY', cooldown_active: false };
  await ensureDualIntelligenceTables(db);
  const nowIso = cairoNow().iso;
  const untilIso = new Date(nowMs + Math.max(60, Number(cooldownSeconds || 180)) * 1000).toISOString();
  const row = await db.prepare('SELECT status, consecutive_failures, cooldown_until, updated_at FROM omega_provider_health WHERE provider = ?')
    .bind('sandbase').first().catch(() => null);
  const prevMs = parseCairoOrIsoTimestampMs(row?.updated_at);
  const elapsedMs = nowMs - prevMs;
  const withinWindow = Number.isFinite(prevMs) && elapsedMs >= -60000 && elapsedMs <= Math.max(60, Number(windowSeconds || 900)) * 1000;
  const existingCdMs = row?.cooldown_until ? Date.parse(String(row.cooldown_until)) : NaN;
  const existingCdActive = row?.status === 'COOLDOWN' && Number.isFinite(existingCdMs) && existingCdMs > nowMs;
  const nextFailures = withinWindow ? (Number(row?.consecutive_failures || 0) + 1) : 1;
  const tripCooldown = existingCdActive || nextFailures >= threshold;
  const nextStatus = tripCooldown ? 'COOLDOWN' : 'DEGRADED';
  const nextCooldown = existingCdActive
    ? (existingCdMs > Date.parse(untilIso) ? row.cooldown_until : untilIso)
    : (tripCooldown ? untilIso : null);
  const cleanReason = String(reason || '').slice(0, 400);
  for (const prov of ['sandbase', 'deepseek_free']) {
    await db.prepare(
      `INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, last_error, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider) DO UPDATE SET
         status = CASE WHEN omega_provider_health.status = 'COOLDOWN' AND julianday(omega_provider_health.cooldown_until) > julianday('now')
           THEN 'COOLDOWN' ELSE excluded.status END,
         cooldown_until = CASE WHEN omega_provider_health.status = 'COOLDOWN' AND julianday(omega_provider_health.cooldown_until) > julianday('now')
           AND (excluded.cooldown_until IS NULL OR julianday(omega_provider_health.cooldown_until) > julianday(excluded.cooldown_until))
           THEN omega_provider_health.cooldown_until ELSE excluded.cooldown_until END,
         consecutive_failures = excluded.consecutive_failures,
         last_error_code = excluded.last_error_code,
         last_error = excluded.last_error,
         updated_at = excluded.updated_at`
    ).bind(prov, nextStatus, nextCooldown, nextFailures, String(errorCode), cleanReason, nowIso).run().catch(() => {});
  }
  return { provider: 'sandbase', status: nextStatus, cooldown_active: tripCooldown, cooldown_until: nextCooldown, consecutive_failures: nextFailures };
}

export async function clearProviderCooldown(db, provider, { preserveActive = false } = {}) {
  const nowIso = cairoNow().iso;
  if (!isDbAvailable(db)) return { provider, status: 'HEALTHY', cooldown_active: false };
  await ensureDualIntelligenceTables(db);
  const write = await db.prepare(
    `INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, last_error, last_success_at, updated_at)
     VALUES (?, 'HEALTHY', NULL, 0, NULL, NULL, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET
       status = 'HEALTHY',
       cooldown_until = NULL,
       consecutive_failures = 0,
       last_error_code = NULL,
       last_error = NULL,
       last_success_at = excluded.last_success_at,
       updated_at = excluded.updated_at
     WHERE ? = 0 OR omega_provider_health.status <> 'COOLDOWN'
       OR julianday(omega_provider_health.cooldown_until) <= julianday('now')`
  ).bind(String(provider), nowIso, nowIso, preserveActive ? 1 : 0).run();
  if (preserveActive && write?.meta?.changes === 0) return getProviderHealth(db, provider);
  return { provider, status: 'HEALTHY', cooldown_active: false, last_success_at: nowIso };
}


export async function reserveSharedPublicSandBase(db, ctrl, { channelId, correlationId, idempotencyKey, arenaLimit, maxRpm = 20 }) {
  const day = utcDateKey(Date.now());
  const resId = uid('OMG-RES');
  const now = new Date().toISOString();
  const cat = OMEGA_SHARED_SANDBASE_CATEGORY;
  const rpmCap = Number.isSafeInteger(maxRpm) && maxRpm >= 1 ? Math.min(60, maxRpm) : 20;
  // Exact route for provider-enforced no-charge operations. Keep legacy rows;
  // this is an atomic, separate reservation with one stable action ID.
  const claimed = await db.prepare(
    `INSERT INTO omega_resource_reservations
     (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, lease_id, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, 1, NULL, 0, 0, 'RESERVED', ?, NULL, ?, ? FROM omega_control_state o
      WHERE o.id = 'global' AND o.kill_switch_active = 0 AND o.kill_epoch = ? AND date('now') = ?
        AND EXISTS (SELECT 1 FROM creator_channels c WHERE c.id = ? AND c.auto_pilot_enabled = 1)
        AND NOT EXISTS (SELECT 1 FROM omega_provider_health h WHERE h.provider IN ('sandbase','deepseek_free')
          AND julianday(h.cooldown_until) > julianday('now'))
        AND (?=0 OR NOT EXISTS (SELECT 1 FROM omega_resource_reservations busy
          WHERE busy.call_category=? AND busy.status='RESERVED' AND julianday(busy.created_at)>julianday('now','-5 minutes')))
        AND (? IS NULL OR ? > (SELECT COUNT(*) FROM omega_resource_reservations
          WHERE day_key = ? AND call_category = ? AND status IN ('RESERVED','RECONCILED')))
        AND ? > (SELECT COUNT(*) FROM omega_resource_reservations r WHERE r.call_category = ?
          AND r.status IN ('RESERVED','RECONCILED')
          AND julianday(r.created_at) > julianday('now', '-60 seconds'))
     ON CONFLICT(idempotency_key) DO NOTHING`
  ).bind(resId, `shared-sandbase:${idempotencyKey}`, day, channelId, cat, correlationId, now, now,
    ctrl.kill_epoch, day, channelId, Number(idempotencyKey.startsWith("public-workday:")), cat, arenaLimit ?? null, arenaLimit ?? null, day, cat, rpmCap, cat).run().catch(() => null);
  return claimed?.success === true && Number(claimed.meta?.changes) === 1 ? resId : null;
}


export async function claimTimedOutCouncil(db,{auditKey,channelId,councilDate,claim,maxAttempts=10}) {
  if (channelId!=='tamanina_space'||councilDate!==cairoNow().date||claim.status!=='FAILED') return null;
  const timeoutInfo = extractPriorCouncilTimeoutInfo(claim.response);
  if (!timeoutInfo?.trace_id) return null;
  const attemptsDone = Number(timeoutInfo.timeout_backup_attempts || 0);
  if (attemptsDone >= maxAttempts) return null;
  const nextAttempt = attemptsDone + 1;
  const now=cairoNow();
  const minPrevUpdatedCairo = cairoNow(new Date(Date.now() - 60000)).iso;
  const res = await db.prepare(`UPDATE omega_idempotency_keys AS k SET status='IN_PROGRESS',
    response_json=json_object('timeout_backup_attempts', ?, 'prior_timeout', json(response_json)), updated_at=?
    WHERE idempotency_key=? AND channel_id=? AND correlation_id=? AND status='FAILED'
    AND scope='public_youtube_council_decision'
    AND (?=1 OR k.updated_at<=?)
    AND EXISTS(SELECT 1 FROM omega_execution_traces t WHERE t.channel_id=k.channel_id AND t.correlation_id=k.correlation_id
      AND t.execution_id=?
      AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=0
      AND datetime(t.created_at)<=datetime('now','-2 minutes'))
    AND EXISTS(SELECT 1 FROM omega_resource_reservations r WHERE r.channel_id=k.channel_id AND r.correlation_id=k.correlation_id
      AND r.idempotency_key LIKE ? AND r.status='RECONCILED' AND r.units_actual=1 AND r.estimated_cost_usd=0)
    AND NOT EXISTS(SELECT 1 FROM creator_meetings WHERE id=?)
    AND NOT EXISTS(SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=?)
    AND NOT EXISTS(SELECT 1 FROM omega_tasks WHERE channel_id=k.channel_id AND correlation_id=k.correlation_id)
    AND EXISTS(SELECT 1 FROM omega_activation_state a JOIN omega_control_state o ON o.id=a.id
      JOIN creator_channels c ON c.id=k.channel_id WHERE a.id='global' AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND c.auto_pilot_enabled=1)
    RETURNING correlation_id`).bind(nextAttempt,now.iso,auditKey,channelId,claim.correlation_id,
      nextAttempt===1?1:0,minPrevUpdatedCairo,timeoutInfo.trace_id,
      'shared-sandbase:council-public:'+councilDate+'%','CMTG-PUB:'+channelId+':'+councilDate,
      'founder-live-workday:'+channelId+':'+councilDate).first().catch(() => null);
  return res?.correlation_id
    ? { correlation_id: res.correlation_id, root_trace_id: timeoutInfo.trace_id, timeout_backup_attempts: nextAttempt }
    : null;
}


export async function checkpointReasoningTask(db, {
  idempotencyKey = '',
  channelId = '',
  employeeId = 'AGT-10',
  capability = 'general_reasoning',
  prompt,
  systemPrompt = '',
  jsonMode = false,
  thinkingLevel = 'low',
  maxTokens = 2048,
  temperature = 0.45,
  correlationId = '',
  lastError = 'ALL_QUALIFIED_PROVIDERS_UNAVAILABLE',
  metadata = {},
} = {}) {
  const corr = correlationId || createCorrelationId('dual-chk');
  const canonEmp = getCanonicalEmployee(employeeId);
  const cleanChannel = String(channelId || '').trim() || 'company_wide';
  const cleanPrompt = sanitizeScopedReasoningContext(prompt, { channelId: cleanChannel });
  const cleanSystem = systemPrompt ? sanitizeScopedReasoningContext(systemPrompt, { channelId: cleanChannel, maxChars: 6000 }) : null;
  const promptHash = await sha256ShortHex(`${cleanChannel}|${canonEmp.id}|${capability}|${cleanPrompt.text}`);
  const idemKey = String(idempotencyKey || `chk:${cleanChannel}:${canonEmp.id}:${capability}:${promptHash}`).trim();
  const payload = {
    prompt: cleanPrompt.text,
    systemPrompt: cleanSystem?.text || '',
    jsonMode: Boolean(jsonMode),
    thinkingLevel: String(thinkingLevel || 'low'),
    maxTokens: Number(maxTokens || 2048),
    temperature: Number(temperature ?? 0.45),
    metadata: metadata && typeof metadata === 'object' ? metadata : {},
  };

  const failure = (status) => ({ checkpoint_id: null, idempotency_key: idemKey, status, persisted: false, correlation_id: corr });
  if (!isDbAvailable(db)) return failure('D1_DB_UNAVAILABLE');
  const readCheckpoint = () => db.prepare(
    'SELECT id, status FROM omega_reasoning_checkpoints WHERE idempotency_key = ?'
  ).bind(idemKey).first();
  const deduplicated = (row) => ({
    checkpoint_id: row.id, idempotency_key: idemKey, status: row.status,
    deduplicated: true, persisted: true, correlation_id: corr,
  });
  try {
    await ensureDualIntelligenceTables(db);
    const existing = await readCheckpoint();
    if (existing) return deduplicated(existing);
  } catch {
    return failure('CHECKPOINT_STORAGE_UNAVAILABLE');
  }

  const chkId = uid('OMG-CHK');
  const now = cairoNow().iso;
  try {
    const write = await db.prepare(
      `INSERT OR IGNORE INTO omega_reasoning_checkpoints
       (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'CHECKPOINTED_AWAITING_RESOURCES', ?, ?, ?, 1, ?, ?, ?)`
    ).bind(
      chkId,
      idemKey,
      cleanChannel,
      canonEmp.id,
      String(capability || 'general_reasoning'),
      promptHash,
      JSON.stringify(payload),
      corr,
      String(lastError || '').slice(0, 400),
      now,
      now,
    ).run();
    const saved = await readCheckpoint();
    if (write?.success !== true || !saved) return failure('CHECKPOINT_PERSISTENCE_UNVERIFIED');
    if (saved.id !== chkId) return deduplicated(saved);
  } catch {
    return failure('CHECKPOINT_STORAGE_UNAVAILABLE');
  }

  await publishOmegaEvent(db, {
    idempotencyKey: `evt-chk:${chkId}`,
    channelId: cleanChannel,
    eventType: 'OMEGA_REASONING_CHECKPOINTED',
    producer: 'omega_dual_intelligence',
    correlationId: corr,
    payload: {
      checkpoint_id: chkId,
      employee_id: canonEmp.id,
      capability,
      reason: lastError,
    },
  }).catch(() => {});

  return {
    checkpoint_id: chkId,
    idempotency_key: idemKey,
    status: 'CHECKPOINTED_AWAITING_RESOURCES',
    deduplicated: false,
    persisted: true,
    correlation_id: corr,
  };
}


export async function writeDualTrace(db, {
  executionId,
  employeeId,
  channelId,
  capability,
  provider,
  model,
  responseId,
  latencyMs,
  usage,
  failoverTriggered,
  geminiSkippedCooldown,
  provenanceClass,
  fallbackReason,
  operatingMode,
  correlationId,
  executed,
  llmCalls = 0,
  costUnverified = false,
  providerHttpStatus = null,
  routingTier = null,
  routingReason = null,
  escalatedFromDeepSeek = false,
}) {
  if (!isDbAvailable(db)) return null;
  await ensureDualIntelligenceTables(db);
  const now = new Date().toISOString();
  const persisted = await db.prepare(
    `INSERT INTO omega_execution_traces
     (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
      actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json,
      original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed,
      resource_consumption_json, observed_outcome, active_production_mode, fallback_reason, provenance_class,
      channel_id, correlation_id, created_at)
     VALUES (?, ?, 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK', ?, ?, '[]', '[]', '[]', '{}', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    executionId,
    employeeId,
    JSON.stringify(['omega_foundation', 'dual_gemini_deepseek_router', ...(routingTier ? [`complexity_router:${routingTier}`] : [])]),
    JSON.stringify({
      provider,
      model,
      response_id: responseId || null,
      provider_returned: Boolean(executed && responseId),
      ...(requestContext()?.shadow ? {shadow_test:true,request_id:requestContext().id}:{}),
      ...(Number.isInteger(providerHttpStatus) ? { provider_http_status: providerHttpStatus } : {}),
      failover_triggered: Boolean(failoverTriggered),
      gemini_skipped_cooldown: Boolean(geminiSkippedCooldown),
      capability,
      ...(routingTier ? { routing_tier: routingTier } : {}),
      ...(routingReason ? { routing_reason: routingReason } : {}),
      ...(escalatedFromDeepSeek ? { escalated_from_deepseek: true } : {}),
      strict_two_model_chain: provider!=='cloudflare_workers_ai' && !['orcarouter','runcrate','zai'].includes(provider),
      suppressed_fallbacks: DUAL_FORBIDDEN_FALLBACK_PROVIDERS.filter(p=>provider!=='cloudflare_workers_ai'||p!=='workers_ai'),
    }),
    JSON.stringify({ capability, failover_triggered: Boolean(failoverTriggered) }),
    // The router has a provider receipt only. The business operation is downstream.
    0,
    JSON.stringify({
      latency_ms: latencyMs,
      llm_calls: llmCalls,
      input_tokens: Number(usage?.input_tokens || 0),
      output_tokens: Number(usage?.output_tokens || 0),
      reasoning_tokens: Number(usage?.reasoning_tokens || 0),
      total_tokens: Number(usage?.total_tokens || 0),
      cost_usd: costUnverified
        ? null
        : (usage?.cost_usd === 0
            ? 0
            : (provider === 'sandbase_deepseek_paid_emergency'
                && typeof usage?.cost_usd === 'number' && Number.isFinite(usage.cost_usd)
                && usage.cost_usd >= 0 && usage.cost_usd <= 0.05
                || isApprovedPaidGrokReceipt(provider, usage)
                ? usage.cost_usd
                : null)),
    }),
    executed ? 'PENDING_OUTCOME' : 'NOT_EXECUTED',
    operatingMode,
    fallbackReason || null,
    provenanceClass,
    channelId || 'company_wide',
    correlationId,
    now,
  ).run().catch(() => null);
  return persisted?.success === true && Number(persisted.meta?.changes) === 1 ? executionId : null;
}

/**
 * Core Unified Dual Intelligence Router:
 *   Primary  : Qualified Gemini (`geminiOnly: true`)
 *   Secondary: DeepSeek V4.1 Flash 1017 `:free` via OpenRouter
 *   Wait     : NO Groq / Workers AI / OpenRouter Llama / Paid fallbacks inside this chain!
 *   Exhausted: Checkpoints task durably (`CHECKPOINTED_AWAITING_RESOURCES`) — zero hardcoded fallback text.
 */
