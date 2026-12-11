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

// Called only after the private founder Telegram ingress verified freshness, sender and unique update.
export async function executeVerifiedFounderPublicWorkday(env, { updateId, commitSha }) {
  const db=env.DB, channel='tamanina_space', date=cairoNow().date;
  if (env.P2MEDIA_RUNTIME_ENV !== 'production' || !/^[a-f0-9]{40}$/.test(commitSha || '')
      || commitSha !== env.CF_PAGES_COMMIT_SHA || !Number.isSafeInteger(updateId) || updateId<0) {
    return {ok:false,status:'WORKDAY_EXACT_RELEASE_REQUIRED'};
  }
  const workdayId=`WD-${commitSha.slice(0,8)}-${updateId}`;
  const key=`founder-public-workday:${channel}:${date}`;
  const corr=createCorrelationId('OMG-WD'), now=new Date().toISOString();
  const fail=status=>({ok:false,workday_id:workdayId,status});
  const guard=()=>db.prepare(`SELECT c.youtube_channel_id,o.kill_epoch FROM creator_channels c
    JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND a.auto_protection_active=0`).bind(channel).first();
  try {
    const eligibility=await guard();
    if (!eligibility?.youtube_channel_id || !Number.isSafeInteger(eligibility.kill_epoch)) return fail('WORKDAY_PROTECTION_UNVERIFIED');
    const parent={workday_id:workdayId,commit_sha:commitSha,founder:'direct_private_founder',kill_epoch:eligibility.kill_epoch,
      scope:'PUBLIC_TEXT_WORKDAY_ONLY',production_plan_approved:false};
    const inserted=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,'founder_public_workday',?,?, 'IN_PROGRESS',?,?,? FROM omega_control_state o
      JOIN omega_activation_state a ON a.id='global' JOIN creator_channels c ON c.id=?
      WHERE o.id='global' AND o.kill_switch_active=0 AND o.kill_epoch=? AND a.auto_protection_active=0
        AND c.auto_pilot_enabled=1 AND c.youtube_channel_id=?`)
      .bind(key,channel,corr,JSON.stringify(parent),now,now,channel,eligibility.kill_epoch,eligibility.youtube_channel_id).run();
    if (inserted?.success!==true || Number(inserted.meta?.changes)!==1) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
    const source=await fetchPublicAudienceCountsDetailed(env,channel,eligibility.youtube_channel_id);
    const stillEligible=async()=>{
      const current=await guard();
      return date===cairoNow().date && current?.kill_epoch===eligibility.kill_epoch
        && current.youtube_channel_id===eligibility.youtube_channel_id;
    };
    if (!source.counts || !await stillEligible()) return fail('WORKDAY_PUBLIC_SOURCE_UNVERIFIED');
    const stageArgs={workdayId,date,...source.counts};
    const council=await executePublicWorkdayStage(db,env,{...stageArgs,stage:'council'});
    const councilProof=proof(council,env);
    if (!councilProof) return fail(council?.status || 'WORKDAY_COUNCIL_RECEIPT_UNVERIFIED');
    let assignment;
    try { assignment=JSON.parse(council.text); } catch {}
    if (!assignment || Object.keys(assignment).sort().join(',')!=='job,reason_ar'
        || !['DRAFT_HOOK','DRAFT_OUTLINE'].includes(assignment.job) || !safeText(assignment.reason_ar,220)) {
      return fail('WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED');
    }
    const record={...parent,public_source:source.counts,council:{employee_id:'AGT-01',receipt:councilProof},
      job:{kind:assignment.job,owner_role_id:'AGT-04',reason_ar:assignment.reason_ar}};
    const write=async(from,to,data)=>db.prepare(`UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=?
      WHERE idempotency_key=? AND status=? AND correlation_id=?
        AND EXISTS (SELECT 1 FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
         JOIN creator_channels c ON c.id=? WHERE o.id='global' AND o.kill_switch_active=0 AND o.kill_epoch=?
          AND a.auto_protection_active=0 AND c.auto_pilot_enabled=1 AND c.youtube_channel_id=?)`)
      .bind(to,JSON.stringify(data),new Date().toISOString(),key,from,corr,channel,eligibility.kill_epoch,eligibility.youtube_channel_id).run();
    const queued=await write('IN_PROGRESS','JOB_ASSIGNED',record);
    if (queued?.success!==true || Number(queued.meta?.changes)!==1 || !await stillEligible()) return fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
    const worker=await executePublicWorkdayStage(db,env,{...stageArgs,stage:'worker',workKind:assignment.job});
    const workerProof=proof(worker,env);
    if (!workerProof || !safeText(worker.text,900) || workerProof.response_id===councilProof.response_id) return fail(worker?.status || 'WORKDAY_ARTIFACT_UNVERIFIED');
    const outcome={...record,artifact:{type:'EDITORIAL_DRAFT',employee_id:'AGT-04',text_ar:worker.text.trim(),receipt:workerProof},approved_for_release:false};
    const saved=await write('JOB_ASSIGNED','COMPLETED',outcome);
    if (saved?.success!==true || Number(saved.meta?.changes)!==1) return fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
    return {ok:true,status:'PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED',...outcome};
  } catch { return fail('WORKDAY_OUTCOME_UNVERIFIED'); }
}
