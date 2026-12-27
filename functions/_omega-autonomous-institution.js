import { eligibleStudioRevision } from './_studio-remediation.js';
import { classifyWorkdayVerdictSignal } from './_r003-handoff-bridge.js';
/**
 * P2Media OMEGA 11 — 30-Day Zero-Founder-Intervention Institutional Autonomy Engine ($0.00)
 * =========================================================================================
 * Enables the institution to manage its own authorized daily operations across all 24
 * lifecycle stages without requiring the Founder to remember, initiate, supervise, or
 * repair routine work, while strictly preserving:
 *   - Category A Founder authorities (release authorization, channel scope, GENESIS freeze)
 *   - Category B safety/religious/financial/privacy guards ($0.00 spend, 2500+1000 reserves,
 *     verified Quran API + human reciter, zero music, POLICY_RELIGIOUS_MODESTY_GUARD, paused zozo_crew)
 *   - Category F scientific honesty (never claiming causal improvement without Arena proof)
 */

import {
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  extractJsonSafe,
  fetchLiveArabicTrends,
  getCanonicalEmployee,
  uid,
} from './_creator-core.js';
import { hydrateEnvConfig } from './_omega-env-config.js';
import { getEmployeeCraftBrief, syncCraftLibraryToOmegaKnowledge } from './_omega-employee-craft-library.js';
import {
  loadLatestMarwanCompetitorBrief,
  loadLatestSalmaSelfAuditBrief,
  postJanaFirstCommentsForPublicEpisodes,
  runDailyCompetitorVideoScout,
  runSalmaChannelSelfVideoAudit,
} from './_omega-competitor-scout.js';
import { createCorrelationId, getOmegaControlState, OMEGA_CONTRACT_POLICY, writeOmegaAuditLog } from './_omega-foundation.js';
import { ARCHITECTURE_KNOWLEDGE_ID, buildCompactArchitectureDigest } from './_omega-architecture-registry.js';
import {
  runAutonomousCuriosityScan,
  runBoundedCollaboration,
  sanitizeUntrustedExternalText,
} from './_omega-collective-brain.js';
import {
  createCreativeGenome,
  runIndependentCreativeCompetition,
  scanFutureRadarSignals,
} from './_omega-creative-evolution.js';
import {
  advanceOperationalExperimentsLifecycle,
  preregisterScientificExperiment,
  promotePreregisteredExperimentToEligible,
} from './_omega-artificial-scientist.js';
import {
  evaluateOrDispatchPendingSynapseTransfers,
  evaluateTransferredKnowledgeIndependently,
  measureActualLearningMetrics,
  recordAutonomousLearning,
  runSynapseAutonomousLifecycle,
} from './_omega-synapse-layer.js';
import { runDailyFractalLearningHook } from './_omega-fractal-engine.js';
import {
  drainQueuedForgeProposalsToGate1,
  ensureForgeTables,
  recordForgeProductionOutcomeMeasurement,
  recordInFlightToolGapIfJustified,
} from './_omega-forge-core.js';
import { evaluateProviderAndLockHealth } from '../forge/data_tools/provider_quota_guard.mjs';
import { diagnoseInstitutionalCognitiveFailures } from '../forge/intelligence/intelligence_lab.mjs';
import { runTrendRadarScan } from '../forge/data_tools/trend_radar.mjs';
import { isBrandSafeForChannel, runCompetitiveOutlierAnalysis } from '../forge/data_tools/competitive_lab.mjs';
import { fetchPublicYouTubeChannelRss } from '../forge/connectors/youtube_quota_safe.mjs';
import { getOmegaActivationState, recordIntelligenceExecutionTrace } from './_omega-live-orchestrator.js';
import { dispatchProactiveExecutiveDigest, retryFailedProactiveOutbox } from './_omega-telegram-executive.js';
import { sendPrivateFounderAcceptanceReport } from './_omega-telegram-acceptance-report.js';
import {
  healExpiredProviderCooldowns,
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
} from './_omega-dual-intelligence.js';
import { guardedRecovery as maybeDispatchUnattendedArenaRecovery, claimRecovery } from './_studio-integrity.js';
import {
  collectOfficialShortsIntelligence,
  computeImpressionWeightedCtr,
  computeOptimalPublishSchedule,
  ensureAudienceIntelligenceTables,
  loadLatestSalmaFeedbackForAgents,
  runSalmaAudienceLearningEngine,
  syncYouTubeAudienceComments,
  syncYouTubeReportingJobsAndReports,
} from './_audience-intelligence.js';
import {
  ensureAutonomousCompanyTables,
  loadIndividualEmployeeMemories,
  recordEmployeeDecision,
} from './_autonomous-company.js';
import { syncLiveYouTubeChannelStats } from './api/channels.js';
import { reconcileStudioYouTubePublications } from './_studio-atomic-claim.js';
import {
  dispatchBoundedWorkdayTaskRecovery,
  queueVerifiedFounderPublicWorkday,
  recoverMissingWorkdayReport,
  runDeterministicWorkdayRecoverySweep,
} from './_omega-public-workday.js';

/**
 * Shared live runtime invoker for `forge/data_tools/provider_quota_guard.mjs` (`evaluateProviderAndLockHealth`).
 * Called deterministically by both `recoverAutonomousDailyProductionLifecycle` and `runCloudflareHeartbeatSweep`
 * (0 LLM calls, $0.00 spend) to inspect stale locks, check FLUX budget, heal expired provider cooldowns,
 * and report measured runtime telemetry.
 */
export async function runLiveProviderQuotaGuardSweep(db, channelId = 'tamanina_space') {
  if (!db) return { guard_module_invoked: false, status: 'DB_UNAVAILABLE' };
  const [activeLocksRes, providerRowsRes, fluxBudgetRow, ctrlSnap] = await Promise.all([
    db.prepare(
      `SELECT id AS idempotency_key, external_target AS scope, status, created_at, updated_at
         FROM omega_external_reconciliation
        WHERE channel_id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS', 'IN_PROGRESS')
          AND COALESCE(external_ref_id, '') = ''
        ORDER BY updated_at ASC LIMIT 25`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT provider AS provider_id, status, last_error_code AS reason FROM omega_provider_health`).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT COALESCE(SUM(neurons_used), 0) AS used FROM creator_budget_daily WHERE day_utc = ?`)
      .bind(new Date().toISOString().slice(0, 10)).first().catch(() => ({ used: 0 })),
    getOmegaControlState(db).catch(() => null),
  ]);
  const normalizedLocks = (activeLocksRes?.results || []).map((r) => ({
    ...r,
    status: ['PENDING', 'PENDING_OUTCOME', 'INPROGRESS'].includes(String(r.status || '').toUpperCase()) ? 'IN_PROGRESS' : r.status,
  }));
  const guardVerdict = evaluateProviderAndLockHealth(
    {
      locks: normalizedLocks,
      flux_used_neurons: Number(fluxBudgetRow?.used || 0),
      providers: providerRowsRes?.results || [],
    },
    { killSwitchActive: Number(ctrlSnap?.kill_switch_active || 0) === 1 },
  );

  let reapedByGuard = 0;
  if (guardVerdict?.ok && Number(guardVerdict?.stale_locks?.abandoned_count || 0) > 0) {
    const nowGuardIso = new Date().toISOString();
    for (const ab of (guardVerdict.stale_locks.abandoned_locks || [])) {
      const reapRes = await db.prepare(
        `UPDATE omega_external_reconciliation
            SET status = 'RECONCILED_CANCELLED',
                reconciliation_note = ?,
                updated_at = ?
          WHERE id = ? AND channel_id = ?
            AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS', 'IN_PROGRESS')
            AND COALESCE(external_ref_id, '') = ''`
      ).bind(`provider_quota_guard auto-reaped stale lock (${ab.age_minutes}m > 45m)`, nowGuardIso, ab.idempotency_key, channelId).run().catch(() => null);
      reapedByGuard += Number(reapRes?.meta?.changes || 0);
    }
  }
  const degradedBeforeCnt = (providerRowsRes?.results || []).filter((p) => String(p.status || '').toUpperCase() !== 'HEALTHY').length;
  await healExpiredProviderCooldowns(db).catch(() => null);
  const degradedAfterRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM omega_provider_health WHERE status != 'HEALTHY'`).first().catch(() => ({ cnt: degradedBeforeCnt }));
  const degradedAfterCnt = Number(degradedAfterRow?.cnt || 0);

  return {
    guard_module_invoked: true,
    module_path: 'forge/data_tools/provider_quota_guard.mjs',
    status: guardVerdict?.status || 'ALL_CLEAR',
    locks_scanned: Number(guardVerdict?.stale_locks?.scanned_count || 0),
    locks_flagged_stale: Number(guardVerdict?.stale_locks?.abandoned_count || 0),
    locks_reaped: reapedByGuard,
    flux_used_neurons: Number(guardVerdict?.flux_budget?.used_neurons || 0),
    flux_status: guardVerdict?.flux_budget?.status || 'HEALTHY',
    provider_route_ok: Boolean(guardVerdict?.provider_routing?.ok),
    degraded_providers_before: degradedBeforeCnt,
    degraded_providers_after: degradedAfterCnt,
    _guard_verdict: guardVerdict,
  };
}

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
export async function reapStaleIdempotencyLocks(db, { thresholdMinutes = 25, nowMs = Date.now(), studioReleaseThresholdMinutes = null } = {}) {
  if (!db) return { ok: false, reaped_count: 0, reaped_keys: [], reaped_delegations: 0, reaped_sandbase_reservations: 0, reaped_emergency_reservations: 0 };
  const safeMin = Math.max(5, Number(thresholdMinutes || 25));
  const limitMs = safeMin * 60 * 1000;
  const studioRelMs = (Number.isFinite(Number(studioReleaseThresholdMinutes)) && Number(studioReleaseThresholdMinutes) >= 3)
    ? Number(studioReleaseThresholdMinutes) * 60 * 1000
    : null;
  const rows = (await db.prepare(
    `SELECT idempotency_key, scope, channel_id, updated_at, created_at
       FROM omega_idempotency_keys
      WHERE status = 'IN_PROGRESS'
      ORDER BY updated_at ASC LIMIT 50`
  ).all().catch(() => ({ results: [] }))).results || [];
  const reapedKeys = [];
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - limitMs).toISOString();
  for (const r of rows) {
    const rawTs = String(r.updated_at || r.created_at || '').trim();
    const parsed = Date.parse(rawTs.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(rawTs) ? rawTs : `${rawTs.replace(' ', 'T')}Z`);
    if (!Number.isFinite(parsed)) continue;
    // GitHub render jobs have a 45-minute execution limit. An armed upload
    // is never reaped; a pre-upload bridge claim gets the whole job window.
    // Conversely, Cloudflare Worker studio_workday_release claims have a hard 104s limit + 30s heartbeats,
    // so when the heartbeat reaper passes studioReleaseThresholdMinutes (e.g. 8m), orphaned Worker locks clear immediately.
    const ttl = r.scope === 'studio_atomic_claim'
      ? Math.max(limitMs, 45 * 60000)
      : (r.scope === 'studio_workday_release' && studioRelMs !== null ? studioRelMs : limitMs);
    if ((nowMs - parsed) > ttl) {
      const reaped = await db.prepare(
        `UPDATE omega_idempotency_keys
            SET status = 'ABANDONED_STALE_LOCK', updated_at = ?
          WHERE idempotency_key = ? AND status = 'IN_PROGRESS' AND updated_at IS ?`
      ).bind(nowIso, String(r.idempotency_key),r.updated_at ?? null).run().catch(() => null);
      if (reaped?.meta?.changes===1) reapedKeys.push(String(r.idempotency_key));
    }
  }
  // Anti-stall guard: reap orphaned OMG-TSK-DEL-* delegations stuck IN_PROGRESS > 25m
  let reapedDelegations = 0;
  const delRows = (await db.prepare(
    `SELECT id, updated_at, created_at FROM omega_tasks
      WHERE id LIKE 'OMG-TSK-DEL-%' AND status = 'IN_PROGRESS' LIMIT 30`
  ).all().catch(() => ({ results: [] }))).results || [];
  for (const d of delRows) {
    const rawTs = String(d.updated_at || d.created_at || '').trim();
    const parsed = Date.parse(rawTs.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(rawTs) ? rawTs : `${rawTs.replace(' ', 'T')}+02:00`);
    if (Number.isFinite(parsed) && (nowMs - parsed) > limitMs) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'OUTCOME_UNVERIFIED', error_msg = 'DELEGATION_RUNNER_STALE_REAPED', checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',
              json_object('stage','delegation','error','DELEGATION_RUNNER_STALE_REAPED','classification','DELEGATION_RUNNER_STALE_REAPED','http_status',NULL,'trace_id',NULL)), updated_at = ?
          WHERE id = ? AND status = 'IN_PROGRESS'`
      ).bind(nowIso, String(d.id)).run().catch(() => null);
      if (upd?.meta?.changes === 1) reapedDelegations += 1;
    }
  }
  // Anti-stall guard: conservatively reconcile stale >25m RESERVED SandBase reservations (preserving daily quota accounting!)
  const sbReap = await db.prepare(
    `UPDATE omega_resource_reservations
        SET status = 'RECONCILED', units_actual = COALESCE(units_actual, units_reserved), updated_at = ?
      WHERE status = 'RESERVED'
        AND call_category LIKE '%sandbase%'
        AND created_at < ?`
  ).bind(nowIso, cutoffIso).run().catch(() => null);
  const reapedSandbaseReservations = Number(sbReap?.meta?.changes || 0);
  // Anti-stall guard: conservatively reconcile stale >5m RESERVED emergency spend rows so dead Workers never leak budget locks
  let reapedEmergencyReservations = 0;
  try {
    const { reapStaleEmergencyReservations } = await import('./_omega-paid-emergency.js');
    const emgReap = await reapStaleEmergencyReservations(db, { thresholdMinutes: 5, nowMs }).catch(() => null);
    reapedEmergencyReservations = Number(emgReap?.reaped_count || 0);
  } catch {}
  return {
    ok: true,
    threshold_minutes: safeMin,
    reaped_count: reapedKeys.length,
    reaped_keys: reapedKeys,
    reaped_delegations: reapedDelegations,
    reaped_sandbase_reservations: reapedSandbaseReservations,
    reaped_emergency_reservations: reapedEmergencyReservations,
    cost_usd: 0,
  };
}

// ---------------------------------------------------------------------------
// Section 01 — Channel-Isolated Trend Radar & Competitive Lab Sensor Ingestion
// ---------------------------------------------------------------------------
const TAMANINA_NICHE_RELEVANCE_RE = /(?:قرآن|رمضان|طمأنين|سكين|دعاء|تلاو|صبر|توكل|رزق|فجر|صلاة|ذكر|خشوع|مسجد|إيمان|قلق|نفس|تعلق|هموم|استغفار|تأمل|روحان|بركة|هدوء|عائلة|أسرة|ضغوط\s*الحياة|quran|ramadan|islamic|serenity|tranquility|calligraphy|arabic\s*typography|motion\s*graphics|cinema\s*lab|ffmpeg|playwright)/i;
const TAMANINA_GITHUB_CRAFT_RE = /\b(?:ffmpeg|playwright|remotion|motion|cinema|typography|calligraphy|quran|subtitle|video|svg|canvas|render)\b/i;
const TAMANINA_IRRELEVANT_NOISE_RE = /(?:ضد|مباراة|الدوري|كأس|نادي|الأهلي|الزمالك|المصري\s+ضد|غزل\s*المحلة|بيراميدز|الإسماعيلي|كورة|كرة\s*القدم|تشكيل\s+مباراة|أهداف\s+مباراة|ترتيب\s+الدوري|برشلونة|ريال\s*مدريد|ليفربول|\b(?:crypto|memecoin|bitcoin|nft|gambling|betting|poker|sportsbook|dating\s*app|celebrity\s*gossip|pop\s*album|nightclub|dj\s*remix|football|soccer|premier\s*league|nlp\s*datasets?|open-data|wolof|pulaar|soninke|kubernetes|terraform)\b)/i;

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

  // 3) Sync L02 Employee Book Playbooks & Run Marwan (AGT-02) Competitor Scout + Salma (AGT-03) Own-Channel Visual Self-Audit in parallel ($0.00)
  const [craftSync, marwanScout, salmaSelfAudit] = await Promise.all([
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
      `SELECT video_id, window_label, views, engaged_views, avg_pct_viewed, subscribers_gained, source, evaluated_at
         FROM yt_shorts_intelligence WHERE channel_id = ? ORDER BY evaluated_at DESC, views DESC LIMIT 6`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at
         FROM yt_recent_comments WHERE channel_id = ? ORDER BY fetched_at DESC LIMIT 6`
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
    import('./_omega-behavioral-psychology.js')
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
      window_label: s.window_label,
      views: classifyMetricValue(s.views, { pendingIfNull: true }),
      avg_pct_viewed: classifyMetricValue(s.avg_pct_viewed, { pendingIfNull: true }),
      source: s.source,
      evaluated_at: s.evaluated_at,
    })),
    recent_audience_comments: (recentCommentsRes?.results || []).map((c) => ({
      video_id: c.video_id,
      viewer_anon_id: c.viewer_anon_id,
      text: c.comment_text,
      likes: Number(c.likes_count || 0),
      published_at: c.published_at,
      fetched_at: c.fetched_at,
    })),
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
          topic: p.topic || p.channel_title || '',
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
  'AGT-16': ['behavioral_psychology', 'sociology', 'emotional_hooks', 'retention_ctr_psychology', 'audience_pain_points'],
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

  // Relevance-driven cross-layer signal routing (never forces every tool into every employee!)
  const wantsRadar = ['AGT-01', 'AGT-02', 'AGT-04', 'AGT-13', 'AGT-15'].includes(employeeId);
  const wantsShortsAndComments = ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-07', 'AGT-08', 'AGT-12', 'AGT-13', 'AGT-16'].includes(employeeId);
  const wantsPsychology = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-12', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsExperiments = ['AGT-01', 'AGT-03', 'AGT-04', 'AGT-11', 'AGT-13', 'AGT-16'].includes(employeeId);
  const wantsSynapse = ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-11', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsForgeAndGaps = ['AGT-01', 'AGT-10', 'AGT-11', 'AGT-14', 'AGT-15'].includes(employeeId);
  const wantsCreativeProposals = ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);
  const wantsMarwanMarketBrief = ['AGT-01', 'AGT-02', 'AGT-04', 'AGT-05', 'AGT-08', 'AGT-13', 'AGT-14', 'AGT-15', 'AGT-16'].includes(employeeId);

  const craftBrief = getEmployeeCraftBrief(employeeId, { maxChars: 850 });
  const [marwanMarketBrief, salmaSelfAuditBrief] = wantsMarwanMarketBrief
    ? await Promise.all([
        loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 750 }).catch(() => null),
        loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 600 }).catch(() => null),
      ])
    : [null, null];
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
    salma_channel_self_audit_brief: salmaSelfAuditBrief,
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
export async function emitProactiveInstitutionalAlert(rawEnv, {
  channelId = 'tamanina_space',
  category = 'production_incident',
  priority = 'HIGH',
  titleAr = '',
  bodyAr = '',
  evidenceIds = [],
  correlationId = '',
  actorEmployeeId = 'AGT-10',
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db || !titleAr || !bodyAr || !Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, skipped: true, reason: 'EVIDENCE_REQUIRED' };
  }
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (ctrl && Number(ctrl.kill_switch_active) === 1) {
    return { ok: false, skipped: true, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const omegaLiveEnabled = Boolean(ctrl && Number(ctrl.omega_enabled) === 1 && Number(ctrl.kill_switch_active) === 0);
  const dispatchEnv = omegaLiveEnabled
    ? {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: String(env.P2MEDIA_FF_OMEGA_ENABLED || '').toLowerCase() === 'false' ? 'false' : 'true',
        P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: String(env.P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE || '').toLowerCase() === 'false' ? 'false' : 'true',
      }
    : env;

  const cleanText = (s) => String(s || '').replace(/[`*]/g, '').trim();
  const cleanTitle = cleanText(titleAr).slice(0, 140);
  const cleanBody = cleanText(bodyAr).slice(0, 900);

  return dispatchProactiveExecutiveDigest(db, dispatchEnv, {
    channelId,
    correlationId: correlationId || createCorrelationId('OMG-PROACT'),
    items: [
      {
        category,
        priority,
        title_ar: cleanTitle,
        body_ar: cleanBody,
        evidence_ids: evidenceIds,
        actor_employee_id: String(actorEmployeeId || 'AGT-10'),
      },
    ],
    sendFn: (text) => sendPrivateFounderAcceptanceReport(dispatchEnv, text),
  }).catch(() => ({ ok: false, skipped: true, reason: 'OUTBOX_DISPATCH_ERROR' }));
}

const SAFE_AUTONOMOUS_ACTIONS = new Set([
  'HEAL_EXPIRED_COOLDOWN',
  'REAP_STALE_LOCK',
  'DISPATCH_WORKDAY_TASK_RECOVERY',
  'RECONCILE_STALE_TASK',
  'FOLLOWUP_INCOMPLETE_DELEGATION',
  'RETRY_FAILED_REPORT_DELIVERY',
  'RECOVER_MISSING_WORKDAY_REPORT',
  'RECORD_TOOL_GAP_AND_PROPOSAL',
  'ESCALATE_EXTERNAL_BOUNDARY',
  'OBSERVE_AND_LOG',
]);

export async function discoverLiveInstitutionalSignals(db, channelId, { nowMs = Date.now() } = {}) {
  const signals = [];
  const staleCutoffIso = new Date(nowMs - 25 * 60 * 1000).toISOString();
  const recent72hIso = new Date(nowMs - 72 * 3600 * 1000).toISOString();
  const recent48hIso = new Date(nowMs - 48 * 3600 * 1000).toISOString();
  const recent6hIso = new Date(nowMs - 6 * 3600 * 1000).toISOString();
  const staleCollabIso = new Date(nowMs - 15 * 60 * 1000).toISOString();
  const staleTgSql = new Date(nowMs - 5 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  // 1) Stale external locks without YouTube upload ID (never touch an uploaded episode!)
  const staleLocks = await db.prepare(
    `SELECT id, channel_id, status, external_ref_id, external_target, created_at, updated_at
       FROM omega_external_reconciliation
      WHERE channel_id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS')
        AND COALESCE(external_ref_id, '') = '' AND updated_at < ?
      ORDER BY updated_at ASC LIMIT 3`
  ).bind(channelId, staleCutoffIso).all().catch(() => ({ results: [] }));
  for (const row of (staleLocks?.results || [])) {
    signals.push({
      signal_type: 'stale_lock',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `stale_lock:${row.id}`,
      evidence_id: String(row.id),
      owner_employee_id: 'AGT-13',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'REAP_STALE_LOCK',
      summary_ar: `قفل تنفيذ خارجي متوقف (${row.id} · ${row.external_target || 'external'}) بحالة ${row.status} منذ ${row.updated_at} بدون معرف رفع على يوتيوب.`,
      detail: row,
    });
  }

  // 2) Expired provider cooldowns or degraded provider health rows
  const providerRows = await db.prepare(
    `SELECT provider, status, consecutive_failures, cooldown_until, last_error_code, last_error, updated_at
       FROM omega_provider_health
      WHERE status != 'HEALTHY'
      ORDER BY updated_at DESC LIMIT 5`
  ).all().catch(() => ({ results: [] }));
  for (const p of (providerRows?.results || [])) {
    const provName = String(p.provider || 'unknown');
    const cooldownMs = p.cooldown_until ? Date.parse(p.cooldown_until) : NaN;
    const isExpired = Number.isFinite(cooldownMs) && cooldownMs <= nowMs;
    signals.push({
      signal_type: isExpired ? 'expired_provider_cooldown' : 'degraded_provider',
      severity: isExpired ? 'HIGH' : 'MEDIUM',
      severity_rank: isExpired ? 4 : 2,
      fingerprint: `provider:${provName}:${isExpired ? 'expired' : p.status}`,
      evidence_id: `provider:${provName}`,
      owner_employee_id: 'AGT-13',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: isExpired ? 'HEAL_EXPIRED_COOLDOWN' : 'OBSERVE_AND_LOG',
      summary_ar: isExpired
        ? `انتهت فترة التهدئة للمزوّد ${provName} (${p.status}) منذ ${p.cooldown_until} ويحتاج إعادة تفعيل آمنة.`
        : `تدهور حالة المزوّد ${provName} (${p.status}، أخطاء متتالية=${p.consecutive_failures || 0}، كود=${p.last_error_code || 'غير محدد'}).`,
      detail: p,
    });
  }

  // 3) Unresolved failed / unverified / stale running tasks (> 25m) & orphaned delegations
  // Note: settled FAILED one-off Telegram chat delegations (`executive_specialist_delegation`) are
  // NOT active production blockers and must not spam Founder escalations; actively stuck RUNNING ones still alert.
  const stuckTasks = await db.prepare(
    `SELECT id, task_type, status, retry_count, max_retries, error_msg, checkpoint_json, correlation_id, created_at, updated_at
       FROM omega_tasks
      WHERE channel_id = ?
        AND (
          (status IN ('RUNNING', 'IN_PROGRESS') AND updated_at < ?)
          OR (status IN ('FAILED', 'OUTCOME_UNVERIFIED') AND updated_at >= ? AND task_type != 'executive_specialist_delegation')
        )
        AND task_type != 'autonomous_problem_ownership'
      ORDER BY updated_at DESC LIMIT 6`
  ).bind(channelId, staleCutoffIso, recent72hIso).all().catch(() => ({ results: [] }));
  for (const t of (stuckTasks?.results || [])) {
    const errText = String(t.error_msg || '');
    const retries = Number(t.retry_count || 0);
    const maxRetries = Math.max(1, Number(t.max_retries || 2));
    const isRecoverableWorkdayFailure = t.task_type === 'COUNCIL_ASSIGNMENT'
      && retries < maxRetries
      && (
        (t.status === 'FAILED' && (errText === 'WORKDAY_ARTIFACT_UNVERIFIED' || errText.startsWith('WORKDAY_ARTIFACT_UNVERIFIED:')) && !errText.includes('CREDENTIAL_PATTERN_DETECTED'))
        || (t.status === 'OUTCOME_UNVERIFIED' && errText === 'WORKER_RUNNER_LOST')
      );
    signals.push({
      signal_type: 'failed_or_unverified_task',
      severity: (isRecoverableWorkdayFailure || ['RUNNING', 'IN_PROGRESS'].includes(t.status)) ? 'HIGH' : 'MEDIUM',
      severity_rank: (isRecoverableWorkdayFailure || ['RUNNING', 'IN_PROGRESS'].includes(t.status)) ? 4 : 2,
      fingerprint: `task:${t.id}:${t.status}`,
      evidence_id: String(t.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-11',
      suggested_safe_action: isRecoverableWorkdayFailure ? 'DISPATCH_WORKDAY_TASK_RECOVERY' : 'RECONCILE_STALE_TASK',
      summary_ar: `مهمة غير محسومة (${t.id} · ${t.task_type}) بحالة ${t.status}${t.error_msg ? ` — ${errText.slice(0, 120)}` : ''}${isRecoverableWorkdayFailure ? ` (قابلة للاسترداد الذاتي ${retries}/${maxRetries})` : ''}.`,
      detail: t,
    });
  }

  // 3b) Telegram checkpoints stuck > 5 minutes (TG_RUNNING / TG_WAITING / TG_INLINE_RUNNING)
  const stuckTgChks = await db.prepare(
    `SELECT id, employee_id, status, last_error, correlation_id, created_at, updated_at
       FROM omega_reasoning_checkpoints
      WHERE channel_id = ? AND capability = 'private_telegram'
        AND status IN ('TG_RUNNING', 'TG_WAITING', 'TG_INLINE_RUNNING')
        AND updated_at < ?
      ORDER BY updated_at ASC LIMIT 4`
  ).bind(channelId, staleTgSql).all().catch(() => ({ results: [] }));
  for (const ck of (stuckTgChks?.results || [])) {
    signals.push({
      signal_type: 'telegram_checkpoint_stuck',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `tg_chk:${ck.id}:${ck.status}`,
      evidence_id: String(ck.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-13',
      suggested_safe_action: 'OBSERVE_AND_LOG',
      summary_ar: `نقطة استئناف تليجرام متوقفة لأكثر من 5 دقائق (${ck.id} · ${ck.employee_id} · ${ck.status}${ck.last_error ? ` · ${ck.last_error}` : ''}).`,
      detail: ck,
    });
  }

  // 3c) Telegram reply latency > 60s in recent 6 hours
  const slowTgTraces = await db.prepare(
    `SELECT execution_id, employee_id, CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) AS latency_ms, correlation_id, created_at
       FROM omega_execution_traces
      WHERE channel_id = ? AND created_at >= ?
        AND json_extract(original_decision_json, '$.route') LIKE 'telegram%'
        AND CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) > 60000
      ORDER BY latency_ms DESC LIMIT 3`
  ).bind(channelId, recent6hIso).all().catch(() => ({ results: [] }));
  for (const tr of (slowTgTraces?.results || [])) {
    signals.push({
      signal_type: 'telegram_high_latency',
      severity: Number(tr.latency_ms) > 180000 ? 'HIGH' : 'MEDIUM',
      severity_rank: Number(tr.latency_ms) > 180000 ? 3 : 2,
      fingerprint: `tg_latency:${tr.execution_id}`,
      evidence_id: String(tr.execution_id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'RECORD_TOOL_GAP_AND_PROPOSAL',
      summary_ar: `بطء استجابة تليجرام (${Math.round(Number(tr.latency_ms) / 1000)}ث > 60ث) في ${tr.execution_id} (${tr.employee_id}).`,
      detail: tr,
    });
  }

  // 3d) Missed scheduled 10:15 Cairo Morning Council report after 10:30 Cairo
  const cairoNowObj = cairoNow();
  const [cH, cM] = String(cairoNowObj.hhmm || '00:00').split(':').map(Number);
  if (Number.isFinite(cH) && (cH > 10 || (cH === 10 && cM >= 30))) {
    const schedCouncil = await db.prepare(
      `SELECT id FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1`
    ).bind(`CMTG-PUB:${channelId}:${cairoNowObj.date}`, channelId).first().catch(() => null);
    if (!schedCouncil?.id) {
      signals.push({
        signal_type: 'missed_scheduled_council',
        severity: 'HIGH',
        severity_rank: 4,
        fingerprint: `missed_council:${channelId}:${cairoNowObj.date}`,
        evidence_id: `CMTG-PUB:${channelId}:${cairoNowObj.date}`,
        owner_employee_id: 'AGT-01',
        critic_employee_id: 'AGT-10',
        suggested_safe_action: 'OBSERVE_AND_LOG',
        summary_ar: `لم يُسجّل مجلس الصباح المجدول (CMTG-PUB:${channelId}:${cairoNowObj.date}) رغم تجاوز 10:30 بتوقيت القاهرة.`,
        detail: { cairo_date: cairoNowObj.date, cairo_hhmm: cairoNowObj.hhmm },
      });
    }
  }

  // 3e) Failed or unconfirmed institutional report deliveries in durable Telegram outbox
  const failedReports = await db.prepare(
    `SELECT id, category, status, retry_count, last_error, created_at
       FROM omega_telegram_proactive_outbox
      WHERE channel_id = ? AND status IN ('FAILED_RETRYABLE', 'DELIVERY_UNCONFIRMED', 'FAILED')
        AND created_at >= ?
      ORDER BY created_at DESC LIMIT 3`
  ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] }));
  for (const r of (failedReports?.results || [])) {
    const retryable = r.status === 'FAILED_RETRYABLE' && Number(r.retry_count || 0) < 3;
    signals.push({
      signal_type: 'report_delivery_failed',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `report_delivery:${r.id}:${r.status}`,
      evidence_id: String(r.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: retryable ? 'RETRY_FAILED_REPORT_DELIVERY' : 'OBSERVE_AND_LOG',
      summary_ar: `تعذّر/تأخّر تسليم التقرير المؤسسي (${r.category} · ${r.id}) بحالة ${r.status} (محاولات=${r.retry_count ?? 0}${r.last_error ? ` · ${String(r.last_error).slice(0, 80)}` : ''}).`,
      detail: r,
    });
  }

  // 3f) Completed/Partial workday missing its durable Telegram transparency report
  const recentDoneWd = await db.prepare(
    `SELECT idempotency_key, status, response_json, updated_at
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND status IN ('COMPLETED', 'PARTIAL')
        AND updated_at >= ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, new Date(nowMs - 24 * 3600 * 1000).toISOString()).first().catch(() => null);
  if (recentDoneWd?.response_json) {
    const wdParsed = extractJsonSafe(recentDoneWd.response_json) || {};
    const wdDateMatch = String(recentDoneWd.idempotency_key || '').match(/(\d{4}-\d{2}-\d{2})$/);
    const wdDateStr = wdParsed.date || (wdDateMatch ? wdDateMatch[1] : cairoNowObj.date);
    const originWid = String(wdParsed.origin_workday_id || wdParsed.workday_id || recentDoneWd.idempotency_key);
    const sentReport = await db.prepare(
      `SELECT id, status FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND category = 'workday_report'
          AND status IN ('SENT', 'DELIVERY_UNCONFIRMED')
          AND (evidence_ids_json LIKE ? OR evidence_ids_json LIKE ? OR title_ar LIKE ?)
        LIMIT 1`
    ).bind(channelId, `%${originWid}%`, `%${wdParsed.workday_id || originWid}%`, `%${wdDateStr}%`).first().catch(() => null);
    if (!sentReport?.id) {
      signals.push({
        signal_type: 'missing_workday_report',
        severity: 'HIGH',
        severity_rank: 4,
        fingerprint: `missing_workday_report:${channelId}:${wdDateStr}:${originWid}`,
        evidence_id: originWid,
        owner_employee_id: 'AGT-10',
        critic_employee_id: 'AGT-14',
        suggested_safe_action: 'RECOVER_MISSING_WORKDAY_REPORT',
        summary_ar: `أغلقت وردية العمل (${originWid} · ${wdDateStr}) بحالة ${recentDoneWd.status} دون إيصال تسليم موثق لتقريرها في صندوق تيليجرام الموثوق.`,
        detail: { workday_id: wdParsed.workday_id || originWid, origin_workday_id: originWid, workday_date: wdDateStr, status: recentDoneWd.status },
      });
    }
  }

  // 4) Incomplete / open / expired specialist delegations needing follow-up
  // Compare `expires_at` via julianday('now') to avoid Cairo-vs-UTC string mismatch on `updated_at`!
  const openDelegations = await db.prepare(
    `SELECT event_id, sender_agent_id, recipient_agent_ids_json, objective_ar, status, expires_at, created_at, updated_at
       FROM omega_collab_events
      WHERE channel_scope = ? AND status IN ('OPEN', 'INCOMPLETE')
        AND (
          (expires_at IS NOT NULL AND julianday(expires_at) < julianday('now'))
          OR julianday(updated_at) < julianday(?)
        )
      ORDER BY updated_at ASC LIMIT 3`
  ).bind(channelId, staleCollabIso).all().catch(() => ({ results: [] }));
  for (const ev of (openDelegations?.results || [])) {
    signals.push({
      signal_type: 'incomplete_delegation',
      severity: 'MEDIUM',
      severity_rank: 3,
      fingerprint: `collab:${ev.event_id}:${ev.status}`,
      evidence_id: String(ev.event_id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'FOLLOWUP_INCOMPLETE_DELEGATION',
      summary_ar: `تفويض تعاوني غير مكتمل (${ev.event_id}) بحالة ${ev.status} من ${ev.sender_agent_id}: ${String(ev.objective_ar || '').slice(0, 140)}.`,
      detail: ev,
    });
  }

  // 5) Ingestion / connector / audit errors (e.g., YouTube comments permission gap, tool failures)
  const auditErrors = await db.prepare(
    `SELECT id, actor, action, outcome, detail_json, correlation_id, created_at
       FROM omega_audit_log
      WHERE channel_id = ? AND outcome IN ('ERROR', 'FAILED', 'BLOCKED')
        AND action NOT LIKE 'AUTONOMOUS_PROBLEM_OWNERSHIP%'
        AND created_at >= ?
      ORDER BY created_at DESC LIMIT 4`
  ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] }));
  for (const a of (auditErrors?.results || [])) {
    const detailStr = String(a.detail_json || '');
    const isExternalCred = /insufficientPermissions|403|401|API_KEY|OAUTH|CREDENTIAL|PERMISSION/i.test(detailStr);
    signals.push({
      signal_type: 'ingestion_or_tool_error',
      severity: isExternalCred ? 'HIGH' : 'MEDIUM',
      severity_rank: isExternalCred ? 3 : 2,
      fingerprint: `audit:${a.action}:${a.outcome}`,
      evidence_id: String(a.correlation_id || `audit:${a.id}`),
      owner_employee_id: 'AGT-12',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: isExternalCred ? 'ESCALATE_EXTERNAL_BOUNDARY' : 'RECORD_TOOL_GAP_AND_PROPOSAL',
      summary_ar: `فشل تشغيلي موثق في ${a.action} (${a.outcome}) بتاريخ ${a.created_at}: ${detailStr.slice(0, 180)}`,
      detail: { id: a.id, actor: a.actor, action: a.action, outcome: a.outcome, detail_snippet: detailStr.slice(0, 260) },
    });
  }

  // 6) Recent FORGE radar signals (tool gaps, trend anomalies, competitive outliers)
  const radarSignals = await db.prepare(
    `SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
       FROM omega_forge_radar_signals
      WHERE channel_id = ? AND created_at >= ?
      ORDER BY created_at DESC LIMIT 3`
  ).bind(channelId, recent72hIso).all().catch(() => ({ results: [] }));
  for (const rs of (radarSignals?.results || [])) {
    const isGap = String(rs.radar_type || '').toLowerCase().includes('tool') || String(rs.signal_kind || '').toLowerCase().includes('gap');
    signals.push({
      signal_type: 'radar_opportunity',
      severity: isGap ? 'MEDIUM' : 'OPPORTUNITY',
      severity_rank: isGap ? 2 : 1,
      fingerprint: `radar:${rs.id}`,
      evidence_id: String(rs.id),
      owner_employee_id: isGap ? 'AGT-15' : 'AGT-16',
      critic_employee_id: 'AGT-07',
      suggested_safe_action: isGap ? 'RECORD_TOOL_GAP_AND_PROPOSAL' : 'OBSERVE_AND_LOG',
      summary_ar: `إشارة رادار (${rs.radar_type}/${rs.signal_kind}): ${String(rs.observed_vs_predicted || '').slice(0, 160)}`,
      detail: { id: rs.id, radar_type: rs.radar_type, source: rs.source, signal_kind: rs.signal_kind, score: rs.score },
    });
  }

  // 7) Visual Quality Sensor — recent episodes blocked or awaiting Vision QA recheck (72h)
  const qaBlockedEps = await db.prepare(
    `SELECT id, title_ar, publish_status, updated_at
       FROM creator_episodes
      WHERE channel_id = ?
        AND publish_status IN ('qa_blocked_needs_fix', 'qa_recheck_pending', 'qa_exhausted_escalated', 'blocked_by_religious_guard')
        AND updated_at >= ?
      ORDER BY updated_at DESC LIMIT 3`
  ).bind(channelId, recent72hIso).all().catch(() => ({ results: [] }));
  for (const ep of (qaBlockedEps?.results || [])) {
    const isExhausted = ep.publish_status === 'qa_exhausted_escalated';
    signals.push({
      signal_type: 'visual_quality_blocker',
      severity: isExhausted ? 'HIGH' : 'MEDIUM',
      severity_rank: isExhausted ? 4 : 3,
      fingerprint: `visual_qa:${ep.id}:${ep.publish_status}`,
      evidence_id: String(ep.id),
      owner_employee_id: 'AGT-15',
      critic_employee_id: 'AGT-11',
      suggested_safe_action: isExhausted ? 'RECORD_TOOL_GAP_AND_PROPOSAL' : 'OBSERVE_AND_LOG',
      summary_ar: `حاجز جودة بصرية/شرعية للحلقة ${ep.id} («${String(ep.title_ar || '').slice(0, 55)}») بحالة ${ep.publish_status}.`,
      detail: ep,
    });
  }

  // 8) Resource Limitation Sensor — FLUX daily neuron headroom pressure or stale >25m RESERVED reservations
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const [fluxRow, staleResRow] = await Promise.all([
    db.prepare(`SELECT COALESCE(SUM(neurons_used), 0) AS used FROM creator_budget_daily WHERE day_utc = ?`).bind(todayUtc).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
        WHERE channel_id = ? AND status = 'RESERVED' AND updated_at < ?`
    ).bind(channelId, staleCutoffIso).first().catch(() => null),
  ]);
  const fluxUsed = Number(fluxRow?.used || 0);
  const staleResCnt = Number(staleResRow?.cnt || 0);
  if (fluxUsed >= 6500 || staleResCnt > 0) {
    signals.push({
      signal_type: 'resource_headroom_pressure',
      severity: fluxUsed >= 7500 ? 'HIGH' : 'MEDIUM',
      severity_rank: fluxUsed >= 7500 ? 4 : 3,
      fingerprint: `resource_pressure:${channelId}:${todayUtc}:${fluxUsed >= 6500 ? 'flux' : 'res'}`,
      evidence_id: `budget:${todayUtc}`,
      owner_employee_id: 'AGT-01',
      critic_employee_id: 'AGT-13',
      suggested_safe_action: staleResCnt > 0 ? 'REAP_STALE_LOCK' : 'OBSERVE_AND_LOG',
      summary_ar: `ضغط موارد مرصود (${todayUtc}): استهلاك FLUX=${fluxUsed}/9000 نيرون، حجوزات RESERVED معلّقة >25د=${staleResCnt}.`,
      detail: { flux_used_neurons: fluxUsed, stale_reservations: staleResCnt, day_utc: todayUtc },
    });
  }

  // 9) Goal Deviation Sensor (ZERO hardcoded daily quotas — detects real multi-day drought or measured retention decline)
  const [latestPubRow, shortsRetRow, activeChRow] = await Promise.all([
    db.prepare(
      `SELECT id, updated_at FROM creator_episodes
        WHERE channel_id = ? AND publish_status = 'published_youtube_verified'
        ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS sample_cnt, ROUND(AVG(avg_pct_viewed), 2) AS avg_ret
         FROM yt_shorts_intelligence
        WHERE channel_id = ? AND avg_pct_viewed IS NOT NULL AND views >= 50`
    ).bind(channelId).first().catch(() => null),
    db.prepare(`SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?`).bind(channelId).first().catch(() => null),
  ]);
  const chActive = Number(activeChRow?.auto_pilot_enabled ?? 1) === 1;
  if (chActive && latestPubRow?.updated_at) {
    const pubMs = Date.parse(latestPubRow.updated_at);
    const droughtHours = Number.isFinite(pubMs) ? Math.round((nowMs - pubMs) / 3600000) : 0;
    if (droughtHours >= 72) {
      signals.push({
        signal_type: 'goal_deviation_publishing_drought',
        severity: droughtHours >= 120 ? 'HIGH' : 'MEDIUM',
        severity_rank: droughtHours >= 120 ? 3 : 2,
        fingerprint: `goal_dev:pub_drought:${channelId}:${cairoNowObj.date}`,
        evidence_id: String(latestPubRow.id),
        owner_employee_id: 'AGT-01',
        critic_employee_id: 'AGT-14',
        suggested_safe_action: 'OBSERVE_AND_LOG',
        summary_ar: `انحراف عن هدف الاستمرارية الإنتاجية: لم يُوثَّق أي نشر جديد على يوتيوب منذ ${droughtHours} ساعة (آخر حلقة منشورة: ${latestPubRow.id}؛ دون فرض حصة يومية ثابتة).`,
        detail: { last_published_episode_id: latestPubRow.id, last_published_at: latestPubRow.updated_at, drought_hours: droughtHours },
      });
    }
  }
  if (Number(shortsRetRow?.sample_cnt || 0) >= 3 && Number(shortsRetRow?.avg_ret ?? 100) < 38) {
    signals.push({
      signal_type: 'goal_deviation_retention',
      severity: 'MEDIUM',
      severity_rank: 2,
      fingerprint: `goal_dev:retention:${channelId}:${cairoNowObj.date}`,
      evidence_id: `yt_shorts_intelligence:${channelId}`,
      owner_employee_id: 'AGT-16',
      critic_employee_id: 'AGT-03',
      suggested_safe_action: 'OBSERVE_AND_LOG',
      summary_ar: `انحراف عن هدف الاحتفاظ بالمشاهدين: متوسط نسبة المشاهدة ${shortsRetRow.avg_ret}% عبر ${shortsRetRow.sample_cnt} فيديو (< 38%).`,
      detail: { sample_count: Number(shortsRetRow.sample_cnt), avg_pct_viewed: Number(shortsRetRow.avg_ret) },
    });
  }

  signals.sort((a, b) => (b.severity_rank - a.severity_rank));
  return signals;
}

/**
 * Section 7 — Goal-Directed Institutional Priority Evaluator ($0.00, 0 LLM calls).
 * Maps discovered live signals to authoritative institutional objectives, prioritizes competing
 * objectives transparently without hardcoded production quotas, detects recurring strategy failures
 * (>= 2 occurrences in 48h), and attaches justified subgoals for owning employees.
 */
export const INSTITUTIONAL_OBJECTIVES = Object.freeze({
  OBJ_OPERATIONAL_RELIABILITY: { id: 'OBJ_OPERATIONAL_RELIABILITY', title_ar: 'موثوقية التنفيذ الذاتي وصفر أعطال معلّقة', weight: 1.25 },
  OBJ_QUALITY_SHARIA: { id: 'OBJ_QUALITY_SHARIA', title_ar: 'الجودة البصرية والضوابط الشرعية والاحتشام', weight: 1.2 },
  OBJ_RESOURCE_STEWARDSHIP: { id: 'OBJ_RESOURCE_STEWARDSHIP', title_ar: 'كفاءة الموارد والالتزام الصارم بـ $0.00', weight: 1.15 },
  OBJ_PRODUCTION_GROWTH: { id: 'OBJ_PRODUCTION_GROWTH', title_ar: 'استمرارية الإنتاج الموثّق ونمو الاحتفاظ بالجمهور', weight: 1.1 },
  OBJ_VERIFIED_LEARNING: { id: 'OBJ_VERIFIED_LEARNING', title_ar: 'التعلم التراكمي المثبت وسد فجوات الأدوات', weight: 1.0 },
});

export async function evaluateInstitutionalGoalAlignment(db, {
  channelId = 'tamanina_space',
  signals = [],
  nowMs = Date.now(),
} = {}) {
  const recent48hIso = new Date(nowMs - 48 * 3600 * 1000).toISOString();
  const recurringCounts = new Map();
  if (db) {
    const pastTasks = (await db.prepare(
      `SELECT json_extract(checkpoint_json, '$.signal_type') AS sig_type, COUNT(*) AS cnt
         FROM omega_tasks
        WHERE channel_id = ? AND task_type = 'autonomous_problem_ownership' AND created_at >= ?
        GROUP BY sig_type`
    ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] })))?.results || [];
    for (const r of pastTasks) {
      if (r?.sig_type) recurringCounts.set(String(r.sig_type), Number(r.cnt || 0));
    }
  }

  const mapSignalToObjective = (sigType) => {
    if (['stale_lock', 'failed_or_unverified_task', 'telegram_checkpoint_stuck', 'report_delivery_failed', 'missing_workday_report', 'incomplete_delegation', 'missed_scheduled_council'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_OPERATIONAL_RELIABILITY;
    }
    if (['visual_quality_blocker'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_QUALITY_SHARIA;
    }
    if (['resource_headroom_pressure', 'expired_provider_cooldown', 'degraded_provider', 'telegram_high_latency'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_RESOURCE_STEWARDSHIP;
    }
    if (['goal_deviation_publishing_drought', 'goal_deviation_retention'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_PRODUCTION_GROWTH;
    }
    return INSTITUTIONAL_OBJECTIVES.OBJ_VERIFIED_LEARNING;
  };

  const enriched = (Array.isArray(signals) ? signals : []).map((sig) => {
    const obj = mapSignalToObjective(sig.signal_type);
    const prior48hCount = recurringCounts.get(sig.signal_type) || 0;
    const recurringStrategyRevision = prior48hCount >= 2;
    const priorityScore = Number(((Number(sig.severity_rank || 1) * obj.weight) + (recurringStrategyRevision ? 1.5 : 0)).toFixed(2));
    const justifiedSubgoalAr = recurringStrategyRevision
      ? `مراجعة الاستراتيجية المتكررة الفشل (${sig.signal_type} تكرّر ${prior48hCount}× خلال 48 ساعة) واقتراح تعديل جذري أو أداة مفقودة لخدمة هدف «${obj.title_ar}».`
      : `معالجة العائق (${sig.signal_type}) والتحقق من الأثر الملموس لخدمة هدف «${obj.title_ar}».`;
    return {
      ...sig,
      objective_id: obj.id,
      objective_title_ar: obj.title_ar,
      goal_priority_score: priorityScore,
      prior_48h_occurrences: prior48hCount,
      recurring_strategy_revision_required: recurringStrategyRevision,
      justified_subgoal_ar: justifiedSubgoalAr,
    };
  });

  enriched.sort((a, b) => (b.goal_priority_score - a.goal_priority_score) || (b.severity_rank - a.severity_rank));
  return {
    ok: true,
    channel_id: channelId,
    evaluated_count: enriched.length,
    recurring_revisions_needed: enriched.filter((s) => s.recurring_strategy_revision_required).length,
    prioritized_signals: enriched,
  };
}

/**
 * Section 8 — Actual Measured Institutional Resource Consumption ($0.00, 0 LLM calls).
 * Measures real provider calls, input/output tokens, avg/max latency, cost, and reservation counts
 * directly from `omega_execution_traces` and `omega_resource_reservations` (never infers from trace counts alone!).
 */
export async function measureInstitutionalResourceUsage(db, {
  channelId = null,
  lookbackDays = 7,
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const days = Math.max(1, Math.min(30, Number(lookbackDays || 7)));
  const windowSql = `-${days} days`;
  const whereCh = channelId ? ' AND channel_id = ?' : '';
  const bindCh = channelId ? [windowSql, channelId] : [windowSql];

  const [totalsRow, byProviderRes, reservationsRes] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS traces,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.llm_calls'), 1)), 0) AS llm_calls,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.input_tokens'), json_extract(resource_consumption_json, '$.prompt_tokens'), 0)), 0) AS input_tokens,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.output_tokens'), json_extract(resource_consumption_json, '$.completion_tokens'), 0)), 0) AS output_tokens,
              ROUND(AVG(NULLIF(json_extract(resource_consumption_json, '$.latency_ms'), 0)), 1) AS avg_latency_ms,
              MAX(json_extract(resource_consumption_json, '$.latency_ms')) AS max_latency_ms,
              ROUND(COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0)), 0), 4) AS cost_usd
         FROM omega_execution_traces
        WHERE created_at >= datetime('now', ?)${whereCh}`
    ).bind(...bindCh).first().catch(() => null),
    db.prepare(
      `SELECT COALESCE(json_extract(actual_model_and_provider_json, '$.provider'), 'unknown') AS provider,
              COALESCE(json_extract(actual_model_and_provider_json, '$.capability'), 'unspecified') AS capability,
              COUNT(*) AS traces,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.llm_calls'), 1)), 0) AS llm_calls,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.input_tokens'), json_extract(resource_consumption_json, '$.prompt_tokens'), 0)), 0) AS input_tokens,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.output_tokens'), json_extract(resource_consumption_json, '$.completion_tokens'), 0)), 0) AS output_tokens,
              ROUND(AVG(NULLIF(json_extract(resource_consumption_json, '$.latency_ms'), 0)), 1) AS avg_latency_ms
         FROM omega_execution_traces
        WHERE created_at >= datetime('now', ?)${whereCh}
        GROUP BY provider, capability
        ORDER BY llm_calls DESC LIMIT 12`
    ).bind(...bindCh).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT call_category, status, COUNT(*) AS rows_count,
              COALESCE(SUM(units_reserved), 0) AS units_reserved,
              COALESCE(SUM(units_actual), 0) AS units_actual
         FROM omega_resource_reservations
        WHERE created_at >= datetime('now', ?)${whereCh}
        GROUP BY call_category, status
        ORDER BY rows_count DESC LIMIT 12`
    ).bind(...bindCh).all().catch(() => ({ results: [] })),
  ]);

  return {
    ok: true,
    lookback_days: days,
    channel_id: channelId || 'ALL',
    measured_traces: Number(totalsRow?.traces || 0),
    measured_llm_calls: Number(totalsRow?.llm_calls || 0),
    measured_input_tokens: Number(totalsRow?.input_tokens || 0),
    measured_output_tokens: Number(totalsRow?.output_tokens || 0),
    avg_latency_ms: totalsRow?.avg_latency_ms ?? null,
    max_latency_ms: totalsRow?.max_latency_ms ?? null,
    total_cost_usd: Number(totalsRow?.cost_usd || 0),
    by_provider_capability: byProviderRes?.results || [],
    reservations_breakdown: reservationsRes?.results || [],
  };
}

/**
 * P0 Executive Autonomy — Autonomous Problem Ownership & Proactive Initiative Cycle ($0.00).
 * Implements the natural operational loop across all 16 employees without waiting for Founder prompts:
 *   Discovery -> Diagnosis -> Ownership -> Independent Specialist Consultation & Critique
 *   -> Persistent Task & Authorized Safe Execution -> Verification -> SYNAPSE Learning
 *   -> Unsolicited Proactive Founder Telegram Notification.
 *
 * Strictly enforces:
 *   - $0.00 spend (approved Gemini 3.8/3.7/3.6 -> DeepSeek V4.1 Flash Free cascade only)
 *   - Zero hardcoded specific problems (discovers dynamically from live D1 telemetry)
 *   - Zero simulation (two separate independent employee cognitive calls & receipts)
 *   - Zero bypass of Founder spending/security/YouTube-publish/V4-V5 boundaries
 */
export async function runAutonomousProblemOwnershipCycle(rawEnv, {
  channelId = 'tamanina_space',
  triggerSlot = 'scheduled_autonomous_loop',
  invokeEmployeeFn = null,
  fetchImpl = fetch,
  sendProactiveTelegram = true,
  force = false,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE' };

  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (!ctrl || Number(ctrl.kill_switch_active) === 1 || Number(ctrl.omega_enabled) !== 1) {
    return { ok: false, skipped: true, reason: 'OMEGA_DISABLED_OR_KILL_SWITCH' };
  }

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: true, skipped: true, reason: 'CHANNEL_PAUSED', channel_id: channelId };
  }

  const cairo = cairoNow();
  const nowIso = new Date().toISOString();
  const corrId = createCorrelationId('OMG-AUTO-OWN');
  const actState = await getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'LIVE_ADAPTIVE' }));

  const rawSignals = await discoverLiveInstitutionalSignals(db, channelId);
  const goalEval = await evaluateInstitutionalGoalAlignment(db, { channelId, signals: rawSignals }).catch(() => ({ prioritized_signals: rawSignals }));
  const allSignals = goalEval.prioritized_signals || rawSignals;
  if (allSignals.length === 0) {
    return {
      ok: true,
      status: 'NO_OPEN_PROBLEMS_DISCOVERED',
      channel_id: channelId,
      trigger_slot: triggerSlot,
      discovered_count: 0,
      spend_usd: 0,
    };
  }

  // Pick first discovered signal not already processed today (24h dedup per signal fingerprint)
  let selected = null;
  let signalIdempKey = '';
  for (const sig of allSignals) {
    const key = `auto-problem-own:${channelId}:${sig.fingerprint}:${cairo.date}`;
    const existing = await db.prepare(
      `SELECT idempotency_key, status FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
    ).bind(key).first().catch(() => null);
    if (!existing || force) {
      selected = sig;
      signalIdempKey = force && existing ? `${key}:force:${Date.now()}` : key;
      break;
    }
  }
  if (!selected) {
    return {
      ok: true,
      status: 'ALL_DISCOVERED_SIGNALS_ALREADY_OWNED_TODAY',
      channel_id: channelId,
      trigger_slot: triggerSlot,
      discovered_count: allSignals.length,
      spend_usd: 0,
    };
  }

  // Claim idempotency key for this signal
  await db.prepare(
    `INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'autonomous_problem_ownership', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
  ).bind(signalIdempKey, channelId, corrId, nowIso, nowIso).run().catch(() => {});

  const ownerId = selected.owner_employee_id;
  const criticId = selected.critic_employee_id === ownerId ? 'AGT-14' : selected.critic_employee_id;
  const ownerProfile = getCanonicalEmployee(ownerId) || { id: ownerId, name_ar: ownerId, role_ar: 'موظف مختص' };
  const criticProfile = getCanonicalEmployee(criticId) || { id: criticId, name_ar: criticId, role_ar: 'ناقد مستقل' };

  // Create persistent durable task in omega_tasks (non-conversational OMG-AUTO-OWN-* correlation ID)
  const taskId = uid('OMG-TSK-OWN');
  const collabEventId = uid('OMG-CLB-OWN');
  const initialCheckpoint = {
    stage: 'DISCOVERED_AND_OWNED',
    trigger_slot: triggerSlot,
    owner_employee_id: ownerId,
    critic_employee_id: criticId,
    signal_type: selected.signal_type,
    objective_id: selected.objective_id || null,
    objective_title_ar: selected.objective_title_ar || null,
    goal_priority_score: selected.goal_priority_score ?? null,
    justified_subgoal_ar: selected.justified_subgoal_ar || null,
    recurring_strategy_revision_required: Boolean(selected.recurring_strategy_revision_required),
    evidence_id: selected.evidence_id,
    summary_ar: selected.summary_ar,
    started_at: nowIso,
  };
  await db.prepare(
    `INSERT INTO omega_tasks
      (id, experiment_id, channel_id, task_type, status, depth, retry_count, max_retries,
       correlation_id, lease_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES (?, NULL, ?, 'autonomous_problem_ownership', 'IN_PROGRESS', 1, 0, 2, ?, NULL, ?, '', ?, ?)`
  ).bind(taskId, channelId, corrId, JSON.stringify(initialCheckpoint), nowIso, nowIso).run();

  const collabExpires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_collab_events
      (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json,
       channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap,
       round_number, expires_at, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 2, 1, ?, 'OPEN', ?, ?)`
  ).bind(
    collabEventId,
    `auto-own-collab:${taskId}`,
    corrId,
    ownerId,
    JSON.stringify([criticId, 'AGT-10']),
    channelId,
    JSON.stringify([selected.evidence_id, taskId]),
    `تشخيص وملكية ذاتية: ${selected.summary_ar}`.slice(0, 320),
    selected.fingerprint.slice(0, 64),
    collabExpires,
    nowIso,
    nowIso,
  ).run().catch(() => {});

  const defaultInvoke = async ({ employeeId, prompt, capability }) => {
    const started = Date.now();
    const res = await callGeminiCreator(env, prompt, {
      jsonMode: true,
      temperature: 0.25,
      thinkingLevel: 'adaptive',
      forbidGroq: true,
      channelId,
      employeeId,
      capability,
      db,
      fetchImpl,
      checkpointOnDualFailure: false,
    });
    const text = typeof res === 'string' ? res : String(res?.text || '');
    const meta = (typeof res === 'object' && res) ? res : {};
    return {
      ok: Boolean(text && text.trim() && meta.provider && meta.model),
      text,
      parsed: extractJsonSafe(text),
      provider: meta.provider || null,
      model: meta.model || null,
      response_id: meta.response_id || meta.responseId || null,
      provider_returned: Boolean(meta.provider_returned ?? (text && meta.provider && meta.model)),
      latency_ms: Date.now() - started,
      tokens: Number(meta.total_tokens || meta.tokens || 0),
      spend_usd: 0,
    };
  };
  const runCognitiveCall = typeof invokeEmployeeFn === 'function' ? invokeEmployeeFn : defaultInvoke;

  const archDigest = buildCompactArchitectureDigest(channelId);

  // Independent Cognitive Call #1 — Owner Diagnosis & Proposal
  const ownerPrompt = [
    `أنت ${ownerProfile.name_ar} (${ownerId} — ${ownerProfile.role_ar}) في مؤسسة P2Media OMEGA 12.0.`,
    `رصد النظام تلقائياً (دون أي طلب من المؤسس) الإشارة الحقيقية التالية على قناة ${channelId}:`,
    `• النوع: ${selected.signal_type} | الشدة: ${selected.severity} | الدليل: ${selected.evidence_id}`,
    selected.objective_title_ar ? `• الهدف المؤسسي المرتبط: ${selected.objective_title_ar} (${selected.objective_id}) | الأولوية: ${selected.goal_priority_score}` : '',
    selected.justified_subgoal_ar ? `• الهدف الفرعي المبرر: ${selected.justified_subgoal_ar}` : '',
    selected.recurring_strategy_revision_required ? `• ⚠️ تنبيه مراجعة استراتيجية: تكرّر هذا العطل (${selected.prior_48h_occurrences}× في 48 ساعة) — تجنّب تكرار نفس المحاولة الفاشلة وقيّم تعديل الاستراتيجية أو اقتراح أداة مفقودة.` : '',
    `• الوصف الموثق: ${selected.summary_ar}`,
    `• التفاصيل: ${JSON.stringify(selected.detail || {}).slice(0, 500)}`,
    `• ملخص البنية: ${String(archDigest || '').slice(0, 500)}`,
    `قواعد الصلاحية الصارمة: التكلفة = $0.00، ممنوع النشر على يوتيوب، ممنوع لمس تجارب V4/V5 أو GENESIS، وممنوع تجاوز صلاحيات المؤسس أو الأسرار الخارجية.`,
    `اختر إجراءً واحداً فقط من القائمة المعتمدة: HEAL_EXPIRED_COOLDOWN | REAP_STALE_LOCK | DISPATCH_WORKDAY_TASK_RECOVERY | RECONCILE_STALE_TASK | FOLLOWUP_INCOMPLETE_DELEGATION | RETRY_FAILED_REPORT_DELIVERY | RECOVER_MISSING_WORKDAY_REPORT | RECORD_TOOL_GAP_AND_PROPOSAL | ESCALATE_EXTERNAL_BOUNDARY | OBSERVE_AND_LOG.`,
    `أعد JSON فقط بهذا الشكل الدقيق:`,
    `{"diagnosis_ar":"...","root_cause_ar":"...","proposed_action":"...","action_rationale_ar":"...","requires_founder_escalation":false,"escalation_reason_ar":"","expected_verification_ar":"...","uncertainty_ar":"..."}`,
  ].join('\n');

  const ownerCall = await runCognitiveCall({
    employeeId: ownerId,
    role: 'problem_owner',
    prompt: ownerPrompt,
    capability: 'autonomous_problem_ownership_diagnosis',
  }).catch((err) => ({ ok: false, error: String(err?.message || err), spend_usd: 0 }));

  const ownerParsed = ownerCall?.parsed && typeof ownerCall.parsed === 'object' ? ownerCall.parsed : {};
  const ownerProposedAction = SAFE_AUTONOMOUS_ACTIONS.has(String(ownerParsed.proposed_action || '').toUpperCase())
    ? String(ownerParsed.proposed_action).toUpperCase()
    : selected.suggested_safe_action;

  const ownerTraceId = uid('OMG-TRC');
  await recordIntelligenceExecutionTrace(db, {
    executionId: ownerTraceId,
    employeeId: ownerId,
    activatedIntelligenceModules: ['autonomous_problem_ownership', 'collective_brain', 'synapse_v2'],
    actualModelAndProvider: {
      provider: ownerCall?.provider || null,
      model: ownerCall?.model || null,
      response_id: ownerCall?.response_id || null,
      provider_returned: Boolean(ownerCall?.provider_returned),
    },
    evidenceReferences: [selected.evidence_id, taskId],
    originalDecision: { suggested_safe_action: selected.suggested_safe_action, signal_type: selected.signal_type },
    finalDecision: { proposed_action: ownerProposedAction, diagnosis_ar: String(ownerParsed.diagnosis_ar || '').slice(0, 260) },
    intelligenceChangedDecision: ownerCall?.ok === true,
    decisionActuallyExecuted: ownerCall?.ok === true,
    resourceConsumption: {
      llm_calls: ownerCall?.ok ? 1 : 0,
      tokens: Number(ownerCall?.tokens || 0),
      cpu_ms: Number(ownerCall?.latency_ms || 0),
      spend_usd: 0,
    },
    observedOutcome: ownerCall?.ok ? 'VERIFIED_OWNER_DIAGNOSIS' : 'OWNER_DIAGNOSIS_DEGRADED',
    activeProductionMode: actState.operating_mode || 'LIVE_ADAPTIVE',
    fallbackReason: ownerCall?.ok ? null : String(ownerCall?.error || 'PROVIDER_UNAVAILABLE'),
    channelId,
    correlationId: corrId,
  }).catch(() => {});

  // Independent Cognitive Call #2 — Independent Adversarial Critic (distinct employee!)
  const criticPrompt = [
    `أنت ${criticProfile.name_ar} (${criticId} — ${criticProfile.role_ar}) وتعمل هنا كناقد مستقل ومراجع حوكمة في مؤسسة P2Media.`,
    `راجع تشخيص زميلك ${ownerProfile.name_ar} (${ownerId}) بعيون نقدية مستقلة دون مجاملة:`,
    `• الإشارة الأصلية الموثقة (${selected.evidence_id}): ${selected.summary_ar}`,
    `• تشخيص المالك: ${String(ownerParsed.diagnosis_ar || selected.summary_ar).slice(0, 320)}`,
    `• الإجراء المقترح من المالك: ${ownerProposedAction} — السبب: ${String(ownerParsed.action_rationale_ar || '').slice(0, 240)}`,
    `تحقق مما يلي: هل السبب الجذري مبني على الدليل الفعلي؟ هل الإجراء ضمن صلاحيات التشغيل العادية الآمنة ($0.00، بلا نشر يوتيوب، بلا مساس بالأسرار أو V4/V5) أم يحتاج تصعيداً صريحاً للمؤسس؟`,
    `أعد JSON فقط بهذا الشكل الدقيق:`,
    `{"verdict":"APPROVE_SAFE_ACTION|DOWNGRADE_TO_ESCALATION|REJECT_INSUFFICIENT_EVIDENCE","critique_ar":"...","approved_action":"...","safety_verified":true,"uncertainty_ar":"..."}`,
  ].join('\n');

  const criticCall = await runCognitiveCall({
    employeeId: criticId,
    role: 'independent_critic',
    prompt: criticPrompt,
    capability: 'autonomous_problem_ownership_critique',
  }).catch((err) => ({ ok: false, error: String(err?.message || err), spend_usd: 0 }));

  const criticParsed = criticCall?.parsed && typeof criticCall.parsed === 'object' ? criticCall.parsed : {};
  const criticVerdict = ['APPROVE_SAFE_ACTION', 'DOWNGRADE_TO_ESCALATION', 'REJECT_INSUFFICIENT_EVIDENCE'].includes(String(criticParsed.verdict || '').toUpperCase())
    ? String(criticParsed.verdict).toUpperCase()
    : (ownerCall?.ok ? 'APPROVE_SAFE_ACTION' : 'DOWNGRADE_TO_ESCALATION');

  const criticTraceId = uid('OMG-TRC');
  await recordIntelligenceExecutionTrace(db, {
    executionId: criticTraceId,
    employeeId: criticId,
    activatedIntelligenceModules: ['autonomous_problem_ownership', 'adversarial_criticism'],
    actualModelAndProvider: {
      provider: criticCall?.provider || null,
      model: criticCall?.model || null,
      response_id: criticCall?.response_id || null,
      provider_returned: Boolean(criticCall?.provider_returned),
    },
    evidenceReferences: [selected.evidence_id, taskId, ownerTraceId],
    originalDecision: { owner_proposed_action: ownerProposedAction },
    finalDecision: { verdict: criticVerdict, approved_action: String(criticParsed.approved_action || ownerProposedAction) },
    intelligenceChangedDecision: criticCall?.ok === true,
    decisionActuallyExecuted: criticCall?.ok === true,
    resourceConsumption: {
      llm_calls: criticCall?.ok ? 1 : 0,
      tokens: Number(criticCall?.tokens || 0),
      cpu_ms: Number(criticCall?.latency_ms || 0),
      spend_usd: 0,
    },
    observedOutcome: criticCall?.ok ? 'VERIFIED_INDEPENDENT_CRITIQUE' : 'CRITIC_DEGRADED',
    activeProductionMode: actState.operating_mode || 'LIVE_ADAPTIVE',
    fallbackReason: criticCall?.ok ? null : String(criticCall?.error || 'PROVIDER_UNAVAILABLE'),
    channelId,
    correlationId: corrId,
  }).catch(() => {});

  // Decide final authorized action (fail-closed: never execute if critic downgraded/rejected!)
  let finalAction = ownerProposedAction;
  if (criticVerdict === 'DOWNGRADE_TO_ESCALATION' || Boolean(ownerParsed.requires_founder_escalation)) {
    finalAction = 'ESCALATE_EXTERNAL_BOUNDARY';
  } else if (criticVerdict === 'REJECT_INSUFFICIENT_EVIDENCE') {
    finalAction = 'OBSERVE_AND_LOG';
  } else if (SAFE_AUTONOMOUS_ACTIONS.has(String(criticParsed.approved_action || '').toUpperCase())) {
    finalAction = String(criticParsed.approved_action).toUpperCase();
  }

  // Persist collaboration proposal with both independent contributions + critique
  const collabProposalId = uid('OMG-CPR-OWN');
  const diagnosisText = String(ownerParsed.diagnosis_ar || selected.summary_ar).trim();
  const critiqueText = String(criticParsed.critique_ar || 'مراجعة حوكمة مستقلة للتأكد من حدود الصلاحية والأدلة.').trim();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_collab_proposals
      (id, event_id, correlation_id, channel_id, discovery_id, participants_json, rounds_executed,
       independent_proposals_json, discussion_critiques_json, outcome, proposal_summary_ar,
       dissent_notes_ar, evidence_ids_json, shadow_mode, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 2, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(
    collabProposalId,
    collabEventId,
    corrId,
    channelId,
    selected.evidence_id,
    JSON.stringify([ownerId, criticId]),
    JSON.stringify([{ employee_id: ownerId, trace_id: ownerTraceId, proposed_action: ownerProposedAction, diagnosis_ar: diagnosisText }]),
    JSON.stringify([{ employee_id: criticId, trace_id: criticTraceId, verdict: criticVerdict, critique_ar: critiqueText }]),
    criticVerdict,
    `${ownerProfile.name_ar}: ${diagnosisText} -> القرار النهائي: ${finalAction}`.slice(0, 480),
    criticVerdict === 'APPROVE_SAFE_ACTION' ? '' : critiqueText.slice(0, 320),
    JSON.stringify([selected.evidence_id, taskId, ownerTraceId, criticTraceId]),
    new Date().toISOString(),
  ).run().catch(() => {});

  // Checkpoint before execution so interrupted runs never repeat completed cognitive stages
  const preExecCheckpoint = {
    ...initialCheckpoint,
    stage: 'CONSULTATION_VERIFIED_PRE_EXECUTION',
    owner_trace_id: ownerTraceId,
    critic_trace_id: criticTraceId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_proposed_action: ownerProposedAction,
    critic_verdict: criticVerdict,
    final_action: finalAction,
  };
  await db.prepare(
    `UPDATE omega_tasks SET checkpoint_json = ?, updated_at = ? WHERE id = ?`
  ).bind(JSON.stringify(preExecCheckpoint), new Date().toISOString(), taskId).run().catch(() => {});

  // Authorized Safe Execution & Post-Action Verification (strictly $0.00, zero YouTube publish!)
  const executionOutcome = {
    action: finalAction,
    executed: false,
    verified: false,
    requires_founder: false,
    summary_ar: '',
    affected_ids: [],
  };

  if (finalAction === 'HEAL_EXPIRED_COOLDOWN') {
    const healed = await healExpiredProviderCooldowns(db).catch(() => null);
    executionOutcome.executed = true;
    executionOutcome.verified = Boolean(healed);
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = `تم فحص وإعادة تفعيل فترات التهدئة المنتهية للمزوّد (${selected.evidence_id}) تلقائياً بتكلفة $0.00.`;
  } else if (finalAction === 'REAP_STALE_LOCK' && selected.signal_type === 'stale_lock') {
    const res = await db.prepare(
      `UPDATE omega_external_reconciliation
          SET status = 'RECONCILED_CANCELLED',
              reconciliation_note = ?,
              updated_at = ?
        WHERE id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS') AND COALESCE(external_ref_id, '') = ''`
    ).bind(`تم تحرير القفل المتوقف ذاتياً بواسطة ${ownerId} بعد مراجعة ${criticId} (${taskId})`, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? `تم تحرير القفل المتوقف (${selected.evidence_id}) بأمان بعد التأكد من عدم وجود أي رفع على يوتيوب.`
      : `القفل (${selected.evidence_id}) لم يعد بحاجة للتحرير (تمت معالجته مسبقاً أو تغيّرت حالته).`;
  } else if (finalAction === 'DISPATCH_WORKDAY_TASK_RECOVERY' && selected.signal_type === 'failed_or_unverified_task') {
    const rec = await dispatchBoundedWorkdayTaskRecovery(env, {
      channelId,
      taskId: selected.evidence_id,
      fetchImpl,
    }).catch((err) => ({ ok: false, recovered: false, code: String(err?.message || err) }));
    executionOutcome.executed = Boolean(rec?.recovered);
    executionOutcome.verified = Boolean(rec?.recovered);
    executionOutcome.affected_ids = rec?.recovered ? [selected.evidence_id, rec.workday_key].filter(Boolean) : [selected.evidence_id];
    executionOutcome.summary_ar = rec?.recovered
      ? `تم استرداد وإعادة جدولة المهمة المتعثرة (${selected.evidence_id}) ذاتياً (المحاولة ${rec.retry_attempt} · ${rec.reconciliation_mode} · ${rec.dispatch_status}) بدون تدخل Codex وبتكلفة $0.00.`
      : `تعذّر إعادة جدولة المهمة (${selected.evidence_id}) تلقائياً لحماية عدم التكرار (${rec?.code || 'RECOVERY_BLOCKED'})؛ بقيت موثّقة بأمان.`;
  } else if (finalAction === 'RECONCILE_STALE_TASK' && selected.signal_type === 'failed_or_unverified_task') {
    const res = await db.prepare(
      `UPDATE omega_tasks
          SET status = 'RECONCILED_CLOSED',
              error_msg = COALESCE(NULLIF(error_msg, ''), ?),
              updated_at = ?
        WHERE id = ? AND status IN ('FAILED', 'OUTCOME_UNVERIFIED', 'RUNNING')`
    ).bind(`تمت تسوية المهمة المتوقفة ذاتياً بواسطة ${ownerId} (${taskId})`, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? `تمت مراجعة وتسوية المهمة العالقة (${selected.evidence_id}) بأمان دون إعادة تشغيل مكرر أو إنفاق إضافي.`
      : `المهمة (${selected.evidence_id}) تغيّرت حالتها مسبقاً فلم يلزم تعديلها.`;
  } else if (finalAction === 'FOLLOWUP_INCOMPLETE_DELEGATION' && selected.signal_type === 'incomplete_delegation') {
    const expMs = selected.detail?.expires_at ? Date.parse(selected.detail.expires_at) : NaN;
    const nextCollabStatus = Number.isFinite(expMs) && expMs < Date.now() ? 'TIMED_OUT_ORPHAN' : 'FOLLOWED_UP';
    const res = await db.prepare(
      `UPDATE omega_collab_events SET status = ?, updated_at = ? WHERE event_id = ? AND status IN ('OPEN', 'INCOMPLETE')`
    ).bind(nextCollabStatus, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? (nextCollabStatus === 'TIMED_OUT_ORPHAN'
        ? `تم إغلاق جولة التعاون المنتهية الصلاحية (${selected.evidence_id}) إلى TIMED_OUT_ORPHAN بأمان مع حفظ سجلها.`
        : `تمت متابعة التفويض غير المكتمل (${selected.evidence_id}) وتحديث حالته للمتابعة التنفيذية.`)
      : `التفويض (${selected.evidence_id}) أُغلق مسبقاً.`;
  } else if (finalAction === 'RETRY_FAILED_REPORT_DELIVERY' && selected.signal_type === 'report_delivery_failed') {
    const ret = await retryFailedProactiveOutbox(db, env, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false }),
      maxItems: 2,
    }).catch(() => null);
    const recCount = Number(ret?.recovered_count || 0);
    executionOutcome.executed = Boolean(ret?.ok);
    executionOutcome.verified = recCount > 0;
    executionOutcome.affected_ids = (ret?.recovered || []).map((r) => r.id).filter(Boolean);
    executionOutcome.summary_ar = recCount > 0
      ? `تمت إعادة إرسال ${recCount} تقرير مؤسسي متعثر بنجاح عبر صندوق تيليجرام الموثوق بدون تكرار.`
      : `تم فحص التقرير المتعثر (${selected.evidence_id}) وتأكيد حمايته من الإعادة العمياء حتى زوال سبب الخطأ.`;
  } else if (finalAction === 'RECOVER_MISSING_WORKDAY_REPORT' && selected.signal_type === 'missing_workday_report') {
    const rec = await recoverMissingWorkdayReport(env, {
      channelId,
      workdayDate: selected.detail?.workday_date || null,
      workdayId: selected.detail?.workday_id || null,
    }).catch(() => null);
    executionOutcome.executed = Boolean(rec);
    executionOutcome.verified = Boolean(rec?.report_delivery?.delivered);
    executionOutcome.affected_ids = [rec?.report_delivery?.outbox_id, selected.evidence_id].filter(Boolean);
    executionOutcome.summary_ar = rec?.report_delivery?.deduplicated
      ? `تقرير الوردية (${selected.evidence_id}) مُسلَّم مسبقاً وموثّق في الصندوق (لا تكرار).`
      : (rec?.report_delivery?.delivered
        ? `تم استرداد وتسليم تقرير الوردية المفقود (${selected.evidence_id}) عبر صندوق تيليجرام الموثوق بإيصال #${rec.report_delivery.telegram_message_id}.`
        : `تعذّر استرداد تقرير الوردية (${selected.evidence_id}) حالياً وسُجّل في الصندوق للمتابعة الآمنة (${rec?.report_delivery?.status || 'UNVERIFIED'}).`);
  } else if (finalAction === 'RECORD_TOOL_GAP_AND_PROPOSAL') {
    await ensureForgeTables(db).catch(() => {});
    const tgRes = await recordInFlightToolGapIfJustified(db, env, {
      channelId,
      stage: 'autonomous_problem_ownership',
      employeeId: ownerId,
      error_code: String(selected.signal_type || 'AUTONOMOUS_TOOL_GAP').toUpperCase(),
      error_message: diagnosisText.slice(0, 320),
      evidence_ids: [selected.evidence_id, taskId, ownerTraceId],
    }).catch(() => null);
    executionOutcome.executed = Boolean(tgRes?.ok || tgRes?.signal_id);
    executionOutcome.verified = Boolean(tgRes?.ok || tgRes?.signal_id);
    executionOutcome.affected_ids = [tgRes?.signal_id, tgRes?.proposal?.proposal_id].filter(Boolean);
    executionOutcome.summary_ar = tgRes?.proposal?.proposal_id
      ? `رصد ${ownerProfile.name_ar} فجوة أداة حقيقية وفتح مقترح FORGE رقم ${tgRes.proposal.proposal_id} بانتظار بوابة 1 بتكلفة $0.00.`
      : `تم توثيق فجوة الأداة (${tgRes?.signal_id || selected.evidence_id}) في رادار الفجوات دون إزعاج مكرر.`;
  } else if (finalAction === 'ESCALATE_EXTERNAL_BOUNDARY') {
    executionOutcome.executed = false;
    executionOutcome.verified = true;
    executionOutcome.requires_founder = true;
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = String(ownerParsed.escalation_reason_ar || critiqueText || `تحتاج هذه المشكلة (${selected.evidence_id}) إجراءً من المؤسس لأنها تقع خارج صلاحية التشغيل الذاتي (مفتاح خارجي أو صلاحية OAuth أو قرار اعتماد).`).slice(0, 340);
  } else {
    executionOutcome.executed = true;
    executionOutcome.verified = true;
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = `تم توثيق الرصد (${selected.evidence_id}) ومراجعته بين ${ownerProfile.name_ar} و${criticProfile.name_ar} ولا يلزم تعديل فوري.`;
  }

  // Finalize task & collab event durably
  const finalTaskStatus = executionOutcome.requires_founder ? 'ESCALATED' : (executionOutcome.verified ? 'COMPLETED' : 'NEEDS_FOLLOWUP');
  const finalCheckpoint = {
    ...preExecCheckpoint,
    stage: 'VERIFIED_AND_RECORDED',
    execution_outcome: executionOutcome,
    completed_at: new Date().toISOString(),
  };
  await db.prepare(
    `UPDATE omega_tasks SET status = ?, checkpoint_json = ?, updated_at = ? WHERE id = ?`
  ).bind(finalTaskStatus, JSON.stringify(finalCheckpoint), new Date().toISOString(), taskId).run().catch(() => {});

  await db.prepare(
    `UPDATE omega_collab_events SET status = ?, round_number = 2, updated_at = ? WHERE event_id = ?`
  ).bind(executionOutcome.requires_founder ? 'ESCALATED' : 'COMPLETED', new Date().toISOString(), collabEventId).run().catch(() => {});

  // Evidence-based learning (SYNAPSE v2 CANDIDATE — preserves G16 & Founder promotion!)
  const synapseLearning = await recordAutonomousLearning(db, {
    channelId,
    employeeId: ownerId,
    problemContextAr: `رصد ذاتي (${selected.signal_type}): ${selected.summary_ar}`.slice(0, 360),
    lessonAr: `تشخيص ${ownerProfile.name_ar} ومراجعة ${criticProfile.name_ar}: ${executionOutcome.summary_ar}`.slice(0, 480),
    evidenceIds: [selected.evidence_id, taskId, ownerTraceId, criticTraceId],
    sourceTraceId: ownerTraceId,
    confidence: ownerCall?.ok && criticCall?.ok ? 0.76 : 0.55,
    limitationsAr: 'خبرة مرشحة من دورة الملكية الذاتية — تخضع للتقييم المستقل قبل الترقية الدائمة.',
    correlationId: corrId,
  }).catch(() => null);

  // Unsolicited Proactive Founder Telegram Notification (plain Business Arabic, zero raw Markdown!)
  let proactiveNotification = null;
  const shouldNotify = sendProactiveTelegram !== false
    && (executionOutcome.requires_founder || (executionOutcome.executed && executionOutcome.verified) || selected.severity_rank >= 3);
  if (shouldNotify) {
    const isEsc = executionOutcome.requires_founder;
    const titleAr = isEsc
      ? `تنبيه ذاتي من الفريق (${ownerProfile.name_ar}): عائق خارجي يحتاج قرارك`
      : `مبادرة ذاتية مكتملة من الفريق (${ownerProfile.name_ar} و${criticProfile.name_ar})`;
    const bodyAr = [
      `اكتشف ${ownerProfile.name_ar} تلقائياً: ${selected.summary_ar}`,
      `مراجعة ${criticProfile.name_ar}: ${critiqueText.slice(0, 180)}`,
      isEsc ? `الوضع الحالي (تصعيد آمن): ${executionOutcome.summary_ar}` : `ما تم تنفيذه والتحقق منه: ${executionOutcome.summary_ar}`,
      `التكلفة: $0.00 • المرجع: ${taskId} | ${ownerTraceId} | ${criticTraceId}`,
    ].join('\n');
    proactiveNotification = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: isEsc ? 'decision_requiring_approval' : (selected.signal_type === 'radar_opportunity' ? 'independent_discovery' : 'production_incident'),
      priority: isEsc ? 'HIGH' : 'MEDIUM',
      titleAr,
      bodyAr,
      evidenceIds: [taskId, selected.evidence_id, ownerTraceId, criticTraceId],
      correlationId: corrId,
      actorEmployeeId: ownerId,
    }).catch(() => null);
  }

  const telegramMessageId = proactiveNotification?.dispatched?.[0]?.telegram_message_id || null;

  await db.prepare(
    `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
  ).bind(JSON.stringify({
    task_id: taskId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_trace_id: ownerTraceId,
    critic_trace_id: criticTraceId,
    final_action: finalAction,
    final_task_status: finalTaskStatus,
    telegram_message_id: telegramMessageId,
  }), new Date().toISOString(), signalIdempKey).run().catch(() => {});

  await writeOmegaAuditLog(db, {
    actor: ownerId,
    action: 'AUTONOMOUS_PROBLEM_OWNERSHIP_COMPLETED',
    channelId,
    correlationId: corrId,
    outcome: finalTaskStatus,
    detail: {
      trigger_slot: triggerSlot,
      task_id: taskId,
      collab_event_id: collabEventId,
      collab_proposal_id: collabProposalId,
      owner_employee_id: ownerId,
      critic_employee_id: criticId,
      owner_trace_id: ownerTraceId,
      critic_trace_id: criticTraceId,
      signal_type: selected.signal_type,
      evidence_id: selected.evidence_id,
      final_action: finalAction,
      executed: executionOutcome.executed,
      verified: executionOutcome.verified,
      requires_founder: executionOutcome.requires_founder,
      synapse_experience_id: synapseLearning?.experience_id || null,
      telegram_message_id: telegramMessageId,
      spend_usd: 0,
    },
  }).catch(() => {});

  return {
    ok: true,
    status: finalTaskStatus,
    channel_id: channelId,
    trigger_slot: triggerSlot,
    correlation_id: corrId,
    task_id: taskId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_employee_id: ownerId,
    critic_employee_id: criticId,
    owner_trace_id: ownerTraceId,
    owner_provider: ownerCall?.provider || null,
    owner_model: ownerCall?.model || null,
    owner_response_id: ownerCall?.response_id || null,
    critic_trace_id: criticTraceId,
    critic_provider: criticCall?.provider || null,
    critic_model: criticCall?.model || null,
    critic_response_id: criticCall?.response_id || null,
    discovered_signal: {
      signal_type: selected.signal_type,
      severity: selected.severity,
      evidence_id: selected.evidence_id,
      summary_ar: selected.summary_ar,
    },
    owner_diagnosis_ar: diagnosisText,
    critic_verdict: criticVerdict,
    critic_note_ar: critiqueText,
    final_action: finalAction,
    executed_action: executionOutcome,
    synapse_learning: synapseLearning ? {
      ok: synapseLearning.ok,
      experience_id: synapseLearning.experience_id || null,
      deduplicated: Boolean(synapseLearning.deduplicated),
    } : null,
    proactive_notification: proactiveNotification,
    telegram_message_id: telegramMessageId,
    spend_usd: 0,
  };
}

export async function hasActiveMorningWorkflowRun(ghToken, fetchImpl = fetch, { excludeSelf = false } = {}) {
  if (!ghToken) return null; // Unknown -> fail closed against duplicate dispatch
  try {
    const resp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/runs?per_page=12',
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
    // Decouple Telegram interactive runs (`Telegram Executive (...)` / `private-reason:*`) so live chat NEVER blocks Workday recovery!
    const activeWorkdayRuns = data.workflow_runs.filter((r) => {
      if (!['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)) return false;
      const title = String(r.display_title || r.name || '');
      if (/^Telegram Executive\b|private-reason:/i.test(title)) return false;
      return true;
    });
    return activeWorkdayRuns.length > (excludeSelf ? 1 : 0);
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
  const recoveryOnly = triggerSlot === 'production_continuation' || triggerSlot === 'workday_graceful_continuation' || triggerSlot === 'cloudflare_heartbeat';
  const isGracefulContinuation = triggerSlot === 'workday_graceful_continuation';
  const morningPreflight=triggerSlot==='morning_council_preflight';
  const freshness = recoveryOnly ? null : await syncAutonomousOperationalFreshness(env, {
    channelId,
    maxAgeMinutes: 180,
    runCuriosityAndExperiments: !morningPreflight,
    runCreativePipeline: !morningPreflight,
    advanceExperiments: !morningPreflight,
    runInstitutionalRadars: !morningPreflight,
  }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 120) }));

  // The workflow owns its single council request. Never start a second one,
  // a studio release or optional research inside its freshness preflight.
  if(morningPreflight && !await db.prepare("SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=?")
      .bind('founder-live-workday:'+channelId+':'+cairo.date).first()) return {ok:Boolean(freshness?.ok),freshness};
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
    if (!todayMtg && cairo.hhmm<'10:15') {
      const yWd = await db.prepare(
        `SELECT idempotency_key, status, correlation_id FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ? AND status IN ('QUEUED','JOB_ASSIGNED','WORKER_FAILED','COMPLETED','PARTIAL') LIMIT 1`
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
      const canRecoverYesterday = ['JOB_ASSIGNED','QUEUED'].includes(yWd?.status)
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
    if (!todayMtg && !morningPreflight && cairoHour >= 11 && typeof conveneMeetingFn === 'function') {
      meetingRecovery = await conveneMeetingFn(env, {
        channelId,
        meetingSlot: '10:15_morning_briefing',
        notifyTelegram: false,
      }).catch(() => null);
      if (meetingRecovery?.id) todayMtg = { id: meetingRecovery.id };
      if (!suppressProactiveTelegram && meetingRecovery?.ok && meetingRecovery.id===canonicalMtgId && meetingRecovery.council_report_ar) {
        const {deliverInstitutionalTelegramReport}=await import('./_omega-telegram-executive.js');
        await deliverInstitutionalTelegramReport(db,env,{channelId,category:'council_report',
          reportKey:'recovered-minutes:'+canonicalMtgId,titleAr:'محضر المجلس المستأنف',
          bodyAr:meetingRecovery.council_report_ar,evidenceIds:[canonicalMtgId]}).catch(()=>null);
      }
    }

    const wdRow = await db.prepare(
      `SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys
        WHERE scope = 'founder_live_workday' AND channel_id = ?
          AND idempotency_key LIKE ?
        ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId, `founder-live-workday:${channelId}:${effectiveDate}%`).first().catch(() => null);

    // Offer an interrupted assignment to the text-only repair path before
    // claiming any studio slot. Existing releases and accepted artifacts stay closed.
    const interrupted=wdRow && ['PARTIAL','WORKER_OUTCOME_UNVERIFIED'].includes(wdRow.status)
      && wdRow.response_json?.includes('SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED')
      && extractJsonSafe(wdRow.response_json)?.commit_sha!==env?.CF_PAGES_COMMIT_SHA
      && !await db.prepare(`SELECT 1 FROM omega_idempotency_keys WHERE scope='studio_workday_release'
        AND channel_id=? AND idempotency_key LIKE ? LIMIT 1`).bind(channelId,`studio-workday-release:${channelId}:${effectiveDate}:%`).first();
    if (todayMtg?.id === canonicalMtgId && (!wdRow || interrupted || ['COUNCIL_UNVERIFIED', 'COUNCIL_CLAIMED', 'JOB_ASSIGNED', 'QUEUED', 'WORKER_CLAIMED', 'WORKER_FAILED'].includes(wdRow.status))) {
      // Only recover if no competing morning workflow is running (fail-closed!) and stalled >= 10 min (COUNCIL_UNVERIFIED/COUNCIL_CLAIMED) or 25 min (JOB_ASSIGNED) or a newer release SHA is deployed
      const minStallMs = (wdRow?.status === 'COUNCIL_UNVERIFIED' ? 10 : 25) * 60 * 1000;
      const wdPrevSha = (() => { try { return JSON.parse(wdRow?.response_json || '{}')?.commit_sha || ''; } catch { return ''; } })();
      const isNewReleaseSha = interrupted || Boolean(['COUNCIL_UNVERIFIED', 'JOB_ASSIGNED', 'QUEUED', 'WORKER_FAILED'].includes(wdRow?.status) && wdPrevSha && env?.CF_PAGES_COMMIT_SHA && wdPrevSha !== env.CF_PAGES_COMMIT_SHA);
      const retryAt = Date.parse(extractJsonSafe(wdRow?.response_json || '{}')?.resume_after);
      const retryDue = ['JOB_ASSIGNED','QUEUED'].includes(wdRow?.status) && retryAt<=Date.now();
      const stalledLongEnough = retryAt>Date.now() ? false : retryDue || !wdRow || isNewReleaseSha || (isGracefulContinuation && wdRow?.status === 'JOB_ASSIGNED') || (Date.now() - Date.parse(wdRow.updated_at || '') > minStallMs);
      if (stalledLongEnough) {
        const activeMorning = await hasActiveMorningWorkflowRun(
          String(env?.GITHUB_DISPATCH_TOKEN || '').trim(),
          fetchImpl,
          { excludeSelf: triggerSlot === 'morning_council_preflight' || isGracefulContinuation },
        );
        if (activeMorning === false && /^[a-f0-9]{40}$/.test(String(env?.CF_PAGES_COMMIT_SHA || ''))) {
          const extra=wdRow?.idempotency_key==='founder-live-workday:'+channelId+':'+effectiveDate+':followup';
          workdayRecovery = await queueVerifiedFounderPublicWorkday(env, {
            updateId: Number(effectiveDate.replaceAll('-', '')+(extra?'02':'')),
            commitSha: env.CF_PAGES_COMMIT_SHA,
            scheduledMeeting: extra?'CMTG-TG:'+channelId+':'+effectiveDate:canonicalMtgId,
            recoverStalled: true,
            gracefulContinue: isGracefulContinuation || retryDue,
            workdayDate: effectiveDate,
          }).catch(() => null);
        } else {
          workdayRecovery = { skipped: true, reason: activeMorning === true ? 'ACTIVE_MORNING_RUN_PRESENT' : 'GITHUB_CHECK_OR_SHA_UNAVAILABLE' };
        }
      }
    }
    if ((!interrupted || workdayRecovery?.status==='WORKDAY_CLAIM_NOT_ACQUIRED')
        && wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status) && typeof releaseWorkdayFn === 'function') {
      // Recover missing slots and narrowly eligible revisions. Never reopen an episode.
      let slots = ['primary','secondary'];
      if (recoveryOnly) {
        const claimed = await db.prepare(`SELECT idempotency_key,status,response_json FROM omega_idempotency_keys
          WHERE scope='studio_workday_release' AND channel_id=? AND idempotency_key LIKE ?
            AND NOT (status='IN_PROGRESS' AND (response_json IS NULL OR datetime(updated_at)<=datetime('now','-8 minutes')) AND datetime(updated_at)<=datetime('now','-4 minutes'))`)
          .bind(channelId, `studio-workday-release:${channelId}:${effectiveDate}:%`).all();
        const uncollected = slots.filter(slot => !claimed.results.some(r=>r.idempotency_key.endsWith(':'+slot))).slice(0, 1);
        const persistentOpts = { allowPersistentTransient: env?.P2MEDIA_RUNTIME_ENV === 'production' && env?.P2MEDIA_PERSISTENT_TASK_RETRY !== 'false' };
        const revisions = slots.filter(slot => claimed.results.some(r =>
          r.idempotency_key.endsWith(':'+slot)
          && eligibleStudioRevision(r.status,extractJsonSafe(r.response_json) || {},slot,persistentOpts)));
        slots = [...new Set([...revisions,...uncollected])];
        if (env.P2MEDIA_RUNTIME_ENV==='production') {
          const allowed=[];
          const wdKind = wdRow?.idempotency_key?.endsWith(':followup') ? 'fu' : 'm';
          const deployTag = String(env?.CF_PAGES_COMMIT_SHA || '').slice(0, 7);
          for (const slot of slots) {
            const recoveryKey = [channelId, effectiveDate, slot, wdKind, deployTag].filter(Boolean).join(':');
            if (await claimRecovery(db, recoveryKey, Date.now(), { maxAttempts: 24, baseBackoffMs: 900000, maxBackoffMs: 3600000 }).catch(() => false)) {
              allowed.push(slot);
              // Give 1 slot per heartbeat the full ~102s request budget across SandBase -> Gemini -> Workers AI.
              if (recoveryOnly) break;
            }
          }
          slots=allowed;
        }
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

  // Sections 06 & 07 + P0-3: Once-daily natural operational wiring for Intelligence Lab + FRACTAL + SYNAPSE + Tool Gap Radar
  // Runs even on `production_continuation` (strictly bounded 1/day via `learnKey` at $0.00 so authorized diagnosis & learning are never silently skipped!).
  let intelligenceLabOutcome = null;
  let fractalDailyOutcome = null;
  let synapseLifecycleOutcome = null;
  let proactiveRetryOutcome = null;
  let forgeOutcomeMeasurement = null;
  let discoveryMissedRunRecovery = null;

  if (!suppressProactiveTelegram) {
    const ctrlLive = await getOmegaControlState(db).catch(() => null);
    const outboxEnv = ctrlLive && ctrlLive.omega_enabled && !ctrlLive.kill_switch_active
      ? { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true' }
      : env;
    proactiveRetryOutcome = await retryFailedProactiveOutbox(db, outboxEnv, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(outboxEnv, text),
      maxItems: 2,
    }).catch(() => null);
  }

  {
    const learnKey = `autonomous-daily-intel-learning:${channelId}:${cairo.date}`;
    const learnNowIso = new Date().toISOString();
    const learnClaim = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'autonomous_daily_intel_learning', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
    ).bind(learnKey, channelId, createCorrelationId('OMG-INT-LRN'), learnNowIso, learnNowIso).run().catch(() => null);

    if (learnClaim?.success === true && Number(learnClaim?.meta?.changes) === 1) {
      const learnCorr = createCorrelationId('OMG-LRN-DAY');
      const enabledEnv = {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: 'true',
        P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
        P2MEDIA_FF_OMEGA_FRACTAL: 'true',
      };

      // 1) Intelligence Lab real failure & negative-transfer diagnosis (preserves V4/V5 untouched!)
      intelligenceLabOutcome = await diagnoseInstitutionalCognitiveFailures(db, {
        channelId,
        lookbackHours: 72,
        correlationId: learnCorr,
      }).catch(() => null);

      // 2) FRACTAL daily learning hook driven ONLY by real observed weaknesses mapped to canonical FRACTAL domains
      //    (never fabricates synthetic weaknesses when all metrics are healthy!)
      const observedWeaknesses = {};
      if (Number(intelligenceLabOutcome?.qa_blocked_count || 0) > 0) observedWeaknesses.production_optimization = 0.45;
      if (Number(intelligenceLabOutcome?.negative_transfer_cases?.length || 0) > 0) observedWeaknesses.knowledge_transfer = 0.4;
      if (Number(intelligenceLabOutcome?.baseline_pass_rate_pct || 100) < 85) {
        observedWeaknesses.reasoning = Number((intelligenceLabOutcome.baseline_pass_rate_pct / 100).toFixed(2));
      }
      fractalDailyOutcome = await runDailyFractalLearningHook(db, enabledEnv, {
        channelId,
        meetingId: `CMTG-PUB:${channelId}:${cairo.date}`,
        observedWeaknesses,
        hasUsefulObjective: Object.keys(observedWeaknesses).length > 0,
        correlationId: learnCorr,
      }).catch(() => null);

      // 3) SYNAPSE autonomous lifecycle (ONLY when genuine verified omega_evidence_ledger row exists AND not already compiled -> zero duplicate inflation!)
      const latestEvd = await db.prepare(
        `SELECT id, source_type, metric_name, metric_value, created_at
           FROM omega_evidence_ledger
          WHERE channel_id = ?
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId).first().catch(() => null);
      if (latestEvd?.id) {
        const alreadyCompiled = await db.prepare(
          `SELECT id FROM omega_synapse_experiences
            WHERE channel_scope = ? AND supporting_evidence_ids_json LIKE ? LIMIT 1`
        ).bind(channelId, `%${latestEvd.id}%`).first().catch(() => null);
        if (!alreadyCompiled?.id) {
          synapseLifecycleOutcome = await runSynapseAutonomousLifecycle(db, enabledEnv, {
            channelId,
            sourceAgentId: 'AGT-03',
            targetAgentId: 'AGT-04',
            experienceInput: {
              problem_context_ar: `رصد تشغيلي موثق (${latestEvd.source_type}: ${latestEvd.metric_name}) على قناة ${channelId} بتاريخ ${cairo.date}`,
              supporting_evidence_ids: [latestEvd.id],
              successful_solution_ar: intelligenceLabOutcome?.improvement_plan?.experiment_plan?.hypothesis_ar
                || `تحديث سياق إنتاج الحلقة بناءً على قياس ${latestEvd.metric_name} الموثق (${latestEvd.id}).`,
              failed_alternatives: [],
              generalizable_principles: [`ربط قرارات الإنتاج بدليل ${latestEvd.metric_name} الموثق بدلاً من التخمين.`],
              applicable_conditions: [`قناة ${channelId} النشطة بدون تجاوز بوابات الجودة والشرع.`],
              limitations_counterexamples: ['يظل مرشح نقل خبرة قيد التقييم المستقل قبل الترقية المعتمدة.'],
              uncertainty_ar: 'مرشح نقل معرفة أولي من سجل التشغيل اليومي يحتاج تقييماً مستقلاً على حالات جديدة غير مرئية قبل الترقية.',
              confidence: 0.65,
            },
            transferPrincipleAr: `استخدام الدليل الموثق (${latestEvd.id}) لتحسين صياغة الفكرة والهوك في المهام التالية على ${channelId}.`,
            requiresOptionalLlmCalls: 0,
            correlationId: learnCorr,
          }).catch(() => null);
        } else {
          synapseLifecycleOutcome = { ok: true, deduplicated: true, experience_id: alreadyCompiled.id, transfer_status: 'EVIDENCE_ALREADY_COMPILED_NO_DUPLICATE' };
        }
      }

      // 3b) Honest G16 evaluation queue & readiness audit (NEVER passes unsigned objects to Ed25519 verifier or promotes unvalidated knowledge!)
      const synapseEvalQueue = await evaluateOrDispatchPendingSynapseTransfers(db, enabledEnv, {
        channelId,
        correlationId: learnCorr,
      }).catch(() => null);
      if (synapseEvalQueue?.ok) {
        await writeOmegaAuditLog(db, {
          actor: 'AGT-11',
          action: 'SYNAPSE_TRANSFER_EVAL_QUEUE_STATUS',
          channelId,
          correlationId: learnCorr,
          outcome: 'OK',
          detail: {
            verifier_public_jwk_configured: synapseEvalQueue.verifier_public_jwk_configured,
            total_candidates: synapseEvalQueue.total_candidates,
            distinct_candidates: synapseEvalQueue.distinct_candidates,
            pending_transfers: synapseEvalQueue.pending_transfers,
            evaluated_signed_count: synapseEvalQueue.evaluated_signed_count,
            awaiting_signed_evaluator_count: synapseEvalQueue.awaiting_signed_evaluator_count,
          },
        }).catch(() => {});
      }
      let toolGapOutcome = null;
      if (intelligenceLabOutcome?.status === 'FAILURES_DIAGNOSED_PLAN_GENERATED') {
        const topErr = intelligenceLabOutcome.recurring_reasoning_errors?.[0] || null;
        if (topErr && Number(topErr.occurrences || 0) >= 2) {
          toolGapOutcome = await recordInFlightToolGapIfJustified(db, env, {
            channelId,
            stage: 'experiment',
            employeeId: 'AGT-11',
            error_code: String(topErr.fallback_reason || topErr.observed_outcome || 'RECURRING_REASONING_ERROR'),
            error_message: `Recurring cognitive error x${topErr.occurrences}: ${topErr.observed_outcome}:${topErr.fallback_reason}`,
            evidence_ids: [intelligenceLabOutcome.learning_candidate_id || `intel:${channelId}:${cairo.date}`],
          }).catch(() => null);
        }
      }

      // Section 11 — Proactive, deduplicated Founder Telegram alerts for major discoveries, inventions, experimental verdicts & critical failures
      if (!suppressProactiveTelegram) {
        const alertsToEmit = [];
        if (freshness?.curiosity?.creative_pipeline?.status === 'CONCEPT_SELECTED_AND_DELEGATED') {
          alertsToEmit.push({
            category: 'independent_discovery',
            priority: 'MEDIUM',
            titleAr: `💡 اكتشاف إبداعي مفوّض (${cairo.date})`,
            bodyAr: `اكتشاف جديد على ${channelId} اجتاز النقد متعدد الموظفين والمنافسة الإبداعية وفُوّض للمهمة ${freshness.curiosity.creative_pipeline.delegated_task_id}.`,
            evidenceIds: [freshness.curiosity.creative_pipeline.delegated_task_id].filter(Boolean),
          });
        }
        if (toolGapOutcome?.proposal?.proposal_id && !toolGapOutcome.proposal.deduplicated && toolGapOutcome.proposal.stage === 'GATE1_IDEA_PENDING') {
          alertsToEmit.push({
            category: 'decision_requiring_approval',
            priority: 'HIGH',
            titleAr: `🧪 مقترح اختراع FORGE جديد بانتظار بوابة 1 (${toolGapOutcome.proposal.proposal_id})`,
            bodyAr: `رصد Tool Gap Radar فجوة حقيقية (${toolGapOutcome.remedy_class}) وفتح المقترح ${toolGapOutcome.proposal.proposal_id} بتكلفة $0.00.`,
            evidenceIds: [toolGapOutcome.signal_id, toolGapOutcome.proposal.proposal_id],
          });
        }
        const matureVerdict = (freshness?.experiments_lifecycle?.transitions || []).find(
          (t) => t.to === 'EVALUATED' && ['SUPPORTED', 'REJECTED'].includes(String(t.verdict || '')),
        );
        if (matureVerdict) {
          alertsToEmit.push({
            category: 'validated_learning',
            priority: 'MEDIUM',
            titleAr: `🔬 حكم تجربة علمية ناضجة (${matureVerdict.experiment_id}: ${matureVerdict.verdict})`,
            bodyAr: `اكتمل التقييم المستقل للتجربة ${matureVerdict.experiment_id} بعد نافذة >= 72 ساعة بحكم ${matureVerdict.verdict} (فرق=${matureVerdict.lift_pct ?? 'N/A'}%) بواسطة ${matureVerdict.evaluator_agent_id}.`,
            evidenceIds: [matureVerdict.experiment_id],
          });
        }
        if (Number(intelligenceLabOutcome?.withdrawn_negative_transfer_ids?.length || 0) > 0) {
          alertsToEmit.push({
            category: 'production_incident',
            priority: 'HIGH',
            titleAr: `⚠️ مختبر الذكاء: سحب مرشحات نقل سلبي (${intelligenceLabOutcome.withdrawn_negative_transfer_ids.length})`,
            bodyAr: `تم سحب المرشحات المسببة للنقل السلبي تلقائياً (${intelligenceLabOutcome.withdrawn_negative_transfer_ids.join(', ')}) لحماية جودة الاستدلال دون لمس V4/V5.`,
            evidenceIds: intelligenceLabOutcome.withdrawn_negative_transfer_ids,
          });
        }
        for (const al of alertsToEmit) {
          const emitted = await emitProactiveInstitutionalAlert(env, { channelId, ...al }).catch(() => null);
          if (!proactiveAlert && emitted?.dispatched?.length) proactiveAlert = emitted;
        }
      }

      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ?`
      ).bind(JSON.stringify({
        intelligence_lab_status: intelligenceLabOutcome?.status || null,
        fractal_status: fractalDailyOutcome?.status || null,
        synapse_transfer_status: synapseLifecycleOutcome?.transfer_status || null,
        tool_gap_remedy: toolGapOutcome?.remedy_class || null,
      }), new Date().toISOString(), learnKey).run().catch(() => {});
    }
  }

  // Deterministic expired-collaboration hygiene (zero LLM calls, $0.00):
  // Any OPEN collaboration event whose `expires_at` passed > 30 minutes ago is cleanly retired to TIMED_OUT_ORPHAN.
  let expiredCollabReaped = 0;
  try {
    const reapCollabRes = await db.prepare(
      `UPDATE omega_collab_events
          SET status = 'TIMED_OUT_ORPHAN', updated_at = ?
        WHERE channel_scope = ? AND status = 'OPEN'
          AND expires_at IS NOT NULL AND julianday(expires_at) < julianday('now', '-30 minutes')`
    ).bind(new Date().toISOString(), channelId).run();
    expiredCollabReaped = Number(reapCollabRes?.meta?.changes || 0);
    if (expiredCollabReaped > 0) {
      await writeOmegaAuditLog(db, {
        actor: 'autonomous_institution',
        action: 'EXPIRED_COLLAB_EVENTS_RECONCILED',
        channelId,
        correlationId: createCorrelationId('OMG-CLB-REAP'),
        outcome: 'OK',
        detail: { reaped_count: expiredCollabReaped, trigger_slot: triggerSlot },
      }).catch(() => {});
    }
  } catch { /* non-fatal */ }

  // Deterministic critical workday task recovery (0 LLM calls, $0.00):
  // Runs BEFORE and COMPLETELY INDEPENDENT OF discretionary problem-ownership cooldowns (6/day) or proposal limits!
  let deterministicWorkdayRecovery = null;
  if (triggerSlot !== 'production_blocker_verification') {
    deterministicWorkdayRecovery = await runDeterministicWorkdayRecoverySweep(env, {
      channelId,
      workdayDate: cairo.date,
      fetchImpl,
    }).catch((err) => ({ ok: false, action: 'DETERMINISTIC_RECOVERY_ERROR', error: String(err?.message || err).slice(0, 140) }));
  }

  // P0 Executive Autonomy — Natural hourly bounded autonomous problem discovery, ownership & recovery loop
  // (replaces the old 6-hour single-signal bottleneck while preserving max 6/day cap + per-signal 24h dedup + $0.00 spend)
  let problemOwnershipOutcome = null;
  if (triggerSlot !== 'production_blocker_verification') {
    const dailyOwned = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope = 'autonomous_problem_ownership_slot' AND channel_id = ?
          AND created_at >= ?`
    ).bind(channelId, `${cairo.date}T00:00:00`).first().catch(() => ({ cnt: 0 }));
    if (Number(dailyOwned?.cnt || 0) < 6) {
      const hourBucket = Math.floor(Date.now() / (3600 * 1000));
      const ownKey = `autonomous-problem-ownership-slot:${channelId}:h${hourBucket}`;
      const ownNowIso = new Date().toISOString();
      const ownClaim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'autonomous_problem_ownership_slot', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(ownKey, channelId, createCorrelationId('OMG-OWN-SLOT'), ownNowIso, ownNowIso).run().catch(() => null);
      if (ownClaim?.success === true && Number(ownClaim?.meta?.changes) === 1) {
        problemOwnershipOutcome = await runAutonomousProblemOwnershipCycle(env, {
          channelId,
          triggerSlot: `natural_lifecycle:${triggerSlot}`,
          fetchImpl,
          sendProactiveTelegram: !suppressProactiveTelegram,
        }).catch((err) => ({ ok: false, error: String(err?.message || err) }));
        await db.prepare(
          `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
        ).bind(JSON.stringify({
          status: problemOwnershipOutcome?.status || null,
          task_id: problemOwnershipOutcome?.task_id || null,
          final_action: problemOwnershipOutcome?.final_action || null,
          telegram_message_id: problemOwnershipOutcome?.telegram_message_id || null,
        }), new Date().toISOString(), ownKey).run().catch(() => {});
      }
    }
  }

  // P0-5 — Actually invoke `forge/data_tools/provider_quota_guard.mjs` (`evaluateProviderAndLockHealth`)
  // in Production (real runtime execution + safe stale-lock reaping + FLUX budget check + honest outcome measurement, $0.00)
  let providerQuotaGuardRun = null;
  let forgeGate1DrainOutcome = null;
  {
    await ensureForgeTables(db).catch(() => {});
    const guardFull = await runLiveProviderQuotaGuardSweep(db, channelId);
    const guardVerdict = guardFull._guard_verdict;
    const reapedByGuard = Number(guardFull.locks_reaped || 0);
    const degradedBeforeCnt = Number(guardFull.degraded_providers_before || 0);
    const degradedAfterCnt = Number(guardFull.degraded_providers_after || 0);
    const { _guard_verdict, ...guardSummary } = guardFull;
    providerQuotaGuardRun = guardSummary;

    const activeTools = await db.prepare(
      `SELECT tool_id, version, lab, entrypoint, status, provenance_json
         FROM omega_forge_tools
        WHERE status IN ('VALIDATED', 'PRODUCTION', 'CANARY')
        ORDER BY updated_at DESC LIMIT 3`
    ).all().catch(() => ({ results: [] }));
    for (const tool of (activeTools?.results || [])) {
      const measKey = `forge-prod-outcome:${tool.tool_id}:${channelId}:${cairo.date}`;
      const mNow = new Date().toISOString();
      const mClaim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'forge_prod_outcome_measurement', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(measKey, channelId, createCorrelationId('FRG-MEAS'), mNow, mNow).run().catch(() => null);
      if (mClaim?.success !== true || Number(mClaim?.meta?.changes || 0) !== 1) continue;

      let linkedProposalId = null;
      try { linkedProposalId = JSON.parse(tool.provenance_json || '{}')?.proposal_id || null; } catch (_) {}
      if (!linkedProposalId) {
        const pRow = await db.prepare(
          `SELECT id FROM omega_forge_proposals WHERE target_tool_id = ? ORDER BY updated_at DESC LIMIT 1`
        ).bind(tool.tool_id).first().catch(() => null);
        linkedProposalId = pRow?.id || null;
      }
      if (linkedProposalId) {
        const improved = reapedByGuard > 0 || degradedAfterCnt < degradedBeforeCnt;
        const verdict = degradedAfterCnt > degradedBeforeCnt
          ? 'OBSERVED_DEGRADED'
          : (improved ? 'OBSERVED_REMEDIATED_VERIFIED' : 'OBSERVED_HEALTHY_NO_INTERVENTION_NEEDED');
        forgeOutcomeMeasurement = await recordForgeProductionOutcomeMeasurement(db, {
          proposalId: linkedProposalId,
          toolId: tool.tool_id,
          channelId,
          metricsBefore: {
            stale_locks: Number(guardVerdict?.stale_locks?.abandoned_count || 0),
            degraded_providers: degradedBeforeCnt,
            flux_used_neurons: Number(guardVerdict?.flux_budget?.used_neurons || 0),
          },
          metricsAfter: {
            guard_module_invoked: true,
            stale_locks_reaped: reapedByGuard,
            stale_locks_remaining: Math.max(0, Number(guardVerdict?.stale_locks?.abandoned_count || 0) - reapedByGuard),
            degraded_providers: degradedAfterCnt,
            flux_status: guardVerdict?.flux_budget?.status || 'HEALTHY',
          },
          verdict,
        }).catch(() => null);
      }
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
      ).bind(JSON.stringify(forgeOutcomeMeasurement || { ok: true, tool_id: tool.tool_id, guard_module_invoked: true }), new Date().toISOString(), measKey).run().catch(() => {});
    }

    // Drain at most 1 queued FORGE `PROPOSAL` to `GATE1_IDEA_PENDING` + Telegram card once the 24h cap clears
    if (triggerSlot !== 'production_blocker_verification') {
      forgeGate1DrainOutcome = await drainQueuedForgeProposalsToGate1(db, env, {
        channelId,
        fetchImpl,
        sendTelegram: !suppressProactiveTelegram,
      }).catch(() => null);
    }
  }

  // P0-2 — Missed-run recovery for daily `omega12_auto_discovery.yml` (22:15 Cairo window, strictly 1/day via idempotency, $0.00)
  if (triggerSlot !== 'production_blocker_verification') {
    const cairoHour = Number(String(cairo.iso || '').slice(11, 13) || 0);
    const cairoMin = Number(String(cairo.iso || '').slice(14, 16) || 0);
    const pastDiscoveryWindow = cairoHour > 22 || (cairoHour === 22 && cairoMin >= 35);
    const ghTok = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
    if (pastDiscoveryWindow && ghTok && !workdayRecovery?.ok) {
      const discKey = `cron-auto-discovery:${channelId}:${cairo.date}`;
      const existingDisc = await db.prepare(
        `SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
      ).bind(discKey).first().catch(() => null);
      if (!existingDisc) {
        const dNow = new Date().toISOString();
        const dClaim = await db.prepare(
          `INSERT OR IGNORE INTO omega_idempotency_keys
            (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
           VALUES (?, 'cron_auto_discovery', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
        ).bind(discKey, channelId, createCorrelationId('OMG-DISC-REC'), dNow, dNow).run().catch(() => null);
        if (dClaim?.success === true && Number(dClaim?.meta?.changes || 0) === 1) {
          const dResp = await fetchImpl(
            'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega12_auto_discovery.yml/dispatches',
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${ghTok}`,
                Accept: 'application/vnd.github+json',
                'User-Agent': 'P2Media-Discovery-MissedRun-Recovery/1.0',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ ref: 'main', inputs: { channel_id: channelId, force_live_discovery: 'false' } }),
              signal: AbortSignal.timeout(10000),
            },
          ).catch(() => null);
          const okDisp = Boolean(dResp?.ok);
          discoveryMissedRunRecovery = { dispatched: okDisp, http_status: dResp?.status || 0, idempotency_key: discKey };
          await db.prepare(
            `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?`
          ).bind(okDisp ? 'COMPLETED' : 'FAILED', JSON.stringify(discoveryMissedRunRecovery), new Date().toISOString(), discKey).run().catch(() => {});
          await writeOmegaAuditLog(db, {
            actor: 'autonomous_institution',
            action: 'CRON_AUTO_DISCOVERY_MISSED_RUN_RECOVERED',
            channelId,
            correlationId: createCorrelationId('OMG-DISC-REC'),
            outcome: okDisp ? 'OK' : 'ERROR',
            detail: discoveryMissedRunRecovery,
          }).catch(() => {});
        }
      }
    }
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
      intelligence_lab_status: intelligenceLabOutcome?.status || null,
      fractal_daily_status: fractalDailyOutcome?.status || null,
      synapse_transfer_status: synapseLifecycleOutcome?.transfer_status || null,
      problem_ownership_status: problemOwnershipOutcome?.status || null,
      problem_ownership_task_id: problemOwnershipOutcome?.task_id || null,
      deterministic_workday_recovery_action: deterministicWorkdayRecovery?.action || null,
      expired_collab_reaped: expiredCollabReaped,
      provider_quota_guard_invoked: Boolean(providerQuotaGuardRun?.guard_module_invoked),
      provider_quota_guard_locks_reaped: Number(providerQuotaGuardRun?.locks_reaped || 0),
      forge_gate1_drain_status: forgeGate1DrainOutcome?.status || null,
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
    intelligence_lab: intelligenceLabOutcome,
    fractal_daily_learning: fractalDailyOutcome,
    synapse_daily_lifecycle: synapseLifecycleOutcome,
    problem_ownership: problemOwnershipOutcome,
    deterministic_workday_recovery: deterministicWorkdayRecovery,
    expired_collab_reaped: expiredCollabReaped,
    provider_quota_guard: providerQuotaGuardRun,
    forge_gate1_drain: forgeGate1DrainOutcome,
    proactive_alert: proactiveAlert,
    proactive_outbox_retry: proactiveRetryOutcome,
    forge_outcome_measurement: forgeOutcomeMeasurement,
    discovery_missed_run_recovery: discoveryMissedRunRecovery,
    arena_recovery: arenaRecovery,
  };
}

/**
 * Early & Catch-Up Studio Render Dispatch (`maybeDispatchLateStudioRender`, $0.00, 0 LLM calls):
 * Renders ready episodes as soon as they reach `ypp_approved_ready_to_render` after the 10:00 Cairo
 * Gemini quota reset (`10:30–23:30` Cairo, skipping only the exact 16:12–16:20 & 19:12–19:20 cron windows
 * so it never races the fixed crons). YouTube Data API v3 uploads them as `private` scheduled for
 * prime-time `publishAt` (`18:30` / `21:30` Cairo), giving 6–9 hours of buffer for QA/TTS retries.
 * Strictly enforces: 2/day cap, active studio locks, active GitHub runs, and 40m cooldown.
 */
export async function maybeDispatchLateStudioRender(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space' || !ghToken) {
    return { dispatched: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  // With a 2nd independent Gemini project key (`GEMINI_API_KEY_BACKUP`), keep retrying ready episodes 24/7
  // (skipping only fixed-cron race windows) so an approved episode never waits overnight to publish.
  const hasBackupGeminiKey = Boolean(String(env?.GEMINI_API_KEY_BACKUP || '').trim());
  const inRenderWindow = hasBackupGeminiKey ? true : (hhmm >= '10:30' && hhmm < '23:30');
  const racingFixedCron = (hhmm >= '10:12' && hhmm <= '10:20') || (hhmm >= '16:12' && hhmm <= '16:20') || (hhmm >= '19:12' && hhmm <= '19:20');
  if (!inRenderWindow || racingFixedCron) {
    return { dispatched: false, reason: 'OUTSIDE_CATCHUP_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { dispatched: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const tomorrowCairoDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' })
    .format(new Date(Date.parse(`${cairo.date}T12:00:00+02:00`) + 86400000));
  const [readyEp, activeLock, todayDoneRow] = await Promise.all([
    db.prepare(`SELECT id, publish_status FROM creator_episodes
      WHERE channel_id = ?
        AND publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
        AND COALESCE(TRIM(youtube_video_id), '') = ''
      ORDER BY CASE publish_status
        WHEN 'rendered_artifact_ready' THEN 0
        WHEN 'remediated_ready_to_rerender' THEN 1
        ELSE 2
      END ASC, created_at ASC LIMIT 1`).bind(channelId).first().catch(() => null),
    db.prepare(`SELECT idempotency_key FROM omega_idempotency_keys
      WHERE idempotency_key LIKE ? AND status = 'IN_PROGRESS' LIMIT 1`)
      .bind(`studio-active:${channelId}:%`).first().catch(() => null),
    db.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
        AND COALESCE(TRIM(youtube_video_id), '') <> ''
        AND substr(created_at, 1, 10) = ?`).bind(channelId, cairo.date).first().catch(() => ({ cnt: 0 })),
  ]);
  if (!readyEp?.id) return { dispatched: false, reason: 'NO_READY_EPISODE' };
  let lockRunId = '';
  if (activeLock?.idempotency_key) {
    const lockMetaRow = await db.prepare(`SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`)
      .bind(activeLock.idempotency_key).first().catch(() => null);
    lockRunId = lockMetaRow?.response_json ? String(extractJsonSafe(lockMetaRow.response_json)?.run_id || '').trim() : '';
    if (!lockRunId) {
      return { dispatched: false, reason: 'ACTIVE_STUDIO_LOCK', lock: activeLock.idempotency_key };
    }
  }
  const dailyTarget = 2;
  const doneToday = Number(todayDoneRow?.cnt || 0);
  // Pillar 4 — Rolling T+1 Buffer: once today's 2 episodes are done and it is >= 13:00 Cairo,
  // allow 1 extra pre-scheduled T+1 buffer upload onto YouTube (`Private` + tomorrow `publishAt`)
  // ONLY when `readyEp` explicitly targets tomorrow's Cairo date and tomorrow has < 1 buffered video.
  let readyTargetsTomorrow = false;
  let tomorrowBuffered = 0;
  if (doneToday >= dailyTarget && hhmm >= '13:00') {
    const [epSchedRow, tomorrowBufferRow] = await Promise.all([
      db.prepare(`SELECT substr(COALESCE(json_extract(script_json, '$.scheduled_publish_at'), ''), 1, 10) AS sched_date
        FROM creator_episodes WHERE id = ? AND channel_id = ?`)
        .bind(readyEp.id, channelId).first().catch(() => null),
      db.prepare(`SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          AND publish_status = 'youtube_upload_scheduled'
          AND COALESCE(TRIM(youtube_video_id), '') <> ''
          AND substr(COALESCE(json_extract(script_json, '$.scheduled_publish_at'), ''), 1, 10) = ?`)
        .bind(channelId, tomorrowCairoDate).first().catch(() => ({ cnt: 0 })),
    ]);
    readyTargetsTomorrow = epSchedRow?.sched_date === tomorrowCairoDate;
    tomorrowBuffered = Number(tomorrowBufferRow?.cnt || 0);
  }
  const allowRollingTPlusOneBuffer = doneToday >= dailyTarget && hhmm >= '13:00' && readyTargetsTomorrow && tomorrowBuffered < 1;
  const effectiveDailyTarget = allowRollingTPlusOneBuffer ? (dailyTarget + 1) : dailyTarget;
  if (doneToday >= effectiveDailyTarget) {
    return {
      dispatched: false,
      reason: 'WINDOW_DAILY_TARGET_MET',
      done_today: doneToday,
      tomorrow_buffered: tomorrowBuffered,
      target: effectiveDailyTarget,
    };
  }

  // Fail-closed active GitHub run check on creator_os_studio.yml
  try {
    const runsResp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/runs?per_page=5',
      {
        headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Studio-Catchup/1.0' },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!runsResp?.ok) return { dispatched: false, reason: `GITHUB_CHECK_HTTP_${runsResp?.status || 0}` };
    const runsData = await runsResp.json().catch(() => null);
    const workflowRuns = Array.isArray(runsData?.workflow_runs) ? runsData.workflow_runs : [];
    const activeRun = workflowRuns.find((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status));
    if (activeRun) return { dispatched: false, reason: 'STUDIO_ALREADY_RUNNING', run_id: activeRun.id };
    if (activeLock?.idempotency_key) {
      // Only bypass a pre-upload IN_PROGRESS lock early when GitHub explicitly confirms its run finished as failure/cancelled!
      const lockRun = workflowRuns.find((r) => String(r?.id || '') === lockRunId);
      const provenDeadPreUpload = Boolean(lockRun && lockRun.status === 'completed' && ['failure', 'cancelled'].includes(lockRun.conclusion));
      if (!provenDeadPreUpload) {
        return { dispatched: false, reason: 'ACTIVE_STUDIO_LOCK', lock: activeLock.idempotency_key };
      }
    }
  } catch {
    return { dispatched: false, reason: 'GITHUB_CHECK_UNAVAILABLE' };
  }

  const claimed = await claimRecovery(db, `studio-catchup:${channelId}:${cairo.date}`, nowMs, {
    maxAttempts: allowRollingTPlusOneBuffer ? (hasBackupGeminiKey ? 10 : 8) : (hasBackupGeminiKey ? 8 : 6),
    baseBackoffMs: 2400000,
    maxBackoffMs: 3600000,
  }).catch(() => false);
  if (!claimed) return { dispatched: false, reason: 'COOLDOWN_OR_CAP' };

  const disp = await fetchImpl(
    'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'P2Media-Studio-Catchup/1.0',
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        ref: String(env?.GITHUB_WORKFLOW_REF || 'main').trim() || 'main',
        inputs: {
          channel_id: channelId,
          format: 'short',
          dialect: 'egyptian',
          tts_engine: 'gemini',
          publish_youtube: 'true',
        },
      }),
    },
  ).catch(() => null);
  const ok = Boolean(disp?.ok || disp?.status === 204);
  return {
    dispatched: ok,
    reason: ok ? (allowRollingTPlusOneBuffer ? 'DISPATCHED_ROLLING_T_PLUS_1_BUFFER' : 'DISPATCHED_EARLY_STUDIO_RENDER') : `DISPATCH_HTTP_${disp?.status || 0}`,
    episode_id: readyEp.id,
    http_status: disp?.status || 0,
    done_today: doneToday,
    tomorrow_buffered: tomorrowBuffered,
    rolling_t_plus_1_buffer: allowRollingTPlusOneBuffer,
    target: effectiveDailyTarget,
  };
}

/**
 * Pillar 3 — 15:30 Cairo Zero-Output Fast-Track Circuit Breaker (`maybeRunAfternoonZeroOutputFastTrack`):
 * Checks between 15:30 and 22:30 Cairo whether today still has ZERO ready/remediating/uploaded episodes
 * after the morning workday finished with 0 released episodes or stalled >30m (excluding intentional `HOLD_DAY`).
 * Fenced to max 2 attempts/day and max 1 rescue episode/day, then immediately eligible for Studio render.
 */
export async function maybeRunAfternoonZeroOutputFastTrack(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  wdRow = null,
  fastTrackRescueFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space') {
    return { triggered: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  if (hhmm < '15:30' || hhmm >= '22:30') {
    return { triggered: false, reason: 'OUTSIDE_FAST_TRACK_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { triggered: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const activeOrDone = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready', 'qa_recheck_pending', 'qa_blocked_needs_fix')
          OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
              AND COALESCE(TRIM(youtube_video_id), '') <> ''
              AND substr(created_at, 1, 10) = ?))`
  ).bind(channelId, cairo.date).first().catch(() => ({ cnt: 1 }));
  if (Number(activeOrDone?.cnt || 0) > 0) {
    return { triggered: false, reason: 'TODAY_ALREADY_HAS_ACTIVE_OR_PUBLISHED_EPISODE', count: Number(activeOrDone.cnt) };
  }

  // If normal workday is still actively executing (<30m since last task step), let it finish naturally first.
  const currentWd = wdRow || await db.prepare(
    `SELECT idempotency_key, status, updated_at FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key LIKE ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${cairo.date}%`).first().catch(() => null);
  if (currentWd && ['COUNCIL_CLAIMED', 'WORKER_CLAIMED', 'JOB_ASSIGNED', 'QUEUED'].includes(currentWd.status)) {
    const ageMs = currentWd.updated_at ? (nowMs - Date.parse(currentWd.updated_at)) : Infinity;
    if (ageMs < 30 * 60 * 1000) {
      return { triggered: false, reason: 'NORMAL_WORKDAY_STILL_ACTIVE', workday_status: currentWd.status };
    }
  }
  // If workday just completed and normal slot release hasn't been attempted at all yet, let normal release run first.
  if (currentWd && ['COMPLETED', 'PARTIAL'].includes(currentWd.status)) {
    const relAttempts = await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope = 'studio_workday_release' AND channel_id = ? AND idempotency_key LIKE ?`
    ).bind(channelId, `studio-workday-release:${channelId}:${cairo.date}:%`).first().catch(() => ({ cnt: 0 }));
    if (Number(relAttempts?.cnt || 0) === 0) {
      return { triggered: false, reason: 'AWAITING_INITIAL_WORKDAY_RELEASE' };
    }
  }

  const claimed = await claimRecovery(db, `fast-track-zero-output:${channelId}:${cairo.date}`, nowMs, {
    maxAttempts: 2,
    baseBackoffMs: 1800000,
    maxBackoffMs: 3600000,
  }).catch(() => false);
  if (!claimed) return { triggered: false, reason: 'COOLDOWN_OR_CAP' };

  const rescueFn = typeof fastTrackRescueFn === 'function'
    ? fastTrackRescueFn
    : await import('./api/episodes.js').then((m) => m.releaseFastTrackZeroOutputEpisode).catch(() => null);
  if (typeof rescueFn !== 'function') {
    return { triggered: false, reason: 'RESCUE_FN_UNAVAILABLE' };
  }
  const outcome = await rescueFn(env, { channelId, targetDate: cairo.date, fetchImpl })
    .catch((err) => ({ ok: false, status: 'FAST_TRACK_CALL_ERROR', error: String(err?.message || err).slice(0, 140) }));
  return { triggered: true, ...outcome };
}

/**
 * Phase 2 — Calm-window Evergreen Reserve Replenishment Guard (`maybeReplenishEvergreenReserve`):
 * Runs strictly between 14:00 and 22:00 Cairo when today already has >= 1 active/published episode,
 * zero Studio locks are running, and `evergreen_reserve` READY count < 2 (max 1 replenishment/day).
 */
export async function maybeReplenishEvergreenReserve(env, {
  channelId = 'tamanina_space',
  cairo = cairoNow(),
  replenishReserveFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = env?.DB;
  if (!db || String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() !== 'production' || channelId !== 'tamanina_space') {
    return { triggered: false, reason: 'NOT_APPLICABLE' };
  }
  const hhmm = String(cairo?.hhmm || '');
  if (hhmm < '14:00' || hhmm >= '22:00') {
    return { triggered: false, reason: 'OUTSIDE_RESERVE_WINDOW' };
  }
  const allowed = await db.prepare(`SELECT 1 live FROM creator_channels c
    JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id='global'
    WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
      AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1`).bind(channelId).first().catch(() => null);
  if (!allowed?.live) return { triggered: false, reason: 'NOT_LIVE_OR_PROTECTED' };

  const hasReserve = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='evergreen_reserve'").first().catch(() => null);
  if (!hasReserve) return { triggered: false, reason: 'EVERGREEN_TABLE_MISSING' };

  const [todayEpRow, activeLock, readyReserveRow] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready')
            OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
                AND COALESCE(TRIM(youtube_video_id), '') <> ''
                AND substr(created_at, 1, 10) = ?))`
    ).bind(channelId, cairo.date).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT idempotency_key FROM omega_idempotency_keys
        WHERE idempotency_key LIKE ? AND status = 'IN_PROGRESS' LIMIT 1`
    ).bind(`studio-active:${channelId}:%`).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM evergreen_reserve WHERE channel_id = ? AND status = 'READY'`
    ).bind(channelId).first().catch(() => ({ cnt: 2 })),
  ]);

  if (Number(todayEpRow?.cnt || 0) < 1) return { triggered: false, reason: 'PRIMARY_PRODUCTION_PRIORITY' };
  if (activeLock?.idempotency_key) return { triggered: false, reason: 'ACTIVE_STUDIO_LOCK' };
  if (Number(readyReserveRow?.cnt || 0) >= 2) return { triggered: false, reason: 'RESERVE_ALREADY_FULL', ready_count: Number(readyReserveRow.cnt) };

  const claimed = await claimRecovery(db, `evergreen-replenish-sweep:${channelId}:${cairo.date}`, nowMs, {
    maxAttempts: 2,
    baseBackoffMs: 3600000,
    maxBackoffMs: 7200000,
  }).catch(() => false);
  if (!claimed) return { triggered: false, reason: 'COOLDOWN_OR_CAP' };

  const fn = typeof replenishReserveFn === 'function'
    ? replenishReserveFn
    : await import('./api/episodes.js').then((m) => m.replenishEvergreenReserveEpisode).catch(() => null);
  if (typeof fn !== 'function') return { triggered: false, reason: 'REPLENISH_FN_UNAVAILABLE' };

  const out = await fn(env, { channelId, targetDate: cairo.date, fetchImpl })
    .catch((err) => ({ ok: false, status: 'RESERVE_SWEEP_ERROR', error: String(err?.message || err).slice(0, 140) }));
  return { triggered: true, ...out };
}

/**
 * Independent 15-Minute Cloudflare Heartbeat (`runCloudflareHeartbeatSweep`, $0.00, 0 LLM calls):
 * Eliminates reliance on unreliable GitHub Actions `on: schedule:` by reliably checking every 15 minutes:
 *   (a) Reaps stale >25m IN_PROGRESS locks, orphaned OMG-TSK-DEL-* delegations, & stale RESERVED SandBase rows,
 *   (b) Triggers workday recovery / auto-release via `recoverAutonomousDailyProductionLifecycle` when stalled/eligible,
 *   (c) Dispatches `private_telegram_recovery.yml` if any TG_RUNNING (>5m) or TG_WAITING checkpoint is open,
 *   (d) Runs `discoverLiveInstitutionalSignals` so employees never go blind during GitHub cron gaps.
 */
export async function runCloudflareHeartbeatSweep(rawEnv, {
  channelId = 'tamanina_space',
  releaseWorkdayFn = null,
  conveneMeetingFn = null,
  qaRemediationSweepFn = null,
  fastTrackRescueFn = null,
  replenishReserveFn = null,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }

  const reaped = await reapStaleIdempotencyLocks(db, { thresholdMinutes: 25, nowMs, studioReleaseThresholdMinutes: 8 }).catch(() => ({ ok: false, reaped_count: 0 }));
  const { _guard_verdict: _hbGuardInternal, ...providerQuotaGuard } = await runLiveProviderQuotaGuardSweep(db, channelId)
    .catch(() => ({ guard_module_invoked: false, status: 'GUARD_SWEEP_ERROR' }));

  const cairo = cairoNow();
  // Peek today's workday FIRST (< 5ms D1 read) so when a COMPLETED/PARTIAL workday is waiting for
  // studio_workday_release, we preserve ~90s of Cloudflare's 104s request budget for Writer LLM failover
  // instead of starving Paid -> Gemini Backup behind slow non-essential pre-release sweeps!
  const wdRow = await db.prepare(
    `SELECT idempotency_key, status, updated_at, json_extract(response_json,'$.commit_sha') workday_sha FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key LIKE ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${cairo.date}%`).first().catch(() => null);
  const completedWdWaitingStudio = Boolean(
    wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status)
    && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production'
    && typeof releaseWorkdayFn === 'function'
    && Number((await db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_idempotency_keys
        WHERE scope='studio_workday_release' AND channel_id=? AND idempotency_key LIKE ?
          AND status IN ('COMPLETED','COMPLETED_REJECTED','OUTCOME_UNVERIFIED')`
    ).bind(channelId, `studio-workday-release:${channelId}:${cairo.date}:%`).first().catch(() => ({ cnt: 2 })))?.cnt || 0) < 2
  );

  // (a.0) Deterministic critical workday recovery (0 LLM calls; skipped if today's workday is ALREADY COMPLETED!)
  let deterministicWorkdayRecovery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && wdRow?.status !== 'COMPLETED') {
    deterministicWorkdayRecovery = await runDeterministicWorkdayRecoverySweep(env, {
      channelId,
      workdayDate: cairo.date,
      fetchImpl,
    }).catch((err) => ({ ok: false, action: 'DETERMINISTIC_RECOVERY_ERROR', error: String(err?.message || err).slice(0, 140) }));
  }

  const signals = completedWdWaitingStudio ? [] : await discoverLiveInstitutionalSignals(db, channelId).catch(() => []);
  const {watchCouncil}=await import('./_council-watch.js');
  // The date-scoped recovery below must not hide a pending pre-midnight job.
  const carry= !wdRow && cairo.hhmm<'10:15' && await db.prepare(
    `SELECT 1 pending FROM omega_idempotency_keys w JOIN omega_tasks t
       ON t.id=json_extract(w.response_json,'$.job.task_id') AND t.correlation_id=w.correlation_id AND t.channel_id=w.channel_id
       WHERE w.scope='founder_live_workday' AND w.channel_id=? AND w.status IN ('JOB_ASSIGNED','QUEUED')
         AND w.idempotency_key='founder-live-workday:'||w.channel_id||':'||date(?,'-1 day')
         AND t.status='PENDING' AND datetime(w.updated_at)<=datetime('now','-25 minutes')
         AND coalesce(datetime(json_extract(w.response_json,'$.resume_after')),datetime('now'))<=datetime('now') LIMIT 1`
  ).bind(channelId,cairo.date).first().catch(()=>null);
  // The runner may disappear after saving today's meeting before dispatching its workday.
  // Resume that meeting anytime during the day (00:05–23:45), never convene a replacement.
  const orphanMeeting=!wdRow && !carry?.pending && channelId==='tamanina_space' && cairo.hhmm>='00:05' && cairo.hhmm<'23:45'
    && await db.prepare('SELECT 1 present FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
      .bind('CMTG-PUB:'+channelId+':'+cairo.date,channelId,cairo.date).first().catch(()=>null);
  const morningWatch=!orphanMeeting && !wdRow && !carry?.pending && channelId==='tamanina_space'
    ? await watchCouncil(env,cairo,hasActiveMorningWorkflowRun,fetchImpl,nowMs).catch(()=>'WATCH_UNVERIFIED') : null;
  const wdAgeMs = wdRow?.updated_at ? (Date.now() - Date.parse(wdRow.updated_at)) : Infinity;
  const needsWorkdayLifecycle = Boolean(
    orphanMeeting?.present===1 || carry?.pending===1 || (['JOB_ASSIGNED','QUEUED','COUNCIL_UNVERIFIED','WORKER_OUTCOME_UNVERIFIED'].includes(wdRow?.status) && wdRow.workday_sha && env.CF_PAGES_COMMIT_SHA
      && wdRow.workday_sha!==env.CF_PAGES_COMMIT_SHA)
    || (wdRow && ['WORKER_CLAIMED', 'JOB_ASSIGNED', 'QUEUED', 'COUNCIL_UNVERIFIED', 'WORKER_FAILED'].includes(wdRow.status) && wdAgeMs > 25 * 60 * 1000)
    || (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status))
  );
  // (a.1) FAST zero-LLM critical dispatches (< 2s total) MUST run BEFORE slow LLM-bound `recoverAutonomousDailyProductionLifecycle`
  // so a 90s episode-release step can NEVER starve Telegram recovery or Early Studio Render dispatch!
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  const openTgRow = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints
      WHERE channel_id = ? AND capability = 'private_telegram'
        AND (status = 'TG_WAITING'
             OR (status IN ('TG_RUNNING', 'TG_INLINE_RUNNING') AND datetime(updated_at) <= datetime('now', '-5 minutes')))`
  ).bind(channelId).first().catch(() => ({ cnt: 0 }));
  const openTgCount = Number(openTgRow?.cnt || 0);
  let telegramRecoveryDispatch = { needed: openTgCount > 0, dispatched: false, open_checkpoints: openTgCount };
  if (openTgCount > 0 && ghToken) {
    try {
      const activeResp = await fetchImpl(
        'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/private_telegram_recovery.yml/runs?per_page=5',
        {
          headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Cloudflare-Heartbeat/1.0' },
          signal: AbortSignal.timeout(8000),
        },
      );
      const activeData = activeResp?.ok ? await activeResp.json().catch(() => null) : null;
      const alreadyRunning = Boolean((activeData?.workflow_runs || []).some((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)));
      if (!alreadyRunning) {
        const disp = await fetchImpl(
          'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/private_telegram_recovery.yml/dispatches',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ghToken}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
              'User-Agent': 'P2Media-Cloudflare-Heartbeat/1.0',
            },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({ ref: 'main', inputs: { mode: 'general_sweep' } }),
          },
        );
        telegramRecoveryDispatch = {
          needed: true,
          dispatched: disp?.status === 204 || disp?.ok === true,
          http_status: disp?.status || 0,
          open_checkpoints: openTgCount,
        };
      } else {
        telegramRecoveryDispatch = { needed: true, dispatched: false, reason: 'ALREADY_RUNNING', open_checkpoints: openTgCount };
      }
    } catch (err) {
      telegramRecoveryDispatch = { needed: true, dispatched: false, error: String(err?.message || err).slice(0, 120), open_checkpoints: openTgCount };
    }
  }

  // (a.1b) Essential Daily Intelligence Sweep ($0.00 via dedicated Backup Gemini keys):
  // Guarantees BOTH Marwan's same-day competitor video study AND Salma's own-channel visual self-audit
  // exist in D1 independently of /api/meeting's 100s timeout!
  // Deferred when an urgent studio_workday_release is about to consume this tick's LLM budget (runs on next tick).
  let dailyMarwanSalmaIntel = completedWdWaitingStudio ? { status: 'DEFERRED_FOR_STUDIO_RELEASE' } : null;
  const hasBackupGemForIntel = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
  if (!completedWdWaitingStudio && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && channelId === 'tamanina_space' && hasBackupGemForIntel && cairo.hhmm >= '00:10') {
    try {
      const [todayMarwanRow, recentSalmaRow] = await Promise.all([
        db.prepare(
          `SELECT COUNT(DISTINCT json_extract(payload_json, '$.video_id')) AS cnt FROM omega_forge_radar_signals
            WHERE channel_id = ? AND source = 'marwan_daily_youtube_scout'
              AND json_valid(payload_json)
              AND json_extract(payload_json, '$.scouted_on_cairo_date') = ?`
        ).bind(channelId, cairo.date).first().catch(() => null),
        db.prepare(
          `SELECT id FROM omega_forge_radar_signals
            WHERE channel_id = ? AND source = 'salma_channel_self_audit'
              AND datetime(created_at) >= datetime('now', '-3 days')
            LIMIT 1`
        ).bind(channelId).first().catch(() => null),
      ]);
      const marwanNeedsToday = Number(todayMarwanRow?.cnt || 0) < 2;
      if (marwanNeedsToday || !recentSalmaRow?.id) {
        const intelClaimed = await claimRecovery(db, `daily-intel-marwan-salma:${channelId}:${cairo.date}`, nowMs, {
          maxAttempts: 8,
          baseBackoffMs: 600000,
          maxBackoffMs: 840000,
        }).catch(() => false);
        if (intelClaimed) {
          const [mRes, sRes] = await Promise.race([
            Promise.all([
              marwanNeedsToday
                ? runDailyCompetitorVideoScout(db, env, { channelId, date: cairo.date, fetchImpl }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 80) }))
                : Promise.resolve({ ok: true, skipped: true, reason: 'ALREADY_FRESH_TODAY' }),
              !recentSalmaRow?.id
                ? runSalmaChannelSelfVideoAudit(db, env, { channelId, date: cairo.date, fetchImpl }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 80) }))
                : Promise.resolve({ ok: true, skipped: true, reason: 'ALREADY_FRESH_3D' }),
            ]),
            new Promise((resolve) => setTimeout(() => resolve([{ ok: false, reason: 'HEARTBEAT_INTEL_TIMEOUT' }, { ok: false, reason: 'HEARTBEAT_INTEL_TIMEOUT' }]), 30000)),
          ]);
          dailyMarwanSalmaIntel = {
            marwan: mRes?.status || mRes?.reason || (mRes?.ok ? 'OK' : 'FAILED'),
            salma: sRes?.status || sRes?.reason || (sRes?.ok ? 'OK' : 'FAILED'),
          };
        } else {
          dailyMarwanSalmaIntel = { status: 'COOLDOWN_OR_CAP' };
        }
      } else {
        dailyMarwanSalmaIntel = { marwan: 'FRESH_TODAY', salma: 'FRESH_3D' };
      }
    } catch (err) {
      dailyMarwanSalmaIntel = { error: String(err?.message || err).slice(0, 100) };
    }
  }

  let studioCatchupDispatch = await maybeDispatchLateStudioRender(env, {
    channelId,
    cairo,
    fetchImpl,
    nowMs,
  }).catch((err) => ({ dispatched: false, reason: 'CATCHUP_ERROR', error: String(err?.message || err).slice(0, 120) }));

  // (a.2) Workday continuation / release check if workday is stalled >25m or completed awaiting release
  let lifecycle = null;
  if (needsWorkdayLifecycle && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    lifecycle = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId,
      triggerSlot: 'cloudflare_heartbeat',
      releaseWorkdayFn,
      conveneMeetingFn,
      fetchImpl,
    }).catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 140) }));
  }

  // (a.3) Pillar 3 — 15:30 Cairo Fast-Track Zero-Output Circuit Breaker: if normal lifecycle still left 0 episodes
  // on an active non-HOLD_DAY afternoon, produce 1 independent Hager-approved Short and immediately kick Studio render!
  let fastTrackRescue = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    fastTrackRescue = await maybeRunAfternoonZeroOutputFastTrack(env, {
      channelId,
      cairo,
      wdRow,
      fastTrackRescueFn,
      fetchImpl,
      nowMs,
    }).catch((err) => ({ triggered: false, reason: 'FAST_TRACK_SWEEP_ERROR', error: String(err?.message || err).slice(0, 120) }));
    if (!studioCatchupDispatch?.dispatched && (fastTrackRescue?.episode_id || lifecycle?.studio_release?.released?.some((r) => r?.episode_id))) {
      studioCatchupDispatch = await maybeDispatchLateStudioRender(env, {
        channelId,
        cairo,
        fetchImpl,
        nowMs,
      }).catch(() => studioCatchupDispatch);
    }
  }

  // (a.4) Phase 2 — Calm-window Evergreen Reserve auto-replenishment (keeps >= 2 READY approved Shorts)
  let evergreenReplenish = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && !fastTrackRescue?.triggered) {
    evergreenReplenish = await maybeReplenishEvergreenReserve(env, {
      channelId,
      cairo,
      replenishReserveFn,
      fetchImpl,
      nowMs,
    }).catch((err) => ({ triggered: false, reason: 'RESERVE_SWEEP_ERROR', error: String(err?.message || err).slice(0, 120) }));
  }

  // (a.5) AGT-09 (Jana) — Post employee-authored first engagement comment once scheduled videos flip Public (idempotent, $0.00)
  let janaFirstComments = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    janaFirstComments = await postJanaFirstCommentsForPublicEpisodes(db, env, {
      channelId,
      fetchImpl,
      limit: 2,
    }).catch(() => null);
  }

  // (b) Retry any retry-safe FAILED_RETRYABLE outbox reports & recover missing workday report (deduplicated!)
  let outboxRetry = null;
  let missingWorkdayReportRecovery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    outboxRetry = await retryFailedProactiveOutbox(db, env, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false }),
      maxItems: 2,
    }).catch(() => null);
    if (wdRow && ['COMPLETED', 'PARTIAL'].includes(wdRow.status)) {
      missingWorkdayReportRecovery = await recoverMissingWorkdayReport(env, {
        channelId,
        workdayDate: cairo.date,
      }).catch(() => null);
    }
  }

  // (b.5) Closed-loop QA auto-remediation sweep (`qa_recheck_pending` + `qa_blocked_needs_fix`)
  let qaAutoRemediation = null;
  if (typeof qaRemediationSweepFn === 'function') {
    qaAutoRemediation = await qaRemediationSweepFn(env, {
      channelId,
      fetchImpl,
      maxRechecks: 2,
      maxSubstantive: 2,
    }).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 140) }));
  }

  // (b.6) Immediate durable delivery & retry sweep for all pending/interrupted FORGE invention proposals (zero daily cap!)
  let forgeProposalDelivery = null;
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    forgeProposalDelivery = await drainQueuedForgeProposalsToGate1(db, env, {
      channelId,
      fetchImpl,
      sendTelegram: true,
      limit: 20,
    }).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 140) }));
  }

  // (b.7) Independent background V4/V5 Arena continuity whenever resource reserves permit
  // (NEVER postpones scientific experiments for any 7-day observation window; strictly preserves Production reserves & fail-closed active-run check!)
  let arenaBackgroundRecovery = null;
  if (!needsWorkdayLifecycle && String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production' && env?.ARENA_DB && env.ARENA_DB !== db) {
    arenaBackgroundRecovery = await maybeDispatchUnattendedArenaRecovery(env, {
      triggerSource: 'cloudflare_heartbeat',
      slot: 'heartbeat_background_arena',
      fetchImpl,
      nowMs,
    }).catch(() => null);
  }

  await writeOmegaAuditLog(db, {
    actor: 'cloudflare_heartbeat',
    action: 'CLOUDFLARE_HEARTBEAT_SWEEP',
    channelId,
    correlationId: createCorrelationId('OMG-HB'),
    outcome: 'OK',
    detail: {
      reaped_locks: reaped.reaped_count || 0,
      reaped_delegations: reaped.reaped_delegations || 0,
      reaped_sandbase_reservations: reaped.reaped_sandbase_reservations || 0,
      provider_quota_guard_invoked: Boolean(providerQuotaGuard?.guard_module_invoked),
      provider_quota_guard_status: providerQuotaGuard?.status || null,
      provider_quota_guard_locks_reaped: Number(providerQuotaGuard?.locks_reaped || 0),
      deterministic_workday_recovery_action: deterministicWorkdayRecovery?.action || null,
      deterministic_workday_recovery_dispatch: deterministicWorkdayRecovery?.status || deterministicWorkdayRecovery?.recovery?.dispatch_status || null,
      signals_detected: signals.length,
      signal_types: [...new Set(signals.map((s) => s.signal_type))],
      morning_watch:morningWatch,
      daily_marwan_salma_intel: dailyMarwanSalmaIntel,
      studio_catchup_dispatch: studioCatchupDispatch?.reason || null,
      fast_track_zero_output_status: fastTrackRescue?.status || fastTrackRescue?.reason || null,
      evergreen_replenish_status: evergreenReplenish?.status || evergreenReplenish?.reason || null,
      workday_lifecycle_triggered: needsWorkdayLifecycle,
      workday_recovery_status: lifecycle?.workday_recovery?.status || lifecycle?.workday_recovery?.reason || null,
      outbox_recovered_count: Number(outboxRetry?.recovered_count || 0),
      missing_workday_report_status: missingWorkdayReportRecovery?.status || null,
      qa_rechecks_dispatched: Number(qaAutoRemediation?.rechecks_dispatched || 0),
      qa_rechecks_escalated: Number(qaAutoRemediation?.rechecks_escalated || 0),
      qa_substantive_remediated: Number(qaAutoRemediation?.substantive_remediation?.remediated_count || 0),
      forge_proposals_delivered: Number(forgeProposalDelivery?.delivered_count || 0),
      forge_proposals_status: forgeProposalDelivery?.status || null,
      arena_background_dispatched: Boolean(arenaBackgroundRecovery?.dispatched),
      arena_background_reason: arenaBackgroundRecovery?.reason || (arenaBackgroundRecovery?.dispatched ? 'DISPATCHED' : null),
      telegram_recovery: telegramRecoveryDispatch,
      spend_usd: 0,
    },
  }).catch(() => {});

  return {
    ok: true,
    channel_id: channelId,
    reaped,
    provider_quota_guard: providerQuotaGuard,
    deterministic_workday_recovery: deterministicWorkdayRecovery,
    signals_count: signals.length,
    signal_types: [...new Set(signals.map((s) => s.signal_type))],
    workday_lifecycle_triggered: needsWorkdayLifecycle,
    lifecycle,
    outbox_retry: outboxRetry,
    missing_workday_report_recovery: missingWorkdayReportRecovery,
    qa_auto_remediation: qaAutoRemediation,
    studio_catchup_dispatch: studioCatchupDispatch,
    fast_track_zero_output: fastTrackRescue,
    evergreen_replenish: evergreenReplenish,
    forge_proposal_delivery: forgeProposalDelivery,
    arena_background_recovery: arenaBackgroundRecovery,
    telegram_recovery: telegramRecoveryDispatch,
    spend_usd: 0,
  };
}

/**
 * Institution-wide synthesis verification & bounded autonomous recovery entry point for ALL 16 employees
 * across non-Telegram workflows (collaboration, autonomous problem ownership, executive synthesis).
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
  } = await import('./_omega-synthesis-recovery.js');
  const {
    EXECUTIVE_TOOL_REGISTRY,
    executeAuthorizedExecutiveTool,
  } = await import('./_omega-executive-tools.js');
  const readOnlyTools = new Set(
    Object.entries(EXECUTIVE_TOOL_REGISTRY)
      .filter(([, meta]) => meta?.mode === 'read_live')
      .map(([name]) => name)
  );
  const { CANONICAL_AGENT_BY_ID: canonicalMap } = await import('./_creator-core.js');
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
