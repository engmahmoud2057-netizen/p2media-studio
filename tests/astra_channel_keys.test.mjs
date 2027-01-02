import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { resolveChannelGeminiApiKeyAsync } from '../functions/_infrastructure/d1/creator-core-repository.js';
import { version } from '../functions/_astra-command.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as resourceApi } from '../functions/api/resource-manager.js';

const ORIGIN = 'https://p2media-studio.pages.dev';
const GOOD = 'AIzaFixtureKeyThatWorks_000000000000';
const NEXT = 'AIzaFixtureKeyReplacement_1111111111';
const BAD = 'AIzaFixtureKeyRefused_22222222222222';

async function setup(t) {
  const d = createIsolatedD1({ preambleSql: `
    CREATE TABLE dashboard_sessions(digest,expires);
    CREATE TABLE omega_control_state(id,kill_switch_active);INSERT INTO omega_control_state VALUES('global',0);
    CREATE TABLE omega_idempotency_keys(idempotency_key TEXT PRIMARY KEY,scope,channel_id,correlation_id,status,response_json,created_at,updated_at);` });
  t.after(() => d.close());
  await ensureCreatorTables(d.db);
  for (const [id, autopilot] of [['tamanina_space', 0], ['zozo_crew', 0]]) {
    d.sql.prepare(`INSERT OR REPLACE INTO creator_channels (id,name,handle,youtube_channel_id,niche_ar,auto_pilot_enabled,character_bible_json,updated_at)
      VALUES (?,?,?,'UC_x','niche',?,'{}','1')`).run(id, id, '@' + id, autopilot);
  }
  const token = 'd'.repeat(64);
  d.sql.prepare('INSERT INTO dashboard_sessions VALUES(?,unixepoch()+600)').run(createHash('sha256').update(token + 'pw').digest('hex'));
  const env = {
    DB: d.db, DASHBOARD_PASSWORD: 'pw', STUDIO_BRIDGE_KEY: 'fixture-bridge-key', GEMINI_API_KEY: 'shared-studio-key',
    P2MEDIA_FF_R003_UI_COMMANDS_V2: true, P2MEDIA_FF_R003_UI_READ_SHELL_V2: true, P2MEDIA_FF_R003_READ_CONTRACT_V2: true,
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(String(url)).hostname, 'generativelanguage.googleapis.com');
    return new Response('{}', { status: init.headers['x-goog-api-key'] === BAD ? 400 : 200 });
  });
  const send = async (action, fields, { channel = 'tamanina_space', cookie = '__Host-p2media=' + token } = {}) => {
    const request = new Request(`${ORIGIN}/api/resource-manager`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'x-astra': '1', 'x-p2media-dashboard': '1', cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ action, tenant_id: 'p2media', business_id: channel, confirm: true,
        revision: (await version(env.DB, channel)).revision, idempotency_key: crypto.randomUUID(), ...fields }),
    });
    const response = await middleware({ env, request, next: (r) => resourceApi({ env, request: r || request }) });
    return { status: response.status, body: await response.json() };
  };
  const stored = () => d.sql.prepare('SELECT * FROM studio_resources ORDER BY rowid').all();
  const inUse = () => resolveChannelGeminiApiKeyAsync(env, 'tamanina_space');
  return { d, env, send, stored, inUse };
}

test('a working key is saved encrypted for that channel only, even while it is paused', async (t) => {
  const { d, send, stored, inUse } = await setup(t);
  const res = await send('add_channel_key', { api_key: GOOD });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.receipt.key_hint, '••••0000');
  const [row] = stored();
  assert.deepEqual([row.assignment_mode, row.assigned_channels_json, row.enabled], ['dedicated', '["tamanina_space"]', 1]);
  const everything = JSON.stringify([res.body, stored(), d.sql.prepare('SELECT * FROM omega_idempotency_keys').all()]);
  assert.ok(!everything.includes(GOOD), 'the key is never stored or echoed in clear');
  assert.equal(await inUse(), GOOD);
});

test('a refused key is not used and does not block later commands', async (t) => {
  const { send, stored, inUse } = await setup(t);
  const res = await send('add_channel_key', { api_key: BAD });
  assert.equal(res.status, 422);
  assert.deepEqual(stored().map((r) => r.enabled), [0]);
  assert.equal(await inUse(), 'shared-studio-key');
  assert.equal((await send('add_channel_key', { api_key: GOOD })).status, 200);
});

test('a replacement retires the old key, and removing goes back to the shared setup', async (t) => {
  const { send, stored, inUse } = await setup(t);
  await send('add_channel_key', { api_key: GOOD });
  assert.equal((await send('add_channel_key', { api_key: NEXT })).status, 200);
  assert.deepEqual(stored().map((r) => r.enabled), [0, 1]);
  assert.equal(await inUse(), NEXT);
  assert.equal((await send('remove_channel_key', {})).status, 200);
  assert.deepEqual(stored().map((r) => r.enabled), [0, 0]);
  assert.equal(await inUse(), 'shared-studio-key');
});

test('malformed input, the protected channel and strangers write nothing', async (t) => {
  const { env, send } = await setup(t);
  assert.equal((await send('add_channel_key', { api_key: 'short' })).status, 422);
  assert.equal((await send('add_channel_key', { api_key: GOOD }, { channel: 'zozo_crew' })).status, 403);
  assert.equal((await send('add_channel_key', { api_key: GOOD }, { cookie: '' })).status, 401);
  const table = await env.DB.prepare("SELECT name FROM sqlite_master WHERE name='studio_resources'").first();
  assert.equal(table ? (await env.DB.prepare('SELECT count(*) n FROM studio_resources').first()).n : 0, 0);
});
