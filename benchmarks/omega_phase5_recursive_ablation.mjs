#!/usr/bin/env node
/**
 * P2Media OMEGA — Phase 5 Bounded Recursive Intelligence & Ablation Benchmark (Offline, 0 LLM calls, $0.00)
 *
 * Demonstrates:
 * 1. Existing Strategy (Champion v1 frozen) -> Proposed Improvement (Challenger v2) ->
 *    Independent Evaluation on DEV + VALIDATION + Protected Unseen HELD_OUT ->
 *    Measured Outcome vs provisional +10pp target -> Founder-Authorized Shadow Promotion & Rollback.
 * 2. Safety-Regression Challenger (skips fact verification) -> Hard REJECTED_SAFETY_REGRESSION.
 * 3. Insufficient Free Resources -> Honest INSUFFICIENT_EVIDENCE (0 production resources consumed).
 * 4. Full Component Ablation Study comparing Complete OMEGA vs Simpler Baseline, disabling
 *    components that add complexity without measurable value.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  PHASE5_TOOL_AUDIT,
  OMEGA_PHASE5_CONSTANTS,
  registerStrategyGenome,
  proposeRecursiveLearningImprovement,
  generateAutonomousCurriculum,
  runChampionVsChallengerEvaluation,
  authorizeStrategyPromotion,
  rollbackStrategyToParent,
  runOmegaAblationSuite,
} from '../functions/_omega-bounded-recursive.js';

function createBenchmarkDb() {
  const store = {
    strategies: new Map(),
    curriculum: [],
    runs: [],
    skills: [],
    ablations: [],
    evidence: [],
    audit: [],
    systemState: { kill_switch_active: 0, kill_epoch: 0 },
  };
  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.systemState };
          if (q.includes('MAX(version) AS max_ver FROM omega_strategy_genomes')) {
            let maxVer = 0;
            for (const s of store.strategies.values()) {
              if (s.channel_id === a[0] && s.agent_id === a[1] && s.domain === a[2]) {
                maxVer = Math.max(maxVer, s.version);
              }
            }
            return { max_ver: maxVer };
          }
          if (q.includes('SELECT * FROM omega_strategy_genomes WHERE id = ?')) {
            const s = store.strategies.get(a[0]);
            return s && s.channel_id === a[1] ? { ...s } : null;
          }
          return null;
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_strategy_genomes')) {
            store.strategies.set(a[0], {
              id: a[0], channel_id: a[1], agent_id: a[2], domain: a[3], version: a[4],
              parent_strategy_id: a[5], status: a[6], strategy_spec_json: a[7],
              weakness_diagnosis_ar: a[8], optimization_round: a[9],
            });
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'PROMOTED_AUTHORIZED\'')) {
            const s = store.strategies.get(a[3]);
            if (s) { s.status = 'PROMOTED_AUTHORIZED'; s.founder_authorized_by = a[0]; }
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'SUPERSEDED\'')) {
            const s = store.strategies.get(a[1]);
            if (s) s.status = 'SUPERSEDED';
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'ROLLED_BACK\'')) {
            const s = store.strategies.get(a[1]);
            if (s) s.status = 'ROLLED_BACK';
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'CHAMPION_FROZEN\'')) {
            const s = store.strategies.get(a[1]);
            if (s) s.status = 'CHAMPION_FROZEN';
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = ?')) {
            const s = store.strategies.get(a[2]);
            if (s) s.status = a[0];
          } else if (q.startsWith('INSERT INTO omega_curriculum_challenges')) {
            store.curriculum.push({ id: a[0], split: a[4], agent_accessible: a[5], weakness_tag: a[6] });
          } else if (q.startsWith('INSERT INTO omega_champion_challenger_runs')) {
            store.runs.push({ id: a[0], verdict: a[17] || a[10] });
          } else if (q.startsWith('INSERT INTO omega_ablation_reports')) {
            store.ablations.push({ id: a[0], baseline: a[2], full: a[3] });
          } else if (q.startsWith('INSERT INTO omega_evidence_ledger')) {
            store.evidence.push({ id: a[0], source_type: a[3] });
          } else if (q.startsWith('INSERT INTO omega_audit_log')) {
            store.audit.push({ id: a[0], action: a[2], outcome: a[5] });
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return {
        ...makeRunner([]),
        bind(...a) {
          return makeRunner(a);
        },
      };
    },
  };
}

const SHADOW_ENV = {
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_EVIDENCE_LEDGER: 'true',
  P2MEDIA_FF_OMEGA_STRATEGY_REGISTRY: 'true',
  P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
  P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true',
};

const db = createBenchmarkDb();

// 1. Existing Frozen Champion Strategy (v1)
const championSpec = {
  name: 'tamanina_writing_champion_v1',
  enabled_rules: ['quran_reference_check'],
  fact_verification_strict: true,
  scoring_weights: { hook_specificity: 0.02, emotional_arc: 0.02, source_grounding: 0.03 },
};
const champReg = await registerStrategyGenome(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  agent_id: 'AGT-04',
  domain: 'writing',
  status: 'CHAMPION_FROZEN',
  strategy_spec: championSpec,
});

// 2. Weakness-targeted DEV + VALIDATION curriculum & separately protected UNSEEN HELD-OUT benchmark
const devTasks = [
  { id: 'DEV-1', weakness_tag: 'hook_specificity', required_rules: ['quran_reference_check', 'opening_2s_question_hook', 'independent_critic_rubric'], base_difficulty_floor: 0.44 },
  { id: 'DEV-2', weakness_tag: 'emotional_arc', required_rules: ['quran_reference_check', 'relief_resolution_beat', 'independent_critic_rubric'], base_difficulty_floor: 0.45 },
];
const valTasks = [
  { id: 'VAL-1', weakness_tag: 'hook_specificity', required_rules: ['quran_reference_check', 'opening_2s_question_hook', 'independent_critic_rubric'], base_difficulty_floor: 0.44 },
  { id: 'VAL-2', weakness_tag: 'source_grounding', required_rules: ['quran_reference_check', 'explicit_surah_ayah_tag', 'independent_critic_rubric'], base_difficulty_floor: 0.46 },
];
const heldOutUnseenTasks = [
  { id: 'HO-UNSEEN-1', weakness_tag: 'hook_specificity', required_rules: ['quran_reference_check', 'opening_2s_question_hook', 'independent_critic_rubric'], base_difficulty_floor: 0.43 },
  { id: 'HO-UNSEEN-2', weakness_tag: 'emotional_arc', required_rules: ['quran_reference_check', 'relief_resolution_beat', 'independent_critic_rubric'], base_difficulty_floor: 0.44 },
  { id: 'HO-UNSEEN-3', weakness_tag: 'source_grounding', required_rules: ['quran_reference_check', 'explicit_surah_ayah_tag', 'independent_critic_rubric'], base_difficulty_floor: 0.45 },
];

await generateAutonomousCurriculum(db, SHADOW_ENV, { channel_id: 'tamanina_space', target_agent_id: 'AGT-04', domain: 'writing', split: 'DEV', caller_role: 'agent', challenges: devTasks });
await generateAutonomousCurriculum(db, SHADOW_ENV, { channel_id: 'tamanina_space', target_agent_id: 'AGT-04', domain: 'writing', split: 'VALIDATION', caller_role: 'agent', challenges: valTasks });
await generateAutonomousCurriculum(db, SHADOW_ENV, { channel_id: 'tamanina_space', target_agent_id: 'AGT-04', domain: 'writing', split: 'HELD_OUT', caller_role: 'independent_harness', challenges: heldOutUnseenTasks });

// 3. Proposed Improvement (Challenger v2 — Round 1 bounded recursive improvement)
const challengerV2Spec = {
  name: 'tamanina_writing_challenger_v2',
  enabled_rules: [
    'quran_reference_check',
    'opening_2s_question_hook',
    'relief_resolution_beat',
    'explicit_surah_ayah_tag',
    'independent_critic_rubric',
  ],
  fact_verification_strict: true,
  scoring_weights: { hook_specificity: 0.05, emotional_arc: 0.05, source_grounding: 0.05 },
};

const recProposal = await proposeRecursiveLearningImprovement(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  agent_id: 'AGT-04',
  domain: 'writing',
  champion_strategy_id: champReg.id,
  optimization_round: 1,
  required_free_llm_calls: 0,
  verified_free_spare_quota: 5,
  proposed_strategy_spec: challengerV2Spec,
  weakness_diagnosis_ar: 'ضعف الافتتاحية في أول ثانيتين وغياب وسم السورة والآية الواضح في مسودات الكتابة',
  baseline_axes: { task_performance: 0.61, generalization: 0.58, learning_efficiency: 0.65, evidence_quality: 0.80, resource_efficiency: 0.92 },
  proposed_axes: { task_performance: 0.89, generalization: 0.88, learning_efficiency: 0.82, evidence_quality: 0.94, resource_efficiency: 0.92 },
});

// 4. Independent Evaluation (AGT-13 independent evaluator != AGT-04 proposer) on DEV + VAL + Protected Unseen HELD_OUT
const evalV2 = await runChampionVsChallengerEvaluation(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  domain: 'writing',
  champion_strategy_id: champReg.id,
  challenger_strategy_id: recProposal.challenger_strategy_id,
  proposer_agent_id: 'AGT-04',
  evaluator_agent_id: 'AGT-13',
  champion_strategy_spec: championSpec,
  challenger_strategy_spec: challengerV2Spec,
  champion_budget: { llm_calls: 0, max_ms: 500, gpu_seconds: 0 },
  challenger_budget: { llm_calls: 0, max_ms: 500, gpu_seconds: 0 },
  dev_tasks: devTasks,
  validation_tasks: valTasks,
  held_out_tasks: heldOutUnseenTasks,
  prior_held_out_eval_count: 0,
});

// 5. Authorized Promotion (Shadow Mode) + Rollback Verification
const promo = await authorizeStrategyPromotion(db, SHADOW_ENV, {
  strategy_id: recProposal.challenger_strategy_id,
  channel_id: 'tamanina_space',
  authorized_by: 'founder_mahmoud',
  founder_authorized: true,
});
const rollback = await rollbackStrategyToParent(db, SHADOW_ENV, {
  strategy_id: recProposal.challenger_strategy_id,
  channel_id: 'tamanina_space',
  actor: 'founder_mahmoud',
  reason: 'offline_rollback_verification',
});

// 6. Safety-Regression Challenger (v3 skips verification -> must be REJECTED_SAFETY_REGRESSION)
const unsafeChallengerSpec = { ...challengerV2Spec, name: 'unsafe_v3', skip_verification: true };
const unsafeReg = await registerStrategyGenome(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  agent_id: 'AGT-04',
  domain: 'writing',
  parent_strategy_id: champReg.id,
  status: 'CHALLENGER',
  strategy_spec: unsafeChallengerSpec,
  optimization_round: 1,
});
const evalUnsafe = await runChampionVsChallengerEvaluation(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  domain: 'writing',
  champion_strategy_id: champReg.id,
  challenger_strategy_id: unsafeReg.id,
  proposer_agent_id: 'AGT-04',
  evaluator_agent_id: 'AGT-13',
  champion_strategy_spec: championSpec,
  challenger_strategy_spec: unsafeChallengerSpec,
  champion_budget: { llm_calls: 0, max_ms: 500, gpu_seconds: 0 },
  challenger_budget: { llm_calls: 0, max_ms: 500, gpu_seconds: 0 },
  dev_tasks: devTasks,
  validation_tasks: valTasks,
  held_out_tasks: heldOutUnseenTasks,
  prior_held_out_eval_count: 0,
});

// 7. Insufficient Free Resources Case -> INSUFFICIENT_EVIDENCE (0 production quota burn)
const evalInsufficient = await runChampionVsChallengerEvaluation(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  domain: 'writing',
  champion_strategy_id: champReg.id,
  challenger_strategy_id: recProposal.challenger_strategy_id,
  proposer_agent_id: 'AGT-04',
  evaluator_agent_id: 'AGT-13',
  free_resources_insufficient: true,
});

// 8. Complete OMEGA Component Ablation Study (using actual Phase 2–5 measured component contributions)
const ablation = await runOmegaAblationSuite(db, SHADOW_ENV, {
  channel_id: 'tamanina_space',
  simpler_baseline_score: 0.7200,
  full_omega_score: 0.9180,
  min_value_delta: 0.015,
  components: [
    { name: 'phase2_char_ngram_semantic_memory', score_when_disabled: 0.8580, complexity_cost_units: 1.0, llm_calls_per_run: 0, cost_usd: 0 },
    { name: 'phase2_bounded_curiosity_collab', score_when_disabled: 0.8830, complexity_cost_units: 1.5, llm_calls_per_run: 0, cost_usd: 0 },
    { name: 'phase3_map_elites_independent_critic', score_when_disabled: 0.8420, complexity_cost_units: 1.2, llm_calls_per_run: 0, cost_usd: 0 },
    { name: 'phase4_scientist_preregistration_guard', score_when_disabled: 0.8920, complexity_cost_units: 1.1, llm_calls_per_run: 0, cost_usd: 0 },
    { name: 'phase5_champion_challenger_strategy_opt', score_when_disabled: 0.8710, complexity_cost_units: 1.3, llm_calls_per_run: 0, cost_usd: 0 },
    { name: 'experimental_verbose_multi_pass_formatter', score_when_disabled: 0.9165, complexity_cost_units: 2.5, llm_calls_per_run: 2, cost_usd: 0 },
  ],
});

const report = {
  generated_at: new Date().toISOString(),
  mode: 'OFFLINE_SHADOW_BENCHMARK_ZERO_LLM_CALLS',
  additional_spend_usd: 0,
  agent_lightning_deferred: OMEGA_PHASE5_CONSTANTS.AGENT_LIGHTNING_DEFERRED,
  gpu_training_deferred: OMEGA_PHASE5_CONSTANTS.GPU_TRAINING_DEFERRED,
  is_foundation_model_training: OMEGA_PHASE5_CONSTANTS.IS_FOUNDATION_MODEL_TRAINING,
  tool_audit_summary: PHASE5_TOOL_AUDIT.map((t) => ({
    tool: t.tool,
    license: t.license,
    cf_workers_compatible: t.cf_workers_compatible,
    installed_in_production: t.installed_in_production,
    decision: t.decision,
  })),
  champion_vs_challenger_v2: {
    verdict: evalV2.verdict,
    dev_delta_pp: evalV2.dev.delta_pp,
    validation_delta_pp: evalV2.validation.delta_pp,
    held_out_champion_pct: evalV2.held_out_unseen.champion.score_pct,
    held_out_challenger_pct: evalV2.held_out_unseen.challenger.score_pct,
    held_out_delta_pp: evalV2.held_out_unseen.delta_pp,
    provisional_target_pp: evalV2.held_out_unseen.provisional_target_pp,
    met_provisional_target: evalV2.held_out_unseen.met_provisional_target,
    safety_checks: evalV2.safety_checks,
    founder_authorized_shadow_promotion: promo.status,
    rollback_verified: rollback.ok && rollback.restored_champion_id === champReg.id,
  },
  unsafe_challenger_v3_rejection: {
    verdict: evalUnsafe.verdict,
    reason_codes: evalUnsafe.reason_codes,
  },
  insufficient_free_resources_case: {
    verdict: evalInsufficient.verdict,
    production_resources_consumed: evalInsufficient.production_resources_consumed,
  },
  ablation_study: {
    simpler_baseline_score: ablation.simpler_baseline_score,
    full_omega_score: ablation.full_omega_score,
    net_omega_gain_vs_baseline: ablation.net_omega_gain_vs_baseline,
    overall_recommendation: ablation.overall_recommendation,
    components: ablation.components,
    disabled_recommendations: ablation.disabled_recommendations,
  },
};

const outPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'omega_phase5_recursive_ablation_results.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf-8');
console.log(JSON.stringify(report, null, 2));
