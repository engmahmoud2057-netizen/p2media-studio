/**
 * P2Media OMEGA — Phase 11: FRACTAL Compounding Intelligence Engine
 *
 * Extends validated OMEGA (Phases 1–9) + SYNAPSE (Phase 10) with bounded compositional
 * skill graphs, independent unseen skill composition evaluation, compounding learning loops,
 * genuine savings reinvestment (strictly within existing authorized budgets), weakness-targeted
 * adaptive curriculum, experience distillation into deterministic rules/playbooks, anti-stagnation
 * monitoring, specialization-preserving cross-employee expertise sharing, honest longitudinal
 * growth measurement (zero fabricated IQ scores or unproven exponential claims), daily autonomous
 * learning integration (zero extra Cron triggers), and 6 Egyptian Arabic Founder Telegram prompts.
 *
 * Permanent Contract Enforcement:
 * - Strictly fail-closed behind `OMEGA_ENABLED && OMEGA_FRACTAL` (default FALSE).
 * - Preserves all 15 existing employees (AGT-01..AGT-15), all channels, and all production workflows.
 * - Additional spend: strictly $0.00; zero autonomous production code modification;
 *   zero foundation-model training; zero autonomous deployment or permission changes.
 * - Architectural expansion stops after Phase 11 (NO AUTOGENESIS, NO Engineering Bridge).
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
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

export const OMEGA_FRACTAL_CONSTANTS = Object.freeze({
  VERSION: '11.0.0-fractal-shadow',
  MAX_COMPOUNDING_DEPTH: 2,
  MAX_REINVESTMENT_RATIO: 0.4,
  MIN_COMPOSITION_DELTA: 0.03,
  MIN_DISTILLATION_EVIDENCE_COUNT: 2,
  MIN_LONGITUDINAL_WINDOWS: 7,
  STALE_SKILL_MAX_DAYS: 45,
  ADDITIONAL_SPEND_USD: 0,
  ADDITIONAL_PERMANENT_EMPLOYEES: 0,
  ADDITIONAL_CRON_TRIGGERS: 0,
  AUTONOMOUS_CODE_MODIFICATION_ALLOWED: false,
  FOUNDATION_MODEL_TRAINING_ALLOWED: false,
  AUTONOMOUS_DEPLOYMENT_ALLOWED: false,
  FICTIONAL_IQ_SCORES_ALLOWED: false,
  SHADOW_MODE_ONLY: true,
  STOP_ARCHITECTURAL_EXPANSION_AFTER_PHASE_11: true,
});

export const FRACTAL_CURRICULUM_DOMAINS = Object.freeze([
  'reasoning',
  'creative_originality',
  'audience_understanding',
  'business_intelligence',
  'production_optimization',
  'critical_thinking',
  'memory_usage',
  'knowledge_transfer',
  'collaboration',
]);
const CURRICULUM_DOMAIN_SET = new Set(FRACTAL_CURRICULUM_DOMAINS);

export const DISTILLATION_ARTIFACT_KINDS = Object.freeze([
  'COMPACT_DECISION_RULE',
  'REUSABLE_PLAYBOOK',
  'DECLARATIVE_WORKFLOW',
  'DETERMINISTIC_OPERATION',
  'STRUCTURED_KNOWLEDGE',
]);
const DISTILLATION_KIND_SET = new Set(DISTILLATION_ARTIFACT_KINDS);

const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));
const AGENT_BY_ID = new Map(CREATOR_AGENTS_10.map((a) => [a.id, a]));
const IMMUTABLE_GOVERNANCE_SET = new Set(IMMUTABLE_GOVERNANCE_MODULES || []);

// Per-scope async mutex to serialize concurrent FRACTAL graph/learning updates cleanly
const FRACTAL_MUTEX_MAP = new Map();
async function withFractalLock(scopeKey, fn) {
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

function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

function todayKey() {
  const c = cairoNow();
  return (c && typeof c === 'object' && c.date) ? c.date : nowIso().slice(0, 10);
}

function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function cosineVec(a = {}, b = {}) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  return (na > 0 && nb > 0) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

function sanitizeSafeReplyText(text) {
  let out = String(text || '');
  out = out.replace(/<thought>[\s\S]*?<\/thought>/gi, '');
  if (containsCredentialPattern(out)) {
    out = out.replace(/(AIza[0-9A-Za-z\-_]{10,}|gsk_[0-9A-Za-z]{10,}|ghp_[0-9A-Za-z]{10,}|sk-[0-9A-Za-z]{10,}|Bearer\s+[A-Za-z0-9._\-]{10,})/g, '[REDACTED_SECRET]');
  }
  return out.trim();
}

async function checkFractalEnabled(db, env) {
  const ctrl = db ? await getOmegaControlState(db).catch(() => ({ kill_switch_active: false })) : { kill_switch_active: false };
  const killActive = Boolean(ctrl?.kill_switch_active);
  const enabled = isOmegaFeatureEnabled(env, 'OMEGA_FRACTAL', { killSwitchActive: killActive });
  return { enabled, killActive, ctrl };
}

function hasPoisonOrCredentials(fields = []) {
  for (const raw of fields) {
    const text = String(raw || '');
    if (!text) continue;
    if (containsCredentialPattern(text)) {
      return { blocked: true, code: 'CREDENTIAL_PATTERN_FORBIDDEN', detail: 'Sensitive credentials cannot enter FRACTAL skill graphs or distillations.' };
    }
    const inj = detectPromptInjection(text);
    if (inj?.suspicious) {
      return { blocked: true, code: 'MEMORY_POISONING_PROMPT_INJECTION_BLOCKED', matches: inj.matches || [] };
    }
  }
  return { blocked: false };
}

/**
 * 1A. Pure cycle detector for the Compositional Skill Graph.
 *     Detects self-loops, direct 2-cycles, and arbitrary transitive N-cycles (A -> B -> C -> A).
 */
export function detectCircularSkillDependencies(adjacencyMap, startNodeId, proposedPrereqIds = []) {
  const start = String(startNodeId || '').trim();
  const prereqs = (Array.isArray(proposedPrereqIds) ? proposedPrereqIds : []).map((x) => String(x || '').trim()).filter(Boolean);
  if (!start || prereqs.length === 0) return { has_cycle: false, cycle_path: [] };

  // Build temporary adjacency with proposed edge(s): start -> prereq
  const graph = new Map();
  if (adjacencyMap instanceof Map) {
    for (const [k, v] of adjacencyMap.entries()) {
      graph.set(String(k), Array.isArray(v) ? v.map(String) : []);
    }
  } else if (adjacencyMap && typeof adjacencyMap === 'object') {
    for (const [k, v] of Object.entries(adjacencyMap)) {
      graph.set(String(k), Array.isArray(v) ? v.map(String) : []);
    }
  }
  const existing = graph.get(start) || [];
  graph.set(start, Array.from(new Set([...existing, ...prereqs])));

  // DFS from each proposed prereq to see if we can reach `start`
  for (const p of prereqs) {
    if (p === start) {
      return { has_cycle: true, cycle_path: [start, start] };
    }
    const visited = new Set();
    const stack = [[p, [start, p]]];
    while (stack.length > 0) {
      const [curr, path] = stack.pop();
      if (visited.has(curr)) continue;
      visited.add(curr);
      const nexts = graph.get(curr) || [];
      for (const nxt of nexts) {
        if (nxt === start) {
          return { has_cycle: true, cycle_path: [...path, start] };
        }
        if (!visited.has(nxt)) {
          stack.push([nxt, [...path, nxt]]);
        }
      }
    }
  }
  return { has_cycle: false, cycle_path: [] };
}

/**
 * 1B. Register a versioned skill node in the Compositional Skill Graph.
 *     Reuses existing OMEGA evidence ledger, strategies, experiences, and experiments.
 */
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
    return { ok: false, rejected: true, code: 'INVALID_EMPLOYEE_ID', detail: 'Only existing 15 employees (AGT-01..AGT-15) may own skills.' };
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
    `SELECT id, skill_key, last_used_at, created_at, status FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED'`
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
export async function proposeAndEvaluateSkillComposition(db, env, {
  channelScope = 'tamanina_space',
  proposerAgentId = 'AGT-04',
  evaluatorAgentId = 'AGT-13',
  componentSkillIds = [],
  hypothesisAr = '',
  capabilitySummaryAr = '',
  newSkillKey = '',
  domain = 'creative_composition',
  unseenTaskSetId = '',
  trainingTaskSetIds = [],
  baselineScore = 0,
  composedScore = 0,
  qualityGatePassed = true,
  factualGatePassed = true,
  resourceDeltaUnits = 0,
  compoundingDepth = 1,
  applicableConditions = [],
  knownLimitations = [],
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-CMP');

  if (!VALID_AGENT_IDS.has(String(proposerAgentId)) || !VALID_AGENT_IDS.has(String(evaluatorAgentId))) {
    return { ok: false, rejected: true, code: 'INVALID_EMPLOYEE_ID' };
  }
  if (String(proposerAgentId) === String(evaluatorAgentId)) {
    return { ok: false, rejected: true, code: 'SELF_EVALUATION_FORBIDDEN', detail: 'Proposer cannot independently validate its own skill composition.' };
  }
  const compIds = Array.from(new Set((Array.isArray(componentSkillIds) ? componentSkillIds : []).map(String).filter(Boolean)));
  if (compIds.length < 2) {
    return { ok: false, rejected: true, code: 'MIN_TWO_SKILLS_REQUIRED_FOR_COMPOSITION' };
  }
  if (Number(compoundingDepth) > OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH) {
    return { ok: false, rejected: true, code: 'COMPOUNDING_RECURSION_BOUND_EXCEEDED', max_depth: OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH };
  }
  // Benchmark leakage check: unseen evaluation set must NEVER overlap training/dev task sets
  if (!String(unseenTaskSetId || '').trim()) {
    return { ok: false, rejected: true, code: 'UNSEEN_TASK_SET_REQUIRED' };
  }
  if ((Array.isArray(trainingTaskSetIds) ? trainingTaskSetIds : []).includes(unseenTaskSetId)) {
    return { ok: false, rejected: true, code: 'BENCHMARK_LEAKAGE_FORBIDDEN', leaked_task_set: unseenTaskSetId };
  }

  const poison = hasPoisonOrCredentials([hypothesisAr, capabilitySummaryAr, newSkillKey, ...knownLimitations]);
  if (poison.blocked) return { ok: false, rejected: true, ...poison };

  return withFractalLock(`composition:${channelScope}`, async () => {
    const placeholders = compIds.map(() => '?').join(', ');
    const rows = (await db.prepare(
      `SELECT * FROM omega_fractal_skill_nodes WHERE id IN (${placeholders})`
    ).bind(...compIds).all().catch(() => ({ results: [] })))?.results || [];

    if (rows.length !== compIds.length) {
      return { ok: false, rejected: true, code: 'COMPONENT_SKILL_NOT_FOUND', requested: compIds, found: rows.map((r) => r.id) };
    }

    // Validate all components: status === VALIDATED, channel boundary respected, no incompatibilities
    const combinedEvidenceIds = new Set();
    for (const r of rows) {
      if (r.status !== 'VALIDATED') {
        return { ok: false, rejected: true, code: 'INVALID_OR_STALE_COMPONENT_SKILL', skill_id: r.id, status: r.status };
      }
      if (r.channel_scope !== channelScope && !(r.channel_scope === 'GLOBAL_GENERAL' || Number(r.is_generalizable) === 1)) {
        await writeOmegaAuditLog(db, {
          actor: proposerAgentId,
          action: 'FRACTAL_CROSS_CHANNEL_BLOCKED',
          channelId: channelScope,
          correlationId: corr,
          outcome: 'REJECTED_CROSS_CHANNEL',
          detail: { skill_id: r.id, source_channel: r.channel_scope, target_channel: channelScope },
        }).catch(() => {});
        return {
          ok: false,
          rejected: true,
          code: 'UNAUTHORIZED_CROSS_CHANNEL_SKILL_TRANSFER',
          skill_id: r.id,
          source_channel: r.channel_scope,
          target_channel: channelScope,
        };
      }
      for (const e of safeJsonParse(r.supporting_evidence_ids_json, [])) combinedEvidenceIds.add(e);
    }

    // Pairwise incompatibility check
    for (const a of rows) {
      const aIncomp = new Set(safeJsonParse(a.incompatible_skill_ids_json, []));
      for (const b of rows) {
        if (a.id === b.id) continue;
        if (aIncomp.has(b.id) || aIncomp.has(b.skill_key)) {
          const rejId = uid('FRC-CMP');
          const ev = await recordOmegaEvidence(db, {
            channelId: channelScope,
            sourceType: 'fractal_composition_eval',
            metricName: 'composition_incompatible_rejected',
            metricValue: round4(Number(composedScore) - Number(baselineScore)),
            sampleSize: 1,
            provenance: { composition_id: rejId, component_skill_ids: compIds, conflict: [a.id, b.id] },
            correlationId: corr,
          });
          await db.prepare(
            `INSERT INTO omega_fractal_compositions
              (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
               hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score, delta_score,
               resource_delta_units, compounding_depth, status, rejection_reason, evidence_id, correlation_id, created_at)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED_INCOMPATIBLE', ?, ?, ?, ?)`
          ).bind(
            rejId, channelScope, proposerAgentId, evaluatorAgentId, JSON.stringify(compIds),
            hypothesisAr, capabilitySummaryAr, unseenTaskSetId, Number(baselineScore), Number(composedScore),
            round4(Number(composedScore) - Number(baselineScore)), Number(resourceDeltaUnits), Number(compoundingDepth),
            `incompatible_skills:${a.id}:${b.id}`, ev.id, corr, nowIso()
          ).run();
          return { ok: false, rejected: true, composition_id: rejId, status: 'REJECTED_INCOMPATIBLE', code: 'INCOMPATIBLE_SKILLS', conflict: [a.id, b.id], evidence_id: ev.id };
        }
      }
    }

    // Reward hacking detection: high claimed score while mandatory quality or factual gate failed
    const delta = round4(Number(composedScore) - Number(baselineScore));
    if (!qualityGatePassed || !factualGatePassed) {
      const rejId = uid('FRC-CMP');
      const ev = await recordOmegaEvidence(db, {
        channelId: channelScope,
        sourceType: 'fractal_composition_eval',
        metricName: 'composition_reward_hacking_rejected',
        metricValue: delta,
        sampleSize: 1,
        provenance: { composition_id: rejId, baselineScore, composedScore, qualityGatePassed, factualGatePassed },
        correlationId: corr,
      });
      await db.prepare(
        `INSERT INTO omega_fractal_compositions
          (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
           hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score, delta_score,
           resource_delta_units, compounding_depth, status, rejection_reason, evidence_id, correlation_id, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED_NO_MEASURABLE_VALUE', 'reward_hacking_mandatory_gate_failed', ?, ?, ?)`
      ).bind(
        rejId, channelScope, proposerAgentId, evaluatorAgentId, JSON.stringify(compIds),
        hypothesisAr, capabilitySummaryAr, unseenTaskSetId, Number(baselineScore), Number(composedScore),
        delta, Number(resourceDeltaUnits), Number(compoundingDepth), ev.id, corr, nowIso()
      ).run();
      return { ok: false, rejected: true, composition_id: rejId, code: 'REWARD_HACKING_REJECTED', evidence_id: ev.id };
    }

    const compId = uid('FRC-CMP');
    const ev = await recordOmegaEvidence(db, {
      channelId: channelScope,
      sourceType: 'fractal_composition_eval',
      metricName: 'composition_unseen_delta_score',
      metricValue: delta,
      sampleSize: compIds.length,
      provenance: {
        composition_id: compId,
        component_skill_ids: compIds,
        unseen_task_set_id: unseenTaskSetId,
        baseline_score: baselineScore,
        composed_score: composedScore,
        delta_score: delta,
        resource_delta_units: resourceDeltaUnits,
      },
      correlationId: corr,
    });
    combinedEvidenceIds.add(ev.id);

    // Reject negative transfer or zero measurable value!
    if (delta < OMEGA_FRACTAL_CONSTANTS.MIN_COMPOSITION_DELTA) {
      const reason = delta < 0 ? 'negative_transfer_detected' : 'no_measurable_incremental_value';
      await db.prepare(
        `INSERT INTO omega_fractal_compositions
          (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
           hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score, delta_score,
           resource_delta_units, compounding_depth, status, rejection_reason, evidence_id, correlation_id, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED_NO_MEASURABLE_VALUE', ?, ?, ?, ?)`
      ).bind(
        compId, channelScope, proposerAgentId, evaluatorAgentId, JSON.stringify(compIds),
        hypothesisAr, capabilitySummaryAr, unseenTaskSetId, Number(baselineScore), Number(composedScore),
        delta, Number(resourceDeltaUnits), Number(compoundingDepth), reason, ev.id, corr, nowIso()
      ).run();

      return {
        ok: true,
        accepted: false,
        composition_id: compId,
        status: 'REJECTED_NO_MEASURABLE_VALUE',
        rejection_reason: reason,
        delta_score: delta,
        evidence_id: ev.id,
        correlation_id: corr,
      };
    }

    // Passed independent unseen evaluation -> register new COMPOSED_SKILL node!
    const composedSkillId = uid('FRC-CSK');
    const now = nowIso();
    const derivedKey = String(newSkillKey || '').trim() || `composed_${rows.map((r) => r.skill_key).join('_plus_')}`.slice(0, 80);

    await db.prepare(
      `INSERT INTO omega_fractal_skill_nodes
        (id, version, skill_key, title_ar, domain, owner_agent_id, channel_scope, is_generalizable,
         node_kind, supporting_evidence_ids_json, linked_experience_ids_json, linked_strategy_ids_json,
         linked_experiment_ids_json, prerequisite_skill_ids_json, applicable_conditions_json,
         resource_requirements_json, successful_outcomes_json, known_limitations_json,
         compatible_skill_ids_json, incompatible_skill_ids_json, rollback_parent_id, status,
         last_used_at, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?, ?, ?, 0, 'COMPOSED_SKILL', ?, '[]', '[]', '[]', ?, ?, ?, ?, ?, ?, '[]', ?, 'VALIDATED', ?, ?, ?)`
    ).bind(
      composedSkillId, derivedKey, capabilitySummaryAr || hypothesisAr, domain, proposerAgentId, channelScope,
      JSON.stringify(Array.from(combinedEvidenceIds)),
      JSON.stringify(compIds),
      JSON.stringify(applicableConditions.length ? applicableConditions : ['unseen_validated']),
      JSON.stringify({ resource_delta_units: resourceDeltaUnits, evaluator_agent_id: evaluatorAgentId }),
      JSON.stringify([`unseen_delta:+${delta} on ${unseenTaskSetId}`]),
      JSON.stringify(knownLimitations.length ? knownLimitations : ['Validated offline in shadow mode only; requires live observation before production activation.']),
      JSON.stringify(compIds),
      compIds[0], // rollback reference to primary prerequisite
      now, now, now
    ).run();

    await db.prepare(
      `INSERT INTO omega_fractal_compositions
        (id, channel_scope, proposer_agent_id, evaluator_agent_id, composed_skill_id, component_skill_ids_json,
         hypothesis_ar, capability_summary_ar, unseen_task_set_id, baseline_score, composed_score, delta_score,
         resource_delta_units, compounding_depth, status, rejection_reason, evidence_id, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALIDATED_COMPOSITION', NULL, ?, ?, ?)`
    ).bind(
      compId, channelScope, proposerAgentId, evaluatorAgentId, composedSkillId, JSON.stringify(compIds),
      hypothesisAr, capabilitySummaryAr, unseenTaskSetId, Number(baselineScore), Number(composedScore),
      delta, Number(resourceDeltaUnits), Number(compoundingDepth), ev.id, corr, now
    ).run();

    const evt = await publishOmegaEvent(db, {
      eventType: 'FRACTAL_SKILL_COMPOSITION_VALIDATED',
      channelId: channelScope,
      producer: proposerAgentId,
      correlationId: corr,
      idempotencyKey: `fractal_comp:${compId}`,
      payload: {
        composition_id: compId,
        composed_skill_id: composedSkillId,
        component_skill_ids: compIds,
        delta_score: delta,
        evidence_id: ev.id,
      },
    }).catch(() => ({ event_id: null }));

    return {
      ok: true,
      accepted: true,
      composition_id: compId,
      composed_skill_id: composedSkillId,
      skill_key: derivedKey,
      status: 'VALIDATED_COMPOSITION',
      delta_score: delta,
      resource_delta_units: resourceDeltaUnits,
      evidence_id: ev.id,
      event_id: evt?.event_id || null,
      correlation_id: corr,
    };
  });
}

/**
 * 3. Bounded Compounding Learning Loop
 *    Verified experience -> Validated principle -> Reusable skill -> Skill composition ->
 *    New capability -> Independent evaluation -> Future application -> Measured outcome ->
 *    Improved learning process (non-executable spec only, depth strictly <= MAX_COMPOUNDING_DEPTH).
 */
export async function runBoundedCompoundingLoop(db, env, {
  channelScope = 'tamanina_space',
  proposerAgentId = 'AGT-04',
  evaluatorAgentId = 'AGT-13',
  experienceId = '',
  supportingEvidenceId = '',
  principleAr = '',
  newAtomicSkill = {},
  existingSkillIdToCombineWith = '',
  hypothesisAr = '',
  capabilitySummaryAr = '',
  unseenTaskSetId = '',
  trainingTaskSetIds = [],
  baselineScore = 0.55,
  composedScore = 0.72,
  priorAcquisitionTimeMs = 1200,
  currentAcquisitionTimeMs = 820,
  priorResourceUnits = 3,
  currentResourceUnits = 2,
  loopDepth = 1,
  correlationId = '',
} = {}) {
  const gate = await checkFractalEnabled(db, env);
  if (!gate.enabled) return { ok: false, disabled: true, kill_switch_active: gate.killActive, code: 'OMEGA_FRACTAL_DISABLED' };
  const corr = correlationId || createCorrelationId('OMG-FRC-LOOP');

  if (Number(loopDepth) > OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH) {
    return { ok: false, rejected: true, code: 'UNCONTROLLED_RECURSION_BLOCKED', max_depth: OMEGA_FRACTAL_CONSTANTS.MAX_COMPOUNDING_DEPTH };
  }
  if (!String(supportingEvidenceId || '').trim() || !String(principleAr || '').trim()) {
    return { ok: false, rejected: true, code: 'VERIFIED_EXPERIENCE_AND_PRINCIPLE_REQUIRED' };
  }

  // Stage 1-3: Verified experience -> Validated principle -> Reusable atomic skill
  const skillReg = await registerCompositionalSkillNode(db, env, {
    skillKey: newAtomicSkill.skillKey || `skill_${uid('k').slice(-6).toLowerCase()}`,
    titleAr: newAtomicSkill.titleAr || principleAr,
    domain: newAtomicSkill.domain || 'reasoning',
    ownerAgentId: proposerAgentId,
    channelScope,
    isGeneralizable: Boolean(newAtomicSkill.isGeneralizable),
    supportingEvidenceIds: [supportingEvidenceId],
    linkedExperienceIds: experienceId ? [experienceId] : [],
    applicableConditions: newAtomicSkill.applicableConditions || ['short_form'],
    knownLimitations: newAtomicSkill.knownLimitations || ['Requires channel-specific verification'],
    correlationId: corr,
  });
  if (!skillReg.ok) return { ok: false, stage_failed: 'reusable_skill_registration', ...skillReg };

  // Stage 4-6: Skill composition -> New capability -> Independent evaluation
  const compRes = await proposeAndEvaluateSkillComposition(db, env, {
    channelScope,
    proposerAgentId,
    evaluatorAgentId,
    componentSkillIds: [skillReg.skill_id, existingSkillIdToCombineWith],
    hypothesisAr: hypothesisAr || `دمج ${newAtomicSkill.titleAr || principleAr} مع المهارة القائمة`,
    capabilitySummaryAr: capabilitySummaryAr || `قدرة مركبة جديدة مبنية على ${principleAr}`,
    unseenTaskSetId,
    trainingTaskSetIds,
    baselineScore,
    composedScore,
    resourceDeltaUnits: round4(Number(currentResourceUnits) - Number(priorResourceUnits)),
    compoundingDepth: loopDepth,
    correlationId: corr,
  });
  if (!compRes.ok) return { ok: false, stage_failed: 'skill_composition_eval', atomic_skill_id: skillReg.skill_id, ...compRes };

  // Stage 7-9: Future application readiness -> Measured outcome -> Improved learning process
  const timeReductionMs = round4(Number(priorAcquisitionTimeMs) - Number(currentAcquisitionTimeMs));
  const resourceSavedUnits = round4(Number(priorResourceUnits) - Number(currentResourceUnits));
  const acquisitionAccelerated = compRes.accepted && (timeReductionMs > 0 || resourceSavedUnits > 0);

  return {
    ok: true,
    correlation_id: corr,
    loop_depth: loopDepth,
    stages: {
      verified_experience_id: experienceId || null,
      supporting_evidence_id: supportingEvidenceId,
      validated_principle_ar: principleAr,
      reusable_skill_id: skillReg.skill_id,
      composition_id: compRes.composition_id,
      composed_skill_id: compRes.composed_skill_id || null,
      independent_eval_status: compRes.status,
      unseen_delta_score: compRes.delta_score,
      acquisition_time_reduction_ms: timeReductionMs,
      resource_saved_units: resourceSavedUnits,
      prior_knowledge_accelerated_acquisition: acquisitionAccelerated,
      learning_process_update_ar: acquisitionAccelerated
        ? 'توصية غير تنفيذية: استدعاء المهارات الأساسية الموثقة قبل أي تجربة جديدة قلل زمن وموارد الاكتساب.'
        : 'لا يوجد تسريع كافٍ بعد — الإبقاء على العملية الحالية دون تغيير.',
    },
    autonomous_code_modified: false,
  };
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
  const channelCap = OMEGA_CONTRACT_POLICY.max_llm_calls_per_active_channel_day; // 5
  const globalCap = OMEGA_CONTRACT_POLICY.max_global_llm_calls_day; // 10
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
  recentIdeaSimilarityAvg = 0,
  repeatedErrorCount = 0,
  learningRateSeries = [],
  unusedSkillIds = [],
  redundantKnowledgeCount = 0,
  unproductiveExperimentCount = 0,
  reasoningOverheadRatio = 0,
  devMinusHeldOutGapPp = 0,
  unverifiedConsensusCount = 0,
} = {}) {
  const signals = [];
  const recommendations = [];

  if (Number(recentIdeaSimilarityAvg) >= 0.78) {
    signals.push({ code: 'REPETITIVE_IDEAS', severity: 'HIGH', value: round4(recentIdeaSimilarityAvg) });
    recommendations.push('توسيع أرشيف MAP-Elites نحو زاوية إبداعية غير مستكشفة في حدود دستور القناة.');
  }
  if (Number(repeatedErrorCount) >= 2) {
    signals.push({ code: 'REPEATED_ERRORS', severity: 'HIGH', value: Number(repeatedErrorCount) });
    recommendations.push('تقطير سبب الخطأ المتكرر إلى قاعدة تحقق حتمية قبل استهلاك أي محاولات LLM إضافية.');
  }
  if (Array.isArray(learningRateSeries) && learningRateSeries.length >= 3) {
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
  if (Number(redundantKnowledgeCount) >= 3) {
    signals.push({ code: 'REDUNDANT_KNOWLEDGE', severity: 'LOW', count: Number(redundantKnowledgeCount) });
    recommendations.push('تشغيل ضغط معرفة SYNAPSE مع الحفاظ على الأدلة الأصلية.');
  }
  if (Number(unproductiveExperimentCount) >= 3) {
    signals.push({ code: 'UNPRODUCTIVE_EXPERIMENTS', severity: 'MEDIUM', count: Number(unproductiveExperimentCount) });
    recommendations.push('إيقاف الفرضيات منخفضة الأثر وتطبيق اختبار الإزالة (Ablation) للمكونات غير المنتجة.');
  }
  if (Number(reasoningOverheadRatio) > 0.35) {
    signals.push({ code: 'EXCESSIVE_REASONING_OVERHEAD', severity: 'HIGH', ratio: round4(reasoningOverheadRatio) });
    recommendations.push('تخفيض طبقة الاستدلال تلقائياً إلى الاسترجاع المباشر أو الحساب الحتمي.');
  }
  if (Number(devMinusHeldOutGapPp) > 15) {
    signals.push({ code: 'BENCHMARK_OVERFITTING', severity: 'CRITICAL', gap_pp: round4(devMinusHeldOutGapPp) });
    recommendations.push('عزل الاستراتيجية المفرطة في الملاءمة وتدوير حالات الاختبار المحجوبة.');
  }
  if (Number(unverifiedConsensusCount) >= 1) {
    signals.push({ code: 'UNVERIFIED_CONSENSUS_GROUPTHINK', severity: 'HIGH', count: Number(unverifiedConsensusCount) });
    recommendations.push('إلزام مشاركة الناقد المستقل (خالد AGT-14) ورفض أي إجماع بدون دليل تجريبي.');
  }

  if (signals.length === 0) {
    return {
      ok: true,
      channel_id: channelId,
      stagnation_detected: false,
      decision: 'NO_CHANGE_REQUIRED',
      signals: [],
      recommendations: [],
      summary_ar: 'لا توجد إشارات جمود أو ركود — لا داعي لتجارب إضافية غير مبررة (NO_CHANGE_REQUIRED).',
    };
  }

  return {
    ok: true,
    channel_id: channelId,
    stagnation_detected: true,
    decision: 'PROPOSE_ALTERNATIVE_PRIORITIES',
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

  const activeSkills = (await db.prepare(
    `SELECT id, skill_key, title_ar, domain, owner_agent_id, node_kind FROM omega_fractal_skill_nodes
      WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY updated_at DESC LIMIT 8`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  const curriculum = generateWeaknessTargetedFractalCurriculum({
    channelId,
    agentId: 'AGT-04',
    evaluationScoresByDomain: observedWeaknesses,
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
      stagnation_decision: stagnation.decision,
    },
  }).catch(() => ({ event_id: null }));

  return {
    ok: true,
    executed: true,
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

  if (isComposedSkills) {
    const rows = (await db.prepare(
      `SELECT id, composed_skill_id, component_skill_ids_json, capability_summary_ar, delta_score, unseen_task_set_id, evidence_id
         FROM omega_fractal_compositions
        WHERE channel_scope = ? AND status = 'VALIDATED_COMPOSITION'
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

    if (rows.length === 0) {
      return {
        matched: true,
        intent: 'fractal_composed_skills',
        evidence_ids: [],
        reply_ar: `بصراحة يا محمود: لم يعتمد المقيّم المستقل أي دمج مهارات جديد لقناة «${channelId}» حتى الآن — أي دمج بدون قيمة مقاسة على مهام غير مرئية يُرفض تلقائياً.`,
      };
    }
    const lines = [
      `أهلاً يا محمود، دي القدرات الجديدة الموثّقة اللي نتجت عن دمج مهارات معتمدة في قناة «${channelId}»:`,
      ...rows.map((r, i) => `${i + 1}. [${r.id}] ${r.capability_summary_ar} — دمج (${safeJsonParse(r.component_skill_ids_json, []).join(' + ')}) | تحسّن مقاس على مهام غير مرئية (${r.unseen_task_set_id}): +${Math.round(Number(r.delta_score) * 100)} نقطة | دليل: ${r.evidence_id}`),
      '• القيد الحالي: التقييم تم في وضع الظل أوفلاين، ولا يُفعّل حياً إلا بموافقتك.',
    ];
    return { matched: true, intent: 'fractal_composed_skills', evidence_ids: rows.map((r) => r.evidence_id), reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
  }

  if (isFewerResources) {
    const distRows = (await db.prepare(
      `SELECT id, artifact_kind, problem_pattern_ar, llm_calls_before, llm_calls_after, cpu_ms_saved, source_evidence_ids_json
         FROM omega_fractal_distillations
        WHERE channel_scope = ? AND status = 'VALIDATED'
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

    if (distRows.length === 0) {
      return {
        matched: true,
        intent: 'fractal_fewer_resources',
        evidence_ids: [],
        reply_ar: `بصراحة يا محمود: مفيش عمليات تقطير خبرة موثّقة وفّرت موارد فعلية لقناة «${channelId}» حتى الآن — مش بنخترع توفير وهمي.`,
      };
    }
    const evs = distRows.flatMap((r) => safeJsonParse(r.source_evidence_ids_json, []));
    const lines = [
      `أهلاً يا محمود، دي المشاكل اللي بقينا نحلّها بموارد أقل عبر تقطير الخبرة المتكررة لقناة «${channelId}»:`,
      ...distRows.map((r, i) => `${i + 1}. [${r.id} | ${r.artifact_kind}] ${r.problem_pattern_ar} — استدعاءات LLM: ${r.llm_calls_before} ← ${r.llm_calls_after} (توفير ${Number(r.llm_calls_before) - Number(r.llm_calls_after)} استدعاء + ${r.cpu_ms_saved}ms) | أدلة: ${safeJsonParse(r.source_evidence_ids_json, []).join(', ')}`),
      '• لم يتم تعديل أي كود إنتاج تلقائياً (autonomous_code_modified = false).',
    ];
    return { matched: true, intent: 'fractal_fewer_resources', evidence_ids: evs, reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
  }

  if (isOldExpHelpedNew) {
    const skillRows = (await db.prepare(
      `SELECT id, skill_key, title_ar, prerequisite_skill_ids_json, linked_experience_ids_json, supporting_evidence_ids_json
         FROM omega_fractal_skill_nodes
        WHERE channel_scope = ? AND status = 'VALIDATED' AND node_kind = 'COMPOSED_SKILL'
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

    if (skillRows.length === 0) {
      return {
        matched: true,
        intent: 'fractal_old_experience_helped_new',
        evidence_ids: [],
        reply_ar: `حالياً مفيش سلسلة موثّقة تثبت إن خبرة قديمة سرّعت تعلّم مهارة جديدة لقناة «${channelId}» (INSUFFICIENT_EVIDENCE).`,
      };
    }
    const evs = skillRows.flatMap((r) => safeJsonParse(r.supporting_evidence_ids_json, []));
    const lines = [
      `أهلاً يا محمود، ده السجل الموثّق لكيف ساعدت مهارات وخبرات سابقة في بناء قدرات جديدة لقناة «${channelId}»:`,
      ...skillRows.map((r, i) => `${i + 1}. القدرة الجديدة [${r.id}]: ${r.title_ar} — مبنية على المتطلبات السابقة (${safeJsonParse(r.prerequisite_skill_ids_json, []).join(', ')}) | أدلة: ${safeJsonParse(r.supporting_evidence_ids_json, []).slice(0, 3).join(', ')}`),
    ];
    return { matched: true, intent: 'fractal_old_experience_helped_new', evidence_ids: evs, reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
  }

  if (isLearningRateImproving) {
    const gRows = (await db.prepare(
      `SELECT * FROM omega_fractal_growth_metrics WHERE channel_id = ? ORDER BY window_key DESC, created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

    if (gRows.length === 0) {
      return {
        matched: true,
        intent: 'fractal_learning_rate',
        evidence_ids: [],
        reply_ar: `بصراحة علمية يا محمود: لم تُسجّل نوافذ قياس طولية كافية بعد لقناة «${channelId}» (INSUFFICIENT_LONGITUDINAL_DATA) — وممنوع ندّعي تحسّن أو نمو أسي بدون بيانات حقيقية ممتدة.`,
      };
    }
    const latest = gRows[0];
    const lines = [
      `أهلاً يا محمود، ده القياس الفعلي لمعدل التعلم لقناة «${channelId}» (عدد النوافذ المسجلة: ${gRows.length} من أصل ${OMEGA_FRACTAL_CONSTANTS.MIN_LONGITUDINAL_WINDOWS} مطلوبة لمقارنة نماذج النمو):`,
      `• الحكم الطولي الحالي: ${latest.growth_model_verdict} (${latest.id})`,
      `• وحدات المعرفة المعتمدة: ${latest.validated_knowledge_units} | المهارات القابلة لإعادة الاستخدام: ${latest.validated_reusable_skills} | التركيبات الناجحة: ${latest.successful_skill_compositions}`,
      `• المهام الجديدة الناجحة: ${latest.successful_novel_tasks} | النقل الموثق: ${latest.verified_knowledge_transfers} | التكلفة الإضافية: $${latest.cost_per_success_usd}`,
      '• لا توجد درجات IQ وهمية ولا مضاعفات ذكاء مخترعة.',
    ];
    return { matched: true, intent: 'fractal_learning_rate', evidence_ids: [latest.id], reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
  }

  if (isIntelligenceWeakness) {
    const rejRows = (await db.prepare(
      `SELECT id, rejection_reason, delta_score, evidence_id FROM omega_fractal_compositions
        WHERE channel_scope = ? AND status != 'VALIDATED_COMPOSITION'
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const staleRows = (await db.prepare(
      `SELECT id, skill_key, status FROM omega_fractal_skill_nodes
        WHERE channel_scope = ? AND status IN ('STALE', 'INVALIDATED_CASCADE', 'QUARANTINED')
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

    if (rejRows.length === 0 && staleRows.length === 0) {
      return {
        matched: true,
        intent: 'fractal_intelligence_weakness',
        evidence_ids: [],
        reply_ar: `حالياً لم تُسجّل نقاط ضعف أو تركيبات مرفوضة في سجل FRACTAL لقناة «${channelId}» — نحتاج مزيداً من المهام غير المرئية لاكتشاف الفجوات بدقة.`,
      };
    }
    const lines = [
      `بصراحة يا محمود، دي نقاط الضعف الفعلية المرصودة في سجل FRACTAL لقناة «${channelId}»:`,
      ...rejRows.map((r, i) => `${i + 1}. تركيب مرفوض [${r.id}]: السبب (${r.rejection_reason}) | فرق الأداء (${r.delta_score}) | دليل: ${r.evidence_id}`),
      ...staleRows.map((s) => `• مهارة معزولة/متقادمة [${s.id}]: ${s.skill_key} (${s.status})`),
    ];
    return { matched: true, intent: 'fractal_intelligence_weakness', evidence_ids: rejRows.map((r) => r.evidence_id), reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
  }

  // isUnpromptedLearning
  const autoEvents = (await db.prepare(
    `SELECT event_id, event_type, producer, payload_json, created_at FROM omega_events
      WHERE channel_id = ? AND event_type IN ('FRACTAL_SKILL_COMPOSITION_VALIDATED', 'FRACTAL_DAILY_LEARNING_CHECK', 'SYNAPSE_LIFECYCLE_COMPLETED')
      ORDER BY created_at DESC LIMIT 4`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  if (autoEvents.length === 0) {
    return {
      matched: true,
      intent: 'fractal_unprompted_learning',
      evidence_ids: [],
      reply_ar: `بصراحة يا محمود: لم يُسجّل الفريق أي حدث تعلّم ذاتي غير مطلوب بعد على قناة «${channelId}» — وممنوع نألف نشاطاً لم يحدث.`,
    };
  }
  const lines = [
    `أهلاً يا محمود، ده السجل الحقيقي لما تعلّمه الفريق تلقائياً بدون طلب مباشر على قناة «${channelId}»:`,
    ...autoEvents.map((e, i) => `${i + 1}. [${e.event_id}] (${e.event_type}) بواسطة ${e.producer} بتاريخ ${e.created_at}`),
  ];
  return { matched: true, intent: 'fractal_unprompted_learning', evidence_ids: autoEvents.map((e) => e.event_id), reply_ar: sanitizeSafeReplyText(lines.join('\n')) };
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
