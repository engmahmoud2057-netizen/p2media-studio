/**
 * P2Media Clean Architecture — Core Dual Reasoning & Checkpoint Resume Use Cases (Application)
 * ============================================================================================
 */

import { recordAuthorizedTransportReceipt, requestContext } from "../../_studio-transport.js";
import {
  APPROVED_DEEPSEEK_FLOOR_MODEL,
  APPROVED_GEMINI_CASCADE,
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
import { arenaWorkClass, freeProviderFallback } from "../../_omega-free-providers.js";
import {
  opensWeekPair,
  getQualifiedWorkersAiModels,
  WORKERS_AI_MODELS,
  executePinnedWorkersAiModel,
  executeWorkersAiArenaFallback,
} from "../../_omega-workers-ai.js";
import {
  cairoNow,
  callGeminiCreator,
  extractJsonSafe,
  getCanonicalEmployee,
  uid,
} from "../../_creator-core.js";
import {
  claimIdempotencyKey,
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  inspectPreviewIsolation,
  OMEGA_CONTRACT_POLICY,
  publishOmegaEvent,
  reconcileOmegaBudget,
  recordOmegaEvidence,
  releaseOmegaBudget,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import { getOmegaActivationState, evaluateChannelControlScope } from "../../_omega-live-orchestrator.js";
import {
  DEEPSEEK_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
  DUAL_FORBIDDEN_FALLBACK_PROVIDERS,
  isSandBaseSilverTier,
  matchesQualifiedGeminiModel,
  isDbAvailable,
  resolveTelegramFreeGeminiApiKey,
  isFounderAuthorizedSandBaseFallback,
  resolveDeepSeekProvider,
  shouldFastSkipDegradedSandBaseForStudio,
  utcDateKey,
  sharedPublicOperationsToken,
  sharedSandBaseOpsEnabled,
  STUDIO_FALLBACK_CAPABILITY_SET,
  computePaidProbeTimeoutMs,
} from "../../_domain/provider/dual-routing-policies.js";
import { PAID_GROK_MIN_WINDOW_MS, isPaidGrokEnabled, paidGrokLeadWindowMs } from "../../_domain/provider/paid-grok-policy.js";
import { parseQualifiedGeminiModels } from "../../_infrastructure/providers/provider-runtime-helpers.js";
import {
  reserveStudioGemini,
  ensureDualIntelligenceTables,
  sanitizeScopedReasoningContext,
  getProviderHealth,
  markProviderCooldown,
  clearProviderCooldown,
  reserveSharedPublicSandBase,
  checkpointReasoningTask,
  writeDualTrace,
} from "../../_infrastructure/d1/dual-state-and-quota-repository.js";
import {
  verifyDeepSeekFreeAvailability,
  callDeepSeekProvider,
} from "../../_infrastructure/providers/sandbase-gateway.js";
import { callBackupGeminiEmergency } from "../../_infrastructure/providers/gemini-emergency-and-arena-gateway.js";
import { callOpenRouterEmergency } from "../../_infrastructure/providers/openrouter-emergency-gateway.js";

export async function executeDualReasoning(db, env = {}, {
  prompt,
  systemPrompt = '',
  channelId = '',
  employeeId = 'AGT-10',
  capability = 'general_reasoning',
  maxTokens = 2048,
  temperature = 0.45,
  jsonMode = false,
  thinkingLevel = null,
  tools = null,
  toolChoice = null,
  preferredGeminiModels = null,
  correlationId = '',
  idempotencyKey = '',
  fetchImpl = null,
  endpointsFixture = null,
  reserveBudget = null, // { verifiedSpareQuota, spareQuotaRemaining, callCategory, productionReserveCalls, leaseId, expectedEpoch }
  checkpointOnDualFailure = true,
  allowOnPausedChannel = false,
  publicOperationsToken = null,
  publicCairoDate = null,
  resumedPublicCouncilPrimary = false,
  isMultimodal = false,
  isVision = false,
  isVisionSelfRepair = false,
  isForgePrSynthesis = false,
  isCouncilTieBreaker = false,
  routingTier = null,
  forceGeminiPrimary = false,
  judgesOthersWork = false, // a reviewer never runs on the writer's paid model
  orderName = '', // names one piece of work, so a late paid answer finds its way back to it
  acceptPaidText = null, // (text) => usable text, or null to go on with the free route
} = {}) {
  const t0 = Date.now();
  const corr = correlationId || createCorrelationId('dual');
  const traceId = uid('OMG-TRC');
  const canonEmp = getCanonicalEmployee(employeeId);
  const cleanChannel = String(channelId || '').trim() || 'company_wide';

  // 1) Preview isolation guard
  const previewGate = inspectPreviewIsolation(env);
  if (previewGate.unsafe_shared_preview) {
    return {
      ok: false,
      status: 'BLOCKED_UNSAFE_PREVIEW_ISOLATION',
      reason: 'Preview environment shares production resources without isolation',
      trace_id: traceId,
      correlation_id: corr,
    };
  }

  // 2) Sanitize & isolate channel context FIRST (throws on leaked creds or cross-channel markers)
  const cleanPrompt = sanitizeScopedReasoningContext(prompt, { channelId: cleanChannel === 'company_wide' ? '' : cleanChannel });
  const cleanSystem = systemPrompt
    ? sanitizeScopedReasoningContext(systemPrompt, { channelId: cleanChannel === 'company_wide' ? '' : cleanChannel, maxChars: 6000 })
    : null;
  const fullPrompt = cleanSystem?.text ? `${cleanSystem.text}\n\n${cleanPrompt.text}` : cleanPrompt.text;
  const policyEnforced = isCognitivePolicyEnforced(env);
  const geminiVisionOnly = isGeminiVisionOnlyPolicy(env);
  const routingPlan = selectComplexityRoutingTier({
    capability,
    prompt: fullPrompt,
    isMultimodal,
    isVision,
    isVisionSelfRepair,
    isForgePrSynthesis,
    isCouncilTieBreaker,
    explicitTier: routingTier,
    geminiVisionOnly,
  });
  const geminiVisionOnlyText = Boolean(geminiVisionOnly && routingPlan.allow_gemini_escalation === false);
  const complexityRouterActive = (isComplexityRouterEnabled(env) && !forceGeminiPrimary) || geminiVisionOnlyText;
  const effectiveThinking = (thinkingLevel && String(thinkingLevel).trim().toLowerCase() !== 'adaptive')
    ? String(thinkingLevel).trim().toLowerCase()
    : (policyEnforced || String(env?.P2MEDIA_COGNITIVE_REASONING_DEPTH || '').trim().toLowerCase() === 'adaptive' || String(thinkingLevel || '').trim().toLowerCase() === 'adaptive')
      ? selectAdaptiveReasoningDepth({ capability, prompt: fullPrompt, explicitThinkingLevel: null })
      : 'low';
  const effectiveGeminiModels = Array.isArray(preferredGeminiModels)
    ? (policyEnforced && preferredGeminiModels.length
        ? (() => {
            const approved = preferredGeminiModels.filter((m) => isApprovedProductionCognitiveModel(m));
            return approved.length ? approved : [...APPROVED_GEMINI_CASCADE];
          })()
        : preferredGeminiModels)
    : (policyEnforced ? [...APPROVED_GEMINI_CASCADE] : preferredGeminiModels);

  // 3) Control state (kill switch + paused channel enforcement)
  let ctrl = { kill_switch_active: false, operating_mode: 'LEGACY' };
  if (isDbAvailable(db)) {
    await ensureDualIntelligenceTables(db);
    ctrl = await getOmegaControlState(db);
    if (env.P2MEDIA_RUNTIME_ENV === 'production' && env.CF_PAGES_COMMIT_SHA) {
      const activation = await getOmegaActivationState(db, env, { readOnly: true });
      const scope = evaluateChannelControlScope(activation, { channelId: cleanChannel });
      ctrl = { ...ctrl, operating_mode: scope.mode };
    }
    if (ctrl.kill_switch_active) {
      return {
        ok: false,
        status: 'OMEGA_KILL_SWITCH_ACTIVE',
        reason: 'OMEGA emergency kill switch is active',
        trace_id: traceId,
        correlation_id: corr,
      };
    }
    if (!allowOnPausedChannel && cleanChannel !== 'company_wide') {
      const chRow = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(cleanChannel).first().catch(() => null);
      if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
        return {
          ok: false,
          status: 'OMEGA_PAUSED_CHANNEL_BLOCKED',
          reason: `Channel ${cleanChannel} is paused`,
          trace_id: traceId,
          correlation_id: corr,
        };
      }
    }
  }

  const sharedOps = publicOperationsToken === sharedPublicOperationsToken && sharedSandBaseOpsEnabled(env);
  const founderAuthorized = isFounderAuthorizedSandBaseFallback(env);
  const founderDualDirect = !sharedOps && founderAuthorized;
  const todayCairoShared = cairoNow().date;
  const yesterdayCairoShared = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const sharedDateOk = !publicCairoDate || publicCairoDate === todayCairoShared || (capability === 'live_workday_task' && publicCairoDate === yesterdayCairoShared);
  if (sharedOps && !sharedDateOk) {
    return { ok: false, status: 'PUBLIC_COUNCIL_CAIRO_DAY_CHANGED', trace_id: traceId, llm_calls: 0 };
  }
  const publicPlanningInference = sharedOps && cleanChannel === 'tamanina_space'
    && ['public_youtube_council_decision', 'live_workday_council'].includes(capability) && Boolean(publicCairoDate);
  const resumedPrimary = publicPlanningInference && resumedPublicCouncilPrimary;
  const geminiHealthKey = sharedOps ? 'gemini_public_audience' : 'gemini';
  // Production must not infer provider quota from a default or bypass the
  // central reservation path unless founder explicitly authorized the dual free route.
  if (!sharedOps && !founderDualDirect && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production'
      && (!isDbAvailable(db) || cleanChannel === 'company_wide' || !reserveBudget
          || reserveBudget.verifiedSpareQuota !== true)) {
    return { ok: false, status: 'OMEGA_SPARE_QUOTA_UNVERIFIED',
      reason: 'A verified quota and central reservation are required before live inference.',
      trace_id: traceId, correlation_id: corr };
  }

  // 4) Optional atomic budget reservation via central OMEGA governor
  let reservationId = null;
  if (!sharedOps && !founderDualDirect && reserveBudget && isDbAvailable(db) && cleanChannel !== 'company_wide') {
    const resv = await reserveOmegaBudget(db, {
      runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
      idempotencyKey: reserveBudget.idempotencyKey || `dual:${corr}:${traceId}`,
      channelId: cleanChannel,
      callCategory: reserveBudget.callCategory || 'primary_llm',
      workloadLane: reserveBudget.workloadLane || 'optional',
      units: String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' ? 2 : 1,
      verifiedSpareQuota: reserveBudget.verifiedSpareQuota,
      spareQuotaRemaining: reserveBudget.spareQuotaRemaining,
      productionReserveCalls: reserveBudget.productionReserveCalls ?? OMEGA_CONTRACT_POLICY.production_priority_reserve_calls,
      leaseId: reserveBudget.leaseId || null,
      expectedEpoch: reserveBudget.expectedEpoch ?? null,
      correlationId: corr,
    });
    if (!resv.reserved || resv.idempotent_replay) {
      return {
        ok: false,
        status: resv.reason || 'OMEGA_BUDGET_RESERVATION_DENIED',
        reason: resv.reason || 'Quota reservation rejected by central governor',
        trace_id: traceId,
        correlation_id: corr,
      };
    }
    reservationId = resv.reservation_id;
  }

  let sharedReservationId = null;
  let sharedGeminiSettled = false;
  let sharedGeminiSkip = null;
  let geminiAttempts = 0;
  let deepseekAttempts = 0;
  const attempts = () => Number(resumedPrimary) + geminiAttempts + deepseekAttempts;
  const settleReservation = async () => {
    const settleId = sharedOps ? (sharedReservationId || (sharedGeminiSettled ? null : reservationId)) : reservationId;
    if (!settleId) return true;
    const used = sharedOps ? (sharedReservationId ? deepseekAttempts : geminiAttempts) : attempts();
    if (!used) {
      const released = await releaseOmegaBudget(db, { reservationId: settleId }).catch(() => null);
      return released?.ok === true;
    }
    const reconciled = await reconcileOmegaBudget(db, { reservationId: settleId, actualUnits: used }).catch(() => null);
    if (!reconciled?.ok || Number(reconciled.units_actual) !== used) return false;
    const saved = await db.prepare(
      "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = ?"
    ).bind(settleId, used).first().catch(() => null);
    return Boolean(saved?.id);
  };
  const settlementFailure = () => ({
    ok: false, status: 'DUAL_BUDGET_RECONCILIATION_REQUIRED', llm_calls: attempts(),
    reason: 'Provider attempts are not settled in the central ledger. No result was accepted.',
    trace_id: traceId, correlation_id: corr,
  });
  // 4.5) Complexity-Based Gemini Quota Reservation — Tier A (`deepseek_first`)
  let deepseekPrimaryAttempted = false;
  let rejectedPrimary = null;
  let deepseekEscalationReason = null;
  const activeDsProviderForFirst = resolveDeepSeekProvider(env);
  const isTerminalPaidRefusal = (code) => ['REVISION_FENCE_LOST', 'EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED', 'EMERGENCY_CONTROL_STATE_UNVERIFIED'].includes(code);
  let grokLed = false;
  /** Founder order 2027-01-02: Grok is the first writer. Any refusal or failure returns null and the free route goes on as before. */
  async function grokWritesFirst() {
    if (judgesOthersWork || resumedPrimary || !isDbAvailable(db) || !isPaidGrokEnabled(env, { capability, channelId: cleanChannel })) return null;
    const live = requestContext();
    const windowMs = paidGrokLeadWindowMs(live ? 104000 - (Date.now() - live.start) : 90000);
    if (!windowMs) return null;
    grokLed = true;
    const { callPaidGrok } = await import("../../_infrastructure/providers/grok-gateway.js");
    const grok = await callPaidGrok(db, env, {
      prompt: cleanPrompt.text, systemPrompt: cleanSystem?.text || '', channelId: cleanChannel, employeeId: canonEmp.id, capability,
      correlationId: corr, idempotencyKey: `grok:${capability}:${corr}:${traceId}`, orderName, maxTokens: Math.min(8192, Math.max(Number(maxTokens) || 0, 4096)),
      temperature, jsonMode, maxTimeoutMs: windowMs, leaseFence: fetchImpl?.__studioLeaseFence || null,
      fetchImpl: fetchImpl?.__isStudioFreeTransport ? null : fetchImpl,
    }).catch(() => null);
    if (!grok?.ok) {
      if (isTerminalPaidRefusal(grok?.error_code)) {
        return { ok: false, status: grok.error_code, error_code: grok.error_code, trace_id: traceId, correlation_id: corr, llm_calls: grok.settlement_failed ? 1 : 0 };
      }
      await writeOmegaAuditLog(db, {
        actor: canonEmp.id, action: 'STUDIO_PAID_SKIPPED', channelId: cleanChannel, correlationId: corr, outcome: grok?.error_code || 'PAID_CALL_EXCEPTION',
        detail: { capability, trigger: 'GROK_FIRST', why: grok?.detail || null },
      }).catch(() => null);
      return null;
    }
    const text = acceptPaidText ? acceptPaidText(grok.text) : grok.text;
    if (!text) {
      await writeOmegaAuditLog(db, {
        actor: canonEmp.id, action: 'STUDIO_PAID_SKIPPED', channelId: cleanChannel, correlationId: corr, outcome: 'GROK_ANSWER_REJECTED_BY_CONTRACT',
        detail: { capability, trigger: 'GROK_FIRST', model: grok.model, cost_usd: grok.cost_usd },
      }).catch(() => null);
      return null;
    }
    grok.text = text;
    if (!await settleReservation()) return settlementFailure();
    const persisted = await writeDualTrace(db, {
      executionId: traceId, employeeId: canonEmp.id, channelId: cleanChannel, capability, provider: grok.provider, model: grok.model,
      responseId: grok.provider_response.response_id, latencyMs: grok.latency_ms, usage: grok.provider_response.usage, failoverTriggered: false,
      provenanceClass: 'LIVE_OMEGA', fallbackReason: null, operatingMode: ctrl.operating_mode || 'LEGACY', correlationId: corr, llmCalls: 1, executed: true,
    });
    if (!persisted) return { ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', trace_id: traceId, correlation_id: corr };
    return { ...grok, failover_triggered: false, failover_reason: null, employee_id: canonEmp.id, channel_id: cleanChannel, capability, trace_id: traceId, correlation_id: corr, llm_calls: 1 };
  }
  async function studioFallback(dsResult) {
    if (STUDIO_FALLBACK_CAPABILITY_SET.has(capability)
        && (cleanChannel === 'tamanina_space' || capability.startsWith('longform_mini_council_'))
        && (!dsResult?.provider || dsResult?.provider==='sandbase_deepseek_free')
        && dsResult?.status !== 402 && dsResult?.error_code !== 'DEEPSEEK_PAID_ROUTE_BLOCKED') {
      const code = String(dsResult?.error_code || '');
      const diag = String(dsResult?.diagnostic_code || '');
      const errMatch = (re) => re.test(code) || re.test(diag);
      const statusOrReason = [429, 503, 504].includes(dsResult.status)
        ? dsResult.status
        : /^(?:SANDBASE|GEMINI)_HTTP_(?:429|503|504)$/.test(code)
          ? code
          : /^(?:SANDBASE|GEMINI)_HTTP_(?:429|503|504)$/.test(diag)
            ? diag
            : (code === 'DEEPSEEK_COOLDOWN_ACTIVE' || errMatch(/COOLDOWN/i))
              ? 'SANDBASE_COOLDOWN_FAST_FAILOVER'
              : (code === 'GEMINI_VISION_SOFT_RESERVE_PROTECTED' || code === 'SANDBASE_SKIPPED_RESERVE_BUDGET')
                ? code
                : (code === 'DUAL_PROVIDERS_UNAVAILABLE')
                  ? 'SANDBASE_HTTP_503'
                  : (errMatch(/TIMEOUT|ABORT/i) || code === 'SANDBASE_REQUEST_ERROR' || diag === 'SANDBASE_REQUEST_ERROR')
                    ? (code || diag)
                    : null;
      if (!statusOrReason) return null;
      // Founder-mandated ordering: SandBase DeepSeek V4.1 Paid (~$0.002-$0.004, under the Founder daily D1 cap)
      // -> Google Gemini Backup (gemini-4-hydrogen -> 3.8/3.6/3.7, $0.00) -> (Workers AI only if non-strict).
      const hasStudioBackupGemini = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
      const strictStudioStrongOnly = String(env?.P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY || '').trim().toLowerCase() === 'true';
      const studioLiveCtx = requestContext();
      const studioRemMs = studioLiveCtx ? (104000 - (Date.now() - studioLiveCtx.start)) : 90000;
      const activeLeaseFence = fetchImpl?.__studioLeaseFence || null;
      const effectiveOperatingMode = ctrl.operating_mode || 'LEGACY';
      if (activeLeaseFence?.idempotencyKey && activeLeaseFence?.owner && isDbAvailable(db)) {
        try {
          const fenceRow = await db.prepare(
            `SELECT correlation_id, status FROM omega_idempotency_keys
              WHERE idempotency_key = ? AND scope = ? AND channel_id = ? LIMIT 1`
          ).bind(activeLeaseFence.idempotencyKey, activeLeaseFence.scope || 'studio_workday_release', activeLeaseFence.channelId || cleanChannel).first();
          if (!fenceRow || fenceRow.status !== 'IN_PROGRESS' || fenceRow.correlation_id !== activeLeaseFence.owner) {
            return { ok: false, status: 'REVISION_FENCE_LOST', error_code: 'REVISION_FENCE_LOST', trace_id: traceId, correlation_id: corr };
          }
        } catch {
          return { ok: false, status: 'REVISION_FENCE_LOST', error_code: 'REVISION_FENCE_LOST', trace_id: traceId, correlation_id: corr };
        }
      }
      let paidTerminalFailure = null;
      const studioMaxTok = Math.min(
        8192,
        Math.max(Number(maxTokens) || 0, capability === 'production_workday_episode_release' ? 4096 : 3072),
      );
      const notePaidSkip = (reason) => writeOmegaAuditLog(db, {
        actor: canonEmp.id, action: 'STUDIO_PAID_SKIPPED', channelId: cleanChannel, correlationId: corr, outcome: reason,
        detail: { capability, trigger: statusOrReason, remaining_ms: studioRemMs },
      }).catch(() => null);
      const tryPaidStudio = async () => {
        try {
          const { callEmergencyPaidSandBase, isEmergencyPaidEnabled } = await import("../../_omega-paid-emergency.js");
          if (isEmergencyPaidEnabled(env, { capability, channelId: cleanChannel })) {
            const paidWindowMs = () => computePaidProbeTimeoutMs(studioLiveCtx, {
              hasBackupGemini: hasStudioBackupGemini,
              strictStrongOnly: strictStudioStrongOnly,
              baseCapMs: 45000,
              nonStrictCapMs: 24000,
              reserveForBackupMs: 42000,
              // Successful writer calls took 15.5-21.6s (2027-01-02); the three cut at ~10s all failed.
              minProbeMs: 25000,
              minBackupMs: 12000,
            });
            let paidCapMs = paidWindowMs();
            if (paidCapMs === 0) {
              await notePaidSkip('PAID_WINDOW_TOO_SHORT');
              return null;
            }
            const studioThinking = capability === 'production_workday_episode_release' ? 'none' : 'low';
            const paidRequest = {
              prompt: cleanPrompt.text,
              systemPrompt: cleanSystem?.text || '',
              channelId: cleanChannel,
              employeeId: canonEmp.id,
              capability,
              correlationId: corr,
              maxTokens: studioMaxTok,
              jsonMode,
              // Never pass studioCall's free-only outbound() wrapper into the Founder-approved capped paid path;
              // keep _studio-transport.js freeRoute() 100% locked to $0.00 while allowing mock fetchImpl in tests.
              fetchImpl: fetchImpl?.__isStudioFreeTransport ? null : fetchImpl,
              leaseFence: activeLeaseFence,
            };
            // Grok gets this turn only when there was no time to let it write first.
            let paid = null;
            if (!grokLed && paidCapMs >= PAID_GROK_MIN_WINDOW_MS && isPaidGrokEnabled(env, { capability, channelId: cleanChannel })) {
              const { callPaidGrok } = await import("../../_infrastructure/providers/grok-gateway.js");
              paid = await callPaidGrok(db, env, { ...paidRequest, idempotencyKey: `grok:${capability}:${corr}`, maxTimeoutMs: paidCapMs });
              if (!paid.ok && !isTerminalPaidRefusal(paid.error_code)) {
                await notePaidSkip(paid.error_code);
                paidCapMs = paidWindowMs();
                if (paidCapMs === 0) {
                  await notePaidSkip('PAID_WINDOW_TOO_SHORT');
                  return null;
                }
              }
            }
            if (!paid?.ok && !isTerminalPaidRefusal(paid?.error_code)) {
              paid = await callEmergencyPaidSandBase(db, env, {
                ...paidRequest,
                idempotencyKey: `emg:${capability}:${corr}`,
                thinkingLevel: studioThinking,
                maxTimeoutMs: paidCapMs,
                singleAttempt: hasStudioBackupGemini,
              });
            }
            if (paid && !paid.ok && isTerminalPaidRefusal(paid.error_code)) {
              paidTerminalFailure = {
                ok: false,
                status: paid.error_code,
                error_code: paid.error_code,
                trace_id: traceId,
                correlation_id: corr,
                llm_calls: attempts() + (paid.settlement_failed ? 1 : 0),
              };
              return paidTerminalFailure;
            }
            if (paid?.ok && paid.text) {
              const reason = typeof statusOrReason === 'number' ? 'SANDBASE_HTTP_' + statusOrReason : statusOrReason;
              const persisted = await writeDualTrace(db, {
                executionId: traceId, employeeId: canonEmp.id, channelId: cleanChannel,
                capability, provider: paid.provider, model: paid.model, responseId: paid.provider_response.response_id,
                latencyMs: paid.latency_ms, usage: paid.provider_response.usage, failoverTriggered: true,
                provenanceClass: 'PARTIAL_OMEGA', fallbackReason: `EMERGENCY_PAID_AFTER:${reason}`,
                operatingMode: effectiveOperatingMode, correlationId: corr, llmCalls: attempts() + 1, executed: true,
              });
              if (!persisted) return { ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', trace_id: traceId, correlation_id: corr };
              return { ...paid, failover_triggered: true, failover_reason: `EMERGENCY_PAID_AFTER:${reason}`, trace_id: traceId, correlation_id: corr, llm_calls: attempts() + 1 };
            }
            await notePaidSkip(paid?.error_code || 'PAID_EMPTY_RESPONSE');
          }
        } catch {
          await notePaidSkip('PAID_CALL_EXCEPTION');
        }
        return null;
      };
      // Studio writing & AGT-07 Sharia/YPP judge quality order:
      // 1) SandBase Paid (ONLY if explicitly enabled & under cap),
      // 2) Google Gemini Backup ($0.00 gemini-3.8-flash — rested because OpenRouter handles Telegram/Council!),
      // 3) Independent $0.00 OpenRouter :free as Tier-3 safety net if Gemini Backup is unavailable.
      const paidFirst = await tryPaidStudio();
      if (paidFirst) return paidFirst;
      const hasStudioOpenRouter = Boolean(String(env?.OPENROUTER_API_KEY || '').trim());
      if (hasStudioBackupGemini) {
        const gemBackup = await callBackupGeminiEmergency(db, env, {
          prompt: cleanPrompt.text,
          systemPrompt: cleanSystem?.text || '',
          channelId: cleanChannel,
          employeeId: canonEmp.id,
          capability,
          maxTokens: studioMaxTok,
          jsonMode,
          // Reserve >=22s for $0.00 OpenRouter Frontier :free so a hung Backup Gemini model after k1/k2 429s never starves Tier-3!
          reserveBudgetFloorMs: hasStudioOpenRouter ? 22000 : 0,
          fetchImpl: fetchImpl?.__isStudioFreeTransport ? null : fetchImpl,
        }).catch(() => null);
        if (gemBackup?.ok && gemBackup.text) {
          const reason = typeof statusOrReason === 'number' ? 'SANDBASE_HTTP_' + statusOrReason : statusOrReason;
          const persisted = await writeDualTrace(db, {
            executionId: traceId, employeeId: canonEmp.id, channelId: cleanChannel,
            capability, provider: gemBackup.provider, model: gemBackup.model, responseId: gemBackup.provider_response.response_id,
            latencyMs: gemBackup.latency_ms, usage: gemBackup.provider_response.usage, failoverTriggered: true,
            provenanceClass: 'PARTIAL_OMEGA', fallbackReason: `EMERGENCY_BACKUP_GEMINI_AFTER:${reason}`,
            operatingMode: effectiveOperatingMode, correlationId: corr, llmCalls: attempts() + 1, executed: true,
          });
          if (!persisted) return { ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', trace_id: traceId, correlation_id: corr };
          return { ...gemBackup, failover_triggered: true, failover_reason: `EMERGENCY_BACKUP_GEMINI_AFTER:${reason}`, trace_id: traceId, correlation_id: corr, llm_calls: attempts() + 1 };
        }
      }
      if (hasStudioOpenRouter) {
        const orBackup = await callOpenRouterEmergency(db, env, {
          prompt: cleanPrompt.text,
          systemPrompt: cleanSystem?.text || '',
          channelId: cleanChannel,
          employeeId: canonEmp.id,
          capability,
          maxTokens: studioMaxTok,
          jsonMode,
          skipGeminiReserve: true,
          fetchImpl: fetchImpl?.__isStudioFreeTransport ? null : fetchImpl,
        }).catch(() => null);
        if (orBackup?.ok && orBackup.text) {
          const reason = typeof statusOrReason === 'number' ? 'SANDBASE_HTTP_' + statusOrReason : statusOrReason;
          const persisted = await writeDualTrace(db, {
            executionId: traceId, employeeId: canonEmp.id, channelId: cleanChannel,
            capability, provider: orBackup.provider, model: orBackup.model, responseId: orBackup.provider_response.response_id,
            latencyMs: orBackup.latency_ms, usage: orBackup.provider_response.usage, failoverTriggered: true,
            provenanceClass: 'PARTIAL_OMEGA', fallbackReason: `EMERGENCY_OPENROUTER_FREE_AFTER:${reason}`,
            operatingMode: effectiveOperatingMode, correlationId: corr, llmCalls: attempts() + 1, executed: true,
          });
          if (!persisted) return { ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', trace_id: traceId, correlation_id: corr };
          return { ...orBackup, failover_triggered: true, failover_reason: `EMERGENCY_OPENROUTER_FREE_AFTER:${reason}`, trace_id: traceId, correlation_id: corr, llm_calls: attempts() + 1 };
        }
      }
      if (strictStudioStrongOnly) return null;
      const {protectedBackup}=await import("../../_studio-backup.js");
      const backup=await protectedBackup(env,statusOrReason,{
        prompt:[cleanSystem?.text,cleanPrompt.text].filter(Boolean).join('\n'),channelId:cleanChannel,
        employeeId:canonEmp.id,correlationId:corr,maxTokens:capability==='production_workday_episode_release'?3072:2048,jsonMode,
        useStudioReleaseCascade:true,
      });
      if (backup) {
        const reason=typeof statusOrReason==='number'?'SANDBASE_HTTP_'+statusOrReason:statusOrReason;
        const persisted=await writeDualTrace(db,{executionId:traceId,employeeId:canonEmp.id,channelId:cleanChannel,
          capability,provider:backup.provider,model:backup.model,responseId:backup.provider_response.response_id,
          latencyMs:backup.latency_ms,usage:backup.provider_response.usage,failoverTriggered:true,
          provenanceClass:'PARTIAL_OMEGA',fallbackReason:reason,operatingMode:effectiveOperatingMode,
          correlationId:corr,llmCalls:attempts()+1,executed:true});
        if (!persisted) return {ok:false,status:'DUAL_TRACE_PERSISTENCE_REQUIRED',trace_id:traceId,correlation_id:corr};
        return {...backup,failover_triggered:true,failover_reason:reason,trace_id:traceId,correlation_id:corr,llm_calls:attempts()+1};
      }
    }
    return null;
  }
  const written = await grokWritesFirst();
  if (written) return written;
  const hasDsKeyForFirst = Boolean(
    activeDsProviderForFirst === 'sandbase'
      ? String(env?.SANDBASE_API_KEY || '').trim()
      : String(env?.OPENROUTER_API_KEY || '').trim()
  );
  if (
    complexityRouterActive
    && routingPlan.routing_tier === COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST
    && routingPlan.allow_deepseek_fallback !== false
    && !sharedOps
    && !resumedPrimary
    && hasDsKeyForFirst
  ) {
    const dsHealthFirst = await getProviderHealth(db, 'deepseek_free');
    const isStudioTierFirst = STUDIO_FALLBACK_CAPABILITY_SET.has(capability) && (cleanChannel === 'tamanina_space' || capability.startsWith('longform_mini_council_'));
    const hasStudioReserveBackup = Boolean(
      String(env?.OPENROUTER_API_KEY || '').trim()
      || String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim()
      || (String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true' && String(env?.SANDBASE_API_KEY || '').trim())
    );
    const liveCtxFirst = requestContext();
    const remStudioFirstMs = liveCtxFirst ? (104000 - (Date.now() - liveCtxFirst.start)) : 90000;
    const skipSlowFreeForStudioReserve = Boolean(isStudioTierFirst && hasStudioReserveBackup && liveCtxFirst && remStudioFirstMs < 46000);
    const studioSkipDecision = shouldFastSkipDegradedSandBaseForStudio({
      isStudioTierFirst,
      hasStudioReserveBackup,
      remMs: liveCtxFirst ? remStudioFirstMs : null,
      dsHealth: dsHealthFirst,
    });
    const shouldSkipStudioFree = skipSlowFreeForStudioReserve || studioSkipDecision.skip;
    if (shouldSkipStudioFree) {
      if (!await settleReservation()) return settlementFailure();
      const fastStudioFb = await studioFallback({
        provider: 'sandbase_deepseek_free',
        status: 503,
        error_code: skipSlowFreeForStudioReserve ? 'SANDBASE_SKIPPED_RESERVE_BUDGET' : (studioSkipDecision.reason || 'SANDBASE_HTTP_503'),
      });
      if (fastStudioFb) return fastStudioFb;
    }
    if (!dsHealthFirst.cooldown_active && !shouldSkipStudioFree) {
      deepseekPrimaryAttempted = true;
      const dsFirst = await callDeepSeekProvider(env, cleanPrompt.text, {
        provider: activeDsProviderForFirst,
        systemPrompt: cleanSystem?.text || '',
        maxTokens,
        temperature,
        jsonMode,
        thinkingLevel: effectiveThinking,
        tools,
        toolChoice,
        channelId: cleanChannel === 'company_wide' ? '' : cleanChannel,
        employeeId: canonEmp.id,
        capability,
        correlationId: corr,
        fetchImpl,
        endpointsFixture,
        onInferenceAttempt: () => { deepseekAttempts += 1; },
        db,
        authorizedSharedRoute: founderAuthorized,
      });
      const jsonOk = !jsonMode || Boolean(extractJsonSafe(dsFirst?.text || ''));
      if (dsFirst?.ok && dsFirst?.text && jsonOk) {
        await clearProviderCooldown(db, 'deepseek_free');
        await clearProviderCooldown(db, 'sandbase').catch(() => {});
        if (!await settleReservation()) return settlementFailure();
        const savedTrace = await writeDualTrace(db, {
          executionId: traceId,
          employeeId: canonEmp.id,
          channelId: cleanChannel,
          capability,
          provider: dsFirst.provider,
          model: dsFirst.model,
          responseId: dsFirst.provider_response?.response_id,
          latencyMs: dsFirst.latency_ms,
          usage: dsFirst.provider_response?.usage,
          failoverTriggered: false,
          geminiSkippedCooldown: false,
          provenanceClass: ctrl.operating_mode === 'LIVE_ADAPTIVE' || ctrl.operating_mode === 'LIVE_CANARY' ? 'LIVE_OMEGA' : 'SHADOW',
          fallbackReason: null,
          operatingMode: ctrl.operating_mode || 'LEGACY',
          correlationId: corr,
          llmCalls: attempts(),
          executed: true,
          routingTier: routingPlan.routing_tier,
          routingReason: routingPlan.routing_reason,
        });
        if (isDbAvailable(db) && !savedTrace) return {
          ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', llm_calls: attempts(),
          reason: 'Provider execution could not be verified in the application ledger.',
          trace_id: traceId, correlation_id: corr,
        };
        return {
          ok: true,
          provider: dsFirst.provider,
          model: dsFirst.model,
          llm_calls: attempts(),
          text: dsFirst.text,
          provider_response: dsFirst.provider_response,
          failover_triggered: false,
          failover_reason: null,
          gemini_skipped_cooldown: false,
          gemini_quota_saved: true,
          routing_tier: routingPlan.routing_tier,
          routing_reason: routingPlan.routing_reason,
          suppressed_fallbacks: [...DUAL_FORBIDDEN_FALLBACK_PROVIDERS],
          employee_id: canonEmp.id,
          channel_id: cleanChannel,
          capability,
          latency_ms: Date.now() - t0,
          trace_id: traceId,
          correlation_id: corr,
        };
      }
      // A definite request rejection may escalate to qualified Gemini under the existing policy.
      // Never send that rejected body again if the alternative also fails.
      if (dsFirst?.status === 400) rejectedPrimary = dsFirst;
      deepseekEscalationReason = dsFirst?.diagnostic_code || (!jsonOk
        ? 'DEEPSEEK_SCHEMA_VALIDATION_FAILED_ESCALATE_GEMINI'
        : (dsFirst?.error_code || 'DEEPSEEK_FAILED_ESCALATE_GEMINI'));
      if (dsFirst?.quota_exhausted || dsFirst?.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED') {
        await markProviderCooldown(db, 'deepseek_free', {
          errorCode: dsFirst.error_code,
          reason: dsFirst.error_detail || 'DeepSeek free quota exhausted or paid block',
          cooldownSeconds: dsFirst.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED' ? 86400 : 600,
        });
      }
      if (geminiVisionOnlyText) {
        if (!await settleReservation()) return settlementFailure();
        const fallback=await studioFallback(dsFirst);
        if(fallback) return fallback;
        return {
          ok: false,
          status: dsFirst?.error_code || 'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
          reason: dsFirst?.diagnostic_code || 'Production GEMINI_VISION_ONLY policy excludes Gemini from text-only escalation.',
          routing_tier: routingPlan.routing_tier,
          routing_reason: routingPlan.routing_reason,
          deepseek_escalation_reason: deepseekEscalationReason,
          gemini_vision_only: true,
          llm_calls: attempts(),
          trace_id: traceId,
          correlation_id: corr,
        };
      }
      const softReserve = await evaluateGeminiSoftReserve(db, {
        routingTier: routingPlan.routing_tier,
        isVision: false,
      });
      if (!softReserve.allowed) {
        if (!await settleReservation()) return settlementFailure();
        const fallback = await studioFallback({ provider: 'sandbase_deepseek_free', status: 503, error_code: 'GEMINI_VISION_SOFT_RESERVE_PROTECTED' });
        if (fallback) return fallback;
        return {
          ok: false,
          status: 'GEMINI_VISION_SOFT_RESERVE_PROTECTED',
          reason: softReserve.reason,
          routing_tier: routingPlan.routing_tier,
          routing_reason: routingPlan.routing_reason,
          deepseek_escalation_reason: deepseekEscalationReason,
          gemini_soft_reserve: softReserve,
          llm_calls: attempts(),
          trace_id: traceId,
          correlation_id: corr,
        };
      }
    }
  }

  // 5) Check Gemini cooldown circuit breaker (Req 12: skip redundant retries once exhaustion confirmed)
  // Under GEMINI_VISION_ONLY, text-only requests NEVER consult or attempt Gemini pools or cooldowns.
  const geminiHealth = geminiVisionOnlyText
    ? { provider: geminiHealthKey, status: 'SKIPPED_VISION_ONLY', cooldown_active: false, cooldown_until: null, consecutive_failures: 0 }
    : await getProviderHealth(db, geminiHealthKey);
  let geminiResult = null;
  let geminiFailure = null;
  let geminiSkippedCooldown = false;
  let geminiLatencyMs = 0;
  // Telegram's qualification and budget belong to its selected free account.
  // Do not let the generic D1 channel resource resolver override that account.
  const geminiEnv = geminiVisionOnlyText
    ? { GEMINI_API_KEY: '' }
    : (sharedOps || capability === 'telegram_executive_reasoning'
      ? { GEMINI_API_KEY: resolveTelegramFreeGeminiApiKey(env) || (founderAuthorized ? String(env?.GEMINI_API_KEY || '').trim() : '') }
      : env);

  const geminiCascadeAttempts = [];
  const studioCascadeMode = Boolean(!geminiVisionOnlyText && sharedOps && reserveBudget?.studioMetered && !resumedPrimary && !geminiHealth.cooldown_active && String(geminiEnv?.GEMINI_API_KEY || '').trim() && Array.isArray(effectiveGeminiModels) && effectiveGeminiModels.length > 0);
  if (geminiVisionOnlyText) sharedGeminiSkip = 'GEMINI_VISION_ONLY_TEXT_EXCLUDED';
  else if (resumedPrimary) sharedGeminiSkip = 'GEMINI_OUTCOME_UNCERTAIN';
  if (sharedOps && !resumedPrimary && !geminiHealth.cooldown_active && String(geminiEnv?.GEMINI_API_KEY || '').trim()) {
    if (!effectiveGeminiModels?.length) {
      sharedGeminiSkip = 'GEMINI_MODEL_QUALIFICATION_UNAVAILABLE';
    } else if (reserveBudget?.studioMetered && sharedOps) {
      // Independent atomic 1-unit reservation per attempted model is acquired inside the cascade loop below.
    } else if (founderAuthorized) {
      // Founder explicitly authorized Gemini cascade -> DeepSeek automatic fallback across Arena and Production.
    } else if (reserveBudget?.verifiedSpareQuota !== true
        && !(reserveBudget?.providerBudgetTrust && reserveBudget?.providerBudgetSnapshot)) {
      sharedGeminiSkip = 'GEMINI_VERIFIED_QUOTA_UNAVAILABLE';
    } else {
      const r = await reserveOmegaBudget(db, {
        runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
        idempotencyKey: `public-gemini:${idempotencyKey}`, channelId: cleanChannel,
        callCategory: 'primary_llm', workloadLane: 'operations', units: 1,
        verifiedSpareQuota: reserveBudget.verifiedSpareQuota, spareQuotaRemaining: reserveBudget.spareQuotaRemaining,
        providerBudgetTrust: reserveBudget.providerBudgetTrust, providerBudgetSnapshot: reserveBudget.providerBudgetSnapshot,
        correlationId: corr,
      }).catch(() => null);
      if (!r?.reserved || r.idempotent_replay) {
        const boundedDenials = ['OMEGA_VERIFIED_POOL_EXHAUSTED', 'OMEGA_SPARE_QUOTA_UNVERIFIED',
          'OMEGA_PROVIDER_BUDGET_SNAPSHOT_UNVERIFIED'];
        if (!boundedDenials.includes(r?.reason)) {
          return { ok: false, status: r?.reason || 'GEMINI_RESERVATION_UNVERIFIED', llm_calls: 0,
            trace_id: traceId, correlation_id: corr };
        }
        sharedGeminiSkip = r.reason;
      } else reservationId = r.reservation_id;
    }
  }
  if (!resumedPrimary && geminiHealth.cooldown_active) {
    geminiSkippedCooldown = true;
    const serviceUnavailable = /^GEMINI_HTTP_50[34]$/.test(geminiHealth.last_error_code || '');
    geminiFailure = {
      status: serviceUnavailable ? Number(geminiHealth.last_error_code.slice(-3)) : 429,
      quota_exhausted: !serviceUnavailable,
      error_code: geminiHealth.last_error_code || 'GEMINI_COOLDOWN_ACTIVE',
      detail: `Skipped Gemini retries until ${geminiHealth.cooldown_until}`,
    };
  } else if (!sharedGeminiSkip && String(geminiEnv?.GEMINI_API_KEY || '').trim()) {
    const gStart = Date.now();
    const cascadeList = Array.isArray(effectiveGeminiModels) && effectiveGeminiModels.length
      ? ((reservationId && !studioCascadeMode && effectiveGeminiModels.length > 1) ? [effectiveGeminiModels[0]] : effectiveGeminiModels.slice(0, 3))
      : [null];

    for (let mIdx = 0; mIdx < cascadeList.length; mIdx += 1) {
      const candModel = cascadeList[mIdx];
      if (candModel && isDbAvailable(db)) {
        const mHealth = await getProviderHealth(db, modelCooldownKey(candModel)).catch(() => ({ cooldown_active: false }));
        if (mHealth.cooldown_active) {
          const code = mHealth.last_error_code || 'GEMINI_MODEL_COOLDOWN_ACTIVE';
          geminiCascadeAttempts.push({ model: candModel, skipped_cooldown: true, error_code: code, cooldown_until: mHealth.cooldown_until });
          geminiFailure = {
            status: /^GEMINI_HTTP_(\d{3})$/.test(code) ? Number(code.slice(-3)) : 429,
            quota_exhausted: code === 'GEMINI_HTTP_429',
            error_code: code,
            model: candModel,
            detail: `Skipped ${candModel} until ${mHealth.cooldown_until}`,
          };
          continue;
        }
      }

      const ctxLive = requestContext();
      const prodCappedGemini = Boolean(
        ctxLive
        && env?.P2MEDIA_RUNTIME_ENV === 'production'
        && ['public_youtube_council_decision', 'live_workday_council', 'live_workday_task'].includes(capability)
        && (String(env?.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED || '').trim().toLowerCase() === 'true'
          || String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true')
      );
      const geminiAttemptDeadline = prodCappedGemini
        ? Math.min(Date.now() + (cascadeList.length > 1 ? 26000 : 35000), ctxLive.start + 55000)
        : null;
      if (prodCappedGemini && geminiAttemptDeadline <= Date.now() + 3000) {
        geminiFailure = geminiFailure || { status: null, quota_exhausted: false, model: candModel, error_code: 'GEMINI_NETWORK_OR_TIMEOUT', detail: 'Bounded request budget reserved for backup failover.' };
        break;
      }

      let attemptReservationId = null;
      if (studioCascadeMode) {
        const resKey = mIdx === 0 ? ('public-gemini:' + idempotencyKey) : ('public-gemini:' + idempotencyKey + ':m' + mIdx);
        const permit = await reserveStudioGemini(env, { model: candModel, channelId: cleanChannel, key: resKey, correlationId: corr });
        if (permit.idempotent_replay) return { ok: false, status: 'GEMINI_ALREADY_CLAIMED', llm_calls: attempts() };
        if (!permit.reserved) {
          sharedGeminiSkip = permit.reason;
          geminiCascadeAttempts.push({ model: candModel, skipped: true, error_code: permit.reason });
          break;
        }
        attemptReservationId = permit.reservation_id;
      }

      let capturedFailure = null;
      let attemptCalls = 0;
      const attemptStart = Date.now();
      const rawGem = await callGeminiCreator(geminiEnv, fullPrompt, {
        maxTokens,
        temperature,
        jsonMode,
        thinkingLevel: effectiveThinking,
        preferredModels: candModel ? [candModel] : effectiveGeminiModels,
        channelId: cleanChannel === 'company_wide' ? '' : cleanChannel,
        employeeId: canonEmp.id,
        capability,
        geminiOnly: true,
        deadline: geminiAttemptDeadline,
        fetchImpl,
        onAttempt: () => { attemptCalls += 1; geminiAttempts += 1; },
        onFailure: (info) => { capturedFailure = info; },
      });

      if (attemptReservationId) {
        const settled = attemptCalls > 0
          ? await reconcileOmegaBudget(db, { reservationId: attemptReservationId, actualUnits: attemptCalls }).catch(() => null)
          : await releaseOmegaBudget(db, { reservationId: attemptReservationId }).catch(() => null);
        const okSettle = attemptCalls > 0
          ? (settled?.ok && Number(settled.units_actual) === attemptCalls && Boolean((await db.prepare(
              "SELECT id FROM omega_resource_reservations WHERE id = ? AND status = 'RECONCILED' AND units_actual = ?"
            ).bind(attemptReservationId, attemptCalls).first().catch(() => null))?.id))
          : settled?.ok === true;
        if (!okSettle) return settlementFailure();
      }

      const returnedGeminiModel = String(rawGem?.provider_response?.model || '').trim();
      const geminiReceipt = String(rawGem?.provider_response?.response_id || '').trim();
      const allowedGeminiCheck = candModel
        ? [candModel]
        : (Array.isArray(effectiveGeminiModels) && effectiveGeminiModels.length ? effectiveGeminiModels : [rawGem?.model].filter(Boolean));
      if (rawGem?.text && geminiReceipt && matchesQualifiedGeminiModel(returnedGeminiModel, allowedGeminiCheck)) {
        if (candModel) await clearProviderCooldown(db, modelCooldownKey(candModel)).catch(() => {});
        await clearProviderCooldown(db, geminiHealthKey);
        const gUsage = rawGem.provider_response?.usage || {};
        geminiCascadeAttempts.push({ model: rawGem.model, returned_model: returnedGeminiModel, http_status: 200, latency_ms: Date.now() - attemptStart, ok: true });
        geminiResult = {
          ok: true,
          provider: 'google_gemini',
          model: rawGem.provider_response?.model || rawGem.model,
          requested_model: cascadeList[0] || rawGem.model,
          text: rawGem.text,
          provider_response: {
            provider: 'google_gemini',
            model: rawGem.provider_response?.model || rawGem.model,
            response_id: geminiReceipt,
            provider_returned: true,
            reasoning_config: effectiveThinking,
            cognitive_policy_id: COGNITIVE_POLICY_ID,
            cascade_attempts: geminiCascadeAttempts,
            usage: {
              input_tokens: Number(gUsage.promptTokenCount || gUsage.input_tokens || 0),
              output_tokens: Number(gUsage.candidatesTokenCount || gUsage.output_tokens || 0),
              cached_tokens: Number(gUsage.cachedContentTokenCount || gUsage.cached_tokens || 0),
              reasoning_tokens: Number(gUsage.thoughtsTokenCount || 0),
              total_tokens: Number(gUsage.totalTokenCount || 0),
              cost_usd: 0,
            },
          },
          latency_ms: Date.now() - gStart,
        };
        break;
      }

      geminiFailure = capturedFailure || {
        status: null,
        quota_exhausted: false,
        model: candModel,
        error_code: rawGem?.text ? 'GEMINI_RECEIPT_UNVERIFIED' : 'GEMINI_ALL_MODELS_FAILED',
      };
      if (geminiFailure.error_code === 'GEMINI_NETWORK_OR_TIMEOUT') {
        geminiCascadeAttempts.push({ model: candModel, http_status: null, error_code: 'GEMINI_NETWORK_OR_TIMEOUT', latency_ms: Date.now() - attemptStart, ok: false });
        break; // Uncertain transport outcome — never retry another model!
      }
      const restriction = classifyGeminiRestriction({
        httpStatus: geminiFailure.status,
        detail: geminiFailure.detail,
        retryAfter: geminiFailure.retry_after,
      });
      geminiCascadeAttempts.push({
        model: candModel,
        http_status: geminiFailure.status ?? null,
        error_code: restriction.errorCode,
        scope: restriction.scope,
        latency_ms: Date.now() - attemptStart,
        ok: false,
      });
      if ([404, 429, 503, 504].includes(geminiFailure.status)) {
        if (restriction.scope === 'shared_provider' || cascadeList.length === 1) {
          if (geminiFailure.status === 429 || (sharedOps && [503, 504].includes(geminiFailure.status))) {
            await markProviderCooldown(db, geminiHealthKey, {
              errorCode: restriction.errorCode,
              reason: restriction.reason,
              cooldownSeconds: restriction.cooldownSeconds,
            });
          }
          if (restriction.scope === 'shared_provider') break;
        } else if (candModel) {
          await markProviderCooldown(db, modelCooldownKey(candModel), {
            errorCode: restriction.errorCode,
            reason: restriction.reason,
            cooldownSeconds: restriction.cooldownSeconds,
          }).catch(() => {});
        }
      }
    }
    geminiLatencyMs = Date.now() - gStart;
    if (studioCascadeMode && !geminiResult) sharedGeminiSettled = true;
    if (!geminiResult && !geminiFailure && sharedGeminiSkip) {
      geminiFailure = { status: null, quota_exhausted: false, error_code: sharedGeminiSkip };
    }
  } else {
    geminiFailure = { status: null, quota_exhausted: false, error_code: sharedGeminiSkip || 'GEMINI_API_KEY_MISSING' };
  }

  if (geminiResult) {
    if (!await settleReservation()) return settlementFailure();
    const savedTrace = await writeDualTrace(db, {
      executionId: traceId,
      employeeId: canonEmp.id,
      channelId: cleanChannel,
      capability,
      provider: geminiResult.provider,
      model: geminiResult.model,
      responseId: geminiResult.provider_response.response_id,
      latencyMs: geminiResult.latency_ms,
      usage: geminiResult.provider_response.usage,
      failoverTriggered: false,
      geminiSkippedCooldown: false,
      provenanceClass: ctrl.operating_mode === 'LIVE_ADAPTIVE' || ctrl.operating_mode === 'LIVE_CANARY' ? 'LIVE_OMEGA' : 'SHADOW',
      fallbackReason: null,
      operatingMode: ctrl.operating_mode || 'LEGACY',
      correlationId: corr,
      llmCalls: attempts(),
      executed: true,
      routingTier: routingPlan.routing_tier,
      routingReason: deepseekEscalationReason ? `${routingPlan.routing_reason} -> ${deepseekEscalationReason}` : routingPlan.routing_reason,
      escalatedFromDeepSeek: Boolean(deepseekPrimaryAttempted),
    });
    if (isDbAvailable(db) && !savedTrace) return {
      ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', llm_calls: attempts(),
      reason: 'Provider execution could not be verified in the application ledger.',
      trace_id: traceId, correlation_id: corr,
    };
    return {
      ok: true,
      provider: geminiResult.provider,
      model: geminiResult.model,
      llm_calls: attempts(),
      text: geminiResult.text,
      provider_response: geminiResult.provider_response,
      failover_triggered: Boolean(deepseekPrimaryAttempted),
      escalated_from_deepseek: Boolean(deepseekPrimaryAttempted),
      escalation_reason: deepseekEscalationReason,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      gemini_skipped_cooldown: false,
      suppressed_fallbacks: [...DUAL_FORBIDDEN_FALLBACK_PROVIDERS],
      employee_id: canonEmp.id,
      channel_id: cleanChannel,
      capability,
      latency_ms: Date.now() - t0,
      trace_id: traceId,
      correlation_id: corr,
    };
  }

  // A tool-free Council or workday proposal performs no writes.
  // It can consume one free request. Do not repeat the primary inference.
  const publicProviderRejection = (sharedOps || founderDualDirect) && [401, 403, 404, 500, 502, 503, 504].includes(geminiFailure?.status);
  const founderFallbackEligible = founderAuthorized && Boolean(geminiFailure);
  const uncertainPlanningInference = publicPlanningInference && geminiAttempts === 1
    && ['GEMINI_NETWORK_OR_TIMEOUT', 'GEMINI_RECEIPT_UNVERIFIED', 'GEMINI_ALL_MODELS_FAILED'].includes(geminiFailure?.error_code);
  const unknownTransport = geminiAttempts > 0 && geminiFailure?.error_code === 'GEMINI_NETWORK_OR_TIMEOUT'
    && !capability.startsWith('arena_');
  if (unknownTransport || (!founderFallbackEligible && !uncertainPlanningInference && !sharedGeminiSkip && !geminiSkippedCooldown && !publicProviderRejection && geminiFailure?.status !== 429 && geminiFailure?.error_code !== 'GEMINI_API_KEY_MISSING')) {
    if (!await settleReservation()) return settlementFailure();
    const errorCode = /^[A-Z0-9_]{1,100}$/.test(geminiFailure?.error_code || '')
      ? geminiFailure.error_code : 'GEMINI_OUTCOME_UNCERTAIN';
    const savedTrace = await writeDualTrace(db, {
      executionId: traceId, employeeId: canonEmp.id, channelId: cleanChannel, capability,
      provider: 'google_gemini', model: geminiFailure?.model || preferredGeminiModels?.[0] || null,
      latencyMs: geminiLatencyMs, providerHttpStatus: geminiFailure?.status,
      provenanceClass: 'NOT_EXECUTED', fallbackReason: errorCode, operatingMode: ctrl.operating_mode || 'LEGACY',
      correlationId: corr, llmCalls: attempts(), executed: false, costUnverified: true,
    }).catch(() => null);
    return {
      ok: false,
      status: 'GEMINI_OUTCOME_UNCERTAIN',
      llm_calls: attempts(),
      reason: 'Gemini did not return a definite quota rejection; no automatic retry or failover was attempted.',
      gemini_failure: geminiFailure,
      trace_id: traceId,
      correlation_id: corr,
    };
  }

  if (sharedOps) {
    if (!await settleReservation()) return settlementFailure();
    sharedGeminiSettled = true;
  }

  // 5.5) Hard Multimodal/Vision Guard: Vision/multimodal tasks NEVER route to text-only DeepSeek!
  if (routingPlan.allow_deepseek_fallback === false) {
    if (!await settleReservation()) return settlementFailure();
    const is429 = geminiFailure?.status === 429 || /429|COOLDOWN/.test(String(geminiFailure?.error_code || ''));
    return {
      ok: false,
      status: is429 ? 'DEFERRED_GEMINI_429' : (geminiFailure?.error_code || 'GEMINI_VISION_UNAVAILABLE'),
      reason: 'Multimodal/Vision task reserved strictly for Gemini cascade (never downgraded to text-only DeepSeek).',
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      gemini_failure: geminiFailure,
      llm_calls: attempts(),
      trace_id: traceId,
      correlation_id: corr,
    };
  }

  // 6) Direct Secondary Failover -> Qualified DeepSeek V4.1 Flash (:free ONLY; ZERO Groq/Workers AI fallback)
  const dsHealth = await getProviderHealth(db, 'deepseek_free');
  const activeProviderKey = resolveDeepSeekProvider(env);
  const dsLabel = activeProviderKey === 'sandbase' ? 'sandbase_deepseek_free' : 'openrouter_deepseek_free';
  const dsModelDefault = activeProviderKey === 'sandbase' ? DEEPSEEK_SANDBASE_FREE_MODEL_ID : DEEPSEEK_FREE_MODEL_ID;
  let dsResult;
  if (rejectedPrimary) {
    dsResult = rejectedPrimary;
  } else if (dsHealth.cooldown_active) {
    dsResult = {
      ok: false,
      provider: dsLabel,
      model: dsModelDefault,
      error_code: dsHealth.last_error_code || 'DEEPSEEK_COOLDOWN_ACTIVE',
      latency_ms: 0,
    };
  } else {
    if (sharedOps) {
      let arenaLimit = null;
      const silverTier = isSandBaseSilverTier(env);
      if (env.ARENA_PRODUCTION_USAGE && env.P2MEDIA_RUNTIME_ENV==='preview') {
        const usage = await env.ARENA_PRODUCTION_USAGE().catch(() => null);
        if (!usage || ![usage.peak,usage.today,usage.arena].every(n=>Number.isSafeInteger(n)&&n>=0) || usage.day !== utcDateKey(Date.now()) || usage.exhausted) {
          return {ok:false,status:'ARENA_RESERVED_FOR_PRODUCTION',llm_calls:attempts()};
        }
        if (silverTier) {
          // Silver tier (2,000 free req/day): allocate the entire available free quota
          // to V5 except a dynamic minimal Production emergency buffer (40 reqs, NO fixed 500 reservation).
          const prodEmergencyReserve = Math.max(DEEPSEEK_SANDBASE_ACCOUNT_POLICY.production_emergency_reserve_silver, usage.today + 15);
          arenaLimit = Math.max(0, DEEPSEEK_SANDBASE_ACCOUNT_POLICY.daily_free_limit_silver - prodEmergencyReserve);
        } else {
          // Legacy Bronze tier (200 free req/day): keep highest recorded production day + reconciliation margin.
          arenaLimit = Math.max(0, 200 - Math.max(39, usage.peak, usage.today) - 9);
          if (arenaWorkClass(capability,idempotencyKey.replace(/^arena-settled:/,''))==='routine')
            arenaLimit=Math.max(0,arenaLimit-26*3);
        }
        if (usage.arena>=arenaLimit) return {ok:false,status:'ARENA_RESERVED_FOR_PRODUCTION',llm_calls:attempts()};
      }
      sharedReservationId = await reserveSharedPublicSandBase(db, ctrl, {
        arenaLimit,
        maxRpm: silverTier ? DEEPSEEK_SANDBASE_ACCOUNT_POLICY.safe_rpm_guard_silver : 20,
        channelId: cleanChannel, correlationId: corr, idempotencyKey,
      });
      if (!sharedReservationId) {
        return { ok: false, status: 'SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED', llm_calls: attempts(),
          trace_id: traceId, correlation_id: corr };
      }
    }
    dsResult = await callDeepSeekProvider(env, cleanPrompt.text, {
      provider: activeProviderKey,
      systemPrompt: cleanSystem?.text || '',
      maxTokens,
      temperature,
      jsonMode,
      thinkingLevel: effectiveThinking,
      tools,
      toolChoice,
      channelId: cleanChannel === 'company_wide' ? '' : cleanChannel,
      employeeId: canonEmp.id,
      capability,
      correlationId: corr,
      fetchImpl,
      endpointsFixture,
      onInferenceAttempt: () => { deepseekAttempts += 1; },
      db,
      publicOperationsToken, publicCairoDate,
      sharedReservation: sharedOps ? { id: sharedReservationId, epoch: ctrl.kill_epoch } : null,
    });
    if (dsResult.ok) {
      await clearProviderCooldown(db, 'deepseek_free');
      await clearProviderCooldown(db, 'sandbase').catch(() => {});
    } else if ((dsResult.quota_exhausted || dsResult.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED')
        && dsResult.status!==429 && !(dsResult.status===402 && sharedOps && idempotencyKey.endsWith(':backup'))) {
      // A spare's credit refusal has its own cooldown, separate from the primary.
      await markProviderCooldown(db, 'deepseek_free', {
        errorCode: dsResult.error_code,
        reason: dsResult.error_detail || 'DeepSeek free quota exhausted or paid block',
        cooldownSeconds: dsResult.error_code === 'DEEPSEEK_PAID_ROUTE_BLOCKED' ? 86400 : 600,
      });
    }
  }

  if (dsResult.ok) {
    if (!await settleReservation()) return settlementFailure();
    const direct=geminiAttempts===0 && geminiVisionOnlyText && geminiFailure?.error_code==='GEMINI_VISION_ONLY_TEXT_EXCLUDED';
    const failoverReason = direct ? null : geminiFailure?.error_code || 'GEMINI_UNAVAILABLE';
    const savedTrace = await writeDualTrace(db, {
      executionId: traceId,
      employeeId: canonEmp.id,
      channelId: cleanChannel,
      capability,
      provider: dsResult.provider,
      model: dsResult.model,
      responseId: dsResult.provider_response.response_id,
      latencyMs: dsResult.latency_ms,
      usage: dsResult.provider_response.usage,
      failoverTriggered: !direct,
      geminiSkippedCooldown,
      provenanceClass: 'PARTIAL_OMEGA',
      fallbackReason: failoverReason,
      costUnverified: uncertainPlanningInference || resumedPrimary,
      operatingMode: ctrl.operating_mode || 'LEGACY',
      correlationId: corr,
      llmCalls: attempts(),
      executed: true,
      routingTier: routingPlan.routing_tier,
      routingReason: routingPlan.routing_reason,
    });
    if (isDbAvailable(db) && !savedTrace) return {
      ok: false, status: 'DUAL_TRACE_PERSISTENCE_REQUIRED', llm_calls: attempts(),
      reason: 'Provider execution could not be verified in the application ledger.',
      trace_id: traceId, correlation_id: corr,
    };
    if (isDbAvailable(db)) {
      await writeOmegaAuditLog(db, {
        actor: canonEmp.id,
        action: direct?'DUAL_DIRECT_DEEPSEEK_VISION_RESERVED':'DUAL_FAILOVER_GEMINI_TO_DEEPSEEK',
        channelId: cleanChannel,
        correlationId: corr,
        outcome: 'OK',
        detail: {
          gemini_error_code: failoverReason,
          gemini_skipped_cooldown: geminiSkippedCooldown,
          gemini_skipped_reason: sharedOps && geminiAttempts === 0 ? geminiFailure?.error_code || null : null,
          deepseek_model: dsResult.model,
          latency_ms: dsResult.latency_ms,
          tokens: dsResult.provider_response.usage,
        },
      }).catch(() => {});
    }
    return {
      ok: true,
      provider: dsResult.provider,
      model: dsResult.model,
      llm_calls: attempts(),
      text: dsResult.text,
      provider_response: dsResult.provider_response,
      failover_triggered: !direct,
      failover_reason: failoverReason,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      gemini_skipped_cooldown: geminiSkippedCooldown,
      gemini_skipped_reason: sharedOps && geminiAttempts === 0 ? geminiFailure?.error_code || null : null,
      suppressed_fallbacks: [...DUAL_FORBIDDEN_FALLBACK_PROVIDERS],
      employee_id: canonEmp.id,
      channel_id: cleanChannel,
      capability,
      latency_ms: Date.now() - t0,
      gemini_latency_ms: geminiLatencyMs,
      deepseek_latency_ms: dsResult.latency_ms,
      trace_id: traceId,
      correlation_id: corr,
    };
  }

  // 7) Account for any actual attempts before recording a checkpoint.
  if (!await settleReservation()) return settlementFailure();
  const fallback=await studioFallback(dsResult);
  if (fallback) return fallback;
  const combinedReason = `GEMINI:${geminiFailure?.error_code || 'FAILED'}|DEEPSEEK:${dsResult.diagnostic_code || dsResult.error_code || 'FAILED'}`;
  let chk = null;
  if (checkpointOnDualFailure && dsResult.reconcile_before_retry !== true) {
    chk = await checkpointReasoningTask(db, {
      idempotencyKey,
      channelId: cleanChannel,
      employeeId: canonEmp.id,
      capability,
      prompt: cleanPrompt.text,
      systemPrompt: cleanSystem?.text || '',
      jsonMode,
      thinkingLevel: effectiveThinking,
      maxTokens,
      temperature,
      correlationId: corr,
      lastError: combinedReason,
    });
  }
  const rejectedCouncil = sharedOps && Boolean(publicCairoDate) ? dsResult.rejected_provider_receipt : null;
  await writeDualTrace(db, {
    executionId: traceId,
    employeeId: canonEmp.id,
    channelId: cleanChannel,
    capability,
    provider: rejectedCouncil?.provider || 'none',
    model: rejectedCouncil?.model || 'checkpointed',
    responseId: rejectedCouncil?.response_id || chk?.checkpoint_id || null,
    latencyMs: Date.now() - t0,
    usage: rejectedCouncil?.usage || { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, total_tokens: 0 },
    costUnverified: sharedOps && Boolean(publicCairoDate) && attempts() > 0 && rejectedCouncil?.usage?.cost_usd !== 0,
    failoverTriggered: true,
    geminiSkippedCooldown,
    provenanceClass: 'NOT_EXECUTED',
    fallbackReason: combinedReason,
    operatingMode: ctrl.operating_mode || 'LEGACY',
    correlationId: corr,
    llmCalls: attempts(),
    executed: false,
  });

  return {
    ok: false,
    checkpointed: chk?.persisted === true,
    checkpoint_id: chk?.persisted === true ? chk.checkpoint_id : null,
    llm_calls: attempts(),
    status: chk?.persisted === true ? chk.status : (chk?.status || 'DUAL_PROVIDERS_UNAVAILABLE'),
    reason: combinedReason,
    gemini_failure: geminiFailure,
    deepseek_failure: dsResult,
    gemini_skipped_cooldown: geminiSkippedCooldown,
    suppressed_fallbacks: [...DUAL_FORBIDDEN_FALLBACK_PROVIDERS],
    employee_id: canonEmp.id,
    channel_id: cleanChannel,
    capability,
    latency_ms: Date.now() - t0,
    trace_id: traceId,
    correlation_id: corr,
  };
}

/**
 * Resumes durably checkpointed reasoning tasks once Gemini OR DeepSeek becomes healthy/available.
 */
export async function resumeCheckpointedReasoningTasks(db, env = {}, {
  channelId = '',
  maxItems = 3,
  fetchImpl = null,
  endpointsFixture = null,
  allowAuthorizedProductionResume = false,
} = {}) {
  if (!isDbAvailable(db)) {
    return { ok: false, resumed: 0, skipped_reason: 'D1_DB_UNAVAILABLE' };
  }
  const prodAuthorized = Boolean(
    allowAuthorizedProductionResume
    && String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true'
    && isFounderAuthorizedSandBaseFallback(env)
  );
  // No unauthenticated production caller supplies provider-verified quota to this path.
  // Preserve fail-closed denial unless explicitly authorized via standing release + SandBase Silver.
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && !prodAuthorized) {
    return { ok: false, resumed: 0, skipped_reason: 'OMEGA_SPARE_QUOTA_UNVERIFIED' };
  }
  await ensureDualIntelligenceTables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    return { ok: false, resumed: 0, skipped_reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }

  // Reconcile expired synthetic router-verification probes (>30m old) without wasting LLM calls.
  const staleProbeCleanup = await db.prepare(
    `UPDATE omega_reasoning_checkpoints
        SET status = 'RECONCILED_PROBE_EXPIRED',
            last_error = 'EXPIRED_SYNTHETIC_ROUTER_PROBE_NO_REPLAY',
            updated_at = ?
      WHERE status = 'CHECKPOINTED_AWAITING_RESOURCES'
        AND correlation_id LIKE 'OMG-RTR-VER-%'
        AND datetime(updated_at) <= datetime('now', '-30 minutes')`
  ).bind(cairoNow().iso).run().catch(() => null);
  const reconciledStaleProbes = Number(staleProbeCleanup?.meta?.changes || 0);

  const gemHealth = await getProviderHealth(db, 'gemini');
  const gemReady = Boolean(String(env?.GEMINI_API_KEY || '').trim()) && !gemHealth.cooldown_active;
  const dsCheck = await verifyDeepSeekFreeAvailability(env, { fetchImpl, endpointsData: endpointsFixture, authorizedSharedRoute: prodAuthorized });
  if (!gemReady && !dsCheck.available) {
    return {
      ok: true,
      reconciled_stale_probes: reconciledStaleProbes,
      resumed: 0,
      skipped_reason: 'NO_QUALIFIED_PROVIDER_AVAILABLE',
      gemini_cooldown_active: gemHealth.cooldown_active,
      deepseek_blockers: dsCheck.blockers,
    };
  }

  const limit = Math.max(1, Math.min(10, Number(maxItems || 3)));
  const rows = channelId
    ? await db.prepare(
        `SELECT * FROM omega_reasoning_checkpoints
          WHERE channel_id = ? AND status = 'CHECKPOINTED_AWAITING_RESOURCES' AND attempts < 4
          ORDER BY created_at ASC LIMIT ?`
      ).bind(String(channelId), limit).all()
    : await db.prepare(
        `SELECT * FROM omega_reasoning_checkpoints
          WHERE status = 'CHECKPOINTED_AWAITING_RESOURCES' AND attempts < 4
          ORDER BY created_at ASC LIMIT ?`
      ).bind(limit).all();

  const items = rows?.results || [];
  const results = [];
  let resumedCount = 0;

  for (const row of items) {
    const now = cairoNow().iso;
    const claimed = await db.prepare(
      `UPDATE omega_reasoning_checkpoints
          SET status = 'RESUMING', attempts = attempts + 1, updated_at = ?
        WHERE id = ? AND status = 'CHECKPOINTED_AWAITING_RESOURCES'`
    ).bind(now, row.id).run();
    if (claimed?.meta?.changes !== 1) continue;

    let payload = {};
    try {
      payload = JSON.parse(row.payload_json || '{}');
    } catch {
      payload = {};
    }

    const execRes = await executeDualReasoning(db, env, {
      prompt: payload.prompt || '',
      systemPrompt: payload.systemPrompt || '',
      channelId: row.channel_id === 'company_wide' ? '' : row.channel_id,
      employeeId: row.employee_id,
      capability: row.capability,
      maxTokens: payload.maxTokens || 2048,
      temperature: payload.temperature ?? 0.45,
      jsonMode: Boolean(payload.jsonMode),
      thinkingLevel: payload.thinkingLevel || 'low',
      correlationId: row.correlation_id,
      fetchImpl,
      endpointsFixture,
      checkpointOnDualFailure: false,
    });

    const finNow = cairoNow().iso;
    if (execRes.ok) {
      resumedCount += 1;
      await db.prepare(
        `UPDATE omega_reasoning_checkpoints
            SET status = 'COMPLETED', resumed_trace_id = ?, last_error = NULL, updated_at = ?
          WHERE id = ?`
      ).bind(execRes.trace_id, finNow, row.id).run();
      results.push({
        checkpoint_id: row.id,
        status: 'COMPLETED',
        provider: execRes.provider,
        model: execRes.model,
        resumed_trace_id: execRes.trace_id,
        latency_ms: execRes.latency_ms,
      });
    } else {
      const nextStatus = Number(row.attempts || 0) + 1 >= 4 ? 'FAILED_MAX_ATTEMPTS' : 'CHECKPOINTED_AWAITING_RESOURCES';
      await db.prepare(
        `UPDATE omega_reasoning_checkpoints
            SET status = ?, last_error = ?, updated_at = ?
          WHERE id = ?`
      ).bind(nextStatus, String(execRes.reason || 'RESUME_FAILED').slice(0, 400), finNow, row.id).run();
      results.push({
        checkpoint_id: row.id,
        status: nextStatus,
        reason: execRes.reason,
      });
    }
  }

  return {
    ok: true,
    reconciled_stale_probes: reconciledStaleProbes,
    scanned: items.length,
    resumed: resumedCount,
    results,
  };
}

/**
 * Computes protected reasoning qualification metrics comparing DeepSeek candidate output vs Gemini reference.
 * Strictly deterministic — never fabricates or forces equivalence/superiority without real trial observations.
 */
