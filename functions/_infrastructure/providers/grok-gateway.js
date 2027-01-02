/**
 * P2Media Clean Architecture — Paid Grok gateway (Infrastructure)
 * ================================================================
 * One bounded call to the Founder's Grok account, reserved on the shared daily paid ledger before it is sent.
 * Any refusal or failure returns `ok:false`, so the caller goes on to the cheaper paid route and the free backup.
 *
 * Writing is ordered first and collected after (https://docs.grok.com/developers/advanced-api-usage/deferred-chat-completions, read
 * 2027-01-02). The provider keeps the answer for 24 hours, so an answer slower than one request is collected by the next request
 * that needs the same piece of work, and it is paid for once.
 */

import { recordAuthorizedTransportReceipt } from '../../_studio-transport.js';
import { ensureEmergencySpendTable, refusePaidDispatch, reservePaidSpend, resolveEmergencyDailyCapUsd } from '../../_omega-paid-emergency.js';
import {
  PAID_GROK_ORIGIN,
  PAID_GROK_PROVIDER,
  choosePaidGrokModel,
  estimatePaidGrokUsd,
  isPaidGrokEnabled,
  paidGrokCost,
  paidGrokDailyShare,
  paidGrokEffort,
} from '../../_domain/provider/paid-grok-policy.js';

const LISTING_TTL_MS = 30 * 60 * 1000;
const REST_AFTER_FAILURE_MS = 60 * 60 * 1000;
const REST_AFTER_NO_ANSWER_MS = 10 * 60 * 1000;
let listingCache = null;

async function readAccountListing(key, fetchFn) {
  if (listingCache?.key === key && Date.now() - listingCache.at < LISTING_TTL_MS) return listingCache.listing;
  const response = await fetchFn(`${PAID_GROK_ORIGIN}/v1/language-models`, {
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return null;
  const listing = await response.json();
  listingCache = { key, at: Date.now(), listing };
  return listing;
}

/** Models that failed or answered unusably within the last hour rest, so Grok 5 steps back to 4.7 by itself. One slow answer rests it only until the next turn. */
async function restingModels(db) {
  const rows = await db.prepare(`SELECT DISTINCT model FROM omega_emergency_spend_ledger
    WHERE model LIKE 'grok-%' AND ((created_at >= ? AND (status = 'FAILED' OR cost_source LIKE '%_UNUSABLE'))
      OR (created_at >= ? AND status = 'UNKNOWN_OUTCOME' AND cost_source NOT LIKE 'WAITING:%'))`)
    .bind(...[REST_AFTER_FAILURE_MS, REST_AFTER_NO_ANSWER_MS].map((ms) => new Date(Date.now() - ms).toISOString())).all();
  return (rows?.results || []).map((row) => row.model);
}

/** One shape for both endpoints: the answer's text when it is complete, and its bill. */
function readAnswer(data) {
  const choice = data?.choices?.[0];
  if (choice) {
    const input = data.usage?.prompt_tokens, total = data.usage?.total_tokens;
    return {
      text: choice.finish_reason === 'stop' ? choice.message?.content : '', reason: choice.finish_reason,
      // The total also holds the reasoning, which is billed as output.
      usage: { input_tokens: input, output_tokens: total - input, total_tokens: total, cost_in_usd_ticks: data.usage?.cost_in_usd_ticks },
    };
  }
  const parts = (Array.isArray(data?.output) ? data.output : []).filter((item) => item?.type === 'message').flatMap((item) => item.content || []);
  return {
    text: data?.status === 'completed' ? parts.filter((part) => part?.type === 'output_text').map((part) => part.text).join('') : '',
    reason: data?.incomplete_details?.reason || data?.status, usage: data?.usage,
  };
}

function usableText(text, jsonMode) {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!jsonMode) return clean;
  try { JSON.parse(clean); return clean; } catch { return ''; }
}

const ORDER_MAX_MS = 15000;
const ASK_AGAIN_MS = 7000; // a request may open about fifty connections in all
const KEPT_BY_PROVIDER_MS = 23 * 60 * 60 * 1000;
const waitingFor = (print) => `WAITING:${print}`;

async function fingerprint(...parts) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
  return Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** An order of the very same work that the provider may still be holding. */
const findWaitingOrder = (db, channelId, print) => db.prepare(
  `SELECT id, model, response_id, estimated_usd FROM omega_emergency_spend_ledger
    WHERE channel_id = ? AND status = 'UNKNOWN_OUTCOME' AND cost_source = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1`,
).bind(channelId, waitingFor(print), new Date(Date.now() - KEPT_BY_PROVIDER_MS).toISOString()).first();

/** Asks for an ordered answer until it is ready or the time is over. `null`: still being written. */
async function collect(fetchFn, key, requestId, untilMs, pause) {
  for (;;) {
    const response = await fetchFn(`${PAID_GROK_ORIGIN}/v1/chat/deferred-completion/${encodeURIComponent(requestId)}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    // Not ready, busy or unreachable: the answer is still there, ask again.
    const later = !response || response.status === 202 || response.status === 429 || response.status >= 500;
    if (!later) return response;
    if (Date.now() + ASK_AGAIN_MS >= untilMs) return null;
    await pause(ASK_AGAIN_MS);
  }
}

const closer = (db, resId) => (status, actualUsd, costSource, responseId = null) => db.prepare(
  'UPDATE omega_emergency_spend_ledger SET status=?, actual_usd=?, cost_source=?, response_id=?, updated_at=? WHERE id=?',
).bind(status, actualUsd, costSource, responseId, new Date().toISOString(), resId).run();

/** Reserves one Grok call on the daily ledger. Returns the refusal, or the way to close the reservation once its outcome is known. */
export async function reserveGrokSpend(db, env, { capability, channelId, correlationId = '', idempotencyKey = '', model, estUsd }) {
  const nowIso = new Date().toISOString();
  const resId = `OMG-GRK-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const capUsd = resolveEmergencyDailyCapUsd(env);
  const refused = await reservePaidSpend(db, env, {
    resId, dayUtc: nowIso.slice(0, 10), capability, channelId, correlationId, idemKey: String(idempotencyKey || resId).slice(0, 200),
    model, estUsd, capUsd, nowIso, share: { usd: capUsd * paidGrokDailyShare(capability) },
  });
  return refused ? { refused } : { resId, close: closer(db, resId) };
}

export async function callPaidGrok(db, env, {
  prompt, systemPrompt = '', channelId = '', employeeId = '', capability = '', correlationId = '', idempotencyKey = '',
  maxTokens = 4096, temperature = 0.35, jsonMode = true, maxTimeoutMs = 30000, leaseFence = null, fetchImpl = null,
  pictures = [], // JPEG, base64
  orderName = '', // the piece of work this writes; its numbers and memories may change between two requests, the work does not
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  const deny = (code, extra = {}) => ({ ok: false, error_code: code, cost_usd: 0, ...extra });
  if (!isPaidGrokEnabled(env, { capability, channelId })) return deny('GROK_DISABLED');
  const refusal = await refusePaidDispatch(db, { leaseFence, channelId });
  if (refusal) return refusal;
  const estUsd = estimatePaidGrokUsd(systemPrompt + prompt, maxTokens, pictures.length);
  if (estUsd === null) return deny('GROK_CALL_TOO_LARGE');

  const key = String(env.XAI_API_KEY).trim();
  const fetchFn = fetchImpl || globalThis.fetch;
  const startedAt = Date.now();
  const untilMs = startedAt + maxTimeoutMs;
  const print = pictures.length ? null : await fingerprint(capability, ...(orderName ? [orderName] : [systemPrompt, prompt]));
  let waiting = null, model = null;
  try {
    await ensureEmergencySpendTable(db);
    waiting = print && await findWaitingOrder(db, channelId, print);
    model = waiting?.model || choosePaidGrokModel(await readAccountListing(key, fetchFn), await restingModels(db));
  } catch { /* an unreadable listing or ledger means no model is proven usable */ }
  if (!model) return deny('GROK_NO_USABLE_MODEL');

  const { refused, resId, close } = waiting
    ? { resId: waiting.id, close: closer(db, waiting.id) }
    : await reserveGrokSpend(db, env, { capability, channelId, correlationId, idempotencyKey, model, estUsd });
  if (refused) return refused;
  const sentAt = Date.now();
  const note = (status, error, cost, quota) => recordAuthorizedTransportReceipt({
    provider: PAID_GROK_PROVIDER, model, status, elapsedMs: Date.now() - sentAt, error, cost, quota,
  });
  const post = (path, body, waitMs) => fetchFn(`${PAID_GROK_ORIGIN}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(Math.max(1000, waitMs)),
    body: JSON.stringify({ model, temperature, ...body }),
  });
  const look = () => post('/v1/responses', {
    input: [...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), {
      role: 'user',
      content: [
        ...pictures.map((data) => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${data}`, detail: 'high' })),
        { type: 'input_text', text: prompt },
      ],
    }],
    reasoning: { effort: paidGrokEffort(capability) },
    max_output_tokens: maxTokens,
    store: false,
    ...(jsonMode ? { text: { format: { type: 'json_object' } } } : {}),
  }, untilMs - sentAt);
  const order = () => post('/v1/chat/completions', {
    messages: [...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), { role: 'user', content: prompt }],
    reasoning_effort: paidGrokEffort(capability),
    max_completion_tokens: maxTokens,
    deferred: true,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
  }, Math.min(ORDER_MAX_MS, untilMs - sentAt));

  let response, data, requestId = waiting?.response_id || '';
  try {
    if (!requestId) {
      response = await (print ? order() : look());
      if (response.ok) data = await response.json();
      requestId = String(data?.request_id || '');
      // Saved before the wait, so the answer is found again even if this request is cut off.
      if (requestId) await close('UNKNOWN_OUTCOME', null, waitingFor(print), requestId);
    }
    if (requestId) {
      response = await collect(fetchFn, key, requestId, untilMs, pause);
      if (!response) {
        await note(null, 'TIMEOUT_OR_TRANSPORT', 'COST_UNVERIFIED_POST_DISPATCH', 'UNVERIFIED');
        return deny('GROK_STILL_WRITING', { reserved_usd: estUsd });
      }
      data = response.ok ? await response.json() : null;
    }
  } catch {
    // Sent but not answered: the money may be spent, so the reservation stays counted. An order that has its number stays collectable.
    if (!requestId) await close('UNKNOWN_OUTCOME', null, 'NO_ANSWER').catch(() => null);
    await note(null, 'TIMEOUT_OR_TRANSPORT', 'COST_UNVERIFIED_POST_DISPATCH', 'UNVERIFIED');
    return deny('GROK_OUTCOME_UNKNOWN', { reserved_usd: estUsd });
  }
  if (!response.ok) {
    // A refused order cost nothing; an order that was accepted and then lost may have been billed.
    await (requestId ? close('UNKNOWN_OUTCOME', null, `LOST_HTTP_${response.status}`) : close('FAILED', 0, `HTTP_${response.status}`)).catch(() => null);
    await note(response.status, `HTTP_${response.status}`, requestId ? 'COST_UNVERIFIED_POST_DISPATCH' : 'REPORTED_ZERO', response.status === 429 ? 'RATE_LIMITED' : 'UNVERIFIED');
    const why = (await response.text().catch(() => '')).replace(/xai-\S+/g, '[key]').slice(0, 200);
    return deny(`GROK_HTTP_${response.status}`, { detail: why });
  }

  const answer = readAnswer(data);
  const cost = paidGrokCost(answer.usage) || { usd: estUsd, source: 'TOKEN_ESTIMATED' };
  const responseId = String(data?.id || '');
  const served = String(data?.model || '');
  const text = /^[A-Za-z0-9_.:-]{1,128}$/.test(responseId) && (served === model || served.startsWith(`${model}-`)) ? usableText(answer.text, jsonMode) : '';
  await note(response.status, text ? null : 'UNUSABLE_ANSWER', cost.source === 'PROVIDER_REPORTED' ? 'PROVIDER_REPORTED_PAID' : 'TOKEN_ESTIMATED_PAID', 'ACCEPTED');
  const saved = await close('SETTLED', cost.usd, text ? cost.source : `${cost.source}_UNUSABLE`, responseId || null).catch(() => null);
  if (Number(saved?.meta?.changes || 0) !== 1) {
    return deny('EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', { settlement_failed: true, cost_usd: cost.usd, response_id: responseId });
  }
  if (!text) {
    const why = `model=${served} ended=${answer.reason} length=${String(answer.text || '').length}`;
    return deny('GROK_UNUSABLE_ANSWER', { cost_usd: cost.usd, detail: why.slice(0, 200) });
  }
  await db.prepare(`INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
    VALUES (?, ?, 'PAID_GROK_USED', ?, ?, 'OK', ?, ?)`).bind(
    `OMG-AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, employeeId || 'AGT-10', channelId, correlationId || resId,
    JSON.stringify({ capability, model, response_id: responseId, cost_usd: cost.usd, cost_source: cost.source, latency_ms: Date.now() - startedAt }),
    new Date().toISOString(),
  ).run().catch(() => null);
  return {
    ok: true, provider: PAID_GROK_PROVIDER, model, text, latency_ms: Date.now() - startedAt, cost_usd: cost.usd,
    provider_response: {
      provider: PAID_GROK_PROVIDER, model, response_id: responseId, provider_returned: true,
      usage: {
        input_tokens: Number(answer.usage?.input_tokens || 0), output_tokens: Number(answer.usage?.output_tokens || 0),
        total_tokens: Number(answer.usage?.total_tokens || 0), cost_usd: cost.usd, cost_evidence_source: cost.source,
      },
    },
  };
}
