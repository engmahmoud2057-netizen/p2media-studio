/**
 * P2Media Clean Architecture — Paid Grok gateway (Infrastructure)
 * ================================================================
 * One bounded call to the Founder's Grok account, reserved on the shared daily paid ledger before it is sent.
 * Any refusal or failure returns `ok:false`, so the caller goes on to the cheaper paid route and the free backup.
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
      OR (created_at >= ? AND status = 'UNKNOWN_OUTCOME'))`)
    .bind(...[REST_AFTER_FAILURE_MS, REST_AFTER_NO_ANSWER_MS].map((ms) => new Date(Date.now() - ms).toISOString())).all();
  return (rows?.results || []).map((row) => row.model);
}

function readAnswer(data, jsonMode) {
  if (data?.status !== 'completed') return '';
  const text = (Array.isArray(data.output) ? data.output : []).filter((item) => item?.type === 'message')
    .flatMap((item) => item.content || []).filter((part) => part?.type === 'output_text').map((part) => part.text).join('').trim();
  if (!jsonMode) return text;
  try { JSON.parse(text); return text; } catch { return ''; }
}

/** Reserves one Grok call on the daily ledger. Returns the refusal, or the way to close the reservation once its outcome is known. */
export async function reserveGrokSpend(db, env, { capability, channelId, correlationId = '', idempotencyKey = '', model, estUsd }) {
  const nowIso = new Date().toISOString();
  const resId = `OMG-GRK-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const capUsd = resolveEmergencyDailyCapUsd(env);
  const refused = await reservePaidSpend(db, env, {
    resId, dayUtc: nowIso.slice(0, 10), capability, channelId, correlationId, idemKey: String(idempotencyKey || resId).slice(0, 200),
    model, estUsd, capUsd, nowIso, share: { usd: capUsd * paidGrokDailyShare(capability) },
  });
  if (refused) return { refused };
  const close = (status, actualUsd, costSource, responseId = null) => db.prepare(
    'UPDATE omega_emergency_spend_ledger SET status=?, actual_usd=?, cost_source=?, response_id=?, updated_at=? WHERE id=?',
  ).bind(status, actualUsd, costSource, responseId, new Date().toISOString(), resId).run();
  return { resId, close };
}

export async function callPaidGrok(db, env, {
  prompt, systemPrompt = '', channelId = '', employeeId = '', capability = '', correlationId = '', idempotencyKey = '',
  maxTokens = 4096, temperature = 0.35, jsonMode = true, maxTimeoutMs = 30000, leaseFence = null, fetchImpl = null,
  pictures = [], // JPEG, base64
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
  let model = null;
  try {
    await ensureEmergencySpendTable(db);
    model = choosePaidGrokModel(await readAccountListing(key, fetchFn), await restingModels(db));
  } catch { /* an unreadable listing or ledger means no model is proven usable */ }
  if (!model) return deny('GROK_NO_USABLE_MODEL');

  const { refused, resId, close } = await reserveGrokSpend(db, env, { capability, channelId, correlationId, idempotencyKey, model, estUsd });
  if (refused) return refused;
  const sentAt = Date.now();
  const note = (status, error, cost, quota) => recordAuthorizedTransportReceipt({
    provider: PAID_GROK_PROVIDER, model, status, elapsedMs: Date.now() - sentAt, error, cost, quota,
  });

  let response, data;
  try {
    response = await fetchFn(`${PAID_GROK_ORIGIN}/v1/responses`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(Math.max(1000, maxTimeoutMs - (sentAt - startedAt))),
      body: JSON.stringify({
        model,
        input: [...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []), {
          role: 'user',
          content: pictures.length ? [
            ...pictures.map((data) => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${data}`, detail: 'high' })),
            { type: 'input_text', text: prompt },
          ] : prompt,
        }],
        reasoning: { effort: paidGrokEffort(capability) },
        max_output_tokens: maxTokens,
        temperature,
        store: false,
        ...(jsonMode ? { text: { format: { type: 'json_object' } } } : {}),
      }),
    });
    if (response.ok) data = await response.json();
  } catch {
    // Sent but not answered: the money may be spent, so the reservation stays counted.
    await close('UNKNOWN_OUTCOME', null, 'NO_ANSWER').catch(() => null);
    await note(null, 'TIMEOUT_OR_TRANSPORT', 'COST_UNVERIFIED_POST_DISPATCH', 'UNVERIFIED');
    return deny('GROK_OUTCOME_UNKNOWN', { reserved_usd: estUsd });
  }
  if (!response.ok) {
    await close('FAILED', 0, `HTTP_${response.status}`).catch(() => null);
    await note(response.status, `HTTP_${response.status}`, 'REPORTED_ZERO', response.status === 429 ? 'RATE_LIMITED' : 'UNVERIFIED');
    const why = (await response.text().catch(() => '')).replace(/xai-\S+/g, '[key]').slice(0, 200);
    return deny(`GROK_HTTP_${response.status}`, { detail: why });
  }

  const cost = paidGrokCost(data?.usage) || { usd: estUsd, source: 'TOKEN_ESTIMATED' };
  const responseId = String(data?.id || '');
  const served = String(data?.model || '');
  const text = /^[A-Za-z0-9_.:-]{1,128}$/.test(responseId) && (served === model || served.startsWith(`${model}-`)) ? readAnswer(data, jsonMode) : '';
  await note(response.status, text ? null : 'UNUSABLE_ANSWER', cost.source === 'PROVIDER_REPORTED' ? 'PROVIDER_REPORTED_PAID' : 'TOKEN_ESTIMATED_PAID', 'ACCEPTED');
  const saved = await close('SETTLED', cost.usd, text ? cost.source : `${cost.source}_UNUSABLE`, responseId || null).catch(() => null);
  if (Number(saved?.meta?.changes || 0) !== 1) {
    return deny('EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', { settlement_failed: true, cost_usd: cost.usd, response_id: responseId });
  }
  if (!text) {
    const why = `status=${data?.status} model=${served} reason=${data?.incomplete_details?.reason || ''} output=${(Array.isArray(data?.output) ? data.output : []).map((item) => item?.type)}`;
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
        input_tokens: Number(data.usage?.input_tokens || 0), output_tokens: Number(data.usage?.output_tokens || 0),
        total_tokens: Number(data.usage?.total_tokens || 0), cost_usd: cost.usd, cost_evidence_source: cost.source,
      },
    },
  };
}
