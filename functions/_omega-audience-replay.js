// Phase 4: source-backed historical replay. It neither runs a live experiment
// nor turns observational differences into evidence of causation or learning.
import { cairoNow } from './_creator-core.js';
import { getOmegaControlState, isOmegaFeatureEnabled } from './_omega-foundation.js';
import { MIN_EXPERIMENT_SAMPLES_PER_ARM, preregisterScientificExperiment } from './_omega-artificial-scientist.js';

import { OFFICIAL_SHORTS_WINDOW_SOURCE as SOURCE } from './_audience-intelligence.js';
const METRICS = Object.freeze({ shorts_views: 'views', engaged_views: 'engaged_views', avg_pct_viewed: 'avg_pct_viewed' });
const REVISION = 'official_rolling_28d_v1';
const ID = /^[A-Za-z0-9_-]{11}$/;
const SNAPSHOT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

const stop = (code, http = 409) => ({ ok: false, code, http, shadow_mode: true, live_improvement_verified: false });
const mean = (values) => values.reduce((total, value) => total + value / values.length, 0);
function validCohort(ids) {
  return Array.isArray(ids) && ids.length >= MIN_EXPERIMENT_SAMPLES_PER_ARM && ids.length <= 30
    && ids.every((id) => typeof id === 'string' && ID.test(id)) && new Set(ids).size === ids.length;
}
function validPlan(plan, now) {
  return Object.hasOwn(METRICS, plan.metric) && typeof plan.snapshot === 'string' && SNAPSHOT.test(plan.snapshot)
    && plan.snapshot >= cairoNow(new Date(now.getTime() - 27 * 864e5)).iso && plan.snapshot <= cairoNow(now).iso
    && validCohort(plan.baseline) && validCohort(plan.challenger) && !plan.baseline.some((id) => plan.challenger.includes(id))
    && Number.isFinite(plan.threshold) && plan.threshold >= 0 && plan.threshold <= 1000;
}
async function scope(db, env, channelId) {
  const control = await getOmegaControlState(db);
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EXPERIMENT_REGISTRY', { killSwitchActive: control.kill_switch_active })) {
    return stop('EXPERIMENT_REGISTRY_DISABLED', 403);
  }
  const channel = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!channel || channelId === 'zozo_crew' || channel.auto_pilot_enabled !== 1) return stop('CHANNEL_UNAVAILABLE_OR_PAUSED', 403);
  return null;
}

export async function runStoredAudienceReplay(db, env, body, now = new Date()) {
  const channelId = typeof body.channel_id === 'string' ? body.channel_id : '';
  if (!/^[A-Za-z0-9_-]{1,65}$/.test(channelId)) return stop('EXPLICIT_CHANNEL_REQUIRED', 400);
  const blocked = await scope(db, env, channelId);
  if (blocked) return blocked;
  if (body.action === 'preregister_audience_replay') {
    const allowed = new Set(['action', 'channel_id', 'baseline_video_ids', 'challenger_video_ids', 'metric',
      'snapshot_cairo_local', 'min_lift_pct', 'question_ar', 'hypothesis_ar']);
    if (Object.keys(body).some((key) => !allowed.has(key))) return stop('REPLAY_PLAN_FIELDS_ONLY', 400);
    const plan = { baseline: body.baseline_video_ids, challenger: body.challenger_video_ids, metric: body.metric,
      snapshot: body.snapshot_cairo_local, threshold: body.min_lift_pct };
    if (!validPlan(plan, now) || ![body.question_ar, body.hypothesis_ar].every((v) =>
      typeof v === 'string' && v.trim().length > 0 && v.length <= 500)) return stop('INVALID_REPLAY_PLAN', 400);
    const result = await preregisterScientificExperiment(db, {
      env, channelId, evidenceMode: 'HISTORICAL_REPLAY', proposerAgentId: 'FOUNDER_SELECTED_PROTOCOL',
      questionAr: body.question_ar.trim(), hypothesisAr: body.hypothesis_ar.trim(),
      baselineSpec: { replay_revision: REVISION, video_ids: [...plan.baseline].sort() },
      challengerSpec: { replay_revision: REVISION, video_ids: [...plan.challenger].sort() },
      successCriteria: { metric: plan.metric, snapshot: plan.snapshot, min_lift_pct: plan.threshold },
      preregisteredAtIso: now.toISOString(),
    });
    return { ...result, http: result.stage === 'PREREGISTERED' ? 201 : 409, live_improvement_verified: false };
  }
  if (Object.keys(body).some((key) => !['action', 'channel_id', 'experiment_id'].includes(key))) {
    return stop('CALLER_OUTCOMES_FORBIDDEN', 400);
  }
  const id = typeof body.experiment_id === 'string' && body.experiment_id;
  if (!id || !/^OMG-SCI-[A-Za-z0-9_-]{1,64}$/.test(id)) return stop('INVALID_EXPERIMENT_ID', 400);
  // Avoid bootstrapping or mutating science tables through the evaluation path.
  const experiment = await db.prepare(`SELECT * FROM omega_scientific_experiments
    WHERE id = ? AND channel_id = ? AND evidence_mode = 'HISTORICAL_REPLAY' AND stage = 'PREREGISTERED'`).bind(id, channelId).first();
  if (!experiment || experiment.proposer_agent_id !== 'FOUNDER_SELECTED_PROTOCOL') return stop('REPLAY_PLAN_NOT_FOUND', 404);
  const { question_ar: q, hypothesis_ar: h, baseline_spec_json: base, challenger_spec_json: challenger,
    success_criteria_json: criteria } = experiment;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${q}|${h}|${base}|${challenger}|${criteria}`));
  const commitment = [...new Uint8Array(digest)].map((n) => n.toString(16).padStart(2, '0')).join('').slice(0, 40);
  if (commitment !== experiment.preregistration_hash) return stop('REPLAY_PLAN_ALTERED');
  const a = JSON.parse(base), b = JSON.parse(challenger), c = JSON.parse(criteria);
  const plan = { baseline: a.video_ids, challenger: b.video_ids, metric: c.metric, snapshot: c.snapshot, threshold: c.min_lift_pct };
  if (a.replay_revision !== REVISION || b.replay_revision !== REVISION || !validPlan(plan, now)) return stop('REPLAY_SNAPSHOT_EXPIRED_OR_INVALID');

  const ids = [...plan.baseline, ...plan.challenger];
  const column = METRICS[plan.metric];
  const data = (await db.prepare(`SELECT id, video_id, ${column} AS observed_value FROM yt_shorts_intelligence
    WHERE channel_id = ? AND window_label = 'rolling_28d' AND source = ? AND evaluated_at = ?
      AND video_id IN (${ids.map(() => '?').join(',')})`).bind(channelId, SOURCE, plan.snapshot, ...ids).all()).results;
  if (!Array.isArray(data) || data.length !== ids.length || new Set(data.map((r) => r.video_id)).size !== ids.length
      || data.some((row) => !Number.isFinite(row.observed_value) || row.observed_value < 0)) return stop('COMPLETE_OFFICIAL_COHORT_UNAVAILABLE');
  const outcomes = new Map(data.map((row) => [row.video_id, row]));
  const baseline = mean(plan.baseline.map((key) => outcomes.get(key).observed_value));
  const candidate = mean(plan.challenger.map((key) => outcomes.get(key).observed_value));
  const lift = baseline > 0 ? ((candidate - baseline) / baseline) * 100 : null;
  if (lift !== null && !Number.isFinite(lift)) return stop('UNINTERPRETABLE_REPLAY_OUTCOME');
  // Aggregates are returned, not persisted. Existing source retention remains in effect.
  return { ok: true, http: 200, status: 'OBSERVATIONAL_REPLAY_COMPLETE', experiment_id: id, preregistration_hash: commitment,
    source: SOURCE, window: 'rolling_28d', snapshot_cairo_local: plan.snapshot, metric: plan.metric, baseline_mean: baseline,
    challenger_mean: candidate, baseline_n: plan.baseline.length, challenger_n: plan.challenger.length, lift_pct: lift,
    meets_descriptive_threshold: lift === null ? null : lift >= plan.threshold, baseline_evidence_ids: plan.baseline.map((key) => outcomes.get(key).id),
    challenger_evidence_ids: plan.challenger.map((key) => outcomes.get(key).id), shadow_mode: true,
    randomized: false, causal_effect_verified: false, independent_model_evaluation: false, live_improvement_verified: false };
}
