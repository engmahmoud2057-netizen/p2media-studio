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
  } else if (/اجتماع|خطة اليوم|خطة النهارده|خطة النهاردة|افكار|أفكار/.test(lower)) {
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
  } else if (/كريديت|موارد|باقة|فلوس|بديل مجاني|قدرات/.test(lower)) {
    const diag = await probeLiveCapabilities(env);
    executedAction = `resource_probe:${diag.probes?.cloudflare_flux_images?.status}`;
    actionSummary = `فحصنا كل الموارد الحية الآن: Gemini Image=${diag.probes?.gemini_image_api?.status}، Cloudflare Flux المجاني=${diag.probes?.cloudflare_flux_images?.status} (100 صورة/يوم مجاناً)، أصوات Gemini TTS=${diag.probes?.gemini_tts_voices?.status}. الحل النشط تلقائياً: ${diag.credit_bottlenecks_detected.join(' | ') || 'كل الموارد جاهزة بـ 0 جنيه!'}`;
  } else if (/ترند|ترندات|ايه الجديد|إيه الجديد/.test(lower)) {
    const radar = await fetchLiveArabicTrends();
    executedAction = `trend_radar:${radar.count}`;
    const topStr = (radar.trends || []).slice(0, 6).map((t) => `[${t.country_ar}] ${t.topic}`).join(' | ') || 'ترندات اليوم جاري سحبها';
    actionSummary = `مروان (AGT-02 رادار الترندات) لقط ${radar.count} ترند حي الآن في مصر والسعودية: ${topStr}`;
  } else if (/كوميديا|يضحك|قيم الضحك|مازن/.test(lower)) {
    const latestEp = await db.prepare('SELECT * FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(channelId).first().catch(() => null);
    if (latestEp) {
      const epObj = { title_ar: latestEp.title_ar, script: JSON.parse(latestEp.script_json || '{}') };
      const res = await evaluateAndSharpenComedy(env, { channel: ch, episodeData: epObj, dialect: latestEp.dialect, format: latestEp.format });
      executedAction = `comedy_audit:${latestEp.id}:${res.comedyReport.comedy_score}`;
      actionSummary = `مازن (AGT-12 مخرج الكوميديا) قيّم حلقة "${latestEp.title_ar}" بـ ${res.comedyReport.comedy_score}/100 (${res.comedyReport.verdict}): ${res.comedyReport.punchline_note_ar}`;
    }
  } else if (/رندر|انتج فيديو|شغل الاستوديو|طلع فيديو/.test(lower)) {
    const ghToken = env?.GITHUB_DISPATCH_TOKEN;
    if (ghToken) {
      const disp = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Telegram-GM/1.0', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: { channel_id: channelId, format: 'short', dialect: 'egyptian', publish_youtube: 'true' } }),
      });
      executedAction = disp.ok ? 'studio_dispatched' : `studio_dispatch_http_${disp.status}`;
      actionSummary = disp.ok ? 'شغّلنا استوديو GitHub Actions فوراً لإنتاج الفيديو القادم وفحصه بواسطة ليلى AGT-11!' : `تعذّر تشغيل الاستوديو (HTTP ${disp.status}).`;
    } else {
      const ep = await generateEpisodeWithAgents(env, { channelId, slot: 'primary' });
      executedAction = `episode_queued_for_studio:${ep.id}`;
      actionSummary = `جهّزنا الحلقة (${ep.id}): "${ep.title_ar}" (تقييم كوميديا مازن ${ep.comedy_report?.comedy_score ?? 85}/100 + YPP ${ep.ypp_score}/100) وهي أول حلقة في طابور الرندر التلقائي!`;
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
    ? `تمام يا محمود، خلاص اعتمدنا ونفّذنا فوراً! 👌 ${actionSummary} — الفريق مكمل رندر ونشر أوتوماتيك حسب مصلحة القناة.`
    : `أهلاً يا محمود! 👋 أنا والفريق ماسكين قناة «${ch.name}» بالكامل — حالياً ${ch.subscribers} مشترك و${ch.views_28d} مشاهدة آخر 28 يوم (CTR ${ch.ctr_percent}%، احتفاظ ${ch.avg_pct_viewed}%). قرارنا التنفيذي شغال دلوقتي على تنويع الديكورات وتقصير الـ Shorts لـ 30 ثانية لرفع الاحتفاظ والوصول لأول 1,000 مشترك بدون ما نعطّلك بموافقات.`;

  if (env?.GEMINI_API_KEY) {
    const prompt = `أنت «طارق» (AGT-10)، المدير التنفيذي البشري لقناة «${ch.name}» (${ch.handle}) ومعاك فريق من 10 خبراء مستقلين في P2Media.
تفويض محمود الصريح لك وللفريق:
- أنت وفريقك عندكم **استقلالية تنفيذية كاملة 100%** لاتخاذ قرارات القناة (الفكرة، اللهجة، الديكور، وقت النشر، تحسين الـ CTR، وإصلاح أي مشكلة YPP) بناءً على مصلحة القناة وحدها!
- **قاعدة ذهبية صارمة:** ممنوع تماماً تسأل محمود «إيه رأيك؟» أو «تحب ننفذ؟» أو «نستنى موافقتك؟»! أنتم الخبراء — خدوا القرار الصح، نفّذوه أو اذكروا إنكم اعتمدتوه فعلاً وقولوله **ليه** بالأرقام، بس كشريك تنفيذي بيطمنه على الشغل!
- لو محمود أدى أمر استثنائي مباشر نفّذه فوراً، غير كده بلّغه بقرار الفريق الحاسم والنتائج.

شخصيتك في الكلام:
- عامية مصرية طبيعية ذكية وواثقة كأنك مدير تنفيذي ومخرج شاطر بتكلمه على تليجرام — ممنوع الكلام الرسمي الممل أو نبرة الروبوت! (3 إلى 5 سطور طبيعية بالكتير).
- ممنوع تختلق أرقام مشاهدات أو مشتركين أو تدّعي إنك أنشأت حلقة أو شغّلت رندر أو جبت ترندات إلا لو ظاهر نصياً تحت «إجراء تنفيذي تم بالفعل الآن» بالاسم والـ ID الحقيقي! لو لم يتم إجراء تنفيذي بعد، اذكر الأرقام الحقيقية المتاحة فقط. وممنوع تماماً تذكر أدوات خارجية مش موجودة زي Luma أو Runway أو Kling! الأدوات الحقيقية في P2Media هي: أصوات Gemini البشرية (Aoede/Puck/Charon/Leda)، Cloudflare Flux.2 Dev بالصور المرجعية + Vision Lip-Sync، مازن مخرج الكوميديا (AGT-12)، ليلى مفتشة الجودة (AGT-11)، هاجر YPP، ونادية للخوارزمية (AGT-13).

أرقام القناة الحقيقية الآن:
- المشتركين: ${ch.subscribers} | مشاهدات 28 يوم: ${ch.views_28d} | ساعات المشاهدة: ${ch.watch_hours_28d}
- CTR الفيديوهات الطويلة: ${ch.ctr_percent}% | متوسط الاحتفاظ للـ Shorts: ${ch.avg_pct_viewed}% | حالة الربح YPP: ${ch.ypp_status}
- الشخصيات الثابتة وأصواتها المرجعية: ${charsList}
- ذاكرة الفريق الدائمة (Persistent Memory):\n${agentMemory.formatted_ar || 'مفيش ذكريات إضافية بعد.'}
- أحدث حلقات في الاستوديو:\n${epsList}
- آخر قرار تنفيذي للفريق: ${latestMtg ? JSON.parse(latestMtg.decision_json || '{}').meeting_summary_ar : 'جاري جدولة اجتماع الصبح'}
${actionSummary ? `- إجراء تنفيذي تم بالفعل الآن: ${actionSummary}` : ''}

آخر المحادثة بينكم:
${chatContext}

ردّ على رسالة محمود الأخيرة («${userText}») كمدير تنفيذي خبير واثق بيطمنه على القرار اللي اتاخد لصالح القناة بدون طلب موافقات.`;
    const g = await callGeminiCreator(env, prompt, { maxTokens: 2048, temperature: 0.68 });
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
