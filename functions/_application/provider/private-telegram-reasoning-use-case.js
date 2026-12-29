/**
 * P2Media Clean Architecture — Private Telegram 4-Tier Reasoning Use Case (Application)
 * =====================================================================================
 */

import { outbound as fetch, requestContext } from "../../_studio-transport.js";
import { inferenceDeadline, inferenceSignal } from "../../_omega-inference-window.js";
import {
  APPROVED_DEEPSEEK_FLOOR_MODEL,
  COGNITIVE_POLICY_ID,
  COMPLEXITY_ROUTING_TIERS,
  classifyGeminiRestriction,
  evaluateGeminiSoftReserve,
  isApprovedProductionCognitiveModel,
  isCognitivePolicyEnforced,
  isComplexityRouterEnabled,
  isGeminiVisionOnlyPolicy,
  modelCooldownKey,
  resolveInstitutionGeminiCascade,
  selectAdaptiveReasoningDepth,
  selectComplexityRoutingTier,
} from "../../_omega-cognitive-policy.js";
import { getQualifiedWorkersAiModels } from "../../_omega-workers-ai.js";
import { callGeminiCreator } from "../../_creator-core.js";
import {
  createCorrelationId,
  reconcileOmegaBudget,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import {
  PRIVATE_TELEGRAM_MAX_OUTPUT_TOKENS,
  matchesQualifiedGeminiModel,
  isDbAvailable,
  resolveTelegramFreeGeminiApiKey,
  privateTelegramHealthKey,
  isFounderAuthorizedSandBaseFallback,
  computePaidProbeTimeoutMs,
  shouldSkipDegradedSandBaseFreeForTelegram,
  resolveTelegramPaidEmergencyPlan,
  classifyPrivateTelegramExhaustionReason,
} from "../../_domain/provider/dual-routing-policies.js";
import { parseQualifiedGeminiModels } from "../../_infrastructure/providers/provider-runtime-helpers.js";
import {
  reserveStudioGemini,
  readPrivateTelegramProviderCooldown,
  sanitizeScopedReasoningContext,
  getProviderHealth,
  markProviderCooldown,
  clearProviderCooldown,
} from "../../_infrastructure/d1/dual-state-and-quota-repository.js";
import { callDeepSeekProvider } from "../../_infrastructure/providers/sandbase-gateway.js";
import { callBackupGeminiEmergency } from "../../_infrastructure/providers/gemini-emergency-and-arena-gateway.js";
import { callOpenRouterEmergency } from "../../_infrastructure/providers/openrouter-emergency-gateway.js";

export async function runPrivateTelegramGemini(env, prompt, {
  channelId, correlationId, employeeId, capability = 'telegram_executive_reasoning', userText = '', fetchImpl, model, models = null, thinking, qualification, hosted = false, deadline = inferenceDeadline(),
} = {}) {
  const deny = reason => ({ calls: 0, reason, executionKind: 'BLOCKED' });
  const parse = value => {
    try { return typeof value === 'string' && value.length < 10000 ? JSON.parse(value) : null; }
    catch { return null; }
  };
  let clean;
  try { clean = sanitizeScopedReasoningContext(prompt, { channelId, maxChars: 64000, exemptRequestField: true }); }
  catch { return deny('TELEGRAM_CONTEXT_SCOPE_UNVERIFIED'); }
  if (clean.truncated) return deny('TELEGRAM_CONTEXT_TOO_LONG');

  const policyEnforced = isCognitivePolicyEnforced(env);
  const resolvedThinking = !thinking
    ? null
    : (String(thinking).trim().toLowerCase() === 'adaptive'
        ? selectAdaptiveReasoningDepth({ capability, prompt: clean.text, userText, explicitThinkingLevel: null })
        : String(thinking).trim().toLowerCase());
  const canFallbackDeepSeek = isFounderAuthorizedSandBaseFallback(env);
  const cascadeAttempts = [];
  // Founder quality floor invariant: Production & Telegram reasoning uses
  // Gemini cascade (3.8 -> 3.7 -> 3.6) -> SandBase DeepSeek (`deepseek/deepseek-v4.1-flash:free`) ONLY.
  // NEVER downgrade below DeepSeek to GPT-OSS or weaker Workers AI models; wait patiently
  // within the 20-minute cloud safety window instead.
  const tryDeepSeekPrivateFallback = async (primaryReason, primaryMeta, priorCalls, startedMs, { allowTimeoutFailover = false } = {}) => {
    if (canFallbackDeepSeek) {
      const dsHealth = await getProviderHealth(env.DB, 'deepseek_free').catch(() => ({ cooldown_active: true }));
      if (!dsHealth.cooldown_active) {
        const liveCtx = requestContext();
        const remDsMs = liveCtx ? (104000 - (Date.now() - liveCtx.start)) : null;
        const dsSkipPlan = allowTimeoutFailover
          ? shouldSkipDegradedSandBaseFreeForTelegram({ remMs: remDsMs, dsHealth, hasBackup: true })
          : { skip: false, reason: null, timeoutCapMs: null };
        if (dsSkipPlan.skip) {
          return { skipped_for_fallback: true, calls: priorCalls, reason: dsSkipPlan.reason };
        }
        // Live Cloudflare HTTP Worker requests (`liveCtx` active + failover enabled) operate under an 8-24s
        // AbortSignal timeout, where `buildSandBaseTextPayload` maps `'medium'` -> `reasoning_effort: 'high'`.
        // Use `'low'` (matching Live Workday & Studio!) so DeepSeek V4.1 :free finishes long synthesis in 4-10s
        // instead of aborting at 24s as `SANDBASE_REQUEST_ERROR`, while preserving `'medium'`/`'high'` in offline tests.
        const dsEffort = (liveCtx && allowTimeoutFailover)
          ? 'low'
          : ((liveCtx && resolvedThinking === 'high') ? 'medium' : (resolvedThinking || 'medium'));
        const dsRes = await callDeepSeekProvider(env, clean.text, {
          provider: 'sandbase',
          maxTokens: null,
          temperature: 0.3,
          jsonMode: true,
          thinkingLevel: dsEffort,
          channelId,
          employeeId: employeeId || 'AGT-10',
          capability: 'private_telegram_conversation',
          correlationId,
          fetchImpl,
          deadline,
          db: env.DB,
          privateTimeoutCapMs: dsSkipPlan.timeoutCapMs,
        }).catch(() => null);
        if (allowTimeoutFailover && dsRes?.timed_out && liveCtx) {
          return { skipped_for_fallback: true, calls: priorCalls + 1, reason: dsRes.error_code || 'SANDBASE_TIMEOUT' };
        }
        if (!dsRes || dsRes.reconcile_before_retry) {
          return { calls: priorCalls + 1, reason: 'SANDBASE_OUTCOME_UNKNOWN', executionKind: 'BLOCKED' };
        }
        if (dsRes.ok) {
          const dsReceipt = dsRes.provider_response;
          if (dsRes.text && dsReceipt?.usage?.cost_usd === 0
              && /^[A-Za-z0-9_.:-]{1,128}$/.test(dsReceipt?.response_id || '')
              && dsReceipt.response_id !== env.SANDBASE_API_KEY
              && !containsCredentialPattern(dsReceipt.response_id)) {
            await clearProviderCooldown(env.DB, 'deepseek_free').catch(() => {});
            await clearProviderCooldown(env.DB, 'sandbase').catch(() => {});
            if (isDbAvailable(env.DB)) {
              await writeOmegaAuditLog(env.DB, {
                actor: employeeId || 'AGT-10',
                action: 'DUAL_FAILOVER_GEMINI_TO_DEEPSEEK',
                channelId: channelId || 'tamanina_space',
                correlationId: correlationId || createCorrelationId('OMG-TG-FB'),
                outcome: 'OK',
                detail: {
                  route: 'private_telegram_conversation',
                  cognitive_policy_id: COGNITIVE_POLICY_ID,
                  gemini_error_code: primaryReason,
                  cascade_attempts: cascadeAttempts,
                  deepseek_model: dsRes.model,
                  reasoning_effort: dsEffort,
                  response_id: dsReceipt.response_id,
                  tokens: dsReceipt.usage,
                  cost_usd: 0,
                },
              }).catch(() => {});
            }
            return {
              calls: priorCalls + 1,
              text: dsRes.text,
              executionKind: 'QUALIFIED_FALLBACK',
              metadata: {
                provider: dsRes.provider,
                model: dsRes.model,
                requested_model: dsRes.model,
                response_id: dsReceipt.response_id,
                provider_returned: true,
                usage: dsReceipt.usage || null,
                reasoning_config: dsEffort,
                cognitive_policy_id: COGNITIVE_POLICY_ID,
                cascade_attempts: cascadeAttempts,
                qualification_ref: 'founder_authorized_sandbase_free_fallback',
                failover_triggered: true,
                failover_reason: primaryReason,
                primary_attempt: primaryMeta || null,
                cost_usd: 0,
                latency_ms: Date.now() - startedMs,
              },
            };
          }
        } else if (dsRes?.quota_exhausted || dsRes?.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED') {
          await markProviderCooldown(env.DB, 'deepseek_free', {
            errorCode: dsRes.error_code,
            reason: dsRes.error_detail || 'DeepSeek free pool unavailable',
            cooldownSeconds: dsRes.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED' ? 86400 : 600,
          }).catch(() => {});
        }
        // Surface actual SandBase chat-inference failures (e.g., SANDBASE_EMPTY_RESPONSE, SANDBASE_HTTP_502)
        // instead of silently returning null and masking them as GEMINI_HTTP_429_PRIVATE_FALLBACK_NOT_QUALIFIED.
        if (dsRes && !dsRes.ok && !dsRes.availability && dsRes.error_code) {
          if (allowTimeoutFailover && /^(?:SANDBASE_HTTP_(?:429|502|503|504)|SANDBASE_EMPTY_RESPONSE)$/.test(dsRes.error_code)) {
            return { skipped_for_fallback: true, calls: priorCalls + 1, reason: dsRes.diagnostic_code || dsRes.error_code };
          }
          return {
            calls: priorCalls + 1,
            reason: dsRes.diagnostic_code || dsRes.error_code,
            executionKind: 'BLOCKED',
            metadata: {
              ...(primaryMeta || {}),
              attempted_fallback_provider: dsRes.provider || 'sandbase_deepseek_free',
              deepseek_error_code: dsRes.error_code,
              deepseek_status: dsRes.status ?? null,
              latency_ms: Date.now() - startedMs,
            },
          };
        }
      } else if (allowTimeoutFailover) {
        return { skipped_for_fallback: true, calls: priorCalls, reason: dsHealth.last_error_code || 'DEEPSEEK_COOLDOWN_ACTIVE' };
      }
    }
    return null;
  };

  const start = Date.now();
  // Complexity Router (Production policy): SandBase DeepSeek FIRST ($0.00, 2,000/day Silver) ->
  // Gemini 3.8 -> 3.7 -> 3.6 SECOND only on transient SandBase failure/cooldown/timeout (unless GEMINI_VISION_ONLY=true),
  // strictly guarded by evaluateGeminiSoftReserve so Voice TTS & Vision QA always keep headroom!
  const deepseekFirst = isComplexityRouterEnabled(env) && canFallbackDeepSeek;
  const workersAiEmergencyOn = String(env?.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED || '').trim().toLowerCase() === 'true'
    && Boolean(env?.AI && env?.ARENA_DB && env.ARENA_DB !== env.DB);
  const emergencyPaidReady = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production'
    && String(env?.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() !== 'true'
    && String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true'
    && Boolean(String(env?.SANDBASE_API_KEY || '').trim())
    && channelId === 'tamanina_space';
  // Founder-approved ladder (Production Telegram):
  //   1. SandBase DeepSeek :free ($0.00, 2,000/day Silver)
  //   2. Gemini 3.8 -> 3.7 -> 3.6 ($0.00, soft reserve protecting Voice TTS & Vision QA)
  //   3. SandBase Paid Emergency ($0.10/day hard D1 fuse) — BEFORE Workers AI!
  //   4. Cloudflare Workers AI gpt-oss-120b ($0.00, protectedNeurons=500) — STRICTLY LAST RESORT!
  const strictStrongPrivate = String(env?.P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY || '').trim().toLowerCase() === 'true';
  const hasBackupGeminiPrivate = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
  const tryWorkersAiPrivateBackup = async (reasonCode, priorCalls) => {
    if (!workersAiEmergencyOn || strictStrongPrivate) return null;
    try {
      const { executeProductionInteractiveWorkersAi, getQualifiedWorkersAiModels } = await import("../../_omega-workers-ai.js");
      const qualified = await getQualifiedWorkersAiModels(env.ARENA_DB).catch(() => []);
      const wModels = ['@cf/openai/gpt-oss-120b', '@cf/google/gemma-4-26b-a4b-it']
        .filter((m) => qualified.some((q) => q?.model === m && q.cost_usd === 0 && q.qualified));
      const liveCtxW = requestContext();
      const remW = liveCtxW ? (104000 - (Date.now() - liveCtxW.start)) : 35000;
      const lastResortReserveW = 6000;
      if (wModels.length && remW > (lastResortReserveW + 8000)) {
        const wRes = await executeProductionInteractiveWorkersAi(env.DB, env, {
          prompt: clean.text,
          channelId,
          employeeId: employeeId || 'AGT-10',
          correlationId,
          preferredModels: [wModels[0]],
          jsonMode: true,
          maxTokens: 2048,
          protectedNeurons: 500,
          allowWorkdayOutCap: true,
          deadline: Date.now() + Math.min(20000, remW - lastResortReserveW),
        }).catch(() => null);
        if (wRes?.ok && wRes.text && wRes.provider_response?.usage?.cost_usd === 0) {
          return {
            calls: priorCalls + 1,
            text: wRes.text,
            executionKind: 'QUALIFIED_FALLBACK',
            metadata: {
              provider: wRes.provider || 'cloudflare_workers_ai',
              model: wRes.model,
              requested_model: wRes.model,
              response_id: wRes.provider_response?.response_id || null,
              provider_returned: true,
              usage: wRes.provider_response?.usage || null,
              failover_triggered: true,
              failover_reason: reasonCode,
              deepseek_primary_reason: deepseekFirstReason,
              cost_usd: 0,
              latency_ms: Date.now() - start,
            },
          };
        }
      }
    } catch {}
    return null;
  };
  let lastPaidErrorCode = null;
  let lastPaidAttempted = false;
  const lastBackupGeminiDiag = {};
  const tryEmergencyPaidPrivateBackup = async (reasonCode, priorCalls) => {
    try {
      const { callEmergencyPaidSandBase, isEmergencyPaidEnabled } = await import("../../_omega-paid-emergency.js");
      if (isEmergencyPaidEnabled(env, { capability: 'private_telegram_conversation', channelId })) {
        const paidPlan = resolveTelegramPaidEmergencyPlan({
          liveCtx: requestContext(),
          hasBackupGemini: hasBackupGeminiPrivate,
          strictStrongOnly: strictStrongPrivate,
          deepseekFirstReason: deepseekFirstReason || reasonCode,
        });
        if (paidPlan.paidCapMs === 0) {
          lastPaidErrorCode = 'PAID_SKIPPED_FOR_GEMINI_RESERVE';
          lastPaidAttempted = false;
          return null;
        }
        lastPaidAttempted = true;
        const paidRes = await callEmergencyPaidSandBase(env.DB, env, {
          prompt: clean.text,
          channelId,
          employeeId: employeeId || 'AGT-10',
          capability: 'private_telegram_conversation',
          correlationId,
          idempotencyKey: `emg-tg:${correlationId || 'tg'}:${crypto.randomUUID().slice(0, 8)}`,
          maxTokens: 3072,
          jsonMode: true,
          thinkingLevel: paidPlan.thinkingLevel,
          fetchImpl,
          maxTimeoutMs: paidPlan.paidCapMs,
          singleAttempt: paidPlan.singleAttempt,
        });
        if (paidRes?.ok && paidRes.text) {
          return {
            calls: priorCalls + 1,
            text: paidRes.text,
            executionKind: 'QUALIFIED_FALLBACK',
            metadata: {
              ...paidRes.provider_response,
              failover_triggered: true,
              failover_reason: reasonCode,
              ...(deepseekFirstReason ? { deepseek_primary_reason: deepseekFirstReason } : {}),
              latency_ms: Date.now() - start,
            },
          };
        }
        lastPaidErrorCode = paidRes?.error_code || 'EMERGENCY_PAID_FAILED';
      }
    } catch {}
    return null;
  };
  const hasOpenRouterPrivate = Boolean(String(env?.OPENROUTER_API_KEY || '').trim());
  const lastOpenRouterDiag = {};
  const tryOpenRouterPrivateBackup = async (reasonCode, priorCalls) => {
    if (!hasOpenRouterPrivate) return null;
    try {
      const orRes = await callOpenRouterEmergency(env.DB, env, {
        prompt: clean.text,
        channelId,
        employeeId: employeeId || 'AGT-10',
        capability: 'private_telegram_conversation',
        maxTokens: 3072,
        jsonMode: true,
        fetchImpl,
        diagnosticsOut: lastOpenRouterDiag,
      });
      if (orRes?.ok && orRes.text) {
        return {
          calls: priorCalls + 1,
          text: orRes.text,
          executionKind: 'QUALIFIED_FALLBACK',
          metadata: {
            ...orRes.provider_response,
            failover_triggered: true,
            failover_reason: `EMERGENCY_OPENROUTER_FREE_AFTER:${reasonCode}`,
            ...(deepseekFirstReason ? { deepseek_primary_reason: deepseekFirstReason } : {}),
            cost_usd: 0,
            latency_ms: Date.now() - start,
          },
        };
      }
    } catch {}
    return null;
  };
  const tryBackupGeminiPrivateBackup = async (reasonCode, priorCalls) => {
    if (!hasBackupGeminiPrivate) return null;
    try {
      const gemRes = await callBackupGeminiEmergency(env.DB, env, {
        prompt: clean.text,
        channelId,
        employeeId: employeeId || 'AGT-10',
        capability: 'private_telegram_conversation',
        maxTokens: 3072,
        jsonMode: true,
        fetchImpl,
        diagnosticsOut: lastBackupGeminiDiag,
      });
      if (gemRes?.ok && gemRes.text) {
        return {
          calls: priorCalls + 1,
          text: gemRes.text,
          executionKind: 'QUALIFIED_FALLBACK',
          metadata: {
            ...gemRes.provider_response,
            failover_triggered: true,
            failover_reason: `EMERGENCY_BACKUP_GEMINI_AFTER:${reasonCode}`,
            ...(deepseekFirstReason ? { deepseek_primary_reason: deepseekFirstReason } : {}),
            cost_usd: 0,
            latency_ms: Date.now() - start,
          },
        };
      }
    } catch {}
    return null;
  };
  let deepseekAttempted = false;
  let priorCallsFromDs = 0;
  let deepseekFirstReason = null;
  // Production GEMINI_VISION_ONLY isolation: text-only Telegram requests NEVER touch primary Gemini Vision/TTS pools,
  // and cleanly fail over SandBase :free -> SandBase Paid Emergency -> Google Gemini Backup ($0.00) -> (Workers AI only if non-strict).
  if (isGeminiVisionOnlyPolicy(env)) {
    const liveCtxVo = requestContext();
    const remVo = liveCtxVo ? (104000 - (Date.now() - liveCtxVo.start)) : null;
    const hasVoBackup = Boolean(emergencyPaidReady || hasOpenRouterPrivate || hasBackupGeminiPrivate || (!strictStrongPrivate && workersAiEmergencyOn));
    const skipSlowVoForReserve = Boolean(liveCtxVo && remVo !== null && remVo < 42000 && hasVoBackup);
    const fb = skipSlowVoForReserve
      ? { skipped_for_fallback: true, calls: 0, reason: 'SANDBASE_SKIPPED_RESERVE_BUDGET' }
      : await tryDeepSeekPrivateFallback(
          'GEMINI_VISION_ONLY_TEXT_EXCLUDED',
          { attempted_provider: 'google_gemini', skipped: true, gemini_vision_only: true },
          0,
          start,
          { allowTimeoutFailover: hasVoBackup },
        );
    if (fb && !fb.skipped_for_fallback) return fb;
    const dsVoCalls = Number(fb?.calls || 0);
    deepseekFirstReason = fb?.reason || 'DEEPSEEK_TEXT_POOL_UNAVAILABLE';
    let totalVoCalls = dsVoCalls;
    if (hasVoBackup) {
      // Independent $0.00 OpenRouter Frontier :free runs FIRST after SandBase :free fails
      // so we don't waste 14-22s hitting the same congested SandBase servers via Paid Emergency!
      const orVo = await tryOpenRouterPrivateBackup(deepseekFirstReason, totalVoCalls);
      if (orVo) return orVo;
      totalVoCalls += Array.isArray(lastOpenRouterDiag.attempts) ? lastOpenRouterDiag.attempts.length : 0;
      const paidVo = await tryEmergencyPaidPrivateBackup(deepseekFirstReason, totalVoCalls);
      if (paidVo) return paidVo;
      if (lastPaidAttempted && lastPaidErrorCode !== 'OMEGA_KILL_SWITCH_OR_DISABLED' && lastPaidErrorCode !== 'EMERGENCY_CONTROL_STATE_UNVERIFIED') {
        totalVoCalls += 1;
      }
      const gemVo = await tryBackupGeminiPrivateBackup(deepseekFirstReason, totalVoCalls);
      if (gemVo) return gemVo;
      totalVoCalls += Array.isArray(lastBackupGeminiDiag.attempts) ? lastBackupGeminiDiag.attempts.length : 0;
      if (!strictStrongPrivate) {
        const wVo = await tryWorkersAiPrivateBackup(deepseekFirstReason, totalVoCalls);
        if (wVo) return wVo;
      }
    }
    const finalReason = classifyPrivateTelegramExhaustionReason({
      deepseekReason: deepseekFirstReason,
      paidErrorCode: lastPaidErrorCode,
      backupGeminiDiag: lastBackupGeminiDiag,
    });
    return {
      calls: totalVoCalls,
      reason: finalReason,
      executionKind: 'BLOCKED',
      metadata: {
        deepseek_primary_reason: deepseekFirstReason,
        ...(lastPaidErrorCode ? { paid_error_code: lastPaidErrorCode } : {}),
        ...(Array.isArray(lastOpenRouterDiag.attempts) && lastOpenRouterDiag.attempts.length
          ? { openrouter_attempts: lastOpenRouterDiag.attempts.slice(0, 12) }
          : {}),
        ...(Array.isArray(lastBackupGeminiDiag.attempts) && lastBackupGeminiDiag.attempts.length
          ? { backup_gemini_attempts: lastBackupGeminiDiag.attempts.slice(0, 12) }
          : {}),
        ...(lastBackupGeminiDiag.skipped_reason ? { backup_gemini_skipped_reason: lastBackupGeminiDiag.skipped_reason } : {}),
        latency_ms: Date.now() - start,
      },
    };
  }
  if (deepseekFirst) {
    deepseekAttempted = true;
    const liveCtxTop = requestContext();
    const remTop = liveCtxTop ? (104000 - (Date.now() - liveCtxTop.start)) : null;
    // Never let slow Tier-1 SandBase :free starve Gemini, Workers AI, or Tier-4 paid emergency on late multi-tool rounds!
    const skipSlowTier1ForReserve = Boolean(liveCtxTop && remTop !== null && remTop < 42000 && (workersAiEmergencyOn || emergencyPaidReady));
    const dsPrimary = skipSlowTier1ForReserve
      ? { skipped_for_fallback: true, calls: 0, reason: 'SANDBASE_SKIPPED_RESERVE_BUDGET' }
      : await tryDeepSeekPrivateFallback(
          'COMPLEXITY_ROUTER_DEEPSEEK_FIRST',
          { attempted_provider: 'sandbase_deepseek_free', routing_tier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST },
          0,
          start,
          { allowTimeoutFailover: true },
        );
    if (dsPrimary && !dsPrimary.skipped_for_fallback) return dsPrimary;
    priorCallsFromDs = Number(dsPrimary?.calls || 0);
    deepseekFirstReason = dsPrimary?.reason || 'DEEPSEEK_PRIMARY_UNAVAILABLE';
    const softReserve = await evaluateGeminiSoftReserve(env.DB, {
      routingTier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
      isVision: false,
    }).catch(() => ({ allowed: true }));
    if (!softReserve?.allowed) {
      // Tier 2 (Primary Gemini) soft-reserved -> OpenRouter Frontier :free ($0.00) -> SandBase Paid -> Google Gemini Backup ($0.00) -> (Workers AI only if non-strict)!
      const orSoft = await tryOpenRouterPrivateBackup(softReserve.reason || deepseekFirstReason, priorCallsFromDs);
      if (orSoft) return orSoft;
      const callsAfterOrSoft = priorCallsFromDs + (Array.isArray(lastOpenRouterDiag.attempts) ? lastOpenRouterDiag.attempts.length : 0);
      const paidSoft = await tryEmergencyPaidPrivateBackup(softReserve.reason || deepseekFirstReason, callsAfterOrSoft);
      if (paidSoft) return paidSoft;
      const callsAfterPaidSoft = emergencyPaidReady ? callsAfterOrSoft + 1 : callsAfterOrSoft;
      const gemSoft = await tryBackupGeminiPrivateBackup(softReserve.reason || deepseekFirstReason, callsAfterPaidSoft);
      if (gemSoft) return gemSoft;
      const callsAfterGemSoft = hasBackupGeminiPrivate ? callsAfterPaidSoft + 1 : callsAfterPaidSoft;
      const wBackup = await tryWorkersAiPrivateBackup(softReserve.reason || deepseekFirstReason, callsAfterGemSoft);
      if (wBackup) return wBackup;
      const callsAfterW = (!strictStrongPrivate && workersAiEmergencyOn) ? callsAfterGemSoft + 1 : callsAfterGemSoft;
      return {
        calls: callsAfterW,
        reason: softReserve.reason || 'GEMINI_VISION_SOFT_RESERVE_PROTECTED',
        metadata: {
          deepseek_primary_reason: deepseekFirstReason,
          gemini_soft_reserve: softReserve,
        },
        executionKind: 'BLOCKED',
      };
    }
  }
  const allowedStudioModels = parseQualifiedGeminiModels(env, model || env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL);
  const rawCascade = Array.isArray(models) && models.length ? models : (model ? [model] : []);
  const requestedCascade = [...new Set(
    rawCascade
      .map((m) => String(m || '').trim().replace(/^models\//, ''))
      .filter((m) => /^gemini-[a-z0-9.-]+$/i.test(m))
      .filter((m) => !policyEnforced || isApprovedProductionCognitiveModel(m))
  )];
  const primaryModel = requestedCascade[0] || model || '';
  const studio = env.P2MEDIA_GEMINI_PROVIDER_METERED === 'free-studio-only'
    && env.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER === 'true'
    && !env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_TRUST && !env.P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT
    && requestedCascade.some((m) => allowedStudioModels.includes(m));
  const eligibleCascade = studio
    ? requestedCascade.filter((m) => allowedStudioModels.includes(m))
    : (primaryModel ? [primaryModel] : []);
  const key = String(studio ? resolveTelegramFreeGeminiApiKey(env) : env?.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY || '').trim();
  const trust = parse(env?.P2MEDIA_TELEGRAM_GEMINI_BUDGET_TRUST);
  const snapshot = parse(env?.P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT);
  const claims = parse(snapshot?.payload);
  if (!primaryModel || !resolvedThinking || !key || (!studio && (!qualification || !trust || !snapshot || !claims))) {
    const fb = await tryDeepSeekPrivateFallback(
      'TELEGRAM_GEMINI_ADMISSION_UNCONFIGURED',
      { attempted_provider: 'google_gemini', skipped: true },
      0,
      start,
      { allowTimeoutFailover: hasOpenRouterPrivate },
    );
    if (fb && !fb.skipped_for_fallback) return fb;
    if (hasOpenRouterPrivate) {
      const orUnconf = await tryOpenRouterPrivateBackup(fb?.reason || 'TELEGRAM_GEMINI_ADMISSION_UNCONFIGURED', Number(fb?.calls || 0));
      if (orUnconf) return orUnconf;
    }
    return deny('TELEGRAM_GEMINI_ADMISSION_UNCONFIGURED');
  }
  const keyHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (!studio && (trust.provider !== 'google_gemini' || trust.model !== primaryModel
      || claims.scope !== 'private_telegram' || claims.qualification_ref !== qualification
      || claims.key_sha256 !== keyHash || claims.thinking_level !== resolvedThinking)) {
    const fb = await tryDeepSeekPrivateFallback('TELEGRAM_GEMINI_ROUTE_ATTESTATION_MISMATCH', { attempted_provider: 'google_gemini', skipped: true }, 0, start);
    if (fb) return fb;
    return deny('TELEGRAM_GEMINI_ROUTE_ATTESTATION_MISMATCH');
  }
  const health = await readPrivateTelegramProviderCooldown(env.DB, env).catch(() => ({ cooldown_active: false }));
  if (health.cooldown_active) {
    const service = ['GEMINI_HTTP_503', 'GEMINI_HTTP_504'].includes(health.last_error_code);
    const reason = service ? 'GEMINI_SERVICE_COOLDOWN_ACTIVE' : 'GEMINI_COOLDOWN_ACTIVE';
    const fb = deepseekAttempted ? null : await tryDeepSeekPrivateFallback(reason, {
      requested_model: primaryModel, attempted_provider: 'google_gemini', skipped_cooldown: true,
      cooldown_error: service || health.last_error_code === 'GEMINI_HTTP_429' ? health.last_error_code : null,
      cooldown_until: health.cooldown_until,
    }, priorCallsFromDs, start, { allowTimeoutFailover: hasOpenRouterPrivate });
    if (fb && !fb.skipped_for_fallback) return fb;
    // Both Tier 1 (SandBase :free) and Tier 2 (Gemini cooldown) unavailable -> OpenRouter Frontier :free ($0.00) -> SandBase Paid -> Gemini Backup -> Workers AI!
    const orCooldown = await tryOpenRouterPrivateBackup(reason, priorCallsFromDs);
    if (orCooldown) return orCooldown;
    const callsAfterOrCooldown = priorCallsFromDs + (Array.isArray(lastOpenRouterDiag.attempts) ? lastOpenRouterDiag.attempts.length : 0);
    const paidCooldown = await tryEmergencyPaidPrivateBackup(reason, callsAfterOrCooldown);
    if (paidCooldown) return paidCooldown;
    const callsAfterCooldownPaid = emergencyPaidReady ? callsAfterOrCooldown + 1 : callsAfterOrCooldown;
    const gemCooldown = await tryBackupGeminiPrivateBackup(reason, callsAfterCooldownPaid);
    if (gemCooldown) return gemCooldown;
    const wCooldown = await tryWorkersAiPrivateBackup(reason, callsAfterCooldownPaid);
    if (wCooldown) return wCooldown;
    // Do not re-enter Studio admission and retry the same failed fallback.
    return deny(reason);
  }

  let totalCalls = priorCallsFromDs;
  let lastFailure = null;
  let lastReason = null;
  for (let mIdx = 0; mIdx < eligibleCascade.length; mIdx += 1) {
    const candModel = eligibleCascade[mIdx];
    const mHealth = await getProviderHealth(env.DB, modelCooldownKey(candModel)).catch(() => ({ cooldown_active: false }));
    if (mHealth.cooldown_active) {
      const code = mHealth.last_error_code || 'GEMINI_MODEL_COOLDOWN_ACTIVE';
      cascadeAttempts.push({ model: candModel, skipped_cooldown: true, error_code: code, cooldown_until: mHealth.cooldown_until });
      lastFailure = {
        status: /^GEMINI_HTTP_(\d{3})$/.test(code) ? Number(code.slice(-3)) : 429,
        error_code: code,
        model: candModel,
      };
      continue;
    }

    const resKey = mIdx === 0 ? ('telegram-studio:' + correlationId) : ('telegram-studio:' + correlationId + ':m' + mIdx);
    const signedKey = mIdx === 0 ? `telegram-signed-gemini:${correlationId}` : `telegram-signed-gemini:${correlationId}:m${mIdx}`;
    const reserved = studio
      ? await reserveStudioGemini(env, { model: candModel, channelId, key: resKey, correlationId }).catch(() => null)
      : await reserveOmegaBudget(env.DB, {
          runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
          providerBudgetTrust: trust, providerBudgetSnapshot: snapshot,
          idempotencyKey: signedKey,
          channelId, correlationId, workloadLane: 'operations', callCategory: 'primary_llm',
        }).catch(() => null);
    if (!reserved?.reserved || reserved.idempotent_replay) {
      const reason = reserved?.idempotent_replay ? 'TELEGRAM_REASONING_ALREADY_CHECKPOINTED'
        : reserved?.reason || 'TELEGRAM_GEMINI_RESERVATION_UNVERIFIED';
      if (reserved?.idempotent_replay) return deny(reason);
      lastReason = reason;
      cascadeAttempts.push({ model: candModel, skipped: true, error_code: reason });
      break;
    }

    const liveReqCtx = requestContext();
    const attemptThinking = (liveReqCtx && resolvedThinking === 'high') ? 'medium' : resolvedThinking;
    const remBudgetMs = liveReqCtx ? (104000 - (Date.now() - liveReqCtx.start)) : null;
    const paidReserveMs = (deepseekAttempted && (workersAiEmergencyOn || emergencyPaidReady))
      ? (workersAiEmergencyOn && emergencyPaidReady ? 22000 : 18000)
      : 6000;
    if (liveReqCtx && remBudgetMs < paidReserveMs) {
      lastReason = (deepseekAttempted && emergencyPaidReady) ? 'GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE' : 'GEMINI_REQUEST_BUDGET_EXHAUSTED';
      cascadeAttempts.push({ model: candModel, skipped: true, error_code: lastReason, remaining_ms: remBudgetMs });
      break;
    }
    const perAttemptCapMs = deepseekFirst ? 18000 : 28000;
    const perAttemptLimitMs = (liveReqCtx && remBudgetMs > paidReserveMs)
      ? Math.min(perAttemptCapMs, Math.max(8000, remBudgetMs - paidReserveMs))
      : null;

    let attemptCalls = 0, failure = null, answer = null, transportError = null, attemptTimedOut = false;
    const interactiveFetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      // Never impose artificial output token limits on Gemini interactive reasoning — omit so provider natural ceiling applies.
      if (body.generationConfig) delete body.generationConfig.maxOutputTokens;
      if (body.generation_config) delete body.generation_config.max_output_tokens;
      const baseSignal = inferenceSignal(deadline);
      const ctrl = perAttemptLimitMs ? new AbortController() : null;
      let timer = null;
      if (ctrl) {
        if (baseSignal.aborted) ctrl.abort(baseSignal.reason);
        else baseSignal.addEventListener('abort', () => ctrl.abort(baseSignal.reason), { once: true });
        timer = setTimeout(() => { attemptTimedOut = true; ctrl.abort(new DOMException('Per-attempt timeout', 'TimeoutError')); }, perAttemptLimitMs);
      }
      const signal = ctrl ? ctrl.signal : baseSignal;
      try {
        return await (fetchImpl || fetch)(url, { ...opts, signal, body: JSON.stringify(body), redirect: 'manual' });
      } catch (err) {
        if (attemptTimedOut) {
          failure = { status: 504, error_code: 'GEMINI_HTTP_504', detail: `Per-attempt timeout after ${perAttemptLimitMs}ms on ${candModel}` };
        } else {
          transportError = signal.aborted || err?.name === 'TimeoutError' ? 'GEMINI_TIMEOUT_UNKNOWN' : 'GEMINI_TRANSPORT_UNKNOWN';
        }
        throw err;
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
    const attemptStart = Date.now();
    try {
      answer = await callGeminiCreator({ GEMINI_API_KEY: key }, clean.text, {
        maxTokens: null,
        jsonMode: true, geminiOnly: true,
        preferredModels: [candModel], thinkingLevel: attemptThinking, channelId, employeeId, capability,
        fetchImpl: interactiveFetch,
        onAttempt: () => { attemptCalls++; totalCalls++; }, onFailure: v => { if (!attemptTimedOut) failure = v; },
      });
    } catch {}
    const settled = await reconcileOmegaBudget(env.DB, { reservationId: reserved.reservation_id, actualUnits: attemptCalls }).catch(() => null);
    const readback = settled?.ok && await env.DB.prepare(
      "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = ?"
    ).bind(reserved.reservation_id, attemptCalls).first().catch(() => null);
    if (!attemptTimedOut && (transportError || (attemptCalls && !failure?.status && !answer?.text))) {
      return { calls: totalCalls, reason: transportError || 'GEMINI_TRANSPORT_UNKNOWN', executionKind: 'BLOCKED' };
    }
    if (!readback?.id) return { calls: totalCalls, reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED', executionKind: 'BLOCKED' };

    const receipt = answer?.provider_response;
    if (answer?.text && matchesQualifiedGeminiModel(receipt?.model, [candModel])
        && /^[A-Za-z0-9_.:-]{1,128}$/.test(receipt?.response_id || '')
        && receipt.response_id !== key && !containsCredentialPattern(receipt.response_id)) {
      await clearProviderCooldown(env.DB, modelCooldownKey(candModel)).catch(() => {});
      await clearProviderCooldown(env.DB, privateTelegramHealthKey(env), { preserveActive: true }).catch(() => {});
      cascadeAttempts.push({ model: candModel, returned_model: receipt.model, http_status: 200, latency_ms: Date.now() - attemptStart, ok: true });
      return {
        calls: totalCalls,
        text: answer.text,
        executionKind: 'LLM_EXECUTION',
        metadata: {
          provider: 'google_gemini',
          model: candModel,
          returned_model: receipt.model,
          requested_model: eligibleCascade[0],
          response_id: receipt.response_id,
          provider_returned: true,
          usage: receipt.usage || null,
          reasoning_config: attemptThinking,
          cognitive_policy_id: COGNITIVE_POLICY_ID,
          cascade_attempts: cascadeAttempts,
          qualification_ref: studio ? 'studio_atomic_claim' : qualification,
          latency_ms: Date.now() - start,
        },
      };
    }

    lastFailure = failure;
    const restriction = classifyGeminiRestriction({
      httpStatus: failure?.status,
      detail: failure?.detail,
      retryAfter: failure?.retry_after,
    });
    cascadeAttempts.push({
      model: candModel,
      http_status: failure?.status ?? null,
      error_code: restriction.errorCode,
      scope: restriction.scope,
      latency_ms: Date.now() - attemptStart,
      ok: false,
    });
    if ([404, 429, 503, 504].includes(failure?.status) && !answer?.text) {
      if (restriction.scope === 'shared_provider' || eligibleCascade.length === 1) {
        await markProviderCooldown(env.DB, privateTelegramHealthKey(env), {
          errorCode: restriction.errorCode,
          reason: restriction.reason,
          cooldownSeconds: restriction.cooldownSeconds,
        }).catch(() => {});
        if (restriction.scope === 'shared_provider') break;
      } else {
        await markProviderCooldown(env.DB, modelCooldownKey(candModel), {
          errorCode: restriction.errorCode,
          reason: restriction.reason,
          cooldownSeconds: restriction.cooldownSeconds,
        }).catch(() => {});
      }
    }
  }

  const primaryReason = lastReason
    || (lastFailure?.status === 429 ? 'GEMINI_HTTP_429_PRIVATE_FALLBACK_NOT_QUALIFIED'
        : lastFailure?.error_code || 'TELEGRAM_GEMINI_RESPONSE_UNVERIFIED');
  const primaryMeta = {
    requested_model: eligibleCascade[0] || primaryModel,
    attempted_provider: 'google_gemini',
    provider_returned: false,
    cascade_attempts: cascadeAttempts,
    latency_ms: Date.now() - start,
    http_status: lastFailure?.status ?? null,
  };
  const fb = deepseekAttempted ? null : await tryDeepSeekPrivateFallback(
    lastReason || (lastFailure?.status ? `GEMINI_HTTP_${lastFailure.status}` : primaryReason),
    primaryMeta, totalCalls, start,
    { allowTimeoutFailover: hasOpenRouterPrivate },
  );
  if (fb && !fb.skipped_for_fallback) return fb;
  // Independent OpenRouter Frontier :free ($0.00) -> Emergency Paid SandBase -> Gemini Backup -> Workers AI after SandBase :free + Gemini both failed!
  if (deepseekAttempted || hasOpenRouterPrivate) {
    const orAfterGem = await tryOpenRouterPrivateBackup(primaryReason, totalCalls);
    if (orAfterGem) return orAfterGem;
    const callsAfterOrGem = totalCalls + (Array.isArray(lastOpenRouterDiag.attempts) ? lastOpenRouterDiag.attempts.length : 0);
    if (deepseekAttempted) {
      const paidAfterGem = await tryEmergencyPaidPrivateBackup(primaryReason, callsAfterOrGem);
      if (paidAfterGem) return paidAfterGem;
      const callsBeforeGem = emergencyPaidReady ? callsAfterOrGem + 1 : callsAfterOrGem;
      const gemBackupAfter = await tryBackupGeminiPrivateBackup(primaryReason, callsBeforeGem);
      if (gemBackupAfter) return gemBackupAfter;
      const wBackupAfterGem = await tryWorkersAiPrivateBackup(primaryReason, callsBeforeGem);
      if (wBackupAfterGem) return wBackupAfterGem;
    }
  }
  return { calls: totalCalls, reason: primaryReason, metadata: { ...primaryMeta, ...(deepseekFirstReason ? { deepseek_primary_reason: deepseekFirstReason } : {}) }, executionKind: 'BLOCKED' };
}

