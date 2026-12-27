/**
 * P2Media Clean Architecture — OMEGA Foundation Pure Contract, FSM & Flag Policies (Domain)
 * ==========================================================================================
 */

import { CREATOR_AGENTS_10, uid } from "../media/creator-core-policies.js";

export const OMEGA_CONTRACT_POLICY = Object.freeze({
  version: '1.0.0-phase1',
  expected_employee_count: 16,
  additional_spend_usd_max: 0,
  billing_activation_allowed: false,
  autonomous_code_modification_allowed: false,
  research_gpu_seconds_max: 0,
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
export const ALLOWED_CALL_CATEGORY_SET = new Set(OMEGA_ALLOWED_CALL_CATEGORIES);

export const OMEGA_TASK_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['LEASED', 'RUNNING', 'CANCELLED_KILL_SWITCH']),
  LEASED: Object.freeze(['RUNNING', 'CHECKPOINTED', 'OUTCOME_UNVERIFIED', 'FAILED', 'CANCELLED_KILL_SWITCH']),
  RUNNING: Object.freeze(['CHECKPOINTED', 'OUTCOME_UNVERIFIED', 'COMPLETED', 'FAILED', 'CANCELLED_KILL_SWITCH']),
  CHECKPOINTED: Object.freeze(['LEASED', 'PENDING', 'CANCELLED_KILL_SWITCH']),
  OUTCOME_UNVERIFIED: Object.freeze(['COMPLETED', 'FAILED', 'PENDING', 'CANCELLED_KILL_SWITCH']),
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

export function parseStrictBool(val) {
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

export async function sha256Hex(str) {
  const buf = new TextEncoder().encode(String(str));
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

