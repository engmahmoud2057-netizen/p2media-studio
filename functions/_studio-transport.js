import {AsyncLocalStorage} from 'node:async_hooks';
const contexts=new AsyncLocalStorage();
export const requestContext=()=>contexts.getStore();
export function measuredRequest(env,fn) {
  if (env.P2MEDIA_RUNTIME_ENV!=='production'||!env.DB) return fn();
  return contexts.run({env,id:crypto.randomUUID(),count:0,start:Date.now(),blocked:new Set()},fn);
}
export function freeRoute(url,model,env) {
  const {origin,pathname}=new URL(url);
  if (origin==='https://api.sandbase.ai') return pathname==='/v1/chat/completions' && model==='deepseek/deepseek-v4.1-flash:free';
  if (origin!=='https://generativelanguage.googleapis.com' || env.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER!=='true') return false;
  if (pathname==='/v1beta/interactions') return model==='gemini-3.8-flash-tts';
  return /^\/v1beta\/models\/gemini-3\.(?:[678]-flash|8-flash-tts):generateContent$/.test(pathname);
}
export async function receipt(ctx,position,provider,model,status,ms,error,cost,quota) {
  await ctx.env.DB.prepare(`INSERT INTO studio_transport_receipts
    (id,request_id,position,provider,model,http_status,elapsed_ms,error_code,cost_status,quota_status)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(),ctx.id,position,provider,model||null,status??null,
      ms,error||null,cost||'COST_UNREPORTED',quota||null).run();
}
export async function recordAuthorizedTransportReceipt({
  provider,
  model = null,
  status = null,
  elapsedMs = 0,
  error = null,
  cost = 'COST_UNREPORTED',
  quota = null,
} = {}) {
  const ctx = requestContext();
  if (!ctx?.env?.DB) return { recorded: false, reason: 'NO_REQUEST_CONTEXT' };
  const pos = ++ctx.count;
  const safeModel = typeof model === 'string' && /^[a-z0-9_.:/-]{1,80}$/i.test(model) ? model : null;
  try {
    await receipt(ctx, pos, String(provider || 'authorized'), safeModel, status, Math.max(0, Number(elapsedMs) || 0), error, cost, quota);
    return { recorded: true, position: pos };
  } catch (err) {
    return { recorded: false, reason: 'TRANSPORT_RECEIPT_WRITE_FAILED', detail: String(err?.message || err).slice(0, 120) };
  }
}
export async function outbound(input,init={}) {
  const ctx=requestContext();
  if(!ctx) return globalThis.fetch(input,init);
  const u=new URL(input.url||input);
  const pos=++ctx.count;
  if(pos>40) throw Error('SUBREQUEST_BUDGET');
  const host=u.hostname;
  const provider=host==='api.sandbase.ai'?'sandbase':host==='generativelanguage.googleapis.com'?'gemini':
    /youtube/.test(host+u.pathname)?'youtube':host==='oauth2.googleapis.com'?'google_oauth':null;
  const llm=/\/(chat\/completions|responses|completions)$|:generateContent$/.test(u.pathname)
    || (['gemini','sandbase'].includes(provider) && (init.method||input.method||'GET')!=='GET');
  if(!llm&&!provider) return globalThis.fetch(input,init);
  let model=llm?u.pathname.match(/models\/([^:]+):/)?.[1]:null;
  if(llm&&!model) try {model=JSON.parse(init.body).model;} catch {}
  const start=Date.now();
  let response,error,cost,quota;
  try {
    if(ctx.blocked.has(host)||llm&&!freeRoute(u,model,ctx.env)) throw Error('BILLING_BLOCKED');
    const params={...init,redirect:'manual'};
    if(llm) {
      const left=104000-(Date.now()-ctx.start);
      if(left<3000) throw Error('LLM_CALL_TIMEOUT');
      const deadline=AbortSignal.timeout(Math.min(95000,left));
      if (init.signal) {
        const ctrl=new AbortController();
        for(const s of [deadline,init.signal]) {
          if(s.aborted) ctrl.abort();
          else s.addEventListener('abort',()=>ctrl.abort(),{once:true});
        }
        params.signal=ctrl.signal;
      } else params.signal=deadline;
    }
    response=await globalThis.fetch(input,params);
    if(response.status===402) ctx.blocked.add(host);
    if(!response.ok) error='HTTP_'+response.status;
    quota=response.status===429?'RATE_LIMITED':response.status===402?'BILLING_BLOCKED':response.ok?'ACCEPTED':'UNVERIFIED';
    if(llm&&response.ok&&provider==='sandbase') {
      const usage=(await response.clone().json().catch(()=>null))?.usage;
      const costs=[usage?.cost_usd,usage?.cost].filter(v=>v!=null);
      if(costs.some(v=>!/^0(?:\.0+)?$/.test(String(v)))) {ctx.blocked.add(host);throw Error('BILLING_BLOCKED');}
      if(costs.length) cost='REPORTED_ZERO';
    }
    return response;
  } catch(e) {
    error=['BILLING_BLOCKED','LLM_CALL_TIMEOUT'].includes(e.message)?e.message:
      /Timeout|Abort/.test(e.name)?'TIMEOUT_OR_ABORT':'TRANSPORT_ERROR';
    throw e;
  } finally {
    await receipt(ctx,pos,provider||'unapproved',typeof model==='string'&&/^[a-z0-9_.:/-]{1,80}$/i.test(model)?model:null,
      response?.status,Date.now()-start,error,cost,quota);
  }
}
