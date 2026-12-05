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

export async function conveneChannelExecutiveMeeting(env, { channelId = 'zozo_crew', meetingSlot = '09:00_daily_council', notifyTelegram = false, directiveAr = '', previousDayOutcomeAr = '' } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  await ensureCreatorTables(db);

  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!chRow) throw new Error(`Channel ${channelId} not found`);
  const bible = JSON.parse(chRow.character_bible_json || '{}');

  const recentEps = (await db.prepare(
    'SELECT title_ar, format, dialect, ypp_score, publish_status, views_count, ctr_percent, avg_pct_viewed FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10'
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

  const qaBlockedEps = (await db.prepare(
    `SELECT id, title_ar, format, qa_report_json, COALESCE(remediation_count, 0) AS remediation_count
     FROM creator_episodes WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix'
     ORDER BY updated_at DESC LIMIT 4`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const qaBlockedSummary = qaBlockedEps.map((b) => {
    const q = (() => { try { return JSON.parse(b.qa_report_json || '{}'); } catch { return {}; } })();
    const issues = Array.isArray(q.issues) ? q.issues.join('، ') : 'يحتاج إصلاح جودة';
    return `${b.id} («${b.title_ar}» | format=${b.format} | score=${q.score ?? '?'}/100 | عيوب ليلى: ${issues})`;
  }).join(' || ');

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
    credit_crisis_solution_ar: sysDiag.credit_bottlenecks_detected?.join(' | ') || 'الاستوديو يعمل بتكلفة 0 جنيه عبر Cloudflare Flux + Gemini TTS + Vision Lip-Sync.',
    algorithm_cohesion_note_ar: 'نادية (AGT-13): توحيد القناة بنسبة 100% على العامية المصرية لبناء جمهور متماسك قبل 1,000 مشترك.',
    autonomous_decisions_4: [
      { decision_no: 1, title_ar: 'زوزو تكشف سمبو في العيادة البيطرية!', format: 'short', dialect: 'egyptian', scene_theme: 'vet_clinic', motion_reference_style: 'comedy_punch_zoom', credit_workaround_ar: 'Cloudflare Flux صور مجانية + Lip-Sync', topic_ar: 'سمبو خايف من الحقنة وزوزو بتفضحه عند الدكتور البيطري', hook_ar: 'الدكتور طلع الإبرة.. وسمبو عمل نفسه ميت!' },
      { decision_no: 2, title_ar: 'بندق فاتح مطعم تونة في المطبخ!', format: 'short', dialect: 'egyptian', scene_theme: 'chef_kitchen', motion_reference_style: 'handheld_vlog_sway', credit_workaround_ar: 'توليد مشاهد مطبخ بـ Cloudflare Flux مجاناً + أصوات مقفولة', topic_ar: 'بندق قرر يعمل شيف ويبيع التونة لصحاب البيت بالدولار', hook_ar: 'الشيف بندق أعلن التسعيرة الجديدة.. وبعزق المطبخ!' },
      { decision_no: 3, title_ar: 'إنترفيو سمبو لشغلانة حارس الثلاجة!', format: 'short', dialect: 'egyptian', scene_theme: 'job_interview', motion_reference_style: 'dramatic_court_tilt', credit_workaround_ar: 'مكتب إنترفيو مجاني بـ Flux + قفشات مازن الكوميدية', topic_ar: 'زوزو بتعمل إنترفيو لسمبو وتوتة على وظيفة مدير أمن الثلاجة', hook_ar: 'خبرتك إيه في حراسة التونة؟ سرقتها قبل كده!' },
      { decision_no: 4, title_ar: 'زوزو مذيعة أخبار: أزمة نقص الدراي فود!', format: 'short', dialect: 'egyptian', scene_theme: 'breaking_news', motion_reference_style: 'news_breaking_push', credit_workaround_ar: 'استوديو نشرة أخبار بـ Flux + ترندات Google الحية', topic_ar: 'نشرة أخبار عاجلة من زوزو عن اختفاء التونة من البيت', hook_ar: 'عاجل: اختفاء كل علب التونة والمتهم لابس أسود!' },
    ],
  };
  let modelUsed = 'creator_council_curated';

  if (env?.GEMINI_API_KEY) {
    const prompt = `أنت مجلس الخبراء التنفيذي المستقل (13 Agents) في P2Media لقناة «${chRow.name}» (${chRow.handle}) بتاريخ ${cairo.date}.
مبدأ القيادة الكامل: أنتم فريق من 13 خبيراً محترفاً ومسؤولون بالكامل مكان صاحب القناة من التخطيط حتى التنفيذ والنتائج! كل قرار تتخذونه محسوب عليكم: الفورمات، اللهجة، القصة، المحرك البصري، واستخدام تحريك الشفايف أم لا — ممنوع أي قوالب مسبقة أو تونة/أخبار سياسية مكررة!
قاعدة الإخراج البصري الواقعي (بلا أي إجبار مبرمج):
- قرروا لكل حلقة visual_engine المناسب فعلاً لطبيعة القصة فقط:
  1) "podcast_lip_sync" + use_lip_sync: true — فقط في حلقات البودكاست أو المواجهة المباشرة أمام الكاميرا التي تحتاج تحريك شفايف واقعي!
  2) "cinematic_ai_scenes" + use_lip_sync: false — لمشاهد قصصية/سينمائية مع حركة كاميرا ورمش عيون بدون رسم فم مصطنع!
  3) "real_video_broll" + use_lip_sync: false — لفيديوهات تعتمد على لقطات فيديو حقيقية مع تعليق صوتي وحوار!
  4) "hybrid_per_scene" — مزيج حر حسب احتياج كل مشهد على حدة!
${previousDayOutcomeAr ? `\nنتائج وتغذية راجعة حقيقية من الشغل السابق (تحمّلوا المسؤولية كاملة وعالجوا أي تقصير فوراً في خطة اليوم): ${String(previousDayOutcomeAr).slice(0, 700)}\n` : ''}
${qaBlockedSummary ? `\nإنذار جودة حقيقي من ليلى (AGT-11) — حلقات مرفوضة في الريندر وتحتاج تعديل وتصحيح فوري لقراراتكم (ممنوع تجاهلها أو تكرار نفس العيب!): ${qaBlockedSummary.slice(0, 600)}\n` : ''}
${directiveAr ? `\nتوجيه/موقف تشغيلي حالي: ${String(directiveAr).slice(0, 700)}\n` : ''}
قررّوا بحرية كاملة لكل فكرة: الفورمات الأنسب (short لزيادة المشتركين والانتشار، أو long لرفع ساعات المشاهدة نحو 4,000 ساعة YPP!) + العالم البصري (scene_theme حر من ابتكاركم) + حركة الكاميرا (motion_reference_style من: podcast_hard_cut | cctv_night_scan | news_breaking_push | comedy_punch_zoom | dramatic_court_tilt | handheld_vlog_sway).
بيانات القناة الحقيقية الآن: ${chRow.subscribers} مشترك من 1,000 | ${chRow.watch_hours_28d} ساعة مشاهدة من 4,000 | ${chRow.views_28d} مشاهدة | CTR ${chRow.ctr_percent}% | AVP ${chRow.avg_pct_viewed}% | الجمهور: 95.2% كبار 25-44 سنة (مصر 24.5%، سوريا 13.2%، العراق 9.3%، الجزائر 6.8%، السعودية 3.7%).
ترندات عامة مساعدة (للاستلهام الاجتماعي فقط — تجاهل أي أخبار سياسية/عسكرية/خبز): ${liveTrendsStr.slice(0, 240)}
اقتراحات بحث يوتيوب الحية: ${(seoProbe.live_autocomplete_samples || []).slice(0, 6).join(' | ')}
حالة الموارد والكريديت الحية: ${liveResourcesStr}
آخر 10 عناوين (ممنوع تماماً تكرار نفس الموضوع أو الكلمات المحورية!): ${recentTitles.slice(0, 520)}

أرجع JSON صالح مختصر فقط يظهر تفكير كل قسم (البيانات، الخوارزمية نادية AGT-13، الكوميديا مازن AGT-12، الكريديت يارا، الأرباح هاجر):
{
  "autonomy_mode": "FULL_EXECUTIVE_AUTONOMY",
  "meeting_summary_ar": "ملخص تنفيذي حاسم لقرارات اليوم ولماذا تصب في مصلحة نمو القناة الآن",
  "growth_diagnosis_ar": "تشخيص الأرقام الحقيقية (CTR وساعات المشاهدة والمشتركين)",
  "algorithm_cohesion_note_ar": "قرار نادية AGT-13 بخصوص اللهجة والجمهور بناءً على توزيع الدول الحقيقي",
  "credit_crisis_solution_ar": "قرار استغلال الموارد الحية المتاحة بـ 0 جنيه",
  "agent_accountability_ar": "تعهد تنفيذي من كريم ويارا ومازن ونادية وليلى وهاجر بمسؤوليتهم عن نجاح الحلقة وإصلاح أي مشكلة بدون انتظار المؤسس",
  "autonomous_actions": ["قرار تنفيذي 1", "قرار تنفيذي 2"],
  "autonomous_decisions_4": [
    {"decision_no": 1, "title_ar": "...", "format": "short أو long حسب مصلحة القناة", "dialect": "egyptian أو حسب قرار نادية", "scene_theme": "اسم_عالم_مبتكر_بالإنجليزية", "visual_engine": "podcast_lip_sync | cinematic_ai_scenes | real_video_broll | hybrid_per_scene", "use_lip_sync": true, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "ليه ده القرار الأصح للقناة؟"},
    {"decision_no": 2, "title_ar": "...", "format": "...", "dialect": "...", "scene_theme": "...", "visual_engine": "podcast_lip_sync | cinematic_ai_scenes | real_video_broll | hybrid_per_scene", "use_lip_sync": false, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."},
    {"decision_no": 3, "title_ar": "...", "format": "...", "dialect": "...", "scene_theme": "...", "visual_engine": "podcast_lip_sync | cinematic_ai_scenes | real_video_broll | hybrid_per_scene", "use_lip_sync": false, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."},
    {"decision_no": 4, "title_ar": "...", "format": "...", "dialect": "...", "scene_theme": "...", "visual_engine": "podcast_lip_sync | cinematic_ai_scenes | real_video_broll | hybrid_per_scene", "use_lip_sync": true, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."}
  ],
  "today_primary_slot": {"format": "...", "dialect": "...", "scene_theme": "...", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "target_duration_sec": 24, "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "today_secondary_slot": {"format": "...", "dialect": "...", "scene_theme": "...", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "target_duration_sec": 24, "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "ypp_priority_ar": "..."
}`;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 2400, temperature: 0.58, jsonMode: true });
    const parsed = extractJsonSafe(g?.text);
    if (parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) {
      const derivedOutliers = Array.isArray(parsed.outlier_ideas) && parsed.outlier_ideas.length
        ? parsed.outlier_ideas
        : (parsed.autonomous_decisions_4 || []).slice(0, 3).map((d) => ({
            title_ar: d.title_ar,
            format: d.format || 'short',
            dialect: d.dialect || 'egyptian',
            scene_theme: d.scene_theme || 'custom_story_world',
            visual_engine: d.visual_engine || 'cinematic_ai_scenes',
            use_lip_sync: Boolean(d.use_lip_sync),
            motion_reference_style: d.motion_reference_style || 'comedy_punch_zoom',
            target_duration_sec: 24,
            why_viral_ar: d.rationale_ar || d.credit_workaround_ar || d.topic_ar || '',
          }));
      decision = { autonomy_mode: 'FULL_EXECUTIVE_AUTONOMY', ...parsed, outlier_ideas: derivedOutliers };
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
    qa_blocked_episodes: qaBlockedEps.map((b) => ({ id: b.id, title_ar: b.title_ar, format: b.format, remediation_count: b.remediation_count })),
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
    const directiveAr = String(body.directive_ar || '');
    const previousDayOutcomeAr = String(body.previous_day_outcome_ar || '');
    const res = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: slot, notifyTelegram: notify, directiveAr, previousDayOutcomeAr });
    return jsonResponse(201, res);
  }

  return jsonResponse(405, { detail: 'Method not allowed' });
}
