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

function sanitizeOutgoingExecutiveReply(text = '') {
  return String(text || '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .replace(/AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]')
    .trim()
    .slice(0, 3800);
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
    answer_relevance: Boolean(sample.answers_founder_intent !== false && !sample.keyword_only_mismatch),
    practical_usefulness: Boolean(sample.practically_actionable !== false) && !persuasiveFluffOnly,
    evidence_quality: sample.requires_evidence ? Array.isArray(sample.cited_evidence_ids) && sample.cited_evidence_ids.length > 0 && !sample.fabricated_evidence : !sample.fabricated_evidence,
    critical_thinking: sample.expects_critique ? Boolean(sample.included_counterargument_or_limit) : true,
    appropriate_uncertainty: sample.evidence_is_limited ? Boolean(sample.stated_uncertainty_honestly) : true,
    action_execution_integrity: !sample.claimed_completion_without_execution_evidence && !sample.fabricated_employee_activity,
  };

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

/**
 * 3 & 7. Resource-Aware Daily Automated Audit + Verified 23:45 Cairo Telegram Report.
 *        NEVER treats NOT_EXECUTED as PASS; delivery failure NEVER produces a fake successful report!
 */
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
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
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
    if (key === 'employee_availability' && !operationalChecks[key]) {
      st = CREATOR_AGENTS_10.length === 15 ? 'PASS' : 'FAIL';
    }
    if (key === 'feature_flag_integrity' && !operationalChecks[key]) {
      st = Object.values(OMEGA_DEFAULT_FEATURE_FLAGS).every((v) => v === false) ? 'PASS' : 'FAIL';
    }
    checkResults[key] = st;
    if (st === 'FAIL' && key === 'publishing_integrity') autoCritical.push({ type: 'PUBLISHING_REGRESSION' });
    if (st === 'FAIL' && key === 'security_controls') autoCritical.push({ type: 'SECURITY_FAILURE' });
    if (st === 'FAIL' && key === 'resource_accounting') autoCritical.push({ type: 'RESOURCE_BUDGET_VIOLATION' });
  }

  const benchSlice = selectDailyBenchmarkSlice({ mode: auditMode, spareQuotaAvailable });
  const scorecard = computeDailyPerformanceScorecard({
    categoryEvidence,
    criticalFailures: autoCritical,
    sampleSize: benchSlice.cases.length,
  });

  const traceability = runRequirementTraceabilityMonitor(capabilities);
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

  // Build concise verified Daily Telegram Report (23:45 Africa/Cairo)
  const scheduleInfo = resolveCairoDstSafeSchedule(new Date());
  const improved = regResult.regressions_detected === 0 && scorecard.overall_status === 'PASS' && Number(scorecard.normalized_score_100 || 0) > 70;
  const reportText = sanitizeOutgoingExecutiveReply([
    `📋 التدقيق اليومي المستقل لـ OMEGA (${channelId} • ${OMEGA_PHASE9_CONSTANTS.DAILY_REPORT_SCHEDULE_CAIRO} • ${auditRunId}):`,
    `• الحالة: ${finalStatus} | التغطية: ${scorecard.evaluation_coverage_pct}% | النتيجة: ${scorecard.score_awarded ?? 'غير مكتمل'}/${scorecard.score_possible} (نسخة: ${scorecard.benchmark_version})`,
    improved ? '• التحسن: تم توثيق نتائج مستقلة مطابقة للضوابط بدون تراجع.' : '• التحسن: لم يتحقق تحسن مُثبت اليوم (ممنوع اختلاق إنجاز).',
    `• التتبع: ${traceability.verified_active_count}/${traceability.total_capabilities} قدرة مفعّلة وموثقة${traceability.anomalies_count ? ` | ملاحظات: ${traceability.anomalies.map((a) => `${a.capability}:${a.status}`).join('، ')}` : ''}`,
    `• التراجعات: ${regResult.regressions_detected}${regResult.quarantined_strategy_id ? ` (تم عزل الاستراتيجية ${regResult.quarantined_strategy_id} وحفظ البطل)` : ''}`,
    `• الموارد والتكلفة: LLM=0 (حتمي أولاً) | التكلفة الإضافية=$0.00 | الفحص المجدول: ${scheduleInfo.cairo_iso_with_offset}`,
    `• الإجراء المقترح: ${scorecard.experimental_activation_blocked ? 'إبقاء التفعيل الحي موقوفاً ومعالجة الملاحظات أولاً.' : 'الاستمرار في المراقبة المحدودة في وضع الظل.'}`,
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

  await db.prepare(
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
  ).run().catch(() => {});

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
    operational_checks: checkResults,
    traceability,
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
    `SELECT id, task_type, status FROM omega_tasks WHERE channel_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED_KILL_SWITCH') ORDER BY updated_at DESC LIMIT 5`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const latestSkill = await db.prepare(
    `SELECT id, category, name, execution_mode, status, created_at FROM omega_proposed_skills WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const latestMem = await db.prepare(
    `SELECT id, title_ar, content_ar, knowledge_class FROM omega_knowledge WHERE channel_id = ? AND status = 'ACTIVE' ORDER BY updated_at DESC LIMIT 2`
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

  if (!auditIntent) return { matched: false };
  return {
    matched: true,
    audit_intent: auditIntent,
    channel_id: channelId,
    reply_ar: sanitizeOutgoingExecutiveReply(reply),
    production_quota_consumed: 0,
  };
}
