/**
 * P2Media Clean Architecture — Public Workday Pure Domain Policies
 * =================================================================
 * 100% pure zero-I/O domain rules: artifact sanitization, failure classification,
 * transitive dependency closure, peer context assembly, followup verdicts, and metrics.
 */

import { WORKDAY_TASK_CONTRACT, sanitizeArtifactR003 } from "../../_r003-validation-contracts.js";
import { compactWorkdayPeerIfCritical } from "../../_r003-handoff-bridge.js";
import { containsCredentialPattern } from "../security/credential-policy.js";

export const safeText = (text,max) => typeof text === 'string' && text.trim().length > 0 && text.length <= max
  && !containsCredentialPattern(text) && !/https?:\/\//i.test(text);


export function sanitizeWorkdayArtifactText(rawText, { maxChars = 16384 } = {}) {
  if (typeof rawText === 'string' && containsCredentialPattern(rawText)) {
    return { safe: false, reason: 'CREDENTIAL_PATTERN_DETECTED', text: '', urls_redacted: 0 };
  }
  const r = sanitizeArtifactR003(rawText, { softMaxChars: maxChars });
  return {
    safe: r.safe,
    reason: r.reason,
    text: r.text,
    urls_redacted: r.urls_redacted,
    ...(r.over_soft_limit ? { over_soft_limit: true, advisories: r.advisories } : {}),
  };
}

export function classifyWorkdayArtifactFailure({
  readRequest = null,
  selectedEvidence = null,
  nestedRead = false,
  validReview = true,
  receipt = null,
  councilResponseId = null,
  duplicateHistoryReceipt = false,
  sanitized = null,
} = {}) {
  if (readRequest && !selectedEvidence) return 'UNVERIFIED_TOOL_REQUEST';
  if (nestedRead) return 'NESTED_TOOL_REQUEST';
  if (!receipt) return 'MISSING_RECEIPT';
  if (councilResponseId && receipt.response_id === councilResponseId) return 'DUPLICATE_COUNCIL_RECEIPT';
  if (duplicateHistoryReceipt) return 'DUPLICATE_HISTORY_RECEIPT';
  if (!validReview) return 'INVALID_REVIEW_JSON';
  if (sanitized && !sanitized.safe) return sanitized.reason || 'UNSAFE_TEXT';
  return 'UNSAFE_TEXT';
}


export const stageKey=(date,live=false,channelId='tamanina_space')=>live ? `founder-live-workday:${channelId}:${date}` : `founder-public-workday:${channelId}:${date}`;
export const savedOnce = row => row?.success === true && Number(row.meta?.changes) === 1;


export const validDependencies = (ordinals, before) => ordinals === undefined || ordinals === null || (
  Array.isArray(ordinals) && new Set(ordinals).size === ordinals.length
  && ordinals.every(n => Number.isSafeInteger(n) && n > 0 && n < before)
);


export const MANDATORY_WORKDAY_ROLES = new Set(['AGT-01', 'AGT-04', 'AGT-07', 'AGT-11', 'AGT-13']);
export const SCRIPT_CONSUMER_ROLES = new Set(['AGT-01', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-11', 'AGT-13', 'AGT-15']);


export function extractVerifiedCouncilMetrics(decision = {}) {
  const src = decision?.source;
  const ctx = decision?.council_context;
  const out = {};
  if (src && typeof src === 'object') {
    for (const k of ['views', 'engagedViews', 'avg_pct_viewed', 'ctr_percent']) {
      if (src[k] !== null && src[k] !== undefined && Number.isFinite(Number(src[k]))) out[k] = Number(src[k]);
    }
    if (src.comments !== null && src.comments !== undefined && Number.isSafeInteger(Number(src.comments)) && Number(src.comments) >= 0) {
      out.comments = Number(src.comments);
    }
  }
  if (ctx && typeof ctx === 'object') {
    const cleanTrend = (s) => String(s || '').replace(/https?:\/\/\S+/gi, '').replace(/[\r\n<>]+/g, ' ').trim().slice(0, 90);
    const q = Array.isArray(ctx.egyptTrendQueries) ? ctx.egyptTrendQueries.map(cleanTrend).filter(Boolean).slice(0, 6) : [];
    const t = Array.isArray(ctx.egyptTrendTitles) ? ctx.egyptTrendTitles.map(cleanTrend).filter(Boolean).slice(0, 4) : [];
    if (q.length) out.egypt_trends_queries = q;
    if (t.length) out.egypt_youtube_titles = t;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Deterministic Plan Sanitizer for CEO `follow_ups` (`sanitizeWorkdayFollowUpDependencies`, $0.00):
 *   1. Auto-remaps 1-based relative follow-up indices (`depends_on: [1, 2]` emitted at `reviewOrdinal = 13`
 *      intending follow-ups #1 & #2 -> `[14, 15]`) whenever all non-empty `depends_on` entries in `actions`
 *      strictly reference earlier follow-up positions (`1 <= d <= actionIndex`) and point to either failed
 *      tasks, non-mandatory exploratory tasks, or early ordinals far below a late review (`reviewOrdinal >= 5`).
 *   2. Drops already-failed/unverified NON-mandatory exploratory ordinals (`!MANDATORY_WORKDAY_ROLES`, e.g. `AGT-02`)
 *      from `follow_ups[].depends_on` so corrective `AGT-07` / `AGT-04` gates never deadlock on `BLOCKED_ON_UPSTREAM_DEPENDENCY`
 *      for an optional exploratory task that already finished failing before the CEO's review.
 */

export function sanitizeWorkdayFollowUpDependencies(actions = [], reviewOrdinal = 0, history = []) {
  if (!Array.isArray(actions) || actions.length === 0 || !Number.isSafeInteger(reviewOrdinal) || reviewOrdinal < 1) {
    return Array.isArray(actions) ? actions : [];
  }
  const byOrdinal = new Map();
  for (let i = 0; i < (Array.isArray(history) ? history.length : 0); i += 1) {
    const entry = history[i];
    const ord = Number.isSafeInteger(entry?.job?.ordinal) ? entry.job.ordinal : (i + 1);
    byOrdinal.set(ord, entry);
  }
  const actionsWithDeps = actions
    .map((a, idx) => ({ a, idx, deps: Array.isArray(a?.depends_on) ? a.depends_on : [] }))
    .filter((x) => x.deps.length > 0);
  const allRelativeToFollowUpBatch = actionsWithDeps.length > 0
    && actionsWithDeps.every(({ idx, deps }) => idx > 0 && deps.every((d) => Number.isSafeInteger(d) && d >= 1 && d <= idx))
    && (
      reviewOrdinal >= 5
      || actionsWithDeps.some(({ deps }) => deps.some((d) => {
        const target = byOrdinal.get(d);
        return Boolean(target?.worker_failure) || !MANDATORY_WORKDAY_ROLES.has(target?.job?.owner_role_id || '');
      }))
    );

  return actions.map((action, idx) => {
    if (!action || typeof action !== 'object' || !Array.isArray(action.depends_on)) return action;
    const maxAllowed = reviewOrdinal + idx + 1;
    let mapped = action.depends_on.map((d) => (
      allRelativeToFollowUpBatch && Number.isSafeInteger(d) && d >= 1 && d <= idx
        ? reviewOrdinal + d
        : d
    ));
    mapped = [...new Set(mapped)].filter((d) => {
      if (!Number.isSafeInteger(d) || d <= 0 || d >= maxAllowed) return true; // leave invalid numbers for validDependencies to reject
      if (d <= reviewOrdinal) {
        const histEntry = byOrdinal.get(d);
        if (histEntry?.worker_failure && !MANDATORY_WORKDAY_ROLES.has(histEntry?.job?.owner_role_id || '')) {
          return false;
        }
      }
      return true;
    });
    return { ...action, depends_on: mapped };
  });
}


export async function computeArtifactSha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}


export function isOptionalWorkdayTask(job, allJobs = []) {
  if (!job || typeof job !== 'object') return false;
  if (job.optional === true) return true;
  if (job.mandatory === true || job.review === true) return false;
  if (MANDATORY_WORKDAY_ROLES.has(job.owner_role_id)) return false;
  const ord = Number(job.ordinal || 0);
  if (ord > 0 && Array.isArray(allJobs)) {
    const dependedByMandatory = allJobs.some((other) => (
      other
      && (other.mandatory === true || other.review === true || MANDATORY_WORKDAY_ROLES.has(other.owner_role_id))
      && Array.isArray(other.depends_on)
      && other.depends_on.includes(ord)
    ));
    if (dependedByMandatory) return false;
  }
  return true;
}

export function resolveTransitiveDependencies(history = [], job = {}) {
  const prior = (Array.isArray(history) ? history : []).filter((entry) => entry?.job).map((entry, index) => ({
    ...entry,
    taskNumber: Number.isSafeInteger(entry.job.ordinal) ? entry.job.ordinal : index + 1,
  }));
  const byOrdinal = new Map(prior.map((entry) => [entry.taskNumber, entry]));
  const direct = Array.isArray(job?.depends_on) ? job.depends_on.filter((n) => Number.isSafeInteger(n) && n > 0) : [];
  const resolved = new Set();
  const queue = [...direct];

  // Expand full transitive dependency closure (e.g. Task 10 -> Task 4 -> Task 3)
  while (queue.length > 0) {
    const cur = queue.shift();
    if (resolved.has(cur)) continue;
    resolved.add(cur);
    const entry = byOrdinal.get(cur);
    const parents = Array.isArray(entry?.job?.depends_on) ? entry.job.depends_on : [];
    for (const p of parents) {
      if (Number.isSafeInteger(p) && p > 0 && !resolved.has(p)) queue.push(p);
    }
  }

  if (job?.owner_role_id==='AGT-04') {
    for (const entry of prior) {
      if (entry.job.owner_role_id==='AGT-07' && !entry.worker_failure) resolved.add(entry.taskNumber);
    }
  }

  // Ensure completed upstream AGT-04 script artifacts (e.g., Task 3 / Task 14) are always available
  // to downstream editorial/QA/production roles even when the council only listed an intermediate task.
  if (SCRIPT_CONSUMER_ROLES.has(job?.owner_role_id) && direct.length > 0) {
    for (const entry of prior) {
      if (entry.job.owner_role_id === 'AGT-04' && entry.artifact?.receipt?.response_id && entry.artifact?.text_ar) {
        resolved.add(entry.taskNumber);
      }
    }
  }

  return { prior, byOrdinal, direct: new Set(direct), resolved };
}


export function workdayPeerContext(history, job) {
  const { prior, direct, resolved } = resolveTransitiveDependencies(history, job);
  const hasExplicitDeps = Array.isArray(job?.depends_on) && job.depends_on.length > 0;
  const ranked = hasExplicitDeps
    ? prior
        .filter((entry) => resolved.has(entry.taskNumber))
        .sort((a, b) => {
          const aDirect = direct.has(a.taskNumber) ? 0 : 1;
          const bDirect = direct.has(b.taskNumber) ? 0 : 1;
          return aDirect - bDirect || a.taskNumber - b.taskNumber;
        })
    : prior.slice().reverse();
  const results = new Map();
  let remaining = 28000;
  for (const entry of ranked) {
    if (entry.studio_pending) {
      results.set(entry.taskNumber,{status:entry.studio_pending,deliverable:entry.job.deliverable});
      continue;
    }
    const product = entry.artifact;
    const text = product?.text_ar;
    if (!product?.receipt?.response_id || !safeText(text,16384)) {
      results.set(entry.taskNumber,{status:'UNAVAILABLE'});
      continue;
    }
    const serializedLength = JSON.stringify(text).length;
    if (serializedLength > remaining) {
      const compacted = compactWorkdayPeerIfCritical(entry, text, remaining);
      if (compacted && compacted.serializedLength <= remaining) {
        results.set(entry.taskNumber,{
          status:'COMPLETE',
          compacted: true,
          ...(product.sha256 ? { sha256: product.sha256 } : {}),
          transitive: hasExplicitDeps && !direct.has(entry.taskNumber),
          output: compacted.text,
        });
        remaining -= compacted.serializedLength;
        continue;
      }
      results.set(entry.taskNumber,{status:'OMITTED_CONTEXT_LIMIT'});
      continue;
    }
    results.set(entry.taskNumber,{
      status:'COMPLETE',
      ...(product.sha256 ? { sha256: product.sha256 } : {}),
      transitive: hasExplicitDeps && !direct.has(entry.taskNumber),
      output:text,
    });
    remaining -= serializedLength;
  }
  const manifest = prior.map(entry => ({
    task:entry.taskNumber,
    role:entry.job.owner_role_id,
    ...(results.get(entry.taskNumber) || {status:'NOT_REQUESTED'}),
  }));
  for (const ordinal of resolved) {
    if (!prior.some(entry => entry.taskNumber === ordinal)) manifest.push({task:ordinal,status:'UNAVAILABLE'});
  }
  return manifest;
}


export function isApprovedProductionReceiptCost(receipt) {
  if (!receipt) return false;
  if (receipt.cost_usd === 0) return true;
  return receipt.provider === 'sandbase_deepseek_paid_emergency'
    && typeof receipt.cost_usd === 'number'
    && receipt.cost_usd >= 0
    && receipt.cost_usd <= 0.05;
}

// A follow-up has its own grant and cannot inherit an approval from the agenda.

export function workdayError(result, stage, fallback='WORKDAY_OUTCOME_UNVERIFIED') {
  const code=value=>typeof value==='string' && /^[A-Z0-9_]{1,96}$/.test(value)?value:null;
  const provider=result?.deepseek_failure;
  const trace=result?.trace_id;
  const status=code(result?.status)||code(fallback)||'WORKDAY_OUTCOME_UNVERIFIED';
  return {stage,status,classification:code(provider?.error_code)||status,error:code(provider?.error_code)||status,
    provider_code:code(provider?.error_code), http_status:Number.isInteger(provider?.status)?provider.status:null,
    diagnostic:/^[A-Z0-9_.\[\]]{1,90}$/.test(provider?.error_detail||'')?provider.error_detail:null,
    trace_id:typeof trace==='string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(trace) && !containsCredentialPattern(trace)?trace:null};
}

export const deferred=id=>({ok:true,status:'WORKDAY_DEFERRED',workday_id:id,deferred:true});

/**
 * Class-Based Workday Planning Recovery Policy (Single Authoritative Owner — Denylist, NOT brittle Allowlist!).
 * Any failed `live_workday_council` status is treated as transient & eligible for bounded CAS recovery
 * EXCEPT explicit permanent/terminal failures (auth/config/400/quota/policy) and `GEMINI_OUTCOME_UNCERTAIN`
 * (which retains its dedicated reservation-reconciled branch so uncertain debits are never bypassed).
 */
export const NON_RETRYABLE_WORKDAY_PLANNING_STATUSES = Object.freeze([
  'SANDBASE_HTTP_400',
  'PUBLIC_OPERATIONS_ROUTE_UNAVAILABLE',
  'WORKDAY_DEBIT_OR_BACKUP_UNVERIFIED',
  'PUBLIC_WORKDAY_TASK_UNVERIFIED',
  'DAILY_QUOTA_EXHAUSTED',
  'INVALID_OR_REVOKED_CREDENTIALS',
  'KILL_SWITCH_ACTIVE',
  'AUTO_PROTECTION_ACTIVE',
  'CREDENTIAL_PATTERN_DETECTED',
  'ARENA_ISOLATION_UNVERIFIED',
]);
const NON_RETRYABLE_WORKDAY_PLANNING_SET = new Set(NON_RETRYABLE_WORKDAY_PLANNING_STATUSES);

export const NON_RETRYABLE_WORKDAY_PLANNING_SQL_LIST = [
  ...NON_RETRYABLE_WORKDAY_PLANNING_STATUSES,
  'GEMINI_OUTCOME_UNCERTAIN',
].map((code) => `'${code}'`).join(',');

export function isTransientWorkdayPlanningFailure(responseObj) {
  if (!responseObj || typeof responseObj !== 'object') return false;
  const status = String(responseObj.status || '').trim();
  if (!status || status === 'GEMINI_OUTCOME_UNCERTAIN') return false;
  if (NON_RETRYABLE_WORKDAY_PLANNING_SET.has(status)) return false;
  const httpStatus = Number(responseObj.error?.http_status ?? responseObj.last_error?.http_status ?? 0);
  if (httpStatus === 400) return false;
  const classification = String(responseObj.error?.classification || responseObj.last_error?.provider_code || '').trim();
  if (classification && NON_RETRYABLE_WORKDAY_PLANNING_SET.has(classification)) return false;
  return true;
}


export { WORKDAY_TASK_CONTRACT };
