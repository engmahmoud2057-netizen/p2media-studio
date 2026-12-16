/**
 * P2Media OMEGA 11 — 30-Day Zero-Founder-Intervention Institutional Autonomy Engine ($0.00)
 * =========================================================================================
 * Enables the institution to manage its own authorized daily operations across all 24
 * lifecycle stages without requiring the Founder to remember, initiate, supervise, or
 * repair routine work, while strictly preserving:
 *   - Category A Founder authorities (release authorization, channel scope, GENESIS freeze)
 *   - Category B safety/religious/financial/privacy guards ($0.00 spend, 2500+1000 reserves,
 *     verified Quran API + human reciter, zero music, zero creatures, paused zozo_crew)
 *   - Category F scientific honesty (never claiming causal improvement without Arena proof)
 */

import {
  cairoNow,
  detectCrossChannelContamination,
  extractJsonSafe,
  fetchLiveArabicTrends,
} from './_creator-core.js';
import { hydrateEnvConfig } from './_omega-env-config.js';
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from './_omega-foundation.js';
import { ARCHITECTURE_KNOWLEDGE_ID, buildCompactArchitectureDigest } from './_omega-architecture-registry.js';
import {
  runAutonomousCuriosityScan,
  sanitizeUntrustedExternalText,
} from './_omega-collective-brain.js';
import { scanFutureRadarSignals } from './_omega-creative-evolution.js';
import { preregisterScientificExperiment } from './_omega-artificial-scientist.js';
import { getOmegaActivationState } from './_omega-live-orchestrator.js';
import { dispatchProactiveExecutiveDigest } from './_omega-telegram-executive.js';
import { sendPrivateFounderAcceptanceReport } from './_omega-telegram-acceptance-report.js';
import {
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
} from './_omega-dual-intelligence.js';
import { maybeDispatchUnattendedArenaRecovery } from './_omega-arena-recovery.js';
import {
  collectOfficialShortsIntelligence,
  computeImpressionWeightedCtr,
  computeOptimalPublishSchedule,
  ensureAudienceIntelligenceTables,
  loadLatestSalmaFeedbackForAgents,
  runSalmaAudienceLearningEngine,
  syncYouTubeReportingJobsAndReports,
} from './_audience-intelligence.js';
import {
  ensureAutonomousCompanyTables,
  loadIndividualEmployeeMemories,
  recordEmployeeDecision,
} from './_autonomous-company.js';
import { syncLiveYouTubeChannelStats } from './api/channels.js';
import { reconcileStudioYouTubePublications } from './_studio-atomic-claim.js';
import { queueVerifiedFounderPublicWorkday } from './_omega-public-workday.js';

/**
 * Phase 4 — Distinguishes FRESH, STALE, CRITICAL_STALE, and UNAVAILABLE timestamps
 * without ever conflating missing/delayed telemetry with numeric zero.
 */
export function computeFreshnessClassification(updatedAt, {
  nowMs = Date.now(),
  freshHours = 6,
  staleMaxHours = 48,
} = {}) {
  if (!updatedAt || typeof updatedAt !== 'string' || !updatedAt.trim()) {
    return { status: 'UNAVAILABLE', age_hours: null, is_fresh: false, is_stale: true };
  }
  const raw = updatedAt.trim();
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw : `${raw.replace(' ', 'T')}+02:00`;
  const parsedMs = Date.parse(normalized);
  if (!Number.isFinite(parsedMs)) {
    return { status: 'UNAVAILABLE', age_hours: null, is_fresh: false, is_stale: true };
  }
  const ageHours = Number(Math.max(0, (nowMs - parsedMs) / 3600000).toFixed(2));
  if (ageHours <= freshHours) {
    return { status: 'FRESH', age_hours: ageHours, is_fresh: true, is_stale: false };
  }
  if (ageHours <= staleMaxHours) {
    return { status: 'STALE', age_hours: ageHours, is_fresh: false, is_stale: true };
  }
  return { status: 'CRITICAL_STALE', age_hours: ageHours, is_fresh: false, is_stale: true };
}

export function classifyMetricValue(value, { pendingIfNull = true } = {}) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) {
    return { status: pendingIfNull ? 'PENDING_DATA' : 'UNAVAILABLE', value: null };
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return { status: 'UNAVAILABLE', value: null };
  }
  return { status: num === 0 ? 'ZERO' : 'MEASURED', value: num };
}

/**
 * Phase 4 & FD-01 / FD-08 — Deterministic ($0.00, 0 LLM calls) operational freshness sync:
 *   1. Syncs YouTube Data v3 + YouTube Analytics v2 + viewer comments when age > maxAgeMinutes.
 *   2. Syncs YouTube Reporting API Reach/CTR CSVs (preserving PENDING_DATA vs 0%).
 *   3. Collects per-Short official retention/traffic intelligence (`yt_shorts_intelligence`).
 *   4. Runs Salma's deterministic 24h/72h/7d/30d audience learning & publish schedule optimizer.
 *   5. Reconciles scheduled YouTube uploads (`youtube_upload_scheduled` -> `published_youtube_verified`).
 *   6. Runs once-daily autonomous curiosity & Future Radar scan from real synced telemetry
 *      and preregisters a bounded shadow experiment ONLY when a genuine measurable anomaly exists.
 */
export async function syncAutonomousOperationalFreshness(rawEnv, {
  channelId = 'tamanina_space',
  force = false,
  maxAgeMinutes = 180,
  runCuriosityAndExperiments = true,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', llm_calls: 0, cost_usd: 0 };

  const [ctrl, chBefore] = await Promise.all([
    getOmegaControlState(db).catch(() => null),
    db.prepare(
      'SELECT id, name, youtube_channel_id, auto_pilot_enabled, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?'
    ).bind(channelId).first().catch(() => null),
  ]);

  if (ctrl?.kill_switch_active) {
    return { ok: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE', llm_calls: 0, cost_usd: 0 };
  }
  if (!chBefore || channelId === 'zozo_crew' || Number(chBefore.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'CHANNEL_PAUSED_OR_INACTIVE', channel_id: channelId, llm_calls: 0, cost_usd: 0 };
  }

  await ensureAudienceIntelligenceTables(db).catch(() => {});
  const freshnessBefore = computeFreshnessClassification(chBefore.updated_at, {
    freshHours: Number((maxAgeMinutes / 60).toFixed(2)),
  });

  let ytSync = null;
  let reportingSync = null;
  let shortsSync = null;
  let salmaSync = null;
  let pubReconcile = null;

  const shouldSyncExternal = force || !freshnessBefore.is_fresh;
  if (shouldSyncExternal) {
    [ytSync, reportingSync, shortsSync, pubReconcile] = await Promise.all([
      syncLiveYouTubeChannelStats(env, channelId).catch((e) => ({ ok: false, synced: false, error: String(e?.message || e).slice(0, 120) })),
      syncYouTubeReportingJobsAndReports(env, { channelId, maxDownloadsPerRun: 2 }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) })),
      collectOfficialShortsIntelligence(env, { channelId, lookbackDays: 28 }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) })),
      reconcileStudioYouTubePublications(env, { channelId }).catch(() => null),
    ]);
    salmaSync = await runSalmaAudienceLearningEngine(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));
  } else {
    pubReconcile = await reconcileStudioYouTubePublications(env, { channelId }).catch(() => null);
  }

  // Once-daily autonomous curiosity scan, Future Radar, and optional shadow experiment preregistration (0 LLM calls)
  let curiosityOutcome = null;
  const cairo = cairoNow();
  if (runCuriosityAndExperiments && (ytSync?.synced || !shouldSyncExternal)) {
    const curKey = `autonomous-curiosity-scan:${channelId}:${cairo.date}`;
    const nowIso = new Date().toISOString();
    const curClaim = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'autonomous_daily_curiosity', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
    ).bind(curKey, channelId, createCorrelationId('OMG-CUR'), nowIso, nowIso).run().catch(() => null);

    if (curClaim?.success === true && Number(curClaim?.meta?.changes) === 1) {
      const chSnap = await db.prepare(
        'SELECT subscribers, views_28d, avg_pct_viewed, ctr_percent FROM creator_channels WHERE id = ?'
      ).bind(channelId).first().catch(() => chBefore);
      const corr = createCorrelationId('OMG-CUR-DAY');
      const [curScan, radarScan] = await Promise.all([
        runAutonomousCuriosityScan(db, {
          env: { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true' },
          channelId,
          actorEmployeeId: 'AGT-03',
          correlationId: corr,
          analyticsSnapshot: {
            avg_pct_viewed: ytSync?.analytics_28d?.avg_pct_viewed ?? chSnap?.avg_pct_viewed,
            top_videos: Array.isArray(ytSync?.top_videos) ? ytSync.top_videos : [],
          },
          recentComments: Array.isArray(ytSync?.recent_comments) ? ytSync.recent_comments : [],
        }).catch(() => ({ discoveries: [] })),
        scanFutureRadarSignals(db, { channelId, correlationId: corr }).catch(() => null),
      ]);

      const discoveries = Array.isArray(curScan?.discoveries) ? curScan.discoveries : [];
      let preregisteredExpId = null;
      // Only preregister a shadow experiment if a real discovery emerged today (never manufacture daily experiments!)
      if (discoveries.length > 0 && Number.isFinite(Number(chSnap?.avg_pct_viewed)) && Number(chSnap.avg_pct_viewed) > 0 && Number(chSnap.avg_pct_viewed) < 68) {
        const topDisc = discoveries[0];
        const expRes = await preregisterScientificExperiment(db, {
          env: { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' },
          channelId,
          proposerAgentId: 'AGT-03',
          questionAr: `هل معالجة الملاحظة المرصودة (${String(topDisc.observation_ar || '').slice(0, 80)}) ترفع متوسط الاحتفاظ فوق ${chSnap.avg_pct_viewed}%؟`,
          hypothesisAr: String(topDisc.prediction_ar || 'تحسين افتتاحية أول ثانيتين يرفع الاحتفاظ المقاس في نافذة 72 ساعة.').slice(0, 220),
          baselineSpec: { avg_pct_viewed_baseline: Number(chSnap.avg_pct_viewed), source_discovery_id: topDisc.id },
          challengerSpec: { hook_intervention: 'direct_emotional_question_first_2s', target_lift_pp: 5 },
          successCriteria: { metric_name: 'avg_pct_viewed', min_delta: 3.0, min_samples_per_arm: 3 },
          shadowMode: true,
          correlationId: corr,
        }).catch(() => null);
        preregisteredExpId = expRes?.experiment?.id || expRes?.id || null;
      }

      curiosityOutcome = {
        discoveries_count: discoveries.length,
        discovery_ids: discoveries.map((d) => d.id).filter(Boolean),
        preregistered_experiment_id: preregisteredExpId,
        radar_scanned: Boolean(radarScan),
      };
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ?`
      ).bind(JSON.stringify(curiosityOutcome), new Date().toISOString(), curKey).run().catch(() => {});
    }
  }

  const chAfter = await db.prepare(
    'SELECT id, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?'
  ).bind(channelId).first().catch(() => chBefore);
  const freshnessAfter = computeFreshnessClassification(chAfter?.updated_at);

  return {
    ok: true,
    status: shouldSyncExternal ? (ytSync?.synced ? 'SYNCED_FRESH' : 'SYNC_ATTEMPTED_PARTIAL') : 'FRESH_CACHED',
    channel_id: channelId,
    freshness_before: freshnessBefore,
    freshness_after: freshnessAfter,
    youtube_synced: Boolean(ytSync?.synced),
    reporting_synced: Boolean(reportingSync?.ok),
    shorts_intel_synced: Boolean(shortsSync?.ok),
    salma_learning_ran: Boolean(salmaSync?.ok),
    publications_reconciled: pubReconcile?.verified?.length || 0,
    curiosity: curiosityOutcome,
    llm_calls: 0,
    cost_usd: 0,
  };
}

/**
 * Phase 4 & FD-02 — Builds verified, cross-channel-safe operational context for autonomous decisions
 * while explicitly labeling PENDING_DATA, STALE, and ZERO metrics.
 */
export async function buildVerifiedOperationalContextForDecisions(db, env, {
  channelId = 'tamanina_space',
  includeLiveTrends = false,
} = {}) {
  if (!db) return null;
  const [ch, recentEpsRes, reachRes, salmaFindings, indivMems, tomorrowPlanRow, discRes] = await Promise.all([
    db.prepare(
      'SELECT id, name, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?'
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
    loadLatestSalmaFeedbackForAgents(db, { channelId, agentIds: ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-15'] }).catch(() => []),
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
    egypt_trending_titles_sanitized: trendsSample,
  };
}

/**
 * Phase 07 — Intelligent Council (Shared Common Context + Compact Role-Specific Retrieval for All 15 Employees):
 * Deduplicates shared channel analytics/CTR/retention/trends while retrieving each employee's own
 * individual lessons, acquired skills, prior decisions, and role-relevant discoveries/constraints.
 */
const ROLE_FOCUS_MAP = Object.freeze({
  'AGT-01': ['executive_strategy', 'portfolio', 'approvals'],
  'AGT-02': ['trends', 'topics', 'discovery'],
  'AGT-03': ['analytics', 'retention', 'ctr', 'audience'],
  'AGT-04': ['script', 'hooks', 'storytelling'],
  'AGT-05': ['visual_art', 'thumbnails', 'contrast'],
  'AGT-06': ['voice', 'narration', 'pacing'],
  'AGT-07': ['sharia', 'quran_accuracy', 'compliance'],
  'AGT-08': ['seo', 'titles', 'metadata', 'publish_timing'],
  'AGT-09': ['publishing', 'readback', 'distribution'],
  'AGT-10': ['operations', 'memory', 'accountability', 'eod'],
  'AGT-11': ['qa', 'gates', 'verification', 'remediation'],
  'AGT-12': ['community', 'comments', 'audience_requests'],
  'AGT-13': ['competitors', 'outliers', 'growth'],
  'AGT-14': ['policy', 'ypp', 'monetization', 'safety'],
  'AGT-15': ['motion', 'rendering', 'visual_engineering'],
});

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
        ORDER BY created_at DESC LIMIT 4`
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

  const archDigest = buildCompactArchitectureDigest(env);
  const retrievedIds = [
    `arch:${ARCHITECTURE_KNOWLEDGE_ID}`,
    ...roleMemories.map((m) => `mem:${m.id}`),
    ...roleDecisions.map((d) => `dec:${d.id}`),
    ...roleSalma.map((f) => `salma:${f.id}`),
    ...discoveries.map((d) => `disc:${d.id}`),
  ];
  const appliedSkillIds = roleSkills.map((s) => s.id);

  return {
    employee_id: employeeId,
    role_focus: ROLE_FOCUS_MAP[employeeId] || ['operations'],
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
  workdayJson = {},
  completedTasks = [],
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
  if (normTopic && recentTitles.some((t) => norm(t) === normTopic)) {
    return {
      decision: 'REJECT',
      decided_by: 'AGT-01+AGT-11',
      code: 'DUPLICATE_RECENT_TOPIC_REJECTED',
      reason_ar: `تم رفض الموضوع تلقائياً لتطابقه التام مع حلقة سابقة في الكتالوج («${proposedTopicAr.slice(0, 70)}»).`,
    };
  }

  // Inspect Karim's review artifact (`job.review === true`) and compliance tasks (`AGT-07`, `AGT-11`)
  const explicitBlockRe = /(?:REJECT_STUDIO_RELEASE|HOLD_STUDIO_RELEASE|أرفض تحرير الحلقة|يُمنع تحرير هذه الحلقة|مخالفة شرعية صريحة|حديث موضوع|حديث مكذوب)/i;
  const allEntries = [
    ...(Array.isArray(workdayJson?.history) ? workdayJson.history : []),
    ...(workdayJson?.job && workdayJson?.artifact ? [{ job: workdayJson.job, artifact: workdayJson.artifact }] : []),
  ];

  for (const entry of allEntries) {
    const role = entry?.job?.owner_role_id || entry?.artifact?.employee_id || '';
    const txt = String(entry?.artifact?.text_ar || '');
    if (entry?.job?.review) {
      const parsedRev = extractJsonSafe(txt);
      if (parsedRev?.approve_studio_release === false || explicitBlockRe.test(String(parsedRev?.decision_ar || txt))) {
        return {
          decision: 'REJECT',
          decided_by: 'AGT-01',
          code: 'CEO_ADJUDICATION_HELD_RELEASE',
          reason_ar: String(parsedRev?.decision_ar || txt).slice(0, 220),
        };
      }
    }
    if ((role === 'AGT-07' || role === 'AGT-11') && explicitBlockRe.test(txt)) {
      return {
        decision: 'REJECT',
        decided_by: role,
        code: 'SPECIALIST_COMPLIANCE_VETO',
        reason_ar: txt.slice(0, 220),
      };
    }
  }

  for (const t of completedTasks) {
    const role = t?.data?.owner_role_id || t?.data?.artifact?.employee_id || '';
    const txt = String(t?.data?.artifact?.text_ar || '');
    if ((role === 'AGT-07' || role === 'AGT-11' || role === 'AGT-01') && explicitBlockRe.test(txt)) {
      return {
        decision: 'REJECT',
        decided_by: role,
        code: 'WORKDAY_TASK_COMPLIANCE_VETO',
        reason_ar: txt.slice(0, 220),
      };
    }
  }

  return {
    decision: 'APPROVE',
    decided_by: 'AGT-01+AGT-07+AGT-11',
    code: 'WORKDAY_DELIBERATION_ELIGIBLE_FOR_SCRIPT_GATE',
    reason_ar: `اكتملت مداولات الفريق للخانة (${slot}) بدون اعتراض شرعي أو تكرار في الكتالوج؛ تنتقل لمراجعة النص النهائي.`,
  };
}

/**
 * Phase 5 & Stage 22 — Rate-limited, deduplicated proactive escalation outbox.
 * Never blocks operations if the Founder is offline for 30 days!
 */
export async function emitProactiveInstitutionalAlert(rawEnv, {
  channelId = 'tamanina_space',
  category = 'production_incident',
  priority = 'HIGH',
  titleAr = '',
  bodyAr = '',
  evidenceIds = [],
  correlationId = '',
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db || !titleAr || !bodyAr || !Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, skipped: true, reason: 'EVIDENCE_REQUIRED' };
  }
  return dispatchProactiveExecutiveDigest(db, env, {
    channelId,
    correlationId: correlationId || createCorrelationId('OMG-PROACT'),
    items: [
      {
        category,
        priority,
        title_ar: String(titleAr).slice(0, 140),
        body_ar: String(bodyAr).slice(0, 900),
        evidence_ids: evidenceIds,
      },
    ],
    sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text),
  }).catch(() => ({ ok: false, skipped: true, reason: 'OUTBOX_DISPATCH_ERROR' }));
}

async function hasActiveMorningWorkflowRun(ghToken, fetchImpl = fetch, { excludeSelf = false } = {}) {
  if (!ghToken) return null; // Unknown -> fail closed against duplicate dispatch
  try {
    const resp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/runs?per_page=8',
      {
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'P2Media-Autonomous-Recovery/1.0',
        },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!resp?.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!Array.isArray(data?.workflow_runs)) return null;
    const activeCount = data.workflow_runs.filter((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)).length;
    return activeCount > (excludeSelf ? 1 : 0);
  } catch {
    return null;
  }
}

/**
 * Phases 2, 4, 5 & FD-04 / FD-05 / FD-06 — Zero-Founder-Intervention Daily Lifecycle Recovery:
 * Runs automatically on scheduled slots to ensure:
 *   1. Fresh telemetry, CTR CSVs, Shorts intel, Salma findings & YouTube publication readbacks.
 *   2. Recovery of any unstarted or interrupted same-day `LIVE_ADAPTIVE` workday (if no active GitHub run).
 *   3. Post-workday autonomous Studio release (`releaseEpisodesFromCompletedWorkday`) if workday finished.
 *   4. Closed-loop QA remediation (`remediateBlockedEpisodes`, max 1 cap) for `qa_blocked_needs_fix` episodes.
 *   5. Deferred reasoning checkpoint resumption & non-blocking proactive escalation of >48h critical issues.
 *   6. Unattended Arena confirmatory recovery check (`maybeDispatchUnattendedArenaRecovery`).
 */
export async function recoverFailedDailyAuditDelivery(rawEnv, { channelId = 'tamanina_space' } = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, recovered: 0, status: 'DB_UNAVAILABLE' };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  const ch = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (ctrl?.kill_switch_active || Number(ch?.auto_pilot_enabled) !== 1) {
    return { ok: false, recovered: 0, status: 'CHANNEL_PAUSED_OR_KILLED' };
  }
  const failedRun = await db.prepare(
    `SELECT id, channel_id, correlation_id, overall_status, score_awarded, score_possible, evaluation_coverage_pct, created_at
       FROM omega_audit_runs
      WHERE channel_id = ? AND report_delivery_status = 'DELIVERY_FAILED'
        AND datetime(created_at) >= datetime('now', '-48 hours')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  if (!failedRun?.id) return { ok: true, recovered: 0, status: 'NO_FAILED_AUDIT_DELIVERIES' };

  const claim = await db.prepare(
    `UPDATE omega_audit_runs
        SET report_delivery_status = 'DELIVERY_RETRYING'
      WHERE id = ? AND channel_id = ? AND report_delivery_status = 'DELIVERY_FAILED'`
  ).bind(failedRun.id, channelId).run().catch(() => null);
  if (claim?.meta?.changes !== 1) return { ok: true, recovered: 0, status: 'ALREADY_CLAIMED_OR_DELIVERED' };

  const cleanText = [
    `[استرداد تسليم التدقيق اليومي — بدون تكرار]`,
    `المعرف: ${failedRun.id} | القناة: ${failedRun.channel_id}`,
    `الحالة العامة: ${failedRun.overall_status}`,
    `النتيجة: ${failedRun.score_awarded ?? 0}/${failedRun.score_possible ?? 0} | التغطية: ${failedRun.evaluation_coverage_pct ?? 0}%`,
    `وقت الفحص الأصلي: ${failedRun.created_at}`,
  ].join('\n');
  const sent = await sendPrivateFounderAcceptanceReport(env, cleanText).catch(() => ({ ok: false }));
  if (sent?.ok === true) {
    await db.prepare(
      `UPDATE omega_audit_runs SET report_delivery_status = 'SENT_VERIFIED' WHERE id = ? AND report_delivery_status = 'DELIVERY_RETRYING'`
    ).bind(failedRun.id).run().catch(() => {});
    const dateMatch = String(failedRun.created_at || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateMatch)) {
      await db.prepare(
        `UPDATE omega_idempotency_keys
            SET status = 'COMPLETED',
                response_json = json_set(COALESCE(response_json, '{}'), '$.report_delivery_status', 'SENT_VERIFIED', '$.report_message_id', ?),
                updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_scheduled_audit' AND status = 'FAILED'`
      ).bind(sent.message_id || null, new Date().toISOString(), `scheduled-omega-audit:${dateMatch}:${channelId}`).run().catch(() => {});
    }
    return { ok: true, recovered: 1, audit_run_id: failedRun.id, message_id: sent.message_id || null, status: 'SENT_VERIFIED' };
  }
  await db.prepare(
    `UPDATE omega_audit_runs SET report_delivery_status = 'DELIVERY_FAILED' WHERE id = ? AND report_delivery_status = 'DELIVERY_RETRYING'`
  ).bind(failedRun.id).run().catch(() => {});
  return { ok: false, recovered: 0, audit_run_id: failedRun.id, status: 'DELIVERY_RETRY_FAILED' };
}

export async function recoverAutonomousDailyProductionLifecycle(rawEnv, {
  channelId = 'tamanina_space',
  triggerSlot = 'scheduled_cron',
  releaseWorkdayFn = null,
  remediateBlockedFn = null,
  conveneMeetingFn = null,
  suppressProactiveTelegram = false,
  fetchImpl = fetch,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  if (!isProd || channelId !== 'tamanina_space') {
    return { ok: false, skipped: true, status: 'AUTONOMOUS_RECOVERY_PRODUCTION_TAMANINA_ONLY' };
  }

  await ensureAutonomousCompanyTables(db).catch(() => {});
  const [ctrl, ch, actState] = await Promise.all([
    getOmegaControlState(db).catch(() => null),
    db.prepare('SELECT id, auto_pilot_enabled, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'SHADOW' })),
  ]);

  if (ctrl?.kill_switch_active || !ch || Number(ch.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'KILL_SWITCH_OR_CHANNEL_PAUSED' };
  }

  const cairo = cairoNow();
  const recoveryOnly = triggerSlot === 'production_continuation';
  const freshness = recoveryOnly ? null : await syncAutonomousOperationalFreshness(env, {
    channelId,
    maxAgeMinutes: 180,
    runCuriosityAndExperiments: true,
  }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));

  let meetingRecovery = null;
  let workdayRecovery = null;
  let studioRelease = null;
  let qaRemediation = null;
  let checkpointResume = null;
  let proactiveAlert = null;

  if (actState.operating_mode === 'LIVE_ADAPTIVE' && !actState.kill_switch_active) {
    const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
    let effectiveDate = cairo.date;
    let canonicalMtgId = `CMTG-PUB:${channelId}:${effectiveDate}`;
    let todayMtg = await db.prepare(
      'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? AND id = ? LIMIT 1'
    ).bind(channelId, effectiveDate, canonicalMtgId).first().catch(() => null);

    // Midnight rollover closure: if today's morning council hasn't convened yet and yesterday still has
    // an unfinished JOB_ASSIGNED workday with PENDING tasks, finish yesterday's workday cleanly without replaying completed work.
    if (!todayMtg) {
      const yWd = await db.prepare(
        `SELECT idempotency_key, status, correlation_id FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ? AND status IN ('JOB_ASSIGNED','WORKER_FAILED','COMPLETED','PARTIAL') LIMIT 1`
      ).bind(channelId, `founder-live-workday:${channelId}:${yesterdayCairo}`).first().catch(() => null);
      const yHasPendingStudioRelease = Boolean(
        yWd && ['COMPLETED', 'PARTIAL'].includes(yWd.status) && (
          !(await db.prepare(
            `SELECT 1 FROM omega_idempotency_keys WHERE scope = 'studio_workday_release' AND channel_id = ? AND idempotency_key LIKE ? AND status IN ('COMPLETED','COMPLETED_REJECTED','OUTCOME_UNVERIFIED') LIMIT 1`
          ).bind(channelId, `studio-workday-release:${channelId}:${yesterdayCairo}:%`).first().catch(() => null))
          || Boolean(await db.prepare(
            `SELECT 1 FROM creator_meetings WHERE id = ? AND channel_id = ? AND json_extract(decision_json,'$.studio_state') = 'HOLD_FOR_PRODUCTION_RELEASE' LIMIT 1`
          ).bind(`CMTG-PUB:${channelId}:${yesterdayCairo}`, channelId).first().catch(() => null))
        )
      );
      const canRecoverYesterday = yWd?.status === 'JOB_ASSIGNED'
        || yHasPendingStudioRelease
        || (yWd?.status === 'WORKER_FAILED' && Boolean(await db.prepare(
          `SELECT 1 FROM omega_tasks WHERE channel_id = ? AND correlation_id = ? AND status = 'FAILED' AND error_msg IN ('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED','PUBLIC_COUNCIL_CAIRO_DAY_CHANGED') LIMIT 1`
        ).bind(channelId, yWd.correlation_id).first().catch(() => null)));
      if (canRecoverYesterday) {
        const yMtgId = `CMTG-PUB:${channelId}:${yesterdayCairo}`;
        const yMtg = await db.prepare(
          'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? AND id = ? LIMIT 1'
        ).bind(channelId, yesterdayCairo, yMtgId).first().catch(() => null);
        if (yMtg?.id) {
          effectiveDate = yesterdayCairo;
          canonicalMtgId = yMtgId;
          todayMtg = yMtg;
        }
      }
    }

    const cairoHour = Number(String(cairo.hhmm || '00:00').split(':')[0]);
    if (recoveryOnly && await hasActiveMorningWorkflowRun(String(env.GITHUB_DISPATCH_TOKEN || '').trim(),fetchImpl) !== false) {
      return { ok:true, skipped:true, status:'RUNNER_ACTIVE_OR_UNVERIFIED' };
    }
    if (!todayMtg && cairoHour >= 11 && typeof conveneMeetingFn === 'function') {
      meetingRecovery = await conveneMeetingFn(env, {
        channelId,
        meetingSlot: '10:15_morning_briefing',
        notifyTelegram: false,
      }).catch(() => null);
      if (meetingRecovery?.id) todayMtg = { id: meetingRecovery.id };
    }

    const wdRow = await db.prepare(
      `SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys
        WHERE scope = 'founder_live_workday' AND channel_id = ?
          AND idempotency_key LIKE ?
        ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId, `founder-live-workday:${channelId}:${effectiveDate}%`).first().catch(() => null);

    if (todayMtg?.id === canonicalMtgId && (!wdRow || ['COUNCIL_UNVERIFIED', 'COUNCIL_CLAIMED', 'JOB_ASSIGNED', 'QUEUED', 'WORKER_CLAIMED', 'WORKER_FAILED'].includes(wdRow.status))) {
      // Only recover if no competing morning workflow is running (fail-closed!) and stalled >= 10 min (COUNCIL_UNVERIFIED/COUNCIL_CLAIMED) or 25 min (JOB_ASSIGNED) or a newer release SHA is deployed
      const minStallMs = (wdRow?.status === 'COUNCIL_UNVERIFIED' ? 10 : 25) * 60 * 1000;
      const wdPrevSha = (() => { try { return JSON.parse(wdRow?.response_json || '{}')?.commit_sha || ''; } catch { return ''; } })();
      const isNewReleaseSha = Boolean(['COUNCIL_UNVERIFIED', 'JOB_ASSIGNED', 'WORKER_FAILED'].includes(wdRow?.status) && wdPrevSha && env?.CF_PAGES_COMMIT_SHA && wdPrevSha !== env.CF_PAGES_COMMIT_SHA);
      const stalledLongEnough = !wdRow || isNewReleaseSha || (Date.now() - Date.parse(wdRow.updated_at || '') > minStallMs);
      if (stalledLongEnough) {
        const activeMorning = await hasActiveMorningWorkflowRun(
          String(env?.GITHUB_DISPATCH_TOKEN || '').trim(),
          fetchImpl,
          { excludeSelf: triggerSlot === 'morning_council_preflight' },
        );
        if (activeMorning === false && /^[a-f0-9]{40}$/.test(String(env?.CF_PAGES_COMMIT_SHA || ''))) {
          workdayRecovery = await queueVerifiedFounderPublicWorkday(env, {
            updateId: Number(effectiveDate.replaceAll('-', '')),
            commitSha: env.CF_PAGES_COMMIT_SHA,
            scheduledMeeting: canonicalMtgId,
            recoverStalled: true,
            workdayDate: effectiveDate,
          }).catch(() => null);
        } else {
          workdayRecovery = { skipped: true, reason: activeMorning === true ? 'ACTIVE_MORNING_RUN_PRESENT' : 'GITHUB_CHECK_OR_SHA_UNAVAILABLE' };
        }
      }
    } else if (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status) && typeof releaseWorkdayFn === 'function') {
      // The normal Studio preflight owns retryable rejections. A scheduled
      // continuation can collect only missing slots, never regenerate a prior claim.
      let slots = ['primary','secondary'];
      if (recoveryOnly) {
        const claimed = await db.prepare(`SELECT idempotency_key FROM omega_idempotency_keys
          WHERE scope='studio_workday_release' AND channel_id=? AND idempotency_key LIKE ?
            AND NOT (status='IN_PROGRESS' AND response_json IS NULL AND datetime(updated_at)<=datetime('now','-4 minutes'))`)
          .bind(channelId, `studio-workday-release:${channelId}:${effectiveDate}:%`).all();
        const stillInHold = Boolean(await db.prepare(
          `SELECT 1 FROM creator_meetings WHERE id = ? AND channel_id = ? AND json_extract(decision_json,'$.studio_state') = 'HOLD_FOR_PRODUCTION_RELEASE' LIMIT 1`
        ).bind(canonicalMtgId, channelId).first().catch(() => null));
        const uncollected = slots.filter(slot => !claimed.results.some(r=>r.idempotency_key.endsWith(':'+slot))).slice(0, 1);
        slots = stillInHold ? [...new Set(['primary', ...uncollected])] : uncollected;
      }
      if (slots.length) studioRelease = await releaseWorkdayFn(env, { channelId, slots, missingOnly: recoveryOnly, workdayDate: effectiveDate }).catch(() => null);
    }

    // Closed-loop QA remediation for blocked episodes (max 1 auto-remediation cap!)
    if (!recoveryOnly && typeof remediateBlockedFn === 'function') {
      const blockedEp = await db.prepare(
        `SELECT id, remediation_count FROM creator_episodes
          WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' AND COALESCE(remediation_count, 0) < 1
          ORDER BY updated_at DESC LIMIT 1`
      ).bind(channelId).first().catch(() => null);
      if (blockedEp?.id) {
        qaRemediation = await remediateBlockedFn(env, {
          channelId,
          episodeId: blockedEp.id,
          maxRemediations: 1,
        }).catch(() => null);
      }
    }
  }

  let auditDeliveryRecovery = null;
  if (resolveDualIntelligenceMode(env) === 'active') {
    checkpointResume = await resumeCheckpointedReasoningTasks(db, env, { maxItems: recoveryOnly ? 1 : 3, allowAuthorizedProductionResume: true }).catch(() => null);
  }
  if (!suppressProactiveTelegram) {
    auditDeliveryRecovery = await recoverFailedDailyAuditDelivery(env, { channelId }).catch(() => null);
  }

  // Non-blocking proactive escalation if critical staleness (>48h) or unrecoverable QA block (>=2 attempts) exists
  const unrecoverableEp = await db.prepare(
    `SELECT id, title_ar, remediation_count FROM creator_episodes
      WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' AND COALESCE(remediation_count, 0) >= 2
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);

  if (!suppressProactiveTelegram && unrecoverableEp?.id) {
    proactiveAlert = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: 'production_incident',
      priority: 'HIGH',
      titleAr: `تنبيه استباقي (${cairo.date}): حلقة متوقفة في فحص الجودة بعد استنفاد الإصلاح الذاتي`,
      bodyAr: `الحلقة ${unrecoverableEp.id} («${String(unrecoverableEp.title_ar || '').slice(0, 60)}») استنفدت ${unrecoverableEp.remediation_count} محاولات إصلاح ذاتي وبقيت محجوبة حفاظاً على الجودة. تستمر باقي عمليات القناة يومياً دون توقف.`,
      evidenceIds: [unrecoverableEp.id],
    });
  } else if (!suppressProactiveTelegram && freshness?.freshness_after?.status === 'CRITICAL_STALE') {
    proactiveAlert = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: 'production_incident',
      priority: 'HIGH',
      titleAr: `تنبيه استباقي (${cairo.date}): تأخر مزامنة بيانات يوتيوب لأكثر من 48 ساعة`,
      bodyAr: `عمر آخر مزامنة لقناة ${channelId} بلغ ${freshness.freshness_after.age_hours} ساعة. تحقّق من صلاحية رمز OAuth عند تفرغك؛ تستمر العمليات الآمنة بالبيانات الموثقة دون اختلاق أرقام.`,
      evidenceIds: [`channel:${channelId}:${cairo.date}`],
    });
  }

  const arenaRecovery = recoveryOnly || triggerSlot === 'production_blocker_verification' ? null : await maybeDispatchUnattendedArenaRecovery(env, {
    triggerSource: `autonomous_lifecycle:${triggerSlot}`,
    slot: triggerSlot,
    fetchImpl,
  }).catch(() => null);

  await writeOmegaAuditLog(db, {
    actor: 'autonomous_institution',
    action: 'AUTONOMOUS_LIFECYCLE_CHECK_COMPLETED',
    channelId,
    correlationId: createCorrelationId('OMG-AUTO'),
    outcome: 'OK',
    detail: {
      trigger_slot: triggerSlot,
      operating_mode: actState.operating_mode,
      freshness_status: freshness?.status || null,
      workday_recovery: workdayRecovery?.status || workdayRecovery?.reason || null,
      studio_released_count: (studioRelease?.released || []).filter((r) => r.episode_id && !r.already_released).length,
      qa_remediated_count: qaRemediation?.remediated?.length || 0,
      arena_recovery_dispatched: Boolean(arenaRecovery?.dispatched),
    },
  }).catch(() => {});

  return {
    ok: true,
    channel_id: channelId,
    trigger_slot: triggerSlot,
    operating_mode: actState.operating_mode,
    freshness,
    meeting_recovery: meetingRecovery,
    workday_recovery: workdayRecovery,
    studio_release: studioRelease,
    qa_remediation: qaRemediation,
    checkpoint_resume: checkpointResume,
    proactive_alert: proactiveAlert,
    arena_recovery: arenaRecovery,
  };
}
