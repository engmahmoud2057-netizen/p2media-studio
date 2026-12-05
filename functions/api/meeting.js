import {
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  extractJsonSafe,
  isAuthorizedRequest,
  jsonResponse,
  researchLiveTagsAndHashtags,
  uid,
} from '../_creator-core.js';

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

  // Live SEO & Outlier signals from AGT-08 (آدم) + AGT-02 (مروان)
  const seoProbe = await researchLiveTagsAndHashtags(env, {
    topicAr: chRow.niche_ar,
    channel: chRow,
    dialect: chRow.default_dialect === 'gulf' ? 'gulf' : 'egyptian',
    format: 'short',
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
      dialect: chRow.id === 'zozo_crew' ? 'gulf' : 'egyptian',
      topic_ar: chRow.id === 'zozo_crew'
        ? 'سمبو وبندق خططوا يفتحوا الثلاجة الساعة 3 الفجر بس زوزو نصبتلهم كمين بكاميرا المطبخ'
        : 'إزاي صاحب متجر الملابس في مصر يضاعف ردوده بالليل أوتوماتيك بدون موظف شفت ليلي',
      hook_ar: chRow.id === 'zozo_crew'
        ? 'الساعة ٣ الفجر… وسمبو فاكر محدش شايفه!'
        : 'العميل بيبعت الساعة ١ بالليل ولو مردتش بيكلم غيرك!',
    },
    today_secondary_slot: {
      format: 'short',
      dialect: 'egyptian',
      topic_ar: chRow.id === 'zozo_crew'
        ? 'لما صاحب البيت يجيب تونة رخيصة وزوزو تعمل اجتماع طوارئ مع بندق وتوتة'
        : 'أشهر غلطة بتضيّع نص مبيعات صفحات الملابس في مصر',
      hook_ar: chRow.id === 'zozo_crew'
        ? 'إيه التونة أم 5 جنيه دي يا حاج؟!'
        : 'غلطة واحدة في الرد بتخسّرك نص أوردرات اليوم!',
    },
    ypp_priority_ar: chRow.ypp_status === 'country_pending_then_grow_to_1000'
      ? 'أولوية قصوى: ضبط Country of Residence = Egypt في YouTube Studio + الالتزام الصارم بتصنيف Not Made for Kids وأصالة الحوار.'
      : 'الالتزام الكامل بمعايير YPP (أصالة 100% + صفر كوبيرايت + Not Made for Kids).',
  };
  let modelUsed = 'creator_council_curated';

  if (env?.GEMINI_API_KEY) {
    const prompt = `أنت مجلس الـ 10 Agents التنفيذي في CreatorOS لإدارة قناة «${chRow.name}» (${chRow.handle}) بتاريخ ${cairo.date} (${meetingSlot}).
بيانات القناة الحقيقية الآن:
- النيتش: ${chRow.niche_ar}
- المشتركين: ${chRow.subscribers} | مشاهدات 28 يوم: ${chRow.views_28d} | ساعات المشاهدة: ${chRow.watch_hours_28d}
- نسبة النقر CTR: ${chRow.ctr_percent}% | متوسط الاحتفاظ AVP: ${chRow.avg_pct_viewed}% | حالة الربح YPP: ${chRow.ypp_status}
- دستور الشخصيات الثابت (ممنوع تغيير الشكل أو الصوت المرجعي!): ${charsSummary}
- أحدث اقتراحات بحث يوتيوب الحية من آدم (AGT-08): ${(seoProbe.live_autocomplete_samples || []).join(' | ') || 'قطط مضحكة، دبلجة قطط'}
- حلقات نُشرت مؤخراً (ممنوع تكرارها): ${recentTitles}

المطلوب من المجلس (كريم + مروان + سلمى + نور + يارا + فارس + هاجر + آدم + جنى + طارق):
1. تشخيص رقمي صادق لنقاط القوة والضعف في القناة.
2. اقتراح 3 أفكار Outliers عالية الانتشار تناسب الشخصيات الثابتة وتعدّي فحص أرباح YPP 100% (مناسب للكبار 25-44 سنة، غير مخصص للأطفال).
3. تحديد حلقتين اليوم (primary + secondary) بمدة Short سريعة (22–30 ثانية) وهوك ناري في أول 1.8 ثانية.
أرجع JSON صالح فقط بهذا الشكل:
{
  "meeting_summary_ar": "ملخص 3 جمل عملية بلسان فريق القناة",
  "growth_diagnosis_ar": "تشخيص رقمي دقيق للـ CTR والاحتفاظ وكيفية الوصول للمليون",
  "outlier_ideas": [
    {"title_ar": "...", "format": "short", "dialect": "gulf", "target_duration_sec": 26, "why_viral_ar": "..."},
    {"title_ar": "...", "format": "short", "dialect": "egyptian", "target_duration_sec": 24, "why_viral_ar": "..."},
    {"title_ar": "...", "format": "long", "dialect": "egyptian", "target_duration_sec": 360, "why_viral_ar": "..."}
  ],
  "today_primary_slot": {"format": "short", "dialect": "gulf", "topic_ar": "...", "hook_ar": "..."},
  "today_secondary_slot": {"format": "short", "dialect": "egyptian", "topic_ar": "...", "hook_ar": "..."},
  "ypp_priority_ar": "..."
}`;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 1300, temperature: 0.5, jsonMode: true });
    const parsed = extractJsonSafe(g?.text);
    if (parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) {
      decision = parsed;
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
      const humanMsg = `صباح الفل يا محمود! 👋 أنا طارق، لسه طالع حالا من اجتماع فريق «${chRow.name}» (${mtgId}).\n\n📊 وضع القناة النهاردة: ${chRow.subscribers} مشترك | ${chRow.views_28d} مشاهدة آخر 28 يوم | CTR ${chRow.ctr_percent}%.\n\n🎬 اللي اتفقنا ننزّله النهاردة عشان نرفع الاحتفاظ فوق 90%:\n1) الحلقة الأساسية: ${decision.today_primary_slot.topic_ar}\n   الهوك: «${decision.today_primary_slot.hook_ar}»\n2) الحلقة التانية: ${decision.today_secondary_slot?.topic_ar || ''}\n\n💰 ملاحظة هاجر للأرباح (YPP): ${decision.ypp_priority_ar}\n\nلو عاوز نعدّل فكرة أو نركز على شخصية معينة (زوزو/سمبو/بندق/توتة) ابعتلي هنا وهنفذها فوراً! 🚀`;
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
