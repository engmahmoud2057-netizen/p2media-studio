import {command} from './_astra-command.js';
import {measuredRequest} from './_studio-transport.js';
import { hydrateEnvConfig } from './_omega-env-config.js';

export async function onRequest(context) {
  const hydrated = hydrateEnvConfig(context.env);
  if (hydrated !== context.env) {
    try {
      context.env = hydrated;
    } catch {
      // Host context.env is read-only; route handlers also call hydrateEnvConfig when needed.
    }
  }
  const req=context.request;
  const url=new URL(req.url);
  // The old root dashboard was removed; keep the query string for OAuth results and bookmarks.
  if(url.pathname==='/'&&['GET','HEAD'].includes(req.method)){
    return new Response(null,{status:302,headers:{Location:'/astra/'+url.search,'Cache-Control':'no-store'}});
  }
  let isAstra=req.headers.get('x-astra')==='1';
  if(req.method==='POST' && req.headers.has('x-p2media-dashboard') && !isAstra){
    const ref=req.headers.get('referer')||'';
    isAstra=ref.startsWith(url.origin+'/astra/');
    if(!isAstra && ['/api/channels','/api/meeting','/api/episodes','/api/omega-control'].includes(url.pathname)){
      const body=await req.clone().json().catch(()=>null);
      isAstra=Boolean(body?.tenant_id && body?.business_id && body?.idempotency_key);
    }
  }
  if(req.method==='POST' && isAstra){
    return measuredRequest(hydrated,()=>command(req,hydrated,r=>context.next(r)).catch(()=>Response.json({code:'UNVERIFIED'},{status:503})));
  }
  return measuredRequest(hydrated,()=>context.next());
}
