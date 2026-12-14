/**
 * P2Media OMEGA — Consolidated Non-Secret JSON Env Config Hydrator
 * ================================================================
 * Keeps total Cloudflare Pages environment variables well below the 64 Free-tier
 * ceiling (targeting < 50 including all Dashboard encrypted Secrets) by grouping
 * non-secret P2MEDIA_* settings into validated < 5 KB JSON variables:
 *   - P2MEDIA_RUNTIME_CONFIG_JSON
 *   - P2MEDIA_TELEGRAM_CONFIG_JSON
 *
 * Security invariants:
 *   - Never accepts or overwrites secret/credential keys (`API_KEY`, `TOKEN`, `SECRET`, `PASSWORD`, `PRIVATE_KEY`).
 *   - Explicit top-level `env[key]` values (Secrets or test overrides) ALWAYS take precedence.
 *   - Rejects malformed JSON or payloads >= 5,000 bytes safely without throwing.
 */

export const CONSOLIDATED_ENV_KEYS = Object.freeze([
  'P2MEDIA_RUNTIME_CONFIG_JSON',
  'P2MEDIA_TELEGRAM_CONFIG_JSON',
]);

export const MAX_CONSOLIDATED_VAR_BYTES = 5000;

const FORBIDDEN_SECRET_KEY_RE = /(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY|BRIDGE_KEY|REFRESH)/i;
const FORBIDDEN_SECRET_VALUE_RE = /(?:sk-or-v1-|sk-orca-|rc_live_|AIzaSy|AQ\.[A-Za-z0-9_-]{20,}|ghp_|github_pat_|"d"\s*:\s*"[A-Za-z0-9_-]{4,}")/;
const ALLOWED_CONFIG_KEY_RE = /^P2MEDIA_[A-Z0-9_]{2,80}$/;

export function parseValidatedConfigJson(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  if (new TextEncoder().encode(raw).length >= MAX_CONSOLIDATED_VAR_BYTES) return {};
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const clean = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (!ALLOWED_CONFIG_KEY_RE.test(key) || FORBIDDEN_SECRET_KEY_RE.test(key)) continue;
    if (typeof val !== 'string') continue;
    if (FORBIDDEN_SECRET_VALUE_RE.test(val)) continue;
    clean[key] = val;
  }
  return clean;
}

export function hydrateEnvConfig(env) {
  if (!env || typeof env !== 'object') return env;
  const merged = {};
  for (const bundleKey of CONSOLIDATED_ENV_KEYS) {
    const raw = env[bundleKey];
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const entries = parseValidatedConfigJson(raw);
    for (const [k, v] of Object.entries(entries)) {
      if (env[k] === undefined) {
        merged[k] = v;
      }
    }
  }
  const entries = Object.entries(merged);
  if (entries.length === 0) return env;
  if (Object.isExtensible(env)) {
    let allApplied = true;
    for (const [k, v] of entries) {
      try {
        env[k] = v;
        if (env[k] !== v) allApplied = false;
      } catch {
        allApplied = false;
      }
    }
    if (allApplied) return env;
  }
  return { ...merged, ...env };
}
