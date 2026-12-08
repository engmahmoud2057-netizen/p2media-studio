import {
  CREATOR_AGENTS_10,
  cairoNow,
  computeYppProgress,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  isAuthorizedRequest,
  jsonResponse,
  recordAgentMemory,
  uid,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
} from '../_creator-core.js';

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
  const cid = String(env?.YOUTUBE_CLIENT_ID || '').trim();
  const csec = String(env?.YOUTUBE_CLIENT_SECRET || '').trim();
  const rtok = String(env?.YOUTUBE_REFRESH_TOKEN || '').trim();
  if (!db || !cid || !csec || !rtok) {
    return { ok: false, synced: false, reason: 'youtube_oauth_not_configured' };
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
    const cairo = cairoNow();
    const now = cairo.iso;

    // Step 2: Live YouTube Analytics API v2 (28-day retention, watch hours, views, subs gained!)
    const endDate = cairo.date;
    const startDt = new Date(Date.now() - 28 * 86400 * 1000);
    const startDate = startDt.toISOString().slice(0, 10);
    let analyticsV2Synced = false;
    let analytics28d = null;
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
      `SELECT id, youtube_video_id FROM creator_episodes
       WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
       ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

    let videosSynced = 0;
    let videoAnalyticsSynced = 0;
    if (pubEps.length) {
      const vidIds = pubEps.map((e) => e.youtube_video_id).filter(Boolean);
      const vResp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(vidIds.join(','))}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) },
      );
      if (vResp.ok) {
        const vJson = await vResp.json();
        for (const v of (vJson?.items || [])) {
          const vc = Number(v?.statistics?.viewCount || 0);
          await db.prepare('UPDATE creator_episodes SET views_count = ?, updated_at = ? WHERE youtube_video_id = ?')
            .bind(vc, now, String(v.id)).run().catch(() => {});
          videosSynced += 1;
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
    const recentComments = [];
    if (ytChannelId) {
      try {
        const cUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&allThreadsRelatedToChannelId=${encodeURIComponent(ytChannelId)}&maxResults=8&order=time`;
        const cResp = await fetch(cUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(8000),
        });
        if (cResp.ok) {
          const cJson = await cResp.json();
          for (const th of (cJson?.items || [])) {
            const top = th?.snippet?.topLevelComment?.snippet;
            const text = String(top?.textDisplay || top?.textOriginal || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (text) {
              recentComments.push({
                author: String(top?.authorDisplayName || 'مشاهد').slice(0, 40),
                text: text.slice(0, 140),
                likes: Number(top?.likeCount || 0),
                video_id: String(th?.snippet?.videoId || ''),
              });
            }
          }
          if (recentComments.length) {
            const digest = recentComments.slice(0, 5).map((c) => `«${c.text.slice(0, 70)}» (${c.author})`).join(' | ');
            await recordAgentMemory(db, {
              channelId,
              agentId: 'AGT-03',
              memoryType: 'audience_preference',
              titleAr: 'صوت الجمهور الحقيقي من تعليقات يوتيوب الأخيرة',
              lessonAr: `آخر تعليقات حقيقية على @ZozoAndCrew (${endDate}): ${digest}`,
              importance: 8,
            }).catch(() => {});
          }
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
      recent_comments_count: recentComments.length,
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

  if (body.action === 'sync_youtube_stats') {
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
