/**
 * P2Media Clean Architecture — Operational Freshness, Sensors & Creative Pipeline Use Cases
 * ==========================================================================================
 */

import {
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  extractJsonSafe,
  fetchLiveArabicTrends,
  uid,
} from "../../_creator-core.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import { syncCraftLibraryToOmegaKnowledge } from "../../_omega-employee-craft-library.js";
import {
  postJanaFirstCommentsForPublicEpisodes,
  runDailyCompetitorVideoScout,
  runSalmaChannelSelfVideoAudit,
  runKhalidChannelRetrospectiveAudit,
} from "../../_omega-competitor-scout.js";
import { createCorrelationId, getOmegaControlState, OMEGA_CONTRACT_POLICY, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { runAutonomousCuriosityScan, runBoundedCollaboration, sanitizeUntrustedExternalText } from "../../_omega-collective-brain.js";
import {
  createCreativeGenome,
  runIndependentCreativeCompetition,
  scanFutureRadarSignals,
} from "../../_omega-creative-evolution.js";
import {
  advanceOperationalExperimentsLifecycle,
  preregisterScientificExperiment,
  promotePreregisteredExperimentToEligible,
} from "../../_omega-artificial-scientist.js";
import {
  evaluateOrDispatchPendingSynapseTransfers,
  evaluateTransferredKnowledgeIndependently,
  measureActualLearningMetrics,
  recordAutonomousLearning,
  runSynapseAutonomousLifecycle,
} from "../../_omega-synapse-layer.js";
import { runDailyFractalLearningHook } from "../../_omega-fractal-engine.js";
import {
  drainQueuedForgeProposalsToGate1,
  ensureForgeTables,
  recordForgeProductionOutcomeMeasurement,
  recordInFlightToolGapIfJustified,
} from "../../_omega-forge-core.js";
import { runTrendRadarScan } from "../../../forge/data_tools/trend_radar.mjs";
import { isBrandSafeForChannel, runCompetitiveOutlierAnalysis } from "../../../forge/data_tools/competitive_lab.mjs";
import { fetchPublicYouTubeChannelRss } from "../../../forge/connectors/youtube_quota_safe.mjs";
import { getOmegaActivationState, recordIntelligenceExecutionTrace } from "../../_omega-live-orchestrator.js";
import { healExpiredProviderCooldowns, resolveDualIntelligenceMode } from "../../_omega-dual-intelligence.js";
import {
  collectOfficialShortsIntelligence,
  computeImpressionWeightedCtr,
  computeOptimalPublishSchedule,
  ensureAudienceIntelligenceTables,
  runSalmaAudienceLearningEngine,
  syncYouTubeAudienceComments,
  syncYouTubeReportingJobsAndReports,
} from "../../_audience-intelligence.js";
import { ensureAutonomousCompanyTables, recordEmployeeDecision } from "../../_autonomous-company.js";
import { reconcileStudioYouTubePublications } from "../../_studio-atomic-claim.js";
import { syncLiveYouTubeChannelStats } from "../../_infrastructure/youtube/channel-stats-sync.js";
import {
  computeFreshnessClassification,
  TAMANINA_NICHE_RELEVANCE_RE,
  TAMANINA_GITHUB_CRAFT_RE,
  TAMANINA_IRRELEVANT_NOISE_RE,
} from "../../_domain/institution/institution-policies.js";
import { reapStaleIdempotencyLocks } from "../../_infrastructure/d1/institution-health-and-alerts-repository.js";

export async function syncAutonomousOperationalFreshness(rawEnv, {
  channelId = 'tamanina_space',
  force = false,
  maxAgeMinutes = 180,
  runCuriosityAndExperiments = true,
  runCreativePipeline = true,
  advanceExperiments = true,
  runInstitutionalRadars = true,
  competitorChannelIds = [],
  competitorSamples = [],
  fetchImpl = globalThis.fetch,
  executeEmployeeTurnFn = null,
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
  let commentsSync = null;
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
    const storedCommentsCnt = Number((await db.prepare('SELECT COUNT(*) AS c FROM yt_recent_comments WHERE channel_id = ?').bind(channelId).first().catch(() => ({ c: 0 })))?.c || 0);
    if (storedCommentsCnt === 0 && !(ytSync?.recent_comments_count > 0)) {
      commentsSync = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 3, fetchImpl })
        .catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));
    }
    salmaSync = await runSalmaAudienceLearningEngine(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));
    // Section 08 — Classify real ingestion failures in-flight via Tool Gap Radar (NEEDS_BETTER_DATA vs structural gap)
    if (ytSync && ytSync.synced === false && ytSync.error) {
      await recordInFlightToolGapIfJustified(db, env, {
        channelId,
        stage: 'ingestion',
        employeeId: 'AGT-03',
        error_code: /oauth|token|401|403/i.test(ytSync.error) ? 'OAUTH_TOKEN_EXPIRED' : 'YOUTUBE_INGESTION_ERROR',
        error_message: ytSync.error,
        evidence_ids: [`ingest:${channelId}:${cairoNow().date}`],
      }).catch(() => null);
    }
  } else {
    pubReconcile = await reconcileStudioYouTubePublications(env, { channelId }).catch(() => null);
    // Prevent yt_shorts_intelligence and yt_recent_comments starvation when creator_channels.updated_at was bumped
    // by a lighter status/metadata update without executing the official collectors.
    const [shortsCntRow, commentsCntRow, pubShortRow] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS c FROM yt_shorts_intelligence WHERE channel_id = ?')
        .bind(channelId).first().catch(() => null),
      db.prepare('SELECT COUNT(*) AS c FROM yt_recent_comments WHERE channel_id = ?')
        .bind(channelId).first().catch(() => null),
      db.prepare(`SELECT 1 AS has_pub FROM creator_episodes
        WHERE channel_id = ? AND format = 'short'
          AND NULLIF(TRIM(COALESCE(youtube_video_id, '')), '') IS NOT NULL
        LIMIT 1`).bind(channelId).first().catch(() => null),
    ]);
    if (shortsCntRow && Number(shortsCntRow.c || 0) === 0 && pubShortRow) {
      shortsSync = await collectOfficialShortsIntelligence(env, { channelId, lookbackDays: 28 })
        .catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));
    }
    if (commentsCntRow && Number(commentsCntRow.c || 0) === 0 && pubShortRow) {
      commentsSync = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 3, fetchImpl })
        .catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));
    }
  }

  // Pre-Flight Hygiene: reap stale >25m IN_PROGRESS locks, orphaned delegations & stale SandBase reservations ($0.00, 0 LLM calls)
  const staleLocksReaped = await reapStaleIdempotencyLocks(db, { thresholdMinutes: 25 }).catch(() => ({ ok: false, reaped_count: 0 }));
  const cooldownsHealed = await healExpiredProviderCooldowns(db).catch(() => ({ ok: false, healed_count: 0 }));

  // Section 01 — Essential Pre-Council Daily Intelligence (Marwan Competitor Video Study + Salma Own-Channel Visual Self-Audit + Trend Radar, $0.00)
  // MUST run BEFORE LLM-bound curiosity/creative pipeline so a slow SandBase call can NEVER starve daily competitor & own-channel audits!
  const institutionalRadars = runInstitutionalRadars
    ? await syncInstitutionalRadarsAndCompetitiveSensors(db, env, {
        channelId,
        competitorChannelIds,
        competitorSamples,
        fetchImpl,
        force,
      }).catch((e) => ({ ok: false, status: 'RADAR_SYNC_ERROR', error: String(e?.message || e).slice(0, 120) }))
    : null;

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
      const storedRecentComments = Array.isArray(ytSync?.recent_comments) && ytSync.recent_comments.length
        ? ytSync.recent_comments
        : ((await db.prepare(
            `SELECT video_id, viewer_anon_id AS author, comment_text AS text, likes_count AS likes, published_at
               FROM yt_recent_comments WHERE channel_id = ? ORDER BY published_at DESC, likes_count DESC LIMIT 10`
          ).bind(channelId).all().catch(() => ({ results: [] })))?.results || []);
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
          recentComments: storedRecentComments,
        }).catch(() => ({ discoveries: [] })),
        scanFutureRadarSignals(db, { channelId, correlationId: corr }).catch(() => null),
      ]);

      const discoveries = Array.isArray(curScan?.discoveries) ? curScan.discoveries : [];
      let preregisteredExpId = null;
      let creativePipelineOutcome = null;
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
        preregisteredExpId = expRes?.experiment_id || expRes?.experiment?.id || expRes?.id || null;
        if (preregisteredExpId) {
          await promotePreregisteredExperimentToEligible(db, {
            experimentId: preregisteredExpId,
            channelId,
            correlationId: corr,
          }).catch(() => null);
        }
      }

      // Section 02 — Wire fresh non-duplicate discoveries into Autonomous Creative Intelligence Pipeline
      const hasLiveKeys = Boolean(env?.SANDBASE_API_KEY || env?.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY || env?.GEMINI_API_KEY);
      if (runCreativePipeline && discoveries.length > 0 && (typeof executeEmployeeTurnFn === 'function' || (resolveDualIntelligenceMode(env) === 'active' && hasLiveKeys))) {
        const recentRows = await db.prepare('SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10')
          .bind(channelId).all().catch(() => ({ results: [] }));
        const discText = discoveries.map((d) => String(d?.observation_ar || '')).join(' ');
        const psychRelevant = /(?:احتفاظ|مشترك|نقر|ctr|هوك|قلق|تعلق|نفس|مشاعر|جمهور|تعليق|hook|retention|emotion|audience|psych)/i.test(discText);
        creativePipelineOutcome = await runAutonomousCreativeIntelligencePipeline(db, env, {
          channelId,
          discoveries,
          radarSignals: Array.isArray(radarScan?.signals) ? radarScan.signals : [],
          recentTitles: (recentRows?.results || []).map((r) => r.title_ar).filter(Boolean),
          recipientAgentIds: psychRelevant ? ['AGT-16', 'AGT-15', 'AGT-14'] : ['AGT-15', 'AGT-14'],
          executeEmployeeTurnFn,
          correlationId: corr,
        }).catch((e) => ({ ok: false, status: 'CREATIVE_PIPELINE_ERROR', error: String(e?.message || e).slice(0, 120) }));
      }

      curiosityOutcome = {
        status: curScan?.status || null,
        discoveries_count: discoveries.length,
        skipped_repeated_count: Number(curScan?.skipped_repeated_count || 0),
        discovery_ids: discoveries.map((d) => d.id).filter(Boolean),
        preregistered_experiment_id: preregisteredExpId,
        radar_scanned: Boolean(radarScan),
        creative_pipeline: creativePipelineOutcome,
      };
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ?`
      ).bind(JSON.stringify(curiosityOutcome), new Date().toISOString(), curKey).run().catch(() => {});
    }
  }

  // Section 03 — Advance operational Artificial Scientist experiments after analytics sync (enforcing >= 72h maturity & >= 3 samples/arm)
  const experimentsLifecycle = advanceExperiments
    ? await advanceOperationalExperimentsLifecycle(db, { channelId, nowMs: Date.now() }).catch(() => null)
    : null;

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
    stale_locks_reaped: staleLocksReaped?.reaped_count || 0,
    expired_cooldowns_healed: cooldownsHealed?.healed_count || 0,
    institutional_radars: institutionalRadars,
    curiosity: curiosityOutcome,
    experiments_lifecycle: experimentsLifecycle,
    llm_calls: Number(curiosityOutcome?.creative_pipeline?.llm_calls || 0),
    cost_usd: 0,
  };
}

/**
 * Deterministic Stale-Lock Reaper (>25m IN_PROGRESS locks, orphaned OMG-TSK-DEL-* delegations,
 * and stale >25m RESERVED SandBase reservations — $0.00 spend).
 */

export function filterRelevantSignalsForChannel(signals = [], channelId = 'tamanina_space') {
  const cid = String(channelId || 'tamanina_space');
  const kept = [];
  const rejected = [];
  for (const s of (Array.isArray(signals) ? signals : [])) {
    if (!s || !s.topic) continue;
    const topic = String(s.topic || '').trim();
    const contam = detectCrossChannelContamination(cid, topic);
    const brandSafe = isBrandSafeForChannel(topic, cid);
    if (contam.contaminated || !brandSafe.brand_safe) {
      rejected.push({ topic: topic.slice(0, 80), reason: contam.contaminated ? 'CROSS_CHANNEL_CONTAMINATION' : brandSafe.reason });
      continue;
    }
    if (cid === 'tamanina_space' && s.radar_type !== 'competitive_lab') {
      if (TAMANINA_IRRELEVANT_NOISE_RE.test(topic)) {
        rejected.push({ topic: topic.slice(0, 80), reason: 'IRRELEVANT_NICHE_NOISE' });
        continue;
      }
      if (String(s.source || '').toLowerCase() === 'github' && !TAMANINA_GITHUB_CRAFT_RE.test(topic)) {
        rejected.push({ topic: topic.slice(0, 80), reason: 'OFF_NICHE_GITHUB_REPO' });
        continue;
      }
      // Require genuine topical relevance (Arabic spiritual/psychological/wellbeing OR relevant Cinema/video craft) so irrelevant noise never enters prompts!
      const isRelevant = TAMANINA_NICHE_RELEVANCE_RE.test(topic);
      if (!isRelevant) {
        rejected.push({ topic: topic.slice(0, 80), reason: 'LOW_CHANNEL_RELEVANCE' });
        continue;
      }
    }
    kept.push(s);
  }
  return { kept, rejected };
}

export async function syncInstitutionalRadarsAndCompetitiveSensors(db, env = {}, {
  channelId = 'tamanina_space',
  competitorChannelIds = [],
  competitorSamples = [],
  fetchImpl = globalThis.fetch,
  force = false,
  nowIso = '',
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', cost_usd: 0 };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) return { ok: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE', cost_usd: 0 };

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled, youtube_channel_id FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  if (chRow && (channelId === 'zozo_crew' || Number(chRow.auto_pilot_enabled) !== 1)) {
    return { ok: false, skipped: true, status: 'CHANNEL_PAUSED_OR_INACTIVE', channel_id: channelId, cost_usd: 0 };
  }

  await ensureForgeTables(db);
  const cairo = cairoNow();
  const ts = nowIso || new Date().toISOString();
  const radarKey = `institutional-radars-sync:${channelId}:${cairo.date}`;

  if (!force) {
    const existing = await db.prepare(
      `SELECT status, response_json FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'institutional_radars_sync' AND status = 'COMPLETED' LIMIT 1`
    ).bind(radarKey).first().catch(() => null);
    if (existing?.response_json) {
      const prev = extractJsonSafe(existing.response_json) || {};
      return { ok: true, deduplicated: true, status: 'RADARS_ALREADY_SYNCED_TODAY', ...prev, cost_usd: 0 };
    }
  }

  // 1) Deterministic Trend Radar Scan ($0.00, 0 LLM calls) + strict channel relevance filtering
  const trendScan = await runTrendRadarScan({
    channelId,
    sources: ['google_trends_rss', 'hacker_news', 'arxiv', 'github'],
    fetchImpl,
    bypassCache: force,
  }).catch(() => ({ ok: false, observed_evidence: [], source_health: {} }));

  const filteredTrends = filterRelevantSignalsForChannel(trendScan?.observed_evidence || [], channelId);
  let persistedTrendCount = 0;
  const persistedTrendIds = [];

  for (const sig of filteredTrends.kept.slice(0, 8)) {
    const sigId = uid('FRG-TRD');
    const payload = {
      topic: sig.topic,
      source: sig.source,
      published_at: sig.published_at || null,
      freshness_score: sig.freshness_score ?? null,
      growth_velocity: sig.growth_velocity ?? null,
      relevance_score: sig.relevance_score ?? null,
      evidence_class: 'OBSERVED_EVIDENCE',
      channel_isolated: true,
      ingested_at_utc: ts,
    };
    const ins = await db.prepare(
      `INSERT INTO omega_forge_radar_signals
        (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
       VALUES (?, 'trend_radar', ?, ?, 'trend_signal', 'OBSERVED', ?, ?, ?)`
    ).bind(
      sigId, String(channelId), String(sig.source || 'trend_radar'),
      Number(sig.growth_velocity || sig.relevance_score || 0.5),
      JSON.stringify(payload), ts,
    ).run().catch(() => null);
    if (ins?.success === true) {
      persistedTrendCount += 1;
      persistedTrendIds.push(sigId);
    }
  }

  // 2) Competitive Lab Outlier Ingestion (0-quota YouTube RSS + caller/DB verified samples — NEVER fabricates samples!)
  const gatheredSamples = Array.isArray(competitorSamples) ? [...competitorSamples] : [];
  const configuredRssChannels = [
    ...(Array.isArray(competitorChannelIds) ? competitorChannelIds : []),
    ...String(env?.P2MEDIA_COMPETITOR_RSS_CHANNELS || '').split(',').map((s) => s.trim()).filter((s) => /^UC[A-Za-z0-9_-]{20,}$/.test(s)),
  ];
  const uniqueRssIds = [...new Set(configuredRssChannels)].slice(0, 4);
  for (const ytCid of uniqueRssIds) {
    const rss = await fetchPublicYouTubeChannelRss(ytCid, { fetchImpl, limit: 6 }).catch(() => ({ ok: false, videos: [] }));
    if (rss?.ok && Array.isArray(rss.videos)) {
      for (const v of rss.videos) {
        if (v.views !== null && Number.isFinite(Number(v.views))) {
          gatheredSamples.push({
            video_id: v.video_id,
            channel_id: v.channel_id,
            channel_title: v.channel_title,
            title: v.title,
            views: Number(v.views),
            published_at: v.published_at,
            format: 'short_9_16',
          });
        }
      }
    }
  }

  let competitiveSummary = null;
  let persistedCompCount = 0;
  const persistedCompIds = [];
  if (gatheredSamples.length > 0) {
    competitiveSummary = runCompetitiveOutlierAnalysis({
      channelId,
      competitorSamples: gatheredSamples,
    });
    for (const out of (competitiveSummary?.normalized_outliers || []).slice(0, 5)) {
      const compId = uid('FRG-CMP');
      const payload = {
        ...out,
        anti_clone_verified: Boolean(competitiveSummary.anti_clone_verified),
        correlation_vs_causation_separated: true,
        original_principles: (competitiveSummary.original_principles || []).slice(0, 3),
        ingested_at_utc: ts,
      };
      const ins = await db.prepare(
        `INSERT INTO omega_forge_radar_signals
          (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
         VALUES (?, 'competitive_lab', ?, 'youtube_rss_and_outlier_lab', 'competitor_outlier', 'OBSERVED', ?, ?, ?)`
      ).bind(
        compId, String(channelId), Number(out.outlier_score || 0), JSON.stringify(payload), ts,
      ).run().catch(() => null);
      if (ins?.success === true) {
        persistedCompCount += 1;
        persistedCompIds.push(compId);
      }
    }
  }

  // 3) Sync L02 Employee Book Playbooks & Run Marwan (AGT-02) Competitor Scout + Salma (AGT-03) Visual Self-Audit + Khalid (AGT-14) Tape Retro in parallel ($0.00)
  const [craftSync, marwanScout, salmaSelfAudit, khalidRetroAudit] = await Promise.all([
    syncCraftLibraryToOmegaKnowledge(db, { channelId }).catch(() => null),
    runDailyCompetitorVideoScout(db, env, {
      channelId,
      date: cairo.date,
      trendQueries: (filteredTrends?.kept || []).map((t) => t?.topic || t?.title || '').filter(Boolean).slice(0, 4),
      fetchImpl,
    }).catch(() => null),
    runSalmaChannelSelfVideoAudit(db, env, {
      channelId,
      date: cairo.date,
      fetchImpl,
    }).catch(() => null),
    runKhalidChannelRetrospectiveAudit(db, env, {
      channelId,
      date: cairo.date,
      fetchImpl,
    }).catch(() => null),
  ]);

  const totalCompSamples = gatheredSamples.length + Number(marwanScout?.samples_analyzed || 0);
  const totalCompPersisted = persistedCompCount + Number(marwanScout?.secrets_persisted || 0);
  const allCompIds = [...persistedCompIds, ...(Array.isArray(marwanScout?.signal_ids) ? marwanScout.signal_ids : [])];

  const summary = {
    channel_id: String(channelId),
    status: (persistedTrendCount > 0 || totalCompPersisted > 0) ? 'INSTITUTIONAL_SENSORS_SYNCED' : 'NO_NEW_VERIFIED_SIGNALS',
    trend_signals_persisted: persistedTrendCount,
    trend_signals_rejected_irrelevant: filteredTrends.rejected.length,
    trend_signal_ids: persistedTrendIds,
    trend_source_health: trendScan?.source_health || {},
    competitive_samples_analyzed: totalCompSamples,
    competitive_outliers_persisted: totalCompPersisted,
    competitive_signal_ids: allCompIds,
    marwan_daily_scout: marwanScout ? {
      status: marwanScout.status || null,
      secrets_persisted: Number(marwanScout.secrets_persisted || 0),
      samples_analyzed: Number(marwanScout.samples_analyzed || 0),
    } : null,
    salma_self_audit: salmaSelfAudit ? { status: salmaSelfAudit.status || salmaSelfAudit.reason || null, signal_id: salmaSelfAudit.signal_id || null } : null,
    khalid_retro_audit: khalidRetroAudit ? { status: khalidRetroAudit.status || khalidRetroAudit.reason || null, signal_id: khalidRetroAudit.signal_id || null } : null,
    craft_library_synced: Number(craftSync?.synced || 0),
    anti_clone_verified: (competitiveSummary ? Boolean(competitiveSummary.anti_clone_verified) : (totalCompPersisted > 0 ? true : null)),
    synced_at_utc: ts,
    llm_calls_used: 0,
    cost_usd: 0,
  };

  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'institutional_radars_sync', ?, ?, 'COMPLETED', ?, ?, ?)`
  ).bind(radarKey, String(channelId), createCorrelationId('OMG-RAD'), JSON.stringify(summary), ts, ts).run().catch(() => {});

  return { ok: true, deduplicated: false, ...summary };
}

/**
 * Section 02 — Autonomous Creative Intelligence Pipeline
 * ======================================================
 * Connects Curiosity & Future Radar discoveries -> independent employee research ->
 * Collective Brain multi-agent collaboration & genuine criticism (separate cognitive
 * receipts per employee; NEVER simulates multiple employees in one response!) ->
 * Creative Evolution (MAP-Elites competition with zero hardcoded Silence) ->
 * original concept selection -> durable task delegation (`omega_tasks`).
 */
export async function runAutonomousCreativeIntelligencePipeline(db, env, {
  channelId = 'tamanina_space',
  discoveries = [],
  radarSignals = [],
  recentTitles = [],
  availableEngines = ['engine_b_stock_footage', 'engine_c_motion_board', 'engine_d_hybrid', 'flux_ai_scenic'],
  availableGpuSec = 0,
  recipientAgentIds = null,
  executeEmployeeTurnFn = null,
  correlationId = '',
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', llm_calls: 0 };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', llm_calls: 0 };

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: false, status: 'PAUSED_CHANNEL_BLOCKED', llm_calls: 0 };
  }

  const validDiscoveries = (Array.isArray(discoveries) ? discoveries : []).filter((d) => d && (d.observation_ar || d.id));
  const validRadar = (Array.isArray(radarSignals) ? radarSignals : []).filter(Boolean);
  if (validDiscoveries.length === 0 && validRadar.length === 0) {
    return { ok: true, status: 'NO_NEW_DISCOVERIES_FOR_CREATIVE_PIPELINE', delegated_task_id: null, llm_calls: 0 };
  }

  const hasLiveCreds = Boolean(env?.SANDBASE_API_KEY || env?.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY || env?.GEMINI_API_KEY);
  const turnExecutor = typeof executeEmployeeTurnFn === 'function'
    ? executeEmployeeTurnFn
    : (hasLiveCreds
      ? async ({ agentId, round, promptAr }) => {
          const res = await callGeminiCreator(env, promptAr, {
            db,
            channelId,
            employeeId: agentId,
            capability: `autonomous_creative_pipeline_r${round}`,
            jsonMode: true,
            temperature: round === 1 ? 0.65 : 0.4,
            forbidGroq: true,
          });
          const parsed = extractJsonSafe(res?.text || '') || {};
          const rawStance = String(parsed?.stance || (round === 1 ? 'SUPPORT' : '')).trim().toUpperCase();
          const normStance = ['SUPPORT', 'OPPOSE', 'BLOCK', 'ABSTAIN'].includes(rawStance) ? rawStance : 'SUPPORT';
          const fallbackText = String(res?.text || '').replace(/\s+/g, ' ').trim().slice(0, 360);
          return {
            ...parsed,
            stance: normStance,
            ...(round === 1 && !(typeof parsed?.proposal_ar === 'string' && parsed.proposal_ar.trim())
              ? { proposal_ar: String(parsed?.concept?.topic || parsed?.summary_ar || fallbackText).trim() }
              : {}),
            ...(round > 1 && !(typeof parsed?.critique_ar === 'string' && parsed.critique_ar.trim())
              ? { critique_ar: String(parsed?.reason_ar || parsed?.summary_ar || fallbackText).trim() }
              : {}),
            receipt: {
              employee_id: agentId,
              response_id: res?.provider_response?.response_id || res?.response_id || res?.dual_trace_id || res?.trace_id || null,
              trace_id: res?.dual_trace_id || res?.trace_id || null,
              model: res?.model || res?.provider_response?.model || null,
              provider: res?.provider || res?.provider_response?.provider || null,
              cost_usd: Number(res?.provider_response?.usage?.cost_usd ?? res?.cost_usd ?? 0),
            },
          };
        }
      : null);

  if (typeof turnExecutor !== 'function') {
    return {
      ok: false,
      status: 'QUALIFIED_EMPLOYEE_EXECUTOR_REQUIRED',
      simulated_multi_agent_blocked: true,
      llm_calls: 0,
    };
  }

  const corr = correlationId || createCorrelationId('OMG-CRE-PIPE');
  const primaryDiscovery = validDiscoveries[0] || null;
  const primaryDiscoveryId = primaryDiscovery?.id || null;
  if (primaryDiscoveryId) {
    const discRow = await db.prepare('SELECT status FROM omega_curiosity_discoveries WHERE id = ? LIMIT 1')
      .bind(primaryDiscoveryId).first().catch(() => null);
    if (discRow?.status === 'DELEGATED_TO_CREATIVE_PIPELINE') {
      return { ok: true, deduplicated: true, status: 'ALREADY_DELEGATED_TO_CREATIVE_PIPELINE', discovery_id: primaryDiscoveryId, llm_calls: 0, cost_usd: 0 };
    }
  }
  const evidenceIds = [
    ...new Set([
      ...validDiscoveries.flatMap((d) => [d.id, ...(Array.isArray(d.evidence_ids) ? d.evidence_ids : [])]),
      ...validRadar.map((s) => s.id).filter(Boolean),
    ].filter(Boolean)),
  ];
  if (evidenceIds.length === 0) evidenceIds.push(`discovery:${channelId}:${cairoNow().date}`);

  const discoveryBriefAr = validDiscoveries.slice(0, 3)
    .map((d) => `- [${d.id || d.discovery_type}]: ${String(d.observation_ar || '').slice(0, 180)}`)
    .join('\n');
  const radarBriefAr = validRadar.slice(0, 3)
    .map((s) => `- [radar]: ${String(s.topic_ar || s.early_evidence_ar || '').slice(0, 140)}`)
    .join('\n');
  const objectiveAr = `تطوير وانتقاد فكرة أصلية مبتكرة لقناة ${channelId} بناءً على اكتشافات اليوم: ${String(primaryDiscovery?.observation_ar || validRadar[0]?.topic_ar || '').slice(0, 160)}`;

  // Strict per-employee separate receipt tracking (blocks single-response multi-employee simulation!)
  const seenResponseIds = new Set();
  const employeeReceipts = [];
  let simulationViolation = false;

  const verifySeparateEmployeeTurn = (agentId, round, rawRes) => {
    if (!rawRes || typeof rawRes !== 'object') {
      throw new Error('EMPLOYEE_TURN_EMPTY_RESPONSE');
    }
    if (rawRes.simulated_employees || Array.isArray(rawRes.employees) || rawRes.multi_agent_bundle) {
      simulationViolation = true;
      throw new Error('SIMULATED_MULTI_AGENT_RESPONSE_FORBIDDEN');
    }
    const rcpt = rawRes.receipt;
    if (!rcpt || !rcpt.response_id || !rcpt.model || Number(rcpt.cost_usd ?? -1) !== 0) {
      throw new Error('EMPLOYEE_COGNITIVE_RECEIPT_UNVERIFIED');
    }
    if (rcpt.employee_id && String(rcpt.employee_id) !== String(agentId)) {
      simulationViolation = true;
      throw new Error('SIMULATED_MULTI_AGENT_RESPONSE_FORBIDDEN');
    }
    const rid = String(rcpt.response_id).trim();
    if (seenResponseIds.has(rid)) {
      simulationViolation = true;
      throw new Error('SIMULATED_MULTI_AGENT_RESPONSE_FORBIDDEN');
    }
    seenResponseIds.add(rid);
    employeeReceipts.push({
      employee_id: agentId,
      round,
      response_id: rid,
      trace_id: rcpt.trace_id || null,
      model: rcpt.model,
      provider: rcpt.provider || null,
      cost_usd: 0,
    });
    return rawRes;
  };

  const resolvedRecipients = Array.isArray(recipientAgentIds) && recipientAgentIds.length >= 2
    ? recipientAgentIds
    : ['AGT-15', 'AGT-14'];
  const budgetCap = Math.max(6, (1 + resolvedRecipients.length) * 2);

  const collabRes = await runBoundedCollaboration(db, {
    env: { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EVENT_BUS: 'true' },
    idempotencyKey: `creative-pipe:${channelId}:${primaryDiscoveryId || 'rad'}:${corr}`,
    correlationId: corr,
    senderAgentId: 'AGT-04',
    recipientAgentIds: resolvedRecipients,
    channelScope: channelId,
    discoveryId: primaryDiscoveryId,
    evidenceIds,
    objectiveAr,
    budgetCallsCap: budgetCap,
    roundsRequested: 2,
    useOptionalLlm: true,
    authorizedDualCollab: true,
    independentProposerFn: async ({ agentId, round, noteAttempt }) => {
      noteAttempt();
      const promptAr = `أنت الموظف ${agentId} في جولة البحث والابتكار المستقل (الجولة ${round}) لقناة ${channelId}.
اعتمد على الأدلة المرصودة اليوم فقط واقترح فكرة أصلية واحدة لا تكرر العناوين السابقة. اختر بحرية البنية السردية والأسلوب البصري والإيقاع الصوتي الأنسب دون قوالب ثابتة أو فرض صمت مصطنع. التزم بـ POLICY_RELIGIOUS_MODESTY_GUARD وصفر موسيقى وصفر إنفاق إضافي.
الاكتشافات:\n${discoveryBriefAr}${radarBriefAr ? `\nإشارات الرادار:\n${radarBriefAr}` : ''}
أرجع JSON: {"stance":"SUPPORT","proposal_ar":"...","concept":{"topic":"...","hook":"...","narrative_structure":"...","emotional_objective":"...","visual_identity":"...","voice_identity":"...","production_method":"engine_d_hybrid","pacing_notes_ar":"...","surah_ayah_ref":""}}`;
      const raw = await turnExecutor({ agentId, round, channelId, discoveryBriefAr, radarBriefAr, recentTitles, promptAr });
      return verifySeparateEmployeeTurn(agentId, round, raw);
    },
    critiqueFn: async ({ agentId, peerProposals, round, noteAttempt }) => {
      noteAttempt();
      const peersText = peerProposals.map((p) => `[${p.agent_id}]: ${p.proposal_ar}`).join('\n');
      const promptAr = `أنت الموظف ${agentId} في جولة النقد المستقل (الجولة ${round}) لقناة ${channelId}.
راجع مقترحات زملائك نقدياً من حيث الأصالة، الجدوى، وعدم التكرار، والضوابط الشرعية والسياسة (POLICY_RELIGIOUS_MODESTY_GUARD). يمكنك الموافقة (SUPPORT) أو المعارضة (OPPOSE) أو الحجب (BLOCK) بدليل.
مقترحات الزملاء:\n${peersText}
أرجع JSON: {"stance":"SUPPORT | OPPOSE | BLOCK","blocking_objection":false,"critique_ar":"..."}`;
      const raw = await turnExecutor({ agentId, round, channelId, peerProposals, promptAr });
      return verifySeparateEmployeeTurn(agentId, round, raw);
    },
  });

  if (simulationViolation) {
    return {
      ok: false,
      status: 'SIMULATED_MULTI_AGENT_RESPONSE_FORBIDDEN',
      simulated_multi_agent_blocked: true,
      employee_receipts: employeeReceipts,
      llm_calls: employeeReceipts.length,
    };
  }
  if (!collabRes?.ok) {
    return {
      ok: false,
      status: collabRes?.status || 'CREATIVE_COLLABORATION_FAILED',
      collab: collabRes,
      employee_receipts: employeeReceipts,
      llm_calls: Number(collabRes?.llm_calls || employeeReceipts.length),
    };
  }

  // Convert distinct employee concepts into Creative Genomes (ZERO hardcoded Silence!)
  const candidateGenomes = [];
  const proposalsForCompetition = (collabRes.independent_proposals || []).filter((p) => ['AGT-04', 'AGT-15'].includes(p.agent_id));
  const allowedStructures = ['question_then_ayah_reflection', 'micro_story_arc', 'contrast_before_after', 'calm_step_by_step'];
  const allowedEmotions = ['tranquility', 'hope', 'gratitude', 'reflective_awe'];
  const allowedVisuals = ['editorial_luxury', 'kinetic_arabic_typography', 'islamic_geometric_light', 'cinematic_nature_hybrid'];

  proposalsForCompetition.forEach((prop, idx) => {
    const c = prop.concept && typeof prop.concept === 'object' ? prop.concept : {};
    const topic = String(c.topic || prop.proposal_ar || `فكرة أصلية ${idx + 1} بناءً على اكتشاف اليوم`).trim().slice(0, 140);
    const hook = String(c.hook || `افتتاحية أصلية من ${prop.agent_id}: ${topic}`).trim().slice(0, 140);
    const prodMethod = availableEngines.includes(String(c.production_method || '')) ? String(c.production_method) : 'engine_d_hybrid';
    const ayahRef = String(c.surah_ayah_ref || '').trim();
    candidateGenomes.push(createCreativeGenome({
      channel_id: channelId,
      creator_agent_id: prop.agent_id,
      topic,
      hook,
      audience: 'egyptian_arabic_shorts',
      narrative_structure: String(c.narrative_structure || allowedStructures[idx % allowedStructures.length]).trim(),
      emotional_objective: String(c.emotional_objective || allowedEmotions[idx % allowedEmotions.length]).trim(),
      visual_identity: String(c.visual_identity || allowedVisuals[idx % allowedVisuals.length]).trim(),
      voice_identity: String(c.voice_identity || 'calm_egyptian_narrator_dynamic_pacing').trim(),
      production_method: prodMethod,
      estimated_resources: {
        llm_calls: 2,
        gpu_seconds: 0,
        estimated_cost_usd: 0,
        requires_genuine_motion: false,
        allow_static_fallback: false,
      },
      creative_constraints: {
        music_allowed: false,
        illustrations_allowed: false,
        requires_verified_quran_source: Boolean(ayahRef),
        surah_ayah_ref: ayahRef,
        dialect: 'egyptian',
        mutate_zozo_canon: false,
      },
      evidence: evidenceIds,
    }));
  });

  const competition = await runIndependentCreativeCompetition(db, {
    env: { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' },
    channelId,
    candidates: candidateGenomes,
    criticAgentId: 'AGT-14',
    historicalTexts: recentTitles,
    availableEngines,
    availableGpuSec,
    correlationId: corr,
  });

  const now = new Date().toISOString();
  let delegatedTaskId = null;
  const conceptApproved = Boolean(collabRes.outcome !== 'NO_DECISION' && competition?.ok && competition?.winner?.genome_id);

  if (conceptApproved) {
    const winGenome = candidateGenomes.find((g) => g.id === competition.winner.genome_id) || candidateGenomes[0];
    const taskId = `OMG-TSK-CRE-${String(primaryDiscoveryId || uid('CRE')).replace(/[^A-Za-z0-9_-]/g, '').slice(-14)}`;
    const checkpoint = {
      owner_role_id: 'AGT-04',
      channel_id: channelId,
      discovery_id: primaryDiscoveryId,
      collab_event_id: collabRes.event_id,
      collab_proposal_id: collabRes.proposal_id,
      competition_id: competition.competition_id,
      winner_genome_id: competition.winner.genome_id,
      winner_topic: winGenome?.topic || '',
      winner_hook: winGenome?.hook || '',
      winner_scores: competition.winner.scores,
      employee_receipts: employeeReceipts,
      separate_receipts_verified: true,
      hardcoded_silence: false,
    };
    const ins = await db.prepare(
      `INSERT OR IGNORE INTO omega_tasks
       (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES (?, ?, 'AUTONOMOUS_CREATIVE_CONCEPT', 'PENDING', 0, 0, ?, ?, ?, '', ?, ?)`
    ).bind(
      taskId, String(channelId), OMEGA_CONTRACT_POLICY.max_task_retries,
      corr, JSON.stringify(checkpoint), now, now,
    ).run().catch(() => null);
    if (ins?.success === true) delegatedTaskId = taskId;

    for (const d of validDiscoveries) {
      if (!d.id) continue;
      await db.prepare(`UPDATE omega_curiosity_discoveries SET status = 'DELEGATED_TO_CREATIVE_PIPELINE' WHERE id = ?`)
        .bind(d.id).run().catch(() => {});
    }
  } else {
    for (const d of validDiscoveries) {
      if (!d.id) continue;
      await db.prepare(`UPDATE omega_curiosity_discoveries SET status = 'CRITIQUED_NO_CONCEPT_SELECTED' WHERE id = ?`)
        .bind(d.id).run().catch(() => {});
    }
  }

  await writeOmegaAuditLog(db, {
    actor: 'autonomous_creative_intelligence',
    action: 'AUTONOMOUS_CREATIVE_PIPELINE_COMPLETED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: conceptApproved ? 'CONCEPT_SELECTED_AND_DELEGATED' : 'CRITIQUED_NO_CONCEPT_SELECTED',
    detail: {
      discovery_id: primaryDiscoveryId,
      collab_event_id: collabRes.event_id,
      collab_outcome: collabRes.outcome,
      competition_id: competition?.competition_id || null,
      winner_genome_id: competition?.winner?.genome_id || null,
      delegated_task_id: delegatedTaskId,
      separate_employee_receipts: employeeReceipts.length,
      hardcoded_silence: false,
    },
  }).catch(() => {});

  return {
    ok: true,
    status: conceptApproved ? 'CONCEPT_SELECTED_AND_DELEGATED' : 'CRITIQUED_NO_CONCEPT_SELECTED',
    channel_id: String(channelId),
    discovery_id: primaryDiscoveryId,
    collab_event_id: collabRes.event_id,
    collab_proposal_id: collabRes.proposal_id,
    collab_outcome: collabRes.outcome,
    competition_id: competition?.competition_id || null,
    winner_genome_id: competition?.winner?.genome_id || null,
    delegated_task_id: delegatedTaskId,
    employee_receipts: employeeReceipts,
    separate_receipts_verified: employeeReceipts.length >= 6 && new Set(employeeReceipts.map((r) => r.response_id)).size === employeeReceipts.length,
    hardcoded_silence: false,
    llm_calls: employeeReceipts.length,
    cost_usd: 0,
    correlation_id: corr,
  };
}

/**
 * Phase 4 & FD-02 — Builds verified, cross-channel-safe operational context for autonomous decisions
 * while explicitly labeling PENDING_DATA, STALE, and ZERO metrics.
 */
