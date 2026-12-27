import {outbound as fetch} from '../_studio-transport.js';
import {
  CREATOR_AGENTS_10,
  cairoNow,
  computeYppProgress,
  ensureCreatorTables,
  fetchLiveArabicTrends,
  isAuthorizedRequest, isStrictFounderAuthorized,
  jsonResponse,
  recordAgentMemory,
  resolveYouTubeOAuthCredentialsAsync,
  uid,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
} from '../_creator-core.js';
import { recordOmegaEvidence } from '../_omega-foundation.js';
import { upsertChannelWorldModel } from '../_omega-artificial-scientist.js';
import { syncYouTubeAudienceComments } from '../_audience-intelligence.js';
import { syncLiveYouTubeChannelStats } from '../_infrastructure/youtube/channel-stats-sync.js';
export { syncLiveYouTubeChannelStats };

function hydrateChannel(row) {
  let bible = {};
  try { bible = JSON.parse(row.character_bible_json || '{}'); } catch (_) {}
  const ch = { ...row, character_bible: bible };
  delete ch.character_bible_json;
  ch.ypp_progress = computeYppProgress(ch);
  return ch;
}


export async function onRequest({ request, env }) {
  if (request.method==='GET' && new URL(request.url).searchParams.get('view')==='studio_scope_readiness') {
    if (!await isStrictFounderAuthorized(request,env)) return jsonResponse(401,{ok:false});
    const channel='tamanina_space';
    const c=await resolveYouTubeOAuthCredentialsAsync(env,channel);
    if (!c.refreshToken || !c.clientId || !c.clientSecret) return jsonResponse(200,{ok:false,status:'YT_AUTH_ERROR'});
    try {
      const resp=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(9000),
        body:new URLSearchParams({grant_type:'refresh_token',client_id:c.clientId,client_secret:c.clientSecret,refresh_token:c.refreshToken})});
      const data=await resp.json();
      if (!resp.ok || !data.access_token) return jsonResponse(200,{ok:false,status:'YT_AUTH_ERROR'});
      const mine=await fetch('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true',{redirect:'manual',signal:AbortSignal.timeout(9000),
        headers:{Authorization:'Bearer '+data.access_token}});
      const yt=await mine.json();
      const expected=await env.DB.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id=?').bind(channel).first();
      const matched=Boolean(expected?.youtube_channel_id && mine.ok && yt.items?.length===1 && yt.items[0].id===expected.youtube_channel_id);
      const scopes=String(data.scope||'').split(/\s+/);
      const grants=Object.fromEntries(['youtube.upload','youtube.readonly','youtube.force-ssl','yt-analytics.readonly']
        .map(k=>[k,data.scope?scopes.includes('https://www.googleapis.com/auth/'+k):null]));
      return jsonResponse(200,{matched,grants,ok:matched && grants['youtube.upload']===true,source:c.source||'channel'});
    } catch {return jsonResponse(200,{ok:false,status:'YT_SCOPE_UNVERIFIED'});}
  }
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
      `INSERT INTO creator_channels (
        id, name, handle, youtube_channel_id, tiktok_handle, niche_ar, default_dialect,
        audience_mode, country_code, subscribers, views_28d, watch_hours_28d,
        ctr_percent, avg_pct_viewed, ypp_status, auto_pilot_enabled, character_bible_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'NOT_MADE_FOR_KIDS', 'EG', ?, ?, ?, ?, ?, 'growing_to_1000', ?, ?, ?)`
    ).bind(
      slug, name, handle, ytId, String(body.tiktok_handle || ''), niche,
      String(body.default_dialect || 'egyptian'),
      Number(body.subscribers || 0), Number(body.views_28d || 0), Number(body.watch_hours_28d || 0),
      Number(body.ctr_percent || 0), Number(body.avg_pct_viewed || 0),
      request.headers.get('x-astra')==='1'?0:1, JSON.stringify(bible), now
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
