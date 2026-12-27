/**
 * P2Media Clean Architecture — Artificial Scientist Pure Metrics, Calibration & Stage Policies
 * =============================================================================================
 */

import { CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";

export const MIN_CALIBRATION_SAMPLES_FOR_RANKING = 5;
export const MIN_EXPERIMENT_SAMPLES_PER_ARM = 3;
export const MIN_BANDIT_SAMPLES_PER_ARM = 10;
export const YOUTUBE_DATA_RETENTION_MAX_DAYS = 30;
export const MIN_MATURE_OBSERVATION_HOURS = 72;

export const SCIENTIFIC_EXPERIMENT_STAGES = Object.freeze([
  'PREREGISTERED',
  'ELIGIBLE',
  'EXECUTING',
  'MEASURING',
  'EVALUATED',
  'LEARNING',
]);

export const OFFICIAL_METRIC_KEYS = Object.freeze([
  'shorts_views',
  'engaged_views',
  'thumbnail_impressions_ctr_pct',
  'avg_pct_viewed',
  'stayed_to_watch_pct',
  'subscribers_gained',
  'watch_hours',
]);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

export async function sha256Hex(str) {
  const buf = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

export function nullableMetric(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Strictly preserves official YouTube metric definitions without conflating or zero-filling unavailable fields!
 */
export function normalizeOfficialYouTubeMetrics(raw = {}) {
  if (raw?.conflate_views_as_engaged === true || raw?.proxy_ctr_with_stayed === true) {
    throw new Error('OMEGA_METRIC_CONFLATION_FORBIDDEN: Shorts views, engaged views, thumbnail CTR, AVP, and stayed-to-watch must remain strictly distinct.');
  }
  return Object.freeze({
    shorts_views: nullableMetric(raw.shorts_views),
    engaged_views: nullableMetric(raw.engaged_views),
    thumbnail_impressions_ctr_pct: nullableMetric(raw.thumbnail_impressions_ctr_pct),
    avg_pct_viewed: nullableMetric(raw.avg_pct_viewed),
    stayed_to_watch_pct: nullableMetric(raw.stayed_to_watch_pct),
    subscribers_gained: nullableMetric(raw.subscribers_gained),
    watch_hours: nullableMetric(raw.watch_hours),
    definitions_preserved: true,
    missing_metrics_count: OFFICIAL_METRIC_KEYS.filter((k) => nullableMetric(raw[k]) === null).length,
  });
}


export async function attemptMutatePrediction() {
  // Predictions are strictly immutable once recorded; new forecasts must append a new prediction_version BEFORE outcome!
  throw new Error('PREDICTION_IMMUTABLE: retrospective modification of recorded predictions is strictly forbidden');
}


export function safeParseJson(raw, fallback = {}) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

