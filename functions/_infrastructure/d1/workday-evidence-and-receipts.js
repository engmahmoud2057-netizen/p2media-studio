/**
 * P2Media Clean Architecture — Workday D1 Persistence, Evidence & Receipt Proof (Infrastructure)
 * ============================================================================================
 * Encapsulates SQL grant predicates, provider receipt cryptographic/cost verification,
 * public evidence fetching, deliverable restoration, task reconciliation, and publish decisions.
 */

import { routeAssignment } from "../../_workday-delivery.js";
import { planVerdicts } from "../../_studio-remediation.js";
import { extractStructuredWorkdayLessons } from "../../_omega-learning-verifier.js";
import { readPublicYouTubeVideos } from "../../_audience-intelligence.js";
import { fetchLiveArabicTrends, cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe, uid } from "../../_creator-core.js";
import {
  createCorrelationId,
  getOmegaControlState,
  OMEGA_CONTRACT_POLICY,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import { fetchPublicAudienceCountsDetailed } from "../../_omega-telegram-public-report.js";
import {
  isTransientText,
  publicAlternates,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  PUBLIC_WORKDAY_READ_TOOLS,
  matchesQualifiedGeminiModel,
  parseQualifiedGeminiModels,
} from "../../_omega-dual-intelligence.js";
import { isQualifiedOpenRouterFreeModel } from "../../_domain/provider/dual-routing-policies.js";
import { PAID_GROK_PROVIDER, isApprovedPaidGrokReceipt } from "../../_domain/provider/paid-grok-policy.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import {
  computeArtifactSha256Hex,
  isOptionalWorkdayTask,
  resolveTransitiveDependencies,
  isApprovedProductionReceiptCost,
} from "../../_domain/workday/workday-policies.js";

// A follow-up has its own grant and cannot inherit an approval from the agenda.
export function followupVerdicts(plan,entries) {
  const stop={primary:'HOLD_DAY',secondary:'HOLD_DAY'};
  const entry=entries.find(t=>t.job?.review===true && t.job.owner_role_id==='AGT-01');
  const receipt=entry?.artifact?.receipt;
  if(!receipt?.response_id || !isApprovedProductionReceiptCost(receipt) || entry.artifact.employee_id!=='AGT-01') return stop;
  const reviewed=extractJsonSafe(entry.artifact.text_ar);
  if(!['primary','secondary'].every(k=>['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(reviewed?.slot_decisions?.[k]))) return stop;
  if(entries.some(e=>e.worker_failure && !e.worker_failure.optional_task)) return stop;
  const result=planVerdicts(plan,entries);
  for(const k of ['primary','secondary']) {
    if(result[k]!=='APPROVE_SLOT'||reviewed.slot_decisions[k]!=='APPROVE_SLOT')
      result[k]=result[k]==='HOLD_DAY'?'HOLD_DAY':'HARD_HOLD';
  }
  return result;
}

export function liveGrantSql(env) {
  if (String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true') {
    return `EXISTS (SELECT 1 FROM omega_idempotency_keys g WHERE
      g.scope='founder_live_adaptive_risk' AND g.status='FOUNDER_RISK_ACCEPTED'
      AND json_extract(g.response_json,'$.kill_epoch')=o.kill_epoch
      AND json_extract(g.response_json,'$.actor')='founder_authenticated'
      AND (? IS NOT NULL AND ? IS NOT NULL)
      AND o.omega_enabled=1 AND a.p0_blockers_cleared=1)`;
  }
  return `EXISTS (SELECT 1 FROM omega_idempotency_keys g WHERE
    g.idempotency_key='founder_live_adaptive_risk:' || ?
    AND g.scope='founder_live_adaptive_risk' AND g.status='FOUNDER_RISK_ACCEPTED'
    AND json_extract(g.response_json,'$.kill_epoch')=o.kill_epoch
    AND json_extract(g.response_json,'$.commit_sha')=?
    AND json_extract(g.response_json,'$.actor')='founder_authenticated'
    AND o.omega_enabled=1 AND a.p0_blockers_cleared=1)`;
}


export function proof(result, env) {
  const p = result?.provider_response;
  const qualifiedGeminiModels = parseQualifiedGeminiModels(env);
  const approvedEmergencyPaid = p?.provider === 'sandbase_deepseek_paid_emergency'
    && result?.failover_triggered === true
    && String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true'
    && ['PROVIDER_REPORTED', 'TOKEN_ESTIMATED'].includes(p?.usage?.cost_evidence_source)
    && typeof p?.usage?.cost_usd === 'number' && p.usage.cost_usd >= 0 && p.usage.cost_usd <= 0.05;
  const approvedPaidGrok = isApprovedPaidGrokReceipt(p?.provider, p?.usage);
  const approvedGeminiBackupFree = p?.provider === 'google_gemini_backup_free'
    && result?.failover_triggered === true
    && Boolean(result?.workday_backup || result?.scheduled_backup)
    && Boolean(result?.prior_trace_id)
    && ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.7-flash', 'gemini-3.6-flash'].includes(p?.model)
    && p?.usage?.cost_usd === 0
    && p?.usage?.cost_evidence_source === 'GOOGLE_GEMINI_BACKUP_FREE_TIER';
  const approvedOpenRouterFree = p?.provider === 'openrouter_deepseek_free'
    && result?.failover_triggered === true
    && Boolean(result?.workday_backup || result?.scheduled_backup)
    && Boolean(result?.prior_trace_id)
    && isQualifiedOpenRouterFreeModel(p?.model)
    && p?.usage?.cost_usd === 0
    && p?.usage?.cost_evidence_source === 'OPENROUTER_FREE_TIER';
  if (!result?.ok || (!approvedEmergencyPaid && !approvedPaidGrok && p?.usage?.cost_usd !== 0) || p.provider_returned !== true
      || p.model !== result.model || p.provider !== result.provider
      || !/^[A-Za-z0-9_.:-]{1,128}$/.test(p.response_id || '') || containsCredentialPattern(p.response_id)
      || p.response_id === env.SANDBASE_API_KEY || p.response_id === env.OPENROUTER_API_KEY || p.response_id === env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY
      || p.response_id === env.GEMINI_API_KEY_BACKUP || p.response_id === env.GEMINI_API_KEY_BACKUP_2
      || !result.trace_id || !((p.provider === 'sandbase_deepseek_free' && [DEEPSEEK_SANDBASE_FREE_MODEL_ID,...publicAlternates].includes(p.model)) || p.provider==='runcrate'
        || approvedEmergencyPaid
        || approvedPaidGrok
        || approvedGeminiBackupFree
        || approvedOpenRouterFree
        || (p.provider==='cloudflare_workers_ai' && result.workday_backup===true && result.failover_triggered===true
          && result.prior_trace_id && (p.model==='@cf/openai/gpt-oss-120b' ||
            (p.model==='@cf/google/gemma-4-26b-a4b-it' && result.failover_reason==='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED'))
          && p.usage.cost_evidence_source==='CLOUDFLARE_WORKERS_AI_PRODUCTION_RESERVE_FREE')
        || (p.provider === 'google_gemini' && matchesQualifiedGeminiModel(p.model, qualifiedGeminiModels)))) return null;
  return { provider:p.provider,model:p.model,response_id:p.response_id,trace_id:result.trace_id,
    cost_usd: approvedEmergencyPaid || approvedPaidGrok ? p.usage.cost_usd : 0,
    total_tokens: Number.isSafeInteger(p.usage.total_tokens) ? p.usage.total_tokens : null,
    ...(result.workday_backup || approvedEmergencyPaid || approvedGeminiBackupFree || approvedOpenRouterFree ? { prior_trace_id: result.prior_trace_id, failover_reason: result.failover_reason } : {}),
    failover_triggered: result.failover_triggered === true,
    gemini_skip_reason: result.gemini_skipped_reason || null,
  };
}


export const validToolHint = key => key === undefined || key === null || key === '' || key === 'none' || Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,key);


export function transient(result) {
  return !result?.ok && (isTransientText(result)
    || (result?.llm_calls===0 && ['SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED','SANDBASE_SHARED_FREE_POOL_COOLDOWN'].includes(result.status)));
}

export async function validateWorkdayDependencyArtifacts(db, history = [], job = {}, { correlationId = null, channelId = 'tamanina_space' } = {}) {
  const { prior, byOrdinal, direct, resolved } = resolveTransitiveDependencies(history, job);
  const hydratedHistory = prior.map((entry) => ({ ...entry }));
  const hydratedMap = new Map(hydratedHistory.map((entry) => [entry.taskNumber, entry]));
  const missingMandatoryDeps = [];
  const checksumFailures = [];

  for (const ord of resolved) {
    let entry = hydratedMap.get(ord);
    // Hydrate from persisted omega_tasks.checkpoint_json if history entry lacked artifact text
    if (db && correlationId && (!entry?.artifact?.text_ar || !entry?.artifact?.receipt?.response_id)) {
      const taskRow = await db.prepare(
        `SELECT id, status, checkpoint_json FROM omega_tasks
          WHERE channel_id = ? AND correlation_id = ? AND status = 'COMPLETED'
            AND json_extract(checkpoint_json, '$.ordinal') = ?
          LIMIT 1`
      ).bind(channelId, correlationId, ord).first().catch(() => null);
      if (taskRow?.checkpoint_json) {
        const cp = extractJsonSafe(taskRow.checkpoint_json);
        if (cp?.artifact?.text_ar && cp?.artifact?.receipt?.response_id) {
          if (entry) {
            entry.artifact = cp.artifact;
          } else {
            const synth = { job: { ...cp, task_id: taskRow.id, ordinal: ord }, artifact: cp.artifact, taskNumber: ord };
            hydratedHistory.push(synth);
            hydratedMap.set(ord, synth);
            entry = synth;
          }
        }
      }
    }

    const art = entry?.artifact;
    const isDirect = direct.has(ord);
    const depRole = entry?.job?.owner_role_id || '';
    const depIsMandatory = !entry?.job || !isOptionalWorkdayTask(entry.job, [...prior.map((p) => p.job),job]);
    if (!art?.receipt?.response_id || typeof art?.text_ar !== 'string' || !art.text_ar.trim()) {
      if (isDirect && depIsMandatory) {
        missingMandatoryDeps.push({ task: ord, role: depRole || 'UNKNOWN', reason: entry?.worker_failure?.status || 'ARTIFACT_MISSING' });
      }
      continue;
    }
    if (typeof art.sha256 === 'string' && /^[a-f0-9]{64}$/.test(art.sha256)) {
      const actualSha = await computeArtifactSha256Hex(art.text_ar);
      if (actualSha !== art.sha256) {
        checksumFailures.push({ task: ord, role: depRole, expected: art.sha256, actual: actualSha });
        if (isDirect && depIsMandatory) {
          missingMandatoryDeps.push({ task: ord, role: depRole || 'UNKNOWN', reason: 'ARTIFACT_CHECKSUM_MISMATCH' });
        }
      }
    }
  }

  return {
    ok: missingMandatoryDeps.length === 0 && checksumFailures.length === 0,
    hydratedHistory,
    missingMandatoryDeps,
    checksumFailures,
    resolvedOrdinals: [...resolved].sort((a, b) => a - b),
  };
}


export async function readWorkdayPublicEvidence(db,env,{tool,channel,youtubeChannelId}) {
  try {
    if (tool==='public_trends') {
      const radar=await fetchLiveArabicTrends(env,{channelId:channel,youtubeOnly:true});
      const views=radar.youtube_trending_eg.map(x=>x.verified_public_view_count).filter(n=>Number.isSafeInteger(n)&&n>=0).slice(0,8);
      return views.length>=2 ? {tool,views,observed_at:new Date().toISOString()} : null;
    }
    if (tool!=='public_channel_views') return null;
    let {results}=await db.prepare(`SELECT id,metric_value,measured_at,
      json_extract(provenance_json,'$.published_at') AS published_at,
      json_extract(provenance_json,'$.video_id') AS video_id FROM omega_evidence_ledger
      WHERE channel_id=? AND source_type='youtube_public_cumulative_view_snapshot'
      AND metric_name='cumulative_views_since_publication' AND json_valid(provenance_json)
      AND json_extract(provenance_json,'$.youtube_channel_id')=?
      ORDER BY measured_at DESC,id DESC LIMIT 24`).bind(channel,youtubeChannelId).all();
    if (!results.length || Date.now()-Date.parse(results[0].measured_at)>86400000) {
      const episodes=await db.prepare(`SELECT DISTINCT youtube_video_id FROM creator_episodes
        WHERE channel_id=? AND publish_status IN ('published_youtube_verified','youtube_upload_scheduled','youtube_upload_not_public_verified')
          AND youtube_video_id IS NOT NULL AND length(youtube_video_id)=11 ORDER BY created_at DESC LIMIT 8`).bind(channel).all();
      const ids=episodes.results.map(row=>row.youtube_video_id).filter(id=>/^[A-Za-z0-9_-]{11}$/.test(id));
      const publicVideos=await readPublicYouTubeVideos(env,{channelId:channel,youtubeChannelId,ids});
      if (!publicVideos) return null;
      results=[];
      for (const video of publicVideos.videos) {
        if (video.views===null) continue;
        const measuredAt=publicVideos.observedAt;
        const evidence=await recordOmegaEvidence(db,{channelId:channel,sourceType:'youtube_public_cumulative_view_snapshot',
          metricName:'cumulative_views_since_publication',metricValue:video.views,sampleSize:1,measuredAt,provenance:{
            youtube_channel_id:youtubeChannelId,video_id:video.id,published_at:video.publishedAt,
          }});
        const saved=await db.prepare('SELECT id FROM omega_evidence_ledger WHERE id=? AND channel_id=?').bind(evidence.id,channel).first();
        if (saved) results.push({id:saved.id,metric_value:video.views,measured_at:measuredAt,published_at:video.publishedAt,video_id:video.id});
      }
    }
    const views=[], ages_hours=[], evidence_ids=[], seen=new Set();
    const observed_at=results[0]?.measured_at;
    const measured=Date.parse(observed_at);
    if (!Number.isFinite(measured) || measured > Date.now()) return null;
    for (const row of results) {
      const age=(measured-Date.parse(row.published_at))/3600000;
      if (row.measured_at!==observed_at || !/^[A-Za-z0-9_-]{11}$/.test(row.video_id)
          || seen.has(row.video_id) || !Number.isSafeInteger(row.metric_value) || row.metric_value<0
          || !Number.isFinite(age) || age<=0) continue;
      seen.add(row.video_id);
      views.push(row.metric_value);
      ages_hours.push(Math.round(age*10)/10);
      evidence_ids.push(row.id);
      if (views.length===8) break;
    }
    return views.length ? {tool,views,ages_hours,evidence_ids,observed_at} : null;
  } catch { return null; }
}

// This is a new proposal, never an assertion that a timed-out generation failed.
// Require the exact failed turn, its debited reservation and no tool or external work.
export async function workdayTextContinuation(db,env,record,failure) {
  const job=record.job;
  const retryNum = Number(job?.retry || 0);
  if(!env.AI || !env.ARENA_DB || env.ARENA_DB===db || !job || job.text_continuation || job.read_checkpoint
      || (job.tool && job.tool!=='none') || retryNum > 4 || failure?.stage!=='worker'
      || failure.status!=='DUAL_PROVIDERS_UNAVAILABLE' || failure.outcome_unverified!==true
      || failure.provider_code!=='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED'
      || failure.receipt_verified!==false || failure.tool_selection_receipt || !failure.trace_id) return null;
  const key=['public-workday','worker',record.origin_workday_id||record.workday_id,job.owner_role_id,job.ordinal].join(':')
    +(retryNum > 0 ? ':retry-' + retryNum : '')
    +(job.busy_round?':defer-'+job.busy_round:'');
  const verified=await db.prepare(`SELECT k.correlation_id,
      (SELECT count(*) FROM creator_budget_ledger WHERE episode_id='TG-INTERACTIVE:'||k.correlation_id) charges,
      (SELECT count(*) FROM creator_budget_ledger WHERE episode_id='TG-INTERACTIVE:'||k.correlation_id
        AND status='RECONCILED' AND model='@cf/openai/gpt-oss-120b' AND actual_neurons>0
        AND instr(note,'tg_interactive_err:@cf/openai/gpt-oss-120b:Inference outcome unknown')=1) gpt
    FROM omega_idempotency_keys k JOIN omega_resource_reservations r ON k.correlation_id=r.correlation_id AND k.channel_id=r.channel_id
    JOIN omega_execution_traces t ON t.correlation_id=k.correlation_id AND t.channel_id=k.channel_id
    WHERE k.idempotency_key=? AND k.status='FAILED' AND k.scope='live_workday_task' AND k.channel_id='tamanina_space'
      AND json_extract(k.response_json,'$.trace_id')=t.execution_id AND t.execution_id=? AND t.employee_id=?
      AND json_extract(k.response_json,'$.error.classification')=?
      AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=0
      AND json_extract(t.actual_model_and_provider_json,'$.capability')='live_workday_task'
      AND (r.idempotency_key=? OR instr(r.idempotency_key, ?)=1) AND r.status='RECONCILED' AND r.units_actual=1 AND r.estimated_cost_usd=0
      AND NOT EXISTS(SELECT 1 FROM omega_execution_traces x WHERE x.correlation_id=k.correlation_id AND x.execution_id<>t.execution_id
        AND NOT (coalesce(x.fallback_reason,'') LIKE '%DEEPSEEK:SANDBASE_HTTP_503'
          AND coalesce(json_extract(x.actual_model_and_provider_json,'$.provider_returned'),1)=0
          AND x.employee_id=t.employee_id AND x.channel_id=t.channel_id
          AND json_extract(x.actual_model_and_provider_json,'$.capability')='live_workday_task'))
      AND NOT EXISTS(SELECT 1 FROM omega_resource_reservations x WHERE x.correlation_id=k.correlation_id AND x.status<>'RECONCILED')
      AND NOT EXISTS(SELECT 1 FROM omega_external_reconciliation x WHERE x.correlation_id=k.correlation_id)`)
    .bind('public-audience:'+key,failure.trace_id,job.owner_role_id,failure.provider_code,'shared-sandbase:'+key,'shared-sandbase:'+key+':busy-').first().catch(()=>null);
  if(!verified || verified.charges!==verified.gpt || verified.gpt>1) return null;
  return {trace_id:failure.trace_id,after_gpt:verified.gpt===1};
}


export async function restoreRejectedDeliverables(db,env,key,commitSha,now) {
  const prior=await db.prepare(`SELECT status,response_json,correlation_id FROM omega_idempotency_keys
    WHERE idempotency_key=? AND scope='founder_live_workday' AND status IN ('PARTIAL','WORKER_FAILED','WORKER_OUTCOME_UNVERIFIED','JOB_ASSIGNED')
    AND json_extract(response_json,'$.commit_sha')<>?`).bind(key,commitSha).first();
  if (!prior) return;
  const record=JSON.parse(prior.response_json);
  const outstanding=prior.status==='JOB_ASSIGNED'?[record.job]:[];
  const entries=[...(record.history || [])];
  if(!outstanding.length) entries.push({job:record.job,artifact:record.artifact,worker_failure:record.worker_failure});
  entries.sort((a,b)=>Number(a?.job?.ordinal||0)-Number(b?.job?.ordinal||0));
  const retry=[],history=[],updates=[];
  const restoredOrdinals = new Set();
  for (const entry of entries) {
    const failure=entry.worker_failure;
    if (failure?.outcome_unverified && !entry.artifact) {
      const retryBlockedBackup = failure.status === 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED'
        && Boolean(entry.job?.text_continuation?.trace_id);
      const continuation = retryBlockedBackup
        ? entry.job.text_continuation
        : await workdayTextContinuation(db,env,{...record,job:entry.job},failure);
      const task=continuation && await db.prepare(`SELECT id, retry_count FROM omega_tasks WHERE id=? AND correlation_id=?
        AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT' AND lease_id IS NULL
        AND status='OUTCOME_UNVERIFIED' AND retry_count<? AND error_msg=?
        AND (?=1 OR json_extract(checkpoint_json,'$.failure.trace_id')=?) AND json_extract(checkpoint_json,'$.artifact') IS NULL`)
        .bind(entry.job.task_id,prior.correlation_id,8,failure.status,Number(retryBlockedBackup),failure.trace_id||'').first();
      if(task) {
        const nextRetry = Number(task.retry_count || 0) + 1;
        restoredOrdinals.add(entry.job.ordinal);
        retry.push({...entry.job,retry:nextRetry,text_continuation:continuation});
        updates.push(db.prepare(`UPDATE omega_tasks SET status='PENDING',retry_count=retry_count+1,max_retries=MAX(max_retries,retry_count+1),error_msg='',updated_at=?
          WHERE id=? AND status='OUTCOME_UNVERIFIED' AND lease_id IS NULL AND retry_count=? AND changes()=1`).bind(now,task.id,task.retry_count));
        continue;
      }
    }
    const providerReject = failure?.status === 'DUAL_PROVIDERS_UNAVAILABLE'
      && failure.provider_code === 'SANDBASE_HTTP_400' && failure.receipt_verified === false;
    const completedOrdinals = new Set(entries.filter((e) => e?.artifact?.receipt?.response_id && e?.job?.ordinal).map((e) => e.job.ordinal));
    const blocked = failure?.status === 'BLOCKED_ON_UPSTREAM_DEPENDENCY'
      && !failure.checksum_failures?.length && failure.missing_dependencies?.length > 0
      && failure.missing_dependencies.every(dep => restoredOrdinals.has(dep.task) || completedOrdinals.has(dep.task));
    if (!failure || failure.outcome_unverified !== false || entry.artifact || failure.tool_selection_receipt
        || !(providerReject || blocked || failure.status === 'WORKDAY_ARTIFACT_UNVERIFIED')) {
      history.push(entry);
      continue;
    }
    const task = blocked
      ? await db.prepare(`SELECT retry_count FROM omega_tasks
          WHERE id=? AND correlation_id=? AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT'
            AND status='FAILED' AND lease_id IS NULL AND retry_count<12
            AND error_msg LIKE 'BLOCKED_ON_UPSTREAM_DEPENDENCY:%'`)
          .bind(entry.job.task_id, prior.correlation_id).first()
      : providerReject
      ? await db.prepare(`SELECT retry_count FROM omega_tasks
          WHERE id=? AND correlation_id=? AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT'
            AND status='FAILED' AND lease_id IS NULL AND retry_count<max_retries
            AND error_msg=?`)
          .bind(entry.job.task_id, prior.correlation_id, failure.status).first()
      : await db.prepare(`SELECT t.retry_count FROM omega_tasks t JOIN omega_execution_traces e
      ON e.channel_id=t.channel_id AND e.employee_id=? AND e.execution_id=?
      WHERE t.id=? AND t.correlation_id=? AND t.status='FAILED'
        AND (t.error_msg='WORKDAY_ARTIFACT_UNVERIFIED' OR t.error_msg LIKE 'WORKDAY_ARTIFACT_UNVERIFIED:%')
      AND t.retry_count<t.max_retries AND json_extract(e.actual_model_and_provider_json,'$.provider_returned')=1
      AND json_extract(e.actual_model_and_provider_json,'$.capability')='live_workday_task'
      AND (json_extract(e.resource_consumption_json,'$.cost_usd')=0
        OR json_extract(e.actual_model_and_provider_json,'$.provider')='${PAID_GROK_PROVIDER}')`)
      .bind(entry.job.owner_role_id,failure.trace_id,entry.job.task_id,prior.correlation_id).first();
    if (!task) { history.push(entry); continue; }
    restoredOrdinals.add(entry.job.ordinal);
    const bumpRetry = blocked ? 0 : 1;
    retry.push({...entry.job,retry:task.retry_count+bumpRetry});
    updates.push(db.prepare(`UPDATE omega_tasks SET status='PENDING',retry_count=retry_count+?,max_retries=MAX(max_retries,retry_count+?),error_msg='',updated_at=?
      WHERE id=? AND status='FAILED' AND retry_count=? AND changes()=1`).bind(bumpRetry,bumpRetry,now,entry.job.task_id,task.retry_count));
  }
  if (!retry.length) return;
  const restored={...record,history,job:retry[0],pending:[...retry.slice(1),...outstanding,...(record.pending || [])],
    prior_failures:[...(record.prior_failures||[]),...entries.filter(e=>!history.includes(e))]};
  delete restored.active_lease_id;
  delete restored.artifact;
  delete restored.worker_failure;
  const first=db.prepare(`UPDATE omega_idempotency_keys SET status='JOB_ASSIGNED',response_json=?,updated_at=?
    WHERE idempotency_key=? AND status=? AND response_json=?
    AND NOT EXISTS(SELECT 1 FROM omega_idempotency_keys s WHERE s.scope='studio_workday_release'
      AND instr(s.idempotency_key,'studio-workday-release:tamanina_space:'||?||':')=1)
    AND EXISTS (SELECT 1 FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
      JOIN creator_channels c ON c.id='tamanina_space' WHERE o.id='global' AND o.kill_switch_active=0
      AND o.kill_epoch=? AND a.auto_protection_active=0 AND c.auto_pilot_enabled=1 AND ${liveGrantSql(env)})`)
    .bind(JSON.stringify(restored),now,key,prior.status,prior.response_json,record.date,record.kill_epoch,commitSha,commitSha);
  await db.batch([first,...updates]);
}



export async function reconcileOutcomeUnverifiedTasks(db, {
  channelId = 'tamanina_space',
  correlationId = null,
  allowIdempotentRequeue = false,
  nowIso = new Date().toISOString(),
} = {}) {
  const rowsRes = correlationId
    ? await db.prepare(
        `SELECT id, correlation_id, retry_count, max_retries, error_msg, checkpoint_json, updated_at
           FROM omega_tasks
          WHERE channel_id = ? AND correlation_id = ? AND status = 'OUTCOME_UNVERIFIED'
          ORDER BY created_at ASC, id ASC LIMIT 20`
      ).bind(channelId, correlationId).all().catch(() => ({ results: [] }))
    : await db.prepare(
        `SELECT id, correlation_id, retry_count, max_retries, error_msg, checkpoint_json, updated_at
           FROM omega_tasks
          WHERE channel_id = ? AND status = 'OUTCOME_UNVERIFIED'
          ORDER BY updated_at DESC LIMIT 20`
      ).bind(channelId).all().catch(() => ({ results: [] }));
  const tasks = rowsRes?.results || [];
  let promotedCompleted = 0;
  let requeuedZeroExec = 0;
  let fencedAmbiguous = 0;
  const details = [];

  for (const t of tasks) {
    const cp = (() => { try { return JSON.parse(t.checkpoint_json || '{}'); } catch { return {}; } })();
    const artReceipt = cp?.artifact?.receipt;
    const hasPersistedArtifact = Boolean(
      artReceipt?.response_id
      && isApprovedProductionReceiptCost(artReceipt)
      && typeof cp?.artifact?.text_ar === 'string'
      && cp.artifact.text_ar.trim().length > 0
    );
    if (hasPersistedArtifact) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'COMPLETED', error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND status = 'OUTCOME_UNVERIFIED'`
      ).bind(nowIso, t.id, channelId).run().catch(() => null);
      if (Number(upd?.meta?.changes) === 1) {
        promotedCompleted += 1;
        details.push({ task_id: t.id, action: 'PROMOTED_COMPLETED', response_id: artReceipt.response_id });
        continue;
      }
    }

    const owner = cp?.owner_role_id || cp?.owner_employee_id || null;
    const trace = owner ? await db.prepare(
      `SELECT execution_id, observed_outcome, fallback_reason, actual_model_and_provider_json
         FROM omega_execution_traces
        WHERE channel_id = ? AND employee_id = ?
          AND abs(julianday(created_at) - julianday(?)) * 86400 <= 180
        ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId, owner, t.updated_at).first().catch(() => null) : null;
    const meta = (() => { try { return JSON.parse(trace?.actual_model_and_provider_json || '{}'); } catch { return {}; } })();
    const isAmbiguousTimeout = /TIMEOUT|UNCERTAIN|OUTCOME_UNVERIFIED|NETWORK/i.test(
      `${t.error_msg || ''} ${trace?.fallback_reason || ''}`
    );
    const confirmedZeroExec = Boolean(
      trace
      && !isAmbiguousTimeout
      && trace.observed_outcome === 'NOT_EXECUTED'
      && meta?.provider_returned === false
      && !meta?.response_id
    );
    const activeResv = await db.prepare(
      `SELECT 1 FROM omega_resource_reservations
        WHERE channel_id = ? AND status = 'RESERVED' AND correlation_id = ? LIMIT 1`
    ).bind(channelId, t.correlation_id).first().catch(() => null);

    if (allowIdempotentRequeue && confirmedZeroExec && !activeResv && Number(t.retry_count || 0) < Math.min(2, Number(t.max_retries || 2))) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'PENDING', retry_count = retry_count + 1, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND status = 'OUTCOME_UNVERIFIED'`
      ).bind(nowIso, t.id, channelId).run().catch(() => null);
      if (Number(upd?.meta?.changes) === 1) {
        requeuedZeroExec += 1;
        details.push({ task_id: t.id, action: 'REQUEUED_CONFIRMED_ZERO_EXEC', trace_id: trace.execution_id });
        continue;
      }
    }

    fencedAmbiguous += 1;
    details.push({
      task_id: t.id,
      action: 'FENCED_AMBIGUOUS_NO_REPLAY',
      trace_id: trace?.execution_id || null,
      reason: trace?.fallback_reason || t.error_msg || 'OUTCOME_UNVERIFIED',
    });
  }

  return {
    ok: true,
    scanned: tasks.length,
    promoted_completed: promotedCompleted,
    requeued_zero_exec: requeuedZeroExec,
    fenced_ambiguous: fencedAmbiguous,
    details,
  };
}

/**
 * Section 04 — Natural Workday Decision Sovereignty (Zero Hardcoded Quotas)
 * =========================================================================
 * Persists genuine workday publishing decisions into `omega_dynamic_publish_decisions`
 * (including `episode_count = 0` for autonomous postponement, dynamic topics, creative
 * direction, target duration, and Cairo timing windows) and converts eligible positive
 * decisions directly into executable `omega_tasks` under `FOUNDER_STANDING_RELEASE_AUTH`
 * without requiring routine Founder approval.
 */
export async function recordNaturalWorkdayPublishingDecision(db, env, {
  channelId = 'tamanina_space',
  workdayId = '',
  workdayDate = '',
  meetingId = '',
  episodeCount = null,
  slotDecisions = null,
  topics = [],
  creativeDirectionAr = '',
  targetDurationSec = null,
  publishWindowsCairo = [],
  initiatedByAgentId = 'AGT-01',
  participatingAgents = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-08', 'AGT-15'],
  rationaleAr = '',
  triggerEvidenceIds = [],
  analyticsBasis = {},
  executionTraceId = null,
  correlationId = '',
  createProductionTasks = true,
  nowIso = '',
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };

  await db.prepare(
    `CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT,
      decision_kind TEXT NOT NULL,
      operating_mode TEXT NOT NULL,
      initiated_by_agent_id TEXT NOT NULL,
      participating_agents_json TEXT NOT NULL DEFAULT '[]',
      outside_scheduled_meeting INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      trigger_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      analytics_basis_json TEXT NOT NULL DEFAULT '{}',
      previous_value_json TEXT NOT NULL DEFAULT '{}',
      new_value_json TEXT NOT NULL DEFAULT '{}',
      guard_checks_json TEXT NOT NULL DEFAULT '{}',
      verdict TEXT NOT NULL,
      block_code TEXT,
      explanation_ar TEXT NOT NULL,
      execution_trace_id TEXT,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`
  ).run().catch(() => {});

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', production_tasks_created: [] };
  }

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: false, status: 'PAUSED_CHANNEL_SOVEREIGN_DECISION_BLOCKED', production_tasks_created: [] };
  }

  const parsedCount = Number(episodeCount);
  if (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 4) {
    return { ok: false, status: 'INVALID_SOVEREIGN_EPISODE_COUNT', production_tasks_created: [] };
  }

  const effectiveDate = (workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate)) ? workdayDate : cairoNow().date;
  const ts = nowIso || new Date().toISOString();
  const corr = correlationId || createCorrelationId('OMG-SOV');
  const standingAuth = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
  const cleanTopics = (Array.isArray(topics) ? topics : []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 4);
  const cleanWindows = (Array.isArray(publishWindowsCairo) ? publishWindowsCairo : []).map((w) => String(w || '').trim()).filter(Boolean).slice(0, 4);
  const cleanDirection = String(creativeDirectionAr || '').trim().slice(0, 320);
  const cleanDuration = (targetDurationSec !== null && targetDurationSec !== undefined && Number.isFinite(Number(targetDurationSec)) && Number(targetDurationSec) >= 8 && Number(targetDurationSec) <= 175)
    ? Math.round(Number(targetDurationSec))
    : null;
  const cleanAgents = [...new Set((Array.isArray(participatingAgents) ? participatingAgents : [initiatedByAgentId]).filter((id) => Object.hasOwn(CANONICAL_AGENT_BY_ID, id)))];
  const dayHold=Object.values(slotDecisions||{}).includes('HOLD_DAY');
  const gated=dayHold || (slotDecisions && parsedCount>0);
  const publishAction = dayHold?'HELD_BY_EXECUTIVE':gated?'HOLD_FOR_PRODUCTION_RELEASE':parsedCount === 0 ? 'POSTPONE_ZERO_EPISODES' : 'PUBLISH';
  const verdict = gated?publishAction:parsedCount === 0
    ? 'EXECUTED_POSTPONE'
    : (standingAuth ? 'AUTHORIZED_BY_STANDING_RELEASE' : 'RECORDED_PENDING_RELEASE_AUTH');

  const idemKey = `natural-workday-sovereign:${channelId}:${effectiveDate}:${workdayId || meetingId || 'daily'}`;
  const existing = await db.prepare(
    `SELECT id, verdict, new_value_json FROM omega_dynamic_publish_decisions WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  let decisionId = existing?.id || uid('OMG-DYN');
  const deduplicated = Boolean(existing?.id);
  const newValue = {
    workday_id: workdayId || null,
    meeting_id: meetingId || null,
    workday_date: effectiveDate,
    episode_count: parsedCount,
    slot_decisions:slotDecisions,
    publish_action: publishAction,
    topics: cleanTopics,
    creative_direction_ar: cleanDirection,
    target_duration_sec: cleanDuration,
    publish_windows_cairo: cleanWindows,
    hardcoded_quota_used: false,
    standing_release_auth_applied: standingAuth && !gated,
    routine_founder_approval_required: false,
  };
  const guardChecks = {
    kill_switch_active: false,
    channel_active: true,
    additional_spend_usd: 0,
    standing_release_auth: standingAuth,
    hardcoded_daily_shorts_target_removed: true,
  };
  const explanationAr = String(
    (gated ? publishAction+' '+JSON.stringify(slotDecisions) : rationaleAr)
    || (parsedCount === 0
      ? `قرر الفريق السيادي تأجيل النشر اليوم (${effectiveDate}) بعدد 0 حلقات بناءً على تقييم الموارد والجودة بدون حصص مفروضة.`
      : `قرر الفريق السيادي نشر ${parsedCount} حلقة ليوم ${effectiveDate} (${cleanTopics.join(' | ') || 'موضوعات الوردية'}) بموجب التفويض الدائم بدون موافقة روتينية.`)
  ).slice(0, 420);

  if (!deduplicated) {
    await db.prepare(
      `INSERT INTO omega_dynamic_publish_decisions
        (id, channel_id, episode_id, decision_kind, operating_mode, initiated_by_agent_id,
         participating_agents_json, outside_scheduled_meeting, idempotency_key,
         trigger_evidence_ids_json, analytics_basis_json, previous_value_json, new_value_json,
         guard_checks_json, verdict, block_code, explanation_ar, execution_trace_id,
         correlation_id, created_at)
       VALUES (?, ?, NULL, 'NATURAL_WORKDAY_SOVEREIGN_DECISION', 'LIVE_ADAPTIVE', ?, ?, 0, ?, ?, ?, '{}', ?, ?, ?, NULL, ?, ?, ?, ?)`
    ).bind(
      decisionId, String(channelId), String(initiatedByAgentId || 'AGT-01'),
      JSON.stringify(cleanAgents.length ? cleanAgents : ['AGT-01']),
      idemKey,
      JSON.stringify((Array.isArray(triggerEvidenceIds) ? triggerEvidenceIds : []).filter(Boolean)),
      JSON.stringify(analyticsBasis && typeof analyticsBasis === 'object' ? analyticsBasis : {}),
      JSON.stringify(newValue),
      JSON.stringify(guardChecks),
      verdict,
      explanationAr,
      executionTraceId || null,
      corr,
      ts,
    ).run();
  }

  // Directly convert eligible sovereign decisions (episodeCount > 0) into executable production tasks without routine Founder approval
  const createdTasks = [];
  if (createProductionTasks && !dayHold && parsedCount > 0 && standingAuth) {
    const slotNames = ['primary', 'secondary', 'tertiary', 'quaternary'];
    for (let i = 0; i < parsedCount; i += 1) {
      const slot = slotNames[i] || `slot_${i + 1}`;
      if (slotDecisions && slotDecisions[slot]!=='APPROVE_SLOT') continue;
      const taskId = `OMG-TSK-SOV-${channelId}-${effectiveDate}-${slot}`;
      const checkpoint = {
        sovereign_decision_id: decisionId,
        workday_id: workdayId || null,
        meeting_id: meetingId || null,
        workday_date: effectiveDate,
        slot,
        owner_role_id: 'AGT-04',
        topic_ar: cleanTopics[i] || cleanTopics[0] || `موضوع الوردية السيادية (${slot})`,
        creative_direction_ar: cleanDirection,
        target_duration_sec: cleanDuration,
        publish_window_cairo: cleanWindows[i] || null,
        standing_release_auth_applied: true,
        routine_founder_approval_required: false,
      };
      const ins = await db.prepare(
        `INSERT OR IGNORE INTO omega_tasks
         (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
         VALUES (?, ?, 'SOVEREIGN_PRODUCTION_SLOT', 'PENDING', 0, 0, ?, ?, ?, '', ?, ?)`
      ).bind(
        taskId, String(channelId), OMEGA_CONTRACT_POLICY.max_task_retries,
        corr, JSON.stringify(checkpoint), ts, ts,
      ).run().catch(() => null);
      if (ins?.success === true && Number(ins?.meta?.changes) === 1) {
        createdTasks.push({ task_id: taskId, slot, topic_ar: checkpoint.topic_ar, publish_window_cairo: checkpoint.publish_window_cairo });
      }
    }
  }

  await writeOmegaAuditLog(db, {
    actor: 'sovereign_decision_engine',
    action: 'NATURAL_WORKDAY_SOVEREIGN_DECISION_RECORDED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: verdict,
    detail: {
      decision_id: decisionId,
      deduplicated,
      episode_count: parsedCount,
      slot_decisions:slotDecisions,
      publish_action: publishAction,
      production_tasks_created: createdTasks.length,
      standing_release_auth: standingAuth,
      hardcoded_quota_used: false,
    },
  }).catch(() => {});

  return {
    ok: true,
    decision_id: decisionId,
    deduplicated,
    channel_id: String(channelId),
    workday_date: effectiveDate,
    episode_count: parsedCount,
    slot_decisions:slotDecisions,
    publish_action: publishAction,
    verdict,
    topics: cleanTopics,
    creative_direction_ar: cleanDirection,
    target_duration_sec: cleanDuration,
    publish_windows_cairo: cleanWindows,
    standing_release_auth_applied: standingAuth && !gated,
    routine_founder_approval_required: false,
    hardcoded_quota_used: false,
    production_tasks_created: createdTasks,
    correlation_id: corr,
  };
}

/**
 * Phase 5 — Unified Evidence-Backed Arabic Council Decision Transparency Report for Telegram.
 * Aggregates ONLY real persisted D1 & workday artifacts (zero fabricated dialogue or private CoT).
 * Covers all required transparency sections:
 *   1. Discovered opportunities & supporting audience/radar research
 *   2. Competing original ideas & rejected alternatives with reasons
 *   3. Participating specialist employees, specialties, contributions & independent receipts
 *   4. Important criticisms & disagreements (AGT-14/11/07 + AGT-01 adjudication)
 *   5. Selected concept, selection rationale & creative/cinematic direction
 *   6. AGT-16 behavioral psychology brief (when relevant/grounded)
 *   7. Selected measurable experiments & success criteria
 *   8. Sovereign decisions, delegated task IDs (OMG-TSK-...) & publication/postponement rationale
 *   9. Remaining uncertainties, unverified assumptions, resources & operational blockers
 */
