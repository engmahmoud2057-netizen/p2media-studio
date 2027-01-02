/**
 * P2Media R003 Stage 2 — Unified Versioned Provider Policy & Logical Attempt Budget (Pure Domain)
 * ===============================================================================================
 * Single authoritative policy catalog and per-logical-operation attempt/deadline/budget ledger
 * shared across Studio, Workday, Council, Telegram, and Recovery (R003 §4.1, P01-P10).
 *
 * Pure zero-I/O domain module (DIP compliant: zero D1, HTTP, SDK, or UI adapter imports).
 * Secrets/keys NEVER appear in this catalog; only credential-presence flags are inspected.
 */

import { DEFAULT_EMERGENCY_DAILY_CAP_USD, HARD_MAX_EMERGENCY_DAILY_CAP_USD } from './_domain/provider/emergency-spend-policy.js';

export const R003_PROVIDER_POLICY_VERSION = '2026.12.27-r003-v1';

export const R003_PROVIDER_CATALOG = Object.freeze([
  Object.freeze({
    route_id: 'sandbase_deepseek_free',
    provider: 'sandbase',
    model: 'deepseek/deepseek-v4.1-flash:free',
    origin: 'https://api.sandbase.ai',
    path: '/v1/chat/completions',
    method: 'POST',
    route_class: 'free',
    cost_class: 'zero',
    capabilities: Object.freeze(['text', 'json']),
    max_context_tokens: 131072,
    max_output_tokens: 8192,
    credential_env_key: 'SANDBASE_API_KEY',
    allowed_channels: Object.freeze(['*']),
    allowed_capabilities: Object.freeze(['*']),
  }),
  Object.freeze({
    route_id: 'google_gemini_primary_free',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    fallback_models: Object.freeze(['gemini-3.7-flash', 'gemini-3.6-flash']),
    origin: 'https://generativelanguage.googleapis.com',
    path_pattern: '^/v1beta/models/gemini-3\\.(?:[678]-flash|8-flash-tts):generateContent$',
    method: 'POST',
    route_class: 'free',
    cost_class: 'zero',
    capabilities: Object.freeze(['text', 'json', 'vision', 'tts']),
    max_context_tokens: 1000000,
    max_output_tokens: 8192,
    credential_env_key: 'GEMINI_API_KEY',
    allowed_channels: Object.freeze(['*']),
    allowed_capabilities: Object.freeze(['*']),
  }),
  Object.freeze({
    route_id: 'sandbase_deepseek_paid_emergency',
    provider: 'sandbase_paid',
    model: 'deepseek/deepseek-v4.1-flash',
    origin: 'https://api.sandbase.ai',
    path: '/v1/chat/completions',
    method: 'POST',
    route_class: 'paid_emergency',
    cost_class: 'capped_emergency_paid',
    max_daily_cap_usd: HARD_MAX_EMERGENCY_DAILY_CAP_USD,
    default_daily_cap_usd: DEFAULT_EMERGENCY_DAILY_CAP_USD,
    capabilities: Object.freeze(['text', 'json']),
    max_context_tokens: 131072,
    max_output_tokens: 8192,
    credential_env_key: 'SANDBASE_API_KEY',
    allowed_channels: Object.freeze(['tamanina_space']),
    allowed_capabilities: Object.freeze([
      'private_telegram_conversation',
      'telegram_executive_reasoning',
      'live_workday_council',
      'public_youtube_council_decision',
      'live_workday_task',
      'production_workday_episode_release',
      'production_workday_episode_review',
      'studio_final_av_qa',
    ]),
  }),
  Object.freeze({
    route_id: 'google_gemini_backup_free',
    provider: 'google_gemini_backup_free',
    model: 'gemini-3.8-flash',
    fallback_models: Object.freeze(['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen']),
    origin: 'https://generativelanguage.googleapis.com',
    path_pattern: '^/v1beta/models/(?:gemini-3\\.[678]-flash|gemini-4-hydrogen):generateContent$',
    method: 'POST',
    route_class: 'backup_free',
    cost_class: 'zero',
    capabilities: Object.freeze(['text', 'json', 'vision']),
    max_context_tokens: 1000000,
    max_output_tokens: 8192,
    credential_env_key: 'GEMINI_API_KEY_BACKUP',
    allowed_channels: Object.freeze(['tamanina_space']),
    allowed_capabilities: Object.freeze(['*']),
  }),
  Object.freeze({
    route_id: 'cloudflare_workers_ai_last_resort',
    provider: 'cloudflare_workers_ai',
    model: '@cf/openai/gpt-oss-120b',
    origin: 'binding://AI',
    path: '/run',
    method: 'BINDING',
    route_class: 'backup_free',
    cost_class: 'zero_neurons',
    capabilities: Object.freeze(['text', 'json']),
    max_context_tokens: 32768,
    max_output_tokens: 3072,
    credential_env_key: 'AI',
    allowed_channels: Object.freeze(['tamanina_space']),
    allowed_capabilities: Object.freeze(['*']),
  }),
]);

export const ENTRYPOINT_ROUTE_ORDER = Object.freeze({
  studio: Object.freeze(['sandbase_deepseek_free', 'sandbase_deepseek_paid_emergency', 'google_gemini_backup_free', 'cloudflare_workers_ai_last_resort']),
  workday: Object.freeze(['sandbase_deepseek_free', 'sandbase_deepseek_paid_emergency', 'google_gemini_backup_free', 'cloudflare_workers_ai_last_resort']),
  council: Object.freeze(['sandbase_deepseek_free', 'sandbase_deepseek_paid_emergency', 'google_gemini_backup_free', 'cloudflare_workers_ai_last_resort']),
  recovery: Object.freeze(['sandbase_deepseek_free', 'sandbase_deepseek_paid_emergency', 'google_gemini_backup_free', 'cloudflare_workers_ai_last_resort']),
  vision: Object.freeze(['google_gemini_primary_free', 'google_gemini_backup_free']),
});

const ROUTE_BY_ID = new Map(R003_PROVIDER_CATALOG.map((r) => [r.route_id, r]));

function isTruthyFlag(val) {
  const s = String(val ?? '').trim().toLowerCase();
  return val === true || s === 'true' || s === '1';
}

function hasCredential(env, key) {
  if (!env || !key) return false;
  if (key === 'AI') return Boolean(env.AI);
  if (key === 'GEMINI_API_KEY_BACKUP') {
    return Boolean(String(env.GEMINI_API_KEY_BACKUP || env.GEMINI_API_KEY_BACKUP_2 || '').trim());
  }
  return Boolean(String(env[key] || '').trim());
}

/**
 * Evaluates candidate routes in owner-approved order with explicit skip reasons.
 * Same authority across Studio, Workday, Council, and Recovery (P01-P05, P09).
 */
export function evaluateProviderCandidateRoutes({
  env = {},
  entrypoint = 'studio',
  capability = 'production_workday_episode_release',
  channelId = '',
  requiredCapabilities = ['text'],
  dailyPaidStatus = null,
  estimatedPaidUsd = 0.005,
  killSwitchActive = false,
  controlStateVerified = true,
  budgetReadOk = true,
  routeHealthMap = {},
  remainingDeadlineMs = 60000,
  nowMs = Date.now(),
} = {}) {
  const reqCaps = [...new Set((requiredCapabilities || ['text']).map((c) => String(c).toLowerCase()))];
  const cleanChannel = String(channelId || '').trim();
  const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  const isPreviewIsolated = isTruthyFlag(env?.P2MEDIA_PREVIEW_ISOLATED);
  const geminiVisionOnly = isTruthyFlag(env?.P2MEDIA_GEMINI_VISION_ONLY);
  const strictStrongOnly = isTruthyFlag(env?.P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY);
  const paidEnabled = isTruthyFlag(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED);
  const workersAiEnabled = isTruthyFlag(env?.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED);

  const order = ENTRYPOINT_ROUTE_ORDER[entrypoint] || ENTRYPOINT_ROUTE_ORDER.studio;
  const eligible = [];
  const skipped = [];

  if (killSwitchActive === true) {
    return {
      policy_version: R003_PROVIDER_POLICY_VERSION,
      entrypoint,
      allowed: false,
      deny_reason: 'OMEGA_KILL_SWITCH_ACTIVE',
      eligible: [],
      skipped: order.map((route_id) => ({ route_id, reason: 'OMEGA_KILL_SWITCH_ACTIVE' })),
    };
  }
  if (controlStateVerified !== true) {
    return {
      policy_version: R003_PROVIDER_POLICY_VERSION,
      entrypoint,
      allowed: false,
      deny_reason: 'CONTROL_STATE_UNVERIFIED',
      eligible: [],
      skipped: order.map((route_id) => ({ route_id, reason: 'CONTROL_STATE_UNVERIFIED' })),
    };
  }
  if (!cleanChannel) {
    return {
      policy_version: R003_PROVIDER_POLICY_VERSION,
      entrypoint,
      allowed: false,
      deny_reason: 'MISSING_CHANNEL_SCOPE',
      eligible: [],
      skipped: order.map((route_id) => ({ route_id, reason: 'MISSING_CHANNEL_SCOPE' })),
    };
  }

  for (const routeId of order) {
    const route = ROUTE_BY_ID.get(routeId);
    if (!route) continue;

    // 1) Credential check
    if (!hasCredential(env, route.credential_env_key)) {
      skipped.push({ route_id: routeId, reason: 'MISSING_CREDENTIALS' });
      continue;
    }

    // 2) Channel grant check
    if (!route.allowed_channels.includes('*') && !route.allowed_channels.includes(cleanChannel)) {
      skipped.push({ route_id: routeId, reason: 'CHANNEL_GRANT_DENIED' });
      continue;
    }

    // 3) Capability grant check
    if (!route.allowed_capabilities.includes('*') && !route.allowed_capabilities.includes(capability)) {
      skipped.push({ route_id: routeId, reason: 'CAPABILITY_GRANT_DENIED' });
      continue;
    }

    // 4) LSP model capability match check (P03)
    const missingCaps = reqCaps.filter((c) => !route.capabilities.includes(c));
    if (missingCaps.length > 0) {
      skipped.push({ route_id: routeId, reason: `CAPABILITY_MISMATCH:${missingCaps.join(',')}` });
      continue;
    }

    // 5) Policy-specific exclusions
    if (routeId === 'google_gemini_primary_free' && geminiVisionOnly && !reqCaps.includes('vision') && !reqCaps.includes('tts')) {
      skipped.push({ route_id: routeId, reason: 'GEMINI_VISION_ONLY_EXCLUDED' });
      continue;
    }
    if (routeId === 'cloudflare_workers_ai_last_resort' && (strictStrongOnly || !workersAiEnabled)) {
      skipped.push({ route_id: routeId, reason: strictStrongOnly ? 'STRICT_STRONG_PROVIDERS_ONLY' : 'WORKERS_AI_DISABLED' });
      continue;
    }
    if (route.route_class === 'paid_emergency') {
      if (!isProd || isPreviewIsolated || !paidEnabled) {
        skipped.push({ route_id: routeId, reason: 'PAID_EMERGENCY_NOT_ENABLED' });
        continue;
      }
      if (!budgetReadOk || !dailyPaidStatus) {
        skipped.push({ route_id: routeId, reason: 'PAID_BUDGET_UNVERIFIED' });
        continue;
      }
      const cap = Math.min(route.max_daily_cap_usd, Number(dailyPaidStatus.cap_usd || route.default_daily_cap_usd));
      const spent = Number(dailyPaidStatus.spent_usd || 0);
      if (spent + Number(estimatedPaidUsd || 0) > cap) {
        skipped.push({ route_id: routeId, reason: 'PAID_DAILY_CAP_EXHAUSTED' });
        continue;
      }
    }

    // 6) Cooldown / circuit breaker / Retry-After within deadline (P04)
    const health = routeHealthMap?.[routeId] || null;
    if (health?.circuit_open === true) {
      skipped.push({ route_id: routeId, reason: `CIRCUIT_OPEN:${health.failure_class || 'PROVIDER_FAILURE'}` });
      continue;
    }
    if (health?.cooldown_until_ms && health.cooldown_until_ms > nowMs) {
      const waitMs = health.cooldown_until_ms - nowMs;
      skipped.push({
        route_id: routeId,
        reason: waitMs >= remainingDeadlineMs ? 'COOLDOWN_EXCEEDS_DEADLINE' : 'ROUTE_COOLDOWN_ACTIVE',
        retry_after_ms: waitMs,
      });
      continue;
    }

    // 7) Deadline sufficiency check
    if (remainingDeadlineMs < 4500) {
      skipped.push({ route_id: routeId, reason: 'DEADLINE_EXHAUSTED' });
      continue;
    }

    eligible.push({
      policy_version: R003_PROVIDER_POLICY_VERSION,
      route_id: route.route_id,
      provider: route.provider,
      model: route.model,
      fallback_models: route.fallback_models || [],
      origin: route.origin,
      path: route.path || null,
      path_pattern: route.path_pattern || null,
      method: route.method,
      route_class: route.route_class,
      cost_class: route.cost_class,
      capabilities: route.capabilities,
      channel_id: cleanChannel,
      capability,
    });
  }

  return {
    policy_version: R003_PROVIDER_POLICY_VERSION,
    entrypoint,
    allowed: eligible.length > 0,
    deny_reason: eligible.length > 0 ? null : 'ALL_ELIGIBLE_ROUTES_UNAVAILABLE',
    eligible,
    skipped,
  };
}

/**
 * Egress-boundary dispatch permit validator (P03):
 * Proves the outbound URL origin, path, HTTP method, model, and required capabilities
 * strictly match the policy-issued dispatch permit. Never guesses a model.
 */
export function validateDispatchPermit({
  permit,
  url,
  method = 'POST',
  model = '',
  requiredCapabilities = ['text'],
} = {}) {
  if (!permit || typeof permit !== 'object') {
    return { ok: false, reason: 'DISPATCH_PERMIT_MISSING' };
  }
  if (permit.method === 'BINDING') {
    return { ok: true, route_id: permit.route_id, route_class: permit.route_class };
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'INVALID_EGRESS_URL' };
  }
  if (parsed.origin !== permit.origin) {
    return { ok: false, reason: `ORIGIN_MISMATCH:${parsed.origin}` };
  }
  if (String(method).toUpperCase() !== permit.method) {
    return { ok: false, reason: `METHOD_MISMATCH:${method}` };
  }
  if (permit.path && parsed.pathname !== permit.path) {
    return { ok: false, reason: `PATH_MISMATCH:${parsed.pathname}` };
  }
  if (permit.path_pattern && !new RegExp(permit.path_pattern).test(parsed.pathname)) {
    return { ok: false, reason: `PATH_PATTERN_MISMATCH:${parsed.pathname}` };
  }
  const allowedModels = new Set([permit.model, ...(permit.fallback_models || [])]);
  if (!model || !allowedModels.has(model)) {
    return { ok: false, reason: `MODEL_MISMATCH:${String(model || 'missing')}` };
  }
  const missingCaps = (requiredCapabilities || []).filter((c) => !permit.capabilities.includes(c));
  if (missingCaps.length > 0) {
    return { ok: false, reason: `CAPABILITY_MISMATCH:${missingCaps.join(',')}` };
  }
  return { ok: true, route_id: permit.route_id, route_class: permit.route_class };
}

/**
 * Parses HTTP Retry-After header bounded within the remaining logical operation deadline (P04).
 */
export function computeBoundedRetryAfterMs(retryAfterHeader, { remainingDeadlineMs = 60000, nowMs = Date.now(), maxBackoffMs = 720000 } = {}) {
  let rawMs = 60000;
  const raw = String(retryAfterHeader ?? '').trim();
  if (/^\d+$/.test(raw)) {
    rawMs = Number(raw) * 1000;
  } else if (raw) {
    const ts = Date.parse(raw);
    if (Number.isFinite(ts)) rawMs = Math.max(1000, ts - nowMs);
  }
  const bounded = Math.min(maxBackoffMs, Math.max(1000, rawMs));
  return {
    retry_after_ms: bounded,
    fits_within_deadline: bounded < Math.max(0, remainingDeadlineMs - 4500),
  };
}

/**
 * Shared per-logical-operation attempt, deadline & cost ledger (P10).
 * Passed across nested retry, provider fallback, resume, and review so nested layers
 * NEVER exceed the logical operation's total attempt or paid-call budget.
 */
export function createLogicalOperationBudget({
  operationId,
  maxTotalAttempts = 4,
  maxPaidAttempts = 1,
  deadlineMs,
  nowFn = () => Date.now(),
} = {}) {
  const attempts = [];
  let paidCount = 0;
  const effectiveDeadline = Number.isFinite(deadlineMs) ? deadlineMs : (nowFn() + 95000);

  return {
    operation_id: String(operationId || 'op-unknown'),
    remainingDeadlineMs: () => Math.max(0, effectiveDeadline - nowFn()),
    attemptsUsed: () => attempts.length,
    paidAttemptsUsed: () => paidCount,
    history: () => attempts.map((a) => ({ ...a })),
    reserveAttempt({ stage = 'primary', routeId = '', routeClass = 'free' } = {}) {
      const remMs = Math.max(0, effectiveDeadline - nowFn());
      if (remMs < 4500) {
        return { allowed: false, reason: 'LOGICAL_DEADLINE_EXHAUSTED', remaining_ms: remMs };
      }
      if (attempts.length >= maxTotalAttempts) {
        return { allowed: false, reason: 'LOGICAL_ATTEMPT_BUDGET_EXHAUSTED', attempts_used: attempts.length, max_total_attempts: maxTotalAttempts };
      }
      if (routeClass === 'paid_emergency' && paidCount >= maxPaidAttempts) {
        return { allowed: false, reason: 'LOGICAL_PAID_ATTEMPT_BUDGET_EXHAUSTED', paid_used: paidCount, max_paid_attempts: maxPaidAttempts };
      }
      const index = attempts.length + 1;
      const entry = { index, stage, route_id: routeId, route_class: routeClass, started_at_ms: nowFn(), outcome: 'IN_FLIGHT' };
      attempts.push(entry);
      if (routeClass === 'paid_emergency') paidCount += 1;
      return { allowed: true, attempt_index: index, remaining_ms: remMs };
    },
    settleAttempt(attemptIndex, { outcome = 'COMPLETED', errorCode = null, costUsd = null, costStatus = 'COST_UNREPORTED' } = {}) {
      const target = attempts.find((a) => a.index === attemptIndex);
      if (!target) return false;
      target.outcome = outcome;
      target.error_code = errorCode;
      target.cost_usd = costUsd;
      target.cost_status = costStatus;
      target.settled_at_ms = nowFn();
      return true;
    },
  };
}

/**
 * Classifies a multi-step provider failure chain without collapsing storage/fence/billing
 * failures back to an earlier 503 (P01, P08).
 */
export function classifyProviderFailureChain(events = []) {
  const chain = Array.isArray(events) ? events.filter(Boolean) : [];
  const terminalPriority = [
    'REVISION_FENCE_LOST',
    'OMEGA_KILL_SWITCH_ACTIVE',
    'EMERGENCY_CONTROL_STATE_UNVERIFIED',
    'EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED',
    'DUAL_TRACE_PERSISTENCE_REQUIRED',
    'DUAL_BUDGET_RECONCILIATION_REQUIRED',
    'EMERGENCY_PAID_OUTCOME_UNKNOWN',
    'BILLING_BLOCKED',
    'PROVIDER_HTTP_402',
  ];
  for (const code of terminalPriority) {
    const match = chain.find((e) => e.code === code);
    if (match) {
      return {
        primary_code: code,
        retryable: false,
        cause_chain: chain,
      };
    }
  }
  const last = chain[chain.length - 1] || { code: 'ALL_ELIGIBLE_ROUTES_UNAVAILABLE' };
  const retryable = /^(?:PROVIDER_HTTP_(?:429|503|504)|SANDBASE_HTTP_(?:429|503|504)|ALL_ELIGIBLE_ROUTES_UNAVAILABLE|LLM_CALL_TIMEOUT)$/.test(String(last.code || ''));
  return {
    primary_code: String(last.code || 'ALL_ELIGIBLE_ROUTES_UNAVAILABLE'),
    retryable,
    cause_chain: chain,
  };
}
