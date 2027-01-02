/**
 * P2Media Clean Architecture — Paid Grok policy (Pure Domain, zero I/O)
 * =====================================================================
 * Single owner of when the Founder's paid Grok account may be used, which model, and how much one call may cost.
 *
 * Grok thinks up and writes episodes first; the free route is its fallback (Founder order 2027-01-02). It never judges:
 * Hajar and Khalid stay on another model, so no episode is approved by the mind that wrote it. It makes no pictures or
 * video. It shares the one daily paid ledger and never takes the last part of it, so the cheaper paid route always has
 * money left for the rest of the day.
 * Prices and model names: https://docs.grok.com/developers/models (read 2027-01-02).
 */

export const PAID_GROK_PROVIDER = 'xai_grok_paid';
export const PAID_GROK_ORIGIN = 'https://api.grok.com';
/** Best first. A model is used only when the account itself lists it, so Grok 5 starts on its own once access opens. */
export const PAID_GROK_MODELS = Object.freeze(['grok-5', 'grok-5-beta', 'grok-4.7']);
/** The dearest price the Founder approved ($ per million tokens). A model listed above it is never called. */
export const PAID_GROK_MAX_PRICE = Object.freeze({ input: 2, output: 6 });
export const PAID_GROK_MAX_CALL_USD = 0.12;
export const PAID_GROK_DAILY_SHARE = 0.7;
/** A reasoning model that answers at low effort still needs more time than the plain writer. */
export const PAID_GROK_MIN_WINDOW_MS = 30000;
const PAID_GROK_LEAD_MAX_MS = 45000;
const PAID_GROK_LEAVE_FOR_FREE_MS = 46000;
const MAX_PROMPT_TOKENS = 30000;
const REASONING_RESERVE_TOKENS = 3000;

/** Only the ideas, the words a viewer hears, and the written direction of each scene (its prompts included). Founder private messages never go to this provider. */
const CAPABILITY_EFFORT = Object.freeze({
  production_workday_episode_release: 'low',
  longform_mini_council_pitch: 'low',
  studio_scene_authoring: 'low',
});

const isOn = (value) => String(value ?? '').trim().toLowerCase() === 'true';

export function isPaidGrokEnabled(env = {}, { capability = '', channelId = '' } = {}) {
  return String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production'
    && !isOn(env?.P2MEDIA_PREVIEW_ISOLATED)
    && isOn(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED) // the Founder's one switch for all paid calls
    && Boolean(String(env?.XAI_API_KEY || '').trim())
    && channelId === 'tamanina_space'
    && Object.hasOwn(CAPABILITY_EFFORT, capability);
}

/** Time Grok may take as the first writer: it must leave the free route a full turn. 0 means the free route goes first. */
export function paidGrokLeadWindowMs(remainingMs) {
  const spare = Math.min(PAID_GROK_LEAD_MAX_MS, Number(remainingMs) - PAID_GROK_LEAVE_FOR_FREE_MS);
  return spare >= PAID_GROK_MIN_WINDOW_MS ? spare : 0;
}

export const paidGrokEffort = (capability) => CAPABILITY_EFFORT[capability] || 'low';

/** `listing`: the account's own GET /v1/language-models. Prices there are US cents per 100 million tokens. */
export function choosePaidGrokModel(listing, unhealthyModels = []) {
  const offered = new Map();
  for (const entry of Array.isArray(listing?.models) ? listing.models : []) {
    for (const name of [entry?.id, ...(Array.isArray(entry?.aliases) ? entry.aliases : [])]) offered.set(name, entry);
  }
  for (const model of PAID_GROK_MODELS) {
    const entry = offered.get(model);
    if (!entry || unhealthyModels.includes(model)) continue;
    const input = Number(entry.prompt_text_token_price) / 10000;
    const output = Number(entry.completion_text_token_price) / 10000;
    if (input > 0 && output > 0 && input <= PAID_GROK_MAX_PRICE.input && output <= PAID_GROK_MAX_PRICE.output) return model;
  }
  return null;
}

/** Worst case at the approved maximum price, or null when one call would be too large or too dear. */
export function estimatePaidGrokUsd(promptText, maxOutputTokens) {
  const input = Math.ceil(String(promptText || '').length / 2.5);
  if (input > MAX_PROMPT_TOKENS) return null;
  const usd = (input * PAID_GROK_MAX_PRICE.input + (maxOutputTokens + REASONING_RESERVE_TOKENS) * PAID_GROK_MAX_PRICE.output) / 1e6;
  return usd <= PAID_GROK_MAX_CALL_USD ? Number(usd.toFixed(6)) : null;
}

/** The billed cost the provider reports; else computed from tokens at the maximum approved price. */
export function paidGrokCost(usage) {
  const ticks = usage?.cost_in_usd_ticks;
  if (Number.isFinite(ticks) && ticks >= 0) return { usd: Number((ticks / 1e10).toFixed(6)), source: 'PROVIDER_REPORTED' };
  const input = Number(usage?.input_tokens), output = Number(usage?.output_tokens);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
  return { usd: Number(((input * PAID_GROK_MAX_PRICE.input + output * PAID_GROK_MAX_PRICE.output) / 1e6).toFixed(6)), source: 'TOKEN_ESTIMATED' };
}

export function isApprovedPaidGrokReceipt(provider, usage) {
  return provider === PAID_GROK_PROVIDER
    && ['PROVIDER_REPORTED', 'TOKEN_ESTIMATED'].includes(usage?.cost_evidence_source)
    && typeof usage?.cost_usd === 'number' && usage.cost_usd >= 0 && usage.cost_usd <= PAID_GROK_MAX_CALL_USD;
}
