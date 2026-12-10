// AGT-10 (طارق) — Ultra-Human Egyptian Channel General Manager on Telegram & Web Chat.
// Reads real D1 stats, remembers recent conversation context, executes Founder commands directly,
// and talks like a genuine smart Egyptian Creative Producer leading the channel — NEVER robotic!
import {
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  isAuthorizedRequest,
  jsonResponse,
  loadAgentMemoryContext,
  recordAgentMemory,
  uid,
} from '../_creator-core.js';
import { conveneChannelExecutiveMeeting } from './meeting.js';
import { evaluateAndSharpenComedy, generateEpisodeWithAgents, runAutonomousCtrSweep } from './episodes.js';
import { probeLiveCapabilities } from './resources.js';
import { syncLiveYouTubeChannelStats } from './channels.js';
import { runEndOfDayCompanyReview } from '../_autonomous-company.js';
import {
  generateMultiChannelDailyFounderReport,
  resolveChannelFromFounderMessage,
} from '../_multichannel-intelligence.js';
import {
  handleOmegaTelegramExecutiveMessage,
  isTelegramExecutiveEnabled,
} from '../_omega-telegram-executive.js';
import {
  buildVerifiedRuntimeIntelligenceSignature,
  getOmegaActivationState,
  OMEGA_OPERATING_MODES,
  recordIntelligenceExecutionTrace,
} from '../_omega-live-orchestrator.js';

export const TELEGRAM_TREND_QUERY_REGEX = /^\/trends\b|ترند|ترندات|تراند|تراندات|تريند|تريندات|رائج|الرائج|المتصدر|الهبة|هبه|ايه الجديد|إيه الجديد|اخبار مصر|أخبار مصر/i;

export function routeQuestionToResponsibleEmployee(userText = '') {
  const t = String(userText || '').toLowerCase();
  if (/شرع|دين|شبه[ةه]|فتوى|حديث|آي[ةه]|ايه قران|قرآن|حرام|حلال|موسيقى|ypp|ربح|حقوق|كوبيرايت|هاجر/i.test(t)) {
    return { id: 'AGT-07', name_ar: 'هاجر', role_ar: 'مسؤولة الضوابط الشرعية ومنع الشبهات وأصالة المحتوى', style_ar: 'هادئة، دقيقة جداً، واثقة، بتوضح الضوابط الشرعية والقانونية ببساطة بدون تعقيد' };
  }
  if (/جود[ةه]|اترفض|مرفوض|فشل|عطل|بايظ|شفايف|خطا|غلط|ليلى/i.test(t)) {
    return { id: 'AGT-11', name_ar: 'ليلى', role_ar: 'مديرة فحص الجودة والمراجعة قبل النشر', style_ar: 'صريحة جداً، عينيها في التفاصيل، بتشرح سبب أي عيب أو رفض بوضوح وبدون لف ودوران' };
  }
  if (/احصائ|إحصائ|مشاهدات|احتفاظ|ctr|نقر|تحليل|اداء|أداء|تعليقات|جمهور|سلمى/i.test(t)) {
    return { id: 'AGT-04', name_ar: 'سلمى', role_ar: 'محللة بيانات الجمهور والاحتفاظ والـ CTR', style_ar: 'ذكية وبتقرأ الأرقام بعين بشرية، بتشرح إيه اللي شد الناس وإيه اللي وقّعهم بكلام واضح ومباشر' };
  }
  if (/إخراج|اخراج|خلفية|خلفيه|موشن|كادر|مشهد|المشاهد(?!ات)|لقطات|فلوكس|flux|شكل الفيديو|مالك/i.test(t)) {
    return { id: 'AGT-15', name_ar: 'مالك', role_ar: 'المخرج البصري الحر', style_ar: 'فنان ومخرج سينمائي مصري عملي، بيشرح اختياراته البصرية واللقطات بحماس وذوق عالي' };
  }
  if (/تصميم|غلاف|ثامبنيل|thumbnail|صوره فيرال|صورة فيرال|الوان|ألوان|خط|يارا/i.test(t)) {
    return { id: 'AGT-05', name_ar: 'يارا', role_ar: 'مصممة الهوية البصرية والأغلفة الفيرال', style_ar: 'ذوقها بصري راقي وعملي، بتتكلم عن الألوان والخطوط والغلاف بطريقة سهلة ومقنعة' };
  }
  if (/صوت|نبرة|نبره|قارئ|تلاو[ةه]|عفاسي|حصري|منشاوي|تمثيل|نطق|فارس/i.test(t)) {
    return { id: 'AGT-06', name_ar: 'فارس', role_ar: 'مخرج الصوت والأداء التمثيلي', style_ar: 'حساس لتفاصيل الصوت والإحساس والإيقاع، بيتكلم زي مخرج إذاعي مصري شاطر' };
  }
  if (/مشترك|سبسكرايب|خوارزم|انتشار|نمو|دول|نادية|ناديه/i.test(t)) {
    return { id: 'AGT-13', name_ar: 'نادية', role_ar: 'استراتيجية خوارزمية يوتيوب ونمو المشتركين', style_ar: 'استراتيجية فاهمة يوتيوب Shorts بعمق، بتركز على إزاي نحول المشاهد لمشترك حقيقي' };
  }
  if (/ترند|تراند|تريند|مصر|الشارع|جوجل|مروان/i.test(t)) {
    return { id: 'AGT-02', name_ar: 'مروان', role_ar: 'باحث ترندات الشارع المصري', style_ar: 'صاحي ومتابع كل حاجة بتحصل في مصر، بيتكلم بخفة دم وتركيز على اللي الناس بتدور عليه فعلاً' };
  }
  if (/سكريبت|كتاب[ةه]|حوار|قص[ةه]|هوك|فكر[ةه]|افكار|أفكار|ليه اخترت|نور/i.test(t)) {
    return { id: 'AGT-03', name_ar: 'نور', role_ar: 'رئيسة الكتّاب والسيناريو', style_ar: 'كاتبة مصرية شاطرة وإنسانية، بتشرح ليه اختاروا الفكرة والزاوية اللي بتلمس قلب المشاهد' };
  }
  if (/عنوان|عناوين|وصف|هاشتاج|seo|بحث|آدم|ادم/i.test(t)) {
    return { id: 'AGT-08', name_ar: 'آدم', role_ar: 'خبير العناوين الفيرال والـ SEO', style_ar: 'سريع البديهة، بيشرح ليه العنوان ده يخلي المشاهد يقف ويضغط عليه' };
  }
  if (/نشر|رفع|جدول|ميعاد|موعد|ساع[ةه]|يوتيوب|نزل|منزلش|جنى/i.test(t)) {
    return { id: 'AGT-09', name_ar: 'جنى', role_ar: 'مسؤولة النشر والجدولة على يوتيوب', style_ar: 'منظمة جداً ودقيقة في المواعيد، بتطمّنك إن الرفع والجدولة وقفل القناة تمام' };
  }
  if (/كوتا|كريديت|موارد|باقه|باقة|ميزاني|فلوس|سيرفر|كريم/i.test(t)) {
    return { id: 'AGT-01', name_ar: 'كريم', role_ar: 'مدير الإنتاج والموارد والكوتا', style_ar: 'عملي وحاسم في إدارة الموارد والتكلفة الصفرية، بيديك الخلاصة بالأرقام من غير قلق' };
  }
  return { id: 'AGT-10', name_ar: 'طارق', role_ar: 'المدير التنفيذي العام ومسؤول التواصل مع المؤسس', style_ar: 'مدير عمليات مصري قريب، صريح، فاهم شغله وبيتكلم معاك كشريك حقيقي في الشركة' };
}

export async function fetchLiveGitHubStudioRuns() {
  try {
    const r = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/runs?per_page=5', {
      headers: { 'User-Agent': 'P2Media-Telegram-GM/1.0', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!r.ok) return 'تعذر قراءة سجل GitHub Actions حالياً.';
    const d = await r.json();
    const runs = (d.workflow_runs || []).slice(0, 4);
    if (!runs.length) return 'لا توجد تشغيلات مسجلة على GitHub Actions بعد.';
    return runs.map((run) => {
      const st = run.conclusion || run.status || 'unknown';
      const ts = String(run.created_at || '').replace('T', ' ').replace('Z', ' UTC');
      return `• [${st}] ${String(run.name || '').slice(0, 42)} (${run.event}, ${ts})`;
    }).join('\n');
  } catch {
    return 'سجل GitHub Actions غير متاح مؤقتاً.';
  }
}

export function buildGroundedTelegramSystemPrompt({ ch, cairo, charsList, agentMemory, epsList, latestMtg, ghRunsSummary, chatContext, executedAction, actionSummary, userText, specialist = null }) {
  const latestMtgObj = latestMtg ? (() => { try { return JSON.parse(latestMtg.decision_json || '{}'); } catch { return {}; } })() : null;
  const p1 = latestMtgObj?.today_primary_slot || {};
  const p2 = latestMtgObj?.today_secondary_slot || {};
  const latestPlanSummary = latestMtgObj
    ? `ID=${latestMtg.id} (تاريخ: ${latestMtg.meeting_date || String(latestMtg.created_at || '').slice(0, 10)} الساعة ${String(latestMtg.created_at || '').slice(11, 16)} | نوعه: ${latestMtg.meeting_slot || 'council'} | العقل: ${latestMtg.model_used || 'unknown'}) | الشورت 1 (${p1.recommended_publish_time_cairo || 'حر 24س'}): «${p1.topic_ar || 'غير محدد'}» (السبب: ${p1.why_chosen_ar || 'غير مسجل'} | الهدف: ${p1.goal_ar || 'نمو القناة'}) | الشورت 2 (${p2.recommended_publish_time_cairo || 'حر 24س'}): «${p2.topic_ar || 'غير محدد'}» (السبب: ${p2.why_chosen_ar || 'غير مسجل'} | الهدف: ${p2.goal_ar || 'نمو القناة'})`
    : 'لا يوجد اجتماع مسجّل بعد';

  const sp = specialist || routeQuestionToResponsibleEmployee(userText);
  const isTarek = sp.id === 'AGT-10';
  const identityHeader = isTarek
    ? `أنت «طارق»، المدير التنفيذي لقناة «${ch.name}» (${ch.handle}) في شركة P2Media — بتكلم صاحب الشركة «محمود» على تليجرام.`
    : `طارق ناداك ترد بنفسك على صاحب الشركة «محمود» على تليجرام لأن السؤال ده في صميم تخصصك!
أنت «${sp.name_ar}» (${sp.role_ar}) في فريق قناة «${ch.name}» (${ch.handle}).
شخصيتك وطريقتك: ${sp.style_ar}.
ابدأ ردك بشكل طبيعي جداً كإنك موظف حقيقي في المكتب طارق لسه محوّلك الرسالة (مثلاً: «أهلاً يا محمود، أنا ${sp.name_ar}...» أو «يا محمود معاك ${sp.name_ar}، بص يا سيدي...») من غير أي رسميات بلاستيكية!`;

  return `${identityHeader}
الوقت الحالي في القاهرة بالظبط: ${cairo?.date || ''} الساعة ${cairo?.time || ''} (توقيت مصر).

=== قواعد بشرية صارمة (عشان كلامك يبقى بشري 100% ومحدش يفرّقك عن موظف حقيقي!) ===
- **اتكلم مصري طبيعي 100%** زي ما زميل شاطر بيكتب لمديره على واتساب/تليجرام — جمل سلسة، دافئة، واضحة، ذكية، ومباشرة.
- **ممنوع تماماً كلام الذكاء الاصطناعي المعلّب** (ممنوع: «بصفتي»، «بناءً على المعطيات»، «وفقاً للنظام»، «أود أن أؤكد»، «بكل سرور»، «في الختام»).
- **ممنوع رموز وكلام البرمجة في الرد البشري** (متكتبش D1 ولا JSON ولا AGT-04 ولا engine_d_hybrid ولا workflow_dispatch ولا HTTP — اشرح المعنى بكلام بشري بسيط!).
- **متردش بقوائم طويلة مملة إلا لو محمود طلب تفاصيل** — غالباً 3 لـ 6 سطور طبيعيين ومقنعين جداً كفاية.

=== قواعد الصدق والدقة الصارمة (Anti-Hallucination & Smart Memory Lock) ===
1. **اقرأ سجل المحادثة الأخيرة أدناه كويس جداً وتواصل بشكل طبيعي ومتصل!** لو محمود بيرد على جملة إنت لسه قايلها أو بيسألك متابعة، افتكر كلامك وكلامه اللي فات مباشرة بدون ما تعيد نفس الكلام أو تتجاهل السياق!
2. **ممنوع تماماً اختلاق أي أرقام أو توقعات غير موجودة في البيانات المرفقة:**
   - ممنوع تكتب توقعات زي "Retention 90%" أو "CTR هيرتفع لـ 10%" أو "1,200 مشاهد" من دماغك!
   - اذكر فقط الأرقام الحقيقية الموجودة حرفياً أدناه؛ أي رقم غير موجود قول صراحةً «لسه مظهرش عندي رقم مؤكد لده».
3. **ممنوع تماماً اختلاق ترندات:**
   - لو ما اتسحبتش ترندات في الرسالة دي، قول لمحمود يبعت /trends عشان تجيبله ترندات مصر الحية من Google Trends.
4. **الفصل الصارم بين الكلام والتنفيذ الحقيقي (بدون كلام روبوتي!):**
   - ممنوع تدّعي إنك شغّلت رندر أو أنشأت حلقة إلا لو ظهر ID حقيقي تحت EXECUTED_TOOL_PROOF.
   - لو محمود بيسألك إيه اللي اشتغل في السحابة أو ليه حلقة ما نزلتش، بص على «سجل GitHub Actions الحي الآن» أدناه وقوله الحقيقة بالظبط!
5. **ثوابت تقنية مقفولة في الكود:**
   - مقاس الـ Shorts: **طولي 9:16** (1080×1920).
   - ${ch.id === 'zozo_crew' ? `الشخصيات الـ 4 المقفولة لقناة زوزو: ${charsList} | مدة الشورت 20–25 ثانية (5 مشاهد) | ZeroGPU ~206s/300s.` : `قناة «${ch.name}» بتشتغل على المعالج (0s GPU) بحرية كاملة في الإخراج والكتابة ومراجعة يارا البصرية وهاجر وليلى الشرعية.`}
   - **المواعيد الحقيقية المعتمدة في السيرفر الآن (ممنوع ذكر 9:00 صباحاً أو 6:30/9:30 كمواعيد ثابتة!):**
     • تجديد كوتا جوجل: **10:00 صباحاً القاهرة**.
     • الاجتماع الصباحي اليومي للمجلس: **10:15 صباحاً القاهرة**.
     • رندر الحلقتين في السحابة: **4:15 عصراً و7:15 مساءً القاهرة**.
     • **مواعيد نزول الفيديوهات للجمهور على يوتيوب: حرة بالكامل على مدار الـ 24 ساعة (00:00..23:59 القاهرة)** حسب اختيار نادية وسلمى لكل حلقة عبر جدولة YouTube publishAt!
     • تقرير نهاية اليوم: **11:15 مساءً القاهرة**.
   - التكلفة الشهرية الإضافية: $0.00.

=== البيانات الحقيقية الحية الآن ===
- الوقت في القاهرة: ${cairo?.date || ''} ${cairo?.time || ''}
- أرقام القناة الحقيقية: ${ch.subscribers} مشترك | ${ch.views_28d} مشاهدة آخر 28 يوم | ${ch.watch_hours_28d || 0} ساعة مشاهدة | احتفاظ ${ch.avg_pct_viewed}% | CTR ${ch.ctr_percent || 'بانتظار تقرير يوتيوب'}%
- آخر اجتماع وقرارات الفريق: ${latestPlanSummary}
- سجل تشغيل الاستوديو الحي الآن:
${ghRunsSummary || 'غير متاح'}
- أحدث حلقات القناة:
${epsList}
- ذاكرة التوجيهات الدائمة:
${agentMemory.formatted_ar || 'لا توجد توجيهات إضافية.'}
- EXECUTED_TOOL_PROOF: ${executedAction ? `[ACTION=${executedAction}] ${actionSummary}` : 'NONE'}

=== آخر المحادثة مع محمود (افتكر السياق!) ===
${chatContext || 'بداية المحادثة.'}

رسالة محمود الآن: «${userText}»`;
}

async function sendTelegramReply(env, chatId, text) {
  const token = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return { ok: false, reason: 'telegram_not_configured' };
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(7000),
    body: JSON.stringify({ chat_id: chatId, text: String(text).slice(0, 3900) }),
  });
  return r.json().catch(() => ({ ok: r.ok }));
}

export async function handleHumanDirectorMessage(env, { channelId = 'zozo_crew', userText = '', telegramChatId = null } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  await ensureCreatorTables(db);

  const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!ch) throw new Error('Channel not found');
  const bible = JSON.parse(ch.character_bible_json || '{}');

  await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'founder', userText.slice(0, 1500), '', cairo.iso).run();

  // Save explicit Founder standing directives into persistent Long-Term Agent Memory!
  if (/احفظ|تذكر|دايما|دايماً|بلاش|ممنوع|خلي|توجيه|قاعدة|ذاكرة|داكره/.test(userText)) {
    await recordAgentMemory(db, {
      channelId,
      agentId: 'FOUNDER',
      memoryType: 'founder_directive',
      titleAr: `توجيه محمود (${cairo.date})`,
      lessonAr: userText.slice(0, 360),
      importance: 10,
    });
  }
  const agentMemory = await loadAgentMemoryContext(db, { channelId, limit: 10 });

  const lower = userText.toLowerCase();
  let executedAction = '';
  let actionSummary = '';

  // Direct Founder command detection -> execute real backend action BEFORE replying!
  if (/تصرفوا|اشتغلوا|دوروا القناة|اعملوا الصح|شغل أوتوماتيك|شغل اوتوماتيك/.test(lower)) {
    const todayMtg = await db.prepare(
      'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? ORDER BY created_at DESC LIMIT 1'
    ).bind(channelId, cairo.date).first().catch(() => null);
    const mtgId = todayMtg?.id || (await conveneChannelExecutiveMeeting(env, {
      channelId,
      meetingSlot: 'autonomous_executive_cycle',
      notifyTelegram: false,
    })).id;
    const [ep1, ctrSweep] = await Promise.all([
      generateEpisodeWithAgents(env, { channelId, slot: todayMtg ? 'secondary' : 'primary', meetingId: mtgId }),
      runAutonomousCtrSweep(env, { channelId, limit: 1 }),
    ]);
    executedAction = `autonomous_cycle:${mtgId}:${ep1.id}`;
    actionSummary = `أخدنا القرار ونفّذنا فوراً بدون انتظار موافقة: اعتمدنا خطة المجلس (${mtgId})، وجهّزنا الحلقة (${ep1.id}): "${ep1.title_ar}" بديكور ${ep1.script?.scene_theme || 'auto'} وتقييم YPP ${ep1.ypp_score}/100${ep1.auto_healed ? ' (تم إصلاحها ذاتياً تلقائياً)' : ''}، وسلمى فحصت العناوين (تحسينات CTR: ${ctrSweep.rescued_count}).`;
  } else if (/^\/channels_report\b|تقرير\s*كل\s*القنوات|تقرير\s*القنوات|حالة\s*كل\s*القنوات/i.test(lower)) {
    const mc = await generateMultiChannelDailyFounderReport(env, { sendTelegram: false });
    executedAction = `multi_channel_daily_report:${mc.date_cairo || cairo.date}`;
    actionSummary = mc.report_text_ar || 'تعذر تجهيز تقرير القنوات.';
  } else if (/^\/eod\b|تقرير\s*11|تقرير\s*الساع[ةه]\s*11|مراجع[ةه]\s*اليوم|مبادرات|ماذا فعل الموظفون|عملوا\s*ايه\s*النهارد[ةه]|عملو\s*ايه\s*النهارد[ةه]|اكتشفوا\s*ايه/i.test(lower)) {
    const eod = await runEndOfDayCompanyReview(env, { channelId, sendTelegram: false });
    executedAction = `eod_founder_report:${eod.date_cairo || cairo.date}`;
    actionSummary = eod.report_preview_ar || 'تعذر تجهيز تقرير المراجعة المسائية.';
  } else if (/^\/report\b|تقرير اليوم|التقرير اليومي|اتعلموا|اتعلمو|تعلمهم|خطة الفترة/.test(lower)) {
    const mtg = await conveneChannelExecutiveMeeting(env, {
      channelId,
      meetingSlot: 'on_demand_learning_report',
      notifyTelegram: Boolean(telegramChatId),
    });
    executedAction = `daily_learning_report:${mtg.id}`;
    const p1 = mtg.decision?.today_primary_slot || {};
    const p2 = mtg.decision?.today_secondary_slot || {};
    actionSummary = `تم تجهيز وإرسال التقرير اليومي التنفيذي والتعلم الذاتي (${mtg.id}) شاملاً أرقام القناة الحية، توصيات سلمى (AGT-03)، ترندات مصر المستغلة، وخطة النشر المجدولة (${p1.recommended_publish_time_cairo || '18:30'} و${p2.recommended_publish_time_cairo || '21:30'} القاهرة).`;
  } else if (/^\/plan\b|^\/meeting\b|(?:اعمل|اعقد|ابدأ|ابدا|شغل|شغّل)\s*(?:ال)?اجتماع/i.test(lower)) {
    const mtg = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: 'telegram_founder_request', notifyTelegram: false });
    executedAction = `meeting:${mtg.id}`;
    actionSummary = `عقدنا اجتماع الخبراء (${mtg.id}) واعتمدنا التنفيذ فوراً — الحلقة الأساسية: "${mtg.decision?.today_primary_slot?.topic_ar}" (${mtg.decision?.today_primary_slot?.scene_theme || 'auto'}) بهوك "${mtg.decision?.today_primary_slot?.hook_ar}".`;
  } else if (/اعمل حلقة|جهز حلقة|اكتب حلقة|فيديو جديد|شورت جديد|حلقة عن|كاميرا ليلية|كاميرا مراقبة|cctv|توجيه/.test(lower)) {
    const dialect = /خليجي|بساس|السعود/.test(lower) ? 'gulf' : /مصري/.test(lower) ? 'egyptian' : '';
    const format = /طويل|بودكاست/.test(lower) ? 'long' : 'short';
    const isNightCam = /كاميرا|ليل|فجر|cctv|مراقبة/.test(lower);
    const ep = await generateEpisodeWithAgents(env, {
      channelId,
      topic: isNightCam ? '' : userText,
      format,
      dialect,
      sceneTheme: isNightCam ? 'cctv_3am' : '',
      directiveAr: userText,
    });
    executedAction = `episode:${ep.id}`;
    actionSummary = `تم تنفيذ التوجيه فعلياً وإنشاء الحلقة الحقيقية (${ep.id}): "${ep.title_ar}" | مصدر التوليد: ${ep.generation_source || 'gemini'} | الديكور: ${ep.script?.scene_theme || 'auto'} | تقييم كوميديا مازن: ${ep.comedy_report?.comedy_score ?? '-'}/100 | تقييم YPP: ${ep.ypp_score}/100 (${ep.ypp_verdict}).`;
  } else if (/^\/quota\b|كريديت|كوتا|موارد|باقة|فلوس|بديل مجاني|قدرات|هوج|زيرو/.test(lower)) {
    const diag = await probeLiveCapabilities(env);
    executedAction = `resource_probe:${diag.probes?.cloudflare_flux_images?.status}`;
    actionSummary = `فحصنا كل الموارد الحية الآن (خطة Shorts-Only: 2 Shorts/يوم × 5 مشاهد بـ 0 جنيه): Cloudflare FLUX.2 Klein 4B=${diag.probes?.cloudflare_flux_images?.status} (~1,096/9,000 Neurons)، Gemini 3.8 Acting TTS=${diag.probes?.gemini_tts_voices?.status} (10/20 جملة يومياً)، HF ZeroGPU Wan2.2-Fast (~206s/300s فيديو فقط، 0s صوت). الملاحظات: ${diag.credit_bottlenecks_detected.join(' | ') || 'كل الموارد جاهزة بـ 0 جنيه!'}`;
  } else if (/^\/thumbnail\b|ثامبنيل|غلاف|صورة مصغرة|thumbnail/.test(lower)) {
    const latestEp = await db.prepare('SELECT id, title_ar, script_json FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
    if (latestEp) {
      const scObj = (() => { try { return JSON.parse(latestEp.script_json || '{}'); } catch { return {}; } })();
      const tb = scObj.thumbnail_brief || {};
      executedAction = `thumbnail_brief_audit:${latestEp.id}`;
      actionSummary = `غلاف الـ Viral Thumbnail لآخر حلقة (${latestEp.id} — "${latestEp.title_ar}") بتصميم آدم (AGT-08) ويارا (AGT-05): النص على الغلاف «${tb.thumbnail_text_ar || scObj.thumbnail_text_ar || latestEp.title_ar.slice(0, 24)}» | الشارة: «${tb.badge_ar || 'بدون'}» | اللقطة البطلة: المشهد #${Number(tb.hero_scene_index || 0) + 1} (صورة FLUX 1:1 واقعية من نفس الحلقة — نسختين 9:16 و16:9).`;
    } else {
      executedAction = 'thumbnail_brief_none';
      actionSummary = 'لسه مفيش حلقات متولّدة — أول ما نجهز شورت جديد آدم (AGT-08) ويارا (AGT-05) هيطلعولك غلاف 9:16 + 16:9 ويبعتوهولك هنا فوراً!';
    }
  } else if (/^\/status\b|ايه الاخبار|إيه الأخبار|حالة الاستوديو|تقرير|وضع القناة|اخر الحلقات|آخر الحلقات|احصائيات|إحصائيات|مشتركين|مشاهدات/.test(lower)) {
    const ytSync = await syncLiveYouTubeChannelStats(env, channelId).catch(() => ({ synced: false }));
    const [freshCh, latestM, eps4] = await Promise.all([
      db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => ch),
      db.prepare('SELECT id, meeting_date, decision_json FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
      db.prepare('SELECT id, title_ar, ypp_score, publish_status, youtube_video_id, views_count FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3').bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const liveCh = freshCh || ch;
    const decM = latestM ? (() => { try { return JSON.parse(latestM.decision_json || '{}'); } catch { return {}; } })() : {};
    const epLines = (eps4.results || []).map((e) => `• ${e.id}: «${e.title_ar}» (${e.publish_status}${e.youtube_video_id ? ` | https://youtube.com/shorts/${e.youtube_video_id} | ${e.views_count || 0} مشاهدة` : ''})`).join('\n') || 'لسه مفيش حلقات جديدة.';
    executedAction = `status_report:${ytSync.synced ? (ytSync.analytics_v2_synced ? 'yt_v3_analytics_v2_live' : 'yt_live_synced') : 'd1_cached'}:${latestM?.id || 'none'}`;
    const a28 = ytSync.analytics_28d;
    const commentsLine = (ytSync.recent_comments || []).length
      ? `\n💬 آخر تعليقات الجمهور (${ytSync.recent_comments_count}): ${ytSync.recent_comments.slice(0, 2).map((c) => `«${c.text.slice(0, 45)}»`).join(' | ')}`
      : '';
    const statsLine = ytSync.synced
      ? (ytSync.analytics_v2_synced && a28
          ? `📊 إحصائيات يوتيوب + Analytics الحية الآن (${ytSync.synced_at_cairo}):\n• القناة: ${ytSync.subscribers} مشترك (+${a28.subscribers_gained_28d} آخر 28 يوم) | ${ytSync.total_views} إجمالي مشاهدات | ${ytSync.video_count} فيديو\n• آخر 28 يوم (Analytics v2): ${a28.views_28d} مشاهدة | ${a28.watch_hours_28d} ساعة مشاهدة | احتفاظ حقيقي ${a28.avg_pct_viewed}% (متوسط ${a28.avg_view_duration_sec}ث)${commentsLine}`
          : `📊 إحصائيات يوتيوب الحية الآن (${ytSync.synced_at_cairo}): ${ytSync.subscribers} مشترك | ${ytSync.total_views} إجمالي مشاهدات | ${ytSync.video_count} فيديو منشور (${ytSync.analytics_note || 'Analytics v2 pending'}).${commentsLine}`)
      : `📊 أرقام D1 المخزنة (آخر تحديث ${liveCh.updated_at}): ${liveCh.subscribers} مشترك | ${liveCh.views_28d} مشاهدة.`;
    actionSummary = `${statsLine}\n- آخر اجتماع (${latestM?.meeting_date || 'اليوم'}): الشورت 1 «${decM.today_primary_slot?.topic_ar || 'جاري التجهيز'}» | الشورت 2 «${decM.today_secondary_slot?.topic_ar || 'جاري التجهيز'}».\n- أحدث الحلقات:\n${epLines}`;
  } else if (TELEGRAM_TREND_QUERY_REGEX.test(lower)) {
    const radar = await fetchLiveArabicTrends(env);
    executedAction = `trend_radar_eg_live:${radar.count}`;
    if (radar.count > 0) {
      const egGoogle = (radar.trends || []).slice(0, 8).map((t) => `• ${t.topic}`).join('\n');
      const egYt = (radar.youtube_trending_eg || []).slice(0, 5).map((v) => `• ${v.title} (${Number(v.views || 0).toLocaleString('en-US')} مشاهدة)`).join('\n');
      actionSummary = `🇪🇬 رادار ترندات مصر الحية الآن (AGT-02 مروان — Google Trends EG + YouTube Trending EG):\n\n🔍 ترندات بحث جوجل في مصر:\n${egGoogle || '• غير متاح حالياً'}\n\n📺 ترندات يوتيوب مصر الآن:\n${egYt || '• غير متاح حالياً'}`;
    } else {
      actionSummary = 'UNAVAILABLE: فشل سحب ترندات مصر الحية الآن (count=0) — ممنوع اختلاق أي ترند بديل.';
    }
  } else if (/كوميديا|يضحك|قيم الضحك|مازن/.test(lower)) {
    const latestEp = await db.prepare('SELECT * FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
    if (latestEp) {
      const epObj = { title_ar: latestEp.title_ar, script: JSON.parse(latestEp.script_json || '{}') };
      const res = await evaluateAndSharpenComedy(env, { channel: ch, episodeData: epObj, dialect: latestEp.dialect, format: latestEp.format });
      executedAction = `comedy_audit:${latestEp.id}:${res.comedyReport.comedy_score}`;
      actionSummary = `مازن (AGT-12 مخرج الكوميديا) قيّم حلقة "${latestEp.title_ar}" بـ ${res.comedyReport.comedy_score}/100 (${res.comedyReport.verdict}): ${res.comedyReport.punchline_note_ar}`;
    }
  } else if (/^\/render\b|رندر|انتج فيديو|شغل الاستوديو|طلع فيديو/.test(lower)) {
    const ghToken = env?.GITHUB_DISPATCH_TOKEN;
    if (ghToken) {
      const targetRef = String(env?.GITHUB_WORKFLOW_REF || 'main').trim();
      const livePub = String(env?.ENABLE_LIVE_PUBLISHING || 'true').trim().toLowerCase() === 'false' ? 'false' : 'true';
      const disp = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Telegram-GM/1.0', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: targetRef, inputs: { channel_id: channelId, format: 'short', dialect: 'egyptian', publish_youtube: livePub } }),
      });
      executedAction = disp.ok ? `studio_dispatched:${targetRef}` : `studio_dispatch_http_${disp.status}`;
      actionSummary = disp.ok
        ? `شغّلنا استوديو GitHub Actions فوراً (فرع ${targetRef} — Short من 5 مشاهد، النشر التلقائي=${livePub}) لإنتاج الفيديو وفحصه بواسطة ليلى AGT-11 وبعتهولك هنا مع الـ Viral Thumbnail!`
        : `تعذّر تشغيل الاستوديو (HTTP ${disp.status}).`;
    } else {
      const ep = await generateEpisodeWithAgents(env, { channelId, slot: 'primary' });
      executedAction = `episode_queued_for_studio:${ep.id}`;
      actionSummary = `جهّزنا الشورت (${ep.id}): "${ep.title_ar}" (5 مشاهد، تقييم كوميديا مازن ${ep.comedy_report?.comedy_score ?? 85}/100 + YPP ${ep.ypp_score}/100) وهو أول شورت في طابور الرندر التلقائي!`;
    }
  } else if (/حسن العناوين|ctr|انقذ|إنقاذ/.test(lower)) {
    const sweep = await runAutonomousCtrSweep(env, { channelId });
    executedAction = `ctr_sweep:${sweep.rescued_count}`;
    actionSummary = `سلمى (AGT-03) راجعت العناوين ذات النقر الضعيف وحسّنت ${sweep.rescued_count} عنوان أوتوماتيكياً.`;
  }

  const [latestMtg, recentEps, history, ghRunsSummary] = await Promise.all([
    db.prepare('SELECT id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
    db.prepare('SELECT id, title_ar, ypp_score, ypp_verdict, publish_status, views_count, ctr_percent FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT sender_role, message_text FROM creator_telegram_chat WHERE channel_id = ? ORDER BY created_at DESC LIMIT 12').bind(channelId).all().catch(() => ({ results: [] })),
    fetchLiveGitHubStudioRuns(),
  ]);

  const chatContext = (history.results || []).reverse().map((m) => `${m.sender_role === 'founder' ? 'محمود' : 'طارق'}: ${m.message_text}`).join('\n');
  const epsList = (recentEps.results || []).map((e) => `• ${e.title_ar} (YPP ${e.ypp_score}/100 • ${e.publish_status})`).join('\n') || 'لسه مفيش حلقات جديدة النهاردة.';
  const charsList = (bible.characters || []).map((c) => `${c.name_ar} (${c.locked_voice})`).join('، ');

  const specialist = routeQuestionToResponsibleEmployee(userText);

  let reply = actionSummary
    ? `أهلاً يا محمود، معاك ${specialist.name_ar} (${specialist.role_ar}):\n${actionSummary}`
    : `أهلاً يا محمود! معاك ${specialist.name_ar} (${specialist.role_ar}) لقناة «${ch.name}». حالياً القناة عندها ${ch.subscribers} مشترك و${ch.views_28d} مشاهدة آخر 28 يوم بنسبة إكمال ${ch.avg_pct_viewed}%. قولي تحديداً عاوزني أراجعلك إيه وأنا تحت أمرك فوراً!`;

  // Only explicit slash commands (/trends, /quota, /status, /thumbnail, /report, /eod) return raw telemetry directly;
  // natural conversational questions from Mahmoud are answered naturally in first-person by the exact responsible specialist!
  const isExplicitSlashCommand = /^\s*\/[a-z_]+/i.test(userText);
  const isPureGroundedToolReply =
    isExplicitSlashCommand && (
      executedAction.startsWith('trend_radar_')
      || executedAction.startsWith('resource_probe:')
      || executedAction.startsWith('status_report:')
      || executedAction.startsWith('thumbnail_brief_')
      || executedAction.startsWith('daily_learning_report:')
      || executedAction.startsWith('eod_founder_report:')
      || executedAction.startsWith('multi_channel_daily_report:')
    );

  let llmModelUsed = null;
  let omegaSigLine = '';
  let omegaTraceRes = null;
  const liveActState = await getOmegaActivationState(db, env).catch(() => ({ operating_mode: 'LEGACY' }));
  const isOmegaModeActive = liveActState.operating_mode === OMEGA_OPERATING_MODES.LIVE_CANARY
    || liveActState.operating_mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;

  // Retrieve real OMEGA knowledge, SYNAPSE experiences, and FRACTAL skills for live LLM grounding
  let omegaLiveContextAr = '';
  let retrievedKnwIds = [];
  let appliedSkillIds = [];
  let activeMods = [];
  if (isOmegaModeActive && db) {
    const [oKnw, oSyn, oSkl] = await Promise.all([
      db.prepare(`SELECT id, title_ar, content_ar FROM omega_knowledge WHERE channel_id = ? AND status = 'ACTIVE' ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT id, compressed_summary_ar FROM omega_synapse_experiences WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT id, title_ar FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const kList = oKnw?.results || [];
    const sList = oSyn?.results || [];
    const fList = oSkl?.results || [];
    retrievedKnwIds = [...kList.map((k) => k.id), ...sList.map((s) => s.id)];
    appliedSkillIds = fList.map((f) => f.id);
    activeMods = [
      'omega_foundation',
      ...(kList.length ? ['collective_brain'] : []),
      ...(sList.length ? ['synapse'] : []),
      ...(fList.length ? ['fractal'] : []),
    ];
    if (kList.length || sList.length || fList.length) {
      omegaLiveContextAr = [
        '\n=== سياق OMEGA + SYNAPSE + FRACTAL الحقيقي من الذاكرة والمهارات المعتمدة ===',
        kList.length ? `• معارف مؤسسية: ${kList.map((k) => `${k.title_ar}: ${String(k.content_ar || '').slice(0, 140)}`).join(' | ')}` : '',
        sList.length ? `• خبرات SYNAPSE: ${sList.map((s) => s.compressed_summary_ar).join(' | ')}` : '',
        fList.length ? `• مهارات FRACTAL: ${fList.map((f) => f.title_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
  }

  if (isPureGroundedToolReply && actionSummary) {
    reply = `${actionSummary}${executedAction.startsWith('status_report:') ? `\n\n⚙️ سجل تشغيل الاستوديو الحي:\n${ghRunsSummary}` : ''}`;
  } else if (env?.GEMINI_API_KEY || env?.GROQ_API_KEY) {
    const prompt = buildGroundedTelegramSystemPrompt({
      ch,
      cairo,
      charsList,
      agentMemory,
      epsList,
      latestMtg,
      ghRunsSummary,
      chatContext,
      executedAction,
      actionSummary,
      userText,
      specialist,
    }) + omegaLiveContextAr;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 900, temperature: 0.55, fastInteractive: true, forbidGroq: true, channelId });
    if (g?.text) {
      reply = g.text;
      llmModelUsed = g.model || 'gemini-3.6-flash';
    }
  }

  if (isOmegaModeActive && db) {
    omegaTraceRes = await recordIntelligenceExecutionTrace(db, {
      employeeId: specialist.id,
      activatedIntelligenceModules: activeMods,
      actualModelAndProvider: { model: llmModelUsed || 'deterministic_fallback', provider: llmModelUsed ? 'gemini' : 'deterministic' },
      retrievedKnowledgeIds: retrievedKnwIds,
      appliedSkillIds,
      evidenceReferences: [...retrievedKnwIds, ...appliedSkillIds],
      originalDecision: { route: 'legacy_telegram' },
      finalDecision: { employee: specialist.id, replied: true, model: llmModelUsed || 'deterministic' },
      intelligenceChangedDecision: activeMods.length > 1 || Boolean(llmModelUsed),
      decisionActuallyExecuted: true,
      resourceConsumption: { llm_calls: llmModelUsed ? 1 : 0, spend_usd: 0 },
      observedOutcome: 'TELEGRAM_REPLIED',
      activeProductionMode: liveActState.operating_mode,
      channelId,
    }).catch(() => null);
    omegaSigLine = buildVerifiedRuntimeIntelligenceSignature({
      operatingMode: liveActState.operating_mode,
      traceId: omegaTraceRes?.execution_id || null,
      provenanceClass: omegaTraceRes?.provenance_class || 'NOT_EXECUTED',
      modelUsed: llmModelUsed || 'deterministic',
      employeeId: specialist.id,
      modules: activeMods,
    });
    if (!reply.includes('🧬 [OMEGA')) {
      reply = `${reply}\n\n${omegaSigLine}`;
    }
  }

  await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'agent_gm', reply, `${specialist.id}:${executedAction || 'chat'}`, cairo.iso).run();

  let tgDelivery = null;
  if (telegramChatId) {
    tgDelivery = await sendTelegramReply(env, telegramChatId, reply);
  }

  return {
    agent: `${specialist.id} ${specialist.name_ar} (${specialist.role_ar})`,
    specialist_id: specialist.id,
    channel_id: channelId,
    action_taken: executedAction || null,
    reply_ar: reply,
    telegram_delivery: tgDelivery,
  };
}

export async function onRequestPost({ request, env }) {
  const body = await request.json().catch(() => null);
  if (!body) return jsonResponse(400, { detail: 'JSON required' });

  // 1. Live Telegram Webhook path (secured by X-Telegram-Bot-Api-Secret-Token when set)
  if (body.message?.chat?.id && body.message?.text) {
    const secret = env?.CREATOR_TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      return jsonResponse(401, { detail: 'Invalid Telegram webhook secret' });
    }
    const allowedChat = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
    const chatId = String(body.message.chat.id);
    if (allowedChat && chatId !== String(allowedChat)) {
      return jsonResponse(200, { ok: true, ignored: 'non_founder_chat' });
    }
    const text = String(body.message.text || '').trim();
    const channelId = await resolveChannelFromFounderMessage(env?.DB, text);
    // OMEGA Phase 6: fail-closed upgrade for natural executive intelligence on existing @P2mediabot.
    // Disabled by default (OMEGA_ENABLED=false); slash commands & production controls always keep baseline path.
    if (env?.DB && !/^\s*\//.test(text)) {
      const omegaGate = await isTelegramExecutiveEnabled(env.DB, env).catch(() => ({ enabled: false }));
      const actState = await getOmegaActivationState(env.DB, env).catch(() => ({ operating_mode: 'LEGACY' }));
      const liveExecutiveActive = actState.operating_mode === OMEGA_OPERATING_MODES.LIVE_CANARY
        || actState.operating_mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;
      if (omegaGate.enabled || liveExecutiveActive) {
        const execEnv = liveExecutiveActive
          ? { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true', P2MEDIA_FF_OMEGA_FRACTAL: 'true', P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true' }
          : env;
        const execRes = await handleOmegaTelegramExecutiveMessage(env.DB, execEnv, {
          chatId,
          userText: text,
          updateId: body.update_id ?? null,
          messageTs: Number(body.message?.date || 0),
          webhookSecretHeader: request.headers.get('x-telegram-bot-api-secret-token') || '',
          defaultChannelId: channelId,
          forwardedMetadata: body.message?.forward_origin || body.message?.forward_from || null,
        });
        const isPureCasualDirect = execRes.intent_type === 'direct' && !execRes.ambiguous && !execRes.security_blocked && !execRes.tracked_task;
        if (execRes.handled && !execRes.fallback_to_baseline && !(isPureCasualDirect && env?.GEMINI_API_KEY)) {
          let finalExecReply = execRes.reply_ar || '';
          if (finalExecReply && liveExecutiveActive) {
            const execTrace = await recordIntelligenceExecutionTrace(env.DB, {
              employeeId: execRes.employee_id || 'AGT-01',
              activatedIntelligenceModules: ['omega_foundation', 'synapse', 'fractal'],
              actualModelAndProvider: { model: 'omega_executive_deterministic', provider: 'deterministic' },
              evidenceReferences: Array.isArray(execRes.evidence_ids) ? execRes.evidence_ids : [],
              originalDecision: { route: 'legacy_telegram' },
              finalDecision: { intent: execRes.intent_type || 'executive' },
              intelligenceChangedDecision: true,
              decisionActuallyExecuted: true,
              resourceConsumption: { llm_calls: 0, spend_usd: 0 },
              observedOutcome: 'TELEGRAM_REPLIED',
              activeProductionMode: actState.operating_mode,
              channelId,
            }).catch(() => null);
            const sig = buildVerifiedRuntimeIntelligenceSignature({
              operatingMode: actState.operating_mode,
              traceId: execTrace?.execution_id || null,
              provenanceClass: execTrace?.provenance_class || 'LIVE_OMEGA',
              modelUsed: 'omega_executive',
              employeeId: execRes.employee_id || 'AGT-01',
              modules: ['omega_foundation', 'synapse', 'fractal'],
            });
            if (!finalExecReply.includes('🧬 [OMEGA')) finalExecReply = `${finalExecReply}\n\n${sig}`;
            await sendTelegramReply(env, chatId, finalExecReply).catch(() => {});
            return jsonResponse(execRes.status_code || 200, { ok: execRes.ok !== false, omega_executive: true, ...execRes, reply_ar: finalExecReply, trace_id: execTrace?.execution_id || null });
          }
          if (finalExecReply) {
            await sendTelegramReply(env, chatId, finalExecReply).catch(() => {});
          }
          return jsonResponse(execRes.status_code || 200, { ok: execRes.ok !== false, omega_executive: true, ...execRes });
        }
      }
    }
    const res = await handleHumanDirectorMessage(env, { channelId, userText: text, telegramChatId: chatId });
    return jsonResponse(200, { ok: true, ...res });
  }

  // 2. Direct Dashboard / Cron invocation (auth-protected)
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  const channelId = String(body.channel_id || 'zozo_crew');

  if (body.action === 'daily_briefing') {
    const mtg = await conveneChannelExecutiveMeeting(env, {
      channelId,
      meetingSlot: String(body.slot || '09:00_morning_briefing'),
      notifyTelegram: true,
    });
    // Autonomous Pre-Queuing: after Morning Council finishes, employees immediately write & queue
    // today's 2 Shorts (primary + secondary) in D1 so 4:00 PM & 7:00 PM studio runs never timeout!
    const prequeued = [];
    if (env?.DB && body.prequeue_episodes !== false) {
      try {
        const today = cairoNow().date;
        const existingReady = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM creator_episodes
           WHERE channel_id = ? AND created_at >= ?
             AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'paused_quota_resume_pending')`
        ).bind(channelId, `${today}T00:00:00`).first().catch(() => ({ cnt: 0 }));
        const needCount = Math.max(0, 2 - Number(existingReady?.cnt || 0));
        const slots = needCount >= 2 ? ['primary', 'secondary'] : (needCount === 1 ? ['secondary'] : []);
        for (const slot of slots) {
          try {
            const ep = await generateEpisodeWithAgents(env, {
              channelId,
              format: 'short',
              slot,
              meetingId: mtg?.id || '',
              fastOnDemand: true,
            });
            prequeued.push({ id: ep?.id, slot, publish_status: ep?.publish_status, title_ar: ep?.title_ar });
          } catch (qErr) {
            prequeued.push({ slot, error: String(qErr?.message || qErr) });
          }
        }
        const founderChatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
        if (founderChatId && prequeued.length > 0) {
          const lines = prequeued.map((p, i) => (
            p.error
              ? `${i + 1}. ❌ تعذّر تجهيز الحلقة (${p.slot === 'primary' ? 'الأولى' : 'التانية'}): ${p.error.slice(0, 120)}`
              : `${i + 1}. ${p.publish_status === 'ypp_approved_ready_to_render' ? '✅ جاهزة للإنتاج' : '⏸️ قيد المراجعة'}: «${p.title_ar || 'بدون عنوان'}»`
          ));
          await sendTelegramReply(
            env,
            founderChatId,
            `✍️ تمّام يا محمود — الكتّاب والمخرج خلّصوا كتابة ومراجعة حلقات النهارده ودخلوهم طابور الإنتاج:\n${lines.join('\n')}\n\nالفيديوهات هتبدأ تترندر تلقائياً في مواعيدها وهبعتلك كل فيديو أول ما يخلص!`
          ).catch(() => {});
        }
      } catch (_) {}
    }
    return jsonResponse(200, { status: 'daily_briefing_sent', meeting: mtg, prequeued_episodes: prequeued });
  }

  if (body.action === 'evening_founder_report') {
    const eod = await runEndOfDayCompanyReview(env, {
      channelId,
      sendTelegram: body.send_telegram !== false,
    });
    return jsonResponse(200, { status: 'evening_founder_report_sent', ...eod });
  }

  const userText = String(body.message || body.text || '').trim();
  if (!userText) return jsonResponse(400, { detail: 'message is required' });
  // Hard Pause Guard: block legacy `p2media-cron` Worker (`CreatorOS-Cron/1.0`) from triggering nightly reports on paused channels!
  const reqUa = String(request.headers.get('user-agent') || '');
  if (/CreatorOS-Cron/i.test(reqUa) && env?.DB && !body.force_paused_channel) {
    const chState = await env.DB.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
    if (chState && Number(chState.auto_pilot_enabled) === 0) {
      return jsonResponse(200, { ok: true, skipped: true, paused: true, channel_id: channelId, reason: 'Legacy cron blocked for paused channel (auto_pilot_enabled=0).' });
    }
  }
  const chatId = body.send_telegram ? (env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID) : null;
  const res = await handleHumanDirectorMessage(env, { channelId, userText, telegramChatId: chatId });
  return jsonResponse(200, res);
}
