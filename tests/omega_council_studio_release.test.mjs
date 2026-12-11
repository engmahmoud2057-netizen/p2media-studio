import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { cairoNow, ensureCreatorTables } from '../functions/_creator-core.js';
import { generateEpisodeWithAgents, onRequest } from '../functions/api/episodes.js';

async function fixture() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    async batch(statements) { for (const statement of statements) await statement.run(); },
    prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    },
  };
  await ensureCreatorTables(DB);
  const { date, iso } = cairoNow();
  // Existing legacy, same-day D1 record appears executable but has no receipt.
  sql.prepare(`INSERT INTO creator_meetings
    (id,channel_id,meeting_date,meeting_slot,live_stats_json,outliers_json,decision_json,model_used,created_at)
    VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', '{}', '[]', ?, 'legacy_claim', ?)`)
    .run('CMTG-existing', date, JSON.stringify({ today_primary_slot: { topic_ar: 'موضوع سابق' }, studio_release_approved: true }), iso);
  async function request(path, body) {
    return onRequest({
      request: new Request('https://fixture.invalid/api/episodes' + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'x-founder-token': 'offline' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env: { DB, FOUNDER_AUTH_TOKEN: 'offline', P2MEDIA_RUNTIME_ENV: 'production' },
    });
  }
  return { DB, sql, request };
}

test('production direct or API generation cannot consume Council without a trusted release or fall back to a static topic', async t => {
  const f = await fixture();
  const network = t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const manualFast = await generateEpisodeWithAgents({ DB: f.DB, P2MEDIA_RUNTIME_ENV: 'production' }, {
    channelId: 'tamanina_space', fastOnDemand: true, topic: 'a topic cannot override autonomous intent',
  });
  assert.equal(manualFast.status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  for (const payload of [
    { meeting_id: 'CMTG-existing' },
    { meeting_id: 'CMTG-existing', topic: 'still linked to a meeting', studio_release_approved: true },
    { topic: '' },
    { topic: 'forced provider', strict_hydrogen: true },
  ]) {
    const response = await f.request('', { action: 'generate', channel_id: 'tamanina_space', ...payload });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  }
  const get = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal(get.status, 409);
  assert.equal((await get.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_episodes').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_meetings').get().n, 1);
  assert.equal(network.mock.calls.length, 0);
});

test('a previously queued production episode still reaches Studio without a new Council run', async t => {
  const f = await fixture();
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const { iso } = cairoNow();
  f.sql.prepare(`INSERT INTO creator_episodes
    (id,channel_id,meeting_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at)
    VALUES ('CSEP-existing','tamanina_space','CMTG-existing','عنوان','مقدمة','وصف','{}','{}','{}','ypp_approved_ready_to_render',?,?)`)
    .run(iso, iso);
  const get = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal(get.status, 200);
  assert.equal((await get.json()).episode.id, 'CSEP-existing');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_episodes').get().n, 1);
  f.sql.exec("UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'p2tech_yt'");
  const wrongChannel = await f.request('?next_for_studio=true&channel_id=p2tech_yt&episode_id=CSEP-existing');
  assert.equal(wrongChannel.status, 404);
  const pausedZozo = await f.request('?next_for_studio=true&channel_id=zozo_crew&episode_id=CSEP-existing');
  assert.equal((await pausedZozo.json()).status, 'STUDIO_CHANNEL_NOT_ACTIVE');
  f.sql.exec("UPDATE creator_episodes SET youtube_video_id = 'already-published' WHERE id = 'CSEP-existing'");
  const alreadyPublished = await f.request('?next_for_studio=true&channel_id=tamanina_space&episode_id=CSEP-existing');
  assert.equal(alreadyPublished.status, 404);
  f.sql.exec("UPDATE creator_episodes SET youtube_video_id = NULL WHERE id = 'CSEP-existing'");
  f.sql.prepare("INSERT INTO creator_production_state (episode_id, channel_id, state, updated_at) VALUES (?, ?, 'CANCELLED', ?)")
    .run('CSEP-existing', 'tamanina_space', iso);
  const cancelled = await f.request('?next_for_studio=true&channel_id=tamanina_space&episode_id=CSEP-existing');
  assert.equal(cancelled.status, 404);
  const noEligible = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal((await noEligible.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
});
