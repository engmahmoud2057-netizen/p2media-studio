import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  collectOfficialShortsIntelligence,
  ensureAudienceIntelligenceTables,
  OFFICIAL_SHORTS_WINDOW_SOURCE,
} from '../functions/_audience-intelligence.js';
import { syncLiveYouTubeChannelStats } from '../functions/api/channels.js';
import {
  buildVerifiedOperationalContextForDecisions,
  filterRelevantSignalsForChannel,
  syncAutonomousOperationalFreshness,
  syncInstitutionalRadarsAndCompetitiveSensors,
} from '../functions/_omega-autonomous-institution.js';

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() {
          return sql.prepare(query).get(...args) || null;
        },
        async all() {
          return { results: sql.prepare(query).all(...args) };
        },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { sql, DB };
}

async function seedBatch1Db() {
  const { sql, DB } = makeD1();
  await ensureCreatorTables(DB);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { sql.exec(stmt.sql); } catch { /* idempotent additive migration */ }
  }
  await ensureOmegaTables(DB);
  await ensureAudienceIntelligenceTables(DB);
  sql.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1, youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA' WHERE id = 'tamanina_space';
    UPDATE creator_channels SET auto_pilot_enabled = 0, youtube_channel_id = 'UCVoin1SjeWKxNMf4RGuq7PA' WHERE id = 'zozo_crew';
    UPDATE creator_channels SET auto_pilot_enabled = 0, youtube_channel_id = 'UCp2techChannel123456789' WHERE id = 'p2tech_yt';
  `);
  return { sql, DB };
}

test('Batch 1 Section 01: collectOfficialShortsIntelligence recovers tamanina_space Shorts via verified video IDs fallback when creatorContentType returns empty', async () => {
  const { sql, DB } = await seedBatch1Db();
  const prevFetch = globalThis.fetch;
  const seenUrls = [];
  try {
    sql.exec(`
      INSERT INTO creator_episodes (id, channel_id, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, format, publish_status, youtube_video_id, created_at, updated_at)
      VALUES
        ('EP-TAM-S1', 'tamanina_space', 'آية تطمئن قلبك', 'هل قلبك متعب؟', 'وصف قصير', '{}', '{}', '{}', 'short', 'published_youtube_verified', 'ZB1835Dyh_0', '2026-12-15T12:00:00Z', '2026-12-15T12:00:00Z'),
        ('EP-TAM-S2', 'tamanina_space', 'راحة البال عند الفجر', 'اسمع هذه الآية', 'وصف قصير', '{}', '{}', '{}', 'short', 'published_youtube_verified', 'r0Z_zW8ubws', '2026-12-14T12:00:00Z', '2026-12-14T12:00:00Z'),
        ('EP-TAM-L1', 'tamanina_space', 'حلقة طويلة لا تدخل شورتس', 'مقدمة طويلة', 'وصف طويل', '{}', '{}', '{}', 'long', 'published_youtube_verified', 'LongVid0001', '2026-12-14T12:00:00Z', '2026-12-14T12:00:00Z'),
        ('EP-ZOZO-S1', 'zozo_crew', 'شورت زوزو معزول', 'مغامرة زوزو', 'وصف زوزو', '{}', '{}', '{}', 'short', 'published_youtube_verified', 'ZozoVid0001', '2026-12-14T12:00:00Z', '2026-12-14T12:00:00Z');
    `);

    globalThis.fetch = async (url) => {
      const u = String(url);
      seenUrls.push(u);
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'test-oauth-token' }), { status: 200 });
      }
      // Primary creatorContentType query returns HTTP 400 on newer Shorts channel
      if (u.includes('dimensions=video%2CcreatorContentType')) {
        return new Response('creatorContentType unavailable', { status: 400 });
      }
      // Fallback verified-Short-IDs query MUST remain strictly channel-scoped and exclude long-form & other channels
      if (u.includes('dimensions=video&') && u.includes('filters=')) {
        assert.match(u, /ids=channel%3D%3DUCoB5AoiEPpWCSI0IWZ9b3IA|ids=channel==UCoB5AoiEPpWCSI0IWZ9b3IA/);
        assert.ok(u.includes('ZB1835Dyh_0') && u.includes('r0Z_zW8ubws'));
        assert.ok(!u.includes('LongVid0001'), 'Must NEVER include long-form videos');
        assert.ok(!u.includes('ZozoVid0001'), 'Must NEVER leak zozo_crew videos');
        return new Response(JSON.stringify({
          columnHeaders: [
            { name: 'video' }, { name: 'views' }, { name: 'engagedViews' },
            { name: 'averageViewDuration' }, { name: 'averageViewPercentage' },
            { name: 'shares' }, { name: 'comments' }, { name: 'subscribersGained' },
          ],
          rows: [
            ['ZB1835Dyh_0', 1420, 980, 14.5, 92.4, 31, 14, 18],
            ['r0Z_zW8ubws', 860, 610, 12.1, 84.0, 12, 7, 9],
          ],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (u.includes('dimensions=insightTrafficSourceType')) {
        return new Response(JSON.stringify({ rows: [['SHORTS', 2100, 38]] }), { status: 200 });
      }
      if (u.includes('dimensions=elapsedVideoTimeRatio')) {
        return new Response(JSON.stringify({ rows: Array.from({length:100}, (_,i) => [(i+1)/100, 1.2-i/100, 0.52]) }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const sync = () => collectOfficialShortsIntelligence({
      DB,
      TAMANINA_YOUTUBE_CLIENT_ID: 'cid',
      TAMANINA_YOUTUBE_CLIENT_SECRET: 'csec',
      TAMANINA_YOUTUBE_REFRESH_TOKEN: 'rtok',
    }, {
      channelId: 'tamanina_space',
      lookbackDays: 28,
    });

    const res = await sync();
    assert.equal(res.ok, true);
    assert.equal(res.rows_persisted, 2);
    assert.equal(res.official_api_metric_availability.engagedViews, 'AVAILABLE_OFFICIAL_API');

    const rows = sql.prepare(
      `SELECT channel_id, video_id, views, engaged_views, stayed_to_watch_pct, retention_curve_json, source, evaluated_at
         FROM yt_shorts_intelligence WHERE channel_id = 'tamanina_space' ORDER BY views DESC`
    ).all();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].video_id, 'ZB1835Dyh_0');
    assert.equal(rows[0].engaged_views, 980);
    const curve = JSON.parse(rows[0].retention_curve_json);
    assert.equal(curve.length, 100);
    assert.equal(curve[0].elapsed_ratio, 0.01);
    assert.equal(curve[99].elapsed_ratio, 1);
    assert.equal(res.videos[0].stayed_status, 'STUDIO_EXPORT_REQUIRED');
    assert.equal(rows[0].stayed_to_watch_pct, null, 'UI-only stayed_to_watch_pct must remain strictly NULL (never fabricated)');
    assert.equal(rows[0].source, OFFICIAL_SHORTS_WINDOW_SOURCE);
    assert.ok(String(rows[0].evaluated_at || '').length >= 10, 'Timestamp must be persisted');
    assert.equal(seenUrls.some((u) => u.includes('dimensions=video&')), true);
    const workingFetch = globalThis.fetch;
    globalThis.fetch = async url => {
      if (String(url).includes('elapsedVideoTimeRatio')) throw new TypeError('transport unavailable');
      return workingFetch(url);
    };
    const failed = await sync();
    assert.equal(failed.ok,false);
    assert.equal(failed.rows_persisted,0);
    assert.equal(sql.prepare('SELECT retention_curve_json FROM yt_shorts_intelligence WHERE video_id=?')
      .get(rows[0].video_id).retention_curve_json,rows[0].retention_curve_json);
  } finally {
    globalThis.fetch = prevFetch;
    sql.close();
  }
});

test('Batch 1 Section 01: syncLiveYouTubeChannelStats repairs yt_recent_comments via YOUTUBE_API_KEY fallback with provenance and channel isolation', async () => {
  const { sql, DB } = await seedBatch1Db();
  const prevFetch = globalThis.fetch;
  try {
    sql.exec(`
      INSERT INTO creator_episodes (id, channel_id, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, format, publish_status, youtube_video_id, created_at, updated_at)
      VALUES ('EP-TAM-C1', 'tamanina_space', 'طمأنينة القلب', 'اسمع بقلبك', 'وصف قصير', '{}', '{}', '{}', 'short', 'published_youtube_verified', 'ZB1835Dyh_0', '2026-12-15T12:00:00Z', '2026-12-15T12:00:00Z');
    `);

    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'oauth-token-123' }), { status: 200 });
      }
      if (u.includes('googleapis.com/youtube/v3/channels')) {
        return new Response(JSON.stringify({
          items: [{
            id: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
            snippet: { title: 'مساحة طمأنينة', customUrl: '@TamaninaSpace' },
            statistics: { subscriberCount: '520', viewCount: '18400', videoCount: '12' },
            contentDetails: { relatedPlaylists: { uploads: 'UUoB5AoiEPpWCSI0IWZ9b3IA' } },
          }],
        }), { status: 200 });
      }
      if (u.includes('googleapis.com/youtube/v3/playlistItems')) {
        return new Response(JSON.stringify({
          items: [{ contentDetails: { videoId: 'ZB1835Dyh_0', videoPublishedAt: '2026-12-15T12:00:00Z' }, snippet: { title: 'طمأنينة القلب' } }],
        }), { status: 200 });
      }
      if (u.includes('googleapis.com/youtube/v3/videos')) {
        return new Response(JSON.stringify({
          items: [{ id: 'ZB1835Dyh_0', statistics: { viewCount: '1420', likeCount: '110', commentCount: '14' } }],
        }), { status: 200 });
      }
      if (u.includes('googleapis.com/youtube/v3/commentThreads')) {
        // Simulate OAuth missing force-ssl scope (HTTP 403), then succeeding with YOUTUBE_API_KEY
        if (!u.includes('key=test-yt-api-key')) {
          return new Response(JSON.stringify({ error: { code: 403, message: 'insufficientPermissions' } }), { status: 403 });
        }
        return new Response(JSON.stringify({
          items: [{
            id: 'cmt_tam_001',
            snippet: {
              videoId: 'ZB1835Dyh_0',
              topLevelComment: {
                snippet: {
                  authorDisplayName: 'Ahmed Real Name',
                  textDisplay: 'جزاكم الله خيراً على هذه السكينة تواصل معي على test@example.com',
                  likeCount: 19,
                  publishedAt: '2026-12-15T18:45:00Z',
                },
              },
            },
          }],
        }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const res = await syncLiveYouTubeChannelStats({
      DB,
      TAMANINA_YOUTUBE_CLIENT_ID: 'cid',
      TAMANINA_YOUTUBE_CLIENT_SECRET: 'csec',
      TAMANINA_YOUTUBE_REFRESH_TOKEN: 'rtok',
      TAMANINA_YOUTUBE_CHANNEL_ID: 'UCtamaninaSpace123456789',
      YOUTUBE_API_KEY: 'test-yt-api-key',
    }, 'tamanina_space');

    assert.equal(res.synced, true);
    assert.equal(res.recent_comments_count, 1);
    assert.equal(res.comments_source, 'youtube_data_v3_commentThreads_apikey');

    const comments = sql.prepare(
      `SELECT id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at
         FROM yt_recent_comments WHERE channel_id = 'tamanina_space'`
    ).all();
    assert.equal(comments.length, 1);
    assert.equal(comments[0].id, 'tamanina_space:cmt_tam_001');
    assert.equal(comments[0].published_at, '2026-12-15T18:45:00Z');
    assert.equal(comments[0].likes_count, 19);
    assert.ok(!comments[0].comment_text.includes('test@example.com'), 'PII email must be scrubbed');
    assert.ok(!String(comments[0].viewer_anon_id).includes('Ahmed'), 'Viewer identity must be anonymized');

    const zozoCount = sql.prepare(`SELECT COUNT(*) AS n FROM yt_recent_comments WHERE channel_id = 'zozo_crew'`).get().n;
    assert.equal(zozoCount, 0, 'Channel isolation must keep zozo_crew at 0 rows');
  } finally {
    globalThis.fetch = prevFetch;
    sql.close();
  }
});

test('Batch 1 Section 01: Trend Radar + Competitive Lab wire into natural daily workdays with channel isolation, relevance filtering, persistence, and zero fabrication', async () => {
  const { sql, DB } = await seedBatch1Db();
  try {
    // 1) Signal relevance filter drops irrelevant noise & cross-channel leaks while keeping niche/tooling signals
    const filtered = filterRelevantSignalsForChannel([
      { topic: 'دعاء الطمأنينة والسكينة في رمضان', source: 'google_trends_rss', relevance_score: 0.9 },
      { topic: 'Bitcoin memecoin gambling casino surge', source: 'hacker_news', relevance_score: 0.8 },
      { topic: 'مغامرات شلة زوزو والقطط', source: 'google_trends_rss', relevance_score: 0.9 },
      { topic: 'Arabic typography motion cinema with FFmpeg', source: 'github', relevance_score: 0.75 },
    ], 'tamanina_space');
    assert.equal(filtered.kept.length, 2);
    assert.equal(filtered.rejected.length, 2);

    // 2) Mock deterministic radar feeds ($0.00, 0 LLM calls) wired through syncAutonomousOperationalFreshness
    const mockFetch = async (url) => {
      const u = String(url);
      if (u.includes('trends.google.com')) {
        return new Response(`<?xml version="1.0"?><rss><channel>
          <item><title>تلاوة خاشعة للقرآن وقت الفجر</title><ht:approx_traffic>50,000+</ht:approx_traffic></item>
          <item><title>Crypto memecoin casino hype</title><ht:approx_traffic>20,000+</ht:approx_traffic></item>
        </channel></rss>`, { status: 200 });
      }
      if (u.includes('hacker-news.firebaseio.com/v0/topstories.json')) {
        return new Response(JSON.stringify([101, 102]), { status: 200 });
      }
      if (u.includes('hacker-news.firebaseio.com/v0/item/101.json')) {
        return new Response(JSON.stringify({
          id: 101,
          title: 'Open source Arabic typography cinema rendering with Playwright',
          score: 240,
          descendants: 35,
          time: Math.floor(Date.now() / 1000),
        }), { status: 200 });
      }
      if (u.includes('hacker-news.firebaseio.com/v0/item/102.json')) {
        return new Response(JSON.stringify({
          id: 102,
          title: 'Random poker betting casino app',
          score: 180,
          descendants: 20,
          time: Math.floor(Date.now() / 1000),
        }), { status: 200 });
      }
      if (u.includes('export.arxiv.org')) {
        return new Response('<feed></feed>', { status: 200 });
      }
      if (u.includes('api.github.com')) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const compSamples = [
      { channel_id: 'UCcomp1', video_id: 'v1', title: 'تلاوة هادئة للطمأنينة قبل النوم', views: 95000, channel_median_views: 18000 },
      { channel_id: 'UCcomp1', video_id: 'v2', title: 'آية قصيرة للرزق والسكينة', views: 19000, channel_median_views: 18000 },
      { channel_id: 'UCcomp1', video_id: 'v3', title: 'دعاء الفجر والهدوء', views: 17000, channel_median_views: 18000 },
    ];

    const syncRes = await syncAutonomousOperationalFreshness({ DB }, {
      channelId: 'tamanina_space',
      force: true,
      runYouTubeStats: false,
      runShortsIntelligence: false,
      runSalmaLearning: false,
      runPublicationReconciliation: false,
      runCuriosityAndExperiments: false,
      advanceExperiments: false,
      runInstitutionalRadars: true,
      competitorSamples: compSamples,
      fetchImpl: mockFetch,
    });

    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.institutional_radars.ok, true);
    assert.equal(syncRes.institutional_radars.cost_usd, 0);
    assert.equal(syncRes.institutional_radars.llm_calls_used, 0);
    assert.ok(syncRes.institutional_radars.trend_signals_persisted >= 1);
    assert.ok(syncRes.institutional_radars.competitive_outliers_persisted >= 1);
    assert.ok(syncRes.institutional_radars.trend_signals_rejected_irrelevant >= 2);

    const persistedRows = sql.prepare(
      `SELECT id, channel_id, radar_type, source, signal_kind, observed_vs_predicted, payload_json, created_at
         FROM omega_forge_radar_signals WHERE channel_id = 'tamanina_space'`
    ).all();
    assert.ok(persistedRows.some((r) => r.radar_type === 'trend_radar'));
    assert.ok(persistedRows.some((r) => r.radar_type === 'competitive_lab'));
    assert.ok(persistedRows.every((r) => r.observed_vs_predicted === 'OBSERVED' && String(r.created_at || '').length >= 10));
    assert.ok(!persistedRows.some((r) => /memecoin|poker|casino/i.test(String(r.payload_json || ''))), 'Irrelevant noise must NEVER persist');

    // 3) Paused channel zozo_crew is strictly blocked from radar sync
    const pausedRes = await syncInstitutionalRadarsAndCompetitiveSensors(DB, {}, {
      channelId: 'zozo_crew',
      fetchImpl: mockFetch,
      force: true,
    });
    assert.equal(pausedRes.skipped, true);
    assert.equal(pausedRes.status, 'CHANNEL_PAUSED_OR_INACTIVE');

    // 4) Idempotency: repeat call without force deduplicates without extra fetches
    const dedupRes = await syncInstitutionalRadarsAndCompetitiveSensors(DB, {}, {
      channelId: 'tamanina_space',
      fetchImpl: async () => { throw new Error('SHOULD_NOT_REFETCH'); },
      force: false,
    });
    assert.equal(dedupRes.ok, true);
    assert.equal(dedupRes.deduplicated, true);

    // 5) Decision context exposes channel-isolated radar & sensor evidence and NEVER fabricates empty tables
    const decisionCtx = await buildVerifiedOperationalContextForDecisions(DB, { DB }, { channelId: 'tamanina_space' });
    assert.equal(decisionCtx.channel_id, 'tamanina_space');
    assert.ok(decisionCtx.institutional_radar_signals.some((r) => r.radar_type === 'trend_radar'));
    assert.ok(decisionCtx.institutional_radar_signals.some((r) => r.radar_type === 'competitive_lab'));
    assert.equal(decisionCtx.shorts_intelligence_rows.length, 0, 'Empty shorts table must stay 0 (zero fabrication)');
    assert.equal(decisionCtx.recent_audience_comments.length, 0, 'Empty comments table must stay 0 (zero fabrication)');
  } finally {
    sql.close();
  }
});
