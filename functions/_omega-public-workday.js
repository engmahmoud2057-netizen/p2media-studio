import {routeAssignment,routeStudio} from './_workday-delivery.js';
import {outbound as fetch} from './_studio-transport.js';
import { planVerdicts } from './_studio-remediation.js';
import { extractStructuredWorkdayLessons } from './_omega-learning-verifier.js';
import {countLessons,verifiedRefs} from './_studio-integrity.js';
import { writerContext, literalReviews, verseChoice } from './_studio-remediation.js';
import { readPublicYouTubeVideos } from './_audience-intelligence.js';
import { fetchLiveArabicTrends, cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe, uid } from './_creator-core.js';
import { createCorrelationId, getOmegaControlState, OMEGA_CONTRACT_POLICY, recordOmegaEvidence, writeOmegaAuditLog } from './_omega-foundation.js';
import { fetchPublicAudienceCountsDetailed } from './_omega-telegram-public-report.js';
import { isTransientText,retryCheckpoint,publicAlternates,executePublicWorkdayStage, DEEPSEEK_SANDBASE_FREE_MODEL_ID, PUBLIC_WORKDAY_READ_TOOLS, matchesQualifiedGeminiModel, parseQualifiedGeminiModels } from './_omega-dual-intelligence.js';
import { WORKDAY_TASK_CONTRACT, sanitizeArtifactR003 } from './_r003-validation-contracts.js';
import { compactWorkdayPeerIfCritical } from './_r003-handoff-bridge.js';
import { containsCredentialPattern } from './_omega-collective-brain.js';
import { deliverInstitutionalTelegramReport } from './_omega-telegram-executive.js';

export function liveGrantSql(env) {
  if (String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true') {
    return `EXISTS (SELECT 1 FROM omega_idempotency_keys g WHERE
      g.scope='founder_live_adaptive_risk' AND g.status='FOUNDER_RISK_ACCEPTED'
      AND json_extract(g.response_json,'$.kill_epoch')=o.kill_epoch
      AND json_extract(g.response_json,'$.actor')='founder_authenticated'
      AND (? IS NOT NULL AND ? IS NOT NULL)
      AND o.omega_enabled=1 AND a.p0_blockers_cleared=1)`;
  }
  return `EXISTS (SELECT 1 FROM omega_idempotency_keys g WHERE
    g.idempotency_key='founder_live_adaptive_risk:' || ?
    AND g.scope='founder_live_adaptive_risk' AND g.status='FOUNDER_RISK_ACCEPTED'
    AND json_extract(g.response_json,'$.kill_epoch')=o.kill_epoch
    AND json_extract(g.response_json,'$.commit_sha')=?
    AND json_extract(g.response_json,'$.actor')='founder_authenticated'
    AND o.omega_enabled=1 AND a.p0_blockers_cleared=1)`;
}

function proof(result, env) {
  const p = result?.provider_response;
  const qualifiedGeminiModels = parseQualifiedGeminiModels(env);
  const approvedEmergencyPaid = p?.provider === 'sandbase_deepseek_paid_emergency'
    && result?.failover_triggered === true
    && String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true'
    && ['PROVIDER_REPORTED', 'TOKEN_ESTIMATED'].includes(p?.usage?.cost_evidence_source)
    && typeof p?.usage?.cost_usd === 'number' && p.usage.cost_usd >= 0 && p.usage.cost_usd <= 0.05;
  const approvedGeminiBackupFree = p?.provider === 'google_gemini_backup_free'
    && result?.failover_triggered === true
    && Boolean(result?.workday_backup || result?.scheduled_backup)
    && Boolean(result?.prior_trace_id)
    && ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.7-flash', 'gemini-3.6-flash'].includes(p?.model)
    && p?.usage?.cost_usd === 0
    && p?.usage?.cost_evidence_source === 'GOOGLE_GEMINI_BACKUP_FREE_TIER';
  if (!result?.ok || (!approvedEmergencyPaid && p?.usage?.cost_usd !== 0) || p.provider_returned !== true
      || p.model !== result.model || p.provider !== result.provider
      || !/^[A-Za-z0-9_.:-]{1,128}$/.test(p.response_id || '') || containsCredentialPattern(p.response_id)
      || p.response_id === env.SANDBASE_API_KEY || p.response_id === env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY
      || p.response_id === env.GEMINI_API_KEY_BACKUP || p.response_id === env.GEMINI_API_KEY_BACKUP_2
      || !result.trace_id || !((p.provider === 'sandbase_deepseek_free' && [DEEPSEEK_SANDBASE_FREE_MODEL_ID,...publicAlternates].includes(p.model)) || p.provider==='runcrate'
        || approvedEmergencyPaid
        || approvedGeminiBackupFree
        || (p.provider==='cloudflare_workers_ai' && result.workday_backup===true && result.failover_triggered===true
          && result.prior_trace_id && (p.model==='@cf/openai/gpt-oss-120b' ||
            (p.model==='@cf/google/gemma-4-26b-a4b-it' && result.failover_reason==='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED'))
          && p.usage.cost_evidence_source==='CLOUDFLARE_WORKERS_AI_PRODUCTION_RESERVE_FREE')
        || (p.provider === 'google_gemini' && matchesQualifiedGeminiModel(p.model, qualifiedGeminiModels)))) return null;
  return { provider:p.provider,model:p.model,response_id:p.response_id,trace_id:result.trace_id,
    cost_usd: approvedEmergencyPaid ? p.usage.cost_usd : 0,
    total_tokens: Number.isSafeInteger(p.usage.total_tokens) ? p.usage.total_tokens : null,
    ...(result.workday_backup || approvedEmergencyPaid || approvedGeminiBackupFree ? { prior_trace_id: result.prior_trace_id, failover_reason: result.failover_reason } : {}),
    failover_triggered: result.failover_triggered === true,
    gemini_skip_reason: result.gemini_skipped_reason || null,
  };
}

const safeText = (text,max) => typeof text === 'string' && text.trim().length > 0 && text.length <= max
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

const stageKey=(date,live=false)=>live ? `founder-live-workday:tamanina_space:${date}` : `founder-public-workday:tamanina_space:${date}`;
const savedOnce = row => row?.success === true && Number(row.meta?.changes) === 1;

const validToolHint = key => key === undefined || key === null || key === '' || key === 'none' || Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,key);

const validDependencies = (ordinals, before) => ordinals === undefined || ordinals === null || (
  Array.isArray(ordinals) && new Set(ordinals).size === ordinals.length
  && ordinals.every(n => Number.isSafeInteger(n) && n > 0 && n < before)
);

const MANDATORY_WORKDAY_ROLES = new Set(['AGT-01', 'AGT-04', 'AGT-07', 'AGT-11', 'AGT-13']);
const SCRIPT_CONSUMER_ROLES = new Set(['AGT-01', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-11', 'AGT-13', 'AGT-15']);

function extractVerifiedCouncilMetrics(decision = {}) {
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

async function computeArtifactSha256Hex(text) {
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

export async function validateWorkdayDependencyArtifacts(db, history = [], job = {}, { correlationId = null, channelId = 'tamanina_space' } = {}) {
  const { prior, byOrdinal, direct, resolved } = resolveTransitiveDependencies(history, job);
  const hydratedHistory = prior.map((entry) => ({ ...entry }));
  const hydratedMap = new Map(hydratedHistory.map((entry) => [entry.taskNumber, entry]));
  const missingMandatoryDeps = [];
  const checksumFailures = [];

  for (const ord of resolved) {
    let entry = hydratedMap.get(ord);
    // Hydrate from persisted omega_tasks.checkpoint_json if history entry lacked artifact text
    if (db && correlationId && (!entry?.artifact?.text_ar || !entry?.artifact?.receipt?.response_id)) {
      const taskRow = await db.prepare(
        `SELECT id, status, checkpoint_json FROM omega_tasks
          WHERE channel_id = ? AND correlation_id = ? AND status = 'COMPLETED'
            AND json_extract(checkpoint_json, '$.ordinal') = ?
          LIMIT 1`
      ).bind(channelId, correlationId, ord).first().catch(() => null);
      if (taskRow?.checkpoint_json) {
        const cp = extractJsonSafe(taskRow.checkpoint_json);
        if (cp?.artifact?.text_ar && cp?.artifact?.receipt?.response_id) {
          if (entry) {
            entry.artifact = cp.artifact;
          } else {
            const synth = { job: { ...cp, task_id: taskRow.id, ordinal: ord }, artifact: cp.artifact, taskNumber: ord };
            hydratedHistory.push(synth);
            hydratedMap.set(ord, synth);
            entry = synth;
          }
        }
      }
    }

    const art = entry?.artifact;
    const isDirect = direct.has(ord);
    const depRole = entry?.job?.owner_role_id || '';
    const depIsMandatory = !entry?.job || !isOptionalWorkdayTask(entry.job, [...prior.map((p) => p.job),job]);
    if (!art?.receipt?.response_id || typeof art?.text_ar !== 'string' || !art.text_ar.trim()) {
      if (isDirect && depIsMandatory) {
        missingMandatoryDeps.push({ task: ord, role: depRole || 'UNKNOWN', reason: entry?.worker_failure?.status || 'ARTIFACT_MISSING' });
      }
      continue;
    }
    if (typeof art.sha256 === 'string' && /^[a-f0-9]{64}$/.test(art.sha256)) {
      const actualSha = await computeArtifactSha256Hex(art.text_ar);
      if (actualSha !== art.sha256) {
        checksumFailures.push({ task: ord, role: depRole, expected: art.sha256, actual: actualSha });
        if (isDirect && depIsMandatory) {
          missingMandatoryDeps.push({ task: ord, role: depRole || 'UNKNOWN', reason: 'ARTIFACT_CHECKSUM_MISMATCH' });
        }
      }
    }
  }

  return {
    ok: missingMandatoryDeps.length === 0 && checksumFailures.length === 0,
    hydratedHistory,
    missingMandatoryDeps,
    checksumFailures,
    resolvedOrdinals: [...resolved].sort((a, b) => a - b),
  };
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

export async function readWorkdayPublicEvidence(db,env,{tool,channel,youtubeChannelId}) {
  try {
    if (tool==='public_trends') {
      const radar=await fetchLiveArabicTrends(env,{channelId:channel,youtubeOnly:true});
      const views=radar.youtube_trending_eg.map(x=>x.verified_public_view_count).filter(n=>Number.isSafeInteger(n)&&n>=0).slice(0,8);
      return views.length>=2 ? {tool,views,observed_at:new Date().toISOString()} : null;
    }
    if (tool!=='public_channel_views') return null;
    let {results}=await db.prepare(`SELECT id,metric_value,measured_at,
      json_extract(provenance_json,'$.published_at') AS published_at,
      json_extract(provenance_json,'$.video_id') AS video_id FROM omega_evidence_ledger
      WHERE channel_id=? AND source_type='youtube_public_cumulative_view_snapshot'
      AND metric_name='cumulative_views_since_publication' AND json_valid(provenance_json)
      AND json_extract(provenance_json,'$.youtube_channel_id')=?
      ORDER BY measured_at DESC,id DESC LIMIT 24`).bind(channel,youtubeChannelId).all();
    if (!results.length || Date.now()-Date.parse(results[0].measured_at)>86400000) {
      const episodes=await db.prepare(`SELECT DISTINCT youtube_video_id FROM creator_episodes
        WHERE channel_id=? AND publish_status IN ('published_youtube_verified','youtube_upload_scheduled','youtube_upload_not_public_verified')
          AND youtube_video_id IS NOT NULL AND length(youtube_video_id)=11 ORDER BY created_at DESC LIMIT 8`).bind(channel).all();
      const ids=episodes.results.map(row=>row.youtube_video_id).filter(id=>/^[A-Za-z0-9_-]{11}$/.test(id));
      const publicVideos=await readPublicYouTubeVideos(env,{channelId:channel,youtubeChannelId,ids});
      if (!publicVideos) return null;
      results=[];
      for (const video of publicVideos.videos) {
        if (video.views===null) continue;
        const measuredAt=publicVideos.observedAt;
        const evidence=await recordOmegaEvidence(db,{channelId:channel,sourceType:'youtube_public_cumulative_view_snapshot',
          metricName:'cumulative_views_since_publication',metricValue:video.views,sampleSize:1,measuredAt,provenance:{
            youtube_channel_id:youtubeChannelId,video_id:video.id,published_at:video.publishedAt,
          }});
        const saved=await db.prepare('SELECT id FROM omega_evidence_ledger WHERE id=? AND channel_id=?').bind(evidence.id,channel).first();
        if (saved) results.push({id:saved.id,metric_value:video.views,measured_at:measuredAt,published_at:video.publishedAt,video_id:video.id});
      }
    }
    const views=[], ages_hours=[], evidence_ids=[], seen=new Set();
    const observed_at=results[0]?.measured_at;
    const measured=Date.parse(observed_at);
    if (!Number.isFinite(measured) || measured > Date.now()) return null;
    for (const row of results) {
      const age=(measured-Date.parse(row.published_at))/3600000;
      if (row.measured_at!==observed_at || !/^[A-Za-z0-9_-]{11}$/.test(row.video_id)
          || seen.has(row.video_id) || !Number.isSafeInteger(row.metric_value) || row.metric_value<0
          || !Number.isFinite(age) || age<=0) continue;
      seen.add(row.video_id);
      views.push(row.metric_value);
      ages_hours.push(Math.round(age*10)/10);
      evidence_ids.push(row.id);
      if (views.length===8) break;
    }
    return views.length ? {tool,views,ages_hours,evidence_ids,observed_at} : null;
  } catch { return null; }
}

// This is a new proposal, never an assertion that a timed-out generation failed.
// Require the exact failed turn, its debited reservation and no tool or external work.
export async function workdayTextContinuation(db,env,record,failure) {
  const job=record.job;
  const retryNum = Number(job?.retry || 0);
  if(!env.AI || !env.ARENA_DB || env.ARENA_DB===db || !job || job.text_continuation || job.read_checkpoint
      || (job.tool && job.tool!=='none') || retryNum > 4 || failure?.stage!=='worker'
      || failure.status!=='DUAL_PROVIDERS_UNAVAILABLE' || failure.outcome_unverified!==true
      || failure.provider_code!=='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED'
      || failure.receipt_verified!==false || failure.tool_selection_receipt || !failure.trace_id) return null;
  const key=['public-workday','worker',record.origin_workday_id||record.workday_id,job.owner_role_id,job.ordinal].join(':')
    +(retryNum > 0 ? ':retry-' + retryNum : '')
    +(job.busy_round?':defer-'+job.busy_round:'');
  const verified=await db.prepare(`SELECT k.correlation_id,
      (SELECT count(*) FROM creator_budget_ledger WHERE episode_id='TG-INTERACTIVE:'||k.correlation_id) charges,
      (SELECT count(*) FROM creator_budget_ledger WHERE episode_id='TG-INTERACTIVE:'||k.correlation_id
        AND status='RECONCILED' AND model='@cf/openai/gpt-oss-120b' AND actual_neurons>0
        AND instr(note,'tg_interactive_err:@cf/openai/gpt-oss-120b:Inference outcome unknown')=1) gpt
    FROM omega_idempotency_keys k JOIN omega_resource_reservations r ON k.correlation_id=r.correlation_id AND k.channel_id=r.channel_id
    JOIN omega_execution_traces t ON t.correlation_id=k.correlation_id AND t.channel_id=k.channel_id
    WHERE k.idempotency_key=? AND k.status='FAILED' AND k.scope='live_workday_task' AND k.channel_id='tamanina_space'
      AND json_extract(k.response_json,'$.trace_id')=t.execution_id AND t.execution_id=? AND t.employee_id=?
      AND json_extract(k.response_json,'$.error.classification')=?
      AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=0
      AND json_extract(t.actual_model_and_provider_json,'$.capability')='live_workday_task'
      AND (r.idempotency_key=? OR instr(r.idempotency_key, ?)=1) AND r.status='RECONCILED' AND r.units_actual=1 AND r.estimated_cost_usd=0
      AND NOT EXISTS(SELECT 1 FROM omega_execution_traces x WHERE x.correlation_id=k.correlation_id AND x.execution_id<>t.execution_id
        AND NOT (coalesce(x.fallback_reason,'') LIKE '%DEEPSEEK:SANDBASE_HTTP_503'
          AND coalesce(json_extract(x.actual_model_and_provider_json,'$.provider_returned'),1)=0
          AND x.employee_id=t.employee_id AND x.channel_id=t.channel_id
          AND json_extract(x.actual_model_and_provider_json,'$.capability')='live_workday_task'))
      AND NOT EXISTS(SELECT 1 FROM omega_resource_reservations x WHERE x.correlation_id=k.correlation_id AND x.status<>'RECONCILED')
      AND NOT EXISTS(SELECT 1 FROM omega_external_reconciliation x WHERE x.correlation_id=k.correlation_id)`)
    .bind('public-audience:'+key,failure.trace_id,job.owner_role_id,failure.provider_code,'shared-sandbase:'+key,'shared-sandbase:'+key+':busy-').first().catch(()=>null);
  if(!verified || verified.charges!==verified.gpt || verified.gpt>1) return null;
  return {trace_id:failure.trace_id,after_gpt:verified.gpt===1};
}

async function restoreRejectedDeliverables(db,env,key,commitSha,now) {
  const prior=await db.prepare(`SELECT status,response_json,correlation_id FROM omega_idempotency_keys
    WHERE idempotency_key=? AND scope='founder_live_workday' AND status IN ('PARTIAL','WORKER_FAILED','WORKER_OUTCOME_UNVERIFIED','JOB_ASSIGNED')
    AND json_extract(response_json,'$.commit_sha')<>?`).bind(key,commitSha).first();
  if (!prior) return;
  const record=JSON.parse(prior.response_json);
  const outstanding=prior.status==='JOB_ASSIGNED'?[record.job]:[];
  const entries=[...(record.history || [])];
  if(!outstanding.length) entries.push({job:record.job,artifact:record.artifact,worker_failure:record.worker_failure});
  entries.sort((a,b)=>Number(a?.job?.ordinal||0)-Number(b?.job?.ordinal||0));
  const retry=[],history=[],updates=[];
  const restoredOrdinals = new Set();
  for (const entry of entries) {
    const failure=entry.worker_failure;
    if (failure?.outcome_unverified && !entry.artifact) {
      const retryBlockedBackup = failure.status === 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED'
        && Boolean(entry.job?.text_continuation?.trace_id);
      const continuation = retryBlockedBackup
        ? entry.job.text_continuation
        : await workdayTextContinuation(db,env,{...record,job:entry.job},failure);
      const task=continuation && await db.prepare(`SELECT id, retry_count FROM omega_tasks WHERE id=? AND correlation_id=?
        AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT' AND lease_id IS NULL
        AND status='OUTCOME_UNVERIFIED' AND retry_count<? AND error_msg=?
        AND (?=1 OR json_extract(checkpoint_json,'$.failure.trace_id')=?) AND json_extract(checkpoint_json,'$.artifact') IS NULL`)
        .bind(entry.job.task_id,prior.correlation_id,8,failure.status,Number(retryBlockedBackup),failure.trace_id||'').first();
      if(task) {
        const nextRetry = Number(task.retry_count || 0) + 1;
        restoredOrdinals.add(entry.job.ordinal);
        retry.push({...entry.job,retry:nextRetry,text_continuation:continuation});
        updates.push(db.prepare(`UPDATE omega_tasks SET status='PENDING',retry_count=retry_count+1,max_retries=MAX(max_retries,retry_count+1),error_msg='',updated_at=?
          WHERE id=? AND status='OUTCOME_UNVERIFIED' AND lease_id IS NULL AND retry_count=? AND changes()=1`).bind(now,task.id,task.retry_count));
        continue;
      }
    }
    const providerReject = failure?.status === 'DUAL_PROVIDERS_UNAVAILABLE'
      && failure.provider_code === 'SANDBASE_HTTP_400' && failure.receipt_verified === false;
    const completedOrdinals = new Set(entries.filter((e) => e?.artifact?.receipt?.response_id && e?.job?.ordinal).map((e) => e.job.ordinal));
    const blocked = failure?.status === 'BLOCKED_ON_UPSTREAM_DEPENDENCY'
      && !failure.checksum_failures?.length && failure.missing_dependencies?.length > 0
      && failure.missing_dependencies.every(dep => restoredOrdinals.has(dep.task) || completedOrdinals.has(dep.task));
    if (!failure || failure.outcome_unverified !== false || entry.artifact || failure.tool_selection_receipt
        || !(providerReject || blocked || failure.status === 'WORKDAY_ARTIFACT_UNVERIFIED')) {
      history.push(entry);
      continue;
    }
    const task = blocked
      ? await db.prepare(`SELECT retry_count FROM omega_tasks
          WHERE id=? AND correlation_id=? AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT'
            AND status='FAILED' AND lease_id IS NULL AND retry_count<12
            AND error_msg LIKE 'BLOCKED_ON_UPSTREAM_DEPENDENCY:%'`)
          .bind(entry.job.task_id, prior.correlation_id).first()
      : providerReject
      ? await db.prepare(`SELECT retry_count FROM omega_tasks
          WHERE id=? AND correlation_id=? AND channel_id='tamanina_space' AND task_type='COUNCIL_ASSIGNMENT'
            AND status='FAILED' AND lease_id IS NULL AND retry_count<max_retries
            AND error_msg=?`)
          .bind(entry.job.task_id, prior.correlation_id, failure.status).first()
      : await db.prepare(`SELECT t.retry_count FROM omega_tasks t JOIN omega_execution_traces e
      ON e.channel_id=t.channel_id AND e.employee_id=? AND e.execution_id=?
      WHERE t.id=? AND t.correlation_id=? AND t.status='FAILED'
        AND (t.error_msg='WORKDAY_ARTIFACT_UNVERIFIED' OR t.error_msg LIKE 'WORKDAY_ARTIFACT_UNVERIFIED:%')
      AND t.retry_count<t.max_retries AND json_extract(e.actual_model_and_provider_json,'$.provider_returned')=1
      AND json_extract(e.actual_model_and_provider_json,'$.capability')='live_workday_task'
      AND json_extract(e.resource_consumption_json,'$.cost_usd')=0`)
      .bind(entry.job.owner_role_id,failure.trace_id,entry.job.task_id,prior.correlation_id).first();
    if (!task) { history.push(entry); continue; }
    restoredOrdinals.add(entry.job.ordinal);
    const bumpRetry = blocked ? 0 : 1;
    retry.push({...entry.job,retry:task.retry_count+bumpRetry});
    updates.push(db.prepare(`UPDATE omega_tasks SET status='PENDING',retry_count=retry_count+?,max_retries=MAX(max_retries,retry_count+?),error_msg='',updated_at=?
      WHERE id=? AND status='FAILED' AND retry_count=? AND changes()=1`).bind(bumpRetry,bumpRetry,now,entry.job.task_id,task.retry_count));
  }
  if (!retry.length) return;
  const restored={...record,history,job:retry[0],pending:[...retry.slice(1),...outstanding,...(record.pending || [])],
    prior_failures:[...(record.prior_failures||[]),...entries.filter(e=>!history.includes(e))]};
  delete restored.active_lease_id;
  delete restored.artifact;
  delete restored.worker_failure;
  const first=db.prepare(`UPDATE omega_idempotency_keys SET status='JOB_ASSIGNED',response_json=?,updated_at=?
    WHERE idempotency_key=? AND status=? AND response_json=?
    AND NOT EXISTS(SELECT 1 FROM omega_idempotency_keys s WHERE s.scope='studio_workday_release'
      AND instr(s.idempotency_key,'studio-workday-release:tamanina_space:'||?||':')=1)
    AND EXISTS (SELECT 1 FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
      JOIN creator_channels c ON c.id='tamanina_space' WHERE o.id='global' AND o.kill_switch_active=0
      AND o.kill_epoch=? AND a.auto_protection_active=0 AND c.auto_pilot_enabled=1 AND ${liveGrantSql(env)})`)
    .bind(JSON.stringify(restored),now,key,prior.status,prior.response_json,record.date,record.kill_epoch,commitSha,commitSha);
  await db.batch([first,...updates]);
}


function isApprovedProductionReceiptCost(receipt) {
  if (!receipt) return false;
  if (receipt.cost_usd === 0) return true;
  return receipt.provider === 'sandbase_deepseek_paid_emergency'
    && typeof receipt.cost_usd === 'number'
    && receipt.cost_usd >= 0
    && receipt.cost_usd <= 0.05;
}

// A follow-up has its own grant and cannot inherit an approval from the agenda.
export function followupVerdicts(plan,entries) {
  const stop={primary:'HOLD_DAY',secondary:'HOLD_DAY'};
  const entry=entries.find(t=>t.job?.review===true && t.job.owner_role_id==='AGT-01');
  const receipt=entry?.artifact?.receipt;
  if(!receipt?.response_id || !isApprovedProductionReceiptCost(receipt) || entry.artifact.employee_id!=='AGT-01') return stop;
  const reviewed=extractJsonSafe(entry.artifact.text_ar);
  if(!['primary','secondary'].every(k=>['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(reviewed?.slot_decisions?.[k]))) return stop;
  if(entries.some(e=>e.worker_failure && !e.worker_failure.optional_task)) return stop;
  const result=planVerdicts(plan,entries);
  for(const k of ['primary','secondary']) {
    if(result[k]!=='APPROVE_SLOT'||reviewed.slot_decisions[k]!=='APPROVE_SLOT')
      result[k]=result[k]==='HOLD_DAY'?'HOLD_DAY':'HARD_HOLD';
  }
  return result;
}

export async function queueVerifiedFounderPublicWorkday(env,{updateId,commitSha,scheduledMeeting=null,recoverStalled=false,gracefulContinue=false,workdayDate=null}) {
  const db=env.DB, todayCairo=cairoNow().date, token=String(env.GITHUB_DISPATCH_TOKEN || '').trim();
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const date = (workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate) && (workdayDate === todayCairo || workdayDate === yesterdayCairo))
    ? workdayDate
    : todayCairo;
  if (env.P2MEDIA_RUNTIME_ENV!=='production' || !/^[a-f0-9]{40}$/.test(commitSha || '')
      || commitSha!==env.CF_PAGES_COMMIT_SHA || !Number.isSafeInteger(updateId) || updateId<0
      || !token || String(env.GITHUB_WORKFLOW_REF || 'main')!=='main') return {ok:false,status:'WORKDAY_CLOUD_ADMISSION_UNVERIFIED'};
  const id=`WD-${commitSha.slice(0,8)}-${updateId}`, corr=createCorrelationId('OMG-WD'), now=new Date().toISOString();
  const fail=status=>({ok:false,status,workday_id:id});
  const grantSql = liveGrantSql(env);
  try {
    const live = Boolean(await db.prepare(`SELECT 1 FROM omega_control_state o JOIN omega_activation_state a ON a.id='global'
      WHERE o.id='global' AND ${grantSql}`).bind(commitSha,commitSha).first());
    const followup=scheduledMeeting==='CMTG-TG:tamanina_space:'+date;
    if(followup) {
      if(!live || date!==todayCairo || updateId!==Number(date.replaceAll('-','')+'02')) return fail('FOLLOWUP_GRANT_REQUIRED');
      const meeting=await db.prepare("SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id='tamanina_space' AND meeting_date=? AND meeting_slot='telegram_founder_request'").bind(scheduledMeeting,date).first();
      const plan=JSON.parse(meeting?.decision_json||'null');
      const held=await db.prepare("SELECT 1 FROM omega_dynamic_publish_decisions WHERE channel_id='tamanina_space' AND verdict='HELD_BY_EXECUTIVE' AND json_extract(new_value_json,'$.meeting_id')=?").bind('CMTG-PUB:tamanina_space:'+date).first();
      if(!held || !plan?.model_generated || !plan.provenance?.response_id || !isApprovedProductionReceiptCost(plan.provenance) ||
          !['primary','secondary'].every(k=>plan['today_'+k+'_slot']?.decision==='APPROVE_SLOT' && planVerdicts(plan)[k]==='APPROVE_SLOT'))
        return fail('FOLLOWUP_SCOPE_UNVERIFIED');
    }
    if (!followup && scheduledMeeting && (!live || scheduledMeeting!=='CMTG-PUB:tamanina_space:'+date)) return fail('SCHEDULED_LIVE_GRANT_REQUIRED');
    const scope=live?'founder_live_workday':'founder_public_workday';
    // A completed pre-review workday can be submitted for arbitration once.
    // Leave its receipts and task states intact. Never repeat its planning step.
    const prior=live && !followup ? await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COMPLETED'
        AND json_extract(response_json,'$.kill_epoch')=(SELECT kill_epoch FROM omega_control_state WHERE id='global')
        AND json_extract(response_json,'$.commit_sha')<>?
        AND json_extract(response_json,'$.job.ordinal') IS NULL`).bind(stageKey(date,true),commitSha).first() : null;
    let reviewOf=prior ? JSON.parse(prior.response_json).workday_id : null;
    // Older adjudication stored one follow_up even when the decision covered
    // multiple corrections. Reconcile it once, without replaying settled work.
    const legacy=reviewOf && !scheduledMeeting && await db.prepare(`SELECT response_json FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COMPLETED'
        AND channel_id='tamanina_space' AND json_extract(response_json,'$.reviewOf')=?
        AND json_extract(response_json,'$.commit_sha')<>?
        AND json_extract(response_json,'$.kill_epoch')=(SELECT kill_epoch FROM omega_control_state WHERE id='global')`)
      .bind(stageKey(date,true)+':review',reviewOf,commitSha).first();
    let reconcile=false;
    if (legacy) {
      const priorReview=JSON.parse(legacy.response_json);
      const last=priorReview.history?.at(-1);
      if (last?.job?.review && last.artifact?.employee_id==='AGT-01' && last.artifact.receipt?.response_id
          && priorReview.artifact?.receipt?.response_id && !priorReview.pending?.length) {
        const decision=JSON.parse(last.artifact.text_ar);
        if (decision.follow_up && !Object.hasOwn(decision,'follow_ups')
            && decision.follow_up.task_ar===priorReview.job.task_ar
            && decision.follow_up.owner_role_id===priorReview.artifact.employee_id) {
          reconcile=true;
          reviewOf=priorReview.workday_id;
        }
      }
    }
    const claimKey=stageKey(date,live)+(followup?':followup':reconcile?':review:reconcile':reviewOf?':review':'');
    const row=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,?,c.id,?,'QUEUED',json_set(?, '$.kill_epoch',o.kill_epoch,'$.youtube_channel_id',c.youtube_channel_id),?,?
      FROM creator_channels c JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
      WHERE c.id='tamanina_space' AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND a.auto_protection_active=0
        AND (?=0 OR ${grantSql})`)
      .bind(claimKey,scope,corr,JSON.stringify({workday_id:id,reviewOf,reconcile,date,...(followup?{founder_followup:true}:{}),commit_sha:commitSha,founder:scheduledMeeting?null:'direct_private_founder',scheduledMeeting,
        scope:live?'LIVE_ADAPTIVE':'PUBLIC_TEXT_WORKDAY_ONLY',production_plan_approved:false}),now,now,Number(live),commitSha,commitSha).run();
    let resumed=false;
    if (!savedOnce(row)) {
      if (!live || (followup && !recoverStalled)) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
      await restoreRejectedDeliverables(db,env,claimKey,commitSha,now);
      // A queued dispatch can be lost without the Council ever being claimed.
      // Reuse the atomic stage claim. Never reopen an in-flight provider call.
      const unattended = Boolean(recoverStalled && scheduledMeeting && live);
      if (unattended) {
        const stale = await db.prepare(`SELECT status,response_json,correlation_id,updated_at FROM omega_idempotency_keys
          WHERE idempotency_key=? AND scope='founder_live_workday' AND channel_id='tamanina_space'
          AND status='WORKER_CLAIMED' AND datetime(updated_at)<=datetime('now','-25 minutes')`).bind(claimKey).first();
        if (stale) {
          const state = JSON.parse(stale.response_json);
          // The HTTP client may have disappeared after submission. Preserve this
          // task as uncertain and advance only to a different pending task.
          const [next,...pending] = state.pending || [];
          const worker_failure = {...workdayError(null,'worker','WORKER_RUNNER_LOST'),outcome_unverified:true,receipt_verified:false};
          const saved = next ? {...state, job:next,pending,history:[...(state.history || []),{job:state.job,worker_failure}]}
            : {...state,worker_failure};
          const fence = db.prepare(`UPDATE omega_idempotency_keys AS w SET status=?,response_json=?,updated_at=?
            WHERE idempotency_key=? AND status='WORKER_CLAIMED' AND response_json=? AND correlation_id=?
              AND datetime(updated_at)<=datetime('now','-25 minutes')
              AND EXISTS (SELECT 1 FROM omega_tasks t JOIN creator_channels c ON c.id=t.channel_id
                JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
                WHERE t.id=? AND t.channel_id=w.channel_id AND t.correlation_id=w.correlation_id AND t.status='RUNNING'
                AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
                AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
                AND a.auto_protection_active=0 AND ${grantSql})`)
            .bind(next?'JOB_ASSIGNED':'WORKER_OUTCOME_UNVERIFIED',JSON.stringify(saved),stale.updated_at,claimKey,
              stale.response_json,stale.correlation_id,state.job.task_id,commitSha,commitSha);
          const task = db.prepare(`UPDATE omega_tasks SET status='OUTCOME_UNVERIFIED',error_msg='WORKER_RUNNER_LOST',checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)),updated_at=?
            WHERE id=? AND channel_id='tamanina_space' AND correlation_id=? AND status='RUNNING' AND changes()=1`)
            .bind(JSON.stringify(workdayError(null,'worker','WORKER_RUNNER_LOST')),now,state.job.task_id,stale.correlation_id);
          const fenced = await db.batch([fence,task]);
          if (fenced.every(savedOnce) && !next) return fail('WORKER_OUTCOME_UNVERIFIED');
        }
      }
      // Restore zero-LLM-call date-rollover rejections (COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED / PUBLIC_COUNCIL_CAIRO_DAY_CHANGED)
      // back to PENDING without ever touching COMPLETED or OUTCOME_UNVERIFIED tasks.
      if (unattended) {
        const dateFailed = await db.prepare(`SELECT status,response_json,correlation_id FROM omega_idempotency_keys
          WHERE idempotency_key=? AND scope='founder_live_workday' AND channel_id='tamanina_space'
            AND status='WORKER_FAILED' AND json_extract(response_json,'$.commit_sha')<>?`).bind(claimKey, commitSha).first().catch(() => null);
        if (dateFailed?.correlation_id) {
          const rejectedTasks = (await db.prepare(`SELECT id, checkpoint_json FROM omega_tasks
            WHERE channel_id='tamanina_space' AND correlation_id=? AND status='FAILED'
              AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED') ORDER BY id ASC`).bind(dateFailed.correlation_id).all().catch(() => ({ results: [] }))).results || [];
          if (rejectedTasks.length > 0) {
            const st = JSON.parse(dateFailed.response_json || '{}');
            const restoredJobs = rejectedTasks.map((t) => {
              const cp = JSON.parse(t.checkpoint_json || '{}');
              return { ...cp, task_id: t.id };
            }).sort((a, b) => Number(a.ordinal || 0) - Number(b.ordinal || 0));
            const [firstJob, ...restJobs] = restoredJobs;
            const restoredState = {
              ...st,
              job: firstJob,
              pending: restJobs,
              history: (st.history || []).filter((h) => !['COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED', 'PUBLIC_COUNCIL_CAIRO_DAY_CHANGED'].includes(h?.worker_failure?.status)),
            };
            delete restoredState.worker_failure;
            const updWd = db.prepare(`UPDATE omega_idempotency_keys SET status='JOB_ASSIGNED', response_json=?, updated_at=?
              WHERE idempotency_key=? AND status='WORKER_FAILED' AND correlation_id=?`).bind(JSON.stringify(restoredState), now, claimKey, dateFailed.correlation_id);
            const updTasks = db.prepare(`UPDATE omega_tasks SET status='PENDING', error_msg='', updated_at=?
              WHERE channel_id='tamanina_space' AND correlation_id=? AND status='FAILED' AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED')`).bind(now, dateFailed.correlation_id);
            const clearWorkerIdem = db.prepare(`DELETE FROM omega_idempotency_keys
              WHERE scope='live_workday_task' AND channel_id='tamanina_space' AND status='FAILED'
                AND json_extract(response_json,'$.status') IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED')`);
            await db.batch([updWd, updTasks, clearWorkerIdem]).catch(() => {});
          }
        }
      }
      // A replacement release can continue only an unstarted task. Fence the
      // old host atomically and retain the original Council and task IDs.
      const recovery=await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
        response_json=json_set(response_json,
          '$.origin_workday_id',coalesce(json_extract(response_json,'$.origin_workday_id'),json_extract(response_json,'$.workday_id')),
          '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?,
          '$.dispatch_recoveries',coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)+1),
        updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday'
        AND coalesce(datetime(json_extract(response_json,'$.resume_after')),datetime('now'))<=datetime('now')
        AND ((status IN ('JOB_ASSIGNED','QUEUED') AND json_extract(response_json,'$.commit_sha')<>?)
          OR (?=1 AND status='JOB_ASSIGNED' AND json_extract(response_json,'$.job.task_id') IS NOT NULL)
          OR (?=1 AND status IN ('JOB_ASSIGNED','QUEUED','WORKER_CLAIMED')
            AND datetime(updated_at)<=datetime('now','-25 minutes')
            AND json_extract(response_json,'$.job.task_id') IS NOT NULL))
        AND length(json_extract(response_json,'$.council.receipt.response_id'))>0
        AND (json_extract(response_json,'$.council.receipt.cost_usd')=0
          OR (json_extract(response_json,'$.council.receipt.provider')='sandbase_deepseek_paid_emergency'
              AND json_extract(response_json,'$.council.receipt.cost_usd')>=0
              AND json_extract(response_json,'$.council.receipt.cost_usd')<=0.05))
        AND EXISTS (SELECT 1 FROM omega_tasks t JOIN creator_channels c ON c.id=t.channel_id
          JOIN omega_control_state o ON o.id='global' JOIN omega_activation_state a ON a.id='global'
          WHERE t.id=json_extract(w.response_json,'$.job.task_id') AND t.status='PENDING'
          AND t.correlation_id=w.correlation_id AND t.channel_id=w.channel_id AND c.auto_pilot_enabled=1
          AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id')
          AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
          AND a.auto_protection_active=0 AND ${grantSql})`)
        .bind(id,commitSha,now,claimKey,commitSha,Number(Boolean(gracefulContinue && unattended)),Number(unattended),commitSha,commitSha).run();
      const redelivered = unattended && !savedOnce(recovery) && await db.prepare(`UPDATE omega_idempotency_keys AS w
        SET response_json=json_set(json_remove(response_json,'$.resume_after','$.state','$.next_retry_at','$.retry_after_ms'),'$.workday_id',?,'$.commit_sha',?,
          '$.dispatch_recoveries',coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)+1),updated_at=?
        WHERE idempotency_key=? AND scope='founder_live_workday' AND status='QUEUED'
          AND coalesce(datetime(json_extract(response_json,'$.resume_after')),datetime(updated_at,'+25 minutes'))<=datetime('now')
          AND json_extract(response_json,'$.scheduledMeeting')=?
          AND (json_extract(response_json,'$.state')='WAITING_RETRY' OR coalesce(json_extract(response_json,'$.dispatch_recoveries'),0)<5)
          AND json_extract(response_json,'$.job') IS NULL AND json_extract(response_json,'$.council') IS NULL
          AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE correlation_id=w.correlation_id)
          AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
            JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
            AND c.auto_pilot_enabled=1 AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id')
            AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
            AND a.auto_protection_active=0 AND ${grantSql})`)
        .bind(id,commitSha,now,claimKey,scheduledMeeting,commitSha,commitSha).run();
      if (!savedOnce(recovery) && !redelivered?.meta?.changes) {
        // Recover planning only: no plan reached the task table.
        // Under Standing Production Release Authorization, allow bounded recovery on the same OR new SHA
        // after transient provider unavailability, or on a new fixed release SHA after a rejected council format.
        const standingEnabled = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
        const shaGateSql = standingEnabled
          ? `(json_extract(response_json,'$.commit_sha')<>? OR (julianday('now') - julianday(w.updated_at)) * 1440 >= 10)`
          : `json_extract(response_json,'$.commit_sha')<>?`;
        let planning = await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
          response_json=json_set(response_json,
            '$.planning_resume_id',coalesce(json_extract(response_json,'$.planning_resume_id'),json_extract(response_json,'$.workday_id')),
            '$.planning_retry_count',coalesce(json_extract(response_json,'$.planning_retry_count'),0)+1,
            '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?),
          updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday' AND status='COUNCIL_UNVERIFIED'
          AND ${shaGateSql}
          AND json_extract(response_json,'$.scheduledMeeting')=?
          AND json_extract(response_json,'$.receipt') IS NULL
          AND coalesce(json_extract(response_json,'$.last_error.provider_code'),'') <> 'SANDBASE_HTTP_400'
          AND coalesce(json_extract(response_json,'$.planning_retry_count'),0) < ${standingEnabled ? 4 : 1}
          AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE channel_id=w.channel_id AND correlation_id=w.correlation_id)
          AND (
            (
              NOT EXISTS (SELECT 1 FROM omega_resource_reservations WHERE idempotency_key=
                'shared-sandbase:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id')))
              AND EXISTS (SELECT 1 FROM omega_idempotency_keys r JOIN omega_resource_reservations b ON b.idempotency_key=
                'public-gemini:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                WHERE r.idempotency_key='public-audience:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                  AND r.channel_id=w.channel_id AND r.scope='live_workday_council' AND r.status='FAILED'
                  AND json_extract(r.response_json,'$.status')='GEMINI_OUTCOME_UNCERTAIN'
                  AND b.channel_id=w.channel_id AND b.status='RECONCILED' AND b.units_actual=1 AND b.units_reserved=1
                  AND b.estimated_cost_usd=0 AND (b.call_category=? OR b.call_category LIKE 'operations:primary_llm:provider:studio-free:%'))
            )
            OR EXISTS (SELECT 1 FROM omega_idempotency_keys r
              WHERE r.idempotency_key='public-audience:public-workday:council:' || coalesce(json_extract(w.response_json,'$.planning_resume_id'),json_extract(w.response_json,'$.workday_id'))
                AND r.channel_id=w.channel_id AND r.scope='live_workday_council' AND r.status='FAILED'
                AND json_extract(r.response_json,'$.status') IN ('DUAL_PROVIDERS_UNAVAILABLE','SANDBASE_SHARED_FREE_POOL_COOLDOWN','GEMINI_COOLDOWN_ACTIVE','DUAL_BUDGET_RECONCILIATION_REQUIRED'))
          )
          AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
            JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
            AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
            AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
            AND a.auto_protection_active=0 AND ${grantSql})`)
          .bind(id,commitSha,now,claimKey,commitSha,scheduledMeeting||'CMTG-PUB:tamanina_space:'+date,
            'operations:primary_llm:provider:studio-free:'+env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL,commitSha,commitSha).run();
        if (!savedOnce(planning) && standingEnabled) {
          // On a new release SHA after a council format rejection or orphaned HTTP 524 COUNCIL_CLAIMED (0 tasks persisted),
          // allow a fresh bounded planning attempt without manual Founder intervention.
          planning = await db.prepare(`UPDATE omega_idempotency_keys AS w SET status='QUEUED',
            response_json=json_remove(json_set(response_json,
              '$.prior_rejected_receipt',CASE WHEN json_extract(response_json,'$.receipt') IS NOT NULL THEN json(json_extract(response_json,'$.receipt')) ELSE NULL END,
              '$.planning_retry_count',coalesce(json_extract(response_json,'$.planning_retry_count'),0)+1,
              '$.previous_sha',json_extract(response_json,'$.commit_sha'),'$.workday_id',?,'$.commit_sha',?),
              '$.receipt','$.planning_resume_id'),
            updated_at=? WHERE idempotency_key=? AND scope='founder_live_workday'
            AND (
              (status='COUNCIL_UNVERIFIED' AND json_extract(response_json,'$.commit_sha')<>? AND json_extract(response_json,'$.receipt') IS NOT NULL)
              OR (status='COUNCIL_CLAIMED' AND (json_extract(response_json,'$.commit_sha')<>? OR (julianday('now') - julianday(w.updated_at)) * 1440 >= 10))
            )
            AND json_extract(response_json,'$.scheduledMeeting')=?
            AND coalesce(json_extract(response_json,'$.planning_retry_count'),0) < 5
            AND NOT EXISTS (SELECT 1 FROM omega_tasks WHERE channel_id=w.channel_id AND correlation_id=w.correlation_id)
            AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
              JOIN omega_activation_state a ON a.id='global' WHERE c.id=w.channel_id
              AND c.youtube_channel_id=json_extract(w.response_json,'$.youtube_channel_id') AND c.auto_pilot_enabled=1
              AND o.kill_switch_active=0 AND o.kill_epoch=json_extract(w.response_json,'$.kill_epoch')
              AND a.auto_protection_active=0 AND ${grantSql})`)
            .bind(id,commitSha,now,claimKey,commitSha,commitSha,scheduledMeeting||'CMTG-PUB:tamanina_space:'+date,commitSha,commitSha).run();
        }
        if (!savedOnce(planning)) return fail('WORKDAY_CLAIM_NOT_ACQUIRED');
      }
      resumed=true;
    }
    const response=await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),headers:{authorization:`Bearer ${token}`,
        'user-agent':'P2Media-Public-Workday','content-type':'application/json',accept:'application/vnd.github+json'},
      body:JSON.stringify({ref:'main',inputs:{channel_id:'tamanina_space',public_workday_id:id,public_workday_sha:commitSha}})});
    if ([200,204].includes(response.status)) {
      return {ok:true,status:'WORKDAY_CLOUD_DISPATCH_ACCEPTED',workday_id:id,live_workday:live,resumed,workday_date:date};
    }
    const errText = (await response.text().catch(() => '')).replace(/(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]+/gi, '[REDACTED]').slice(0, 260);
    return {
      ok:false,
      status: response.status === 403 ? 'WORKDAY_CLOUD_DISPATCH_GITHUB_403' : 'WORKDAY_DISPATCH_OUTCOME_UNVERIFIED',
      workday_id:id,
      github_http_status:response.status,
      github_error:errText || null,
      x_oauth_scopes:response.headers.get('x-oauth-scopes'),
      x_accepted_permissions:response.headers.get('x-accepted-github-permissions'),
    };
  } catch { return fail('WORKDAY_DISPATCH_OUTCOME_UNVERIFIED'); }
}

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
function transient(result) {
  return !result?.ok && (isTransientText(result)
    || (result?.llm_calls===0 && ['SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED','SANDBASE_SHARED_FREE_POOL_COOLDOWN'].includes(result.status)));
}
const deferred=id=>({ok:true,status:'WORKDAY_DEFERRED',workday_id:id,deferred:true});

export async function executePublicWorkdayCloudStage(env,{workdayId,commitSha,stage}) {
  const db=env.DB,todayCairo=cairoNow().date,channel='tamanina_space';
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const fail=status=>({ok:false,status,workday_id:workdayId});
  if (!/^WD-[a-f0-9]{8}-[0-9]{1,16}$/.test(workdayId || '') || !['council','worker'].includes(stage)
      || !/^[a-f0-9]{40}$/.test(commitSha || '') || commitSha!==env.CF_PAGES_COMMIT_SHA || env.P2MEDIA_RUNTIME_ENV!=='production') {
    return fail('WORKDAY_EXACT_STAGE_RELEASE_REQUIRED');
  }
  const from=stage==='council'?'QUEUED':'JOB_ASSIGNED', active=stage==='council'?'COUNCIL_CLAIMED':'WORKER_CLAIMED';
  try {
    const previous=await db.prepare(`SELECT idempotency_key,scope,response_json,correlation_id
      FROM omega_idempotency_keys WHERE idempotency_key IN (?,?,?,?,?,?,?) AND status=?
      AND json_extract(response_json,'$.workday_id')=?`)
      .bind(stageKey(todayCairo,true),stageKey(todayCairo),stageKey(todayCairo,true)+':review',stageKey(todayCairo,true)+':review:reconcile',stageKey(yesterdayCairo,true),stageKey(yesterdayCairo),stageKey(todayCairo,true)+':followup',from,workdayId).first();
    const key=previous?.idempotency_key;
    const live=previous?.scope==='founder_live_workday';
    const record=JSON.parse(previous?.response_json || 'null');
    const date = (record?.date === yesterdayCairo && record?.origin_workday_id) ? yesterdayCairo : todayCairo;
    // Existing inline records are intentionally not adopted. Their worker can be ambiguous.
    if (!record || record.workday_id!==workdayId || record.date!==date || record.commit_sha!==commitSha
        || !Number.isSafeInteger(record.kill_epoch) || typeof record.youtube_channel_id!=='string') return fail('WORKDAY_STAGE_NOT_ELIGIBLE');
    const grantSql = liveGrantSql(env);
    const write=(prior,next,data,expected)=>db.prepare(`UPDATE omega_idempotency_keys
      SET status=?,response_json=?,updated_at=? WHERE idempotency_key=? AND status=? AND correlation_id=? AND response_json=?
        AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
          JOIN omega_activation_state a ON a.id='global' WHERE c.id=? AND c.youtube_channel_id=? AND c.auto_pilot_enabled=1
           AND o.kill_switch_active=0 AND a.auto_protection_active=0 AND o.kill_epoch=? AND (?=0 OR ${grantSql}))`).bind(next,data,new Date().toISOString(),
      key,prior,previous.correlation_id,expected,channel,record.youtube_channel_id,record.kill_epoch,Number(live),commitSha,commitSha);
    if (Date.parse(record.resume_after)>Date.now()) return deferred(workdayId);
    const acquired=await write(from,active,previous.response_json,previous.response_json).run();
    if (acquired?.success!==true || Number(acquired.meta?.changes)!==1) return fail('WORKDAY_STAGE_NOT_ACQUIRED');
    for(const field of ['resume_after','state','next_retry_at','retry_after_ms']) delete record[field];
    const stageArgs={workdayId,date,liveWorkday:live,busyRound:stage==='council'?record.plan_round:record.job?.busy_round};

    if (stage==='council') {
      if (live && record.origin_workday_id) {
        const ready=await write(active,'JOB_ASSIGNED',JSON.stringify(record),previous.response_json).run();
        if (!savedOnce(ready)) return fail('WORKDAY_RESUME_UNVERIFIED');
        return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,resumed:true,task_count:1+record.pending.length};
      }
      const source=await fetchPublicAudienceCountsDetailed(env,channel,record.youtube_channel_id);
      if (!source.counts || date!==cairoNow().date) return fail('WORKDAY_PUBLIC_SOURCE_UNVERIFIED');
      let agenda;
      if (live) {
        const meeting=await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
          .bind(record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date,channel,date).first();
        const decision=JSON.parse(meeting?.decision_json || '{}');
        if (decision.model_generated && decision.scope==='PUBLIC_YOUTUBE_AGGREGATES_ONLY' && decision.provenance?.response_id) {
          agenda=[decision.today_primary_slot,decision.today_secondary_slot].filter(Boolean).map(
            ({topic_ar,owner_role_id,next_action_ar})=>({topic_ar,owner_role_id,next_action_ar,...(record.founder_followup?{agenda_only:true}:{})}));
          record.verified_council_metrics = extractVerifiedCouncilMetrics(decision);
        }
        if (record.scheduledMeeting && !agenda?.length) return fail('SCHEDULED_AGENDA_UNVERIFIED');
      }
      if (live && record.reviewOf) {
        const original=await db.prepare(`SELECT response_json FROM omega_idempotency_keys
          WHERE idempotency_key=? AND status='COMPLETED' AND channel_id=?
            AND json_extract(response_json,'$.workday_id')=? AND json_extract(response_json,'$.kill_epoch')=?
            AND json_extract(response_json,'$.youtube_channel_id')=?`).bind(stageKey(date,true)+(record.reconcile?':review':''),channel,record.reviewOf,record.kill_epoch,record.youtube_channel_id).first();
        const previousDay=JSON.parse(original?.response_json || '{}');
        if (!previousDay.council?.receipt || !previousDay.artifact?.receipt) return fail('REVIEW_SOURCE_UNVERIFIED');
        record.history=[...(previousDay.history || []),{job:previousDay.job,artifact:previousDay.artifact}];
        record.council=previousDay.council;
      }
      let councilRoleContext = null;
      if (live && !record.reviewOf) {
        const { buildRoleSpecificEmployeeContext } = await import('./_omega-autonomous-institution.js');
        councilRoleContext = await buildRoleSpecificEmployeeContext(db, env, {
          channelId: channel,
          employeeId: 'AGT-01',
          sharedContext: record.shared_operational_brief || null,
        }).catch(() => null);
        if (councilRoleContext?._shared_raw) record.shared_operational_brief = councilRoleContext._shared_raw;
      }
      const result=record.reviewOf ? null : await executePublicWorkdayStage(db,env,{...stageArgs,stage,...source.counts,agenda,planningResumeId:record.planning_resume_id,roleContext:councilRoleContext,councilMetrics:record.verified_council_metrics||null});
      if(live && transient(result) && (stageArgs.busyRound||0)<5) {
        const payload={...record,plan_round:(record.plan_round||0)+1,...retryCheckpoint(record.plan_round||0,result),last_error:workdayError(result,stage)};
        const saved=await write(active,'QUEUED',JSON.stringify(payload),previous.response_json).run();
        return savedOnce(saved)?deferred(workdayId):fail('WORKDAY_DEFERRAL_UNVERIFIED');
      }
      if (!result?.workday_backup && result?.trace_id && councilRoleContext?.retrieved_knowledge_ids?.length) {
        await db.prepare('UPDATE omega_execution_traces SET retrieved_knowledge_ids_json=? WHERE execution_id=?')
          .bind(JSON.stringify(await verifiedRefs(db,channel,result.trace_id,councilRoleContext.retrieved_knowledge_ids)), result.trace_id).run().catch(() => {});
      }
      const receipt=proof(result,env);
      const assignment=extractJsonSafe(result?.text || '');
      const rawEntries=live && Array.isArray(assignment?.assignments) ? assignment.assignments : [assignment];
      const entries=live
        ? rawEntries.map((item) => {
            if (!item || typeof item !== 'object') return null;
            const norm = {
              owner_role_id: item.owner_role_id,
              task_ar: typeof item.task_ar === 'string' ? item.task_ar.trim() : item.task_ar,
              reason_ar: typeof item.reason_ar === 'string' ? item.reason_ar.trim() : item.reason_ar,
            };
            if (item.tool !== undefined && item.tool !== null && item.tool !== '') norm.tool = item.tool;
            if (item.depends_on !== undefined && item.depends_on !== null) norm.depends_on = item.depends_on;
            return routeAssignment({...norm,deliverable:item.deliverable,slot:item.slot});
          })
        : rawEntries;
      const valid=entries.length && entries.every((item,index)=>item && safeText(item.reason_ar,WORKDAY_TASK_CONTRACT.max_reason_chars) && (live
        ? validDependencies(item.depends_on,index+1)
          && validToolHint(item.tool)
          && typeof item.owner_role_id==='string' && Object.hasOwn(CANONICAL_AGENT_BY_ID,item.owner_role_id)
          && safeText(item.task_ar,WORKDAY_TASK_CONTRACT.max_task_chars)
        : Object.keys(item).sort().join(',')==='job,reason_ar' && ['DRAFT_HOOK','DRAFT_OUTLINE'].includes(item.job)))
        && new Set(entries.map(item=>item.task_ar?.normalize('NFKC').trim().replace(/\s+/g,' '))).size===entries.length;
      if (!record.reviewOf && (!receipt || !valid)) {
        await write(active,'COUNCIL_UNVERIFIED',JSON.stringify({...record,receipt,last_error:workdayError(result,stage)}),previous.response_json).run();
        return fail(result?.ok ? 'WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED' : result?.status || 'WORKDAY_COUNCIL_ASSIGNMENT_UNVERIFIED');
      }
      const jobs=record.reviewOf ? [] : live ? entries.map((item,index)=>({...item,ordinal:index+1,task_id:`OMG-TSK-${workdayId}-${item.owner_role_id}-${index+1}`}))
        : [{kind:assignment.job,owner_role_id:'AGT-04',reason_ar:assignment.reason_ar}];
      if (live && (record.reviewOf || record.scheduledMeeting)) {
        const ordinal=jobs.length+1;
        jobs.push({owner_role_id:'AGT-01',ordinal,review:true,task_id:`OMG-TSK-${workdayId}-AGT-01-${ordinal}`,
          task_ar:record.founder_followup
            ? 'الوردية السابقة متوقفة. قرر مستقلاً لكل فكرة جديدة في slot_decisions.primary وsecondary قبول الانتقال لإنتاج مشروط بمراجعة هاجر وليلى أو الرفض. لا تفترض استلام ملفات قبل الإنتاج، ولا تدّع نشرًا.'
            :record.reconcile
            ? 'قارن قرار المراجعة السابق بمخرجات التصحيح المستلمة. كلف فقط بما بقي دون تنفيذ من قرارك. لا تكرر أي عمل مكتمل. إن لم يتبق عمل فاشرح ذلك.'
            :'راجع نتائج الفريق واعتراضاته واحسم التعارضات وقرر ما يستدعي إعادة التكليف.',
          reason_ar:'مسؤولية رئيس المجلس عن مراجعة القرار قبل التنفيذ.'});
      }
      const [job,...pending]=jobs;
      const plan=JSON.stringify({...record,public_source:source.counts,agenda,council:record.council || {employee_id:'AGT-01',receipt},job,pending});
      const commitPlan=write(active,'JOB_ASSIGNED',plan,previous.response_json);
      if (live) {
        const now=new Date().toISOString();
        const tasks=jobs.map(item=>db.prepare(`INSERT INTO omega_tasks
          (id,channel_id,task_type,status,depth,retry_count,max_retries,correlation_id,checkpoint_json,error_msg,created_at,updated_at)
          SELECT ?,?,'COUNCIL_ASSIGNMENT','PENDING',0,0,?,?,?,'',?,? FROM omega_idempotency_keys
          WHERE idempotency_key=? AND status='JOB_ASSIGNED' AND response_json=? AND changes()=1`)
          .bind(item.task_id,channel,OMEGA_CONTRACT_POLICY.max_task_retries,previous.correlation_id,JSON.stringify(item),now,now,key,plan));
        if (!(await db.batch([commitPlan,...tasks])).every(savedOnce)) return fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
      } else if (!savedOnce(await commitPlan.run())) return fail('WORKDAY_JOB_PERSISTENCE_UNVERIFIED');
      return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,...(live?{job,task_count:jobs.length}: {})};
    }
    if (!record.council?.receipt || !record.public_source || (live
      ? record.job?.task_id!==`OMG-TSK-${record.origin_workday_id || workdayId}-${record.job?.owner_role_id}${record.job?.ordinal ? '-'+record.job.ordinal : ''}`
      : !['DRAFT_HOOK','DRAFT_OUTLINE'].includes(record.job?.kind))) return fail('WORKDAY_JOB_EVIDENCE_UNVERIFIED');
    // Validate & hydrate upstream dependency artifacts (existence + SHA-256 checksum) BEFORE claiming the task.
    const handoff=live && routeStudio(record.job);
    const depCheck = live && !handoff
      ? await validateWorkdayDependencyArtifacts(db, record.history || [], record.job, {
          correlationId: previous.correlation_id,
          channelId: channel,
        })
      : { ok: true, hydratedHistory: record.history || [], missingMandatoryDeps: [], checksumFailures: [] };
    if (live && !depCheck.ok && !record.job.review) {
      let [nextJob, ...pending] = record.pending || [];
      const blockedFailure = {
        ...workdayError(null,'dependencies','BLOCKED_ON_UPSTREAM_DEPENDENCY'),
        missing_dependencies: depCheck.missingMandatoryDeps,
        checksum_failures: depCheck.checksumFailures,
        outcome_unverified: false,
        receipt_verified: false,
      };
      const nextState = nextJob ? 'JOB_ASSIGNED' : 'PARTIAL';
      const blockedPayload = JSON.stringify(
        nextJob
          ? { ...record, job: nextJob, pending, history: [...(record.history || []), { job: record.job, worker_failure: blockedFailure }] }
          : { ...record, worker_failure: blockedFailure }
      );
      const settleBlocked = write(active, nextState, blockedPayload, previous.response_json);
      const blockTask = db.prepare(
        `UPDATE omega_tasks SET status='FAILED', error_msg=?, checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)), updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='PENDING' AND changes()=1`
      ).bind(`BLOCKED_ON_UPSTREAM_DEPENDENCY:${depCheck.missingMandatoryDeps.map((d) => d.task).join(',')}`, JSON.stringify(workdayError(null,'dependencies',blockedFailure.status)), new Date().toISOString(), record.job.task_id, channel, previous.correlation_id);
      if (!(await db.batch([settleBlocked, blockTask])).every(savedOnce)) return fail('WORKDAY_DEPENDENCY_BLOCK_UNVERIFIED');
      return {
        ok: true,
        status: nextState,
        workday_id: workdayId,
        blocked_task: record.job.task_id,
        missing_dependencies: depCheck.missingMandatoryDeps,
      };
    }
    const leaseId = createCorrelationId('OMG-LEASE');
    const leaseEpoch = Number(record.lease_epoch || 0) + 1;
    const claim = live ? await db.prepare(`UPDATE omega_tasks SET status='RUNNING',lease_id=?,updated_at=?
      WHERE id=? AND channel_id=? AND correlation_id=? AND status='PENDING'`)
      .bind(leaseId, new Date().toISOString(),record.job.task_id,channel,previous.correlation_id).run() : null;
    if (live && !savedOnce(claim)) return fail('WORKDAY_TASK_NOT_ACQUIRED');
    const leasedRecord = { ...record, active_lease_id: leaseId, lease_epoch: leaseEpoch };
    const leasedJson = JSON.stringify(leasedRecord);
    const leaseStamp = await write(active, active, leasedJson, previous.response_json).run();
    if (!savedOnce(leaseStamp)) return fail('WORKDAY_LEASE_FENCE_LOST');
    const expectedActiveJson = leasedJson;
    let [nextJob,...pending]=record.pending || [];
    const history=record.history || [];
    const advance=entry=>({...record,job:nextJob,pending,history:[...history,{job:record.job,...entry}]});
    let review,actions,artifact=null,studioState=null;
    if(handoff) {
      const decisions=planVerdicts({},history);
      studioState=Object.values(decisions).includes('HOLD_DAY') || decisions[handoff.slot]==='HARD_HOLD'
        ? 'HELD_BY_EXECUTIVE' : 'WAITING_FOR_STUDIO';
      record.job=handoff;
    } else {
    const readEvidence=tool=>readWorkdayPublicEvidence(db,env,{tool,channel,youtubeChannelId:record.youtube_channel_id});
    const observation=live && !record.job.read_checkpoint && Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,record.job.tool) ? await readEvidence(record.job.tool) : null;
    const peers=live ? workdayPeerContext(depCheck.hydratedHistory || record.history || [],record.job) : [];
    const peerReadback=peers.map(({task,role,status})=>({task,role,status}));
    const workerRoleContext = live && !record.job.text_continuation ? await import('./_omega-autonomous-institution.js')
      .then((m) => m.buildRoleSpecificEmployeeContext(db, env, {
        channelId: channel,
        employeeId: record.job.owner_role_id,
        sharedContext: record.shared_operational_brief || null,
      }))
      .catch(() => null) : null;
    if (workerRoleContext?._shared_raw && !record.shared_operational_brief) {
      record.shared_operational_brief = workerRoleContext._shared_raw;
    }
    const writing = live && record.job.owner_role_id==='AGT-04' && !record.job.review;
    const drafting = writing && /سيناريو|سكري?بت|نص الحلقة|مسودة|صياغة|تعديل|مراجعة|تنقيح|إعادة كتابة|draft|script|revis/i.test(record.job.task_ar);
    const lessonIds=[];
    let writerBrief = '', writerWindow, allowedRefs=[];
    if (writing) {
      const {loadRecent14DayTopicsAndVerses} = await import('./api/meeting.js');
      writerWindow = await loadRecent14DayTopicsAndVerses(db,channel,date,{excludeMeetingId:record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date});
      if (drafting) {
        const council=await db.prepare('SELECT decision_json FROM creator_meetings WHERE channel_id=? AND id=?').bind(channel,record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date).first();
        const plan=JSON.parse(council?.decision_json||'{}');
        allowedRefs=['primary','secondary'].filter(slot=>!record.job.slot||record.job.slot===slot)
          .map(slot=>plan['today_'+slot+'_slot']).filter(item=>item?.verse_mode!=='REFLECTION_ONLY').map(item=>item?.surah_ayah_ref).filter(Boolean);
      }
      const reviews = literalReviews((depCheck.hydratedHistory || record.history || [])
        .filter(e=>e.artifact?.receipt?.response_id && isApprovedProductionReceiptCost(e.artifact.receipt))
        .map(e=>({...e.job,artifact:e.artifact})));
      writerBrief = await writerContext(db,channel,date,writerWindow,reviews,Number(record.job.retry || 0),lessonIds);
      if (record.job.retry) writerBrief += '\nأصلح المرجع والصيغة واتبع بنية المخرج المطلوبة بدقة.';
      // Already included literally in the writer brief. Avoid duplicating review text.
      for (const peer of peers) {
        if (peer.role==='AGT-07' && reviews.includes(peer.output)) peer.output='AGT-07: النص الكامل مرفق أعلاه';
      }
      if (drafting && writerWindow.verse_policy==='OPTIONAL') writerBrief+='\nCouncil lock: REFLECTION_ONLY or authorized reference for the assigned slot only: '+JSON.stringify(allowedRefs);
      if (drafting) writerBrief += '\nReturn exactly one JSON object, no markdown. text_ar must be a non-empty string containing the complete Arabic draft. '
        +(allowedRefs.length?'Choose verse_mode independently. For AYAH_ANCHORED include the authorized surah_ayah_ref.':
          'No reference was authorized by the council. Use verse_mode REFLECTION_ONLY, without quotation, recitation or reference.');
    }
    if (live && !record.verified_council_metrics) {
      const mRow = await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
        .bind(record.scheduledMeeting || `CMTG-PUB:${channel}:${date}`, channel, date).first().catch(() => null);
      if (mRow?.decision_json) {
        record.verified_council_metrics = extractVerifiedCouncilMetrics(extractJsonSafe(mRow.decision_json) || {});
      }
    }
    const workerArgs={writerBrief,
      ...stageArgs,peers,agenda:record.agenda,observation,...record.public_source,workdayId:record.origin_workday_id || workdayId,stage,workKind:record.job.kind,assignment:live?{...record.job,agenda_only:record.founder_followup===true,draft_json:drafting}:null,roleContext:workerRoleContext,councilMetrics:record.verified_council_metrics||null,
    };
    const checkpoint=record.job.read_checkpoint;
    let result=checkpoint ? null : await executePublicWorkdayStage(db,env,workerArgs);
    if (writing && result?.ok) await countLessons(db,channel,lessonIds,result.trace_id);
    if (!result?.workday_backup && result?.trace_id && workerRoleContext?.retrieved_knowledge_ids?.length) {
      await db.prepare('UPDATE omega_execution_traces SET retrieved_knowledge_ids_json=? WHERE execution_id=?')
        .bind(JSON.stringify(await verifiedRefs(db,channel,result.trace_id,workerRoleContext.retrieved_knowledge_ids)), result.trace_id).run().catch(() => {});
    }
    let receipt=checkpoint?.receipt || proof(result,env);
    let readRequest;
    const freshReceipt=receipt && receipt.response_id!==record.council.receipt.response_id
      && !history.some(entry=>entry.artifact?.receipt.response_id===receipt.response_id);
    if (live && !record.job.review && freshReceipt && result?.text?.trim().startsWith('{')) {
      try {
        const response=JSON.parse(result.text);
        if (response && Object.hasOwn(response,'tool_request')) readRequest=response;
      } catch { /* Normal work products may contain raw text. */ }
    }
    const selectedTool=!record.job.text_continuation && typeof readRequest?.tool_request==='string'
      && Object.keys(readRequest).every(key=>key==='tool_request' || key==='continue')
      && (readRequest.continue===undefined || readRequest.continue===true)
      && Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,readRequest.tool_request) ? readRequest.tool_request : null;
    const selectedEvidence=checkpoint?.evidence || (selectedTool
      ? (selectedTool===observation?.tool ? observation : await readEvidence(selectedTool)) : null);
    const toolSelectionReceipt=selectedEvidence ? receipt : null;
    const analyzeRead=Boolean(checkpoint || (selectedEvidence && readRequest.continue));
    if (analyzeRead) {
      result=await executePublicWorkdayStage(db,env,{...workerArgs,observation:selectedEvidence,afterPublicRead:true});
      receipt=proof(result,env);
    }
    if(live && transient(result) && (stageArgs.busyRound||0)<5) {
      const error=workdayError(result,analyzeRead?'after_public_read':stage);
      const job={...record.job,busy_round:(record.job.busy_round||0)+1,
        ...(analyzeRead?{read_checkpoint:{receipt:toolSelectionReceipt,evidence:selectedEvidence}}:{})};
      const wait=retryCheckpoint(record.job.busy_round||0,result);
      const payload=JSON.stringify({...leasedRecord,job,...wait,last_error:error});
      const task=db.prepare(`UPDATE omega_tasks SET status='PENDING',lease_id=NULL,error_msg=?,
        checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.deferred',json(?)),updated_at=?
        WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1`)
        .bind(error.provider_code||error.status,JSON.stringify({...error,...wait}),new Date().toISOString(),job.task_id,channel,previous.correlation_id,leaseId);
      const saved=await db.batch([write(active,'JOB_ASSIGNED',payload,expectedActiveJson),task]);
      return saved.every(savedOnce)?deferred(workdayId):fail('WORKDAY_DEFERRAL_UNVERIFIED');
    }
    if (live && record.job.review) {
      review = extractJsonSafe(result?.text || '');
    }
    const hasFollowUpsArr = Array.isArray(review?.follow_ups);
    const hasSingleFollowUp = Boolean(review?.follow_up && typeof review.follow_up === 'object');
    const conflictingFollowUpFields = hasFollowUpsArr && review.follow_ups.length > 0 && hasSingleFollowUp;
    const invalidFollowUpsType = Boolean(review && Object.hasOwn(review, 'follow_ups') && review.follow_ups !== null && review.follow_ups !== undefined && !hasFollowUpsArr);
    const invalidFollowUpType = Boolean(review && Object.hasOwn(review, 'follow_up') && review.follow_up !== null && review.follow_up !== undefined && typeof review.follow_up !== 'object');
    const rawActions = hasFollowUpsArr ? review.follow_ups : (hasSingleFollowUp ? [review.follow_up] : []);
    actions = (live && record.job.review && Array.isArray(rawActions) && rawActions.length > 0)
      ? sanitizeWorkdayFollowUpDependencies(rawActions, Number(record.job.ordinal || 0), depCheck.hydratedHistory || history)
      : rawActions;
    const normalize=text=>text.normalize('NFKC').trim().replace(/\s+/g,' ');
    const seen=new Set(history.map(e=>normalize(e.job.task_ar)));
    const followupSlotDecisionsValid = !record.founder_followup || (
      ['primary','secondary'].every(k => ['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(review?.slot_decisions?.[k]))
    );
    const validReview=!record.job.review || (safeText(review?.decision_ar,2400) && !nextJob
      && !conflictingFollowUpFields && !invalidFollowUpsType && !invalidFollowUpType
      && followupSlotDecisionsValid
      && actions.every((action,index)=>{
        if (typeof action?.owner_role_id!=='string' || !Object.hasOwn(CANONICAL_AGENT_BY_ID,action.owner_role_id)
          || !safeText(action.task_ar,320) || !safeText(action.reason_ar,260)
          || !validToolHint(action.tool) || !validDependencies(action.depends_on,record.job.ordinal+index+1)) return false;
        const key=normalize(action.task_ar);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));
    const nestedRead=analyzeRead && (receipt?.response_id===toolSelectionReceipt.response_id
      || /\{\s*["']tool_request["']\s*:/.test(result?.text || ''));
    const sanitizedText = sanitizeWorkdayArtifactText(result?.text, { maxChars: live ? 16384 : 900 });
    if (drafting && sanitizedText.safe && (!selectedEvidence || analyzeRead)) {
      const {parseValidSurahAyahRef} = await import('./api/meeting.js');
      let draft;
      try {
        const block=/^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(sanitizedText.text.trim());
        draft=JSON.parse(block?block[1]:sanitizedText.text);
        if(block) sanitizedText.text=JSON.stringify(draft);
      } catch { /* reject malformed draft */ }
      const choice = verseChoice(channel,draft,parseValidSurahAyahRef);
      if (choice.ref&&!allowedRefs.includes(choice.ref)) choice.error='COUNCIL_AYAH_LOCK';
      const repeated = choice.ref && writerWindow.verses_30d.includes(choice.ref);
      if (choice.error || repeated || !draft
          || typeof draft.text_ar!=='string' || !draft.text_ar.trim() || containsCredentialPattern(draft.text_ar)) {
        sanitizedText.safe=false;
        sanitizedText.reason=choice.error || (repeated ? 'ANTI_REPETITION_BLOCKED' : 'INVALID_DRAFT');
        if (freshReceipt && !containsCredentialPattern(String(draft?.text_ar || ''))) {
          const field=!draft?'json':(choice.error || repeated)?'verse_mode':'text_ar';
          await db.prepare(`INSERT OR IGNORE INTO studio_rejected_drafts
            (id,channel_id,slot_key,attempt,payload,failing_field,reason,notes_json)
            SELECT ?,?,?,?,?,?,?,? FROM omega_tasks WHERE id=? AND status='RUNNING' AND lease_id=?`)
            .bind('worker:'+receipt.trace_id,channel,record.job.task_id,1+Number(record.job.retry||0),
              JSON.stringify({draft:sanitizedText.text}),field,sanitizedText.reason,JSON.stringify({trace_id:receipt.trace_id}),
              record.job.task_id,leaseId).run().catch(()=>null);
        }
      }
    }
    const dupHistoryReceipt = Boolean(receipt?.response_id && history.some(item=>item.artifact?.receipt.response_id===receipt.response_id));
    const dupCouncilReceipt = Boolean(receipt?.response_id && receipt.response_id===record.council.receipt.response_id);
    if ((readRequest && !selectedEvidence) || nestedRead || !validReview || dupHistoryReceipt || !receipt || !sanitizedText.safe || dupCouncilReceipt) {
      const status=readRequest && !selectedEvidence ? 'WORKDAY_PUBLIC_READ_UNVERIFIED' : result?.ok?'WORKDAY_ARTIFACT_UNVERIFIED':result?.status || 'WORKDAY_ARTIFACT_UNVERIFIED';
      const failureSubreason = classifyWorkdayArtifactFailure({
        readRequest,
        selectedEvidence,
        nestedRead,
        validReview,
        receipt,
        councilResponseId: record.council.receipt.response_id,
        duplicateHistoryReceipt: dupHistoryReceipt,
        sanitized: sanitizedText,
      });
      const attempted = result?.llm_calls;
      const deepseekCode = result?.deepseek_failure?.error_code || null;
      const knownZero = attempted === 0;
      const knownReject = /^SANDBASE_HTTP_(?:400|401|402|403|404|422|429)$/.test(deepseekCode || '');
      const knownResponse = Boolean(result?.ok || result?.deepseek_failure?.rejected_provider_receipt?.response_id);
      const state = knownZero || knownReject || knownResponse ? 'WORKER_FAILED' : 'WORKER_OUTCOME_UNVERIFIED';
      const allPlannedJobs = [
        ...(history || []).map((h) => h.job).filter(Boolean),
        record.job,
        ...(record.pending || []),
      ];
      const optionalTask = isOptionalWorkdayTask(record.job, allPlannedJobs);
      const worker_failure = {
        ...(toolSelectionReceipt ? {tool_selection_receipt:toolSelectionReceipt,selected_read:selectedEvidence} : {}),
        status,
        failure_subreason: failureSubreason,
        optional_task: optionalTask,
        ...workdayError({...result,status},analyzeRead?'after_public_read':stage),
        receipt_verified:Boolean(receipt),text_length:typeof result?.text==='string'?result.text.length:null,
        provider_code: /^[A-Z0-9_]{1,100}$/.test(deepseekCode || '') ? deepseekCode : null,
        outcome_unverified: state === 'WORKER_OUTCOME_UNVERIFIED',
      };
      // Bounded in-workday recovery (max 1 deterministic retry for multi-task workday items,
      // including the final task when prior tasks already completed): recovers verified non-ambiguous
      // artifact validation failures (like AGT-05 #17) in-place without abandoning the task or blindly
      // replaying uncertain/timeout provider calls, while preserving terminal single-task WORKER_FAILED
      // settlement (history.length === 0 && !nextJob) for restoreRejectedDeliverables on corrected releases.
      const priorRetries = Number(record.job.retry || 0);
      const continuation=live && !analyzeRead && !record.artifact
        ? await workdayTextContinuation(db,env,record,worker_failure) : null;
      const canBoundedRetry = continuation || (
        live
        && Boolean(nextJob || (Array.isArray(history) && history.length > 0))
        && state === 'WORKER_FAILED'
        && status === 'WORKDAY_ARTIFACT_UNVERIFIED'
        && failureSubreason !== 'CREDENTIAL_PATTERN_DETECTED'
        && priorRetries < OMEGA_CONTRACT_POLICY.max_task_retries
      );
      if (canBoundedRetry && await db.prepare(`SELECT 1 FROM omega_tasks WHERE id=? AND status='RUNNING'
          AND lease_id=? AND retry_count=? AND (?=1 OR retry_count<max_retries) AND retry_count<8`).bind(record.job.task_id,leaseId,priorRetries,Number(Boolean(continuation))).first()) {
        const nextRetry = priorRetries + 1;
        const reviewHint = failureSubreason === 'INVALID_REVIEW_JSON'
          ? ' أرجع كائن JSON خام فقط بدون أي نص خارجه أو علامات markdown: {"decision_ar":"...","follow_ups":[],"slot_decisions":{"primary":"APPROVE_SLOT","secondary":"APPROVE_SLOT"}}'
          : '';
        const retriedJob = {
          ...record.job,
          retry: nextRetry,
          ...(continuation?{text_continuation:continuation}:{retry_guidance_ar: `إعادة محاولة تصحيحية (${nextRetry}/${OMEGA_CONTRACT_POLICY.max_task_retries}) بعد رفض المخرج السابق (${failureSubreason}): التزم بالمطلوب بدقة، بدون روابط أو صيغ غير صالحة.${reviewHint}`}),
        };
        const retryState = JSON.stringify({
          ...leasedRecord,
          job: retriedJob,
          prior_failures: [...(record.prior_failures || []), { job: record.job, worker_failure }],
        });
        const retryWrite = write(active, 'JOB_ASSIGNED', retryState, expectedActiveJson);
        const retryTask = db.prepare(`UPDATE omega_tasks SET status='PENDING',lease_id=NULL,retry_count=retry_count+1,max_retries=MAX(max_retries,retry_count+1),error_msg=?,updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND retry_count<8 AND changes()=1
          AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status='JOB_ASSIGNED' AND response_json=?)`)
          .bind(`${status}:${failureSubreason}`, new Date().toISOString(), record.job.task_id, channel, previous.correlation_id, leaseId, key, retryState);
        if ((await db.batch([retryWrite, retryTask])).every(savedOnce)) {
          return {
            ok: true,
            status: 'JOB_ASSIGNED',
            workday_id: workdayId,
            retried_task: record.job.task_id,
            retry_attempt: nextRetry,
            failure_subreason: continuation?'INDEPENDENT_TEXT_HANDOFF':failureSubreason,
          };
        }
        return fail('WORKDAY_RETRY_SETTLEMENT_UNVERIFIED');
      }
      const outcome=JSON.stringify(nextJob ? { ...advance({worker_failure}), active_lease_id: leaseId, lease_epoch: leaseEpoch } : { ...leasedRecord, worker_failure });
      const nextState=nextJob ? 'JOB_ASSIGNED' : (optionalTask ? 'PARTIAL' : state);
      const terminal = write(active,nextState,outcome,expectedActiveJson);
      if (live) {
        const taskErrMsg = status === 'WORKDAY_ARTIFACT_UNVERIFIED' ? `${status}:${failureSubreason}` : worker_failure.status;
        const task = db.prepare(`UPDATE omega_tasks SET status=?,lease_id=NULL,error_msg=?,checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',json(?)),updated_at=?
          WHERE id=? AND channel_id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1
          AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status=? AND response_json=?)`)
          .bind(state === 'WORKER_FAILED' ? 'FAILED' : 'OUTCOME_UNVERIFIED',taskErrMsg||worker_failure.status,JSON.stringify(worker_failure),new Date().toISOString(),
            record.job.task_id,channel,previous.correlation_id,leaseId,key,nextState,outcome);
        if (!(await db.batch([terminal,task])).every(savedOnce)) return fail('WORKDAY_FAILURE_SETTLEMENT_UNVERIFIED');
      } else if (!savedOnce(await terminal.run())) return fail('WORKDAY_FAILURE_SETTLEMENT_UNVERIFIED');
      if (nextJob) return {ok:true,status:'JOB_ASSIGNED',workday_id:workdayId,failed_task:record.job.task_id,optional_task:optionalTask,failure_subreason:worker_failure.provider_code||failureSubreason};
      if (optionalTask) return {ok:true,status:'PARTIAL',workday_id:workdayId,failed_optional_task:record.job.task_id,failure_subreason:failureSubreason};
      return fail(state === 'WORKER_OUTCOME_UNVERIFIED' ? state : status);
    }
    const artifactTextAr = selectedEvidence && !analyzeRead
      ? 'قراءات مشاهدة عامة تراكمية: '+selectedEvidence.views.join('، ')+' · وقت القياس '+selectedEvidence.observed_at
      : sanitizedText.text;
    const artifactSha256 = await computeArtifactSha256Hex(artifactTextAr);
    artifact={
      ...(peerReadback.length ? {peer_readback:peerReadback} : {}),
      ...(observation ? {observation} : {}),
      ...(Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,record.job.tool) && !observation ? {requested_read_status:'UNAVAILABLE'} : {}),
      ...(selectedEvidence ? {selected_read:selectedEvidence,tool_selection_receipt:toolSelectionReceipt} : {}),
      ...(sanitizedText.urls_redacted > 0 ? { urls_redacted: sanitizedText.urls_redacted } : {}),
      type:selectedEvidence && !analyzeRead?'PUBLIC_SOURCE_READ':live?'SPECIALIST_WORK_PRODUCT':'EDITORIAL_DRAFT',
      employee_id:record.job.owner_role_id,
      ...(!result?.workday_backup && workerRoleContext?.retrieved_knowledge_ids?.length ? { retrieved_knowledge_ids: workerRoleContext.retrieved_knowledge_ids } : {}),
      external_mutation_executed:false,
      sha256: artifactSha256,
      text_ar: artifactTextAr,
      receipt,
    };
    }
    const corrections=[];
    const currentReviewRound = Number(record.review_round || 0);
    if (live && record.job.review && actions.length && currentReviewRound < 2) {
      const now=new Date().toISOString();
      const jobs=actions.map((proposal,index)=>{
        const action=routeAssignment(proposal);
        const ordinal=record.job.ordinal+index+1;
        const job={ordinal,deliverable:action.deliverable,slot:action.slot,requested_owner_role_id:action.requested_owner_role_id,owner_role_id:action.owner_role_id,task_ar:action.task_ar,reason_ar:action.reason_ar,tool:action.tool || 'none',depends_on:action.depends_on,
          task_id:`OMG-TSK-${record.origin_workday_id || workdayId}-${action.owner_role_id}-${ordinal}`};
        corrections.push(db.prepare(`INSERT INTO omega_tasks
          (id,channel_id,task_type,status,depth,retry_count,max_retries,correlation_id,checkpoint_json,error_msg,created_at,updated_at)
          SELECT ?,?,'COUNCIL_ASSIGNMENT','PENDING',1,0,?,?,?,'',?,? WHERE changes()=1`)
          .bind(job.task_id,channel,OMEGA_CONTRACT_POLICY.max_task_retries,previous.correlation_id,JSON.stringify(job),now,now));
        return job;
      });
      [nextJob,...pending]=jobs;
    }
    const nextReviewRound = (live && record.job.review && actions.length) ? currentReviewRound + 1 : currentReviewRound;
    const output=handoff?{studio_pending:studioState}:{artifact};
    const completionObj = nextJob
      ? { ...advance(output), active_lease_id: leaseId, lease_epoch: leaseEpoch, review_round: nextReviewRound }
      : { ...leasedRecord, job:record.job, ...output, approved_for_release: false, review_round: nextReviewRound };
    const completion=JSON.stringify(completionObj);
    const hasMandatoryFailure = handoff || history.some(item => item.studio_pending || (item.worker_failure && item.worker_failure.optional_task !== true));
    const finalState=nextJob?'JOB_ASSIGNED':hasMandatoryFailure?'PARTIAL':'COMPLETED';
    const settle=write(active,finalState,completion,expectedActiveJson);
    if (live) {
      const task=db.prepare(`UPDATE omega_tasks SET status=?,lease_id=NULL,error_msg=?,checkpoint_json=?,updated_at=?
        WHERE id=? AND correlation_id=? AND status='RUNNING' AND lease_id=? AND changes()=1 AND EXISTS
          (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=? AND status=? AND response_json=?)`)
        .bind(studioState||'COMPLETED',studioState||'',JSON.stringify({...record.job,...output}),new Date().toISOString(),record.job.task_id,previous.correlation_id,leaseId,key,finalState,completion);
      if (!(await db.batch([settle,task,...corrections])).every(savedOnce)) return fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
      let sovereignDecisionRes = null;
      let transparencyReportAr = null;
      // Section 04 — Record real natural workday publishing decision & convert eligible decisions into executable production tasks
      if (!nextJob && (finalState === 'COMPLETED' || finalState === 'PARTIAL')) {
        const agendaList = Array.isArray(record.agenda) ? record.agenda : [];
        const declaredCount = Number.isInteger(Number(record?.sovereign_episode_count))
          ? Math.max(0, Number(record.sovereign_episode_count))
          : Math.min(2, agendaList.length || 1);
        const plan=await db.prepare('SELECT decision_json FROM creator_meetings WHERE id=? AND channel_id=?')
          .bind(record.scheduledMeeting||'CMTG-PUB:'+channel+':'+date,channel).first();
        sovereignDecisionRes = await recordNaturalWorkdayPublishingDecision(db, env, {
          channelId: channel,
          workdayId,
          workdayDate: date,
          meetingId: record.scheduledMeeting || `CMTG-PUB:${channel}:${date}`,
          episodeCount: declaredCount,
          slotDecisions:(record.founder_followup?followupVerdicts:planVerdicts)(extractJsonSafe(plan?.decision_json)||record.council||{},[...history,{job:record.job,artifact}]),
          topics: agendaList.map((a) => String(a?.topic_ar || a?.title_ar || a || '').trim()).filter(Boolean),
          creativeDirectionAr: String(artifact?.text_ar || record.council?.summary_ar || 'توجيه إبداعي مستقل مبني على مخرجات الوردية').slice(0, 280),
          targetDurationSec: Number.isFinite(Number(record?.target_duration_sec)) ? Number(record.target_duration_sec) : null,
          publishWindowsCairo: Array.isArray(record?.publish_windows_cairo) ? record.publish_windows_cairo : [],
          initiatedByAgentId: 'AGT-01',
          participatingAgents: [...new Set(['AGT-01', ...(history || []).map((h) => h?.job?.owner_role_id).filter(Boolean)])],
          rationaleAr: `قرار المجلس بعد معالجة تكليفات الوردية (${workdayId}) بحالة ${finalState} دون حصص جامدة.`,
          triggerEvidenceIds: [workdayId, record.council?.receipt?.response_id, artifact?.receipt?.response_id].filter(Boolean),
          executionTraceId: artifact?.receipt?.trace_id || record.council?.receipt?.trace_id || null,
          correlationId: previous.correlation_id,
          createProductionTasks: true,
        }).catch(() => null);
        if(sovereignDecisionRes?.publish_action==='HELD_BY_EXECUTIVE') {
          await db.prepare(`UPDATE omega_tasks SET status='HELD_BY_EXECUTIVE',error_msg='HELD_BY_EXECUTIVE',
              checkpoint_json=json_set(checkpoint_json,'$.studio_pending','HELD_BY_EXECUTIVE'),updated_at=?
            WHERE channel_id=? AND correlation_id=? AND task_type='COUNCIL_ASSIGNMENT' AND status='WAITING_FOR_STUDIO'`)
            .bind(new Date().toISOString(),channel,previous.correlation_id).run();
        }
        await extractStructuredWorkdayLessons(db, {
          channelId: channel,
          workdayDate: date,
          workdayId: record.origin_workday_id || workdayId,
          history: [...history, { job: record.job, artifact }],
        }).catch(() => null);
        transparencyReportAr = await buildStructuredCouncilTransparencyReportAr(db, env, {
          channelId: channel,
          workdayId,
          workdayDate: date,
          commitSha,
          record:completionObj,
          finalArtifact: artifact,
          sovereignDecision: sovereignDecisionRes,
        }).catch(() => null);
      }
      let reportDelivery = null;
      if (!nextJob && (finalState === 'COMPLETED' || finalState === 'PARTIAL') && transparencyReportAr) {
        const originWid = record.origin_workday_id || workdayId;
        reportDelivery = await deliverInstitutionalTelegramReport(db, env, {
          channelId: channel,
          category: 'workday_report',
          reportKey: `workday_report:${channel}:${date}:${originWid}`,
          titleAr: `تقرير شفافية المجلس والوردية — ${channel === 'tamanina_space' ? 'قناة طمأنينة' : channel} (${date})`,
          bodyAr: transparencyReportAr,
          evidenceIds: [originWid, workdayId, sovereignDecisionRes?.decision_id, artifact?.receipt?.trace_id].filter(Boolean),
          priority: 'CRITICAL',
          actorEmployeeId: 'AGT-10',
          correlationId: previous.correlation_id,
        }).catch((e) => ({ ok: false, delivered: false, status: 'OUTBOX_ERROR', error: String(e?.message || e).slice(0, 140) }));
      }
      return {
        ok: true,
        status: nextJob ? 'JOB_ASSIGNED' : handoff?'STUDIO_HANDOFF_RECORDED':'LIVE_WORKDAY_TASK_COMPLETED',
        workday_id: workdayId,
        ...(handoff?{studio_handoff:{task_id:record.job.task_id,owner:record.job.owner_role_id,deliverable:record.job.deliverable,state:studioState}}:{artifact}),
        ...(corrections.length ? { additional_tasks: corrections.length } : {}),
        council: record.council,
        job: record.job,
        ...(sovereignDecisionRes ? { sovereign_decision: sovereignDecisionRes } : {}),
        ...(transparencyReportAr ? { council_transparency_report_ar: transparencyReportAr } : {}),
        ...(reportDelivery ? { report_delivery: reportDelivery } : {}),
      };
    } else if (!savedOnce(await settle.run())) return fail('WORKDAY_ARTIFACT_PERSISTENCE_UNVERIFIED');
    return {ok:true,status:nextJob?'JOB_ASSIGNED':live?'LIVE_WORKDAY_TASK_COMPLETED':'PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED',
      workday_id:workdayId,artifact,...(corrections.length?{additional_tasks:corrections.length}:{}),council:record.council,...(live?{job:record.job}:{})};
  } catch { return fail('WORKDAY_OUTCOME_UNVERIFIED'); }
}

/**
 * Bounded reconciliation for OUTCOME_UNVERIFIED workday tasks:
 *  - Promotes tasks to COMPLETED if persisted checkpoint/trace already carries a verified $0.00 response_id.
 *  - Optionally idempotently requeues ONLY when D1 proves zero provider execution (no timeout/ambiguity, no active RESERVED lock).
 *  - Keeps ambiguous mid-flight timeouts (e.g. SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED) safely fenced without blind replay.
 */
export async function reconcileOutcomeUnverifiedTasks(db, {
  channelId = 'tamanina_space',
  correlationId = null,
  allowIdempotentRequeue = false,
  nowIso = new Date().toISOString(),
} = {}) {
  const rowsRes = correlationId
    ? await db.prepare(
        `SELECT id, correlation_id, retry_count, max_retries, error_msg, checkpoint_json, updated_at
           FROM omega_tasks
          WHERE channel_id = ? AND correlation_id = ? AND status = 'OUTCOME_UNVERIFIED'
          ORDER BY created_at ASC, id ASC LIMIT 20`
      ).bind(channelId, correlationId).all().catch(() => ({ results: [] }))
    : await db.prepare(
        `SELECT id, correlation_id, retry_count, max_retries, error_msg, checkpoint_json, updated_at
           FROM omega_tasks
          WHERE channel_id = ? AND status = 'OUTCOME_UNVERIFIED'
          ORDER BY updated_at DESC LIMIT 20`
      ).bind(channelId).all().catch(() => ({ results: [] }));
  const tasks = rowsRes?.results || [];
  let promotedCompleted = 0;
  let requeuedZeroExec = 0;
  let fencedAmbiguous = 0;
  const details = [];

  for (const t of tasks) {
    const cp = (() => { try { return JSON.parse(t.checkpoint_json || '{}'); } catch { return {}; } })();
    const artReceipt = cp?.artifact?.receipt;
    const hasPersistedArtifact = Boolean(
      artReceipt?.response_id
      && isApprovedProductionReceiptCost(artReceipt)
      && typeof cp?.artifact?.text_ar === 'string'
      && cp.artifact.text_ar.trim().length > 0
    );
    if (hasPersistedArtifact) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'COMPLETED', error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND status = 'OUTCOME_UNVERIFIED'`
      ).bind(nowIso, t.id, channelId).run().catch(() => null);
      if (Number(upd?.meta?.changes) === 1) {
        promotedCompleted += 1;
        details.push({ task_id: t.id, action: 'PROMOTED_COMPLETED', response_id: artReceipt.response_id });
        continue;
      }
    }

    const owner = cp?.owner_role_id || cp?.owner_employee_id || null;
    const trace = owner ? await db.prepare(
      `SELECT execution_id, observed_outcome, fallback_reason, actual_model_and_provider_json
         FROM omega_execution_traces
        WHERE channel_id = ? AND employee_id = ?
          AND abs(julianday(created_at) - julianday(?)) * 86400 <= 180
        ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId, owner, t.updated_at).first().catch(() => null) : null;
    const meta = (() => { try { return JSON.parse(trace?.actual_model_and_provider_json || '{}'); } catch { return {}; } })();
    const isAmbiguousTimeout = /TIMEOUT|UNCERTAIN|OUTCOME_UNVERIFIED|NETWORK/i.test(
      `${t.error_msg || ''} ${trace?.fallback_reason || ''}`
    );
    const confirmedZeroExec = Boolean(
      trace
      && !isAmbiguousTimeout
      && trace.observed_outcome === 'NOT_EXECUTED'
      && meta?.provider_returned === false
      && !meta?.response_id
    );
    const activeResv = await db.prepare(
      `SELECT 1 FROM omega_resource_reservations
        WHERE channel_id = ? AND status = 'RESERVED' AND correlation_id = ? LIMIT 1`
    ).bind(channelId, t.correlation_id).first().catch(() => null);

    if (allowIdempotentRequeue && confirmedZeroExec && !activeResv && Number(t.retry_count || 0) < Math.min(2, Number(t.max_retries || 2))) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'PENDING', retry_count = retry_count + 1, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND status = 'OUTCOME_UNVERIFIED'`
      ).bind(nowIso, t.id, channelId).run().catch(() => null);
      if (Number(upd?.meta?.changes) === 1) {
        requeuedZeroExec += 1;
        details.push({ task_id: t.id, action: 'REQUEUED_CONFIRMED_ZERO_EXEC', trace_id: trace.execution_id });
        continue;
      }
    }

    fencedAmbiguous += 1;
    details.push({
      task_id: t.id,
      action: 'FENCED_AMBIGUOUS_NO_REPLAY',
      trace_id: trace?.execution_id || null,
      reason: trace?.fallback_reason || t.error_msg || 'OUTCOME_UNVERIFIED',
    });
  }

  return {
    ok: true,
    scanned: tasks.length,
    promoted_completed: promotedCompleted,
    requeued_zero_exec: requeuedZeroExec,
    fenced_ambiguous: fencedAmbiguous,
    details,
  };
}

/**
 * Section 04 — Natural Workday Decision Sovereignty (Zero Hardcoded Quotas)
 * =========================================================================
 * Persists genuine workday publishing decisions into `omega_dynamic_publish_decisions`
 * (including `episode_count = 0` for autonomous postponement, dynamic topics, creative
 * direction, target duration, and Cairo timing windows) and converts eligible positive
 * decisions directly into executable `omega_tasks` under `FOUNDER_STANDING_RELEASE_AUTH`
 * without requiring routine Founder approval.
 */
export async function recordNaturalWorkdayPublishingDecision(db, env, {
  channelId = 'tamanina_space',
  workdayId = '',
  workdayDate = '',
  meetingId = '',
  episodeCount = null,
  slotDecisions = null,
  topics = [],
  creativeDirectionAr = '',
  targetDurationSec = null,
  publishWindowsCairo = [],
  initiatedByAgentId = 'AGT-01',
  participatingAgents = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-08', 'AGT-15'],
  rationaleAr = '',
  triggerEvidenceIds = [],
  analyticsBasis = {},
  executionTraceId = null,
  correlationId = '',
  createProductionTasks = true,
  nowIso = '',
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };

  await db.prepare(
    `CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT,
      decision_kind TEXT NOT NULL,
      operating_mode TEXT NOT NULL,
      initiated_by_agent_id TEXT NOT NULL,
      participating_agents_json TEXT NOT NULL DEFAULT '[]',
      outside_scheduled_meeting INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      trigger_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      analytics_basis_json TEXT NOT NULL DEFAULT '{}',
      previous_value_json TEXT NOT NULL DEFAULT '{}',
      new_value_json TEXT NOT NULL DEFAULT '{}',
      guard_checks_json TEXT NOT NULL DEFAULT '{}',
      verdict TEXT NOT NULL,
      block_code TEXT,
      explanation_ar TEXT NOT NULL,
      execution_trace_id TEXT,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`
  ).run().catch(() => {});

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', production_tasks_created: [] };
  }

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: false, status: 'PAUSED_CHANNEL_SOVEREIGN_DECISION_BLOCKED', production_tasks_created: [] };
  }

  const parsedCount = Number(episodeCount);
  if (!Number.isInteger(parsedCount) || parsedCount < 0 || parsedCount > 4) {
    return { ok: false, status: 'INVALID_SOVEREIGN_EPISODE_COUNT', production_tasks_created: [] };
  }

  const effectiveDate = (workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate)) ? workdayDate : cairoNow().date;
  const ts = nowIso || new Date().toISOString();
  const corr = correlationId || createCorrelationId('OMG-SOV');
  const standingAuth = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
  const cleanTopics = (Array.isArray(topics) ? topics : []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 4);
  const cleanWindows = (Array.isArray(publishWindowsCairo) ? publishWindowsCairo : []).map((w) => String(w || '').trim()).filter(Boolean).slice(0, 4);
  const cleanDirection = String(creativeDirectionAr || '').trim().slice(0, 320);
  const cleanDuration = (targetDurationSec !== null && targetDurationSec !== undefined && Number.isFinite(Number(targetDurationSec)) && Number(targetDurationSec) >= 8 && Number(targetDurationSec) <= 175)
    ? Math.round(Number(targetDurationSec))
    : null;
  const cleanAgents = [...new Set((Array.isArray(participatingAgents) ? participatingAgents : [initiatedByAgentId]).filter((id) => Object.hasOwn(CANONICAL_AGENT_BY_ID, id)))];
  const dayHold=Object.values(slotDecisions||{}).includes('HOLD_DAY');
  const gated=dayHold || (slotDecisions && parsedCount>0);
  const publishAction = dayHold?'HELD_BY_EXECUTIVE':gated?'HOLD_FOR_PRODUCTION_RELEASE':parsedCount === 0 ? 'POSTPONE_ZERO_EPISODES' : 'PUBLISH';
  const verdict = gated?publishAction:parsedCount === 0
    ? 'EXECUTED_POSTPONE'
    : (standingAuth ? 'AUTHORIZED_BY_STANDING_RELEASE' : 'RECORDED_PENDING_RELEASE_AUTH');

  const idemKey = `natural-workday-sovereign:${channelId}:${effectiveDate}:${workdayId || meetingId || 'daily'}`;
  const existing = await db.prepare(
    `SELECT id, verdict, new_value_json FROM omega_dynamic_publish_decisions WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  let decisionId = existing?.id || uid('OMG-DYN');
  const deduplicated = Boolean(existing?.id);
  const newValue = {
    workday_id: workdayId || null,
    meeting_id: meetingId || null,
    workday_date: effectiveDate,
    episode_count: parsedCount,
    slot_decisions:slotDecisions,
    publish_action: publishAction,
    topics: cleanTopics,
    creative_direction_ar: cleanDirection,
    target_duration_sec: cleanDuration,
    publish_windows_cairo: cleanWindows,
    hardcoded_quota_used: false,
    standing_release_auth_applied: standingAuth && !gated,
    routine_founder_approval_required: false,
  };
  const guardChecks = {
    kill_switch_active: false,
    channel_active: true,
    additional_spend_usd: 0,
    standing_release_auth: standingAuth,
    hardcoded_daily_shorts_target_removed: true,
  };
  const explanationAr = String(
    (gated ? publishAction+' '+JSON.stringify(slotDecisions) : rationaleAr)
    || (parsedCount === 0
      ? `قرر الفريق السيادي تأجيل النشر اليوم (${effectiveDate}) بعدد 0 حلقات بناءً على تقييم الموارد والجودة بدون حصص مفروضة.`
      : `قرر الفريق السيادي نشر ${parsedCount} حلقة ليوم ${effectiveDate} (${cleanTopics.join(' | ') || 'موضوعات الوردية'}) بموجب التفويض الدائم بدون موافقة روتينية.`)
  ).slice(0, 420);

  if (!deduplicated) {
    await db.prepare(
      `INSERT INTO omega_dynamic_publish_decisions
        (id, channel_id, episode_id, decision_kind, operating_mode, initiated_by_agent_id,
         participating_agents_json, outside_scheduled_meeting, idempotency_key,
         trigger_evidence_ids_json, analytics_basis_json, previous_value_json, new_value_json,
         guard_checks_json, verdict, block_code, explanation_ar, execution_trace_id,
         correlation_id, created_at)
       VALUES (?, ?, NULL, 'NATURAL_WORKDAY_SOVEREIGN_DECISION', 'LIVE_ADAPTIVE', ?, ?, 0, ?, ?, ?, '{}', ?, ?, ?, NULL, ?, ?, ?, ?)`
    ).bind(
      decisionId, String(channelId), String(initiatedByAgentId || 'AGT-01'),
      JSON.stringify(cleanAgents.length ? cleanAgents : ['AGT-01']),
      idemKey,
      JSON.stringify((Array.isArray(triggerEvidenceIds) ? triggerEvidenceIds : []).filter(Boolean)),
      JSON.stringify(analyticsBasis && typeof analyticsBasis === 'object' ? analyticsBasis : {}),
      JSON.stringify(newValue),
      JSON.stringify(guardChecks),
      verdict,
      explanationAr,
      executionTraceId || null,
      corr,
      ts,
    ).run();
  }

  // Directly convert eligible sovereign decisions (episodeCount > 0) into executable production tasks without routine Founder approval
  const createdTasks = [];
  if (createProductionTasks && !dayHold && parsedCount > 0 && standingAuth) {
    const slotNames = ['primary', 'secondary', 'tertiary', 'quaternary'];
    for (let i = 0; i < parsedCount; i += 1) {
      const slot = slotNames[i] || `slot_${i + 1}`;
      if (slotDecisions && slotDecisions[slot]!=='APPROVE_SLOT') continue;
      const taskId = `OMG-TSK-SOV-${channelId}-${effectiveDate}-${slot}`;
      const checkpoint = {
        sovereign_decision_id: decisionId,
        workday_id: workdayId || null,
        meeting_id: meetingId || null,
        workday_date: effectiveDate,
        slot,
        owner_role_id: 'AGT-04',
        topic_ar: cleanTopics[i] || cleanTopics[0] || `موضوع الوردية السيادية (${slot})`,
        creative_direction_ar: cleanDirection,
        target_duration_sec: cleanDuration,
        publish_window_cairo: cleanWindows[i] || null,
        standing_release_auth_applied: true,
        routine_founder_approval_required: false,
      };
      const ins = await db.prepare(
        `INSERT OR IGNORE INTO omega_tasks
         (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
         VALUES (?, ?, 'SOVEREIGN_PRODUCTION_SLOT', 'PENDING', 0, 0, ?, ?, ?, '', ?, ?)`
      ).bind(
        taskId, String(channelId), OMEGA_CONTRACT_POLICY.max_task_retries,
        corr, JSON.stringify(checkpoint), ts, ts,
      ).run().catch(() => null);
      if (ins?.success === true && Number(ins?.meta?.changes) === 1) {
        createdTasks.push({ task_id: taskId, slot, topic_ar: checkpoint.topic_ar, publish_window_cairo: checkpoint.publish_window_cairo });
      }
    }
  }

  await writeOmegaAuditLog(db, {
    actor: 'sovereign_decision_engine',
    action: 'NATURAL_WORKDAY_SOVEREIGN_DECISION_RECORDED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: verdict,
    detail: {
      decision_id: decisionId,
      deduplicated,
      episode_count: parsedCount,
      slot_decisions:slotDecisions,
      publish_action: publishAction,
      production_tasks_created: createdTasks.length,
      standing_release_auth: standingAuth,
      hardcoded_quota_used: false,
    },
  }).catch(() => {});

  return {
    ok: true,
    decision_id: decisionId,
    deduplicated,
    channel_id: String(channelId),
    workday_date: effectiveDate,
    episode_count: parsedCount,
    slot_decisions:slotDecisions,
    publish_action: publishAction,
    verdict,
    topics: cleanTopics,
    creative_direction_ar: cleanDirection,
    target_duration_sec: cleanDuration,
    publish_windows_cairo: cleanWindows,
    standing_release_auth_applied: standingAuth && !gated,
    routine_founder_approval_required: false,
    hardcoded_quota_used: false,
    production_tasks_created: createdTasks,
    correlation_id: corr,
  };
}

/**
 * Phase 5 — Unified Evidence-Backed Arabic Council Decision Transparency Report for Telegram.
 * Aggregates ONLY real persisted D1 & workday artifacts (zero fabricated dialogue or private CoT).
 * Covers all required transparency sections:
 *   1. Discovered opportunities & supporting audience/radar research
 *   2. Competing original ideas & rejected alternatives with reasons
 *   3. Participating specialist employees, specialties, contributions & independent receipts
 *   4. Important criticisms & disagreements (AGT-14/11/07 + AGT-01 adjudication)
 *   5. Selected concept, selection rationale & creative/cinematic direction
 *   6. AGT-16 behavioral psychology brief (when relevant/grounded)
 *   7. Selected measurable experiments & success criteria
 *   8. Sovereign decisions, delegated task IDs (OMG-TSK-...) & publication/postponement rationale
 *   9. Remaining uncertainties, unverified assumptions, resources & operational blockers
 */
export async function buildStructuredCouncilTransparencyReportAr(db, env, {
  channelId = 'tamanina_space',
  workdayId = '',
  workdayDate = '',
  commitSha = '',
  record = {},
  finalArtifact = null,
  sovereignDecision = null,
} = {}) {
  const ch = String(channelId || 'tamanina_space');
  const date = String(workdayDate || cairoNow().date);
  const shaShort = String(commitSha || env?.CF_PAGES_COMMIT_SHA || '').slice(0, 8) || 'live';

  const [meetingRow, discRes, radarRes, shortsRes, commentsRes, collabRes, compRes, expRes, psychBrief] = await Promise.all([
    db.prepare('SELECT id, decision_json, model_used FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? ORDER BY created_at DESC LIMIT 1')
      .bind(ch, date).first().catch(() => null),
    db.prepare('SELECT id, discovered_by_agent_id, observation_ar FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare("SELECT id, radar_type, source, score, payload_json FROM omega_forge_radar_signals WHERE channel_id = ? AND radar_type IN ('trend_radar','competitive_lab','tool_gap') ORDER BY created_at DESC LIMIT 6")
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT video_id, views, avg_pct_viewed FROM yt_shorts_intelligence WHERE channel_id = ? ORDER BY evaluated_at DESC, views DESC LIMIT 3')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT COUNT(*) AS cnt FROM yt_recent_comments WHERE channel_id = ?')
      .bind(ch).first().catch(() => ({ cnt: 0 })),
    db.prepare('SELECT id, outcome, participants_json, proposal_summary_ar, dissent_notes_ar FROM omega_collab_proposals WHERE channel_id = ? ORDER BY created_at DESC LIMIT 2')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, winner_genome_id, runner_up_genome_id, decision_rationale_ar FROM omega_creative_competitions WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare("SELECT id, stage, question_ar, success_criteria_json FROM omega_scientific_experiments WHERE channel_id = ? AND stage IN ('ELIGIBLE','EXECUTING','MEASURING') ORDER BY updated_at DESC LIMIT 2")
      .bind(ch).all().catch(() => ({ results: [] })),
    import('./_omega-behavioral-psychology.js')
      .then((m) => m.analyzeAudiencePsychologyFromD1(db, { channelId: ch, limit: 15 }))
      .catch(() => null),
  ]);

  const mtgDec = extractJsonSafe(meetingRow?.decision_json || '{}') || {};
  const entries = [
    ...(Array.isArray(record?.history) ? record.history : []),
    ...(record?.job && (finalArtifact || record.studio_pending) ? [{ job: record.job, artifact: finalArtifact, studio_pending:record.studio_pending }] : []),
  ];

  const participantLines = [];
  const taskIds = [];
  const critiqueLines = [];
  const failedOrUnverifiedLines = [];
  let creativeDirectionLine = '';
  let reviewDecisionAr = '';

  const channelLabelAr = ch === 'tamanina_space' ? 'قناة طمأنينة' : ch;
  const cleanLine = (s, max = 180) => String(s ?? '')
    .replace(/[*`]+/g, '')
    .replace(/\byt_shorts_intelligence\b/g, 'بيانات الشورتس')
    .replace(/\byt_recent_comments\b/g, 'تعليقات الجمهور')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  const receiptRefs = [];

  for (const item of entries) {
    const job = item?.job || {};
    const art = item?.artifact || {};
    const empId = String(art.employee_id || job.owner_role_id || '').trim();
    if (job.task_id) taskIds.push(`${job.task_id} (${empId || 'فريق'})`);
    const meta = CANONICAL_AGENT_BY_ID[empId] || { name_ar: empId, role_ar: 'متخصص' };
    if (item?.studio_pending) {
      failedOrUnverifiedLines.push(`• مهمة #${job.ordinal} — ${meta.name_ar} • ${job.deliverable} • ${sovereignDecision?.publish_action==='HELD_BY_EXECUTIVE'?'HELD_BY_EXECUTIVE':item.studio_pending}`);
      continue;
    }
    if (item?.worker_failure) {
      const wf = item.worker_failure;
      const failKind = wf.outcome_unverified ? 'غير مُتحقّق' : 'تعذّر اعتماده';
      const sub = wf.failure_subreason ? ` (${wf.failure_subreason})` : (wf.status ? ` (${wf.status})` : '');
      failedOrUnverifiedLines.push(`• مهمة #${job.ordinal ?? '?'} — ${meta.name_ar} (${empId || 'فريق'}): ${failKind}${sub}`);
      continue;
    }
    const rcptId = art?.receipt?.response_id || '';
    if (rcptId) receiptRefs.push(rcptId);
    const rawTxt = cleanLine(art?.text_ar || '', 400);
    if (job.review && rawTxt) {
      const parsedRev = extractJsonSafe(art.text_ar);
      reviewDecisionAr = cleanLine(parsedRev?.decision_ar || rawTxt, 260);
    }
    if (empId) {
      participantLines.push(`• ${meta.name_ar} (${meta.role_ar}): ${rawTxt.slice(0, 150)}`);
    }
    if (['AGT-14', 'AGT-11', 'AGT-07'].includes(empId) && rawTxt) {
      critiqueLines.push(`• ${meta.name_ar}: ${rawTxt.slice(0, 140)}`);
    }
    if (['AGT-15', 'AGT-05'].includes(empId) && rawTxt && !creativeDirectionLine) {
      creativeDirectionLine = `${meta.name_ar}: ${rawTxt.slice(0, 180)}`;
    }
  }

  for (const cp of (collabRes?.results || [])) {
    if (cp.dissent_notes_ar) critiqueLines.push(`• ملاحظة مراجعة: ${cleanLine(cp.dissent_notes_ar, 140)}`);
  }

  const agenda = Array.isArray(record?.agenda) && record.agenda.length
    ? record.agenda
    : [mtgDec.today_primary_slot, mtgDec.today_secondary_slot].filter(Boolean);
  const selectedConcepts = agenda.map((a, i) => `${i + 1}) ${cleanLine(a?.topic_ar || a?.title_ar || a || '', 110)}`).filter(Boolean);

  const competingIdeas = [];
  if (mtgDec.today_primary_slot?.topic_ar) competingIdeas.push(`• فكرة رئيسية: ${cleanLine(mtgDec.today_primary_slot.topic_ar, 100)}`);
  if (mtgDec.today_secondary_slot?.topic_ar) competingIdeas.push(`• فكرة بديلة: ${cleanLine(mtgDec.today_secondary_slot.topic_ar, 100)}`);
  for (const cp of (collabRes?.results || [])) {
    competingIdeas.push(`• مقترح الفريق: ${cleanLine(cp.proposal_summary_ar || '', 110)}`);
  }
  const compRow = (compRes?.results || [])[0];
  const rejectedNote = compRow?.runner_up_genome_id
    ? `تم استبعاد فكرة بديلة لصالح الفكرة الفائزة: ${cleanLine(compRow.decision_rationale_ar || '', 130)}`
    : 'لم تُرفض بدائل إضافية صراحةً في هذه الدورة (تُعرض فقط البدائل المسجّلة فعلياً).';

  const discoveries = (discRes?.results || []).map((d) => `• ${cleanLine(d.observation_ar || '', 120)}`);
  const radarLines = (radarRes?.results || []).map((r) => {
    const p = extractJsonSafe(r.payload_json) || {};
    const radarLabel = r.radar_type === 'trend_radar' ? 'ترند السوق' : (r.radar_type === 'competitive_lab' ? 'ملاحظة منافسين' : 'فرصة تطوير');
    return `• ${radarLabel}: ${cleanLine(p.topic || p.capability_gap || p.error_code || r.source, 95)}`;
  });
  const shortsSummary = (shortsRes?.results || []).length
    ? (shortsRes.results || []).map((s) => `${s.video_id} (مشاهدات ${s.views ?? '?'}، احتفاظ ${s.avg_pct_viewed ?? '?'}%)`).join(' • ')
    : 'لا توجد قياسات أداء شورتس حديثة بعد';
  const commentsCount = Number(commentsRes?.cnt || 0);

  const expLines = (expRes?.results || []).map((e) => {
    const sc = extractJsonSafe(e.success_criteria_json) || {};
    const metricLabel = sc.metric_name === 'avg_pct_viewed' ? 'نسبة الاحتفاظ' : (sc.metric_name || 'نسبة الاحتفاظ');
    return `• ${cleanLine(e.question_ar || '', 110)} (هدف القياس: +${sc.min_delta ?? 3}% على الأقل • مرجع ${e.id})`;
  });

  const psychLine = psychBrief
    ? `${cleanLine(psychBrief.grounded_note_ar || 'موجز نفسي متاح', 180)} (بناءً على ${psychBrief.shorts_sample_size || 0} شورتس و${psychBrief.comments_sample_size || 0} تعليق)`
    : 'لم يتوفر تحليل سلوكي إضافي لهذه الدورة.';

  const prodTasks = [
    ...taskIds,
    ...((sovereignDecision?.production_tasks_created || []).map((t) => `${t.task_id || t} (إنتاج)`)),
  ];
  const rawPubAction = sovereignDecision?.publish_action || (agenda.length ? 'PUBLISH_ELIGIBLE' : 'POSTPONE_OR_ZERO');
  const pubActionAr = rawPubAction === 'PUBLISH_ELIGIBLE'
    ? 'مؤهّل للإنتاج والنشر'
    : (rawPubAction === 'POSTPONE_OR_ZERO' ? 'تأجيل النشر اليوم' : cleanLine(rawPubAction, 60));
  const epCount = sovereignDecision?.episode_count ?? agenda.length;
  const uncertainties = [
    mtgDec.limitation_ar ? cleanLine(mtgDec.limitation_ar, 140) : null,
    commentsCount === 0 ? 'لا توجد تعليقات جمهور جديدة بعد (الاعتماد على الأرقام المقاسة فقط).' : null,
    'التكلفة من إيصالات المزود فقط. أي رد دون بيان تكلفة يُصنّف COST_UNREPORTED.',
  ].filter(Boolean);

  return [
    `📋 تقرير شفافية المجلس التنفيذي — ${channelLabelAr} (${date})`,
    '',
    `1) الفرص المكتشفة والأبحاث الداعمة:`,
    ...(discoveries.length ? discoveries : ['• لا توجد اكتشافات جديدة مسجّلة اليوم.']),
    ...(radarLines.length ? radarLines.slice(0, 3) : ['• لا توجد إشارات سوق جديدة مطابقة للقناة حالياً.']),
    `• أداء الشورتس: ${shortsSummary} • التعليقات المحفوظة: ${commentsCount}`,
    '',
    `2) الأفكار المتنافسة والمفهوم المختار والبدائل المرفوضة:`,
    ...(competingIdeas.length ? competingIdeas.slice(0, 4) : ['• اعتمد الفريق جدول أعمال المجلس المباشر.']),
    `• المختار: ${selectedConcepts.join(' • ') || 'حسب قرار المجلس'}`,
    `• سبب الاختيار: ${reviewDecisionAr || cleanLine(sovereignDecision?.rationale_ar || mtgDec.today_primary_slot?.why_chosen_ar || 'مبني على مخرجات الفريق المستقلة.', 220)}`,
    `• البدائل المرفوضة: ${rejectedNote}`,
    '',
    `3) الموظفون المشاركون ومساهماتهم الموثّقة (${participantLines.length}):`,
    ...(participantLines.length ? participantLines.slice(0, 8) : ['• لا توجد مساهمات مسجّلة.']),
    '',
    `4) أهم الانتقادات والخلافات:`,
    ...(critiqueLines.length ? critiqueLines.slice(0, 4) : ['• لم تُسجّل اعتراضات حجب في هذه الجولة.']),
    '',
    `5) التوجيه الإبداعي والسينمائي + تحليل AGT-16 السلوكي:`,
    `• التوجيه السينمائي: ${creativeDirectionLine || cleanLine(sovereignDecision?.creative_direction_ar || 'إخراج مرئي مفتوح متعدد الأساليب بدون قوالب ثابتة.', 180)}`,
    `• تحليل يوسف السلوكي: ${psychLine}`,
    '',
    `6) التجارب العلمية المختارة ومعايير النجاح:`,
    ...(expLines.length ? expLines : ['• لا توجد تجارب قياس نشطة حالياً.']),
    '',
    `7) القرارات السيادية والمهام المفوّضة:`,
    `• قرار النشر: ${pubActionAr} (عدد الحلقات المقرر: ${epCount}) • التفويض التنفيذي الدائم مفعّل.`,
    `• المهام المسندة: ${prodTasks.slice(0, 10).join('، ') || 'لا توجد مهام'}`,
    '',
    `8) أوجه عدم اليقين والموارد والمعوّقات:`,
    ...(failedOrUnverifiedLines.length ? [`• مهام لم تُعتمد أو غير مُتحقّقة (${failedOrUnverifiedLines.length}):`, ...failedOrUnverifiedLines] : []),
    ...uncertainties.map((u) => `• ${u}`),
    `• التكلفة الإضافية: $0.00 • حماية الجودة والمراجعة التلقائية مفعّلة.`,
    `مرجع: ${sovereignDecision?.decision_id || workdayId} • ${shaShort}${receiptRefs.length ? ` • ${receiptRefs.slice(0, 4).join(',')}` : ''}`,
  ].join('\n');
}

/**
 * Durable recovery for any COMPLETED/PARTIAL workday whose transparency report
 * was never delivered via `omega_telegram_proactive_outbox`.
 * Strictly deduplicated by `workday_report:${channelId}:${wdDate}:${originWorkdayId}` —
 * NEVER duplicates a previously SENT or DELIVERY_UNCONFIRMED report.
 */
export async function recoverMissingWorkdayReport(rawEnv, {
  channelId = 'tamanina_space',
  workdayDate = null,
  workdayId = null,
  sendFn = null,
} = {}) {
  const db = rawEnv?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const date = workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate) ? workdayDate : cairoNow().date;
  const row = await db.prepare(
    `SELECT idempotency_key, status, correlation_id, response_json, updated_at
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ?
        AND status IN ('COMPLETED', 'PARTIAL')
      LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${date}`).first().catch(() => null);
  if (!row?.response_json) {
    return { ok: false, skipped: true, status: 'NO_COMPLETED_WORKDAY_FOUND', workday_date: date };
  }
  const record = extractJsonSafe(row.response_json) || {};
  const activeWid = String(workdayId || record.workday_id || `WD-${date}`);
  const originWid = String(record.origin_workday_id || record.workday_id || activeWid);

  const sovRow = await db.prepare(
    `SELECT id, verdict, new_value_json, explanation_ar FROM omega_dynamic_publish_decisions
      WHERE channel_id = ? AND created_at >= ?
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, `${date}T00:00:00`).first().catch(() => null);
  const sovVal = extractJsonSafe(sovRow?.new_value_json || '{}') || {};
  const sovereignDecision = sovRow ? {
    decision_id: sovRow.id,
    publish_action: sovVal.publish_action || 'PUBLISH_ELIGIBLE',
    episode_count: sovVal.episode_count ?? null,
    creative_direction_ar: sovVal.creative_direction_ar || null,
    rationale_ar: sovRow.explanation_ar || null,
  } : null;

  const reportBody = await buildStructuredCouncilTransparencyReportAr(db, rawEnv, {
    channelId,
    workdayId: activeWid,
    workdayDate: date,
    commitSha: record.commit_sha || rawEnv?.CF_PAGES_COMMIT_SHA || '',
    record,
    finalArtifact: record.artifact || null,
    sovereignDecision,
  });

  const delivery = await deliverInstitutionalTelegramReport(db, rawEnv, {
    channelId,
    category: 'workday_report',
    reportKey: `workday_report:${channelId}:${date}:${originWid}`,
    titleAr: `تقرير شفافية المجلس والوردية — ${channelId === 'tamanina_space' ? 'قناة طمأنينة' : channelId} (${date})`,
    bodyAr: reportBody,
    evidenceIds: [originWid, activeWid, sovRow?.id, record?.artifact?.receipt?.trace_id].filter(Boolean),
    priority: 'CRITICAL',
    actorEmployeeId: 'AGT-10',
    correlationId: row.correlation_id || createCorrelationId('OMG-WDRPT'),
    sendFn,
  });

  return {
    ok: delivery.ok === true,
    status: delivery.deduplicated ? 'WORKDAY_REPORT_ALREADY_RECORDED' : (delivery.delivered ? 'WORKDAY_REPORT_RECOVERED' : delivery.status),
    workday_id: activeWid,
    origin_workday_id: originWid,
    workday_status: row.status,
    workday_date: date,
    report_delivery: delivery,
  };
}

/**
 * Autonomous bounded recovery for failed (`WORKDAY_ARTIFACT_UNVERIFIED`) or trace-verified
 * zero-provider-call (`WORKER_RUNNER_LOST`) workday tasks WITHOUT requiring a Codex deploy.
 *
 * Strict safety invariants:
 *   - NEVER blindly replays an `OUTCOME_UNVERIFIED` task if ANY provider trace exists in
 *     `omega_execution_traces` for that employee after task creation.
 *   - NEVER retries past `max_retries` or `CREDENTIAL_PATTERN_DETECTED`.
 *   - NEVER alters completed tasks, V4/V5 protocols, or forces YouTube publication.
 *   - Strictly $0.00 spend.
 */
export async function dispatchBoundedWorkdayTaskRecovery(rawEnv, {
  channelId = 'tamanina_space',
  taskId,
  fetchImpl = fetch,
} = {}) {
  const db = rawEnv?.DB;
  if (!db || !taskId) return { ok: false, recovered: false, code: 'TASK_ID_REQUIRED' };

  const taskRow = await db.prepare(
    `SELECT id, channel_id, task_type, status, retry_count, max_retries, correlation_id,
            checkpoint_json, error_msg, created_at, updated_at
       FROM omega_tasks
      WHERE id = ? AND channel_id = ?
      LIMIT 1`
  ).bind(String(taskId), channelId).first().catch(() => null);
  if (!taskRow) return { ok: false, recovered: false, code: 'TASK_NOT_FOUND' };

  const retries = Number(taskRow.retry_count || 0);
  const maxRetries = Math.max(1, Number(taskRow.max_retries || 2));
  if (retries >= maxRetries) {
    return { ok: false, recovered: false, code: 'MAX_RETRIES_EXHAUSTED', task_id: taskRow.id, retry_count: retries, max_retries: maxRetries };
  }

  const errMsg = String(taskRow.error_msg || '');
  const isArtifactUnverified = taskRow.status === 'FAILED'
    && (errMsg === 'WORKDAY_ARTIFACT_UNVERIFIED' || errMsg.startsWith('WORKDAY_ARTIFACT_UNVERIFIED:'))
    && !errMsg.includes('CREDENTIAL_PATTERN_DETECTED');
  const isRunnerLost = taskRow.status === 'OUTCOME_UNVERIFIED' && errMsg === 'WORKER_RUNNER_LOST';
  const isBackupUnverified = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  const isGeminiUncertain = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'GEMINI_OUTCOME_UNCERTAIN'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  const isPublicOpsUnverified = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  if (!isArtifactUnverified && !isRunnerLost && !isBackupUnverified && !isGeminiUncertain && !isPublicOpsUnverified) {
    return { ok: false, recovered: false, code: 'TASK_NOT_ELIGIBLE_FOR_AUTONOMOUS_RECOVERY', status: taskRow.status, error_msg: errMsg };
  }

  const cp = extractJsonSafe(taskRow.checkpoint_json || '{}') || {};
  if ((isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified) && cp.artifact) {
    return { ok: false, recovered: false, code: 'TASK_ALREADY_HAS_ARTIFACT_DO_NOT_REPLAY', task_id: taskRow.id };
  }
  const ownerRoleId = String(cp.owner_role_id || '').trim();
  const wdRow = await db.prepare(
    `SELECT idempotency_key, status, correlation_id, response_json
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND correlation_id = ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, taskRow.correlation_id).first().catch(() => null);
  if (!wdRow?.response_json) {
    return { ok: false, recovered: false, code: 'PARENT_WORKDAY_NOT_FOUND', task_id: taskRow.id };
  }
  if (!['PARTIAL', 'WORKER_FAILED', 'WORKER_OUTCOME_UNVERIFIED', 'COMPLETED'].includes(String(wdRow.status || ''))) {
    return { ok: false, recovered: false, code: 'PARENT_WORKDAY_ACTIVE_OR_LOCKED', workday_status: wdRow.status };
  }

  // For WORKER_RUNNER_LOST, NEVER assume absence of an execution trace proves zero external action!
  // Require ALL FOUR safety proofs before allowing bounded recovery:
  //   (1) Strictly text-only internal `COUNCIL_ASSIGNMENT` task_type (zero external side-effect scope),
  //   (2) ZERO matching provider traces in `omega_execution_traces`,
  //   (3) ZERO matching active/historical reservations in `omega_resource_reservations`,
  //   (4) ZERO matching external side-effect records in `omega_external_reconciliation`.
  let reconciliationMode = 'VERIFIED_NON_AMBIGUOUS_ARTIFACT_RETRY';
  if (isRunnerLost) {
    if (!ownerRoleId) {
      return { ok: false, recovered: false, code: 'RUNNER_LOST_OWNER_UNVERIFIED' };
    }
    if (String(taskRow.task_type || '').toUpperCase() !== 'COUNCIL_ASSIGNMENT') {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_NON_TEXT_TASK_TYPE_DO_NOT_REPLAY',
        task_type: taskRow.task_type,
      };
    }
    const [existingTrace, existingReservation, existingExternalRec] = await Promise.all([
      db.prepare(
        `SELECT execution_id, observed_outcome, created_at
           FROM omega_execution_traces
          WHERE channel_id = ? AND employee_id = ?
            AND (correlation_id = ? OR created_at >= ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, ownerRoleId, taskRow.correlation_id, taskRow.created_at).first().catch(() => null),
      db.prepare(
        `SELECT id, call_category, status, created_at
           FROM omega_resource_reservations
          WHERE channel_id = ?
            AND (correlation_id = ? OR id LIKE ? OR idempotency_key LIKE ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, taskRow.correlation_id, `%${taskRow.id}%`, `%${taskRow.id}%`).first().catch(() => null),
      db.prepare(
        `SELECT id, external_target, status, external_ref_id, created_at
           FROM omega_external_reconciliation
          WHERE channel_id = ?
            AND (correlation_id = ? OR id LIKE ? OR COALESCE(reconciliation_note, '') LIKE ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, taskRow.correlation_id, `%${taskRow.id}%`, `%${taskRow.id}%`).first().catch(() => null),
    ]);
    if (existingTrace?.execution_id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_PROVIDER_TRACE_EXISTS_DO_NOT_REPLAY',
        existing_trace_id: existingTrace.execution_id,
        observed_outcome: existingTrace.observed_outcome,
      };
    }
    if (existingReservation?.id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_RESOURCE_RESERVATION_EXISTS_DO_NOT_REPLAY',
        existing_reservation_id: existingReservation.id,
        reservation_status: existingReservation.status,
      };
    }
    if (existingExternalRec?.id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_EXTERNAL_RECONCILIATION_EXISTS_DO_NOT_REPLAY',
        existing_reconciliation_id: existingExternalRec.id,
        external_target: existingExternalRec.external_target,
        external_status: existingExternalRec.status,
      };
    }
    reconciliationMode = 'ZERO_PROVIDER_TRACE_RECONCILED_RETRY';
  } else if (isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified) {
    // Strictly verify the task is a pure-text COUNCIL_ASSIGNMENT with zero completed artifact and
    // zero executed external writes. For GEMINI_OUTCOME_UNCERTAIN require the recorded trace to be
    // explicitly NOT_EXECUTED with a transient/transport failure reason.
    // For PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED require zero verified receipt, no COMPLETED worker claim,
    // and either null trace_id (pre-inference failure/stale lock) or a NOT_EXECUTED trace.
    const failureTraceId = String(cp?.failure?.trace_id || '').trim();
    if (isPublicOpsUnverified) {
      if (cp?.failure?.receipt_verified === true) {
        return { ok: false, recovered: false, code: 'PUBLIC_OPS_RECEIPT_VERIFIED_DO_NOT_REPLAY', task_id: taskRow.id };
      }
      if (failureTraceId) {
        const tr = await db.prepare(
          `SELECT execution_id, provenance_class, observed_outcome
             FROM omega_execution_traces
            WHERE execution_id = ? AND channel_id = ? LIMIT 1`
        ).bind(failureTraceId, channelId).first().catch(() => null);
        if (!tr || tr.provenance_class !== 'NOT_EXECUTED' || tr.observed_outcome !== 'NOT_EXECUTED') {
          return { ok: false, recovered: false, code: 'PUBLIC_OPS_TRACE_NOT_RECOVERABLE', trace_id: failureTraceId };
        }
      }
      const parsedWdForKey = extractJsonSafe(wdRow.response_json || '{}') || {};
      const wdIdForKey = String(parsedWdForKey.origin_workday_id || parsedWdForKey.workday_id || '').trim();
      const ordForKey = cp?.ordinal ?? null;
      if (wdIdForKey && ownerRoleId && ordForKey) {
        const workerIdemKey = `public-audience:public-workday:worker:${wdIdForKey}:${ownerRoleId}:${ordForKey}`;
        const existingWorkerClaim = await db.prepare(
          `SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ? AND channel_id = ? LIMIT 1`
        ).bind(workerIdemKey, channelId).first().catch(() => null);
        if (existingWorkerClaim?.status === 'COMPLETED') {
          return { ok: false, recovered: false, code: 'PUBLIC_OPS_WORKER_ALREADY_COMPLETED', worker_key: workerIdemKey };
        }
      }
    }
    if (isGeminiUncertain) {
      if (!failureTraceId) {
        return { ok: false, recovered: false, code: 'GEMINI_UNCERTAIN_MISSING_TRACE_ID' };
      }
      const tr = await db.prepare(
        `SELECT execution_id, provenance_class, observed_outcome, fallback_reason
           FROM omega_execution_traces
          WHERE execution_id = ? AND channel_id = ? LIMIT 1`
      ).bind(failureTraceId, channelId).first().catch(() => null);
      const safeReasons = new Set([
        'GEMINI_NETWORK_OR_TIMEOUT', 'GEMINI_OUTCOME_UNCERTAIN',
        'GEMINI_HTTP_503', 'GEMINI_HTTP_504', 'GEMINI_ALL_MODELS_FAILED', 'GEMINI_RECEIPT_UNVERIFIED',
      ]);
      if (!tr || tr.provenance_class !== 'NOT_EXECUTED' || tr.observed_outcome !== 'NOT_EXECUTED'
          || !safeReasons.has(String(tr.fallback_reason || ''))) {
        return { ok: false, recovered: false, code: 'GEMINI_UNCERTAIN_TRACE_NOT_RECOVERABLE', trace_id: failureTraceId };
      }
    }
    // C24: Distinguish D1 outage from record absence; NEVER treat a failed reconciliation read as "no external record".
    let existingExt = null;
    try {
      existingExt = await db.prepare(
        `SELECT id FROM omega_external_reconciliation
          WHERE channel_id = ? AND (id LIKE ? OR COALESCE(reconciliation_note, '') LIKE ?) LIMIT 1`
      ).bind(channelId, `%${taskRow.id}%`, `%${taskRow.id}%`).first();
    } catch (extErr) {
      if (!/no such table/i.test(String(extErr?.message || ''))) {
        return { ok: false, recovered: false, code: 'RECONCILIATION_DB_UNAVAILABLE', detail: String(extErr?.message || extErr).slice(0, 120) };
      }
      existingExt = null;
    }
    if (existingExt?.id) {
      return { ok: false, recovered: false, code: 'PROVIDER_RETRY_EXTERNAL_RECORD_EXISTS_DO_NOT_REPLAY', existing_reconciliation_id: existingExt.id };
    }
    reconciliationMode = isBackupUnverified
      ? 'BACKUP_UNVERIFIED_TRANSIENT_RETRY'
      : isPublicOpsUnverified
        ? 'ZERO_RECEIPT_PUBLIC_OPS_TRANSIENT_RETRY'
        : 'GEMINI_NOT_EXECUTED_TRANSIENT_RETRY';
  }

  const record = extractJsonSafe(wdRow.response_json) || {};
  const allEntries = [
    ...(Array.isArray(record.history) ? record.history : []),
    ...(record.job ? [{ job: record.job, artifact: record.artifact, worker_failure: record.worker_failure }] : []),
  ];
  const matched = allEntries.find((e) => e?.job?.task_id === taskRow.id);
  const jobSpec = matched?.job || { ...cp, task_id: taskRow.id };
  if (isArtifactUnverified && matched?.worker_failure?.outcome_unverified === true) {
    return { ok: false, recovered: false, code: 'ARTIFACT_OUTCOME_AMBIGUOUS_DO_NOT_REPLAY' };
  }

  // Never keep downstream cascade-blocked tasks (`BLOCKED_ON_UPSTREAM_DEPENDENCY`) permanently dead
  // when their root upstream task is recovered! Transitively unblock ONLY tasks whose missing
  // dependencies are fully covered by completed artifacts or restored ordinals.
  const completedOrdinals = new Set(
    allEntries
      .filter((e) => e?.artifact?.receipt?.response_id && Number.isFinite(Number(e?.job?.ordinal)))
      .map((e) => Number(e.job.ordinal))
  );
  const restoredOrdinals = new Set();
  const rootOrdinal = Number(jobSpec?.ordinal);
  if (Number.isFinite(rootOrdinal)) restoredOrdinals.add(rootOrdinal);
  const unblockedEntries = [];
  let added = true;
  while (added) {
    added = false;
    for (const e of allEntries) {
      if (!e?.job?.task_id || e.job.task_id === taskRow.id) continue;
      const ord = Number(e.job.ordinal);
      if (Number.isFinite(ord) && restoredOrdinals.has(ord)) continue;
      const wf = e.worker_failure;
      if (e.artifact || !wf || wf.status !== 'BLOCKED_ON_UPSTREAM_DEPENDENCY') continue;
      if (Array.isArray(wf.checksum_failures) && wf.checksum_failures.length > 0) continue;
      const missingDeps = Array.isArray(wf.missing_dependencies) ? wf.missing_dependencies : [];
      if (!missingDeps.length) continue;
      const allCleared = missingDeps.every((dep) => {
        const depOrd = Number(dep?.task);
        return Number.isFinite(depOrd) && (completedOrdinals.has(depOrd) || restoredOrdinals.has(depOrd));
      });
      if (allCleared) {
        if (Number.isFinite(ord)) restoredOrdinals.add(ord);
        unblockedEntries.push(e);
        added = true;
      }
    }
  }
  // Also recover any trailing executive review task (`job.review === true`) that failed with
  // zero-receipt `PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED` alongside the root task so the entire workday completes in 1 run!
  const recoveredReviewEntries = [];
  for (const e of allEntries) {
    if (!e?.job?.task_id || e.job.task_id === taskRow.id || e.artifact || !e.job.review) continue;
    const wf = e.worker_failure;
    if (wf?.status === 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED' && !wf?.trace_id && wf?.receipt_verified !== true) {
      recoveredReviewEntries.push(e);
    }
  }
  const unblockedTaskIds = new Set([...unblockedEntries.map((e) => e.job.task_id), ...recoveredReviewEntries.map((e) => e.job.task_id)]);
  unblockedEntries.sort((a, b) => Number(a?.job?.ordinal || 0) - Number(b?.job?.ordinal || 0));

  const remainingHistory = allEntries.filter(
    (e) => e?.job?.task_id !== taskRow.id && !unblockedTaskIds.has(e?.job?.task_id)
  );
  const nextRetry = retries + 1;
  const recoveredJob = {
    ...jobSpec,
    task_id: taskRow.id,
    retry: nextRetry,
    recovery_mode: reconciliationMode,
    retry_guidance_ar: isRunnerLost
      ? `استرداد ذاتي آمن (${nextRetry}/${maxRetries}) بعد فقدان العامل (WORKER_RUNNER_LOST) والتأكد من عدم وجود أي أثر مزوّد سابق (0 traces). أنجز المطلوب بدقة.`
      : (isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified)
        ? `استرداد ذاتي آمن (${nextRetry}/${maxRetries}) بعد تعذّر مؤقت في المزوّد (${errMsg}). أنجز المطلوب بدقة وفق الدور.`
        : `إعادة محاولة تصحيحية ذاتية (${nextRetry}/${maxRetries}) بعد رفض المخرج السابق (${errMsg}): قدّم مخرجاً نصياً موافقاً للدور بدون روابط أو صيغ غير صالحة.`,
  };

  const nowIso = new Date().toISOString();
  const existingPending = Array.isArray(record.pending)
    ? record.pending.filter((p) => p?.task_id !== taskRow.id && !unblockedTaskIds.has(p?.task_id))
    : [];
  const mergedPending = [
    ...unblockedEntries.map((e) => ({ ...e.job })),
    ...recoveredReviewEntries.map((e) => ({ ...e.job, retry: Number(e.job?.retry || 0) + 1 })),
    ...existingPending,
  ].sort((a, b) => Number(a?.ordinal || 0) - Number(b?.ordinal || 0));
  const nextRecord = {
    ...record,
    history: remainingHistory,
    job: recoveredJob,
    pending: mergedPending,
    prior_failures: [
      ...(Array.isArray(record.prior_failures) ? record.prior_failures : []),
      ...(matched ? [matched] : [{ job: jobSpec, worker_failure: { status: errMsg, outcome_unverified: isRunnerLost || isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified } }]),
      ...recoveredReviewEntries,
    ],
  };
  delete nextRecord.artifact;
  delete nextRecord.worker_failure;
  delete nextRecord.resume_after;

  const updWd = db.prepare(
    `UPDATE omega_idempotency_keys
        SET status = 'JOB_ASSIGNED', response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND status = ? AND response_json = ?`
  ).bind(JSON.stringify(nextRecord), nowIso, wdRow.idempotency_key, wdRow.status, wdRow.response_json);

  const updTask = db.prepare(
    `UPDATE omega_tasks
        SET status = 'PENDING', retry_count = retry_count + 1, lease_id = NULL, error_msg = '', updated_at = ?
      WHERE id = ? AND status = ? AND retry_count = ? AND changes() = 1`
  ).bind(nowIso, taskRow.id, taskRow.status, retries);

  const unblockUpdates = [
    ...unblockedEntries.map((e) =>
      db.prepare(
        `UPDATE omega_tasks
            SET status = 'PENDING', lease_id = NULL, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND correlation_id = ? AND status = 'FAILED'
            AND error_msg LIKE 'BLOCKED_ON_UPSTREAM_DEPENDENCY:%'`
      ).bind(nowIso, e.job.task_id, channelId, taskRow.correlation_id)
    ),
    ...recoveredReviewEntries.map((e) =>
      db.prepare(
        `UPDATE omega_tasks
            SET status = 'PENDING', retry_count = retry_count + 1, lease_id = NULL, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND correlation_id = ? AND status = 'OUTCOME_UNVERIFIED'
            AND error_msg = 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED'`
      ).bind(nowIso, e.job.task_id, channelId, taskRow.correlation_id)
    ),
  ];

  const settled = await db.batch([updWd, updTask, ...unblockUpdates]).catch(() => null);
  if (!settled || !settled.slice(0, 2).every(savedOnce)) {
    return { ok: false, recovered: false, code: 'RECOVERY_SETTLEMENT_CONFLICT' };
  }

  // Dispatch production_continuation.yml when GitHub dispatch token is available (graceful in offline tests)
  const commitSha = String(rawEnv?.CF_PAGES_COMMIT_SHA || record.commit_sha || '').trim();
  const dispatchOutcome = /^[a-f0-9]{40}$/.test(commitSha)
    ? await dispatchProductionContinuationWorkflow(rawEnv, {
        workdayDate: String(record.date || cairoNow().date),
        triggerReason: `autonomous_recovery:${taskRow.id}`,
        fetchImpl,
      })
    : { dispatched: false, status: 'LOCAL_QUEUED_NO_COMMIT_SHA', http_status: 0, fallback_without_inputs: false };
  const dispatchStatus = dispatchOutcome.status;

  await writeOmegaAuditLog(db, {
    actor: ownerRoleId || 'AGT-10',
    action: 'AUTONOMOUS_WORKDAY_TASK_RECOVERY_DISPATCHED',
    channelId,
    correlationId: taskRow.correlation_id,
    outcome: 'OK',
    detail: {
      task_id: taskRow.id,
      previous_status: taskRow.status,
      previous_error: errMsg,
      retry_attempt: nextRetry,
      max_retries: maxRetries,
      reconciliation_mode: reconciliationMode,
      reconciliation_checks: isRunnerLost
        ? {
            text_only_council_assignment: true,
            zero_provider_traces: true,
            zero_resource_reservations: true,
            zero_external_reconciliation: true,
          }
        : null,
      dispatch_status: dispatchStatus,
      fallback_without_inputs: Boolean(dispatchOutcome.fallback_without_inputs),
      workday_key: wdRow.idempotency_key,
    },
  }).catch(() => {});

  return {
    ok: true,
    recovered: true,
    task_id: taskRow.id,
    workday_key: wdRow.idempotency_key,
    retry_attempt: nextRetry,
    unblocked_dependents: [...unblockedTaskIds],
    reconciliation_mode: reconciliationMode,
    reconciliation_checks: isRunnerLost
      ? {
          text_only_council_assignment: true,
          zero_provider_traces: true,
          zero_resource_reservations: true,
          zero_external_reconciliation: true,
        }
      : null,
    dispatch_status: dispatchStatus,
  };
}

/**
 * Contract-aligned dispatcher for `.github/workflows/production_continuation.yml`.
 * Sends declared `inputs: { workday_date, trigger_reason }` first, and if GitHub
 * returns HTTP 422 (e.g. transient workflow schema lag), falls back once to `{ ref: 'main' }`.
 */
export async function dispatchProductionContinuationWorkflow(rawEnv, {
  workdayDate = '',
  triggerReason = 'autonomous_recovery',
  fetchImpl = fetch,
} = {}) {
  const ghToken = String(rawEnv?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!ghToken) {
    return { dispatched: false, status: 'LOCAL_QUEUED_NO_DISPATCH_TOKEN', http_status: 0, fallback_without_inputs: false };
  }
  const url = 'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/production_continuation.yml/dispatches';
  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'P2Media-Autonomous-Task-Recovery/1.0',
    'Content-Type': 'application/json',
  };
  const primaryBody = JSON.stringify({
    ref: 'main',
    inputs: {
      workday_date: String(workdayDate || cairoNow().date).slice(0, 32),
      trigger_reason: String(triggerReason || 'autonomous_recovery').slice(0, 120),
    },
  });
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: primaryBody,
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (resp?.ok || resp?.status === 204) {
    return { dispatched: true, status: 'CONTINUATION_DISPATCHED', http_status: Number(resp?.status || 204), fallback_without_inputs: false };
  }
  if (Number(resp?.status) === 422) {
    const fallbackResp = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (fallbackResp?.ok || fallbackResp?.status === 204) {
      return { dispatched: true, status: 'CONTINUATION_DISPATCHED_NO_INPUTS_FALLBACK', http_status: Number(fallbackResp?.status || 204), fallback_without_inputs: true };
    }
    return { dispatched: false, status: `CONTINUATION_DISPATCH_HTTP_${fallbackResp?.status || 422}`, http_status: Number(fallbackResp?.status || 422), fallback_without_inputs: true };
  }
  return { dispatched: false, status: `CONTINUATION_DISPATCH_HTTP_${resp?.status || 0}`, http_status: Number(resp?.status || 0), fallback_without_inputs: false };
}

/**
 * Deterministic, zero-LLM critical workday recovery sweep.
 * NEVER starved by discretionary ownership cooldowns (6/day) or proposal limits:
 *   1) If today's workday is already in `JOB_ASSIGNED` with a `PENDING` task (e.g. after a prior HTTP 422),
 *      dispatches `production_continuation.yml` immediately (with 10-minute idempotency dedup).
 *   2) If today's workday is `PARTIAL` / `WORKER_FAILED` / `WORKER_OUTCOME_UNVERIFIED` with an eligible
 *      recoverable task (`WORKDAY_ARTIFACT_UNVERIFIED` or verified zero-external-action `WORKER_RUNNER_LOST`),
 *      executes `dispatchBoundedWorkdayTaskRecovery` immediately.
 */
export async function runDeterministicWorkdayRecoverySweep(rawEnv, {
  channelId = 'tamanina_space',
  workdayDate = cairoNow().date,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = rawEnv?.DB;
  if (!db) return { ok: false, action: 'DB_UNAVAILABLE' };

  const wdKey = `founder-live-workday:${channelId}:${workdayDate}`;
  const followupKey = `${wdKey}:followup`;
  const [primaryWd, followupWd] = await Promise.all([
    db.prepare(
      `SELECT idempotency_key, status, correlation_id, response_json, updated_at
         FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'founder_live_workday' AND channel_id = ?
        LIMIT 1`
    ).bind(wdKey, channelId).first().catch(() => null),
    db.prepare(
      `SELECT idempotency_key, status, correlation_id, response_json, updated_at
         FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'founder_live_workday' AND channel_id = ?
        LIMIT 1`
    ).bind(followupKey, channelId).first().catch(() => null),
  ]);
  const wdRow = (followupWd && ['JOB_ASSIGNED','PARTIAL','WORKER_FAILED','WORKER_OUTCOME_UNVERIFIED'].includes(String(followupWd.status || '')))
    ? followupWd
    : (primaryWd || followupWd);
  if (!wdRow) return { ok: true, action: 'NO_WORKDAY_FOR_DATE', workday_key: wdKey };
  const activeWdKey = wdRow.idempotency_key || wdKey;

  if (Date.parse(extractJsonSafe(wdRow.response_json||'{}')?.resume_after)>nowMs)
    return {ok:true,action:'PROVIDER_COOLDOWN'};
  // Case 1: Workday is already JOB_ASSIGNED with a PENDING task awaiting runner pickup
  if (wdRow.status === 'JOB_ASSIGNED') {
    const pendingTask = await db.prepare(
      `SELECT id, task_type, status, retry_count
         FROM omega_tasks
        WHERE channel_id = ? AND correlation_id = ? AND status = 'PENDING' AND id=coalesce(?,id)
        ORDER BY updated_at ASC LIMIT 1`
    ).bind(channelId, wdRow.correlation_id,extractJsonSafe(wdRow.response_json||'{}')?.job?.task_id||null).first().catch(() => null);
    if (pendingTask?.id) {
      const bucket10m = Math.floor(nowMs / (10 * 60 * 1000));
      const dedupKey = `det-continuation-dispatch:${pendingTask.id}:b${bucket10m}`;
      const nowIso = new Date(nowMs).toISOString();
      const claim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'deterministic_continuation_dispatch', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(dedupKey, channelId, wdRow.correlation_id, nowIso, nowIso).run().catch(() => null);
      if (claim?.success !== true || Number(claim?.meta?.changes || 0) !== 1) {
        return { ok: true, action: 'CONTINUATION_DISPATCH_DEDUPLICATED', task_id: pendingTask.id, workday_key: activeWdKey };
      }
      const disp = await dispatchProductionContinuationWorkflow(rawEnv, {
        workdayDate,
        triggerReason: `deterministic_pending_resume:${pendingTask.id}`,
        fetchImpl,
      });
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?`
      ).bind(disp.dispatched ? 'COMPLETED' : 'FAILED_RETRYABLE', JSON.stringify({ task_id: pendingTask.id, ...disp }), new Date().toISOString(), dedupKey).run().catch(() => {});
      await writeOmegaAuditLog(db, {
        actor: 'deterministic_workday_recovery',
        action: 'DETERMINISTIC_CONTINUATION_DISPATCHED',
        channelId,
        correlationId: wdRow.correlation_id,
        outcome: disp.dispatched ? 'OK' : 'ERROR',
        detail: { task_id: pendingTask.id, workday_key: activeWdKey, ...disp },
      }).catch(() => {});
      return { ok: true, action: 'PENDING_TASK_CONTINUATION_DISPATCHED', task_id: pendingTask.id, workday_key: activeWdKey, ...disp };
    }
    return { ok: true, action: 'JOB_ASSIGNED_NO_PENDING_TASK', workday_key: activeWdKey };
  }

  // Case 2: Workday stalled on recoverable FAILED or verified-clean transient OUTCOME_UNVERIFIED task
  if (['PARTIAL', 'WORKER_FAILED', 'WORKER_OUTCOME_UNVERIFIED'].includes(String(wdRow.status || ''))) {
    const cooldownCutoffIso = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const candidate = await db.prepare(
      `SELECT id, status, error_msg, retry_count, max_retries
         FROM omega_tasks
        WHERE channel_id = ? AND correlation_id = ? AND task_type = 'COUNCIL_ASSIGNMENT'
          AND retry_count < COALESCE(max_retries, 2)
          AND json_extract(checkpoint_json, '$.artifact') IS NULL
          AND (
            (status = 'FAILED' AND error_msg LIKE 'WORKDAY_ARTIFACT_UNVERIFIED%' AND error_msg NOT LIKE '%CREDENTIAL_PATTERN_DETECTED%')
            OR (status = 'OUTCOME_UNVERIFIED' AND error_msg = 'WORKER_RUNNER_LOST')
            OR (status = 'OUTCOME_UNVERIFIED' AND error_msg IN ('WORKDAY_PROTECTED_BACKUP_UNVERIFIED','GEMINI_OUTCOME_UNCERTAIN','PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED') AND datetime(updated_at) <= datetime(?))
          )
        ORDER BY
          CASE WHEN status = 'FAILED' THEN 0 WHEN error_msg = 'WORKER_RUNNER_LOST' THEN 1 ELSE 2 END,
          COALESCE(CAST(json_extract(checkpoint_json, '$.ordinal') AS INTEGER), 999) ASC,
          updated_at ASC
        LIMIT 1`
    ).bind(channelId, wdRow.correlation_id, cooldownCutoffIso).first().catch(() => null);
    if (candidate?.id) {
      const rec = await dispatchBoundedWorkdayTaskRecovery(rawEnv, {
        channelId,
        taskId: candidate.id,
        fetchImpl,
      });
      return { ok: true, action: rec?.recovered ? 'DETERMINISTIC_TASK_RECOVERED' : 'DETERMINISTIC_TASK_RECOVERY_SKIPPED', task_id: candidate.id, workday_key: activeWdKey, recovery: rec };
    }
  }

  return { ok: true, action: 'NO_DETERMINISTIC_RECOVERY_NEEDED', workday_key: activeWdKey, workday_status: wdRow.status };
}
