/**
 * P2Media Clean Architecture — Provider Runtime Qualification & Backoff Helpers (Infrastructure)
 * ==============================================================================================
 * Houses runtime helpers that depend on cognitive policy, Cairo clock, or requestContext.
 */

import { requestContext } from "../../_studio-transport.js";
import { cairoNow } from "../../_creator-core.js";
import {
  APPROVED_GEMINI_CASCADE,
  isCognitivePolicyEnforced,
  resolveInstitutionGeminiCascade,
} from "../../_omega-cognitive-policy.js";

export const QUALIFIED_FREE_GEMINI_FLASH_MODELS = Object.freeze([
  ...APPROVED_GEMINI_CASCADE,
  'gemini-3-flash-preview',
  'gemini-3.5-flash',
  'gemini-2.5-flash',
]);

export function parseQualifiedGeminiModels(env = {}, primaryModel = '') {
  const policyEnforced = isCognitivePolicyEnforced(env);
  const primary = String(primaryModel || env?.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL || '').trim();
  const extras = String(env?.P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => /^gemini-[a-z0-9.-]+$/.test(m) && QUALIFIED_FREE_GEMINI_FLASH_MODELS.includes(m));
  if (policyEnforced) {
    return resolveInstitutionGeminiCascade(env, [primary, ...extras].filter(Boolean), { enforceProductionWhitelist: true });
  }
  const combined = [...new Set([primary, ...extras].filter((m) => /^gemini-[a-z0-9.-]+$/.test(m)))];
  return combined.length ? combined : [];
}

export const cairoDateMismatch = date => cairoNow().date !== date;

// One reservation, admission check, settlement and trace per actual request.
// Never replay a timeout, unknown receipt, 400, or failed settlement.
export async function withSandBaseBackoff(run, onBusy, wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)), hasSpare=false, { maxAttempts = null, minRemainingMsForRetry = 0 } = {}) {
  let calls=0;
  const defaultLast=hasSpare ? 3 : 2;
  const last=Number.isInteger(maxAttempts) && maxAttempts >= 1 ? Math.min(defaultLast, maxAttempts - 1) : defaultLast;
  let primaryBusy;
  for(let n=0;n<=last;n++) {
    const backup=n===3;
    const result=await run(n,backup);
    if(!result) return null;
    calls+=result.llm_calls || 0;
    const failure=result.deepseek_failure;
    const outcome={...result,llm_calls:result.llm_calls==null?null:calls,
      ...(backup ? {backup_attempted:true} : {})};
    // A rejected spare must not replace a recoverable primary outage with
    // a terminal worker failure. Ambiguous outcomes stay fenced.
    if(backup && !result.ok && !result.provider_response && !failure?.rejected_provider_receipt
        && !failure?.reconcile_before_retry && result.status==='DUAL_PROVIDERS_UNAVAILABLE'
        && ([401,402,403].includes(failure?.status) || (result.llm_calls===0 && failure?.availability))) {
      await onBusy(true);
      return {...primaryBusy,llm_calls:calls,backup_attempted:true,
        backup_rejection:failure.status?'SANDBASE_HTTP_'+failure.status:'BACKUP_PREFLIGHT_FAILED'};
    }
    if(result.ok || failure?.status!==503 || failure.error_code!=='SANDBASE_HTTP_503'
        || result.status!=='DUAL_PROVIDERS_UNAVAILABLE' || failure.rejected_provider_receipt
        || failure.reconcile_before_retry || result.provider_response)
      return outcome;
    if(!backup) primaryBusy=result;
    const liveCtx = requestContext();
    const lowBudget = Boolean(
      minRemainingMsForRetry > 0
      && liveCtx
      && (104000 - (Date.now() - liveCtx.start)) < minRemainingMsForRetry
    );
    const isFinal = n===last || lowBudget;
    await onBusy(isFinal);
    if(isFinal) return outcome;
    if(failure.retry_after_ms>5000) return outcome;
    await wait(Math.max(failure.retry_after_ms||0,600*2**n+Math.floor(Math.random()*300)));
  }
}
