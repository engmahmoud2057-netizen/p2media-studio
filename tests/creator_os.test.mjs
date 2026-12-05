import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREATOR_AGENTS_10,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
  computeYppProgress,
  evaluateAlgorithmAudienceFit,
  runYppMonetizationAudit,
  researchLiveTagsAndHashtags,
} from '../functions/_creator-core.js';
import {
  selfHealEpisodeForYpp,
  truncateOnWordBoundary,
} from '../functions/api/episodes.js';

test('CreatorOS registers all 13 specialized agents including YPP Gatekeeper, Live SEO Tags, Human Telegram GM, AGT-11 QA, AGT-12 Comedy, and AGT-13 Algorithm Strategist', () => {
  assert.equal(CREATOR_AGENTS_10.length, 13);
  const ids = CREATOR_AGENTS_10.map((a) => a.id);
  assert.deepEqual(ids, ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-09', 'AGT-10', 'AGT-11', 'AGT-12', 'AGT-13']);
});

test('Zozo Canonical Character Bible locks exact appearance & voices for all 4 recurring characters', () => {
  assert.equal(ZOZO_CANONICAL_CHARACTER_BIBLE.reference_locked, true);
  assert.equal(ZOZO_CANONICAL_CHARACTER_BIBLE.voice_locked, true);
  assert.equal(ZOZO_CANONICAL_CHARACTER_BIBLE.visual_locked, true);
  assert.equal(ZOZO_CANONICAL_CHARACTER_BIBLE.characters.length, 4);
  const voiceMap = Object.fromEntries(ZOZO_CANONICAL_CHARACTER_BIBLE.characters.map((c) => [c.id, c.locked_voice]));
  assert.deepEqual(voiceMap, { zozo: 'Aoede', sambo: 'Puck', bondoq: 'Charon', tota: 'Leda' });
});

test('AGT-07 YPP Monetization Gatekeeper passes clean original adult-comedy episode and blocks Made-for-Kids or ad-unsafe content', () => {
  const cleanChannel = { audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG', ypp_status: 'growing_to_1000' };
  const cleanEpisode = {
    title_ar: 'سمبو وبندق فتحوا التلاجة الساعة 3 الفجر!',
    hook_ar: 'الساعة ٣ الفجر وسمبو فاكر محدش شايفه!',
    description_ar: 'كوميديا عائلة زوزو #shorts #قطط_مضحكة',
    format: 'short',
    seo: { youtube_hashtags: ['#shorts', '#قطط_مضحكة', '#عائلة_زوزو'], youtube_tags_chars: 180 },
    script: {
      scenes: [
        { character: 'سمبو', video_query: 'black cat night', voiceover: 'افتح التلاجة بسرعة!' },
        { character: 'بندق', video_query: 'orange cat food', voiceover: 'ريحة التونة تجنن!' },
        { character: 'زوزو', video_query: 'calico cat staring', voiceover: 'ممسوكين صوت وصورة!' },
        { character: 'توتة', video_query: 'white fluffy cat', voiceover: 'اشتركوا لسه الفضايح كتير!' },
      ],
    },
  };
  const okRes = runYppMonetizationAudit({ channel: cleanChannel, episode: cleanEpisode });
  assert.equal(okRes.score, 100);
  assert.equal(okRes.verdict, 'MONETIZATION_SAFE');
  assert.equal(okRes.can_auto_publish, true);

  // Kids-trap + Ad-unsafe episode MUST be blocked!
  const riskyEpisode = {
    ...cleanEpisode,
    title_ar: 'أغاني أطفال عن دم وقتل',
    hook_ar: 'أغاني أطفال',
  };
  const badRes = runYppMonetizationAudit({ channel: cleanChannel, episode: riskyEpisode });
  assert.equal(badRes.can_auto_publish, false);
  assert.equal(badRes.verdict, 'BLOCKED_YPP_RISK');
  assert.ok(badRes.score < 65);
});

test('AGT-08 Live SEO Tags & Hashtags Researcher produces platform-specific non-stuffed tags', async () => {
  const seo = await researchLiveTagsAndHashtags({}, {
    topicAr: 'سمبو وبندق في المطبخ الساعة 3 الفجر',
    channel: { id: 'zozo_crew', niche_ar: 'قطط مضحكة' },
    dialect: 'gulf',
    format: 'short',
  });
  assert.ok(seo.youtube_tags.length >= 6 && seo.youtube_tags.length <= 15);
  assert.ok(seo.youtube_hashtags.length <= 4);
  assert.ok(seo.tiktok_hashtags.length >= 4 && seo.tiktok_hashtags.length <= 6);
  assert.ok(seo.youtube_tags_chars < 500);
});

test('YPP progress calculator computes accurate Tier 1 (500) and Tier 2 (1,000) percentages for Zozo Family', () => {
  const p = computeYppProgress({ subscribers: 16, watch_hours_28d: 12, views_28d: 2400 });
  assert.equal(p.tier1_fan_funding.subs_pct, 3.2);
  assert.equal(p.tier2_full_ad_revenue.subs_pct, 1.6);
});

test('Full Executive Autonomy: Hager + Nour autonomously self-heal duplicate or kids-trap episodes without Founder approval', async () => {
  const channel = { audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG', ypp_status: 'active_tracking_egypt_to_1000' };
  const seo = { youtube_hashtags: ['#shorts', '#قطط_مضحكة', '#عائلة_زوزو'], youtube_tags_chars: 180 };
  const dupTitle = 'سمبو وبندق فتحوا التلاجة الساعة 3 الفجر!';
  const episodeData = {
    title_ar: dupTitle,
    hook_ar: 'أغاني أطفال وسمبو في المطبخ!',
    description_ar: 'مغامرة عائلة زوزو #shorts #قطط_مضحكة',
    script: {
      scene_theme: 'cctv_3am',
      scenes: [
        { character: 'سمبو', video_query: 'black cat night', voiceover: 'افتح التلاجة بسرعة!' },
        { character: 'بندق', video_query: 'orange cat food', voiceover: 'ريحة التونة تجنن!' },
        { character: 'زوزو', video_query: 'calico cat staring', voiceover: 'ممسوكين صوت وصورة!' },
        { character: 'توتة', video_query: 'siamese cat blue eyes', voiceover: 'اشتركوا لسه الفضايح كتير!' },
      ],
    },
  };
  const initialAudit = runYppMonetizationAudit({ channel, episode: { ...episodeData, format: 'short', seo }, recentTitles: [dupTitle] });
  assert.equal(initialAudit.can_auto_publish, false);

  const healed = await selfHealEpisodeForYpp({}, {
    channel,
    episodeData,
    format: 'short',
    seo,
    recentTitles: [dupTitle],
    yppReport: initialAudit,
  });
  assert.equal(healed.autoHealed, true);
  assert.equal(healed.yppReport.can_auto_publish, true);
  assert.ok(healed.yppReport.score >= 85);
  assert.notEqual(healed.episodeData.title_ar, dupTitle);
});

test('CTR rescue word-boundary truncation never cuts an Arabic word in half', () => {
  const res = truncateOnWordBoundary('سمبو وبندق فتحوا التلاجة ٣ الفجر بس زوزو نصبتلهم كمين رهيب جداً', 48);
  assert.ok(res.length <= 48);
  assert.ok(!res.endsWith('نصبتله'));
  assert.equal(res, 'سمبو وبندق فتحوا التلاجة ٣ الفجر بس زوزو');
});

test('AGT-13 Nadia Algorithm Strategist blocks harmful Gulf dialect split below 1,000 subscribers and enforces unified Egyptian identity', () => {
  const res = evaluateAlgorithmAudienceFit({
    channel: { subscribers: 16, country_code: 'EG', default_dialect: 'egyptian' },
    proposedDialect: 'gulf',
    format: 'short',
    topicAr: 'مقلب سمبو بالثلاجة',
  });
  assert.equal(res.overridden, true);
  assert.equal(res.approved_dialect, 'egyptian');
  assert.equal(res.verdict, 'PROTECTED_BY_NADIA');
  assert.equal(res.cohesion_score, 38);

  const ok = evaluateAlgorithmAudienceFit({
    channel: { subscribers: 16, country_code: 'EG', default_dialect: 'egyptian' },
    proposedDialect: 'egyptian',
  });
  assert.equal(ok.overridden, false);
  assert.equal(ok.approved_dialect, 'egyptian');
  assert.equal(ok.verdict, 'ALGORITHM_COHESIVE');
  assert.equal(ok.cohesion_score, 100);
});
