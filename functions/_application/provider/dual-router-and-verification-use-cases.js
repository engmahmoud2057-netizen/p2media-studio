/**
 * P2Media Clean Architecture — Dual Status, Capability Router & Verification Use Cases
 * ====================================================================================
 */

import { outbound as fetch } from "../../_studio-transport.js";
import { inferenceDeadline, inferenceSignal } from "../../_omega-inference-window.js";
import {
  APPROVED_GEMINI_CASCADE,
  COGNITIVE_POLICY_ID,
  COMPLEXITY_ROUTING_TIERS,
  isCognitivePolicyEnforced,
  isComplexityRouterEnabled,
  isGeminiVisionOnlyPolicy,
  resolveInstitutionGeminiCascade,
  selectAdaptiveReasoningDepth,
} from "../../_omega-cognitive-policy.js";
import { executePinnedWorkersAiModel } from "../../_omega-workers-ai.js";
import { cairoNow, callGeminiCreator, extractJsonSafe, uid } from "../../_creator-core.js";
import {
  createCorrelationId,
  ensureOmegaTables,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import {
  DUAL_INTELLIGENCE_MODES,
  DEEPSEEK_FREE_MODEL_ID,
  DEEPSEEK_PAID_MODEL_ID,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_PAID_MODEL_ID,
  DUAL_FORBIDDEN_FALLBACK_PROVIDERS,
  DUAL_CAPABILITY_SET,
  matchesQualifiedGeminiModel,
  isDbAvailable,
  resolveTelegramFreeGeminiApiKey,
  isFounderAuthorizedSandBaseFallback,
  resolveDualIntelligenceMode,
  resolveDeepSeekProvider,
} from "../../_domain/provider/dual-routing-policies.js";
import { parseQualifiedGeminiModels } from "../../_infrastructure/providers/provider-runtime-helpers.js";
import {
  ensureDualIntelligenceTables,
  sanitizeScopedReasoningContext,
  getDeepSeekDailyQuotaUsage,
  getProviderHealth,
  markProviderCooldown,
  clearProviderCooldown,
  checkpointReasoningTask,
  writeDualTrace,
} from "../../_infrastructure/d1/dual-state-and-quota-repository.js";
import {
  verifyDeepSeekFreeAvailability,
  callDeepSeekProvider,
} from "../../_infrastructure/providers/sandbase-gateway.js";
import { executePinnedArenaGeminiModel } from "../../_infrastructure/providers/gemini-emergency-and-arena-gateway.js";
import { executeDualReasoning } from "./execute-dual-reasoning-use-case.js";

export async function getDualIntelligenceStatus(db, env = {}, {
  fetchImpl = null,
  endpointsFixture = null,
  includeLiveProbe = false,
} = {}) {
  const mode = resolveDualIntelligenceMode(env);
  const activeProviderKey = resolveDeepSeekProvider(env);
  const deepseekPreflight = includeLiveProbe || endpointsFixture
    ? await verifyDeepSeekFreeAvailability(env, { provider: activeProviderKey, fetchImpl, endpointsData: endpointsFixture })
    : await verifyDeepSeekFreeAvailability(env, {
        provider: activeProviderKey,
        endpointsData: endpointsFixture || undefined,
        fetchImpl: includeLiveProbe ? fetchImpl : async () => new Response(JSON.stringify({ data: { endpoints: [] } }), { status: 503 }),
      });

  const geminiHealth = await getProviderHealth(db, 'gemini');
  const deepseekHealth = await getProviderHealth(db, 'deepseek_free');
  const deepseekDailyQuota = await getDeepSeekDailyQuotaUsage(db, activeProviderKey).catch(() => null);
  let pendingCheckpoints = 0;
  let completedResumes = 0;
  let recentTraces = [];

  if (isDbAvailable(db)) {
    await ensureDualIntelligenceTables(db);
    const pRow = await db.prepare(
      "SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints WHERE status = 'CHECKPOINTED_AWAITING_RESOURCES'"
    ).first().catch(() => null);
    const cRow = await db.prepare(
      "SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints WHERE status = 'COMPLETED'"
    ).first().catch(() => null);
    const tRows = await db.prepare(
      `SELECT execution_id, employee_id, channel_id, actual_model_and_provider_json, resource_consumption_json, fallback_reason, provenance_class, created_at
         FROM omega_execution_traces
        WHERE intelligence_architecture_version = 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK'
        ORDER BY created_at DESC LIMIT 8`
    ).all().catch(() => ({ results: [] }));
    pendingCheckpoints = Number(pRow?.cnt || 0);
    completedResumes = Number(cRow?.cnt || 0);
    recentTraces = tRows?.results || [];
  }

  return {
    architecture: 'DUAL_GEMINI_DEEPSEEK',
    mode,
    founder_private_fallback_authorized: isFounderAuthorizedSandBaseFallback(env),
    fail_closed_default: DUAL_INTELLIGENCE_MODES.DISABLED,
    primary: {
      provider: 'google_gemini',
      api_key_configured: Boolean(String(env?.GEMINI_API_KEY || '').trim()),
      health: geminiHealth,
    },
    secondary: {
      provider: activeProviderKey === 'sandbase' ? 'sandbase_deepseek_free' : 'openrouter_deepseek_free',
      provider_key: activeProviderKey,
      model_id: activeProviderKey === 'sandbase' ? DEEPSEEK_SANDBASE_FREE_MODEL_ID : DEEPSEEK_FREE_MODEL_ID,
      paid_model_blocked: activeProviderKey === 'sandbase' ? DEEPSEEK_SANDBASE_PAID_MODEL_ID : DEEPSEEK_PAID_MODEL_ID,
      health: deepseekHealth,
      daily_quota: deepseekDailyQuota,
      preflight: deepseekPreflight,
    },
    suppressed_fallbacks_when_active: [...DUAL_FORBIDDEN_FALLBACK_PROVIDERS],
    legacy_fallback_preserved_when_disabled: true,
    checkpoints: {
      pending_awaiting_resources: pendingCheckpoints,
      resumed_completed: completedResumes,
    },
    recent_traces: recentTraces,
    // Production callers cannot yet supply a verified provider quota snapshot.
    release_gate_ready: false,
    release_blockers: [...new Set([...deepseekPreflight.blockers, 'OMEGA_SPARE_QUOTA_UNVERIFIED'])],
  };
}

/**
 * Non-intrusive, $0.00 continuous provider & DeepSeek release discovery monitor
 * (scheduled daily via `omega-audit-scheduled.js` and on-demand via `omega-control.js`).
 * Tracks official DeepSeek release feeds, active free endpoints, quota changes, and candidate free routers.
 * NEVER auto-activates unverified providers or models.
 */

export async function runDualIntelligenceCapability(db, env = {}, {
  capability = 'collective_brain',
  channelId = '',
  employeeId = 'AGT-01',
  prompt,
  systemPrompt = '',
  jsonMode = false,
  thinkingLevel = null,
  maxTokens = 2048,
  preferredGeminiModels = null,
  routingTier = null,
  correlationId = '',
  fetchImpl = null,
  endpointsFixture = null,
  reserveBudget = null,
  checkpointOnDualFailure = true,
} = {}) {
  const cap = String(capability || '').trim();
  if (!DUAL_CAPABILITY_SET.has(cap)) {
    throw new Error(`DUAL_UNSUPPORTED_CAPABILITY: ${cap}`);
  }
  const policyEnforced = isCognitivePolicyEnforced(env);
  const models = policyEnforced
    ? resolveInstitutionGeminiCascade(env, preferredGeminiModels, { enforceProductionWhitelist: true })
    : (Array.isArray(preferredGeminiModels) && preferredGeminiModels.length
        ? preferredGeminiModels
        : (() => {
            const parsed = parseQualifiedGeminiModels(env);
            return parsed.length ? parsed : null;
          })());
  return executeDualReasoning(db, env, {
    prompt,
    systemPrompt,
    channelId,
    employeeId,
    capability: cap,
    maxTokens,
    jsonMode,
    thinkingLevel: thinkingLevel ?? (policyEnforced ? 'adaptive' : 'low'),
    preferredGeminiModels: models,
    routingTier,
    correlationId,
    fetchImpl,
    endpointsFixture,
    reserveBudget,
    checkpointOnDualFailure,
  });
}

/**
 * Unified tool-capable OMEGA reasoning entry point for all 15 employees and all 11 layers.
 * Enables autonomous tool discovery & execution over Gemini cascade (3.8 -> 3.7 -> 3.6) -> SandBase DeepSeek floor.
 */
export async function runDualIntelligenceCapabilityWithTools(db, env = {}, {
  capability = 'collective_brain',
  channelId = '',
  employeeId = 'AGT-01',
  prompt,
  systemPrompt = '',
  thinkingLevel = null,
  maxTokens = 2048,
  correlationId = '',
  founderAuthorized = false,
  isChannelPaused = false,
  fetchImpl = null,
  endpointsFixture = null,
  reserveBudget = null,
  toolImplOverrides = null,
} = {}) {
  const { describeExecutiveToolCatalogForPrompt, runAutonomousExecutiveLoop } = await import("../../_omega-executive-tools.js");
  const cap = String(capability || '').trim();
  if (!DUAL_CAPABILITY_SET.has(cap)) {
    throw new Error(`DUAL_UNSUPPORTED_CAPABILITY: ${cap}`);
  }
  const corr = correlationId || createCorrelationId('dual-tool');
  const toolsBlock = founderAuthorized
    ? `\nAuthorized Executive Tools:\n${describeExecutiveToolCatalogForPrompt({ isChannelPaused })}\nTo invoke tools return JSON: {"intent":"USE_TOOL","tool_calls":[{"tool":"<name>","args":{}}]}. Otherwise return final JSON: {"intent":"DIRECT_ANSWER|EXECUTED|TASK_CREATED|DISCUSS","answer":"..."}.`
    : '';
  const loop = await runAutonomousExecutiveLoop(db, env, {
    basePrompt: `${String(prompt || '')}${toolsBlock}`,
    channelId,
    employeeId,
    correlationId: corr,
    founderAuthorized,
    isChannelPaused,
    toolImplOverrides,
    invokeModel: async (turnPrompt, { round }) => {
      const res = await runDualIntelligenceCapability(db, env, {
        capability: cap,
        channelId,
        employeeId,
        prompt: turnPrompt,
        systemPrompt,
        jsonMode: true,
        thinkingLevel,
        maxTokens,
        correlationId: round === 0 ? corr : `${corr}:r${round}`,
        fetchImpl,
        endpointsFixture,
        reserveBudget,
        checkpointOnDualFailure: false,
      });
      if (!res?.ok) return { calls: res?.llm_calls ?? 0, reason: res?.status || 'DUAL_UNAVAILABLE' };
      return {
        calls: res.llm_calls ?? 1,
        text: res.text,
        executionKind: res.failover_triggered ? 'QUALIFIED_FALLBACK' : 'LLM_EXECUTION',
        metadata: res.provider_response,
      };
    },
  });
  return {
    ok: Boolean(loop.inference && !loop.inference.reason && loop.parsed),
    capability: cap,
    employee_id: employeeId,
    channel_id: channelId,
    correlation_id: corr,
    llm_calls: loop.inference?.calls ?? 0,
    provider_response: loop.inference?.metadata || null,
    answer: loop.parsed?.answer || null,
    intent: loop.parsed?.intent || null,
    executed_tools: loop.executed_tools || [],
    created_task_ids: loop.created_task_ids || [],
    created_experiment_ids: loop.created_experiment_ids || [],
    error: loop.inference?.reason || null,
  };
}

/**
 * Isolated Arena Pinned Gemini Executor (Phase 03 & Phase 09 V5 Multi-Provider Cohorts):
 * - Enforces confirmed free-tier Gemini (`P2MEDIA_GEMINI_CONFIRMED_FREE_TIER === 'true'`).
 * - Protects Production's Gemini reserve (`GEMINI_PRODUCTION_RESERVE_PROTECTED` when Arena daily cap reached).
 * - Preserves fixed model identity per frozen cohort (ZERO silent fallback to DeepSeek!).
 * - Supports native Gemini functionDeclarations OR JSON mode, recording full token telemetry (`$0.00`).
 */

export async function executeBidirectionalDualRouter(db, env = {}, {
  primaryProvider = 'google_gemini', // 'google_gemini' | 'sandbase_deepseek_free'
  prompt = '',
  channelId = 'tamanina_space',
  employeeId = 'AGT-10',
  capability = 'continuous_assurance',
  maxTokens = 512,
  jsonMode = true,
  thinkingLevel = 'adaptive',
  allowWorkersAiFallback = false,
  checkpointOnAllUnavailable = true,
  correlationId = '',
  idempotencyKey = '',
  fetchImpl = null,
  arenaDb = null,
  skipUsageLedger = false,
  preferredGeminiModel = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-BI');
  const key = idempotencyKey || `${capability}:${corr}`;
  const t0 = Date.now();
  const cleanPrompt = sanitizeScopedReasoningContext(prompt, { channelId });
  const policyEnforced = isCognitivePolicyEnforced(env);
  const effectiveThinking = (thinkingLevel && thinkingLevel !== 'adaptive')
    ? thinkingLevel
    : selectAdaptiveReasoningDepth({ capability, prompt: cleanPrompt.text, explicitThinkingLevel: null });
  const geminiModels = policyEnforced
    ? resolveInstitutionGeminiCascade(env, preferredGeminiModel ? [preferredGeminiModel] : null, { enforceProductionWhitelist: true })
    : parseQualifiedGeminiModels(env, preferredGeminiModel || env?.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL || APPROVED_GEMINI_CASCADE[0]);
  const order = primaryProvider === 'sandbase_deepseek_free'
    ? ['sandbase_deepseek_free', 'google_gemini']
    : ['google_gemini', 'sandbase_deepseek_free'];
  if (!policyEnforced && allowWorkersAiFallback && typeof env?.AI?.run === 'function') {
    order.push('cloudflare_workers_ai');
  }

  const attemptsLog = [];
  for (let idx = 0; idx < order.length; idx++) {
    const prov = order[idx];
    const isFallback = idx > 0;
    if (prov === 'google_gemini') {
      const gHealth = await getProviderHealth(db, 'gemini_public_audience');
      if (gHealth.cooldown_active) {
        attemptsLog.push({ provider: 'google_gemini', skipped: true, reason: gHealth.last_error_code || 'GEMINI_COOLDOWN_ACTIVE', cooldown_until: gHealth.cooldown_until });
        continue;
      }
      const gKey = resolveTelegramFreeGeminiApiKey(env);
      if (!gKey) {
        attemptsLog.push({ provider: 'google_gemini', skipped: true, reason: 'GEMINI_API_KEY_MISSING' });
        continue;
      }
      let gFail = null;
      const gStart = Date.now();
      const rawGem = await callGeminiCreator({ GEMINI_API_KEY: gKey }, cleanPrompt.text, {
        maxTokens, jsonMode, geminiOnly: true, fastInteractive: false,
        preferredModels: geminiModels, thinkingLevel: effectiveThinking, channelId, employeeId, capability,
        fetchImpl, onFailure: (f) => { gFail = f; },
      });
      const gLat = Date.now() - gStart;
      const retModel = String(rawGem?.provider_response?.model || '').trim();
      const receipt = String(rawGem?.provider_response?.response_id || '').trim();
      if (rawGem?.text && receipt && matchesQualifiedGeminiModel(retModel, geminiModels)) {
        await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
        const u = rawGem.provider_response?.usage || {};
        const usage = {
          input_tokens: Number(u.promptTokenCount || 0),
          output_tokens: Number(u.candidatesTokenCount || 0),
          cached_tokens: Number(u.cachedContentTokenCount || 0),
          reasoning_tokens: Number(u.thoughtsTokenCount || 0),
          total_tokens: Number(u.totalTokenCount || 0),
          cost_usd: 0,
        };
        const traceId = uid('OMG-TRC');
        await writeDualTrace(db, {
          executionId: traceId, employeeId, channelId, capability,
          provider: 'google_gemini', model: rawGem.model, responseId: receipt,
          latencyMs: gLat, usage, failoverTriggered: isFallback,
          provenanceClass: isFallback ? 'QUALIFIED_FALLBACK' : 'LIVE_OMEGA',
          fallbackReason: isFallback ? (attemptsLog[0]?.reason || 'PRIMARY_UNAVAILABLE') : null,
          operatingMode: 'LIVE_ADAPTIVE', correlationId: corr, llmCalls: attemptsLog.length + 1, executed: true,
        }).catch(() => {});
        return {
          ok: true,
          requested_provider: primaryProvider,
          actual_provider: 'google_gemini',
          requested_model: geminiModels[0],
          actual_model: rawGem.model,
          returned_model_version: retModel,
          http_status: 200,
          response_id: receipt,
          trace_id: traceId,
          text: rawGem.text,
          tokens: usage,
          latency_ms: Date.now() - t0,
          routing_reason: isFallback ? `BIDIRECTIONAL_FALLBACK_FROM_${attemptsLog[0]?.provider}:${attemptsLog[0]?.reason}` : 'PRIMARY_GEMINI_DIRECT',
          failover_triggered: isFallback,
          cost_usd: 0,
          attempts: [...attemptsLog, { provider: 'google_gemini', model: rawGem.model, http_status: 200, latency_ms: gLat, ok: true }],
        };
      }
      const status = gFail?.status || null;
      const errCode = status ? `GEMINI_HTTP_${status}` : (gFail?.error_code || 'GEMINI_UNAVAILABLE');
      if ([429, 503, 504].includes(status)) {
        await markProviderCooldown(db, 'gemini_public_audience', {
          errorCode: errCode,
          reason: status === 429 ? 'Gemini rate/quota limited' : 'Gemini service unavailable',
          cooldownSeconds: status === 429 ? 60 : 45,
        }).catch(() => {});
      }
      attemptsLog.push({ provider: 'google_gemini', model: geminiModels[0], http_status: status, latency_ms: gLat, ok: false, reason: errCode });
      if (gFail?.error_code === 'GEMINI_NETWORK_OR_TIMEOUT') return { ok:false, status:'INFERENCE_OUTCOME_UNKNOWN', reconcile_before_retry:true, attempts:attemptsLog };
      continue;
    }

    if (prov === 'sandbase_deepseek_free') {
      const dsHealth = await getProviderHealth(db, 'deepseek_free');
      if (dsHealth.cooldown_active) {
        attemptsLog.push({ provider: 'sandbase_deepseek_free', skipped: true, reason: dsHealth.last_error_code || 'DEEPSEEK_COOLDOWN_ACTIVE', cooldown_until: dsHealth.cooldown_until });
        continue;
      }
      const dsStart = Date.now();
      const dsRes = await callDeepSeekProvider(env, cleanPrompt.text, {
        provider: 'sandbase', maxTokens, temperature: 0.2, jsonMode, thinkingLevel: effectiveThinking,
        channelId, employeeId, capability, correlationId: corr, fetchImpl, db,
        authorizedSharedRoute: true,
        skipUsageLedger,
      });
      const dsLat = Date.now() - dsStart;
      if (dsRes?.ok && dsRes.provider_response?.usage?.cost_usd === 0 && dsRes.provider_response?.response_id) {
        await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
        await clearProviderCooldown(db, 'sandbase').catch(() => {});
        const traceId = uid('OMG-TRC');
        await writeDualTrace(db, {
          executionId: traceId, employeeId, channelId, capability,
          provider: dsRes.provider, model: dsRes.model, responseId: dsRes.provider_response.response_id,
          latencyMs: dsLat, usage: dsRes.provider_response.usage, failoverTriggered: isFallback,
          provenanceClass: isFallback ? 'QUALIFIED_FALLBACK' : 'LIVE_OMEGA',
          fallbackReason: isFallback ? (attemptsLog[0]?.reason || 'PRIMARY_UNAVAILABLE') : null,
          operatingMode: 'LIVE_ADAPTIVE', correlationId: corr, llmCalls: attemptsLog.length + 1, executed: true,
        }).catch(() => {});
        return {
          ok: true,
          requested_provider: primaryProvider,
          actual_provider: dsRes.provider,
          requested_model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          actual_model: dsRes.model,
          http_status: 200,
          response_id: dsRes.provider_response.response_id,
          trace_id: traceId,
          text: dsRes.text,
          tokens: dsRes.provider_response.usage,
          latency_ms: Date.now() - t0,
          routing_reason: isFallback ? `BIDIRECTIONAL_FALLBACK_FROM_${attemptsLog[0]?.provider}:${attemptsLog[0]?.reason}` : 'PRIMARY_DEEPSEEK_DIRECT',
          failover_triggered: isFallback,
          cost_usd: 0,
          attempts: [...attemptsLog, { provider: dsRes.provider, model: dsRes.model, http_status: 200, latency_ms: dsLat, ok: true }],
        };
      }
      const errCode = dsRes?.error_code || 'SANDBASE_UNAVAILABLE';
      if (dsRes?.quota_exhausted || dsRes?.status === 429 || [503, 504].includes(dsRes?.status)) {
        await markProviderCooldown(db, 'deepseek_free', {
          errorCode: errCode,
          reason: dsRes?.error_detail || 'SandBase unavailable',
          cooldownSeconds: dsRes?.status === 429 ? 60 : 45,
        }).catch(() => {});
      }
      attemptsLog.push({ provider: 'sandbase_deepseek_free', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, http_status: dsRes?.status || null, latency_ms: dsLat, ok: false, reason: errCode });
      if (dsRes?.reconcile_before_retry) return { ok:false, status:'INFERENCE_OUTCOME_UNKNOWN', reconcile_before_retry:true, attempts:attemptsLog };
      continue;
    }

    if (prov === 'cloudflare_workers_ai') {
      const wStart = Date.now();
      const wRes = await executePinnedWorkersAiModel(arenaDb || db, { ...env, PRODUCTION_BUDGET_DB: db }, {
        modelId: '@cf/google/gemma-4-26b-a4b-it',
        employeeId, capability, prompt: cleanPrompt.text, maxTokens: Math.min(2048, maxTokens),
        jsonMode, correlationId: corr, idempotencyKey: `bi-wai:${key}`,
      }, writeDualTrace).catch(() => null);
      const wLat = Date.now() - wStart;
      if (wRes?.ok) {
        return {
          ok: true,
          requested_provider: primaryProvider,
          actual_provider: 'cloudflare_workers_ai',
          requested_model: '@cf/google/gemma-4-26b-a4b-it',
          actual_model: wRes.model,
          http_status: 200,
          response_id: wRes.provider_response?.response_id || wRes.trace_id,
          trace_id: wRes.trace_id,
          text: wRes.text,
          tokens: wRes.provider_response?.usage || null,
          latency_ms: Date.now() - t0,
          routing_reason: `ELIGIBLE_CLOUDFLARE_FALLBACK_AFTER_${attemptsLog.map((a) => `${a.provider}:${a.reason}`).join('|')}`,
          failover_triggered: true,
          cost_usd: 0,
          attempts: [...attemptsLog, { provider: 'cloudflare_workers_ai', model: wRes.model, http_status: 200, latency_ms: wLat, ok: true }],
        };
      }
      attemptsLog.push({ provider: 'cloudflare_workers_ai', ok: false, latency_ms: wLat, reason: wRes?.status || 'WORKERS_AI_UNAVAILABLE' });
    }
  }

  let checkpoint = null;
  if (checkpointOnAllUnavailable) {
    checkpoint = await checkpointReasoningTask(db, {
      idempotencyKey: `bi-chk:${key}`,
      channelId, employeeId, capability, prompt: cleanPrompt.text,
      jsonMode, thinkingLevel, maxTokens, correlationId: corr,
      lastError: attemptsLog.map((a) => `${a.provider}:${a.reason}`).join('|'),
    });
  }
  return {
    ok: false,
    status: 'ALL_PROVIDERS_UNAVAILABLE',
    requested_provider: primaryProvider,
    actual_provider: 'none',
    failover_triggered: true,
    checkpointed: Boolean(checkpoint?.checkpoint_id),
    checkpoint_id: checkpoint?.checkpoint_id || null,
    context_preserved_prompt_hash: checkpoint?.prompt_hash || null,
    cost_usd: 0,
    latency_ms: Date.now() - t0,
    attempts: attemptsLog,
  };
}

/**
 * Runs a complete live + controlled fault-injection Phase 03/04 verification matrix
 * through the deployed OMEGA Router and persists sanitized evidence to `omega_audit_log`.
 */
export async function runBidirectionalRouterVerification(db, env = {}, {
  arenaDb = null,
  fetchImpl = null,
  scenario = 'all',
  preferredGeminiModel = '',
} = {}) {
  const baseFetch = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  const corr = createCorrelationId('OMG-RTR-VER');
  const reqScenario = String(scenario || 'all').trim();
  const makePrompt = (tag) => `Return strict JSON ONLY: {"ok":true,"probe":"${tag}","sum":19}. (No markdown.)`;
  const injectFault = ({ failGemini = 0, failSandbase = 0 } = {}) => async (url, opts) => {
    const u = String(url);
    if (failGemini && u.includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { code: failGemini, message: `Controlled fault injection ${failGemini}` } }), {
        status: failGemini, headers: { 'content-type': 'application/json', 'retry-after': '45' },
      });
    }
    if (failSandbase && u.includes('api.sandbase.ai/v1/chat/completions')) {
      return new Response(JSON.stringify({ error: { message: `Controlled fault injection ${failSandbase}` } }), {
        status: failSandbase, headers: { 'content-type': 'application/json', 'retry-after': '45' },
      });
    }
    return baseFetch(url, opts);
  };
  const summarize = (name, r) => ({
    scenario: name,
    ok: Boolean(r?.ok),
    status: r?.status || (r?.ok ? 'OK' : 'FAILED'),
    requested_provider: r?.requested_provider || null,
    actual_provider: r?.actual_provider || r?.provider || null,
    requested_model: r?.requested_model || null,
    actual_model: r?.actual_model || r?.model || null,
    http_status: r?.http_status ?? null,
    response_id: r?.response_id || r?.provider_response?.response_id || null,
    sanitized_response: r?.text ? sanitizeScopedReasoningContext(r.text, { channelId: 'tamanina_space', maxChars: 180 }).text : null,
    tokens: r?.tokens || r?.provider_response?.usage || null,
    latency_ms: r?.latency_ms ?? null,
    routing_reason: r?.routing_reason || null,
    failover_triggered: Boolean(r?.failover_triggered),
    checkpoint_id: r?.checkpoint_id || null,
    cost_usd: r?.cost_usd ?? 0,
  });

  // Fast read + live parallel probe of qualified Flash models on our free Gemini Studio key
  if (reqScenario === 'probe_gemini_models') {
    const gKey = resolveTelegramFreeGeminiApiKey(env);
    if (!gKey) return { ok: false, scenario: 'probe_gemini_models', error: 'GEMINI_KEY_MISSING' };
    const candidates = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash'];
    const [listResp, ...probes] = await Promise.all([
      baseFetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=50', {
        method: 'GET',
        headers: { 'x-goog-api-key': gKey },
        signal: AbortSignal.timeout(10000),
      }).then(async (r) => {
        const j = await r.json().catch(() => null);
        return {
          ok: r.ok,
          status: r.status,
          flash_models: (j?.models || []).map((m) => String(m?.name || '').replace(/^models\//, '')).filter((n) => /flash/i.test(n)).slice(0, 20),
        };
      }).catch((e) => ({ ok: false, status: null, error: String(e?.message || e).slice(0, 100) })),
      ...candidates.map(async (model) => {
        const s0 = Date.now();
        const probeDeadline = inferenceDeadline();
        try {
          const r = await baseFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey },
            signal: inferenceSignal(probeDeadline),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: makePrompt(`probe_${model}`) }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
                ...(!model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
              },
            }),
          });
          const lat = Date.now() - s0;
          if (!r.ok) {
            const err = await r.text().catch(() => '');
            return { model, ok: false, http_status: r.status, latency_ms: lat, error: err.slice(0, 180) };
          }
          const d = await r.json().catch(() => null);
          const txt = (d?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join('').trim();
          return {
            model,
            ok: Boolean(txt && d?.responseId),
            http_status: r.status,
            latency_ms: lat,
            model_version: d?.modelVersion || null,
            response_id: d?.responseId || null,
            tokens: d?.usageMetadata || null,
            sanitized_response: txt.slice(0, 120),
            cost_usd: 0,
          };
        } catch (err) {
          return { model, ok: false, http_status: null, latency_ms: Date.now() - s0, error: String(err?.message || err).slice(0, 120) };
        }
      }),
    ]);
    const report = {
      ok: probes.some((p) => p.ok),
      scenario: 'probe_gemini_models',
      correlation_id: corr,
      verified_at: new Date().toISOString(),
      catalog_probe: listResp,
      model_probes: probes,
      healthy_models: probes.filter((p) => p.ok).map((p) => p.model),
      total_cost_usd: 0,
    };
    await writeOmegaAuditLog(db, {
      actor: 'omega_router_verifier',
      action: 'GEMINI_MODELS_LIVE_PROBE',
      channelId: 'tamanina_space',
      correlationId: corr,
      outcome: report.ok ? 'PASS' : 'FAILED',
      detail: report,
    }).catch(() => {});
    return report;
  }

  // 0) Clear expired/stale cooldowns before genuine live checks
  await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
  await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
  await clearProviderCooldown(db, 'sandbase').catch(() => {});

  // Single-scenario fast execution mode (each < 30s — zero Cloudflare 524 risk!)
  if (reqScenario !== 'all') {
    const scenarios = [];
    let cooldownVerified = null;
    let concurrentDistinct = null;
    let checkpointId = null;
    let cfFallbackVerified = null;
    let ok = false;
    if (reqScenario === 'prod_gemini_direct') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('gem_direct'),
        correlationId: `${corr}-1`, idempotencyKey: `${corr}-1`, fetchImpl: baseFetch,
      });
      scenarios.push(summarize('prod_gemini_direct', r));
      ok = Boolean(r.ok && r.actual_provider === 'google_gemini' && !r.failover_triggered);
    } else if (reqScenario === 'prod_deepseek_direct') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('ds_direct'),
        correlationId: `${corr}-2`, idempotencyKey: `${corr}-2`, fetchImpl: baseFetch,
      });
      scenarios.push(summarize('prod_deepseek_direct', r));
      ok = Boolean(r.ok && r.actual_provider === 'sandbase_deepseek_free' && !r.failover_triggered);
    } else if (reqScenario === 'fault_gemini_to_deepseek') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('gem_to_ds'),
        correlationId: `${corr}-3`, idempotencyKey: `${corr}-3`, fetchImpl: injectFault({ failGemini: 503 }),
        skipUsageLedger: true,
      });
      const gh = await getProviderHealth(db, 'gemini_public_audience');
      cooldownVerified = Boolean(gh?.cooldown_active);
      await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
      scenarios.push(summarize('fault_gemini_to_deepseek', r));
      ok = Boolean(r.ok && r.actual_provider === 'sandbase_deepseek_free' && r.failover_triggered && cooldownVerified);
    } else if (reqScenario === 'fault_deepseek_to_gemini') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('ds_to_gem'),
        correlationId: `${corr}-4`, idempotencyKey: `${corr}-4`, fetchImpl: injectFault({ failSandbase: 429 }),
        skipUsageLedger: true,
      });
      const dh = await getProviderHealth(db, 'deepseek_free');
      cooldownVerified = Boolean(dh?.cooldown_active);
      await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
      await clearProviderCooldown(db, 'sandbase').catch(() => {});
      scenarios.push(summarize('fault_deepseek_to_gemini', r));
      ok = Boolean(r.ok && r.actual_provider === 'google_gemini' && r.failover_triggered);
    } else if (reqScenario === 'concurrent_dual') {
      const [cg, cd] = await Promise.all([
        executeBidirectionalDualRouter(db, env, {
          primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('conc_gem'),
          correlationId: `${corr}-5a`, idempotencyKey: `${corr}-5a`, fetchImpl: baseFetch,
        }),
        executeBidirectionalDualRouter(db, env, {
          primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('conc_ds'),
          correlationId: `${corr}-5b`, idempotencyKey: `${corr}-5b`, fetchImpl: baseFetch,
        }),
      ]);
      scenarios.push(summarize('concurrent_gemini', cg), summarize('concurrent_deepseek', cd));
      concurrentDistinct = Boolean(cg.response_id && cd.response_id && cg.response_id !== cd.response_id);
      ok = Boolean(cg.ok && cg.actual_provider === 'google_gemini' && cd.ok && cd.actual_provider === 'sandbase_deepseek_free' && concurrentDistinct);
    } else if (reqScenario === 'fault_all_unavailable_checkpoint') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('all_down'),
        allowWorkersAiFallback: false, checkpointOnAllUnavailable: true, skipUsageLedger: true,
        correlationId: `${corr}-6`, idempotencyKey: `${corr}-6`,
        fetchImpl: injectFault({ failGemini: 503, failSandbase: 429 }),
      });
      await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
      await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
      await clearProviderCooldown(db, 'sandbase').catch(() => {});
      checkpointId = r.checkpoint_id || null;
      scenarios.push(summarize('fault_all_unavailable_checkpoint', r));
      ok = Boolean(!r.ok && r.checkpointed && r.checkpoint_id);
    } else if (reqScenario === 'fault_cloudflare_fallback') {
      const r = await executeBidirectionalDualRouter(db, env, {
        primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('cf_fallback'),
        allowWorkersAiFallback: true, checkpointOnAllUnavailable: false, skipUsageLedger: true,
        correlationId: `${corr}-6b`, idempotencyKey: `${corr}-6b`,
        fetchImpl: injectFault({ failGemini: 503, failSandbase: 429 }),
        arenaDb,
      });
      await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
      await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
      await clearProviderCooldown(db, 'sandbase').catch(() => {});
      cfFallbackVerified = Boolean(r.ok && r.actual_provider === 'cloudflare_workers_ai' && r.failover_triggered);
      scenarios.push(summarize('fault_eligible_cloudflare_fallback', r));
      ok = cfFallbackVerified;
    } else if (reqScenario === 'arena_gemini_dev' && isDbAvailable(arenaDb)) {
      await clearProviderCooldown(arenaDb, 'gemini_arena_cohort').catch(() => {});
      const ag = await executePinnedArenaGeminiModel(arenaDb, {
        ...env, DB: arenaDb, PRODUCTION_BUDGET_DB: db,
        P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true',
        ARENA_CONFIRMED_FREE_GEMINI_KEY: String(env?.GEMINI_ARENA_API_KEY || env?.ARENA_CONFIRMED_FREE_GEMINI_KEY || '').trim(),
      }, {
        modelId: preferredGeminiModel || String(env?.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL || 'gemini-3.6-flash'),
        employeeId: 'AGT-11',
        capability: 'arena_unseen_trial_before',
        prompt: makePrompt('arena_gem_dev'),
        maxTokens: 512,
        jsonMode: true,
        correlationId: `${corr}-7`,
        idempotencyKey: `${corr}-7`,
        fetchImpl: baseFetch,
      });
      scenarios.push(summarize('arena_isolated_gemini_dev', ag));
      ok = Boolean(ag.ok && ag.provider === 'google_gemini');
    }
    const report = {
      ok,
      scenario: reqScenario,
      correlation_id: corr,
      verified_at: new Date().toISOString(),
      cooldown_verified: cooldownVerified,
      concurrent_distinct_receipts: concurrentDistinct,
      checkpoint_preserved_id: checkpointId,
      cloudflare_fallback_verified: cfFallbackVerified,
      total_cost_usd: 0,
      scenarios,
    };
    await writeOmegaAuditLog(db, {
      actor: 'omega_router_verifier',
      action: 'BIDIRECTIONAL_ROUTER_VERIFICATION',
      channelId: 'tamanina_space',
      correlationId: corr,
      outcome: report.ok ? 'PASS' : 'PARTIAL',
      detail: report,
    }).catch(() => {});
    return report;
  }

  // 1) Genuine Gemini direct through OMEGA Router
  const gemDirect = await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('gem_direct'),
    correlationId: `${corr}-1`, idempotencyKey: `${corr}-1`, fetchImpl: baseFetch,
  });
  // 2) Genuine DeepSeek direct through OMEGA Router
  const dsDirect = await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('ds_direct'),
    correlationId: `${corr}-2`, idempotencyKey: `${corr}-2`, fetchImpl: baseFetch,
  });
  // 3) Controlled Gemini 503 fault -> genuine live DeepSeek fallback
  const gemToDs = await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('gem_to_ds'),
    correlationId: `${corr}-3`, idempotencyKey: `${corr}-3`, fetchImpl: injectFault({ failGemini: 503 }),
    skipUsageLedger: true,
  });
  // 4) Verify Gemini cooldown active, then restore and verify DeepSeek 429 fault -> genuine live Gemini fallback
  const gemHealthDuringCd = await getProviderHealth(db, 'gemini_public_audience');
  await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
  const dsToGem = await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('ds_to_gem'),
    correlationId: `${corr}-4`, idempotencyKey: `${corr}-4`, fetchImpl: injectFault({ failSandbase: 429 }),
    skipUsageLedger: true,
  });
  // 5) Restore DeepSeek cooldown and verify concurrent execution (Gemini + DeepSeek simultaneously!)
  await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
  await clearProviderCooldown(db, 'sandbase').catch(() => {});
  const [concGem, concDs] = await Promise.all([
    executeBidirectionalDualRouter(db, env, {
      primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('conc_gem'),
      correlationId: `${corr}-5a`, idempotencyKey: `${corr}-5a`, fetchImpl: baseFetch,
    }),
    executeBidirectionalDualRouter(db, env, {
      primaryProvider: 'sandbase_deepseek_free', preferredGeminiModel, prompt: makePrompt('conc_ds'),
      correlationId: `${corr}-5b`, idempotencyKey: `${corr}-5b`, fetchImpl: baseFetch,
    }),
  ]);
  // 6) Controlled all-providers unavailable -> durable checkpoint preservation (zero loops/dupes)
  const allDown = await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('all_down'),
    allowWorkersAiFallback: false, checkpointOnAllUnavailable: true, skipUsageLedger: true,
    correlationId: `${corr}-6`, idempotencyKey: `${corr}-6`,
    fetchImpl: injectFault({ failGemini: 503, failSandbase: 429 }),
  });
  // 6b) Controlled Gemini+DeepSeek fault with eligible Cloudflare Workers AI fallback (if env.AI bound)
  await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
  await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
  await clearProviderCooldown(db, 'sandbase').catch(() => {});
  const cfFallback = env?.AI ? await executeBidirectionalDualRouter(db, env, {
    primaryProvider: 'google_gemini', preferredGeminiModel, prompt: makePrompt('cf_fallback'),
    allowWorkersAiFallback: true, checkpointOnAllUnavailable: false, skipUsageLedger: true,
    correlationId: `${corr}-6b`, idempotencyKey: `${corr}-6b`,
    fetchImpl: injectFault({ failGemini: 503, failSandbase: 429 }),
    arenaDb,
  }) : null;
  // Clean up simulated fault cooldowns so live Production remains healthy!
  await clearProviderCooldown(db, 'gemini_public_audience').catch(() => {});
  await clearProviderCooldown(db, 'deepseek_free').catch(() => {});
  await clearProviderCooldown(db, 'sandbase').catch(() => {});

  // 7) Isolated Arena Gemini development case (if Arena DB is bound)
  let arenaGeminiDev = null;
  if (isDbAvailable(arenaDb)) {
    await clearProviderCooldown(arenaDb, 'gemini_arena_cohort').catch(() => {});
    const ag = await executePinnedArenaGeminiModel(arenaDb, {
      ...env, DB: arenaDb, PRODUCTION_BUDGET_DB: db,
      P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true',
      ARENA_CONFIRMED_FREE_GEMINI_KEY: resolveTelegramFreeGeminiApiKey(env),
    }, {
      modelId: String(env?.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL || 'gemini-3.8-flash'),
      employeeId: 'AGT-11',
      capability: 'arena_unseen_trial_before',
      prompt: makePrompt('arena_gem_dev'),
      maxTokens: 512,
      jsonMode: true,
      correlationId: `${corr}-7`,
      idempotencyKey: `${corr}-7`,
      fetchImpl: baseFetch,
    });
    arenaGeminiDev = summarize('arena_isolated_gemini_dev', ag);
  }

  const results = [
    summarize('prod_gemini_direct', gemDirect),
    summarize('prod_deepseek_direct', dsDirect),
    summarize('fault_gemini_to_deepseek', gemToDs),
    summarize('fault_deepseek_to_gemini', dsToGem),
    summarize('concurrent_gemini', concGem),
    summarize('concurrent_deepseek', concDs),
    summarize('fault_all_unavailable_checkpoint', allDown),
    ...(cfFallback ? [summarize('fault_eligible_cloudflare_fallback', cfFallback)] : []),
    ...(arenaGeminiDev ? [arenaGeminiDev] : []),
  ];

  const strictProviderRoutingOk =
    gemDirect.ok && gemDirect.actual_provider === 'google_gemini' && !gemDirect.failover_triggered
    && dsDirect.ok && dsDirect.actual_provider === 'sandbase_deepseek_free' && !dsDirect.failover_triggered
    && gemToDs.ok && gemToDs.actual_provider === 'sandbase_deepseek_free' && gemToDs.failover_triggered
    && dsToGem.ok && dsToGem.actual_provider === 'google_gemini' && dsToGem.failover_triggered
    && concGem.ok && concGem.actual_provider === 'google_gemini'
    && concDs.ok && concDs.actual_provider === 'sandbase_deepseek_free'
    && Boolean(allDown.checkpointed)
    && (!cfFallback || (cfFallback.ok && cfFallback.actual_provider === 'cloudflare_workers_ai' && cfFallback.failover_triggered));

  const report = {
    ok: strictProviderRoutingOk,
    correlation_id: corr,
    verified_at: new Date().toISOString(),
    cooldown_verified_during_gemini_503: Boolean(gemHealthDuringCd?.cooldown_active),
    concurrent_distinct_receipts: Boolean(concGem.response_id && concDs.response_id && concGem.response_id !== concDs.response_id),
    checkpoint_preserved_id: allDown.checkpoint_id || null,
    cloudflare_fallback_verified: cfFallback ? Boolean(cfFallback.ok && cfFallback.actual_provider === 'cloudflare_workers_ai') : null,
    total_cost_usd: 0,
    scenarios: results,
  };
  await writeOmegaAuditLog(db, {
    actor: 'omega_router_verifier',
    action: 'BIDIRECTIONAL_ROUTER_VERIFICATION',
    channelId: 'tamanina_space',
    correlationId: corr,
    outcome: report.ok ? 'PASS' : 'PARTIAL',
    detail: report,
  }).catch(() => {});
  return report;
}

/**
 * Target 1 — Global Durable Asynchronous Execution for ALL 16 Employees (`AGT-01..AGT-16`).
 * Reuses existing `omega_reasoning_checkpoints` (NO new layer or table!) so any complex multi-stage
 * workflow across any employee persists verified intermediate stage results (`STAGE_SAVED:<stage>`),
 * skips already-completed stages on resume (never duplicating LLM calls or tool side effects),
 * and reconciles uncertain outcomes cleanly at $0.00 spend.
 */
export async function runDurableEmployeeReasoning(db, env, {
  employeeId = 'AGT-01',
  channelId = 'tamanina_space',
  capability = 'employee_durable_workflow',
  taskKey = '',
  stages = [],
  invokeStageFn,
  correlationId = '',
  maxStageRetries = 1,
} = {}) {
  if (!db || typeof invokeStageFn !== 'function' || !Array.isArray(stages) || stages.length === 0) {
    return { ok: false, code: 'DURABLE_REASONING_INVALID_INPUT', completed_stages: [] };
  }
  await ensureDualIntelligenceTables(db);
  const empId = String(employeeId || 'AGT-01').trim().toUpperCase();
  const corr = correlationId || createCorrelationId('OMG-DUR');
  const stableIdemKey = `durable:${channelId}:${empId}:${capability}:${String(taskKey || corr).slice(0, 96)}`;
  const nowIso = new Date().toISOString();

  // Check if an existing durable checkpoint already holds verified completed stages!
  const existing = await db.prepare(
    `SELECT id, status, payload_json FROM omega_reasoning_checkpoints WHERE idempotency_key = ? LIMIT 1`
  ).bind(stableIdemKey).first().catch(() => null);

  let checkpointId = existing?.id || uid('OMG-CHK');
  let state = {
    employee_id: empId,
    channel_id: channelId,
    capability,
    completed_stages: {},
    last_stage: null,
    final_output: null,
    reconciled_from_checkpoint: Boolean(existing?.id),
  };
  if (existing?.payload_json) {
    try {
      const prev = JSON.parse(existing.payload_json);
      if (prev && typeof prev.completed_stages === 'object' && prev.completed_stages) {
        state.completed_stages = { ...prev.completed_stages };
        state.last_stage = prev.last_stage || null;
        state.final_output = prev.final_output ?? null;
      }
    } catch (_) {}
  }

  if (!existing?.id) {
    await db.prepare(
      `INSERT OR IGNORE INTO omega_reasoning_checkpoints
        (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, attempts, correlation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'STAGE_SAVED:init', ?, ?, 1, ?, ?, ?)`
    ).bind(
      checkpointId,
      stableIdemKey,
      channelId,
      empId,
      capability,
      stableIdemKey.slice(0, 64),
      JSON.stringify(state),
      corr,
      nowIso,
      nowIso,
    ).run().catch(() => {});
  } else if (existing.status === 'COMPLETED') {
    return {
      ok: true,
      checkpoint_id: checkpointId,
      resumed_from_checkpoint: true,
      already_completed: true,
      employee_id: empId,
      completed_stages: Object.keys(state.completed_stages),
      stage_outputs: state.completed_stages,
      final_output: state.final_output,
      spend_usd: 0,
    };
  }

  const skippedStages = [];
  const executedStages = [];
  for (const stage of stages) {
    const stageName = typeof stage === 'string' ? stage : String(stage?.name || '').trim();
    if (!stageName) continue;
    if (Object.hasOwn(state.completed_stages, stageName) && state.completed_stages[stageName]?.verified === true) {
      skippedStages.push(stageName);
      continue;
    }

    let stageRes = null;
    let lastErr = '';
    const retries = Math.max(0, Math.min(2, Number(maxStageRetries ?? 1)));
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        stageRes = await invokeStageFn({
          stageName,
          stage,
          attempt,
          employeeId: empId,
          channelId,
          checkpointId,
          priorOutputs: { ...state.completed_stages },
        });
        if (stageRes && stageRes.ok !== false) break;
        lastErr = String(stageRes?.error || 'STAGE_FAILED');
        if (stageRes?.retryable === false) break;
      } catch (err) {
        lastErr = String(err?.message || err);
      }
    }

    if (!stageRes || stageRes.ok === false) {
      await db.prepare(
        `UPDATE omega_reasoning_checkpoints
            SET status = ?, payload_json = ?, attempts = attempts + 1, updated_at = ?
          WHERE id = ?`
      ).bind(
        `CHECKPOINTED_AWAITING_RESOURCES`,
        JSON.stringify({ ...state, failed_stage: stageName, last_error: lastErr.slice(0, 240) }),
        new Date().toISOString(),
        checkpointId,
      ).run().catch(() => {});
      return {
        ok: false,
        checkpoint_id: checkpointId,
        resumable: true,
        failed_stage: stageName,
        error: lastErr || 'STAGE_EXECUTION_FAILED',
        employee_id: empId,
        completed_stages: Object.keys(state.completed_stages),
        skipped_stages: skippedStages,
        executed_stages: executedStages,
        stage_outputs: state.completed_stages,
        spend_usd: 0,
      };
    }

    state.completed_stages[stageName] = {
      verified: true,
      output: stageRes.output ?? stageRes.data ?? stageRes,
      trace_id: stageRes.trace_id || null,
      provider: stageRes.provider || null,
      model: stageRes.model || null,
      response_id: stageRes.response_id || null,
      completed_at: new Date().toISOString(),
    };
    state.last_stage = stageName;
    executedStages.push(stageName);

    // Durable stage checkpoint saved BEFORE next stage!
    await db.prepare(
      `UPDATE omega_reasoning_checkpoints
          SET status = ?, payload_json = ?, updated_at = ?
        WHERE id = ?`
    ).bind(`STAGE_SAVED:${stageName}`, JSON.stringify(state), new Date().toISOString(), checkpointId).run().catch(() => {});
  }

  const finalStageName = state.last_stage;
  const finalOutput = finalStageName ? state.completed_stages[finalStageName]?.output : null;
  state.final_output = finalOutput ?? null;
  await db.prepare(
    `UPDATE omega_reasoning_checkpoints
        SET status = 'COMPLETED', payload_json = ?, updated_at = ?
      WHERE id = ?`
  ).bind(JSON.stringify(state), new Date().toISOString(), checkpointId).run().catch(() => {});

  return {
    ok: true,
    checkpoint_id: checkpointId,
    resumed_from_checkpoint: skippedStages.length > 0,
    employee_id: empId,
    completed_stages: Object.keys(state.completed_stages),
    skipped_stages: skippedStages,
    executed_stages: executedStages,
    stage_outputs: state.completed_stages,
    final_output: finalOutput,
    spend_usd: 0,
  };
}


