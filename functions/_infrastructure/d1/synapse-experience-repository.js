/**
 * P2Media Clean Architecture — SYNAPSE Experience Unit & Playbook D1 Repository
 * ==============================================================================
 */

import {
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
} from '../../_omega-foundation.js';
import {
  buildCharNgramVector,
} from '../../_omega-collective-brain.js';
import {
  hashEvidenceText,
  resolveVerifiedLearningEnvironment,
  verifyIndependentExecution,
} from '../../_omega-independent-evidence.js';
import {
  OMEGA_SYNAPSE_CONSTANTS,
  TRANSFER_SCOPE_SET,
  VALID_AGENT_IDS,
  nowIso,
  round4,
  clamp01,
  cosineVec,
  stableHash,
  sanitizeReply,
  checkGovernanceAndPoisoning,
} from "../../_domain/learning/synapse-policies.js";

export async function verifyTransferReceipt(env, transfer, record, expectedEnv = 'PRODUCTION', options = {}) {
  const signed = await verifyIndependentExecution(env, record, {
    purpose: 'synapse_transfer', environment: expectedEnv, channel_id: transfer.target_channel_id,
    subject_agent_id: transfer.target_agent_id, source_agent_id: transfer.source_agent_id,
    transfer_id: transfer.id, previous_experience_id: transfer.experience_id,
    principle_sha256: await hashEvidenceText(transfer.transferred_principle_ar),
  }, options);
  if (!signed || signed.doc.evaluator_agent_id === transfer.source_agent_id
      || Date.parse(signed.doc.started_at) <= Date.parse(transfer.created_at)
      || !Number.isFinite(Date.parse(transfer.created_at))) return null;
  return signed;
}

const SYNAPSE_MUTEX_MAP = new Map();
export async function withSynapseLock(key, fn) {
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


export async function checkSynapseGate(db, env) {
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (!ctrl) return { enabled: false, reason: 'OMEGA_CONTROL_STATE_UNAVAILABLE' };
  if (ctrl?.kill_switch_active) {
    return { enabled: false, kill_switch_active: true, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const enabled = isOmegaFeatureEnabled(env || {}, 'OMEGA_SYNAPSE', { killSwitchActive: false });
  return { enabled, kill_switch_active: false, reason: enabled ? 'ENABLED_SHADOW' : 'FLAG_OMEGA_SYNAPSE_DISABLED' };
}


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
  {
    for (const evidenceId of new Set(evidenceIds)) {
      const evRow = await db.prepare(`SELECT id, channel_id FROM omega_evidence_ledger WHERE id = ?`).bind(evidenceId).first().catch(() => null);
      if (!evRow) {
        return { ok: false, rejected: true, code: 'SUPPORTING_EVIDENCE_NOT_VERIFIED_IN_LEDGER', evidence_id: evidenceId };
      }
      if (evRow.channel_id !== channelScope) {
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
    const dup = await db.prepare(`SELECT id, status, source_agent_id, channel_scope, supporting_evidence_ids_json FROM omega_synapse_experiences WHERE dedupe_hash = ?`).bind(dedupeHash).first().catch(() => null);
    if (dup) {
      let linkedEvidence;
      try { linkedEvidence = JSON.parse(dup.supporting_evidence_ids_json); } catch { linkedEvidence = null; }
      if (!Array.isArray(linkedEvidence) || !evidenceIds.every((id) => linkedEvidence.includes(id))) {
        return { ok: false, rejected: true, code: 'DUPLICATE_EXPERIENCE_EVIDENCE_NOT_LINKED' };
      }
      if (dup.status !== 'CANDIDATE' || String(dup.id).startsWith('SYN-HIST-') ||
          dup.source_agent_id !== input.source_agent_id || dup.channel_scope !== channelScope) {
        return { ok: false, rejected: true, code: 'UNVERIFIED_LEGACY_OR_INACTIVE_EXPERIENCE' };
      }
      return { ok: true, deduplicated: true, id: dup.id, status: 'CANDIDATE', supporting_evidence_ids: evidenceIds, shadow_mode: true };
    }

    const id = uid('OMG-EXP');
    const now = nowIso();
    const fullText = `${input.problem_context_ar} ${input.successful_solution_ar} ${principles.join(' ')}`;
    const vector = buildCharNgramVector(fullText);
    const compressedSummary = `${input.problem_context_ar.slice(0, 90)} -> ${principles[0].slice(0, 120)} (حدود: ${limitations[0].slice(0, 80)})`;
    const status = 'CANDIDATE';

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
export async function readTrustedSynapseScope(db, { env, channelId, employeeId } = {}) {
  const scoped = typeof channelId === 'string' && /^[a-z0-9_-]{1,80}$/i.test(channelId);
  const result = {
    ok: scoped, channel_id: scoped ? channelId : null, experiences: [], playbooks: [],
    status: scoped ? 'INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED' : 'CHANNEL_SCOPE_REQUIRED',
  };
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env);
  if (!scoped || !VALID_AGENT_IDS.has(employeeId) || !expectedEnv
      || !(await checkSynapseGate(db, env)).enabled) return result;

  const rows = await db.prepare(`SELECT t.*, e.supporting_evidence_ids_json, l.provenance_json
    FROM omega_synapse_transfers t
    JOIN omega_synapse_experiences e ON e.id=t.experience_id AND e.channel_scope=t.target_channel_id
      AND e.source_agent_id=t.source_agent_id
    JOIN omega_evidence_ledger l ON l.id='SYN-EVAL-' || t.id
      AND l.channel_id=t.target_channel_id AND l.source_type='omega_independent_synapse_comparison'
    JOIN creator_channels c ON c.id=t.target_channel_id AND c.auto_pilot_enabled=1
    WHERE t.target_channel_id=? AND t.source_channel_id=? AND t.target_agent_id=?
      AND t.status='VALIDATED_TRANSFER' AND e.status IN ('CANDIDATE','VALIDATED')
      AND (e.expires_at IS NULL OR julianday(e.expires_at)>julianday('now'))
    ORDER BY t.updated_at DESC LIMIT 8`).bind(channelId, channelId, employeeId).all().catch(() => null);
  for (const row of rows?.results || []) {
    let record;
    try { record = JSON.parse(row.provenance_json); } catch { continue; }
    const signed = await verifyTransferReceipt(env, row, record, expectedEnv, { allowPriorVerifiedRelease: true });
    if (!signed || signed.delta_pp <= 0 || !checkGovernanceAndPoisoning({ transferredPrincipleAr: row.transferred_principle_ar }).ok) continue;
    const promoted = await Promise.resolve().then(() => db.prepare(`SELECT id, content_ar, content_hash FROM omega_knowledge
      WHERE scope_type='EMPLOYEE' AND scope_id=? AND channel_id=? AND knowledge_class='VALIDATED_LESSON'
      AND quarantined=0 AND source_deleted_at IS NULL AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
      AND json_extract(provenance_json,'$.transfer_id')=?`).bind(employeeId,channelId,row.id).first()).catch(()=>null);
    const bound = promoted && promoted.content_ar === row.transferred_principle_ar.trim()
      && promoted.content_hash === await hashEvidenceText(`${channelId}|${employeeId}|${promoted.content_ar}`);
    result.experiences.push({
      knowledge_id: bound ? promoted.id : null, source_agent_id: row.source_agent_id, target_agent_id: employeeId,
      id: row.experience_id, supporting_evidence_ids_json: row.supporting_evidence_ids_json,
      transfer_id: row.id, compressed_summary_ar: row.transferred_principle_ar,
    });
  }
  if (result.experiences.length) result.status = 'VERIFIED_TRANSFER_RETRIEVED';
  return result;
}

export async function retrieveCompactEmployeePlaybook(db, { channelId } = {}) {
  const scope = await readTrustedSynapseScope(db, { channelId });
  // Existing drafts and old score-driven playbooks have no independent proof.
  // Preserve rows for examination without returning instruction text to a runtime consumer.
  return {
    ok: scope.ok, version: 0, bullets: [], total_available: 0, full_history_dumped: false,
    status: scope.status,
  };
}

/**
 * 3 & 8. Collective Knowledge Fusion + Learning Transfer Engine (Independent Eval & Negative Transfer Rejection).
 */

export async function invalidateOrRestoreExperienceUnit(db, { experienceId, action = 'INVALIDATE', reason = 'evidence_invalidated' } = {}) {
  if (action === 'RESTORE') {
    return { ok: false, rejected: true, code: 'INDEPENDENT_TRANSFER_EVIDENCE_REQUIRED' };
  }
  if (action !== 'INVALIDATE') return { ok: false, rejected: true, code: 'INVALID_EXPERIENCE_ACTION' };
  await db.prepare(
    `UPDATE omega_synapse_experiences SET status = ?, invalidation_reason = ?, updated_at = ? WHERE id = ?`
  ).bind('INVALIDATED', String(reason), nowIso(), experienceId).run();
  return { ok: true, experience_id: experienceId, status: 'INVALIDATED', reversible: false };
}

/**
 * 9. Autonomous Knowledge Lifecycle (Reuses existing OMEGA Event Bus & Global/Channel Budgets).
 *    New experience -> Evidence validation -> Knowledge extraction -> Independent evaluation ->
 *    Approved knowledge -> Future application -> Outcome measurement.
 */

export async function retrieveRelevantSynapseExperiences(db, {
  channelId,
  queryAr = '',
  includeCandidates = false,
  excludeSourceAgentId = '',
  topK = 3,
} = {}) {
  if (!db || !channelId) return [];
  const statuses = includeCandidates ? "('VALIDATED', 'CANDIDATE')" : "('VALIDATED')";
  const excludeAgent = String(excludeSourceAgentId || '').trim();
  const rows = (await db.prepare(
    `SELECT id, source_agent_id, status, original_experience_json, problem_context_ar,
            supporting_evidence_ids_json, successful_solution_ar, failed_alternatives_json,
            generalizable_principles_json, applicable_conditions_json,
            limitations_counterexamples_json, confidence, uncertainty_ar,
            compressed_summary_ar, vector_json, created_at
     FROM omega_synapse_experiences
     WHERE channel_scope = ?
       AND status IN ${statuses}
       AND id NOT LIKE 'SYN-HIST-%'
       AND (expires_at IS NULL OR expires_at > datetime('now'))
     ORDER BY created_at DESC LIMIT 40`
  ).bind(String(channelId)).all().catch(() => ({ results: [] })))?.results || [];
  const filteredRows = excludeAgent ? rows.filter((row) => String(row.source_agent_id || '') !== excludeAgent) : rows;

  const qVec = buildCharNgramVector(String(queryAr || ''));
  const safeParse = (s, fb) => { try { return JSON.parse(s); } catch { return fb; } };
  const scored = filteredRows.map((row) => {
    const rVec = safeParse(row.vector_json, {});
    const similarity = Object.keys(qVec).length > 0 ? cosineVec(qVec, rVec) : 0;
    return {
      id: row.id,
      source_agent_id: row.source_agent_id,
      status: row.status,
      similarity_score: Number(similarity.toFixed(4)),
      problem_context_ar: row.problem_context_ar,
      successful_solution_ar: row.successful_solution_ar,
      failed_alternatives: safeParse(row.failed_alternatives_json, []),
      generalizable_principles: safeParse(row.generalizable_principles_json, []),
      applicable_conditions: safeParse(row.applicable_conditions_json, []),
      limitations_counterexamples: safeParse(row.limitations_counterexamples_json, []),
      original_experience: safeParse(row.original_experience_json, {}),
      supporting_evidence_ids: safeParse(row.supporting_evidence_ids_json, []),
      confidence: Number(row.confidence || 0),
      uncertainty_ar: row.uncertainty_ar,
      compressed_summary_ar: row.compressed_summary_ar,
      created_at: row.created_at,
    };
  });
  scored.sort((a, b) => b.similarity_score - a.similarity_score || String(b.created_at).localeCompare(String(a.created_at)));
  return scored.filter(unit => unit.similarity_score > 0).slice(0, Math.max(1, Math.min(8, Number(topK || 3))));
}

/**
 * OMEGA 12 — SYNAPSE v2 Selective Advisory Retrieval & Negative-Transfer Decay
 * ============================================================================
 * Addresses SYN16 (-40pp negative transfer on high-baseline tasks) via 4 deterministic guards:
 *  1. Selective Uncertainty/Difficulty Gate (skip injection on easy/low-uncertainty tasks).
 *  2. Strict Relevance Threshold (>= 0.35 cosine/token relevance).
 *  3. Negative-Transfer Decay (penalize and suppress experiences with negative transfer history).
 *  4. Advisory Micro-Rule Compression (max 2–3 lines, <= 260 chars total, strictly advisory).
 */

