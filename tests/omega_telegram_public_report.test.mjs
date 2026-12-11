import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPublicAudienceCounts, formatPublicAudienceReport } from '../functions/_omega-telegram-public-report.js';
const channelId = 'UCabcdefghijklmnopqrstuv';
const stats = { subscriberCount: '1200', viewCount: '75200', hiddenSubscriberCount: false, internal: 'never exported' };
const stub = (items) => async () => Response.json({ items });

test('public report fetches only the exact channels.list public metric fields', async () => {
  const result = await fetchPublicAudienceCounts('test-key', channelId, async (url, init) => {
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(url.pathname, '/youtube/v3/channels');
    assert.deepEqual([...url.searchParams.keys()], ['id', 'part', 'fields']);
    assert.equal(url.searchParams.get('id'), channelId);
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, undefined);
    return Response.json({ items: [{ id: channelId, statistics: stats, private: 'not exported' }] });
  });
  assert.deepEqual(result, { publicSubscribers: 1200, publicTotalViews: 75200 });
});

test('public report never substitutes wrong channel, hidden or unverified/malformed counts', async () => {
  for (const items of [
    [],
    [{ id: channelId, statistics: { ...stats, hiddenSubscriberCount: true } }],
    [{ id: channelId, statistics: { ...stats, hiddenSubscriberCount: undefined } }],
    [{ id: channelId, statistics: { ...stats, viewCount: '1e5' } }],
    [{ id: channelId, statistics: { ...stats, subscriberCount: '-2' } }],
    [{ id: 'wrong', statistics: stats }],
  ]) assert.equal(await fetchPublicAudienceCounts('test-key', channelId, stub(items)), null);
  assert.equal(await fetchPublicAudienceCounts('', channelId, () => assert.fail('no request')), null);
});

test('public report will not publish analysis lacking an attributable receipt', () => {
  const counts = { publicSubscribers: 12, publicTotalViews: 7520 };
  assert.doesNotMatch(formatPublicAudienceReport({ ok: true, text: 'unverified' }, counts), /unverified/);
  assert.match(formatPublicAudienceReport({ ok: true, text: 'Check trends before extrapolating', provider: 'sandbase', model: 'deepseek/test:free', provider_response: { response_id: 'request-abc123' } }, counts), /request-abc123/);
});

test('public operational /report rejects non-private or forwarded bot input and stale updates before D1', async () => {
  const { onRequestPost } = await import('../functions/api/telegram.js');
  const now = Math.floor(Date.now() / 1000);
  const env = {
    DB: { prepare() { assert.fail('must not touch D1 before transport and freshness checks'); } },
    P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    CREATOR_TELEGRAM_WEBHOOK_SECRET: 'fixture-secret', CREATOR_TELEGRAM_CHAT_ID: '12345',
  };
  const message = { text: '/report@P2mediabot', date: now, from: { id: 12345 }, chat: { id: 12345, type: 'private' } };
  for (const [variant, expectedStatus, expectedCode] of [
    [{ chat: { id: 12345, type: 'group' } }, 403, 'DIRECT_PRIVATE_FOUNDER_COMMAND_REQUIRED'],
    [{ from: { id: 22222 } }, 403, 'DIRECT_PRIVATE_FOUNDER_COMMAND_REQUIRED'],
    [{ forward_origin: { type: 'user' } }, 403, 'DIRECT_PRIVATE_FOUNDER_COMMAND_REQUIRED'],
    [{ date: now - 301 }, 400, 'PUBLIC_REPORT_UPDATE_STALE'],
  ]) {
    const response = await onRequestPost({
      request: new Request('https://fixture.invalid/api/telegram', {
        method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'fixture-secret' },
        body: JSON.stringify({ update_id: 200, message: { ...message, ...variant } }),
      }),
      env,
    });
    assert.equal(response.status, expectedStatus);
    assert.equal((await response.json()).code, expectedCode);
  }
});

test('production-shaped private /report crosses legacy 5/10 ledger with one receipted free operations request', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { DEEPSEEK_SANDBASE_FREE_MODEL_ID: model } = await import('../functions/_omega-dual-intelligence.js');
  const { onRequestPost } = await import('../functions/api/telegram.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec('CREATE TABLE creator_channels (id TEXT PRIMARY KEY, youtube_channel_id TEXT, auto_pilot_enabled INTEGER);');
  sql.prepare('INSERT INTO creator_channels VALUES (?, ?, ?)').run('tamanina_space', channelId, 1);
  const DB = { prepare(query) {
    const bind = (...args) => ({
      async first() { return sql.prepare(query).get(...args); },
      async all() { return { success: true, results: sql.prepare(query).all(...args) }; },
      async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
    });
    return { ...bind(), bind };
  } };
  await ensureOmegaTables(DB);
  sql.exec("CREATE TABLE omega_telegram_updates (update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INTEGER, status TEXT, correlation_id TEXT, created_at TEXT)");
  const day = new Date().toISOString().slice(0, 10);
  const old = sql.prepare(`INSERT INTO omega_resource_reservations
    (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'operations:primary_llm', 5, 5, 0, 0, 'RECONCILED', 'historic', datetime('now'), datetime('now'))`);
  old.run('old-a', 'old-a', day, 'tamanina_space');
  old.run('old-b', 'old-b', day, 'another_channel');
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true', SANDBASE_API_KEY: 'production-fixture-only',
    YOUTUBE_API_KEY: 'youtube-fixture-only', GEMINI_API_KEY: 'not-a-qualified-gemini-key',
    CREATOR_TELEGRAM_CHAT_ID: '12345', CREATOR_TELEGRAM_WEBHOOK_SECRET: 'webhook-fixture', CREATOR_TELEGRAM_BOT_TOKEN: '12345:telegram-fixture' };
  const originalFetch = globalThis.fetch;
  let inferences = 0;
  let deliveries = 0;
  globalThis.fetch = async (target, init) => {
    const url = new URL(target);
    if (url.hostname === 'www.googleapis.com') return Response.json({ items: [{ id: channelId, statistics: stats }] });
    if (url.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (url.pathname === '/v1/models/' + model) return Response.json({ name: model, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    if (url.pathname === '/v1/chat/completions') {
      inferences++;
      assert.equal(url.hostname, 'api.sandbase.ai');
      const payload = JSON.parse(init.body);
      assert.equal(payload.model, model);
      assert.deepEqual(payload.messages.map(m => m.role), ['user']);
      assert.match(payload.messages[0].content, /1200 subscribers and 75200 total views/);
      assert.doesNotMatch(payload.messages[0].content, /12345|fixture|tamanina_space|report@/);
      return Response.json({ id: 'report-receipt-01', model,
        choices: [{ message: { content: 'راجع خط أساس المشاهدات قبل المقارنة.' } }],
        usage: { prompt_tokens: 58, completion_tokens: 19, total_tokens: 77, cost: 0 } });
    }
    if (url.hostname === 'api.telegram.org') {
      deliveries++;
      const msg = JSON.parse(init.body);
      assert.match(msg.text, /report-receipt-01/);
      assert.match(msg.text, /77/);
      assert.match(msg.text, /\$0.00/);
      assert.match(msg.text, /Gemini لم يُستدعَ/);
      return Response.json({ ok: true, result: { message_id: 100, chat: { id: 12345, type: 'private' } } });
    }
    assert.fail('unexpected fixture network route');
  };
  const update = () => new Request('https://fixture.invalid/api/telegram', { method: 'POST',
    headers: { 'x-telegram-bot-api-secret-token': 'webhook-fixture' },
    body: JSON.stringify({ update_id: 13, message: { date: Math.floor(Date.now() / 1000), text: '/report@P2mediabot',
      from: { id: 12345 }, chat: { id: 12345, type: 'private' } } }) });
  try {
    const reply = await onRequestPost({ request: update(), env });
    const verdict = await reply.json(); assert.equal(verdict.status, 'SENT_VERIFIED', JSON.stringify(verdict));
    const replay = await onRequestPost({ request: update(), env });
    assert.equal((await replay.json()).code, 'DUPLICATE_TELEGRAM_UPDATE_IGNORED');
    assert.deepEqual([inferences, deliveries], [1, 1]);
    const rows = sql.prepare('SELECT id, call_category, status, units_actual FROM omega_resource_reservations').all();
    assert.equal(rows.length, 3);
    assert.equal(rows.filter(r => r.id.startsWith('old-') && r.units_actual === 5).length, 2);
    assert.equal(rows.find(r => r.call_category.includes('shared-sandbase'))?.units_actual, 1);
  } finally {
    globalThis.fetch = originalFetch;
    sql.close();
  }
});
