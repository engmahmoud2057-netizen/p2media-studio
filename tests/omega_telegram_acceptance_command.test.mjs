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
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INT);
    INSERT INTO omega_control_state VALUES ('global', 0);
    CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, canary_validated INT, deployed_commit_sha TEXT, founder_approval_ref TEXT, p0_blockers_cleared INT, canary_channel_id TEXT, canary_episode_id TEXT);
    INSERT INTO omega_activation_state VALUES ('global','LIVE_ADAPTIVE',0,'old','approval-fixture',1,'tamanina_space','episode-fixture');
    CREATE TABLE omega_telegram_updates (update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INT, status TEXT, correlation_id TEXT, created_at TEXT);
    CREATE TABLE omega_execution_traces (channel_id TEXT, employee_id TEXT, provenance_class TEXT, actual_model_and_provider_json TEXT, resource_consumption_json TEXT);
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
            assert.match(query, /INSERT OR IGNORE INTO omega_telegram_updates/);
            const result = sql.prepare(query).run(...params);
            return missingClaimReceipt ? { success: true } : { success: true, meta: { changes: result.changes } };
          },
        };
      }
      return { ...bound([]), bind: (...params) => bound(params) };
    },
  };
  return { DB: db, queries };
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
