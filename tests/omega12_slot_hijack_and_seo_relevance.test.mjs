import test from 'node:test';
import assert from 'node:assert/strict';

import {
  filterTasksForSlotTopic,
  extractApprovedAgt08Title,
} from '../functions/_domain/media/episode-pure-policies.js';
import { extractAgt08SeoPackage } from '../functions/_application/media/episode-metadata-and-guards.js';
import { compileWorkdayStudioHandoff } from '../functions/_r003-handoff-bridge.js';
import { isCompetitorVideoEligibleForChannel } from '../functions/_domain/analytics/competitor-scout-policies.js';
import { researchLiveTagsAndHashtags } from '../functions/_infrastructure/providers/gemini-creator-and-trends-gateway.js';

test('Senior Regression #1 (2027-01-02 live hijack): Mislabeled slot="primary" AGT-08 & AGT-16 tasks carrying secondary topic NEVER lock primary or bleed into primary SEO/handoff', () => {
  const primaryTopic = 'دعاء خفي يغير يومك قبل أن تبدأ';
  const secondaryTopic = 'موقف بسيط يعيد صلة رحم مقطوعة بصمت';

  const mtgDec = {
    today_primary_slot: { topic_ar: primaryTopic, hook_ar: 'كلمة واحدة تقولها قبل الفجر تغير كل شيء' },
    today_secondary_slot: { topic_ar: secondaryTopic, hook_ar: 'سكوتك قد يصلح ما كسره الكلام لسنوات' },
  };

  // Exact reproduction of live 2027-01-02 D1 workday tasks where planner mislabeled secondary tasks as slot="primary"
  const completedTasks = [
    {
      id: 'OMG-TSK-WD-AGT-04-2',
      data: {
        ordinal: 2,
        owner_role_id: 'AGT-04',
        slot: 'primary',
        task_ar: 'كتابة سيناريو قصير عن دعاء خفي يغير اليوم قبل بدايته.',
        artifact: {
          employee_id: 'AGT-04',
          text_ar: 'سيناريو: دعاء خفي قبل الفجر يفتح لك أبواب الطمأنينة والرزق.',
        },
      },
    },
    {
      id: 'OMG-TSK-WD-AGT-16-3',
      data: {
        ordinal: 3,
        owner_role_id: 'AGT-16',
        slot: 'primary', // MISLABELED! Content is 100% secondary topic
        task_ar: 'تصميم قصة واقعية عن إصلاح علاقة عائلية مقطوعة بصمت.',
        reason_ar: 'تنفيذ اقتراح المجلس الثاني حول صلة الرحم بصمت.',
        artifact: {
          employee_id: 'AGT-16',
          text_ar: 'قصة عن أخين وموقف بسيط يعيد صلة رحم مقطوعة بصمت بدون كلام.',
        },
      },
    },
    {
      id: 'OMG-TSK-WD-AGT-08-5',
      data: {
        ordinal: 5,
        owner_role_id: 'AGT-08',
        slot: 'primary', // MISLABELED! Structured output is 100% secondary title & tags
        task_ar: 'بحث عن كلمات مفتاحية وهاشتاجات للعنوان المختار.',
        artifact: {
          employee_id: 'AGT-08',
          slot_id: 'primary',
          structured: {
            schema_version: 'p2media.handoff.v1',
            role: 'AGT-08',
            slot_id: 'primary',
            approved_title_ar: secondaryTopic,
            youtube_tags: ['صلة رحم', 'إصلاح علاقات', 'قطيعة عائلية'],
            youtube_hashtags: ['#صلة_الرحم', '#shorts'],
          },
          text_ar: `العنوان المعتمد: «${secondaryTopic}»`,
        },
      },
    },
    {
      id: 'OMG-TSK-WD-AGT-01-8',
      data: {
        ordinal: 8,
        owner_role_id: 'AGT-01',
        review: true,
        artifact: {
          employee_id: 'AGT-01',
          text_ar: 'موافقة المجلس على الخانتين مع الالتزام بالضوابط.',
        },
      },
    },
  ];

  // 1) filterTasksForSlotTopic MUST drop mislabeled AGT-16-3 & AGT-08-5 while keeping AGT-04-2 and critical gate AGT-01-8!
  const filteredPrimary = filterTasksForSlotTopic(completedTasks, {
    slot: 'primary',
    slotTopicAr: primaryTopic,
    siblingTopicAr: secondaryTopic,
  });
  const keptIds = filteredPrimary.map((t) => t.id);
  assert.ok(keptIds.includes('OMG-TSK-WD-AGT-04-2'), 'Primary AGT-04 task MUST be preserved');
  assert.ok(keptIds.includes('OMG-TSK-WD-AGT-01-8'), 'Critical gate AGT-01 review MUST be preserved');
  assert.ok(!keptIds.includes('OMG-TSK-WD-AGT-16-3'), 'Mislabeled secondary AGT-16 task MUST be excluded from primary');
  assert.ok(!keptIds.includes('OMG-TSK-WD-AGT-08-5'), 'Mislabeled secondary AGT-08 task MUST be excluded from primary');

  // 2) extractApprovedAgt08Title MUST NEVER lock primary onto the mislabeled sibling title or an already-published title!
  const lockedPrimary = extractApprovedAgt08Title(completedTasks, { topic_ar: primaryTopic }, {
    slot: 'primary',
    siblingTopicAr: secondaryTopic,
    recentTitles: [secondaryTopic],
  });
  assert.equal(lockedPrimary, '', 'Mislabeled / already-published secondary title MUST NOT lock primary slot');

  // Even without siblingTopicAr, already-published recentTitles MUST block duplicate title lock!
  const blockedByRecent = extractApprovedAgt08Title(completedTasks, { topic_ar: secondaryTopic }, {
    slot: 'primary',
    recentTitles: [secondaryTopic],
  });
  assert.equal(blockedByRecent, '', 'Already-published title in recentTitles MUST NEVER be re-locked');

  // 3) extractAgt08SeoPackage MUST NOT bleed secondary "صلة رحم" tags into primary!
  const primarySeo = extractAgt08SeoPackage(completedTasks, {
    channelId: 'tamanina_space',
    channelName: 'مساحة طمأنينة',
    topicAr: primaryTopic,
    slot: 'primary',
    siblingTopicAr: secondaryTopic,
    pTamSeo: { youtube_tags: ['دعاء الصباح', 'دعاء خفي'], youtube_hashtags: ['#دعاء_الصباح', '#طمأنينة_القلب'] },
  });
  assert.ok(!primarySeo.youtube_tags.some((t) => /صلة رحم|قطيعة عائلية/.test(t)), `Secondary tags bled into primary: ${JSON.stringify(primarySeo.youtube_tags)}`);

  // 4) compileWorkdayStudioHandoff MUST exclude mislabeled sibling tasks from primary specialist brief!
  const handoff = compileWorkdayStudioHandoff({
    completedTasks,
    mtgDec,
    slot: 'primary',
  });
  assert.ok(handoff.specialist_brief_ar.includes('دعاء خفي'), 'Primary specialist brief MUST include primary AGT-04 draft');
  assert.ok(!handoff.specialist_brief_ar.includes('قطيعة عائلية'), 'Mislabeled secondary AGT-08 tags MUST NOT appear in primary handoff');
  assert.ok(!handoff.specialist_brief_ar.includes('صلة رحم مقطوعة بصمت'), 'Mislabeled secondary title MUST NOT appear in primary handoff');
});

test('Senior Regression #2 (live OAuth SEO quality): uses order=relevance + full 5-word topic query, blocks Trump news & قراءة الأبراج, and strips trailing Arabic commas', async (t) => {
  assert.equal(
    isCompetitorVideoEligibleForChannel({
      title: 'حظك اليوم وتوقعات الفلك',
      channel_title: 'قراءة الأبراج',
      description: 'قراءة الأبراج اليومية',
      default_language: 'ar',
    }, { channelId: 'tamanina_space' }).eligible,
    false,
    'Horoscope channel "قراءة الأبراج" MUST be rejected by eligibility guard',
  );

  let capturedSearchUrl = '';
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    if (u.includes('suggestqueries.google.com')) {
      return Response.json(['دعاء', ['دعاء خفي يغير يومك']]);
    }
    if (u.includes('youtube/v3/search')) {
      capturedSearchUrl = u;
      return Response.json({ items: [{ id: { videoId: 'trumpVid01' } }, { id: { videoId: 'horoVid02' } }, { id: { videoId: 'goodVid03' } }] });
    }
    if (u.includes('youtube/v3/videos')) {
      return Response.json({
        items: [
          {
            id: 'trumpVid01',
            snippet: {
              title: 'فيديو من 2018 يعيد الجدل حول سلوك ترمب في موقف بسيط',
              channelTitle: 'لحظة بلحظة',
              description: 'أخبار أمريكا #ترمب #دونالد_ترمب #المظلة',
              defaultLanguage: 'ar',
              tags: ['ترمب', 'دونالد ترمب', 'أخبار أمريكا'],
            },
            statistics: { viewCount: '42000', likeCount: '160' },
          },
          {
            id: 'horoVid02',
            snippet: {
              title: 'دعاء خفي لبرجك اليوم في الصباح',
              channelTitle: 'قراءة الأبراج',
              description: 'قراءة الأبراج #الأبراج #دعاء_الصباح',
              defaultLanguage: 'ar',
              tags: ['قراءة الأبراج', 'دعاء خفي'],
            },
            statistics: { viewCount: '50000', likeCount: '800' },
          },
          {
            id: 'goodVid03',
            snippet: {
              title: 'دعاء خفي قبل الفجر يغير يومك كله ويجلب السكينة',
              channelTitle: 'نفحات الفجر',
              description: 'تأمل صباحي في #دعاء_الفجر و #سكينة_القلب',
              defaultLanguage: 'ar',
              tags: ['دعاء خفي،', 'دعاء الفجر،', 'سكينة القلب'],
            },
            statistics: { viewCount: '95000', likeCount: '6200' },
          },
        ],
      });
    }
    return new Response(null, { status: 404 });
  });

  const seo = await researchLiveTagsAndHashtags(
    { YOUTUBE_API_KEY: 'yt-key-fixture' },
    {
      topicAr: 'دعاء خفي يغير يومك قبل أن تبدأ',
      channel: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
      format: 'short',
      skipAiSeo: true,
    },
  );
  assert.ok(capturedSearchUrl.includes('order=relevance'), `Search MUST use order=relevance: ${capturedSearchUrl}`);
  assert.ok(decodeURIComponent(capturedSearchUrl).includes('دعاء خفي يغير يومك قبل'), `Search MUST keep 5-word topic query: ${decodeURIComponent(capturedSearchUrl)}`);
  assert.ok(!seo.competitor_tags.includes('ترمب'), `Off-topic Trump news tag leaked: ${JSON.stringify(seo.competitor_tags)}`);
  assert.ok(!seo.competitor_tags.includes('قراءة الأبراج'), `Horoscope tag leaked: ${JSON.stringify(seo.competitor_tags)}`);
  assert.ok(!seo.competitor_hashtags.includes('#ترمب'), `Off-topic Trump hashtag leaked: ${JSON.stringify(seo.competitor_hashtags)}`);
  assert.deepEqual(seo.competitor_tags, ['دعاء خفي', 'دعاء الفجر', 'سكينة القلب'], 'Valid tags must be preserved with trailing Arabic commas stripped');
  assert.deepEqual(seo.competitor_hashtags, ['#دعاء_الفجر', '#سكينة_القلب']);
});
