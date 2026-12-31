/**
 * P2Media Clean Architecture — Queue & Execute Public Workday Cloud Stage Use Cases (Application)
 * ===============================================================================================
 */

import { routeAssignment, routeStudio } from "../../_workday-delivery.js";
import { outbound as fetch } from "../../_studio-transport.js";
import { extractStructuredWorkdayLessons } from "../../_omega-learning-verifier.js";
import { fetchPublicAudienceCountsDetailed } from "../../_omega-telegram-public-report.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import { planVerdicts, writerContext, literalReviews, verseChoice } from "../../_studio-remediation.js";
import { countLessons, verifiedRefs } from "../../_studio-integrity.js";
import { cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe, uid } from "../../_creator-core.js";
import {
  createCorrelationId,
  getOmegaControlState,
  OMEGA_CONTRACT_POLICY,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import {
  retryCheckpoint,
  executePublicWorkdayStage,
  PUBLIC_WORKDAY_READ_TOOLS,
} from "../../_omega-dual-intelligence.js";
import { WORKDAY_TASK_CONTRACT } from "../../_r003-validation-contracts.js";
import {
  parseTypedWorkdayEnvelope,
  normalizeWorkdaySlotId,
} from "../../_domain/workday/typed-handoff-envelope.js";
import { deliverInstitutionalTelegramReport } from "../../_omega-telegram-executive.js";
import {
  safeText,
  sanitizeWorkdayArtifactText,
  classifyWorkdayArtifactFailure,
  stageKey,
  savedOnce,
  validDependencies,
  extractVerifiedCouncilMetrics,
  sanitizeWorkdayFollowUpDependencies,
  computeArtifactSha256Hex,
  isOptionalWorkdayTask,
  workdayPeerContext,
  isApprovedProductionReceiptCost,
  workdayError,
  deferred,
  NON_RETRYABLE_WORKDAY_PLANNING_SQL_LIST,
} from "../../_domain/workday/workday-policies.js";
import {
  liveGrantSql,
  proof,
  validToolHint,
  transient,
  followupVerdicts,
  validateWorkdayDependencyArtifacts,
  readWorkdayPublicEvidence,
  workdayTextContinuation,
  restoreRejectedDeliverables,
  recordNaturalWorkdayPublishingDecision,
} from "../../_infrastructure/d1/workday-evidence-and-receipts.js";
import { buildStructuredCouncilTransparencyReportAr } from "./workday-recovery-and-reporting.js";

export async function queueVerifiedFounderPublicWorkday(env,{channelId='tamanina_space',updateId,commitSha,scheduledMeeting=null,recoverStalled=false,gracefulContinue=false,workdayDate=null}) {
  const db=env.DB, todayCairo=cairoNow().date, token=String(env.GITHUB_DISPATCH_TOKEN || '').trim();
  const chId = String(channelId || 'tamanina_space').trim() || 'tamanina_space';
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const date = (workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate) && (workdayDate === todayCairo || workdayDate === yesterdayCairo))
    ? workdayDate
    : todayCairo;
  if (env.P2MEDIA_RUNTIME_ENV!=='production' || !/^[a-f0-9]{40}$/.test(commitSha || '')
      || commitSha!==env.CF_PAGES_COMMIT_SHA || !Number.isSafeInteger(updateId) || updateId<0
      || !token || String(env.GITHUB_WORKFLOW_REF || 'main')!=='main') return {ok:false,status:'WORKDAY_CLOUD_ADMISSION_UNVERIFIED'};
  const id=`WD-${commitSha.slice(0,8)}-${updateId}`, corr=createCorrelationId('OMG-WD'), now=new Date().toISOString();
  const fail=status=>({ok:false,status,workday_id:id});
  const grantSql = liveGrantSql(env);
  try {
    const live = Boolean(await db.prepare(`SELECT 1 FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
      WHERE o.id='global' AND ${grantSql}`).bind(commitSha,commitSha).first());
    const followup=scheduledMeeting===`CMTG-TG:${chId}:${date}`;
    if(followup) {
      if(!live || date!==todayCairo || updateId!==Number(date.replaceAll('-','')+'02')) return fail('FOLLOWUP_GRANT_REQUIRED');
      const meeting=await db.prepare("SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=? AND meeting_slot='telegram_founder_request'").bind(scheduledMeeting,chId,date).first();
      const plan=JSON.parse(meeting?.decision_json||'null');
      const held=await db.prepare("SELECT 1 FROM omega_dynamic_publish_decisions WHERE channel_id=? AND verdict='HELD_BY_EXECUTIVE' AND json_extract(new_value_json,'$.meeting_id')=?").bind(chId,`CMTG-PUB:${chId}:${date}`).first();
      if(!held || !plan?.model_generated || !plan.provenance?.response_id || !isApprovedProductionReceiptCost(plan.provenance) ||
          !['primary','secondary'].every(k=>plan['today_'+k+'_slot']?.decision==='APPROVE_SLOT' && planVerdicts(plan)[k]==='APPROVE_SLOT'))
        return fail('FOLLOWUP_SCOPE_UNVERIFIED');
    }
    if (!followup && scheduledMeeting && (!live || scheduledMeeting!==`CMTG-PUB:${chId}:${date}`)) return fail('SCHEDULED_LIVE_GRANT_REQUIRED');
    const scope=live?'founder_live_workday':'founder_public_workday';
    // A completed pre-review workday can be submitted for arbitration once.
    // Leave its receipts and task states intact. Never repeat its planning step.
    const prior=live && !followup ? await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COMPLETED'
        AND json_extract(response_json,'$.kill_epoch')=(SELECT kill_epoch FROM omega_control_state WHERE id='global')
        AND json_extract(response_json,'$.commit_sha')<>?
        AND json_extract(response_json,'$.job.ordinal') IS NULL`).bind(stageKey(date,true,chId),commitSha).first() : null;
    let reviewOf=prior ? JSON.parse(prior.response_json).workday_id : null;
    // Older adjudication stored one follow_up even when the decision covered
    // multiple corrections. Reconcile it once, without replaying settled work.
    const legacy=reviewOf && !scheduledMeeting && await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COMPLETED'
        AND channel_id=? AND json_extract(response_json,'$.reviewOf')=?
        AND json_extract(response_json,'$.commit_sha')<>?
        AND json_extract(response_json,'$.kill_epoch')=(SELECT kill_epoch FROM omega_control_state WHERE id='global')`)
      .bind(stageKey(date,true,chId)+':review',chId,reviewOf,commitSha).first();
    let reconcile=false;
    if (legacy) {
      const priorReview=JSON.parse(legacy.response_json);
      const last=priorReview.history?.at(-1);
      if (last?.job?.review && last.artifact?.employee_id==='AGT-01' && last.artifact.receipt?.response_id
          && priorReview.artifact?.receipt?.response_id && !priorReview.pending?.length) {
        const decision=JSON.parse(last.artifact.text_ar);
        if (decision.follow_up && !Object.hasOwn(decision,'follow_ups')
            && decision.follow_up.task_ar===priorReview.job.task_ar
            && decision.follow_up.owner_role_id===priorReview.artifact.employee_id) {
          reconcile=true;
          reviewOf=priorReview.workday_id;
        }
      }
    }
    const claimKey=stageKey(date,live,chId)+(followup?':followup':reconcile?':review:reconcile':reviewOf?':review':'');
    const row=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,?,c.id,?,'QUEUED',json_set(?, '$.kill_epoch',o.kill_epoch,'$.youtube_channel_id',c.youtube_channel_id),?,?
      FROM creator_channels c JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
      WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND a.auto_protection_active=0
        AND (?=0 OR ${grantSql})`)
      .bind(claimKey,scope,corr,JSON.stringify({workday_id:id,channel_id:chId,reviewOf,reconcile,date,...(followup?{founder_followup:true}:{}),commit_sha:commitSha,founder:scheduledMeeting?null:'direct_private_founder',scheduledMeeting,
        scope:live?'LIVE_ADAPTIVE':'PUBLIC_TEXT_WORKDAY_ONLY',production_plan_approved:false}),now,now,chId,Number(live),commitSha,commitSha).run();
    let resumed=false;
    if (!savedOnce(row)) {
      if (!live || (followup && !recoverStalled)) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
      await restoreRejectedDeliverables(db,env,claimKey,commitSha,now);
      // A queued dispatch can be lost without the Council ever being claimed.
      // Reuse the atomic stage claim. Never reopen an in-flight provider call.
      const unattended = Boolean(recoverStalled && scheduledMeeting && live);
      if (unattended) {
        const stale = await db.prepare(`SELECT status,response_json,correlation_id,updated_at FROM omega_idempotency_keys
          WHERE idempotency_key=? AND scope='founder_live_workday' AND channel_id=?
          AND status='WORKER_CLAIMED' AND datetime(updated_at)<=datetime('now','-25 minutes')`).bind(claimKey,chId).first();
        if (stale) {
          const state = JSON.parse(stale.response_json);
          // The HTTP client may have disappeared after submission. Preserve this
          // task as uncertain and advance only to a different pending task.
          const [next,...pending] = state.pending || [];
          const worker_failure = {...workdayError(null,'worker','WORKER_RUNNER_LOST'),outcome_unverified:true,receipt_verified:false};
          const saved = next ? {...state, job:next,pending,history:[...(state.history || []),{job:state.job,worker_failure}]}
            : {...state,worker_failure};
          const fence = db.prepare(`UPDATE omega_idempotency_keys AS w SET status=?,response_json=?,updated_at=?
            WHERE idempotency_key=? AND status='WORKER_CLAIMED' AND response_json=? AND correlation_id=?
              AND datetime(updated_at)<=datetime('now','-25 minutes')
              AND EXISTS (SELECT 1 FROM omega_tasks t JOIN creator_channels c ON c.id=t.channel_id
                JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
                WHERE t.id=? AND t.channel_id=w.channel_id AND t.correlation_id=w.correlation_id AND t.status='RUNNING'
                AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
                AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
                AND a.auto_protection_active=0 AND ${grantSql})`)
            .bind(next?'JOB_ASSIGNED':'WORKER_OUTCOME_UNVERIFIED',JSON.stringify(saved),stale.updated_at,claimKey,
              stale.response_json,stale.correlation_id,state.job.task_id,commitSha,commitSha);
          const task = db.prepare(`UPDATE omega_tasks SET status='OUTCOME_UNVERIFIED',error_msg='WORKER_RUNNER_LOST',checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)),updated_at=?
            WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND changes()=1`)
            .bind(JSON.stringify(workdayError(null,'worker','WORKER_RUNNER_LOST')),now,state.job.task_id,chId,stale.correlation_id);
          const fenced = await db.batch([fence,task]);
          if (fenced.every(savedOnce) && !next) return fail('WORKER_OUTCOME_UNVERIFIED');
        }
      }
      // Restore zero-LLM-call date-rollover rejections (COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED / PUBLIC_COUNCIL_CAIRO_DAY_CHANGED)
      // back to PENDING without ever touching COMPLETED or OUTCOME_UNVERIFIED tasks.
      if (unattended) {
        const dateFailed = await db.prepare(`SELECT status,response_json,correlation_id FROM omega_idempotency_keys
          WHERE idempotency_key=? AND scope='founder_live_workday' AND channel_id=?
            AND status='WORKER_FAILED' AND json_extract(response_json,'$.commit_sha')<>?`).bind(claimKey, chId, commitSha).first().catch(() => null);
        if (dateFailed?.correlation_id) {
          const rejectedTasks = (await db.prepare(`SELECT id, checkpoint_json FROM omega_tasks
            WHERE channel_id=? AND correlation_id=? AND status='FAILED'
              AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED') ORDER BY id ASC`).bind(chId, dateFailed.correlation_id).all().catch(() => ({ results: [] }))).results || [];
          if (rejectedTasks.length > 0) {
            const st = JSON.parse(dateFailed.response_json || '{}');
            const restoredJobs = rejectedTasks.map((t) => {
              const cp = JSON.parse(t.checkpoint_json || '{}');
              return { ...cp, task_id: t.id };
            }).sort((a, b) => Number(a.ordinal || 0) - Number(b.ordinal || 0));
            const [firstJob, ...restJobs] = restoredJobs;
            const restoredState = {
              ...st,
              job: firstJob,
              pending: restJobs,
              history: (st.history || []).filter((h) => !['COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED', 'PUBLIC_COUNCIL_CAIRO_DAY_CHANGED'].includes(h?.worker_failure?.status)),
            };
            delete restoredState.worker_failure;
            const updWd = db.prepare(`UPDATE omega_idempotency_keys SET status='JOB_ASSIGNED', response_json=?, updated_at=?
              WHERE idempotency_key=? AND status='WORKER_FAILED' AND correlation_id=?`).bind(JSON.stringify(restoredState), now, claimKey, dateFailed.correlation_id);
            const updTasks = db.prepare(`UPDATE omega_tasks SET status='PENDING', error_msg='', updated_at=?
              WHERE channel_id=? AND correlation_id=? AND status='FAILED' AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED')`).bind(now, chId, dateFailed.correlation_id);
            const clearWorkerIdem = db.prepare(`DELETE FROM omega_idempotency_keys
              WHERE scope='live_workday_task' AND channel_id=? AND status='FAILED'
                AND json_extract(response_json,'$.status') IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED')`).bind(chId);
            await db.batch([updWd, updTasks, clearWorkerIdem]).catch(() => {});
          }
        }
      }
      // A replacement release can continue only an unstarted task. Fence the
      // old host atomically and retain the original Council and task IDs.
      const recovery=await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
        response_json=json_set(response_json,
          '$.origin_workday_id',coalesce(json_extract(response_json,'$.origin_workday_id'),json_extract(response_json,'$.workday_id')),
          '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?,
          '$.dispatch_recoveries',coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)+1),
        updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday'
        AND coalesce(datetime(json_extract(response_json,'$.resume_after')),datetime('now'))<=datetime('now')
        AND ((status IN ('JOB_ASSIGNED','QUEUED') AND json_extract(response_json,'$.commit_sha')<>?)
          OR (?=1 AND status='JOB_ASSIGNED' AND json_extract(response_json,'$.job.task_id') IS NOT NULL)
          OR (?=1 AND status IN ('JOB_ASSIGNED','QUEUED','WORKER_CLAIMED')
            AND datetime(updated_at)<=datetime('now','-25 minutes')
            AND json_extract(response_json,'$.job.task_id') IS NOT NULL))
        AND length(json_extract(response_json,'$.council.receipt.response_id'))>0
        AND (json_extract(response_json,'$.council.receipt.cost_usd')=0
          OR (json_extract(response_json,'$.council.receipt.provider')='sandbase_deepseek_paid_emergency'
              AND json_extract(response_json,'$.council.receipt.cost_usd')>=0
              AND json_extract(response_json,'$.council.receipt.cost_usd')<=0.05))
        AND EXISTS (SELECT 1 FROM omega_tasks t JOIN creator_channels c ON c.id=t.channel_id
          JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
          WHERE t.id=json_extract(w.response_json,'$.job.task_id') AND t.status='PENDING'
          AND t.correlation_id=w.correlation_id AND t.channel_id=w.channel_id AND c.auto_pilot_enabled=1
          AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id')
          AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
          AND a.auto_protection_active=0 AND ${grantSql})`)
        .bind(id,commitSha,now,claimKey,commitSha,Number(Boolean(gracefulContinue && unattended)),Number(unattended),commitSha,commitSha).run();
      const redelivered = unattended && !savedOnce(recovery) && await db.prepare(`UPDATE omega_idempotency_keys AS w
        SET response_json=json_set(json_remove(response_json,'$.resume_after','$.state','$.next_retry_at','$.retry_after_ms'),'$.workday_id',?,'$.commit_sha',?,
          '$.dispatch_recoveries',coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)+1),updated_at=?
        WHERE idempotency_key=? AND scope='founder_live_workday' AND status='QUEUED'
          AND coalesce(datetime(json_extract(response_json,'$.resume_after')),datetime(updated_at,'+25 minutes'))<=datetime('now')
          AND json_extract(response_json,'$.scheduledMeeting')=?
          AND (json_extract(response_json,'$.state')='WAITING_RETRY' OR coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)<5)
          AND json_extract(response_json,'$.job') IS NULL AND json_extract(response_json,'$.council') IS NULL
          AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE correlation_id=w.correlation_id)
          AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
            JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
            AND c.auto_pilot_enabled=1 AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id')
            AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
            AND a.auto_protection_active=0 AND ${grantSql})`)
        .bind(id,commitSha,now,claimKey,scheduledMeeting,commitSha,commitSha).run();
      if (!savedOnce(recovery) && !redelivered?.meta?.changes) {
        // Recover planning only: no plan reached the task table.
        // Under Standing Production Release Authorization, allow bounded recovery on the same OR new SHA
        // after transient provider unavailability, or on a new fixed release SHA after a rejected council format.
        const standingEnabled = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
        const shaGateSql = standingEnabled
          ? `(json_extract(response_json,'$.commit_sha')<>? OR (julianday('now') - julianday(w.updated_at)) * 1440 >= 10)`
          : `json_extract(response_json,'$.commit_sha')<>?`;
        let planning = await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
          response_json=json_set(response_json,
            '$.planning_resume_id',coalesce(json_extract(response_json,'$.planning_resume_id'),json_extract(response_json,'$.workday_id')),
            '$.planning_retry_count',coalesce(json_extract(response_json,'$.planning_retry_count'),0)+1,
            '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?),
          updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COUNCIL_UNVERIFIED'
          AND ${shaGateSql}
          AND json_extract(response_json,'$.scheduledMeeting')=?
          AND json_extract(response_json,'$.receipt') IS NULL
          AND coalesce(json_extract(response_json,'$.last_error.provider_code'),'') <> 'SANDBASE_HTTP_400'
          AND coalesce(json_extract(response_json,'$.planning_retry_count'),0) < ${standingEnabled ? 4 : 1}
          AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE channel_id=w.channel_id AND correlation_id=w.correlation_id)
          AND (
            (
              NOT EXISTS (SELECT 1 FROM omega_resource_reservations WHERE idempotency_key=
                'shared-sandbase:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id')))
              AND EXISTS (SELECT 1 FROM omega_idempotency_keys r JOIN omega_resource_reservations b ON b.idempotency_key=
                'public-gemini:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                WHERE r.idempotency_key='public-audience:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                  AND r.channel_id=w.channel_id AND r.scope='live_workday_council' AND r.status='FAILED'
                  AND json_extract(r.response_json,'$.status')='GEMINI_OUTCOME_UNCERTAIN'
                  AND b.channel_id=w.channel_id AND b.status='RECONCILED' AND b.units_actual=1 AND b.units_reserved=1
                  AND b.estimated_cost_usd=0 AND (b.call_category=? OR b.call_category LIKE 'operations:primary_llm:provider:studio-free:%'))
            )
            OR EXISTS (SELECT 1 FROM omega_idempotency_keys r
              WHERE r.idempotency_key='public-audience:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                AND r.channel_id=w.channel_id AND r.scope='live_workday_council' AND r.status='FAILED'
                AND coalesce(json_extract(r.response_json,'$.status'),'') <> ''
                AND json_extract(r.response_json,'$.status') NOT IN (${NON_RETRYABLE_WORKDAY_PLANNING_SQL_LIST})
                AND coalesce(json_extract(r.response_json,'$.error.http_status'),0) <> 400
                AND coalesce(json_extract(r.response_json,'$.error.classification'),'') NOT IN (${NON_RETRYABLE_WORKDAY_PLANNING_SQL_LIST}))
          )
          AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
            JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
            AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
            AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
            AND a.auto_protection_active=0 AND ${grantSql})`)
          .bind(id,commitSha,now,claimKey,commitSha,scheduledMeeting||`CMTG-PUB:${chId}:${date}`,
            'operations:primary_llm:provider:studio-free:'+env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL,commitSha,commitSha).run();
        if (!savedOnce(planning) && standingEnabled) {
          // On a new release SHA after a council format rejection or orphaned HTTP 524 COUNCIL_CLAIMED (0 tasks persisted),
          // allow a fresh bounded planning attempt without manual Founder intervention.
          planning = await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
            response_json=json_remove(json_set(response_json,
              '$.prior_rejected_receipt',CASE WHEN json_extract(response_json,'$.receipt') IS NOT NULL THEN json(json_extract(response_json,'$.receipt')) ELSE NULL END,
              '$.planning_retry_count',coalesce(json_extract(response_json,'$.planning_retry_count'),0)+1,
              '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?),
              '$.receipt','$.planning_resume_id'),
            updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday'
            AND (
              (status='COUNCIL_UNVERIFIED' AND json_extract(response_json,'$.commit_sha')<>? AND json_extract(response_json,'$.receipt') IS NOT NULL)
              OR (status='COUNCIL_CLAIMED' AND (json_extract(response_json,'$.commit_sha')<>? OR (julianday('now') - julianday(w.updated_at)) * 1440 >= 10))
            )
            AND json_extract(response_json,'$.scheduledMeeting')=?
            AND coalesce(json_extract(response_json,'$.planning_retry_count'),0) < 5
            AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE channel_id=w.channel_id AND correlation_id=w.correlation_id)
            AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
              JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
              AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
              AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
              AND a.auto_protection_active=0 AND ${grantSql})`)
            .bind(id,commitSha,now,claimKey,commitSha,commitSha,scheduledMeeting||`CMTG-PUB:${chId}:${date}`,commitSha,commitSha).run();
        }
        if (!savedOnce(planning)) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
      }
      resumed=true;
    }
    const response=await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{authorization:`Bearer ${token}`,
        'user-agent':'P2Media-Public-Workday','content-type':'application/json',accept:'application/vnd.github+json'},
      body:JSON.stringify({ref:'main',inputs:{channel_id:chId,public_workday_id:id,public_workday_sha:commitSha}})});
    if ([200,204].includes(response.status)) {
      return {ok:true,status:'WORKDAY_CLOUD_DISPATCH_ACCEPTED',workday_id:id,live_workday:live,resumed,workday_date:date};
    }
    const errText = (await response.text().catch(() => '')).replace(/(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]+/gi, '[REDACTED]').slice(0, 260);
    return {
      ok:false,
      status: response.status === 403 ? 'WORKDAY_CLOUD_DISPATCH_GITHUB_403' : 'WORKDAY_DISPATCH_OUTCOME_UNVERIFIED',
      workday_id:id,
      github_http_status:response.status,
      github_error:errText || null,
      x_oauth_scopes:response.headers.get('x-oauth-scopes'),
      x_accepted_permissions:response.headers.get('x-accepted-github-permissions'),
    };
  } catch { return fail('WORKDAY_DISPATCH_OUTCOME_UNVERIFIED'); }
}


export async function executePublicWorkdayCloudStage(env,{channelId='tamanina_space',workdayId,commitSha,stage}) {
  const db=env.DB,todayCairo=cairoNow().date,channel=String(channelId || 'tamanina_space').trim() || 'tamanina_space';
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const fail=status=>({ok:false,status,workday_id:workdayId});
  if (!/^WD-[a-f0-9]{8}-[0-9]{1,16}$/.test(workdayId || '') || !['council','worker'].includes(stage)
      || !/^[a-f0-9]{40}$/.test(commitSha || '') || commitSha!==env.CF_PAGES_COMMIT_SHA || env.P2MEDIA_RUNTIME_ENV!=='production') {
    return fail('WORKDAY_EXACT_STAGE_RELEASE_REQUIRED');
  }
  const from=stage==='council'?'QUEUED':'JOB_ASSIGNED', active=stage==='council'?'COUNCIL_CLAIMED':'WORKER_CLAIMED';
  try {
    const previous=await db.prepare(`SELECT idempotency_key,scope,response_json,correlation_id
      FROM omega_idempotency_keys WHERE idempotency_key IN (?,?,?,?,?,?,?) AND status=?
      AND json_extract(response_json,'$.workday_id')=?`)
      .bind(stageKey(todayCairo,true,channel),stageKey(todayCairo,false,channel),stageKey(todayCairo,true,channel)+':review',stageKey(todayCairo,true,channel)+':review:reconcile',stageKey(yesterdayCairo,true,channel),stageKey(yesterdayCairo,false,channel),stageKey(todayCairo,true,channel)+':followup',from,workdayId).first();
    const key=previous?.idempotency_key;
    const live=previous?.scope==='founder_live_workday';
    const record=JSON.parse(previous?.response_json || 'null');
    const date = (record?.date === yesterdayCairo && record?.origin_workday_id) ? yesterdayCairo : todayCairo;
    // Existing inline records are intentionally not adopted. Their worker can be ambiguous.
    if (!record || record.workday_id!==workdayId || record.date!==date || record.commit_sha!==commitSha
        || !Number.isSafeInteger(record.kill_epoch) || typeof record.youtube_channel_id!=='string') return fail('WORKDAY_STAGE_NOT_ELIGIBLE');
    const grantSql = liveGrantSql(env);
    const write=(prior,next,data,expected)=>db.prepare(`UPDATE omega_idempotency_keys
      SET status=?,response_json=?,updated_at=? WHERE idempotency_key=? AND status=? AND correlation_id=? AND response_json=?
        AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
          JOIN omega_activation_state a ON a.id='global' WHERE c.id=? AND c.youtube_channel_id=? AND c.auto_pilot_enabled=1
           AND o.kill_switch_active=0 AND a.auto_protection_active=0 AND o.kill_epoch=? AND (?=0 OR ${grantSql}))`).bind(next,data,new Date().toISOString(),
      key,prior,previous.correlation_id,expected,channel,record.youtube_channel_id,record.kill_epoch,Number(live),commitSha,commitSha);
    if (Date.parse(record.resume_after)>Date.now()) return deferred(workdayId);
    const acquired=await write(from,active,previous.response_json,previous.response_json).run();
    if (acquired?.success!==true || Number(acquired.meta?.changes)!==1) return fail('WORKDAY_STAGE_NOT_ACQUIRED');
    for(const field of ['resume_after','state','next_retry_at','retry_after_ms']) delete record[field];
    const stageArgs={workdayId,date,liveWorkday:live,busyRound:stage==='council'?record.plan_round:record.job?.busy_round};

    if (stage==='council') {
      if (live && record.origin_workday_id) {
        const ready=await write(active,'JOB_ASSIGNED',JSON.stringify(record),previous.response_json).run();
        if (!savedOnce(ready)) return fail('WORKDAY_RESUME_UNVERIFIED');
        return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,resumed:true,task_count:1+record.pending.length};
      }
      const source=await fetchPublicAudienceCountsDetailed(env,channel,record.youtube_channel_id);
      if (!source.counts || date!==cairoNow().date) return fail('WORKDAY_PUBLIC_SOURCE_UNVERIFIED');
      let agenda;
      if (live) {
        const meeting=await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
          .bind(record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date,channel,date).first();
        const decision=JSON.parse(meeting?.decision_json || '{}');
        if (decision.model_generated && decision.scope==='PUBLIC_YOUTUBE_AGGREGATES_ONLY' && decision.provenance?.response_id) {
          agenda=[decision.today_primary_slot,decision.today_secondary_slot].filter(Boolean).map(
            ({topic_ar,owner_role_id,next_action_ar})=>({topic_ar,owner_role_id,next_action_ar,...(record.founder_followup?{agenda_only:true}:{})}));
          record.verified_council_metrics = extractVerifiedCouncilMetrics(decision);
        }
        if (record.scheduledMeeting && !agenda?.length) return fail('SCHEDULED_AGENDA_UNVERIFIED');
      }
      if (live && record.reviewOf) {
        const original=await db.prepare(`SELECT response_json FROM omega_idempotency_keys
          WHERE idempotency_key=? AND status='COMPLETED' AND channel_id=?
            AND json_extract(response_json,'$.workday_id')=? AND json_extract(response_json,'$.kill_epoch')=?
            AND json_extract(response_json,'$.youtube_channel_id')=?`).bind(stageKey(date,true,channel)+(record.reconcile?':review':''),channel,record.reviewOf,record.kill_epoch,record.youtube_channel_id).first();
        const previousDay=JSON.parse(original?.response_json || '{}');
        if (!previousDay.council?.receipt || !previousDay.artifact?.receipt) return fail('REVIEW_SOURCE_UNVERIFIED');
        record.history=[...(previousDay.history || []),{job:previousDay.job,artifact:previousDay.artifact}];
        record.council=previousDay.council;
      }
      let councilRoleContext = null;
      if (live && !record.reviewOf) {
        const { buildRoleSpecificEmployeeContext } = await import('../../_omega-autonomous-institution.js');
        councilRoleContext = await buildRoleSpecificEmployeeContext(db, env, {
          channelId: channel,
          employeeId: 'AGT-01',
          sharedContext: record.shared_operational_brief || null,
        }).catch(() => null);
        if (councilRoleContext?._shared_raw) record.shared_operational_brief = councilRoleContext._shared_raw;
      }
      const result=record.reviewOf ? null : await executePublicWorkdayStage(db,env,{...stageArgs,stage,...source.counts,agenda,planningResumeId:record.planning_resume_id,roleContext:councilRoleContext,councilMetrics:record.verified_council_metrics||null});
      if(live && transient(result) && (stageArgs.busyRound||0)<5) {
        const payload={...record,plan_round:(record.plan_round||0)+1,...retryCheckpoint(record.plan_round||0,result),last_error:workdayError(result,stage)};
        const saved=await write(active,'QUEUED',JSON.stringify(payload),previous.response_json).run();
        return savedOnce(saved)?deferred(workdayId):fail('WORKDAY_DEFERRAL_UNVERIFIED');
      }
      if (!result?.workday_backup && result?.trace_id && councilRoleContext?.retrieved_knowledge_ids?.length) {
        await db.prepare('UPDATE omega_execution_traces SET retrieved_knowledge_ids_json=? WHERE execution_id=?')
          .bind(JSON.stringify(await verifiedRefs(db,channel,result.trace_id,councilRoleContext.retrieved_knowledge_ids)), result.trace_id).run().catch(() => {});
      }
      const receipt=proof(result,env);
      const assignment=extractJsonSafe(result?.text || '');
      const rawEntries=live && Array.isArray(assignment?.assignments) ? assignment.assignments : [assignment];
      const entries=live
        ? rawEntries.map((item) => {
            if (!item || typeof item !== 'object') return null;
            const norm = {
              owner_role_id: item.owner_role_id,
              task_ar: typeof item.task_ar === 'string' ? item.task_ar.trim() : item.task_ar,
              reason_ar: typeof item.reason_ar === 'string' ? item.reason_ar.trim() : item.reason_ar,
            };
            if (item.tool !== undefined && item.tool !== null && item.tool !== '') norm.tool = item.tool;
            if (item.depends_on !== undefined && item.depends_on !== null) norm.depends_on = item.depends_on;
            const normSlot = normalizeWorkdaySlotId(item.slot);
            return routeAssignment({...norm,deliverable:item.deliverable,slot:normSlot && normSlot !== 'global' ? normSlot : undefined});
          })
        : rawEntries;
      const valid=entries.length && entries.every((item,index)=>item && safeText(item.reason_ar,WORKDAY_TASK_CONTRACT.max_reason_chars) && (live
        ? validDependencies(item.depends_on,index+1)
          && validToolHint(item.tool)
          && typeof item.owner_role_id==='string' && Object.hasOwn(CANONICAL_AGENT_BY_ID,item.owner_role_id)
          && safeText(item.task_ar,WORKDAY_TASK_CONTRACT.max_task_chars)
        : Object.keys(item).sort().join(',')==='job,reason_ar' && ['DRAFT_HOOK','DRAFT_OUTLINE'].includes(item.job)))
        && new Set(entries.map(item=>item.task_ar?.normalize('NFKC').trim().replace(/\s+/g,' '))).size===entries.length;
      if (!record.reviewOf && (!receipt || !valid)) {
        await write(active,'COUNCIL_UNVERIFIED',JSON.stringify({...record,receipt,last_error:workdayError(result,stage)}),previous.response_json).run();
        return fail(result?.ok ? 'WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED' : result?.status || 'WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED');
      }
      const jobs=record.reviewOf ? [] : live ? entries.map((item,index)=>({...item,ordinal:index+1,task_id:`OMG-TSK-${workdayId}-${item.owner_role_id}-${index+1}`}))
        : [{kind:assignment.job,owner_role_id:'AGT-04',reason_ar:assignment.reason_ar}];
      if (live && (record.reviewOf || record.scheduledMeeting)) {
        const ordinal=jobs.length+1;
        jobs.push({owner_role_id:'AGT-01',ordinal,review:true,task_id:`OMG-TSK-${workdayId}-AGT-01-${ordinal}`,
          task_ar:record.founder_followup
            ? 'الوردية السابقة متوقفة. قرر مستقلاً لكل فكرة جديدة في slot_decisions.primary وsecondary قبول الانتقال لإنتاج مشروط بمراجعة هاجر وليلى أو الرفض. لا تفترض استلام ملفات قبل الإنتاج، ولا تدّع نشرًا.'
            :record.reconcile
            ? 'قارن قرار المراجعة السابق بمخرجات التصحيح المستلمة. كلف فقط بما بقي دون تنفيذ من قرارك. لا تكرر أي عمل مكتمل. إن لم يتبق عمل فاشرح ذلك.'
            :'راجع نتائج الفريق واعتراضاته واحسم التعارضات وقرر ما يستدعي إعادة التكليف.',
          reason_ar:'مسؤولية رئيس المجلس عن مراجعة القرار قبل التنفيذ.'});
      }
      const [job,...pending]=jobs;
      const plan=JSON.stringify({...record,public_source:source.counts,agenda,council:record.council || {employee_id:'AGT-01',receipt},job,pending});
      const commitPlan=write(active,'JOB_ASSIGNED',plan,previous.response_json);
      if (live) {
        const now=new Date().toISOString();
        const tasks=jobs.map(item=>db.prepare(`INSERT INTO omega_tasks
          (id,channel_id,task_type,status,depth,retry_count,max_retries,correlation_id,checkpoint_json,error_msg,created_at,updated_at)
          SELECT ?,?,'COUNCIL_ASSIGNMENT','PENDING',0,0,?,?,?,'',?,? FROM omega_idempotency_keys
          WHERE idempotency_key=? AND status='JOB_ASSIGNED' AND response_json=? AND changes()=1`)
          .bind(item.task_id,channel,OMEGA_CONTRACT_POLICY.max_task_retries,previous.correlation_id,JSON.stringify(item),now,now,key,plan));
        if (!(await db.batch([commitPlan,...tasks])).every(savedOnce)) return fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
      } else if (!savedOnce(await commitPlan.run())) return fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
      return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,...(live?{job,task_count:jobs.length}: {})};
    }
    if (!record.council?.receipt || !record.public_source || (live
      ? record.job?.task_id!==`OMG-TSK-${record.origin_workday_id || workdayId}-${record.job?.owner_role_id}${record.job?.ordinal ? '-'+record.job.ordinal : ''}`
      : !['DRAFT_HOOK','DRAFT_OUTLINE'].includes(record.job?.kind))) return fail('WORKDAY_JOB_EVIDENCE_UNVERIFIED');
    // Validate & hydrate upstream dependency artifacts (existence + SHA-256 checksum) BEFORE claiming the task.
    const handoff=live && routeStudio(record.job);
    const depCheck = live && !handoff
      ? await validateWorkdayDependencyArtifacts(db, record.history || [], record.job, {
          correlationId: previous.correlation_id,
          channelId: channel,
        })
      : { ok: true, hydratedHistory: record.history || [], missingMandatoryDeps: [], checksumFailures: [] };
    if (live && !depCheck.ok && !record.job.review) {
      let [nextJob, ...pending] = record.pending || [];
      const blockedFailure = {
        ...workdayError(null,'dependencies','BLOCKED_ON_UPSTREAM_DEPENDENCY'),
        missing_dependencies: depCheck.missingMandatoryDeps,
        checksum_failures: depCheck.checksumFailures,
        outcome_unverified: false,
        receipt_verified: false,
      };
      const nextState = nextJob ? 'JOB_ASSIGNED' : 'PARTIAL';
      const blockedPayload = JSON.stringify(
        nextJob
          ? { ...record, job: nextJob, pending, history: [...(record.history || []), { job: record.job, worker_failure: blockedFailure }] }
          : { ...record, worker_failure: blockedFailure }
      );
      const settleBlocked = write(active, nextState, blockedPayload, previous.response_json);
      const blockTask = db.prepare(
        `UPDATE omega_tasks SET status='FAILED', error_msg=?, checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)), updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='PENDING' AND changes()=1`
      ).bind(`BLOCKED_ON_UPSTREAM_DEPENDENCY:${depCheck.missingMandatoryDeps.map((d) => d.task).join(',')}`, JSON.stringify(workdayError(null,'dependencies',blockedFailure.status)), new Date().toISOString(), record.job.task_id, channel, previous.correlation_id);
      if (!(await db.batch([settleBlocked, blockTask])).every(savedOnce)) return fail('WORKDAY_DEPENDENCY_BLOCK_UNVERIFIED');
      return {
        ok: true,
        status: nextState,
        workday_id: workdayId,
        blocked_task: record.job.task_id,
        missing_dependencies: depCheck.missingMandatoryDeps,
      };
    }
    const leaseId = createCorrelationId('OMG-LEASE');
    const leaseEpoch = Number(record.lease_epoch || 0) + 1;
    const claim = live ? await db.prepare(`UPDATE omega_tasks SET status='RUNNING',lease_id=?,updated_at=?
      WHERE id=? AND channel_id=? AND correlation_id=? AND status='PENDING'`)
      .bind(leaseId, new Date().toISOString(),record.job.task_id,channel,previous.correlation_id).run() : null;
    if (live && !savedOnce(claim)) return fail('WORKDAY_TASK_NOT_ACQUIRED');
    const leasedRecord = { ...record, active_lease_id: leaseId, lease_epoch: leaseEpoch };
    const leasedJson = JSON.stringify(leasedRecord);
    const leaseStamp = await write(active, active, leasedJson, previous.response_json).run();
    if (!savedOnce(leaseStamp)) return fail('WORKDAY_LEASE_FENCE_LOST');
    const expectedActiveJson = leasedJson;
    let [nextJob,...pending]=record.pending || [];
    const history=record.history || [];
    const advance=entry=>({...record,job:nextJob,pending,history:[...history,{job:record.job,...entry}]});
    let review,actions,artifact=null,studioState=null;
    if(handoff) {
      const decisions=planVerdicts({},history);
      studioState=Object.values(decisions).includes('HOLD_DAY') || decisions[handoff.slot]==='HARD_HOLD'
        ? 'HELD_BY_EXECUTIVE' : 'WAITING_FOR_STUDIO';
      record.job=handoff;
    } else {
    const readEvidence=tool=>readWorkdayPublicEvidence(db,env,{tool,channel,youtubeChannelId:record.youtube_channel_id});
    const observation=live && !record.job.read_checkpoint && Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,record.job.tool) ? await readEvidence(record.job.tool) : null;
    const peers=live ? workdayPeerContext(depCheck.hydratedHistory || record.history || [],record.job) : [];
    const peerReadback=peers.map(({task,role,status})=>({task,role,status}));
    const workerRoleContext = live && !record.job.text_continuation ? await import('../../_omega-autonomous-institution.js')
      .then((m) => m.buildRoleSpecificEmployeeContext(db, env, {
        channelId: channel,
        employeeId: record.job.owner_role_id,
        sharedContext: record.shared_operational_brief || null,
      }))
      .catch(() => null) : null;
    if (workerRoleContext?._shared_raw && !record.shared_operational_brief) {
      record.shared_operational_brief = workerRoleContext._shared_raw;
    }
    const writing = live && record.job.owner_role_id==='AGT-04' && !record.job.review;
    const drafting = writing && /سيناريو|سكري?بت|نص الحلقة|مسودة|صياغة|تعديل|مراجعة|تنقيح|إعادة كتابة|draft|script|revis/i.test(record.job.task_ar);
    const lessonIds=[];
    let writerBrief = '', writerWindow, allowedRefs=[];
    if (writing) {
      const {loadRecent14DayTopicsAndVerses} = await import('../../_infrastructure/d1/repetition-repository.js');
      writerWindow = await loadRecent14DayTopicsAndVerses(db,channel,date,{excludeMeetingId:record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date});
      if (drafting) {
        const council=await db.prepare('SELECT decision_json FROM creator_meetings WHERE channel_id=? AND id=?').bind(channel,record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date).first();
        const plan=JSON.parse(council?.decision_json||'{}');
        allowedRefs=['primary','secondary'].filter(slot=>!record.job.slot||record.job.slot===slot)
          .map(slot=>plan['today_'+slot+'_slot']).filter(item=>item?.verse_mode!=='REFLECTION_ONLY').map(item=>item?.surah_ayah_ref).filter(Boolean);
      }
      const reviews = literalReviews((depCheck.hydratedHistory || record.history || [])
        .filter(e=>e.artifact?.receipt?.response_id && isApprovedProductionReceiptCost(e.artifact.receipt))
        .map(e=>({...e.job,artifact:e.artifact})));
      writerBrief = await writerContext(db,channel,date,writerWindow,reviews,Number(record.job.retry || 0),lessonIds);
      if (record.job.retry) writerBrief += '\nأصلح المرجع والصيغة واتبع بنية المخرج المطلوبة بدقة.';
      // Already included literally in the writer brief. Avoid duplicating review text.
      for (const peer of peers) {
        if (peer.role==='AGT-07' && reviews.includes(peer.output)) peer.output='AGT-07: النص الكامل مرفق أعلاه';
      }
      if (drafting && writerWindow.verse_policy==='OPTIONAL') writerBrief+='\nCouncil lock: REFLECTION_ONLY or authorized reference for the assigned slot only: '+JSON.stringify(allowedRefs);
      if (drafting) writerBrief += '\nReturn exactly one JSON object, no markdown. text_ar must be a non-empty string containing the complete Arabic draft. '
        +(allowedRefs.length?'Choose verse_mode independently. For AYAH_ANCHORED include the authorized surah_ayah_ref.':
          'No reference was authorized by the council. Use verse_mode REFLECTION_ONLY, without quotation, recitation or reference.');
    }
    if (live && !record.verified_council_metrics) {
      const mRow = await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
        .bind(record.scheduledMeeting || `CMTG-PUB:${channel}:${date}`, channel, date).first().catch(() => null);
      if (mRow?.decision_json) {
        record.verified_council_metrics = extractVerifiedCouncilMetrics(extractJsonSafe(mRow.decision_json) || {});
      }
    }
    const workerArgs={writerBrief,
      ...stageArgs,peers,agenda:record.agenda,observation,...record.public_source,workdayId:record.origin_workday_id || workdayId,stage,workKind:record.job.kind,assignment:live?{...record.job,agenda_only:record.founder_followup===true,draft_json:drafting}:null,roleContext:workerRoleContext,councilMetrics:record.verified_council_metrics||null,
    };
    const checkpoint=record.job.read_checkpoint;
    let result=checkpoint ? null : await executePublicWorkdayStage(db,env,workerArgs);
    if (writing && result?.ok) await countLessons(db,channel,lessonIds,result.trace_id);
    if (!result?.workday_backup && result?.trace_id && workerRoleContext?.retrieved_knowledge_ids?.length) {
      await db.prepare('UPDATE omega_execution_traces SET retrieved_knowledge_ids_json=? WHERE execution_id=?')
        .bind(JSON.stringify(await verifiedRefs(db,channel,result.trace_id,workerRoleContext.retrieved_knowledge_ids)), result.trace_id).run().catch(() => {});
    }
    let receipt=checkpoint?.receipt || proof(result,env);
    let readRequest;
    const freshReceipt=receipt && receipt.response_id!==record.council.receipt.response_id
      && !history.some(entry=>entry.artifact?.receipt.response_id===receipt.response_id);
    if (live && !record.job.review && freshReceipt && result?.text?.trim().startsWith('{')) {
      try {
        const response=JSON.parse(result.text);
        if (response && Object.hasOwn(response,'tool_request')) readRequest=response;
      } catch { /* Normal work products may contain raw text. */ }
    }
    const selectedTool=!record.job.text_continuation && typeof readRequest?.tool_request==='string'
      && Object.keys(readRequest).every(key=>key==='tool_request' || key==='continue')
      && (readRequest.continue===undefined || readRequest.continue===true)
      && Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,readRequest.tool_request) ? readRequest.tool_request : null;
    const selectedEvidence=checkpoint?.evidence || (selectedTool
      ? (selectedTool===observation?.tool ? observation : await readEvidence(selectedTool)) : null);
    const toolSelectionReceipt=selectedEvidence ? receipt : null;
    const analyzeRead=Boolean(checkpoint || (selectedEvidence && readRequest.continue));
    if (analyzeRead) {
      result=await executePublicWorkdayStage(db,env,{...workerArgs,observation:selectedEvidence,afterPublicRead:true});
      receipt=proof(result,env);
    }
    if(live && transient(result) && (stageArgs.busyRound||0)<5) {
      const error=workdayError(result,analyzeRead?'after_public_read':stage);
      const job={...record.job,busy_round:(record.job.busy_round||0)+1,
        ...(analyzeRead?{read_checkpoint:{receipt:toolSelectionReceipt,evidence:selectedEvidence}}:{})};
      const wait=retryCheckpoint(record.job.busy_round||0,result);
      const payload=JSON.stringify({...leasedRecord,job,...wait,last_error:error});
      const task=db.prepare(`UPDATE omega_tasks SET status='PENDING',lease_id=NULL,error_msg=?,
        checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.deferred',json(?)),updated_at=?
        WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1`)
        .bind(error.provider_code||error.status,JSON.stringify({...error,...wait}),new Date().toISOString(),job.task_id,channel,previous.correlation_id,leaseId);
      const saved=await db.batch([write(active,'JOB_ASSIGNED',payload,expectedActiveJson),task]);
      return saved.every(savedOnce)?deferred(workdayId):fail('WORKDAY_DEFERRAL_UNVERIFIED');
    }
    if (live && record.job.review) {
      review = extractJsonSafe(result?.text || '');
    }
    const hasFollowUpsArr = Array.isArray(review?.follow_ups);
    const hasSingleFollowUp = Boolean(review?.follow_up && typeof review.follow_up === 'object');
    const conflictingFollowUpFields = hasFollowUpsArr && review.follow_ups.length > 0 && hasSingleFollowUp;
    const invalidFollowUpsType = Boolean(review && Object.hasOwn(review, 'follow_ups') && review.follow_ups !== null && review.follow_ups !== undefined && !hasFollowUpsArr);
    const invalidFollowUpType = Boolean(review && Object.hasOwn(review, 'follow_up') && review.follow_up !== null && review.follow_up !== undefined && typeof review.follow_up !== 'object');
    const rawActions = hasFollowUpsArr ? review.follow_ups : (hasSingleFollowUp ? [review.follow_up] : []);
    actions = (live && record.job.review && Array.isArray(rawActions) && rawActions.length > 0)
      ? sanitizeWorkdayFollowUpDependencies(rawActions, Number(record.job.ordinal || 0), depCheck.hydratedHistory || history)
      : rawActions;
    const normalize=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ');
    const seen=new Set(history.map(e=>normalize(e.job.task_ar)));
    const followupSlotDecisionsValid = !record.founder_followup || (
      ['primary','secondary'].every(k => ['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(review?.slot_decisions?.[k]))
    );
    const validReview=!record.job.review || (safeText(review?.decision_ar,2400) && !nextJob
      && !conflictingFollowUpFields && !invalidFollowUpsType && !invalidFollowUpType
      && followupSlotDecisionsValid
      && actions.every((action,index)=>{
        if (typeof action?.owner_role_id!=='string' || !Object.hasOwn(CANONICAL_AGENT_BY_ID,action.owner_role_id)
          || !safeText(action.task_ar,320) || !safeText(action.reason_ar,260)
          || !validToolHint(action.tool) || !validDependencies(action.depends_on,record.job.ordinal+index+1)) return false;
        const key=normalize(action.task_ar);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
    const nestedRead=analyzeRead && (receipt?.response_id===toolSelectionReceipt.response_id
      || /\{\s*["']tool_request["']\s*:/.test(result?.text || ''));
    const sanitizedText = sanitizeWorkdayArtifactText(result?.text, { maxChars: live ? 16384 : 900 });
    if (drafting && sanitizedText.safe && (!selectedEvidence || analyzeRead)) {
      const {parseValidSurahAyahRef} = await import('../../_domain/media/repetition-and-scripture-policy.js');
      let draft;
      try {
        const block=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(sanitizedText.text.trim());
        draft=JSON.parse(block?block[1]:sanitizedText.text);
        if(block) sanitizedText.text=JSON.stringify(draft);
      } catch { /* reject malformed draft */ }
      const choice = verseChoice(channel,draft,parseValidSurahAyahRef);
      if (choice.ref&&!allowedRefs.includes(choice.ref)) choice.error='COUNCIL_AYAH_LOCK';
      const repeated = choice.ref && writerWindow.verses_30d.includes(choice.ref);
      if (choice.error || repeated || !draft
          || typeof draft.text_ar!=='string' || !draft.text_ar.trim() || containsCredentialPattern(draft.text_ar)) {
        sanitizedText.safe=false;
        sanitizedText.reason=choice.error || (repeated ? 'ANTI_REPETITION_BLOCKED' : 'INVALID_DRAFT');
        if (freshReceipt && !containsCredentialPattern(String(draft?.text_ar || ''))) {
          const field=!draft?'json':(choice.error || repeated)?'verse_mode':'text_ar';
          await db.prepare(`INSERT OR IGNORE INTO studio_rejected_drafts
            (id,channel_id,slot_key,attempt,payload,failing_field,reason,notes_json)
            SELECT ?,?,?,?,?,?,?,? FROM omega_tasks WHERE id=? AND status='RUNNING' AND lease_id=?`)
            .bind('worker:'+receipt.trace_id,channel,record.job.task_id,1+Number(record.job.retry||0),
              JSON.stringify({draft:sanitizedText.text}),field,sanitizedText.reason,JSON.stringify({trace_id:receipt.trace_id}),
              record.job.task_id,leaseId).run().catch(()=>null);
        }
      }
    }
    const dupHistoryReceipt = Boolean(receipt?.response_id && history.some(item=>item.artifact?.receipt.response_id===receipt.response_id));
    const dupCouncilReceipt = Boolean(receipt?.response_id && receipt.response_id===record.council.receipt.response_id);
    if ((readRequest && !selectedEvidence) || nestedRead || !validReview || dupHistoryReceipt || !receipt || !sanitizedText.safe || dupCouncilReceipt) {
      const status=readRequest && !selectedEvidence ? 'WORKDAY_PUBLIC_READ_UNVERIFIED' : result?.ok?'WORKDAY_ARTIFACT_UNVERIFIED':result?.status || 'WORKDAY_ARTIFACT_UNVERIFIED';
      const failureSubreason = classifyWorkdayArtifactFailure({
        readRequest,
        selectedEvidence,
        nestedRead,
        validReview,
        receipt,
        councilResponseId: record.council.receipt.response_id,
        duplicateHistoryReceipt: dupHistoryReceipt,
        sanitized: sanitizedText,
      });
      const attempted = result?.llm_calls;
      const deepseekCode = result?.deepseek_failure?.error_code || null;
      const knownZero = attempted === 0;
      const knownReject = /^SANDBASE_HTTP_(?:400|401|402|403|404|422|429)$/.test(deepseekCode || '');
      const knownResponse = Boolean(result?.ok || result?.deepseek_failure?.rejected_provider_receipt?.response_id);
      const state = knownZero || knownReject || knownResponse ? 'WORKER_FAILED' : 'WORKER_OUTCOME_UNVERIFIED';
      const allPlannedJobs = [
        ...(history || []).map((h) => h.job).filter(Boolean),
        record.job,
        ...(record.pending || []),
      ];
      const optionalTask = isOptionalWorkdayTask(record.job, allPlannedJobs);
      const worker_failure = {
        ...(toolSelectionReceipt ? {tool_selection_receipt:toolSelectionReceipt,selected_read:selectedEvidence} : {}),
        status,
        failure_subreason: failureSubreason,
        optional_task: optionalTask,
        ...workdayError({...result,status},analyzeRead?'after_public_read':stage),
        receipt_verified:Boolean(receipt),text_length:typeof result?.text==='string'?result.text.length:null,
        provider_code: /^[A-Z0-9_]{1,100}$/.test(deepseekCode || '') ? deepseekCode : null,
        outcome_unverified: state === 'WORKER_OUTCOME_UNVERIFIED',
      };
      // Bounded in-workday recovery (max 1 deterministic retry for multi-task workday items,
      // including the final task when prior tasks already completed): recovers verified non-ambiguous
      // artifact validation failures (like AGT-05 #17) in-place without abandoning the task or blindly
      // replaying uncertain/timeout provider calls, while preserving terminal single-task WORKER_FAILED
      // settlement (history.length === 0 && !nextJob) for restoreRejectedDeliverables on corrected releases.
      const priorRetries = Number(record.job.retry || 0);
      const continuation=live && !analyzeRead && !record.artifact
        ? await workdayTextContinuation(db,env,record,worker_failure) : null;
      const canBoundedRetry = continuation || (
        live
        && Boolean(nextJob || (Array.isArray(history) && history.length > 0))
        && state === 'WORKER_FAILED'
        && status === 'WORKDAY_ARTIFACT_UNVERIFIED'
        && failureSubreason !== 'CREDENTIAL_PATTERN_DETECTED'
        && priorRetries < OMEGA_CONTRACT_POLICY.max_task_retries
      );
      if (canBoundedRetry && await db.prepare(`SELECT 1 FROM omega_tasks WHERE id=? AND status='RUNNING'
          AND lease_id=? AND retry_count=? AND (?=1 OR retry_count<max_retries) AND retry_count<8`).bind(record.job.task_id,leaseId,priorRetries,Number(Boolean(continuation))).first()) {
        const nextRetry = priorRetries + 1;
        const reviewHint = failureSubreason === 'INVALID_REVIEW_JSON'
          ? ' أرجع كائن JSON خام فقط بدون أي نص خارجه أو علامات markdown: {"decision_ar":"...","follow_ups":[],"slot_decisions":{"primary":"APPROVE_SLOT","secondary":"APPROVE_SLOT"}}'
          : '';
        const retriedJob = {
          ...record.job,
          retry: nextRetry,
          ...(continuation?{text_continuation:continuation}:{retry_guidance_ar: `إعادة محاولة تصحيحية (${nextRetry}/${OMEGA_CONTRACT_POLICY.max_task_retries}) بعد رفض المخرج السابق (${failureSubreason}): التزم بالمطلوب بدقة، بدون روابط أو صيغ غير صالحة.${reviewHint}`}),
        };
        const retryState = JSON.stringify({
          ...leasedRecord,
          job: retriedJob,
          prior_failures: [...(record.prior_failures || []), { job: record.job, worker_failure }],
        });
        const retryWrite = write(active, 'JOB_ASSIGNED', retryState, expectedActiveJson);
        const retryTask = db.prepare(`UPDATE omega_tasks SET status='PENDING',lease_id=NULL,retry_count=retry_count+1,max_retries=MAX(max_retries,retry_count+1),error_msg=?,updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND retry_count<8 AND changes()=1
          AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status='JOB_ASSIGNED' AND response_json=?)`)
          .bind(`${status}:${failureSubreason}`, new Date().toISOString(), record.job.task_id, channel, previous.correlation_id, leaseId, key, retryState);
        if ((await db.batch([retryWrite, retryTask])).every(savedOnce)) {
          return {
            ok: true,
            status: 'JOB_ASSIGNED',
            workday_id: workdayId,
            retried_task: record.job.task_id,
            retry_attempt: nextRetry,
            failure_subreason: continuation?'INDEPENDENT_TEXT_HANDOFF':failureSubreason,
          };
        }
        return fail('WORKDAY_RETRY_SETTLEMENT_UNVERIFIED');
      }
      const outcome=JSON.stringify(nextJob ? { ...advance({worker_failure}), active_lease_id: leaseId, lease_epoch: leaseEpoch } : { ...leasedRecord, worker_failure });
      const nextState=nextJob ? 'JOB_ASSIGNED' : (optionalTask ? 'PARTIAL' : state);
      const terminal = write(active,nextState,outcome,expectedActiveJson);
      if (live) {
        const taskErrMsg = status === 'WORKDAY_ARTIFACT_UNVERIFIED' ? `${status}:${failureSubreason}` : worker_failure.status;
        const task = db.prepare(`UPDATE omega_tasks SET status=?,lease_id=NULL,error_msg=?,checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)),updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1
          AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status=? AND response_json=?)`)
          .bind(state === 'WORKER_FAILED' ? 'FAILED' : 'OUTCOME_UNVERIFIED',taskErrMsg||worker_failure.status,JSON.stringify(worker_failure),new Date().toISOString(),
            record.job.task_id,channel,previous.correlation_id,leaseId,key,nextState,outcome);
        if (!(await db.batch([terminal,task])).every(savedOnce)) return fail('WORKDAY_FAILURE_SETTLEMENT_UNVERIFIED');
      } else if (!savedOnce(await terminal.run())) return fail('WORKDAY_FAILURE_SETTLEMENT_UNVERIFIED');
      if (nextJob) return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,failed_task:record.job.task_id,optional_task:optionalTask,failure_subreason:worker_failure.provider_code||failureSubreason};
      if (optionalTask) return {ok:true,status:'PARTIAL',workday_id:workdayId,failed_optional_task:record.job.task_id,failure_subreason:failureSubreason};
      return fail(state === 'WORKER_OUTCOME_UNVERIFIED' ? state : status);
    }
    const rawArtifactTextAr = selectedEvidence && !analyzeRead
      ? 'قراءات مشاهدة عامة تراكمية: '+selectedEvidence.views.join('، ')+' · وقت القياس '+selectedEvidence.observed_at
      : sanitizedText.text;
    const typedEnvelope = (!selectedEvidence || analyzeRead)
      ? parseTypedWorkdayEnvelope(rawArtifactTextAr, { role: record.job.owner_role_id, fallbackSlot: record.job.slot })
      : null;
    const artifactTextAr = typedEnvelope ? typedEnvelope.summary_ar : rawArtifactTextAr;
    const artifactSha256 = await computeArtifactSha256Hex(artifactTextAr);
    artifact={
      ...(peerReadback.length ? {peer_readback:peerReadback} : {}),
      ...(observation ? {observation} : {}),
      ...(Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,record.job.tool) && !observation ? {requested_read_status:'UNAVAILABLE'} : {}),
      ...(selectedEvidence ? {selected_read:selectedEvidence,tool_selection_receipt:toolSelectionReceipt} : {}),
      ...(sanitizedText.urls_redacted > 0 ? { urls_redacted: sanitizedText.urls_redacted } : {}),
      ...(typedEnvelope ? { structured: typedEnvelope.structured, slot_id: typedEnvelope.slot_id } : {}),
      type:selectedEvidence && !analyzeRead?'PUBLIC_SOURCE_READ':live?'SPECIALIST_WORK_PRODUCT':'EDITORIAL_DRAFT',
      employee_id:record.job.owner_role_id,
      ...(!result?.workday_backup && workerRoleContext?.retrieved_knowledge_ids?.length ? { retrieved_knowledge_ids: workerRoleContext.retrieved_knowledge_ids } : {}),
      external_mutation_executed:false,
      sha256: artifactSha256,
      text_ar: artifactTextAr,
      receipt,
    };
    }
    const corrections=[];
    const currentReviewRound = Number(record.review_round || 0);
    if (live && record.job.review && actions.length && currentReviewRound < 2) {
      const now=new Date().toISOString();
      const jobs=actions.map((proposal,index)=>{
        const action=routeAssignment(proposal);
        const ordinal=record.job.ordinal+index+1;
        const job={ordinal,deliverable:action.deliverable,slot:action.slot,requested_owner_role_id:action.requested_owner_role_id,owner_role_id:action.owner_role_id,task_ar:action.task_ar,reason_ar:action.reason_ar,tool:action.tool || 'none',depends_on:action.depends_on,
          task_id:`OMG-TSK-${record.origin_workday_id || workdayId}-${action.owner_role_id}-${ordinal}`};
        corrections.push(db.prepare(`INSERT INTO omega_tasks
          (id,channel_id,task_type,status,depth,retry_count,max_retries,correlation_id,checkpoint_json,error_msg,created_at,updated_at)
          SELECT ?,?,'COUNCIL_ASSIGNMENT','PENDING',1,0,?,?,?,'',?,? WHERE changes()=1`)
          .bind(job.task_id,channel,OMEGA_CONTRACT_POLICY.max_task_retries,previous.correlation_id,JSON.stringify(job),now,now));
        return job;
      });
      [nextJob,...pending]=jobs;
    }
    const nextReviewRound = (live && record.job.review && actions.length) ? currentReviewRound + 1 : currentReviewRound;
    const output=handoff?{studio_pending:studioState}:{artifact};
    const completionObj = nextJob
      ? { ...advance(output), active_lease_id: leaseId, lease_epoch: leaseEpoch, review_round: nextReviewRound }
      : { ...leasedRecord, job:record.job, ...output, approved_for_release: false, review_round: nextReviewRound };
    const completion=JSON.stringify(completionObj);
    const hasMandatoryFailure = handoff || history.some(item => item.studio_pending || (item.worker_failure && item.worker_failure.optional_task !== true));
    const finalState=nextJob?'JOB_ASSIGNED':hasMandatoryFailure?'PARTIAL':'COMPLETED';
    const settle=write(active,finalState,completion,expectedActiveJson);
    if (live) {
      const task=db.prepare(`UPDATE omega_tasks SET status=?,lease_id=NULL,error_msg=?,checkpoint_json=?,updated_at=?
        WHERE id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1 AND EXISTS
          (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status=? AND response_json=?)`)
        .bind(studioState||'COMPLETED',studioState||'',JSON.stringify({...record.job,...output}),new Date().toISOString(),record.job.task_id,previous.correlation_id,leaseId,key,finalState,completion);
      if (!(await db.batch([settle,task,...corrections])).every(savedOnce)) return fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
      let sovereignDecisionRes = null;
      let transparencyReportAr = null;
      // Section 04 — Record real natural workday publishing decision & convert eligible decisions into executable production tasks
      if (!nextJob && (finalState === 'COMPLETED' || finalState === 'PARTIAL')) {
        const agendaList = Array.isArray(record.agenda) ? record.agenda : [];
        const declaredCount = Number.isInteger(Number(record?.sovereign_episode_count))
          ? Math.max(0, Number(record.sovereign_episode_count))
          : Math.min(2, agendaList.length || 1);
        const plan=await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=?')
          .bind(record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date,channel).first();
        sovereignDecisionRes = await recordNaturalWorkdayPublishingDecision(db, env, {
          channelId: channel,
          workdayId,
          workdayDate: date,
          meetingId: record.scheduledMeeting || `CMTG-PUB:${channel}:${date}`,
          episodeCount: declaredCount,
          slotDecisions:(record.founder_followup?followupVerdicts:planVerdicts)(extractJsonSafe(plan?.decision_json)||record.council||{},[...history,{job:record.job,artifact}]),
          topics: agendaList.map((a) => String(a?.topic_ar || a?.title_ar || a || '').trim()).filter(Boolean),
          creativeDirectionAr: String(artifact?.text_ar || record.council?.summary_ar || 'توجيه إبداعي مستقل مبني على مخرجات الوردية').slice(0, 280),
          targetDurationSec: Number.isFinite(Number(record?.target_duration_sec)) ? Number(record.target_duration_sec) : null,
          publishWindowsCairo: Array.isArray(record?.publish_windows_cairo) ? record.publish_windows_cairo : [],
          initiatedByAgentId: 'AGT-01',
          participatingAgents: [...new Set(['AGT-01', ...(history || []).map((h) => h?.job?.owner_role_id).filter(Boolean)])],
          rationaleAr: `قرار المجلس بعد معالجة تكليفات الوردية (${workdayId}) بحالة ${finalState} دون حصص جامدة.`,
          triggerEvidenceIds: [workdayId, record.council?.receipt?.response_id, artifact?.receipt?.response_id].filter(Boolean),
          executionTraceId: artifact?.receipt?.trace_id || record.council?.receipt?.trace_id || null,
          correlationId: previous.correlation_id,
          createProductionTasks: true,
        }).catch(() => null);
        if(sovereignDecisionRes?.publish_action==='HELD_BY_EXECUTIVE') {
          await db.prepare(`UPDATE omega_tasks SET status='HELD_BY_EXECUTIVE',error_msg='HELD_BY_EXECUTIVE',
              checkpoint_json=json_set(checkpoint_json,'$.studio_pending','HELD_BY_EXECUTIVE'),updated_at=?
            WHERE channel_id=? AND correlation_id=? AND task_type='COUNCIL_ASSIGNMENT' AND status='WAITING_FOR_STUDIO'`)
            .bind(new Date().toISOString(),channel,previous.correlation_id).run();
        }
        await extractStructuredWorkdayLessons(db, {
          channelId: channel,
          workdayDate: date,
          workdayId: record.origin_workday_id || workdayId,
          history: [...history, { job: record.job, artifact }],
        }).catch(() => null);
        transparencyReportAr = await buildStructuredCouncilTransparencyReportAr(db, env, {
          channelId: channel,
          workdayId,
          workdayDate: date,
          commitSha,
          record:completionObj,
          finalArtifact: artifact,
          sovereignDecision: sovereignDecisionRes,
        }).catch(() => null);
      }
      let reportDelivery = null;
      if (!nextJob && (finalState === 'COMPLETED' || finalState === 'PARTIAL') && transparencyReportAr) {
        const originWid = record.origin_workday_id || workdayId;
        reportDelivery = await deliverInstitutionalTelegramReport(db, env, {
          channelId: channel,
          category: 'workday_report',
          reportKey: `workday_report:${channel}:${date}:${originWid}`,
          titleAr: `تقرير شفافية المجلس والوردية — ${channel === 'tamanina_space' ? 'قناة طمأنينة' : channel} (${date})`,
          bodyAr: transparencyReportAr,
          evidenceIds: [originWid, workdayId, sovereignDecisionRes?.decision_id, artifact?.receipt?.trace_id].filter(Boolean),
          priority: 'CRITICAL',
          actorEmployeeId: 'AGT-10',
          correlationId: previous.correlation_id,
        }).catch((e) => ({ ok: false, delivered: false, status: 'OUTBOX_ERROR', error: String(e?.message || e).slice(0, 140) }));
      }
      return {
        ok: true,
        status: nextJob ? 'JOB_ASSIGNED' : handoff?'STUDIO_HANDOFF_RECORDED':'LIVE_WORKDAY_TASK_COMPLETED',
        workday_id: workdayId,
        ...(handoff?{studio_handoff:{task_id:record.job.task_id,owner:record.job.owner_role_id,deliverable:record.job.deliverable,state:studioState}}:{artifact}),
        ...(corrections.length ? { additional_tasks: corrections.length } : {}),
        council: record.council,
        job: record.job,
        ...(sovereignDecisionRes ? { sovereign_decision: sovereignDecisionRes } : {}),
        ...(transparencyReportAr ? { council_transparency_report_ar: transparencyReportAr } : {}),
        ...(reportDelivery ? { report_delivery: reportDelivery } : {}),
      };
    } else if (!savedOnce(await settle.run())) return fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
    return {ok:true,status:nextJob?'JOB_ASSIGNED':live?'LIVE_WORKDAY_TASK_COMPLETED':'PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED',
      workday_id:workdayId,artifact,...(corrections.length?{additional_tasks:corrections.length}:{}),council:record.council,...(live?{job:record.job}:{})};
  } catch { return fail('WORKDAY_OUTCOME_UNVERIFIED'); }
}

/**
 * Bounded reconciliation for OUTCOME_UNVERIFIED workday tasks:
 *  - Promotes tasks to COMPLETED if persisted checkpoint/trace already carries a verified $0.00 response_id.
 *  - Optionally idempotently requeues ONLY when D1 proves zero provider execution (no timeout/ambiguity, no active RESERVED lock).
 *  - Keeps ambiguous mid-flight timeouts (e.g. SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED) safely fenced without blind replay.
 */
