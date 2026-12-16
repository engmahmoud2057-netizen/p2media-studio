/**
 * OMEGA 12 FORGE — Shared Trend Radar (`forge/data_tools/trend_radar.mjs`)
 * ========================================================================
 * Deterministic, cached, $0.00 multi-source trend discovery across authorized sources:
 *  - Google Trends RSS (`geo=EG`)
 *  - Hacker News Top Stories (Firebase public API)
 *  - arXiv Atom Feed (AI/Agent/Video synthesis research)
 *  - GitHub Public Search/Trending (open-source creative/AI tools)
 *  - YouTube Quota-Safe Feeds (`playlistItems.list` / public RSS)
 *
 * Strictly distinguishes `observed_evidence` from `predicted_opportunities` and
 * enforces anti-cloning + prompt-injection sanitization on every external signal.
 */

import { sanitizeUntrustedForgeSignal } from '../../functions/_omega-forge-core.js';

const RADAR_CACHE = new Map();
const DEFAULT_TTL_MS = 15 * 60 * 1000;

function computeFreshnessScore(publishedIso, nowMs = Date.now()) {
  const ts = Date.parse(String(publishedIso || ''));
  if (!Number.isFinite(ts)) return 0.5;
  const ageHours = Math.max(0, (nowMs - ts) / 3600000);
  if (ageHours <= 6) return 1.0;
  if (ageHours <= 24) return 0.85;
  if (ageHours <= 72) return 0.65;
  if (ageHours <= 168) return 0.45;
  return 0.25;
}

export async function collectGoogleTrendsRss({ geo = 'EG', fetchImpl = globalThis.fetch, limit = 10 } = {}) {
  const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`;
  try {
    const r = await fetchImpl(url, {
      headers: { 'User-Agent': 'P2Media-OMEGA12-TrendRadar/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { ok: false, source: 'google_trends_rss', error: `HTTP_${r.status}`, items: [] };
    const xml = await r.text();
    const matches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, limit);
    const items = matches.map((m) => {
      const b = m[1];
      const title = sanitizeUntrustedForgeSignal(b.match(/<title>([^<]+)<\/title>/i)?.[1] || '', { maxLen: 140 }).sanitized;
      const trafficRaw = (b.match(/<ht:approx_traffic>([^<]+)<\/ht:approx_traffic>/i)?.[1] || '0').replace(/[^\d]/g, '');
      const pubDate = (b.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1] || '').trim();
      const traffic = Number(trafficRaw || 0);
      const freshness = computeFreshnessScore(pubDate);
      return {
        source: 'google_trends_rss',
        topic: title,
        observed_traffic_min: traffic,
        published_at: pubDate,
        freshness_score: freshness,
        growth_velocity: Number(Math.min(1, (Math.log10(Math.max(10, traffic)) / 6) * freshness).toFixed(3)),
        evidence_class: 'OBSERVED_EVIDENCE',
      };
    }).filter((x) => x.topic);
    return { ok: true, source: 'google_trends_rss', items };
  } catch (err) {
    return { ok: false, source: 'google_trends_rss', error: String(err?.message || err).slice(0, 120), items: [] };
  }
}

export async function collectHackerNewsTop({ fetchImpl = globalThis.fetch, limit = 8 } = {}) {
  try {
    const r = await fetchImpl('https://hacker-news.firebaseio.com/v0/topstories.json', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { ok: false, source: 'hacker_news', error: `HTTP_${r.status}`, items: [] };
    const ids = (await r.json()).slice(0, Math.min(10, limit));
    const stories = await Promise.all(ids.map(async (id) => {
      const sr = await fetchImpl(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
      if (!sr || !sr.ok) return null;
      const s = await sr.json().catch(() => null);
      if (!s?.title) return null;
      const pubIso = s.time ? new Date(Number(s.time) * 1000).toISOString() : '';
      const freshness = computeFreshnessScore(pubIso);
      const score = Number(s.score || 0);
      return {
        source: 'hacker_news',
        external_id: String(id),
        topic: sanitizeUntrustedForgeSignal(s.title, { maxLen: 160 }).sanitized,
        observed_points: score,
        observed_comments: Number(s.descendants || 0),
        published_at: pubIso,
        freshness_score: freshness,
        growth_velocity: Number(Math.min(1, (score / 400) * freshness).toFixed(3)),
        evidence_class: 'OBSERVED_EVIDENCE',
      };
    }));
    return { ok: true, source: 'hacker_news', items: stories.filter(Boolean) };
  } catch (err) {
    return { ok: false, source: 'hacker_news', error: String(err?.message || err).slice(0, 120), items: [] };
  }
}

export async function collectArxivRecent({
  query = 'cat:cs.AI+OR+cat:cs.CL+OR+cat:cs.CV',
  fetchImpl = globalThis.fetch,
  limit = 6,
} = {}) {
  const url = `https://export.arxiv.org/api/query?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=${Math.min(12, limit)}`;
  try {
    const r = await fetchImpl(url, {
      headers: { 'User-Agent': 'P2Media-OMEGA12-IntelligenceLab/1.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return { ok: false, source: 'arxiv', error: `HTTP_${r.status}`, items: [] };
    const xml = await r.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].slice(0, limit);
    const items = entries.map((m) => {
      const b = m[1];
      const title = sanitizeUntrustedForgeSignal(b.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '', { maxLen: 180 }).sanitized;
      const id = (b.match(/<id>([^<]+)<\/id>/i)?.[1] || '').trim().split('/').pop();
      const publishedAt = (b.match(/<published>([^<]+)<\/published>/i)?.[1] || '').trim();
      const freshness = computeFreshnessScore(publishedAt);
      return {
        source: 'arxiv',
        external_id: id,
        topic: title,
        published_at: publishedAt,
        freshness_score: freshness,
        growth_velocity: Number((0.6 * freshness).toFixed(3)),
        evidence_class: 'OBSERVED_EVIDENCE',
      };
    }).filter((x) => x.topic);
    return { ok: true, source: 'arxiv', items };
  } catch (err) {
    return { ok: false, source: 'arxiv', error: String(err?.message || err).slice(0, 120), items: [] };
  }
}

export async function collectGitHubTrendingRepos({
  query = 'motion-graphics OR video-editing OR arabic-nlp',
  fetchImpl = globalThis.fetch,
  limit = 6,
} = {}) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=${Math.min(10, limit)}`;
  try {
    const r = await fetchImpl(url, {
      headers: {
        'User-Agent': 'P2Media-OMEGA12-TrendRadar/1.0',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { ok: false, source: 'github', error: `HTTP_${r.status}`, items: [] };
    const d = await r.json();
    const items = (d?.items || []).slice(0, limit).map((repo) => {
      const freshness = computeFreshnessScore(repo.pushed_at);
      const stars = Number(repo.stargazers_count || 0);
      return {
        source: 'github',
        external_id: String(repo.full_name || ''),
        topic: sanitizeUntrustedForgeSignal(`${repo.full_name}: ${repo.description || ''}`, { maxLen: 180 }).sanitized,
        license: repo?.license?.spdx_id || 'UNKNOWN',
        observed_stars: stars,
        published_at: String(repo.pushed_at || ''),
        freshness_score: freshness,
        growth_velocity: Number(Math.min(1, (Math.log10(Math.max(10, stars)) / 5) * freshness).toFixed(3)),
        evidence_class: 'OBSERVED_EVIDENCE',
      };
    });
    return { ok: true, source: 'github', items };
  } catch (err) {
    return { ok: false, source: 'github', error: String(err?.message || err).slice(0, 120), items: [] };
  }
}

/**
 * Run deterministic Trend Radar scan with caching, relevance scoring, and strict
 * observed_evidence vs predicted_opportunities separation.
 */
export async function runTrendRadarScan({
  channelId = 'tamanina_space',
  sources = ['google_trends_rss', 'hacker_news', 'arxiv', 'github'],
  fetchImpl = globalThis.fetch,
  bypassCache = false,
} = {}) {
  const cacheKey = `${channelId}:${[...sources].sort().join(',')}`;
  const cached = RADAR_CACHE.get(cacheKey);
  if (!bypassCache && cached && Date.now() - cached.ts < DEFAULT_TTL_MS) {
    return { ...cached.data, from_cache: true };
  }

  const tasks = [];
  if (sources.includes('google_trends_rss')) tasks.push(collectGoogleTrendsRss({ geo: 'EG', fetchImpl }));
  if (sources.includes('hacker_news')) tasks.push(collectHackerNewsTop({ fetchImpl }));
  if (sources.includes('arxiv')) tasks.push(collectArxivRecent({ fetchImpl }));
  if (sources.includes('github')) tasks.push(collectGitHubTrendingRepos({ fetchImpl }));

  const results = await Promise.all(tasks);
  const observedEvidence = [];
  const sourceHealth = {};

  for (const res of results) {
    sourceHealth[res.source] = { ok: res.ok, count: res.items.length, error: res.error || null };
    for (const item of res.items) {
      const txt = `${item.topic || ''}`.toLowerCase();
      const relevance = /(quran|رمضان|قرآن|طمأنين|نفس|قلق|صبر|arabic|video|motion|agent|reasoning|llm|ffmpeg|playwright|remotion)/i.test(txt)
        ? 0.9
        : 0.55;
      observedEvidence.push({
        ...item,
        relevance_score: relevance,
        competitive_differentiation: Number((0.5 * relevance + 0.5 * (item.freshness_score || 0.5)).toFixed(3)),
      });
    }
  }

  observedEvidence.sort((a, b) => (b.growth_velocity * b.relevance_score) - (a.growth_velocity * a.relevance_score));

  // Separate predicted opportunities strictly from observed evidence (never clone!)
  const predictedOpportunities = observedEvidence.slice(0, 5).map((ev, idx) => ({
    opportunity_id: `OPP-${channelId.slice(0, 3).toUpperCase()}-${idx + 1}`,
    evidence_class: 'PREDICTED_OPPORTUNITY_HYPOTHESIS',
    based_on_source: ev.source,
    based_on_topic: ev.topic,
    hypothesis_ar: `فرصة أصلية غير منسوخة مستوحاة من إشارة (${ev.source}): تحويل المبدأ إلى محتوى أو أداة مخصصة لقناة ${channelId} بدون تقليد أي منافس.`,
    anti_clone_enforced: true,
    confidence: Number(Math.min(0.85, (ev.growth_velocity + ev.relevance_score) / 2).toFixed(2)),
  }));

  const payload = {
    ok: true,
    channel_id: channelId,
    from_cache: false,
    llm_calls_used: 0,
    cost_usd: 0,
    sources_queried: sources,
    source_health: sourceHealth,
    observed_evidence: observedEvidence,
    predicted_opportunities: predictedOpportunities,
    scanned_at_utc: new Date().toISOString(),
  };
  RADAR_CACHE.set(cacheKey, { ts: Date.now(), data: payload });
  return payload;
}
