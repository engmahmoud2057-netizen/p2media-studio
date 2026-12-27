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
