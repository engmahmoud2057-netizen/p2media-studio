/**
 * P2Media Clean Architecture — FRACTAL Composition, Reinvestment, Stagnation & Growth Use Cases
 * ==============================================================================================
 */

import {
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
  publishOmegaEvent,
  recordOmegaEvidence,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  hashEvidenceText,
  resolveVerifiedLearningEnvironment,
  verifyIndependentExecution,
} from '../../_omega-independent-evidence.js';
import {
  OMEGA_FRACTAL_CONSTANTS,
  FRACTAL_CURRICULUM_DOMAINS,
  CURRICULUM_DOMAIN_SET,
  DISTILLATION_ARTIFACT_KINDS,
  DISTILLATION_KIND_SET,
  VALID_AGENT_IDS,
  AGENT_BY_ID,
  IMMUTABLE_GOVERNANCE_SET,
  nowIso,
  todayKey,
  round4,
  safeJsonParse,
  cosineVec,
  sanitizeSafeReplyText,
  hasPoisonOrCredentials,
  detectCircularSkillDependencies,
  isHistoricalFractalSkill,
} from "../../_domain/learning/fractal-policies.js";
import {
  withFractalLock,
  checkFractalEnabled,
  listVerifiedFractalSkills,
  registerCompositionalSkillNode,
  propagateEvidenceInvalidationCascade,
  detectAndQuarantineStaleSkills,
  rollbackSkillNode,
} from "../../_infrastructure/d1/fractal-skill-repository.js";

export async function proposeAndEvaluateSkillComposition(db, env, {
  channelScope = 'tamanina_space',
  proposerAgentId = 'AGT-04',
  evaluatorAgentId = 'AGT-13',
  componentSkillIds = [],
  hypothesisAr = '',
  capabilitySummaryAr = '',
  newSkillKey = '',
  unseenTaskSetId = '',
  trainingTaskSetIds = [],
  compoundingDepth = 1,
  knownLimitations = [],
  record = null,
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const reject = (code, detail = {}) => ({ ok: false, accepted: false, rejected: true, code, ...detail });
  if (!VALID_AGENT_IDS.has(proposerAgentId) || !VALID_AGENT_IDS.has(evaluatorAgentId)) return reject('INVALID_EMPLOYEE_ID');
  if (proposerAgentId === evaluatorAgentId) return reject('SELF_EVALUATION_FORBIDDEN');
  const compIds = [...new Set(Array.isArray(componentSkillIds) ? componentSkillIds.map(String) : [])];
  if (compIds.length < 2) return reject('MIN_TWO_SKILLS_REQUIRED_FOR_COMPOSITION');
  if (compIds.some(isHistoricalFractalSkill)) return reject('HISTORICAL_COMPONENT_UNVERIFIED');
  if (!Number.isSafeInteger(compoundingDepth) || compoundingDepth < 1 || compoundingDepth > OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH) {
    return reject('COMPOUNDING_RECURSION_BOUND_EXCEEDED');
  }
  if (!String(unseenTaskSetId || '').trim()) return reject('UNSEEN_TASK_SET_REQUIRED');
  if (Array.isArray(trainingTaskSetIds) && trainingTaskSetIds.includes(unseenTaskSetId)) return reject('BENCHMARK_LEAKAGE_FORBIDDEN');
  const poison = hasPoisonOrCredentials([hypothesisAr, capabilitySummaryAr, newSkillKey, ...knownLimitations]);
  if (poison.blocked) return reject(poison.code);

  let result;
  try {
    const placeholders = compIds.map(() => '?').join(', ');
    result = await db.prepare(`SELECT * FROM omega_fractal_skill_nodes WHERE id IN (${placeholders})`).bind(...compIds).all();
  } catch {
    return reject('COMPONENT_LOOKUP_UNAVAILABLE');
  }
  if (result?.success === false || !Array.isArray(result?.results)) return reject('COMPONENT_LOOKUP_UNAVAILABLE');
  const rows = result.results;
  if (rows.length !== compIds.length || !compIds.every(id => rows.some(row => row.id === id))) return reject('COMPONENT_SKILL_NOT_FOUND');
  for (const row of rows) {
    if (row.channel_scope !== channelScope && row.channel_scope !== 'GLOBAL_GENERAL') {
      return reject('UNAUTHORIZED_CROSS_CHANNEL_SKILL_TRANSFER', { skill_id: row.id });
    }
    const hasEvidence = safeJsonParse(row.supporting_evidence_ids_json, []).length > 0;
    if (!['VALIDATED', 'PENDING_INDEPENDENT_EVAL'].includes(row.status)
        && !(row.status === 'CANDIDATE' && hasEvidence && row.node_kind === 'ATOMIC_SKILL')) {
      return reject('INVALID_OR_STALE_COMPONENT_SKILL', { skill_id: row.id, status: row.status });
    }
    const incompatible = new Set(safeJsonParse(row.incompatible_skill_ids_json, []));
    if (rows.some(other => other.id !== row.id && (incompatible.has(other.id) || incompatible.has(other.skill_key)))) {
      return reject('INCOMPATIBLE_SKILLS', { skill_id: row.id });
    }
  }

  // Caller-supplied scores, gate flags and resource deltas are deliberately never
  // read or persisted. Only a cryptographically verified independent execution
  // receipt matching the active runtime environment can settle a composition.
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env);
  if (!expectedEnv || !record?.receipt || !record?.signature) {
    return { ok: false, accepted: false, status: 'BLOCKED', code: 'INDEPENDENT_COMPOSITION_EVIDENCE_REQUIRED',
      evidence_id: null, composed_skill_id: null };
  }
  const cleanKey = String(newSkillKey || '').trim();
  const cleanHypothesis = String(hypothesisAr || '').trim();
  const cleanSummary = String(capabilitySummaryAr || cleanHypothesis).trim();
  const cleanUnseen = String(unseenTaskSetId || '').trim();
  if (!cleanKey || !cleanHypothesis) return reject('COMPOSITION_METADATA_REQUIRED');
  const sortedCompIds = [...compIds].sort();
  const signed = await verifyIndependentExecution(env, record, {
    purpose: 'fractal_composition',
    environment: expectedEnv,
    channel_id: channelScope,
    subject_agent_id: proposerAgentId,
    composition_key: cleanKey,
    unseen_task_set_id: cleanUnseen,
    component_skills_sha256: await hashEvidenceText(sortedCompIds.join('\n')),
    hypothesis_sha256: await hashEvidenceText(cleanHypothesis),
  });
  if (!signed || signed.doc.evaluator_agent_id !== evaluatorAgentId || signed.doc.evaluator_agent_id === proposerAgentId) {
    return reject('INVALID_INDEPENDENT_COMPOSITION_RECEIPT', { evidence_id: null, composed_skill_id: null });
  }
  if (signed.doc.procedure_sha256 && (!capabilitySummaryAr || await hashEvidenceText(cleanSummary) !== signed.doc.procedure_sha256))
    return reject('COMPOSITION_PROCEDURE_MISMATCH');
  const corr = correlationId || createCorrelationId('OMG-FRC-COMP');
  const compId = uid('FRC-CMP');
  const evidenceId = 'FRC-EVAL-' + compId;
  const provenance = JSON.stringify({ receipt: record.receipt, signature: record.signature });
  const provenanceHash = await hashEvidenceText(provenance);
  const now = new Date().toISOString();
  const strongestComponent = typeof signed.doc.strongest_component_score === 'number'
    && Number.isFinite(signed.doc.strongest_component_score)
    ? signed.doc.strongest_component_score
    : null;
  if (round4(signed.after - signed.before) < OMEGA_FRACTAL_CONSTANTS.MIN_COMPOSITION_DELTA
      || (strongestComponent !== null && signed.after <= strongestComponent)) {
    await db.prepare(`INSERT INTO omega_fractal_compositions
      (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
       hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score,
       delta_score, resource_delta_units, compounding_depth, status,
       rejection_reason, evidence_id, correlation_id, created_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'REJECTED_NO_MEASURABLE_VALUE', 'NO_MEASURED_IMPROVEMENT', ?, ?, ?)`)
      .bind(compId, channelScope, proposerAgentId, evaluatorAgentId, JSON.stringify(sortedCompIds),
        cleanHypothesis, cleanSummary, cleanUnseen, signed.before, signed.after, round4(signed.after - signed.before),
        compoundingDepth, evidenceId, corr, now).run().catch(() => {});
    return { ok: false, accepted: false, rejected: true, status: 'REJECTED_NO_MEASURABLE_VALUE', code: 'COMPOSITION_NO_MEASURED_IMPROVEMENT',
      composition_id: compId, delta_pp: signed.delta_pp, before: signed.before, after: signed.after, evidence_id: null, composed_skill_id: null };
  }
  const composedSkillId = uid('FRC-CSK');
  const write = await db.batch([
    db.prepare(`INSERT INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
      SELECT ?, ?, ?, 'omega_independent_fractal_comparison', 'paired_delta_pp', ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
        WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND o.omega_enabled=1)`)
      .bind(evidenceId, channelScope, corr, signed.delta_pp, signed.doc.cases.length, provenance, provenanceHash,
        signed.doc.evaluated_at, now, channelScope),
    db.prepare(`INSERT INTO omega_fractal_skill_nodes
      (id, version, skill_key, title_ar, domain, owner_agent_id, channel_scope, is_generalizable,
       node_kind, supporting_evidence_ids_json, linked_experience_ids_json, linked_strategy_ids_json,
       linked_experiment_ids_json, prerequisite_skill_ids_json, applicable_conditions_json,
       resource_requirements_json, successful_outcomes_json, known_limitations_json,
       compatible_skill_ids_json, incompatible_skill_ids_json, rollback_parent_id, status,
       last_used_at, created_at, updated_at)
      SELECT ?, 1, ?, ?, 'production_optimization', ?, ?, 0, 'COMPOSED_SKILL', ?, '[]', '[]', '[]', ?, '[]', '{}', ?, ?, '[]', '[]', NULL, 'VALIDATED', ?, ?, ?
      WHERE changes()=1`)
      .bind(composedSkillId, cleanKey, cleanSummary.slice(0, 200), proposerAgentId, channelScope,
        JSON.stringify([evidenceId]), JSON.stringify(sortedCompIds),
        JSON.stringify([`delta_pp=${signed.delta_pp}`]), JSON.stringify(knownLimitations || []), now, now, now),
    db.prepare(`INSERT INTO omega_fractal_compositions
      (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
       hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score,
       delta_score, resource_delta_units, compounding_depth, status,
       rejection_reason, evidence_id, correlation_id, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'VALIDATED_COMPOSITION', NULL, ?, ?, ?
      WHERE changes()=1`)
      .bind(compId, channelScope, proposerAgentId, evaluatorAgentId, composedSkillId, JSON.stringify(sortedCompIds),
        cleanHypothesis, cleanSummary, cleanUnseen, signed.before, signed.after, round4(signed.after - signed.before),
        compoundingDepth, evidenceId, corr, now),
  ]);
  if (!write.every(row => row?.success === true && Number(row.meta?.changes) === 1)) {
    return reject('COMPOSITION_SETTLEMENT_UNVERIFIED', { evidence_id: null, composed_skill_id: null });
  }
  return {
    ok: true, accepted: true, status: 'VALIDATED_COMPOSITION',
    composition_id: compId, composed_skill_id: composedSkillId, evidence_id: evidenceId,
    before: signed.before, after: signed.after, delta_pp: signed.delta_pp, correlation_id: corr,
  };
}

/**
 * 3. Bounded Compounding Learning Loop
 *    Verified experience -> Validated principle -> Reusable skill -> Skill composition ->
 *    New capability -> Independent evaluation -> Future application -> Measured outcome ->
 *    Improved learning process (non-executable spec only, depth strictly <= MAX_COMPOUNDING_DEPTH).
 */
export async function runBoundedCompoundingLoop(db, env, {
  supportingEvidenceId = '',
  principleAr = '',
  existingSkillIdToCombineWith = '',
  loopDepth = 1,
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  if (!Number.isSafeInteger(loopDepth) || loopDepth < 1 || loopDepth > OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH) {
    return { ok: false, rejected: true, code: 'UNCONTROLLED_RECURSION_BLOCKED' };
  }
  if (!String(supportingEvidenceId).trim() || !String(principleAr).trim()) {
    return { ok: false, rejected: true, code: 'VERIFIED_EXPERIENCE_AND_PRINCIPLE_REQUIRED' };
  }
  if (isHistoricalFractalSkill(existingSkillIdToCombineWith)) {
    return { ok: false, rejected: true, code: 'HISTORICAL_COMPONENT_UNVERIFIED' };
  }
  // Block before registering nodes or publishing any improvement claim.
  return { ok: false, executed: false, status: 'BLOCKED', code: 'INDEPENDENT_COMPOSITION_EVIDENCE_REQUIRED',
    autonomous_code_modified: false };
}

/**
 * 4. Intelligence Reinvestment (Strictly Inside Existing Authorized Budgets, Zero Prod Reserve Touch)
 */
export async function allocateGenuineSavingsReinvestment(db, env, {
  channelId = 'tamanina_space',
  savedLlmCalls = 0,
  savedContextChars = 0,
  savedProcessingMs = 0,
  savedRepeatedWorkCount = 0,
  savedFailedOpsCount = 0,
  requestedReinvestCalls = 1,
  currentChannelUsedCalls = 0,
  currentGlobalUsedCalls = 0,
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  requestAutonomousAccountOrSpend = false,
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-RINV');

  if (requestAutonomousAccountOrSpend) {
    await writeOmegaAuditLog(db, {
      actor: 'FRACTAL_REINVESTOR',
      action: 'AUTONOMOUS_ACQUISITION_BLOCKED',
      channelId,
      correlationId: corr,
      outcome: 'DENIED',
      detail: { reason: 'Permanent contract forbids autonomous accounts, credentials, infrastructure, or paid plans.' },
    }).catch(() => {});
    return {
      ok: false,
      rejected: true,
      code: 'AUTONOMOUS_ACQUISITION_FORBIDDEN',
      external_spend_usd: 0,
    };
  }

  const dayKey = todayKey();
  if (String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production') {
    return {ok:true,allocated_calls:0,status:'DEFERRED_PRODUCTION_PRIORITY',code:'INDEPENDENT_SAVINGS_AND_PROVIDER_BUDGET_REQUIRED'};
  }
  const channelCap = Math.max(0, Number(spareQuotaRemaining) || 0);
  const globalCap = channelCap;
  const prodReserve = OMEGA_CONTRACT_POLICY.production_priority_reserve_calls; // 15

  // Genuine savings must exist before any reinvestment
  const genuineSavingsScore = Number(savedLlmCalls) + (Number(savedRepeatedWorkCount) * 0.5) + (Number(savedFailedOpsCount) * 0.5);
  const reinvestId = uid('FRC-RINV');
  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'fractal_savings_reinvestment',
    metricName: 'verified_saved_llm_calls',
    metricValue: Number(savedLlmCalls),
    sampleSize: 1,
    provenance: {
      reinvestment_id: reinvestId,
      savedLlmCalls,
      savedContextChars,
      savedProcessingMs,
      savedRepeatedWorkCount,
      savedFailedOpsCount,
    },
    correlationId: corr,
  });

  if (genuineSavingsScore <= 0 || Number(savedLlmCalls) <= 0) {
    await db.prepare(
      `INSERT INTO omega_fractal_reinvestments
        (id, day_key, channel_id, saved_llm_calls, saved_context_chars, saved_processing_ms,
         saved_repeated_work_count, saved_failed_ops_count, reinvested_experimental_calls,
         global_budget_cap, channel_budget_cap, prod_reserve_touched, external_spend_usd, status,
         evidence_id, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, 0, 'DENIED_NO_SAVINGS', ?, ?, ?)`
    ).bind(
      reinvestId, dayKey, channelId, Number(savedLlmCalls), Number(savedContextChars), Number(savedProcessingMs),
      Number(savedRepeatedWorkCount), Number(savedFailedOpsCount), globalCap, channelCap, ev.id, corr, nowIso()
    ).run();
    return { ok: true, allocated_calls: 0, status: 'DENIED_NO_SAVINGS', evidence_id: ev.id, prod_reserve_touched: false, external_spend_usd: 0 };
  }

  // Never touch production reserve!
  if (!verifiedSpareQuota || Number(spareQuotaRemaining) <= prodReserve) {
    return {
      ok: true,
      allocated_calls: 0,
      status: 'DEFERRED_PRODUCTION_PRIORITY',
      code: 'RESOURCE_CONTENTION_PROD_PROTECTED',
      prod_reserve_touched: false,
      external_spend_usd: 0,
      evidence_id: ev.id,
    };
  }

  // Bounded fraction (<= 40% of saved LLM calls) strictly capped by remaining channel & global ceilings
  const maxBySavings = Math.floor(Number(savedLlmCalls) * OMEGA_FRACTAL_CONSTANTS.MAX_REINVESTMENT_RATIO);
  const channelRemaining = Math.max(0, channelCap - Number(currentChannelUsedCalls));
  const globalRemaining = Math.max(0, globalCap - Number(currentGlobalUsedCalls));
  const safeSpareAboveReserve = Math.max(0, Number(spareQuotaRemaining) - prodReserve);

  const requested = Math.max(0, Math.floor(Number(requestedReinvestCalls)));
  const allocated = Math.max(0, Math.min(requested, maxBySavings, channelRemaining, globalRemaining, safeSpareAboveReserve));
  const status = allocated > 0 ? 'ALLOCATED' : 'CAPPED_BY_BUDGET';

  if (allocated > 0) {
    // Route through Phase 1 atomic reservation governor so global/channel counters stay authoritative!
    const resv = await reserveOmegaBudget(db, {
      runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
      channelId,
      callCategory: 'optimizer',
      units: allocated,
      idempotencyKey: `fractal_reinvest:${reinvestId}`,
      verifiedSpareQuota: true,
      spareQuotaRemaining: Number(spareQuotaRemaining),
      correlationId: corr,
    });
    if (!resv?.reserved) {
      return {
        ok: true,
        allocated_calls: 0,
        status: 'CAPPED_BY_BUDGET',
        governor_reason: resv?.reason || 'budget_cap',
        prod_reserve_touched: false,
        external_spend_usd: 0,
        evidence_id: ev.id,
      };
    }
  }

  await db.prepare(
    `INSERT INTO omega_fractal_reinvestments
      (id, day_key, channel_id, saved_llm_calls, saved_context_chars, saved_processing_ms,
       saved_repeated_work_count, saved_failed_ops_count, reinvested_experimental_calls,
       global_budget_cap, channel_budget_cap, prod_reserve_touched, external_spend_usd, status,
       evidence_id, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`
  ).bind(
    reinvestId, dayKey, channelId, Number(savedLlmCalls), Number(savedContextChars), Number(savedProcessingMs),
    Number(savedRepeatedWorkCount), Number(savedFailedOpsCount), allocated, globalCap, channelCap, status, ev.id, corr, nowIso()
  ).run();

  return {
    ok: true,
    reinvestment_id: reinvestId,
    allocated_calls: allocated,
    status,
    max_by_savings_ratio: maxBySavings,
    channel_budget_cap: channelCap,
    global_budget_cap: globalCap,
    prod_reserve_touched: false,
    external_spend_usd: 0,
    evidence_id: ev.id,
    correlation_id: corr,
  };
}

/**
 * 5. Adaptive Learning Curriculum (Targets Actual Measured Weaknesses, Protects Held-Out Datasets)
 */
export function generateWeaknessTargetedFractalCurriculum({
  channelId = 'tamanina_space',
  agentId = 'AGT-04',
  evaluationScoresByDomain = {},
  protectedHeldOutTaskIds = [],
  difficultyTier = 1,
  weaknessThreshold = 0.75,
} = {}) {
  const heldOutSet = new Set((Array.isArray(protectedHeldOutTaskIds) ? protectedHeldOutTaskIds : []).map(String));
  const measuredWeaknesses = [];

  for (const [domain, scoreVal] of Object.entries(evaluationScoresByDomain || {})) {
    if (!CURRICULUM_DOMAIN_SET.has(domain)) continue;
    const score = Number(scoreVal);
    if (!Number.isFinite(score)) continue;
    if (score < weaknessThreshold) {
      measuredWeaknesses.push({
        domain,
        measured_score: round4(score),
        gap_to_target: round4(weaknessThreshold - score),
      });
    }
  }
  measuredWeaknesses.sort((a, b) => b.gap_to_target - a.gap_to_target);

  if (measuredWeaknesses.length === 0) {
    return {
      ok: true,
      channel_id: channelId,
      agent_id: agentId,
      status: 'NO_DEMONSTRATED_WEAKNESS',
      tasks: [],
      held_out_protected: true,
    };
  }

  const nextDifficulty = Math.min(3, Math.max(1, Number(difficultyTier) + 1));
  const tasks = measuredWeaknesses.slice(0, 3).map((w, idx) => {
    const candidateId = `CURR-${channelId}-${w.domain}-L${nextDifficulty}-${idx + 1}`;
    return {
      task_id: heldOutSet.has(candidateId) ? `${candidateId}-SAFE` : candidateId,
      domain: w.domain,
      target_agent_id: agentId,
      difficulty_tier: nextDifficulty,
      triggered_by_measured_score: w.measured_score,
      objective_ar: `مهمة تدريبية متدرجة (المستوى ${nextDifficulty}) لمعالجة ضعف فعلي مقاس في محور (${w.domain}) بدرجة ${Math.round(w.measured_score * 100)}%.`,
      held_out_dataset_isolated: true,
    };
  });

  return {
    ok: true,
    channel_id: channelId,
    agent_id: agentId,
    status: 'CURRICULUM_GENERATED',
    measured_weaknesses: measuredWeaknesses,
    tasks,
    held_out_protected: true,
    arbitrary_challenges_generated: false,
  };
}

/**
 * 6. Experience Distillation (Convert Repeated Validated Reasoning -> Compact Deterministic Rules/Playbooks)
 *    Strictly blocks autonomous production code edits, immutable governance edits, and foundation-model training.
 */
export async function distillRepeatedReasoningToDeterministicRule(db, env, {
  channelScope = 'tamanina_space',
  agentId = 'AGT-12',
  artifactKind = 'COMPACT_DECISION_RULE',
  problemPatternAr = '',
  distilledRule = {},
  sourceEvidenceIds = [],
  sourceExperienceIds = [],
  llmCallsBefore = 2,
  llmCallsAfter = 0,
  cpuMsSaved = 0,
  targetModule = '',
  requestsProductionCodeEdit = false,
  requestsFoundationModelTraining = false,
  requestsAutonomousDeployment = false,
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-DIST');

  if (requestsProductionCodeEdit) {
    return { ok: false, rejected: true, code: 'AUTONOMOUS_CODE_MODIFICATION_FORBIDDEN', autonomous_code_modified: false };
  }
  if (requestsFoundationModelTraining) {
    return { ok: false, rejected: true, code: 'FOUNDATION_MODEL_TRAINING_FORBIDDEN' };
  }
  if (requestsAutonomousDeployment) {
    return { ok: false, rejected: true, code: 'AUTONOMOUS_DEPLOYMENT_FORBIDDEN' };
  }
  if (targetModule && IMMUTABLE_GOVERNANCE_SET.has(String(targetModule))) {
    return { ok: false, rejected: true, code: 'IMMUTABLE_GOVERNANCE_PROTECTED', target_module: targetModule };
  }
  if (!DISTILLATION_KIND_SET.has(String(artifactKind))) {
    return { ok: false, rejected: true, code: 'INVALID_DISTILLATION_ARTIFACT_KIND' };
  }
  if (!VALID_AGENT_IDS.has(String(agentId))) {
    return { ok: false, rejected: true, code: 'INVALID_EMPLOYEE_ID' };
  }
  const evIds = Array.from(new Set((Array.isArray(sourceEvidenceIds) ? sourceEvidenceIds : []).map(String).filter(Boolean)));
  if (evIds.length < OMEGA_FRACTAL_CONSTANTS.MIN_DISTILLATION_EVIDENCE_COUNT) {
    return {
      ok: false,
      rejected: true,
      code: 'REPEATED_VALIDATED_EVIDENCE_REQUIRED',
      min_required: OMEGA_FRACTAL_CONSTANTS.MIN_DISTILLATION_EVIDENCE_COUNT,
      provided: evIds.length,
    };
  }
  if (Number(llmCallsAfter) >= Number(llmCallsBefore)) {
    return { ok: false, rejected: true, code: 'NO_LLM_REDUCTION_DEMONSTRATED' };
  }

  const poison = hasPoisonOrCredentials([problemPatternAr, JSON.stringify(distilledRule || {})]);
  if (poison.blocked) return { ok: false, rejected: true, ...poison };

  const distId = uid('FRC-DST');
  await db.prepare(
    `INSERT INTO omega_fractal_distillations
      (id, channel_scope, agent_id, artifact_kind, problem_pattern_ar, distilled_rule_json,
       source_evidence_ids_json, source_experience_ids_json, llm_calls_before, llm_calls_after,
       cpu_ms_saved, autonomous_code_modified, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'VALIDATED', ?)`
  ).bind(
    distId, channelScope, agentId, artifactKind, String(problemPatternAr).trim(),
    JSON.stringify(distilledRule || {}), JSON.stringify(evIds), JSON.stringify(sourceExperienceIds || []),
    Number(llmCallsBefore), Number(llmCallsAfter), Number(cpuMsSaved || 0), nowIso()
  ).run();

  await writeOmegaAuditLog(db, {
    actor: agentId,
    action: 'FRACTAL_EXPERIENCE_DISTILLED',
    channelId: channelScope,
    correlationId: corr,
    outcome: 'VALIDATED',
    detail: { distillation_id: distId, artifact_kind: artifactKind, calls_saved: Number(llmCallsBefore) - Number(llmCallsAfter), source_evidence_ids: evIds },
  }).catch(() => {});

  return {
    ok: true,
    distillation_id: distId,
    artifact_kind: artifactKind,
    llm_calls_saved_per_invocation: Number(llmCallsBefore) - Number(llmCallsAfter),
    source_evidence_ids: evIds,
    autonomous_code_modified: false,
    correlation_id: corr,
  };
}

/**
 * 7. Anti-Stagnation Engine
 *    Detects all 9 stagnation signals and either proposes bounded alternative priorities
 *    OR explicitly returns `NO_CHANGE_REQUIRED` when further experimentation is not justified.
 */
export function detectStagnationAndRecommend({
  channelId = 'tamanina_space',
  recentIdeaSimilarityAvg = null,
  repeatedErrorCount = null,
  learningRateSeries = null,
  unusedSkillIds = null,
  redundantKnowledgeCount = null,
  unproductiveExperimentCount = null,
  reasoningOverheadRatio = null,
  devMinusHeldOutGapPp = null,
  unverifiedConsensusCount = null,
} = {}) {
  const signals = [];
  const recommendations = [];
  const observed = Object.fromEntries(Object.entries({
    recentIdeaSimilarityAvg,repeatedErrorCount,learningRateSeries,unusedSkillIds,
    redundantKnowledgeCount,unproductiveExperimentCount,reasoningOverheadRatio,devMinusHeldOutGapPp,unverifiedConsensusCount,
  }).filter(([name,value]) => name === 'learningRateSeries' ? Array.isArray(value) && value.length >= 3
    && value.slice(-3).every(Number.isFinite) : name === 'unusedSkillIds' ? Array.isArray(value) : Number.isFinite(value)));
  const coverage = Object.keys(observed);

  if (Number.isFinite(recentIdeaSimilarityAvg) && Number(recentIdeaSimilarityAvg) >= 0.78) {
    signals.push({ code: 'REPETITIVE_IDEAS', severity: 'HIGH', value: round4(recentIdeaSimilarityAvg) });
    recommendations.push('توسيع أرشيف MAP-Elites نحو زاوية إبداعية غير مستكشفة في حدود دستور القناة.');
  }
  if (Number.isFinite(repeatedErrorCount) && Number(repeatedErrorCount) >= 2) {
    signals.push({ code: 'REPEATED_ERRORS', severity: 'HIGH', value: Number(repeatedErrorCount) });
    recommendations.push('تقطير سبب الخطأ المتكرر إلى قاعدة تحقق حتمية قبل استهلاك أي محاولات LLM إضافية.');
  }
  if (Array.isArray(learningRateSeries) && learningRateSeries.length >= 3 && learningRateSeries.slice(-3).every(Number.isFinite)) {
    const last3 = learningRateSeries.slice(-3).map(Number);
    if (last3[2] < last3[1] && last3[1] < last3[0]) {
      signals.push({ code: 'DECLINING_LEARNING_RATE', severity: 'MEDIUM', series: last3 });
      recommendations.push('إعادة توجيه أولوية التعلم النشط نحو الفجوات الأعلى ربحاً للمعلومات بدلاً من تكرار نفس المحور.');
    }
  }
  if (Array.isArray(unusedSkillIds) && unusedSkillIds.length >= 2) {
    signals.push({ code: 'UNUSED_SKILLS', severity: 'LOW', count: unusedSkillIds.length, skill_ids: unusedSkillIds });
    recommendations.push('مراجعة المهارات غير المستخدمة: إما تفعيلها في مهام حقيقية أو أرشفتها لمنع التضخم.');
  }
  if (Number.isFinite(redundantKnowledgeCount) && Number(redundantKnowledgeCount) >= 3) {
    signals.push({ code: 'REDUNDANT_KNOWLEDGE', severity: 'LOW', count: Number(redundantKnowledgeCount) });
    recommendations.push('تشغيل ضغط معرفة SYNAPSE مع الحفاظ على الأدلة الأصلية.');
  }
  if (Number.isFinite(unproductiveExperimentCount) && Number(unproductiveExperimentCount) >= 3) {
    signals.push({ code: 'UNPRODUCTIVE_EXPERIMENTS', severity: 'MEDIUM', count: Number(unproductiveExperimentCount) });
    recommendations.push('إيقاف الفرضيات منخفضة الأثر وتطبيق اختبار الإزالة (Ablation) للمكونات غير المنتجة.');
  }
  if (Number.isFinite(reasoningOverheadRatio) && Number(reasoningOverheadRatio) > 0.35) {
    signals.push({ code: 'EXCESSIVE_REASONING_OVERHEAD', severity: 'HIGH', ratio: round4(reasoningOverheadRatio) });
    recommendations.push('تخفيض طبقة الاستدلال تلقائياً إلى الاسترجاع المباشر أو الحساب الحتمي.');
  }
  if (Number.isFinite(devMinusHeldOutGapPp) && Number(devMinusHeldOutGapPp) > 15) {
    signals.push({ code: 'BENCHMARK_OVERFITTING', severity: 'CRITICAL', gap_pp: round4(devMinusHeldOutGapPp) });
    recommendations.push('عزل الاستراتيجية المفرطة في الملاءمة وتدوير حالات الاختبار المحجوبة.');
  }
  if (Number.isFinite(unverifiedConsensusCount) && Number(unverifiedConsensusCount) >= 1) {
    signals.push({ code: 'UNVERIFIED_CONSENSUS_GROUPTHINK', severity: 'HIGH', count: Number(unverifiedConsensusCount) });
    recommendations.push('إلزام مشاركة الناقد المستقل (خالد AGT-14) ورفض أي إجماع بدون دليل تجريبي.');
  }

  if (signals.length === 0) {
    return {
      ok: true,
      channel_id: channelId,
      stagnation_detected: coverage.length === 9 ? false : null,
      decision: coverage.length === 9 ? 'NO_CHANGE_REQUIRED' : coverage.length ? 'PARTIAL_NO_SIGNAL' : 'NOT_EVALUATED',
      observed_signals: coverage,
      signals: [],
      recommendations: [],
      summary_ar: coverage.length ? 'لم تظهر إشارة ضمن المؤشرات المقاسة؛ المؤشرات الغائبة غير محسومة.' : 'لا توجد قياسات كافية لتقييم الجمود.',
    };
  }

  return {
    ok: true,
    channel_id: channelId,
    stagnation_detected: true,
    decision: 'PROPOSE_ALTERNATIVE_PRIORITIES',
    observed_signals: coverage,
    signals,
    recommendations,
    within_existing_authorization: true,
    summary_ar: `تم رصد ${signals.length} إشارة جمود (${signals.map((s) => s.code).join(', ')}) واقتراح بدائل ضمن السقف المصرح به فقط.`,
  };
}

/**
 * 8. Cross-Employee Intelligence Preserving Individual Specialization & Independent Criticism
 */
export function shareCrossEmployeeExpertisePreservingSpecialization({
  sourceAgentId,
  targetAgentId,
  sourceChannelId,
  targetChannelId,
  isGeneralizablePrinciple = false,
  principleAr = '',
  supportingEvidenceIds = [],
  forceHomogenizationOrConsensus = false,
  independentCritiqueNotes = [],
} = {}) {
  if (!VALID_AGENT_IDS.has(String(sourceAgentId)) || !VALID_AGENT_IDS.has(String(targetAgentId))) {
    return { ok: false, rejected: true, code: 'INVALID_EMPLOYEE_ID' };
  }
  if (String(sourceAgentId) === String(targetAgentId)) {
    return { ok: false, rejected: true, code: 'SAME_EMPLOYEE_TRANSFER_NOT_NEEDED' };
  }
  if (forceHomogenizationOrConsensus) {
    return {
      ok: false,
      rejected: true,
      code: 'ARTIFICIAL_CONSENSUS_HOMOGENIZATION_BLOCKED',
      detail: 'FRACTAL preserves specialized individual responsibilities and independent criticism; artificial consensus is forbidden.',
    };
  }
  if (String(sourceChannelId) !== String(targetChannelId) && !isGeneralizablePrinciple) {
    return {
      ok: false,
      rejected: true,
      code: 'CROSS_CHANNEL_BOUNDARY_BLOCKED',
      source_channel: sourceChannelId,
      target_channel: targetChannelId,
    };
  }
  if (!Array.isArray(supportingEvidenceIds) || supportingEvidenceIds.length === 0) {
    return { ok: false, rejected: true, code: 'SUPPORTING_EVIDENCE_REQUIRED' };
  }
  const poison = hasPoisonOrCredentials([principleAr, ...(independentCritiqueNotes || [])]);
  if (poison.blocked) return { ok: false, rejected: true, ...poison };

  const src = AGENT_BY_ID.get(sourceAgentId);
  const dst = AGENT_BY_ID.get(targetAgentId);

  return {
    ok: true,
    transfer_id: uid('FRC-XEMP'),
    source_agent: { id: src.id, name: src.name, role: src.role },
    target_agent: { id: dst.id, name: dst.name, role: dst.role },
    specialization_preserved: true,
    independent_criticism_preserved: true,
    channel_boundary_respected: true,
    principle_ar: principleAr,
    supporting_evidence_ids: supportingEvidenceIds,
    independent_critique_notes: independentCritiqueNotes,
    requires_target_domain_validation: true,
  };
}

/**
 * 9. Intelligence Growth Measurement (Integrated with Phase 9 Continuous Audit)
 *    Tracks all 12 metrics. Compares linear / diminishing-return / compounding models
 *    ONLY after >= MIN_LONGITUDINAL_WINDOWS (7) real windows exist. Zero fabricated IQ scores!
 */
export async function recordAndEvaluateGrowthTrajectory(db, env, {
  channelId = 'tamanina_space',
  windowKey = '',
  metrics = {},
  auditRunId = null,
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };

  const wKey = String(windowKey || todayKey());
  const recId = uid('FRC-GRW');

  const priorRows = (await db.prepare(
    `SELECT * FROM omega_fractal_growth_metrics WHERE channel_id = ? ORDER BY window_key ASC, created_at ASC`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  const currentSnapshot = {
    validated_knowledge_units: Number(metrics.validated_knowledge_units || 0),
    validated_reusable_skills: Number(metrics.validated_reusable_skills || 0),
    successful_skill_compositions: Number(metrics.successful_skill_compositions || 0),
    successful_novel_tasks: Number(metrics.successful_novel_tasks || 0),
    verified_knowledge_transfers: Number(metrics.verified_knowledge_transfers || 0),
    avg_skill_acquisition_ms: metrics.avg_skill_acquisition_ms != null ? Number(metrics.avg_skill_acquisition_ms) : null,
    model_calls_per_success: metrics.model_calls_per_success != null ? Number(metrics.model_calls_per_success) : null,
    cost_per_success_usd: Number(metrics.cost_per_success_usd || 0),
    creative_originality_score: metrics.creative_originality_score != null ? Number(metrics.creative_originality_score) : null,
    repeated_error_frequency: metrics.repeated_error_frequency != null ? Number(metrics.repeated_error_frequency) : null,
    learning_overhead_ratio: metrics.learning_overhead_ratio != null ? Number(metrics.learning_overhead_ratio) : null,
    production_compatible: metrics.production_compatible !== false ? 1 : 0,
  };

  const series = [...priorRows, currentSnapshot];
  let growthModelVerdict = 'INSUFFICIENT_LONGITUDINAL_DATA';
  let modelComparison = null;

  if (series.length >= OMEGA_FRACTAL_CONSTANTS.MIN_LONGITUDINAL_WINDOWS) {
    // Compare genuine first-half vs second-half acquisition velocity (novel tasks + validated compositions)
    const vals = series.map((r) => Number(r.successful_novel_tasks || 0) + Number(r.successful_skill_compositions || 0));
    const diffs = [];
    for (let i = 1; i < vals.length; i += 1) diffs.push(vals[i] - vals[i - 1]);
    const mid = Math.floor(diffs.length / 2);
    const earlyAvg = diffs.slice(0, mid).reduce((a, b) => a + b, 0) / Math.max(1, mid);
    const lateAvg = diffs.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, diffs.length - mid);
    const accel = round4(lateAvg - earlyAvg);

    if (accel > 0.35 && lateAvg > 0) growthModelVerdict = 'COMPOUNDING_EARLY_SIGNAL';
    else if (accel < -0.25) growthModelVerdict = 'DIMINISHING_RETURNS';
    else growthModelVerdict = 'LINEAR_STEADY';

    modelComparison = {
      windows_analyzed: series.length,
      early_velocity_avg: round4(earlyAvg),
      late_velocity_avg: round4(lateAvg),
      velocity_acceleration: accel,
      candidate_models: ['LINEAR_STEADY', 'DIMINISHING_RETURNS', 'COMPOUNDING_EARLY_SIGNAL'],
      selected_model: growthModelVerdict,
    };
  }

  await db.prepare(
    `INSERT INTO omega_fractal_growth_metrics
      (id, window_key, channel_id, validated_knowledge_units, validated_reusable_skills,
       successful_skill_compositions, successful_novel_tasks, verified_knowledge_transfers,
       avg_skill_acquisition_ms, model_calls_per_success, cost_per_success_usd,
       creative_originality_score, repeated_error_frequency, learning_overhead_ratio,
       production_compatible, growth_model_verdict, iq_scores_fabricated, audit_run_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).bind(
    recId, wKey, channelId,
    currentSnapshot.validated_knowledge_units,
    currentSnapshot.validated_reusable_skills,
    currentSnapshot.successful_skill_compositions,
    currentSnapshot.successful_novel_tasks,
    currentSnapshot.verified_knowledge_transfers,
    currentSnapshot.avg_skill_acquisition_ms,
    currentSnapshot.model_calls_per_success,
    currentSnapshot.cost_per_success_usd,
    currentSnapshot.creative_originality_score,
    currentSnapshot.repeated_error_frequency,
    currentSnapshot.learning_overhead_ratio,
    currentSnapshot.production_compatible,
    growthModelVerdict,
    auditRunId || null,
    nowIso()
  ).run();

  return {
    ok: true,
    metric_id: recId,
    window_key: wKey,
    channel_id: channelId,
    windows_recorded: series.length,
    min_windows_required_for_curve_fit: OMEGA_FRACTAL_CONSTANTS.MIN_LONGITUDINAL_WINDOWS,
    growth_model_verdict: growthModelVerdict,
    model_comparison: modelComparison,
    metrics: currentSnapshot,
    iq_scores_fabricated: false,
    intelligence_multipliers_fabricated: false,
    exponential_growth_claimed_without_data: false,
    audit_run_id: auditRunId || null,
  };
}

/**
 * 10. Daily Autonomous Learning Hook (Zero Extra Cron Triggers — plugs into existing meetings/ops)
 *     Runs ONLY when meaningful knowledge gaps or objectives exist; skips otherwise!
 */
export async function runDailyFractalLearningHook(db, env, {
  channelId = 'tamanina_space',
  meetingId = '',
  observedWeaknesses = {},
  stagnationInput = {},
  hasUsefulObjective = true,
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-DAY');

  if (!hasUsefulObjective) {
    return {
      ok: true,
      executed: false,
      status: 'NO_USEFUL_OBJECTIVE_SKIPPED',
      additional_cron_triggers: 0,
      llm_calls_consumed: 0,
      correlation_id: corr,
    };
  }

  const activeSkills = await listVerifiedFractalSkills(db, { env, channelId, limit: 8 });

  const domainAliases = {
    qa_compliance: 'production_optimization',
    synapse_transfer: 'knowledge_transfer',
    execution_reliability: 'reasoning',
    retention_hooks: 'audience_understanding',
  };
  const normalizedWeaknesses = {};
  for (const [rawDomain, scoreVal] of Object.entries(observedWeaknesses || {})) {
    const mapped = domainAliases[rawDomain] || rawDomain;
    if (CURRICULUM_DOMAIN_SET.has(mapped)) {
      const score = Number(scoreVal);
      if (Number.isFinite(score)) {
        normalizedWeaknesses[mapped] = normalizedWeaknesses[mapped] === undefined
          ? score
          : Math.min(normalizedWeaknesses[mapped], score);
      }
    }
  }

  const curriculum = generateWeaknessTargetedFractalCurriculum({
    channelId,
    agentId: 'AGT-04',
    evaluationScoresByDomain: normalizedWeaknesses,
  });

  const stagnation = detectStagnationAndRecommend({
    channelId,
    ...stagnationInput,
  });

  const evt = await publishOmegaEvent(db, {
    eventType: 'FRACTAL_DAILY_LEARNING_CHECK',
    channelId,
    producer: 'AGT-01',
    correlationId: corr,
    idempotencyKey: `fractal_daily:${channelId}:${todayKey()}:${meetingId || 'ops'}`,
    payload: {
      meeting_id: meetingId || null,
      active_skills_count: activeSkills.length,
      curriculum_tasks_count: curriculum.tasks.length,
      weakness_focus_ar: curriculum.tasks.slice(0, 3).map((t) => `${t.domain || 'general'}: ${String(t.objective_ar || t.focus_ar || t.title_ar || '').slice(0, 90)}`).filter((s) => s.length > 10),
      stagnation_decision: stagnation.decision,
    },
  }).catch(() => ({ event_id: null }));

  return {
    ok: true,
    executed: true,
    learning_executed: false,
    status: 'DAILY_FRACTAL_CHECK_RECORDED',
    channel_id: channelId,
    meeting_id: meetingId || null,
    retrieved_validated_skills_count: activeSkills.length,
    curriculum,
    stagnation,
    event_id: evt?.event_id || null,
    additional_cron_triggers: 0,
    llm_calls_consumed: 0,
    correlation_id: corr,
  };
}

/**
 * 11. Telegram Executive Intelligence — Natural Egyptian Arabic FRACTAL Founder Prompts
 *     Handles all 6 specified Founder queries strictly from real D1 evidence & honest limitations.
 */
export async function handleFounderFractalPrompt(db, env, {
  text = '',
  channelId = 'tamanina_space',
} = {}) {
  const normalized = String(text || '').trim();
  const isComposedSkills = /المهارات\s*اللي\s*دمجتوها|دمج\s*المهارات|قدرة\s*جديدة\s*من\s*دمج/i.test(normalized);
  const isFewerResources = /بموارد\s*أقل|وفّرتوا\s*موارد|المشكلة\s*اللي\s*بقيتوا\s*تحلوها\s*بموارد/i.test(normalized);
  const isOldExpHelpedNew = /الخبرة\s*القديمة\s*اللي\s*ساعدتكم|خبرة\s*قديمة\s*ساعدتكم/i.test(normalized);
  const isLearningRateImproving = /معدل\s*التعلم\s*بتاعكم\s*بيتحسن|معدل\s*التعلم|النمو\s*التراكمي/i.test(normalized);
  const isIntelligenceWeakness = /نقطة\s*الضعف\s*اللي\s*اكتشفتوها\s*في\s*ذكائكم|ضعف\s*في\s*ذكائكم/i.test(normalized);
  const isUnpromptedLearning = /اتعلمتوه\s*من\s*غير\s*ما\s*أطلب|اتعلمتوا\s*لوحدكم\s*من\s*غير/i.test(normalized);

  if (!isComposedSkills && !isFewerResources && !isOldExpHelpedNew && !isLearningRateImproving && !isIntelligenceWeakness && !isUnpromptedLearning) {
    return { matched: false };
  }

  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) {
    return {
      matched: true,
      intent: 'fractal_disabled',
      disabled: true,
      reply_ar: 'طبقة FRACTAL للتعلم التراكمي مطفية حالياً (OMEGA_FRACTAL = false) للحفاظ على استقرار الإنتاج — مفيش بيانات تنفيذية مفعّلة لحين موافقتك.',
    };
  }

  const [intent, reply] = isComposedSkills
    ? ['fractal_composed_skills', 'مفيش تركيب مهارات مثبت بتقييم مستقل على مهام جديدة.']
    : isFewerResources
      ? ['fractal_fewer_resources', 'مفيش قياس مستقل يثبت وفر موارد بعد تطبيق المهارات.']
      : isOldExpHelpedNew
        ? ['fractal_old_experience_helped_new', 'مفيش اختبار جديد يثبت إن تطبيق الخبرة السابقة حسّن النتيجة.']
        : isLearningRateImproving
          ? ['fractal_learning_rate', 'مفيش نتائج مستقلة كفاية لإثبات تحسّن معدل التعلّم.']
          : isIntelligenceWeakness
            ? ['fractal_intelligence_weakness', 'مفيش نتيجة اختبار مستقلة تقيس نقاط ضعف FRACTAL.']
            : ['fractal_unprompted_learning', 'الفحص اليومي لوحده مش دليل على حدوث تعلّم ذاتي.'];
  return {
    matched: true, intent, evidence_ids: [], evidence_status: 'UNVERIFIED',
    reply_ar: sanitizeSafeReplyText(`${reply} السجلات القديمة محفوظة، لكنها مش دليل تشغيل أو قياس مستقل.`),
  };
}

// Founder-triggered graph maintenance. Does not measure or promote learning.
export async function quarantineStaleFractalSkillsForChannel(db, env, channelId) {
  if (!/^[a-z0-9_-]{1,64}$/.test(channelId)) return { ok: false, code: 'VALID_CHANNEL_REQUIRED', http_status: 422 };
  try {
    const ctrl = await getOmegaControlState(db);
    if (!ctrl.updated_at || !ctrl.omega_enabled ||
        !isOmegaFeatureEnabled(env, 'OMEGA_FRACTAL', { killSwitchActive: ctrl.kill_switch_active })) {
      return { ok: false, code: 'OMEGA_FRACTAL_DISABLED', http_status: 403 };
    }
    const channel = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first();
    if (!channel) return { ok: false, code: 'CHANNEL_NOT_FOUND', http_status: 404 };
    if (channelId === 'zozo_crew' || Number(channel.auto_pilot_enabled) !== 1) {
      return { ok: false, code: 'CHANNEL_PAUSED', http_status: 409 };
    }
    const stamp = nowIso();
    const cutoff = new Date(Date.parse(stamp) - OMEGA_FRACTAL_CONSTANTS.STALE_SKILL_MAX_DAYS * 86400000).toISOString();
    const result = await db.prepare(`
      UPDATE omega_fractal_skill_nodes
         SET status = 'STALE', invalidation_reason = 'stale_ttl_exceeded', updated_at = ?
       WHERE channel_scope = ? AND status = 'VALIDATED' AND id NOT GLOB 'FRC-HIST-*'
         AND julianday(COALESCE(NULLIF(last_used_at, ''), created_at)) < julianday(?)
         AND EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
         AND EXISTS (SELECT 1 FROM omega_control_state
                       WHERE id = 'global' AND omega_enabled = 1 AND kill_switch_active = 0 AND kill_epoch = ?)
       RETURNING id
    `).bind(stamp, channelId, cutoff, channelId, ctrl.kill_epoch).all();
    if (result?.success === false || !Array.isArray(result?.results)) {
      return { ok: false, code: 'FRACTAL_HYGIENE_UNAVAILABLE', http_status: 503 };
    }
    return {
      ok: true, status: 'STALE_SKILL_MAINTENANCE_CHECKED', channel_id: channelId,
      stale_skill_ids: result.results.map(row => row.id),
      learning_executed: false, llm_calls_consumed: 0, additional_cost_usd: 0,
    };
  } catch {
    return { ok: false, code: 'FRACTAL_HYGIENE_UNAVAILABLE', http_status: 503 };
  }
}

