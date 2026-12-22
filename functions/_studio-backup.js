import {executeProductionInteractiveWorkersAi,getQualifiedWorkersAiModels,WORKERS_AI_PRODUCTION_RESERVE_NEURONS} from './_omega-workers-ai.js';
import {requestContext,receipt} from './_studio-transport.js';

const BACKUP_ELIGIBLE_STATUSES = new Set([
  429, 503, 504,
  'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED',
  'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED',
  'GEMINI_NETWORK_OR_TIMEOUT',
  'GEMINI_OUTCOME_UNCERTAIN',
  'GEMINI_RECEIPT_UNVERIFIED',
  'GEMINI_ALL_MODELS_FAILED',
  'GEMINI_HTTP_429', 'GEMINI_HTTP_503', 'GEMINI_HTTP_504',
  'GEMINI_COOLDOWN_ACTIVE',
  'DUAL_PROVIDERS_UNAVAILABLE',
  'SANDBASE_SHARED_FREE_POOL_COOLDOWN',
  'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
  'SANDBASE_HTTP_429', 'SANDBASE_HTTP_503', 'SANDBASE_HTTP_504',
  'SANDBASE_REQUEST_ERROR', 'DEEPSEEK_NETWORK_OR_TIMEOUT',
  'SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED',
]);

export function backupTarget(status,qualified,afterGptTimeout=false) {
  if (!BACKUP_ELIGIBLE_STATUSES.has(status)) return null;
  if(afterGptTimeout && status!=='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED') return null;
  const target=afterGptTimeout?'@cf/google/gemma-4-26b-a4b-it':'@cf/openai/gpt-oss-120b';
  return qualified.find(x=>x.model===target && x.cost_usd===0 && x.qualified)?.model||null;
}
const STUDIO_RELEASE_BACKUP_STATUSES = new Set([
  429, 503, 504,
  'SANDBASE_HTTP_429', 'SANDBASE_HTTP_503', 'SANDBASE_HTTP_504',
  'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED',
  'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED',
  'SANDBASE_REQUEST_ERROR', 'DEEPSEEK_NETWORK_OR_TIMEOUT',
  'LLM_CALL_TIMEOUT', 'TIMEOUT_OR_ABORT', 'SANDBASE_COOLDOWN_FAST_FAILOVER',
  'GEMINI_VISION_SOFT_RESERVE_PROTECTED', 'GEMINI_UNAVAILABLE',
  'GEMINI_HTTP_429', 'GEMINI_HTTP_503', 'DEEPSEEK_FAILED_ESCALATE_GEMINI',
]);
export function studioReleaseBackupTargets(status, qualified, options = {}) {
  if (!STUDIO_RELEASE_BACKUP_STATUSES.has(status) || !Array.isArray(qualified)) return [];
  // Heavy writer (3072 tok): GPT-OSS 120B first (completed in 26.8s vs Gemma 4 >31s timeout live).
  // Light review (<=2048 tok): Gemma 4 26B first (~4x fewer free neurons: 48.92 vs ~195).
  const heavyWriter = Number(options?.maxTokens || 0) >= 3072;
  const order = heavyWriter
    ? ['@cf/openai/gpt-oss-120b', '@cf/google/gemma-4-26b-a4b-it']
    : ['@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b'];
  return order.filter((m) => qualified.some((x) => x?.model === m && x.cost_usd === 0 && x.qualified));
}
export async function protectedBackup(env,status,options) {
  const ctx=requestContext();
  if (!ctx || ctx.blocked.size || ctx.count>=40 || !env.AI || !env.ARENA_DB || env.ARENA_DB===env.DB) return null;
  const qualified = await getQualifiedWorkersAiModels(env.ARENA_DB);
  const studioCascade = options.useStudioReleaseCascade === true;
  const models = studioCascade
    ? studioReleaseBackupTargets(status, qualified, options)
    : [backupTarget(status, qualified, options.afterGptTimeout)].filter(Boolean);
  const independent=options.independentText===true && status==='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED';
  const maxElapsed = independent ? 40000 : (studioCascade ? 88000 : 72000);
  if(!models.length || Date.now()-ctx.start>maxElapsed) return null;
  const control=await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
  if(control?.kill_switch_active!==0) return null;
  for (const model of models) {
    const remaining = ctx.start + 100000 - Date.now();
    if (remaining < 8000) break;
    const start=Date.now(),pos=++ctx.count;
    let result;
    try {
      result=await executeProductionInteractiveWorkersAi(env.DB,env,{...options,
        deadline:Math.min(ctx.start+100000,Date.now()+(independent?70000:studioCascade?Math.min(45000,remaining):30000)),
        preferredModels:[model],protectedNeurons:500,allowWorkdayOutCap:true});
      if (result?.ok && result.model===model && result.provider_response.usage.cost_usd===0) return result;
      if (result?.reconcile_before_retry && !studioCascade) return null;
    } finally {
      await receipt(ctx,pos,'cloudflare_workers_ai',model,null,Date.now()-start,
        result?.ok?null:'BACKUP_UNAVAILABLE',result?.ok?'FREE_LEDGER':'COST_UNREPORTED',result?.ok?'RESERVED_AND_RECONCILED':'UNVERIFIED');
    }
  }
  return null;
}
