/**
 * P2Media Clean Architecture — Competitor Scout & Critic Pure Ranking/Token Policies (Domain)
 * ============================================================================================
 */

import { cairoNow } from "../media/creator-core-policies.js";
import { containsCredentialPattern } from "../security/credential-policy.js";
import { buildMissionScoutQueries } from "../channel/mission-contract-policies.js";

export const DYNAMIC_ARABIC_SCOUT_QUERY_POOL = Object.freeze([
  'قصة قصيرة مؤثرة #shorts',
  'حكمة تغير حياتك #shorts',
  'موقف إنساني حقيقي مصر #shorts',
  'علم النفس العلاقات #shorts',
  'سر النجاح والرزق #shorts',
  'تأملات قصيرة راحة نفسية #shorts',
  'قصة حقيقية قصيرة عبرة #shorts',
  'تطوير الذات والعادات #shorts',
  'حكايات من الشارع المصري #shorts',
]);

export function selectDailyScoutQueries(dateStr = cairoNow().date, trendQueries = [], { missionContract = null } = {}) {
  if (missionContract && typeof missionContract === 'object') {
    return buildMissionScoutQueries({
      missionContract,
      dateStr,
      trendQueries,
      fallbackPool: missionContract.language?.startsWith('en') ? undefined : DYNAMIC_ARABIC_SCOUT_QUERY_POOL,
    });
  }
  const dayNum = Number(String(dateStr || '').replace(/\D/g, '').slice(-4)) || 1;
  const picks = [];
  for (let i = 0; i < 3; i += 1) {
    picks.push(DYNAMIC_ARABIC_SCOUT_QUERY_POOL[(dayNum * 3 + i) % DYNAMIC_ARABIC_SCOUT_QUERY_POOL.length]);
  }
  const cleanTrend = (Array.isArray(trendQueries) ? trendQueries : [])
    .map((q) => String(q || '').trim())
    .find((q) => q.length >= 4 && q.length <= 42 && /[\u0600-\u06FF]/.test(q));
  if (cleanTrend) picks[2] = `${cleanTrend} #shorts`;
  return [...new Set(picks)].slice(0, 3);
}


const INCOMPATIBLE_CREED_OR_OFFNICHE_RE = /\b(?:ramayana|mahabharata|shiva|vishnu|krishna|hanuman|ganesh|bhakti|mantra|puja|astrology|horoscope|zodiac|tarot|bhaox)\b|(?:حظك\s+اليوم|(?:قراءة|توقعات|حظوظ|تفسير)?\s*الأبراج|برجك\s+اليوم|قراءة\s+الفنجان|تاروت|سحر\s+وشعوذة)/iu;
const NON_ARABIC_FOREIGN_SCRIPT_RE = /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0B80-\u0BFF\u0C00-\u0C7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/u;

/**
 * Pure domain eligibility guard for Marwan (AGT-02) competitor videos.
 * Prevents foreign-language / mythological leaks (e.g. Hindi Ramayana shorts) from polluting
 * Arabic reflective channels like `tamanina_space`, while preserving native English scouting
 * for future English channels.
 */
export function isCompetitorVideoEligibleForChannel(video, { channelId = 'tamanina_space', language = '', strictCreedGuard = null } = {}) {
  if (!video || typeof video !== 'object') return { eligible: false, reason: 'EMPTY_VIDEO' };
  const title = String(video.title || '').trim();
  const channelTitle = String(video.channel_title || '').trim();
  const desc = String(video.description || '').trim();
  const blob = `${title} ${channelTitle} ${desc}`;
  const langNorm = String(language || '').trim().toLowerCase();
  const cid = String(channelId || '').trim().toLowerCase();
  const isArabicChannel = langNorm
    ? langNorm.startsWith('ar')
    : !/^en(?:$|[_-])|english|physics_en|global_en/.test(cid);
  const applyCreedGuard = typeof strictCreedGuard === 'boolean' ? strictCreedGuard : (cid === 'tamanina_space');

  if (applyCreedGuard && INCOMPATIBLE_CREED_OR_OFFNICHE_RE.test(blob)) {
    return { eligible: false, reason: 'INCOMPATIBLE_CREED_OR_OFFNICHE' };
  }
  if (NON_ARABIC_FOREIGN_SCRIPT_RE.test(`${title} ${channelTitle}`)) {
    return { eligible: false, reason: 'FOREIGN_NON_TARGET_SCRIPT' };
  }
  if (isArabicChannel) {
    const arabicCharsTitle = (title.match(/[\u0600-\u06FF]/g) || []).length;
    const arabicCharsMeta = (`${title} ${channelTitle} ${desc}`.match(/[\u0600-\u06FF]/g) || []).length;
    const ytLang = String(video.default_audio_language || video.default_language || '').toLowerCase();
    const hasArabicScript = arabicCharsTitle >= 4 || (arabicCharsMeta >= 8 && (!ytLang || ytLang.startsWith('ar')));
    if (!hasArabicScript) {
      return { eligible: false, reason: 'NON_ARABIC_CANDIDATE_FOR_ARABIC_CHANNEL' };
    }
  } else {
    const latinChars = (title.match(/[A-Za-z]/g) || []).length;
    if (latinChars < 4) {
      return { eligible: false, reason: 'NON_ENGLISH_CANDIDATE_FOR_ENGLISH_CHANNEL' };
    }
  }
  return { eligible: true, reason: 'ELIGIBLE' };
}

/**
 * Derive a YouTube channel's deterministic Uploads Playlist ID (`UC...` -> `UU...`)
 * so baseline views cost 1 quota unit (`playlistItems.list`) instead of 100 (`search.list`)!
 */
export function deriveUploadsPlaylistId(channelId = '', explicitUploadsPlaylistId = '') {
  const explicit = String(explicitUploadsPlaylistId || '').trim();
  if (/^UU[A-Za-z0-9_-]{10,}$/.test(explicit)) return explicit;
  const cid = String(channelId || '').trim();
  if (/^UC[A-Za-z0-9_-]{10,}$/.test(cid)) return `UU${cid.slice(2)}`;
  return '';
}

/**
 * Compute statistical MEDIAN (never mean!) of a channel's recent upload views.
 * Excludes the candidate breakout video itself when >= 4 recent items are available
 * so a breakout hit never inflates its own baseline.
 */
export function computeChannelBaselineMedianViews(recentItems = [], { excludeVideoId = '' } = {}) {
  const list = Array.isArray(recentItems) ? recentItems : [];
  const exId = String(excludeVideoId || '').trim();
  const normalizeEntry = (entry) => {
    if (typeof entry === 'number') return { id: '', views: entry };
    if (entry && typeof entry === 'object') {
      return {
        id: String(entry.video_id || entry.id || '').trim(),
        views: Number(entry.views ?? entry.viewCount ?? NaN),
      };
    }
    return { id: '', views: Number(entry) };
  };
  const validAll = list
    .map(normalizeEntry)
    .filter((e) => Number.isFinite(e.views) && e.views >= 0);
  if (validAll.length < 3) return null;

  const withoutTarget = (exId && validAll.length >= 4)
    ? validAll.filter((e) => e.id !== exId)
    : validAll;
  const sample = (withoutTarget.length >= 3 ? withoutTarget : validAll)
    .map((e) => e.views)
    .sort((a, b) => a - b);

  const mid = Math.floor(sample.length / 2);
  const medianRaw = sample.length % 2 === 1
    ? sample[mid]
    : (sample[mid - 1] + sample[mid]) / 2;
  return Math.max(100, Math.round(medianRaw));
}

export function computeOutlierRank(video) {
  const views = Math.max(0, Number(video?.views || 0));
  const subs = Math.max(500, Number(video?.subscribers || 500));
  const likes = Math.max(0, Number(video?.likes || 0));
  const comments = Math.max(0, Number(video?.comments || 0));
  const baselineMedian = Number(video?.channelBaselineViews ?? video?.channel_median_views ?? 0);
  const hasTrueMedian = Number.isFinite(baselineMedian) && baselineMedian > 0;
  const subscriberOutlierRatio = Number((views / subs).toFixed(2));
  const outlierRatio = hasTrueMedian
    ? Number((views / Math.max(100, baselineMedian)).toFixed(2))
    : subscriberOutlierRatio;
  const outlierBasis = hasTrueMedian ? 'channel_median_views' : 'subscriber_fallback';
  const engagementPct = Number((((likes + comments * 3) / Math.max(1, views)) * 100).toFixed(2));
  // Preserve exact legacy linear curve <= 25x while adding logarithmic headroom for 50x-300x true outliers!
  const superOutlierBonus = (hasTrueMedian && outlierRatio > 25)
    ? Math.min(28, Math.log10(outlierRatio / 25 + 1) * 18)
    : 0;
  const score = Number((
    Math.min(25, outlierRatio) * 3.2
    + superOutlierBonus
    + Math.min(20, engagementPct) * 1.5
    + Math.log10(Math.max(10, views)) * 4
  ).toFixed(2));
  return {
    outlierRatio,
    outlierBasis,
    channelMedianViews: hasTrueMedian ? Math.round(baselineMedian) : null,
    subscriberOutlierRatio,
    engagementPct,
    score,
  };
}


export const ARABIC_STOPWORDS = new Set([
  'في', 'من', 'علي', 'عن', 'الي', 'هذا', 'هذه', 'اللي', 'ده', 'دي', 'مش', 'مع', 'كان', 'كانت',
  'كل', 'بين', 'قبل', 'بعد', 'بس', 'لو', 'هو', 'هي', 'انا', 'انت', 'لك', 'له', 'لها', 'لما',
  'ليه', 'ازاي', 'ايه', 'الذي', 'التي', 'ان', 'انك', 'انها', 'انه', 'مساحه', 'طمانينه', 'قصه',
  'حكايه', 'فيديو', 'شورت', 'قصير', 'قصيره', 'موقف', 'فكره', 'تجربه', 'واحد', 'واحده', 'جدا',
  'حقيقي', 'حقيقيه', 'يومي', 'يوميه', 'جديد', 'جديده', 'شيء', 'حاجه', 'الناس', 'حياتك', 'حياتنا',
]);

export function extractNormalizedArabicTokens(text = '') {
  const norm = String(text || '')
    .normalize('NFKC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!norm) return [];
  const raw = norm.split(' ');
  const tokens = [];
  for (let w of raw) {
    if (w.length < 3) continue;
    if (w.startsWith('ال') && w.length >= 5) w = w.slice(2);
    if (w.length < 3 || ARABIC_STOPWORDS.has(w)) continue;
    tokens.push(w);
  }
  return Array.from(new Set(tokens));
}

const SEO_SECRET_TOKEN_RE = /(?:^|[^A-Za-z0-9])(?:sk|ghp|hf|gsk|AIza|ya29)[-_A-Za-z0-9.]{12,}/i;

function sanitizeSeoChip(raw, maxLen = 42) {
  const clean = String(raw || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[\x00-\x1f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,،؛:.•\-–—]+|[,،؛:.•\-–—]+$/g, '')
    .trim();
  if (!clean || clean.length < 2 || clean.length > maxLen || containsCredentialPattern(clean) || SEO_SECRET_TOKEN_RE.test(clean)) return '';
  return clean;
}

/**
 * Pure domain extractor for competitor YouTube snippet tags & description hashtags (zero extra API quota).
 */
export function extractCompetitorSeoMetadata(snippet = {}) {
  const tags = [];
  const seenTags = new Set();
  for (const raw of (Array.isArray(snippet?.tags) ? snippet.tags : [])) {
    const t = sanitizeSeoChip(raw, 42);
    const key = t.toLowerCase();
    if (!t || seenTags.has(key)) continue;
    seenTags.add(key);
    tags.push(t);
    if (tags.length >= 12) break;
  }

  const hashtags = [];
  const seenHash = new Set();
  const textBlob = `${String(snippet?.title || '')} ${String(snippet?.description || '')}`;
  const matches = textBlob.match(/#[\p{L}\p{N}_]{2,34}/gu) || [];
  for (const raw of matches) {
    const h = sanitizeSeoChip(raw, 36);
    const key = h.toLowerCase();
    if (!h || seenHash.has(key)) continue;
    seenHash.add(key);
    hashtags.push(h);
    if (hashtags.length >= 8) break;
  }
  return { competitor_tags: tags, competitor_hashtags: hashtags };
}

const SPAM_OR_PLATFORM_HASHTAGS = new Set([
  'shorts', 'short', 'ytshorts', 'youtubeshorts', 'youtube', 'reels', 'tiktok',
  'fyp', 'foryou', 'foryoupage', 'viral', 'trending', 'explore', 'trend',
  'اكسبلور', 'ترند', 'ترندات', 'ريلز', 'شورتس', 'يوتيوب', 'تيك_توك', 'فيديو',
]);

function normalizeBrandStem(s = '') {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0621-\u064A]+/g, '');
}

/**
 * Pure domain filter for competitor hashtags (YPP Misleading-Metadata Safe):
 * Preserves topical/search hashtags (`#شكر_النعم`, `#عادات`, `#استمرارية`) for Suggested-Videos
 * resonance while strictly removing spam (`#fyp`, `#اكسبلور`), platform boilerplate (`#shorts`),
 * and rival channel self-brand / series names so we NEVER impersonate another creator.
 */
const GENERIC_CHANNEL_PREFIXES = new Set([
  'قناه', 'قناة', 'صفحه', 'صفحة', 'موسسه', 'مؤسسة', 'استوديو', 'شبكه', 'شبكة', 'منصه', 'منصة',
  'channel', 'official', 'studio', 'media', 'tv', 'the',
]);

export function filterTopicalCompetitorHashtags(rawHashtags = [], { channelTitles = [], ownChannelName = '' } = {}) {
  const rivalExact = new Set();
  for (const ch of (Array.isArray(channelTitles) ? channelTitles : [])) {
    const full = normalizeBrandStem(ch);
    if (full.length >= 4) rivalExact.add(full);
    const words = String(ch || '').split(/[\s|\-–—_/]+/).map(normalizeBrandStem).filter((w) => w.length >= 4);
    const nonGenericWords = words.filter((w) => !GENERIC_CHANNEL_PREFIXES.has(w));
    const primaryBrand = nonGenericWords[0];
    if (primaryBrand && primaryBrand.length >= 5) rivalExact.add(primaryBrand);
    const strippedFull = nonGenericWords.join('');
    if (strippedFull.length >= 4) rivalExact.add(strippedFull);
  }
  const ownNorm = normalizeBrandStem(ownChannelName);
  const out = [];
  const seen = new Set();
  for (const raw of (Array.isArray(rawHashtags) ? rawHashtags : [])) {
    const h = sanitizeSeoChip(raw, 36);
    if (!h || !h.startsWith('#')) continue;
    const bodyRaw = h.slice(1).trim();
    const bodyNorm = normalizeBrandStem(bodyRaw);
    if (!bodyNorm || bodyNorm.length < 3) continue;
    if (SPAM_OR_PLATFORM_HASHTAGS.has(bodyRaw.toLowerCase()) || SPAM_OR_PLATFORM_HASHTAGS.has(bodyNorm)) continue;
    if (ownNorm && bodyNorm === ownNorm) continue;
    if (rivalExact.has(bodyNorm)) continue;
    if (seen.has(bodyNorm)) continue;
    seen.add(bodyNorm);
    out.push(h);
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Pure domain filter for competitor YouTube tags (strips platform spam, rival channel brand names,
 * and overly long truncated sentences while preserving genuine Arabic/English search phrases).
 */
export function filterTopicalCompetitorTags(rawTags = [], { channelTitles = [], ownChannelName = '' } = {}) {
  const rivalExact = new Set();
  for (const ch of (Array.isArray(channelTitles) ? channelTitles : [])) {
    const full = normalizeBrandStem(ch);
    if (full.length >= 4) rivalExact.add(full);
    const words = String(ch || '').split(/[\s|\-–—_/]+/).map(normalizeBrandStem).filter((w) => w.length >= 4);
    const nonGenericWords = words.filter((w) => !GENERIC_CHANNEL_PREFIXES.has(w));
    const primaryBrand = nonGenericWords[0];
    if (primaryBrand && primaryBrand.length >= 5) rivalExact.add(primaryBrand);
    const strippedFull = nonGenericWords.join('');
    if (strippedFull.length >= 4) rivalExact.add(strippedFull);
  }
  const ownNorm = normalizeBrandStem(ownChannelName);
  const out = [];
  const seen = new Set();
  for (const raw of (Array.isArray(rawTags) ? rawTags : [])) {
    const t = sanitizeSeoChip(raw, 42);
    if (!t || t.length < 2) continue;
    if (t.split(/\s+/).length > 5) continue;
    const norm = normalizeBrandStem(t);
    if (!norm || norm.length < 2) continue;
    if (SPAM_OR_PLATFORM_HASHTAGS.has(t.toLowerCase()) || SPAM_OR_PLATFORM_HASHTAGS.has(norm)) continue;
    if (ownNorm && norm === ownNorm) continue;
    if (rivalExact.has(norm)) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(t);
    if (out.length >= 10) break;
  }
  return out;
}

/**
 * Pure Topic-Relevance Gate for Competitor SEO Signals:
 * - Always keeps live topic-mined competitor tags/hashtags (already queried for today's topic).
 * - Filters Marwan's general daily radar items so an unrelated rival video (e.g., romantic novels
 *   or gratitude tags on a morning-routine episode) NEVER bleeds off-topic tags/hashtags into the episode!
 */
export function selectTopicRelevantCompetitorSeo({
  topicAr = '',
  titleAr = '',
  ownChannelName = '',
  liveCompetitorTags = [],
  liveCompetitorHashtags = [],
  liveChannelTitles = [],
  marwanItems = [],
} = {}) {
  const topicBlob = `${String(topicAr || '')} ${String(titleAr || '')}`.trim();
  const topicTokens = new Set([
    ...extractNormalizedArabicTokens(topicBlob).filter((t) => t.length >= 3 && !GENERIC_WAVE_NOISE_TOKENS.has(t)),
    ...((topicBlob.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !GENERIC_WAVE_NOISE_TOKENS.has(w))),
  ]);

  const matchedMarwanTags = [];
  const matchedMarwanHashes = [];
  const matchedMarwanTitles = [];
  let matchedMarwanCount = 0;
  let skippedOfftopicMarwanCount = 0;

  for (const it of (Array.isArray(marwanItems) ? marwanItems : [])) {
    if (!it || typeof it !== 'object') continue;
    const itemTokens = extractWaveConceptTokens(it);
    const hasOverlap = topicTokens.size > 0 && itemTokens.some((tok) => topicTokens.has(tok));
    if (!hasOverlap) {
      skippedOfftopicMarwanCount += 1;
      continue;
    }
    matchedMarwanCount += 1;
    if (it.channel_title) matchedMarwanTitles.push(it.channel_title);
    if (Array.isArray(it.competitor_tags)) matchedMarwanTags.push(...it.competitor_tags);
    if (Array.isArray(it.competitor_hashtags)) matchedMarwanHashes.push(...it.competitor_hashtags);
  }

  const allChannelTitles = [
    ...(Array.isArray(liveChannelTitles) ? liveChannelTitles : []),
    ...matchedMarwanTitles,
  ].filter(Boolean);

  const competitorHashtags = filterTopicalCompetitorHashtags(
    [
      ...(Array.isArray(liveCompetitorHashtags) ? liveCompetitorHashtags : []),
      ...matchedMarwanHashes,
    ],
    { channelTitles: allChannelTitles, ownChannelName },
  ).slice(0, 6);

  const competitorTags = filterTopicalCompetitorTags(
    [
      ...(Array.isArray(liveCompetitorTags) ? liveCompetitorTags : []),
      ...matchedMarwanTags,
    ],
    { channelTitles: allChannelTitles, ownChannelName },
  ).slice(0, 8);

  return {
    competitor_hashtags: competitorHashtags,
    competitor_tags: competitorTags,
    matched_marwan_count: matchedMarwanCount,
    skipped_offtopic_marwan_count: skippedOfftopicMarwanCount,
  };
}

/**
 * Pure domain aggregator combining observed competitor tags/hashtags/SEO lessons with live Egypt YouTube Autocomplete
 * for Adam (AGT-08), Salma (AGT-03), Kareem (AGT-01), Marwan (AGT-02), and the Dawn Council.
 */
export function buildCompetitorSeoDigest(items = [], { liveAutocomplete = [] } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const tags = [];
  const seenTags = new Set();
  const hashtags = [];
  const seenHash = new Set();
  const lessons = [];

  for (const it of list) {
    for (const raw of (Array.isArray(it.competitor_tags) ? it.competitor_tags : [])) {
      const t = sanitizeSeoChip(raw, 42);
      if (t && !seenTags.has(t.toLowerCase()) && tags.length < 12) {
        seenTags.add(t.toLowerCase());
        tags.push(t);
      }
    }
    for (const raw of (Array.isArray(it.competitor_hashtags) ? it.competitor_hashtags : [])) {
      const h = sanitizeSeoChip(raw, 36);
      if (h && !seenHash.has(h.toLowerCase()) && hashtags.length < 8) {
        seenHash.add(h.toLowerCase());
        hashtags.push(h);
      }
    }
    const lesson = sanitizeSeoChip(it.seo_and_title_secret_ar, 140);
    if (lesson && lessons.length < 3) lessons.push(lesson);
  }

  const auto = [];
  const seenAuto = new Set();
  for (const raw of (Array.isArray(liveAutocomplete) ? liveAutocomplete : [])) {
    const q = sanitizeSeoChip(raw, 56);
    if (q && !seenAuto.has(q.toLowerCase()) && auto.length < 10) {
      seenAuto.add(q.toLowerCase());
      auto.push(q);
    }
  }

  if (!tags.length && !hashtags.length && !lessons.length && !auto.length) return null;
  return {
    competitor_tags: tags,
    competitor_hashtags: hashtags,
    live_egypt_autocomplete: auto,
    seo_lessons_ar: lessons,
  };
}

const GENERIC_WAVE_NOISE_TOKENS = new Set([
  'shorts', 'short', 'viral', 'video', 'videos', 'trending', 'trend', 'story', 'stories',
  'facts', 'fact', 'explained', 'explain', 'secret', 'secrets', 'amazing', 'mind', 'blowing',
  'truth', 'real', 'life', 'people', 'world', 'today', 'egypt', 'arabic',
  'مصر', 'مصري', 'مصريه', 'الشارع', 'المصري', 'رزق', 'الرزق', 'صبر', 'الصبر',
  'طمانينه', 'مساحه', 'قلب', 'قلبك', 'ربنا', 'الله', 'سبحان', 'شورتس', 'مؤثر', 'مؤثره',
  'حقيقه', 'معلومه', 'معلومات', 'غريب', 'غريبه', 'اسرار', 'سر', 'عبره', 'حكمه',
]);

function extractWaveConceptTokens(video = {}) {
  const tagText = Array.isArray(video.competitor_tags) ? video.competitor_tags.slice(0, 6).join(' ') : '';
  const hashText = Array.isArray(video.competitor_hashtags)
    ? video.competitor_hashtags.slice(0, 5).map((h) => String(h || '').replace(/^#/, '')).join(' ')
    : '';
  const raw = `${video.title || ''} ${tagText} ${hashText}`;
  const arTokens = extractNormalizedArabicTokens(raw).filter((t) => !GENERIC_WAVE_NOISE_TOKENS.has(t));
  const enTokens = (raw.toLowerCase().match(/[a-z]{4,}/g) || [])
    .filter((w) => !GENERIC_WAVE_NOISE_TOKENS.has(w));
  return [...new Set([...arTokens, ...enTokens])].slice(0, 18);
}

/**
 * Pure Cross-Channel Trendjacking Wave Detector (vidIQ / YouTube Insights Multi-Channel Breakout Signal).
 * Detects when >= 2 DISTINCT channels succeed simultaneously with the same concrete concept cluster:
 *   - 2..5 distinct channels -> `TRENDJACK_HOT` (high priority: enter with a fresh value-add angle NOW!)
 *   - >= 6 distinct channels -> `SATURATING_FAST` (caution: pivot to a contrarian/deeper angle!)
 */
export function detectCrossChannelTrendWaves(videos = []) {
  const list = (Array.isArray(videos) ? videos : []).filter((v) => (
    v && v.video_id && (Number(v.outlier_ratio || 0) >= 1.5 || Number(v.views || 0) >= 15000)
  ));
  if (list.length < 2) return { waves: [], byVideoId: new Map() };

  const tokenized = list.map((v) => ({
    video: v,
    channelKey: String(v.channel_id || v.channel_title || v.video_id).trim(),
    tokens: extractWaveConceptTokens(v),
  })).filter((x) => x.tokens.length >= 2);

  // Pairwise clustering across DISTINCT channels sharing >= 2 concrete concept tokens
  const rawClusters = [];
  for (let i = 0; i < tokenized.length; i += 1) {
    const a = tokenized[i];
    const setA = new Set(a.tokens);
    const members = [a];
    const channels = new Set([a.channelKey]);
    const sharedCounter = new Map();

    for (let j = 0; j < tokenized.length; j += 1) {
      if (i === j) continue;
      const b = tokenized[j];
      if (channels.has(b.channelKey)) continue;
      const shared = b.tokens.filter((t) => setA.has(t));
      if (shared.length >= 2) {
        members.push(b);
        channels.add(b.channelKey);
        for (const t of shared) sharedCounter.set(t, (sharedCounter.get(t) || 0) + 1);
      }
    }

    if (channels.size >= 2) {
      const topConcepts = [...sharedCounter.entries()]
        .sort((x, y) => y[1] - x[1])
        .slice(0, 4)
        .map(([tok]) => tok);
      rawClusters.push({
        concepts: topConcepts,
        concept_key: [...topConcepts].sort().join('+'),
        members,
        distinct_channels_count: channels.size,
      });
    }
  }

  // Deduplicate overlapping clusters, keeping strongest distinct-channel wave first
  rawClusters.sort((a, b) => b.distinct_channels_count - a.distinct_channels_count || b.members.length - a.members.length);
  const waves = [];
  const byVideoId = new Map();
  const seenClusterKeys = new Set();

  for (const cl of rawClusters) {
    if (!cl.concept_key || seenClusterKeys.has(cl.concept_key)) continue;
    seenClusterKeys.add(cl.concept_key);
    const ratios = cl.members.map((m) => Number(m.video.outlier_ratio || 0));
    const maxOutlierRatio = Number(Math.max(0, ...ratios).toFixed(2));
    const waveStatus = cl.distinct_channels_count >= 6 ? 'SATURATING_FAST' : 'TRENDJACK_HOT';
    const waveScoreBoost = waveStatus === 'TRENDJACK_HOT'
      ? Math.min(24, 10 + cl.distinct_channels_count * 3 + (maxOutlierRatio >= 20 ? 4 : 0))
      : 4;
    const channelTitles = [...new Set(cl.members.map((m) => String(m.video.channel_title || '').trim()).filter(Boolean))].slice(0, 5);
    const videoIds = cl.members.map((m) => m.video.video_id);

    const waveObj = {
      wave_status: waveStatus,
      distinct_channels_count: cl.distinct_channels_count,
      shared_concepts: cl.concepts,
      channel_titles: channelTitles,
      video_ids: videoIds,
      max_outlier_ratio: maxOutlierRatio,
      wave_score_boost: waveScoreBoost,
    };
    waves.push(waveObj);
    for (const vid of videoIds) {
      if (!byVideoId.has(vid)) byVideoId.set(vid, waveObj);
    }
  }

  return { waves: waves.slice(0, 5), byVideoId };
}

/**
 * Fair-Budget Pure Formatter for Marwan (AGT-02) Competitor Brief (Zero-Truncation Guarantee).
 * Allocates a guaranteed per-video character budget BEFORE joining so Video #1 can NEVER starve
 * or silently chop off Video #2 (e.g. a 320.8x breakout outlier) inside workday/council/studio prompts.
 */
export function formatMarwanCompetitorBrief(items = [], { maxChars = 960 } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) return '';
  const limit = Math.max(240, Number(maxChars) || 960);
  const header = 'مذكرة مروان (AGT-02) — أسرار فيديوهات صاعدة (للاستلهام الحر الاختياري بدون أي نسخ):';
  const available = Math.max(120, limit - header.length - 1);
  const perItemBudget = Math.max(110, Math.floor((available - list.length) / list.length));

  const clip = (raw, n) => {
    const clean = String(raw || '').replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
    if (!clean || containsCredentialPattern(clean)) return '';
    return clean.length > n ? `${clean.slice(0, Math.max(1, n - 1)).trim()}…` : clean;
  };

  const formattedLines = list.map((it, idx) => {
    const ratio = Number.isFinite(Number(it.outlier_ratio)) ? `${Number(it.outlier_ratio)}x` : '?x';
    const waveTag = it.trend_wave?.distinct_channels_count >= 2
      ? (it.trend_wave.wave_status === 'SATURATING_FAST'
          ? ` | ⚠️متشبع ${it.trend_wave.distinct_channels_count}ق`
          : ` | 🔥موجة ${it.trend_wave.distinct_channels_count}ق`)
      : '';
    const prefix = `${idx + 1}) [${it.id || 'CMP'} | ${ratio}${waveTag}]`;
    const bodyBudget = Math.max(80, perItemBudget - prefix.length - 1);
    const hasVoice = Boolean(it.voice_and_delivery_secret_ar || it.pacing_and_twist_ar);
    const topicalHashes = filterTopicalCompetitorHashtags(it.competitor_hashtags || [], {
      channelTitles: it.channel_title ? [it.channel_title] : [],
    }).slice(0, 3);
    const seoBase = it.seo_and_title_secret_ar
      || (Array.isArray(it.competitor_tags) && it.competitor_tags.length ? it.competitor_tags.slice(0, 3).join('، ') : '');
    const seoRaw = [seoBase, topicalHashes.length ? topicalHashes.join(' ') : ''].filter(Boolean).join(' · ');
    const hasSeo = Boolean(seoRaw);
    const slotCount = 4 + (hasVoice ? 1 : 0) + (hasSeo ? 1 : 0);
    const titleCap = Math.min(40, Math.floor(bodyBudget * (slotCount >= 6 ? 0.11 : 0.14)));
    const fieldWeight = (1 - (slotCount >= 6 ? 0.13 : 0.16)) / Math.max(1, slotCount - 1);
    const fieldCap = Math.min(96, Math.max(36, Math.floor(bodyBudget * fieldWeight)));

    const parts = [];
    const t = clip(it.title, titleCap);
    if (t) parts.push(`«${t}»`);
    const hook = clip(it.hook_secret_ar || it.why_it_succeeded_summary_ar, fieldCap);
    if (hook) parts.push(`هوك: ${hook}`);
    const voice = hasVoice ? clip(it.voice_and_delivery_secret_ar || it.pacing_and_twist_ar, fieldCap) : '';
    if (voice) parts.push(`صوت/إيقاع: ${voice}`);
    const design = clip(it.recommended_modern_design_cue_ar || it.visual_and_design_secret_ar, fieldCap);
    if (design) parts.push(`بصريات: ${design}`);
    const seo = hasSeo ? clip(seoRaw, fieldCap) : '';
    if (seo) parts.push(`SEO: ${seo}`);
    const angle = clip(it.original_tamanina_angle_ar, fieldCap);
    if (angle) parts.push(`زاوية: ${angle}`);

    const line = `${prefix} ${parts.join(' | ')}`;
    return line.length > perItemBudget ? `${line.slice(0, perItemBudget - 1).trim()}…` : line;
  });

  const full = [header, ...formattedLines].join('\n');
  return full.length > limit ? `${full.slice(0, limit - 1).trim()}…` : full;
}

/**
 * Parses ISO-8601 YouTube `contentDetails.duration` strings (e.g. `PT8M32S`, `PT1H02M15S`, `PT45S`)
 * into exact total seconds (returns 0 if malformed).
 */
export function parseIso8601DurationSec(iso = '') {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(String(iso || '').trim());
  if (!m) return 0;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

const DEFAULT_LONGFORM_AR_SCOUT_QUERIES = Object.freeze([
  'السيرة النبوية قصص الصحابة كاملة',
  'قصص واقعية مؤثرة كاملة وعبر الحياة',
  'تأملات نفسية وإيمانية عميقة راحة البال',
  'وثائقي علمي وإيماني أسرار الكون والتفكر',
  'تدبر القرآن قصص الأنبياء كاملة',
  'تاريخ الحضارة الإسلامية والعلماء المسلمين',
  'عادات يومية تغير حياتك للأفضل تطوير الذات',
]);

/**
 * Selects 2 daily YouTube Long-Form (`> 4 min`) documentary search queries aligned with
 * the channel's open `missionContract` (explicitly stripping `#shorts` / `شورتس` markers).
 */
export function selectDailyLongformScoutQueries(dateStr = '', trendQueries = [], { missionContract = null } = {}) {
  const d = String(dateStr || '2026-01-01');
  const seed = [...d].reduce((acc, ch) => ((acc * 31) + ch.charCodeAt(0)) % 997, 13);
  const stripShorts = (q) => String(q || '')
    .replace(/#?shorts\b|شورتس|شورت/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const isArabic = !missionContract?.language || String(missionContract.language).toLowerCase().startsWith('ar');
  const pillars = Array.isArray(missionContract?.open_exploration_pillars)
    ? missionContract.open_exploration_pillars.map(stripShorts).filter((s) => s.length >= 4)
    : [];

  const pool = isArabic
    ? [
        ...pillars.map((p) => `${p} وثائقي قصة كاملة`),
        ...DEFAULT_LONGFORM_AR_SCOUT_QUERIES,
      ]
    : [
        ...pillars.map((p) => `${p} documentary full story`),
        'mini documentary deep dive explained',
        'history geography map documentary',
      ];

  const uniquePool = [...new Set(pool.map((s) => s.trim()).filter(Boolean))];
  const picked = [];
  for (const tq of (Array.isArray(trendQueries) ? trendQueries : [])) {
    const clean = stripShorts(tq);
    if (clean.length >= 4 && picked.length < 1) {
      picked.push(isArabic ? `${clean} وثائقي` : `${clean} documentary`);
    }
  }
  for (let i = 0; i < uniquePool.length && picked.length < 2; i += 1) {
    const cand = uniquePool[(seed + i * 2) % uniquePool.length];
    if (cand && !picked.includes(cand)) picked.push(cand);
  }
  return picked.slice(0, 2);
}

export function formatMarwanLongformBrief(items = [], { maxChars = 1150 } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) return '';
  const limit = Math.max(260, Number(maxChars) || 1150);
  const header = 'مذكرة مروان (AGT-02) — رادار الفيديوهات الطويلة (>4 دقائق) الصاعدة (للاستلهام الوثائقي الحر بدون نسخ):';
  const available = Math.max(140, limit - header.length - 1);
  const perItemBudget = Math.max(120, Math.floor((available - list.length) / list.length));
  const clip = (raw, n) => {
    const clean = String(raw || '').replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
    if (!clean || containsCredentialPattern(clean)) return '';
    return clean.length > n ? `${clean.slice(0, Math.max(1, n - 1)).trim()}…` : clean;
  };
  const lines = list.map((it, idx) => {
    const ratio = Number.isFinite(Number(it.outlier_ratio)) ? `${Number(it.outlier_ratio)}x` : '?x';
    const durMin = Number(it.duration_sec || 0) >= 60 ? `${Math.round(Number(it.duration_sec) / 60)}د` : 'طويل';
    const waveTag = it.trend_wave?.distinct_channels_count >= 2
      ? (it.trend_wave.wave_status === 'SATURATING_FAST'
          ? ` | ⚠️متشبع ${it.trend_wave.distinct_channels_count}ق`
          : ` | 🔥موجة ${it.trend_wave.distinct_channels_count}ق`)
      : '';
    const prefix = `${idx + 1}) [${it.id || 'LFCMP'} | ${durMin} | ${ratio}${waveTag}]`;
    const bodyBudget = Math.max(90, perItemBudget - prefix.length - 1);
    const fieldCap = Math.min(92, Math.max(36, Math.floor(bodyBudget / 5)));
    const parts = [];
    const t = clip(it.title, Math.min(44, fieldCap));
    if (t) parts.push(`«${t}»`);
    const hook = clip(it.hook_secret_ar || it.why_it_succeeded_summary_ar, fieldCap);
    if (hook) parts.push(`هوك/غلاف 16:9: ${hook}`);
    const arc = clip(it.retention_arc_secret_ar || it.pacing_and_twist_ar, fieldCap);
    if (arc) parts.push(`قوس الاحتفاظ: ${arc}`);
    const vis = clip(it.recommended_modern_design_cue_ar || it.visual_and_design_secret_ar, fieldCap);
    if (vis) parts.push(`إخراج: ${vis}`);
    const ang = clip(it.original_longform_angle_ar || it.original_tamanina_angle_ar, fieldCap);
    if (ang) parts.push(`زاوية وثائقية: ${ang}`);
    const line = `${prefix} ${parts.join(' | ')}`;
    return line.length > perItemBudget ? `${line.slice(0, perItemBudget - 1).trim()}…` : line;
  });
  const full = [header, ...lines].join('\n');
  return full.length > limit ? `${full.slice(0, limit - 1).trim()}…` : full;
}

/**
 * Senior-Grade Scalable History Context for Khalid (AGT-14) — ZERO arbitrary 8 or 20 ceiling!
 * Always combines:
 *   1) Latest 15 distinct episodes strictly ordered NEWEST-FIRST (created_at DESC)
 *   2) Archive-wide semantic/lexical near-matches across up to 500 historical episodes
 *   3) Motif saturation detector (content tokens repeated >=3 times in last 30 episodes)
 */
