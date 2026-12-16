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
  getCairoSeasonContext,
  loadAgentMemoryContext,
  recordAgentMemory,
  runYppMonetizationAudit,
  researchLiveTagsAndHashtags,
} from '../functions/_creator-core.js';
import {
  clipLongEpisodeToShorts,
  directEpisodeVisualStoryboard,
  learnFromEpisodeAnalytics,
  onRequest as episodesOnRequest,
  remediateBlockedEpisodes,
  sanitizeSpeakerSelfAttribution,
  selfHealEpisodeForYpp,
  truncateOnWordBoundary,
} from '../functions/api/episodes.js';

test('CreatorOS registers all 16 specialized agents including AGT-14 Khaled, AGT-15 Malek & AGT-16 Youssef Behavioral Psychologist', () => {
  assert.equal(CREATOR_AGENTS_10.length, 16);
  const ids = CREATOR_AGENTS_10.map((a) => a.id);
  assert.deepEqual(ids, ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-09', 'AGT-10', 'AGT-11', 'AGT-12', 'AGT-13', 'AGT-14', 'AGT-15', 'AGT-16']);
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

test('AGT-08 autocomplete-backed SEO produces platform-specific non-stuffed tags (fixture)', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(new URL(url).hostname, 'suggestqueries.google.com');
    return Response.json(['fixture', ['سمبو وبندق في المطبخ', 'مغامرات القطط المصرية']]);
  });
  const seo = await researchLiveTagsAndHashtags({}, {
    topicAr: 'سمبو وبندق في المطبخ الساعة 3 الفجر',
    channel: { id: 'zozo_crew', niche_ar: 'قطط مضحكة' },
    dialect: 'gulf',
    format: 'short',
  });
  assert.equal(seo.seo_evidence_source, 'live_autocomplete');
  assert.ok(seo.youtube_tags.length >= 6 && seo.youtube_tags.length <= 15);
  assert.ok(seo.youtube_hashtags.length <= 4);
  assert.ok(seo.tiktok_hashtags.length >= 4 && seo.tiktok_hashtags.length <= 6);
  assert.ok(seo.youtube_tags_chars < 500);
});

test('AGT-08 offline fallback does not claim research or inherit a different channel identity', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const seo = await researchLiveTagsAndHashtags({}, { topicAr: 'تأمل الكون', channel: {
    id: 'tamanina_space', name: 'طمأنينة', niche_ar: 'التأمل',
  } });
  assert.equal(seo.seo_evidence_source, 'deterministic_channel_fallback');
  assert.equal(seo.live_autocomplete_count, 0);
  assert.match(seo.seo_rationale_ar, /لم تتوفر/);
  assert.deepEqual(seo.youtube_tags, ['طمأنينة', 'التأمل', 'تأمل الكون']);
  assert.ok(!seo.youtube_hashtags.some((x) => /P2Tech|زوزو/.test(x)));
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

test('QA Auto-Rerender dispatches immediately on 1st remediation (max 1 cap) and strictly blocks 2nd auto-rerender', async () => {
  const origFetch = globalThis.fetch;
  const fetchCalls = [];
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(null, { status: 204 });
  };
  try {
    let remCount = 0;
    const fakeDb = {
      prepare(sql) {
        return {
          async run() { return { success: true }; },
          async first() { return null; },
          async all() { return { results: [] }; },
          bind(...args) {
            return {
              async run() {
                if (sql.includes('remediation_count = COALESCE(remediation_count, 0) + 1')) remCount += 1;
                return { success: true };
              },
              async first() { return null; },
              async all() {
                if (sql.includes('FROM creator_episodes')) {
                  return {
                    results: [{
                      id: 'EP-AUTORERENDER1',
                      channel_id: 'zozo_crew',
                      format: 'short',
                      title_ar: 'حلقة اختبار إعادة الرندر التلقائي',
                      remediation_count: remCount,
                      qa_report_json: JSON.stringify({ score: 86, issues: ['synthetic face/mouth warp artifact'] }),
                      script_json: JSON.stringify({
                        visual_engine: 'hybrid_per_scene',
                        use_lip_sync: true,
                        scenes: [{ character: 'توتة', visual_source: 'ai_scene', use_lip_sync: true, voiceover: 'اختبار' }],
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

    const env = {
      DB: fakeDb,
      STUDIO_BRIDGE_KEY: 'test-bridge-key',
      GITHUB_DISPATCH_TOKEN: 'ghp_test_token',
      CREATOR_TELEGRAM_BOT_TOKEN: 'tg_test_token',
      CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    };

    const makeReq = () => new Request('https://p2media-studio.pages.dev/api/episodes', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-bridge-key' },
      body: JSON.stringify({
        action: 'record_qa_feedback',
        channel_id: 'zozo_crew',
        episode_id: 'EP-AUTORERENDER1',
        publish_status: 'qa_blocked_needs_fix',
        qa_report: { score: 86, can_export_publish: false, issues: ['synthetic face/mouth warp artifact'] },
      }),
    });

    // Attempt 1: MUST dispatch 1 immediate GitHub workflow_dispatch + Telegram report
    const r1 = await episodesOnRequest({ request: makeReq(), env });
    const j1 = await r1.json();
    assert.equal(r1.status, 200);
    assert.equal(j1.auto_rerender.dispatched, true);
    assert.equal(j1.auto_rerender.attempt, 1);
    assert.equal(j1.auto_rerender.max_attempts, 1);
    const ghDispatches1 = fetchCalls.filter((c) => c.url.includes('/actions/workflows/creator_os_studio.yml/dispatches'));
    assert.equal(ghDispatches1.length, 1);
    assert.equal(ghDispatches1[0].body.inputs.episode_id, 'EP-AUTORERENDER1');
    const tgCalls1 = fetchCalls.filter((c) => c.url.includes('/sendMessage'));
    assert.equal(tgCalls1.length, 1);

    // Attempt 2: MUST NOT dispatch a 2nd automatic re-render (hard max-1 cap!)
    const r2 = await episodesOnRequest({ request: makeReq(), env });
    const j2 = await r2.json();
    assert.equal(r2.status, 200);
    assert.equal(j2.auto_rerender.dispatched, false);
    assert.equal(j2.auto_rerender.reason, 'max_1_auto_rerender_reached');
    const ghDispatches2 = fetchCalls.filter((c) => c.url.includes('/actions/workflows/creator_os_studio.yml/dispatches'));
    assert.equal(ghDispatches2.length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Speaker self-attribution sanitizer fixes 2nd-person self-vocative without altering normal character dialogue', () => {
  const { scenes, fixes_count } = sanitizeSpeakerSelfAttribution([
    { character_id: 'sambo', voiceover: 'الحق يا سمبو التكييف بيطلّع شرار!' },
    { character_id: 'zozo', voiceover: 'يا سمبو بطّل جنانك واقفل التكييف!' },
    { character_id: 'tota', voiceover: 'توتة اسكتي خالص بقى!' },
  ]);
  assert.equal(fixes_count, 2);
  assert.equal(scenes[0].voiceover, 'الحق يا جدعان التكييف بيطلّع شرار!');
  assert.equal(scenes[1].voiceover, 'يا سمبو بطّل جنانك واقفل التكييف!');
  assert.equal(scenes[2].voiceover, 'اسكتي خالص بقى!');
});

test('Cairo season context enforces Winter rules in December and Summer rules in July', () => {
  const dec = getCairoSeasonContext('2026-12-09');
  assert.equal(dec.season, 'winter');
  assert.ok(dec.guidance_ar.includes('الشتاء') && dec.guidance_ar.includes('ممنوع'));
  const jul = getCairoSeasonContext('2026-07-15');
  assert.equal(jul.season, 'summer');
  assert.ok(jul.guidance_ar.includes('الصيف'));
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

test('Agent brain uses 3.8 -> 3.7 -> 3.6 cognitive cascade and persistent D1 memory saves, updates & reloads lessons', async () => {
  assert.equal(GEMINI_MODELS[0], 'gemini-3.8-flash');
  assert.equal(GEMINI_MODELS[1], 'gemini-3.7-flash');
  assert.equal(GEMINI_MODELS[2], 'gemini-3.6-flash');
  assert.ok(!GEMINI_MODELS.includes('gemini-2.5-flash'));
  assert.ok(!GEMINI_MODELS.includes('gemini-3.5-flash-lite'));
  assert.ok(!GEMINI_MODELS.includes('gemini-3-flash-preview'));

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

test('V3.0 2-Layer Institutional Memory pins Direction Layer and BM25-ranks Episodic Ledger by Arabic relevance', async () => {
  const rows = [
    { id: 'M1', channel_id: 'zozo_crew', agent_id: 'AGT-01', memory_type: 'founder_directive', title_ar: 'دستور الشخصيات', lesson_ar: 'سمبو متختخ وجبان وتوتة شيك', importance: 10, times_applied: 5, updated_at: '2026-12-05T10:00:00Z' },
    { id: 'M2', channel_id: 'zozo_crew', agent_id: 'AGT-03', memory_type: 'analytics_lesson', title_ar: 'تحليل أزمة المكنسة', lesson_ar: 'المكنسة الروبوت جابت احتفاظ عالي', importance: 7, times_applied: 1, updated_at: '2026-12-06T08:00:00Z' },
    { id: 'M3', channel_id: 'zozo_crew', agent_id: 'AGT-03', memory_type: 'analytics_lesson', title_ar: 'تحليل الجمعية والمرتب', lesson_ar: 'نكت الجمعية وفواتير المرتب بترفع CTR في القاهرة', importance: 7, times_applied: 1, updated_at: '2026-12-06T07:00:00Z' },
  ];
  const mockDb = {
    prepare() {
      return {
        async run() { return { success: true }; },
        bind() {
          return {
            async run() { return { success: true }; },
            async all() { return { results: rows }; },
          };
        },
      };
    },
    async batch() { return []; },
  };
  const ctx = await loadAgentMemoryContext(mockDb, { channelId: 'zozo_crew', limit: 6, queryAr: 'خناقة الجمعية والمرتب في القاهرة' });
  assert.equal(ctx.direction_layer.length, 1);
  assert.equal(ctx.direction_layer[0].id, 'M1');
  assert.equal(ctx.episodic_ledger[0].id, 'M3');
  assert.ok(ctx.formatted_ar.includes('Direction Layer'));
  assert.ok(ctx.formatted_ar.includes('Episodic Ledger (BM25)'));
});

test('V3.0 Long-Form Podcast auto-clips into 3 YPP-approved Shorts and 24h Analytics Learning Loop saves drop-off lesson', async () => {
  const insertedEps = [];
  const savedMems = [];
  const longEp = {
    id: 'EP-LONG-TEST',
    channel_id: 'zozo_crew',
    meeting_id: 'CMTG-1',
    format: 'long',
    title_ar: 'مجزرة المرتب الضايع.. وسمبو باعنا عشان صباع كفتة!',
    script_json: JSON.stringify({
      visual_engine: 'podcast_lip_sync',
      scenes: [
        { character_id: 'bondoq', character: 'بندق', locked_voice: 'Charon', video_query: 'ginger cat podcast', voiceover: 'يا جدعان المرتب طار فين بالظبط؟' },
        { character_id: 'sambo', character: 'سمبو', locked_voice: 'Puck', video_query: 'black cat scared', voiceover: 'ده أنا بشم ريحة تقلية الجيران عشان أشبع!' },
        { character_id: 'tota', character: 'توتة', locked_voice: 'Leda', video_query: 'siamese cat diva', voiceover: 'بطل تمثيل الكريديت كارد لزق في إيدك!' },
        { character_id: 'zozo', character: 'زوزو', locked_voice: 'Aoede', video_query: 'calico cat angry', voiceover: 'انطق يا سمبو بدل ما أعملك حواوشي!' },
        { character_id: 'bondoq', character: 'بندق', locked_voice: 'Charon', video_query: 'ginger cat pointing', voiceover: 'إيه علبة الكفتة اللي ورا الستارة دي؟' },
        { character_id: 'sambo', character: 'سمبو', locked_voice: 'Puck', video_query: 'black cat eating', voiceover: 'دي عينة مجانية خايف على صحة صاحب البيت!' },
      ],
    }),
  };
  const mockDb = {
    prepare(sql) {
      return {
        async run() { return { success: true }; },
        bind(...args) {
          return {
            async run() {
              if (sql.includes('INSERT INTO creator_episodes')) insertedEps.push({ id: args[0], title: args[3] });
              if (sql.includes('INSERT INTO creator_agent_memory')) savedMems.push({ id: args[0], title: args[4], lesson: args[5] });
              return { success: true };
            },
            async first() {
              if (sql.includes('FROM creator_channels')) return { id: 'zozo_crew', name: 'عائلة زوزو', handle: '@ZozoAndCrew', audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG', ypp_status: 'growing_to_1000' };
              if (sql.includes('FROM creator_episodes')) return longEp;
              return null;
            },
            async all() { return { results: [] }; },
          };
        },
      };
    },
    async batch() { return []; },
  };

  const clipped = await clipLongEpisodeToShorts({ DB: mockDb }, { channelId: 'zozo_crew', episodeId: 'EP-LONG-TEST', maxClips: 3 });
  assert.equal(clipped.clipped_count, 3);
  assert.equal(insertedEps.length, 3);

  const learned = await learnFromEpisodeAnalytics({ DB: mockDb }, {
    channelId: 'zozo_crew', episodeId: 'EP-LONG-TEST', windowLabel: '24h',
    views: 4200, ctrPercent: 2.4, avgPctViewed: 51, dropOffSceneIdx: 3,
    topCommentAr: 'عايزين حلقة عن صاحب البيت!',
  });
  assert.equal(learned.ok, true);
  assert.equal(learned.verdict, 'RETENTION_FIX_LEARNED');
  assert.ok(learned.lesson_ar.includes('المشهد #3'));
  assert.ok(savedMems.length >= 2);
});

test('V4.0 AGT-15 Malek Dynamic Director locks Podcast Studio set for podcasts and directs dynamic story worlds for non-podcast Shorts', async () => {
  const ch = { id: 'zozo_crew', character_bible_json: JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE) };
  const podcastEp = {
    title_ar: 'بودكاست عائلة زوزو: المرتب طار قبل يوم 5!',
    script: {
      scenes: [
        { character_id: 'sambo', character: 'سمبو', voiceover: 'يا جماعة الفلوس راحت فين؟' },
        { character_id: 'zozo', character: 'زوزو', voiceover: 'إنت اللي جبت تونة بـ 500 جنيه!' },
      ],
    },
  };
  const podRes = await directEpisodeVisualStoryboard({}, { channel: ch, episodeData: podcastEp, format: 'long', topicAr: 'بودكاست مصروف البيت' });
  assert.equal(podRes.directorReport.episode_mode, 'podcast_locked');
  assert.equal(podRes.directorReport.podcast_set_locked, true);
  assert.equal(podRes.episodeData.script.scenes[0].visual_source, 'podcast_studio');
  assert.equal(podRes.episodeData.script.scenes[0].director_plan.needs_new_character_image, false);

  const storyEp = {
    title_ar: 'سمبو فتح محل كشري في البلكونة!',
    script: {
      scenes: [
        { character_id: 'sambo', character: 'سمبو', voiceover: 'أحلى علبة كشري من البلكونة!' },
        { character_id: 'tota', character: 'توتة', voiceover: 'إيه ريحة التقلية دي؟ برستيجي!' },
      ],
    },
  };
  const storyRes = await directEpisodeVisualStoryboard({}, { channel: ch, episodeData: storyEp, format: 'short', topicAr: 'كشري في البلكونة' });
  assert.equal(storyRes.directorReport.episode_mode, 'dynamic_story_world');
  assert.equal(storyRes.directorReport.podcast_set_locked, false);
  assert.equal(storyRes.episodeData.script.scenes[0].director_plan.director, 'AGT-15 مالك');
  assert.equal(storyRes.episodeData.script.scenes[0].director_plan.needs_new_character_image, true);
});

test('V5 Cloudflare Cron Dispatcher maps exact 09:00/18:00/21:00 Cairo UTC slots to GitHub workflows', async () => {
  const { resolveCronJob } = await import('../cron_dispatcher/src/index.js');
  const m = resolveCronJob('15 8 * * *');
  assert.equal(m.workflow, 'creator_os_morning_briefing.yml');
  assert.equal(m.inputs.channel_id, 'tamanina_space');
  const s1 = resolveCronJob('0 16 * * *');
  assert.equal(s1.workflow, 'creator_os_studio.yml');
  assert.equal(s1.inputs.publish_youtube, 'true');
  const s2 = resolveCronJob('0 19 * * *');
  assert.equal(s2.workflow, 'creator_os_studio.yml');
  assert.equal(resolveCronJob('0 7,16,19 * * *', Date.UTC(2026, 11, 8, 7, 0, 0)).workflow, 'creator_os_morning_briefing.yml');
  assert.equal(resolveCronJob('0 7,16,19 * * *', Date.UTC(2026, 11, 8, 16, 0, 0)).workflow, 'creator_os_studio.yml');
  assert.equal(resolveCronJob('0 7,16,19 * * *', Date.UTC(2026, 11, 8, 19, 0, 0)).workflow, 'creator_os_studio.yml');
  assert.equal(resolveCronJob('*/5 * * * *'), null);
});

test('V5 syncLiveYouTubeChannelStats ingests YouTube Data v3, Analytics v2 (retention/watch_hours), and viewer comments', async () => {
  const { syncLiveYouTubeChannelStats } = await import('../functions/api/channels.js');
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'mock-tok' }), { status: 200 });
    }
    if (u.includes('youtube/v3/channels')) {
      return new Response(JSON.stringify({ items: [{ id: 'UC_TEST', snippet: { title: 'Zozo' }, statistics: { subscriberCount: '25', viewCount: '4200', videoCount: '18' } }] }), { status: 200 });
    }
    if (u.includes('youtubeanalytics.googleapis.com/v2/reports') && !u.includes('dimensions=video')) {
      return new Response(JSON.stringify({ rows: [[3100, 960, 21.4, 84.6, 7, 120, 14, 9]] }), { status: 200 });
    }
    if (u.includes('youtube/v3/videos')) {
      return new Response(JSON.stringify({ items: [{ id: 'vid123', statistics: { viewCount: '890' } }] }), { status: 200 });
    }
    if (u.includes('youtubeanalytics.googleapis.com/v2/reports') && u.includes('dimensions=video')) {
      return new Response(JSON.stringify({ rows: [['vid123', 890, 91.2, 22.1, 40, 3]] }), { status: 200 });
    }
    if (u.includes('youtube/v3/commentThreads')) {
      return new Response(JSON.stringify({ items: [{ snippet: { videoId: 'vid123', topLevelComment: { snippet: { authorDisplayName: 'أحمد', textDisplay: 'سمبو موتني ضحك 😂', likeCount: 5 } } } }] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const updates = [];
    const mockDb = {
      batch: async () => [],
      prepare: (sql) => ({
        run: async () => ({ success: true }),
        bind: (...args) => ({
          run: async () => { updates.push({ sql, args }); return { success: true }; },
          all: async () => ({ results: sql.includes('creator_episodes') ? [{ id: 'EP-1', youtube_video_id: 'vid123' }] : [] }),
          first: async () => null,
        }),
      }),
    };
    const res = await syncLiveYouTubeChannelStats({
      DB: mockDb,
      YOUTUBE_CLIENT_ID: 'cid',
      YOUTUBE_CLIENT_SECRET: 'csec',
      YOUTUBE_REFRESH_TOKEN: 'rtok',
    }, 'zozo_crew');
    assert.equal(res.ok, true);
    assert.equal(res.analytics_v2_synced, true);
    assert.equal(res.subscribers, 25);
    assert.equal(res.analytics_28d.watch_hours_28d, 16);
    assert.equal(res.analytics_28d.avg_pct_viewed, 84.6);
    assert.equal(res.video_analytics_synced, 1);
    assert.equal(res.recent_comments_count, 1);
    assert.ok(updates.some((u) => u.sql.includes('creator_analytics_snapshots')));
    assert.ok(updates.some((u) => u.sql.includes('creator_agent_memory')));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 4 records only measured channel retention and never uses it to settle episode forecasts', async (t) => {
  const { syncLiveYouTubeChannelStats } = await import('../functions/api/channels.js');
  const actualChannel = 'UCVoin1SjeWKxNMf4RGuq7PA';
  for (const item of [
    { label: 'observed', id: actualChannel, rows: [[72, 55, 12, 84.625, 0]], expectEvidence: true },
    { label: 'empty', id: actualChannel, rows: [], expectEvidence: false },
    { label: 'missing retention', id: actualChannel, rows: [[72, 55, 12, null, 0]], expectEvidence: false },
    { label: 'no observed viewers', id: actualChannel, rows: [[0, 0, 0, 0, 0]], expectEvidence: false },
    { label: 'no verified channel', id: 'UC_TEST', rows: [[72, 55, 12, 84.625, 0]], expectEvidence: false },
  ]) {
    await t.test(item.label, async () => {
      const originalFetch = globalThis.fetch;
      const statements = [];
      const writes = [];
      const DB = {
        batch: async () => [],
        prepare(sql) {
          statements.push(sql);
          function bind(...args) {
            return {
              run: async () => { writes.push({ sql, args }); return { success: true }; },
              all: async () => ({ results: [] }),
              first: async () => null,
            };
          }
          return { ...bind(), bind };
        },
      };
      globalThis.fetch = async (url) => {
        const u = String(url);
        if (u.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'fixture' });
        if (u.includes('youtube/v3/channels')) {
          return Response.json({ items: [{ id: item.id, statistics: { subscriberCount: '20', viewCount: '90', videoCount: '2' } }] });
        }
        if (u.includes('metrics=views,estimatedMinutesWatched')) return Response.json({ rows: item.rows });
        return Response.json({}, { status: 404 });
      };
      try {
        const res = await syncLiveYouTubeChannelStats({
          DB, YOUTUBE_CLIENT_ID: 'fixture', YOUTUBE_CLIENT_SECRET: 'fixture', YOUTUBE_REFRESH_TOKEN: 'fixture',
        }, 'zozo_crew');
        assert.equal(res.ok, true);
        const evidence = writes.filter(({ sql }) => sql.includes('INSERT INTO omega_evidence_ledger'));
        assert.equal(evidence.length, Number(item.expectEvidence));
        assert.equal(statements.some((sql) => /(?:SELECT|UPDATE).*omega_predictions/i.test(sql)), false);
        if (item.expectEvidence) {
          assert.deepEqual(evidence[0].args.slice(3, 7), ['youtube_analytics_v2_live', 'avg_pct_viewed_28d', 84.625, 72]);
          const provenance = JSON.parse(evidence[0].args[7]);
          assert.equal(provenance.scope, 'channel_window');
          assert.equal(provenance.youtube_channel_id, actualChannel);
          assert.ok(provenance.end_date > provenance.start_date);
        }
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }
});

test('Audit #14 & #15: Immutable quality gates forbid agent weakening and YPP screener never guarantees approval', async () => {
  const {
    IMMUTABLE_QUALITY_GATES,
    assertImmutableQualityThresholds,
    runYppMonetizationAudit,
    DEFAULT_CHANNELS,
  } = await import('../functions/_creator-core.js');

  assert.equal(Object.isFrozen(IMMUTABLE_QUALITY_GATES), true);
  assert.equal(IMMUTABLE_QUALITY_GATES.allow_agent_threshold_override, false);
  assert.throws(() => assertImmutableQualityThresholds({ min_qa_score: 60 }), /QUALITY_LOCK_VIOLATION/);
  assert.throws(() => assertImmutableQualityThresholds({ max_frozen_sec: 2.0 }), /QUALITY_LOCK_VIOLATION/);
  assert.throws(() => assertImmutableQualityThresholds({ allow_agent_threshold_override: true }), /QUALITY_LOCK_VIOLATION/);
  assert.equal(assertImmutableQualityThresholds({ min_qa_score: 85, max_frozen_sec: 0.4 }), true);

  const ypp = runYppMonetizationAudit({
    channel: DEFAULT_CHANNELS[0],
    episode: {
      title_ar: 'سمبو فتح التلاجة ٣ الفجر عشان التونة',
      hook_ar: 'صاحب البيت نزل يجيب عيش وسمبو فتح التلاجة!',
      description_ar: 'كوميديا بيتية مصرية عن مصاريف البيت والأكل.',
      format: 'short',
      seo: { youtube_hashtags: ['#shorts', '#عائلة_زوزو'], youtube_tags_chars: 120 },
      script: {
        scenes: [
          { character: 'سمبو', video_query: 'black cat fridge night', voiceover: 'أنا بدوق الجبنة قبل صاحب البيت يرجع!' },
          { character: 'زوزو', video_query: 'calico cat kitchen angry', voiceover: 'إنت فضحتنا ومصاريف البيت خلصت!' },
          { character: 'توتة', video_query: 'siamese cat sofa judging', voiceover: 'منظركم في المطبخ فضيحة والله!' },
        ],
      },
    },
    recentTitles: [],
  });
  assert.equal(ypp.advisory_only, true);
  assert.equal(ypp.ypp_official_guarantee, false);
  assert.ok(ypp.disclaimer_ar.includes('لا يضمن'));
  assert.equal(ypp.content_audience_classification, 'GENERAL_ADULT_COMEDY_NOT_MADE_FOR_KIDS');
});

test('Multi-Channel Analytics Isolation: resolveYouTubeOAuthCredentials isolates tamanina_space from Zozo token', async () => {
  const { resolveYouTubeOAuthCredentials } = await import('../functions/_creator-core.js');
  const envOnlyZozo = {
    YOUTUBE_CLIENT_ID: 'zozo_cid',
    YOUTUBE_CLIENT_SECRET: 'zozo_csec',
    YOUTUBE_REFRESH_TOKEN: 'zozo_rtok',
  };
  const tamMissing = resolveYouTubeOAuthCredentials(envOnlyZozo, 'tamanina_space');
  assert.equal(tamMissing.refreshToken, '');
  assert.equal(tamMissing.expectedYtChannelId, 'UCoB5AoiEPpWCSI0IWZ9b3IA');

  const envBoth = {
    ...envOnlyZozo,
    TAMANINA_YOUTUBE_CLIENT_ID: 'tam_cid',
    TAMANINA_YOUTUBE_CLIENT_SECRET: 'tam_csec',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'tam_rtok',
  };
  const tamOk = resolveYouTubeOAuthCredentials(envBoth, 'tamanina_space');
  assert.equal(tamOk.clientId, 'tam_cid');
  assert.equal(tamOk.clientSecret, 'tam_csec');
  assert.equal(tamOk.refreshToken, 'tam_rtok');
  const zozoOk = resolveYouTubeOAuthCredentials(envBoth, 'zozo_crew');
  assert.equal(zozoOk.clientId, 'zozo_cid');
  assert.equal(zozoOk.refreshToken, 'zozo_rtok');
});

test('1-Minute Dashboard YouTube OAuth: HMAC state signing, fail-closed studio-token 401 & encrypted D1 vault resolution', async () => {
  const { signOAuthState, verifyOAuthState, buildYouTubeConnectUrl } = await import('../functions/api/oauth/youtube/start.js');
  const { onRequestPost: studioTokenPost } = await import('../functions/api/oauth/youtube/studio-token.js');
  const { encryptCredentialsServerSide } = await import('../functions/_resource-manager.js');
  const { resolveYouTubeOAuthCredentialsAsync } = await import('../functions/_creator-core.js');

  const env = {
    STUDIO_BRIDGE_KEY: 'test-bridge-secret-123',
    TAMANINA_YOUTUBE_CLIENT_ID: 'prod-cid.apps.googleusercontent.com',
    TAMANINA_YOUTUBE_CLIENT_SECRET: 'prod-csec',
    CREATOR_OS_BASE_URL: 'https://p2media-studio.pages.dev',
  };

  // 1. State signing & tamper rejection
  const st = await signOAuthState(env, { channel_id: 'cars_egypt', project_id: 'CF-1', ts: Date.now(), nonce: 'abc' });
  const dec = await verifyOAuthState(env, st);
  assert.equal(dec.channel_id, 'cars_egypt');
  await assert.rejects(() => verifyOAuthState(env, `${st}tampered`), /INVALID_OAUTH_STATE_SIGNATURE/);

  // 2. Direct OAuth URL points to official Google consent with permanent callback URI
  const built = await buildYouTubeConnectUrl(env, 'https://p2media-studio.pages.dev/', { channelId: 'cars_egypt' });
  assert.ok(built.auth_url.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
  assert.equal(built.redirect_uri, 'https://p2media-studio.pages.dev/api/oauth/youtube/callback');

  // 3. /api/oauth/youtube/studio-token fails closed (401) without STUDIO_BRIDGE_KEY
  const unauthResp = await studioTokenPost({
    request: new Request('https://p2media-studio.pages.dev/api/oauth/youtube/studio-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel_id: 'cars_egypt' }),
    }),
    env,
  });
  assert.equal(unauthResp.status, 401);

  // 4. Encrypted D1 vault resolves Channel #3 seamlessly without any env vars!
  const enc = await encryptCredentialsServerSide(env, {
    client_id: 'vault-cid',
    client_secret: 'vault-csec',
    refresh_token: 'vault-rtok-cars',
    youtube_channel_id: 'UC_CARS_EGYPT_12345678',
  });
  const mockDb = {
    prepare: () => ({
      all: async () => ({ results: [{ encrypted_credentials: enc, assigned_channels_json: JSON.stringify(['cars_egypt']) }] }),
      bind: () => ({ first: async () => null }),
    }),
  };
  const resolved = await resolveYouTubeOAuthCredentialsAsync({ ...env, DB: mockDb }, 'cars_egypt');
  assert.equal(resolved.source, 'd1_encrypted_vault');
  assert.equal(resolved.refreshToken, 'vault-rtok-cars');
  assert.equal(resolved.expectedYtChannelId, 'UC_CARS_EGYPT_12345678');
});

test('Telegram Specialist Routing: routes founder questions to exact responsible human employee', async () => {
  const { routeQuestionToResponsibleEmployee } = await import('../functions/api/telegram.js');
  assert.equal(routeQuestionToResponsibleEmployee('ليه اخترتوا الخلفية والإخراج ده؟').name_ar, 'مالك');
  assert.equal(routeQuestionToResponsibleEmployee('إيه أخبار المشاهدات والاحتفاظ والـ CTR؟').name_ar, 'سلمى');
  assert.equal(routeQuestionToResponsibleEmployee('هل الحلقة فيها أي شبهة شرعية أو فتوى؟').name_ar, 'هاجر');
  assert.equal(routeQuestionToResponsibleEmployee('صوت القارئ ونبرة التمثيل عاملين إيه؟').name_ar, 'فارس');
  assert.equal(routeQuestionToResponsibleEmployee('ليه الفيديو اترفض في مراجعة الجودة؟').name_ar, 'ليلى');
  assert.equal(routeQuestionToResponsibleEmployee('إمتى ميعاد النشر على يوتيوب؟').name_ar, 'جنى');
  assert.equal(routeQuestionToResponsibleEmployee('إزيك يا طارق عامل إيه النهارده؟').name_ar, 'طارق');
});

test('Meeting YouTube Sync Guard: compares Africa/Cairo updated_at on Cairo clock (never falsely tagging Cairo time as UTC Z)', async () => {
  const { isChannelRecentlySynced } = await import('../functions/api/meeting.js');
  // 09:05:50 Cairo vs 10:19:33 Cairo = 73.7 minutes elapsed (> 30m) -> MUST NOT skip live YouTube sync!
  assert.equal(isChannelRecentlySynced('2026-12-10T09:05:50', '2026-12-10T10:19:33', 30), false);
  // 10:05:00 Cairo vs 10:19:33 Cairo = 14.5 minutes elapsed (< 30m) -> recently synced
  assert.equal(isChannelRecentlySynced('2026-12-10T10:05:00', '2026-12-10T10:19:33', 30), true);
  // Future / clock-skew timestamp -> fail-open to sync (never skip blindly!)
  assert.equal(isChannelRecentlySynced('2026-12-10T11:05:50', '2026-12-10T10:19:33', 30), false);
  // Explicit UTC timestamp works accurately against epoch
  const nowMs = Date.parse('2026-12-10T08:19:33Z');
  assert.equal(isChannelRecentlySynced('2026-12-10T07:05:50Z', '2026-12-10T10:19:33', 30, nowMs), false);
  assert.equal(isChannelRecentlySynced('2026-12-10T08:05:00Z', '2026-12-10T10:19:33', 30, nowMs), true);
});

test('Meeting Anti-Repetition & No Silent Curated Fallback: blocks 14-day repeated verses/topics and refuses silent curated repeat on Gemini 503', async () => {
  const { detect14DayMeetingRepetition, conveneChannelExecutiveMeeting } = await import('../functions/api/meeting.js');

  const recent14d = {
    verses: ['65:3', '13:28'],
    topics: ['ليه بنخاف من بكرة مع إن الرزق مضمون؟ التوكل على الله في ضوء سورة الطلاق آية 3'],
  };

  // 1. Repeated verse 65:3 caught immediately
  const repVerse = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '65:3', topic_ar: 'موضوع جديد تماماً عن الصبر' },
    today_secondary_slot: { surah_ayah_ref: '94:5', topic_ar: 'الفرج بعد الضيق واليسر' },
  }, recent14d);
  assert.equal(repVerse.repeated, true);
  assert.ok(repVerse.reasons.some((r) => r.includes('REPEATED_VERSE_14D:primary:65:3')));

  // 2. Repeated topic from last 14 days caught even with different verse ref
  const repTopic = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '94:5', topic_ar: 'ليه بنخاف من بكرة مع إن الرزق مضمون؟ التوكل على الله' },
    today_secondary_slot: { surah_ayah_ref: '39:53', topic_ar: 'الرجوع إلى الله والرحمة الواسعة' },
  }, recent14d);
  assert.equal(repTopic.repeated, true);
  assert.ok(repTopic.reasons.some((r) => r.startsWith('REPEATED_TOPIC_14D:primary:')));

  // 3. Fresh verses & fresh distinct topics pass cleanly
  const fresh = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '94:5', topic_ar: 'لما تحس إن الدنيا ضاقت.. رسالة الانشراح واليسر' },
    today_secondary_slot: { surah_ayah_ref: '39:53', topic_ar: 'إزاي تبدأ صفحة جديدة مهما كانت ذنوبك؟' },
  }, recent14d);
  assert.equal(fresh.repeated, false);

  // 4. When GEMINI_API_KEY is set and all Gemini models fail (503), NEVER silently save hardcoded `creator_council_curated`!
  const origFetch = globalThis.fetch;
  let insertedMeetings = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { code: 503, message: 'high demand' } }), { status: 503 });
    }
    return new Response('{}', { status: 404 });
  };
  try {
    const mockDb = {
      batch: async () => [],
      prepare: (sql) => ({
        run: async () => ({ success: true }),
        bind: () => ({
          run: async () => {
            if (sql.includes('INSERT INTO creator_meetings')) insertedMeetings += 1;
            return { success: true };
          },
          all: async () => ({ results: [] }),
          first: async () => (sql.includes('FROM creator_channels')
            ? { id: 'tamanina_space', name: 'مساحة طمأنينة', handle: '@tamen94', niche_ar: 'قرآن وسكينة', subscribers: 41, views_28d: 10467, watch_hours_28d: 68.37, avg_pct_viewed: 51.1, ctr_percent: 0, updated_at: '2026-12-10T10:15:00', character_bible_json: '{}', auto_pilot_enabled: 1 }
            : null),
        }),
      }),
    };
    const res = await conveneChannelExecutiveMeeting(
      { DB: mockDb, GEMINI_API_KEY: 'test-gemini-key' },
      { channelId: 'tamanina_space', meetingSlot: '10:15_morning_briefing', notifyTelegram: false }
    );
    assert.equal(res.ok, false);
    assert.equal(res.retryable, true);
    assert.equal(res.status, 'AI_COUNCIL_UNAVAILABLE_NO_CURATED_REPEAT');
    assert.equal(insertedMeetings, 0, 'Must NEVER save hardcoded creator_council_curated into D1 when Gemini fails!');
  } finally {
    globalThis.fetch = origFetch;
  }
});


test('caller-supplied analytics cannot become employee memory or revise the channel in production', async () => {
  const DB = { prepare() { assert.fail('unverified metrics must not touch production D1'); } };
  const r=await learnFromEpisodeAnalytics({DB,P2MEDIA_RUNTIME_ENV:'production'}, {
    channelId:'tamanina_space', episodeId:'EP-UNVERIFIED', views:40000, ctrPercent:11, avgPctViewed:93,
  });
  assert.equal(r.status,'ANALYTICS_SOURCE_EVIDENCE_REQUIRED');
  assert.equal(r.memory_saved,false);
});

test('scheduled analytics collects only exact public episode snapshots for radar cohorts', async (t) => {
  const {syncLiveYouTubeChannelStats} = await import('../functions/api/channels.js');
  const youtubeChannel = 'UCoB5AoiEPpWCSI0IWZ9b3IA';
  const ids = ['AAAAAAAAAA1','AAAAAAAAAA2','AAAAAAAAAA3','AAAAAAAAAA4','AAAAAAAAAA5','AAAAAAAAAA6'];
  const rows=ids.map((id,i)=>({id, status:{privacyStatus:i===2?'private':'public'},
    snippet:{title:'عنوان عام',channelId:i===3?'DIFFERENT_CHANNEL':youtubeChannel,
      publishedAt:i===4?'invalid':'2026-12-01T00:00:00Z'},statistics:{viewCount:i===5? undefined:String(600+i)}}));
  const writes=[];
  const DB={batch:async()=>[],prepare(sql) {
    const bind=(...args)=>({
      async first(){return sql.includes('auto_pilot_enabled = 1')?{id:'tamanina_space'}:null;},
      async all(){return {results:sql.includes('SELECT id, youtube_video_id, format FROM creator_episodes')
        ? ids.map((id,i)=>({id:`EP-${i}`,youtube_video_id:id,format:'short'})):[]};},
      async run(){writes.push({sql,args});return {success:true};},
    });return {...bind(),bind};
  }};
  t.mock.method(globalThis,'fetch',async url=>{
    const u=new URL(url);
    if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fixture'});
    if(u.pathname==='/youtube/v3/channels')return Response.json({items:[{id:youtubeChannel,statistics:{videoCount:'6'}}]});
    if(u.pathname==='/youtube/v3/videos'&&u.searchParams.get('part')==='statistics,snippet,status'){
      return Response.json({items:[...rows, {...rows[0]}, {...rows[0],id:'ZZZZZZZZZZ0'}]});
    }
    return Response.json({}, {status:404});
  });
  const out=await syncLiveYouTubeChannelStats({DB,YOUTUBE_CLIENT_ID:'fixture',YOUTUBE_CLIENT_SECRET:'fixture',
    TAMANINA_YOUTUBE_REFRESH_TOKEN:'fixture'},'tamanina_space');
  assert.equal(out.ok,true);
  const evidence=writes.filter(w=>w.sql.includes('INSERT INTO omega_evidence_ledger')&&w.args[3]==='youtube_public_cumulative_view_snapshot');
  assert.deepEqual(evidence.map(w=>[w.args[5],JSON.parse(w.args[7]).video_id]),[[600,ids[0]],[601,ids[1]]]);
  assert.equal(evidence[0].args[9],evidence[1].args[9]);
  assert.match(evidence[0].args[9],/Z$/);
  assert.ok(writes.filter(w=>w.sql.includes('SET views_count =')).every(w=>w.args[3]==='tamanina_space'));
});
