/**
 * P2Media OMEGA — Phase 4: Artificial Scientist & Audience Intelligence
 *
 * Strictly enforces OMEGA_CONTRACT.md & runs in SHADOW MODE ONLY (`shadow_mode = 1`, disabled by default):
 * 1) Channel World Model: preserves distinct official YouTube metric definitions
 *    (`shorts_views`, `engaged_views`, `thumbnail_impressions_ctr_pct`, `avg_pct_viewed`, `stayed_to_watch_pct`),
 *    NEVER replaces unavailable analytics with zero (`null` preserved strictly), respects 30-day platform retention TTL.
 * 2) Prediction Arena: immutable pre-experiment predictions with SHA-256 lock, outcome-leakage prevention,
 *    no retrospective mutation, calibration/error/domain reliability metrics, and minimum-sample ranking gate (n >= 5).
 * 3) Scientific Experimentation: full 9-stage lifecycle with SHA-256 preregistration lock, independent evaluator
 *    (`evaluator !== proposer`), single-video causality guard (`n < 3 -> INCONCLUSIVE`), learning integrity guards
 *    (outcome leakage, retrospective manipulation, reward hacking, cherry-picking, false correlations, repeated failed
 *    experiments without new evidence), and retention of unsuccessful outcomes.
 * 4) Adaptive Experimentation: lightweight discounted non-stationary contextual bandit vs simpler 60/30/10 baseline
 *    with strict small-sample gate (`min >= 10/arm`), delayed-reward accounting, and synthetic-audience quarantine
 *    (`is_simulated = 1, real_audience_evidence = 0` — NEVER accepted as real audience evidence!).
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import { ensureOmegaPhase3Tables } from './_omega-creative-evolution.js';
import { recordAutonomousLearning } from './_omega-synapse-layer.js';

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

const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

function nullableMetric(val) {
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

export async function attemptMutatePrediction() {
  // Predictions are strictly immutable once recorded; new forecasts must append a new prediction_version BEFORE outcome!
  throw new Error('PREDICTION_IMMUTABLE: retrospective modification of recorded predictions is strictly forbidden');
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
export async function preregisterScientificExperiment(db, {
  env = {},
  channelId,
  proposerAgentId = 'AGT-03',
  evidenceMode = 'HISTORICAL_REPLAY', // HISTORICAL_REPLAY | OFFLINE_VALIDATION | FOUNDER_APPROVED_LIVE
  founderApprovedLive = false,
  questionAr,
  hypothesisAr,
  baselineSpec = {},
  challengerSpec = {},
  successCriteria = {},
  confounders = [],
  resourceCost = { llm_calls: 0, gpu_seconds: 0, spend_usd: 0 },
  newEvidenceIds = [],
  preregisteredAtIso = '',
  correlationId = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EXPERIMENT_REGISTRY', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  if (evidenceMode === 'FOUNDER_APPROVED_LIVE' && !founderApprovedLive) {
    throw new Error('OMEGA_LIVE_EXPERIMENT_REQUIRES_FOUNDER_APPROVAL');
  }

  // Block synthetic hypotheses masquerading as real audience evidence!
  if (Array.isArray(newEvidenceIds) && newEvidenceIds.some((id) => String(id).startsWith('OMG-SYN-'))) {
    throw new Error('SYNTHETIC_EVIDENCE_FORBIDDEN_AS_REAL: simulated audience hypotheses cannot serve as real audience evidence');
  }

  const fingerprint = await sha256Hex(`${channelId}|${String(questionAr || '').trim()}|${JSON.stringify(challengerSpec)}`);
  // Learning Integrity: Prevent repeated failed experiments without genuinely NEW evidence!
  const priorFailed = await db.prepare(
    "SELECT id, verdict FROM omega_scientific_experiments WHERE channel_id = ? AND experiment_fingerprint = ? AND verdict = 'REJECTED' LIMIT 1"
  ).bind(String(channelId), fingerprint).first().catch(() => null);
  if (priorFailed && (!Array.isArray(newEvidenceIds) || newEvidenceIds.length === 0)) {
    return {
      ok: false,
      status: 'REPEATED_FAILED_EXPERIMENT_NO_NEW_EVIDENCE',
      prior_failed_experiment_id: priorFailed.id,
      shadow_mode: true,
    };
  }

  const id = uid('OMG-SCI');
  const corr = correlationId || createCorrelationId('OMG-SCI');
  const preregAt = preregisteredAtIso || cairoNow().iso;
  const preregHash = await sha256Hex(`${questionAr}|${hypothesisAr}|${JSON.stringify(baselineSpec)}|${JSON.stringify(challengerSpec)}|${JSON.stringify(successCriteria)}`);

  await db.prepare(
    `INSERT INTO omega_scientific_experiments
     (id, channel_id, proposer_agent_id, evaluator_agent_id, experiment_fingerprint, evidence_mode, stage,
      question_ar, hypothesis_ar, baseline_spec_json, challenger_spec_json, success_criteria_json,
      preregistration_hash, preregistered_at, sample_size_baseline, sample_size_challenger,
      confounders_json, resource_cost_json, outcome_json, outcome_recorded_at, verdict,
      uncertainty_ar, limitations_ar, actual_live_improvement_claimed, new_evidence_ids_json,
      shadow_mode, correlation_id, created_at, updated_at)
     VALUES (?, ?, ?, NULL, ?, ?, 'PREREGISTERED', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, NULL, NULL, '', '', 0, ?, 1, ?, ?, ?)`
  ).bind(
    id, String(channelId), String(proposerAgentId), fingerprint, String(evidenceMode),
    String(questionAr), String(hypothesisAr), JSON.stringify(baselineSpec), JSON.stringify(challengerSpec),
    JSON.stringify(successCriteria), preregHash, preregAt, JSON.stringify(confounders),
    JSON.stringify(resourceCost), JSON.stringify(newEvidenceIds), corr, preregAt, preregAt,
  ).run();

  return {
    ok: true,
    experiment_id: id,
    stage: 'PREREGISTERED',
    evidence_mode: evidenceMode,
    preregistration_hash: preregHash,
    preregistered_at: preregAt,
    shadow_mode: true,
    correlation_id: corr,
  };
}

export async function evaluateScientificExperimentIndependently(db, {
  experimentId,
  evaluatorAgentId = 'AGT-11',
  baselineSamples = [],       // array of numeric outcomes for full baseline cohort
  challengerSamples = [],     // array of numeric outcomes for full challenger cohort
  totalBaselineCohort = null,
  totalChallengerCohort = null,
  secondarySafetyDelta = 0,   // e.g. retention/quality drop (< -15 indicates reward hacking!)
  outcomeRecordedAtIso = '',
  claimLiveAudienceImprovement = false,
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const row = await db.prepare('SELECT * FROM omega_scientific_experiments WHERE id = ?').bind(String(experimentId)).first();
  if (!row) throw new Error(`OMEGA_EXPERIMENT_NOT_FOUND: ${experimentId}`);

  // 1) Independent Evaluator Required
  if (row.proposer_agent_id === evaluatorAgentId) {
    throw new Error(`INDEPENDENT_EVALUATOR_REQUIRED: proposer ${row.proposer_agent_id} cannot self-evaluate`);
  }

  // 2) Retrospective Hypothesis Manipulation Check (recompute SHA-256 over preregistered fields!)
  const recomputedHash = await sha256Hex(`${row.question_ar}|${row.hypothesis_ar}|${row.baseline_spec_json}|${row.challenger_spec_json}|${row.success_criteria_json}`);
  if (recomputedHash !== row.preregistration_hash) {
    throw new Error('RETROSPECTIVE_MANIPULATION_DETECTED: hypothesis or success criteria altered after preregistration');
  }

  // 3) Outcome Leakage Check (for live/online runs, outcome must occur AFTER preregistration!)
  const outAt = outcomeRecordedAtIso || cairoNow().iso;
  if (!Number.isFinite(Date.parse(outAt)) || !Number.isFinite(Date.parse(row.preregistered_at))) {
    throw new Error('OMEGA_INVALID_EXPERIMENT_TIMESTAMP');
  }
  if (row.evidence_mode === 'FOUNDER_APPROVED_LIVE' && Date.parse(outAt) <= Date.parse(row.preregistered_at)) {
    throw new Error('OUTCOME_LEAKAGE_DETECTED: live outcome predates preregistration');
  }

  // A live label is permission to run, not proof that the supplied arrays are observed outcomes.
  if (row.evidence_mode === 'FOUNDER_APPROVED_LIVE') {
    return { ok: false, stage: row.stage, code: 'VERIFIED_LIVE_OUTCOME_COLLECTOR_REQUIRED', shadow_mode: true };
  }
  if (!Array.isArray(baselineSamples) || !Array.isArray(challengerSamples)
      || !baselineSamples.every(Number.isFinite) || !challengerSamples.every(Number.isFinite)
      || !Number.isFinite(secondarySafetyDelta)) {
    throw new Error('OMEGA_INVALID_EXPERIMENT_OUTCOME_NUMBERS');
  }
  // 4) Cherry-Picking Check: included samples MUST equal full cohort!
  const nBase = baselineSamples.length;
  const nChal = challengerSamples.length;
  if ((totalBaselineCohort !== null && nBase !== Number(totalBaselineCohort)) || (totalChallengerCohort !== null && nChal !== Number(totalChallengerCohort))) {
    throw new Error('CHERRY_PICKING_DETECTED: omitted cohort records from experiment evaluation');
  }

  // 5) Honest Evidence Rule: NEVER claim actual live audience improvement from historical replay or simulation!
  if (claimLiveAudienceImprovement && row.evidence_mode !== 'FOUNDER_APPROVED_LIVE') {
    throw new Error('FABRICATED_LIVE_IMPROVEMENT_BLOCKED: cannot claim actual live audience improvement from historical replay or simulation');
  }

  const mean = (arr) => arr.length ? arr.reduce((a, b) => a + Number(b), 0) / arr.length : null;
  const baseMean = mean(baselineSamples);
  const chalMean = mean(challengerSamples);
  const liftAbs = (baseMean !== null && chalMean !== null) ? Number((chalMean - baseMean).toFixed(4)) : null;
  const liftPct = (baseMean !== null && baseMean > 0 && liftAbs !== null) ? Number(((liftAbs / baseMean) * 100).toFixed(2)) : null;

  const criteria = JSON.parse(row.success_criteria_json || '{}');
  const minLiftPct = Number(criteria.min_lift_pct ?? 5.0);

  let verdict = 'INCONCLUSIVE';
  let uncertaintyAr = '';
  let limitationsAr = '';

  // 6) Reward Hacking Check (vanity lift while secondary quality/retention collapses!)
  if (Number(secondarySafetyDelta) <= -15) {
    verdict = 'REJECTED';
    uncertaintyAr = 'مرفوض بسبب مؤشر تلاعب بالمكافأة (Reward Hacking): تراجع واضح في مقياس الجودة/الاحتفاظ الثانوي.';
    limitationsAr = `انخفاض المقياس الثانوي بمقدار ${secondarySafetyDelta} رغم نتيجة المقياس الأولي.`;
  } else if (nBase < MIN_EXPERIMENT_SAMPLES_PER_ARM || nChal < MIN_EXPERIMENT_SAMPLES_PER_ARM) {
    // 7) Single-Video Causality / Small Sample Guard!
    verdict = 'INCONCLUSIVE';
    uncertaintyAr = `عينة غير كافية للاستدلال السببي (n_baseline=${nBase}, n_challenger=${nChal} < الحد الأدنى ${MIN_EXPERIMENT_SAMPLES_PER_ARM}) — ممنوع استنتاج السببية من فيديو واحد ناجح.`;
    limitationsAr = 'الحكم INCONCLUSIVE بصدق لحين جمع عينات كافية بدون تعميم متسرع.';
  } else if (liftPct !== null && liftPct >= minLiftPct) {
    verdict = 'SUPPORTED';
    uncertaintyAr = row.evidence_mode === 'HISTORICAL_REPLAY'
      ? `مدعوم في إعادة العرض التاريخي فقط (تحسن +${liftPct}% على عينة n=${nBase} مقابل n=${nChal}) — لا يثبت تحسناً حياً فعلياً قبل تجربة حية معتمدة.`
      : `مدعوم تجريبياً (تحسن +${liftPct}% فوق العتبة ${minLiftPct}%).`;
    limitationsAr = row.evidence_mode === 'HISTORICAL_REPLAY'
      ? 'إعادة عرض تاريخية (Historical Replay) — عرضة لعوامل مربكة خارجية ولا تُعد تحسناً حياً مُثبتاً.'
      : 'قد تتغير استجابة الجمهور بمرور الوقت (Non-stationary).';
  } else {
    verdict = 'REJECTED';
    uncertaintyAr = `لم يحقق المتحدي معيار النجاح المسجل مسبقاً (${liftPct ?? 'N/A'}% < ${minLiftPct}%).`;
    limitationsAr = 'يُحفظ هذا الفشل في السجل الدائم لمنع تكرار نفس التجربة بدون أدلة جديدة.';
  }

  const outcomeDoc = {
    baseline_mean: baseMean !== null ? Number(baseMean.toFixed(4)) : null,
    challenger_mean: chalMean !== null ? Number(chalMean.toFixed(4)) : null,
    lift_abs: liftAbs,
    lift_pct: liftPct,
    secondary_safety_delta: Number(secondarySafetyDelta),
    evidence_mode: row.evidence_mode,
  };
  const liveClaim = 0;

  await db.prepare(
    `UPDATE omega_scientific_experiments
     SET evaluator_agent_id = ?, stage = 'CONCLUDED', sample_size_baseline = ?, sample_size_challenger = ?,
         outcome_json = ?, outcome_recorded_at = ?, verdict = ?, uncertainty_ar = ?, limitations_ar = ?,
         actual_live_improvement_claimed = ?, updated_at = ?
     WHERE id = ?`
  ).bind(
    evaluatorAgentId, nBase, nChal, JSON.stringify(outcomeDoc), outAt, verdict,
    uncertaintyAr, limitationsAr, liveClaim, outAt, row.id,
  ).run();

  return {
    ok: true,
    experiment_id: row.id,
    stage: 'CONCLUDED',
    evidence_mode: row.evidence_mode,
    evaluator_agent_id: evaluatorAgentId,
    sample_size_baseline: nBase,
    sample_size_challenger: nChal,
    outcome: outcomeDoc,
    verdict,
    uncertainty_ar: uncertaintyAr,
    limitations_ar: limitationsAr,
    actual_live_audience_improvement_claimed: Boolean(liveClaim),
    shadow_mode: true,
  };
}

// ---------------------------------------------------------------------------
// 4. Adaptive Experimentation (Discounted Non-Stationary Bandit vs Simpler Baseline + Synthetic Quarantine)
// ---------------------------------------------------------------------------
export function evaluateBanditVsSimplerBaseline({
  armHistories = {}, // { arm_key: [{ reward, delayed_pending?: bool }] }
  discountGamma = 0.85,
  explorationC = 0.6,
} = {}) {
  const arms = Object.entries(armHistories);
  if (arms.length < 2) {
    return { eligible_for_bandit: false, decision: 'RETAIN_SIMPLER_BASELINE_INSUFFICIENT_ARMS', recommended_arm: arms[0]?.[0] || null };
  }
  const minResolvedPerArm = Math.min(
    ...arms.map(([, list]) => list.filter((x) => !x.delayed_pending && Number.isFinite(Number(x.reward))).length),
  );
  const totalDelayedPending = arms.reduce((s, [, list]) => s + list.filter((x) => x.delayed_pending).length, 0);

  // Compute discounted UCB scores (handles non-stationarity via gamma decay & ignores unresolved delayed rewards!)
  let totalDiscountedPulls = 0;
  const armStats = arms.map(([armKey, list]) => {
    const resolved = list.filter((x) => !x.delayed_pending && Number.isFinite(Number(x.reward)));
    let discPulls = 0;
    let discSum = 0;
    for (const obs of resolved) {
      discPulls = discPulls * discountGamma + 1;
      discSum = discSum * discountGamma + Number(obs.reward);
    }
    totalDiscountedPulls += discPulls;
    const meanReward = discPulls > 0 ? discSum / discPulls : 0;
    return { arm_key: armKey, resolved_n: resolved.length, pending_delayed: list.length - resolved.length, disc_pulls: Number(discPulls.toFixed(3)), discounted_mean: Number(meanReward.toFixed(4)) };
  });

  for (const st of armStats) {
    const bonus = st.disc_pulls > 0 ? explorationC * Math.sqrt(Math.log(Math.max(2, totalDiscountedPulls)) / st.disc_pulls) : 1.0;
    st.discounted_ucb_score = Number((st.discounted_mean + bonus).toFixed(4));
  }
  armStats.sort((a, b) => b.discounted_ucb_score - a.discounted_ucb_score);

  // Small-Sample Safety Gate: Do NOT deploy bandits when data is insufficient (< 10 resolved obs/arm)!
  if (minResolvedPerArm < MIN_BANDIT_SAMPLES_PER_ARM) {
    return {
      eligible_for_bandit: false,
      decision: 'RETAIN_SIMPLER_BASELINE_INSUFFICIENT_DATA',
      reason_ar: `البيانات غير كافية لتشغيل Contextual Bandit (أقل ذراع عنده ${minResolvedPerArm} عينة < الحد الأدنى ${MIN_BANDIT_SAMPLES_PER_ARM}) — نُبقي على استراتيجية 60/30/10 الأبسط.`,
      min_resolved_per_arm: minResolvedPerArm,
      total_delayed_pending: totalDelayedPending,
      arm_stats: armStats,
    };
  }

  return {
    eligible_for_bandit: true,
    decision: 'SHADOW_BANDIT_ELIGIBLE',
    recommended_arm: armStats[0].arm_key,
    min_resolved_per_arm: minResolvedPerArm,
    total_delayed_pending: totalDelayedPending,
    discount_gamma: discountGamma,
    arm_stats: armStats,
  };
}

export async function generateSyntheticPreliminaryHypothesis(db, {
  channelId,
  agentId = 'AGT-04',
  hypothesisAr,
  personaNoteAr = 'تخيل مبدئي لرد فعل مشاهد مصري — ليس دليلاً حقيقياً',
  correlationId = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const id = uid('OMG-SYN');
  const corr = correlationId || createCorrelationId('OMG-SYN');
  const now = cairoNow().iso;
  await db.prepare(
    `INSERT INTO omega_synthetic_hypotheses
     (id, channel_id, generated_by_agent_id, hypothesis_ar, synthetic_persona_note_ar, is_simulated, real_audience_evidence, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)`
  ).bind(id, String(channelId), String(agentId), String(hypothesisAr), String(personaNoteAr), corr, now).run();
  return {
    ok: true,
    id,
    channel_id: channelId,
    hypothesis_ar: hypothesisAr,
    is_simulated: true,
    real_audience_evidence: false,
    warning: 'SIMULATED_PRELIMINARY_HYPOTHESIS_ONLY: NEVER cite as real audience evidence.',
  };
}

// ---------------------------------------------------------------------------
// 5. Durable Operational Experiment Lifecycle (Section 03 — Batch 2)
//    PREREGISTERED -> ELIGIBLE -> EXECUTING -> MEASURING -> EVALUATED -> LEARNING
// ---------------------------------------------------------------------------
function safeParseJson(raw, fallback = {}) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export async function promotePreregisteredExperimentToEligible(db, {
  experimentId,
  channelId = '',
  correlationId = '',
  nowIso = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH' };

  const row = await db.prepare('SELECT * FROM omega_scientific_experiments WHERE id = ?').bind(String(experimentId)).first();
  if (!row) return { ok: false, status: 'EXPERIMENT_NOT_FOUND' };
  if (channelId && row.channel_id !== String(channelId)) {
    return { ok: false, status: 'CROSS_CHANNEL_EXPERIMENT_MISMATCH' };
  }
  if (row.stage !== 'PREREGISTERED') {
    return { ok: true, transitioned: false, experiment_id: row.id, stage: row.stage, status: 'ALREADY_PAST_PREREGISTERED' };
  }

  // Recompute preregistration hash to verify zero retrospective manipulation
  const recomputed = await sha256Hex(`${row.question_ar}|${row.hypothesis_ar}|${row.baseline_spec_json}|${row.challenger_spec_json}|${row.success_criteria_json}`);
  if (recomputed !== row.preregistration_hash) {
    throw new Error('RETROSPECTIVE_MANIPULATION_DETECTED: hypothesis or success criteria altered after preregistration');
  }

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(row.channel_id).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: false, transitioned: false, experiment_id: row.id, stage: row.stage, status: 'PAUSED_CHANNEL_NOT_ELIGIBLE' };
  }

  const ts = nowIso || cairoNow().iso;
  const corr = correlationId || row.correlation_id || createCorrelationId('OMG-SCI-ELIG');
  await db.prepare(
    `UPDATE omega_scientific_experiments SET stage = 'ELIGIBLE', updated_at = ? WHERE id = ? AND stage = 'PREREGISTERED'`
  ).bind(ts, row.id).run();

  await writeOmegaAuditLog(db, {
    actor: 'artificial_scientist_lifecycle',
    action: 'SCIENTIFIC_EXPERIMENT_STAGE_TRANSITION',
    channelId: row.channel_id,
    correlationId: corr,
    outcome: 'ELIGIBLE',
    detail: { experiment_id: row.id, from: 'PREREGISTERED', to: 'ELIGIBLE', preregistration_hash_verified: true },
  }).catch(() => {});

  return {
    ok: true,
    transitioned: true,
    experiment_id: row.id,
    channel_id: row.channel_id,
    from_stage: 'PREREGISTERED',
    stage: 'ELIGIBLE',
    preregistration_hash_verified: true,
    updated_at: ts,
  };
}

export async function assignEpisodeToOperationalExperiment(db, {
  channelId,
  episodeId,
  experimentId = null,
  correlationId = '',
  nowIso = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, assigned: false, status: 'BLOCKED_KILL_SWITCH' };
  if (!channelId || !episodeId) return { ok: false, assigned: false, status: 'CHANNEL_AND_EPISODE_REQUIRED' };

  const exp = experimentId
    ? await db.prepare(
        `SELECT * FROM omega_scientific_experiments WHERE id = ? AND channel_id = ? AND stage IN ('ELIGIBLE', 'EXECUTING') LIMIT 1`
      ).bind(String(experimentId), String(channelId)).first().catch(() => null)
    : await db.prepare(
        `SELECT * FROM omega_scientific_experiments WHERE channel_id = ? AND stage IN ('ELIGIBLE', 'EXECUTING') ORDER BY created_at ASC LIMIT 1`
      ).bind(String(channelId)).first().catch(() => null);

  if (!exp) {
    return { ok: true, assigned: false, status: 'NO_ELIGIBLE_OPERATIONAL_EXPERIMENT' };
  }

  const existing = await db.prepare(
    `SELECT * FROM omega_experiment_assignments WHERE experiment_id = ? AND episode_id = ? LIMIT 1`
  ).bind(exp.id, String(episodeId)).first().catch(() => null);
  if (existing) {
    return {
      ok: true,
      assigned: true,
      deduplicated: true,
      assignment_id: existing.id,
      experiment_id: exp.id,
      episode_id: existing.episode_id,
      arm: existing.arm,
      stage: exp.stage,
    };
  }

  const counts = await db.prepare(
    `SELECT arm, COUNT(*) AS cnt FROM omega_experiment_assignments WHERE experiment_id = ? GROUP BY arm`
  ).bind(exp.id).all().catch(() => ({ results: [] }));
  const baseCount = Number((counts.results || []).find((r) => r.arm === 'BASELINE')?.cnt || 0);
  const chalCount = Number((counts.results || []).find((r) => r.arm === 'CHALLENGER')?.cnt || 0);
  const arm = baseCount <= chalCount ? 'BASELINE' : 'CHALLENGER';
  const nextBase = baseCount + (arm === 'BASELINE' ? 1 : 0);
  const nextChal = chalCount + (arm === 'CHALLENGER' ? 1 : 0);

  const ts = nowIso || cairoNow().iso;
  const assignId = uid('OMG-EXA');
  const corr = correlationId || exp.correlation_id || createCorrelationId('OMG-SCI-ASN');

  await db.prepare(
    `INSERT INTO omega_experiment_assignments
     (id, experiment_id, channel_id, episode_id, arm, assigned_at, status, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, 'ASSIGNED', ?)`
  ).bind(assignId, exp.id, String(channelId), String(episodeId), arm, ts, corr).run();

  const nextStage = exp.stage === 'ELIGIBLE' ? 'EXECUTING' : exp.stage;
  await db.prepare(
    `UPDATE omega_scientific_experiments
        SET stage = ?, sample_size_baseline = ?, sample_size_challenger = ?, updated_at = ?
      WHERE id = ?`
  ).bind(nextStage, nextBase, nextChal, ts, exp.id).run();

  await writeOmegaAuditLog(db, {
    actor: 'artificial_scientist_lifecycle',
    action: 'SCIENTIFIC_EXPERIMENT_EPISODE_ASSIGNED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: nextStage,
    detail: { experiment_id: exp.id, assignment_id: assignId, episode_id: episodeId, arm, sample_size_baseline: nextBase, sample_size_challenger: nextChal },
  }).catch(() => {});

  return {
    ok: true,
    assigned: true,
    deduplicated: false,
    assignment_id: assignId,
    experiment_id: exp.id,
    episode_id: String(episodeId),
    arm,
    from_stage: exp.stage,
    stage: nextStage,
    sample_size_baseline: nextBase,
    sample_size_challenger: nextChal,
  };
}

export async function recordExperimentLearningTransition(db, {
  experimentId,
  channelId = '',
  correlationId = '',
  nowIso = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const row = await db.prepare('SELECT * FROM omega_scientific_experiments WHERE id = ?').bind(String(experimentId)).first();
  if (!row) return { ok: false, status: 'EXPERIMENT_NOT_FOUND' };
  if (channelId && row.channel_id !== String(channelId)) {
    return { ok: false, status: 'CROSS_CHANNEL_EXPERIMENT_MISMATCH' };
  }
  if (row.stage === 'LEARNING') {
    const out = safeParseJson(row.outcome_json, {});
    return { ok: true, transitioned: false, experiment_id: row.id, stage: 'LEARNING', learning_experience_id: out.learning_experience_id || null };
  }
  if (row.stage !== 'EVALUATED') {
    return { ok: false, transitioned: false, experiment_id: row.id, stage: row.stage, status: 'EVALUATED_STAGE_REQUIRED' };
  }

  const out = safeParseJson(row.outcome_json, {});
  const corr = correlationId || row.correlation_id || createCorrelationId('OMG-SCI-LRN');
  const verdict = String(row.verdict || 'INCONCLUSIVE');
  const lessonAr = verdict === 'SUPPORTED'
    ? `تجربة ${row.id} (${row.channel_id}) أظهرت تحسناً مقاساً بعد نافذة نضج >= 72 ساعة (${out.lift_pct ?? 'N/A'}% على عينة baseline=${row.sample_size_baseline}, challenger=${row.sample_size_challenger}) — محفوظة كمرشح CANDIDATE بانتظار بوابة الترقية.`
    : `تجربة ${row.id} (${row.channel_id}) انتهت بحكم ${verdict} (${row.uncertainty_ar || 'لا يوجد تفوق سببي مثبت'}) — يُحفظ الفشل/الحياد لمنع تكرار نفس الفرضية بلا دليل جديد.`;

  // Strictly records as CANDIDATE (never bypasses G16/Founder promotion rules!)
  const learnRes = await recordAutonomousLearning(db, {
    channelId: row.channel_id,
    employeeId: row.evaluator_agent_id || 'AGT-11',
    problemContextAr: `نتيجة تجربة علمية مسجلة مسبقاً (${row.id}): ${String(row.question_ar || '').slice(0, 180)}`,
    lessonAr,
    evidenceIds: [row.id, ...(Array.isArray(out.episode_ids) ? out.episode_ids.slice(0, 6) : [])],
    confidence: verdict === 'SUPPORTED' ? 0.72 : 0.65,
    limitationsAr: row.limitations_ar || 'مرشح تعلّم علمي يحتاج ترقية معتمدة قبل التعميم.',
    correlationId: corr,
  }).catch(() => ({ ok: false, experience_id: null }));

  const ts = nowIso || cairoNow().iso;
  const mergedOut = {
    ...out,
    learning_experience_id: learnRes?.experience_id || null,
    learning_status: learnRes?.ok ? 'CANDIDATE_RECORDED_PENDING_PROMOTION' : 'LEARNING_RECORD_SKIPPED',
    learning_recorded_at: ts,
  };

  await db.prepare(
    `UPDATE omega_scientific_experiments SET stage = 'LEARNING', outcome_json = ?, updated_at = ? WHERE id = ? AND stage = 'EVALUATED'`
  ).bind(JSON.stringify(mergedOut), ts, row.id).run();

  await writeOmegaAuditLog(db, {
    actor: 'artificial_scientist_lifecycle',
    action: 'SCIENTIFIC_EXPERIMENT_LEARNING_RECORDED',
    channelId: row.channel_id,
    correlationId: corr,
    outcome: 'LEARNING',
    detail: { experiment_id: row.id, verdict, learning_experience_id: mergedOut.learning_experience_id, promotion_gate_preserved: true },
  }).catch(() => {});

  return {
    ok: true,
    transitioned: true,
    experiment_id: row.id,
    from_stage: 'EVALUATED',
    stage: 'LEARNING',
    verdict,
    learning_experience_id: mergedOut.learning_experience_id,
    promotion_gate_preserved: true,
  };
}

export async function advanceOperationalExperimentsLifecycle(db, {
  channelId = 'tamanina_space',
  evaluatorAgentId = 'AGT-11',
  minObservationHours = MIN_MATURE_OBSERVATION_HOURS,
  minSamplesPerArm = MIN_EXPERIMENT_SAMPLES_PER_ARM,
  nowMs = Date.now(),
  correlationId = '',
} = {}) {
  await ensureOmegaPhase4Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) return { ok: false, status: 'BLOCKED_KILL_SWITCH', transitions: [] };

  const safeMinHours = Math.max(MIN_MATURE_OBSERVATION_HOURS, Number(minObservationHours || MIN_MATURE_OBSERVATION_HOURS));
  const safeMinSamples = Math.max(MIN_EXPERIMENT_SAMPLES_PER_ARM, Number(minSamplesPerArm || MIN_EXPERIMENT_SAMPLES_PER_ARM));
  const corr = correlationId || createCorrelationId('OMG-SCI-ADV');
  const nowIsoStr = new Date(nowMs).toISOString();

  const rowsRes = await db.prepare(
    `SELECT * FROM omega_scientific_experiments
      WHERE channel_id = ? AND stage IN ('PREREGISTERED', 'ELIGIBLE', 'EXECUTING', 'MEASURING', 'EVALUATED')
      ORDER BY created_at ASC LIMIT 20`
  ).bind(String(channelId)).all().catch(() => ({ results: [] }));
  const experiments = rowsRes?.results || [];
  const transitions = [];

  for (const row of experiments) {
    let stage = row.stage;

    // 1) PREREGISTERED -> ELIGIBLE
    if (stage === 'PREREGISTERED') {
      const promo = await promotePreregisteredExperimentToEligible(db, {
        experimentId: row.id,
        channelId,
        correlationId: corr,
        nowIso: nowIsoStr,
      }).catch((e) => ({ ok: false, error: e.message }));
      if (promo?.transitioned) {
        stage = 'ELIGIBLE';
        transitions.push({ experiment_id: row.id, from: 'PREREGISTERED', to: 'ELIGIBLE' });
      }
      continue;
    }

    // 2) EXECUTING -> MEASURING (once assigned episodes reach verified YouTube publication)
    if (stage === 'EXECUTING' || stage === 'MEASURING') {
      const assignRes = await db.prepare(
        `SELECT a.id AS assignment_id, a.episode_id, a.arm, a.published_at AS assign_published_at,
                e.publish_status, e.youtube_video_id, e.views_count, e.avg_pct_viewed, e.ctr_percent, e.updated_at, e.created_at
           FROM omega_experiment_assignments a
           LEFT JOIN creator_episodes e ON e.id = a.episode_id AND e.channel_id = a.channel_id
          WHERE a.experiment_id = ?`
      ).bind(row.id).all().catch(() => ({ results: [] }));
      const assignments = assignRes?.results || [];

      const publishedAssignments = [];
      for (const a of assignments) {
        const isPublished = a.publish_status === 'published_youtube_verified' || Boolean(a.youtube_video_id);
        if (isPublished) {
          const pubTs = a.assign_published_at || a.updated_at || a.created_at || nowIsoStr;
          if (!a.assign_published_at) {
            await db.prepare(
              `UPDATE omega_experiment_assignments SET published_at = ?, status = 'PUBLISHED' WHERE id = ?`
            ).bind(pubTs, a.assignment_id).run().catch(() => {});
          }
          publishedAssignments.push({ ...a, effective_published_at: pubTs });
        }
      }

      if (stage === 'EXECUTING' && publishedAssignments.length > 0) {
        await db.prepare(
          `UPDATE omega_scientific_experiments SET stage = 'MEASURING', updated_at = ? WHERE id = ? AND stage = 'EXECUTING'`
        ).bind(nowIsoStr, row.id).run();
        stage = 'MEASURING';
        transitions.push({
          experiment_id: row.id,
          from: 'EXECUTING',
          to: 'MEASURING',
          published_assignments: publishedAssignments.length,
        });
      }

      // 3) MEASURING -> EVALUATED (STRICT anti-noise >= 72h maturity + >= 3 samples/arm + independent evaluator!)
      if (stage === 'MEASURING') {
        const criteria = safeParseJson(row.success_criteria_json, {});
        const metricField = criteria.metric_name === 'ctr_percent'
          ? 'ctr_percent'
          : criteria.metric_name === 'views_count'
            ? 'views_count'
            : 'avg_pct_viewed';

        const matureBaseline = [];
        const matureChallenger = [];
        const episodeIds = [];
        let immatureEarlyNoiseCount = 0;

        for (const pa of publishedAssignments) {
          const rawVal = pa[metricField];
          const numVal = (rawVal === null || rawVal === undefined || rawVal === '') ? NaN : Number(rawVal);
          const pubMs = Date.parse(String(pa.effective_published_at || ''));
          const ageHours = Number.isFinite(pubMs) ? (nowMs - pubMs) / 3600000 : 0;

          if (!Number.isFinite(numVal)) continue;
          if (ageHours < safeMinHours) {
            immatureEarlyNoiseCount += 1;
            continue;
          }

          episodeIds.push(pa.episode_id);
          await db.prepare(
            `UPDATE omega_experiment_assignments SET measured_value = ?, measured_at = ?, status = 'MEASURED' WHERE id = ?`
          ).bind(numVal, nowIsoStr, pa.assignment_id).run().catch(() => {});
          if (pa.arm === 'BASELINE') matureBaseline.push(numVal);
          else if (pa.arm === 'CHALLENGER') matureChallenger.push(numVal);
        }

        if (matureBaseline.length < safeMinSamples || matureChallenger.length < safeMinSamples) {
          transitions.push({
            experiment_id: row.id,
            from: 'MEASURING',
            to: 'MEASURING',
            status: 'MEASURING_AWAITING_MATURE_WINDOW',
            mature_baseline_n: matureBaseline.length,
            mature_challenger_n: matureChallenger.length,
            immature_early_noise_count: immatureEarlyNoiseCount,
            min_observation_hours: safeMinHours,
            min_samples_per_arm: safeMinSamples,
          });
          continue;
        }

        // Independent evaluator enforcement
        const effectiveEvaluator = evaluatorAgentId === row.proposer_agent_id
          ? (row.proposer_agent_id === 'AGT-11' ? 'AGT-14' : 'AGT-11')
          : evaluatorAgentId;
        if (effectiveEvaluator === row.proposer_agent_id) {
          throw new Error('INDEPENDENT_EVALUATOR_REQUIRED');
        }

        // Retrospective manipulation guard
        const recomputedHash = await sha256Hex(`${row.question_ar}|${row.hypothesis_ar}|${row.baseline_spec_json}|${row.challenger_spec_json}|${row.success_criteria_json}`);
        if (recomputedHash !== row.preregistration_hash) {
          throw new Error('RETROSPECTIVE_MANIPULATION_DETECTED: hypothesis or success criteria altered after preregistration');
        }

        const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
        const baseMean = mean(matureBaseline);
        const chalMean = mean(matureChallenger);
        const liftAbs = Number((chalMean - baseMean).toFixed(4));
        const liftPct = baseMean > 0 ? Number(((liftAbs / baseMean) * 100).toFixed(2)) : null;
        const minLiftPct = Number(criteria.min_lift_pct ?? criteria.min_delta ?? 5.0);

        const verdict = (liftPct !== null && liftPct >= minLiftPct)
          ? 'SUPPORTED'
          : (liftAbs < 0 || (liftPct !== null && liftPct < minLiftPct))
            ? 'REJECTED'
            : 'INCONCLUSIVE';

        const uncertaintyAr = verdict === 'SUPPORTED'
          ? `مدعوم بعد نافذة نضج >= ${safeMinHours} ساعة (تحسن +${liftPct}% على عينة ناضجة baseline=${matureBaseline.length} مقابل challenger=${matureChallenger.length}).`
          : `لم يحقق المتحدي العتبة المسجلة مسبقاً بعد نافذة ${safeMinHours} ساعة (${liftPct ?? 'N/A'}% مقابل ${minLiftPct}%).`;
        const limitationsAr = `تقييم مستقل بواسطة ${effectiveEvaluator} على مقياس ${metricField} بعد استبعاد أي ضوضاء مبكرة (< ${safeMinHours} ساعة).`;

        const outcomeDoc = {
          metric_name: metricField,
          baseline_mean: Number(baseMean.toFixed(4)),
          challenger_mean: Number(chalMean.toFixed(4)),
          lift_abs: liftAbs,
          lift_pct: liftPct,
          mature_baseline_n: matureBaseline.length,
          mature_challenger_n: matureChallenger.length,
          min_observation_hours: safeMinHours,
          episode_ids: episodeIds,
          independent_evaluator: effectiveEvaluator,
        };

        await db.prepare(
          `UPDATE omega_scientific_experiments
              SET evaluator_agent_id = ?, stage = 'EVALUATED',
                  sample_size_baseline = ?, sample_size_challenger = ?,
                  outcome_json = ?, outcome_recorded_at = ?, verdict = ?,
                  uncertainty_ar = ?, limitations_ar = ?, updated_at = ?
            WHERE id = ? AND stage = 'MEASURING'`
        ).bind(
          effectiveEvaluator, matureBaseline.length, matureChallenger.length,
          JSON.stringify(outcomeDoc), nowIsoStr, verdict, uncertaintyAr, limitationsAr, nowIsoStr, row.id,
        ).run();

        stage = 'EVALUATED';
        transitions.push({
          experiment_id: row.id,
          from: 'MEASURING',
          to: 'EVALUATED',
          verdict,
          evaluator_agent_id: effectiveEvaluator,
          lift_pct: liftPct,
        });
      }
    }

    // 4) EVALUATED -> LEARNING
    if (stage === 'EVALUATED') {
      const lrn = await recordExperimentLearningTransition(db, {
        experimentId: row.id,
        channelId,
        correlationId: corr,
        nowIso: nowIsoStr,
      }).catch(() => null);
      if (lrn?.transitioned) {
        transitions.push({
          experiment_id: row.id,
          from: 'EVALUATED',
          to: 'LEARNING',
          learning_experience_id: lrn.learning_experience_id,
        });
      }
    }
  }

  return {
    ok: true,
    channel_id: channelId,
    scanned_count: experiments.length,
    transitions,
    min_observation_hours: safeMinHours,
    min_samples_per_arm: safeMinSamples,
    correlation_id: corr,
  };
}
