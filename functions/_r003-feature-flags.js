/**
 * P2Media R003 — Independent Backend & UI Feature Flags (Pure Domain, Fail-Closed)
 * ================================================================================
 * Pure zero-I/O flag resolver enforcing R003 Section 7 rollout safety:
 *   1. Separate backend and UI flags; every flag defaults strictly to FALSE.
 *   2. Unknown flag names always return FALSE.
 *   3. Kill switch (`killSwitchActive === true`) or unsafe un-isolated preview forces ALL flags OFF.
 *   4. Supports per-business cohort allowlist (`P2MEDIA_R003_COHORT_BUSINESSES`) for smallest-cohort canary.
 *   5. Zero additional top-level `wrangler.toml` variables required (reads hydrated `P2MEDIA_FF_*` keys).
 */

export const R003_BACKEND_DEFAULT_FLAGS = Object.freeze({
  R003_PROVIDER_POLICY_V2: false,
  R003_SCOPED_LEASE_FENCE_V2: false,
  R003_CANONICAL_WORKFLOW_STATE_V2: false,
  R003_READ_CONTRACT_V2: false,
  R003_SHADOW_REPLAY_ONLY: false,
});

export const R003_UI_DEFAULT_FLAGS = Object.freeze({
  R003_UI_READ_SHELL_V2: false,
  R003_UI_COMMAND_GATE_V2: false,
});

export const R003_DEFAULT_FEATURE_FLAGS = Object.freeze({
  ...R003_BACKEND_DEFAULT_FLAGS,
  ...R003_UI_DEFAULT_FLAGS,
});

function parseStrictBool(val) {
  if (val === true) return true;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === '1';
}

function isUnsafeSharedPreview(env = {}) {
  const branch = String(env?.CF_PAGES_BRANCH || '').trim();
  const runtimeEnv = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase();
  const isPreview = Boolean(branch && branch !== 'main') || runtimeEnv === 'preview';
  if (!isPreview) return false;
  return String(env?.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() !== 'true';
}

export function resolveR003CohortAllowlist(env = {}) {
  const raw = String(env?.P2MEDIA_R003_COHORT_BUSINESSES || '').trim();
  if (!raw) return Object.freeze([]);
  const ids = [...new Set(
    raw.split(',')
      .map((s) => s.trim())
      .filter((s) => /^[a-z0-9_-]{2,64}$/i.test(s)),
  )];
  // A founder-registered channel joins an active cohort; it never creates one.
  return Object.freeze(ids.length ? [...ids, ...(env?.REGISTERED_CHANNEL_IDS || [])] : ids);
}

/**
 * Resolves R003 backend and UI flags independently, strictly fail-closed.
 * Turning on a backend flag NEVER turns on a UI flag, and vice versa.
 */
export function resolveR003FeatureFlags(env = {}, {
  killSwitchActive = false,
  businessId = null,
} = {}) {
  const forcedOff = killSwitchActive === true || isUnsafeSharedPreview(env);
  const cohort = resolveR003CohortAllowlist(env);
  const cohortBlocked = Boolean(
    cohort.length > 0
    && (!businessId || !cohort.includes(String(businessId).trim())),
  );

  const backend = {};
  for (const [name, defVal] of Object.entries(R003_BACKEND_DEFAULT_FLAGS)) {
    const envKey = `P2MEDIA_FF_${name}`;
    const rawOn = env && Object.prototype.hasOwnProperty.call(env, envKey)
      ? parseStrictBool(env[envKey])
      : Boolean(defVal);
    backend[name] = !forcedOff && !cohortBlocked && rawOn;
  }

  const ui = {};
  for (const [name, defVal] of Object.entries(R003_UI_DEFAULT_FLAGS)) {
    const envKey = `P2MEDIA_FF_${name}`;
    const rawOn = env && Object.prototype.hasOwnProperty.call(env, envKey)
      ? parseStrictBool(env[envKey])
      : Boolean(defVal);
    ui[name] = !forcedOff && !cohortBlocked && rawOn;
  }

  return Object.freeze({
    backend: Object.freeze(backend),
    ui: Object.freeze(ui),
    all: Object.freeze({ ...backend, ...ui }),
    forced_off: forcedOff,
    cohort_restricted: cohort.length > 0,
    cohort_allowed: !cohortBlocked,
  });
}

export function isR003FlagEnabled(env = {}, flagName = '', opts = {}) {
  const key = String(flagName || '').trim();
  if (!Object.prototype.hasOwnProperty.call(R003_DEFAULT_FEATURE_FLAGS, key)) {
    return false;
  }
  return resolveR003FeatureFlags(env, opts).all[key] === true;
}
