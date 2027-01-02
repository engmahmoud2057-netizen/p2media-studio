import test from 'node:test';
import assert from 'node:assert/strict';

import {
  selectTopicRelevantCompetitorSeo,
  filterTopicalCompetitorTags,
} from '../functions/_domain/analytics/competitor-scout-policies.js';
import {
  extractAgt08SeoPackage,
  computeYouTubeTagsWireChars,
} from '../functions/_application/media/episode-metadata-and-guards.js';
import { runYppMonetizationAudit } from '../functions/_domain/media/creator-core-policies.js';
import { researchLiveTagsAndHashtags } from '../functions/_infrastructure/providers/gemini-creator-and-trends-gateway.js';

function createIdempotencyMockDb() {
  const store = new Map();
  return {
    store,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (/SELECT response_json FROM omega_idempotency_keys/i.test(sql)) {
                const row = store.get(args[0]);
                return row && row.status === 'COMPLETED' ? { response_json: row.response_json } : null;
              }
              return null;
            },
            async run() {
              if (/INSERT INTO omega_idempotency_keys/i.test(sql)) {
                const [key, _channelId, _corr, responseJson] = args;
                store.set(key, { status: 'COMPLETED', response_json: responseJson });
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

test('SEO Fix #1: selectTopicRelevantCompetitorSeo blocks off-topic romantic/gratitude bleed while keeping topic-matched rival signals', () => {
  const romanticLongformItem = {
    title: 'قصة مؤثرة تلامس القلب لمحة رواية عربية كاملة',
    channel_title: 'لا توجد قصص',
    competitor_tags: ['قصص حب', 'روايات رومانسية', 'لمحة', 'روايات مسموعة'],
    competitor_hashtags: ['#قصة_مؤثرة', '#لمحة', '#رواية_كاملة'],
  };
  const gratitudeShortItem = {
    title: 'نعمة تفعلها كل دقيقة ويتمنّاها غيرك عن شكر النعم',
    channel_title: 'لحظة إيمان',
    competitor_tags: ['شكر النعم', 'لحظة إيمان', 'shorts'],
    competitor_hashtags: ['#shorts', '#لحظة_إيمان', '#شكر_النعم', '#موعظة'],
  };

  // Case A: Morning routine episode must NOT inherit gratitude or romantic novel tags/hashtags!
  const morningSeo = selectTopicRelevantCompetitorSeo({
    topicAr: 'أول 10 دقايق هدوء الصباح قبل ضجيج اليوم',
    titleAr: 'أول 10 دقايق في يومك… بتحدد الباقي كله',
    ownChannelName: 'مساحة طمأنينة',
    liveCompetitorTags: ['روتين الصباح الهادئ', 'أذكار الصباح'],
    liveCompetitorHashtags: ['#هدوء_الصباح', '#shorts'],
    marwanItems: [romanticLongformItem, gratitudeShortItem],
  });
  assert.equal(morningSeo.matched_marwan_count, 0);
  assert.equal(morningSeo.skipped_offtopic_marwan_count, 2);
  assert.ok(!morningSeo.competitor_hashtags.includes('#شكر_النعم'), `Off-topic gratitude hashtag leaked: ${JSON.stringify(morningSeo.competitor_hashtags)}`);
  assert.ok(!morningSeo.competitor_hashtags.includes('#لحظة_إيمان'), `Rival brand hashtag leaked: ${JSON.stringify(morningSeo.competitor_hashtags)}`);
  assert.ok(!morningSeo.competitor_tags.includes('قصص حب'), `Romantic novel tag leaked: ${JSON.stringify(morningSeo.competitor_tags)}`);
  assert.ok(!morningSeo.competitor_tags.includes('روايات رومانسية'), `Romantic novel tag leaked: ${JSON.stringify(morningSeo.competitor_tags)}`);
  assert.deepEqual(morningSeo.competitor_hashtags, ['#هدوء_الصباح']);
  assert.deepEqual(morningSeo.competitor_tags, ['روتين الصباح الهادئ', 'أذكار الصباح']);

  // Case B: Gratitude episode SHOULD inherit topic-matched #شكر_النعم while STILL stripping rival channel brand #لحظة_إيمان!
  const gratitudeSeo = selectTopicRelevantCompetitorSeo({
    topicAr: 'نعمة التنفس وشكر النعم اليومية',
    titleAr: 'نفس واحد… كان ممكن يكون آخر نفس',
    ownChannelName: 'مساحة طمأنينة',
    marwanItems: [romanticLongformItem, gratitudeShortItem],
  });
  assert.equal(gratitudeSeo.matched_marwan_count, 1);
  assert.equal(gratitudeSeo.skipped_offtopic_marwan_count, 1);
  assert.ok(gratitudeSeo.competitor_hashtags.includes('#شكر_النعم'));
  assert.ok(!gratitudeSeo.competitor_hashtags.includes('#لحظة_إيمان'));
  assert.ok(!gratitudeSeo.competitor_tags.includes('لحظة إيمان'));

  // Standalone rival-brand & spam tag stripping
  const cleanTags = filterTopicalCompetitorTags(
    ['shorts', 'viral', 'لحظة إيمان', 'شكر النعم', 'مساحة طمأنينة', 'جملة طويلة جداً جداً أكثر من خمس كلمات تسبب تقطيع'],
    { channelTitles: ['لحظة إيمان'], ownChannelName: 'مساحة طمأنينة' },
  );
  assert.deepEqual(cleanTags, ['شكر النعم']);
});

test('SEO Fix #2: researchLiveTagsAndHashtags mines topic-matched competitors via OAuth, blocks foreign leaks, and hits 24h D1 cache on retries', async (t) => {
  const db = createIdempotencyMockDb();
  let oauthCalls = 0;
  let ytSearchCalls = 0;
  let ytVideosCalls = 0;
  let lastSearchUrl = '';

  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    if (u.includes('suggestqueries.google.com')) {
      return Response.json(['دعاء', ['دعاء الصباح المستجاب', 'دعاء يغير يومك']]);
    }
    if (u.includes('oauth2.googleapis.com/token')) {
      oauthCalls += 1;
      return Response.json({ access_token: 'mock-oauth-bearer-123' });
    }
    if (u.includes('youtube/v3/search')) {
      ytSearchCalls += 1;
      lastSearchUrl = u;
      return Response.json({ items: [{ id: { videoId: 'arVid000001' } }, { id: { videoId: 'hiVid000002' } }] });
    }
    if (u.includes('youtube/v3/videos')) {
      ytVideosCalls += 1;
      return Response.json({
        items: [
          {
            id: 'arVid000001',
            snippet: {
              title: 'دعاء خفي يفتح أبواب الرزق والسكينة #shorts',
              channelTitle: 'قناة سكينة الفجر',
              description: 'تأمل صباحي في #دعاء_الصباح و #سكينة_القلب #سكينة_الفجر #fyp',
              defaultLanguage: 'ar',
              tags: ['دعاء الصباح', 'سكينة القلب', 'قناة سكينة الفجر', 'shorts'],
            },
            statistics: { viewCount: '240000', likeCount: '18000' },
          },
          {
            id: 'hiVid000002',
            snippet: {
              title: 'पुल के पांचवें खंभे से आती दस्तक #Ramayana #indian',
              channelTitle: 'Hindi Army Stories',
              description: 'Horror story #Ramayana #IndianArmy',
              defaultLanguage: 'hi',
              tags: ['Indian Army', 'horror story'],
            },
            statistics: { viewCount: '990000', likeCount: '44000' },
          },
        ],
      });
    }
    return new Response(null, { status: 404 });
  });

  const oauthEnv = {
    TAMANINA_YOUTUBE_CLIENT_ID: 'cid',
    TAMANINA_YOUTUBE_CLIENT_SECRET: 'csec',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'rtok',
  };

  // Call #1: Cache miss -> runs OAuth + search.list(videoDuration=short) + videos.list, drops Hindi video!
  const first = await researchLiveTagsAndHashtags(oauthEnv, {
    topicAr: 'دعاء خفي يغير يومك قبل أن تبدأ',
    channel: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
    format: 'short',
    skipAiSeo: true,
    db,
    enableOAuthCompetitorMining: true,
  });
  assert.equal(oauthCalls, 1);
  assert.equal(ytSearchCalls, 1);
  assert.equal(ytVideosCalls, 1);
  assert.ok(lastSearchUrl.includes('videoDuration=short'), `Expected videoDuration=short in ${lastSearchUrl}`);
  assert.equal(first.competitor_cache_hit, false);
  assert.deepEqual(first.competitor_hashtags, ['#دعاء_الصباح', '#سكينة_القلب']);
  assert.deepEqual(first.competitor_tags, ['دعاء الصباح', 'سكينة القلب']);
  assert.ok(!first.competitor_tags.includes('Indian Army'), 'Hindi video tags must be rejected by eligibility guard');
  assert.ok(first.youtube_tags_chars > 0);

  // Call #2 (simulated writer 503 retry): MUST hit 24h D1 cache with ZERO extra YouTube quota calls!
  const second = await researchLiveTagsAndHashtags(oauthEnv, {
    topicAr: 'دعاء خفي يغير يومك قبل أن تبدأ',
    channel: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
    format: 'short',
    skipAiSeo: true,
    db,
    enableOAuthCompetitorMining: true,
  });
  assert.equal(oauthCalls, 1, 'Retry MUST NOT call OAuth again');
  assert.equal(ytSearchCalls, 1, 'Retry MUST NOT burn another 100 YouTube search units');
  assert.equal(ytVideosCalls, 1, 'Retry MUST NOT call videos.list again');
  assert.equal(second.competitor_cache_hit, true);
  assert.deepEqual(second.competitor_hashtags, ['#دعاء_الصباح', '#سكينة_القلب']);
  assert.deepEqual(second.competitor_tags, ['دعاء الصباح', 'سكينة القلب']);
});

test('SEO Fix #3: Quote-aware YouTube 500-char wire budget + real youtube_tags_chars reported to Hajar RETENTION_SEO_HYGIENE', () => {
  // 2 multi-word tags ("أ ب" = 3 + 2 quotes = 5; "ج د" = 3 + 2 quotes = 5; + 1 comma = 11)
  assert.equal(computeYouTubeTagsWireChars(['أ ب', 'ج د']), 11);
  assert.equal(computeYouTubeTagsWireChars(['shorts', 'دعاء الصباح']), 6 + 1 + 11 + 2);

  // Stress test with 15 long multi-word tags (~38 chars each -> >600 wire chars if unchecked!)
  const longTags = Array.from({ length: 15 }, (_, i) => `كلمة بحثية مصرية طويلة رقم ${i + 1} لليوتيوب`);
  const pkg = extractAgt08SeoPackage([], {
    channelId: 'tamanina_space',
    channelName: 'مساحة طمأنينة',
    titleAr: 'دعاء خفي يغير يومك قبل أن تبدأ',
    topicAr: 'دعاء الصباح',
    descriptionAr: 'وقفة صباحية هادئة #دعاء_الصباح #طمأنينة_القلب #shorts',
    pTamSeo: {
      youtube_tags: longTags,
      youtube_hashtags: ['#دعاء_الصباح', '#طمأنينة_القلب', '#shorts', '#مساحة_طمأنينة'],
    },
  });
  assert.ok(pkg.youtube_tags_chars > 0, 'extractAgt08SeoPackage MUST return real youtube_tags_chars');
  assert.equal(pkg.youtube_tags_chars, computeYouTubeTagsWireChars(pkg.youtube_tags));
  assert.ok(pkg.youtube_tags_chars <= 460, `Wire chars exceeded safe ceiling 460: ${pkg.youtube_tags_chars}`);

  // Hajar RETENTION_SEO_HYGIENE MUST compute wire chars even when youtube_tags_chars is omitted on a legacy payload
  const bloatedReport = runYppMonetizationAudit({
    channel: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
    episode: {
      format: 'short',
      title_ar: 'دعاء خفي يغير يومك قبل أن تبدأ',
      hook_ar: 'دعاء واحد قبل ما تبدأ يومك بيغير كل حاجة',
      description_ar: 'وقفة صباحية هادئة',
      seo: {
        youtube_tags: longTags,
        youtube_hashtags: ['#دعاء_الصباح', '#طمأنينة_القلب', '#shorts'],
      },
      script: { scenes: [{ voiceover: 'نص تجريبي قصير' }, { voiceover: 'نص تجريبي ثان' }] },
    },
  });
  const hygieneCheck = bloatedReport.checks.find((c) => c.code === 'RETENTION_SEO_HYGIENE');
  assert.equal(hygieneCheck?.passed, false, 'Oversized wire tags (>490) MUST fail RETENTION_SEO_HYGIENE even without precomputed youtube_tags_chars');
});
