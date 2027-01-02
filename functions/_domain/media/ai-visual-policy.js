/**
 * P2Media Clean Architecture — Smart AI Living-Beings Visual Policy (Domain)
 * ==========================================================================
 * 100% pure zero-I/O domain mirror of `studio/ai_visual_policy_router.py`.
 * Applies AGT-15's by-meaning verdict at the FLUX boundary of religious / scenic-only
 * channels. It holds no scene templates: an employee's picture is kept, or not made.
 */

export const AI_NO_LIVING_BEINGS_LOCK_EN =
  'pure atmospheric environment, architecture and nature only, strictly NO humans, NO people, NO faces, NO heads, NO silhouettes, NO animals, NO birds, NO living creatures, clean textless cinematic art';

export const AI_MODEST_HANDS_NO_FACE_LOCK_EN =
  'tight hands-and-object framing only, strictly NO faces, NO heads, NO eyes, NO full humans, NO silhouettes, NO animals, NO birds, NO living creatures, clean textless cinematic art';

const MODEST_POSSESSIVE_HAND_PHRASE_RE = /\b(?:(?:an?|the)\s+)?(?:warm\s+|elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+|aged\s+|gentle\s+|steady\s+|calloused\s+)*(?:man|person|human|craftsman|carpenter|artisan|worker|father|mother|elder|believer|baker|tailor|scribe)'s\s+(?:warm\s+|weathered\s+|aged\s+|gentle\s+|steady\s+|calloused\s+|modest\s+|open\s+|cupped\s+)*(?:hand|hands|palm|palms|finger|fingers)\b/gi;

const MODEST_HAND_MENTION_RE = /(?:\b(?:hand|hands|palm|palms|finger|fingers)\b(?!-?(?:drawn|made|crafted|written|woven|painted|carved))|(?<![\u0621-\u064A])(?:[وفبلك]?ال|[وفبل])?(?:يد|يدين|ايدي|أيدي|كف|كفين|اصابع|أصابع)(?![\u0621-\u064A]))/i;

const NEGATED_CREATURE_CLAUSE_RE = new RegExp(
  '(?:\\b(?:strictly|explicitly|completely|absolutely)\\s+)?\\b(?:no|without|zero|never|avoid|excluding|free\\s+of|devoid\\s+of|not\\s+showing|not\\s+depicting)\\s+' +
  '(?:any\\s+|depictions?\\s+of\\s+|images?\\s+of\\s+|illustrations?\\s+of\\s+|drawings?\\s+of\\s+|photos?\\s+of\\s+|portraits?\\s+of\\s+|figures?\\s+of\\s+)?' +
  '(?:living\\s+|human\\s+|animal\\s+|creature\\s+|animate\\s+)*' +
  '(?:humans?|people|persons?|men|man|women|woman|children|child|boys?|girls?|faces?|portraits?|hands?|silhouettes?|figures?|bodies|body|eyes?|pilgrims?|worshippers?|sheikhs?|animals?|cats?|dogs?|birds?|doves?|eagles?|horses?|camels?|deer|lions?|wolves|wolf|creatures?|beings?|characters?|angels?|prophets?)' +
  '(?!\\s+(?:standing|praying|walking|running|sitting|flying|soaring|holding|reading|smiling|looking|talking|weeping|crying|kneeling|bowing|wearing|playing|swimming|sleeping|in\\b|on\\b|at\\b|under\\b|near\\b|with\\b))' +
  '(?:\\s*(?:,\\s*(?:(?:and|or)\\s+)?(?:(?:no|without|zero|never|avoid|excluding)\\s+)?|(?:and|or)\\s+(?:(?:no|without)\\s+)?)' +
  '(?:any\\s+)?(?:living\\s+|human\\s+|animal\\s+|creature\\s+|animate\\s+)*' +
  '(?:humans?|people|persons?|men|man|women|woman|children|child|boys?|girls?|faces?|portraits?|hands?|silhouettes?|figures?|bodies|body|eyes?|animals?|cats?|dogs?|birds?|doves?|eagles?|horses?|camels?|deer|lions?|wolves|wolf|creatures?|beings?|characters?|angels?|prophets?))*',
  'gi',
);

// Founder-authorized Option B (2026-12-31): disembodied modest hands/palms/fingers without faces/heads are permitted;
// all faces, heads, eyes, full humans, silhouettes, animals, and birds remain strictly blocked/reframed.
const LIVING_BEING_PROMPT_RE = new RegExp(
  '(?:\\b(?:person|persons|people|human|humans|man|men|woman|women|child|children|boy|boys|girl|girls|baby|babies|mother|mothers|father|fathers|traveler|travelers|shepherd|shepherds|fisherman|fishermen|knight|knights|face|faces|head|heads|portrait|portraits|silhouette|silhouettes|figure|figures|pilgrim|pilgrims|worshipper|worshippers|sheikh|sheikhs|body|bodies|eye|eyes|smile|crowd|crowds|family|families|elder|elders|believer|believers|neighbor|neighbors|stranger|strangers|animal|animals|cat|cats|dog|dogs|bird|birds|dove|doves|eagle|eagles|horse|horses|stallion|sheep|camel|camels|deer|lion|lions|wolf|wolves|fish|butterfly|butterflies|sparrow|falcon|hawk|owl|fox|bear|whale|dolphin|creature|creatures|angel|angels|prophet|prophets|character|characters|wing|wings)\\b|' +
  '(?<![\\u0621-\\u064A])(?:[وفبلك]?ال|[وفبل])?(?:رجل|امراة|امراه|طفل|اطفال|انسان|اشخاص|شخص|بشر|وجه|وجوه|راس|رأس|حيوان|حيوانات|قط|قطة|قطه|كلب|طائر|طيور|حمامة|عصفور|حصان|جمل|اسد|مخلوق|مخلوقات|كائنات\\s+حية|ذوات\\s+ارواح|مسافر|مصلي|عابد)(?![\\u0621-\\u064A]))',
  'gi',
);

export function channelForbidsAiLivingBeings(channelId = '', { allowAiLivingBeings = null, isScenicOnly = false } = {}) {
  if (typeof allowAiLivingBeings === 'boolean') return !allowAiLivingBeings;
  const ch = String(channelId || '').trim().toLowerCase();
  if (ch === 'zozo_crew') return false;
  if (ch === 'tamanina_space') return true;
  return Boolean(isScenicOnly && ch && ch !== 'zozo_crew');
}

// "no clear faces", "no full human figures": a negation covers the being it introduces.
const EXTRA_NEGATED_LOCK_RE = /\b(?:no|without|zero|never)\s+(?:[a-z-]+\s+){0,3}?(?:heads?|faces?|eyes?|humans?|persons?|people|silhouettes?|figures?|bodies|body|animals?|birds?|creatures?|beings?)\b(?:\s+(?:figures?|faces?|silhouettes?|beings?))?/gi;

export function detectPositiveLivingBeingsInPrompt(promptText = '') {
  const raw = String(promptText || '').trim();
  if (!raw) return { has_living_beings: false, matched_terms: [], has_modest_hands: false };
  const positiveOnly = raw.replace(NEGATED_CREATURE_CLAUSE_RE, ' ').replace(EXTRA_NEGATED_LOCK_RE, ' ');
  const hasModestHands = MODEST_HAND_MENTION_RE.test(positiveOnly);
  const headedScanText = positiveOnly.replace(MODEST_POSSESSIVE_HAND_PHRASE_RE, ' ');
  const matched = [];
  for (const m of headedScanText.matchAll(LIVING_BEING_PROMPT_RE)) {
    const tok = String(m[0] || '').trim().toLowerCase();
    if (tok && !matched.includes(tok)) matched.push(tok);
  }
  return { has_living_beings: matched.length > 0, matched_terms: matched, has_modest_hands: hasModestHands };
}

/** Whole clauses only, so an employee's closing instructions are never cut mid-sentence. */
function fitPrompt(text, limit = 1200) {
  const clean = String(text || '').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  return cut.slice(0, cut.lastIndexOf(',') > 0 ? cut.lastIndexOf(',') : limit).replace(/[\s,]+$/, '');
}

/** The employee's own place, objects and light without the living being. Empty when nothing of the scene is left. */
export function removeLivingBeingsFromPrompt(promptText = '') {
  const clauses = String(promptText || '')
    .replace(NEGATED_CREATURE_CLAUSE_RE, ' ')
    .replace(EXTRA_NEGATED_LOCK_RE, ' ')
    .split(/\s*,\s*/)
    .map((clause) => clause
      .replace(LIVING_BEING_PROMPT_RE, ' ')
      .replace(/\s*'s\b/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^(?:\s*(?:an?|the|and|of)\b)+/i, ' ')
      .trim())
    .filter((clause) => (clause.match(/[A-Za-z]{3,}/g) || []).length >= 2);
  const cleaned = fitPrompt(clauses.join(', '));
  return !cleaned || detectPositiveLivingBeingsInPrompt(cleaned).has_living_beings ? '' : cleaned;
}

/**
 * `visualVerdict` is the decision AGT-15 already took by meaning in the Studio ("none" | "modest_hands"). It is applied as is.
 * Without it the word scan is the fail-closed fallback. `prompt_en === ''` means the picture must not be synthesized.
 */
export function sanitizeAiVisualPromptForChannel(promptText = '', {
  channelId = '',
  allowAiLivingBeings = null,
  isScenicOnly = false,
  visualVerdict = null,
} = {}) {
  const raw = String(promptText || '').trim();
  const policy = 'SMART_AI_LIVING_BEINGS_ROUTER';
  if (!channelForbidsAiLivingBeings(channelId, { allowAiLivingBeings, isScenicOnly })) {
    return { policy, enforced: false, reframed: false, matched_terms: [], prompt_en: raw };
  }
  const judged = visualVerdict === 'none' || visualVerdict === 'modest_hands';
  const scan = judged
    ? { has_living_beings: false, matched_terms: [], has_modest_hands: visualVerdict === 'modest_hands' }
    : detectPositiveLivingBeingsInPrompt(raw);
  const decided = { policy, enforced: true, matched_terms: scan.matched_terms, decided_by: judged ? 'AGT-15' : 'offline_word_scan' };
  if (!scan.has_living_beings) {
    const lockEn = scan.has_modest_hands ? AI_MODEST_HANDS_NO_FACE_LOCK_EN : AI_NO_LIVING_BEINGS_LOCK_EN;
    const body = fitPrompt(raw);
    return {
      ...decided,
      reframed: false,
      modest_hands_permitted: Boolean(scan.has_modest_hands),
      prompt_en: body.endsWith(lockEn) ? body : `${body}, ${lockEn}`,
    };
  }
  const kept = removeLivingBeingsFromPrompt(raw);
  return { ...decided, reframed: true, prompt_en: kept ? `${kept}, ${AI_NO_LIVING_BEINGS_LOCK_EN}` : '' };
}
