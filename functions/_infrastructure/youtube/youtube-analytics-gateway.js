/**
 * P2Media Clean Architecture — YouTube Reporting API, Shorts Intelligence & Comments Gateway
 * ===========================================================================================
 */

import { outbound as fetch } from "../../_studio-transport.js";
import { executeForgeCapability as extractRetention } from "../../../forge/data_tools/shorts_retention_curve_extractor.mjs";
import { executeForgeCapability as readStayed } from "../../../forge/data_tools/shorts_stayed_to_watch_analyzer.mjs";
import { cairoNow, ensureCreatorTables, recordAgentMemory, resolveYouTubeOAuthCredentialsAsync, uid } from "../../_creator-core.js";
import {
  REQUIRED_REPORT_TYPES,
  parseCsvRows,
  parseNullableNumber,
  normalizeCtrPercent,
  computeImpressionWeightedCtr,
  computeViewerAnonId,
  isChannelSelfComment,
  buildKnownSelfViewerAnonIds,
  OFFICIAL_SHORTS_WINDOW_SOURCE,
} from "../../_domain/analytics/audience-policies.js";

export async function ensureAudienceIntelligenceTables(db) {
  if (!db) return;
  await ensureCreatorTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS yt_reporting_jobs (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      report_type_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      create_time TEXT DEFAULT '',
      last_synced_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      UNIQUE(channel_id, report_type_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yt_reporting_downloads (
      report_id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      job_id TEXT NOT NULL,
      report_type_id TEXT NOT NULL,
      start_time TEXT DEFAULT '',
      end_time TEXT DEFAULT '',
      create_time TEXT DEFAULT '',
      rows_imported INTEGER NOT NULL DEFAULT 0,
      downloaded_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yt_reach_daily_metrics (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      report_date TEXT NOT NULL,
      video_id TEXT NOT NULL,
      traffic_source_type TEXT NOT NULL DEFAULT '',
      traffic_source_detail TEXT NOT NULL DEFAULT '',
      device_type TEXT NOT NULL DEFAULT '',
      operating_system TEXT NOT NULL DEFAULT '',
      video_thumbnail_impressions INTEGER,
      video_thumbnail_impressions_ctr REAL,
      report_type_id TEXT NOT NULL DEFAULT 'channel_reach_basic_a1',
      source TEXT NOT NULL DEFAULT 'youtube_reporting_api_v1',
      updated_at TEXT NOT NULL,
      UNIQUE(channel_id, report_date, video_id, traffic_source_type, device_type, report_type_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yt_shorts_intelligence (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      video_id TEXT NOT NULL,
      window_label TEXT NOT NULL DEFAULT 'rolling_28d',
      views INTEGER,
      engaged_views INTEGER,
      avg_view_duration_sec REAL,
      avg_pct_viewed REAL,
      retention_curve_json TEXT DEFAULT '[]',
      shares INTEGER,
      comments INTEGER,
      subscribers_gained INTEGER,
      traffic_sources_json TEXT DEFAULT '[]',
      thumbnail_impressions INTEGER,
      impression_weighted_ctr REAL,
      stayed_to_watch_pct REAL,
      shown_in_feed INTEGER,
      swiped_away_pct REAL,
      unavailable_official_metrics_json TEXT DEFAULT '["stayed_to_watch_pct","shown_in_feed","swiped_away_pct"]',
      source TEXT NOT NULL DEFAULT 'youtube_analytics_v2_official',
      evaluated_at TEXT NOT NULL,
      UNIQUE(channel_id, video_id, window_label)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS yt_studio_csv_imports (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      video_id TEXT NOT NULL,
      report_date TEXT NOT NULL,
      shown_in_feed INTEGER,
      stayed_to_watch_pct REAL,
      swiped_away_pct REAL,
      impressions INTEGER,
      ctr_pct REAL,
      imported_at TEXT NOT NULL,
      UNIQUE(channel_id, video_id, report_date)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS salma_learning_findings (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      target_agent_id TEXT NOT NULL,
      dimension_key TEXT NOT NULL,
      sample_size INTEGER NOT NULL DEFAULT 0,
      min_sample_met INTEGER NOT NULL DEFAULT 0,
      confidence_level TEXT NOT NULL DEFAULT 'insufficient_sample',
      correlation_vs_causation_note TEXT NOT NULL,
      finding_ar TEXT NOT NULL,
      actionable_recommendation_ar TEXT NOT NULL,
      evidence_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS content_portfolio_strategy (
      channel_id TEXT PRIMARY KEY,
      proven_pct INTEGER NOT NULL DEFAULT 60,
      variation_pct INTEGER NOT NULL DEFAULT 30,
      experimental_pct INTEGER NOT NULL DEFAULT 10,
      rationale_ar TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'AGT-01+AGT-03',
      updated_at TEXT NOT NULL
    )`),
  ]);

  const now = cairoNow().iso;
  await db.prepare(
    `INSERT OR IGNORE INTO content_portfolio_strategy (
      channel_id, proven_pct, variation_pct, experimental_pct, rationale_ar, updated_by, updated_at
    ) VALUES (?, 60, 30, 10, ?, 'AGT-01+AGT-03', ?)`
  ).bind(
    'zozo_crew',
    'التوزيع التكيفي الابتدائي للمجلس التنفيذي: 60% قوالب ناجحة مثبتة بالبيانات + 30% تنويعات ذكية عليها + 10% تجارب إبداعية جديدة (قابل للتعديل بناءً على الأداء الحقيقي).',
    now,
  ).run().catch(() => {});
}

// RFC-4180 CSV parser supporting quoted fields and preserving empty cells as null (NEVER 0!)

export async function refreshYouTubeAccessToken(env, channelId = 'zozo_crew') {
  const { clientId: cid, clientSecret: csec, refreshToken: rtok } = await resolveYouTubeOAuthCredentialsAsync(env, channelId);
  if (!cid || !csec || !rtok) {
    return { ok: false, reason: `youtube_oauth_not_configured_${channelId}`, access_token: null };
  }
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      client_id: cid,
      client_secret: csec,
      refresh_token: rtok,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!resp.ok) {
    const errTxt = (await resp.text().catch(() => '')).slice(0, 200);
    return { ok: false, reason: `oauth_http_${resp.status}:${errTxt}`, access_token: null };
  }
  const data = await resp.json();
  const token = String(data?.access_token || '').trim();
  if (!token) return { ok: false, reason: 'missing_access_token', access_token: null };
  return { ok: true, access_token: token, scope: String(data?.scope || '') };
}

/** Read only public, processed videos owned by the exact configured channel. */
export async function readPublicYouTubeVideos(env, { channelId, youtubeChannelId, ids }) {
  const { expectedYtChannelId } = await resolveYouTubeOAuthCredentialsAsync(env,channelId);
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(youtubeChannelId || '') || youtubeChannelId!==expectedYtChannelId
      || !Array.isArray(ids) || !ids.length || ids.length>50 || ids.some(id=>!/^[A-Za-z0-9_-]{11}$/.test(id))) return null;
  const auth=await refreshYouTubeAccessToken(env,channelId);
  if (!auth.ok) return null;
  const query=new URLSearchParams({part:'snippet,status,statistics',id:[...new Set(ids)].join(','),
    fields:'items(id,snippet(channelId,publishedAt),status(privacyStatus,uploadStatus,publishAt),statistics(viewCount))'});
  const response=await fetch('https://www.googleapis.com/youtube/v3/videos?'+query,{
    headers:{authorization:'Bearer '+auth.access_token},redirect:'error',signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) return null;
  const data=await response.json();
  if (!Array.isArray(data.items)) return null;
  const observedAt=new Date().toISOString();
  const videos=[];
  for (const video of data.items) {
    const published=Date.parse(video?.snippet?.publishedAt);
    if (!ids.includes(video?.id) || video.snippet?.channelId!==youtubeChannelId || video.status?.privacyStatus!=='public'
        || video.status.uploadStatus!=='processed' || video.status.publishAt
        || !Number.isFinite(published) || published>Date.parse(observedAt)) continue;
    const count=String(video.statistics?.viewCount ?? '');
    videos.push({id:video.id,publishedAt:new Date(published).toISOString(),
      views:/^\d+$/.test(count) && Number.isSafeInteger(Number(count)) ? Number(count) : null});
  }
  return {observedAt,videos};
}

/**
 * 1. Official YouTube Reporting API v1 Integration:
 * - reportTypes.list
 * - jobs.list (paginated) + jobs.create for channel_reach_basic_a1 & channel_reach_combined_a1
 * - jobs.reports.list (paginated, delayed/historical backfill aware)
 * - authenticated CSV download + idempotent deduplication into Cloudflare D1
 * - NEVER stores 0 for missing CTR; reports PENDING_DATA honestly until Google generates first report!
 */
export async function syncYouTubeReportingJobsAndReports(env, {
  channelId = 'zozo_crew',
  createdAfter = '',
  maxDownloadsPerRun = 12,
  retentionDays = 90,
} = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, ctr_ingestion_status: 'ERROR', reason: 'missing_d1' };
  await ensureAudienceIntelligenceTables(db);

  const auth = await refreshYouTubeAccessToken(env, channelId);
  if (!auth.ok) {
    return { ok: false, ctr_ingestion_status: 'AUTH_ERROR', reason: auth.reason };
  }
  const accessToken = auth.access_token;
  const now = cairoNow().iso;

  // Step 1: Discover official report types via reportTypes.list
  const rtResp = await fetch('https://youtubereporting.googleapis.com/v1/reportTypes?includeSystemManaged=true', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(12000),
  });
  const rtText = await rtResp.text().catch(() => '');
  if (!rtResp.ok) {
    return {
      ok: false,
      ctr_ingestion_status: 'REPORTING_API_UNAVAILABLE',
      http_status: rtResp.status,
      error: rtText.slice(0, 300),
    };
  }
  const rtJson = JSON.parse(rtText || '{}');
  const availableTypes = Array.isArray(rtJson?.reportTypes) ? rtJson.reportTypes : [];
  const availableIds = new Set(availableTypes.map((t) => String(t.id || '')));

  // Step 2: List all existing jobs with full pagination (jobs.list)
  const existingJobs = [];
  let jobPageToken = '';
  for (let p = 0; p < 5; p++) {
    const jUrl = `https://youtubereporting.googleapis.com/v1/jobs?includeSystemManaged=true${jobPageToken ? `&pageToken=${encodeURIComponent(jobPageToken)}` : ''}`;
    const jr = await fetch(jUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
    if (!jr.ok) break;
    const jj = await jr.json().catch(() => ({}));
    if (Array.isArray(jj?.jobs)) existingJobs.push(...jj.jobs);
    jobPageToken = String(jj?.nextPageToken || '');
    if (!jobPageToken) break;
  }

  // Step 3: Ensure persistent jobs exist for BOTH channel_reach_basic_a1 & channel_reach_combined_a1
  const ensuredJobs = [];
  for (const reqType of REQUIRED_REPORT_TYPES) {
    if (!availableIds.has(reqType.id)) {
      ensuredJobs.push({ report_type_id: reqType.id, status: 'NOT_OFFERED_BY_GOOGLE', job_id: null });
      continue;
    }
    let job = existingJobs.find((j) => j.reportTypeId === reqType.id);
    let action = 'reused_existing';
    if (!job) {
      const cr = await fetch('https://youtubereporting.googleapis.com/v1/jobs', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ reportTypeId: reqType.id, name: reqType.name }),
      });
      if (cr.ok) {
        job = await cr.json();
        action = 'created_new';
      } else {
        const ce = (await cr.text().catch(() => '')).slice(0, 200);
        ensuredJobs.push({ report_type_id: reqType.id, status: `create_failed_http_${cr.status}`, error: ce, job_id: null });
        continue;
      }
    }

    await db.prepare(
      `INSERT INTO yt_reporting_jobs (id, channel_id, report_type_id, job_id, name, create_time, last_synced_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
       ON CONFLICT(channel_id, report_type_id) DO UPDATE SET
         job_id = excluded.job_id, name = excluded.name, create_time = excluded.create_time, last_synced_at = excluded.last_synced_at, status = 'ACTIVE'`
    ).bind(uid('YTJ'), channelId, reqType.id, String(job.id), String(job.name || reqType.name), String(job.createTime || ''), now).run().catch(() => {});

    ensuredJobs.push({
      report_type_id: reqType.id,
      job_id: String(job.id),
      name: String(job.name || reqType.name),
      create_time: String(job.createTime || ''),
      action,
      reports_discovered: 0,
      reports_downloaded_now: 0,
      reports_skipped_dedup: 0,
      rows_imported_now: 0,
    });
  }

  // Step 4: Paginate jobs.reports.list, deduplicate, and download new CSVs with Bearer auth!
  let totalReportsDiscovered = 0;
  let totalReportsDownloaded = 0;
  let totalRowsImported = 0;
  const importedSamples = [];

  for (const ej of ensuredJobs) {
    if (!ej.job_id) continue;
    const reports = [];
    let rPageToken = '';
    for (let p = 0; p < 5; p++) {
      let rUrl = `https://youtubereporting.googleapis.com/v1/jobs/${encodeURIComponent(ej.job_id)}/reports?pageSize=25`;
      if (createdAfter) rUrl += `&createdAfter=${encodeURIComponent(createdAfter)}`;
      if (rPageToken) rUrl += `&pageToken=${encodeURIComponent(rPageToken)}`;
      const rr = await fetch(rUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
      if (!rr.ok) break;
      const rj = await rr.json().catch(() => ({}));
      if (Array.isArray(rj?.reports)) reports.push(...rj.reports);
      rPageToken = String(rj?.nextPageToken || '');
      if (!rPageToken) break;
    }
    ej.reports_discovered = reports.length;
    totalReportsDiscovered += reports.length;

    // Sort newest first so recent daily metrics import first within per-run cap
    reports.sort((a, b) => String(b.startTime || b.createTime || '').localeCompare(String(a.startTime || a.createTime || '')));

    for (const rep of reports) {
      if (totalReportsDownloaded >= maxDownloadsPerRun) break;
      const repId = String(rep.id || '');
      const dlUrl = String(rep.downloadUrl || '');
      if (!repId || !dlUrl) continue;

      const seen = await db.prepare('SELECT report_id FROM yt_reporting_downloads WHERE report_id = ? LIMIT 1')
        .bind(repId).first().catch(() => null);
      if (seen?.report_id) {
        ej.reports_skipped_dedup += 1;
        continue;
      }

      const csvResp = await fetch(dlUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(20000),
      });
      if (!csvResp.ok) continue;
      const csvText = await csvResp.text();
      const parsedRows = parseCsvRows(csvText);

      let importedForReport = 0;
      for (const row of parsedRows) {
        const rawDate = String(row.date || '').trim();
        const reportDate = /^\d{8}$/.test(rawDate)
          ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
          : (rawDate || String(rep.startTime || '').slice(0, 10));
        const videoId = String(row.video_id || '').trim();
        if (!reportDate || !videoId) continue;

        const impressions = parseNullableNumber(row.video_thumbnail_impressions);
        const ctrPct = normalizeCtrPercent(row.video_thumbnail_impressions_ctr, { fromReportingRatio: true });
        const trafficType = String(row.traffic_source_type || '');
        const trafficDetail = String(row.traffic_source_detail || '');
        const deviceType = String(row.device_type || '');
        const osName = String(row.operating_system || '');

        await db.prepare(
          `INSERT INTO yt_reach_daily_metrics (
            id, channel_id, report_date, video_id, traffic_source_type, traffic_source_detail,
            device_type, operating_system, video_thumbnail_impressions, video_thumbnail_impressions_ctr,
            report_type_id, source, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'youtube_reporting_api_v1', ?)
          ON CONFLICT(channel_id, report_date, video_id, traffic_source_type, device_type, report_type_id) DO UPDATE SET
            video_thumbnail_impressions = excluded.video_thumbnail_impressions,
            video_thumbnail_impressions_ctr = excluded.video_thumbnail_impressions_ctr,
            traffic_source_detail = excluded.traffic_source_detail,
            operating_system = excluded.operating_system,
            updated_at = excluded.updated_at`
        ).bind(
          uid('RCH'), channelId, reportDate, videoId, trafficType, trafficDetail,
          deviceType, osName, impressions === null ? null : Math.round(impressions), ctrPct,
          ej.report_type_id, now,
        ).run().catch(() => {});

        importedForReport += 1;
        if (importedSamples.length < 10) {
          importedSamples.push({
            report_date: reportDate,
            video_id: videoId,
            report_type_id: ej.report_type_id,
            traffic_source_type: trafficType || null,
            video_thumbnail_impressions: impressions === null ? null : Math.round(impressions),
            video_thumbnail_impressions_ctr_pct: ctrPct,
          });
        }
      }

      await db.prepare(
        `INSERT OR IGNORE INTO yt_reporting_downloads (
          report_id, channel_id, job_id, report_type_id, start_time, end_time, create_time, rows_imported, downloaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        repId, channelId, ej.job_id, ej.report_type_id,
        String(rep.startTime || ''), String(rep.endTime || ''), String(rep.createTime || ''),
        importedForReport, now,
      ).run().catch(() => {});

      ej.reports_downloaded_now += 1;
      ej.rows_imported_now += importedForReport;
      totalReportsDownloaded += 1;
      totalRowsImported += importedForReport;
    }
  }

  // Data retention cleanup for raw download audit receipts older than retentionDays (preserves metrics!)
  if (retentionDays > 0) {
    const cutoffIso = new Date(Date.now() - retentionDays * 86400 * 1000).toISOString().slice(0, 19);
    await db.prepare('DELETE FROM yt_reporting_downloads WHERE channel_id = ? AND downloaded_at < ?')
      .bind(channelId, cutoffIso).run().catch(() => {});
  }

  // Compute aggregate impression-weighted CTR strictly from stored real rows (basic preferred to avoid double-counting!)
  const storedBasic = (await db.prepare(
    `SELECT video_id, report_date, video_thumbnail_impressions, video_thumbnail_impressions_ctr
     FROM yt_reach_daily_metrics
     WHERE channel_id = ? AND report_type_id = 'channel_reach_basic_a1'
     ORDER BY report_date DESC LIMIT 500`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

  const weightedSummary = computeImpressionWeightedCtr(storedBasic);
  const ctrIngestionStatus = storedBasic.length > 0 && weightedSummary.impression_weighted_ctr_pct !== null
    ? 'INGESTED_LIVE'
    : 'PENDING_DATA';

  // Update creator_channels.ctr_percent ONLY if real Reporting API data exists (NEVER overwrite with 0!)
  if (ctrIngestionStatus === 'INGESTED_LIVE' && weightedSummary.impression_weighted_ctr_pct !== null) {
    await db.prepare('UPDATE creator_channels SET ctr_percent = ?, updated_at = ? WHERE id = ?')
      .bind(weightedSummary.impression_weighted_ctr_pct, now, channelId).run().catch(() => {});
  }

  return {
    ok: true,
    synced_at_cairo: now,
    ctr_ingestion_status: ctrIngestionStatus,
    official_report_types_discovered: availableTypes.length,
    reach_report_types_available: availableTypes.filter((t) => /reach/i.test(t.id)).map((t) => ({ id: t.id, name: t.name })),
    jobs: ensuredJobs,
    total_reports_discovered: totalReportsDiscovered,
    total_reports_downloaded_now: totalReportsDownloaded,
    total_rows_imported_now: totalRowsImported,
    stored_basic_rows_count: storedBasic.length,
    impression_weighted_summary: weightedSummary,
    imported_row_samples: importedSamples,
    honesty_note: ctrIngestionStatus === 'PENDING_DATA'
      ? 'PENDING_DATA: YouTube Reporting jobs are active and verified, but Google has not yet generated the first bulk CSV report (Google SLA: 24–48 hours after job creation). Missing CTR is stored as NULL, never 0.'
      : `LIVE CTR INGESTED: ${storedBasic.length} real daily reach rows imported from YouTube Reporting API v1.`,
  };
}

/**
 * 2. Official Shorts Intelligence Collector:
 * Collects official YouTube Analytics API v2 metrics (views, engagedViews, avgViewDuration, avgPctViewed,
 * audience retention curves, shares, comments, subscribersGained, traffic sources) + joins real Reporting API CTR
 * & optional YouTube Studio CSV imports. Explicitly marks unavailable UI-only Shorts metrics as UNAVAILABLE.
 */

export async function collectOfficialShortsIntelligence(env, { channelId = 'zozo_crew', lookbackDays = 28 } = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, reason: 'missing_d1' };
  const days = Number(lookbackDays);
  if (!Number.isSafeInteger(days) || days < 1 || days > 365) return { ok: false, reason: 'invalid_lookback_days' };
  await ensureAudienceIntelligenceTables(db);
  const channel = await db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(channel?.youtube_channel_id || '')) return { ok: false, reason: 'youtube_channel_binding_missing' };
  // Query the specific channel, never whichever channel the token happens to own.
  const channelFilter = encodeURIComponent(`channel==${channel.youtube_channel_id}`);
  const auth = await refreshYouTubeAccessToken(env, channelId);
  if (!auth.ok) return { ok: false, reason: auth.reason };
  const accessToken = auth.access_token;
  const cairo = cairoNow();
  const now = cairo.iso;
  const pacificToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric',
    month: '2-digit', day: '2-digit' }).format(new Date());
  const endDate = new Date(Date.parse(`${pacificToday}T00:00:00Z`) - 86400 * 1000).toISOString().slice(0, 10);
  const startDate = new Date(Date.parse(`${endDate}T00:00:00Z`) - (days - 1) * 86400 * 1000).toISOString().slice(0, 10);
  const windowLabel = `rolling_${days}d`;

  // 1) Query per-video official metrics — probe `engagedViews` directly first!
  let engagedViewsSupported = false;
  let videoRows = [];
  let metricHeaders = [];
  const tryVideoMetrics = async (metricsStr) => {
    const url = `https://youtubeanalytics.googleapis.com/v2/reports?ids=${channelFilter}&startDate=${startDate}&endDate=${endDate}&dimensions=video%2CcreatorContentType&metrics=${encodeURIComponent(metricsStr)}&sort=-views&maxResults=15`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return { ok: false, status: r.status, err: (await r.text().catch(() => '')).slice(0, 200) };
    const j = await r.json();
    return {
      ok: true,
      headers: (j?.columnHeaders || []).map((c) => c.name),
      rows: Array.isArray(j?.rows) ? j.rows : [],
    };
  };

  const tryVideoMetricsByIds = async (metricsStr, shortVideoIds) => {
    const filterParam = encodeURIComponent(`video==${shortVideoIds.join(',')}`);
    const url = `https://youtubeanalytics.googleapis.com/v2/reports?ids=${channelFilter}&startDate=${startDate}&endDate=${endDate}&dimensions=video&metrics=${encodeURIComponent(metricsStr)}&filters=${filterParam}&sort=-views&maxResults=15`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return { ok: false, status: r.status, err: (await r.text().catch(() => '')).slice(0, 200) };
    const j = await r.json();
    return {
      ok: true,
      headers: (j?.columnHeaders || []).map((c) => c.name),
      rows: Array.isArray(j?.rows) ? j.rows : [],
    };
  };

  let vRes = await tryVideoMetrics('views,engagedViews,averageViewDuration,averageViewPercentage,shares,comments,subscribersGained');
  if (vRes.ok) {
    engagedViewsSupported = true;
    metricHeaders = vRes.headers;
    videoRows = vRes.rows;
  } else {
    vRes = await tryVideoMetrics('views,averageViewDuration,averageViewPercentage,shares,comments,subscribersGained');
    if (vRes.ok) {
      metricHeaders = vRes.headers;
      videoRows = vRes.rows;
    }
  }

  let usedVerifiedShortIdsFallback = false;
  if (vRes.ok && ['creatorContentType', 'video', 'views'].every((h) => metricHeaders.includes(h))) {
    engagedViewsSupported = metricHeaders.includes('engagedViews');
    videoRows = videoRows.filter((row) => row[metricHeaders.indexOf('creatorContentType')] === 'SHORTS');
  } else {
    videoRows = [];
  }

  // Section 01 Sensor Repair: Some channels (including newer Shorts channels like tamanina_space) return empty or HTTP 400
  // on `creatorContentType` dimension. When that happens, query official YouTube Analytics v2 strictly filtered to verified
  // `format = 'short'` published video IDs owned by `channelId` (NEVER includes long-form, NEVER fabricates metrics!).
  if (videoRows.length === 0) {
    const knownShortsRes = await db.prepare(
      `SELECT DISTINCT youtube_video_id FROM creator_episodes
        WHERE channel_id = ? AND format = 'short'
          AND youtube_video_id IS NOT NULL AND TRIM(youtube_video_id) != ''
        ORDER BY created_at DESC LIMIT 15`
    ).bind(channelId).all().catch(() => ({ results: [] }));
    const knownShortIds = (knownShortsRes?.results || [])
      .map((r) => String(r.youtube_video_id || '').trim())
      .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id));
    if (knownShortIds.length > 0) {
      let fbRes = await tryVideoMetricsByIds('views,engagedViews,averageViewDuration,averageViewPercentage,shares,comments,subscribersGained', knownShortIds);
      if (!fbRes.ok) {
        fbRes = await tryVideoMetricsByIds('views,averageViewDuration,averageViewPercentage,shares,comments,subscribersGained', knownShortIds);
      }
      if (fbRes.ok && ['video', 'views'].every((h) => fbRes.headers.includes(h))) {
        vRes = fbRes;
        metricHeaders = fbRes.headers;
        engagedViewsSupported = metricHeaders.includes('engagedViews');
        videoRows = fbRes.rows;
        usedVerifiedShortIdsFallback = true;
      }
    }
  }

  if (!vRes.ok) return { ok: false, reason: 'youtube_video_report_unavailable', provider_status: vRes.status };
  if (!usedVerifiedShortIdsFallback && !['creatorContentType', 'video', 'views'].every((h) => metricHeaders.includes(h))) {
    return { ok: false, reason: 'youtube_video_report_dimensions_unavailable' };
  }

  // 2) Channel-level Traffic Sources breakdown (official Analytics v2!)
  const channelTrafficSources = [];
  try {
    const tsUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=${channelFilter}&startDate=${startDate}&endDate=${endDate}&dimensions=insightTrafficSourceType&metrics=views,estimatedMinutesWatched&sort=-views&maxResults=10`;
    const tsResp = await fetch(tsUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) });
    if (tsResp.ok) {
      const tsJson = await tsResp.json();
      for (const r of (tsJson?.rows || [])) {
        channelTrafficSources.push({
          traffic_source_type: String(r[0] || ''),
          views: Number(r[1] || 0),
          estimated_minutes_watched: Number(r[2] || 0),
        });
      }
    }
  } catch (_) {}

  // 3) For top 5 videos, fetch official Audience Retention Curve + Per-Video Traffic Sources!
  const videoSummaries = [];
  let savedRows = 0;
  for (let idx = 0; idx < videoRows.length; idx++) {
    const row = videoRows[idx];
    const rec = Object.fromEntries(metricHeaders.map((h, i) => [h, row[i]]));
    const vid = String(rec.video || '');
    if (!vid) continue;

    const input = { channel_id: channelId, video_id: vid, startDate, endDate };
    let retentionCurve = [], retentionStatus = 'NOT_REQUESTED';
    let perVideoTraffic = [];
    if (idx < 5) {
      await Promise.all([
        extractRetention(input, { channelId, youtubeChannelId: channel.youtube_channel_id, accessToken })
          .then(result => {
            retentionStatus = result.status;
            if (result.ok) retentionCurve = result.curve;
          }),
        (async () => {
          try {
            const vtUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=${channelFilter}&startDate=${startDate}&endDate=${endDate}&dimensions=insightTrafficSourceType&metrics=views&filters=${encodeURIComponent(`video==${vid}`)}&sort=-views&maxResults=6`;
            const vtr = await fetch(vtUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) });
            if (vtr.ok) {
              const vtj = await vtr.json();
              perVideoTraffic = (vtj?.rows || []).map((p) => ({
                traffic_source_type: String(p[0] || ''),
                views: Number(p[1] || 0),
              }));
            }
          } catch (_) {}
        })(),
      ]);
    }

    // Join real Reporting API daily impressions/CTR (nullable — NEVER 0!)
    const reachRows = (await db.prepare(
      `SELECT video_thumbnail_impressions, video_thumbnail_impressions_ctr
       FROM yt_reach_daily_metrics
       WHERE channel_id = ? AND video_id = ? AND report_type_id = 'channel_reach_basic_a1'`
    ).bind(channelId, vid).all().catch(() => ({ results: [] }))).results || [];
    const ctrAgg = computeImpressionWeightedCtr(reachRows);

    // Join optional YouTube Studio CSV import (ONLY if user explicitly imported CSV — zero proxy metrics!)
    const analysis = await readStayed(input, { channelId, DB: db });
    const csvRow = analysis.studio;
    const impressions = ctrAgg.total_impressions ?? (csvRow?.impressions ?? null);
    const weightedCtr = ctrAgg.impression_weighted_ctr_pct ?? (csvRow?.ctr_pct ?? null);
    const stayedToWatch = analysis.stayed_to_watch_pct;
    const shownInFeed = csvRow?.shown_in_feed ?? null;
    const swipedAway = analysis.ok ? analysis.swiped_away_pct : null;

    const viewsVal = parseNullableNumber(rec.views);
    const engagedVal = engagedViewsSupported ? parseNullableNumber(rec.engagedViews) : null;
    const avgDur = parseNullableNumber(rec.averageViewDuration);
    const avgPct = parseNullableNumber(rec.averageViewPercentage);
    const sharesVal = parseNullableNumber(rec.shares);
    const commentsVal = parseNullableNumber(rec.comments);
    const subsVal = parseNullableNumber(rec.subscribersGained);

    // Do not replace a dated measurement with a failed request or relabel old data as fresh.
    const failedRead = !['MEASURED','NO_DATA','NOT_REQUESTED'].includes(retentionStatus)
      || ['STUDIO_READ_FAILED','INVALID_STUDIO_RESULT'].includes(analysis.status);
    // A first observation can still supply views. Only block updates to existing snapshots.
    const saved = await db.prepare(
      `INSERT INTO yt_shorts_intelligence (
        id, channel_id, video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed,
        retention_curve_json, shares, comments, subscribers_gained, traffic_sources_json,
        thumbnail_impressions, impression_weighted_ctr, stayed_to_watch_pct, shown_in_feed, swiped_away_pct,
        source, evaluated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, video_id, window_label) DO UPDATE SET
        views = excluded.views, engaged_views = excluded.engaged_views, avg_view_duration_sec = excluded.avg_view_duration_sec,
        avg_pct_viewed = excluded.avg_pct_viewed, retention_curve_json = excluded.retention_curve_json,
        shares = excluded.shares, comments = excluded.comments, subscribers_gained = excluded.subscribers_gained,
        traffic_sources_json = excluded.traffic_sources_json, thumbnail_impressions = excluded.thumbnail_impressions,
        impression_weighted_ctr = excluded.impression_weighted_ctr, stayed_to_watch_pct = excluded.stayed_to_watch_pct,
        shown_in_feed = excluded.shown_in_feed, swiped_away_pct = excluded.swiped_away_pct, source = excluded.source, evaluated_at = excluded.evaluated_at
        WHERE ? = 0`
    ).bind(
      uid('SHI'), channelId, vid, windowLabel, viewsVal, engagedVal, avgDur, avgPct,
      JSON.stringify(retentionCurve), sharesVal, commentsVal, subsVal, JSON.stringify(perVideoTraffic),
      impressions, weightedCtr, stayedToWatch, shownInFeed, swipedAway, OFFICIAL_SHORTS_WINDOW_SOURCE, now, Number(failedRead),
    ).run().catch(() => null);
    if (saved?.success === true && Number(saved.meta?.changes) > 0) savedRows += 1;

    videoSummaries.push({
      video_id: vid,
      views: viewsVal,
      engaged_views: engagedVal,
      avg_view_duration_sec: avgDur,
      avg_pct_viewed: avgPct,
      partial_read: failedRead,
      retention_status: retentionStatus,
      stayed_status: analysis.status,
      stayed_change_percentage_points: analysis.change_percentage_points ?? null,
      retention_curve_points: retentionCurve.length,
      retention_curve_preview: retentionCurve.slice(0, 4),
      shares: sharesVal,
      comments: commentsVal,
      subscribers_gained: subsVal,
      traffic_sources: perVideoTraffic,
      thumbnail_impressions: impressions,
      impression_weighted_ctr_pct: weightedCtr,
      stayed_to_watch_pct: stayedToWatch,
      shown_in_feed: shownInFeed,
      swiped_away_pct: swipedAway,
    });
  }

  return {
    ok: savedRows === videoSummaries.length,
    partial_reads: videoSummaries.filter(v => v.partial_read).length,
    status: videoSummaries.length === 0 ? 'NO_SHORTS_RETURNED'
      : savedRows === videoSummaries.length ? 'SHORTS_SNAPSHOT_PERSISTED' : 'SHORTS_SNAPSHOT_INCOMPLETE',
    rows_persisted: savedRows,
    synced_at_cairo: now,
    date_range: { start_date: startDate, end_date: endDate },
    official_api_metric_availability: {
      views: 'AVAILABLE_OFFICIAL_API',
      engagedViews: engagedViewsSupported ? 'AVAILABLE_OFFICIAL_API' : 'UNAVAILABLE_FOR_QUERY',
      averageViewDuration: 'AVAILABLE_OFFICIAL_API',
      averageViewPercentage: 'AVAILABLE_OFFICIAL_API',
      audienceWatchRatio_retention_curve: 'AVAILABLE_OFFICIAL_API',
      shares: 'AVAILABLE_OFFICIAL_API',
      comments: 'AVAILABLE_OFFICIAL_API',
      subscribersGained: 'AVAILABLE_OFFICIAL_API',
      insightTrafficSourceType: 'AVAILABLE_OFFICIAL_API',
      video_thumbnail_impressions: 'AVAILABLE_VIA_YOUTUBE_REPORTING_API_V1',
      video_thumbnail_impressions_ctr: 'AVAILABLE_VIA_YOUTUBE_REPORTING_API_V1',
      stayed_to_watch_pct: 'UNAVAILABLE_IN_OFFICIAL_API (optional YouTube Studio CSV import supported; zero proxy metrics)',
      shown_in_feed: 'UNAVAILABLE_IN_OFFICIAL_API (optional YouTube Studio CSV import supported; zero proxy metrics)',
      swiped_away_pct: 'UNAVAILABLE_IN_OFFICIAL_API (optional YouTube Studio CSV import supported; zero proxy metrics)',
    },
    channel_traffic_sources: channelTrafficSources,
    videos_collected: videoSummaries.length,
    videos: videoSummaries,
  };
}

/**
 * Optional YouTube Studio CSV importer for UI-only Shorts metrics (Shown in feed, Stayed to watch, Swiped away)
 * plus optional Impressions & CTR — NEVER invents proxy numbers for missing columns!
 */

export async function syncYouTubeAudienceComments(env, {
  channelId = 'tamanina_space',
  accessToken = '',
  youtubeChannelId = '',
  maxVideos = 10,
  maxPagesPerVideo = 3,
  maxTotalComments = 150,
  liveCustomHandle = '',
  fetchImpl = globalThis.fetch,
} = {}) {
  const db = env?.DB;
  const now = cairoNow().iso;
  const endDate = now.slice(0, 10);
  const safeMaxVideos = Math.max(1, Math.min(15, Number(maxVideos || 10)));
  const safeMaxPages = Math.max(1, Math.min(5, Number(maxPagesPerVideo || 3)));
  const safeMaxComments = Math.max(10, Math.min(300, Number(maxTotalComments || 150)));

  if (!db) {
    return {
      ok: false,
      status: 'DB_UNAVAILABLE',
      channel_id: channelId,
      comments_source: 'none',
      videos_scanned: 0,
      video_ids_scanned: [],
      pages_fetched: 0,
      comments_fetched: 0,
      comments_inserted: 0,
      comments_deduplicated: 0,
      total_stored_comments: 0,
      recent_comments: [],
      errors: [{ stage: 'init', reason: 'missing_d1', message: 'D1 database binding missing' }],
      synced_at: now,
    };
  }

  await db.prepare(`CREATE TABLE IF NOT EXISTS yt_recent_comments (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    viewer_anon_id TEXT NOT NULL,
    comment_text TEXT NOT NULL,
    likes_count INTEGER DEFAULT 0,
    published_at TEXT,
    fetched_at TEXT NOT NULL
  )`).run().catch(() => {});
  await db.prepare(
    `CREATE INDEX IF NOT EXISTS idx_yt_recent_comments_ch_vid ON yt_recent_comments(channel_id, video_id, published_at DESC)`
  ).run().catch(() => {});

  // Use ONLY dedicated YouTube/Google Data API keys — NEVER fall back to GEMINI_API_KEY (AI Studio keys lack YouTube Data v3 and trigger 401/403 subrequest exhaustion).
  const ytApiKey = String(
    env?.YOUTUBE_API_KEY
    || env?.GEMINI_YOUTUBE_API_KEY
    || env?.GOOGLE_API_KEY
    || ''
  ).trim();

  let oauthToken = String(accessToken || '').trim();
  let oauthRefreshErr = null;
  if (!oauthToken) {
    const auth = await refreshYouTubeAccessToken(env, channelId).catch((e) => ({ ok: false, reason: String(e?.message || e) }));
    if (auth?.ok && auth.access_token) {
      oauthToken = String(auth.access_token).trim();
    } else if (auth?.reason) {
      oauthRefreshErr = String(auth.reason);
    }
  }

  const errors = [];
  const authModesTried = new Set();
  let commentsSource = ytApiKey ? 'youtube_data_v3_commentThreads_apikey' : 'youtube_data_v3_commentThreads_oauth';

  const keyStatus = ytApiKey ? 'SET' : 'MISSING';
  let commentsScopeDenied = false;
  if (!ytApiKey && !oauthToken) {
    const { createCorrelationId, writeOmegaAuditLog } = await import("../../_omega-foundation.js");
    await writeOmegaAuditLog(db, {
      actor: 'AGT-03', action: 'YOUTUBE_COMMENTS_SYNC', channelId,
      correlationId: createCorrelationId('YT-CMT'), outcome: 'ERROR',
      detail: { status: 'AUTH_UNAVAILABLE', youtube_api_key: keyStatus, diagnostic_status: 'YOUTUBE_API_KEY_MISSING' },
    }).catch(() => {});
    errors.push({
      stage: 'auth',
      reason: oauthRefreshErr || 'NO_YOUTUBE_CREDENTIALS',
      message: 'Neither YOUTUBE_API_KEY nor YouTube OAuth access token is configured for read-only commentThreads sync.',
    });
    return {
      ok: false,
      status: 'AUTH_UNAVAILABLE',
      youtube_api_key: keyStatus,
      diagnostic_status: 'YOUTUBE_API_KEY_MISSING',
      channel_id: channelId,
      comments_source: 'none',
      auth_modes_tried: [],
      videos_scanned: 0,
      video_ids_scanned: [],
      pages_fetched: 0,
      comments_fetched: 0,
      comments_inserted: 0,
      comments_deduplicated: 0,
      total_stored_comments: 0,
      recent_comments: [],
      errors,
      synced_at: now,
    };
  }

  // Gather existing stored comment IDs + per-video latest published_at for incremental sync & deduplication
  const existingRows = (await db.prepare(
    `SELECT id, video_id, published_at FROM yt_recent_comments WHERE channel_id = ?`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const existingIdSet = new Set(existingRows.map((r) => String(r.id || '')));
  const latestPubByVideo = new Map();
  for (const r of existingRows) {
    const vid = String(r.video_id || '');
    const pub = String(r.published_at || '');
    if (vid && pub && (!latestPubByVideo.has(vid) || pub > latestPubByVideo.get(vid))) {
      latestPubByVideo.set(vid, pub);
    }
  }

  // Resolve top N published videos (prioritize videos with known comments > 0, then highest views, then recency)
  const [epRowsRes, shortsRowsRes, chRow] = await Promise.all([
    db.prepare(
      `SELECT id, youtube_video_id, COALESCE(views_count, 0) AS views_count, created_at
         FROM creator_episodes
        WHERE channel_id = ? AND NULLIF(TRIM(COALESCE(youtube_video_id, '')), '') IS NOT NULL
        ORDER BY COALESCE(views_count, 0) DESC, created_at DESC
        LIMIT 25`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT video_id, COALESCE(views, 0) AS views, COALESCE(comments, 0) AS comments, evaluated_at
         FROM yt_shorts_intelligence
        WHERE channel_id = ? AND NULLIF(TRIM(COALESCE(video_id, '')), '') IS NOT NULL
        ORDER BY COALESCE(comments, 0) DESC, COALESCE(views, 0) DESC
        LIMIT 25`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    youtubeChannelId
      ? db.prepare('SELECT youtube_channel_id, handle, name FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => ({ youtube_channel_id: youtubeChannelId }))
      : db.prepare('SELECT youtube_channel_id, handle, name FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
  ]);

  const resolvedYtChannelId = String(youtubeChannelId || chRow?.youtube_channel_id || '').trim();
  const knownSelfAnonIds = buildKnownSelfViewerAnonIds({
    channelId,
    channelHandle: chRow?.handle || '',
    channelName: chRow?.name || '',
  });
  let selfCommentsExcluded = 0;
  const selfCommentIdsToPurge = new Set();
  const videoScoreMap = new Map();
  for (const s of (shortsRowsRes?.results || [])) {
    const vid = String(s.video_id || '').trim();
    if (!vid) continue;
    videoScoreMap.set(vid, {
      video_id: vid,
      comments: Number(s.comments || 0),
      views: Number(s.views || 0),
      created_at: String(s.evaluated_at || ''),
    });
  }
  for (const e of (epRowsRes?.results || [])) {
    const vid = String(e.youtube_video_id || '').trim();
    if (!vid) continue;
    const prev = videoScoreMap.get(vid);
    videoScoreMap.set(vid, {
      video_id: vid,
      comments: prev?.comments || 0,
      views: Math.max(prev?.views || 0, Number(e.views_count || 0)),
      created_at: String(e.created_at || prev?.created_at || ''),
    });
  }

  const targetVideoIds = [...videoScoreMap.values()]
    .sort((a, b) => (b.comments - a.comments) || (b.views - a.views) || b.created_at.localeCompare(a.created_at))
    .slice(0, safeMaxVideos)
    .map((v) => v.video_id);

  const parseErrorPayload = async (resp) => {
    const raw = await resp.text().catch(() => '');
    try {
      const j = JSON.parse(raw);
      const firstErr = Array.isArray(j?.error?.errors) ? j.error.errors[0] : null;
      return {
        reason: String(firstErr?.reason || j?.error?.status || `HTTP_${resp.status}`),
        message: String(j?.error?.message || raw).slice(0, 200),
      };
    } catch {
      return { reason: `HTTP_${resp.status}`, message: raw.slice(0, 200) };
    }
  };

  // Helper: fetch a read-only GET commentThreads page using authorized credentials with transparent fallback
  // and immediate auth-scope short-circuiting (prevents Cloudflare Worker subrequest exhaustion across 10 videos).
  const blockedAuthModes = new Set();
  const isTerminalAuthError = (status, reason) => (
    status === 401
    || (status === 403 && /insufficientPermissions|accessNotConfigured|keyInvalid|forbidden|quotaExceeded/i.test(String(reason || '')))
  );
  const fetchCommentThreadsPage = async (baseUrlNoKey, { endpointLabel, videoId = '' }) => {
    const attempts = [];
    // When OAuth is available, try OAuth first on channel-wide or when no API key exists;
    // when API key exists, ALWAYS fall back to API key on 401/403 (and prefer API key on per-video public reads).
    const preferApiKeyFirst = Boolean(ytApiKey && endpointLabel === 'video_commentThreads');
    if (preferApiKeyFirst) {
      if (ytApiKey && !blockedAuthModes.has('apikey')) attempts.push({ mode: 'apikey', url: `${baseUrlNoKey}&key=${encodeURIComponent(ytApiKey)}`, headers: {} });
      if (oauthToken && !blockedAuthModes.has('oauth')) attempts.push({ mode: 'oauth', url: baseUrlNoKey, headers: { Authorization: `Bearer ${oauthToken}` } });
    } else {
      if (oauthToken && !blockedAuthModes.has('oauth')) attempts.push({ mode: 'oauth', url: baseUrlNoKey, headers: { Authorization: `Bearer ${oauthToken}` } });
      if (ytApiKey && !blockedAuthModes.has('apikey')) attempts.push({ mode: 'apikey', url: `${baseUrlNoKey}&key=${encodeURIComponent(ytApiKey)}`, headers: {} });
    }
    if (attempts.length === 0) {
      return { ok: false, auth_exhausted: true, error: null };
    }

    let lastErr = null;
    for (const att of attempts) {
      authModesTried.add(att.mode);
      try {
        const resp = await fetchImpl(att.url, {
          method: 'GET',
          headers: att.headers,
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const json = await resp.json().catch(() => ({ items: [] }));
          return { ok: true, mode: att.mode, data: json };
        }
        const detail = await parseErrorPayload(resp);
        lastErr = { video_id: videoId || null, endpoint: endpointLabel, auth_mode: att.mode, http_status: resp.status, ...detail };
        if (att.mode === 'oauth' && resp.status === 403 && detail.reason === 'insufficientPermissions') {
          commentsScopeDenied = true;
        }
        if (isTerminalAuthError(resp.status, detail.reason)) {
          blockedAuthModes.add(att.mode);
        }
        // Do not retry with second auth mode if comments are explicitly disabled on the video
        if (detail.reason === 'commentsDisabled') break;
      } catch (e) {
        lastErr = {
          video_id: videoId || null,
          endpoint: endpointLabel,
          auth_mode: att.mode,
          http_status: 0,
          reason: 'NETWORK_OR_TIMEOUT',
          message: String(e?.message || e).slice(0, 180),
        };
      }
    }
    if (lastErr) errors.push(lastErr);
    return { ok: false, auth_exhausted: blockedAuthModes.size >= ((ytApiKey ? 1 : 0) + (oauthToken ? 1 : 0)), error: lastErr };
  };

  const recentComments = [];
  const seenRunKeys = new Set();
  let pagesFetched = 0;
  let anyRequestSucceeded = false;
  let channelWideSucceededMode = null;

  const ingestPageItems = (items = [], fallbackVideoId = '') => {
    let newOnPage = 0;
    let totalOnPage = 0;
    for (const th of (Array.isArray(items) ? items : [])) {
      const top = th?.snippet?.topLevelComment?.snippet;
      const rawText = String(top?.textOriginal || top?.textDisplay || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!rawText) continue;
      totalOnPage += 1;
      const commentId = String(th?.id || th?.snippet?.topLevelComment?.id || '').trim();
      const vid = String(th?.snippet?.videoId || top?.videoId || fallbackVideoId || '').trim();
      const author = String(top?.authorDisplayName || 'مشاهد').slice(0, 40);
      const authorChannelId = String(top?.authorChannelId?.value || '').trim();
      if (isChannelSelfComment({
        authorChannelId,
        authorDisplayName: author,
        targetYoutubeChannelId: resolvedYtChannelId,
        channelHandle: chRow?.handle || '',
        channelName: chRow?.name || '',
      })) {
        selfCommentsExcluded += 1;
        if (commentId) selfCommentIdsToPurge.add(`${channelId}:${commentId}`);
        continue;
      }
      const publishedAt = String(top?.publishedAt || endDate);
      const dedupeKey = commentId ? `${channelId}:${commentId}` : `${channelId}:${vid}:${rawText.slice(0, 48)}`;
      if (seenRunKeys.has(dedupeKey)) continue;
      seenRunKeys.add(dedupeKey);
      if (!existingIdSet.has(dedupeKey)) newOnPage += 1;
      recentComments.push({
        comment_id: commentId,
        author,
        text: rawText.slice(0, 260),
        likes: Number(top?.likeCount || 0),
        video_id: vid,
        published_at: publishedAt,
      });
      if (recentComments.length >= safeMaxComments) break;
    }
    return { totalOnPage, newOnPage };
  };

  // Pass 1: Channel-wide commentThreads (1 quota unit; catches comments on any public video quickly)
  if (resolvedYtChannelId) {
    const chUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(resolvedYtChannelId)}&maxResults=50&order=time`;
    const chRes = await fetchCommentThreadsPage(chUrl, { endpointLabel: 'channel_commentThreads' });
    if (chRes.ok) {
      pagesFetched += 1;
      anyRequestSucceeded = true;
      channelWideSucceededMode = chRes.mode;
      commentsSource = chRes.mode === 'apikey'
        ? 'youtube_data_v3_commentThreads_apikey'
        : 'youtube_data_v3_commentThreads_oauth';
      ingestPageItems(chRes.data?.items || []);
    }
  }

  // Pass 2: Per-video paginated scan across top 10 published videos (including older high-view Shorts like 3Eh7mU9h5bc!)
  // Runs whenever channel-wide returned empty/failed OR when high-priority videos have uncollected comments.
  const videosScanned = [];
  const needPerVideoScan = targetVideoIds.length > 0 && (recentComments.length === 0 || !channelWideSucceededMode || targetVideoIds.some((vid) => {
    const meta = videoScoreMap.get(vid);
    const inRun = recentComments.some((c) => c.video_id === vid);
    const inDb = existingRows.some((r) => String(r.video_id || '') === vid);
    return (meta && meta.comments > 0 && !inRun && !inDb);
  }));

  if (needPerVideoScan) {
    for (const vid of targetVideoIds) {
      if (recentComments.length >= safeMaxComments) break;
      if (blockedAuthModes.size >= ((ytApiKey ? 1 : 0) + (oauthToken ? 1 : 0))) break;
      videosScanned.push(vid);
      let pageToken = '';
      const cursorPub = latestPubByVideo.get(vid) || '';
      let authExhausted = false;
      for (let page = 0; page < safeMaxPages; page += 1) {
        if (recentComments.length >= safeMaxComments) break;
        const vUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(vid)}&maxResults=50&order=time${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
        const vRes = await fetchCommentThreadsPage(vUrl, { endpointLabel: 'video_commentThreads', videoId: vid });
        if (!vRes.ok) {
          if (vRes.auth_exhausted) authExhausted = true;
          break;
        }
        pagesFetched += 1;
        anyRequestSucceeded = true;
        if (!channelWideSucceededMode) {
          commentsSource = vRes.mode === 'apikey'
            ? 'youtube_data_v3_video_comments_apikey'
            : 'youtube_data_v3_video_comments_oauth';
        }
        const items = Array.isArray(vRes.data?.items) ? vRes.data.items : [];
        const { totalOnPage, newOnPage } = ingestPageItems(items, vid);
        const nextTok = String(vRes.data?.nextPageToken || '').trim();
        // Incremental stop: if this page returned items and ALL of them were already persisted (or older than cursor), stop paginating this video.
        const oldestOnPage = items.length
          ? String(items[items.length - 1]?.snippet?.topLevelComment?.snippet?.publishedAt || '')
          : '';
        if (!nextTok || totalOnPage === 0 || (newOnPage === 0 && cursorPub && oldestOnPage && oldestOnPage <= cursorPub)) {
          break;
        }
        pageToken = nextTok;
      }
      if (authExhausted) break;
    }
  }

  let commentsInserted = 0;
  let commentsDeduplicated = 0;
  if (recentComments.length > 0) {
    const { sanitizeUntrustedForgeSignal } = await import("../../_omega-forge-core.js");
    for (const c of recentComments) {
      const piiScrubbed = String(c.text || '')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
        .replace(/(?:\+?\d[\d\s-]{8,}\d)/g, '[redacted-phone]');
      const cleanTxt = sanitizeUntrustedForgeSignal(piiScrubbed, { maxLen: 260 }).sanitized;
      if (!cleanTxt) continue;
      const anonId = computeViewerAnonId(c.author);
      const cidKey = c.comment_id
        ? `${channelId}:${c.comment_id}`
        : `${channelId}:${c.video_id || 'ch'}:${anonId}:${cleanTxt.slice(0, 32)}`;
      const alreadyExists = existingIdSet.has(cidKey);
      await db.prepare(`
        INSERT OR REPLACE INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(cidKey, channelId, c.video_id || '', anonId, cleanTxt, c.likes, c.published_at || endDate, now).run().catch(() => {});
      if (alreadyExists) {
        commentsDeduplicated += 1;
      } else {
        commentsInserted += 1;
        existingIdSet.add(cidKey);
      }
    }

    const digest = recentComments.slice(0, 5).map((c) => `«${c.text.slice(0, 70)}»`).join(' | ');
    await recordAgentMemory(db, {
      channelId,
      agentId: 'AGT-03',
      memoryType: 'audience_preference',
      titleAr: 'صوت الجمهور الحقيقي من تعليقات يوتيوب الأخيرة',
      lessonAr: `آخر تعليقات حقيقية على ${liveCustomHandle || channelId} (${commentsSource} • ${endDate}): ${digest}`,
      importance: 8,
    }).catch(() => {});
  }

  // Purge any historical channel self-comments (e.g. Jana's pinned engagement prompts) so yt_recent_comments stays 100% pure viewer voice
  for (const selfAnon of knownSelfAnonIds) {
    await db.prepare('DELETE FROM yt_recent_comments WHERE channel_id = ? AND viewer_anon_id = ?')
      .bind(channelId, selfAnon).run().catch(() => {});
  }
  for (const purgeCid of selfCommentIdsToPurge) {
    await db.prepare('DELETE FROM yt_recent_comments WHERE channel_id = ? AND id = ?')
      .bind(channelId, purgeCid).run().catch(() => {});
  }

  const totalRow = await db.prepare('SELECT COUNT(*) AS cnt FROM yt_recent_comments WHERE channel_id = ?')
    .bind(channelId).first().catch(() => ({ cnt: existingIdSet.size }));
  const totalStored = Number(totalRow?.cnt || 0);

  const hasCredentialOrScopeGap = !anyRequestSucceeded && (
    blockedAuthModes.size > 0
    || errors.some((e) => e?.http_status === 401 || e?.http_status === 403 || /insufficientPermissions|accessNotConfigured/i.test(String(e?.reason || '')))
  );
  const credentialGap = hasCredentialOrScopeGap
    ? {
        required: true,
        reason: commentsScopeDenied && !ytApiKey
          ? 'YOUTUBE_OAUTH_MISSING_COMMENTS_SCOPE_AND_NO_YOUTUBE_API_KEY'
          : 'YOUTUBE_DATA_API_V3_PERMISSION_REQUIRED',
        minimum_founder_action_ar: 'الحد الأدنى المطلوب من المؤسس: إضافة مفتاح YOUTUBE_API_KEY مجاني لقراءة التعليقات العامة (تفعيل YouTube Data API v3) في أسرار Cloudflare Pages، أو إعادة تفويض OAuth بصلاحية youtube.force-ssl.',
      }
    : null;

  const diagnostics = {
    youtube_api_key: keyStatus,
    diagnostic_status: commentsScopeDenied ? 'YOUTUBE_COMMENTS_403_INSUFFICIENT_PERMISSIONS'
      : !ytApiKey ? 'YOUTUBE_API_KEY_MISSING' : null,
  };
  // Credential diagnostics are independent from a successful public-key or OAuth fallback.
  try {
    const { createCorrelationId, writeOmegaAuditLog } = await import("../../_omega-foundation.js");
    await writeOmegaAuditLog(db, {
      actor: 'AGT-03',
      action: 'YOUTUBE_COMMENTS_SYNC',
      channelId,
      correlationId: createCorrelationId('YT-CMT'),
      outcome: anyRequestSucceeded ? 'OK' : 'ERROR',
      detail: {
        ...diagnostics,
        comments_source: commentsSource,
        auth_modes_tried: [...authModesTried],
        blocked_auth_modes: [...blockedAuthModes],
        credential_gap: credentialGap,
        videos_scanned: videosScanned.length,
        video_ids_scanned: videosScanned,
        pages_fetched: pagesFetched,
        comments_fetched: recentComments.length,
        comments_inserted: commentsInserted,
        comments_deduplicated: commentsDeduplicated,
        self_comments_excluded: selfCommentsExcluded,
        total_stored_comments: totalStored,
        errors: errors.slice(0, 6),
      },
    });
  } catch (_) {}

  return {
    ok: anyRequestSucceeded,
    ...diagnostics,
    status: anyRequestSucceeded
      ? (recentComments.length > 0 ? 'COMMENTS_SYNCED' : 'SYNCED_ZERO_COMMENTS_FOUND')
      : (hasCredentialOrScopeGap ? 'CREDENTIAL_OR_API_SCOPE_REQUIRED' : 'COMMENTS_SYNC_FAILED'),
    channel_id: channelId,
    comments_source: anyRequestSucceeded ? commentsSource : 'none',
    auth_modes_tried: [...authModesTried],
    blocked_auth_modes: [...blockedAuthModes],
    credential_gap: credentialGap,
    videos_scanned: videosScanned.length,
    video_ids_scanned: videosScanned,
    pages_fetched: pagesFetched,
    comments_fetched: recentComments.length,
    comments_inserted: commentsInserted,
    comments_deduplicated: commentsDeduplicated,
    self_comments_excluded: selfCommentsExcluded,
    total_stored_comments: totalStored,
    recent_comments: recentComments,
    errors,
    synced_at: now,
  };
}

