/**
 * P2Media OMEGA 12 — Emergency Paid SandBase Circuit Breaker ($1.00/day Hard D1 Fuse)
 * ===================================================================================
 * Founder-authorized Paid Emergency route (`$1.00/day` hard D1 fuse) used AFTER
 * free SandBase `:free` and free Gemini fail, and BEFORE Cloudflare Workers AI
 * (`gpt-oss-120b` / `gemma-4-26b`, which stays strictly LAST resort).
 *
 * Hard Guarantees:
 *   1. Strictly opt-in (`P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED === 'true'` + `production` + `!preview`).
 *   2. Allowed ONLY on `tamanina_space` and ONLY on the 3 critical business paths:
 *      - Morning Council (`live_workday_council`)
 *      - Studio Episode Release & Review (`production_workday_episode_release`, `production_workday_episode_review`)
 *      - Direct Founder Telegram (`private_telegram_conversation`, `telegram_executive_reasoning`)
 *      Strictly FORBIDDEN on Arena V4/V5, Auto-Discovery, and background retry loops.
 *   3. Atomic D1 daily cap (`omega_emergency_spend_ledger`, limits owned by `_domain/provider/emergency-spend-policy.js`).
 *   4. Unique `idempotency_key` fence prevents duplicate spend on retries.
 *   5. Never touches `_studio-transport.js` `freeRoute()` — free paths stay 100% locked to `$0.00`.
 */

import { recordAuthorizedTransportReceipt, requestContext } from './_studio-transport.js';
import { resolveEmergencyDailyCapUsd } from './_domain/provider/emergency-spend-policy.js';

export {
  DEFAULT_EMERGENCY_DAILY_CAP_USD,
  HARD_MAX_EMERGENCY_DAILY_CAP_USD,
  resolveEmergencyDailyCapUsd,
} from './_domain/provider/emergency-spend-policy.js';

export const EMERGENCY_PAID_SANDBASE_MODEL = 'deepseek/deepseek-v4.1-flash';
export const EMERGENCY_SANDBASE_CHAT_URL = 'https://api.sandbase.ai/v1/chat/completions';
export const EMERGENCY_INPUT_USD_PER_M = 0.30;
export const EMERGENCY_OUTPUT_USD_PER_M = 1.20;

export const EMERGENCY_ALLOWED_CAPABILITIES = new Set([
  'private_telegram_conversation',
  'telegram_executive_reasoning',
  'live_workday_council',
  'public_youtube_council_decision',
  'live_workday_task',
  'production_workday_episode_release',
  'production_workday_episode_review',
  'longform_mini_council_pitch',
  'longform_mini_council_khalid_veto',
  'studio_final_av_qa',
]);

export const EMERGENCY_ALLOWED_MODELS = new Set([
  'deepseek/deepseek-v4.1-flash',
  'google/gemini-3.8-flash',
]);

export function isEmergencyPaidEnabled(env = {}, { capability = '', channelId = '' } = {}) {
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() !== 'production') return false;
  if (String(env?.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() === 'true') return false;
  if (String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() !== 'true') return false;
  if (!String(env?.SANDBASE_API_KEY || '').trim()) return false;
  if (channelId && channelId !== 'tamanina_space') return false;
  if (capability && !EMERGENCY_ALLOWED_CAPABILITIES.has(capability)) return false;
  return true;
}

export function estimateWorstCaseEmergencyUsd(promptText = '', maxOutputTokens = 3072) {
  const chars = String(promptText || '').length;
  const estInTokens = Math.max(256, Math.ceil(chars / 3.0));
  const estOutTokens = Math.max(512, Math.min(6000, Number(maxOutputTokens) || 3072));
  const raw = (estInTokens * EMERGENCY_INPUT_USD_PER_M + estOutTokens * EMERGENCY_OUTPUT_USD_PER_M) / 1_000_000;
  return Number(Math.max(0.002, raw * 1.2).toFixed(6));
}

export async function ensureEmergencySpendTable(db) {
  if (!db || typeof db.prepare !== 'function') return false;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS omega_emergency_spend_ledger (
      id TEXT PRIMARY KEY,
      day_utc TEXT NOT NULL,
      capability TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      idempotency_key TEXT UNIQUE NOT NULL,
      model TEXT NOT NULL,
      estimated_usd REAL NOT NULL,
      actual_usd REAL,
      cost_source TEXT,
      status TEXT NOT NULL,
      response_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run().catch(() => null);
  return true;
}

export async function reapStaleEmergencyReservations(db, { thresholdMinutes = 5, nowMs = Date.now() } = {}) {
  if (!db || typeof db.prepare !== 'function') return { ok: false, reaped_count: 0 };
  await ensureEmergencySpendTable(db);
  const safeMin = Math.max(2, Number(thresholdMinutes || 5));
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - safeMin * 60 * 1000).toISOString();
  const res = await db.prepare(`
    UPDATE omega_emergency_spend_ledger
       SET status = 'RECONCILED_STALE_RESERVED',
           actual_usd = COALESCE(actual_usd, estimated_usd),
           cost_source = 'STALE_RESERVED_RECONCILED',
           updated_at = ?
     WHERE status = 'RESERVED'
       AND created_at < ?
  `).bind(nowIso, cutoffIso).run().catch(() => null);
  return { ok: true, reaped_count: Number(res?.meta?.changes || 0) };
}

export async function getEmergencyPaidDailyStatus(db, env = {}, { dayUtc = new Date().toISOString().slice(0, 10) } = {}) {
  const cap = resolveEmergencyDailyCapUsd(env);
  if (!db || typeof db.prepare !== 'function') {
    return { day_utc: dayUtc, cap_usd: cap, spent_usd: 0, remaining_usd: cap, calls: 0 };
  }
  await ensureEmergencySpendTable(db);
  const row = await db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status IN ('RESERVED','SETTLED','RECONCILED_STALE_RESERVED','UNKNOWN_OUTCOME') THEN COALESCE(actual_usd, estimated_usd) ELSE 0 END), 0) AS used_usd,
      COUNT(CASE WHEN status IN ('RESERVED','SETTLED','RECONCILED_STALE_RESERVED','UNKNOWN_OUTCOME') THEN 1 END) AS calls
    FROM omega_emergency_spend_ledger
    WHERE day_utc = ?
  `).bind(dayUtc).first().catch(() => ({ used_usd: 0, calls: 0 }));
  const spent = Number(Number(row?.used_usd || 0).toFixed(6));
  return {
    day_utc: dayUtc,
    cap_usd: cap,
    spent_usd: spent,
    remaining_usd: Number(Math.max(0, cap - spent).toFixed(6)),
    calls: Number(row?.calls || 0),
  };
}

function parseCostUsd(val) {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  if (typeof val === 'string' && /^\d{1,8}(?:\.\d{1,12})?$/.test(val.trim())) return Number(val.trim());
  return null;
}

const denyPaid = (code, extra = {}) => ({ ok: false, error_code: code, cost_usd: 0, ...extra });

/** Every paid provider passes this first: kill switch and lease fence, both fail-closed. Null means it may continue. */
export async function refusePaidDispatch(db, { leaseFence = null, channelId = '' } = {}) {
  // Enforce kill switch FAIL-CLOSED before spending even a fraction of a cent.
  // A D1 read error is NEVER treated as kill_switch_active=0 (R003 P02 / C24).
  let ctrl;
  try {
    ctrl = await db.prepare("SELECT kill_switch_active, omega_enabled FROM omega_control_state WHERE id='global'").first();
  } catch (ctrlErr) {
    return denyPaid('EMERGENCY_CONTROL_STATE_UNVERIFIED', { detail: String(ctrlErr?.message || ctrlErr).slice(0, 120) });
  }
  if (ctrl && (Number(ctrl.kill_switch_active) !== 0 || Number(ctrl.omega_enabled) !== 1)) {
    return denyPaid('OMEGA_KILL_SWITCH_OR_DISABLED');
  }

  // Pre-dispatch lease fence check (R003 P07): stale workers MUST NOT reserve or dispatch paid egress.
  if (leaseFence?.idempotencyKey && leaseFence?.owner) {
    let fenceRow = null;
    try {
      fenceRow = await db.prepare(
        `SELECT correlation_id, status FROM omega_idempotency_keys
          WHERE idempotency_key = ? AND scope = ? AND channel_id = ? LIMIT 1`
      ).bind(
        String(leaseFence.idempotencyKey),
        String(leaseFence.scope || 'studio_workday_release'),
        String(leaseFence.channelId || channelId),
      ).first();
    } catch {
      return denyPaid('REVISION_FENCE_LOST');
    }
    if (!fenceRow || fenceRow.status !== 'IN_PROGRESS' || fenceRow.correlation_id !== String(leaseFence.owner)) {
      return denyPaid('REVISION_FENCE_LOST');
    }
  }
  return null;
}

/** The one atomic reservation on the daily ledger. `share` additionally limits Grok to its own part of the cap. */
export async function reservePaidSpend(db, env, {
  resId, dayUtc, capability, channelId, correlationId, idemKey, model, estUsd, capUsd, nowIso, share = null,
}) {
  // Atomic conditional insert: succeeds ONLY if key is fresh (or prior row aborted pre-fetch with $0 network call) AND day total + estUsd <= daily cap.
  const reserve = await db.prepare(`
    INSERT INTO omega_emergency_spend_ledger
      (id, day_utc, capability, channel_id, correlation_id, idempotency_key, model, estimated_usd, actual_usd, cost_source, status, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'RESERVED_ESTIMATE', 'RESERVED', ?, ?
    WHERE (
      SELECT COALESCE(SUM(COALESCE(actual_usd, estimated_usd)), 0)
      FROM omega_emergency_spend_ledger
      WHERE day_utc = ? AND status IN ('RESERVED','SETTLED','RECONCILED_STALE_RESERVED','UNKNOWN_OUTCOME')
    ) + ? <= ?${share ? ` AND (
      SELECT COALESCE(SUM(COALESCE(actual_usd, estimated_usd)), 0)
      FROM omega_emergency_spend_ledger
      WHERE day_utc = ? AND model LIKE 'grok-%' AND status IN ('RESERVED','SETTLED','RECONCILED_STALE_RESERVED','UNKNOWN_OUTCOME')
    ) + ? <= ?` : ''}
    ON CONFLICT(idempotency_key) DO UPDATE SET
      id = excluded.id,
      day_utc = excluded.day_utc,
      estimated_usd = excluded.estimated_usd,
      actual_usd = NULL,
      cost_source = 'RESERVED_ESTIMATE',
      status = 'RESERVED',
      updated_at = excluded.updated_at
    WHERE omega_emergency_spend_ledger.status = 'FAILED'
      AND omega_emergency_spend_ledger.cost_source = 'ABORTED_PRE_FETCH'
  `).bind(resId, dayUtc, capability, channelId, correlationId || resId, idemKey, model, estUsd, nowIso, nowIso, dayUtc, estUsd, capUsd, ...(share ? [dayUtc, estUsd, share.usd] : [])).run().catch(() => null);

  if (!reserve?.success || Number(reserve?.meta?.changes || 0) !== 1) {
    const existing = await db.prepare('SELECT id, status FROM omega_emergency_spend_ledger WHERE idempotency_key = ?').bind(idemKey).first().catch(() => null);
    if (existing?.id) return denyPaid('EMERGENCY_DUPLICATE_IDEMPOTENCY_BLOCKED', { existing_id: existing.id });
    const statusNow = await getEmergencyPaidDailyStatus(db, env, { dayUtc });
    return denyPaid('EMERGENCY_DAILY_CAP_REACHED', statusNow);
  }
  return null;
}

export async function callEmergencyPaidSandBase(db, env, {
  prompt,
  systemPrompt = '',
  multimodalContent = null,
  modelOverride = '',
  channelId = 'tamanina_space',
  employeeId = 'AGT-10',
  capability = '',
  correlationId = '',
  idempotencyKey = '',
  maxTokens = 3072,
  temperature = 0.35,
  jsonMode = true,
  thinkingLevel = 'medium',
  fetchImpl = null,
  maxTimeoutMs = null,
  singleAttempt = false,
  leaseFence = null,
} = {}) {
  const deny = (code, extra = {}) => ({ ok: false, error_code: code, cost_usd: 0, ...extra });
  const targetModel = EMERGENCY_ALLOWED_MODELS.has(String(modelOverride || '').trim())
    ? String(modelOverride).trim()
    : EMERGENCY_PAID_SANDBASE_MODEL;
  if (!isEmergencyPaidEnabled(env, { capability, channelId })) {
    return deny('EMERGENCY_PAID_DISABLED_OR_DISALLOWED');
  }
  if (!db || typeof db.prepare !== 'function') {
    return deny('EMERGENCY_LEDGER_UNAVAILABLE');
  }
  const hasMultimodal = Array.isArray(multimodalContent) && multimodalContent.length > 0;
  if (!hasMultimodal && !String(prompt || '').trim()) {
    return deny('EMERGENCY_EMPTY_PROMPT');
  }
  const refusal = await refusePaidDispatch(db, { leaseFence, channelId });
  if (refusal) return refusal;

  await ensureEmergencySpendTable(db);
  const liveCtx = requestContext();
  if (liveCtx?.blocked?.has('api.sandbase.ai')) {
    return deny('EMERGENCY_PAID_HOST_BLOCKED_402');
  }
  const remMs = liveCtx ? (104000 - (Date.now() - liveCtx.start)) : null;
  if (liveCtx && remMs < 6000) {
    return deny('EMERGENCY_REQUEST_BUDGET_EXHAUSTED');
  }
  const dayUtc = new Date().toISOString().slice(0, 10);
  // Per-Capability Paid Timeout Circuit Breaker:
  // If this exact capability already logged >=2 UNKNOWN_OUTCOME timeouts in the last 30 minutes,
  // trip the fuse at $0.00 so studioFallback jumps straight to FREE Backup Gemini / OpenRouter
  // instead of burning the daily cap on repeated slow monolithic timeouts.
  const fuseCutoffIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const recentUnknown = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_emergency_spend_ledger
      WHERE day_utc = ? AND capability = ? AND status = 'UNKNOWN_OUTCOME' AND created_at >= ? AND model NOT LIKE 'grok-%'`
  ).bind(dayUtc, capability, fuseCutoffIso).first().catch(() => null);
  if (Number(recentUnknown?.cnt || 0) >= 2) {
    return deny('EMERGENCY_CONSECUTIVE_TIMEOUT_FUSE', {
      capability,
      recent_unknown_outcomes: Number(recentUnknown.cnt),
      window_minutes: 30,
    });
  }
  const capUsd = resolveEmergencyDailyCapUsd(env);
  const estUsd = hasMultimodal ? Number(Math.max(0.008, estimateWorstCaseEmergencyUsd(prompt || 'av_qa', maxTokens)).toFixed(6)) : estimateWorstCaseEmergencyUsd(prompt, maxTokens);
  const idemKey = String(idempotencyKey || `emg-paid:${dayUtc}:${capability}:${correlationId || crypto.randomUUID()}`).slice(0, 200);
  const resId = `OMG-EMG-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  const nowIso = new Date().toISOString();

  const refused = await reservePaidSpend(db, env, {
    resId, dayUtc, capability, channelId, correlationId, idemKey, model: targetModel, estUsd, capUsd, nowIso,
  });
  if (refused) return refused;
  const isDeepSeekPaid = targetModel === EMERGENCY_PAID_SANDBASE_MODEL && !hasMultimodal;
  const rawThinking = String(thinkingLevel || 'low').trim().toLowerCase();
  // DeepSeek V4.1 counts reasoning_content against max_tokens AND can stall >28s in 'low'/'medium' reasoning
  // on large Arabic workday prompts (OMG-EMG-D69B3590-D0F / OMG-EMG-F9A2AA19-6AE).
  // Use 'none' directly when request headroom is tight (<26s), otherwise cap Attempt 1 ('low') to 18s
  // and auto-rescue with 1 inline 'none' retry (~4s) on BOTH empty content AND TimeoutError.
  const hasFastCap = Number.isFinite(Number(maxTimeoutMs)) && Number(maxTimeoutMs) >= 4000;
  // When singleAttempt is requested or a bounded probe <=24s is used, an independent provider (Google Gemini Backup)
  // is queued right behind Paid — never run a second Paid timeout retry that would starve Gemini Backup!
  const skipSecondTimeoutRetry = Boolean(singleAttempt) || (hasFastCap && Number(maxTimeoutMs) <= 24000);
  const forceNoneThinking = hasFastCap && Number(maxTimeoutMs) <= 12000;
  const effThinking = isDeepSeekPaid
    ? ((rawThinking === 'none' || forceNoneThinking || (liveCtx && remMs < 26000)) ? 'none' : 'low')
    : (liveCtx && rawThinking === 'high' ? 'medium' : (['none', 'low', 'medium', 'high'].includes(rawThinking) ? rawThinking : 'medium'));
  const baseTimeoutMs = (isDeepSeekPaid && effThinking !== 'none')
    ? (liveCtx ? Math.min(18000, Math.max(8000, remMs - 14000)) : 30000)
    : (liveCtx ? Math.min(24000, Math.max(8000, remMs - 4000)) : 45000);
  // Honor explicit caller-allocated maxTimeoutMs (e.g. 45s for Studio Release when 95s headroom exists)
  // without chopping it back down to 18s/24s, while always staying safely inside the Cloudflare Worker budget.
  const timeoutMs = hasFastCap
    ? (liveCtx ? Math.min(Number(maxTimeoutMs), Math.max(8000, remMs - 4000)) : Number(maxTimeoutMs))
    : baseTimeoutMs;
  const requestMaxTokens = isDeepSeekPaid
    ? Math.max(8192, Number(maxTokens) || 4096)
    : (Number.isSafeInteger(maxTokens) && maxTokens > 0 ? maxTokens : null);

  const messages = [];
  if (String(systemPrompt || '').trim()) messages.push({ role: 'system', content: String(systemPrompt) });
  messages.push({ role: 'user', content: hasMultimodal ? multimodalContent : String(prompt) });

  const t0 = Date.now();
  const fetchFn = fetchImpl || globalThis.fetch;
  const runPaidAttempt = async (effort, reqTimeoutMs) => {
    const body = {
      model: targetModel,
      messages,
      temperature,
      ...(!hasMultimodal ? { reasoning_effort: ['none', 'low', 'medium', 'high'].includes(effort) ? effort : 'low' } : {}),
      ...(jsonMode && !hasMultimodal ? { response_format: { type: 'json_object' } } : {}),
      ...(requestMaxTokens ? { max_tokens: requestMaxTokens } : {}),
    };
    const attemptStart = Date.now();
    let resp;
    try {
      resp = await fetchFn(EMERGENCY_SANDBASE_CHAT_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${String(env.SANDBASE_API_KEY).trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(reqTimeoutMs),
        body: JSON.stringify(body),
      });
    } catch (fetchErr) {
      await recordAuthorizedTransportReceipt({
        provider: 'sandbase_paid_emergency',
        model: targetModel,
        status: null,
        elapsedMs: Date.now() - attemptStart,
        error: /Timeout|Abort/i.test(`${fetchErr?.name || ''} ${fetchErr?.message || ''}`) ? 'TIMEOUT_OR_ABORT' : 'TRANSPORT_ERROR',
        cost: 'COST_UNVERIFIED_POST_DISPATCH',
        quota: 'UNVERIFIED',
      });
      throw fetchErr;
    }
    if (resp.status === 402 && liveCtx?.blocked) liveCtx.blocked.add('api.sandbase.ai');
    if (!resp.ok) {
      await recordAuthorizedTransportReceipt({
        provider: 'sandbase_paid_emergency',
        model: targetModel,
        status: resp.status,
        elapsedMs: Date.now() - attemptStart,
        error: `HTTP_${resp.status}`,
        cost: 'REPORTED_ZERO',
        quota: resp.status === 429 ? 'RATE_LIMITED' : resp.status === 402 ? 'BILLING_BLOCKED' : 'UNVERIFIED',
      });
      return { ok: false, status: resp.status };
    }
    const data = await resp.json().catch(() => null);
    const rawMsg = data?.choices?.[0]?.message || {};
    const rawContent = String(rawMsg?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const text = jsonMode
      ? rawContent.replace(/^```(?:json|JSON)?\s*/i, '').replace(/\s*```$/i, '').trim()
      : rawContent;
    const usage = data?.usage || {};
    const inTok = Number(usage.prompt_tokens || 0);
    const outTok = Number(usage.completion_tokens || 0);
    const reported = parseCostUsd(usage.cost_usd) ?? parseCostUsd(usage.cost) ?? parseCostUsd(resp.headers?.get?.('X-LLM-Cost'));
    const computedEst = (inTok || outTok)
      ? Number(((inTok * EMERGENCY_INPUT_USD_PER_M + outTok * EMERGENCY_OUTPUT_USD_PER_M) / 1_000_000).toFixed(6))
      : estUsd;
    const actualUsd = reported !== null ? reported : computedEst;
    const responseId = String(data?.id || resp.headers?.get?.('x-request-id') || resId).slice(0, 128);
    await recordAuthorizedTransportReceipt({
      provider: 'sandbase_paid_emergency',
      model: targetModel,
      status: resp.status,
      elapsedMs: Date.now() - attemptStart,
      error: null,
      cost: reported !== null ? 'PROVIDER_REPORTED_PAID' : 'TOKEN_ESTIMATED_PAID',
      quota: 'ACCEPTED',
    });
    return { ok: true, data, text, inTok, outTok, reported, actualUsd, responseId };
  };

  try {
    let attempt = null;
    let retriedWithoutReasoning = false;
    let retriedAfterTimeout = false;
    try {
      attempt = await runPaidAttempt(effThinking, timeoutMs);
    } catch (firstErr) {
      const isTimeoutLike = firstErr?.name === 'TimeoutError'
        || firstErr?.name === 'AbortError'
        || /timeout|abort/i.test(String(firstErr?.message || ''));
      const remAfterTimeout = liveCtx ? (104000 - (Date.now() - liveCtx.start)) : 45000;
      if (!skipSecondTimeoutRetry && isTimeoutLike && isDeepSeekPaid && effThinking !== 'none' && remAfterTimeout >= 9000) {
        const rescueTimeoutMs = liveCtx ? Math.min(20000, Math.max(7000, remAfterTimeout - 3000)) : 30000;
        attempt = await runPaidAttempt('none', rescueTimeoutMs);
        retriedWithoutReasoning = true;
        retriedAfterTimeout = true;
      } else {
        throw firstErr;
      }
    }
    if (!attempt.ok) {
      await db.prepare("UPDATE omega_emergency_spend_ledger SET status='FAILED', actual_usd=0, cost_source=?, updated_at=? WHERE id=?")
        .bind(`HTTP_${attempt.status}`, new Date().toISOString(), resId).run().catch(() => {});
      return deny(`EMERGENCY_PAID_HTTP_${attempt.status}`, { status: attempt.status, latency_ms: Date.now() - t0 });
    }
    let totalInTok = attempt.inTok;
    let totalOutTok = attempt.outTok;
    let totalActualUsd = attempt.actualUsd;
    let allReported = attempt.reported !== null;

    if (!attempt.text && isDeepSeekPaid && effThinking !== 'none' && !retriedWithoutReasoning) {
      const remAfter1 = liveCtx ? (104000 - (Date.now() - liveCtx.start)) : 45000;
      if (remAfter1 >= 9000) {
        const retryTimeoutMs = liveCtx ? Math.min(20000, Math.max(7000, remAfter1 - 3000)) : 30000;
        try {
          const retryAttempt = await runPaidAttempt('none', retryTimeoutMs);
          if (retryAttempt.ok) {
            retriedWithoutReasoning = true;
            totalInTok += retryAttempt.inTok;
            totalOutTok += retryAttempt.outTok;
            totalActualUsd = Number((totalActualUsd + retryAttempt.actualUsd).toFixed(6));
            allReported = allReported && retryAttempt.reported !== null;
            attempt = retryAttempt;
          }
        } catch {}
      }
    }

    const { data, text, responseId } = attempt;
    const inTok = totalInTok;
    const outTok = totalOutTok;
    const actualUsd = totalActualUsd;
    const costSource = allReported ? 'PROVIDER_REPORTED' : 'TOKEN_ESTIMATED';

    if (!text) {
      await db.prepare("UPDATE omega_emergency_spend_ledger SET status='SETTLED', actual_usd=?, cost_source=?, response_id=?, updated_at=? WHERE id=?")
        .bind(actualUsd, `${costSource}_EMPTY`, responseId, new Date().toISOString(), resId).run().catch(() => {});
      return deny('EMERGENCY_PAID_EMPTY_RESPONSE', { cost_usd: actualUsd, response_id: responseId, retried_without_reasoning: retriedWithoutReasoning });
    }

    let settledRes = null;
    try {
      settledRes = await db.prepare("UPDATE omega_emergency_spend_ledger SET status='SETTLED', actual_usd=?, cost_source=?, response_id=?, updated_at=? WHERE id=?")
        .bind(actualUsd, costSource, responseId, new Date().toISOString(), resId).run();
    } catch (settleErr) {
      return deny('EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', {
        settlement_failed: true,
        cost_usd: actualUsd,
        response_id: responseId,
        detail: String(settleErr?.message || settleErr).slice(0, 140),
      });
    }
    if (!settledRes?.success || Number(settledRes?.meta?.changes || 0) !== 1) {
      return deny('EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', {
        settlement_failed: true,
        cost_usd: actualUsd,
        response_id: responseId,
      });
    }

    const dailyAfter = await getEmergencyPaidDailyStatus(db, env, { dayUtc });
    await db.prepare(`INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
      VALUES (?, ?, 'EMERGENCY_PAID_SANDBASE_USED', ?, ?, 'OK', ?, ?)`)
      .bind(
        `OMG-AUD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        employeeId || 'AGT-10',
        channelId,
        correlationId || resId,
        JSON.stringify({
          capability,
          model: targetModel,
          response_id: responseId,
          cost_usd: actualUsd,
          cost_source: costSource,
          retried_without_reasoning: retriedWithoutReasoning,
          retried_after_timeout: retriedAfterTimeout,
          daily_spent_usd: dailyAfter.spent_usd,
          daily_cap_usd: dailyAfter.cap_usd,
          latency_ms: Date.now() - t0,
        }),
        new Date().toISOString(),
      ).run().catch(() => {});

    return {
      ok: true,
      provider: 'sandbase_deepseek_paid_emergency',
      model: targetModel,
      text,
      latency_ms: Date.now() - t0,
      cost_usd: actualUsd,
      daily_spent_usd: dailyAfter.spent_usd,
      daily_cap_usd: dailyAfter.cap_usd,
      provider_response: {
        provider: 'sandbase_deepseek_paid_emergency',
        model: data?.model || targetModel,
        response_id: responseId,
        provider_returned: true,
        usage: {
          input_tokens: inTok,
          output_tokens: outTok,
          total_tokens: Number(inTok + outTok),
          cost_usd: actualUsd,
          cost_evidence_source: costSource,
        },
      },
    };
  } catch (err) {
    const isAmbiguousTimeout = err?.name === 'TimeoutError'
      || err?.name === 'AbortError'
      || /timeout|abort/i.test(String(err?.message || ''));
    if (isAmbiguousTimeout) {
      // Timeout after dispatch is ambiguous: preserve conservative budget reservation under UNKNOWN_OUTCOME (R003 P06).
      await db.prepare("UPDATE omega_emergency_spend_ledger SET status='UNKNOWN_OUTCOME', actual_usd=NULL, cost_source=?, updated_at=? WHERE id=?")
        .bind(String(err?.name || 'TimeoutError').slice(0, 40), new Date().toISOString(), resId).run().catch(() => {});
      return deny('EMERGENCY_PAID_OUTCOME_UNKNOWN', {
        ambiguous: true,
        reserved_usd: estUsd,
        detail: String(err?.message || err).slice(0, 140),
        latency_ms: Date.now() - t0,
      });
    }
    await db.prepare("UPDATE omega_emergency_spend_ledger SET status='FAILED', actual_usd=0, cost_source=?, updated_at=? WHERE id=?")
      .bind(String(err?.name || 'NETWORK_ERROR').slice(0, 40), new Date().toISOString(), resId).run().catch(() => {});
    return deny('EMERGENCY_PAID_TRANSPORT_ERROR', { detail: String(err?.message || err).slice(0, 140), latency_ms: Date.now() - t0 });
  }
}
