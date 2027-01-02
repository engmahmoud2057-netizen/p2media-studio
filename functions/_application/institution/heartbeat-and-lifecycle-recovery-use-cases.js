/**
 * P2Media Clean Architecture — Daily Lifecycle Recovery, Late Render & 15m Heartbeat Sweep
 * ========================================================================================
 */

import { eligibleStudioRevision, PERSISTENT_TRANSIENT_MAX_ATTEMPTS } from "../../_studio-remediation.js";
import { releaseDailyLongformEpisode, checkDailyShortsCompletedGate } from "../media/release-longform-episode-use-case.js";
import { longformRunsOfDay } from "../media/longform-daily-runs.js";
import { ensureReadIndexes } from "../../_infrastructure/d1/read-indexes-repository.js";
import { cairoNow, extractJsonSafe, uid } from "../../_creator-core.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import {
  postJanaFirstCommentsForPublicEpisodes,
  runDailyCompetitorVideoScout,
  runSalmaChannelSelfVideoAudit,
  runKhalidChannelRetrospectiveAudit,
} from "../../_omega-competitor-scout.js";
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from "../../_omega-foundation.js";
import {
  evaluateOrDispatchPendingSynapseTransfers,
  runSynapseAutonomousLifecycle,
} from "../../_omega-synapse-layer.js";
import { runDailyFractalLearningHook } from "../../_omega-fractal-engine.js";
import {
  ensureForgeTables,
  drainQueuedForgeProposalsToGate1,
  recordForgeProductionOutcomeMeasurement,
  recordInFlightToolGapIfJustified,
} from "../../_omega-forge-core.js";
import { diagnoseInstitutionalCognitiveFailures } from "../../../forge/intelligence/intelligence_lab.mjs";
import { getOmegaActivationState } from "../../_omega-live-orchestrator.js";
import { dispatchProactiveExecutiveDigest, retryFailedProactiveOutbox } from "../../_omega-telegram-executive.js";
import { sendPrivateFounderAcceptanceReport } from "../../_omega-telegram-acceptance-report.js";
import {
  healExpiredProviderCooldowns,
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
} from "../../_omega-dual-intelligence.js";
import { guardedRecovery as maybeDispatchUnattendedArenaRecovery, claimRecovery } from "../../_studio-integrity.js";
import { ensureAutonomousCompanyTables } from "../../_autonomous-company.js";
import { reconcileStudioYouTubePublications } from "../../_studio-atomic-claim.js";
import {
  dispatchBoundedWorkdayTaskRecovery,
  queueVerifiedFounderPublicWorkday,
  recoverMissingWorkdayReport,
  runDeterministicWorkdayRecoverySweep,
} from "../../_omega-public-workday.js";
import {
  runLiveProviderQuotaGuardSweep,
  reapStaleIdempotencyLocks,
  emitProactiveInstitutionalAlert,
  hasActiveMorningWorkflowRun,
  recoverFailedDailyAuditDelivery,
} from "../../_infrastructure/d1/institution-health-and-alerts-repository.js";
import { syncAutonomousOperationalFreshness } from "./freshness-and-sensors-use-cases.js";
import {
  discoverLiveInstitutionalSignals,
  runAutonomousProblemOwnershipCycle,
} from "./problem-ownership-use-cases.js";
import { remediateHeldWorkdaySlots } from "../workday/hold-remediation-use-case.js";

export async function recoverAutonomousDailyProductionLifecycle(rawEnv, {
  channelId = 'tamanina_space',
  triggerSlot = 'scheduled_cron',
  releaseWorkdayFn = null,
  remediateBlockedFn = null,
  conveneMeetingFn = null,
  suppressProactiveTelegram = false,
  fetchImpl = fetch,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd || channelId !== 'tamanina_space') {
    return { ok: false, skipped: true, status: 'AUTONOMOUS_RECOVERY_PRODUCTION_TAMANINA_ONLY' };
  }

  await ensureAutonomousCompanyTables(db).catch(() => {});
  const [ctrl, ch, actState] = await Promise.all([
    getOmegaControlState(db).catch(() => null),
    db.prepare('SELECT id, auto_pilot_enabled, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'SHADOW' })),
  ]);

  if (ctrl?.kill_switch_active || !ch || Number(ch.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'KILL_SWITCH_OR_CHANNEL_PAUSED' };
  }

  const cairo = cairoNow();
  const recoveryOnly = triggerSlot === 'production_continuation' || triggerSlot === 'workday_graceful_continuation' || triggerSlot === 'cloudflare_heartbeat';
  const isGracefulContinuation = triggerSlot === 'workday_graceful_continuation';
  const morningPreflight=triggerSlot==='morning_council_preflight';
  const freshness = recoveryOnly ? null : await syncAutonomousOperationalFreshness(env, {
    channelId,
    maxAgeMinutes: 180,
    runCuriosityAndExperiments: !morningPreflight,
    runCreativePipeline: !morningPreflight,
    advanceExperiments: !morningPreflight,
    runInstitutionalRadars: !morningPreflight,
  }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));

  // Pre-warm Marwan + Salma + Khalid multimodal sensors during morning_council_preflight whenever dedicated Backup Gemini keys
  // are configured ($0.00), so Council already has fresh intelligence in D1 and reserves its full request budget for Khalid Critic!
  const hasBackupGeminiForPreflight = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
  if (morningPreflight && hasBackupGeminiForPreflight) {
    await Promise.race([
      Promise.all([
        runDailyCompetitorVideoScout(db, env, { channelId, date: cairo.date, fetchImpl }).catch(() => null),
        runSalmaChannelSelfVideoAudit(db, env, { channelId, date: cairo.date, fetchImpl }).catch(() => null),
        runKhalidChannelRetrospectiveAudit(db, env, { channelId, date: cairo.date, fetchImpl }).catch(() => null),
      ]),
      new Promise((resolve) => setTimeout(resolve, 20000)),
    ]);
  }

  // The workflow owns its single council request. Never start a second one,
  // a studio release or optional research inside its freshness preflight.
  if(morningPreflight && !await db.prepare("SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=?")
      .bind('founder-live-workday:'+channelId+':'+cairo.date).first()) return {ok:Boolean(freshness?.ok),freshness};
  let meetingRecovery = null;
  let workdayRecovery = null;
  let studioRelease = null;
  let holdRemediation = null;
  let qaRemediation = null;
  let checkpointResume = null;
  let proactiveAlert = null;

  if (actState.operating_mode === 'LIVE_ADAPTIVE' && !actState.kill_switch_active) {
    const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
    let effectiveDate = cairo.date;
    let canonicalMtgId = `CMTG-PUB:${channelId}:${effectiveDate}`;
    let todayMtg = await db.prepare(
      'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? AND id = ? LIMIT 1'
    ).bind(channelId, effectiveDate, canonicalMtgId).first().catch(() => null);

    // Midnight rollover closure: if today's morning council hasn't convened yet and yesterday still has
    // an unfinished JOB_ASSIGNED workday with PENDING tasks, finish yesterday's workday cleanly without replaying completed work.
    if (!todayMtg && cairo.hhmm<'10:15') {
      const yWd = await db.prepare(
        `SELECT idempotency_key, status, correlation_id FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ? AND status IN ('QUEUED','JOB_ASSIGNED','WORKER_FAILED','COMPLETED','PARTIAL') LIMIT 1`
      ).bind(channelId, `founder-live-workday:${channelId}:${yesterdayCairo}`).first().catch(() => null);
      const yHasPendingStudioRelease = Boolean(
        yWd && ['COMPLETED', 'PARTIAL'].includes(yWd.status) && (
          !(await db.prepare(
            `SELECT 1 FROM omega_idempotency_keys WHERE scope = 'studio_workday_release' AND channel_id = ? AND idempotency_key LIKE ? AND status IN ('COMPLETED','COMPLETED_REJECTED','OUTCOME_UNVERIFIED') LIMIT 1`
          ).bind(channelId, `studio-workday-release:${channelId}:${yesterdayCairo}:%`).first().catch(() => null))
          || Boolean(await db.prepare(
            `SELECT 1 FROM creator_meetings WHERE id = ? AND channel_id = ? AND json_extract(decision_json,'$.studio_state') = 'HOLD_FOR_PRODUCTION_RELEASE' LIMIT 1`
          ).bind(`CMTG-PUB:${channelId}:${yesterdayCairo}`, channelId).first().catch(() => null))
        )
      );
      const canRecoverYesterday = ['JOB_ASSIGNED','QUEUED'].includes(yWd?.status)
        || yHasPendingStudioRelease
        || (yWd?.status === 'WORKER_FAILED' && Boolean(await db.prepare(
          `SELECT 1 FROM omega_tasks WHERE channel_id = ? AND correlation_id = ? AND status = 'FAILED' AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED') LIMIT 1`
        ).bind(channelId, yWd.correlation_id).first().catch(() => null)));
      if (canRecoverYesterday) {
        const yMtgId = `CMTG-PUB:${channelId}:${yesterdayCairo}`;
        const yMtg = await db.prepare(
          'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? AND id = ? LIMIT 1'
        ).bind(channelId, yesterdayCairo, yMtgId).first().catch(() => null);
        if (yMtg?.id) {
          effectiveDate = yesterdayCairo;
          canonicalMtgId = yMtgId;
          todayMtg = yMtg;
        }
      }
    }

    const cairoHour = Number(String(cairo.hhmm || '00:00').split(':')[0]);
    if (!todayMtg && !morningPreflight && cairoHour >= 11 && typeof conveneMeetingFn === 'function') {
      meetingRecovery = await conveneMeetingFn(env, {
        channelId,
        meetingSlot: '10:15_morning_briefing',
        notifyTelegram: false,
      }).catch(() => null);
      if (meetingRecovery?.id) todayMtg = { id: meetingRecovery.id };
      if (!suppressProactiveTelegram && meetingRecovery?.ok && meetingRecovery.id===canonicalMtgId && meetingRecovery.council_report_ar) {
        const {deliverInstitutionalTelegramReport}=await import("../../_omega-telegram-executive.js");
        await deliverInstitutionalTelegramReport(db,env,{channelId,category:'council_report',
          reportKey:'recovered-minutes:'+canonicalMtgId,titleAr:'محضر المجلس المستأنف',
          bodyAr:meetingRecovery.council_report_ar,evidenceIds:[canonicalMtgId]}).catch(()=>null);
      }
    }

    const wdRow = await db.prepare(
      `SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys
        WHERE scope = 'founder_live_workday' AND channel_id = ?
          AND idempotency_key LIKE ?
        ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId, `founder-live-workday:${channelId}:${effectiveDate}%`).first().catch(() => null);

    // Offer an interrupted assignment to the text-only repair path before
    // claiming any studio slot. Existing releases and accepted artifacts stay closed.
    const interrupted=wdRow && ['PARTIAL','WORKER_OUTCOME_UNVERIFIED'].includes(wdRow.status)
      && wdRow.response_json?.includes('SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED')
      && extractJsonSafe(wdRow.response_json)?.commit_sha!==env?.CF_PAGES_COMMIT_SHA
      && !await db.prepare(`SELECT 1 FROM omega_idempotency_keys WHERE scope='studio_workday_release'
        AND channel_id=? AND idempotency_key LIKE ? LIMIT 1`).bind(channelId,`studio-workday-release:${channelId}:${effectiveDate}:%`).first();
    if (todayMtg?.id === canonicalMtgId && (!wdRow || interrupted || ['COUNCIL_UNVERIFIED', 'COUNCIL_CLAIMED', 'JOB_ASSIGNED', 'QUEUED', 'WORKER_CLAIMED', 'WORKER_FAILED'].includes(wdRow.status))) {
      // Only recover if no competing morning workflow is running (fail-closed!) and stalled >= 10 min (COUNCIL_UNVERIFIED/COUNCIL_CLAIMED) or 25 min (JOB_ASSIGNED) or a newer release SHA is deployed
      const minStallMs = (wdRow?.status === 'COUNCIL_UNVERIFIED' ? 10 : 25) * 60 * 1000;
      const wdPrevSha = (() => { try { return JSON.parse(wdRow?.response_json || '{}')?.commit_sha || ''; } catch { return ''; } })();
      const isNewReleaseSha = interrupted || Boolean(['COUNCIL_UNVERIFIED', 'JOB_ASSIGNED', 'QUEUED', 'WORKER_FAILED'].includes(wdRow?.status) && wdPrevSha && env?.CF_PAGES_COMMIT_SHA && wdPrevSha !== env.CF_PAGES_COMMIT_SHA);
      const retryAt = Date.parse(extractJsonSafe(wdRow?.response_json || '{}')?.resume_after);
      const retryDue = ['JOB_ASSIGNED','QUEUED'].includes(wdRow?.status) && retryAt<=Date.now();
      const stalledLongEnough = retryAt>Date.now() ? false : retryDue || !wdRow || isNewReleaseSha || (isGracefulContinuation && wdRow?.status === 'JOB_ASSIGNED') || (Date.now() - Date.parse(wdRow.updated_at || '') > minStallMs);
      if (stalledLongEnough) {
        const activeMorning = await hasActiveMorningWorkflowRun(
          String(env?.GITHUB_DISPATCH_TOKEN || '').trim(),
          fetchImpl,
          { excludeSelf: triggerSlot === 'morning_council_preflight' || isGracefulContinuation },
        );
        if (activeMorning === false && /^[a-f0-9]{40}$/.test(String(env?.CF_PAGES_COMMIT_SHA || ''))) {
          const extra=wdRow?.idempotency_key==='founder-live-workday:'+channelId+':'+effectiveDate+':followup';
          workdayRecovery = await queueVerifiedFounderPublicWorkday(env, {
            updateId: Number(effectiveDate.replaceAll('-', '')+(extra?'02':'')),
            commitSha: env.CF_PAGES_COMMIT_SHA,
            scheduledMeeting: extra?'CMTG-TG:'+channelId+':'+effectiveDate:canonicalMtgId,
            recoverStalled: true,
            gracefulContinue: isGracefulContinuation || retryDue,
            workdayDate: effectiveDate,
          }).catch(() => null);
        } else {
          workdayRecovery = { skipped: true, reason: activeMorning === true ? 'ACTIVE_MORNING_RUN_PRESENT' : 'GITHUB_CHECK_OR_SHA_UNAVAILABLE' };
        }
      }
    }
    if ((!interrupted || workdayRecovery?.status==='WORKDAY_CLAIM_NOT_ACQUIRED')
        && wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status) && typeof releaseWorkdayFn === 'function') {
      // Recover missing slots and narrowly eligible revisions. Never reopen an episode.
      let slots = ['primary','secondary'];
      if (recoveryOnly) {
        const claimed = await db.prepare(`SELECT idempotency_key,status,response_json FROM omega_idempotency_keys
          WHERE scope='studio_workday_release' AND channel_id=? AND idempotency_key LIKE ?
            AND NOT (status='IN_PROGRESS' AND (response_json IS NULL OR datetime(updated_at)<=datetime('now','-8 minutes')) AND datetime(updated_at)<=datetime('now','-4 minutes'))`)
          .bind(channelId, `studio-workday-release:${channelId}:${effectiveDate}:%`).all();
        const uncollected = slots.filter(slot => !claimed.results.some(r=>r.idempotency_key.endsWith(':'+slot))).slice(0, 1);
        const persistentOpts = { allowPersistentTransient: env?.P2MEDIA_RUNTIME_ENV === 'production' && env?.P2MEDIA_PERSISTENT_TASK_RETRY !== 'false' };
        const revisions = slots.filter(slot => claimed.results.some(r =>
          r.idempotency_key.endsWith(':'+slot)
          && eligibleStudioRevision(r.status,extractJsonSafe(r.response_json) || {},slot,persistentOpts)));
        slots = [...new Set([...revisions,...uncollected])];
        if (env.P2MEDIA_RUNTIME_ENV==='production') {
          const allowed=[];
          const wdKind = wdRow?.idempotency_key?.endsWith(':followup') ? 'fu' : 'm';
          const deployTag = String(env?.CF_PAGES_COMMIT_SHA || '').slice(0, 7);
          for (const slot of slots) {
            const recoveryKey = [channelId, effectiveDate, slot, wdKind, deployTag].filter(Boolean).join(':');
            if (await claimRecovery(db, recoveryKey, Date.now(), { maxAttempts: PERSISTENT_TRANSIENT_MAX_ATTEMPTS, baseBackoffMs: 900000, maxBackoffMs: 3600000 }).catch(() => false)) {
              allowed.push(slot);
              // Give 1 slot per heartbeat the full ~102s request budget across SandBase -> Gemini -> Workers AI.
              if (recoveryOnly) break;
            }
          }
          slots=allowed;
        }
      }
      if (slots.length) studioRelease = await releaseWorkdayFn(env, { channelId, slots, missingOnly: recoveryOnly, workdayDate: effectiveDate }).catch(() => null);
    }

    // Bounded autonomous hold-remediation: when Layla (#14) or Hajar (AGT-07) holds a slot,
    // keep the held revision permanently HELD (never bypass!) and automatically trigger up to 2
    // distinct remediation revisions so daily production recovers cleanly without regression.
    if (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status)) {
      holdRemediation = await remediateHeldWorkdaySlots(env, {
        channelId,
        workdayDate: effectiveDate,
        studioRelease,
        conveneMeetingFn,
        fetchImpl,
      }).catch(() => null);
    }

    // Closed-loop QA remediation for blocked episodes (max 1 auto-remediation cap!)
    if (!recoveryOnly && typeof remediateBlockedFn === 'function') {
      const blockedEp = await db.prepare(
        `SELECT id, remediation_count FROM creator_episodes
          WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' AND COALESCE(remediation_count, 0) < 1
          ORDER BY updated_at DESC LIMIT 1`
      ).bind(channelId).first().catch(() => null);
      if (blockedEp?.id) {
        qaRemediation = await remediateBlockedFn(env, {
          channelId,
          episodeId: blockedEp.id,
          maxRemediations: 1,
        }).catch(() => null);
      }
    }
  }

  let auditDeliveryRecovery = null;
  if (resolveDualIntelligenceMode(env) === 'active') {
    checkpointResume = await resumeCheckpointedReasoningTasks(db, env, { maxItems: recoveryOnly ? 1 : 3, allowAuthorizedProductionResume: true }).catch(() => null);
  }
  if (!suppressProactiveTelegram) {
    auditDeliveryRecovery = await recoverFailedDailyAuditDelivery(env, { channelId }).catch(() => null);
  }

  // Non-blocking proactive escalation if critical staleness (>48h) or unrecoverable QA block (>=2 attempts) exists
  const unrecoverableEp = await db.prepare(
    `SELECT id, title_ar, remediation_count FROM creator_episodes
      WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' AND COALESCE(remediation_count, 0) >= 2
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);

  if (!suppressProactiveTelegram && unrecoverableEp?.id) {
    proactiveAlert = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: 'production_incident',
      priority: 'HIGH',
      titleAr: `تنبيه استباقي (${cairo.date}): حلقة متوقفة في فحص الجودة بعد استنفاد الإصلاح الذاتي`,
      bodyAr: `الحلقة ${unrecoverableEp.id} («${String(unrecoverableEp.title_ar || '').slice(0, 60)}») استنفدت ${unrecoverableEp.remediation_count} محاولات إصلاح ذاتي وبقيت محجوبة حفاظاً على الجودة. تستمر باقي عمليات القناة يومياً دون توقف.`,
      evidenceIds: [unrecoverableEp.id],
    });
  } else if (!suppressProactiveTelegram && freshness?.freshness_after?.status === 'CRITICAL_STALE') {
    proactiveAlert = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: 'production_incident',
      priority: 'HIGH',
      titleAr: `تنبيه استباقي (${cairo.date}): تأخر مزامنة بيانات يوتيوب لأكثر من 48 ساعة`,
      bodyAr: `عمر آخر مزامنة لقناة ${channelId} بلغ ${freshness.freshness_after.age_hours} ساعة. تحقّق من صلاحية رمز OAuth عند تفرغك؛ تستمر العمليات الآمنة بالبيانات الموثقة دون اختلاق أرقام.`,
      evidenceIds: [`channel:${channelId}:${cairo.date}`],
    });
  }

  // Sections 06 & 07 + P0-3: Once-daily natural operational wiring for Intelligence Lab + FRACTAL + SYNAPSE + Tool Gap Radar
  // Runs even on `production_continuation` (strictly bounded 1/day via `learnKey` at $0.00 so authorized diagnosis & learning are never silently skipped!).
  let intelligenceLabOutcome = null;
  let fractalDailyOutcome = null;
  let synapseLifecycleOutcome = null;
  let proactiveRetryOutcome = null;
  let forgeOutcomeMeasurement = null;
  let discoveryMissedRunRecovery = null;

  if (!suppressProactiveTelegram) {
    const ctrlLive = await getOmegaControlState(db).catch(() => null);
    const outboxEnv = ctrlLive && ctrlLive.omega_enabled && !ctrlLive.kill_switch_active
      ? { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true' }
      : env;
    proactiveRetryOutcome = await retryFailedProactiveOutbox(db, outboxEnv, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(outboxEnv, text),
      maxItems: 2,
    }).catch(() => null);
  }

  {
    const learnKey = `autonomous-daily-intel-learning:${channelId}:${cairo.date}`;
    const learnNowIso = new Date().toISOString();
    const learnClaim = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'autonomous_daily_intel_learning', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
    ).bind(learnKey, channelId, createCorrelationId('OMG-INT-LRN'), learnNowIso, learnNowIso).run().catch(() => null);

    if (learnClaim?.success === true && Number(learnClaim?.meta?.changes) === 1) {
      const learnCorr = createCorrelationId('OMG-LRN-DAY');
      const enabledEnv = {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: 'true',
        P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
        P2MEDIA_FF_OMEGA_FRACTAL: 'true',
      };

      // 1) Intelligence Lab real failure & negative-transfer diagnosis (preserves V4/V5 untouched!)
      intelligenceLabOutcome = await diagnoseInstitutionalCognitiveFailures(db, {
        channelId,
        lookbackHours: 72,
        correlationId: learnCorr,
      }).catch(() => null);

      // 2) FRACTAL daily learning hook driven ONLY by real observed weaknesses mapped to canonical FRACTAL domains
      //    (never fabricates synthetic weaknesses when all metrics are healthy!)
      const observedWeaknesses = {};
      if (Number(intelligenceLabOutcome?.qa_blocked_count || 0) > 0) observedWeaknesses.production_optimization = 0.45;
      if (Number(intelligenceLabOutcome?.negative_transfer_cases?.length || 0) > 0) observedWeaknesses.knowledge_transfer = 0.4;
      if (Number(intelligenceLabOutcome?.baseline_pass_rate_pct || 100) < 85) {
        observedWeaknesses.reasoning = Number((intelligenceLabOutcome.baseline_pass_rate_pct / 100).toFixed(2));
      }
      fractalDailyOutcome = await runDailyFractalLearningHook(db, enabledEnv, {
        channelId,
        meetingId: `CMTG-PUB:${channelId}:${cairo.date}`,
        observedWeaknesses,
        hasUsefulObjective: Object.keys(observedWeaknesses).length > 0,
        correlationId: learnCorr,
      }).catch(() => null);

      // 3) SYNAPSE autonomous lifecycle (ONLY when genuine verified omega_evidence_ledger row exists AND not already compiled -> zero duplicate inflation!)
      const latestEvd = await db.prepare(
        `SELECT id, source_type, metric_name, metric_value, created_at
           FROM omega_evidence_ledger
          WHERE channel_id = ?
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId).first().catch(() => null);
      if (latestEvd?.id) {
        const alreadyCompiled = await db.prepare(
          `SELECT id FROM omega_synapse_experiences
            WHERE channel_scope = ? AND supporting_evidence_ids_json LIKE ? LIMIT 1`
        ).bind(channelId, `%${latestEvd.id}%`).first().catch(() => null);
        if (!alreadyCompiled?.id) {
          synapseLifecycleOutcome = await runSynapseAutonomousLifecycle(db, enabledEnv, {
            channelId,
            sourceAgentId: 'AGT-03',
            targetAgentId: 'AGT-04',
            experienceInput: {
              problem_context_ar: `رصد تشغيلي موثق (${latestEvd.source_type}: ${latestEvd.metric_name}) على قناة ${channelId} بتاريخ ${cairo.date}`,
              supporting_evidence_ids: [latestEvd.id],
              successful_solution_ar: intelligenceLabOutcome?.improvement_plan?.experiment_plan?.hypothesis_ar
                || `تحديث سياق إنتاج الحلقة بناءً على قياس ${latestEvd.metric_name} الموثق (${latestEvd.id}).`,
              failed_alternatives: [],
              generalizable_principles: [`ربط قرارات الإنتاج بدليل ${latestEvd.metric_name} الموثق بدلاً من التخمين.`],
              applicable_conditions: [`قناة ${channelId} النشطة بدون تجاوز بوابات الجودة والشرع.`],
              limitations_counterexamples: ['يظل مرشح نقل خبرة قيد التقييم المستقل قبل الترقية المعتمدة.'],
              uncertainty_ar: 'مرشح نقل معرفة أولي من سجل التشغيل اليومي يحتاج تقييماً مستقلاً على حالات جديدة غير مرئية قبل الترقية.',
              confidence: 0.65,
            },
            transferPrincipleAr: `استخدام الدليل الموثق (${latestEvd.id}) لتحسين صياغة الفكرة والهوك في المهام التالية على ${channelId}.`,
            requiresOptionalLlmCalls: 0,
            correlationId: learnCorr,
          }).catch(() => null);
        } else {
          synapseLifecycleOutcome = { ok: true, deduplicated: true, experience_id: alreadyCompiled.id, transfer_status: 'EVIDENCE_ALREADY_COMPILED_NO_DUPLICATE' };
        }
      }

      // 3b) Honest G16 evaluation queue & readiness audit (NEVER passes unsigned objects to Ed25519 verifier or promotes unvalidated knowledge!)
      const synapseEvalQueue = await evaluateOrDispatchPendingSynapseTransfers(db, enabledEnv, {
        channelId,
        correlationId: learnCorr,
      }).catch(() => null);
      if (synapseEvalQueue?.ok) {
        await writeOmegaAuditLog(db, {
          actor: 'AGT-11',
          action: 'SYNAPSE_TRANSFER_EVAL_QUEUE_STATUS',
          channelId,
          correlationId: learnCorr,
          outcome: 'OK',
          detail: {
            verifier_public_jwk_configured: synapseEvalQueue.verifier_public_jwk_configured,
            total_candidates: synapseEvalQueue.total_candidates,
            distinct_candidates: synapseEvalQueue.distinct_candidates,
            pending_transfers: synapseEvalQueue.pending_transfers,
            evaluated_signed_count: synapseEvalQueue.evaluated_signed_count,
            awaiting_signed_evaluator_count: synapseEvalQueue.awaiting_signed_evaluator_count,
          },
        }).catch(() => {});
      }
      let toolGapOutcome = null;
      if (intelligenceLabOutcome?.status === 'FAILURES_DIAGNOSED_PLAN_GENERATED') {
        const topErr = intelligenceLabOutcome.recurring_reasoning_errors?.[0] || null;
        if (topErr && Number(topErr.occurrences || 0) >= 2) {
          toolGapOutcome = await recordInFlightToolGapIfJustified(db, env, {
            channelId,
            stage: 'experiment',
            employeeId: 'AGT-11',
            error_code: String(topErr.fallback_reason || topErr.observed_outcome || 'RECURRING_REASONING_ERROR'),
            error_message: `Recurring cognitive error x${topErr.occurrences}: ${topErr.observed_outcome}:${topErr.fallback_reason}`,
            evidence_ids: [intelligenceLabOutcome.learning_candidate_id || `intel:${channelId}:${cairo.date}`],
          }).catch(() => null);
        }
      }

      // Section 11 — Proactive, deduplicated Founder Telegram alerts for major discoveries, inventions, experimental verdicts & critical failures
      if (!suppressProactiveTelegram) {
        const alertsToEmit = [];
        if (freshness?.curiosity?.creative_pipeline?.status === 'CONCEPT_SELECTED_AND_DELEGATED') {
          alertsToEmit.push({
            category: 'independent_discovery',
            priority: 'MEDIUM',
            titleAr: `💡 اكتشاف إبداعي مفوّض (${cairo.date})`,
            bodyAr: `اكتشاف جديد على ${channelId} اجتاز النقد متعدد الموظفين والمنافسة الإبداعية وفُوّض للمهمة ${freshness.curiosity.creative_pipeline.delegated_task_id}.`,
            evidenceIds: [freshness.curiosity.creative_pipeline.delegated_task_id].filter(Boolean),
          });
        }
        if (toolGapOutcome?.proposal?.proposal_id && !toolGapOutcome.proposal.deduplicated && toolGapOutcome.proposal.stage === 'GATE1_IDEA_PENDING') {
          alertsToEmit.push({
            category: 'decision_requiring_approval',
            priority: 'HIGH',
            titleAr: `🧪 مقترح اختراع FORGE جديد بانتظار بوابة 1 (${toolGapOutcome.proposal.proposal_id})`,
            bodyAr: `رصد Tool Gap Radar فجوة حقيقية (${toolGapOutcome.remedy_class}) وفتح المقترح ${toolGapOutcome.proposal.proposal_id} بتكلفة $0.00.`,
            evidenceIds: [toolGapOutcome.signal_id, toolGapOutcome.proposal.proposal_id],
          });
        }
        const matureVerdict = (freshness?.experiments_lifecycle?.transitions || []).find(
          (t) => t.to === 'EVALUATED' && ['SUPPORTED', 'REJECTED'].includes(String(t.verdict || '')),
        );
        if (matureVerdict) {
          alertsToEmit.push({
            category: 'validated_learning',
            priority: 'MEDIUM',
            titleAr: `🔬 حكم تجربة علمية ناضجة (${matureVerdict.experiment_id}: ${matureVerdict.verdict})`,
            bodyAr: `اكتمل التقييم المستقل للتجربة ${matureVerdict.experiment_id} بعد نافذة >= 72 ساعة بحكم ${matureVerdict.verdict} (فرق=${matureVerdict.lift_pct ?? 'N/A'}%) بواسطة ${matureVerdict.evaluator_agent_id}.`,
            evidenceIds: [matureVerdict.experiment_id],
          });
        }
        if (Number(intelligenceLabOutcome?.withdrawn_negative_transfer_ids?.length || 0) > 0) {
          alertsToEmit.push({
            category: 'production_incident',
            priority: 'HIGH',
            titleAr: `⚠️ مختبر الذكاء: سحب مرشحات نقل سلبي (${intelligenceLabOutcome.withdrawn_negative_transfer_ids.length})`,
            bodyAr: `تم سحب المرشحات المسببة للنقل السلبي تلقائياً (${intelligenceLabOutcome.withdrawn_negative_transfer_ids.join(', ')}) لحماية جودة الاستدلال دون لمس V4/V5.`,
            evidenceIds: intelligenceLabOutcome.withdrawn_negative_transfer_ids,
          });
        }
        for (const al of alertsToEmit) {
          const emitted = await emitProactiveInstitutionalAlert(env, { channelId, ...al }).catch(() => null);
          if (!proactiveAlert && emitted?.dispatched?.length) proactiveAlert = emitted;
        }
      }

      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ?`
      ).bind(JSON.stringify({
        intelligence_lab_status: intelligenceLabOutcome?.status || null,
        fractal_status: fractalDailyOutcome?.status || null,
        synapse_transfer_status: synapseLifecycleOutcome?.transfer_status || null,
        tool_gap_remedy: toolGapOutcome?.remedy_class || null,
      }), new Date().toISOString(), learnKey).run().catch(() => {});
    }
  }

  // Deterministic expired-collaboration hygiene (zero LLM calls, $0.00):
  // Any OPEN collaboration event whose `expires_at` passed > 30 minutes ago is cleanly retired to TIMED_OUT_ORPHAN.
  let expiredCollabReaped = 0;
  try {
    const reapCollabRes = await db.prepare(
      `UPDATE omega_collab_events
          SET status = 'TIMED_OUT_ORPHAN', updated_at = ?
        WHERE channel_scope = ? AND status = 'OPEN'
          AND expires_at IS NOT NULL AND julianday(expires_at) < julianday('now', '-30 minutes')`
    ).bind(new Date().toISOString(), channelId).run();
    expiredCollabReaped = Number(reapCollabRes?.meta?.changes || 0);
    if (expiredCollabReaped > 0) {
      await writeOmegaAuditLog(db, {
        actor: 'autonomous_institution',
        action: 'EXPIRED_COLLAB_EVENTS_RECONCILED',
        channelId,
        correlationId: createCorrelationId('OMG-CLB-REAP'),
        outcome: 'OK',
        detail: { reaped_count: expiredCollabReaped, trigger_slot: triggerSlot },
      }).catch(() => {});
    }
  } catch { /* non-fatal */ }

  // Deterministic critical workday task recovery (0 LLM calls, $0.00):
  // Runs BEFORE and COMPLETELY INDEPENDENT OF discretionary problem-ownership cooldowns (6/day) or proposal limits!
  let deterministicWorkdayRecovery = null;
  if (triggerSlot !== 'production_blocker_verification') {
    deterministicWorkdayRecovery = await runDeterministicWorkdayRecoverySweep(env, {
      channelId,
      workdayDate: cairo.date,
      fetchImpl,
    }).catch((err) => ({ ok: false, action: 'DETERMINISTIC_RECOVERY_ERROR', error: String(err?.message || err).slice(0, 140) }));
  }

  // P0 Executive Autonomy — Natural hourly bounded autonomous problem discovery, ownership & recovery loop
  // (replaces the old 6-hour single-signal bottleneck while preserving max 6/day cap + per-signal 24h dedup + $0.00 spend)
  let problemOwnershipOutcome = null;
  if (triggerSlot !== 'production_blocker_verification') {
    const dailyOwned = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope = 'autonomous_problem_ownership_slot' AND channel_id = ?
          AND created_at >= ?`
    ).bind(channelId, `${cairo.date}T00:00:00`).first().catch(() => ({ cnt: 0 }));
    if (Number(dailyOwned?.cnt || 0) < 6) {
      const hourBucket = Math.floor(Date.now() / (3600 * 1000));
      const ownKey = `autonomous-problem-ownership-slot:${channelId}:h${hourBucket}`;
      const ownNowIso = new Date().toISOString();
      const ownClaim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'autonomous_problem_ownership_slot', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(ownKey, channelId, createCorrelationId('OMG-OWN-SLOT'), ownNowIso, ownNowIso).run().catch(() => null);
      if (ownClaim?.success === true && Number(ownClaim?.meta?.changes) === 1) {
        problemOwnershipOutcome = await runAutonomousProblemOwnershipCycle(env, {
          channelId,
          triggerSlot: `natural_lifecycle:${triggerSlot}`,
          fetchImpl,
          sendProactiveTelegram: !suppressProactiveTelegram,
        }).catch((err) => ({ ok: false, error: String(err?.message || err) }));
        await db.prepare(
          `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
        ).bind(JSON.stringify({
          status: problemOwnershipOutcome?.status || null,
          task_id: problemOwnershipOutcome?.task_id || null,
          final_action: problemOwnershipOutcome?.final_action || null,
          telegram_message_id: problemOwnershipOutcome?.telegram_message_id || null,
        }), new Date().toISOString(), ownKey).run().catch(() => {});
      }
    }
  }

  // P0-5 — Actually invoke `forge/data_tools/provider_quota_guard.mjs` (`evaluateProviderAndLockHealth`)
  // in Production (real runtime execution + safe stale-lock reaping + FLUX budget check + honest outcome measurement, $0.00)
  let providerQuotaGuardRun = null;
  let forgeGate1DrainOutcome = null;
  {
    await ensureForgeTables(db).catch(() => {});
    const guardFull = await runLiveProviderQuotaGuardSweep(db, channelId);
    const guardVerdict = guardFull._guard_verdict;
    const reapedByGuard = Number(guardFull.locks_reaped || 0);
    const degradedBeforeCnt = Number(guardFull.degraded_providers_before || 0);
    const degradedAfterCnt = Number(guardFull.degraded_providers_after || 0);
    const { _guard_verdict, ...guardSummary } = guardFull;
    providerQuotaGuardRun = guardSummary;

    const activeTools = await db.prepare(
      `SELECT tool_id, version, lab, entrypoint, status, provenance_json
         FROM omega_forge_tools
        WHERE status IN ('VALIDATED', 'PRODUCTION', 'CANARY')
        ORDER BY updated_at DESC LIMIT 3`
    ).all().catch(() => ({ results: [] }));
    for (const tool of (activeTools?.results || [])) {
      const measKey = `forge-prod-outcome:${tool.tool_id}:${channelId}:${cairo.date}`;
      const mNow = new Date().toISOString();
      const mClaim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'forge_prod_outcome_measurement', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(measKey, channelId, createCorrelationId('FRG-MEAS'), mNow, mNow).run().catch(() => null);
      if (mClaim?.success !== true || Number(mClaim?.meta?.changes || 0) !== 1) continue;

      let linkedProposalId = null;
      try { linkedProposalId = JSON.parse(tool.provenance_json || '{}')?.proposal_id || null; } catch (_) {}
      if (!linkedProposalId) {
        const pRow = await db.prepare(
          `SELECT id FROM omega_forge_proposals WHERE target_tool_id = ? ORDER BY updated_at DESC LIMIT 1`
        ).bind(tool.tool_id).first().catch(() => null);
        linkedProposalId = pRow?.id || null;
      }
      if (linkedProposalId) {
        const improved = reapedByGuard > 0 || degradedAfterCnt < degradedBeforeCnt;
        const verdict = degradedAfterCnt > degradedBeforeCnt
          ? 'OBSERVED_DEGRADED'
          : (improved ? 'OBSERVED_REMEDIATED_VERIFIED' : 'OBSERVED_HEALTHY_NO_INTERVENTION_NEEDED');
        forgeOutcomeMeasurement = await recordForgeProductionOutcomeMeasurement(db, {
          proposalId: linkedProposalId,
          toolId: tool.tool_id,
          channelId,
          metricsBefore: {
            stale_locks: Number(guardVerdict?.stale_locks?.abandoned_count || 0),
            degraded_providers: degradedBeforeCnt,
            flux_used_neurons: Number(guardVerdict?.flux_budget?.used_neurons || 0),
          },
          metricsAfter: {
            guard_module_invoked: true,
            stale_locks_reaped: reapedByGuard,
            stale_locks_remaining: Math.max(0, Number(guardVerdict?.stale_locks?.abandoned_count || 0) - reapedByGuard),
            degraded_providers: degradedAfterCnt,
            flux_status: guardVerdict?.flux_budget?.status || 'HEALTHY',
          },
          verdict,
        }).catch(() => null);
      }
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
      ).bind(JSON.stringify(forgeOutcomeMeasurement || { ok: true, tool_id: tool.tool_id, guard_module_invoked: true }), new Date().toISOString(), measKey).run().catch(() => {});
    }

    // Drain at most 1 queued FORGE `PROPOSAL` to `GATE1_IDEA_PENDING` + Telegram card once the 24h cap clears
    if (triggerSlot !== 'production_blocker_verification') {
      forgeGate1DrainOutcome = await drainQueuedForgeProposalsToGate1(db, env, {
        channelId,
        fetchImpl,
        sendTelegram: !suppressProactiveTelegram,
      }).catch(() => null);
    }
  }

  // P0-2 — Missed-run recovery for daily `omega12_auto_discovery.yml` (22:15 Cairo window, strictly 1/day via idempotency, $0.00)
  if (triggerSlot !== 'production_blocker_verification') {
    const cairoHour = Number(String(cairo.iso || '').slice(11, 13) || 0);
    const cairoMin = Number(String(cairo.iso || '').slice(14, 16) || 0);
    const pastDiscoveryWindow = cairoHour > 22 || (cairoHour === 22 && cairoMin >= 35);
    const ghTok = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
    if (pastDiscoveryWindow && ghTok && !workdayRecovery?.ok) {
      const discKey = `cron-auto-discovery:${channelId}:${cairo.date}`;
      const existingDisc = await db.prepare(
        `SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
      ).bind(discKey).first().catch(() => null);
      if (!existingDisc) {
        const dNow = new Date().toISOString();
        const dClaim = await db.prepare(
          `INSERT OR IGNORE INTO omega_idempotency_keys
            (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
           VALUES (?, 'cron_auto_discovery', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
        ).bind(discKey, channelId, createCorrelationId('OMG-DISC-REC'), dNow, dNow).run().catch(() => null);
        if (dClaim?.success === true && Number(dClaim?.meta?.changes || 0) === 1) {
          const dResp = await fetchImpl(
            'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega12_auto_discovery.yml/dispatches',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${ghTok}`,
                Accept: 'application/vnd.github+json',
                'User-Agent': 'P2Media-Discovery-MissedRun-Recovery/1.0',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ ref: 'main', inputs: { channel_id: channelId, force_live_discovery: 'false' } }),
              signal: AbortSignal.timeout(10000),
            },
          ).catch(() => null);
          const okDisp = Boolean(dResp?.ok);
          discoveryMissedRunRecovery = { dispatched: okDisp, http_status: dResp?.status || 0, idempotency_key: discKey };
          await db.prepare(
            `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?`
          ).bind(okDisp ? 'COMPLETED' : 'FAILED', JSON.stringify(discoveryMissedRunRecovery), new Date().toISOString(), discKey).run().catch(() => {});
          await writeOmegaAuditLog(db, {
            actor: 'autonomous_institution',
            action: 'CRON_AUTO_DISCOVERY_MISSED_RUN_RECOVERED',
            channelId,
            correlationId: createCorrelationId('OMG-DISC-REC'),
            outcome: okDisp ? 'OK' : 'ERROR',
            detail: discoveryMissedRunRecovery,
          }).catch(() => {});
        }
      }
    }
  }

  const arenaRecovery = recoveryOnly || triggerSlot === 'production_blocker_verification' ? null : await maybeDispatchUnattendedArenaRecovery(env, {
    triggerSource: `autonomous_lifecycle:${triggerSlot}`,
    slot: triggerSlot,
    fetchImpl,
  }).catch(() => null);

  await writeOmegaAuditLog(db, {
    actor: 'autonomous_institution',
    action: 'AUTONOMOUS_LIFECYCLE_CHECK_COMPLETED',
    channelId,
    correlationId: createCorrelationId('OMG-AUTO'),
    outcome: 'OK',
    detail: {
      trigger_slot: triggerSlot,
      operating_mode: actState.operating_mode,
      freshness_status: freshness?.status || null,
      workday_recovery: workdayRecovery?.status || workdayRecovery?.reason || null,
      studio_released_count: (studioRelease?.released || []).filter((r) => r.episode_id && !r.already_released).length,
      hold_remediation_status: holdRemediation?.status || null,
      qa_remediated_count: qaRemediation?.remediated?.length || 0,
      intelligence_lab_status: intelligenceLabOutcome?.status || null,
      fractal_daily_status: fractalDailyOutcome?.status || null,
      synapse_transfer_status: synapseLifecycleOutcome?.transfer_status || null,
      problem_ownership_status: problemOwnershipOutcome?.status || null,
      problem_ownership_task_id: problemOwnershipOutcome?.task_id || null,
      deterministic_workday_recovery_action: deterministicWorkdayRecovery?.action || null,
      expired_collab_reaped: expiredCollabReaped,
      provider_quota_guard_invoked: Boolean(providerQuotaGuardRun?.guard_module_invoked),
      provider_quota_guard_locks_reaped: Number(providerQuotaGuardRun?.locks_reaped || 0),
      forge_gate1_drain_status: forgeGate1DrainOutcome?.status || null,
      arena_recovery_dispatched: Boolean(arenaRecovery?.dispatched),
    },
  }).catch(() => {});

  return {
    ok: true,
    channel_id: channelId,
    trigger_slot: triggerSlot,
    operating_mode: actState.operating_mode,
    freshness,
    meeting_recovery: meetingRecovery,
    workday_recovery: workdayRecovery,
    studio_release: studioRelease,
    hold_remediation: holdRemediation,
    qa_remediation: qaRemediation,
    checkpoint_resume: checkpointResume,
    intelligence_lab: intelligenceLabOutcome,
    fractal_daily_learning: fractalDailyOutcome,
    synapse_daily_lifecycle: synapseLifecycleOutcome,
    problem_ownership: problemOwnershipOutcome,
    deterministic_workday_recovery: deterministicWorkdayRecovery,
    expired_collab_reaped: expiredCollabReaped,
    provider_quota_guard: providerQuotaGuardRun,
    forge_gate1_drain: forgeGate1DrainOutcome,
    proactive_alert: proactiveAlert,
    proactive_outbox_retry: proactiveRetryOutcome,
    forge_outcome_measurement: forgeOutcomeMeasurement,
    discovery_missed_run_recovery: discoveryMissedRunRecovery,
    arena_recovery: arenaRecovery,
  };
}

/**
 * Early & Catch-Up Studio Render Dispatch (`maybeDispatchLateStudioRender`, $0.00, 0 LLM calls):
 * Renders ready episodes as soon as they reach `ypp_approved_ready_to_render` after the 10:00 Cairo
 * Gemini quota reset (`10:30–23:30` Cairo, skipping only the exact 16:12–16:20 & 19:12–19:20 cron windows
 * so it never races the fixed crons). YouTube Data API v3 uploads them as `private` scheduled for
 * prime-time `publishAt` (`18:30` / `21:30` Cairo), giving 6–9 hours of buffer for QA/TTS retries.
 * Strictly enforces: 2/day cap, active studio locks, active GitHub runs, and 40m cooldown.
 */
export async function maybeDispatchLateStudioRender(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space' || !ghToken) {
    return { dispatched: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  // With a 2nd independent Gemini project key (`GEMINI_API_KEY_BACKUP`), keep retrying ready episodes 24/7
  // (skipping only fixed-cron race windows) so an approved episode never waits overnight to publish.
  const hasBackupGeminiKey = Boolean(String(env?.GEMINI_API_KEY_BACKUP || '').trim());
  const inRenderWindow = hasBackupGeminiKey ? true : (hhmm >= '10:30' && hhmm < '23:30');
  const racingFixedCron = (hhmm >= '10:12' && hhmm <= '10:20') || (hhmm >= '16:12' && hhmm <= '16:20') || (hhmm >= '19:12' && hhmm <= '19:20');
  if (!inRenderWindow || racingFixedCron) {
    return { dispatched: false, reason: 'OUTSIDE_CATCHUP_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { dispatched: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const tomorrowCairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' })
    .format(new Date(Date.parse(`${cairo.date}T12:00:00+02:00`) + 86400000));
  const hasFormatCol = await db.prepare('SELECT format FROM creator_episodes LIMIT 1').first().then(() => true).catch(() => false);
  const [readyShortEp, activeLock, baseTodayDoneRow] = await Promise.all([
    db.prepare(`SELECT id, publish_status FROM creator_episodes
      WHERE channel_id = ?
        ${hasFormatCol ? "AND COALESCE(format, 'short') = 'short'" : ''}
        AND publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
        AND COALESCE(TRIM(youtube_video_id), '') = ''
      ORDER BY CASE publish_status
        WHEN 'rendered_artifact_ready' THEN 0
        WHEN 'remediated_ready_to_rerender' THEN 1
        ELSE 2
      END ASC, created_at ASC LIMIT 1`).bind(channelId).first().catch(() => null),
    db.prepare(`SELECT idempotency_key FROM omega_idempotency_keys
      WHERE idempotency_key LIKE ? AND status = 'IN_PROGRESS' LIMIT 1`)
      .bind(`studio-active:${channelId}:%`).first().catch(() => null),
    db.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        ${hasFormatCol ? "AND COALESCE(format, 'short') = 'short'" : ''}
        AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
        AND COALESCE(TRIM(youtube_video_id), '') <> ''
        AND substr(created_at, 1, 10) = ?`).bind(channelId, cairo.date).first().catch(() => ({ cnt: 0 })),
  ]);
  // Strict Shorts-First Priority: a ready `long` episode is looked at when no Short is ready, or when the day's two Shorts are already up.
  const shortsOfTheDayAreUp = Number(baseTodayDoneRow?.cnt || 0) >= 2;
  let readyEp = readyShortEp;
  let readyFormat = 'short';
  if ((!readyEp?.id || shortsOfTheDayAreUp) && hasFormatCol) {
    const readyLongEp = await db.prepare(`SELECT id, publish_status,
        CASE WHEN json_valid(script_json) THEN json_extract(script_json, '$.workday_provenance.workday_date') END AS workday_date
      FROM creator_episodes
      WHERE channel_id = ?
        AND COALESCE(format, 'short') = 'long'
        AND publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
        AND COALESCE(TRIM(youtube_video_id), '') = ''
      ORDER BY CASE publish_status
        WHEN 'rendered_artifact_ready' THEN 0
        WHEN 'remediated_ready_to_rerender' THEN 1
        ELSE 2
      END ASC, created_at ASC LIMIT 1`).bind(channelId).first().catch(() => null);
    if (readyLongEp?.id) {
      // An episode approved late at night waited for that day's Shorts already; it must not wait for tomorrow's too.
      const shortsGate = await checkDailyShortsCompletedGate(db, channelId, readyLongEp.workday_date || cairo.date);
      if (!shortsGate.ready && !readyEp?.id) {
        return {
          dispatched: false,
          reason: 'WAITING_FOR_DAILY_SHORTS_TO_FINISH',
          episode_id: readyLongEp.id,
          format: 'long',
          shorts_gate: shortsGate,
        };
      }
      if (shortsGate.ready) {
        readyEp = readyLongEp;
        readyFormat = 'long';
      }
    }
  }
  if (!readyEp?.id) return { dispatched: false, reason: 'NO_READY_EPISODE' };
  const todayDoneRow = (readyFormat === 'long' && hasFormatCol)
    ? await db.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          AND COALESCE(format, 'short') = 'long'
          AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
          AND COALESCE(TRIM(youtube_video_id), '') <> ''
          AND substr(created_at, 1, 10) = ?`).bind(channelId, cairo.date).first().catch(() => ({ cnt: 0 }))
    : baseTodayDoneRow;
  let lockRunId = '';
  if (activeLock?.idempotency_key) {
    const lockMetaRow = await db.prepare(`SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`)
      .bind(activeLock.idempotency_key).first().catch(() => null);
    lockRunId = lockMetaRow?.response_json ? String(extractJsonSafe(lockMetaRow.response_json)?.run_id || '').trim() : '';
    if (!lockRunId) {
      return { dispatched: false, reason: 'ACTIVE_STUDIO_LOCK', lock: activeLock.idempotency_key };
    }
  }
  // Every run the Founder asked for after the day's first one may be filmed too.
  const dailyTarget = readyFormat === 'long' ? Math.max(1, (await longformRunsOfDay(db, channelId, cairo.date).catch(() => [])).length) : 2;
  const doneToday = Number(todayDoneRow?.cnt || 0);
  // Pillar 4 — Rolling T+1 Buffer: once today's 2 episodes are done and it is >= 13:00 Cairo,
  // allow 1 extra pre-scheduled T+1 buffer upload onto YouTube (`Private` + tomorrow `publishAt`)
  // ONLY when `readyEp` explicitly targets tomorrow's Cairo date and tomorrow has < 1 buffered video.
  let readyTargetsTomorrow = false;
  let tomorrowBuffered = 0;
  if (readyFormat === 'short' && doneToday >= dailyTarget && hhmm >= '13:00') {
    const [epSchedRow, tomorrowBufferRow] = await Promise.all([
      db.prepare(`SELECT substr(COALESCE(json_extract(script_json, '$.scheduled_publish_at'), ''), 1, 10) AS sched_date
        FROM creator_episodes WHERE id = ? AND channel_id = ?`)
        .bind(readyEp.id, channelId).first().catch(() => null),
      db.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          ${hasFormatCol ? "AND COALESCE(format, 'short') = 'short'" : ''}
          AND publish_status = 'youtube_upload_scheduled'
          AND COALESCE(TRIM(youtube_video_id), '') <> ''
          AND substr(COALESCE(json_extract(script_json, '$.scheduled_publish_at'), ''), 1, 10) = ?`)
        .bind(channelId, tomorrowCairoDate).first().catch(() => ({ cnt: 0 })),
    ]);
    readyTargetsTomorrow = epSchedRow?.sched_date === tomorrowCairoDate;
    tomorrowBuffered = Number(tomorrowBufferRow?.cnt || 0);
  }
  const allowRollingTPlusOneBuffer = readyFormat === 'short' && doneToday >= dailyTarget && hhmm >= '13:00' && readyTargetsTomorrow && tomorrowBuffered < 1;
  const effectiveDailyTarget = allowRollingTPlusOneBuffer ? (dailyTarget + 1) : dailyTarget;
  if (doneToday >= effectiveDailyTarget) {
    return {
      dispatched: false,
      reason: 'WINDOW_DAILY_TARGET_MET',
      done_today: doneToday,
      tomorrow_buffered: tomorrowBuffered,
      target: effectiveDailyTarget,
    };
  }

  // Fail-closed active GitHub run check on creator_os_studio.yml
  try {
    const runsResp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/runs?per_page=5',
      {
        headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Studio-Catchup/1.0' },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!runsResp?.ok) return { dispatched: false, reason: `GITHUB_CHECK_HTTP_${runsResp?.status || 0}` };
    const runsData = await runsResp.json().catch(() => null);
    const workflowRuns = Array.isArray(runsData?.workflow_runs) ? runsData.workflow_runs : [];
    const activeRun = workflowRuns.find((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status));
    if (activeRun) return { dispatched: false, reason: 'STUDIO_ALREADY_RUNNING', run_id: activeRun.id };
    if (activeLock?.idempotency_key) {
      // Only bypass a pre-upload IN_PROGRESS lock early when GitHub explicitly confirms its run finished as failure/cancelled!
      const lockRun = workflowRuns.find((r) => String(r?.id || '') === lockRunId);
      const provenDeadPreUpload = Boolean(lockRun && lockRun.status === 'completed' && ['failure', 'cancelled'].includes(lockRun.conclusion));
      if (!provenDeadPreUpload) {
        return { dispatched: false, reason: 'ACTIVE_STUDIO_LOCK', lock: activeLock.idempotency_key };
      }
    }
  } catch {
    return { dispatched: false, reason: 'GITHUB_CHECK_UNAVAILABLE' };
  }

  // Scope catch-up dispatch budget per ready episode so a failing/quarantined legacy episode
  // can NEVER exhaust COOLDOWN_OR_CAP for newly-released healthy episodes on the same day.
  // The narrator has only Google's voice, so a film waiting for it is tried across the whole quota day. The day is
  // Google's (Pacific): counted by Cairo's, the night used up every attempt before the quota came back at 10:00.
  const quotaDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(nowMs));
  const claimed = await claimRecovery(db, `studio-catchup:${channelId}:${quotaDay}:${readyEp.id}`, nowMs, {
    maxAttempts: 9,
    baseBackoffMs: 2400000,
    maxBackoffMs: 10800000,
  }).catch(() => false);
  if (!claimed) return { dispatched: false, reason: 'COOLDOWN_OR_CAP' };

  const disp = await fetchImpl(
    'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'P2Media-Studio-Catchup/1.0',
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        ref: String(env?.GITHUB_WORKFLOW_REF || 'main').trim() || 'main',
        inputs: {
          channel_id: channelId,
          format: readyFormat,
          dialect: 'egyptian',
          tts_engine: 'gemini',
          publish_youtube: 'true',
        },
      }),
    },
  ).catch(() => null);
  const ok = Boolean(disp?.ok || disp?.status === 204);
  return {
    dispatched: ok,
    reason: ok ? (allowRollingTPlusOneBuffer ? 'DISPATCHED_ROLLING_T_PLUS_1_BUFFER' : 'DISPATCHED_EARLY_STUDIO_RENDER') : `DISPATCH_HTTP_${disp?.status || 0}`,
    episode_id: readyEp.id,
    http_status: disp?.status || 0,
    done_today: doneToday,
    tomorrow_buffered: tomorrowBuffered,
    rolling_t_plus_1_buffer: allowRollingTPlusOneBuffer,
    target: effectiveDailyTarget,
  };
}

/**
 * Pillar 3 — 15:30 Cairo Zero-Output Fast-Track Circuit Breaker (`maybeRunAfternoonZeroOutputFastTrack`):
 * Checks between 15:30 and 22:30 Cairo whether today still has ZERO ready/remediating/uploaded episodes
 * after the morning workday finished with 0 released episodes or stalled >30m (excluding intentional `HOLD_DAY`).
 * Fenced to max 2 attempts/day and max 1 rescue episode/day, then immediately eligible for Studio render.
 */
export async function maybeRunAfternoonZeroOutputFastTrack(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  wdRow = null,
  fastTrackRescueFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space') {
    return { triggered: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  if (hhmm < '15:30' || hhmm >= '22:30') {
    return { triggered: false, reason: 'OUTSIDE_FAST_TRACK_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { triggered: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const hasFtFormatCol = await db.prepare('SELECT format FROM creator_episodes LIMIT 1').first().then(() => true).catch(() => false);
  const activeOrDone = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        ${hasFtFormatCol ? "AND COALESCE(format, 'short') = 'short'" : ''}
        AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready', 'qa_recheck_pending', 'qa_blocked_needs_fix')
          OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
              AND COALESCE(TRIM(youtube_video_id), '') <> ''
              AND substr(created_at, 1, 10) = ?))`
  ).bind(channelId, cairo.date).first().catch(() => ({ cnt: 1 }));
  if (Number(activeOrDone?.cnt || 0) > 0) {
    return { triggered: false, reason: 'TODAY_ALREADY_HAS_ACTIVE_OR_PUBLISHED_EPISODE', count: Number(activeOrDone.cnt) };
  }

  // If normal workday is still actively executing (<30m since last task step), let it finish naturally first.
  const currentWd = wdRow || await db.prepare(
    `SELECT idempotency_key, status, updated_at FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key LIKE ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${cairo.date}%`).first().catch(() => null);
  if (currentWd && ['COUNCIL_CLAIMED', 'WORKER_CLAIMED', 'JOB_ASSIGNED', 'QUEUED'].includes(currentWd.status)) {
    const ageMs = currentWd.updated_at ? (nowMs - Date.parse(currentWd.updated_at)) : Infinity;
    if (ageMs < 30 * 60 * 1000) {
      return { triggered: false, reason: 'NORMAL_WORKDAY_STILL_ACTIVE', workday_status: currentWd.status };
    }
  }
  // If workday just completed and normal slot release hasn't been attempted at all yet, let normal release run first.
  if (currentWd && ['COMPLETED', 'PARTIAL'].includes(currentWd.status)) {
    const relAttempts = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope = 'studio_workday_release' AND channel_id = ? AND idempotency_key LIKE ?`
    ).bind(channelId, `studio-workday-release:${channelId}:${cairo.date}:%`).first().catch(() => ({ cnt: 0 }));
    if (Number(relAttempts?.cnt || 0) === 0) {
      return { triggered: false, reason: 'AWAITING_INITIAL_WORKDAY_RELEASE' };
    }
  }

  const claimed = await claimRecovery(db, `fast-track-zero-output:${channelId}:${cairo.date}`, nowMs, {
    maxAttempts: 2,
    baseBackoffMs: 1800000,
    maxBackoffMs: 3600000,
  }).catch(() => false);
  if (!claimed) return { triggered: false, reason: 'COOLDOWN_OR_CAP' };

  const rescueFn = typeof fastTrackRescueFn === 'function'
    ? fastTrackRescueFn
    : await import("../media/fast-track-and-reserve.js").then((m) => m.releaseFastTrackZeroOutputEpisode).catch(() => null);
  if (typeof rescueFn !== 'function') {
    return { triggered: false, reason: 'RESCUE_FN_UNAVAILABLE' };
  }
  const outcome = await rescueFn(env, { channelId, targetDate: cairo.date, fetchImpl })
    .catch((err) => ({ ok: false, status: 'FAST_TRACK_CALL_ERROR', error: String(err?.message || err).slice(0, 140) }));
  return { triggered: true, ...outcome };
}

/**
 * Phase 2 — Calm-window Evergreen Reserve Replenishment Guard (`maybeReplenishEvergreenReserve`):
 * Runs strictly between 14:00 and 22:00 Cairo when today already has >= 1 active/published episode,
 * zero Studio locks are running, and `evergreen_reserve` READY count < 2 (max 1 replenishment/day).
 */
export async function maybeReplenishEvergreenReserve(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  replenishReserveFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space') {
    return { triggered: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  if (hhmm < '14:00' || hhmm >= '22:00') {
    return { triggered: false, reason: 'OUTSIDE_RESERVE_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { triggered: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const hasReserve = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='evergreen_reserve'").first().catch(() => null);
  if (!hasReserve) return { triggered: false, reason: 'EVERGREEN_TABLE_MISSING' };

  const hasResFormatCol = await db.prepare('SELECT format FROM creator_episodes LIMIT 1').first().then(() => true).catch(() => false);
  const [todayEpRow, activeLock, readyReserveRow] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          ${hasResFormatCol ? "AND COALESCE(format, 'short') = 'short'" : ''}
          AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready')
            OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
                AND COALESCE(TRIM(youtube_video_id), '') <> ''
                AND substr(created_at, 1, 10) = ?))`
    ).bind(channelId, cairo.date).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT idempotency_key FROM omega_idempotency_keys
        WHERE idempotency_key LIKE ? AND status = 'IN_PROGRESS' LIMIT 1`
    ).bind(`studio-active:${channelId}:%`).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM evergreen_reserve WHERE channel_id = ? AND status = 'READY'`
    ).bind(channelId).first().catch(() => ({ cnt: 2 })),
  ]);

  if (Number(todayEpRow?.cnt || 0) < 1) return { triggered: false, reason: 'PRIMARY_PRODUCTION_PRIORITY' };
  if (activeLock?.idempotency_key) return { triggered: false, reason: 'ACTIVE_STUDIO_LOCK' };
  if (Number(readyReserveRow?.cnt || 0) >= 2) return { triggered: false, reason: 'RESERVE_ALREADY_FULL', ready_count: Number(readyReserveRow.cnt) };

  const claimed = await claimRecovery(db, `evergreen-replenish-sweep:${channelId}:${cairo.date}`, nowMs, {
    maxAttempts: 2,
    baseBackoffMs: 3600000,
    maxBackoffMs: 7200000,
  }).catch(() => false);
  if (!claimed) return { triggered: false, reason: 'COOLDOWN_OR_CAP' };

  const fn = typeof replenishReserveFn === 'function'
    ? replenishReserveFn
    : await import("../media/fast-track-and-reserve.js").then((m) => m.replenishEvergreenReserveEpisode).catch(() => null);
  if (typeof fn !== 'function') return { triggered: false, reason: 'REPLENISH_FN_UNAVAILABLE' };

  const out = await fn(env, { channelId, targetDate: cairo.date, fetchImpl })
    .catch((err) => ({ ok: false, status: 'RESERVE_SWEEP_ERROR', error: String(err?.message || err).slice(0, 140) }));
  return { triggered: true, ...out };
}

/** Today's workday row and whether a finished workday still has a Short slot to release (shared by the sweep and its lanes). */
export async function readWorkdayReleaseState(db, env, { channelId, date, releaseWorkdayFn = null }) {
  const wdRow = await db.prepare(
    `SELECT idempotency_key, status, updated_at, json_extract(response_json,'$.commit_sha') workday_sha FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key LIKE ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${date}%`).first().catch(() => null);
  const waitingForStudio = Boolean(
    wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status)
    && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production'
    && typeof releaseWorkdayFn === 'function'
    && Number((await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope='studio_workday_release' AND channel_id=? AND idempotency_key LIKE ?
          AND status IN ('COMPLETED','COMPLETED_REJECTED','OUTCOME_UNVERIFIED')`
    ).bind(channelId, `studio-workday-release:${channelId}:${date}:%`).first().catch(() => ({ cnt: 2 })))?.cnt || 0) < 2
  );
  return { wdRow, waitingForStudio, workdayFinished: ['COMPLETED', 'PARTIAL'].includes(wdRow?.status) };
}

/**
 * Independent 15-Minute Cloudflare Heartbeat (`runCloudflareHeartbeatSweep`, $0.00, 0 LLM calls):
 * Eliminates reliance on unreliable GitHub Actions `on: schedule:` by reliably checking every 15 minutes:
 *   (a) Reaps stale >25m IN_PROGRESS locks, orphaned OMG-TSK-DEL-* delegations, & stale RESERVED SandBase rows,
 *   (b) Triggers workday recovery / auto-release via `recoverAutonomousDailyProductionLifecycle` when stalled/eligible,
 *   (c) Dispatches `private_telegram_recovery.yml` if any TG_RUNNING (>5m) or TG_WAITING checkpoint is open,
 *   (d) Runs `discoverLiveInstitutionalSignals` so employees never go blind during GitHub cron gaps.
 */
export async function runCloudflareHeartbeatSweep(rawEnv, {
  channelId = 'tamanina_space',
  releaseWorkdayFn = null,
  conveneMeetingFn = null,
  qaRemediationSweepFn = null,
  fastTrackRescueFn = null,
  replenishReserveFn = null,
  // True only when the scheduler also opened the `production_release_lane` requests for this tick. An older scheduler
  // never sends it, so episodes keep being released here whichever side deploys first.
  releaseLanesDispatched = false,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  await ensureReadIndexes(db);

  const reaped = await reapStaleIdempotencyLocks(db, { thresholdMinutes: 25, nowMs, studioReleaseThresholdMinutes: 8 }).catch(() => ({ ok: false, reaped_count: 0 }));
  const { _guard_verdict: _hbGuardInternal, ...providerQuotaGuard } = await runLiveProviderQuotaGuardSweep(db, channelId)
    .catch(() => ({ guard_module_invoked: false, status: 'GUARD_SWEEP_ERROR' }));

  const cairo = cairoNow();
  // Peek today's workday FIRST (< 5ms D1 read) so when a COMPLETED/PARTIAL workday is waiting for
  // studio_workday_release, we preserve ~90s of Cloudflare's 104s request budget for Writer LLM failover
  // instead of starving Paid -> Gemini Backup behind slow non-essential pre-release sweeps!
  const { wdRow, waitingForStudio: completedWdWaitingStudio, workdayFinished } = await readWorkdayReleaseState(db, env, {
    channelId, date: cairo.date, releaseWorkdayFn,
  });

  // (a.0) Deterministic critical workday recovery (0 LLM calls; skipped if today's workday is ALREADY COMPLETED!)
  let deterministicWorkdayRecovery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && wdRow?.status !== 'COMPLETED') {
    deterministicWorkdayRecovery = await runDeterministicWorkdayRecoverySweep(env, {
      channelId,
      workdayDate: cairo.date,
      fetchImpl,
    }).catch((err) => ({ ok: false, action: 'DETERMINISTIC_RECOVERY_ERROR', error: String(err?.message || err).slice(0, 140) }));
  }

  const signals = completedWdWaitingStudio ? [] : await discoverLiveInstitutionalSignals(db, channelId).catch(() => []);
  const {watchCouncil}=await import("../../_council-watch.js");
  // The date-scoped recovery below must not hide a pending pre-midnight job.
  const carry= !wdRow && cairo.hhmm<'10:15' && await db.prepare(
    `SELECT 1 pending FROM omega_idempotency_keys w JOIN omega_tasks t
       ON t.id=json_extract(w.response_json,'$.job.task_id') AND t.correlation_id=w.correlation_id AND t.channel_id=w.channel_id
       WHERE w.scope='founder_live_workday' AND w.channel_id=? AND w.status IN ('JOB_ASSIGNED','QUEUED')
         AND w.idempotency_key='founder-live-workday:'||w.channel_id||':'||date(?,'-1 day')
         AND t.status='PENDING' AND datetime(w.updated_at)<=datetime('now','-25 minutes')
         AND coalesce(datetime(json_extract(w.response_json,'$.resume_after')),datetime('now'))<=datetime('now') LIMIT 1`
  ).bind(channelId,cairo.date).first().catch(()=>null);
  // The runner may disappear after saving today's meeting before dispatching its workday.
  // Resume that meeting anytime during the day (00:05–23:45), never convene a replacement.
  const orphanMeeting=!wdRow && !carry?.pending && channelId==='tamanina_space' && cairo.hhmm>='00:05' && cairo.hhmm<'23:45'
    && await db.prepare('SELECT 1 present FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
      .bind('CMTG-PUB:'+channelId+':'+cairo.date,channelId,cairo.date).first().catch(()=>null);
  const morningWatch=!orphanMeeting && !wdRow && !carry?.pending && channelId==='tamanina_space'
    ? await watchCouncil(env,cairo,hasActiveMorningWorkflowRun,fetchImpl,nowMs).catch(()=>'WATCH_UNVERIFIED') : null;
  const wdAgeMs = wdRow?.updated_at ? (Date.now() - Date.parse(wdRow.updated_at)) : Infinity;
  const needsWorkdayLifecycle = Boolean(
    orphanMeeting?.present===1 || carry?.pending===1 || (['JOB_ASSIGNED','QUEUED','COUNCIL_UNVERIFIED','WORKER_OUTCOME_UNVERIFIED'].includes(wdRow?.status) && wdRow.workday_sha && env.CF_PAGES_COMMIT_SHA
      && wdRow.workday_sha!==env.CF_PAGES_COMMIT_SHA)
    || (wdRow && ['WORKER_CLAIMED', 'JOB_ASSIGNED', 'QUEUED', 'COUNCIL_UNVERIFIED', 'WORKER_FAILED'].includes(wdRow.status) && wdAgeMs > 25 * 60 * 1000)
    || (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status))
  );
  // (a.1) FAST zero-LLM critical dispatches (< 2s total) MUST run BEFORE slow LLM-bound `recoverAutonomousDailyProductionLifecycle`
  // so a 90s episode-release step can NEVER starve Telegram recovery or Early Studio Render dispatch!
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  const openTgRow = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints
      WHERE channel_id = ? AND capability = 'private_telegram'
        AND (status = 'TG_WAITING'
             OR (status IN ('TG_RUNNING', 'TG_INLINE_RUNNING') AND datetime(updated_at) <= datetime('now', '-5 minutes')))`
  ).bind(channelId).first().catch(() => ({ cnt: 0 }));
  const openTgCount = Number(openTgRow?.cnt || 0);
  let telegramRecoveryDispatch = { needed: openTgCount > 0, dispatched: false, open_checkpoints: openTgCount };
  if (openTgCount > 0 && ghToken) {
    try {
      const activeResp = await fetchImpl(
        'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/private_telegram_recovery.yml/runs?per_page=5',
        {
          headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Cloudflare-Heartbeat/1.0' },
          signal: AbortSignal.timeout(8000),
        },
      );
      const activeData = activeResp?.ok ? await activeResp.json().catch(() => null) : null;
      const alreadyRunning = Boolean((activeData?.workflow_runs || []).some((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)));
      if (!alreadyRunning) {
        const disp = await fetchImpl(
          'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/private_telegram_recovery.yml/dispatches',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ghToken}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
              'User-Agent': 'P2Media-Cloudflare-Heartbeat/1.0',
            },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({ ref: 'main', inputs: { mode: 'general_sweep' } }),
          },
        );
        telegramRecoveryDispatch = {
          needed: true,
          dispatched: disp?.status === 204 || disp?.ok === true,
          http_status: disp?.status || 0,
          open_checkpoints: openTgCount,
        };
      } else {
        telegramRecoveryDispatch = { needed: true, dispatched: false, reason: 'ALREADY_RUNNING', open_checkpoints: openTgCount };
      }
    } catch (err) {
      telegramRecoveryDispatch = { needed: true, dispatched: false, error: String(err?.message || err).slice(0, 120), open_checkpoints: openTgCount };
    }
  }

  // (a.1b) Essential Daily Intelligence Sweep ($0.00 via dedicated Backup Gemini keys):
  // Guarantees BOTH Marwan's same-day competitor video study AND Salma's own-channel visual self-audit
  // exist in D1 independently of /api/meeting's 100s timeout!
  // Only defer when studio release runs INSIDE this same request (never defer when cron_dispatcher already
  // gave release lanes their own dedicated requests via `releaseLanesDispatched`).
  const deferIntelForStudio = completedWdWaitingStudio && !releaseLanesDispatched;
  let dailyMarwanSalmaIntel = deferIntelForStudio ? { status: 'DEFERRED_FOR_STUDIO_RELEASE' } : null;
  const hasBackupGemForIntel = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
  if (!deferIntelForStudio && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && channelId === 'tamanina_space' && hasBackupGemForIntel && cairo.hhmm >= '00:10') {
    try {
      const [todayMarwanRow, recentSalmaRow] = await Promise.all([
        db.prepare(
          `SELECT COUNT(DISTINCT json_extract(payload_json, '$.video_id')) AS cnt FROM omega_forge_radar_signals
            WHERE channel_id = ? AND source = 'marwan_daily_youtube_scout'
              AND json_valid(payload_json)
              AND json_extract(payload_json, '$.scouted_on_cairo_date') = ?`
        ).bind(channelId, cairo.date).first().catch(() => null),
        db.prepare(
          `SELECT id FROM omega_forge_radar_signals
            WHERE channel_id = ? AND source = 'salma_channel_self_audit'
              AND datetime(created_at) >= datetime('now', '-3 days')
            LIMIT 1`
        ).bind(channelId).first().catch(() => null),
      ]);
      const marwanNeedsToday = Number(todayMarwanRow?.cnt || 0) < 2;
      if (marwanNeedsToday || !recentSalmaRow?.id) {
        const intelDeployTag = String(env?.CF_PAGES_COMMIT_SHA || '').slice(0, 7);
        const intelRecoveryKey = [`daily-intel-marwan-salma`, channelId, cairo.date, intelDeployTag].filter(Boolean).join(':');
        const intelClaimed = await claimRecovery(db, intelRecoveryKey, nowMs, {
          maxAttempts: 12,
          baseBackoffMs: 900000,
          maxBackoffMs: 3600000,
        }).catch(() => false);
        if (intelClaimed) {
          const [mRes, sRes] = await Promise.race([
            Promise.all([
              marwanNeedsToday
                ? runDailyCompetitorVideoScout(db, env, { channelId, date: cairo.date, fetchImpl }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 80) }))
                : Promise.resolve({ ok: true, skipped: true, reason: 'ALREADY_FRESH_TODAY' }),
              !recentSalmaRow?.id
                ? runSalmaChannelSelfVideoAudit(db, env, { channelId, date: cairo.date, fetchImpl }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 80) }))
                : Promise.resolve({ ok: true, skipped: true, reason: 'ALREADY_FRESH_3D' }),
            ]),
            new Promise((resolve) => setTimeout(() => resolve([{ ok: false, reason: 'HEARTBEAT_INTEL_TIMEOUT' }, { ok: false, reason: 'HEARTBEAT_INTEL_TIMEOUT' }]), 30000)),
          ]);
          dailyMarwanSalmaIntel = {
            marwan: mRes?.status || mRes?.reason || (mRes?.ok ? 'OK' : 'FAILED'),
            salma: sRes?.status || sRes?.reason || (sRes?.ok ? 'OK' : 'FAILED'),
          };
        } else {
          dailyMarwanSalmaIntel = { status: 'COOLDOWN_OR_CAP' };
        }
      } else {
        dailyMarwanSalmaIntel = { marwan: 'FRESH_TODAY', salma: 'FRESH_3D' };
      }
    } catch (err) {
      dailyMarwanSalmaIntel = { error: String(err?.message || err).slice(0, 100) };
    }
  }

  let studioCatchupDispatch = await maybeDispatchLateStudioRender(env, {
    channelId,
    cairo,
    fetchImpl,
    nowMs,
  }).catch((err) => ({ dispatched: false, reason: 'CATCHUP_ERROR', error: String(err?.message || err).slice(0, 120) }));

  // (a.2) Workday continuation / release check if workday is stalled >25m or completed awaiting release
  let lifecycle = null;
  if (needsWorkdayLifecycle && !(releaseLanesDispatched && workdayFinished) && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    lifecycle = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId,
      triggerSlot: 'cloudflare_heartbeat',
      releaseWorkdayFn,
      conveneMeetingFn,
      fetchImpl,
    }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));
  }

  // (a.3) Pillar 3 — 15:30 Cairo Fast-Track Zero-Output Circuit Breaker: if normal lifecycle still left 0 episodes
  // on an active non-HOLD_DAY afternoon, produce 1 independent Hager-approved Short and immediately kick Studio render!
  let fastTrackRescue = null;
  if (!releaseLanesDispatched && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    fastTrackRescue = await maybeRunAfternoonZeroOutputFastTrack(env, {
      channelId,
      cairo,
      wdRow,
      fastTrackRescueFn,
      fetchImpl,
      nowMs,
    }).catch((err) => ({ triggered: false, reason: 'FAST_TRACK_SWEEP_ERROR', error: String(err?.message || err).slice(0, 120) }));
    if (!studioCatchupDispatch?.dispatched && (fastTrackRescue?.episode_id || lifecycle?.studio_release?.released?.some((r) => r?.episode_id))) {
      studioCatchupDispatch = await maybeDispatchLateStudioRender(env, {
        channelId,
        cairo,
        fetchImpl,
        nowMs,
      }).catch(() => studioCatchupDispatch);
    }
  }

  // (a.4) Phase 2 — Calm-window Evergreen Reserve auto-replenishment (keeps >= 2 READY approved Shorts)
  let evergreenReplenish = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && !fastTrackRescue?.triggered) {
    evergreenReplenish = await maybeReplenishEvergreenReserve(env, {
      channelId,
      cairo,
      replenishReserveFn,
      fetchImpl,
      nowMs,
    }).catch((err) => ({ triggered: false, reason: 'RESERVE_SWEEP_ERROR', error: String(err?.message || err).slice(0, 120) }));
  }

  // (a.4b) Strictly Isolated Daily 5–10m Long-Form Documentary (`longform_daily`, opt-in via channel bible):
  // Runs ONLY after today's Shorts have completely finished releasing, rendering, and uploading/scheduling on YouTube,
  // and NEVER on a busy Shorts-release or Fast-Track rescue tick!
  let dailyLongformRelease = releaseLanesDispatched ? { status: 'RUNS_IN_OWN_REQUEST' } : null;
  if (
    !releaseLanesDispatched
    && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production'
    && !completedWdWaitingStudio
    && !fastTrackRescue?.triggered
    && !studioCatchupDispatch?.dispatched
  ) {
    dailyLongformRelease = await releaseDailyLongformEpisode(env, {
      channelId,
      workdayDate: cairo.date,
      fetchImpl,
    }).catch((err) => ({ ok: false, status: 'LONGFORM_SWEEP_ERROR', error: String(err?.message || err).slice(0, 120) }));
    if (dailyLongformRelease?.episode_id && !studioCatchupDispatch?.dispatched) {
      studioCatchupDispatch = await maybeDispatchLateStudioRender(env, {
        channelId,
        cairo,
        fetchImpl,
        nowMs,
      }).catch(() => studioCatchupDispatch);
    }
  }

  // (a.5) AGT-09 (Jana) — Post employee-authored first engagement comment once scheduled videos flip Public (idempotent, $0.00)
  let janaFirstComments = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    janaFirstComments = await postJanaFirstCommentsForPublicEpisodes(db, env, {
      channelId,
      fetchImpl,
      limit: 2,
    }).catch(() => null);
  }

  // (b) Retry any retry-safe FAILED_RETRYABLE outbox reports & recover missing workday report (deduplicated!)
  let outboxRetry = null;
  let missingWorkdayReportRecovery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    outboxRetry = await retryFailedProactiveOutbox(db, env, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false }),
      maxItems: 2,
    }).catch(() => null);
    if (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status)) {
      missingWorkdayReportRecovery = await recoverMissingWorkdayReport(env, {
        channelId,
        workdayDate: cairo.date,
      }).catch(() => null);
    }
  }

  // (b.5) Closed-loop QA auto-remediation sweep (`qa_recheck_pending` + `qa_blocked_needs_fix`)
  let qaAutoRemediation = null;
  if (typeof qaRemediationSweepFn === 'function') {
    qaAutoRemediation = await qaRemediationSweepFn(env, {
      channelId,
      fetchImpl,
      maxRechecks: 2,
      maxSubstantive: 2,
    }).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 140) }));
  }

  // (b.6) Immediate durable delivery & retry sweep for all pending/interrupted FORGE invention proposals (zero daily cap!)
  let forgeProposalDelivery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    forgeProposalDelivery = await drainQueuedForgeProposalsToGate1(db, env, {
      channelId,
      fetchImpl,
      sendTelegram: true,
      limit: 20,
    }).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 140) }));
  }

  // (b.7) Independent background V4/V5 Arena continuity whenever resource reserves permit
  // (NEVER postpones scientific experiments for any 7-day observation window; strictly preserves Production reserves & fail-closed active-run check!)
  let arenaBackgroundRecovery = null;
  if (!needsWorkdayLifecycle && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && env?.ARENA_DB && env.ARENA_DB !== db) {
    arenaBackgroundRecovery = await maybeDispatchUnattendedArenaRecovery(env, {
      triggerSource: 'cloudflare_heartbeat',
      slot: 'heartbeat_background_arena',
      fetchImpl,
      nowMs,
    }).catch(() => null);
  }

  await writeOmegaAuditLog(db, {
    actor: 'cloudflare_heartbeat',
    action: 'CLOUDFLARE_HEARTBEAT_SWEEP',
    channelId,
    correlationId: createCorrelationId('OMG-HB'),
    outcome: 'OK',
    detail: {
      reaped_locks: reaped.reaped_count || 0,
      reaped_delegations: reaped.reaped_delegations || 0,
      reaped_sandbase_reservations: reaped.reaped_sandbase_reservations || 0,
      provider_quota_guard_invoked: Boolean(providerQuotaGuard?.guard_module_invoked),
      provider_quota_guard_status: providerQuotaGuard?.status || null,
      provider_quota_guard_locks_reaped: Number(providerQuotaGuard?.locks_reaped || 0),
      deterministic_workday_recovery_action: deterministicWorkdayRecovery?.action || null,
      deterministic_workday_recovery_dispatch: deterministicWorkdayRecovery?.status || deterministicWorkdayRecovery?.recovery?.dispatch_status || null,
      signals_detected: signals.length,
      signal_types: [...new Set(signals.map((s) => s.signal_type))],
      morning_watch:morningWatch,
      daily_marwan_salma_intel: dailyMarwanSalmaIntel,
      studio_catchup_dispatch: studioCatchupDispatch?.reason || null,
      fast_track_zero_output_status: fastTrackRescue?.status || fastTrackRescue?.reason || null,
      evergreen_replenish_status: evergreenReplenish?.status || evergreenReplenish?.reason || null,
      daily_longform_status: dailyLongformRelease?.status || (dailyLongformRelease?.episode_id ? 'RELEASED' : null),
      workday_lifecycle_triggered: needsWorkdayLifecycle,
      workday_recovery_status: lifecycle?.workday_recovery?.status || lifecycle?.workday_recovery?.reason || null,
      outbox_recovered_count: Number(outboxRetry?.recovered_count || 0),
      missing_workday_report_status: missingWorkdayReportRecovery?.status || null,
      qa_rechecks_dispatched: Number(qaAutoRemediation?.rechecks_dispatched || 0),
      qa_rechecks_escalated: Number(qaAutoRemediation?.rechecks_escalated || 0),
      qa_substantive_remediated: Number(qaAutoRemediation?.substantive_remediation?.remediated_count || 0),
      forge_proposals_delivered: Number(forgeProposalDelivery?.delivered_count || 0),
      forge_proposals_status: forgeProposalDelivery?.status || null,
      arena_background_dispatched: Boolean(arenaBackgroundRecovery?.dispatched),
      arena_background_reason: arenaBackgroundRecovery?.reason || (arenaBackgroundRecovery?.dispatched ? 'DISPATCHED' : null),
      telegram_recovery: telegramRecoveryDispatch,
      spend_usd: 0,
    },
  }).catch(() => {});

  return {
    ok: true,
    channel_id: channelId,
    reaped,
    provider_quota_guard: providerQuotaGuard,
    deterministic_workday_recovery: deterministicWorkdayRecovery,
    signals_count: signals.length,
    signal_types: [...new Set(signals.map((s) => s.signal_type))],
    workday_lifecycle_triggered: needsWorkdayLifecycle,
    lifecycle,
    outbox_retry: outboxRetry,
    missing_workday_report_recovery: missingWorkdayReportRecovery,
    qa_auto_remediation: qaAutoRemediation,
    studio_catchup_dispatch: studioCatchupDispatch,
    fast_track_zero_output: fastTrackRescue,
    evergreen_replenish: evergreenReplenish,
    daily_longform_release: dailyLongformRelease,
    forge_proposal_delivery: forgeProposalDelivery,
    arena_background_recovery: arenaBackgroundRecovery,
    telegram_recovery: telegramRecoveryDispatch,
    spend_usd: 0,
  };
}

/**
 * Institution-wide synthesis verification & bounded autonomous recovery entry point for ALL 16 employees
 * across non-Telegram workflows (collaboration, autonomous problem ownership, executive synthesis).
 */
