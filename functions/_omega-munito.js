// Public Arena only. The key is never a qualification or a budget.
// Evidence must come from an independent account/quality check, never request data.
export const MUNITO_LIMITS = Object.freeze({
  'deepseek-ai/deepseek-v4.1-flash-1017': 2000000,
  'zai-org/glm-5.3-flash': 2000000,
  'qwen/qwen4-35b-a3b': 4000000,
});

export async function qualifiedRoutes(env, capability, now = Date.now()) {
  if (!env.MUNITO_API_KEY || !env.MUNITO_VERIFIED_PROFILE) return [];
  let profile;
  try { profile = JSON.parse(env.MUNITO_VERIFIED_PROFILE); } catch { return []; }
  const today = new Date(now).toISOString().slice(0,10);
  if (profile?.day !== today || profile.tier !== 'free' || profile.paid_disabled !== true ||
      !(Date.parse(profile.expires) > now) || !profile.account_receipt ||
      profile.privacy !== true || profile.commercial !== true || !Array.isArray(profile.models)) return [];
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.MUNITO_API_KEY));
  if (profile.key_sha256 !== Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')) return [];
  return profile.models.filter(m => m && Object.hasOwn(MUNITO_LIMITS,m.id) &&
    m.capability === capability && m.benchmark_receipt && m.arabic === true && m.tools === true &&
    m.reasoning === true && Number.isFinite(m.delta_vs_primary) && m.delta_vs_primary >= 0 &&
    Number.isSafeInteger(m.arena_tokens) && m.arena_tokens > 0 &&
    Number.isSafeInteger(m.production_tokens) && m.production_tokens > 0 &&
    m.arena_tokens + m.production_tokens <= MUNITO_LIMITS[m.id])
    .sort((a,b)=>b.delta_vs_primary-a.delta_vs_primary);
}

export async function munitoFallback(db, env, options, writeTrace) {
  const { employeeId, capability, prompt, maxTokens, jsonMode, correlationId, idempotencyKey, fetchImpl } = options;
  // An experimental block must never change model on exhaustion.
  if (capability.startsWith('arena_unseen_trial')) return null;
  const routes = await qualifiedRoutes(env, capability);
  if (!routes.length) return null;
  const day = new Date().toISOString().slice(0,10);
  const hold = new TextEncoder().encode(prompt).length + maxTokens + 256;
  await db.prepare(`CREATE TABLE IF NOT EXISTS arena_munito_usage
    (op TEXT, model TEXT, day TEXT, tokens INTEGER, state TEXT, receipt TEXT UNIQUE,
     PRIMARY KEY(op,model))`).run();
  for (const {id:model,arena_tokens} of routes) {
    const claim = await db.prepare(`INSERT OR IGNORE INTO arena_munito_usage
      SELECT ?,?,?,?,'PENDING',NULL WHERE date('now')=?
      AND EXISTS (SELECT 1 FROM omega_control_state WHERE id='global' AND kill_switch_active=0 AND omega_enabled=1)
      AND (SELECT coalesce(sum(tokens),0) FROM arena_munito_usage WHERE day=? AND model=?) + ? <= ?
      AND NOT EXISTS (SELECT 1 FROM arena_munito_usage WHERE op=? AND state!='REJECTED')`)
      .bind(idempotencyKey,model,day,hold,day,day,model,hold,arena_tokens,idempotencyKey).run();
    if (claim.meta?.changes !== 1) continue;
    const start = Date.now();
    const response = await (fetchImpl || fetch)('https://api.munito.ai/inference/v1/chat/completions',{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(90000),
      headers:{Authorization:'Bearer '+env.MUNITO_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model,store:false,stream:false,max_tokens:maxTokens,
        messages:[{role:'user',content:prompt}],...(jsonMode ? {response_format:{type:'json_object'}} : {})}),
    });
    if (response.status === 429) {
      await db.prepare("UPDATE arena_munito_usage SET state='REJECTED', tokens=0 WHERE op=? AND model=?")
        .bind(idempotencyKey,model).run();
      continue;
    }
    if (!response.ok) throw new Error('MUNITO_UNVERIFIED');
    const r = await response.json();
    const u = r.usage;
    const text = r.choices?.[0]?.message?.content;
    if (r.model !== model || !/^[\w.:-]{1,128}$/.test(r.id || '') || r.id === env.MUNITO_API_KEY ||
        typeof text !== 'string' || !text.trim() || r.choices[0].finish_reason !== 'stop' ||
        ![u?.prompt_tokens,u?.completion_tokens,u?.total_tokens].every(n=>Number.isSafeInteger(n) && n>=0) ||
        u.total_tokens !== u.prompt_tokens + u.completion_tokens || !u.total_tokens ||
        (u.cost ?? 0) !== 0 || (u.cost_usd ?? 0) !== 0) throw new Error('MUNITO_RECEIPT_INVALID');
    const usage = {input_tokens:u.prompt_tokens,output_tokens:u.completion_tokens,total_tokens:u.total_tokens,
      cost_usd:0,cost_evidence_source:'VERIFIED_FREE_ONLY_ACCOUNT'};
    const provider = 'munito';
    await db.prepare("UPDATE arena_munito_usage SET state='RETURNED',tokens=?,receipt=? WHERE op=? AND model=?")
      .bind(u.total_tokens,r.id,idempotencyKey,model).run();
    const trace_id = await writeTrace(db,{executionId:'OMG-TRC-'+crypto.randomUUID(),employeeId,
      channelId:'tamanina_space',capability,provider,model,responseId:r.id,latencyMs:Date.now()-start,
      usage,failoverTriggered:true,geminiSkippedCooldown:false,provenanceClass:'QUALIFIED_FALLBACK',
      operatingMode:'preview',correlationId,executed:true,llmCalls:1});
    if (!trace_id) throw new Error('MUNITO_TRACE_UNVERIFIED');
    return {ok:true,text,provider,model,trace_id,llm_calls:1,
      provider_response:{provider,model,response_id:r.id,provider_returned:true,usage}};
  }
  return null;
}
