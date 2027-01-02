/**
 * P2Media Clean Architecture — Dual Intelligence Pure Routing & Cost Policies (Domain)
 * ====================================================================================
 * 100% pure zero-I/O domain constants, model qualification rules, budget timeout math
 * (preserving the dad65aa 45-second Studio window), and recovery classifiers.
 */

export const DUAL_INTELLIGENCE_MODES = Object.freeze({
  DISABLED: 'disabled',
  SHADOW_PREFLIGHT: 'shadow_preflight',
  ACTIVE: 'active',
});

export const DEEPSEEK_FREE_MODEL_ID = 'deepseek/deepseek-v4.1-flash-1017:free';
export const DEEPSEEK_PAID_MODEL_ID = 'deepseek/deepseek-v4.1-flash-1017';
export const DEEPSEEK_OPENROUTER_ENDPOINTS_URL =
  'https://openrouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-1017:free/endpoints';
export const DEEPSEEK_OPENROUTER_CHAT_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DEEPSEEK_SANDBASE_FREE_MODEL_ID = 'deepseek/deepseek-v4.1-flash:free';
export const DEEPSEEK_SANDBASE_PAID_MODEL_ID = 'deepseek/deepseek-v4.1-flash';
export const DEEPSEEK_SANDBASE_ECONOMY_MODEL_ID = 'deepseek/deepseek-v4.1-flash-economy';
export const DEEPSEEK_SANDBASE_MODELS_URL = 'https://api.sandbase.ai/v1/models';
export const DEEPSEEK_SANDBASE_CHAT_URL = 'https://api.sandbase.ai/v1/chat/completions';

export const SANDBASE_ACCOUNT_HISTORY_URL = 'https://api.sandbase.ai/v1/account/history';
export const SANDBASE_ACCOUNT_BALANCE_URL = 'https://api.sandbase.ai/v1/account/balance';
export const SANDBASE_VERIFIED_FREE_MODEL_CACHE = new Map();
export const SANDBASE_MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

export function parseExactZeroCost(value) {
  if (typeof value === 'number') return value === 0 ? 'ZERO' : 'NONZERO_OR_INVALID';
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return 'UNVERIFIED';
  return /^0+(?:\.0+)?$/.test(value) ? 'ZERO' : 'NONZERO_OR_INVALID';
}


export const DEEPSEEK_ORCAROUTER_PUBLIC_PACKAGE_URL = 'https://www.orcarouter.ai/api/free-package/public';
export const DEEPSEEK_ORCAROUTER_ENDPOINTS_URL = 'https://www.orcarouter.ai/api/v1/models/deepseek/deepseek-v4.1-flash-free/endpoints';
export const DEEPSEEK_OFFICIAL_RELEASES_URL = 'https://api-docs.deepseek.com/updates';

export const publicAlternates=Object.freeze(['deepseek/deepseek-v4.1-flash-1214:free','z-ai/glm-5.3-flash:free']);
export const alternateModel=Symbol('public free route');
export const ALLOWED_FREE_DEEPSEEK_MODEL_IDS = Object.freeze([
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_FREE_MODEL_ID,...publicAlternates,
]);
export const ALLOWED_FREE_DEEPSEEK_SET = new Set(ALLOWED_FREE_DEEPSEEK_MODEL_IDS);

export const DEEPSEEK_SANDBASE_ACCOUNT_POLICY = Object.freeze({
  provider: 'sandbase',
  operator: 'AXIOMCLOUD PTE. LTD., Singapore',
  tier: 'silver',
  model_id: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  paid_model_id_blocked: DEEPSEEK_SANDBASE_PAID_MODEL_ID,
  license: 'MIT',
  commercial_use_allowed: true,
  default_prompt_logging: null,
  live_console_note: 'Retention depends on the exact route and agreement.',
  upstream_zdr_guarantee: false,
  requires_client_context_scoping: true,
  no_credit_card_required: true,
  api_key_spend_cap_usd: 0.000001,
  daily_free_limit_bronze: 200,
  daily_free_limit_silver: 2000,
  production_emergency_reserve_silver: 40,
  arena_daily_free_allocation_silver: 1960,
  rate_limit_rpm_free_console: 60,
  rate_limit_rpm_free_docs: 60,
  rate_limit_rpm_free_silver: 60,
  safe_rpm_guard_silver: 55,
  max_concurrency_bronze: 2,
  max_concurrency_silver: 10,
  context_length: 1048576,
  max_completion_tokens: 384000,
});

export function isSandBaseSilverTier(env = {}) {
  const raw = String(env?.P2MEDIA_SANDBASE_ACCOUNT_TIER || '').trim().toLowerCase();
  if (raw === 'bronze') return false;
  return raw === 'silver' || env?.P2MEDIA_SANDBASE_SILVER_VERIFIED === 'true';
}

export function resolveSandBaseDailyFreeLimit(env = {}) {
  return isSandBaseSilverTier(env)
    ? DEEPSEEK_SANDBASE_ACCOUNT_POLICY.daily_free_limit_silver
    : DEEPSEEK_SANDBASE_ACCOUNT_POLICY.daily_free_limit_bronze;
}

export function matchesQualifiedGeminiModel(returnedModel, allowedModels) {
  const clean = String(returnedModel || '').trim().replace(/^models\//i, '');
  if (!clean) return false;
  const list = Array.isArray(allowedModels) ? allowedModels : [allowedModels];
  return list.some((allowed) => {
    const base = String(allowed || '').trim().replace(/^models\//i, '');
    if (!base) return false;
    if (clean === base) return true;
    if (!clean.startsWith(`${base}-`)) return false;
    const suffix = clean.slice(base.length + 1);
    return /^(?:\d{3,}|preview(?:-[0-9-]+)?|exp(?:-[0-9-]+)?)$/.test(suffix);
  });
}

export const DEEPSEEK_OPENROUTER_ACCOUNT_POLICY = Object.freeze({
  provider: 'openrouter',
  model_id: DEEPSEEK_FREE_MODEL_ID,
  paid_model_id_blocked: DEEPSEEK_PAID_MODEL_ID,
  license: 'MIT',
  commercial_use_allowed: true,
  default_prompt_logging: false,
  daily_free_limit_under_10_usd_balance: 50,
  daily_free_limit_at_least_10_usd_balance: 1000,
  rate_limit_rpm_free: 20,
  privacy_enforced_payload: Object.freeze({
    allow_fallbacks: false,
    data_collection: 'deny',
    require_parameters: true,
  }),
});

export const FREE_DEEPSEEK_PROVIDER_ADAPTERS = Object.freeze({
  sandbase: DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
  openrouter: DEEPSEEK_OPENROUTER_ACCOUNT_POLICY,
});

export const DUAL_FORBIDDEN_FALLBACK_PROVIDERS = Object.freeze([
  'groq',
  'workers_ai',
  'openrouter_llama_free',
  'deepseek_paid',
]);

export const EXTRA_SECRET_PATTERNS = [
  /sk-or-v1-[0-9a-zA-Z]{20,}/g,
  /gsk_[0-9a-zA-Z]{20,}/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /ya29\.[0-9A-Za-z_-]{15,}/g,
  /1\/\/[0-9A-Za-z_-]{20,}/g,
  /GOCSPX-[0-9A-Za-z_-]{10,}/g,
  /ghp_[0-9A-Za-z]{20,}/g,
  /hf_[0-9A-Za-z]{20,}/g,
  /sk-[0-9A-Za-z]{20,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:client_secret|refresh_token|access_token|api_key|sandbase_api_key|orcarouter_api_key|openrouter_api_key|gemini_api_key|groq_api_key|studio_bridge_key|password)\s*[:=]\s*['"]?[A-Za-z0-9_./-]{6,}/gi,
];

export function isDbAvailable(db) {
  return Boolean(db && typeof db.prepare === 'function');
}

export async function sha256ShortHex(input) {
  const bytes = new TextEncoder().encode(String(input || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// Match the qualified Telegram account exactly, without inheriting unrelated
// channel credentials or an unconfirmed company-wide billing account.
export function resolveTelegramFreeGeminiApiKey(env = {}) {
  const dedicated = String(env?.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY || '').trim();
  if (dedicated) return dedicated;
  return String(env?.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER || '').trim().toLowerCase() === 'true'
    ? String(env?.GEMINI_API_KEY || '').trim() : '';
}

// Studio uses this production key on the confirmed free project. Reserve one
// actual request, not a fictional balance. Only Google determines availability.

export const PRIVATE_TELEGRAM_MAX_OUTPUT_TOKENS = 8192;
export const privateTelegramHealthKey = env => (env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY?.trim()
  && (env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_TRUST || env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT))
  ? 'gemini_private_telegram' : 'gemini_public_audience';


export function isFounderAuthorizedSandBaseFallback(env = {}) {
  return sharedSandBaseOpsEnabled(env)
    && String(env?.P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED || '').trim().toLowerCase() === 'true';
}

// Institution-Wide Cognitive Quality Policy:
// 1. gemini-3.8-flash -> 2. gemini-3.7-flash -> 3. gemini-3.6-flash -> 4. SandBase DeepSeek V4.1 Flash Free.
// Separates model-specific cooldowns from shared provider quota, uses independent atomic
// 1-unit reservations per attempt, and never downgrades below DeepSeek.

export function resolveDualIntelligenceMode(env = {}) {
  const raw = String(env?.P2MEDIA_DUAL_INTELLIGENCE_MODE || '').trim().toLowerCase();
  if (raw === DUAL_INTELLIGENCE_MODES.ACTIVE) return DUAL_INTELLIGENCE_MODES.ACTIVE;
  if (raw === DUAL_INTELLIGENCE_MODES.SHADOW_PREFLIGHT) return DUAL_INTELLIGENCE_MODES.SHADOW_PREFLIGHT;
  return DUAL_INTELLIGENCE_MODES.DISABLED;
}

/**
 * Resolves which qualified free DeepSeek provider adapter to inspect/call.
 * Preserves `'openrouter'` when only `OPENROUTER_API_KEY` (or legacy `{}` test env) is supplied,
 * and selects `'sandbase'` when configured via `P2MEDIA_DEEPSEEK_PROVIDER='sandbase'` or `SANDBASE_API_KEY`.
 */
export function resolveDeepSeekProvider(env = {}, { provider = null } = {}) {
  const explicit = String(provider || env?.P2MEDIA_DEEPSEEK_PROVIDER || '').trim().toLowerCase();
  if (explicit === 'sandbase' || explicit === 'openrouter') return explicit;
  if (String(env?.SANDBASE_API_KEY || '').trim()) return 'sandbase';
  return 'openrouter';
}

/**
 * Hard zero-spend verifier: ONLY whitelisted `:free` IDs with $0.00 prompt/completion/request pricing are permitted.
 */
export function assertZeroCostDeepSeekModel(modelId = '', pricing = null) {
  const cleanId = String(modelId || '').trim();
  if (!cleanId || !ALLOWED_FREE_DEEPSEEK_SET.has(cleanId) || !cleanId.endsWith(':free')) {
    throw new Error(`DEEPSEEK_PAID_ROUTE_BLOCKED: disallowed model identifier "${cleanId}"`);
  }
  if (pricing && typeof pricing === 'object') {
    for (const [field, val] of Object.entries(pricing)) {
      if (val === null || val === undefined || val === '') continue;
      const num = Number(val);
      if (!Number.isFinite(num) || num > 0) {
        throw new Error(`DEEPSEEK_PAID_ROUTE_BLOCKED: non-zero pricing ${field}=${val}`);
      }
    }
  }
  return true;
}


export function utcDateKey(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/**
 * Reads today's UTC DeepSeek free usage metrics for quota-exhaustion and latency monitoring.
 */

export const sharedPublicOperationsToken = Object.freeze({});
export const sharedSandBaseOpsEnabled = env =>
  env?.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS === 'verified-no-charge-429'
  && resolveDeepSeekProvider(env) === 'sandbase';


export const COUNCIL_RECOVERY_SCOPE = 'public_youtube_council_decision';
// Only the observed 11 December incident is enabled by default. Store a
// digest, not the account's raw receipt identifier, in public source.
export const OBSERVED_COUNCIL_INCIDENT = Object.freeze({
  day: '2026-12-11', receiptSha256: 'c3329a25d856083667f7b426bd8ac0d28418010da73fa2c536542dab34241c07',
  promptTokens: 356,
});
export const OBSERVED_COUNCIL_FOLLOWUP = Object.freeze({
  day: '2026-12-11', receiptSha256: 'edcf909efb5701267c6419d23efaddf5666c2434a16790d9fc02938ca52d6426',
  promptTokens: 356, completionTokens: 3534,
});
export const COUNCIL_RECEIPT_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function classifyAuthorizedCouncilRecovery(env, councilDate, receiptId) {
  if (!COUNCIL_RECEIPT_UUID.test(receiptId || '')) return null;
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(receiptId.toLowerCase())))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (digest === OBSERVED_COUNCIL_FOLLOWUP.receiptSha256) {
    return councilDate === OBSERVED_COUNCIL_FOLLOWUP.day ? 'followup' : null;
  }
  const override = String(env.P2MEDIA_COUNCIL_RECOVERY_RECEIPT_SHA256 || '').trim();
  const allowedHash = /^[a-f0-9]{64}$/.test(override) ? override
    : councilDate === OBSERVED_COUNCIL_INCIDENT.day ? OBSERVED_COUNCIL_INCIDENT.receiptSha256 : null;
  return allowedHash === digest ? 'first' : null;
}

export async function isAuthorizedCouncilRecoveryReceipt(env, councilDate, receiptId) {
  return Boolean(await classifyAuthorizedCouncilRecovery(env, councilDate, receiptId));
}

/** Server-only entry: no arbitrary text, Telegram context, tools, or private facts. */
export const PUBLIC_WORKDAY_READ_TOOLS = Object.freeze({
  public_trends: 'Current Egypt YouTube sample of cumulative public views. No titles, audience segments or trend velocity.',
  public_channel_views: 'Latest public cumulative views and publication ages for this channel. No private analytics, CTR or retention.',
});


export function rejectedRequestReason(raw) {
  let err;
  try { const data = JSON.parse(raw); err = data?.error ?? data; } catch { err = raw; }
  const msg = String(err?.message ?? (typeof err === 'string' ? err : '')).toLowerCase();
  const fields = ['reasoning_effort', 'response_format', 'temperature', 'max_tokens', 'tool_choice',
    'tools', 'messages', 'model', 'thinking', 'reasoning', 'role', 'schema'];
  const path=String(err?.param || err?.path || '').toLowerCase();
  const safePath=/^(messages|tools)\[\d{1,3}\]\.(role|content|function|type)$/.test(path)?path:null;
  const field = safePath || fields.find(k => k === err?.param) || fields.find(k => new RegExp('\\b' + k + '\\b').test(msg));
  const kind = /context.length|context.window|too many tokens/.test(msg) ? 'CONTEXT_LIMIT'
    : /unsupported|not supported|not allowed|unknown parameter/.test(msg) ? 'UNSUPPORTED'
    : /invalid|must be|expected/.test(msg) ? 'INVALID' : 'REJECTED';
  return kind + '_' + (field || 'request').toUpperCase();
}

export function isTransientText(result){
  const f=result?.deepseek_failure;
  return !result?.ok && result?.status==='DUAL_PROVIDERS_UNAVAILABLE' && f && !result.provider_response
    && !f.rejected_provider_receipt && !f.reconcile_before_retry &&
    (/^SANDBASE_HTTP_(429|408|5\d\d)$/.test(f.error_code) || ['SANDBASE_OVERLOADED','SANDBASE_TIMEOUT'].includes(f.error_code));
}
export const BACKUP_GEMINI_EMERGENCY_MODELS = Object.freeze([
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
]);


export function computePaidProbeTimeoutMs(liveCtx, {
  hasBackupGemini = false,
  strictStrongOnly = false,
  baseCapMs = 22000,
  nonStrictCapMs = 14000,
  reserveForBackupMs = 24000,
  minProbeMs = 10000,
  minBackupMs = reserveForBackupMs + 2000 - minProbeMs,
} = {}) {
  if (!hasBackupGemini) return null;
  const desiredCap = strictStrongOnly ? baseCapMs : nonStrictCapMs;
  if (!liveCtx || !Number.isFinite(liveCtx.start)) return desiredCap;
  const remMs = 104000 - (Date.now() - liveCtx.start);
  // Either the paid call gets a window it can finish in, or it is not dispatched: a cut call still reserves its cost.
  if (remMs < minProbeMs + minBackupMs) return 0;
  return Math.min(desiredCap, Math.max(minProbeMs, remMs - reserveForBackupMs));
}

export const PRIVATE_TELEGRAM_CAPABILITIES = Object.freeze([
  'private_telegram_conversation',
  'telegram_executive_reasoning',
]);
const PRIVATE_TELEGRAM_CAPABILITY_SET = new Set(PRIVATE_TELEGRAM_CAPABILITIES);
export const STUDIO_FALLBACK_CAPABILITIES = Object.freeze([
  'production_workday_episode_release',
  'production_workday_episode_review',
  'longform_mini_council_pitch',
  'longform_mini_council_khalid_veto',
]);
export const STUDIO_FALLBACK_CAPABILITY_SET = new Set(STUDIO_FALLBACK_CAPABILITIES);
export const PACED_WORKDAY_CAPABILITIES = Object.freeze([
  'live_workday_council',
  'live_workday_task',
  'live_workday_worker',
  'longform_mini_council_pitch',
  'longform_mini_council_khalid_veto',
]);
const PACED_WORKDAY_CAPABILITY_SET = new Set(PACED_WORKDAY_CAPABILITIES);
const FAST_BACKUP_GEMINI_MODELS = Object.freeze([
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
]);

function buildInterleavedFastAttempts(keyCount) {
  const attempts = [];
  if (keyCount >= 2) {
    attempts.push(
      { keyIndex: 0, model: 'gemini-3.8-flash', minBudgetMs: 4500 },
      { keyIndex: 1, model: 'gemini-3.7-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-3.6-flash', minBudgetMs: 4500 },
      { keyIndex: 1, model: 'gemini-3.8-flash', minBudgetMs: 4500 },
      { keyIndex: 1, model: 'gemini-3.6-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-3.7-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-4-hydrogen', minBudgetMs: 20000 },
      { keyIndex: 1, model: 'gemini-4-hydrogen', minBudgetMs: 20000 },
    );
    for (let k = 2; k < keyCount; k += 1) {
      for (const m of FAST_BACKUP_GEMINI_MODELS) {
        attempts.push({ keyIndex: k, model: m, minBudgetMs: m === 'gemini-4-hydrogen' ? 20000 : 4500 });
      }
    }
  } else {
    attempts.push(
      { keyIndex: 0, model: 'gemini-3.8-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-3.7-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-3.6-flash', minBudgetMs: 4500 },
      { keyIndex: 0, model: 'gemini-4-hydrogen', minBudgetMs: 20000 },
    );
  }
  return attempts;
}

/**
 * Pure domain strategy for Google Gemini Emergency Backup pacing.
 * Preserves the exact 45-second Studio emergency window and non-strict Council 1-timeout fast break,
 * while pacing interactive Telegram, Live Workday, and strict-strong Council replies across multiple
 * Flash models and backup project keys (k1/k2) without slow thinking so one slow model can NEVER starve the cascade.
 */
export function planBackupGeminiEmergencyAttempts({
  capability = '',
  budgetLeftMs = 50000,
  strictStrongOnly = false,
  backupKeyCount = 1,
} = {}) {
  const cap = String(capability || '').trim();
  const keyCount = Math.max(1, Math.min(4, Number(backupKeyCount) || 1));
  const isStudioReleaseCap = cap === 'production_workday_episode_release' || cap === 'production_workday_episode_review';
  const isPrivateTelegramCap = PRIVATE_TELEGRAM_CAPABILITY_SET.has(cap);
  const isPacedWorkdayCap = PACED_WORKDAY_CAPABILITY_SET.has(cap)
    || (cap === 'public_youtube_council_decision' && Boolean(strictStrongOnly));

  if (isPrivateTelegramCap) {
    return {
      mode: 'interactive_telegram_paced',
      attempts: buildInterleavedFastAttempts(keyCount),
      maxTimeouts: strictStrongOnly ? 3 : 1,
      minRemAfterTimeoutMs: strictStrongOnly ? 8500 : 14000,
      computeAttemptTimeoutMs(remMs, model) {
        const safeRem = Math.max(4500, Number(remMs) || 4500);
        if (model === 'gemini-4-hydrogen') return Math.min(24000, Math.max(8000, safeRem));
        if (safeRem >= 45000) return 16000;
        if (safeRem >= 22000) return Math.min(15000, Math.max(9500, Math.floor(safeRem / 2)));
        if (safeRem >= 10000) return Math.max(8000, safeRem - 1500);
        return safeRem;
      },
      shouldUseThinking(model) {
        // Tier-3 interactive Telegram emergency backup on Flash ALWAYS omits slow thinkingConfig
        // so 3.8/3.7/3.6 respond in 2-6s even during provider congestion (Dec 27 20:46 & 20:50 incidents).
        return model === 'gemini-4-hydrogen';
      },
    };
  }

  if (isPacedWorkdayCap) {
    return {
      mode: 'workday_paced',
      attempts: buildInterleavedFastAttempts(keyCount),
      maxTimeouts: strictStrongOnly ? 3 : 1,
      minRemAfterTimeoutMs: strictStrongOnly ? 9000 : 14000,
      computeAttemptTimeoutMs(remMs, model) {
        const safeRem = Math.max(4500, Number(remMs) || 4500);
        if (model === 'gemini-4-hydrogen') return Math.min(28000, Math.max(10000, safeRem));
        if (safeRem >= 45000) return 20000;
        if (safeRem >= 22000) return Math.min(18000, Math.max(10000, Math.floor(safeRem / 2)));
        if (safeRem >= 10000) return Math.max(8500, safeRem - 1500);
        return safeRem;
      },
      shouldUseThinking(model) {
        // Emergency backup Flash on workday & strict council ALWAYS omits slow thinkingConfig
        // so k1/k2 3.8/3.7/3.6 finish fast instead of burning 45s on one stalled thinking call.
        return model === 'gemini-4-hydrogen';
      },
    };
  }

  // Non-Telegram (Studio Release/Review + non-strict default Council): preserve exact 45-second window & order!
  const orderedModels = (isStudioReleaseCap || Number(budgetLeftMs) < 55000)
    ? [...FAST_BACKUP_GEMINI_MODELS]
    : [...BACKUP_GEMINI_EMERGENCY_MODELS];
  const attempts = [];
  for (let keyIndex = 0; keyIndex < keyCount; keyIndex += 1) {
    for (const model of orderedModels) {
      attempts.push({ keyIndex, model, minBudgetMs: 4500 });
    }
  }
  return {
    mode: isStudioReleaseCap ? 'studio_45s_window' : 'standard_emergency',
    attempts,
    maxTimeouts: strictStrongOnly ? 2 : 1,
    minRemAfterTimeoutMs: 14000,
    computeAttemptTimeoutMs(remMs) {
      return Math.min(45000, Math.max(6000, Number(remMs) || 6000));
    },
    shouldUseThinking(model, remMs) {
      if (String(model || '').startsWith('gemini-2.5')) return false;
      return !((isStudioReleaseCap || Number(remMs) < 30000) && model !== 'gemini-4-hydrogen');
    },
  };
}

/**
 * Parses timestamps stored either as UTC/offset ISO (`...Z`, `...+02:00`) or Cairo-local
 * `cairoNow().iso` (`YYYY-MM-DDTHH:MM:SS` without offset) into exact UTC epoch milliseconds.
 * Prevents the -2h (-7,200,000ms) Cairo-vs-UTC skew on Cloudflare Workers (UTC runtime).
 */
export function parseCairoOrIsoTimestampMs(rawTs) {
  const s = String(rawTs || '').trim();
  if (!s) return NaN;
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(s) ? s : `${s.replace(' ', 'T')}+02:00`;
  return Date.parse(normalized);
}

/**
 * Pure domain decision for SandBase Free on interactive Telegram turns.
 * Prevents wasting 24s on a recently degraded SandBase Free pool after heavy live tools,
 * while still allowing fast 12s self-healing probes on fresh requests (>=62s remaining).
 */
export function shouldSkipDegradedSandBaseFreeForTelegram({
  remMs = null,
  dsHealth = null,
  hasBackup = false,
  nowMs = Date.now(),
  degradedWindowMs = 10 * 60 * 1000,
} = {}) {
  if (!hasBackup) return { skip: false, reason: null, timeoutCapMs: null };
  const hasFiniteRem = remMs !== null && Number.isFinite(Number(remMs));
  const remaining = hasFiniteRem ? Number(remMs) : null;
  if (remaining !== null && remaining < 42000) {
    return { skip: true, reason: 'SANDBASE_SKIPPED_RESERVE_BUDGET', timeoutCapMs: null };
  }
  const status = String(dsHealth?.status || '').trim().toUpperCase();
  const failures = Number(dsHealth?.consecutive_failures || 0);
  const updatedMs = parseCairoOrIsoTimestampMs(dsHealth?.updated_at);
  const isRecent = !Number.isFinite(updatedMs) || ((nowMs - updatedMs) <= degradedWindowMs && (nowMs - updatedMs) >= -60000);
  const isRecentlyDegraded = status === 'DEGRADED' && failures >= 2 && isRecent;
  if (!isRecentlyDegraded) return { skip: false, reason: null, timeoutCapMs: null };
  if (remaining !== null && remaining < 62000) {
    return { skip: true, reason: 'SANDBASE_DEGRADED_SKIPPED_FOR_BACKUP', timeoutCapMs: null };
  }
  return { skip: false, reason: null, timeoutCapMs: 12000 };
}

/**
 * Pure domain fast-failover decision for Studio Release/Review (`production_workday_episode_release`,
 * `production_workday_episode_review`, `longform_mini_council_*`) when SandBase Free is actively DEGRADED
 * with 503/timeout errors in `omega_provider_health`. Prevents burning 35–45s of `studioCall`'s 95s deadline
 * on a known-broken free pool before `studioFallback` (Paid / Backup Gemini / OpenRouter :free) can run.
 */
export function shouldFastSkipDegradedSandBaseForStudio({
  isStudioTierFirst = false,
  hasStudioReserveBackup = false,
  remMs = null,
  dsHealth = null,
  nowMs = Date.now(),
  degradedWindowMs = 15 * 60 * 1000,
} = {}) {
  if (!isStudioTierFirst || !hasStudioReserveBackup) return { skip: false, reason: null };
  if (remMs !== null && Number.isFinite(Number(remMs)) && Number(remMs) < 46000) {
    return { skip: true, reason: 'SANDBASE_SKIPPED_RESERVE_BUDGET' };
  }
  const status = String(dsHealth?.status || '').trim().toUpperCase();
  const lastErr = String(dsHealth?.last_error || '').trim();
  const updatedMs = parseCairoOrIsoTimestampMs(dsHealth?.updated_at);
  const isRecent = !dsHealth?.updated_at || !Number.isFinite(updatedMs) || ((nowMs - updatedMs) <= degradedWindowMs && (nowMs - updatedMs) >= -60000);
  if (status === 'DEGRADED' && isRecent && /(?:503|504|timeout|abort|request_error)/i.test(lastErr)) {
    return { skip: true, reason: 'SANDBASE_HTTP_503' };
  }
  return { skip: false, reason: null };
}

/**
 * Pure domain policy for Paid SandBase Emergency on interactive Telegram turns.
 * Uses `thinkingLevel='none'` + tighter probe cap + >=28s Gemini Backup reserve when SandBase
 * just timed out/degraded or Worker headroom is tight, avoiding Paid reasoning stalls.
 */
export function resolveTelegramPaidEmergencyPlan({
  liveCtx = null,
  hasBackupGemini = false,
  strictStrongOnly = false,
  deepseekFirstReason = '',
  nowMs = Date.now(),
} = {}) {
  const sandbaseCongested = /(?:TIMEOUT|ABORT|SANDBASE_REQUEST_ERROR|SANDBASE_DEGRADED|SANDBASE_HTTP_50[234]|SANDBASE_SKIPPED_RESERVE_BUDGET)/i
    .test(String(deepseekFirstReason || ''));
  const remMs = (liveCtx && Number.isFinite(liveCtx.start)) ? (104000 - (nowMs - liveCtx.start)) : null;
  const thinkingLevel = (sandbaseCongested || (remMs !== null && remMs < 58000)) ? 'none' : 'low';
  const reserveForBackupMs = 28000;
  const baseCapMs = sandbaseCongested ? 14000 : 18000;
  const nonStrictCapMs = 12000;
  let paidCapMs = null;
  if (hasBackupGemini) {
    const desiredCap = strictStrongOnly ? baseCapMs : nonStrictCapMs;
    if (remMs === null) {
      paidCapMs = desiredCap;
    } else if (remMs < (reserveForBackupMs + 2000)) {
      paidCapMs = 0;
    } else {
      paidCapMs = Math.min(desiredCap, Math.max(10000, remMs - reserveForBackupMs));
    }
  }
  return {
    paidCapMs,
    thinkingLevel,
    singleAttempt: Boolean(hasBackupGemini),
    reserveForBackupMs,
  };
}

/**
 * Pure domain classifier producing truthful, structured failure codes for Telegram provider exhaustion.
 * Never masks real HTTP 503 / TimeoutError / kill-switch causes behind a misleading generic code.
 */
export function classifyPrivateTelegramExhaustionReason({
  deepseekReason = '',
  paidErrorCode = '',
  backupGeminiDiag = null,
} = {}) {
  const paidCode = String(paidErrorCode || '').trim();
  const skipReason = String(backupGeminiDiag?.skipped_reason || '').trim();
  if (paidCode === 'OMEGA_KILL_SWITCH_OR_DISABLED' || skipReason === 'KILL_SWITCH_ACTIVE') {
    return 'OMEGA_KILL_SWITCH_ACTIVE';
  }
  if (skipReason === 'CONTROL_STATE_UNVERIFIED' || paidCode === 'EMERGENCY_CONTROL_STATE_UNVERIFIED') {
    return 'EMERGENCY_CONTROL_STATE_UNVERIFIED';
  }
  const attempts = Array.isArray(backupGeminiDiag?.attempts) ? backupGeminiDiag.attempts.map(String) : [];
  if (attempts.length > 0) {
    const has503 = attempts.some((a) => /HTTP_50[234]/.test(a));
    const hasTimeout = attempts.some((a) => /Timeout|Abort/i.test(a));
    const has429 = attempts.some((a) => /HTTP_429/.test(a));
    if (has503 && hasTimeout) return 'TELEGRAM_PROVIDERS_HTTP_503_AND_TIMEOUT';
    if (hasTimeout) return 'TELEGRAM_BACKUP_GEMINI_TIMEOUT';
    if (has503) return 'TELEGRAM_BACKUP_GEMINI_HTTP_503';
    if (has429) return 'TELEGRAM_BACKUP_GEMINI_HTTP_429';
    return 'TELEGRAM_PROVIDERS_TRANSIENT_EXHAUSTED';
  }
  if (skipReason === 'REQUEST_BUDGET_EXHAUSTED') {
    return 'GEMINI_REQUEST_BUDGET_EXHAUSTED';
  }
  if (backupGeminiDiag?.exhausted) {
    return 'TELEGRAM_PROVIDERS_TRANSIENT_EXHAUSTED';
  }
  if (deepseekReason && deepseekReason !== 'SANDBASE_SKIPPED_RESERVE_BUDGET' && deepseekReason !== 'SANDBASE_DEGRADED_SKIPPED_FOR_BACKUP') {
    return String(deepseekReason);
  }
  return 'DEEPSEEK_TEXT_POOL_UNAVAILABLE';
}


export function extractPriorCouncilTimeoutInfo(respObj, depth = 0) {
  if (!respObj || typeof respObj !== 'object' || depth > 14) return null;
  const maxNestedAttempts = Math.max(
    Number(respObj.timeout_backup_attempts || 0),
    Number(respObj.prior_timeout?.timeout_backup_attempts || 0),
    Number(respObj.prior_failure?.timeout_backup_attempts || 0),
    Number(respObj.primary_uncertain?.timeout_backup_attempts || 0),
  );
  if (respObj.error?.classification === 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED' && typeof respObj.trace_id === 'string' && respObj.trace_id) {
    return {
      trace_id: respObj.trace_id,
      classification: 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED',
      timeout_backup_attempts: maxNestedAttempts,
    };
  }
  for (const key of ['prior_timeout', 'prior_failure', 'primary_uncertain', 'prior_dual_unavailable']) {
    if (respObj[key] && typeof respObj[key] === 'object') {
      const found = extractPriorCouncilTimeoutInfo(respObj[key], depth + 1);
      if (found) {
        return {
          ...found,
          timeout_backup_attempts: Math.max(
            maxNestedAttempts,
            found.timeout_backup_attempts,
            key === 'prior_timeout' ? 1 : 0,
          ),
        };
      }
    }
  }
  return null;
}


export function retryCheckpoint(round,result){
  const delay=Math.min(3500000,120000*2**Math.min(round,5))+Math.floor(Math.random()*30000);
  const at=Date.now()+Math.max(delay,result?.deepseek_failure?.retry_after_ms||0);
  return {state:'WAITING_RETRY',retry_after_ms:at,next_retry_at:new Date(at).toISOString(),resume_after:new Date(at).toISOString()};
}
export function buildSandBaseTextPayload({model,messages,effort,jsonMode,tools,toolChoice}) {
  if(!Array.isArray(messages)||!messages.length||messages.some(m=>typeof m?.content!=='string'||!m.content.trim()))
    throw new Error('EMPTY_MESSAGES');
  const body={model,messages:messages.map(({role,content})=>({role,content})),
    reasoning_effort:effort==='low'||effort==='minimal'?'low':'high'};
  if(publicAlternates.includes(model)) delete body.reasoning_effort;
  if(jsonMode) body.response_format={type:'json_object'};
  if(Array.isArray(tools)&&tools.length) {
    body.tools=tools;
    if(toolChoice) body.tool_choice=toolChoice;
  }
  return body;
}

export function evaluateDualQualificationResults(trials = []) {
  const valid = trials.filter((t) => t && t.gemini && t.deepseek);
  if (valid.length === 0) {
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      trials_total: trials.length,
      paired_trials: 0,
      qualified: false,
      gemini_completion_rate: null,
      deepseek_completion_rate: null,
      equivalence_claim_allowed: false,
    };
  }
  const summarize = (arr) => {
    const ok = arr.filter((r) => r.ok);
    const avgLatency = ok.length ? Math.round(ok.reduce((s, r) => s + Number(r.latency_ms || 0), 0) / ok.length) : null;
    const avgScore = ok.length ? Number((ok.reduce((s, r) => s + Number(r.score || 0), 0) / ok.length).toFixed(3)) : null;
    const totalTokens = ok.reduce((s, r) => s + Number(r.total_tokens || 0), 0);
    return {
      ok_count: ok.length,
      completion_rate: Number((ok.length / arr.length).toFixed(3)),
      avg_latency_ms: avgLatency,
      avg_quality_score: avgScore,
      total_tokens: totalTokens,
    };
  };
  const gStats = summarize(valid.map((t) => t.gemini));
  const dStats = summarize(valid.map((t) => t.deepseek));
  const qualified = Boolean(
    valid.length >= 5
    && dStats.completion_rate >= 0.8
    && (dStats.avg_quality_score ?? 0) >= 0.75
  );
  return {
    status: qualified ? 'QUALIFIED' : (dStats.ok_count === 0 ? 'BLOCKED_NO_DEEPSEEK_EXECUTION' : 'NOT_YET_QUALIFIED'),
    trials_total: trials.length,
    paired_trials: valid.length,
    qualified,
    gemini: gStats,
    deepseek: dStats,
    equivalence_claim_allowed: Boolean(
      qualified
      && gStats.ok_count >= 5
      && gStats.avg_quality_score !== null
      && dStats.avg_quality_score !== null
      && dStats.avg_quality_score >= (gStats.avg_quality_score - 0.05)
    ),
  };
}

/**
 * Full runtime status snapshot for Dashboard & Telegram (`omega-control.js` / `resources.js`).
 */

export const DUAL_INTELLIGENCE_CAPABILITIES = Object.freeze([
  'telegram_executive_reasoning',
  'collective_brain',
  'autonomous_curiosity',
  'creative_evolution',
  'artificial_scientist',
  'recursive_meta_learning',
  'synapse_knowledge_fusion',
  'fractal_skill_composition',
  'continuous_assurance',
  'morning_council',
  'episode_production',
]);
export const DUAL_CAPABILITY_SET = new Set(DUAL_INTELLIGENCE_CAPABILITIES);

/**
 * Curated live OpenRouter `:free` frontier models ($0.00 verified, 262K-1M context),
 * ordered smartest-first (~150ms fast-skip on upstream HTTP 429) with `reasoning: { enabled: false }`
 * and `containsForeignScriptLeakage` purity guard:
 *   1. `z-ai/glm-5.3:free`                  (Flagship GLM-5.3 reasoning & Arabic, 1M ctx)
 *   2. `google/gemma-4-31b-it:free`         (Google Gemma 4 31B Dense, strong Arabic/JSON, 262K ctx)
 *   3. `prime-intellect/intellect-4:free`   (Frontier RL INTELLECT-4, structured_outputs, 1M ctx)
 *   4. `nvidia/nemotron-3.5-super-vl:free`  (Nemotron 3.5 Super, 1M ctx, ~3.7s live 200 OK, script-guarded)
 *   5. `openrouter/free`                    (Official OpenRouter $0.00 healthy-endpoint auto-router, ~4.2s)
 *   6. `nvidia/nemotron-3.5-lightning:free` (Last-resort ultra-fast 1M ctx throughput safety net, ~3.0s)
 * Strictly additive emergency failover lane — never touches primary SandBase routing when key is absent.
 */
export const OPENROUTER_FREE_EMERGENCY_MODELS = Object.freeze([
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
  'prime-intellect/intellect-4:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'openrouter/free',
  'nvidia/nemotron-3.5-lightning:free',
]);

/**
 * Pure domain guard detecting stray non-Arabic/non-Latin scripts (Devanagari/Indic e.g. `जिसमें`,
 * CJK, Japanese Kana, Korean Hangul, Cyrillic) that multimodal/multilingual models occasionally
 * leak inside Arabic replies.
 */
export const FOREIGN_SCRIPT_LEAKAGE_RE = /[\u0900-\u0D7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/;

export function containsForeignScriptLeakage(text) {
  return FOREIGN_SCRIPT_LEAKAGE_RE.test(String(text || ''));
}

export function isQualifiedOpenRouterFreeModel(model) {
  const m = String(model || '').trim();
  if (!m) return false;
  if (m === 'openrouter/free') return true;
  return Boolean(m.endsWith(':free') && /^[a-z0-9_./~-]+:free$/i.test(m));
}

/**
 * Budget-aware timeout slicer for OpenRouter Free emergency attempts.
 * Always reserves >= reserveForGeminiBackupMs for independent Gemini Backup when configured
 * so OpenRouter can never starve Gemini Backup or hit the 104s Cloudflare Worker ceiling.
 */
export function planOpenRouterEmergencyTimeoutMs(budgetLeftMs, {
  reserveForGeminiBackupMs = 22000,
  minAttemptMs = 7000,
  maxAttemptMs = 26000,
} = {}) {
  const left = Number(budgetLeftMs);
  if (!Number.isFinite(left) || left <= 0) return 0;
  const available = left - Math.max(0, Number(reserveForGeminiBackupMs || 0));
  if (available < minAttemptMs) return 0;
  return Math.min(maxAttemptMs, Math.max(minAttemptMs, Math.floor(available)));
}

/**
 * Shared typed entry point for all Phases 1-11 capabilities (Collective Brain, Curiosity,
 * Creative Evolution, Artificial Scientist, Recursive Meta-Learning, SYNAPSE, FRACTAL, Continuous Assurance).
 */
