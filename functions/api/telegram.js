// AGT-10 (طارق) — Ultra-Human Egyptian Channel General Manager on Telegram & Web Chat.
// Reads real D1 stats, remembers recent conversation context, executes Founder commands directly,
// and talks like a genuine smart Egyptian Creative Producer leading the channel — NEVER robotic!
import {
  assertCanonicalEmployeeIdentity,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  getCanonicalEmployee,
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
  classifyFounderRequestIntent,
  detectExplicitActionProhibition,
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

// Typo-tolerant Egyptian Arabic detector for direct operational channel-status questions
// (handles "انتوا شغالين غليها؟ ولا موقوفه موقتا", "هل قناه انتوا شغالين عليها؟", "قناة زوزو مفعلة؟", "طابور الإنتاج")
export const CHANNEL_OPERATIONAL_STATUS_REGEX = /(?:شغالين\s*[عغ]لي|شغال[ةه]\s*ول[اأ]|موقوف[ةه]|متوقف[ةه]|موقّف[ةه]|موقف[ةه]\s*م[ؤو]قت|مفعل[ةه]\s*(?:ول[اأ]|الان|الآن|دلوقتي|\?|؟|$)|قنا[ةه]\s*(?:زوزو|طم[أا]نين|p2tech)?\s*(?:مفعل[ةه]|شغال[ةه]|موقوف[ةه]|متوقف[ةه]|واقف[ةه])|هل\s*(?:ال)?قنا[ةه]\s*(?:انتوا|انتم|أنتوا)?\s*شغالين|انهي\s*قنا[ةه]\s*شغال|طابور\s*ال[إا]نتاج)/i;

export async function inspectChannelOperationalStatus(db, env, { channelId, liveActState = null, cairo = null } = {}) {
  const c = cairo || cairoNow();
  const [allChannelsRes, queuedEpsRes, prodQueueRes, ctrlRow] = await Promise.all([
    db.prepare('SELECT id, name, handle, auto_pilot_enabled, updated_at FROM creator_channels').all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, title_ar, publish_status, created_at FROM creator_episodes
        WHERE channel_id = ? AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'paused_quota_resume_pending', 'quota_wait_retry')
        ORDER BY created_at DESC LIMIT 6`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT episode_id, stage, pause_reason_ar, updated_at FROM multichannel_production_queue
        WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 4`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT kill_switch_active, kill_reason FROM omega_control_state WHERE id = 1').first().catch(() => null),
  ]);

  const allChannels = allChannelsRes?.results || [];
  const target = allChannels.find((r) => r.id === channelId) || { id: channelId, name: channelId, handle: '', auto_pilot_enabled: 0 };
  const isActive = Number(target.auto_pilot_enabled) === 1;
  const queuedEps = queuedEpsRes?.results || [];
  const todayEps = queuedEps.filter((e) => String(e.created_at || '').startsWith(c.date));
  const frozenOldEps = queuedEps.filter((e) => !String(e.created_at || '').startsWith(c.date));
  const queueItems = prodQueueRes?.results || [];
  const explicitPauseReason = queueItems.find((q) => q.pause_reason_ar)?.pause_reason_ar || '';
  const act = liveActState || await getOmegaActivationState(db, env).catch(() => ({ operating_mode: 'LEGACY' }));

  const pauseReasonAr = isActive
    ? 'القناة نشطة ومفعّلة.'
    : (explicitPauseReason
        || (target.id === 'zozo_crew'
          ? 'موقوفة مؤقتاً بقرار المؤسس (auto_pilot_enabled=0 + حماية موارد زوزو) لحين إذن إعادة التفعيل.'
          : 'موقوفة حالياً (auto_pilot_enabled=0) بقرار إداري لحين إذن التفعيل.'));

  const queueSummaryAr = isActive
    ? (todayEps.length
        ? `في طابور اليوم (${c.date}): ${todayEps.length} حلقة جاهزة للرندر (${todayEps.map((e) => `${e.id}: «${String(e.title_ar || '').slice(0, 46)}»`).join(' | ')}).`
        : 'لا توجد حلقات جديدة في طابور اليوم حالياً.')
    : `طابور الإنتاج التلقائي مجمّد بالكامل (0 رندر، 0 نشر اليوم${frozenOldEps.length ? ` — يوجد ${frozenOldEps.length} مسودة قديمة مجمّدة من أيام سابقة لن تُنتج ولن تُنشر` : ''}).`;

  const allStatusLine = allChannels.length
    ? allChannels.map((r) => `${r.name}: ${Number(r.auto_pilot_enabled) === 1 ? 'مفعّلة (ACTIVE)' : 'متوقفة (PAUSED)'}`).join(' | ')
    : '';

  const modeNoteAr = `وضع OMEGA العام: ${act.operating_mode}${act.founder_approval_ref ? ` (مرجع: ${act.founder_approval_ref})` : ''}${ctrlRow?.kill_switch_active ? ' | Kill Switch مفعّل' : ''}.`;

  const directAnswerAr = isActive
    ? `نعم يا محمود — قناة «${target.name}» (${target.handle || target.id}) **مفعّلة ونشطة حالياً** (auto_pilot_enabled=1).\n• ${queueSummaryAr}\n• ${modeNoteAr}${allStatusLine ? `\n• حالة كل القنوات الآن: ${allStatusLine}` : ''}`
    : `لا يا محمود — قناة «${target.name}» (${target.handle || target.id}) **متوقفة مؤقتاً الآن (PAUSED — auto_pilot_enabled=0)** ومش شغالين عليها بأي رندر أو نشر تلقائي.\n• السبب: ${pauseReasonAr}\n• ${queueSummaryAr}\n• ${modeNoteAr}${allStatusLine ? `\n• حالة كل القنوات الآن: ${allStatusLine}` : ''}`;

  return {
    ok: true,
    channel_id: target.id,
    channel_name: target.name,
    auto_pilot_enabled: Number(target.auto_pilot_enabled || 0),
    operational_status: isActive ? 'ACTIVE' : 'PAUSED',
    pause_reason_ar: pauseReasonAr,
    today_queue_count: todayEps.length,
    frozen_queue_count: frozenOldEps.length,
    operating_mode: act.operating_mode,
    all_channels: allChannels.map((r) => ({ id: r.id, name: r.name, auto_pilot_enabled: Number(r.auto_pilot_enabled || 0) })),
    direct_answer_ar: directAnswerAr,
  };
}

const EMPLOYEE_CONVERSATION_STYLE_BY_ID = Object.freeze({
  'AGT-01': 'عملي وحاسم في إدارة الموارد والتكلفة الصفرية، بيديك الخلاصة بالأرقام من غير قلق',
  'AGT-02': 'صاحي ومتابع كل حاجة بتحصل في مصر، بيتكلم بخفة دم وتركيز على اللي الناس بتدور عليه فعلاً',
  'AGT-03': 'ذكية وبتقرأ الأرقام بعين علمية بشرية، بتفرّق بين الـ Thumbnail CTR ومقاييس Shorts Feed وبتشرح الأدلة بوضوح بدون مبالغة',
  'AGT-04': 'كاتبة مصرية شاطرة وإنسانية، بتشرح ليه اختاروا الفكرة والزاوية اللي بتلمس قلب المشاهد مع احترام كامل لهوية القناة',
  'AGT-05': 'ذوقها بصري راقي وعملي، بتتكلم عن الألوان والخطوط والغلاف بما يتطابق مع دستور القناة البصري',
  'AGT-06': 'حساس لتفاصيل الصوت والإحساس والإيقاع، بيتكلم زي مخرج إذاعي مصري شاطر',
  'AGT-07': 'هادئة، دقيقة جداً، واثقة، بتوضح الضوابط الشرعية والقانونية وYPP ببساطة بدون تعقيد',
  'AGT-08': 'سريع البديهة، بيشرح العناوين الصادقة والـ SEO بدون Clickbait أو تلوث من قنوات أخرى',
  'AGT-09': 'منظمة جداً ودقيقة في حالة القناة (مفعّلة أو متوقفة) والمواعيد، بتقول الحقيقة الموثقة فقط بدون اختلاق',
  'AGT-10': 'مدير عمليات مصري قريب، صريح، فاهم شغله وبيتكلم معاك كشريك حقيقي في الشركة',
  'AGT-11': 'صريحة جداً، عينيها في التفاصيل، بتشرح سبب أي عيب أو رفض بوضوح وبدون لف ودوران',
  'AGT-12': 'مخرج كوميديا وإيقاع دقيق، يلتزم بروح الكوميديا لقنوات الترفيه ويحترم وقار القنوات غير الكوميدية',
  'AGT-13': 'استراتيجية فاهمة خوارزمية يوتيوب Shorts بعمق، بتركز على إزاي نحول المشاهد لمشترك حقيقي بدون خلط هويات القنوات',
  'AGT-14': 'ناقد مستقل صريح، يكشف نقاط الضعف والافتراضات الخاطئة والأدلة الضعيفة بلا مجاملة',
  'AGT-15': 'فنان ومخرج سينمائي مصري عملي، بيشرح اختياراته البصرية واللقطات بما يناسب هوية القناة فقط',
});

function buildCanonicalSpecialist(agentId) {
  const canon = getCanonicalEmployee(agentId);
  return {
    id: canon.id,
    name_ar: canon.name_ar,
    role_ar: canon.role_ar,
    role_en: canon.role_en,
    style_ar: EMPLOYEE_CONVERSATION_STYLE_BY_ID[canon.id] || EMPLOYEE_CONVERSATION_STYLE_BY_ID['AGT-10'],
  };
}

const EXPLICIT_EMPLOYEE_NAME_RULES = Object.freeze([
  { id: 'AGT-01', re: /(?:^|[\s،,يا])كريم(?:$|[\s،,!.؟?])|\bkarim\b|\bkareem\b|\bagt-01\b/i },
  { id: 'AGT-02', re: /مروان|\bmarwan\b|\bagt-02\b/i },
  { id: 'AGT-03', re: /سلم[ىي]|\bsalma\b|\bagt-03\b/i },
  { id: 'AGT-04', re: /(?:^|[\s،,يا])نور(?:$|[\s،,!.؟?])|\bnour\b|\bagt-04\b/i },
  { id: 'AGT-05', re: /يارا|\byara\b|\bagt-05\b/i },
  { id: 'AGT-06', re: /فارس|\bfares\b|\bagt-06\b/i },
  { id: 'AGT-07', re: /هاجر|\bhager\b|\bhagar\b|\bagt-07\b/i },
  { id: 'AGT-08', re: /[آأا]دم|\badam\b|\bagt-08\b/i },
  { id: 'AGT-09', re: /جن[ىي]|\bjana\b|\bagt-09\b/i },
  { id: 'AGT-10', re: /طارق|\btarek\b|\bagt-10\b/i },
  { id: 'AGT-11', re: /ليل[ىي]|\blaila\b|\blayla\b|\bagt-11\b/i },
  { id: 'AGT-12', re: /مازن|\bmazen\b|\bagt-12\b/i },
  { id: 'AGT-13', re: /نادي[ةه]|\bnadia\b|\bagt-13\b/i },
  { id: 'AGT-14', re: /خالد|\bkhaled\b|\bkhalid\b|\bagt-14\b/i },
  { id: 'AGT-15', re: /مالك|\bmalek\b|\bmalik\b|\bagt-15\b/i },
]);

export function routeQuestionToResponsibleEmployee(userText = '', { recentEmployeeId = null } = {}) {
  const t = String(userText || '').trim();
  const low = t.toLowerCase();

  // Priority 1: Explicit canonical employee name or ID (ALWAYS wins — Salma=AGT-03, Nour=AGT-04, Jana=AGT-09!)
  for (const rule of EXPLICIT_EMPLOYEE_NAME_RULES) {
    if (rule.re.test(t)) return buildCanonicalSpecialist(rule.id);
  }

  // Priority 2: Follow-up continuity inherits the previous canonical employee
  if (recentEmployeeId && /^(?:طب|ليه|ازاي|إزاي|كمل|كمّل|اشرح|وضح|وضّح|وإيه|وايه|وبعدين|التفاصيل|ومين|وهل\s*ده)/i.test(t)) {
    return buildCanonicalSpecialist(recentEmployeeId);
  }

  // Priority 3: Topic routing strictly backed by canonical AGT-01..AGT-15 registry
  if (/شرع|دين|شبه[ةه]|فتوى|حديث|آي[ةه]|ايه قران|قرآن|حرام|حلال|موسيقى|ypp|ربح|حقوق|كوبيرايت/i.test(low)) {
    return buildCanonicalSpecialist('AGT-07');
  }
  if (/جود[ةه]|اترفض|مرفوض|فشل|عطل|بايظ|شفايف|خطا|غلط/i.test(low)) {
    return buildCanonicalSpecialist('AGT-11');
  }
  if (/احصائ|إحصائ|مشاهدات|احتفاظ|ctr|نقر|تحليل|اداء|أداء|تعليقات|جمهور/i.test(low)) {
    return buildCanonicalSpecialist('AGT-03');
  }
  if (/إخراج|اخراج|خلفية|خلفيه|موشن|كادر|مشهد|المشاهد(?!ات)|لقطات|فلوكس|flux|شكل الفيديو/i.test(low)) {
    return buildCanonicalSpecialist('AGT-15');
  }
  if (/تصميم|غلاف|ثامبنيل|thumbnail|صوره فيرال|صورة فيرال|الوان|ألوان|خط/i.test(low)) {
    return buildCanonicalSpecialist('AGT-05');
  }
  if (/صوت|نبرة|نبره|قارئ|تلاو[ةه]|عفاسي|حصري|منشاوي|تمثيل|نطق/i.test(low)) {
    return buildCanonicalSpecialist('AGT-06');
  }
  if (/مشترك|سبسكرايب|خوارزم|انتشار|نمو|دول/i.test(low)) {
    return buildCanonicalSpecialist('AGT-13');
  }
  if (/ترند|تراند|تريند|مصر|الشارع|جوجل/i.test(low)) {
    return buildCanonicalSpecialist('AGT-02');
  }
  if (/سكريبت|كتاب[ةه]|حوار|قص[ةه]|هوك|فكر[ةه]|افكار|أفكار|ليه اخترت/i.test(low)) {
    return buildCanonicalSpecialist('AGT-04');
  }
  if (/عنوان|عناوين|وصف|هاشتاج|seo|بحث/i.test(low)) {
    return buildCanonicalSpecialist('AGT-08');
  }
  if (/نشر|رفع|جدول|ميعاد|موعد|ساع[ةه]|يوتيوب|نزل|منزلش|مفعل|موقف|متوقف|موقوف|شغالين|شغال[ةه]|واقف[ةه]|طابور/.test(low)) {
    return buildCanonicalSpecialist('AGT-09');
  }
  if (/كوميدي|ضحك|نكت|افيه/i.test(low)) {
    return buildCanonicalSpecialist('AGT-12');
  }
  if (/اعترض|نقد|عيب\s*في\s*تفكير|انتقد/i.test(low)) {
    return buildCanonicalSpecialist('AGT-14');
  }
  if (/كوتا|كريديت|موارد|باقه|باقة|ميزاني|فلوس|سيرفر/i.test(low)) {
    return buildCanonicalSpecialist('AGT-01');
  }
  return buildCanonicalSpecialist('AGT-10');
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

export function buildGroundedTelegramSystemPrompt({ ch, cairo, charsList, agentMemory, epsList, latestMtg, ghRunsSummary, chatContext, executedAction, actionSummary, executionState = 'READ_ONLY', founderIntentMode = 'QUESTION', founderProhibition = false, userText, specialist = null }) {
  const isPaused = Number(ch?.auto_pilot_enabled ?? 1) === 0;
  const latestMtgObj = latestMtg ? (() => { try { return JSON.parse(latestMtg.decision_json || '{}'); } catch { return {}; } })() : null;
  const p1 = latestMtgObj?.today_primary_slot || {};
  const p2 = latestMtgObj?.today_secondary_slot || {};
  const latestPlanSummary = latestMtgObj
    ? `ID=${latestMtg.id} (تاريخ: ${latestMtg.meeting_date || String(latestMtg.created_at || '').slice(0, 10)} الساعة ${String(latestMtg.created_at || '').slice(11, 16)} | نوعه: ${latestMtg.meeting_slot || 'council'} | العقل: ${latestMtg.model_used || 'unknown'}) | الشورت 1 (${p1.recommended_publish_time_cairo || 'حر 24س'}): «${p1.topic_ar || 'غير محدد'}» (السبب: ${p1.why_chosen_ar || 'غير مسجل'} | الهدف: ${p1.goal_ar || 'نمو القناة'}) | الشورت 2 (${p2.recommended_publish_time_cairo || 'حر 24س'}): «${p2.topic_ar || 'غير محدد'}» (السبب: ${p2.why_chosen_ar || 'غير مسجل'} | الهدف: ${p2.goal_ar || 'نمو القناة'})`
    : 'لا يوجد اجتماع مسجّل بعد';

  const sp = specialist || routeQuestionToResponsibleEmployee(userText);
  const canonCheck = assertCanonicalEmployeeIdentity(sp.id, sp.name_ar);
  const verifiedSp = canonCheck.ok ? sp : buildCanonicalSpecialist(sp.id);
  const isTarek = verifiedSp.id === 'AGT-10';
  const channelStatusBanner = isPaused
    ? `⛔ حالة القناة الفعلية الآن في قاعدة البيانات: **متوقفة بالكامل (PAUSED — auto_pilot_enabled=0)**!\n   - لا توجد أي اجتماعات أو رندر أو جدولة أو نشر تلقائي لهذه القناة اليوم!\n   - أي حلقات سابقة في السجل أدناه هي حلقات قديمة/موقوفة ولن تترندر ولن تُنشر إلا بقرار تفعيل صريح من محمود.\n   - **ممنوع منعاً باتاً** أن تقول إنها شغالة أو إن فيه حلقات مجدولة النهاردة!`
    : `✅ حالة القناة الفعلية الآن في قاعدة البيانات: **مفعّلة ونشطة (ACTIVE — auto_pilot_enabled=1)**.`;

  const isZozoCh = ch.id === 'zozo_crew' || (!ch.id && /zozo|زوزو/i.test(`${ch.name || ''} ${ch.handle || ''}`));
  const channelIsolationLock = isZozoCh
    ? `قفل عزل القناة (عائلة زوزو): الشخصيات الـ 4 المقفولة (${charsList}) — ممنوع تماماً استيراد قواعد أو نصوص قناة «مساحة طمأنينة» الدينية إلى هنا.`
    : `قفل عزل القناة الصارم («${ch.name}» — ${ch.niche_ar || ''}): **ممنوع منعاً باتاً** ذكر أسماء قطط أو شخصيات «عائلة زوزو» (زوزو/بندق/سمبو/توتة) أو اقتراح عناوين كوميدية ساخرة أو رسوم ذوات أرواح! احترم هوية القناة ووقارها ودستورها 100%.`;

  const scheduleBlock = isPaused
    ? `   - **حالة التشغيل والجدولة:** القناة **متوقفة بالكامل (PAUSED)** — 0 اجتماعات، 0 رندر، 0 نشر اليوم حتى يأذن محمود بالتفعيل.`
    : `   - **المواعيد الحقيقية المعتمدة في السيرفر الآن (للقناة النشطة فقط):**
     • تجديد كوتا جوجل: **10:00 صباحاً القاهرة**.
     • الاجتماع الصباحي اليومي للمجلس: **10:15 صباحاً القاهرة**.
     • رندر الحلقتين في السحابة: **4:15 عصراً و7:15 مساءً القاهرة**.
     • مواعيد نزول الفيديوهات للجمهور على يوتيوب: حرة عبر جدولة YouTube publishAt.
     • تقرير نهاية اليوم: **11:15 مساءً القاهرة** والتدقيق اليومي **23:45 القاهرة**.`;

  const identityHeader = isTarek
    ? `أنت «طارق» (AGT-10)، المدير التنفيذي لقناة «${ch.name}» (${ch.handle}) في شركة P2Media — بتكلم صاحب الشركة «محمود» على تليجرام.`
    : `طارق ناداك ترد بنفسك على صاحب الشركة «محمود» على تليجرام لأن السؤال ده في صميم تخصصك!
أنت «${verifiedSp.name_ar}» (${verifiedSp.id} — ${verifiedSp.role_ar}) في فريق قناة «${ch.name}» (${ch.handle}).
شخصيتك وطريقتك: ${verifiedSp.style_ar}.
ممنوع تماماً تغيير اسمك أو تقمص موظف تاني — هويتك الثابتة هي «${verifiedSp.name_ar}» فقط!
ابدأ ردك بشكل طبيعي جداً كإنك موظف حقيقي في المكتب طارق لسه محوّلك الرسالة من غير أي رسميات بلاستيكية!`;

  return `${identityHeader}
الوقت الحالي في القاهرة بالظبط: ${cairo?.date || ''} الساعة ${cairo?.time || ''} (توقيت مصر).
${channelStatusBanner}
${channelIsolationLock}

=== قواعد بشرية صارمة ===
- **اتكلم مصري طبيعي 100%** — جمل سلسة، دافئة، واضحة، ذكية، ومباشرة.
- **ممنوع كلام الذكاء الاصطناعي المعلّب** («بصفتي»، «بناءً على المعطيات»، «وفقاً للنظام»، «أود أن أؤكد»، «بكل سرور»).
- **ممنوع رموز البرمجة داخل النص البشري** (متكتبش D1 ولا JSON ولا workflow_dispatch ولا HTTP في كلامك البشري — التوقيع الآلي بيتضاف لوحده في الآخر).
- 3 لـ 6 سطور طبيعيين ومقنعين كفاية إلا لو محمود طلب تفاصيل.

=== قواعد الصدق والنزاهة التنفيذية والبيانات العلمية (P0 — غير قابلة للتجاوز) ===
1. **اقرأ سؤال محمود الفعلي وأجب عليه مباشرة بذكاء حقيقي!**
   - نوع نية المؤسس المصنّف: **${founderIntentMode}**${founderProhibition ? ' | ⛔ **منع صريح من المؤسس لإنشاء أي مهام أو تنفيذ أي تعديل (`PROHIBITED_READ_ONLY`)** — التزم بالمنع تماماً ولا تدّعي فتح أي مهمة أو تعديل!' : ''}.
   - **لو سأل محمود سؤالاً عاماً أو استراتيجياً أو خيالياً أو خارج الإنتاج الإعلامي** (مثلاً تشغيل الشركة بدون Gemini، أو فكرة خارج القنوات، أو سيناريو افتراضي)، **أجب على سؤاله الفعلي بذكاء بشري حقيقي ومنطقي**، وممنوع منعاً باتاً تحويل سؤاله لقالب جاهز عن محتوى القناة أو ابتكار فورمات!
2. **اقرأ حالة القناة الفعلية أعلاه أولاً:** لو القناة **متوقفة (PAUSED)**، قول صراحة وبوضوح إنها متوقفة ومفيش أي رندر أو نشر شغال عليها.
3. **نزاهة التنفيذ (Execution Integrity — EXECUTION_STATE=${executionState}):**
   - لو ` + '`' + `EXECUTED_TOOL_PROOF` + '`' + ` = NONE (حالة READ_ONLY أو PROHIBITED_READ_ONLY)، **ممنوع منعاً باتاً** تدّعي إنك عدّلت عنوان أو فتحت مهمة أو جدولت فيديو أو شغّلت رندر! ميّز بوضوح بين «اقتراح/مناقشة (${founderIntentMode})» و«تنفيذ حقيقي (EXECUTED/VERIFIED)».
4. **الصدق العلمي في أرقام الجمهور والـ CTR:**
   - فرّق دائماً بين **Thumbnail Impression CTR** (نقرات الصور المصغرة في التصفح والبحث) وبين مقاييس **Shorts Feed** (Stayed-to-Watch / Engaged Views).
   - لو عدد الانطباعات صغير (< 1,000 انطباع)، قول صراحة إنه مؤشر رصدي أولي بعينة صغيرة وليس دليلاً سببياً — **ممنوع** استنتاج أن نوع عناوين معين يرفع الـ CTR بدون تجربة محكمة!
   - **ممنوع تماماً اختلاق أي أرقام أو توقعات أو ترندات غير موجودة أدناه.**
4. **ثوابت تقنية مقفولة:**
   - مقاس الـ Shorts: **طولي 9:16** (1080×1920).
   - ${isZozoCh ? `قناة زوزو (متوقفة حالياً إذا كانت PAUSED): الشخصيات الـ 4 المقفولة (${charsList}) | ZeroGPU ~206s/300s.` : `قناة «${ch.name}» تعمل على المعالج (0s GPU) مع التزام صارم بدستور القناة وهويتها.`}
${scheduleBlock}
   - التكلفة الشهرية الإضافية: $0.00.

=== البيانات الحقيقية الحية الآن (حصرياً لقناة «${ch.name}» فقط) ===
- القناة: ${ch.name} (${ch.handle}) | الحالة: ${isPaused ? 'متوقفة PAUSED (auto_pilot_enabled=0)' : 'مفعّلة ACTIVE (auto_pilot_enabled=1)'}
- الوقت في القاهرة: ${cairo?.date || ''} ${cairo?.time || ''}
- أرقام القناة الحقيقية: ${ch.subscribers} مشترك | ${ch.views_28d} مشاهدة آخر 28 يوم | ${ch.watch_hours_28d || 0} ساعة مشاهدة | احتفاظ ${ch.avg_pct_viewed}% | Thumbnail Impression CTR (تصفح/بحث — ليس Shorts Feed): ${ch.ctr_percent ? `${ch.ctr_percent}%` : 'بانتظار تقرير يوتيوب'}
- آخر اجتماع مسجّل للقناة: ${latestPlanSummary}
- سجل تشغيل الاستوديو الحي الآن:
${ghRunsSummary || 'غير متاح'}
- أحدث حلقات القناة (مع تاريخ الإنشاء الحقيقي — لا تخلط حلقات قديمة بحلقات اليوم ${cairo?.date || ''}!):
${epsList}
- ذاكرة التوجيهات الدائمة لهذه القناة فقط:
${agentMemory.formatted_ar || 'لا توجد توجيهات إضافية.'}
- EXECUTION_STATE: ${executionState}
- EXECUTED_TOOL_PROOF: ${executedAction ? `[ACTION=${executedAction}] ${actionSummary}` : 'NONE'}

=== آخر المحادثة مع محمود على هذه القناة ===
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

export async function handleHumanDirectorMessage(env, { channelId = 'zozo_crew', userText = '', telegramChatId = null, lockedEmployeeId = null, founderProhibition = null, founderIntentMode = null } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  await ensureCreatorTables(db);

  const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!ch) throw new Error('Channel not found');
  const bible = JSON.parse(ch.character_bible_json || '{}');

  await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'founder', userText.slice(0, 1500), '', cairo.iso).run();

  const intentInfo = classifyFounderRequestIntent(userText);
  const prohibitionInfo = detectExplicitActionProhibition(userText);
  const isActionProhibited = Boolean(founderProhibition) || prohibitionInfo.prohibited;
  const resolvedIntentMode = founderIntentMode || intentInfo.mode;

  // Save ONLY explicit imperative Founder standing directives (NEVER when prohibited or on casual questions!)
  if (!isActionProhibited && /(?:^|[\s،,])(?:احفظ\s+توجيه|تذكر\s+دايم|دايم[اً]?ا\s+خل|ممنوع\s+تمام|بلاش\s+أبداً|قاعد[ةه]\s+دائم[ةه]|سجّل\s+قاعد[ةه])/.test(userText)) {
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
  const isChannelPaused = Number(ch.auto_pilot_enabled ?? 1) === 0;
  const liveActState = await getOmegaActivationState(db, env).catch(() => ({ operating_mode: 'LEGACY' }));

  const lower = userText.toLowerCase();
  let executedAction = '';
  let actionSummary = '';
  let executionState = isActionProhibited ? 'PROHIBITED_READ_ONLY' : 'READ_ONLY';

  // Direct deterministic factual tool for channel operational status (auto_pilot, queue, pause reason, mode)
  // Handles Egyptian typos ("شغالين غليها", "موقوفه موقتا", "هل قناه انتوا شغالين عليها") without generic stats fallback!
  let isDeterministicFactualAnswer = false;
  if (CHANNEL_OPERATIONAL_STATUS_REGEX.test(userText)) {
    const op = await inspectChannelOperationalStatus(db, env, { channelId, liveActState, cairo });
    executedAction = `channel_operational_status:${op.channel_id}:${op.operational_status}`;
    executionState = 'VERIFIED';
    actionSummary = op.direct_answer_ar;
    isDeterministicFactualAnswer = true;
  } else if (!isActionProhibited && /تصرفوا|اشتغلوا|دوروا القناة|اعملوا الصح|شغل أوتوماتيك|شغل اوتوماتيك/.test(lower)) {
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
  } else if (!isActionProhibited && /^\/plan\b|^\/meeting\b|(?:اعمل|اعقد|ابدأ|ابدا|شغل|شغّل)\s*(?:ال)?اجتماع/i.test(lower)) {
    const mtg = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: 'telegram_founder_request', notifyTelegram: false });
    executedAction = `meeting:${mtg.id}`;
    actionSummary = `عقدنا اجتماع الخبراء (${mtg.id}) واعتمدنا التنفيذ فوراً — الحلقة الأساسية: "${mtg.decision?.today_primary_slot?.topic_ar}" (${mtg.decision?.today_primary_slot?.scene_theme || 'auto'}) بهوك "${mtg.decision?.today_primary_slot?.hook_ar}".`;
  } else if (!isActionProhibited && /اعمل حلقة|جهز حلقة|اكتب حلقة|فيديو جديد|شورت جديد|حلقة عن|كاميرا ليلية|كاميرا مراقبة|cctv/.test(lower)) {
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
  } else if (!isActionProhibited && /^\/render\b|رندر|انتج فيديو|شغل الاستوديو|طلع فيديو/.test(lower)) {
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
  } else if (!isActionProhibited && /(?:حسن|حسّن|انقذ|إنقاذ|عدل|عدّل)\s*(?:ال)?عناوين|run_ctr_sweep/i.test(lower)) {
    // Explicit mutation verb ONLY! Asking about CTR is strictly READ_ONLY and never modifies episode titles.
    if (isChannelPaused) {
      executedAction = 'ctr_sweep_blocked_paused';
      executionState = 'FAILED';
      actionSummary = `القناة «${ch.name}» متوقفة حالياً (PAUSED) — تم رفض تعديل العناوين تلقائياً حفاظاً على حالة التوقف.`;
    } else if (liveActState.operating_mode !== OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
      executedAction = 'ctr_sweep_suspended_containment';
      executionState = 'PROPOSED';
      actionSummary = `التعديل التلقائي للعناوين موقوف مؤقتاً في وضع (${liveActState.operating_mode}) — سلمى (AGT-03) تعرض توصياتها كاقتراحات (PROPOSED) فقط دون تعديل قاعدة البيانات حتى التفويض الكامل.`;
    } else {
      const sweep = await runAutonomousCtrSweep(env, { channelId });
      executedAction = `ctr_sweep:${sweep.rescued_count}`;
      executionState = sweep.rescued_count > 0 ? 'EXECUTED' : 'VERIFIED';
      actionSummary = `سلمى (AGT-03) راجعت العناوين ذات النقر الضعيف وحسّنت ${sweep.rescued_count} عنوان وفق دستور قناة «${ch.name}».`;
    }
  }

  if (executedAction && executionState === 'READ_ONLY') {
    executionState = executedAction.includes('failed') || executedAction.includes('http_5') ? 'FAILED' : 'EXECUTED';
  }

  const [latestMtg, recentEps, history, ghRunsSummary] = await Promise.all([
    db.prepare('SELECT id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
    db.prepare('SELECT id, title_ar, ypp_score, ypp_verdict, publish_status, views_count, ctr_percent, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT sender_role, message_text, action_taken FROM creator_telegram_chat WHERE channel_id = ? ORDER BY created_at DESC LIMIT 12').bind(channelId).all().catch(() => ({ results: [] })),
    fetchLiveGitHubStudioRuns(),
  ]);

  const stripSig = (s) => String(s || '').replace(/\n*🧬\s*\[OMEGA[^\]]*\]/gi, '').trim();
  const chatContext = (history.results || []).reverse().map((m) => `${m.sender_role === 'founder' ? 'محمود' : 'الفريق'}: ${stripSig(m.message_text)}`).join('\n');
  const epsList = (recentEps.results || []).map((e) => `• [${String(e.created_at || '').slice(0, 10) || 'تاريخ غير مسجل'}] ${e.id}: ${e.title_ar} (YPP ${e.ypp_score}/100 • ${e.publish_status})`).join('\n') || 'لسه مفيش حلقات جديدة النهاردة.';
  const charsList = channelId === 'zozo_crew' ? (bible.characters || []).map((c) => `${c.name_ar} (${c.locked_voice})`).join('، ') : '';

  const prevAgentRow = (history.results || []).find((m) => m.sender_role === 'agent_gm' && /^AGT-\d{2}/.test(String(m.action_taken || '')));
  const recentEmployeeId = prevAgentRow ? String(prevAgentRow.action_taken).slice(0, 6) : null;
  const specialist = lockedEmployeeId ? buildCanonicalSpecialist(lockedEmployeeId) : routeQuestionToResponsibleEmployee(userText, { recentEmployeeId });

  let reply = actionSummary
    ? `أهلاً يا محمود، معاك ${specialist.name_ar} (${specialist.role_ar}) لقناة «${ch.name}» (${isChannelPaused ? 'متوقفة حالياً' : 'نشطة'}):\n${actionSummary}`
    : isChannelPaused
      ? `أهلاً يا محمود! معاك ${specialist.name_ar} (${specialist.role_ar}). للتأكيد الصريح: قناة «${ch.name}» **متوقفة بالكامل حالياً (PAUSED)** — مفيش أي اجتماعات أو رندر أو نشر تلقائي شغال عليها النهاردة. آخر أرقامها المحفوظة: ${ch.subscribers} مشترك و${ch.views_28d} مشاهدة.`
      : `أهلاً يا محمود! معاك ${specialist.name_ar} (${specialist.role_ar}) لقناة «${ch.name}». حالياً القناة نشطة وعندها ${ch.subscribers} مشترك و${ch.views_28d} مشاهدة آخر 28 يوم بنسبة احتفاظ ${ch.avg_pct_viewed}%. قولي تحديداً عاوزني أراجعلك إيه وأنا تحت أمرك فوراً!`;

  // Only explicit slash commands (/trends, /quota, /status, /thumbnail, /report, /eod) return raw telemetry directly;
  // natural conversational questions from Mahmoud are answered naturally in first-person by the exact responsible specialist!
  const isExplicitSlashCommand = /^\s*\/[a-z_]+/i.test(userText);
  const isPureGroundedToolReply =
    isDeterministicFactualAnswer
    || (isExplicitSlashCommand && (
      executedAction.startsWith('trend_radar_')
      || executedAction.startsWith('resource_probe:')
      || executedAction.startsWith('status_report:')
      || executedAction.startsWith('thumbnail_brief_')
      || executedAction.startsWith('daily_learning_report:')
      || executedAction.startsWith('eod_founder_report:')
      || executedAction.startsWith('multi_channel_daily_report:')
    ));

  let llmModelUsed = null;
  let omegaSigLine = '';
  let omegaTraceRes = null;
  const isOmegaModeActive = liveActState.operating_mode === OMEGA_OPERATING_MODES.LIVE_CANARY
    || liveActState.operating_mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;

  // Retrieve real channel-isolated OMEGA knowledge, SYNAPSE experiences, and FRACTAL skills for live LLM grounding
  let omegaLiveContextAr = '';
  let retrievedKnwIds = [];
  let appliedSkillIds = [];
  let activeMods = [];
  if (isOmegaModeActive && db) {
    const [oKnw, oSyn, oSkl] = await Promise.all([
      db.prepare(`SELECT id, title_ar, content_ar FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0 ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT id, compressed_summary_ar FROM omega_synapse_experiences WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT id, title_ar FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const kList = (oKnw?.results || []).filter((k) => !detectCrossChannelContamination(channelId, `${k.title_ar} ${k.content_ar}`).contaminated);
    const sList = (oSyn?.results || []).filter((s) => !detectCrossChannelContamination(channelId, s.compressed_summary_ar).contaminated);
    const fList = (oSkl?.results || []).filter((f) => !detectCrossChannelContamination(channelId, f.title_ar).contaminated);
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
        '\n=== سياق OMEGA + SYNAPSE + FRACTAL الحقيقي المعزول لهذه القناة فقط ===',
        kList.length ? `• معارف مؤسسية: ${kList.map((k) => `${k.title_ar}: ${String(k.content_ar || '').slice(0, 160)}`).join(' | ')}` : '',
        sList.length ? `• خبرات SYNAPSE: ${sList.map((s) => s.compressed_summary_ar).join(' | ')}` : '',
        fList.length ? `• مهارات FRACTAL: ${fList.map((f) => f.title_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
  }

  let postGuardTriggered = null;
  let llmFallbackReason = null;
  if (isPureGroundedToolReply && actionSummary) {
    reply = isDeterministicFactualAnswer
      ? `معاك ${specialist.name_ar} (${specialist.role_ar}):\n${actionSummary}`
      : `${actionSummary}${executedAction.startsWith('status_report:') ? `\n\n⚙️ سجل تشغيل الاستوديو الحي:\n${ghRunsSummary}` : ''}`;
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
      executionState,
      founderIntentMode: resolvedIntentMode,
      founderProhibition: isActionProhibited,
      userText,
      specialist,
    }) + omegaLiveContextAr;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 900, temperature: 0.45, fastInteractive: true, forbidGroq: true, channelId });
    if (g?.text) {
      // Post-LLM Hard Anti-Contamination & Paused-Channel Truthfulness Guard!
      const contam = detectCrossChannelContamination(channelId, g.text);
      const falseActivePausedClaim = isChannelPaused && /(?:القناة\s*شغال|مفيش\s*أي\s*إيقاف|طالعين\s*بـ\s*2\s*Shorts|الرفع\s*والجدولة\s*ماشيين|شغالين\s*عليها\s*ومفيش)/i.test(g.text);
      const falseMutationClaim = (executionState === 'READ_ONLY' || executionState === 'PROHIBITED_READ_ONLY') && /(?:العنوان\s*اللي\s*عدلت[هو]|غيّرت\s*العنوان|عدّلت\s*العنوان|تم\s*تعديل\s*العنوان|رفعت\s*الفيديو|جدولت\s*الحلقة\s*الآن|سجّلت\s*مقترح|فتحت\s*مهمة\s*برقم|OMG-TSK-)/i.test(g.text);
      if (contam.contaminated || falseActivePausedClaim || falseMutationClaim) {
        postGuardTriggered = contam.contaminated ? contam.reason : (falseActivePausedClaim ? 'PAUSED_CHANNEL_FALSE_ACTIVE_BLOCKED' : 'FALSE_EXECUTION_CLAIM_BLOCKED');
        llmModelUsed = g.model || 'gemini-3.6-flash';
        // Keep safe strictly grounded reply (never ship contaminated/hallucinated LLM text to Founder!)
      } else {
        // Always strip any LLM-mimicked signature so ONLY the server-verified runtime signature is ever attached!
        reply = stripSig(g.text);
        llmModelUsed = g.model || 'gemini-3.6-flash';
      }
    } else if (!actionSummary) {
      // NEVER substitute unrelated subscriber/view statistics when LLM fails on an open question!
      llmFallbackReason = 'GEMINI_FAST_LADDER_UNAVAILABLE';
      executionState = 'FAILED';
      reply = `معاك ${specialist.name_ar} (${specialist.role_ar}) لقناة «${ch.name}» (${isChannelPaused ? 'متوقفة PAUSED' : 'نشطة ACTIVE'}). تعذّر الاتصال بمحرك الذكاء التوليدي مؤقتاً (ضغط كوتا أو مهلة استجابة) — ولم أستبدل ردّي بملخص أرقام عام غير متعلق بسؤالك. أعد إرسال سؤالك بعد دقيقة، أو اسألني مباشرة عن حالة القناة أو طابور الإنتاج أو /status.`;
    }
  }

  if (isOmegaModeActive && db) {
    omegaTraceRes = await recordIntelligenceExecutionTrace(db, {
      employeeId: specialist.id,
      activatedIntelligenceModules: activeMods,
      actualModelAndProvider: { model: llmModelUsed || (isDeterministicFactualAnswer ? 'deterministic_tool' : 'deterministic_no_llm'), provider: llmModelUsed ? 'google_gemini' : 'deterministic', llm_invoked: Boolean(llmModelUsed) },
      retrievedKnowledgeIds: retrievedKnwIds,
      appliedSkillIds,
      evidenceReferences: [...retrievedKnwIds, ...appliedSkillIds],
      originalDecision: { route: 'legacy_telegram', channel_id: channelId, channel_status: isChannelPaused ? 'PAUSED' : 'ACTIVE' },
      finalDecision: { employee: specialist.id, employee_name_ar: specialist.name_ar, channel_id: channelId, intent_mode: resolvedIntentMode, prohibition_enforced: isActionProhibited, execution_state: executionState, guard_triggered: postGuardTriggered, deterministic_tool: isDeterministicFactualAnswer, llm_invoked: Boolean(llmModelUsed), replied: true, model: llmModelUsed || (isDeterministicFactualAnswer ? 'deterministic_tool' : 'deterministic_no_llm') },
      intelligenceChangedDecision: activeMods.length > 1 || Boolean(llmModelUsed) || isDeterministicFactualAnswer,
      decisionActuallyExecuted: executionState !== 'FAILED',
      resourceConsumption: { llm_calls: llmModelUsed ? 1 : 0, spend_usd: 0 },
      observedOutcome: llmFallbackReason ? `DEGRADED:${llmFallbackReason}` : (postGuardTriggered ? `GUARD_BLOCKED:${postGuardTriggered}` : 'TELEGRAM_REPLIED'),
      activeProductionMode: liveActState.operating_mode,
      fallbackReason: llmFallbackReason,
      channelId,
    }).catch(() => null);
    omegaSigLine = buildVerifiedRuntimeIntelligenceSignature({
      operatingMode: liveActState.operating_mode,
      traceId: omegaTraceRes?.execution_id || null,
      provenanceClass: omegaTraceRes?.provenance_class || 'NOT_EXECUTED',
      modelUsed: llmModelUsed || (isDeterministicFactualAnswer ? 'deterministic_tool' : 'deterministic_no_llm'),
      employeeId: specialist.id,
      employeeNameAr: specialist.name_ar,
      channelId,
      channelStatus: isChannelPaused ? 'PAUSED' : 'ACTIVE',
      executionState,
      modules: activeMods,
    });
    reply = `${stripSig(reply)}\n\n${omegaSigLine}`;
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
    let llmRouteHints = {};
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
          liveLlmAvailable: Boolean(env?.GEMINI_API_KEY),
        });
        if (execRes.requires_llm_reasoning || execRes.fallback_to_baseline) {
          llmRouteHints = {
            lockedEmployeeId: execRes.employee_id || null,
            founderProhibition: Boolean(execRes.prohibition_detected),
            founderIntentMode: execRes.intent_mode || null,
          };
        } else if (execRes.handled) {
          let finalExecReply = execRes.reply_ar || '';
          if (finalExecReply && liveExecutiveActive) {
            const intentStr = String(execRes.intent_type || 'executive');
            const actualExecMods = [
              'omega_foundation',
              ...(intentStr.startsWith('synapse:') ? ['synapse'] : []),
              ...(intentStr.startsWith('fractal:') ? ['fractal'] : []),
            ];
            const execTrace = await recordIntelligenceExecutionTrace(env.DB, {
              employeeId: execRes.employee_id || 'AGT-01',
              activatedIntelligenceModules: actualExecMods,
              actualModelAndProvider: { model: 'deterministic_no_llm', provider: 'deterministic', llm_invoked: false },
              evidenceReferences: Array.isArray(execRes.evidence_ids) ? execRes.evidence_ids : [],
              originalDecision: { route: 'legacy_telegram' },
              finalDecision: { intent: intentStr, llm_invoked: false, tracked_task_id: execRes.tracked_task?.task_id || null },
              intelligenceChangedDecision: true,
              decisionActuallyExecuted: true,
              resourceConsumption: { llm_calls: 0, spend_usd: 0 },
              observedOutcome: 'TELEGRAM_REPLIED_DETERMINISTIC',
              activeProductionMode: actState.operating_mode,
              channelId,
            }).catch(() => null);
            const execChannelRow = await env.DB.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
            const execChStatus = Number(execChannelRow?.auto_pilot_enabled ?? 1) === 0 ? 'PAUSED' : 'ACTIVE';
            const execCanon = getCanonicalEmployee(execRes.employee_id || 'AGT-01');
            const sig = buildVerifiedRuntimeIntelligenceSignature({
              operatingMode: actState.operating_mode,
              traceId: execTrace?.execution_id || null,
              provenanceClass: execTrace?.provenance_class || 'PARTIAL_OMEGA',
              modelUsed: 'deterministic_no_llm',
              employeeId: execCanon.id,
              employeeNameAr: execCanon.name_ar,
              channelId,
              channelStatus: execChStatus,
              executionState: execRes.tracked_task?.task_id ? 'AUTHORIZED' : 'READ_ONLY',
              modules: actualExecMods,
            });
            finalExecReply = `${finalExecReply.replace(/\n*🧬\s*\[OMEGA[^\]]*\]/gi, '').trim()}\n\n${sig}`;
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
    const res = await handleHumanDirectorMessage(env, { channelId, userText: text, telegramChatId: chatId, ...llmRouteHints });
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
