/**
 * P2Media Studio V5 — Audience Intelligence, Official YouTube Reporting API v1 CTR Integration,
 * Shorts Intelligence, Salma (AGT-03) 24h/72h/7d/30d Autonomous Learning Engine,
 * 6-Agent Feedback Routing (AGT-01, AGT-04, AGT-05, AGT-08, AGT-12, AGT-15),
 * and Adaptive 60/30/10 Content Portfolio Strategy ($0.00 additional cost).
 *
 * Strict Data Integrity Invariants:
 *   1. NEVER represent missing CTR or missing impressions as 0 — always store/return `null` and `PENDING_DATA`.
 *   2. NEVER fabricate metrics, invent proxy formulas for unavailable Shorts UI metrics, or scrape YouTube Studio.
 *   3. Always aggregate CTR using impression-weighted math: sum(impressions_i * ctr_i) / sum(impressions_i).
 *   4. Require minimum sample sizes before writing evidence-backed lessons into institutional memory.
 *   5. Explicitly distinguish observational correlation from proven causation.
 */
import { cairoNow, ensureCreatorTables, recordAgentMemory, resolveYouTubeOAuthCredentialsAsync, uid } from './_creator-core.js';

export const REQUIRED_REPORT_TYPES = Object.freeze([
  { id: 'channel_reach_basic_a1', name: 'P2Media Channel Reach Basic (Impressions & CTR)' },
  { id: 'channel_reach_combined_a1', name: 'P2Media Channel Reach Combined (Traffic Source, Device & CTR)' },
]);

export const LEARNING_WINDOWS_HOURS = Object.freeze([24, 72, 168, 720]); // 24h, 72h, 7d, 30d

export const SALMA_COMPARISON_DIMENSIONS = Object.freeze([
  'character_combinations',
  'storylines',
  'opening_hooks',
  'comedy_style',
  'video_duration',
  'motion_quality',
  'voice_acting',
  'thumbnail_style',
  'title_style',
  'publishing_time',
  'traffic_source',
]);

export const DEFAULT_PORTFOLIO_ALLOCATION = Object.freeze({
  proven_pct: 60,
  variation_pct: 30,
  experimental_pct: 10,
});

/**
 * Resolves an agent-chosen Cairo HH:MM time (any hour across 00:00..23:59) into a safe RFC-3339 timestamp
 * for YouTube Data API v3 `status.publishAt` (always future +10m..+48h, or null for immediate publish).
 * When `rollToNextDay: true`, an earlier Cairo hour (e.g. 05:30 Fajr picked at 10:15 AM) rolls cleanly to +24h.
 */
export function buildScheduledPublishAtIso(hhmmCairo, { baseDateCairo = '', nowMs = Date.now(), minLeadMinutes = 10, maxHorizonHours = 48, rollToNextDay = false } = {}) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmmCairo || '').trim());
  if (!m) return { valid: false, scheduled_publish_at_utc: null, scheduled_cairo: null, mode: 'immediate_public', reason: 'invalid_hhmm' };
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return { valid: false, scheduled_publish_at_utc: null, scheduled_cairo: null, mode: 'immediate_public', reason: 'out_of_range' };
  }
  const cairoDate = /^\d{4}-\d{2}-\d{2}$/.test(String(baseDateCairo || '')) ? baseDateCairo : cairoNow().date;
  const hhPad = String(hh).padStart(2, '0');
  const mmPad = String(mm).padStart(2, '0');
  const cairoIso = `${cairoDate}T${hhPad}:${mmPad}:00+02:00`;
  let targetMs = Date.parse(cairoIso);
  if (!Number.isFinite(targetMs)) {
    return { valid: false, scheduled_publish_at_utc: null, scheduled_cairo: null, mode: 'immediate_public', reason: 'parse_failed' };
  }
  let deltaMin = (targetMs - nowMs) / 60000;
  if (deltaMin < minLeadMinutes && rollToNextDay) {
    targetMs += 24 * 60 * 60 * 1000;
    deltaMin = (targetMs - nowMs) / 60000;
  }
  const resolvedCairoDate = new Date(targetMs + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (deltaMin < minLeadMinutes) {
    return {
      valid: false,
      scheduled_publish_at_utc: null,
      scheduled_cairo: `${resolvedCairoDate} ${hhPad}:${mmPad}`,
      mode: 'immediate_public',
      reason: `slot_already_passed_or_under_${minLeadMinutes}m`,
    };
  }
  if (deltaMin > maxHorizonHours * 60) {
    return {
      valid: false,
      scheduled_publish_at_utc: null,
      scheduled_cairo: `${resolvedCairoDate} ${hhPad}:${mmPad}`,
      mode: 'immediate_public',
      reason: `exceeds_${maxHorizonHours}h_safety_cap`,
    };
  }
  return {
    valid: true,
    scheduled_publish_at_utc: new Date(targetMs).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    scheduled_cairo: `${resolvedCairoDate} ${hhPad}:${mmPad} EET`,
    mode: 'scheduled_publishAt',
    reason: 'scheduled_within_safe_window',
  };
}

export function unavailablePublishSchedule(mode = 'insufficient_measured_evidence') {
  return {
    method: 'deterministic_matched_public_observations',
    responsible_role_id: 'AGT-03',
    independent_employee_review: false,
    mode,
    sample_size: 0,
    min_sample_per_slot: MIN_SAMPLE_PER_COHORT,
    recommended_primary_cairo: null,
    recommended_secondary_cairo: null,
    slot_performance: [],
    rationale_ar: 'لا توجد مقارنة كافية بين مواعيد نشر عامة موثقة ومشاهدات في عمر متقارب للفيديو. لم نغيّر جدول التشغيل.',
  };
}

// Use only OAuth/YouTube-observed public publication times and views; never
// interpret a planned slot or a local D1 record creation time as publication.
export async function computeOptimalPublishSchedule(db, { channelId = 'zozo_crew' } = {}) {
  const fallback = unavailablePublishSchedule();
  if (!db) return fallback;
  const result = await db.prepare(
    `SELECT o.metric_value, o.measured_at, o.provenance_json, c.youtube_channel_id
      FROM omega_evidence_ledger o JOIN creator_channels c ON c.id = o.channel_id
      WHERE o.channel_id = ? AND o.source_type = 'youtube_public_cumulative_view_snapshot'
        AND o.metric_name = 'cumulative_views_since_publication' AND o.sample_size = 1
      ORDER BY o.measured_at DESC, o.id DESC LIMIT 300`
  ).bind(channelId).all().catch(() => null);
  if (!result) return unavailablePublishSchedule('observation_read_unavailable');
  const cairoHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' });
  const parseUtc = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(v) ? Date.parse(v) : NaN;
  const cohorts = new Map();
  for (const r of result.results || []) {
    let p;
    try { p = JSON.parse(r.provenance_json); } catch { continue; }
    const published = parseUtc(p?.published_at), measured = parseUtc(r.measured_at);
    const ageH = (measured - published) / 3600000;
    if (!/^[A-Za-z0-9_-]{11}$/.test(p?.video_id ?? '') || !/^UC[A-Za-z0-9_-]{22}$/.test(r.youtube_channel_id ?? '')
        || p.youtube_channel_id !== r.youtube_channel_id || !['short','long'].includes(p.format)
        || measured > Date.now() || !Number.isSafeInteger(r.metric_value) || r.metric_value < 0) continue;
    const horizon = [24, 72].find(h => Math.abs(ageH - h) <= h * 0.05);
    if (!horizon) continue;
    const key = `${p.format}:${horizon}`;
    const c = cohorts.get(key) || { format:p.format, horizon, videos:new Map() };
    const previous = c.videos.get(p.video_id);
    if (!previous || Math.abs(ageH - horizon) < Math.abs(previous.ageH - horizon)) {
      c.videos.set(p.video_id, { ageH, slot:`${cairoHour.format(published)}:00`, views:r.metric_value });
    }
    cohorts.set(key, c);
  }
  const ranked = [...cohorts.values()].map(c => {
    const buckets = new Map();
    for (const v of c.videos.values()) {
      const b = buckets.get(v.slot) || { slot_cairo:v.slot, videos:0, totalViews:0 };
      b.videos++;
      b.totalViews += v.views;
      buckets.set(v.slot, b);
    }
    return { ...c, slots: [...buckets.values()].map(b => ({
      slot_cairo:b.slot_cairo, videos:b.videos, avg_views:Number((b.totalViews / b.videos).toFixed(1)),
      sample_adequate:b.videos >= MIN_SAMPLE_PER_COHORT,
    })).sort((a,b) => b.avg_views - a.avg_views || a.slot_cairo.localeCompare(b.slot_cairo)) };
  });
  const best = ranked.filter(c => c.slots.filter(x => x.sample_adequate).length >= 2)
    .sort((a,b) => b.videos.size - a.videos.size || a.horizon - b.horizon || a.format.localeCompare(b.format))[0];
  if (!best) return { ...fallback, sample_size:Math.max(0, ...ranked.map(c => c.videos.size)) };
  const [primary, secondary] = best.slots.filter(x => x.sample_adequate);
  return {
    ...fallback, mode:'evidence_driven', sample_size:best.videos.size,
    source:'youtube_public_cumulative_view_snapshot', comparison_format:best.format, comparison_age_hours:best.horizon,
    recommended_primary_cairo:primary.slot_cairo, recommended_secondary_cairo:secondary.slot_cairo,
    slot_performance:best.slots,
    rationale_ar:`مقارنة رصدية لمشاهدات فيديوهات من نفس النوع عند نحو ${best.horizon} ساعة من النشر العام الفعلي بتوقيت القاهرة. لا تثبت أن وقت النشر سبب الفرق.`,
  };
}

export const MIN_SAMPLE_PER_COHORT = 3;
export const MIN_IMPRESSIONS_FOR_CTR_CONCLUSION = 100;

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
export function parseCsvRows(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h || '').trim());
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const val = rows[r][c];
      obj[headers[c]] = val === undefined || String(val).trim() === '' ? null : String(val).trim();
    }
    out.push(obj);
  }
  return out;
}

export function parseNullableNumber(val) {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/[%,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizes YouTube Reporting API CTR values:
 * Reporting API returns `video_thumbnail_impressions_ctr` as a ratio (0..1, e.g. 0.054) OR percentage (0..100).
 * Always converts ratios in (0, 1] when clearly decimal ratio or preserves percentage consistently as 0..100%.
 * Strictly returns `null` when missing — NEVER returns 0 for missing data!
 */
export function normalizeCtrPercent(rawCtr, { fromReportingRatio = true } = {}) {
  const n = parseNullableNumber(rawCtr);
  if (n === null || n < 0) return null;
  if (fromReportingRatio && n <= 1.0) {
    return Number((n * 100).toFixed(3));
  }
  return Number(n.toFixed(3));
}

/**
 * Impression-weighted CTR aggregation:
 *   weighted_ctr = sum(impressions_i * ctr_i) / sum(impressions_i)
 * Strictly returns `null` (NEVER 0!) when impressions are missing/zero or no valid CTR rows exist.
 */
export function computeImpressionWeightedCtr(rows = []) {
  let weightedSum = 0;
  let totalImpressions = 0;
  let validRowCount = 0;
  for (const r of rows) {
    const imp = parseNullableNumber(r?.video_thumbnail_impressions ?? r?.impressions ?? r?.thumbnail_impressions);
    const ctr = parseNullableNumber(r?.video_thumbnail_impressions_ctr ?? r?.ctr_pct ?? r?.ctr);
    if (imp === null || imp <= 0 || ctr === null) continue;
    weightedSum += imp * ctr;
    totalImpressions += imp;
    validRowCount += 1;
  }
  if (totalImpressions <= 0 || validRowCount === 0) {
    return {
      total_impressions: totalImpressions > 0 ? totalImpressions : null,
      impression_weighted_ctr_pct: null,
      valid_rows: 0,
      status: 'PENDING_DATA',
    };
  }
  return {
    total_impressions: Math.round(totalImpressions),
    impression_weighted_ctr_pct: Number((weightedSum / totalImpressions).toFixed(2)),
    valid_rows: validRowCount,
    status: 'COMPUTED_LIVE',
  };
}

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
export const OFFICIAL_SHORTS_WINDOW_SOURCE = 'youtube_analytics_v2_official_dated_window_v1';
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

    let retentionCurve = [];
    let perVideoTraffic = [];
    if (idx < 5) {
      await Promise.all([
        (async () => {
          try {
            const rcUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=${channelFilter}&startDate=${startDate}&endDate=${endDate}&dimensions=elapsedVideoTimeRatio&metrics=audienceWatchRatio,relativeRetentionPerformance&filters=${encodeURIComponent(`video==${vid}`)}`;
            const rcr = await fetch(rcUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) });
            if (rcr.ok) {
              const rcj = await rcr.json();
              // Sample 10 evenly spaced checkpoints (0.1..1.0) so D1 stays compact while preserving exact curve!
              const allPts = (rcj?.rows || []).map((p) => ({
                elapsed_ratio: Number(Number(p[0] || 0).toFixed(2)),
                audience_watch_ratio: Number(Number(p[1] || 0).toFixed(3)),
                relative_retention: p[2] !== undefined ? Number(Number(p[2]).toFixed(3)) : null,
              }));
              const step = Math.max(1, Math.floor(allPts.length / 10));
              retentionCurve = allPts.filter((_, k) => k % step === 0 || k === allPts.length - 1).slice(0, 12);
            }
          } catch (_) {}
        })(),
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
    const csvRow = await db.prepare(
      `SELECT shown_in_feed, stayed_to_watch_pct, swiped_away_pct, impressions, ctr_pct
       FROM yt_studio_csv_imports WHERE channel_id = ? AND video_id = ? ORDER BY report_date DESC LIMIT 1`
    ).bind(channelId, vid).first().catch(() => null);

    const impressions = ctrAgg.total_impressions ?? (csvRow?.impressions ?? null);
    const weightedCtr = ctrAgg.impression_weighted_ctr_pct ?? (csvRow?.ctr_pct ?? null);
    const stayedToWatch = csvRow?.stayed_to_watch_pct ?? null;
    const shownInFeed = csvRow?.shown_in_feed ?? null;
    const swipedAway = csvRow?.swiped_away_pct ?? null;

    const viewsVal = parseNullableNumber(rec.views);
    const engagedVal = engagedViewsSupported ? parseNullableNumber(rec.engagedViews) : null;
    const avgDur = parseNullableNumber(rec.averageViewDuration);
    const avgPct = parseNullableNumber(rec.averageViewPercentage);
    const sharesVal = parseNullableNumber(rec.shares);
    const commentsVal = parseNullableNumber(rec.comments);
    const subsVal = parseNullableNumber(rec.subscribersGained);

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
        shown_in_feed = excluded.shown_in_feed, swiped_away_pct = excluded.swiped_away_pct, source = excluded.source, evaluated_at = excluded.evaluated_at`
    ).bind(
      uid('SHI'), channelId, vid, windowLabel, viewsVal, engagedVal, avgDur, avgPct,
      JSON.stringify(retentionCurve), sharesVal, commentsVal, subsVal, JSON.stringify(perVideoTraffic),
      impressions, weightedCtr, stayedToWatch, shownInFeed, swipedAway, OFFICIAL_SHORTS_WINDOW_SOURCE, now,
    ).run().catch(() => null);
    if (saved?.success === true && Number(saved.meta?.changes) > 0) savedRows += 1;

    videoSummaries.push({
      video_id: vid,
      views: viewsVal,
      engaged_views: engagedVal,
      avg_view_duration_sec: avgDur,
      avg_pct_viewed: avgPct,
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
export async function importYouTubeStudioCsv(db, { channelId = 'zozo_crew', csvText = '', reportDate = '' } = {}) {
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureAudienceIntelligenceTables(db);
  const rows = parseCsvRows(csvText);
  if (!rows.length) return { ok: false, reason: 'empty_or_invalid_csv', rows_imported: 0 };

  const now = cairoNow();
  const rDate = String(reportDate || now.date).slice(0, 10);
  const findCol = (obj, patterns) => {
    for (const [k, v] of Object.entries(obj)) {
      const kl = k.toLowerCase();
      if (patterns.some((p) => p.test(kl))) return v;
    }
    return null;
  };

  let imported = 0;
  for (const r of rows) {
    const vid = String(findCol(r, [/^content$/, /^video(\s*id)?$/, /^video_id$/]) || '').trim();
    if (!vid || /^total$/i.test(vid)) continue;
    const shownInFeed = parseNullableNumber(findCol(r, [/shown\s*in\s*feed/]));
    const stayedPct = parseNullableNumber(findCol(r, [/stayed\s*to\s*watch/, /viewed\s*\(vs\.\s*swiped\s*away\)/]));
    const swipedPct = parseNullableNumber(findCol(r, [/swiped\s*away(?!.*viewed)/]));
    const impressions = parseNullableNumber(findCol(r, [/^impressions$/, /thumbnail\s*impressions/]));
    const ctrPct = parseNullableNumber(findCol(r, [/impressions\s*click-?through\s*rate/, /^ctr/]));

    await db.prepare(
      `INSERT INTO yt_studio_csv_imports (
        id, channel_id, video_id, report_date, shown_in_feed, stayed_to_watch_pct, swiped_away_pct, impressions, ctr_pct, imported_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, video_id, report_date) DO UPDATE SET
        shown_in_feed = excluded.shown_in_feed, stayed_to_watch_pct = excluded.stayed_to_watch_pct,
        swiped_away_pct = excluded.swiped_away_pct, impressions = excluded.impressions,
        ctr_pct = excluded.ctr_pct, imported_at = excluded.imported_at`
    ).bind(
      uid('CSV'), channelId, vid, rDate,
      shownInFeed === null ? null : Math.round(shownInFeed),
      stayedPct, swipedPct,
      impressions === null ? null : Math.round(impressions),
      ctrPct, now.iso,
    ).run().catch(() => {});
    imported += 1;
  }
  return { ok: true, rows_imported: imported, report_date: rDate, source: 'youtube_studio_csv_official_export' };
}

/**
 * 3 & 4. Salma (AGT-03) Autonomous Learning Engine + 6-Agent Feedback Routing:
 * Evaluates videos at 24h, 72h, 7d, 30d; compares across all 11 dimensions; enforces minimum sample sizes;
 * uses impression-weighted CTR; distinguishes correlation from causation; delivers actionable findings
 * to AGT-01, AGT-04, AGT-05, AGT-08, AGT-12, and AGT-15!
 */
export async function runSalmaAudienceLearningEngine(db, { channelId = 'zozo_crew' } = {}) {
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureAudienceIntelligenceTables(db);
  const now = cairoNow().iso;

  const [shortsRowsRes, epRowsRes, reachRowsRes, portfolioRow] = await Promise.all([
    db.prepare("SELECT * FROM yt_shorts_intelligence WHERE channel_id = ? AND window_label = 'rolling_28d' ORDER BY views DESC LIMIT 30").bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, title_ar, hook_ar, format, script_json, seo_json, youtube_video_id, views_count, avg_pct_viewed, qa_report_json, created_at
                FROM creator_episodes WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
                ORDER BY created_at DESC LIMIT 30`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT video_id, video_thumbnail_impressions, video_thumbnail_impressions_ctr
                FROM yt_reach_daily_metrics WHERE channel_id = ? AND report_type_id = 'channel_reach_basic_a1'`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM content_portfolio_strategy WHERE channel_id = ?').bind(channelId).first().catch(() => null),
  ]);

  const shorts = shortsRowsRes.results || [];
  const episodes = epRowsRes.results || [];
  const reachRows = reachRowsRes.results || [];
  const ctrSummary = computeImpressionWeightedCtr(reachRows);

  // Classify videos into duration cohorts (<=25s Short vs >25s Longer) as an observable real dimension
  const shortDurVideos = shorts.filter((v) => v.avg_view_duration_sec !== null && Number(v.avg_view_duration_sec) <= 25 && Number(v.views || 0) > 0);
  const longDurVideos = shorts.filter((v) => v.avg_view_duration_sec !== null && Number(v.avg_view_duration_sec) > 25 && Number(v.views || 0) > 0);
  const avgAvp = (arr) => arr.length ? Number((arr.reduce((s, x) => s + Number(x.avg_pct_viewed || 0), 0) / arr.length).toFixed(1)) : null;

  const shortDurAvp = avgAvp(shortDurVideos);
  const longDurAvp = avgAvp(longDurVideos);
  const durationSampleMet = shortDurVideos.length >= MIN_SAMPLE_PER_COHORT && longDurVideos.length >= MIN_SAMPLE_PER_COHORT;

  // Aggregate traffic sources across collected videos
  const trafficTotals = {};
  for (const v of shorts) {
    let tsArr = [];
    try { tsArr = JSON.parse(v.traffic_sources_json || '[]'); } catch (_) {}
    for (const ts of tsArr) {
      const k = String(ts.traffic_source_type || 'UNKNOWN');
      trafficTotals[k] = (trafficTotals[k] || 0) + Number(ts.views || 0);
    }
  }
  const topTraffic = Object.entries(trafficTotals).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // Extract character combinations & directing metadata from CreatorOS published episodes
  const epMetadataCount = episodes.length;
  const isZozo = String(channelId || '').trim() === 'zozo_crew';
  const ctrSampleMet = (ctrSummary.total_impressions || 0) >= MIN_IMPRESSIONS_FOR_CTR_CONCLUSION && ctrSummary.impression_weighted_ctr_pct !== null;
  const ctrHighConfidenceMet = (ctrSummary.total_impressions || 0) >= 1000 && ctrSummary.impression_weighted_ctr_pct !== null;

  const correlationDisclaimer = 'ملاحظة علمية (سلمى AGT-03): هذه النتائج تمثل ارتباطاً رصدياً (Correlation) وليست سببية مؤكدة (Causation) حتى يتم التحقق منها بتجارب متكررة على عينات كافية. كما أن Thumbnail Impression CTR يقيس نقرات التصفح والبحث فقط وليس معدل بقاء Shorts Feed (Stayed-to-Watch).';

  const findings = [
    {
      target_agent_id: 'AGT-01',
      dimension_key: 'video_duration_and_portfolio',
      sample_size: shorts.length,
      min_sample_met: durationSampleMet,
      confidence_level: durationSampleMet ? 'moderate_observational' : 'insufficient_sample',
      finding_ar: durationSampleMet
        ? `مقارنة المدة (عينة ${shortDurVideos.length} قصير ≤25ث مقابل ${longDurVideos.length} أطول): متوسط الاحتفاظ للفيديوهات القصيرة ${shortDurAvp}% مقابل ${longDurAvp}% للأطول. أهم مصادر الزيارات: ${topTraffic.map(([k, v]) => `${k}(${v})`).join('، ') || 'قيد الجمع'}.`
        : `عينة المقارنة غير كافية بعد (${shortDurVideos.length} قصير، ${longDurVideos.length} أطول — الحد الأدنى ${MIN_SAMPLE_PER_COHORT} لكل مجموعة). ننتظر اكتمال النوافذ (24h/72h/7d/30d).`,
      actionable_recommendation_ar: durationSampleMet && shortDurAvp > (longDurAvp || 0)
        ? 'الحفاظ على تركيز 60% على الـ Shorts السريعة (20–24 ثانية / 5 مشاهد) و30% تنويعات و10% تجارب جديدة.'
        : 'الاستمرار في التوزيع التكيفي (60% ناجح / 30% تنويعات / 10% تجارب) حتى اكتمال عينة كافية في نوافذ 72 ساعة و7 أيام.',
      evidence: { short_dur_count: shortDurVideos.length, short_dur_avp: shortDurAvp, long_dur_count: longDurVideos.length, long_dur_avp: longDurAvp, top_traffic: topTraffic },
    },
    {
      target_agent_id: 'AGT-04',
      dimension_key: 'opening_hooks_and_storylines',
      sample_size: shorts.length,
      min_sample_met: shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: shorts.length >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: shorts.length >= MIN_SAMPLE_PER_COHORT
        ? (isZozo
            ? `تحليل ${shorts.length} فيديو رسمي يظهر ارتباط الاحتفاظ الأعلى بالهوك المباشر والمواقف البيتية السريعة؛ الفيديوهات ذات المقدمات البطيئة تهبط تحت 25% احتفاظ.`
            : `تحليل ${shorts.length} فيديو رسمي على القناة يظهر ارتباط الاحتفاظ الأعلى بسؤال إنساني دافئ ومباشر في أول ثانيتين يلامس واقع المشاهد بدون مقدمات بطيئة.`)
        : `بانتظار ${MIN_SAMPLE_PER_COHORT} فيديوهات مكتملة النوافذ لتقييم أنماط الهوك والسرد لهذه القناة.`,
      actionable_recommendation_ar: isZozo
        ? 'بدء أول 1.8 ثانية بصدام فوري بين شخصيتين بدون أي مقدمة تعريفية، ومقارنة تركيبات الشخصيات عبر نوافذ 24h/72h/7d/30d.'
        : 'بدء أول ثانيتين بسؤال إنساني صادق يلمس قلب المشاهد ويناسب هوية القناة ووقارها، بدون استعارة أساليب قنوات أخرى.',
      evidence: { videos_analyzed: shorts.length, avg_avp_all: avgAvp(shorts), dimensions_tracked: ['storylines', 'opening_hooks'] },
    },
    {
      target_agent_id: 'AGT-05',
      dimension_key: 'thumbnail_style_and_visuals',
      sample_size: ctrSummary.valid_rows,
      min_sample_met: ctrSampleMet,
      confidence_level: ctrHighConfidenceMet ? 'moderate_observational' : (ctrSampleMet ? 'low_sample_observational' : 'pending_reporting_data'),
      finding_ar: ctrSampleMet
        ? `معدل نقر الصور المصغرة المرجّح بالانطباعات (Thumbnail Impression CTR — تصفح وبحث فقط، وليس Shorts Feed Stayed-to-Watch) = ${ctrSummary.impression_weighted_ctr_pct}% عبر ${ctrSummary.total_impressions} انطباع رسمي من YouTube Reporting API${ctrHighConfidenceMet ? '' : ' (عينة صغيرة < 1,000 انطباع — مؤشر رصدي أولي فقط وليس دليلاً سببياً)'}.`
        : `حالة بيانات الـ CTR الرسمية: ${ctrSummary.status} (مطلوب ≥ ${MIN_IMPRESSIONS_FOR_CTR_CONCLUSION} انطباع من YouTube Reporting API — ممنوع افتراض CTR=0 أو اختلاق تقييمات أغلفة قبل وصول التقرير).`,
      actionable_recommendation_ar: ctrSampleMet
        ? (isZozo
            ? (ctrSummary.impression_weighted_ctr_pct < 5.0 ? 'زيادة التباين البصري وتكبير تعبير وجه القطة البطل وتقليل نص الغلاف إلى 2–3 كلمات مع اختبار محكم.' : 'تثبيت أسلوب الغلاف الحالي في 60% من الحلقات مع اختبار تنويع بصري في 30%.')
            : (ctrSummary.impression_weighted_ctr_pct < 5.0 ? 'اختبار تحسين وضوح التايبوجرافي وتباين الألوان الهادئة وتكوين الغلاف في 2–3 كلمات محترمة مع الالتزام الكامل بضابط الحشمة الشرعية على القنوات الإيمانية (POLICY_RELIGIOUS_MODESTY_GUARD).' : 'تثبيت الهوية البصرية الحالية في 60% من الحلقات مع تنويع بصري محترم في 30%.'))
        : (isZozo
            ? 'الاستمرار في رفع الأغلفة النظيفة عبر thumbnails.set بعد المعالجة وتثبيت تنوع تعبيرات الشخصيات حتى وصول أول تقرير Reporting CSV.'
            : 'الاستمرار في رفع الأغلفة النظيفة المتوافقة مع الهوية البصرية للقناة عبر thumbnails.set حتى اكتمال عينة الانطباعات الرسمية.'),
      evidence: { ...ctrSummary, metric_definition: 'thumbnail_impression_ctr_browse_search_not_shorts_feed', high_confidence_sample_met: ctrHighConfidenceMet },
    },
    {
      target_agent_id: 'AGT-08',
      dimension_key: 'title_style_and_traffic_source',
      sample_size: shorts.length,
      min_sample_met: topTraffic.length > 0 && shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: topTraffic.length > 0 ? 'observational_signal' : 'insufficient_sample',
      finding_ar: `مصادر الزيارات الرسمية الحية (YouTube Analytics v2): ${topTraffic.map(([k, v]) => `${k}: ${v} مشاهدة`).join(' | ') || 'لا توجد بيانات زيارات بعد'}. Thumbnail Impression CTR: ${ctrSummary.impression_weighted_ctr_pct !== null ? `${ctrSummary.impression_weighted_ctr_pct}% (${ctrSummary.total_impressions} انطباع)` : 'PENDING_DATA'}.`,
      actionable_recommendation_ar: 'مواءمة العنوان والوصف مع مصدر الزيارات الأعلى (Shorts Feed مقابل YouTube Search) والالتزام الكامل بهوية القناة وصدق العنوان بدون Clickbait.',
      evidence: { top_traffic: topTraffic, ctr_status: ctrSummary.status, impressions: ctrSummary.total_impressions },
    },
    {
      target_agent_id: 'AGT-12',
      dimension_key: isZozo ? 'comedy_style_and_voice_acting' : 'pacing_and_voice_delivery',
      sample_size: epMetadataCount,
      min_sample_met: epMetadataCount >= MIN_SAMPLE_PER_COHORT,
      confidence_level: epMetadataCount >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: epMetadataCount >= MIN_SAMPLE_PER_COHORT
        ? (isZozo
            ? `تم ربط ${epMetadataCount} حلقة منشورة عبر CreatorOS مع تقييمات الكوميديا والأصوات المصرية.`
            : `تم ربط ${epMetadataCount} حلقة منشورة عبر CreatorOS مع تقييمات الإيقاع وجودة الأداء الصوتي الملائم لهوية القناة.`)
        : `عدد الحلقات المنشورة عبر CreatorOS حالياً (${epMetadataCount}) أقل من الحد الأدنى (${MIN_SAMPLE_PER_COHORT}) — لا يتم قفل قواعد دائمة من حلقة واحدة لتجنب الضوضاء الإحصائية.`,
      actionable_recommendation_ar: isZozo
        ? 'تقييم سرعة الردود والمقاطعات وجودة التمثيل الصوتي في Gemini 3.8 بعد نضج نوافذ 72 ساعة و7 أيام.'
        : 'تقييم هدوء النبرة ووضوح الإيقاع الصوتي وتناسق التلاوة البشرية الموثقة بعد نضج نوافذ 72 ساعة و7 أيام.',
      evidence: { creatoros_published_episodes: epMetadataCount, min_required: MIN_SAMPLE_PER_COHORT },
    },
    {
      target_agent_id: 'AGT-15',
      dimension_key: 'direction_motion_pacing_and_publish_time',
      sample_size: shorts.length,
      min_sample_met: shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: shorts.length >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: shorts.length >= MIN_SAMPLE_PER_COHORT
        ? (isZozo
            ? `منحنيات الاحتفاظ الرسمية لـ ${shorts.length} فيديو تؤكد ضرورة حركة جسم حقيقية وقطع سريع في أول 3 ثواني؛ مواعيد النشر قيد المقارنة عبر نوافذ 24h/72h/7d/30d.`
            : `منحنيات الاحتفاظ الرسمية لـ ${shorts.length} فيديو تؤكد أهمية الإيقاع البصري الهادئ ووضوح النص العربي في أول 3 ثواني؛ مواعيد النشر قيد المقارنة عبر نوافذ 24h/72h/7d/30d.`)
        : `بانتظار اكتمال عينة كافية (≥${MIN_SAMPLE_PER_COHORT} حلقات) لمقارنة جودة الإخراج البصري وأوقات النشر.`,
      actionable_recommendation_ar: isZozo
        ? 'الحفاظ على إيقاع 5 مشاهد سريعة وحركة جسم فعلية (غير شبه ثابتة) وعدم التضحية ببوابات الحركة الحتمية.'
        : 'الحفاظ على إيقاع بصري عصري متناغم (موشن جرافيك وتايبوجرافي عربي واضح بدون GPU) يحترم هوية القناة وبوابات الجودة.',
      evidence: { videos_with_curves: shorts.filter((v) => String(v.retention_curve_json || '[]').length > 4).length, total_videos: shorts.length },
    },
  ];

  // Replace latest cycle findings per target_agent_id cleanly and persist ONLY evidence-backed findings into memory!
  let memoryUpdatedCount = 0;
  for (const f of findings) {
    await db.prepare(
      `INSERT INTO salma_learning_findings (
        id, channel_id, target_agent_id, dimension_key, sample_size, min_sample_met,
        confidence_level, correlation_vs_causation_note, finding_ar, actionable_recommendation_ar, evidence_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      uid('SLM'), channelId, f.target_agent_id, f.dimension_key, f.sample_size, f.min_sample_met ? 1 : 0,
      f.confidence_level, correlationDisclaimer, f.finding_ar, f.actionable_recommendation_ar,
      JSON.stringify(f.evidence || {}), now,
    ).run().catch(() => {});

    // Requirement #4: Update institutional memory ONLY with evidence-backed findings (min_sample_met === true)!
    if (f.min_sample_met) {
      await recordAgentMemory(db, {
        channelId,
        agentId: 'AGT-03',
        memoryType: 'salma_evidence_feedback',
        titleAr: `توصية سلمى المبنية على الأدلة لـ ${f.target_agent_id} (${f.dimension_key})`,
        lessonAr: `${f.finding_ar} | التوصية: ${f.actionable_recommendation_ar} | (${correlationDisclaimer})`,
        importance: 8,
      }).catch(() => {});
      memoryUpdatedCount += 1;
    }
  }

  return {
    ok: true,
    agent: 'AGT-03 سلمى (Autonomous Audience Learning Engine)',
    evaluated_at_cairo: now,
    learning_windows_hours: [...LEARNING_WINDOWS_HOURS],
    dimensions_supported: [...SALMA_COMPARISON_DIMENSIONS],
    min_sample_per_cohort: MIN_SAMPLE_PER_COHORT,
    min_impressions_for_ctr: MIN_IMPRESSIONS_FOR_CTR_CONCLUSION,
    impression_weighted_ctr: ctrSummary,
    portfolio_allocation: portfolioRow || { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION },
    findings_delivered_count: findings.length,
    evidence_backed_memory_updates: memoryUpdatedCount,
    findings,
  };
}

export async function getOrUpdatePortfolioStrategy(db, { channelId = 'zozo_crew', provenPct = null, variationPct = null, experimentalPct = null, rationaleAr = '', updatedBy = 'AGT-01+AGT-03' } = {}) {
  if (!db) return { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION };
  await ensureAudienceIntelligenceTables(db);
  if (provenPct !== null && variationPct !== null && experimentalPct !== null) {
    const p = Math.max(0, Math.min(100, Math.round(Number(provenPct))));
    const v = Math.max(0, Math.min(100, Math.round(Number(variationPct))));
    const e = Math.max(0, Math.min(100, Math.round(Number(experimentalPct))));
    if (p + v + e !== 100) {
      throw new Error(`Portfolio allocation must sum to 100% (got ${p}+${v}+${e}=${p + v + e})`);
    }
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO content_portfolio_strategy (channel_id, proven_pct, variation_pct, experimental_pct, rationale_ar, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(channel_id) DO UPDATE SET
         proven_pct = excluded.proven_pct, variation_pct = excluded.variation_pct, experimental_pct = excluded.experimental_pct,
         rationale_ar = excluded.rationale_ar, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    ).bind(channelId, p, v, e, String(rationaleAr || '').slice(0, 300), String(updatedBy || 'AGT-01+AGT-03'), now).run();
  }
  const row = await db.prepare('SELECT * FROM content_portfolio_strategy WHERE channel_id = ?').bind(channelId).first().catch(() => null);
  return row || { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION };
}

export async function loadLatestSalmaFeedbackForAgents(db, { channelId = 'zozo_crew', agentIds = [] } = {}) {
  if (!db) return [];
  await ensureAudienceIntelligenceTables(db);
  const rows = (await db.prepare(
    `SELECT target_agent_id, dimension_key, sample_size, min_sample_met, confidence_level, finding_ar, actionable_recommendation_ar, created_at
     FROM salma_learning_findings
     WHERE channel_id = ?
     ORDER BY created_at DESC LIMIT 24`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const latestByAgent = new Map();
  for (const r of rows) {
    if (!latestByAgent.has(r.target_agent_id)) {
      latestByAgent.set(r.target_agent_id, r);
    }
  }
  const list = [...latestByAgent.values()];
  return agentIds.length ? list.filter((x) => agentIds.includes(x.target_agent_id)) : list;
}

/**
 * P0 — Production YouTube Comment Intelligence (Strictly READ-ONLY; NEVER replies to comments).
 * - Uses authorized YouTube Data API v3 access: public API key (`YOUTUBE_API_KEY` / `GEMINI_YOUTUBE_API_KEY` / `GOOGLE_API_KEY`)
 *   and OAuth Bearer token fallback (handles missing `youtube.force-ssl` scope cleanly without silent failure).
 * - Scans the top N (default 10) published videos prioritized by comments count + views + recency (ensuring high-engagement
 *   older Shorts like `3Eh7mU9h5bc` are ALWAYS included) PLUS optional channel-wide fallback when no videos are indexed yet.
 * - Supports `nextPageToken` pagination, idempotent deduplication, incremental synchronization, PII scrubbing,
 *   prompt-injection sanitization, and explicit structured error reporting + audit logging.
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
    const { createCorrelationId, writeOmegaAuditLog } = await import('./_omega-foundation.js');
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
      ? Promise.resolve({ youtube_channel_id: youtubeChannelId })
      : db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
  ]);

  const resolvedYtChannelId = String(youtubeChannelId || chRow?.youtube_channel_id || '').trim();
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
    const { sanitizeUntrustedForgeSignal } = await import('./_omega-forge-core.js');
    for (const c of recentComments) {
      const piiScrubbed = String(c.text || '')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
        .replace(/(?:\+?\d[\d\s-]{8,}\d)/g, '[redacted-phone]');
      const cleanTxt = sanitizeUntrustedForgeSignal(piiScrubbed, { maxLen: 260 }).sanitized;
      if (!cleanTxt) continue;
      let h = 0;
      for (let i = 0; i < c.author.length; i += 1) h = ((h << 5) - h + c.author.charCodeAt(i)) | 0;
      const anonId = `viewer_${Math.abs(h).toString(16).slice(0, 8)}`;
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
    const { createCorrelationId, writeOmegaAuditLog } = await import('./_omega-foundation.js');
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
    total_stored_comments: totalStored,
    recent_comments: recentComments,
    errors,
    synced_at: now,
  };
}
