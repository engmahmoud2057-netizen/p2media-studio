import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  advanceForgeProposalStage,
  buildForgeGate1TelegramMessage,
  buildForgeGate2TelegramMessage,
  createForgeProposal,
  ensureForgeTables,
  processForgeTelegramGateAction,
} from '../functions/_omega-forge-core.js';
import {
  buildFounderStudioConfirmationCard,
  prepareFounderStudioConfirmation,
  processFounderStudioCallbackAction,
} from '../functions/_omega-telegram-studio-control.js';
import { buildStructuredCouncilTransparencyReportAr } from '../functions/_omega-public-workday.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import { ensureOmegaPhase3Tables } from '../functions/_omega-creative-evolution.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { onRequestPost as telegramPost } from '../functions/api/telegram.js';

const FORBIDDEN_DEV_JARGON = [
  'Commit SHA',
  'js_tests=1+arch',
  'py_tests',
  'env_budget',
  'response_id',
  'CANARY',
  'ISOLATED_DEV',
  'PENDING_INDEPENDENT_EVAL',
  'HTTP 204',
];

function assertCleanBusinessArabicTelegramText(text, label) {
  assert.ok(typeof text === 'string' && text.length > 0, `${label}: text must be non-empty`);
  for (const term of FORBIDDEN_DEV_JARGON) {
    assert.ok(!text.includes(term), `${label}: forbidden dev jargon "${term}" leaked in:\n${text}`);
  }
  assert.ok(!text.includes('*'), `${label}: raw Markdown asterisk "*" leaked in:\n${text}`);
  assert.ok(!text.includes('`'), `${label}: raw Markdown backtick "\`" leaked in:\n${text}`);
}

function makeMemoryD1() {
  const raw = new DatabaseSync(':memory:');
  const normalize = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(normalize);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('Business Arabic Gate 1 & Gate 2 cards follow exact 3-line CEO layout, zero dev jargon, zero broken Markdown, and preserve inline buttons + SHA binding', () => {
  const sha = '9a06ad234f5042b67f5ceede4b984a207f01290a';

  const g1 = buildForgeGate1TelegramMessage({
    id: 'FRG-PRP-1389DC13',
    lab: 'intelligence',
    proposer_employee_id: 'AGT-11',
    title_ar: 'حارس الحصص والأقفال التلقائي *مهم* `code`',
    summary_ar: 'يمنع توقف القناة وتراكم الأقفال العالقة تلقائياً. Commit SHA js_tests=1+arch env_budget HTTP 204',
  });
  assert.equal(g1.parse_mode, 'HTML');
  assertCleanBusinessArabicTelegramText(g1.text, 'Gate 1');
  assert.match(g1.text, /الأداة \/ التحديث:/);
  assert.match(g1.text, /فايدتها للبيزنس والقناة:/);
  assert.match(g1.text, /الأمان والتكلفة:/);
  assert.match(g1.text, /\$0\.00/);
  assert.match(g1.text, /مرجع: FRG-PRP-1389DC13$/);
  assert.equal(g1.reply_markup.inline_keyboard[0][0].text, '✅ اعتماد البناء');
  assert.equal(g1.reply_markup.inline_keyboard[0][0].callback_data, 'forge:g1:approve:FRG-PRP-1389DC13');
  assert.equal(g1.reply_markup.inline_keyboard[0][1].text, '❌ رفض');
  assert.equal(g1.reply_markup.inline_keyboard[0][1].callback_data, 'forge:g1:reject:FRG-PRP-1389DC13');

  const g2 = buildForgeGate2TelegramMessage(
    {
      id: 'FRG-PRP-1389DC13',
      lab: 'intelligence',
      title_ar: 'حارس الحصص والأقفال التلقائي',
      summary_ar: 'يمنع توقف النشر اليومي بسبب الحصص أو الأقفال المعلّقة دون أي تدخل يدوي.',
    },
    {
      prNumber: 16,
      commitSha: sha,
      ciStatus: 'GREEN',
      visionScore: null,
      reviewerAgentId: 'AGT-14',
      reviewVerdict: 'PASS',
      testProofSummary: 'js_tests=1+arch PASS, py_tests=2 PASS, env_budget PASS',
    },
  );
  assert.equal(g2.parse_mode, 'HTML');
  assertCleanBusinessArabicTelegramText(g2.text, 'Gate 2 GREEN');
  assert.match(g2.text, /الأداة \/ التحديث:/);
  assert.match(g2.text, /فايدتها للبيزنس والقناة:/);
  assert.match(g2.text, /الأمان والتكلفة:.*فحص ناجح وآمن • التكلفة \$0\.00 • تراجع تلقائي عند أي خطأ/);
  assert.match(g2.text, /مرجع: FRG-PRP-1389DC13 • 9a06ad23$/);
  assert.equal(g2.reply_markup.inline_keyboard[0][0].text, '✅ اعتماد الدمج');
  assert.equal(g2.reply_markup.inline_keyboard[0][0].callback_data, `forge:g2:approve:FRG-PRP-1389DC13:16:${sha.slice(0, 12)}`);
  assert.equal(g2.reply_markup.inline_keyboard[1][0].text, '🔄 تعديل');
  assert.equal(g2.reply_markup.inline_keyboard[1][1].text, '❌ رفض');

  // Gate 2 RED fails closed in copy too (never claims "فحص ناجح وآمن")
  const g2Red = buildForgeGate2TelegramMessage(
    { id: 'FRG-PRP-RED1', title_ar: 'تحديث تجريبي' },
    { prNumber: 17, commitSha: sha, ciStatus: 'RED' },
  );
  assertCleanBusinessArabicTelegramText(g2Red.text, 'Gate 2 RED');
  assert.ok(!g2Red.text.includes('فحص ناجح وآمن'));
  assert.match(g2Red.text, /التفعيل موقوف تلقائياً/);
});

test('Business Arabic Gate 1/2 callback receipts and Studio cards/receipts send HTML with zero dev jargon and zero raw Markdown', async () => {
  const db = makeMemoryD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET kill_switch_active = 0 WHERE id = 'global';
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, tiktok_publish_id, created_at, updated_at)
    VALUES ('EP-6788B6FC', 'tamanina_space', 'short', 'لماذا يرهقك التعلّق بالبشر؟', 'هوك', 'وصف', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', '', '2026-12-16T10:43:46', '2026-12-16T10:43:46');
  `);

  const env = {
    DB: db,
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    CREATOR_TELEGRAM_BOT_TOKEN: '12345:AAtestToken_123',
    CREATOR_TELEGRAM_WEBHOOK_SECRET: 'sec-biz',
    GITHUB_DISPATCH_TOKEN: 'gh-pat',
    GITHUB_REPOSITORY: 'engmahmoud2057-netizen/p2media-studio',
  };

  // Gate 1 -> Gate 2 callback receipts via telegramPost
  const prp = await createForgeProposal(db, {
    channelId: 'tamanina_space',
    lab: 'cinema',
    titleAr: 'تحسين توازن الإضاءة',
    summaryAr: 'يرفع وضوح المشاهد الهادئة ونسبة إكمال الشورتس.',
    proposerEmployeeId: 'AGT-15',
  });
  for (const st of ['RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL', 'GATE1_IDEA_PENDING']) {
    await advanceForgeProposalStage(db, prp.proposal_id, st);
  }

  const tgSent = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const body = init?.body ? JSON.parse(init.body) : null;
    if (u.includes('/sendMessage')) tgSent.push(body);
    if (u.includes('/dispatches')) return new Response(null, { status: 204 });
    if (u.includes('/check-runs')) return Response.json({ check_runs: [{ name: 'controls', status: 'completed', conclusion: 'success' }] });
    if (u.includes('/merge')) return Response.json({ merged: true, sha: 'abcdef1234567890' });
    return Response.json({ ok: true, result: { message_id: 1050 } });
  };
  try {
    const g1Resp = await telegramPost({
      request: new Request('https://p2media-studio.pages.dev/api/telegram', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'sec-biz' },
        body: JSON.stringify({
          callback_query: { id: 'cb-biz-g1', from: { id: 6065493331 }, message: { message_id: 901, chat: { id: 6065493331 } }, data: `forge:g1:approve:${prp.proposal_id}` },
        }),
      }),
      env,
    });
    assert.equal(g1Resp.status, 200);
    assert.equal(tgSent[0].parse_mode, 'HTML');
    assertCleanBusinessArabicTelegramText(tgSent[0].text, 'Gate 1 Callback Receipt');

    // Studio confirmation card & callback receipt
    const prep = await prepareFounderStudioConfirmation(db, env, {
      channelId: 'tamanina_space',
      episodeId: 'EP-6788B6FC',
      actionType: 'dispatch_studio_render',
      publishYoutube: false,
      sendTelegram: false,
    });
    assert.equal(prep.card.parse_mode, 'HTML');
    assertCleanBusinessArabicTelegramText(prep.card.text, 'Studio Confirmation Card');
    assert.ok(!prep.card.text.includes('youtube_video_id'));
    assert.ok(!prep.card.text.includes('publish_youtube='));

    const stResp = await telegramPost({
      request: new Request('https://p2media-studio.pages.dev/api/telegram', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'sec-biz' },
        body: JSON.stringify({
          callback_query: { id: 'cb-biz-st', from: { id: 6065493331 }, message: { message_id: 902, chat: { id: 6065493331 } }, data: `stact:ok:${prep.action_id}` },
        }),
      }),
      env,
    });
    assert.equal(stResp.status, 200);
    const stMsg = tgSent[tgSent.length - 1];
    assert.equal(stMsg.parse_mode, 'HTML');
    assertCleanBusinessArabicTelegramText(stMsg.text, 'Studio Callback Receipt');
    assert.ok(!stMsg.text.includes('creator_os_studio.yml'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Business Arabic Council transparency report and Python founder notifications contain zero forbidden dev jargon or raw Markdown', async () => {
  const db = makeMemoryD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);
  await ensureOmegaPhase3Tables(db);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    await db.prepare(stmt.sql || stmt).run().catch(() => {});
  }

  const report = await buildStructuredCouncilTransparencyReportAr(db, {}, {
    channelId: 'tamanina_space',
    workdayId: 'WD-BIZ-20261217',
    workdayDate: '2026-12-17',
    commitSha: '9a06ad234f5042b6',
    record: {
      agenda: [{ topic_ar: 'كيف يهدأ قلبك قبل النوم؟' }],
      history: [
        { job: { task_id: 'OMG-TSK-1', owner_role_id: 'AGT-16' }, artifact: { employee_id: 'AGT-16', text_ar: 'تحليل *واضح* للقلق المسائي.', receipt: { response_id: 'r-16' } } },
      ],
    },
    sovereignDecision: {
      decision_id: 'OMG-DYN-BIZ1',
      episode_count: 1,
      publish_action: 'PUBLISH_ELIGIBLE',
      creative_direction_ar: 'مشاهد طبيعة هادئة وتايبوجرافي عربي نظيف',
      production_tasks_created: [{ task_id: 'OMG-TSK-PROD-BIZ1' }],
    },
  });
  assertCleanBusinessArabicTelegramText(report, 'Council Transparency Report');
  assert.ok(!report.includes('yt_shorts_intelligence'));
  assert.ok(!report.includes('PUBLISH_ELIGIBLE'));
  assert.ok(report.includes('قناة طمأنينة'));

  // Verify Python founder Telegram templates in auto_builder_agent.py & hydrogen_patient_client.py
  const autoBuilderSrc = fs.readFileSync(path.resolve('forge/directors/auto_builder_agent.py'), 'utf8');
  const notifyBlock = autoBuilderSrc.slice(autoBuilderSrc.indexOf('"notify_founder_ar"'), autoBuilderSrc.indexOf('"notify_founder_ar"') + 400);
  assertCleanBusinessArabicTelegramText(notifyBlock, 'auto_builder_agent notify_founder_ar');

  const hydrogenSrc = fs.readFileSync(path.resolve('studio/hydrogen_patient_client.py'), 'utf8');
  const stage1Block = hydrogenSrc.slice(hydrogenSrc.indexOf('stage1_msg = ('), hydrogenSrc.indexOf('delivered = _send_telegram(stage1_msg'));
  assertCleanBusinessArabicTelegramText(stage1Block, 'hydrogen_patient_client stage1_msg');
});
