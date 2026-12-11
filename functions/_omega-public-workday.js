import { cairoNow } from './_creator-core.js';
import { createCorrelationId } from './_omega-foundation.js';
import { fetchPublicAudienceCountsDetailed } from './_omega-telegram-public-report.js';
import { executePublicWorkdayStage, DEEPSEEK_SANDBASE_FREE_MODEL_ID } from './_omega-dual-intelligence.js';
import { containsCredentialPattern } from './_omega-collective-brain.js';

function proof(result, env) {
  const p = result?.provider_response;
  if (!result?.ok || p?.usage?.cost_usd !== 0 || p.provider_returned !== true
      || p.model !== result.model || p.provider !== result.provider
      || !/^[A-Za-z0-9_.:-]{1,128}$/.test(p.response_id || '') || containsCredentialPattern(p.response_id)
      || p.response_id === env.SANDBASE_API_KEY || p.response_id === env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY
      || !result.trace_id || !((p.provider === 'sandbase_deepseek_free' && p.model === DEEPSEEK_SANDBASE_FREE_MODEL_ID)
        || (p.provider === 'google_gemini' && p.model === env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL))) return null;
  return { provider:p.provider,model:p.model,response_id:p.response_id,trace_id:result.trace_id,cost_usd:0,
    total_tokens: Number.isSafeInteger(p.usage.total_tokens) ? p.usage.total_tokens : null,
    failover_triggered: result.failover_triggered === true,
    gemini_skip_reason: result.gemini_skipped_reason || null,
  };
}

const safeText = (text,max) => typeof text === 'string' && text.trim().length > 0 && text.length <= max
  && !containsCredentialPattern(text) && !/https?:\/\//i.test(text);

const stageKey=(date)=>`founder-public-workday:tamanina_space:${date}`;

export async function queueVerifiedFounderPublicWorkday(env,{updateId,commitSha}) {
  const db=env.DB, date=cairoNow().date, token=String(env.GITHUB_DISPATCH_TOKEN || '').trim();
  if (env.P2MEDIA_RUNTIME_ENV!=='production' || !/^[a-f0-9]{40}$/.test(commitSha || '')
      || commitSha!==env.CF_PAGES_COMMIT_SHA || !Number.isSafeInteger(updateId) || updateId<0
      || !token || String(env.GITHUB_WORKFLOW_REF || 'main')!=='main') return {ok:false,status:'WORKDAY_CLOUD_ADMISSION_UNVERIFIED'};
  const id=`WD-${commitSha.slice(0,8)}-${updateId}`, corr=createCorrelationId('OMG-WD'), now=new Date().toISOString();
  const fail=status=>({ok:false,status,workday_id:id});
  try {
    const row=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,'founder_public_workday',c.id,?,'QUEUED',json_set(?, '$.kill_epoch',o.kill_epoch,'$.youtube_channel_id',c.youtube_channel_id),?,?
      FROM creator_channels c JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
      WHERE c.id='tamanina_space' AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND a.auto_protection_active=0`)
      .bind(stageKey(date),corr,JSON.stringify({workday_id:id,date,commit_sha:commitSha,founder:'direct_private_founder',
        scope:'PUBLIC_TEXT_WORKDAY_ONLY',production_plan_approved:false}),now,now).run();
    if (row?.success!==true || Number(row.meta?.changes)!==1) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
    const response=await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{authorization:`Bearer ${token}`,
        'user-agent':'P2Media-Public-Workday','content-type':'application/json',accept:'application/vnd.github+json'},
      body:JSON.stringify({ref:'main',inputs:{channel_id:'tamanina_space',public_workday_id:id,public_workday_sha:commitSha}})});
    return [200,204].includes(response.status) ? {ok:true,status:'WORKDAY_CLOUD_DISPATCH_ACCEPTED',workday_id:id}
      : fail('WORKDAY_DISPATCH_OUTCOME_UNVERIFIED');
  } catch { return fail('WORKDAY_DISPATCH_OUTCOME_UNVERIFIED'); }
}

export async function executePublicWorkdayCloudStage(env,{workdayId,commitSha,stage}) {
  const db=env.DB,date=cairoNow().date,channel='tamanina_space';
  const fail=status=>({ok:false,status,workday_id:workdayId});
  if (!/^WD-[a-f0-9]{8}-[0-9]{1,16}$/.test(workdayId || '') || !['council','worker'].includes(stage)
      || !/^[a-f0-9]{40}$/.test(commitSha || '') || commitSha!==env.CF_PAGES_COMMIT_SHA || env.P2MEDIA_RUNTIME_ENV!=='production') {
    return fail('WORKDAY_EXACT_STAGE_RELEASE_REQUIRED');
  }
  const from=stage==='council'?'QUEUED':'JOB_ASSIGNED', active=stage==='council'?'COUNCIL_CLAIMED':'WORKER_CLAIMED';
  const key=stageKey(date);
  try {
    const previous=await db.prepare('SELECT response_json,correlation_id FROM omega_idempotency_keys WHERE idempotency_key=? AND scope=? AND status=?')
      .bind(key,'founder_public_workday',from).first();
    const record=JSON.parse(previous?.response_json || 'null');
    // Existing inline records are intentionally not adopted. Their worker can be ambiguous.
    if (!record || record.workday_id!==workdayId || record.date!==date || record.commit_sha!==commitSha
        || !Number.isSafeInteger(record.kill_epoch) || typeof record.youtube_channel_id!=='string') return fail('WORKDAY_STAGE_NOT_ELIGIBLE');
    const write=(prior,next,data,expected)=>db.prepare(`UPDATE omega_idempotency_keys
      SET status=?,response_json=?,updated_at=? WHERE idempotency_key=? AND status=? AND correlation_id=? AND response_json=?
        AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
          JOIN omega_activation_state a ON a.id='global' WHERE c.id=? AND c.youtube_channel_id=? AND c.auto_pilot_enabled=1
           AND o.kill_switch_active=0 AND a.auto_protection_active=0 AND o.kill_epoch=?)`).bind(next,data,new Date().toISOString(),
      key,prior,previous.correlation_id,expected,channel,record.youtube_channel_id,record.kill_epoch).run();
    const acquired=await write(from,active,previous.response_json,previous.response_json);
    if (acquired?.success!==true || Number(acquired.meta?.changes)!==1) return fail('WORKDAY_STAGE_NOT_ACQUIRED');
    const stageArgs={workdayId,date};
    if (stage==='council') {
      const source=await fetchPublicAudienceCountsDetailed(env,channel,record.youtube_channel_id);
      if (!source.counts || date!==cairoNow().date) return fail('WORKDAY_PUBLIC_SOURCE_UNVERIFIED');
      const result=await executePublicWorkdayStage(db,env,{...stageArgs,stage,...source.counts});
      const receipt=proof(result,env);
      let assignment;
      try { assignment=JSON.parse(result?.text || ''); } catch {}
      if (!receipt || !assignment || Object.keys(assignment).sort().join(',')!=='job,reason_ar'
          || !['DRAFT_HOOK','DRAFT_OUTLINE'].includes(assignment.job) || !safeText(assignment.reason_ar,220)) {
        return fail(result?.status || 'WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED');
      }
      const job={...record,public_source:source.counts,council:{employee_id:'AGT-01',receipt},
        job:{kind:assignment.job,owner_role_id:'AGT-04',reason_ar:assignment.reason_ar}};
      const saved=await write(active,'JOB_ASSIGNED',JSON.stringify(job),previous.response_json);
      return saved?.success===true && Number(saved.meta?.changes)===1 ? {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId}
        : fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
    }
    if (!['DRAFT_HOOK','DRAFT_OUTLINE'].includes(record.job?.kind) || !record.council?.receipt
       || !record.public_source) return fail('WORKDAY_JOB_EVIDENCE_UNVERIFIED');
    const result=await executePublicWorkdayStage(db,env,{...stageArgs,...record.public_source,stage,workKind:record.job.kind});
    const receipt=proof(result,env);
    if (!receipt || !safeText(result.text,900) || receipt.response_id===record.council.receipt.response_id) {
      return fail(result?.status || 'WORKDAY_ARTIFACT_UNVERIFIED');
    }
    const artifact={type:'EDITORIAL_DRAFT',employee_id:'AGT-04',text_ar:result.text.trim(),receipt};
    const saved=await write(active,'COMPLETED',JSON.stringify({...record,artifact,approved_for_release:false}),previous.response_json);
    return saved?.success===true && Number(saved.meta?.changes)===1
      ? {ok:true,status:'PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED',workday_id:workdayId,artifact,council:record.council}
      : fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
  } catch { return fail('WORKDAY_OUTCOME_UNVERIFIED'); }
}
