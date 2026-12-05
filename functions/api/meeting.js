import {
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  extractJsonSafe,
  fetchLiveArabicTrends,
  isAuthorizedRequest,
  jsonResponse,
  researchLiveTagsAndHashtags,
  uid,
} from '../_creator-core.js';
import { probeLiveCapabilities } from './resources.js';

export async function conveneChannelExecutiveMeeting(env, { channelId = 'zozo_crew', meetingSlot = '09:00_daily_council', notifyTelegram = false } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  await ensureCreatorTables(db);

  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!chRow) throw new Error(`Channel ${channelId} not found`);
  const bible = JSON.parse(chRow.character_bible_json || '{}');

  const recentEps = (await db.prepare(
    'SELECT title_ar, format, dialect, ypp_score, publish_status, views_count, ctr_percent, avg_pct_viewed FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 6'
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

  // Live SEO, Real-Time Egypt/Gulf Breaking Trends, AND Live Infrastructure/Quota Self-Diagnostics!
  const [seoProbe, trendRadar, sysDiag] = await Promise.all([
    researchLiveTagsAndHashtags(env, {
      topicAr: chRow.niche_ar,
      channel: chRow,
      dialect: 'egyptian',
      format: 'short',
    }),
    fetchLiveArabicTrends(),
    probeLiveCapabilities(env),
  ]);
  const liveTrendsStr = (trendRadar.trends || []).map((t) => `[${t.country_ar}] ${t.topic}`).join(' | ') || 'غلاء الأسعار، الجو والمصيف، كرة القدم، مقالب البيت';
  const liveResourcesStr = JSON.stringify({
    gemini_image_api: sysDiag.probes?.gemini_image_api?.status,
    gemini_omni_video_api: sysDiag.probes?.gemini_omni_video_api?.status,
    cloudflare_flux_images: sysDiag.probes?.cloudflare_flux_images?.status,
    gemini_tts_voices: sysDiag.probes?.gemini_tts_voices?.status,
    bottlenecks: sysDiag.credit_bottlenecks_detected,
  });

  const charsSummary = (bible.characters || []).map((c) => `${c.name_ar} (صوت ثابت: ${c.locked_voice}, شكل ثابت: ${c.locked_appearance_en})`).join(' | ');
  const recentTitles = recentEps.map((e) => e.title_ar).join(' | ') || 'لا توجد حلقات جديدة بعد عبر CreatorOS';

  let decision = {
    meeting_summary_ar: `اجتمع فريق ${chRow.name} بالكامل (كريم CEO + مروان Outliers + سلمى Analytics + نور + يارا + فارس + هاجر YPP + آدم SEO + جنى + طارق) بناءً على الإحصائيات الحقيقية (${chRow.subscribers} مشترك، ${chRow.views_28d} مشاهدة، CTR ${chRow.ctr_percent}%، احتفاظ ${chRow.avg_pct_viewed}%). قرار اليوم: رفع الاحتفاظ في الـ Shorts لـ 90%+ عبر حلقات سريعة (24–30 ثانية) باللهجة الخليجية والمصرية مع تثبيت شكل وأصوات الشخصيات المرجعية 100%.`,
    growth_diagnosis_ar: `الفيديوهات الطويلة بتجيب 6,400 ظهور لكن الـ CTR (${chRow.ctr_percent}%) محتاج صور مصغرة وعناوين فضول أعلى، والـ Shorts محتاجة تقصير لـ 25 ثانية عشان متوسط المشاهدة يطلع فوق 90% فيضرب خوارزمية المليون!`,
    outlier_ideas: [
      {
        title_ar: 'سمبو وبندق فتحوا التلاجة الساعة 3 الفجر… وزوزو كشفتهم بكاميرا المطبخ! 😱🐱',
        format: 'short',
        dialect: 'gulf',
        target_duration_sec: 26,
        why_viral_ar: 'نسخة «الساعة 3 الفجر بالخليجي» جابت 532 مشاهدة (أعلى 21 مرة!) — نكرر الثيمة بسيناريو أسرع 26 ثانية ومفاجأة في آخر 3 ثواني.',
      },
      {
        title_ar: 'لما راعي البيت يجيب أكل رخيص… زوزو أعلنت الإضراب الرسمي! 😂🐾',
        format: 'short',
        dialect: 'egyptian',
        target_duration_sec: 24,
        why_viral_ar: 'الدبلجة الكوميدية السريعة جابت 1,179 مشاهدة — حوار سريع بين زوزو وبندق بدون أي ثانية مملة.',
      },
      {
        title_ar: 'محاكمة راعي البيت بتهمة التأخير في العشا! ⚖️🐱 | بودكاست عائلة زوزو #2',
        format: 'long',
        dialect: 'egyptian',
        target_duration_sec: 360,
        why_viral_ar: 'الفيديوهات الطويلة بتسحب 45% Browse + 44% Suggested — نركز على Thumbnail فضولي ناري لرفع الـ CTR فوق 7%.',
      },
    ],
    today_primary_slot: {
      format: 'short',
      dialect: 'egyptian',
      scene_theme: chRow.id === 'zozo_crew' ? 'cctv_3am' : 'home_pov',
      target_duration_sec: 32,
      topic_ar: chRow.id === 'zozo_crew'
        ? 'سمبو وبندق خططوا يفتحوا الثلاجة الساعة 3 الفجر بس زوزو نصبتلهم كمين بكاميرا المطبخ'
        : 'إزاي صاحب متجر الملابس في مصر يضاعف ردوده بالليل أوتوماتيك بدون موظف شفت ليلي',
      hook_ar: chRow.id === 'zozo_crew'
        ? 'الساعة ٣ الفجر… وسمبو فاكر محدش شايفه!'
        : 'العميل بيبعت الساعة ١ بالليل ولو مردتش بيكلم غيرك!',
      why_chosen_ar: 'قرّر المجلس تنفيذها فوراً لرفع الاحتفاظ فوق 80% بدون انتظار موافقة.',
    },
    today_secondary_slot: {
      format: 'short',
      dialect: 'egyptian',
      scene_theme: chRow.id === 'zozo_crew' ? 'zozo_podcast' : 'home_pov',
      target_duration_sec: 34,
      topic_ar: chRow.id === 'zozo_crew'
        ? 'بودكاست زوزو: بندق وزوزو بيحاكموا صاحب البيت عشان جاب تونة رخيصة'
        : 'أشهر غلطة بتضيّع نص مبيعات صفحات الملابس في مصر',
      hook_ar: chRow.id === 'zozo_crew'
        ? 'إيه التونة أم 5 جنيه دي يا حاج؟!'
        : 'غلطة واحدة في الرد بتخسّرك نص أوردرات اليوم!',
      why_chosen_ar: 'تنويع الديكور لبودكاست مصري عشان الجمهور المصري (24.5%) يتفاعل ويعلي الاشتراكات.',
    },
    autonomy_mode: 'FULL_EXECUTIVE_AUTONOMY',
    autonomous_actions: [
      'اعتماد الحلقتين أوتوماتيك وتجهيزهم للاستوديو بدون انتظار موافقة',
      'تفعيل فحص هاجر YPP مع الإصلاح الذاتي التلقائي لأي ملاحظة قبل الرندر',
      'فحص سلمى التلقائي لأي عنوان CTR أقل من 4.5% وتحسينه فوراً',
    ],
    ypp_priority_ar: chRow.ypp_status === 'country_pending_then_grow_to_1000'
      ? 'أولوية قصوى: ضبط Country of Residence = Egypt في YouTube Studio + الالتزام الصارم بتصنيف Not Made for Kids وأصالة الحوار.'
      : 'الالتزام الكامل بمعايير YPP (أصالة 100% + صفر كوبيرايت + Not Made for Kids + تنويع الديكورات لمنع التكرار).',
  };
  let modelUsed = 'creator_council_curated';

  if (env?.GEMINI_API_KEY) {
    const prompt = `أنت مجلس الخبراء التنفيذي المستقل (10 Agents) في P2Media (by P2Tech Holding) لإدارة وتنمية قناة «${chRow.name}» (${chRow.handle}) بتاريخ ${cairo.date} (${meetingSlot}).
تفويضك التنفيذي الكامل:
- لديكم تفويض كامل 100% وحرية إبداعية مطلقة (بدون أي قيود على قوالب ثابتة!) لابتكار **أي فكرة أو عالم جديد تماماً** يناسب «عائلة زوزو» (بودكاست، كاميرا 3 الفجر، شارك تانك، نشرة أخبار عاجلة للقطط، تحقيق بوليسي مين كسر الفازة، عيادة بيطرية، شيف مطبخ، محكمة، إنترفيو شغل، مصيف، أو أي ترند عربي جديد!) لمصلحة نمو القناة وتفعيل الأرباح YPP — بدون طلب أي موافقة من صاحب القناة!
- لكل حلقة، اختاروا أيضاً مرجع التحريك والكاميرا (motion_reference_style) المناسب من: "podcast_hard_cut" | "cctv_night_scan" | "news_breaking_push" | "comedy_punch_zoom" | "dramatic_court_tilt" | "handheld_vlog_sway"، واضبطوا مدة الـ Shorts على 18–32 ثانية لرفع الاحتفاظ فوق 85%.
- قاعدة الهوية اللغوية الحاسمة بإشراف نادية (AGT-13 مسؤولة الخوارزمية): التزموا بـ «عامية مصرية كوميدية صافية (egyptian)» في 100% من الحلقات لحماية تجميع الخوارزمية حتى الوصول لـ 1,000 مشترك (ممنوع اقتراح gulf طالما نادية تمنع تشتيت الجمهور!).
- المطلوب أيضاً تقييم تأثير أي قرار على وحدة الخوارزمية والجمهور في حقل algorithm_cohesion_note_ar.

بيانات القناة الحقيقية الآن:
- النيتش: ${chRow.niche_ar}
- المشتركين: ${chRow.subscribers} | مشاهدات 28 يوم: ${chRow.views_28d} | ساعات المشاهدة: ${chRow.watch_hours_28d}
- نسبة النقر CTR: ${chRow.ctr_percent}% | متوسط الاحتفاظ AVP: ${chRow.avg_pct_viewed}% | حالة الربح YPP: ${chRow.ypp_status}
- دستور الشخصيات الثابت (ممنوع تغيير الشكل أو الصوت المرجعي!): ${charsSummary}
- أحدث اقتراحات بحث يوتيوب الحية من آدم (AGT-08): ${(seoProbe.live_autocomplete_samples || []).join(' | ') || 'قطط مضحكة، دبلجة قطط'}
- ترندات مصر والسعودية الحية الآن من مروان (AGT-02 — استغل أي ترند مناسب بشكل كوميدي ذكي مع القطط!): ${liveTrendsStr}
- حالة الموارد والكريديت الحية على السيرفر الآن (مفحوصة لحظياً!): ${liveResourcesStr}
- حلقات نُشرت أو جُهزت مؤخراً (ممنوع تكرار عناوينها أو أفكارها!): ${recentTitles}

المطلوب من مجلس الـ 13 خبير (كريم CEO + مروان Trend Radar + مازن الكوميديا + نادية الخوارزمية + سلمى Analytics + نور + يارا + فارس + هاجر YPP + آدم SEO + جنى + طارق + ليلى QA):
1. تشخيص رقمي صادق لنقاط القوة والضعف في القناة + شرح واضح في حقل credit_crisis_solution_ar لكيفية حل أي نقص كريديت (مثلاً استغلال Cloudflare Flux المجاني 100 صورة/يوم + IPD Vision Lip-Sync عند توقف Gemini Image Free Tier!).
2. اقتراح **4 قرارات إبداعية وتنفيذية مختلفة تماماً** في حقل autonomous_decisions_4 (بـ 4 عوالم و4 مراجع حركة و4 استراتيجيات إنتاج مختلفة تتغلب على أزمة الكريديت بـ 0 جنيه وكلها بالعامية المصرية الموحدة حسب قرار نادية!).
3. اعتماد حلقتي اليوم (today_primary_slot + today_secondary_slot) من أفضل قرارين من الأربعة!
أرجع JSON صالح فقط بهذا الشكل:
{
  "autonomy_mode": "FULL_EXECUTIVE_AUTONOMY",
  "meeting_summary_ar": "ملخص تنفيذي حاسم من 3 جمل بما قرره ونفذه الفريق اليوم بدون انتظار موافقة",
  "growth_diagnosis_ar": "تشخيص رقمي دقيق للـ CTR والاحتفاظ وكيفية الوصول لأول 1,000 مشترك والمليون مشاهدة",
  "algorithm_cohesion_note_ar": "قرار نادية بخصوص وحدة اللهجة المصرية والجمهور",
  "credit_crisis_solution_ar": "كيف تغلب الفريق هندسياً وإبداعياً على قيود الكريديت بـ 0 جنيه بناءً على الفحص الحي",
  "autonomous_actions": ["قرار تنفيذي 1 تم اعتماده", "قرار تنفيذي 2 تم اعتماده"],
  "autonomous_decisions_4": [
    {"decision_no": 1, "title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "vet_clinic", "motion_reference_style": "comedy_punch_zoom", "credit_workaround_ar": "توليد 4 مشاهد عيادة بيطرية بـ Cloudflare Flux مجاناً + IPD Lip-Sync", "topic_ar": "...", "hook_ar": "..."},
    {"decision_no": 2, "title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "chef_kitchen", "motion_reference_style": "handheld_vlog_sway", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "..."},
    {"decision_no": 3, "title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "job_interview", "motion_reference_style": "dramatic_court_tilt", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "..."},
    {"decision_no": 4, "title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "supermarket_crisis", "motion_reference_style": "news_breaking_push", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "..."}
  ],
  "outlier_ideas": [
    {"title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "vet_clinic", "motion_reference_style": "comedy_punch_zoom", "target_duration_sec": 24, "why_viral_ar": "..."},
    {"title_ar": "...", "format": "short", "dialect": "egyptian", "scene_theme": "chef_kitchen", "motion_reference_style": "handheld_vlog_sway", "target_duration_sec": 24, "why_viral_ar": "..."},
    {"title_ar": "...", "format": "long", "dialect": "egyptian", "scene_theme": "shark_tank", "motion_reference_style": "podcast_hard_cut", "target_duration_sec": 300, "why_viral_ar": "..."}
  ],
  "today_primary_slot": {"format": "short", "dialect": "egyptian", "scene_theme": "...", "motion_reference_style": "comedy_punch_zoom", "target_duration_sec": 24, "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "today_secondary_slot": {"format": "short", "dialect": "egyptian", "scene_theme": "...", "motion_reference_style": "handheld_vlog_sway", "target_duration_sec": 24, "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "ypp_priority_ar": "..."
}`;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 1950, temperature: 0.6, jsonMode: true });
    const parsed = extractJsonSafe(g?.text);
    if (parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) {
      decision = { autonomy_mode: 'FULL_EXECUTIVE_AUTONOMY', ...parsed };
      modelUsed = g.model;
    }
  }

  const mtgId = uid('CMTG');
  await db.prepare(
    `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES (?, ?, ?, ?, 'AGT-01', ?, ?, ?, ?, ?)`
  ).bind(
    mtgId, channelId, cairo.date, meetingSlot,
    JSON.stringify({ subscribers: chRow.subscribers, views_28d: chRow.views_28d, ctr_percent: chRow.ctr_percent, avg_pct_viewed: chRow.avg_pct_viewed }),
    JSON.stringify(decision.outlier_ideas || []),
    JSON.stringify(decision), modelUsed, cairo.iso
  ).run();

  if (notifyTelegram) {
    const botToken = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
    const chatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
    if (botToken && chatId) {
      const humanMsg = `صباح الفل يا محمود! 👋 أنا طارق — فريق خبراء «${chRow.name}» خلّص اجتماعه (${mtgId}) واعتمد خطة النهاردة ودخلنا على التنفيذ فوراً (بدون ما نعطّلك بموافقات).\n\n📊 وضع القناة: ${chRow.subscribers} مشترك | ${chRow.views_28d} مشاهدة آخر 28 يوم | CTR ${chRow.ctr_percent}%.\n\n🎬 اللي اعتمدناه وهيتنفذ أوتوماتيك النهاردة:\n1) الحلقة الأولى (${decision.today_primary_slot?.scene_theme || 'auto'} / ${decision.today_primary_slot?.dialect || 'gulf'}): ${decision.today_primary_slot.topic_ar}\n   الهوك: «${decision.today_primary_slot.hook_ar}»\n2) الحلقة التانية (${decision.today_secondary_slot?.scene_theme || 'auto'} / ${decision.today_secondary_slot?.dialect || 'egyptian'}): ${decision.today_secondary_slot?.topic_ar || ''}\n\n💰 حراسة هاجر للأرباح (YPP): ${decision.ypp_priority_ar}\n\nالفريق شغال أوتوماتيك — لو عندك أي توجيه استثنائي بس ابعتلي، غير كده سيبها علينا! 🚀`;
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({ chat_id: chatId, text: humanMsg.slice(0, 3900) }),
      }).catch(() => {});
      await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(uid('MSG'), channelId, 'agent_gm', humanMsg, `meeting:${mtgId}`, cairo.iso).run().catch(() => {});
    }
  }

  return {
    id: mtgId,
    channel_id: channelId,
    meeting_date: cairo.date,
    meeting_slot: meetingSlot,
    model_used: modelUsed,
    live_seo_probe: seoProbe,
    live_trend_radar: trendRadar,
    live_system_diagnostics: sysDiag,
    decision,
    created_at: cairo.iso,
  };
}

export async function onRequest({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (!env?.DB) return jsonResponse(503, { detail: 'D1 database binding missing' });
  await ensureCreatorTables(env.DB);

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    const row = await env.DB.prepare('SELECT * FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(channelId).first().catch(() => null);
    if (!row) {
      const fresh = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: 'auto_daily_council', notifyTelegram: false });
      return jsonResponse(200, fresh);
    }
    return jsonResponse(200, {
      id: row.id,
      channel_id: row.channel_id,
      meeting_date: row.meeting_date,
      meeting_slot: row.meeting_slot,
      model_used: row.model_used,
      decision: JSON.parse(row.decision_json || '{}'),
      outliers: JSON.parse(row.outliers_json || '[]'),
      created_at: row.created_at,
    });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const channelId = String(body.channel_id || 'zozo_crew');
    const slot = String(body.meeting_slot || 'manual_1click_council').slice(0, 40);
    const notify = Boolean(body.notify_telegram);
    const res = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: slot, notifyTelegram: notify });
    return jsonResponse(201, res);
  }

  return jsonResponse(405, { detail: 'Method not allowed' });
}
