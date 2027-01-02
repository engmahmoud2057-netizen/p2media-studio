/**
 * P2Media Clean Architecture — Audience Intelligence Pure Schedule, CSV & CTR Math (Domain)
 * ==========================================================================================
 */

import { cairoNow } from "../media/creator-core-policies.js";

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
export const MIN_SAMPLE_PER_COHORT = 3;
export const MIN_IMPRESSIONS_FOR_CTR_CONCLUSION = 100;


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


export const OFFICIAL_SHORTS_WINDOW_SOURCE = 'youtube_analytics_v2_official_dated_window_v1';

/**
 * Computes Shorts Feed Stayed-to-Watch % (`engaged_views / views * 100`) cleanly.
 * Strictly returns `null` when views <= 0 or engagedViews is missing — NEVER fabricates 0.
 */
export function computeStayedToWatchPct(views, engagedViews) {
  const v = parseNullableNumber(views);
  const e = parseNullableNumber(engagedViews);
  if (v === null || v <= 0 || e === null || e < 0) return null;
  return Number(Math.min(100, Math.max(0, (e * 100) / v)).toFixed(1));
}

/**
 * Deterministic viewer anonymization hash matching `yt_recent_comments.viewer_anon_id`.
 */
export function computeViewerAnonId(authorDisplayName = 'مشاهد') {
  const author = String(authorDisplayName || 'مشاهد').slice(0, 40);
  let h = 0;
  for (let i = 0; i < author.length; i += 1) {
    h = ((h << 5) - h + author.charCodeAt(i)) | 0;
  }
  return `viewer_${Math.abs(h).toString(16).slice(0, 8)}`;
}

function normalizeChannelIdentityToken(raw = '') {
  return String(raw || '')
    .normalize('NFKC')
    .replace(/^@+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Pure domain predicate: returns `true` when a YouTube comment was posted by our own channel
 * (e.g. Jana AGT-09's pinned engagement question) rather than an external human viewer.
 */
export function isChannelSelfComment({
  authorChannelId = '',
  authorDisplayName = '',
  targetYoutubeChannelId = '',
  channelHandle = '',
  channelName = '',
} = {}) {
  const aCid = String(authorChannelId || '').trim();
  const tCid = String(targetYoutubeChannelId || '').trim();
  if (aCid && tCid && aCid === tCid) return true;

  const normAuthor = normalizeChannelIdentityToken(authorDisplayName);
  if (!normAuthor) return false;
  const normHandle = normalizeChannelIdentityToken(channelHandle);
  const normName = normalizeChannelIdentityToken(channelName);
  if (normHandle && normAuthor === normHandle) return true;
  if (normName && normAuthor === normName) return true;
  return false;
}

/**
 * Computes all known `viewer_anon_id` hashes corresponding to a channel's own handle/name
 * so legacy self-comment rows in `yt_recent_comments` can be excluded at read time & purged on sync.
 */
export function buildKnownSelfViewerAnonIds({
  channelId = '',
  channelHandle = '',
  channelName = '',
} = {}) {
  const candidates = new Set();
  const pushHandleAndRaw = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    candidates.add(clean);
    const bare = clean.replace(/^@+/, '');
    if (bare) {
      const lower = bare.toLowerCase();
      const upper = bare.toUpperCase();
      const title = lower.charAt(0).toUpperCase() + lower.slice(1);
      for (const variant of [bare, lower, upper, title]) {
        candidates.add(variant);
        candidates.add(`@${variant}`);
      }
    }
  };
  pushHandleAndRaw(channelHandle);
  pushHandleAndRaw(channelName);
  if (channelId === 'tamanina_space') {
    pushHandleAndRaw('@tamen94');
    pushHandleAndRaw('مساحة طمأنينة');
  } else if (channelId === 'zozo_crew') {
    pushHandleAndRaw('@zozo_crew');
    pushHandleAndRaw('عصابة زوزو');
  }
  const ids = new Set();
  for (const c of candidates) {
    ids.add(computeViewerAnonId(c));
  }
  return [...ids];
}

/**
 * Pure Cross-Dimension YouTube Cohort Intelligence & Discounted Bandit Arm Aggregator ($0.00, 0 LLM calls).
 * Joins official YouTube performance (`yt_shorts_intelligence`) with our own production metadata (`creator_episodes`)
 * to extract strictly observational, sample-gated specialist lessons AND deterministic `omega_bandit_arms` stats.
 *
 * Scientific Integrity Rules:
 *  - NEVER coerces missing CTR / Stayed-to-Watch to 0.
 *  - Videos younger than `matureAgeHours` (default 24h) or with `< minViewsForMature` (default 20) go ONLY into
 *    `pending_delayed_count` on bandit arms and NEVER pollute resolved reward means.
 *  - All comparisons are explicitly tagged as observational correlations (never causal proof without held-out tests).
 */
export function analyzeYouTubeCohortPerformance(
  shortsRows = [],
  episodeRows = [],
  {
    nowMs = Date.now(),
    matureAgeHours = 24,
    minViewsForMature = 20,
    minImpressionsForCtr = 100,
    discountGamma = 0.85,
  } = {},
) {
  const epByVid = new Map();
  for (const ep of (Array.isArray(episodeRows) ? episodeRows : [])) {
    const vid = String(ep?.youtube_video_id || '').trim();
    if (!vid || epByVid.has(vid)) continue;
    let sc = {};
    try { sc = JSON.parse(ep.script_json || '{}') || {}; } catch { sc = {}; }
    const scenes = Array.isArray(sc.scenes) ? sc.scenes : [];
    const voice = String(sc.voice_name || scenes[0]?.voice_name || scenes[0]?.locked_voice || '').trim() || null;
    const font = String(sc.font_family || '').trim() || null;
    const layout = String(sc.graphic_style || sc.layout_style || '').trim().toLowerCase() || null;
    const thumbStyle = String(sc.thumbnail_style || '').trim().toLowerCase() || null;
    const thumbPos = String(sc.thumbnail_text_position || sc.text_position || '').trim().toLowerCase() || null;
    const engine = String(sc.production_engine || '').trim().toLowerCase() || null;
    const ambients = [...new Set(scenes.map((s) => String(s?.ambient_sound || '').trim().toLowerCase()).filter((a) => a && a !== 'none'))];
    const format = String(ep.format || 'short').trim().toLowerCase() === 'long' ? 'long' : 'short';
    epByVid.set(vid, {
      episode_id: ep.id || null,
      title_ar: String(ep.title_ar || '').trim(),
      created_at: ep.created_at || null,
      format,
      voice,
      font,
      layout,
      thumbStyle,
      thumbPos,
      engine,
      ambients,
    });
  }

  // Build chronologically ordered joined video observations (oldest -> newest for proper gamma discounting!)
  const joined = [];
  for (const s of (Array.isArray(shortsRows) ? shortsRows : [])) {
    const vid = String(s?.video_id || '').trim();
    if (!vid) continue;
    const ep = epByVid.get(vid) || null;
    const views = Math.max(0, Number(parseNullableNumber(s.views) ?? 0));
    const engaged = parseNullableNumber(s.engaged_views);
    const avp = parseNullableNumber(s.avg_pct_viewed);
    const subs = Math.max(0, Number(parseNullableNumber(s.subscribers_gained) ?? 0));
    const shares = Math.max(0, Number(parseNullableNumber(s.shares) ?? 0));
    const imp = Math.max(0, Number(parseNullableNumber(s.thumbnail_impressions) ?? 0));
    const ctr = parseNullableNumber(s.impression_weighted_ctr);
    const stayed = parseNullableNumber(s.stayed_to_watch_pct) ?? computeStayedToWatchPct(views, engaged);
    const createdMs = ep?.created_at && Number.isFinite(Date.parse(ep.created_at)) ? Date.parse(ep.created_at) : null;
    const ageHours = createdMs !== null ? Math.max(0, (nowMs - createdMs) / 3600000) : 999;
    const isMature = ageHours >= matureAgeHours && views >= minViewsForMature;
    // Bounded [0, 1] composite reward (cleanly re-weighted when CTR is absent — never coerces null CTR to 0!)
    let reward = null;
    if (isMature && avp !== null) {
      const avpNorm = Math.min(1, Math.max(0, avp / 100));
      const subRateNorm = Math.min(1, Math.max(0, (subs / Math.max(1, views)) * 150));
      if (ctr !== null && imp >= 30) {
        const ctrNorm = Math.min(1, Math.max(0, ctr / 10));
        reward = Number((0.45 * avpNorm + 0.30 * ctrNorm + 0.25 * subRateNorm).toFixed(4));
      } else {
        reward = Number((0.65 * avpNorm + 0.35 * subRateNorm).toFixed(4));
      }
    }
    joined.push({
      video_id: vid,
      episode_id: ep?.episode_id || null,
      title_ar: ep?.title_ar || vid,
      created_at: ep?.created_at || null,
      created_ms: createdMs ?? 0,
      age_hours: Number(ageHours.toFixed(1)),
      is_mature: isMature,
      views,
      engaged_views: engaged,
      avg_pct_viewed: avp,
      stayed_to_watch_pct: stayed,
      subscribers_gained: subs,
      shares,
      thumbnail_impressions: imp,
      impression_weighted_ctr: ctr,
      reward,
      format: ep?.format || 'short',
      voice: ep?.voice || null,
      font: ep?.font || null,
      layout: ep?.layout || null,
      thumb_style: ep?.thumbStyle || null,
      thumb_pos: ep?.thumbPos || null,
      engine: ep?.engine || null,
      ambients: ep?.ambients || [],
    });
  }
  joined.sort((a, b) => (a.created_ms - b.created_ms) || a.video_id.localeCompare(b.video_id));

  // 1) Subscriber Conversion Winners vs Zero-Sub Cohort (for AGT-01 & AGT-04)
  const totalSubs = joined.reduce((acc, v) => acc + v.subscribers_gained, 0);
  const subWinners = joined
    .filter((v) => v.subscribers_gained > 0)
    .sort((a, b) => (b.subscribers_gained - a.subscribers_gained) || (b.views - a.views));
  const zeroSubMature = joined.filter((v) => v.is_mature && v.subscribers_gained === 0);

  // 2) Helper for CTR & Retention Cohort Grouping
  const groupCohort = (extractKeys) => {
    const map = new Map();
    for (const v of joined) {
      const keys = extractKeys(v).filter(Boolean);
      for (const k of keys) {
        if (!map.has(k)) {
          map.set(k, {
            key: k,
            videos: 0,
            mature_videos: 0,
            total_views: 0,
            total_subs: 0,
            avp_sum: 0,
            avp_n: 0,
            imp_sum: 0,
            ctr_weighted_sum: 0,
          });
        }
        const b = map.get(k);
        b.videos += 1;
        if (v.is_mature) b.mature_videos += 1;
        b.total_views += v.views;
        b.total_subs += v.subscribers_gained;
        if (v.avg_pct_viewed !== null && v.views > 0) {
          b.avp_sum += v.avg_pct_viewed;
          b.avp_n += 1;
        }
        if (v.thumbnail_impressions > 0 && v.impression_weighted_ctr !== null) {
          b.imp_sum += v.thumbnail_impressions;
          b.ctr_weighted_sum += v.thumbnail_impressions * v.impression_weighted_ctr;
        }
      }
    }
    return [...map.values()].map((b) => ({
      key: b.key,
      videos: b.videos,
      mature_videos: b.mature_videos,
      total_views: b.total_views,
      total_subs: b.total_subs,
      avg_avp: b.avp_n > 0 ? Number((b.avp_sum / b.avp_n).toFixed(1)) : null,
      total_impressions: Math.round(b.imp_sum),
      weighted_ctr_pct: b.imp_sum >= minImpressionsForCtr ? Number((b.ctr_weighted_sum / b.imp_sum).toFixed(2)) : null,
    }));
  };

  const byFont = groupCohort((v) => [v.font]).filter((x) => x.total_impressions >= minImpressionsForCtr).sort((a, b) => (b.weighted_ctr_pct ?? -1) - (a.weighted_ctr_pct ?? -1));
  const byLayout = groupCohort((v) => [v.layout]).filter((x) => x.total_impressions >= minImpressionsForCtr).sort((a, b) => (b.weighted_ctr_pct ?? -1) - (a.weighted_ctr_pct ?? -1));
  const byVoice = groupCohort((v) => [v.voice]).filter((x) => x.videos >= 1 && x.avg_avp !== null).sort((a, b) => (b.total_subs - a.total_subs) || ((b.avg_avp ?? 0) - (a.avg_avp ?? 0)));
  const byAmbient = groupCohort((v) => v.ambients).filter((x) => x.videos >= 1 && x.avg_avp !== null).sort((a, b) => (b.avg_avp ?? 0) - (a.avg_avp ?? 0));
  const byEngine = groupCohort((v) => [v.engine]).filter((x) => x.videos >= 1 && x.avg_avp !== null).sort((a, b) => (b.avg_avp ?? 0) - (a.avg_avp ?? 0));

  // 3) Deterministic Discounted Bandit Arm Aggregates across 4 context buckets (idempotent from chronological history)
  const banditSpecs = [
    { context_bucket: 'layout_style', getter: (v) => v.layout },
    { context_bucket: 'voice_name', getter: (v) => v.voice },
    { context_bucket: 'font_family', getter: (v) => v.font },
    { context_bucket: 'format', getter: (v) => v.format },
  ];
  const banditArms = [];
  const banditHistoriesByBucket = {};
  for (const spec of banditSpecs) {
    const armMap = new Map();
    const histObj = {};
    for (const v of joined) {
      const armKey = spec.getter(v);
      if (!armKey) continue;
      if (!armMap.has(armKey)) {
        armMap.set(armKey, {
          context_bucket: spec.context_bucket,
          arm_key: armKey,
          pulls: 0,
          discounted_pulls: 0,
          discounted_reward_sum: 0,
          pending_delayed_count: 0,
          discount_gamma: discountGamma,
        });
        histObj[armKey] = [];
      }
      const arm = armMap.get(armKey);
      if (v.is_mature && v.reward !== null) {
        arm.pulls += 1;
        arm.discounted_pulls = arm.discounted_pulls * discountGamma + 1;
        arm.discounted_reward_sum = arm.discounted_reward_sum * discountGamma + v.reward;
        histObj[armKey].push({ reward: v.reward, delayed_pending: false });
      } else {
        arm.pending_delayed_count += 1;
        histObj[armKey].push({ reward: null, delayed_pending: true });
      }
    }
    for (const arm of armMap.values()) {
      banditArms.push({
        ...arm,
        discounted_pulls: Number(arm.discounted_pulls.toFixed(4)),
        discounted_reward_sum: Number(arm.discounted_reward_sum.toFixed(4)),
        discounted_mean_reward: arm.discounted_pulls > 0 ? Number((arm.discounted_reward_sum / arm.discounted_pulls).toFixed(4)) : null,
      });
    }
    banditHistoriesByBucket[spec.context_bucket] = histObj;
  }

  return {
    videos_joined: joined.length,
    mature_videos: joined.filter((v) => v.is_mature).length,
    subscriber_conversion: {
      sample_met: totalSubs >= 3 && subWinners.length >= 2,
      total_subscribers_gained: totalSubs,
      converting_videos_count: subWinners.length,
      zero_sub_mature_count: zeroSubMature.length,
      top_converters: subWinners.slice(0, 3).map((v) => ({
        video_id: v.video_id,
        title_ar: v.title_ar,
        subscribers_gained: v.subscribers_gained,
        views: v.views,
        avg_pct_viewed: v.avg_pct_viewed,
        views_per_sub: Math.round(v.views / Math.max(1, v.subscribers_gained)),
      })),
    },
    cover_and_font_ctr: {
      sample_met: byFont.length >= 1 || byLayout.length >= 1,
      by_font: byFont.slice(0, 4),
      by_layout: byLayout.slice(0, 4),
    },
    voice_and_sound_retention: {
      sample_met: byVoice.length >= 2 || (byVoice.length >= 1 && joined.length >= 3),
      by_voice: byVoice.slice(0, 5),
      by_ambient: byAmbient.slice(0, 5),
    },
    visual_engine_retention: {
      sample_met: byEngine.length >= 1 && joined.length >= 3,
      by_engine: byEngine.slice(0, 4),
    },
    bandit_arms: banditArms,
    bandit_histories_by_bucket: banditHistoriesByBucket,
  };
}
