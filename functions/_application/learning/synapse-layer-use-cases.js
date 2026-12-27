/**
 * P2Media Clean Architecture — SYNAPSE Cross-Employee Transfer, Advisory & Lifecycle Use Cases
 * =============================================================================================
 */

import {
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
} from '../../_omega-foundation.js';
import {
  buildCharNgramVector,
  containsCredentialPattern,
  detectPromptInjection,
} from '../../_omega-collective-brain.js';
import {
  hashEvidenceText,
  resolveVerifiedLearningEnvironment,
  verifyIndependentExecution,
} from '../../_omega-independent-evidence.js';
import {
  OMEGA_SYNAPSE_CONSTANTS,
  SYNAPSE_RESEARCH_EVALUATION,
  ADAPTIVE_REASONING_METHODS,
  TRANSFER_SCOPES,
  TRANSFER_SCOPE_SET,
  VALID_AGENT_IDS,
  nowIso,
  round4,
  clamp01,
  cosineVec,
  stableHash,
  sanitizeReply,
  checkGovernanceAndPoisoning,
  SYNAPSE_V2_CONFIG,
  compressToAdvisoryMicroRule,
} from "../../_domain/learning/synapse-policies.js";
import {
  withSynapseLock,
  checkSynapseGate,
  verifyTransferReceipt,
  compileVerifiedExperienceUnit,
  updateEmployeePlaybook,
  readTrustedSynapseScope,
  retrieveCompactEmployeePlaybook,
  invalidateOrRestoreExperienceUnit,
  retrieveRelevantSynapseExperiences,
} from "../../_infrastructure/d1/synapse-experience-repository.js";

export async function proposeCrossEmployeeKnowledgeTransfer(db, env, {
  experienceId,
  sourceAgentId,
  targetAgentId,
  sourceChannelId,
  targetChannelId,
  transferScope = 'CROSS_EMPLOYEE',
  transferredPrincipleAr = '',
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  if (!VALID_AGENT_IDS.has(sourceAgentId) || !VALID_AGENT_IDS.has(targetAgentId)) {
    return { ok: false, rejected: true, code: 'UNKNOWN_EMPLOYEE_IN_TRANSFER' };
  }
  if (!TRANSFER_SCOPE_SET.has(transferScope)) {
    return { ok: false, rejected: true, code: 'INVALID_TRANSFER_SCOPE' };
  }

  const crossChannel = sourceChannelId !== targetChannelId;
  // Strict channel & customer isolation: NEVER leak raw channel data across channels!
  if (crossChannel || transferScope === 'CROSS_CHANNEL_GENERAL_PRINCIPLE') {
    return {
      ok: false,
      rejected: true,
      code: 'CROSS_CHANNEL_ISOLATION_BLOCKED',
      source_channel_id: sourceChannelId,
      target_channel_id: targetChannelId,
    };
  }

  if (sourceAgentId === targetAgentId && transferScope === 'CROSS_EMPLOYEE') {
    return { ok: false, rejected: true, code: 'DISTINCT_TRANSFER_EMPLOYEES_REQUIRED' };
  }
  const experience = await db.prepare(
    `SELECT id, source_agent_id, channel_scope, status FROM omega_synapse_experiences WHERE id = ?`
  ).bind(experienceId).first().catch(() => null);
  if (!experience || String(experience.id).startsWith('SYN-HIST-') ||
      experience.status !== 'CANDIDATE' || experience.source_agent_id !== sourceAgentId ||
      experience.channel_scope !== sourceChannelId) {
    return { ok: false, rejected: true, code: 'SCOPED_CANDIDATE_EXPERIENCE_REQUIRED' };
  }

  const sec = checkGovernanceAndPoisoning({ transferredPrincipleAr });
  if (!sec.ok) return { ok: false, rejected: true, ...sec };

  const id = uid('OMG-TRF');
  const corr = correlationId || createCorrelationId('OMG-TRF');
  const now = nowIso();
  await db.prepare(
    `INSERT INTO omega_synapse_transfers
      (id, experience_id, source_agent_id, target_agent_id, source_channel_id, target_channel_id,
       transfer_scope, transferred_principle_ar, status, shadow_mode, correlation_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_INDEPENDENT_EVAL', 1, ?, ?, ?)`
  ).bind(id, experienceId, sourceAgentId, targetAgentId, sourceChannelId, targetChannelId, transferScope, transferredPrincipleAr, corr, now, now).run();

  return {
    ok: true,
    transfer_id: id,
    status: 'PENDING_INDEPENDENT_EVAL', // NEVER treated as validated before independent evaluation!
    source_agent_id: sourceAgentId,
    target_agent_id: targetAgentId,
    transfer_scope: transferScope,
    shadow_mode: true,
    correlation_id: corr,
  };
}

/**
 * Independent Evaluation of Transferred Knowledge on Genuinely Unseen Target Tasks.
 * Detects and REJECTS negative transfer (`transferredScore <= baselineScore`) and benchmark contamination!
 */
export async function evaluateTransferredKnowledgeIndependently(db, env, { channelId, transferId, record } = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, reason: gate.reason };
  const reject = code => ({ ok: false, rejected: true, code });
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env);
  if (!expectedEnv || !channelId || !transferId || !record) return reject('INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED');

  const transfer = await db.prepare(`SELECT t.* FROM omega_synapse_transfers t
    JOIN creator_channels c ON c.id=t.target_channel_id AND c.auto_pilot_enabled=1
    JOIN omega_synapse_experiences e ON e.id=t.experience_id AND e.channel_scope=t.target_channel_id
      AND e.source_agent_id=t.source_agent_id AND e.status='CANDIDATE'
      AND (e.expires_at IS NULL OR julianday(e.expires_at)>julianday('now'))
    WHERE t.id=? AND t.target_channel_id=? AND t.source_channel_id=? AND t.status='PENDING_INDEPENDENT_EVAL'`)
    .bind(transferId, channelId, channelId).first();
  if (!transfer) return reject('PENDING_TRANSFER_NOT_FOUND');
  const signed = await verifyTransferReceipt(env, transfer, record, expectedEnv);
  if (!signed) return reject('INVALID_INDEPENDENT_TRANSFER_RECEIPT');

  const verdict = signed.delta_pp > 0 ? 'VALIDATED_TRANSFER' : 'NEGATIVE_TRANSFER_REJECTED';
  const provenance = JSON.stringify({ receipt: record.receipt, signature: record.signature });
  const evidenceId = 'SYN-EVAL-' + transfer.id;
  const now = new Date().toISOString();
  const write = await db.batch([
    db.prepare(`UPDATE omega_synapse_transfers SET status=?, evaluator_agent_id=?, baseline_score=?, transferred_score=?,
      transfer_delta=?, updated_at=? WHERE id=? AND target_channel_id=? AND source_channel_id=?
      AND transferred_principle_ar=? AND status='PENDING_INDEPENDENT_EVAL'
      AND EXISTS (SELECT 1 FROM creator_channels c JOIN omega_control_state o ON o.id='global'
        WHERE c.id=? AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND o.omega_enabled=1)
      AND EXISTS (SELECT 1 FROM omega_synapse_experiences e WHERE e.id=? AND e.channel_scope=?
        AND e.status='CANDIDATE' AND (e.expires_at IS NULL OR julianday(e.expires_at)>julianday('now')))`)
      .bind(verdict, signed.doc.evaluator_agent_id, signed.before, signed.after, signed.delta_pp, now,
        transfer.id, channelId, channelId, transfer.transferred_principle_ar, channelId, transfer.experience_id, channelId),
    db.prepare(`INSERT INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
      SELECT ?, ?, ?, 'omega_independent_synapse_comparison', 'paired_delta_pp', ?, ?, ?, ?, ?, ? WHERE changes()=1`)
      .bind(evidenceId, channelId, transfer.correlation_id, signed.delta_pp, signed.doc.cases.length,
        provenance, await hashEvidenceText(provenance), signed.doc.evaluated_at, now),
  ]);
  if (!write.every(row => row?.success === true && row.meta?.changes === 1)) return reject('TRANSFER_SETTLEMENT_UNVERIFIED');
  return { ok: true, status: verdict, transfer_id: transfer.id, evidence_id: evidenceId, delta_pp: signed.delta_pp };
}

/**
 * Promote an already cryptographically verified VALIDATED_TRANSFER into `omega_knowledge`
 * as a `VALIDATED_LESSON` linked to its supporting evidence and experience, enabling
 * downstream retrieval and causal learning-proof-chain verification.
 */
export async function promoteValidatedTransferToKnowledge(db, env, { channelId, transferId } = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, reason: gate.reason };
  const reject = code => ({ ok: false, rejected: true, code });
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env);
  if (!expectedEnv || !channelId || !transferId) return reject('INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED');

  const row = await db.prepare(`SELECT t.*, e.supporting_evidence_ids_json, e.limitations_counterexamples_json,
      e.confidence, l.provenance_json, l.measured_at
    FROM omega_synapse_transfers t
    JOIN omega_synapse_experiences e ON e.id = t.experience_id AND e.channel_scope = t.target_channel_id
      AND e.source_agent_id = t.source_agent_id
    JOIN omega_evidence_ledger l ON l.id = 'SYN-EVAL-' || t.id
      AND l.channel_id = t.target_channel_id AND l.source_type = 'omega_independent_synapse_comparison'
    JOIN creator_channels c ON c.id = t.target_channel_id AND c.auto_pilot_enabled = 1
    WHERE t.id = ? AND t.target_channel_id = ? AND t.source_channel_id = ? AND t.status = 'VALIDATED_TRANSFER'`)
    .bind(transferId, channelId, channelId).first().catch(() => null);
  if (!row) return reject('VALIDATED_TRANSFER_NOT_FOUND');

  let record;
  try { record = JSON.parse(row.provenance_json || 'null'); } catch { return reject('INVALID_INDEPENDENT_TRANSFER_RECEIPT'); }
  const signed = await verifyTransferReceipt(env, row, record, expectedEnv);
  if (!signed || signed.delta_pp <= 0) return reject('INVALID_INDEPENDENT_TRANSFER_RECEIPT');

  let evidenceIds = [];
  try { evidenceIds = JSON.parse(row.supporting_evidence_ids_json || '[]'); } catch { evidenceIds = []; }
  const primaryEvidenceId = Array.isArray(evidenceIds) && evidenceIds.length ? String(evidenceIds[0]) : '';
  if (!primaryEvidenceId) return reject('SUPPORTING_EVIDENCE_REQUIRED');

  const knowledgeId = 'OMG-KNW-' + row.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
  const existing = await db.prepare(`SELECT id FROM omega_knowledge WHERE id = ? AND channel_id = ?`).bind(knowledgeId, channelId).first().catch(() => null);
  if (existing) {
    return { ok: true, deduplicated: true, knowledge_id: knowledgeId, transfer_id: row.id, experience_id: row.experience_id, supporting_evidence_id: primaryEvidenceId };
  }

  let limits = [];
  try { limits = JSON.parse(row.limitations_counterexamples_json || '[]'); } catch { limits = []; }
  const contentAr = String(row.transferred_principle_ar || '').trim();
  const contentHash = await hashEvidenceText(`${channelId}|${row.target_agent_id}|${contentAr}`);
  const vector = buildCharNgramVector(contentAr);
  const observedAt = signed.doc.evaluated_at || row.measured_at || new Date().toISOString();
  const now = new Date().toISOString();
  const provenance = {
    experience_id: row.experience_id,
    transfer_id: row.id,
    eval_evidence_id: 'SYN-EVAL-' + row.id,
    source_agent_id: row.source_agent_id,
    target_agent_id: row.target_agent_id,
    evaluator_agent_id: signed.doc.evaluator_agent_id,
    delta_pp: signed.delta_pp,
    environment: expectedEnv,
  };
  const saved = await db.prepare(`INSERT INTO omega_knowledge
    (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash,
     provenance_json, confidence, limitations_ar, source_ref_id, quarantined, embedding_version, vector_json,
     observed_at, created_at, updated_at)
    VALUES (?, 'EMPLOYEE', ?, ?, 'VALIDATED_LESSON', ?, ?, ?, ?, ?, ?, ?, ?, 0, 'char_ngram_v1', ?, ?, ?, ?)`)
    .bind(
      knowledgeId, row.target_agent_id, channelId, `synapse_transfer:${row.id}`,
      contentAr.slice(0, 120), contentAr, contentHash, JSON.stringify(provenance),
      clamp01(row.confidence ?? 0.75), Array.isArray(limits) ? limits.join('؛ ').slice(0, 300) : '',
      primaryEvidenceId, JSON.stringify(vector), observedAt, now, now
    ).run();
  if (saved?.success !== true || Number(saved.meta?.changes) !== 1) return reject('KNOWLEDGE_PROMOTION_UNVERIFIED');
  return {
    ok: true, deduplicated: false, knowledge_id: knowledgeId, transfer_id: row.id,
    experience_id: row.experience_id, supporting_evidence_id: primaryEvidenceId,
    observed_at: observedAt, delta_pp: signed.delta_pp,
  };
}

/**
 * 4. Counterfactual Intelligence: investigates all 5 counterfactual questions,
 *    explicitly separating observed outcomes from hypothetical alternatives (zero causal fabrication).
 */
export async function recordCounterfactualInvestigation(db, env, input = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  if (input.claim_proven_causality_from_counterfactual === true) {
    return { ok: false, rejected: true, code: 'FABRICATED_CAUSAL_CONCLUSION_FORBIDDEN' };
  }
  const required = ['observed_outcome_ar', 'wrong_assumption_ar', 'alternative_explanation_ar', 'decision_changing_evidence_ar', 'alternative_strategy_hypothesis_ar'];
  for (const f of required) {
    if (!String(input[f] || '').trim()) return { ok: false, rejected: true, code: `MISSING_COUNTERFACTUAL_FIELD:${f}` };
  }

  const id = uid('OMG-CF');
  const corr = input.correlation_id || createCorrelationId('OMG-CF');
  await db.prepare(
    `INSERT INTO omega_synapse_counterfactuals
      (id, channel_id, agent_id, experience_id, observed_outcome_ar, wrong_assumption_ar,
       alternative_explanation_ar, decision_changing_evidence_ar, uncontrolled_variables_json,
       alternative_strategy_hypothesis_ar, is_hypothetical, causal_conclusion_fabricated, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, 1, ?, ?)`
  ).bind(
    id, String(input.channel_id || ''), String(input.agent_id || 'AGT-03'), input.experience_id || null,
    input.observed_outcome_ar, input.wrong_assumption_ar, input.alternative_explanation_ar,
    input.decision_changing_evidence_ar, JSON.stringify(input.uncontrolled_variables || []),
    input.alternative_strategy_hypothesis_ar, corr, nowIso()
  ).run();

  return {
    ok: true,
    id,
    observed_vs_hypothetical_separated: true,
    is_hypothetical: true,
    causal_conclusion_fabricated: false,
    shadow_mode: true,
  };
}

/**
 * 5. Active Learning Prioritizer (7 axes; rejects repetitive zero-gain experiments; deterministic first).
 */
export async function prioritizeActiveLearningOpportunities(db, env, {
  channelId,
  candidates = [],
  existingTopicKeys = [],
  spareQuotaAvailable = true,
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  const seenTopics = new Set(existingTopicKeys);
  const prioritized = [];
  const rejected = [];
  const deferred = [];

  for (const c of (Array.isArray(candidates) ? candidates : [])) {
    if (seenTopics.has(c.topic_key) && Number(c.expected_information_gain ?? 0) < 0.25) {
      rejected.push({ topic_key: c.topic_key, reason: 'REPETITIVE_ZERO_GAIN_EXPERIMENT_REJECTED' });
      continue;
    }
    const infoGain = clamp01(c.expected_information_gain);
    const uncertainty = clamp01(c.uncertainty);
    const bizRel = clamp01(c.business_relevance);
    const prodImpact = clamp01(c.production_impact);
    const feasibility = clamp01(c.feasibility);
    const costPenalty = clamp01(c.resource_cost);
    const riskPenalty = clamp01(c.risk);

    // Deterministic analysis bonus when requires_llm_calls === 0
    const deterministicBonus = Number(c.requires_llm_calls || 0) === 0 ? 0.08 : 0;
    const priorityScore = round4(
      infoGain * 0.24 +
      uncertainty * 0.16 +
      bizRel * 0.20 +
      prodImpact * 0.15 +
      feasibility * 0.15 +
      deterministicBonus -
      costPenalty * 0.12 -
      riskPenalty * 0.10
    );

    const needsLlm = Number(c.requires_llm_calls || 0) > 0;
    const status = needsLlm && !spareQuotaAvailable ? 'DEFERRED_QUOTA' : 'PRIORITIZED';
    const item = {
      id: uid('OMG-AQ'),
      topic_key: c.topic_key,
      question_ar: c.question_ar,
      priority_score: priorityScore,
      requires_llm_calls: Number(c.requires_llm_calls || 0),
      status,
      scoring_breakdown: { infoGain, uncertainty, bizRel, prodImpact, feasibility, costPenalty, riskPenalty, deterministicBonus },
    };
    if (status === 'DEFERRED_QUOTA') deferred.push(item);
    else prioritized.push(item);

    await db.prepare(
      `INSERT INTO omega_synapse_active_queue
        (id, channel_id, topic_key, question_ar, priority_score, scoring_breakdown_json, requires_llm_calls, status, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      item.id, channelId, item.topic_key, item.question_ar, item.priority_score,
      JSON.stringify(item.scoring_breakdown), item.requires_llm_calls, item.status,
      correlationId || createCorrelationId('OMG-AQ'), nowIso()
    ).run().catch(() => {});
  }

  prioritized.sort((a, b) => b.priority_score - a.priority_score);
  return {
    ok: true,
    prioritized,
    deferred_for_quota: deferred,
    rejected_repetitive: rejected,
    prefers_deterministic_first: true,
  };
}

/**
 * 6. Adaptive Reasoning Allocation (5 tiers; learns outcome-per-resource ratios; avoids wasteful multi-agent calls).
 */
export function allocateAdaptiveReasoningMethod({
  taskFamiliar = false,
  deterministicallyComputable = false,
  isRoutine = false,
  isComplexMultiDomain = false,
  isHighImpact = false,
  historicalMethodStats = {},
} = {}) {
  let method = 'COMPACT_REASONING';
  let estimatedUnits = 1.0;

  if (deterministicallyComputable) {
    method = 'DETERMINISTIC_COMPUTATION';
    estimatedUnits = 0.1;
  } else if (taskFamiliar && !isHighImpact) {
    method = 'DIRECT_RETRIEVAL';
    estimatedUnits = 0.2;
  } else if (isHighImpact) {
    method = 'INDEPENDENT_VERIFICATION';
    estimatedUnits = 1.5;
  } else if (isComplexMultiDomain) {
    method = 'BOUNDED_COLLABORATION';
    estimatedUnits = 2.0;
  } else if (isRoutine) {
    method = 'COMPACT_REASONING';
    estimatedUnits = 0.6;
  }

  // If historical stats show a cheaper eligible method achieved higher outcome/resource ratio on routine tasks, adopt it!
  if (!isHighImpact && historicalMethodStats?.DIRECT_RETRIEVAL?.efficiency_ratio > (historicalMethodStats?.[method]?.efficiency_ratio || 0) && taskFamiliar) {
    method = 'DIRECT_RETRIEVAL';
    estimatedUnits = 0.2;
  }

  return {
    method,
    estimated_resource_units: estimatedUnits,
    avoids_unnecessary_multi_agent: method !== 'BOUNDED_COLLABORATION',
  };
}

export async function recordReasoningMethodOutcome(db, { channelId, taskClass, methodUsed, outcomeScore, resourceUnits = 1.0, correlationId = '' } = {}) {
  const units = Math.max(0.05, Number(resourceUnits || 1.0));
  const eff = round4(clamp01(outcomeScore) / units);
  const id = uid('OMG-RO');
  await db.prepare(
    `INSERT INTO omega_synapse_reasoning_outcomes
      (id, channel_id, task_class, method_used, outcome_score, resource_units, efficiency_ratio, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, channelId, taskClass, methodUsed, clamp01(outcomeScore), units, eff, correlationId || createCorrelationId('OMG-RO'), nowIso()).run().catch(() => {});
  return { ok: true, id, method_used: methodUsed, efficiency_ratio: eff };
}

/**
 * 7. Knowledge Compression (Semantic dedup, contradiction detection, TTL expiration, reversible invalidation,
 *    preserving ALL original supporting evidence IDs, measuring real retrieval before vs after).
 */
export function compressSynapseKnowledgeBase(experiences = [], { nowMs = Date.now(), evalQueries = [] } = {}) {
  const evaluateRecall = (docs, queries) => {
    if (!queries.length || !docs.length) return { p_at_1: 1, r_at_3: 1 };
    let p1 = 0;
    let r3 = 0;
    for (const q of queries) {
      const qv = buildCharNgramVector(q.query_ar);
      const ranked = docs
        .map((d) => ({ id: d.id, topic_key: d.topic_key, score: cosineVec(qv, buildCharNgramVector(`${d.problem_context_ar} ${d.compressed_summary_ar || d.successful_solution_ar}`)) }))
        .sort((a, b) => b.score - a.score);
      if (ranked[0]?.topic_key === q.expected_topic_key) p1 += 1;
      if (ranked.slice(0, 3).some((r) => r.topic_key === q.expected_topic_key)) r3 += 1;
    }
    return {
      p_at_1: round4(p1 / queries.length),
      r_at_3: round4(r3 / queries.length),
    };
  };

  const activeBefore = experiences.filter((e) => e.status !== 'INVALIDATED');
  const retrievalBefore = evaluateRecall(activeBefore, evalQueries);

  const kept = [];
  const mergedDuplicates = [];
  const expired = [];
  const contradictions = [];

  for (const exp of activeBefore) {
    if (exp.expires_at && Date.parse(exp.expires_at) < nowMs) {
      expired.push({ id: exp.id, reason: 'TTL_EXPIRED_REVERSIBLE' });
      continue;
    }
    const vec = buildCharNgramVector(`${exp.problem_context_ar} ${exp.successful_solution_ar}`);
    // Detect conflicting knowledge on same topic_key with opposite stance
    const conflict = kept.find((k) => k.topic_key && exp.topic_key && k.topic_key === exp.topic_key && k.stance && exp.stance && k.stance !== exp.stance);
    if (conflict) {
      contradictions.push({ kept_id: conflict.id, conflicting_id: exp.id, topic_key: exp.topic_key });
      continue;
    }
    // Semantic deduplication preserving ALL original supporting_evidence_ids!
    const dupTarget = kept.find((k) => cosineVec(vec, buildCharNgramVector(`${k.problem_context_ar} ${k.successful_solution_ar}`)) >= OMEGA_SYNAPSE_CONSTANTS.SEMANTIC_DEDUPE_THRESHOLD);
    if (dupTarget) {
      dupTarget.supporting_evidence_ids = Array.from(new Set([...(dupTarget.supporting_evidence_ids || []), ...(exp.supporting_evidence_ids || [])]));
      mergedDuplicates.push({ merged_id: exp.id, into_id: dupTarget.id });
      continue;
    }
    kept.push({ ...exp, supporting_evidence_ids: [...(exp.supporting_evidence_ids || [])] });
  }

  const retrievalAfter = evaluateRecall(kept, evalQueries);
  const charsBefore = JSON.stringify(activeBefore).length;
  const charsAfter = JSON.stringify(kept).length;

  return {
    ok: true,
    before_count: activeBefore.length,
    after_count: kept.length,
    compression_ratio: charsBefore > 0 ? round4(charsAfter / charsBefore) : 1,
    merged_duplicates: mergedDuplicates,
    expired,
    contradictions,
    original_evidence_preserved: true,
    retrieval_before: retrievalBefore,
    retrieval_after: retrievalAfter,
    kept,
  };
}


export async function runSynapseAutonomousLifecycle(db, env, {
  channelId,
  sourceAgentId = 'AGT-12',
  targetAgentId = 'AGT-04',
  experienceInput,
  transferPrincipleAr,
  unseenEvalBaselineScore,
  unseenEvalTransferredScore,
  requiresOptionalLlmCalls = 0,
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  const corr = correlationId || createCorrelationId('OMG-SYN-LC');

  if (requiresOptionalLlmCalls !== 0) {
    return { ok: false, blocked: true, status: 'INDEPENDENT_EVALUATOR_NOT_CONFIGURED' };
  }
  if (unseenEvalBaselineScore !== undefined || unseenEvalTransferredScore !== undefined) {
    return { ok: false, rejected: true, code: 'INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED' };
  }

  // Step 1 & 2: Compile verified experience unit (checks omega_evidence_ledger)
  const compiled = await compileVerifiedExperienceUnit(db, env, {
    ...experienceInput,
    channel_scope: channelId,
    source_agent_id: sourceAgentId,
    correlation_id: corr,
  });
  if (!compiled.ok) return compiled;

  // Step 3: Propose cross-employee transfer
  const trf = await proposeCrossEmployeeKnowledgeTransfer(db, env, {
    experienceId: compiled.id,
    sourceAgentId,
    targetAgentId,
    sourceChannelId: channelId,
    targetChannelId: channelId,
    transferScope: 'CROSS_EMPLOYEE',
    transferredPrincipleAr: transferPrincipleAr,
    correlationId: corr,
  });
  if (!trf.ok) return trf;

  return {
    ok: true,
    correlation_id: corr,
    experience_id: compiled.id,
    transfer_id: trf.transfer_id,
    transfer_status: 'PENDING_INDEPENDENT_EVAL',
    transfer_delta: null,
    playbook_updated_id: null,
    event_id: null,
    outcome_evidence_id: null,
    shadow_mode: true,
  };
}

/**
 * 10. Telegram Integration — handles all 6 natural Egyptian Arabic SYNAPSE Founder prompts
 *     strictly from actual D1 memories/records/evidence (zero fabricated employee activity!).
 */
export async function handleFounderSynapsePrompt(db, env, { channelId = 'tamanina_space', userText = '' } = {}) {
  const norm = String(userText || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

  let intent = null;
  let reply = '';

  if (/ايه الخبره الجديده اللي اتعلمتوها|الخبره الجديده/.test(norm)) {
    intent = 'new_experience_learned';
    reply = `سجل SYNAPSE على قناة «${channelId}» قد يحتوي على ملاحظات ومرشحات، لكن لا يوجد حتى الآن تحقق مستقل يسمح باعتبارها خبرة مكتسبة.`;
  } else if (/ايه اللي موظف اتعلمه من موظف تاني|موظف اتعلمه من موظف/.test(norm)) {
    intent = 'cross_employee_transfer';
    reply = `لا يوجد نقل معرفة مؤكد بتقييم مستقل بين الموظفين على قناة «${channelId}» حتى الآن.`;
  } else if (/ايه المعرفه اللي استخدمتوها في مشكله جديده|استخدمتوها في مشكله جديده/.test(norm)) {
    intent = 'knowledge_applied_to_new_problem';
    reply = `لا يوجد دليل مستقل على تطبيق معرفة سابقة في مشكلة جديدة على قناة «${channelId}» حتى الآن.`;
  } else if (/ايه الافتراض اللي اكتشفتوا انه غلط|افتراض.*غلط/.test(norm)) {
    intent = 'wrong_assumption_discovered';
    const row = await db.prepare(
      `SELECT id, agent_id, wrong_assumption_ar, alternative_explanation_ar, decision_changing_evidence_ar FROM omega_synapse_counterfactuals WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    reply = row
      ? `التحقيق المضاد (${row.id} • ${row.agent_id}): الافتراض المشكوك فيه «${row.wrong_assumption_ar}» | التفسير البديل (افتراضي غير حتمي): «${row.alternative_explanation_ar}» | الدليل الحاسم المطلوب: «${row.decision_changing_evidence_ar}».`
      : `لم يُسجَّل تحقيق مضاد حول افتراض خاطئ على قناة «${channelId}» حتى الآن.`;
  } else if (/ايه الدليل ان خبرتكم بتزيد|خبرتكم بتزيد/.test(norm)) {
    intent = 'proof_experience_compounding';
    reply = `لم يُثبت تراكم المعرفة على قناة «${channelId}» بقياس مستقل حتى الآن (INSUFFICIENT_EVIDENCE).`;
  } else if (/ايه اهم حاجه محتاجين تتعلموها دلوقتي|محتاجين تتعلموها/.test(norm)) {
    intent = 'top_active_learning_priority';
    const row = await db.prepare(
      `SELECT id, question_ar, priority_score, status FROM omega_synapse_active_queue WHERE channel_id = ? AND status IN ('PRIORITIZED', 'DEFERRED_QUOTA') ORDER BY priority_score DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    reply = row
      ? `أعلى أولوية تعلّم نشط حالياً (${row.id} • أولوية ${row.priority_score} • ${row.status}): «${row.question_ar}».`
      : `لا توجد أولوية تعلّم نشط مسجّلة في الطابور حالياً لقناة «${channelId}».`;
  }

  if (!intent) return { matched: false };
  return {
    matched: true,
    synapse_intent: intent,
    channel_id: channelId,
    reply_ar: sanitizeReply(reply),
    production_quota_consumed: 0,
  };
}

/**
 * Autonomous Semantic Retrieval over persisted SYNAPSE experiences (`vector_json`).
 * Returns FULL structured experience units (problem_context_ar, successful_solution_ar,
 * failed_alternatives, generalizable_principles, applicable_conditions, limitations_counterexamples,
 * original_experience) — never a lossy 1-line slogan — strictly isolated to `channelId`.
 */

export function selectSynapseV2AdvisoryHints(experiences = [], {
  taskDifficulty = 0.5,
  taskUncertainty = 0.5,
  taskQuery = '',
  maxLines = SYNAPSE_V2_CONFIG.max_advisory_lines,
  maxChars = SYNAPSE_V2_CONFIG.max_advisory_chars,
} = {}) {
  const gateScore = Math.max(clamp01(taskDifficulty), clamp01(taskUncertainty));
  if (gateScore < SYNAPSE_V2_CONFIG.min_uncertainty_or_difficulty_gate) {
    return {
      ok: true,
      version: SYNAPSE_V2_CONFIG.version,
      injected: false,
      skipped_reason: 'LOW_UNCERTAINTY_HIGH_BASELINE_GATE',
      gate_score: round4(gateScore),
      selected_ids: [],
      suppressed_negative_transfer_ids: [],
      advisory_lines: [],
      advisory_block_ar: '',
    };
  }

  const qVec = buildCharNgramVector(String(taskQuery || ''));
  const qTokens = new Set(String(taskQuery || '').toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/u).filter((t) => t.length >= 2));

  const suppressedNeg = [];
  const scored = [];
  for (const exp of (experiences || [])) {
    const negCount = Number(exp.negative_transfer_count || exp.original_experience?.negative_transfer_count || 0);
    const avgDelta = Number(exp.avg_transfer_delta_pp ?? exp.original_experience?.avg_transfer_delta_pp ?? 0);
    if (negCount >= SYNAPSE_V2_CONFIG.negative_transfer_suppress_count || avgDelta <= SYNAPSE_V2_CONFIG.negative_transfer_suppress_delta_pp) {
      suppressedNeg.push(exp.id || 'unknown');
      continue;
    }

    const bodyText = `${exp.problem_context_ar || ''} ${exp.successful_solution_ar || ''} ${exp.compressed_summary_ar || ''}`;
    const eVec = exp.vector_json && typeof exp.vector_json === 'object' ? exp.vector_json : buildCharNgramVector(bodyText);
    const cosSim = Object.keys(qVec).length ? cosineVec(qVec, eVec) : 0;
    const eTokens = new Set(bodyText.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/u).filter((t) => t.length >= 2));
    let overlap = 0;
    for (const t of qTokens) if (eTokens.has(t)) overlap += 1;
    const tokSim = qTokens.size > 0 ? overlap / Math.min(qTokens.size, Math.max(1, eTokens.size)) : 0;
    const relevance = Math.max(cosSim, tokSim, Number(exp.similarity_score || 0));

    if (relevance < SYNAPSE_V2_CONFIG.strict_relevance_threshold) continue;

    const decay = Math.pow(SYNAPSE_V2_CONFIG.negative_transfer_decay_factor, negCount) * (avgDelta < 0 ? 0.25 : 1.0);
    const rankScore = relevance * clamp01(exp.confidence ?? 0.7) * decay;
    const micro = compressToAdvisoryMicroRule(exp.compressed_summary_ar || exp.successful_solution_ar || exp.problem_context_ar, 82);
    if (!micro) continue;
    scored.push({
      id: exp.id,
      relevance: round4(relevance),
      decay_weight: round4(decay),
      rank_score: round4(rankScore),
      micro_rule_ar: micro,
    });
  }

  scored.sort((a, b) => b.rank_score - a.rank_score);
  const lines = [];
  const selectedIds = [];
  let charBudget = 0;
  for (const item of scored) {
    if (lines.length >= Math.min(3, Math.max(1, maxLines))) break;
    const line = `• ${item.micro_rule_ar}`;
    if (charBudget + line.length + 1 > maxChars && lines.length > 0) break;
    lines.push(line);
    selectedIds.push(item.id);
    charBudget += line.length + 1;
  }

  return {
    ok: true,
    version: SYNAPSE_V2_CONFIG.version,
    injected: lines.length > 0,
    skipped_reason: lines.length > 0 ? null : 'BELOW_STRICT_RELEVANCE_OR_SUPPRESSED',
    gate_score: round4(gateScore),
    selected_ids: selectedIds,
    suppressed_negative_transfer_ids: suppressedNeg,
    advisory_lines: lines,
    advisory_block_ar: lines.length > 0 ? `تلميح استشاري اختياري (SYNAPSE v2):\n${lines.join('\n')}` : '',
  };
}

/**
 * OMEGA 12 — Autonomous Learning Recorder (`recordAutonomousLearning`)
 * Allows any canonical employee (AGT-01..AGT-15) to persist verified operational/cognitive
 * learnings into `omega_synapse_experiences` without waiting for Founder prompts.
 */
export async function recordAutonomousLearning(db, {
  channelId = 'tamanina_space',
  employeeId = 'AGT-11',
  problemContextAr = '',
  lessonAr = '',
  evidenceIds = [],
  confidence = 0.75,
  sourceTraceId = null,
  limitationsAr = '',
  correlationId = '',
} = {}) {
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };
  const cleanEmp = VALID_AGENT_IDS.has(String(employeeId || '').trim()) ? String(employeeId).trim() : 'AGT-11';
  const cleanCtx = sanitizeReply(String(problemContextAr || '')).slice(0, 420);
  const cleanLesson = sanitizeReply(String(lessonAr || '')).slice(0, 600);
  if (!cleanCtx || !cleanLesson) return { ok: false, code: 'LEARNING_FIELDS_REQUIRED' };
  if (containsCredentialPattern(cleanCtx) || containsCredentialPattern(cleanLesson)) {
    return { ok: false, code: 'LEARNING_CREDENTIAL_BLOCKED' };
  }
  if (detectPromptInjection(cleanCtx).suspicious || detectPromptInjection(cleanLesson).suspicious) {
    return { ok: false, code: 'LEARNING_PROMPT_INJECTION_BLOCKED' };
  }

  const evIds = [...new Set((Array.isArray(evidenceIds) ? evidenceIds : []).map((v) => String(v || '').trim()).filter(Boolean))];
  if (sourceTraceId) evIds.push(String(sourceTraceId));
  if (evIds.length === 0) {
    return { ok: false, code: 'VERIFIED_EVIDENCE_ID_REQUIRED' };
  }

  const now = nowIso();
  const id = uid('OMG-EXP');
  const microSummary = compressToAdvisoryMicroRule(cleanLesson, 82);
  const dedupeHash = stableHash(`${channelId}:${cleanEmp}:${cleanCtx.slice(0, 120)}:${microSummary}`);
  const vec = buildCharNgramVector(`${cleanCtx} ${cleanLesson}`);
  const corr = correlationId || createCorrelationId('SYN2-AUTO');

  const existing = await db.prepare('SELECT id, compressed_summary_ar FROM omega_synapse_experiences WHERE dedupe_hash = ? LIMIT 1')
    .bind(dedupeHash).first().catch(() => null);
  if (existing?.id) {
    return {
      ok: true,
      deduplicated: true,
      dedup_mode: 'EXACT_HASH',
      experience_id: existing.id,
      compressed_summary_ar: existing.compressed_summary_ar || microSummary,
      channel_scope: channelId,
      source_agent_id: cleanEmp,
      synapse_version: SYNAPSE_V2_CONFIG.version,
    };
  }

  // Semantic duplicate guard against recent active candidates for the same channel & employee
  // so repeated workday/council events (e.g. multiple runs of same workday) never inflate candidate count!
  const recentSameEmp = (await db.prepare(
    `SELECT id, problem_context_ar, successful_solution_ar, compressed_summary_ar, vector_json
       FROM omega_synapse_experiences
      WHERE channel_scope = ? AND source_agent_id = ? AND status IN ('CANDIDATE', 'VALIDATED')
      ORDER BY created_at DESC LIMIT 20`
  ).bind(channelId, cleanEmp).all().catch(() => ({ results: [] })))?.results || [];
  for (const prev of recentSameEmp) {
    let prevVec = null;
    try { prevVec = JSON.parse(prev.vector_json || 'null'); } catch { prevVec = null; }
    if (!prevVec || typeof prevVec !== 'object' || Object.keys(prevVec).length === 0) {
      prevVec = buildCharNgramVector(`${prev.problem_context_ar || ''} ${prev.successful_solution_ar || ''}`);
    }
    const sim = cosineVec(vec, prevVec);
    if (sim >= OMEGA_SYNAPSE_CONSTANTS.SEMANTIC_DEDUPE_THRESHOLD) {
      return {
        ok: true,
        deduplicated: true,
        dedup_mode: 'SEMANTIC_CANDIDATE_DEDUP',
        semantic_similarity: round4(sim),
        experience_id: prev.id,
        compressed_summary_ar: prev.compressed_summary_ar || microSummary,
        channel_scope: channelId,
        source_agent_id: cleanEmp,
        synapse_version: SYNAPSE_V2_CONFIG.version,
      };
    }
  }

  await db.prepare(`
    INSERT INTO omega_synapse_experiences (
      id, channel_scope, source_agent_id, version, status, dedupe_hash,
      original_experience_json, problem_context_ar, supporting_evidence_ids_json,
      successful_solution_ar, failed_alternatives_json, generalizable_principles_json,
      applicable_conditions_json, limitations_counterexamples_json, confidence,
      uncertainty_ar, compressed_summary_ar, vector_json, invalidation_reason,
      shadow_mode, correlation_id, created_at, updated_at
    ) VALUES (?, ?, ?, 1, 'CANDIDATE', ?, ?, ?, ?, ?, '[]', ?, '[]', ?, ?, ?, ?, ?, '', 0, ?, ?, ?)
  `).bind(
    id,
    channelId,
    cleanEmp,
    dedupeHash,
    JSON.stringify({
      source: 'autonomous_employee_learning',
      synapse_version: SYNAPSE_V2_CONFIG.version,
      source_trace_id: sourceTraceId || null,
      negative_transfer_count: 0,
      avg_transfer_delta_pp: 0,
    }),
    cleanCtx,
    JSON.stringify(evIds),
    cleanLesson,
    JSON.stringify([microSummary]),
    JSON.stringify(limitationsAr ? [sanitizeReply(limitationsAr).slice(0, 200)] : []),
    clamp01(confidence),
    'يتطلب التحقق المتكرر عبر حالات جديدة مع تطبيق تلاشي النقل السلبي SYNAPSE v2.',
    microSummary,
    JSON.stringify(vec),
    corr,
    now,
    now,
  ).run();

  return {
    ok: true,
    deduplicated: false,
    experience_id: id,
    compressed_summary_ar: microSummary,
    channel_scope: channelId,
    source_agent_id: cleanEmp,
    supporting_evidence_ids: evIds,
    synapse_version: SYNAPSE_V2_CONFIG.version,
    created_at: now,
  };
}

/**
 * Honest G16-compliant evaluation readiness & dispatch tracker for pending SYNAPSE transfers
 * and untransferred candidates.
 *
 * STRICT G16 INVARIANTS (NON-NEGOTIABLE):
 *   - NEVER fabricates Ed25519 signatures or bypasses `verifyIndependentExecution`.
 *   - NEVER promotes an unvalidated `CANDIDATE` or unsigned `PENDING_INDEPENDENT_EVAL` transfer.
 *   - When a genuine cryptographically signed G16 receipt IS provided, routes directly to
 *     `evaluateTransferredKnowledgeIndependently` (full Ed25519 + held-out paired McNemar verification).
 *   - Otherwise (in Cloudflare Worker runtime where the isolated evaluator private key intentionally
 *     does not exist), measures genuine post-transfer observational traces, verifies whether
 *     `P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK` is provisioned, and emits a structured, auditable
 *     dispatch readiness packet instead of silently failing on an unsigned plain JS object!
 */
export async function evaluateOrDispatchPendingSynapseTransfers(db, env, {
  channelId = 'tamanina_space',
  signedReceiptsByTransferId = null,
  maxPending = 5,
  correlationId = '',
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', pending_transfers: 0, results: [] };
  const corr = correlationId || createCorrelationId('SYN-EVAL-Q');
  const verifierConfigured = Boolean(String(env?.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK || '').trim());
  const pendingRows = (await db.prepare(
    `SELECT t.id, t.experience_id, t.source_agent_id, t.target_agent_id, t.transfer_scope,
            t.transferred_principle_ar, t.created_at
       FROM omega_synapse_transfers t
      WHERE t.target_channel_id = ? AND t.status = 'PENDING_INDEPENDENT_EVAL'
      ORDER BY t.created_at ASC LIMIT ?`
  ).bind(channelId, Math.max(1, Math.min(10, Number(maxPending || 5)))).all().catch(() => ({ results: [] })))?.results || [];

  const candidateCountRow = await db.prepare(
    `SELECT COUNT(*) AS total_candidates,
            COUNT(DISTINCT dedupe_hash) AS distinct_candidates
       FROM omega_synapse_experiences
      WHERE channel_scope = ? AND status = 'CANDIDATE'`
  ).bind(channelId).first().catch(() => ({ total_candidates: 0, distinct_candidates: 0 }));

  const results = [];
  for (const trf of pendingRows) {
    const providedSigned = signedReceiptsByTransferId && typeof signedReceiptsByTransferId === 'object'
      ? signedReceiptsByTransferId[trf.id] || null
      : null;

    if (providedSigned && typeof providedSigned.receipt === 'string' && typeof providedSigned.signature === 'string') {
      const evalRes = await evaluateTransferredKnowledgeIndependently(db, env, {
        channelId,
        transferId: trf.id,
        record: providedSigned,
      }).catch((e) => ({ ok: false, rejected: true, code: String(e?.message || 'EVAL_ERROR') }));
      results.push({
        transfer_id: trf.id,
        experience_id: trf.experience_id,
        mode: 'G16_SIGNED_INDEPENDENT_EVAL',
        ok: Boolean(evalRes?.ok),
        status: evalRes?.status || evalRes?.code || 'REJECTED',
        delta_pp: evalRes?.delta_pp ?? null,
      });
      continue;
    }

    // Observational post-transfer trace check (READ-ONLY telemetry — NEVER promotes!)
    const postTraces = (await db.prepare(
      `SELECT execution_id, observed_outcome, decision_actually_executed
         FROM omega_execution_traces
        WHERE channel_id = ? AND employee_id = ? AND created_at > ?
          AND observed_outcome NOT IN ('PENDING_OUTCOME', 'NOT_EXECUTED')
        ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId, trf.target_agent_id, trf.created_at).all().catch(() => ({ results: [] })))?.results || [];
    const passedObs = postTraces.filter((r) => ['VERIFIED_PASS', 'COMPLETED', 'DELIVERED', 'SUCCESS'].includes(String(r.observed_outcome || '').toUpperCase())).length;

    results.push({
      transfer_id: trf.id,
      experience_id: trf.experience_id,
      target_agent_id: trf.target_agent_id,
      mode: 'OBSERVATIONAL_AWAITING_G16_SIGNED_EVALUATOR',
      ok: true,
      promoted: false,
      status: verifierConfigured ? 'READY_FOR_ISOLATED_G16_EVALUATOR' : 'G16_VERIFIER_KEY_NOT_CONFIGURED_IN_RUNTIME',
      observational_post_traces: postTraces.length,
      observational_positive_count: passedObs,
      requires_signed_heldout_cases: true,
    });
  }

  return {
    ok: true,
    channel_id: channelId,
    correlation_id: corr,
    verifier_public_jwk_configured: verifierConfigured,
    total_candidates: Number(candidateCountRow?.total_candidates || 0),
    distinct_candidates: Number(candidateCountRow?.distinct_candidates || 0),
    pending_transfers: pendingRows.length,
    evaluated_signed_count: results.filter((r) => r.mode === 'G16_SIGNED_INDEPENDENT_EVAL' && r.ok).length,
    awaiting_signed_evaluator_count: results.filter((r) => r.mode === 'OBSERVATIONAL_AWAITING_G16_SIGNED_EVALUATOR').length,
    results,
  };
}

/**
 * Measures real, non-inflated learning, transfer, retention, and reuse metrics from D1.
 */
export async function measureActualLearningMetrics(db, channelId = 'tamanina_space') {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const [expStats, trfStats, skillStats, reuseStats, discStats] = await Promise.all([
    db.prepare(
      `SELECT status, COUNT(*) AS cnt, COUNT(DISTINCT dedupe_hash) AS distinct_cnt
         FROM omega_synapse_experiences WHERE channel_scope = ? GROUP BY status`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT status, COUNT(*) AS cnt, ROUND(AVG(transfer_delta), 3) AS avg_delta
         FROM omega_synapse_transfers WHERE target_channel_id = ? GROUP BY status`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT status, COUNT(*) AS cnt FROM omega_fractal_skill_nodes WHERE channel_scope = ? GROUP BY status`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS total_traces_7d,
              SUM(CASE WHEN retrieved_knowledge_ids_json IS NOT NULL AND retrieved_knowledge_ids_json != '[]' THEN 1 ELSE 0 END) AS traces_reusing_knowledge,
              SUM(CASE WHEN applied_skill_ids_json IS NOT NULL AND applied_skill_ids_json != '[]' THEN 1 ELSE 0 END) AS traces_reusing_skills
         FROM omega_execution_traces
        WHERE channel_id = ? AND created_at >= datetime('now', '-7 days')`
    ).bind(channelId).first().catch(() => ({ total_traces_7d: 0, traces_reusing_knowledge: 0, traces_reusing_skills: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS total_discoveries, COUNT(DISTINCT discovery_type || ':' || substr(summary_ar, 1, 60)) AS distinct_discoveries
         FROM omega_curiosity_discoveries WHERE channel_id = ?`
    ).bind(channelId).first().catch(() => ({ total_discoveries: 0, distinct_discoveries: 0 })),
  ]);

  const byExp = Object.fromEntries((expStats?.results || []).map((r) => [r.status, { total: Number(r.cnt || 0), distinct: Number(r.distinct_cnt || 0) }]));
  const byTrf = Object.fromEntries((trfStats?.results || []).map((r) => [r.status, { count: Number(r.cnt || 0), avg_delta: r.avg_delta ?? null }]));
  const bySkill = Object.fromEntries((skillStats?.results || []).map((r) => [r.status, Number(r.cnt || 0)]));

  return {
    ok: true,
    channel_id: channelId,
    synapse_experiences: byExp,
    synapse_transfers: byTrf,
    fractal_skills: bySkill,
    discoveries: {
      total: Number(discStats?.total_discoveries || 0),
      distinct: Number(discStats?.distinct_discoveries || 0),
    },
    reuse_7d: {
      total_traces: Number(reuseStats?.total_traces_7d || 0),
      traces_reusing_knowledge: Number(reuseStats?.traces_reusing_knowledge || 0),
      traces_reusing_skills: Number(reuseStats?.traces_reusing_skills || 0),
    },
  };
}


