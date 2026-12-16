/**
 * OMEGA 12 FORGE — Quota-Safe YouTube Connector (`forge/connectors/youtube_quota_safe.mjs`)
 * =========================================================================================
 * Enforces YouTube Data API quota discipline:
 *  - Strictly prefers `playlistItems.list` (1 quota unit) + `videos.list` (1 unit) +
 *    `commentThreads.list` (1 unit) + public YouTube RSS feeds (0 units).
 *  - Blocks routine `search.list` (100 quota units) to protect daily free quota.
 *  - Strips PII and sanitizes all public comment text as UNTRUSTED data.
 */

import { sanitizeUntrustedForgeSignal } from '../../functions/_omega-forge-core.js';

export const YOUTUBE_QUOTA_COSTS = Object.freeze({
  'playlistItems.list': 1,
  'videos.list': 1,
  'commentThreads.list': 1,
  'channels.list': 1,
  'public_rss_feed': 0,
  'search.list': 100, // FORBIDDEN for routine tracking!
});

export function assertQuotaSafeEndpoint(endpointName) {
  if (String(endpointName || '').trim() === 'search.list') {
    throw new Error('YOUTUBE_QUOTA_POLICY_SEARCH_LIST_FORBIDDEN_ROUTINE');
  }
  return YOUTUBE_QUOTA_COSTS[endpointName] ?? 1;
}

/**
 * Derive uploads playlist ID (`UU...`) deterministically from a YouTube channel ID (`UC...`)
 * at 0 quota units!
 */
export function channelIdToUploadsPlaylistId(channelId) {
  const clean = String(channelId || '').trim();
  if (/^UC[A-Za-z0-9_-]{20,}$/.test(clean)) {
    return `UU${clean.slice(2)}`;
  }
  if (/^UU[A-Za-z0-9_-]{20,}$/.test(clean)) {
    return clean;
  }
  return null;
}

/**
 * Fetch recent videos from a YouTube channel via `playlistItems.list` (1 quota unit!)
 * + optional `videos.list` (1 quota unit) for views/likes/duration.
 */
export async function fetchPlaylistVideosQuotaSafe({
  playlistId,
  apiKey = '',
  accessToken = '',
  maxResults = 10,
  fetchImpl = globalThis.fetch,
} = {}) {
  assertQuotaSafeEndpoint('playlistItems.list');
  const cleanPl = String(playlistId || '').trim();
  if (!cleanPl) return { ok: false, error: 'PLAYLIST_ID_REQUIRED', quota_units_used: 0, videos: [] };
  const cap = Math.min(20, Math.max(1, Number(maxResults || 10)));
  const authHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  const keyParam = !accessToken && apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';

  const plUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(cleanPl)}&maxResults=${cap}${keyParam}`;
  let quotaUnits = 0;
  try {
    const r = await fetchImpl(plUrl, { headers: authHeaders, signal: AbortSignal.timeout(10000) });
    quotaUnits += 1;
    if (!r.ok) {
      return { ok: false, error: `PLAYLIST_HTTP_${r.status}`, quota_units_used: quotaUnits, videos: [] };
    }
    const plJson = await r.json();
    const items = Array.isArray(plJson?.items) ? plJson.items : [];
    const videoIds = items.map((it) => String(it?.contentDetails?.videoId || it?.snippet?.resourceId?.videoId || '')).filter(Boolean);

    const statsById = new Map();
    if (videoIds.length > 0) {
      assertQuotaSafeEndpoint('videos.list');
      const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${encodeURIComponent(videoIds.join(','))}${keyParam}`;
      const vr = await fetchImpl(vUrl, { headers: authHeaders, signal: AbortSignal.timeout(10000) });
      quotaUnits += 1;
      if (vr.ok) {
        const vj = await vr.json();
        for (const v of (vj?.items || [])) {
          statsById.set(String(v.id), {
            views: Number(v?.statistics?.viewCount || 0),
            likes: Number(v?.statistics?.likeCount || 0),
            comments: Number(v?.statistics?.commentCount || 0),
            duration_iso: String(v?.contentDetails?.duration || ''),
          });
        }
      }
    }

    const videos = items.map((it) => {
      const vid = String(it?.contentDetails?.videoId || it?.snippet?.resourceId?.videoId || '');
      const st = statsById.get(vid) || {};
      const titleSan = sanitizeUntrustedForgeSignal(it?.snippet?.title || '', { maxLen: 160 });
      return {
        video_id: vid,
        title: titleSan.sanitized,
        channel_id: String(it?.snippet?.channelId || ''),
        channel_title: sanitizeUntrustedForgeSignal(it?.snippet?.channelTitle || '', { maxLen: 80 }).sanitized,
        published_at: String(it?.contentDetails?.videoPublishedAt || it?.snippet?.publishedAt || ''),
        views: st.views ?? null,
        likes: st.likes ?? null,
        comments: st.comments ?? null,
        duration_iso: st.duration_iso || null,
        source_endpoint: 'playlistItems.list',
      };
    });

    return { ok: true, quota_units_used: quotaUnits, endpoint: 'playlistItems.list', videos };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 140), quota_units_used: quotaUnits, videos: [] };
  }
}

/**
 * Fetch public YouTube channel RSS feed (0 quota units!) for read-only outlier & niche discovery.
 */
export async function fetchPublicYouTubeChannelRss(ytChannelId, { fetchImpl = globalThis.fetch, limit = 10 } = {}) {
  const cleanId = String(ytChannelId || '').trim();
  if (!cleanId) return { ok: false, quota_units_used: 0, videos: [] };
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(cleanId)}`;
  try {
    const r = await fetchImpl(url, {
      headers: { 'User-Agent': 'P2Media-OMEGA12-Scout/1.0' },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return { ok: false, error: `RSS_HTTP_${r.status}`, quota_units_used: 0, videos: [] };
    const xml = await r.text();
    const channelTitle = (xml.match(/<author>\s*<name>([^<]+)<\/name>/i)?.[1] || '').trim();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].slice(0, Math.min(15, limit));
    const videos = entries.map((m) => {
      const block = m[1];
      const videoId = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1] || '').trim();
      const rawTitle = (block.match(/<title>([^<]+)<\/title>/i)?.[1] || '').trim();
      const publishedAt = (block.match(/<published>([^<]+)<\/published>/i)?.[1] || '').trim();
      const viewsMatch = block.match(/<media:statistics[^>]*views="(\d+)"/i);
      const views = viewsMatch ? Number(viewsMatch[1]) : null;
      return {
        video_id: videoId,
        title: sanitizeUntrustedForgeSignal(rawTitle, { maxLen: 160 }).sanitized,
        channel_id: cleanId,
        channel_title: sanitizeUntrustedForgeSignal(channelTitle, { maxLen: 80 }).sanitized,
        published_at: publishedAt,
        views,
        source_endpoint: 'public_rss_feed',
      };
    }).filter((v) => v.video_id);
    return { ok: true, quota_units_used: 0, endpoint: 'public_rss_feed', videos };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 140), quota_units_used: 0, videos: [] };
  }
}

/**
 * Fetch and PII-strip public comments (`commentThreads.list` = 1 quota unit).
 * All comment text is strictly treated as untrusted data and sanitized against prompt injection.
 */
export async function fetchSanitizedYouTubeComments({
  ytChannelId,
  apiKey = '',
  accessToken = '',
  maxResults = 15,
  fetchImpl = globalThis.fetch,
} = {}) {
  assertQuotaSafeEndpoint('commentThreads.list');
  const cleanId = String(ytChannelId || '').trim();
  if (!cleanId) return { ok: false, quota_units_used: 0, comments: [] };
  const cap = Math.min(25, Math.max(1, Number(maxResults || 15)));
  const authHeaders = accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
  const keyParam = !accessToken && apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
  const url = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(cleanId)}&maxResults=${cap}&order=time${keyParam}`;
  try {
    const r = await fetchImpl(url, { headers: authHeaders, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { ok: false, error: `COMMENTS_HTTP_${r.status}`, quota_units_used: 1, comments: [] };
    const data = await r.json();
    const comments = [];
    for (const th of (data?.items || [])) {
      const top = th?.snippet?.topLevelComment?.snippet;
      const rawText = String(top?.textOriginal || top?.textDisplay || '');
      const clean = sanitizeUntrustedForgeSignal(rawText, { maxLen: 220 });
      if (!clean.sanitized) continue;
      const rawAuthor = String(top?.authorChannelId?.value || top?.authorDisplayName || 'anon');
      // Pseudonymize viewer identity (PII-stripped!)
      let hash = 0;
      for (let i = 0; i < rawAuthor.length; i += 1) {
        hash = ((hash << 5) - hash + rawAuthor.charCodeAt(i)) | 0;
      }
      comments.push({
        comment_id: String(th?.id || ''),
        video_id: String(th?.snippet?.videoId || ''),
        viewer_anon_id: `viewer_${Math.abs(hash).toString(16).slice(0, 8)}`,
        text: clean.sanitized,
        injection_stripped: clean.injection_detected,
        likes: Number(top?.likeCount || 0),
        published_at: String(top?.publishedAt || ''),
        pii_stripped: true,
      });
    }
    return { ok: true, quota_units_used: 1, endpoint: 'commentThreads.list', comments };
  } catch (err) {
    return { ok: false, error: String(err?.message || err).slice(0, 140), quota_units_used: 1, comments: [] };
  }
}
