/**
 * P2Media Clean Architecture — SandBase & OpenRouter DeepSeek Provider Gateway (Infrastructure)
 * =============================================================================================
 */

import { outbound as fetch, requestContext } from "../../_studio-transport.js";
import { inferenceDeadline, inferenceSignal } from "../../_omega-inference-window.js";
import { selectAdaptiveReasoningDepth } from "../../_omega-cognitive-policy.js";
import { cairoNow, extractJsonSafe } from "../../_creator-core.js";
import {
  createCorrelationId,
  ensureOmegaTables,
  OMEGA_SHARED_SANDBASE_CATEGORY,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import {
  DEEPSEEK_FREE_MODEL_ID,
  DEEPSEEK_OPENROUTER_ENDPOINTS_URL,
  DEEPSEEK_OPENROUTER_CHAT_URL,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_MODELS_URL,
  DEEPSEEK_SANDBASE_CHAT_URL,
  SANDBASE_ACCOUNT_HISTORY_URL,
  SANDBASE_ACCOUNT_BALANCE_URL,
  SANDBASE_VERIFIED_FREE_MODEL_CACHE,
  SANDBASE_MODEL_CACHE_TTL_MS,
  DEEPSEEK_ORCAROUTER_PUBLIC_PACKAGE_URL,
  DEEPSEEK_ORCAROUTER_ENDPOINTS_URL,
  DEEPSEEK_OFFICIAL_RELEASES_URL,
  alternateModel,
  DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
  DEEPSEEK_OPENROUTER_ACCOUNT_POLICY,
  parseExactZeroCost,
  isSandBaseSilverTier,
  resolveSandBaseDailyFreeLimit,
  isDbAvailable,
  sha256ShortHex,
  isFounderAuthorizedSandBaseFallback,
  resolveDeepSeekProvider,
  assertZeroCostDeepSeekModel,
  utcDateKey,
  sharedPublicOperationsToken,
  sharedSandBaseOpsEnabled,
  COUNCIL_RECOVERY_SCOPE,
  OBSERVED_COUNCIL_INCIDENT,
  OBSERVED_COUNCIL_FOLLOWUP,
  COUNCIL_RECEIPT_UUID,
  classifyAuthorizedCouncilRecovery,
  rejectedRequestReason,
  buildSandBaseTextPayload,
} from "../../_domain/provider/dual-routing-policies.js";
import { cairoDateMismatch } from "./provider-runtime-helpers.js";
import {
  ensureDualIntelligenceTables,
  sanitizeScopedReasoningContext,
  getDeepSeekDailyQuotaUsage,
  recordDeepSeekQuotaTelemetry,
  getProviderHealth,
  markProviderCooldown,
  recordSandBaseTransientFailure,
} from "../d1/dual-state-and-quota-repository.js";

export async function readSandBaseSettledCost(fetchFn, { apiKey, responseId, modelId }) {
  // Restrict the read to a single opaque receipt. No history content is logged,
  // returned, or reused as model context. This GET is not another inference.
  if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(responseId)) return 'UNVERIFIED';
  try {
    const url = new URL(SANDBASE_ACCOUNT_HISTORY_URL);
    url.searchParams.set('request_id', responseId);
    const response = await fetchFn(url.toString(), {
      method: 'GET', headers: { authorization: `Bearer ${apiKey}` },
      redirect: 'manual', signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) return 'NO_MATCH';
    if (!response.ok) return 'UNVERIFIED';
    const { items } = await response.json();
    if (!Array.isArray(items)) return 'UNVERIFIED';
    if (items.length === 0) return 'NO_MATCH';
    if (items.length !== 1) return 'UNVERIFIED';
    const row = items[0];
    if (row?.id !== responseId || row?.model !== modelId || row?.status !== 'completed') return 'UNVERIFIED';
    return parseExactZeroCost(row.user_cost);
  } catch {
    return 'UNVERIFIED';
  }
}


export async function verifyDeepSeekFreeAvailability(env = {}, {
  provider = null,
  fetchImpl = null,
  endpointsData = null,
  nowMs = Date.now(),
  timeoutMs = 8000,
  publicOperationsToken = null,
  authorizedSharedRoute = false,
} = {}) {
  const t0 = Date.now();
  const activeProvider = resolveDeepSeekProvider(env, { provider });
  const blockers = [];
  const qualificationVerified = String(env?.P2MEDIA_DEEPSEEK_QUALIFIED || '').trim().toLowerCase() === 'true';
  const quotaValidUntil = String(env?.P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL || '').trim();

  const quotaExpiry = Date.parse(quotaValidUntil);
  const founderAuthorized = activeProvider === 'sandbase' && (Boolean(authorizedSharedRoute) || isFounderAuthorizedSandBaseFallback(env));
  const scopedPublicApproval = founderAuthorized || (activeProvider === 'sandbase' && publicOperationsToken === sharedPublicOperationsToken
    && sharedSandBaseOpsEnabled(env) && env?.P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED === 'true');
  // The exact route is governed by SandBase's free-pool 429. This is not a
  // quota balance claim, and every request still needs current catalog proof.
  const quotaVerified = scopedPublicApproval || (Number.isFinite(quotaExpiry) && quotaExpiry > nowMs);
  if (!quotaVerified) {
    blockers.push(Number.isFinite(quotaExpiry) ? 'DEEPSEEK_QUOTA_EXPIRED' : 'DEEPSEEK_QUOTA_UNVERIFIED');
  }
  if (!qualificationVerified) blockers.push('DEEPSEEK_QUALIFICATION_UNVERIFIED');

  if (activeProvider === 'sandbase') {
    const apiKey = String(env?.SANDBASE_API_KEY || '').trim();
    const privacyVerified = scopedPublicApproval || String(
      env?.P2MEDIA_SANDBASE_PRIVACY_VERIFIED || env?.P2MEDIA_DEEPSEEK_PRIVACY_VERIFIED || ''
    ).trim().toLowerCase() === 'true';
    const spendCap = String(env?.P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD ?? '').trim();
    const spendCapUsd = Number(spendCap);

    if (!apiKey) blockers.push('SANDBASE_API_KEY_MISSING');
    if (!privacyVerified) blockers.push('SANDBASE_PRIVACY_UNVERIFIED');
    let zeroSpendVerified = true;
    if (!scopedPublicApproval && (!spendCap || !Number.isFinite(spendCapUsd) || spendCapUsd < 0)) {
      zeroSpendVerified = false;
      blockers.push('SANDBASE_SPEND_CAP_UNVERIFIED');
    } else if (!scopedPublicApproval && spendCapUsd > DEEPSEEK_SANDBASE_ACCOUNT_POLICY.api_key_spend_cap_usd) {
      zeroSpendVerified = false;
      blockers.push('DEEPSEEK_PAID_ROUTE_DETECTED');
    }

    try {
      assertZeroCostDeepSeekModel(env[alternateModel]||DEEPSEEK_SANDBASE_FREE_MODEL_ID);
    } catch {
      zeroSpendVerified = false;
      blockers.push('DEEPSEEK_PAID_ROUTE_DETECTED');
    }

    let modelsPayload = endpointsData;
    let httpStatus = endpointsData ? 200 : null;
    let fetchError = null;
    const useLiveCatalogCache = !endpointsData && typeof fetchImpl !== 'function' && Boolean(apiKey);
    const selected=env[alternateModel]||DEEPSEEK_SANDBASE_FREE_MODEL_ID;
    const cacheKey = useLiveCatalogCache ? `${selected}:${await sha256ShortHex(apiKey)}` : '';
    const cachedCard = useLiveCatalogCache ? SANDBASE_VERIFIED_FREE_MODEL_CACHE.get(cacheKey) : null;
    if (cachedCard && cachedCard.expiresAt > Date.now()) {
      modelsPayload = cachedCard.modelsPayload;
      httpStatus = 200;
    } else if (!modelsPayload && apiKey) {
      const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
      try {
        const resp = await fetchFn(DEEPSEEK_SANDBASE_MODELS_URL, {
          method: 'GET',
          headers: {
            accept: 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'manual',
        });
        httpStatus = resp.status;
        if (!resp.ok) {
          blockers.push(`SANDBASE_MODELS_HTTP_${resp.status}`);
        } else {
          modelsPayload = await resp.json();
        }
      } catch (e) {
        fetchError = String(e?.message || e);
        blockers.push('DEEPSEEK_ENDPOINTS_FETCH_FAILED');
      }
    } else if (!apiKey && !endpointsData) {
      httpStatus = 401;
    }

    const rawModels = Array.isArray(modelsPayload?.data)
      ? modelsPayload.data
      : Array.isArray(modelsPayload?.endpoints)
        ? modelsPayload.endpoints
        : [];
    const freeModel = rawModels.find(
      (m) => String(m?.id || m?.model_id || '').trim() === selected
    );
    // A free-looking identifier and a locally configured cap do not prove pricing.
    // Query the provider's current model card before every SandBase inference.
    let modelCard = endpointsData?.model_card || (cachedCard && cachedCard.expiresAt > Date.now() ? cachedCard.modelCard : null);
    if (!endpointsData && !modelCard && apiKey && freeModel) {
      try {
        const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
        const detail = await fetchFn(`${DEEPSEEK_SANDBASE_MODELS_URL}/${selected}`, {
          method: 'GET', headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(timeoutMs), redirect: 'manual',
        });
        if (detail.ok) {
          const payload = await detail.json();
          if (payload?.enabled === true && (payload.name ?? payload.id) === selected) modelCard = payload.model_card;
        }
      } catch { /* fail closed on unknown pricing */ }
    }
    const zeroPrice = (v) => parseExactZeroCost(v) === 'ZERO';
    if (!modelCard || !zeroPrice(modelCard.prompt_token_price) || !zeroPrice(modelCard.completion_token_price)
        || Object.entries(modelCard).some(([field, value]) => /(?:price|cost)$/.test(field) && value != null && !zeroPrice(value))) {
      zeroSpendVerified = false;
      blockers.push('SANDBASE_PRICING_UNVERIFIED_OR_PAID');
    } else if (useLiveCatalogCache && freeModel && modelsPayload && (!cachedCard || cachedCard.expiresAt <= Date.now())) {
      SANDBASE_VERIFIED_FREE_MODEL_CACHE.set(cacheKey, {
        modelsPayload,
        modelCard,
        expiresAt: Date.now() + SANDBASE_MODEL_CACHE_TTL_MS,
      });
    }
    const activeFreeEndpoints = freeModel
      ? [{
          name: 'SandBase: '+selected,
          model_id: selected,
          context_length: Number(freeModel?.context_length || DEEPSEEK_SANDBASE_ACCOUNT_POLICY.context_length),
          max_completion_tokens: DEEPSEEK_SANDBASE_ACCOUNT_POLICY.max_completion_tokens,
          uptime_last_30m: null,
        }]
      : [];

    if (modelsPayload && activeFreeEndpoints.length === 0) {
      blockers.push('DEEPSEEK_FREE_ZERO_ACTIVE_ENDPOINTS');
    }

    const uniqueBlockers = [...new Set(blockers)];
    const canExecuteFreeCall = Boolean(
      apiKey
      && activeFreeEndpoints.length > 0
      && zeroSpendVerified
      && quotaVerified
    );
    const productionEligible = Boolean(canExecuteFreeCall && privacyVerified && qualificationVerified);

    return {
      ok: uniqueBlockers.length === 0,
      available: canExecuteFreeCall,
      production_eligible: productionEligible,
      provider: 'sandbase_deepseek_free',
      provider_key: 'sandbase',
      model_id: selected,
      api_key_configured: Boolean(apiKey),
      privacy_verified: privacyVerified,
      qualification_verified: qualificationVerified,
      zero_spend_verified: zeroSpendVerified,
      quota_valid_until: quotaValidUntil || null,
      endpoints_http_status: httpStatus,
      endpoints_total: rawModels.length,
      active_free_endpoints_count: activeFreeEndpoints.length,
      active_free_endpoints: activeFreeEndpoints,
      reasoning_supported: activeFreeEndpoints.length > 0,
      tools_supported: activeFreeEndpoints.length > 0,
      structured_output_supported: activeFreeEndpoints.length > 0,
      account_policy: DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
      fetch_error: fetchError,
      blockers: uniqueBlockers,
      latency_ms: Date.now() - t0,
      checked_at: cairoNow().iso,
    };
  }

  const apiKey = String(env?.OPENROUTER_API_KEY || '').trim();
  const privacyVerified = String(env?.P2MEDIA_OPENROUTER_PRIVACY_VERIFIED || '').trim().toLowerCase() === 'true';

  if (!apiKey) blockers.push('OPENROUTER_API_KEY_MISSING');
  if (!privacyVerified) blockers.push('OPENROUTER_PRIVACY_UNVERIFIED');

  let zeroSpendVerified = true;
  try {
    assertZeroCostDeepSeekModel(DEEPSEEK_FREE_MODEL_ID);
  } catch {
    zeroSpendVerified = false;
    blockers.push('DEEPSEEK_PAID_ROUTE_DETECTED');
  }

  let parsed = endpointsData;
  let httpStatus = endpointsData ? 200 : null;
  let fetchError = null;
  if (!parsed) {
    const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
    try {
      const resp = await fetchFn(DEEPSEEK_OPENROUTER_ENDPOINTS_URL, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      httpStatus = resp.status;
      if (!resp.ok) {
        blockers.push(`DEEPSEEK_ENDPOINTS_HTTP_${resp.status}`);
      } else {
        const raw = await resp.json();
        parsed = raw?.data || raw;
      }
    } catch (e) {
      fetchError = String(e?.message || e);
      blockers.push('DEEPSEEK_ENDPOINTS_FETCH_FAILED');
    }
  }

  const allEndpoints = Array.isArray(parsed?.endpoints) ? parsed.endpoints : [];
  const activeFreeEndpoints = [];
  let paidEndpointDetected = false;
  let reasoningSupported = false;

  for (const ep of allEndpoints) {
    const supportedParams = Array.isArray(ep?.supported_parameters) ? ep.supported_parameters : [];
    if (supportedParams.includes('reasoning') || supportedParams.includes('include_reasoning') || supportedParams.includes('reasoning_effort')) {
      reasoningSupported = true;
    }
    const statusOk = ep?.status === undefined || ep?.status === null || Number(ep.status) === 0;
    let priceZero = true;
    try {
      assertZeroCostDeepSeekModel(DEEPSEEK_FREE_MODEL_ID, ep?.pricing || null);
    } catch {
      priceZero = false;
      paidEndpointDetected = true;
    }
    if (statusOk && priceZero) {
      activeFreeEndpoints.push({
        name: ep?.name || ep?.provider_name || 'unknown',
        context_length: Number(ep?.context_length || 0),
        max_completion_tokens: ep?.max_completion_tokens ?? null,
        uptime_last_30m: ep?.uptime_last_30m ?? null,
      });
    }
  }

  if (paidEndpointDetected) {
    zeroSpendVerified = false;
    blockers.push('DEEPSEEK_PAID_ROUTE_DETECTED');
  }
  if (parsed && activeFreeEndpoints.length === 0) {
    blockers.push('DEEPSEEK_FREE_ZERO_ACTIVE_ENDPOINTS');
  }

  const uniqueBlockers = [...new Set(blockers)];
  const endpointsAvailable = Boolean(parsed && activeFreeEndpoints.length > 0 && zeroSpendVerified);
  const canExecuteFreeCall = Boolean(apiKey && endpointsAvailable && quotaVerified);
  const productionEligible = Boolean(canExecuteFreeCall && privacyVerified && qualificationVerified);

  return {
    ok: uniqueBlockers.length === 0,
    available: canExecuteFreeCall,
    production_eligible: productionEligible,
    provider: 'openrouter_deepseek_free',
    provider_key: 'openrouter',
    model_id: DEEPSEEK_FREE_MODEL_ID,
    api_key_configured: Boolean(apiKey),
    privacy_verified: privacyVerified,
    qualification_verified: qualificationVerified,
    zero_spend_verified: zeroSpendVerified,
    quota_valid_until: quotaValidUntil || null,
    endpoints_http_status: httpStatus,
    endpoints_total: allEndpoints.length,
    active_free_endpoints_count: activeFreeEndpoints.length,
    active_free_endpoints: activeFreeEndpoints,
    reasoning_supported: reasoningSupported,
    account_policy: DEEPSEEK_OPENROUTER_ACCOUNT_POLICY,
    fetch_error: fetchError,
    blockers: uniqueBlockers,
    latency_ms: Date.now() - t0,
    checked_at: cairoNow().iso,
  };
}


export async function readCouncilRecoveryReceipt(env, receiptId, reservedAt, expectedPromptTokens, expectedCompletionTokens = 2048) {
  const key = String(env?.SANDBASE_API_KEY || '').trim();
  if (!key || !COUNCIL_RECEIPT_UUID.test(receiptId)) return null;
  try {
    const url = new URL(SANDBASE_ACCOUNT_HISTORY_URL);
    url.searchParams.set('request_id', receiptId);
    const response = await fetch(url.toString(), {
      method: 'GET', headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
      redirect: 'manual', signal: AbortSignal.timeout(7000),
    });
    if (!response.ok || response.redirected) return null;
    const { items } = await response.json();
    const row = Array.isArray(items) && items.length === 1 ? items[0] : null;
    const stamp = row?.created_at;
    const prefix = row?.api_key_prefix;
    if (row?.id !== receiptId || row?.type !== 'llm' || row?.model !== DEEPSEEK_SANDBASE_FREE_MODEL_ID
        || row?.status !== 'completed' || row?.execution_mode !== 'sync' || parseExactZeroCost(row?.user_cost) !== 'ZERO'
        || typeof prefix !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(prefix)
        || prefix.length >= key.length || !key.startsWith(prefix)
        || typeof stamp !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)) return null;
    const created = Date.parse(stamp);
    const completed = Date.parse(row.completed_at);
    // Validate the exact measured token counts of the selected incident. Persist measured
    // history usage, not guessed text, rationale, or reasoning-token counts.
    if (!Number.isFinite(completed) || completed <= created || completed > Date.now() || completed - created > 180000
        || row.prompt_tokens !== expectedPromptTokens || row.completion_tokens !== expectedCompletionTokens
        || row.total_tokens !== row.prompt_tokens + row.completion_tokens) return null;
    // UTC seconds on the provider receipt can be rounded; never match broad account history.
    if (!Number.isFinite(created) || !Number.isFinite(Date.parse(reservedAt)) || Math.abs(created - Date.parse(reservedAt)) > 2000) return null;
    return { response_id: receiptId, model: row.model, completed: true, cost_usd: 0,
      matched_credential: true, created_at: new Date(created).toISOString(), completed_at: new Date(completed).toISOString(),
      prompt_tokens: row.prompt_tokens, completion_tokens: row.completion_tokens, total_tokens: row.total_tokens, inference_units: 1 };
  } catch { return null; }
}


export async function authorizeOneCouncilFollowup(db, env, { councilDate, receiptId }) {
  const channel = 'tamanina_space';
  const original = `council-public:${channel}:${councilDate}`;
  const second = `${original}:founder-new`;
  const third = `${original}:founder-followup`;
  const secondReservation = `shared-sandbase:council-public:${councilDate}:founder-new`;
  const stamp = cairoNow();
  const dispatchKey = `council-recovery-dispatch:${channel}:${councilDate}:founder-followup`;
  const fail = status => ({ ok: false, status, llm_calls: 0 });
  // Match the known terminal failure and its already settled consumed unit.
  // Neither of the existing attempt rows may be updated or deleted.
  const ready = await db.prepare(`
    SELECT r.id, r.created_at FROM omega_resource_reservations r
    JOIN omega_idempotency_keys initial ON initial.idempotency_key = ? AND initial.channel_id = r.channel_id
    JOIN omega_idempotency_keys previous ON previous.idempotency_key = ? AND previous.channel_id = r.channel_id
    JOIN omega_idempotency_keys d ON d.idempotency_key = ? AND d.channel_id = r.channel_id
    WHERE r.idempotency_key = ? AND r.channel_id = ? AND r.call_category = ?
      AND r.status = 'RECONCILED' AND r.units_reserved = 1 AND r.units_actual = 1 AND r.estimated_cost_usd = 0
      AND initial.scope = 'public_youtube_council_decision' AND initial.status = 'FENCED_RECONCILED'
      AND previous.scope = 'public_youtube_council_decision' AND previous.status = 'FAILED'
      AND json_extract(previous.response_json, '$.status') = 'DUAL_PROVIDERS_UNAVAILABLE'
      AND d.scope = 'council_recovery_dispatch' AND (d.status IN ('IN_PROGRESS','COMPLETED')
        OR (d.status = 'FAILED' AND json_extract(d.response_json, '$.status') = 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED'))
      AND json_extract(d.response_json, '$.authorization') = 'direct_private_founder'
      AND json_extract(d.response_json, '$.previous_receipt_id') = ?
      AND NOT EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ?)
      AND NOT EXISTS (SELECT 1 FROM creator_meetings WHERE channel_id = ? AND meeting_date = ?)
      AND EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
      AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)
      AND date('now', ?) = ?
  `).bind(original, second, dispatchKey, secondReservation, channel, OMEGA_SHARED_SANDBASE_CATEGORY, receiptId,
    third, channel, councilDate, channel, stamp.offset, councilDate).first();
  if (!ready) return fail('COUNCIL_RECOVERY_FOLLOWUP_NOT_ADMISSIBLE');
  const receipt = await readCouncilRecoveryReceipt(env, receiptId, ready.created_at,
    OBSERVED_COUNCIL_FOLLOWUP.promptTokens, OBSERVED_COUNCIL_FOLLOWUP.completionTokens);
  if (!receipt || cairoDateMismatch(councilDate)) return fail('COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED');
  const now = new Date().toISOString();
  const corr = createCorrelationId('OMG-CNL-FOLLOWUP');
  const evidence = JSON.stringify({ predecessor_receipt: receipt, authorization: 'direct_private_founder' });
  const saved = await db.prepare(`
    INSERT OR IGNORE INTO omega_idempotency_keys
       (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    SELECT ?, 'public_youtube_council_decision', ?, ?, 'IN_PROGRESS', ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM omega_resource_reservations WHERE id = ? AND idempotency_key = ? AND channel_id = ? AND call_category = ?
        AND created_at = ? AND status = 'RECONCILED' AND units_reserved = 1 AND units_actual = 1 AND estimated_cost_usd = 0)
      AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ? AND channel_id = ? AND status = 'FENCED_RECONCILED')
      AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ? AND channel_id = ? AND status = 'FAILED'
        AND json_extract(response_json, '$.status') = 'DUAL_PROVIDERS_UNAVAILABLE')
      AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ? AND channel_id = ? AND scope = 'council_recovery_dispatch'
        AND (status IN ('IN_PROGRESS','COMPLETED') OR (status = 'FAILED' AND json_extract(response_json, '$.status') = 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED'))
        AND json_extract(response_json, '$.authorization') = 'direct_private_founder'
        AND json_extract(response_json, '$.previous_receipt_id') = ?)
      AND NOT EXISTS (SELECT 1 FROM creator_meetings WHERE channel_id = ? AND meeting_date = ?)
      AND EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
      AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)
      AND date('now', ?) = ?
  `).bind(third, channel, corr, evidence, now, now, ready.id, secondReservation, channel, OMEGA_SHARED_SANDBASE_CATEGORY, ready.created_at,
    original, channel, second, channel, dispatchKey, channel, receiptId, channel, councilDate, channel, stamp.offset, councilDate).run();
  return saved?.success === true && saved?.meta?.changes === 1
    ? { ok: true, auditKey: third, correlationId: corr, originalReceipt: receipt, retrySuffix: 'founder-followup' }
    : fail('COUNCIL_RECOVERY_FOLLOWUP_NOT_ADMISSIBLE');
}


export async function authorizeOneNewCouncilAttempt(db, env, { councilDate, receiptId }) {
  const channelId = 'tamanina_space';
  const original = `council-public:${channelId}:${councilDate}`;
  const nextKey = `${original}:founder-new`;
  const originalReservation = `shared-sandbase:council-public:${councilDate}`;
  const blocked = status => ({ ok: false, status, llm_calls: 0 });
  if (env.P2MEDIA_RUNTIME_ENV !== 'production' || !sharedSandBaseOpsEnabled(env)
      || !COUNCIL_RECEIPT_UUID.test(receiptId) || cairoDateMismatch(councilDate)
      || typeof db.batch !== 'function') return blocked('COUNCIL_RECOVERY_NOT_AUTHORIZED');
  try {
    const kind = await classifyAuthorizedCouncilRecovery(env, councilDate, receiptId);
    if (kind === 'followup') return await authorizeOneCouncilFollowup(db, env, { councilDate, receiptId });
    if (kind !== 'first') {
      return blocked('COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED');
    }
    const dispatchKey = `council-recovery-dispatch:${channelId}:${councilDate}`;
    const dispatch = await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key = ? AND scope = 'council_recovery_dispatch' AND channel_id = ?
        AND (status IN ('IN_PROGRESS', 'COMPLETED') OR (status = 'FAILED'
          AND json_extract(response_json, '$.status') = 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED'))`)
      .bind(dispatchKey, channelId).first();
    const authorization = JSON.parse(dispatch?.response_json || 'null');
    if (authorization?.authorization !== 'direct_private_founder' || authorization.previous_receipt_id !== receiptId) {
      return blocked('COUNCIL_RECOVERY_FOUNDER_DISPATCH_REQUIRED');
    }
    const [old, res, next] = await Promise.all([
      db.prepare('SELECT status, correlation_id FROM omega_idempotency_keys WHERE idempotency_key = ? AND scope = ? AND channel_id = ?')
        .bind(original, COUNCIL_RECOVERY_SCOPE, channelId).first(),
      db.prepare(`SELECT id, created_at FROM omega_resource_reservations WHERE idempotency_key = ? AND channel_id = ?
        AND call_category = ? AND status = 'RESERVED' AND units_reserved = 1 AND units_actual IS NULL
        AND estimated_cost_usd = 0`).bind(originalReservation, channelId, OMEGA_SHARED_SANDBASE_CATEGORY).first(),
      db.prepare('SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ?').bind(nextKey).first(),
    ]);
    if (next) return blocked('COUNCIL_RECOVERY_ALREADY_CLAIMED');
    if (old?.status !== 'IN_PROGRESS' || !old?.correlation_id || !res?.id) return blocked('COUNCIL_RECOVERY_ORIGINAL_NOT_UNCERTAIN');
    const receipt = await readCouncilRecoveryReceipt(env, receiptId, res.created_at, OBSERVED_COUNCIL_INCIDENT.promptTokens);
    if (!receipt || cairoDateMismatch(councilDate)) return blocked('COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED');
    const now = new Date().toISOString();
    const corr = createCorrelationId('OMG-CNL');
    const evidence = JSON.stringify({ original_receipt: receipt, new_attempt_correlation: corr });
    const cairo = cairoNow();
    // D1 batch is atomic. Every later statement is fenced by the first
    // statement's unique evidence token; simultaneous callers cannot start twice.
    const statements = [
      db.prepare(`UPDATE omega_idempotency_keys SET status = 'FENCED_RECONCILED', response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND status = 'IN_PROGRESS' AND scope = ? AND channel_id = ? AND correlation_id = ?
         AND date('now', ?) = ? AND NOT EXISTS (SELECT 1 FROM creator_meetings WHERE channel_id = ? AND meeting_date = ?)
         AND EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
         AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)
         AND EXISTS (SELECT 1 FROM omega_resource_reservations WHERE id = ? AND idempotency_key = ? AND channel_id = ?
           AND call_category = ? AND created_at = ? AND status = 'RESERVED' AND units_reserved = 1 AND units_actual IS NULL AND estimated_cost_usd = 0)
         AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ?
           AND scope = 'council_recovery_dispatch' AND channel_id = ?
           AND json_extract(response_json, '$.authorization') = 'direct_private_founder'
           AND json_extract(response_json, '$.previous_receipt_id') = ?)
         AND NOT EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ?)`)
        .bind(evidence, now, original, COUNCIL_RECOVERY_SCOPE, channelId, old.correlation_id, cairo.offset, councilDate,
          channelId, councilDate, channelId, res.id, originalReservation, channelId, OMEGA_SHARED_SANDBASE_CATEGORY, res.created_at, dispatchKey, channelId, receiptId, nextKey),
      db.prepare(`UPDATE omega_resource_reservations SET status = 'RECONCILED', units_actual = 1, updated_at = ?
        WHERE id = ? AND status = 'RESERVED' AND EXISTS (SELECT 1 FROM omega_idempotency_keys
          WHERE idempotency_key = ? AND status = 'FENCED_RECONCILED' AND response_json = ?)`)
        .bind(now, res.id, original, evidence),
      db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
        SELECT ?, ?, ?, ?, 'IN_PROGRESS', NULL, ?, ?
        WHERE EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ? AND status = 'FENCED_RECONCILED' AND response_json = ?)
          AND EXISTS (SELECT 1 FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = 1)`)
        .bind(nextKey, COUNCIL_RECOVERY_SCOPE, channelId, corr, now, now, original, evidence, res.id),
    ];
    const saved = await db.batch(statements);
    if (!Array.isArray(saved) || saved.length !== 3 || !saved.every(row => row?.success === true && row?.meta?.changes === 1)) {
      return blocked('COUNCIL_RECOVERY_RECONCILIATION_REQUIRED');
    }
    return { ok: true, auditKey: nextKey, correlationId: corr, originalReceipt: receipt };
  } catch { return blocked('COUNCIL_RECOVERY_RECONCILIATION_REQUIRED'); }
}


export async function callDeepSeekProvider(env, prompt, {
  provider = null,
  systemPrompt = '',
  maxTokens = 2048,
  temperature = 0.45,
  jsonMode = false,
  thinkingLevel = null,
  tools = null,
  toolChoice = null,
  channelId = '',
  employeeId = 'AGT-10',
  capability = 'general_reasoning',
  correlationId = '',
  fetchImpl = null,
  endpointsFixture = null,
  deadline = inferenceDeadline(),
  onInferenceAttempt = null,
  db = null,
  publicOperationsToken = null,
  sharedReservation = null,
  publicCairoDate = null,
  authorizedSharedRoute = false,
  skipUsageLedger = false,
  privateTimeoutCapMs = null,
} = {}) {
  const t0 = Date.now();
  const founderAuthorizedSandBase = Boolean(authorizedSharedRoute) || isFounderAuthorizedSandBaseFallback(env);
  if (sharedSandBaseOpsEnabled(env) && resolveDeepSeekProvider(env, { provider }) === 'sandbase'
      && !founderAuthorizedSandBase && publicOperationsToken !== sharedPublicOperationsToken) {
    return { ok: false, provider: 'sandbase_deepseek_free', error_code: 'SANDBASE_SHARED_POOL_OPERATIONS_ONLY' };
  }
  const availability = await verifyDeepSeekFreeAvailability(env, {
    provider, fetchImpl, endpointsData: endpointsFixture, publicOperationsToken, authorizedSharedRoute,
  });
  const activeProviderKey = availability.provider_key || resolveDeepSeekProvider(env, { provider });
  const providerLabel = activeProviderKey === 'sandbase' ? 'sandbase_deepseek_free' : 'openrouter_deepseek_free';
  const modelId = availability.model_id || (activeProviderKey === 'sandbase' ? DEEPSEEK_SANDBASE_FREE_MODEL_ID : DEEPSEEK_FREE_MODEL_ID);
  const dailyCeiling = Number(env?.P2MEDIA_SANDBASE_SAFE_DAILY_CEILING || (isSandBaseSilverTier(env) ? 1960 : 195));
  const maxSafeCeiling = isSandBaseSilverTier(env) ? 1980 : 195;

  if (!availability.production_eligible) {
    return {
      ok: false,
      provider: providerLabel,
      model: modelId,
      error_code: availability.blockers[0] || 'DEEPSEEK_UNAVAILABLE',
      blockers: availability.blockers,
      availability,
      latency_ms: Date.now() - t0,
    };
  }

  // The shared lane and founder-authorized SandBase free pool are provider-enforced
  // (HTTP 429 on exhaustion, verified $0 catalog pricing); local 195-count cap applies only to legacy mode.
  if (activeProviderKey === 'sandbase' && !founderAuthorizedSandBase && publicOperationsToken !== sharedPublicOperationsToken) {
    if (!isDbAvailable(db) || !Number.isSafeInteger(dailyCeiling) || dailyCeiling < 1 || dailyCeiling > maxSafeCeiling) {
      return { ok: false, provider: providerLabel, model: modelId, error_code: 'SANDBASE_QUOTA_LEDGER_UNAVAILABLE' };
    }
    try {
      await ensureDualIntelligenceTables(db);
      const health = await getProviderHealth(db, 'sandbase');
      if (health.cooldown_active) {
        return { ok: false, provider: providerLabel, model: modelId, status: 429, quota_exhausted: true,
          error_code: 'SANDBASE_SHARED_FREE_POOL_COOLDOWN', retry_after_utc: health.cooldown_until };
      }
      const usage = await getDeepSeekDailyQuotaUsage(db, 'sandbase');
      if (!usage || usage.requests_count >= dailyCeiling) {
        return { ok: false, provider: providerLabel, model: modelId, status: 429,
          quota_exhausted: true, error_code: 'SANDBASE_DAILY_FREE_QUOTA_REACHED' };
      }
      // Atomically reserve before making a request. A timeout remains charged to the
      // local allowance because its provider-side outcome is unknown.
      const key = `${utcDateKey(Date.now())}:sandbase`;
      const result = await db.prepare(`INSERT INTO omega_deepseek_quota_reservations (usage_key, requests_reserved)
        SELECT ?, ? + 1 WHERE NOT EXISTS (
          SELECT 1 FROM omega_provider_health WHERE provider = 'sandbase' AND julianday(cooldown_until) > julianday('now')
        ) ON CONFLICT(usage_key) DO UPDATE SET requests_reserved = MAX(requests_reserved, ?) + 1
        WHERE MAX(requests_reserved, ?) < ?`).bind(key, usage.requests_count, usage.requests_count, usage.requests_count, dailyCeiling).run();
      if (Number(result?.meta?.changes ?? 0) !== 1) {
        return { ok: false, provider: providerLabel, model: modelId, status: 429,
          quota_exhausted: true, error_code: 'SANDBASE_DAILY_FREE_QUOTA_REACHED' };
      }
    } catch {
      return { ok: false, provider: providerLabel, model: modelId, error_code: 'SANDBASE_QUOTA_LEDGER_UNAVAILABLE' };
    }
  }

  assertZeroCostDeepSeekModel(modelId);
  const cleanPrompt = sanitizeScopedReasoningContext(prompt, { channelId });
  const cleanSystem = systemPrompt ? sanitizeScopedReasoningContext(systemPrompt, { channelId, maxChars: 6000 }) : null;

  const needsJsonWord = Boolean(jsonMode) && !/\bjson\b/i.test(`${cleanSystem?.text || ''} ${cleanPrompt.text}`);
  if(!cleanPrompt.text.trim()) return {ok:false,error_code:'EMPTY_MESSAGES',status:400};
  const messages = [];
  if (cleanSystem?.text) {
    messages.push({
      role: 'system',
      content: needsJsonWord ? `${cleanSystem.text}\nReturn valid JSON only.` : cleanSystem.text,
    });
  } else if (needsJsonWord) {
    messages.push({ role: 'system', content: 'Return valid JSON only.' });
  }
  messages.push({ role: 'user', content: cleanPrompt.text });

  const rawEffort = String(thinkingLevel || '').trim().toLowerCase();
  const effort = ['minimal', 'low', 'medium', 'high'].includes(rawEffort)
    ? rawEffort
    : (rawEffort === 'adaptive' || String(env?.P2MEDIA_COGNITIVE_REASONING_DEPTH || '').trim().toLowerCase() === 'adaptive')
      ? selectAdaptiveReasoningDepth({ capability, prompt: cleanPrompt.text, explicitThinkingLevel: null })
      : 'low';
  const requireZdr = String(env?.P2MEDIA_OPENROUTER_ZDR || '').trim().toLowerCase() === 'true';

  const isPublicCouncil = activeProviderKey === 'sandbase'
    && publicOperationsToken === sharedPublicOperationsToken
    && capability === 'public_youtube_council_decision' && Boolean(publicCairoDate);
  const isHostedWorkday = activeProviderKey === 'sandbase'
    && publicOperationsToken === sharedPublicOperationsToken && Boolean(publicCairoDate)
    && (['live_workday_council', 'live_workday_task', 'public_workday_council', 'public_workday_script_artifact', 'public_egypt_trend_analysis'].includes(capability)
      || (['public_council_qa_challenge', 'arena_independent_discovery', 'arena_ceo_planning',
        'arena_specialist_execution', 'arena_unseen_trial_before', 'arena_unseen_trial_after'].includes(capability)
        && env.P2MEDIA_PREVIEW_ISOLATED === 'true'));
  const hostedInference = isPublicCouncil || isHostedWorkday;

  const explicitCap = Number.isSafeInteger(Number(maxTokens)) && Number(maxTokens) > 0 && maxTokens !== null ? Number(maxTokens) : null;
  const body = activeProviderKey === 'sandbase'
    ? (env.P2MEDIA_PREVIEW_ISOLATED === 'true'
      ? {model:modelId,messages,temperature,reasoning_effort:['low','medium','high'].includes(effort)?effort:'low',
        ...(jsonMode?{response_format:{type:'json_object'}}:{}),
        ...(tools?.length?{tools,...(toolChoice?{tool_choice:toolChoice}:{})}:{})}
      : buildSandBaseTextPayload({model:modelId,messages,effort,jsonMode,tools,toolChoice}))
    : {
        model: modelId,
        messages,
        temperature,
        ...(explicitCap ? { max_tokens: explicitCap } : {}),
        reasoning: { effort },
        include_reasoning: true,
        provider: {
          allow_fallbacks: false,
          data_collection: 'deny',
          require_parameters: true,
          ...(requireZdr ? { zdr: true } : {}),
        },
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        ...(Array.isArray(tools) && tools.length > 0 ? { tools, ...(toolChoice ? { tool_choice: toolChoice } : {}) } : {}),
      };

  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  const chatUrl = activeProviderKey === 'sandbase' ? DEEPSEEK_SANDBASE_CHAT_URL : DEEPSEEK_OPENROUTER_CHAT_URL;
  const bearerKey = activeProviderKey === 'sandbase'
    ? String(env.SANDBASE_API_KEY || '').trim()
    : String(env.OPENROUTER_API_KEY || '').trim();
  const headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${bearerKey}`,
    ...(activeProviderKey === 'sandbase'
      ? { 'User-Agent': 'P2Media-OMEGA-DualRouter/1.0' }
      : {
          'HTTP-Referer': 'https://p2media-studio.pages.dev',
          'X-Title': 'P2Media OMEGA Scoped Intelligence',
        }),
  };

  if (publicOperationsToken === sharedPublicOperationsToken) {
    const admission = await db.prepare(
      `SELECT r.id FROM omega_resource_reservations r JOIN omega_control_state o ON o.id = 'global'
         JOIN creator_channels c ON c.id = r.channel_id
         WHERE r.id = ? AND r.channel_id = ? AND r.status = 'RESERVED' AND r.call_category = ?
           AND r.day_key = date('now') AND o.kill_switch_active = 0 AND o.kill_epoch = ?
           AND c.auto_pilot_enabled = 1
           AND NOT EXISTS (SELECT 1 FROM omega_provider_health h WHERE h.provider IN ('sandbase', 'deepseek_free')
             AND julianday(h.cooldown_until) > julianday('now'))`
    ).bind(sharedReservation?.id || '', channelId, OMEGA_SHARED_SANDBASE_CATEGORY, sharedReservation?.epoch ?? -1)
      .first().catch(() => null);
    const todayCairoNow = cairoNow().date;
    const yesterdayCairoNow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
    const dateOk = !publicCairoDate || publicCairoDate === todayCairoNow || (capability === 'live_workday_task' && publicCairoDate === yesterdayCairoNow);
    if (!admission?.id || !dateOk) {
      return { ok: false, provider: providerLabel, model: modelId, error_code: 'SANDBASE_PRE_SEND_ADMISSION_UNVERIFIED' };
    }
  }

  try {
    onInferenceAttempt?.();
    // Preserve the frozen Arena protocol. Production uses the job window.
    const arena = capability.startsWith('arena_') && env.P2MEDIA_PREVIEW_ISOLATED === 'true';
    const legacyHosted = hostedInference && typeof fetchImpl !== 'function'
      && String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
    // Leave room for a separate, budgeted text-only inference and D1 settlement.
    // Neither the Studio timeout nor the isolated Arena protocol changes.
    const ctx=requestContext();
    const isStudioReleaseCap = ['production_workday_episode_release', 'production_workday_episode_review'].includes(capability);
    const hasWorkersAiBackup = Boolean(env.AI && env.ARENA_DB && env.ARENA_DB !== db);
    const hasPaidEmergencyBackup = String(env.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production'
      && String(env.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() !== 'true'
      && String(env.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true'
      && Boolean(String(env.SANDBASE_API_KEY || '').trim());
    const hasGeminiBackupKey = Boolean(String(env.GEMINI_API_KEY_BACKUP || env.GEMINI_API_KEY_BACKUP_2 || '').trim());
    const hasOpenRouterBackupKey = activeProviderKey === 'sandbase' && Boolean(String(env.OPENROUTER_API_KEY || '').trim());
    const hasAnyProdBackup = hasWorkersAiBackup || hasPaidEmergencyBackup || hasGeminiBackupKey || hasOpenRouterBackupKey;
    // Never leave SandBase :free unbounded past 55s on Studio release/review (Dec 27 15:32 regression):
    // always cap it cleanly so Paid / Google Gemini Backup can run before Cloudflare's 104s wall!
    const reserveForStudioRelease = Boolean(ctx && hasAnyProdBackup && isStudioReleaseCap && !arena);
    const reserveForPrivateTelegram = Boolean(ctx && capability === 'private_telegram_conversation' && !arena);
    const reserveForBackup=ctx && hasAnyProdBackup && Date.now()-ctx.start<60000
      && ['live_workday_council','live_workday_task','public_youtube_council_decision'].includes(capability)
      && (isHostedWorkday || isPublicCouncil) && !arena
      && (env.P2MEDIA_GEMINI_VISION_ONLY==='true'
          || String(env.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED || '').trim().toLowerCase()==='true'
          || String(env.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase()==='true'
          || hasGeminiBackupKey
          || hasOpenRouterBackupKey);
    const privateTgBaseMs = ctx ? Math.min(24000, Math.max(8000, ctx.start + 66000 - Date.now())) : 24000;
    const privateTgCapMs = (Number.isFinite(Number(privateTimeoutCapMs)) && Number(privateTimeoutCapMs) >= 6000)
      ? Math.min(privateTgBaseMs, Number(privateTimeoutCapMs))
      : privateTgBaseMs;
    const resp = await fetchFn(chatUrl, {
      method: 'POST',
      headers,
      redirect: 'manual',
      ...(reserveForStudioRelease ? { signal: AbortSignal.timeout(Math.min(16000, Math.max(6000, ctx.start + 62000 - Date.now()))) }
        : reserveForPrivateTelegram ? { signal: AbortSignal.timeout(privateTgCapMs) }
        : reserveForBackup ? {signal:AbortSignal.timeout(Math.min(28000,Math.max(1,ctx.start+65000-Date.now())))}
        : hostedInference ? {} : { signal: arena ? AbortSignal.timeout(45000) : inferenceSignal(deadline) }),
      body: JSON.stringify(body),
    });

    if(activeProviderKey==='sandbase' && resp.headers.has('X-LLM-Cost') && parseExactZeroCost(resp.headers.get('X-LLM-Cost'))!=='ZERO')
      return {ok:false,error_code:'DEEPSEEK_PAID_ROUTE_BLOCKED',reconcile_before_retry:true};
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const errPrefix = activeProviderKey === 'sandbase' ? 'SANDBASE_HTTP' : 'OPENROUTER_HTTP';
      const errCode = `${errPrefix}_${resp.status}`;
      const rejection = resp.status === 400 ? rejectedRequestReason(errText) : null;
      const diagnostic = rejection ? errCode + ':' + rejection : errCode;
      const retry=resp.headers.get('Retry-After')?.trim()||'';
      const retryMs=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now();
      let dailyExhaustion = false;
      if (activeProviderKey === 'sandbase' && resp.status === 429) {
        const now = Date.now();
        const nextUtcDay = new Date(now).setUTCHours(24, 0, 0, 0);
        const retryAfter = resp.headers.get('Retry-After');
        const trimmed = String(retryAfter || '').trim();
        const delay = /^\d+$/.test(trimmed) ? Number(trimmed)
          : Math.ceil((Date.parse(trimmed) - now) / 1000);
        const untilDayReset = Math.ceil((nextUtcDay - now) / 1000);
        dailyExhaustion = /"message"\s*:\s*"free model daily limit reached\b/i.test(errText)
          || /^free model daily limit reached\b/i.test(errText.trim())
          || /"error"\s*:\s*"free model daily limit reached\b/i.test(errText);
        const finiteProviderDelay = Number.isFinite(delay) && delay >= 0 ? Math.min(86400, delay) : 60;
        const cooldownSeconds = Math.max(finiteProviderDelay, dailyExhaustion ? untilDayReset : 0);
        const cooldownMeta = {
          errorCode: errCode,
          reason: dailyExhaustion ? 'free_model_daily_quota_reached' : 'free_model_shared_pool_rate_or_concurrency_limited',
          cooldownSeconds,
        };
        const recorded = await markProviderCooldown(db, 'sandbase', cooldownMeta).catch(() => null);
        // Mirror cooldown onto 'deepseek_free' so all callers read a unified health state (closes R8 split-brain)
        await markProviderCooldown(db, 'deepseek_free', cooldownMeta).catch(() => null);
        if (!recorded) {
          return { ok: false, provider: providerLabel, model: modelId, status: 429, quota_exhausted: dailyExhaustion,
            daily_quota_exhausted: dailyExhaustion, rate_limited: !dailyExhaustion,
            error_code: 'SANDBASE_SHARED_FREE_POOL_COOLDOWN_UNVERIFIED' };
        }
      } else if (activeProviderKey === 'sandbase' && [503, 504].includes(resp.status)) {
        const isStudioReleaseFail = ['production_workday_episode_release', 'production_workday_episode_review'].includes(capability);
        await recordSandBaseTransientFailure(db, {
          errorCode: errCode,
          reason: `sandbase_http_${resp.status}`,
          threshold: isStudioReleaseFail ? 2 : 4,
        }).catch(() => null);
      }
      if (!skipUsageLedger) {
        await recordDeepSeekQuotaTelemetry(db, {
          provider: activeProviderKey,
          status: resp.status,
          latencyMs: Date.now() - t0,
          errorCode: diagnostic,
        }).catch(() => {});
      }
      return {
        ok: false,
        provider: providerLabel,
        model: modelId,
        status: resp.status,
        error_code: errCode,
        error_detail: rejection || errCode,
        diagnostic_code: diagnostic,
        ...([429,503].includes(resp.status)&&retryMs>0?{retry_after_ms:Math.min(86400000,retryMs)}:{}),
        quota_exhausted: resp.status === 402 || dailyExhaustion,
        daily_quota_exhausted: dailyExhaustion,
        rate_limited: resp.status === 429 && !dailyExhaustion,
        latency_ms: Date.now() - t0,
      };
    }

    const data = await resp.json();
    const returnedModel = String(data?.model || '').trim();
    if (returnedModel) assertZeroCostDeepSeekModel(returnedModel);
    const ids = [...new Set([data?.id, resp.headers.get('x-request-id')].filter(id =>
      typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(id)
        && id !== bearerKey && !/^(?:sk[-_]|AIza|ya29\.|gh[pousr]_)/i.test(id)))];
    let responseId = ids[0];
    if (!responseId || !returnedModel || returnedModel !== modelId) {
      await recordDeepSeekQuotaTelemetry(db, {
        provider: activeProviderKey, status: 502, errorCode: 'DEEPSEEK_RECEIPT_UNVERIFIED',
      }).catch(() => {});
      return { ok: false, provider: providerLabel, model: modelId,
        error_code: 'DEEPSEEK_RECEIPT_UNVERIFIED', latency_ms: Date.now() - t0 };
    }
    const reportedCosts = [data?.usage?.cost, data?.usage?.cost_usd]
      .filter(v => v != null).map(parseExactZeroCost);
    let costClass = reportedCosts.some(v => v !== 'ZERO') ? 'NONZERO_OR_INVALID'
      : reportedCosts.includes('ZERO') ? 'ZERO' : 'UNVERIFIED';
    // The hosted Arena runs with preview isolation but uses real SandBase
    // inference. Its responses can omit cost just like production responses.
    const needsPaidCostEvidence = activeProviderKey === 'sandbase'
      && (String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production'
        || (publicOperationsToken === sharedPublicOperationsToken && env.P2MEDIA_PREVIEW_ISOLATED === 'true'));
    let costSource = costClass === 'ZERO' ? 'PROVIDER_RESPONSE' : null;
    if (needsPaidCostEvidence && costClass === 'UNVERIFIED') {
      for (const candidate of ids) {
        costClass = await readSandBaseSettledCost(fetchFn, { apiKey: bearerKey, responseId: candidate, modelId });
        if (costClass === 'NO_MATCH') continue;
        responseId = candidate;
        if (costClass === 'ZERO') costSource = 'SANDBASE_SETTLED_ACCOUNT_HISTORY';
        break;
      }
    }
    if (costClass === 'NONZERO_OR_INVALID' || (needsPaidCostEvidence && costClass !== 'ZERO')) {
      const errorCode = costClass === 'NONZERO_OR_INVALID' ? 'DEEPSEEK_PAID_ROUTE_BLOCKED' : 'SANDBASE_COST_RECEIPT_UNVERIFIED';
      await recordDeepSeekQuotaTelemetry(db, { provider: activeProviderKey, status: 502, errorCode }).catch(() => {});
      return { ok: false, provider: providerLabel, model: modelId, error_code: errorCode,
        reconcile_before_retry: true, latency_ms: Date.now() - t0 };
    }
    const actualCost = costClass === 'ZERO' ? 0 : null;
    const rawMsg = data?.choices?.[0]?.message || {};
    const toolCalls = Array.isArray(rawMsg?.tool_calls) ? rawMsg.tool_calls : [];
    const text = String(rawMsg?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    const usage = data?.usage || {};
    const inputTokens = Number(usage.prompt_tokens || 0);
    const outputTokens = Number(usage.completion_tokens || 0);
    const reasoningTokens = Number(usage?.completion_tokens_details?.reasoning_tokens || 0);
    const totalTokens = Number(usage.total_tokens || inputTokens + outputTokens);
    const latencyMs = Date.now() - t0;
    const finishReason = data?.choices?.[0]?.finish_reason || null;
    const councilTruncated = hostedInference && finishReason === 'length';
    if (councilTruncated || (!text && toolCalls.length === 0)) {
      const emptyCode = councilTruncated
        ? (isHostedWorkday ? 'SANDBASE_WORKDAY_OUTPUT_TRUNCATED' : 'SANDBASE_COUNCIL_OUTPUT_TRUNCATED')
        : activeProviderKey === 'sandbase' ? 'SANDBASE_EMPTY_RESPONSE' : 'OPENROUTER_EMPTY_RESPONSE';
      await recordDeepSeekQuotaTelemetry(db, {
        provider: activeProviderKey,
        status: 502,
        latencyMs, tokens: hostedInference ? totalTokens : 0,
        errorCode: emptyCode,
      }).catch(() => {});
      return {
        ok: false,
        provider: providerLabel,
        model: modelId,
        finish_reason: finishReason,
        error_code: emptyCode,
        latency_ms: latencyMs,
        ...(hostedInference ? { rejected_provider_receipt: {
          response_id: responseId, provider: providerLabel, model: modelId, finish_reason: finishReason,
          usage: { input_tokens: inputTokens, output_tokens: outputTokens,
            total_tokens: totalTokens, reasoning_tokens: reasoningTokens, cost_usd: actualCost },
        } } : {}),
      };
    }


    await recordDeepSeekQuotaTelemetry(db, {
      provider: activeProviderKey,
      status: 200,
      tokens: totalTokens,
      latencyMs,
    }).catch(() => {});

    return {
      ok: true,
      provider: providerLabel,
      model: returnedModel,
      requested_model: modelId,
      finish_reason: finishReason,
      text,
      tool_calls: toolCalls,
      reasoning_summary_present: Boolean(
        rawMsg?.reasoning
        || rawMsg?.reasoning_content
        || rawMsg?.reasoning_details
        || reasoningTokens > 0
      ),
      provider_response: {
        provider: providerLabel,
        model: returnedModel,
        response_id: responseId,
        finish_reason: finishReason,
        ...(finishReason === 'length' ? { truncation_code: 'PROVIDER_MAX_TOKENS_REACHED' } : {}),
        provider_returned: true,
        usage: {
          input_tokens: inputTokens,
          output_tokens: outputTokens,
          reasoning_tokens: reasoningTokens,
          total_tokens: totalTokens,
          cost_usd: actualCost,
          cost_evidence_source: costSource,
        },
        privacy_controls_enforced: activeProviderKey === 'sandbase'
          ? {
              provider: 'sandbase',
              upstream_zdr_guarantee: false,
              retention: 'ROUTE_SPECIFIC_NOT_INFERRED',
              api_key_spend_cap_usd: (publicOperationsToken === sharedPublicOperationsToken || founderAuthorizedSandBase)
                ? null : DEEPSEEK_SANDBASE_ACCOUNT_POLICY.api_key_spend_cap_usd,
              data_scope: founderAuthorizedSandBase
                ? 'FOUNDER_AUTHORIZED_OPERATIONAL_AND_PRIVATE'
                : (publicOperationsToken === sharedPublicOperationsToken ? 'PUBLIC_NUMERIC_ONLY' : null),
              redacted_credentials_count: cleanPrompt.redacted_credentials_count + (cleanSystem?.redacted_credentials_count || 0),
              channel_scope: cleanPrompt.channel_id,
              employee_id: employeeId,
              capability,
              correlation_id: correlationId,
            }
          : {
              allow_fallbacks: false,
              data_collection: 'deny',
              zdr: requireZdr,
              redacted_credentials_count: cleanPrompt.redacted_credentials_count + (cleanSystem?.redacted_credentials_count || 0),
              channel_scope: cleanPrompt.channel_id,
              employee_id: employeeId,
              capability,
              correlation_id: correlationId,
            },
      },
      latency_ms: latencyMs,
    };
  } catch (err) {
    const msg = String(err?.message || err);
    const timeout = ['TimeoutError', 'AbortError'].includes(err?.name) || ['LLM_CALL_TIMEOUT', 'TIMEOUT_OR_ABORT'].includes(msg);
    const councilTimedOut = isPublicCouncil && timeout;
    const paidRoute = msg.includes('DEEPSEEK_PAID');
    const hostedUnknown = isHostedWorkday && !paidRoute;
    const errCode = councilTimedOut ? 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED'
      : paidRoute ? 'DEEPSEEK_PAID_ROUTE_BLOCKED'
      : hostedUnknown ? (timeout ? 'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED'
        : err?.name === 'SyntaxError' ? 'SANDBASE_WORKDAY_RESPONSE_UNPARSEABLE'
        : 'SANDBASE_WORKDAY_TRANSPORT_OUTCOME_UNVERIFIED')
      : activeProviderKey === 'sandbase' ? 'SANDBASE_REQUEST_ERROR' : 'OPENROUTER_REQUEST_ERROR';
    if (activeProviderKey === 'sandbase' && !paidRoute && (timeout || errCode === 'SANDBASE_REQUEST_ERROR')) {
      const isStudioReleaseFail = ['production_workday_episode_release', 'production_workday_episode_review'].includes(capability);
      await recordSandBaseTransientFailure(db, {
        errorCode: errCode,
        reason: timeout ? 'sandbase_timeout_or_abort' : 'sandbase_request_error',
        threshold: isStudioReleaseFail ? 2 : 4,
      }).catch(() => null);
    }
    return {
      ok: false,
      provider: providerLabel,
      model: modelId,
      error_code: errCode,
      timed_out: timeout,
      error_detail: hostedInference ? undefined : msg.slice(0, 300),
      ...(!paidRoute ? { reconcile_before_retry: true } : {}),
      latency_ms: Date.now() - t0,
    };
  }
}

const callDeepSeekOpenRouter = callDeepSeekProvider;


export async function runContinuousDeepSeekProviderDiscovery(db, env = {}, {
  fetchImpl = null,
  timeoutMs = 5000,
  recordEvidence = true,
} = {}) {
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  const startedAt = Date.now();
  const candidates = [];

  const safeJsonFetch = async (url, headers = {}) => {
    const t = Date.now();
    try {
      const resp = await fetchFn(url, {
        method: 'GET',
        headers: { accept: 'application/json', ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await resp.text().catch(() => '');
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { ok: resp.ok, status: resp.status, latency_ms: Date.now() - t, json, text };
    } catch (e) {
      return { ok: false, status: null, latency_ms: Date.now() - t, error: String(e?.message || e) };
    }
  };

  // 1) SandBase (Onboarded primary free provider)
  const sbKey = String(env?.SANDBASE_API_KEY || '').trim();
  const sbCatalog = await safeJsonFetch('https://www.sandbase.ai/models/deepseek.md', { accept: 'text/markdown' });
  const sbApiCheck = sbKey
    ? await safeJsonFetch(DEEPSEEK_SANDBASE_MODELS_URL, { authorization: `Bearer ${sbKey}` })
    : null;
  const sbFreeCatalogMatch = /deepseek\/deepseek-v4\.[0-9.a-z-]*:free/i.exec(String(sbCatalog.text || ''))?.[0] || null;
  const sbFreeModelsApi = Array.isArray(sbApiCheck?.json?.data)
    ? sbApiCheck.json.data.filter((m) => String(m?.id || '').includes('deepseek') && String(m?.id || '').endsWith(':free')).map((m) => m.id)
    : [];
  candidates.push({
    provider: 'sandbase',
    onboarded: Boolean(sbKey),
    active_free_models: sbFreeModelsApi.length ? sbFreeModelsApi : (sbFreeCatalogMatch ? [sbFreeCatalogMatch] : []),
    cost_usd_per_token: 0,
    commercial_allowed: true,
    zdr_upstream: false,
    quotas: { rpm: 30, rpd_bronze: 200 },
    probe_status: sbApiCheck ? sbApiCheck.status : sbCatalog.status,
    auto_activation_allowed: false, // Discovery is not a production qualification or privacy review.
    note: sbCatalog.ok || sbApiCheck?.ok ? 'Verified active $0 tier' : 'Catalog/API probe degraded',
  });

  // 2) OpenRouter (Public free endpoint monitor)
  const orProbe = await safeJsonFetch(DEEPSEEK_OPENROUTER_ENDPOINTS_URL);
  const orEndpoints = Array.isArray(orProbe.json?.data?.endpoints) ? orProbe.json.data.endpoints : [];
  candidates.push({
    provider: 'openrouter',
    onboarded: Boolean(String(env?.OPENROUTER_API_KEY || '').trim()),
    active_free_models: orEndpoints.length > 0 ? [DEEPSEEK_FREE_MODEL_ID] : [],
    active_endpoints_count: orEndpoints.length,
    cost_usd_per_token: 0,
    probe_status: orProbe.status,
    auto_activation_allowed: false,
    note: orEndpoints.length > 0 ? 'Active free endpoint detected — requires manual qualification' : 'Zero active free endpoints',
  });

  // 3) OrcaRouter (Public ZDR backup monitor)
  const orcaPkg = await safeJsonFetch(DEEPSEEK_ORCAROUTER_PUBLIC_PACKAGE_URL);
  const orcaTiers = orcaPkg.json?.data?.free_tier?.tiers || [];
  const orcaZeroTier = orcaTiers.find((t) => Number(t?.min_paid_usd) === 0) || null;
  const orcaFreeModels = (orcaPkg.json?.data?.models || []).map((m) => m.free_alias).filter((id) => String(id).includes('deepseek'));
  candidates.push({
    provider: 'orcarouter',
    onboarded: false,
    active_free_models: orcaFreeModels,
    cost_usd_per_token: 0,
    zdr_upstream: true,
    quotas: orcaZeroTier ? { rpm: orcaZeroTier.rpm, rpd: orcaZeroTier.rpd } : null,
    probe_status: orcaPkg.status,
    auto_activation_allowed: false,
    note: 'Requires separate OAuth + Turnstile + established GitHub + prompt-cap verification before any use',
  });

  // 4) Official DeepSeek Updates feed (Release tracker)
  const dsUpdates = await safeJsonFetch(DEEPSEEK_OFFICIAL_RELEASES_URL, { accept: 'text/html' });
  const latestReleaseMatches = [...new Set(
    String(dsUpdates.text || '').match(/DeepSeek[- ]V\d+(?:\.\d+)?(?:[- ][A-Za-z0-9]+)*/gi) || []
  )].slice(0, 6);

  const report = {
    ok: true,
    checked_at: cairoNow().iso,
    additional_spend_usd: 0,
    auto_deployed: false,
    active_provider: resolveDeepSeekProvider(env),
    candidates,
    official_deepseek_feed: {
      url: DEEPSEEK_OFFICIAL_RELEASES_URL,
      status: dsUpdates.status,
      detected_versions: latestReleaseMatches,
    },
    latency_ms: Date.now() - startedAt,
  };

  if (recordEvidence && isDbAvailable(db)) {
    await ensureDualIntelligenceTables(db);
    await recordOmegaEvidence(db, {
      eventType: 'DEEPSEEK_CONTINUOUS_PROVIDER_DISCOVERY',
      source: 'omega_dual_intelligence',
      channelId: 'company_wide',
      evidence: report,
      correlationId: createCorrelationId('ds-disc'),
    }).catch(() => {});
  }

  return report;
}


export async function verifySandBaseSilverQualification(env = {}, {
  db = null,
  arenaDb = null,
  fetchImpl = null,
} = {}) {
  const key = String(env?.SANDBASE_API_KEY || '').trim();
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  const checkedAt = new Date().toISOString();
  if (!key) {
    return { ok: false, silver_qualified: false, reason: 'SANDBASE_API_KEY_MISSING', checked_at: checkedAt };
  }
  const keyFingerprint = (await sha256ShortHex(key)).slice(0, 16);
  const authHeaders = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
  const safeGet = async (url) => {
    try {
      const resp = await fetchFn(url, {
        method: 'GET',
        headers: authHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      const rateHeaders = {};
      for (const [hk, hv] of resp.headers.entries()) {
        if (/^(?:x-)?ratelimit|retry-after|x-tier|x-org/i.test(hk)) {
          rateHeaders[hk.toLowerCase()] = String(hv).slice(0, 80);
        }
      }
      const rawText = await resp.text().catch(() => '');
      let json = null;
      try { json = JSON.parse(rawText); } catch {}
      return { ok: resp.ok, status: resp.status, json, rateHeaders };
    } catch (err) {
      return { ok: false, status: null, error: String(err?.message || err).slice(0, 120), rateHeaders: {} };
    }
  };

  const utcDay = utcDateKey(Date.now());
  const histUrl = `${SANDBASE_ACCOUNT_HISTORY_URL}?type=llm&time_basis=created_at&start_at=${utcDay}T00:00:00.000Z&end_at=${encodeURIComponent(checkedAt)}&page_size=5&model=${encodeURIComponent(DEEPSEEK_SANDBASE_FREE_MODEL_ID)}`;
  const [balRes, modelRes, histRes] = await Promise.all([
    safeGet(SANDBASE_ACCOUNT_BALANCE_URL),
    safeGet(`${DEEPSEEK_SANDBASE_MODELS_URL}/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`),
    safeGet(histUrl),
  ]);

  const balObj = balRes.json?.data || balRes.json || {};
  const rawBalance = balObj?.balance ?? balObj?.balance_usd ?? balObj?.available_balance ?? balObj?.credit_balance ?? balObj?.credits ?? balObj?.usd_balance ?? null;
  const balanceUsd = rawBalance !== null && Number.isFinite(Number(rawBalance)) ? Number(rawBalance) : null;
  const rawTier = String(balObj?.tier || balObj?.account_tier || balObj?.level || balObj?.membership_tier || '').trim();
  const autoTopUpRaw = balObj?.auto_top_up ?? balObj?.auto_recharge ?? balObj?.auto_refill ?? null;
  const autoTopUpDisabled = autoTopUpRaw === false || autoTopUpRaw === 0 || String(autoTopUpRaw).toLowerCase() === 'false' || String(autoTopUpRaw).toLowerCase() === 'disabled'
    ? true
    : (autoTopUpRaw === true || autoTopUpRaw === 1 ? false : null);

  const card = modelRes.json?.model_card || null;
  const zeroPrice = (v) => parseExactZeroCost(v) === 'ZERO';
  const freeModelZeroCostVerified = Boolean(
    modelRes.ok
    && modelRes.json?.enabled === true
    && (modelRes.json?.name ?? modelRes.json?.id) === DEEPSEEK_SANDBASE_FREE_MODEL_ID
    && card
    && zeroPrice(card.prompt_token_price)
    && zeroPrice(card.completion_token_price)
    && !Object.entries(card).some(([k, v]) => /(?:price|cost)$/.test(k) && v != null && !zeroPrice(v))
  );

  const histItems = Array.isArray(histRes.json?.items) ? histRes.json.items : [];
  const allRecentHistoryZeroCost = histItems.length === 0 || histItems.every((it) => it?.status !== 'completed' || parseExactZeroCost(it?.user_cost) === 'ZERO');
  const orgTodayCalls = Number.isSafeInteger(histRes.json?.total) ? histRes.json.total : null;

  const [prodCountRow, arenaCountRow] = await Promise.all([
    isDbAvailable(db) ? db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE day_key = ? AND call_category = ? AND status IN ('RESERVED','RECONCILED')`
    ).bind(utcDay, OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => null) : Promise.resolve(null),
    isDbAvailable(arenaDb) ? arenaDb.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE day_key = ? AND call_category = ? AND status IN ('RESERVED','RECONCILED')`
    ).bind(utcDay, OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => null) : Promise.resolve(null),
  ]);

  const prodUsed = Number(prodCountRow?.cnt || 0);
  const arenaUsed = Number(arenaCountRow?.cnt || 0);
  const measuredTotalUsed = orgTodayCalls !== null ? Math.max(orgTodayCalls, prodUsed + arenaUsed) : (prodUsed + arenaUsed);
  const silverByTier = /silver|gold|platinum/i.test(rawTier);
  const silverByBalance = balanceUsd !== null && balanceUsd >= 10;
  const silverQualified = Boolean(
    balRes.ok && histRes.ok && freeModelZeroCostVerified && allRecentHistoryZeroCost
    && (silverByTier || silverByBalance)
  );
  const effectiveDailyLimit = silverQualified
    ? DEEPSEEK_SANDBASE_ACCOUNT_POLICY.daily_free_limit_silver
    : resolveSandBaseDailyFreeLimit(env);

  return {
    ok: balRes.ok || histRes.ok,
    checked_at: checkedAt,
    api_key_sha256_prefix: keyFingerprint,
    org_alignment_verified: Boolean(balRes.ok && histRes.ok),
    balance_http_status: balRes.status,
    balance_usd: balanceUsd,
    balance_fields_present: Object.keys(balObj).filter((k) => !/key|token|secret/i.test(k)).slice(0, 20),
    reported_tier: rawTier || (silverByBalance ? 'silver_inferred_from_balance_gte_10' : 'unreported_in_balance_payload'),
    auto_top_up_disabled: autoTopUpDisabled,
    exact_free_model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
    free_model_zero_cost_verified: freeModelZeroCostVerified,
    recent_history_all_zero_cost: allRecentHistoryZeroCost,
    silver_qualified: silverQualified,
    expected_silver_limits: {
      daily_free_requests: 2000,
      rpm_free: 60,
      max_concurrent_tasks: 10,
      arena_allocation: 1960,
      production_emergency_reserve: 40,
      fixed_500_reservation_removed: true,
    },
    observed_ratelimit_headers: { ...balRes.rateHeaders, ...modelRes.rateHeaders, ...histRes.rateHeaders },
    today_utc_usage: {
      day_utc: utcDay,
      org_history_free_deepseek_calls: orgTodayCalls,
      prod_ledger_calls: prodUsed,
      arena_ledger_calls: arenaUsed,
      effective_daily_limit: effectiveDailyLimit,
      remaining_free_quota_estimate: Math.max(0, effectiveDailyLimit - measuredTotalUsed),
    },
  };
}

/**
 * Phase 04 — Bidirectional Router Execution & Verification (`Gemini <-> DeepSeek <-> Eligible Workers AI -> Checkpoint`):
 * Never misrepresents fallback or cached responses as genuine primary inference.
 */
