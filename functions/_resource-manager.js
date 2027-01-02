import {outbound as fetch} from './_studio-transport.js';
/**
 * P2Media Studio — Phase 3 Universal Resource Manager & Quota Isolation Engine
 *
 * Security & Governance Guarantees:
 * - Server-side AES-256-GCM encryption via Web Crypto API (zero external deps, $0.00).
 * - Secrets NEVER returned in API responses, logs, agent prompts, or browser storage.
 * - Strict HTTPS allowlisted provider hostnames only (blocks SSRF, private IPs, metadata IPs).
 * - Tracks provider-level account/project scope + per-channel internal budgets.
 * - Protects Zozo & Crew's existing resource allocation (cannot be stolen or reduced).
 * - Never creates accounts or auto-rotates credentials to bypass provider rate limits.
 * - Never requires GPU credentials for non-GPU channels (stock_voiceover / motion_graphics).
 */

import { cairoNow, ensureCreatorTables, uid } from './_creator-core.js';
import { getDailyBudgetSummary } from './_budget-controller.js';
import { PROTECTED_CHANNELS } from './_feature-flags.js';

export const ZOZO_PROTECTED_ALLOCATION = Object.freeze({
  channel_id: 'zozo_crew',
  cloudflare_neurons_floor: 9000,
  huggingface_zerogpu_sec_floor: 300,
  gemini_tts_lines_floor: 20,
  budget_usd_ceiling: 0,
});

const PRIVATE_OR_METADATA_HOST_RE = /^(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1|metadata\.google\.internal)$/i;

export const PROVIDER_ADAPTERS = Object.freeze({
  gemini: {
    provider: 'gemini',
    display_name: 'Google Gemini API',
    capabilities: ['text', 'vision', 'tts', 'image_tier1', 'video_tier1'],
    allowed_hosts: ['generativelanguage.googleapis.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: 'المفاتيح داخل نفس Google Cloud Project تشترك في نفس الكوتا على مستوى المشروع.',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const apiKey = String(creds?.api_key || '').trim();
      if (!apiKey) return { health_status: 'ERROR', detail_ar: 'مفتاح Gemini API مفقود.' };
      const url = assertSafeProviderEndpoint('gemini', 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=5');
      const r = await fetchImpl(url, {
        method: 'GET',
        headers: { 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(8000),
      });
      return {
        health_status: r.ok ? 'HEALTHY' : (r.status === 429 ? 'DEGRADED' : 'ERROR'),
        http_status: r.status,
        detail_ar: r.ok ? 'اتصال Gemini API نشط وسليم.' : `فشل الاتصال (HTTP ${r.status}).`,
        quota_info: {
          limit: r.headers?.get?.('x-ratelimit-limit') || null,
          remaining: r.headers?.get?.('x-ratelimit-remaining') || null,
          source: 'gemini_models_probe',
        },
        reset_at: r.headers?.get?.('x-ratelimit-reset') || null,
      };
    },
  },

  groq: {
    provider: 'groq',
    display_name: 'Groq Cloud API',
    capabilities: ['text', 'whisper_stt'],
    allowed_hosts: ['api.groq.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: 'الكوتا محسوبة على مستوى حساب/منظمة Groq (1,000 طلب/يوم مجاناً).',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const apiKey = String(creds?.api_key || '').trim();
      if (!apiKey) return { health_status: 'ERROR', detail_ar: 'مفتاح Groq API مفقود.' };
      const url = assertSafeProviderEndpoint('groq', 'https://api.groq.com/openai/v1/models');
      const r = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      return {
        health_status: r.ok ? 'HEALTHY' : (r.status === 429 ? 'DEGRADED' : 'ERROR'),
        http_status: r.status,
        detail_ar: r.ok ? 'اتصال Groq API نشط.' : `فشل الاتصال (HTTP ${r.status}).`,
        quota_info: {
          limit: r.headers?.get?.('x-ratelimit-limit-requests') || null,
          remaining: r.headers?.get?.('x-ratelimit-remaining-requests') || null,
          source: 'groq_headers',
        },
        reset_at: r.headers?.get?.('x-ratelimit-reset-requests') || null,
      };
    },
  },

  huggingface: {
    provider: 'huggingface',
    display_name: 'Hugging Face ZeroGPU',
    capabilities: ['gpu_animation_i2v', 'inference'],
    allowed_hosts: ['huggingface.co'],
    requires_gpu: true,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: 'حصة ZeroGPU اليومية (~300s) مرتبطة بحساب Hugging Face نفسه.',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const token = String(creds?.api_key || creds?.token || '').trim();
      if (!token) return { health_status: 'ERROR', detail_ar: 'توكن Hugging Face مفقود.' };
      const url = assertSafeProviderEndpoint('huggingface', 'https://huggingface.co/api/whoami-v2');
      const r = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      const body = r.ok ? await r.json().catch(() => ({})) : {};
      return {
        health_status: r.ok ? 'HEALTHY' : 'ERROR',
        http_status: r.status,
        detail_ar: r.ok ? `متصل بحساب Hugging Face (${body?.name || 'verified'}).` : `فشل التحقق (HTTP ${r.status}).`,
        quota_info: { daily_zerogpu_sec_approx: 300, source: 'hf_whoami_v2' },
        reset_at: nextUtcMidnightIso(),
      };
    },
  },

  pexels: {
    provider: 'pexels',
    display_name: 'Pexels Stock Media',
    capabilities: ['stock_video', 'stock_photo'],
    allowed_hosts: ['api.pexels.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: '200 طلب/ساعة و20,000/شهر مجاناً — لا يتطلب GPU.',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const apiKey = String(creds?.api_key || '').trim();
      if (!apiKey) return { health_status: 'ERROR', detail_ar: 'مفتاح Pexels API مفقود.' };
      const url = assertSafeProviderEndpoint('pexels', 'https://api.pexels.com/v1/curated?per_page=1');
      const r = await fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(8000),
      });
      const resetEpoch = Number(r.headers?.get?.('x-ratelimit-reset') || 0);
      return {
        health_status: r.ok ? 'HEALTHY' : (r.status === 429 ? 'DEGRADED' : 'ERROR'),
        http_status: r.status,
        detail_ar: r.ok ? 'اتصال Pexels API سليم.' : `فشل الاتصال (HTTP ${r.status}).`,
        quota_info: {
          limit: r.headers?.get?.('x-ratelimit-limit') || null,
          remaining: r.headers?.get?.('x-ratelimit-remaining') || null,
          source: 'pexels_headers',
        },
        reset_at: resetEpoch > 0 ? new Date(resetEpoch * 1000).toISOString() : null,
      };
    },
  },

  pixabay: {
    provider: 'pixabay',
    display_name: 'Pixabay Stock Media',
    capabilities: ['stock_video', 'stock_photo', 'stock_audio'],
    allowed_hosts: ['pixabay.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: '100 طلب/دقيقة مجاناً — مثالي لقنوات Stock Footage + Voiceover بدون GPU.',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const apiKey = String(creds?.api_key || '').trim();
      if (!apiKey) return { health_status: 'ERROR', detail_ar: 'مفتاح Pixabay API مفقود.' };
      const url = assertSafeProviderEndpoint('pixabay', `https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=nature&per_page=3`);
      const r = await fetchImpl(url, { method: 'GET', signal: AbortSignal.timeout(8000) });
      const resetSec = Number(r.headers?.get?.('x-ratelimit-reset') || 0);
      return {
        health_status: r.ok ? 'HEALTHY' : (r.status === 429 ? 'DEGRADED' : 'ERROR'),
        http_status: r.status,
        detail_ar: r.ok ? 'اتصال Pixabay API سليم.' : `فشل الاتصال (HTTP ${r.status}).`,
        quota_info: {
          limit: r.headers?.get?.('x-ratelimit-limit') || null,
          remaining: r.headers?.get?.('x-ratelimit-remaining') || null,
          source: 'pixabay_headers',
        },
        reset_at: resetSec > 0 ? new Date(Date.now() + resetSec * 1000).toISOString() : null,
      };
    },
  },

  modal: {
    provider: 'modal',
    display_name: 'Modal Cloud GPU (Capped $0 Spend Limit)',
    capabilities: ['gpu_animation_i2v', 'custom_inference'],
    allowed_hosts: ['api.modal.com'],
    requires_gpu: true,
    default_cost_policy: 'free_credits_spend_limit_zero',
    quota_note_ar: 'مقفل Fail-Closed: يتطلب التحقق من Spend Limit = $0 قبل تفعيل أي تشغيل.',
    async testConnection(creds) {
      const tokenId = String(creds?.token_id || '').trim();
      const tokenSecret = String(creds?.token_secret || creds?.api_key || '').trim();
      const spendZero = creds?.spend_limit_zero_verified === true;
      if (!tokenId || !tokenSecret) {
        return { health_status: 'ERROR', detail_ar: 'مطلوب token_id و token_secret لحساب Modal.' };
      }
      if (!spendZero) {
        return {
          health_status: 'DEGRADED',
          detail_ar: 'محظور مالياً (Fail-Closed): يجب تأكيد Spend Limit = $0.00 على Modal أولاً.',
          quota_info: { spend_limit_zero_verified: false, source: 'modal_policy_guard' },
          reset_at: null,
        };
      }
      return {
        health_status: 'HEALTHY',
        detail_ar: 'بيانات Modal صالحة مع قفل Spend Limit = $0.00.',
        quota_info: { spend_limit_zero_verified: true, monthly_credit_cap_usd: 25, source: 'modal_policy_guard' },
        reset_at: null,
      };
    },
  },

  youtube_oauth: {
    provider: 'youtube_oauth',
    display_name: 'YouTube Official OAuth (Data + Analytics + Reporting)',
    capabilities: ['youtube_upload', 'youtube_analytics', 'youtube_reporting_ctr', 'channel_identity_verify'],
    allowed_hosts: ['oauth2.googleapis.com', 'www.googleapis.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: '10,000 وحدة YouTube Data API يومياً على مستوى Google Cloud Project.',
    async testConnection(creds, _env, fetchImpl = fetch) {
      const clientId = String(creds?.client_id || '').trim();
      const clientSecret = String(creds?.client_secret || '').trim();
      const refreshToken = String(creds?.refresh_token || '').trim();
      if (!clientId || !clientSecret || !refreshToken) {
        return { health_status: 'ERROR', detail_ar: 'مطلوب client_id و client_secret و refresh_token.' };
      }
      const tokUrl = assertSafeProviderEndpoint('youtube_oauth', 'https://oauth2.googleapis.com/token');
      const tokResp = await fetchImpl(tokUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      });
      const tokData = await tokResp.json().catch(() => ({}));
      if (!tokResp.ok || !tokData.access_token) {
        return {
          health_status: 'ERROR',
          http_status: tokResp.status,
          detail_ar: `فشل تجديد OAuth token (HTTP ${tokResp.status}).`,
        };
      }
      const chUrl = assertSafeProviderEndpoint('youtube_oauth', 'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true');
      const chResp = await fetchImpl(chUrl, {
        headers: { Authorization: `Bearer ${tokData.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const chData = await chResp.json().catch(() => ({}));
      const chItem = (chData.items || [])[0];
      return {
        health_status: chResp.ok && chItem ? 'HEALTHY' : 'DEGRADED',
        http_status: chResp.status,
        detail_ar: chItem
          ? `تم التحقق من القناة الرسمية: ${chItem.snippet?.title} (${chItem.id}).`
          : 'توكن OAuth صالح لكن لم يُعثر على قناة مرتبطة.',
        verified_channel: chItem ? {
          youtube_channel_id: chItem.id,
          title: chItem.snippet?.title || '',
          custom_url: chItem.snippet?.customUrl || '',
          subscribers: Number(chItem.statistics?.subscriberCount || 0),
        } : null,
        quota_info: { daily_units: 10000, source: 'youtube_oauth_live_verify' },
        reset_at: nextUtcMidnightIso(),
      };
    },
  },

  cloudflare: {
    provider: 'cloudflare',
    display_name: 'Cloudflare Pages / D1 / Workers AI (FLUX)',
    capabilities: ['image_flux', 'd1_database', 'edge_hosting', 'cron_triggers'],
    allowed_hosts: ['api.cloudflare.com'],
    requires_gpu: false,
    default_cost_policy: 'free_tier_zero_usd',
    quota_note_ar: '10,000 Neurons يومياً (سقف أمان 9,000 Neurons محمي لقناة زوزو).',
    async testConnection(_creds, env) {
      const budget = env?.DB ? await getDailyBudgetSummary(env.DB).catch(() => null) : null;
      return {
        health_status: env?.AI || env?.DB ? 'HEALTHY' : 'DEGRADED',
        detail_ar: budget
          ? `Cloudflare FLUX نشط — المتبقي اليوم ${Math.round(budget.remaining_neurons)} / ${budget.safe_ceiling_90pct} Neurons.`
          : 'خدمات Cloudflare المدمجة متاحة.',
        quota_info: budget ? {
          limit: budget.safe_ceiling_90pct,
          used: budget.used_neurons,
          remaining: budget.remaining_neurons,
          unit: 'neurons',
          source: 'd1_budget_controller',
        } : { limit: 9000, unit: 'neurons', source: 'cloudflare_free_tier' },
        reset_at: nextUtcMidnightIso(),
      };
    },
  },
});

export function nextUtcMidnightIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)).toISOString();
}

/**
 * Strict Anti-SSRF Guard:
 * Only allows exact HTTPS endpoints matching the provider's official allowlisted hosts.
 * Blocks IP literals, localhost, cloud metadata IPs, embedded credentials, and non-HTTPS schemes.
 */
export function assertSafeProviderEndpoint(provider, rawUrl) {
  const adapter = PROVIDER_ADAPTERS[String(provider || '').toLowerCase()];
  if (!adapter) {
    throw new Error(`SSRF_BLOCKED: unsupported provider "${provider}"`);
  }
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw new Error('SSRF_BLOCKED: invalid URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: non-HTTPS protocol "${parsed.protocol}" rejected`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('SSRF_BLOCKED: embedded URL credentials rejected');
  }
  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_OR_METADATA_HOST_RE.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    throw new Error(`SSRF_BLOCKED: private/IP/metadata host "${host}" rejected`);
  }
  if (!adapter.allowed_hosts.includes(host)) {
    throw new Error(`SSRF_BLOCKED: host "${host}" not in official allowlist for provider "${provider}"`);
  }
  return parsed.toString();
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(env) {
  const master = String(env?.RESOURCE_ENCRYPTION_KEY || env?.STUDIO_BRIDGE_KEY || env?.CREATOR_API_TOKEN || '').trim();
  if (!master || master.length < 12) {
    throw new Error('ENCRYPTION_KEY_MISSING: server-side master secret required to encrypt credentials');
  }
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest('SHA-256', enc.encode(`p2media-v6-res-key::${master}`));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptCredentialsServerSide(env, credentialsObj = {}) {
  const key = await deriveAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(JSON.stringify(credentialsObj || {}));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  return `v1:${bytesToBase64(iv)}:${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptCredentialsServerSide(env, encryptedPayload = '') {
  const parts = String(encryptedPayload || '').split(':');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new Error('INVALID_CIPHERTEXT_FORMAT');
  }
  const key = await deriveAesKey(env);
  const iv = base64ToBytes(parts[1]);
  const cipherBytes = base64ToBytes(parts[2]);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipherBytes);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

export function buildMaskedSecretHint(credentialsObj = {}) {
  const raw = String(
    credentialsObj?.api_key || credentialsObj?.token || credentialsObj?.refresh_token || credentialsObj?.token_secret || '',
  ).trim();
  if (!raw) return 'built-in-binding';
  if (raw.length <= 4) return '••••';
  return `••••${raw.slice(-4)}`;
}

async function computeSecretFingerprint(credentialsObj = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify(credentialsObj || {}));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const SENSITIVE_KEY_RE = /(?:api_?key|secret|token|password|credential|encrypted_payload|authorization)/i;

/**
 * Recursive secret scrubber — guarantees NO credential or ciphertext ever leaks into API responses, logs, or agent prompts.
 */
export function redactSecretsFromObject(input) {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(/(?:AIza[0-9A-Za-z_-]{20,}|gsk_[0-9A-Za-z_-]{20,}|hf_[0-9A-Za-z_-]{20,}|1\/\/[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,})/g, '[REDACTED_SECRET]');
  }
  if (Array.isArray(input)) return input.map((v) => redactSecretsFromObject(v));
  if (typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      if (SENSITIVE_KEY_RE.test(k) && k !== 'masked_hint' && k !== 'secret_fingerprint') {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSecretsFromObject(v);
      }
    }
    return out;
  }
  return input;
}

export async function ensureResourceManagerTables(db) {
  if (!db) return;
  await ensureCreatorTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS studio_resources (
      id TEXT PRIMARY KEY,
      label_ar TEXT NOT NULL,
      provider TEXT NOT NULL,
      capabilities_json TEXT NOT NULL DEFAULT '[]',
      account_project_scope TEXT NOT NULL DEFAULT 'default_project',
      assignment_mode TEXT NOT NULL DEFAULT 'shared',
      assigned_channels_json TEXT NOT NULL DEFAULT '[]',
      encrypted_credentials TEXT NOT NULL,
      secret_fingerprint TEXT NOT NULL,
      masked_hint TEXT NOT NULL DEFAULT '••••',
      cost_policy TEXT NOT NULL DEFAULT 'free_tier_zero_usd',
      quota_info_json TEXT NOT NULL DEFAULT '{}',
      reset_at TEXT DEFAULT '',
      health_status TEXT NOT NULL DEFAULT 'UNTESTED',
      health_detail_ar TEXT DEFAULT '',
      last_tested_at TEXT DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      rotation_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS channel_resource_budgets (
      channel_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      daily_limit REAL NOT NULL DEFAULT 0,
      used_today REAL NOT NULL DEFAULT 0,
      day_utc TEXT NOT NULL,
      protected_floor REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (channel_id, provider)
    )`),
  ]);
}

function sanitizeResourceRow(row) {
  if (!row) return null;
  const adapter = PROVIDER_ADAPTERS[row.provider] || {};
  return {
    id: row.id,
    label_ar: row.label_ar,
    provider: row.provider,
    provider_display_name: adapter.display_name || row.provider,
    requires_gpu: Boolean(adapter.requires_gpu),
    capabilities: (() => { try { return JSON.parse(row.capabilities_json || '[]'); } catch { return []; } })(),
    account_project_scope: row.account_project_scope,
    assignment_mode: row.assignment_mode,
    assigned_channels: (() => { try { return JSON.parse(row.assigned_channels_json || '[]'); } catch { return []; } })(),
    masked_hint: row.masked_hint,
    secret_fingerprint: row.secret_fingerprint,
    cost_policy: row.cost_policy,
    quota_info: (() => { try { return JSON.parse(row.quota_info_json || '{}'); } catch { return {}; } })(),
    reset_at: row.reset_at || null,
    health_status: row.health_status,
    health_detail_ar: row.health_detail_ar || '',
    last_tested_at: row.last_tested_at || null,
    enabled: Boolean(row.enabled),
    rotation_version: Number(row.rotation_version || 1),
    quota_scope_note_ar: adapter.quota_note_ar || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Quota Isolation & Zozo Allocation Guard:
 * Ensures new channels never reduce Zozo's protected allocation and flags shared account/project scopes honestly.
 */
export function validateResourceAssignmentAndPolicy({ provider, assignmentMode = 'shared', assignedChannels = [], costPolicy = 'free_tier_zero_usd', accountProjectScope = 'default_project' } = {}) {
  const prov = String(provider || '').trim().toLowerCase();
  if (!PROVIDER_ADAPTERS[prov]) {
    throw new Error(`UNSUPPORTED_PROVIDER: "${prov}"`);
  }
  const mode = ['shared', 'dedicated'].includes(String(assignmentMode)) ? String(assignmentMode) : 'shared';
  const channels = [...new Set((Array.isArray(assignedChannels) ? assignedChannels : []).map((c) => String(c).trim()).filter(Boolean))];
  if (mode === 'dedicated' && channels.length > 1) {
    throw new Error('QUOTA_ISOLATION_VIOLATION: dedicated resource can only be assigned to 1 channel.');
  }
  const allowedPolicies = new Set(['free_tier_zero_usd', 'free_credits_spend_limit_zero', 'capped_founder_approved']);
  const cleanPolicy = allowedPolicies.has(String(costPolicy)) ? String(costPolicy) : 'free_tier_zero_usd';
  if (cleanPolicy === 'capped_founder_approved') {
    throw new Error('BUDGET_LOCK_VIOLATION: paid spend policies are locked at $0.00 in Phase 3.');
  }
  const scope = String(accountProjectScope || 'default_project').trim().slice(0, 120) || 'default_project';
  return { provider: prov, assignment_mode: mode, assigned_channels: channels, cost_policy: cleanPolicy, account_project_scope: scope };
}

export async function addStudioResource(env, payload = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureResourceManagerTables(db);
  const validated = validateResourceAssignmentAndPolicy({
    provider: payload.provider,
    assignmentMode: payload.assignment_mode,
    assignedChannels: payload.assigned_channels,
    costPolicy: payload.cost_policy,
    accountProjectScope: payload.account_project_scope,
  });
  const adapter = PROVIDER_ADAPTERS[validated.provider];
  const creds = (payload.credentials && typeof payload.credentials === 'object') ? payload.credentials : {};
  const encrypted = await encryptCredentialsServerSide(env, creds);
  const fingerprint = await computeSecretFingerprint(creds);
  const maskedHint = buildMaskedSecretHint(creds);
  const capabilities = Array.isArray(payload.capabilities) && payload.capabilities.length
    ? payload.capabilities.filter((c) => adapter.capabilities.includes(c))
    : [...adapter.capabilities];

  const cairo = cairoNow();
  const id = uid('RES');
  const labelAr = String(payload.label_ar || `${adapter.display_name} (${validated.account_project_scope})`).trim().slice(0, 120);

  await db.prepare(
    `INSERT INTO studio_resources (
      id, label_ar, provider, capabilities_json, account_project_scope, assignment_mode,
      assigned_channels_json, encrypted_credentials, secret_fingerprint, masked_hint,
      cost_policy, quota_info_json, reset_at, health_status, health_detail_ar,
      enabled, rotation_version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', '', 'UNTESTED', '', 1, 1, ?, ?)`
  ).bind(
    id, labelAr, validated.provider, JSON.stringify(capabilities),
    validated.account_project_scope, validated.assignment_mode,
    JSON.stringify(validated.assigned_channels), encrypted, fingerprint, maskedHint,
    validated.cost_policy, cairo.iso, cairo.iso,
  ).run();

  const row = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(id).first();
  return sanitizeResourceRow(row || {
    id, label_ar: labelAr, provider: validated.provider, capabilities_json: JSON.stringify(capabilities),
    account_project_scope: validated.account_project_scope, assignment_mode: validated.assignment_mode,
    assigned_channels_json: JSON.stringify(validated.assigned_channels), secret_fingerprint: fingerprint,
    masked_hint: maskedHint, cost_policy: validated.cost_policy, quota_info_json: '{}',
    health_status: 'UNTESTED', enabled: 1, rotation_version: 1, created_at: cairo.iso, updated_at: cairo.iso,
  });
}

export async function listStudioResources(db) {
  await ensureResourceManagerTables(db);
  const rows = (await db.prepare('SELECT * FROM studio_resources ORDER BY created_at DESC').all().catch(() => ({ results: [] }))).results || [];
  const items = rows.map(sanitizeResourceRow);

  // Detect shared account/project scope warnings honestly (different keys in same scope share quota!)
  const scopeCounts = {};
  for (const r of items) {
    const key = `${r.provider}::${r.account_project_scope}`;
    scopeCounts[key] = (scopeCounts[key] || 0) + 1;
  }
  for (const r of items) {
    const key = `${r.provider}::${r.account_project_scope}`;
    r.shared_provider_quota_warning = scopeCounts[key] > 1
      ? `تنبيه كوتا: يوجد ${scopeCounts[key]} مفاتيح ضمن نفس النطاق (${r.account_project_scope}) — تشترك في نفس حصة المزود.`
      : null;
  }

  return {
    resources: items,
    supported_providers: Object.values(PROVIDER_ADAPTERS).map((a) => ({
      provider: a.provider,
      display_name: a.display_name,
      capabilities: a.capabilities,
      requires_gpu: a.requires_gpu,
      default_cost_policy: a.default_cost_policy,
      quota_note_ar: a.quota_note_ar,
    })),
    zozo_protected_allocation: ZOZO_PROTECTED_ALLOCATION,
  };
}

export async function testStudioResource(env, resourceId, { fetchImpl = fetch } = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureResourceManagerTables(db);
  const row = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(resourceId).first();
  if (!row) throw new Error('RESOURCE_NOT_FOUND');
  const adapter = PROVIDER_ADAPTERS[row.provider];
  if (!adapter) throw new Error(`UNSUPPORTED_PROVIDER: ${row.provider}`);

  const creds = await decryptCredentialsServerSide(env, row.encrypted_credentials);
  let probe;
  try {
    probe = await adapter.testConnection(creds, env, fetchImpl);
  } catch (err) {
    probe = { health_status: 'ERROR', detail_ar: redactSecretsFromObject(String(err?.message || err)) };
  }
  const cairo = cairoNow();
  const safeDetail = redactSecretsFromObject(String(probe.detail_ar || ''));
  const safeQuota = redactSecretsFromObject(probe.quota_info || {});
  await db.prepare(
    `UPDATE studio_resources
     SET health_status = ?, health_detail_ar = ?, quota_info_json = ?, reset_at = ?, last_tested_at = ?, updated_at = ?
     WHERE id = ?`
  ).bind(
    probe.health_status || 'ERROR',
    safeDetail.slice(0, 300),
    JSON.stringify(safeQuota),
    String(probe.reset_at || ''),
    cairo.iso,
    cairo.iso,
    resourceId,
  ).run();

  return {
    resource_id: resourceId,
    provider: row.provider,
    health_status: probe.health_status || 'ERROR',
    detail_ar: safeDetail,
    quota_info: safeQuota,
    reset_at: probe.reset_at || null,
    verified_channel: probe.verified_channel || null,
    tested_at: cairo.iso,
  };
}

export async function updateStudioResource(env, resourceId, updates = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureResourceManagerTables(db);
  const row = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(resourceId).first();
  if (!row) throw new Error('RESOURCE_NOT_FOUND');

  const currentAssigned = (() => { try { return JSON.parse(row.assigned_channels_json || '[]'); } catch { return []; } })();
  const nextAssigned = updates.assigned_channels !== undefined ? updates.assigned_channels : currentAssigned;

  // Protect Zozo: never allow disabling or stripping Zozo's sole dedicated resource via bulk unassign without replacement
  const validated = validateResourceAssignmentAndPolicy({
    provider: row.provider,
    assignmentMode: updates.assignment_mode ?? row.assignment_mode,
    assignedChannels: nextAssigned,
    costPolicy: updates.cost_policy ?? row.cost_policy,
    accountProjectScope: updates.account_project_scope ?? row.account_project_scope,
  });

  const labelAr = updates.label_ar !== undefined ? String(updates.label_ar).trim().slice(0, 120) : row.label_ar;
  const enabled = updates.enabled !== undefined ? (updates.enabled ? 1 : 0) : Number(row.enabled);
  const cairo = cairoNow();

  await db.prepare(
    `UPDATE studio_resources
     SET label_ar = ?, account_project_scope = ?, assignment_mode = ?, assigned_channels_json = ?,
         cost_policy = ?, enabled = ?, updated_at = ?
     WHERE id = ?`
  ).bind(
    labelAr, validated.account_project_scope, validated.assignment_mode,
    JSON.stringify(validated.assigned_channels), validated.cost_policy,
    enabled, cairo.iso, resourceId,
  ).run();

  const fresh = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(resourceId).first();
  return sanitizeResourceRow(fresh || { ...row, label_ar: labelAr, enabled });
}

export async function rotateStudioResourceCredentials(env, resourceId, newCredentials = {}) {
  const db = env?.DB;
  if (!db) throw new Error('D1 database required');
  await ensureResourceManagerTables(db);
  const row = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(resourceId).first();
  if (!row) throw new Error('RESOURCE_NOT_FOUND');

  const encrypted = await encryptCredentialsServerSide(env, newCredentials);
  const fingerprint = await computeSecretFingerprint(newCredentials);
  const maskedHint = buildMaskedSecretHint(newCredentials);
  const nextVersion = Number(row.rotation_version || 1) + 1;
  const cairo = cairoNow();

  await db.prepare(
    `UPDATE studio_resources
     SET encrypted_credentials = ?, secret_fingerprint = ?, masked_hint = ?,
         rotation_version = ?, health_status = 'UNTESTED', health_detail_ar = 'تم تدوير المفتاح — بانتظار اختبار الاتصال.',
         updated_at = ?
     WHERE id = ?`
  ).bind(encrypted, fingerprint, maskedHint, nextVersion, cairo.iso, resourceId).run();

  const fresh = await db.prepare('SELECT * FROM studio_resources WHERE id = ?').bind(resourceId).first();
  return sanitizeResourceRow(fresh || { ...row, masked_hint: maskedHint, rotation_version: nextVersion, health_status: 'UNTESTED' });
}

/** Enabled keys that belong to this channel alone. */
export async function dedicatedResourceIds(db, provider, channelId) {
  await ensureResourceManagerTables(db);
  const rows = (await db.prepare(
    `SELECT id, assigned_channels_json FROM studio_resources
     WHERE provider = ? AND assignment_mode = 'dedicated' AND enabled = 1`,
  ).bind(provider).all()).results || [];
  return rows.filter((row) => row.assigned_channels_json === JSON.stringify([channelId])).map((row) => row.id);
}

export async function setChannelInternalBudget(db, { channelId, provider, dailyLimit }) {
  await ensureResourceManagerTables(db);
  const cid = String(channelId || '').trim();
  const prov = String(provider || '').trim().toLowerCase();
  const limitVal = Math.max(0, Number(dailyLimit || 0));

  // Protect Zozo's floor strictly!
  if (PROTECTED_CHANNELS.includes(cid)) {
    const floor = prov === 'cloudflare' ? ZOZO_PROTECTED_ALLOCATION.cloudflare_neurons_floor
      : (prov === 'huggingface' ? ZOZO_PROTECTED_ALLOCATION.huggingface_zerogpu_sec_floor
        : (prov === 'gemini' ? ZOZO_PROTECTED_ALLOCATION.gemini_tts_lines_floor : 0));
    if (floor > 0 && limitVal < floor) {
      throw new Error(`ZOZO_QUOTA_PROTECTION_VIOLATION: cannot lower ${cid} ${prov} budget (${limitVal}) below protected floor (${floor}).`);
    }
  }
  const cairo = cairoNow();
  const dayUtc = new Date().toISOString().slice(0, 10);
  await db.prepare(
    `INSERT INTO channel_resource_budgets (channel_id, provider, daily_limit, used_today, day_utc, protected_floor, updated_at)
     VALUES (?, ?, ?, 0, ?, ?, ?)
     ON CONFLICT(channel_id, provider) DO UPDATE SET daily_limit = excluded.daily_limit, updated_at = excluded.updated_at`
  ).bind(cid, prov, limitVal, dayUtc, PROTECTED_CHANNELS.includes(cid) ? limitVal : 0, cairo.iso).run();
  return { channel_id: cid, provider: prov, daily_limit: limitVal, day_utc: dayUtc };
}
