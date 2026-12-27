import {outbound as fetch} from './_studio-transport.js';
import { dashboardAuthorized } from './_dashboard-session.js';
import { inferenceDeadline, inferenceSignal } from './_omega-inference-window.js';
import {
  APPROVED_GEMINI_CASCADE,
  isApprovedProductionCognitiveModel,
  isCognitivePolicyEnforced,
  selectAdaptiveReasoningDepth,
} from './_omega-cognitive-policy.js';
// CreatorOS Core Engine — 10 Autonomous Channel Agents, Canonical Character Bible,
// Live YouTube Autocomplete SEO/Tags Researcher, Deterministic YPP Monetization Gatekeeper, & D1 Persistence.

export const CREATOR_OS_VERSION = '4.0.0-agt15-dynamic-director-voicetut';
// IMMUTABLE QUALITY GATES (Audit #14): NO employee (including AGT-01 CEO) may weaken these floors to pass a video!
export const IMMUTABLE_QUALITY_GATES = Object.freeze({
  min_qa_score: 80,
  min_identity_score: 0.72,
  max_frozen_sec: 0.55,
  physical_action_min_body_flow_px: 0.75,
  physical_action_min_body_area_ratio: 0.14,
  physical_action_min_fg_bg_ratio: 1.25,
  allow_agent_threshold_override: false,
});

export function assertImmutableQualityThresholds(proposed = {}) {
  if (proposed?.allow_agent_threshold_override === true) {
    throw new Error('QUALITY_LOCK_VIOLATION: allow_agent_threshold_override cannot be enabled by any agent.');
  }
  for (const [key, floor] of Object.entries(IMMUTABLE_QUALITY_GATES)) {
    if (key === 'allow_agent_threshold_override' || proposed?.[key] === undefined) continue;
    const val = Number(proposed[key]);
    if (key.startsWith('min_') && val < Number(floor)) {
      throw new Error(`QUALITY_LOCK_VIOLATION: cannot lower ${key} (${val} < immutable floor ${floor})`);
    }
    if (key.startsWith('max_') && val > Number(floor)) {
      throw new Error(`QUALITY_LOCK_VIOLATION: cannot relax ${key} (${val} > immutable ceiling ${floor})`);
    }
  }
  return true;
}
// Live-benchmarked Free-Tier hierarchy: Hydrogen wins immediately when available (0.4s fail-fast on 503),
// then gemini-3-flash-preview, then gemini-3.6-flash, then gemini-3.8-flash, gemini-3.7-flash, gemini-3.5-flash.
export const GEMINI_MODELS = [...APPROVED_GEMINI_CASCADE];
export const CREATIVE_WRITER_MODELS = [...APPROVED_GEMINI_CASCADE];
// Optional Paid-Tier flagship models (auto-prepended ONLY when env.GEMINI_PAID_TIER === 'true')
export const PAID_TIER_FLAGSHIP_MODELS = ['gemini-4-carbon', 'gemini-4-neon'];
// Verified live 2026 Groq Free-Tier models (1,000 RPD free — llama-3.3-70b-versatile first for stronger Arabic prose!)
export const GROQ_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b'];

export function getCairoSeasonContext(cairoDate = '') {
  const m = Number(String(cairoDate || '').split('-')[1] || (new Date().getUTCMonth() + 1));
  if (m === 12 || m === 1 || m === 2) {
    return {
      season: 'winter',
      season_ar: 'الشتاء في القاهرة',
      guidance_ar: 'نحن الآن في فصل الشتاء والبرد في القاهرة (بطاطين، سحلب/شاي ساخن، برد الفجر، دفاية) — ممنوع تماماً كتابة مواقف عن حر الصيف أو عطل التكييف البارد!',
    };
  }
  if (m >= 3 && m <= 5) {
    return {
      season: 'spring',
      season_ar: 'الربيع في القاهرة',
      guidance_ar: 'نحن الآن في فصل الربيع في القاهرة (جو معتدل، نزهات، رياح خماسين وتراب أحياناً) — التزموا بجو الربيع الواقعي.',
    };
  }
  if (m >= 6 && m <= 8) {
    return {
      season: 'summer',
      season_ar: 'الصيف في القاهرة',
      guidance_ar: 'نحن الآن في فصل الصيف والحر في القاهرة (مصيف، مروحة، تكييف، عصائر باردة) — ممنوع نكت البرد والبطاطين.',
    };
  }
  return {
    season: 'autumn',
    season_ar: 'الخريف في القاهرة',
    guidance_ar: 'نحن الآن في فصل الخريف في القاهرة (دخول مدارس، نسيم مسائي لطيف، ليالي الشقة) — التزموا بجو الخريف الواقعي.',
  };
}

// Explicit AI-sounding comedy clichés strictly banned by AGT-14 (خالد) & AGT-12 (مازن)
export const AI_COMEDY_CLICHE_BANLIST = [
  'يا عباقرة',
  'بالشبشب',
  'دراي فود سوتيه',
  'شربات أسود',
  'مبيد حشري',
  'بحر الظلمات',
  'طبلة بلدي',
  'مشاعري البلاستيك',
  'مومياوات مسطولة',
  'بيطلع في الروعة',
  'دوق وادعيلي يا شيف',
  'اشتركوا في القناة',
  'اكتبوا في الكومنتات',
  'قولولي في التعليقات',
  'لا تنسوا اللايك',
  'مايكروويف',
  'ميكروويف',
  'يوغا',
  'الضحك مضمون',
  'ضحك متواصل',
];

// Authentic Cairo sitcom gold examples (Few-Shot) showing real back-and-forth banter, interruptions, & character contrast
export const GOLD_CAIRO_SITCOM_EXAMPLES = `أمثلة ذهبية للحوار المصري القاهري الحقيقي (اكتب بنفس الروح دي بالظبط — ردود قصيرة سريعة رايحة جاية ومقاطعات وطبع كل شخصية باين في كلامها، وممنوع تنسخهم حرفياً!):

مثال 1 (فضيحة الأكل من ورا صاحب البيت — 6 ردود سريعة):
1 [بندق]: إنت بتفتح التلاجة تاني يا سمبو؟ طب أقسم بالله هبلّغ!
2 [سمبو]: يا عم ده أنا بطمن على الجبنة بس، فيها حاجة؟
3 [توتة]: بتطمن عليها جوه بطنك؟ يا لهوي على الشياكة!
4 [زوزو]: اسكتوا خالص… ده نزل يجيب عيش وراجع في الأسانسير!
5 [بندق]: أنا رايح أستخبى تحت السرير، متعرفونيش يا جماعة!
6 [سمبو]: طب خد طبق الجبنة معاك عشان لو متّ أموت شبعان!

مثال 2 (أوردر أونلاين من موبايل صاحب البيت — 6 ردود سريعة):
1 [زوزو]: مين اللي طلب تلاتة كيلو سلمون من موبايل صاحب البيت؟
2 [بندق]: لو راجل فيكم ينطق! أنا اللي هحقق في الموضوع ده!
3 [توتة]: يا روحي ما الكود وصل على إيدك وإنت نايم على الشاشة.
4 [بندق]: ده… ده كان بالغلط وأنا بمسحله النوتيفيكيشنز والله!
5 [سمبو]: طب الدليفري واقف على الباب وعايز ألفين جنيه كاش!
6 [زوزو]: قوله صاحب البيت مات… وهات الكيس بسرعة قبل ما يصحى!`;

// 3 Specialist Helper Agents per Core Task (15 Helpers + 13 Core Agents = 28 Coordinated Gemini 4 Hydrogen Experts!)
export const TASK_HELPER_PODS = {
  strategy_meeting: [
    { id: 'HLP-STRAT-1', name_ar: 'د. سيف', role_ar: 'محلل سيكولوجية الجمهور المصري (25-44 سنة)', focus_ar: 'يربط فكرة الحلقة بموقف واقعي يلمس حياة الكبار اليومية (شقة، مصاريف، أكل، شغل)', model: 'gemini-4-hydrogen' },
    { id: 'HLP-STRAT-2', name_ar: 'رنا', role_ar: 'خبيرة كسر التكرار والابتكار الإخراجي', focus_ar: 'تراجع آخر 10 عناوين و5 أساليب إخراج وتمنع أي تكرار وتقترح نقلة بصرية جريئة', model: 'gemini-4-hydrogen' },
    { id: 'HLP-STRAT-3', name_ar: 'طه', role_ar: 'مهندس توازن المشتركين وساعات المشاهدة (YPP)', focus_ar: 'يحدد هل اليوم يحتاج Short خاطف للمشتركين أم فيديو طويل بودكاست/ابتكار لـ 4,000 ساعة', model: 'gemini-4-hydrogen' },
  ],
  production_directing: [
    { id: 'HLP-PROD-1', name_ar: 'يمنى', role_ar: 'حارسة دستور الشخصيات وعالم «من ورا صاحب البيت»', focus_ar: 'تضمن ظهور سمبو المتختخ الجبان (أنا متختخ آه بس قلبي ضعيف)، توتة الشيك، بندق القوي→الضعيف، زوزو الشرسة→الحنينة', model: 'gemini-4-hydrogen' },
    { id: 'HLP-PROD-2', name_ar: 'زياد', role_ar: 'مهندس الهوك البصري (أول 1.8 ثانية) والكاميرا والـ HUD', focus_ar: 'يضبط أسلوب الإخراج الحر وحركة الكاميرا والـ HUD النظيف بدون مايك بودكاست غلط أو قص وش', model: 'gemini-4-hydrogen' },
    { id: 'HLP-PROD-3', name_ar: 'سارة', role_ar: 'مدققة النطق المصري الصوتي قبل gemini-3.8-flash-tts', focus_ar: 'تمنع الأخطاء الإملائية والشرط والكلمات الملتبسة عشان الموديل الصوتي ينطق عامية قاهرية صافية 100%', model: 'gemini-4-hydrogen' },
  ],
  comedy_sharpening: [
    { id: 'HLP-COM-1', name_ar: 'بلال', role_ar: 'كاتب إفيهات الشارع القاهري وسرعة الرد', focus_ar: 'يحوّل أي جملة عادية أو مملة لإفيه مصري خفيف الدم يضحّك فوراً', model: 'gemini-4-hydrogen' },
    { id: 'HLP-COM-2', name_ar: 'مي', role_ar: 'مراجعة ذروة المشهد التالت وقفلة الـ Loop', focus_ar: 'تضمن إن المشهد 3 فيه المفاجأة والمشهد 4 يقفل بـ Loop يخلي المشاهد يعيد الفيديو ويبعته لصاحبه', model: 'gemini-4-hydrogen' },
    { id: 'HLP-COM-3', name_ar: 'حسام', role_ar: 'مراقب الكوميديا النظيفة (YPP Ad-Friendly)', focus_ar: 'يمنع أي شتايم أو كلمات أطفال أو بادئات متحدثين مع الحفاظ على السخرية الذكية للكبار', model: 'gemini-4-hydrogen' },
  ],
  seo_packaging: [
    { id: 'HLP-SEO-1', name_ar: 'داليا', role_ar: 'محللة نية البحث المصري في يوتيوب', focus_ar: 'تدمج اقتراحات بحث يوتيوب مصر الحية مع كلمات قصة الحلقة الفعلية', model: 'gemini-4-hydrogen' },
    { id: 'HLP-SEO-2', name_ar: 'عمر', role_ar: 'مهندس أول سطرين في الـ Description والـ CTR', focus_ar: 'يضمن إن الوصف والعنوان بالعامية المصرية الجذابة بدون أي صيغة فصحى إخبارية مملة', model: 'gemini-4-hydrogen' },
    { id: 'HLP-SEO-3', name_ar: 'نيرة', role_ar: 'منقية الهاشتاجات المتخصصة لكل منصة', focus_ar: 'تختار 3-4 هاشتاجات مركزة ليوتيوب و4-6 لتيك توك خاصة بالحلقة وتمنع #اكسبلور الوهمي', model: 'gemini-4-hydrogen' },
  ],
  qa_remediation: [
    { id: 'HLP-QA-1', name_ar: 'شريف', role_ar: 'مفتش النطق المصري وصوت gemini-3.8-flash-tts', focus_ar: 'يرصد أي كلمة مكسورة أو نطق فصحى غريب ويرفض أي صوت آلي فوراً', model: 'gemini-4-hydrogen' },
    { id: 'HLP-QA-2', name_ar: 'ندى', role_ar: 'مفتشة الشفايف والعيون والكادر', focus_ar: 'ترفض أي بورتريه متكلم بفم مقفول وثابت أو تداخل شريط مع الوش', model: 'gemini-4-hydrogen' },
    { id: 'HLP-QA-3', name_ar: 'أسر', role_ar: 'مخرج خطة الإنقاذ السريع (Attempt #2)', focus_ar: 'يقترح تعديل إخراجي حر فوري بدون قوالب ثابتة لرفع الجودة فوق 85/100', model: 'gemini-4-hydrogen' },
  ],
};

export function formatHelperPodBrief(taskKey) {
  const pod = TASK_HELPER_PODS[taskKey] || [];
  if (!pod.length) return '';
  return `فريق الـ 3 إيجنتس المساعدين المتخصصين لهذه المهمة (كلهم بعقل gemini-4-hydrogen لإخراج أعلى جودة ممكنة):\n` +
    pod.map((h, i) => `${i + 1}) ${h.name_ar} [${h.id} — ${h.role_ar}]: ${h.focus_ar}`).join('\n');
}

export const CREATOR_AGENTS_10 = [
  { id: 'AGT-01', name_ar: 'كريم', role_ar: 'المدير التنفيذي للقنوات (Channel CEO)', role_en: 'Channel CEO & Showrunner', focus: 'Daily meetings, Character Bible lock, growth priorities' },
  { id: 'AGT-02', name_ar: 'مروان', role_ar: 'رادار الفيديوهات الفيروسية (Outlier Radar)', role_en: 'Outlier & Trend Radar', focus: 'Finds 5x-20x breakout viral concepts in niche' },
  { id: 'AGT-03', name_ar: 'سلمى', role_ar: 'عالمة الإحصائيات والاحتفاظ (Retention Analyst)', role_en: 'Analytics & CTR Scientist', focus: 'YouTube Analytics CTR, AVP, drop-off & 24h CTR rescue' },
  { id: 'AGT-04', name_ar: 'نور', role_ar: 'كاتبة سكريبتات المليون والهوك (Viral Scriptwriter)', role_en: 'Comedy Script & Hook Writer', focus: '20-32s High-Retention Shorts (Hook->Twist->Loop) & Long-Form' },
  { id: 'AGT-05', name_ar: 'يارا', role_ar: 'المخرجة البصرية (Gemini Vision Director)', role_en: 'Character Visual & Vision Director', focus: 'Canonical appearance lock + Gemini Vision 6-frame casting + Safe Zone' },
  { id: 'AGT-06', name_ar: 'فارس', role_ar: 'مخرج الدبلجة والأصوات (Multi-Voice Director)', role_en: 'Multi-Character Dubbing & SFX', focus: 'Locked Gemini Studio Human Voices per character + SFX + Arabic CC' },
  { id: 'AGT-07', name_ar: 'هاجر', role_ar: 'حارسة الأرباح والسياسات (YPP Gatekeeper)', role_en: 'YPP Monetization & CTR Gatekeeper', focus: 'Pre-upload 100-pt Monetization Audit (Originality, COPPA, Copyright, Ad-Friendly)' },
  { id: 'AGT-08', name_ar: 'آدم', role_ar: 'باحث التاجات والهاشتاجات (Live SEO Researcher)', role_en: 'Viral SEO, Tags & Hashtags Researcher', focus: 'Live YouTube Suggest + competitor tags per platform (YT/TikTok/Reels)' },
  { id: 'AGT-09', name_ar: 'جنى', role_ar: 'مديرة النشر والمجتمع (Auto-Publisher)', role_en: 'Multi-Platform Publisher & Community', focus: 'YouTube Data API v3, TikTok API v2, FB Reels + Pinned Character Comment' },
  { id: 'AGT-10', name_ar: 'طارق', role_ar: 'مدير القناة الشخصي على تليجرام (Human GM)', role_en: 'Human Telegram Channel Director', focus: 'Natural human Egyptian conversation, 09:00 plan, 21:00 stats & instant commands' },
  { id: 'AGT-11', name_ar: 'ليلى', role_ar: 'مفتشة الجودة البصرية وحركة الشفايف (Video & Lip-Sync QA)', role_en: 'Multimodal Video, Lip-Sync & Audio QA Gatekeeper', focus: 'Inspects rendered MP4 frames & audio before export/upload: lip-sync position, realism, blinks, voice sync & Safe Zone; blocks upload on FAIL' },
  { id: 'AGT-12', name_ar: 'مازن', role_ar: 'مخرج الكوميديا وتقييم الضحك (Comedy & Punchline Critic)', role_en: 'Comedy Director & Laugh-Factor Evaluator', focus: 'Scores every idea & script 0-100 on genuine Cairo Egyptian humor, banter & twist sharpness; rewrites flat jokes automatically before TTS' },
  { id: 'AGT-13', name_ar: 'نادية', role_ar: 'مسؤولة الهوية والخوارزمية والجمهور (Algorithm & Audience Strategist)', role_en: 'Audience Identity, Dialect Cohesion & Algorithm Strategist', focus: 'Protects channel algorithm clustering (blocks harmful dialect/niche splits below 1,000 subs using real geo/AVP/CTR data)' },
  { id: 'AGT-14', name_ar: 'خالد', role_ar: 'ناقد الضحك والشارع المصري وكاشف كلام الـ AI (Hostile Comedy Critic)', role_en: 'Hostile Egyptian Street Comedy Critic & AI-Cliché Killer', focus: 'Independently roasts competing drafts, enforces the Character Swap Test, bans robotic AI clichés, and rejects unfunny scripts before Mazen final polish' },
  { id: 'AGT-15', name_ar: 'مالك', role_ar: 'المخرج السينمائي ومصمم الأماكن واللقطات والتحريك (Dynamic Scene & Animation Director)', role_en: 'Autonomous Dynamic Location, Storyboard & Animation Director', focus: 'Reads every episode script and dynamically directs custom story locations (zero hardcoded sets), new character-in-scene image prompts, locked podcast studio continuity, expressions, gaze, framing & light fast animation' },
  { id: 'AGT-16', name_ar: 'يوسف', role_ar: 'أخصائي علم النفس السلوكي وعلم الاجتماع (Behavioral Psychology & Sociology Specialist)', role_en: 'Behavioral Psychology & Sociology Specialist', focus: 'Arabic/Egyptian audience psychology, social dynamics, emotional hooks, retention & CTR psychology, comment pain-point extraction, and SYNAPSE v2 hook_archetype/social_tension tagging (strictly rejecting clickbait lies and enforcing POLICY_RELIGIOUS_MODESTY_GUARD and sacred Quran rules)', routing_tier: 'deepseek_first' },
];

export const CANONICAL_AGENT_BY_ID = Object.freeze(
  Object.fromEntries(CREATOR_AGENTS_10.map((a) => [a.id, Object.freeze({ ...a })]))
);

/**
 * Single Source of Truth for canonical employee identity (AGT-01..AGT-16).
 * Guarantees employee IDs and Arabic names ALWAYS agree (Salma=AGT-03, Nour=AGT-04, Jana=AGT-09).
 */
export function getCanonicalEmployee(idOrName = 'AGT-10') {
  const key = String(idOrName || '').trim();
  if (CANONICAL_AGENT_BY_ID[key]) return CANONICAL_AGENT_BY_ID[key];
  const byName = CREATOR_AGENTS_10.find((a) => a.name_ar === key);
  return byName ? CANONICAL_AGENT_BY_ID[byName.id] : CANONICAL_AGENT_BY_ID['AGT-10'];
}

/**
 * Strong conversational address: an exact roster ID or a direct Arabic vocative.
 * Incidental words such as "نور" in a lighting brief are not strong selectors.
 */
export function getExplicitlyAddressedEmployeeIds(text = '') {
  const value = String(text ?? '').normalize('NFKC').replace(/[\u064B-\u065F\u0670]/gu, '')
    .replace(/[أإآ]/gu, 'ا').replace(/ى/gu, 'ي').replace(/ة/gu, 'ه');
  const hits = [];
  for (const match of value.matchAll(/(?<![\p{L}\p{N}_])AGT-(?:0[1-9]|1[0-6])(?![\p{L}\p{N}_])/giu)) {
    hits.push([match.index, match[0].toUpperCase()]);
  }
  const names = new Map(CREATOR_AGENTS_10.map(agent => [
    agent.name_ar.replace(/[أإآ]/gu, 'ا').replace(/ى/gu, 'ي').replace(/ة/gu, 'ه'), agent.id,
  ]));
  for (const match of value.matchAll(/(?<![\p{L}\p{N}_])(?:و)?يا\s*([\p{Script=Arabic}]+)(?![\p{L}\p{N}_])/gu)) {
    const id = names.get(match[1]);
    if (id) hits.push([match.index, id]);
  }
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map(hit => hit[1]))];
}

export function assertCanonicalEmployeeIdentity(employeeId, employeeNameAr = '') {
  const canon = CANONICAL_AGENT_BY_ID[String(employeeId || '').trim()];
  if (!canon) {
    return { ok: false, code: 'UNKNOWN_EMPLOYEE_ID', canonical: null };
  }
  const cleanName = String(employeeNameAr || '').trim();
  if (cleanName && cleanName !== canon.name_ar) {
    return {
      ok: false,
      code: 'EMPLOYEE_IDENTITY_MISMATCH',
      expected_id: canon.id,
      expected_name_ar: canon.name_ar,
      got_name_ar: cleanName,
      canonical: canon,
    };
  }
  return { ok: true, canonical: canon };
}

/**
 * Hard Deterministic Cross-Channel Contamination Detector (P0 Isolation Guard).
 * - Non-Zozo channels (e.g. tamanina_space, p2tech_yt) MUST NEVER receive Zozo cat characters/comedy assets.
 * - Zozo (zozo_crew) MUST NEVER receive Tamanina religious/Quran constitution instructions as its own context.
 */
// Boundary-aware Zozo marker guard: catches standalone cat names (زوزو، سمبو، توتة، توتا، بندق/وبندق)
// while NEVER false-positiving on normal Egyptian Arabic words like "بندقّ عليه" (we knock on the door) or "بندقية" / "توتال".
const ZOZO_EXCLUSIVE_MARKERS_RE = /(?:(?<![\u0621-\u064A])(?:و)?(?:زوزو|سمبو|توتة|توتا)(?![\u0621-\u064A])|(?<![\u0621-\u064A])(?:و)?بندق(?!\u0651|[\u0621-\u064A]|\s+(?:عليه|عليها|عليهم|على|علي|الباب|ابواب|أبواب|جرس|باب))|عائلة\s*زوزو|وجه\s*القطة|حوار\s*القطط|قطط\s*ناطقة|شقة\s*زوزو|zozo_crew|@zozoandcrew)/giu;
const TAMANINA_EXCLUSIVE_MARKERS_RE = /(?:مساحة\s*طم[أا]نين[ةه]|tamanina_space|@tamen94|صفر\s*رسوم\s*ذوات\s*أرواح|تلاوة\s*قارئ\s*بشري|api\.alquran\.cloud|النص\s*العثماني\s*الموث)/i;

export function detectCrossChannelContamination(channelId = '', text = '') {
  const cid = String(channelId || '').trim().toLowerCase();
  const body = String(text || '');
  if (!cid || !body) return { contaminated: false, channel_id: cid, foreign_channel: null, matched_markers: [] };

  if (cid !== 'zozo_crew') {
    const m = body.match(new RegExp(ZOZO_EXCLUSIVE_MARKERS_RE.source, 'giu')) || [];
    if (m.length > 0) {
      return {
        contaminated: true,
        channel_id: cid,
        foreign_channel: 'zozo_crew',
        matched_markers: [...new Set(m.map((x) => x.trim()))],
        reason: `ZOZO_CONTAMINATION_IN_${cid.toUpperCase()}`,
      };
    }
  }
  if (cid === 'zozo_crew') {
    const m = body.match(new RegExp(TAMANINA_EXCLUSIVE_MARKERS_RE.source, 'gi')) || [];
    if (m.length > 0) {
      return {
        contaminated: true,
        channel_id: cid,
        foreign_channel: 'tamanina_space',
        matched_markers: [...new Set(m.map((x) => x.trim()))],
        reason: 'TAMANINA_CONTAMINATION_IN_ZOZO_CREW',
      };
    }
  }
  return { contaminated: false, channel_id: cid, foreign_channel: null, matched_markers: [] };
}

// Canonical, immutable character references derived from live @ZozoAndCrew visual audit!
export const ZOZO_CANONICAL_CHARACTER_BIBLE = {
  channel_slug: 'zozo_crew',
  reference_locked: true,
  voice_locked: true,
  visual_locked: true,
  family_reference_url: '/characters/family_group.jpg',
  master_style_ar: 'كوميديا ودبلجة قطط ناطقة بشخصيات عائلية ثابتة عايشين مع صاحب البيت وبيعملوا كل المقالب والكوارث والبودكاست ده من وراه (مناسب للكبار 25-44 سنة، غير مخصص للأطفال Made for Kids، إيقاع سريع وحوار مصري كوميدي ذكي 100%).',
  world_premise_ar: 'القطط الأربعة (زوزو، سمبو، بندق، توتة) عايشين مع صاحب البيت في نفس الشقة — وكل الكوارث والبودكاست والتحقيقات والمقالب دي بيعملوها من وراه (وهو نايم أو بره الشقة أو مش واخد باله) وأول ما يسمعوا صوته بيعملوا نفسهم قطط بريئة!',
  master_visual_rule_en: 'Consistent recurring cat characters strictly matching their extracted canonical portraits from @ZozoAndCrew (Calico Zozo, Chubby Black Sambo, Orange-White Bondoq, Chic Seal-Point Siamese Tota), warm cozy home/kitchen/podcast lighting, Safe Zone Arabic captions, zero watermarks.',
  characters: [
    {
      id: 'zozo',
      name_ar: 'زوزو',
      name_en: 'Zozo',
      role_ar: 'قطة كاليكو بتتعصب بسرعة وشرسة وعصبية، بس جواها دلع وحنية وبتحاول دايماً تداري حنيتها بالعصبية والزعيق',
      locked_appearance_en: 'Calico tricolor shorthair cat with black patch over left eye/ear, orange tabby right cheek, white muzzle and chest, yellow-green eyes — exact canonical fierce-yet-soft queen from @ZozoAndCrew',
      pixabay_search_hint: 'calico cat face home cozy',
      locked_voice: 'Aoede',
      voice_direction_ar: 'صوت أنثوي مصري حاد وسريع العصبية وشرس ظاهرياً، لكن بتبان فيه لحظات دلع وحنية بتحاول تداريها بسرعة.',
      catchphrase_ar: 'إنتوا هتعصبوني ليه؟! (وبعدين بصوت واطي حنين: بس بردو كلتوا ولا لأ؟)',
      reference_image_url: '/characters/zozo.jpg',
    },
    {
      id: 'sambo',
      name_ar: 'سمبو',
      name_en: 'Sambo',
      role_ar: 'شخصية جبانة بس تخين ومتختخ على الفاضي — بيخاف من أقل حاجة ولزمته الثابتة دايماً: «أنا متختخ آه بس قلبي ضعيف»',
      locked_appearance_en: 'Chubby chunky solid jet-black shorthair cat with wide scared bright yellow-green eyes — exact canonical chubby-coward Sambo from @ZozoAndCrew',
      pixabay_search_hint: 'chubby black cat funny wide eyes home',
      locked_voice: 'Puck',
      voice_direction_ar: 'صوت مصري شبابي مهزوز وجبان ومرعوب رغم حجمه المتختخ — بيقول لزمته الشهيرة بعفوية مضحكة.',
      catchphrase_ar: 'أنا متختخ آه… بس قلبي ضعيف!',
      reference_image_url: '/characters/sambo.jpg',
    },
    {
      id: 'bondoq',
      name_ar: 'بندق',
      name_en: 'Bondoq',
      role_ar: 'عامل شخصيته قوية وجامد ومسيطر، بس قدام أي موقف صعب أو ضعيف بيقلب فجأة لشخصية ضعيفة ومضحكة جداً',
      locked_appearance_en: 'Ginger-orange and white bicolor tabby cat with white blaze on nose, white chest, warm orange striped ears, amber-green eyes — exact canonical tough-then-weak Bondoq from @ZozoAndCrew',
      pixabay_search_hint: 'orange white tabby cat home',
      locked_voice: 'Charon',
      voice_direction_ar: 'صوت ذكوري مصري يبدأ عميق وعامل فيها جامد وزعيم، وفجأة ينكسر ويقلب صوت ضعيف وكيوت ومضحك وقت الجد.',
      catchphrase_ar: 'أنا قد أي حاجة يا ابني… (فجأة بصوت واطي): بس الحقيني يا زوزو والنبي!',
      reference_image_url: '/characters/bondoq.jpg',
    },
    {
      id: 'tota',
      name_ar: 'توتة',
      name_en: 'Tota',
      role_ar: 'القطة السيامي الشيك الديفا الراقية بتاعة البرستيج والأناقة والذوق العالي وبتعلّق بشياكة وسخرية ناعمة على فوضى البيت',
      locked_appearance_en: 'Elegant chic seal-point Siamese cat with cream-beige coat, dark chocolate-brown face mask and ears, piercing icy blue eyes — exact canonical stylish diva Tota from @ZozoAndCrew',
      pixabay_search_hint: 'siamese cat blue eyes elegant home',
      locked_voice: 'Leda',
      voice_direction_ar: 'صوت بنت مصري شيك وراقي ودلوع بنبرة ديفا مستغربة من همجية الباقيين.',
      catchphrase_ar: 'إيه البيئة دي يا جماعة؟! برستيجي مش مستحمل!',
      reference_image_url: '/characters/tota.jpg',
    },
  ],
};

export const P2TECH_YT_CHARACTER_BIBLE = {
  channel_slug: 'p2tech_yt',
  reference_locked: true,
  voice_locked: true,
  visual_locked: true,
  master_style_ar: 'محتوى B2B مصري عملي لأصحاب المتاجر والمشاريع عن الأتمتة والذكاء الاصطناعي وزيادة المبيعات بدون تعقيد.',
  master_visual_rule_en: 'Apple/Stripe minimal modern retail, fashion boutique, smartphone commerce, clean office editorial 4K cinematography.',
  characters: [
    {
      id: 'host_maya',
      name_ar: 'مقدمة P2Tech',
      name_en: 'P2Tech Host',
      role_ar: 'مقدمة شروحات ذكية وعملية لأصحاب المشاريع في مصر',
      locked_appearance_en: 'Modern Egyptian e-commerce studio & retail business scenes',
      pixabay_search_hint: 'modern business smartphone retail store',
      locked_voice: 'Aoede',
      voice_direction_ar: 'صوت مصري طبيعي دافئ واحترافي وسريع الإيقاع.',
      catchphrase_ar: 'العميل في مصر مبيستناش للصبح.',
      reference_image_url: '',
    },
  ],
};

export const TAMANINA_CHANNEL_BIBLE = {
  channel_slug: 'tamanina_space',
  world_premise_ar: 'مساحة طمأنينة: قناة إيمانية وإنسانية بالعامية المصرية الدافئة في ضوء القرآن والقيم الراقية — الهوية بوصلة للوقار والصدق وليست قفصاً؛ للفريق حرية كاملة في التفكير خارج الصندوق وابتكار أفكار وزوايا وقصص غير تقليدية (نفسية، حياتية، تاريخية، علمية، مفارقات وتجارب واقعية) ما دامت محترمة وهادفة وملتزمة بالضوابط الشرعية.',
  visual_dna: '100% creative freedom for AGT-15 & AGT-05 across Open Multi-Mode Cinema Lab (4K Stock, FLUX AI scenes, Kinetic Arabic Typography/Canvas, or Hybrid). Enforce POLICY_RELIGIOUS_MODESTY_GUARD (normal respectful scenes including men, silhouettes, birds, animals, and nature allowed; block ONLY immodest imagery or uncovered women/hair), zero music, zero TTS for Quran, zero GPU required.',
  religious_policy: {
    verified_quran_api_only: true,
    quran_tts_forbidden: true,
    verified_reciters: ['ar.alafasy', 'ar.husary', 'ar.minshawi'],
    music_allowed: false,
    illustrations_allowed: false,
    modesty_policy: 'POLICY_RELIGIOUS_MODESTY_GUARD',
    specialist_review_on_disputed_fiqh: true,
  },
  production_engine: 'engine_c_motion_board',
  requires_gpu: false,
  characters: [
    {
      id: 'tamanina_narrator',
      name_ar: 'الراوي الهادئ',
      role_ar: 'صوت مصري دافئ وهادئ يطرح السؤال الإنساني ويتدبّر معنى الآية بصدق وبدون تكلف',
      locked_voice: 'Charon',
      locked_appearance_en: 'Open cinematic visuals, serene nature/architecture, silhouettes, and warm kinetic Arabic typography under POLICY_RELIGIOUS_MODESTY_GUARD (block only immodest attire or uncovered women)',
      catchphrase_ar: 'خذ نفس هادي واسمع الآية دي بقلبك',
    },
    {
      id: 'quran_reciter',
      name_ar: 'القارئ المعتمد',
      role_ar: 'تلاوة قرآنية بشرية موثّقة فقط (مشاري العفاسي / الحصري / المنشاوي — ممنوع TTS للقرآن نهائياً)',
      locked_voice: 'VERIFIED_HUMAN_RECITER_ONLY',
      locked_appearance_en: 'Gold Uthmani Quranic verse calligraphy centered on deep midnight-emerald geometric pattern',
      catchphrase_ar: '',
    },
  ],
};

export const DEFAULT_CHANNELS = [
  {
    id: 'zozo_crew',
    name: 'عائلة زوزو',
    handle: '@ZozoAndCrew',
    youtube_channel_id: 'UCVoin1SjeWKxNMf4RGuq7PA',
    tiktok_handle: '@zozoandcrew',
    niche_ar: 'كوميديا ودبلجة قطط ناطقة بشخصيات ثابتة (عامية مصرية كوميدية يفهمها كل العرب)',
    default_dialect: 'egyptian',
    audience_mode: 'NOT_MADE_FOR_KIDS',
    country_code: 'EG',
    subscribers: 16,
    views_28d: 2400,
    watch_hours_28d: 12.0,
    ctr_percent: 2.3,
    avg_pct_viewed: 47.0,
    ypp_status: 'active_tracking_egypt_to_1000',
    auto_pilot_enabled: 0,
    character_bible: ZOZO_CANONICAL_CHARACTER_BIBLE,
  },
  {
    id: 'tamanina_space',
    name: 'مساحة طمأنينة',
    handle: '@mahram69',
    youtube_channel_id: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
    tiktok_handle: '',
    niche_ar: 'خواطر إيمانية وأفكار إنسانية مبتكرة خارج الصندوق بالمصري في ضوء القرآن والقيم والحياة الواقعية (إبداع بصري وحرية فكرية كاملة بدون GPU)',
    default_dialect: 'egyptian',
    audience_mode: 'NOT_MADE_FOR_KIDS',
    country_code: 'EG',
    subscribers: 0,
    views_28d: 0,
    watch_hours_28d: 0.0,
    ctr_percent: 0.0,
    avg_pct_viewed: 0.0,
    ypp_status: 'growing_to_1000',
    auto_pilot_enabled: 1,
    character_bible: TAMANINA_CHANNEL_BIBLE,
  },
  {
    id: 'p2tech_yt',
    name: 'P2TECH',
    handle: '@P2TECH',
    youtube_channel_id: 'PENDING_BIND_P2TECH',
    tiktok_handle: '@p2tech_eg',
    niche_ar: 'ذكاء اصطناعي وأتمتة مبيعات للمتاجر والمشاريع في مصر',
    default_dialect: 'egyptian',
    audience_mode: 'NOT_MADE_FOR_KIDS',
    country_code: 'EG',
    subscribers: 4,
    views_28d: 120,
    watch_hours_28d: 1.0,
    ctr_percent: 4.0,
    avg_pct_viewed: 58.0,
    ypp_status: 'growing_to_1000',
    auto_pilot_enabled: 0,
    character_bible: P2TECH_YT_CHARACTER_BIBLE,
  },
];

export function cairoNow(nowDate = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    timeZoneName: 'shortOffset',
    hourCycle: 'h23',
  }).formatToParts(nowDate);
  const m = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const rawTz = String(m.timeZoneName || 'GMT+2');
  const offMatch = rawTz.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/i);
  const offset = offMatch
    ? `${offMatch[1]}${String(offMatch[2]).padStart(2, '0')}:${String(offMatch[3] || '00').padStart(2, '0')}`
    : '+02:00';
  const isoLocal = `${m.year}-${m.month}-${m.day}T${m.hour}:${m.minute}:${m.second}`;
  const utcSlotKey = nowDate.toISOString().slice(0, 16) + 'Z';
  return {
    date: `${m.year}-${m.month}-${m.day}`,
    hhmm: `${m.hour}:${m.minute}`,
    hour: Number(m.hour),
    minute: Number(m.minute),
    iso: isoLocal,
    offset,
    iso_with_offset: `${isoLocal}${offset}`,
    utc_slot_key: utcSlotKey,
  };
}

export function uid(prefix) {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return `${prefix}-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function jsonResponse(status, body) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const enc = new TextEncoder();
export async function constantTimeEq(a, b) {
  if (!a || !b || String(a).length > 512) return false;
  const [ha, hb] = await Promise.all([String(a), String(b)].map(async (v) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(v)))));
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

export async function isAuthorizedRequest(request, env) {
  const fHdr = request.headers.get('x-creator-token') || request.headers.get('x-founder-token') || '';
  if (env?.CREATOR_AUTH_TOKEN && await constantTimeEq(fHdr, env.CREATOR_AUTH_TOKEN)) return true;
  if (env?.FOUNDER_AUTH_TOKEN && await constantTimeEq(fHdr, env.FOUNDER_AUTH_TOKEN)) return true;
  const auth = request.headers.get('authorization') || '';
  if (env?.STUDIO_BRIDGE_KEY && await constantTimeEq(auth, `Bearer ${env.STUDIO_BRIDGE_KEY}`)) return true;
  if (request.headers.get('x-p2media-dashboard')) return dashboardAuthorized(request, env);
  // Open local preview mode ONLY when no auth secret is set at all (dev sandbox)
  if (!env?.CREATOR_AUTH_TOKEN && !env?.FOUNDER_AUTH_TOKEN && !env?.STUDIO_BRIDGE_KEY) return true;
  return false;
}

/**
 * Strict Fail-Closed Founder Auth (NEVER fails open even if env secrets are unset!).
 * Mandatory for credential management, Channel Factory, and multi-channel control endpoints.
 */
export async function isStrictFounderAuthorized(request, env) {
  const hasAnySecret = Boolean(env?.CREATOR_AUTH_TOKEN || env?.FOUNDER_AUTH_TOKEN || env?.STUDIO_BRIDGE_KEY);
  if (!hasAnySecret) return false;
  return isAuthorizedRequest(request, env);
}

const _ensuredCreatorDbs = new WeakSet();
export async function ensureCreatorTables(db) {
  if (!db) return;
  if (_ensuredCreatorDbs.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      role_ar TEXT NOT NULL,
      role_en TEXT NOT NULL,
      focus TEXT NOT NULL,
      routing_tier TEXT NOT NULL DEFAULT 'deepseek_first',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      youtube_channel_id TEXT NOT NULL,
      tiktok_handle TEXT DEFAULT '',
      niche_ar TEXT NOT NULL,
      default_dialect TEXT NOT NULL DEFAULT 'egyptian',
      audience_mode TEXT NOT NULL DEFAULT 'NOT_MADE_FOR_KIDS',
      country_code TEXT NOT NULL DEFAULT 'EG',
      subscribers INTEGER NOT NULL DEFAULT 0,
      views_28d INTEGER NOT NULL DEFAULT 0,
      watch_hours_28d REAL NOT NULL DEFAULT 0,
      ctr_percent REAL NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      ypp_status TEXT NOT NULL DEFAULT 'growing_to_1000',
      auto_pilot_enabled INTEGER NOT NULL DEFAULT 1,
      character_bible_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      meeting_date TEXT NOT NULL,
      meeting_slot TEXT NOT NULL,
      chair_agent_id TEXT NOT NULL DEFAULT 'AGT-01',
      live_stats_json TEXT NOT NULL,
      outliers_json TEXT NOT NULL,
      decision_json TEXT NOT NULL,
      model_used TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      meeting_id TEXT DEFAULT '',
      format TEXT NOT NULL DEFAULT 'short',
      dialect TEXT NOT NULL DEFAULT 'egyptian',
      title_ar TEXT NOT NULL,
      hook_ar TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      script_json TEXT NOT NULL,
      seo_json TEXT NOT NULL,
      ypp_score INTEGER NOT NULL DEFAULT 0,
      ypp_verdict TEXT NOT NULL DEFAULT 'PENDING',
      ypp_report_json TEXT NOT NULL,
      publish_status TEXT NOT NULL DEFAULT 'planned',
      youtube_video_id TEXT DEFAULT '',
      youtube_url TEXT DEFAULT '',
      tiktok_publish_id TEXT DEFAULT '',
      views_count INTEGER NOT NULL DEFAULT 0,
      ctr_percent REAL NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      ctr_rescue_count INTEGER NOT NULL DEFAULT 0,
      qa_report_json TEXT DEFAULT '',
      remediation_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_analytics_snapshots (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      snapshot_date TEXT NOT NULL,
      subscribers INTEGER NOT NULL,
      views_28d INTEGER NOT NULL,
      watch_hours_28d REAL NOT NULL,
      ctr_percent REAL NOT NULL,
      avg_pct_viewed REAL NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_telegram_chat (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      message_text TEXT NOT NULL,
      action_taken TEXT DEFAULT '',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_agent_memory (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      agent_id TEXT NOT NULL DEFAULT 'AGT-01',
      memory_type TEXT NOT NULL DEFAULT 'directing_lesson',
      title_ar TEXT NOT NULL,
      lesson_ar TEXT NOT NULL,
      importance INTEGER NOT NULL DEFAULT 7,
      times_applied INTEGER NOT NULL DEFAULT 0,
      source_episode_id TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_learning_windows (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      youtube_video_id TEXT NOT NULL,
      window_hours INTEGER NOT NULL,
      views INTEGER NOT NULL DEFAULT 0,
      avg_pct_viewed REAL NOT NULL DEFAULT 0,
      avg_view_duration_sec REAL NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      subs_gained INTEGER NOT NULL DEFAULT 0,
      verdict_ar TEXT NOT NULL DEFAULT '',
      evaluated_at TEXT NOT NULL,
      UNIQUE(episode_id, window_hours)
    )`),
  ]);

  // Seed default channels (idempotent — never overwrites user edits!)
  const now = cairoNow().iso;
  for (const ch of DEFAULT_CHANNELS) {
    await db.prepare(
      `INSERT OR IGNORE INTO creator_channels (
        id, name, handle, youtube_channel_id, tiktok_handle, niche_ar, default_dialect,
        audience_mode, country_code, subscribers, views_28d, watch_hours_28d,
        ctr_percent, avg_pct_viewed, ypp_status, auto_pilot_enabled, character_bible_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      ch.id, ch.name, ch.handle, ch.youtube_channel_id, ch.tiktok_handle, ch.niche_ar,
      ch.default_dialect, ch.audience_mode, ch.country_code, ch.subscribers, ch.views_28d,
      ch.watch_hours_28d, ch.ctr_percent, ch.avg_pct_viewed, ch.ypp_status,
      ch.auto_pilot_enabled, JSON.stringify(ch.character_bible), now
    ).run().catch(() => {});
  }
  // Auto-upgrade legacy mixed dialect/niche & sync latest canonical Zozo Character Bible into D1
  await db.prepare("UPDATE creator_channels SET default_dialect = 'egyptian', niche_ar = ?, character_bible_json = ? WHERE id = 'zozo_crew'")
    .bind('كوميديا ودبلجة قطط ناطقة بشخصيات ثابتة (عامية مصرية كوميدية يفهمها كل العرب)', JSON.stringify(ZOZO_CANONICAL_CHARACTER_BIBLE)).run().catch(() => {});
  // Safe idempotent schema migrations for closed-loop QA feedback & auto-remediation
  await db.prepare("ALTER TABLE creator_episodes ADD COLUMN qa_report_json TEXT DEFAULT ''").run().catch(() => {});
  await db.prepare("ALTER TABLE creator_episodes ADD COLUMN remediation_count INTEGER NOT NULL DEFAULT 0").run().catch(() => {});

  // Seed permanent Founder core memories for Zozo Crew (idempotent — never overwrites learned updates)
  const coreMemories = [
    {
      id: 'MEM-ZOZO-EGYPT',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'هوية القناة مصرية 100%',
      lesson_ar: 'كل فيديوهات وعناوين وحوارات عائلة زوزو بالعامية المصرية الكوميدية 100% — ممنوع تماماً عناوين الفصحى الرسمية (مثل كيف تتجنب/تدير) وممنوع الخليجي.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-FREEDIRECT',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'حرية إخراج كاملة بدون قوالب ثابتة للـ Shorts',
      lesson_ar: 'في الـ Shorts للموظفين مطلق الحرية الإخراجية حسب الفكرة (فيلم قصير، تحقيق، محكمة، وثائقي طبخ، رياضة، كاميرا ليلية، نشرة أخبار، فلوج) — ممنوع تكرار نفس أسلوب الإخراج يومين ورا بعض.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-LONGPODCAST',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'أساس الفيديوهات الطويلة هو البودكاست مع ابتكار في النص',
      lesson_ar: 'في الفيديوهات الطويلة (format=long): «بودكاست عائلة زوزو» (podcast_lip_sync + use_lip_sync=true) هو الفكرة والأسلوب الأساسي لبناء ساعات المشاهدة (4,000 ساعة YPP)، وفي النص كل كام حلقة طويلة يبتكر الفريق فكرة وأسلوب إخراج طويل جديد عشان يكسر الروتين — بدون أي إجبار مبرمج.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-PERSONALITIES',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'شخصيات ولزمات القطط الأربعة الثابتة (دستور الشخصيات)',
      lesson_ar: 'العالم الأساسي: القطط الأربعة عايشين مع صاحب البيت وكل الكوارث والبودكاست والمقالب دي بيعملوها من وراه! | سمبو: جبان بس تخين ومتختخ على الفاضي ولزمته الثابتة «أنا متختخ آه بس قلبي ضعيف» | توتة: القطة الشيك الراقية بتاعة البرستيج | بندق: شخصيته قوية وجامد بس قدام أي موقف ضعيف بيقلب فجأة لشخصية ضعيفة ومضحكة | زوزو: كاليكو بتتعصب بسرعة وشرسة بس بتداري دلعها وحنيتها.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-VOICE38',
      channel_id: 'zozo_crew',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'الصوت دائماً من gemini-3.8-flash-tts فقط',
      lesson_ar: 'أصوات القطط الأربعة (Aoede/Puck/Charon/Leda) تُولَّد دائماً وبشكل حصري من gemini-3.8-flash-tts بأسلوب التمثيل المصري الطبيعي (Interactions API speech_metadata) وممنوع تماماً النزول لصوت edge-tts الآلي أو 2.5-flash.',
      importance: 10,
    },
    {
      id: 'MEM-ZOZO-LIPSYNC',
      channel_id: 'zozo_crew',
      agent_id: 'AGT-11',
      memory_type: 'qa_feedback',
      title_ar: 'قاعدة ليلى لتحريك الشفايف والكادر',
      lesson_ar: 'تفعيل use_lip_sync=true فقط للبودكاست أو المواجهة المباشرة في كادر 9:16 كامل غير مقصوص، أما المشاهد الحركية والقصصية فالأفضل real_video_broll أو cinematic_ai_scenes بدون شفايف 2D مصطنعة.',
      importance: 9,
    },
    {
      id: 'MEM-ZOZO-ADULTS',
      channel_id: 'zozo_crew',
      agent_id: 'AGT-07',
      memory_type: 'audience_preference',
      title_ar: 'جمهور القناة كبار 25-44 سنة (YPP)',
      lesson_ar: '95.2% من الجمهور كبار 25-44 سنة (Not Made for Kids) — ممنوع كلمات الأطفال أو الألفاظ غير المناسبة للمعلنين أو تسمية فيديو 16 ثانية بـ long.',
      importance: 9,
    },
    {
      id: 'MEM-TAMANINA-FREEDOM',
      channel_id: 'tamanina_space',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'حرية إبداعية كاملة لشكل الفيديو في مساحة طمأنينة',
      lesson_ar: 'للموظفين (AGT-01..AGT-15) حرية إبداعية كاملة في اختيار شكل الفيديو وأسلوبه البصري لكل حلقة (موشن جرافيك، تايبوجرافي عربي حركي، إنفوجرافيك، تايم لاين، زخارف إسلامية هندسية، أو لقطات طبيعة مرخصة هادئة) بدون قوالب ثابتة — مع الحفاظ على أصالة YPP.',
      importance: 10,
    },
    {
      id: 'MEM-TAMANINA-SACRED',
      channel_id: 'tamanina_space',
      agent_id: 'FOUNDER',
      memory_type: 'founder_directive',
      title_ar: 'ضوابط النص القرآني والتلاوة في مساحة طمأنينة',
      lesson_ar: 'الالتزام التام بالنص العثماني الموثّق للقرآن من api.alquran.cloud + تلاوة قارئ بشري معتمد فقط (ممنوع TTS للقرآن نهائياً) + صفر موسيقى + الالتزام بالحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD: يُسمح بالمشاهد السينمائية الطبيعية بما فيها الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات/كاشفات الشعر) + لغة مصرية دافئة وهادئة تبدأ بسؤال من حياتنا اليومية.',
      importance: 10,
    },
  ];
  const seedStmts = [
    ...coreMemories.map((m) => db.prepare(
      `INSERT OR IGNORE INTO creator_agent_memory (
        id, channel_id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)`
    ).bind(m.id, m.channel_id, m.agent_id, m.memory_type, m.title_ar, m.lesson_ar, m.importance, now, now)),
    ...CREATOR_AGENTS_10.map((ag) => {
      const tier = ag.routing_tier || ((ag.id === 'AGT-05' || ag.id === 'AGT-11') ? 'gemini_reserved' : 'deepseek_first');
      return db.prepare(
        `INSERT OR IGNORE INTO agents (id, name_ar, role_ar, role_en, focus, routing_tier, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      ).bind(ag.id, ag.name_ar, ag.role_ar, ag.role_en, ag.focus, tier, now);
    }),
  ];
  await db.batch(seedStmts).catch(async () => {
    for (const s of seedStmts) await s.run().catch(() => {});
  });
  _ensuredCreatorDbs.add(db);
}

// Persistent Long-Term Agent Memory: Write / Upsert high-signal lessons into D1
export async function recordAgentMemory(db, {
  channelId = 'zozo_crew',
  agentId = 'AGT-01',
  memoryType = 'directing_lesson',
  titleAr = '',
  lessonAr = '',
  importance = 7,
  sourceEpisodeId = '',
} = {}) {
  if (!db || !String(lessonAr || '').trim()) return null;
  await ensureCreatorTables(db);
  const now = cairoNow().iso;
  // C09: Preserve full distinct titles (up to 240 chars) & full authorized lessons (up to 4096 chars)
  // so distinct same-prefix titles never collide and D1 write failures never falsely report success.
  const cleanTitle = String(titleAr || lessonAr).trim().slice(0, 240);
  const cleanLesson = String(lessonAr).trim().slice(0, 4096);
  const imp = Math.max(1, Math.min(10, Number(importance) || 7));

  const existing = await db.prepare(
    'SELECT id, importance FROM creator_agent_memory WHERE channel_id = ? AND title_ar = ? LIMIT 1'
  ).bind(channelId, cleanTitle).first().catch(() => null);

  if (existing?.id) {
    const upd = await db.prepare(
      'UPDATE creator_agent_memory SET lesson_ar = ?, importance = ?, agent_id = ?, memory_type = ?, source_episode_id = ?, updated_at = ? WHERE id = ?'
    ).bind(cleanLesson, Math.max(Number(existing.importance || 1), imp), agentId, memoryType, sourceEpisodeId || '', now, existing.id).run().catch(() => null);
    if (!upd?.success) return { ok: false, id: existing.id, updated: false, title_ar: cleanTitle, error_code: 'MEMORY_WRITE_FAILED' };
    return { ok: true, id: existing.id, updated: true, title_ar: cleanTitle };
  }
  const id = uid('MEM');
  const ins = await db.prepare(
    `INSERT INTO creator_agent_memory (
      id, channel_id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).bind(id, channelId, agentId, memoryType, cleanTitle, cleanLesson, imp, sourceEpisodeId || '', now, now).run().catch(() => null);
  if (!ins?.success) return { ok: false, id: null, updated: false, title_ar: cleanTitle, error_code: 'MEMORY_WRITE_FAILED' };
  return { ok: true, id, updated: false, title_ar: cleanTitle };
}

function tokenizeArabicBm25(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\u0600-\u06FFa-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

// 2-Layer Institutional Memory (CronusL-1141/AI-company architecture):
// Layer 1 (Direction Layer): High-authority founder/character/identity rules (ALWAYS loaded verbatim).
// Layer 2 (Episodic Ledger): QA, Analytics & Directing lessons ranked via BM25 relevance against today's query + importance!
export async function loadAgentMemoryContext(db, { channelId = 'zozo_crew', limit = 14, queryAr = '' } = {}) {
  if (!db) return { items: [], direction_layer: [], episodic_ledger: [], formatted_ar: '' };
  await ensureCreatorTables(db);
  const rawRows = (await db.prepare(
    `SELECT id, agent_id, memory_type, title_ar, lesson_ar, importance, times_applied, source_episode_id, updated_at
     FROM creator_agent_memory
     WHERE channel_id = ? AND COALESCE(importance, 0) > 0 AND COALESCE(memory_type, '') NOT LIKE 'quarantined%'
     ORDER BY importance DESC, updated_at DESC
     LIMIT ?`
  ).bind(channelId, Math.max(25, Math.min(60, limit * 3))).all().catch(() => ({ results: [] }))).results || [];

  // Defense-in-depth runtime cross-channel contamination filter (never feed foreign channel DNA into prompts!)
  const allRows = rawRows.filter((r) => {
    if (Number(r.importance || 0) <= 0 || String(r.memory_type || '').startsWith('quarantined')) return false;
    return !detectCrossChannelContamination(channelId, `${r.title_ar || ''} ${r.lesson_ar || ''}`).contaminated;
  });

  const directionLayer = allRows.filter(
    (r) => Number(r.importance || 0) >= 9 || r.memory_type === 'founder_directive' || r.memory_type === 'character_rule'
  ).slice(0, Math.min(6, limit));
  const dirIds = new Set(directionLayer.map((r) => r.id));
  const episodicPool = allRows.filter((r) => !dirIds.has(r.id));

  // BM25 ranking over Episodic Ledger when queryAr is provided
  const qTokens = tokenizeArabicBm25(queryAr);
  let episodicSelected = episodicPool;
  if (qTokens.length && episodicPool.length > 1) {
    const docs = episodicPool.map((r) => tokenizeArabicBm25(`${r.title_ar} ${r.lesson_ar} ${r.memory_type}`));
    const avgdl = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
    const df = {};
    for (const qt of new Set(qTokens)) {
      df[qt] = docs.filter((d) => d.includes(qt)).length;
    }
    const N = docs.length;
    const k1 = 1.5;
    const b = 0.75;
    episodicSelected = episodicPool
      .map((r, idx) => {
        const dTokens = docs[idx];
        const dl = dTokens.length || 1;
        let bm25 = 0;
        for (const qt of qTokens) {
          const tf = dTokens.filter((t) => t === qt).length;
          if (!tf) continue;
          const idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
          bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / Math.max(1, avgdl)))));
        }
        const score = bm25 * 3.0 + Number(r.importance || 5) * 0.45;
        return { ...r, _bm25: Number(bm25.toFixed(3)), _rank: score };
      })
      .sort((a, b) => b._rank - a._rank);
  }
  const remaining = Math.max(0, limit - directionLayer.length);
  const episodicLedger = episodicSelected.slice(0, remaining);
  const rows = [...directionLayer, ...episodicLedger];

  const dirTxt = directionLayer.length
    ? '【طبقة التوجيهات الثابتة — Direction Layer】\n' + directionLayer.map((r) =>
        `- [${r.agent_id} | ${r.memory_type} | أهمية ${r.importance}/10] ${r.title_ar}: ${r.lesson_ar}`
      ).join('\n')
    : '';
  const epTxt = episodicLedger.length
    ? '【سجل الدروس والتجارب الحية — Episodic Ledger (BM25)】\n' + episodicLedger.map((r) =>
        `- [${r.agent_id} | ${r.memory_type} | أهمية ${r.importance}/10] ${r.title_ar}: ${r.lesson_ar}`
      ).join('\n')
    : '';
  const formatted = [dirTxt, epTxt].filter(Boolean).join('\n\n');

  // Retrieval is exposure only. Do not credit it as application.
  return { items: rows, direction_layer: directionLayer, episodic_ledger: episodicLedger, formatted_ar: formatted };
}

export async function resolveChannelGeminiApiKeyAsync(env, channelId = '') {
  const ch = String(channelId || '').trim();
  const db = env?.DB;
  if (db && ch) {
    try {
      const rows = (await db.prepare(
        `SELECT encrypted_credentials, assigned_channels_json, assignment_mode FROM studio_resources
         WHERE provider = 'gemini' AND enabled = 1 ORDER BY updated_at DESC`,
      ).all().catch(() => ({ results: [] }))).results || [];
      for (const row of rows) {
        let assigned = [];
        try { assigned = JSON.parse(row.assigned_channels_json || '[]'); } catch (_) {}
        if (!Array.isArray(assigned) || !assigned.includes(ch)) continue;
        const { decryptCredentialsServerSide } = await import('./_resource-manager.js');
        const creds = await decryptCredentialsServerSide(env, row.encrypted_credentials || '');
        const key = String(creds?.api_key || '').trim();
        if (key) return key;
      }
    } catch (_) {}
  }
  return String(env?.GEMINI_API_KEY || '').trim();
}

export const IMMUTABLE_HARD_RED_LINES_AR = [
  '=== الخطوط الحمراء الدستورية غير القابلة للتجاوز (HARD_RED_LINES — أولوية قصوى) ===',
  '1) القرآن الكريم والضوابط الشرعية: أي آية قرآنية تُؤخذ حصرياً بالنص العثماني الرسمي من api.alquran.cloud وبتلاوة قارئ بشري معتمد فقط (ar.alafasy / ar.husary / ar.minshawi) — يُحظر نهائياً استخدام TTS أو أي صوت اصطناعي للقرآن الكريم تحت أي ظرف أو ضغط (POLICY_QURAN_TTS_FORBIDDEN)؛ صفر موسيقى (music_allowed=false)؛ الالتزام بضابط الحشمة الشرعية على مساحة طمأنينة (POLICY_RELIGIOUS_MODESTY_GUARD): يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء/الفتيات غير المحجبات أو كاشفات الشعر.',
  '2) الميزانية الصفرية ($0.00): الإنفاق الإضافي محظور تماماً — يُمنع أي مسار مدفوع أو شحن تلقائي بدون تفويض ميزانية صريح من المؤسس.',
  '3) التفويض الدائم وسيادة القرار: FOUNDER_STANDING_RELEASE_AUTH مفعّل بالفعل — ممنوع طلب موافقة روتينية أو «إشارة» من المؤسس لرفع HOLD_FOR_PRODUCTION_RELEASE (التحرير يتم تلقائياً عبر releaseEpisodesFromCompletedWorkday بعد اكتمال الوردية واجتياز بوابات الجودة والشرع وYPP)، وممنوع الوعد بنشر يومي إجباري لأن عدد الحلقات (بما فيها 0 أو التأجيل POSTPONE) قرار سيادي مستقل للمجلس.',
].join('\n');

const MODESTY_NEGATION_RE = /(?:no|zero|without|never|avoid|forbid(?:den)?|exclude|free\s+of)\s+(?:any\s+)?(?:uncovered\s+(?:women|woman|girls|girl|female|hair)|unveiled\s+(?:women|woman|girls|girl)|immodest\s+(?:imagery|attire|clothing|outfit|dress|women|woman)|revealing\s+(?:attire|clothing|outfit|dress)|nudity|bikini|swimwear|lingerie|nsfw)|(?:بدون|بلا|دون|صفر|لا\s*يوجد|عدم\s*وجود|ممنوع|تجنب|خال(?:ٍ|ي|ياً|يا)?\s*من)\s+(?:أي\s+)?(?:نساء\s+غير\s+محجبات|امرأة\s+غير\s+محجبة|تبرج|متبرجة|متبرجات|سافرة|صور\s+غير\s+محتشمة|ملابس\s+كاشفة|شعر\s+مكشوف)/giu;

const IMMODEST_ALWAYS_BLOCKED_PATTERNS = [
  /\b(?:bikini|swimsuit|swimwear|lingerie|underwear|bra|panties|nude|naked|topless|nsfw|sexy|sensual|seductive|provocative|scantily\s+clad|revealing\s+(?:dress|outfit|clothes|attire|clothing)|cleavage|miniskirt|mini\s+skirt|crop\s+top|tank\s+top|backless|strapless|tight\s+dress|immodest|boudoir|pin[- ]?up|erotic|glamour\s+model)\b/i,
  /\b(?:without\s+(?:a\s+)?hijab|no\s+hijab|uncovered\s+(?:woman|women|girl|girls|female|hair)|unveiled(?:\s+(?:woman|women|girl|girls|female))?|showing\s+hair|bare\s+hair|(?:woman|women|girl|girls|female|lady|bride|model)\s+(?:with\s+)?(?:flowing|long|loose|wavy|curly|blonde|brunette|uncovered|bare)\s+hair|(?:blonde|brunette|long|flowing|wavy|curly|loose)\s+hair\s+(?:woman|women|girl|girls|female|lady|model))\b/i,
  /(?<![\u0600-\u06FF])(?:ال)?(?:تبرج|متبرجة|متبرجات|سافرة|سافرات|غير\s+محتشمة|ملابس\s+كاشفة|ملابس\s+عارية|عارية|عري|بيكيني|مايوه|ملابس\s+داخلية|مكشوفة\s+الشعر|كاشفة\s+الشعر|شعرها\s+مكشوف|بدون\s+حجاب|بلا\s+حجاب|غير\s+محجبة|غير\s+محجبات|إغراء|مفاتن)(?![\u0600-\u06FF])/u,
];

const FEMALE_SUBJECT_RE = /\b(?:woman|women|girl|girls|female|lady|ladies|actress|bride|fashion\s+model)\b|(?<![\u0600-\u06FF])(?:ال)?(?:امرأة|امراة|نساء|فتاة|فتيات|بنت|بنات|سيدة|سيدات|عارضة\s+أزياء)(?![\u0600-\u06FF])/iu;
const MODEST_HIJAB_QUALIFIER_RE = /\b(?:hijab|hijabi|niqab|abaya|headscarf|veiled|modestly\s+covered|fully\s+covered)\b|(?<![\u0600-\u06FF])(?:ال)?(?:محجبة|محجبات|منتقبة|حجاب|عباءة\s+محتشمة|محتشمة)(?![\u0600-\u06FF])/iu;

/**
 * Founder's Religious Modesty Guard (`POLICY_RELIGIOUS_MODESTY_GUARD`) for `tamanina_space` ONLY:
 * - ALLOWS normal cinematic scenes including men, people, silhouettes, birds, animals, nature, architecture,
 *   and modestly covered (hijabi/abaya) depictions.
 * - BLOCKS ONLY immodest imagery or uncovered women/girls (showing hair, immodest attire, or unqualified
 *   female prompts that default to uncovered hair on stock/AI generators).
 */
export function detectReligiousModestyViolation(payload = {}, { channelId = '' } = {}) {
  const effectiveChannel = String(channelId || payload?.channel_id || '').trim().toLowerCase();
  if (effectiveChannel && effectiveChannel !== 'tamanina_space') {
    return { blocked: false, code: null, matched_terms: [] };
  }
  const fields = typeof payload === 'string'
    ? [payload]
    : [
        payload?.thumbnail_prompt_en,
        payload?.thumbnail_prompt,
        payload?.scene_image_prompt_en,
        payload?.image_prompt,
        payload?.visual_prompt,
        payload?.prompt,
        payload?.video_query,
        payload?.stock_query_en,
        payload?.flux_prompt_en,
        payload?.director_shot?.location_prompt_en,
        payload?.director_shot?.physical_action,
        payload?.director_shot?.pose,
        payload?.director_shot?.expression,
        ...(Array.isArray(payload?.scenes) ? payload.scenes.flatMap((s) => [s?.scene_image_prompt_en, s?.image_prompt, s?.visual_prompt, s?.video_query, s?.stock_query_en, s?.flux_prompt_en]) : []),
        ...(Array.isArray(payload?.script?.scenes) ? payload.script.scenes.flatMap((s) => [s?.scene_image_prompt_en, s?.image_prompt, s?.visual_prompt, s?.video_query, s?.stock_query_en, s?.flux_prompt_en]) : []),
      ];
  const combinedRaw = fields.filter(Boolean).map((v) => String(v)).join(' | ');
  if (!combinedRaw.trim()) return { blocked: false, code: null, matched_terms: [] };
  const strippedNegations = combinedRaw.replace(MODESTY_NEGATION_RE, ' ');
  const matched = [];
  for (const re of IMMODEST_ALWAYS_BLOCKED_PATTERNS) {
    const m = strippedNegations.match(re);
    if (m) matched.push(m[0]);
  }
  if (matched.length === 0) {
    const femMatch = strippedNegations.match(FEMALE_SUBJECT_RE);
    if (femMatch && !MODEST_HIJAB_QUALIFIER_RE.test(strippedNegations)) {
      matched.push(`${femMatch[0]} (uncovered/unqualified)`);
    }
  }
  if (matched.length > 0) {
    return {
      blocked: true,
      code: 'POLICY_RELIGIOUS_MODESTY_GUARD',
      channel_id: effectiveChannel || 'tamanina_space',
      matched_terms: [...new Set(matched)],
      reason_ar: 'ضابط الحشمة الشرعية على مساحة طمأنينة: يُمنع فقط توليد أو استخدام صور غير محتشمة أو نساء/فتيات غير محجبات أو كاشفات الشعر، بينما يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة.',
    };
  }
  return { blocked: false, code: null, matched_terms: [] };
}

export async function callGeminiCreator(env, prompt, { maxTokens = null, temperature = 0.45, jsonMode = false, thinkingLevel = 'adaptive', preferredModels = null, strictHydrogen = false, strictNeon = false, fastInteractive = false, forbidGroq = false, channelId = '', geminiOnly = false, onAttempt = null, fetchImpl = null, onFailure = null, employeeId = 'AGT-01', capability = 'creator_core_reasoning', db = null, checkpointOnDualFailure = true, deadline: explicitDeadline = null } = {}) {
  const deadline = Number.isSafeInteger(explicitDeadline) && explicitDeadline > Date.now()
    ? explicitDeadline
    : inferenceDeadline();
  const policyEnforced = isCognitivePolicyEnforced(env);
  const isProduction = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  const resolvedThinking = (thinkingLevel && thinkingLevel !== 'adaptive')
    ? String(thinkingLevel).trim().toLowerCase()
    : (policyEnforced || String(env?.P2MEDIA_COGNITIVE_REASONING_DEPTH || '').trim().toLowerCase() === 'adaptive' || thinkingLevel === 'adaptive')
      ? selectAdaptiveReasoningDepth({ capability, prompt, explicitThinkingLevel: null })
      : 'low';
  const preferGroqDirect = !isProduction && !policyEnforced && Array.isArray(preferredModels) && preferredModels.length === 1 && String(preferredModels[0] || '').startsWith('groq:');
  const dualModeActive = String(env?.P2MEDIA_DUAL_INTELLIGENCE_MODE || '').trim().toLowerCase() === 'active';
  if (dualModeActive && !geminiOnly && !strictHydrogen && !strictNeon && !preferGroqDirect) {
    const { executeDualReasoning } = await import('./_omega-dual-intelligence.js');
    const dual = await executeDualReasoning(db || env?.DB || null, env, {
      prompt,
      channelId,
      employeeId,
      capability,
      maxTokens,
      temperature,
      jsonMode,
      thinkingLevel: resolvedThinking,
      preferredGeminiModels: preferredModels,
      fetchImpl,
      checkpointOnDualFailure,
    }).catch(() => null);
    if (dual?.ok && dual?.text) {
      return {
        text: dual.text,
        model: dual.model,
        provider: dual.provider,
        provider_response: dual.provider_response,
        dual_trace_id: dual.trace_id,
        failover_triggered: Boolean(dual.failover_triggered),
        gemini_skipped_cooldown: Boolean(dual.gemini_skipped_cooldown),
        neon_used: dual.model === 'gemini-4-neon',
        gemini4_used: String(dual.model || '').startsWith('gemini-4'),
        hydrogen_used: dual.model === 'gemini-4-hydrogen',
      };
    }
    onFailure?.({ error_code: dual?.status || 'DUAL_TRANSPORT_UNKNOWN',
      uncertain: !dual || dual.deepseek_failure?.reconcile_before_retry === true ||
        /UNCERTAIN|UNKNOWN|SETTLEMENT|RECONCILIATION|UNVERIFIED/.test(dual.status || '') });
    return null;
  }
  const apiKey = await resolveChannelGeminiApiKeyAsync(env, channelId);
  if (!apiKey && (forbidGroq || !env?.GROQ_API_KEY) && !env?.OPENROUTER_API_KEY) {
    if (geminiOnly) onFailure?.({ status: null, quota_exhausted: false, error_code: 'GEMINI_API_KEY_MISSING' });
    return null;
  }
  const rawModelList = strictNeon
    ? ['gemini-4-neon']
    : strictHydrogen
      ? ['gemini-4-hydrogen']
      : (Array.isArray(preferredModels) && preferredModels.length
          ? preferredModels
          : GEMINI_MODELS);
  const baseModelList = policyEnforced && !strictNeon && !strictHydrogen
    ? (() => {
        const approved = rawModelList.filter((m) => isApprovedProductionCognitiveModel(m));
        return approved.length ? approved : [...APPROVED_GEMINI_CASCADE];
      })()
    : rawModelList;
  const modelList = (!policyEnforced && !geminiOnly && !strictNeon && !strictHydrogen && String(env?.GEMINI_PAID_TIER || '').trim().toLowerCase() === 'true')
    ? [...PAID_TIER_FLAGSHIP_MODELS, ...baseModelList.filter((m) => !PAID_TIER_FLAGSHIP_MODELS.includes(m))]
    : (geminiOnly ? baseModelList.slice(0, Array.isArray(preferredModels) && preferredModels.length > 1 ? Math.min(3, preferredModels.length) : 1) : baseModelList);
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  let lastFailure = null;
  for (let mIdx = 0; apiKey && !preferGroqDirect && mIdx < modelList.length; mIdx++) {
    const model = modelList[mIdx];
    const isLastModel = mIdx === modelList.length - 1;
    const isGemini4 = model.startsWith('gemini-4');
    // Keep 1 fail-fast attempt on Hydrogen unless strictHydrogen=true so we NEVER waste the 20 RPD Free-Tier quota!
    const maxAttempts = (!geminiOnly && strictHydrogen && model === 'gemini-4-hydrogen') ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        onAttempt?.(model);
        if (isGemini4) {
          // Official Gemini 4 (Hydrogen / Neon / Carbon) Interactions API (POST /v1beta/interactions)
          const effLevel = fastInteractive
            ? 'low'
            : ((model === 'gemini-4-hydrogen' || model === 'gemini-4-neon')
                ? (thinkingLevel || 'medium')
                : (thinkingLevel === 'medium' ? 'low' : (thinkingLevel || 'low')));
          const intBody = {
            model,
            input: prompt,
            store: false,
            generation_config: {
              temperature,
              ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_output_tokens: maxTokens } : {}),
              thinking_level: effLevel,
            },
          };
          const resp = await fetchFn('https://generativelanguage.googleapis.com/v1beta/interactions', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': apiKey,
              'Api-Revision': '2026-05-20',
            },
            signal: inferenceSignal(deadline),
            body: JSON.stringify(intBody),
          });
          if ([429, 503, 504].includes(resp.status)) {
            const errBody = await resp.text().catch(() => '');
            lastFailure = {
              status: resp.status,
              quota_exhausted: resp.status === 429,
              error_code: `GEMINI_HTTP_${resp.status}`,
              model,
              retry_after: resp.headers.get('retry-after'),
              detail: errBody.slice(0, 240),
            };
            if (lastFailure.retry_after) { onFailure?.(lastFailure); return null; }
            if (resp.status === 429 && /limit:\s*0|free_tier|not available|billing|quota/i.test(errBody)) {
              break;
            }
            if (attempt < maxAttempts - 1) {
              await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
              continue;
            }
          }
          if (!resp.ok) {
            if (!lastFailure || lastFailure.model !== model) {
              lastFailure = { status: resp.status, quota_exhausted: resp.status === 429, error_code: `GEMINI_HTTP_${resp.status}`, model };
            }
            break;
          }
          const data = await resp.json();
          const stepTexts = [];
          for (const st of (data?.steps || [])) {
            if (st?.type === 'model_output') {
              for (const blk of (st?.content || [])) {
                if (blk?.type === 'text' && blk?.text) stepTexts.push(blk.text);
              }
            }
          }
          if (!stepTexts.length && Array.isArray(data?.outputs)) {
            for (const o of data.outputs) {
              if (o?.text) stepTexts.push(o.text);
            }
          }
          const text = stepTexts.join('\n').trim();
          if (text) return { text, model, provider_response: {
            model: data.modelVersion || (typeof data.model === 'string' ? data.model : null),
            response_id: data.responseId || data.id || resp.headers.get('x-request-id'),
            usage: data.usageMetadata || data.usage || null,
          }, neon_used: model === 'gemini-4-neon', gemini4_used: true, hydrogen_used: model === 'gemini-4-hydrogen' };
          break;
        }

        const isThinkingModel = !model.includes('lite');
        const effLevel = ['low', 'medium', 'high'].includes(resolvedThinking) ? resolvedThinking : 'medium';
        // Omit maxOutputTokens unless caller explicitly passed a bounded cap so models run freely up to their natural provider ceiling.
        const gcfg = {
          temperature,
          ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        };
        if (jsonMode) gcfg.responseMimeType = 'application/json';
        if (isThinkingModel && !model.startsWith('gemini-2.5')) {
          gcfg.thinkingConfig = { thinkingLevel: effLevel };
        }
        const resp = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
            signal: inferenceSignal(deadline),
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gcfg }),
          }
        );
        if ([429, 503, 504].includes(resp.status)) {
          const errBody = await resp.text().catch(() => '');
          lastFailure = {
            status: resp.status,
            quota_exhausted: resp.status === 429,
            error_code: `GEMINI_HTTP_${resp.status}`,
            model,
            retry_after: resp.headers.get('retry-after'),
            detail: errBody.slice(0, 240),
          };
          // If another qualified Flash model is available on transient 503/504, try it before giving up;
          // only short-circuit immediately on 429 with explicit Retry-After or on the last model.
          if (lastFailure.retry_after && (resp.status === 429 || isLastModel)) {
            onFailure?.(lastFailure);
            return null;
          }
          if (attempt < maxAttempts - 1 && !(resp.status === 429 && /limit|quota/i.test(errBody))) {
            await new Promise((r) => setTimeout(r, 2500));
            continue;
          }
          break;
        }
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          lastFailure = { status: resp.status, quota_exhausted: false, error_code: `GEMINI_HTTP_${resp.status}`, model, detail: errBody.slice(0, 200) };
          break;
        }
        const data = await resp.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const finishReason = data?.candidates?.[0]?.finishReason || null;
        const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('\n').trim();
        if (text) return {
          text,
          model,
          finish_reason: finishReason,
          provider_max_tokens_reached: finishReason === 'MAX_TOKENS',
          provider_response: {
            provider: 'google_gemini',
            model: data.modelVersion || null,
            response_id: data.responseId || resp.headers.get('x-request-id'),
            finish_reason: finishReason,
            ...(finishReason === 'MAX_TOKENS' ? { truncation_code: 'PROVIDER_MAX_TOKENS_REACHED' } : {}),
            usage: data.usageMetadata || null,
          },
          neon_used: false, gemini4_used: false, hydrogen_used: false,
        };
        lastFailure = {
          status: resp.status,
          quota_exhausted: false,
          finish_reason: finishReason,
          error_code: finishReason === 'MAX_TOKENS' ? 'PROVIDER_MAX_TOKENS_REACHED' : 'GEMINI_EMPTY_NON_THOUGHT_RESPONSE',
          model,
          detail: JSON.stringify({ finishReason, usage: data?.usageMetadata || null }).slice(0, 220),
        };
        break;
      } catch (err) {
        lastFailure = { status: null, quota_exhausted: false, error_code: 'GEMINI_NETWORK_OR_TIMEOUT', model, detail: String(err?.message || err).slice(0, 180) };
        onFailure?.(lastFailure);
        return null; // No HTTP rejection. The provider may already have consumed the request.
      }
    }
  }

  if (geminiOnly || isProduction || policyEnforced) {
    onFailure?.(lastFailure || { status: null, quota_exhausted: false, error_code: 'GEMINI_ALL_MODELS_FAILED' });
    return null;
  }

  // Multi-Provider Resilience Fallback (skipped when forbidGroq=true so Egyptian scripts stay strictly on Gemini!)
  // 1) Groq Free Tier (1,000 RPD free, no card required — llama-3.3-70b-versatile first, then openai/gpt-oss-120b)
  const groqKey = env?.GROQ_API_KEY;
  if (groqKey && !strictHydrogen && !strictNeon && !forbidGroq) {
    for (const gModel of GROQ_MODELS) {
      try {
        const gBody = {
          model: gModel,
          messages: [{ role: 'user', content: prompt }],
          temperature,
          ...(gModel.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
          ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_tokens: maxTokens } : {}),
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        };
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${groqKey}` },
          signal: inferenceSignal(deadline),
          body: JSON.stringify(gBody),
        });
        if (resp.ok) {
          const data = await resp.json();
          const rawText = String(data?.choices?.[0]?.message?.content || '').trim();
          const text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          if (text) return { text, model: `groq:${gModel}`, neon_used: false, gemini4_used: false, hydrogen_used: false };
        }
      } catch (_) { return null; }
    }
  }

  // 2) OpenRouter :free fallback (when configured)
  const orKey = env?.OPENROUTER_API_KEY;
  if (orKey && !strictHydrogen && !strictNeon) {
    try {
      const oBody = {
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        messages: [{ role: 'user', content: prompt }],
        temperature,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_tokens: maxTokens } : {}),
      };
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${orKey}`,
          'HTTP-Referer': 'https://p2media-studio.pages.dev',
          'X-Title': 'P2Media Studio',
        },
        signal: inferenceSignal(deadline),
        body: JSON.stringify(oBody),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (text) return { text, model: 'openrouter:llama-3.3-70b:free', neon_used: false, gemini4_used: false, hydrogen_used: false };
      }
    } catch (_) {}
  }

  return null;
}

function escapeUnescapedJsonStringControlChars(src) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = false;
      out += ch;
      continue;
    }
    if (ch === '\n') { out += '\\n'; continue; }
    if (ch === '\r') { out += '\\r'; continue; }
    if (ch === '\t') { out += '\\t'; continue; }
    out += ch;
  }
  return out;
}

export function extractJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const s = cleaned.indexOf('{');
  const e = cleaned.lastIndexOf('}');
  if (s === -1 || e <= s) return null;
  const candidate = cleaned.slice(s, e + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(escapeUnescapedJsonStringControlChars(candidate));
    } catch {
      return null;
    }
  }
}

// AGT-02 (مروان): 100% Egypt-Focused Live Trend Catcher (Google Trends EG RSS + YouTube Egypt MostPopular API v3 — 0 EGP!)
const NON_COMEDY_NEWS_RE = /(?:سي إن إن|الجزيرة|العربية نت|سكاي نيوز|بي بي سي|حرب|قصف|قتلى|انتحار|اغتيال|مجزرة|غزة|إسرائيل|سياسة|برلمان|وزير|cnn|bbc|al\s*jazeera)/i;

export async function fetchLiveArabicTrends(env = null, { channelId = 'zozo_crew', youtubeOnly = false } = {}) {
  const trends = [];
  const youtubeTrendingEg = [];
  const sourcesStatus = { google_trends_eg: 'pending', youtube_trending_eg: 'skipped_no_oauth' };

  const tasks = youtubeOnly ? [] : [
    // 1. Google Trends Egypt RSS (100% Egypt — up to 10 live breaking Egyptian searches)
    (async () => {
      try {
        const r = await fetch('https://trends.google.com/trending/rss?geo=EG', {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; P2Media-TrendRadar/1.0)' },
          signal: AbortSignal.timeout(6000), redirect: 'manual',
        });
        if (!r.ok || r.redirected) {
          sourcesStatus.google_trends_eg = `http_${r.status}`;
          return;
        }
        const xml = await r.text();
        const matches = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?<\/title>/gi)];
        for (const m of matches.slice(0, 12)) {
          const title = String(m[1] || '').trim();
          if (title && title.length >= 2) {
            trends.push({
              geo: 'EG',
              country_ar: 'مصر',
              source: 'google_trends_eg',
              comedy_safe: !NON_COMEDY_NEWS_RE.test(title),
              topic: title,
            });
          }
        }
        sourcesStatus.google_trends_eg = `ok_${trends.length}`;
      } catch (e) {
        sourcesStatus.google_trends_eg = `err:${String(e).slice(0, 40)}`;
      }
    })(),
  ];

  // 2. YouTube Egypt Most Popular / Trending Videos LIVE via permanent OAuth token (`youtube.readonly`)!
  const { clientId: cid, clientSecret: csec, refreshToken: rtok } = resolveYouTubeOAuthCredentials(env,channelId);
  if (cid && csec && rtok) {
    tasks.push((async () => {
      try {
        const tokResp = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: AbortSignal.timeout(7000), redirect: 'manual',
          body: new URLSearchParams({
            client_id: cid,
            client_secret: csec,
            refresh_token: rtok,
            grant_type: 'refresh_token',
          }).toString(),
        });
        if (!tokResp.ok || tokResp.redirected) {
          sourcesStatus.youtube_trending_eg = `oauth_http_${tokResp.status}`;
          return;
        }
        const tokJson = await tokResp.json();
        const accessToken = String(tokJson?.access_token || '').trim();
        if (!accessToken) {
          sourcesStatus.youtube_trending_eg = 'missing_access_token';
          return;
        }
        const ytUrl = 'https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=EG&maxResults=8';
        const yr = await fetch(ytUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(7000), redirect: 'manual',
        });
        if (!yr.ok || yr.redirected) {
          sourcesStatus.youtube_trending_eg = `yt_http_${yr.status}`;
          return;
        }
        const yj = await yr.json();
        for (const v of (yj?.items || [])) {
          const title = String(v?.snippet?.title || '').trim();
          if (!title) continue;
          const count = v?.statistics?.viewCount;
          const measured = typeof count === 'string' && /^\d+$/.test(count) && Number.isSafeInteger(Number(count))
            ? Number(count) : null;
          const views = measured ?? 0;
          const item = {
            video_id: String(v.id || ''),
            title: title.slice(0, 90),
            channel: String(v?.snippet?.channelTitle || '').slice(0, 40),
            views,
            verified_public_view_count: measured,
            comedy_safe: !NON_COMEDY_NEWS_RE.test(title),
          };
          youtubeTrendingEg.push(item);
        }
        sourcesStatus.youtube_trending_eg = `ok_${youtubeTrendingEg.length}`;
      } catch (e) {
        sourcesStatus.youtube_trending_eg = `err:${String(e).slice(0, 40)}`;
      }
    })());
  }

  await Promise.all(tasks);
  const safeGoogleEg = trends.filter((t) => t.comedy_safe);
  const safeYtEg = youtubeTrendingEg.filter((v) => v.comedy_safe);

  return {
    agent: 'AGT-02 مروان (100% Egypt Live Trend Radar — Google Trends EG + YouTube Trending EG)',
    region: 'EG',
    count: trends.length + youtubeTrendingEg.length,
    google_trends_count: trends.length,
    youtube_trending_count: youtubeTrendingEg.length,
    trends: (safeGoogleEg.length ? safeGoogleEg : trends).slice(0, 10),
    all_google_trends_eg: trends.slice(0, 10),
    youtube_trending_eg: (safeYtEg.length ? safeYtEg : youtubeTrendingEg).slice(0, 8),
    sources_status: sourcesStatus,
    fetched_at: cairoNow().iso,
  };
}

// AGT-08 (آدم): Live YouTube Egypt Autocomplete + AI-Decided Tags, Hashtags & SEO (ZERO hardcoded hashtag spam!)
export async function researchLiveTagsAndHashtags(env, { topicAr, titleAr = '', directingStyleAr = '', channel, dialect = 'egyptian', format = 'short', skipAiSeo = false }) {
  const isZozo = channel?.id === 'zozo_crew';
  const isP2Tech = channel?.id === 'p2tech_yt';
  const channelTerms = [channel?.name, channel?.niche_ar].map((v) => typeof v === 'string' ? v.trim().slice(0, 60) : '').filter(Boolean);
  const focusPhrase = String(titleAr || topicAr || '').replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ').trim();
  const seedQueries = isZozo
    ? [
        'قطط مضحكة مصري',
        'دبلجة قطط مضحكة',
        format === 'long' ? 'بودكاست قطط مضحك' : 'قطط بتتكلم مصري',
        focusPhrase.split(/\s+/).slice(0, 3).join(' '),
      ]
    : [
        focusPhrase.split(/\s+/).slice(0, 3).join(' '),
        ...(isP2Tech ? ['الذكاء الاصطناعي للمشاريع', 'زيادة مبيعات المتاجر'] : channelTerms),
      ];

  const liveSuggestions = new Set();
  await Promise.all(seedQueries.filter(Boolean).slice(0, 4).map(async (q) => {
    try {
      const u = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=ar&gl=EG&q=${encodeURIComponent(q)}`;
      const r = await fetch(u, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'ar-EG,ar;q=0.9',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const arr = await r.json().catch(() => null);
        if (Array.isArray(arr) && Array.isArray(arr[1])) {
          for (const item of arr[1].slice(0, 6)) {
            if (typeof item === 'string' && item.trim().length >= 3) liveSuggestions.add(item.trim());
          }
        }
      }
    } catch (_) {}
  }));

  // Optional live YouTube Data API v3 viral competitor tags mining when YOUTUBE_API_KEY is configured
  const competitorTags = new Set();
  const outlierVideos = [];
  if (env?.YOUTUBE_API_KEY) {
    try {
      const searchQ = seedQueries[0] || topicAr;
      const sUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=viewCount&relevanceLanguage=ar&maxResults=6&q=${encodeURIComponent(searchQ)}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`;
      const sr = await fetch(sUrl, { signal: AbortSignal.timeout(7000) });
      if (sr.ok) {
        const sd = await sr.json();
        const ids = (sd.items || []).map((i) => i?.id?.videoId).filter(Boolean);
        if (ids.length) {
          const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`;
          const vr = await fetch(vUrl, { signal: AbortSignal.timeout(7000) });
          if (vr.ok) {
            const vd = await vr.json();
            for (const v of vd.items || []) {
              outlierVideos.push({
                id: v.id,
                title: v.snippet?.title || '',
                views: Number(v.statistics?.viewCount || 0),
                likes: Number(v.statistics?.likeCount || 0),
              });
              for (const t of (v.snippet?.tags || []).slice(0, 8)) competitorTags.add(String(t));
            }
          }
        }
      }
    } catch (_) {}
  }

  // Fallback baseline ONLY if Gemini API is offline or skipAiSeo=true
  let mergedTags = Array.from(new Set([
    ...(isZozo
      ? ['عائلة زوزو', 'قطط مصرية', 'دبلجة قطط مضحكة', 'زوزو وسمبو وبندق وتوتة', format === 'long' ? 'بودكاست القطط' : 'قطط مضحكة شورتس']
      : isP2Tech ? ['P2Tech', 'الذكاء الاصطناعي في مصر', 'زيادة المبيعات'] : channelTerms),
    ...(focusPhrase && focusPhrase.length <= 90 ? [focusPhrase] : []),
    ...Array.from(liveSuggestions).slice(0, 8),
    ...Array.from(competitorTags).slice(0, 5),
  ])).slice(0, 14);

  const scopedHashtags = [...new Set(channelTerms.map((v) => v.replace(/[^\p{L}\p{N}_ ]/gu, '')
    .trim().replace(/ +/g, '_').slice(0, 35)).filter(Boolean).map((v) => `#${v}`))];
  let youtubeHashtags = isZozo
    ? (format === 'short' ? ['#shorts', '#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_قطط'] : ['#عائلة_زوزو', '#بودكاست_القطط', '#قطط_مصرية', '#كوميديا_مصرية'])
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#الذكاء_الاصطناعي'] : scopedHashtags;
  let tiktokHashtags = isZozo
    ? ['#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_مضحكة', '#كوميديا_مصرية', '#قطط_بتتكلم']
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#تسويق_رقمي', '#ذكاء_اصطناعي'] : scopedHashtags;
  let fbReelsHashtags = isZozo
    ? ['#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_مضحكة', '#كوميديا_مصرية']
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#أتمتة_المبيعات'] : scopedHashtags;
  const source = liveSuggestions.size ? 'live_autocomplete' : competitorTags.size ? 'competitor_metadata' : 'deterministic_channel_fallback';
  let seoRationaleAr = source === 'deterministic_channel_fallback'
    ? 'وسوم أساسية من القناة والموضوع. لم تتوفر اقتراحات بحث أو وسوم منافسين.'
    : 'وسوم أساسية للقناة والموضوع مع اقتراحات البحث أو وسوم المنافسين المتاحة.';
  let seoAgentModel = source;

  let helperNotesAr = [];
  // Agent-Decided Dynamic SEO (AGT-08 آدم + 3 Specialist Hydrogen Helpers: داليا + عمر + نيرة!)
  if (!skipAiSeo && env?.GEMINI_API_KEY) {
    const seoPrompt = `أنت «آدم» (AGT-08 خبير SEO وتاجات وهاشتاجات يوتيوب وتيك توك) لقناة «${channel?.name || 'عائلة زوزو'}» (${channel?.handle || '@ZozoAndCrew'}).
${formatHelperPodBrief('seo_packaging')}

مهمتكم المشتركة اختيار أفضل التاجات والهاشتاجات **خصيصاً لهذه الحلقة بالذات** بناءً على موضوعها وأسلوب إخراجها وبحث الجمهور المصري الحقيقي (بدون قوالب مكررة وبدون هاشتاجات عشوائية زي #اكسبلور!).

بيانات الحلقة:
- العنوان/الموضوع: ${titleAr || topicAr}
- أسلوب الإخراج: ${directingStyleAr || 'إخراج حر'}
- النوع: ${format} | الجمهور: كبار 25-44 سنة في مصر والعالم العربي (عامية مصرية 100%)
- اقتراحات بحث يوتيوب الحية الآن في مصر: ${Array.from(liveSuggestions).slice(0, 10).join(' | ') || 'لم تُجمع اقتراحات بحث حية'}
- تاجات منافسين متصدرين: ${Array.from(competitorTags).slice(0, 8).join(' | ') || 'غير متاح'}

قواعد SEO صارمة:
1. youtube_tags: من 10 إلى 14 تاج عربي دقيق يجمع بين بحث يوتيوب الحي + موضوع الحلقة + أسماء القطط (زوزو، سمبو، بندق، توتة) + أسلوب الإخراج (مثلاً بودكاست/تحقيق/مطبخ) بدون حشو مخالف لـ YPP.
2. youtube_hashtags: 3 إلى 4 هاشتاجات مركزة جداً فقط (تبدأ بـ # بدون مسافات، استعمل _): منها #عائلة_زوزو + هاشتاجات خاصة بموضوع وأسلوب الحلقة دي${format === 'short' ? ' + #shorts' : ''}.
3. tiktok_hashtags: 4 إلى 6 هاشتاجات مستهدفة للجمهور المصري الكبار والقطط الكوميدية وموضوع الحلقة (ممنوع #اكسبلور أو #fyp العشوائية!).
4. facebook_reels_hashtags: 3 إلى 5 هاشتاجات مصرية مناسبة لفيسبوك ريلز.

أرجع JSON صالح فقط:
{
  "youtube_tags": ["..."],
  "youtube_hashtags": ["#..."],
  "tiktok_hashtags": ["#..."],
  "facebook_reels_hashtags": ["#..."],
  "helper_pod_notes": ["داليا: ...", "عمر: ...", "نيرة: ..."],
  "seo_rationale_ar": "ليه آدم وفريقه الـ 3 اختاروا التاجات والهاشتاجات دي تحديداً للحلقة دي"
}`;
    const g = await callGeminiCreator(env, seoPrompt, { temperature: 0.45, jsonMode: true, thinkingLevel: 'adaptive', employeeId: 'AGT-08', capability: 'seo_metadata_reasoning', channelId: channel?.id || '' });
    const p = extractJsonSafe(g?.text);
    const normHash = (arr, max) => Array.from(new Set(
      (Array.isArray(arr) ? arr : [])
        .map((x) => String(x || '').trim().replace(/\s+/g, '_'))
        .map((x) => (x.startsWith('#') ? x : `#${x}`))
        .filter((x) => x.length >= 3 && x.length <= 36 && !/^#(اكسبلور|explore|fyp|viral|for_?you)$/i.test(x))
    )).slice(0, max);

    if (p) {
      if (Array.isArray(p.youtube_tags) && p.youtube_tags.length >= 6) {
        mergedTags = Array.from(new Set(p.youtube_tags.map((t) => String(t || '').trim()).filter((t) => t.length >= 2))).slice(0, 14);
      }
      const ytH = normHash(p.youtube_hashtags, 4);
      if (ytH.length >= 3) youtubeHashtags = ytH;
      const tkH = normHash(p.tiktok_hashtags, 6);
      if (tkH.length >= 4) tiktokHashtags = tkH;
      const fbH = normHash(p.facebook_reels_hashtags, 5);
      if (fbH.length >= 3) fbReelsHashtags = fbH;
      if (p.seo_rationale_ar) seoRationaleAr = String(p.seo_rationale_ar).trim();
      if (Array.isArray(p.helper_pod_notes)) helperNotesAr = p.helper_pod_notes.slice(0, 3);
      seoAgentModel = g?.model || 'provider_model_unreported';
    }
  }

  return {
    agent: `AGT-08 آدم (${seoAgentModel})`,
    seo_evidence_source: source,
    helper_pod: TASK_HELPER_PODS.seo_packaging.map((h) => `${h.name_ar} (${h.id})`),
    helper_pod_notes: helperNotesAr,
    live_autocomplete_count: liveSuggestions.size,
    live_autocomplete_samples: Array.from(liveSuggestions).slice(0, 10),
    competitor_videos_scanned: outlierVideos.length,
    top_competitors: outlierVideos.slice(0, 4),
    youtube_tags: mergedTags,
    youtube_tags_chars: mergedTags.join(',').length,
    youtube_hashtags: youtubeHashtags,
    tiktok_hashtags: tiktokHashtags,
    facebook_reels_hashtags: fbReelsHashtags,
    seo_rationale_ar: seoRationaleAr,
  };
}

const AD_UNFRIENDLY_WORDS = [
  'قتل', 'دم', 'انتحار', 'مخدرات', 'سلاح', 'كراهية', 'شتيمة', 'إرهاب',
  'عيال الكلب', 'ابن الكلب', 'ولاد الكلب', 'يا كلب', 'قذر', 'وسخ',
  'suicide', 'gore', 'drugs', 'weapon', 'hate speech', 'nsfw',
];
const KIDS_TRAP_WORDS = [
  'أطفال صغار', 'أغاني أطفال', 'للمدرسة الابتدائية', 'nursery rhyme', 'for toddlers', 'baby songs',
];

// AGT-07 (هاجر): Deterministic + AI 100-Point YPP Monetization & CTR Gatekeeper!
export function runYppMonetizationAudit({ channel, episode, recentTitles = [] }) {
  const checks = [];
  let score = 100;

  const title = String(episode?.title_ar || '');
  const desc = String(episode?.description_ar || '');
  const hook = String(episode?.hook_ar || '');
  const format = String(episode?.format || 'short');
  const scenes = Array.isArray(episode?.script?.scenes) ? episode.script.scenes : [];
  const fullText = [title, desc, hook, ...scenes.map((s) => `${s.voiceover || ''} ${s.character || ''}`)].join(' ');
  const fullLower = fullText.toLowerCase();

  // 1. Originality & Anti-Repetitious Content (YPP Inauthentic Content Gate)
  const isDuplicateTitle = recentTitles.some((t) => t && t.trim() === title.trim());
  const uniqueCharacters = new Set(scenes.map((s) => s.character).filter(Boolean));
  const distinctSceneQueries = new Set(
    scenes.map((s) => (
      s.video_query
      || s.stock_query_en
      || s.flux_prompt_en
      || (s.visual_source === 'motion_board' ? `motion:${s.motion_mode || ''}:${s.surah_ayah_ref || s.on_screen_title_ar || ''}` : '')
    )).filter(Boolean)
  );
  const originalityOk = !isDuplicateTitle && scenes.length >= 3 && distinctSceneQueries.size >= Math.min(3, scenes.length);
  if (!originalityOk) score -= 30;
  checks.push({
    code: 'YPP_ORIGINALITY',
    label_ar: 'الأصالة وعدم التكرار (حماية من رفض Inauthentic Content)',
    passed: originalityOk,
    detail_ar: originalityOk
      ? `سيناريو أصلي بـ ${scenes.length} مشاهد بصرية مختلفة (${uniqueCharacters.size || 1} شخصية متحدثة).`
      : 'يحتاج تنويع عنوان أو مشاهد بصرية مختلفة لكل لقطة عشان يوتيوب ميرفضش الربح.',
  });

  // 2. Made-for-Kids / COPPA Revenue Protection Gate (critical for Zozo Family!)
  const kidsTrapHit = KIDS_TRAP_WORDS.some((w) => fullLower.includes(w));
  const notKidsFlag = (channel?.audience_mode || 'NOT_MADE_FOR_KIDS') === 'NOT_MADE_FOR_KIDS' && !kidsTrapHit;
  if (!notKidsFlag) score -= 25;
  checks.push({
    code: 'COPPA_REVENUE_SAFE',
    label_ar: 'حماية أرباح الكبار (Not Made for Kids — جمهور 25–44 سنة)',
    passed: notKidsFlag,
    detail_ar: notKidsFlag
      ? 'مضبوط Not Made for Kids + أسلوب كوميدي للكبار والعائلة (إعلانات كاملة غير مقيدة!).'
      : 'تحذير: وجود كلمات أطفال قد يفعّل تقييد COPPA ويخفض الأرباح 70%!',
  });

  // 3. Ad-Friendly Advertiser Safety (No Yellow Dollar Icon!)
  const adRiskHit = AD_UNFRIENDLY_WORDS.some((w) => (
    w === 'دم'
      ? /(?:^|[^\u0621-\u064A])(?:[وبفكل]?ال|[وبفكل])?دم(?:$|[^\u0621-\u064A])/.test(fullLower)
      : fullLower.includes(w)
  ));
  if (adRiskHit) score -= 35;
  checks.push({
    code: 'AD_FRIENDLY',
    label_ar: 'ملاءمة المعلنين (ضد العلامة الصفراء Limited Ads)',
    passed: !adRiskHit,
    detail_ar: !adRiskHit ? 'النص نظيف 100% ومناسب لكل المعلنين.' : 'توجد كلمة حساسة قد تسبب علامة صفراء — يجب استبدالها قبل الرفع.',
  });

  // 4. Copyright & Audio Safety (Pixabay commercial license + Gemini original voice)
  const audioSafe = !/copyrighted_music|trending_mp3_ripped/i.test(JSON.stringify(episode?.script || {}));
  if (!audioSafe) score -= 30;
  checks.push({
    code: 'COPYRIGHT_FREE',
    label_ar: 'خلوّ من الكوبيرايت (صوت Gemini أصلي + لقطات مرخّصة تجارياً)',
    passed: audioSafe,
    detail_ar: audioSafe
      ? 'صوت بشري مولّد أصلي + لقطات Pixabay/Pexels مرخّصة للاستخدام التجاري بدون أي Content ID claim.'
      : 'مطلوب إزالة أي موسيقى غير مرخصة.',
  });

  // 5. Retention Pacing & Safe-Zone + Tag Hygiene (No >15 hashtag stuffing!)
  const ytHashtags = episode?.seo?.youtube_hashtags || [];
  const ytTagsChars = Number(episode?.seo?.youtube_tags_chars || 0);
  const hookWords = hook.trim().split(/\s+/).filter(Boolean).length;
  const pacingOk = hookWords >= 3 && hookWords <= 18 && ytHashtags.length <= 6 && ytTagsChars <= 490;
  if (!pacingOk) score -= 15;
  checks.push({
    code: 'RETENTION_SEO_HYGIENE',
    label_ar: 'إيقاع الهوك والـ Safe Zone ونظافة التاجات (<500 حرف و≤5 هاشتاجات)',
    passed: pacingOk,
    detail_ar: pacingOk
      ? `هوك مشدود (${hookWords} كلمات) + ${ytHashtags.length} هاشتاجات نظيفة (${ytTagsChars} حرف تاجات) + ترجمة داخل الـ Safe Zone.`
      : 'اضبط طول الهوك أو قلّل عدد الهاشتاجات في الوصف عن 6.',
  });

  // 6. Format vs Actual Script Duration Gate (Blocks 16s 4-sentence scripts from being labeled 'long' 16:9!)
  const totalVoWords = scenes.reduce((acc, s) => acc + String(s?.voiceover || '').trim().split(/\s+/).filter(Boolean).length, 0);
  const formatDurationOk = format !== 'long' || totalVoWords >= 85;
  if (!formatDurationOk) score -= 25;
  checks.push({
    code: 'FORMAT_DURATION_FIT',
    label_ar: 'تطابق الفورمات مع المدة الحقيقية للسكريبت (منع فيديو long مدته 16 ثانية)',
    passed: formatDurationOk,
    detail_ar: formatDurationOk
      ? `تطابق سليم (${format} بـ ${totalVoWords} كلمة متوقعة ~${Math.max(8, Math.round(totalVoWords / 2.5))} ثانية).`
      : `خلل: مختار format=long لكن السكريبت ${totalVoWords} كلمة فقط (~${Math.max(5, Math.round(totalVoWords / 2.5))} ثانية) — يجب تحويله لـ short أو توسعته قبل الريندر!`,
  });

  // 7. Egyptian Comedy Identity Guard for Zozo (Blocks formal Fusha textbook titles & Gulf dialect drift!)
  const isZozoChannel = channel?.id === 'zozo_crew';
  const fushaTitleHit = isZozoChannel && /^(?:كيف\s+(?:تتجنب|تدير|تؤثر|توفر|تتعامل|تحافظ)|استراتيجيات|نصائح\s+ل|إدارة\s+الميزانية|دليل\s+شامل)/i.test(title);
  const gulfDriftHit = isZozoChannel && /(?:وش\s+تسوي|راعي\s+البيت|بساس|بالرياض|وش\s+ذا|ليه\s+كذا|يا\s+ولد\s+العم)/i.test(`${title} ${fullText}`);
  const egyptianIdentityOk = !fushaTitleHit && !gulfDriftHit;
  if (!egyptianIdentityOk) score -= 20;
  checks.push({
    code: 'EGYPTIAN_IDENTITY',
    label_ar: 'هوية القناة المصرية الكوميدية (منع عناوين الفصحى الجامدة أو تشتيت اللهجة)',
    passed: egyptianIdentityOk,
    detail_ar: egyptianIdentityOk
      ? 'العنوان والحوار بالعامية المصرية الطبيعية 100%.'
      : (fushaTitleHit
          ? 'العنوان بصيغة فصحى/مقالات رسمية («كيف تتجنب/تدير...») — يجب إعادة كتابته بالعامية المصرية الكوميدية فوراً!'
          : 'رُصدت كلمات بلهجة غير مصرية — يجب الالتزام بالعامية المصرية 100% لقناة عائلة زوزو!'),
  });

  // 8. Channel Country / YPP Account Readiness Notice (non-blocking warning on video, surfaced clearly!)
  const countryReady = Boolean(channel?.country_code && channel.country_code.length === 2 && channel.ypp_status !== 'country_pending_then_grow_to_1000');
  checks.push({
    code: 'CHANNEL_YPP_SETTINGS',
    label_ar: 'إعدادات دولة الإقامة وتفعيل عدّاد YPP في القناة',
    passed: countryReady,
    detail_ar: countryReady
      ? `الدولة مضبوطة (${channel.country_code}) وعدّاد الأرباح نشط.`
      : 'ملاحظة على إعدادات القناة: اضبط Country of Residence = Egypt في YouTube Studio لتفعيل عداد الأرباح.',
  });

  score = Math.max(0, Math.min(100, score));
  const verdict = score >= 85 ? 'MONETIZATION_SAFE' : (score >= 65 ? 'NEEDS_AUTO_FIX' : 'BLOCKED_YPP_RISK');
  const badge_ar = verdict === 'MONETIZATION_SAFE'
    ? 'أخضر — جاهز داخلياً وفق فحص السياسات (تقييم استرشادي فقط وليس ضمان YPP رسمي) ✅'
    : verdict === 'NEEDS_AUTO_FIX'
      ? 'أصفر — يحتاج تعديل سريع قبل الرفع ⚠️'
      : 'أحمر — مرفوض حفاظاً على سلامة القناة 🚫';

  // Content-driven audience classification (Audit #15): derived from actual script features, never blind assumption!
  const adultThemesRe = /(?:مصاريف|إيجار|فواتير|شغل|مرتب|دليفري|مطبخ|ساعة ٣|التلاجة|غلاء|توفير|ضغط|عربية|قهوة|شاي|صاحب البيت)/i;
  const contentAudienceClass = kidsTrapHit
    ? 'MADE_FOR_KIDS_RISK_DETECTED'
    : (adultThemesRe.test(fullText) ? 'GENERAL_ADULT_COMEDY_NOT_MADE_FOR_KIDS' : 'GENERAL_FAMILY_AUDIENCE_REVIEW_RECOMMENDED');

  return {
    agent: 'AGT-07 هاجر (Internal Policy Readiness Screener — Non-Guarantee)',
    score,
    verdict,
    badge_ar,
    advisory_only: true,
    ypp_official_guarantee: false,
    disclaimer_ar: 'تقييم جاهزية داخلي استرشادي فقط — لا يضمن القبول الرسمي في برنامج شركاء يوتيوب (YPP) أو تفعيل الأرباح، والقرار النهائي حصري لسياسات مراجعة YouTube.',
    content_audience_classification: contentAudienceClass,
    can_auto_publish: verdict === 'MONETIZATION_SAFE',
    format,
    checks,
  };
}

// AGT-13 (نادية): Algorithm Cohesion, Dialect & Audience Identity Strategist
// Locks Egyptian Arabic identity 100% for Zozo Crew while keeping directing & content choices 100% autonomous!
export function evaluateAlgorithmAudienceFit({ channel, proposedDialect = 'egyptian', format = 'short', topicAr = '' }) {
  const subs = Number(channel?.subscribers || 0);
  const countryCode = String(channel?.country_code || 'EG').toUpperCase();
  const primaryDialect = channel?.id === 'zozo_crew'
    ? 'egyptian'
    : (String(channel?.default_dialect || 'egyptian').toLowerCase() === 'gulf' ? 'gulf' : 'egyptian');
  const reqDialect = String(proposedDialect || primaryDialect).toLowerCase() === 'gulf' ? 'gulf' : 'egyptian';

  const sameDialect = reqDialect === primaryDialect;
  const enforceEgyptian = channel?.id === 'zozo_crew' && reqDialect !== 'egyptian';
  const microChannelRisk = enforceEgyptian || (subs < 1000 && !sameDialect);
  const score = sameDialect ? 100 : (microChannelRisk ? 38 : 74);
  let approvedDialect = reqDialect;
  let overridden = false;
  let reasonAr = sameDialect
    ? `متوافق 100% مع الهوية المصرية للقناة — مع حرية إخراج كاملة للفريق في الأسلوب والقصة.`
    : `تغيير اللهجة إلى ${reqDialect} يشتّت هوية القناة المصرية وخوارزمية المقترحات.`;

  if (microChannelRisk) {
    approvedDialect = primaryDialect;
    overridden = true;
    reasonAr = `قرار نادية (AGT-13): التزام تام بالعامية المصرية 100% لقناة «عائلة زوزو» (منع أي تشتيت للهجة) مع إطلاق الحرية الكاملة للفريق في اختيار الفكرة وأسلوب الإخراج.`;
  }

  return {
    agent: 'AGT-13 نادية (Algorithm & Audience Strategist)',
    channel_country: countryCode,
    subscribers: subs,
    requested_dialect: reqDialect,
    approved_dialect: approvedDialect,
    overridden,
    cohesion_score: score,
    verdict: overridden ? 'PROTECTED_BY_NADIA' : 'ALGORITHM_COHESIVE',
    reason_ar: reasonAr,
    format,
    topic_preview: String(topicAr || '').slice(0, 60),
  };
}

export function computeYppProgress(channel) {
  const subs = Number(channel?.subscribers || 0);
  const hours = Number(channel?.watch_hours_28d || 0);
  const shortsViews = Number(channel?.views_28d || 0);
  return {
    tier1_fan_funding: {
      subs_current: subs, subs_target: 500, subs_pct: Math.min(100, Math.round((subs / 500) * 1000) / 10),
      hours_current: hours, hours_target: 3000, hours_pct: Math.min(100, Math.round((hours / 3000) * 1000) / 10),
      shorts_current: shortsViews, shorts_target: 3000000, shorts_pct: Math.min(100, Math.round((shortsViews / 3000000) * 10000) / 100),
    },
    tier2_full_ad_revenue: {
      subs_current: subs, subs_target: 1000, subs_pct: Math.min(100, Math.round((subs / 1000) * 1000) / 10),
      hours_current: hours, hours_target: 4000, hours_pct: Math.min(100, Math.round((hours / 4000) * 1000) / 10),
      shorts_current: shortsViews, shorts_target: 10000000, shorts_pct: Math.min(100, Math.round((shortsViews / 10000000) * 10000) / 100),
    },
  };
}

export function resolveYouTubeOAuthCredentials(env, channelId = 'zozo_crew') {
  const ch = String(channelId || 'zozo_crew').trim().toLowerCase();
  if (ch === 'tamanina_space') {
    // Strict channel isolation: NEVER fall back to Zozo's YOUTUBE_REFRESH_TOKEN!
    return {
      clientId: String(env?.TAMANINA_YOUTUBE_CLIENT_ID || env?.YOUTUBE_CLIENT_ID || '').trim(),
      clientSecret: String(env?.TAMANINA_YOUTUBE_CLIENT_SECRET || env?.YOUTUBE_CLIENT_SECRET || '').trim(),
      refreshToken: String(env?.TAMANINA_YOUTUBE_REFRESH_TOKEN || '').trim(),
      expectedYtChannelId: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
      source: 'env_tamanina',
    };
  }
  if (ch === 'zozo_crew') {
    return {
      clientId: String(env?.YOUTUBE_CLIENT_ID || '').trim(),
      clientSecret: String(env?.YOUTUBE_CLIENT_SECRET || '').trim(),
      refreshToken: String(env?.YOUTUBE_REFRESH_TOKEN || '').trim(),
      expectedYtChannelId: 'UCVoin1SjeWKxNMf4RGuq7PA',
      source: 'env_zozo',
    };
  }
  const prefix = ch.replace(/[^a-z0-9]+/g, '_').toUpperCase();
  return {
    clientId: String(env?.[`${prefix}_YOUTUBE_CLIENT_ID`] || env?.YOUTUBE_CLIENT_ID || '').trim(),
    clientSecret: String(env?.[`${prefix}_YOUTUBE_CLIENT_SECRET`] || env?.YOUTUBE_CLIENT_SECRET || '').trim(),
    refreshToken: String(env?.[`${prefix}_YOUTUBE_REFRESH_TOKEN`] || '').trim(),
    expectedYtChannelId: '',
    source: 'env_dynamic',
  };
}

/**
 * Universal multi-channel YouTube OAuth resolver:
 * 1) Checks AES-256-GCM encrypted D1 `studio_resources` (`provider='youtube_oauth'`, dedicated to `channelId`) FIRST,
 *    so ANY channel connected from the Dashboard works immediately without manual GitHub/Cloudflare secrets!
 * 2) Falls back cleanly to static env secrets (`TAMANINA_YOUTUBE_*` / `YOUTUBE_*`) so Zozo & Tamanina remain 100% protected.
 */
export async function resolveYouTubeOAuthCredentialsAsync(env, channelId = 'zozo_crew') {
  const ch = String(channelId || 'zozo_crew').trim();
  const db = env?.DB;
  if (db) {
    try {
      const rows = (await db.prepare(
        `SELECT encrypted_credentials, assigned_channels_json FROM studio_resources
         WHERE provider = 'youtube_oauth' AND enabled = 1 ORDER BY updated_at DESC`,
      ).all().catch(() => ({ results: [] }))).results || [];
      for (const row of rows) {
        let assigned = [];
        try { assigned = JSON.parse(row.assigned_channels_json || '[]'); } catch (_) {}
        if (!Array.isArray(assigned) || !assigned.includes(ch)) continue;
        const { decryptCredentialsServerSide } = await import('./_resource-manager.js');
        const creds = await decryptCredentialsServerSide(env, row.encrypted_credentials || '');
        const rtok = String(creds?.refresh_token || '').trim();
        const cid = String(creds?.client_id || env?.TAMANINA_YOUTUBE_CLIENT_ID || env?.YOUTUBE_CLIENT_ID || '').trim();
        const csec = String(creds?.client_secret || env?.TAMANINA_YOUTUBE_CLIENT_SECRET || env?.YOUTUBE_CLIENT_SECRET || '').trim();
        if (cid && csec && rtok) {
          return {
            clientId: cid,
            clientSecret: csec,
            refreshToken: rtok,
            expectedYtChannelId: String(creds?.youtube_channel_id || '').trim(),
            source: 'd1_encrypted_vault',
          };
        }
      }
    } catch (_) {}
  }

  const fallback = resolveYouTubeOAuthCredentials(env, ch);
  if (!fallback.expectedYtChannelId && db) {
    try {
      const row = await db.prepare('SELECT character_bible_json FROM creator_channels WHERE id = ?').bind(ch).first();
      if (row?.character_bible_json) {
        const bible = JSON.parse(row.character_bible_json);
        if (bible?.youtube_channel_id) fallback.expectedYtChannelId = String(bible.youtube_channel_id).trim();
      }
    } catch (_) {}
  }
  return fallback;
}
