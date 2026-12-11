import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost } from '../functions/api/telegram.js';
import { cairoNow } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

const receipt = 'e1c9b858-2345-4d9e-922b-92382e87273c';
async function fixture(t, githubStatus) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const DB = { prepare(query) {
    const bind = (...args) => ({
      async first() { return sql.prepare(query).get(...args); },
      async all() { return { success: true, results: sql.prepare(query).all(...args) }; },
      async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
    });
    return { ...bind(), bind };
  } };
  await ensureOmegaTables(DB);
  sql.exec(`CREATE TABLE omega_telegram_updates (update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INTEGER,
    status TEXT, correlation_id TEXT, created_at TEXT);
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
    INSERT INTO creator_channels VALUES ('tamanina_space',1);
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT);`);
  const day = cairoNow().date;
  sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key, scope, channel_id, correlation_id, status, created_at, updated_at)
    VALUES (?, 'public_youtube_council_decision', 'tamanina_space', 'original', 'IN_PROGRESS', ?,?)`)
    .run(`council-public:tamanina_space:${day}`, new Date().toISOString(), new Date().toISOString());
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', CREATOR_TELEGRAM_CHAT_ID: '12345',
    CREATOR_TELEGRAM_WEBHOOK_SECRET: 'webhook-fixture', CREATOR_TELEGRAM_BOT_TOKEN: '12345:bot-fixture',
    GITHUB_DISPATCH_TOKEN: 'github-fixture', P2MEDIA_COUNCIL_RECOVERY_RECEIPT_SHA256: createHash('sha256').update(receipt).digest('hex') };
  const github = [];
  const deliveries = [];
  t.mock.method(globalThis, 'fetch', async (target, opts) => {
    const url = new URL(target);
    if (url.hostname === 'api.github.com') {
      assert.equal(url.pathname, '/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches');
      assert.equal(opts.redirect, 'manual');
      github.push(JSON.parse(opts.body));
      if (githubStatus === null) throw new DOMException('fixture timeout', 'TimeoutError');
      return new Response(null, { status: githubStatus });
    }
    assert.equal(url.hostname, 'api.telegram.org');
    const input = JSON.parse(opts.body);
    deliveries.push(input);
    return Response.json({ ok: true, result: { message_id: 903, chat: { id: input.chat_id, type: 'private' } } });
  });
  const send = (update_id, overrides = {}) => onRequestPost({
    env, request: new Request('https://fixture.invalid/api/telegram', {
      method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'webhook-fixture' },
      body: JSON.stringify({ update_id, message: { date: Math.floor(Date.now() / 1000), text: `/meeting ${receipt}`,
        from: { id: 12345 }, chat: { id: 12345, type: 'private' }, ...overrides } }),
    }),
  });
  return { sql, send, github, deliveries };
}

test('direct founder request dispatches existing Council workflow only once, with no inline model call', async t => {
  const f = await fixture(t, 204);
  assert.equal((await f.send(1, { forward_origin: { type: 'user' } })).status, 403);
  assert.equal((await f.send(2, { text: '/meeting unrelated' })).status, 400);
  assert.equal((await (await f.send(3)).json()).status, 'COUNCIL_RECOVERY_CLOUD_DISPATCH_ACCEPTED');
  assert.deepEqual(f.github, [{ ref: 'main', inputs: { channel_id: 'tamanina_space',
    slot: '10:15_morning_briefing', recovery_receipt_id: receipt } }]);
  assert.equal(f.deliveries.length, 1);
  assert.equal((await (await f.send(4)).json()).status, 'COUNCIL_RECOVERY_DISPATCH_NOT_ACQUIRED');
  assert.equal(f.github.length, 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_meetings').get().n, 0);
});

test('Council workflow dispatch after timeout does not cause another dispatch', async t => {
  const f = await fixture(t, null);
  assert.equal((await (await f.send(11)).json()).status, 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED');
  assert.equal((await (await f.send(12)).json()).status, 'COUNCIL_RECOVERY_DISPATCH_NOT_ACQUIRED');
  assert.equal(f.github.length, 1);
});
