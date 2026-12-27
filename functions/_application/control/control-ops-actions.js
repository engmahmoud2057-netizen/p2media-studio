/**
 * P2Media Clean Architecture — OMEGA Control Core Operations Actions Router (Application)
 * =====================================================================
 */

import {
  claimArenaHoldouts,
} from '../../_omega-arena-journal.js';
import {
  executeHostedTrendStage,
} from '../../_omega-hosted-trend.js';
import {
  cairoNow,
  jsonResponse,
} from '../../_creator-core.js';
import {
  runAutonomousProblemOwnershipCycle,
} from '../../_omega-autonomous-institution.js';
import {
  assertOmegaLeaseActive,
  createCorrelationId,
  getOmegaControlState,
  resolveOmegaFeatureFlags,
  triggerOmegaEmergencyKillSwitch,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  sendPrivateFounderAcceptanceReport,
} from '../../_omega-telegram-acceptance-report.js';
import {
  handleHumanDirectorMessage,
} from '../telegram/handle-human-director-message-use-case.js';
import {
  runDailyAutomatedAudit,
  truthfulOmegaStatus,
} from '../../_omega-continuous-assurance.js';
import {
  checkClockDriftAndLeaseRenewal,
} from '../../_omega-chaos-resilience.js';
import {
  runStoredAudienceReplay,
} from '../../_omega-audience-replay.js';
import {
  evaluateTransferredKnowledgeIndependently,
  runSynapseAutonomousLifecycle,
} from '../../_omega-synapse-layer.js';
import {
  quarantineStaleFractalSkillsForChannel,
  runDailyFractalLearningHook,
} from '../../_omega-fractal-engine.js';
import {
  resumeCheckpointedReasoningTasks,
  runContinuousDeepSeekProviderDiscovery,
  runDualIntelligenceCapability,
} from '../../_omega-dual-intelligence.js';
import {
  authorizeAutonomousPublishExecution,
  computeDynamicPublishingScheduleAndFrequency,
  evaluateAndTriggerEventDrivenProduction,
  executeP0NonDestructiveRecovery,
  ingestValidatedHistoricalEvidence,
  markCanaryValidated,
  quarantineUnauthorizedOmegaTasks,
  rescheduleUnpublishedEpisodeAutonomously,
  setOmegaOperatingMode,
  triggerAutomaticProtectionFallback,
} from '../../_omega-live-orchestrator.js';
import {
  conveneChannelExecutiveMeeting,
} from '../workday/convene-executive-meeting-use-case.js';
import {
  OMEGA_ADDITIVE_MIGRATION_STATEMENTS,
} from '../../_omega-migrations-bundle.js';
import {
  runFounderCouncilQaPolicy,
} from '../../_omega-founder-planning.js';
import {
  executePublicWorkdayCloudStage,
} from '../../_omega-public-workday.js';
import {
  constantTimeEq,
} from '../../_creator-core.js';

export async function handleOmegaControlOpsAction({ request, env, body, action, actor, correlationId }) {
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
    const {dashboardAuthorized}=await import("../../_dashboard-session.js");
    const {queueVerifiedFounderPublicWorkday}=await import("../../_omega-public-workday.js");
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
        const {deliverInstitutionalTelegramReport}=await import("../../_omega-telegram-executive.js");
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
    const { recoverMissingWorkdayReport } = await import("../../_omega-public-workday.js");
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
    const { retryFailedProactiveOutbox } = await import("../../_omega-telegram-executive.js");
    const { sendPrivateFounderAcceptanceReport } = await import("../../_omega-telegram-acceptance-report.js");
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
  return null;
}
