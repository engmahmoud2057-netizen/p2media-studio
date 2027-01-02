/**
 * P2Media Clean Architecture — Completed Workday-to-Studio Release Use Case (Application)
 * =======================================================================================
 */

import { finishDraft } from '../../_short-closing.js';
import { parseChannelMissionContract, buildChannelMissionDirective } from '../../_domain/channel/mission-contract-policies.js';
import { detectSameDaySiblingWorldCollision } from '../../_domain/context/scoped-context-projector.js';
import { releasePolicy } from '../../_studio-reserve.js';
import { verifyFirstDraftLessonCompliance } from '../../_omega-learning-verifier.js';
import { getEmployeeCraftBrief } from '../../_omega-employee-craft-library.js';
import { loadLatestMarwanCompetitorBrief, loadLatestSalmaSelfAuditBrief } from '../../_omega-competitor-scout.js';
import { selectTopicRelevantCompetitorSeo } from '../../_domain/analytics/competitor-scout-policies.js';
import { councilLock, countLessons, rejectedDraft } from '../../_studio-integrity.js';
import { studioCall, checkpoint, deferStudioStep } from '../../_studio-flight.js';
import { requestContext } from '../../_studio-transport.js';
import {
  validateDraft,
  planVerdicts,
  resumeData,
  revisionCode,
  eligibleStudioRevision,
  renewStudioLock,
  literalReviews,
  writerContext,
  lessonStatement,
  versePolicy,
  verseChoice,
  MAX_REVISIONS,
  TRANSIENT_PERSISTENT_CODES,
  PERSISTENT_TRANSIENT_MAX_ATTEMPTS,
  isTransientInfrastructureCode,
} from '../../_studio-remediation.js';
import { transitionEpisodeState } from '../../_budget-controller.js';
import {
  compileWorkdayStudioHandoff,
  extractSlotHoldDetails,
  computeEpisodeMaterialDigest,
} from '../../_r003-handoff-bridge.js';
import {
  CREATIVE_WRITER_MODELS,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
  extractJsonSafe,
  getCairoSeasonContext,
  IMMUTABLE_HARD_RED_LINES_AR,
  researchLiveTagsAndHashtags,
  runYppMonetizationAudit,
  uid,
} from '../../_creator-core.js';
import { loadActiveBanditSummaryForPrompt, loadLatestSalmaFeedbackForAgents } from '../../_audience-intelligence.js';
import {
  loadIndividualEmployeeMemories,
  recordEmployeeDecision,
  recordIndividualEmployeeMemory,
} from '../../_autonomous-company.js';
import { getOmegaActivationState, runEpisodeLifecycleIntelligenceHook } from '../../_omega-live-orchestrator.js';
import { hydrateEnvConfig } from '../../_omega-env-config.js';
import { createCorrelationId } from '../../_omega-foundation.js';
import {
  buildVerifiedOperationalContextForDecisions,
  evaluateAutonomousWorkdayReleaseDecision,
  syncAutonomousOperationalFreshness,
} from '../../_omega-autonomous-institution.js';
import { assignEpisodeToOperationalExperiment } from '../../_omega-artificial-scientist.js';
import { recordNaturalWorkdayPublishingDecision } from '../../_omega-public-workday.js';
import { deliverInstitutionalTelegramReport } from '../../_omega-telegram-executive.js';
import {
  evaluateAndEnrichEpisodePsychology,
  persistPsychologyHookTag,
} from '../../_omega-behavioral-psychology.js';
import {
  parseValidSurahAyahRef,
  detect14DayMeetingRepetition,
  detectDominantTitleKeywordRepetition,
} from '../../_domain/media/repetition-and-scripture-policy.js';
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import {
  extractApprovedAgt08Title,
  extractAgt05DesignSpec,
  buildRecentVisualVoiceAntiCloneDirective,
  normalizeEpisodePalette,
  buildUnifiedVisualVoiceContractDirective,
  STUDIO_WRITER_MAX_PROMPT_CHARS,
  buildBoundedStudioWriterPrompt,
} from '../../_domain/media/episode-pure-policies.js';
import {
  isProduction,
  productionChannelPaused,
  resolveLockedEpisodeTitle,
  extractAgt08SeoPackage,
  sanitizeEpisodeDescriptionWithHashtags,
  resolveCollisionFreePublishSchedule,
} from './episode-metadata-and-guards.js';
import { selfHealEpisodeForYpp, reviewStudioDraft } from './creative-polish-use-cases.js';

export async function releaseEpisodesFromCompletedWorkday(rawEnv, {
  channelId = 'tamanina_space',
  workdayId = '',
  workdayDate = null,
  missingOnly = false,
  slots = ['primary', 'secondary'],
  founderException = null,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', retryable: false, released: [] };
  if (!isProduction(env)) {
    return { ok: false, status: 'STUDIO_RELEASE_REQUIRES_PRODUCTION', retryable: false, released: [] };
  }
  if (channelId === 'zozo_crew' || channelId !== 'tamanina_space') {
    return { ...productionChannelPaused(), released: [] };
  }
  await ensureCreatorTables(db);
  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (!chRow || Number(chRow.auto_pilot_enabled) !== 1) {
    return { ...productionChannelPaused(), released: [] };
  }

  const actState = await getOmegaActivationState(db, env, { readOnly: true });
  if (actState.kill_switch_active || actState.operating_mode !== 'LIVE_ADAPTIVE') {
    return {
      ok: false,
      skipped: true,
      status: 'LIVE_ADAPTIVE_ACTIVATION_REQUIRED',
      operating_mode: actState.operating_mode,
      governance_block: actState.governance_block || null,
      retryable: false,
      released: [],
    };
  }

  const cairo = cairoNow();
  const requestedWd = String(workdayId || '').trim();
  const wdRow = requestedWd
    ? await db.prepare(
        `SELECT idempotency_key, correlation_id, status, response_json, updated_at
           FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = ?
            AND status IN ('COMPLETED', 'PARTIAL')
            AND json_valid(response_json)
            AND (json_extract(response_json, '$.workday_id') = ?
              OR json_extract(response_json, '$.origin_workday_id') = ?)
          ORDER BY updated_at DESC LIMIT 1`
      ).bind(channelId, requestedWd, requestedWd).first().catch(() => null)
    : await db.prepare(
        `SELECT idempotency_key, correlation_id, status, response_json, updated_at
           FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = ?
            AND status IN ('COMPLETED', 'PARTIAL')
            AND idempotency_key LIKE ?
            AND json_valid(response_json)
          ORDER BY updated_at DESC LIMIT 1`
      ).bind(channelId, `founder-live-workday:${channelId}:${(workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate)) ? workdayDate : cairo.date}%`).first().catch(() => null);

  if (!wdRow) {
    return {
      ok: false,
      skipped: true,
      status: 'VERIFIED_COMPLETED_WORKDAY_REQUIRED',
      cairo_date: cairo.date,
      retryable: false,
      released: [],
    };
  }

  const isApprovedReleaseCost = (receipt) => (
    receipt?.cost_usd === 0
    || (receipt?.provider === 'sandbase_deepseek_paid_emergency'
        && typeof receipt?.cost_usd === 'number'
        && receipt.cost_usd >= 0
        && receipt.cost_usd <= 0.05)
  );
  const wdJson = extractJsonSafe(wdRow.response_json) || {};
  const wdDate = String(wdJson.date || cairo.date);
  const wdCouncilReceipt = wdJson?.council?.receipt;
  if (!wdCouncilReceipt?.response_id || !isApprovedReleaseCost(wdCouncilReceipt)) {
    return {
      ok: false,
      status: 'WORKDAY_COUNCIL_RECEIPT_UNVERIFIED',
      retryable: false,
      released: [],
    };
  }

  const [specialistTasksRes, allWorkdayTasksRes] = await Promise.all([
    db.prepare(
      `SELECT id, checkpoint_json, updated_at FROM omega_tasks
        WHERE channel_id = ? AND task_type = 'COUNCIL_ASSIGNMENT' AND status = 'COMPLETED'
          AND correlation_id = ?
          AND json_valid(checkpoint_json)
          AND json_extract(checkpoint_json, '$.artifact.receipt.response_id') IS NOT NULL
          AND (json_extract(checkpoint_json, '$.artifact.receipt.cost_usd') = 0
            OR (json_extract(checkpoint_json, '$.artifact.receipt.provider') = 'sandbase_deepseek_paid_emergency'
                AND json_extract(checkpoint_json, '$.artifact.receipt.cost_usd') >= 0
                AND json_extract(checkpoint_json, '$.artifact.receipt.cost_usd') <= 0.05))
        ORDER BY updated_at ASC LIMIT 64`
    ).bind(channelId, wdRow.correlation_id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, status, checkpoint_json, error_msg, updated_at FROM omega_tasks
        WHERE channel_id = ? AND task_type = 'COUNCIL_ASSIGNMENT'
          AND correlation_id = ?
        ORDER BY updated_at ASC LIMIT 64`
    ).bind(channelId, wdRow.correlation_id).all().catch(() => ({ results: [] })),
  ]);
  const completedTasks = (specialistTasksRes?.results || []).map((r) => ({
    id: r.id,
    data: extractJsonSafe(r.checkpoint_json) || {},
  })).filter((t) => t.data?.artifact?.text_ar);
  const allWorkdayTasks = (allWorkdayTasksRes?.results || []).map((r) => ({
    id: r.id,
    status: r.status,
    error_msg: r.error_msg || '',
    updated_at: r.updated_at,
    data: extractJsonSafe(r.checkpoint_json) || {},
  }));

  if (completedTasks.length === 0) {
    return {
      ok: false,
      status: 'WORKDAY_SPECIALIST_DELIVERABLES_REQUIRED',
      retryable: false,
      released: [],
    };
  }

  const extra=wdJson.founder_followup===true;
  const canonicalMtgId=(extra?'CMTG-TG:':'CMTG-PUB:')+channelId+':'+wdDate;
  if(extra && (wdJson.scheduledMeeting!==canonicalMtgId || wdDate!==cairo.date ||
      wdRow.idempotency_key!=='founder-live-workday:'+channelId+':'+wdDate+':followup'))
    return {ok:false,status:'FOLLOWUP_SCOPE_UNVERIFIED',released:[]};
  const mtgRow = await db.prepare(
    'SELECT id, decision_json, model_used FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1'
  ).bind(canonicalMtgId, channelId).first().catch(() => null);
  const mtgDec = extractJsonSafe(mtgRow?.decision_json) || {};
  const hasVerifiedCanonicalMtg = Boolean(
    mtgRow?.id && mtgDec?.model_generated && mtgDec?.provenance?.response_id && isApprovedReleaseCost(mtgDec?.provenance)
  );
  const effectiveMeetingId = hasVerifiedCanonicalMtg ? mtgRow.id : `WD-COUNCIL:${wdJson.workday_id || wdDate}`;

  const requestedSlots = (Array.isArray(slots) ? slots : ['primary', 'secondary'])
    .filter((s) => s === 'primary' || s === 'secondary');
  const explicitSovereignCount = Number.isInteger(Number(mtgDec?.sovereign_episode_count))
    ? Math.max(0, Number(mtgDec.sovereign_episode_count))
    : (Number.isInteger(Number(wdJson?.sovereign_episode_count))
      ? Math.max(0, Number(wdJson.sovereign_episode_count))
      : null);
  const rawActiveSlots = hasVerifiedCanonicalMtg ? requestedSlots : requestedSlots.slice(0, 1);
  const effectiveSovereignCount = explicitSovereignCount !== null ? explicitSovereignCount : rawActiveSlots.length;
  const activeSlots = explicitSovereignCount===null?rawActiveSlots:
    rawActiveSlots.filter(slot=>['primary','secondary'].indexOf(slot)<effectiveSovereignCount);

  const decisions=planVerdicts(mtgDec,[...(wdJson.history||[]),...completedTasks]);
  if(extra) {
    const {followupVerdicts}=await import('../../_omega-public-workday.js');
    if(!hasVerifiedCanonicalMtg || !['primary','secondary'].every((k,i)=>wdJson.agenda?.[i]?.topic_ar===mtgDec['today_'+k+'_slot']?.topic_ar))
      return {ok:false,status:'FOLLOWUP_AGENDA_MISMATCH',released:[]};
    const direct=followupVerdicts(mtgDec,[...(wdJson.history||[]),{job:wdJson.job,artifact:wdJson.artifact}]);
    for(const k of ['primary','secondary']) if(direct[k]!=='APPROVE_SLOT'||decisions[k]!=='APPROVE_SLOT')
      decisions[k]=direct[k]==='HOLD_DAY'?'HOLD_DAY':'HARD_HOLD';
  }
  const sovereignTopics = [
    mtgDec?.today_primary_slot?.topic_ar,
    mtgDec?.today_secondary_slot?.topic_ar,
    ...(Array.isArray(wdJson?.agenda) ? wdJson.agenda.map((a) => a?.topic_ar || a?.title_ar || (typeof a === 'string' ? a : '')) : []),
  ].map((t) => String(t || '').trim()).filter(Boolean);
  const sovereignWindows = [
    mtgDec?.today_primary_slot?.recommended_publish_time_cairo,
    mtgDec?.today_secondary_slot?.recommended_publish_time_cairo,
  ].map((w) => String(w || '').trim()).filter(Boolean);
  const sovereignDecision = await recordNaturalWorkdayPublishingDecision(db, env, {
    channelId,
    workdayId: wdJson.workday_id || wdRow.idempotency_key,
    workdayDate: wdDate,
    meetingId: effectiveMeetingId,
    episodeCount: effectiveSovereignCount,slotDecisions:decisions,
    topics: [...new Set(sovereignTopics)].slice(0, 4),
    creativeDirectionAr: String(mtgDec?.today_primary_slot?.motion_mode || mtgDec?.creative_direction_ar || 'توجيه إبداعي مستقل لوردية العمل').slice(0, 260),
    targetDurationSec: Number.isFinite(Number(mtgDec?.today_primary_slot?.target_duration_sec))
      ? Number(mtgDec.today_primary_slot.target_duration_sec)
      : null,
    publishWindowsCairo: sovereignWindows,
    initiatedByAgentId: 'AGT-01',
    participatingAgents: [...new Set(['AGT-01', 'AGT-04', ...completedTasks.map((t) => t.data?.owner_role_id).filter(Boolean)])],
    triggerEvidenceIds: [wdJson.workday_id || wdRow.idempotency_key, wdCouncilReceipt.response_id].filter(Boolean),
    executionTraceId: wdCouncilReceipt.trace_id || null,
    correlationId: wdRow.correlation_id || createCorrelationId('OMG-SOV'),
    createProductionTasks: false,
  }).catch(() => null);

  let policy;
  try {
    policy=await releasePolicy(db,channelId,wdDate);
  } catch {
    // Never infer authorization from missing or unreadable decision data.
    const code='STUDIO_DECISION_READ_FAILED';
    await deliverInstitutionalTelegramReport(db,env,{
      channelId,category:'studio_release_report',reportKey:code+':'+channelId+':'+wdDate,
      titleAr:'⚠️ تعذّر قراءة قرار تسليم الوردية للاستوديو',
      bodyAr:wdDate+' • '+code+'\nتوقفت عملية التسليم قبل حجز أي خانة.',
      evidenceIds:[wdRow.idempotency_key],
    }).catch(()=>null);
    return {ok:false,status:code,retryable:true,released:[]};
  }
  for (const slot of ['primary','secondary']) {
    const saved=policy.slots[slot];
    if (saved==='HARD_HOLD'||(saved==='REJECT_IDEA' && decisions[slot]!=='HARD_HOLD')) decisions[slot]=saved;
  }
  if ((extra || policy.followup) && (policy.followup!==wdJson.workday_id || !extra))
    return {ok:true,status:'HELD_BY_EXECUTIVE',released:[]};
  if (decisions.primary==='HOLD_DAY' || (policy.held && effectiveSovereignCount>0)) return {ok:true,status:'HELD_BY_EXECUTIVE',released:[]};
  if (effectiveSovereignCount === 0) {
    return {
      ok: true,
      status: 'POSTPONED_BY_SOVEREIGN_DECISION',
      channel_id: channelId,
      workday_id: wdJson.workday_id || null,
      workday_date: wdDate,
      meeting_id: effectiveMeetingId,
      operating_mode: actState.operating_mode,
      episode_count: 0,
      sovereign_decision_id: sovereignDecision?.decision_id || null,
      released: [],
    };
  }

  const bible = extractJsonSafe(chRow.character_bible_json) || {};
  const isReligiousChannel = versePolicy(channelId)==='OPTIONAL';
  const cairoSeasonT = getCairoSeasonContext(wdDate);
  if (!missingOnly) {
    // Bound freshness sync tightly so it never starves the 104s LLM release window.
    await Promise.race([
      syncAutonomousOperationalFreshness(env, {
        channelId,
        maxAgeMinutes: 180,
        runCuriosityAndExperiments: false,
      }).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
  }
  const [salmaFb, indivMems, recentRowsRes, freshOpCtx, banditBriefAr] = await Promise.all([
    loadLatestSalmaFeedbackForAgents(db, { channelId, agentIds: ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-12', 'AGT-15'] }).catch(() => []),
    loadIndividualEmployeeMemories(db, { channelId, limit: 8, excludeStudioRevisions: true, diversifyByEmployee: true }).catch(() => []),
    db.prepare('SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10').bind(channelId).all().catch(() => ({ results: [] })),
    buildVerifiedOperationalContextForDecisions(db, env, { channelId }).catch(() => null),
    loadActiveBanditSummaryForPrompt(db, { channelId }).catch(() => ''),
  ]);
  const recentTitles = (recentRowsRes?.results || []).map((r) => r.title_ar).filter(Boolean);
  const freshMetricsBriefAr = freshOpCtx
    ? `\nحالة القناة الموثقة الآن (حداثة البيانات: ${freshOpCtx.telemetry_freshness?.status}، عمرها ${freshOpCtx.telemetry_freshness?.age_hours ?? '—'} ساعة): المشتركون=${freshOpCtx.subscribers?.value ?? '—'} | مشاهدات 28ي=${freshOpCtx.views_28d?.value ?? 'PENDING_DATA'} | الاحتفاظ=${freshOpCtx.avg_pct_viewed?.value ?? 'PENDING_DATA'}% | CTR الرسمي=${freshOpCtx.official_ctr?.status === 'MEASURED' ? `${freshOpCtx.official_ctr.value}%` : 'PENDING_DATA'}${freshOpCtx.tomorrow_focus_from_eod ? ` | تركيز اليوم من مراجعة الأمس: ${String(freshOpCtx.tomorrow_focus_from_eod).slice(0, 140)}` : ''}`
    : '';

  // R003 Handoff Bridge: compile per-slot inside the release loop (never `.slice(0, 6)` or `.slice(0, 320)`!).
  const salmaBriefAr = salmaFb.length
    ? `\nتوصيات سلمى (AGT-03) من بيانات الجمهور:\n${salmaFb.slice(0, 8).map((f) => `- [${f.target_agent_id}]: ${f.actionable_recommendation_ar}`).join('\n')}${banditBriefAr || ''}`
    : (banditBriefAr || '');
  const appliedSpecialistMems = indivMems.filter((m) => !m.evidence_source?.startsWith('studio-revision:')).slice(0, 8);
  const appliedSpecialistMemIds = appliedSpecialistMems.map((m) => m.id).filter(Boolean);
  const memBriefAr = appliedSpecialistMems.length
    ? `\nذاكرة الموظفين الفردية المعتمدة:\n${appliedSpecialistMems.map((m) => `- [${m.employee_id}]: ${m.lesson_ar}`).join('\n')}`
    : '';

  const readyStates = new Set(['ypp_approved_ready_to_render','remediated_ready_to_rerender',
    'youtube_upload_scheduled','youtube_upload_not_public_verified','published_youtube_verified']);
  const syncMeetingReleasedState = async () => {
    const readyIds = released.filter(r => r.episode_id && readyStates.has(r.publish_status)).map(r => r.episode_id);
    if (!readyIds.length || !effectiveMeetingId) return;
    try {
      const mRow = await db.prepare('SELECT decision_json FROM creator_meetings WHERE id = ? AND channel_id = ?')
        .bind(effectiveMeetingId, channelId).first();
      const parsedMtg = extractJsonSafe(mRow?.decision_json);
      if (parsedMtg && (parsedMtg.production_plan_approved !== true || parsedMtg.studio_state === 'HOLD_FOR_PRODUCTION_RELEASE')) {
        const mergedIds = [...new Set([...(Array.isArray(parsedMtg.released_episode_ids) ? parsedMtg.released_episode_ids : []), ...readyIds])];
        const updatedMtg = {
          ...parsedMtg,
          studio_state: 'RELEASED_AFTER_AUTONOMOUS_DELIBERATION',
          production_plan_approved: true,
          independent_employee_deliberation_verified: true,
          released_episode_ids: mergedIds,
          released_at: new Date().toISOString(),
        };
        await db.prepare('UPDATE creator_meetings SET decision_json = ? WHERE id = ? AND channel_id = ?')
          .bind(JSON.stringify(updatedMtg), effectiveMeetingId, channelId).run();
      }
    } catch { /* non-fatal; episodes are already safely committed */ }
  };

  const released = [];
  const reviews = literalReviews([...completedTasks,...(wdJson.history || []).filter(e =>
    e.artifact?.receipt?.response_id && isApprovedReleaseCost(e.artifact.receipt)
  ).map(e=>({...e.job,artifact:e.artifact}))]);
  const canRevise = env.P2MEDIA_DUAL_INTELLIGENCE_MODE === 'active';
  const queue = [...new Set(activeSlots)];
  const reqCtx = requestContext();
  const deadline = Math.min(Date.now() + 103000, reqCtx ? reqCtx.start + 102000 : Infinity);
  // Protect live Cloudflare Worker subrequest budgets: execute at most 3 in-process revision retries per HTTP request,
  // handing remaining revisions (up to MAX_REVISIONS=100 total) cleanly to subsequent heartbeats via D1 FAILED_RETRYABLE.
  const perCallRevisionCap = reqCtx ? 3 : MAX_REVISIONS;
  const perSlotCallCount = new Map();
  const blocked=new Set(),cooldowns=new Map();
  for (const slot of queue) {
    if (Date.now()>=deadline-10000) break;
    perSlotCallCount.set(slot, (perSlotCallCount.get(slot) || 0) + 1);
    let replacement=decisions[slot]==='REJECT_IDEA';
    if (decisions[slot]==='HARD_HOLD') {
      const holdInfo = extractSlotHoldDetails([...(wdJson.history || []), ...completedTasks], slot, { workdayId: wdJson.workday_id || null });
      released.push({
        slot,
        rejected: true,
        status: 'HOLD_FOR_PRODUCTION_RELEASE',
        decided_by: holdInfo.decided_by,
        blocking_ordinal: holdInfo.blocking_ordinal,
        reason_code: holdInfo.reason_code,
        reason_ar: holdInfo.reason_ar,
        workday_id: holdInfo.workday_id,
        revision: holdInfo.revision,
      });
      continue;
    }
    const rawExcId = founderException && typeof founderException === 'object' ? String(founderException.exceptionId || '').trim() : '';
    const excId = /^[A-Za-z0-9_-]{3,32}$/.test(rawExcId) ? rawExcId : '';
    const releaseKey = excId
      ? `studio-workday-exception:${channelId}:${wdDate}:${slot}:${excId}`
      : `studio-workday-release:${channelId}:${wdDate}:${slot}`;
    const existingClaim = await db.prepare(
      `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ? AND scope = 'studio_workday_release' LIMIT 1`
    ).bind(releaseKey).first().catch(() => null);

    const prior = extractJsonSafe(existingClaim?.response_json) || {};
    const khalidReview = mtgDec?.council_context?.khalid_critic_review || null;
    const unappliedKhalidSlotVeto = Boolean(
      !extra
      && khalidReview
      && khalidReview.approved === false
      && !khalidReview.skipped
      && khalidReview.revised_applied !== true
      && ['REVISE', 'REJECT', 'REJECT_IDEA'].includes(String(khalidReview[`${slot}_verdict`] || 'REVISE').toUpperCase())
    );
    const priorWasTopicRepetition = [prior.code, prior.initial_rejection?.code].includes('ANTI_REPETITION_BLOCKED')
      && [prior.reasons, prior.initial_rejection?.reasons].flat().some((r) => /^(?:REPEATED_TOPIC|DUPLICATE_)/.test(String(r || '')));
    const priorWasHajarIdeaRepetition = [prior.code, prior.initial_rejection?.code].includes('AGT07_REVISION_REQUIRED')
      && Array.isArray(prior.notes)
      && prior.notes.some((n) => /(?:فكرة\s+مكررة|موضوع\s+مكرر|تكرار\s+الموضوع|ابتكر[يو]?\s+فكرة\s+جديدة|استبدل[يو]?\s+الفكرة|REJECT_IDEA)/iu.test(String(n || '')));
    if (prior.code==='REJECT_IDEA'||prior.initial_rejection?.code==='REJECT_IDEA'||unappliedKhalidSlotVeto||priorWasTopicRepetition||priorWasHajarIdeaRepetition) replacement=true;
    if(extra && replacement) {released.push({slot,rejected:true,status:'REJECT_IDEA'});continue;}
    const persistentOpts = { allowPersistentTransient: env?.P2MEDIA_RUNTIME_ENV === 'production' && env?.P2MEDIA_PERSISTENT_TASK_RETRY !== 'false' };
    const revising = canRevise && eligibleStudioRevision(existingClaim?.status,prior,slot,persistentOpts);
    if (existingClaim?.status === 'COMPLETED' || (!revising && existingClaim?.status === 'COMPLETED_REJECTED')) {
      const prev = extractJsonSafe(existingClaim.response_json) || {};
      if (existingClaim.status === 'COMPLETED_REJECTED') {
        released.push({
          slot,
          already_released: true,
          rejected: true,
          status: 'WORKDAY_SLOT_AUTONOMOUSLY_REJECTED',
          reason_ar: prev.reason_ar || null, error:prev.error || null, attempts:prev.attempts || 0,
          llm_calls: 0,
        });
        continue;
      }
      const existingEp = prev.episode_id
        ? await db.prepare('SELECT id, title_ar, publish_status, ypp_score, meeting_id FROM creator_episodes WHERE id = ? AND channel_id=? LIMIT 1').bind(prev.episode_id,channelId).first().catch(() => null)
        : null;
      released.push({
        slot,
        already_released: true,
        episode_id: existingEp?.id || null,
        title_ar: existingEp?.title_ar || prev.title_ar || null,
        publish_status: existingEp?.publish_status || prev.publish_status || null,
        llm_calls: 0,
      });
      await syncMeetingReleasedState();
      continue;
    }

    const corr = createCorrelationId('OMG-REL');
    const nowIso = new Date().toISOString();
    const state = revising ? resumeData(prior,slot,reviews) : null;
    const savedStep=state?.checkpoint || {resumeCount:0};
    const flight={db,blocked,cooldowns,key:releaseKey,owner:corr,channel:channelId,attempt:state?.attempts||0};
    const invoke=(step,fn)=>studioCall({...flight,step,
      valid:r=>step!=='writer'||Boolean(extractJsonSafe(r?.text)?.release_decision || extractJsonSafe(r?.text)?.script?.scenes),
      timeout:Math.max(1,Math.min(95000,deadline-Date.now()))},fn);
    const snapshot=()=>({...state,slot,attempts:flight.attempt,checkpoint:savedStep,code:'STUDIO_STEP_INTERRUPTED'});
    const claimRes = revising ? await db.prepare(
      `UPDATE omega_idempotency_keys SET correlation_id=?, status='IN_PROGRESS',response_json=?,updated_at=?
       WHERE scope='studio_workday_release' AND idempotency_key=? AND channel_id=? AND status=? AND response_json=?`
    ).bind(corr,JSON.stringify(snapshot()),nowIso,releaseKey,channelId,existingClaim.status,existingClaim.response_json).run()
    : await db.prepare(
      `INSERT INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'studio_workday_release', ?, ?, 'IN_PROGRESS', ?, ?, ?)
       ON CONFLICT(idempotency_key) DO UPDATE SET
         correlation_id = excluded.correlation_id,
         response_json = excluded.response_json,
         status = 'IN_PROGRESS',
         updated_at = excluded.updated_at
       WHERE omega_idempotency_keys.scope = 'studio_workday_release'
         AND ((omega_idempotency_keys.status = 'FAILED_RETRYABLE' AND ? = 0
             AND omega_idempotency_keys.response_json IS ?
             AND COALESCE(json_extract(omega_idempotency_keys.response_json,'$.attempts'),0)=0)
           OR (omega_idempotency_keys.status = 'IN_PROGRESS'
             AND COALESCE(TRIM(omega_idempotency_keys.response_json), '') = ''
             AND datetime(omega_idempotency_keys.updated_at) <= datetime('now', '-45 minutes')))`
    ).bind(releaseKey, channelId, corr, JSON.stringify(snapshot()), nowIso, nowIso, Number(missingOnly),existingClaim?.response_json ?? null).run().catch(() => null);

    if (claimRes?.success !== true || Number(claimRes?.meta?.changes) !== 1) {
      released.push({ slot, skipped: true, status: 'RELEASE_CLAIM_IN_PROGRESS' });
      continue;
    }

    let rejectedPayload=savedStep.draft;
    const reject = async (payload, extraNotes=[], uncertain=false) => {
      const transientCode = String(payload?.code || '');
      const revAttempts = Number.isInteger(state?.revision_attempts) ? state.revision_attempts : (state?.attempts || 0);
      const persistentDefer = !uncertain && canRevise && persistentOpts.allowPersistentTransient
        && TRANSIENT_PERSISTENT_CODES.has(transientCode)
        && (flight.attempt || 0) < PERSISTENT_TRANSIENT_MAX_ATTEMPTS;
      const retry = !uncertain && canRevise && Boolean(revisionCode(payload)) && revAttempts < MAX_REVISIONS;
      const result = {
        ...state,
        ...payload,
        slot,
        revision_attempts: revAttempts,
        rejected: true,
        notes: [...new Set([...(state?.notes || reviews), ...extraNotes])],
      };
      if (persistentDefer) {
        result.attempts = flight.attempt || 0;
        result.retryAt = Date.now() + Math.min(720000, 180000 * (2 ** Math.min(flight.attempt || 0, 3)));
      }
      delete result.checkpoint;
      if (!retry && !persistentDefer) result.error = {terminal:true,code:payload.code,attempts:state?.attempts || 0,revision_attempts:revAttempts,reasons:payload.reasons || []};
      const status = uncertain ? 'OUTCOME_UNVERIFIED' : (retry || persistentDefer) ? 'FAILED_RETRYABLE' : 'COMPLETED_REJECTED';
      const settle = db.prepare(`UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=?
        WHERE idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'`)
        .bind(status,JSON.stringify(result),new Date().toISOString(),releaseKey,corr);
      const batch = [settle];
      if (policy.id && ['HARD_HOLD','CEO_ADJUDICATION_HELD_RELEASE','SPECIALIST_COMPLIANCE_VETO','WORKDAY_TASK_COMPLIANCE_VETO','REJECT_IDEA'].includes(payload.code)) {
        batch.push(db.prepare(`UPDATE omega_dynamic_publish_decisions SET verdict='HOLD_FOR_PRODUCTION_RELEASE',
          new_value_json=json_set(new_value_json,'$.slot_decisions.'||?,?,'$.publish_action','HOLD_FOR_PRODUCTION_RELEASE')
          WHERE id=? AND changes()=1`).bind(slot,payload.code==='REJECT_IDEA'?'REJECT_IDEA':'HARD_HOLD',policy.id));
      }
      if (state && !retry && !persistentDefer && !isTransientInfrastructureCode(state?.initial_rejection?.code)) batch.push(lessonStatement(db,releaseKey,channelId,wdDate,state,'blocked:'+payload.code));
      if (rejectedPayload && env.P2MEDIA_RUNTIME_ENV==='production') batch.push(rejectedDraft(db,releaseKey,corr,channelId,flight.attempt,rejectedPayload,payload.code,result.notes,payload.reasons));
      const [saved] = await db.batch(batch);
      if (saved?.meta?.changes!==1) throw new Error('REVISION_FENCE_LOST');
      const canContinueInThisCall = (perSlotCallCount.get(slot) || 0) < perCallRevisionCap;
      if (retry && !persistentDefer && canContinueInThisCall) queue.push(slot);
      else released.push({ok:false,slot,rejected:!(retry || persistentDefer),retryable:Boolean(retry || persistentDefer),...payload,...(!(retry || persistentDefer)?{error:result.error}:{}),attempts:result.attempts ?? (state?.attempts || 0)});
    };
    // Fence each costly handoff and keep the owner alive during long provider waits.
    let pending=null, lost=false, step='prepare';
    const heartbeat=async next=>{
      step=next;
      if (pending) await pending;
      if (lost) throw new Error('REVISION_FENCE_LOST');
      await renewStudioLock(db,releaseKey,corr);
    };
    const timer=setInterval(()=>{
      if (!pending && !lost) pending=renewStudioLock(db,releaseKey,corr)
        .catch(()=>{lost=true;}).finally(()=>{pending=null;});
    }, 30000);
    try {
    const originalSlot=mtgDec?.['today_'+slot+'_slot']||{};
    const mtgSlot = replacement?null:mtgDec?.['today_'+slot+'_slot'] || wdJson?.agenda?.[slot === 'secondary' ? 1 : 0] || null;
    const handoff = compileWorkdayStudioHandoff({
      completedTasks,
      workdayHistory: wdJson.history || [],
      workdayJson: wdJson,
      mtgDec,
      slot,
      replacement,
      tenantId: 'p2media',
      channelId,
      memoryCandidates: indivMems,
      ...(Number.isFinite(Number(env?.R003_MAX_BINDING_CHARS)) && Number(env.R003_MAX_BINDING_CHARS) > 0
        ? { maxBindingChars: Number(env.R003_MAX_BINDING_CHARS) }
        : {}),
    });
    if (handoff.binding_overflow_hold?.held) {
      await reject({
        slot,
        rejected: true,
        status: 'HOLD_FOR_PRODUCTION_RELEASE',
        code: handoff.binding_overflow_hold.code,
        decided_by: 'R003_CONTEXT_COMPILER',
        reason_ar: handoff.binding_overflow_hold.reason_ar,
        required_remediation_ar: handoff.binding_overflow_hold.required_remediation_ar,
        binding_chars: handoff.binding_overflow_hold.binding_chars,
        max_binding_chars: handoff.binding_overflow_hold.max_binding_chars,
      });
      continue;
    }
    if (!replacement && handoff.topic_resolution.effective_replacement) {
      replacement = true;
    }
    const effTopic = handoff.topic_resolution.effective_topic_ar;
    const specialistBriefAr = handoff.specialist_brief_ar;
    const channelMission = parseChannelMissionContract(chRow);
    const channelMissionDirectiveAr = buildChannelMissionDirective(channelMission);
    const slotSpecificKhalidGuidance = String(
      khalidReview?.[`${slot}_guidance_ar`]
      || khalidReview?.revision_guidance_ar
      || ''
    ).slice(0, 650);
    const khalidBannedMotifsHint = Array.isArray(khalidReview?.banned_motifs) && khalidReview.banned_motifs.length
      ? ` | موتيفات ممنوعة: ${khalidReview.banned_motifs.slice(0, 8).join('، ')}`
      : '';
    const khalidWriterVetoNotes = unappliedKhalidSlotVeto
      ? [`توجيه إلزامي من الناقد خالد (AGT-14) للخانة ${slot === 'secondary' ? 'الثانية (secondary)' : 'الأولى (primary)'} — الفكرة الأولية («${String(originalSlot.topic_ar || '').slice(0, 80)}») مرفوضة للتكرار؛ ابتكري فكرة وموضوعاً وعنواناً جديدين تماماً بعيداً عنها وطبّقي الجزء الخاص بالخانة ${slot === 'secondary' ? 'الثانية' : 'الأولى'} فقط: ${String(khalidReview?.critique_ar || '').slice(0, 650)} | ${slotSpecificKhalidGuidance}${khalidBannedMotifsHint}`]
      : [];
    const khalidReviewerCheckNotes = unappliedKhalidSlotVeto
      ? [`معيار مراجعة هاجر (AGT-07) للخانة الواحدة (${slot} فقط — هذه المسودة تمثّل حلقة واحدة بديلة للخانة ${slot} فقط وليست الحلقتين معاً!): الفكرة الصباحية المرفوضة («${String(originalSlot.topic_ar || '').slice(0, 80)}») تم استبدالها بالفعل بهذه المسودة. تحققي فقط من: (1) أن المسودة المرفقة موضوعها وعنوانها مختلفان فعلاً عن الفكرة المرفوضة؛ (2) سلامة الضوابط الشرعية والحشمة وصفر موسيقى وصحة التلاوة إن وُجدت؛ (3) تطابق العنوان والمحتوى لسياسات YPP. إذا تحققت هذه الشروط اعتمدي الحلقة (APPROVE) فوراً ولا ترفضيها بحجة قرار خالد القديم أو لعدم احتوائها على الخانة الأخرى.`]
      : [];
    const isStaleKhalidDualSlotConfusionNote = (n) => /لا يمثل الحلتين الجديدتين|القرار إلزامي من الناقد خالد|توجيه إلزامي من الناقد خالد/i.test(String(n || ''));
    const isRawReviewJsonBlob = (n) => /^\s*\{\s*"decision"\s*:/i.test(String(n || ''));
    const formatCompactNote = (raw) => {
      const s = String(raw || '').trim();
      if (!s || isRawReviewJsonBlob(s)) return '';
      if (/^\s*\{\s*"agent"\s*:/i.test(s)) {
        const parsed = extractJsonSafe(s);
        if (parsed && Array.isArray(parsed.checks)) {
          const failed = parsed.checks.filter((c) => c && c.passed === false);
          if (failed.length) {
            return `ملاحظات هاجر (YPP ${parsed.score ?? ''}/100): ${failed.map((c) => `${c.code}: ${c.detail_ar || c.label_ar}`).join(' | ')}`;
          }
          return '';
        }
      }
      return s;
    };
    const sanitizeRevisionNotes = (list) => (Array.isArray(list) ? list : [])
      .map(formatCompactNote)
      .filter(Boolean)
      .slice(-4);
    const priorReviewNotesClean = replacement
      ? sanitizeRevisionNotes(state?.notes).filter((n) => !isStaleKhalidDualSlotConfusionNote(n))
      : sanitizeRevisionNotes(state?.notes || reviews);
    const slotReviewNotes = replacement
      ? [...new Set([...khalidReviewerCheckNotes, ...priorReviewNotesClean])]
      : [...new Set([...priorReviewNotesClean, ...khalidReviewerCheckNotes, ...handoff.reviewer_handoff_notes])];

    // Phase 3 Genuine Autonomous Release Adjudication (never hardcode approval=true, never bypass failed/unverified mandatory reviews!)
    const preGate = evaluateAutonomousWorkdayReleaseDecision({
      slot,
      proposedTopicAr: effTopic,
      replacement,
      workdayJson: wdJson,
      completedTasks,
      allWorkdayTasks,
      recentTitles,
    });
    if (preGate.decision === 'REJECT') {
      const rejPayload = {
        slot,
        rejected: true,
        status: 'WORKDAY_SLOT_AUTONOMOUSLY_REJECTED',
        code: preGate.code,
        decided_by: preGate.decided_by,
        reason_ar: preGate.reason_ar,
      };
      await reject(rejPayload);
      await recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-01',
        decisionType: 'workday_episode_autonomous_rejection',
        decisionSummaryAr: `رفض تحرير الخانة (${slot}) لطابور الاستوديو ذاتياً (${preGate.code})`,
        rationaleAr: preGate.reason_ar,
        evidenceCited: { workday_id: wdJson.workday_id || null, slot },
        memoryIdsApplied: appliedSpecialistMemIds,
        outcomeStatus: 'RECORDED',
      }).catch(() => null);
      continue;
    }
    /* repetition & scripture helpers imported cleanly from _domain/_infrastructure */
    const proposal = verseChoice(channelId,mtgSlot,parseValidSurahAyahRef);
    const recentRepWindow = await loadRecent14DayTopicsAndVerses(db, channelId, wdDate, { excludeMeetingId:effectiveMeetingId, forEpisodeRelease:true });
    if (!state) {
      if (replacement) {await reject({status:'REJECT_IDEA',code:'REJECT_IDEA'}, khalidWriterVetoNotes);continue;}
      if (proposal.error) {
        await reject({status:proposal.error,code:proposal.error});
        continue;
      }
      const check = detect14DayMeetingRepetition({['today_'+slot+'_slot']:{surah_ayah_ref:proposal.ref,topic_ar:effTopic}},recentRepWindow);
      if (check.repeated) {
        await reject({status:'ANTI_REPETITION_BLOCKED',code:'ANTI_REPETITION_BLOCKED',reasons:check.reasons});
        continue;
      }
      if (decisions[slot]==='REVISE' || reviews.some(n=>/REVISION_REQUIRED|REVISE|لا يُ?عتمد الإنتاج|يحتاج (?:إلى )?تعديل|مطلوب تعديل|تعديلات إلزامية/i.test(n))) {
        await reject({status:'AGT07_REVISION_REQUIRED',code:'AGT07_REVISION_REQUIRED'});
        continue;
      }
    }
    const lessonIds=[];
    const writerNotes = [...new Set([...priorReviewNotesClean, ...khalidWriterVetoNotes])];
    const brief = await writerContext(db,channelId,wdDate,recentRepWindow,writerNotes,state?.attempts,lessonIds)
      +(versePolicy(channelId)==='OPTIONAL'?'\nCouncil lock: REFLECTION_ONLY or only the council-authorized reference if present: '+JSON.stringify(originalSlot.surah_ayah_ref||null):'');
    const effMode = String(mtgSlot?.motion_mode || '').trim();
    const effEngine = String(mtgSlot?.visual_engine || 'engine_d_hybrid').trim();

    const preHook = await runEpisodeLifecycleIntelligenceHook(db, env, {
      stage: 'pre_generate',
      channelId,
      meetingId: effectiveMeetingId,
      taskQueryAr: effTopic,
      correlationId: corr,
    }).catch(() => ({ promptHintAr: '', prompt_hint_ar: '' }));

    const slotTasksForBridge = extra ? completedTasks.filter((t) => t.data.slot === slot) : completedTasks;
    const siblingTopicForSlot = slot === 'secondary'
      ? String(mtgDec?.today_primary_slot?.topic_ar || '').trim()
      : String(mtgDec?.today_secondary_slot?.topic_ar || '').trim();
    const recentStyleRowsRes = await db.prepare(
      `SELECT script_json FROM creator_episodes
        WHERE channel_id = ? AND publish_status NOT IN ('cancelled','qa_exhausted_escalated')
          AND json_valid(script_json)
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] }));
    // Bidirectional deadlock-free cross-heartbeat sibling visibility — loaded BEFORE title/SEO/art bridges
    // so a mislabeled workday task can NEVER lock `primary` onto an already-committed `secondary` title!
    const siblingSlotName = slot === 'primary' ? 'secondary' : 'primary';
    let siblingLiveTitleAr = '';
    let siblingLiveTopicAr = '';
    let siblingLiveHookAr = '';
    let siblingLiveScriptJson = '';
    let siblingEpisodeSnapshot = null;
    let siblingIsAuthoritative = false;
    if (!excId) {
      const siblingKey = `studio-workday-release:${channelId}:${wdDate}:${siblingSlotName}`;
      const siblingRow = await db.prepare(
        `SELECT status, response_json FROM omega_idempotency_keys
          WHERE idempotency_key = ? AND scope = 'studio_workday_release' LIMIT 1`
      ).bind(siblingKey).first().catch(() => null);
      const siblingJson = extractJsonSafe(siblingRow?.response_json) || {};
      const siblingCommitted = siblingRow?.status === 'COMPLETED' || Boolean(siblingJson?.episode_id);
      if (siblingCommitted || slot === 'secondary') {
        const siblingEpObj = siblingJson?.checkpoint?.episode || null;
        if (siblingEpObj) {
          siblingEpisodeSnapshot = siblingEpObj;
          siblingLiveTitleAr = String(siblingEpObj?.title_ar || siblingJson?.title_ar || '').trim();
          siblingLiveHookAr = String(siblingEpObj?.hook_ar || '').trim();
          siblingLiveTopicAr = String(siblingEpObj?.script?.topic_ar || siblingEpObj?.topic_ar || '').trim();
          if (siblingEpObj?.script && typeof siblingEpObj.script === 'object') {
            try { siblingLiveScriptJson = JSON.stringify(siblingEpObj.script); } catch {}
          }
        }
        if (siblingJson?.episode_id) {
          const sibEpRow = await db.prepare(
            `SELECT title_ar, hook_ar, script_json FROM creator_episodes WHERE id = ? AND channel_id = ? LIMIT 1`
          ).bind(siblingJson.episode_id, channelId).first().catch(() => null);
          if (sibEpRow) {
            const parsedSibScript = extractJsonSafe(sibEpRow.script_json) || {};
            siblingLiveTitleAr = String(sibEpRow.title_ar || siblingLiveTitleAr).trim();
            siblingLiveHookAr = String(sibEpRow.hook_ar || parsedSibScript?.hook_ar || siblingLiveHookAr).trim();
            siblingLiveScriptJson = String(sibEpRow.script_json || siblingLiveScriptJson);
            siblingLiveTopicAr = String(parsedSibScript?.topic_ar || siblingLiveTopicAr).trim();
            siblingEpisodeSnapshot = {
              title_ar: siblingLiveTitleAr,
              hook_ar: siblingLiveHookAr,
              topic_ar: siblingLiveTopicAr,
              script: parsedSibScript,
            };
          }
        }
        siblingIsAuthoritative = Boolean(siblingLiveTitleAr || siblingLiveTopicAr || siblingEpisodeSnapshot);
      }
    }
    const effectiveSiblingTopicForBridge = [siblingTopicForSlot, siblingLiveTopicAr, siblingLiveTitleAr].filter(Boolean).join(' ');
    const blockedTitlesForLock = [...recentTitles, siblingLiveTitleAr].filter(Boolean);
    const agt08SlotContext = {
      ...(handoff.topic_resolution.topic_overridden_by_workday ? {} : (mtgSlot || {})),
      topic_ar: effTopic || mtgSlot?.topic_ar || '',
    };
    const agt08ApprovedTitle = replacement ? '' : extractApprovedAgt08Title(slotTasksForBridge, agt08SlotContext, {
      slot,
      siblingTopicAr: effectiveSiblingTopicForBridge,
      recentTitles: blockedTitlesForLock,
    });
    const agt05ArtSpec = replacement ? null : extractAgt05DesignSpec(slotTasksForBridge, {
      slot,
      slotTopicAr: effTopic,
      siblingTopicAr: effectiveSiblingTopicForBridge,
    });
    const agt08BridgePreview = replacement ? null : extractAgt08SeoPackage(slotTasksForBridge, {
      channelId,
      channelName: chRow.name,
      topicAr: effTopic,
      slot,
      siblingTopicAr: effectiveSiblingTopicForBridge,
    });
    const titleLockDirectiveAr = agt08ApprovedTitle
      ? `\nالعنوان المعتمد نهائياً من AGT-08 (آدم — مُقفَل وممنوع تغييره أو استبداله بسبب الفصل/الطقس): «${agt08ApprovedTitle}»`
      : '';
    const mergedRecentStyleRows = [
      ...(siblingLiveScriptJson ? [{ script_json: siblingLiveScriptJson }] : []),
      ...(recentStyleRowsRes?.results || []),
    ].slice(0, 4);
    const occupiedSlotsRes = await db.prepare(
      `SELECT json_extract(script_json, '$.scheduled_publish_at') AS sched_utc,
              json_extract(script_json, '$.recommended_publish_time_cairo') AS sched_cairo
        FROM creator_episodes
        WHERE channel_id = ?
          AND publish_status IN ('youtube_upload_scheduled', 'ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready')
          AND json_valid(script_json)
          AND COALESCE(json_extract(script_json, '$.scheduled_publish_at'), '') >= ?
        ORDER BY sched_utc ASC LIMIT 12`
    ).bind(channelId, new Date(Date.now() - 3600000).toISOString()).all().catch(() => ({ results: [] }));
    const occupiedUtcSlots = (occupiedSlotsRes?.results || []).map((r) => String(r?.sched_utc || '').trim()).filter(Boolean);
    const occupiedCairoSummary = (occupiedSlotsRes?.results || [])
      .map((r) => `${String(r?.sched_utc || '').slice(0, 10)} ${String(r?.sched_cairo || String(r?.sched_utc || '').slice(11, 16))}`)
      .filter(Boolean);
    const publishTimeDirectiveAr = `\nتوقيت النشر (حرية كاملة للفريق 24 ساعة — لا تلتزموا بساعة ثابتة): اختاروا أنسب ساعة نشر بتوقيت القاهرة (صيغة HH:MM في recommended_publish_time_cairo مع تعليل قصير في publish_time_rationale_ar) بناءً على مصلحة القناة ومزاج الحلقة والجمهور المصري.${occupiedCairoSummary.length ? ` المواعيد المحجوزة حالياً على يوتيوب (اختاروا ساعة مختلفة لتجنب التزاحم): ${occupiedCairoSummary.join(' | ')}` : ''}`;
    const [liveYtAutocomplete, marwanPodBrief, salmaSelfPodBrief] = await Promise.all([
      Promise.race([
        researchLiveTagsAndHashtags(env, {
          topicAr: effTopic,
          titleAr: agt08ApprovedTitle || '',
          channel: chRow,
          dialect: 'egyptian',
          format: 'short',
          skipAiSeo: true,
          db,
          enableOAuthCompetitorMining: true,
        }).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 4500)),
      ]),
      loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 1060 }).catch(() => null),
      loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 550 }).catch(() => null),
    ]);
    const liveAutocompleteTags = Array.isArray(liveYtAutocomplete?.youtube_tags) ? liveYtAutocomplete.youtube_tags.slice(0, 10) : [];
    const topicCompSeo = selectTopicRelevantCompetitorSeo({
      topicAr: effTopic,
      titleAr: agt08ApprovedTitle || '',
      ownChannelName: chRow.name || '',
      liveCompetitorTags: liveYtAutocomplete?.competitor_tags || [],
      liveCompetitorHashtags: liveYtAutocomplete?.competitor_hashtags || [],
      liveChannelTitles: liveYtAutocomplete?.competitor_channel_titles || [],
      marwanItems: marwanPodBrief?.items || [],
    });
    const competitorSeoTags = topicCompSeo.competitor_tags;
    const competitorSeoHashtags = topicCompSeo.competitor_hashtags;
    const adamCraftBrief = getEmployeeCraftBrief('AGT-08', { maxChars: 340 })?.brief_ar || '';
    const unifiedVisualVoice = buildUnifiedVisualVoiceContractDirective({
      marwanBrief: marwanPodBrief,
      salmaBriefAr: salmaSelfPodBrief?.brief_ar || '',
      recentStyleRows: mergedRecentStyleRows,
      channelId,
      format: 'short',
      channelBible: chRow,
    });
    const artDirectionDirectiveAr = [
      agt05ArtSpec
        ? `\nتوجيه التصميم المعتمد من AGT-05 (يارا) في وردية اليوم — التزم بألوانها وتكوينها فعلياً: ${JSON.stringify(agt05ArtSpec)}`
        : '',
      unifiedVisualVoice.directive_ar ? `\n${unifiedVisualVoice.directive_ar}` : '',
    ].filter(Boolean).join('');
    const seoDirectiveAr = [
      (agt08BridgePreview?.source === 'agt08_workday_bridge' && agt08BridgePreview.youtube_tags.length > 1)
        ? `\nوسوم SEO المدروسة من AGT-08 (آدم) في الوردية: ${JSON.stringify(agt08BridgePreview.youtube_tags.slice(0, 12))}`
        : '',
      liveAutocompleteTags.length
        ? `\nنتائج بحث YouTube Egypt Autocomplete الحية لهذا الموضوع (استخدم أنسبها لبناء تاجات Growth Hacking حقيقية بدون حشو): ${JSON.stringify(liveAutocompleteTags)}`
        : '',
      (competitorSeoHashtags.length || competitorSeoTags.length)
        ? `\nإشارات SEO موضوعية مطابقة لموضوع حلقة اليوم من منافسين صاعدين (للاستلهام الموضوعي فقط لتقوية Suggested Videos — استخدم منها فقط ما يطابق موضوع هذه الحلقة وممنوع تماماً نقل هاشتاج لموضوع مختلف أو اسم قناة/سلسلة منافسة):${competitorSeoHashtags.length ? ` هاشتاجات ${competitorSeoHashtags.join(' ')}` : ''}${competitorSeoTags.length ? ` | تاجات ${JSON.stringify(competitorSeoTags)}` : ''}`
        : '',
      adamCraftBrief ? `\n${adamCraftBrief}` : '',
      marwanPodBrief?.brief_ar ? `\n${marwanPodBrief.brief_ar}` : '',
      salmaSelfPodBrief?.brief_ar ? `\n${salmaSelfPodBrief.brief_ar}` : '',
    ].filter(Boolean).join('');

    const shariaRules = `3) مراجعة الضوابط الشرعية ومنع الشبهات (مسؤولية هاجر AGT-07 وليلى AGT-11 — إلزامية):
   • في AYAH_ANCHORED فقط، اختر reciter_edition من ar.alafasy أو ar.husary أو ar.minshawi على مستوى script ومشهد التلاوة مع locked_voice=VERIFIED_HUMAN_RECITER_ONLY. ضع رقمها الدقيق فقط في \`surah_ayah_ref\` و\`is_quran_recitation: true\` و\`voiceover: ""\` (الاستوديو يجلب النص العثماني والتلاوة البشرية المعتمدة تلقائياً من api.alquran.cloud — ممنوع TTS للقرآن نهائياً!).
   • ممنوع أي حديث ضعيف أو غير موثّق، ممنوع الفتاوى الخلافية أو الشبهات أو التنجيم أو الطائفية.
   • صفر موسيقى (\`music_allowed: false\`)، والالتزام بضابط الحشمة الشرعية (\`POLICY_RELIGIOUS_MODESTY_GUARD\`): يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات.
   • شفافية أدوات التصوير (كي يخرج مشهدك 100% كما صممته دون أي تعديل تلقائي): في \`ai_video_gen\` و\`flux_ai_scenic\` و\`thumbnail_flux_prompt_en\` يُسمح بتوليد الأيادي المحتشمة القريبة للأدوات والأشياء **بدون وجوه أو رؤوس أو أشخاص كاملين أو حيوانات/طيور**؛ أما إذا كان المشهد يتطلب ظهور إنسان كامل أو وجه محتشم أو طيور/حيوانات فاختر \`visual_source: "stock_footage"\` (لقطة كاميرا حقيقية مرخّصة).
   • ممنوع تماماً ذكر أي شخصيات أو عبارات تخص أي قناة أخرى.`;

    const siblingSlotTopicAr = slot === 'secondary'
      ? String(mtgDec?.today_primary_slot?.topic_ar || '').trim()
      : (siblingIsAuthoritative ? siblingLiveTopicAr : '');
    const releasedSiblingTitleAr = String(
      released.find((r) => r.slot === siblingSlotName && r.title_ar)?.title_ar || siblingLiveTitleAr || ''
    ).trim();
    const siblingForbiddenTerms = [...new Set([
      siblingLiveTitleAr,
      siblingLiveTopicAr,
      siblingLiveHookAr,
      releasedSiblingTitleAr,
      ...(slot === 'secondary' ? [siblingSlotTopicAr] : []),
    ].filter(Boolean))];
    const siblingPropPreview = siblingEpisodeSnapshot
      ? detectSameDaySiblingWorldCollision({}, siblingEpisodeSnapshot).sibling_concrete_props
      : [];
    const siblingPropsBanHint = siblingPropPreview.length
      ? ` وتجنّبي تماماً العناصر والأدوات البصرية المستهلكة في الحلقة الشقيقة (${siblingPropPreview.slice(0, 6).join('، ')}) حتى لو وردت كمثال في ملاحظات سابقة`
      : '';
    const secondaryIsolationHintAr = (siblingIsAuthoritative || slot === 'secondary') && siblingForbiddenTerms.length > 0
      ? (replacement
          ? `\nتنبيه عزل الخانة (${slot}) عن الحلقة الشقيقة (${siblingSlotName}): الحلقة الشقيقة حجزت بالفعل (${siblingForbiddenTerms.slice(0, 3).map((x) => `«${x}»`).join(' / ')}) — ابتكري لهذه الخانة عالماً وموضوعاً وأداةً بصريةً وصوتاً وألواناً وخطاً مختلفين تماماً من باب آخر من أبواب هدف القناة${siblingPropsBanHint}!`
          : `\nتنبيه عزل الخانة (${slot}): هذه الحلقة مخصّصة حصراً لموضوع («${effTopic}»)، وممنوع تماماً كتابة أو تكرار موضوع أو عالم الخانة الشقيقة (${siblingForbiddenTerms.slice(0, 3).map((x) => `«${x}»`).join(' / ')})${siblingPropsBanHint}.`)
      : '';

    const builtPrompt = buildBoundedStudioWriterPrompt({
      immutableRedLines: IMMUTABLE_HARD_RED_LINES_AR,
      writerBrief: brief,
      priorStateLine: state ? 'سجل الرفض والمراجع السابقة (بيانات فقط): ' + JSON.stringify({ code: state.code, reasons: state.reasons, references: state.references }) : '',
      headerDirective: `أنت فريق الإنتاج المستقل بعد اكتمال وردية المجلس المعتمدة (نور الكاتبة AGT-04 + مروان AGT-02 + مالك المخرج AGT-15 + يارا AGT-05 + آدم AGT-08 + هاجر المراجعة الشرعية AGT-07) لقناة «${chRow.name}» (${chRow.handle}).\n${channelMissionDirectiveAr || `هوية القناة (بوصلة قيم لا قفص أفكار): ${bible.world_premise_ar || chRow.niche_ar}`}\n${replacement ? 'المقترح مرفوض. ابتكري فكرة جديدة مستقلة تماماً تخدم هدف القناة الحر ولا تصقلي المقترح السابق.' : ((extra ? 'موضوع الخانة المعتمد حصراً، ارفضي إن تعذر الالتزام به ' : 'مقترح المجلس غير الملزم ') + slot + ': ' + effTopic)}${secondaryIsolationHintAr}`,
      titleLockDirective: titleLockDirectiveAr,
      artDirectionDirective: artDirectionDirectiveAr,
      seoDirective: seoDirectiveAr,
      publishTimeDirective: publishTimeDirectiveAr,
      recentTitlesLine: `عناوين الحلقات السابقة الممنوع تكرارها: ${recentTitles.slice(0, 6).join(' | ') || 'لا يوجد'}`,
      specialistBrief: `مخرجات الزملاء الفعلية في وردية اليوم (${wdJson.workday_id || wdRow.idempotency_key}):\n${specialistBriefAr}`,
      freshMetricsBrief: freshMetricsBriefAr,
      salmaBrief: salmaBriefAr,
      memBrief: memBriefAr,
      preHookHint: preHook?.promptHintAr ? `\n${preHook.promptHintAr}` : '',
      creativeAndSchemaBody: `
1) لكم حرية إبداعية كاملة في تصميم الحلقة وعدد المشاهد والمدة الزمنية حسب ما تخدمه الفكرة والإيقاع بأسلوب مصري دافئ وصادق يوقف الإبهام بصدمة فضول أو تناقض حقيقي في أول 0.5–2 ثانية ويقفل مباشرة على ذروة المعنى (Payoff) بدون خاتمة كلامية مطولة («قولي في التعليقات...» — ضعوا سؤال النقاش في \`pinned_comment_ar\`). **عمق الحكاية (ممنوع الانكماش الدفاعي!):** ابنوا حكاية إنسانية مكتملة المشاهد والتفاصيل الملموسة (عادةً 4 إلى 6 مشاهد وحوالي 70 إلى 135 كلمة منطوقة ≈ 35–55 ثانية للشورت، أو أكثر/أقل بقدر ما يخدم القصة — وممنوع اختصار الشورت في 3 جمل حكم مقتضبة أقل من 55 كلمة أو لصق جمل من ملاحظات مسودة سابقة!).${isReligiousChannel ? ' **توظيف حر للصلاة على النبي ﷺ (بدون قالب أو صيغة محفوظة):** وظّفوا الصلاة على النبي ﷺ بصياغتكم المصرية الطبيعية الصادقة في اللحظة التي تخدم التحول الدرامي للقصة (أول التحول، وسط السرد، أو ذروته — وتجنبوا تكرار نفس الموضع أو نفس الصيغة من الحلقة السابقة)، مع العلم أن شبكة الأمان لن تتدخل نهائياً طالما ذُكرت مرة واحدة في السرد غير القرآني.' : ''} ممنوع تماماً افتتاحيات الذكاء الاصطناعي المكررة («إزيك يا صديقي»، «إزيك يا صاحبي»، «أهلاً بكم في فيديو جديد»، «لو عجبك الفيديو اشترك وفعل الجرس»، «معلم روحاني»). واجعل لكل خانة (${slot}) فكرة وهوك ومحور مختلفين تماماً عن الخانة الأخرى في نفس اليوم. ولديكم أيضاً سلطة رفض التحرير (\`"release_decision": "REJECT"\`) إذا رأيتم تعارضاً شرعياً أو تكراراً تاماً لا يصلح للنشر.
2) الإخراج البصري والغلاف والخط العصري (مسؤولية يارا AGT-05 ومالك AGT-15 وآدم AGT-08 — **إبداع حر 100% بدون قيود قوالب ثابتة!** مبني على كتب التصميم والـ Growth Hacking ومذكرة مروان وسلسلة تشريح سلمى):
   • **لديكم استوديو سينمائي متكامل بحرية 100% (\`$0.00\` بدون أي قيود ولا قوالب ثابتة):**
     - **ممنوع ترك أي مشهد كشريحة لون سادة فاضية عليها كلام بس!** لكل مشهد اختاروا الأداة الأنسب لمصلحة الفيديو:
       1. \`ai_video_gen\` (**توليد فيديو AI سينمائي حقيقي للمشاهد المبتكرة التي لا وجود لها في Stock — بحد أقصى 1–2 مشهد هوك/ذروة في الحلقة!**): اكتبوا \`flux_prompt_en\` للكادر + \`motion_prompt_en\` لحركة المشهد (مثل تصاعد بخار شاي أو مطر على الزجاج أو ضوء شمس يتحرك).
       2. \`flux_ai_scenic\` (~80 صورة \`FLUX.2 Klein 4B\` يومياً) مع اختيار حر لحركة الكاميرا السينمائية \`camera_motion\` (\`push_in | pull_out | pan_right | pan_left | tilt_up | tilt_down | dramatic_drift | whip_push | orbit_arc | dolly_zoom | handheld_breath | static_clean\`).
       3. \`stock_footage\` أو \`archive_clip\` متحرك — وتقدر يارا أيضاً تركّب فوق الفيديو مؤشرات وأسهم ومقارنات SVG شفافة متحركة عبر \`custom_svg_art\` + \`camera_motion\`! **دقة التطابق البصري مع النص:** اكتبوا في \`stock_query_en\` و\`flux_prompt_en\` ترجمة بصرية إنجليزية دقيقة ومحددة للمشهد الفعلي الموصوف في السكربت (مثلاً: لو المشهد عن طابور اكتبوا \`people waiting in queue line street\` لا كلمات مبهمة زي \`person winter bokeh\`، ولا تقحموا الشتاء أو المطر إلا لو موضوع الحلقة نفسه شتوي).
       4. \`motion_board\` (**موشن جرافيك وأنيميشن 24fps**): عبر \`motion_mode\` (\`creative_cinematic_motion_graphics | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation\`) مع \`metrics\`/\`steps\`/\`nodes\`، أو رسم أنيميشن حر من الصفر في \`custom_svg_art\` (\`<animate>\`, \`<animateTransform>\`, \`{{PROGRESS_PCT}}\`, أقل من 2500 حرف بعلامات \`'...'\`) أو \`custom_scene_html\` (\`@keyframes\`, \`var(--p)\`, \`var(--t)\`, أقل من 3000 حرف بعلامات \`'...'\`).
     - **الهندسة الصوتية السينمائية الحرة الحلال (مسؤولية فارس AGT-06 — صفر موسيقى 100% وممنوع حشر \`dawn_birds\` و\`clock_tick\` بشكل متكرر!):** لكل مشهد صمّم الجو الصوتي المطابق لمكان القصة الحقيقي (مع خفض تلقائي تحت الكلام Sidechain Ducking): \`ambient_sound\` (\`none | room_tone | rain | wind | ocean | clock_tick | page_turn | fireplace | dawn_birds | night_crickets | quiet_street | courtyard_air | water_stream | tea_cafe_quiet | workshop_craft | footsteps_walk | desert_breeze\`) + مؤثر فولي/انتقال لحظي \`foley_cue\` (\`none | air_whoosh | breath_swell | paper_flip | pen_write | tea_pour | water_drop | footstep_step | door_soft | wood_knock | heartbeat_soft | cloth_rustle | match_light\`) + اختياري \`sound_query_en\` لوصف تسجيل طبيعي CC0 حر بالإنجليزية، واستخدم \`none\` أو \`room_tone\` للصمت الدرامي المقصود.
   • **الخط العربي العصري (\`font_family\`):** اختاروا بحرية كاملة أي خط عربي من Google Fonts يليق بمزاج الحلقة (مثل \`Cairo | Tajawal | Alexandria | El Messiri | Changa | Readex Pro | IBM Plex Sans Arabic | Almarai | Rubik | Reem Kufi | Aref Ruqaa | Marhey | Lalezar | Beiruti | Noto Kufi Arabic | Amiri\` أو أي خط عربي آخر) — الخط ينزل ويُطبّق فعلياً على الغلاف والكابشن، فلا تكرروا نفس الخط!
   • **تصميم الغلاف العصري وموضع النص الحر بالكامل (يارا AGT-05 — صفر مكان ثابت!):** اختاروا بحرية مكان عنوان الغلاف (\`thumbnail_text_position: "top" | "center" | "bottom"\`) ومحاذاة النص (\`thumbnail_text_align: "right" | "center" | "left"\`) ليقع بالضبط في الفراغ الذي صمّمته يارا في \`thumbnail_flux_prompt_en\`، أو صمّموا الغلاف من الصفر بالكامل في \`custom_thumbnail_html\` (مع \`{{BG_IMAGE}}\` و\`{{HEADLINE}}\`) بدون شارة قناة إجبارية (\`thumbnail_show_badge: false\`) وبـ \`2–4\` كلمات خاطفة في \`thumbnail_hook_ar\`. **توضيح تقني شفاف ليارا (بدون أي تقييد لفكرتك):** أداة \`FLUX / Wan2.2\` مخصصة للمعمار والطبيعة والضوء والرموز البصرية فقط بدون وجوه أو أشخاص أو حيوانات (اليد المحتشمة وحدها مسموحة) — صمّمي استعارتك البصرية بحرية كاملة من خيالك في \`thumbnail_flux_prompt_en\` و\`flux_prompt_en\` (بلا أي قوالب ثابتة)؛ وإذا أردتِ إظهار إنسان أو كائن حقيقي محتشم في الغلاف أو المشهد فاختاري لقطة كاميرا حقيقية مرخّصة (\`stock_footage\` أو \`hero_scene_index\` من مشهد كاميرا حقيقي).
   • **السيادة الصوتية والإلقاء الحر بالكامل (مسؤولية فارس AGT-06 — ممنوع أي صوت ثابت أو قالب إلقاء مكرر!):**
     - اختاروا بحرية تامة الصوت الأنسب لروح الحلقة (ويمكن تغييره بين الحلقات أو المشاهد) من كل أصوات Gemini الرسمية الـ 30: (\`Charon | Orus | Enceladus | Umbriel | Alnilam | Fenrir | Achird | Puck | Aoede | Kore | Leda | Zephyr | Achernar | Algenib | Algieba | Autonoe | Callirrhoe | Despina | Erinome | Gacrux | Iapetus | Laomedeia | Pulcherrima | Rasalgethi | Sadachbia | Sadaltager | Schedar | Sulafat | Vindemiatrix | Zubenelgenubi\`) في \`voice_name\` / \`locked_voice\`.
     - وألّفوا بحرية كاملة \`voice_acting_style_en\` (على مستوى الحلقة أو لكل مشهد على حدة) + \`dialect\` (\`egyptian | fusha | gulf | levantine | english\`) حسب ما يخدم الفكرة والجمهور — ويمكن لفارس الاستلهام اختيارياً من ملاحظات «صوت/إيقاع» في مذكرة مروان (نبرة/وقفات/سرعة إلقاء بدون موسيقى وبدون أي نطق ثابت مفروض من الكود).
   • اختاروا ألوان \`palette\` أصلية متباينة تناسب روح الحلقة.
   • ${getEmployeeCraftBrief('AGT-05', { maxChars: 340 })?.brief_ar || ''}
${shariaRules}
اختاروا الشكل بحرية. اختاروا format حسب أسلوب العرض. أرجع JSON صالح فقط:
{
  "format": "short | long",
  "dialect": "egyptian | fusha | gulf | levantine | english (اختيار حر للفريق حسب مصلحة الحلقة)",
  "topic_ar": "الموضوع الذي اخترتموه",
  "release_decision": "APPROVE | REJECT",
  "release_rejection_reason_ar": "",
  "title_ar": "عنوان مصري جذاب وصادق أقل من 65 حرف",
  "hook_ar": "بداية قوية في أول ثانيتين",
  "description_ar": "وصف قصير دافئ مع هاشتاجات القناة",
  "pinned_comment_ar": "سؤال هادئ يحفّز التعليقات${isReligiousChannel ? ' مع الصلاة على النبي ﷺ' : ''}",
  "seo": {
    "youtube_tags": ["8 إلى 14 كلمة بحثية مصرية دقيقة مرتبطة بموضوع الحلقة فقط بدون تضليل أو قصص واقعية على القصص الخيالية"],
    "youtube_hashtags": ["#وسم_موضوعي_قوي_1", "#وسم_موضوعي_قوي_2", "#shorts", "#مساحة_طمأنينة (اكتب وسمين موضوعيين دقيقين ليظهرا مع #shorts فوق العنوان مباشرة)"]
  },
  "sharia_review": {"passed": null, "notes_ar": "استبدل null بقيمة منطقية حسب نتيجة فحص الضوابط والمصدر واذكر كل تعديل مطلوب"},
  "script": {
    "production_engine": "engine_d_hybrid | flux_ai_scenic | engine_c_motion_board | engine_b_stock_footage",
    "dialect": "egyptian | fusha | gulf | levantine | english",
    "voice_name": "اختيار حر لفارس AGT-06 من أصوات Gemini الـ 30",
    "voice_acting_style_en": "وصف إنجليزي حر لأسلوب الإلقاء والنبرة والسرعة والمشاعر يؤلفه فارس AGT-06 لروح هذه الحلقة (بدون قالب ثابت)",
    "font_family": "اختر بحرية أي خط Google Fonts عربي: Cairo | Tajawal | Alexandria | El Messiri | Changa | Readex Pro | IBM Plex Sans Arabic | Almarai | Rubik | Reem Kufi | Aref Ruqaa | Marhey | Lalezar | Beiruti | Amiri",
    "graphic_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "layout_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "thumbnail_style": "modern_minimal_clean | asymmetric_editorial | bold_contrast_card | split_contrast_badge | editorial_poster | cinematic_minimal_glow | curiosity_spotlight",
    "thumbnail_text_position": "top | center | bottom (طابقيه مع الفراغ في thumbnail_flux_prompt_en)",
    "thumbnail_text_align": "right | center | left",
    "thumbnail_text_hex": "#RRGGBB (لون خط عنوان الغلاف بحرية — نوّعي بين الذهبي/العنبري/الفيروزي/الأصفر/الكريمي/الفحمي الداكن حسب الخلفية)",
    "thumbnail_hook_ar": "2 إلى 4 كلمات خاطفة للغلاف مختلفة عن العنوان الطويل",
    "thumbnail_flux_prompt_en": "dedicated ultra-modern cinematic vertical poster scene in English designed by AGT-05 Yara specifically for a viral high-CTR cover (no text/letters, bold focal subject, clean negative space, honoring proven successful YouTube cover styles)",
    "custom_thumbnail_html": "optional pure inline HTML/SVG/CSS full 1080x1920 cover authored from scratch by AGT-05 Yara using {{BG_IMAGE}} and {{HEADLINE}} (leave empty string to use thumbnail_style + thumbnail_text_position)",
    "thumbnail_show_badge": false,
    "thumbnail_cta_ar": "",
    "hero_scene_index": 0,
    "highlight_keywords_ar": ["كلمة_1", "كلمة_2"],
    "craft_principles_applied": ["مبدأ كتاب أو نمط نجاح مطبّق في هذه الحلقة"],
    "competitor_secret_id": "",
    "viral_rationale_ar": "سبب اختيار الهوك والتصميم العصري والخط بناءً على الكتب والسوق",
    "motion_mode": "creative_cinematic_motion_graphics | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation | islamic_geometric_patterns",
    "directing_style_ar": "وصف أسلوب الإخراج",
    "recommended_publish_time_cairo": "HH:MM (ساعة النشر الأنسب لمصلحة القناة بتوقيت القاهرة على مدار 24 ساعة)",
    "publish_time_rationale_ar": "سبب اختيار هذه الساعة لجمهور القناة",
    "scene_theme": "${effMode}",
    ${isReligiousChannel ? '"verse_mode": "REFLECTION_ONLY | AYAH_ANCHORED", "surah_ayah_ref": null, "reciter_edition": null,' : ''}
    "palette": {"bg": "#RRGGBB_اصلي_مناسب_للحلقة", "accent": "#RRGGBB_تباين", "text": "#RRGGBB_نص"},
    "color_grade": "natural_clean | warm_amber | cool_night | daylight_clean | high_contrast | soft_film | none",
    "text_position": "top | center | bottom",
    "text_align": "right | center | left",
    "show_ornament": false,
    "stock_nature_query": "...",
    "scenes": [
      {"scene_role":"...","character_id":"${isReligiousChannel ? 'tamanina_narrator' : 'narrator'}","character":"اسم الراوي أو الشخصية بحرية","voice_name":"اختيار حر من أصوات Gemini الـ 30","locked_voice":"نفس voice_name","dialect":"اختيار حر للّفظ واللهجة","voice_acting_style_en":"توجيه أداء صوتي مخصص لهذا المشهد","visual_source":"ai_video_gen | flux_ai_scenic | motion_director | motion_board | stock_footage | archive_clip","motion_brief_ar":"when visual_source=motion_director","flux_prompt_en":"detailed cinematic English prompt when visual_source=ai_video_gen or flux_ai_scenic","motion_prompt_en":"subtle natural English motion prompt when visual_source=ai_video_gen","camera_motion":"push_in | pull_out | pan_right | pan_left | tilt_up | tilt_down | dramatic_drift | whip_push | orbit_arc | dolly_zoom | handheld_breath | static_clean","ambient_sound":"none | room_tone | rain | wind | ocean | clock_tick | page_turn | fireplace | dawn_birds | night_crickets | quiet_street | courtyard_air | water_stream | tea_cafe_quiet | workshop_craft | footsteps_walk | desert_breeze","foley_cue":"none | air_whoosh | breath_swell | paper_flip | pen_write | tea_pour | water_drop | footstep_step | door_soft | wood_knock | heartbeat_soft | cloth_rustle | match_light","sound_query_en":"optional free English natural CC0 foley description (zero music)","stock_query_en":"required: 3-6 English words for this exact scene","motion_mode":"creative_cinematic_motion_graphics | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation","metrics":[{"label":"optional metric for infographics","value":85,"max":100,"unit":"%"}],"steps":[{"title":"optional step for timelines","detail":"..."}],"nodes":[{"title":"optional node for animated_diagrams","detail":"..."}],"custom_svg_art":"optional animated <svg viewBox='0 0 1080 1920'>...</svg> (works on motion_board AND as transparent SVG-over-Video overlay!)","custom_scene_html":"optional full animated HTML/SVG/CSS scene with @keyframes, var(--p), var(--t), {{HEADLINE}}, {{CAPTION}} (zero script)","font_family":"أي خط عربي من Google Fonts","headline_text_hex":"#RRGGBB (اختياري للون عنوان المشهد)","caption_text_hex":"#RRGGBB (اختياري للون كابشن المشهد)","text_position":"top | center | bottom","text_align":"right | center | left","eyebrow_ar":"","on_screen_title_ar":"...","on_screen_subtitle_ar":"...","voiceover":"..."}
    ]
  }
}`,
      maxChars: STUDIO_WRITER_MAX_PROMPT_CHARS,
    });
    const tamPrompt = builtPrompt.prompt;

    let uncertain = false;
    if (tamPrompt.length > STUDIO_WRITER_MAX_PROMPT_CHARS) {
      await reject({code:'WRITER_CONTEXT_LIMIT',status:'WRITER_CONTEXT_LIMIT'});
      continue;
    }
    await heartbeat('writer');
    let gTam=savedStep.draft;
    for (let n=0; !gTam && n<2; n++) {
      try {
        gTam=await invoke('writer',fetchImpl=>callGeminiCreator(env,tamPrompt,{
      fetchImpl,
      db,
      channelId,
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      // Only this slot owns retries. A generic checkpoint cannot commit its episode.
      checkpointOnDualFailure: false,
      onFailure: failure => {
        uncertain = failure.uncertain || failure.error_code === 'GEMINI_NETWORK_OR_TIMEOUT';
      },
      temperature: 0.65,
      jsonMode: true,
      thinkingLevel: 'low',
      preferredModels: CREATIVE_WRITER_MODELS,
      forbidGroq: true,
        }));
        rejectedPayload=gTam?.text;
        if (gTam?.dual_trace_id) await countLessons(db,channelId,lessonIds,gTam.dual_trace_id);
        if (!extractJsonSafe(gTam?.text)) throw Error('INVALID_PROVIDER_PAYLOAD');
      } catch (err) {
        if (err.message!=='INVALID_PROVIDER_PAYLOAD' || uncertain || n) throw err;
        gTam=null;
      }
    }
    const pTam = extractJsonSafe(gTam?.text);
    // Phase 3 — Measure FIRST-draft compliance against prior structured lessons (BEFORE reviewer/self-heal edits!)
    if (!state && pTam && typeof pTam === 'object') {
      await verifyFirstDraftLessonCompliance(db, {
        channelId,
        draftDate: wdDate,
        draftSourceId: releaseKey,
        draftEpisode: pTam,
        draftTextAr: String(gTam?.text || '').slice(0, 6000),
      }).catch(() => null);
    }
    if (String(pTam?.release_decision || '').toUpperCase() === 'REJECT' || pTam?.sharia_review?.passed === false) {
      const rejReason = String(
        pTam?.release_rejection_reason_ar
        || pTam?.sharia_review?.notes_ar
        || 'رفض فريق المراجعة تحرير الحلقة لعدم استيفاء معايير الجودة أو الضوابط الشرعية.'
      );
      const rejPayload = {
        slot,rejected:true,status:'WORKDAY_SLOT_AUTONOMOUSLY_REJECTED',
        code:pTam?.sharia_review?.passed===false ? 'SHARIA_REVIEW_REJECTED' : 'CREATIVE_POD_REJECTED',
        decided_by:'AGT-04+AGT-07+AGT-11',reason_ar:rejReason,
      };
      await reject(rejPayload,[rejReason,JSON.stringify(pTam.sharia_review || {})]);
      await recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-07',
        decisionType: 'workday_episode_autonomous_rejection',
        decisionSummaryAr: `رفض ذاتي لتحرير الخانة (${slot}) قبل دخول الاستوديو (${rejPayload.code})`,
        rationaleAr: rejReason,
        evidenceCited: { workday_id: wdJson.workday_id || null, model: gTam?.model || null },
        memoryIdsApplied: appliedSpecialistMemIds,
        outcomeStatus: 'RECORDED',
      }).catch(() => null);
      continue;
    }

    const validGenerated = Boolean(
      (!state || savedStep.draft || pTam?.release_decision==='APPROVE')
      && gTam?.model
      && ['short','long'].includes(pTam?.format)
      && pTam?.title_ar
      && Array.isArray(pTam?.script?.scenes)
      && pTam.script.scenes.length >= 2
      && pTam?.sharia_review?.passed === true
    );

    if (state && !validGenerated) {
      const code = uncertain ? 'WORKDAY_RELEASE_OUTCOME_UNVERIFIED' : 'WORKDAY_EPISODE_GENERATION_UNVERIFIED';
      await reject({code,status:code},[],uncertain);
      continue;
    }
    if (!validGenerated && uncertain) {
      await db.prepare(`UPDATE omega_idempotency_keys SET status='OUTCOME_UNVERIFIED',updated_at=?
        WHERE idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'`)
        .bind(new Date().toISOString(),releaseKey,corr).run();
      released.push({slot,ok:false,retryable:false,status:'WORKDAY_RELEASE_OUTCOME_UNVERIFIED'});
      continue;
    }
    if (!validGenerated) {
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(JSON.stringify({ status: 'WORKDAY_EPISODE_GENERATION_UNVERIFIED', slot }), new Date().toISOString(), releaseKey, corr).run().catch(() => {});
      released.push({ slot, ok: false, retryable: true, status: 'WORKDAY_EPISODE_GENERATION_UNVERIFIED' });
      continue;
    }

    if (!savedStep.draft) {
      savedStep.draft={text:gTam.text,model:gTam.model,dual_trace_id:gTam.dual_trace_id};
      await checkpoint(db,releaseKey,corr,snapshot());
    }
    const blobToCheck = `${pTam.title_ar} ${pTam.hook_ar || ''} ${pTam.description_ar || ''} ${JSON.stringify(pTam.script.scenes)}`;
    const contam = detectCrossChannelContamination(channelId, blobToCheck);
    if (contam.contaminated) {
      if (state) {
        await reject({code:'CROSS_CHANNEL_CONTAMINATION_BLOCKED',status:'CROSS_CHANNEL_CONTAMINATION_BLOCKED'});
        continue;
      }
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(JSON.stringify({ status: 'CROSS_CHANNEL_CONTAMINATION_BLOCKED', markers: contam.matched_markers }), new Date().toISOString(), releaseKey, corr).run().catch(() => {});
      released.push({ slot, ok: false, status: 'CROSS_CHANNEL_CONTAMINATION_BLOCKED', matched_markers: contam.matched_markers });
      continue;
    }

    const recHhmm = String(
      pTam.script.recommended_publish_time_cairo
      || mtgSlot?.recommended_publish_time_cairo
      || (slot === 'secondary' ? '21:30' : '18:30')
    );
    const publishTimeRationaleAr = String(
      pTam.script.publish_time_rationale_ar
      || mtgSlot?.publish_time_rationale_ar
      || ''
    ).trim().slice(0, 220);
    const todayAlreadyScheduledRow = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          AND COALESCE(format, 'short') = 'short'
          AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified', 'ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready')
          AND substr(created_at, 1, 10) = ?`
    ).bind(channelId, wdDate).first().catch(() => db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified', 'ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready')
          AND substr(created_at, 1, 10) = ?`
    ).bind(channelId, wdDate).first().catch(() => ({ cnt: 0 })));
    const isRollingBufferSlot = excId ? false : Number(todayAlreadyScheduledRow?.cnt || 0) >= 2;
    const tomorrowCairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' })
      .format(new Date(Date.parse(`${wdDate}T12:00:00+02:00`) + 86400000));
    const schedT = resolveCollisionFreePublishSchedule({
      preferredHhmm: recHhmm,
      baseDateCairo: isRollingBufferSlot ? tomorrowCairoDate : wdDate,
      occupiedUtcSlots,
      slot,
      maxHorizonHours: isRollingBufferSlot ? 72 : 48,
    });
    const {ref:finalAyahRef,mode,error,reason} = await validateDraft(channelId,pTam,parseValidSurahAyahRef);
    if (error) {
      await reject({status:error,code:error,reasons:reason?[reason]:[]});
      continue;
    }
    const drift=councilLock(originalSlot,{ref:finalAyahRef,mode});
    if (drift) {
      await reject({status:drift,code:drift,reasons:[finalAyahRef]});
      continue;
    }
    const draftedShortTags = Array.isArray(pTam.seo?.youtube_tags) ? pTam.seo.youtube_tags.filter(Boolean) : [];
    const seoT = extractAgt08SeoPackage(replacement ? [] : slotTasksForBridge, {
      channelId,
      channelName: chRow.name,
      titleAr: pTam.title_ar,
      topicAr: pTam.topic_ar || effTopic,
      descriptionAr: pTam.description_ar,
      pTamSeo: {
        ...(pTam.seo || {}),
        // Never blindly append unvetted raw Google Autocomplete suggestions behind Adam/writer's back
        // (they already saw them in `seoDirectiveAr`); use as fallback ONLY when writer emitted < 4 tags.
        youtube_tags: [
          ...draftedShortTags,
          ...(draftedShortTags.length < 4
            ? (Array.isArray(liveYtAutocomplete?.live_autocomplete_samples) && liveYtAutocomplete.live_autocomplete_samples.length
              ? liveYtAutocomplete.live_autocomplete_samples.slice(0, 6)
              : liveAutocompleteTags.slice(0, 6))
            : []),
        ],
      },
      finalAyahRef,
      slot,
      siblingTopicAr: effectiveSiblingTopicForBridge,
    });

    const resolvedTitle = resolveLockedEpisodeTitle({
      agt08ApprovedTitle,
      agt04GeneratedTitle: pTam.title_ar,
      recentTitles,
      channelId,
    });
    if (state) {
      state.reference=finalAyahRef;
      if (finalAyahRef) state.references.push(finalAyahRef);
    }
    const selectedTopic = String(pTam.topic_ar || pTam.title_ar).trim();
    const checkDraft = (title_ar,ref,window) => detect14DayMeetingRepetition({
      ['today_'+slot+'_slot']:{surah_ayah_ref:ref,title_ar,topic_ar:selectedTopic},
    },window);
    const post = checkDraft(resolvedTitle.title_ar, finalAyahRef, recentRepWindow);
    if (replacement && (checkDraft(resolvedTitle.title_ar,finalAyahRef,{...recentRepWindow,topics:[originalSlot.topic_ar].filter(Boolean)}).repeated && !post.repeated ||
        [selectedTopic,resolvedTitle.title_ar].some(topic=>topic.trim()===originalSlot.topic_ar?.trim()))) {
      await reject({code:'REJECT_IDEA',status:'REJECT_IDEA'});continue;
    }
    if (post.repeated) {
      await reject({status:'ANTI_REPETITION_BLOCKED',code:'ANTI_REPETITION_BLOCKED',reasons:post.reasons});
      continue;
    }
    // Bidirectional cross-heartbeat twin-slot & opening-prop detector (on autonomous replacement episodes
    // or secondary-vs-primary twins): whether `primary` or `secondary` committed first, a replacement slot
    // MUST NOT duplicate the sibling's topic, focal axis, or concrete physical prop/setting (e.g. two wood-piece episodes!).
    if (siblingIsAuthoritative && (replacement || slot === 'secondary') && (siblingLiveTitleAr || siblingLiveTopicAr || siblingEpisodeSnapshot)) {
      const twinCheck = detect14DayMeetingRepetition({
        today_primary_slot: {
          topic_ar: siblingLiveTopicAr || siblingLiveTitleAr,
          hook_ar: siblingLiveTitleAr,
        },
        today_secondary_slot: {
          topic_ar: selectedTopic,
          hook_ar: resolvedTitle.title_ar,
        },
      }, { verses: [], topics: [] });
      const worldCollision = (replacement && siblingEpisodeSnapshot)
        ? detectSameDaySiblingWorldCollision(
            { title_ar: resolvedTitle.title_ar, topic_ar: selectedTopic, hook_ar: pTam.hook_ar, script: pTam.script },
            siblingEpisodeSnapshot,
          )
        : { collided: false, reasons: [], shared_world_tokens: [] };
      if (twinCheck.repeated || worldCollision.collided) {
        const combinedReasons = [...(twinCheck.reasons || []), ...(worldCollision.reasons || [])];
        const sharedHint = worldCollision.shared_world_tokens?.length
          ? ` (عناصر مشتركة مرفوضة: ${worldCollision.shared_world_tokens.join('، ')})`
          : '';
        await reject(
          { status: 'ANTI_REPETITION_BLOCKED', code: 'ANTI_REPETITION_BLOCKED', reasons: combinedReasons },
          [`رفض تشابه فوري مع الحلقة الشقيقة المسجّلة اليوم («${siblingLiveTitleAr || siblingLiveTopicAr}»)${sharedHint}: ابتكري عالماً وموقفاً وأداةً بصريةً من باب مختلف تماماً (مثل بر الوالدين، السيرة، جبر الخواطر، أو تفكّر علمي) بعيداً تماماً عن عالم الحلقة الشقيقة.`],
        );
        continue;
      }
    }
    const normalizedFormat = pTam.format;
    const rawPal = normalizeEpisodePalette(pTam.script?.palette);
    const validHex = (v) => /^#[0-9A-Fa-f]{6}$/.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : null;
    const modelPalBg = validHex(rawPal.bg);
    const modelPalAcc = validHex(rawPal.accent);
    const modelPalTxt = validHex(rawPal.text);
    const isGenericLegacyPalette = (!modelPalBg || modelPalBg === '#07141A') && (!modelPalAcc || modelPalAcc === '#E6C27A');
    const resolvedPalette = (isGenericLegacyPalette && agt05ArtSpec?.palette)
      ? {
          bg: agt05ArtSpec.palette.bg || modelPalBg || '#132A3A',
          accent: agt05ArtSpec.palette.accent || modelPalAcc || '#E6C27A',
          text: agt05ArtSpec.palette.text || modelPalTxt || '#F8FAFC',
        }
      : {
          ...(modelPalBg ? { bg: modelPalBg } : (agt05ArtSpec?.palette?.bg ? { bg: agt05ArtSpec.palette.bg } : {})),
          ...(modelPalAcc ? { accent: modelPalAcc } : (agt05ArtSpec?.palette?.accent ? { accent: agt05ArtSpec.palette.accent } : {})),
          ...(modelPalTxt ? { text: modelPalTxt } : (agt05ArtSpec?.palette?.text ? { text: agt05ArtSpec.palette.text } : {})),
        };
    const baseDesc = String(pTam.description_ar || resolvedTitle.title_ar).trim();
    const enrichedDesc = sanitizeEpisodeDescriptionWithHashtags(baseDesc, seoT);

    const bridgedScenes = Array.isArray(pTam.script.scenes) ? pTam.script.scenes.map((scItem, sIdx) => (
      sIdx === 0 && agt05ArtSpec?.custom_svg_art && !String(scItem?.custom_svg_art || '').trim()
        ? { ...scItem, custom_svg_art: agt05ArtSpec.custom_svg_art }
        : scItem
    )) : pTam.script.scenes;

    let finalEpData = {
      format: normalizedFormat,
      title_ar: resolvedTitle.title_ar,
      hook_ar: String(pTam.hook_ar || resolvedTitle.title_ar),
      description_ar: enrichedDesc,
      pinned_comment_ar: String(pTam.pinned_comment_ar || ''),
      script: {
        ...pTam.script,
        scenes: bridgedScenes,
        ...(!String(pTam.script.custom_thumbnail_html || '').trim() && agt05ArtSpec?.custom_thumbnail_html
          ? { custom_thumbnail_html: agt05ArtSpec.custom_thumbnail_html }
          : {}),
        topic_ar: selectedTopic,
        title_locked_by_agt08: resolvedTitle.title_locked_by_agt08,
        seasonal_visual_mood_only: String(pTam.script.seasonal_visual_mood_only || pTam.script.scene_theme || '').trim(),
        production_engine: pTam.script.production_engine || effEngine,
        visual_engine: pTam.script.visual_engine || pTam.script.production_engine || effEngine,
        motion_mode: pTam.script.motion_mode || agt05ArtSpec?.preferred_motion_mode || effMode,
        ...(Object.keys(resolvedPalette).length ? { palette: resolvedPalette } : {}),
        ...(pTam.script.font_family || agt05ArtSpec?.font_family ? { font_family: pTam.script.font_family || agt05ArtSpec.font_family } : {}),
        ...(pTam.script.thumbnail_text_hex || agt05ArtSpec?.thumbnail_text_hex ? { thumbnail_text_hex: pTam.script.thumbnail_text_hex || agt05ArtSpec.thumbnail_text_hex } : {}),
        ...(pTam.script.thumbnail_text_position || agt05ArtSpec?.thumbnail_text_position ? { thumbnail_text_position: pTam.script.thumbnail_text_position || agt05ArtSpec.thumbnail_text_position } : {}),
        ...(pTam.script.thumbnail_text_align || agt05ArtSpec?.thumbnail_text_align ? { thumbnail_text_align: pTam.script.thumbnail_text_align || agt05ArtSpec.thumbnail_text_align } : {}),
        ...(pTam.script.text_position || agt05ArtSpec?.text_position ? { text_position: pTam.script.text_position || agt05ArtSpec.text_position } : {}),
        ...(pTam.script.text_align || agt05ArtSpec?.text_align ? { text_align: pTam.script.text_align || agt05ArtSpec.text_align } : {}),
        ...(typeof pTam.script.show_ornament === 'boolean' ? { show_ornament: pTam.script.show_ornament } : (typeof agt05ArtSpec?.show_ornament === 'boolean' ? { show_ornament: agt05ArtSpec.show_ornament } : {})),
        use_lip_sync: false,
        requires_gpu: false,
        music_allowed: false,
        illustrations_allowed: false,
        verse_mode:mode, surah_ayah_ref:finalAyahRef,
        reciter_edition:finalAyahRef ? pTam.script.reciter_edition : null,
        ...(String(pTam.pinned_comment_ar || '').trim() ? { pinned_comment_ar: String(pTam.pinned_comment_ar).trim() } : {}),
        recommended_publish_time_cairo: schedT.chosen_hhmm_cairo || recHhmm,
        ...(publishTimeRationaleAr ? { publish_time_rationale_ar: publishTimeRationaleAr } : {}),
        scheduled_publish_at: schedT.scheduled_publish_at_utc,
        publish_schedule_mode: schedT.mode,
        publish_time_collision_shifted: Boolean(schedT.collision_shifted),
        workday_provenance: {
          slot, workday_id: wdJson.workday_id || null,
          workday_key: wdRow.idempotency_key,
          ...(excId ? { founder_exception_id: excId } : {}),
          council_receipt_id: wdCouncilReceipt.response_id,
          specialist_task_ids: completedTasks.map((t) => t.id),
          seo_source: seoT.source,
          art_direction_from_agt05: Boolean(agt05ArtSpec),
          handoff_exposure_manifest: handoff.exposure_manifest,
        },
      },
    };

    finishDraft(finalEpData.script, finalEpData.format);
    let yppT = runYppMonetizationAudit({
      channel: chRow,
      episode: { ...finalEpData, seo: seoT },
      recentTitles,
    });
    if (savedStep.episode) {
      finalEpData=savedStep.episode;
      finishDraft(finalEpData.script, finalEpData.format);
      yppT=runYppMonetizationAudit({channel:chRow,episode:{...finalEpData,seo:seoT},recentTitles});
    } else if ((!state || (Number.isInteger(state.revision_attempts) && state.revision_attempts === 0)) && !yppT.can_auto_publish) {
      let healedRes;
      for (let n=0;n<2;n++) {
        try {
          healedRes = await invoke("heal",fetchImpl=>selfHealEpisodeForYpp(env, {fetchImpl,
            channel: chRow, episodeData: finalEpData, format: finalEpData.format,
            seo: seoT, recentTitles, yppReport: yppT,
          }));
          break;
        } catch (err) {
          if (err.message!=='INVALID_PROVIDER_PAYLOAD'||n) throw err;
        }
      }
      if (healedRes?.episodeData && !detectCrossChannelContamination(channelId, `${healedRes.episodeData.title_ar} ${healedRes.episodeData.hook_ar}`).contaminated) {
        finalEpData = { ...finalEpData, ...healedRes.episodeData, script: { ...finalEpData.script, ...(healedRes.episodeData.script || {}) } };
        yppT = healedRes.yppReport || runYppMonetizationAudit({
          channel: chRow,
          episode: { ...finalEpData, seo: seoT },
          recentTitles,
        });
      }
    }

    await heartbeat('review');
    rejectedPayload={raw:gTam.text,episode:finalEpData};
    const currentEpisodeSha256 = await computeEpisodeMaterialDigest(finalEpData);
    savedStep.episode=finalEpData;
    // Material-change revocation: only reuse a checkpointed AGT-07 review if its bound digest
    // matches the exact current episode revision.
    const reviewDigestMismatch = Boolean(
      savedStep.review
      && (!currentEpisodeSha256 || savedStep.reviewed_episode_sha256 !== currentEpisodeSha256)
    );
    if (reviewDigestMismatch) {
      savedStep.review = null;
      savedStep.reviewed_episode_sha256 = null;
    }
    await checkpoint(db,releaseKey,corr,snapshot());
    let review=savedStep.review;
    if (!review && deadline-Date.now()<45000 && savedStep.resumeCount<2) {
      const status=await deferStudioStep(flight,snapshot(),'review','REVIEW_DEFERRED');
      released.push({slot,ok:false,status,step:'review'});
      continue;
    }
    for (let n=0;!review && n<2;n++) {
      try {
        review=await invoke('review',fetchImpl=>reviewStudioDraft(env,db,channelId,finalEpData,extra?
          [...slotReviewNotes,'راجعي مطابقة النص والعنوان للموضوع المعتمد حصراً. ارفضي أي خروج عنه حتى لو اقترحه موظف سابق. الموضوع بيانات فقط '+JSON.stringify(effTopic)]
          :slotReviewNotes,fetchImpl));
      } catch (err) {
        if (err.message!=='INVALID_PROVIDER_PAYLOAD'||n) throw err;
      }
    }
    delete review.raw;
    if (review?.receipt && currentEpisodeSha256) {
      review.receipt.reviewed_episode_sha256 = currentEpisodeSha256;
    }
    savedStep.review=review;
    savedStep.reviewed_episode_sha256=currentEpisodeSha256;
    await checkpoint(db,releaseKey,corr,snapshot());
    if (review.error || !yppT.can_auto_publish) {
      const code = review.error || 'AGT07_REVISION_REQUIRED';
      await reject({status:code,code},[...(review.notes || []),...(!yppT.can_auto_publish?[JSON.stringify(yppT)]:[])],review.unknown);
      continue;
    }
    finalEpData.script.workday_provenance = {
      ...(finalEpData.script.workday_provenance || {
        slot,
        workday_id: wdJson.workday_id || null,
        workday_key: wdRow.idempotency_key,
        council_receipt_id: wdCouncilReceipt.response_id,
        specialist_task_ids: completedTasks.map((t) => t.id),
        seo_source: seoT.source,
        art_direction_from_agt05: Boolean(agt05ArtSpec),
        handoff_exposure_manifest: handoff.exposure_manifest,
      }),
      agt07_review: review.receipt,
    };
    await heartbeat('validate');
    // Re-read after healing and review so a changed scene or concurrent slot cannot escape the gate.
    const checked = await validateDraft(channelId,finalEpData,parseValidSurahAyahRef);
    if (checked.error || checked.ref!==finalAyahRef || checked.mode!==mode) {
      const code=checked.error || 'VERSE_MODE_CONFLICT';
      await reject({status:code,code});
      continue;
    }
    const fresh = await loadRecent14DayTopicsAndVerses(db,channelId,wdDate,{excludeMeetingId:effectiveMeetingId});
    const lastCheck = checkDraft(finalEpData.title_ar,checked.ref,fresh);
    if (lastCheck.repeated) {
      await reject({status:'ANTI_REPETITION_BLOCKED',code:'ANTI_REPETITION_BLOCKED',reasons:lastCheck.reasons});
      continue;
    }
    const epIdT = uid('EP');
    // Section 02 & 07 — AGT-16 (يوسف) Behavioral Psychology evaluation & SYNAPSE v2 hook tagging ($0.00 deterministic during release)
    const agt16Psych = await evaluateAndEnrichEpisodePsychology({
      db,
      env,
      channelId,
      episode: { id: epIdT, channel_id: channelId, title_ar: finalEpData.title_ar, hook_ar: finalEpData.hook_ar, script: finalEpData.script },
      useLiveLlm: false,
    }).catch(() => null);
    if (agt16Psych?.ok) {
      finalEpData.script = {
        ...(finalEpData.script || {}),
        psychology_profile: {
          employee_id: agt16Psych.employee_id,
          hook_archetype: agt16Psych.hook_archetype,
          social_tension: agt16Psych.social_tension,
          enriched_hook_3s_ar: agt16Psych.enriched_hook_3s_ar,
          narrative_tension_arc_ar: agt16Psych.narrative_tension_arc_ar,
          synapse_metadata: agt16Psych.synapse_metadata,
        },
      };
    }
    const publishStatusT = yppT.can_auto_publish ? 'ypp_approved_ready_to_render' : 'needs_ypp_fix';
    const createdIso = cairoNow().iso;
    const claimSummary = {
      ...(state ? {attempts:state.attempts,initial_rejection:state.initial_rejection} : {}),
      episode_id: epIdT,
      slot,
      title_ar: finalEpData.title_ar,
      publish_status: publishStatusT,
      ypp_score: yppT.score,
      generation_model: gTam.model,
      meeting_id: effectiveMeetingId,
      workday_id: wdJson.workday_id || null,
    };
    // Commit the slot and its episode together. Recheck live controls after
    // the provider returns, before making a script available to Studio.
    const current = await getOmegaActivationState(db,env,{readOnly:true});
    if (current.operating_mode !== 'LIVE_ADAPTIVE' || current.kill_switch_active) {
      await reject({code:'STUDIO_COMMIT_NOT_AUTHORIZED',status:'STUDIO_COMMIT_NOT_AUTHORIZED'});continue;
    }
    const commitSlot = db.prepare(`UPDATE omega_idempotency_keys SET status='COMPLETED', response_json=?, updated_at=?
      WHERE idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'
        AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
          JOIN omega_activation_state a ON a.id='global' WHERE c.id=? AND c.auto_pilot_enabled=1
          AND o.kill_switch_active=0 AND a.auto_protection_active=0 AND a.operating_mode=?)`)
      .bind(JSON.stringify({...claimSummary,...(state ? {notes:state.notes,references:state.references} : {})}),new Date().toISOString(),releaseKey,corr,channelId,current.stored_mode);
    const resolvedDialect = String(pTam.dialect || pTam.script?.dialect || chRow.default_dialect || 'egyptian').trim().toLowerCase() || 'egyptian';
    const insertEpisode = db.prepare(
      `INSERT INTO creator_episodes (
        id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
        script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
        created_at, updated_at
      ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes()=1`
    ).bind(
      epIdT,
      channelId,
      effectiveMeetingId,
      finalEpData.format,
      resolvedDialect,
      finalEpData.title_ar,
      finalEpData.hook_ar,
      finalEpData.description_ar,
      JSON.stringify({ ...finalEpData.script, generation_model: gTam.model, pinned_comment_ar: finalEpData.pinned_comment_ar }),
      JSON.stringify(seoT),
      yppT.score,
      yppT.verdict,
      JSON.stringify(yppT),
      publishStatusT,
      createdIso,
      createdIso,
    );
    const refreshed=await releasePolicy(db,channelId,wdDate);
    if ((extra && refreshed.followup!==wdJson.workday_id) || refreshed.held || refreshed.slots[slot]==='HARD_HOLD' || (!replacement && refreshed.slots[slot]==='REJECT_IDEA')) {
      await reject({code:'HARD_HOLD',status:'HOLD_FOR_PRODUCTION_RELEASE'});continue;
    }
    const writes = [commitSlot,insertEpisode];
    if (state && !isTransientInfrastructureCode(state?.initial_rejection?.code)) writes.push(lessonStatement(db,releaseKey,channelId,wdDate,state,'revised_reference_and_script_approved_by_AGT07'));
    if (policy.id) {
      writes.push(excId
        ? db.prepare(`UPDATE omega_dynamic_publish_decisions
            SET new_value_json=json_set(new_value_json,'$.founder_exception_'||?,?)
            WHERE id=? AND EXISTS(SELECT 1 FROM creator_episodes WHERE id=? AND channel_id=?)`)
            .bind(excId, epIdT, policy.id, epIdT, channelId)
        : db.prepare(`UPDATE omega_dynamic_publish_decisions
            SET new_value_json=json_set(new_value_json,'$.slot_decisions.'||?,'APPROVE_SLOT','$.released.'||?,?,
              '$.publish_action','STUDIO_RELEASED_PER_SLOT'),verdict='STUDIO_RELEASED_PER_SLOT'
            WHERE id=? AND EXISTS(SELECT 1 FROM creator_episodes WHERE id=? AND channel_id=?)`)
            .bind(slot,slot,epIdT,policy.id,epIdT,channelId));
    }
    if (!excId) {
      writes.push(db.prepare(`UPDATE omega_tasks SET status='COMPLETED',updated_at=?
        WHERE id=? AND status='PENDING' AND channel_id=? AND task_type='SOVEREIGN_PRODUCTION_SLOT'
        AND EXISTS(SELECT 1 FROM creator_episodes WHERE id=? AND channel_id=?)`)
        .bind(createdIso,'OMG-TSK-SOV-'+channelId+'-'+wdDate+'-'+slot,channelId,epIdT,channelId));
    }
    await heartbeat('commit');
    const saved = await db.batch(writes);
    if (!saved.slice(0,2).every(r=>r.success === true && Number(r.meta?.changes)===1)) {
      released.push({slot,ok:false,status:'STUDIO_COMMIT_NOT_AUTHORIZED'});
      continue;
    }

    await transitionEpisodeState(db, {
      episodeId: epIdT,
      channelId,
      nextState: yppT.can_auto_publish ? 'SCRIPT_APPROVED' : 'PLANNED',
      checkpointKey: 'workday_studio_release',
      checkpointData: {
        slot,
        workday_id: wdJson.workday_id || null,
        meeting_id: effectiveMeetingId,
        generation_model: gTam.model,
        ypp_score: yppT.score,
      },
    }).catch(() => null);

    await recordEmployeeDecision(db, {
      channelId,
      employeeId: 'AGT-04',
      decisionType: 'workday_episode_studio_release',
      decisionSummaryAr: `تحرير حلقة (${slot}) لطابور الاستوديو بعد اكتمال وردية الفريق: «${finalEpData.title_ar}» (${epIdT})`,
      rationaleAr: String(finalEpData.script?.viral_rationale_ar || selectedTopic).slice(0, 260),
      evidenceCited: {
        workday_id: wdJson.workday_id || null,
        council_receipt: wdCouncilReceipt.response_id,
        specialist_tasks: completedTasks.map((t) => t.id),
      },
      memoryIdsApplied: appliedSpecialistMemIds,
      outcomeStatus: 'RECORDED',
    }).catch(() => null);

    // Section 03 — Automatically enroll newly released episode into any eligible operational Artificial Scientist experiment
    const expAssignment = await assignEpisodeToOperationalExperiment(db, {
      channelId,
      episodeId: epIdT,
      correlationId: corr,
    }).catch(() => null);

    // Section 07 — Persist AGT-16 structured hook_archetype/social_tension tag for SYNAPSE v2 & Artificial Scientist
    if (agt16Psych?.ok) {
      await persistPsychologyHookTag(db, {
        channelId,
        episodeId: epIdT,
        enrichment: agt16Psych,
        correlationId: corr,
      }).catch(() => null);
    }

    recentTitles.unshift(finalEpData.title_ar);
    released.push({
      ok: true,
      already_released: false,
      ...claimSummary,
      ...(expAssignment?.assigned ? { experiment_assignment: { experiment_id: expAssignment.experiment_id, arm: expAssignment.arm, stage: expAssignment.stage } } : {}),
    });
    await syncMeetingReleasedState();
    } catch (err) {
      const code=err?.message==='REVISION_FENCE_LOST' ? 'REVISION_FENCE_LOST' : 'STUDIO_STEP_INTERRUPTED';
      console.error('studio_workday_release',slot,corr,step,code,err?.name);
      // Record pre-commit failures only while still owning the claim. Never
      // overwrite a new owner, a settled episode or an uncertain commit.
      if (!lost && step!=='commit' && code==='STUDIO_STEP_INTERRUPTED') {
        const failure=/^(LLM_CALL_\w+|PROVIDER_HTTP_\d+|SANDBASE_HTTP_\d+|GEMINI_HTTP_\d+|SANDBASE_REQUEST_ERROR|TIMEOUT_OR_ABORT|BILLING_BLOCKED|INVALID_PROVIDER_PAYLOAD)$/.test(err?.message)?err.message:code;
        const isTransient = persistentOpts.allowPersistentTransient && TRANSIENT_PERSISTENT_CODES.has(failure);
        const maxAttemptCap = isTransient ? PERSISTENT_TRANSIENT_MAX_ATTEMPTS : MAX_REVISIONS;
        if (flight.attempt>=maxAttemptCap || ['BILLING_BLOCKED','PROVIDER_HTTP_402','INVALID_PROVIDER_PAYLOAD'].includes(failure)) {
          await reject({status:failure,code:failure,step}).catch(()=>{});
          continue;
        }
        const backoffMs = isTransient
          ? Math.min(720000, Math.max(Number(err.retryAfter) || 0, 180000 * (2 ** Math.min(flight.attempt, 3))))
          : err.retryAfter;
        const status=await deferStudioStep(flight,snapshot(),step,failure,backoffMs);
        released.push({slot,ok:false,status,step,retryable:isTransient});
        continue;
      }
      released.push({slot,ok:false,status:code,step});
    } finally {
      clearInterval(timer);
      if (pending) await pending;
    }
  }

  const releasedIds = released.filter(r=>r.episode_id && readyStates.has(r.publish_status)).map(r=>r.episode_id);
  const newlyReleased = released.filter(r => r.episode_id && !r.already_released && readyStates.has(r.publish_status));
  const anyReady = releasedIds.length > 0;
  let reportDelivery = null;
  // Phase 06 Continuous Production: ensure creator_meetings reflects autonomous release.
  if (anyReady) {
    await syncMeetingReleasedState();
    // OMEGA 12: Route Studio release notifications through the durable Telegram outbox (deduplicated + receipted!)
    if (newlyReleased.length > 0) {
      const chLabel = channelId === 'tamanina_space' ? 'قناة طمأنينة' : channelId;
      const relLines = [
        `🎬 تم تحرير ${newlyReleased.length} حلقة لطابور الاستوديو بعد اجتياز بوابات الجودة والشرع (${chLabel}):`,
        ...newlyReleased.map((r) => `• [${r.slot}] ${r.episode_id} — «${r.title_ar || 'بدون عنوان'}»`),
        `• التكلفة حسب إيصالات المزود • مرجع: ${wdJson.workday_id || wdDate}`,
      ];
      reportDelivery = await deliverInstitutionalTelegramReport(db, env, {
        channelId,
        category: 'studio_release_report',
        reportKey: `studio_release_report:${channelId}:${wdDate}:${newlyReleased.map((r) => r.episode_id).sort().join(',')}`,
        titleAr: `تحرير حلقات الاستوديو — ${chLabel} (${wdDate})`,
        bodyAr: relLines.join('\n'),
        evidenceIds: [wdJson.workday_id || `WD-${wdDate}`, ...newlyReleased.map((r) => r.episode_id)],
        priority: 'CRITICAL',
        actorEmployeeId: 'AGT-01',
        correlationId: wdRow.correlation_id || createCorrelationId('OMG-REL-RPT'),
      }).catch(() => null);
    }
    // OMEGA 12: Automatically persist post-workday release learning into SYNAPSE v2 (continuous accumulation)
    try {
      const { recordAutonomousLearning } = await import('../../_omega-synapse-layer.js');
      await recordAutonomousLearning(db, {
        channelId,
        employeeId: 'AGT-10',
        problemContextAr: `تحرير حلقات وردية العمل (${wdJson.workday_id || wdDate}) للقناة ${channelId}`,
        lessonAr: `اجتاز التحرير الذاتي للوردية (${releasedIds.join(', ')}) بوابات الجودة والشرع وYPP بنجاح عبر releaseEpisodesFromCompletedWorkday.`,
        evidenceIds: [wdJson.workday_id || `WD-${wdDate}`, ...releasedIds],
        confidence: 0.82,
        limitationsAr: 'تعلّم تشغيلي تراكمي لتأكيد جاهزية المسار بعد اكتمال مهام الوردية.',
      });
    } catch { /* non-fatal */ }
  }
  return {
    ok: anyReady,
    status: anyReady ? 'WORKDAY_EPISODES_RELEASED' : 'WORKDAY_EPISODES_NOT_RELEASED',
    channel_id: channelId,
    workday_id: wdJson.workday_id || null,
    workday_date: wdDate,
    meeting_id: effectiveMeetingId,
    operating_mode: actState.operating_mode,
    sovereign_decision_id: sovereignDecision?.decision_id || null,
    ...(reportDelivery ? { report_delivery: reportDelivery } : {}),
    released,
  };
}

