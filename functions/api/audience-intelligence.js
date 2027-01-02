/**
 * P2Media Studio V5 — Audience Intelligence & Official YouTube Reporting API v1 CTR Endpoint
 * GET  /api/audience-intelligence?channel_id=zozo_crew
 * POST /api/audience-intelligence { action: "sync_all" | "sync_reporting" | "sync_shorts_intelligence" | "run_salma_learning" | "import_studio_csv" | "update_portfolio_allocation" }
 */
import { isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { loadJudgedLessons } from '../_infrastructure/d1/tested-lesson-repository.js';
import {
  collectOfficialShortsIntelligence,
  computeImpressionWeightedCtr,
  ensureAudienceIntelligenceTables,
  getOrUpdatePortfolioStrategy,
  importYouTubeStudioCsv,
  loadLatestSalmaFeedbackForAgents,
  runSalmaAudienceLearningEngine,
  syncYouTubeAudienceComments,
  syncYouTubeReportingJobsAndReports,
} from '../_audience-intelligence.js';

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { ok: false, detail: 'D1 database binding missing' });
  await ensureAudienceIntelligenceTables(db);

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    const [jobsRes, dlRes, reachRes, shortsRes, csvRes, findings, portfolio, testedLessons] = await Promise.all([
      db.prepare('SELECT * FROM yt_reporting_jobs WHERE channel_id = ? ORDER BY report_type_id ASC').bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM yt_reporting_downloads WHERE channel_id = ? ORDER BY downloaded_at DESC LIMIT 20').bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT report_date, video_id, traffic_source_type, device_type, video_thumbnail_impressions, video_thumbnail_impressions_ctr, report_type_id
                  FROM yt_reach_daily_metrics WHERE channel_id = ? ORDER BY report_date DESC LIMIT 100`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare("SELECT * FROM yt_shorts_intelligence WHERE channel_id = ? AND window_label = 'rolling_28d' ORDER BY views DESC LIMIT 15").bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM yt_studio_csv_imports WHERE channel_id = ? ORDER BY imported_at DESC LIMIT 15').bind(channelId).all().catch(() => ({ results: [] })),
      loadLatestSalmaFeedbackForAgents(db, { channelId }),
      getOrUpdatePortfolioStrategy(db, { channelId }),
      loadJudgedLessons(db, channelId).catch(() => null),
    ]);

    const reachRows = reachRes.results || [];
    const basicRows = reachRows.filter((r) => r.report_type_id === 'channel_reach_basic_a1');
    const weightedCtr = computeImpressionWeightedCtr(basicRows);

    return jsonResponse(200, {
      ok: true,
      channel_id: channelId,
      ctr_ingestion_status: weightedCtr.impression_weighted_ctr_pct !== null ? 'INGESTED_LIVE' : 'PENDING_DATA',
      impression_weighted_ctr: weightedCtr,
      reporting_jobs: jobsRes.results || [],
      downloaded_reports_count: (dlRes.results || []).length,
      downloaded_reports: dlRes.results || [],
      daily_reach_rows_count: reachRows.length,
      daily_reach_rows: reachRows.slice(0, 20),
      shorts_intelligence: (shortsRes.results || []).map((s) => ({
        ...s,
        retention_curve: (() => { try { return JSON.parse(s.retention_curve_json || '[]'); } catch { return []; } })(),
        traffic_sources: (() => { try { return JSON.parse(s.traffic_sources_json || '[]'); } catch { return []; } })(),
      })),
      studio_csv_imports: csvRes.results || [],
      salma_agent_feedback: findings,
      portfolio_allocation: portfolio,
      tested_lessons: testedLessons,
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  }
  const body = await request.json().catch(() => ({}));
  const channelId = String(body?.channel_id || 'zozo_crew');
  const action = String(body?.action || 'sync_all');

  if (action === 'sync_reporting') {
    const res = await syncYouTubeReportingJobsAndReports(env, {
      channelId,
      createdAfter: String(body?.created_after || ''),
      maxDownloadsPerRun: Number(body?.max_downloads || 12),
    });
    return jsonResponse(res.ok ? 200 : 502, res);
  }

  if (action === 'sync_shorts_intelligence') {
    const res = await collectOfficialShortsIntelligence(env, {
      channelId,
      lookbackDays: Number(body?.lookback_days || 28),
    });
    return jsonResponse(res.ok ? 200 : 502, res);
  }

  if (action === 'run_salma_learning') {
    const res = await runSalmaAudienceLearningEngine(db, { channelId });
    return jsonResponse(res.ok ? 200 : 500, res);
  }

  if (action === 'import_studio_csv') {
    const res = await importYouTubeStudioCsv(db, {
      channelId,
      csvText: String(body?.csv_text || ''),
      reportDate: String(body?.report_date || ''),
    });
    return jsonResponse(res.ok ? 200 : 400, res);
  }

  if (action === 'update_portfolio_allocation') {
    try {
      const updated = await getOrUpdatePortfolioStrategy(db, {
        channelId,
        provenPct: body?.proven_pct,
        variationPct: body?.variation_pct,
        experimentalPct: body?.experimental_pct,
        rationaleAr: body?.rationale_ar || '',
        updatedBy: body?.updated_by || 'AGT-01+AGT-03',
      });
      return jsonResponse(200, { ok: true, portfolio_allocation: updated });
    } catch (err) {
      return jsonResponse(400, { ok: false, error: String(err.message || err) });
    }
  }

  if (action === 'sync_comments') {
    const res = await syncYouTubeAudienceComments(env, {
      channelId,
      maxVideos: Number(body?.max_videos || 10),
      maxPagesPerVideo: Number(body?.max_pages_per_video || 3),
    });
    return jsonResponse(res.ok ? 200 : 502, res);
  }

  if (action === 'sync_all') {
    const reporting = await syncYouTubeReportingJobsAndReports(env, { channelId });
    const shorts = await collectOfficialShortsIntelligence(env, { channelId });
    const comments = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 3 })
      .catch((e) => ({ ok: false, status: 'COMMENTS_SYNC_EXCEPTION', errors: [{ reason: 'EXCEPTION', message: String(e?.message || e).slice(0, 160) }] }));
    const learning = await runSalmaAudienceLearningEngine(db, { channelId });
    return jsonResponse(200, {
      ok: Boolean(reporting.ok || shorts.ok || comments.ok),
      channel_id: channelId,
      ctr_ingestion_status: reporting.ctr_ingestion_status || 'PENDING_DATA',
      reporting,
      shorts_intelligence: shorts,
      comments_sync: comments,
      salma_learning: learning,
    });
  }

  return jsonResponse(400, { ok: false, detail: `Unsupported action: ${action}` });
}
