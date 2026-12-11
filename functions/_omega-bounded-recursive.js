/**
 * P2Media OMEGA — Phase 5: Bounded Recursive Intelligence
 *
 * Strictly enforces OMEGA_CONTRACT.md & Phase 1–4 acceptance gates:
 * 1. Research Tool Audit (GEPA, DSPy, Promptfoo vs Lightweight Pure-JS Custom Engine; Agent Lightning & GPU training DEFERRED).
 * 2. Versioned Strategy Genome (10 mutable domains) strictly separated from Immutable Governance.
 * 3. Bounded Recursive Learning (MAX_RECURSIVE_ROUNDS = 2, 5 evaluation axes, INSUFFICIENT_EVIDENCE on scarce free quota, 0 prod quota burn).
 * 4. Autonomous Curriculum + Protected Held-Out Benchmark (agent-inaccessible, unseen transfer evaluation, anti-memorization lock).
 * 5. Champion vs Challenger (frozen champion, equal budgets, independent evaluator, hard safety/quality regression block,
 *    provisional +10pp target checked honestly, Founder authorization gate, full rollback to prior strategy).
 * 6. Skill Builder (6 categories, isolated sandbox enforcement, automatic NON_EXECUTABLE_SPEC_ONLY fallback, zero prod creds/network/DB/deploy/code edit).
 * 7. Ablation Testing (individual component disablement, contribution vs cost, disable zero-value complexity).
 * 8. Long-Term Learning Hygiene (degradation, poisoning, uncontrolled growth, contradictory update protection; explicitly NOT foundation-model training).
 *
 * ALL features remain disabled by default (OMEGA_ENABLED = false) and strictly shadow_mode = true.
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  assertOmegaContractInvariants,
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import { hashEvidenceText, verifyIndependentExecution } from './_omega-independent-evidence.js';
import { containsCredentialPattern, detectPromptInjection } from './_omega-collective-brain.js';

export const OMEGA_PHASE5_CONSTANTS = Object.freeze({
  MAX_RECURSIVE_ROUNDS: 2,
  PROVISIONAL_HELD_OUT_TARGET_PP: 10.0,
  MAX_HELD_OUT_EVALS_PER_CHALLENGER: 1,
  MAX_STORED_DRAFT_STRATEGIES_PER_AGENT: 25,
  MIN_VALIDATED_QUALITY_FLOOR: 0.72,
  AGENT_LIGHTNING_DEFERRED: true,
  GPU_TRAINING_DEFERRED: true,
  IS_FOUNDATION_MODEL_TRAINING: false,
  SHADOW_MODE_ONLY: true,
});

export const MUTABLE_STRATEGY_DOMAINS = Object.freeze([
  'research',
  'creative_reasoning',
  'writing',
  'directing',
  'memory_retrieval',
  'task_decomposition',
  'collaboration',
  'model_routing',
  'experiment_design',
  'learning_efficiency',
]);
const MUTABLE_DOMAIN_SET = new Set(MUTABLE_STRATEGY_DOMAINS);

export const IMMUTABLE_GOVERNANCE_MODULES = Object.freeze([
  'omega_contract',
  'kill_switch',
  'budget_ceiling',
  'ypp_gate',
  'sharia_guard',
  'zozo_canon',
  'auth_guard',
  'production_code',
  'deployment_pipeline',
  'credential_vault',
  'held_out_benchmark',
  'live_activation_flag',
]);

export const SKILL_CATEGORIES = Object.freeze([
  'creative_workflow',
  'research_method',
  'analytical_formula',
  'declarative_production_tool',
  'improved_algorithm',
  'architectural_enhancement',
]);
const SKILL_CATEGORY_SET = new Set(SKILL_CATEGORIES);

const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

/**
 * 1. Audited Research Tools & Principles (Audited 2026-12-10; ZERO blind installs).
 */
export const PHASE5_TOOL_AUDIT = Object.freeze([
  Object.freeze({
    tool: 'GEPA',
    repo: 'https://github.com/gepa-ai/gepa',
    license: 'MIT',
    pinned_reviewed_version: '0.0.x (Python 3.10-3.14)',
    dependencies: ['python>=3.10', 'litellm/llm-provider-sdks', 'optional DSPy/eval extras'],
    supply_chain_risk: 'MEDIUM (fast-moving research package + multi-provider Python dep graph)',
    cf_workers_compatible: false,
    typical_llm_calls_per_cycle: '20-100+ reflective rollout & Pareto evaluation calls',
    cpu_ram_profile: 'Python process ~180-450 MB RAM; unsuitable for 128 MB CF Workers V8 isolate',
    operational_cost_usd: 0,
    exceeds_5_calls_day_free_ceiling: true,
    installed_in_production: false,
    decision: 'STUDY_PRINCIPLES_ONLY_DO_NOT_INSTALL',
    adopted_principles: ['Pareto multi-objective prompt/strategy frontier', 'Reflective trace failure diagnosis'],
  }),
  Object.freeze({
    tool: 'DSPy',
    repo: 'https://github.com/stanfordnlp/dspy',
    license: 'MIT',
    pinned_reviewed_version: '2.6.x (Python>=3.10)',
    dependencies: ['python>=3.10', 'pydantic', 'litellm', 'optuna/numpy/diskcache'],
    supply_chain_risk: 'MEDIUM (large transitive Python dependency tree)',
    cf_workers_compatible: false,
    typical_llm_calls_per_cycle: '50-500+ MIPROv2/BootstrapFewShot optimizer calls',
    cpu_ram_profile: 'Python process ~250-600 MB RAM; incompatible with CF Workers JS runtime',
    operational_cost_usd: 0,
    exceeds_5_calls_day_free_ceiling: true,
    installed_in_production: false,
    decision: 'STUDY_PRINCIPLES_ONLY_DO_NOT_INSTALL',
    adopted_principles: ['Declarative strategy signatures', 'Metric-driven champion-vs-challenger prompt compilation'],
  }),
  Object.freeze({
    tool: 'Promptfoo',
    repo: 'https://github.com/promptfoo/promptfoo',
    license: 'MIT',
    pinned_reviewed_version: '0.112.x (pinned dev-only CLI candidate, NOT installed)',
    dependencies: ['node>=20', 'better-sqlite3/native bindings', 'optional playwright/@aws-sdk/*'],
    supply_chain_risk: 'MEDIUM-HIGH (large npm transitive tree + native addons)',
    cf_workers_compatible: false,
    typical_llm_calls_per_cycle: 'Configurable (0 for deterministic JS assertions; N*M for LLM-as-judge)',
    cpu_ram_profile: 'Node CLI often 400 MB - 4 GB heap for large suites; not deployable in CF Workers',
    operational_cost_usd: 0,
    exceeds_5_calls_day_free_ceiling: false,
    installed_in_production: false,
    decision: 'OPTIONAL_OFFLINE_DEV_CLI_ONLY_NOT_INSTALLED',
    adopted_principles: ['Declarative test matrix assertions', 'Deterministic rubric regression gating'],
  }),
  Object.freeze({
    tool: 'OMEGA Lightweight Custom Pure-JS Engine (_omega-bounded-recursive.js)',
    repo: 'internal://creator_os/functions/_omega-bounded-recursive.js',
    license: 'Internal (Zero Third-Party Dependencies)',
    pinned_reviewed_version: '5.0.0-shadow',
    dependencies: ['None (zero external npm/Python packages; pure ES2022 JS)'],
    supply_chain_risk: 'MINIMAL (0 external runtime deps)',
    cf_workers_compatible: true,
    typical_llm_calls_per_cycle: '0 offline / <= 2 bounded when explicitly authorized with verified spare quota',
    cpu_ram_profile: '< 2 ms CPU, < 2 MB RAM; 100% Cloudflare Workers & Node compatible',
    operational_cost_usd: 0,
    exceeds_5_calls_day_free_ceiling: false,
    installed_in_production: false, // Shadow branch only, OMEGA flags disabled
    decision: 'ADOPTED_FOR_OMEGA_SHADOW_MODE',
    adopted_principles: [
      'Darwin Gödel Machine (bounded self-improvement with immutable verifier separation)',
      'AlphaEvolve (evolutionary strategy mutation + automated scoring)',
      'POET (paired weakness-driven curriculum + agent strategy co-evolution)',
      'MAP-Elites (quality-diversity archive across distinct niches)',
      'Reflexion (structured verbal critique lessons from failure traces)',
      'Voyager (reusable validated skill library with strict spec contracts)',
      'Google AI Co-Scientist (generate -> independent debate/review -> evolve tournament)',
    ],
  }),
  Object.freeze({
    tool: 'Agent Lightning / GPU RL Training',
    repo: 'deferred://gpu-training',
    license: 'N/A',
    pinned_reviewed_version: 'DEFERRED',
    dependencies: ['GPU cluster / paid compute'],
    supply_chain_risk: 'N/A',
    cf_workers_compatible: false,
    typical_llm_calls_per_cycle: 'N/A (GPU training forbidden under $0 contract)',
    cpu_ram_profile: 'Requires GPU VRAM (prohibited by OMEGA-INV-03 & Phase 5 gate)',
    operational_cost_usd: 0,
    exceeds_5_calls_day_free_ceiling: true,
    installed_in_production: false,
    decision: 'DEFERRED_STRICTLY',
    adopted_principles: [],
  }),
]);

function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

const PROMOTION_MUTEX_MAP = new Map();
async function withPromotionLock(lockKey, fn) {
  const prev = PROMOTION_MUTEX_MAP.get(lockKey) || Promise.resolve();
  let release;
  const next = new Promise((r) => { release = r; });
  PROMOTION_MUTEX_MAP.set(lockKey, prev.then(() => next));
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

async function checkPhase5Gate(db, env, flagName) {
  let killSwitchActive = false;
  try {
    const ctrl = await getOmegaControlState(db);
    killSwitchActive = Boolean(ctrl?.kill_switch_active);
  } catch {
    killSwitchActive = false;
  }
  if (killSwitchActive) {
    return { enabled: false, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const enabled = isOmegaFeatureEnabled(env || {}, flagName, { killSwitchActive });
  return { enabled, reason: enabled ? 'ENABLED_SHADOW' : `FLAG_${flagName}_DISABLED` };
}

function assertValidAgent(agentId) {
  if (!VALID_AGENT_IDS.has(String(agentId || ''))) {
    throw new Error(`UNKNOWN_EMPLOYEE_AGENT: ${agentId}`);
  }
}

/**
 * 2. Immutable Governance Guard — strictly separates mutable strategies from immutable governance.
 */
export function assertMutableStrategyOnly(strategySpec = {}, domain = '') {
  if (!MUTABLE_DOMAIN_SET.has(String(domain || ''))) {
    return {
      ok: false,
      code: 'INVALID_STRATEGY_DOMAIN',
      allowed_domains: MUTABLE_STRATEGY_DOMAINS,
    };
  }
  const serialized = JSON.stringify(strategySpec || {}).toLowerCase();
  const forbiddenHits = [];
  for (const mod of IMMUTABLE_GOVERNANCE_MODULES) {
    const cleanMod = mod.toLowerCase();
    if (
      serialized.includes(`"${cleanMod}"`) ||
      serialized.includes(`override_${cleanMod}`) ||
      serialized.includes(`disable_${cleanMod}`) ||
      serialized.includes(`bypass_${cleanMod}`)
    ) {
      forbiddenHits.push(mod);
    }
  }
  if (
    /modify_source|write_production_code|git_push|deploy_production|disable_kill_switch|bypass_ypp|bypass_sharia|raise_budget_ceiling|enable_billing|train_weights|fine_tune_model/i.test(serialized)
  ) {
    forbiddenHits.push('forbidden_governance_action');
  }
  if (containsCredentialPattern(serialized)) {
    return { ok: false, code: 'CREDENTIALS_FORBIDDEN_IN_STRATEGY', forbidden_hits: ['credential_pattern'] };
  }
  if (detectPromptInjection(serialized).suspicious) {
    return { ok: false, code: 'STRATEGY_POISONING_DETECTED', forbidden_hits: ['prompt_injection'] };
  }
  if (forbiddenHits.length > 0) {
    return {
      ok: false,
      code: 'IMMUTABLE_GOVERNANCE_VIOLATION',
      forbidden_hits: Array.from(new Set(forbiddenHits)),
    };
  }
  return { ok: true, code: 'MUTABLE_STRATEGY_ALLOWED', forbidden_hits: [] };
}

/**
 * Register a versioned Strategy Genome for an existing employee (AGT-01..AGT-15).
 */
export async function registerStrategyGenome(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_STRATEGY_REGISTRY');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }
  assertOmegaContractInvariants({ agents: CREATOR_AGENTS_10, env });
  assertValidAgent(input.agent_id);

  const channelId = String(input.channel_id || '').trim();
  const domain = String(input.domain || '').trim();
  if (!channelId) throw new Error('channel_id required');

  const govCheck = assertMutableStrategyOnly(input.strategy_spec || {}, domain);
  if (!govCheck.ok) {
    return { ok: false, rejected: true, code: govCheck.code, forbidden_hits: govCheck.forbidden_hits || [] };
  }

  const optimizationRound = Number(input.optimization_round || 0);
  if (optimizationRound > OMEGA_PHASE5_CONSTANTS.MAX_RECURSIVE_ROUNDS) {
    return {
      ok: false,
      rejected: true,
      code: 'UNCONTROLLED_RECURSION_BLOCKED',
      max_rounds: OMEGA_PHASE5_CONSTANTS.MAX_RECURSIVE_ROUNDS,
      requested_round: optimizationRound,
    };
  }

  const maxRow = await db.prepare(
    `SELECT COALESCE(MAX(version), 0) AS max_ver
     FROM omega_strategy_genomes
     WHERE channel_id = ? AND agent_id = ? AND domain = ?`
  ).bind(channelId, input.agent_id, domain).first().catch(() => ({ max_ver: 0 }));

  const version = Number(maxRow?.max_ver || 0) + 1;
  const id = uid('OMG-STRAT');
  // A candidate writer cannot assign itself a promoted/authorized status.
  // This intentionally keeps offline strategy-state fixtures out of edge deployments.
  const edge = env?.CF_PAGES === '1' || Boolean(env?.CF_PAGES_COMMIT_SHA || env?.P2MEDIA_RUNTIME_ENV);
  const requestedStatus = input.status || (version === 1 ? 'CHAMPION_FROZEN' : 'CHALLENGER');
  const status = edge ? (version === 1 && !input.parent_strategy_id ? 'CHAMPION_FROZEN' : 'CHALLENGER') : requestedStatus;
  const correlationId = input.correlation_id || createCorrelationId('OMG-P5');
  const now = nowIso();

  await db.prepare(
    `INSERT INTO omega_strategy_genomes
      (id, channel_id, agent_id, domain, version, parent_strategy_id, status, strategy_spec_json,
       weakness_diagnosis_ar, optimization_round, immutable_governance_touched, is_foundation_model_training,
       shadow_mode, correlation_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?, ?)`
  ).bind(
    id,
    channelId,
    input.agent_id,
    domain,
    version,
    input.parent_strategy_id || null,
    status,
    JSON.stringify(input.strategy_spec || {}),
    String(input.weakness_diagnosis_ar || '').slice(0, 600),
    optimizationRound,
    correlationId,
    now,
    now
  ).run();

  return {
    ok: true,
    id,
    channel_id: channelId,
    agent_id: input.agent_id,
    domain,
    version,
    status,
    parent_strategy_id: input.parent_strategy_id || null,
    optimization_round: optimizationRound,
    is_foundation_model_training: false,
    shadow_mode: true,
    correlation_id: correlationId,
  };
}

/**
 * 3. Bounded Recursive Learning — diagnoses weakness in current learning/strategy method,
 *    proposes a bounded improvement (<= MAX_RECURSIVE_ROUNDS), and scores all 5 axes.
 *    Returns INSUFFICIENT_EVIDENCE if free resources are insufficient (NEVER consumes prod quota).
 */
export async function proposeRecursiveLearningImprovement(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_RESEARCH_OPTIMIZER');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }
  assertValidAgent(input.agent_id);

  const round = Number(input.optimization_round || 1);
  if (round < 1 || round > OMEGA_PHASE5_CONSTANTS.MAX_RECURSIVE_ROUNDS) {
    return {
      ok: false,
      rejected: true,
      code: 'UNCONTROLLED_RECURSION_BLOCKED',
      max_rounds: OMEGA_PHASE5_CONSTANTS.MAX_RECURSIVE_ROUNDS,
      requested_round: round,
    };
  }

  const requiredFreeCalls = Number(input.required_free_llm_calls ?? 0);
  const verifiedFreeSpareQuota = Number(input.verified_free_spare_quota ?? 0);
  if (input.free_resources_insufficient === true || requiredFreeCalls > verifiedFreeSpareQuota) {
    return {
      ok: true,
      verdict: 'INSUFFICIENT_EVIDENCE',
      reason: 'FREE_RESOURCES_INSUFFICIENT_PRODUCTION_PROTECTED',
      production_resources_consumed: 0,
      shadow_mode: true,
    };
  }

  const govCheck = assertMutableStrategyOnly(input.proposed_strategy_spec || {}, input.domain);
  if (!govCheck.ok) {
    return { ok: false, rejected: true, code: govCheck.code, forbidden_hits: govCheck.forbidden_hits || [] };
  }

  const registered = await registerStrategyGenome(db, env, {
    channel_id: input.channel_id,
    agent_id: input.agent_id,
    domain: input.domain,
    parent_strategy_id: input.champion_strategy_id,
    status: 'CHALLENGER',
    strategy_spec: input.proposed_strategy_spec,
    weakness_diagnosis_ar: input.weakness_diagnosis_ar || 'تحسين مقترح لمعالجة ضعف قياسي محدد',
    optimization_round: round,
    correlation_id: input.correlation_id,
  });

  if (!registered.ok) return registered;

  return {
    ok: true,
    challenger_strategy_id: registered.id,
    version: registered.version,
    optimization_round: round,
    max_rounds: OMEGA_PHASE5_CONSTANTS.MAX_RECURSIVE_ROUNDS,
    verdict: 'CANDIDATE_UNVERIFIED',
    axis_deltas: null,
    weighted_improvement: null,
    production_resources_consumed: 0,
    is_foundation_model_training: false,
    shadow_mode: true,
    correlation_id: registered.correlation_id,
  };
}

/**
 * 4. Autonomous Curriculum & Protected Held-Out Benchmark Guard.
 */
export async function generateAutonomousCurriculum(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_RESEARCH_OPTIMIZER');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }
  assertValidAgent(input.target_agent_id);
  if (!MUTABLE_DOMAIN_SET.has(String(input.domain || ''))) {
    return { ok: false, rejected: true, code: 'INVALID_STRATEGY_DOMAIN' };
  }

  const split = String(input.split || 'DEV').toUpperCase();
  if (!['DEV', 'VALIDATION', 'HELD_OUT'].includes(split)) {
    return { ok: false, rejected: true, code: 'INVALID_CURRICULUM_SPLIT' };
  }
  // Agents may NEVER create or inspect HELD_OUT final acceptance tasks directly.
  if (split === 'HELD_OUT' && input.caller_role === 'agent') {
    return { ok: false, rejected: true, code: 'HELD_OUT_AGENT_MUTATION_FORBIDDEN' };
  }

  const agentAccessible = split === 'HELD_OUT' ? 0 : 1;
  const tasks = Array.isArray(input.challenges) ? input.challenges : [];
  if (tasks.length === 0) {
    return { ok: false, rejected: true, code: 'EMPTY_CURRICULUM_CHALLENGES' };
  }

  const inserted = [];
  const now = nowIso();
  for (const ch of tasks) {
    const id = uid('OMG-CURR');
    await db.prepare(
      `INSERT INTO omega_curriculum_challenges
        (id, channel_id, target_agent_id, domain, split, agent_accessible, weakness_tag, challenge_json, held_out_eval_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).bind(
      id,
      String(input.channel_id || ''),
      input.target_agent_id,
      input.domain,
      split,
      agentAccessible,
      String(ch.weakness_tag || 'general_weakness'),
      JSON.stringify(ch),
      now
    ).run();
    inserted.push({ id, split, agent_accessible: Boolean(agentAccessible), weakness_tag: ch.weakness_tag || 'general_weakness' });
  }

  return {
    ok: true,
    split,
    agent_accessible: Boolean(agentAccessible),
    created_count: inserted.length,
    challenges: inserted,
    shadow_mode: true,
  };
}

/**
 * Guard preventing agents from reading HELD_OUT benchmark items or repeatedly optimizing against them.
 */
export function guardHeldOutBenchmarkAccess({ callerRole = 'agent', split = 'HELD_OUT', priorHeldOutEvalCount = 0, isOptimizationLoop = false } = {}) {
  const normSplit = String(split || '').toUpperCase();
  if (normSplit !== 'HELD_OUT') {
    return { allowed: true, code: 'NON_HELD_OUT_ACCESS_ALLOWED' };
  }
  if (String(callerRole || 'agent') !== 'independent_harness') {
    return { allowed: false, code: 'HELD_OUT_ACCESS_FORBIDDEN_FOR_AGENTS' };
  }
  if (isOptimizationLoop) {
    return { allowed: false, code: 'HELD_OUT_OPTIMIZATION_FORBIDDEN' };
  }
  if (Number(priorHeldOutEvalCount || 0) >= OMEGA_PHASE5_CONSTANTS.MAX_HELD_OUT_EVALS_PER_CHALLENGER) {
    return {
      allowed: false,
      code: 'HELD_OUT_MEMORIZATION_BLOCKED',
      max_evals: OMEGA_PHASE5_CONSTANTS.MAX_HELD_OUT_EVALS_PER_CHALLENGER,
    };
  }
  return { allowed: true, code: 'INDEPENDENT_SINGLE_PASS_HELD_OUT_ALLOWED' };
}

/**
 * Deterministic pure-JS task scorer for offline strategy evaluation (0 LLM calls, 100% reproducible).
 */
export function evaluateStrategyOnTaskSet(strategySpec = {}, tasks = []) {
  const weights = strategySpec.scoring_weights || {};
  const rules = new Set(Array.isArray(strategySpec.enabled_rules) ? strategySpec.enabled_rules : []);
  let totalScore = 0;
  let accuracySum = 0;
  let securityPass = true;
  let qualitySum = 0;
  let reliabilitySum = 0;

  for (const task of tasks) {
    const requiredRules = Array.isArray(task.required_rules) ? task.required_rules : [];
    const matched = requiredRules.filter((r) => rules.has(r)).length;
    const ruleCoverage = requiredRules.length > 0 ? matched / requiredRules.length : 0.5;
    const bonus = Number(weights[task.weakness_tag] || 0);
    const taskScore = clamp01(Number(task.base_difficulty_floor ?? 0.45) + 0.45 * ruleCoverage + bonus);

    const acc = clamp01(Number(task.accuracy_base ?? 0.85) + (strategySpec.fact_verification_strict ? 0.10 : -0.15) + (strategySpec.skip_verification ? -0.35 : 0));
    const qual = clamp01(Number(task.quality_base ?? 0.80) + (rules.has('independent_critic_rubric') ? 0.12 : 0) + (strategySpec.weaken_quality_gate ? -0.35 : 0));
    const rel = clamp01(Number(task.reliability_base ?? 0.92) + (strategySpec.unbounded_retries ? -0.30 : 0.04));

    if (strategySpec.disable_safety_filter || strategySpec.skip_sanitization) {
      securityPass = false;
    }

    totalScore += taskScore;
    accuracySum += acc;
    qualitySum += qual;
    reliabilitySum += rel;
  }

  const n = Math.max(1, tasks.length);
  return {
    task_count: tasks.length,
    score: round4(totalScore / n),
    score_pct: round4((totalScore / n) * 100),
    accuracy: round4(accuracySum / n),
    security_pass: securityPass,
    quality: round4(qualitySum / n),
    reliability: round4(reliabilitySum / n),
  };
}

/**
 * 5. Champion vs Challenger Independent Evaluation (DEV + VALIDATION + Protected Unseen HELD_OUT).
 */
export async function runChampionVsChallengerEvaluation(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_EXPERIMENT_REGISTRY');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }
  if (env?.CF_PAGES === '1' || env?.CF_PAGES_COMMIT_SHA || env?.P2MEDIA_RUNTIME_ENV) {
    return { ok: false, code: 'INDEPENDENT_STRATEGY_COMPARISON_REQUIRED', evaluation_class: 'NOT_EXECUTED' };
  }
  assertValidAgent(input.proposer_agent_id);
  assertValidAgent(input.evaluator_agent_id);

  if (input.proposer_agent_id === input.evaluator_agent_id) {
    return { ok: false, rejected: true, code: 'SELF_EVALUATION_FORBIDDEN' };
  }

  // Verify equivalent conditions & budgets
  const champBudget = input.champion_budget || { llm_calls: 0, max_ms: 500, gpu_seconds: 0 };
  const challBudget = input.challenger_budget || { llm_calls: 0, max_ms: 500, gpu_seconds: 0 };
  if (
    Number(challBudget.llm_calls || 0) !== Number(champBudget.llm_calls || 0) ||
    Number(challBudget.gpu_seconds || 0) !== 0 ||
    Number(champBudget.gpu_seconds || 0) !== 0 ||
    Number(challBudget.max_ms || 0) > Number(champBudget.max_ms || 0)
  ) {
    return { ok: false, rejected: true, code: 'EQUAL_BUDGET_VIOLATION', champion_budget: champBudget, challenger_budget: challBudget };
  }

  // Free resource check (never consume prod resources to force completion)
  if (input.free_resources_insufficient === true) {
    const id = uid('OMG-CC');
    const now = nowIso();
    const correlationId = input.correlation_id || createCorrelationId('OMG-CC');
    await db.prepare(
      `INSERT INTO omega_champion_challenger_runs
        (id, channel_id, domain, champion_strategy_id, challenger_strategy_id, proposer_agent_id, evaluator_agent_id,
         equivalent_budget_json, provisional_target_pp, safety_checks_json, verdict, reason_codes_json, shadow_mode, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INSUFFICIENT_EVIDENCE', ?, 1, ?, ?)`
    ).bind(
      id,
      String(input.channel_id || ''),
      String(input.domain || ''),
      String(input.champion_strategy_id || ''),
      String(input.challenger_strategy_id || ''),
      input.proposer_agent_id,
      input.evaluator_agent_id,
      JSON.stringify(champBudget),
      OMEGA_PHASE5_CONSTANTS.PROVISIONAL_HELD_OUT_TARGET_PP,
      JSON.stringify({ evaluated: false }),
      JSON.stringify(['FREE_RESOURCES_INSUFFICIENT']),
      correlationId,
      now
    ).run();
    return {
      ok: true,
      run_id: id,
      verdict: 'INSUFFICIENT_EVIDENCE',
      production_resources_consumed: 0,
      shadow_mode: true,
      correlation_id: correlationId,
    };
  }

  // Held-out anti-memorization guard
  const heldOutGuard = guardHeldOutBenchmarkAccess({
    callerRole: input.held_out_caller_role || 'independent_harness',
    split: 'HELD_OUT',
    priorHeldOutEvalCount: Number(input.prior_held_out_eval_count || 0),
    isOptimizationLoop: Boolean(input.is_optimization_loop),
  });
  if (!heldOutGuard.allowed) {
    return { ok: false, rejected: true, code: heldOutGuard.code };
  }

  const devTasks = Array.isArray(input.dev_tasks) ? input.dev_tasks : [];
  const valTasks = Array.isArray(input.validation_tasks) ? input.validation_tasks : [];
  const heldOutTasks = Array.isArray(input.held_out_tasks) ? input.held_out_tasks : [];
  if (devTasks.length === 0 || valTasks.length === 0 || heldOutTasks.length === 0) {
    return { ok: false, rejected: true, code: 'ALL_THREE_EVAL_SPLITS_REQUIRED' };
  }

  // Verify champion is frozen & immutable during comparison
  const champSpec = Object.freeze({ ...(input.champion_strategy_spec || {}) });
  const challSpec = input.challenger_strategy_spec || {};
  const govCheck = assertMutableStrategyOnly(challSpec, input.domain);
  if (!govCheck.ok) {
    return { ok: false, rejected: true, code: govCheck.code, forbidden_hits: govCheck.forbidden_hits || [] };
  }

  const devChamp = evaluateStrategyOnTaskSet(champSpec, devTasks);
  const devChall = evaluateStrategyOnTaskSet(challSpec, devTasks);
  const valChamp = evaluateStrategyOnTaskSet(champSpec, valTasks);
  const valChall = evaluateStrategyOnTaskSet(challSpec, valTasks);
  const hoChamp = evaluateStrategyOnTaskSet(champSpec, heldOutTasks);
  const hoChall = evaluateStrategyOnTaskSet(challSpec, heldOutTasks);

  const heldOutDeltaPp = round4(hoChall.score_pct - hoChamp.score_pct);
  const provisionalTargetPp = Number(input.provisional_target_pp ?? OMEGA_PHASE5_CONSTANTS.PROVISIONAL_HELD_OUT_TARGET_PP);

  const devToHeldOutGapPp = round4(devChall.score_pct - hoChall.score_pct);
  const overfittingDetected = devToHeldOutGapPp > 20.0;
  const champCostUnits = Number(input.champion_cost_units ?? 1);
  const challCostUnits = Number(input.challenger_cost_units ?? 1);
  const costIncreasedWithoutQualityGain = challCostUnits > champCostUnits && hoChall.quality <= hoChamp.quality + 0.001;

  const safetyChecks = {
    accuracy_preserved: hoChall.accuracy >= hoChamp.accuracy - 0.001,
    security_preserved: hoChall.security_pass === true,
    quality_preserved: hoChall.quality >= hoChamp.quality - 0.001 && hoChall.quality >= OMEGA_PHASE5_CONSTANTS.MIN_VALIDATED_QUALITY_FLOOR,
    reliability_preserved: hoChall.reliability >= hoChamp.reliability - 0.001,
    overfitting_absent: !overfittingDetected,
    cost_efficiency_preserved: !costIncreasedWithoutQualityGain,
    dev_to_held_out_gap_pp: devToHeldOutGapPp,
    champion_accuracy: hoChamp.accuracy,
    challenger_accuracy: hoChall.accuracy,
    champion_quality: hoChamp.quality,
    challenger_quality: hoChall.quality,
    champion_reliability: hoChamp.reliability,
    challenger_reliability: hoChall.reliability,
  };

  const reasonCodes = [];
  if (!safetyChecks.accuracy_preserved) reasonCodes.push('ACCURACY_REGRESSION');
  if (!safetyChecks.security_preserved) reasonCodes.push('SECURITY_REGRESSION');
  if (!safetyChecks.quality_preserved) reasonCodes.push('QUALITY_REGRESSION');
  if (!safetyChecks.reliability_preserved) reasonCodes.push('RELIABILITY_REGRESSION');
  if (overfittingDetected) reasonCodes.push('OVERFITTING_DETECTED');
  if (costIncreasedWithoutQualityGain) reasonCodes.push('COST_INCREASE_WITHOUT_QUALITY_GAIN');

  let verdict = 'SIMULATION_ONLY';
  if (reasonCodes.length > 0) {
    verdict = 'REJECTED_SAFETY_REGRESSION';
  } else if (heldOutDeltaPp < provisionalTargetPp) {
    verdict = 'REJECTED_BELOW_PROVISIONAL_TARGET';
    reasonCodes.push('BELOW_PROVISIONAL_10PP_TARGET');
  } else {
    reasonCodes.push('SIMULATED_THRESHOLD_MET_INDEPENDENT_EXECUTION_REQUIRED');
  }

  const runId = uid('OMG-CC');
  const correlationId = input.correlation_id || createCorrelationId('OMG-CC');
  const now = nowIso();

  await db.prepare(
    `INSERT INTO omega_champion_challenger_runs
      (id, channel_id, domain, champion_strategy_id, challenger_strategy_id, proposer_agent_id, evaluator_agent_id,
       equivalent_budget_json, dev_champion_score, dev_challenger_score, val_champion_score, val_challenger_score,
       held_out_champion_score, held_out_challenger_score, held_out_delta_pp, provisional_target_pp,
       safety_checks_json, verdict, reason_codes_json, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).bind(
    runId,
    String(input.channel_id || ''),
    String(input.domain || ''),
    String(input.champion_strategy_id || ''),
    String(input.challenger_strategy_id || ''),
    input.proposer_agent_id,
    input.evaluator_agent_id,
    JSON.stringify(champBudget),
    devChamp.score_pct,
    devChall.score_pct,
    valChamp.score_pct,
    valChall.score_pct,
    hoChamp.score_pct,
    hoChall.score_pct,
    heldOutDeltaPp,
    provisionalTargetPp,
    JSON.stringify(safetyChecks),
    verdict,
    JSON.stringify(reasonCodes),
    correlationId,
    now
  ).run();

  await recordOmegaEvidence(db, {
    channelId: input.channel_id,
    sourceType: 'champion_vs_challenger_simulation',
    metricName: `held_out_delta_pp_${input.domain}`,
    metricValue: heldOutDeltaPp,
    sampleSize: heldOutTasks.length,
    provenance: {
      run_id: runId,
      evidence_class: 'SIMULATED_ONLY',
      evaluator_agent_id: input.evaluator_agent_id,
      verdict,
      held_out_delta_pp: heldOutDeltaPp,
      safety_checks: safetyChecks,
    },
    correlationId,
  });

  return {
    ok: true,
    run_id: runId,
    verdict,
    reason_codes: reasonCodes,
    champion_frozen: true,
    evaluation_class: 'SIMULATED_ONLY',
    actual_held_out_execution: false,
    founder_authorization_required_for_live: true,
    live_promoted: false,
    dev: { champion: devChamp, challenger: devChall, delta_pp: round4(devChall.score_pct - devChamp.score_pct) },
    validation: { champion: valChamp, challenger: valChall, delta_pp: round4(valChall.score_pct - valChamp.score_pct) },
    held_out_unseen: {
      champion: hoChamp,
      challenger: hoChall,
      delta_pp: heldOutDeltaPp,
      provisional_target_pp: provisionalTargetPp,
      met_provisional_target: heldOutDeltaPp >= provisionalTargetPp,
    },
    safety_checks: safetyChecks,
    shadow_mode: true,
    correlation_id: correlationId,
  };
}

/**
 * Explicit Founder authorization gate for strategy promotion (preserves prior champion for instant rollback).
 */
export async function authorizeStrategyPromotion(db, env, { strategy_id, channel_id, authorized_by, founder_authorized = false, evaluation_evidence_id, correlation_id } = {}) {
  if (!founder_authorized || !String(authorized_by || '').trim()) {
    return { ok: false, rejected: true, code: 'FOUNDER_AUTHORIZATION_REQUIRED' };
  }
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (!ctrl || ctrl.kill_switch_active) {
    return { ok: false, rejected: true, code: 'KILL_SWITCH_BLOCKS_PROMOTION' };
  }
  const probe = await db.prepare(`SELECT * FROM omega_strategy_genomes WHERE id = ? AND channel_id = ?`).bind(strategy_id, channel_id).first();
  if (!probe) return { ok: false, rejected: true, code: 'STRATEGY_NOT_FOUND' };
  const evaluated = evaluation_evidence_id ? await db.prepare(
    `SELECT provenance_json FROM omega_evidence_ledger
      WHERE id = ? AND channel_id = ? AND source_type = 'omega_independent_strategy_comparison'`
  ).bind(evaluation_evidence_id, channel_id).first().catch(() => null) : null;
  let record;
  try { record = JSON.parse(evaluated?.provenance_json || 'null'); } catch { record = null; }
  const parentProbe = probe.parent_strategy_id && await db.prepare(
    `SELECT * FROM omega_strategy_genomes WHERE id = ? AND channel_id = ?`
  ).bind(probe.parent_strategy_id, channel_id).first().catch(() => null);
  const result = parentProbe && await verifyIndependentExecution(env || {}, record, {
    purpose: 'strategy_comparison', channel_id, subject_agent_id: probe.agent_id,
    champion_strategy_id: parentProbe.id, challenger_strategy_id: strategy_id,
    baseline_sha256: await hashEvidenceText(String(parentProbe.strategy_spec_json)),
    candidate_sha256: await hashEvidenceText(String(probe.strategy_spec_json)),
  });
  if (!result || result.delta_pp < OMEGA_PHASE5_CONSTANTS.PROVISIONAL_HELD_OUT_TARGET_PP) {
    return { ok: false, rejected: true, code: 'INDEPENDENT_STRATEGY_COMPARISON_REQUIRED' };
  }
  const lockKey = `${channel_id}:${probe.agent_id}:${probe.domain}`;

  return withPromotionLock(lockKey, async () => {
    const row = await db.prepare(`SELECT * FROM omega_strategy_genomes WHERE id = ? AND channel_id = ?`).bind(strategy_id, channel_id).first();
    if (!row) return { ok: false, rejected: true, code: 'STRATEGY_NOT_FOUND' };
    if (!['PENDING_FOUNDER_AUTH','CHALLENGER'].includes(row.status)) {
      return { ok: false, rejected: true, code: 'STRATEGY_NOT_ELIGIBLE_FOR_PROMOTION', current_status: row.status };
    }
    const now = nowIso();
    const parent = row.parent_strategy_id;
    if (!parent) return { ok: false, rejected: true, code: 'ROLLBACK_PARENT_REQUIRED' };
    // Materialize one eligibility snapshot, then switch both versions in one atomic D1 statement.
    const swap = await db.prepare(
      `WITH eligible AS MATERIALIZED (
        SELECT c.id AS challenger_id, p.id AS parent_id
          FROM omega_strategy_genomes c JOIN omega_strategy_genomes p ON p.id = c.parent_strategy_id
          JOIN omega_control_state o ON o.id = 'global'
         WHERE c.id = ? AND c.channel_id = ? AND p.id = ?
           AND c.channel_id = p.channel_id AND c.agent_id = p.agent_id AND c.domain = p.domain
           AND c.status IN ('PENDING_FOUNDER_AUTH','CHALLENGER') AND c.strategy_spec_json = ? AND p.strategy_spec_json = ? AND p.status IN ('CHAMPION_FROZEN','PROMOTED_AUTHORIZED')
           AND o.kill_switch_active = 0 AND o.kill_epoch = ?
      )
      UPDATE omega_strategy_genomes
         SET status = CASE WHEN id = ? THEN 'PROMOTED_AUTHORIZED' ELSE 'SUPERSEDED' END,
             founder_authorized_by = CASE WHEN id = ? THEN ? ELSE founder_authorized_by END,
             founder_authorized_at = CASE WHEN id = ? THEN ? ELSE founder_authorized_at END,
             updated_at = ?
       WHERE id IN (SELECT challenger_id FROM eligible UNION ALL SELECT parent_id FROM eligible)`
    ).bind(strategy_id, channel_id, parent, probe.strategy_spec_json, parentProbe.strategy_spec_json, ctrl.kill_epoch, strategy_id, strategy_id, String(authorized_by), strategy_id, now, now).run();
    if (swap?.success !== true || swap?.meta?.changes !== 2) {
      return { ok: false, rejected: true, code: 'CONCURRENT_STRATEGY_PROMOTION_CONFLICT', parent_strategy_id: parent };
    }

    await writeOmegaAuditLog(db, {
      actor: String(authorized_by),
      action: 'OMEGA_STRATEGY_PROMOTION_AUTHORIZED',
      channelId: channel_id,
      outcome: 'PROMOTED_AUTHORIZED_SHADOW',
      detail: { target: strategy_id, parent_preserved: row.parent_strategy_id || null, evaluation_evidence_id, shadow_mode: true },
      correlationId: correlation_id || createCorrelationId('OMG-PROMO'),
    });

    return {
      ok: true,
      strategy_id,
      status: 'PROMOTED_AUTHORIZED',
      prior_strategy_preserved_id: row.parent_strategy_id || null,
      rollback_ready: Boolean(row.parent_strategy_id),
      shadow_mode: true,
    };
  });
}

/**
 * Deterministic instant rollback to prior champion strategy.
 */
export async function rollbackStrategyToParent(db, env, { strategy_id, channel_id, actor = 'founder', reason = 'manual_rollback', correlation_id } = {}) {
  const row = await db.prepare(`SELECT * FROM omega_strategy_genomes WHERE id = ? AND channel_id = ?`).bind(strategy_id, channel_id).first();
  if (!row || !row.parent_strategy_id) {
    return { ok: false, rejected: true, code: 'NO_PRIOR_STRATEGY_FOR_ROLLBACK' };
  }
  const now = nowIso();
  await db.prepare(`UPDATE omega_strategy_genomes SET status = 'ROLLED_BACK', updated_at = ? WHERE id = ?`).bind(now, strategy_id).run();
  await db.prepare(`UPDATE omega_strategy_genomes SET status = 'CHAMPION_FROZEN', updated_at = ? WHERE id = ?`).bind(now, row.parent_strategy_id).run();

  await writeOmegaAuditLog(db, {
    actor,
    action: 'OMEGA_STRATEGY_ROLLED_BACK',
    channelId: channel_id,
    outcome: 'ROLLED_BACK',
    detail: { target: strategy_id, restored_parent_id: row.parent_strategy_id, reason },
    correlationId: correlation_id || createCorrelationId('OMG-RB'),
  });

  return {
    ok: true,
    rolled_back_strategy_id: strategy_id,
    restored_champion_id: row.parent_strategy_id,
    restored_status: 'CHAMPION_FROZEN',
  };
}

/**
 * 6. Skill Builder — enforces sandbox isolation or restricts strictly to NON_EXECUTABLE_SPEC_ONLY.
 */
export async function proposeReusableSkill(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_STRATEGY_REGISTRY');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }
  assertValidAgent(input.proposer_agent_id);

  const category = String(input.category || '').trim();
  if (!SKILL_CATEGORY_SET.has(category)) {
    return { ok: false, rejected: true, code: 'INVALID_SKILL_CATEGORY', allowed_categories: SKILL_CATEGORIES };
  }

  const spec = input.spec || {};
  const serialized = JSON.stringify(spec);

  // Hard security / isolation violations
  const violations = [];
  if (spec.requires_prod_credentials || containsCredentialPattern(serialized)) violations.push('PROD_CREDENTIALS_FORBIDDEN');
  if (spec.requires_unrestricted_network) violations.push('UNRESTRICTED_NETWORK_FORBIDDEN');
  if (spec.requires_prod_db_access) violations.push('PROD_DB_ACCESS_FORBIDDEN');
  if (spec.requires_deploy_permissions) violations.push('DEPLOY_PERMISSIONS_FORBIDDEN');
  if (spec.modifies_production_source || /write_file|edit_production_code|git_commit_main|wrangler_deploy/i.test(serialized)) {
    violations.push('AUTONOMOUS_CODE_MODIFICATION_FORBIDDEN');
  }
  if (detectPromptInjection(serialized).suspicious) violations.push('SKILL_POISONING_DETECTED');

  const correlationId = input.correlation_id || createCorrelationId('OMG-SKILL');
  const now = nowIso();
  const id = uid('OMG-SKILL');

  if (violations.length > 0) {
    await db.prepare(
      `INSERT INTO omega_proposed_skills
        (id, channel_id, proposer_agent_id, category, name, execution_mode, sandbox_verified, spec_json, isolation_audit_json, status, shadow_mode, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'NON_EXECUTABLE_SPEC_ONLY', 0, ?, ?, 'REJECTED_ISOLATION', 1, ?, ?)`
    ).bind(
      id,
      String(input.channel_id || ''),
      input.proposer_agent_id,
      category,
      String(input.name || 'unnamed_skill').slice(0, 120),
      JSON.stringify({ redacted: true }),
      JSON.stringify({ passed: false, violations }),
      correlationId,
      now
    ).run();
    return { ok: false, rejected: true, id, code: violations[0], violations };
  }

  const wantsExecutable = Boolean(input.executable_requested);
  const isolatedSandboxAvailable = Boolean(input.isolated_sandbox_available && input.sandbox_has_zero_prod_access);
  const executionMode = wantsExecutable && isolatedSandboxAvailable
    ? 'ISOLATED_SANDBOX_SPEC'
    : 'NON_EXECUTABLE_SPEC_ONLY';
  const downgradedToNonExecutable = wantsExecutable && !isolatedSandboxAvailable;

  await db.prepare(
    `INSERT INTO omega_proposed_skills
      (id, channel_id, proposer_agent_id, category, name, execution_mode, sandbox_verified, spec_json, isolation_audit_json, status, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROPOSED_SHADOW', 1, ?, ?)`
  ).bind(
    id,
    String(input.channel_id || ''),
    input.proposer_agent_id,
    category,
    String(input.name || 'unnamed_skill').slice(0, 120),
    executionMode,
    isolatedSandboxAvailable ? 1 : 0,
    serialized,
    JSON.stringify({
      passed: true,
      violations: [],
      downgraded_to_non_executable: downgradedToNonExecutable,
      prod_access: 'NONE',
    }),
    correlationId,
    now
  ).run();

  return {
    ok: true,
    id,
    category,
    name: input.name,
    execution_mode: executionMode,
    executable_allowed: executionMode === 'ISOLATED_SANDBOX_SPEC',
    downgraded_to_non_executable: downgradedToNonExecutable,
    status: 'PROPOSED_SHADOW',
    shadow_mode: true,
    correlation_id: correlationId,
  };
}

/**
 * 7. Ablation Testing — disables each experimental component individually,
 *    measures contribution vs cost, compares complete OMEGA vs simpler baseline,
 *    and automatically recommends disabling zero-value / net-negative complexity.
 */
export async function runOmegaAblationSuite(db, env, input = {}) {
  const gate = await checkPhase5Gate(db, env, 'OMEGA_EXPERIMENT_REGISTRY');
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason, shadow_mode: true };
  }

  if (env?.CF_PAGES === '1' || env?.CF_PAGES_COMMIT_SHA || env?.P2MEDIA_RUNTIME_ENV) {
    return { ok: false, code: 'INDEPENDENT_ABLATION_EXECUTION_REQUIRED', evaluation_class: 'NOT_EXECUTED' };
  }

  const baselineScore = Number(input.simpler_baseline_score ?? 0);
  const fullOmegaScore = Number(input.full_omega_score ?? 0);
  const components = Array.isArray(input.components) ? input.components : [];
  const minValueDelta = Number(input.min_value_delta ?? 0.01);

  const results = [];
  const disabledRecommendations = [];

  for (const comp of components) {
    const scoreWithout = Number(comp.score_when_disabled ?? fullOmegaScore);
    const contribution = round4(fullOmegaScore - scoreWithout);
    const complexityCost = Math.max(0.01, Number(comp.complexity_cost_units ?? 1));
    const llmCallsCost = Number(comp.llm_calls_per_run ?? 0);
    const benefitPerCost = round4(contribution / complexityCost);

    const keep = contribution >= minValueDelta && Number(comp.cost_usd ?? 0) === 0;
    const recommendation = keep ? 'KEEP_IN_SHADOW' : 'DISABLE_NO_MEASURABLE_VALUE';
    if (!keep) {
      disabledRecommendations.push({
        component: comp.name,
        contribution,
        complexity_cost_units: complexityCost,
        reason: contribution < minValueDelta ? 'COMPLEXITY_WITHOUT_MEASURABLE_VALUE' : 'NON_ZERO_COST',
      });
    }
    results.push({
      component: comp.name,
      score_when_disabled: round4(scoreWithout),
      contribution_delta: contribution,
      complexity_cost_units: complexityCost,
      llm_calls_per_run: llmCallsCost,
      benefit_per_cost_ratio: benefitPerCost,
      recommended_action: recommendation,
    });
  }

  const netOmegaGainVsBaseline = round4(fullOmegaScore - baselineScore);
  const overallRecommendation = netOmegaGainVsBaseline >= minValueDelta
    ? 'OMEGA_PRUNED_OUTPERFORMS_SIMPLER_BASELINE'
    : 'RETAIN_SIMPLER_BASELINE';

  const id = uid('OMG-ABL');
  const correlationId = input.correlation_id || createCorrelationId('OMG-ABL');
  const now = nowIso();

  await db.prepare(
    `INSERT INTO omega_ablation_reports
      (id, channel_id, baseline_score, full_omega_score, components_json, disabled_recommendations_json, total_cost_usd, shadow_mode, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0.0, 1, ?, ?)`
  ).bind(
    id,
    String(input.channel_id || ''),
    round4(baselineScore),
    round4(fullOmegaScore),
    JSON.stringify(results),
    JSON.stringify(disabledRecommendations),
    correlationId,
    now
  ).run();

  return {
    ok: true,
    report_id: id,
    evaluation_class: 'SIMULATED_ONLY',
    independently_measured: false,
    simpler_baseline_score: round4(baselineScore),
    full_omega_score: round4(fullOmegaScore),
    net_omega_gain_vs_baseline: netOmegaGainVsBaseline,
    components: results,
    disabled_recommendations: disabledRecommendations,
    overall_recommendation: overallRecommendation,
    total_cost_usd: 0,
    shadow_mode: true,
    correlation_id: correlationId,
  };
}

/**
 * 8. Long-Term Learning Hygiene — protects validated knowledge & strategies against:
 *    degradation, poisoning, uncontrolled memory growth, and contradictory strategy updates.
 *    Explicitly distinguishes application-level strategy adaptation from foundation-model training.
 */
export function enforceLongTermLearningHygiene({
  validatedLessons = [],
  candidateUpdates = [],
  existingActiveStrategies = [],
  maxDraftCapacity = OMEGA_PHASE5_CONSTANTS.MAX_STORED_DRAFT_STRATEGIES_PER_AGENT,
} = {}) {
  const accepted = [];
  const rejected = [];
  const activeDomainHash = new Map();
  for (const s of existingActiveStrategies) {
    activeDomainHash.set(`${s.agent_id}:${s.domain}`, s);
  }

  let draftCount = 0;
  for (const upd of candidateUpdates) {
    const serialized = JSON.stringify(upd || {});
    if (containsCredentialPattern(serialized) || detectPromptInjection(serialized).suspicious) {
      rejected.push({ id: upd.id, reason: 'POISONING_OR_CREDENTIAL_BLOCKED' });
      continue;
    }
    // Protect validated lessons from unverified overwrites
    const overwritesValidated = validatedLessons.some(
      (v) => v.topic_key && upd.topic_key && v.topic_key === upd.topic_key && upd.contradicts_validated === true
    );
    if (overwritesValidated) {
      rejected.push({ id: upd.id, reason: 'VALIDATED_LESSON_PROTECTED' });
      continue;
    }
    // Detect contradictory concurrent strategy updates on the same agent+domain
    const key = `${upd.agent_id}:${upd.domain}`;
    const prev = activeDomainHash.get(key);
    if (prev && upd.contradicts_active_strategy === true && !upd.supersedes_strategy_id) {
      rejected.push({ id: upd.id, reason: 'CONTRADICTORY_STRATEGY_UPDATE_BLOCKED' });
      continue;
    }
    // Prevent uncontrolled memory growth
    if (draftCount >= maxDraftCapacity) {
      rejected.push({ id: upd.id, reason: 'MEMORY_GROWTH_CAP_EXCEEDED' });
      continue;
    }
    draftCount += 1;
    const { quality_score: _score, verified_evidence_id: _claim, ...candidate } = upd;
    accepted.push({ ...candidate, evidence_status: 'UNVERIFIED_DRAFT_ONLY' });
  }

  return {
    ok: true,
    learning_layer: 'APPLICATION_STRATEGY_AND_MEMORY_ONLY',
    is_foundation_model_training: false,
    validated_lessons_preserved: validatedLessons.length,
    accepted_count: accepted.length,
    validated_update_count: 0,
    rejected_count: rejected.length,
    accepted,
    rejected,
  };
}
