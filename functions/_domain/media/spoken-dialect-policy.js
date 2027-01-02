/**
 * P2Media Clean Architecture — Spoken dialect policy (Pure Domain, zero I/O)
 * ==========================================================================
 * Models understand Egyptian but fall back to formal Arabic when nobody tells them the channel's spoken language or
 * when the request itself is formal (AL-QASIDA, arXiv 2412.04193). The dialect stays the team's decision; this file
 * only makes that decision visible and checks that the spoken words match it.
 */

const EGYPTIAN = /(?<![\u0600-\u06FF])(?:و|ف)?(?:اللي|ده|دي|دول|كده|مش|إيه|ايه|ليه|إزاي|ازاي|عشان|علشان|دلوقتي|لسه|زي|بس|فين|إمتى|امتى|مين|حد|محدش|احنا|إحنا|انت|إنت|إنتي|هو|كان|راح|عايز|عايزة|عاوز|يعني|برضه|كمان|جوه|بره|أهو|النهارده|إمبارح|بكرة|خلاص|أوي|قوي|حاجة|بقى|بقت|ماكنش|مفيش|معاه|عنده|(?:بي|بت|بن|هي|هت|هن)[\u0600-\u06FF]{3,}|ما[\u0600-\u06FF]{3,}ش)(?![\u0600-\u06FF])/gu;
/** Words both registers use; they prove nothing. */
const SHARED = new Set(['هو', 'كان', 'بس', 'كمان', 'عنده', 'معاه', 'يعني', 'بكرة']);
const FORMAL = /(?<![\u0600-\u06FF])(?:و|ف)?(?:الذي|التي|الذين|اللذان|لم|لن|سوف|ليس|ليست|هذا|هذه|ذلك|تلك|هؤلاء|لماذا|ماذا|حيث|إذ|إنّ|إنه|إنها|لكنه|لكنها|عندما|حينما|بينما|كانوا|لقد|قد|نحن|أيضا|أيضًا|أيضاً|منذ|سي[\u0600-\u06FF]{3,}|ست[\u0600-\u06FF]{4,})(?![\u0600-\u06FF])/gu;
const MIN_MARKERS = 8;

const spokenText = (scenes) => (Array.isArray(scenes) ? scenes : [])
  .filter((scene) => scene && !scene.is_quran_recitation).map((scene) => String(scene.voiceover || '')).join('\n');

/** `register` is null when the text is too short to tell, never a guess. */
export function readSpokenRegister(text) {
  const egyptian = (String(text || '').match(EGYPTIAN) || []).filter((word) => !SHARED.has(word.replace(/^[وف]/, ''))).length;
  const formal = (String(text || '').match(FORMAL) || []).length;
  const total = egyptian + formal;
  if (total < MIN_MARKERS) return { register: null, egyptian, formal };
  const share = egyptian / total;
  return { register: share >= 0.6 ? 'egyptian' : share <= 0.25 ? 'fusha' : 'mixed', egyptian, formal };
}

/** A note for the writer when the spoken words are not the dialect the team itself chose. Null means nothing to correct. */
export function spokenDialectMismatchNote(draft) {
  if (String(draft?.script?.dialect || draft?.dialect || '').trim().toLowerCase() !== 'egyptian') return null;
  const read = readSpokenRegister(spokenText(draft?.script?.scenes));
  if (read.register !== 'fusha') return null;
  return `الفريق اختار اللهجة المصرية، لكن الكلام المنطوق مكتوب بالفصحى (${read.formal} علامة فصحى مقابل ${read.egyptian} مصري). أعيدي كتابة \`voiceover\` والعنوان والهوك بالمصري المحكي زي ما حد بيحكي لصاحبه، مع الحفاظ على الوقائع والمعنى.`;
}

/** Whole scenes this channel really published in Egyptian, newest first: the channel's own voice, not an invented example. */
export function pickChannelVoiceSamples(episodes, { maxSamples = 2, maxChars = 520 } = {}) {
  const samples = [];
  for (const episode of Array.isArray(episodes) ? episodes : []) {
    const scenes = episode?.script?.scenes;
    if (readSpokenRegister(spokenText(scenes)).register !== 'egyptian') continue;
    const scene = scenes.filter((s) => !s?.is_quran_recitation && String(s?.voiceover || '').length <= maxChars)
      .sort((a, b) => String(b.voiceover || '').length - String(a.voiceover || '').length)[0];
    if (scene?.voiceover) samples.push(String(scene.voiceover).trim());
    if (samples.length >= maxSamples) break;
  }
  return samples;
}

export function buildChannelVoiceDirective(dialect, samples = []) {
  if (String(dialect || '').trim().toLowerCase() !== 'egyptian') return '';
  return [
    'لغة القناة المنطوقة: المصري المحكي. اكتبوا `voiceover` والعنوان والهوك زي ما الناس بتتكلم فعلاً. الطلب ده فيه كلام رسمي، فماتقلدوش أسلوبه.',
    'القرار ليكم: لو الحلقة دي محتاجة فصحى فعلاً، اختاروا `"dialect": "fusha"` واكتبوا السبب في `dialect_reason_ar`. أسماء الأعلام والنصوص المنقولة تفضل بنصها.',
    ...(samples.length ? [`صوت القناة من حلقات اتنشرت فعلاً (للنبرة بس، ماتنقلوش الكلام ولا الفكرة):\n${samples.map((s) => `«${s}»`).join('\n')}`] : []),
  ].join('\n');
}
