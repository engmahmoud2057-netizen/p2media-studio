import {
  CREATOR_AGENTS_10,
  cairoNow,
  computeYppProgress,
  ensureCreatorTables,
  isAuthorizedRequest,
  jsonResponse,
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
    const now = cairoNow().iso;

    await db.prepare(
      `UPDATE creator_channels
       SET subscribers = ?, views_28d = ?, youtube_channel_id = COALESCE(NULLIF(?, ''), youtube_channel_id), updated_at = ?
       WHERE id = ?`
    ).bind(liveSubs, liveTotalViews, String(item.id || ''), now, channelId).run();

    // Also sync live per-video views_count for recently published episodes!
    const pubEps = (await db.prepare(
      `SELECT id, youtube_video_id FROM creator_episodes
       WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
       ORDER BY created_at DESC LIMIT 10`
    ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

    let videosSynced = 0;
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
    }

    return {
      ok: true,
      synced: true,
      source: 'youtube_data_api_v3_live',
      synced_at_cairo: now,
      youtube_channel_id: item.id,
      channel_title: item.snippet?.title || '',
      subscribers: liveSubs,
      total_views: liveTotalViews,
      video_count: liveVideoCount,
      videos_synced: videosSynced,
      analytics_note: 'CTR% and Retention% require yt-analytics.readonly scope (not yet added).',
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
