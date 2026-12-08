/**
 * P2Media V5 -> Multi-Channel Phase 1 Feature Flags & Production Protection Guard
 *
 * ALL upcoming multi-channel capabilities default strictly to FALSE (fail-closed)
 * so existing @ZozoAndCrew production behavior, 15 employees (AGT-01..AGT-15),
 * canonical voices, memories, quality gates, and $0.00 budget remain 100% unchanged.
 */

export const PROTECTED_CHANNELS = Object.freeze(['zozo_crew']);

export const DEFAULT_FEATURE_FLAGS = Object.freeze({
  MULTI_CHANNEL_FACTORY: false,
  MULTI_CHANNEL_CRON_DISPATCH: false,
  MULTI_PRODUCTION_MODES: false,
  CENTRALIZED_RESOURCE_MANAGER: false,
  DASHBOARD_V6_MULTICHANNEL_UX: false,
  PER_CHANNEL_VOICE_REGISTRY: false,
});

function parseStrictBool(val) {
  if (val === true) return true;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === '1';
}

/**
 * Resolves all feature flags from environment bindings (`env.P2MEDIA_FF_<FLAG>`).
 * Every flag defaults to FALSE unless explicitly opted in.
 */
export function resolveFeatureFlags(env = {}) {
  const resolved = {};
  for (const [name, defaultVal] of Object.entries(DEFAULT_FEATURE_FLAGS)) {
    const envKey = `P2MEDIA_FF_${name}`;
    resolved[name] = env && Object.prototype.hasOwnProperty.call(env, envKey)
      ? parseStrictBool(env[envKey])
      : Boolean(defaultVal);
  }
  return Object.freeze(resolved);
}

/**
 * Fail-closed accessor: unknown flag names ALWAYS return false.
 */
export function isFeatureEnabled(env = {}, flagName = '') {
  const key = String(flagName || '').trim();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_FEATURE_FLAGS, key)) {
    return false;
  }
  return resolveFeatureFlags(env)[key] === true;
}

/**
 * Hard protection invariant for protected production channels (`zozo_crew`).
 * Blocks deletion, canonical character/voice mutation, quality-gate weakening,
 * or non-zero budget overrides during multi-channel expansion.
 */
export function assertZozoProtectionInvariant(channelId, mutation = {}) {
  const cid = String(channelId || '').trim();
  if (!PROTECTED_CHANNELS.includes(cid)) {
    return { protected_channel: false, allowed: true };
  }
  if (mutation?.delete_channel === true) {
    throw new Error(`ZOZO_PROTECTION_VIOLATION: cannot delete protected production channel "${cid}".`);
  }
  if (mutation?.mutate_canonical_voices === true || mutation?.mutate_character_dna === true) {
    throw new Error(`ZOZO_PROTECTION_VIOLATION: cannot mutate locked voices or Character DNA of "${cid}".`);
  }
  if (mutation?.weaken_quality_gates === true) {
    throw new Error(`ZOZO_PROTECTION_VIOLATION: cannot weaken immutable quality gates for "${cid}".`);
  }
  if (mutation?.monthly_budget_usd !== undefined && Number(mutation.monthly_budget_usd) > 0) {
    throw new Error(`ZOZO_PROTECTION_VIOLATION: paid budget ($${mutation.monthly_budget_usd}) blocked; $0.00 lock active.`);
  }
  return { protected_channel: true, allowed: true };
}
