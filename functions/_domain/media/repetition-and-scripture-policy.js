/**
 * P2Media Clean Architecture — Scripture Validation & Anti-Repetition Policy (Pure Domain)
 * ========================================================================================
 * Pure zero-I/O, zero-import domain module (DIP compliant).
 * Extracted from legacy `functions/api/meeting.js` to eliminate controller-to-controller coupling.
 */

export function normalizeVerseReferenceText(raw) {
  return String(raw ?? '')
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
    .replace(/^\s*سورة\s*(\d{1,3})\s*[,،:\-]?\s*(?:ال)?آية\s*(\d{1,3})\s*$/u, '$1:$2');
}

function normalizeArabicDedupTokens(text = '') {
  const norm = String(text || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064Aa-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stops = new Set(['في', 'من', 'على', 'الي', 'عن', 'مع', 'ان', 'ما', 'لا', 'ده', 'دي', 'اللي', 'ضوء', 'سوره', 'ايه', 'ليه', 'ازاي', 'و']);
  return norm.split(' ').filter((w) => w.length >= 2 && !stops.has(w));
}

function topicSimilarityJaccard(a = '', b = '') {
  const ta = new Set(normalizeArabicDedupTokens(a));
  const tb = new Set(normalizeArabicDedupTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const w of ta) if (tb.has(w)) inter += 1;
  return inter / (ta.size + tb.size - inter);
}

// Standard Hafs verse numbering, indexed by surah (1..114).
const AYAH_COUNT = [
  0, 7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35,
  38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20,
  56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11,
  8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export function parseValidSurahAyahRef(ref = '') {
  const m = /^\s*(\d{1,3})\s*[:：]\s*(\d{1,3})\s*$/.exec(normalizeVerseReferenceText(ref));
  if (!m) return null;
  const surah = Number(m[1]);
  const ayah = Number(m[2]);
  if (!Number.isSafeInteger(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isSafeInteger(ayah) || ayah < 1 || ayah > AYAH_COUNT[surah]) return null;
  return { ref: `${surah}:${ayah}`, surah, ayah };
}

export function normalizeVerseRef(ref = '') {
  const m = /(\d{1,3})\s*[:：]\s*(\d{1,3})/.exec(normalizeVerseReferenceText(ref));
  if (!m) return '';
  const s = Number(m[1]);
  const a = Number(m[2]);
  if (s < 1 || s > 114 || a < 1 || a > 286) return '';
  return `${s}:${a}`;
}

export function extractSurahNumber(ref = '') {
  const norm = normalizeVerseRef(ref);
  return norm ? Number(norm.split(':')[0]) : null;
}

export const DOMINANT_COOLDOWN_STEMS = new Set([
  'برد', 'شتاء', 'الشتاء', 'فقد', 'الفقد', 'تعلق', 'التعلق', 'قاهره', 'القاهره', 'بكره', 'بكرة',
]);

export const CANONICAL_THEME_AXES = Object.freeze([
  'rizq_and_work',
  'family_and_home',
  'patience_and_timing',
  'heart_peace_and_dua',
  'social_pressure_and_comparison',
  'mercy_and_kindness',
  'repentance_and_renewal',
  'gratitude_and_hidden_blessings',
  'grief_and_comfort',
  'character_and_ethics',
  'quranic_parable_or_history',
  'mindfulness_and_daily_habit',
]);

const THEME_AXIS_STEM_GROUPS = Object.freeze([
  { axis: 'patience_and_timing', stems: ['متاخر', 'تاخر', 'تاخير', 'توقيت', 'طابور', 'انتظار', 'مستني', 'عجله', 'صبر'] },
  { axis: 'rizq_and_work', stems: ['رزق', 'شغل', 'عمل', 'مرتب', 'سعي', 'وظيفه', 'تجاره', 'معاش'] },
  { axis: 'family_and_home', stems: ['بيت', 'زوجه', 'زوج', 'ام', 'اب', 'اخويا', 'عيله', 'اسره', 'اولاد'] },
  { axis: 'social_pressure_and_comparison', stems: ['مقارنه', 'تقارن', 'مرايه', 'كلام', 'نظره', 'سوشيال', 'سباق'] },
  { axis: 'mercy_and_kindness', stems: ['جبر', 'خاطر', 'رحمه', 'كلمه', 'معروف', 'جار', 'صدقه', 'ابتسامه'] },
  { axis: 'repentance_and_renewal', stems: ['ذنب', 'مغفره', 'توبه', 'رجوع', 'ذله', 'ستر'] },
  { axis: 'grief_and_comfort', stems: ['فقد', 'فراق', 'وجع', 'حزن', 'دمعه', 'رحيل'] },
  { axis: 'gratitude_and_hidden_blessings', stems: ['نعمه', 'ستر', 'عافيه', 'امتنان', 'حمد', 'مخفيه'] },
  { axis: 'heart_peace_and_dua', stems: ['دعاء', 'سجده', 'فجر', 'مناجاه', 'طمانينه', 'سكينه'] },
  { axis: 'character_and_ethics', stems: ['صمت', 'سكوت', 'امانه', 'صدق', 'حلم', 'تسامح'] },
  { axis: 'quranic_parable_or_history', stems: ['قصه', 'موسي', 'يوسف', 'كهف', 'سفينه', 'نبي', 'صحابي'] },
  { axis: 'mindfulness_and_daily_habit', stems: ['تفكير', 'ارق', 'مخده', 'نوم', 'تركيز', 'عاده'] },
]);

const GENERIC_NON_FOCAL_STEMS = new Set([
  'حاج', 'حاجه', 'واحد', 'واحده', 'يوم', 'وقت', 'ناس', 'قلب', 'قلبك', 'ربنا', 'الله',
  'يمكن', 'ممكن', 'محتاج', 'حكايه', 'طريق', 'بدايه', 'غلط', 'صح', 'كانت', 'كان', 'يكون',
  'انت', 'احنا', 'كده', 'عشان', 'لما', 'قبل', 'بعد', 'اكتر', 'اول', 'اخر', 'ثانيه', 'ثواني',
  'حقيقه', 'موقف', 'قصه', 'درس', 'عبره', 'فكره', 'زاويه', 'موضوع', 'غير', 'مقصود',
  'يكشف', 'تكشف', 'يغير', 'تغير', 'انسان', 'حياه', 'حياتك', 'عمر', 'كلمه', 'لحظه', 'شيء', 'سر',
]);

export function inferThemeAxisFromArabicText(text = '') {
  const tokens = normalizeArabicDedupTokens(text).map(normalizeKeywordStem).filter((w) => w.length >= 2);
  if (!tokens.length) return null;
  let bestAxis = null;
  let bestHits = 0;
  for (const grp of THEME_AXIS_STEM_GROUPS) {
    let hits = 0;
    for (const tok of tokens) {
      if (grp.stems.some((st) => tok === st || (tok.length >= 4 && st.length >= 4 && (tok.includes(st) || st.includes(tok))))) {
        hits += 1;
      }
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestAxis = grp.axis;
    }
  }
  return bestHits >= 1 ? bestAxis : null;
}

function extractFocalConceptStems(text = '') {
  const rawStems = normalizeArabicDedupTokens(text).map(normalizeKeywordStem).filter((w) => w.length >= 3);
  const canonicalized = rawStems.map((st) => {
    if (/^(?:متاخر|تاخر|تاخير)/.test(st)) return 'تاخر';
    if (/^(?:مقارن|تقارن|قارن)/.test(st)) return 'مقارن';
    if (/^(?:انتظار|تنتظر|مستني)/.test(st)) return 'انتظار';
    return st;
  });
  return canonicalized.filter((st) => !GENERIC_NON_FOCAL_STEMS.has(st));
}

function normalizeKeywordStem(word = '') {
  const base = String(word || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A]/g, '');
  return base.startsWith('ال') && base.length >= 5 ? base.slice(2) : base;
}

export function detectDominantTitleKeywordRepetition(candidateTitle = '', last5PublishedTitles = []) {
  const published = (Array.isArray(last5PublishedTitles) ? last5PublishedTitles : []).filter(Boolean).slice(0, 5);
  if (!candidateTitle || !published.length) return { repeated: false, matched_keywords: [] };
  const candStems = new Set(normalizeArabicDedupTokens(candidateTitle).map(normalizeKeywordStem).filter((w) => w.length >= 3));
  if (!candStems.size) return { repeated: false, matched_keywords: [] };

  const pubCounts = new Map();
  for (const title of published) {
    const uniq = new Set(normalizeArabicDedupTokens(title).map(normalizeKeywordStem).filter((w) => w.length >= 3));
    for (const stem of uniq) pubCounts.set(stem, (pubCounts.get(stem) || 0) + 1);
  }

  const matched = [];
  for (const stem of candStems) {
    const count = pubCounts.get(stem) || 0;
    const isTrackedDominant = DOMINANT_COOLDOWN_STEMS.has(stem) || DOMINANT_COOLDOWN_STEMS.has(`ال${stem}`);
    if ((isTrackedDominant && count >= 1) || count >= 2) {
      matched.push(stem);
    }
  }
  return { repeated: matched.length > 0, matched_keywords: matched };
}

export function detect14DayMeetingRepetition(parsedDecision = {}, recent14d = { verses: [], topics: [] }) {
  const reasons = [];
  const advisoryWarnings = [];
  const p1 = parsedDecision?.today_primary_slot || {};
  const p2 = parsedDecision?.today_secondary_slot || {};
  const rawVerses30d = Array.isArray(recent14d?.verses_30d) ? recent14d.verses_30d : (recent14d?.verses || []);
  const bannedVerses30d = new Set(rawVerses30d.map(normalizeVerseRef).filter(Boolean));
  const banned14 = new Set((recent14d.verses_14d || rawVerses30d).map(normalizeVerseRef));
  const recentSurahs14d = new Set(
    Array.isArray(recent14d?.surahs_14d)
      ? recent14d.surahs_14d.map((n) => Number(n)).filter((n) => Number.isSafeInteger(n) && n >= 1 && n <= 114)
      : (recent14d?.verses || []).map(extractSurahNumber).filter(Boolean)
  );
  const bannedTopics = Array.isArray(recent14d?.topics) ? recent14d.topics : [];
  const last5Published = Array.isArray(recent14d?.last_5_published_titles) ? recent14d.last_5_published_titles : [];

  const v1 = recent14d.verse_policy !== 'DISABLED' && p1.verse_mode !== 'REFLECTION_ONLY' && normalizeVerseRef(p1.surah_ayah_ref || '');
  const v2 = recent14d.verse_policy !== 'DISABLED' && p2.verse_mode !== 'REFLECTION_ONLY' && normalizeVerseRef(p2.surah_ayah_ref || '');
  const s1 = extractSurahNumber(v1);
  const s2 = extractSurahNumber(v2);

  if (v1 && bannedVerses30d.has(v1)) {
    if (banned14.has(v1)) reasons.push(`REPEATED_VERSE_14D:primary:${v1}`);
    reasons.push(`REPEATED_VERSE_30D:primary:${v1}`);
  } else if (s1 && recentSurahs14d.has(s1)) {
    advisoryWarnings.push(`REPEATED_SURAH_14D:primary:surah_${s1}(${v1})`);
  }

  if (v2 && bannedVerses30d.has(v2)) {
    if (banned14.has(v2)) reasons.push(`REPEATED_VERSE_14D:secondary:${v2}`);
    reasons.push(`REPEATED_VERSE_30D:secondary:${v2}`);
  } else if (s2 && recentSurahs14d.has(s2)) {
    advisoryWarnings.push(`REPEATED_SURAH_14D:secondary:surah_${s2}(${v2})`);
  }

  if (v1 && v2 && v1 === v2) reasons.push(`DUPLICATE_VERSE_SAME_DAY:${v1}`);
  else if (s1 && s2 && s1 === s2) advisoryWarnings.push(`DUPLICATE_SURAH_SAME_DAY:surah_${s1}`);

  const t1 = String(p1.topic_ar || '').trim();
  const t2 = String(p2.topic_ar || '').trim();
  if (t1 && t2 && topicSimilarityJaccard(t1, t2) >= 0.65) {
    reasons.push('DUPLICATE_TOPIC_SAME_DAY');
  }
  const explicitAxis1 = CANONICAL_THEME_AXES.includes(p1.theme_axis) ? p1.theme_axis : null;
  const explicitAxis2 = CANONICAL_THEME_AXES.includes(p2.theme_axis) ? p2.theme_axis : null;
  if (explicitAxis1 && explicitAxis2 && explicitAxis1 === explicitAxis2) {
    reasons.push(`DUPLICATE_THEME_AXIS_SAME_DAY:${explicitAxis1}`);
  }
  if (t1 && t2) {
    const f1 = new Set(extractFocalConceptStems(`${t1} ${p1.hook_ar || ''}`));
    const f2 = new Set(extractFocalConceptStems(`${t2} ${p2.hook_ar || ''}`));
    const sharedFocal = [...f1].filter((st) => f2.has(st));
    if (sharedFocal.length > 0) {
      const inferred1 = explicitAxis1 || inferThemeAxisFromArabicText(`${t1} ${p1.hook_ar || ''}`);
      const inferred2 = explicitAxis2 || inferThemeAxisFromArabicText(`${t2} ${p2.hook_ar || ''}`);
      if ((inferred1 && inferred1 === inferred2) || sharedFocal.length >= 1) {
        reasons.push(`DUPLICATE_FOCAL_CONCEPT_SAME_DAY:${sharedFocal[0]}`);
      }
    }
  }
  for (const [label, slotObj, topic] of [['primary', p1, t1], ['secondary', p2, t2]]) {
    if (topic) {
      for (const prev of bannedTopics) {
        if (topicSimilarityJaccard(topic, prev) >= 0.65) {
          reasons.push(`REPEATED_TOPIC_14D:${label}:${prev.slice(0, 45)}`);
          break;
        }
      }
    }
    const kwCheck = detectDominantTitleKeywordRepetition(String(slotObj?.title_ar || slotObj?.hook_ar || topic || ''), last5Published);
    if (kwCheck.repeated) {
      advisoryWarnings.push(`REPEATED_TITLE_KEYWORD_LAST5:${label}:${kwCheck.matched_keywords.join(',')}`);
    }
  }
  return { repeated: reasons.length > 0, reasons, advisory_warnings: advisoryWarnings };
}
