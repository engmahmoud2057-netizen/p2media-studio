// Only public Arena work. Keys and model availability alone never authorize inference.
export const providers = Object.freeze({
  orcarouter: {base:'https://api.orcarouter.ai/v1',key:'ORCAROUTER_API_KEY',models:[
    'deepseek/deepseek-v4.1-flash-free','deepseek/deepseek-v4-flash-free',
    'z-ai/glm-5.3-flash-free','tencent/hy4-preview-free']},
  runcrate: {base:'https://api.runcrate.ai/v1',key:'RUNCRATE_API_KEY',models:[
    'deepseek-ai/DeepSeek-V4.1-Flash','zai-org/GLM-5.3-Flash','zai-org/GLM-5.3',
    'openai/gpt-oss-120b','Qwen/Qwen3.8-Flash']},
  zai: {base:'https://api.z.ai/api/paas/v4',key:'ZAI_API_KEY',models:['glm-4.7-flash','glm-4.5-flash']},
});
for (const spec of Object.values(providers)) {
  Object.freeze(spec.models);
  Object.freeze(spec);
}
export const isFreeCandidate = (provider,model) =>
  Object.hasOwn(providers,provider) && providers[provider].models.includes(model);

const zero = n => n === 0 || (typeof n === 'string' && /^0(?:\.0+)?$/.test(n));
export function zeroPrice(row) {
  const p = row?.pricing;
  return !!p && (zero(p.request) || (zero(p.prompt) && zero(p.completion))) &&
    Object.values(p).every(zero);
}
export async function freeCatalog(provider, fetchFn=fetch) {
  if (provider === 'zai') {
    // Official text pricing is separate from the authenticated models endpoint.
    const response = await fetchFn('https://docs.z.ai/guides/overview/pricing.md',
      {redirect:'error',signal:AbortSignal.timeout(12000)});
    if (!response.ok) return [];
    const lines = (await response.text()).toLowerCase().split('\n');
    return providers.zai.models.filter(id=>lines.some(line=>{
      const cells=line.split('|').slice(1,-1).map(s=>s.trim());
      return cells[0]===id && cells.length===5 && cells.slice(1).every(x=>x==='free');
    }));
  }
  const r = await fetchFn(providers[provider].base+'/models',
    {redirect:'error',signal:AbortSignal.timeout(12000)});
  if (!r.ok) return [];
  const {data} = await r.json();
  return providers[provider].models.filter(id=>{
    const rows=data.filter(x=>x.id===id);
    return rows.length===1 && zeroPrice(rows[0]);
  });
}
const positive = n=>Number.isSafeInteger(n) && n>0;
export async function qualifiedRoutes(env, capability, now=Date.now()) {
  let profiles;
  try { profiles=JSON.parse(env.OMEGA_FREE_PROVIDER_PROFILES); } catch { return []; }
  if (!profiles || typeof profiles!=='object') return [];
  const routes=[];
  for (const [provider,spec] of Object.entries(providers)) {
    const p=profiles[provider], key=env[spec.key];
    if (!key || !p || !Array.isArray(p.models) || p.tier!=='free' || p.paid_disabled!==true ||
        p.auto_recharge!==false || p.renewable!==true || !p.account_receipt ||
        p.privacy!==true || p.commercial!==true || !p.window || !(Date.parse(p.expires)>now) ||
        !(Date.parse(p.reset_at)>=Date.parse(p.expires)) ||
        ![p.remaining_requests,p.remaining_tokens,p.production_requests,p.production_tokens].every(positive) ||
        p.production_requests>=p.remaining_requests || p.production_tokens>=p.remaining_tokens) continue;
    if (provider==='runcrate' && (p.gpu_disabled!==true || p.balance_usd!==0 ||
        !p.weekly_receipt || !p.session_receipt || p.busy_paid_fallback_disabled!==true)) continue;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    if (p.key_sha256!==Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')) continue;
    for (const m of p.models) {
      if (!m || !isFreeCandidate(provider,m.id) || m.capability!==capability || !m.benchmark_receipt ||
          m.arabic!==true || m.tools!==true || m.reasoning!==true || !positive(m.context_tokens) ||
          !Number.isFinite(m.delta_vs_primary) || m.delta_vs_primary<0) continue;
      routes.push({provider,id:m.id,score:m.delta_vs_primary,window:p.window,expires:p.expires,
        requests:p.remaining_requests-p.production_requests,
        tokens:p.remaining_tokens-p.production_tokens,context:m.context_tokens});
    }
  }
  return routes.sort((a,b)=>b.score-a.score);
}

export async function freeProviderFallback(db, env, options, writeTrace) {
  const {employeeId,capability,prompt,maxTokens,jsonMode,correlationId,idempotencyKey,fetchImpl}=options;
  if (capability.startsWith('arena_unseen_trial') || idempotencyKey.startsWith('adapt:CAUSAL-')) return null;
  const routes=await qualifiedRoutes(env,capability);
  if (!routes.length) return null;
  const hold=new TextEncoder().encode(prompt).length+maxTokens+256;
  const fetchFn=fetchImpl||fetch, catalogs=new Map();
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_free_usage
    (op TEXT,provider TEXT,model TEXT,period TEXT,tokens INTEGER,state TEXT,receipt TEXT,
     PRIMARY KEY(op,provider,model), UNIQUE(provider,receipt))`).run();
  for (const {provider,id:model,window,requests,tokens,context,expires} of routes) {
    if (hold>context || hold>tokens) continue;
    if (!catalogs.has(provider)) catalogs.set(provider,await freeCatalog(provider,fetchFn).catch(()=>[]));
    if (!catalogs.get(provider).includes(model) || Date.parse(expires)<=Date.now()) continue;
    // All models share the provider allowance. Uncertain attempts retain their reservation.
    const claim=await db.prepare(`INSERT OR IGNORE INTO arena_free_usage
      SELECT ?,?,?,?,?,'PENDING',NULL
      WHERE EXISTS (SELECT 1 FROM omega_control_state WHERE id='global' AND kill_switch_active=0 AND omega_enabled=1)
      AND (SELECT count(*) FROM arena_free_usage WHERE provider=? AND period=?) < ?
      AND (SELECT coalesce(sum(tokens),0) FROM arena_free_usage WHERE provider=? AND period=?) + ? <= ?
      AND NOT EXISTS (SELECT 1 FROM arena_free_usage WHERE op=? AND state!='REJECTED')`)
      .bind(idempotencyKey,provider,model,window,hold,provider,window,requests,provider,window,hold,tokens,idempotencyKey).run();
    if (claim.meta?.changes!==1) continue;
    const start=Date.now(),spec=providers[provider],key=env[spec.key];
    const response=await fetchFn(spec.base+'/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
        ...(provider==='orcarouter'?{'X-OrcaRouter-Include-Cost':'true'}:{})},
      body:JSON.stringify({model,stream:false,max_tokens:maxTokens,messages:[{role:'user',content:prompt}],
        ...(jsonMode?{response_format:{type:'json_object'}}:{})}),
    });
    const reason=provider==='orcarouter' && [400,429].includes(response.status)
      ? (await response.clone().json().catch(()=>null))?.error?.metadata?.reason : null;
    if (response.status===429 || (response.status===400 && reason==='err_free_prompt_cap')) {
      if (['err_free_rate','err_free_access_denied','err_free_prompt_cap'].includes(reason)) {
        catalogs.set(provider,[]);
      }
      await db.prepare("UPDATE arena_free_usage SET state='REJECTED',tokens=0 WHERE op=? AND provider=? AND model=?")
        .bind(idempotencyKey,provider,model).run();
      continue;
    }
    if (!response.ok) throw new Error('INFERENCE_OUTCOME_UNVERIFIED');
    const r=await response.json(),u=r.usage,text=r.choices?.[0]?.message?.content;
    const prices=[r.cost,r.cost_usd,u?.cost,u?.cost_usd].filter(v=>v!==undefined);
    if (provider==='orcarouter' && !zero(u?.cost_usd)) throw new Error('ORCA_COST_UNCONFIRMED');
    if (r.model!==model || typeof r.id!=='string' || !/^[\w.:-]{1,128}$/.test(r.id) || r.id===key ||
        typeof text!=='string' || !text.trim() || text.includes(key) || r.choices[0].finish_reason!=='stop' ||
        ![u?.prompt_tokens,u?.completion_tokens,u?.total_tokens].every(positive) ||
        u.total_tokens!==u.prompt_tokens+u.completion_tokens || !prices.every(zero)) throw new Error('RECEIPT_INVALID');
    const usage={input_tokens:u.prompt_tokens,output_tokens:u.completion_tokens,total_tokens:u.total_tokens,
      cost_usd:0,cost_evidence_source:prices.length?'ZERO_PRICE_AND_RECEIPT':'ZERO_PRICE_AND_FREE_ONLY_ACCOUNT'};
    const settled=await db.prepare("UPDATE arena_free_usage SET state='RETURNED',tokens=?,receipt=? WHERE op=? AND provider=? AND model=? AND state='PENDING'")
      .bind(u.total_tokens,r.id,idempotencyKey,provider,model).run();
    if (settled.meta?.changes!==1) throw new Error('FREE_USAGE_UNVERIFIED');
    const trace_id=await writeTrace(db,{executionId:'OMG-TRC-'+crypto.randomUUID(),employeeId,
      channelId:'tamanina_space',capability,provider,model,responseId:r.id,latencyMs:Date.now()-start,
      usage,failoverTriggered:true,geminiSkippedCooldown:false,provenanceClass:'QUALIFIED_FALLBACK',
      operatingMode:'preview',correlationId,executed:true,llmCalls:1});
    if (!trace_id) throw new Error('FREE_TRACE_UNVERIFIED');
    return {ok:true,text,provider,model,trace_id,llm_calls:1,
      provider_response:{provider,model,response_id:r.id,provider_returned:true,usage}};
  }
  return null;
}
