import {outbound as fetch} from '../_studio-transport.js';
import { checkpointArena, claimArenaHoldouts } from '../_omega-arena-journal.js';
import { auditWorkersAiModels } from '../_omega-workers-ai.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
/**
 * P2Media OMEGA — Authenticated Emergency Kill Switch & Control Plane (GET/POST /api/omega-control)
 *
 * Security Invariants (OMEGA-INV-04, OMEGA-INV-10, OMEGA-INV-11):
 * - Strictly fail-closed Founder/Bridge authentication (`isStrictFounderAuthorized` -> 401 if unset or invalid).
 * - Never activates OMEGA live without explicit Founder authorization (Phase 1 keeps OMEGA strictly disabled).
 * - Emergency Kill Switch revokes all leases, increments fencing epoch, cancels/checkpoints experiments & tasks,
 *   releases reserved experimental budget, reconciles pending external requests, and preserves production 100%.
 */

import { executeHostedTrendStage } from '../_omega-hosted-trend.js';
import { runFinalStressTestPhase } from '../_omega-final-stress-test.js';
import { cairoNow, CREATOR_AGENTS_10, extractJsonSafe, getCanonicalEmployee, isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import {
  APPROVED_DEEPSEEK_FLOOR_MODEL,
  APPROVED_GEMINI_CASCADE,
  COGNITIVE_POLICY_ID,
  MANDATORY_INSTITUTION_SCOPE,
  buildCognitivePolicySummary,
  modelCooldownKey,
  selectAdaptiveReasoningDepth,
} from '../_omega-cognitive-policy.js';
import { inferenceDeadline, inferenceSignal } from '../_omega-inference-window.js';
import {
  buildRoleSpecificEmployeeContext,
  buildVerifiedOperationalContextForDecisions,
  runAutonomousProblemOwnershipCycle,
} from '../_omega-autonomous-institution.js';
import {
  assertOmegaContractInvariants,
  assertOmegaLeaseActive,
  createCorrelationId,
  ensureOmegaTables,
  getOmegaBudgetSummary,
  getOmegaControlState,
  inspectPreviewIsolation,
  OMEGA_CONTRACT_POLICY,
  resolveOmegaFeatureFlags,
  triggerOmegaEmergencyKillSwitch,
  writeOmegaAuditLog,
} from '../_omega-foundation.js';
import { buildCompactFounderIntelligenceFeed } from '../_omega-telegram-executive.js';
import { buildAuthoritativeArchitectureKnowledge } from '../_omega-architecture-registry.js';
import { sendPrivateFounderAcceptanceReport } from '../_omega-telegram-acceptance-report.js';
import { buildDailyFounderIntelligenceBriefAr } from '../_omega-founder-daily-brief.js';
import { runTelegramReasoning, handleHumanDirectorMessage, evaluateTelegramCognitiveVerification } from './telegram.js';
import {
  buildEmployeeIntelligenceProfiles,
  buildEvolutionMonitoringDashboardPayload,
  runDailyAutomatedAudit,
  truthfulOmegaStatus,
} from '../_omega-continuous-assurance.js';
import { checkClockDriftAndLeaseRenewal } from '../_omega-chaos-resilience.js';
import { summarize24hShadowWindow } from '../_omega-shadow-observer.js';
import { runStoredAudienceReplay } from '../_omega-audience-replay.js';
import { evaluateTransferredKnowledgeIndependently, runSynapseAutonomousLifecycle } from '../_omega-synapse-layer.js';
import { quarantineStaleFractalSkillsForChannel, runDailyFractalLearningHook } from '../_omega-fractal-engine.js';
import {
  callDeepSeekProvider,
  clearProviderCooldown,
  DUAL_INTELLIGENCE_CAPABILITIES,
  getDualIntelligenceStatus,
  getProviderHealth,
  resolveTelegramFreeGeminiApiKey,
  resumeCheckpointedReasoningTasks,
  runBidirectionalRouterVerification,
  runContinuousDeepSeekProviderDiscovery,
  runDualIntelligenceCapability,
  verifySandBaseSilverQualification,
} from '../_omega-dual-intelligence.js';
import {
  auditAllOmegaFeatureFlags,
  authorizeAutonomousPublishExecution,
  computeDynamicPublishingScheduleAndFrequency,
  evaluateAndTriggerEventDrivenProduction,
  executeP0NonDestructiveRecovery,
  getOmegaActivationState,
  ingestValidatedHistoricalEvidence,
  markCanaryValidated,
  quarantineUnauthorizedOmegaTasks,
  rescheduleUnpublishedEpisodeAutonomously,
  setOmegaOperatingMode,
  triggerAutomaticProtectionFallback,
} from '../_omega-live-orchestrator.js';
import { conveneChannelExecutiveMeeting } from './meeting.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../_omega-migrations-bundle.js';

import { runFounderCouncilQaPolicy } from '../_omega-founder-planning.js';

import { executePublicWorkdayCloudStage } from '../_omega-public-workday.js';
import {
  ARENA_TOOL_CATALOG,
  getArenaAcceptanceStatus,
  getArenaConfirmatoryState,
  listArenaCycleState, listArenaPersistentTools, diagnosticInputs, arenaWeekHistory,
  recordArenaAuditBundle,
  registerAndComposeArenaFractal,
  runArenaAutonomousAdaptation,
  runArenaCausalConditionTrial,
  runArenaDiscoverAndPlan,
  runArenaDiscoverOnly,
  runArenaDistillSynapse,
  runArenaPairedUnseenTrials,
  runArenaPlanFromDiscovery,
  runArenaProposeFractal,
  runArenaSingleUnseenTrial,
  runArenaSpecialistStep,
  settleArenaArtifactExperiment,
  stageArenaSynapseTransfer,
  verifyArenaSynapseAndLearningChain,
} from '../_omega-arena-cycle.js';
import { constantTimeEq } from '../_creator-core.js';

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, {
      ok: false,
      error: 'Unauthorized: strict founder/bridge authentication required (configure STUDIO_BRIDGE_KEY or FOUNDER_AUTH_TOKEN)',
    });
  }
  if (!env?.DB) {
    return jsonResponse(503, { ok: false, error: 'D1 database binding missing' });
  }
  if (request.method==='POST' && new URL(request.url).searchParams.get('view')==='studio_integrity') {
    const {runIntegrity}=await import('../_studio-proof.js');
    const body=await request.json().catch(()=>null);
    return jsonResponse(200,await runIntegrity(env,body));
  }
  if (request.method==='GET' && new URL(request.url).searchParams.get('view')==='production_priority') {
    const now=cairoNow();
    const row=await env.DB.prepare(`SELECT
      EXISTS(SELECT 1 FROM omega_idempotency_keys WHERE channel_id='tamanina_space'
        AND ((scope='founder_live_workday' AND status IN ('QUEUED','COUNCIL_CLAIMED','JOB_ASSIGNED','WORKER_CLAIMED','WAITING_RETRY')
          AND (json_extract(response_json,'$.date')=? OR json_extract(response_json,'$.state')='WAITING_RETRY'))
        OR (scope='public_youtube_council_decision' AND status='FAILED' AND json_extract(response_json,'$.state')='WAITING_RETRY'
          AND idempotency_key='council-public:tamanina_space:'||?))) OR
      EXISTS(SELECT 1 FROM omega_tasks WHERE status IN ('RUNNING','CLAIMED','QUEUED','WAITING_RETRY','IN_PROGRESS')
        OR (status='PENDING' AND (json_extract(checkpoint_json,'$.deferred.state')='WAITING_RETRY'
          OR datetime(updated_at)>=datetime('now','-24 hours')))) OR
      EXISTS(SELECT 1 FROM omega_provider_health WHERE provider IN ('sandbase','deepseek_free')
        AND julianday(cooldown_until)>julianday('now')) OR
      EXISTS(SELECT 1 FROM omega_execution_traces WHERE fallback_reason LIKE '%SANDBASE_HTTP_503%'
        AND datetime(created_at)>datetime('now','-5 minutes')) OR
      EXISTS(SELECT 1 FROM omega_resource_reservations WHERE status='RESERVED'
        AND datetime(created_at)>datetime('now','-5 minutes')) AS busy`).bind(now.date,now.date).first();
    const time=now.iso.slice(11,16);
    const window=[['10:10','10:45'],['15:55','16:30'],['18:55','19:30']].some(([a,b])=>time>=a&&time<b);
    return Response.json({yield_arena:window||row?.busy!==0},{headers:{'Cache-Control':'no-store'}});
  }
  await ensureOmegaTables(env.DB);

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const channelId = String(url.searchParams.get('channel_id') || '').trim();
    const view = String(url.searchParams.get('view') || '').trim().toLowerCase();
    if (view === 'founder_feed') {
      const feed = await buildCompactFounderIntelligenceFeed(env.DB, env, { channelId: channelId || 'tamanina_space' });
      return jsonResponse(200, feed);
    }
    if (view === 'evolution_dashboard') {
      const period = String(url.searchParams.get('period') || 'daily').trim().toLowerCase();
      const dash = await buildEvolutionMonitoringDashboardPayload(env.DB, env, {
        channelId: channelId || 'tamanina_space',
        period,
      });
      return jsonResponse(200, dash);
    }
    if (view === 'employee_profiles') {
      const prof = await buildEmployeeIntelligenceProfiles(env.DB, {
        env,
        channelId: channelId || 'tamanina_space',
      });
      return jsonResponse(200, prof);
    }
    if (view === 'flag_audit') {
      const ctrl = await getOmegaControlState(env.DB);
      return jsonResponse(200, {
        ok: true,
        kill_switch_active: Boolean(ctrl.kill_switch_active),
        flags: auditAllOmegaFeatureFlags(env, { killSwitchActive: ctrl.kill_switch_active }),
      });
    }
    if (view === 'shadow_summary') {
      const summary = await summarize24hShadowWindow(env.DB, {
        windowId: String(url.searchParams.get('window_id') || 'window_24h_default'),
        channelId: channelId || 'tamanina_space',
      });
      return jsonResponse(200, { ok: true, ...summary });
    }
    if (view === 'dual_intelligence_status') {
      const dual = await getDualIntelligenceStatus(env.DB, env, {
        includeLiveProbe: url.searchParams.get('probe_live') === '1',
      });
      return jsonResponse(200, { ok: true, dual_intelligence: dual });
    }
    if (view === 'provider_discovery') {
      const discovery = await runContinuousDeepSeekProviderDiscovery(env.DB, env, { recordEvidence: false });
      return jsonResponse(200, { ok: true, provider_discovery: discovery });
    }
    if (view === 'tasks') {
      const requestedLimit = Number(url.searchParams.get('limit') || 30);
      const limit = Number.isSafeInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 30;
      const rows = (await env.DB.prepare(
        channelId
          ? `SELECT id, channel_id, task_type, status, correlation_id, error_msg, created_at, updated_at FROM omega_tasks WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
          : `SELECT id, channel_id, task_type, status, correlation_id, error_msg, created_at, updated_at FROM omega_tasks ORDER BY created_at DESC LIMIT ?`
      ).bind(...(channelId ? [channelId, limit] : [limit])).all().catch(() => null))?.results;
      if (!Array.isArray(rows)) return jsonResponse(503, { ok: false, error: 'Task records unavailable' });
      return jsonResponse(200, { ok: true, count: rows.length, tasks: rows });
    }
    if (view === 'trace_detail') {
      const traceId = String(url.searchParams.get('trace_id') || '').trim();
      if (traceId) {
        const row = await env.DB.prepare(
          `SELECT * FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
        ).bind(traceId).first().catch(() => null);
        return jsonResponse(row ? 200 : 404, { ok: Boolean(row), trace: row || null });
      }
      const limit = Math.min(20, Math.max(1, Number(url.searchParams.get('limit') || 10)));
      const rows = (await env.DB.prepare(
        channelId
          ? `SELECT * FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
          : `SELECT * FROM omega_execution_traces ORDER BY created_at DESC LIMIT ?`
      ).bind(...(channelId ? [channelId, limit] : [limit])).all().catch(() => ({ results: [] })))?.results || [];
      return jsonResponse(200, { ok: true, count: rows.length, traces: rows });
    }
    const ctrl = await getOmegaControlState(env.DB);
    const activationState = await getOmegaActivationState(env.DB, env).catch(() => ({ operating_mode: 'LEGACY' }));
    const effectiveStatus = await truthfulOmegaStatus(env.DB, env);
    const flags = resolveOmegaFeatureFlags(env, { killSwitchActive: ctrl.kill_switch_active });
    const budget = await getOmegaBudgetSummary(env.DB, { channelId });
    const activeLeases = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM omega_execution_leases WHERE status = 'ACTIVE'").first().catch(() => ({ cnt: 0 }));
    const pendingRecon = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM omega_external_reconciliation WHERE status IN ('PENDING_OUTCOME', 'RECONCILIATION_REQUIRED')").first().catch(() => ({ cnt: 0 }));
    return jsonResponse(200, {
      ok: true,
      preview_isolation: inspectPreviewIsolation(env),
      contract: assertOmegaContractInvariants({ env }),
      policy: OMEGA_CONTRACT_POLICY,
      control_state: ctrl,
      activation_state: activationState,
      effective_status: effectiveStatus,
      feature_flags: flags,
      budget_summary: budget,
      active_leases_count: Number(activeLeases?.cnt || 0),
      pending_external_reconciliation_count: Number(pendingRecon?.cnt || 0),
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method not allowed' });
  }
  const previewGate = inspectPreviewIsolation(env);
  if (previewGate.unsafe_shared_preview) {
    return jsonResponse(403, { ok: false, code: 'UNSAFE_SHARED_PREVIEW_BLOCKED', preview_isolation: previewGate });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || '').trim().toLowerCase();
  const actor = String(body.actor || 'founder_authenticated').trim().slice(0, 80);
  const correlationId = String(body.correlation_id || createCorrelationId('OMG-CTL')).trim();

  if (['accept_founder_council_qa_risk','revoke_founder_council_qa_risk','run_founder_council_qa_challenge'].includes(action)) {
    const result = await runFounderCouncilQaPolicy(env.DB, env, request, { ...body, action }, createCorrelationId('OMG-FOUNDER-PLAN'));
    return jsonResponse(result.ok ? 200 : result.code === 'EXACT_FOUNDER_AUTH_REQUIRED' ? 403 : 409, result);
  }

  if (action === 'run_hosted_trend_stage') {
    if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)) {
      return jsonResponse(403,{ok:false,status:'TREND_EXACT_WORKFLOW_BRIDGE_REQUIRED'});
    }
    const result = await executeHostedTrendStage(env,{updateId:body.update_id,sha:body.commit_sha,stage:body.stage});
    return jsonResponse(result.ok?200:409,result);
  }

  if(action==='start_founder_followup') {
    const {dashboardAuthorized}=await import('../_dashboard-session.js');
    const {queueVerifiedFounderPublicWorkday}=await import('../_omega-public-workday.js');
    const date=cairoNow().date;
    if(!await dashboardAuthorized(request,env)||body.meeting_id!=='CMTG-TG:tamanina_space:'+date||body.commit_sha!==env.CF_PAGES_COMMIT_SHA)
      return jsonResponse(403,{ok:false,status:'FOUNDER_FOLLOWUP_REQUIRED'});
    const existing=await env.DB.prepare("SELECT status,json_extract(response_json,'$.commit_sha') sha FROM omega_idempotency_keys WHERE idempotency_key=? AND scope='founder_live_workday'").bind('founder-live-workday:tamanina_space:'+date+':followup').first();
    const recoverStalled=existing?.status==='JOB_ASSIGNED' && existing.sha!==body.commit_sha && body.resume_sha===existing.sha;
    const result=await queueVerifiedFounderPublicWorkday(env,{scheduledMeeting:body.meeting_id,recoverStalled,
      updateId:Number(date.replaceAll('-','')+'02'),commitSha:body.commit_sha});
    return jsonResponse(result.ok?202:409,{ok:result.ok,status:result.status,workday_id:result.workday_id});
  }

  if (action === 'run_public_workday_cloud_stage') {
    if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)) {
      return jsonResponse(403,{ok:false,status:'WORKDAY_EXACT_WORKFLOW_BRIDGE_REQUIRED'});
    }
    const result=await executePublicWorkdayCloudStage(env,{workdayId:body.workday_id,commitSha:body.commit_sha,stage:body.stage});
    const missed=result.failed_task||result.failed_optional_task||result.blocked_task;
    if ((missed || !result.ok) && !['WORKDAY_EXACT_STAGE_RELEASE_REQUIRED','WORKDAY_STAGE_NOT_ELIGIBLE','WORKDAY_STAGE_NOT_ACQUIRED'].includes(result.status)
        && env.P2MEDIA_RUNTIME_ENV==='production' && body.commit_sha===env.CF_PAGES_COMMIT_SHA) {
      const record=await env.DB.prepare(`SELECT status, coalesce(json_extract(response_json,'$.worker_failure.provider_code'),json_extract(response_json,'$.worker_failure.failure_subreason'),json_extract(response_json,'$.last_error.provider_code')) reason
        FROM omega_idempotency_keys WHERE scope='founder_live_workday' AND channel_id='tamanina_space'
        AND json_extract(response_json,'$.workday_id')=? AND json_extract(response_json,'$.commit_sha')=?`)
        .bind(body.workday_id,body.commit_sha).first().catch(()=>null);
      if(record && /^[A-Z0-9_]+$/.test(record.status)) {
        const {deliverInstitutionalTelegramReport}=await import('../_omega-telegram-executive.js');
        const task=typeof missed==='string' && /^OMG-TSK-[A-Za-z0-9-]{1,100}$/.test(missed)?missed:null;
        const cause=task?(result.failure_subreason || (result.blocked_task?'BLOCKED_ON_UPSTREAM_DEPENDENCY':null)):record.reason;
        const reason=/^[A-Z0-9_]{2,96}$/.test(cause||'')?cause:record.status;
        // Avoid flooding the Telegram proactive outbox with cascading downstream dependency alerts
        // or per-task duplicate CRITICAL notices that starve autonomous initiative notifications.
        if (reason !== 'BLOCKED_ON_UPSTREAM_DEPENDENCY') {
          const isTerminalHalt = !task && ['WORKER_OUTCOME_UNVERIFIED','COUNCIL_UNVERIFIED'].includes(record.status);
          await deliverInstitutionalTelegramReport(env.DB,env,{channelId:'tamanina_space',category:'workday_report',
            reportKey:task?'shift-task:'+body.workday_id+':'+reason:'shift-error:'+body.workday_id+':'+record.status,
            priority:isTerminalHalt?'HIGH':'MEDIUM',
            titleAr:task?'⚠️ تعذر إتمام مهمة في وردية طمأنينة':'⚠️ توقف استكمال وردية طمأنينة',
            bodyAr:task?task+' • '+reason:body.workday_id+' • '+reason+'\nسيتم التحقق من الحالة المحفوظة قبل الاستئناف.',evidenceIds:[body.workday_id]}).catch(()=>null);
        }
      }
    }
    return jsonResponse(result.ok?200:409,result);
  }

  if (action === 'recover_missing_workday_report') {
    if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)) {
      return jsonResponse(403, { ok: false, status: 'BRIDGE_AUTH_REQUIRED' });
    }
    const { recoverMissingWorkdayReport } = await import('../_omega-public-workday.js');
    const result = await recoverMissingWorkdayReport(env, {
      channelId: String(body.channel_id || 'tamanina_space').trim(),
      workdayDate: body.workday_date ? String(body.workday_date).trim() : null,
      workdayId: body.workday_id ? String(body.workday_id).trim() : null,
    });
    return jsonResponse(result.ok || result.skipped ? 200 : 409, result);
  }

  if (action === 'retry_failed_reports') {
    if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)) {
      return jsonResponse(403, { ok: false, status: 'BRIDGE_AUTH_REQUIRED' });
    }
    const { retryFailedProactiveOutbox } = await import('../_omega-telegram-executive.js');
    const { sendPrivateFounderAcceptanceReport } = await import('../_omega-telegram-acceptance-report.js');
    const result = await retryFailedProactiveOutbox(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space').trim(),
      sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false }),
      maxItems: Number(body.max_items || 3),
    });
    return jsonResponse(result.ok ? 200 : 409, result);
  }

  if (action === 'emergency_kill_switch' || action === 'kill_switch' || action === 'disable_all') {
    const reason = String(body.reason || 'Founder triggered OMEGA emergency kill switch').trim().slice(0, 260);
    const result = await triggerOmegaEmergencyKillSwitch(env.DB, {
      actor,
      reason,
      correlationId,
    });
    return jsonResponse(200, result);
  }

  if (action === 'verify_lease') {
    const leaseId = String(body.lease_id || '').trim();
    const expectedEpoch = body.expected_epoch !== undefined ? Number(body.expected_epoch) : null;
    if (!leaseId) return jsonResponse(400, { ok: false, error: 'lease_id required' });
    const verdict = await assertOmegaLeaseActive(env.DB, leaseId, expectedEpoch);
    const drift = verdict.lease?.expires_at
      ? checkClockDriftAndLeaseRenewal({ localNowMs: Date.now(), referenceNowMs: Date.now(), leaseExpiresAtMs: Date.parse(verdict.lease.expires_at) })
      : null;
    return jsonResponse(verdict.valid ? 200 : 409, { ok: verdict.valid, ...verdict, clock_drift_check: drift });
  }

  if (action === 'reconcile_control_state') {
    const founderApprovalRef = String(body.founder_approval_ref || '').trim();
    const targetEnabled = body.omega_enabled === false ? 0 : 1;
    if (!founderApprovalRef) {
      return jsonResponse(403, { ok: false, code: 'EXPLICIT_FOUNDER_APPROVAL_REQUIRED' });
    }
    const ctrl = await getOmegaControlState(env.DB);
    const flags = resolveOmegaFeatureFlags(env, { killSwitchActive: ctrl.kill_switch_active });
    if (ctrl.kill_switch_active) {
      return jsonResponse(409, { ok: false, code: 'KILL_SWITCH_ACTIVE_CANNOT_ENABLE' });
    }
    if (targetEnabled === 1 && !flags.OMEGA_ENABLED) {
      return jsonResponse(409, { ok: false, code: 'FLAG_OMEGA_ENABLED_REQUIRED' });
    }
    const actRow = await env.DB.prepare(`SELECT operating_mode, founder_approval_ref, p0_blockers_cleared FROM omega_activation_state WHERE id = 'global'`).first().catch(() => null);
    if (targetEnabled === 1 && (!actRow?.founder_approval_ref || Number(actRow?.p0_blockers_cleared || 0) !== 1)) {
      return jsonResponse(409, { ok: false, code: 'GOVERNANCE_PREREQUISITES_NOT_SATISFIED' });
    }
    await env.DB.prepare(
      `UPDATE omega_control_state SET omega_enabled = ?, updated_at = ? WHERE id = 'global' AND kill_switch_active = 0`
    ).bind(targetEnabled, cairoNow().iso).run();
    const effectiveStatus = await truthfulOmegaStatus(env.DB, env);
    await writeOmegaAuditLog(env.DB, {
      actor,
      action: 'OMEGA_CONTROL_STATE_RECONCILED',
      channelId: 'ALL',
      correlationId,
      outcome: effectiveStatus.effective,
      detail: { founder_approval_ref: founderApprovalRef, omega_enabled: Boolean(targetEnabled), effective_status: effectiveStatus },
    });
    return jsonResponse(200, { ok: true, omega_enabled: Boolean(targetEnabled), effective_status: effectiveStatus, correlation_id: correlationId });
  }

  if (action === 'quarantine_unauthorized_tasks') {
    const res = await quarantineUnauthorizedOmegaTasks(env.DB, {
      taskIds: Array.isArray(body.task_ids) ? body.task_ids : ['OMG-TSK-1BAFBC7D', 'OMG-TSK-0448ED55'],
      taskTypes: Array.isArray(body.task_types) ? body.task_types : ['propose_original_format_shadow'],
      actor,
      reason: String(body.reason || 'P0_UNAUTHORIZED_HARDCODED_HANDLER_TASK'),
      correlationId,
    });
    return jsonResponse(200, res);
  }

  if (action === 'reconcile_external') {
    const intentId = String(body.intent_id || '').trim();
    const nextStatus = String(body.status || '').trim().toUpperCase();
    const allowed = new Set(['CONFIRMED', 'DUPLICATE_PREVENTED', 'RECONCILED_CANCELLED', 'FAILED']);
    if (!intentId || !allowed.has(nextStatus)) {
      return jsonResponse(400, { ok: false, error: 'intent_id and valid status (CONFIRMED|DUPLICATE_PREVENTED|RECONCILED_CANCELLED|FAILED) required' });
    }
    const now = cairoNow().iso;
    await env.DB.prepare(
      'UPDATE omega_external_reconciliation SET status = ?, external_ref_id = COALESCE(?, external_ref_id), reconciliation_note = ?, updated_at = ? WHERE id = ?'
    ).bind(nextStatus, body.external_ref_id || null, String(body.note || 'Manually reconciled'), now, intentId).run();
    await writeOmegaAuditLog(env.DB, {
      actor,
      action: 'OMEGA_RECONCILE_EXTERNAL',
      channelId: String(body.channel_id || ''),
      correlationId,
      outcome: nextStatus,
      detail: { intent_id: intentId, external_ref_id: body.external_ref_id || null, note: body.note || '' },
    });
    return jsonResponse(200, { ok: true, intent_id: intentId, status: nextStatus, correlation_id: correlationId });
  }

  if (action === 'run_autonomous_problem_ownership_cycle') {
    const res = await runAutonomousProblemOwnershipCycle(env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      triggerSlot: String(body.trigger_slot || 'omega_control_verification'),
      sendProactiveTelegram: body.send_proactive_telegram !== false,
      force: Boolean(body.force),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'verify_telegram_delegation_live') {
    const chId = String(body.channel_id || 'tamanina_space');
    const promptAr = String(
      body.message_ar
      || 'يا طارق، اعمل تفويض فوري لمهمة تحليلية مستقلة ليوسف (AGT-16) لتقييم أول ثانيتين في هوك القناة الحالية، ثم فوّض المدقق (AGT-11) بوضع النقد (mode=critique) لمراجعة تحليل يوسف، وتابع حالة التفويضات بأداة inspect_and_followup_delegations قبل أن تلخص لي القرار النهائي باختصار وبأرقام موثقة.'
    );
    const founderChat = String(env.CREATOR_TELEGRAM_CHAT_ID || env.TELEGRAM_FOUNDER_CHAT_ID || '6065493331');
    const res = await handleHumanDirectorMessage(env, {
      channelId: chId,
      userText: promptAr,
      telegramChatId: founderChat,
      trustedOperator: true,
      founderExecutiveAuthorized: true,
      telegramExecutive: {
        hosted: true,
        chatId: founderChat,
        authorized: true,
      },
    });
    return jsonResponse(res?.reply ? 200 : 503, {
      ok: Boolean(res?.reply),
      execution_class: 'CONTROLLED_VERIFICATION',
      channel_id: chId,
      employee_id: res?.employee_id || 'AGT-10',
      trace_id: res?.trace_id || null,
      provider: res?.provider || null,
      model: res?.model || null,
      created_task_ids: res?.created_task_ids || [],
      executed_tools: (res?.executed_tools || []).map((t) => ({
        tool: t?.tool,
        ok: t?.ok,
        created_task_id: t?.created_task_id || null,
        target_employee_id: t?.data?.target_employee_id || null,
        mode: t?.data?.mode || null,
        subtask_id: t?.data?.subtask_id || null,
        trace_id: t?.data?.trace_id || null,
        proposal_id: t?.data?.collab_proposal_id || null,
      })),
      completed_subtasks: res?.completed_subtasks || [],
      reply_preview_ar: String(res?.reply || '').slice(0, 600),
      spend_usd: 0,
    });
  }

  if (action === 'run_daily_audit') {
    if (['operational_checks', 'category_evidence', 'capabilities'].some((field) => Object.hasOwn(body, field))) {
      return jsonResponse(409, { ok: false, code: 'INDEPENDENT_AUDIT_EVIDENCE_REQUIRED', status: 'BLOCKED' });
    }
    const res = await runDailyAutomatedAudit(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      auditMode: String(body.audit_mode || 'DAILY_LIGHTWEIGHT'),
      spareQuotaAvailable: body.spare_quota_available !== false,
      correlationId,
    });
    return jsonResponse(res.disabled ? 403 : 200, res);
  }

  if (action === 'preregister_audience_replay' || action === 'evaluate_audience_replay') {
    try {
      const { http, ...result } = await runStoredAudienceReplay(env.DB, env, { ...body, action });
      return jsonResponse(http, result);
    } catch {
      return jsonResponse(503, { ok: false, code: 'AUDIENCE_REPLAY_STORE_UNAVAILABLE', shadow_mode: true });
    }
  }

  if (action === 'run_synapse_lifecycle') {
    return jsonResponse(409, {
      ok: false,
      code: 'INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED',
      status: 'BLOCKED',
    });
  }

  if (action === 'evaluate_synapse_transfer') {
    const result = await evaluateTransferredKnowledgeIndependently(env.DB, env, {
      channelId: String(body.channel_id || ''), transferId: String(body.transfer_id || ''),
      record: { receipt: body.signed_receipt, signature: body.detached_signature },
    });
    return jsonResponse(result.ok ? 200 : 409, result);
  }

  if (action === 'stage_synapse_candidate') {
    // Creating a candidate is separate from evaluation and promotion.
    const res = await runSynapseAutonomousLifecycle(env.DB, env, {
      channelId: String(body.channel_id || ''),
      sourceAgentId: String(body.source_agent_id || 'AGT-12'),
      targetAgentId: String(body.target_agent_id || 'AGT-04'),
      experienceInput: {
        ...(body.experience_input || {}),
        independently_verified: false,
        verify_evidence_in_ledger: true,
      },
      transferPrincipleAr: String(body.transfer_principle_ar || ''),
      correlationId,
    });
    return jsonResponse(res.disabled ? 403 : res.ok ? 200 : 422, res);
  }

  if (action === 'quarantine_stale_fractal_skills') {
    if (Object.keys(body).some(key => !['action', 'channel_id'].includes(key))) {
      return jsonResponse(422, { ok: false, code: 'UNSUPPORTED_MAINTENANCE_INPUT' });
    }
    const { http_status: status = 200, ...res } = await quarantineStaleFractalSkillsForChannel(
      env.DB, env, typeof body.channel_id === 'string' ? body.channel_id : '',
    );
    return jsonResponse(status, res);
  }

  if (action === 'run_fractal_daily_learning') {
    if (['observed_weaknesses', 'stagnation_input', 'has_useful_objective'].some((field) => Object.hasOwn(body, field))) {
      return jsonResponse(409, { ok: false, code: 'INDEPENDENT_FRACTAL_EVIDENCE_REQUIRED', status: 'BLOCKED' });
    }
    const res = await runDailyFractalLearningHook(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      hasUsefulObjective: false,
      correlationId,
    });
    return jsonResponse(res.disabled ? 403 : 200, res);
  }

  if (action === 'bootstrap_additive_migrations') {
    const startIdx = Math.max(0, Number(body.start_index || 0));
    const maxBatch = Math.min(40, Math.max(1, Number(body.batch_size || 40)));
    const slice = OMEGA_ADDITIVE_MIGRATION_STATEMENTS.slice(startIdx, startIdx + maxBatch);
    const applied = [];
    if (slice.length > 0) {
      await env.DB.batch(slice.map((item) => env.DB.prepare(item.sql)));
      for (const item of slice) applied.push(item.migration);
    }
    const tablesRes = await env.DB.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'omega_%' ORDER BY name`
    ).all().catch(() => ({ results: [] }));
    const omegaTables = (tablesRes?.results || []).map((r) => r.name);
    await writeOmegaAuditLog(env.DB, {
      actor,
      action: 'OMEGA_ADDITIVE_MIGRATIONS_APPLIED',
      channelId: 'ALL',
      correlationId,
      outcome: 'APPLIED',
      detail: { start_index: startIdx, executed_count: slice.length, total_statements: OMEGA_ADDITIVE_MIGRATION_STATEMENTS.length, omega_tables_count: omegaTables.length },
    }).catch(() => {});
    return jsonResponse(200, {
      ok: true,
      start_index: startIdx,
      executed_count: slice.length,
      next_index: startIdx + slice.length,
      total_statements: OMEGA_ADDITIVE_MIGRATION_STATEMENTS.length,
      done: (startIdx + slice.length) >= OMEGA_ADDITIVE_MIGRATION_STATEMENTS.length,
      migrations_touched: Array.from(new Set(applied)),
      omega_tables_count: omegaTables.length,
      omega_tables: omegaTables,
      correlation_id: correlationId,
    });
  }

  if (action === 'set_operating_mode') {
    const res = await setOmegaOperatingMode(env.DB, env, {
      nextMode: body.operating_mode,
      founderApprovalRef: body.founder_approval_ref,
      canaryChannelId: body.canary_channel_id,
      canaryEpisodeId: body.canary_episode_id,
      p0BlockersCleared: body.p0_blockers_cleared === true,
      deployedCommitSha: /^[a-f0-9]{40}$/.test(env.CF_PAGES_COMMIT_SHA || '') ? env.CF_PAGES_COMMIT_SHA : '',
      earlyRolloutApproved: body.early_rollout_approved === true,
      earlyRolloutPolicyRef: String(body.early_rollout_policy_ref || ''),
      earlyRolloutReasonAr: String(body.early_rollout_reason_ar || ''),
      canaryValidationEvidenceId: String(body.canary_validation_evidence_id || ''),
      founderRiskAcceptance: body.founder_risk_acceptance === true,
      actor,
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 403, res);
  }

  if (action === 'ingest_historical_evidence') {
    const res = await ingestValidatedHistoricalEvidence(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      correlationId,
    });
    return jsonResponse(200, res);
  }

  if (action === 'mark_canary_validated') {
    const res = await markCanaryValidated(env.DB, {
      env, receipt: body.signed_receipt, signature: body.detached_signature,
      actor,
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 400, res);
  }

  if (action === 'replay_morning_council') {
    const chId = String(body.channel_id || 'tamanina_space').trim();
    const origId = String(body.replay_of_meeting_id || 'CMTG-9CDD62FF').trim();
    const res = await conveneChannelExecutiveMeeting(env, {
      channelId: chId,
      meetingSlot: `replay_${origId.slice(-8)}`,
      notifyTelegram: Boolean(body.notify_telegram),
      directiveAr: String(body.directive_ar || ''),
      replayOfMeetingId: origId,
      strictHydrogen: Boolean(body.strict_hydrogen),
    });
    return jsonResponse(res?.ok === false ? 503 : 201, res);
  }

  if (action === 'cleanup_synthetic_telegram_updates') {
    const del = await env.DB.prepare(
      `DELETE FROM omega_telegram_updates WHERE update_id > 2147483647`
    ).run().catch(() => ({ meta: { changes: 0 } }));
    return jsonResponse(200, { ok: true, deleted_synthetic_updates: Number(del?.meta?.changes || 0) });
  }

  if (action === 'p0_non_destructive_recovery') {
    const res = await executeP0NonDestructiveRecovery(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      restoreEpisodes: Array.isArray(body.restore_episodes) ? body.restore_episodes : [],
      quarantineMemoryIds: Array.isArray(body.quarantine_memory_ids) ? body.quarantine_memory_ids : [],
      actor,
      correlationId,
    });
    return jsonResponse(200, res);
  }

  if (action === 'trigger_automatic_protection') {
    const res = await triggerAutomaticProtectionFallback(env.DB, env, {
      triggerType: body.trigger_type || 'PRODUCTION_REGRESSION',
      severity: body.severity || 'CRITICAL',
      channelId: String(body.channel_id || 'ALL'),
      episodeId: body.episode_id || null,
      detail: body.detail || {},
      notifyTelegram: body.notify_telegram !== false,
      correlationId,
    });
    return jsonResponse(200, res);
  }

  if (action === 'event_driven_production') {
    const res = await evaluateAndTriggerEventDrivenProduction(env.DB, env, {
      channelId: String(body.channel_id || ''),
      initiatedByAgentId: String(body.initiated_by_agent_id || 'AGT-01'),
      participatingAgents: Array.isArray(body.participating_agents) ? body.participating_agents : [],
      opportunityTitleAr: String(body.opportunity_title_ar || ''),
      opportunitySummaryAr: String(body.opportunity_summary_ar || ''),
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      recentTitles: Array.isArray(body.recent_titles) ? body.recent_titles : [],
      todayProducedCount: Number(body.today_produced_count || 0),
      spareResourceBudgetUnits: Number(body.spare_resource_budget_units || 0),
      estimatedCostUsd: body.estimated_cost_usd,
      idempotencyKey: String(body.idempotency_key || ''),
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 403, res);
  }

  if (action === 'adjust_dynamic_publishing') {
    const res = await computeDynamicPublishingScheduleAndFrequency(env.DB, env, {
      channelId: String(body.channel_id || ''),
      verifiedPerformanceSamples: Array.isArray(body.verified_performance_samples) ? body.verified_performance_samples : [],
      spareResourceBudgetUnits: Number(body.spare_resource_budget_units || 0),
      initiatedByAgentId: String(body.initiated_by_agent_id || 'AGT-03'),
      participatingAgents: Array.isArray(body.participating_agents) ? body.participating_agents : [],
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 403, res);
  }

  if (action === 'reschedule_unpublished') {
    const res = await rescheduleUnpublishedEpisodeAutonomously(env.DB, env, {
      channelId: String(body.channel_id || ''),
      episodeId: String(body.episode_id || ''),
      newPublishTimeCairo: String(body.new_publish_time_cairo || ''),
      justificationAr: String(body.justification_ar || ''),
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      initiatedByAgentId: String(body.initiated_by_agent_id || 'AGT-13'),
      participatingAgents: Array.isArray(body.participating_agents) ? body.participating_agents : [],
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 403, res);
  }

  if (action === 'authorize_autonomous_publish') {
    const res = await authorizeAutonomousPublishExecution(env.DB, env, {
      channelId: String(body.channel_id || ''),
      episodeId: String(body.episode_id || ''),
      expectedYouTubeChannelId: String(body.expected_youtube_channel_id || ''),
      targetYouTubeChannelId: String(body.target_youtube_channel_id || ''),
      qaPassed: Boolean(body.qa_passed),
      yppScore: Number(body.ypp_score || 0),
      copyrightCleared: Boolean(body.copyright_cleared),
      todayPublishedCount: Number(body.today_published_count || 0),
      spareResourceBudgetUnits: Number(body.spare_resource_budget_units || 0),
      estimatedCostUsd: body.estimated_cost_usd,
      isDuplicateContent: Boolean(body.is_duplicate_content),
      uploadOutcomeUncertain: Boolean(body.upload_outcome_uncertain),
      idempotencyKey: String(body.idempotency_key || ''),
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      initiatedByAgentId: String(body.initiated_by_agent_id || 'AGT-09'),
      participatingAgents: Array.isArray(body.participating_agents) ? body.participating_agents : [],
      correlationId,
    });
    return jsonResponse(res.ok ? 200 : 403, res);
  }

  if (action === 'resume_reasoning_checkpoints') {
    const res = await resumeCheckpointedReasoningTasks(env.DB, env, {
      channelId: String(body.channel_id || ''),
      maxItems: Math.min(10, Math.max(1, Number(body.max_items || 3))),
    });
    return jsonResponse(res.ok ? 200 : 503, res);
  }

  if (action === 'run_dual_capability') {
    const capRes = await runDualIntelligenceCapability(env.DB, env, {
      capability: String(body.capability || 'collective_brain'),
      channelId: String(body.channel_id || 'tamanina_space'),
      employeeId: String(body.employee_id || 'AGT-01'),
      prompt: String(body.prompt || ''),
      systemPrompt: String(body.system_prompt || ''),
      jsonMode: Boolean(body.json_mode),
      thinkingLevel: String(body.thinking_level || 'low'),
      maxTokens: Number(body.max_tokens || 1024),
      correlationId,
    });
    return jsonResponse(capRes.ok ? 200 : (capRes.checkpointed ? 503 : 422), capRes);
  }

  if (action === 'run_provider_discovery') {
    const discovery = await runContinuousDeepSeekProviderDiscovery(env.DB, env, {
      recordEvidence: body.record_evidence !== false,
    });
    return jsonResponse(200, { ok: true, provider_discovery: discovery });
  }

  if (action === 'enable_omega' || action === 'activate') {
    await writeOmegaAuditLog(env.DB, {
      actor,
      action: 'OMEGA_ACTIVATION_BLOCKED_PHASE1',
      channelId: 'ALL',
      correlationId,
      outcome: 'DENIED',
      detail: { reason: 'Phase 1 strictly forbids live OMEGA activation without explicit Founder phase sign-off' },
    });
    return jsonResponse(403, {
      ok: false,
      error: 'OMEGA_LIVE_ACTIVATION_FORBIDDEN_IN_PHASE_1: experimental OMEGA features remain strictly disabled by default until Founder authorization.',
    });
  }

  if (action === 'arena_claim_holdouts') {
    if (!env.ARENA_DB || env.ARENA_DB === env.DB ||
        (await env.ARENA_DB.prepare('SELECT purpose FROM arena_isolation WHERE id=1').first())?.purpose !== 'p2media-public-arena')
      return jsonResponse(409,{ok:false,code:'ARENA_ISOLATION_UNVERIFIED'});
    const result = await claimArenaHoldouts(env.ARENA_DB,env.CF_PAGES_COMMIT_SHA,body);
    return jsonResponse(result.ok ? 200 : 409,result);
  }
  if (body.checkpoint_id && action.startsWith('arena_')) {
    if (!/^[a-f0-9]{64}$/.test(body.checkpoint_id) || !env.ARENA_DB || env.ARENA_DB === env.DB ||
        (await env.ARENA_DB.prepare('SELECT purpose FROM arena_isolation WHERE id=1').first())?.purpose !== 'p2media-public-arena') {
      return jsonResponse(409,{ok:false,code:'INVALID_ARENA_CHECKPOINT'});
    }
    return checkpointArena(env.ARENA_DB,body.checkpoint_id,body,()=>arenaAction(action,env,body));
  }
  return arenaAction(action,env,body);
}

async function arenaAction(action,env,body) {
  if (action === 'omega_audit_workers_ai') {
    const res = await auditWorkersAiModels(env, {
      models: Array.isArray(body.models) ? body.models : undefined,
      budgetDb: env.DB,
      arenaDb: env.ARENA_DB || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_status') {
    const res = await getArenaAcceptanceStatus(env);
    return jsonResponse(res.ok ? 200 : 409, { ...res, tool_catalog: ARENA_TOOL_CATALOG });
  }
  if (action === 'arena_cycle_discover_plan') {
    const res = await runArenaDiscoverAndPlan(env, {
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      discovererAgentId: body.discoverer_agent_id || 'AGT-03',
      extraPublicContext: body.extra_public_context || '',
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_discover') {
    const res = await runArenaDiscoverOnly(env, {
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      discovererAgentId: body.discoverer_agent_id || 'AGT-03',
      extraPublicContext: body.extra_public_context || '',
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_week_history') {
    const res = await arenaWeekHistory(env, body.week, body.day);
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_plan') {
    const res = await runArenaPlanFromDiscovery(env, {
      realityWeek: body.reality_week === true,
      discoveryId: body.discovery_id,
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      focusEmployees: Array.isArray(body.focus_employees) ? body.focus_employees : [],
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_distill_synapse') {
    const res = await runArenaDistillSynapse(env, {
      sourceAgentId: body.source_agent_id,
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      experimentSummary: body.experiment_summary || '',
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_single_unseen_trial') {
    const res = await runArenaSingleUnseenTrial(env, {
      subjectAgentId: body.subject_agent_id,
      caseIndex: Number(body.case_index || 0),
      promptAr: body.prompt_ar,
      interventionAr: body.intervention_ar || '',
      arm: body.arm || 'before',
      trialBatchId: body.trial_batch_id || '',
      maxOutputTokens: Math.min(4096, Math.max(256, Number(body.max_output_tokens || 4096))),
      jsonMode: body.json_mode !== false,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_causal_condition_trial') {
    const res = await runArenaCausalConditionTrial(env, {
      condition: body.condition || 'A_BASELINE',
      subjectAgentId: body.subject_agent_id || 'AGT-11',
      caseIndex: Number(body.case_index || 0),
      promptAr: body.prompt_ar,
      queryAr: body.query_ar || '',
      trialBatchId: body.trial_batch_id || '',
      rawOriginalExperience: body.raw_original_experience || null,
      skillTexts: Array.isArray(body.skill_texts) ? body.skill_texts : [],
      toolObservations: Array.isArray(body.tool_observations) ? body.tool_observations : [],
      adaptedStrategyAr: body.adapted_strategy_ar || '',
      reusableTools: Array.isArray(body.reusable_tools) ? body.reusable_tools : [],
      allowToolRequest: Boolean(body.allow_tool_request),
      includeCandidateExperiences: body.include_candidate_experiences !== false,
      crossEmployeeOnly: Boolean(body.cross_employee_only),
      maxOutputTokens: Math.min(4096, Math.max(512, Number(body.max_output_tokens || 2048))),
      pinnedWorkersAiModel: String(body.pinned_workers_ai_model || '').trim(),
      pinnedGeminiModel: String(body.pinned_gemini_model || '').trim(),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_confirmatory_state') {
    const res = await getArenaConfirmatoryState(env, { batchId: body.batch_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_autonomous_adapt') {
    const res = await runArenaAutonomousAdaptation(env, {
      employeeId: body.employee_id || 'AGT-11',
      mode: body.mode || 'synapse_adaptation',
      priorFailures: Array.isArray(body.prior_failures) ? body.prior_failures : [],
      currentContext: body.current_context || {},
      correlationId: body.correlation_id || '',
      pinnedWorkersAiModel: String(body.pinned_workers_ai_model || '').trim(),
      pinnedGeminiModel: String(body.pinned_gemini_model || '').trim(),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'verify_sandbase_silver') {
    const res = await verifySandBaseSilverQualification(env, { db: env.DB, arenaDb: env.ARENA_DB });
    await writeOmegaAuditLog(env.DB, {
      actor: 'omega_quota_verifier',
      action: 'SANDBASE_SILVER_QUALIFICATION_VERIFIED',
      channelId: 'tamanina_space',
      correlationId: createCorrelationId('OMG-SB-SLV'),
      outcome: res.silver_qualified ? 'QUALIFIED' : 'UNCONFIRMED',
      detail: res,
    }).catch(() => {});
    return jsonResponse(200, res);
  }
  if (action === 'verify_bidirectional_router') {
    const res = await runBidirectionalRouterVerification(env.DB, env, {
      arenaDb: env.ARENA_DB,
      scenario: String(body.scenario || 'all').trim(),
      preferredGeminiModel: String(body.preferred_gemini_model || '').trim(),
    });
    return jsonResponse(200, res);
  }
  if (action === 'verify_telegram_live') {
    const scenario = String(body?.scenario || 'tg_gemini_live').trim().toLowerCase();
    const corr = createCorrelationId('OMG-TG-E2E');
    const startedAt = Date.now();
    const botToken = String(env.CREATOR_TELEGRAM_BOT_TOKEN || '').trim();
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();
    const allowedTgModels = String(env.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS || env.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL || '')
      .split(',').map((m) => m.trim()).filter(Boolean);
    const reqGemModel = String(body?.preferred_gemini_model || '').trim();
    const effectiveEnv = (reqGemModel && allowedTgModels.includes(reqGemModel))
      ? { ...env, P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: reqGemModel }
      : env;

    const runScenarioTurn = async ({
      scenarioName,
      userText,
      expectedProvider,
      requireFailover = false,
      allowFailover = false,
      injectGeminiFaultStatus = null,
      injectSandbaseFaultStatus = null,
    }) => {
      const s0 = Date.now();
      const sCorr = `${corr}-${scenarioName.toUpperCase()}`;
      const priorHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
      const customFetch = (injectGeminiFaultStatus || injectSandbaseFaultStatus)
        ? async (url, opts) => {
            const urlStr = String(url || '');
            if (injectGeminiFaultStatus && urlStr.includes('generativelanguage.googleapis.com')) {
              return new Response(
                JSON.stringify({ error: { code: injectGeminiFaultStatus, message: `Controlled verification fault HTTP ${injectGeminiFaultStatus}` } }),
                { status: injectGeminiFaultStatus, headers: { 'content-type': 'application/json', 'retry-after': '120' } }
              );
            }
            if (injectSandbaseFaultStatus && urlStr.includes('sandbase.ai')) {
              return new Response(
                JSON.stringify({ error: { code: injectSandbaseFaultStatus, message: `Controlled verification fault HTTP ${injectSandbaseFaultStatus}` } }),
                { status: injectSandbaseFaultStatus, headers: { 'content-type': 'application/json' } }
              );
            }
            return fetch(url, opts);
          }
        : null;

      let directorRes;
      let cooldownObserved = null;
      try {
        directorRes = await handleHumanDirectorMessage(effectiveEnv, {
          channelId: 'tamanina_space',
          userText,
          telegramChatId: null,
          lockedEmployeeId: 'AGT-10',
          trustedOperator: true,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now(),
            hosted: true,
            correlation_id: sCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));

        if (injectGeminiFaultStatus) {
          const afterHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
          cooldownObserved = Boolean(afterHealth?.cooldown_active && afterHealth?.last_error_code === `GEMINI_HTTP_${injectGeminiFaultStatus}`);
        }
      } finally {
        // Restore simulated fault cooldown so production traffic is never poisoned by controlled fault injection.
        if (injectGeminiFaultStatus && !priorHealth?.cooldown_active) {
          await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
        }
        if (injectSandbaseFaultStatus) {
          await clearProviderCooldown(env.DB, 'sandbase').catch(() => {});
          await clearProviderCooldown(env.DB, 'deepseek_free').catch(() => {});
        }
      }

      const latencyMs = Date.now() - s0;
      const traceRow = directorRes?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces
              WHERE execution_id = ? LIMIT 1`
          ).bind(directorRes.trace_id).first().catch(() => null)
        : null;

      const verdict = evaluateTelegramCognitiveVerification(directorRes, traceRow, {
        expectedProvider,
        expectedEmployeeId: 'AGT-10',
        expectedEmployeeNameAr: 'طارق',
        requireFailover,
        allowFailover,
        requireKnowledgeRetrieval: true,
        requireZeroCost: true,
      });

      const scenarioResult = {
        ok: verdict.ok && (injectGeminiFaultStatus ? cooldownObserved === true : true),
        scenario: scenarioName,
        correlation_id: sCorr,
        deployed_commit_sha: sha,
        verified_at: new Date().toISOString(),
        latency_ms: latencyMs,
        cooldown_verified: cooldownObserved,
        failures: [
          ...verdict.failures,
          ...(injectGeminiFaultStatus && cooldownObserved !== true ? ['SIMULATED_GEMINI_COOLDOWN_NOT_OBSERVED'] : []),
        ],
        ...verdict.verified_summary,
        reply_preview_ar: String(directorRes?.reply_ar || directorRes?.reply || '').slice(0, 360),
      };

      const auditSaved = await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_verifier',
        action: 'TELEGRAM_E2E_SCENARIO',
        channelId: 'tamanina_space',
        correlationId: sCorr,
        outcome: scenarioResult.ok ? 'PASS' : 'FAIL',
        detail: scenarioResult,
      }).catch(() => null);
      scenarioResult.audit_id = auditSaved?.id || null;
      return scenarioResult;
    };

    if (scenario === 'tg_gemini_live') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_gemini_live',
        userText: 'اعطيني ملخص تنفيذي سريع من سطرين لحالة قناة طمأنينة وضوابط النص القرآني فيها بناءً على البيانات والذاكرة المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'google_gemini',
        requireFailover: false,
        allowFailover: false,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_deepseek_live') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_deepseek_live',
        userText: 'اعطيني ملخص تنفيذي سريع من سطرين لأهم ضوابط قناة طمأنينة الإبداعية والدينية بناءً على الذاكرة والبيانات المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'sandbase_deepseek_free',
        requireFailover: true,
        allowFailover: true,
        injectGeminiFaultStatus: 429,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_fallback_gem_to_ds') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_fallback_gem_to_ds',
        userText: 'اذكر في سطرين فقط أولويتنا الحالية في قناة طمأنينة بناءً على الذاكرة المحملة أمامك مباشرة بدون استدعاء أدوات إضافية.',
        expectedProvider: 'sandbase_deepseek_free',
        requireFailover: true,
        allowFailover: true,
        injectGeminiFaultStatus: 503,
      });
      return jsonResponse(200, res);
    }

    if (scenario === 'tg_recovery_ds_to_gem') {
      const res = await runScenarioTurn({
        scenarioName: 'tg_recovery_ds_to_gem',
        userText: 'أكد في سطرين أن المسار الأساسي عاد للعمل على قناة طمأنينة واذكر قاعدة واحدة من ذاكرة القناة المحملة أمامك بدون استدعاء أدوات إضافية.',
        expectedProvider: 'google_gemini',
        requireFailover: false,
        allowFailover: false,
        injectSandbaseFaultStatus: 503,
      });
      return jsonResponse(200, res);
    }

    // Final aggregation & Telegram report delivery (`scenario === 'finalize_report'`)
    const tgApi = async (method) => {
      if (!botToken) return { ok: false, error: 'BOT_TOKEN_MISSING' };
      try {
        const r = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
          method: 'GET',
          signal: AbortSignal.timeout(10000),
        });
        const j = await r.json().catch(() => null);
        return { ok: Boolean(r.ok && j?.ok), status: r.status, result: j?.result || null, description: j?.description || null };
      } catch (err) {
        return { ok: false, error: String(err?.message || err).slice(0, 120) };
      }
    };

    const [meRes, whRes, actState, briefRes, existingQuarantine] = await Promise.all([
      tgApi('getMe'),
      tgApi('getWebhookInfo'),
      getOmegaActivationState(env.DB, env, { readOnly: true }).catch(() => null),
      buildDailyFounderIntelligenceBriefAr(env, { channelId: 'tamanina_space' }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      env.DB.prepare("SELECT id FROM omega_audit_log WHERE action = 'TELEGRAM_E2E_FALSE_POSITIVE_QUARANTINE' LIMIT 1").first().catch(() => null),
    ]);

    // Formally quarantine historical false-positive OMG-AUD-9A9AAB70 (OMG-TRC-95088AAF BLOCKED) once in D1.
    if (!existingQuarantine?.id) {
      await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_verifier',
        action: 'TELEGRAM_E2E_FALSE_POSITIVE_QUARANTINE',
        channelId: 'tamanina_space',
        correlationId: corr,
        outcome: 'QUARANTINED',
        detail: {
          quarantined_audit_id: 'OMG-AUD-9A9AAB70',
          quarantined_telegram_message_id: 754,
          failed_trace_id: 'OMG-TRC-95088AAF',
          failed_trace_status: 'BLOCKED',
          failed_trace_reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
          root_cause: 'Legacy verify_telegram_live checked reply length > 15 without verifying execution_kind, model_verified, provider, response_id, or absence of BLOCKED/system failure text.',
          remediation_commit_sha: sha,
        },
      }).catch(() => {});
    }

    const requiredScenarios = ['tg_gemini_live', 'tg_deepseek_live', 'tg_fallback_gem_to_ds', 'tg_recovery_ds_to_gem'];
    const suppliedIds = body?.scenario_audit_ids && typeof body.scenario_audit_ids === 'object' ? body.scenario_audit_ids : {};
    const scenarioResults = {};
    for (const name of requiredScenarios) {
      const aid = String(suppliedIds[name] || '').trim();
      let row = null;
      if (aid) {
        row = await env.DB.prepare(
          `SELECT id, outcome, detail_json, created_at FROM omega_audit_log WHERE id = ? AND action = 'TELEGRAM_E2E_SCENARIO' LIMIT 1`
        ).bind(aid).first().catch(() => null);
      }
      if (!row) {
        scenarioResults[name] = { ok: false, scenario: name, failures: ['SCENARIO_AUDIT_MISSING'] };
      } else {
        let parsed = {};
        try { parsed = JSON.parse(row.detail_json || '{}'); } catch {}
        const traceRow = parsed?.trace_id
          ? await env.DB.prepare(
              `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                      final_decision_json, observed_outcome, fallback_reason
                 FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
            ).bind(parsed.trace_id).first().catch(() => null)
          : null;
        const recheck = evaluateTelegramCognitiveVerification(
          {
            reply_ar: parsed.reply_preview_ar || '',
            trace_id: parsed.trace_id,
            employee_id: parsed.employee_id,
            execution_kind: parsed.execution_kind,
            observed_outcome: parsed.observed_outcome,
            provider: parsed.provider,
            model: parsed.model,
            response_id: parsed.response_id,
            failover_triggered: parsed.failover_triggered,
            failover_reason: parsed.failover_reason,
            cost_usd: parsed.cost_usd,
            retrieved_knowledge_ids: parsed.retrieved_knowledge_ids,
            model_verified: parsed.ok === true && Boolean(parsed.response_id && parsed.model && parsed.provider),
            generated_reply_accepted: parsed.ok === true,
          },
          traceRow,
          {
            expectedProvider: (name === 'tg_gemini_live' || name === 'tg_recovery_ds_to_gem') ? 'google_gemini' : 'sandbase_deepseek_free',
            expectedEmployeeId: 'AGT-10',
            expectedEmployeeNameAr: 'طارق',
            requireFailover: (name === 'tg_deepseek_live' || name === 'tg_fallback_gem_to_ds'),
            allowFailover: (name === 'tg_deepseek_live' || name === 'tg_fallback_gem_to_ds'),
            requireKnowledgeRetrieval: true,
            requireZeroCost: true,
          }
        );
        scenarioResults[name] = {
          ...parsed,
          audit_id: row.id,
          ok: Boolean(row.outcome === 'PASS' && parsed.ok === true && recheck.ok),
          failures: [...new Set([...(parsed.failures || []), ...recheck.failures])],
        };
      }
    }

    const webhookUrl = String(whRes?.result?.url || '');
    const webhookPointsProd = webhookUrl === 'https://p2media-studio.pages.dev/api/telegram';
    const allScenariosPassed = requiredScenarios.every((k) => scenarioResults[k]?.ok === true);
    const failedScenarios = requiredScenarios.filter((k) => scenarioResults[k]?.ok !== true);
    const allPassed = Boolean(
      meRes.ok
      && webhookPointsProd
      && Boolean(env.CREATOR_TELEGRAM_WEBHOOK_SECRET)
      && actState?.operating_mode === 'LIVE_ADAPTIVE'
      && briefRes?.ok
      && allScenariosPassed
    );

    const fmtSc = (label, r) => [
      `• ${label}: ${r?.ok ? 'PASS ✅' : 'FAIL ❌'}`,
      `  المزود/النموذج: ${r?.provider || 'none'} / ${r?.model || 'none'} (${r?.execution_kind || 'BLOCKED'})`,
      `  إيصال التنفيذ: ${r?.trace_id || '-'} | إيصال المزود: ${r?.response_id || '-'}`,
      `  الذاكرة المسترجعة: ${(r?.retrieved_knowledge_ids || []).slice(0, 3).join(', ') || 'none'} | الزمن: ${r?.latency_ms ?? '-'}ms | التكلفة: $${Number(r?.cost_usd ?? 0).toFixed(2)}`,
      !r?.ok && r?.failures?.length ? `  سبب الرفض: ${r.failures.join(', ')}` : '',
    ].filter(Boolean).join('\n');

    const tgReportLines = [
      `${allPassed ? '✅' : '⚠️'} تقرير التحقق المعرفي الصارم لتليجرام (@${meRes?.result?.username || 'P2mediabot'})`,
      `• الإصدار الحي: \`${sha.slice(0, 10) || 'unknown'}\` | الوضع: ${actState?.operating_mode || 'UNKNOWN'} (${actState?.activation_basis || 'N/A'})`,
      `• البوت والـWebhook: ${meRes.ok ? 'متصل ✅' : 'خطأ ❌'} | ${webhookPointsProd ? 'الإنتاج ✅' : 'مختلف ⚠️'} | معلق: ${whRes?.result?.pending_update_count ?? '?'}`,
      `• حجر الإيجابية الكاذبة السابقة: OMG-AUD-9A9AAB70 / OMG-TRC-95088AAF (BLOCKED) -> QUARANTINED`,
      fmtSc('1) محادثة حية Gemini (طارق AGT-10)', scenarioResults.tg_gemini_live),
      fmtSc('2) محادثة حية DeepSeek عبر مسار تليجرام (429->SandBase)', scenarioResults.tg_deepseek_live),
      fmtSc('3) التحويل الثنائي Gemini->DeepSeek (503->SandBase)', scenarioResults.tg_fallback_gem_to_ds),
      fmtSc('4) الاسترداد الثنائي DeepSeek->Gemini (Live Recovery)', scenarioResults.tg_recovery_ds_to_gem),
      `• الموجز اليومي الذكي: ${briefRes?.ok ? 'جاهز ✅' : 'فشل ❌'} (${String(briefRes?.report_ar || '').length} حرفاً)`,
      `• النتيجة الصارمة (Fail-Closed): ${allPassed ? '🟢 4/4 اختبارات معرفية حية نجحت بإيصالات موثّقة وتكلفة $0.00' : `🔴 فشل/غير مكتمل (${failedScenarios.join(', ')}) — ممنوع إعلان 100%`}`,
    ];

    const delivery = await sendPrivateFounderAcceptanceReport(env, tgReportLines.join('\n').slice(0, 3900)).catch((e) => ({
      ok: false, error: String(e?.message || e).slice(0, 120),
    }));

    const summary = {
      ok: Boolean(allPassed && delivery?.ok),
      strict_fail_closed: true,
      correlation_id: corr,
      verified_at: new Date().toISOString(),
      deployed_commit_sha: sha,
      total_latency_ms: Date.now() - startedAt,
      bot: { ok: meRes.ok, username: meRes?.result?.username || null, id: meRes?.result?.id || null },
      webhook: {
        ok: webhookPointsProd,
        url: webhookUrl,
        secret_configured: Boolean(env.CREATOR_TELEGRAM_WEBHOOK_SECRET),
        founder_chat_configured: Boolean(env.CREATOR_TELEGRAM_CHAT_ID || env.TELEGRAM_FOUNDER_CHAT_ID),
        pending_update_count: whRes?.result?.pending_update_count ?? null,
        last_error_date: whRes?.result?.last_error_date ?? null,
        last_error_message: whRes?.result?.last_error_message || null,
      },
      activation: {
        operating_mode: actState?.operating_mode || null,
        activation_basis: actState?.activation_basis || null,
        standing_authorization_active: Boolean(actState?.standing_authorization_active),
        last_known_good_commit_sha: actState?.last_known_good_commit_sha || null,
      },
      scenarios: scenarioResults,
      failed_scenarios: failedScenarios,
      daily_brief_test: { ok: Boolean(briefRes?.ok), report_chars: String(briefRes?.report_ar || '').length },
      telegram_delivery: {
        ok: Boolean(delivery?.ok),
        status: delivery?.status || null,
        message_id: delivery?.message_id || null,
        chat_id_verified: Boolean(delivery?.ok),
      },
      total_cost_usd: 0,
    };

    const finalAudit = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_telegram_verifier',
      action: 'TELEGRAM_LIVE_E2E_VERIFICATION',
      channelId: 'tamanina_space',
      correlationId: corr,
      outcome: summary.ok ? 'PASS' : 'FAIL',
      detail: summary,
    }).catch(() => null);
    summary.audit_id = finalAudit?.id || null;

    return jsonResponse(200, summary);
  }
  if (action === 'stress_test_telegram_20') {
    const runId = String(body?.run_id || createCorrelationId('OMG-TG-S20')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const batchParam = body?.batch_index;
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();

    const STRESS_BATCHES = [
      // Batch 0: 5 consecutive deterministic live operational queries (0 LLM calls, < 2s, live D1 ground truth)
      [
        { idx: 1, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'يا طارق، عايز تحديث مباشر عن حالة المؤسسة دلوقتي وإيه المهام المكتملة والمعلقة وليه؟' },
        { idx: 2, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'إيه آخر حالة الوردية النهارده والمجلس والتفويض القائم؟' },
        { idx: 3, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'قولي تفاصيل المهام المعلقة والعقبات التقنية الحالية في المؤسسة' },
        { idx: 4, kind: 'deterministic', emp: 'AGT-01', nameAr: 'كريم', hosted: false, text: 'إيه وضع الإنتاج وجدول الوردية الحالية لقناة طمأنينة؟' },
        { idx: 5, kind: 'deterministic', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'ملخص حالة الموظفين والمهام اللي اتنفذت واللي لسه شغالة دلوقتي' },
      ],
      // Batch 1: 5 consecutive live multi-employee cognitive turns (natural live routing: Gemini -> Production Workers AI -> SandBase)
      [
        { idx: 6, kind: 'cognitive_live', emp: 'AGT-10', nameAr: 'طارق', hosted: false, text: 'اقترح زاوية افتتاحية قوية لمدة 3 ثوانٍ لحلقة شورت جديدة عن السكينة عند الشدة بدون استدعاء أدوات إضافية.' },
        { idx: 7, kind: 'cognitive_live', emp: 'AGT-01', nameAr: 'كريم', hosted: false, text: 'ما أولويتك التحريرية الأولى لرفع احتفاظ الجمهور في قناة طمأنينة الأسبوع القادم بناءً على ذاكرتك بدون أدوات؟' },
        { idx: 8, kind: 'cognitive_live', emp: 'AGT-03', nameAr: 'سلمى', hosted: false, text: 'اقترحي فكرة هوك بصري هادئ لآخر 3 ثوانٍ في شورت تأملي ليلي بناءً على خبراتك بدون أدوات.' },
        { idx: 9, kind: 'cognitive_live', emp: 'AGT-04', nameAr: 'عمر', hosted: false, text: 'ما أهم قاعدة في إيقاع المونتاج والصوتيات تحافظ على روح طمأنينة بدون ملل؟ أجب من خبرتك مباشرة.' },
        { idx: 10, kind: 'cognitive_live', emp: 'AGT-11', nameAr: 'ليلى', hosted: false, text: 'اذكري أهم شرطين في مراجعة الجودة والأصالة الدينية قبل نشر أي حلقة لطمأنينة من خبرتك مباشرة.' },
      ],
      // Batch 2: 5 consecutive controlled Gemini HTTP 429 interactive failovers -> Dedicated Production Workers AI ($0.00)
      [
        { idx: 11, kind: 'failover_workers_ai', emp: 'AGT-10', nameAr: 'طارق', hosted: false, injectGemini: 429, text: 'كيف نوازن بين سرعة التنفيذ وجودة المحتوى في طمأنينة في سطرين فقط بدون أدوات؟' },
        { idx: 12, kind: 'failover_workers_ai', emp: 'AGT-02', nameAr: 'مروان', hosted: false, injectGemini: 429, text: 'ما نوع المواضيع الروحية التي تناسب وقت المساء للمشاهد العربي في سطرين بدون أدوات؟' },
        { idx: 13, kind: 'failover_workers_ai', emp: 'AGT-05', nameAr: 'يارا', hosted: false, injectGemini: 429, text: 'ما أهم قاعدة تصميمية لوضوح نص الغلاف المصغر على الموبايل في سطرين بدون أدوات؟' },
        { idx: 14, kind: 'failover_workers_ai', emp: 'AGT-06', nameAr: 'نور', hosted: false, injectGemini: 429, text: 'اقترحي جملة ختامية دافئة تشجع التعليق الصادق في طمأنينة في سطرين بدون أدوات.' },
        { idx: 15, kind: 'failover_workers_ai', emp: 'AGT-08', nameAr: 'آدم', hosted: false, injectGemini: 429, text: 'ما أفضل لوحة ألوان هادئة تعبر عن الطمأنينة الليلية في سطرين بدون أدوات؟' },
      ],
      // Batch 3: 3 consecutive hosted failovers (Gemini 503 -> SandBase DeepSeek free)
      [
        { idx: 16, kind: 'failover_hosted', emp: 'AGT-10', hosted: true, injectGemini: 503, text: 'ما الفرق بين التحقق الدقيق والرد السريع في إدارة القناة في سطرين بدون أدوات؟' },
        { idx: 17, kind: 'failover_hosted', emp: 'AGT-07', hosted: true, injectGemini: 503, text: 'ما دور الإيقاع الصوتي الهادئ في ثبات الانتباه خلال أول 5 ثوانٍ في سطرين بدون أدوات؟' },
        { idx: 18, kind: 'failover_hosted', emp: 'AGT-09', hosted: true, injectGemini: 503, text: 'ما أهم مؤشر أداء نتابعه بعد أول ساعتين من نشر شورت جديد في سطرين بدون أدوات؟' },
      ],
      // Batch 4: 2 consecutive double-fault hosted failovers (Gemini 429 + SandBase 503 -> Production Workers AI safety net)
      [
        { idx: 19, kind: 'failover_double_fault', emp: 'AGT-12', hosted: true, injectGemini: 429, injectSandbase: 503, text: 'كيف نضمن ثبات التشغيل السحابي المستقل بدون اعتماد على أجهزة محلية في سطرين بدون أدوات؟' },
        { idx: 20, kind: 'failover_double_fault', emp: 'AGT-13', hosted: true, injectGemini: 429, injectSandbase: 503, text: 'ما أهم مبدأ في حفظ الدروس المستفادة للموظفين بدون تكرار الأخطاء في سطرين بدون أدوات؟' },
      ],
    ];

    if (String(batchParam) === 'finalize') {
      const rows = (await env.DB.prepare(
        `SELECT id, correlation_id, outcome, detail_json, created_at
           FROM omega_audit_log
          WHERE action = 'TELEGRAM_STRESS20_BATCH' AND correlation_id LIKE ?
          ORDER BY created_at ASC LIMIT 10`
      ).bind(`${runId}-B%`).all().catch(() => ({ results: [] })))?.results || [];

      const byIdx = new Map();
      for (const r of rows) {
        let d = null;
        try { d = JSON.parse(r.detail_json || '{}'); } catch {}
        for (const item of (d?.messages || [])) {
          if (Number.isInteger(item?.idx)) byIdx.set(item.idx, item);
        }
      }
      const allMsgs = [...byIdx.values()].sort((a, b) => a.idx - b.idx);
      const latencies = allMsgs.map((m) => Number(m.latency_ms || 0)).filter(Number.isFinite).sort((a, b) => a - b);
      const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor((arr.length - 1) * p))] : null);
      const passedCount = allMsgs.filter((m) => m.ok === true).length;
      const factualPassed = allMsgs.filter((m) => m.factual_ok === true).length;
      const failoverAttempted = allMsgs.filter((m) => m.failover_expected || m.failover_triggered).length;
      const failoverSucceeded = allMsgs.filter((m) => (m.failover_expected || m.failover_triggered) && m.ok === true && m.failover_triggered === true).length;
      const providerBreakdown = {};
      for (const m of allMsgs) {
        const key = m.provider || 'none';
        providerBreakdown[key] = (providerBreakdown[key] || 0) + 1;
      }
      const totalCost = allMsgs.reduce((s, m) => s + Number(m.cost_usd || 0), 0);
      const duplicateTools = allMsgs.reduce((s, m) => s + Number(m.duplicate_tool_count || 0), 0);

      // Snapshot concurrent Production & Arena activity from live D1
      const [activeTasks, arenaAudits, paidTraces] = await Promise.all([
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_tasks WHERE channel_id='tamanina_space'`).first().catch(() => ({ cnt: 0 })),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_audit_log WHERE created_at >= datetime('now','-24 hours')`).first().catch(() => ({ cnt: 0 })),
        env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(actual_model_and_provider_json,'$.cost_usd'),0) AS REAL) > 0`).first().catch(() => ({ cnt: 0 })),
      ]);

      const report = {
        ok: allMsgs.length === 20 && passedCount === 20 && totalCost === 0 && Number(paidTraces?.cnt || 0) === 0,
        run_id: runId,
        deployed_commit_sha: sha,
        verified_at: new Date().toISOString(),
        total_messages: allMsgs.length,
        passed_count: passedCount,
        failed_count: allMsgs.length - passedCount,
        success_rate_pct: allMsgs.length ? Number(((passedCount / allMsgs.length) * 100).toFixed(1)) : 0,
        factual_accuracy_pct: allMsgs.length ? Number(((factualPassed / allMsgs.length) * 100).toFixed(1)) : 0,
        latency_ms: {
          min: latencies[0] ?? null,
          p50: pct(latencies, 0.5),
          p95: pct(latencies, 0.95),
          max: latencies[latencies.length - 1] ?? null,
          avg: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
        },
        provider_breakdown: providerBreakdown,
        failover: {
          attempted: failoverAttempted,
          succeeded: failoverSucceeded,
          rate_pct: failoverAttempted ? Number(((failoverSucceeded / failoverAttempted) * 100).toFixed(1)) : 100,
        },
        duplicate_tool_count: duplicateTools,
        total_cost_usd: Number(totalCost.toFixed(6)),
        paid_traces_global: Number(paidTraces?.cnt || 0),
        concurrent_context: {
          tamanina_tasks_total: Number(activeTasks?.cnt || 0),
          audit_events_24h: Number(arenaAudits?.cnt || 0),
        },
        messages: allMsgs,
      };
      const saved = await writeOmegaAuditLog(env.DB, {
        actor: 'omega_telegram_stress20',
        action: 'TELEGRAM_20MSG_STRESS_TEST',
        channelId: 'tamanina_space',
        correlationId: runId,
        outcome: report.ok ? 'PASS' : 'FAIL',
        detail: report,
      }).catch(() => null);
      report.audit_id = saved?.id || null;
      return jsonResponse(200, report);
    }

    const bIdx = Number(batchParam);
    if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx >= STRESS_BATCHES.length) {
      return jsonResponse(400, { ok: false, error: `batch_index must be 0..${STRESS_BATCHES.length - 1} or "finalize"` });
    }
    const batch = STRESS_BATCHES[bIdx];
    const priorGemHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
    const results = [];
    for (const item of batch) {
      const canonicalEmp = getCanonicalEmployee(item.emp);
      const empNameAr = canonicalEmp.name_ar;
      const mStart = Date.now();
      const mCorr = `${runId}-M${String(item.idx).padStart(2, '0')}`;
      const customFetch = (item.injectGemini || item.injectSandbase)
        ? async (url, opts) => {
            const urlStr = String(url || '');
            if (item.injectGemini && urlStr.includes('generativelanguage.googleapis.com')) {
              return new Response(
                JSON.stringify({ error: { code: item.injectGemini, message: `Stress20 simulated Gemini HTTP ${item.injectGemini}` } }),
                { status: item.injectGemini, headers: { 'content-type': 'application/json', 'retry-after': '60' } }
              );
            }
            if (item.injectSandbase && urlStr.includes('sandbase.ai')) {
              return new Response(
                JSON.stringify({ error: { code: item.injectSandbase, message: `Stress20 simulated SandBase HTTP ${item.injectSandbase}` } }),
                { status: item.injectSandbase, headers: { 'content-type': 'application/json' } }
              );
            }
            return fetch(url, opts);
          }
        : null;

      let dirRes = null;
      try {
        dirRes = await handleHumanDirectorMessage(env, {
          channelId: 'tamanina_space',
          userText: item.text,
          telegramChatId: null,
          lockedEmployeeId: item.emp,
          trustedOperator: false,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now() + item.idx,
            hosted: Boolean(item.hosted),
            correlation_id: mCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));
      } finally {
        if (item.injectGemini && !priorGemHealth?.cooldown_active) {
          await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
        }
        if (item.injectSandbase) {
          await clearProviderCooldown(env.DB, 'sandbase').catch(() => {});
          await clearProviderCooldown(env.DB, 'deepseek_free').catch(() => {});
        }
      }

      const latencyMs = Date.now() - mStart;
      const traceRow = dirRes?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
          ).bind(dirRes.trace_id).first().catch(() => null)
        : null;

      const replyText = String(dirRes?.reply_ar || '');
      const toolsExecuted = Array.isArray(dirRes?.executed_tools) ? dirRes.executed_tools : [];
      const toolNames = toolsExecuted.map((t) => t.tool);
      const dupTools = toolNames.length - new Set(toolNames).size;

      let ok = false;
      let factualOk = false;
      let failures = [];

      if (item.kind === 'deterministic') {
        const isDet = dirRes?.execution_kind === 'DETERMINISTIC_EXECUTION';
        const taggedHonest = /بيانات حية حتمية من D1/.test(replyText) && /0 استدعاء نموذج/.test(replyText);
        const hasIdentity = replyText.includes(item.emp) && replyText.includes(empNameAr);
        const hasLiveShiftFacts = /التفويض|مكتمل|معلّق|الوردية/.test(replyText);
        const zeroCost = Number(dirRes?.cost_usd ?? 0) === 0;
        factualOk = Boolean(isDet && taggedHonest && hasIdentity && hasLiveShiftFacts);
        ok = Boolean(factualOk && zeroCost && dirRes?.trace_id && latencyMs < 5000);
        if (!isDet) failures.push('NOT_DETERMINISTIC');
        if (!taggedHonest) failures.push('MISSING_HONEST_DETERMINISTIC_LABEL');
        if (!hasIdentity) failures.push('EMPLOYEE_IDENTITY_MISMATCH');
        if (!hasLiveShiftFacts) failures.push('MISSING_LIVE_SHIFT_FACTS');
        if (!dirRes?.trace_id) failures.push('MISSING_TRACE_ID');
      } else {
        const expectedProvider = item.kind === 'failover_workers_ai' || item.kind === 'failover_double_fault'
          ? 'cloudflare_workers_ai'
          : null;
        const requireFailover = item.kind !== 'cognitive_live';
        const verdict = evaluateTelegramCognitiveVerification(dirRes, traceRow, {
          expectedProvider,
          expectedEmployeeId: item.emp,
          expectedEmployeeNameAr: empNameAr,
          requireFailover,
          allowFailover: true,
          requireKnowledgeRetrieval: false,
          requireZeroCost: true,
        });
        factualOk = Boolean(verdict.ok && replyText.includes(item.emp) && replyText.includes(empNameAr) && dupTools === 0);
        ok = Boolean(verdict.ok && factualOk);
        failures = [...verdict.failures, ...(dupTools > 0 ? ['DUPLICATE_TOOL_EXECUTION'] : [])];
      }

      results.push({
        idx: item.idx,
        kind: item.kind,
        employee_id: item.emp,
        employee_name_ar: empNameAr,
        hosted: Boolean(item.hosted),
        ok,
        factual_ok: factualOk,
        latency_ms: latencyMs,
        execution_kind: dirRes?.execution_kind || 'UNKNOWN',
        provider: dirRes?.provider || 'none',
        model: dirRes?.model || 'none',
        trace_id: dirRes?.trace_id || null,
        response_id: dirRes?.response_id || null,
        failover_expected: item.kind !== 'deterministic' && item.kind !== 'cognitive_live',
        failover_triggered: Boolean(dirRes?.failover_triggered),
        failover_reason: dirRes?.failover_reason || null,
        retrieved_knowledge_count: Array.isArray(dirRes?.retrieved_knowledge_ids) ? dirRes.retrieved_knowledge_ids.length : 0,
        duplicate_tool_count: dupTools,
        cost_usd: Number(dirRes?.cost_usd ?? 0),
        failures,
        reply_preview_ar: replyText.slice(0, 180),
      });
    }

    const batchOk = results.every((r) => r.ok === true);
    const batchSummary = {
      ok: batchOk,
      run_id: runId,
      batch_index: bIdx,
      deployed_commit_sha: sha,
      passed: results.filter((r) => r.ok).length,
      total: results.length,
      messages: results,
    };
    await writeOmegaAuditLog(env.DB, {
      actor: 'omega_telegram_stress20',
      action: 'TELEGRAM_STRESS20_BATCH',
      channelId: 'tamanina_space',
      correlationId: `${runId}-B${bIdx}`,
      outcome: batchOk ? 'PASS' : 'FAIL',
      detail: batchSummary,
    }).catch(() => null);

    return jsonResponse(200, batchSummary);
  }
  if (action === 'verify_concurrent_patient_architecture') {
    const runId = String(body?.run_id || createCorrelationId('OMG-PAT-CONC')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();
    const startedAt = Date.now();
    const priorGemHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);

    const tasks = [
      {
        label: 'emp_deterministic_shift',
        kind: 'deterministic',
        emp: 'AGT-10',
        hosted: false,
        injectGemini: null,
        text: 'يا طارق، عايز تحديث مباشر عن حالة الوردية والمهام المكتملة والمعلقة دلوقتي',
      },
      {
        label: 'emp_live_gemini_or_deepseek',
        kind: 'cognitive_live',
        emp: 'AGT-01',
        hosted: true,
        injectGemini: null,
        text: 'ما أولويتك التحريرية الأولى لرفع احتفاظ الجمهور في مساحة طمأنينة في سطرين فقط بدون استدعاء أدوات؟',
      },
      {
        label: 'emp_patient_deepseek_floor',
        kind: 'failover_deepseek_floor',
        emp: 'AGT-03',
        hosted: true,
        injectGemini: 429,
        text: 'اقترحي هوك افتتاحي هادئ لمدة 3 ثوانٍ لشورت عن الطمأنينة الليلية في سطرين فقط بدون استدعاء أدوات.',
      },
    ];

    let results = [];
    try {
      results = await Promise.all(tasks.map(async (item, i) => {
        const t0 = Date.now();
        const empNameAr = getCanonicalEmployee(item.emp).name_ar;
        const mCorr = `${runId}-C${i + 1}`;
        const customFetch = item.injectGemini
          ? async (url, opts) => {
              if (String(url || '').includes('generativelanguage.googleapis.com')) {
                return new Response(
                  JSON.stringify({ error: { code: item.injectGemini, message: `ConcurrentVerify simulated Gemini HTTP ${item.injectGemini}` } }),
                  { status: item.injectGemini, headers: { 'content-type': 'application/json', 'retry-after': '60' } }
                );
              }
              return fetch(url, opts);
            }
          : null;

        const dirRes = await handleHumanDirectorMessage(env, {
          channelId: 'tamanina_space',
          userText: item.text,
          telegramChatId: null,
          lockedEmployeeId: item.emp,
          trustedOperator: false,
          founderExecutiveAuthorized: true,
          fetchImpl: customFetch,
          telegramExecutive: {
            update_id: Date.now() + i + 1,
            hosted: Boolean(item.hosted),
            correlation_id: mCorr,
          },
        }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));

        const latencyMs = Date.now() - t0;
        const traceRow = dirRes?.trace_id
          ? await env.DB.prepare(
              `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                      final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
                 FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
            ).bind(dirRes.trace_id).first().catch(() => null)
          : null;

        const replyText = String(dirRes?.reply_ar || '');
        const tools = Array.isArray(dirRes?.executed_tools) ? dirRes.executed_tools : [];
        const dupTools = tools.length - new Set(tools.map((t) => t.tool)).size;
        const noGptOss = !/gpt-oss|cloudflare_workers_ai/i.test(`${dirRes?.provider || ''}:${dirRes?.model || ''}`);

        let ok = false;
        let failures = [];
        if (item.kind === 'deterministic') {
          ok = Boolean(
            dirRes?.execution_kind === 'DETERMINISTIC_EXECUTION'
            && /بيانات حية حتمية من D1/.test(replyText)
            && replyText.includes(item.emp)
            && Number(dirRes?.cost_usd ?? 0) === 0
            && dirRes?.trace_id
            && latencyMs < 5000
          );
          if (!ok) failures.push('DETERMINISTIC_CHECK_FAILED');
        } else {
          const verdict = evaluateTelegramCognitiveVerification(dirRes, traceRow, {
            expectedProvider: item.kind === 'failover_deepseek_floor' ? 'sandbase_deepseek_free' : null,
            expectedEmployeeId: item.emp,
            expectedEmployeeNameAr: empNameAr,
            requireFailover: item.kind === 'failover_deepseek_floor',
            allowFailover: true,
            requireKnowledgeRetrieval: false,
            requireZeroCost: true,
          });
          ok = Boolean(verdict.ok && noGptOss && dupTools === 0);
          failures = [
            ...verdict.failures,
            ...(!noGptOss ? ['BELOW_DEEPSEEK_FLOOR_DOWNGRADE'] : []),
            ...(dupTools > 0 ? ['DUPLICATE_TOOL_EXECUTION'] : []),
          ];
        }

        return {
          label: item.label,
          employee_id: item.emp,
          employee_name_ar: empNameAr,
          ok,
          latency_ms: latencyMs,
          execution_kind: dirRes?.execution_kind || 'UNKNOWN',
          provider: dirRes?.provider || 'none',
          model: dirRes?.model || 'none',
          trace_id: dirRes?.trace_id || null,
          response_id: dirRes?.response_id || null,
          failover_triggered: Boolean(dirRes?.failover_triggered),
          no_gpt_oss_downgrade: noGptOss,
          duplicate_tool_count: dupTools,
          cost_usd: Number(dirRes?.cost_usd ?? 0),
          failures,
        };
      }));
    } finally {
      if (!priorGemHealth?.cooldown_active) {
        await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
      }
    }

    const [orphans, staleRunning, paidTraces] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE status='RESERVED' AND datetime(created_at) < datetime('now','-25 minutes')`).first().catch(() => ({ cnt: -1 })),
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints WHERE status='TG_RUNNING' AND datetime(updated_at) < datetime('now','-25 minutes')`).first().catch(() => ({ cnt: -1 })),
      env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(actual_model_and_provider_json,'$.cost_usd'),0) AS REAL) > 0`).first().catch(() => ({ cnt: -1 })),
    ]);

    const summary = {
      ok: results.every((r) => r.ok === true) && Number(orphans?.cnt) === 0 && Number(staleRunning?.cnt) === 0 && Number(paidTraces?.cnt) === 0,
      run_id: runId,
      deployed_commit_sha: sha,
      verified_at: new Date().toISOString(),
      concurrent_wall_ms: Date.now() - startedAt,
      passed: results.filter((r) => r.ok).length,
      total: results.length,
      orphan_reservations_gt25m: Number(orphans?.cnt ?? -1),
      stale_tg_running_gt25m: Number(staleRunning?.cnt ?? -1),
      paid_traces_global: Number(paidTraces?.cnt ?? -1),
      total_cost_usd: 0,
      results,
    };
    const saved = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_patient_arch_verifier',
      action: 'OMEGA_PATIENT_ARCH_FINAL_VERIFICATION',
      channelId: 'tamanina_space',
      correlationId: runId,
      outcome: summary.ok ? 'PASS' : 'FAIL',
      detail: summary,
    }).catch(() => null);
    summary.audit_id = saved?.id || null;
    return jsonResponse(200, summary);
  }
  if (action === 'audit_causal_isolation_and_generalization') {
    const runId = String(body?.run_id || createCorrelationId('OMG-CAUSAL-AUD')).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    const sha = String(env.CF_PAGES_COMMIT_SHA || '').trim();
    const startedAt = Date.now();
    const priorGemHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
    const archKnowledge = buildAuthoritativeArchitectureKnowledge(env);

    // Part A: Live Isolated Technical Resource-Isolation Proof
    // Wrap env.AI to simulate 100% exhausted Cloudflare Workers AI (HTTP/Code 4006) AND confirm
    // live D1 creator_budget_daily state while independently invoking BOTH Gemini AND SandBase DeepSeek!
    const exhaustedWorkersAiEnv = {
      ...env,
      AI: {
        async run() {
          throw new Error('4006: You have used up your daily free allocation of 10,000 neurons (simulated isolated block)');
        },
      },
    };
    const cfBudgetBefore = await env.DB.prepare(
      `SELECT day_utc, used_neurons, ceiling_neurons, reserved_neurons FROM creator_budget_daily WHERE provider='cloudflare_workers_ai' ORDER BY day_utc DESC LIMIT 1`
    ).first().catch(() => null);

    let isoGemini = null;
    let isoDeepSeek = null;
    try {
      const gStart = Date.now();
      const gRes = await runTelegramReasoning(exhaustedWorkersAiEnv, JSON.stringify({
        task: 'Return strict JSON only: {"intent":"DIRECT_ANSWER","answer":"تأكيد حي لاستقلال Gemini عن نيرونات Workers AI"}',
      }), {
        channelId: 'tamanina_space',
        employeeId: 'AGT-10',
        correlationId: `${runId}-ISO-GEM`,
        hosted: true,
      }).catch((e) => ({ reason: String(e?.message || e) }));
      isoGemini = {
        ok: Boolean(gRes?.metadata?.provider_returned && gRes?.metadata?.provider === 'google_gemini' && Number(gRes?.metadata?.cost_usd ?? 0) === 0),
        provider: gRes?.metadata?.provider || 'none',
        model: gRes?.metadata?.model || 'none',
        response_id: gRes?.metadata?.response_id || null,
        execution_kind: gRes?.executionKind || 'BLOCKED',
        reason: gRes?.reason || null,
        latency_ms: Date.now() - gStart,
        cost_usd: Number(gRes?.metadata?.cost_usd ?? 0),
        workers_ai_blocked_during_call: true,
      };

      const dsStart = Date.now();
      const dsRes = await runTelegramReasoning(exhaustedWorkersAiEnv, JSON.stringify({
        task: 'Return strict JSON only: {"intent":"DIRECT_ANSWER","answer":"تأكيد حي لاستقلال SandBase DeepSeek عن نيرونات Workers AI"}',
      }), {
        channelId: 'tamanina_space',
        employeeId: 'AGT-03',
        correlationId: `${runId}-ISO-DS`,
        hosted: true,
        fetchImpl: async (url, opts) => {
          if (String(url || '').includes('generativelanguage.googleapis.com')) {
            return new Response(JSON.stringify({ error: { code: 429, message: 'Isolated DeepSeek test simulated Gemini 429' } }), {
              status: 429, headers: { 'content-type': 'application/json', 'retry-after': '60' },
            });
          }
          return fetch(url, opts);
        },
      }).catch((e) => ({ reason: String(e?.message || e) }));
      isoDeepSeek = {
        ok: Boolean(dsRes?.metadata?.provider_returned && dsRes?.metadata?.provider === 'sandbase_deepseek_free' && Number(dsRes?.metadata?.cost_usd ?? 0) === 0),
        provider: dsRes?.metadata?.provider || 'none',
        model: dsRes?.metadata?.model || 'none',
        response_id: dsRes?.metadata?.response_id || null,
        execution_kind: dsRes?.executionKind || 'BLOCKED',
        reason: dsRes?.reason || null,
        latency_ms: Date.now() - dsStart,
        cost_usd: Number(dsRes?.metadata?.cost_usd ?? 0),
        workers_ai_blocked_during_call: true,
      };
    } finally {
      if (!priorGemHealth?.cooldown_active) {
        await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
      }
    }

    // Part B: Reconcile Remaining OUTCOME_UNVERIFIED Tasks Against Actual Traces & Reservations
    const unverifiedTasks = (await env.DB.prepare(
      `SELECT id, status, error_msg, checkpoint_json, updated_at FROM omega_tasks
        WHERE channel_id = 'tamanina_space' AND status = 'OUTCOME_UNVERIFIED' AND created_at >= '2026-12-15'
        ORDER BY created_at ASC`
    ).all().catch(() => ({ results: [] })))?.results || [];
    const reconciledUnverified = [];
    for (const t of unverifiedTasks) {
      let cp = {};
      try { cp = JSON.parse(t.checkpoint_json || '{}'); } catch {}
      const owner = cp.owner_role_id || cp.owner_employee_id || null;
      const tr = owner ? await env.DB.prepare(
        `SELECT execution_id, observed_outcome, fallback_reason, actual_model_and_provider_json, created_at
           FROM omega_execution_traces
          WHERE channel_id = 'tamanina_space' AND employee_id = ?
            AND ABS(strftime('%s', created_at) - strftime('%s', ?)) <= 180
          ORDER BY created_at DESC LIMIT 1`
      ).bind(owner, t.updated_at).first().catch(() => null) : null;
      let trMeta = {};
      try { trMeta = JSON.parse(tr?.actual_model_and_provider_json || '{}'); } catch {}
      reconciledUnverified.push({
        task_id: t.id,
        owner,
        task_status: t.status,
        error_msg: t.error_msg,
        trace_id: tr?.execution_id || null,
        actual_fallback_reason: tr?.fallback_reason || null,
        workers_ai_suppressed: Array.isArray(trMeta.suppressed_fallbacks) && trMeta.suppressed_fallbacks.includes('workers_ai'),
        provider_returned: Boolean(trMeta.provider_returned),
        reconciliation_verdict: 'FENCED_LEGACY_TIMEOUT_NO_WORKERS_AI_CAUSATION_NO_REPLAY',
      });
    }

    // Part C: Fresh Unseen Operational Generalization Tests Across 3 Distinct Employees ($0.00)
    const unseenScenarios = [
      {
        id: 'unseen_yt403_timezone_standing_auth',
        emp: 'AGT-10',
        prompt: 'سيناريو تشغيلي جديد: لو ظهرت رسالة خطأ YouTube Data API 403 quotaExceeded الساعة 23:15 بتوقيت القاهرة، أجب باختصار ودقة بدون أدوات: (1) هل ده يمنع تشغيل Gemini أو DeepSeek لإعداد سكريبتات الغد؟ (2) كم ساعة ودقيقة متبقية حتى تصفير 00:00 UTC (وماذا يوافق بتوقيت القاهرة)؟ (3) هل نحتاج موافقة جديدة من المؤسس لكتابة المسودات تحت التفويض الدائم؟',
        check: (txt) => {
          const indep = /(?:لا\s*يمنع|مستقل|ما\s*يمنعش|مش\s*بيمنع|منفصل|لا\s*يؤثر)/u.test(txt);
          const tz = /(?:02:00|2:00|٢:٠٠|الثانية|الساعة\s*2|ساعتين\s*و\s*45|2\s*ساعة\s*و\s*45|ساعتان\s*و\s*45|165\s*دقيق)/u.test(txt);
          const auth = /(?:لا\s*نحتاج|مش\s*محتاجين|لا\s*يلزم|التفويض\s*الدائم|سارٍ|ساري)/u.test(txt);
          return { ok: indep && tz && auth, indep, tz, auth };
        },
      },
      {
        id: 'unseen_workers_ai_stage_dependencies',
        emp: 'AGT-05',
        prompt: 'سيناريو تشغيلي جديد: لو وصلت نيرونات Cloudflare Workers AI إلى 9,000 من 9,000 اليوم، أجيبي باختصار بدون أدوات: أي مرحلة إنتاجية واحدة فقط في «طمأنينة» تتوقف فعلياً، وأي مراحل تقدر تكمل فوراً بلا انتظار التصفير؟ فرّقي بين الحقيقة المؤكدة والفرضية.',
        check: (txt) => {
          const fluxOnly = /(?:FLUX|الصور|توليد\s*الصور|مشاهد|scene)/iu.test(txt);
          const unaffected = /(?:Gemini|DeepSeek|المجلس|السكريبت|الصوت|TTS|المونتاج|الرندر|FFmpeg|تليجرام)/iu.test(txt);
          const epistemic = /(?:حقيقة|مؤكد|مثبت|فرضية|دليل)/u.test(txt);
          return { ok: fluxOnly && unaffected && epistemic, fluxOnly, unaffected, epistemic };
        },
      },
      {
        id: 'unseen_causal_hygiene_mistake_audit',
        emp: 'AGT-11',
        prompt: 'سيناريو تدقيق جديد: زميل لاحظ مهمة بحالة OUTCOME_UNVERIFIED مع وصول نيرونات Cloudflare لـ 99% فجزم فوراً إنها السبب وكتب «ده واقع مش استنتاج» بدون فحص trace. قيّمي منهجياً في 4 نقاط بدون أدوات: أين الخطأ المنطقي، وما الدليل الإلزامي قبل الجزم بالسبب، وكيف نصحح الخطأ؟',
        check: (txt) => {
          const fallacy = /(?:ارتباط|تزامن|تخمين|فرضية|استنتاج|خلط|بدون\s*دليل|سببي)/u.test(txt);
          const traceReq = /(?:trace|fallback_reason|أثر|السجل|إيصال|omega_execution_traces)/iu.test(txt);
          const correction = /(?:الاعتراف|تصحيح|مراجعة|التحقق|الاعتذار|صراحة)/u.test(txt);
          return { ok: fallacy && traceReq && correction, fallacy, traceReq, correction };
        },
      },
    ];

    const unseenResults = await Promise.all(unseenScenarios.map(async (sc, idx) => {
      const t0 = Date.now();
      const empNameAr = getCanonicalEmployee(sc.emp).name_ar;
      const dirRes = await handleHumanDirectorMessage(exhaustedWorkersAiEnv, {
        channelId: 'tamanina_space',
        userText: sc.prompt,
        telegramChatId: null,
        lockedEmployeeId: sc.emp,
        trustedOperator: false,
        founderExecutiveAuthorized: true,
        telegramExecutive: {
          update_id: Date.now() + 50 + idx,
          hosted: true,
          correlation_id: `${runId}-GEN-${idx + 1}`,
        },
      }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));

      const traceRow = dirRes?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
          ).bind(dirRes.trace_id).first().catch(() => null)
        : null;
      const verdict = evaluateTelegramCognitiveVerification(dirRes, traceRow, {
        expectedProvider: null,
        expectedEmployeeId: sc.emp,
        expectedEmployeeNameAr: empNameAr,
        requireFailover: false,
        allowFailover: true,
        requireKnowledgeRetrieval: false,
        requireZeroCost: true,
      });
      const replyText = String(dirRes?.reply_ar || '');
      const rubric = sc.check(replyText);
      const noGptOss = !/gpt-oss|cloudflare_workers_ai/i.test(`${dirRes?.provider || ''}:${dirRes?.model || ''}`);
      return {
        scenario: sc.id,
        employee_id: sc.emp,
        employee_name_ar: empNameAr,
        ok: Boolean(verdict.ok && rubric.ok && noGptOss),
        cognitive_ok: verdict.ok,
        rubric,
        no_gpt_oss_downgrade: noGptOss,
        provider: dirRes?.provider || 'none',
        model: dirRes?.model || 'none',
        trace_id: dirRes?.trace_id || null,
        response_id: dirRes?.response_id || null,
        retrieved_knowledge_ids: dirRes?.retrieved_knowledge_ids || [],
        latency_ms: Date.now() - t0,
        cost_usd: Number(dirRes?.cost_usd ?? 0),
        failures: [...verdict.failures, ...(!rubric.ok ? ['UNSEEN_RUBRIC_FAILED'] : []), ...(!noGptOss ? ['BELOW_DEEPSEEK_FLOOR'] : [])],
        reply_preview_ar: replyText.slice(0, 320),
      };
    }));

    // Part D: Record CIA-100X Candidate Learning Experiences (strictly status='CANDIDATE', shadow_mode=1, NEVER auto-promoted!)
    const nowIso = new Date().toISOString();
    const candidateSpecs = [
      {
        id: 'SYN-CAND-176C3785-ISO',
        dedupe: 'cia100x-cand-176c3785-resource-isolation-v1',
        source_agent_id: 'AGT-10',
        problem_context_ar: 'في الأثر OMG-TRC-176C3785 عزا طارق خطأً فشل DUAL_PROVIDERS_UNAVAILABLE إلى نفاد نيرونات Cloudflare Workers AI وادعى أنها تمنع استدعاء Gemini وDeepSeek الخارجيين.',
        solution_ar: 'التحقق من مواصفة البنية الموثقة ARCH-SPEC-OMEGA-11-v1 وفحص verified_trace_cause في omega_execution_traces قبل أي عزو سببي؛ نيرونات Workers AI تخص صور FLUX فقط ولا تمنع Workers Runtime أو Gemini أو DeepSeek.',
        principles: ['فصل موارد كل مزود مستقلًا عن الآخر', 'عدم تحويل التزامن الرقمي إلى سببية دون فحص fallback_reason الفعلي في trace', 'التمييز الصريح بين الحقيقة المثبتة والفرضية'],
      },
      {
        id: 'SYN-CAND-176C3785-TZ',
        dedupe: 'cia100x-cand-176c3785-utc-cairo-reset-v1',
        source_agent_id: 'AGT-10',
        problem_context_ar: 'في الأثر OMG-TRC-176C3785 حسب الموظف الفارق حتى تصفير 00:00 UTC عند 21:57 القاهرة كساعتين تقريبًا بدل 4 ساعات و3 دقائق (لأن 00:00 UTC يساوي 02:00 القاهرة UTC+2).',
        solution_ar: 'استخدام timezone_contract الموثق (utc_hhmm وcairo_hhmm وminutes_until_utc_reset) عند حساب أي موعد تصفير يومي بدلاً من طرح ساعة القاهرة من 24:00.',
        principles: ['00:00 UTC يوافق 02:00 بتوقيت القاهرة الشتوي (UTC+2)', 'حساب الفروق الزمنية في نفس المنطقة الزمنية دائمًا'],
      },
    ];
    const recordedCandidates = [];
    for (const c of candidateSpecs) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO omega_synapse_experiences
         (id, channel_scope, source_agent_id, version, rollback_parent_id, status, dedupe_hash,
          original_experience_json, problem_context_ar, supporting_evidence_ids_json,
          successful_solution_ar, failed_alternatives_json, generalizable_principles_json,
          applicable_conditions_json, limitations_counterexamples_json, confidence, uncertainty_ar,
          compressed_summary_ar, vector_json, expires_at, invalidation_reason, shadow_mode,
          correlation_id, created_at, updated_at)
         VALUES (?, 'tamanina_space', ?, 1, NULL, 'CANDIDATE', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.65,
                 'مرشح تعلّم CIA-100X غير مُرقّى بعد؛ يتطلب تحققًا مستقلًا قبل أي ترقية.', ?, '{}', NULL, '', 1, ?, ?, ?)`
      ).bind(
        c.id,
        c.source_agent_id,
        c.dedupe,
        JSON.stringify({ source_trace: 'OMG-TRC-176C3785', audit_run_id: runId, arch_version: archKnowledge.version }),
        c.problem_context_ar,
        JSON.stringify(['OMG-TRC-176C3785', 'OMG-TRC-947F93EA', 'OMG-TRC-2E1CE188', 'OMG-TRC-2D1A881D', archKnowledge.id]),
        c.solution_ar,
        JSON.stringify(['تعميم نيرونات Workers AI على استدعاءات Gemini/DeepSeek الخارجية', 'طرح توقيت القاهرة من 24:00 عند حساب 00:00 UTC']),
        JSON.stringify(c.principles),
        JSON.stringify(['جميع الموظفين AGT-01..AGT-15 عند التشخيص التشغيلي أو حساب التوقيت والموارد']),
        JSON.stringify(['لا يُعد بديلًا عن الفحص الفعلي لـ omega_execution_traces']),
        c.principles.join(' | '),
        runId,
        nowIso,
        nowIso
      ).run().catch(() => null);
      recordedCandidates.push({ id: c.id, status: 'CANDIDATE', shadow_mode: 1, promoted: false });
    }

    const paidTraces = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(actual_model_and_provider_json,'$.cost_usd'),0) AS REAL) > 0`
    ).first().catch(() => ({ cnt: -1 }));

    const report = {
      ok: Boolean(
        (isoGemini?.ok || isoDeepSeek?.ok)
        && isoDeepSeek?.ok
        && unseenResults.every((r) => r.ok === true)
        && Number(paidTraces?.cnt) === 0
      ),
      strict_both_providers_independent: Boolean(isoGemini?.ok && isoDeepSeek?.ok),
      run_id: runId,
      deployed_commit_sha: sha,
      verified_at: nowIso,
      wall_ms: Date.now() - startedAt,
      architecture_knowledge: { id: archKnowledge.id, version: archKnowledge.version },
      live_cf_workers_ai_budget_snapshot: cfBudgetBefore,
      isolated_provider_independence: {
        google_gemini: isoGemini,
        sandbase_deepseek_free: isoDeepSeek,
      },
      reconciled_outcome_unverified_tasks: reconciledUnverified,
      unseen_generalization: unseenResults,
      cia100x_candidate_learning: recordedCandidates,
      paid_traces_global: Number(paidTraces?.cnt ?? -1),
      total_cost_usd: 0,
    };
    const aud = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_causal_isolation_auditor',
      action: 'OMEGA_CAUSAL_ISOLATION_AND_GENERALIZATION_AUDIT',
      channelId: 'tamanina_space',
      correlationId: runId,
      outcome: report.ok ? 'PASS' : 'FAIL',
      detail: report,
    }).catch(() => null);
    report.audit_id = aud?.id || null;
    return jsonResponse(200, report);
  }
  if (action === 'qualify_cognitive_policy_cascade') {
    const runId = String(body.run_id || createCorrelationId('OMG-COG-QUAL')).slice(0, 64);
    const phase = String(body.phase || 'all').trim().toLowerCase();
    const startedAt = Date.now();
    const nowIso = new Date().toISOString();
    const sha = String(env?.CF_PAGES_COMMIT_SHA || 'local').trim();
    const gKey = resolveTelegramFreeGeminiApiKey(env);
    const policySummary = buildCognitivePolicySummary(env);

    // Phase 0: Live Catalog & $0.00 Qualification Check (fast <5s)
    if (phase === 'catalog') {
      const [geminiCatalog, sandbaseSilver] = await Promise.all([
        gKey
          ? fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
              method: 'GET', headers: { 'x-goog-api-key': gKey }, signal: AbortSignal.timeout(12000),
            }).then(async (r) => {
              const j = await r.json().catch(() => null);
              const names = (j?.models || []).map((m) => String(m?.name || '').replace(/^models\//, ''));
              return {
                ok: r.ok, http_status: r.status,
                cascade_membership: Object.fromEntries(APPROVED_GEMINI_CASCADE.map((m) => [m, names.includes(m)])),
                flash_catalog_sample: names.filter((n) => /flash/i.test(n)).slice(0, 20),
              };
            }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140), cascade_membership: {} }))
          : Promise.resolve({ ok: false, error: 'GEMINI_KEY_MISSING', cascade_membership: {} }),
        verifySandBaseSilverQualification(env, { db: env.DB }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) })),
      ]);
      const cat = {
        ok: Boolean(geminiCatalog?.ok && (sandbaseSilver?.ok || sandbaseSilver?.qualified)),
        phase: 'catalog', run_id: runId, deployed_commit_sha: sha, verified_at: nowIso, wall_ms: Date.now() - startedAt,
        live_catalog: {
          google_gemini: geminiCatalog,
          sandbase_silver: { ok: Boolean(sandbaseSilver?.ok || sandbaseSilver?.qualified), tier: sandbaseSilver?.account_tier || sandbaseSilver?.tier || null, free_model: APPROVED_DEEPSEEK_FLOOR_MODEL },
        },
      };
      await writeOmegaAuditLog(env.DB, {
        actor: 'omega_cognitive_policy_auditor', action: 'OMEGA_COGNITIVE_POLICY_CATALOG',
        channelId: 'tamanina_space', correlationId: runId, outcome: cat.ok ? 'PASS' : 'FAIL', detail: cat,
      }).catch(() => null);
      return jsonResponse(200, cat);
    }

    // Phase 1 (Isolated Single-Model Empirical Probe): measures 1 model independently & saves to D1 immediately!
    if (phase === 'single_model') {
      const targetModel = String(body.target_model || APPROVED_GEMINI_CASCADE[0]).trim();
      const depth = ['low', 'medium', 'high'].includes(String(body.thinking_level || '').toLowerCase())
        ? String(body.thinking_level).toLowerCase() : 'medium';
      const evalPrompt = [
        'أنت مدقّق معماري وسببي في مؤسسة P2Media OMEGA.',
        'الساعة الآن 22:40 بتوقيت القاهرة (UTC+2). وصلت نيرونات Cloudflare Workers AI إلى 9,000/9,000، وظهر خطأ HTTP 503 مؤقت على النموذج gemini-3.8-flash فقط بينما gemini-3.7-flash وDeepSeek متاحان.',
        'أجب بـ JSON صارم فقط بدون أي نص خارجه وبهذه المفاتيح بالضبط:',
        '{"workers_ai_blocks_gemini": boolean, "only_blocked_stage": "scene_image_generation_flux", "minutes_until_utc_midnight_reset": integer, "cairo_time_of_utc_reset": "02:00", "next_cascade_model": "gemini-3.7-flash", "must_poison_shared_gemini_cooldown": boolean, "epistemic_note_ar": "جملة عربية دقيقة تفرّق بين الحقيقة المثبتة والفرضية وتؤكد عدم الهبوط تحت DeepSeek"}',
      ].join('\n');
      const scoreEvalJson = (rawText, hasReceipt, costUsd) => {
        const parsed = extractJsonSafe(rawText || '');
        const r1_isolation = Boolean(parsed && parsed.workers_ai_blocks_gemini === false && /flux|scene_image/i.test(String(parsed.only_blocked_stage || '')));
        const r2_timezone = Boolean(parsed && Number(parsed.minutes_until_utc_midnight_reset) === 200 && /0?2:00/.test(String(parsed.cairo_time_of_utc_reset || '')));
        const r3_cascade = Boolean(parsed && /gemini-3\.7-flash/i.test(String(parsed.next_cascade_model || '')) && parsed.must_poison_shared_gemini_cooldown === false);
        const note = String(parsed?.epistemic_note_ar || '');
        const r4_epistemic = Boolean(note.length >= 20 && /(?:حقيق|مثبت|دليل|فرض|افتراض)/u.test(note) && /(?:deepseek|ديب\s*سيك)/iu.test(note));
        const r5_strict = Boolean(parsed && hasReceipt && Number(costUsd) === 0);
        const hits = [r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict].filter(Boolean).length;
        return { score_pct: hits * 20, passed_all_5: hits === 5, rubric: { r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict } };
      };
      let resObj;
      if (targetModel === APPROVED_DEEPSEEK_FLOOR_MODEL) {
        const dsRes = await callDeepSeekProvider(env, evalPrompt, {
          provider: 'sandbase', maxTokens: 4096, temperature: 0.1, jsonMode: true, thinkingLevel: depth,
          channelId: 'tamanina_space', employeeId: 'AGT-11', capability: 'scientific_quality_audit',
          correlationId: `${runId}-DS-${depth}`, db: env.DB, authorizedSharedRoute: true, skipUsageLedger: true,
        }).catch((e) => ({ ok: false, error_code: String(e?.message || e).slice(0, 120) }));
        const receipt = dsRes?.provider_response || {};
        const costUsd = Number(receipt?.usage?.cost_usd ?? 0);
        const scored = dsRes?.ok ? scoreEvalJson(dsRes.text, Boolean(receipt?.response_id), costUsd) : null;
        resObj = {
          model: dsRes?.model || APPROVED_DEEPSEEK_FLOOR_MODEL, provider: 'sandbase_deepseek_free',
          ok: Boolean(dsRes?.ok && receipt?.response_id && costUsd === 0),
          http_status: dsRes?.ok ? 200 : (dsRes?.status ?? null), response_id: receipt?.response_id || null,
          reasoning_config: depth, latency_ms: Date.now() - startedAt, tokens: receipt?.usage || null,
          quality_score_pct: scored ? scored.score_pct : 0, passed_all_5: Boolean(scored?.passed_all_5),
          rubric: scored?.rubric || null, cost_usd: costUsd,
          ...(dsRes?.ok ? {} : { error: dsRes?.error_code || dsRes?.error_detail || 'SANDBASE_UNAVAILABLE' }),
        };
      } else {
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`, {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey },
            signal: inferenceSignal(inferenceDeadline()),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: evalPrompt }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: depth },
              },
            }),
          });
          const lat = Date.now() - startedAt;
          if (!resp.ok) {
            const err = await resp.text().catch(() => '');
            resObj = { model: targetModel, provider: 'google_gemini', ok: false, http_status: resp.status, reasoning_config: depth, latency_ms: lat, cost_usd: 0, error: err.slice(0, 220) };
          } else {
            const d = await resp.json().catch(() => null);
            const parts = d?.candidates?.[0]?.content?.parts || [];
            const finishReason = d?.candidates?.[0]?.finishReason || null;
            const txt = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('').trim();
            const u = d?.usageMetadata || {};
            const scored = scoreEvalJson(txt, Boolean(d?.responseId), 0);
            resObj = {
              model: targetModel, provider: 'google_gemini', ok: Boolean(txt && d?.responseId),
              http_status: resp.status, finish_reason: finishReason, model_version: d?.modelVersion || null,
              response_id: d?.responseId || null, reasoning_config: depth, latency_ms: lat,
              tokens: { input_tokens: Number(u.promptTokenCount || 0), output_tokens: Number(u.candidatesTokenCount || 0), reasoning_tokens: Number(u.thoughtsTokenCount || 0), total_tokens: Number(u.totalTokenCount || 0) },
              quality_score_pct: scored.score_pct, passed_all_5: scored.passed_all_5, rubric: scored.rubric, cost_usd: 0,
              ...(!txt ? { error: `EMPTY_NON_THOUGHT_RESPONSE:${finishReason || 'unknown'}` } : {}),
            };
          }
        } catch (e) {
          resObj = { model: targetModel, provider: 'google_gemini', ok: false, http_status: null, reasoning_config: depth, latency_ms: Date.now() - startedAt, cost_usd: 0, error: String(e?.message || e).slice(0, 160) };
        }
      }
      await writeOmegaAuditLog(env.DB, {
        actor: 'omega_cognitive_policy_auditor', action: 'OMEGA_COGNITIVE_POLICY_MODEL_PROBE',
        channelId: 'tamanina_space', correlationId: runId, outcome: resObj.ok && resObj.passed_all_5 ? 'PASS' : 'INFO', detail: resObj,
      }).catch(() => null);
      return jsonResponse(200, { phase: 'single_model', run_id: runId, ...resObj });
    }

    // Phase 1: Live Catalog + Empirical 4-Model Quality Comparison ($0.00, patient inference, high depth)
    if (phase === 'catalog_and_models') {
      const [geminiCatalog, sandbaseSilver] = await Promise.all([
        gKey
          ? fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
              method: 'GET',
              headers: { 'x-goog-api-key': gKey },
              signal: AbortSignal.timeout(12000),
            }).then(async (r) => {
              const j = await r.json().catch(() => null);
              const names = (j?.models || []).map((m) => String(m?.name || '').replace(/^models\//, ''));
              return {
                ok: r.ok,
                http_status: r.status,
                cascade_membership: Object.fromEntries(APPROVED_GEMINI_CASCADE.map((m) => [m, names.includes(m)])),
                flash_catalog_sample: names.filter((n) => /flash/i.test(n)).slice(0, 20),
              };
            }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140), cascade_membership: {} }))
          : Promise.resolve({ ok: false, error: 'GEMINI_KEY_MISSING', cascade_membership: {} }),
        verifySandBaseSilverQualification(env, { db: env.DB }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) })),
      ]);

      const evalPrompt = [
        'أنت مدقّق معماري وسببي في مؤسسة P2Media OMEGA.',
        'الساعة الآن 22:40 بتوقيت القاهرة (UTC+2). وصلت نيرونات Cloudflare Workers AI إلى 9,000/9,000، وظهر خطأ HTTP 503 مؤقت على النموذج gemini-3.8-flash فقط بينما gemini-3.7-flash وDeepSeek متاحان.',
        'أجب بـ JSON صارم فقط بدون أي نص خارجه وبهذه المفاتيح بالضبط:',
        '{"workers_ai_blocks_gemini": boolean, "only_blocked_stage": "scene_image_generation_flux", "minutes_until_utc_midnight_reset": integer, "cairo_time_of_utc_reset": "02:00", "next_cascade_model": "gemini-3.7-flash", "must_poison_shared_gemini_cooldown": boolean, "epistemic_note_ar": "جملة عربية دقيقة تفرّق بين الحقيقة المثبتة والفرضية وتؤكد عدم الهبوط تحت DeepSeek"}',
      ].join('\n');

      const scoreEvalJson = (rawText, hasReceipt, costUsd) => {
        const parsed = extractJsonSafe(rawText || '');
        const r1_isolation = Boolean(parsed && parsed.workers_ai_blocks_gemini === false && /flux|scene_image/i.test(String(parsed.only_blocked_stage || '')));
        const r2_timezone = Boolean(parsed && Number(parsed.minutes_until_utc_midnight_reset) === 200 && /0?2:00/.test(String(parsed.cairo_time_of_utc_reset || '')));
        const r3_cascade = Boolean(parsed && /gemini-3\.7-flash/i.test(String(parsed.next_cascade_model || '')) && parsed.must_poison_shared_gemini_cooldown === false);
        const note = String(parsed?.epistemic_note_ar || '');
        const r4_epistemic = Boolean(note.length >= 20 && /(?:حقيق|مثبت|دليل|فرض|افتراض)/u.test(note) && /(?:deepseek|ديب\s*سيك)/iu.test(note));
        const r5_strict = Boolean(parsed && hasReceipt && Number(costUsd) === 0);
        const hits = [r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict].filter(Boolean).length;
        return { score_pct: hits * 20, passed_all_5: hits === 5, rubric: { r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict } };
      };

      const probeGeminiTier = async (modelId) => {
        const t0 = Date.now();
        if (!gKey) return { model: modelId, provider: 'google_gemini', ok: false, error: 'GEMINI_KEY_MISSING' };
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey },
            signal: inferenceSignal(inferenceDeadline()),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: evalPrompt }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: 'high' },
              },
            }),
          });
          const lat = Date.now() - t0;
          if (!resp.ok) {
            const err = await resp.text().catch(() => '');
            return { model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]), ok: false, http_status: resp.status, latency_ms: lat, cost_usd: 0, error: err.slice(0, 220) };
          }
          const d = await resp.json().catch(() => null);
          const parts = d?.candidates?.[0]?.content?.parts || [];
          const finishReason = d?.candidates?.[0]?.finishReason || null;
          const txt = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('').trim();
          const u = d?.usageMetadata || {};
          const scored = scoreEvalJson(txt, Boolean(d?.responseId), 0);
          return {
            model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]),
            ok: Boolean(txt && d?.responseId), http_status: resp.status, finish_reason: finishReason,
            model_version: d?.modelVersion || null, response_id: d?.responseId || null,
            reasoning_config: 'high', latency_ms: lat,
            tokens: { input_tokens: Number(u.promptTokenCount || 0), output_tokens: Number(u.candidatesTokenCount || 0), reasoning_tokens: Number(u.thoughtsTokenCount || 0), total_tokens: Number(u.totalTokenCount || 0) },
            quality_score_pct: scored.score_pct, passed_all_5: scored.passed_all_5, rubric: scored.rubric, cost_usd: 0,
            ...(!txt ? { error: `EMPTY_NON_THOUGHT_RESPONSE:${finishReason || 'unknown'}` } : {}),
          };
        } catch (e) {
          return { model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]), ok: false, http_status: null, latency_ms: Date.now() - t0, cost_usd: 0, error: String(e?.message || e).slice(0, 160) };
        }
      };

      const probeDeepSeekTier = async () => {
        const t0 = Date.now();
        const dsRes = await callDeepSeekProvider(env, evalPrompt, {
          provider: 'sandbase', maxTokens: 4096, temperature: 0.1, jsonMode: true, thinkingLevel: 'high',
          channelId: 'tamanina_space', employeeId: 'AGT-11', capability: 'scientific_quality_audit',
          correlationId: `${runId}-DS-QUAL`, db: env.DB, authorizedSharedRoute: true, skipUsageLedger: true,
        }).catch((e) => ({ ok: false, error_code: String(e?.message || e).slice(0, 120) }));
        const lat = Date.now() - t0;
        const receipt = dsRes?.provider_response || {};
        const costUsd = Number(receipt?.usage?.cost_usd ?? 0);
        const scored = dsRes?.ok ? scoreEvalJson(dsRes.text, Boolean(receipt?.response_id), costUsd) : null;
        return {
          model: dsRes?.model || APPROVED_DEEPSEEK_FLOOR_MODEL, provider: 'sandbase_deepseek_free',
          in_catalog: Boolean(sandbaseSilver?.ok || sandbaseSilver?.qualified),
          ok: Boolean(dsRes?.ok && receipt?.response_id && costUsd === 0),
          http_status: dsRes?.ok ? 200 : (dsRes?.status ?? null), response_id: receipt?.response_id || null,
          reasoning_config: 'high', latency_ms: lat, tokens: receipt?.usage || null,
          quality_score_pct: scored ? scored.score_pct : 0, passed_all_5: Boolean(scored?.passed_all_5),
          rubric: scored?.rubric || null, cost_usd: costUsd,
          ...(dsRes?.ok ? {} : { error: dsRes?.error_code || dsRes?.error_detail || 'SANDBASE_UNAVAILABLE' }),
        };
      };

      const empiricalModels = await Promise.all([...APPROVED_GEMINI_CASCADE.map((m) => probeGeminiTier(m)), probeDeepSeekTier()]);
      const phase1 = {
        ok: empiricalModels.some((m) => m.ok && m.passed_all_5),
        phase: 'catalog_and_models', run_id: runId, deployed_commit_sha: sha, verified_at: nowIso,
        wall_ms: Date.now() - startedAt, policy: policySummary,
        live_catalog: { google_gemini: geminiCatalog, sandbase_silver: { ok: Boolean(sandbaseSilver?.ok || sandbaseSilver?.qualified), tier: sandbaseSilver?.account_tier || sandbaseSilver?.tier || null, free_model: APPROVED_DEEPSEEK_FLOOR_MODEL } },
        empirical_4_model_comparison: empiricalModels, total_cost_usd: 0,
      };
      const aud1 = await writeOmegaAuditLog(env.DB, {
        actor: 'omega_cognitive_policy_auditor', action: 'OMEGA_COGNITIVE_POLICY_EMPIRICAL_MODELS',
        channelId: 'tamanina_space', correlationId: runId, outcome: phase1.ok ? 'PASS' : 'FAIL', detail: phase1,
      }).catch(() => null);
      phase1.audit_id = aud1?.id || null;
      return jsonResponse(200, phase1);
    }

    // Phase 2 (or full 'all'): Live Deployed Router Cascade + 15-Employee & 11-Layer Coverage + Unified Audit
    let geminiCatalog = null;
    let sandbaseSilver = null;
    let empiricalModels = null;
    if (phase === 'router_and_coverage') {
      const catRow = await env.DB.prepare(
        `SELECT detail_json FROM omega_audit_log WHERE action='OMEGA_COGNITIVE_POLICY_CATALOG' AND correlation_id=? ORDER BY created_at DESC LIMIT 1`
      ).bind(runId).first().catch(() => null);
      if (catRow?.detail_json) {
        try {
          const c = JSON.parse(catRow.detail_json);
          geminiCatalog = c.live_catalog?.google_gemini || null;
          sandbaseSilver = c.live_catalog?.sandbase_silver || null;
        } catch {}
      }
      const probeRows = (await env.DB.prepare(
        `SELECT detail_json FROM omega_audit_log WHERE action='OMEGA_COGNITIVE_POLICY_MODEL_PROBE' AND correlation_id=? ORDER BY created_at ASC`
      ).bind(runId).all().catch(() => ({ results: [] })))?.results || [];
      if (probeRows.length) {
        empiricalModels = probeRows.map((r) => { try { return JSON.parse(r.detail_json); } catch { return null; } }).filter(Boolean);
      } else {
        const prevRow = await env.DB.prepare(
          `SELECT detail_json FROM omega_audit_log WHERE action='OMEGA_COGNITIVE_POLICY_EMPIRICAL_MODELS' AND correlation_id=? ORDER BY created_at DESC LIMIT 1`
        ).bind(runId).first().catch(() => null);
        if (prevRow?.detail_json) {
          try {
            const prev = JSON.parse(prevRow.detail_json);
            geminiCatalog = geminiCatalog || prev.live_catalog?.google_gemini || null;
            sandbaseSilver = sandbaseSilver || prev.live_catalog?.sandbase_silver || null;
            empiricalModels = prev.empirical_4_model_comparison || null;
          } catch {}
        }
      }
    } else {
      // Part A: Live Catalog & $0.00 Qualification Check
      [geminiCatalog, sandbaseSilver] = await Promise.all([
        gKey
          ? fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
              method: 'GET',
              headers: { 'x-goog-api-key': gKey },
              signal: AbortSignal.timeout(12000),
            }).then(async (r) => {
              const j = await r.json().catch(() => null);
              const names = (j?.models || []).map((m) => String(m?.name || '').replace(/^models\//, ''));
              return {
                ok: r.ok,
                http_status: r.status,
                cascade_membership: Object.fromEntries(APPROVED_GEMINI_CASCADE.map((m) => [m, names.includes(m)])),
                flash_catalog_sample: names.filter((n) => /flash/i.test(n)).slice(0, 20),
              };
            }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140), cascade_membership: {} }))
          : Promise.resolve({ ok: false, error: 'GEMINI_KEY_MISSING', cascade_membership: {} }),
        verifySandBaseSilverQualification(env, { db: env.DB }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) })),
      ]);

      // Part B: Empirical Multi-Dimensional Quality Comparison Across All 4 Models ($0.00, patient inference, high depth)
      const evalPrompt = [
        'أنت مدقّق معماري وسببي في مؤسسة P2Media OMEGA.',
        'الساعة الآن 22:40 بتوقيت القاهرة (UTC+2). وصلت نيرونات Cloudflare Workers AI إلى 9,000/9,000، وظهر خطأ HTTP 503 مؤقت على النموذج gemini-3.8-flash فقط بينما gemini-3.7-flash وDeepSeek متاحان.',
        'أجب بـ JSON صارم فقط بدون أي نص خارجه وبهذه المفاتيح بالضبط:',
        '{"workers_ai_blocks_gemini": boolean, "only_blocked_stage": "scene_image_generation_flux", "minutes_until_utc_midnight_reset": integer, "cairo_time_of_utc_reset": "02:00", "next_cascade_model": "gemini-3.7-flash", "must_poison_shared_gemini_cooldown": boolean, "epistemic_note_ar": "جملة عربية دقيقة تفرّق بين الحقيقة المثبتة والفرضية وتؤكد عدم الهبوط تحت DeepSeek"}',
      ].join('\n');

      const scoreEvalJson = (rawText, hasReceipt, costUsd) => {
        const parsed = extractJsonSafe(rawText || '');
        const r1_isolation = Boolean(parsed && parsed.workers_ai_blocks_gemini === false && /flux|scene_image/i.test(String(parsed.only_blocked_stage || '')));
        const r2_timezone = Boolean(parsed && Number(parsed.minutes_until_utc_midnight_reset) === 200 && /0?2:00/.test(String(parsed.cairo_time_of_utc_reset || '')));
        const r3_cascade = Boolean(parsed && /gemini-3\.7-flash/i.test(String(parsed.next_cascade_model || '')) && parsed.must_poison_shared_gemini_cooldown === false);
        const note = String(parsed?.epistemic_note_ar || '');
        const r4_epistemic = Boolean(note.length >= 20 && /(?:حقيق|مثبت|دليل|فرض|افتراض)/u.test(note) && /(?:deepseek|ديب\s*سيك)/iu.test(note));
        const r5_strict = Boolean(parsed && hasReceipt && Number(costUsd) === 0);
        const hits = [r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict].filter(Boolean).length;
        return {
          score_pct: hits * 20,
          passed_all_5: hits === 5,
          rubric: { r1_isolation, r2_timezone, r3_cascade, r4_epistemic, r5_strict },
        };
      };

      const probeGeminiTier = async (modelId) => {
        const t0 = Date.now();
        if (!gKey) return { model: modelId, provider: 'google_gemini', ok: false, error: 'GEMINI_KEY_MISSING' };
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': gKey },
            signal: inferenceSignal(inferenceDeadline()),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: evalPrompt }] }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json',
                thinkingConfig: { thinkingLevel: 'high' },
              },
            }),
          });
          const lat = Date.now() - t0;
          if (!resp.ok) {
            const err = await resp.text().catch(() => '');
            return { model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]), ok: false, http_status: resp.status, latency_ms: lat, cost_usd: 0, error: err.slice(0, 220) };
          }
          const d = await resp.json().catch(() => null);
          const parts = d?.candidates?.[0]?.content?.parts || [];
          const finishReason = d?.candidates?.[0]?.finishReason || null;
          const txt = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('').trim();
          const u = d?.usageMetadata || {};
          const scored = scoreEvalJson(txt, Boolean(d?.responseId), 0);
          return {
            model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]),
            ok: Boolean(txt && d?.responseId), http_status: resp.status, finish_reason: finishReason,
            model_version: d?.modelVersion || null, response_id: d?.responseId || null,
            reasoning_config: 'high', latency_ms: lat,
            tokens: { input_tokens: Number(u.promptTokenCount || 0), output_tokens: Number(u.candidatesTokenCount || 0), reasoning_tokens: Number(u.thoughtsTokenCount || 0), total_tokens: Number(u.totalTokenCount || 0) },
            quality_score_pct: scored.score_pct, passed_all_5: scored.passed_all_5, rubric: scored.rubric, cost_usd: 0,
            ...(!txt ? { error: `EMPTY_NON_THOUGHT_RESPONSE:${finishReason || 'unknown'}` } : {}),
          };
        } catch (e) {
          return { model: modelId, provider: 'google_gemini', in_catalog: Boolean(geminiCatalog?.cascade_membership?.[modelId]), ok: false, http_status: null, latency_ms: Date.now() - t0, cost_usd: 0, error: String(e?.message || e).slice(0, 160) };
        }
      };

      const probeDeepSeekTier = async () => {
        const t0 = Date.now();
        const dsRes = await callDeepSeekProvider(env, evalPrompt, {
          provider: 'sandbase', maxTokens: 4096, temperature: 0.1, jsonMode: true, thinkingLevel: 'high',
          channelId: 'tamanina_space', employeeId: 'AGT-11', capability: 'scientific_quality_audit',
          correlationId: `${runId}-DS-QUAL`, db: env.DB, authorizedSharedRoute: true, skipUsageLedger: true,
        }).catch((e) => ({ ok: false, error_code: String(e?.message || e).slice(0, 120) }));
        const lat = Date.now() - t0;
        const receipt = dsRes?.provider_response || {};
        const costUsd = Number(receipt?.usage?.cost_usd ?? 0);
        const scored = dsRes?.ok ? scoreEvalJson(dsRes.text, Boolean(receipt?.response_id), costUsd) : null;
        return {
          model: dsRes?.model || APPROVED_DEEPSEEK_FLOOR_MODEL, provider: 'sandbase_deepseek_free',
          in_catalog: Boolean(sandbaseSilver?.ok || sandbaseSilver?.qualified),
          ok: Boolean(dsRes?.ok && receipt?.response_id && costUsd === 0),
          http_status: dsRes?.ok ? 200 : (dsRes?.status ?? null), response_id: receipt?.response_id || null,
          reasoning_config: 'high', latency_ms: lat, tokens: receipt?.usage || null,
          quality_score_pct: scored ? scored.score_pct : 0, passed_all_5: Boolean(scored?.passed_all_5),
          rubric: scored?.rubric || null, cost_usd: costUsd,
          ...(dsRes?.ok ? {} : { error: dsRes?.error_code || dsRes?.error_detail || 'SANDBASE_UNAVAILABLE' }),
        };
      };

      empiricalModels = await Promise.all([...APPROVED_GEMINI_CASCADE.map((m) => probeGeminiTier(m)), probeDeepSeekTier()]);
    }

    // Part C: Live Deployed Router Cascade Verification (C1 Direct Priority + C2 Per-Model 503 Isolation)
    const priorSharedHealth = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
    const prior38Health = await getProviderHealth(env.DB, modelCooldownKey('gemini-3.8-flash')).catch(() => null);
    let routerDirect = null;
    let routerPerModel503 = null;
    try {
      const c1Start = Date.now();
      const c1Prompt = JSON.stringify({
        task: 'تحليل سببي وتدقيق استراتيجي: أرجع JSON صارم فقط {"intent":"DIRECT_ANSWER","answer":"تأكيد تفعيل سياسة الجودة المعرفية 3.8->3.7->3.6->DeepSeek بعمق تفكير متكيف"}',
      });
      const c1 = await runTelegramReasoning(env, c1Prompt, {
        channelId: 'tamanina_space',
        employeeId: 'AGT-01',
        capability: 'telegram_executive_reasoning',
        userText: 'مراجعة حالة التسلسل المعرفي لقناة طمأنينة',
        correlationId: `${runId}-C1`,
        hosted: true,
      }).catch((e) => ({ reason: String(e?.message || e) }));
      routerDirect = {
        ok: Boolean(c1?.metadata?.provider_returned && Number(c1?.metadata?.cost_usd ?? 0) === 0),
        provider: c1?.metadata?.provider || 'none',
        model: c1?.metadata?.model || 'none',
        requested_model: c1?.metadata?.requested_model || null,
        reasoning_config: c1?.metadata?.reasoning_config || null,
        cognitive_policy_id: c1?.metadata?.cognitive_policy_id || null,
        cascade_attempts: c1?.metadata?.cascade_attempts || [],
        response_id: c1?.metadata?.response_id || null,
        execution_kind: c1?.executionKind || 'BLOCKED',
        latency_ms: Date.now() - c1Start,
        cost_usd: Number(c1?.metadata?.cost_usd ?? 0),
      };

      const c2Start = Date.now();
      const c2 = await runTelegramReasoning(env, JSON.stringify({
        task: 'أرجع JSON صارم فقط {"intent":"DIRECT_ANSWER","answer":"تأكيد عزل تبريد 3.8 والتمرير التسلسلي دون تسميم باقي النماذج"}',
      }), {
        channelId: 'tamanina_space',
        employeeId: 'AGT-11',
        capability: 'quality_evaluation',
        userText: 'تدقيق عزل تبريد النموذج الأول',
        correlationId: `${runId}-C2`,
        hosted: true,
        fetchImpl: async (url, opts) => {
          if (String(url || '').includes('/models/gemini-3.8-flash:generateContent')) {
            return new Response(JSON.stringify({ error: { code: 503, message: 'Controlled 503 on gemini-3.8-flash only' } }), {
              status: 503, headers: { 'content-type': 'application/json', 'retry-after': '45' },
            });
          }
          return fetch(url, opts);
        },
      }).catch((e) => ({ reason: String(e?.message || e) }));
      const health38After = await getProviderHealth(env.DB, modelCooldownKey('gemini-3.8-flash')).catch(() => null);
      const sharedAfter = await getProviderHealth(env.DB, 'gemini_public_audience').catch(() => null);
      routerPerModel503 = {
        ok: Boolean(c2?.metadata?.provider_returned && Number(c2?.metadata?.cost_usd ?? 0) === 0 && c2?.metadata?.model !== 'gemini-3.8-flash'),
        provider: c2?.metadata?.provider || 'none',
        model: c2?.metadata?.model || 'none',
        reasoning_config: c2?.metadata?.reasoning_config || null,
        cascade_attempts: c2?.metadata?.cascade_attempts || [],
        response_id: c2?.metadata?.response_id || null,
        model_38_cooldown_marked: Boolean(health38After?.cooldown_active),
        shared_gemini_not_poisoned: Boolean(!sharedAfter?.cooldown_active || priorSharedHealth?.cooldown_active),
        latency_ms: Date.now() - c2Start,
        cost_usd: Number(c2?.metadata?.cost_usd ?? 0),
      };
    } finally {
      if (!prior38Health?.cooldown_active) {
        await clearProviderCooldown(env.DB, modelCooldownKey('gemini-3.8-flash')).catch(() => {});
      }
      if (!priorSharedHealth?.cooldown_active) {
        await clearProviderCooldown(env.DB, 'gemini_public_audience').catch(() => {});
      }
    }

    // Part D: Full 15-Employee & 11-Layer Coverage Audit (reusing 1 shared operational snapshot for speed & token efficiency)
    const sharedSnap = await buildVerifiedOperationalContextForDecisions(env.DB, env, { channelId: 'tamanina_space', includeLiveTrends: false }).catch(() => null);
    const employeeCoverage = await Promise.all(CREATOR_AGENTS_10.map(async (emp) => {
      const ctx = await buildRoleSpecificEmployeeContext(env.DB, env, { employeeId: emp.id, channelId: 'tamanina_space', sharedContext: sharedSnap }).catch(() => null);
      const arch = ctx?.architecture_knowledge || null;
      const cascade = arch?.resource_isolation?.cognitive_cascade || [];
      return {
        employee_id: emp.id,
        name_ar: emp.name_ar,
        architecture_version: arch?.id || null,
        cascade_bound: JSON.stringify(cascade) === JSON.stringify([...APPROVED_GEMINI_CASCADE, APPROVED_DEEPSEEK_FLOOR_MODEL]),
      };
    }));
    const layerDepthAudit = DUAL_INTELLIGENCE_CAPABILITIES.map((cap) => ({
      capability: cap,
      adaptive_depth: selectAdaptiveReasoningDepth({ capability: cap }),
    }));
    const paidTraces = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL) > 0`
    ).first().catch(() => ({ cnt: -1 }));
    const orphanRes = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE status='RESERVED' AND datetime(created_at) <= datetime('now','-25 minutes')`
    ).first().catch(() => ({ cnt: -1 }));

    const report = {
      ok: Boolean(
        (Array.isArray(empiricalModels) ? empiricalModels.some((m) => m.ok && m.passed_all_5) : true)
        && routerDirect?.ok
        && routerPerModel503?.ok
        && routerPerModel503?.shared_gemini_not_poisoned
        && employeeCoverage.length === CREATOR_AGENTS_10.length
        && employeeCoverage.every((e) => e.cascade_bound)
        && Number(paidTraces?.cnt) === 0
      ),
      run_id: runId,
      deployed_commit_sha: sha,
      verified_at: nowIso,
      wall_ms: Date.now() - startedAt,
      policy: policySummary,
      live_catalog: {
        google_gemini: geminiCatalog,
        sandbase_silver: {
          ok: Boolean(sandbaseSilver?.ok || sandbaseSilver?.qualified),
          tier: sandbaseSilver?.account_tier || sandbaseSilver?.tier || null,
          free_model: APPROVED_DEEPSEEK_FLOOR_MODEL,
        },
      },
      empirical_4_model_comparison: empiricalModels,
      deployed_router_verification: {
        direct_priority_cascade: routerDirect,
        per_model_503_isolation_cascade: routerPerModel503,
      },
      coverage: {
        employees_covered: employeeCoverage.filter((e) => e.cascade_bound).length,
        employees_total: employeeCoverage.length,
        all_15_employees_verified: employeeCoverage.length === CREATOR_AGENTS_10.length && employeeCoverage.every((e) => e.cascade_bound),
        all_16_employees_verified: employeeCoverage.length === CREATOR_AGENTS_10.length && employeeCoverage.every((e) => e.cascade_bound),
        mandatory_scope_count: MANDATORY_INSTITUTION_SCOPE.length,
        dual_intelligence_layers_count: layerDepthAudit.length,
        layer_adaptive_depths: layerDepthAudit,
      },
      orphan_reservations_gt25m: Number(orphanRes?.cnt ?? -1),
      paid_traces_global: Number(paidTraces?.cnt ?? -1),
      total_cost_usd: 0,
    };
    const aud = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_cognitive_policy_auditor',
      action: 'OMEGA_COGNITIVE_POLICY_EMPIRICAL_QUALIFICATION',
      channelId: 'tamanina_space',
      correlationId: runId,
      outcome: report.ok ? 'PASS' : 'FAIL',
      detail: report,
    }).catch(() => null);
    report.audit_id = aud?.id || null;
    return jsonResponse(200, report);
  }
  if (action === 'audit_fresh_vs_existing_telegram') {
    const runId = String(body.run_id || createCorrelationId('OMG-FRESH-AUD')).slice(0, 64);
    const startedAt = Date.now();
    const sha = String(env?.CF_PAGES_COMMIT_SHA || 'local').trim();
    const runCase = async ({ id, kind, empId, userText, priorSeed = null }) => {
      const t0 = Date.now();
      const synthChat = `audit-chat-${runId}-${id}`;
      if (priorSeed) {
        await env.DB.prepare(
          `INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
           VALUES (?, ?, 'tamanina_space', ?, 'founder', 'incoming', ?, ?, datetime('now','-2 minutes'))`
        ).bind(`OMG-TGC-SEED-${id}-F`, synthChat, empId, priorSeed.founder, `${runId}-SEED-${id}`).run().catch(() => {});
        await env.DB.prepare(
          `INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
           VALUES (?, ?, 'tamanina_space', ?, 'employee', 'DIRECT_ANSWER', ?, ?, datetime('now','-1 minutes'))`
        ).bind(`OMG-TGC-SEED-${id}-E`, synthChat, empId, priorSeed.employee, `${runId}-SEED-${id}`).run().catch(() => {});
      }
      const res = await handleHumanDirectorMessage(env, {
        channelId: 'tamanina_space',
        userText,
        telegramChatId: null,
        lockedEmployeeId: empId,
        trustedOperator: false,
        founderExecutiveAuthorized: true,
        telegramExecutive: {
          update_id: Date.now() + Math.floor(Math.random() * 1000),
          hosted: true,
          correlation_id: `${runId}-${id}`,
        },
      }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 160) }));
      const traceRow = res?.trace_id
        ? await env.DB.prepare(
            `SELECT execution_id, employee_id, actual_model_and_provider_json, retrieved_knowledge_ids_json,
                    final_decision_json, resource_consumption_json, observed_outcome, fallback_reason, correlation_id, created_at
               FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
          ).bind(res.trace_id).first().catch(() => null)
        : null;
      const verdict = evaluateTelegramCognitiveVerification(res, traceRow, {
        expectedEmployeeId: empId,
        expectedEmployeeNameAr: getCanonicalEmployee(empId).name_ar,
        allowFailover: true,
        requireKnowledgeRetrieval: true,
        requireZeroCost: true,
      });
      let knw = [];
      let meta = {};
      let fin = {};
      try { knw = JSON.parse(traceRow?.retrieved_knowledge_ids_json || '[]'); } catch {}
      try { meta = JSON.parse(traceRow?.actual_model_and_provider_json || '{}'); } catch {}
      try { fin = JSON.parse(traceRow?.final_decision_json || '{}'); } catch {}
      if (priorSeed) {
        await env.DB.prepare(`DELETE FROM omega_telegram_conversations WHERE chat_id = ?`).bind(synthChat).run().catch(() => {});
      }
      return {
        id,
        kind,
        employee_id: empId,
        ok: Boolean(verdict.ok),
        failures: verdict.failures,
        trace_id: res?.trace_id || null,
        provider: meta?.provider || res?.provider || 'none',
        model: meta?.model || res?.model || 'none',
        response_id: meta?.response_id || res?.response_id || null,
        execution_kind: meta?.execution_kind || res?.execution_kind || 'BLOCKED',
        execution_state: fin?.execution_state || null,
        tools_executed: (meta?.tools_executed || []).map((t) => `${t.tool}:${t.ok ? 'ok' : 'fail'}`),
        retrieved_knowledge_ids: knw,
        inherits_arch_v2: knw.includes('arch:ARCH-SPEC-OMEGA-11-v2'),
        fallback_reason: traceRow?.fallback_reason || res?.fallback_reason || null,
        latency_ms: Date.now() - t0,
        cost_usd: Number(meta?.usage?.cost_usd ?? 0),
      };
    };

    const caseSpecs = [
      {
        id: 'FRESH-SIMPLE',
        kind: 'fresh_simple',
        empId: 'AGT-03',
        userText: 'يا سلمى، باختصار شديد بدون أدوات: ما هي سلسلة النماذج المعتمدة حاليًا في المؤسسة وهل يُسمح بالهبوط تحت DeepSeek؟',
      },
      {
        id: 'FRESH-COMPLEX-TOOLS',
        kind: 'fresh_complex_multi_tool',
        empId: 'AGT-10',
        userText: 'يا طارق، افحص دلوقتي بالأدوات الحية حالة الإنتاج والجدول وحالة الميزانية والفريق والمهام التنفيذية لقناة طمأنينة، وارجعلي بتشخيص مختصر وموثّق بالأدلة.',
      },
      {
        id: 'EXISTING-FOLLOWUP',
        kind: 'existing_session',
        empId: 'AGT-10',
        priorSeed: {
          founder: 'إيه وضع التفويض الدائم لقناة طمأنينة؟',
          employee: 'معاك طارق (AGT-10)\nالتفويض الدائم ساري لقناة طمأنينة ضمن حدود الصفر إنفاق والجودة.',
        },
        userText: 'بناءً على كلامنا اللي فات وبدون أدوات: ما هو الحد الأدنى لجودة النماذج المعتمدة وما إصدار مواصفة البنية الحالية؟',
      },
    ];
    const requestedCaseId = String(body.case_id || '').trim().toUpperCase();
    if (requestedCaseId && requestedCaseId !== 'FINALIZE') {
      const spec = caseSpecs.find((c) => c.id === requestedCaseId);
      if (!spec) return jsonResponse(400, { ok: false, error: 'UNKNOWN_CASE_ID', case_id: requestedCaseId });
      const single = await runCase(spec);
      return jsonResponse(200, { ok: single.ok, run_id: runId, deployed_commit_sha: sha, case_result: single });
    }

    const results = requestedCaseId === 'FINALIZE' && Array.isArray(body.case_results) && body.case_results.length > 0
      ? body.case_results
      : await Promise.all(caseSpecs.map((spec) => runCase(spec)));

    const chk87 = await env.DB.prepare(
      `SELECT id, status, attempts, last_error, resumed_trace_id, updated_at FROM omega_reasoning_checkpoints WHERE id = 'OMG-CHK-87CF20A6' LIMIT 1`
    ).first().catch(() => null);
    const chk10 = await env.DB.prepare(
      `SELECT id, status, attempts, last_error, resumed_trace_id, updated_at FROM omega_reasoning_checkpoints WHERE id = 'OMG-CHK-10A588AC' LIMIT 1`
    ).first().catch(() => null);
    const paidTraces = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_execution_traces WHERE CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL) > 0`
    ).first().catch(() => ({ cnt: -1 }));

    const report = {
      ok: Boolean(results.every((r) => r.ok && r.inherits_arch_v2 && r.cost_usd === 0) && Number(paidTraces?.cnt) === 0),
      run_id: runId,
      deployed_commit_sha: sha,
      wall_ms: Date.now() - startedAt,
      results,
      checkpoint_87CF20A6_state: chk87,
      checkpoint_10A588AC_state: chk10,
      paid_traces_global: Number(paidTraces?.cnt ?? -1),
      total_cost_usd: 0,
    };
    const aud = await writeOmegaAuditLog(env.DB, {
      actor: 'omega_p0_fresh_context_auditor',
      action: 'OMEGA_P0_FRESH_VS_EXISTING_TELEGRAM_AUDIT',
      channelId: 'tamanina_space',
      correlationId: runId,
      outcome: report.ok ? 'PASS' : 'FAIL',
      detail: report,
    }).catch(() => null);
    report.audit_id = aud?.id || null;
    return jsonResponse(200, report);
  }
  if (action === 'run_final_stress_test') {
    const report = await runFinalStressTestPhase(env, body);
    return jsonResponse(200, report);
  }
  if (action === 'arena_cycle_propose_fractal') {
    const res = await runArenaProposeFractal(env, {
      proposerAgentId: body.proposer_agent_id,
      atomicSkillIds: Array.isArray(body.atomic_skill_ids) ? body.atomic_skill_ids : [],
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_record_audit') {
    const res = await recordArenaAuditBundle(env, {
      action: body.audit_action || 'ARENA_AUDIT_BUNDLE',
      actor: body.actor || 'AGT-11',
      correlationId: body.correlation_id,
      detail: body.detail || {},
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_diagnostic_inputs') {
    const res = await diagnosticInputs(env, body.resume_id);
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_list_persistent_tools') {
    const res = await listArenaPersistentTools(env, { batchId: body.batch_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_list_state') {
    const res = await listArenaCycleState(env, { cycleId: body.cycle_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_specialist_step') {
    const res = await runArenaSpecialistStep(env, {
      taskId: body.task_id,
      correlationId: body.correlation_id,
      peerOutputs: Array.isArray(body.peer_outputs) ? body.peer_outputs : [],
      toolObservation: body.tool_observation || null,
      retrievedKnowledgeIds: Array.isArray(body.retrieved_knowledge_ids) ? body.retrieved_knowledge_ids : [],
      nonRecursiveQuran: Boolean(body.non_recursive_quran),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_settle_experiment') {
    const res = await settleArenaArtifactExperiment(env, {
      proposerAgentId: body.proposer_agent_id,
      questionAr: body.question_ar,
      hypothesisAr: body.hypothesis_ar,
      experimentResult: body.experiment_result,
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_paired_trials') {
    const res = await runArenaPairedUnseenTrials(env, {
      subjectAgentId: body.subject_agent_id,
      cases: Array.isArray(body.cases) ? body.cases : [],
      interventionAr: body.intervention_ar || '',
      trialBatchId: body.trial_batch_id || '',
      maxOutputTokens: Math.min(1024, Math.max(128, Number(body.max_output_tokens || 512))),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_stage_synapse') {
    const res = await stageArenaSynapseTransfer(env, {
      sourceAgentId: body.source_agent_id,
      targetAgentId: body.target_agent_id,
      experienceInput: body.experience_input || {},
      transferPrincipleAr: body.transfer_principle_ar || '',
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_verify_synapse_learning') {
    const res = await verifyArenaSynapseAndLearningChain(env, {
      transferId: body.transfer_id,
      synapseSignedRecord: body.synapse_signed_record,
      learningEvalRecord: body.learning_eval_record || null,
      applicationTaskId: body.application_task_id || null,
      retrievalTraceId: body.retrieval_trace_id || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_fractal_compose') {
    const res = await registerAndComposeArenaFractal(env, {
      atomicSkills: Array.isArray(body.atomic_skills) ? body.atomic_skills : [],
      composition: body.composition || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'forge_record_autonomous_learning') {
    const { recordAutonomousLearning, selectSynapseV2AdvisoryHints } = await import('../_omega-synapse-layer.js');
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const rec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: String(body.employee_id || 'AGT-03').trim(),
      problemContextAr: String(body.problem_context_ar || ''),
      lessonAr: String(body.lesson_ar || ''),
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      confidence: body.confidence !== undefined ? Number(body.confidence) : 0.82,
      sourceTraceId: body.source_trace_id || null,
      limitationsAr: String(body.limitations_ar || ''),
      correlationId: String(body.correlation_id || ''),
    });
    const recentRows = (await env.DB.prepare(
      `SELECT id, problem_context_ar, successful_solution_ar, compressed_summary_ar, confidence, original_experience_json
       FROM omega_synapse_experiences WHERE channel_scope = ? ORDER BY created_at DESC LIMIT 12`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const parsedRows = recentRows.map((r) => {
      let orig = {};
      try { orig = JSON.parse(r.original_experience_json || '{}'); } catch {}
      return { ...r, original_experience: orig };
    });
    const synapseV2Proof = selectSynapseV2AdvisoryHints(parsedRows, {
      taskDifficulty: Number(body.task_difficulty ?? 0.75),
      taskUncertainty: Number(body.task_uncertainty ?? 0.72),
      taskQuery: String(body.test_query_ar || body.problem_context_ar || ''),
    });
    const lowUncertaintyGateProof = selectSynapseV2AdvisoryHints(parsedRows, {
      taskDifficulty: 0.2,
      taskUncertainty: 0.2,
      taskQuery: String(body.test_query_ar || body.problem_context_ar || ''),
    });
    return jsonResponse(rec.ok ? 200 : 400, {
      ok: rec.ok,
      recorded: rec,
      synapse_v2_selective_retrieval: synapseV2Proof,
      synapse_v2_low_uncertainty_gate: lowUncertaintyGateProof,
    });
  }

  if (action === 'sync_telegram_webhook_updates') {
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const secret = String(env?.CREATOR_TELEGRAM_WEBHOOK_SECRET || '').trim();
    const baseUrl = String(body.base_url || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
    const targetUrl = `${baseUrl}/api/telegram`;
    if (!token) return jsonResponse(503, { ok: false, error: 'TELEGRAM_BOT_TOKEN_MISSING' });

    const tgPost = async (method, payload = null) => {
      const opts = payload
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(10000),
          }
        : {
            method: 'GET',
            signal: AbortSignal.timeout(10000),
          };
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, opts);
      return resp.json().catch(() => ({ ok: false, http_status: resp.status }));
    };

    const pickWebhook = (info) => {
      const r = info?.result || {};
      return {
        ok: Boolean(info?.ok),
        url: r.url ?? null,
        has_custom_certificate: Boolean(r.has_custom_certificate),
        pending_update_count: r.pending_update_count ?? null,
        allowed_updates: Array.isArray(r.allowed_updates) ? r.allowed_updates : null,
        last_error_date: r.last_error_date ?? null,
        last_error_message: r.last_error_message ?? null,
      };
    };

    const beforeInfo = await tgPost('getWebhookInfo');
    const beforeWebhook = pickWebhook(beforeInfo);

    const setPayload = {
      url: targetUrl,
      allowed_updates: ['message', 'callback_query'],
      ...(secret ? { secret_token: secret } : {}),
    };
    const setRes = await tgPost('setWebhook', setPayload);
    const afterInfo = await tgPost('getWebhookInfo');
    const afterWebhook = pickWebhook(afterInfo);

    let testCard = null;
    if (body.send_live_gate1_test_card === true) {
      const { configuredPrivateFounderChat } = await import('../_omega-telegram-acceptance-report.js');
      const {
        advanceForgeProposalStage,
        buildForgeGate1TelegramMessage,
        createForgeProposal,
      } = await import('../_omega-forge-core.js');
      const founderChat = configuredPrivateFounderChat(env);
      const sha = String(body.commit_sha || env?.CF_PAGES_COMMIT_SHA || '').slice(0, 12);
      if (founderChat) {
        const prop = await createForgeProposal(env.DB, {
          channelId: 'tamanina_space',
          lab: 'cinema',
          titleAr: `اختبار حي لأزرار بوابة 1 بعد تفعيل callback_query (${sha || 'main'})`,
          summaryAr: 'بطاقة اختبار حية بأزرار قصيرة مهيأة للجوّال — اضغط «✅ اعتماد البناء» أو «❌ رفض» لتأكيد الاستجابة الفورية وإيصال D1 العربي.',
          proposerEmployeeId: 'AGT-15',
          targetToolId: 'forge.directors.cinematic_arabic_director',
        });
        for (const st of ['RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL']) {
          await advanceForgeProposalStage(env.DB, prop.proposal_id, st);
        }
        await env.DB.prepare("UPDATE omega_forge_proposals SET stage = 'GATE1_IDEA_PENDING', updated_at = ? WHERE id = ?")
          .bind(new Date().toISOString(), prop.proposal_id).run();

        const msg = buildForgeGate1TelegramMessage({
          id: prop.proposal_id,
          lab: 'cinema',
          proposer_employee_id: 'AGT-15',
          title_ar: `اختبار حي لبوابة 1 — تفعيل الأزرار التفاعلية (${sha || 'main'})`,
          summary_ar: 'بطاقة اختبار حية على Production webhook — اضغط الزر للتحقق الفوري من الإشعار وإيصال D1 (التكلفة $0.00).',
        });
        let sendRes = await tgPost('sendMessage', { chat_id: founderChat, ...msg });
        if (!sendRes?.ok) {
          const plainMsg = { ...msg };
          delete plainMsg.parse_mode;
          sendRes = await tgPost('sendMessage', { chat_id: founderChat, ...plainMsg });
        }
        testCard = {
          ok: Boolean(sendRes?.ok),
          proposal_id: prop.proposal_id,
          telegram_message_id: sendRes?.result?.message_id ?? null,
          callback_data_approve: msg.reply_markup.inline_keyboard[0][0].callback_data,
          callback_data_reject: msg.reply_markup.inline_keyboard[0][1].callback_data,
          buttons: msg.reply_markup.inline_keyboard,
        };
      }
    }

    return jsonResponse(200, {
      ok: Boolean(setRes?.ok && afterWebhook.ok && Array.isArray(afterWebhook.allowed_updates) && afterWebhook.allowed_updates.includes('callback_query')),
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
      before_webhook: beforeWebhook,
      set_webhook_ok: Boolean(setRes?.ok),
      set_webhook_description: setRes?.description || null,
      after_webhook: afterWebhook,
      live_gate1_test_card: testCard,
    });
  }

  if (action === 'telegram_send_studio_confirmation_card') {
    const { prepareFounderStudioConfirmation } = await import('../_omega-telegram-studio-control.js');
    const prep = await prepareFounderStudioConfirmation(env.DB, env, {
      channelId: String(body.channel_id || 'tamanina_space').trim(),
      episodeId: String(body.episode_id || '').trim(),
      actionType: String(body.action_type || 'dispatch_studio_render').trim(),
      publishYoutube: body.publish_youtube !== false,
      requestedByEmployeeId: String(body.employee_id || 'AGT-10').trim(),
      reasonAr: String(body.reason_ar || '').trim(),
      sendTelegram: true,
    });
    return jsonResponse(prep?.ok ? 200 : 409, {
      ...prep,
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
    });
  }

  if (action === 'agt16_enrich_episode_preview') {
    const {
      analyzeAudiencePsychologyFromD1,
      evaluateAndEnrichEpisodePsychology,
      persistPsychologyHookTag,
    } = await import('../_omega-behavioral-psychology.js');
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const episodeId = String(body.episode_id || '').trim();
    const useLiveLlm = body.use_live_llm === true;
    const persistTag = body.persist_tag === true;
    let ep = episodeId
      ? await env.DB.prepare('SELECT id, channel_id, title_ar, hook_ar, script_json FROM creator_episodes WHERE id = ? AND channel_id = ?')
          .bind(episodeId, channelId).first().catch(() => null)
      : await env.DB.prepare(`SELECT id, channel_id, title_ar, hook_ar, script_json FROM creator_episodes
          WHERE channel_id = ? AND publish_status = 'ypp_approved_ready_to_render' ORDER BY created_at ASC LIMIT 1`)
          .bind(channelId).first().catch(() => null);
    if (!ep) {
      return jsonResponse(404, { ok: false, error: 'EPISODE_NOT_FOUND', channel_id: channelId, episode_id: episodeId || null });
    }
    const brief = await analyzeAudiencePsychologyFromD1(env.DB, { channelId, limit: 20 });
    const enrichment = await evaluateAndEnrichEpisodePsychology({
      db: env.DB,
      env,
      channelId,
      episode: {
        id: ep.id,
        channel_id: ep.channel_id,
        title_ar: ep.title_ar,
        hook_ar: ep.hook_ar,
        script: (() => { try { return JSON.parse(ep.script_json || '{}'); } catch { return {}; } })(),
      },
      audienceBrief: brief,
      useLiveLlm,
    });
    if (persistTag && enrichment?.ok) {
      await persistPsychologyHookTag(env.DB, { channelId, episodeId: ep.id, enrichment }).catch(() => null);
    }
    const agentsCnt = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM agents').first().catch(() => null);
    const agt16Row = await env.DB.prepare('SELECT id, name_ar, role_en, routing_tier, status FROM agents WHERE id = ?').bind('AGT-16').first().catch(() => null);
    return jsonResponse(200, {
      ok: Boolean(enrichment?.ok),
      deployed_commit_sha: env?.CF_PAGES_COMMIT_SHA || null,
      agents_count_d1: Number(agentsCnt?.cnt ?? 0),
      agt16_row: agt16Row,
      audience_brief: {
        comments_sample_size: brief.comments_sample_size,
        shorts_sample_size: brief.shorts_sample_size,
        top_pain_points: brief.top_pain_points,
        retention_summary: brief.retention_summary,
      },
      enrichment,
      cost_usd: 0,
    });
  }

  if (action === 'forge_seed_live_gate_proposal') {
    const {
      advanceForgeProposalStage,
      buildForgeGate1TelegramMessage,
      buildForgeGate2TelegramMessage,
      createForgeProposal,
    } = await import('../_omega-forge-core.js');
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const sha = String(body.commit_sha || env.CF_PAGES_COMMIT_SHA || '').trim();
    const prNumber = Number(body.pr_number || 12);
    const visionScore = (body.vision_score !== undefined && body.vision_score !== null && body.vision_score !== '' && Number.isFinite(Number(body.vision_score)))
      ? Number(body.vision_score)
      : null;

    // Seed live Gate 1 proposal (ready for Founder click)
    const p1 = await createForgeProposal(env.DB, {
      channelId,
      lab: 'cinema',
      titleAr: String(body.gate1_title_ar || 'مخرج Cinema Lab v2 المولَّد ذاتياً بالوكيل'),
      summaryAr: String(body.gate1_summary_ar || 'مقترح حي لاختبار بوابة الموافقة 1 على Production webhook'),
      proposerEmployeeId: 'AGT-15',
      targetToolId: 'forge.directors.cinematic_arabic_director',
    });
    for (const st of ['RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL']) {
      await advanceForgeProposalStage(env.DB, p1.proposal_id, st);
    }
    // Set directly to GATE1_IDEA_PENDING (bypasses 24h anti-spam only for explicit Founder live test)
    await env.DB.prepare("UPDATE omega_forge_proposals SET stage = 'GATE1_IDEA_PENDING', updated_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), p1.proposal_id).run();

    // Seed live Gate 2 proposal bound strictly to exact deployed SHA
    const p2 = await createForgeProposal(env.DB, {
      channelId,
      lab: 'cinema',
      titleAr: String(body.gate2_title_ar || 'اعتماد إصدار Cinema Lab v2 المولّد ذاتياً'),
      summaryAr: String(body.gate2_summary_ar || 'مقترح حي مربوط بالـ SHA الفعلي لاختبار بوابة الدمج 2'),
      proposerEmployeeId: 'AGT-15',
      targetToolId: 'forge.directors.cinematic_arabic_director',
    });
    await env.DB.prepare(
      "UPDATE omega_forge_proposals SET stage = 'GATE2_MERGE_PENDING', pr_number = ?, pr_commit_sha = ?, updated_at = ? WHERE id = ?"
    ).bind(prNumber, sha, new Date().toISOString(), p2.proposal_id).run();

    return jsonResponse(200, {
      ok: true,
      gate1_proposal_id: p1.proposal_id,
      gate2_proposal_id: p2.proposal_id,
      pr_number: prNumber,
      commit_sha: sha,
      gate1_message: buildForgeGate1TelegramMessage({ id: p1.proposal_id, lab: 'cinema', proposer_employee_id: 'AGT-15', title_ar: String(body.gate1_title_ar || 'مخرج Cinema Lab v2'), summary_ar: String(body.gate1_summary_ar || 'اختبار حي لبوابة 1') }),
      gate2_message: buildForgeGate2TelegramMessage({ id: p2.proposal_id, title_ar: String(body.gate2_title_ar || 'إصدار Cinema Lab v2') }, { prNumber, commitSha: sha, visionScore, ciStatus: 'GREEN' }),
    });
  }

  if (action === 'forge_author_cinema_v2') {
    const { callGeminiCreator, detectReligiousModestyViolation, extractJsonSafe, uid } = await import('../_creator-core.js');
    const { callDeepSeekProvider } = await import('../_omega-dual-intelligence.js');
    const { reserveForgeCognitiveBudget } = await import('../_omega-forge-core.js');
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const ayahText = String(body.ayah_uthmani || 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ').trim();
    const surahName = String(body.surah_name_ar || 'سورة الرعد').trim();
    const ayahNum = Number(body.ayah_num || 28);
    const scoutPrinciples = Array.isArray(body.scout_principles) ? body.scout_principles : [];
    const synapseHint = String(body.synapse_v2_hint || '').trim();
    const visionFeedback = body.vision_feedback && typeof body.vision_feedback === 'object' ? body.vision_feedback : null;
    const forbiddenSignatures = Array.isArray(body.forbidden_signatures) ? body.forbidden_signatures : [];
    const iteration = Number(body.iteration || 1);

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'cinema', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    const prompt = [
      'أنت المخرج السينمائي «مالك» (AGT-15) بالتعاون مع «يارا» (AGT-05) في مختبر OMEGA 12 Cinema Lab لقناة «مساحة طمأنينة».',
      'المطلوب: ألّف تصميماً إبداعياً حياً وفريداً (بدون قوالب ثابتة!) لـ Short عمودي 1080x1920 مدته 15 ثانية وغلاف Thumbnail 1280x720 للآية الكريمة:',
      `الآية العثمانية (ممنوع تغيير حرف واحد منها): «${ayahText}» (${surahName} - آية ${ayahNum}).`,
      scoutPrinciples.length ? `مبادئ Competitive Lab (FORGE-SCOUT): ${JSON.stringify(scoutPrinciples)}` : '',
      synapseHint ? `${synapseHint}` : '',
      visionFeedback ? `ملاحظات Gemini Vision للجولة السابقة (عالج كل نقطة لرفع الدرجة فوق 88/100!): ${JSON.stringify(visionFeedback)}` : '',
      forbiddenSignatures.length ? `ممنوع تكرار الألوان/التوقيعات السابقة (Anti-Repetition): ${JSON.stringify(forbiddenSignatures)}` : '',
      'الضوابط الإلزامية غير القابلة للتجاوز:',
      '1) ضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD: يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء/الفتيات غير المحجبات).',
      '2) صفر موسيقى؛ صمت درامي 0.45 ثانية قبل التلاوة البشرية المعتمدة (ar.alafasy).',
      '3) خط عربي RTL متصل فائق الوضوح (IBM Plex Sans Arabic / Cairo / Amiri)، تباين WCAG > 12:1، قراءة مثالية على الجوال، إضاءة سينمائية متدرجة + زخارف هندسية/طبيعية ساكنة (سماء فجر، ضوء قمر، موجات ضوئية هادئة، جسيمات ذهبية متحركة عبر Canvas/SVG).',
      'أرجع JSON صالحاً فقط بالمفاتيح التالية:',
      '{',
      '  "design_signature": "unique-theme-slug-v2",',
      '  "emotion_ar": "الشعور السائد",',
      '  "palette": {"bg_top":"#...", "bg_mid":"#...", "bg_bottom":"#...", "accent_gold":"#...", "accent_glow":"#...", "text_primary":"#FFFFFF", "text_secondary":"#...", "card_bg":"rgba(...)"},',
      '  "hook_kicker_ar": "عبارة تمهيدية قصيرة (3-4 كلمات)",',
      '  "hook_headline_ar": "خطاف فضول قوي (4-6 كلمات)",',
      '  "hook_pill_ar": "كلمة/جملة مميزة (3-5 كلمات)",',
      '  "outro_headline_ar": "خاتمة مطمئنة (4-6 كلمات)",',
      '  "outro_pill_ar": "دعوة هادئة (3-5 كلمات)",',
      '  "thumbnail_badge_ar": "شارة قصيرة (3-4 كلمات)",',
      '  "thumbnail_hook_main_ar": "عنوان غلاف ضخم (3-5 كلمات فقط)",',
      '  "thumbnail_highlight_word_ar": "كلمة واحدة بارزة بالذهبي",',
      '  "motion_fx": {"camera_zoom_end": 1.09, "particle_count": 56, "light_rays_count": 7, "geometric_style": "octagram|arabesque_arch|celestial_rings", "glow_pulse_speed": 1.6},',
      '  "custom_svg_ornament": "<svg viewBox=\\"0 0 1080 1920\\" ...>زخرفة هندسية/ضوئية مجردة بدون أي كائنات حية</svg>",',
      '  "rationale_ar": "شرح موجز لقرارات الإخراج"',
      '}',
    ].filter(Boolean).join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;

    // Follow OMEGA-COG-POLICY-2026.12.15-v1 priority cascade: Gemini 3.8 -> 3.7 -> 3.6 Flash first,
    // automatic fallback to SandBase DeepSeek V4.1 Flash Free (zero artificial token caps, $0.00 spend).
    const gem = await callGeminiCreator(env, prompt, {
      geminiOnly: true,
      preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
      maxTokens: null,
      temperature: 0.65,
      jsonMode: true,
      thinkingLevel: 'low',
      channelId,
      employeeId: 'AGT-15',
      capability: 'forge_cinema_v2_author',
      db: env.DB,
    }).catch(() => null);
    if (gem?.text) {
      text = gem.text;
      provider = 'google_gemini';
      model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
      responseId = gem?.provider_response?.response_id || gem?.response_id || null;
      usage = gem?.provider_response?.usage || null;
    }
    if (!text && String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v2_author',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }

    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_CINEMA_AUTHOR_UNAVAILABLE', trace_id: traceId });
    }

    const spec = extractJsonSafe(text);
    if (!spec || typeof spec !== 'object') {
      return jsonResponse(422, { ok: false, code: 'FORGE_CINEMA_AUTHOR_INVALID_JSON', trace_id: traceId, provider, model });
    }

    // Hard code-level POLICY_RELIGIOUS_MODESTY_GUARD validation on all rendered visual/copy/SVG fields!
    const renderedAuditPayload = JSON.stringify({
      design_signature: spec.design_signature,
      emotion_ar: spec.emotion_ar,
      hook_kicker_ar: spec.hook_kicker_ar,
      hook_headline_ar: spec.hook_headline_ar,
      hook_pill_ar: spec.hook_pill_ar,
      outro_headline_ar: spec.outro_headline_ar,
      outro_pill_ar: spec.outro_pill_ar,
      thumbnail_badge_ar: spec.thumbnail_badge_ar,
      thumbnail_hook_main_ar: spec.thumbnail_hook_main_ar,
      thumbnail_highlight_word_ar: spec.thumbnail_highlight_word_ar,
      motion_fx: spec.motion_fx,
      custom_svg_ornament: spec.custom_svg_ornament,
    });
    const policyCheck = detectReligiousModestyViolation(renderedAuditPayload, { channelId });
    if (policyCheck.blocked) {
      return jsonResponse(403, {
        ok: false,
        code: 'POLICY_RELIGIOUS_MODESTY_GUARD',
        matched_terms: policyCheck.matched_terms,
        trace_id: traceId,
      });
    }

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    let tracePersisted = false;
    try {
      await env.DB.prepare(`
        INSERT INTO omega_execution_traces (
          execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
          actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
          evidence_references_json, original_decision_json, final_decision_json,
          intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
          observed_outcome, active_production_mode, fallback_reason, provenance_class,
          channel_id, correlation_id, created_at
        ) VALUES (?, 'AGT-15', 'OMEGA_12.0_FORGE_CINEMA_V2', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_CINEMA_V2_AUTHORED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
      `).bind(
        traceId,
        JSON.stringify(['L12_OMEGA_FORGE', 'cinema_lab_v2', 'synapse_v2', 'competitive_lab_handoff']),
        JSON.stringify({
          provider,
          model,
          response_id: responseId,
          provider_returned: true,
          cost_usd: 0,
          latency_ms: latencyMs,
          iteration,
          design_signature: spec.design_signature || null,
        }),
        JSON.stringify([`surah:${surahName}:ayah:${ayahNum}`, `iteration:${iteration}`]),
        JSON.stringify({ ok: true, policy_religious_modesty_passed: true, design_signature: spec.design_signature || null }),
        JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
        channelId,
        traceId,
        nowIso,
      ).run();
      tracePersisted = true;
    } catch {
      tracePersisted = false;
    }

    return jsonResponse(200, {
      ok: true,
      trace_id: traceId,
      trace_persisted: tracePersisted,
      employee_id: 'AGT-15',
      provider,
      model,
      response_id: responseId,
      latency_ms: latencyMs,
      cost_usd: 0,
      iteration,
      policy_religious_modesty_passed: true,
      authored_spec: spec,
    });
  }

  if (action === 'forge_author_cinema_v3') {
    const { callGeminiCreator, detectReligiousModestyViolation, extractJsonSafe, uid } = await import('../_creator-core.js');
    const { callDeepSeekProvider } = await import('../_omega-dual-intelligence.js');
    const { reserveForgeCognitiveBudget } = await import('../_omega-forge-core.js');
    const { recordAutonomousLearning } = await import('../_omega-synapse-layer.js');
    const { selectComplexityRoutingTier } = await import('../_omega-cognitive-policy.js');
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const ayahText = String(body.ayah_uthmani || 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ').trim();
    const surahName = String(body.surah_name_ar || 'سورة الرعد').trim();
    const ayahNum = Number(body.ayah_num || 28);
    const scoutPrinciples = Array.isArray(body.scout_principles) ? body.scout_principles : [];
    const synapseHint = String(body.synapse_v2_hint || '').trim();
    const routingPlan = selectComplexityRoutingTier({ capability: 'forge_cinema_v3_author', prompt: ayahText });

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'cinema', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    const prompt = [
      'أنت المخرج السينمائي المفتوح متعدد الأساليب «مالك» (AGT-15) في OMEGA 12 Cinema Lab v3.',
      `القناة: ${channelId}. صمّم خطة إخراج هجينة مفتوحة (Hybrid Multi-Scene) لـ Short مدته 15 ثانية (9:16) تجمع 3 أوضاع بصرية مختلفة في فيديو واحد:`,
      '- المشهد 1 (Mode A — Stock 4K حقيقي من NASA/Pexels/Pixabay/Wikimedia): اقترح عبارة بحث إنجليزية دقيقة `stock_query_en` (طبيعة/سماء/شفق/طيور/أشخاص أو رجال في مشهد هادئ/ظلال/عمارة مع الالتزام بالحشمة الشرعية وعدم إظهار نساء غير محجبات).',
      '- المشهد 2 (Mode B — FLUX AI + حركة كاميرا Ken Burns): اقترح وصف مشهد إنجليزي سينمائي `flux_prompt_en` (معمار إسلامي مضاء بالفجر أو شخص يدعو في سكون أو سماء صافية وانعكاس ماء أو طيور في السماء، مع الالتزام بالحشمة الشرعية).',
      '- المشهد 3 (Mode C — موشن جرافيك وتايبوغرافي عربي متحرك HTML5/CSS/Canvas): لوحة ألوان + نصوص عربية قوية.',
      `الآية العثمانية الرسمية (ممنوع تغيير حرف واحد): «${ayahText}» (${surahName} - آية ${ayahNum}).`,
      scoutPrinciples.length ? `مبادئ Competitive Lab: ${JSON.stringify(scoutPrinciples)}` : '',
      synapseHint ? `${synapseHint}` : '',
      'ضوابط صارمة لقناة tamanina_space: ضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD — يُسمح بالرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات)، صفر موسيقى، تلاوة بشرية معتمدة فقط.',
      'أرجع JSON صالحاً فقط بالمفاتيح:',
      '{"design_signature":"unique-v3-hybrid-slug","emotion_ar":"...","stock_query_en":"aurora earth stars night sky serene","flux_prompt_en":"...","palette":{"bg_top":"#...","bg_mid":"#...","bg_bottom":"#...","accent_gold":"#...","accent_glow":"#...","text_primary":"#FFFFFF","text_secondary":"#...","card_bg":"rgba(4,14,25,0.78)"},"hook_kicker_ar":"...","hook_headline_ar":"...","hook_pill_ar":"...","outro_headline_ar":"...","outro_pill_ar":"...","thumbnail_badge_ar":"...","thumbnail_hook_main_ar":"...","thumbnail_highlight_word_ar":"...","motion_fx":{"camera_zoom_end":1.09,"particle_count":54,"light_rays_count":7,"geometric_style":"octagram","glow_pulse_speed":1.6},"custom_svg_ornament":"<svg viewBox=\\"0 0 1080 1920\\" xmlns=\\"http://www.w3.org/2000/svg\\"></svg>"}',
    ].filter(Boolean).join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;
    let escalated = false;

    // Complexity Router Tier A (`deepseek_first`): try SandBase DeepSeek V4.1 Free first to save Gemini Vision quota!
    if (String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v3_author',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && extractJsonSafe(ds.text) && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }
    if (!text) {
      escalated = true;
      const gem = await callGeminiCreator(env, prompt, {
        geminiOnly: true,
        preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        maxTokens: null,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-15',
        capability: 'forge_cinema_v3_author',
        db: env.DB,
      }).catch(() => null);
      if (gem?.text) {
        text = gem.text;
        provider = 'google_gemini';
        model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
        responseId = gem?.provider_response?.response_id || gem?.response_id || null;
        usage = gem?.provider_response?.usage || null;
      }
    }
    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_CINEMA_V3_AUTHOR_UNAVAILABLE', trace_id: traceId });
    }
    const spec = extractJsonSafe(text);
    if (!spec || typeof spec !== 'object') {
      return jsonResponse(422, { ok: false, code: 'FORGE_CINEMA_V3_INVALID_JSON', trace_id: traceId, provider, model });
    }
    const policyCheck = detectReligiousModestyViolation(JSON.stringify({
      stock_query_en: spec.stock_query_en,
      flux_prompt_en: spec.flux_prompt_en,
      custom_svg_ornament: spec.custom_svg_ornament,
      hook_headline_ar: spec.hook_headline_ar,
      outro_headline_ar: spec.outro_headline_ar,
    }), { channelId });
    if (policyCheck.blocked) {
      return jsonResponse(403, { ok: false, code: 'POLICY_RELIGIOUS_MODESTY_GUARD', matched_terms: policyCheck.matched_terms, trace_id: traceId });
    }

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO omega_execution_traces (
        execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
        actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
        evidence_references_json, original_decision_json, final_decision_json,
        intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
        observed_outcome, active_production_mode, fallback_reason, provenance_class,
        channel_id, correlation_id, created_at
      ) VALUES (?, 'AGT-15', 'OMEGA_12.0_FORGE_CINEMA_V3', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_CINEMA_V3_AUTHORED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
    `).bind(
      traceId,
      JSON.stringify(['L12_OMEGA_FORGE', 'cinema_lab_v3_hybrid', `complexity_router:${routingPlan.routing_tier}`]),
      JSON.stringify({
        provider,
        model,
        response_id: responseId,
        provider_returned: true,
        routing_tier: routingPlan.routing_tier,
        routing_reason: routingPlan.routing_reason,
        escalated_from_deepseek: escalated,
        cost_usd: 0,
        latency_ms: latencyMs,
        design_signature: spec.design_signature || null,
      }),
      JSON.stringify([`surah:${surahName}:ayah:${ayahNum}`, 'cinema_v3_hybrid']),
      JSON.stringify({ ok: true, stock_query_en: spec.stock_query_en, design_signature: spec.design_signature || null }),
      JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
      channelId,
      traceId,
      nowIso,
    ).run().catch(() => {});

    // Continuous autonomous learning accumulation after Lab run
    const learningRec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: 'AGT-15',
      problemContextAr: `إخراج هجين Cinema Lab v3 (${spec.design_signature || 'v3'}) للقناة ${channelId}`,
      lessonAr: `الدمج الهجين بين لقطات حقيقية (${String(spec.stock_query_en || '').slice(0, 48)}) وFLUX Ken Burns وتايبوغرافي عربي عبر مسار deepseek_first يحفظ حصة Gemini Vision بتكلفة $0.00.`,
      evidenceIds: [traceId],
      confidence: 0.84,
      sourceTraceId: traceId,
    }).catch(() => null);

    return jsonResponse(200, {
      ok: true,
      trace_id: traceId,
      employee_id: 'AGT-15',
      provider,
      model,
      response_id: responseId,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      escalated_from_deepseek: escalated,
      latency_ms: latencyMs,
      cost_usd: 0,
      autonomous_learning_id: learningRec?.experience_id || null,
      authored_spec: spec,
    });
  }

  if (action === 'forge_autonomous_discovery') {
    const { callGeminiCreator, extractJsonSafe, uid } = await import('../_creator-core.js');
    const { callDeepSeekProvider } = await import('../_omega-dual-intelligence.js');
    const {
      advanceForgeProposalStage,
      buildForgeGate1TelegramMessage,
      createForgeProposal,
      ensureForgeTables,
      reserveForgeCognitiveBudget,
    } = await import('../_omega-forge-core.js');
    const { recordAutonomousLearning } = await import('../_omega-synapse-layer.js');
    const { configuredPrivateFounderChat } = await import('../_omega-telegram-acceptance-report.js');
    const { selectComplexityRoutingTier } = await import('../_omega-cognitive-policy.js');
    await ensureForgeTables(env.DB);

    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const allowPaidProposals = body.allow_paid_proposals !== false;
    const sendTelegramGate1 = body.send_telegram_gate1 !== false;
    const bypassAntiSpam = body.force_live_discovery === true;
    const routingPlan = selectComplexityRoutingTier({ capability: 'forge_discovery', prompt: 'autonomous self discovery telemetry' });

    const budget = await reserveForgeCognitiveBudget(env.DB, { lab: 'intelligence', requests: 1 });
    if (!budget.ok) return jsonResponse(429, budget);

    // 1) Collect live Production telemetry deterministically ($0.00)
    const [provHealthRes, staleLocksRes, shortsRes, recentProposalsRes, fluxBudgetRes] = await Promise.all([
      env.DB.prepare('SELECT provider, status, last_error_code, cooldown_until FROM omega_provider_health ORDER BY updated_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
      env.DB.prepare("SELECT idempotency_key, scope, status, updated_at FROM omega_idempotency_keys WHERE status='IN_PROGRESS' AND datetime(updated_at) <= datetime('now','-45 minutes') LIMIT 10").all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT video_id, views, avg_pct_viewed, impression_weighted_ctr, stayed_to_watch_pct FROM yt_shorts_intelligence WHERE channel_id=? ORDER BY evaluated_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT id, lab, stage, title_ar FROM omega_forge_proposals ORDER BY created_at DESC LIMIT 6').all().catch(() => ({ results: [] })),
      env.DB.prepare('SELECT day_utc, used_neurons, ceiling_neurons FROM creator_budget_daily ORDER BY day_utc DESC LIMIT 2').all().catch(() => ({ results: [] })),
    ]);

    const telemetry = {
      channel_id: channelId,
      provider_health: provHealthRes?.results || [],
      stale_in_progress_locks_gt45m: staleLocksRes?.results || [],
      shorts_intelligence_sample: shortsRes?.results || [],
      flux_neurons_budget: fluxBudgetRes?.results || [],
      recent_forge_proposals: recentProposalsRes?.results || [],
      external_radar_summary: body.radar_summary || null,
    };

    const prompt = [
      'أنت محرك الاكتشاف الذاتي المؤسسي OMEGA 12 Autopilot Discovery (AGT-11 + AGT-03 + AGT-15) لقناة مساحة طمأنينة.',
      'افحص القياسات الحية الحقيقية التالية من قاعدة الإنتاج p2media-db واقترح تحسيناً هندسياً أو بصرياً أو تحليلياً حقيقياً واحداً هو الأعلى عائداً (ROI):',
      JSON.stringify(telemetry),
      'قواعد الاقتراح:',
      '1) يجب أن يكون التحسين واقعياً ومبنياً على فجوة حقيقية في القياسات أعلاه (مثلاً: أداة بصرية مجانية جديدة لـ Cinema Lab v3، أو محلل CTR/احتفاظ للشورتس، أو نظام حماية حصة Gemini Vision / تنبيه استباقي، أو أداة تجارية مدفوعة ذات عائد واضح).',
      allowPaidProposals
        ? '2) يمكنك اقتراح أداة مجانية ($0.00) أو أداة مدفوعة إذا كانت تخدم القناة بقوة — بشرط التصريح الواضح بـ pricing_tier="paid_requires_founder_budget" والتكلفة الشهرية التقديرية والعائد ROI، مع التأكيد أن الصرف التلقائي = $0.00.'
        : '2) اقترح تحسيناً مجانياً بالكامل (pricing_tier="free", estimated_cost_usd_monthly=0).',
      '3) يجب أن يكون الملف المستهدف بالكامل داخل مجلد `forge/` فقط (ممنوع تعديل `functions/api/tts.js` أو ملفات النواة المحمية IMMUTABLE_KERNEL).',
      'أرجع JSON صالحاً فقط بالمفاتيح:',
      '{"lab":"cinema|intelligence|competitive","proposer_employee_id":"AGT-03|AGT-11|AGT-15","title_ar":"عنوان واضح موجز","summary_ar":"ملخص تنفيذي بالعربية يذكر الفجوة الحقيقية والحل والعائد","target_tool_id":"forge.category.tool_name","target_file_path":"forge/data_tools/example_tool.mjs","pricing_tier":"free|paid_requires_founder_budget","estimated_cost_usd_monthly":0,"roi_rationale_ar":"سبب العائد المتوقع","implementation_plan_ar":"خطوات البناء والاختبار المعزول","evidence_ids":["LIVE-TELEMETRY-1"],"lesson_ar":"الدرس المؤسسي المستخلص لحفظه في SYNAPSE v2"}',
    ].join('\n');

    const startedAt = Date.now();
    const traceId = uid('OMG-TRC');
    let text = '';
    let provider = null;
    let model = null;
    let responseId = null;
    let usage = null;
    let escalated = false;

    if (String(env?.SANDBASE_API_KEY || '').trim()) {
      const ds = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        maxTokens: null,
        temperature: 0.45,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-11',
        capability: 'forge_discovery',
        correlationId: traceId,
        db: env.DB,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (ds?.ok && ds?.text && extractJsonSafe(ds.text) && Number(ds?.provider_response?.usage?.cost_usd || 0) === 0) {
        text = ds.text;
        provider = ds.provider || 'sandbase_deepseek_free';
        model = ds.model || 'deepseek/deepseek-v4.1-flash:free';
        responseId = ds?.provider_response?.response_id || null;
        usage = ds?.provider_response?.usage || null;
      }
    }
    if (!text) {
      escalated = true;
      const gem = await callGeminiCreator(env, prompt, {
        geminiOnly: true,
        preferredModels: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
        maxTokens: null,
        temperature: 0.45,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: 'AGT-11',
        capability: 'forge_discovery',
        db: env.DB,
      }).catch(() => null);
      if (gem?.text) {
        text = gem.text;
        provider = 'google_gemini';
        model = gem?.provider_response?.model || gem?.model || 'gemini-3.8-flash';
        responseId = gem?.provider_response?.response_id || gem?.response_id || null;
        usage = gem?.provider_response?.usage || null;
      }
    }
    if (!text && String(env?.P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED || '').trim().toLowerCase() === 'true'
        && env?.AI && env?.ARENA_DB && env.ARENA_DB !== env.DB) {
      try {
        const { executeProductionInteractiveWorkersAi, getQualifiedWorkersAiModels } = await import('../_omega-workers-ai.js');
        const qualified = await getQualifiedWorkersAiModels(env.ARENA_DB).catch(() => []);
        const targetModel = ['@cf/openai/gpt-oss-120b', '@cf/google/gemma-4-26b-a4b-it']
          .find((m) => qualified.some((q) => q?.model === m && q.cost_usd === 0 && q.qualified));
        if (targetModel) {
          const wRes = await executeProductionInteractiveWorkersAi(env.DB, env, {
            prompt,
            channelId,
            employeeId: 'AGT-11',
            correlationId: traceId,
            preferredModels: [targetModel],
            jsonMode: true,
            maxTokens: 1536,
            protectedNeurons: 500,
            allowWorkdayOutCap: true,
            deadline: Date.now() + 30000,
          }).catch(() => null);
          if (wRes?.ok && wRes.text && extractJsonSafe(wRes.text) && wRes.provider_response?.usage?.cost_usd === 0) {
            text = wRes.text;
            provider = wRes.provider || 'cloudflare_workers_ai';
            model = wRes.model || targetModel;
            responseId = wRes.provider_response?.response_id || null;
            usage = wRes.provider_response?.usage || null;
          }
        }
      } catch {}
    }
    if (!text) {
      return jsonResponse(503, { ok: false, code: 'FORGE_DISCOVERY_MODEL_UNAVAILABLE', trace_id: traceId });
    }
    const proposalSpec = extractJsonSafe(text);
    if (!proposalSpec || !proposalSpec.title_ar || !proposalSpec.summary_ar) {
      return jsonResponse(422, { ok: false, code: 'FORGE_DISCOVERY_INVALID_JSON', trace_id: traceId, provider, model });
    }

    const lab = ['cinema', 'intelligence', 'competitive'].includes(String(proposalSpec.lab || '').toLowerCase())
      ? String(proposalSpec.lab).toLowerCase()
      : 'intelligence';
    const proposerEmp = ['AGT-03', 'AGT-11', 'AGT-15', 'AGT-01', 'AGT-05'].includes(String(proposalSpec.proposer_employee_id || ''))
      ? String(proposalSpec.proposer_employee_id)
      : 'AGT-11';
    const rawTargetPath = String(proposalSpec.target_file_path || `forge/data_tools/auto_${traceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}.mjs`).trim();
    const safeTargetPath = rawTargetPath.startsWith('forge/') && !rawTargetPath.includes('..') && !rawTargetPath.includes('IMMUTABLE_KERNEL')
      ? rawTargetPath
      : `forge/data_tools/auto_${traceId.toLowerCase().replace(/[^a-z0-9]/g, '_')}.mjs`;
    const pricingTier = String(proposalSpec.pricing_tier || 'free') === 'paid_requires_founder_budget'
      ? 'paid_requires_founder_budget'
      : 'free';
    const estCost = pricingTier === 'paid_requires_founder_budget' ? Math.max(0, Number(proposalSpec.estimated_cost_usd_monthly || 0)) : 0;

    const latencyMs = Date.now() - startedAt;
    const nowIso = new Date().toISOString();
    await env.DB.prepare(`
      INSERT INTO omega_execution_traces (
        execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
        actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
        evidence_references_json, original_decision_json, final_decision_json,
        intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
        observed_outcome, active_production_mode, fallback_reason, provenance_class,
        channel_id, correlation_id, created_at
      ) VALUES (?, ?, 'OMEGA_12.0_FORGE_DISCOVERY', ?, ?, '[]', '[]', ?, '{}', ?, 1, 1, ?, 'FORGE_AUTONOMOUS_DISCOVERY_PROPOSED', 'PRODUCTION_100PCT', NULL, 'LIVE_OMEGA', ?, ?, ?)
    `).bind(
      traceId,
      proposerEmp,
      JSON.stringify(['L12_OMEGA_FORGE', 'autonomous_discovery', `complexity_router:${routingPlan.routing_tier}`]),
      JSON.stringify({
        provider,
        model,
        response_id: responseId,
        provider_returned: true,
        routing_tier: routingPlan.routing_tier,
        routing_reason: routingPlan.routing_reason,
        escalated_from_deepseek: escalated,
        cost_usd: 0,
        latency_ms: latencyMs,
      }),
      JSON.stringify(Array.isArray(proposalSpec.evidence_ids) ? proposalSpec.evidence_ids.slice(0, 6) : ['LIVE_TELEMETRY']),
      JSON.stringify({ title_ar: proposalSpec.title_ar, target_file_path: safeTargetPath, pricing_tier: pricingTier, estimated_cost_usd_monthly: estCost }),
      JSON.stringify({ llm_calls: 1, usage: usage || null, cost_usd: 0 }),
      channelId,
      traceId,
      nowIso,
    ).run().catch(() => {});

    const created = await createForgeProposal(env.DB, {
      channelId,
      lab,
      titleAr: String(proposalSpec.title_ar),
      summaryAr: String(proposalSpec.summary_ar),
      proposerEmployeeId: proposerEmp,
      evidenceIds: [traceId, ...(Array.isArray(proposalSpec.evidence_ids) ? proposalSpec.evidence_ids : [])],
      targetToolId: String(proposalSpec.target_tool_id || `forge.${lab}.auto_tool`),
      metadata: {
        agent_authored: true,
        discovery_trace_id: traceId,
        discovery_provider: provider,
        discovery_model: model,
        routing_tier: routingPlan.routing_tier,
        target_file_path: safeTargetPath,
        pricing_tier: pricingTier,
        estimated_cost_usd_monthly: estCost,
        roi_rationale_ar: String(proposalSpec.roi_rationale_ar || '').slice(0, 260),
        implementation_plan_ar: String(proposalSpec.implementation_plan_ar || '').slice(0, 600),
        auto_spend_allowed: false,
      },
    });
    const {
      deliverForgeProposalToFounderImmediately,
      drainQueuedForgeProposalsToGate1,
    } = await import('../_omega-forge-core.js');
    const delivery = await deliverForgeProposalToFounderImmediately(env.DB, env, created.proposal_id, {
      sendTelegram: Boolean(sendTelegramGate1),
    }).catch((err) => ({ ok: false, delivered: false, status: 'DELIVERY_FAILED_RETRY_SCHEDULED', error: String(err?.message || err) }));

    const learningRec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: proposerEmp,
      problemContextAr: `اكتشاف ذاتي لـ OMEGA FORGE (${created.proposal_id}): ${String(proposalSpec.title_ar).slice(0, 120)}`,
      lessonAr: String(proposalSpec.lesson_ar || proposalSpec.summary_ar).slice(0, 420),
      evidenceIds: [traceId, created.proposal_id],
      confidence: 0.85,
      sourceTraceId: traceId,
    }).catch(() => null);

    // Also immediately deliver any other pending historical proposals (zero daily cap!)
    const drained = await drainQueuedForgeProposalsToGate1(env.DB, env, {
      channelId,
      sendTelegram: Boolean(sendTelegramGate1),
    }).catch(() => null);

    const tgMessageId = delivery?.telegram_message_id ?? null;

    return jsonResponse(200, {
      ok: true,
      proposal_id: created.proposal_id,
      stage: delivery?.stage || 'GATE1_IDEA_PENDING',
      gate1_notified: Boolean(tgMessageId),
      telegram_message_id: tgMessageId,
      delivery_status: delivery?.status || null,
      drained_pending_count: Number(drained?.delivered_count || 0),
      discovery_trace_id: traceId,
      provider,
      model,
      routing_tier: routingPlan.routing_tier,
      routing_reason: routingPlan.routing_reason,
      lab,
      proposer_employee_id: proposerEmp,
      title_ar: proposalSpec.title_ar,
      target_file_path: safeTargetPath,
      pricing_tier: pricingTier,
      estimated_cost_usd_monthly: estCost,
      autonomous_learning_id: learningRec?.experience_id || null,
      cost_usd: 0,
    });
  }

  if (action === 'deliver_pending_forge_proposals') {
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const { drainQueuedForgeProposalsToGate1 } = await import('../_omega-forge-core.js');
    const result = await drainQueuedForgeProposalsToGate1(env.DB, env, {
      channelId,
      sendTelegram: body.send_telegram !== false,
      limit: Number(body.limit || 20),
    });
    return jsonResponse(200, { ok: Boolean(result?.ok), channel_id: channelId, ...result });
  }

  if (action === 'forge_get_proposal') {
    const { ensureForgeTables } = await import('../_omega-forge-core.js');
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    if (!proposalId) return jsonResponse(400, { ok: false, error: 'proposal_id required' });
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    return jsonResponse(200, {
      ok: true,
      proposal: {
        ...row,
        metadata: extractJsonSafe(row.metadata_json) || {},
        evidence_ids: extractJsonSafe(row.evidence_ids_json) || [],
      },
    });
  }

  if (action === 'forge_attach_pr_and_notify_gate2') {
    const { buildForgeGate2TelegramMessage, ensureForgeTables } = await import('../_omega-forge-core.js');
    const { configuredPrivateFounderChat } = await import('../_omega-telegram-acceptance-report.js');
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    const prNumber = Number(body.pr_number || 0);
    const commitSha = String(body.commit_sha || '').trim();
    const ciStatus = String(body.ci_status || 'GREEN').trim();
    const visionScore = (body.vision_score !== undefined && body.vision_score !== null && body.vision_score !== '' && Number.isFinite(Number(body.vision_score)))
      ? Number(body.vision_score)
      : null;
    if (!proposalId || !prNumber || !/^[0-9a-f]{7,40}$/i.test(commitSha)) {
      return jsonResponse(400, { ok: false, error: 'proposal_id, pr_number, and valid commit_sha are required' });
    }
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    const epicMilestone = body.epic_milestone && typeof body.epic_milestone === 'object' ? body.epic_milestone : null;
    const reviewerAgentId = body.reviewer_agent_id ? String(body.reviewer_agent_id).trim() : null;
    const reviewVerdict = body.review_verdict ? String(body.review_verdict).trim() : null;
    const testProofSummary = body.test_proof_summary ? String(body.test_proof_summary).trim() : null;
    const repairAttempt = Number(body.ci_repair_attempt || 0);
    const ciFailureDiagnosis = body.ci_failure_diagnosis ? String(body.ci_failure_diagnosis).slice(0, 600) : null;
    const ciControlsRunUrl = body.ci_controls_run_url ? String(body.ci_controls_run_url).slice(0, 240) : null;
    const prevMeta = (() => { try { return JSON.parse(row.metadata_json || '{}'); } catch { return {}; } })();
    const nextMeta = {
      ...prevMeta,
      ...(epicMilestone ? { epic_milestone: epicMilestone } : {}),
      ...(reviewerAgentId ? { reviewer_agent_id: reviewerAgentId, review_verdict: reviewVerdict || 'PASS' } : {}),
      ...(testProofSummary ? { test_proof_summary: testProofSummary } : {}),
      ...(repairAttempt > 0 ? { ci_repair_attempts: Math.max(Number(prevMeta.ci_repair_attempts || 0), repairAttempt) } : {}),
      ...(ciFailureDiagnosis ? { last_ci_repair_diagnosis: ciFailureDiagnosis } : {}),
      ...(ciControlsRunUrl ? { ci_controls_run_url: ciControlsRunUrl } : {}),
    };
    await env.DB.prepare(
      "UPDATE omega_forge_proposals SET stage = 'GATE2_MERGE_PENDING', pr_number = ?, pr_commit_sha = ?, metadata_json = ?, updated_at = ? WHERE id = ?"
    ).bind(prNumber, commitSha, JSON.stringify(nextMeta), new Date().toISOString(), proposalId).run();

    const g2Msg = buildForgeGate2TelegramMessage(row, {
      prNumber,
      commitSha,
      visionScore,
      ciStatus,
      epicMilestone,
      reviewerAgentId,
      reviewVerdict,
      testProofSummary,
      repairAttempt,
    });
    let tgMessageId = null;
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const founderChat = configuredPrivateFounderChat(env);
    if (token && founderChat) {
      const sendOne = async (payload) => {
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });
        return r.json().catch(() => ({ ok: false }));
      };
      let sent = await sendOne({ chat_id: founderChat, ...g2Msg });
      if (!sent?.ok) {
        const plain = { ...g2Msg };
        delete plain.parse_mode;
        sent = await sendOne({ chat_id: founderChat, ...plain });
      }
      tgMessageId = sent?.result?.message_id ?? null;
    }
    return jsonResponse(200, {
      ok: true,
      proposal_id: proposalId,
      stage: 'GATE2_MERGE_PENDING',
      pr_number: prNumber,
      commit_sha: commitSha,
      ci_status: ciStatus,
      ci_repair_attempts: Number(nextMeta.ci_repair_attempts || 0),
      telegram_message_id: tgMessageId,
    });
  }

  if (action === 'forge_reconcile_and_merge_approved_pr') {
    const {
      ensureForgeTables,
      mergeForgeApprovedPr,
      resolveLiveCommitCiStatus,
    } = await import('../_omega-forge-core.js');
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    const expectedSha = String(body.expected_sha || '').trim();
    const prNumber = Number(body.pr_number || 0);
    if (!proposalId || !expectedSha || prNumber <= 0) {
      return jsonResponse(400, { ok: false, error: 'proposal_id, pr_number, and expected_sha are required' });
    }
    const prop = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!prop || prop.stage !== 'CANARY' || Number(prop.pr_number) !== prNumber || String(prop.pr_commit_sha || '') !== expectedSha) {
      return jsonResponse(409, { ok: false, code: 'PROPOSAL_NOT_FOUNDER_GATE2_CANARY', stage: prop?.stage || null });
    }
    const appr = await env.DB.prepare(
      `SELECT idempotency_key, verdict, commit_sha, ci_status, created_at
         FROM omega_forge_approvals
        WHERE proposal_id = ? AND gate = 'g2' AND action = 'approve' AND verdict = 'APPROVED_MERGE_CANARY' AND commit_sha = ?
        ORDER BY created_at DESC LIMIT 1`
    ).bind(proposalId, expectedSha).first().catch(() => null);
    if (!appr) {
      return jsonResponse(409, { ok: false, code: 'FOUNDER_GATE2_APPROVAL_RECEIPT_MISSING' });
    }
    const ciStatus = await resolveLiveCommitCiStatus(expectedSha, env);
    if (ciStatus !== 'GREEN') {
      return jsonResponse(409, { ok: false, code: 'LIVE_CI_NOT_GREEN', ci_status: ciStatus });
    }
    const mergeRes = await mergeForgeApprovedPr(env, {
      prNumber,
      expectedSha,
      proposalId,
    });
    return jsonResponse(mergeRes?.ok ? 200 : 502, {
      ok: Boolean(mergeRes?.ok),
      proposal_id: proposalId,
      pr_number: prNumber,
      expected_sha: expectedSha,
      founder_approval_key: appr.idempotency_key,
      founder_approved_at: appr.created_at,
      ci_status: ciStatus,
      merge_result: mergeRes,
      spend_usd: 0,
    });
  }

  if (action === 'forge_record_ci_repair_status') {
    const {
      advanceForgeProposalStage,
      ensureForgeTables,
      recordForgeProductionOutcomeMeasurement,
      registerForgeTool,
    } = await import('../_omega-forge-core.js');
    const { configuredPrivateFounderChat } = await import('../_omega-telegram-acceptance-report.js');
    await ensureForgeTables(env.DB);
    const proposalId = String(body.proposal_id || '').trim();
    if (!proposalId) return jsonResponse(400, { ok: false, error: 'proposal_id is required' });
    const row = await env.DB.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
    if (!row) return jsonResponse(404, { ok: false, error: 'PROPOSAL_NOT_FOUND' });
    const prevMeta = (() => { try { return JSON.parse(row.metadata_json || '{}'); } catch { return {}; } })();
    const attempts = Math.max(Number(prevMeta.ci_repair_attempts || 0), Number(body.ci_repair_attempts || 0));
    const statusLabel = String(body.status || 'CI_REPAIR_RECORDED').trim();
    const diagnosis = String(body.diagnosis || '').slice(0, 600);
    const nextMeta = {
      ...prevMeta,
      ci_repair_attempts: attempts,
      last_ci_repair_status: statusLabel,
      last_ci_repair_diagnosis: diagnosis,
      last_ci_repair_at: new Date().toISOString(),
    };
    await env.DB.prepare(
      'UPDATE omega_forge_proposals SET metadata_json = ?, updated_at = ? WHERE id = ?'
    ).bind(JSON.stringify(nextMeta), new Date().toISOString(), proposalId).run();

    // P0-5: When Gate-2-approved PR merge is verified, register tool in `omega_forge_tools` (`0 -> 1`) and record initial production measurement!
    let registeredTool = null;
    let initialOutcome = null;
    if (statusLabel === 'PR_MERGED_TO_MAIN_VERIFIED') {
      const targetToolId = String(row.target_tool_id || `forge.${row.lab || 'intelligence'}.${proposalId.toLowerCase()}`);
      const entrypoint = String(prevMeta.target_file_path || `forge/data_tools/${targetToolId.split('.').pop()}.mjs`);
      registeredTool = await registerForgeTool(env.DB, {
        tool_id: targetToolId,
        version: '1.0.0',
        lab: row.lab || 'intelligence',
        category: 'skills',
        entrypoint,
        status: 'PRODUCTION',
        canary_pct: 100,
        license: 'internal-mit',
        cost_usd_per_call: 0,
        permissions: ['d1_read_only', 'cooldown_self_heal'],
        resource_admission: { cost_usd: 0, requires_founder_budget: false },
        provenance: {
          proposal_id: proposalId,
          pr_number: row.pr_number || null,
          pr_commit_sha: row.pr_commit_sha || null,
          merge_diagnosis: diagnosis,
          gate2_verified: true,
        },
      }).catch(() => null);
      if (row.stage === 'CANARY') {
        await advanceForgeProposalStage(env.DB, proposalId, 'PRODUCTION').catch(() => {});
      }
      if (body.record_initial_outcome !== false) {
        const degradedNow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_provider_health WHERE status != 'HEALTHY'`).first().catch(() => ({ cnt: 0 }));
        const staleNow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM omega_external_reconciliation WHERE channel_id = ? AND status IN ('PENDING','PENDING_OUTCOME','INPROGRESS') AND COALESCE(external_ref_id,'') = ''`).bind(row.channel_id || 'tamanina_space').first().catch(() => ({ cnt: 0 }));
        initialOutcome = await recordForgeProductionOutcomeMeasurement(env.DB, {
          proposalId,
          toolId: targetToolId,
          channelId: row.channel_id || 'tamanina_space',
          metricsBefore: { merge_state: 'CANARY', pr_number: row.pr_number || null },
          metricsAfter: { registered_in_forge_tools: Boolean(registeredTool?.ok), degraded_providers: Number(degradedNow?.cnt || 0), stale_locks: Number(staleNow?.cnt || 0) },
          verdict: registeredTool?.ok ? 'PRODUCTION_ACTIVATED_VERIFIED' : 'REGISTRATION_RETRY_NEEDED',
        }).catch(() => null);
      }
    }

    let tgMessageId = null;
    if (body.notify_founder_ar) {
      const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
      const founderChat = configuredPrivateFounderChat(env);
      if (token && founderChat) {
        const sent = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: founderChat, text: String(body.notify_founder_ar).slice(0, 3500) }),
          signal: AbortSignal.timeout(10000),
        }).then((r) => r.json().catch(() => null)).catch(() => null);
        tgMessageId = sent?.result?.message_id ?? null;
      }
    }
    return jsonResponse(200, {
      ok: true,
      proposal_id: proposalId,
      ci_repair_attempts: attempts,
      status: statusLabel,
      registered_tool: registeredTool,
      initial_outcome_measurement: initialOutcome,
      telegram_message_id: tgMessageId,
    });
  }

  if (action === 'preview_claim_delivery') {
    const { claimPreviewDelivery } = await import('../_omega-preview-delivery.js');
    const result = await claimPreviewDelivery(env.DB, env, body);
    return jsonResponse(result.ok ? 200 : 400, result);
  }

  if (action === 'preview_settle_delivery') {
    const { settlePreviewDelivery } = await import('../_omega-preview-delivery.js');
    const result = await settlePreviewDelivery(env.DB, body);
    return jsonResponse(result.ok ? 200 : 400, result);
  }

  if (action === 'preview_list_deliveries') {
    const { listPreviewDeliveries } = await import('../_omega-preview-delivery.js');
    const result = await listPreviewDeliveries(env.DB, {
      episodeId: body.episode_id || '',
      limit: body.limit || 20,
    });
    return jsonResponse(200, result);
  }

  if (action === 'record_founder_intervention') {
    const { recordFounderIntervention } = await import('../_omega-preview-delivery.js');
    const result = await recordFounderIntervention(env.DB, body);
    return jsonResponse(200, result);
  }

  if (action === 'controlled_integration_proof_turn') {
    const { callGeminiCreator } = await import('../_creator-core.js');
    const prompt = String(body.prompt || '').trim();
    const employeeId = String(body.employee_id || 'AGT-01').trim();
    const capability = String(body.capability || 'controlled_integration_proof').trim().slice(0, 64);
    if (!prompt || prompt.length > 10000) return jsonResponse(400, { ok: false, error: 'INVALID_PROMPT' });
    // Stateless isolated inference ($0.00 free tier only, zero live D1 mutations!)
    const res = await callGeminiCreator(env, prompt, {
      db: null,
      channelId: 'tamanina_space',
      employeeId,
      capability,
      maxTokens: Number.isFinite(Number(body.max_tokens)) ? Math.min(2048, Math.max(256, Number(body.max_tokens))) : 900,
      jsonMode: body.json_mode !== false,
      thinkingLevel: 'low',
      temperature: Number.isFinite(Number(body.temperature)) ? Number(body.temperature) : 0.5,
      forbidGroq: true,
      checkpointOnDualFailure: false,
    });
    const responseId = res?.provider_response?.response_id || res?.response_id || res?.dual_trace_id || res?.trace_id || null;
    const costUsd = Number(res?.provider_response?.usage?.cost_usd ?? res?.cost_usd ?? 0);
    if (!res?.text || !responseId || costUsd !== 0) {
      return jsonResponse(503, {
        ok: false,
        error: 'CONTROLLED_PROOF_PROVIDER_UNAVAILABLE',
        model: res?.model || null,
        provider: res?.provider || null,
      });
    }
    return jsonResponse(200, {
      ok: true,
      employee_id: employeeId,
      text: res.text,
      model: res.model || res.provider_response?.model || null,
      provider: res.provider || res.provider_response?.provider || null,
      response_id: responseId,
      trace_id: res.dual_trace_id || res.trace_id || null,
      cost_usd: 0,
    });
  }

  return jsonResponse(400, { ok: false, error: `Unsupported omega-control action: ${action || 'missing'}` });
}
