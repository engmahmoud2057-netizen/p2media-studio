/**
 * P2Media Clean Architecture — Channel Mission & Goal Sovereignty Policies (Pure Domain, Zero-I/O)
 * =================================================================================================
 * Single authoritative owner for parsing a channel's free-form Mission Contract (`mission_contract`),
 * deriving mission-aligned multi-language competitor search queries, building KV-cache-friendly
 * static mission directives, and resolving per-channel theological/verse policies dynamically.
 *
 * ZERO I/O: Never imports D1, fetch, _application/*, _infrastructure/*, or api/*.
 */

export const DEFAULT_TAMANINA_OPEN_HASANAT_PILLARS = Object.freeze([
  'مواقف من السيرة النبوية والصحابة بأسلوب قصصي عصري #shorts',
  'الأمانة وجبر الخواطر وحسن الخلق في التعامل اليومي #shorts',
  'بر الوالدين وصلة الرحم وإصلاح البيوت #shorts',
  'تفكر علمي وكوني مذهل سبحان الله #shorts',
  'سنن نبوية مهجورة وذكر خفيف وأجر عظيم #shorts',
  'الوعي النفسي الإيماني وتصفية القلب من الحسد والمقارنة #shorts',
  'إمساك اللسان ورد الغيبة والصدقة الخفية #shorts',
  'قصص أثر طيب وعلماء المسلمين وتاريخ ملهم #shorts',
  'حكاية إنسانية حقيقية مصرية فيها عبرة وأجر #shorts',
]);

export const DEFAULT_TAMANINA_SCOUT_SEED_QUERIES = Object.freeze([
  'قصص السيرة النبوية',
  'جبر الخواطر مواقف',
  'بر الوالدين قصص',
  'إعجاز علمي مذهل',
  'سنن نبوية مهجورة',
  'راحة القلب والسكينة',
  'قصص الصحابة مؤثرة',
  'علم النفس والعلاقات',
  'مواقف إنسانية مصر',
]);

export const DEFAULT_ENGLISH_GENERAL_SCOUT_POOL = Object.freeze([
  'mind blowing science fact',
  'counterintuitive physics explained',
  'surprising real story lesson',
  'everyday mystery explained',
  'hidden detail nobody notices',
  'how this actually works',
]);

function safeParseJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const p = JSON.parse(String(raw));
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}

function cleanText(v, maxLen = 400) {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  if (!s || s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.6) ? cut.slice(0, lastSpace) : cut).trim();
}

function inferLanguageFromChannel(channelRow = {}, bible = {}) {
  const explicit = String(bible?.mission_contract?.language || '').trim().toLowerCase();
  if (explicit) return explicit.slice(0, 5);
  const dialect = String(channelRow?.default_dialect || bible?.default_dialect || '').trim().toLowerCase();
  if (dialect === 'english' || dialect.startsWith('en')) return 'en';
  const cid = String(channelRow?.id || bible?.channel_slug || '').trim().toLowerCase();
  if (/^en(?:$|[_-])|english|physics_en|global_en/.test(cid)) return 'en';
  const textSample = `${channelRow?.name || ''} ${channelRow?.niche_ar || ''} ${bible?.mission_contract?.core_goal_ar || ''}`;
  const arabicCount = (textSample.match(/[\u0600-\u06FF]/g) || []).length;
  const latinCount = (textSample.match(/[A-Za-z]/g) || []).length;
  if (latinCount >= 12 && arabicCount < 4) return 'en';
  return 'ar';
}

function inferRegionFromChannel(channelRow = {}, bible = {}, language = 'ar') {
  const explicit = String(bible?.mission_contract?.region || channelRow?.country_code || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(explicit)) return explicit;
  return language.startsWith('en') ? 'US' : 'EG';
}

/**
 * Resolve verse policy dynamically from channel config / bible / mission_contract,
 * preserving 100% backward compatibility for `tamanina_space` and legacy callers.
 */
export function resolveDynamicVersePolicy(channelId = '', channelRowOrBible = null) {
  const cid = String(channelId || '').trim().toLowerCase();
  const bible = channelRowOrBible?.character_bible_json
    ? safeParseJson(channelRowOrBible.character_bible_json)
    : safeParseJson(channelRowOrBible);
  const explicit = String(bible?.mission_contract?.verse_policy || '').trim().toUpperCase();
  if (explicit === 'OPTIONAL' || explicit === 'DISABLED') return explicit;
  if (bible?.religious_policy?.verified_quran_api_only === true) return 'OPTIONAL';
  if (cid === 'tamanina_space') return 'OPTIONAL';
  return 'DISABLED';
}

/**
 * Parse a channel's canonical Mission Contract from `creator_channels` row + `character_bible_json`.
 * Works seamlessly for existing channels (`tamanina_space`, `zozo_crew`, `p2tech_yt`) AND any new channel.
 */
export function parseChannelMissionContract(channelRow = {}) {
  const row = channelRow && typeof channelRow === 'object' ? channelRow : {};
  const bible = safeParseJson(row.character_bible_json);
  const rawMission = bible?.mission_contract && typeof bible.mission_contract === 'object'
    ? bible.mission_contract
    : {};
  const channelId = String(row.id || bible.channel_slug || 'tamanina_space').trim() || 'tamanina_space';
  const language = inferLanguageFromChannel(row, bible);
  const region = inferRegionFromChannel(row, bible, language);
  const dialect = String(rawMission.dialect || row.default_dialect || (language.startsWith('en') ? 'english' : 'egyptian')).trim();
  const versePolicy = resolveDynamicVersePolicy(channelId, bible);
  const isTamanina = channelId === 'tamanina_space';

  const coreGoal = cleanText(
    rawMission.core_goal_ar
    || rawMission.core_goal
    || bible.world_premise_ar
    || row.niche_ar
    || (isTamanina
      ? 'كسب الحسنات والأجر الجاري بكل أبواب الخير والحياة والعلم والسيرة والأخلاق بأسلوب عصري صادق دون التقيّد بموضوع ضيق واحد'
      : row.name || channelId),
    420,
  );

  const openPillars = Array.isArray(rawMission.open_exploration_pillars) && rawMission.open_exploration_pillars.length
    ? rawMission.open_exploration_pillars.map((p) => cleanText(p, 120)).filter(Boolean)
    : (isTamanina ? [...DEFAULT_TAMANINA_OPEN_HASANAT_PILLARS] : []);

  const scoutSeeds = Array.isArray(rawMission.scout_seed_queries) && rawMission.scout_seed_queries.length
    ? rawMission.scout_seed_queries.map((q) => cleanText(q, 80)).filter(Boolean)
    : (isTamanina && !(Array.isArray(rawMission.open_exploration_pillars) && rawMission.open_exploration_pillars.length)
      ? [...DEFAULT_TAMANINA_SCOUT_SEED_QUERIES]
      : []);

  const forbiddenNarrowTraps = Array.isArray(rawMission.forbidden_narrow_traps) && rawMission.forbidden_narrow_traps.length
    ? rawMission.forbidden_narrow_traps.map((t) => cleanText(t, 120)).filter(Boolean)
    : (isTamanina
      ? ['حصر القناة في موضوع الرزق أو الصبر أو قلق بكرة وحده', 'الوعظ المباشر التقليدي الممل بلا قصة أو زاوية بصرية عصرية']
      : []);

  const strictCreedGuard = typeof rawMission.strict_creed_guard === 'boolean'
    ? rawMission.strict_creed_guard
    : (isTamanina || versePolicy === 'OPTIONAL');

  const scheduleHourRaw = Number(rawMission.schedule_hour_cairo);
  const scheduleHourCairo = Number.isInteger(scheduleHourRaw) && scheduleHourRaw >= 0 && scheduleHourRaw <= 23
    ? scheduleHourRaw
    : (isTamanina ? 2 : null);

  return Object.freeze({
    channel_id: channelId,
    channel_name: cleanText(row.name || channelId, 80),
    core_goal_ar: coreGoal,
    language,
    region,
    dialect,
    verse_policy: versePolicy,
    strict_creed_guard: strictCreedGuard,
    open_exploration_pillars: Object.freeze(openPillars),
    scout_seed_queries: Object.freeze(scoutSeeds),
    forbidden_narrow_traps: Object.freeze(forbiddenNarrowTraps),
    schedule_hour_cairo: scheduleHourCairo,
    has_explicit_mission: Boolean(rawMission.core_goal_ar || rawMission.core_goal),
  });
}

const ARABIC_QUERY_FILLER_WORDS = new Set([
  'مواقف', 'من', 'في', 'عن', 'على', 'مع', 'بأسلوب', 'باسلوب', 'قصصي', 'عصري',
  'التعامل', 'اليومي', 'فيها', 'عبرة', 'وأجر', 'واجر', 'سبحان', 'الله', 'تصفية',
  'حكاية', 'مذهل', 'خفيف', 'عظيم', 'ملهم',
]);
const ENGLISH_QUERY_FILLER_WORDS = new Set([
  'explained', 'visually', 'visual', 'explanation', 'breakdown', 'simply',
  'in', '30', 'seconds', 'for', 'with', 'the', 'and', 'of', 'to', 'a', 'an',
]);

/**
 * Compresses verbose human mission pillars (e.g. 8–10 word descriptions) into crisp
 * 2–4 word YouTube Search API queries (`videoDuration=short` already restricts duration,
 * so forcing 9-word phrases + `#shorts` causes YouTube `search.list` to return 0 items!).
 */
export function compactPhraseToYouTubeSearchQuery(rawPhrase = '', { isArabic = true } = {}) {
  const stripped = String(rawPhrase || '')
    .replace(/#shorts\b/gi, ' ')
    .replace(/[«»"'()[\]{}|،,;:+/\\!?؟…—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return '';
  const words = stripped.split(' ').filter(Boolean);
  if (words.length <= 3 && stripped.length <= 36) return stripped;
  const fillers = isArabic ? ARABIC_QUERY_FILLER_WORDS : ENGLISH_QUERY_FILLER_WORDS;
  const focal = words.filter((w) => {
    const clean = w.toLowerCase().replace(/^ال/, '');
    return w.length >= 2 && !fillers.has(w.toLowerCase()) && !fillers.has(clean);
  });
  const chosen = (focal.length >= 2 ? focal : words).slice(0, 3);
  return cleanText(chosen.join(' '), 38);
}

/**
 * Derive 3 fresh daily YouTube Shorts competitor search queries aligned with the channel's Mission Contract.
 * Zero I/O, deterministic day rotation, strictly scoped to channel language & goal (never leaks Arabic/Rizq
 * queries into English or unrelated channels).
 */
export function buildMissionScoutQueries({
  missionContract = null,
  dateStr = '2026-12-31',
  trendQueries = [],
  fallbackPool = [],
} = {}) {
  const mc = missionContract && typeof missionContract === 'object' ? missionContract : null;
  const dayNum = Number(String(dateStr || '').replace(/\D/g, '').slice(-4)) || 1;
  const lang = String(mc?.language || 'ar').toLowerCase();
  const isArabic = lang.startsWith('ar');

  const derivedFromGoal = [];
  if (mc) {
    for (const q of (mc.scout_seed_queries || [])) {
      const cq = compactPhraseToYouTubeSearchQuery(q, { isArabic });
      if (cq.length >= 4) derivedFromGoal.push(cq);
    }
    for (const p of (mc.open_exploration_pillars || [])) {
      const cp = compactPhraseToYouTubeSearchQuery(p, { isArabic });
      if (cp.length >= 4) derivedFromGoal.push(cp);
    }
    if (!derivedFromGoal.length && mc.core_goal_ar) {
      const compactGoal = compactPhraseToYouTubeSearchQuery(mc.core_goal_ar, { isArabic });
      if (compactGoal.length >= 4) {
        derivedFromGoal.push(compactGoal);
        if (isArabic) {
          derivedFromGoal.push(`قصص ${compactGoal}`.slice(0, 38).trim());
          derivedFromGoal.push(`حكايات ${compactGoal}`.slice(0, 38).trim());
        } else {
          derivedFromGoal.push(`${compactGoal} facts`.slice(0, 38).trim());
          derivedFromGoal.push(`${compactGoal} story`.slice(0, 38).trim());
        }
      }
    }
  }

  const rawFallback = Array.isArray(fallbackPool) && fallbackPool.length
    ? fallbackPool
    : (isArabic ? DEFAULT_TAMANINA_SCOUT_SEED_QUERIES : DEFAULT_ENGLISH_GENERAL_SCOUT_POOL);
  const compactFallbacks = rawFallback
    .map((q) => compactPhraseToYouTubeSearchQuery(q, { isArabic }))
    .filter((q) => q.length >= 4);

  const pool = derivedFromGoal.length >= 3
    ? [...new Set(derivedFromGoal)]
    : [...new Set([...derivedFromGoal, ...compactFallbacks])];

  const picks = [];
  for (let i = 0; i < Math.min(3, pool.length); i += 1) {
    picks.push(pool[(dayNum * 3 + i) % pool.length]);
  }

  const cleanTrend = (Array.isArray(trendQueries) ? trendQueries : [])
    .map((q) => compactPhraseToYouTubeSearchQuery(q, { isArabic }))
    .find((q) => q.length >= 4 && (isArabic ? /[\u0600-\u06FF]/.test(q) : /[A-Za-z]{3,}/.test(q)));
  if (cleanTrend && picks.length >= 3) {
    picks[2] = cleanTrend;
  }
  return [...new Set(picks)].slice(0, 3);
}

/**
 * Build a static, KV-cache-friendly channel mission directive (zero dynamic timestamps or live counts!)
 * that empowers agents to explore freely across every angle serving `core_goal_ar`.
 */
export function buildChannelMissionDirective(missionContract = null) {
  if (!missionContract || !missionContract.core_goal_ar) return '';
  const pillarsHint = (missionContract.open_exploration_pillars || []).length
    ? `\n- أبواب استكشاف مفتوحة تخدم الهدف (أمثلة إلهام وليست قفصاً — ابتكروا خارجها بحرية تامة): ${missionContract.open_exploration_pillars.slice(0, 6).map((p) => p.replace(/\s*#shorts/gi, '')).join(' | ')}`
    : '';
  const trapsHint = (missionContract.forbidden_narrow_traps || []).length
    ? `\n- فخاخ التقييد الضيق الممنوعة: ${missionContract.forbidden_narrow_traps.join(' | ')}`
    : '';
  return [
    `دستور هدف القناة الحر (Mission Sovereignty — «${missionContract.channel_name}»):`,
    `- الهدف الأساسي الوحيد للقناة: ${missionContract.core_goal_ar}`,
    '- هدف الفريق ونجاح المؤسسة: توصيل هذا الهدف لأكبر عدد من الناس — فيديو يوقفهم من أول لحظة ويكمّلونه ويشتركون ويرجعون. الانتشار يخدم رسالة القناة وهويتها ولا يأتي على حساب الصدق أو الضوابط.',
    '- قاعدة الحرية الكاملة: لا تتقيدوا بقالب موضوعي ضيق واحد؛ أي فكرة مبتكرة تخدم هذا الهدف بصدق وتلتزم بضوابط القناة والجمهور مرحّب بها ومطلوبة لتجديد المحتوى ومنع التكرار.',
    pillarsHint,
    trapsHint,
  ].filter(Boolean).join('\n');
}

/**
 * Pure domain resolver for a channel's autonomous Daily 5–10m Long-Form Documentary slot (`longform_daily`).
 * Strictly opt-in (`bible.longform_daily.enabled === true`) so all existing channels and tests remain 100%
 * untouched unless explicitly enabled on the channel's `character_bible_json`.
 */
export function resolveChannelLongformPolicy(channelId = '', channelRowOrBible = null) {
  const cid = String(channelId || '').trim().toLowerCase();
  const bible = channelRowOrBible?.character_bible_json
    ? safeParseJson(channelRowOrBible.character_bible_json)
    : safeParseJson(channelRowOrBible);
  const cfg = (bible?.longform_daily && typeof bible.longform_daily === 'object') ? bible.longform_daily : null;
  if (!cfg || cfg.enabled !== true) {
    return Object.freeze({
      enabled: false,
      channel_id: cid,
      slot_id: 'longform_daily',
      target_minutes_min: 5,
      target_minutes_max: 10,
      chapters_min: 6,
      chapters_max: 9,
      preferred_engine: '',
      preferred_publish_time_cairo: '21:00',
      promo_short_crosslink_enabled: false,
    });
  }
  const minM = Math.max(5, Math.min(12, Number(cfg.target_minutes_min) || 5));
  const maxM = Math.max(minM, Math.min(15, Number(cfg.target_minutes_max) || 10));
  const cMin = Math.max(5, Math.min(10, Number(cfg.chapters_min) || 6));
  const cMax = Math.max(cMin, Math.min(12, Number(cfg.chapters_max) || 9));
  const prefTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(cfg.preferred_publish_time_cairo || '').trim())
    ? String(cfg.preferred_publish_time_cairo).trim()
    : '21:00';
  return Object.freeze({
    enabled: true,
    channel_id: cid,
    slot_id: 'longform_daily',
    target_minutes_min: minM,
    target_minutes_max: maxM,
    chapters_min: cMin,
    chapters_max: cMax,
    preferred_engine: String(cfg.preferred_engine || '').trim(),
    preferred_publish_time_cairo: prefTime,
    promo_short_crosslink_enabled: cfg.promo_short_crosslink_enabled !== false,
  });
}
