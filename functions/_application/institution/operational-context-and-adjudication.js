/**
 * P2Media Clean Architecture — Verified Operational Context, Role Briefing & Release Adjudication
 * ==============================================================================================
 */

import { classifyWorkdayVerdictSignal } from "../../_r003-handoff-bridge.js";
import {
  cairoNow,
  detectCrossChannelContamination,
  extractJsonSafe,
  fetchLiveArabicTrends,
  getCanonicalEmployee,
  researchLiveTagsAndHashtags,
} from "../../_creator-core.js";
import { buildCompetitorSeoDigest } from "../../_domain/analytics/competitor-scout-policies.js";
import { getEmployeeCraftBrief } from "../../_omega-employee-craft-library.js";
import {
  loadLatestMarwanCompetitorBrief,
  loadLatestSalmaSelfAuditBrief,
  loadLatestKhalidRetrospectiveBrief,
} from "../../_omega-competitor-scout.js";
import { createCorrelationId, getOmegaControlState, OMEGA_CONTRACT_POLICY } from "../../_omega-foundation.js";
import { sanitizeUntrustedExternalText } from "../../_omega-collective-brain.js";
import { ARCHITECTURE_KNOWLEDGE_ID, buildCompactArchitectureDigest } from "../../_omega-architecture-registry.js";
import { getOmegaActivationState } from "../../_omega-live-orchestrator.js";
import { resolveDualIntelligenceMode } from "../../_omega-dual-intelligence.js";
import {
  computeImpressionWeightedCtr,
  computeStayedToWatchPct,
  buildKnownSelfViewerAnonIds,
  loadLatestSalmaFeedbackForAgents,
} from "../../_audience-intelligence.js";
import { loadIndividualEmployeeMemories } from "../../_autonomous-company.js";
import {
  computeFreshnessClassification,
  classifyMetricValue,
  ROLE_FOCUS_MAP,
} from "../../_domain/institution/institution-policies.js";
import { filterRelevantSignalsForChannel } from "./freshness-and-sensors-use-cases.js";

export async function buildVerifiedOperationalContextForDecisions(db, env, {
  channelId = 'tamanina_space',
  includeLiveTrends = false,
} = {}) {
  if (!db) return null;
  const [
    ch, recentEpsRes, reachRes, salmaFindings, indivMems, tomorrowPlanRow, discRes,
    shortsIntelRes, recentCommentsRes, forgeRadarRes,
    eligibleExpsRes, validatedSynExpRes, validatedSynPbRes, toolGapRes, forgePropRes, forgeToolsRes, collabPropRes,
    agt16PsychBrief,
  ] = await Promise.all([
    db.prepare(
      'SELECT id, name, handle, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?'
    ).bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT id, title_ar, publish_status, views_count, avg_pct_viewed, created_at
         FROM creator_episodes WHERE channel_id = ? AND publish_status != 'cancelled'
         ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT video_thumbnail_impressions, video_thumbnail_impressions_ctr
         FROM yt_reach_daily_metrics WHERE channel_id = ? AND report_type_id = 'channel_reach_basic_a1'
         ORDER BY report_date DESC LIMIT 60`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    loadLatestSalmaFeedbackForAgents(db, { channelId, agentIds: ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-15', 'AGT-16'] }).catch(() => []),
    loadIndividualEmployeeMemories(db, { channelId, limit: 6 }).catch(() => []),
    db.prepare(
      `SELECT decision_summary_ar, rationale_ar, created_at FROM company_decision_ledger
        WHERE channel_id = ? AND decision_type = 'eod_tomorrow_plan'
        ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT id, discovered_by_agent_id, observation_ar, prediction_ar FROM omega_curiosity_discoveries
        WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT s.video_id, COALESCE(NULLIF(TRIM(e.title_ar), ''), s.video_id) AS title_ar,
              s.window_label, s.views, s.engaged_views, s.avg_pct_viewed, s.subscribers_gained, s.source, s.evaluated_at
         FROM yt_shorts_intelligence s
         LEFT JOIN creator_episodes e
           ON e.channel_id = s.channel_id AND e.youtube_video_id = s.video_id
        WHERE s.channel_id = ?
        ORDER BY s.evaluated_at DESC, s.views DESC LIMIT 6`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT *
         FROM yt_recent_comments WHERE channel_id = ? ORDER BY fetched_at DESC LIMIT 14`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
         FROM omega_forge_radar_signals
        WHERE channel_id = ? AND radar_type IN ('trend_radar', 'competitive_lab')
        ORDER BY created_at DESC LIMIT 12`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, proposer_agent_id, stage, question_ar, hypothesis_ar, challenger_spec_json, success_criteria_json, shadow_mode
         FROM omega_scientific_experiments
        WHERE channel_id = ? AND stage IN ('ELIGIBLE', 'EXECUTING', 'MEASURING')
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, source_agent_id, problem_context_ar, generalizable_principles_json, confidence
         FROM omega_synapse_experiences
        WHERE channel_scope = ? AND status = 'VALIDATED'
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, employee_id, version, bullets_json, shadow_mode
         FROM omega_synapse_playbooks
        WHERE channel_id = ? AND shadow_mode = 0
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, source, signal_kind, payload_json, created_at
         FROM omega_forge_radar_signals
        WHERE channel_id = ? AND radar_type = 'tool_gap'
        ORDER BY created_at DESC LIMIT 2`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, lab, stage, title_ar, updated_at
         FROM omega_forge_proposals
        WHERE channel_id = ? AND stage NOT IN ('REJECTED', 'ROLLED_BACK')
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT tool_id, lab, status, version
         FROM omega_forge_tools
        WHERE status = 'ACTIVE'
        ORDER BY updated_at DESC LIMIT 3`
    ).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, outcome, participants_json, proposal_summary_ar, dissent_notes_ar, created_at
         FROM omega_collab_proposals
        WHERE channel_id = ?
        ORDER BY created_at DESC LIMIT 2`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    import("../../_omega-behavioral-psychology.js")
      .then((m) => m.analyzeAudiencePsychologyFromD1(db, { channelId, limit: 15 }))
      .catch(() => null),
  ]);

  const freshness = computeFreshnessClassification(ch?.updated_at);
  const ctrWeighted = computeImpressionWeightedCtr(reachRes?.results || []);
  const ctrMetric = ctrWeighted.impression_weighted_ctr_pct !== null
    ? { status: 'MEASURED', value: ctrWeighted.impression_weighted_ctr_pct, impressions: ctrWeighted.total_impressions }
    : { status: 'PENDING_DATA', value: null, impressions: 0 };

  let trendsSample = [];
  if (includeLiveTrends) {
    const radar = await fetchLiveArabicTrends(env, { channelId, youtubeOnly: true }).catch(() => null);
    trendsSample = (radar?.youtube_trending_eg || [])
      .slice(0, 4)
      .map((v) => sanitizeUntrustedExternalText(String(v?.title || ''), { maxLen: 75 })?.text)
      .filter((t) => t && !detectCrossChannelContamination(channelId, t).contaminated);
  }

  const recentEpisodes = (recentEpsRes?.results || [])
    .filter((e) => !detectCrossChannelContamination(channelId, e.title_ar || '').contaminated)
    .map((e) => ({
      id: e.id,
      title_ar: e.title_ar,
      status: e.publish_status,
      views: classifyMetricValue(e.views_count, { pendingIfNull: true }),
      retention_pct: classifyMetricValue(e.avg_pct_viewed, { pendingIfNull: true }),
    }));

  return {
    channel_id: channelId,
    telemetry_freshness: freshness,
    subscribers: classifyMetricValue(ch?.subscribers, { pendingIfNull: false }),
    views_28d: classifyMetricValue(ch?.views_28d, { pendingIfNull: true }),
    avg_pct_viewed: classifyMetricValue(ch?.avg_pct_viewed, { pendingIfNull: true }),
    official_ctr: ctrMetric,
    recent_episodes: recentEpisodes,
    recent_titles_do_not_repeat: recentEpisodes.map((e) => e.title_ar).filter(Boolean),
    salma_recommendations: (salmaFindings || []).slice(0, 5).map((f) => ({
      target_agent_id: f.target_agent_id,
      min_sample_met: Boolean(f.min_sample_met),
      confidence_label: f.min_sample_met ? 'EVIDENCE_BACKED' : 'HYPOTHESIS_SMALL_SAMPLE',
      recommendation_ar: f.actionable_recommendation_ar,
    })),
    employee_memories: (indivMems || []).slice(0, 5).map((m) => ({
      employee_id: m.employee_id,
      lesson_ar: m.lesson_ar,
      times_applied: m.times_applied,
    })),
    tomorrow_focus_from_eod: tomorrowPlanRow?.decision_summary_ar || null,
    recent_discoveries: (discRes?.results || []).map((d) => ({
      id: d.id,
      by: d.discovered_by_agent_id,
      observation_ar: d.observation_ar,
    })),
    shorts_intelligence_rows: (shortsIntelRes?.results || []).map((s) => ({
      video_id: s.video_id,
      title_ar: s.title_ar || s.video_id,
      window_label: s.window_label,
      views: classifyMetricValue(s.views, { pendingIfNull: true }),
      engaged_views: classifyMetricValue(s.engaged_views, { pendingIfNull: true }),
      stayed_to_watch_pct: computeStayedToWatchPct(s.views, s.engaged_views),
      avg_pct_viewed: classifyMetricValue(s.avg_pct_viewed, { pendingIfNull: true }),
      subscribers_gained: classifyMetricValue(s.subscribers_gained, { pendingIfNull: true }),
      source: s.source,
      evaluated_at: s.evaluated_at,
    })),
    recent_audience_comments: (() => {
      const selfSet = new Set(buildKnownSelfViewerAnonIds({
        channelId,
        channelHandle: ch?.handle || '',
        channelName: ch?.name || '',
      }));
      return (recentCommentsRes?.results || [])
        .filter((c) => !selfSet.has(String(c?.viewer_anon_id || '')))
        .slice(0, 6)
        .map((c) => ({
          video_id: c.video_id,
          viewer_anon_id: c.viewer_anon_id,
          text: c.comment_text,
          likes: Number(c.likes_count || 0),
          published_at: c.published_at,
          fetched_at: c.fetched_at,
        }));
    })(),
    institutional_radar_signals: filterRelevantSignalsForChannel(
      (forgeRadarRes?.results || []).map((r) => {
        const p = extractJsonSafe(r.payload_json) || {};
        return {
          id: r.id,
          radar_type: r.radar_type,
          source: r.source,
          signal_kind: r.signal_kind,
          observed_vs_predicted: r.observed_vs_predicted,
          score: Number(r.score || 0),
          topic: p.title || p.topic || p.channel_title || '',
          ...(Number.isFinite(Number(p.outlier_ratio)) ? { outlier_ratio: Number(p.outlier_ratio) } : {}),
          ...(p.hook_secret_ar ? { hook_cue_ar: String(p.hook_secret_ar).slice(0, 110) } : {}),
          created_at: r.created_at,
        };
      }),
      channelId,
    ).kept.slice(0, 6),
    eligible_scientific_experiments: (eligibleExpsRes?.results || []).map((e) => ({
      id: e.id,
      proposer: e.proposer_agent_id,
      stage: e.stage,
      question_ar: String(e.question_ar || '').slice(0, 140),
      challenger: extractJsonSafe(e.challenger_spec_json) || null,
      criteria: extractJsonSafe(e.success_criteria_json) || null,
    })),
    validated_synapse_knowledge: [
      ...(validatedSynPbRes?.results || []).map((p) => {
        const bullets = extractJsonSafe(p.bullets_json);
        const firstBullet = Array.isArray(bullets) && bullets[0] ? String(bullets[0]) : '';
        return {
          id: p.id,
          kind: 'playbook',
          by: p.employee_id,
          rule_ar: firstBullet.slice(0, 140),
        };
      }),
      ...(validatedSynExpRes?.results || []).map((x) => {
        const principles = extractJsonSafe(x.generalizable_principles_json);
        const firstRule = Array.isArray(principles) && principles[0] ? String(principles[0]) : String(x.problem_context_ar || '');
        return {
          id: x.id,
          kind: 'validated_experience',
          by: x.source_agent_id,
          rule_ar: firstRule.slice(0, 140),
          confidence: Number(x.confidence || 0),
        };
      }),
    ].slice(0, 4),
    active_tool_gaps_and_forge: {
      tool_gaps: (toolGapRes?.results || []).map((g) => {
        const p = extractJsonSafe(g.payload_json) || {};
        return { id: g.id, remedy_class: g.signal_kind, gap: String(p.capability_gap || p.error_code || '').slice(0, 110) };
      }),
      forge_proposals: (forgePropRes?.results || []).map((f) => ({
        id: f.id, lab: f.lab, stage: f.stage, title_ar: String(f.title_ar || '').slice(0, 90),
      })),
      active_forge_tools: (forgeToolsRes?.results || []).map((t) => ({
        tool_id: t.tool_id, lab: t.lab, version: t.version,
      })),
    },
    recent_creative_proposals: (collabPropRes?.results || []).map((c) => ({
      id: c.id,
      outcome: c.outcome,
      participants: extractJsonSafe(c.participants_json) || [],
      summary_ar: String(c.proposal_summary_ar || '').slice(0, 150),
      dissent_ar: String(c.dissent_notes_ar || '').slice(0, 120),
    })),
    agt16_psychology_brief: agt16PsychBrief ? {
      comments_sample_size: Number(agt16PsychBrief.comments_sample_size || 0),
      shorts_sample_size: Number(agt16PsychBrief.shorts_sample_size || 0),
      top_pain_points: (agt16PsychBrief.top_pain_points || []).slice(0, 3),
      recommended_archetype: agt16PsychBrief.recommended_hook_archetype || null,
      grounded_note_ar: String(agt16PsychBrief.grounded_note_ar || '').slice(0, 180),
    } : null,
    egypt_trending_titles_sanitized: trendsSample,
  };
}

/**
 * Phase 07 — Intelligent Council (Shared Common Context + Relevance-Driven Retrieval for All 16 Employees):
 * Deduplicates shared channel analytics/CTR/retention/trends while delivering only role-relevant
 * cross-layer signals (Trend/Competitive Radar, Shorts Intel, AGT-16 Psychology, Artificial Scientist,
 * Validated SYNAPSE, FRACTAL Skills, Creative Proposals, Tool Gaps & FORGE) without bloated prompts.
 */

export async function buildRoleSpecificEmployeeContext(db, env, {
  channelId = 'tamanina_space',
  employeeId = 'AGT-01',
  sharedContext = null,
} = {}) {
  if (!db) return null;
  const shared = sharedContext || await buildVerifiedOperationalContextForDecisions(db, env, { channelId, includeLiveTrends: false });
  const [roleMemsRes, roleDecsRes, roleSalmaRes, roleSkillsRes, roleDiscsRes] = await Promise.all([
    db.prepare(
      `SELECT id, lesson_ar, evidence_source, times_applied, created_at
         FROM employee_individual_memory
        WHERE channel_id = ? AND employee_id = ?
          AND COALESCE(json_extract(CASE WHEN json_valid(lesson_ar) THEN lesson_ar ELSE '{}' END, '$.rejection_code'), '')
              NOT IN ('STUDIO_STEP_INTERRUPTED','LLM_CALL_TIMEOUT','LLM_CALL_FAILED','TIMEOUT_OR_ABORT','PROVIDER_HTTP_503','PROVIDER_HTTP_504','PROVIDER_HTTP_429','REVIEW_DEFERRED','SANDBASE_HTTP_503','SANDBASE_HTTP_429','SANDBASE_REQUEST_ERROR','GEMINI_HTTP_503','GEMINI_HTTP_429','WORKDAY_EPISODE_GENERATION_UNVERIFIED')
        ORDER BY CASE WHEN id LIKE 'salma-cohort:%' THEN 0 ELSE 1 END, lesson_date DESC, created_at DESC LIMIT 4`
    ).bind(channelId, employeeId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, decision_type, decision_summary_ar, outcome_status, created_at
         FROM company_decision_ledger
        WHERE channel_id = ? AND employee_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, employeeId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, actionable_recommendation_ar, min_sample_met
         FROM salma_learning_findings
        WHERE channel_id = ? AND (target_agent_id = ? OR target_agent_id = 'ALL')
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, employeeId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, skill_key, title_ar, status
         FROM omega_fractal_skill_nodes
        WHERE channel_scope = ? AND (owner_agent_id = ? OR status = 'VALIDATED')
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId, employeeId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, discovered_by_agent_id, observation_ar, prediction_ar
         FROM omega_curiosity_discoveries
        WHERE channel_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
  ]);

  const roleMemories = (roleMemsRes?.results || []).map((m) => ({
    id: m.id, lesson_ar: String(m.lesson_ar || '').slice(0, 180), times_applied: Number(m.times_applied || 0),
  }));
  const roleDecisions = (roleDecsRes?.results || []).map((d) => ({
    id: d.id, type: d.decision_type, summary_ar: String(d.decision_summary_ar || '').slice(0, 140), outcome: d.outcome_status,
  }));
  const roleSalma = (roleSalmaRes?.results || []).map((f) => ({
    id: f.id, evidence_backed: Boolean(f.min_sample_met), recommendation_ar: String(f.actionable_recommendation_ar || '').slice(0, 160),
  }));
  const roleSkills = (roleSkillsRes?.results || []).map((s) => ({
    id: s.id, key: s.skill_key, title_ar: String(s.title_ar || '').slice(0, 100), status: s.status,
  }));
  const discoveries = (roleDiscsRes?.results || []).map((d) => ({
    id: d.id, by: d.discovered_by_agent_id, observation_ar: String(d.observation_ar || '').slice(0, 140),
  }));

  // Relevance-driven cross-layer signal routing (never forces every tool into every employee!)
  const wantsRadar = ['AGT-01', 'AGT-02', 'AGT-04', 'AGT-13', 'AGT-15'].includes(employeeId);
  const wantsShortsAndComments = ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-07', 'AGT-08', 'AGT-12', 'AGT-13', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsPsychology = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-12', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsExperiments = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-11', 'AGT-13', 'AGT-16'].includes(employeeId);
  const wantsSynapse = ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-11', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsForgeAndGaps = ['AGT-01', 'AGT-10', 'AGT-11', 'AGT-14', 'AGT-15'].includes(employeeId);
  const wantsCreativeProposals = ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsMarwanMarketBrief = ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-08', 'AGT-13', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsSeoSignals = ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-08'].includes(employeeId);

  const craftBrief = getEmployeeCraftBrief(employeeId, { maxChars: 850 });
  const [marwanMarketBrief, salmaSelfAuditBrief, khalidRetroBrief, liveSeoProbe] = await Promise.all([
    wantsMarwanMarketBrief ? loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 1120 }).catch(() => null) : Promise.resolve(null),
    wantsMarwanMarketBrief ? loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 600 }).catch(() => null) : Promise.resolve(null),
    wantsMarwanMarketBrief ? loadLatestKhalidRetrospectiveBrief(db, { channelId, maxChars: 600 }).catch(() => null) : Promise.resolve(null),
    (wantsSeoSignals && ['AGT-01', 'AGT-08'].includes(employeeId) && env?.P2MEDIA_RUNTIME_ENV === 'production')
      ? Promise.race([
          researchLiveTagsAndHashtags(env, {
            topicAr: shared?.tomorrow_focus_from_eod || 'خواطر إنسانية طمأنينة راحة نفسية',
            channel: { id: channelId, name: channelId === 'tamanina_space' ? 'مساحة طمأنينة' : channelId },
            format: 'short',
            skipAiSeo: true,
          }).catch(() => null),
          new Promise((resolve) => setTimeout(() => resolve(null), 2200)),
        ])
      : Promise.resolve(null),
  ]);
  const competitorAndYoutubeSeoSignals = wantsSeoSignals
    ? buildCompetitorSeoDigest(marwanMarketBrief?.items || [], {
        liveAutocomplete: liveSeoProbe?.live_autocomplete_samples || liveSeoProbe?.youtube_tags || [],
      })
    : null;
  const relevantRadar = wantsRadar ? (shared?.institutional_radar_signals || []).slice(0, employeeId === 'AGT-01' ? 4 : 3) : [];
  const relevantShorts = wantsShortsAndComments ? (shared?.shorts_intelligence_rows || []).slice(0, 4) : [];
  const relevantComments = wantsShortsAndComments ? (shared?.recent_audience_comments || []).slice(0, 4) : [];
  const relevantPsych = wantsPsychology ? (shared?.agt16_psychology_brief || null) : null;
  const relevantExperiments = wantsExperiments ? (shared?.eligible_scientific_experiments || []).slice(0, 2) : [];
  const relevantSynapse = wantsSynapse ? (shared?.validated_synapse_knowledge || []).slice(0, 3) : [];
  const relevantForgeAndGaps = wantsForgeAndGaps ? (shared?.active_tool_gaps_and_forge || null) : null;
  const relevantCreativeProposals = wantsCreativeProposals ? (shared?.recent_creative_proposals || []).slice(0, 2) : [];

  const archDigest = buildCompactArchitectureDigest(env);
  const retrievedIds = [
    `arch:${ARCHITECTURE_KNOWLEDGE_ID}`,
    ...(marwanMarketBrief?.signal_ids || []).map((id) => `radar:${id}`),
    ...(salmaSelfAuditBrief?.signal_ids || []).map((id) => `radar:${id}`),
    ...(khalidRetroBrief?.signal_ids || []).map((id) => `radar:${id}`),
    ...roleMemories.map((m) => `mem:${m.id}`),
    ...roleDecisions.map((d) => `dec:${d.id}`),
    ...roleSalma.map((f) => `salma:${f.id}`),
    ...discoveries.map((d) => `disc:${d.id}`),
    ...relevantRadar.map((r) => `radar:${r.id}`),
    ...relevantExperiments.map((e) => `exp:${e.id}`),
    ...relevantSynapse.map((s) => `syn:${s.id}`),
    ...relevantCreativeProposals.map((c) => `cre:${c.id}`),
    ...(relevantForgeAndGaps?.tool_gaps || []).map((g) => `gap:${g.id}`),
    ...(relevantPsych ? [`psych:AGT-16:s${relevantPsych.shorts_sample_size}:c${relevantPsych.comments_sample_size}`] : []),
  ];
  const appliedSkillIds = roleSkills.map((s) => s.id);

  return {
    employee_id: employeeId,
    role_focus: ROLE_FOCUS_MAP[employeeId] || ['operations'],
    craft_persona_and_books: craftBrief,
    marwan_viral_market_brief: marwanMarketBrief,
    competitor_and_youtube_seo_signals: competitorAndYoutubeSeoSignals,
    salma_channel_self_audit_brief: salmaSelfAuditBrief,
    khalid_channel_retro_brief: khalidRetroBrief,
    architecture_knowledge: archDigest,
    shared_channel_snapshot: shared ? {
      subscribers: shared.subscribers?.value ?? null,
      views_28d: shared.views_28d?.value ?? null,
      avg_pct_viewed: shared.avg_pct_viewed?.value ?? null,
      official_ctr_pct: shared.official_ctr?.value ?? null,
      ctr_status: shared.official_ctr?.status || 'PENDING_DATA',
      freshness_status: shared.telemetry_freshness?.status || 'UNAVAILABLE',
      recent_titles_do_not_repeat: (shared.recent_titles_do_not_repeat || []).slice(0, 6),
      tomorrow_focus: shared.tomorrow_focus_from_eod || null,
    } : null,
    individual_memories: roleMemories,
    previous_decisions: roleDecisions,
    salma_role_guidance: roleSalma,
    acquired_skills: roleSkills,
    recent_discoveries: discoveries,
    institutional_radar_signals: relevantRadar,
    shorts_intelligence_rows: relevantShorts,
    recent_audience_comments: relevantComments,
    agt16_psychology_brief: relevantPsych,
    eligible_scientific_experiments: relevantExperiments,
    validated_synapse_knowledge: relevantSynapse,
    active_tool_gaps_and_forge: relevantForgeAndGaps,
    recent_creative_proposals: relevantCreativeProposals,
    retrieved_knowledge_ids: retrievedIds,
    applied_skill_ids: appliedSkillIds,
    _shared_raw: shared || null,
  };
}

/**
 * Phase 3 & FD-03 — Genuine Autonomous Workday Release Adjudication (Zero Hardcoded `approval=true`!):
 * Evaluates Karim's workday review (`decision_ar`), specialist deliverables (`AGT-07`, `AGT-11`, `AGT-14`),
 * and catalogue title uniqueness to determine whether employees approved or rejected Studio release.
 */
export function evaluateAutonomousWorkdayReleaseDecision({
  slot = 'primary',
  proposedTopicAr = '',
  replacement = false,
  workdayJson = {},
  completedTasks = [],
  allWorkdayTasks = [],
  recentTitles = [],
} = {}) {
  const norm = (s) => String(s || '')
    .normalize('NFKC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const normTopic = norm(proposedTopicAr);
  if (!replacement && normTopic && recentTitles.some((t) => norm(t) === normTopic)) {
    return {
      decision: 'REJECT',
      decided_by: 'AGT-01+AGT-11',
      code: 'DUPLICATE_RECENT_TOPIC_REJECTED',
      reason_ar: `تم رفض الموضوع تلقائياً لتطابقه التام مع حلقة سابقة في الكتالوج («${proposedTopicAr.slice(0, 70)}»).`,
    };
  }

  // Inspect Karim's review artifact (`job.review === true`), mandatory review/gate roles (`AGT-07`, `AGT-11`, `AGT-01`),
  // and failed/unverified mandatory review tasks — episode release MUST NEVER bypass a failed, unverified, or rejecting gate.
  const explicitBlockRe = /(?:REJECT_STUDIO_RELEASE|HOLD_STUDIO_RELEASE|أرفض تحرير الحلقة|يُمنع تحرير هذه الحلقة|مخالفة شرعية صريحة|حديث موضوع|حديث مكذوب|رفض نهائي|لا إنتاج ولا نشر|لا انتاج ولا نشر|مرفوض للاعتماد|غير قابل للاعتماد|لا يصلح للنشر|رفض البوابة|تأجيل الإنتاج|تاجيل الانتاج|إيقاف النشر|ايقاف النشر)/i;
  const globalHoldRe = /(?:REJECT_STUDIO_RELEASE|HOLD_STUDIO_RELEASE)/i;
  const MANDATORY_REVIEW_ROLES = new Set(['AGT-11', 'AGT-07', 'AGT-01']);
  const otherSlot = slot === 'primary' ? 'secondary' : 'primary';

  const allEntries = [
    ...(Array.isArray(workdayJson?.history) ? workdayJson.history : []),
    ...(workdayJson?.job && (workdayJson?.artifact || workdayJson?.worker_failure)
      ? [{ job: workdayJson.job, artifact: workdayJson.artifact, worker_failure: workdayJson.worker_failure }]
      : []),
  ];

  // Collect the latest structured per-slot CEO adjudication (`slot_decisions`) so rejecting ONE slot (e.g. secondary Sharia reject)
  // never cross-poisons an explicitly approved sibling slot (`primary: "APPROVE_SLOT"`) or blocks a fresh `replacement` topic rewrite.
  let latestStructuredReview = null;
  for (let idx = 0; idx < allEntries.length; idx += 1) {
    const entry = allEntries[idx];
    if (entry?.worker_failure || !entry?.job?.review) continue;
    const parsedRev = extractJsonSafe(String(entry?.artifact?.text_ar || ''));
    if (parsedRev?.slot_decisions && typeof parsedRev.slot_decisions === 'object') {
      latestStructuredReview = {
        ordinal: Number(entry?.job?.ordinal || idx + 1),
        slot_decisions: parsedRev.slot_decisions,
        approve_studio_release: parsedRev.approve_studio_release,
        day_decision: parsedRev.day_decision,
      };
    }
  }
  for (const t of completedTasks) {
    const role = t?.data?.owner_role_id || t?.data?.artifact?.employee_id || '';
    if (role !== 'AGT-01') continue;
    const parsedRev = extractJsonSafe(String(t?.data?.artifact?.text_ar || ''));
    if (parsedRev?.slot_decisions && typeof parsedRev.slot_decisions === 'object') {
      const ord = Number(t?.data?.ordinal || 0);
      if (!latestStructuredReview || ord >= latestStructuredReview.ordinal) {
        latestStructuredReview = {
          ordinal: ord,
          slot_decisions: parsedRev.slot_decisions,
          approve_studio_release: parsedRev.approve_studio_release,
          day_decision: parsedRev.day_decision,
        };
      }
    }
  }
  const slotExplicitlyApprovedWithSiblingRejected = Boolean(
    latestStructuredReview
    && latestStructuredReview.approve_studio_release !== false
    && latestStructuredReview.day_decision !== 'HOLD_DAY'
    && latestStructuredReview.slot_decisions?.[slot] === 'APPROVE_SLOT'
    && ['REJECT_IDEA', 'REJECT'].includes(latestStructuredReview.slot_decisions?.[otherSlot])
  );

  // Track the highest verified passing ordinal per mandatory reviewer so a later verified review can supersede an earlier retry,
  // while an unrecovered FAILED/OUTCOME_UNVERIFIED mandatory review ALWAYS blocks release.
  const latestPassedOrdinalByRole = new Map();
  const failedMandatoryReviews = [];

  for (let idx = 0; idx < allEntries.length; idx += 1) {
    const entry = allEntries[idx];
    const role = entry?.job?.owner_role_id || entry?.artifact?.employee_id || '';
    const ord = Number(entry?.job?.ordinal || idx + 1);
    if (entry?.worker_failure) {
      if (MANDATORY_REVIEW_ROLES.has(role)) {
        failedMandatoryReviews.push({
          role,
          ordinal: ord,
          task_id: entry?.job?.task_id || null,
          status: entry.worker_failure.outcome_unverified ? 'OUTCOME_UNVERIFIED' : (entry.worker_failure.status || 'FAILED'),
        });
      }
      continue;
    }
    const txt = String(entry?.artifact?.text_ar || '');
    const entryVerdict = MANDATORY_REVIEW_ROLES.has(role)
      ? classifyWorkdayVerdictSignal(txt, { role, slot, isReview: Boolean(entry?.job?.review) })
      : null;
    const entrySlot = entry?.job?.slot || entryVerdict?.parsed?.slot || null;
    if (entry?.job?.review) {
      const parsedRev = extractJsonSafe(txt);
      const revText = String(parsedRev?.decision_ar || txt);
      const hasGlobalHold = parsedRev?.approve_studio_release === false
        || parsedRev?.day_decision === 'HOLD_DAY'
        || entryVerdict?.isGlobalHold === true
        || entryVerdict?.action === 'HOLD_DAY'
        || globalHoldRe.test(revText);
      const hasStructuredSlotDecisions = Boolean(parsedRev?.slot_decisions && typeof parsedRev.slot_decisions === 'object');
      const thisSlotDecision = hasStructuredSlotDecisions ? parsedRev.slot_decisions[slot] : null;
      const slotHeldOrRejected = hasStructuredSlotDecisions
        ? (['HOLD_DAY', 'HOLD_FOR_PRODUCTION_RELEASE', 'HARD_HOLD'].includes(thisSlotDecision)
            || entryVerdict?.action === 'HARD_HOLD'
            || (!replacement && ['REJECT_IDEA', 'REJECT'].includes(thisSlotDecision)))
        : (entryVerdict?.action === 'HARD_HOLD'
            || (!replacement && (entryVerdict?.action === 'REJECT_IDEA' || explicitBlockRe.test(revText))));
      if (hasGlobalHold || slotHeldOrRejected) {
        return {
          decision: 'REJECT',
          decided_by: 'AGT-01',
          code: 'CEO_ADJUDICATION_HELD_RELEASE',
          reason_ar: revText.slice(0, 220),
        };
      }
    }
    if ((role === 'AGT-07' || role === 'AGT-11') && (explicitBlockRe.test(txt) || ['HARD_HOLD', 'HOLD_DAY', 'REJECT_IDEA'].includes(entryVerdict?.action))) {
      const scopedToOtherSlot = Boolean(entrySlot && entrySlot !== slot);
      const isHardGateHold = entryVerdict?.action === 'HARD_HOLD' || entryVerdict?.action === 'HOLD_DAY' || entryVerdict?.isGlobalHold === true;
      const supersededSiblingRejection = !entrySlot && !isHardGateHold && slotExplicitlyApprovedWithSiblingRejected && ord < latestStructuredReview.ordinal;
      if ((isHardGateHold || !replacement) && !scopedToOtherSlot && !supersededSiblingRejection) {
        return {
          decision: 'REJECT',
          decided_by: role,
          code: 'SPECIALIST_COMPLIANCE_VETO',
          reason_ar: txt.slice(0, 220),
        };
      }
    }
    if (MANDATORY_REVIEW_ROLES.has(role) && txt.trim()) {
      latestPassedOrdinalByRole.set(role, Math.max(latestPassedOrdinalByRole.get(role) || 0, ord));
    }
  }

  for (const t of completedTasks) {
    const role = t?.data?.owner_role_id || t?.data?.artifact?.employee_id || '';
    const txt = String(t?.data?.artifact?.text_ar || '');
    const ord = Number(t?.data?.ordinal || 0);
    const taskVerdict = MANDATORY_REVIEW_ROLES.has(role)
      ? classifyWorkdayVerdictSignal(txt, { role, slot, isReview: Boolean(t?.data?.review) })
      : null;
    const taskSlot = t?.data?.slot || taskVerdict?.parsed?.slot || null;
    if ((role === 'AGT-07' || role === 'AGT-11' || role === 'AGT-01') && (explicitBlockRe.test(txt) || ['HARD_HOLD', 'HOLD_DAY', 'REJECT_IDEA'].includes(taskVerdict?.action))) {
      const parsedTask = role === 'AGT-01' ? extractJsonSafe(txt) : null;
      const isGlobalHold = parsedTask?.approve_studio_release === false
        || parsedTask?.day_decision === 'HOLD_DAY'
        || taskVerdict?.isGlobalHold === true
        || taskVerdict?.action === 'HOLD_DAY'
        || globalHoldRe.test(String(parsedTask?.decision_ar || txt));
      if (isGlobalHold) {
        return {
          decision: 'REJECT',
          decided_by: role,
          code: 'WORKDAY_TASK_COMPLIANCE_VETO',
          reason_ar: txt.slice(0, 220),
        };
      }
      const isHardGateHold = taskVerdict?.action === 'HARD_HOLD';
      const structuredApprovedThisSlot = Boolean(
        role === 'AGT-01'
        && parsedTask?.slot_decisions
        && !isHardGateHold
        && (parsedTask.slot_decisions[slot] === 'APPROVE_SLOT'
          || (replacement && ['REJECT_IDEA', 'REJECT'].includes(parsedTask.slot_decisions[slot])))
      );
      const scopedToOtherSlot = Boolean(taskSlot && taskSlot !== slot);
      const supersededSiblingRejection = !taskSlot
        && !isHardGateHold
        && slotExplicitlyApprovedWithSiblingRejected
        && ord > 0 && ord < latestStructuredReview.ordinal;
      if ((isHardGateHold || !replacement) && !scopedToOtherSlot && !structuredApprovedThisSlot && !supersededSiblingRejection) {
        return {
          decision: 'REJECT',
          decided_by: role,
          code: 'WORKDAY_TASK_COMPLIANCE_VETO',
          reason_ar: txt.slice(0, 220),
        };
      }
    }
    if (MANDATORY_REVIEW_ROLES.has(role) && txt.trim() && ord > 0) {
      latestPassedOrdinalByRole.set(role, Math.max(latestPassedOrdinalByRole.get(role) || 0, ord));
    }
  }

  // Also check DB-level FAILED / OUTCOME_UNVERIFIED tasks on mandatory reviewers (covers cases where history was trimmed or external task failed)
  for (const t of (Array.isArray(allWorkdayTasks) ? allWorkdayTasks : [])) {
    const st = String(t?.status || '').toUpperCase();
    if (st !== 'FAILED' && st !== 'OUTCOME_UNVERIFIED') continue;
    const data = t?.data || (typeof t?.checkpoint_json === 'string' ? (extractJsonSafe(t.checkpoint_json) || {}) : {});
    const role = String(data?.owner_role_id || t?.owner_role_id || '').trim();
    const ord = Number(data?.ordinal || 0);
    if (MANDATORY_REVIEW_ROLES.has(role)) {
      failedMandatoryReviews.push({
        role,
        ordinal: ord,
        task_id: t?.id || data?.task_id || null,
        status: st,
        error_msg: t?.error_msg || '',
      });
    }
  }

  const unresolvedMandatory = failedMandatoryReviews.filter((f) => {
    const passedOrd = latestPassedOrdinalByRole.get(f.role) || 0;
    return passedOrd <= f.ordinal;
  });
  if (unresolvedMandatory.length > 0) {
    const first = unresolvedMandatory[0];
    return {
      decision: 'REJECT',
      decided_by: first.role,
      code: 'MANDATORY_REVIEW_FAILED_OR_UNVERIFIED',
      failed_mandatory_reviews: unresolvedMandatory,
      reason_ar: `يُمنع تحرير الحلقة قبل إغلاق المراجعة الإلزامية غير المكتملة/الفاشلة (${first.role}${first.task_id ? ` · ${first.task_id}` : ''} · ${first.status}).`,
    };
  }

  return {
    decision: 'APPROVE',
    decided_by: 'AGT-01+AGT-07+AGT-11',
    code: 'WORKDAY_DELIBERATION_ELIGIBLE_FOR_SCRIPT_GATE',
    reason_ar: `اكتملت مداولات الفريق للخانة (${slot}) بدون اعتراض شرعي أو مراجعة إلزامية فاشلة أو تكرار في الكتالوج؛ تنتقل لمراجعة النص النهائي.`,
  };
}

/**
 * Phase 5 & Stage 22 — Rate-limited, deduplicated proactive escalation outbox.
 * Never blocks operations if the Founder is offline for 30 days!
 * P0 Executive Autonomy Fix: honors live D1 omega_control_state (omega_enabled=1 && !kill_switch_active)
 * so genuine unsolicited alerts are not silently dropped by missing legacy env flags.
 */

export async function validateAndRecoverInstitutionalSynthesis(env, {
  body = '',
  channelId = 'tamanina_space',
  isChannelPaused = false,
  employeeId = 'AGT-10',
  userText = '',
  executedTools = [],
  completedSubtasks = [],
  createdTaskIds = [],
  correlationId = null,
  maxRetries = 2,
  deadlineMs = null,
  invokeRegenerate = null,
  onStageCheckpoint = null,
  checkAlreadyDelivered = null,
} = {}) {
  const {
    recoverBlockedExecutiveSynthesis,
    validateGroundedExecutiveReply,
  } = await import("../../_omega-synthesis-recovery.js");
  const {
    EXECUTIVE_TOOL_REGISTRY,
    executeAuthorizedExecutiveTool,
  } = await import("../../_omega-executive-tools.js");
  const readOnlyTools = new Set(
    Object.entries(EXECUTIVE_TOOL_REGISTRY)
      .filter(([, meta]) => meta?.mode === 'read_live')
      .map(([name]) => name)
  );
  const { CANONICAL_AGENT_BY_ID: canonicalMap } = await import("../../_creator-core.js");
  const allIds = Object.keys(canonicalMap || {});
  const initialValidation = validateGroundedExecutiveReply({
    body,
    channelId,
    isChannelPaused,
    specialistId: employeeId,
    allEmployeeIds: allIds,
    executedTools,
    completedSubtasks,
    createdTaskIds,
    userText,
  });
  if (initialValidation.ok) {
    return { recovered: true, mode: 'ALREADY_VALID', reply: String(body || '').trim(), attempts: 0 };
  }
  return recoverBlockedExecutiveSynthesis({
    initialValidation,
    initialBody: body,
    channelId,
    isChannelPaused,
    specialistId: employeeId,
    allEmployeeIds: allIds,
    userText,
    executedTools,
    completedSubtasks,
    createdTaskIds,
    allowedReadTools: readOnlyTools,
    maxRetries,
    deadlineMs,
    onStageCheckpoint,
    checkAlreadyDelivered,
    retrieveEvidenceTool: env?.DB
      ? (toolName) => executeAuthorizedExecutiveTool(env.DB, env, {
          toolName,
          args: {},
          channelId,
          employeeId,
          correlationId: correlationId || createCorrelationId('OMG-INST-REC'),
          founderAuthorized: true,
          isChannelPaused,
        })
      : null,
    invokeRegenerate,
  });
}

