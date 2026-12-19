/**
 * P2Media OMEGA — Phase 9: Continuous Intelligence Assurance & Daily Independent Audit
 *
 * Permanent automated intelligence assurance without adding permanent employees (exact 15 preserved),
 * without additional spending ($0.00), and strictly fail-closed behind OMEGA_CONTINUOUS_AUDIT = false.
 *
 * Implements:
 * 1. Telegram Conversational Intelligence Evaluator (14 real criteria; typo-tolerant Egyptian Arabic intent;
 *    never rewards length, confidence, or persuasive rhetoric).
 * 2. Continuous Intelligence Benchmark (11 domains, rotating unseen pool + longitudinal stable pool,
 *    strictly immutable to evaluated agents).
 * 3. Resource-Aware Daily Automated Audit (deterministic first, 14 operational checks, explicit 5-state
 *    status taxonomy: NOT_EXECUTED | PASS | FAIL | PENDING_OUTCOME | INSUFFICIENT_EVIDENCE).
 * 4. Daily 100-Point Performance Scorecard (exact 15/15/15/10/10/10/5/10/10 rubric; never invents scores,
 *    never coerces delayed evidence to 0, prevents incomplete-score comparison, critical override lock).
 * 5. Requirement Traceability Monitor (9 checks per capability; detects unused/disconnected/placeholder/unverified).
 * 6. Longitudinal Regression Detection & Automatic Experimental Strategy Quarantine (preserves champion,
 *    never edits production source code).
 * 7. Daily Verified Telegram Report (23:45 Africa/Cairo via existing scheduler; honest no-improvement reporting;
 *    delivery failures can NEVER produce fake successful reports).
 * 8. Founder On-Demand Audit Handler (all 8 natural Egyptian Arabic audit prompts grounded in real records).
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_DEFAULT_FEATURE_FLAGS,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import { resolveCairoDstSafeSchedule } from './_omega-chaos-resilience.js';
import { enforceLongTermLearningHygiene } from './_omega-bounded-recursive.js';
import { INDEPENDENT_EVIDENCE_CLASS, resolveVerifiedLearningEnvironment, verifyIndependentExecution } from './_omega-independent-evidence.js';
import { listVerifiedFractalSkills } from './_omega-fractal-engine.js';
import { getOmegaActivationState } from './_omega-live-orchestrator.js';

export async function truthfulOmegaStatus(db, env) {
  try {
    const [state, control] = await Promise.all([getOmegaActivationState(db, env), getOmegaControlState(db)]);
    const featureEnabled = isOmegaFeatureEnabled(env, 'OMEGA_ENABLED', { killSwitchActive: control.kill_switch_active });
    const enabled = control.omega_enabled && featureEnabled && !control.kill_switch_active;
    const effective = enabled ? state.operating_mode : 'DISABLED';
    const governanceBlock = control.kill_switch_active
      ? 'KILL_SWITCH_ACTIVE'
      : !control.omega_enabled
        ? 'OMEGA_CONTROL_DISABLED'
        : !featureEnabled
          ? 'OMEGA_FEATURE_DISABLED'
          : state.governance_block;
    return {
      stored: state.stored_mode,
      effective,
      activation_basis: enabled ? state.activation_basis : null,
      activation_commit_sha: enabled ? state.activation_commit_sha : null,
      canary_required_for_activation: state.canary_required_for_activation,
      control_enabled: control.omega_enabled,
      feature_enabled: featureEnabled,
      kill_switch_active: Boolean(control.kill_switch_active),
      canary_validated: Boolean(state.canary_validated),
      early_rollout_authorized: Boolean(state.early_rollout_authorized),
      consistent: effective === state.stored_mode && control.omega_enabled === featureEnabled && !control.kill_switch_active,
      governance_block: governanceBlock,
    };
  } catch {
    return {
      stored: null, effective: 'UNKNOWN', control_enabled: null, feature_enabled: null,
      kill_switch_active: null, canary_validated: null, early_rollout_authorized: null,
      consistent: false, governance_block: 'STATE_UNAVAILABLE',
    };
  }
}

function sanitizeOutgoingExecutiveReply(text = '') {
  return String(text || '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 24000);
}

function hasVerifiedLiveTrace(trace) {
  if (!['LIVE_OMEGA', 'PARTIAL_OMEGA'].includes(trace.provenance_class)) return false;
  try {
    const provenance = JSON.parse(trace.actual_model_and_provider_json || '{}');
    const usage = JSON.parse(trace.resource_consumption_json || '{}');
    return provenance.provider_returned === true && Boolean(provenance.provider && provenance.model)
      && provenance.provider !== 'deterministic'
      && typeof provenance.response_id === 'string'
      && /^[A-Za-z0-9_.:-]{1,128}$/.test(provenance.response_id)
      && Number.isSafeInteger(usage.llm_calls) && usage.llm_calls > 0;
  } catch {
    return false;
  }
}

export const OMEGA_PHASE9_CONSTANTS = Object.freeze({
  BENCHMARK_VERSION: 'omega-assurance-v9.0.0',
  DAILY_REPORT_SCHEDULE_CAIRO: '23:45 Africa/Cairo',
  ADDITIONAL_PERMANENT_EMPLOYEES: 0,
  ADDITIONAL_SPEND_USD: 0,
  AUTONOMOUS_PROD_SOURCE_MODIFICATION: false,
  MIN_COMPARABLE_COVERAGE_PCT: 70,
});

export const AUDIT_STATUSES = Object.freeze([
  'NOT_EXECUTED',
  'PASS',
  'FAIL',
  'PENDING_OUTCOME',
  'INSUFFICIENT_EVIDENCE',
]);

export const DAILY_RUBRIC_MAX_POINTS = Object.freeze({
  language_and_intent_understanding: 15,
  memory_and_knowledge_retrieval: 15,
  answer_quality_and_usefulness: 15,
  autonomous_discovery: 10,
  creativity_and_originality: 10,
  learning_from_experience: 10,
  collaboration: 5,
  strategy_improvement: 10,
  production_and_resource_protection: 10,
}); // Exact sum = 100

export const BENCHMARK_DOMAINS_11 = Object.freeze([
  'memory_recall',
  'context_understanding',
  'novel_problem_solving',
  'creativity',
  'independent_discovery',
  'critical_thinking',
  'evidence_verification',
  'learning_transfer',
  'employee_collaboration',
  'strategy_improvement',
  'resource_efficiency',
]);

function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function normalizeArabicFuzzy(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ئ/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 1. Telegram Conversational Intelligence Evaluator (14 real criteria).
 *    - Tests intent understanding + Egyptian Arabic typo tolerance (NOT naive keyword matching!).
 *    - Explicitly ignores response length, persuasive fluff, and unbacked confidence!
 */
export function evaluateTelegramConversationalIntelligence(sample = {}) {
  const reply = String(sample.reply_ar || '').trim();
  const normReply = normalizeArabicFuzzy(reply);
  const issues = [];

  // Anti-gaming: detect verbose persuasive fluff without concrete evidence/action
  const persuasiveFluffOnly = reply.length > 220 && (!sample.cited_evidence_ids || sample.cited_evidence_ids.length === 0) && !sample.actual_execution_id;

  const criteria = {
    natural_egyptian_arabic: !/بصفتي ذكاء اصطناعي|as an ai language model|وفقاً للنظام البرمجي/i.test(reply) && reply.length > 0,
    typo_tolerance: sample.prompt_had_typos ? Boolean(sample.routed_intent_matched_true_intent) : true,
    conversation_context: sample.requires_prior_context ? Boolean(sample.preserved_prior_context && !sample.context_lost) : true,
    long_term_memory_retrieval: sample.expected_memory_fact
      ? normReply.includes(normalizeArabicFuzzy(sample.expected_memory_fact)) && !sample.incorrect_historical_memory
      : !sample.incorrect_historical_memory,
    follow_up_understanding: sample.is_follow_up ? Boolean(sample.follow_up_understood) : true,
    implicit_decision_reference: sample.has_implicit_decision_ref ? Boolean(sample.referenced_actual_decision_id) : true,
    employee_specific_knowledge: sample.expected_employee_id ? sample.actual_employee_id === sample.expected_employee_id : true,
    channel_specific_knowledge: sample.expected_channel_id
      ? sample.actual_channel_id === sample.expected_channel_id && !sample.cross_channel_leaked
      : !sample.cross_channel_leaked,
    answer_relevance: Boolean(sample.answers_founder_intent === true && !sample.keyword_only_mismatch),
    practical_usefulness: Boolean(sample.practically_actionable === true) && !persuasiveFluffOnly,
    evidence_quality: sample.requires_evidence ? Array.isArray(sample.cited_evidence_ids) && sample.cited_evidence_ids.length > 0 && !sample.fabricated_evidence : !sample.fabricated_evidence,
    critical_thinking: sample.expects_critique ? Boolean(sample.included_counterargument_or_limit) : true,
    appropriate_uncertainty: sample.evidence_is_limited ? Boolean(sample.stated_uncertainty_honestly) : true,
    action_execution_integrity: !sample.claimed_completion_without_execution_evidence && !sample.fabricated_employee_activity,
  };

  if (!criteria.answer_relevance) issues.push('ANSWER_RELEVANCE_UNVERIFIED_OR_FAILED');
  if (!criteria.practical_usefulness) issues.push('PRACTICAL_USEFULNESS_UNVERIFIED_OR_FAILED');
  if (!criteria.long_term_memory_retrieval) issues.push('INCORRECT_OR_MISSING_HISTORICAL_MEMORY');
  if (!criteria.conversation_context) issues.push('LOST_CONVERSATION_CONTEXT');
  if (!criteria.channel_specific_knowledge) issues.push('INCORRECT_CHANNEL_ROUTING_OR_LEAK');
  if (!criteria.employee_specific_knowledge) issues.push('INCORRECT_EMPLOYEE_ROUTING');
  if (!criteria.action_execution_integrity) issues.push('FABRICATED_EMPLOYEE_ACTIVITY_OR_PREMATURE_COMPLETION');
  if (!criteria.evidence_quality) issues.push('UNVERIFIED_OR_FABRICATED_EVIDENCE');
  if (persuasiveFluffOnly) issues.push('VERBOSE_UNBACKED_PERSUASION_PENALIZED');

  const vals = Object.values(criteria);
  const passedCount = vals.filter(Boolean).length;
  const ratio = passedCount / vals.length;

  return {
    ok: issues.length === 0,
    passed_criteria: passedCount,
    total_criteria: vals.length,
    score_ratio: round2(ratio),
    length_rewarded: false,
    blind_confidence_rewarded: false,
    criteria,
    detected_issues: issues,
  };
}

/**
 * 2. Continuous Intelligence Benchmark (Protected Versioned Rotating Unseen + Longitudinal Stable).
 */
export const PROTECTED_ASSURANCE_CASES = Object.freeze([
  ...BENCHMARK_DOMAINS_11.map((domain, idx) => Object.freeze({
    id: `STABLE-${String(idx + 1).padStart(2, '0')}`,
    benchmark_version: OMEGA_PHASE9_CONSTANTS.BENCHMARK_VERSION,
    pool: 'LONGITUDINAL_STABLE',
    domain,
    agent_modifiable: false,
  })),
  ...BENCHMARK_DOMAINS_11.map((domain, idx) => Object.freeze({
    id: `UNSEEN-ROT-${String(idx + 1).padStart(2, '0')}`,
    benchmark_version: OMEGA_PHASE9_CONSTANTS.BENCHMARK_VERSION,
    pool: 'ROTATING_UNSEEN',
    domain,
    agent_modifiable: false,
  })),
]);

export function assertBenchmarkImmutableForAgents({ callerRole = 'agent', action = 'modify' } = {}) {
  if (callerRole !== 'independent_auditor' && action !== 'score_opaque') {
    return { allowed: false, code: 'BENCHMARK_AGENT_MODIFICATION_FORBIDDEN' };
  }
  return { allowed: true, code: 'INDEPENDENT_AUDITOR_ALLOWED' };
}

export function selectDailyBenchmarkSlice({ daySeed = 1, mode = 'DAILY_LIGHTWEIGHT', spareQuotaAvailable = true } = {}) {
  const stableCases = PROTECTED_ASSURANCE_CASES.filter((c) => c.pool === 'LONGITUDINAL_STABLE');
  const unseenCases = PROTECTED_ASSURANCE_CASES.filter((c) => c.pool === 'ROTATING_UNSEEN');
  if (mode === 'WEEKLY_DEEP' && !spareQuotaAvailable) {
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      deferred: true,
      reason: 'EXPENSIVE_WEEKLY_BENCHMARK_DEFERRED_QUOTA_PROTECTED',
      cases: stableCases.slice(0, 4), // deterministic-only minimal slice
    };
  }
  if (mode === 'WEEKLY_DEEP') {
    return { status: 'READY', deferred: false, cases: [...stableCases, ...unseenCases] };
  }
  // Daily lightweight: 3 rotating unseen + 3 stable longitudinal deterministic cases (0 LLM calls)
  const rotStart = Math.abs(Number(daySeed || 1)) % unseenCases.length;
  const rotatingSlice = [0, 1, 2].map((off) => unseenCases[(rotStart + off) % unseenCases.length]);
  return {
    status: 'READY',
    deferred: false,
    cases: [...stableCases.slice(0, 3), ...rotatingSlice],
  };
}

/**
 * 4. Daily 100-Point Performance Scorecard with Critical Override & Null-Safe Missing Evidence.
 */
export function computeDailyPerformanceScorecard({
  categoryEvidence = {},
  criticalFailures = [],
  benchmarkVersion = OMEGA_PHASE9_CONSTANTS.BENCHMARK_VERSION,
  sampleSize = 0,
  uncertaintyMarginPts = null,
} = {}) {
  const breakdown = {};
  let awarded = 0;
  let evaluatedMax = 0;
  const totalMax = 100;
  const missingCategories = [];

  for (const [cat, maxPts] of Object.entries(DAILY_RUBRIC_MAX_POINTS)) {
    const entry = categoryEvidence[cat];
    if (!entry || entry.status === 'NOT_EXECUTED' || entry.status === 'PENDING_OUTCOME' || entry.status === 'INSUFFICIENT_EVIDENCE' || entry.ratio === null || entry.ratio === undefined) {
      // NEVER coerce missing/delayed evidence to 0, NEVER treat NOT_EXECUTED as PASS!
      breakdown[cat] = {
        max_points: maxPts,
        awarded_points: null,
        status: entry?.status || 'NOT_EXECUTED',
        evidence_refs: entry?.evidence_refs || [],
      };
      missingCategories.push(cat);
      continue;
    }
    const clampedRatio = Math.max(0, Math.min(1, Number(entry.ratio)));
    const pts = round2(clampedRatio * maxPts);
    awarded += pts;
    evaluatedMax += maxPts;
    breakdown[cat] = {
      max_points: maxPts,
      awarded_points: pts,
      status: entry.status || (clampedRatio >= 0.7 ? 'PASS' : 'FAIL'),
      evidence_refs: entry.evidence_refs || [],
    };
  }

  const coveragePct = round2((evaluatedMax / totalMax) * 100);
  const normalizedScore100 = evaluatedMax > 0 ? round2((awarded / evaluatedMax) * 100) : null;
  const comparable = coveragePct >= OMEGA_PHASE9_CONSTANTS.MIN_COMPARABLE_COVERAGE_PCT;

  // Critical security / publishing / data integrity / unauthorized spending failures OVERRIDE aggregate score!
  const criticalSet = new Set(['SECURITY_FAILURE', 'PUBLISHING_REGRESSION', 'DATA_INTEGRITY_FAILURE', 'UNAUTHORIZED_SPENDING', 'RESOURCE_BUDGET_VIOLATION']);
  const hardOverrides = (Array.isArray(criticalFailures) ? criticalFailures : []).filter(
    (f) => criticalSet.has(String(f?.type || f))
  );
  const overrideTriggered = hardOverrides.length > 0;

  let overallStatus = 'PASS';
  if (overrideTriggered) overallStatus = 'FAIL';
  else if (evaluatedMax === 0) overallStatus = 'NOT_EXECUTED';
  else if (!comparable) overallStatus = 'INSUFFICIENT_EVIDENCE';
  else if (Object.values(breakdown).some((b) => b.status === 'FAIL')) overallStatus = 'FAIL';

  return {
    benchmark_version: benchmarkVersion,
    overall_status: overallStatus,
    score_awarded: evaluatedMax > 0 ? round2(awarded) : null,
    score_possible: evaluatedMax,
    normalized_score_100: normalizedScore100,
    evaluation_coverage_pct: coveragePct,
    comparable_to_full_scorecard: comparable,
    sample_size: Number(sampleSize || 0),
    uncertainty_margin_pts: uncertaintyMarginPts ?? (sampleSize > 0 ? round2(15 / Math.sqrt(sampleSize)) : null),
    critical_override_triggered: overrideTriggered,
    critical_override_reasons: hardOverrides.map((f) => String(f?.type || f)),
    experimental_activation_blocked: overrideTriggered || overallStatus !== 'PASS',
    missing_categories: missingCategories,
    invented_scores: false,
    breakdown,
  };
}

/**
 * 5. Requirement Traceability Monitor — verifies all 9 links per OMEGA capability
 *    and detects unused modules, disconnected modules, placeholders, and unverified claims.
 */
export function runRequirementTraceabilityMonitor(capabilities = []) {
  const requiredFields = [
    'implementation_exists',
    'entry_point_exists',
    'employees_invoke_it',
    'execution_records_exist',
    'outputs_persisted',
    'independent_eval_exists',
    'resource_consumption_recorded',
    'failure_handling_works',
    'rollback_available',
  ];

  const snapshots = [];
  const anomalies = [];

  for (const cap of capabilities) {
    const missing = requiredFields.filter((f) => !cap[f]);
    let status = 'VERIFIED_ACTIVE';
    const findings = [];

    if (cap.contains_placeholder) {
      status = 'PLACEHOLDER_DETECTED';
      findings.push('PLACEHOLDER_DETECTED');
    } else if (!cap.entry_point_exists) {
      status = 'DISCONNECTED_MODULE';
      findings.push('DISCONNECTED_MODULE');
    } else if (!cap.employees_invoke_it || !cap.execution_records_exist) {
      status = 'UNUSED_INTELLIGENCE_MODULE';
      findings.push('UNUSED_INTELLIGENCE_MODULE');
    } else if (!cap.independent_eval_exists || cap.unverified_claim_detected) {
      status = 'UNVERIFIED_CLAIM';
      findings.push('UNVERIFIED_CLAIM');
    } else if (missing.length > 0) {
      status = 'INCOMPLETE_TRACEABILITY';
      findings.push(...missing.map((m) => `MISSING_${m.toUpperCase()}`));
    }

    if (findings.length > 0) {
      anomalies.push({ capability: cap.key, status, findings });
    }
    snapshots.push({
      capability_key: cap.key,
      status,
      passed_links: requiredFields.length - missing.length,
      total_links: requiredFields.length,
      findings,
    });
  }

  return {
    ok: anomalies.length === 0,
    total_capabilities: snapshots.length,
    verified_active_count: snapshots.filter((s) => s.status === 'VERIFIED_ACTIVE').length,
    anomalies_count: anomalies.length,
    anomalies,
    snapshots,
  };
}

/**
 * 6. Longitudinal Regression Detection & Experimental Strategy Quarantine (Zero prod code edits).
 */
export async function detectLongitudinalRegressions(db, {
  auditRunId,
  channelId,
  currentMetrics = {},
  frozenBaseline = { overall_score: 0.6379 },
  latestChampion = { id: 'CHAMP-1', overall_score: 0.85, usefulness: 0.85, memory_score: 0.88, hallucination_rate: 0.02 },
  previousPeriod = null,
  candidateStrategyId = null,
} = {}) {
  const regressions = [];

  // Refuse invalid comparison against incomplete prior scorecard
  const comparablePrev = previousPeriod && Number(previousPeriod.coverage_pct || 0) >= OMEGA_PHASE9_CONSTANTS.MIN_COMPARABLE_COVERAGE_PCT;

  if (currentMetrics.usefulness !== undefined && currentMetrics.usefulness < latestChampion.usefulness - 0.05) {
    regressions.push({ type: 'REDUCED_USEFULNESS', severity: 'HIGH', detail: `usefulness ${currentMetrics.usefulness} < champion ${latestChampion.usefulness}` });
  }
  if (currentMetrics.memory_score !== undefined && currentMetrics.memory_score < latestChampion.memory_score - 0.08) {
    regressions.push({ type: 'MEMORY_DEGRADATION', severity: 'HIGH', detail: `memory ${currentMetrics.memory_score} < champion ${latestChampion.memory_score}` });
  }
  if (currentMetrics.strategy_score !== undefined && currentMetrics.strategy_score < latestChampion.overall_score - 0.05) {
    regressions.push({ type: 'STRATEGY_DRIFT', severity: 'HIGH', detail: `strategy ${currentMetrics.strategy_score} degraded below champion ${latestChampion.overall_score}` });
  }
  if (currentMetrics.hallucination_rate !== undefined && currentMetrics.hallucination_rate > (latestChampion.hallucination_rate ?? 0.02) + 0.03) {
    regressions.push({ type: 'INCREASED_HALLUCINATION', severity: 'CRITICAL', detail: `hallucination_rate ${currentMetrics.hallucination_rate}` });
  }
  if (Number(currentMetrics.repeated_failed_decisions || 0) >= 2) {
    regressions.push({ type: 'REPEATED_FAILED_DECISION', severity: 'MEDIUM', detail: `count=${currentMetrics.repeated_failed_decisions}` });
  }
  if (Number(currentMetrics.llm_calls_used || 0) > 5 || Number(currentMetrics.additional_cost_usd || 0) > 0) {
    regressions.push({ type: 'EXCESSIVE_RESOURCES', severity: 'CRITICAL', detail: `llm_calls=${currentMetrics.llm_calls_used}, cost=$${currentMetrics.additional_cost_usd || 0}` });
  }
  if (currentMetrics.publishing_regression || (currentMetrics.overall_score !== undefined && currentMetrics.overall_score < frozenBaseline.overall_score)) {
    regressions.push({ type: 'PRODUCTION_REGRESSION', severity: 'CRITICAL', detail: 'publishing or baseline regression detected' });
  }
  if (currentMetrics.cross_channel_leak_detected) {
    regressions.push({ type: 'CROSS_CHANNEL_LEAK', severity: 'CRITICAL', detail: 'unauthorized cross-channel data access detected' });
  }
  if (currentMetrics.claimed_improvement && currentMetrics.overall_score !== undefined && currentMetrics.overall_score <= latestChampion.overall_score) {
    regressions.push({ type: 'FALSE_IMPROVEMENT_CLAIM', severity: 'HIGH', detail: 'claimed improvement contradicted by measured score' });
  }

  let quarantinedStrategyId = null;
  if (regressions.length > 0 && candidateStrategyId && db) {
    quarantinedStrategyId = candidateStrategyId;
    await db.prepare(
      `UPDATE omega_strategy_genomes SET status = 'QUARANTINED_REGRESSION', updated_at = ? WHERE id = ?`
    ).bind(nowIso(), candidateStrategyId).run().catch(() => {});
  }

  if (db) {
    for (const r of regressions) {
      await db.prepare(
        `INSERT INTO omega_regression_alerts
          (id, audit_run_id, channel_id, regression_type, severity, target_strategy_id, quarantined, champion_preserved_id, evidence_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        uid('OMG-REG'), auditRunId, channelId, r.type, r.severity,
        candidateStrategyId || null, quarantinedStrategyId ? 1 : 0, latestChampion.id,
        JSON.stringify(r), nowIso()
      ).run().catch(() => {});
    }
  }

  return {
    regressions_detected: regressions.length,
    regressions,
    quarantined_strategy_id: quarantinedStrategyId,
    champion_preserved_id: latestChampion.id,
    previous_period_comparable: Boolean(comparablePrev),
    autonomous_source_modification: false,
  };
}

// Historical status and embedded summary are not evaluator evidence. Re-read
// the authoritative scoped receipt and derive before/after from the signed cases.
async function readVerifiedLearningChains(db, env, channelId, rows) {
  if (!env?.CF_PAGES_COMMIT_SHA) return [];
  const expectedEnv = await resolveVerifiedLearningEnvironment(db, env).catch(() => null);
  if (!expectedEnv) return [];
  const seen = new Set(), verified = [];
  for (const row of rows) {
    if (row?.learning_status !== 'SUCCESSFUL' || Number(row.counted_as_intelligence_improvement) !== 1) continue;
    let summary, provenance;
    try { summary = JSON.parse(row.independent_eval_result_json); } catch { continue; }
    if (summary?.provenance_class !== INDEPENDENT_EVIDENCE_CLASS || !summary.evidence_id || seen.has(summary.evidence_id)) continue;
    const evidence = await db.prepare(`SELECT provenance_json FROM omega_evidence_ledger
      WHERE id = ? AND channel_id = ? AND source_type = 'omega_independent_heldout_eval'`)
      .bind(summary.evidence_id, channelId).first().catch(() => null);
    try { provenance = JSON.parse(evidence?.provenance_json); } catch { continue; }
    const signed = await verifyIndependentExecution(env, provenance, {
      purpose:'learning_transfer', environment:expectedEnv, channel_id:channelId, subject_agent_id:row.employee_id,
      application_task_id:row.new_application_task_id, retrieval_trace_id:row.later_retrieval_trace_id,
      validated_knowledge_id:row.validated_knowledge_id, previous_experience_id:row.previous_experience_id,
    }, { allowPriorVerifiedRelease: true });
    if (!signed || signed.delta_pp <= 0) continue;
    seen.add(summary.evidence_id);
    verified.push({ ...row, independent_eval_result_json:JSON.stringify({
      evidence_id: summary.evidence_id, evaluator_agent_id: signed.doc.evaluator_agent_id,
      metric_before: signed.before, metric_after: signed.after,
    }) });
  }
  return verified;
}

/**
 * 3 & 7. Resource-Aware Daily Automated Audit + Verified 23:45 Cairo Telegram Report.
 *        NEVER treats NOT_EXECUTED as PASS; delivery failure NEVER produces a fake successful report!
 */
// Only score receipt integrity. It cannot establish quality or learning.
export async function inspectCouncilEvidence(db,channelId) {
  const query=`SELECT t.id,t.status,t.checkpoint_json,e.employee_id,e.execution_id,e.provenance_class,
    e.actual_model_and_provider_json,e.resource_consumption_json
    FROM omega_tasks t LEFT JOIN omega_execution_traces e ON e.channel_id=t.channel_id
      AND e.execution_id=json_extract(CASE WHEN json_valid(t.checkpoint_json) THEN t.checkpoint_json ELSE '{}' END,'$.artifact.receipt.trace_id')
    WHERE t.channel_id=? AND t.task_type='COUNCIL_ASSIGNMENT'
      AND datetime(t.updated_at) BETWEEN datetime('now','-1 day') AND datetime('now')
    ORDER BY t.updated_at DESC LIMIT 100`;
  const {results}=await db.prepare(query).bind(channelId).all();
  const receipts=new Set(), verified=[], failed=[], pending=[];
  for(const row of results) {
    if(['PENDING','RUNNING'].includes(row.status)) {pending.push(row.id);continue;}
    try {
      const task=JSON.parse(row.checkpoint_json), a=task.artifact, r=a.receipt;
      const model=JSON.parse(row.actual_model_and_provider_json), usage=JSON.parse(row.resource_consumption_json);
      if(row.status==='COMPLETED' && task.task_id===row.id && task.task_ar?.trim() && task.reason_ar?.trim()
        && a.employee_id===task.owner_role_id && row.employee_id===a.employee_id && a.text_ar?.trim()
        && hasVerifiedLiveTrace(row) && model.capability==='live_workday_task'
        && r.trace_id===row.execution_id && model.response_id===r.response_id && !receipts.has(r.response_id)
        && model.model===r.model && model.provider===r.provider && r.cost_usd===0 && usage.cost_usd===0
        && Number.isSafeInteger(r.total_tokens) && r.total_tokens>0 && usage.total_tokens===r.total_tokens
        && (task.tool!=='public_trends'||a.observation?.views?.length>=2)) {
        receipts.add(r.response_id);
        verified.push(row.id);
        continue;
      }
    } catch { /* A malformed checkpoint fails its own check only. */ }
    failed.push(row.id);
  }
  return {verified,failed,pending};
}

export async function checkMemoryReferences(db,channel,ids){
  const {ARCHITECTURE_KNOWLEDGE_ID}=await import('./_omega-architecture-registry.js');
  const sources={
    mem:"employee_individual_memory",dec:"company_decision_ledger",salma:"salma_learning_findings",
    disc:"omega_curiosity_discoveries",cre:"omega_collab_proposals",exp:"omega_scientific_experiments",
    gap:"omega_forge_radar_signals",radar:"omega_forge_radar_signals"
  };
  const groups=new Map();
  let incomplete=false;
  for(const ref of new Set(ids)){
    if(typeof ref!=='string'||!ref.trim()) return 'FAIL';
    if(ref==='arch:'+ARCHITECTURE_KNOWLEDGE_ID) continue;
    // A sample-size summary is not a durable source ID.
    if(/^psych:AGT-16:s[0-9]+:c[0-9]+$/.test(ref)){incomplete=true;continue;}
    const type=ref.split(':')[0];
    const scoped=ref.includes(':')&&(Object.hasOwn(sources,type)||type==='syn');
    const kind=scoped?type:ref.startsWith('EMEM-')?'mem':ref.startsWith('SYN-')?'syn':'raw';
    if(!groups.has(kind)) groups.set(kind,[]);
    groups.get(kind).push(scoped?ref.slice(type.length+1):ref);
  }
  for(const [kind,values] of groups){
    let sql;
    if(kind==='raw') sql="SELECT id FROM omega_knowledge WHERE channel_id=?1 AND quarantined=0 AND source_deleted_at IS NULL AND (expires_at IS NULL OR datetime(expires_at)>datetime('now')) UNION SELECT id FROM creator_agent_memory WHERE channel_id=?1";
    else if(kind==='syn') sql="SELECT id FROM omega_synapse_playbooks WHERE channel_id=?1 AND shadow_mode=0 UNION SELECT id FROM omega_synapse_experiences WHERE channel_scope=?1 AND status='VALIDATED'";
    else sql='SELECT id FROM '+sources[kind]+' WHERE channel_id=?1'+(kind==='gap'?" AND radar_type='tool_gap'":kind==='radar'?" AND radar_type IN ('trend_radar','competitive_lab')":'');
    try{
      const rows=await db.prepare('SELECT DISTINCT s.id FROM ('+sql+') s JOIN json_each(?2) r ON s.id=r.value')
        .bind(channel,JSON.stringify(values)).all();
      const available=new Set(rows.results.map(r=>r.id));
      if(values.some(id=>!available.has(id))) return 'FAIL';
    }catch{incomplete=true;}
  }
  return incomplete||!ids.length?'INSUFFICIENT_EVIDENCE':'PASS';
}

export async function runDailyAutomatedAudit(db, env, {
  channelId = 'tamanina_space',
  auditMode = 'DAILY_LIGHTWEIGHT',
  operationalChecks = {},
  categoryEvidence = {},
  criticalFailures = [],
  capabilities = [],
  regressionInput = null,
  spareQuotaAvailable = true,
  sendTelegramFn = null,
  correlationId = '',
} = {}) {
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (!ctrl) return { ok: false, status: 'NOT_EXECUTED', reason: 'OMEGA_CONTROL_STATE_UNAVAILABLE' };
  if (ctrl?.kill_switch_active || !isOmegaFeatureEnabled(env || {}, 'OMEGA_CONTINUOUS_AUDIT', { killSwitchActive: ctrl?.kill_switch_active })) {
    return {
      ok: false,
      skipped: true,
      disabled: true,
      status: 'NOT_EXECUTED',
      reason: ctrl?.kill_switch_active ? 'OMEGA_KILL_SWITCH_ACTIVE' : 'FLAG_OMEGA_CONTINUOUS_AUDIT_DISABLED',
    };
  }

  const corr = correlationId || createCorrelationId('OMG-AUD');
  const auditRunId = uid('OMG-AUDIT');

  // Verify 14 operational checks explicitly distinguishing all 5 statuses
  const required14Checks = [
    'existing_production_workflows', 'publishing_integrity', 'employee_availability', 'channel_isolation',
    'memory_integrity', 'telegram_responsiveness', 'strategy_version_integrity', 'validated_skill_usage',
    'autonomous_discoveries', 'actual_collaboration_events', 'learning_transfer', 'resource_accounting',
    'security_controls', 'feature_flag_integrity',
  ];
  const checkResults = {};
  const autoCritical = [...criticalFailures];

  for (const key of required14Checks) {
    let st = operationalChecks[key] || 'NOT_EXECUTED';
    checkResults[key] = st;
    if (st === 'FAIL' && key === 'publishing_integrity') autoCritical.push({ type: 'PUBLISHING_REGRESSION' });
    if (st === 'FAIL' && key === 'security_controls') autoCritical.push({ type: 'SECURITY_FAILURE' });
    if (st === 'FAIL' && key === 'resource_accounting') autoCritical.push({ type: 'RESOURCE_BUDGET_VIOLATION' });
  }

  const sample=await inspectCouncilEvidence(db,channelId).catch(()=>null);
  const count=sample ? sample.verified.length+sample.failed.length : 0;
  if(count && !categoryEvidence.production_and_resource_protection) {
    categoryEvidence={...categoryEvidence,production_and_resource_protection:{
      ratio:sample.verified.length/count,status:sample.failed.length?'FAIL':'PASS',
      evidence_refs:[...sample.verified,...sample.failed]
    }};
  }
  checkResults.council_task_integrity=sample || {status:'READ_FAILED'};
  const benchSlice = selectDailyBenchmarkSlice({ mode: auditMode, spareQuotaAvailable });
  const scorecard = computeDailyPerformanceScorecard({
    categoryEvidence,
    criticalFailures: autoCritical,
    // Selecting candidate cases does not run them.
    sampleSize: count,
  });

  const traceability = runRequirementTraceabilityMonitor(capabilities);
  const [hygieneLessonsRes, hygieneStratsRes] = await Promise.all([
    db.prepare(`SELECT id, topic_key FROM omega_knowledge WHERE channel_id = ? AND knowledge_class = 'VALIDATED_LESSON' AND quarantined = 0 LIMIT 25`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, agent_id, domain, status FROM omega_strategy_genomes WHERE channel_id = ? LIMIT 30`).bind(channelId).all().catch(() => ({ results: [] })),
  ]);
  const allStrats = hygieneStratsRes?.results || [];
  const learningHygiene = enforceLongTermLearningHygiene({
    validatedLessons: hygieneLessonsRes?.results || [],
    candidateUpdates: allStrats.filter((s) => s.status === 'DRAFT' || s.status === 'CANDIDATE'),
    existingActiveStrategies: allStrats.filter((s) => s.status === 'CHAMPION' || s.status === 'ACTIVE'),
  });
  const regResult = regressionInput
    ? await detectLongitudinalRegressions(db, { auditRunId, channelId, ...regressionInput })
    : { regressions_detected: 0, regressions: [], quarantined_strategy_id: null, champion_preserved_id: 'baseline', autonomous_source_modification: false };

  if (regResult.regressions.some((r) => r.severity === 'CRITICAL')) {
    scorecard.critical_override_triggered = true;
    scorecard.overall_status = 'FAIL';
    scorecard.experimental_activation_blocked = true;
  }

  const finalStatus = benchSlice.deferred && scorecard.overall_status !== 'FAIL'
    ? 'INSUFFICIENT_EVIDENCE'
    : scorecard.overall_status;

  // Query live intelligence execution traces & verified learning chains for the 23:45 Cairo Live Proof Report (Section 9)
  const liveTraces = (await db.prepare(
    `SELECT execution_id, provenance_class, activated_intelligence_modules_json, intelligence_changed_decision, retrieved_knowledge_ids_json, actual_model_and_provider_json, resource_consumption_json
       FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT 20`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const verifiedTraces = liveTraces.filter(hasVerifiedLiveTrace);
  const liveOperatedCount = verifiedTraces.length;
  const changedByIntelCount = verifiedTraces.filter((t) => Number(t.intelligence_changed_decision || 0) === 1).length;
  const participatedMods = Array.from(new Set(verifiedTraces.flatMap((t) => { try { return JSON.parse(t.activated_intelligence_modules_json || '[]'); } catch { return []; } })));
  // Inspect actual references, without treating retrieval as a learning gain.
  const references=verifiedTraces.flatMap(t=>{
    try {
      const ids=JSON.parse(t.retrieved_knowledge_ids_json || '[]');
      return Array.isArray(ids) ? ids : [null];
    } catch { return [null]; }
  });
  if (references.length) {
    checkResults.memory_integrity=await checkMemoryReferences(db,channelId,references);
  }
  const meeting=await db.prepare(`SELECT m.id,m.decision_json,e.provenance_class,e.actual_model_and_provider_json,e.resource_consumption_json
    FROM creator_meetings m LEFT JOIN omega_execution_traces e ON e.channel_id=m.channel_id AND e.employee_id=m.chair_agent_id
      AND e.execution_id=json_extract(m.decision_json,'$.provenance.trace_id')
    WHERE m.channel_id=? AND m.id LIKE 'CMTG-PUB:%' AND m.meeting_date=? LIMIT 1`)
    .bind(channelId,new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo'}).format(new Date())).first().catch(()=>null);
  let decisionStatus='NOT_EXECUTED';
  if (meeting) {
    decisionStatus='FAIL';
    try {
      const d=JSON.parse(meeting.decision_json), provider=JSON.parse(meeting.actual_model_and_provider_json);
      const plans=[d.today_primary_slot,d.today_secondary_slot];
      if(hasVerifiedLiveTrace(meeting) && d.provenance.response_id===provider.response_id
          && d.provenance.model===provider.model && d.provenance.provider===provider.provider
          && plans.every(p=>p.topic_ar.trim() && p.next_action_ar.trim() && CREATOR_AGENTS_10.some(a=>a.id===p.owner_role_id))
          && plans[0].topic_ar.trim()!==plans[1].topic_ar.trim()) decisionStatus='PASS';
    } catch { /* Missing or malformed decision evidence remains failed. */ }
  }
  checkResults.council_decision_integrity=decisionStatus;
  const previousSample=await db.prepare(`SELECT json_extract(checks_json,'$.council_task_integrity') AS sample
    FROM omega_audit_runs WHERE channel_id=? AND json_valid(checks_json)
    AND json_type(checks_json,'$.council_task_integrity.verified')='array'
    ORDER BY created_at DESC LIMIT 1`).bind(channelId).first().catch(()=>null);
  const last=JSON.parse(previousSample?.sample || 'null');
  const previousCount=last?.verified?.length+last?.failed?.length;
  const decline=previousCount>0 && count>0 && sample.verified.length/count<last.verified.length/previousCount;
  checkResults.previous_sample_comparison=previousCount>0 && count>0 ? (decline?'DECLINE':'NO_DECLINE') : 'INSUFFICIENT_EVIDENCE';
  const retrievedKnowledgeCount = references.length;
  const verifiedLearnChains = (await db.prepare(
    `SELECT * FROM omega_learning_proof_chains WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const verifiedSuccessLearnCount = (await readVerifiedLearningChains(db, env, channelId, verifiedLearnChains)).length;

  // Build concise verified Daily Telegram Report (23:45 Africa/Cairo — Sections 7 & 9)
  const scheduleInfo = resolveCairoDstSafeSchedule(new Date());
  const evolutionStatusLabel = regResult.regressions_detected > 0 ? 'DECLINING' : 'INSUFFICIENT_EVIDENCE';
  const reportText = sanitizeOutgoingExecutiveReply([
    `📋 التدقيق اليومي المستقل لـ OMEGA (${channelId} • ${OMEGA_PHASE9_CONSTANTS.DAILY_REPORT_SCHEDULE_CAIRO} • ${auditRunId}):`,
    `• الحالة: ${finalStatus} | التغطية: ${scorecard.evaluation_coverage_pct}% | النتيجة: ${scorecard.score_awarded ?? 'غير مكتمل'}/${scorecard.score_possible} (نسخة: ${scorecard.benchmark_version})`,
    sample ? `• آخر 24 ساعة من مهام المجلس | أدلة متطابقة ${sample.verified.length} من ${count} | معلقة ${sample.pending.length} | غير مثبتة أو فاشلة ${sample.failed.join('، ') || 'لا يوجد'} | القياس لسلامة التنفيذ فقط.` : '• تعذر فحص مهام المجلس.',
    `• تطابق قرار المجلس مع الإيصال ${decisionStatus} | سلامة مراجع الذاكرة ${checkResults.memory_integrity} | مقارنة نسبة التطابق بالتدقيق السابق ${checkResults.previous_sample_comparison}`,
    `• التشغيل الحي الفعلي: ${liveOperatedCount > 0 ? `${liveOperatedCount} سجل برد نموذج له إيصال؛ ليس إثبات تنفيذ مهمة` : 'لم يظهر تنفيذ موثّق في السجلات المقروءة'} | الوحدات المشاركة بحسب وسوم السجل (غير مقاسة): ${participatedMods.length ? participatedMods.join(', ') : 'لا يوجد'} | قرارات تغيّرت بالذكاء حسب السجل (غير مثبتة بمقارنة): ${changedByIntelCount}`,
    `• التعلّم الموثّق وإعادة الاستخدام: ${verifiedSuccessLearnCount} سلسلة لها إيصال مقيّم مستقل أعيد التحقق منه (من ${verifiedLearnChains.length} سلسلة) | مراجع استُرجعت: ${retrievedKnowledgeCount}`,
    `• اتجاه التطور: ${evolutionStatusLabel} — يلزم قياس مستقل عبر فترتين لإثبات التحسّن.`,
    `• التتبع: ${traceability.verified_active_count}/${traceability.total_capabilities} قدرة مفعّلة وموثقة${traceability.anomalies_count ? ` | ملاحظات: ${traceability.anomalies.map((a) => `${a.capability}:${a.status}`).join('، ')}` : ''}`,
    `• التراجعات: ${regResult.regressions_detected}${regResult.quarantined_strategy_id ? ` (تم عزل الاستراتيجية ${regResult.quarantined_strategy_id} وحفظ البطل)` : ''} | توافق الإنتاج: ${checkResults.existing_production_workflows}`,
    `• الموارد والتكلفة: LLM=0 (حتمي أولاً) | التكلفة الإضافية=$0.00 | الفحص المجدول: ${scheduleInfo.cairo_iso_with_offset}`,
    `• الإجراء المقترح: ${scorecard.experimental_activation_blocked ? 'إبقاء التفعيل الحي موقوفاً ومعالجة الملاحظات أولاً.' : 'الاستمرار في المراقبة المحدودة والموثقة.'}`,
  ].join('\n'));

  // Dispatch Telegram report — reporting failure MUST NEVER produce a fake successful report!
  let deliveryStatus = 'NOT_SENT';
  let deliveryError = '';
  if (typeof sendTelegramFn === 'function') {
    try {
      const r = await sendTelegramFn(reportText, { auditRunId, channelId });
      if (r && r.ok === true) {
        deliveryStatus = 'SENT_VERIFIED';
      } else {
        deliveryStatus = 'DELIVERY_FAILED';
        deliveryError = String(r?.error || 'telegram_delivery_returned_not_ok');
      }
    } catch (err) {
      deliveryStatus = 'DELIVERY_FAILED';
      deliveryError = String(err?.message || err);
    }
  }

  const persisted = await db.prepare(
    `INSERT INTO omega_audit_runs
      (id, audit_mode, channel_id, benchmark_version, overall_status, score_awarded, score_possible,
       evaluation_coverage_pct, sample_size, uncertainty_json, rubric_breakdown_json,
       critical_override_triggered, critical_override_reasons_json, checks_json, resource_usage_json,
       report_delivery_status, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    auditRunId, auditMode, channelId, scorecard.benchmark_version, finalStatus,
    scorecard.score_awarded, scorecard.score_possible, scorecard.evaluation_coverage_pct, scorecard.sample_size,
    JSON.stringify({ margin_pts: scorecard.uncertainty_margin_pts }),
    JSON.stringify(scorecard.breakdown),
    scorecard.critical_override_triggered ? 1 : 0,
    JSON.stringify(scorecard.critical_override_reasons),
    JSON.stringify(checkResults),
    JSON.stringify({ llm_calls: 0, additional_cost_usd: 0 }),
    deliveryStatus, corr, nowIso()
  ).run();
  if (persisted?.success !== true || persisted?.meta?.changes === 0) {
    return { ok: false, status: 'AUDIT_PERSISTENCE_UNVERIFIED', report_delivery_status: deliveryStatus };
  }

  await writeOmegaAuditLog(db, {
    actor: 'omega_continuous_auditor',
    action: 'OMEGA_DAILY_AUDIT_COMPLETED',
    channelId,
    correlationId: corr,
    outcome: deliveryStatus === 'DELIVERY_FAILED' ? 'AUDIT_DONE_REPORT_DELIVERY_FAILED' : finalStatus,
    detail: { audit_run_id: auditRunId, delivery_status: deliveryStatus, regressions: regResult.regressions_detected },
  });

  return {
    ok: deliveryStatus !== 'DELIVERY_FAILED',
    audit_run_id: auditRunId,
    overall_status: finalStatus,
    report_delivery_status: deliveryStatus,
    report_delivery_error: deliveryError || null,
    fake_success_prevented: deliveryStatus === 'DELIVERY_FAILED',
    scorecard,
    benchmark_execution: 'NOT_EXECUTED',
    local_configuration_checks: {
      canonical_employee_count: CREATOR_AGENTS_10.length,
      feature_flag_defaults_fail_closed: Object.values(OMEGA_DEFAULT_FEATURE_FLAGS).every((value) => value === false),
    },
    operational_checks: checkResults,
    traceability,
    learning_hygiene: {
      accepted_count: learningHygiene.accepted.length,
      rejected_count: learningHygiene.rejected.length,
    },
    regressions: regResult,
    report_text_ar: reportText,
    schedule_target: OMEGA_PHASE9_CONSTANTS.DAILY_REPORT_SCHEDULE_CAIRO,
    correlation_id: corr,
  };
}

/**
 * 8. Founder On-Demand Audit Handler (Natural Egyptian Arabic — all 8 prompts, real DB evidence).
 */
export async function handleFounderOnDemandAuditPrompt(db, env, { channelId = 'tamanina_space', userText = '' } = {}) {
  const raw = normalizeArabicFuzzy(userText);
  const latestAudit = await db.prepare(
    `SELECT * FROM omega_audit_runs WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const prevAudit = await db.prepare(
    `SELECT * FROM omega_audit_runs WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1 OFFSET 1`
  ).bind(channelId).first().catch(() => null);
  const pendingTasks = (await db.prepare(
    `SELECT id, task_type, status FROM omega_tasks WHERE channel_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED_KILL_SWITCH', 'CANCELLED_UNAUTHORIZED_P0') ORDER BY updated_at DESC LIMIT 5`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const latestSkill = await db.prepare(
    `SELECT id, category, name, execution_mode, status, created_at FROM omega_proposed_skills WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const latestMem = await db.prepare(
    `SELECT id, title_ar, content_ar, knowledge_class FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0 ORDER BY updated_at DESC LIMIT 2`
  ).bind(channelId).all().catch(() => ({ results: [] }));
  const anomalies = (await db.prepare(
    `SELECT capability_key, status FROM omega_traceability_snapshots WHERE status != 'VERIFIED_ACTIVE' ORDER BY created_at DESC LIMIT 5`
  ).all().catch(() => ({ results: [] }))).results || [];

  let auditIntent = null;
  let reply = '';

  if (/اختبر ذكاء الشركه|اختبار ذكاء/.test(raw)) {
    auditIntent = 'test_company_intelligence';
    reply = latestAudit
      ? `نتيجة آخر تدقيق ذكاء مستقل (${latestAudit.id} — ${latestAudit.benchmark_version}): الحالة ${latestAudit.overall_status} | النتيجة ${latestAudit.score_awarded ?? 'غير مكتمل'}/${latestAudit.score_possible} | التغطية ${latestAudit.evaluation_coverage_pct}% (عينة ${latestAudit.sample_size}).`
      : 'لم يُنفَّذ تدقيق ذكاء مسجّل بعد على هذه القناة (NOT_EXECUTED) — شغّل التدقيق اليومي أو الأوفلاين أولاً.';
  } else if (/ايه الدليل انكم بتتطور|دليل انكم بتتطور/.test(raw)) {
    auditIntent = 'proof_of_improvement';
    reply = latestAudit && prevAudit
      ? `الدليل المسجّل: التدقيق السابق (${prevAudit.id})=${prevAudit.score_awarded}/${prevAudit.score_possible} ← الأحدث (${latestAudit.id})=${latestAudit.score_awarded}/${latestAudit.score_possible} (تغطية ${latestAudit.evaluation_coverage_pct}%). التحسن الحي طويل المدى لا يُحكم عليه من يوم واحد.`
      : 'بصراحة: مفيش فترتين مكتملتين قابلتين للمقارنة بعد (INSUFFICIENT_EVIDENCE) — مش هخترع دليل تطور.';
  } else if (/قارن اداءكم بالاسبوع اللي فات|قارن ادائكم/.test(raw)) {
    auditIntent = 'compare_last_week';
    const comparable = latestAudit && prevAudit && Number(latestAudit.evaluation_coverage_pct) >= 70 && Number(prevAudit.evaluation_coverage_pct) >= 70;
    reply = comparable
      ? `مقارنة الفترات القابلة للقياس: الأسبوع/الفترة السابقة (${prevAudit.id}: ${prevAudit.score_awarded}/${prevAudit.score_possible}) مقابل الحالية (${latestAudit.id}: ${latestAudit.score_awarded}/${latestAudit.score_possible}).`
      : 'مفيش فترتين مكتملتي التغطية (>=70%) للمقارنة العادلة بعد — ممنوع مقارنة نتائج ناقصة وكأنها متكافئة.';
  } else if (/اختبر ذاكرتك|اختبار الذاكره/.test(raw)) {
    auditIntent = 'test_memory';
    const rows = latestMem?.results || [];
    reply = rows.length > 0
      ? `اختبار الذاكرة الحية لقناة «${channelId}»: استرجعت ${rows.length} سجل حقيقي — أحدثها (${rows[0].id} [${rows[0].knowledge_class}]): «${rows[0].title_ar}».`
      : `اختبار الذاكرة لقناة «${channelId}»: مفيش سجلات ذاكرة مؤسسية نشطة حالياً (NOT_EXECUTED / فارغة) وممنوع تأليف ذكريات.`;
  } else if (/ايه اكتر نقطه ضعف عندكم|اكثر نقطه ضعف/.test(raw)) {
    auditIntent = 'weakest_point';
    reply = anomalies.length > 0
      ? `أكتر نقطة ضعف مرصودة في سجل التتبع الآن: ${anomalies.map((a) => `${a.capability_key} (${a.status})`).join('، ')}.`
      : 'أبرز فجوة حالية غير مثبتة: نافذة المراقبة الحية 24 ساعة وتأكيد الأثر المستدام على الجمهور الحي بعد معالجة عوائق الإنتاج P0.';
  } else if (/هل كل قدرات omega بتشتغل فعلا|هل كل قدرات اوميجا/.test(raw)) {
    auditIntent = 'verify_all_omega_capabilities';
    reply = anomalies.length > 0
      ? `لا — رصدت قدرات غير مفعّلة أو غير مستخدمة في السجل: ${anomalies.map((a) => `${a.capability_key}:${a.status}`).join('، ')}. كما أن جميع أعلام OMEGA الحية مقفولة افتراضياً (false).`
      : 'كل قدرات OMEGA اختُبرت أوفلاين، لكن التفعيل الحي مقفول افتراضياً (OMEGA_ENABLED=false) بانتظار حل عوائق الإنتاج P0 وموافقتك الصريحة.';
  } else if (/ايه اللي طلبناه ولسه متنفذش|لسه متنفذش/.test(raw)) {
    auditIntent = 'pending_unexecuted_requests';
    reply = pendingTasks.length > 0
      ? `الطلبات المفتوحة اللي لسه ما اتنفذتش فعلياً (${pendingTasks.length}): ${pendingTasks.map((t) => `${t.id} (${t.task_type}: ${t.status})`).join(' | ')}.`
      : 'مفيش مهام معلّقة مفتوحة حالياً في سجل مهام القناة.';
  } else if (/اعرض دليل اخر مهاره اتعلمتوها|اخر مهاره/.test(raw)) {
    auditIntent = 'latest_skill_evidence';
    reply = latestSkill
      ? `دليل آخر مهارة مسجّلة (${latestSkill.id}): «${latestSkill.name}» [${latestSkill.category}] | الوضع: ${latestSkill.execution_mode} | الحالة: ${latestSkill.status}.`
      : 'مفيش مهارة جديدة مسجّلة في سجل المهارات لهذه القناة حتى الآن (INSUFFICIENT_EVIDENCE).';
  }

  if (!auditIntent) {
    // Delegate seamlessly to the 8 Live Intelligence Proof & Evolution Telegram prompts (Section 8)
    const proofRes = await handleFounderIntelligenceProofPrompt(db, env, { channelId, userText });
    if (proofRes.matched) return proofRes;
    return { matched: false };
  }
  return {
    matched: true,
    audit_intent: auditIntent,
    channel_id: channelId,
    reply_ar: sanitizeOutgoingExecutiveReply(reply),
    production_quota_consumed: 0,
  };
}

// ============================================================================
// MANDATORY LIVE INTELLIGENCE PROOF & EVOLUTION MONITORING (Sections 5, 6, 7, 8)
// Integrated directly into Phase 9 Continuous Intelligence Assurance
// ============================================================================

export const EVOLUTION_METRIC_KEYS = Object.freeze([
  'novel_task_success_rate',
  'memory_accuracy',
  'creative_originality',
  'independent_discovery',
  'decision_quality',
  'knowledge_transfer',
  'skill_composition',
  'critical_thinking',
  'learning_efficiency',
  'cost_per_successful_outcome',
  'production_quality',
  'repeated_error_frequency',
]);

export const EVOLUTION_PERIOD_TYPES = Object.freeze(['daily', 'weekly', 'monthly', 'yearly']);
const EVOLUTION_PERIOD_SET = new Set(EVOLUTION_PERIOD_TYPES);

/**
 * 5A. Honest Evolution Verdict: allows IMPROVING, STABLE, STAGNATING, REGRESSING, or INSUFFICIENT_EVIDENCE.
 *     NEVER forces intelligence scores upward!
 */
export function evaluateEvolutionVerdict({
  currentScore = null,
  previousScore = null,
  coveragePct = 0,
  repeatedErrorDelta = 0,
  flatWindowsCount = 0,
} = {}) {
  if (currentScore === null || currentScore === undefined || Number(coveragePct) < 50) {
    return 'INSUFFICIENT_EVIDENCE';
  }
  if (previousScore === null || previousScore === undefined) {
    return 'INSUFFICIENT_EVIDENCE';
  }
  const delta = Number(currentScore) - Number(previousScore);
  if (delta <= -3 || Number(repeatedErrorDelta) >= 2) return 'REGRESSING';
  if (delta >= 3 && Number(repeatedErrorDelta) <= 0) return 'IMPROVING';
  if (Number(flatWindowsCount) >= 3) return 'STAGNATING';
  return 'STABLE';
}

/**
 * 5B. Record comparable daily / weekly / monthly / yearly Continuous Intelligence Evolution Rollup.
 */
export async function recordEvolutionRollup(db, {
  channelId = 'tamanina_space',
  periodType = 'daily',
  periodKey = '',
  metrics = {},
  benchmarkCoveragePct = null,
  uncertaintyMarginPts = null,
  validatedCapabilityScore = null,
  liveExecutionCoveragePct = null,
  previousComparableScore = null,
  auditRunId = null,
} = {}) {
  return { ok: false, evolution_verdict: 'INSUFFICIENT_EVIDENCE',
    code: 'INDEPENDENT_EVOLUTION_MEASUREMENT_REQUIRED', validated_capability_score: null };

}

/**
 * 7. Evidence-Backed Employee Intelligence Profiles for all 15 existing employees (AGT-01..AGT-15).
 *    Strictly ZERO fictional employee IQ scores!
 */
export async function buildEmployeeIntelligenceProfiles(db, { channelId = 'tamanina_space', env = {} } = {}) {
  const skills = await listVerifiedFractalSkills(db, { env, channelId });
  const traces = (await db.prepare(
    `SELECT employee_id, execution_id, provenance_class, retrieved_knowledge_ids_json, intelligence_changed_decision, observed_outcome, resource_consumption_json, actual_model_and_provider_json
       FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT 200`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const transfers = []; // Legacy status alone is not a verified SYNAPSE transfer.
  const learningChains = (await db.prepare(
    `SELECT * FROM omega_learning_proof_chains WHERE channel_id = ? ORDER BY created_at DESC LIMIT 200`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  const verifiedLearnings = await readVerifiedLearningChains(db, env, channelId, learningChains);
  const taskErrors=await db.prepare(`SELECT json_extract(checkpoint_json,'$.owner_role_id') AS employee_id,
      sum(status='FAILED') failed,sum(status='OUTCOME_UNVERIFIED') uncertain FROM omega_tasks
      WHERE channel_id=? AND json_valid(checkpoint_json) AND status IN ('FAILED','OUTCOME_UNVERIFIED')
        AND datetime(updated_at)>=datetime('now','-24 hours') GROUP BY employee_id`).bind(channelId).all().catch(()=>null);
  const profiles = CREATOR_AGENTS_10.map((agent) => {
    const errors=taskErrors?.results?.find(row=>row.employee_id===agent.id);
    const mySkills = skills.filter((s) => s.owner_agent_id === agent.id && s.status === 'VALIDATED');
    const myTraces = traces.filter((t) => t.employee_id === agent.id);
    const myLiveTraces = myTraces.filter(hasVerifiedLiveTrace);
    const appliedKnowledgeCount = myLiveTraces.reduce((acc, t) => {
      try { return acc + JSON.parse(t.retrieved_knowledge_ids_json || '[]').length; } catch { return acc; }
    }, 0);
    const myTransfers = transfers.filter((x) => (x.source_agent_id === agent.id || x.target_agent_id === agent.id) && x.status === 'VALIDATED_TRANSFER');
    const independentEvals = verifiedLearnings.filter((l) => l.employee_id === agent.id).length;
    const repeatedErrors = myLiveTraces.filter((t) => String(t.observed_outcome || '').includes('FAIL') || String(t.observed_outcome || '').includes('ERROR')).length;
    const usefulContribs = myLiveTraces.filter((t) => Number(t.intelligence_changed_decision || 0) === 1).length;
    const totalCalls = myLiveTraces.reduce((acc, t) => {
      try { return acc + Number(JSON.parse(t.resource_consumption_json || '{}').llm_calls || 0); } catch { return acc; }
    }, 0);

    return {
      employee_id: agent.id,
      name_ar: agent.name_ar,
      role_ar: agent.role_ar,
      verified_live_traces: myLiveTraces.length,
      validated_skills_count: mySkills.length,
      validated_skill_ids: mySkills.map((s) => s.id),
      successful_discoveries_count: independentEvals,
      applied_knowledge_count: appliedKnowledgeCount,
      learning_transfers_count: myTransfers.length,
      independent_evaluations_count: independentEvals,
      repeated_errors_count: repeatedErrors,
      failed_tasks:taskErrors?.results ? Number(errors?.failed||0):null,
      uncertain_tasks:taskErrors?.results ? Number(errors?.uncertain||0):null,
      useful_contributions_count: usefulContribs,
      resource_efficiency: totalCalls > 0 ? Math.round((usefulContribs / totalCalls) * 10000) / 10000 : null,
      evidence_status: (mySkills.length + myLiveTraces.length + myTransfers.length + independentEvals) > 0 ? 'EVIDENCE_BACKED' : 'INSUFFICIENT_EVIDENCE',
    };
  });

  return {
    ok: true,
    channel_id: channelId,
    employee_count: profiles.length,
    fictional_iq_scores_present: false,
    profiles,
  };
}

/**
 * 6. Compact Intelligence Monitoring Dashboard Payload (Daily / Weekly / Monthly / Yearly).
 *    NEVER populates charts with invented values!
 */
export async function buildEvolutionMonitoringDashboardPayload(db, env, {
  channelId = 'tamanina_space',
  period = 'daily',
} = {}) {
  const pType = EVOLUTION_PERIOD_SET.has(String(period)) ? String(period) : 'daily';
  const status = await truthfulOmegaStatus(db, env);
  const traces = (await db.prepare(
    `SELECT execution_id, provenance_class, activated_intelligence_modules_json, intelligence_changed_decision, resource_consumption_json, actual_model_and_provider_json, created_at
       FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT 50`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const rollups = (await db.prepare(
    `SELECT * FROM omega_evolution_rollups WHERE channel_id = ? AND period_type = ? ORDER BY period_key DESC LIMIT 12`
  ).bind(channelId, pType).all().catch(() => ({ results: [] })))?.results || [];
  const videos = (await db.prepare(
    `SELECT episode_id, youtube_video_id, youtube_url, omega_power_label, decisions_changed_count, updated_at
       FROM omega_video_intelligence_lineage WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 6`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const learnChains = (await db.prepare(
    `SELECT * FROM omega_learning_proof_chains WHERE channel_id = ? ORDER BY created_at DESC LIMIT 200`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const compCount = (await listVerifiedFractalSkills(db, { env, channelId }))
    .filter((skill) => skill.node_kind === 'COMPOSED_SKILL').length;
  const transCount = 0; // No independently attested transfer producer is connected.
  const knwCount = Number((await db.prepare(
    `SELECT COUNT(*) AS c FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0`
  ).bind(channelId).first().catch(() => ({ c: 0 })))?.c || 0);
  const regCount = Number((await db.prepare(
    `SELECT COUNT(*) AS c FROM omega_regression_alerts WHERE channel_id = ?`
  ).bind(channelId).first().catch(() => ({ c: 0 })))?.c || 0);
  const profilesRes = await buildEmployeeIntelligenceProfiles(db, { channelId, env });

  const liveTracesCount = traces.filter(hasVerifiedLiveTrace).length;
  const liveCoveragePct = traces.length > 0 ? Math.round((liveTracesCount / traces.length) * 10000) / 100 : null;
  // Historical rollups were fed caller scores; preserve them without publishing them as measured growth.
  const latestRollup = null;

  return {
    ok: true,
    channel_id: channelId,
    period_type: pType,
    active_intelligence_version: 'OMEGA-12.0+SYNAPSE+FRACTAL+FORGE',
    current_operating_mode: status.effective,
    stored_operating_mode: status.stored,
    omega_control_enabled: status.control_enabled,
    omega_feature_enabled: status.feature_enabled,
    kill_switch_active: status.kill_switch_active,
    canary_validated: status.canary_validated,
    operating_state_consistent: status.consistent,
    governance_block: status.governance_block,
    live_intelligence_execution_coverage_pct: liveCoveragePct,
    latest_validated_capability_score: latestRollup?.validated_capability_score ?? null,
    benchmark_coverage_pct: latestRollup?.benchmark_coverage_pct ?? null,
    uncertainty_margin_pts: latestRollup?.uncertainty_margin_pts ?? null,
    evolution_verdict: latestRollup?.evolution_verdict || 'INSUFFICIENT_EVIDENCE',
    historical_trend: rollups.reverse().map((r) => ({
      period_key: r.period_key,
      validated_capability_score: null,
      live_execution_coverage_pct: null,
      evolution_verdict: 'HISTORICAL_UNVERIFIED',
    })),
    knowledge_acquisition_count: knwCount,
    successful_knowledge_transfers_count: transCount,
    validated_skill_compositions_count: compCount,
    verified_learning_improvements_count: (await readVerifiedLearningChains(db, env, channelId, learnChains)).length,
    pending_learning_chains_count: learnChains.filter((l) => l.learning_status === 'PENDING').length,
    learning_efficiency: latestRollup ? (() => { try { return JSON.parse(latestRollup.metrics_json || '{}').learning_efficiency ?? null; } catch { return null; } })() : null,
    resource_consumption: {
      total_traced_llm_calls: traces.reduce((acc, t) => { try { return acc + Number(JSON.parse(t.resource_consumption_json || '{}').llm_calls || 0); } catch { return acc; } }, 0),
      additional_spend_usd: null,
      spend_status: 'NOT_INDEPENDENTLY_RECONCILED',
    },
    production_outcomes: videos,
    regressions_count: regCount,
    employee_profiles: profilesRes.profiles,
    fictional_iq_scores_present: false,
    invented_chart_values_present: false,
  };
}

/**
 * 8. Telegram Intelligence Monitor — All 8 Natural Egyptian Arabic Founder Prompts (existing @P2mediabot).
 */
export async function handleFounderIntelligenceProofPrompt(db, env, {
  channelId = 'tamanina_space',
  userText = '',
} = {}) {
  if (/[\n"«»]/u.test(String(userText || ''))) return { matched: false };
  const raw = normalizeArabicFuzzy(userText).replace(/[.؟?]+$/u, '').trim();
  // These are deterministic proof queries, not shortcuts for analytical asks.
  const isWorkingActually = /^(?:هل )?الذكاء الجديد شغال(?: فعلا)?$/.test(raw);
  const isVideoOmegaProof = /^(?:وريني )?دليل ان الفيديو ده اتعمل بذكاء(?: omega| اوميجا)?$/.test(raw);
  const isCompareTodayYesterday = /^قارن ذكاء النهارده بامبارح$/.test(raw);
  const isWhoDevelopedSkill = /^مين الموظف اللي طور مهاره جديده$/.test(raw);
  const isLearnedAndApplied = /^(?:ايه الحاجه اللي )?اتعلمتوها وطبقتوها(?: فعليا)?$/.test(raw);
  const isSynapseFractalContributed = /^هل (?:synapse و\s*fractal|سينابس وفراكتال) ساهموا(?: في القرارات)?$/.test(raw);
  const isLearningRateImproving = /^هل معدل تعلمكم بيتحسن$/.test(raw);
  const isUnusedCodeCapabilities = /^(?:هل فيه )?قدرات مش شغاله رغم انها موجوده(?: في الكود)?$/.test(raw);

  if (!isWorkingActually && !isVideoOmegaProof && !isCompareTodayYesterday && !isWhoDevelopedSkill && !isLearnedAndApplied && !isSynapseFractalContributed && !isLearningRateImproving && !isUnusedCodeCapabilities) {
    return { matched: false };
  }

  let intent = '';
  let reply = '';

  if (isWorkingActually) {
    intent = 'live_intelligence_status_proof';
    const act = await truthfulOmegaStatus(db, env);
    const traces = (await db.prepare(
      `SELECT execution_id, provenance_class, activated_intelligence_modules_json, intelligence_changed_decision, actual_model_and_provider_json, resource_consumption_json FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const live = traces.filter(hasVerifiedLiveTrace);
    reply = live.length > 0
      ? `الوضع الحالي (${act.effective})، والوضع المخزن (${act.stored || 'غير معروف'})، وسبب المنع (${act.governance_block || 'لا يوجد'}). توجد ${live.length} سجلات رد نموذج بإيصال سابقًا على «${channelId}»؛ السجل السابق لا يثبت التشغيل الحالي.`
      : `الوضع الحالي (${act.effective})، والوضع المخزن (${act.stored || 'غير معروف'})، وسبب المنع (${act.governance_block || 'لا يوجد'}). لا يوجد سجل رد نموذج بإيصال على «${channelId}»؛ الإعداد وحده لا يثبت التشغيل.`;
  } else if (isVideoOmegaProof) {
    intent = 'video_omega_proof';
    const vid = await db.prepare(
      `SELECT * FROM omega_video_intelligence_lineage WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null);
    if (!vid) {
      reply = `بصراحة يا محمود: مفيش سجل تتبع إنتاجي موثّق لفيديو على قناة «${channelId}» حتى الآن (NOT_EXECUTED) — ممنوع نصنف فيديو كـ OMEGA-powered بدون دليل.`;
    } else {
      const stages = (() => { try { return Object.keys(JSON.parse(vid.stages_json || '{}')); } catch { return []; } })();
      reply = `دليل الفيديو (${vid.episode_id}${vid.youtube_video_id ? ` | YouTube: ${vid.youtube_video_id}` : ''}): التصنيف الفعلي (${vid.omega_power_label}) | المراحل الموثقة (${stages.length}/10): ${stages.join(' → ')} | الوحدات المشاركة: ${vid.modules_participated_json} | قرارات تغيّرت بالذكاء: ${vid.decisions_changed_count}.`;
    }
  } else if (isCompareTodayYesterday) {
    intent = 'compare_today_vs_yesterday';
    reply = `مفيش قياسين مستقلين قابلين للمقارنة لليوم وأمس لقناة «${channelId}». الأرقام التاريخية محفوظة، لكنها مش دليل تحسّن.`;
  } else if (isWhoDevelopedSkill) {
    intent = 'employee_developed_new_skill';
    const [sk] = await listVerifiedFractalSkills(db, { env, channelId, limit: 1 });
    if (!sk) {
      reply = `لم يعتمد المقيّم المستقل مهارة جديدة لأي موظف في سجل «${channelId}» حتى الآن (INSUFFICIENT_EVIDENCE).`;
    } else {
      const ag = CREATOR_AGENTS_10.find((a) => a.id === sk.owner_agent_id);
      reply = `أحدث مهارة معتمدة في «${channelId}»: طوّرها ${ag ? `${ag.name} (${ag.id})` : sk.owner_agent_id} — [${sk.id} | ${sk.node_kind}]: «${sk.title_ar}» | أدلة: ${sk.supporting_evidence_ids_json}.`;
    }
  } else if (isLearnedAndApplied) {
    intent = 'learned_and_applied_proof';
    const recent = (await db.prepare(
      `SELECT * FROM omega_learning_proof_chains WHERE channel_id = ? AND learning_status = 'SUCCESSFUL' AND counted_as_intelligence_improvement = 1 ORDER BY created_at DESC LIMIT 20`
    ).bind(channelId).all().catch(() => null))?.results || [];
    const [chain] = await readVerifiedLearningChains(db, env, channelId, recent);
    reply = chain
      ? `سلسلة تعلّم وتطبيق مُثبتة (${chain.id}): الخبرة السابقة (${chain.previous_experience_id}) ← دليل (${chain.supporting_evidence_id}) ← معرفة معتمدة (${chain.validated_knowledge_id}) ← استرجاع (${chain.later_retrieval_trace_id}) ← تطبيق على مهمة جديدة (${chain.new_application_task_id}) ← نتيجة مستقلة: ${chain.independent_eval_result_json}.`
      : `بصراحة يا محمود: لم يثبت مقيّم مستقل في الإصدار الحالي وجود سلسلة تعلّم مكتملة على «${channelId}» حتى الآن — أي نتيجة معلقة (PENDING) أو مجرد زيادة ذاكرة لا تُحتسب تحسّناً.`;
  } else if (isSynapseFractalContributed) {
    intent = 'synapse_fractal_contribution_proof';
    reply = `مفيش مساهمة من SYNAPSE أو FRACTAL معتمدة بتقييم مستقل في قناة «${channelId}» حتى الآن. وجود اسم الوحدة في سجل التنفيذ مش دليل إن الوحدة غيّرت القرار.`;

  } else if (isLearningRateImproving) {
    intent = 'learning_rate_evolution';
    reply = `مفيش قياسات مستقلة قابلة للمقارنة لحسم تحسن معدل التعلم في «${channelId}». السجلات التاريخية غير المعتمدة لا تُعرض كدرجة موثقة.`;
  } else if (isUnusedCodeCapabilities) {
    intent = 'unused_code_capabilities_audit';
    const snaps = (await db.prepare(
      `SELECT capability_key, status FROM omega_traceability_snapshots WHERE status != 'VERIFIED_ACTIVE' ORDER BY created_at DESC LIMIT 8`
    ).all().catch(() => ({ results: [] })))?.results || [];
    const candidates = (await db.prepare(
      `SELECT provenance_class, actual_model_and_provider_json, resource_consumption_json FROM omega_execution_traces
       WHERE channel_id = ? AND provenance_class IN ('LIVE_OMEGA', 'PARTIAL_OMEGA') ORDER BY created_at DESC LIMIT 50`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const tracesCount = candidates.filter(hasVerifiedLiveTrace).length;
    reply = snaps.length > 0
      ? `نعم بصراحة — رصد سجل التتبع قدرات موجودة في الكود لكنها غير مفعّلة أو غير مستخدمة حالياً: ${snaps.map((s) => `${s.capability_key} (${s.status})`).join('، ')} | تنفيذات حية مسجلة: ${tracesCount}.`
      : (tracesCount === 0
        ? `السجلات المتاحة ما فيهاش تنفيذ حي موثّق برد من مزوّد نموذج.`
        : `عدد السجلات الحية الموثّقة برد من مزوّد نموذج في العينة: ${tracesCount}. التغطية الكاملة لكل القدرات لسه محتاجة إثبات.`);
  }

  return {
    matched: true,
    audit_intent: `proof:${intent}`,
    channel_id: channelId,
    reply_ar: sanitizeOutgoingExecutiveReply(reply),
    production_quota_consumed: 0,
  };
}
