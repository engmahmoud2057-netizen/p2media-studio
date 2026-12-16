import {
  CREATOR_AGENTS_10,
  cairoNow,
  computeYppProgress,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  isAuthorizedRequest,
  jsonResponse,
  recordAgentMemory,
  resolveYouTubeOAuthCredentialsAsync,
  uid,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
} from '../_creator-core.js';
import { recordOmegaEvidence } from '../_omega-foundation.js';
import { upsertChannelWorldModel } from '../_omega-artificial-scientist.js';

function hydrateChannel(row) {
  let bible = {};
  try { bible = JSON.parse(row.character_bible_json || '{}'); } catch (_) {}
  const ch = { ...row, character_bible: bible };
  delete ch.character_bible_json;
  ch.ypp_progress = computeYppProgress(ch);
  return ch;
}

export async function syncLiveYouTubeChannelStats(env, channelId = 'zozo_crew') {
  const db = env?.DB;
  const { clientId: cid, clientSecret: csec, refreshToken: rtok, expectedYtChannelId } = await resolveYouTubeOAuthCredentialsAsync(env, channelId);
  if (!db || !cid || !csec || !rtok) {
    return { ok: false, synced: false, reason: `youtube_oauth_not_configured_${channelId}` };
  }
  try {
    const tokResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        client_id: cid,
        client_secret: csec,
        refresh_token: rtok,
        grant_type: 'refresh_token',
      }).toString(),
    });
    if (!tokResp.ok) {
      return { ok: false, synced: false, reason: `oauth_http_${tokResp.status}` };
    }
    const tokJson = await tokResp.json();
    const accessToken = String(tokJson?.access_token || '').trim();
    if (!accessToken) return { ok: false, synced: false, reason: 'missing_access_token' };

    const chResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&mine=true', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!chResp.ok) {
      return { ok: false, synced: false, reason: `youtube_channels_http_${chResp.status}` };
    }
    const chJson = await chResp.json();
    const item = (chJson?.items || [])[0];
    if (!item?.statistics) {
      return { ok: false, synced: false, reason: 'no_youtube_channel_found' };
    }
    const liveSubs = Number(item.statistics.subscriberCount || 0);
    const liveTotalViews = Number(item.statistics.viewCount || 0);
    const liveVideoCount = Number(item.statistics.videoCount || 0);
    const ytChannelId = String(item.id || '');
    if (expectedYtChannelId && ytChannelId && ytChannelId.length >= 20 && ytChannelId !== expectedYtChannelId) {
      return {
        ok: false,
        synced: false,
        reason: `wrong_youtube_channel_token_mismatch:expected=${expectedYtChannelId}:actual=${ytChannelId}`,
      };
    }
    const liveCustomHandle = String(item?.snippet?.customUrl || '').trim();
    if (liveCustomHandle && liveCustomHandle.startsWith('@')) {
      try {
        await db.prepare(`UPDATE creator_channels SET handle = ? WHERE id = ?`).bind(liveCustomHandle, channelId).run();
      } catch (_) {}
    }
    const cairo = cairoNow();
    const now = cairo.iso;

    // Step 2: Live YouTube Analytics API v2 (28-day retention, watch hours, views, subs gained!)
    const endDate = cairo.date;
    const startDt = new Date(Date.now() - 28 * 86400 * 1000);
    const startDate = startDt.toISOString().slice(0, 10);
    let analyticsV2Synced = false;
    let analytics28d = null;
    let observedRetention = null;
    let analyticsNote = 'YouTube Analytics v2 synced live.';
    try {
      const aUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&metrics=views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,likes,comments,shares`;
      const aResp = await fetch(aUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000),
      });
      if (aResp.ok) {
        const aJson = await aResp.json();
        const row = (aJson?.rows || [])[0];
        if (Array.isArray(row) && row.length >= 5) {
          analyticsV2Synced = true;
          if (Number.isSafeInteger(row[0]) && row[0] > 0 && Number.isFinite(row[3]) && row[3] >= 0) {
            observedRetention = { value: row[3], views: row[0] };
          }
          analytics28d = {
            start_date: startDate,
            end_date: endDate,
            views_28d: Number(row[0] || 0),
            estimated_minutes_watched: Number(row[1] || 0),
            watch_hours_28d: Number((Number(row[1] || 0) / 60).toFixed(2)),
            avg_view_duration_sec: Number(Number(row[2] || 0).toFixed(1)),
            avg_pct_viewed: Number(Number(row[3] || 0).toFixed(1)),
            subscribers_gained_28d: Number(row[4] || 0),
            likes_28d: Number(row[5] || 0),
            comments_28d: Number(row[6] || 0),
            shares_28d: Number(row[7] || 0),
          };
        } else {
          analyticsV2Synced = true;
          analytics28d = {
            start_date: startDate,
            end_date: endDate,
            views_28d: 0,
            watch_hours_28d: 0,
            avg_view_duration_sec: 0,
            avg_pct_viewed: 0,
            subscribers_gained_28d: 0,
          };
        }
      } else {
        const aErrBody = (await aResp.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
        analyticsNote = `YouTube Analytics API v2 HTTP ${aResp.status}: ${aErrBody || 'requires yt-analytics.readonly scope'}`;
      }
    } catch (aErr) {
      analyticsNote = `YouTube Analytics API v2 error: ${String(aErr).slice(0, 80)}`;
    }

    if (analyticsV2Synced && analytics28d) {
      await db.prepare(
        `UPDATE creator_channels
         SET subscribers = ?, views_28d = ?, watch_hours_28d = ?, avg_pct_viewed = ?,
             youtube_channel_id = COALESCE(NULLIF(?, ''), youtube_channel_id), updated_at = ?
         WHERE id = ?`
      ).bind(
        liveSubs,
        analytics28d.views_28d || liveTotalViews,
        analytics28d.watch_hours_28d,
        analytics28d.avg_pct_viewed,
        ytChannelId,
        now,
        channelId,
      ).run();

      await db.prepare(
        `INSERT INTO creator_analytics_snapshots (
          id, channel_id, snapshot_date, subscribers, views_28d, watch_hours_28d, ctr_percent, avg_pct_viewed, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT ctr_percent FROM creator_channels WHERE id = ?), 0), ?, 'youtube_analytics_v2_live', ?)`
      ).bind(
        uid('SNAP'),
        channelId,
        endDate,
        liveSubs,
        analytics28d.views_28d,
        analytics28d.watch_hours_28d,
        channelId,
        analytics28d.avg_pct_viewed,
        now,
      ).run().catch(() => {});
    } else {
      await db.prepare(
        `UPDATE creator_channels
         SET subscribers = ?, views_28d = ?, youtube_channel_id = COALESCE(NULLIF(?, ''), youtube_channel_id), updated_at = ?
         WHERE id = ?`
      ).bind(liveSubs, liveTotalViews, ytChannelId, now, channelId).run();
    }

    // Step 3: Sync live per-video views_count + per-video retention (avg_pct_viewed) for published episodes!
    const pubEps = (await db.prepare(
      `SELECT id, youtube_video_id, format FROM creator_episodes
       WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
       ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

    let videosSynced = 0;
    let videoAnalyticsSynced = 0;
    if (pubEps.length) {
      const vidIds = pubEps.map((e) => e.youtube_video_id).filter(Boolean);
      const vResp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet,status&fields=items(id,statistics(viewCount),snippet(channelId,publishedAt,title),status(privacyStatus))&id=${encodeURIComponent(vidIds.join(','))}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) },
      );
      if (vResp.ok) {
        const vJson = await vResp.json();
        const observationsAt = new Date().toISOString();
        const active = channelId !== 'zozo_crew' && expectedYtChannelId === ytChannelId && Boolean(ytChannelId)
          && await db.prepare('SELECT id FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1')
            .bind(channelId).first().catch(() => null);
        const byId = new Map();
        for (const ep of pubEps) {
          const id = ep.youtube_video_id;
          // Duplicate local bindings cannot supply an unambiguous format.
          byId.set(id, byId.has(id) ? null : ep);
        }
        const seen = new Set();
        for (const v of (vJson?.items || [])) {
          const ep = byId.get(v?.id);
          const count = String(v?.statistics?.viewCount ?? '');
          if (!ep || seen.has(v.id) || !/^\d+$/.test(count) || !Number.isSafeInteger(Number(count))) continue;
          if (v.snippet?.channelId && ytChannelId !== v.snippet.channelId) continue;
          seen.add(v.id);
          const vc = Number(count);
          await db.prepare('UPDATE creator_episodes SET views_count = ?, updated_at = ? WHERE id = ? AND channel_id = ? AND youtube_video_id = ?')
            .bind(vc, now, ep.id, channelId, v.id).run().catch(() => {});
          videosSynced += 1;
          const publish = v.snippet?.publishedAt;
          if (active?.id === channelId && /^[A-Za-z0-9_-]{11}$/.test(v.id) && v.status?.privacyStatus === 'public'
              && v.snippet?.channelId === ytChannelId && ['short','long'].includes(ep.format)
              && typeof v.snippet.title === 'string' && v.snippet.title.trim()
              && typeof publish === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(publish)
              && Date.parse(publish) < Date.parse(observationsAt)) {
            await recordOmegaEvidence(db, {
              channelId, sourceType:'youtube_public_cumulative_view_snapshot', metricName:'cumulative_views_since_publication',
              metricValue:vc, sampleSize:1, measuredAt:observationsAt, provenance:{
                youtube_channel_id:ytChannelId,video_id:v.id,published_at:publish,format:ep.format,title_ar:v.snippet.title.slice(0,140),
              },
            }).catch(() => null);
          }
        }
      }
      if (analyticsV2Synced && vidIds.length) {
        try {
          const vaUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=video&metrics=views,averageViewPercentage,averageViewDuration,likes,subscribersGained&filters=${encodeURIComponent(`video==${vidIds.join(',')}`)}`;
          const vaResp = await fetch(vaUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(10000),
          });
          if (vaResp.ok) {
            const vaJson = await vaResp.json();
            for (const r of (vaJson?.rows || [])) {
              const vid = String(r[0] || '');
              const vViews = Number(r[1] || 0);
              const vAvgPct = Number(Number(r[2] || 0).toFixed(1));
              if (vid) {
                await db.prepare(
                  'UPDATE creator_episodes SET avg_pct_viewed = ?, views_count = CASE WHEN ? > views_count THEN ? ELSE views_count END, updated_at = ? WHERE youtube_video_id = ?'
                ).bind(vAvgPct, vViews, vViews, now, vid).run().catch(() => {});
                videoAnalyticsSynced += 1;
              }
            }
          }
        } catch (_) {}
      }
    }

    // Step 4: Pull recent live viewer comments so AGT-03 (سلمى) & AGT-04 (نور) learn from real audience feedback!
    // Section 01 Sensor Repair: try OAuth token first; if HTTP 401/403 (missing youtube.force-ssl scope) fall back to public
    // YOUTUBE_API_KEY and per-video commentThreads (1 quota unit/call) with exact publishedAt + channel_id isolation!
    const recentComments = [];
    let commentsSource = 'youtube_data_v3_commentThreads_oauth';
    if (ytChannelId) {
      try {
        const ytApiKey = String(env?.YOUTUBE_API_KEY || env?.GEMINI_YOUTUBE_API_KEY || '').trim();
        const parseCommentItems = (items = []) => {
          for (const th of (Array.isArray(items) ? items : [])) {
            const top = th?.snippet?.topLevelComment?.snippet;
            const text = String(top?.textDisplay || top?.textOriginal || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (!text) continue;
            recentComments.push({
              comment_id: String(th?.id || ''),
              author: String(top?.authorDisplayName || 'مشاهد').slice(0, 40),
              text: text.slice(0, 220),
              likes: Number(top?.likeCount || 0),
              video_id: String(th?.snippet?.videoId || top?.videoId || ''),
              published_at: String(top?.publishedAt || endDate),
            });
          }
        };

        const cUrlBase = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(ytChannelId)}&maxResults=10&order=time`;
        let cResp = await fetch(cUrlBase, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(8000),
        });
        if (!cResp.ok && ytApiKey && (cResp.status === 401 || cResp.status === 403)) {
          commentsSource = 'youtube_data_v3_commentThreads_apikey';
          cResp = await fetch(`${cUrlBase}&key=${encodeURIComponent(ytApiKey)}`, {
            signal: AbortSignal.timeout(8000),
          });
        }
        if (cResp.ok) {
          const cJson = await cResp.json();
          parseCommentItems(cJson?.items || []);
        } else if (pubEps.length > 0) {
          // Per-video commentThreads fallback (strictly scoped to this channel's verified published video IDs, max 3 calls)
          for (const ep of pubEps.slice(0, 3)) {
            if (!ep?.youtube_video_id) continue;
            const vUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(ep.youtube_video_id)}&maxResults=5&order=time${ytApiKey ? `&key=${encodeURIComponent(ytApiKey)}` : ''}`;
            const vr = await fetch(vUrl, {
              headers: ytApiKey ? {} : { Authorization: `Bearer ${accessToken}` },
              signal: AbortSignal.timeout(6000),
            }).catch(() => null);
            if (vr?.ok) {
              commentsSource = ytApiKey ? 'youtube_data_v3_video_comments_apikey' : 'youtube_data_v3_video_comments_oauth';
              const vj = await vr.json().catch(() => null);
              parseCommentItems(vj?.items || []);
            }
          }
        }

        if (recentComments.length) {
          await db.prepare(`CREATE TABLE IF NOT EXISTS yt_recent_comments (
            id TEXT PRIMARY KEY,
            channel_id TEXT NOT NULL,
            video_id TEXT NOT NULL,
            viewer_anon_id TEXT NOT NULL,
            comment_text TEXT NOT NULL,
            likes_count INTEGER DEFAULT 0,
            published_at TEXT,
            fetched_at TEXT NOT NULL
          )`).run().catch(() => {});
          const { sanitizeUntrustedForgeSignal } = await import('../_omega-forge-core.js');
          for (const c of recentComments) {
            const piiScrubbed = String(c.text || '')
              .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
              .replace(/(?:\+?\d[\d\s-]{8,}\d)/g, '[redacted-phone]');
            const cleanTxt = sanitizeUntrustedForgeSignal(piiScrubbed, { maxLen: 220 }).sanitized;
            if (!cleanTxt) continue;
            let h = 0;
            for (let i = 0; i < c.author.length; i += 1) h = ((h << 5) - h + c.author.charCodeAt(i)) | 0;
            const anonId = `viewer_${Math.abs(h).toString(16).slice(0, 8)}`;
            const cidKey = c.comment_id
              ? `${channelId}:${c.comment_id}`
              : `${channelId}:${c.video_id || 'ch'}:${anonId}:${cleanTxt.slice(0, 32)}`;
            await db.prepare(`
              INSERT OR REPLACE INTO yt_recent_comments (id, channel_id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).bind(cidKey, channelId, c.video_id || '', anonId, cleanTxt, c.likes, c.published_at || endDate, now).run().catch(() => {});
          }
          const digest = recentComments.slice(0, 5).map((c) => `«${c.text.slice(0, 70)}»`).join(' | ');
          await recordAgentMemory(db, {
            channelId,
            agentId: 'AGT-03',
            memoryType: 'audience_preference',
            titleAr: 'صوت الجمهور الحقيقي من تعليقات يوتيوب الأخيرة',
            lessonAr: `آخر تعليقات حقيقية على ${liveCustomHandle || channelId} (${commentsSource} • ${endDate}): ${digest}`,
            importance: 8,
          }).catch(() => {});
        }
      } catch (_) {}
    }

    // Step 5: Pull LIVE Top Countries & LIVE Top-Performing Videos (28d) from YouTube Analytics API v2!
    // Replaces all legacy hardcoded demographics/stats so AGT-01/03/04 decide strictly from real API data!
    const topCountries = [];
    const topVideos = [];
    if (analyticsV2Synced) {
      await Promise.all([
        (async () => {
          try {
            const geoUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=country&metrics=views,estimatedMinutesWatched&sort=-views&maxResults=6`;
            const gr = await fetch(geoUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) });
            if (gr.ok) {
              const gj = await gr.json();
              const rows = gj?.rows || [];
              const totalGeoViews = rows.reduce((s, r) => s + Number(r[1] || 0), 0) || (analytics28d?.views_28d || 1);
              for (const r of rows) {
                const views = Number(r[1] || 0);
                topCountries.push({
                  country: String(r[0] || ''),
                  views,
                  share_pct: Number(((views / totalGeoViews) * 100).toFixed(1)),
                });
              }
            }
          } catch (_) {}
        })(),
        (async () => {
          try {
            const tvUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&dimensions=video&metrics=views,averageViewPercentage,averageViewDuration,likes,subscribersGained&sort=-views&maxResults=5`;
            const tr = await fetch(tvUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) });
            if (tr.ok) {
              const tj = await tr.json();
              const rows = tj?.rows || [];
              const ids = rows.map((r) => String(r[0] || '')).filter(Boolean);
              const titleMap = {};
              if (ids.length) {
                const md = await fetch(
                  `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(ids.join(','))}`,
                  { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) },
                );
                if (md.ok) {
                  const mj = await md.json();
                  for (const v of (mj?.items || [])) {
                    titleMap[String(v.id)] = String(v?.snippet?.title || '').slice(0, 80);
                  }
                }
              }
              for (const r of rows) {
                const vid = String(r[0] || '');
                topVideos.push({
                  video_id: vid,
                  title: titleMap[vid] || vid,
                  views: Number(r[1] || 0),
                  avg_pct_viewed: Number(Number(r[2] || 0).toFixed(1)),
                  avg_view_duration_sec: Number(Number(r[3] || 0).toFixed(1)),
                  likes: Number(r[4] || 0),
                  subs_gained: Number(r[5] || 0),
                });
              }
            }
          } catch (_) {}
        })(),
      ]);

      if (topVideos.length || topCountries.length) {
        const geoLine = topCountries.slice(0, 5).map((g) => `${g.country}:${g.share_pct}%`).join('، ');
        const vidLine = topVideos.slice(0, 3).map((v) => `«${v.title.slice(0, 42)}» (${v.views} مشاهدة، احتفاظ ${v.avg_pct_viewed}%)`).join(' | ');
        await recordAgentMemory(db, {
          channelId,
          agentId: 'AGT-03',
          memoryType: 'analytics_live',
          titleAr: 'بيانات يوتيوب الحية: أعلى الدول وأنجح الفيديوهات (28 يوم)',
          lessonAr: `تحديث ${endDate}: أعلى الدول [${geoLine || 'غير متاح'}] | أنجح الفيديوهات: ${vidLine || 'غير متاح'} | الاحتفاظ العام ${analytics28d?.avg_pct_viewed ?? 0}%.`,
          importance: 9,
        }).catch(() => {});
      }
    }

    // Step 6 (Audit #11): Continuous Learning Loop at 24h, 72h, and 7d (168h) maturity windows!
    const learningWindowsEvaluated = [];
    if (analyticsV2Synced && pubEps.length) {
      const pubDetailRows = (await db.prepare(
        `SELECT id, title_ar, youtube_video_id, created_at FROM creator_episodes
         WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
         ORDER BY created_at DESC LIMIT 20`
      ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

      const nowMs = Date.now();
      for (const ep of pubDetailRows) {
        const createdMs = Date.parse(String(ep.created_at || '').includes('Z') ? ep.created_at : `${ep.created_at}+02:00`);
        if (!Number.isFinite(createdMs)) continue;
        const ageHours = (nowMs - createdMs) / 3600000;
        for (const winH of [24, 72, 168, 720]) {
          if (ageHours < winH) continue;
          const exists = await db.prepare(
            'SELECT id FROM creator_learning_windows WHERE episode_id = ? AND window_hours = ? LIMIT 1'
          ).bind(ep.id, winH).first().catch(() => null);
          if (exists?.id) continue;

          try {
            const wUrl = `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&metrics=views,averageViewPercentage,averageViewDuration,likes,subscribersGained&filters=${encodeURIComponent(`video==${ep.youtube_video_id}`)}`;
            const wr = await fetch(wUrl, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) });
            if (!wr.ok) continue;
            const wj = await wr.json();
            const row = (wj?.rows || [])[0];
            if (!Array.isArray(row)) continue;
            const wViews = Number(row[0] || 0);
            const wAvp = Number(Number(row[1] || 0).toFixed(1));
            const wDur = Number(Number(row[2] || 0).toFixed(1));
            const wLikes = Number(row[3] || 0);
            const wSubs = Number(row[4] || 0);
            const verdictAr = wAvp >= 70
              ? `أداء قوي في نافذة ${winH} ساعة (احتفاظ ${wAvp}%، ${wViews} مشاهدة، +${wSubs} مشترك) — كرر نفس الإيقاع والهوك.`
              : (wAvp >= 45
                  ? `أداء متوسط في نافذة ${winH} ساعة (احتفاظ ${wAvp}%، ${wViews} مشاهدة) — شدّد أول 1.8 ثانية.`
                  : `احتفاظ ضعيف في نافذة ${winH} ساعة (${wAvp}%، ${wViews} مشاهدة) — غيّر زاوية الهوك واختصر الجمل.`);
            await db.prepare(
              `INSERT OR IGNORE INTO creator_learning_windows (
                id, channel_id, episode_id, youtube_video_id, window_hours, views, avg_pct_viewed, avg_view_duration_sec, likes, subs_gained, verdict_ar, evaluated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).bind(uid('LRN'), channelId, ep.id, ep.youtube_video_id, winH, wViews, wAvp, wDur, wLikes, wSubs, verdictAr, now).run().catch(() => {});

            await recordAgentMemory(db, {
              channelId,
              agentId: 'AGT-03',
              memoryType: `learning_window_${winH}h`,
              titleAr: `درس نافذة ${winH} ساعة: ${String(ep.title_ar || ep.id).slice(0, 50)}`,
              lessonAr: verdictAr,
              importance: winH >= 72 ? 9 : 8,
              sourceEpisodeId: ep.id,
            }).catch(() => {});

            learningWindowsEvaluated.push({ episode_id: ep.id, video_id: ep.youtube_video_id, window_hours: winH, views: wViews, avg_pct_viewed: wAvp, subs_gained: wSubs });
          } catch (_) {}
        }
      }
    }

    // Step 7 (Audit #12): TikTok Analytics Readiness (live when TIKTOK_ACCESS_TOKEN is authorized; honest UNAVAILABLE otherwise)
    let tiktokStatus = { ok: false, status: 'UNAVAILABLE_MISSING_TIKTOK_OAUTH_TOKEN', note: 'Set TIKTOK_ACCESS_TOKEN with user.info.stats + video.list scopes to enable live TikTok analytics.' };
    const tkTok = String(env?.TIKTOK_ACCESS_TOKEN || '').trim();
    if (tkTok) {
      try {
        const tkResp = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,follower_count,likes_count,video_count', {
          headers: { Authorization: `Bearer ${tkTok}` },
          signal: AbortSignal.timeout(8000),
        });
        if (tkResp.ok) {
          const tkJson = await tkResp.json();
          tiktokStatus = { ok: true, status: 'LIVE_SYNCED', user: tkJson?.data?.user || null };
        } else {
          tiktokStatus = { ok: false, status: `HTTP_${tkResp.status}`, note: 'TikTok OAuth token rejected or missing scopes.' };
        }
      } catch (tkErr) {
        tiktokStatus = { ok: false, status: 'NETWORK_ERROR', note: String(tkErr).slice(0, 100) };
      }
    }

    // Channel-window observations can update the world model, but cannot settle episode forecasts.
    // Missing/empty Analytics rows are not measured zero retention.
    let worldModelRes = null;
    try {
      if (observedRetention && expectedYtChannelId && ytChannelId === expectedYtChannelId) {
        const evd = await recordOmegaEvidence(db, {
          channelId,
          sourceType: 'youtube_analytics_v2_live',
          metricName: 'avg_pct_viewed_28d',
          metricValue: observedRetention.value,
          sampleSize: observedRetention.views,
          provenance: { youtube_channel_id: ytChannelId, scope: 'channel_window', start_date: startDate, end_date: endDate },
        });
        worldModelRes = await upsertChannelWorldModel(db, {
          channelId,
          officialMetrics: {
            views: observedRetention.views,
            avg_pct_viewed: observedRetention.value,
            subscribers_gained: analytics28d?.subscribers_gained_28d ?? null,
          },
          historicalContentPerformance: topVideos.slice(0, 5),
          evidenceIds: [evd.id],
          publishingConditions: { sync_source: 'analytics_v2', top_countries: topCountries.slice(0, 5) },
        });
      }
    } catch (_) {}

    return {
      ok: true,
      synced: true,
      source: analyticsV2Synced ? 'youtube_data_v3_plus_analytics_v2_live' : 'youtube_data_api_v3_live',
      synced_at_cairo: now,
      youtube_channel_id: ytChannelId,
      channel_title: item.snippet?.title || '',
      subscribers: liveSubs,
      total_views: liveTotalViews,
      video_count: liveVideoCount,
      videos_synced: videosSynced,
      analytics_v2_synced: analyticsV2Synced,
      analytics_28d: analytics28d,
      video_analytics_synced: videoAnalyticsSynced,
      top_countries: topCountries,
      top_videos: topVideos,
      learning_windows_evaluated: learningWindowsEvaluated,
      channel_world_model_version: worldModelRes?.model_version || null,
      tiktok_analytics: tiktokStatus,
      recent_comments_count: recentComments.length,
      comments_source: commentsSource,
      recent_comments: recentComments.slice(0, 5),
      analytics_note: analyticsNote,
    };
  } catch (err) {
    return { ok: false, synced: false, reason: String(err).slice(0, 140) };
  }
}

export async function onRequest({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  const db = env?.DB;
  if (!db) return jsonResponse(503, { detail: 'D1 database binding missing' });
  await ensureCreatorTables(db);

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const selectedId = url.searchParams.get('channel_id') || 'zozo_crew';
    const channelsRes = await db.prepare('SELECT * FROM creator_channels ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, updated_at DESC').bind('zozo_crew').all();
    const channels = (channelsRes.results || []).map(hydrateChannel);
    const active = channels.find((c) => c.id === selectedId) || channels[0] || null;

    let latestMeeting = null;
    let episodes = [];
    let recentChat = [];
    if (active) {
      const mRow = await db.prepare('SELECT * FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1').bind(active.id).first().catch(() => null);
      if (mRow) {
        latestMeeting = {
          ...mRow,
          live_stats: JSON.parse(mRow.live_stats_json || '{}'),
          outliers: JSON.parse(mRow.outliers_json || '[]'),
          decision: JSON.parse(mRow.decision_json || '{}'),
        };
        delete latestMeeting.live_stats_json;
        delete latestMeeting.outliers_json;
        delete latestMeeting.decision_json;
      }
      const epRows = (await db.prepare('SELECT * FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(active.id).all().catch(() => ({ results: [] }))).results || [];
      episodes = epRows.map((r) => ({
        ...r,
        script: JSON.parse(r.script_json || '{}'),
        seo: JSON.parse(r.seo_json || '{}'),
        ypp_report: JSON.parse(r.ypp_report_json || '{}'),
      })).map(({ script_json, seo_json, ypp_report_json, ...rest }) => rest);

      recentChat = (await db.prepare('SELECT id, sender_role, message_text, action_taken, created_at FROM creator_telegram_chat WHERE channel_id = ? ORDER BY created_at DESC LIMIT 12').bind(active.id).all().catch(() => ({ results: [] }))).results || [];
    }

    return jsonResponse(200, {
      agents: CREATOR_AGENTS_10,
      channels,
      active_channel: active,
      latest_meeting: latestMeeting,
      episodes,
      recent_telegram_chat: recentChat.reverse(),
    });
  }

  if (request.method !== 'POST') return jsonResponse(405, { detail: 'Method not allowed' });
  const body = await request.json().catch(() => null);
  if (!body) return jsonResponse(400, { detail: 'JSON body required' });
  const now = cairoNow().iso;

  if (body.action === 'add_channel') {
    const slug = String(body.id || body.name || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_|_$/g, '').slice(0, 32) || `ch_${Date.now()}`;
    const name = String(body.name || 'قناة جديدة').trim().slice(0, 80);
    const handle = String(body.handle || `@${slug}`).trim().slice(0, 60);
    const ytId = String(body.youtube_channel_id || 'PENDING').trim().slice(0, 60);
    const niche = String(body.niche_ar || 'محتوى عربي إبداعي عالي الاحتفاظ').trim().slice(0, 200);
    const bible = body.character_bible || {
      channel_slug: slug,
      reference_locked: true,
      voice_locked: true,
      visual_locked: true,
      master_style_ar: niche,
      master_visual_rule_en: 'Clean cinematic 4K footage matching the channel niche, Safe Zone Arabic captions, zero copyright risk.',
      characters: [
        {
          id: 'main_host',
          name_ar: body.host_name_ar || `مقدم ${name}`,
          name_en: 'Main Host',
          role_ar: 'الشخصية الرئيسية الثابتة للقناة',
          locked_appearance_en: String(body.locked_appearance_en || 'Consistent modern visual identity matching channel theme'),
          pixabay_search_hint: String(body.pixabay_search_hint || 'modern studio storytelling'),
          locked_voice: String(body.locked_voice || 'Aoede'),
          voice_direction_ar: String(body.voice_direction_ar || 'صوت بشري طبيعي واثق وسريع الإيقاع.'),
          catchphrase_ar: '',
          reference_image_url: String(body.reference_image_url || ''),
        },
      ],
    };
    await db.prepare(
      `INSERT OR REPLACE INTO creator_channels (
        id, name, handle, youtube_channel_id, tiktok_handle, niche_ar, default_dialect,
        audience_mode, country_code, subscribers, views_28d, watch_hours_28d,
        ctr_percent, avg_pct_viewed, ypp_status, auto_pilot_enabled, character_bible_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'NOT_MADE_FOR_KIDS', 'EG', ?, ?, ?, ?, ?, 'growing_to_1000', 1, ?, ?)`
    ).bind(
      slug, name, handle, ytId, String(body.tiktok_handle || ''), niche,
      String(body.default_dialect || 'egyptian'),
      Number(body.subscribers || 0), Number(body.views_28d || 0), Number(body.watch_hours_28d || 0),
      Number(body.ctr_percent || 0), Number(body.avg_pct_viewed || 0),
      JSON.stringify(bible), now
    ).run();
    const row = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(slug).first();
    return jsonResponse(201, { status: 'channel_created', channel: hydrateChannel(row) });
  }

  if (body.action === 'update_character_bible') {
    const chId = String(body.channel_id || 'zozo_crew');
    const row = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(chId).first();
    if (!row) return jsonResponse(404, { detail: 'Channel not found' });
    const nextBible = body.character_bible || ZOZO_CANONICAL_CHARACTER_BIBLE;
    nextBible.reference_locked = true;
    nextBible.voice_locked = true;
    nextBible.visual_locked = true;
    await db.prepare('UPDATE creator_channels SET character_bible_json = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(nextBible), now, chId).run();
    const updated = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(chId).first();
    return jsonResponse(200, { status: 'character_bible_locked', channel: hydrateChannel(updated) });
  }

  if (body.action === 'toggle_autopilot') {
    const chId = String(body.channel_id || 'zozo_crew');
    const enabled = body.enabled ? 1 : 0;
    await db.prepare('UPDATE creator_channels SET auto_pilot_enabled = ?, updated_at = ? WHERE id = ?')
      .bind(enabled, now, chId).run();
    return jsonResponse(200, { status: 'autopilot_updated', channel_id: chId, auto_pilot_enabled: Boolean(enabled) });
  }

  if (body.action === 'egypt_trends') {
    const radar = await fetchLiveArabicTrends(env);
    return jsonResponse(200, radar);
  }

  // Audit #9: Empirical live probe of YouTube Reporting API for video_thumbnail_impressions & video_thumbnail_impressions_ctr
  if (body.action === 'probe_reporting_api') {
    const probeCh = String(body.channel_id || 'zozo_crew').trim();
    const { clientId: cid, clientSecret: csec, refreshToken: rtok } = await resolveYouTubeOAuthCredentialsAsync(env, probeCh);
    if (!cid || !csec || !rtok) return jsonResponse(503, { ok: false, reason: `youtube_oauth_not_configured_${probeCh}` });
    const tokResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: cid, client_secret: csec, refresh_token: rtok, grant_type: 'refresh_token' }).toString(),
    });
    if (!tokResp.ok) return jsonResponse(502, { ok: false, reason: `oauth_http_${tokResp.status}` });
    const accessToken = String((await tokResp.json())?.access_token || '');
    const repResp = await fetch('https://youtubereporting.googleapis.com/v1/reportTypes?includeSystemManaged=true', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    });
    const rawText = await repResp.text().catch(() => '');
    let parsed = null;
    try { parsed = JSON.parse(rawText); } catch (_) {}
    const types = Array.isArray(parsed?.reportTypes) ? parsed.reportTypes : [];
    const reachTypes = types.filter((t) => /reach|thumbnail|impression/i.test(`${t.id} ${t.name}`));
    let reachJob = null;
    if (repResp.ok && body.ensure_reach_job && reachTypes.some((t) => t.id === 'channel_reach_basic_a1')) {
      const jobsResp = await fetch('https://youtubereporting.googleapis.com/v1/jobs', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10000),
      });
      const jobsJson = jobsResp.ok ? await jobsResp.json().catch(() => ({})) : {};
      const existing = (jobsJson?.jobs || []).find((j) => j.reportTypeId === 'channel_reach_basic_a1');
      if (existing) {
        reachJob = { status: 'already_exists', id: existing.id, reportTypeId: existing.reportTypeId, createTime: existing.createTime };
      } else {
        const cr = await fetch('https://youtubereporting.googleapis.com/v1/jobs', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({ reportTypeId: 'channel_reach_basic_a1', name: `P2Media ${probeCh} Reach Impressions & CTR` }),
        });
        const cj = await cr.json().catch(() => ({}));
        reachJob = cr.ok
          ? { status: 'created', id: cj.id, reportTypeId: cj.reportTypeId, createTime: cj.createTime }
          : { status: `create_http_${cr.status}`, error: cj?.error?.message || '' };
      }
      if (reachJob?.id) {
        const rlist = await fetch(`https://youtubereporting.googleapis.com/v1/jobs/${encodeURIComponent(reachJob.id)}/reports?pageSize=3`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        });
        const rj = rlist.ok ? await rlist.json().catch(() => ({})) : {};
        reachJob.available_reports_count = (rj?.reports || []).length;
      }
    }
    return jsonResponse(200, {
      ok: repResp.ok,
      http_status: repResp.status,
      total_report_types: types.length,
      reach_report_types: reachTypes,
      supports_thumbnail_impressions_ctr: reachTypes.some((t) => String(t.id || '').includes('channel_reach_basic')),
      reach_job: reachJob,
      error_detail: repResp.ok ? null : (parsed?.error?.message || rawText.slice(0, 300)),
    });
  }

  // Audit #10: Live post-processing verification + optional thumbnails.set test on an already-processed Short
  if (body.action === 'test_shorts_thumbnail_set') {
    const videoId = String(body.video_id || '').trim();
    if (!videoId) return jsonResponse(400, { ok: false, reason: 'video_id required' });
    const thumbCh = String(body.channel_id || 'zozo_crew').trim();
    const { clientId: cid, clientSecret: csec, refreshToken: rtok } = await resolveYouTubeOAuthCredentialsAsync(env, thumbCh);
    if (!cid || !csec || !rtok) return jsonResponse(503, { ok: false, reason: `youtube_oauth_not_configured_${thumbCh}` });
    const tokResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ client_id: cid, client_secret: csec, refresh_token: rtok, grant_type: 'refresh_token' }).toString(),
    });
    if (!tokResp.ok) return jsonResponse(502, { ok: false, reason: `oauth_http_${tokResp.status}` });
    const accessToken = String((await tokResp.json())?.access_token || '');
    const vResp = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=processingDetails,status,snippet&id=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) },
    );
    const vJson = await vResp.json().catch(() => ({}));
    const item = (vJson?.items || [])[0] || null;
    const procStatus = item?.processingDetails?.processingStatus || 'unknown';
    let thumbResult = { attempted: false, reason: 'no_image_base64_supplied' };
    if (body.image_base64) {
      const binStr = atob(String(body.image_base64).trim());
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      const tResp = await fetch(
        `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'image/jpeg' },
          signal: AbortSignal.timeout(20000),
          body: bytes,
        },
      );
      const tText = await tResp.text().catch(() => '');
      let tParsed = null;
      try { tParsed = JSON.parse(tText); } catch (_) {}
      thumbResult = {
        attempted: true,
        ok: tResp.ok,
        http_status: tResp.status,
        items: tParsed?.items || null,
        error: tResp.ok ? null : (tParsed?.error?.message || tText.slice(0, 300)),
      };
    }
    return jsonResponse(200, {
      ok: true,
      video_id: videoId,
      processing_status: procStatus,
      privacy_status: item?.status?.privacyStatus || 'unknown',
      title: item?.snippet?.title || '',
      thumbnails_set_result: thumbResult,
    });
  }

  // Audit #1: Real 7-Day Production Audit Ledger (ONLY real D1 records — zero mock days!)
  if (body.action === 'audit_ledger') {
    const chId = String(body.channel_id || 'zozo_crew');
    const eps = (await db.prepare(
      `SELECT id, title_ar, format, publish_status, youtube_video_id, youtube_url, views_count, avg_pct_viewed, ypp_score, qa_report_json, created_at
       FROM creator_episodes WHERE channel_id = ? AND publish_status != 'cancelled'
       ORDER BY created_at DESC LIMIT 30`
    ).bind(chId).all().catch(() => ({ results: [] }))).results || [];
    const windows = (await db.prepare(
      `SELECT episode_id, youtube_video_id, window_hours, views, avg_pct_viewed, likes, subs_gained, verdict_ar, evaluated_at
       FROM creator_learning_windows WHERE channel_id = ? ORDER BY evaluated_at DESC LIMIT 30`
    ).bind(chId).all().catch(() => ({ results: [] }))).results || [];
    const published = eps.filter((e) => e.publish_status === 'published_youtube_verified' && e.youtube_url);
    const byDay = {};
    for (const p of published) {
      const day = String(p.created_at || '').slice(0, 10) || 'unknown';
      byDay[day] = byDay[day] || [];
      byDay[day].push({
        episode_id: p.id,
        title_ar: p.title_ar,
        youtube_url: p.youtube_url,
        views_count: p.views_count,
        avg_pct_viewed: p.avg_pct_viewed,
        ypp_score: p.ypp_score,
      });
    }
    return jsonResponse(200, {
      ok: true,
      channel_id: chId,
      target_consecutive_days: 7,
      verified_live_days_completed: Object.keys(byDay).length,
      days_remaining: Math.max(0, 7 - Object.keys(byDay).length),
      published_episodes_by_day: byDay,
      learning_windows_recorded: windows,
      note: 'Real D1 production ledger only — future days are never simulated or mocked.',
    });
  }

  if (body.action === 'sync_youtube_stats' || body.action === 'sync_youtube') {
    const chId = String(body.channel_id || 'zozo_crew');
    const syncRes = await syncLiveYouTubeChannelStats(env, chId);
    const updated = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(chId).first().catch(() => null);
    return jsonResponse(syncRes.ok ? 200 : 502, {
      ...syncRes,
      channel: updated ? hydrateChannel(updated) : null,
    });
  }

  if (body.action === 'update_stats') {
    const chId = String(body.channel_id || 'zozo_crew');
    await db.prepare(
      `UPDATE creator_channels SET subscribers = COALESCE(?, subscribers), views_28d = COALESCE(?, views_28d),
       watch_hours_28d = COALESCE(?, watch_hours_28d), ctr_percent = COALESCE(?, ctr_percent),
       avg_pct_viewed = COALESCE(?, avg_pct_viewed), ypp_status = COALESCE(?, ypp_status),
       country_code = COALESCE(?, country_code), updated_at = ? WHERE id = ?`
    ).bind(
      body.subscribers ?? null, body.views_28d ?? null, body.watch_hours_28d ?? null,
      body.ctr_percent ?? null, body.avg_pct_viewed ?? null, body.ypp_status ?? null,
      body.country_code ?? null, now, chId
    ).run();
    const updated = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(chId).first();
    return jsonResponse(200, { status: 'stats_updated', channel: hydrateChannel(updated) });
  }

  return jsonResponse(400, { detail: 'Unsupported action' });
}
