/**
 * P2Media Clean Architecture — Grok transcript gateway (Infrastructure)
 * ======================================================================
 * Writes down what a finished film really says, word by word with times, for a reviewer that cannot hear.
 * The call is reserved on the shared daily paid ledger first. Endpoint and fields: docs.grok.com (read 2027-01-02).
 */

import { recordAuthorizedTransportReceipt } from '../../_studio-transport.js';
import { ensureEmergencySpendTable, refusePaidDispatch } from '../../_omega-paid-emergency.js';
import {
  FILM_TRANSCRIPT_CAPABILITY, PAID_GROK_MAX_CALL_USD, PAID_GROK_ORIGIN, PAID_GROK_PROVIDER, estimateTranscriptUsd, isPaidGrokEnabled,
} from '../../_domain/provider/paid-grok-policy.js';
import { reserveGrokSpend } from './grok-gateway.js';

const MODEL = 'grok-voice-transcribe-2.0';
const MAX_WAIT_MS = 90000;

const deny = (code, extra = {}) => ({ ok: false, error_code: code, cost_usd: 0, ...extra });

const readWords = (data) => (Array.isArray(data?.words) ? data.words : [])
  .filter((w) => typeof w?.text === 'string' && Number.isFinite(w.start) && Number.isFinite(w.end))
  .map((w) => ({ text: w.text, start: w.start, end: w.end }));

/** `audio` is an MP3 of `seconds`. The price is by length, so it is known before the call. */
export async function transcribeWithGrok(db, env, { audio, seconds, language, channelId, fetchImpl = null }) {
  const capability = FILM_TRANSCRIPT_CAPABILITY;
  if (!isPaidGrokEnabled(env, { capability, channelId })) return deny('GROK_DISABLED');
  const usd = estimateTranscriptUsd(seconds);
  if (!(usd > 0 && usd <= PAID_GROK_MAX_CALL_USD)) return deny('GROK_CALL_TOO_LARGE');
  const refusal = await refusePaidDispatch(db, { channelId });
  if (refusal) return refusal;
  await ensureEmergencySpendTable(db);
  const { refused, close } = await reserveGrokSpend(db, env, { capability, channelId, model: MODEL, estUsd: usd });
  if (refused) return refused;

  const sentAt = Date.now();
  const note = (status, error, cost, quota) => recordAuthorizedTransportReceipt({
    provider: PAID_GROK_PROVIDER, model: MODEL, status, elapsedMs: Date.now() - sentAt, error, cost, quota,
  });
  const body = new FormData();
  body.append('model', MODEL);
  body.append('language', language);
  body.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'film.mp3'); // the provider reads only the fields before the file
  let response, data;
  try {
    response = await (fetchImpl || globalThis.fetch)(`${PAID_GROK_ORIGIN}/v1/stt`, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(MAX_WAIT_MS),
      headers: { Authorization: `Bearer ${String(env.XAI_API_KEY).trim()}` }, body,
    });
    if (response.ok) data = await response.json();
  } catch {
    await close('UNKNOWN_OUTCOME', null, 'NO_ANSWER').catch(() => null);
    await note(null, 'TIMEOUT_OR_TRANSPORT', 'COST_UNVERIFIED_POST_DISPATCH', 'UNVERIFIED');
    return deny('GROK_OUTCOME_UNKNOWN', { reserved_usd: usd });
  }
  if (!response.ok) {
    await close('FAILED', 0, `HTTP_${response.status}`).catch(() => null);
    await note(response.status, `HTTP_${response.status}`, 'REPORTED_ZERO', response.status === 429 ? 'RATE_LIMITED' : 'UNVERIFIED');
    return deny(`GROK_HTTP_${response.status}`);
  }
  const words = readWords(data);
  const saved = await close('SETTLED', usd, words.length ? 'LIST_PRICE' : 'LIST_PRICE_UNUSABLE').catch(() => null);
  await note(response.status, words.length ? null : 'UNUSABLE_ANSWER', 'LIST_PRICE_PAID', 'ACCEPTED');
  if (Number(saved?.meta?.changes || 0) !== 1) return deny('EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', { cost_usd: usd });
  return words.length ? { ok: true, model: MODEL, words, cost_usd: usd } : deny('GROK_UNUSABLE_ANSWER', { cost_usd: usd });
}
