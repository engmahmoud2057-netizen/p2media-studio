/**
 * OMEGA 12 FORGE — Intelligence Lab (`forge/intelligence/intelligence_lab.mjs`)
 * =============================================================================
 * Dedicated laboratory for improving cognitive capabilities across all 12 OMEGA layers
 * (including FORGE itself) via the strict 10-stage scientific workflow:
 *   1. Baseline -> 2. Limitation Diagnosis -> 3. Independent Hypothesis ->
 *   4. Controlled Experiment -> 5. Isolated Candidate Implementation ->
 *   6. Fresh Unseen Case Evaluation -> 7. Improvement / Regression Measurement ->
 *   8. SYNAPSE Recording -> 9. FRACTAL Skill Extraction ->
 *   10. Knowledge Promotion & Founder Approval.
 *
 * NEVER alters frozen V4 or active V5 protocols.
 */

import { computeCia100xSnapshot } from '../skills/cia_100x_metrics.mjs';
import {
  SYNAPSE_V2_CONFIG,
  recordAutonomousLearning,
  selectSynapseV2AdvisoryHints,
} from '../../functions/_omega-synapse-layer.js';

export { SYNAPSE_V2_CONFIG, recordAutonomousLearning, selectSynapseV2AdvisoryHints };

export const INTELLIGENCE_LAB_STAGES = Object.freeze([
  'BASELINE',
  'LIMITATION_DIAGNOSIS',
  'INDEPENDENT_HYPOTHESIS',
  'CONTROLLED_EXPERIMENT',
  'ISOLATED_CANDIDATE',
  'FRESH_UNSEEN_EVALUATION',
  'IMPROVEMENT_REGRESSION_MEASUREMENT',
  'SYNAPSE_RECORDING',
  'FRACTAL_SKILL_EXTRACTION',
  'KNOWLEDGE_PROMOTION_FOUNDER_GATE',
]);

export const FORBIDDEN_FROZEN_PROTOCOLS = new Set([
  'CONF-20261215-V4',
  'CONF-20261215-V5-CONFIRMATORY',
]);

/**
 * Diagnose institutional traces/failures and produce a structured, non-contaminating
 * cognitive improvement experiment plan for any of the 12 OMEGA layers.
 */
export function buildCognitiveImprovementPlan({
  targetLayer = 'L05_SYNAPSE_EXPERIENCE_TRANSFER',
  campaignId = 'CONF-OMEGA12-FORGE-ABCD',
  baselinePassRatePct = 0,
  observedFailureModes = [],
  hypothesisAr = '',
  proposerEmployeeId = 'AGT-11',
  arxivReferences = [],
  ciaInputs = {},
} = {}) {
  if (FORBIDDEN_FROZEN_PROTOCOLS.has(String(campaignId || '').trim())) {
    return {
      ok: false,
      code: 'FROZEN_OMEGA11_PROTOCOL_MODIFICATION_FORBIDDEN',
    };
  }
  const cleanFailures = (observedFailureModes || []).slice(0, 10);
  const ciaSnapshot = computeCia100xSnapshot(ciaInputs);

  return {
    ok: true,
    lab: 'OMEGA_INTELLIGENCE_LAB',
    target_layer: targetLayer,
    campaign_id: campaignId,
    proposer_employee_id: proposerEmployeeId,
    workflow_stages: INTELLIGENCE_LAB_STAGES,
    current_stage: 'CONTROLLED_EXPERIMENT',
    experiment_plan: {
      baseline_pass_rate_pct: Number(baselinePassRatePct || 0),
      diagnosed_limitations: cleanFailures,
      hypothesis_ar: String(hypothesisAr || 'اختبار تحسين معرفي معزول على حالات غير مرئية جديدة لقياس الفرق السببي الصافي دون انحدار.'),
      arms: [
        { id: 'A_BASE_QUALIFIED', label: 'Qualified Base Model (Gemini/DeepSeek floor)' },
        { id: 'B_OMEGA11', label: 'OMEGA 11 Baseline' },
        { id: 'C_OMEGA12_FORGE', label: 'OMEGA 12 with FORGE' },
        { id: 'D_OMEGA12_FORGE_ACCUMULATED', label: 'OMEGA 12 with FORGE + Accumulated Reusable Inventions' },
      ],
      fresh_unseen_holdouts_required: true,
      regression_guard_required: true,
      requires_founder_promotion_approval: true,
      arxiv_references: (arxivReferences || []).slice(0, 5),
      frozen_v4_v5_untouched: true,
      cost_usd: 0,
    },
    cia_100x_snapshot: ciaSnapshot,
  };
}

/**
 * Evaluate Candidate vs Baseline on fresh unseen cases with strict improvement/regression measurement.
 */
export function evaluateCognitiveCandidate({
  baselineResults = [],
  candidateResults = [],
  minImprovementPp = 5.0,
} = {}) {
  const n = Math.min(baselineResults.length, candidateResults.length);
  if (n === 0) {
    return { ok: false, code: 'EMPTY_EVALUATION_SAMPLE', verdict: 'INCONCLUSIVE' };
  }
  let basePass = 0;
  let candPass = 0;
  let regressions = 0;
  let improvements = 0;

  for (let i = 0; i < n; i += 1) {
    const b = Boolean(baselineResults[i]?.passed);
    const c = Boolean(candidateResults[i]?.passed);
    if (b) basePass += 1;
    if (c) candPass += 1;
    if (b && !c) regressions += 1;
    if (!b && c) improvements += 1;
  }

  const basePct = Number(((basePass / n) * 100).toFixed(2));
  const candPct = Number(((candPass / n) * 100).toFixed(2));
  const deltaPp = Number((candPct - basePct).toFixed(2));
  const regressionFree = regressions === 0;
  const eligibleForSynapseFractal = deltaPp >= minImprovementPp && regressions <= improvements;

  return {
    ok: true,
    sample_size: n,
    baseline_pass_rate_pct: basePct,
    candidate_pass_rate_pct: candPct,
    delta_pp: deltaPp,
    improvements,
    regressions,
    regression_free: regressionFree,
    eligible_for_synapse_and_fractal: eligibleForSynapseFractal,
    verdict: deltaPp < 0
      ? 'REJECTED_NEGATIVE_TRANSFER'
      : eligibleForSynapseFractal
        ? 'CANDIDATE_IMPROVED_PENDING_FOUNDER_PROMOTION'
        : 'INCONCLUSIVE_INSUFFICIENT_GAIN',
  };
}
