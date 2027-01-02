/**
 * P2Media Clean Architecture — Paid Grok policy (Pure Domain, zero I/O)
 * =====================================================================
 * Single owner of when the Founder's paid Grok account may be used, which model, and how much one call may cost.
 *
 * Grok leads from the morning council to the last scene; the free route is its fallback (Founder order 2027-01-02). It never judges
 * what an episode says: Hajar and Khalid stay on another model, so no text is approved by the mind that wrote it. When every Google
 * reviewer is down, it checks how the finished film came out. It makes no pictures, video or voices: the narrator is always
 * Google's voice (Founder order 2027-01-02).
 * It shares the one daily paid ledger. Writing never takes the last part of it; finishing a film that is already written may.
 * Prices and model names: https://docs.grok.com/developers/models (read 2027-01-02).
 */

export const PAID_GROK_PROVIDER = 'xai_grok_paid';
export const PAID_GROK_ORIGIN = 'https://api.grok.com';
/** A text model by its public name. Dated, coding and image models have longer names and never match. */
const GROK_TEXT_MODEL = /^grok-(\d+(?:\.\d+)?)(-beta)?$/;
/** Below this the free writer is the better one. */
const GROK_MIN_VERSION = 4.5;
/** The dearest price the Founder approved ($ per million tokens). A model listed above it is never called. */
export const PAID_GROK_MAX_PRICE = Object.freeze({ input: 2, output: 6 });
export const PAID_GROK_MAX_CALL_USD = 0.12;
export const PAID_GROK_DAILY_SHARE = 0.85;
/** The council and its tasks stop earlier, so a busy morning always leaves Grok money to write the episodes. */
const COUNCIL_DAILY_SHARE = 0.4;
/** A reasoning model that answers at low effort still needs more time than the plain writer. */
export const PAID_GROK_MIN_WINDOW_MS = 30000;
/** Three episode ideas were still being written after 42s (2027-01-02 18:31), and the answer was lost. */
const PAID_GROK_LEAD_MAX_MS = 80000;
/** Enough for one quick backup answer. Keeping 46s here made Grok lose its turn, unseen, after a slow start (2027-01-02 18:16). */
const PAID_GROK_LEAVE_FOR_FREE_MS = 14000;
const MAX_PROMPT_TOKENS = 30000;
const REASONING_RESERVE_TOKENS = 3000;
/** The documentation gives no count for one picture; this is the safe side until bills show it. */
const PICTURE_TOKENS = 2000;
/** https://docs.grok.com/developers/models (read 2027-01-02): transcription $0.10 an hour. */
const TRANSCRIPT_USD_PER_SEC = 0.10 / 3600;

export const FILM_REVIEW_CAPABILITY = 'studio_final_av_qa';
export const FILM_TRANSCRIPT_CAPABILITY = 'studio_film_transcript';

const COUNCIL_CAPABILITIES = new Set([
  'public_youtube_council_decision', 'live_workday_council', 'live_workday_task', 'council_planning', 'council_novelty_retry',
]);
/** The council's ideas and work, the words a viewer hears, and the written direction of each scene (its prompts included). Founder private messages never go to this provider. */
const CAPABILITY_EFFORT = Object.freeze({
  ...Object.fromEntries([...COUNCIL_CAPABILITIES].map((name) => [name, 'low'])),
  production_workday_episode_release: 'low',
  longform_mini_council_pitch: 'low',
  studio_scene_authoring: 'low',
  [FILM_REVIEW_CAPABILITY]: 'low',
  [FILM_TRANSCRIPT_CAPABILITY]: 'low',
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

/** Time Grok may take as the first writer, leaving time for one backup answer. 0 means too little is left for Grok to finish. */
export function paidGrokLeadWindowMs(remainingMs) {
  const spare = Math.min(PAID_GROK_LEAD_MAX_MS, Number(remainingMs) - PAID_GROK_LEAVE_FOR_FREE_MS);
  return spare >= PAID_GROK_MIN_WINDOW_MS ? spare : 0;
}

const FINISHING_CAPABILITIES = new Set([FILM_REVIEW_CAPABILITY, FILM_TRANSCRIPT_CAPABILITY]);

export function paidGrokDailyShare(capability) {
  if (FINISHING_CAPABILITIES.has(capability)) return 1;
  return COUNCIL_CAPABILITIES.has(capability) ? COUNCIL_DAILY_SHARE : PAID_GROK_DAILY_SHARE;
}

export const paidGrokEffort = (capability) => CAPABILITY_EFFORT[capability] || 'low';

/**
 * The highest version the account itself lists, a finished version before its beta (Founder order 2027-01-02).
 * `listing`: the account's own GET /v1/language-models. Prices there are US cents per 100 million tokens.
 */
export function choosePaidGrokModel(listing, unhealthyModels = []) {
  const offered = [];
  for (const entry of Array.isArray(listing?.models) ? listing.models : []) {
    for (const model of [entry?.id, ...(Array.isArray(entry?.aliases) ? entry.aliases : [])]) {
      const [, version, beta] = GROK_TEXT_MODEL.exec(model) || [];
      if (Number(version) >= GROK_MIN_VERSION) offered.push({ model, entry, rank: Number(version) - (beta ? 0.001 : 0) });
    }
  }
  for (const { model, entry } of offered.sort((a, b) => b.rank - a.rank)) {
    if (unhealthyModels.includes(model)) continue;
    const input = Number(entry.prompt_text_token_price) / 10000;
    const output = Number(entry.completion_text_token_price) / 10000;
    if (input > 0 && output > 0 && input <= PAID_GROK_MAX_PRICE.input && output <= PAID_GROK_MAX_PRICE.output) return model;
  }
  return null;
}

/** Worst case at the approved maximum price, or null when one call would be too large or too dear. */
export function estimatePaidGrokUsd(promptText, maxOutputTokens, pictures = 0) {
  const input = Math.ceil(String(promptText || '').length / 2.5) + pictures * PICTURE_TOKENS;
  if (input > MAX_PROMPT_TOKENS) return null;
  const usd = (input * PAID_GROK_MAX_PRICE.input + (maxOutputTokens + REASONING_RESERVE_TOKENS) * PAID_GROK_MAX_PRICE.output) / 1e6;
  return usd <= PAID_GROK_MAX_CALL_USD ? Number(usd.toFixed(6)) : null;
}

export const estimateTranscriptUsd = (seconds) => Number((seconds * TRANSCRIPT_USD_PER_SEC).toFixed(6));

/** A reviewer's name as it appears in a saved verdict. */
export const isGrokReviewer = (model) => Number(GROK_TEXT_MODEL.exec(String(model || ''))?.[1]) >= GROK_MIN_VERSION;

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
