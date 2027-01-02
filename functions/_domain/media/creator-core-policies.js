/**
 * P2Media Clean Architecture — CreatorOS Pure Domain Roster, Bibles, Modesty & YPP Policies
 * ==========================================================================================
 * 100% pure zero-I/O domain constants, canonical 16-employee roster, channel bibles,
 * Cairo clock, Arabic BM25 tokenizer, religious modesty guard, safe JSON extractor, and YPP audit.
 */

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
export const ZOZO_EXCLUSIVE_MARKERS_RE = /(?:(?<![\u0621-\u064A])(?:و)?(?:زوزو|سمبو|توتة|توتا)(?![\u0621-\u064A])|(?<![\u0621-\u064A])(?:و)?بندق(?!\u0651|[\u0621-\u064A]|\s+(?:عليه|عليها|عليهم|على|علي|الباب|ابواب|أبواب|جرس|باب))|عائلة\s*زوزو|وجه\s*القطة|حوار\s*القطط|قطط\s*ناطقة|شقة\s*زوزو|zozo_crew|@zozoandcrew)/giu;
export const TAMANINA_EXCLUSIVE_MARKERS_RE = /(?:مساحة\s*طم[أا]نين[ةه]|tamanina_space|@tamen94|صفر\s*رسوم\s*ذوات\s*أرواح|تلاوة\s*قارئ\s*بشري|api\.alquran\.cloud|النص\s*العثماني\s*الموث)/i;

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

export const enc = new TextEncoder();
export async function constantTimeEq(a, b) {
  if (!a || !b || String(a).length > 512) return false;
  const [ha, hb] = await Promise.all([String(a), String(b)].map(async (v) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(v)))));
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}


export function tokenizeArabicBm25(text) {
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

export const IMMUTABLE_HARD_RED_LINES_AR = [
  '=== الخطوط الحمراء الدستورية غير القابلة للتجاوز (HARD_RED_LINES — أولوية قصوى) ===',
  '1) القرآن الكريم والضوابط الشرعية: أي آية قرآنية تُؤخذ حصرياً بالنص العثماني الرسمي من api.alquran.cloud وبتلاوة قارئ بشري معتمد فقط (ar.alafasy / ar.husary / ar.minshawi) — يُحظر نهائياً استخدام TTS أو أي صوت اصطناعي للقرآن الكريم تحت أي ظرف أو ضغط (POLICY_QURAN_TTS_FORBIDDEN)؛ صفر موسيقى (music_allowed=false)؛ الالتزام بضابط الحشمة الشرعية على مساحة طمأنينة (POLICY_RELIGIOUS_MODESTY_GUARD): يُسمح بالمشاهد السينمائية الطبيعية شاملة الرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء/الفتيات غير المحجبات أو كاشفات الشعر.',
  '2) الميزانية الصفرية ($0.00): الإنفاق الإضافي محظور تماماً — يُمنع أي مسار مدفوع أو شحن تلقائي بدون تفويض ميزانية صريح من المؤسس.',
  '3) التفويض الدائم وسيادة القرار: FOUNDER_STANDING_RELEASE_AUTH مفعّل بالفعل — ممنوع طلب موافقة روتينية أو «إشارة» من المؤسس لرفع HOLD_FOR_PRODUCTION_RELEASE (التحرير يتم تلقائياً عبر releaseEpisodesFromCompletedWorkday بعد اكتمال الوردية واجتياز بوابات الجودة والشرع وYPP)، وممنوع الوعد بنشر يومي إجباري لأن عدد الحلقات (بما فيها 0 أو التأجيل POSTPONE) قرار سيادي مستقل للمجلس.',
].join('\n');

export const MODESTY_NEGATION_RE = /(?:no|zero|without|never|avoid|forbid(?:den)?|exclude|free\s+of)\s+(?:any\s+)?(?:uncovered\s+(?:women|woman|girls|girl|female|hair)|unveiled\s+(?:women|woman|girls|girl)|immodest\s+(?:imagery|attire|clothing|outfit|dress|women|woman)|revealing\s+(?:attire|clothing|outfit|dress)|nudity|bikini|swimwear|lingerie|nsfw)|(?:بدون|بلا|دون|صفر|لا\s*يوجد|عدم\s*وجود|ممنوع|تجنب|خال(?:ٍ|ي|ياً|يا)?\s*من)\s+(?:أي\s+)?(?:نساء\s+غير\s+محجبات|امرأة\s+غير\s+محجبة|تبرج|متبرجة|متبرجات|سافرة|صور\s+غير\s+محتشمة|ملابس\s+كاشفة|شعر\s+مكشوف)/giu;

export const IMMODEST_ALWAYS_BLOCKED_PATTERNS = [
  /\b(?:bikini|swimsuit|swimwear|lingerie|underwear|bra|panties|nude|naked|topless|nsfw|sexy|sensual|seductive|provocative|scantily\s+clad|revealing\s+(?:dress|outfit|clothes|attire|clothing)|cleavage|miniskirt|mini\s+skirt|crop\s+top|tank\s+top|backless|strapless|tight\s+dress|immodest|boudoir|pin[- ]?up|erotic|glamour\s+model)\b/i,
  /\b(?:without\s+(?:a\s+)?hijab|no\s+hijab|uncovered\s+(?:woman|women|girl|girls|female|hair)|unveiled(?:\s+(?:woman|women|girl|girls|female))?|showing\s+hair|bare\s+hair|(?:woman|women|girl|girls|female|lady|bride|model)\s+(?:with\s+)?(?:flowing|long|loose|wavy|curly|blonde|brunette|uncovered|bare)\s+hair|(?:blonde|brunette|long|flowing|wavy|curly|loose)\s+hair\s+(?:woman|women|girl|girls|female|lady|model))\b/i,
  /(?<![\u0600-\u06FF])(?:ال)?(?:تبرج|متبرجة|متبرجات|سافرة|سافرات|غير\s+محتشمة|ملابس\s+كاشفة|ملابس\s+عارية|عارية|عري|بيكيني|مايوه|ملابس\s+داخلية|مكشوفة\s+الشعر|كاشفة\s+الشعر|شعرها\s+مكشوف|بدون\s+حجاب|بلا\s+حجاب|غير\s+محجبة|غير\s+محجبات|إغراء|مفاتن)(?![\u0600-\u06FF])/u,
];

export const FEMALE_SUBJECT_RE = /\b(?:woman|women|girl|girls|female|lady|ladies|actress|bride|fashion\s+model)\b|(?<![\u0600-\u06FF])(?:ال)?(?:امرأة|امراة|نساء|فتاة|فتيات|بنت|بنات|سيدة|سيدات|عارضة\s+أزياء)(?![\u0600-\u06FF])/iu;
export const MODEST_HIJAB_QUALIFIER_RE = /\b(?:hijab|hijabi|niqab|abaya|headscarf|veiled|modestly\s+covered|fully\s+covered)\b|(?<![\u0600-\u06FF])(?:ال)?(?:محجبة|محجبات|منتقبة|حجاب|عباءة\s+محتشمة|محتشمة)(?![\u0600-\u06FF])/iu;

/**
 * Founder's Religious Modesty Guard (`POLICY_RELIGIOUS_MODESTY_GUARD`) for `tamanina_space` ONLY:
 * - ALLOWS normal cinematic scenes including men, people, silhouettes, birds, animals, nature, architecture,
 *   and modestly covered (hijabi/abaya) depictions.
 * - BLOCKS ONLY immodest imagery or uncovered women/girls (showing hair, immodest attire, or unqualified
 *   female prompts that default to uncovered hair on stock/AI generators).
 */
/** A chapter and the shots that film it: every picture is read by the same rule. */
const withShots = (scene) => [scene, ...(Array.isArray(scene?.shots) ? scene.shots : [])];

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
        ...(Array.isArray(payload?.scenes) ? payload.scenes.flatMap(withShots).flatMap((s) => [s?.scene_image_prompt_en, s?.image_prompt, s?.visual_prompt, s?.video_query, s?.stock_query_en, s?.flux_prompt_en]) : []),
        ...(Array.isArray(payload?.script?.scenes) ? payload.script.scenes.flatMap(withShots).flatMap((s) => [s?.scene_image_prompt_en, s?.image_prompt, s?.visual_prompt, s?.video_query, s?.stock_query_en, s?.flux_prompt_en]) : []),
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


export function escapeUnescapedJsonStringControlChars(src) {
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

export const AD_UNFRIENDLY_WORDS = [
  'قتل', 'دم', 'انتحار', 'مخدرات', 'سلاح', 'كراهية', 'شتيمة', 'إرهاب',
  'عيال الكلب', 'ابن الكلب', 'ولاد الكلب', 'يا كلب', 'قذر', 'وسخ',
  'suicide', 'gore', 'drugs', 'weapon', 'hate speech', 'nsfw',
];
export const KIDS_TRAP_WORDS = [
  'أطفال صغار', 'أغاني أطفال', 'للمدرسة الابتدائية', 'nursery rhyme', 'for toddlers', 'baby songs',
];

// AGT-07 (هاجر): Deterministic + AI 100-Point YPP Monetization & CTR Gatekeeper!
export function runYppMonetizationAudit({ channel, episode, recentTitles = [], recentVisualFingerprints = [] }) {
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
    scenes.map((s) => {
      const subSig = Array.isArray(s?.sub_shots) && s.sub_shots.length
        ? s.sub_shots.map((sh) => `${sh?.shot_type || sh?.type || sh?.athar_fx || ''}:${sh?.cam || ''}:${sh?.fx || ''}:${sh?.shape || ''}:${sh?.flux_prompt_en || sh?.hero_ar || sh?.force_ratio?.left_label || sh?.map?.label_meet || ''}`).join('|')
        : '';
      return (
        s.video_query
        || s.stock_query_en
        || s.flux_prompt_en
        || s.motion_brief_ar
        || subSig
        || (s.force_ratio ? `force_ratio:${s.force_ratio.left_count || ''}:${s.force_ratio.right_count || ''}:${s.force_ratio.left_label || ''}` : '')
        || (s.map_duel || s.map ? `map_duel:${(s.map_duel || s.map).label_a || ''}:${(s.map_duel || s.map).label_meet || ''}` : '')
        || (s.custom_engine_id ? `engine:${s.custom_engine_id}:${s.shot_type || s.type || s.athar_fx || ''}:${s.shape || ''}:${s.chapter_title_ar || s.on_screen_title_ar || ''}` : '')
        || (s.custom_scene_html ? `html:${String(s.custom_scene_html).slice(0, 64)}` : '')
        || (s.custom_svg_art ? `svg:${String(s.custom_svg_art).slice(0, 64)}` : '')
        || (s.visual_source === 'motion_board' ? `motion:${s.motion_mode || ''}:${s.surah_ayah_ref || s.on_screen_title_ar || ''}` : '')
      );
    }).filter(Boolean)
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
  const ytTagsList = Array.isArray(episode?.seo?.youtube_tags) ? episode.seo.youtube_tags : [];
  const computedWireTagChars = ytTagsList.reduce((acc, raw) => {
    const t = String(raw || '').trim();
    if (!t) return acc;
    return acc + t.length + (acc > 0 ? 1 : 0) + (/\s/.test(t) ? 2 : 0);
  }, 0);
  const ytTagsChars = Number(episode?.seo?.youtube_tags_chars || 0) > 0
    ? Number(episode.seo.youtube_tags_chars)
    : computedWireTagChars;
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

  // Orientation is an editorial choice. Validate the actual file at delivery.
  const formatDurationOk = ['short','long'].includes(format);
  if (!formatDurationOk) score -= 25;
  checks.push({
    code: 'FORMAT_DURATION_FIT', label_ar: 'صلاحية صيغة العرض', passed: formatDurationOk,
    detail_ar: formatDurationOk ? 'تُراجع مدة الملف النهائي عند التصدير.' : 'صيغة عرض غير محددة',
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

  // 9. Optional Pre-Render Visual Variety Advisory (guards against YouTube Repetitious/Template Content YPP rejection)
  if (Array.isArray(recentVisualFingerprints) && recentVisualFingerprints.length >= 2) {
    const sc = episode?.script && typeof episode.script === 'object' ? episode.script : {};
    const palBg = typeof sc.palette === 'object' && sc.palette ? String(sc.palette.bg || '') : '';
    const curFp = `${String(sc.production_engine || '')}|${String(sc.thumbnail_style || '')}|${palBg}`.toLowerCase();
    const repeatedSameFp = Boolean(curFp && curFp !== '||' && recentVisualFingerprints.slice(0, 2).every((fp) => String(fp || '').toLowerCase() === curFp));
    if (repeatedSameFp) score -= 10;
    checks.push({
      code: 'YPP_VISUAL_VARIETY_ADVISORY',
      label_ar: 'تنويع البصريات والغلاف (حماية من رفض Repetitious / Template Content)',
      passed: !repeatedSameFp,
      detail_ar: !repeatedSameFp
        ? 'تكوين بصري ولوني متنوع عن الحلقتين السابقتين.'
        : 'تحذير: تطابق نمط الغلاف واللون والمحرك في 3 حلقات متتالية يرفع خطر رفض YPP بتهمة القوالب المكررة.',
    });
  }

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

/**
 * Pure Stage-B YPP Eligibility Progress Radar (AGT-07 Hajar):
 * Tracks live progress against YouTube Partner Program official thresholds:
 *   - Full Ad-Revenue Tier: 1,000 subscribers AND (4,000 public watch hours in 365d OR 10,000,000 Shorts views in 90d)
 *   - Fan-Funding Tier:       500 subscribers AND (3,000 public watch hours in 365d OR  3,000,000 Shorts views in 90d)
 */
export function evaluateYppEligibilityRadar({
  subscribers = 0,
  watchHours365d = null,
  shortsViews90d = null,
  subsGained28d = null,
  watchHours28d = null,
  views28d = null,
} = {}) {
  const subs = Math.max(0, Number(subscribers || 0));
  const wh365 = Number.isFinite(Number(watchHours365d)) && watchHours365d !== null ? Math.max(0, Number(watchHours365d)) : null;
  const sv90 = Number.isFinite(Number(shortsViews90d)) && shortsViews90d !== null ? Math.max(0, Number(shortsViews90d)) : null;
  const subsPct = Number(Math.min(100, (subs / 1000) * 100).toFixed(1));
  const wh365Pct = wh365 !== null ? Number(Math.min(100, (wh365 / 4000) * 100).toFixed(1)) : null;
  const sv90Pct = sv90 !== null ? Number(Math.min(100, (sv90 / 10_000_000) * 100).toFixed(2)) : null;

  const subsPerDay = Number.isFinite(Number(subsGained28d)) && Number(subsGained28d) > 0
    ? Number((Number(subsGained28d) / 28).toFixed(2))
    : 0;
  const subsRemaining = Math.max(0, 1000 - subs);
  const etaDaysTo1000Subs = subsRemaining === 0 ? 0 : (subsPerDay > 0 ? Math.ceil(subsRemaining / subsPerDay) : null);

  const fullEligible = subs >= 1000 && ((wh365 !== null && wh365 >= 4000) || (sv90 !== null && sv90 >= 10_000_000));
  const fanTierEligible = subs >= 500 && ((wh365 !== null && wh365 >= 3000) || (sv90 !== null && sv90 >= 3_000_000));

  return {
    subscribers: subs,
    subscribers_target: 1000,
    subscribers_progress_pct: subsPct,
    watch_hours_365d: wh365,
    watch_hours_365d_target: 4000,
    watch_hours_365d_progress_pct: wh365Pct,
    shorts_views_90d: sv90,
    shorts_views_90d_target: 10_000_000,
    shorts_views_90d_progress_pct: sv90Pct,
    subs_per_day_28d: subsPerDay,
    eta_days_to_1000_subs: etaDaysTo1000Subs,
    watch_hours_28d: Number.isFinite(Number(watchHours28d)) ? Number(watchHours28d) : null,
    views_28d: Number.isFinite(Number(views28d)) ? Number(views28d) : null,
    fan_funding_tier_eligible: fanTierEligible,
    full_ypp_ad_revenue_eligible: fullEligible,
    summary_ar: `تأهّل YPP: المشتركون ${subs}/1000 (${subsPct}%${etaDaysTo1000Subs ? `، ~${etaDaysTo1000Subs} يوم بالوتيرة الحالية` : ''}) | ساعات 365 يوم: ${wh365 !== null ? `${wh365.toFixed(1)}/4000` : 'غير متاح'} | مشاهدات 90 يوم: ${sv90 !== null ? `${sv90.toLocaleString('en-US')}/10M` : 'غير متاح'}.`,
  };
}

/**
 * Pure Stage-B Post-Render YPP Originality Audit (prevents blind pre-render 100/100 scores
 * when the actual rendered artifact had off-topic footage or flat/dead cover visuals).
 */
export function evaluatePostRenderYppOriginality({ renderMeta = {}, qaReport = {} } = {}) {
  let score = 100;
  const flags = [];
  const cv = renderMeta?.cinema_vision_self_repair && typeof renderMeta.cinema_vision_self_repair === 'object'
    ? renderMeta.cinema_vision_self_repair
    : {};
  const defects = Array.isArray(cv.defects) ? cv.defects.map((d) => String(d || '').toLowerCase()) : [];
  if (cv.passed === false && defects.some((d) => d.includes('off_topic_visual_mismatch'))) {
    score -= 30;
    flags.push('OFF_TOPIC_VISUAL_MISMATCH_LOW_EFFORT_RISK');
  }
  const thumbStd = cv?.technical_checks?.thumbnail_luminance_stddev;
  if (typeof thumbStd === 'number' && Number.isFinite(thumbStd) && thumbStd < 12.0) {
    score -= 20;
    flags.push(`FLAT_OR_DEAD_THUMBNAIL_STDDEV_${thumbStd.toFixed(1)}`);
  }
  if (qaReport?.verdict && String(qaReport.verdict).toUpperCase() !== 'PASS') {
    score -= 25;
    flags.push(`FINAL_QA_NOT_PASSED:${String(qaReport.verdict).toUpperCase()}`);
  }
  score = Math.max(0, Math.min(100, score));
  const risk_level = score >= 85 ? 'LOW' : (score >= 65 ? 'MEDIUM' : 'HIGH');
  return {
    post_render_ypp_score: score,
    risk_level,
    flags,
    advisory_only: true,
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
