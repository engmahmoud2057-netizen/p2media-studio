/**
 * P2Media Clean Architecture — Smart AI Living-Beings Visual Policy (Domain)
 * ==========================================================================
 * 100% pure zero-I/O domain mirror of `studio/ai_visual_policy_router.py`.
 * Protects Cloudflare Workers AI (FLUX) generation boundaries on religious /
 * scenic-only channels without ever interfering in employee story decisions
 * and without crashing requests.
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

const METAPHOR_RULES = [
  [
    /\b(?:pray|praying|prayer|dua|sujood|mosque|masjid|mihrab|worship|pilgrim|quran)\b/i,
    'serene sunlit mosque courtyard and woven prayer mat facing a carved stone arch bathed in warm golden dawn rays, floating dust motes, quiet spiritual sanctuary',
  ],
  [
    /\b(?:tea|coffee|cup|mug)\b/i,
    'warm steaming ceramic tea cup resting beside an open notebook on a wooden sill next to a rain-streaked glass window, cozy amber interior lamp glow, quiet cinematic still life',
  ],
  [
    /\b(?:traveler|walking|walk|journey|path|road|desert|dune|caravan|footsteps)\b/i,
    'winding peaceful path across sweeping golden desert dunes with soft fading footprints leading toward warm horizon light at golden hour, expansive atmospheric landscape',
  ],
  [
    /\b(?:bird|birds|dove|eagle|hawk|soar|soaring|fly|flying|wings|sea|ocean|waves|shore|beach)\b/i,
    'luminous golden clouds and radiant sunbeams reflected over a tranquil turquoise ocean horizon at dawn, gentle rolling ripples, expansive peaceful sky',
  ],
  [
    /\b(?:night|star|stars|starry|moon|crescent|lantern|candle|dark|lonely|grief|hope|peace|silence|calm)\b/i,
    'glowing warm brass lantern resting on a quiet stone terrace under a vast deep-indigo starry sky and soft crescent moon, serene atmospheric contrast',
  ],
  [
    /\b(?:garden|tree|forest|flower|meadow|mountain|valley|river|lake|spring|nature|mist)\b/i,
    'sun-dappled misty green valley with gentle flowing stream, ancient olive trees, and soft morning sunbeams filtering through clear mountain air',
  ],
];

const MOOD_TOKENS_RE = /\b(?:dawn|sunrise|sunset|golden\s+hour|twilight|midnight|starry|rainy|misty|foggy|warm|amber|cool|deep\s+blue|emerald|minimalist|cinematic|dramatic\s+lighting|soft\s+light|volumetric\s+rays|candlelight|lantern\s+glow|autumn|winter|spring|summer|tranquil|serene|peaceful|moody|high\s+contrast)\b/gi;

export function channelForbidsAiLivingBeings(channelId = '', { allowAiLivingBeings = null, isScenicOnly = false } = {}) {
  if (typeof allowAiLivingBeings === 'boolean') return !allowAiLivingBeings;
  const ch = String(channelId || '').trim().toLowerCase();
  if (ch === 'zozo_crew') return false;
  if (ch === 'tamanina_space') return true;
  return Boolean(isScenicOnly && ch && ch !== 'zozo_crew');
}

const EXTRA_NEGATED_LOCK_RE = /\b(?:strictly\s+|explicitly\s+)?(?:no|without|zero|never)\s+(?:any\s+)?(?:full\s+|living\s+|human\s+)*(?:heads?|faces?|eyes?|humans?|people|silhouettes?|animals?|birds?|creatures?)\b/gi;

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

const OBJECT_FOCUS_STRIP_PATTERNS = [
  /\b(?:a\s+|an\s+|the\s+)?(?:warm\s+|elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+)*(?:human\s+|man'?s?\s+|woman'?s?\s+|person'?s?\s+|craftsman'?s?\s+|carpenter'?s?\s+|artisan'?s?\s+|worker'?s?\s+)?(?:weathered\s+|aged\s+|gentle\s+|steady\s+)*(?:hand|hands|palm|palms|fingers?)\s+(?:gently\s+|softly\s+|warmly\s+|carefully\s+|slowly\s+)?(?:holding|gripping|lifting|pouring|touching|reaching\s+for|cradling|guiding|turning|cutting|carving|shaping|measuring|resting\s+on|working\s+on|placing|opening|closing)\b/gi,
  /\b(?:a\s+|an\s+|the\s+)?(?:elderly\s+|young\s+|modest\s+|egyptian\s+|arab\s+|weathered\s+)*(?:carpenter'?s?|craftsman'?s?|artisan'?s?|worker'?s?|man'?s?|woman'?s?|person'?s?|human'?s?)\s+(?:weathered\s+|aged\s+)?(?:hand|hands|palm|palms|fingers?|face|eyes|silhouette|body)\b/gi,
];

export function reframePromptToSymbolicEnvironment(promptText = '') {
  const raw = String(promptText || '').trim();
  let cleaned = raw;
  for (const pat of OBJECT_FOCUS_STRIP_PATTERNS) {
    cleaned = cleaned.replace(pat, '');
  }
  cleaned = cleaned.replace(/\s*:\s*,\s*/g, ': ').replace(/\s*,\s*,+/g, ', ').replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '');
  if (cleaned.length >= 18 && !detectPositiveLivingBeingsInPrompt(cleaned).has_living_beings) {
    return `${cleaned.slice(0, 360)}, ${AI_NO_LIVING_BEINGS_LOCK_EN}`;
  }
  const moods = [...new Set([...raw.matchAll(MOOD_TOKENS_RE)].map((m) => String(m[0] || '').trim().toLowerCase()))].slice(0, 4);
  const moodSuffix = moods.length ? `, ${moods.join(', ')}` : '';
  for (const [re, metaphor] of METAPHOR_RULES) {
    if (re.test(raw)) return `${metaphor}${moodSuffix}, ${AI_NO_LIVING_BEINGS_LOCK_EN}`;
  }
  return `serene atmospheric architectural archway opening onto a tranquil sunlit natural horizon${moodSuffix}, rich cinematic depth, ${AI_NO_LIVING_BEINGS_LOCK_EN}`;
}

export function sanitizeAiVisualPromptForChannel(promptText = '', {
  channelId = '',
  allowAiLivingBeings = null,
  isScenicOnly = false,
} = {}) {
  const raw = String(promptText || '').trim();
  if (!channelForbidsAiLivingBeings(channelId, { allowAiLivingBeings, isScenicOnly })) {
    return {
      policy: 'SMART_AI_LIVING_BEINGS_ROUTER',
      enforced: false,
      reframed: false,
      matched_terms: [],
      prompt_en: raw,
    };
  }
  const scan = detectPositiveLivingBeingsInPrompt(raw);
  if (!scan.has_living_beings) {
    const lockEn = scan.has_modest_hands ? AI_MODEST_HANDS_NO_FACE_LOCK_EN : AI_NO_LIVING_BEINGS_LOCK_EN;
    return {
      policy: 'SMART_AI_LIVING_BEINGS_ROUTER',
      enforced: true,
      reframed: false,
      matched_terms: [],
      modest_hands_permitted: Boolean(scan.has_modest_hands),
      prompt_en: `${raw.slice(0, 420)}, ${lockEn}`,
    };
  }
  return {
    policy: 'SMART_AI_LIVING_BEINGS_ROUTER',
    enforced: true,
    reframed: true,
    matched_terms: scan.matched_terms,
    prompt_en: reframePromptToSymbolicEnvironment(raw),
  };
}
