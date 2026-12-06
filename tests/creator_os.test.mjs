import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_COMEDY_CLICHE_BANLIST,
  CREATOR_AGENTS_10,
  GEMINI_MODELS,
  GOLD_CAIRO_SITCOM_EXAMPLES,
  TASK_HELPER_PODS,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
  computeYppProgress,
  evaluateAlgorithmAudienceFit,
  formatHelperPodBrief,
  loadAgentMemoryContext,
  recordAgentMemory,
  runYppMonetizationAudit,
  researchLiveTagsAndHashtags,
} from '../functions/_creator-core.js';
import {
  remediateBlockedEpisodes,
  selfHealEpisodeForYpp,
  truncateOnWordBoundary,
} from '../functions/api/episodes.js';

test('CreatorOS registers all 14 specialized agents including AGT-14 Khaled Hostile Cairo Street Comedy Critic', () => {
  assert.equal(CREATOR_AGENTS_10.length, 14);
  const ids = CREATOR_AGENTS_10.map((a) => a.id);
  assert.deepEqual(ids, ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-09', 'AGT-10', 'AGT-11', 'AGT-12', 'AGT-13', 'AGT-14']);
  assert.ok(AI_COMEDY_CLICHE_BANLIST.includes('يا عباقرة'));
  assert.ok(GOLD_CAIRO_SITCOM_EXAMPLES.includes('بندق'));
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

test('Pre-render gate blocks 16-second script labeled long and profanity, then self-heals to short + ad-safe', async () => {
  const channel = { id: 'zozo_crew', audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG', ypp_status: 'active' };
  const seo = { youtube_hashtags: ['#عائلة_زوزو', '#قطط'], youtube_tags_chars: 180 };
  const badEp = {
    title_ar: 'فضيحة الموبايل الساعة ٣ الفجر!',
    hook_ar: 'بندق وسمبو اتقفشوا قدام الموبايل!',
    description_ar: 'موقف كوميدي مصري',
    script: {
      scenes: [
        { character: 'سمبو', video_query: 'black cat hallway', voiceover: 'بسرعة افتح الباسوورد!' },
        { character: 'بندق', video_query: 'orange cat phone', voiceover: 'خمس أصفار يا ذكي!' },
        { character: 'زوزو', video_query: 'calico cat staring', voiceover: 'بتفتشوا في موبايلي يا عيال الكلب؟' },
        { character: 'توتة', video_query: 'siamese cat shocked', voiceover: 'اشتركوا قبل ما ننطرد!' },
      ],
    },
  };
  const audit = runYppMonetizationAudit({ channel, episode: { ...badEp, format: 'long', seo }, recentTitles: [] });
  assert.equal(audit.can_auto_publish, false);
  assert.equal(audit.checks.find((c) => c.code === 'FORMAT_DURATION_FIT').passed, false);
  assert.equal(audit.checks.find((c) => c.code === 'AD_FRIENDLY').passed, false);

  const healed = await selfHealEpisodeForYpp({}, {
    channel,
    episodeData: badEp,
    format: 'long',
    seo,
    recentTitles: [],
    yppReport: audit,
  });
  assert.equal(healed.resolvedFormat, 'short');
  assert.equal(healed.yppReport.can_auto_publish, true);
  assert.ok(!healed.episodeData.script.scenes[2].voiceover.includes('عيال الكلب'));
});

test('Closed-loop QA remediation fixes AGT-11 blocked episode and requeues it as remediated_ready_to_rerender', async () => {
  const updates = [];
  const fakeDb = {
    prepare(sql) {
      return {
        async run() {
          return { success: true };
        },
        bind(...args) {
          return {
            async run() {
              if (sql.startsWith('UPDATE creator_episodes')) updates.push(args);
              return { success: true };
            },
            async all() {
              if (sql.includes('qa_blocked_needs_fix')) {
                return {
                  results: [{
                    id: 'EP-TESTQA1',
                    channel_id: 'zozo_crew',
                    format: 'long',
                    title_ar: 'اختبار ليلى',
                    remediation_count: 0,
                    qa_report_json: JSON.stringify({ score: 72, issues: ['تأثير الفم المركب يبدو رقمياً بعض الشيء'] }),
                    script_json: JSON.stringify({
                      scene_theme: 'cctv_3am',
                      visual_engine: 'cinematic_ai_scenes',
                      use_lip_sync: true,
                      scenes: [
                        { character: 'سمبو', visual_source: 'ai_scene', use_lip_sync: true, voiceover: 'سمبو: قطعوا النت!' },
                        { character: 'بندق', visual_source: 'ai_scene', use_lip_sync: true, voiceover: 'الراوتر فصل!' },
                      ],
                    }),
                  }],
                };
              }
              return { results: [] };
            },
          };
        },
      };
    },
    async batch() { return []; },
  };
  const res = await remediateBlockedEpisodes({ DB: fakeDb }, { channelId: 'zozo_crew', maxRemediations: 1 });
  assert.equal(res.remediated_count, 1);
  assert.equal(res.remediated[0].new_format, 'short');
  assert.equal(res.remediated[0].new_visual_engine, 'real_video_broll');
  assert.equal(res.remediated[0].new_use_lip_sync, false);
  assert.equal(res.remediated[0].new_status, 'remediated_ready_to_rerender');
  assert.equal(updates.length, 1);
});

test('Egyptian Identity Guard blocks formal Fusha textbook titles & Gulf drift on Zozo and self-heals to Egyptian comedy', async () => {
  const ch = { id: 'zozo_crew', audience_mode: 'NOT_MADE_FOR_KIDS', subscribers: 5000, country_code: 'EG', default_dialect: 'egyptian', ypp_status: 'active' };
  // Even at 5,000 subscribers, Zozo stays strictly Egyptian per Founder mandate
  const fit = evaluateAlgorithmAudienceFit({ channel: ch, proposedDialect: 'gulf', format: 'short', topicAr: 'موقف قطط' });
  assert.equal(fit.approved_dialect, 'egyptian');
  assert.equal(fit.overridden, true);

  const fushaEp = {
    title_ar: 'كيف تتجنب الإفلاس بسبب أجهزة المنزل الذكية؟',
    hook_ar: 'سمبو ولّع المطبخ وبندق أغمى عليه من الفاتورة',
    description_ar: 'فيديو كوميدي مصري للقطط في الشقة',
    format: 'short',
    seo: { youtube_hashtags: ['#shorts', '#عائلة_زوزو'], youtube_tags_chars: 180 },
    script: {
      scenes: [
        { character: 'زوزو', video_query: 'calico cat room', voiceover: 'راعي البيت جاب مكنسة روبوت يا بساس!' },
        { character: 'سمبو', video_query: 'black cat sneaking', voiceover: 'هخربها قبل الفجر!' },
        { character: 'بندق', video_query: 'orange cat scared', voiceover: 'استنى بس أنا خايف!' },
        { character: 'توتة', video_query: 'siamese cat laughing', voiceover: 'اشتركوا عشان تشوفوا الكارثة!' },
      ],
    },
  };
  const audit = runYppMonetizationAudit({ channel: ch, episode: fushaEp, recentTitles: [] });
  assert.equal(audit.can_auto_publish, false);
  const idCheck = audit.checks.find((c) => c.code === 'EGYPTIAN_IDENTITY');
  assert.equal(idCheck?.passed, false);

  const healed = await selfHealEpisodeForYpp({}, {
    channel: ch,
    episodeData: fushaEp,
    format: 'short',
    seo: fushaEp.seo,
    recentTitles: [],
    yppReport: audit,
  });
  assert.ok(!healed.episodeData.title_ar.startsWith('كيف تتجنب'));
  assert.ok(!healed.episodeData.script.scenes[0].voiceover.includes('راعي البيت'));
  assert.ok(!healed.episodeData.script.scenes[0].voiceover.includes('بساس'));
  assert.equal(healed.yppReport.can_auto_publish, true);
});

test('Agent brain uses gemini-4-hydrogen primary model and persistent D1 memory saves, updates & reloads lessons', async () => {
  assert.equal(GEMINI_MODELS[0], 'gemini-4-hydrogen');
  assert.equal(GEMINI_MODELS[1], 'gemini-4-neon');
  assert.ok(!GEMINI_MODELS.includes('gemini-2.5-flash'));
  assert.ok(!GEMINI_MODELS.includes('gemini-3.5-flash-lite'));

  const store = [];
  const fakeDb = {
    prepare(sql) {
      return {
        async run() { return { success: true }; },
        bind(...args) {
          return {
            async run() {
              if (sql.includes('INSERT INTO creator_agent_memory')) {
                store.push({
                  id: args[0], channel_id: args[1], agent_id: args[2], memory_type: args[3],
                  title_ar: args[4], lesson_ar: args[5], importance: args[6], times_applied: 0,
                  source_episode_id: args[7], created_at: args[8], updated_at: args[9],
                });
              } else if (sql.includes('UPDATE creator_agent_memory SET lesson_ar')) {
                const row = store.find((r) => r.id === args[6]);
                if (row) { row.lesson_ar = args[0]; row.importance = args[1]; }
              }
              return { success: true };
            },
            async first() {
              if (sql.includes('FROM creator_agent_memory WHERE channel_id = ? AND title_ar = ?')) {
                return store.find((r) => r.channel_id === args[0] && r.title_ar === args[1]) || null;
              }
              return null;
            },
            async all() {
              if (sql.includes('FROM creator_agent_memory')) {
                return { results: store.filter((r) => r.channel_id === args[0]) };
              }
              return { results: [] };
            },
          };
        },
      };
    },
    async batch() { return []; },
  };

  const saved1 = await recordAgentMemory(fakeDb, {
    channelId: 'zozo_crew', agentId: 'AGT-11', memoryType: 'qa_feedback',
    titleAr: 'نجاح إخراج المطبخ', lessonAr: 'لقطات الفيديو الحقيقية نجحت بـ 95/100', importance: 9,
  });
  assert.equal(saved1.updated, false);

  // Deduplication/upsert test on same title
  const saved2 = await recordAgentMemory(fakeDb, {
    channelId: 'zozo_crew', agentId: 'AGT-11', memoryType: 'winning_pattern',
    titleAr: 'نجاح إخراج المطبخ', lessonAr: 'تحديث: لقطات الفيديو 4K + بودكاست 9:16 نجحوا بـ 95/100', importance: 10,
  });
  assert.equal(saved2.updated, true);
  assert.equal(store.length, 1);

  const loaded = await loadAgentMemoryContext(fakeDb, { channelId: 'zozo_crew', limit: 10 });
  assert.equal(loaded.items.length, 1);
  assert.ok(loaded.formatted_ar.includes('نجاح إخراج المطبخ'));
  assert.ok(loaded.formatted_ar.includes('أهمية 10/10'));
});

test('Every core task has exactly 3 specialist Gemini 4 Hydrogen helper agents (15 helpers total)', () => {
  const keys = Object.keys(TASK_HELPER_PODS);
  assert.equal(keys.length, 5);
  let totalHelpers = 0;
  for (const k of keys) {
    assert.equal(TASK_HELPER_PODS[k].length, 3, `Task ${k} must have 3 helpers`);
    for (const h of TASK_HELPER_PODS[k]) {
      assert.equal(h.model, 'gemini-4-hydrogen');
      totalHelpers++;
    }
    const brief = formatHelperPodBrief(k);
    assert.ok(brief.includes('gemini-4-hydrogen'));
    assert.ok(brief.includes(TASK_HELPER_PODS[k][0].name_ar));
  }
  assert.equal(totalHelpers, 15);
});
