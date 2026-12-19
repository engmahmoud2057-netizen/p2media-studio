// Public work only. A catalog listing alone never authorizes inference.
export const providers = Object.freeze({
  orcarouter: {base:'https://api.orcarouter.ai/v1',key:'ORCAROUTER_API_KEY',models:[
    'deepseek/deepseek-v4.1-flash-free','deepseek/deepseek-v4-flash-free',
    'z-ai/glm-5.3-flash-free','tencent/hy4-preview-free','tencent/hy3-free']},
  runcrate: {base:'https://api.runcrate.ai/v1',key:'RUNCRATE_API_KEY',models:[
    'deepseek-ai/DeepSeek-V4.1-Flash','zai-org/GLM-5.3-Flash','zai-org/GLM-5.3',
    'openai/gpt-oss-120b','Qwen/Qwen3.8-Flash']},
  zai: {base:'https://api.z.ai/api/paas/v4',key:'ZAI_API_KEY',models:['glm-4.7-flash','glm-4.6v-flash','glm-4.5-flash']},
  openrouter: {base:'https://openrouter.ai/api/v1',key:'OPENROUTER_API_KEY',models:[
    'nvidia/nemotron-3-ultra-550b-a55b:free','nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3.5-lightning:free','nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'meta/muse-ember-1.1:free','google/gemma-4-31b-it:free','google/gemma-4-26b-a4b-it:free',
    'recursive/flint-v1.1:free','scaledown/toolcall:free']},
  aihubmix: {base:'https://aihubmix.com/v1',catalog:'https://aihubmix.com/api/v1/models',key:'AIHUBMIX_API_KEY',models:[
    'nemotron-3-ultra-550b-a55b-free','muse-ember-1.1-free','xiaomi-mimo-v2.6-pro-free',
    'coding-glm-5.3-free','coding-glm-5.3-flash-free','nemotron-3.5-lightning-free',
    'gemma-4-31b-it-free','gemma-4-26b-a4b-it-free','qwen3.6-plus-preview-free',
    'glm-4.7-flash-free','coding-glm-5.4-free']},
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
  const zeroPromptCompletion = zero(p?.prompt) && zero(p?.completion);
  const zeroInputOutput = zero(p?.input) && zero(p?.output);
  return !!p && (zero(p.request) || zeroPromptCompletion || zeroInputOutput) &&
    Object.values(p).every(zero);
}
export async function freeCatalog(provider, fetchFn=fetch) {
  if (!Object.hasOwn(providers, provider)) return [];
  if (provider === 'zai') {
    // Official text pricing is separate from the authenticated models endpoint.
    const response = await fetchFn('https://docs.z.ai/guides/overview/pricing.md',
      {redirect:'error',signal:AbortSignal.timeout(12000)});
    if (!response.ok) return [];
    const lines = (await response.text()).toLowerCase().split('\n');
    return providers.zai.models.filter(id=>{
      const matches=lines.filter(line=>line.split('|')[1]?.trim()===id);
      if (matches.length!==1) return false;
      const line=matches[0];
      const cells=line.split('|').slice(1,-1).map(s=>s.trim());
      return cells[0]===id && cells.length===5 && cells.slice(1).every(x=>x==='free');
    });
  }
  if (provider === 'aihubmix') {
    const r = await fetchFn(providers.aihubmix.catalog,
      {redirect:'error',signal:AbortSignal.timeout(12000)});
    if (!r.ok) return [];
    const {data} = await r.json();
    if (!Array.isArray(data)) return [];
    return providers.aihubmix.models.filter(id=>{
      if (!id.endsWith('-free')) return false;
      const rows=data.filter(x=>x?.model_id===id);
      return rows.length===1 && rows[0].retire_stage==='active' && zeroPrice(rows[0]);
    });
  }
  const r = await fetchFn(providers[provider].base+'/models',
    {redirect:'error',signal:AbortSignal.timeout(12000)});
  if (!r.ok) return [];
  const {data} = await r.json();
  if (!Array.isArray(data)) return [];
  return providers[provider].models.filter(id=>{
    if (provider === 'openrouter' && !id.endsWith(':free')) return false;
    const rows=data.filter(x=>x.id===id);
    return rows.length===1 && zeroPrice(rows[0]);
  });
}
const positive = n=>Number.isSafeInteger(n) && n>0;
// Qualification probes may use a dedicated allowance before a benchmark exists.
export async function verifiedAccounts(env, now=Date.now()) {
  let profiles;
  try { profiles=JSON.parse(env.OMEGA_FREE_PROVIDER_PROFILES); } catch { return []; }
  if (!profiles || typeof profiles!=='object') return [];
  const accounts=[];
  for (const [provider,spec] of Object.entries(providers)) {
    const p=profiles[provider], key=env[spec.key];
    if (!key || !p || p.paid_tools_disabled!==true || p.paid_fallback_disabled!==true || p.tier!=='free' || p.paid_disabled!==true ||
        p.auto_recharge!==false || p.renewable!==true || !p.account_receipt ||
        p.privacy!==true || p.commercial!==true || typeof p.window!=='string' || !p.window.trim() || !(Date.parse(p.expires)>now) ||
        !(Date.parse(p.reset_at)>=Date.parse(p.expires)) ||
        ![p.remaining_requests,p.remaining_tokens,p.production_requests,p.production_tokens].every(positive) ||
        p.production_requests>=p.remaining_requests || p.production_tokens>=p.remaining_tokens) continue;
    if (provider==='runcrate' && (p.gpu_disabled!==true || p.balance_usd!==0 ||
        !p.weekly_receipt || !p.session_receipt || p.busy_paid_fallback_disabled!==true)) continue;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    if (p.key_sha256!==Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')) continue;
    accounts.push({provider,p});
  }
  return accounts;
}

export async function qualifiedRoutes(env, capability, now=Date.now(), complex=capability!=='arena_specialist_execution') {
  const routes=[];
  for (const {provider,p} of await verifiedAccounts(env,now)) {
    if (p.probe_only || !Array.isArray(p.models)) continue;
    for (const m of p.models) {
      if (!m || (complex ? m.reasoning_class!=='strong' : m.reasoning_class!=='standard')) continue;
      if (!isFreeCandidate(provider,m.id) || m.capability!==capability || !m.benchmark_receipt ||
          m.arabic!==true || m.tools!==true || m.reasoning!==true || !positive(m.context_tokens) ||
          !Number.isFinite(m.delta_vs_primary) || m.delta_vs_primary<0) continue;
      routes.push({provider,id:m.id,score:m.delta_vs_primary,window:p.window,expires:p.expires,
        requests:p.remaining_requests-p.production_requests,
        tokens:p.remaining_tokens-p.production_tokens,context:m.context_tokens});
    }
  }
  return routes.sort((a,b)=>b.score-a.score);
}

export function arenaWorkClass(capability,key) {
  const operation=key.replace(/^arena:/,'');
  if (capability.startsWith('arena_unseen_trial') || /^adapt:(?:CAUSAL|CONF)-/.test(operation)) return 'matched';
  if (capability==='arena_specialist_execution' && !/^(distill|adapt|fractal_prop):/.test(operation)) return 'routine';
  return 'complex';
}

export function parseAdaptiveCooldownSeconds(response, failure, provider, nowMs = Date.now()) {
  const code = String(failure?.code || '');
  const msg = String(failure?.message || '').toLowerCase();
  if (/daily|day|quota|exhaust|credit/i.test(msg)) return 0;
  const retryAfter = response?.headers?.get?.('retry-after');
  if (retryAfter) {
    const trimmed = String(retryAfter).trim();
    const sec = /^\d+$/.test(trimmed) ? Number(trimmed) : Math.ceil((Date.parse(trimmed) - nowMs) / 1000);
    if (Number.isFinite(sec) && sec > 0) return Math.min(86400, Math.max(15, sec));
  }
  if (provider === 'zai' && code === '1305') return 30;
  if (provider === 'orcarouter' && failure?.metadata?.reason === 'err_free_model_rate') return 60;
  if ((provider === 'openrouter' || provider === 'aihubmix') && /rate|rpm|tpm|concurrent|temporar/i.test(msg)) {
    return 60;
  }
  return 0;
}

// The public price list describes prepaid usage, not current shared capacity.
// Never top up, change billing, follow redirects or accept an unpriced receipt.
async function lockedAccount(key,send){
  const read=async path=>{
    const res=await send('https://www.runcrate.ai/api/v1/billing/'+path,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+key}});
    if(!res.ok) throw Error('ACCOUNT_UNAVAILABLE');
    return (await res.json()).data;
  };
  try{
    const [b,a,u]=await Promise.all(['balance','auto-recharge','usage'].map(read));
    if(a.enabled!==false || ![b.creditsBalance,b.activeUsageCost,b.floating_balance_usd,b.burn_usd_per_hour].every(zero)
      || u.total_cost==null || !Number.isFinite(Number(u.total_cost))) return null;
    return String(u.total_cost);
  }catch{return null;}
}

function zeroReceipt(res,body){
  const costs=[res.headers.get('X-LLM-Cost'),body.cost,body.cost_usd,body.usage?.cost,body.usage?.cost_usd]
    .filter(x=>x!=null);
  return costs.length>0 && costs.every(zero);
}

export async function runcratePublicAdmission(db,env,send,capability){
  const key=env.RUNCRATE_API_KEY;
  if(!key || env.P2MEDIA_RUNTIME_ENV!=='production' || env.P2MEDIA_RUNCRATE_PUBLIC_FREE_ONLY!=='true'
    || !['public_youtube_council_decision','live_workday_council','live_workday_task'].includes(capability)) return null;
  const now=Date.now(),model=providers.runcrate.models[0];
  const lock=await db.prepare(`INSERT INTO arena_free_cooldowns(provider,model,cooldown_until_ms,reason)
    SELECT 'runcrate','*',?,'CHECKING_FREE_CAPACITY'
    WHERE EXISTS(SELECT 1 FROM omega_control_state WHERE id='global' AND kill_switch_active=0 AND omega_enabled=1)
    AND EXISTS(SELECT 1 FROM creator_channels WHERE id='tamanina_space' AND auto_pilot_enabled=1)
    ON CONFLICT(provider,model) DO UPDATE SET cooldown_until_ms=excluded.cooldown_until_ms,
    reason=excluded.reason,updated_at=CURRENT_TIMESTAMP WHERE cooldown_until_ms<=?`).bind(now+900000,now).run();
  if(lock.meta?.changes!==1) return null;
  const hold=async(reason,ms=900000)=>{
    await db.prepare("UPDATE arena_free_cooldowns SET reason=?,cooldown_until_ms=? WHERE provider='runcrate' AND model='*' AND cooldown_until_ms=?")
      .bind(reason,Date.now()+ms,now+900000).run();
    return null;
  };
  const catalog=await send(providers.runcrate.base+'/models',{redirect:'error',signal:AbortSignal.timeout(6000)});
  const rows=catalog.ok?(await catalog.json()).data?.filter(x=>x.id===model):[];
  if(rows?.length!==1 || !positive(rows[0].context_length)) return hold('MODEL_UNVERIFIED');
  const start=await lockedAccount(key,send);
  if(start===null) return hold('BILLING_UNVERIFIED');
  const nonce=crypto.randomUUID().slice(0,8);
  const a=Number.parseInt(nonce.slice(0,2),16)+7;
  const res=await send(providers.runcrate.base+'/chat/completions',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model,stream:false,max_tokens:512,response_format:{type:'json_object'},
      messages:[{role:'user',content:'أعد JSON فقط. ضع الرمز '+nonce+' في tag وحاصل ضرب '+a+' في ٣ ناقص ٢ في value وجمع كتاب في word.'}]})});
  const body=await res.json().catch(()=>({}));
  if(res.status===402 || (res.headers.has('X-LLM-Cost')&&!zero(res.headers.get('X-LLM-Cost'))) ||
      [body.cost,body.cost_usd,body.usage?.cost,body.usage?.cost_usd].some(x=>x!=null&&!zero(x))) return hold('FREE_COST_BLOCKED',86400000);
  if(!res.ok){
    const delay=parseAdaptiveCooldownSeconds(res,body.error,'runcrate');
    return hold(body.error?.code==='free_tier_paused'?'FREE_TIER_PAUSED':'FREE_ROUTE_UNAVAILABLE',Math.max(900,delay)*1000);
  }
  let answer;
  try{answer=JSON.parse(body.choices[0].message.content);}catch{return hold('UNVERIFIED_PROBE');}
  if(!zeroReceipt(res,body)||body.model!==model||!body.id||!positive(body.usage?.total_tokens)
    ||body.choices[0].finish_reason!=='stop'||answer?.tag!==nonce||answer.value!==a*3-2||answer.word!=='كتب'
    ||await lockedAccount(key,send)!==start) return hold('UNVERIFIED_PROBE');
  // Single-use admission, not a claim about weekly/session balances.
  return {provider:'runcrate',id:model,context:rows[0].context_length,window:'public:'+nonce,
    requests:1,tokens:rows[0].context_length,expires:new Date(Date.now()+30000).toISOString(),
    prepaidGuard:start,probeTokens:body.usage.total_tokens};
}

export async function freeProviderFallback(db, env, options, writeTrace) {
  const {employeeId,capability,prompt,maxTokens,jsonMode,correlationId,idempotencyKey,fetchImpl}=options;
  const kind=arenaWorkClass(capability,idempotencyKey);
  if (kind==='matched') return null;
  const complex=kind==='complex';
  const production=options.production===true;
  if(production && (env.P2MEDIA_RUNTIME_ENV!=='production' || !prompt?.trim())) return null;
  const routes=(await qualifiedRoutes(env,capability,Date.now(),complex))
    .filter(r=>!production || r.provider==='runcrate');
  if (complex && options.afterDeepSeek) {
    const preferred = r => r.provider === 'runcrate' && r.id === 'zai-org/GLM-5.3';
    routes.sort((a,b) => Number(preferred(b)) - Number(preferred(a)));
  }
  const checkAccount=production && env.P2MEDIA_RUNCRATE_PUBLIC_FREE_ONLY==='true' &&
    env.RUNCRATE_API_KEY && options.afterDeepSeek && !env.OMEGA_FREE_PROVIDER_PROFILES;
  if (!routes.length && !checkAccount) return null;
  const hold=new TextEncoder().encode(prompt).length+maxTokens+256;
  const fetchFn=fetchImpl||fetch, catalogs=new Map();
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_free_usage
    (op TEXT,provider TEXT,model TEXT,period TEXT,tokens INTEGER,state TEXT,receipt TEXT,
     PRIMARY KEY(op,provider,model), UNIQUE(provider,receipt))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_free_cooldowns
    (provider TEXT,model TEXT,cooldown_until_ms INTEGER NOT NULL,reason TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
     PRIMARY KEY(provider,model))`).run();
  if(checkAccount){
    const route=await runcratePublicAdmission(db,env,fetchFn,capability).catch(()=>null);
    if(!route) return null;
    catalogs.set('runcrate',[route.id]);
    routes.push(route);
  }
  for (const {provider,id:model,window,requests,tokens,context,expires,prepaidGuard,probeTokens} of routes) {
    if (hold>context || hold>tokens) continue;
    const nowMs = Date.now();
    const cd = await db.prepare('SELECT cooldown_until_ms FROM arena_free_cooldowns WHERE provider=? AND model=?').bind(provider, model).first().catch(() => null);
    if (cd && Number(cd.cooldown_until_ms) > nowMs) continue;
    if (!catalogs.has(provider)) catalogs.set(provider,await freeCatalog(provider,fetchFn).catch(()=>[]));
    if (!catalogs.get(provider).includes(model) || Date.parse(expires)<=Date.now()) continue;
    // All models share the provider allowance. Uncertain attempts retain their reservation.
    const claim=await db.prepare(`INSERT OR IGNORE INTO arena_free_usage
      SELECT ?,?,?,?,?,'PENDING',NULL
      WHERE EXISTS (SELECT 1 FROM omega_control_state WHERE id='global' AND kill_switch_active=0 AND omega_enabled=1)
      AND EXISTS (SELECT 1 FROM creator_channels WHERE id='tamanina_space' AND auto_pilot_enabled=1)
      AND (SELECT count(*) FROM arena_free_usage WHERE provider=? AND period=?) < ?
      AND (SELECT coalesce(sum(tokens),0) FROM arena_free_usage WHERE provider=? AND period=?) + ? <= ?
      AND NOT EXISTS (SELECT 1 FROM arena_free_usage WHERE provider=? AND period=? AND state='EXHAUSTED')
      AND NOT EXISTS (SELECT 1 FROM arena_free_usage WHERE op=? AND state NOT IN ('REJECTED','EXHAUSTED'))`)
      .bind(idempotencyKey,provider,model,window,hold,provider,window,requests,provider,window,hold,tokens,provider,window,idempotencyKey).run();
    if (claim.meta?.changes!==1) {
      const prior=await db.prepare("SELECT state FROM arena_free_usage WHERE op=? AND state NOT IN ('REJECTED','EXHAUSTED')").bind(idempotencyKey).first();
      if (prior) return {ok:false,status:'FREE_OPERATION_ALREADY_CLAIMED'};
      continue;
    }
    const start=Date.now(),spec=providers[provider],key=env[spec.key];
    if(prepaidGuard!==undefined && await lockedAccount(key,fetchFn)!==prepaidGuard){
      await db.prepare("UPDATE arena_free_usage SET state='REJECTED',tokens=0 WHERE op=? AND provider=? AND model=?").bind(idempotencyKey,provider,model).run();
      return null;
    }
    const response=await fetchFn(spec.base+'/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
        ...(provider==='orcarouter'?{'X-OrcaRouter-Include-Cost':'true'}:{}),
        ...(provider==='openrouter'?{'X-Title':'P2Media-OMEGA-Arena'}:{})},
      body:JSON.stringify({model,stream:false,max_tokens:maxTokens,messages:[{role:'user',content:prompt}],
        ...(provider==='openrouter'?{provider:{allow_fallbacks:false,data_collection:'deny',require_parameters:true},usage:{include:true}}:{}),
        ...(jsonMode?{response_format:{type:'json_object'}}:{})}),
    });
    if(response.status===402 || (response.headers.has('X-LLM-Cost') && !zero(response.headers.get('X-LLM-Cost'))))
      throw new Error('FREE_COST_BLOCKED');
    const failure=[400,429,503].includes(response.status)
      ? (await response.clone().json().catch(()=>null))?.error : null;
    const reason=provider==='orcarouter' ? failure?.metadata?.reason : null;
    const paused=provider==='runcrate' && response.status===503 && failure?.code==='free_tier_paused';
    if (paused || (production && response.status===503) || response.status===429 || (response.status===400 && reason==='err_free_prompt_cap')) {
      const adaptiveSec = !paused ? parseAdaptiveCooldownSeconds(response, failure, provider, Date.now()) : 0;
      const transientRate = response.status === 429 && adaptiveSec > 0 && adaptiveSec <= 300
        && (reason === 'err_free_model_rate' || (provider === 'zai' && String(failure?.code) === '1305') || provider === 'openrouter' || provider === 'aihubmix');
      const exhausted = paused || (response.status === 429 && !transientRate);
      if (transientRate) {
        await db.prepare(`INSERT OR REPLACE INTO arena_free_cooldowns(provider,model,cooldown_until_ms,reason,updated_at)
          VALUES(?,?,?,?,CURRENT_TIMESTAMP)`)
          .bind(provider, model, Date.now() + adaptiveSec * 1000, String(reason || failure?.code || 'RATE_LIMIT')).run().catch(() => {});
      }
      if (exhausted || ['err_free_access_denied','err_free_prompt_cap'].includes(reason)) {
        catalogs.set(provider,[]);
      }
      await db.prepare("UPDATE arena_free_usage SET state=?,tokens=0 WHERE op=? AND provider=? AND model=?")
        .bind(exhausted?'EXHAUSTED':'REJECTED',idempotencyKey,provider,model).run();
      continue;
    }
    if (!response.ok) throw new Error('INFERENCE_OUTCOME_UNVERIFIED');
    const r=await response.json(),u=r.usage,text=r.choices?.[0]?.message?.content;
    if(prepaidGuard!==undefined && (!zeroReceipt(response,r) || await lockedAccount(key,fetchFn)!==prepaidGuard))
      throw Error('FREE_COST_UNCONFIRMED');
    const prices=[r.cost,r.cost_usd,u?.cost,u?.cost_usd].filter(v=>v!==undefined);
    if (provider==='orcarouter' && !zero(u?.cost_usd)) throw new Error('ORCA_COST_UNCONFIRMED');
    if (provider==='orcarouter' && response.headers.get('x-orca-zdr')!=='active') throw new Error('PRIVACY_UNVERIFIED');
    const normModel = (s) => String(s || '').toLowerCase().replace(/^[^/]+\//, '').replace(/(?::free|-free)$/, '');
    const modelMatch = r.model === model
      || ((provider === 'aihubmix' || provider === 'orcarouter') && typeof r.model === 'string' && normModel(r.model) === normModel(model));
    if (u?.total_tokens>hold || !modelMatch || typeof r.id!=='string' || !/^[\w.:-]{1,128}$/.test(r.id) || r.id===key ||
        typeof text!=='string' || !text.trim() || text.includes(key) || r.choices[0].finish_reason!=='stop' ||
        ![u?.prompt_tokens,u?.completion_tokens,u?.total_tokens].every(positive) ||
        u.total_tokens!==u.prompt_tokens+u.completion_tokens || !prices.every(zero)) throw new Error('RECEIPT_INVALID');
    const usage={...(probeTokens?{admission_tokens:probeTokens}:{}),input_tokens:u.prompt_tokens,output_tokens:u.completion_tokens,total_tokens:u.total_tokens,
      cost_usd:0,cost_evidence_source:prices.length?'ZERO_PRICE_AND_RECEIPT':'ZERO_PRICE_AND_FREE_ONLY_ACCOUNT'};
    const settled=await db.prepare("UPDATE arena_free_usage SET state='RETURNED',tokens=?,receipt=? WHERE op=? AND provider=? AND model=? AND state='PENDING'")
      .bind(u.total_tokens,r.id,idempotencyKey,provider,model).run();
    if (settled.meta?.changes!==1) throw new Error('FREE_USAGE_UNVERIFIED');
    const trace_id=await writeTrace(db,{executionId:'OMG-TRC-'+crypto.randomUUID(),employeeId,
      channelId:'tamanina_space',capability,provider,model,responseId:r.id,latencyMs:Date.now()-start,
      usage,failoverTriggered:complex,geminiSkippedCooldown:false,provenanceClass:production?'PARTIAL_OMEGA':complex?'QUALIFIED_FALLBACK':'QUALIFIED_STANDARD',
      operatingMode:production?options.operatingMode:'preview',correlationId,executed:true,llmCalls:probeTokens?2:1});
    if (!trace_id) throw new Error('FREE_TRACE_UNVERIFIED');
    if(prepaidGuard!==undefined)
      await db.prepare("DELETE FROM arena_free_cooldowns WHERE provider='runcrate' AND model='*' AND reason='CHECKING_FREE_CAPACITY'").run();
    return {ok:true,text,provider,model,trace_id,llm_calls:probeTokens?2:1,...(production?{failover_triggered:true,status:'RUNCRATE_FREE_RETURNED'}:{}),
      provider_response:{provider,model,response_id:r.id,provider_returned:true,usage}};
  }
  return null;
}
