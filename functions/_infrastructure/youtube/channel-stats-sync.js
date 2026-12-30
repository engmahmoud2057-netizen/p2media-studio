/**
 * P2Media Clean Architecture — Live YouTube Channel Stats & Analytics Sync (Infrastructure)
 * =========================================================================================
 * Decouples YouTube Data v3 / Analytics v2 / Comment ingestion from HTTP controller functions/api/channels.js.
 */

import { outbound as fetch } from "../../_studio-transport.js";
import {
  cairoNow,
  ensureCreatorTables,
  recordAgentMemory,
  resolveYouTubeOAuthCredentialsAsync,
  uid,
} from "../../_creator-core.js";
import { evaluateYppEligibilityRadar } from "../../_domain/media/creator-core-policies.js";
import { recordOmegaEvidence } from "../../_omega-foundation.js";
import { upsertChannelWorldModel } from "../../_omega-artificial-scientist.js";
import { syncYouTubeAudienceComments } from "../../_audience-intelligence.js";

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
    const videoPolicyAlerts = [];
    if (pubEps.length) {
      const vidIds = pubEps.map((e) => e.youtube_video_id).filter(Boolean);
      const vResp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet,status&fields=items(id,statistics(viewCount),snippet(channelId,publishedAt,title),status(privacyStatus,madeForKids,uploadStatus,rejectionReason))&id=${encodeURIComponent(vidIds.join(','))}`,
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
          if (v.status?.madeForKids === true) {
            videoPolicyAlerts.push({ video_id: v.id, episode_id: ep.id, issue: 'MADE_FOR_KIDS_FLAGGED', detail: 'COPPA kids flag enabled on YouTube (reduces ad revenue)' });
          }
          if (v.status?.rejectionReason || (v.status?.uploadStatus && !['processed', 'uploaded'].includes(String(v.status.uploadStatus).toLowerCase()))) {
            videoPolicyAlerts.push({ video_id: v.id, episode_id: ep.id, issue: 'UPLOAD_OR_POLICY_REJECTION', detail: String(v.status?.rejectionReason || v.status?.uploadStatus) });
          }
          if (v.contentDetails?.licensedContent === true) {
            videoPolicyAlerts.push({ video_id: v.id, episode_id: ep.id, issue: 'LICENSED_CONTENT_CLAIM_NOTICE', detail: 'YouTube contentDetails.licensedContent=true (inspect for Content ID claim)' });
          }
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

    // Step 4: Pull recent live viewer comments (paginated, top-10 videos including 3Eh7mU9h5bc + channel-wide,
    // bounded timeout protection, incremental dedup, non-silent scope/HTTP error reporting, strictly read-only!)
    const commentsSyncRes = ytChannelId
      ? await Promise.race([
          syncYouTubeAudienceComments(env, {
            channelId,
            accessToken,
            youtubeChannelId: ytChannelId,
            maxVideos: 10,
            maxPagesPerVideo: 3,
            liveCustomHandle,
          }),
          new Promise((resolve) => setTimeout(() => resolve({
            ok: false,
            status: 'COMMENTS_SYNC_TIMEOUT_GUARD',
            comments_source: 'none',
            recent_comments: [],
            errors: [{ stage: 'channels_sync', reason: 'TIMEOUT_18S', message: 'YouTube comment sync exceeded safe 18s timeout guard' }],
          }), 18000)),
        ]).catch((e) => ({
          ok: false,
          status: 'COMMENTS_SYNC_EXCEPTION',
          comments_source: 'none',
          recent_comments: [],
          errors: [{ stage: 'sync', reason: 'EXCEPTION', message: String(e?.message || e).slice(0, 180) }],
        }))
      : { ok: false, status: 'MISSING_YOUTUBE_CHANNEL_ID', comments_source: 'none', recent_comments: [], errors: [{ stage: 'init', reason: 'MISSING_YOUTUBE_CHANNEL_ID', message: 'YouTube channel ID not resolved' }] };
    const recentComments = Array.isArray(commentsSyncRes?.recent_comments) ? commentsSyncRes.recent_comments : [];
    const commentsSource = commentsSyncRes?.comments_source || 'youtube_data_v3_commentThreads_oauth';
    const commentsSyncStatus = String(commentsSyncRes?.status || (commentsSyncRes?.ok ? 'OK' : 'COMMENTS_SYNC_ERROR'));
    const commentsSyncErrors = Array.isArray(commentsSyncRes?.errors) ? commentsSyncRes.errors.slice(0, 5) : [];

    // Step 5: Pull LIVE Top Countries, Top-Performing Videos (28d), YPP 365d/90d Eligibility Radar,
    // and Fail-Open Monetary Analytics probe (when yt-analytics-monetary.readonly is granted)!
    const topCountries = [];
    const topVideos = [];
    let watchHours365d = null;
    let views90d = null;
    let monetaryAnalytics = {
      scope_granted: false,
      status: 'PRE_YPP_OR_SCOPE_NOT_GRANTED',
      estimated_revenue_28d: null,
      cpm_28d: null,
      rpm_28d: null,
      monetized_playbacks_28d: null,
    };
    if (analyticsV2Synced) {
      const start365d = new Date(Date.now() - 365 * 86400 * 1000).toISOString().slice(0, 10);
      const start90d = new Date(Date.now() - 90 * 86400 * 1000).toISOString().slice(0, 10);
      await Promise.all([
        (async () => {
          try {
            const r365 = await fetch(
              `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${start365d}&endDate=${endDate}&metrics=estimatedMinutesWatched`,
              { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) },
            );
            if (r365.ok) {
              const j365 = await r365.json();
              const mins = Number((j365?.rows || [])[0]?.[0] ?? NaN);
              if (Number.isFinite(mins) && mins >= 0) watchHours365d = Number((mins / 60).toFixed(2));
            }
          } catch (_) {}
        })(),
        (async () => {
          try {
            const r90 = await fetch(
              `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${start90d}&endDate=${endDate}&metrics=views`,
              { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(8000) },
            );
            if (r90.ok) {
              const j90 = await r90.json();
              const v90 = Number((j90?.rows || [])[0]?.[0] ?? NaN);
              if (Number.isFinite(v90) && v90 >= 0) views90d = v90;
            }
          } catch (_) {}
        })(),
        (async () => {
          try {
            const mResp = await fetch(
              `https://youtubeanalytics.googleapis.com/v2/reports?ids=channel%3D%3DMINE&startDate=${startDate}&endDate=${endDate}&metrics=estimatedRevenue,cpm,monetizedPlaybacks`,
              { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(7000) },
            );
            if (mResp.ok) {
              const mj = await mResp.json();
              const mRow = (mj?.rows || [])[0];
              const rev = Array.isArray(mRow) ? Number(mRow[0] || 0) : 0;
              const cpm = Array.isArray(mRow) ? Number(mRow[1] || 0) : 0;
              const mpb = Array.isArray(mRow) ? Number(mRow[2] || 0) : 0;
              const v28 = Number(analytics28d?.views_28d || 0);
              monetaryAnalytics = {
                scope_granted: true,
                status: 'LIVE_MONETARY_SYNCED',
                estimated_revenue_28d: Number(rev.toFixed(2)),
                cpm_28d: Number(cpm.toFixed(2)),
                rpm_28d: v28 > 0 ? Number(((rev / v28) * 1000).toFixed(2)) : 0,
                monetized_playbacks_28d: mpb,
              };
            }
          } catch (_) {}
        })(),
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
      const yppRadarLive = evaluateYppEligibilityRadar({
        subscribers: liveSubs,
        watchHours365d,
        shortsViews90d: views90d,
        subsGained28d: analytics28d?.subscribers_gained_28d ?? null,
        watchHours28d: analytics28d?.watch_hours_28d ?? null,
        views28d: analytics28d?.views_28d ?? null,
      });
      await recordAgentMemory(db, {
        channelId,
        agentId: 'AGT-07',
        memoryType: 'ypp_eligibility_radar',
        titleAr: 'رادار تأهّل الأرباح YPP وسلامة الفيديوهات',
        lessonAr: `${yppRadarLive.summary_ar} | تنبيهات سياسات الفيديوهات: ${videoPolicyAlerts.length}${monetaryAnalytics.scope_granted ? ` | أرباح 28 يوم: $${monetaryAnalytics.estimated_revenue_28d} (RPM $${monetaryAnalytics.rpm_28d})` : ''}.`,
        importance: videoPolicyAlerts.length ? 10 : 8,
      }).catch(() => {});
    }

    const yppEligibilityRadar = evaluateYppEligibilityRadar({
      subscribers: liveSubs,
      watchHours365d,
      shortsViews90d: views90d,
      subsGained28d: analytics28d?.subscribers_gained_28d ?? null,
      watchHours28d: analytics28d?.watch_hours_28d ?? null,
      views28d: analytics28d?.views_28d ?? null,
    });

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
      ypp_eligibility_radar: yppEligibilityRadar,
      video_policy_alerts: videoPolicyAlerts,
      monetary_analytics: monetaryAnalytics,
      learning_windows_evaluated: learningWindowsEvaluated,
      channel_world_model_version: worldModelRes?.model_version || null,
      tiktok_analytics: tiktokStatus,
      recent_comments_count: recentComments.length,
      comments_source: commentsSource,
      comments_sync_status: commentsSyncStatus,
      comments_sync_errors: commentsSyncErrors,
      comments_sync: commentsSyncRes,
      recent_comments: recentComments.slice(0, 5),
      analytics_note: analyticsNote,
    };
  } catch (err) {
    return { ok: false, synced: false, reason: String(err).slice(0, 140) };
  }
}

