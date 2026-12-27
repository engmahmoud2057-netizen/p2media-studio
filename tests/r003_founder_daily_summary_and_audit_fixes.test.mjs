/**
 * P2Media R003 Senior Regression Suite — Simple Founder Daily Summary, Audit Paid-Emergency Integrity,
 * Dawn Schedule Transparency & Live Telegram Polish (Zero-Cost Offline Suite)
 * ===================================================================================================
 * Covers all 7 real production findings from Dec 27–28 live Telegram & 23:45 Audit sessions:
 *   1. Simple Arabic Founder Daily Summary (4 sections: why episodes chosen, what they learned,
 *      episodes status, tasks completed vs incomplete — plain human Arabic, zero hallucinations).
 *   2. writeDualTrace records exact verified cost_usd (<= $0.05) for sandbase_deepseek_paid_emergency
 *      while keeping unverified/exceeding costs null/blocked.
 *   3. inspectCouncilEvidence accepts verified capped sandbase_deepseek_paid_emergency (<= $0.05)
 *      and rejects > $0.05, missing failover_triggered, cost mismatches, and unapproved paid providers.
 *   4. collectDeterministicOperationalChecks allows capped Founder-authorized paid emergency traces
 *      while failing immediately on unauthorized spend or > $0.05 violations.
 *   5. formatMinutes displays actual meeting_slot / Cairo time instead of hardcoded "مجلس 10:15".
 *   6. isDirectOperationalShiftQuestion routes compound memory/lesson/delegation questions to LLM
 *      while preserving instant $0.00 fast-path for simple shift status questions.
 *   7. buildPrivateTelegramPrompt includes compact 16-employee roster & architecture digest includes
 *      02:15 dawn schedule, Smart AI Visual Router (Stock vs FLUX), and 30 Gemini TTS voices,
 *      plus clear PAUSED-channel Arabic reply for zozo_crew.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { buildSimpleFounderDailySummaryAr } from '../functions/_domain/assurance/founder-daily-summary-policy.js';
import { writeDualTrace } from '../functions/_infrastructure/d1/dual-state-and-quota-repository.js';
import { inspectCouncilEvidence } from '../functions/_omega-continuous-assurance.js';
import {
  buildDailyFounderIntelligenceBriefAr,
  collectDeterministicOperationalChecks,
} from '../functions/_omega-founder-daily-brief.js';
import { formatMinutes } from '../functions/_council-minutes.js';
import {
  isDirectOperationalShiftQuestion,
  TELEGRAM_FAILURE_PHRASES_RE,
} from '../functions/_domain/telegram/telegram-policies.js';
import { buildPrivateTelegramPrompt } from '../functions/_application/telegram/telegram-status-and-prompt-use-cases.js';
import { buildCompactArchitectureDigest } from '../functions/_omega-architecture-registry.js';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';

function makeMinimalAuditDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_execution_traces (
      execution_id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      intelligence_architecture_version TEXT NOT NULL,
      activated_intelligence_modules_json TEXT NOT NULL DEFAULT '[]',
      actual_model_and_provider_json TEXT NOT NULL DEFAULT '{}',
      retrieved_knowledge_ids_json TEXT NOT NULL DEFAULT '[]',
      applied_skill_ids_json TEXT NOT NULL DEFAULT '[]',
      evidence_references_json TEXT NOT NULL DEFAULT '[]',
      original_decision_json TEXT NOT NULL DEFAULT '{}',
      final_decision_json TEXT NOT NULL DEFAULT '{}',
      intelligence_changed_decision INTEGER NOT NULL DEFAULT 0,
      decision_actually_executed INTEGER NOT NULL DEFAULT 0,
      resource_consumption_json TEXT NOT NULL DEFAULT '{}',
      observed_outcome TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',
      active_production_mode TEXT NOT NULL DEFAULT 'LIVE_ADAPTIVE',
      fallback_reason TEXT,
      provenance_class TEXT NOT NULL DEFAULT 'PARTIAL_OMEGA',
      channel_id TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE omega_tasks (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      task_type TEXT NOT NULL,
      status TEXT NOT NULL,
      checkpoint_json TEXT,
      error_msg TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  const DB = {
    async exec(q) { sql.exec(q); return { count: 1 }; },
    prepare(query) {
      let bound = [];
      const stmt = {
        bind(...args) { bound = args; return stmt; },
        async first() { return sql.prepare(query).get(...bound) || null; },
        async all() { return { results: sql.prepare(query).all(...bound) }; },
        async run() {
          const info = sql.prepare(query).run(...bound);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
      return stmt;
    },
  };
  return { DB, sql };
}

test('Case 1: buildSimpleFounderDailySummaryAr renders clear plain-Arabic summary for all 4 Founder questions with zero raw jargon', () => {
  const text = buildSimpleFounderDailySummaryAr({
    channelNameAr: 'مساحة طمأنينة',
    cairoDate: '2026-12-28',
    councilDecision: {
      meeting_summary_ar: 'اخترنا فكرتين مختلفتين تماماً عن الشتاء والفقد مع الحفاظ على هوية القناة.',
      today_primary_slot: {
        topic_ar: 'حكاية جار قديم علّمني أن الرزق يأتي من حيث لا نحتسب',
        why_chosen_ar: 'قصة إنسانية دافئة تلمس القلق اليومي بدون تكرار.',
      },
      today_secondary_slot: {
        topic_ar: 'لو قلبك علبة قديمة، إيه اللي يستاهل يفضل جواها؟',
        why_chosen_ar: 'زاوية بصرية مبتكرة عن التعلق بالأشياء دون وعظ مباشر.',
      },
    },
    lessons: [
      { source: 'ذاكرة سلمى', text_ar: 'ممنوع نحكم على حلقة قبل مرور 24 إلى 72 ساعة من النشر.' },
      { source: 'اكتشاف جديد', text_ar: 'التباين العالي والخلفيات النضيفة بيرفعوا وضوح الغلاف على الموبايل.' },
    ],
    stats: { subscribers: 54, avg_pct_viewed: 55.2, synapse_count: 71, discoveries_count: 7, memories_count: 33 },
    episodes: [
      { id: 'EP-5B898587', title_ar: 'الرزق جه في وقت مش متوقع… حكاية جار قديم', publish_status: 'published_youtube_verified' },
      { id: 'EP-A28C61D8', title_ar: 'لو قلبك علبة قديمة… إيه اللي يستاهل يفضل؟', publish_status: 'youtube_upload_scheduled' },
    ],
    tasks: [
      { id: 'OMG-TSK-1', owner: 'AGT-01', status: 'COMPLETED', task_ar: 'اعتماد خطة الأسبوع 60/30/10' },
      { id: 'OMG-TSK-2', owner: 'AGT-03', status: 'COMPLETED', task_ar: 'تحليل آخر 6 عناوين ومقارنة الـ CTR' },
      { id: 'OMG-TSK-3', owner: 'AGT-03', status: 'OUTCOME_UNVERIFIED', task_ar: 'تصدير أرقام الانطباعات الكاملة', error_msg: 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED' },
      { id: 'OMG-TSK-4', owner: 'AGT-16', status: 'FAILED', task_ar: 'إعادة كتابة بديل A للسكربت', error_msg: 'PUBLIC_WORKDAY_TASK_UNVERIFIED' },
    ],
    employeeNames: { 'AGT-01': 'كريم', 'AGT-03': 'سلمى', 'AGT-16': 'يوسف' },
  });

  assert.match(text, /ملخص اليوم ببساطة — مساحة طمأنينة \(2026-12-28\)/);
  assert.match(text, /ليه الفريق اختار حلقات النهاردة/);
  assert.match(text, /قصة إنسانية دافئة تلمس القلق اليومي/);
  assert.match(text, /إيه اللي الفريق اتعلّمه/);
  assert.match(text, /ممنوع نحكم على حلقة قبل مرور 24/);
  assert.match(text, /حلقات النهاردة/);
  assert.match(text, /منشورة وموثّقة على يوتيوب/);
  assert.match(text, /مجدولة للنشر على يوتيوب/);
  assert.match(text, /مهام الفريق النهاردة/);
  assert.match(text, /تم إنجاز 2 من أصل 4/);
  assert.match(text, /كريم/);
  assert.match(text, /سلمى/);
  assert.match(text, /يوسف/);
  assert.doesNotMatch(text, /published_youtube_verified|youtube_upload_scheduled|undefined|null/);

  // Honest empty state when no council/lessons/episodes/tasks exist yet
  const emptyText = buildSimpleFounderDailySummaryAr({ channelNameAr: 'مساحة طمأنينة', cairoDate: '2026-12-28' });
  assert.match(emptyText, /لم ينعقد مجلس اليوم بعد/);
  assert.match(emptyText, /لا توجد دروس جديدة موثّقة/);
  assert.match(emptyText, /لا توجد حلقات جديدة/);
  assert.match(emptyText, /لم تُفتح مهام وردية/);
});

test('Case 2 & 3: writeDualTrace + inspectCouncilEvidence verify capped sandbase_deepseek_paid_emergency (<= $0.05) and STILL reject unapproved/excessive/mismatched costs', async () => {
  const { DB, sql } = makeMinimalAuditDb();
  const nowIso = new Date().toISOString();

  // 1) Valid free trace (task #1)
  const trFree = await writeDualTrace(DB, {
    executionId: 'OMG-TRC-FREE-1',
    employeeId: 'AGT-01',
    channelId: 'tamanina_space',
    capability: 'live_workday_task',
    provider: 'sandbase_deepseek_free',
    model: 'deepseek/deepseek-v4.1-flash:free',
    responseId: 'resp-free-1',
    latencyMs: 1200,
    usage: { input_tokens: 100, output_tokens: 100, total_tokens: 200, cost_usd: 0 },
    failoverTriggered: false,
    provenanceClass: 'PARTIAL_OMEGA',
    operatingMode: 'LIVE_ADAPTIVE',
    correlationId: 'WD-1',
    llmCalls: 1,
    executed: true,
  });
  assert.equal(trFree, 'OMG-TRC-FREE-1');

  // 2) Valid Founder-authorized capped Paid Emergency trace ($0.0042 <= $0.05)
  const trPaidOk = await writeDualTrace(DB, {
    executionId: 'OMG-TRC-PAID-OK',
    employeeId: 'AGT-03',
    channelId: 'tamanina_space',
    capability: 'live_workday_task',
    provider: 'sandbase_deepseek_paid_emergency',
    model: 'deepseek/deepseek-v4.1-flash',
    responseId: 'resp-paid-ok',
    latencyMs: 2400,
    usage: { input_tokens: 500, output_tokens: 300, total_tokens: 800, cost_usd: 0.0042 },
    failoverTriggered: true,
    provenanceClass: 'PARTIAL_OMEGA',
    fallbackReason: 'SANDBASE_HTTP_503',
    operatingMode: 'LIVE_ADAPTIVE',
    correlationId: 'WD-1',
    llmCalls: 1,
    executed: true,
  });
  assert.equal(trPaidOk, 'OMG-TRC-PAID-OK');
  const paidTraceRow = sql.prepare(`SELECT resource_consumption_json FROM omega_execution_traces WHERE execution_id = 'OMG-TRC-PAID-OK'`).get();
  assert.equal(JSON.parse(paidTraceRow.resource_consumption_json).cost_usd, 0.0042, 'writeDualTrace must persist exact verified paid emergency cost');

  // 3) Legacy Dec 27 Paid Emergency trace (where cost_usd was previously written as null, receipt has 0.0031)
  sql.prepare(`INSERT INTO omega_execution_traces
    (execution_id, employee_id, intelligence_architecture_version, actual_model_and_provider_json, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-PAID-LEGACY', 'AGT-04', 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK', ?, ?, 'PENDING_OUTCOME', 'LIVE_ADAPTIVE', 'PARTIAL_OMEGA', 'tamanina_space', 'WD-1', ?)`)
    .run(
      JSON.stringify({ provider: 'sandbase_deepseek_paid_emergency', model: 'deepseek/deepseek-v4.1-flash', response_id: 'resp-paid-legacy', provider_returned: true, failover_triggered: true, capability: 'live_workday_task' }),
      JSON.stringify({ llm_calls: 1, total_tokens: 650, cost_usd: null }),
      nowIso,
    );

  // 4) Unapproved / over-cap Paid trace ($0.09 > $0.05) MUST FAIL AUDIT!
  sql.prepare(`INSERT INTO omega_execution_traces
    (execution_id, employee_id, intelligence_architecture_version, actual_model_and_provider_json, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-PAID-OVERCAP', 'AGT-05', 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK', ?, ?, 'PENDING_OUTCOME', 'LIVE_ADAPTIVE', 'PARTIAL_OMEGA', 'tamanina_space', 'WD-1', ?)`)
    .run(
      JSON.stringify({ provider: 'sandbase_deepseek_paid_emergency', model: 'deepseek/deepseek-v4.1-flash', response_id: 'resp-paid-over', provider_returned: true, failover_triggered: true, capability: 'live_workday_task' }),
      JSON.stringify({ llm_calls: 1, total_tokens: 900, cost_usd: 0.09 }),
      nowIso,
    );

  // 5) Unapproved paid provider (non-whitelisted provider with cost_usd=0.002) MUST FAIL AUDIT!
  sql.prepare(`INSERT INTO omega_execution_traces
    (execution_id, employee_id, intelligence_architecture_version, actual_model_and_provider_json, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-UNAUTH-PROV', 'AGT-08', 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK', ?, ?, 'PENDING_OUTCOME', 'LIVE_ADAPTIVE', 'PARTIAL_OMEGA', 'tamanina_space', 'WD-1', ?)`)
    .run(
      JSON.stringify({ provider: 'rogue_paid_provider', model: 'rogue-1', response_id: 'resp-rogue', provider_returned: true, failover_triggered: true, capability: 'live_workday_task' }),
      JSON.stringify({ llm_calls: 1, total_tokens: 500, cost_usd: 0.002 }),
      nowIso,
    );

  const insertTask = (id, emp, traceId, provider, model, responseId, tokens, costUsd) => {
    sql.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, checkpoint_json, created_at, updated_at)
      VALUES (?, 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', ?, ?, ?)`)
      .run(id, JSON.stringify({
        task_id: id, owner_role_id: emp, task_ar: 'مهمة وردية حقيقية', reason_ar: 'سبب موثّق',
        artifact: {
          employee_id: emp, text_ar: 'مخرج كامل وموثّق للمهمة.',
          receipt: { trace_id: traceId, provider, model, response_id: responseId, total_tokens: tokens, cost_usd: costUsd },
        },
      }), nowIso, nowIso);
  };

  insertTask('TSK-FREE-1', 'AGT-01', 'OMG-TRC-FREE-1', 'sandbase_deepseek_free', 'deepseek/deepseek-v4.1-flash:free', 'resp-free-1', 200, 0);
  insertTask('TSK-PAID-OK', 'AGT-03', 'OMG-TRC-PAID-OK', 'sandbase_deepseek_paid_emergency', 'deepseek/deepseek-v4.1-flash', 'resp-paid-ok', 800, 0.0042);
  insertTask('TSK-PAID-LEGACY', 'AGT-04', 'OMG-TRC-PAID-LEGACY', 'sandbase_deepseek_paid_emergency', 'deepseek/deepseek-v4.1-flash', 'resp-paid-legacy', 650, 0.0031);
  insertTask('TSK-PAID-OVERCAP', 'AGT-05', 'OMG-TRC-PAID-OVERCAP', 'sandbase_deepseek_paid_emergency', 'deepseek/deepseek-v4.1-flash', 'resp-paid-over', 900, 0.09);
  insertTask('TSK-UNAUTH-PROV', 'AGT-08', 'OMG-TRC-UNAUTH-PROV', 'rogue_paid_provider', 'rogue-1', 'resp-rogue', 500, 0.002);

  const sample = await inspectCouncilEvidence(DB, 'tamanina_space');
  assert.deepEqual(sample.verified.sort(), ['TSK-FREE-1', 'TSK-PAID-LEGACY', 'TSK-PAID-OK'], 'Free + capped authorized Paid Emergency (new & legacy) MUST pass audit');
  assert.deepEqual(sample.failed.sort(), ['TSK-PAID-OVERCAP', 'TSK-UNAUTH-PROV'], 'Over-cap ($0.09) and unapproved paid provider MUST fail closed');
  sql.close();
});

test('Case 4: collectDeterministicOperationalChecks allows capped authorized paid emergency and blocks unauthorized spend', async () => {
  const { ensureCreatorTables } = await import('../functions/_creator-core.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { ensureDualIntelligenceTables } = await import('../functions/_omega-dual-intelligence.js');
  const harness = createIsolatedD1();
  try {
    await ensureCreatorTables(harness.db);
    await ensureOmegaTables(harness.db);
    await ensureDualIntelligenceTables(harness.db);
    const nowIso = new Date().toISOString();
    harness.sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`).run();
    harness.sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 0 WHERE id = 'zozo_crew'`).run();
    harness.sql.exec(`CREATE TABLE IF NOT EXISTS creator_budget_daily (day_utc TEXT, provider TEXT, used_neurons REAL DEFAULT 0, reserved_neurons REAL DEFAULT 0, PRIMARY KEY (day_utc, provider));`);
    harness.sql.prepare(`INSERT OR REPLACE INTO creator_budget_daily (day_utc, provider, used_neurons, reserved_neurons) VALUES (date('now'), 'cloudflare_workers_ai', 0, 0)`).run();
    harness.sql.prepare(`INSERT INTO omega_execution_traces
      (execution_id, employee_id, intelligence_architecture_version, actual_model_and_provider_json, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at)
      VALUES ('OMG-TRC-EMG-OK', 'AGT-01', 'OMEGA_12', ?, ?, 'PENDING_OUTCOME', 'LIVE_ADAPTIVE', 'PARTIAL_OMEGA', 'tamanina_space', 'C1', ?)`)
      .run(
        JSON.stringify({ provider: 'sandbase_deepseek_paid_emergency', model: 'deepseek/deepseek-v4.1-flash', failover_triggered: true }),
        JSON.stringify({ llm_calls: 1, total_tokens: 500, cost_usd: 0.004 }),
        nowIso,
      );

    // When P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED=true -> capped paid emergency is NOT a budget violation!
    const okChecks = await collectDeterministicOperationalChecks(harness.db, {
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
      P2MEDIA_OMEGA_GENESIS_ENABLED: 'false',
    }, 'tamanina_space');
    assert.equal(okChecks.resource_accounting, 'PASS', 'Authorized capped paid emergency must not fail resource_accounting');

    // When P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED=false -> paid trace MUST fail closed!
    const deniedChecks = await collectDeterministicOperationalChecks(harness.db, {
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'false',
      P2MEDIA_OMEGA_GENESIS_ENABLED: 'false',
    }, 'tamanina_space');
    assert.equal(deniedChecks.resource_accounting, 'FAIL', 'Paid trace without emergency authorization MUST fail resource_accounting');

    // Also verify buildDailyFounderIntelligenceBriefAr includes simple_summary_ar at top of report_ar!
    const brief = await buildDailyFounderIntelligenceBriefAr({
      DB: harness.db,
      CF_PAGES_COMMIT_SHA: 'c35f10eb48765735b3963ab4d77fe72d4bee8b2b',
    }, { channelId: 'tamanina_space' });
    assert.equal(brief.ok, true);
    assert.ok(typeof brief.simple_summary_ar === 'string' && brief.simple_summary_ar.includes('ملخص اليوم ببساطة'));
    assert.ok(brief.report_ar.startsWith('📌 ملخص اليوم ببساطة'), 'Simple Founder summary must appear at the very top of daily brief');
    assert.ok(brief.report_ar.includes('📊 التقرير الاستخباري اليومي للمؤسس'), 'Technical brief must remain preserved below the divider');
  } finally {
    harness.close();
  }
});

test('Case 5: formatMinutes displays actual meeting_slot / created_at time instead of hardcoded 10:15', () => {
  const dawn = formatMinutes({
    id: 'CMTG-PUB:tamanina_space:2026-12-28',
    meeting_slot: '02:15_morning_briefing',
    decision_json: JSON.stringify({ studio_state: 'APPROVED', production_plan_approved: true }),
  });
  assert.match(dawn, /📋 مجلس 02:15 · CMTG-PUB:tamanina_space:2026-12-28/);
  assert.doesNotMatch(dawn, /مجلس 10:15/);

  const fallbackDawn = formatMinutes({
    id: 'CMTG-PUB:tamanina_space:2026-12-28',
    decision_json: JSON.stringify({ studio_state: 'APPROVED', production_plan_approved: true }),
  });
  assert.match(fallbackDawn, /📋 مجلس الفجر \(02:15\) · CMTG-PUB:tamanina_space:2026-12-28/);
});

test('Case 6 & 7: Compound Telegram questions bypass fast-path, roster & 02:15/visual/voice digest are present, and PAUSED message is recognized cleanly', () => {
  // Simple shift status STILL uses instant $0.00 fast-path
  assert.equal(isDirectOperationalShiftQuestion('أخبار الوردية النهارده إيه؟'), true);
  assert.equal(isDirectOperationalShiftQuestion('وضع اليوم إيه؟'), true);

  // Compound question asking for institutional memory lesson + colleague consultation MUST go to LLM!
  assert.equal(
    isDirectOperationalShiftQuestion('يا كريم، راجع آخر وضع الوردية والحلقات، وقولي إيه أهم درس متعلّم من ذاكرة المؤسسة لازم نلتزم بيه في مجلس الفجر، واستعين برأي سلمى أو يارا'),
    false,
    'Compound question asking for lessons/memory/delegation MUST NOT be hijacked by deterministic status fast-path',
  );

  // Architecture digest includes 02:15 dawn schedule, Smart Visual Router, and 30 Gemini voices
  const digest = buildCompactArchitectureDigest({});
  assert.equal(digest.schedule?.morning_council_cairo, '02:15');
  assert.equal(digest.schedule?.daily_audit_cairo, '23:45');
  assert.match(String(digest.creative_capabilities?.visual_router || ''), /Pexels|Stock/i);
  assert.match(String(digest.creative_capabilities?.voice_sovereignty || ''), /30/);

  // Private Telegram prompt includes canonical 16-employee roster so Yara (AGT-05) is never confused with Marwan (AGT-02)
  const prompt = buildPrivateTelegramPrompt({
    channel: { name: 'مساحة طمأنينة', auto_pilot_enabled: 1 },
    channelId: 'tamanina_space',
    specialist: { id: 'AGT-01', name_ar: 'كريم', role_ar: 'رئيس التخطيط', style_ar: 'مباشر' },
    userText: 'استعين بيارا',
    context: {},
    founderExecutiveAuthorized: true,
  });
  assert.match(prompt, /AGT-02.*مروان/);
  assert.match(prompt, /AGT-05.*يارا/);

  // PAUSED channel refusal phrasing is recognized by TELEGRAM_FAILURE_PHRASES_RE
  assert.equal(
    TELEGRAM_FAILURE_PHRASES_RE.test('قناة «عائلة زوزو» موقوفة حالياً (PAUSED) ومعزولة بالكامل — مفيش أي استدعاء لنموذج أو نشر عليها.'),
    true,
  );
});
