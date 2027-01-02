/**
 * P2Media Clean Architecture — Google Gemini Emergency Backup & Pinned Arena Gateway
 * ==================================================================================
 * Preserves the dad65aa 45-second Studio emergency window (thinking=none under tight budget,
 * singleAttempt) and Stage 2 fail-closed D1 kill-switch check before ANY paid/backup call.
 */

import { outbound as fetch, recordAuthorizedTransportReceipt, requestContext } from "../../_studio-transport.js";
import { inferenceSignal } from "../../_omega-inference-window.js";
import { extractJsonSafe, uid } from "../../_creator-core.js";
import {
  createCorrelationId,
  reconcileOmegaBudget,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import {
  BACKUP_GEMINI_EMERGENCY_MODELS,
  planBackupGeminiEmergencyAttempts,
  matchesQualifiedGeminiModel,
  isDbAvailable,
  utcDateKey,
} from "../../_domain/provider/dual-routing-policies.js";
import { QUALIFIED_FREE_GEMINI_FLASH_MODELS } from "./provider-runtime-helpers.js";
import {
  getProviderHealth,
  markProviderCooldown,
  clearProviderCooldown,
  writeDualTrace,
} from "../d1/dual-state-and-quota-repository.js";

export async function callBackupGeminiEmergency(db, env, {
  prompt,
  systemPrompt = '',
  channelId = 'tamanina_space',
  employeeId = 'AGT-01',
  capability = '',
  maxTokens = 4096,
  temperature = 0.35,
  jsonMode = false,
  reserveBudgetFloorMs = 0,
  transformTextFn = null,
  validateTextFn = null,
  fetchImpl = null,
  diagnosticsOut = null,
} = {}) {
  const setDiag = (patch) => {
    if (diagnosticsOut && typeof diagnosticsOut === 'object') {
      Object.assign(diagnosticsOut, patch);
    }
  };
  const backupKeys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
  ].filter(Boolean))];
  if (!backupKeys.length || !String(prompt || '').trim()) {
    setDiag({ attempts: [], exhausted: false, skipped_reason: !backupKeys.length ? 'NO_BACKUP_KEYS' : 'EMPTY_PROMPT' });
    return null;
  }
  if (isDbAvailable(db)) {
    let ctrl;
    try {
      ctrl = await db.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
    } catch (ctrlErr) {
      // Fail closed on D1 control-state read failure in production or any non-schema DB outage (R003 P02 / C24).
      const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
      if (isProd || !/no such table/i.test(String(ctrlErr?.message || ''))) {
        setDiag({ attempts: [], exhausted: false, skipped_reason: 'CONTROL_STATE_UNVERIFIED' });
        return null;
      }
      ctrl = null;
    }
    if (ctrl && Number(ctrl.kill_switch_active) !== 0) {
      setDiag({ attempts: [], exhausted: false, skipped_reason: 'KILL_SWITCH_ACTIVE' });
      return null;
    }
  }
  const liveCtx = requestContext();
  if (liveCtx && (104000 - (Date.now() - liveCtx.start)) < 5000) {
    setDiag({ attempts: [], exhausted: false, skipped_reason: 'REQUEST_BUDGET_EXHAUSTED' });
    return null;
  }
  const fetchFn = (fetchImpl && !fetchImpl.__isStudioFreeTransport) ? fetchImpl : globalThis.fetch;
  const fullPrompt = [String(systemPrompt || '').trim(), String(prompt || '').trim()].filter(Boolean).join('\n\n');
  const attemptNotes = [];

  const strictStrongOnly = String(env?.P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY || '').trim().toLowerCase() === 'true';
  const rawCeilingMs = strictStrongOnly ? 101500 : 78000;
  const reserveFloor = Math.max(0, Math.min(35000, Number(reserveBudgetFloorMs) || 0));
  const budgetCeilingMs = Math.max(20000, rawCeilingMs - reserveFloor);
  const initialBudgetLeftMs = liveCtx ? (budgetCeilingMs - (Date.now() - liveCtx.start)) : 50000;
  const strategy = planBackupGeminiEmergencyAttempts({
    capability,
    budgetLeftMs: initialBudgetLeftMs,
    strictStrongOnly,
    backupKeyCount: backupKeys.length,
  });

  const exhaustedKeys = new Set();
  const softRateLimitedKeys = new Set();
  const attemptedKeyModels = new Set();
  let timedOut = false;
  let timeoutCount = 0;

  // Two-phase failover:
  //   Pass 1 (Key-First): HTTP 429 soft-retires the key immediately so we rotate cleanly to remaining keys (k2..).
  //   Pass 2 (Per-Model Recovery): ONLY if Pass 1 exhausted all keys with HTTP 429 (e.g. 3.8-flash quota hit on
  //   both k1 & k2 while 3.6-flash is healthy), try remaining untried sibling models on soft-rate-limited keys.
  for (const pass of [1, 2]) {
  if (pass === 2 && (timedOut || softRateLimitedKeys.size === 0)) break;
  for (const step of strategy.attempts) {
    if (timedOut) break;
    const kIdx = step.keyIndex;
    if (exhaustedKeys.has(kIdx) || kIdx >= backupKeys.length) continue;
    if (pass === 1 && softRateLimitedKeys.has(kIdx)) continue;
    if (pass === 2 && !softRateLimitedKeys.has(kIdx)) continue;
    const gKey = backupKeys[kIdx];
    const model = step.model;
    const kmKey = `${kIdx}:${model}`;
    if (attemptedKeyModels.has(kmKey)) continue;
    attemptedKeyModels.add(kmKey);
    const elapsedMs = liveCtx ? (Date.now() - liveCtx.start) : 0;
    // In strict strong-provider mode (no Workers AI fallback), use up to 101.5s (leaving 2.5s for D1 trace);
    // otherwise preserve >=22s before protectedBackup's 84s Workers AI cutoff.
    const budgetLeftMs = liveCtx ? (budgetCeilingMs - elapsedMs) : 50000;
    if (budgetLeftMs < 4500) {
      timedOut = true;
      break;
    }
    if (step.minBudgetMs && budgetLeftMs < step.minBudgetMs) {
      continue;
    }
    const attemptTimeoutMs = strategy.computeAttemptTimeoutMs(budgetLeftMs, model);
    const useThinkingFirst = strategy.shouldUseThinking(model, budgetLeftMs);
    const t0 = Date.now();
    const buildBody = (withThinking) => JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
      generationConfig: {
        temperature,
        ...(Number(maxTokens) > 4096 ? { maxOutputTokens: Math.min(8192, Math.floor(Number(maxTokens))) } : {}),
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
        ...(withThinking && !model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
      },
    });
    try {
      let resp = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gKey },
          redirect: 'manual',
          signal: AbortSignal.timeout(attemptTimeoutMs),
          body: buildBody(useThinkingFirst),
        },
      );
      if (resp.status === 403 || resp.status === 401) {
        attemptNotes.push(`k${kIdx + 1}:${model}:HTTP_${resp.status}`);
        // Auth/project forbidden -> retire this backup project key and roll over to remaining keys.
        exhaustedKeys.add(kIdx);
        continue;
      }
      if (resp.status === 429) {
        attemptNotes.push(`k${kIdx + 1}:${model}:HTTP_429`);
        // Pass 1 rotates immediately to remaining keys; Pass 2 can still try untried sibling models (e.g. 3.6-flash).
        softRateLimitedKeys.add(kIdx);
        continue;
      }
      if (resp.status === 400) {
        const errTxt = await resp.text().catch(() => '');
        if (/API_KEY_INVALID|API key not valid/i.test(errTxt)) {
          attemptNotes.push(`k${kIdx + 1}:${model}:KEY_INVALID`);
          exhaustedKeys.add(kIdx);
          continue;
        }
        if (!model.startsWith('gemini-2.5')) {
          resp = await fetchFn(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gKey },
              redirect: 'manual',
              signal: AbortSignal.timeout(Math.min(16000, attemptTimeoutMs)),
              body: buildBody(false),
            },
          );
        }
      }
      if (!resp.ok) {
        attemptNotes.push(`k${kIdx + 1}:${model}:HTTP_${resp.status}`);
        continue;
      }
      const data = await resp.json().catch(() => null);
      const finishReason = String(data?.candidates?.[0]?.finishReason || 'STOP');
      if (['MAX_TOKENS', 'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT'].includes(finishReason)) {
        attemptNotes.push(`k${kIdx + 1}:${model}:FINISH_${finishReason}`);
        continue;
      }
      const rawJoined = (data?.candidates?.[0]?.content?.parts || [])
        .filter((p) => !p?.thought && p?.text)
        .map((p) => String(p.text))
        .join('')
        .trim();
      let rawText = jsonMode
        ? rawJoined.replace(/^```(?:json|JSON)?\s*/i, '').replace(/\s*```$/i, '').trim()
        : rawJoined;
      if (!rawText) {
        attemptNotes.push(`k${kIdx + 1}:${model}:EMPTY_TEXT`);
        continue;
      }
      if (typeof transformTextFn === 'function') {
        rawText = transformTextFn(rawText);
      }
      if (jsonMode && !extractJsonSafe(rawText)) {
        attemptNotes.push(`k${kIdx + 1}:${model}:INVALID_JSON`);
        continue;
      }
      if (typeof validateTextFn === 'function' && !validateTextFn(rawText)) {
        attemptNotes.push(`k${kIdx + 1}:${model}:SCHEMA_REJECTED`);
        continue;
      }
      let responseId = String(data?.responseId || resp.headers?.get?.('x-request-id') || '').trim();
      if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(responseId)
          || containsCredentialPattern(responseId)
          || responseId === gKey
          || responseId === env?.SANDBASE_API_KEY
          || responseId === env?.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY) {
        responseId = `gem-bkp-${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
      }
      const usageMeta = data?.usageMetadata || {};
      const inTok = Number(usageMeta.promptTokenCount || 0);
      const outTok = Number(usageMeta.candidatesTokenCount || 0);
      const thoughtTok = Number(usageMeta.thoughtsTokenCount || 0);
      const totalTok = Number(usageMeta.totalTokenCount || (inTok + outTok + thoughtTok));
      await recordAuthorizedTransportReceipt({
        provider: 'google_gemini_backup_free',
        model,
        status: resp.status,
        elapsedMs: Date.now() - t0,
        error: null,
        cost: 'REPORTED_ZERO',
        quota: 'ACCEPTED',
      });
      setDiag({ attempts: attemptNotes.slice(0, 12), exhausted: false, skipped_reason: null, succeeded_model: model, succeeded_key_index: kIdx + 1 });
      return {
        ok: true,
        provider: 'google_gemini_backup_free',
        model,
        text: rawText,
        latency_ms: Date.now() - t0,
        cost_usd: 0,
        provider_response: {
          provider: 'google_gemini_backup_free',
          model,
          response_id: responseId,
          finish_reason: 'STOP',
          provider_returned: true,
          usage: {
            input_tokens: inTok,
            output_tokens: outTok,
            reasoning_tokens: thoughtTok,
            total_tokens: totalTok,
            cost_usd: 0,
            cost_evidence_source: 'GOOGLE_GEMINI_BACKUP_FREE_TIER',
          },
        },
      };
    } catch (err) {
      const errTag = String(err?.name || 'ERR').slice(0, 24);
      attemptNotes.push(`k${kIdx + 1}:${model}:${errTag}`);
      if (/Timeout|Abort/i.test(`${err?.name || ''} ${err?.message || ''}`)) {
        timeoutCount += 1;
        const remAfterTimeoutMs = liveCtx ? (budgetCeilingMs - (Date.now() - liveCtx.start)) : 30000;
        if (!strictStrongOnly || timeoutCount >= strategy.maxTimeouts || remAfterTimeoutMs < strategy.minRemAfterTimeoutMs) {
          timedOut = true;
          break;
        }
      }
      continue;
    }
  }
  }
  setDiag({
    attempts: attemptNotes.slice(0, 12),
    exhausted: attemptNotes.length > 0,
    skipped_reason: attemptNotes.length === 0 ? (timedOut ? 'REQUEST_BUDGET_EXHAUSTED' : 'NO_ELIGIBLE_ATTEMPTS') : null,
  });
  if (isDbAvailable(db) && attemptNotes.length) {
    await writeOmegaAuditLog(db, {
      actor: employeeId || 'AGT-01',
      action: 'BACKUP_GEMINI_EMERGENCY_EXHAUSTED',
      channelId,
      correlationId: `bkp-gem-${Date.now()}`,
      outcome: 'FAILED',
      detail: { capability, attempts: attemptNotes.slice(0, 12) },
    }).catch(() => null);
  }
  return null;
}


export async function executePinnedArenaGeminiModel(db, env = {}, {
  modelId = '',
  employeeId = 'AGT-11',
  capability = 'arena_unseen_trial_before',
  prompt = '',
  maxTokens = 2048,
  jsonMode = false,
  tools = null,
  correlationId = '',
  idempotencyKey = '',
  fetchImpl = null,
  arenaDb = null,
} = {}) {
  const cleanModel = String(modelId || '').trim();
  // Fail-closed: Arena Gemini calls MUST use dedicated GEMINI_ARENA_API_KEY / ARENA_CONFIRMED_FREE_GEMINI_KEY ONLY — NEVER production GEMINI_API_KEY!
  const key = String(env?.GEMINI_ARENA_API_KEY || env?.ARENA_CONFIRMED_FREE_GEMINI_KEY || '').trim();
  if (!QUALIFIED_FREE_GEMINI_FLASH_MODELS.includes(cleanModel)) {
    return { ok: false, status: 'GEMINI_MODEL_NOT_QUALIFIED_FOR_ARENA', llm_calls: 0 };
  }
  if (env?.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER !== 'true' || !key) {
    return { ok: false, status: 'GEMINI_FREE_TIER_UNCONFIRMED_OR_KEY_MISSING', llm_calls: 0 };
  }
  const health = await getProviderHealth(db, 'gemini_arena_cohort');
  if (health.cooldown_active) {
    const code = ['GEMINI_HTTP_503', 'GEMINI_HTTP_504'].includes(health.last_error_code)
      ? 'GEMINI_SERVICE_COOLDOWN_ACTIVE'
      : 'GEMINI_COOLDOWN_ACTIVE';
    return { ok: false, status: code, cooldown_until: health.cooldown_until, llm_calls: 0 };
  }
  if (env?.PRODUCTION_BUDGET_DB) {
    const prodHealth = await getProviderHealth(env.PRODUCTION_BUDGET_DB, 'gemini_public_audience').catch(() => ({ cooldown_active: false }));
    if (prodHealth.cooldown_active) {
      return { ok: false, status: 'GEMINI_PRODUCTION_RESERVE_PROTECTED', detail: 'PRODUCTION_GEMINI_COOLDOWN_ACTIVE', llm_calls: 0 };
    }
  }
  const day = utcDateKey(Date.now());
  const arenaGemCap = Number(env?.P2MEDIA_ARENA_GEMINI_DAILY_CAP || 180);
  const usedRow = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
      WHERE day_key = ? AND call_category LIKE 'arena:pinned_gemini:%' AND status IN ('RESERVED','RECONCILED')`
  ).bind(day).first().catch(() => ({ cnt: 0 }));
  if (Number(usedRow?.cnt || 0) >= arenaGemCap) {
    return { ok: false, status: 'GEMINI_PRODUCTION_RESERVE_PROTECTED', detail: `ARENA_CAP_${usedRow?.cnt}/${arenaGemCap}`, llm_calls: 0 };
  }

  const resId = uid('OMG-RES');
  const nowIso = new Date().toISOString();
  const corr = correlationId || createCorrelationId('OMG-AG');
  const claim = await db.prepare(
    `INSERT INTO omega_resource_reservations
      (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, created_at, updated_at)
     SELECT ?, ?, ?, 'tamanina_space', ?, 1, NULL, 0, 0, 'RESERVED', ?, ?, ?
     FROM omega_control_state o WHERE o.id = 'global' AND o.kill_switch_active = 0
     ON CONFLICT(idempotency_key) DO NOTHING`
  ).bind(resId, `arena-gemini:${idempotencyKey || corr}`, day, `arena:pinned_gemini:${cleanModel}`, corr, nowIso, nowIso).run().catch(() => null);
  if (claim?.success !== true || Number(claim.meta?.changes) !== 1) {
    return { ok: false, status: 'GEMINI_ARENA_RESERVATION_NOT_ACQUIRED', llm_calls: 0 };
  }

  const t0 = Date.now();
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  const gcfg = {
    temperature: 0.3,
    ...(Number.isSafeInteger(Number(maxTokens)) && Number(maxTokens) > 0 && maxTokens !== null ? { maxOutputTokens: Number(maxTokens) } : {}),
    ...(!cleanModel.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
  };
  const hasTools = Array.isArray(tools) && tools.length > 0;
  if (jsonMode && !hasTools) gcfg.responseMimeType = 'application/json';

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: gcfg,
  };
  if (hasTools) {
    const sanitizeSchema = (schema) => {
      if (!schema || typeof schema !== 'object') return { type: 'OBJECT' };
      const out = {};
      if (schema.type) out.type = String(schema.type).toUpperCase();
      if (schema.description) out.description = String(schema.description).slice(0, 400);
      if (schema.properties && typeof schema.properties === 'object') {
        out.properties = {};
        for (const [k, v] of Object.entries(schema.properties)) {
          out.properties[k] = sanitizeSchema(v);
        }
      }
      if (Array.isArray(schema.required) && schema.required.length) out.required = schema.required;
      if (schema.items) out.items = sanitizeSchema(schema.items);
      return out;
    };
    body.tools = [{
      functionDeclarations: tools.map((t) => ({
        name: t.function?.name || t.name,
        description: String(t.function?.description || '').slice(0, 600),
        parameters: sanitizeSchema(t.function?.parameters || { type: 'object', properties: {} }),
      })),
    }];
  }

  let httpStatus = null;
  let respData = null;
  let errDetail = '';
  let retryAfter = null;
  try {
    const resp = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        signal: AbortSignal.timeout(45000),
        redirect: 'manual',
        body: JSON.stringify(body),
      }
    );
    httpStatus = resp.status;
    retryAfter = resp.headers.get('retry-after');
    if (resp.ok) {
      respData = await resp.json().catch(() => null);
    } else {
      errDetail = (await resp.text().catch(() => '')).slice(0, 260);
    }
  } catch (err) {
    errDetail = String(err?.message || err).slice(0, 200);
  }

  await reconcileOmegaBudget(db, { reservationId: resId, actualUnits: 1 }).catch(() => {});

  if ([429, 503, 504].includes(httpStatus)) {
    const unavailable = httpStatus !== 429;
    const isDaily429 = httpStatus === 429 && /perday|daily|free_tier_requests|day/i.test(errDetail);
    const parsedDelay = /^\d+$/.test(String(retryAfter || '').trim()) ? Number(retryAfter) : NaN;
    await markProviderCooldown(db, 'gemini_arena_cohort', {
      errorCode: `GEMINI_HTTP_${httpStatus}`,
      reason: unavailable ? 'Gemini service unavailable' : (isDaily429 ? 'Gemini daily quota reached' : 'Gemini per-minute rate limit'),
      cooldownSeconds: Number.isFinite(parsedDelay) && parsedDelay > 0 ? Math.min(86400, parsedDelay) : (unavailable ? 45 : (isDaily429 ? 900 : 60)),
    }).catch(() => {});
    return {
      ok: false,
      status: `GEMINI_HTTP_${httpStatus}`,
      http_status: httpStatus,
      detail: errDetail,
      llm_calls: 1,
      latency_ms: Date.now() - t0,
    };
  }
  if (!respData) {
    return {
      ok: false,
      status: httpStatus ? `GEMINI_HTTP_${httpStatus}` : 'GEMINI_NETWORK_OR_TIMEOUT',
      http_status: httpStatus,
      detail: errDetail,
      llm_calls: 1,
      latency_ms: Date.now() - t0,
    };
  }

  const parts = respData?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('\n').trim();
  const toolCalls = parts
    .filter((p) => p?.functionCall?.name)
    .map((p, i) => ({
      id: `gem_call_${i}_${Date.now()}`,
      type: 'function',
      function: {
        name: String(p.functionCall.name),
        arguments: JSON.stringify(p.functionCall.args || {}),
      },
    }));
  const returnedModel = String(respData?.modelVersion || cleanModel).trim();
  const responseId = String(respData?.responseId || '').trim();
  if ((!text && !toolCalls.length) || !responseId || !matchesQualifiedGeminiModel(returnedModel, [cleanModel])
      || responseId === key || containsCredentialPattern(responseId)) {
    return { ok: false, status: 'GEMINI_ARENA_RECEIPT_UNVERIFIED', http_status: httpStatus, llm_calls: 1, latency_ms: Date.now() - t0 };
  }

  await clearProviderCooldown(db, 'gemini_arena_cohort').catch(() => {});
  const u = respData?.usageMetadata || {};
  const usage = {
    input_tokens: Number(u.promptTokenCount || 0),
    output_tokens: Number(u.candidatesTokenCount || 0),
    cached_tokens: Number(u.cachedContentTokenCount || 0),
    reasoning_tokens: Number(u.thoughtsTokenCount || 0),
    total_tokens: Number(u.totalTokenCount || 0),
    cost_usd: 0,
  };
  const traceId = uid('OMG-TRC');
  const latencyMs = Date.now() - t0;
  await writeDualTrace(db, {
    executionId: traceId,
    employeeId,
    channelId: 'tamanina_space',
    capability,
    provider: 'google_gemini',
    model: cleanModel,
    responseId,
    latencyMs,
    usage,
    failoverTriggered: false,
    geminiSkippedCooldown: false,
    provenanceClass: 'QUALIFIED_GEMINI_CONTROLLED_COHORT',
    fallbackReason: null,
    operatingMode: 'ARENA_ISOLATED',
    correlationId: corr,
    llmCalls: 1,
    executed: true,
  });

  return {
    ok: true,
    provider: 'google_gemini',
    model: cleanModel,
    returned_model_version: returnedModel,
    http_status: httpStatus,
    text: text || (toolCalls.length ? JSON.stringify({ tool_calls: toolCalls }) : ''),
    tool_calls: toolCalls,
    llm_calls: 1,
    latency_ms: latencyMs,
    trace_id: traceId,
    correlation_id: corr,
    provider_response: {
      provider: 'google_gemini',
      model: cleanModel,
      returned_model_version: returnedModel,
      response_id: responseId,
      provider_returned: true,
      usage,
    },
  };
}

/**
 * Phase 02 — Live SandBase Silver Qualification Verification ($0.00, read-only, zero secret disclosure):
 * Verifies account tier, balance, auto top-up disabled, org alignment, free DeepSeek model card ($0),
 * settled zero-cost history, and remaining daily free quota across Prod + Arena.
 */
