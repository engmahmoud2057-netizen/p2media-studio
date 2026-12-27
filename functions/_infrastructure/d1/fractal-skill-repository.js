/**
 * P2Media Clean Architecture — FRACTAL Skill Graph D1 Persistence & Invalidation Repository
 * ==========================================================================================
 */

import {
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  hashEvidenceText,
  resolveVerifiedLearningEnvironment,
  verifyIndependentExecution,
} from '../../_omega-independent-evidence.js';
import {
  OMEGA_FRACTAL_CONSTANTS,
  CURRICULUM_DOMAIN_SET,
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

const FRACTAL_MUTEX_MAP = new Map();
export async function withFractalLock(scopeKey, fn) {
  const k = String(scopeKey || 'global');
  const prev = FRACTAL_MUTEX_MAP.get(k) || Promise.resolve();
  let release;
  const next = new Promise((r) => { release = r; });
  FRACTAL_MUTEX_MAP.set(k, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}


export async function checkFractalEnabled(db, env) {
  const ctrl = db ? await getOmegaControlState(db).catch(() => ({ kill_switch_active: false })) : { kill_switch_active: false };
  const killActive = Boolean(ctrl?.kill_switch_active);
  const enabled = isOmegaFeatureEnabled(env, 'OMEGA_FRACTAL', { killSwitchActive: killActive });
  return { enabled, killActive, ctrl };
}


export async function listVerifiedFractalSkills(db, { env = null, channelId = '', limit = 8 } = {}) {
  if (!db || !env || !channelId) return [];
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env);
  if (!expectedEnv) return [];
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return [];
  const rows = (await db.prepare(`SELECT s.id, s.skill_key, s.title_ar, s.domain, s.owner_agent_id, s.channel_scope,
      s.prerequisite_skill_ids_json, c.id AS composition_id, c.hypothesis_ar, c.capability_summary_ar, c.unseen_task_set_id,
      c.proposer_agent_id, c.evaluator_agent_id, c.evidence_id, c.delta_score, l.provenance_json
    FROM omega_fractal_compositions c
    JOIN omega_fractal_skill_nodes s ON s.id = c.composed_skill_id
    JOIN omega_evidence_ledger l ON l.id = c.evidence_id AND l.channel_id = s.channel_scope
      AND l.source_type = 'omega_independent_fractal_comparison'
    WHERE s.channel_scope = ? AND s.status = 'VALIDATED' AND c.status = 'VALIDATED_COMPOSITION'
      AND s.id NOT GLOB 'FRC-HIST-*'
    ORDER BY c.created_at DESC LIMIT ?`).bind(channelId, Math.max(1, Math.min(32, Number(limit) || 8))).all().catch(() => null))?.results || [];
  const verified = [];
  for (const row of rows) {
    let record;
    try { record = JSON.parse(row.provenance_json || 'null'); } catch { continue; }
    const compIds = [...new Set(safeJsonParse(row.prerequisite_skill_ids_json, []).map(String))].sort();
    if (compIds.length < 2 || compIds.some(isHistoricalFractalSkill)) continue;
    const signed = await verifyIndependentExecution(env, record, {
      purpose: 'fractal_composition',
      environment: expectedEnv,
      channel_id: channelId,
      subject_agent_id: row.proposer_agent_id,
      composition_key: row.skill_key,
      unseen_task_set_id: row.unseen_task_set_id,
      component_skills_sha256: await hashEvidenceText(compIds.join('\n')),
      hypothesis_sha256: await hashEvidenceText(String(row.hypothesis_ar || '').trim()),
    }, { allowPriorVerifiedRelease: true });
    if (!signed || signed.delta_pp <= 0 || signed.doc.evaluator_agent_id !== row.evaluator_agent_id) continue;
    // Older signatures cover the hypothesis only. Metadata is not an executable skill.
    const procedure = String(row.capability_summary_ar || '').trim();
    if (signed.doc.procedure_sha256 && (!procedure || await hashEvidenceText(procedure) !== signed.doc.procedure_sha256)) continue;
    verified.push({
      procedure_ar: signed.doc.procedure_sha256 ? procedure : null,
      id: row.id,
      composition_id: row.composition_id,
      skill_key: row.skill_key,
      title_ar: row.title_ar,
      domain: row.domain,
      owner_agent_id: row.owner_agent_id,
      node_kind: 'COMPOSED_SKILL',
      status: 'VALIDATED',
      supporting_evidence_ids_json: JSON.stringify([row.evidence_id]),
      evidence_id: row.evidence_id,
      delta_pp: signed.delta_pp,
      component_skill_ids: compIds,
    });
  }
  return verified;
}

export async function registerCompositionalSkillNode(db, env, {
  id = '',
  skillKey,
  titleAr,
  domain,
  ownerAgentId,
  channelScope = 'tamanina_space',
  isGeneralizable = false,
  nodeKind = 'ATOMIC_SKILL',
  supportingEvidenceIds = [],
  linkedExperienceIds = [],
  linkedStrategyIds = [],
  linkedExperimentIds = [],
  prerequisiteSkillIds = [],
  applicableConditions = [],
  resourceRequirements = {},
  successfulOutcomes = [],
  knownLimitations = [],
  compatibleSkillIds = [],
  incompatibleSkillIds = [],
  rollbackParentId = null,
  status = 'VALIDATED',
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) {
    return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  }
  const corr = correlationId || createCorrelationId('OMG-FRC-SKILL');
  if (!VALID_AGENT_IDS.has(String(ownerAgentId || ''))) {
    return { ok: false, rejected: true, code: 'INVALID_EMPLOYEE_ID', detail: 'Only canonical employees (AGT-01..AGT-16) may own skills.' };
  }
  const evIds = (Array.isArray(supportingEvidenceIds) ? supportingEvidenceIds : []).map((x) => String(x || '').trim()).filter(Boolean);
  if (evIds.length === 0) {
    return { ok: false, rejected: true, code: 'SUPPORTING_EVIDENCE_REQUIRED', detail: 'Every skill node must link verified supporting evidence.' };
  }
  if (!String(skillKey || '').trim() || !String(titleAr || '').trim()) {
    return { ok: false, rejected: true, code: 'MISSING_REQUIRED_SKILL_METADATA' };
  }

  const poisonCheck = hasPoisonOrCredentials([
    skillKey, titleAr, domain,
    ...applicableConditions, ...successfulOutcomes, ...knownLimitations,
  ]);
  if (poisonCheck.blocked) {
    await writeOmegaAuditLog(db, {
      actor: ownerAgentId,
      action: 'FRACTAL_SKILL_REJECTED_SECURITY',
      channelId: channelScope,
      correlationId: corr,
      outcome: poisonCheck.code,
      detail: poisonCheck,
    }).catch(() => {});
    return { ok: false, rejected: true, ...poisonCheck };
  }

  return withFractalLock(`skill_graph:${channelScope}`, async () => {
    const nodeId = String(id || '').trim() || uid('FRC-SKL');
    const now = nowIso();

    // Load existing graph edges to check circular dependencies & contradictions
    const existingRows = await db.prepare(
      `SELECT id, skill_key, title_ar, domain, channel_scope, prerequisite_skill_ids_json,
              compatible_skill_ids_json, incompatible_skill_ids_json, applicable_conditions_json,
              known_limitations_json, status, version
         FROM omega_fractal_skill_nodes`
    ).all().catch(() => ({ results: [] }));
    const nodes = existingRows?.results || [];

    const adj = new Map();
    const nodeById = new Map();
    for (const r of nodes) {
      nodeById.set(r.id, r);
      adj.set(r.id, safeJsonParse(r.prerequisite_skill_ids_json, []));
    }

    // Cycle check
    const cycle = detectCircularSkillDependencies(adj, nodeId, prerequisiteSkillIds);
    if (cycle.has_cycle) {
      await writeOmegaAuditLog(db, {
        actor: ownerAgentId,
        action: 'FRACTAL_CIRCULAR_DEPENDENCY_BLOCKED',
        channelId: channelScope,
        correlationId: corr,
        outcome: 'REJECTED_CIRCULAR',
        detail: { node_id: nodeId, cycle_path: cycle.cycle_path },
      }).catch(() => {});
      return {
        ok: false,
        rejected: true,
        code: 'CIRCULAR_SKILL_DEPENDENCY_BLOCKED',
        cycle_path: cycle.cycle_path,
      };
    }

    // Verify all prerequisites exist, are VALIDATED, and respect channel isolation
    for (const pid of prerequisiteSkillIds) {
      const pNode = nodeById.get(pid);
      if (!pNode) {
        return { ok: false, rejected: true, code: 'PREREQUISITE_SKILL_NOT_FOUND', missing_skill_id: pid };
      }
      if (pNode.status !== 'VALIDATED') {
        return { ok: false, rejected: true, code: 'PREREQUISITE_SKILL_NOT_VALIDATED', skill_id: pid, status: pNode.status };
      }
      if (pNode.channel_scope !== channelScope && pNode.channel_scope !== 'GLOBAL_GENERAL') {
        return { ok: false, rejected: true, code: 'UNAUTHORIZED_CROSS_CHANNEL_PREREQUISITE', skill_id: pid, source_channel: pNode.channel_scope, target_channel: channelScope };
      }
    }

    // Check direct contradiction against existing incompatible skills
    const incompSet = new Set((incompatibleSkillIds || []).map(String));
    const compSet = new Set((compatibleSkillIds || []).map(String));
    for (const cid of compSet) {
      if (incompSet.has(cid)) {
        return { ok: false, rejected: true, code: 'SKILL_COMPATIBILITY_CONTRADICTION', conflicting_skill_id: cid };
      }
    }
    const contradictions = [];
    for (const r of nodes) {
      if (r.channel_scope !== channelScope || r.status !== 'VALIDATED') continue;
      if (r.skill_key === skillKey && r.id !== rollbackParentId) {
        const prevConds = safeJsonParse(r.applicable_conditions_json, []);
        const overlap = prevConds.some((c) => applicableConditions.includes(c));
        if (overlap && r.title_ar !== titleAr) {
          contradictions.push({ existing_skill_id: r.id, skill_key: r.skill_key, reason: 'conflicting_definition_same_scope' });
        }
      }
    }

    const parentVersion = rollbackParentId && nodeById.has(rollbackParentId)
      ? Number(nodeById.get(rollbackParentId).version || 1)
      : 0;
    const version = parentVersion + 1;

    await db.prepare(
      `INSERT INTO omega_fractal_skill_nodes
        (id, version, skill_key, title_ar, domain, owner_agent_id, channel_scope, is_generalizable,
         node_kind, supporting_evidence_ids_json, linked_experience_ids_json, linked_strategy_ids_json,
         linked_experiment_ids_json, prerequisite_skill_ids_json, applicable_conditions_json,
         resource_requirements_json, successful_outcomes_json, known_limitations_json,
         compatible_skill_ids_json, incompatible_skill_ids_json, rollback_parent_id, status,
         last_used_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      nodeId, version, String(skillKey).trim(), String(titleAr).trim(), String(domain || 'general').trim(),
      ownerAgentId, channelScope, isGeneralizable ? 1 : 0, nodeKind,
      JSON.stringify(evIds),
      JSON.stringify(linkedExperienceIds || []),
      JSON.stringify(linkedStrategyIds || []),
      JSON.stringify(linkedExperimentIds || []),
      JSON.stringify(prerequisiteSkillIds || []),
      JSON.stringify(applicableConditions || []),
      JSON.stringify(resourceRequirements || {}),
      JSON.stringify(successfulOutcomes || []),
      JSON.stringify(knownLimitations || []),
      JSON.stringify(compatibleSkillIds || []),
      JSON.stringify(incompatibleSkillIds || []),
      rollbackParentId || null,
      status, now, now, now
    ).run();

    await writeOmegaAuditLog(db, {
      actor: ownerAgentId,
      action: 'FRACTAL_SKILL_REGISTERED',
      channelId: channelScope,
      correlationId: corr,
      outcome: 'REGISTERED',
      detail: { skill_id: nodeId, version, skill_key: skillKey, node_kind: nodeKind, contradictions_detected: contradictions.length },
    }).catch(() => {});

    return {
      ok: true,
      skill_id: nodeId,
      version,
      skill_key: skillKey,
      status,
      rollback_parent_id: rollbackParentId || null,
      contradictions_detected: contradictions,
      correlation_id: corr,
    };
  });
}

/**
 * 1C. Cascading Knowledge Error Protection & Rollback:
 *     When supporting evidence is invalidated, safely propagate invalidation transitively
 *     to ALL dependent skill nodes and compositions so corrupted knowledge cannot keep firing!
 */
export async function propagateEvidenceInvalidationCascade(db, env, {
  invalidatedEvidenceId,
  reason = 'supporting_evidence_invalidated',
  actor = 'AGT-14',
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, code: 'OMEGA_FRACTAL_DISABLED' };
  const evId = String(invalidatedEvidenceId || '').trim();
  if (!evId) return { ok: false, rejected: true, code: 'EVIDENCE_ID_REQUIRED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-INV');

  return withFractalLock('skill_graph:cascade', async () => {
    const rows = (await db.prepare(`SELECT * FROM omega_fractal_skill_nodes`).all().catch(() => ({ results: [] })))?.results || [];
    const affectedSkillIds = new Set();

    // Direct hits: skill nodes directly citing invalidatedEvidenceId
    for (const r of rows) {
      const evIds = safeJsonParse(r.supporting_evidence_ids_json, []);
      if (evIds.includes(evId)) {
        affectedSkillIds.add(r.id);
      }
    }

    // Transitive closure: any skill whose prerequisite_skill_ids includes an affected skill
    let grew = true;
    while (grew) {
      grew = false;
      for (const r of rows) {
        if (affectedSkillIds.has(r.id)) continue;
        const prereqs = safeJsonParse(r.prerequisite_skill_ids_json, []);
        if (prereqs.some((p) => affectedSkillIds.has(p))) {
          affectedSkillIds.add(r.id);
          grew = true;
        }
      }
    }

    const now = nowIso();
    const invalidatedSkills = [];
    for (const sid of affectedSkillIds) {
      await db.prepare(
        `UPDATE omega_fractal_skill_nodes SET status = 'INVALIDATED_CASCADE', invalidation_reason = ?, updated_at = ? WHERE id = ?`
      ).bind(`evidence:${evId}:${reason}`, now, sid).run();
      invalidatedSkills.push(sid);
    }

    // Also invalidate dependent compositions
    const compRows = (await db.prepare(`SELECT * FROM omega_fractal_compositions`).all().catch(() => ({ results: [] })))?.results || [];
    const invalidatedCompositions = [];
    for (const c of compRows) {
      const comps = safeJsonParse(c.component_skill_ids_json, []);
      if (c.evidence_id === evId || affectedSkillIds.has(c.composed_skill_id) || comps.some((id) => affectedSkillIds.has(id))) {
        await db.prepare(
          `UPDATE omega_fractal_compositions SET status = 'INVALIDATED_CASCADE', rejection_reason = ? WHERE id = ?`
        ).bind(`cascade_from_evidence:${evId}`, c.id).run();
        invalidatedCompositions.push(c.id);
      }
    }

    // Also quarantine distillations citing invalidatedEvidenceId
    const distRows = (await db.prepare(`SELECT * FROM omega_fractal_distillations`).all().catch(() => ({ results: [] })))?.results || [];
    const quarantinedDistillations = [];
    for (const d of distRows) {
      const sev = safeJsonParse(d.source_evidence_ids_json, []);
      if (sev.includes(evId)) {
        await db.prepare(`UPDATE omega_fractal_distillations SET status = 'QUARANTINED' WHERE id = ?`).bind(d.id).run();
        quarantinedDistillations.push(d.id);
      }
    }

    await writeOmegaAuditLog(db, {
      actor,
      action: 'FRACTAL_EVIDENCE_INVALIDATION_CASCADE',
      channelId: 'ALL',
      correlationId: corr,
      outcome: 'PROPAGATED',
      detail: {
        invalidated_evidence_id: evId,
        invalidated_skills: invalidatedSkills,
        invalidated_compositions: invalidatedCompositions,
        quarantined_distillations: quarantinedDistillations,
      },
    }).catch(() => {});

    return {
      ok: true,
      invalidated_evidence_id: evId,
      invalidated_skills: invalidatedSkills,
      invalidated_compositions: invalidatedCompositions,
      quarantined_distillations: quarantinedDistillations,
      correlation_id: corr,
    };
  });
}

/**
 * 1D. Detect and quarantine stale skills that have not been validated/used within STALE_SKILL_MAX_DAYS.
 */
export async function detectAndQuarantineStaleSkills(db, env, {
  channelScope = 'tamanina_space',
  nowMs = Date.now(),
  maxAgeDays = OMEGA_FRACTAL_CONSTANTS.STALE_SKILL_MAX_DAYS,
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, code: 'OMEGA_FRACTAL_DISABLED' };
  const rows = (await db.prepare(
    `SELECT id, skill_key, last_used_at, created_at, status FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED' AND id NOT GLOB 'FRC-HIST-*'`
  ).bind(channelScope).all().catch(() => ({ results: [] })))?.results || [];

  const staleIds = [];
  const cutoffMs = nowMs - (Math.max(1, Number(maxAgeDays)) * 86400 * 1000);
  const now = nowIso();
  for (const r of rows) {
    const ts = Date.parse(r.last_used_at || r.created_at || '') || 0;
    if (ts > 0 && ts < cutoffMs) {
      await db.prepare(
        `UPDATE omega_fractal_skill_nodes SET status = 'STALE', invalidation_reason = 'stale_ttl_exceeded', updated_at = ? WHERE id = ?`
      ).bind(now, r.id).run();
      staleIds.push(r.id);
    }
  }
  return { ok: true, channel_scope: channelScope, stale_skill_ids: staleIds, count: staleIds.length };
}

/**
 * 1E. Roll back a faulty/quarantined skill node to its preserved rollback_parent_id.
 */
export async function rollbackSkillNode(db, env, { skillId, actor = 'AGT-01', correlationId = '' } = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, code: 'OMEGA_FRACTAL_DISABLED' };
  const row = await db.prepare(`SELECT * FROM omega_fractal_skill_nodes WHERE id = ?`).bind(String(skillId || '')).first().catch(() => null);
  if (!row) return { ok: false, rejected: true, code: 'SKILL_NOT_FOUND' };
  if (!row.rollback_parent_id) return { ok: false, rejected: true, code: 'NO_ROLLBACK_PARENT_AVAILABLE' };
  if (isHistoricalFractalSkill(row.id) || isHistoricalFractalSkill(row.rollback_parent_id)) {
    return { ok: false, rejected: true, code: 'HISTORICAL_COMPONENT_UNVERIFIED' };
  }
  const parent = await db.prepare(`SELECT * FROM omega_fractal_skill_nodes WHERE id = ?`).bind(row.rollback_parent_id).first().catch(() => null);
  if (!parent || parent.channel_scope !== row.channel_scope || parent.status !== 'VALIDATED') {
    return { ok: false, rejected: true, code: 'ROLLBACK_PARENT_UNVERIFIED' };
  }
  const now = nowIso();
  await db.prepare(`UPDATE omega_fractal_skill_nodes SET status = 'ROLLED_BACK', updated_at = ? WHERE id = ?`).bind(now, row.id).run();
  await db.prepare(`UPDATE omega_fractal_skill_nodes SET status = 'VALIDATED', updated_at = ? WHERE id = ?`).bind(now, row.rollback_parent_id).run();
  await writeOmegaAuditLog(db, {
    actor,
    action: 'FRACTAL_SKILL_ROLLED_BACK',
    channelId: row.channel_scope,
    correlationId: correlationId || createCorrelationId('OMG-FRC-RB'),
    outcome: 'ROLLED_BACK',
    detail: { rolled_back_skill_id: row.id, restored_parent_id: row.rollback_parent_id },
  }).catch(() => {});
  return { ok: true, rolled_back_skill_id: row.id, restored_parent_id: row.rollback_parent_id };
}

/**
 * 2. Autonomous Skill Composition & Independent Unseen Evaluation
 *    Combines existing validated skills as a HYPOTHESIS, checks compatibility, channel isolation,
 *    recursion depth, benchmark leakage, reward hacking, and independently evaluates on unseen tasks.
 *    Rejects any combination that fails to deliver measurable incremental value!
 */

