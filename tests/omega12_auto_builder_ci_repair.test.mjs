import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  buildForgeGate2TelegramMessage,
  dispatchForgeAutoBuilderWorkflow,
  ensureForgeTables,
  evaluateCommitCheckRunsStatus,
} from '../functions/_omega-forge-core.js';
import { onRequestPost as telegramOnRequestPost } from '../functions/api/telegram.js';

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { sql, DB };
}

test('Auto-Builder CI Evaluator enforces zero CI bypassing while preventing unrelated cron preview builds from masking GREEN controls', () => {
  // 1) Exact PR #16 d72972ecfdff scenario: controls never ran + Workers Builds failed -> MUST fail closed RED!
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'Workers Builds: p2media-cron', status: 'completed', conclusion: 'failure', app: { slug: 'cloudflare-workers-and-pages' } },
    { name: 'Workers Builds: p2media-cron-dispatcher', status: 'completed', conclusion: 'failure', app: { slug: 'cloudflare-workers-and-pages' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'RED');

  // 2) Real `controls` CI failed -> MUST be RED (zero CI bypass!)
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'controls', status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'RED');

  // 3) Cloudflare Pages failed even if controls passed -> MUST be RED!
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'controls', status: 'completed', conclusion: 'success', app: { slug: 'github-actions' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'failure', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'RED');

  // 4) `controls` still running -> PENDING (never prematurely GREEN!)
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'controls', status: 'in_progress', conclusion: null, app: { slug: 'github-actions' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'PENDING');

  // 5) Real `controls` passed + Cloudflare Pages passed + zero GitHub Actions failures -> GREEN!
  assert.equal(evaluateCommitCheckRunsStatus([
    { name: 'controls', status: 'completed', conclusion: 'success', app: { slug: 'github-actions' } },
    { name: 'Cloudflare Pages', status: 'completed', conclusion: 'success', app: { slug: 'cloudflare-workers-and-pages' } },
    { name: 'Workers Builds: p2media-cron', status: 'completed', conclusion: 'failure', app: { slug: 'cloudflare-workers-and-pages' } },
  ]), 'GREEN');
});

test('Telegram Gate 2 Revise button (`🔄 تعديل`) automatically dispatches omega12_auto_builder.yml in repair_mode=true', async () => {
  const { sql, DB } = makeD1();
  const prevFetch = globalThis.fetch;
  const dispatches = [];
  const telegramCalls = [];
  try {
    await ensureForgeTables(DB);
    const sha = 'd72972ecfdff874969fcd4c4e0302d8754a7872e';
    sql.prepare(`
      INSERT INTO omega_forge_proposals (
        id, channel_id, lab, proposer_employee_id, title_ar, summary_ar, stage, pr_number, pr_commit_sha, metadata_json, created_at, updated_at
      ) VALUES (?, 'tamanina_space', 'intelligence', 'AGT-11', 'حارس الحصص', 'ملخص', 'GATE2_MERGE_PENDING', 16, ?, '{}', '2026-12-16T18:00:00Z', '2026-12-16T18:00:00Z')
    `).run('FRG-PRP-1389DC13', sha);

    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (u.includes('/actions/workflows/omega12_auto_builder.yml/dispatches')) {
        dispatches.push(JSON.parse(String(init?.body || '{}')));
        return new Response(null, { status: 204 });
      }
      if (u.includes('api.telegram.org')) {
        telegramCalls.push({ url: u, body: JSON.parse(String(init?.body || '{}')) });
        return new Response(JSON.stringify({ ok: true, result: { message_id: 999 } }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    };

    const req = new Request('https://p2media-studio.pages.dev/api/telegram', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': 'test-secret',
      },
      body: JSON.stringify({
        callback_query: {
          id: 'cb-revise-16',
          from: { id: 555000111 },
          message: { message_id: 980, chat: { id: 555000111 } },
          data: `forge:g2:revise:FRG-PRP-1389DC13:16:${sha.slice(0, 12)}`,
        },
      }),
    });

    const resp = await telegramOnRequestPost({
      request: req,
      env: {
        DB,
        CREATOR_TELEGRAM_WEBHOOK_SECRET: 'test-secret',
        CREATOR_TELEGRAM_BOT_TOKEN: '12345:AAtestToken_123',
        CREATOR_TELEGRAM_CHAT_ID: '555000111',
        GITHUB_DISPATCH_TOKEN: 'gh-pat',
        GITHUB_REPOSITORY: 'engmahmoud2057-netizen/p2media-studio',
      },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.ok, true);
    assert.equal(data.verdict, 'REVISION_REQUESTED');
    assert.equal(data.auto_builder_dispatch.dispatched, true);
    assert.equal(dispatches.length, 1);
    assert.equal(dispatches[0].inputs.proposal_id, 'FRG-PRP-1389DC13');
    assert.equal(dispatches[0].inputs.repair_mode, 'true');
    assert.equal(dispatches[0].inputs.triggered_by, 'telegram_gate2_founder_revise');
    assert.ok(telegramCalls.some((c) => c.url.includes('answerCallbackQuery')));

    // Verify Gate 2 message clearly includes self-repair attempt line when repairAttempt > 0
    const g2 = buildForgeGate2TelegramMessage(
      { id: 'FRG-PRP-1389DC13', title_ar: 'حارس الحصص' },
      { prNumber: 16, commitSha: 'abcdef1234567890', ciStatus: 'GREEN', repairAttempt: 1 },
    );
    assert.match(g2.text, /الإصلاح الذاتي/);
    assert.match(g2.text, /1\/3/);

    // Direct helper check for CI-red auto-repair dispatch
    const direct = await dispatchForgeAutoBuilderWorkflow(
      { GITHUB_DISPATCH_TOKEN: 'gh-pat', GITHUB_REPOSITORY: 'engmahmoud2057-netizen/p2media-studio' },
      { proposalId: 'FRG-PRP-1389DC13', triggeredBy: 'ci_red_auto_repair', repairMode: true, failedRunId: '499999' },
    );
    assert.equal(direct.dispatched, true);
    assert.equal(dispatches[1].inputs.failed_run_id, '499999');
  } finally {
    globalThis.fetch = prevFetch;
    sql.close();
  }
});
