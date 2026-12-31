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


const INCOMPATIBLE_CREED_OR_OFFNICHE_RE = /\b(?:ramayana|mahabharata|shiva|vishnu|krishna|hanuman|ganesh|bhakti|mantra|puja|astrology|horoscope|zodiac|tarot|bhaox)\b|(?:حظك\s+اليوم|توقعات\s+الأبراج|قراءة\s+الفنجان|تاروت|سحر\s+وشعوذة)/iu;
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

export function computeOutlierRank(video) {
  const views = Math.max(0, Number(video?.views || 0));
  const subs = Math.max(500, Number(video?.subscribers || 500));
  const likes = Math.max(0, Number(video?.likes || 0));
  const comments = Math.max(0, Number(video?.comments || 0));
  const outlierRatio = Number((views / subs).toFixed(2));
  const engagementPct = Number((((likes + comments * 3) / Math.max(1, views)) * 100).toFixed(2));
  const score = Number((Math.min(25, outlierRatio) * 3.2 + Math.min(20, engagementPct) * 1.5 + Math.log10(Math.max(10, views)) * 4).toFixed(2));
  return { outlierRatio, engagementPct, score };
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
    const prefix = `${idx + 1}) [${it.id || 'CMP'} | ${ratio}]`;
    const bodyBudget = Math.max(80, perItemBudget - prefix.length - 1);
    const hasVoice = Boolean(it.voice_and_delivery_secret_ar || it.pacing_and_twist_ar);
    const seoRaw = it.seo_and_title_secret_ar
      || (Array.isArray(it.competitor_tags) && it.competitor_tags.length ? it.competitor_tags.slice(0, 3).join('، ') : '');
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
 * Senior-Grade Scalable History Context for Khalid (AGT-14) — ZERO arbitrary 8 or 20 ceiling!
 * Always combines:
 *   1) Latest 15 distinct episodes strictly ordered NEWEST-FIRST (created_at DESC)
 *   2) Archive-wide semantic/lexical near-matches across up to 500 historical episodes
 *   3) Motif saturation detector (content tokens repeated >=3 times in last 30 episodes)
 */
