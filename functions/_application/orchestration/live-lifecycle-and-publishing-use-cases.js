/**
 * P2Media Clean Architecture — Live Meeting/Episode Hooks, Dynamic Publishing & Layer Orchestration
 * =================================================================================================
 */

import {
  detectCrossChannelContamination,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  publishOmegaEvent,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  buildCharNgramVector,
  retrieveInstitutionalKnowledge,
} from '../../_omega-collective-brain.js';
import {
  createCreativeGenome,
  evaluateGenomeIndependently,
  scanFutureRadarSignals,
} from '../../_omega-creative-evolution.js';
import {
  recordShadowObservation,
} from '../../_omega-shadow-observer.js';
import {
  detectStagnationAndRecommend,
  listVerifiedFractalSkills,
} from '../../_omega-fractal-engine.js';
import {
  readTrustedSynapseScope,
  recordAutonomousLearning,
  selectSynapseV2AdvisoryHints,
} from '../../_omega-synapse-layer.js';
import {
  recordInFlightToolGapIfJustified,
} from '../../_omega-forge-core.js';
import {
  OMEGA_OPERATING_MODES,
  LIVE_ACTIVATION_CONSTANTS,
  nowIso,
  safeJsonParse,
  cosineVec,
  PROVENANCE_CLASSES,
  VIDEO_LINEAGE_STAGES,
  LEARNING_PROOF_STATUSES,
  DYNAMIC_PUBLISHING_CONSTANTS,
  UNPUBLISHED_RESCHEDULABLE_STATUSES,
  SELECTIVE_TASK_LAYER_PROFILES,
} from "../../_domain/orchestration/live-activation-policies.js";
import {
  ensureLiveActivationTables,
  getOmegaActivationState,
  evaluateChannelControlScope,
  triggerAutomaticProtectionFallback,
} from "../../_infrastructure/d1/live-activation-state-repository.js";
import {
  recordIntelligenceExecutionTrace,
  recordVideoIntelligenceLineageStage,
  recordLearningProofChain,
  ensureDynamicPublishingTables,
  getChannelPublishPolicy,
  persistDynamicDecision,
} from "../../_infrastructure/d1/live-lineage-and-recovery-repository.js";

export async function runPreMeetingIntelligenceEnrichment(db, env, {
  channelId,
  meetingSlot = '10:15_morning_briefing',
  replayOfMeetingId = null,
  directiveAr = '',
  recentEps = [],
  chRow = null,
  correlationId = '',
} = {}) {
  const state = await getOmegaActivationState(db, env);
  const scope = evaluateChannelControlScope(state, { channelId });
  const corr = correlationId || createCorrelationId('OMG-PREMTG');

  if (!scope.drives_live && !scope.observes_shadow) {
    return {
      active: false,
      operating_mode: OMEGA_OPERATING_MODES.LEGACY,
      drives_live: false,
      prompt_injection_block_ar: '',
      execution_record_id: null,
      correlation_id: corr,
    };
  }

  // 1. Meta-Controller + channel-isolated institutional knowledge (Phase 2)
  // This stage retrieves context. No employee strategy has yet been chosen.
  const queryStr = `${chRow?.name || ''} ${directiveAr || ''} ${recentEps.slice(0, 3).map((e) => e.title_ar || '').join(' ')}`;
  const memories = await retrieveInstitutionalKnowledge(db, {
    channelId, queryAr: queryStr, topK: 3, includeCompanyWide: false,
  }).catch(() => []);
  // A miss or unavailable retrieval never grants a wider scope.
  const rankedKnowledge = memories.filter(k => k.scope_type === 'CHANNEL' && k.channel_id === channelId
    && !detectCrossChannelContamination(channelId, JSON.stringify(k)).contaminated);

  // Episode catalog counters are not time-matched cumulative observations.
  const radarEvidence = (await db.prepare(`SELECT id FROM omega_evidence_ledger
    WHERE channel_id = ? AND source_type = 'youtube_public_cumulative_view_snapshot'
    AND metric_name = 'cumulative_views_since_publication' AND measured_at = (
      SELECT MAX(e.measured_at) FROM omega_evidence_ledger e WHERE e.channel_id = ?
        AND e.source_type = 'youtube_public_cumulative_view_snapshot' AND e.metric_name = 'cumulative_views_since_publication'
    ) ORDER BY id LIMIT 20`).
    bind(channelId, channelId).all().catch(() => ({results:[]})))?.results || [];
  const radarRes = await scanFutureRadarSignals(db, {
    env, channelId, correlationId: corr, observationEvidenceIds: radarEvidence.map(row => row.id),
  }).catch(() => ({ signals: [] }));

  // Archived model claims are not approved context; only the domain gates may return trusted items.
  const trustedSynapse = await readTrustedSynapseScope(db, { env, channelId, employeeId: 'AGT-01' });
  const playbooks = trustedSynapse.playbooks.filter((p) => !detectCrossChannelContamination(channelId, p.bullets_json).contaminated);
  const synapseExps = trustedSynapse.experiences.filter((x) => !detectCrossChannelContamination(channelId, x.compressed_summary_ar).contaminated);
  const composedSkills = (await listVerifiedFractalSkills(db, { env, channelId, limit: 3 }))
    .filter((sk) => !detectCrossChannelContamination(channelId, sk.procedure_ar || sk.title_ar).contaminated);
  const distilledRules = []; // Historical claimed savings have no paired execution receipts.

  // Measure only the title-similarity signal the persisted episode sample
  // supports. This heuristic is not a separate employee/model review.
  const distinctTitles = new Map();
  for (const ep of recentEps) {
    if (ep?.id && typeof ep.title_ar === 'string' && ep.title_ar.trim()) distinctTitles.set(ep.id, ep.title_ar);
  }
  const vectors = [...distinctTitles.values()].slice(0, 12).map(title => buildCharNgramVector(title))
    .filter(v => Object.keys(v).length > 0);
  let sumSimilarity = 0, pairCount = 0;
  for (let i = 0; i < vectors.length; i++) for (let j = i + 1; j < vectors.length; j++) {
    sumSimilarity += cosineVec(vectors[i], vectors[j]);
    pairCount++;
  }
  const stagnation = { ...detectStagnationAndRecommend({
    channelId, recentIdeaSimilarityAvg: pairCount ? sumSimilarity / pairCount : null,
  }), observed_pair_count: pairCount, independent_employee_review: false };

  // 4b. Optional weakness-targeted FRACTAL curriculum consumption (ONLY when real observed weaknesses exist in recent daily check!)
  const latestFractalEvt = await db.prepare(
    `SELECT payload_json, created_at FROM omega_events
      WHERE channel_id = ? AND event_type = 'FRACTAL_DAILY_LEARNING_CHECK'
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const latestFractalPayload = safeJsonParse(latestFractalEvt?.payload_json, null);
  const fractalWeaknessTasks = Array.isArray(latestFractalPayload?.weakness_focus_ar)
    ? latestFractalPayload.weakness_focus_ar.filter(Boolean).slice(0, 2)
    : [];

  // 5. Optional read-only historical meeting context for Replay (NEVER mutates original meeting!)
  let replayContextAr = '';
  if (replayOfMeetingId) {
    const orig = await db.prepare(`SELECT id, meeting_date, meeting_slot, model_used, decision_json FROM creator_meetings WHERE id = ?`)
      .bind(String(replayOfMeetingId)).first().catch(() => null);
    if (orig) {
      const d = safeJsonParse(orig.decision_json, {});
      replayContextAr = `إعادة تشغيل مستقلة للاجتماع التاريخي (${orig.id} بتاريخ ${orig.meeting_date} — لا يُعدّل السجل الأصلي). العيوب/المواضيع السابقة الممنوع تكرارها: #1 «${d?.today_primary_slot?.topic_ar || 'غير محدد'}» | #2 «${d?.today_secondary_slot?.topic_ar || 'غير محدد'}».`;
    } else {
      replayContextAr = `إعادة تشغيل مستقلة مرجعها (${replayOfMeetingId}) — إنتاج قرارات جديدة كلياً بدون تكرار أو تعديل السجلات التاريخية.`;
    }
  }

  // 6. Build bounded compact Arabic briefing for the live LLM Morning Council prompt
  const sections = [
    `=== طبقة ذكاء OMEGA + SYNAPSE + FRACTAL الحية (الوضع: ${scope.mode}) ===`,
    replayContextAr ? `• سياق الإعادة (Replay): ${replayContextAr}` : '',
    !rankedKnowledge.length ? '• الذاكرة المؤسسية: اعتمد على الإحصائيات الحية وتجنب التكرار مع آخر 14 يوم.' : '',
    distilledRules.length
      ? `• قواعد FRACTAL الحتمية الموفّرة للموارد (${distilledRules.length}): ${distilledRules.map((r) => r.problem_pattern_ar).join(' | ')}`
      : '',
    fractalWeaknessTasks.length
      ? `• تركيز FRACTAL الموجه لنقاط ضعف تشغيلية مرصودة (${fractalWeaknessTasks.length}): ${fractalWeaknessTasks.join(' | ')}`
      : '',
    pairCount
      ? `• قياس تشابه العناوين فقط، من ${pairCount} مقارنة: ${stagnation.stagnation_detected ? 'ظهر تكرار مرتفع بالعينة' : 'لم تتجاوز العينة عتبة التكرار'}. المؤشرات الأخرى غير مقاسة.`
      : '• لم يُقَس تنوع العناوين: العينة غير كافية.',
    '• قدّم القرار بوصفه مقترحًا. لا تنسب نقدًا أو مساهمة مستقلة لموظف لم ينفذها، ولا تختلق إجماعًا أو أرقامًا.',
  ].filter(Boolean);

  const omitted = [];
  function fit(items, format) {
    return items.filter(item => {
      const line = format(item);
      if ([...sections, line].join('\n').length > LIVE_ACTIVATION_CONSTANTS.MAX_INJECTED_INTELLIGENCE_CHARS) {
        omitted.push(item.id);
        return false;
      }
      sections.push(line);
      return true;
    });
  }
  const lessons = fit(synapseExps, e => `• SYNAPSE [${e.transfer_id}] ${e.compressed_summary_ar}`);
  const procedures = fit(composedSkills.filter(s => s.procedure_ar), s => `• FRACTAL [${s.id}] ${s.procedure_ar}`);
  const included = fit(rankedKnowledge, k => `• [${k.knowledge_class}] ${JSON.stringify([k.title_ar,k.content_ar,k.limitations_ar])}`);
  const fullBlock = sections.join('\n');
  const execId = uid('OMG-LIVE');

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'omega_live_pre_meeting',
    metricName: 'pre_meeting_intelligence_enrichment',
    metricValue: included.length + lessons.length + procedures.length + distilledRules.length,
    sampleSize: 1,
    provenance: {
      operating_mode: scope.mode,
      drives_live: scope.drives_live,
      meeting_slot: meetingSlot,
      replay_of_meeting_id: replayOfMeetingId || null,
      stagnation_detected: stagnation.stagnation_detected,
      stagnation_observed_signals: stagnation.observed_signals,
      title_similarity_pairs: pairCount,
    },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, 'pre_meeting', ?, NULL, ?, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, scope.mode, channelId, replayOfMeetingId || null,
    '[]',
    included.length, playbooks.length + lessons.length, procedures.length, distilledRules.length,
    scope.drives_live ? 'CONTEXT_PREPARED' : 'SHADOW_OBSERVED',
    ev?.id || null, corr,
    JSON.stringify({ stagnation_decision: stagnation.decision, omitted_ids: omitted, injected_chars: fullBlock.length, meta_method: null, radar_signals: (radarRes?.signals || []).length }),
    nowIso()
  ).run().catch(() => {});

  if (scope.observes_shadow && !scope.drives_live) {
    await recordShadowObservation(db, env, {
      window_id: 'window_24h_default',
      channel_id: channelId,
      category: 'creative_proposal',
      ref_id: execId,
      summary_ar: fullBlock.slice(0, 500),
      baseline_decision_summary: `meeting_${meetingSlot}`,
      shadow_decision_summary: `knw:${included.length}`,
      correlation_id: corr,
    }).catch(() => {});
  }

  return {
    active: true,
    operating_mode: scope.mode,
    drives_live: scope.drives_live,
    observes_shadow: scope.observes_shadow,
    // In SHADOW mode, NEVER mutate the live LLM prompt — observe & record only!
    prompt_injection_block_ar: scope.drives_live ? fullBlock : '',
    shadow_brief_ar: fullBlock,
    execution_record_id: execId,
    evidence_id: ev?.id || null,
    omitted_context_ids: omitted, memories_used_count: included.length,
    synapse_used_count: playbooks.length + lessons.length,
    fractal_skills_used: procedures.length,
    distilled_rules_used: distilledRules.length,
    meta_method: null,
    future_radar_signals_count: (radarRes?.signals || []).length,
    stagnation,
    correlation_id: corr,
  };
}

/**
 * 2. Post-Meeting Intelligence Recording (Evidence Ledger + Event Bus + Execution Record)
 */
export async function runPostMeetingIntelligenceRecording(db, env, {
  channelId,
  meetingId,
  replayOfMeetingId = null,
  modelUsed = '',
  decision = {},
  enrichment = null,
} = {}) {
  if (!enrichment?.active) return { recorded: false };
  const corr = enrichment.correlation_id || createCorrelationId('OMG-POSTMTG');
  const execId = uid('OMG-LIVE');

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'omega_live_post_meeting',
    metricName: 'meeting_decision_recorded',
    metricValue: 1,
    sampleSize: 1,
    provenance: {
      meeting_id: meetingId,
      replay_of_meeting_id: replayOfMeetingId || null,
      model_used: modelUsed,
      operating_mode: enrichment.operating_mode,
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
    },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, 'post_meeting', ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, enrichment.operating_mode, channelId, meetingId, replayOfMeetingId || null, modelUsed,
    '[]',
    enrichment.memories_used_count || 0,
    enrichment.synapse_used_count || 0,
    enrichment.fractal_skills_used || 0,
    enrichment.distilled_rules_used || 0,
    'DECISION_RECORDED',
    ev?.id || null, corr,
    JSON.stringify({
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
      drives_live: enrichment.drives_live,
    }),
    nowIso()
  ).run().catch(() => {});

  const evt = await publishOmegaEvent(db, {
    eventType: replayOfMeetingId ? 'OMEGA_MORNING_COUNCIL_REPLAY_RECORDED' : 'OMEGA_MEETING_DECISION_RECORDED',
    channelId,
    producer: 'AGT-01',
    correlationId: corr,
    idempotencyKey: `omega_mtg:${meetingId}`,
    payload: {
      meeting_id: meetingId,
      replay_of_meeting_id: replayOfMeetingId || null,
      model_used: modelUsed,
      operating_mode: enrichment.operating_mode,
      evidence_id: ev?.id || null,
    },
  }).catch(() => ({ event_id: null }));

  // Phase 3 telemetry only. A Council proposal is not an episode-level preregistered prediction.
  let creativeEval = null;
  const primaryTopic = String(decision?.today_primary_slot?.topic_ar || '').trim();
  if (primaryTopic) {
    try {
      const recentRows = (await db.prepare(
        `SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10`
      ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
      const genome = createCreativeGenome({
        channel_id: channelId,
        creator_agent_id: 'AGT-04',
        topic: primaryTopic,
        hook: String(decision?.today_primary_slot?.hook_ar || primaryTopic),
        audience: 'egyptian_arabic_shorts',
        narrative_structure: String(decision?.today_primary_slot?.scene_theme || '3_beat_arc'),
        emotional_objective: String(decision?.today_primary_slot?.emotional_angle_ar || 'طمأنينة وتفكّر'),
        visual_identity: String(decision?.today_primary_slot?.scene_theme || 'channel_canonical_visual'),
        voice_identity: channelId === 'tamanina_space' ? 'Charon_Calm_Spiritual' : 'Canonical_Channel_Voice',
        production_method: 'engine_c_motion_board',
        estimated_resources: { llm_calls: 0, gpu_seconds: 0, estimated_cost_usd: 0, requires_genuine_motion: false },
        creative_constraints: channelId === 'tamanina_space' ? { music_allowed: false, illustrations_allowed: false } : {},
        evidence: ev?.id ? [ev.id] : [meetingId],
      });
      const screen = evaluateGenomeIndependently(genome, {
        historicalTexts: recentRows.map((r) => r.title_ar).filter(Boolean),
      });
      // The deterministic screen is diagnostic only: no AGT-14 invocation, independent
      // evidence, or archive ranking can be inferred from rules over one proposal.
      creativeEval = {
        evidence_class: 'DETERMINISTIC_SCREEN_ONLY',
        independent_review: false,
        heuristic_screen_passed: screen.accepted,
        rejection_codes: screen.rejection_reasons.map(({ code }) => code),
      };
    } catch { /* non-blocking Phase 3 telemetry */ }
  }

  const activatedMods = [
    'omega_foundation',
    ...(enrichment.memories_used_count > 0 ? ['collective_brain_memory'] : []),
    ...(enrichment.synapse_used_count > 0 ? ['synapse'] : []),
    ...((enrichment.fractal_skills_used > 0 || enrichment.distilled_rules_used > 0) ? ['fractal'] : []),
  ];
  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: 'AGT-01',
    activatedIntelligenceModules: activatedMods,
    actualModelAndProvider: { model: null, provider: null, provider_returned: false },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { mode: 'legacy_baseline' },
    finalDecision: {
      meeting_id: meetingId,
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
      creative_screen: creativeEval,
      prediction_id: null,
    },
    intelligenceChangedDecision: false,
    decisionActuallyExecuted: false,
    resourceConsumption: { llm_calls: null, spend_usd: null },
    observedOutcome: 'DECISION_RECORDED_EXECUTION_UNVERIFIED',
    activeProductionMode: enrichment.operating_mode,
    channelId,
    meetingId,
    correlationId: corr,
  }).catch(() => null);

  return {
    recorded: true,
    execution_record_id: execId,
    trace_id: trace?.execution_id || null,
    provenance_class: trace?.provenance_class || null,
    evidence_id: ev?.id || null,
    event_id: evt?.event_id || null,
    creative_eval: creativeEval,
    prediction_id: null,
    operating_mode: enrichment.operating_mode,
    drives_live: enrichment.drives_live,
  };
}

/**
 * 3. Episode Full Production Lifecycle Hook
 *    Stages: `pre_generate` | `post_qa` | `pre_publish` | `post_publish_receipt` | `post_analytics_learning`
 *    Strictly preserves YPP/QA/policy/copyright gates, channel identity lock, paused-channel guard, and idempotency.
 */
export async function runEpisodeLifecycleIntelligenceHook(db, env, {
  stage,
  channelId,
  episodeId = null,
  meetingId = null,
  modelUsed = null,
  qaPassed = null,
  yppScore = null,
  expectedYouTubeChannelId = null,
  targetYouTubeChannelId = null,
  channelAutoPilotEnabled = 1,
  uploadOutcomeUncertain = false,
  youtubeVideoId = null,
  youtubeUrl = null,
  officialAnalytics = null, // { views, avg_pct_viewed, ctr_percent, subs_gained } — NULL if delayed!
  targetEmployeeId = 'AGT-04',
  taskQueryAr = '',
  taskDifficulty = 0.65,
  taskUncertainty = 0.65,
  correlationId = '',
} = {}) {
  const state = await getOmegaActivationState(db, env);
  const scope = evaluateChannelControlScope(state, { channelId, episodeId });
  const corr = correlationId || createCorrelationId('OMG-EP');

  // Hard Safety Invariants (ENFORCED IN ALL MODES — NEVER WEAKENED!)
  if (stage === 'pre_publish') {
    if (Number(channelAutoPilotEnabled) === 0) {
      return { ok: false, blocked: true, code: 'PAUSED_CHANNEL_PUBLISH_FORBIDDEN', channel_id: channelId };
    }
    if (qaPassed === false) {
      return { ok: false, blocked: true, code: 'FAILED_QUALITY_VIDEO_PUBLISH_FORBIDDEN', episode_id: episodeId };
    }
    if (expectedYouTubeChannelId && targetYouTubeChannelId && expectedYouTubeChannelId !== targetYouTubeChannelId) {
      await triggerAutomaticProtectionFallback(db, env, {
        triggerType: 'PUBLISHING_FAILURE',
        severity: 'CRITICAL',
        channelId,
        episodeId,
        detail: { reason: 'channel_identity_mismatch', expectedYouTubeChannelId, targetYouTubeChannelId },
        correlationId: corr,
      }).catch(() => {});
      return { ok: false, blocked: true, code: 'CHANNEL_IDENTITY_MISMATCH_BLOCKED' };
    }
    if (uploadOutcomeUncertain) {
      return {
        ok: false,
        blocked: true,
        code: 'UNCERTAIN_UPLOAD_RECONCILE_BEFORE_RETRY',
        blind_retry_performed: false,
      };
    }
  }

  if (!scope.drives_live && !scope.observes_shadow) {
    return { ok: true, active: false, operating_mode: OMEGA_OPERATING_MODES.LEGACY, drives_live: false };
  }

  const execId = uid('OMG-LIVE');
  let outcomeStatus = scope.drives_live ? 'EXECUTED' : 'SHADOW_OBSERVED';
  let detail = { stage, qa_passed: qaPassed, ypp_score: yppScore };
  let promptHintAr = '';

  if (stage === 'pre_generate') {
    const skills = (await listVerifiedFractalSkills(db, { env, channelId, limit: 3 })).filter(s => s.procedure_ar);
    const rules = []; // Do not execute unverified, historical distillations.
    // Section 07 — Selective SYNAPSE v2 retrieval (strict G16 signed trust scope + uncertainty/difficulty gate + negative-transfer suppression + micro-rule compression)
    const trustedSynapse = await readTrustedSynapseScope(db, {
      env,
      channelId,
      employeeId: targetEmployeeId,
    }).catch(() => ({ experiences: [] }));
    const synapseExps = (Array.isArray(trustedSynapse) ? trustedSynapse : (trustedSynapse?.experiences || [])).map((row) => {
      const orig = (() => { try { return typeof row.original_experience_json === 'string' ? JSON.parse(row.original_experience_json) : (row.original_experience || {}); } catch { return {}; } })();
      const vec = (() => { try { return typeof row.vector_json === 'string' ? JSON.parse(row.vector_json) : row.vector_json; } catch { return null; } })();
      return { ...row, original_experience: orig, vector_json: vec };
    });
    const synapseSelection = selectSynapseV2AdvisoryHints(synapseExps, {
      taskDifficulty,
      taskUncertainty,
      taskQuery: String(taskQueryAr || `${channelId} سكريبت حلقة قصيرة احتفاظ هوك شرعي`),
    });
    const appliedSynapseCount = synapseSelection?.injected ? synapseSelection.selected_ids.length : 0;

    if (scope.drives_live && (skills.length || rules.length || appliedSynapseCount > 0)) {
      promptHintAr = [
        skills.length ? `مهارات FRACTAL المعتمدة للحلقة: ${skills.map((s) => s.procedure_ar).join(' | ')}` : '',
        synapseSelection?.injected ? synapseSelection.advisory_block_ar : '',
        rules.length ? `قواعد توفير الموارد الحتمية: ${rules.map((r) => r.problem_pattern_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
    detail.skills_count = skills.length;
    detail.synapse_hints_count = appliedSynapseCount;
    detail.synapse_selected_ids = synapseSelection?.selected_ids || [];
    detail.synapse_suppressed_negative_transfer_ids = synapseSelection?.suppressed_negative_transfer_ids || [];
    detail.synapse_gate_reason = synapseSelection?.skipped_reason || null;
    detail.rules_count = rules.length;
  } else if (stage === 'post_qa' && qaPassed === false) {
    // Section 08 — Classify QA failure in-flight via Tool Gap Radar (never spams Forge on isolated low score!)
    const gapRes = await recordInFlightToolGapIfJustified(db, env, {
      channelId,
      stage: 'vision_qa',
      employeeId: 'AGT-11',
      error_code: yppScore !== null && Number(yppScore) < 85 ? 'LOW_YPP_SCORE' : 'QA_BLOCKED_EPISODE',
      error_message: `Episode ${episodeId || 'unknown'} failed post_qa (ypp=${yppScore ?? 'N/A'})`,
      score: yppScore,
      evidence_ids: [episodeId, meetingId].filter(Boolean),
    }).catch(() => null);
    if (gapRes?.ok) {
      detail.tool_gap_classification = gapRes.remedy_class;
      detail.tool_gap_signal_id = gapRes.signal_id;
      detail.tool_gap_proposal_id = gapRes.proposal?.proposal_id || null;
    }
  } else if (stage === 'post_publish_receipt') {
    // Analytics are NOT immediately available upon upload -> strictly PENDING_OUTCOME (zero fabricated learning!)
    outcomeStatus = 'PENDING_OUTCOME';
    detail.analytics_status = 'PENDING_OUTCOME';
    detail.youtube_video_id = youtubeVideoId;
    detail.youtube_url = youtubeUrl;
  } else if (stage === 'post_analytics_learning') {
    const measurements = Object.fromEntries(
      ['views', 'avg_pct_viewed', 'ctr_percent', 'subs_gained']
        .filter(key => Number.isFinite(officialAnalytics?.[key])
          && (key === 'subs_gained' || officialAnalytics[key] >= 0))
        .map(key => [key, officialAnalytics[key]])
    );
    // An outcome is an observation, not an independently validated lesson,
    // completed novel task, deployed skill or measured resource improvement.
    if (!Object.keys(measurements).length) {
      outcomeStatus = 'PENDING_OUTCOME';
      detail.analytics_status = 'PENDING_OUTCOME_DELAYED_OFFICIAL_DATA';
    } else {
      outcomeStatus = 'ANALYTICS_OBSERVED_NOT_VALIDATED_LEARNING';
      detail.analytics_status = outcomeStatus;
      detail.official_analytics = measurements;
      // Section 07 — Experience -> Candidate (strictly CANDIDATE awaiting independent validation + G16/Founder promotion!)
      const candLearn = await recordAutonomousLearning(db, {
        channelId,
        employeeId: 'AGT-03',
        problemContextAr: `رصد أداء فعلي للحلقة ${episodeId || 'غير_محدد'} على قناة ${channelId}`,
        lessonAr: `بيانات يوتيوب الرسمية المرصودة للحلقة ${episodeId || ''}: views=${measurements.views ?? 'N/A'}, avg_pct_viewed=${measurements.avg_pct_viewed ?? 'N/A'}%, ctr=${measurements.ctr_percent ?? 'N/A'}%, subs_gained=${measurements.subs_gained ?? 'N/A'} (ملاحظة مرشحة غير مرقّاة بعد).`,
        evidenceIds: [episodeId || `ep:${channelId}`, youtubeVideoId].filter(Boolean),
        confidence: 0.55,
        limitationsAr: 'مرشح خبرة أولي (CANDIDATE) من رصد حلقة واحدة — لا يُعتمد كدرس مثبت قبل التحقق المستقل وبوابة الترقية.',
        correlationId: corr,
      }).catch(() => null);
      if (candLearn?.experience_id) {
        detail.synapse_candidate_experience_id = candLearn.experience_id;
        detail.synapse_candidate_status = 'CANDIDATE';
      }
    }
  }

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: `omega_live_episode_${stage}`,
    metricName: stage,
    metricValue: stage === 'post_analytics_learning' ? null : (yppScore != null ? Number(yppScore) : 1),
    sampleSize: 1,
    provenance: { episode_id: episodeId, meeting_id: meetingId, operating_mode: scope.mode, ...detail },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  const synapseUsedCount = Number(detail.synapse_hints_count || 0);
  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, scope.mode, stage, channelId, meetingId || null, episodeId || null,
    youtubeVideoId || null, youtubeUrl || null, modelUsed || null,
    '[]',
    synapseUsedCount,
    Number(detail.skills_count || 0), Number(detail.rules_count || 0),
    outcomeStatus, ev?.id || null, corr, JSON.stringify(detail), nowIso()
  ).run().catch(() => {});

  // Automatically emit 16-field Execution Trace + 10-stage Video Intelligence Lineage!
  const epMods = [
    'omega_foundation',
    ...(synapseUsedCount > 0 ? ['synapse'] : []),
    ...(Number(detail.skills_count || 0) > 0 || Number(detail.rules_count || 0) > 0 ? ['fractal'] : []),
  ];
  const epTrace = await recordIntelligenceExecutionTrace(db, {
    employeeId: stage === 'post_qa' ? 'AGT-11' : (stage === 'post_publish_receipt' ? 'AGT-09' : (stage === 'post_analytics_learning' ? 'AGT-03' : 'AGT-04')),
    activatedIntelligenceModules: epMods,
    actualModelAndProvider: { model: null, provider: null, provider_returned: false },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { stage, mode: 'legacy_baseline' },
    finalDecision: { stage, episode_id: episodeId, youtube_video_id: youtubeVideoId || null, outcome_status: outcomeStatus },
    intelligenceChangedDecision: Boolean(scope.drives_live && promptHintAr.length > 0),
    decisionActuallyExecuted: false,
    resourceConsumption: { llm_calls: null, spend_usd: null },
    observedOutcome: outcomeStatus,
    activeProductionMode: scope.mode,
    channelId,
    meetingId: meetingId || null,
    episodeId: episodeId || null,
    correlationId: corr,
  }).catch(() => null);

  const stageMapToLineage = {
    pre_generate: 'script',
    post_qa: 'qa',
    pre_publish: 'publishing',
    post_publish_receipt: 'publishing',
  };
  let lineageRes = null;
  if (episodeId && stageMapToLineage[stage]) {
    lineageRes = await recordVideoIntelligenceLineageStage(db, {
      episodeId,
      channelId,
      councilMeetingId: meetingId || null,
      stage: stageMapToLineage[stage],
      executionTraceId: epTrace?.execution_id || null,
      provenanceClass: epTrace?.provenance_class || 'NOT_EXECUTED',
      modules: epMods,
      intelligenceChangedDecision: Boolean(epTrace?.intelligence_changed_decision),
      contributionSummaryAr: `${stage}: ${outcomeStatus}`,
      youtubeVideoId: youtubeVideoId || null,
      youtubeUrl: youtubeUrl || null,
    }).catch(() => null);
  }

  if (scope.observes_shadow && !scope.drives_live && stage !== 'post_analytics_learning') {
    await recordShadowObservation(db, env, {
      window_id: 'window_24h_default',
      channel_id: channelId,
      category: 'creative_proposal',
      ref_id: execId,
      summary_ar: `${stage}: ${outcomeStatus}${episodeId ? ` (${episodeId})` : ''}`,
      baseline_decision_summary: stage,
      shadow_decision_summary: outcomeStatus,
      correlation_id: corr,
    }).catch(() => {});
  }

  return {
    ok: true,
    active: true,
    operating_mode: scope.mode,
    drives_live: scope.drives_live,
    execution_record_id: execId,
    trace_id: epTrace?.execution_id || null,
    provenance_class: epTrace?.provenance_class || null,
    omega_power_label: lineageRes?.omega_power_label || null,
    evidence_id: ev?.id || null,
    outcome_status: outcomeStatus,
    prompt_hint_ar: promptHintAr,
    promptHintAr,
    skills_count: Number(detail.skills_count || 0),
    synapse_hints_count: Number(detail.synapse_hints_count || 0),
    synapse_selected_ids: detail.synapse_selected_ids || [],
    synapse_suppressed_negative_transfer_ids: detail.synapse_suppressed_negative_transfer_ids || [],
    synapse_candidate_experience_id: detail.synapse_candidate_experience_id || null,
    correlation_id: corr,
  };
}

/**
 * 4. Automatic Non-Destructive Protection Circuit Breaker (Section 12)
 *    Stops affected experimental capability, preserves execution evidence, reconciles pending
 *    external actions, safely falls back to LEGACY production, notifies Founder, NEVER destroys data.
 */

export async function assertDynamicPublishingAuthorized(db, env, { channelId } = {}) {
  const state = await getOmegaActivationState(db, env);
  if (state.kill_switch_active || state.auto_protection_active) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'EMERGENCY_STOP_OR_AUTO_PROTECTION_ACTIVE',
      explanation_ar: 'تم إيقاف النشر الديناميكي التلقائي لأن زر الإيقاف الطارئ أو الحماية التلقائية مفعّل.',
    };
  }
  if (state.operating_mode !== OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'LIVE_ADAPTIVE_AUTHORIZATION_REQUIRED',
      explanation_ar: `النشر الديناميكي المستقل محظور في وضع (${state.operating_mode}) — يتطلب اكتمال التحقق من LIVE_CANARY ونافذة 24 ساعة والموافقة الصريحة على LIVE_ADAPTIVE (ممنوع توسيع LIVE_CANARY الحالي).`,
    };
  }
  if (!state.canary_validated || !state.observation_gate_passed) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'CANARY_24H_OBSERVATION_GATE_NOT_COMPLETE',
      explanation_ar: 'لم يكتمل التحقق المستقل من Canary أو نافذة المراقبة الإلزامية (24 ساعة) ولا توجد سياسة تفعيل مبكر معتمدة بعد.',
    };
  }
  const chRow = await db.prepare(
    `SELECT id, name, auto_pilot_enabled, youtube_channel_id FROM creator_channels WHERE id = ?`
  ).bind(String(channelId || '')).first().catch(() => null);
  if (!chRow) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'CHANNEL_NOT_FOUND',
      explanation_ar: `القناة (${channelId}) غير مسجلة في سجل القنوات المعتمدة.`,
    };
  }
  if (channelId === 'zozo_crew' || Number(chRow.auto_pilot_enabled) !== 1) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'PAUSED_CHANNEL_FORBIDDEN',
      explanation_ar: `القناة «${chRow.name}» متوقفة (auto_pilot_enabled=0) — ممنوع تفعيل أو النشر على القنوات المتوقفة بدون إذن.`,
    };
  }
  if (!String(chRow.youtube_channel_id || '').trim()) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'EXISTING_CHANNEL_AUTHORIZATION_MISSING',
      explanation_ar: `القناة «${chRow.name}» لا تمتلك هوية يوتيوب مصرح بها حالياً.`,
    };
  }
  const policy = await getChannelPublishPolicy(db, chRow.id);
  return {
    authorized: true,
    operating_mode: state.operating_mode,
    channel: chRow,
    policy,
    activation_state: state,
  };
}

/**
 * 1. Event-Driven Opportunity Production Outside Scheduled Meetings (Karim AGT-01 + relevant employees)
 */
export async function evaluateAndTriggerEventDrivenProduction(db, env, {
  channelId,
  initiatedByAgentId = 'AGT-01',
  participatingAgents = [],
  opportunityTitleAr = '',
  opportunitySummaryAr = '',
  evidenceIds = [],
  recentTitles = [],
  todayProducedCount = 0,
  spareResourceBudgetUnits = 0,
  estimatedCostUsd = 0,
  idempotencyKey = '',
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-EVD-PROD');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      participating_agents: participatingAgents, outside_scheduled_meeting: true,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      verdict: 'BLOCKED_MODE_GATE', block_code: auth.code, explanation_ar: auth.explanation_ar,
      correlation_id: corr,
    });
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  // Idempotency check
  if (idempotencyKey) {
    const dup = await db.prepare(`SELECT id, verdict, episode_id FROM omega_dynamic_publish_decisions WHERE idempotency_key = ?`).bind(idempotencyKey).first().catch(() => null);
    if (dup) {
      return { ok: true, idempotent_replay: true, decision_id: dup.id, verdict: dup.verdict };
    }
  }

  const guards = {
    evidence_present: Array.isArray(evidenceIds) && evidenceIds.length > 0,
    zero_additional_spend: estimatedCostUsd === 0,
    resource_budget_available: Number(spareResourceBudgetUnits || 0) >= 1,
    within_daily_publish_limit: Number(todayProducedCount) < Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit),
    duplicate_content_free: true,
  };

  // Duplicate-content prevention (exact or semantic char_ngram >= 0.78)
  const candVec = buildCharNgramVector(opportunityTitleAr);
  for (const prev of (recentTitles || [])) {
    if (String(prev || '').trim() === String(opportunityTitleAr || '').trim() || cosineVec(candVec, buildCharNgramVector(prev)) >= DYNAMIC_PUBLISHING_CONSTANTS.DUPLICATE_SIMILARITY_THRESHOLD) {
      guards.duplicate_content_free = false;
      break;
    }
  }

  let blockCode = null;
  if (!guards.evidence_present) blockCode = 'OPPORTUNITY_EVIDENCE_REQUIRED';
  else if (!guards.zero_additional_spend) blockCode = 'ZERO_ADDITIONAL_SPENDING_VIOLATION';
  else if (!guards.resource_budget_available) blockCode = 'INSUFFICIENT_RESOURCE_BUDGET_BLOCKED';
  else if (!guards.within_daily_publish_limit) blockCode = 'CHANNEL_DAILY_PUBLISH_LIMIT_REACHED';
  else if (!guards.duplicate_content_free) blockCode = 'DUPLICATE_CONTENT_PREVENTED';

  if (blockCode) {
    const exp = `تم منع الإنتاج المبني على الحدث لقناة «${channelId}» بسبب (${blockCode}) حمايةً للضوابط والموارد.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      participating_agents: participatingAgents, outside_scheduled_meeting: true,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      new_value: { opportunity_title_ar: opportunityTitleAr },
      guard_checks: guards, verdict: 'BLOCKED_SAFETY', block_code: blockCode,
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: false, blocked: true, decision_id: decId, code: blockCode, guard_checks: guards, explanation_ar: exp };
  }

  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: initiatedByAgentId,
    activatedIntelligenceModules: ['omega_foundation'],
    actualModelAndProvider: { model: 'event_driven_orchestrator_deterministic', provider: 'deterministic', llm_invoked: false },
    evidenceReferences: evidenceIds,
    originalDecision: { trigger: 'rigid_schedule_wait' },
    finalDecision: { trigger: 'event_driven_production', opportunity_title_ar: opportunityTitleAr },
    intelligenceChangedDecision: true,
    decisionActuallyExecuted: true,
    resourceConsumption: { llm_calls: 0, spend_usd: 0 },
    observedOutcome: 'PRODUCTION_INITIATED',
    activeProductionMode: auth.operating_mode,
    channelId,
    correlationId: corr,
  }).catch(() => null);

  const exp = `بادر ${initiatedByAgentId}${participatingAgents.length ? ' والفريق (' + participatingAgents.join(', ') + ')' : ''} بإنتاج محتوى فوري خارج موعد الاجتماع المجدول لفرصة زمنية موثّقة (${evidenceIds.join(', ')}): «${opportunityTitleAr}» — اجتاز كل ضوابط الميزانية ($0) والحد اليومي وعدم التكرار.`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents, outside_scheduled_meeting: true,
    idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
    new_value: { opportunity_title_ar: opportunityTitleAr, opportunity_summary_ar: opportunitySummaryAr },
    guard_checks: guards, verdict: 'APPROVED_EXECUTED', explanation_ar: exp,
    execution_trace_id: trace?.execution_id || null, correlation_id: corr,
  });

  await publishOmegaEvent(db, {
    eventType: 'OMEGA_EVENT_DRIVEN_PRODUCTION_INITIATED',
    channelId, producer: initiatedByAgentId, correlationId: corr,
    idempotencyKey: idempotencyKey || `evd_prod:${decId}`,
    payload: { decision_id: decId, opportunity_title_ar: opportunityTitleAr, evidence_ids: evidenceIds },
  }).catch(() => {});

  return {
    ok: true,
    decision_id: decId,
    verdict: 'APPROVED_EXECUTED',
    outside_scheduled_meeting: true,
    scheduled_meetings_blocking: false,
    execution_trace_id: trace?.execution_id || null,
    guard_checks: guards,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 2. Analytics-Driven Optimal Publishing Time & Dynamic Frequency Adjustment
 */
export async function computeDynamicPublishingScheduleAndFrequency(db, env, {
  channelId,
  verifiedPerformanceSamples = [], // [{ publish_hour_cairo, avg_pct_viewed, ctr_percent, views, evidence_id }]
  spareResourceBudgetUnits = 0,
  initiatedByAgentId = 'AGT-03',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-DYN-FREQ');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  const samples = Array.isArray(verifiedPerformanceSamples)
    ? verifiedPerformanceSamples.filter((s) => s && s.avg_pct_viewed != null && s.ctr_percent != null)
    : [];
  const prevFreq = Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit);

  if (samples.length < DYNAMIC_PUBLISHING_CONSTANTS.MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT) {
    const exp = `العينة الإحصائية المتاحة (${samples.length}) أقل من الحد الأدنى (${DYNAMIC_PUBLISHING_CONSTANTS.MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT}) — الإبقاء على التردد الحالي (${prevFreq}/يوم) بدون تخمين.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'FREQUENCY_ADJUSTMENT',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      analytics_basis: { sample_size: samples.length },
      previous_value: { daily_frequency: prevFreq }, new_value: { daily_frequency: prevFreq },
      verdict: 'DEFERRED_INSUFFICIENT_DATA', block_code: 'INSUFFICIENT_ANALYTICS_KEEP_BASELINE',
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: true, adjusted: false, verdict: 'DEFERRED_INSUFFICIENT_DATA', recommended_frequency: prevFreq, optimal_hours_cairo: [], explanation_ar: exp };
  }

  // Rank actual 24h Cairo hours by verified weighted performance (AVP + CTR*10)
  const hourBuckets = new Map();
  for (const s of samples) {
    const hr = String(s.publish_hour_cairo || '18:30');
    const sc = Number(s.avg_pct_viewed) + (Number(s.ctr_percent) * 10);
    const prev = hourBuckets.get(hr) || { sum: 0, cnt: 0 };
    hourBuckets.set(hr, { sum: prev.sum + sc, cnt: prev.cnt + 1 });
  }
  const rankedHours = [...hourBuckets.entries()]
    .map(([hour, v]) => ({ hour_cairo: hour, avg_score: Math.round((v.sum / v.cnt) * 100) / 100, sample_size: v.cnt }))
    .sort((a, b) => b.avg_score - a.avg_score);

  const meanAvp = samples.reduce((a, s) => a + Number(s.avg_pct_viewed), 0) / samples.length;
  const meanCtr = samples.reduce((a, s) => a + Number(s.ctr_percent), 0) / samples.length;
  const minF = Number(auth.policy.min_daily_frequency || 1);
  const maxF = Number(auth.policy.max_daily_frequency || 4);

  let nextFreq = prevFreq;
  if (meanAvp >= 65 && meanCtr >= 3.0 && Number(spareResourceBudgetUnits) >= 2 && prevFreq < maxF) {
    nextFreq = Math.min(maxF, prevFreq + 1);
  } else if ((meanAvp < 40 || meanCtr < 1.0) && prevFreq > minF) {
    nextFreq = Math.max(minF, prevFreq - 1);
  }

  await db.prepare(
    `INSERT INTO omega_channel_publish_policies (channel_id, current_dynamic_frequency, daily_publish_limit, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET current_dynamic_frequency = excluded.current_dynamic_frequency, daily_publish_limit = excluded.daily_publish_limit, updated_at = excluded.updated_at`
  ).bind(channelId, nextFreq, nextFreq, nowIso()).run().catch(() => {});

  const exp = `تحديث جدول وتردد النشر لقناة «${channelId}» بناءً على ${samples.length} عينات أداء رسمية (متوسط احتفاظ ${Math.round(meanAvp * 10) / 10}% | CTR ${Math.round(meanCtr * 100) / 100}%): التردد ${prevFreq} ← ${nextFreq}/يوم، أفضل أوقات النشر: ${rankedHours.slice(0, 2).map((h) => h.hour_cairo).join(' و ')}.`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, decision_kind: 'FREQUENCY_ADJUSTMENT',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents,
    trigger_evidence_ids: samples.map((s) => s.evidence_id).filter(Boolean),
    analytics_basis: { sample_size: samples.length, mean_avp: Math.round(meanAvp * 100) / 100, mean_ctr: Math.round(meanCtr * 100) / 100 },
    previous_value: { daily_frequency: prevFreq },
    new_value: { daily_frequency: nextFreq, optimal_hours_cairo: rankedHours.slice(0, 3) },
    verdict: 'APPROVED_EXECUTED', explanation_ar: exp, correlation_id: corr,
  });

  return {
    ok: true,
    decision_id: decId,
    adjusted: nextFreq !== prevFreq,
    previous_frequency: prevFreq,
    recommended_frequency: nextFreq,
    optimal_hours_cairo: rankedHours.slice(0, 3),
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 3. Justified Autonomous Rescheduling of Unpublished Content
 */
export async function rescheduleUnpublishedEpisodeAutonomously(db, env, {
  channelId,
  episodeId,
  newPublishTimeCairo = '',
  justificationAr = '',
  evidenceIds = [],
  initiatedByAgentId = 'AGT-13',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-RESCH');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }
  if (!String(justificationAr || '').trim() || !Array.isArray(evidenceIds) || evidenceIds.length === 0 || !/^\d{2}:\d{2}$/.test(String(newPublishTimeCairo))) {
    return { ok: false, blocked: true, code: 'JUSTIFICATION_EVIDENCE_AND_VALID_HHMM_REQUIRED' };
  }

  const ep = await db.prepare(`SELECT id, channel_id, publish_status, script_json FROM creator_episodes WHERE id = ?`).bind(String(episodeId || '')).first().catch(() => null);
  if (!ep || ep.channel_id !== channelId) {
    return { ok: false, blocked: true, code: 'EPISODE_NOT_FOUND_FOR_CHANNEL' };
  }
  if (!UNPUBLISHED_RESCHEDULABLE_STATUSES.has(String(ep.publish_status || ''))) {
    return { ok: false, blocked: true, code: 'ALREADY_PUBLISHED_CANNOT_RESCHEDULE', current_status: ep.publish_status };
  }

  const script = safeJsonParse(ep.script_json, {});
  const oldTime = script.recommended_publish_time_cairo || 'unset';
  script.recommended_publish_time_cairo = newPublishTimeCairo;
  script.dynamic_reschedule_note_ar = justificationAr;

  await db.prepare(`UPDATE creator_episodes SET script_json = ?, updated_at = ? WHERE id = ?`)
    .bind(JSON.stringify(script), nowIso(), ep.id).run();

  const exp = `إعادة جدولة الحلقة غير المنشورة (${ep.id}) من ${oldTime} إلى ${newPublishTimeCairo} القاهرة بواسطة ${initiatedByAgentId} بناءً على دليل (${evidenceIds.join(', ')}): ${justificationAr}`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, episode_id: ep.id, decision_kind: 'RESCHEDULE_UNPUBLISHED',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents, trigger_evidence_ids: evidenceIds,
    previous_value: { recommended_publish_time_cairo: oldTime },
    new_value: { recommended_publish_time_cairo: newPublishTimeCairo },
    verdict: 'APPROVED_EXECUTED', explanation_ar: exp, correlation_id: corr,
  });

  return {
    ok: true,
    decision_id: decId,
    episode_id: ep.id,
    previous_publish_time_cairo: oldTime,
    new_publish_time_cairo: newPublishTimeCairo,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 4. Policy-Bounded Autonomous Publishing Without Per-Video Founder Approval
 *    Enforces ALL 9 mandatory safety, quality, copyright, budget, dedup, identity & idempotency guards!
 */
export async function authorizeAutonomousPublishExecution(db, env, {
  channelId,
  episodeId,
  expectedYouTubeChannelId = '',
  targetYouTubeChannelId = '',
  qaPassed = false,
  yppScore = 0,
  copyrightCleared = false,
  todayPublishedCount = 0,
  spareResourceBudgetUnits = 0,
  estimatedCostUsd = 0,
  isDuplicateContent = false,
  uploadOutcomeUncertain = false,
  idempotencyKey = '',
  evidenceIds = [],
  initiatedByAgentId = 'AGT-09',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-APUB');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      idempotency_key: idempotencyKey || null, verdict: 'BLOCKED_MODE_GATE',
      block_code: auth.code, explanation_ar: auth.explanation_ar, correlation_id: corr,
    });
    return { ok: false, authorized: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  // Publishing Idempotency check
  if (idempotencyKey) {
    const existing = await db.prepare(`SELECT id, verdict FROM omega_dynamic_publish_decisions WHERE idempotency_key = ?`).bind(idempotencyKey).first().catch(() => null);
    if (existing) {
      return { ok: true, authorized: false, idempotent_duplicate_prevented: true, decision_id: existing.id, code: 'IDEMPOTENT_DUPLICATE_PUBLISH_PREVENTED' };
    }
  }

  const expectedYt = String(expectedYouTubeChannelId || auth.channel.youtube_channel_id || '').trim();
  const targetYt = String(targetYouTubeChannelId || '').trim();
  const guards = {
    channel_identity_verified: Boolean(expectedYt && targetYt && expectedYt === targetYt),
    quality_and_ypp_passed: qaPassed === true && Number(yppScore) >= Number(auth.policy.require_ypp_min_score || 80),
    copyright_cleared: copyrightCleared === true,
    within_daily_publish_limit: Number(todayPublishedCount) < Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit),
    resource_budget_available: Number(spareResourceBudgetUnits) >= 1,
    zero_additional_spend: estimatedCostUsd === 0,
    duplicate_content_free: !isDuplicateContent,
    no_uncertain_upload_blind_retry: !uploadOutcomeUncertain,
  };

  // Channel mismatch triggers automatic non-destructive protection immediately!
  if (!guards.channel_identity_verified) {
    await triggerAutomaticProtectionFallback(db, env, {
      triggerType: 'PUBLISHING_FAILURE', severity: 'CRITICAL', channelId, episodeId,
      detail: { reason: 'autonomous_publish_channel_identity_mismatch', expectedYt, targetYt },
      correlationId: corr,
    }).catch(() => {});
  }

  let blockCode = null;
  if (!guards.channel_identity_verified) blockCode = 'CHANNEL_IDENTITY_VERIFICATION_FAILED';
  else if (!guards.quality_and_ypp_passed) blockCode = 'QUALITY_OR_YPP_GATE_FAILED';
  else if (!guards.copyright_cleared) blockCode = 'COPYRIGHT_CHECK_FAILED';
  else if (!guards.within_daily_publish_limit) blockCode = 'CHANNEL_DAILY_PUBLISH_LIMIT_EXCEEDED';
  else if (!guards.resource_budget_available) blockCode = 'RESOURCE_BUDGET_INSUFFICIENT';
  else if (!guards.zero_additional_spend) blockCode = 'ZERO_ADDITIONAL_SPENDING_VIOLATION';
  else if (!guards.duplicate_content_free) blockCode = 'DUPLICATE_CONTENT_PREVENTED';
  else if (!guards.no_uncertain_upload_blind_retry) blockCode = 'UNCERTAIN_UPLOAD_RECONCILE_REQUIRED';

  if (blockCode) {
    const exp = `رُفض النشر التلقائي للحلقة (${episodeId}) على قناة «${channelId}» بسبب (${blockCode}) — لم يُنشر أي محتوى مخالف للضوابط.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      guard_checks: guards, verdict: 'BLOCKED_SAFETY', block_code: blockCode,
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: false, authorized: false, blocked: true, decision_id: decId, code: blockCode, guard_checks: guards, explanation_ar: exp };
  }

  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: initiatedByAgentId,
    activatedIntelligenceModules: ['omega_foundation'],
    actualModelAndProvider: { model: 'autonomous_publish_policy_deterministic', provider: 'deterministic', llm_invoked: false },
    evidenceReferences: evidenceIds,
    originalDecision: { approval: 'per_video_founder_wait' },
    finalDecision: { approval: 'policy_bounded_autonomous_publish', episode_id: episodeId, youtube_channel_id: targetYt },
    intelligenceChangedDecision: true,
    decisionActuallyExecuted: true,
    resourceConsumption: { llm_calls: 0, spend_usd: 0 },
    observedOutcome: 'AUTHORIZED_FOR_PUBLISH',
    activeProductionMode: auth.operating_mode,
    channelId,
    episodeId,
    correlationId: corr,
  }).catch(() => null);

  const exp = `تم تفويض النشر التلقائي للحلقة (${episodeId}) على القناة النشطة «${channelId}» بدون انتظار موافقة فردية ضمن صلاحية LIVE_ADAPTIVE بعد اجتياز كل الضوابط الـ 8 (الجودة، YPP=${yppScore}، حقوق النشر، الهوية ${targetYt}، الحد اليومي، الميزانية $0، منع التكرار، والـ Idempotency).`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents,
    idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
    guard_checks: guards, verdict: 'APPROVED_EXECUTED', explanation_ar: exp,
    execution_trace_id: trace?.execution_id || null, correlation_id: corr,
  });

  return {
    ok: true,
    authorized: true,
    individual_founder_approval_required: false,
    decision_id: decId,
    execution_trace_id: trace?.execution_id || null,
    guard_checks: guards,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * Verified Runtime Intelligence Signature (Section 2):
 * Appended to outgoing @P2mediabot replies ONLY from an actual recorded execution trace.
 */

export async function orchestrateSelectiveLayersExecution(db, env = {}, {
  channelId = 'tamanina_space',
  taskKind = 'telegram_read_only',
  idempotencyKey = '',
  correlationId = '',
  requestedLayers = null,
  runLayerFn,
} = {}) {
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };
  await ensureOmegaTables(db);

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, blocked: true, code: 'OMEGA_KILL_SWITCH_ACTIVE', layers_executed: [] };
  }
  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  const isReadOnlyTask = taskKind === 'telegram_read_only';
  if (chRow && Number(chRow.auto_pilot_enabled) === 0 && !isReadOnlyTask) {
    return { ok: false, blocked: true, code: 'PAUSED_CHANNEL_ORCHESTRATION_BLOCKED', layers_executed: [] };
  }

  const allValidLayers = new Set(['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12']);
  const selectedLayers = Array.isArray(requestedLayers) && requestedLayers.length > 0
    ? [...new Set(requestedLayers.filter((l) => allValidLayers.has(String(l))))]
    : [...(SELECTIVE_TASK_LAYER_PROFILES[taskKind] || SELECTIVE_TASK_LAYER_PROFILES.telegram_read_only)];

  const corr = correlationId || createCorrelationId('OMG-ORCH');
  const idemKey = String(idempotencyKey || `orch:${channelId}:${taskKind}:${corr}`).trim();
  const now = nowIso();

  // Check durable checkpoint for idempotency / crash recovery
  const existing = await db.prepare(
    `SELECT status, response_json, correlation_id FROM omega_idempotency_keys
      WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration' LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  let stateDoc = null;
  if (existing?.response_json) {
    try { stateDoc = JSON.parse(existing.response_json); } catch { stateDoc = null; }
  }
  if (existing?.status === 'COMPLETED' && stateDoc) {
    return {
      ok: true,
      deduplicated: true,
      resumed_from_checkpoint: false,
      status: 'COMPLETED_IDEMPOTENT_REPLAY',
      task_kind: taskKind,
      selected_layers: selectedLayers,
      forced_all_12_layers: selectedLayers.length === 12,
      completed_layers: stateDoc.completed_layers || [],
      layer_outputs: stateDoc.layer_outputs || {},
      correlation_id: existing.correlation_id || corr,
      cost_usd: 0,
    };
  }

  const resumed = Boolean(existing && stateDoc && Array.isArray(stateDoc.completed_layers) && stateDoc.completed_layers.length > 0);
  const completedLayers = resumed ? [...stateDoc.completed_layers] : [];
  const layerOutputs = resumed && stateDoc.layer_outputs ? { ...stateDoc.layer_outputs } : {};
  const newlyExecuted = [];

  if (!existing) {
    await db.prepare(
      `INSERT INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'omega_cross_layer_orchestration', ?, ?, 'IN_PROGRESS', ?, ?, ?)`
    ).bind(
      idemKey, String(channelId), corr,
      JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
      now, now,
    ).run();
  }

  for (const layerId of selectedLayers) {
    if (completedLayers.includes(layerId)) continue; // Crash recovery: never duplicate already-completed layers!
    try {
      const out = typeof runLayerFn === 'function'
        ? await runLayerFn({ layerId, channelId, taskKind, correlationId: corr, priorOutputs: layerOutputs })
        : { ok: true, layer_id: layerId, status: 'NOOP_VERIFIED' };
      if (out && out.ok === false) {
        throw new Error(String(out.error || out.code || `LAYER_FAILED:${layerId}`));
      }
      layerOutputs[layerId] = out ?? { ok: true };
      completedLayers.push(layerId);
      newlyExecuted.push(layerId);

      // Persist durable checkpoint immediately after EACH completed layer!
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'CHECKPOINTED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
      ).bind(
        JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
        nowIso(), idemKey,
      ).run();
    } catch (err) {
      const errMsg = String(err?.message || err).slice(0, 220);
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'CHECKPOINTED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
      ).bind(
        JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs, failed_layer: layerId, error: errMsg }),
        nowIso(), idemKey,
      ).run().catch(() => {});
      return {
        ok: false,
        status: 'CHECKPOINTED_FOR_CRASH_RECOVERY',
        resumed_from_checkpoint: resumed,
        failed_layer: layerId,
        error: errMsg,
        task_kind: taskKind,
        selected_layers: selectedLayers,
        completed_layers: completedLayers,
        newly_executed_layers: newlyExecuted,
        layer_outputs: layerOutputs,
        idempotency_key: idemKey,
        correlation_id: corr,
        cost_usd: 0,
      };
    }
  }

  await db.prepare(
    `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
  ).bind(
    JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
    nowIso(), idemKey,
  ).run();

  const evt = await publishOmegaEvent(db, {
    eventType: 'CROSS_LAYER_ORCHESTRATION_COMPLETED',
    channelId: String(channelId),
    producer: 'omega_live_orchestrator',
    correlationId: corr,
    idempotencyKey: `evt:${idemKey}`,
    payload: { task_kind: taskKind, selected_layers: selectedLayers, resumed_from_checkpoint: resumed },
  }).catch(() => ({ event_id: null }));

  await writeOmegaAuditLog(db, {
    actor: 'omega_live_orchestrator',
    action: 'SELECTIVE_CROSS_LAYER_ORCHESTRATION_COMPLETED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: 'COMPLETED',
    detail: { task_kind: taskKind, selected_layers: selectedLayers, resumed_from_checkpoint: resumed, event_id: evt?.event_id || null },
  }).catch(() => {});

  return {
    ok: true,
    deduplicated: false,
    resumed_from_checkpoint: resumed,
    status: 'COMPLETED',
    task_kind: taskKind,
    selected_layers: selectedLayers,
    forced_all_12_layers: selectedLayers.length === 12,
    completed_layers: completedLayers,
    newly_executed_layers: newlyExecuted,
    layer_outputs: layerOutputs,
    event_id: evt?.event_id || null,
    idempotency_key: idemKey,
    correlation_id: corr,
    cost_usd: 0,
  };
}


