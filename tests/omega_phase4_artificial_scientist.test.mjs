import test from 'node:test';
import assert from 'node:assert/strict';

import {
  attemptMutatePrediction,
  computeEmployeeCalibration,
  ensureOmegaPhase4Tables,
  evaluateBanditVsSimplerBaseline,
  evaluatePredictionOutcome,
  evaluateScientificExperimentIndependently,
  generateSyntheticPreliminaryHypothesis,
  MIN_BANDIT_SAMPLES_PER_ARM,
  MIN_CALIBRATION_SAMPLES_FOR_RANKING,
  normalizeOfficialYouTubeMetrics,
  preregisterScientificExperiment,
  recordImmutablePrediction,
  upsertChannelWorldModel,
} from '../functions/_omega-artificial-scientist.js';

function createPhase4MockD1() {
  const state = {
    control: null,
    worldModels: [],
    predictions: [],
    experiments: [],
    synthetic: [],
  };
  function prepare(sql) {
    const q = String(sql || '').replace(/\s+/g, ' ').trim();
    return {
      _args: [],
      bind(...args) { this._args = args; return this; },
      async run() {
        const a = this._args;
        if (/^CREATE (TABLE|INDEX)/i.test(q)) return { success: true };
        if (q.startsWith('INSERT OR IGNORE INTO omega_control_state')) {
          if (!state.control) {
            state.control = { id: 'global', omega_enabled: 0, kill_switch_active: 0, kill_epoch: 0, kill_reason: '', killed_by: '', killed_at: null, global_llm_daily_cap: a[0], per_channel_llm_daily_cap: a[1], updated_at: a[2] };
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_channel_world_models')) {
          state.worldModels.push({ id: a[0], channel_id: a[1], model_version: a[2], metrics_json: a[3], model_json: a[4], evidence_ids_json: a[5], platform_retention_expires_at: a[6] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_predictions')) {
          state.predictions.push({
            id: a[0], experiment_id: a[1], channel_id: a[2], agent_id: a[3], domain_key: a[4],
            prediction_version: a[5], metric_name: a[6], predicted_value: a[7],
            uncertainty_low: a[8], uncertainty_high: a[9], rationale_ar: a[10],
            immutable_hash: a[11], created_at: a[12], evaluated_at: null, actual_value: null, abs_error: null, within_interval: null,
          });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_predictions SET evaluated_at = ?')) {
          const row = state.predictions.find((p) => p.id === a[4]);
          if (row) { row.evaluated_at = a[0]; row.actual_value = a[1]; row.abs_error = a[2]; row.within_interval = a[3]; }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_scientific_experiments')) {
          state.experiments.push({
            id: a[0], channel_id: a[1], proposer_agent_id: a[2], evaluator_agent_id: null,
            experiment_fingerprint: a[3], evidence_mode: a[4], stage: 'PREREGISTERED',
            question_ar: a[5], hypothesis_ar: a[6], baseline_spec_json: a[7], challenger_spec_json: a[8],
            success_criteria_json: a[9], preregistration_hash: a[10], preregistered_at: a[11],
            sample_size_baseline: 0, sample_size_challenger: 0, confounders_json: a[12],
            resource_cost_json: a[13], outcome_json: null, outcome_recorded_at: null, verdict: null,
            uncertainty_ar: '', limitations_ar: '', actual_live_improvement_claimed: 0, new_evidence_ids_json: a[14],
          });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_scientific_experiments SET evaluator_agent_id = ?')) {
          const row = state.experiments.find((e) => e.id === a[10]);
          if (row) {
            row.evaluator_agent_id = a[0]; row.stage = 'CONCLUDED';
            row.sample_size_baseline = a[1]; row.sample_size_challenger = a[2];
            row.outcome_json = a[3]; row.outcome_recorded_at = a[4]; row.verdict = a[5];
            row.uncertainty_ar = a[6]; row.limitations_ar = a[7]; row.actual_live_improvement_claimed = a[8];
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_synthetic_hypotheses')) {
          state.synthetic.push({ id: a[0], channel_id: a[1], is_simulated: 1, real_audience_evidence: 0 });
          return { success: true };
        }
        return { success: true };
      },
      async first() {
        const a = this._args;
        if (q.includes("FROM omega_control_state WHERE id = 'global'")) return state.control;
        if (q.includes('MAX(model_version) AS max_v FROM omega_channel_world_models')) {
          const ms = state.worldModels.filter((m) => m.channel_id === a[0]);
          return { max_v: ms.length ? Math.max(...ms.map((x) => x.model_version)) : null };
        }
        if (q.includes('MAX(prediction_version) AS max_v FROM omega_predictions')) {
          const ps = state.predictions.filter((p) => p.experiment_id === a[0] && p.agent_id === a[1]);
          return { max_v: ps.length ? Math.max(...ps.map((x) => x.prediction_version)) : null };
        }
        if (q.includes('FROM omega_predictions WHERE id = ?')) return state.predictions.find((p) => p.id === a[0]) || null;
        if (q.includes('FROM omega_scientific_experiments WHERE channel_id = ? AND experiment_fingerprint = ?')) {
          return state.experiments.find((e) => e.channel_id === a[0] && e.experiment_fingerprint === a[1] && e.verdict === 'REJECTED') || null;
        }
        if (q.includes('FROM omega_scientific_experiments WHERE id = ?')) return state.experiments.find((e) => e.id === a[0]) || null;
        return null;
      },
      async all() {
        const a = this._args;
        if (q.includes('FROM omega_predictions WHERE agent_id = ? AND domain_key = ?')) {
          return { results: state.predictions.filter((p) => p.agent_id === a[0] && p.domain_key === a[1] && p.evaluated_at !== null) };
        }
        if (q.includes('FROM omega_predictions WHERE agent_id = ? AND evaluated_at IS NOT NULL')) {
          return { results: state.predictions.filter((p) => p.agent_id === a[0] && p.evaluated_at !== null) };
        }
        return { results: [] };
      },
    };
  }
  return { prepare, _state: state };
}

test('OMEGA Phase 4 Gate #1: Channel World Model preserves official metric definitions, keeps missing analytics null & enforces 30d retention', async () => {
  const db = createPhase4MockD1();
  await ensureOmegaPhase4Tables(db);

  assert.throws(() => normalizeOfficialYouTubeMetrics({ conflate_views_as_engaged: true }), /OMEGA_METRIC_CONFLATION_FORBIDDEN/);

  const wm = await upsertChannelWorldModel(db, {
    channelId: 'tamanina_space',
    officialMetrics: {
      shorts_views: 10467,
      engaged_views: null,
      thumbnail_impressions_ctr_pct: null,
      avg_pct_viewed: 51.1,
      stayed_to_watch_pct: null,
      subscribers_gained: 41,
      watch_hours: 68.37,
    },
    audienceInterests: ['التأمل الكوني', 'السكينة في الصلاة'],
    successfulFormats: ['cosmic_reflection_short'],
    unsuccessfulFormats: ['generic_unverified_quote'],
    uncertainAssumptions: ['هل التوقيت الفجري يتفوق على المسائي؟ يحتاج تجربة حية لاحقاً'],
    evidenceIds: ['YT-V2-2026-12-10'],
    retentionDays: 90, // MUST be clamped to <= 30 days Google API retention policy!
    nowMs: Date.parse('2026-12-10T08:00:00Z'),
  });
  assert.equal(wm.ok, true);
  assert.equal(wm.metrics.engaged_views, null, 'Unavailable engaged_views MUST remain null, NEVER 0!');
  assert.equal(wm.metrics.thumbnail_impressions_ctr_pct, null, 'Unavailable CTR MUST remain null, NEVER 0!');
  assert.equal(wm.metrics.stayed_to_watch_pct, null);
  assert.equal(wm.metrics.avg_pct_viewed, 51.1);
  // Retention strictly <= 30 days
  const deltaDays = (Date.parse(wm.platform_retention_expires_at) - Date.parse('2026-12-10T08:00:00Z')) / 86400000;
  assert.ok(deltaDays <= 30.01);
});

test('OMEGA Phase 4 Gate #2: Prediction Arena enforces immutability, blocks outcome leakage & refuses employee ranking under small sample (< 5)', async () => {
  const db = createPhase4MockD1();
  await ensureOmegaPhase4Tables(db);

  // Retrospective mutation strictly forbidden
  await assert.rejects(() => attemptMutatePrediction(), /PREDICTION_IMMUTABLE/);

  // Outcome leakage (prediction timestamp >= outcome timestamp) strictly blocked
  await assert.rejects(
    () => recordImmutablePrediction(db, {
      experimentId: 'EXP-1', channelId: 'tamanina_space', agentId: 'AGT-03',
      predictedValue: 60, uncertaintyLow: 52, uncertaintyHigh: 68,
      predictedAtIso: '2026-12-10T12:00:00Z', outcomeRecordedAtIso: '2026-12-10T11:00:00Z',
    }),
    /OUTCOME_LEAKAGE_DETECTED/,
  );

  // Record & evaluate 3 predictions (< MIN_CALIBRATION_SAMPLES_FOR_RANKING=5) -> MUST NOT rank employee!
  for (let i = 0; i < 3; i += 1) {
    const p = await recordImmutablePrediction(db, {
      experimentId: `EXP-${i}`, channelId: 'tamanina_space', agentId: 'AGT-03', domainKey: 'retention',
      predictedValue: 58, uncertaintyLow: 50, uncertaintyHigh: 66,
      predictedAtIso: '2026-12-10T08:00:00Z',
    });
    const ev = await evaluatePredictionOutcome(db, { predictionId: p.id, actualValue: 61, evaluatedAtIso: '2026-12-11T08:00:00Z' });
    assert.equal(ev.abs_error, 3);
    assert.equal(ev.within_interval, true);
  }
  const smallCal = await computeEmployeeCalibration(db, { agentId: 'AGT-03', domainKey: 'retention' });
  assert.equal(smallCal.ranking_eligible, false);
  assert.equal(smallCal.ranking_status, 'INSUFFICIENT_SAMPLE_NO_RANKING');

  // Add 2 more (total = 5) -> now calibration ranking eligible!
  for (let i = 3; i < MIN_CALIBRATION_SAMPLES_FOR_RANKING; i += 1) {
    const p = await recordImmutablePrediction(db, {
      experimentId: `EXP-${i}`, channelId: 'tamanina_space', agentId: 'AGT-03', domainKey: 'retention',
      predictedValue: 55, uncertaintyLow: 48, uncertaintyHigh: 62,
      predictedAtIso: '2026-12-10T08:00:00Z',
    });
    await evaluatePredictionOutcome(db, { predictionId: p.id, actualValue: 56, evaluatedAtIso: '2026-12-11T08:00:00Z' });
  }
  const readyCal = await computeEmployeeCalibration(db, { agentId: 'AGT-03', domainKey: 'retention' });
  assert.equal(readyCal.ranking_eligible, true);
  assert.equal(readyCal.interval_calibration_rate, 1);
});

test('OMEGA Phase 4 Gate #3: Scientific Experiment Lifecycle + ALL 6 Learning Integrity Guards (single-video INCONCLUSIVE, cherry-picking, reward hacking, retrospective tamper, repeated failure lock, no live claim from replay)', async () => {
  const db = createPhase4MockD1();
  const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' };

  // 1) Single-video challenger (n=1) MUST conclude INCONCLUSIVE (never infer causality from 1 video!)
  const e1 = await preregisterScientificExperiment(db, {
    env, channelId: 'tamanina_space', proposerAgentId: 'AGT-03', evidenceMode: 'HISTORICAL_REPLAY',
    questionAr: 'هل التأمل الكوني يرفع الاحتفاظ؟', hypothesisAr: 'يرفع الاحتفاظ +10%',
    baselineSpec: { style: 'general' }, challengerSpec: { style: 'cosmic' }, successCriteria: { min_lift_pct: 10 },
  });
  const res1 = await evaluateScientificExperimentIndependently(db, {
    experimentId: e1.experiment_id, evaluatorAgentId: 'AGT-11',
    baselineSamples: [48, 50, 52, 51], challengerSamples: [77], // n=1!
  });
  assert.equal(res1.verdict, 'INCONCLUSIVE');
  assert.equal(res1.actual_live_audience_improvement_claimed, false);

  // 2) Self-evaluation blocked + Cherry-picking blocked + Fabricated live claim from replay blocked!
  await assert.rejects(
    () => evaluateScientificExperimentIndependently(db, { experimentId: e1.experiment_id, evaluatorAgentId: 'AGT-03', baselineSamples: [50, 51, 52], challengerSamples: [60, 61, 62] }),
    /INDEPENDENT_EVALUATOR_REQUIRED/,
  );
  await assert.rejects(
    () => evaluateScientificExperimentIndependently(db, { experimentId: e1.experiment_id, evaluatorAgentId: 'AGT-11', baselineSamples: [50, 51, 52], challengerSamples: [77, 75, 76], totalChallengerCohort: 5 }),
    /CHERRY_PICKING_DETECTED/,
  );
  await assert.rejects(
    () => evaluateScientificExperimentIndependently(db, { experimentId: e1.experiment_id, evaluatorAgentId: 'AGT-11', baselineSamples: [50, 51, 52], challengerSamples: [70, 71, 72], claimLiveAudienceImprovement: true }),
    /FABRICATED_LIVE_IMPROVEMENT_BLOCKED/,
  );

  // 3) Reward Hacking detected & REJECTED (retained permanently!) -> repeating same failed experiment without new evidence is BLOCKED!
  const eFail = await preregisterScientificExperiment(db, {
    env, channelId: 'tamanina_space', proposerAgentId: 'AGT-08', evidenceMode: 'HISTORICAL_REPLAY',
    questionAr: 'هل العنوان الصادم المبالغ فيه يرفع النقر؟', hypothesisAr: 'يرفع النقر بدون خسارة احتفاظ',
    baselineSpec: { hook: 'calm' }, challengerSpec: { hook: 'clickbait' }, successCriteria: { min_lift_pct: 10 },
  });
  const hackRes = await evaluateScientificExperimentIndependently(db, {
    experimentId: eFail.experiment_id, evaluatorAgentId: 'AGT-11',
    baselineSamples: [40, 42, 41], challengerSamples: [60, 62, 61], secondarySafetyDelta: -22,
  });
  assert.equal(hackRes.verdict, 'REJECTED');

  const repeatNoEvidence = await preregisterScientificExperiment(db, {
    env, channelId: 'tamanina_space', proposerAgentId: 'AGT-08', evidenceMode: 'HISTORICAL_REPLAY',
    questionAr: 'هل العنوان الصادم المبالغ فيه يرفع النقر؟', hypothesisAr: 'محاولة مكررة بدون أدلة جديدة',
    baselineSpec: { hook: 'calm' }, challengerSpec: { hook: 'clickbait' }, successCriteria: { min_lift_pct: 10 },
    newEvidenceIds: [],
  });
  assert.equal(repeatNoEvidence.ok, false);
  assert.equal(repeatNoEvidence.status, 'REPEATED_FAILED_EXPERIMENT_NO_NEW_EVIDENCE');

  // 4) Retrospective hypothesis tampering detected via SHA-256 preregistration_hash!
  const eTamper = await preregisterScientificExperiment(db, {
    env, channelId: 'tamanina_space', proposerAgentId: 'AGT-03', evidenceMode: 'OFFLINE_VALIDATION',
    questionAr: 'سؤال ثابت', hypothesisAr: 'فرضية أصلية', baselineSpec: {}, challengerSpec: { a: 1 }, successCriteria: { min_lift_pct: 15 },
  });
  db._state.experiments.find((x) => x.id === eTamper.experiment_id).hypothesis_ar = 'فرضية معدّلة بعد النتيجة!';
  await assert.rejects(
    () => evaluateScientificExperimentIndependently(db, { experimentId: eTamper.experiment_id, evaluatorAgentId: 'AGT-11', baselineSamples: [50, 51, 52], challengerSamples: [60, 61, 62] }),
    /RETROSPECTIVE_MANIPULATION_DETECTED/,
  );

  // 5) Synthetic hypothesis CANNOT be passed as real audience evidence!
  const syn = await generateSyntheticPreliminaryHypothesis(db, { channelId: 'tamanina_space', hypothesisAr: 'فرضية محاكاة أولية' });
  assert.equal(syn.is_simulated, true);
  assert.equal(syn.real_audience_evidence, false);
  await assert.rejects(
    () => preregisterScientificExperiment(db, {
      env, channelId: 'tamanina_space', evidenceMode: 'HISTORICAL_REPLAY',
      questionAr: 'سؤال', hypothesisAr: 'فرضية', newEvidenceIds: [syn.id],
    }),
    /SYNTHETIC_EVIDENCE_FORBIDDEN_AS_REAL/,
  );
});

test('OMEGA Phase 4 Gate #4: Adaptive Bandit refuses deployment on small samples (< 10/arm) and adapts on non-stationary delayed-reward data', () => {
  const small = evaluateBanditVsSimplerBaseline({
    armHistories: { armA: [{ reward: 0.7 }, { reward: 0.6 }], armB: [{ reward: 0.5 }, { reward: 0.55 }] },
  });
  assert.equal(small.eligible_for_bandit, false);
  assert.equal(small.decision, 'RETAIN_SIMPLER_BASELINE_INSUFFICIENT_DATA');

  const fullA = Array.from({ length: MIN_BANDIT_SAMPLES_PER_ARM }, (_, i) => ({ reward: i < 5 ? 0.75 : 0.35 }));
  const fullB = Array.from({ length: MIN_BANDIT_SAMPLES_PER_ARM }, (_, i) => ({ reward: i < 5 ? 0.40 : 0.78 }));
  fullB.push({ reward: null, delayed_pending: true });
  const adapted = evaluateBanditVsSimplerBaseline({ armHistories: { armA: fullA, armB: fullB }, discountGamma: 0.8 });
  assert.equal(adapted.eligible_for_bandit, true);
  assert.equal(adapted.recommended_arm, 'armB');
  assert.equal(adapted.total_delayed_pending, 1);
});

test('research refuses a claimed live outcome from raw arrays, invalid timestamps, and coerced numbers', async () => {
  const db = createPhase4MockD1();
  await assert.rejects(() => recordImmutablePrediction(db, {
    experimentId: 'any', channelId: 'tamanina_space', agentId: 'AGT-03',
    predictedValue: null, uncertaintyLow: 0, uncertaintyHigh: 1,
  }), /OMEGA_INVALID_PREDICTION_INTERVAL/);
  const live = await preregisterScientificExperiment(db, {
    env: { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' },
    channelId: 'tamanina_space', evidenceMode: 'FOUNDER_APPROVED_LIVE', founderApprovedLive: true,
    questionAr: 'Fixture live comparison', hypothesisAr: 'Fixture positive hypothesis',
    preregisteredAtIso: '2026-12-10T08:00:00Z',
  });
  const args = { experimentId: live.experiment_id, baselineSamples: [10, 11, 12], challengerSamples: [80, 81, 82] };
  await assert.rejects(() => evaluateScientificExperimentIndependently(db, { ...args, outcomeRecordedAtIso: 'not-a-time' }), /OMEGA_INVALID_EXPERIMENT_TIMESTAMP/);
  const result = await evaluateScientificExperimentIndependently(db, { ...args, outcomeRecordedAtIso: '2026-12-10T09:00:00Z' });
  assert.equal(result.code, 'VERIFIED_LIVE_OUTCOME_COLLECTOR_REQUIRED');
  assert.equal(result.ok, false);
});
