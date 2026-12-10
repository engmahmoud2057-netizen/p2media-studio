import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/omega-control.js';
import { cairoNow } from '../functions/_creator-core.js';
import { collectOfficialShortsIntelligence, ensureAudienceIntelligenceTables, OFFICIAL_SHORTS_WINDOW_SOURCE } from '../functions/_audience-intelligence.js';

function fixture() {
  const sql = new DatabaseSync(':memory:');
  const DB = { prepare(statement) {
    const withArgs = (args = []) => ({
      async first() { return sql.prepare(statement).get(...args) ?? null; },
      async all() { return { results: sql.prepare(statement).all(...args) }; },
      async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
    });
    return { ...withArgs(), bind: (...args) => withArgs(args) };
  }, async batch(statements) { return Promise.all(statements.map((s) => s.run())); } };
  sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER, youtube_channel_id TEXT);
    INSERT INTO creator_channels VALUES ('main',1,'UCabcdefghijklmnopqrstuv'),('other',1,null),('zozo_crew',0,null);`);
  return { sql, env: { DB, FOUNDER_AUTH_TOKEN: 'offline-test', P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true' } };
}
const ids = Array.from({ length: 6 }, (_, i) => `fixture000${i}`);
const plan = () => ({ action: 'preregister_audience_replay', channel_id: 'main',
  baseline_video_ids: ids.slice(0, 3), challenger_video_ids: ids.slice(3),
  snapshot_cairo_local: cairoNow(new Date(Date.now() - 60000)).iso, metric: 'engaged_views', min_lift_pct: 10,
  question_ar: 'سؤال الاختبار', hypothesis_ar: 'فرضية الاختبار' });
function request(env, body, authorized = true) {
  return onRequest({ request: new Request('https://example.test/api/omega-control', {
    method: 'POST', headers: authorized ? { 'x-founder-token': 'offline-test' } : {}, body: JSON.stringify(body),
  }), env });
}

test('Phase 4 real Pages entry preregisters and evaluates only a complete scoped official historical snapshot', async () => {
  const { sql, env } = fixture();
  try {
    await ensureAudienceIntelligenceTables(env.DB);
    const p = plan();
    const create = await request(env, p);
    assert.equal(create.status, 201);
    const { experiment_id } = await create.json();
    const evaluate = { action: 'evaluate_audience_replay', channel_id: 'main', experiment_id };
    const add = sql.prepare(`INSERT INTO yt_shorts_intelligence
      (id, channel_id, video_id, window_label, engaged_views, source, evaluated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const [i, id] of ids.entries()) add.run(`official-${i}`, i === 5 ? 'other' : 'main', id,
      'rolling_28d', i < 3 ? 10 : 12, OFFICIAL_SHORTS_WINDOW_SOURCE, p.snapshot_cairo_local);
    add.run('legacy', 'main', ids[5], 'rolling_28d', 999, 'youtube_analytics_v2_official', p.snapshot_cairo_local);
    add.run('different-window', 'main', ids[5], 'rolling_7d', 777, OFFICIAL_SHORTS_WINDOW_SOURCE, p.snapshot_cairo_local);
    assert.equal((await (await request(env, evaluate)).json()).code, 'COMPLETE_OFFICIAL_COHORT_UNAVAILABLE');
    sql.prepare('UPDATE yt_shorts_intelligence SET engaged_views=NULL, source=? WHERE id=?').run(OFFICIAL_SHORTS_WINDOW_SOURCE, 'legacy');
    assert.equal((await (await request(env, evaluate)).json()).code, 'COMPLETE_OFFICIAL_COHORT_UNAVAILABLE');
    sql.exec("UPDATE yt_shorts_intelligence SET engaged_views=12 WHERE id='legacy'");
    const result = await (await request(env, evaluate)).json();
    assert.equal(result.status, 'OBSERVATIONAL_REPLAY_COMPLETE');
    assert.deepEqual(result.challenger_evidence_ids, ['official-3', 'official-4', 'legacy']);
    assert.equal(result.lift_pct, 20);
    assert.equal(result.live_improvement_verified, false);
    assert.equal(result.causal_effect_verified, false);
    assert.equal(sql.prepare('SELECT outcome_json FROM omega_scientific_experiments').get().outcome_json, null);
    assert.equal((await request(env, { ...evaluate, channel_id: 'other' })).status, 404);
    sql.exec("UPDATE yt_shorts_intelligence SET evaluated_at='2000-01-01T00:00:00' WHERE id='legacy'");
    assert.equal((await (await request(env, evaluate)).json()).code, 'COMPLETE_OFFICIAL_COHORT_UNAVAILABLE');
    sql.exec("UPDATE omega_scientific_experiments SET question_ar='retrospectively altered'");
    assert.equal((await (await request(env, evaluate)).json()).code, 'REPLAY_PLAN_ALTERED');
  } finally { sql.close(); }
});

test('Phase 4 real Pages entry refuses caller scores, unauthorized, overlap, future snapshot and paused Zozo', async () => {
  const { sql, env } = fixture();
  try {
    const p = plan();
    assert.equal((await request(env, p, false)).status, 401);
    assert.equal((await request(env, { ...p, channel_id: 'zozo_crew' })).status, 403);
    assert.equal((await request(env, { ...p, success: true })).status, 400);
    assert.equal((await request(env, { ...p, challenger_video_ids: p.baseline_video_ids })).status, 400);
    assert.equal((await request(env, { ...p, snapshot_cairo_local: '2099-01-01T00:00:00' })).status, 400);
    assert.equal((await request(env, { channel_id: 'main', action: 'evaluate_audience_replay', baseline_samples: [1, 2, 3] })).status, 400);
    assert.equal((await request({ ...env, P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'false' }, p)).status, 403);
  } finally { sql.close(); }
});

test('official collector scopes requested channel, preserves 7/28-day label, and excludes long-form rows', async (t) => {
  const {sql, env} = fixture();
  Object.assign(env, { MAIN_YOUTUBE_CLIENT_ID: 'fixture', MAIN_YOUTUBE_CLIENT_SECRET: 'fixture', MAIN_YOUTUBE_REFRESH_TOKEN: 'fixture' });
  const reports = [];
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'fixture' });
    assert.equal(url.searchParams.get('ids'), 'channel==UCabcdefghijklmnopqrstuv');
    if (url.searchParams.get('dimensions') !== 'video,creatorContentType') return Response.json({ rows: [] });
    reports.push(url);
    return Response.json({ columnHeaders: ['video','creatorContentType','views','engagedViews'].map((name) => ({ name })),
      rows: [[ids[0], 'SHORTS', 13, 6], [ids[1], 'VIDEO_ON_DEMAND', 1000, 1000]] });
  });
  try {
    for (const days of [7, 28]) {
      const result = await collectOfficialShortsIntelligence(env, { channelId: 'main', lookbackDays: days });
      assert.equal(result.status, 'SHORTS_SNAPSHOT_PERSISTED');
      assert.equal(result.rows_persisted, 1);
      const { end_date, start_date } = result.date_range;
      assert.equal((Date.parse(end_date) - Date.parse(start_date)) / 864e5 + 1, days);
    }
    assert.deepEqual(sql.prepare('SELECT window_label, video_id, engaged_views, source FROM yt_shorts_intelligence ORDER BY window_label')
      .all().map((r) => Object.values(r)), [
      ['rolling_28d', ids[0], 6, OFFICIAL_SHORTS_WINDOW_SOURCE],
      ['rolling_7d', ids[0], 6, OFFICIAL_SHORTS_WINDOW_SOURCE],
    ]);
    assert.equal(reports.length, 2);
    assert.equal((await collectOfficialShortsIntelligence(env, { channelId: 'other' })).reason, 'youtube_channel_binding_missing');
  } finally { sql.close(); }
});
