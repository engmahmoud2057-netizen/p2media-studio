/**
 * P2Media Clean Architecture — Continuous Assurance Pure Benchmark & Rubric Policies (Domain)
 * ============================================================================================
 */

import { cairoNow } from "../media/creator-core-policies.js";

export function sanitizeOutgoingExecutiveReply(text = '') {
  return String(text || '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 24000);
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

export function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

export function round2(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

export function normalizeArabicFuzzy(text = '') {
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
export const EVOLUTION_PERIOD_SET = new Set(EVOLUTION_PERIOD_TYPES);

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
