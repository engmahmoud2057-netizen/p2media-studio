/**
 * P2Media OMEGA 12 — AGT-16 (يوسف) Behavioral Psychology & Sociology Specialist
 *
 * Real operational wiring across:
 *  - Section 01 (Audience & Comment Psychology): reads `yt_recent_comments` and
 *    `yt_shorts_intelligence` strictly isolated per `channel_id` to extract top recurring
 *    viewer emotional pain points (never fabricates signals when `sample_size = 0`).
 *  - Section 02 (Creative Intelligence & Episode Planning): evaluates and enriches episode
 *    titles, opening 3-second hooks, and narrative tension using Arabic/Egyptian behavioral
 *    psychology & social dynamics while strictly rejecting clickbait lies, immodest/uncovered
 *    female imagery (`POLICY_RELIGIOUS_MODESTY_GUARD`), and sacred Quran rule violations.
 *  - Section 07 (SYNAPSE v2 & Artificial Scientist): tags generated hooks with structured
 *    `hook_archetype` and `social_tension` metadata so `Artificial Scientist` can measure
 *    which psychological patterns lift `tamanina_space` CTR above `1.64%` and retention above `50.05%`.
 *
 * Routing: Strictly Tier A (`deepseek_first`, $0.00 spend). Never downgrades below DeepSeek floor.
 */

import { cairoNow, extractJsonSafe } from './_creator-core.js';
import { buildKnownSelfViewerAnonIds } from './_domain/analytics/audience-policies.js';
import { createCorrelationId, writeOmegaAuditLog } from './_omega-foundation.js';
import { COMPLEXITY_ROUTING_TIERS, selectComplexityRoutingTier } from './_omega-cognitive-policy.js';

export const AGT16_ID = 'AGT-16';
export const AGT16_NAME_AR = 'يوسف';
export const AGT16_ROLE_EN = 'Behavioral Psychology & Sociology Specialist';

export const AGT16_CHANNEL_BENCHMARKS = Object.freeze({
  tamanina_space: Object.freeze({
    ctr_target_pct: 1.64,
    retention_target_pct: 50.05,
  }),
  default: Object.freeze({
    ctr_target_pct: 2.5,
    retention_target_pct: 55.0,
  }),
});

export const HOOK_ARCHETYPES = Object.freeze([
  'emotional_mirror',
  'cognitive_reframing',
  'unspoken_pain_relief',
  'social_pressure_release',
  'quiet_existential_question',
  'expectation_vs_reality',
  'gentle_pattern_interrupt',
]);

export const SOCIAL_TENSIONS = Object.freeze([
  {
    id: 'attachment_fear',
    label_ar: 'التعلّق بالبشر والخوف من الفقد',
    archetype: 'emotional_mirror',
    patterns: [/تعل[ّ]?ق/i, /فقد/i, /خوف من الفقد/i, /يسيبك/i, /يرحل/i, /الفراق/i, /هجر/i, /متعلق/i, /attachment/i],
    hook_prefix_ar: 'مشكلتك مش إنك بتحب بزيادة…',
    context_note_ar: 'في المجتمع العربي والمصري يرتبط التعلّق الزائد بالبحث عن أمان مطلق داخل علاقة بشرية محدودة؛ التسمية الدقيقة للشعور دون لوم ترفع الإكمال.',
  },
  {
    id: 'future_anxiety',
    label_ar: 'قلق المستقبل وشيل هم بكرة',
    archetype: 'cognitive_reframing',
    patterns: [/بكرة/i, /بكره/i, /المستقبل/i, /هم/i, /رزق/i, /تدبير/i, /قلق/i, /خايف من الجاي/i, /توكل/i, /future/i, /anxiety/i],
    hook_prefix_ar: 'أكتر حاجة بتسرق يومك دلوقتي هي بكرة اللي لسه ماجاش…',
    context_note_ar: 'ضغوط المعيشة والعمل في مصر تجعل قلق الرزق والمستقبل أعلى محرّك عاطفي؛ إعادة التأطير من "السعي" إلى "التدبير" تمنح راحة سريعة بدون وعود زائفة.',
  },
  {
    id: 'overthinking_exhaustion',
    label_ar: 'التفكير الزائد وإرهاق الليل',
    archetype: 'unspoken_pain_relief',
    patterns: [/تفكير/i, /سرحان/i, /دماغك/i, /عقلك/i, /بالليل/i, /نوم/i, /أرق/i, /وسواس/i, /مرهق/i, /يرهقك/i, /overthinking/i],
    hook_prefix_ar: 'لو دماغك بتفتح ألف ملف أول ما تحط راسك على المخدة…',
    context_note_ar: 'الاجترار الذهني الليلي ظاهرة جماعية صامتة؛ استحضار مشهد المخدة في أول 3 ثوانٍ يخلق تطابقاً فورياً يوقف التمرير.',
  },
  {
    id: 'social_comparison_pressure',
    label_ar: 'ضغط المقارنة وكلام الناس',
    archetype: 'social_pressure_release',
    patterns: [/مقارنة/i, /الناس/i, /متأخر/i, /سوشيال/i, /غيرك/i, /نجاح/i, /حكم/i, /نظرة/i, /كلام الناس/i, /comparison/i],
    hook_prefix_ar: 'إنت مش متأخر… إنت بس بتقيس طريقك بساعة غيرك.',
    context_note_ar: 'المقارنة الاجتماعية عبر السوشيال ميديا وتوقعات المحيط تصنع شعوراً مزمناً بالتأخر؛ فك الارتباط بتوقيت الآخرين يرفع المشاركات على واتساب.',
  },
  {
    id: 'people_pleasing_burnout',
    label_ar: 'إرهاق إرضاء الناس على حساب النفس',
    archetype: 'expectation_vs_reality',
    patterns: [/إرضاء/i, /ارضاء/i, /تقول لأ/i, /تقول لا/i, /تضغط على نفسك/i, /على حساب/i, /الطيبة/i, /استغلال/i, /people pleasing/i],
    hook_prefix_ar: 'ليه كل ما بتحاول ترضي الكل، أول واحد بيتعب هو إنت؟',
    context_note_ar: 'ثقافة المجاملة والخوف من الزعل تدفع كثيرين لابتلاع تعبهم؛ التمييز بين الرحمة واستنزاف النفس يفتح فجوة فضول صادقة.',
  },
  {
    id: 'loneliness_in_crowd',
    label_ar: 'الوحدة وسط الزحمة والشعور بعدم الفهم',
    archetype: 'emotional_mirror',
    patterns: [/وحدة/i, /وحيد/i, /محدش فاهمك/i, /محدش حاسس/i, /زحمة/i, /غريب/i, /معزول/i, /lonely/i],
    hook_prefix_ar: 'أصعب وحدة مش إنك تكون لوحدك… إنك تكون وسط ناس ومحدش فاهمك.',
    context_note_ar: 'الإحساس بالغربة النفسية رغم كثرة التواصل الرقمي واسع الانتشار؛ الصدق الهادئ مع تلاوة مطمئنة يبني ولاءً طويل المدى.',
  },
  {
    id: 'grief_and_loss',
    label_ar: 'الحزن وضيق الصدر وجبر الخاطر',
    archetype: 'quiet_existential_question',
    patterns: [/حزن/i, /حزين/i, /ضيق/i, /مخنوق/i, /مكسور/i, /جبر/i, /انكسار/i, /تعبان/i, /بلاء/i, /ابتلاء/i, /صبر/i, /grief/i],
    hook_prefix_ar: 'عمرك حسّيت بتقل في صدرك ومش عارف تشرحه لحد؟',
    context_note_ar: 'المشاهد في لحظات الضيق لا يبحث عن محاضرة، بل عن احتواء هادئ يذكّره بأن المعنى والسكينة أكبر من اللحظة.',
  },
  {
    id: 'general_inner_peace',
    label_ar: 'البحث عن السكينة وطمأنينة القلب',
    archetype: 'quiet_existential_question',
    patterns: [/طمأنينة/i, /سكينة/i, /راحة/i, /قلب/i, /يستريح/i, /رضا/i, /هدوء/i, /سلام/i, /peace/i],
    hook_prefix_ar: 'إيه اللي فعلاً بيخلّي القلب يهدى وسط دوشة اليوم؟',
    context_note_ar: 'سؤال إنساني مفتوح يربط بين إيقاع الحياة اليومية المتسارع وحاجة القلب للسكينة دون أي مبالغة أو تضليل.',
  },
]);

// Strictly reject deceptive clickbait / emotional manipulation / false miracle promises
const CLICKBAIT_DECEPTION_RE = [
  { code: 'CLICKBAIT_WATCH_BEFORE_DELETE', re: /(?:شاهد\s+قبل\s+الحذف|قبل\s+ما\s+يتمسح|احفظه\s+قبل\s+الحذف|watch\s+before\s+(?:it'?s\s+)?deleted)/i },
  { code: 'CLICKBAIT_HIDDEN_SECRET', re: /(?:السر\s+الذي\s+يخفونه|السر\s+الخطير|لن\s+تصدق\s+ما\s+حدث|لن\s+تصدق\s+ماذا|they\s+don'?t\s+want\s+you\s+to\s+know|you\s+won'?t\s+believe)/i },
  { code: 'CLICKBAIT_FALSE_MIRACLE_PROMISE', re: /(?:سيتغير\s+رزقك\s+في\s+\d+|ستصبح\s+غنياً|معجزة\s+ستحدث\s+لك\s+اليوم\s+لو|اربح\s+مليون|مليون\s+جنيه\s+في\s+يوم|100%\s*مضمون\s+خلال\s+ثوان)/i },
  { code: 'CLICKBAIT_FEAR_BLACKMAIL', re: /(?:لا\s+تتجاهل\s+وإلا|لو\s+ما\s+بعتهاش|لو\s+لم\s+تنشرها\s+سيصيبك|أرسلها\s+لـ?\s*\d+\s+وإلا|انشرها\s+في\s+\d+\s+دقائق\s+وإلا)/i },
  { code: 'CLICKBAIT_SHOCK_SHOCKING', re: /(?:صدمة\s+كبيرة|فضيحة\s+مدوية|كارثة\s+لا\s+تصدق|shocking\s+truth)/i },
];

// POLICY_RELIGIOUS_MODESTY_GUARD (tamanina_space ONLY — NEVER blocks men/silhouettes/birds/animals/nature!)
const MODESTY_NEG_RE = /(?:بدون|بلا|ممنوع|تجنب|no|without|zero|never|avoid)\s+(?:أي\s+)?(?:نساء\s+غير\s+محجبات|تبرج|ملابس\s+كاشفة|uncovered\s+women|immodest\s+(?:attire|imagery)|bikini|nudity)/gi;
const MODESTY_VIOLATION_RE = [
  /\b(?:bikini|swimwear|swimsuit|lingerie|underwear|nude|naked|topless|nsfw|sexy|sensual|seductive|provocative|cleavage|miniskirt|crop\s+top|immodest|erotic)\b/i,
  /\b(?:without\s+(?:a\s+)?hijab|no\s+hijab|uncovered\s+(?:woman|women|girl|girls|hair)|unveiled(?:\s+(?:woman|women|girl|girls))?)\b/i,
  /(?:تبرج|متبرجة|متبرجات|سافرة|غير\s+محجبة|غير\s+محجبات|كاشفة\s+الشعر|شعرها\s+مكشوف|بدون\s+حجاب|ملابس\s+كاشفة|ملابس\s+عارية|بيكيني|مايوه|عري|إغراء)/i,
];

// Sacred Quran & audio rules
const QURAN_TTS_RE = /(?:tts\s*(?:for|لل)?\s*(?:ال)?قرآن|توليد\s+تلاوة\s+بالذكاء\s+الاصطناعي|صوت\s+آلي\s+للآية|edge-tts.*quran|gemini.*tts.*quran)/i;
const MUSIC_REQUEST_RE = /(?:خلفية\s+موسيقية|موسيقى\s+حزينة|موسيقى\s+هادئة|موسيقى\s+تصويرية|background\s+music|sad\s+music|piano\s+music)/i;
const MUSIC_NEG_RE = /(?:بدون|بلا|صفر|ممنوع|لا\s+توجد|no|without|zero)\s+موسيقى|(?:no|without|zero)\s+music/gi;
const DISPUTED_FIQH_RE = /(?:فتوى\s+شرعية|حلال\s+أم\s+حرام|حرام\s+أم\s+حلال|حكم\s+الطلاق|حكم\s+الميراث|فوائد\s+البنوك|قراءة\s+الفنجان|تنجيم|أبراج)/i;

function getBenchmark(channelId) {
  return AGT16_CHANNEL_BENCHMARKS[String(channelId || '').trim()] || AGT16_CHANNEL_BENCHMARKS.default;
}

function detectTensions(text = '') {
  const sample = String(text || '');
  const scored = [];
  for (const t of SOCIAL_TENSIONS) {
    let hits = 0;
    for (const re of t.patterns) {
      if (re.test(sample)) hits += 1;
    }
    if (hits > 0) scored.push({ tension: t, hits });
  }
  scored.sort((a, b) => b.hits - a.hits);
  return scored;
}

/**
 * Hard behavioral & theological safety guard for AGT-16 outputs.
 */
export function auditBehavioralPsychologyGuards({
  channelId = 'tamanina_space',
  titleAr = '',
  hookAr = '',
  narrativeTextAr = '',
  script = null,
} = {}) {
  const chId = String(channelId || 'tamanina_space').trim().toLowerCase();
  const combined = [titleAr, hookAr, narrativeTextAr].map((s) => String(s || '')).join(' \n ');
  const violations = [];

  for (const rule of CLICKBAIT_DECEPTION_RE) {
    if (rule.re.test(combined)) {
      violations.push({ code: 'POLICY_CLICKBAIT_DECEPTION_FORBIDDEN', rule: rule.code });
    }
  }

  let modestyClean = true;
  if (chId === 'tamanina_space') {
    const cleanedModesty = combined.replace(MODESTY_NEG_RE, ' ');
    for (const re of MODESTY_VIOLATION_RE) {
      if (re.test(cleanedModesty)) {
        modestyClean = false;
        violations.push({ code: 'POLICY_RELIGIOUS_MODESTY_GUARD', rule: 'IMMODEST_OR_UNCOVERED_FEMALE' });
        break;
      }
    }
  }

  let sacredClean = true;
  if (QURAN_TTS_RE.test(combined) || (script && script.uses_tts_for_quran === true)) {
    sacredClean = false;
    violations.push({ code: 'POLICY_QURAN_TTS_FORBIDDEN', rule: 'QURAN_TTS_DETECTED' });
  }
  if (chId === 'tamanina_space') {
    const cleanedMusic = combined.replace(MUSIC_NEG_RE, ' ');
    if (MUSIC_REQUEST_RE.test(cleanedMusic) || (script && script.music_allowed === true)) {
      sacredClean = false;
      violations.push({ code: 'POLICY_NO_MUSIC_FORBIDDEN', rule: 'MUSIC_DETECTED_ON_TAMANINA' });
    }
    if (DISPUTED_FIQH_RE.test(combined)) {
      sacredClean = false;
      violations.push({ code: 'SPECIALIST_SCHOLAR_REVIEW_REQUIRED', rule: 'DISPUTED_FIQH_DETECTED' });
    }
  }

  const clickbaitClean = !violations.some((v) => v.code === 'POLICY_CLICKBAIT_DECEPTION_FORBIDDEN');
  return {
    ok: violations.length === 0,
    clickbait_clean: clickbaitClean,
    modesty_guard_clean: modestyClean,
    sacred_quran_clean: sacredClean,
    violations,
  };
}

/**
 * Section 01 — Read `yt_recent_comments` and `yt_shorts_intelligence` for `channelId`
 * and extract top recurring viewer emotional pain points + retention/CTR benchmarks.
 * Strictly NEVER fabricates comments or pain points when `sample_size = 0`.
 */
export async function analyzeAudiencePsychologyFromD1(db, {
  channelId = 'tamanina_space',
  limit = 20,
} = {}) {
  const chId = String(channelId || 'tamanina_space').trim();
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 20)));
  const bench = getBenchmark(chId);

  if (!db) {
    return {
      ok: false,
      employee_id: AGT16_ID,
      channel_id: chId,
      comments_sample_size: 0,
      shorts_sample_size: 0,
      top_pain_points: [],
      retention_summary: null,
      grounded_note_ar: 'قاعدة البيانات غير متاحة لقراءة سجل الجمهور.',
    };
  }

  const [chMeta, commentsRes, shortsRes] = await Promise.all([
    db.prepare('SELECT handle, name FROM creator_channels WHERE id = ?').bind(chId).first().catch(() => null),
    db.prepare(
      `SELECT *
       FROM yt_recent_comments
       WHERE channel_id = ?
       ORDER BY fetched_at DESC, likes_count DESC
       LIMIT ?`
    ).bind(chId, safeLimit).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT s.video_id, s.views, s.avg_pct_viewed, s.impression_weighted_ctr, s.shares, s.comments,
              e.id AS episode_id, e.title_ar
       FROM yt_shorts_intelligence s
       LEFT JOIN creator_episodes e
         ON e.channel_id = s.channel_id AND e.youtube_video_id = s.video_id
       WHERE s.channel_id = ?
       ORDER BY s.evaluated_at DESC, s.views DESC
       LIMIT ?`
    ).bind(chId, safeLimit).all().catch(() => ({ results: [] })),
  ]);

  const selfAnonSet = new Set(buildKnownSelfViewerAnonIds({
    channelId: chId,
    channelHandle: chMeta?.handle || '',
    channelName: chMeta?.name || '',
  }));
  const comments = (commentsRes?.results || []).filter((c) => !selfAnonSet.has(String(c?.viewer_anon_id || '')));
  const shorts = shortsRes?.results || [];

  const tensionCounts = new Map();
  for (const c of comments) {
    const matches = detectTensions(c.comment_text || '');
    for (const m of matches) {
      if (m.tension.id === 'general_inner_peace' && matches.length > 1) continue;
      const cur = tensionCounts.get(m.tension.id) || {
        social_tension: m.tension.id,
        label_ar: m.tension.label_ar,
        recommended_archetype: m.tension.archetype,
        mentions: 0,
        likes_sum: 0,
        evidence_comment_ids: [],
      };
      cur.mentions += 1;
      cur.likes_sum += Number(c.likes_count || 0);
      if (cur.evidence_comment_ids.length < 4 && c.id) cur.evidence_comment_ids.push(String(c.id));
      tensionCounts.set(m.tension.id, cur);
    }
  }

  const topPainPoints = [...tensionCounts.values()]
    .sort((a, b) => (b.mentions - a.mentions) || (b.likes_sum - a.likes_sum))
    .slice(0, 5);

  const sampleComments = comments.slice(0, 8).map((c) => ({
    id: c.id,
    video_id: c.video_id,
    text: String(c.comment_text || '').slice(0, 220),
    likes: Number(c.likes_count || 0),
    published_at: c.published_at,
  }));

  const validRet = shorts.filter((s) => Number.isFinite(Number(s.avg_pct_viewed)) && Number(s.avg_pct_viewed) > 0);
  const avgRet = validRet.length
    ? Number((validRet.reduce((acc, s) => acc + Number(s.avg_pct_viewed), 0) / validRet.length).toFixed(2))
    : null;
  const aboveTarget = validRet.filter((s) => Number(s.avg_pct_viewed) >= bench.retention_target_pct);
  const belowTarget = validRet.filter((s) => Number(s.avg_pct_viewed) < bench.retention_target_pct);
  const topShort = validRet.length
    ? [...validRet].sort((a, b) => Number(b.avg_pct_viewed) - Number(a.avg_pct_viewed))[0]
    : null;
  const topShortTension = topShort?.title_ar ? (detectTensions(topShort.title_ar)[0]?.tension?.id || 'general_inner_peace') : null;

  const validCtr = shorts.filter((s) => Number.isFinite(Number(s.impression_weighted_ctr)) && Number(s.impression_weighted_ctr) > 0);
  const avgCtr = validCtr.length
    ? Number((validCtr.reduce((acc, s) => acc + Number(s.impression_weighted_ctr), 0) / validCtr.length).toFixed(2))
    : null;

  const retentionSummary = shorts.length
    ? {
        shorts_sample_size: shorts.length,
        avg_retention_pct: avgRet,
        retention_target_pct: bench.retention_target_pct,
        above_target_count: aboveTarget.length,
        below_target_count: belowTarget.length,
        avg_ctr_pct: avgCtr,
        ctr_target_pct: bench.ctr_target_pct,
        top_retention_video: topShort ? {
          video_id: topShort.video_id,
          episode_id: topShort.episode_id || null,
          title_ar: topShort.title_ar || null,
          avg_pct_viewed: Number(topShort.avg_pct_viewed),
          views: Number(topShort.views || 0),
          inferred_tension: topShortTension,
        } : null,
      }
    : null;

  const groundedNoteAr = comments.length === 0 && shorts.length === 0
    ? 'لا توجد تعليقات أو صفوف yt_shorts_intelligence محفوظة حالياً لهذه القناة (sample_size=0) — لن نفترض آلام جمهور غير مقاسة.'
    : [
        `تم تحليل ${comments.length} تعليق جمهور و${shorts.length} شورت موثّق لقناة ${chId}.`,
        topPainPoints.length
          ? `أبرز نقاط الألم المتكررة في التعليقات: ${topPainPoints.slice(0, 3).map((p) => `${p.label_ar} (${p.mentions})`).join('، ')}.`
          : 'لا توجد تعليقات كافية لاستخراج نقاط ألم متكررة بعد.',
        retentionSummary && avgRet !== null
          ? `متوسط الاحتفاظ المقاس ${avgRet}% مقابل هدف ${bench.retention_target_pct}% (${aboveTarget.length} فوق الهدف، ${belowTarget.length} تحته).`
          : null,
      ].filter(Boolean).join(' ');

  return {
    ok: true,
    employee_id: AGT16_ID,
    employee_name_ar: AGT16_NAME_AR,
    channel_id: chId,
    benchmarks: bench,
    comments_sample_size: comments.length,
    shorts_sample_size: shorts.length,
    top_pain_points: topPainPoints,
    sample_comments: sampleComments,
    retention_summary: retentionSummary,
    grounded_note_ar: groundedNoteAr,
    analyzed_at_cairo: cairoNow().iso,
  };
}

export function summarizePsychologyBriefForPrompt(brief) {
  if (!brief || !brief.ok) return '';
  if (brief.comments_sample_size === 0 && brief.shorts_sample_size === 0) {
    return `- **رؤية يوسف (AGT-16 — علم النفس السلوكي):** لا توجد عينات تعليقات أو احتفاظ فردية محفوظة بعد (sample_size=0) — التزم بصدق إنساني عربي/مصري دون اختلاق إحصاءات ودون كليكبيت مضلل.`;
  }
  return `- **رؤية يوسف (AGT-16 — علم النفس السلوكي والاجتماع، مستهدف CTR > ${brief.benchmarks?.ctr_target_pct}% واحتفاظ > ${brief.benchmarks?.retention_target_pct}%):** ${brief.grounded_note_ar}`;
}

function buildDeterministicEnrichment({ channelId, titleAr, hookAr, scenes, audienceBrief, guard }) {
  const bench = getBenchmark(channelId);
  const firstSceneVo = Array.isArray(scenes) && scenes[0]?.voiceover ? String(scenes[0].voiceover).trim() : '';
  const combined = `${titleAr} ${hookAr} ${firstSceneVo}`;
  const detected = detectTensions(combined);
  const primary = detected[0]?.tension || SOCIAL_TENSIONS[SOCIAL_TENSIONS.length - 1];
  const secondary = detected.slice(1, 3).map((d) => d.tension.id);

  // Align title & 3-second opening hook with behavioral psychology while preserving the exact core topic
  const cleanTitle = String(titleAr || '').trim();
  const cleanHook = String(hookAr || firstSceneVo || '').trim();

  const hasQuestionOrCuriosity = /[؟?]|لماذا|ليه|كيف|إزاي|إيه|عمرك/.test(cleanTitle);
  const enrichedTitleAr = cleanTitle.length >= 16 && cleanTitle.length <= 68 && hasQuestionOrCuriosity
    ? cleanTitle
    : (cleanTitle
        ? `${cleanTitle.replace(/[.!]+$/, '').slice(0, 52)}… وإزاي يستريح قلبك؟`
        : `${primary.label_ar}… وإزاي يستريح قلبك؟`);

  // Opening 3-second hook should be punchy (<= ~14 Arabic words, ~3s spoken)
  const hookWords = cleanHook.split(/\s+/).filter(Boolean);
  const enrichedHook3sAr = (hookWords.length >= 5 && hookWords.length <= 15 && /[؟?…!]/.test(cleanHook))
    ? cleanHook
    : primary.hook_prefix_ar;

  const painHint = audienceBrief?.top_pain_points?.[0]?.label_ar
    ? ` (مدعوم بإشارة جمهور متكررة: ${audienceBrief.top_pain_points[0].label_ar})`
    : '';
  const narrativeTensionArcAr = `1) مرآة الشعور (0–3ث): تثبيت «${primary.label_ar}» بجملة مصرية صادقة بدون لوم${painHint}. 2) كشف الفجوة (3–12ث): توضيح سبب الاستنزاف النفسي اليومي. 3) التحويل والسكينة (12–النهاية): الانتقال الهادئ إلى المعنى القرآني الموثّق وإغلاق بدعوة تأملية طبيعية.`;

  const scores = {
    empathy_resonance_10: detected.length > 0 ? 8.5 : 7.5,
    opening_3s_clarity_10: enrichedHook3sAr.split(/\s+/).length <= 14 ? 8.5 : 7.0,
    retention_loop_10: hasQuestionOrCuriosity ? 8.0 : 7.5,
    ctr_curiosity_gap_10: /[؟?…]/.test(enrichedTitleAr) ? 8.2 : 7.2,
    authenticity_no_clickbait_10: guard.clickbait_clean ? 10 : 0,
  };

  return {
    hook_archetype: primary.archetype,
    social_tension: primary.id,
    social_tension_label_ar: primary.label_ar,
    secondary_tensions: secondary,
    enriched_title_ar: enrichedTitleAr.slice(0, 88),
    enriched_hook_3s_ar: enrichedHook3sAr.slice(0, 140),
    narrative_tension_arc_ar: narrativeTensionArcAr,
    arab_egyptian_context_note_ar: primary.context_note_ar,
    psychology_scores: scores,
    synapse_metadata: {
      hook_archetype: primary.archetype,
      social_tension: primary.id,
      target_ctr_pct: bench.ctr_target_pct,
      target_retention_pct: bench.retention_target_pct,
      tagged_at_cairo: cairoNow().iso,
      experiment_ready: true,
      source_employee_id: AGT16_ID,
    },
  };
}

/**
 * Section 02 — Evaluate & enrich an episode's title, 3-second hook, and narrative tension.
 * Routes optional live LLM enrichment strictly through Complexity Router `deepseek_first` ($0.00).
 */
export async function evaluateAndEnrichEpisodePsychology({
  db = null,
  env = {},
  channelId = 'tamanina_space',
  episode = {},
  audienceBrief = null,
  useLiveLlm = false,
  fetchImpl = null,
} = {}) {
  const chId = String(channelId || episode?.channel_id || 'tamanina_space').trim();
  const titleAr = String(episode?.title_ar || '').trim();
  const hookAr = String(episode?.hook_ar || '').trim();
  const script = (episode?.script && typeof episode.script === 'object') ? episode.script : null;
  const scenes = Array.isArray(script?.scenes) ? script.scenes : [];
  const narrativeTextAr = scenes.map((s) => String(s?.voiceover || '')).join(' ');

  const routingPlan = selectComplexityRoutingTier({
    capability: 'behavioral_psychology_hook_enrichment',
    userText: `${titleAr} ${hookAr}`,
    explicitTier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
  });

  const inputGuard = auditBehavioralPsychologyGuards({
    channelId: chId,
    titleAr,
    hookAr,
    narrativeTextAr,
    script,
  });

  if (!inputGuard.ok) {
    return {
      ok: false,
      approved: false,
      verdict: 'REJECTED_GUARD_VIOLATION',
      employee_id: AGT16_ID,
      employee_name_ar: AGT16_NAME_AR,
      channel_id: chId,
      episode_id: episode?.id || null,
      routing_tier: routingPlan.routing_tier,
      cost_usd: 0,
      model_used: 'deterministic_guard_v1',
      provider: 'local_deterministic',
      trace_id: null,
      evaluated_title_ar: titleAr,
      evaluated_hook_ar: hookAr,
      guard_checks: inputGuard,
      reason_ar: `رفض يوسف (AGT-16) النص بسبب مخالفة ضوابط الأمان/الصدق: ${inputGuard.violations.map((v) => v.code).join(', ')}.`,
    };
  }

  const brief = audienceBrief || (db ? await analyzeAudiencePsychologyFromD1(db, { channelId: chId, limit: 15 }).catch(() => null) : null);
  const det = buildDeterministicEnrichment({ channelId: chId, titleAr, hookAr, scenes, audienceBrief: brief, guard: inputGuard });

  let finalOut = det;
  let modelUsed = 'deterministic_behavioral_psych_v1';
  let provider = 'local_deterministic';
  let traceId = null;
  let llmFallbackNote = null;

  if (useLiveLlm && db && env && (env.SANDBASE_API_KEY || env.OPENROUTER_API_KEY || env.GEMINI_API_KEY)) {
    try {
      const { runDualIntelligenceCapability } = await import('./_omega-dual-intelligence.js');
      const bench = getBenchmark(chId);
      const llmPrompt = [
        `أنت يوسف (AGT-16) — أخصائي علم النفس السلوكي وعلم الاجتماع في P2Media لقناة «${chId}».`,
        `الهدف: رفع CTR فوق ${bench.ctr_target_pct}% والاحتفاظ فوق ${bench.retention_target_pct}% بصدق إنساني عربي/مصري دافئ.`,
        `القيود الصارمة: ممنوع تماماً الكليكبيت أو الوعود الزائفة (مثل «شاهد قبل الحذف» أو «سيتغير رزقك في 3 ثوانٍ»)، ممنوع أي موسيقى أو TTS للقرآن أو فتاوى خلافية، والالتزام بضابط الحشمة (POLICY_RELIGIOUS_MODESTY_GUARD).`,
        brief?.grounded_note_ar ? `بيانات الجمهور الموثّقة الآن: ${brief.grounded_note_ar}` : '',
        `العنوان الحالي: «${titleAr}»`,
        `الهوك الحالي: «${hookAr}»`,
        `أرجع JSON صالح فقط بهذه المفاتيح:`,
        `{"hook_archetype":"${HOOK_ARCHETYPES.join('|')}","social_tension":"${SOCIAL_TENSIONS.map((t) => t.id).join('|')}","enriched_title_ar":"عنوان عربي/مصري جذاب وصادق <= 65 حرفاً","enriched_hook_3s_ar":"جملة افتتاحية لأول 3 ثوانٍ (6-14 كلمة مصرية صادقة)","narrative_tension_arc_ar":"قوس التوتر والسكينة في سطرين","arab_egyptian_context_note_ar":"تفسير نفسي/اجتماعي مختصر"}`,
      ].filter(Boolean).join('\n');

      const llmEnv = { ...env, P2MEDIA_COMPLEXITY_ROUTER_ENABLED: 'true' };
      const res = await runDualIntelligenceCapability(db, llmEnv, {
        capability: 'creative_evolution',
        channelId: chId,
        employeeId: AGT16_ID,
        prompt: llmPrompt,
        jsonMode: true,
        routingTier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
        maxTokens: 700,
        fetchImpl,
        checkpointOnDualFailure: false,
      });

      const parsed = res?.ok && res?.text ? extractJsonSafe(res.text) : null;
      if (parsed && typeof parsed.enriched_title_ar === 'string' && typeof parsed.enriched_hook_3s_ar === 'string') {
        const outGuard = auditBehavioralPsychologyGuards({
          channelId: chId,
          titleAr: parsed.enriched_title_ar,
          hookAr: parsed.enriched_hook_3s_ar,
          narrativeTextAr: parsed.narrative_tension_arc_ar || '',
        });
        if (outGuard.ok) {
          const validArchetype = HOOK_ARCHETYPES.includes(parsed.hook_archetype) ? parsed.hook_archetype : det.hook_archetype;
          const validTension = SOCIAL_TENSIONS.some((t) => t.id === parsed.social_tension) ? parsed.social_tension : det.social_tension;
          finalOut = {
            ...det,
            hook_archetype: validArchetype,
            social_tension: validTension,
            enriched_title_ar: parsed.enriched_title_ar.trim().slice(0, 88),
            enriched_hook_3s_ar: parsed.enriched_hook_3s_ar.trim().slice(0, 140),
            narrative_tension_arc_ar: String(parsed.narrative_tension_arc_ar || det.narrative_tension_arc_ar).trim().slice(0, 420),
            arab_egyptian_context_note_ar: String(parsed.arab_egyptian_context_note_ar || det.arab_egyptian_context_note_ar).trim().slice(0, 320),
            synapse_metadata: {
              ...det.synapse_metadata,
              hook_archetype: validArchetype,
              social_tension: validTension,
            },
          };
          modelUsed = res.model || 'deepseek-v4.1-flash:free';
          provider = res.provider || 'sandbase';
          traceId = res.trace_id || null;
        } else {
          llmFallbackNote = `LLM_OUTPUT_REJECTED_BY_GUARD:${outGuard.violations.map((v) => v.code).join(',')}`;
        }
      } else {
        llmFallbackNote = res?.status || res?.reason || 'LLM_PARSE_UNAVAILABLE_FALLBACK_DETERMINISTIC';
      }
    } catch (err) {
      llmFallbackNote = `LLM_ERROR:${String(err?.message || err).slice(0, 100)}`;
    }
  }

  return {
    ok: true,
    approved: true,
    verdict: 'APPROVED_ENRICHED',
    employee_id: AGT16_ID,
    employee_name_ar: AGT16_NAME_AR,
    channel_id: chId,
    episode_id: episode?.id || null,
    routing_tier: routingPlan.routing_tier,
    preferred_order: routingPlan.preferred_order,
    cost_usd: 0,
    model_used: modelUsed,
    provider,
    trace_id: traceId,
    llm_fallback_note: llmFallbackNote,
    evaluated_title_ar: titleAr,
    evaluated_hook_ar: hookAr,
    ...finalOut,
    guard_checks: inputGuard,
    audience_sample: brief ? {
      comments_sample_size: brief.comments_sample_size,
      shorts_sample_size: brief.shorts_sample_size,
      top_pain_points_count: brief.top_pain_points?.length || 0,
    } : null,
  };
}

/**
 * Section 07 — Persist structured `hook_archetype` / `social_tension` metadata
 * for SYNAPSE v2 & Artificial Scientist lift measurement (CTR > 1.64%, retention > 50.05%).
 */
export async function persistPsychologyHookTag(db, {
  channelId = 'tamanina_space',
  episodeId = '',
  enrichment = null,
  correlationId = '',
} = {}) {
  if (!db || !episodeId || !enrichment?.ok) return { ok: false, skipped: true };
  const nowIso = cairoNow().iso;
  const corr = correlationId || createCorrelationId('AGT16-TAG');
  const tagKey = `agt16-hook-tag:${channelId}:${episodeId}`;
  const payload = {
    episode_id: episodeId,
    channel_id: channelId,
    employee_id: AGT16_ID,
    hook_archetype: enrichment.hook_archetype,
    social_tension: enrichment.social_tension,
    secondary_tensions: enrichment.secondary_tensions || [],
    synapse_metadata: enrichment.synapse_metadata || null,
    psychology_scores: enrichment.psychology_scores || null,
    routing_tier: enrichment.routing_tier || COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
    model_used: enrichment.model_used || null,
    trace_id: enrichment.trace_id || null,
    tagged_at_cairo: nowIso,
  };

  await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'agt16_psychology_hook_tag', ?, ?, 'TAGGED', ?, ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       response_json = excluded.response_json,
       updated_at = excluded.updated_at`
  ).bind(tagKey, String(channelId), corr, JSON.stringify(payload), nowIso, nowIso).run().catch(() => null);

  await writeOmegaAuditLog(db, {
    actor: AGT16_ID,
    action: 'SYNAPSE_PSYCHOLOGY_HOOK_TAGGED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: 'TAGGED',
    detail: {
      episode_id: episodeId,
      hook_archetype: enrichment.hook_archetype,
      social_tension: enrichment.social_tension,
      target_ctr_pct: enrichment.synapse_metadata?.target_ctr_pct ?? null,
      target_retention_pct: enrichment.synapse_metadata?.target_retention_pct ?? null,
    },
  }).catch(() => {});

  return { ok: true, tag_key: tagKey, payload };
}
