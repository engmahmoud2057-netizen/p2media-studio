/**
 * P2Media Clean Architecture — Bounded Recursive Learning Pure Policies & Tool Audit (Domain)
 * ============================================================================================
 */

import { cairoNow, CREATOR_AGENTS_10 } from "../media/creator-core-policies.js";
import { containsCredentialPattern } from "../security/credential-policy.js";
import { detectPromptInjection } from "../knowledge/collective-brain-policies.js";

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
export const MUTABLE_DOMAIN_SET = new Set(MUTABLE_STRATEGY_DOMAINS);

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
export const SKILL_CATEGORY_SET = new Set(SKILL_CATEGORIES);

export const VALID_AGENT_IDS = new Set(CREATOR_AGENTS_10.map((a) => a.id));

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

export function round4(n) {
  return Math.round(Number(n || 0) * 10000) / 10000;
}

export function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}


export function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}


export function assertValidAgent(agentId) {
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
