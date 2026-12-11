import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPublicAudienceCounts, fetchPublicAudienceCountsDetailed, formatPublicAudienceReport } from '../functions/_omega-telegram-public-report.js';
import { resolveYouTubeOAuthCredentials } from '../functions/_creator-core.js';
const channel = 'tamanina_space';
const channelId = resolveYouTubeOAuthCredentials({}, channel).expectedYtChannelId;
const oauthEnv = { TAMANINA_YOUTUBE_CLIENT_ID: 'fixture-client', TAMANINA_YOUTUBE_CLIENT_SECRET: 'fixture-secret',
  TAMANINA_YOUTUBE_REFRESH_TOKEN: 'fixture-refresh' };
const oauthReply = () => Response.json({ access_token: 'fixture-access' });
const stats = { subscriberCount: '1200', videoCount: '75', hiddenSubscriberCount: false, viewCount: 'PRIVATE-VIEWS' };
const publicItem = { id: channelId, status: { privacyStatus: 'public' }, statistics: stats };
const sourceStub = (reply) => async url => new URL(url).hostname === 'oauth2.googleapis.com' ? oauthReply() : reply();
const stub = (items) => sourceStub(() => Response.json({ items }));

test('public report uses only the existing channel OAuth connection and exact public response fields', async () => {
  let calls = 0;
  const result = await fetchPublicAudienceCounts(oauthEnv, channel, channelId, async (target, init) => {
    calls++;
    const url = new URL(target);
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers['x-goog-api-key'], undefined);
    if (calls === 1) {
      assert.equal(url.href, 'https://oauth2.googleapis.com/token');
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.authorization, undefined);
      const body = new URLSearchParams(init.body);
      assert.equal(body.get('grant_type'), 'refresh_token');
      assert.equal(body.get('refresh_token'), 'fixture-refresh');
      assert.equal(body.get('scope'), null);
      return oauthReply();
    }
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(url.pathname, '/youtube/v3/channels');
    assert.deepEqual([...url.searchParams.keys()], ['mine', 'part', 'fields']);
    assert.equal(url.searchParams.get('mine'), 'true');
    assert.equal(url.searchParams.get('part'), 'id,status,statistics');
    assert.equal(url.searchParams.get('fields'), 'items(id,status(privacyStatus),statistics(subscriberCount,hiddenSubscriberCount,videoCount))');
    assert.equal(init.headers.authorization, 'Bearer fixture-access');
    return Response.json({ items: [{ ...publicItem, private: 'not exported' }] });
  });
  assert.equal(calls, 2);
  assert.deepEqual(result, { publicSubscribers: 1200, publicVideoCount: 75 });
});

test('public report never substitutes wrong channel, non-public, hidden or malformed counts', async () => {
  for (const items of [
    [],
    [{ ...publicItem, statistics: { ...stats, hiddenSubscriberCount: true } }],
    [{ ...publicItem, statistics: { ...stats, hiddenSubscriberCount: undefined } }],
    [{ ...publicItem, status: { privacyStatus: 'private' } }],
    [{ ...publicItem, status: undefined }],
    [{ ...publicItem, statistics: { ...stats, videoCount: '1e5' } }],
    [{ ...publicItem, statistics: { ...stats, subscriberCount: '-2' } }],
    [{ ...publicItem, id: 'wrong' }],
  ]) assert.equal(await fetchPublicAudienceCounts(oauthEnv, channel, channelId, stub(items)), null);
  const invalid = await fetchPublicAudienceCountsDetailed(oauthEnv, channel, 'UCabcdefghijklmnopqrstuv', () => assert.fail('no outbound'));
  assert.equal(invalid.reason, 'CHANNEL_BINDING_MISMATCH');
});

test('private diagnostics distinguish omitted configuration, private data and both remote stages without disclosure', async () => {
  const neverFetch = () => assert.fail('no outbound request without valid configuration');
  const sourceCases = [
    [await fetchPublicAudienceCountsDetailed({}, channel, channelId, neverFetch), 'BINDING_ABSENT'],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, 'bad-channel', neverFetch), 'CHANNEL_ID_INVALID'],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, async () =>
      new Response('raw-provider-body-sensitive', { status: 401 })), 'OAUTH_REJECTED', 401],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, sourceStub(() =>
      new Response('raw-provider-body-sensitive', { status: 403 }))), 'SOURCE_REJECTED', 403],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, stub([{ ...publicItem,
      statistics: { ...stats, hiddenSubscriberCount: true } }])), 'SUBSCRIBER_COUNT_HIDDEN'],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, stub([{ ...publicItem,
      status: { privacyStatus: 'private' } }])), 'CHANNEL_PUBLIC_STATUS_UNVERIFIED'],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, stub([])), 'SOURCE_PAYLOAD_MISMATCH'],
    [await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, async () => { throw new Error('sensitive-transport'); }),
      'OAUTH_TRANSPORT_UNAVAILABLE'],
  ];
  for (const [source, reason, httpStatus] of sourceCases) {
    assert.equal(source.counts, null);
    assert.equal(source.reason, reason);
    assert.equal(source.httpStatus, httpStatus);
    const reply = formatPublicAudienceReport(null, null, source);
    assert.match(reply, /السبب/);
    assert.doesNotMatch(reply, /fixture-secret|fixture-access|raw-provider-body-sensitive|sensitive-transport|bad-channel/);
  }
  assert.match(formatPublicAudienceReport(null, null, sourceCases[3][0]), /HTTP 403/);
  assert.doesNotMatch(formatPublicAudienceReport(null, null, { reason: 'SOURCE_REJECTED', httpStatus: '403 secret' }), /secret|HTTP/);
});

test('OAuth and metric requests reject redirects without attempting the destination or exposing its location', async () => {
  for (const stage of ['OAUTH', 'SOURCE']) {
    let calls = 0;
    const result = await fetchPublicAudienceCountsDetailed(oauthEnv, channel, channelId, async (target, init) => {
      calls++;
      const url = new URL(target);
      assert.equal(init.redirect, 'manual');
      if (stage === 'SOURCE' && url.hostname === 'oauth2.googleapis.com') return oauthReply();
      assert.equal(url.hostname, stage === 'OAUTH' ? 'oauth2.googleapis.com' : 'www.googleapis.com');
      return new Response(null, { status: 307, headers: { location: 'https://never-contacted.invalid/hidden-location' } });
    });
    assert.equal(calls, stage === 'OAUTH' ? 1 : 2);
    assert.deepEqual(result, { counts: null, reason: stage + '_REDIRECT_REJECTED', httpStatus: 307 });
    const reply = formatPublicAudienceReport(null, null, result);
    assert.match(reply, /HTTP 307/);
    assert.doesNotMatch(reply, /hidden-location|fixture-access/);
  }
});

test('public report will not publish analysis lacking an attributable receipt', () => {
  const counts = { publicSubscribers: 12, publicVideoCount: 75 };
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
  const env = { ...oauthEnv, DB, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true', SANDBASE_API_KEY: 'production-fixture-only',
    GEMINI_API_KEY: 'not-a-qualified-gemini-key',
    CREATOR_TELEGRAM_CHAT_ID: '12345', CREATOR_TELEGRAM_WEBHOOK_SECRET: 'webhook-fixture', CREATOR_TELEGRAM_BOT_TOKEN: '12345:telegram-fixture' };
  const originalFetch = globalThis.fetch;
  let inferences = 0;
  let deliveries = 0;
  globalThis.fetch = async (target, init) => {
    const url = new URL(target);
    if (url.hostname === 'oauth2.googleapis.com') {
      assert.equal(init.redirect, 'manual');
      assert.equal(new URLSearchParams(init.body).get('refresh_token'), 'fixture-refresh');
      return oauthReply();
    }
    if (url.hostname === 'www.googleapis.com') {
      assert.equal(init.redirect, 'manual');
      assert.equal(init.headers.authorization, 'Bearer fixture-access');
      return Response.json({ items: [publicItem] });
    }
    if (url.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (url.pathname === '/v1/models/' + model) return Response.json({ name: model, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    if (url.pathname === '/v1/chat/completions') {
      inferences++;
      assert.equal(url.hostname, 'api.sandbase.ai');
      const payload = JSON.parse(init.body);
      assert.equal(payload.model, model);
      assert.deepEqual(payload.messages.map(m => m.role), ['user']);
      assert.match(payload.messages[0].content, /1200 subscribers and 75 public videos/);
      assert.doesNotMatch(payload.messages[0].content, /12345|fixture|tamanina_space|report@|PRIVATE-VIEWS/);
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
