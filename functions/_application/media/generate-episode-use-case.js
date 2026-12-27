/**
 * P2Media Clean Architecture — Direct Episode Generation Use Case (Application)
 * =============================================================================
 */

import {
  AI_COMEDY_CLICHE_BANLIST,
  CREATIVE_WRITER_MODELS,
  GOLD_CAIRO_SITCOM_EXAMPLES,
  TASK_HELPER_PODS,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
  evaluateAlgorithmAudienceFit,
  extractJsonSafe,
  fetchLiveArabicTrends,
  formatHelperPodBrief,
  getCairoSeasonContext,
  loadAgentMemoryContext,
  recordAgentMemory,
  researchLiveTagsAndHashtags,
  runYppMonetizationAudit,
  uid,
} from '../../_creator-core.js';
import { allocateDynamicTokenBudget, transitionEpisodeState } from '../../_budget-controller.js';
import { buildScheduledPublishAtIso, loadLatestSalmaFeedbackForAgents } from '../../_audience-intelligence.js';
import { loadIndividualEmployeeMemories, recordEmployeeDecision } from '../../_autonomous-company.js';
import { runEpisodeLifecycleIntelligenceHook } from '../../_omega-live-orchestrator.js';
import { versePolicy, verseChoice, writerContext } from '../../_studio-remediation.js';
import { parseValidSurahAyahRef, detect14DayMeetingRepetition } from '../../_domain/media/repetition-and-scripture-policy.js';
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import { truncateOnWordBoundary, sanitizeSpeakerSelfAttribution } from '../../_domain/media/episode-pure-policies.js';
import { isProduction, productionChannelPaused, councilReleaseBlocked } from './episode-metadata-and-guards.js';
import {
  ALLOWED_MOTION_REFS,
  selfHealEpisodeForYpp,
  roastAndSelectWithKhaled,
  evaluateAndSharpenComedy,
  directEpisodeVisualStoryboard,
  reviewStudioDraft,
} from './creative-polish-use-cases.js';

export async function generateEpisodeWithAgents(env, { channelId = 'zozo_crew', topic = '', format = '', dialect = '', sceneTheme = '', slot = 'primary', meetingId = '', directiveAr = '', targetDurationSec = 0, fastOnDemand = false, strictHydrogen = false } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  const production = isProduction(env);
  // No trustworthy Council-to-Studio release receipt exists in this version.
  // A saved row, client-supplied ID or fallback template is not authorization.
  // Existing committed jobs remain readable; a separate, explicit topic-only
  // manual request (no Council provenance) keeps its original workflow.
  if (production && channelId === 'zozo_crew') return productionChannelPaused();
  if (production && (meetingId || fastOnDemand || strictHydrogen || !String(topic || '').trim())) {
    return councilReleaseBlocked();
  }
  await ensureCreatorTables(db);

  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!chRow) throw new Error(`Channel ${channelId} not found`);
  if (production && Number(chRow.auto_pilot_enabled) !== 1) return productionChannelPaused();
  const bible = JSON.parse(chRow.character_bible_json || '{}');
  const characters = Array.isArray(bible.characters) ? bible.characters : [];

  // Universal Free-Creative + Sharia/Shubuhat Compliance Branch for ALL channels EXCEPT zozo_crew (which keeps its dedicated cat-cinema pipeline!)
  if (channelId !== 'zozo_crew' && channelId !== 'p2tech_yt') {
    const isReligiousChannel = versePolicy(channelId)==='OPTIONAL';
    const latestMtgT = production ? null : await db.prepare('SELECT id, decision_json FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
    let mtgSlot = null;
    let effMtgId = meetingId || latestMtgT?.id || '';
    if (latestMtgT?.decision_json) {
      try {
        const d = JSON.parse(latestMtgT.decision_json);
        mtgSlot = d?.['today_'+slot+'_slot'] || null;
      } catch (_) {}
    }
    const effTopic = String(topic || mtgSlot?.topic_ar || '').trim();
    /* repetition & scripture helpers imported cleanly from _domain/_infrastructure */
    const effMode = String(mtgSlot?.motion_mode || '').trim();
    const effEngine = String(mtgSlot?.visual_engine || 'engine_d_hybrid').trim();
    const cairoSeasonT = getCairoSeasonContext(cairo.date);

    let tamEp = {
      title_ar: '', hook_ar: '', description_ar: '', pinned_comment_ar: '',
      script: {
        production_engine: effEngine,
        motion_mode: effMode,
        directing_style_ar: String(mtgSlot?.directing_style_ar || ''),
        scene_theme: String(mtgSlot?.scene_theme || effMode),
        visual_engine: effEngine,
        use_lip_sync: false,
        requires_gpu: false,
        music_allowed: false,
        illustrations_allowed: false,
        palette: { bg: '#07141A', accent: '#E6C27A', text: '#F8FAFC' },
        stock_nature_query: 'calm sunrise over quiet sea golden light',
        recommended_publish_time_cairo: String(mtgSlot?.recommended_publish_time_cairo || (slot === 'secondary' ? '21:30' : '18:30')),
        scenes: [],
      },
    };
    let tamModel = null;
    if (env?.GEMINI_API_KEY || env?.SANDBASE_API_KEY) {
      const shariaRules = isReligiousChannel
        ? `3) مراجعة الضوابط الشرعية ومنع الشبهات (مسؤولية هاجر AGT-07 وليلى AGT-11 — إلزامية):
   • في AYAH_ANCHORED فقط، اختر reciter_edition من ar.alafasy أو ar.husary أو ar.minshawi على مستوى script ومشهد التلاوة مع locked_voice=VERIFIED_HUMAN_RECITER_ONLY. ضع رقمها الدقيق فقط في \`surah_ayah_ref\` و\`is_quran_recitation: true\` و\`voiceover: ""\` (الاستوديو يجلب النص العثماني والتلاوة البشرية المعتمدة تلقائياً من api.alquran.cloud — ممنوع TTS للقرآن نهائياً!).
   • ممنوع أي حديث ضعيف أو غير موثّق، ممنوع الفتاوى الخلافية أو الشبهات أو التنجيم أو الطائفية.
   • صفر موسيقى (\`music_allowed: false\`)، والالتزام بضابط الحشمة الشرعية (\`POLICY_RELIGIOUS_MODESTY_GUARD\`): يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات.`
        : `3) مراجعة الضوابط الشرعية والأخلاقية ومنع الشبهات (مسؤولية هاجر AGT-07 وليلى AGT-11 — معمّمة على كل القنوات):
   • يمنع أي محتوى يخالف الضوابط الشرعية أو الأخلاقية أو فيه شبهة أو فتاوى خلافية أو أحاديث غير موثقة أو تنجيم/أبراج أو إساءة.
   • يمنع تنزيل فيديوهات غير مرخّصة من TikTok/Instagram/YouTube (استخدم فقط Stock مرخّص أو FLUX أو Motion Board).`;

      const window = await loadRecent14DayTopicsAndVerses(db,channelId,cairo.date,{forEpisodeRelease:true});
      const brief = await writerContext(db,channelId,cairo.date,window);
      const tamPrompt = `${brief}
أنت فريق الإبداع والنمو الفيروسي المستقل (نور الكاتبة AGT-04 + مروان خبير الفيرال AGT-02 + مالك المخرج الحر AGT-15 + يارا مديرة التصميم Modern Graphic AGT-05 + آدم CTR/SEO AGT-08 + هاجر المراجعة الشرعية AGT-07) لقناة «${chRow.name}» (${chRow.handle}).
هوية القناة (بوصلة قيم لا قفص أفكار — شجّعوا الأفكار المبتكرة خارج الصندوق والقصص والزوايا غير التقليدية طالما تلتزم بالوقار والضوابط الشرعية وبدون خلط مع قنوات أخرى): ${bible.world_premise_ar || chRow.niche_ar}
مقترح سابق غير ملزم: ${effTopic} | الفصل الحالي: ${cairoSeasonT.season_ar}
مبدأ الحرية الكاملة بعقلية الانتشار الفيروسي وأعلى Modern Graphic Design:
1) لكم **حرية إبداعية مطلقة 100%** بدون أي قوالب مكررة — وكل قرار تصميم وإخراج لازم يُختار بعقل **خبير انتشار فيروسي (Viral Growth Expert)** عشان يوقف الإبهام في 0.3 ثانية، يرفع الإكمال، ويشجع المشاركة والاشتراك:
   • عدد المشاهد والمدة: **حرية كاملة** في عدد المشاهد والمدة الزمنية حسب ما تخدمه الفكرة وإيقاع القصة والـ Retention Loop (بدون التقيد بعدد مشاهد ثابت).
   • مصدر الصورة/الفيديو لكل مشهد على حدة (\`visual_source\`) — صفر تقييد ولا Hardcoding:
     - \`"archive_clip"\` + استعلام بحثي في \`stock_query_en\`: دمج مقطع فيديو ديني/تراثي/وثائقي/حرمين/واقعي حقيقي مرخّص (Creative Commons / Public Domain من Internet Archive أو Wikimedia) يُؤكّد المعنى بدمج تحويلي أصيل مع تعليقكم المصري وتايبوجرافي حديث (آمن 100% لسياسات الربح YPP وصفر Copyright Strikes!)
     - \`"stock_footage"\` + أي وصف إنجليزي سينمائي حر في \`stock_query_en\` (من Pixabay/Pexels/Wikimedia)
     - \`"flux_ai_scenic"\` + أي وصف فني إنجليزي حديث حر في \`flux_prompt_en\` (توليد لوحة أصلية مجاناً بـ Cloudflare FLUX مع مراعاة الحشمة الشرعية على القنوات الإيمانية)
     - \`"motion_board"\` + أي نمط موشن (\`islamic_geometric_patterns | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation | creative_cinematic_motion_graphics\`)
   • **معيار الجودة والحرية التصميمية (صفر قوالب ثابتة):** الأنماط المتاحة (\`editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic\`) مجرد أدوات انطلاق؛ تقدروا تخصّصوا بحرية \`highlight_mode\` (\`glow | pill | underline | none\`), \`show_progress_bar\` (\`true | false\`), \`cta_ar\` (عبارة مبتكرة منكم أو \`""\` لمشهد سينمائي صافي), \`eyebrow_ar\`, \`card_opacity\`, وأي ألوان \`bg_hex\` و\`accent_hex\` بأعلى معيار خبراء جودة!
   • **تصميم الـ Viral Thumbnail (مسؤولية يارا AGT-05 + آدم AGT-08):** اختاروا \`thumbnail_style\` (\`curiosity_spotlight | editorial_poster | split_contrast_badge | cinematic_minimal_glow\`) + \`thumbnail_hook_ar\` قصير جداً وقاتل للفضول (**3 إلى 6 كلمات فقط** مش عنوان طويل!) + \`highlight_keywords_ar\` (أقوى كلمتين يضويان بلون متباين في الغلاف وأول مشهد!).
2) اكتبوا بأسلوب مصري طبيعي صادق يلمس المشاهد من أول ثانيتين (فجوة فضول أو وجع إنساني حقيقي + تحوّل مريح)، وينتهي بدعوة دافئة وهادئة للتفاعل والاشتراك في القناة${isReligiousChannel ? ' والصلاة على النبي ﷺ في التعليقات' : ''}.
${shariaRules}
كرّر بنية المشهد حسب العدد والمدة الأنسب للفكرة بحرية كاملة. اختاروا الشكل بحرية. حددوا format تقنيًا حسب المدة، ويتطلب long ما لا يقل عن 85 كلمة منطوقة. أرجع JSON صالح فقط:
{
  "format": "short | long",
  "title_ar": "عنوان مصري فيروسي جذاب أقل من 65 حرف",
  "hook_ar": "البداية القوية في أول ثانيتين اللي توقف الإبهام فوراً",
  "description_ar": "وصف قصير دافئ مع هاشتاجات مناسبة",
  "pinned_comment_ar": "سؤال هادئ يحفّز التعليقات${isReligiousChannel ? ' مع الصلاة على النبي ﷺ' : ''}",
  "sharia_review": {"passed": true/false/null, "notes_ar": "اذكر الدليل والمخاطر الفعلية، واستخدم null إذا تعذر التحقق. هذه مراجعة أولية وليست موافقة مستقلة."},
  "script": {
    "production_engine": "engine_b_stock_footage | engine_c_motion_board | engine_d_hybrid | flux_ai_scenic",
    "voice_acting_style_en": "English voice acting direction matching this channel's content & emotion (e.g. calm warm spiritual reflection / energetic automotive documentary / captivating storyteller)",
    "graphic_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "layout_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "thumbnail_style": "curiosity_spotlight | editorial_poster | split_contrast_badge | cinematic_minimal_glow",
    "thumbnail_hook_ar": "عبارة فيرال قصيرة 3-6 كلمات فقط تخطف العين في الغلاف",
    "highlight_keywords_ar": ["أقوى_كلمة_1", "أقوى_كلمة_2"],
    "viral_rationale_ar": "ليه التصميم والهوك والغلاف دول بالذات هيشدوا العين ويحققوا انتشار ومشاهدات عالية",
    "motion_mode": "islamic_geometric_patterns | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation | creative_cinematic_motion_graphics",
    "directing_style_ar": "وصف حر وبشري لأسلوب الإخراج المبتكر لهذه الحلقة",
    "scene_theme": "اسم_إنجليزي_حر",
    ${isReligiousChannel ? '"verse_mode": "REFLECTION_ONLY | AYAH_ANCHORED", "surah_ayah_ref": null, "reciter_edition": null,' : ''}
    "palette": {"bg": "#0B1020", "accent": "#E6C27A", "text": "#F8FAFC"},
    "stock_nature_query": "استعلام إنجليزي سينمائي حر يناسب جو الحلقة",
    "scenes": [
      {"scene_role":"...","character_id":"${isReligiousChannel ? 'tamanina_narrator' : 'narrator'}","character":"${isReligiousChannel ? 'الراوي الهادئ' : 'الراوي'}","locked_voice":"Charon | Orus | Enceladus | Umbriel | Alnilam | Fenrir | Achird | Puck | Zephyr","visual_source":"...","stock_query_en":"...","motion_mode":"...","on_screen_title_ar":"...","on_screen_subtitle_ar":"...","voiceover":"..."}
    ]
  }
}`;
      const gTam = await callGeminiCreator(env, tamPrompt, {
        db,
        employeeId: 'AGT-04',
        capability: 'production_episode_generation',
        maxTokens: 3072,
        temperature: 0.65,
        jsonMode: true,
        thinkingLevel: 'low',
        preferredModels: strictHydrogen ? ['gemini-4-hydrogen'] : CREATIVE_WRITER_MODELS,
        strictHydrogen: Boolean(strictHydrogen),
        forbidGroq: true,
        channelId,
      });
      const pTam = extractJsonSafe(gTam?.text);
      if (strictHydrogen && !(pTam?.title_ar && Array.isArray(pTam?.script?.scenes) && pTam.script.scenes.length >= 2 && gTam?.model === 'gemini-4-hydrogen')) {
        return { ok: false, retryable: true, status: 'HYDROGEN_BUSY_RETRY', model_required: 'gemini-4-hydrogen' };
      }
      if (pTam?.title_ar && Array.isArray(pTam?.script?.scenes) && pTam.script.scenes.length >= 2) {
        if (!['short','long'].includes(pTam.format)) return {ok:false,status:'FORMAT_UNVERIFIED',episode:null};
        const {ref,mode,error} = verseChoice(channelId,pTam.script,parseValidSurahAyahRef);
        if (error) return {ok:false,status:error,episode:null};
        if (pTam.sharia_review?.passed!==true || pTam.release_decision==='REJECT')
          return {ok:false,status:'SHARIA_REVIEW_REJECTED',episode:null};
        const check = detect14DayMeetingRepetition({['today_'+slot+'_slot']:{surah_ayah_ref:ref,topic_ar:pTam.topic_ar || pTam.title_ar}},window);
        if (check.repeated) return {ok:false,status:'ANTI_REPETITION_BLOCKED',reasons:check.reasons,episode:null};
        tamEp = {
          ...tamEp,
          ...pTam,
          script: {
            ...tamEp.script,
            ...pTam.script,
            use_lip_sync: false,
            requires_gpu: false,
            music_allowed: false,
            illustrations_allowed: false,
            verse_mode:mode, surah_ayah_ref:ref,
            reciter_edition:ref ? pTam.script.reciter_edition : null,
          },
        };
        tamModel = gTam.model || null;
      }
    }
    if (!tamModel) {
      return { ok: false, retryable: true, status: 'TAMANINA_GENERATION_UNVERIFIED' };
    }
    const review = await reviewStudioDraft(env,db,channelId,tamEp);
    if (review.error) return {ok:false,status:review.error,episode:null};
    tamEp.script.agt07_review=review.receipt;
    const recHhmm = String(tamEp.script.recommended_publish_time_cairo || (slot === 'secondary' ? '21:30' : '18:30'));
    const schedT = buildScheduledPublishAtIso(recHhmm, { baseDateCairo: cairo.date, rollToNextDay: true });
    tamEp.script.scheduled_publish_at = schedT.scheduled_publish_at_utc;
    tamEp.script.publish_schedule_mode = schedT.mode;
    const epIdT = uid('EP');
    const seoT = tamEp.script.surah_ayah_ref ? {
      youtube_tags: ['مساحة طمأنينة', 'القرآن الكريم'],
      youtube_hashtags: ['#مساحة_طمأنينة', '#القرآن_الكريم', '#طمأنينة', '#shorts'],
      tiktok_hashtags: ['#مساحة_طمأنينة', '#القرآن_الكريم', '#طمأنينة'],
    } : {youtube_tags:[chRow.name],youtube_hashtags:[],tiktok_hashtags:[]};
    const rowsT = (await db.prepare('SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 8').bind(channelId).all()).results || [];
    const yppT = runYppMonetizationAudit({
      channel: chRow,
      episode: { ...tamEp, seo: seoT },
      recentTitles: rowsT.map((r) => r.title_ar),
    });
    const publishStatusT = yppT.can_auto_publish ? 'ypp_approved_ready_to_render' : 'needs_ypp_fix';
    await db.prepare(
      `INSERT INTO creator_episodes (
        id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
        script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'egyptian', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      epIdT, channelId, effMtgId, tamEp.format, tamEp.title_ar, tamEp.hook_ar, tamEp.description_ar,
      JSON.stringify({ ...tamEp.script, generation_model: tamModel, pinned_comment_ar: tamEp.pinned_comment_ar }),
      JSON.stringify(seoT), yppT.score, yppT.verdict, JSON.stringify(yppT), publishStatusT, cairo.iso, cairo.iso
    ).run();
    return {
      id: epIdT,
      channel_id: channelId,
      meeting_id: effMtgId,
      format: tamEp.format,
      dialect: 'egyptian',
      title_ar: tamEp.title_ar,
      hook_ar: tamEp.hook_ar,
      description_ar: tamEp.description_ar,
      script: { ...tamEp.script, generation_model: tamModel },
      seo: seoT,
      ypp_score: yppT.score,
      ypp_verdict: yppT.verdict,
      publish_status: publishStatusT,
      generation_model: tamModel,
      created_at: cairo.iso,
    };
  }

  const recentRows = (await db.prepare('SELECT title_ar, script_json FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const recentTitles = recentRows.map((r) => r.title_ar);
  const lastTheme = (() => {
    try { return JSON.parse(recentRows[0]?.script_json || '{}')?.scene_theme || ''; } catch { return ''; }
  })();
  const agentMemory = await loadAgentMemoryContext(db, {
    channelId,
    limit: 6,
    queryAr: `${topic || ''} ${sceneTheme || ''} ${directiveAr || ''}`.trim(),
  });
  const salmaProductionFeedback = await loadLatestSalmaFeedbackForAgents(db, {
    channelId,
    agentIds: ['AGT-04', 'AGT-05', 'AGT-08', 'AGT-12', 'AGT-15'],
  }).catch(() => []);
  const individualProductionMemories = await loadIndividualEmployeeMemories(db, {
    channelId,
    limit: 8,
  }).catch(() => []);
  const empProdMemBrief = individualProductionMemories.length
    ? `\nذاكرة الإنتاج الفردية لكل موظف (دروس مستفادة من حلقات حقيقية سابقة):\n${individualProductionMemories.map((m) => `- [${m.employee_id} | طُبّق ${m.times_applied}×]: ${m.lesson_ar}`).join('\n')}\n`
    : '';
  const salmaProdBrief = (salmaProductionFeedback.length
    ? `\nتوصيات سلمى (AGT-03) الموجهة لفريق الإنتاج من بيانات الجمهور الحقيقية:\n${salmaProductionFeedback.map((f) => `- [${f.target_agent_id}]: ${f.actionable_recommendation_ar}`).join('\n')}\n`
    : '') + empProdMemBrief;

  let effectiveTopic = String(topic || '').trim();
  let effectiveMeetingId = meetingId;
  let councilSlot = null;
  const latestMtg = production ? null : await db.prepare('SELECT id, decision_json FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
  if (latestMtg?.decision_json) {
    const dec = JSON.parse(latestMtg.decision_json);
    effectiveMeetingId = effectiveMeetingId || latestMtg.id;
    councilSlot = slot === 'secondary' && dec?.today_secondary_slot?.topic_ar
      ? dec.today_secondary_slot
      : dec?.today_primary_slot;
  }

  if (!effectiveTopic) {
    effectiveTopic = councilSlot?.topic_ar || (chRow.id === 'zozo_crew'
      ? 'كاميرا باب الشقة لقطت سمبو وبندق بيتفاوضوا مع دليفري الساعة ٣ الفجر'
      : 'إزاي تنظم رسايل متجرك في مصر أوتوماتيك 24 ساعة');
  }
  const chosenFormat = /^long/i.test(String(format || councilSlot?.format || 'short').trim()) ? 'long' : 'short';
  const requestedDialect = String(dialect || councilSlot?.dialect || chRow.default_dialect || 'egyptian').toLowerCase();
  // AGT-13 (نادية): Algorithm & Audience Strategist evaluates real subscriber/geo fit and overrides harmful dialect splits!
  const algorithmFit = evaluateAlgorithmAudienceFit({
    channel: chRow,
    proposedDialect: requestedDialect,
    format: chosenFormat,
    topicAr: effectiveTopic,
  });
  const chosenDialect = algorithmFit.approved_dialect;
  const rawTheme = String(sceneTheme || councilSlot?.scene_theme || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const chosenSceneTheme = rawTheme || (chRow.id === 'zozo_crew' ? 'custom_story_world' : 'home_pov');
  const rawEngine = String(councilSlot?.visual_engine || '').trim();
  const chosenVisualEngine = ['podcast_lip_sync', 'cinematic_ai_scenes', 'real_video_broll', 'hybrid_per_scene'].includes(rawEngine)
    ? rawEngine
    : (chosenSceneTheme.includes('podcast') ? 'podcast_lip_sync' : 'cinematic_ai_scenes');
  const chosenUseLipSync = typeof councilSlot?.use_lip_sync === 'boolean'
    ? councilSlot.use_lip_sync
    : (chosenVisualEngine === 'podcast_lip_sync');
  const rawMotion = String(councilSlot?.motion_reference_style || '').trim();
  const chosenMotionRef = ALLOWED_MOTION_REFS.has(rawMotion)
    ? rawMotion
    : (chosenSceneTheme.includes('cctv') ? 'cctv_night_scan' : chosenSceneTheme.includes('news') ? 'news_breaking_push' : 'podcast_hard_cut');

  // AGT-01 (كريم): Dynamic Token & Compute Budget Allocator scales EVERY employee's tokens to match episode duration & complexity!
  // Shorts-Only default: 5 scenes (~22s) so 2 Shorts/day comfortably fit inside free HF ZeroGPU (~206s/300s) + Gemini 3.8 TTS (10/20 lines)!
  const requestedDurSec = Number(targetDurationSec || councilSlot?.target_duration_sec || (chosenFormat === 'long' ? 300 : 22));
  const requestedScenesCount = Number(councilSlot?.scenes_count || (chosenFormat === 'short' ? 5 : 0));
  const isPodcastPlan = chosenFormat === 'long' || chosenSceneTheme.includes('podcast') || /بودكاست|podcast/i.test(effectiveTopic);
  const tokenPlan = allocateDynamicTokenBudget({
    format: chosenFormat,
    targetDurationSec: requestedDurSec,
    scenesCount: requestedScenesCount,
    episodeMode: isPodcastPlan ? 'podcast_locked' : 'dynamic_story_world',
  });

  // Quick live YouTube Egypt autocomplete seed before script generation (full AI SEO runs right after title & directing are finalized!)
  let seo = await researchLiveTagsAndHashtags(env, {
    topicAr: effectiveTopic,
    channel: chRow,
    dialect: chosenDialect,
    format: chosenFormat,
    skipAiSeo: true,
  });

  const c1 = characters[0] || { id: 'host', name_ar: 'زوزو', locked_voice: 'Aoede', locked_appearance_en: 'calico cat', pixabay_search_hint: 'calico cat home' };
  const c2 = characters[1] || c1;
  const c3 = characters[2] || c1;
  const c4 = characters[3] || c1;

  // Clean non-cliché offline fallback strictly honoring locked character voices & appearances
  let generationModel = 'offline_fallback';
  let episodeData = {
    title_ar: chRow.id === 'zozo_crew'
      ? (chosenDialect === 'gulf'
          ? 'جرس الباب رن ٣ الفجر.. وسمبو فتح للدليفري! 🚨😹'
          : 'كاميرا الباب كشفت سمبو وهو بيستلم أوردر ٣ الفجر! 🚨😹')
      : `${effectiveTopic.slice(0, 65)} ⚡`,
    hook_ar: chRow.id === 'zozo_crew'
      ? (chosenDialect === 'gulf' ? 'جرس الباب رن ٣ الفجر… وسمبو فتح لحاله!' : 'جرس الباب رن ٣ الفجر… وبندق مضى على الوصل!')
      : 'العميل بيبعت بالليل ولو اتأخرت دقايق بيروح لغيرك!',
    thumbnail_prompt_en: chRow.id === 'zozo_crew'
      ? `Ultra-expressive cinematic 16:9 YouTube thumbnail featuring ${c1.locked_appearance_en} staring wide-eyed at night doorbell monitor while ${c2.locked_appearance_en} hides near front hallway at 3 AM, infrared rim light, high contrast, zero text`
      : 'High-contrast modern Cairo entrepreneur holding glowing smartphone at night, Apple luxury editorial lighting, zero text',
    thumbnail_text_ar: chRow.id === 'zozo_crew' ? 'الكاميرا كشفتهم! 😱' : 'السر في ثانيتين!',
    thumbnail_brief: {
      thumbnail_text_ar: chRow.id === 'zozo_crew' ? 'الكاميرا كشفتهم! 😱' : 'السر في ثانيتين!',
      hero_scene_index: 0,
      badge_ar: chRow.id === 'zozo_crew' ? 'الساعة ٣ الفجر' : 'سر المبيعات',
      emotion_focus_ar: chRow.id === 'zozo_crew' ? 'ذهول وفضيحة لايف على وش القط البطل' : 'تركيز وحماس',
      accent_hex: '#fde047',
    },
    pinned_comment_ar: chRow.id === 'zozo_crew'
      ? 'أنا زوزو 😼 قولولي في التعليقات: مين في البيت بيطلب أوردرات نص الليل زي سمبو؟ 😂👇'
      : 'اكتب نوع مشروعك في تعليق وهنقولك إزاي ترتب ردودك أوتوماتيك! 👇',
    description_ar: `${effectiveTopic}\n\nاشترك في قناة ${chRow.name} عشان تشوف مغامرات زوزو وسمبو وبندق وتوتة كل يوم!\n\n${seo.youtube_hashtags.join(' ')}`,
    script: {
      pacing_target_sec: chosenFormat === 'short' ? 28 : 300,
      scene_theme: chosenSceneTheme,
      motion_reference_style: chosenMotionRef,
      color_grade: chosenSceneTheme === 'cctv_3am' ? 'cctv_night_vision' : 'warm_cairo_cinema',
      transition_style: 'smoothleft',
      accent_hex: '#fde047',
      scenes: [
        {
          character_id: c2.id,
          character: c2.name_ar,
          locked_voice: c2.locked_voice,
          locked_appearance_en: c2.locked_appearance_en,
          video_query: 'night hallway security camera dark cat',
          visual_mode: 'minimal_notif',
          micro_ui_top: 'كاميرا الباب • 3:08 ص',
          micro_ui_text: 'حركة ليلية قدام الشقة!',
          accent_word: 'الفجر',
          sfx: 'whoosh',
          voiceover: chosenDialect === 'gulf'
            ? 'الساعة ثلاث الفجر… افتح الباب بشويش قبل تصحى زوزو!'
            : 'الساعة تلاتة الفجر… افتح الباب بالراحة قبل زوزو ما تصحى!',
        },
        {
          character_id: c3.id,
          character: c3.name_ar,
          locked_voice: c3.locked_voice,
          locked_appearance_en: c3.locked_appearance_en,
          video_query: 'orange cat sneaking hallway night',
          visual_mode: 'pure_cinema',
          micro_ui_top: '',
          micro_ui_text: '',
          accent_word: 'الأوردر',
          sfx: 'pop',
          voiceover: chosenDialect === 'gulf'
            ? 'حط الأوردر هنا… بس ليش لمبة الكاميرا تنور؟!'
            : 'سيب الأوردر هنا… بس لمبة الكاميرا بتنور ليه؟!',
        },
        {
          character_id: c1.id,
          character: c1.name_ar,
          locked_voice: c1.locked_voice,
          locked_appearance_en: c1.locked_appearance_en,
          video_query: 'calico cat staring night',
          visual_mode: 'minimal_reply',
          micro_ui_top: `${c1.name_ar} 😼 • مراقبة 24/7`,
          micro_ui_text: 'بصمتكم طلعت على الموبايل!',
          accent_word: 'مباشر',
          sfx: 'record_scratch',
          voiceover: chosenDialect === 'gulf'
            ? 'سجلتكم بث مباشر على الجوال! والخصم من المصروف!'
            : 'مصوركم بث مباشر على الموبايل! الحساب الشهر ده عليكم!',
        },
        {
          character_id: c4.id,
          character: c4.name_ar,
          locked_voice: c4.locked_voice,
          locked_appearance_en: c4.locked_appearance_en,
          video_query: 'siamese cat blue eyes night',
          visual_mode: 'luxury_outro',
          micro_ui_top: `${chRow.name} • ${chRow.handle}`,
          micro_ui_text: 'اشترك لسه الكاميرا شغالة!',
          accent_word: 'الكاميرا',
          sfx: 'pop',
          voiceover: chosenDialect === 'gulf'
            ? 'سمبو باع بندق عند الباب وهرب! اشتركوا للحلقة الجاية!'
            : 'سمبو رماها في وش بندق وهرب! اشتركوا للفضيحة الجاية!',
        },
      ],
    },
  };

  if (env?.GEMINI_API_KEY) {
    const cairoSeason = getCairoSeasonContext(cairo.date);
    const liveTrendSnap = await fetchLiveArabicTrends(env).catch(() => null);
    const egTrendsLine = [
      ...(liveTrendSnap?.trends || []).filter((t) => t?.comedy_safe !== false).slice(0, 4).map((t) => t.topic),
      ...(liveTrendSnap?.youtube_trending_eg || []).filter((v) => v?.comedy_safe !== false).slice(0, 3).map((v) => v.title?.slice(0, 48)),
    ].filter(Boolean).join(' | ');
    const bibleSpec = characters.map((c) =>
      `- id="${c.id}" | الاسم="${c.name_ar}" | الصوت الثابت="${c.locked_voice}" | الشكل الثابت="${c.locked_appearance_en}" | الشخصية والدور="${c.role_ar}" | اللزمة المميزة="${c.catchphrase_ar || ''}"`
    ).join('\n');

    const prompt = `أنت فريق الإنتاج الإبداعي المستقل في P2Media (نور كاتبة السكريبت + يارا المخرجة البصرية + فارس مخرج الأصوات + آدم SEO) لقناة «${chRow.name}» (${chRow.handle}).
${formatHelperPodBrief('production_directing')}
لديكم تفويض وحرية إخراجية كاملة لإنتاج أقوى حلقة فيروسية لمصلحة القناة بدون أي قوالب مسبقة أو إجبار مبرمج!
- **فصل السنة والجو الحقيقي في القاهرة الآن (${cairoSeason.season_ar} — ${cairo.date}):** ${cairoSeason.guidance_ar}
${egTrendsLine ? `- **ترندات مصر الحية الآن من مروان (AGT-02) للاستلهام الكوميدي الخفيف عند المناسبة (بدون سياسة):** ${egTrendsLine.slice(0, 320)}\n` : ''}${directiveAr ? `\nتوجيه الميدان الخاص لهذه الحلقة: ${String(directiveAr).slice(0, 600)}\n` : ''}${salmaProdBrief}
${agentMemory.formatted_ar ? `\nذاكرة الفريق طويلة المدى (Persistent Memory — يجب الالتزام بها وعدم تكرار أي عيب سابق):\n${agentMemory.formatted_ar.slice(0, 1200)}\n` : ''}
دستور الشخصيات المرجعي الثابت (ممنوع تغيير اسم أو صوت أو شكل أي شخصية!):
${bible.world_premise_ar ? `عالم القناة الأساسي: ${bible.world_premise_ar}\n` : ''}${bibleSpec}

الموضوع: ${effectiveTopic}
اقتراح أولي من المجلس (ولكِ يا يارا مطلق الحرية في تغييره لأسلوب إخراج أقوى يناسب الفكرة!): scene_theme=${chosenSceneTheme} | visual_engine=${chosenVisualEngine} | motion=${chosenMotionRef}
النوع: ${chosenFormat === 'short' ? `YouTube Short / TikTok سريع وخاطف (إجمالي 22–28 ثانية — **${tokenPlan.target_scenes} مشاهد سريعة رايحة جاية ومقاطعات**، كل مشهد 4 إلى 9 كلمات مصرية قصيرة ومضحكة جداً بدون إطالة!)` : `فيديو يوتيوب بودكاست/طويل حقيقي (مدة مستهدفة **${tokenPlan.target_duration_sec} ثانية** — **${tokenPlan.target_scenes} فصول/مشاهد حوارية غنية ومترابطة**، كل مشهد 28 إلى 48 كلمة مصرية طبيعية فيها شد وجذب ومقاطعات كوميدية! الفكرة الأساسية للفيديوهات الطويلة هي «بودكاست عائلة زوزو» بـ podcast_lip_sync + use_lip_sync=true!)`}
الهوية اللغوية الإلزامية الوحيدة: **عامية مصرية قاهرية طبيعية وخفيفة الدم 100%** (ممنوع تماماً الفصحى الرسمية وممنوع الخليجي وممنوع كليشيهات AI: ${AI_COMEDY_CLICHE_BANLIST.join(' ، ')}!).
${GOLD_CAIRO_SITCOM_EXAMPLES}
عناوين سابقة ممنوع تكرارها: ${recentTitles.slice(0, 6).join(' | ') || 'لا يوجد'}
أهم التاجات الحية من بحث يوتيوب الآن: ${seo.youtube_tags.slice(0, 8).join(', ')}

قواعد الإخراج الحر والجودة (صفر Hardcoding!):
1. المحتوى موجه للكبار والعائلة (25–44 سنة — Not Made for Kids) بدون أي كلمات أطفال أو مخالفات معلنين.
2. **قواعد السيت كوم القاهري الحي (${chosenFormat === 'short' ? '5 ردود سريعة رايحة جاية بالضبط — التزم بـ 5 مشاهد فقط بدون زيادة!' : `${tokenPlan.target_scenes} مشاهد حوارية مترابطة`}):**
   - المشهد 1: قفشة أو اتهام فوري في أول 1.5 ثانية.
   - المشهد 2: تبرير عبيط أو إنكار فوري يكشف طبع الشخصية.
   - المشهد 3: تريقة أو تعنتر كداب + فضيحة على الهواء!
   - المشهد 4: مفاجأة (صاحب البيت/كارثة) تخلي القوي يقلب جبان فجأة!
   - المشهد 5: قفلة مصرية غير متوقعة تموت من الضحك (ممنوع شحاتة الاشتراك أو الكومنتات في الكلام!).
   - **ممنوع تسميع اللزمات آلياً!** طبع كل قطة يبان في تصرفها وكلامها الطبيعي.
   - **واكتب كمان "alt_dialogue_draft" (${chosenFormat === 'short' ? '5 سطور بديلة' : `${tokenPlan.target_scenes} سطور بديلة`} بزاوية كوميدية مختلفة تماماً)** عشان الناقد القاسي «خالد» (AGT-14) يقارن بين النسختين ويختار أضحك واحدة!
3. **حرية الإخراج الكاملة ليارا (AGT-05):** اختاري أسلوب الإخراج اللي يخدم الفكرة بأفضل شكل (مثلاً: فيلم قصير/كوميديا موقف، وثائقي ساخر، تحقيق ومحكمة، فلوج كاميرا مهتزة، نشرة أخبار، كاميرا مراقبة ليلية، تحدي طبخ، كواليس الشقة، أو بودكاست فقط لو الفكرة فعلاً بودكاست!).
   - اختاري visual_engine بحرية تامة ("real_video_broll" | "cinematic_ai_scenes" | "hybrid_per_scene" | "podcast_lip_sync") و use_lip_sync (true فقط لو الفكرة بودكاست أو مواجهة مباشرة للكاميرا، و false في باقي أساليب الإخراج!).
   - اختاري لكل مشهد على حدة visual_source ("pixabay_video" لفيديو حقيقي متحرك، "ai_scene" لمشهد سينمائي مرسوم، أو "podcast_studio" فقط للبودكاست) و use_lip_sync بحرية كاملة!
   - اختاري hud_badge_ar بحرية (شارة قصيرة تليق بأسلوب إخراجك أو اتركيها فارغة "" لسينما صافية بدون شارة أعلى الشاشة — لا تكتبي بودكاست أبداً إلا لو الحلقة بودكاست فعلاً!).
   - اختاري color_grade (warm_cairo_cinema | cctv_night_vision | neon_street_night | documentary_crisp | studio_dramatic) و transition_style (hard_cut | smoothleft | fade | dissolve | wipeleft).
4. لكل مشهد، تكتب يارا (AGT-05) حقل scene_image_prompt_en مختصر بالإنجليزية (جملة واحدة دقيقة ~14 كلمة لوصف اللقطة DSLR بدون نص) + video_query قصيرة (3-5 كلمات) مطابقة.
5. التزم 100% بـ character_id و locked_voice و locked_appearance_en من دستور الشخصيات فوق، وممنوع تبدأ voiceover باسم الشخصية (زي "زوزو:").
6. أرجع JSON صالح فقط:
{
  "title_ar": "عنوان مصري كوميدي فضولي وجديد تماماً أقل من 72 حرف (ممنوع الفصحى!)",
  "hook_ar": "جملة الهوك المصرية في أول 1.8 ثانية",
  "thumbnail_prompt_en": "Cinematic high-contrast thumbnail matching canonical character appearance, zero text",
  "thumbnail_text_ar": "2-4 كلمات مصرية كبيرة مثيرة للفضول على الغلاف (قصيرة ومقروءة على الموبايل)",
  "thumbnail_brief": {
    "thumbnail_text_ar": "2-4 كلمات مصرية صدمة/فضول مطابقة لأحداث الحلقة الحقيقية (صفر كليك بيت مضلل!)",
    "hero_scene_index": 0,
    "badge_ar": "كلمة أو كلمتين شارة تفاعل قصيرة جداً (مثلاً: قفشة لايف / فضيحة المطبخ)",
    "emotion_focus_ar": "تعبير القط البطل في أقوى مشهد في القصة",
    "accent_hex": "#fde047"
  },
  "pinned_comment_ar": "أول تعليق مصري كوميدي بلسان زوزو يطرح سؤال يضاعف التعليقات",
  "description_ar": "وصف يوتيوب احترافي بالعامية المصرية الكوميدية (ممنوع الفصحى الإخبارية تماماً!) من 3-4 سطور: سطرين هوك مشوّق عن المصيبة اللي القطط عملوها من ورا صاحب البيت مع كلمات بحث طبيعية (دبلجة قطط مضحكة بالمصري، زوزو وسمبو وبندق وتوتة) + سطر دعوة اشتراك خفيفة الدم (بدون حشو هاشتاجات لأن آدم هيضيف الهاشتاجات المختارة في الآخر)",
  "alt_dialogue_draft": ["سطر بديل 1", "سطر بديل 2", "سطر بديل 3", "سطر بديل 4", "سطر بديل 5"],
  "script": {
    "pacing_target_sec": ${chosenFormat === 'short' ? 22 : 300},
    "directing_style_ar": "وصف حر لأسلوب الإخراج المختار لهذه الفكرة تحديداً",
    "hud_badge_ar": "شارة اختيارية مناسبة للإخراج أو فارغ لسينما صافية",
    "scene_theme": "اسم_إنجليزي_حر_يعبر_عن_ديكور_الحلقة",
    "visual_engine": "real_video_broll | cinematic_ai_scenes | hybrid_per_scene | podcast_lip_sync",
    "use_lip_sync": false,
    "visual_decision_rationale_ar": "ليه يارا والفريق اختاروا أسلوب الإخراج والمحرك ده تحديداً للفكرة دي",
    "helper_pod_contributions": ["يمنى: ...", "زياد: ...", "سارة: ..."],
    "motion_reference_style": "comedy_punch_zoom | handheld_vlog_sway | dramatic_court_tilt | news_breaking_push | cctv_night_scan | podcast_hard_cut",
    "color_grade": "warm_cairo_cinema | cctv_night_vision | neon_street_night | documentary_crisp | studio_dramatic",
    "transition_style": "hard_cut | smoothleft | fade | dissolve | wipeleft",
    "accent_hex": "#fde047",
    "scenes": [
      {"character_id": "${c3.id}", "character": "${c3.name_ar}", "locked_voice": "${c3.locked_voice}", "locked_appearance_en": "${c3.locked_appearance_en}", "visual_source": "ai_scene", "use_lip_sync": false, "scene_image_prompt_en": "Photorealistic 9:16 DSLR shot matching the chosen directing style, zero text", "video_query": "english stock video query matching character & action", "visual_mode": "minimal_notif", "micro_ui_top": "...", "micro_ui_text": "...", "accent_word": "...", "sfx": "whoosh", "voiceover": "..."},
      {"character_id": "${c2.id}", "character": "${c2.name_ar}", "locked_voice": "${c2.locked_voice}", "locked_appearance_en": "${c2.locked_appearance_en}", "visual_source": "ai_scene", "use_lip_sync": false, "scene_image_prompt_en": "...", "video_query": "...", "visual_mode": "pure_cinema", "micro_ui_top": "", "micro_ui_text": "", "accent_word": "...", "sfx": "pop", "voiceover": "..."},
      {"character_id": "${c4.id}", "character": "${c4.name_ar}", "locked_voice": "${c4.locked_voice}", "locked_appearance_en": "${c4.locked_appearance_en}", "visual_source": "ai_scene", "use_lip_sync": false, "scene_image_prompt_en": "...", "video_query": "...", "visual_mode": "pure_cinema", "micro_ui_top": "", "micro_ui_text": "", "accent_word": "...", "sfx": "pop", "voiceover": "..."},
      {"character_id": "${c1.id}", "character": "${c1.name_ar}", "locked_voice": "${c1.locked_voice}", "locked_appearance_en": "${c1.locked_appearance_en}", "visual_source": "ai_scene", "use_lip_sync": false, "scene_image_prompt_en": "...", "video_query": "...", "visual_mode": "minimal_reply", "micro_ui_top": "...", "micro_ui_text": "...", "accent_word": "...", "sfx": "record_scratch", "voiceover": "..."},
      {"character_id": "${c2.id}", "character": "${c2.name_ar}", "locked_voice": "${c2.locked_voice}", "locked_appearance_en": "${c2.locked_appearance_en}", "visual_source": "ai_scene", "use_lip_sync": false, "scene_image_prompt_en": "...", "video_query": "...", "visual_mode": "luxury_outro", "micro_ui_top": "${chRow.name}", "micro_ui_text": "${chRow.handle}", "accent_word": "...", "sfx": "pop", "voiceover": "..."}
    ]
  }
}`;
    const g = await callGeminiCreator(env, prompt, {
      maxTokens: tokenPlan.budgets.writer_AGT04,
      temperature: 0.72,
      jsonMode: true,
      thinkingLevel: 'low',
      preferredModels: strictHydrogen ? ['gemini-4-hydrogen'] : CREATIVE_WRITER_MODELS,
      strictHydrogen: Boolean(strictHydrogen),
      fastInteractive: Boolean(fastOnDemand) && !strictHydrogen,
      forbidGroq: true,
    });
    const parsed = extractJsonSafe(g?.text);
    if (strictHydrogen && !(parsed?.title_ar && Array.isArray(parsed?.script?.scenes) && parsed.script.scenes.length >= 4 && g?.model === 'gemini-4-hydrogen')) {
      return {
        ok: false,
        retryable: true,
        status: 'HYDROGEN_BUSY_RETRY',
        model_required: 'gemini-4-hydrogen',
        detail: 'gemini-4-hydrogen is currently busy (503 high demand) — retry politely in 60-90s.',
      };
    }
    const maxAllowedScenes = chosenFormat === 'long' ? 16 : 8;
    if (parsed?.title_ar && Array.isArray(parsed?.script?.scenes) && parsed.script.scenes.length >= 4 && parsed.script.scenes.length <= maxAllowedScenes) {
      // Hard 5-scene cap for Shorts so 2 Shorts/day strictly fit inside free HF ZeroGPU (~206s/300s) + Gemini 3.8 TTS (10/20)!
      if (chosenFormat === 'short' && parsed.script.scenes.length > 5) {
        const sc = parsed.script.scenes;
        parsed.script.scenes = [...sc.slice(0, 4), sc[sc.length - 1]];
        if (Array.isArray(parsed.alt_dialogue_draft) && parsed.alt_dialogue_draft.length > 5) {
          parsed.alt_dialogue_draft = [...parsed.alt_dialogue_draft.slice(0, 4), parsed.alt_dialogue_draft[parsed.alt_dialogue_draft.length - 1]];
        }
      }
      // Enforce immutable character voices & appearances from Character Bible (hard invariant!)
      const charMap = Object.fromEntries(characters.map((c) => [c.id, c]));
      for (const s of parsed.script.scenes) {
        const canonical = charMap[s.character_id] || characters.find((c) => c.name_ar === s.character);
        if (canonical) {
          s.character_id = canonical.id;
          s.character = canonical.name_ar;
          s.locked_voice = canonical.locked_voice;
          s.locked_appearance_en = canonical.locked_appearance_en;
        }
      }
      if (!String(parsed.script.scene_theme || '').trim()) {
        parsed.script.scene_theme = chosenSceneTheme;
      }
      if (!String(parsed.script.visual_engine || '').trim()) {
        parsed.script.visual_engine = chosenVisualEngine;
      }
      if (typeof parsed.script.use_lip_sync !== 'boolean') {
        parsed.script.use_lip_sync = chosenUseLipSync;
      }
      if (!ALLOWED_MOTION_REFS.has(String(parsed.script.motion_reference_style || ''))) {
        parsed.script.motion_reference_style = chosenMotionRef;
      }
      // Attach autonomous agent-selected YouTube `publishAt` schedule from Council (if valid & future!)
      const recPublishHhmm = String(councilSlot?.recommended_publish_time_cairo || '').trim();
      if (recPublishHhmm) {
        const sched = buildScheduledPublishAtIso(recPublishHhmm, { baseDateCairo: cairo.date, rollToNextDay: true });
        parsed.script.recommended_publish_time_cairo = recPublishHhmm;
        parsed.script.scheduled_publish_at = sched.scheduled_publish_at_utc;
        parsed.script.publish_schedule_mode = sched.mode;
      }
      episodeData = parsed;
      generationModel = g.model || 'gemini';
    }
  }

  // Reuse the live healthy model resolved in Stage 1 first so Stages 2/3 never re-hit 503/429 models!
  const stickyModels = strictHydrogen
    ? ['gemini-4-hydrogen']
    : ((generationModel && generationModel !== 'offline_fallback' && generationModel !== 'gemini')
        ? [generationModel, ...CREATIVE_WRITER_MODELS.filter((m) => m !== generationModel)]
        : CREATIVE_WRITER_MODELS);

  // Re-calibrate dynamic token plan against ACTUAL generated scene count so Stages 2-3 get exact headroom!
  const actualTokenPlan = allocateDynamicTokenBudget({
    format: chosenFormat,
    targetDurationSec: requestedDurSec,
    scenesCount: episodeData?.script?.scenes?.length || tokenPlan.target_scenes,
    episodeMode: isPodcastPlan ? 'podcast_locked' : 'dynamic_story_world',
  });

  // Stage 2 — AGT-14 (خالد): Skip critic rewrite if Stage 1 hit offline_fallback (preserve clean quota_wait_retry!)
  const altDraftLines = Array.isArray(episodeData?.alt_dialogue_draft) ? episodeData.alt_dialogue_draft : [];
  const khaledEval = generationModel === 'offline_fallback'
    ? { episodeData, khaledReport: { agent: 'AGT-14 خالد (skipped_offline_fallback)', critic_score_10: null, roast_ar: 'تم إيقاف المراجعة لأن السكريبت بانتظار تجديد الكوتا.' } }
    : await roastAndSelectWithKhaled(env, {
        channel: chRow,
        episodeData,
        altDraftLines,
        topicAr: effectiveTopic,
        format: chosenFormat,
        preferredModels: stickyModels,
        maxTokens: actualTokenPlan.budgets.critic_AGT14,
        strictHydrogen: Boolean(strictHydrogen),
      });
  episodeData = khaledEval.episodeData;
  const khaledReport = khaledEval.khaledReport;
  delete episodeData.alt_dialogue_draft;

  // Stage 3 (AGT-12 مازن) + AGT-08 (آدم SEO) + AGT-15 (مالك Dynamic Director) run IN PARALLEL!
  const [comedyEval, seoRes, directorEval] = await Promise.all([
    evaluateAndSharpenComedy(env, {
      channel: chRow,
      episodeData,
      dialect: chosenDialect,
      format: chosenFormat,
      preferredModels: stickyModels,
      maxTokens: actualTokenPlan.budgets.comedy_AGT12,
      strictHydrogen: Boolean(strictHydrogen),
    }),
    researchLiveTagsAndHashtags(env, {
      topicAr: effectiveTopic,
      titleAr: episodeData.title_ar,
      directingStyleAr: episodeData?.script?.directing_style_ar || '',
      channel: chRow,
      dialect: chosenDialect,
      format: chosenFormat,
      skipAiSeo: false,
    }),
    directEpisodeVisualStoryboard(env, {
      channel: chRow,
      episodeData,
      format: chosenFormat,
      topicAr: effectiveTopic,
      preferredModels: stickyModels,
      maxTokens: actualTokenPlan.budgets.director_AGT15,
      strictHydrogen: Boolean(strictHydrogen),
    }),
  ]);
  // Protect Khaled's >=9.0/10 Gemini script from ever being downgraded by a backup Groq model in Mazen!
  const khaledWasHighGemini = Number(khaledReport?.critic_score_10 || 0) >= 9.0
    && !String(khaledReport?.agent || '').includes('groq');
  const mazenUsedBackup = String(comedyEval?.comedyReport?.agent || '').includes('groq');
  const comedyReport = (khaledWasHighGemini && mazenUsedBackup)
    ? {
        ...comedyEval.comedyReport,
        verdict: 'PRESERVED_KHALED_GOLD_SCRIPT',
        sharpened: false,
        punchline_note_ar: 'حُفظ سكريبت خالد الذهبي (9+/10 على Gemini) بدون تعديل من الموديل الاحتياطي.',
      }
    : comedyEval.comedyReport;
  if (!(khaledWasHighGemini && mazenUsedBackup)) {
    episodeData = comedyEval.episodeData;
  }
  seo = seoRes;
  // Merge AGT-15 مالك's dynamic storyboard onto Mazen-sharpened scenes without overwriting sharpened voiceovers!
  const directedScenes = directorEval?.episodeData?.script?.scenes || [];
  if (Array.isArray(episodeData?.script?.scenes)) {
    episodeData.script.director_storyboard = directorEval?.directorReport || null;
    for (let i = 0; i < episodeData.script.scenes.length; i++) {
      const ds = directedScenes[i];
      if (!ds?.director_plan) continue;
      episodeData.script.scenes[i].director_plan = ds.director_plan;
      if (ds.director_plan.episode_mode === 'podcast_locked') {
        episodeData.script.scenes[i].visual_source = 'podcast_studio';
        episodeData.script.scenes[i].bg_prompt_en = '';
      } else {
        if (ds.bg_prompt_en) episodeData.script.scenes[i].bg_prompt_en = ds.bg_prompt_en;
        if (ds.scene_image_prompt_en) episodeData.script.scenes[i].scene_image_prompt_en = ds.scene_image_prompt_en;
      }
    }
  }
  const directorReport = directorEval?.directorReport || null;

  // Clean speaker name prefixes & numbered draft tags deterministically after comedy sharpening
  if (Array.isArray(episodeData?.script?.scenes)) {
    for (const sc of episodeData.script.scenes) {
      sc.voiceover = String(sc.voiceover || '')
        .replace(/^\s*\d+\s*\[[^\]]+\]\s*[:：]?\s*/gi, '')
        .replace(/^\s*(?:زوزو|بندق|سمبو|توتة|توتا)\s*[:：]\s*/gi, '')
        .trim();
    }
  }
  const baseDesc = String(episodeData.description_ar || '').replace(/(?:#[\u0600-\u06FFa-zA-Z0-9_]+\s*)+$/g, '').trim();
  episodeData.description_ar = `${baseDesc}\n\n${(seo.youtube_hashtags || []).join(' ')}`.trim();

  // AGT-07 (هاجر): Pre-Upload 100-Point YPP Monetization & Format-Duration Audit + Autonomous Self-Healing Loop!
  let finalFormat = chosenFormat;
  let yppReport = runYppMonetizationAudit({
    channel: chRow,
    episode: { ...episodeData, format: finalFormat, seo },
    recentTitles,
  });
  let autoHealed = false;
  let healNote = null;
  if (!yppReport.can_auto_publish) {
    const healed = await selfHealEpisodeForYpp(env, {
      channel: chRow,
      episodeData,
      format: finalFormat,
      seo,
      recentTitles,
      yppReport,
    });
    episodeData = healed.episodeData;
    finalFormat = healed.resolvedFormat || finalFormat;
    yppReport = healed.yppReport;
    autoHealed = healed.autoHealed;
    healNote = healed.healNote;
    if (autoHealed && healNote) {
      await recordAgentMemory(db, {
        channelId,
        agentId: 'AGT-07',
        memoryType: 'avoid_rule',
        titleAr: `تنبيه هاجر التلقائي (${cairo.date})`,
        lessonAr: healNote,
        importance: 8,
      });
    }
  }

  // Pre-save production guards (zero interference in agent creative decisions):
  // 1) Sanitize impossible 2nd-person self-address ("يا سمبو" spoken by Sambo) before render
  // 2) Keep 2D lip-sync disabled on dynamic non-podcast Short ai_scene shots (prevents synthetic mouth warp)
  if (Array.isArray(episodeData?.script?.scenes)) {
    const spkClean = sanitizeSpeakerSelfAttribution(episodeData.script.scenes);
    episodeData.script.scenes = spkClean.scenes.map((sc) => {
      if (finalFormat === 'short' && String(sc?.visual_source || 'ai_scene') !== 'podcast_studio') {
        return { ...sc, use_lip_sync: false };
      }
      return sc;
    });
    if (finalFormat === 'short' && String(episodeData.script.visual_engine || '') !== 'podcast_lip_sync') {
      episodeData.script.use_lip_sync = false;
    }
  }

  const epId = uid('EP');
  // NEVER queue an offline_fallback script for render/publish when Gemini API quota is exhausted!
  const publishStatus = generationModel === 'offline_fallback'
    ? 'quota_wait_retry'
    : (yppReport.can_auto_publish ? 'ypp_approved_ready_to_render' : 'needs_ypp_fix');
  await db.prepare(
    `INSERT INTO creator_episodes (
      id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
      script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    epId, channelId, effectiveMeetingId || '', finalFormat, chosenDialect,
    episodeData.title_ar, episodeData.hook_ar, episodeData.description_ar,
    JSON.stringify({
      ...episodeData.script,
      scene_theme: episodeData.script?.scene_theme || chosenSceneTheme,
      motion_reference_style: episodeData.script?.motion_reference_style || chosenMotionRef,
      comedy_report: comedyReport,
      khaled_critic_report: khaledReport,
      director_report: directorReport,
      algorithm_fit: algorithmFit,
      token_allocation_plan: actualTokenPlan,
      thumbnail_prompt_en: episodeData.thumbnail_prompt_en,
      thumbnail_text_ar: episodeData.thumbnail_text_ar,
      thumbnail_brief: episodeData.thumbnail_brief || {
        thumbnail_text_ar: episodeData.thumbnail_text_ar || episodeData.title_ar?.slice(0, 24) || '',
        hero_scene_index: 0,
        badge_ar: '',
        emotion_focus_ar: '',
        accent_hex: episodeData.script?.accent_hex || '#fde047',
      },
      pinned_comment_ar: episodeData.pinned_comment_ar,
      auto_healed: autoHealed,
      heal_note: healNote,
    }),
    JSON.stringify(seo), yppReport.score, yppReport.verdict, JSON.stringify({ ...yppReport, auto_healed: autoHealed, heal_note: healNote }),
    publishStatus, cairo.iso, cairo.iso
  ).run();

  await runEpisodeLifecycleIntelligenceHook(db, env, {
    stage: 'pre_generate',
    channelId,
    episodeId: epId,
    meetingId: latestMtg?.id || null,
    modelUsed: generationModel,
    yppScore: yppReport?.score ?? null,
    qaPassed: Boolean(yppReport?.can_auto_publish),
  }).catch(() => {});

  // Real-time Step 2/6 Telegram Stage Report (whenever Founder Telegram credentials exist in live env)
  try {
    const tgToken = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const tgChatId = String(env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
    if (tgToken && tgChatId && env?.DISABLE_STAGE_TELEGRAM !== 'true') {
      const statusBadge = publishStatus === 'ypp_approved_ready_to_render'
        ? '✅ جاهزة في الطابور للرندر'
        : (publishStatus === 'quota_wait_retry' ? '⏸️ بانتظار تجديد الكوتا (quota_wait_retry)' : `⚠️ ${publishStatus}`);
      const stageMsg =
        `✍️ [خطوة 2/6 — السكريبت والمراجعة]\n` +
        `• القناة: ${channelId}\n` +
        `• الحلقة: ${epId} — «${episodeData.title_ar || 'بدون عنوان'}»\n` +
        `• الموديل: ${generationModel} | خالد (AGT-14): ${khaledReport?.critic_score_10 ?? '-'}/10 | YPP (هاجر): ${yppReport.score}/100\n` +
        `• الحالة: ${statusBadge}`;
      await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ chat_id: tgChatId, text: stageMsg }),
      }).catch(() => {});
    }
  } catch (_) {}

  // P2Media V4 Persistent Production State Machine checkpointing (non-fatal if mock DB in legacy unit tests)
  let productionState = generationModel === 'offline_fallback' ? 'RETRY_PENDING' : 'STORYBOARD_APPROVED';
  try {
    await transitionEpisodeState(db, {
      episodeId: epId,
      channelId,
      nextState: 'PLANNED',
      checkpointKey: 'planned',
      checkpointData: { topic: effectiveTopic, format: finalFormat, dialect: chosenDialect },
    });
    if (generationModel !== 'offline_fallback') {
      await transitionEpisodeState(db, {
        episodeId: epId,
        channelId,
        nextState: 'SCRIPT_APPROVED',
        checkpointKey: 'script',
        checkpointData: { model: generationModel, khaled_score: khaledReport?.critic_score_10, ypp_score: yppReport.score },
      });
      await transitionEpisodeState(db, {
        episodeId: epId,
        channelId,
        nextState: 'STORYBOARD_APPROVED',
        checkpointKey: 'storyboard',
        checkpointData: { director: 'AGT-15 مالك', episode_mode: directorReport?.episode_mode || 'dynamic_story_world', scenes_count: episodeData?.script?.scenes?.length || 0 },
      });
    } else {
      await transitionEpisodeState(db, {
        episodeId: epId,
        channelId,
        nextState: 'RETRY_PENDING',
        checkpointKey: 'quota_wait',
        errorMsg: 'LLM quota exhausted during script generation',
      });
    }
  } catch { /* preserve compatibility with minimal mock D1 in older tests */ }

  // Record decisions without assuming retrieved memories were applied (AGT-04, AGT-14, AGT-15)
  try {
    await Promise.all([
      recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-04',
        decisionType: 'episode_script_creation',
        decisionSummaryAr: `كتابة سكريبت ${epId} (${finalFormat}): «${episodeData.title_ar}»`,
        rationaleAr: `اختيار موضوع «${effectiveTopic.slice(0, 70)}» وهوك «${String(episodeData.hook_ar || '').slice(0, 70)}» بالعامية المصرية.`,
        evidenceCited: { episode_id: epId, model: generationModel, format: finalFormat, scenes_count: episodeData?.script?.scenes?.length || 0 },
        outcomeStatus: publishStatus,
      }).catch(() => {}),
      recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-14',
        decisionType: 'critic_loop_verdict',
        decisionSummaryAr: `تقييم خالد للحلقة ${epId}: ${khaledReport?.critic_score_10 ?? '-'}/10 (${khaledReport?.critic_loop_rounds ?? 0} جولة)`,
        rationaleAr: khaledReport?.roast_ar || 'فحص الإيقاع واللهجة القاهرية.',
        evidenceCited: { episode_id: epId, hook_score_10: khaledReport?.hook_score_10, pacing_score_10: khaledReport?.pacing_score_10 },
        outcomeStatus: generationModel === 'offline_fallback' ? 'SKIPPED_QUOTA' : (Number.isFinite(khaledReport?.critic_score_10) ? 'EVALUATED' : 'NOT_EVALUATED'),
      }).catch(() => {}),
      recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-15',
        decisionType: 'dynamic_visual_direction',
        decisionSummaryAr: `إخراج مالك ${epId}: وضع ${directorReport?.episode_mode || 'dynamic_story_world'} (${chosenVisualEngine})`,
        rationaleAr: directorReport?.director_vision_ar || 'تصميم مشاهد ديناميكية مطابقة لأحداث القصة.',
        evidenceCited: { episode_id: epId, episode_mode: directorReport?.episode_mode, scene_theme: episodeData?.script?.scene_theme },
        outcomeStatus: publishStatus,
      }).catch(() => {}),
    ]);
  } catch { /* non-fatal on minimal mock D1 */ }

  return {
    id: epId,
    channel_id: channelId,
    meeting_id: effectiveMeetingId || '',
    format: finalFormat,
    dialect: chosenDialect,
    ...episodeData,
    seo,
    khaled_critic_report: khaledReport,
    comedy_report: comedyReport,
    director_report: directorReport,
    algorithm_fit: algorithmFit,
    ypp_score: yppReport.score,
    ypp_verdict: yppReport.verdict,
    ypp_report: yppReport,
    auto_healed: autoHealed,
    heal_note: healNote,
    generation_source: generationModel,
    publish_status: publishStatus,
    production_state: productionState,
    token_allocation_plan: actualTokenPlan,
    created_at: cairo.iso,
  };
}

