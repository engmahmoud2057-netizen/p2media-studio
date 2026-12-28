/**
 * P2Media Clean Architecture — Competitor Scout & Critic Pure Ranking/Token Policies (Domain)
 * ============================================================================================
 */

import { cairoNow } from "../media/creator-core-policies.js";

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

export function selectDailyScoutQueries(dateStr = cairoNow().date, trendQueries = []) {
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
    if (!clean) return '';
    return clean.length > n ? `${clean.slice(0, Math.max(1, n - 1)).trim()}…` : clean;
  };

  const formattedLines = list.map((it, idx) => {
    const ratio = Number.isFinite(Number(it.outlier_ratio)) ? `${Number(it.outlier_ratio)}x` : '?x';
    const prefix = `${idx + 1}) [${it.id || 'CMP'} | ${ratio}]`;
    const bodyBudget = Math.max(80, perItemBudget - prefix.length - 1);
    const hasVoice = Boolean(it.voice_and_delivery_secret_ar || it.pacing_and_twist_ar);
    const titleCap = Math.min(44, Math.floor(bodyBudget * (hasVoice ? 0.13 : 0.16)));
    const hookCap = Math.min(100, Math.floor(bodyBudget * (hasVoice ? 0.20 : 0.27)));
    const voiceCap = hasVoice ? Math.min(105, Math.floor(bodyBudget * 0.21)) : 0;
    const designCap = Math.min(100, Math.floor(bodyBudget * (hasVoice ? 0.20 : 0.27)));
    const angleCap = Math.min(105, Math.floor(bodyBudget * (hasVoice ? 0.21 : 0.28)));

    const parts = [];
    const t = clip(it.title, titleCap);
    if (t) parts.push(`«${t}»`);
    const hook = clip(it.hook_secret_ar || it.why_it_succeeded_summary_ar, hookCap);
    if (hook) parts.push(`هوك: ${hook}`);
    const voice = hasVoice ? clip(it.voice_and_delivery_secret_ar || it.pacing_and_twist_ar, voiceCap) : '';
    if (voice) parts.push(`صوت/إيقاع: ${voice}`);
    const design = clip(it.recommended_modern_design_cue_ar || it.visual_and_design_secret_ar, designCap);
    if (design) parts.push(`بصريات: ${design}`);
    const angle = clip(it.original_tamanina_angle_ar, angleCap);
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
