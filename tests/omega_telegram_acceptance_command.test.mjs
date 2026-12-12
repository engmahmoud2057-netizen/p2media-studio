import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { onRequestPost } from '../functions/api/telegram.js';

const base = {
  P2MEDIA_RUNTIME_ENV: 'production',
  CREATOR_TELEGRAM_WEBHOOK_SECRET: 'fixture-webhook',
  CREATOR_TELEGRAM_CHAT_ID: '123456789',
  CREATOR_TELEGRAM_BOT_TOKEN: '123456789:fictional_fixture_token_abcdefg',
  CF_PAGES_COMMIT_SHA: 'd0e25ac0dd551222b91567181ec0a1fc25197018',
};
const update = {
  update_id: 100,
  message: { date: 1, chat: { id: 123456789, type: 'private' }, from: { id: 123456789 }, text: '/omega_acceptance@P2mediabot' },
};
const officialReceipt = {
  ok: true,
  result: { message_id: 42, chat: { id: 123456789, type: 'private' } },
};
const request = (input, secret = base.CREATOR_TELEGRAM_WEBHOOK_SECRET) =>
  new Request('https://example.test/api/telegram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify(input),
  });

function newDb(t, { missingClaimReceipt = false } = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(`
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INT, kill_epoch INT, omega_enabled INT);
    INSERT INTO omega_control_state VALUES ('global', 0, 0, 1);
    CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, canary_validated INT, deployed_commit_sha TEXT, founder_approval_ref TEXT, p0_blockers_cleared INT, canary_channel_id TEXT, canary_episode_id TEXT);
    INSERT INTO omega_activation_state VALUES ('global','LIVE_ADAPTIVE',0,'old','approval-fixture',1,'tamanina_space','episode-fixture');
    CREATE TABLE omega_telegram_updates (update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INT, status TEXT, correlation_id TEXT, created_at TEXT);
    CREATE TABLE omega_execution_traces (channel_id TEXT, employee_id TEXT, provenance_class TEXT, actual_model_and_provider_json TEXT, resource_consumption_json TEXT);
  `);
  sql.exec(`
    CREATE TABLE omega_idempotency_keys (
      idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
      status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
    );
  `);
  const insertion = sql.prepare('INSERT INTO omega_execution_traces VALUES (?,?,?,?,?)');
  const receipt = JSON.stringify({ response_id: 'receipt-a', provider_returned: true, provider: 'gemini', model: 'fixture' });
  insertion.run('tamanina_space', 'AGT-01', 'NOT_EXECUTED', receipt, '{"llm_calls":1}');
  insertion.run('tamanina_space', 'AGT-01', 'NOT_EXECUTED', receipt, '{"llm_calls":1}');
  insertion.run('tamanina_space', 'AGT-02', 'SIMULATION', receipt, '{"llm_calls":1}');
  insertion.run('zozo_crew', 'AGT-02', 'LIVE_OMEGA', receipt, '{"llm_calls":1}');
  insertion.run('tamanina_space', 'AGT-02', 'LIVE_OMEGA', '{invalid', '{"llm_calls":1}');
  const queries = [];
  const db = {
    prepare(query) {
      queries.push(query);
      function bound(params) {
        return {
          async first() { return sql.prepare(query).get(...params); },
          async all() { return { success: true, results: sql.prepare(query).all(...params) }; },
          async run() {
            assert.match(query, /(?:INSERT OR IGNORE INTO omega_(?:telegram_updates|idempotency_keys)|UPDATE omega_idempotency_keys)/);
            const result = sql.prepare(query).run(...params);
            return missingClaimReceipt ? { success: true } : { success: true, meta: { changes: result.changes } };
          },
        };
      }
      return { ...bound([]), bind: (...params) => bound(params) };
    },
  };
  return { DB: db, queries, sql };
}

test('real webhook entry dispatches a read-only roster report once with canonical identity and scoped distinct receipts', async t => {
  const { DB, queries } = newDb(t);
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json(officialReceipt));
  const env = { ...base, DB };
  const res = await onRequestPost({ request: request(update), env });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, status: 'SENT_VERIFIED', message_id: 42 });
  assert.equal(send.mock.callCount(), 1);
  const [url, init] = send.mock.calls[0].arguments;
  assert.match(url, /^https:\/\/api\.telegram\.org\/bot[^/]+\/sendMessage$/);
  const payload = JSON.parse(init.body);
  assert.equal(payload.chat_id, base.CREATOR_TELEGRAM_CHAT_ID);
  assert.equal(init.redirect, undefined); // Match the existing production reply transport.
  assert.deepEqual(Object.keys(payload).sort(), ['chat_id', 'text']);
  assert.match(payload.text, new RegExp(base.CF_PAGES_COMMIT_SHA));
  assert.match(payload.text, /وضع التشغيل الفعلي: SHADOW/);
  assert.match(payload.text, /AGT-01.*: 1 إيصال/);
  assert.match(payload.text, /AGT-02.*: 0 إيصال/);
  for (const agent of CREATOR_AGENTS_10) assert.ok(payload.text.includes(`${agent.id} ${agent.name_ar} — ${agent.role_ar.split(' (')[0]}`));
  assert.match(payload.text, /لم يشغّل اختبار المحادثة/);
  assert.equal(queries.filter(q => !/^SELECT\b/.test(q.trim())).length, 1);
  const duplicate = await onRequestPost({ request: request(update), env });
  assert.equal((await duplicate.json()).duplicate, true);
  assert.equal(send.mock.callCount(), 1);
});

test('webhook report refuses unverified founder identity, forward, preview or unknown update claim', async t => {
  const { DB } = newDb(t, { missingClaimReceipt: true });
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json(officialReceipt));
  const env = { ...base, DB };
  const neg = [
    [request(update, 'wrong'), env, 401],
    [request(update), { ...env, P2MEDIA_RUNTIME_ENV: 'preview' }, 403],
    [request({ ...update, update_id: undefined }), env, 400],
    [request({ ...update, message: { ...update.message, from: { id: 1 } } }), env, 403],
    [request({ ...update, message: { ...update.message, forward_origin: {} } }), env, 403],
    [request({ ...update, message: { ...update.message, chat: { id: 123456789, type: 'supergroup' } } }), env, 403],
    [request(update), env, 503],
  ];
  for (const [req, fixture, status] of neg) assert.equal((await onRequestPost({ request: req, env: fixture })).status, status);
  assert.equal(send.mock.callCount(), 0);
});

test('webhook report records no successful send for an unverified Telegram receipt', async t => {
  const { DB } = newDb(t);
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true, result: { chat: { id: 123456789, type: 'private' } } }));
  const env = { ...base, DB };
  const result = await onRequestPost({ request: request(update), env });
  assert.equal(result.status, 502);
  assert.deepEqual(await result.json(), { ok: false, code: 'TELEGRAM_DELIVERY_UNVERIFIED', retry_safe: false });
  await onRequestPost({ request: request(update), env });
  assert.equal(send.mock.callCount(), 1);
});

test('quota command reads only official account history and delivers sanitized counts via the private bot', async t => {
  const { DB, queries } = newDb(t);
  const env = { ...base, DB, SANDBASE_API_KEY: 'fixture-provider-secret-not-reportable' };
  const cmd = { ...update, message: { ...update.message, text: '/omega_quota@P2mediabot' } };
  const send = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'api.telegram.org') return Response.json(officialReceipt);
    assert.equal(u.origin, 'https://api.sandbase.ai');
    assert.equal(u.pathname, '/v1/account/history');
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Authorization, 'Bearer ' + env.SANDBASE_API_KEY);
    assert.equal(init.body, undefined);
    assert.equal(u.searchParams.get('type'), 'llm');
    assert.equal(u.searchParams.get('time_basis'), 'created_at');
    assert.equal(u.searchParams.get('page_size'), '1');
    assert.match(u.searchParams.get('start_at'), /T00:00:00.000Z$/);
    const end = u.searchParams.get('end_at');
    assert.equal(end.slice(0, 10), u.searchParams.get('start_at').slice(0, 10));
    assert.ok(Date.parse(end) > Date.parse(u.searchParams.get('start_at')));
    const model = u.searchParams.get('model');
    if (model) assert.equal(model, 'deepseek/deepseek-v4.1-flash:free');
    return Response.json({
      total: model ? 2 : 6,
      items: [{
        type: 'llm', model: model || 'other', status: 'completed', user_cost: '0.000000',
        id: 'opaque-private-request-id', api_key_prefix: 'PRIVATE-PREFIX',
        account_id: 'PRIVATE-ACCOUNT', prompt: 'PRIVATE-PROMPT', output: 'PRIVATE-OUTPUT',
      }],
    });
  });
  const res = await onRequestPost({ request: request(cmd), env });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, status: 'SENT_VERIFIED', message_id: 42 });
  assert.equal(send.mock.callCount(), 3);
  const message = JSON.parse(send.mock.calls[2].arguments[1].body).text;
  assert.match(message, /سجل LLM: 6/);
  assert.match(message, /سجل DeepSeek V4.1 Flash Free: 2/);
  assert.match(message, /صفر حسب السجل/);
  assert.match(message, /ليست الرصيد المتبقي أو إثبات التأهيل أو الخصوصية/);
  assert.doesNotMatch(message, /PRIVATE|opaque-private|fixture-provider|PROMPT|OUTPUT/);
  assert.ok(queries.every(q => q.includes('omega_telegram_updates')));
  const duplicate = await onRequestPost({ request: request(cmd), env });
  assert.equal((await duplicate.json()).duplicate, true);
  assert.equal(send.mock.callCount(), 3);
});

test('quota command fails closed on spoofed webhook and never follows provider redirects', async t => {
  const { DB } = newDb(t);
  const env = { ...base, DB, SANDBASE_API_KEY: 'fixture-provider-secret-not-reportable' };
  const cmd = { ...update, message: { ...update.message, text: '/omega_quota' } };
  const send = t.mock.method(globalThis, 'fetch', async url => {
    const u = new URL(url);
    if (u.hostname === 'api.telegram.org') return Response.json(officialReceipt);
    assert.equal(u.hostname, 'api.sandbase.ai');
    return new Response(null, { status: 302, headers: { Location: 'https://not-the-provider.invalid' } });
  });
  assert.equal((await onRequestPost({ request: request(cmd, 'wrong'), env })).status, 401);
  assert.equal((await onRequestPost({ request: request(cmd), env: { ...env, P2MEDIA_RUNTIME_ENV: 'preview' } })).status, 403);
  assert.equal((await onRequestPost({ request: request({ ...cmd, message: { ...cmd.message, forward_origin: {} } }), env })).status, 403);
  assert.equal(send.mock.callCount(), 0);
  const res = await onRequestPost({ request: request(cmd), env });
  assert.equal(res.status, 200);
  assert.equal(send.mock.callCount(), 2);
  const message = JSON.parse(send.mock.calls[1].arguments[1].body).text;
  assert.match(message, /REDIRECT_BLOCKED/);
  assert.match(message, /NOT_CHECKED/);
  assert.doesNotMatch(message, /not-the-provider|fixture-provider/);
});

test('a private founder DeepSeek probe proves zero settlement and persists only safe evidence, once per UTC day', async t => {
  const { DB, sql } = newDb(t);
  const env = { ...base, DB, SANDBASE_API_KEY: 'fixture-provider-key' };
  const cmd = { ...update, message: { ...update.message, text: '/omega_deepseek_probe@P2mediabot', unused_private: 'DO_NOT_EGRESS' } };
  const model = 'deepseek/deepseek-v4.1-flash:free';
  const send = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'api.telegram.org') return Response.json(officialReceipt);
    assert.equal(u.origin, 'https://api.sandbase.ai');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Authorization, 'Bearer fixture-provider-key');
    if (u.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (u.pathname === `/v1/models/${model}`) {
      return Response.json({ id: '550e8400-e29b-41d4-a716-446655440000', name: model, enabled: true, model_card: { prompt_token_price: '0', completion_token_price: '0.0' } });
    }
    if (u.pathname === '/v1/account/history') {
      assert.equal(init.method, 'GET');
      if (u.searchParams.get('request_id') === 'opaque-not-in-history') return Response.json({ items: [] });
      assert.equal(u.searchParams.get('request_id'), 'opaque-exact-1');
      return Response.json({ items: [{ id: 'opaque-exact-1', model, status: 'completed', user_cost: '0.000000',
        prompt: 'DO_NOT_EGRESS', api_key_prefix: 'DO_NOT_EGRESS' }] });
    }
    assert.equal(u.pathname, '/v1/chat/completions');
    assert.equal(init.method, 'POST');
    const current = sql.prepare('SELECT scope,status FROM omega_idempotency_keys').get();
    assert.equal(current.scope, 'synthetic_public_probe_only');
    assert.equal(current.status, 'IN_PROGRESS');
    assert.equal(JSON.parse(init.body).model, model);
    assert.equal(JSON.parse(init.body).messages.length, 1);
    assert.match(JSON.parse(init.body).messages[0].content, /Five cards/);
    assert.equal(JSON.parse(init.body).max_tokens, 768);
    assert.doesNotMatch(init.body, /DO_NOT_EGRESS|123456789|fixture-provider-key|P2mediabot/);
    return Response.json({ model, id: 'opaque-exact-1', usage: { prompt_tokens: 45, completion_tokens: 50, total_tokens: 95 },
      choices: [{ message: { content: '{"cards":["E","C","A"],"total":26}' } }] },
      { headers: { 'x-request-id': 'opaque-not-in-history' } });
  });
  const response = await onRequestPost({ request: request(cmd), env });
  assert.deepEqual(await response.json(), { ok: true, status: 'SENT_VERIFIED', message_id: 42 });
  const evidence = sql.prepare('SELECT status,response_json FROM omega_idempotency_keys').get();
  assert.equal(evidence.status, 'COMPLETED');
  assert.deepEqual(JSON.parse(evidence.response_json), {
    verdict: 'PASSED', receipt: 'opaque-exact-1', proved_cost_usd: 0,
    usage: { prompt_tokens: 45, completion_tokens: 50, total_tokens: 95 }, scope: 'synthetic_public_probe_only',
  });
  assert.equal(send.mock.calls.filter(call => new URL(call.arguments[0]).pathname === '/v1/account/history').length, 2);
  const message = JSON.parse(send.mock.calls.at(-1).arguments[1].body).text;
  assert.match(message, /PASSED/);
  assert.match(message, /\$0\.00/);
  assert.doesNotMatch(message, /DO_NOT_EGRESS|fixture-provider-key|cards/);
  await onRequestPost({ request: request({ ...cmd, update_id: cmd.update_id + 1 }), env });
  assert.equal(send.mock.calls.filter(call => new URL(call.arguments[0]).pathname === '/v1/chat/completions').length, 1);
  assert.match(JSON.parse(send.mock.calls.at(-1).arguments[1].body).text, /DAY_ALREADY_CLAIMED/);
});

test('the DeepSeek probe refuses kill-switch or nonzero catalog and never retries a model 429', async t => {
  const { DB, sql } = newDb(t);
  const env = { ...base, DB, SANDBASE_API_KEY: 'fixture-provider-key' };
  const cmd = { ...update, message: { ...update.message, text: '/omega_deepseek_probe' } };
  const model = 'deepseek/deepseek-v4.1-flash:free';
  let cost = '0.001';
  const send = t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url);
    if (u.hostname === 'api.telegram.org') return Response.json(officialReceipt);
    if (u.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (u.pathname === `/v1/models/${model}`) return Response.json({ id: '550e8400-e29b-41d4-a716-446655440000', name: model, enabled: true,
      model_card: { prompt_token_price: '0', completion_token_price: cost } });
    assert.equal(u.pathname, '/v1/chat/completions');
    return new Response(null, { status: 429 });
  });
  const run = async (id) => onRequestPost({ request: request({ ...cmd, update_id: id }), env });
  sql.exec("UPDATE omega_control_state SET kill_switch_active=1 WHERE id='global'");
  await run(100);
  assert.equal(send.mock.callCount(), 1);
  assert.match(JSON.parse(send.mock.calls.at(-1).arguments[1].body).text, /PROTECTION_ACTIVE_OR_UNVERIFIED/);
  sql.exec("UPDATE omega_control_state SET kill_switch_active=0 WHERE id='global'");
  await run(101);
  assert.match(JSON.parse(send.mock.calls.at(-1).arguments[1].body).text, /FREE_CATALOG_UNVERIFIED/);
  cost = '0';
  await run(102);
  assert.match(JSON.parse(send.mock.calls.at(-1).arguments[1].body).text, /RATE_LIMITED_NO_RETRY/);
  await run(103);
  assert.equal(send.mock.calls.filter(call => new URL(call.arguments[0]).pathname === '/v1/chat/completions').length, 1);
  assert.equal(send.mock.calls.filter(call => new URL(call.arguments[0]).pathname === '/v1/account/history').length, 0);
});

test('founder report binds an external assessment to the exact release and keeps resolver status independent', async t => {
  const { DB, sql } = newDb(t);
  sql.exec('CREATE TABLE omega_audit_log (actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, detail_json TEXT, created_at TEXT)');
  sql.prepare("INSERT INTO omega_audit_log VALUES ('codex','PRODUCTION_OPERATIONAL_REVIEW','tamanina_space',?,?,datetime('now'))")
    .run(base.CF_PAGES_COMMIT_SHA, JSON.stringify({ report_ar: 'independent assessment' }));
  const { buildTelegramAcceptanceReport } = await import('../functions/_omega-telegram-acceptance-report.js');
  const report = await buildTelegramAcceptanceReport(DB, base);
  assert.match(report, /independent assessment/);
  assert.match(report, /SHADOW/);
  assert.doesNotMatch(await buildTelegramAcceptanceReport(DB, { ...base, CF_PAGES_COMMIT_SHA: 'a'.repeat(40) }), /independent assessment/);
});
