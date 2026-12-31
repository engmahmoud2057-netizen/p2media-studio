/**
 * P2Media Clean Architecture — Telegram Reasoning & Human Director Conversation Use Cases
 * ========================================================================================
 */

import { readTelegramShift } from "../../_omega-telegram-shift.js";
import { projectScopedContext, trimLeafTextCleanly } from "../../_domain/context/scoped-context-projector.js";
import { inferenceDeadline, inferenceSignal } from "../../_omega-inference-window.js";
import { ARCHITECTURE_KNOWLEDGE_ID, buildCompactArchitectureDigest } from "../../_omega-architecture-registry.js";
import {
  APPROVED_GEMINI_CASCADE,
  isApprovedProductionCognitiveModel,
  isCognitivePolicyEnforced,
  selectAdaptiveReasoningDepth,
} from "../../_omega-cognitive-policy.js";
import { queueHostedTrendAnalysis } from "../../_omega-hosted-trend.js";
import {
  assertCanonicalEmployeeIdentity,
  callGeminiCreator,
  cairoNow,
  extractJsonSafe,
  detectCrossChannelContamination,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  getCanonicalEmployee,
  getExplicitlyAddressedEmployeeIds,
  IMMUTABLE_HARD_RED_LINES_AR,
  loadAgentMemoryContext,
  uid,
} from "../../_creator-core.js";
import {
  createCorrelationId,
  inspectPreviewIsolation,
  reconcileOmegaBudget,
  releaseOmegaBudget,
  reserveOmegaBudget,
} from "../../_omega-foundation.js";
import { retrieveInstitutionalKnowledge } from "../../_omega-collective-brain.js";
import { handleFounderIntelligenceProofPrompt, truthfulOmegaStatus } from "../../_omega-continuous-assurance.js";
import { reconcileProviderBudget, reserveProviderBudget } from "../../_budget-controller.js";
import { runEndOfDayCompanyReview } from "../../_autonomous-company.js";
import {
  generateMultiChannelDailyFounderReport,
  resolveChannelFromFounderMessage,
} from "../../_multichannel-intelligence.js";
import {
  handleOmegaTelegramExecutiveMessage,
  isTelegramExecutiveEnabled,
  sanitizeOutgoingExecutiveReply,
} from "../../_omega-telegram-executive.js";
import { readTrustedSynapseScope } from "../../_omega-synapse-layer.js";
import { listVerifiedFractalSkills } from "../../_omega-fractal-engine.js";
import {
  executeDualReasoning,
  executePublicAudienceSummary,
  isFounderAuthorizedSandBaseFallback,
  runPrivateTelegramGemini,
  readPrivateTelegramProviderCooldown,
  resolveDualIntelligenceMode,
  resolveTelegramFreeGeminiApiKey,
  sanitizeScopedReasoningContext,
} from "../../_omega-dual-intelligence.js";
import {
  describeExecutiveToolCatalogForPrompt,
  EXECUTIVE_TOOL_REGISTRY,
  executeAuthorizedExecutiveTool,
  runAutonomousExecutiveLoop,
} from "../../_omega-executive-tools.js";
import {
  buildVerifiedPartialDeliveryReply,
  recoverBlockedExecutiveSynthesis,
  validateGroundedExecutiveReply,
} from "../../_omega-synthesis-recovery.js";
import {
  configuredPrivateFounderChat,
  sendPrivateFounderAcceptanceReport,
} from "../../_omega-telegram-acceptance-report.js";
import {
  buildDailyFounderIntelligenceBriefAr,
  collectDeterministicOperationalChecks,
  loadEmployeeKnowledgeProfile,
} from "../../_omega-founder-daily-brief.js";
import {
  buildVerifiedRuntimeIntelligenceSignature,
  getOmegaActivationState,
  evaluateChannelControlScope,
  OMEGA_OPERATING_MODES,
  recordIntelligenceExecutionTrace,
} from "../../_omega-live-orchestrator.js";
import { conveneChannelExecutiveMeeting } from "../workday/convene-executive-meeting-use-case.js";
import { generateEpisodeWithAgents } from "../media/generate-episode-use-case.js";
import { probeLiveCapabilities } from "../../_infrastructure/providers/live-capabilities-probe.js";
import { syncLiveYouTubeChannelStats } from "../../_infrastructure/youtube/channel-stats-sync.js";
import {
  TELEGRAM_TREND_QUERY_REGEX,
  CHANNEL_OPERATIONAL_STATUS_REGEX,
  CREATOR_EMPLOYEE_IDS,
  normalizeTelegramWords,
  getSimpleTelegramAnswer,
  rankTelegramContext,
  classifyOperationalContext,
  TELEGRAM_REASONING_MODEL,
  WORKERS_AI_NEURON_ESTIMATE_TOKENS,
  READ_ONLY_INTENTS,
  EXECUTIVE_INTENTS,
  resolveHonestExecutionState,
  parseFounderCommand,
  isDirectOperationalShiftQuestion,
  PRIVATE_RETRYABLE_REJECTION,
  evaluateTelegramCognitiveVerification,
  hasOperationalCouncilResult,
} from "../../_domain/telegram/telegram-policies.js";
import {
  fetchLiveGitHubStudioRuns,
  sendTelegramReply,
  deferPrivateReply,
} from "../../_infrastructure/telegram/telegram-transport-gateway.js";
import {
  inspectChannelOperationalStatus,
  buildCanonicalSpecialist,
  routeQuestionToResponsibleEmployee,
  buildGroundedTelegramSystemPrompt,
  getPlannedOperationalWindows,
  buildPrivateTelegramPrompt,
  isDirectChannelStatusQuestion,
  buildDeterministicLiveShiftReportAr,
} from "./telegram-status-and-prompt-use-cases.js";

export async function runTelegramReasoning(env, prompt, { channelId, correlationId, employeeId = 'AGT-10', capability = 'telegram_executive_reasoning', userText = '', fetchImpl = null, hosted = false, deadline, endpointsFixture = null } = {}) {
  const previewGate = inspectPreviewIsolation(env);
  if (previewGate.unsafe_shared_preview) {
    return { calls: 0, reason: 'UNSAFE_SHARED_PREVIEW_BLOCKED', executionKind: 'BLOCKED' };
  }
  const qualification = String(env?.P2MEDIA_TELEGRAM_QUALIFICATION_REF || '').trim();
  const policyEnforced = isCognitivePolicyEnforced(env);
  const rawQualifiedModels = String(
    env?.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS || env?.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL || ''
  ).split(',').map((m) => m.trim()).filter((m) => /^gemini-[a-z0-9.-]+$/.test(m)).slice(0, 4);
  const qualifiedModels = policyEnforced
    ? (() => {
        const filtered = rawQualifiedModels.filter((m) => isApprovedProductionCognitiveModel(m));
        return filtered.length ? filtered : [...APPROVED_GEMINI_CASCADE];
      })()
    : rawQualifiedModels;
  const geminiModel = qualifiedModels[0] || '';
  const geminiKey = resolveTelegramFreeGeminiApiKey(env);
  const configuredThinking = String(env?.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL || (policyEnforced ? 'adaptive' : 'low')).trim().toLowerCase();
  const thinkingLevel = configuredThinking === 'adaptive'
    ? selectAdaptiveReasoningDepth({ capability, prompt, userText, explicitThinkingLevel: null })
    : (['low', 'medium', 'high'].includes(configuredThinking)
        ? (configuredThinking === 'high' && !policyEnforced && !(qualifiedModels.length === 1 && geminiModel === 'gemini-3.8-flash') && String(env?.P2MEDIA_COGNITIVE_REASONING_DEPTH || '').toLowerCase() !== 'adaptive'
            ? null
            : configuredThinking)
        : null);
  if (!env?.DB || !channelId || channelId === 'zozo_crew') return { calls: 0, reason: 'CHANNEL_OR_LEDGER_UNAVAILABLE' };
  const corr = correlationId || createCorrelationId('OMG-TG-REASON');

  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  const dualActive = resolveDualIntelligenceMode(env) === 'active';
  if (production) {
    return runPrivateTelegramGemini(env, prompt, {
      channelId, correlationId: corr, employeeId, capability, userText, fetchImpl,
      model: geminiModel || null,
      models: qualifiedModels.length ? qualifiedModels : null,
      thinking: thinkingLevel, qualification, hosted, deadline,
    });
  }

  if (dualActive) {
    const dualRes = await executeDualReasoning(env.DB, env, {
      prompt,
      channelId,
      employeeId,
      capability,
      temperature: 0.3,
      jsonMode: true,
      thinkingLevel: thinkingLevel || 'low',
      preferredGeminiModels: qualifiedModels.length ? qualifiedModels : null,
      correlationId: corr,
      fetchImpl,
      endpointsFixture,
      reserveBudget: {
        idempotencyKey: `telegram-dual:${corr}`,
        workloadLane: 'operations',
        callCategory: 'primary_llm',
        // A configured number is not evidence of quota available at the provider.
        verifiedSpareQuota: env?.P2MEDIA_TEST_MOCK_QUOTA === 'true' && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production',
        spareQuotaRemaining: env?.P2MEDIA_TEST_MOCK_QUOTA === 'true' ? 20 : 0,
      },
    });
    if (dualRes.ok) {
      return {
        calls: dualRes.llm_calls ?? 0,
        executionKind: dualRes.failover_triggered ? 'QUALIFIED_FALLBACK' : 'LLM_EXECUTION',
        text: dualRes.text,
        metadata: {
          ...dualRes.provider_response,
          latency_ms: dualRes.latency_ms,
          failover_triggered: dualRes.failover_triggered,
          failover_reason: dualRes.failover_reason || null,
          gemini_skipped_cooldown: dualRes.gemini_skipped_cooldown,
          dual_trace_id: dualRes.trace_id,
          suppressed_fallbacks: dualRes.suppressed_fallbacks,
        },
      };
    }
    return {
      calls: dualRes.llm_calls ?? 0,
      executionKind: dualRes.checkpointed ? 'CHECKPOINTED_AWAITING_RESOURCES' : 'BLOCKED',
      checkpointed: Boolean(dualRes.checkpointed),
      checkpoint_id: dualRes.checkpoint_id || null,
      reason: dualRes.reason || dualRes.status || 'DUAL_PROVIDERS_UNAVAILABLE',
      metadata: {
        dual_trace_id: dualRes.trace_id,
        checkpoint_id: dualRes.checkpoint_id || null,
        suppressed_fallbacks: dualRes.suppressed_fallbacks || [],
      },
    };
  }

  let primary = { calls: 0, reason: 'NO_QUALIFIED_FREE_MODEL' };
  const invokeGroq = async (callCategory = 'primary_llm', priorMeta = null, priorCalls = 0) => {
    const groqRef = String(env?.P2MEDIA_TELEGRAM_GROQ_QUALIFICATION_REF || '').trim();
    const groqKey = String(env?.GROQ_API_KEY || '').trim();
    const groqModel = String(env?.P2MEDIA_TELEGRAM_QUALIFIED_GROQ_MODEL || 'openai/gpt-oss-120b').trim();
    if (production || policyEnforced || !groqRef || env?.P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT !== 'true' || !groqKey || previewGate.unsafe_shared_preview) {
      return null;
    }
    const groqCommon = await reserveOmegaBudget(env.DB, {
      runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
      idempotencyKey: `telegram-groq:${corr}`, workloadLane: 'operations', channelId, correlationId: corr, callCategory,
      verifiedSpareQuota: Date.parse(env?.P2MEDIA_TELEGRAM_GROQ_QUOTA_VALID_UNTIL || '') > Date.now(),
      spareQuotaRemaining: Number(env?.P2MEDIA_TELEGRAM_GROQ_SPARE_CALLS || 0),
    }).catch(() => null);
    if (!groqCommon?.reserved || groqCommon.idempotent_replay) return null;
    const startedAt = new Date().toISOString();
    const start = Date.now();
    let gData = null;
    let gOk = false;
    try {
      const gResp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
        signal: inferenceSignal(deadline || inferenceDeadline()),
        body: JSON.stringify({
          model: groqModel,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          response_format: { type: 'json_object' },
        }),
      });
      if (gResp.ok) {
        gData = await gResp.json().catch(() => null);
        gOk = true;
      }
    } catch {}
    const groqCheckpoint = await reconcileOmegaBudget(env.DB, {
      reservationId: groqCommon.reservation_id, actualUnits: 1,
    }).catch(() => null);
    const persistedGroq = groqCheckpoint?.ok && await env.DB.prepare(
      "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = 1"
    ).bind(groqCommon.reservation_id).first().catch(() => null);
    if (!persistedGroq?.id) return { calls: priorCalls + 1, reason: 'GROQ_QUOTA_CHECKPOINT_UNVERIFIED' };
    const gText = gData?.choices?.[0]?.message?.content;
    if (gOk && gData?.id && gData?.model === groqModel && typeof gText === 'string' && gText.trim()) {
      return {
        calls: priorCalls + 1,
        executionKind: callCategory === 'primary_llm' ? 'LLM_EXECUTION' : 'QUALIFIED_FALLBACK',
        text: gText,
        metadata: {
          provider: 'groq_free',
          model: gData.model,
          requested_model: groqModel,
          response_id: gData.id,
          usage: gData.usage || null,
          provider_returned: true,
          reasoning_config: 'provider_default',
          started_at: startedAt,
          latency_ms: Date.now() - start,
          qualification_ref: groqRef,
          primary_attempt: priorMeta,
        },
      };
    }
    return { calls: priorCalls + 1, reason: 'QUALIFIED_GROQ_UNAVAILABLE_OR_UNVERIFIED', metadata: priorMeta };
  };

  const preferGroq = String(env?.P2MEDIA_TELEGRAM_PREFER_GROQ || '').trim().toLowerCase() === 'true';
  if (preferGroq) {
    const gFirst = await invokeGroq('primary_llm', null, 0);
    if (gFirst?.text || gFirst?.reason === 'GROQ_QUOTA_CHECKPOINT_UNVERIFIED') return gFirst;
    if (gFirst) primary = gFirst;
  }

  const quotaExpiration = Date.parse(env?.P2MEDIA_TELEGRAM_GEMINI_QUOTA_VALID_UNTIL || '');
  const callsRemaining = Number(env?.P2MEDIA_TELEGRAM_GEMINI_SPARE_CALLS || 0);
  if (!production && qualification && geminiKey && thinkingLevel && qualifiedModels.length > 0 && quotaExpiration > Date.now()) {
    const reservation = await reserveOmegaBudget(env.DB, {
      runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
      idempotencyKey: `telegram-gemini:${corr}`, workloadLane: 'operations', channelId, correlationId: corr,
      callCategory: preferGroq && primary.calls > 0 ? 'retry' : 'primary_llm',
      verifiedSpareQuota: true, spareQuotaRemaining: callsRemaining,
    }).catch(() => null);
    if (reservation?.reserved && !reservation.idempotent_replay) {
      let calls = 0;
      const startedAt = new Date().toISOString();
      const start = Date.now();
      let reply;
      try {
        reply = await callGeminiCreator({ GEMINI_API_KEY: geminiKey }, prompt, {
          jsonMode: true, geminiOnly: true,
          fastInteractive: true, preferredModels: qualifiedModels.length ? qualifiedModels : [geminiModel], thinkingLevel,
          onAttempt: () => { calls += 1; },
        });
      } catch {
        reply = null;
      }
      const reconciled = await reconcileOmegaBudget(env.DB, { reservationId: reservation.reservation_id, actualUnits: calls }).catch(() => null);
      const returned = reply?.provider_response;
      const receipt = {
        provider: 'google_gemini', model: returned?.model || null, requested_model: geminiModel,
        response_id: returned?.response_id || null, usage: returned?.usage || null,
        provider_returned: Boolean(returned), reasoning_config: thinkingLevel, started_at: startedAt,
        latency_ms: Date.now() - start, qualification_ref: qualification,
      };
      const persisted = reconciled?.ok && await env.DB.prepare(
        "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = ?"
      ).bind(reservation.reservation_id, calls).first().catch(() => null);
      if (!persisted?.id) {
        return { calls: primary.calls + calls, metadata: receipt, reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED' };
      }
      if (reply?.text && qualifiedModels.some((m) => {
        const ret = String(returned?.model || '').trim().replace(/^models\//i, '');
        if (ret === m) return true;
        return ret.startsWith(`${m}-`) && /^(?:\d{3,}|preview(?:-[0-9-]+)?|exp(?:-[0-9-]+)?)$/.test(ret.slice(m.length + 1));
      }) && returned?.response_id) {
        return { calls: primary.calls + calls, text: reply.text, metadata: receipt, executionKind: 'LLM_EXECUTION' };
      }
      primary = { calls: primary.calls + calls, metadata: receipt, reason: 'QUALIFIED_PRIMARY_UNAVAILABLE_OR_UNVERIFIED' };
    } else {
      if (reservation?.idempotent_replay) return { calls: 0, reason: 'TELEGRAM_REASONING_ALREADY_CHECKPOINTED' };
      if (!preferGroq) primary = { calls: 0, reason: 'GEMINI_PRODUCTION_RESERVE_PROTECTED' };
    }
  }

  if (!preferGroq) {
    const gAlt = await invokeGroq('retry', primary.metadata || null, primary.calls);
    if (gAlt?.text || gAlt?.reason === 'GROQ_QUOTA_CHECKPOINT_UNVERIFIED') return gAlt;
    if (gAlt) primary = gAlt;
  }

  const fallbackRef = String(env?.P2MEDIA_TELEGRAM_WORKERS_AI_QUALIFICATION_REF || '').trim();
  if (!fallbackRef || env?.P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT !== 'true') {
    return { ...primary, executionKind: 'UNQUALIFIED_MODEL' };
  }
  if (!previewGate.workers_ai_allowed) return { ...primary, reason: 'PREVIEW_WORKERS_AI_ISOLATED' };
  if (typeof env?.AI?.run !== 'function') return { ...primary, reason: primary.calls ? primary.reason : 'NO_FREE_PROVIDER_CONFIGURED' };

  // A qualified alternate must satisfy the same channel, pause, kill switch,
  // idempotency, daily caps and production reserve as the primary.
  const common = await reserveOmegaBudget(env.DB, {
    runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
    idempotencyKey: `telegram-workers-ai:${corr}`, workloadLane: 'operations', channelId, correlationId: corr, callCategory: 'retry',
    verifiedSpareQuota: Date.parse(env.P2MEDIA_TELEGRAM_WORKERS_AI_QUOTA_VALID_UNTIL || '') > Date.now(),
    spareQuotaRemaining: Number(env.P2MEDIA_TELEGRAM_WORKERS_AI_SPARE_CALLS || 0),
  }).catch(() => null);
  if (!common?.reserved || common.idempotent_replay) {
    const fallback = common?.idempotent_replay ? 'TELEGRAM_REASONING_ALREADY_CHECKPOINTED'
      : /^[A-Z0-9_]{1,100}$/.test(common?.reason || '') ? common.reason : 'FALLBACK_OMEGA_RESERVE_UNVERIFIED';
    return { ...primary, reason: production ? `${primary.reason}|WORKERS_AI:${fallback}` : 'FALLBACK_OMEGA_RESERVE_UNVERIFIED' };
  }

  // This account uses Workers Free. Reserve in the existing shared Workers AI ledger as well.
  // The estimator uses the UTF-8 byte length as a conservative input token bound.
  const inputBytes = new TextEncoder().encode(prompt).length;
  const estimatedNeurons = Math.ceil((inputBytes * 0.35 + WORKERS_AI_NEURON_ESTIMATE_TOKENS * 0.75) / 11);
  const reservation = await reserveProviderBudget(env.DB, {
    provider: 'cloudflare_workers_ai',
    model: TELEGRAM_REASONING_MODEL,
    estimatedNeurons,
  }).catch(() => null);
  if (!reservation?.ok || !reservation.reservation_id) {
    await releaseOmegaBudget(env.DB, { reservationId: common.reservation_id }).catch(() => null);
    return { ...primary, reason: 'FREE_QUOTA_PROTECTION' };
  }
  const active = await env.DB.prepare(`SELECT 1 AS ready FROM creator_channels c
    JOIN omega_control_state o ON o.id = 'global'
    WHERE c.id = ? AND c.auto_pilot_enabled = 1 AND o.kill_switch_active = 0
      AND EXISTS (SELECT 1 FROM creator_budget_ledger WHERE reservation_id = ? AND status = 'RESERVED')`)
    .bind(channelId, reservation.reservation_id).first().catch(() => null);
  if (!active?.ready) {
    await reconcileProviderBudget(env.DB, { reservationId: reservation.reservation_id, succeeded: false, requireVerified: true }).catch(() => null);
    await releaseOmegaBudget(env.DB, { reservationId: common.reservation_id }).catch(() => null);
    return { ...primary, reason: 'FALLBACK_CHANNEL_PAUSED_OR_PROTECTED' };
  }

  const startedAt = new Date().toISOString();
  const start = Date.now();
  let result;
  let succeeded = false;
  try {
    result = await env.AI.run(TELEGRAM_REASONING_MODEL, {
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.35,
      response_format: { type: 'json_object' },
    }, { rejectIfBusy: true });
    succeeded = true;
  } catch {
    // Transport failure does not prove that no compute was used.
  }
  const usage = result?.usage;
  const inputTokens = usage?.prompt_tokens ?? usage?.input_tokens;
  const outputTokens = usage?.completion_tokens ?? usage?.output_tokens;
  const actualNeurons = Number.isFinite(inputTokens) && inputTokens >= 0 && Number.isFinite(outputTokens) && outputTokens >= 0
    ? Math.ceil((inputTokens * 0.35 + outputTokens * 0.75) / 11) : estimatedNeurons;
  const providerCheckpoint = await reconcileProviderBudget(env.DB, {
    reservationId: reservation.reservation_id, actualNeurons, succeeded: true, requireVerified: true,
    note: succeeded ? 'telegram_founder_reasoning' : 'telegram_founder_reasoning_transport_unknown',
  }).catch(() => null);
  const commonCheckpoint = await reconcileOmegaBudget(env.DB, {
    reservationId: common.reservation_id, actualUnits: 1,
  }).catch(() => null);
  const persistedCommon = commonCheckpoint?.ok && await env.DB.prepare(
    "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = 1"
  ).bind(common.reservation_id).first().catch(() => null);
  if (!providerCheckpoint?.ok || !persistedCommon?.id) {
    return { calls: primary.calls + 1, reason: 'FALLBACK_QUOTA_CHECKPOINT_UNVERIFIED' };
  }
  if (!succeeded) return { calls: primary.calls + 1, reason: 'PROVIDER_UNAVAILABLE' };
  if (!result?.id || result?.model !== TELEGRAM_REASONING_MODEL) {
    return { calls: primary.calls + 1, reason: 'FALLBACK_PROVIDER_RECEIPT_UNVERIFIED' };
  }
  const text = result?.choices?.[0]?.message?.content ?? result?.response
    ?? result?.output?.find((item) => item.type === 'message')?.content?.find((item) => item.type === 'output_text')?.text;
  return {
    calls: primary.calls + 1,
    executionKind: 'QUALIFIED_FALLBACK',
    text: typeof text === 'string' ? text : JSON.stringify(text),
    metadata: {
      provider: 'cloudflare_workers_ai',
      model: result?.model || null,
      requested_model: TELEGRAM_REASONING_MODEL,
      response_id: result?.id || null,
      usage: result?.usage || null,
      provider_returned: true,
      reasoning_config: 'provider_default',
      started_at: startedAt,
      latency_ms: Date.now() - start,
      qualification_ref: fallbackRef,
      primary_attempt: primary.metadata || null,
    },
  };
}

// A private discussion can resume with a bounded attempt budget. The runner carries only a reference.
// Keep the prompt, original employee, context and delivery fence inside D1.

export async function handleHumanDirectorMessage(env, { channelId = 'zozo_crew', userText = '', telegramChatId = null, lockedEmployeeId = null, trustedOperator = false, founderExecutiveAuthorized = false, telegramExecutive = null, onReasoningReady = null, resume = null, fetchImpl = null, toolImplOverrides = null } = {}) {
  const msgExecStartMs = Date.now();
  const db = env?.DB;
  const cairo = cairoNow();
  const privateRead = Boolean(telegramExecutive && !trustedOperator && env.P2MEDIA_RUNTIME_ENV === 'production');
  if (!privateRead) await ensureCreatorTables(db);

  const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!ch) throw new Error('Channel not found');
  const bible = JSON.parse(ch.character_bible_json || '{}');

  if (!resume) await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'founder', userText.slice(0, 1500), '', cairo.iso).run();

  // An exact command from the authenticated transport is the only conversation write authorization.
  // A quoted, forwarded, qualified, or ambiguous command has no operational authority.
  const command = trustedOperator ? parseFounderCommand(userText) : null;
  const canExecute = (...allowed) => command !== null && allowed.includes(command);
  let intentMode = command ? 'EXECUTE' : 'QUESTION';
  let agentMemory;
  const isChannelPaused = Number(ch.auto_pilot_enabled ?? 1) === 0;
  const liveActState = await getOmegaActivationState(db, env, { readOnly: privateRead })
    .catch(() => ({ operating_mode: 'LEGACY', kill_switch_active: true }));
  const effectiveOmegaMode = liveActState.operating_mode;

  let executedAction = '';
  let actionSummary = '';
  let executionState = 'READ_ONLY';

  // Direct deterministic factual tool for channel operational status (auto_pilot, queue, pause reason, mode)
  // and Phase 9 Founder Intelligence Proof prompts (zero wasted LLM quota, honest truthfulOmegaStatus!)
  const scopedStatusLabels = [channelId, ch.name, ch.handle,
    String(ch.name || '').replace(/^(?:مساح[ةه]|عائل[ةه]|قنا[ةه])\s+/u, '')];
  const freshInput = !resume || resume.refreshContext === true
    || Boolean(resume?.sha && env?.CF_PAGES_COMMIT_SHA && resume.sha !== env.CF_PAGES_COMMIT_SHA)
    || Boolean(founderExecutiveAuthorized && typeof resume?.prompt === 'string' && !resume.prompt.includes('الأدوات المعتمدة'));
  if (!command && freshInput && isDirectChannelStatusQuestion(userText, { channelLabels: scopedStatusLabels })) {
    const omegaStatus = await truthfulOmegaStatus(db, env);
    const op = await inspectChannelOperationalStatus(db, env, { channelId, liveActState, omegaStatus, cairo });
    executedAction = `channel_operational_status:${op.channel_id}:${op.operational_status}`;
    executionState = op.ok ? 'VERIFIED' : 'FAILED';
    actionSummary = op.direct_answer_ar;
  } else if (!command && freshInput && isDirectOperationalShiftQuestion(userText)) {
    const shiftReport = await buildDeterministicLiveShiftReportAr(db, env, {
      channelId,
      specialist: buildCanonicalSpecialist(lockedEmployeeId || 'AGT-10'),
      cairo,
    }).catch(() => null);
    if (shiftReport?.ok) {
      executedAction = shiftReport.action;
      executionState = 'VERIFIED';
      actionSummary = shiftReport.reply_ar;
    }
  } else if (!command && freshInput) {
    const proofRes = await handleFounderIntelligenceProofPrompt(db, env, { channelId, userText }).catch(() => ({ matched: false }));
    if (proofRes?.matched) {
      executedAction = proofRes.audit_intent;
      executionState = 'READ_ONLY';
      actionSummary = proofRes.reply_ar;
    }
  }
  if (!actionSummary && canExecute('channels_report')) {
    const mc = await generateMultiChannelDailyFounderReport(env, { sendTelegram: false });
    executedAction = `multi_channel_daily_report:${mc.date_cairo || cairo.date}`;
    actionSummary = mc.report_text_ar || 'تعذر تجهيز تقرير القنوات.';
  } else if (canExecute('eod')) {
    const eod = await runEndOfDayCompanyReview(env, { channelId, sendTelegram: false });
    executedAction = `eod_founder_report:${eod.date_cairo || cairo.date}`;
    actionSummary = eod.report_preview_ar || 'تعذر تجهيز تقرير المراجعة المسائية.';
  } else if (canExecute('report', 'plan', 'meeting')) {
    const isReport = command === 'report';
    const mtg = await conveneChannelExecutiveMeeting(env, {
      channelId,
      meetingSlot: isReport ? 'on_demand_learning_report' : 'telegram_founder_request',
      notifyTelegram: false,
    });
    if (mtg?.status === 'HOLD_FOR_PRODUCTION_RELEASE' && mtg?.decision?.scope === 'PUBLIC_YOUTUBE_AGGREGATES_ONLY') {
      executedAction = `council_held:${mtg.id}`;
      actionSummary = [
        `اتسجل محضر المجلس (${mtg.id}) بـ ${mtg.model_used} اعتمادًا على أرقام YouTube العامة فقط.`,
        `المقترح الأول: «${mtg.decision.today_primary_slot.topic_ar}». الثاني: «${mtg.decision.today_secondary_slot.topic_ar}».`,
        `مرجع تنفيذ النموذج: ${mtg.decision.provenance.response_id}. التكلفة المثبتة $0.00. مشاركة الموظفين بشكل مستقل لم تُختبر.`,
        'المحضر قيد المراجعة قبل التنفيذ. مفيش حلقات اتجدولت أو دخلت طابور الإنتاج.',
      ].join('\n');
    } else if (mtg?.status === 'COUNCIL_ALREADY_SAVED' && mtg.held_for_production_release === true) {
      executedAction = `council_already_held:${mtg.meeting_id}`;
      actionSummary = `محضر النهارده (${mtg.meeting_id}) متسجل وقيد المراجعة قبل التنفيذ. ما كررناش طلب النموذج أو جهزنا حلقات.`;
    } else if (!hasOperationalCouncilResult(mtg, channelId)) {
      executedAction = 'council_failed';
      actionSummary = `الاجتماع لم يُعتمد (${mtg?.status || 'COUNCIL_RESULT_NOT_VERIFIED'}). لم تُعتمد خطة أو تُجدول حلقات.`;
    } else {
      executedAction = `${isReport ? 'daily_learning_report' : 'meeting'}:${mtg.id}`;
      const primary = mtg.decision.today_primary_slot;
      actionSummary = `تم تسجيل نتيجة الاجتماع (${mtg.id}). المقترح الأول: «${primary.topic_ar}».`;
    }
  } else if (canExecute('quota')) {
    const diag = await probeLiveCapabilities(env);
    executedAction = `resource_probe:${diag.probes?.cloudflare_flux_images?.status}`;
    const ledger = diag.probes.cloudflare_flux_images.budget;
    actionSummary = ledger.status === 'LOCAL_LEDGER_ONLY'
      ? `قراءة دفتر Cloudflare الداخلي: ${ledger.used_neurons} مستخدم، ${ledger.reserved_neurons} محجوز، و${ledger.remaining_neurons} متبقٍ داخل السقف المحلي. ده مش قياس لحصة المزوّد. حصة النماذج وتكلفتها غير متحققة من القراءة دي، ولم نستدعِ نموذجًا.`
      : 'دفتر حصة Cloudflare مش متاح للقراءة. حصة النماذج والتكلفة غير متحققة، ولم نستدعِ أي نموذج.';
  } else if (canExecute('thumbnail')) {
    const latestEp = await db.prepare('SELECT id, title_ar, script_json FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
    if (latestEp) {
      const scObj = (() => { try { return JSON.parse(latestEp.script_json || '{}'); } catch { return {}; } })();
      const tb = scObj.thumbnail_brief || {};
      executedAction = `thumbnail_brief_audit:${latestEp.id}`;
      actionSummary = `غلاف الـ Viral Thumbnail لآخر حلقة (${latestEp.id} — "${latestEp.title_ar}") بتصميم آدم (AGT-08) ويارا (AGT-05): النص على الغلاف «${tb.thumbnail_text_ar || scObj.thumbnail_text_ar || latestEp.title_ar.slice(0, 24)}» | الشارة: «${tb.badge_ar || 'بدون'}» | اللقطة البطلة: المشهد #${Number(tb.hero_scene_index || 0) + 1} (صورة FLUX 1:1 واقعية من نفس الحلقة — نسختين 9:16 و16:9).`;
    } else {
      executedAction = 'thumbnail_brief_none';
      actionSummary = 'لسه مفيش حلقات متولّدة — أول ما نجهز شورت جديد آدم (AGT-08) ويارا (AGT-05) هيطلعولك غلاف 9:16 + 16:9 ويبعتوهولك هنا فوراً!';
    }
  } else if (canExecute('status')) {
    const ytSync = await syncLiveYouTubeChannelStats(env, channelId).catch(() => ({ synced: false }));
    const [freshCh, latestM, eps4] = await Promise.all([
      db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => ch),
      db.prepare('SELECT id, meeting_date, decision_json FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
      db.prepare('SELECT id, title_ar, ypp_score, publish_status, youtube_video_id, views_count FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3').bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const liveCh = freshCh || ch;
    const decM = latestM ? (() => { try { return JSON.parse(latestM.decision_json || '{}'); } catch { return {}; } })() : {};
    const epLines = (eps4.results || []).map((e) => `• ${e.id}: «${e.title_ar}» (${e.publish_status}${e.youtube_video_id ? ` | https://youtube.com/shorts/${e.youtube_video_id} | ${e.views_count || 0} مشاهدة` : ''})`).join('\n') || 'لسه مفيش حلقات جديدة.';
    executedAction = `status_report:${ytSync.synced ? (ytSync.analytics_v2_synced ? 'yt_v3_analytics_v2_live' : 'yt_live_synced') : 'd1_cached'}:${latestM?.id || 'none'}`;
    const a28 = ytSync.analytics_28d;
    const commentsLine = (ytSync.recent_comments || []).length
      ? `\n💬 آخر تعليقات الجمهور (${ytSync.recent_comments_count}): ${ytSync.recent_comments.slice(0, 2).map((c) => `«${c.text.slice(0, 45)}»`).join(' | ')}`
      : '';
    const statsLine = ytSync.synced
      ? (ytSync.analytics_v2_synced && a28
          ? `📊 إحصائيات يوتيوب + Analytics الحية الآن (${ytSync.synced_at_cairo}):\n• القناة: ${ytSync.subscribers} مشترك (+${a28.subscribers_gained_28d} آخر 28 يوم) | ${ytSync.total_views} إجمالي مشاهدات | ${ytSync.video_count} فيديو\n• آخر 28 يوم (Analytics v2): ${a28.views_28d} مشاهدة | ${a28.watch_hours_28d} ساعة مشاهدة | احتفاظ حقيقي ${a28.avg_pct_viewed}% (متوسط ${a28.avg_view_duration_sec}ث)${commentsLine}`
          : `📊 إحصائيات يوتيوب الحية الآن (${ytSync.synced_at_cairo}): ${ytSync.subscribers} مشترك | ${ytSync.total_views} إجمالي مشاهدات | ${ytSync.video_count} فيديو منشور (${ytSync.analytics_note || 'Analytics v2 pending'}).${commentsLine}`)
      : `📊 أرقام D1 المخزنة (آخر تحديث ${liveCh.updated_at}): ${liveCh.subscribers} مشترك | ${liveCh.views_28d} مشاهدة.`;
    actionSummary = `${statsLine}\n- آخر اجتماع (${latestM?.meeting_date || 'اليوم'}): الشورت 1 «${decM.today_primary_slot?.topic_ar || 'جاري التجهيز'}» | الشورت 2 «${decM.today_secondary_slot?.topic_ar || 'جاري التجهيز'}».\n- أحدث الحلقات:\n${epLines}`;
  } else if (canExecute('trends')) {
    const radar = await fetchLiveArabicTrends(env);
    executedAction = `trend_radar_eg_live:${radar.count}`;
    if (radar.count > 0) {
      const egGoogle = (radar.trends || []).slice(0, 8).map((t) => `• ${t.topic}`).join('\n');
      const egYt = (radar.youtube_trending_eg || []).slice(0, 5).map((v) => `• ${v.title} (${Number(v.views || 0).toLocaleString('en-US')} مشاهدة)`).join('\n');
      actionSummary = `🇪🇬 رادار ترندات مصر الحية الآن (AGT-02 مروان — Google Trends EG + YouTube Trending EG):\n\n🔍 ترندات بحث جوجل في مصر:\n${egGoogle || '• غير متاح حالياً'}\n\n📺 ترندات يوتيوب مصر الآن:\n${egYt || '• غير متاح حالياً'}`;
    } else {
      actionSummary = 'UNAVAILABLE: فشل سحب ترندات مصر الحية الآن (count=0) — ممنوع اختلاق أي ترند بديل.';
    }
  } else if (canExecute('render')) {
    // P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED: free-text chat NEVER dispatches creator_os_studio.yml
    // or mutates the Studio queue directly. Inspect D1 first and send an inline Founder confirmation card.
    const { prepareFounderStudioConfirmation } = await import("../../_omega-telegram-studio-control.js");
    const epMatch = String(userText || '').match(/\b(EP-[A-Za-z0-9_-]{4,64})\b/);
    const prep = await prepareFounderStudioConfirmation(db, env, {
      channelId,
      episodeId: epMatch ? epMatch[1] : '',
      actionType: 'dispatch_studio_render',
      publishYoutube: String(env?.ENABLE_LIVE_PUBLISHING || 'true').trim().toLowerCase() !== 'false',
      requestedByEmployeeId: 'AGT-10',
      reasonAr: 'طلب المؤسس عبر تليجرام تشغيل رندر ونشر الحلقة (محمي بزر التأكيد المباشر).',
      sendTelegram: true,
      fetchImpl: fetchImpl || fetch,
    });
    if (prep?.ok) {
      executedAction = `studio_confirmation_pending:${prep.action_id}:${prep.episode_id}`;
      executionState = 'PROPOSED';
      actionSummary = prep.summary_ar;
    } else {
      executedAction = `studio_confirmation_blocked:${prep?.code || 'PRECHECK_FAILED'}`;
      executionState = 'FAILED';
      actionSummary = `⛔ تعذر تجهيز بطاقة تأكيد الاستوديو: ${prep?.reason_ar || prep?.code || 'PRECHECK_FAILED'}`;
    }
  }

  if (command && executedAction && executionState !== 'PROPOSED') {
    executionState = /failed|studio_dispatch_http_|studio_confirmation_blocked/.test(executedAction) ? 'FAILED' : 'EXECUTED';
  }

  const [latestMtg, recentEps, history, ghRunsSummary] = await Promise.all(privateRead ? [] : [
    db.prepare('SELECT id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
    db.prepare('SELECT id, title_ar, ypp_score, ypp_verdict, publish_status, views_count, ctr_percent, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT sender_role, message_text, action_taken FROM creator_telegram_chat WHERE channel_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 12').bind(channelId).all().catch(() => ({ results: [] })),
    command === 'status' ? fetchLiveGitHubStudioRuns() : Promise.resolve(''),
  ]);

  const stripSig = (s) => String(s || '').replace(/\n*🧬\s*\[OMEGA[^\]]*\]/gi, '').trim();
  const chatContext = [...(history?.results || [])].reverse().map((m) => `${m.sender_role === 'founder' ? 'محمود' : 'الفريق'}: ${stripSig(m.message_text)}`).join('\n');
  const epsList = (recentEps?.results || []).map((e) => `• [${String(e.created_at || '').slice(0, 10) || 'تاريخ غير مسجل'}] ${e.id}: ${e.title_ar} (YPP ${e.ypp_score}/100 • ${e.publish_status})`).join('\n') || 'لا توجد حلقات في السجل المتاح.';
  const charsList = channelId === 'zozo_crew' ? (bible.characters || []).map((c) => `${c.name_ar} (${c.locked_voice})`).join('، ') : '';

  const prevAgentRow = (history?.results || []).find((m) => m.sender_role === 'agent_gm' && /^AGT-\d{2}/.test(String(m.action_taken || '')));
  const recentEmployeeId = prevAgentRow ? String(prevAgentRow.action_taken).slice(0, 6) : null;
  // Exact, authenticated commands have their own operational owner. A
  // conversational handoff or prior speaker must not relabel a trend report.
  const specialist = canExecute('trends') ? buildCanonicalSpecialist('AGT-02')
    : lockedEmployeeId ? buildCanonicalSpecialist(lockedEmployeeId)
      : routeQuestionToResponsibleEmployee(userText, { recentEmployeeId });

  const execAuthorized = Boolean((founderExecutiveAuthorized || trustedOperator) && !liveActState.kill_switch_active);
  if (privateRead && !actionSummary) {
    const simpleAns = getSimpleTelegramAnswer(userText, specialist, ch);
    // Keep zero-latency greeting & saved subscriber count replies even for executive sessions (0 LLM calls).
    if (simpleAns) actionSummary = simpleAns;
  }
  const identity = `معاك ${specialist.name_ar} (${specialist.id})`;
  let reply = '';
  let modelMetadata = { model: null, provider: null };
  let llmCalls = 0;
  let omegaTraceRes = null;
  const isOmegaModeActive = [OMEGA_OPERATING_MODES.LIVE_CANARY, OMEGA_OPERATING_MODES.LIVE_ADAPTIVE].includes(liveActState.operating_mode);
  const hasScopedLiveContext = !isChannelPaused && evaluateChannelControlScope(liveActState, { channelId }).drives_live;

  // Retrieve real channel-isolated OMEGA knowledge, SYNAPSE experiences, and FRACTAL skills for live LLM grounding
  let omegaLiveContextAr = '';
  let retrievedKnwIds = [];
  let retrievedMemoryIds = [];
  let retrievedSkillIds = [];
  let activeMods = [];
  const capRead = (promise, ms = 6000) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);
  const prefetchOmegaPromise = (hasScopedLiveContext && db && !actionSummary && freshInput)
    ? Promise.all([
        capRead(retrieveInstitutionalKnowledge(db, { channelId, employeeId: specialist.id, queryAr: userText, topK: 2, includeCompanyWide: false }).catch(() => []), 5000),
        capRead(readTrustedSynapseScope(db, { env, channelId, employeeId: specialist.id }), 5000),
        capRead(listVerifiedFractalSkills(db, { env, channelId, limit: 3 }), 5000),
      ])
    : null;
  if (prefetchOmegaPromise && !privateRead) {
    const [knowledge, synapse, skills] = await prefetchOmegaPromise;
    const relevant = (rows, format) => (rows || []).filter(row => {
      const text = format(row);
      return !detectCrossChannelContamination(channelId, text).contaminated
        && rankTelegramContext(userText, [text], 1, 280).length > 0;
    }).slice(0, 2);
    const kList = (knowledge || []).filter(k => !detectCrossChannelContamination(channelId, k.title_ar + ' ' + k.content_ar).contaminated);
    const sList = relevant(synapse?.experiences || [], row => row.compressed_summary_ar);
    const fList = relevant(skills || [], row => row.title_ar);
    retrievedKnwIds = [...kList.map((k) => k.id), ...sList.map((s) => s.id)];
    retrievedSkillIds = fList.map((f) => f.id);

    // Ordinary discussion cannot launch a collaboration.
    activeMods = [
      'omega_foundation',
      ...(execAuthorized ? ['executive_tools'] : []),
      ...(kList.length ? ['collective_brain'] : []),
      ...(sList.length ? ['synapse'] : []),
      ...(fList.length ? ['fractal'] : []),
    ];
    if (kList.length || sList.length || fList.length) {
      omegaLiveContextAr = [
        `\n=== سياق OMEGA + SYNAPSE + FRACTAL الحقيقي المعزول لهذه القناة فقط ===`,
        kList.length ? `• معارف مؤسسية: ${kList.map((k) => `${k.title_ar}: ${String(k.content_ar || '').slice(0, 160)}`).join(' | ')}` : '',
        sList.length ? `• خبرات SYNAPSE: ${sList.map((s) => s.compressed_summary_ar).join(' | ')}` : '',
        fList.length ? `• مهارات FRACTAL: ${fList.map((f) => f.title_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
  }

  let fallbackReason = null;
  let synthesisRecoveryTelemetry = null;
  let executionKind = actionSummary ? 'DETERMINISTIC_EXECUTION' : 'UNKNOWN';
  if (actionSummary) {
    modelMetadata = { model: command ? null : 'deterministic_tool', provider: 'deterministic' };
    reply = actionSummary;
  } else {
    // Never run schema seeds or count a memory as applied just because it
    // was retrieved. Private memory is scoped to the speaker and channel.
    let prompt = resume?.prompt;
    if (privateRead && freshInput) {
      const { production: asksEpisodes, council: asksCouncil } = classifyOperationalContext(userText);
      const [omegaTriplet, memory, turns, work, episode, council, councilRun, empProfile, liveShift] = await Promise.all([
        prefetchOmegaPromise || Promise.resolve([[], null, []]),
        db.prepare(`SELECT id, title_ar || ' ' || lesson_ar text FROM creator_agent_memory
          WHERE channel_id=? AND agent_id IN (?, 'ALL', 'FOUNDER') AND importance>0
          AND COALESCE(memory_type,'') NOT LIKE 'quarantined%'
          ORDER BY importance DESC, updated_at DESC LIMIT 40`).bind(channelId, specialist.id).all().catch(() => null),
        db.prepare(`SELECT sender_role, message_text FROM omega_telegram_conversations
          WHERE chat_id=? AND channel_id=? AND employee_id=? AND correlation_id<>?
          ORDER BY created_at DESC, rowid DESC LIMIT 12`)
          .bind(String(telegramChatId), channelId, specialist.id, telegramExecutive.correlation_id).all().catch(() => null),
        db.prepare(`SELECT json_extract(checkpoint_json,'$.task_ar') task,
          json_extract(checkpoint_json,'$.artifact.text_ar') output FROM omega_tasks
          WHERE channel_id=? AND task_type='COUNCIL_ASSIGNMENT' AND status='COMPLETED'
            AND json_extract(checkpoint_json,'$.owner_role_id')=?
            AND json_extract(checkpoint_json,'$.artifact.employee_id')=?
            AND json_extract(checkpoint_json,'$.artifact.receipt.response_id') IS NOT NULL
          ORDER BY updated_at DESC LIMIT 8`).bind(channelId, specialist.id, specialist.id).all().catch(() => null),
        asksEpisodes ? db.prepare(`SELECT id, title_ar, publish_status, created_at,
          CASE WHEN json_valid(script_json) THEN json_extract(script_json,'$.scheduled_publish_at') END script_plan_at
          FROM creator_episodes WHERE channel_id=? ORDER BY created_at DESC LIMIT 1`)
          .bind(channelId).first().catch(() => null) : null,
        asksCouncil ? db.prepare(`SELECT id, meeting_date, meeting_slot,
          json_extract(decision_json,'$.studio_state') studio_state,
          json_extract(decision_json,'$.production_plan_approved') production_plan_approved,
          json_extract(decision_json,'$.today_primary_slot.topic_ar') primary_topic,
          json_extract(decision_json,'$.today_secondary_slot.topic_ar') secondary_topic
          FROM creator_meetings WHERE channel_id=? ORDER BY meeting_date DESC, created_at DESC LIMIT 1`)
          .bind(channelId).first().catch(() => null) : null,
        asksCouncil ? db.prepare(`SELECT status, updated_at, json_extract(response_json,'$.status') result_code
          FROM omega_idempotency_keys WHERE channel_id=? AND idempotency_key=?`)
          .bind(channelId, 'council-public:' + channelId + ':' + cairo.date).first().catch(() => null) : null,
        capRead(loadEmployeeKnowledgeProfile(db, { channelId, employeeId: specialist.id }).catch(() => null), 6000),
        (specialist.id === 'AGT-10' || ((execAuthorized || resume?.noticeTrace) && /(?:ورد[يى]|مهام|مهم[هة]|تعطيل|مؤسس|إنتاج|انتاج|تفويض|قرار|عمل|[شس]غل|حالة|حال[ةه]|مجلس|فيديو|حلق|نشر|مشكله|مشكلة|اخبار|أخبار|وضع|حصة|حصه|كوتا|ميزاني|جيت|github|workday|shift|production|hold|audit)/iu.test(userText)))
          ? capRead(readTelegramShift(env, channelId, cairo.date).catch(() => null), 6000) : null,
      ]);
      if (prefetchOmegaPromise) {
        const [knowledge, synapse, skills] = omegaTriplet || [[], null, []];
        const relevantMeta = (rows, format) => (rows || []).filter(row => {
          const text = format(row);
          return !detectCrossChannelContamination(channelId, text).contaminated
            && rankTelegramContext(userText, [text], 1, 280).length > 0;
        }).slice(0, 2);
        const kList = (knowledge || []).filter(k => !detectCrossChannelContamination(channelId, k.title_ar + ' ' + k.content_ar).contaminated);
        const sList = relevantMeta(synapse?.experiences || [], row => row.compressed_summary_ar);
        const fList = relevantMeta(skills || [], row => row.title_ar);
        retrievedKnwIds = [...kList.map((k) => k.id), ...sList.map((s) => s.id)];
        retrievedSkillIds = fList.map((f) => f.id);
        activeMods = [
          'omega_foundation',
          ...(execAuthorized ? ['executive_tools'] : []),
          ...(kList.length ? ['collective_brain'] : []),
          ...(sList.length ? ['synapse'] : []),
          ...(fList.length ? ['fractal'] : []),
        ];
        if (kList.length || sList.length || fList.length) {
          omegaLiveContextAr = [
            `\n=== سياق OMEGA + SYNAPSE + FRACTAL الحقيقي المعزول لهذه القناة فقط ===`,
            kList.length ? `• معارف مؤسسية: ${kList.map((k) => `${k.title_ar}: ${String(k.content_ar || '').slice(0, 160)}`).join(' | ')}` : '',
            sList.length ? `• خبرات SYNAPSE: ${sList.map((s) => s.compressed_summary_ar).join(' | ')}` : '',
            fList.length ? `• مهارات FRACTAL: ${fList.map((f) => f.title_ar).join(' | ')}` : '',
          ].filter(Boolean).join('\n');
        }
      }
      const relevant = (rows, limit, cap, recent) => rankTelegramContext(userText,
        rows.filter(text => text && !detectCrossChannelContamination(channelId, text).contaminated), limit, cap, recent);
      const workRows = (work?.results || []).map(({task, output}) => [task, output].filter(Boolean).join(' '));
      const asksPriorWork = /(?:عملت|انجزت|اشتغلت|شغلك|تكليفك|قرارك|اخترت)/u.test(normalizeTelegramWords(userText));
      const turnRows = (turns?.results || []).map(row => (row.sender_role === 'founder' ? 'محمود: ' : 'ردك: ') + stripSig(row.message_text));
      const cleanMemRows = (memory?.results || []).filter(row => row?.text && !detectCrossChannelContamination(channelId, row.text).contaminated);
      const selectedMemTexts = relevant(cleanMemRows.map(row => row.text), 2, 280, 1);
      retrievedMemoryIds = cleanMemRows
        .filter(row => selectedMemTexts.some(txt => row.text.startsWith(txt.slice(0, 40))))
        .map(row => row.id)
        .filter(Boolean);
      if (empProfile?.available && Array.isArray(empProfile.acquired_lessons)) {
        for (const l of empProfile.acquired_lessons.slice(0, 2)) {
          if (l?.id && !retrievedMemoryIds.includes('mem:'+l.id)) retrievedMemoryIds.push('mem:'+l.id);
        }
      }
      const archDigest = buildCompactArchitectureDigest(env);
      if (!retrievedKnwIds.includes(`arch:${ARCHITECTURE_KNOWLEDGE_ID}`)) {
        retrievedKnwIds = [`arch:${ARCHITECTURE_KNOWLEDGE_ID}`, ...retrievedKnwIds];
      }
      const summonedCollaborators = Array.isArray(telegramExecutive?.collaborator_agents) && telegramExecutive.collaborator_agents.length
        ? `المؤسس استدعى معك في هذه الرسالة الزملاء (${telegramExecutive.collaborator_agents.map((c) => `${c.name_ar} (${c.id})`).join(' و ')}) — افهم المطلوب بدقة واستدعِهم فعلياً عبر أداة delegate_specialist_subtask (وضع investigate أو critique حسب المطلوب) ثم قدّم الرد الموحّد للمؤسس مباشرة بدون طلب توضيح روتيني.`
        : undefined;
      prompt = buildPrivateTelegramPrompt({ channel: ch, channelId, specialist, userText, founderExecutiveAuthorized: execAuthorized, cairo, context: {
        architecture_knowledge: archDigest,
        summoned_collaborators_ar: summonedCollaborators,
        live_shift: liveShift || undefined,
        recent: relevant(turnRows, 3, 200, 2),
        memory: selectedMemTexts,
        work: relevant(workRows, 2, 260, asksPriorWork ? 1 : 0),
        knowledge: omegaLiveContextAr.slice(0, 420),
        employee_knowledge_profile: empProfile?.available ? {
          has_new_discoveries: empProfile.has_new_discoveries,
          no_discovery_truth_ar: empProfile.no_discovery_truth_ar,
          current_plans_and_reasons: empProfile.current_plans_and_reasons.slice(0, 2),
          unresolved_problems: empProfile.unresolved_problems.slice(0, 2),
          acquired_lessons: empProfile.acquired_lessons.slice(0, 2).map((m) => m.lesson_ar),
          discoveries: empProfile.discoveries.slice(0, 2).map((d) => d.title_ar),
          validated_hypotheses: empProfile.validated_hypotheses.slice(0, 2).map((h) => h.hypothesis_ar),
          rejected_hypotheses: empProfile.rejected_hypotheses.slice(0, 2).map((h) => h.hypothesis_ar),
          skills_and_tools: empProfile.skills_and_tools.slice(0, 2).map((s) => s.title_ar),
          synapse_received: empProfile.synapse_received_from_colleagues.slice(0, 2).map((s) => `${s.from_agent_id}:${(s.transfer_summary_ar || '').slice(0, 90)}`),
          synapse_shared: empProfile.synapse_shared_with_colleagues.slice(0, 2).map((s) => `${s.to_agent_id}:${(s.transfer_summary_ar || '').slice(0, 90)}`),
        } : undefined,
        today_council_attempt: councilRun || undefined,
        planned_dispatches: (asksCouncil || asksEpisodes) && !isChannelPaused && !liveActState.kill_switch_active
          ? getPlannedOperationalWindows().filter(item => asksCouncil && item.workflow.includes('morning') || asksEpisodes && item.workflow.includes('studio'))
          : undefined,
        latest_episode: episode && !detectCrossChannelContamination(channelId, episode.title_ar).contaminated ? episode : undefined,
        latest_council: council && !detectCrossChannelContamination(channelId, [council.primary_topic, council.secondary_topic].join(" ")).contaminated ? council : undefined,
      }});
    } else if (!resume) {
      agentMemory = await loadAgentMemoryContext(db, { channelId, limit: 10, queryAr: userText });
      retrievedMemoryIds = [...(agentMemory?.direction_layer || []), ...(agentMemory?.items || [])]
        .map((m) => m?.id)
        .filter((id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx)
        .slice(0, 8);
      prompt = buildGroundedTelegramSystemPrompt({
        ch, cairo, charsList, agentMemory: { formatted_ar: trimLeafTextCleanly(agentMemory?.formatted_ar || '', 1400) },
        epsList, latestMtg, ghRunsSummary, chatContext: chatContext.slice(-2200),
        executedAction, actionSummary, executionState, userText, specialist,
      }) + (execAuthorized
        ? `\nالأدوات التنفيذية المعتمدة المتاحة لك الآن:\n${describeExecutiveToolCatalogForPrompt({ isChannelPaused })}\nلأداة: {"intent":"USE_TOOL","tool_calls":[{"tool":"<name>","args":{}}]}. للرد النهائي: {"intent":"DIRECT_ANSWER|EXECUTED|TASK_CREATED|DISCUSS|QUESTION|PROPOSE","answer":"..."} بالمصري.`
        : '\nReturn JSON with intent (DISCUSS, QUESTION, SIMULATE or PROPOSE) and answer in Egyptian Arabic.');
    }

    if (resume && !freshInput) {
      retrievedKnwIds = Array.isArray(resume.knowledge) ? resume.knowledge : [];
      retrievedMemoryIds = Array.isArray(resume.memories) ? resume.memories : [];
      retrievedSkillIds = Array.isArray(resume.skills) ? resume.skills : [];
      activeMods = Array.isArray(resume.modules) ? resume.modules : [];
    }
    const reqStartMs = Date.now();
    const corr = telegramExecutive?.correlation_id;
    const canDefer = privateRead && !resume && corr && channelId === 'tamanina_space'
      && configuredPrivateFounderChat(env) === telegramChatId && !liveActState.kill_switch_active;
    const defer = (reason, initialCalls, initialTools = []) => deferPrivateReply(env, {
      prompt, channelId, corr, employee: specialist.id, knowledge: retrievedKnwIds,
      memories: retrievedMemoryIds,
      skills: retrievedSkillIds, modules: activeMods, initialCalls,
      initialTools,
      founderExecutiveAuthorized: execAuthorized,
    }, reason);
    // Hand off before inference. waitUntil is only for the short dispatch,
    // never for an in-flight model request. An ambiguous dispatch stays fenced.
    if (canDefer && !telegramExecutive?.hosted && env.GITHUB_DISPATCH_TOKEN && onReasoningReady) {
      const queued = await defer('CLOUD_REASONING_REQUEST', 0);
      return { accepted: Boolean(queued), pending: true };
    }
    if (canDefer && (userText.length > 650 || /(?:تحليل متعمق|فكر بعمق|بالتفصيل خطوة بخطوة)/u.test(userText))
        && await defer('LONG_REASONING_REQUEST', 0)) return { accepted:true, pending:true };
    if (privateRead && !resume && onReasoningReady) {
      const saved = await db.prepare(`SELECT id FROM omega_telegram_conversations
        WHERE correlation_id=? AND chat_id=? AND channel_id=? AND employee_id=? AND sender_role='founder'
        AND message_text=?`).bind(telegramExecutive.correlation_id,String(telegramChatId),channelId,specialist.id,userText).first();
      if (saved?.id) onReasoningReady();
    } else onReasoningReady?.();
    const baseCorr = resume ? `${corr || createCorrelationId('OMG-TG')}:resume:${resume.attempt}` : (corr || createCorrelationId('OMG-TG'));
    let inference;
    let answer = null;
    let executedTools = [];
    let completedSubtasks = Array.isArray(resume?.completedSubtasks) ? [...resume.completedSubtasks] : [];
    let createdTaskIds = [];
    let createdExperimentIds = [];
    if (liveActState.kill_switch_active || resume?.providerUnavailable) {
      inference = { calls: 0, reason: resume?.providerUnavailable ? 'GEMINI_COOLDOWN_EXCEEDS_REQUEST_WINDOW' : 'OMEGA_KILL_SWITCH_ACTIVE' };
    } else if (execAuthorized) {
      const invokeSpecialist = async ({ subtaskId, mode = 'investigate', targetEmployeeId, targetMeta, callerEmployeeId, objectiveAr, evidenceContextAr }) => {
        const specCorr = `${baseCorr}:sub:${subtaskId}`;
        let roleCtxSummary = '';
        try {
          const { buildRoleSpecificEmployeeContext } = await import("../../_omega-autonomous-institution.js");
          const rCtx = await buildRoleSpecificEmployeeContext(db, env, { channelId, employeeId: targetEmployeeId });
          roleCtxSummary = projectScopedContext(rCtx || {}, { maxChars: 1600, maxArrayItems: 4, maxLeafChars: 220 });
        } catch (_) {}
        const modeInstructionAr = mode === 'critique'
          ? 'دورك الآن هو النقد المستقل (Adversarial Critique): افحص المقترح أو التحليل الممرّر بعيون ناقدة، اكشف الثغرات والافتراضات غير الموثّقة والمخاطر، وحدّد هل توافق أم تعترض وما التعديل المطلوب.'
          : mode === 'compare'
            ? 'دورك الآن هو المقارنة الموضوعية بين مساهمات المتخصصين الممرّرة وترجيح الحل الأقوى بالأدلة الموثّقة.'
            : 'دورك الآن هو التحقيق المستقل والتشخيص العملي داخل اختصاصك بناءً على الأدلة الحقيقية فقط.';
        const specPrompt = [
          IMMUTABLE_HARD_RED_LINES_AR,
          `أنت ${targetMeta.name_ar} (${targetEmployeeId} — ${targetMeta.role_ar}) بقناة ${ch.name}.`,
          `تم تفويضك من ${specialist.name_ar} (${callerEmployeeId}) لإنجاز مهمة مستقلة داخل اختصاصك:`,
          modeInstructionAr,
          `المهمة: ${objectiveAr}`,
          evidenceContextAr ? `السياق والأدلة الممرّرة: ${evidenceContextAr}` : null,
          roleCtxSummary ? `السياق الحي الخاص بدورك من D1: ${roleCtxSummary}` : null,
          `أرجع JSON فقط بصيغة {"intent":"DIRECT_ANSWER","answer":"تحليلك وتوصيتك العملية بالمصري بناءً على الأدلة المتاحة فقط بدون اختلاق أرقام أو ادعاء نشر"}.`,
        ].filter(Boolean).join('\n');
        const specStartMs = Date.now();
        const specInf = await runTelegramReasoning(env, specPrompt, {
          channelId,
          employeeId: targetEmployeeId,
          userText: objectiveAr,
          correlationId: specCorr,
          deadline: resume?.expires,
          hosted: Boolean(resume || telegramExecutive?.hosted),
          fetchImpl,
        });
        if (!specInf || specInf.reason || !specInf.text) {
          return { ok: false, error: specInf?.reason || 'SPECIALIST_NO_RESPONSE' };
        }
        const specParsed = extractJsonSafe(specInf.text);
        const specAnswer = sanitizeOutgoingExecutiveReply(
          typeof specParsed?.answer === 'string' && specParsed.answer.trim()
            ? specParsed.answer
            : String(specInf.text || '').replace(/^```(?:json|markdown)?\s*/i, '').replace(/\s*```$/, '').trim()
        );
        if (!specAnswer || specAnswer.length < 10) {
          return { ok: false, error: 'SPECIALIST_EMPTY_ANSWER' };
        }
        const specCheck = validateGroundedExecutiveReply({
          body: specAnswer,
          channelId,
          isChannelPaused,
          specialistId: targetEmployeeId,
          allEmployeeIds: CREATOR_EMPLOYEE_IDS,
          executedTools: [{ tool: 'delegate_specialist_subtask', ok: true, created_task_id: subtaskId }],
          userText: objectiveAr,
        });
        if (!specCheck.ok) {
          return { ok: false, error: `SPECIALIST_UNVERIFIED_REPLY:${specCheck.failure_code}` };
        }
        const specTraceRes = await recordIntelligenceExecutionTrace(db, {
          employeeId: targetEmployeeId,
          channelId,
          correlationId: specCorr,
          activatedIntelligenceModules: ['executive_tools', 'specialist_delegation'],
          retrievedKnowledgeIds: [],
          evidenceReferences: [],
          actualModelAndProvider: {
            ...(specInf.metadata || {}),
            subtask_id: subtaskId,
            delegated_by: callerEmployeeId,
            cost_usd: 0,
            llm_invoked: true,
            execution_kind: 'LLM_EXECUTION',
          },
          originalDecision: { route: 'telegram_specialist_subtask', channel_id: channelId, subtask_id: subtaskId },
          finalDecision: {
            subtask_id: subtaskId,
            delegated_by: callerEmployeeId,
            execution_state: 'READ_ONLY',
            generated_reply_accepted: true,
            answer_preview_ar: specAnswer.slice(0, 260),
          },
          intelligenceChangedDecision: true,
          decisionActuallyExecuted: true,
          resourceConsumption: {
            llm_calls: Number(specInf.calls || 1),
            latency_ms: Math.max(0, Date.now() - specStartMs),
          },
          observedOutcome: 'VERIFIED_SPECIALIST_SUBTASK',
          activeProductionMode: effectiveOmegaMode,
        }).catch(() => null);
        const specTraceId = specTraceRes?.execution_id || null;
        return {
          ok: true,
          answer_ar: specAnswer,
          trace_id: specTraceId,
          response_id: specInf.metadata?.response_id || null,
          model: specInf.metadata?.model || null,
          provider: specInf.metadata?.provider || null,
        };
      };

      const loopRes = await runAutonomousExecutiveLoop(db, env, {
        basePrompt: prompt,
        channelId,
        employeeId: specialist.id,
        correlationId: baseCorr,
        founderAuthorized: true,
        isChannelPaused,
        toolImplOverrides,
        invokeSpecialist,
        delegationDepth: 0,
        ...(resume?.synthesisOnly ? { maxToolRounds: 0 } : (!resume && !telegramExecutive?.hosted ? { maxToolRounds: 1 } : { maxToolRounds: 3 })),
        initialTools: Array.isArray(resume?.initialTools) ? resume.initialTools : [],
        initialSubtasks: completedSubtasks,
        onStageCheckpoint: typeof resume?.onStageCheckpoint === 'function' ? resume.onStageCheckpoint : null,
        shouldDeferBeforeNextRound: (!resume && canDefer)
          ? ({ executedTools: doneTools }) => Array.isArray(doneTools) && doneTools.some((t) => t?.ok) && (Date.now() - reqStartMs) >= 42000
          : null,
        invokeModel: (turnPrompt, { round }) => runTelegramReasoning(env, turnPrompt, {
          channelId,
          employeeId: specialist.id,
          userText,
          correlationId: round === 0 ? baseCorr : `${baseCorr}:r${round}`,
          deadline: resume?.expires,
          hosted: Boolean(resume || telegramExecutive?.hosted),
          fetchImpl,
        }),
      });
      inference = loopRes.inference || { calls: 0, reason: 'EXECUTIVE_LOOP_NO_RESPONSE' };
      answer = loopRes.parsed;
      executedTools = loopRes.executed_tools || [];
      completedSubtasks = loopRes.completed_subtasks || completedSubtasks;
      createdTaskIds = loopRes.created_task_ids || [];
      createdExperimentIds = loopRes.created_experiment_ids || [];
      if (canDefer && loopRes.deferred_with_tools && await defer('INTERACTIVE_TOOL_SYNTHESIS_DEFERRED', inference.calls, executedTools)) {
        return { accepted: true, pending: true, deferred_with_tools: true };
      }
    } else {
      inference = await runTelegramReasoning(env, prompt, {
        channelId,
        employeeId: specialist.id,
        userText,
        correlationId: baseCorr,
        deadline: resume?.expires,
        hosted: Boolean(resume),
        fetchImpl,
      });
      answer = extractJsonSafe(inference.text);
    }
    if (canDefer && PRIVATE_RETRYABLE_REJECTION.has(inference.reason)
        && await defer(inference.reason, inference.calls, executedTools)) return { accepted:true, pending:true };
    if (resume?.canRetry && PRIVATE_RETRYABLE_REJECTION.has(inference.reason)) {
      // Keep verified tool & specialist results on the original checkpoint.
      // Subsequent synthesis must NEVER execute completed stages a second time.
      return { retry_reason: inference.reason, retryTools: executedTools, retrySubtasks: completedSubtasks };
    }
    // Bounded synthesis-only retry when tools/subtasks succeeded but model returned malformed/tool-only synthesis!
    const synthesisInvalid = !inference.reason && (!answer || !(execAuthorized ? EXECUTIVE_INTENTS : READ_ONLY_INTENTS).has(answer?.intent) || typeof answer?.answer !== 'string' || !answer.answer.trim());
    if (synthesisInvalid && (executedTools.length > 0 || completedSubtasks.length > 0)) {
      const priorSynthAttempts = Number(resume?.synthesisAttempts || 0);
      if (resume?.canRetry && priorSynthAttempts < 2) {
        return {
          retry_reason: 'SYNTHESIS_RETRY_REQUIRED',
          retryTools: executedTools,
          retrySubtasks: completedSubtasks,
          synthesisAttempts: priorSynthAttempts + 1,
        };
      }
    }
    if (executedTools.length > 0) {
      executedAction = executedTools.map((t) => `${t.tool}:${t.ok ? 'ok' : 'failed'}`).join(',');
      if (!activeMods.includes('executive_tools')) activeMods = [...activeMods, 'executive_tools'];
    }
    executionKind = inference.executionKind || (inference.reason ? 'BLOCKED' : 'LLM_EXECUTION');
    llmCalls = inference.calls;
    if (inference.metadata) modelMetadata = inference.metadata;
    const allowedIntents = execAuthorized ? EXECUTIVE_INTENTS : READ_ONLY_INTENTS;
    if (inference.reason) {
      const okToolsOnErr = executedTools.filter((t) => t?.ok);
      const willRetryInference = Boolean(resume?.canRetry && PRIVATE_RETRYABLE_REJECTION.has(inference.reason));
      if (resume && !willRetryInference && (okToolsOnErr.length > 0 || completedSubtasks.length > 0)) {
        const partialErr = buildVerifiedPartialDeliveryReply({
          specialistId: specialist.id,
          executedTools,
          completedSubtasks,
          unavailableTools: executedTools.filter((t) => t && !t.ok).map((t) => t.tool),
          failureCode: inference.reason,
          channelId,
        });
        intentMode = 'DIRECT_ANSWER';
        executionKind = 'PARTIAL_VERIFIED_DELIVERY';
        executionState = 'PARTIAL_EXECUTION';
        reply = sanitizeOutgoingExecutiveReply(partialErr.text);
        synthesisRecoveryTelemetry = { mode: 'VERIFIED_PARTIAL_DELIVERY', reason: inference.reason, attempts: 0 };
      } else {
        fallbackReason = inference.reason;
        reply = (inference.reason === 'CHANNEL_OR_LEDGER_UNAVAILABLE' && isChannelPaused)
          ? `قناة «${ch.name}» موقوفة حالياً (PAUSED) ومعزولة بالكامل — مفيش أي استدعاء لنموذج أو نشر عليها.`
          : inference.reason === 'GEMINI_COOLDOWN_EXCEEDS_REQUEST_WINDOW'
          ? 'الطلب اتحفظ، لكن Gemini لسه في فترة توقف أطول من مدة صلاحيته.'
          : inference.checkpointed && inference.checkpoint_id
          ? `مسار النموذج المجاني مش متاح دلوقتي. طلبك اتحفظ برقم (${inference.checkpoint_id})، لكن الاستئناف التلقائي للمحادثة لسه مش متاح.`
          : (llmCalls
              ? 'حاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد.'
              : 'مسار النموذج المجاني للمحادثة مش متاح دلوقتي. مفيش استدعاء لنموذج.');
      }
    } else if (!allowedIntents.has(answer?.intent) || typeof answer?.answer !== 'string' || !answer.answer.trim()) {
      const okTools = executedTools.filter((t) => t?.ok);
      if (okTools.length > 0 || completedSubtasks.length > 0) {
        const partialBuilt = buildVerifiedPartialDeliveryReply({
          specialistId: specialist.id,
          executedTools,
          completedSubtasks,
          unavailableTools: executedTools.filter((t) => t && !t.ok).map((t) => t.tool),
          failureCode: 'PROVIDER_RESPONSE_INVALID',
          channelId,
        });
        intentMode = 'DIRECT_ANSWER';
        executionKind = 'PARTIAL_VERIFIED_DELIVERY';
        executionState = 'PARTIAL_EXECUTION';
        reply = sanitizeOutgoingExecutiveReply(partialBuilt.text);
        synthesisRecoveryTelemetry = { mode: 'VERIFIED_PARTIAL_DELIVERY', reason: 'PROVIDER_RESPONSE_INVALID', attempts: 0 };
      } else {
        fallbackReason = 'PROVIDER_RESPONSE_INVALID';
        executionKind = 'BLOCKED';
        reply = 'مزوّد النموذج رجّع إجابة تعذّر التحقق منها.';
      }
    } else {
      const body = sanitizeOutgoingExecutiveReply(stripSig(answer.answer));
      let initialValidation = validateGroundedExecutiveReply({
        body,
        channelId,
        isChannelPaused,
        specialistId: specialist.id,
        allEmployeeIds: CREATOR_EMPLOYEE_IDS,
        executedTools,
        completedSubtasks,
        createdTaskIds,
        userText,
      });
      // Real OMG-TSK-* IDs injected via live_shift/history or nested tool payloads must NOT trigger false hallucinations;
      // verify ONLY exact IDs present in omega_tasks for THIS channelId (cross-channel or fabricated IDs remain blocked!).
      if (!initialValidation.ok && db && initialValidation.unsupported_claims?.some((c) => c?.code === 'UNVERIFIED_TASK_ID_MENTION')) {
        const suspectIds = [...new Set(
          initialValidation.unsupported_claims
            .filter((c) => c?.code === 'UNVERIFIED_TASK_ID_MENTION')
            .flatMap((c) => (Array.isArray(c.offending_tokens) ? c.offending_tokens : []))
            .filter((id) => /^OMG-TSK-[A-Z0-9][A-Z0-9_-]{1,80}$/.test(String(id || '')))
        )].slice(0, 20);
        if (suspectIds.length > 0) {
          const placeholders = suspectIds.map(() => '?').join(',');
          const rows = await db.prepare(
            `SELECT id FROM omega_tasks WHERE channel_id = ? AND id IN (${placeholders})`
          ).bind(channelId, ...suspectIds).all().catch(() => null);
          const verifiedExistingTaskIds = (rows?.results || []).map((r) => r?.id).filter(Boolean);
          if (verifiedExistingTaskIds.length > 0) {
            initialValidation = validateGroundedExecutiveReply({
              body,
              channelId,
              isChannelPaused,
              specialistId: specialist.id,
              allEmployeeIds: CREATOR_EMPLOYEE_IDS,
              executedTools,
              completedSubtasks,
              createdTaskIds,
              verifiedExistingTaskIds,
              userText,
            });
          }
        }
      }
      if (!initialValidation.ok) {
        const readOnlyToolSet = new Set(
          Object.entries(EXECUTIVE_TOOL_REGISTRY)
            .filter(([, meta]) => meta?.mode === 'read_live')
            .map(([name]) => name)
        );
        const recovery = await recoverBlockedExecutiveSynthesis({
          initialValidation,
          initialBody: body,
          channelId,
          isChannelPaused,
          specialistId: specialist.id,
          allEmployeeIds: CREATOR_EMPLOYEE_IDS,
          userText,
          executedTools,
          completedSubtasks,
          createdTaskIds,
          allowedReadTools: readOnlyToolSet,
          maxRetries: 2,
          deadlineMs: Number.isFinite(Number(resume?.expires)) ? Number(resume.expires) : null,
          sanitizeReply: (txt) => sanitizeOutgoingExecutiveReply(stripSig(txt)),
          onStageCheckpoint: typeof resume?.onStageCheckpoint === 'function' ? resume.onStageCheckpoint : null,
          checkAlreadyDelivered: async () => {
            if (!db || !telegramExecutive?.correlation_id) return { delivered: false };
            const prev = await db.prepare(
              `SELECT execution_id, json_extract(actual_model_and_provider_json,'$.delivery.message_id') AS msg_id
                 FROM omega_execution_traces
                WHERE correlation_id = ?
                  AND (json_extract(final_decision_json,'$.generated_reply_accepted') = 1
                       OR json_extract(actual_model_and_provider_json,'$.execution_kind') = 'PARTIAL_VERIFIED_DELIVERY')
                  AND json_extract(actual_model_and_provider_json,'$.delivery.status') = 'SENT_VERIFIED'
                LIMIT 1`
            ).bind(telegramExecutive.correlation_id).first().catch(() => null);
            return prev ? { delivered: true, trace_id: prev.execution_id, message_id: prev.msg_id } : { delivered: false };
          },
          retrieveEvidenceTool: execAuthorized
            ? (toolName) => executeAuthorizedExecutiveTool(db, env, {
                toolName,
                args: {},
                channelId,
                employeeId: specialist.id,
                correlationId: telegramExecutive?.correlation_id || createCorrelationId('OMG-TG-REC'),
                founderAuthorized: true,
                isChannelPaused,
                toolImplOverrides,
              })
            : null,
          invokeRegenerate: async (correctionPrompt, { attempt, plainText }) => {
            const regenInf = await runTelegramReasoning(env, correctionPrompt, {
              channelId,
              employeeId: specialist.id,
              userText,
              correlationId: `${telegramExecutive?.correlation_id || createCorrelationId('OMG-TG-REC')}:srec${attempt}`,
              deadline: resume?.expires,
              hosted: Boolean(resume || telegramExecutive?.hosted),
              fetchImpl,
            });
            if (!regenInf || regenInf.reason || !regenInf.text) return regenInf;
            const parsedRegen = extractJsonSafe(regenInf.text);
            const extractedAns = (typeof parsedRegen?.answer === 'string' && parsedRegen.answer.trim())
              ? parsedRegen.answer
              : (plainText ? regenInf.text : '');
            return {
              ...regenInf,
              intent: allowedIntents.has(parsedRegen?.intent) ? parsedRegen.intent : 'DIRECT_ANSWER',
              answer: extractedAns,
            };
          },
        });
        llmCalls += Number(recovery.regen_calls || 0);
        if (recovery.metadata) modelMetadata = recovery.metadata;
        executedTools = recovery.executed_tools || executedTools;
        completedSubtasks = recovery.completed_subtasks || completedSubtasks;
        synthesisRecoveryTelemetry = {
          mode: recovery.mode,
          attempts: recovery.attempts,
          retrieved_evidence_tools: recovery.retrieved_evidence_tools,
          unavailable_tools: recovery.unavailable_tools,
          rejection_history: recovery.rejection_history,
          duplicate_prevented: Boolean(recovery.duplicate_prevented),
        };
        if (recovery.duplicate_prevented) {
          return {
            duplicate_prevented: true,
            trace_id: recovery.existing_trace_id,
            model_verified: true,
            notice_suppressed: true,
          };
        }
        if (recovery.recovered && recovery.reply) {
          intentMode = recovery.intent || 'DIRECT_ANSWER';
          reply = recovery.reply;
          if (recovery.mode === 'VERIFIED_PARTIAL_DELIVERY') {
            executionKind = 'PARTIAL_VERIFIED_DELIVERY';
            executionState = 'PARTIAL_EXECUTION';
          }
        } else {
          fallbackReason = recovery.fallback_reason || initialValidation.primary_reason || 'UNVERIFIED_MODEL_REPLY';
          executionKind = 'BLOCKED';
          reply = 'وصلت إجابة من النموذج، ووقفت إرسالها عشان فيها بيانات أو ادعاء مش متحقق.';
        }
      } else {
        intentMode = answer.intent;
        reply = body;
      }
    }
    // Fail-closed executionState (Section 11): distinguish READ_ONLY vs PROPOSED vs EXECUTED vs VERIFIED vs BLOCKED!
    const taskCreateAttempts = executedTools.filter((t) => t.tool === 'create_durable_executive_task');
    const failedTaskCreate = taskCreateAttempts.some((t) => !t.ok || !t.created_task_id);
    executionState = executionKind === 'PARTIAL_VERIFIED_DELIVERY'
      ? 'PARTIAL_EXECUTION'
      : resolveHonestExecutionState({
          fallbackReason,
          executedTools,
          intentMode,
          createdTaskIds,
          failedTaskCreate,
          execAuthorized,
          defaultState: executionState,
        });
    if (executedTools.length > 0) {
      modelMetadata = {
        ...modelMetadata,
        tools_executed: executedTools.map((t) => ({ tool: t.tool, ok: t.ok, domain: t.domain, layer: t.layer, created_task_id: t.created_task_id, experiment_id: t.experiment_id })),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }
  }

  const allRetrievedKnowledgeIds = [...new Set([...retrievedKnwIds, ...retrievedMemoryIds])];
  const observedOutcome = fallbackReason
    ? `DEGRADED:${fallbackReason}`
    : (modelMetadata.tools_executed?.length
        ? 'EXECUTIVE_TOOLS_EXECUTED'
        : (actionSummary ? 'DETERMINISTIC_RESULT_PREPARED' : 'MODEL_REPLY_PREPARED'));
  const generatedReplyAccepted = Boolean(!fallbackReason && !actionSummary && modelMetadata.provider_returned);
  reply = `${identity}\n${reply}`;
  if (db && (isOmegaModeActive || privateRead || !actionSummary)) {
    const coreModulesUsed = !fallbackReason && !actionSummary ? activeMods : [];
    omegaTraceRes = await recordIntelligenceExecutionTrace(db, {
      employeeId: specialist.id,
      correlationId: telegramExecutive?.correlation_id,
      activatedIntelligenceModules: coreModulesUsed,
      actualModelAndProvider: { ...modelMetadata, llm_invoked: llmCalls > 0, execution_kind: executionKind },
      retrievedKnowledgeIds: allRetrievedKnowledgeIds,
      evidenceReferences: [...allRetrievedKnowledgeIds, ...retrievedSkillIds],
      originalDecision: { route: 'telegram', channel_id: channelId },
      finalDecision: { employee: specialist.id, channel_id: channelId, intent_mode: intentMode, execution_state: executionState, action: executedAction || null, tools_executed: modelMetadata.tools_executed || [], created_task_ids: modelMetadata.created_task_ids || [], checkpoint: fallbackReason && !actionSummary ? 'AWAITING_QUALIFIED_REASONING' : null, generated_reply_accepted: generatedReplyAccepted, retrieved_skill_ids: retrievedSkillIds, ...(synthesisRecoveryTelemetry ? { synthesis_recovery: synthesisRecoveryTelemetry } : {}) },
      intelligenceChangedDecision: Boolean(modelMetadata.tools_executed?.length),
      decisionActuallyExecuted: Boolean(!fallbackReason && ((command !== null && executedAction && executionState !== 'FAILED') || (Array.isArray(modelMetadata.tools_executed) && modelMetadata.tools_executed.some((t) => t.ok)))),
      resourceConsumption: {
        llm_calls: llmCalls,
        latency_ms: Math.max(0, Date.now() - msgExecStartMs),
      },
      observedOutcome,
      activeProductionMode: effectiveOmegaMode,
      fallbackReason,
      channelId,
    }).catch(() => null);
    if (!omegaTraceRes?.execution_id && !fallbackReason && !actionSummary) {
      reply = `${identity}\nوصل رد من النموذج، لكن تعذّر تسجيل مصدره، فالإجابة مش متاحة دلوقتي.`;
    }
    if (isOmegaModeActive && omegaTraceRes?.execution_id) {
      const omegaSigLine = buildVerifiedRuntimeIntelligenceSignature({
        operatingMode: effectiveOmegaMode,
        traceId: omegaTraceRes.execution_id,
        provenanceClass: fallbackReason ? 'BLOCKED' : omegaTraceRes.provenance_class,
        modelUsed: modelMetadata.model || (llmCalls ? 'no_verified_model' : 'no_llm'),
        employeeId: specialist.id,
        employeeNameAr: specialist.name_ar,
        channelId,
        channelStatus: isChannelPaused ? 'PAUSED' : 'ACTIVE',
        executionState,
        modules: coreModulesUsed,
      });
      reply = `${reply}\n\n${omegaSigLine}`;
    }
  }

  const deterministicAccepted = Boolean(actionSummary && !fallbackReason && executionKind === 'DETERMINISTIC_EXECUTION');
  if (resume?.noticeTrace && !generatedReplyAccepted && !deterministicAccepted) {
    return {trace_id:omegaTraceRes?.execution_id,model_verified:false,notice_suppressed:true};
  }
  const replyCompletedCairoIso = cairoNow().iso;
  if (telegramExecutive && telegramChatId) {
    await db.prepare(
      `INSERT INTO omega_telegram_conversations
       (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
       VALUES (?, ?, ?, ?, 'employee', ?, ?, ?, ?)`
    ).bind(uid('OMG-TGC'), String(telegramChatId), channelId, specialist.id, intentMode,
      stripSig(reply), telegramExecutive.correlation_id, replyCompletedCairoIso).run().catch(() => {});
  }
  await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'agent_gm', reply, `${specialist.id}:${executedAction || 'chat'}`, replyCompletedCairoIso).run();

  let tgDelivery = null;
  if (telegramChatId) {
    const founderDelivery = privateRead && telegramChatId === configuredPrivateFounderChat(env);
    // Deliver FULL reply via Markdown-safe 3800-char chunking with intact provenance footer on final chunk (never hard-slice!)
    tgDelivery = founderDelivery ? await sendPrivateFounderAcceptanceReport(env, reply)
      : await sendTelegramReply(env, telegramChatId, reply);
    if (founderDelivery && omegaTraceRes?.execution_id) {
      await db.prepare(`UPDATE omega_execution_traces SET
        actual_model_and_provider_json=json_patch(actual_model_and_provider_json, ?)
        WHERE execution_id=? AND channel_id=? AND correlation_id=?`)
        .bind(JSON.stringify({ delivery: tgDelivery }), omegaTraceRes.execution_id, channelId, telegramExecutive.correlation_id)
        .run().catch(() => null);
    }
  }

  const modelVerified = Boolean(
    generatedReplyAccepted
    && omegaTraceRes?.execution_id
    && !['BLOCKED', 'UNKNOWN', 'UNQUALIFIED_MODEL'].includes(String(executionKind || '').toUpperCase())
    && modelMetadata.provider
    && modelMetadata.model
    && /^[A-Za-z0-9_.:-]{6,128}$/.test(String(modelMetadata.response_id || ''))
  );
  return {
    agent: `${specialist.id} ${specialist.name_ar} (${specialist.role_ar})`,
    employee_id: specialist.id,
    employee_name_ar: specialist.name_ar,
    specialist_id: specialist.id,
    channel_id: channelId,
    action_taken: executedAction || null,
    intent_mode: intentMode,
    execution_state: executionState,
    execution_kind: executionKind,
    observed_outcome: observedOutcome,
    trace_id: omegaTraceRes?.execution_id || null,
    provider: modelMetadata.provider || null,
    model: modelMetadata.model || null,
    response_id: modelMetadata.response_id || null,
    fallback_reason: fallbackReason || null,
    failover_triggered: Boolean(modelMetadata.failover_triggered),
    failover_reason: modelMetadata.failover_reason || null,
    usage: modelMetadata.usage || null,
    cost_usd: modelMetadata.provider_returned ? Number(modelMetadata.cost_usd ?? modelMetadata.usage?.cost_usd ?? 0) : null,
    latency_ms: modelMetadata.latency_ms ?? null,
    retrieved_knowledge_ids: allRetrievedKnowledgeIds,
    retrieved_memory_ids: retrievedMemoryIds,
    retrieved_skill_ids: retrievedSkillIds,
    activated_modules: !fallbackReason && !actionSummary ? activeMods : [],
    executed_tools: modelMetadata.tools_executed || [],
    reply_ar: reply,
    telegram_delivery: tgDelivery,
    generated_reply_accepted: generatedReplyAccepted,
    model_verified: modelVerified,
  };
}

