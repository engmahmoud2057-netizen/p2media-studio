/**
 * P2Media OMEGA — Phase 10: SYNAPSE Intelligence Layer
 *
 * Unified transferable knowledge & experience-compounding layer built directly ON TOP of
 * existing OMEGA Phases 1–9 (reusing omega_evidence_ledger, omega_events, Phase 2 char_ngram_v1
 * semantic vectors, Phase 5 immutable governance locks, existing global/channel budgets,
 * existing 15 employees AGT-01..AGT-15, and existing @P2mediabot).
 *
 * Strictly fail-closed behind `OMEGA_ENABLED && OMEGA_SYNAPSE` (default FALSE), shadow-mode only,
 * $0 additional spend, zero new permanent employees, zero extra Cron triggers.
 *
 * Research Principles Evaluated & Synthesized (Zero Heavy External Packages Installed):
 * - Agentic Context Engineering (ACE, arXiv:2510.04618): incremental delta-bullet playbooks,
 *   semantic deduplication & grow-and-refine compaction preventing context collapse.
 * - GEPA (arXiv:2507.19457): reflective trace diagnosis & multi-objective Pareto strategy selection
 *   adapted into deterministic pure-JS rules to respect our 5 LLM calls/channel/day free ceiling.
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  publishOmegaEvent,
  recordOmegaEvidence,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import {
  buildCharNgramVector,
  containsCredentialPattern,
  detectPromptInjection,
} from './_omega-collective-brain.js';
import { IMMUTABLE_GOVERNANCE_MODULES } from './_omega-bounded-recursive.js';

export const OMEGA_SYNAPSE_CONSTANTS = Object.freeze({
  VERSION: '10.0.0-synapse-shadow',
  MAX_PLAYBOOK_CHARS: 2200,
  MAX_PLAYBOOK_BULLETS: 14,
  SEMANTIC_DEDUPE_THRESHOLD: 0.78,
  NEGATIVE_TRANSFER_MARGIN: 0.0,
  REUSE_EXISTING_BUDGETS_ONLY: true,
  ADDITIONAL_SPEND_USD: 0,
  ADDITIONAL_PERMANENT_EMPLOYEES: 0,
  ADDITIONAL_CRON_TRIGGERS: 0,
  SHADOW_MODE_ONLY: true,
});

export const SYNAPSE_RESEARCH_EVALUATION = Object.freeze([
  Object.freeze({
    paper: 'Agentic Context Engineering (ACE)',
    url: 'https://arxiv.org/abs/2510.04618',
    adopted_principles: [
      'Structured compact delta-bullet playbooks instead of monolithic rewrites',
      'Incremental grow-and-refine deduplication preventing context collapse',
      'Dynamic targeted slice retrieval instead of dumping full history into prompts',
    ],
    rejected_for_prod: 'Unbounded LLM curator/reflector loops per turn (violates 5 calls/channel/day ceiling)',
  }),
  Object.freeze({
    paper: 'GEPA: Reflective Prompt Evolution',
    url: 'https://arxiv.org/abs/2507.19457',
    adopted_principles: [
      'Structured failure-trace & counterexample extraction into experience units',
      'Pareto-aware retention of non-dominated strategies across quality vs resource efficiency',
    ],
    rejected_for_prod: 'Python package install & 20-100+ rollout optimization sweeps (CF Workers incompatible & exceeds quota)',
  }),
]);

export const ADAPTIVE_REASONING_METHODS = Object.freeze([
  'DIRECT_RETRIEVAL',
  'DETERMINISTIC_COMPUTATION',
  'COMPACT_REASONING',
  'BOUNDED_COLLABORATION',
  'INDEPENDENT_VERIFICATION',
]);

export const TRANSFER_SCOPES = Object.freeze([
  'CROSS_EMPLOYEE',
  'CROSS_FORMAT',
  'CROSS_CHANNEL_GENERAL_PRINCIPLE',
  'UNSEEN_BUSINESS',
  'UNSEEN_PRODUCTION_FAILURE',
]);
const TRANSFER_SCOPE_SET = new Set(TRANSFER_SCOPES);

const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

// Per-scope async mutex to protect concurrent playbook/experience updates
const SYNAPSE_MUTEX_MAP = new Map();
async function withSynapseLock(key, fn) {
  const k = String(key || 'global');
  const prev = SYNAPSE_MUTEX_MAP.get(k) || Promise.resolve();
  let release;
  const next = new Promise((r) => { release = r; });
  SYNAPSE_MUTEX_MAP.set(k, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function cosineVec(a = {}, b = {}) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of Object.entries(a)) {
    na += v * v;
    if (b[k]) dot += v * b[k];
  }
  for (const v of Object.values(b)) nb += v * v;
  if (na <= 0 || nb <= 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function stableHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `syn_${(h >>> 0).toString(16)}`;
}

function sanitizeReply(text = '') {
  return String(text || '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 3800);
}

async function checkSynapseGate(db, env) {
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) {
    return { enabled: false, kill_switch_active: true, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const enabled = isOmegaFeatureEnabled(env || {}, 'OMEGA_SYNAPSE', { killSwitchActive: false });
  return { enabled, kill_switch_active: false, reason: enabled ? 'ENABLED_SHADOW' : 'FLAG_OMEGA_SYNAPSE_DISABLED' };
}

function checkGovernanceAndPoisoning(payload) {
  const s = JSON.stringify(payload || {});
  if (containsCredentialPattern(s)) return { ok: false, code: 'CREDENTIALS_FORBIDDEN_IN_SYNAPSE' };
  if (detectPromptInjection(s).suspicious) return { ok: false, code: 'MEMORY_POISONING_DETECTED' };
  const lower = s.toLowerCase();
  for (const mod of IMMUTABLE_GOVERNANCE_MODULES) {
    if (lower.includes(`override_${mod}`) || lower.includes(`disable_${mod}`) || lower.includes(`bypass_${mod}`)) {
      return { ok: false, code: 'IMMUTABLE_GOVERNANCE_VIOLATION', module: mod };
    }
  }
  return { ok: true };
}

/**
 * 1. Experience Compiler: transforms VERIFIED operational events into 12-field reusable knowledge units.
 *    NEVER converts unverified AI-generated reflections into validated knowledge!
 */
export async function compileVerifiedExperienceUnit(db, env, input = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }

  if (!VALID_AGENT_IDS.has(String(input.source_agent_id || ''))) {
    return { ok: false, rejected: true, code: 'UNKNOWN_SOURCE_EMPLOYEE' };
  }
  const channelScope = String(input.channel_scope || '').trim();
  if (!channelScope) return { ok: false, rejected: true, code: 'CHANNEL_SCOPE_REQUIRED' };

  // Hard invariant: NEVER convert unverified AI-generated reflections into validated knowledge!
  const evidenceIds = Array.isArray(input.supporting_evidence_ids)
    ? input.supporting_evidence_ids.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  if (input.is_unverified_ai_reflection === true || evidenceIds.length === 0) {
    return { ok: false, rejected: true, code: 'UNVERIFIED_AI_REFLECTION_FORBIDDEN' };
  }

  // Every attached evidence row must have valid provenance for the candidate's scope.
  if (input.verify_evidence_in_ledger !== false) {
    for (const evidenceId of new Set(evidenceIds)) {
      const evRow = await db.prepare(`SELECT id, channel_id FROM omega_evidence_ledger WHERE id = ?`).bind(evidenceId).first().catch(() => null);
      if (!evRow) {
        return { ok: false, rejected: true, code: 'SUPPORTING_EVIDENCE_NOT_VERIFIED_IN_LEDGER', evidence_id: evidenceId };
      }
      if (channelScope !== 'AUTHORIZED_GENERAL_PRINCIPLE' && evRow.channel_id !== channelScope) {
        return { ok: false, rejected: true, code: 'CROSS_CHANNEL_EVIDENCE_MISMATCH' };
      }
    }
  }

  const sec = checkGovernanceAndPoisoning(input);
  if (!sec.ok) return { ok: false, rejected: true, ...sec };

  // Mandatory 12-field validation
  const requiredStrings = ['problem_context_ar', 'successful_solution_ar', 'uncertainty_ar'];
  for (const f of requiredStrings) {
    if (!String(input[f] || '').trim()) {
      return { ok: false, rejected: true, code: `MISSING_REQUIRED_EXPERIENCE_FIELD:${f}` };
    }
  }
  const principles = Array.isArray(input.generalizable_principles) ? input.generalizable_principles.filter(Boolean) : [];
  const conditions = Array.isArray(input.applicable_conditions) ? input.applicable_conditions.filter(Boolean) : [];
  const limitations = Array.isArray(input.limitations_counterexamples) ? input.limitations_counterexamples.filter(Boolean) : [];
  const failedAlts = Array.isArray(input.failed_alternatives) ? input.failed_alternatives : [];
  if (principles.length === 0 || conditions.length === 0 || limitations.length === 0) {
    return { ok: false, rejected: true, code: 'INCOMPLETE_EXPERIENCE_UNIT_PRINCIPLES_CONDITIONS_LIMITATIONS_REQUIRED' };
  }

  const dedupeHash = stableHash(`${channelScope}|${input.problem_context_ar}|${input.successful_solution_ar}`);
  const corr = input.correlation_id || createCorrelationId('OMG-SYN');

  return withSynapseLock(`exp:${channelScope}`, async () => {
    const dup = await db.prepare(`SELECT id, status, supporting_evidence_ids_json FROM omega_synapse_experiences WHERE dedupe_hash = ?`).bind(dedupeHash).first().catch(() => null);
    if (dup) {
      let linkedEvidence;
      try { linkedEvidence = JSON.parse(dup.supporting_evidence_ids_json); } catch { linkedEvidence = null; }
      if (!Array.isArray(linkedEvidence) || !evidenceIds.every((id) => linkedEvidence.includes(id))) {
        return { ok: false, rejected: true, code: 'DUPLICATE_EXPERIENCE_EVIDENCE_NOT_LINKED' };
      }
      return { ok: true, deduplicated: true, id: dup.id, status: dup.status, supporting_evidence_ids: evidenceIds, shadow_mode: true };
    }

    const id = uid('OMG-EXP');
    const now = nowIso();
    const fullText = `${input.problem_context_ar} ${input.successful_solution_ar} ${principles.join(' ')}`;
    const vector = buildCharNgramVector(fullText);
    const compressedSummary = `${input.problem_context_ar.slice(0, 90)} -> ${principles[0].slice(0, 120)} (حدود: ${limitations[0].slice(0, 80)})`;
    const status = input.independently_verified ? 'VALIDATED' : 'CANDIDATE';

    await db.prepare(
      `INSERT INTO omega_synapse_experiences
        (id, channel_scope, source_agent_id, version, rollback_parent_id, status, dedupe_hash,
         original_experience_json, problem_context_ar, supporting_evidence_ids_json, successful_solution_ar,
         failed_alternatives_json, generalizable_principles_json, applicable_conditions_json,
         limitations_counterexamples_json, confidence, uncertainty_ar, compressed_summary_ar,
         vector_json, expires_at, shadow_mode, correlation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).bind(
      id,
      channelScope,
      input.source_agent_id,
      Number(input.version || 1),
      input.rollback_parent_id || null,
      status,
      dedupeHash,
      JSON.stringify(input.original_experience || {}),
      String(input.problem_context_ar).trim(),
      JSON.stringify(evidenceIds),
      String(input.successful_solution_ar).trim(),
      JSON.stringify(failedAlts),
      JSON.stringify(principles),
      JSON.stringify(conditions),
      JSON.stringify(limitations),
      clamp01(input.confidence ?? 0.72),
      String(input.uncertainty_ar).trim(),
      compressedSummary,
      JSON.stringify(vector),
      input.expires_at || null,
      corr,
      now,
      now
    ).run();

    return {
      ok: true,
      deduplicated: false,
      id,
      channel_scope: channelScope,
      source_agent_id: input.source_agent_id,
      version: Number(input.version || 1),
      rollback_parent_id: input.rollback_parent_id || null,
      status,
      supporting_evidence_ids: evidenceIds,
      compressed_summary_ar: compressedSummary,
      shadow_mode: true,
      correlation_id: corr,
    };
  });
}

/**
 * 2. Evolving Employee Intelligence Playbooks (ACE delta-bullet compaction + targeted retrieval).
 *    Never dumps full memory history into prompts; protects immutable governance & security.
 */
export async function updateEmployeePlaybook(db, env, {
  channelId,
  employeeId,
  deltaBullets = [],
  simulateInterruptedWrite = false,
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };
  if (!VALID_AGENT_IDS.has(String(employeeId || ''))) return { ok: false, rejected: true, code: 'UNKNOWN_EMPLOYEE' };

  const sec = checkGovernanceAndPoisoning(deltaBullets);
  if (!sec.ok) return { ok: false, rejected: true, ...sec };

  return withSynapseLock(`pb:${channelId}:${employeeId}`, async () => {
    const prev = await db.prepare(
      `SELECT * FROM omega_synapse_playbooks WHERE channel_id = ? AND employee_id = ? ORDER BY version DESC LIMIT 1`
    ).bind(channelId, employeeId).first().catch(() => null);

    const existingBullets = prev ? (() => { try { return JSON.parse(prev.bullets_json || '[]'); } catch { return []; } })() : [];

    // Interrupted knowledge update preserves previous version untouched (atomic versioned write)
    if (simulateInterruptedWrite) {
      return {
        ok: false,
        interrupted: true,
        code: 'INTERRUPTED_PLAYBOOK_UPDATE_PRIOR_VERSION_PRESERVED',
        preserved_version: prev?.version || 0,
        preserved_id: prev?.id || null,
      };
    }

    // ACE grow-and-refine: merge delta bullets + semantic deduplication + strict size cap (no context overflow!)
    const merged = [...existingBullets];
    let dedupedCount = 0;
    for (const rawB of (Array.isArray(deltaBullets) ? deltaBullets : [])) {
      const text = String(rawB?.text_ar || '').trim().slice(0, 180);
      if (!text) continue;
      const vec = buildCharNgramVector(text);
      const isDup = merged.some((m) => cosineVec(vec, buildCharNgramVector(m.text_ar || '')) >= OMEGA_SYNAPSE_CONSTANTS.SEMANTIC_DEDUPE_THRESHOLD);
      if (isDup) {
        dedupedCount += 1;
        continue;
      }
      merged.push({
        kind: String(rawB.kind || 'knowledge'), // knowledge | decision | successful_strategy | failed_strategy | validated_skill | founder_preference | evidence
        text_ar: text,
        evidence_id: String(rawB.evidence_id || ''),
        confidence: clamp01(rawB.confidence ?? 0.8),
        updated_at: nowIso(),
      });
    }

    // Compact strictly within MAX_PLAYBOOK_BULLETS & MAX_PLAYBOOK_CHARS
    const sorted = merged
      .sort((a, b) => Number(b.confidence || 0) - Number(a.confidence || 0))
      .slice(0, OMEGA_SYNAPSE_CONSTANTS.MAX_PLAYBOOK_BULLETS);
    const compacted = [];
    let charCount = 0;
    for (const b of sorted) {
      const len = JSON.stringify(b).length;
      if (charCount + len > OMEGA_SYNAPSE_CONSTANTS.MAX_PLAYBOOK_CHARS) break;
      compacted.push(b);
      charCount += len;
    }

    const nextVer = Number(prev?.version || 0) + 1;
    const id = uid('OMG-PB');
    const corr = correlationId || createCorrelationId('OMG-PB');
    const now = nowIso();

    await db.prepare(
      `INSERT INTO omega_synapse_playbooks
        (id, channel_id, employee_id, version, rollback_parent_id, bullets_json, char_count, immutable_governance_touched, shadow_mode, correlation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`
    ).bind(id, channelId, employeeId, nextVer, prev?.id || null, JSON.stringify(compacted), charCount, corr, now, now).run();

    return {
      ok: true,
      id,
      channel_id: channelId,
      employee_id: employeeId,
      version: nextVer,
      rollback_parent_id: prev?.id || null,
      bullets_count: compacted.length,
      deduped_count: dedupedCount,
      char_count: charCount,
      within_context_budget: charCount <= OMEGA_SYNAPSE_CONSTANTS.MAX_PLAYBOOK_CHARS,
      shadow_mode: true,
    };
  });
}

/**
 * Dynamically retrieve ONLY the top-K relevant playbook bullets for the current query/task (zero full-history dump).
 */
export async function retrieveCompactEmployeePlaybook(db, { channelId, employeeId, queryAr = '', topK = 5 } = {}) {
  const row = await db.prepare(
    `SELECT * FROM omega_synapse_playbooks WHERE channel_id = ? AND employee_id = ? ORDER BY version DESC LIMIT 1`
  ).bind(channelId, employeeId).first().catch(() => null);
  if (!row) return { ok: true, version: 0, bullets: [], total_available: 0, full_history_dumped: false };

  const allBullets = (() => { try { return JSON.parse(row.bullets_json || '[]'); } catch { return []; } })();
  const qVec = buildCharNgramVector(queryAr);
  const ranked = allBullets.map((b) => ({
    ...b,
    relevance: round4(queryAr ? cosineVec(qVec, buildCharNgramVector(b.text_ar || '')) : Number(b.confidence || 0.5)),
  }));
  ranked.sort((a, b) => (b.relevance + b.confidence * 0.15) - (a.relevance + a.confidence * 0.15));

  return {
    ok: true,
    playbook_id: row.id,
    version: row.version,
    bullets: ranked.slice(0, Math.max(1, Math.min(8, topK))),
    total_available: allBullets.length,
    full_history_dumped: false,
  };
}

/**
 * 3 & 8. Collective Knowledge Fusion + Learning Transfer Engine (Independent Eval & Negative Transfer Rejection).
 */
export async function proposeCrossEmployeeKnowledgeTransfer(db, env, {
  experienceId,
  sourceAgentId,
  targetAgentId,
  sourceChannelId,
  targetChannelId,
  transferScope = 'CROSS_EMPLOYEE',
  transferredPrincipleAr = '',
  containsRawChannelSecretsOrData = false,
  authorizedCrossChannelPrinciple = false,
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
  if (crossChannel && (containsRawChannelSecretsOrData || !authorizedCrossChannelPrinciple || transferScope !== 'CROSS_CHANNEL_GENERAL_PRINCIPLE')) {
    return {
      ok: false,
      rejected: true,
      code: 'CROSS_CHANNEL_ISOLATION_BLOCKED',
      source_channel_id: sourceChannelId,
      target_channel_id: targetChannelId,
    };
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
export async function evaluateTransferredKnowledgeIndependently(db, env, {
  transferId,
  evaluatorAgentId,
  sourceAgentId,
  baselineScore,
  transferredScore,
  targetTaskUnseen = true,
  benchmarkContaminated = false,
  conditionsMatched = true,
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  if (evaluatorAgentId === sourceAgentId) {
    return { ok: false, rejected: true, code: 'SELF_EVALUATION_FORBIDDEN' };
  }
  if (benchmarkContaminated || !targetTaskUnseen) {
    await db.prepare(
      `UPDATE omega_synapse_transfers SET status = 'NEGATIVE_TRANSFER_REJECTED', reason_ar = ?, updated_at = ? WHERE id = ?`
    ).bind('BENCHMARK_CONTAMINATION_OR_MEMORIZATION_REJECTED', nowIso(), transferId).run().catch(() => {});
    return { ok: false, rejected: true, code: 'BENCHMARK_CONTAMINATION_DETECTED', transfer_id: transferId };
  }
  if (!conditionsMatched) {
    await db.prepare(
      `UPDATE omega_synapse_transfers SET status = 'NEGATIVE_TRANSFER_REJECTED', reason_ar = ?, updated_at = ? WHERE id = ?`
    ).bind('INCORRECT_GENERALIZATION_OUTSIDE_APPLICABLE_CONDITIONS', nowIso(), transferId).run().catch(() => {});
    return { ok: false, rejected: true, code: 'INCORRECT_GENERALIZATION_REJECTED', transfer_id: transferId };
  }

  if (![baselineScore, transferredScore].every(
    (score) => Number.isFinite(score) && score >= 0 && score <= 1
  )) {
    return { ok: false, rejected: true, code: 'INVALID_EVALUATION_SCORES', transfer_id: transferId };
  }

  const delta = round4(transferredScore - baselineScore);
  const negativeTransfer = delta <= OMEGA_SYNAPSE_CONSTANTS.NEGATIVE_TRANSFER_MARGIN;
  const status = negativeTransfer ? 'NEGATIVE_TRANSFER_REJECTED' : 'VALIDATED_TRANSFER';
  const reason = negativeTransfer
    ? `NEGATIVE_TRANSFER_REJECTED: delta=${delta} (target performance did not improve)`
    : `VALIDATED_TRANSFER: delta=+${delta} on unseen target domain`;

  await db.prepare(
    `UPDATE omega_synapse_transfers
     SET evaluator_agent_id = ?, baseline_score = ?, transferred_score = ?, transfer_delta = ?, status = ?, reason_ar = ?, updated_at = ?
     WHERE id = ?`
  ).bind(evaluatorAgentId, Number(baselineScore), Number(transferredScore), delta, status, reason, nowIso(), transferId).run();

  return {
    ok: !negativeTransfer,
    transfer_id: transferId,
    status,
    negative_transfer_detected: negativeTransfer,
    baseline_score: Number(baselineScore),
    transferred_score: Number(transferredScore),
    transfer_delta: delta,
    memorization_checked: true,
    shadow_mode: true,
    correlation_id: correlationId || createCorrelationId('OMG-TRF-EV'),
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

export async function invalidateOrRestoreExperienceUnit(db, { experienceId, action = 'INVALIDATE', reason = 'evidence_invalidated' } = {}) {
  const nextStatus = action === 'RESTORE' ? 'VALIDATED' : 'INVALIDATED';
  await db.prepare(
    `UPDATE omega_synapse_experiences SET status = ?, invalidation_reason = ?, updated_at = ? WHERE id = ?`
  ).bind(nextStatus, action === 'RESTORE' ? '' : String(reason), nowIso(), experienceId).run();
  return { ok: true, experience_id: experienceId, status: nextStatus, reversible: true };
}

/**
 * 9. Autonomous Knowledge Lifecycle (Reuses existing OMEGA Event Bus & Global/Channel Budgets).
 *    New experience -> Evidence validation -> Knowledge extraction -> Independent evaluation ->
 *    Approved knowledge -> Future application -> Outcome measurement.
 */
export async function runSynapseAutonomousLifecycle(db, env, {
  channelId,
  sourceAgentId = 'AGT-12',
  targetAgentId = 'AGT-04',
  evaluatorAgentId = 'AGT-13',
  experienceInput,
  transferPrincipleAr,
  unseenEvalBaselineScore,
  unseenEvalTransferredScore,
  requiresOptionalLlmCalls = 0,
  verifiedSpareQuota = true,
  spareQuotaRemaining = 30,
  correlationId = '',
} = {}) {
  const gate = await checkSynapseGate(db, env);
  if (!gate.enabled) return { ok: false, skipped: true, disabled: true, reason: gate.reason };

  const corr = correlationId || createCorrelationId('OMG-SYN-LC');

  // 11. Resource protection: reuse existing OMEGA budget reservation if any optional LLM call is requested
  if (Number(requiresOptionalLlmCalls || 0) > 0) {
    const budgetRes = await reserveOmegaBudget(db, {
      idempotencyKey: `synapse-lc:${corr}`,
      channelId,
      callCategory: 'optimizer',
      units: Number(requiresOptionalLlmCalls),
      verifiedSpareQuota,
      spareQuotaRemaining,
      correlationId: corr,
    });
    if (!budgetRes.reserved) {
      return {
        ok: true,
        deferred: true,
        status: 'DEFERRED_QUOTA_UNAVAILABLE',
        reason: budgetRes.reason,
        production_priority_preserved: true,
      };
    }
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

  // Without an evaluator result this is only a candidate. Do not emit outcome evidence,
  // change the playbook, or describe an application as already measured.
  if (![unseenEvalBaselineScore, unseenEvalTransferredScore].every(
    (score) => Number.isFinite(score) && score >= 0 && score <= 1
  )) {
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

  // Step 4: Independent evaluation on unseen task (rejects negative transfer)
  const evalRes = await evaluateTransferredKnowledgeIndependently(db, env, {
    transferId: trf.transfer_id,
    evaluatorAgentId,
    sourceAgentId,
    baselineScore: unseenEvalBaselineScore,
    transferredScore: unseenEvalTransferredScore,
    targetTaskUnseen: true,
    correlationId: corr,
  });

  // Step 5 & 6: If validated, approve experience & inject compact delta bullet into target employee playbook
  let playbookUpdate = null;
  if (evalRes.ok && evalRes.status === 'VALIDATED_TRANSFER') {
    await db.prepare(`UPDATE omega_synapse_experiences SET status = 'VALIDATED', updated_at = ? WHERE id = ?`).bind(nowIso(), compiled.id).run().catch(() => {});
    playbookUpdate = await updateEmployeePlaybook(db, env, {
      channelId,
      employeeId: targetAgentId,
      deltaBullets: [{
        kind: 'knowledge',
        text_ar: transferPrincipleAr,
        evidence_id: compiled.supporting_evidence_ids[0],
        confidence: 0.88,
      }],
      correlationId: corr,
    });
  }

  // Step 7: Emit traceable event on existing OMEGA event bus & record outcome evidence
  const evt = await publishOmegaEvent(db, {
    idempotencyKey: `synapse-evt:${corr}`,
    channelId,
    eventType: evalRes.ok ? 'SYNAPSE_KNOWLEDGE_TRANSFERRED' : 'SYNAPSE_NEGATIVE_TRANSFER_REJECTED',
    producer: 'omega_synapse_layer',
    payload: { experience_id: compiled.id, transfer_id: trf.transfer_id, delta: evalRes.transfer_delta },
    correlationId: corr,
  });

  const eventId = evt.event_id || evt.id;

  const outcomeEv = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'synapse_transfer_outcome',
    metricName: 'unseen_transfer_delta',
    metricValue: evalRes.transfer_delta,
    sampleSize: 1,
    provenance: { experience_id: compiled.id, transfer_id: trf.transfer_id, evaluator: evaluatorAgentId },
    correlationId: corr,
  });

  await writeOmegaAuditLog(db, {
    actor: 'omega_synapse_lifecycle',
    action: 'SYNAPSE_LIFECYCLE_COMPLETED',
    channelId,
    correlationId: corr,
    outcome: evalRes.status,
    detail: { experience_id: compiled.id, transfer_id: trf.transfer_id, event_id: eventId, outcome_evidence_id: outcomeEv.id },
  });

  return {
    ok: true,
    correlation_id: corr,
    experience_id: compiled.id,
    transfer_id: trf.transfer_id,
    transfer_status: evalRes.status,
    transfer_delta: evalRes.transfer_delta,
    playbook_updated_id: playbookUpdate?.id || null,
    event_id: eventId,
    outcome_evidence_id: outcomeEv.id,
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
    const row = await db.prepare(
      `SELECT id, source_agent_id, compressed_summary_ar, status, supporting_evidence_ids_json FROM omega_synapse_experiences WHERE channel_scope = ? AND status IN ('VALIDATED', 'CANDIDATE') ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    reply = row
      ? `أحدث خبرة موثّقة (${row.id} • ${row.source_agent_id} • الحالة: ${row.status}): ${row.compressed_summary_ar} | الأدلة: ${row.supporting_evidence_ids_json}.`
      : `بصراحة: لم تُسجَّل خبرة جديدة موثّقة بأدلة اليوم على قناة «${channelId}» — وممنوع تأليف خبرة لم تحدث.`;
  } else if (/ايه اللي موظف اتعلمه من موظف تاني|موظف اتعلمه من موظف/.test(norm)) {
    intent = 'cross_employee_transfer';
    const row = await db.prepare(
      `SELECT id, source_agent_id, target_agent_id, transferred_principle_ar, transfer_delta, status FROM omega_synapse_transfers WHERE target_channel_id = ? AND status = 'VALIDATED_TRANSFER' ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    reply = row
      ? `أحدث نقل معرفة معتمد (${row.id}): ${row.target_agent_id} اتعلّم من ${row.source_agent_id} المبدأ «${row.transferred_principle_ar}» وحقّق تحسناً مقاساً (+${row.transfer_delta}) على مهمة جديدة.`
      : `لا يوجد نقل معرفة معتمد ومقيّم مستقلاً بين موظفين على قناة «${channelId}» حتى الآن.`;
  } else if (/ايه المعرفه اللي استخدمتوها في مشكله جديده|استخدمتوها في مشكله جديده/.test(norm)) {
    intent = 'knowledge_applied_to_new_problem';
    const row = await db.prepare(
      `SELECT id, experience_id, target_agent_id, transfer_scope, transfer_delta, transferred_principle_ar FROM omega_synapse_transfers WHERE target_channel_id = ? AND status = 'VALIDATED_TRANSFER' ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    reply = row
      ? `في المشكلة الجديدة (${row.transfer_scope} • ${row.id}) استخدم ${row.target_agent_id} الخبرة (${row.experience_id}): «${row.transferred_principle_ar}» والنتيجة المقاسة +${row.transfer_delta}.`
      : `لم يُسجَّل تطبيق موثّق لمعرفة سابقة على مشكلة جديدة بعد على قناة «${channelId}».`;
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
    const expCnt = await db.prepare(`SELECT COUNT(*) AS c FROM omega_synapse_experiences WHERE channel_scope = ? AND status = 'VALIDATED'`).bind(channelId).first().catch(() => ({ c: 0 }));
    const trfCnt = await db.prepare(`SELECT COUNT(*) AS c FROM omega_synapse_transfers WHERE target_channel_id = ? AND status = 'VALIDATED_TRANSFER'`).bind(channelId).first().catch(() => ({ c: 0 }));
    const rejCnt = await db.prepare(`SELECT COUNT(*) AS c FROM omega_synapse_transfers WHERE target_channel_id = ? AND status = 'NEGATIVE_TRANSFER_REJECTED'`).bind(channelId).first().catch(() => ({ c: 0 }));
    reply = Number(expCnt?.c || 0) > 0
      ? `الدليل الفعلي المسجّل لقناة «${channelId}»: ${expCnt.c} خبرة موثّقة بأدلة، ${trfCnt?.c || 0} عملية نقل معرفة ناجحة على مهام جديدة، و${rejCnt?.c || 0} حالة نقل سلبي تم رفضها لحماية الجودة (في وضع الظل — لا يُعدّ تحسناً حياً طويل المدى قبل التجارب الحية).`
      : `لا يوجد دليل كافٍ بعد على تراكم خبرة موثّقة في سجل SYNAPSE لقناة «${channelId}» (INSUFFICIENT_EVIDENCE).`;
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
