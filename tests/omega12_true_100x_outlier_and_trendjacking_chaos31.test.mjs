import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  deriveUploadsPlaylistId,
  computeChannelBaselineMedianViews,
  computeOutlierRank,
  detectCrossChannelTrendWaves,
  runDailyCompetitorVideoScout,
  loadLatestMarwanCompetitorBrief,
} from '../functions/_omega-competitor-scout.js';

function makeMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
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

test('Chaos #31.1: True 100x Median Outlier catches 500K-sub sleeper channel (1,000 median -> 100,000 views = 100x), resists mean skew, and preserves legacy fallback', () => {
  // 1) Legacy fallback bit-for-bit regression guard
  const legacy = computeOutlierRank({ views: 180000, subscribers: 12000, likes: 14000, comments: 650 });
  assert.equal(legacy.outlierRatio, 15);
  assert.equal(legacy.outlierBasis, 'subscriber_fallback');

  // 2) Exact 100x post scenario: 500,000 dormant subscribers, usual median = 1,000 views
  //    (even if 1 old mega-viral video had 2,000,000 views that would skew a mean to 250k!)
  const recentUploads = [
    { id: 'V_BREAKOUT', views: 100000 }, // excluded as target video
    { id: 'V_OLD_1', views: 950 },
    { id: 'V_OLD_2', views: 1000 },
    { id: 'V_OLD_3', views: 1050 },
    { id: 'V_OLD_4', views: 1000 },
    { id: 'V_OLD_5', views: 900 },
    { id: 'V_OLD_VIRAL', views: 2000000 }, // mean would be ~334k, median stays 1,000!
  ];
  const medianViews = computeChannelBaselineMedianViews(recentUploads, { excludeVideoId: 'V_BREAKOUT' });
  assert.equal(medianViews, 1000, 'Median must resist single prior viral skew and exclude target breakout video');

  const true100x = computeOutlierRank({
    views: 100000,
    subscribers: 500000,
    channelBaselineViews: medianViews,
    likes: 7500,
    comments: 320,
  });
  assert.equal(true100x.subscriberOutlierRatio, 0.2, 'Old subscriber formula would have scored only 0.2x');
  assert.equal(true100x.outlierRatio, 100, 'True median formula must detect exact 100x breakout!');
  assert.equal(true100x.outlierBasis, 'channel_median_views');
  assert.ok(true100x.score > 110, `100x true outlier must receive high priority score, got ${true100x.score}`);
});

test('Chaos #31.2: deriveUploadsPlaylistId deterministically converts UC... -> UU... at 0 extra quota', () => {
  assert.equal(deriveUploadsPlaylistId('UCoB5AoiEPpWCSI0IWZ9b3IA'), 'UUoB5AoiEPpWCSI0IWZ9b3IA');
  assert.equal(deriveUploadsPlaylistId('UC1234567890abcdef', 'UUexplicitPlaylist9999'), 'UUexplicitPlaylist9999');
  assert.equal(deriveUploadsPlaylistId('invalid_id'), '');
});

test('Chaos #31.3: Cross-Channel Trendjacking Wave Detector distinguishes TRENDJACK_HOT (2-5 channels), SATURATING_FAST (>=6), same-channel echo (0), and English waves', () => {
  // A) 3 distinct Arabic channels succeeding on same concrete concept -> TRENDJACK_HOT
  const hotAr = detectCrossChannelTrendWaves([
    { video_id: 'V1', channel_id: 'UC_A', channel_title: 'قناة أ', title: 'موقف بر الوالدين أمام كاميرا المراقبة', views: 140000, outlier_ratio: 45 },
    { video_id: 'V2', channel_id: 'UC_B', channel_title: 'قناة ب', title: 'كاميرا المراقبة وثقت بر الوالدين في المحل', views: 95000, outlier_ratio: 28 },
    { video_id: 'V3', channel_id: 'UC_C', channel_title: 'قناة ج', title: 'دموع الابن في كاميرا المراقبة وبر الوالدين', views: 210000, outlier_ratio: 82 },
  ]);
  assert.equal(hotAr.waves.length, 1);
  assert.equal(hotAr.waves[0].wave_status, 'TRENDJACK_HOT');
  assert.equal(hotAr.waves[0].distinct_channels_count, 3);

  // B) Same channel uploading 3 parts of its own story -> MUST NOT fake a multi-channel wave!
  const sameCh = detectCrossChannelTrendWaves([
    { video_id: 'S1', channel_id: 'UC_SAME', title: 'لغز الساعة الذهبية القديمة الجزء 1', views: 80000, outlier_ratio: 20 },
    { video_id: 'S2', channel_id: 'UC_SAME', title: 'لغز الساعة الذهبية القديمة الجزء 2', views: 75000, outlier_ratio: 18 },
    { video_id: 'S3', channel_id: 'UC_SAME', title: 'لغز الساعة الذهبية القديمة الجزء 3', views: 90000, outlier_ratio: 22 },
  ]);
  assert.equal(sameCh.waves.length, 0, 'Single channel series must NEVER trigger cross-channel wave');

  // C) Generic stopwords only across 3 channels -> MUST NOT false-positive!
  const genericNoise = detectCrossChannelTrendWaves([
    { video_id: 'G1', channel_id: 'UC_1', title: 'قصة حقيقية مؤثرة في مصر عن الرزق #shorts', views: 60000, outlier_ratio: 10 },
    { video_id: 'G2', channel_id: 'UC_2', title: 'حكاية مؤثرة من الشارع المصري عن الصبر والرزق #shorts', views: 70000, outlier_ratio: 12 },
    { video_id: 'G3', channel_id: 'UC_3', title: 'موقف حقيقي في مصر عن طمأنينة القلب والرزق #shorts', views: 50000, outlier_ratio: 9 },
  ]);
  assert.equal(genericNoise.waves.length, 0, 'Generic niche/country stopwords must NEVER trigger false Trendjacking waves');

  // D) >= 6 distinct channels -> SATURATING_FAST warning!
  const saturating = detectCrossChannelTrendWaves(
    Array.from({ length: 6 }, (_, i) => ({
      video_id: `SAT_${i}`,
      channel_id: `UC_SAT_${i}`,
      channel_title: `Ch ${i}`,
      title: 'تجربة تجميد الماء المغلي في الهواء البارد',
      views: 120000,
      outlier_ratio: 15,
    })),
  );
  assert.equal(saturating.waves.length, 1);
  assert.equal(saturating.waves[0].wave_status, 'SATURATING_FAST');

  // E) English Physics channels -> TRENDJACK_HOT
  const hotEn = detectCrossChannelTrendWaves([
    { video_id: 'E1', channel_id: 'UC_EN1', channel_title: 'QuantumLab', title: 'Why Gyroscope Precession Defies Gravity', views: 300000, outlier_ratio: 60 },
    { video_id: 'E2', channel_id: 'UC_EN2', channel_title: 'Physics Spark', title: 'Spinning Gyroscope Precession Anti Gravity Trick', views: 180000, outlier_ratio: 35 },
  ]);
  assert.equal(hotEn.waves.length, 1);
  assert.equal(hotEn.waves[0].wave_status, 'TRENDJACK_HOT');
});

test('Chaos #31.4: End-to-end Marwan scout fetches UU... playlist baseline (<=7 units), computes 100x, flags TRENDJACK_HOT, and formats brief cleanly', async () => {
  const { sql, DB } = makeMemoryD1();
  const { ensureCreatorTables } = await import('../functions/_creator-core.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_forge_radar_signals (
      id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT,
      signal_kind TEXT, observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT
    );
  `);

  const geminiPrompts = [];
  const mockFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/youtube/v3/search')) {
      return Response.json({
        items: [
          { id: { videoId: 'VID_SLEEPER_100X' }, snippet: { channelId: 'UC_SLEEPER_500K_CHANNEL', title: 'أمانة سائق التاكسي مع الحقيبة المفقودة' } },
          { id: { videoId: 'VID_WAVE_PEER' }, snippet: { channelId: 'UC_PEER_20K_CHANNEL00', title: 'حكاية سائق التاكسي ورد الحقيبة المفقودة' } },
        ],
      });
    }
    if (u.includes('/youtube/v3/videos') && u.includes('mostPopular')) {
      return Response.json({ items: [{ snippet: { title: 'ترند مصر اليوم' } }] });
    }
    if (u.includes('/youtube/v3/videos') && u.includes('contentDetails')) {
      return Response.json({
        items: [
          {
            id: 'VID_SLEEPER_100X',
            snippet: { channelId: 'UC_SLEEPER_500K_CHANNEL', channelTitle: 'قناة كبيرة نائمة', title: 'أمانة سائق التاكسي مع الحقيبة المفقودة', publishedAt: '2026-12-29T10:00:00Z' },
            statistics: { viewCount: '100000', likeCount: '8200', commentCount: '410' },
          },
          {
            id: 'VID_WAVE_PEER',
            snippet: { channelId: 'UC_PEER_20K_CHANNEL00', channelTitle: 'حكايات الشارع', title: 'حكاية سائق التاكسي ورد الحقيبة المفقودة', publishedAt: '2026-12-29T12:00:00Z' },
            statistics: { viewCount: '90000', likeCount: '6000', commentCount: '290' },
          },
        ],
      });
    }
    if (u.includes('/youtube/v3/channels')) {
      return Response.json({
        items: [
          { id: 'UC_SLEEPER_500K_CHANNEL', statistics: { subscriberCount: '500000' } },
          { id: 'UC_PEER_20K_CHANNEL00', statistics: { subscriberCount: '20000' } },
        ],
      });
    }
    if (u.includes('/youtube/v3/playlistItems') && u.includes('UU_SLEEPER_500K_CHANNEL')) {
      return Response.json({
        items: [
          { contentDetails: { videoId: 'VID_SLEEPER_100X' } },
          { contentDetails: { videoId: 'BASE_1' } },
          { contentDetails: { videoId: 'BASE_2' } },
          { contentDetails: { videoId: 'BASE_3' } },
          { contentDetails: { videoId: 'BASE_4' } },
        ],
      });
    }
    if (u.includes('/youtube/v3/playlistItems')) {
      return Response.json({ items: [] });
    }
    if (u.includes('/youtube/v3/videos') && u.includes('BASE_1')) {
      return Response.json({
        items: [
          { id: 'VID_SLEEPER_100X', statistics: { viewCount: '100000' } },
          { id: 'BASE_1', statistics: { viewCount: '950' } },
          { id: 'BASE_2', statistics: { viewCount: '1000' } },
          { id: 'BASE_3', statistics: { viewCount: '1050' } },
          { id: 'BASE_4', statistics: { viewCount: '1000' } },
        ],
      });
    }
    if (u.includes('/youtube/v3/commentThreads')) {
      return Response.json({ items: [{ snippet: { topLevelComment: { snippet: { textOriginal: 'الأمانة لسه بخير' } } } }] });
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      geminiPrompts.push(String(init?.body || ''));
      return Response.json({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                hook_secret_ar: 'لقطة فتح الحقيبة في أول ثانية مع سؤال صامت',
                visual_and_design_secret_ar: 'إضاءة ليلية واقعية وخط Readex Pro عريض',
                voice_and_delivery_secret_ar: 'نبرة هادئة متوترة قليلاً في البداية',
                seo_and_title_secret_ar: 'كلمات الأمانة والموقف الحقيقي رفعت النقر',
                pacing_and_twist_ar: 'مفاجأة هوية صاحب الحقيبة عند الثانية 17',
                psychological_trigger_ar: 'إعجاب فطري بالأمانة وقت الحاجة',
                why_it_succeeded_summary_ar: 'انفجر 100 ضعف متوسط القناة بسبب صدمة البداية وموجة قصص الأمانة',
                original_channel_angle_ar: 'زاوية مضافة عن أمانة الكلمة أو السر المهني قبل تشبع قصص الحقائب',
                recommended_modern_design_cue_ar: 'غلاف split_cinematic بكلمتين بارزتين فقط',
              }),
            }],
          },
        }],
      });
    }
    return new Response('not found', { status: 404 });
  };

  try {
    const res = await runDailyCompetitorVideoScout(
      DB,
      { YOUTUBE_API_KEY: 'yt-key', GEMINI_API_KEY_BACKUP: 'gem-bkp' },
      { channelId: 'tamanina_space', date: '2026-12-31', fetchImpl: mockFetch, maxWatchCount: 1 },
    );
    assert.equal(res.ok, true);
    assert.equal(res.trend_waves_detected, 1, 'Must detect cross-channel Trendjacking wave');
    assert.equal(res.trend_waves[0].wave_status, 'TRENDJACK_HOT');
    assert.equal(res.dissected[0].video_id, 'VID_SLEEPER_100X', '100x sleeper breakout must rank #1 (not 0.2x!)');
    assert.equal(res.dissected[0].outlier_ratio, 100, 'Persisted outlier_ratio must be exact 100x!');
    assert.ok(geminiPrompts[0].includes('Trendjacking') && geminiPrompts[0].includes('100x'), 'Marwan Multimodal prompt must receive 100x baseline + Trendjacking wave signal');

    const brief = await loadLatestMarwanCompetitorBrief(DB, { channelId: 'tamanina_space', limit: 2, maxChars: 960 });
    assert.ok(brief?.brief_ar.includes('100x'), `Expected 100x in brief: ${brief?.brief_ar}`);
    assert.ok(brief?.brief_ar.includes('🔥موجة 2ق'), `Expected wave badge in brief: ${brief?.brief_ar}`);
  } finally {
    sql.close();
  }
});
