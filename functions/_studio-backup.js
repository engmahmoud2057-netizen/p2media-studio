import {executeProductionInteractiveWorkersAi,getQualifiedWorkersAiModels,WORKERS_AI_PRODUCTION_RESERVE_NEURONS} from './_omega-workers-ai.js';
import {requestContext,receipt} from './_studio-transport.js';

export function backupTarget(status,qualified,afterGptTimeout=false) {
  if (![429,503,"SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED","SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED"].includes(status)) return null;
  if(afterGptTimeout && status!=='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED') return null;
  const target=afterGptTimeout?'@cf/google/gemma-4-26b-a4b-it':'@cf/openai/gpt-oss-120b';
  return qualified.find(x=>x.model===target && x.cost_usd===0 && x.qualified)?.model||null;
}
export async function protectedBackup(env,status,options) {
  const ctx=requestContext();
  if (!ctx || ctx.blocked.size || ctx.count>=40 || !env.AI || !env.ARENA_DB || env.ARENA_DB===env.DB) return null;
  const model=backupTarget(status,await getQualifiedWorkersAiModels(env.ARENA_DB),options.afterGptTimeout);
  const independent=options.independentText===true && status==='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED';
  if(!model || Date.now()-ctx.start>(independent?40000:72000)) return null;
  const control=await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
  if(control?.kill_switch_active!==0) return null;
  const start=Date.now(),pos=++ctx.count;
  let result;
  try {
    result=await executeProductionInteractiveWorkersAi(env.DB,env,{...options,
      deadline:Math.min(ctx.start+93000,Date.now()+(independent?70000:30000)),
      preferredModels:[model],protectedNeurons:WORKERS_AI_PRODUCTION_RESERVE_NEURONS+1900});
    return result?.ok && result.model===model && result.provider_response.usage.cost_usd===0 ? result : null;
  } finally {
    await receipt(ctx,pos,'cloudflare_workers_ai',model,null,Date.now()-start,
      result?.ok?null:'BACKUP_UNAVAILABLE',result?.ok?'FREE_LEDGER':'COST_UNREPORTED',result?.ok?'RESERVED_AND_RECONCILED':'UNVERIFIED');
  }
}
