/**
 * P2Media Clean Architecture — Scientific Experiments, Bandits & Operational Lifecycle Use Cases
 * ===============================================================================================
 */

import {
  cairoNow,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  recordAutonomousLearning,
} from '../../_omega-synapse-layer.js';
import {
  MIN_EXPERIMENT_SAMPLES_PER_ARM,
  MIN_BANDIT_SAMPLES_PER_ARM,
  MIN_MATURE_OBSERVATION_HOURS,
  SCIENTIFIC_EXPERIMENT_STAGES,
  OFFICIAL_METRIC_KEYS,
  VALID_AGENT_IDS,
  sha256Hex,
  nullableMetric,
  normalizeOfficialYouTubeMetrics,
  safeParseJson,
} from "../../_domain/science/artificial-scientist-policies.js";
import {
  ensureOmegaPhase4Tables,
  recordImmutablePrediction,
  evaluatePredictionOutcome,
} from "../../_infrastructure/d1/artificial-scientist-repository.js";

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


