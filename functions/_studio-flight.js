import {outbound as fetch} from './_studio-transport.js';
import {isApprovedPaidGrokReceipt} from './_domain/provider/paid-grok-policy.js';
// Only the slot lease owner can publish checkpoints, telemetry or a retry.
export async function checkpoint(db,key,owner,data) {
  const saved=await db.prepare(`UPDATE omega_idempotency_keys SET response_json=?,updated_at=?
    WHERE scope='studio_workday_release' AND idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'`)
    .bind(JSON.stringify(data),new Date().toISOString(),key,owner).run();
  if (saved.meta?.changes!==1) throw Error('REVISION_FENCE_LOST');
}

export function retryDelay(value,now=Date.now()) {
  const delay=/^\d+$/.test(value||'') ? Number(value)*1000 : Date.parse(value)-now;
  return Math.min(86400000,Math.max(1000,delay||60000)+Math.floor(Math.random()*1000));
}

export async function studioCall({db,key,owner,channel,step,attempt,timeout=95000,interval=30000,valid=()=>true,blocked=new Set(),cooldowns=new Map()},invoke) {
  const start=Date.now(), controller=new AbortController();
  timeout=Math.min(timeout,95000);
  let provider=null,model=null,status=null,delay=0,cost=null,active=true,beat,watch;
  let networkError;
  const event=async (action,code=null)=>{
    const now=new Date().toISOString();
    const info={step,attempt,provider,model,status,error_code:code,elapsed_ms:Date.now()-start,
      cost_usd:cost, cost_status:cost===null?'COST_UNREPORTED':'REPORTED'};
    const [saved]=await db.batch([
      db.prepare(`UPDATE omega_idempotency_keys SET updated_at=? WHERE idempotency_key=? AND correlation_id=?
        AND scope IN ('studio_workday_release','studio_shadow') AND status='IN_PROGRESS'`).bind(now,key,owner),
      db.prepare(`INSERT INTO omega_audit_log(id,actor,action,channel_id,correlation_id,outcome,detail_json,created_at)
        SELECT ?,?,?,?,?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),step==='writer'?'AGT-04':'AGT-07',action,channel,owner,code||action,JSON.stringify(info),now)
    ]);
    if (saved.meta?.changes!==1) throw Error('REVISION_FENCE_LOST');
  };
  const fetchImpl=async(url,init={})=>{
    if (!active || controller.signal.aborted) throw Error('LLM_CALL_ABORTED');
    const host=new URL(url).hostname;
    const inference=!/\/v1\/(account|models)(\/|$)/.test(new URL(url).pathname);
    let reqModel = null;
    try { reqModel = JSON.parse(init.body)?.model || null; } catch {}
    const isSandBasePaid = host === 'api.sandbase.ai' && typeof reqModel === 'string' && reqModel.length > 0 && !reqModel.endsWith(':free');
    const target=host.endsWith('googleapis.com')?'gemini':host==='api.sandbase.ai'?(isSandBasePaid?'sandbase_paid':'sandbase'):host;
    provider=target;
    if (blocked.has(target)) {status=402;throw Error('BILLING_BLOCKED');}
    const until=cooldowns.get(target);
    if (inference && until>Date.now()) {
      delay=until-Date.now();
      status=429;
      throw Error('PROVIDER_HTTP_429');
    }
    if (reqModel) model = reqModel;
    const child=new AbortController();
    const cancel=()=>child.abort();
    for (const signal of [init.signal,controller.signal].filter(Boolean)) {
      if (signal.aborted) cancel();
      else signal.addEventListener('abort',cancel,{once:true});
    }
    let response;
    try {
      response=await fetch(url,{...init,signal:child.signal,redirect:'manual'});
      networkError=null;
    } catch (error) {
      status=null;
      networkError=init.signal?.aborted?Error('LLM_CALL_TIMEOUT'):error;
      throw error;
    }
    if (!inference && response.status!==402) return response;
    status=response.status;
    if (status===402) blocked.add(target);
    if ([429,503].includes(status)) {
      delay=retryDelay(response.headers.get('Retry-After'));
      if (status===429) cooldowns.set(target,Date.now()+delay);
    }
    return response;
  };
  fetchImpl.__isStudioFreeTransport = true;
  fetchImpl.__studioLeaseFence = { scope: 'studio_workday_release', idempotencyKey: key, owner, channelId: channel };
  await event('LLM_CALL_STARTED');
  let busy=false;
  try {
    const deadline=new Promise((_,reject)=>{
      const stop=code=>{reject(Error(code));controller.abort();};
      watch=setTimeout(()=>stop('LLM_CALL_TIMEOUT'),timeout);
      beat=setInterval(async()=>{
        if (busy || !active) return;
        busy=true;
        try {await event('LLM_CALL_HEARTBEAT');} catch {stop('REVISION_FENCE_LOST');}
        finally {busy=false;}
      },interval);
    });
    const response=await Promise.race([invoke(fetchImpl),deadline]);
    const result=response?.raw || response;
    model=result?.model || model;
    provider=result?.provider || provider;
    const resultStatus = String(result?.status || result?.error_code || '');
    if (resultStatus === 'REVISION_FENCE_LOST') throw Error('REVISION_FENCE_LOST');
    if (result?.ok === false && /^(?:DUAL_TRACE_PERSISTENCE_REQUIRED|DUAL_BUDGET_RECONCILIATION_REQUIRED|EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED|EMERGENCY_CONTROL_STATE_UNVERIFIED|EMERGENCY_PAID_OUTCOME_UNKNOWN)$/.test(resultStatus)) {
      throw Error(resultStatus);
    }
    const usage=result?.provider_response?.usage;
    const reported=usage?.cost_evidence_source==='SANDBASE_SETTLED_ACCOUNT_HISTORY'?null:usage?.cost_usd;
    if (networkError && !response) throw networkError;
    if (Number.isFinite(reported)) cost=reported;
    else if (reported!=null) throw Error('BILLING_BLOCKED');
    const approvedEmergencyPaid = result?.provider==='sandbase_deepseek_paid_emergency'
      && ['PROVIDER_REPORTED','TOKEN_ESTIMATED'].includes(usage?.cost_evidence_source)
      && cost!==null && cost>=0 && cost<=0.05
      || isApprovedPaidGrokReceipt(result?.provider,usage);
    const approvedGeminiBackupFree = result?.provider==='google_gemini_backup_free'
      && usage?.cost_evidence_source==='GOOGLE_GEMINI_BACKUP_FREE_TIER'
      && cost===0;
    const approvedOpenRouterFree = result?.provider==='openrouter_deepseek_free'
      && usage?.cost_evidence_source==='OPENROUTER_FREE_TIER'
      && cost===0;
    if (cost!==null && cost!==0 && !approvedEmergencyPaid) throw Error('BILLING_BLOCKED');
    if ((result?.provider==='cloudflare_workers_ai' || approvedEmergencyPaid || approvedGeminiBackupFree || approvedOpenRouterFree) && result?.failover_triggered && (cost===0 || approvedEmergencyPaid)) status=null;
    if (status===402 || ((status===429 || status===503) && !result?.failover_triggered)) throw Error('PROVIDER_HTTP_'+status);
    if (!response && provider === null && status === null && !networkError) throw Error('PROVIDER_HTTP_503');
    if (!response || !valid(response) || /^(length|MAX_TOKENS|content_filter)$/i.test(result?.provider_response?.finish_reason) || response.error==='AGT07_REVIEW_UNVERIFIED')
      throw Error('INVALID_PROVIDER_PAYLOAD');
    await event('LLM_CALL_COMPLETED');
    return response;
  } catch (err) {
    if (err.message==='REVISION_FENCE_LOST') throw err;
    const isTerminalTyped = /^(?:DUAL_TRACE_PERSISTENCE_REQUIRED|DUAL_BUDGET_RECONCILIATION_REQUIRED|EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED|EMERGENCY_CONTROL_STATE_UNVERIFIED|EMERGENCY_PAID_OUTCOME_UNKNOWN)$/.test(String(err?.message || ''));
    const code=isTerminalTyped ? err.message : status===402?'PROVIDER_HTTP_402':status===429?'PROVIDER_HTTP_429':status===503?'PROVIDER_HTTP_503':
      networkError && !controller.signal.aborted ? (networkError.message==='LLM_CALL_TIMEOUT'?'LLM_CALL_TIMEOUT':networkError.name==='AbortError'?'LLM_CALL_ABORTED':'LLM_CALL_FAILED'):
      err.name==='AbortError'?'LLM_CALL_ABORTED':err.name==='TimeoutError'?'LLM_CALL_TIMEOUT':
      /^(LLM_CALL_TIMEOUT|BILLING_BLOCKED|INVALID_PROVIDER_PAYLOAD|PROVIDER_HTTP_\d+)$/.test(err.message)?err.message:'LLM_CALL_FAILED';
    await event(['LLM_CALL_TIMEOUT','LLM_CALL_ABORTED'].includes(code)?code:'LLM_CALL_FAILED',code);
    throw Object.assign(Error(code),{retryAfter:delay||60000});
  } finally {
    active=false;clearTimeout(watch);clearInterval(beat);
  }
}

export async function deferStudioStep({db,key,owner},snapshot,step,failure,delay=60000) {
  const status=failure==='LLM_CALL_TIMEOUT'?'RETRYABLE_TIMEOUT':'RETRYABLE_ERROR';
  const next={...snapshot,step,failure,retryAt:Date.now()+delay};
  const change=await db.prepare(`UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=?
    WHERE scope='studio_workday_release' AND idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'`)
    .bind(status,JSON.stringify(next),new Date().toISOString(),key,owner).run();
  return change.meta?.changes===1 ? status : 'REVISION_FENCE_LOST';
}
