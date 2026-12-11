import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import dispatcher, { OMEGA_AUDIT_CRON, resolveCronJob } from '../cron_dispatcher/src/index.js';
import { onRequestPost } from '../functions/api/omega-audit-scheduled.js';

const winter = Date.UTC(2026, 11, 10, 21, 45);
const summer = Date.UTC(2026, 6, 10, 20, 45);
const envFlags = {
  STUDIO_BRIDGE_KEY: 'mock-bridge',
  CREATOR_TELEGRAM_CHAT_ID: '123', CREATOR_TELEGRAM_BOT_TOKEN: '10:mock',
  P2MEDIA_SCHEDULED_OMEGA_AUDIT: 'true',
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
};

function request(time, token = 'mock-bridge', extra = {}) {
  return new Request('https://example.invalid/api/omega-audit-scheduled', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ scheduled_time_ms: time, ...extra }),
  });
}

function makeDb() {
  const sql = new DatabaseSync(':memory:');
  for (const file of ['0010_omega_phase1_foundation.sql', '0017_omega_phase9_continuous_assurance.sql']) {
    sql.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
  }
  sql.exec(`INSERT INTO omega_control_state (id,updated_at) VALUES ('global','fixture');
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER NOT NULL);
    INSERT INTO creator_channels VALUES ('tamanina_space',1), ('zozo_crew',0);`);
  const DB = { prepare(query) {
    // Defer compilation, as D1 does, so an absent table rejects the promise.
    const wrap = (args = []) => ({
      async first() { return sql.prepare(query).get(...args) || null; },
      async all() { return { results: sql.prepare(query).all(...args) }; },
      async run() { const { changes } = sql.prepare(query).run(...args); return { success: true, meta: { changes } }; },
    });
    return { ...wrap(), bind: (...args) => wrap(args) };
  } };
  return { DB, sql };
}

test('single cron preserves all four legacy slots and resolves 23:45 Cairo in both DST offsets', () => {
  for (const when of [new Date(winter), new Date(summer)]) {
    for (const h of [8, 14, 17, 21]) {
      const at = new Date(when); at.setUTCHours(h, 15, 0, 0);
      assert.deepEqual(resolveCronJob(OMEGA_AUDIT_CRON, +at), resolveCronJob('15 8,14,17,21 * * *', +at));
    }
    assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, +when).path, '/api/omega-audit-scheduled');
  }
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, winter - 3600000), null);
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, summer + 3600000), null);
});

test('dispatcher makes no discovery call for assurance and does not dispatch while disabled', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), method: options.method });
    return new Response(null, { status: 200 });
  });
  const controller = { cron: OMEGA_AUDIT_CRON, scheduledTime: winter };
  const env = { ...envFlags, CREATOR_OS_BASE_URL: 'https://example.invalid' };
  await dispatcher.scheduled(controller, { ...env, P2MEDIA_SCHEDULED_OMEGA_AUDIT: 'false' });
  assert.equal(calls.length, 0);
  await dispatcher.scheduled(controller, env);
  assert.deepEqual(calls, [{ url: 'https://example.invalid/api/omega-audit-scheduled', body: { scheduled_time_ms: winter }, method: 'POST' }]);
});

test('actual audit entry point rejects untrusted inputs and preserves paused channels with an atomic daily claim', async (t) => {
  t.mock.method(Date, 'now', () => winter + 2000);
  const { DB, sql } = makeDb();
  const env = { ...envFlags, DB };
  try {
    assert.equal((await onRequestPost({ env, request: request(winter, 'wrong') })).status, 401);
    assert.equal((await onRequestPost({ env, request: request(winter, 'mock-bridge', { channels: ['zozo_crew'] }) })).status, 400);
    assert.equal((await onRequestPost({ env, request: request(winter - 24 * 3600000) })).status, 400);
    const outbound = t.mock.method(globalThis, 'fetch', async (url) => {
      assert.equal(new URL(url).hostname, 'api.telegram.org');
      assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_audit_runs').get().n, 1);
      return Response.json({ ok: true, result: { message_id: 88, chat: { id: 123, type: 'private' } } });
    });
    const [one, two] = await Promise.all([onRequestPost({ env, request: request(winter) }), onRequestPost({ env, request: request(winter) })]);
    assert.equal(one.status, 200);
    assert.equal(two.status, 200);
    const rows = sql.prepare('SELECT channel_id, sample_size, report_delivery_status FROM omega_audit_runs').all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].channel_id, 'tamanina_space');
    assert.equal(rows[0].sample_size, 0);
    assert.equal(rows[0].report_delivery_status, 'SENT_VERIFIED');
    assert.equal(outbound.mock.calls.length, 1);
    const results = await Promise.all([one.json(), two.json()]);
    assert.equal(results.find(x => x.results[0].report_message_id)?.results[0].report_message_id, 88);
    assert.equal(sql.prepare("SELECT status FROM omega_idempotency_keys WHERE scope='omega_scheduled_audit'").get().status, 'COMPLETED');
  } finally { sql.close(); }
});

test('scheduler honors kill state and checkpoints persistence failure without retrying uncertain work', async (t) => {
  t.mock.method(Date, 'now', () => winter + 2000);
  const { DB, sql } = makeDb();
  const env = { ...envFlags, DB };
  try {
    sql.exec("UPDATE omega_control_state SET kill_switch_active=1; DROP TABLE omega_audit_runs;");
    const killed = await onRequestPost({ env, request: request(winter) });
    assert.equal((await killed.json()).status, 'KILLED');
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_idempotency_keys').get().n, 0);
    sql.exec('UPDATE omega_control_state SET kill_switch_active=0;');
    assert.equal((await onRequestPost({ env, request: request(winter) })).status, 503);
    assert.equal(sql.prepare('SELECT status FROM omega_idempotency_keys').get().status, 'FAILED');
    assert.equal((await (await onRequestPost({ env, request: request(winter) })).json()).results[0].status, 'NOT_CLAIMED');
  } finally { sql.close(); }
});

test('unverified delivery cannot complete the audit or trigger a repeat send', async (t) => {
  t.mock.method(Date, 'now', () => winter + 2000);
  const { DB, sql } = makeDb();
  const env = { ...envFlags, DB };
  const outbound = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ ok: true, result: { message_id: 88, chat: { id: 999, type: 'private' } } }));
  try {
    const response = await onRequestPost({ env, request: request(winter) });
    assert.equal(response.status, 503);
    const { results: [result] } = await response.json();
    assert.ok(result.audit_run_id);
    assert.equal(result.report_delivery_status, 'DELIVERY_FAILED');
    assert.equal(result.report_message_id, undefined);
    assert.equal(sql.prepare('SELECT report_delivery_status FROM omega_audit_runs').get().report_delivery_status, 'DELIVERY_FAILED');
    assert.equal(sql.prepare('SELECT status FROM omega_idempotency_keys').get().status, 'FAILED');
    await onRequestPost({ env, request: request(winter) });
    assert.equal(outbound.mock.calls.length, 1);
  } finally { sql.close(); }
});
