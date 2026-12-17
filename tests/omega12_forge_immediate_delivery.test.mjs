import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { CANONICAL_AGENT_BY_ID } from '../functions/_creator-core.js';
import {
  advanceForgeProposalStage,
  buildForgeGate1TelegramMessage,
  createForgeProposal,
  deliverForgeProposalToFounderImmediately,
  drainQueuedForgeProposalsToGate1,
  ensureForgeTables,
  proposeAndDeliverForgeInvention,
} from '../functions/_omega-forge-core.js';
import { executeAuthorizedExecutiveTool } from '../functions/_omega-executive-tools.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(stmt.sql); } catch (_) {}
  }
  return {
    raw,
    prepare(sql) {
      return {
        _params: [],
        bind(...params) {
          this._params = params.map((p) => (p === undefined ? null : p));
          return this;
        },
        async first() { return raw.prepare(sql).get(...this._params) || null; },
        async all() { return { success: true, results: raw.prepare(sql).all(...this._params) }; },
        async run() {
          const info = raw.prepare(sql).run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
  };
}

function makeTgEnv(db) {
  return {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CREATOR_TELEGRAM_BOT_TOKEN: '123456:TEST_TOKEN',
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
  };
}

test('EC-1 & EC-2: Simultaneous proposals across employees + multiple distinct proposals from the SAME employee are ALL delivered immediately (zero daily cap)', async () => {
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const env = makeTgEnv(db);

  let msgSeq = 5000;
  const sentMessages = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    msgSeq += 1;
    sentMessages.push({ message_id: msgSeq, text: body.text, reply_markup: body.reply_markup });
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: msgSeq } }) };
  };

  // Simultaneous proposals from 4 different employees
  const simultaneous = await Promise.all([
    proposeAndDeliverForgeInvention(db, env, { proposerEmployeeId: 'AGT-02', lab: 'competitive', titleAr: 'رادار تغير خوارزمية الشورتس', problemOrOpportunityAr: 'انخفاض الوصول في الخلاصة', expectedBenefitAr: 'رفع المشاهدات', targetToolId: 'forge.competitive.algo_radar' }, { fetchImpl: mockFetch }),
    proposeAndDeliverForgeInvention(db, env, { proposerEmployeeId: 'AGT-05', lab: 'cinema', titleAr: 'محرك تباين تلقائي للغلاف العربي', problemOrOpportunityAr: 'تباين غير متسق', expectedBenefitAr: 'رفع النقر CTR', targetToolId: 'forge.cinema.contrast_auto' }, { fetchImpl: mockFetch }),
    proposeAndDeliverForgeInvention(db, env, { proposerEmployeeId: 'AGT-11', lab: 'intelligence', titleAr: 'فاحص جودة الصوت والآية قبل الرندر', problemOrOpportunityAr: 'اكتشاف مبكر للأخطاء', expectedBenefitAr: 'توفير وقت الرندر', targetToolId: 'forge.intelligence.pre_render_check' }, { fetchImpl: mockFetch }),
    proposeAndDeliverForgeInvention(db, env, { proposerEmployeeId: 'AGT-16', lab: 'intelligence', titleAr: 'محلل الهوك النفسي لأول ثانيتين', problemOrOpportunityAr: 'تسرب المشاهدين المبكر', expectedBenefitAr: 'رفع الاحتفاظ', targetToolId: 'forge.intelligence.psych_hook' }, { fetchImpl: mockFetch }),
  ]);

  assert.equal(simultaneous.every((r) => r.ok && r.delivery.delivered), true);
  assert.equal(sentMessages.length, 4);

  // 3 more distinct proposals from the SAME employee (AGT-11) right away -> zero daily limit!
  for (let i = 1; i <= 3; i++) {
    const res = await proposeAndDeliverForgeInvention(db, env, {
      proposerEmployeeId: 'AGT-11',
      lab: 'intelligence',
      titleAr: `أداة جودة مستقلة رقم ${i} من ليلى`,
      problemOrOpportunityAr: `مشكلة مميزة رقم ${i}`,
      expectedBenefitAr: `فائدة ملموسة رقم ${i}`,
      targetToolId: `forge.intelligence.laila_tool_${i}`,
    }, { fetchImpl: mockFetch });
    assert.equal(res.ok, true);
    assert.equal(res.delivery.delivered, true);
    // Gate 1 governance preserved: immediate notification NEVER authorizes ISOLATED_DEV or PRODUCTION
    assert.equal(res.stage, 'GATE1_IDEA_PENDING');
  }
  assert.equal(sentMessages.length, 7);
});

test('EC-3: Duplicate proposals and repeated delivery calls are strictly deduplicated (zero duplicate Telegram sends)', async () => {
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const env = makeTgEnv(db);

  let sendCount = 0;
  const mockFetch = async () => {
    sendCount += 1;
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 6000 + sendCount } }) };
  };

  const first = await proposeAndDeliverForgeInvention(db, env, {
    proposerEmployeeId: 'AGT-11',
    lab: 'intelligence',
    titleAr: 'محلل البقاء للمشاهدة للشورتس',
    problemOrOpportunityAr: 'stayed_to_watch_pct فارغ',
    expectedBenefitAr: 'قياس حقيقي لبقاء المشاهد',
    targetToolId: 'forge.intelligence.stw_analyzer',
  }, { fetchImpl: mockFetch });
  assert.equal(first.ok, true);
  assert.equal(first.deduplicated, false);
  assert.equal(first.delivery.delivered, true);
  assert.equal(sendCount, 1);

  // Exact duplicate proposal submitted again -> deduplicated, zero extra Telegram send!
  const dup = await proposeAndDeliverForgeInvention(db, env, {
    proposerEmployeeId: 'AGT-03',
    lab: 'intelligence',
    titleAr: 'محلل البقاء للمشاهدة للشورتس',
    problemOrOpportunityAr: 'نفس الفكرة مكررة',
    expectedBenefitAr: 'نفس الفائدة',
    targetToolId: 'forge.intelligence.stw_analyzer',
  }, { fetchImpl: mockFetch });
  assert.equal(dup.ok, true);
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.proposal_id, first.proposal_id);
  assert.equal(sendCount, 1);

  // Direct re-delivery on already-notified proposal_id -> deduplicated!
  const redlv = await deliverForgeProposalToFounderImmediately(db, env, first.proposal_id, { fetchImpl: mockFetch });
  assert.equal(redlv.ok, true);
  assert.equal(redlv.deduplicated, true);
  assert.equal(redlv.status, 'ALREADY_DELIVERED_DEDUPLICATED');
  assert.equal(sendCount, 1);
});

test('EC-4 & EC-5: Interrupted delivery, worker restart recovery, and Telegram HTTP 429 retry_after are handled durably without blocking employee operations', async () => {
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const env = makeTgEnv(db);
  const t0 = Date.parse('2026-12-17T16:10:00.000Z');

  // 1) Network interruption during initial propose -> does NOT throw or block employee; persists retry state
  const failingFetch = async () => { throw new Error('ECONNRESET'); };
  const interrupted = await proposeAndDeliverForgeInvention(db, env, {
    proposerEmployeeId: 'AGT-09',
    lab: 'intelligence',
    titleAr: 'مراقب انقطاع الشبكة السحابي',
    problemOrOpportunityAr: 'انقطاع مؤقت في الاتصال',
    expectedBenefitAr: 'ضمان تسليم الإشعارات بعد الاستعادة',
    targetToolId: 'forge.intelligence.net_guard',
  }, { fetchImpl: failingFetch, nowMs: t0 });

  assert.equal(interrupted.ok, true);
  assert.equal(interrupted.delivery.delivered, false);
  assert.equal(interrupted.delivery.retry_scheduled, true);
  assert.equal(interrupted.delivery.status, 'DELIVERY_FAILED_RETRY_SCHEDULED');

  // Proposal MUST stay unnotified (`founder_notified_at IS NULL`) so worker restart recovers it!
  const rowAfterFail = await db.prepare('SELECT stage, founder_notified_at FROM omega_forge_proposals WHERE id = ?').bind(interrupted.proposal_id).first();
  assert.equal(rowAfterFail.stage, 'GATE1_IDEA_PENDING');
  assert.equal(rowAfterFail.founder_notified_at, null);

  // 2) Simulate Telegram HTTP 429 with retry_after=15s on worker restart retry
  let calls = 0;
  const rateLimitThenOkFetch = async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        json: async () => ({ ok: false, error_code: 429, description: 'Too Many Requests: retry after 15', parameters: { retry_after: 15 } }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 7777 } }) };
  };

  const t1 = t0 + 30 * 1000; // after first backoff
  const hit429 = await drainQueuedForgeProposalsToGate1(db, env, { fetchImpl: rateLimitThenOkFetch, nowMs: t1 });
  assert.equal(hit429.ok, true);
  assert.equal(hit429.delivered_count, 0);
  assert.equal(hit429.rate_limited, true);
  assert.equal(hit429.status, 'TELEGRAM_RATE_LIMITED_RETRY_SCHEDULED');
  assert.equal(calls, 1);

  // Retry BEFORE retry_after (only 5s later) -> MUST respect external Telegram retry_after (0 network calls!)
  const tooEarly = await drainQueuedForgeProposalsToGate1(db, env, { fetchImpl: rateLimitThenOkFetch, nowMs: t1 + 5000 });
  assert.equal(tooEarly.delivered_count, 0);
  assert.equal(calls, 1);

  // Retry AFTER retry_after (16s later) -> succeeds cleanly and stamps founder_notified_at!
  const recovered = await drainQueuedForgeProposalsToGate1(db, env, { fetchImpl: rateLimitThenOkFetch, nowMs: t1 + 16000 });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.delivered_count, 1);
  assert.equal(recovered.telegram_message_id, 7777);
  assert.equal(calls, 2);

  const rowAfterOk = await db.prepare('SELECT founder_notified_at FROM omega_forge_proposals WHERE id = ?').bind(interrupted.proposal_id).first();
  assert.ok(rowAfterOk.founder_notified_at);

  // Also test stale crashed worker IN_PROGRESS reclaim (> 2m old)
  const crashedProp = await createForgeProposal(db, { lab: 'intelligence', titleAr: 'مقترح بعد توقف مفاجئ للعامل', summaryAr: 'اختبار استعادة عامل متوقف', proposerEmployeeId: 'AGT-13' });
  await advanceForgeProposalStage(db, crashedProp.proposal_id, 'RESEARCH');
  await advanceForgeProposalStage(db, crashedProp.proposal_id, 'BRAINSTORMING');
  await advanceForgeProposalStage(db, crashedProp.proposal_id, 'CRITICISM');
  await advanceForgeProposalStage(db, crashedProp.proposal_id, 'PROPOSAL');
  await advanceForgeProposalStage(db, crashedProp.proposal_id, 'GATE1_IDEA_PENDING');
  const staleIso = new Date(t1 - 5 * 60 * 1000).toISOString();
  await db.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'forge_gate1_notification', 'tamanina_space', 'CRASH', 'IN_PROGRESS', '{}', ?, ?)`
  ).bind(`forge-g1-notify:${crashedProp.proposal_id}`, staleIso, staleIso).run();

  const reclaimed = await drainQueuedForgeProposalsToGate1(db, env, {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 7788 } }) }),
    nowMs: t1 + 20000,
  });
  assert.equal(reclaimed.delivered_count, 1);
  assert.equal(reclaimed.telegram_message_id, 7788);
});

test('EC-6 & EC-7: Pending historical proposals (like FRG-PRP-8F796A3A) drain all at once, test fixtures skipped, and midnight proposals deliver cleanly across UTC/Cairo boundary', async () => {
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const env = makeTgEnv(db);

  // Seed 2 legitimate historical pending proposals (including FRG-PRP-8F796A3A exact ID) + 1 synthetic test fixture
  await db.prepare(
    `INSERT INTO omega_forge_proposals (id, channel_id, lab, title_ar, summary_ar, proposer_employee_id, stage, target_tool_id, founder_notified_at, metadata_json, created_at, updated_at)
     VALUES ('FRG-PRP-8F796A3A', 'tamanina_space', 'intelligence', 'محلل البقاء للمشاهدة للشورتس', 'stayed_to_watch_pct فارغ في كل العينة', 'AGT-11', 'PROPOSAL', 'forge.intelligence.shorts_stayed_to_watch_analyzer', NULL, '{}', '2026-12-17T03:22:31', '2026-12-17T03:22:35')`
  ).run();
  await db.prepare(
    `INSERT INTO omega_forge_proposals (id, channel_id, lab, title_ar, summary_ar, proposer_employee_id, stage, target_tool_id, founder_notified_at, metadata_json, created_at, updated_at)
     VALUES ('FRG-PRP-HIST0002', 'tamanina_space', 'competitive', 'محلل تعليقات الجمهور العربي', 'رصد الأسئلة المتكررة من الجمهور', 'AGT-03', 'PROPOSAL', 'forge.competitive.comment_analyzer', NULL, '{}', '2026-12-17T04:00:00', '2026-12-17T04:00:00')`
  ).run();
  await db.prepare(
    `INSERT INTO omega_forge_proposals (id, channel_id, lab, title_ar, summary_ar, proposer_employee_id, stage, target_tool_id, founder_notified_at, metadata_json, created_at, updated_at)
     VALUES ('FRG-PRP-TESTFIX1', 'tamanina_space', 'cinema', 'اختبار حي لبوابة 1 — Cinema Lab v2', 'اختبار', 'AGT-15', 'GATE1_IDEA_PENDING', 'forge.directors.cinematic_arabic_director', NULL, '{}', '2026-12-16T16:30:53', '2026-12-16T16:30:53')`
  ).run();

  let seq = 8000;
  const mockFetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: ++seq } }) });
  const drained = await drainQueuedForgeProposalsToGate1(db, env, { fetchImpl: mockFetch });
  assert.equal(drained.ok, true);
  assert.equal(drained.delivered_count, 2);
  assert.deepEqual(drained.promoted_proposal_ids, ['FRG-PRP-8F796A3A', 'FRG-PRP-HIST0002']);

  // Midnight boundary (23:59:59 UTC and 00:00:01 UTC) -> both deliver immediately with zero date-bucket collision
  const preMidnight = await proposeAndDeliverForgeInvention(db, env, {
    proposerEmployeeId: 'AGT-04',
    lab: 'cinema',
    titleAr: 'قالب خط عربي قبل منتصف الليل',
    problemOrOpportunityAr: 'تحسين قراءة الخط في الشاشات الصغيرة',
    expectedBenefitAr: 'زيادة الإكمال',
    targetToolId: 'forge.cinema.midnight_pre',
  }, { fetchImpl: mockFetch, nowMs: Date.parse('2026-12-17T23:59:59.000Z') });

  const postMidnight = await proposeAndDeliverForgeInvention(db, env, {
    proposerEmployeeId: 'AGT-04',
    lab: 'cinema',
    titleAr: 'تأثير إضاءة هادئة بعد منتصف الليل',
    problemOrOpportunityAr: 'توحيد الإضاءة الليلية',
    expectedBenefitAr: 'تحسين الهوية البصرية',
    targetToolId: 'forge.cinema.midnight_post',
  }, { fetchImpl: mockFetch, nowMs: Date.parse('2026-12-18T00:00:01.000Z') });

  assert.equal(preMidnight.delivery.delivered, true);
  assert.equal(postMidnight.delivery.delivered, true);
  assert.notEqual(preMidnight.proposal_id, postMidnight.proposal_id);
});

test('EC-8: All 8 required proposal fields render cleanly in Gate 1 Telegram card and all 16 employees can propose via propose_forge_invention tool', async () => {
  const card = buildForgeGate1TelegramMessage({
    id: 'FRG-PRP-8F796A3A',
    lab: 'intelligence',
    proposer_employee_id: 'AGT-11',
    title_ar: 'محلل البقاء للمشاهدة للشورتس',
    summary_ar: 'حقل stayed_to_watch_pct فارغ في 100% من العينة.',
    metadata: {
      problem_or_opportunity_ar: 'عماء قياس نسبة البقاء للمشاهدة في الشورتس',
      business_impact_ar: 'رفع متوسط الاحتفاظ من 40% نحو 50%+',
      technical_feasibility_ar: 'وحدة معزولة داخل forge/ تستخدم OAuth readonly الحالي',
      required_resources_ar: 'YouTube Analytics API readonly فقط',
      risks_and_limitations_ar: 'تأخر بيانات يوتيوب 24-48 ساعة؛ لا تنفيذ قبل بوابة 1 وبوابة 2',
      pricing_tier: 'free',
      estimated_cost_usd_monthly: 0,
    },
  });
  assert.equal(card.parse_mode, 'HTML');
  assert.match(card.text, /المقترح من:.*AGT-11/);
  assert.match(card.text, /المشكلة \/ الفرصة:/);
  assert.match(card.text, /الأداة \/ التحديث:/);
  assert.match(card.text, /فايدتها للبيزنس والقناة:/);
  assert.match(card.text, /الجدوى الفنية:/);
  assert.match(card.text, /الأمان والتكلفة:.*\$0\.00/);
  assert.match(card.text, /المخاطر والحدود:/);
  assert.equal(card.reply_markup.inline_keyboard[0][0].callback_data, 'forge:g1:approve:FRG-PRP-8F796A3A');
  assert.equal(card.reply_markup.inline_keyboard[0][1].callback_data, 'forge:g1:reject:FRG-PRP-8F796A3A');

  // Verify ALL 16 canonical employees (AGT-01..AGT-16) can invoke propose_forge_invention cleanly
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const env = makeTgEnv(db);
  const all16 = Object.keys(CANONICAL_AGENT_BY_ID);
  assert.equal(all16.length, 16);

  const origFetch = globalThis.fetch;
  let seq = 9000;
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: ++seq } }) });
  try {
    for (const empId of all16) {
      const res = await executeAuthorizedExecutiveTool(db, env, {
        toolName: 'propose_forge_invention',
        args: {
          lab: 'intelligence',
          title_ar: `مقترح تحسين مستقل من ${empId}`,
          problem_or_opportunity_ar: `فرصة تشغيلية رصدها ${empId}`,
          expected_benefit_ar: 'رفع جودة وأداء القناة',
          technical_feasibility_ar: 'قابل للتنفيذ المعزول داخل forge/',
          required_resources_ar: 'موارد مجانية حالية ($0.00)',
          risks_and_limitations_ar: 'بانتظار اعتماد بوابة 1 وبوابة 2',
          target_tool_id: `forge.intelligence.emp_${empId.toLowerCase()}`,
        },
        channelId: 'tamanina_space',
        employeeId: empId,
        founderAuthorized: true,
      });
      assert.equal(res.ok, true, `${empId} failed: ${JSON.stringify(res)}`);
      assert.equal(res.data.stage, 'GATE1_IDEA_PENDING');
      assert.ok(res.data.telegram_message_id >= 9001);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
  assert.equal(seq, 9016);
});
