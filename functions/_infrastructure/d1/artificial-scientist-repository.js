/**
 * P2Media Clean Architecture — World Model, Immutable Predictions & Calibration D1 Repository
 * ============================================================================================
 */

import {
  cairoNow,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
} from '../../_omega-foundation.js';
import {
  ensureOmegaPhase3Tables,
} from '../../_omega-creative-evolution.js';
import {
  MIN_CALIBRATION_SAMPLES_FOR_RANKING,
  YOUTUBE_DATA_RETENTION_MAX_DAYS,
  OFFICIAL_METRIC_KEYS,
  VALID_AGENT_IDS,
  sha256Hex,
  nullableMetric,
  normalizeOfficialYouTubeMetrics,
  safeParseJson,
} from "../../_domain/science/artificial-scientist-policies.js";

export async function ensureOmegaPhase4Tables(db) {
  await ensureOmegaPhase3Tables(db);
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_channel_world_models (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      model_version INTEGER NOT NULL,
      metrics_json TEXT NOT NULL,
      model_json TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      platform_retention_expires_at TEXT NOT NULL,
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(channel_id, model_version)
    )`,
    `CREATE TABLE IF NOT EXISTS omega_predictions (
      id TEXT PRIMARY KEY,
      experiment_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      domain_key TEXT NOT NULL,
      prediction_version INTEGER NOT NULL DEFAULT 1,
      metric_name TEXT NOT NULL,
      predicted_value REAL NOT NULL,
      uncertainty_low REAL NOT NULL,
      uncertainty_high REAL NOT NULL,
      rationale_ar TEXT NOT NULL,
      immutable_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      evaluated_at TEXT,
      actual_value REAL,
      abs_error REAL,
      within_interval INTEGER,
      correlation_id TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_scientific_experiments (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      proposer_agent_id TEXT NOT NULL,
      evaluator_agent_id TEXT,
      experiment_fingerprint TEXT NOT NULL,
      evidence_mode TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'PREREGISTERED',
      question_ar TEXT NOT NULL,
      hypothesis_ar TEXT NOT NULL,
      baseline_spec_json TEXT NOT NULL,
      challenger_spec_json TEXT NOT NULL,
      success_criteria_json TEXT NOT NULL,
      preregistration_hash TEXT NOT NULL,
      preregistered_at TEXT NOT NULL,
      sample_size_baseline INTEGER NOT NULL DEFAULT 0,
      sample_size_challenger INTEGER NOT NULL DEFAULT 0,
      confounders_json TEXT NOT NULL DEFAULT '[]',
      resource_cost_json TEXT NOT NULL DEFAULT '{}',
      outcome_json TEXT,
      outcome_recorded_at TEXT,
      verdict TEXT,
      uncertainty_ar TEXT NOT NULL DEFAULT '',
      limitations_ar TEXT NOT NULL DEFAULT '',
      actual_live_improvement_claimed INTEGER NOT NULL DEFAULT 0,
      new_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      shadow_mode INTEGER NOT NULL DEFAULT 1,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_bandit_arms (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      arm_key TEXT NOT NULL,
      context_bucket TEXT NOT NULL DEFAULT 'default',
      pulls INTEGER NOT NULL DEFAULT 0,
      discounted_pulls REAL NOT NULL DEFAULT 0,
      discounted_reward_sum REAL NOT NULL DEFAULT 0,
      pending_delayed_count INTEGER NOT NULL DEFAULT 0,
      discount_gamma REAL NOT NULL DEFAULT 0.85,
      updated_at TEXT NOT NULL,
      UNIQUE(channel_id, arm_key, context_bucket)
    )`,
    `CREATE TABLE IF NOT EXISTS omega_synthetic_hypotheses (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      generated_by_agent_id TEXT NOT NULL,
      hypothesis_ar TEXT NOT NULL,
      synthetic_persona_note_ar TEXT NOT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      real_audience_evidence INTEGER NOT NULL DEFAULT 0,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_experiment_assignments (
      id TEXT PRIMARY KEY,
      experiment_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      arm TEXT NOT NULL,
      assigned_at TEXT NOT NULL,
      published_at TEXT,
      measured_value REAL,
      measured_at TEXT,
      status TEXT NOT NULL DEFAULT 'ASSIGNED',
      correlation_id TEXT NOT NULL,
      UNIQUE(experiment_id, episode_id)
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run();
  }
}

// ---------------------------------------------------------------------------
// 1. Channel World Model
// ---------------------------------------------------------------------------
export async function upsertChannelWorldModel(db, {
  channelId,
  officialMetrics = {},
  audienceInterests = [],
  historicalContentPerformance = [],
  subscriberConversionNotes = '',
  successfulFormats = [],
  unsuccessfulFormats = [],
  creativeIdentity = {},
  publishingConditions = {},
  productionConstraints = {},
  uncertainAssumptions = [],
  evidenceIds = [],
  retentionDays = 30,
  correlationId = '',
  nowMs = Date.now(),
} = {}) {
  if (!channelId) throw new Error('OMEGA_WORLD_MODEL_CHANNEL_REQUIRED');
  if (!Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    throw new Error('OMEGA_WORLD_MODEL_EVIDENCE_REQUIRED: world model updates must cite real evidence');
  }
  await ensureOmegaPhase4Tables(db);
  const metrics = normalizeOfficialYouTubeMetrics(officialMetrics);
  const safeRetentionDays = Math.max(1, Math.min(YOUTUBE_DATA_RETENTION_MAX_DAYS, Number(retentionDays || 30)));
  const expiresIso = new Date(nowMs + safeRetentionDays * 86400 * 1000).toISOString();

  const latest = await db.prepare(
    'SELECT MAX(model_version) AS max_v FROM omega_channel_world_models WHERE channel_id = ?'
  ).bind(String(channelId)).first().catch(() => null);
  const nextVer = Number(latest?.max_v || 0) + 1;
  const id = uid('OMG-CWM');
  const corr = correlationId || createCorrelationId('OMG-CWM');
  const now = new Date(nowMs).toISOString();

  const modelDoc = {
    audience_interests: audienceInterests,
    historical_content_performance: historicalContentPerformance,
    retention_metrics: {
      avg_pct_viewed: metrics.avg_pct_viewed,
      stayed_to_watch_pct: metrics.stayed_to_watch_pct,
    },
    engaged_views: metrics.engaged_views,
    subscriber_conversion: {
      subscribers_gained: metrics.subscribers_gained,
      notes_ar: String(subscriberConversionNotes || ''),
    },
    successful_formats: successfulFormats,
    unsuccessful_formats: unsuccessfulFormats,
    creative_identity: creativeIdentity,
    publishing_conditions: publishingConditions,
    production_constraints: productionConstraints,
    uncertain_assumptions: uncertainAssumptions,
  };

  await db.prepare(
    `INSERT INTO omega_channel_world_models
     (id, channel_id, model_version, metrics_json, model_json, evidence_ids_json, platform_retention_expires_at, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).bind(
    id, String(channelId), nextVer, JSON.stringify(metrics), JSON.stringify(modelDoc),
    JSON.stringify(evidenceIds), expiresIso, corr, now,
  ).run();

  return {
    ok: true,
    id,
    channel_id: channelId,
    model_version: nextVer,
    metrics,
    model: modelDoc,
    platform_retention_expires_at: expiresIso,
    shadow_mode: true,
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 2. Prediction Arena (Immutable Pre-Experiment Predictions + Calibration Gate)
// ---------------------------------------------------------------------------
export async function recordImmutablePrediction(db, {
  experimentId,
  channelId,
  agentId,
  domainKey = 'retention',
  metricName = 'avg_pct_viewed',
  predictedValue,
  uncertaintyLow,
  uncertaintyHigh,
  rationaleAr = '',
  predictedAtIso = '',
  outcomeRecordedAtIso = null,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  if (!VALID_AGENT_IDS.has(agentId)) throw new Error(`OMEGA_INVALID_AGENT_ID: ${agentId}`);
  if (![predictedValue, uncertaintyLow, uncertaintyHigh].every(Number.isFinite)) {
    throw new Error('OMEGA_INVALID_PREDICTION_INTERVAL: values must be observed numbers, not missing or coerced values');
  }
  const pVal = Number(predictedValue);
  const low = Number(uncertaintyLow);
  const high = Number(uncertaintyHigh);
  if (!Number.isFinite(pVal) || !Number.isFinite(low) || !Number.isFinite(high) || low > pVal || pVal > high) {
    throw new Error('OMEGA_INVALID_PREDICTION_INTERVAL: require uncertaintyLow <= predictedValue <= uncertaintyHigh');
  }
  const createdAt = predictedAtIso || cairoNow().iso;
  if (!Number.isFinite(Date.parse(createdAt))
      || (outcomeRecordedAtIso !== null && !Number.isFinite(Date.parse(outcomeRecordedAtIso)))) {
    throw new Error('OMEGA_INVALID_PREDICTION_TIMESTAMP');
  }
  // Outcome leakage guard: prediction MUST strictly precede outcome!
  if (outcomeRecordedAtIso && Date.parse(createdAt) >= Date.parse(outcomeRecordedAtIso)) {
    throw new Error('OUTCOME_LEAKAGE_DETECTED: prediction timestamp cannot be at or after outcome timestamp');
  }

  const prev = await db.prepare(
    'SELECT MAX(prediction_version) AS max_v FROM omega_predictions WHERE experiment_id = ? AND agent_id = ?'
  ).bind(String(experimentId), String(agentId)).first().catch(() => null);
  const nextVer = Number(prev?.max_v || 0) + 1;
  const id = uid('OMG-PRD');
  const corr = correlationId || createCorrelationId('OMG-PRD');
  const hash = await sha256Hex(`${experimentId}|${channelId}|${agentId}|${nextVer}|${metricName}|${pVal}|${low}|${high}|${createdAt}`);

  await db.prepare(
    `INSERT INTO omega_predictions
     (id, experiment_id, channel_id, agent_id, domain_key, prediction_version, metric_name, predicted_value, uncertainty_low, uncertainty_high, rationale_ar, immutable_hash, created_at, evaluated_at, actual_value, abs_error, within_interval, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?)`
  ).bind(
    id, String(experimentId), String(channelId), String(agentId), String(domainKey), nextVer,
    String(metricName), pVal, low, high, String(rationaleAr || ''), hash, createdAt, corr,
  ).run();

  return {
    ok: true,
    id,
    experiment_id: experimentId,
    agent_id: agentId,
    prediction_version: nextVer,
    immutable_hash: hash,
    created_at: createdAt,
  };
}


export async function evaluatePredictionOutcome(db, { predictionId, actualValue, evaluatedAtIso = '' } = {}) {
  await ensureOmegaPhase4Tables(db);
  const row = await db.prepare('SELECT * FROM omega_predictions WHERE id = ?').bind(String(predictionId)).first();
  if (!row) throw new Error(`OMEGA_PREDICTION_NOT_FOUND: ${predictionId}`);
  const actual = actualValue;
  if (!Number.isFinite(actual)) throw new Error('OMEGA_INVALID_ACTUAL_VALUE');
  const evalAt = evaluatedAtIso || cairoNow().iso;
  if (!Number.isFinite(Date.parse(evalAt)) || !Number.isFinite(Date.parse(row.created_at))) throw new Error('OMEGA_INVALID_PREDICTION_TIMESTAMP');
  if (row.evaluated_at !== null && row.evaluated_at !== undefined) throw new Error('OMEGA_PREDICTION_ALREADY_EVALUATED');
  if (Date.parse(evalAt) <= Date.parse(row.created_at)) {
    throw new Error('OUTCOME_LEAKAGE_DETECTED: evaluation precedes prediction timestamp');
  }
  // Verify prediction hash was NOT tampered with before evaluation!
  const expectedHash = await sha256Hex(`${row.experiment_id}|${row.channel_id}|${row.agent_id}|${row.prediction_version}|${row.metric_name}|${row.predicted_value}|${row.uncertainty_low}|${row.uncertainty_high}|${row.created_at}`);
  if (expectedHash !== row.immutable_hash) {
    throw new Error('RETROSPECTIVE_MANIPULATION_DETECTED: prediction immutable_hash mismatch');
  }
  const absError = Number(Math.abs(actual - Number(row.predicted_value)).toFixed(4));
  const within = (actual >= Number(row.uncertainty_low) && actual <= Number(row.uncertainty_high)) ? 1 : 0;
  await db.prepare(
    'UPDATE omega_predictions SET evaluated_at = ?, actual_value = ?, abs_error = ?, within_interval = ? WHERE id = ?'
  ).bind(evalAt, actual, absError, within, row.id).run();

  return {
    ok: true,
    prediction_id: row.id,
    agent_id: row.agent_id,
    domain_key: row.domain_key,
    predicted_value: Number(row.predicted_value),
    actual_value: actual,
    abs_error: absError,
    within_interval: Boolean(within),
    uncertainty_width: Number((Number(row.uncertainty_high) - Number(row.uncertainty_low)).toFixed(4)),
  };
}

export async function computeEmployeeCalibration(db, { agentId, domainKey = '' } = {}) {
  await ensureOmegaPhase4Tables(db);
  const rows = (await db.prepare(
    domainKey
      ? 'SELECT * FROM omega_predictions WHERE agent_id = ? AND domain_key = ? AND evaluated_at IS NOT NULL'
      : 'SELECT * FROM omega_predictions WHERE agent_id = ? AND evaluated_at IS NOT NULL'
  ).bind(...(domainKey ? [String(agentId), String(domainKey)] : [String(agentId)])).all().catch(() => ({ results: [] }))).results || [];

  const n = rows.length;
  if (n < MIN_CALIBRATION_SAMPLES_FOR_RANKING) {
    return {
      agent_id: agentId,
      domain_key: domainKey || 'all',
      sample_size: n,
      min_required_for_ranking: MIN_CALIBRATION_SAMPLES_FOR_RANKING,
      ranking_eligible: false,
      ranking_status: 'INSUFFICIENT_SAMPLE_NO_RANKING',
      mean_abs_error: n ? Number((rows.reduce((s, r) => s + Number(r.abs_error || 0), 0) / n).toFixed(4)) : null,
      interval_calibration_rate: n ? Number((rows.reduce((s, r) => s + Number(r.within_interval || 0), 0) / n).toFixed(4)) : null,
    };
  }
  const mae = Number((rows.reduce((s, r) => s + Number(r.abs_error || 0), 0) / n).toFixed(4));
  const calRate = Number((rows.reduce((s, r) => s + Number(r.within_interval || 0), 0) / n).toFixed(4));
  const avgWidth = Number((rows.reduce((s, r) => s + (Number(r.uncertainty_high) - Number(r.uncertainty_low)), 0) / n).toFixed(4));
  return {
    agent_id: agentId,
    domain_key: domainKey || 'all',
    sample_size: n,
    min_required_for_ranking: MIN_CALIBRATION_SAMPLES_FOR_RANKING,
    ranking_eligible: true,
    ranking_status: 'CALIBRATION_READY',
    mean_abs_error: mae,
    interval_calibration_rate: calRate,
    avg_uncertainty_width: avgWidth,
  };
}

// ---------------------------------------------------------------------------
// 3. Scientific Experimentation Lifecycle + Learning Integrity Guards
// ---------------------------------------------------------------------------

