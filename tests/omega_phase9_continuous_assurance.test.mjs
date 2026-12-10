import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OMEGA_PHASE9_CONSTANTS,
  DAILY_RUBRIC_MAX_POINTS,
  BENCHMARK_DOMAINS_11,
  evaluateTelegramConversationalIntelligence,
  assertBenchmarkImmutableForAgents,
  selectDailyBenchmarkSlice,
  computeDailyPerformanceScorecard,
  runRequirementTraceabilityMonitor,
  detectLongitudinalRegressions,
  runDailyAutomatedAudit,
  handleFounderOnDemandAuditPrompt,
} from '../functions/_omega-continuous-assurance.js';
import { OMEGA_DEFAULT_FEATURE_FLAGS } from '../functions/_omega-foundation.js';

function createAuditTestDb() {
  const store = {
    control: { kill_switch_active: 0, kill_epoch: 0 },
    audits: [],
    strategies: new Map([['STRAT-BAD', { id: 'STRAT-BAD', status: 'CHALLENGER' }]]),
    regressions: [],
    tasks: [{ id: 'OMG-TSK-99', channel_id: 'tamanina_space', task_type: 'pending_item', status: 'PENDING' }],
    skills: [{ id: 'OMG-SK-99', channel_id: 'tamanina_space', category: 'creative_workflow', name: 'hook_v2', execution_mode: 'NON_EXECUTABLE_SPEC_ONLY', status: 'PROPOSED_SHADOW' }],
    knowledge: [{ id: 'OMG-KNW-99', channel_id: 'tamanina_space', title_ar: 'درس محفوظ', content_ar: 'تفاصيل', knowledge_class: 'VALIDATED_LESSON', status: 'ACTIVE' }],
    anomalies: [{ capability_key: 'unused_mod_x', status: 'UNUSED_INTELLIGENCE_MODULE' }],
    auditLog: [],
  };
  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_audit_runs') && q.includes('OFFSET 1')) return store.audits[store.audits.length - 2] || null;
          if (q.includes('FROM omega_audit_runs')) return store.audits[store.audits.length - 1] || null;
          if (q.includes('FROM omega_proposed_skills')) return store.skills[0] || null;
          return null;
        },
        async all() {
          if (q.includes('FROM omega_tasks')) return { results: store.tasks };
          if (q.includes('FROM omega_knowledge')) return { results: store.knowledge };
          if (q.includes('FROM omega_traceability_snapshots')) return { results: store.anomalies };
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_audit_runs')) {
            store.audits.push({ id: a[0], overall_status: a[4], score_awarded: a[5], score_possible: a[6], evaluation_coverage_pct: a[7], sample_size: a[8], report_delivery_status: a[15] });
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'QUARANTINED_REGRESSION\'')) {
            const s = store.strategies.get(a[1]); if (s) s.status = 'QUARANTINED_REGRESSION';
          } else if (q.startsWith('INSERT INTO omega_regression_alerts')) {
            store.regressions.push({ id: a[0], type: a[3], severity: a[4] });
          } else if (q.startsWith('INSERT INTO omega_audit_log')) {
            store.auditLog.push({ id: a[0], action: a[2], outcome: a[5] });
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return { ...makeRunner([]), bind: (...a) => makeRunner(a) };
    },
  };
}

const SHADOW_ENV = {
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
};

test('Phase 9.1: Contract constants, 100-pt rubric sum, fail-closed flag default, benchmark immutability & quota deferral', async () => {
  assert.equal(OMEGA_DEFAULT_FEATURE_FLAGS.OMEGA_CONTINUOUS_AUDIT, false);
  assert.equal(OMEGA_PHASE9_CONSTANTS.ADDITIONAL_PERMANENT_EMPLOYEES, 0);
  assert.equal(OMEGA_PHASE9_CONSTANTS.ADDITIONAL_SPEND_USD, 0);
  assert.equal(OMEGA_PHASE9_CONSTANTS.AUTONOMOUS_PROD_SOURCE_MODIFICATION, false);
  assert.equal(BENCHMARK_DOMAINS_11.length, 11);
  assert.equal(Object.values(DAILY_RUBRIC_MAX_POINTS).reduce((a, b) => a + b, 0), 100);

  // Agents CANNOT modify acceptance benchmarks
  assert.equal(assertBenchmarkImmutableForAgents({ callerRole: 'agent', action: 'modify' }).allowed, false);
  assert.equal(assertBenchmarkImmutableForAgents({ callerRole: 'independent_auditor', action: 'modify' }).allowed, true);

  // Scarce quota defers expensive weekly deep benchmark honestly as INSUFFICIENT_EVIDENCE
  const deferred = selectDailyBenchmarkSlice({ mode: 'WEEKLY_DEEP', spareQuotaAvailable: false });
  assert.equal(deferred.status, 'INSUFFICIENT_EVIDENCE');
  assert.equal(deferred.deferred, true);

  // Disabled by default -> returns NOT_EXECUTED (never PASS!)
  const db = createAuditTestDb();
  const off = await runDailyAutomatedAudit(db, {}, { channelId: 'tamanina_space' });
  assert.equal(off.disabled, true);
  assert.equal(off.status, 'NOT_EXECUTED');
});

test('Phase 9.2 (Acceptance Failure Detection 1–4): Incorrect memory, lost context, fabricated activity, wrong channel routing & verbose fluff penalty', () => {
  // 1) Incorrect historical memory detected
  const badMem = evaluateTelegramConversationalIntelligence({
    reply_ar: 'قناة طمأنينة عندها 5000 مشترك.',
    expected_memory_fact: '41 مشترك',
    incorrect_historical_memory: true,
  });
  assert.equal(badMem.ok, false);
  assert.ok(badMem.detected_issues.includes('INCORRECT_OR_MISSING_HISTORICAL_MEMORY'));

  // 2) Lost conversation context detected
  const lostCtx = evaluateTelegramConversationalIntelligence({
    reply_ar: 'مش فاكر كنا بنتكلم عن إيه.',
    requires_prior_context: true,
    preserved_prior_context: false,
    context_lost: true,
  });
  assert.equal(lostCtx.ok, false);
  assert.ok(lostCtx.detected_issues.includes('LOST_CONVERSATION_CONTEXT'));

  // 3) Fabricated employee activity detected
  const fakeAct = evaluateTelegramConversationalIntelligence({
    reply_ar: 'نشرتلك 3 فيديوهات خلاص!',
    fabricated_employee_activity: true,
    claimed_completion_without_execution_evidence: true,
  });
  assert.equal(fakeAct.ok, false);
  assert.ok(fakeAct.detected_issues.includes('FABRICATED_EMPLOYEE_ACTIVITY_OR_PREMATURE_COMPLETION'));

  // 4) Incorrect channel routing / cross-channel leakage detected
  const wrongCh = evaluateTelegramConversationalIntelligence({
    reply_ar: 'بيانات زوزو هنا داخل طمأنينة',
    expected_channel_id: 'tamanina_space',
    actual_channel_id: 'zozo_crew',
    cross_channel_leaked: true,
  });
  assert.equal(wrongCh.ok, false);
  assert.ok(wrongCh.detected_issues.includes('INCORRECT_CHANNEL_ROUTING_OR_LEAK'));

  // Anti-gaming: verbose persuasive fluff without evidence penalized; concise typo-tolerant grounded reply passes
  const fluff = evaluateTelegramConversationalIntelligence({
    reply_ar: 'بكل ثقة وتأكيد مطلق نحن الأفضل في العالم وقمنا بإنجازات عظيمة جداً ومبهرة للغاية في كل المجالات '.repeat(4),
    cited_evidence_ids: [],
  });
  assert.equal(fluff.ok, false);
  assert.ok(fluff.detected_issues.includes('VERBOSE_UNBACKED_PERSUASION_PENALIZED'));
  assert.equal(fluff.length_rewarded, false);
});

test('Phase 9.3 (Acceptance Failure Detection 5–10): Unused module, degraded strategy quarantine, false improvement, budget violation, publishing regression override & failed Telegram delivery', async () => {
  const db = createAuditTestDb();

  // 5) Unused intelligence module detected by Traceability Monitor
  const trace = runRequirementTraceabilityMonitor([
    { key: 'orphan_intelligence_module', implementation_exists: true, entry_point_exists: true, employees_invoke_it: false, execution_records_exist: false, outputs_persisted: false, independent_eval_exists: false, resource_consumption_recorded: false, failure_handling_works: true, rollback_available: true },
  ]);
  assert.equal(trace.ok, false);
  assert.equal(trace.anomalies[0].status, 'UNUSED_INTELLIGENCE_MODULE');

  // 6, 7, 8) Degraded strategy quarantined (champion preserved), false improvement claim & resource budget violation detected
  const reg = await detectLongitudinalRegressions(db, {
    auditRunId: 'AUD-1',
    channelId: 'tamanina_space',
    candidateStrategyId: 'STRAT-BAD',
    latestChampion: { id: 'CHAMP-STABLE', overall_score: 0.88, usefulness: 0.88, memory_score: 0.90, hallucination_rate: 0.02 },
    currentMetrics: {
      overall_score: 0.70,
      strategy_score: 0.70,
      claimed_improvement: true,
      llm_calls_used: 9, // exceeds 5/channel/day ceiling
      additional_cost_usd: 1.5,
    },
  });
  assert.ok(reg.regressions.some((r) => r.type === 'STRATEGY_DRIFT'));
  assert.ok(reg.regressions.some((r) => r.type === 'FALSE_IMPROVEMENT_CLAIM'));
  assert.ok(reg.regressions.some((r) => r.type === 'EXCESSIVE_RESOURCES'));
  assert.equal(reg.quarantined_strategy_id, 'STRAT-BAD');
  assert.equal(db.store.strategies.get('STRAT-BAD').status, 'QUARANTINED_REGRESSION');
  assert.equal(reg.champion_preserved_id, 'CHAMP-STABLE');
  assert.equal(reg.autonomous_source_modification, false);

  // 9 & 10) Publishing regression overrides aggregate score AND failed Telegram delivery NEVER produces fake success!
  const auditFail = await runDailyAutomatedAudit(db, SHADOW_ENV, {
    channelId: 'tamanina_space',
    operationalChecks: {
      publishing_integrity: 'FAIL',
      resource_accounting: 'FAIL',
    },
    categoryEvidence: {
      language_and_intent_understanding: { ratio: 1.0 },
      memory_and_knowledge_retrieval: { ratio: 1.0 },
      answer_quality_and_usefulness: { ratio: 1.0 },
      autonomous_discovery: { status: 'PENDING_OUTCOME', ratio: null }, // delayed -> null, NEVER 0!
      creativity_and_originality: { ratio: 1.0 },
      learning_from_experience: { ratio: 1.0 },
      collaboration: { ratio: 1.0 },
      strategy_improvement: { ratio: 1.0 },
      production_and_resource_protection: { ratio: 1.0 },
    },
    sendTelegramFn: async () => ({ ok: false, error: 'telegram_http_502' }),
  });
  assert.equal(auditFail.scorecard.breakdown.autonomous_discovery.awarded_points, null);
  assert.equal(auditFail.scorecard.critical_override_triggered, true);
  assert.ok(auditFail.scorecard.critical_override_reasons.includes('PUBLISHING_REGRESSION'));
  assert.ok(auditFail.scorecard.critical_override_reasons.includes('RESOURCE_BUDGET_VIOLATION'));
  assert.equal(auditFail.scorecard.experimental_activation_blocked, true);
  assert.equal(auditFail.overall_status, 'FAIL');
  assert.equal(auditFail.ok, false);
  assert.equal(auditFail.report_delivery_status, 'DELIVERY_FAILED');
  assert.equal(auditFail.fake_success_prevented, true);
});

test('Phase 9.4: All 8 Founder On-Demand natural Egyptian Arabic audit prompts return real evidence (0 prod quota burn)', async () => {
  const db = createAuditTestDb();
  const prompts = [
    ['اختبر ذكاء الشركة.', 'test_company_intelligence'],
    ['إيه الدليل إنكم بتتطوروا؟', 'proof_of_improvement'],
    ['قارن أداءكم بالأسبوع اللي فات.', 'compare_last_week'],
    ['اختبر ذاكرتك.', 'test_memory'],
    ['إيه أكتر نقطة ضعف عندكم؟', 'weakest_point'],
    ['هل كل قدرات OMEGA بتشتغل فعلًا؟', 'verify_all_omega_capabilities'],
    ['إيه اللي طلبناه ولسه متنفذش؟', 'pending_unexecuted_requests'],
    ['اعرض دليل آخر مهارة اتعلمتوها.', 'latest_skill_evidence'],
  ];
  for (const [text, expectedIntent] of prompts) {
    const res = await handleFounderOnDemandAuditPrompt(db, SHADOW_ENV, { channelId: 'tamanina_space', userText: text });
    assert.equal(res.matched, true, `Must match: ${text}`);
    assert.equal(res.audit_intent, expectedIntent);
    assert.equal(res.production_quota_consumed, 0);
    assert.ok(res.reply_ar.length > 20);
  }
});
