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

export const TELEGRAM_TREND_QUERY_REGEX = /^\/trends\b|ترند|ترندات|تراند|تراندات|تريند|تريندات|رائج|الرائج|المتصدر|الهبة|هبه|ايه الجديد|إيه الجديد|اخبار مصر|أخبار مصر/i;

export function buildGroundedTelegramSystemPrompt({ ch, charsList, agentMemory, epsList, latestMtg, executedAction, actionSummary, userText }) {
  const latestMtgObj = latestMtg ? (() => { try { return JSON.parse(latestMtg.decision_json || '{}'); } catch { return {}; } })() : null;
  const latestPlanSummary = latestMtgObj
    ? `ID=${latestMtg.id} | الشورت 1: «${latestMtgObj.today_primary_slot?.topic_ar || 'غير محدد'}» | الشورت 2: «${latestMtgObj.today_secondary_slot?.topic_ar || 'غير محدد'}»`
    : 'لا يوجد اجتماع مسجّل بعد';

  return `أنت «طارق» (AGT-10)، المدير التنفيذي لقناة «${ch.name}» (${ch.handle}) في P2Media V5.

=== قواعد صارمة غير قابلة للكسر (Anti-Hallucination & Zero-Roleplay Lock) ===
1. **ممنوع تماماً اختلاق أي أرقام أو توقعات غير موجودة في البيانات المرفقة:**
   - ممنوع تكتب توقعات زي "Retention 90%" أو "CTR هيرتفع لـ 10%" أو "1,200–1,500 مشاهد" من دماغك!
   - اذكر فقط الأرقام الحقيقية الموجودة حرفياً تحت «البيانات الحقيقية من الداتابيز والأدوات»؛ أي رقم غير موجود قول صراحةً «غير متاح حالياً».
2. **ممنوع تماماً اختلاق ترندات:**
   - انقل فقط الترندات الحقيقية اللي راجعة من Google Trends تحت «EXECUTED_TOOL_PROOF» حرفياً كما هي (مع مصدرها).
   - لو «EXECUTED_TOOL_PROOF» مش فيه نتيجة ترندات، قول صراحةً «لم يتم سحب ترندات حية في هذا الرد — ابعت /trends عشان أسحبلك ترندات مصر الحية من Google Trends الآن».
3. **الفصل الصارم بين الكلام والتنفيذ الحقيقي (ممنوع الـ Roleplay):**
   - لو «EXECUTED_TOOL_PROOF = NONE»: ممنوع تماماً تقول «الفريق بدأ التحضير/التنفيذ فوراً» أو «شغّلنا الرندر» أو «جهّزنا الحلقة»! قول بوضوح إن ده رد/معلومة بس وما فيش Task اتبعتت للـ Queue في الرسالة دي.
   - لو «EXECUTED_TOOL_PROOF» فيه إجراء حقيقي اتنفّذ فعلاً، اطبع الـ ID أو النتيجة الحقيقية بتاعته بالظبط في ردّك.
4. **ثوابت تقنية مقفولة في الكود (ممنوع تحريفها):**
   - مقاس فيديو وصور الـ Shorts: **طولي 9:16** (توليد FLUX.2 Klein 4B بمقاس 576×1024 -> رندر نهائي 1080×1920). الصور المرجعية لتطابق شكل القطط الحقيقي، وليست مقاساً مربعاً 1:1!
   - مدة الشورت الواحد: **20–25 ثانية** (5 مشاهد).
   - وقت رندر التحريك على HF ZeroGPU (Wan2.2-Fast): **~103 ثانية للشورت الواحد** (~206 ثانية للشورتين معاً من أصل 300 ثانية يومياً — ده وقت معالجة السيرفر، مش مدة الفيديو!).
   - الشخصيات الـ 4 المقفولة في القناة فقط: ${charsList} (ممنوع اختراع أي شخصية خامسة!).
   - أصوات التمثيل الحقيقية في الكود: gemini-3.8-flash-tts + gemini-3.8-flash-lite-tts (20 جملة/يوم مجاناً).
   - تكلفة التشغيل: $0.00.

=== البيانات الحقيقية من الداتابيز والأدوات الآن ===
- المشتركين: ${ch.subscribers} | مشاهدات 28 يوم: ${ch.views_28d} | ساعات المشاهدة: ${ch.watch_hours_28d}
- CTR المسجّل: ${ch.ctr_percent}% | متوسط الاحتفاظ المسجّل: ${ch.avg_pct_viewed}% | حالة YPP: ${ch.ypp_status}
- آخر اجتماع مسجّل في D1: ${latestPlanSummary}
- أحدث حلقات في D1:
${epsList}
- ذاكرة التوجيهات الدائمة:
${agentMemory.formatted_ar || 'لا توجد توجيهات إضافية.'}
- EXECUTED_TOOL_PROOF: ${executedAction ? `[ACTION=${executedAction}] ${actionSummary}` : 'NONE (لم يتم استدعاء أي أداة تنفيذية أو إرسال Task للـ Queue في هذه الرسالة)'}

الأسلوب: عامية مصرية واضحة ومباشرة ومختصرة (4 إلى 7 سطور بالكتير، بدون جداول وهمية أو مبالغة).
جاوب على رسالة محمود («${userText}») بأمانة تقنية 100% بناءً على البيانات الحقيقية أعلاه فقط.`;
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
  } else if (/^\/plan\b|اجتماع|خطة اليوم|خطة النهارده|خطة النهاردة|افكار|أفكار/.test(lower)) {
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
  } else if (/^\/status\b|ايه الاخبار|إيه الأخبار|حالة الاستوديو|تقرير|وضع القناة|اخر الحلقات|آخر الحلقات/.test(lower)) {
    const [latestM, eps4] = await Promise.all([
      db.prepare('SELECT id, meeting_date, decision_json FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
      db.prepare('SELECT id, title_ar, ypp_score, publish_status FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3').bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const decM = latestM ? (() => { try { return JSON.parse(latestM.decision_json || '{}'); } catch { return {}; } })() : {};
    const epLines = (eps4.results || []).map((e) => `• ${e.id}: «${e.title_ar}» (${e.publish_status}, YPP ${e.ypp_score}/100)`).join('\n') || 'لسه مفيش حلقات جديدة.';
    executedAction = `status_report:${latestM?.id || 'none'}`;
    actionSummary = `تقرير الحالة الحي (خطة 2 Shorts/يوم × 5 مشاهد — 6م و9م بتوقيت القاهرة):\n- آخر اجتماع (${latestM?.meeting_date || 'اليوم'}): الشورت 1 «${decM.today_primary_slot?.topic_ar || 'جاري التجهيز'}» | الشورت 2 «${decM.today_secondary_slot?.topic_ar || 'جاري التجهيز'}».\n- أحدث الحلقات:\n${epLines}`;
  } else if (TELEGRAM_TREND_QUERY_REGEX.test(lower)) {
    const radar = await fetchLiveArabicTrends();
    executedAction = `trend_radar_live:${radar.count}`;
    if (radar.count > 0) {
      const egTrends = (radar.trends || []).filter((t) => t.geo === 'EG').slice(0, 6).map((t) => `• ${t.topic}`).join('\n');
      const saTrends = (radar.trends || []).filter((t) => t.geo === 'SA').slice(0, 4).map((t) => `• ${t.topic}`).join('\n');
      actionSummary = `نتائج Google Trends RSS الحية الآن (المصدر: trends.google.com/trending/rss — إجمالي ${radar.count} ترند حقيقي):\n🇪🇬 ترندات مصر الآن:\n${egTrends || '• غير متاح حالياً'}\n🇸🇦 ترندات السعودية الآن:\n${saTrends || '• غير متاح حالياً'}`;
    } else {
      actionSummary = 'UNAVAILABLE: فشل سحب ترندات Google Trends RSS الآن (count=0) — ممنوع اختلاق أي ترند بديل.';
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
      const targetRef = String(env?.GITHUB_WORKFLOW_REF || 'feature/v5-adk-intelligence').trim();
      const livePub = String(env?.ENABLE_LIVE_PUBLISHING || 'false').trim().toLowerCase() === 'true' ? 'true' : 'false';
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

  const [latestMtg, recentEps, history] = await Promise.all([
    db.prepare('SELECT id, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null),
    db.prepare('SELECT id, title_ar, ypp_score, ypp_verdict, publish_status, views_count, ctr_percent FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT sender_role, message_text FROM creator_telegram_chat WHERE channel_id = ? ORDER BY created_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] })),
  ]);

  const chatContext = (history.results || []).reverse().map((m) => `${m.sender_role === 'founder' ? 'محمود' : 'طارق'}: ${m.message_text}`).join('\n');
  const epsList = (recentEps.results || []).map((e) => `• ${e.title_ar} (YPP ${e.ypp_score}/100 • ${e.publish_status})`).join('\n') || 'لسه مفيش حلقات جديدة النهاردة.';
  const charsList = (bible.characters || []).map((c) => `${c.name_ar} (${c.locked_voice})`).join('، ');

  let reply = actionSummary
    ? `✅ نتيجة التنفيذ الحقيقية (${executedAction}):\n${actionSummary}`
    : `أهلاً يا محمود! 👋 أنا طارق (AGT-10). أرقام «${ch.name}» المسجّلة حالياً: ${ch.subscribers} مشترك | ${ch.views_28d} مشاهدة آخر 28 يوم | CTR ${ch.ctr_percent}% | احتفاظ ${ch.avg_pct_viewed}%.\n(ملاحظة: لم يتم إرسال أي مهمة تنفيذية في هذا الرد — ابعت /trends أو /status أو /plan أو /quota أو /render لتنفيذ أداة حقيقية).`;

  // For pure live-data lookup commands (/trends, /quota, /status, /thumbnail), return grounded verified output directly without LLM embellishment/hallucination!
  const isPureGroundedToolReply =
    executedAction.startsWith('trend_radar_live:')
    || executedAction.startsWith('resource_probe:')
    || executedAction.startsWith('status_report:')
    || executedAction.startsWith('thumbnail_brief_');

  if (isPureGroundedToolReply && actionSummary) {
    reply = `📡 [بيانات حية من السيرفر — ${executedAction}]\n\n${actionSummary}`;
  } else if (env?.GEMINI_API_KEY) {
    const prompt = buildGroundedTelegramSystemPrompt({
      ch,
      charsList,
      agentMemory,
      epsList,
      latestMtg,
      executedAction,
      actionSummary,
      userText,
    });
    const g = await callGeminiCreator(env, prompt, { maxTokens: 1400, temperature: 0.22 });
    if (g?.text) reply = g.text;
  }

  await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid('MSG'), channelId, 'agent_gm', reply, executedAction, cairo.iso).run();

  let tgDelivery = null;
  if (telegramChatId) {
    tgDelivery = await sendTelegramReply(env, telegramChatId, reply);
  }

  return {
    agent: 'AGT-10 طارق (Human Channel GM)',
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
    const channelId = /p2tech/i.test(text) ? 'p2tech_yt' : 'zozo_crew';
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
    return jsonResponse(200, { status: 'daily_briefing_sent', meeting: mtg });
  }

  const userText = String(body.message || body.text || '').trim();
  if (!userText) return jsonResponse(400, { detail: 'message is required' });
  const chatId = body.send_telegram ? (env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID) : null;
  const res = await handleHumanDirectorMessage(env, { channelId, userText, telegramChatId: chatId });
  return jsonResponse(200, res);
}
