import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { version } from '../functions/_astra-command.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequest as channelsApi } from '../functions/api/channels.js';
import { onRequestGet as read } from '../functions/api/r003-read.js';
import { onRequestGet as oauthStart } from '../functions/api/oauth/youtube/start.js';
import { onRequestGet as oauthCallback } from '../functions/api/oauth/youtube/callback.js';

import { buildTeamPlan, latestEditorialNotes } from '../functions/_domain/astra/astra-team-notes-policy.js';
import { biggestBlocker, journeyPanel, oauthResult, readSignals } from '../public/astra/journey.js';

const ORIGIN = 'https://p2media-studio.pages.dev';

// The real creator_channels schema, no pre-configured channel slots, a signed-in founder session.
async function setup(t, { autopilot = 1 } = {}) {
  const d = createIsolatedD1({ preambleSql: `
    CREATE TABLE dashboard_sessions(digest,expires);
    CREATE TABLE omega_control_state(id,kill_switch_active);INSERT INTO omega_control_state VALUES('global',0);
    CREATE TABLE omega_idempotency_keys(idempotency_key TEXT PRIMARY KEY,scope,channel_id,correlation_id,status,response_json,created_at,updated_at);` });
  t.after(() => d.close());
  await ensureCreatorTables(d.db);
  d.sql.prepare(`INSERT OR REPLACE INTO creator_channels
    (id,name,handle,youtube_channel_id,niche_ar,auto_pilot_enabled,character_bible_json,updated_at)
    VALUES ('tamanina_space','مساحة طمأنينة','@tamanina','UC_bound','طمأنينة',?,'{}','1')`).run(autopilot);
  const token = 'd'.repeat(64);
  d.sql.prepare('INSERT INTO dashboard_sessions VALUES(?,unixepoch()+600)').run(createHash('sha256').update(token + 'pw').digest('hex'));
  const env = {
    DB: d.db, DASHBOARD_PASSWORD: 'pw', RESOURCE_ENCRYPTION_KEY: 'fixture-encryption',
    TAMANINA_YOUTUBE_CLIENT_ID: 'fixture', TAMANINA_YOUTUBE_CLIENT_SECRET: 'fixture-secret', CREATOR_OS_BASE_URL: ORIGIN,
    P2MEDIA_FF_R003_READ_CONTRACT_V2: true, P2MEDIA_FF_R003_UI_READ_SHELL_V2: true, P2MEDIA_FF_R003_UI_COMMANDS_V2: true,
  };
  const cookie = '__Host-p2media=' + token;
  const req = (path, body) => new Request(`${ORIGIN}/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { origin: ORIGIN, 'x-astra': '1', 'x-p2media-dashboard': '1', cookie, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const register = async (fields) => middleware({
    env,
    request: req('channels', {
      action: 'add_channel', tenant_id: 'p2media', business_id: 'tamanina_space', confirm: true,
      revision: (await version(env.DB, 'tamanina_space')).revision, idempotency_key: crypto.randomUUID(), ...fields,
    }),
    next: (request) => channelsApi({ env, request }),
  });
  const listed = async () => (await (await read({ env, request: req('r003-read?view=astra_channels') })).json()).channels.map((c) => c.id);
  const row = (id) => d.sql.prepare('SELECT * FROM creator_channels WHERE id=?').get(id);
  return { d, env, req, cookie, register, listed, row };
}

function fakeGoogle(t, youtubeId, handle = '@science_ar') {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(String(url));
    if (u.hostname === 'oauth2.googleapis.com') {
      const { YOUTUBE_OAUTH_SCOPES } = await import('../functions/api/oauth/youtube/start.js');
      return Response.json({ access_token: 'fake', refresh_token: 'fake-refresh', scope: YOUTUBE_OAUTH_SCOPES });
    }
    if (u.pathname.endsWith('/channels')) {
      return Response.json({ items: [{ id: youtubeId, snippet: { title: 'علوم', customUrl: handle }, statistics: { subscriberCount: '7', viewCount: '90' } }] });
    }
    return new Response('{}', { status: 404 });
  });
}

// Walks Google's consent round-trip: start (with or without the founder's browser session) then callback.
async function connect(env, channelId, headers) {
  const started = await oauthStart({ env, request: new Request(`${ORIGIN}/api/oauth/youtube/start?channel_id=${channelId}`, { headers }) });
  const state = new URL(started.headers.get('location')).searchParams.get('state');
  const done = await oauthCallback({ env, request: new Request(`${ORIGIN}/api/oauth/youtube/callback?${new URLSearchParams({ code: 'c', state })}`) });
  return new URL(done.headers.get('location'));
}

test('founder adds a channel without pre-configured slots, and it is readable and paused', async (t) => {
  const { env, req, register, listed, row } = await setup(t);
  const res = await register({ name: 'قناة العلوم', handle: '@Science_AR', niche_ar: 'علوم مبسطة', default_dialect: 'fusha' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).receipt.channel_id, 'science_ar');
  assert.equal(row('science_ar').auto_pilot_enabled, 0);
  assert.equal(row('science_ar').niche_ar, 'علوم مبسطة');
  assert.equal(row('science_ar').default_dialect, 'fusha');
  assert.ok((await listed()).includes('science_ar'));
  const view = await read({ env, request: req('r003-read?view=astra&tenant_id=p2media&business_id=science_ar&generation=1') });
  assert.equal(view.status, 200);
  assert.equal((await register({ name: 'تاني', handle: '@science_ar' })).status, 409, 'the same channel is not added twice');
});

test('adding works while the current channel is paused, with Arabic or reserved handles', async (t) => {
  const { register, row } = await setup(t, { autopilot: 0 });
  for (const handle of ['@نور_المعرفة', '@global', '@zozo_crew']) {
    const res = await register({ name: 'قناة ' + handle, handle });
    assert.equal(res.status, 200, handle);
    const { channel_id: id } = (await res.json()).receipt;
    assert.match(id, /^[a-z0-9][a-z0-9_]{0,30}[a-z0-9]$/);
    assert.ok(!['global', 'studio_release', 'zozo_crew'].includes(id));
    assert.equal(row(id).handle, handle);
  }
  assert.equal((await register({ name: '', handle: '@empty_name' })).status, 422);
});

test('a newly added channel can be linked to YouTube by the signed-in founder', async (t) => {
  const { env, cookie, register, row } = await setup(t);
  await register({ name: 'قناة العلوم', handle: '@science_ar' });
  assert.equal(row('science_ar').youtube_channel_id, 'PENDING');
  fakeGoogle(t, 'UC' + 's'.repeat(22));
  const back = await connect(env, 'science_ar', { cookie, 'sec-fetch-site': 'same-origin' });
  assert.equal(back.pathname, '/astra/');
  assert.equal(back.searchParams.get('oauth_error'), null);
  assert.equal(back.searchParams.get('oauth_connected'), 'science_ar');
  assert.equal(row('science_ar').youtube_channel_id, 'UC' + 's'.repeat(22));
  assert.equal(row('science_ar').auto_pilot_enabled, 0);
});

test('nobody else can claim an unlinked channel through the public connect link', async (t) => {
  const { env, cookie, register, row, d } = await setup(t);
  await register({ name: 'قناة العلوم', handle: '@science_ar' });
  fakeGoogle(t, 'UC' + 'x'.repeat(22), '@stranger');
  for (const headers of [{}, { cookie, 'sec-fetch-site': 'cross-site' }]) {
    const back = await connect(env, 'science_ar', headers);
    assert.equal(back.searchParams.get('oauth_error'), 'founder_session_required');
  }
  assert.equal((await connect(env, 'brand_new', {})).searchParams.get('oauth_error'), 'founder_session_required');
  assert.equal(row('science_ar').youtube_channel_id, 'PENDING');
  assert.equal(row('brand_new'), undefined);
  assert.equal(d.sql.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='studio_resources'").get().n, 0);
});

test('linking a channel that has no record yet creates it on the real table', async (t) => {
  const { env, cookie, row } = await setup(t);
  fakeGoogle(t, 'UC' + 'f'.repeat(22), '@fresh_one');
  const back = await connect(env, 'fresh_one', { cookie, 'sec-fetch-site': 'same-origin' });
  assert.equal(back.searchParams.get('oauth_error'), null);
  assert.equal(row('fresh_one').youtube_channel_id, 'UC' + 'f'.repeat(22));
  assert.equal(row('fresh_one').auto_pilot_enabled, 0);
});

test('the old root dashboard address lands on the single dashboard and keeps its query', async () => {
  const res = await middleware({ env: {}, request: new Request(`${ORIGIN}/?oauth_connected=science_ar`), next: () => assert.fail('no static page') });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/astra/?oauth_connected=science_ar');
});

test('team notes are plain Arabic, editorial only, newest per employee', () => {
  const notes = latestEditorialNotes([
    { employee_id: 'AGT-04', lesson_ar: JSON.stringify({ rejection_code: 'STUDIO_STEP_INTERRUPTED', fix_applied: 'blocked:AGT07' }), created_at: '2027-01-03' },
    { employee_id: 'AGT-04', lesson_ar: JSON.stringify({ rejection_code: 'AGT07_REVISION_REQUIRED' }), created_at: '2027-01-02T10:00' },
    { employee_id: 'AGT-04', lesson_ar: 'ملاحظة أقدم', created_at: '2027-01-01' },
    { employee_id: 'AGT-05', lesson_ar: '{broken', created_at: '2027-01-01' },
    { employee_id: 'AGT-06', lesson_ar: 'نوّع الصوت بين الحلقات', created_at: '2027-01-01' },
  ]);
  assert.deepEqual(notes, {
    'AGT-04': { text: 'المراجعة طلبت تعديل المسودة.', kind: 'fix', date: '2027-01-02' },
    'AGT-06': { text: 'نوّع الصوت بين الحلقات', kind: 'lesson', date: '2027-01-01' },
  });
});

test('the road to a strong episode reports only measured signals and escapes titles', () => {
  const model = {
    history: [{ avg_pct_viewed: 44.4 }],
    intelligence: { metrics: { avg_stayed_to_watch_pct: 35.3, avg_completion_pct: 67 } },
    episodes: [{ title: '<img src=x>', status_label: 'جاهزة للرندر' }],
  };
  const escape = (s) => String(s).replaceAll('<', '&lt;');
  assert.equal(biggestBlocker(readSignals(model)).key, 'stayed');
  const html = journeyPanel(model, escape);
  assert.ok(html.includes('35.3%') && html.includes('هدف مقترح') && html.includes('aria-current="step"'));
  assert.ok(!html.includes('<img') && !html.includes('style='), 'escaped and CSP-safe');
  const empty = journeyPanel({}, escape);
  assert.equal((empty.match(/—/g) || []).length >= 3, true);
  assert.ok(!empty.includes('وصلت الهدف'), 'no data is never reported as success');
});

test('only fixed messages come out of the YouTube return address', () => {
  assert.equal(oauthResult(new URLSearchParams('oauth_error=<script>')).message, 'حاول مرة أخرى.');
  assert.equal(oauthResult(new URLSearchParams('oauth_connected=../x')), null);
  assert.equal(oauthResult(new URLSearchParams('oauth_connected=science_ar')).channel, 'science_ar');
});

test('the team plan shows only recent reviews, in the words the team wrote', () => {
  const now = Date.parse('2027-01-02T12:00:00Z');
  const row = (payload, created_at) => ({ payload_json: JSON.stringify(payload), created_at });
  const latest = {
    khalid_channel_retro_audit: row({ pacing_and_hook_diagnosis_ar: 'البداية بطيئة', bold_challenge_for_next_council_ar: 'سؤال في أول ثانية' }, '2027-01-01T00:00:00Z'),
    salma_channel_self_audit: row({ stop_doing_immediately_ar: 'قديم' }, '2026-12-01T00:00:00Z'),
  };
  assert.deepEqual(buildTeamPlan(latest, now), { date: '2027-01-01', items: [
    { label: 'المشكلة', owner: 'خالد', text: 'البداية بطيئة' },
    { label: 'تحدي المجلس', owner: 'خالد', text: 'سؤال في أول ثانية' },
  ] });
  assert.equal(buildTeamPlan({}, now), null);
  const html = journeyPanel({ teamPlan: { date: '2027-01-01', items: [{ label: 'نوقف', owner: 'سلمى', text: '<b>x</b>' }] } }, (s) => String(s).replaceAll('<', '&lt;'));
  assert.ok(html.includes('&lt;b>x') && !html.includes('<b>x'));
});
