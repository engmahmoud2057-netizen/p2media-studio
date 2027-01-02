import {outbound as fetch} from '../../../_studio-transport.js';
import {
  cairoNow,
  recordAgentMemory,
} from '../../../_creator-core.js';
import {
  addStudioResource,
  ensureResourceManagerTables,
} from '../../../_resource-manager.js';
import { ensureChannelFactoryTables } from '../../../_channel-factory.js';
import { grantChannel } from '../../../_infrastructure/d1/channel-grant-repository.js';
import { syncLiveYouTubeChannelStats } from '../../channels.js';
import { syncYouTubeReportingJobsAndReports } from '../../../_audience-intelligence.js';
import {
  YOUTUBE_OAUTH_SCOPES,
  buildOAuthRedirectUri,
  resolveOAuthAppCredentials,
  verifyOAuthState,
} from './start.js';

function slugifyChannelId(raw, fallbackYtId) {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  if (clean && clean.length >= 3 && clean !== 'zozo_crew') return clean;
  const suffix = String(fallbackYtId || '').replace(/[^a-zA-Z0-9]/g, '').slice(-8).toLowerCase() || 'ch';
  return `ch_${suffix}`;
}

function redirectHomeWithParams(requestUrl, env, paramsObj) {
  const base = String(env?.CREATOR_OS_BASE_URL || new URL(requestUrl).origin).replace(/\/+$/, '');
  const qs = new URLSearchParams(paramsObj).toString();
  return Response.redirect(`${base}/astra/?${qs}`, 302);
}

export async function onRequestGet({ request, env }) {
  const db = env?.DB;
  const url = new URL(request.url);
  const errParam = url.searchParams.get('error');
  if (errParam) {
    return redirectHomeWithParams(request.url, env, {
      oauth_error: String(errParam).slice(0, 80),
    });
  }

  const code = String(url.searchParams.get('code') || '').trim();
  const rawState = String(url.searchParams.get('state') || '').trim();
  if (!code || !rawState || !db) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'missing_code_or_state' });
  }

  let state;
  try {
    state = await verifyOAuthState(env, rawState);
  } catch (err) {
    return redirectHomeWithParams(request.url, env, { oauth_error: String(err?.message || 'invalid_state') });
  }

  const { clientId, clientSecret } = resolveOAuthAppCredentials(env);
  if (!clientId || !clientSecret) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'oauth_client_not_configured' });
  }

  const redirectUri = buildOAuthRedirectUri(request.url, env);
  const tokResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  });
  if (!tokResp.ok) {
    return redirectHomeWithParams(request.url, env, { oauth_error: `token_exchange_http_${tokResp.status}` });
  }
  const tokJson = await tokResp.json().catch(() => ({}));
  const accessToken = String(tokJson?.access_token || '').trim();
  const refreshToken = String(tokJson?.refresh_token || '').trim();
  if (!accessToken || !refreshToken) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'missing_refresh_token_reapprove' });
  }

  const granted = new Set(String(tokJson.scope || '').split(/\s+/));
  if (!YOUTUBE_OAUTH_SCOPES.split(' ').every(scope => granted.has(scope))) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_scopes_incomplete' });
  }

  // Verify exact YouTube Channel Identity from official YouTube Data API v3
  const chResp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', {
    headers: { Authorization: `Bearer ${accessToken}` },
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
  });
  if (!chResp.ok) {
    return redirectHomeWithParams(request.url, env, { oauth_error: `youtube_verify_http_${chResp.status}` });
  }
  const chJson = await chResp.json().catch(() => ({}));
  const ytItem = Array.isArray(chJson?.items) && chJson.items.length === 1 ? chJson.items[0] : null;
  if (!/^UC[A-Za-z0-9_-]{22}$/.test(ytItem?.id || '')) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'no_youtube_channel_on_google_account' });
  }

  const ytChannelId = String(ytItem.id).trim();
  const ytTitle = String(ytItem?.snippet?.title || 'قناة جديدة').trim().slice(0, 100);
  const ytHandle = String(ytItem?.snippet?.customUrl || `@${ytChannelId.slice(-8)}`).trim();
  const ytDesc = String(ytItem?.snippet?.description || '').trim().slice(0, 400);
  const ytSubs = Number(ytItem?.statistics?.subscriberCount || 0);
  const ytViews = Number(ytItem?.statistics?.viewCount || 0);

  const cairo = cairoNow();
  let targetChannelId = String(state.channel_id || '').trim();
  const projectId = String(state.project_id || '').trim();

  // Load Channel Factory draft from canonical `channel_onboarding_projects` table if connecting a newly designed project
  let cfProject = null;
  if (projectId) {
    cfProject = await db.prepare('SELECT * FROM channel_onboarding_projects WHERE id = ?').bind(projectId).first().catch(() => null);
  }
  if (projectId && (!cfProject || (targetChannelId && cfProject.channel_id && cfProject.channel_id !== targetChannelId))) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_project_channel_mismatch' });
  }
  let cfPlan = {};
  if (cfProject?.blueprint_json) {
    try { cfPlan = JSON.parse(cfProject.blueprint_json); } catch (_) {}
  }

  if (!targetChannelId) {
    // Check if this YouTube channel is already registered
    const existingChannels = (await db.prepare('SELECT id, youtube_channel_id, character_bible_json FROM creator_channels').all().catch(() => ({ results: [] }))).results || [];
    const matches = existingChannels.filter(r => {
      if (r.youtube_channel_id === ytChannelId) return true;
      try { return JSON.parse(r.character_bible_json || '{}')?.youtube_channel_id === ytChannelId; }
      catch { return false; }
    });
    if (matches.length > 1 || (matches[0] && cfProject?.channel_id && matches[0].id !== cfProject.channel_id)) {
      return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_project_channel_mismatch' });
    }
    const matched = matches[0];
    targetChannelId = matched?.id || cfProject?.channel_id || slugifyChannelId(ytHandle || cfPlan?.channel_name_and_handle?.handle, ytChannelId);
  }

  // Upsert / promote channel into creator_channels while preserving founder approval gate (auto_pilot_enabled=0 for brand-new channels)
  const existingRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(targetChannelId).first();
  if (existingRow) {
    let bible = {};
    try { bible = JSON.parse(existingRow.character_bible_json || '{}'); } catch (_) {}
    // 'PENDING' means registered but never linked: the first link needs a founder-started flow.
    const ids = [existingRow.youtube_channel_id, bible?.youtube_channel_id].map(id => String(id || '').trim())
      .filter(id => id && id !== 'PENDING');
    if (!ids.length && state.founder !== true) {
      return redirectHomeWithParams(request.url, env, { oauth_error: 'founder_session_required' });
    }
    if (ids.some(id => id !== ytChannelId)) {
      return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_channel_mismatch' });
    }
    bible.youtube_channel_id = ytChannelId;
    bible.youtube_handle = ytHandle;
    bible.oauth_verified_at = cairo.iso;
    const saved = await db.prepare(
      `UPDATE creator_channels SET youtube_channel_id = ?, handle = ?, subscribers = ?, character_bible_json = ?, updated_at = ?
       WHERE id = ? AND youtube_channel_id IS ? AND character_bible_json IS ?`,
    ).bind(ytChannelId, ytHandle, ytSubs, JSON.stringify(bible), cairo.iso, targetChannelId,
      existingRow.youtube_channel_id, existingRow.character_bible_json).run();
    if (saved?.success !== true || Number(saved.meta?.changes) !== 1) {
      return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_channel_binding_changed' });
    }
  } else {
    if (state.founder !== true) {
      return redirectHomeWithParams(request.url, env, { oauth_error: 'founder_session_required' });
    }
    const newBible = {
      channel_id: targetChannelId,
      youtube_channel_id: ytChannelId,
      youtube_handle: ytHandle,
      oauth_verified_at: cairo.iso,
      world_premise_ar: cfPlan?.channel_constitution?.mission_ar || cfPlan?.description_ar || ytDesc || `قناة ${ytTitle} — إدارة ذاتية كاملة من فريق P2Media.`,
      production_engine: cfProject?.recommended_production_mode || cfPlan?.recommended_engine || 'engine_d_hybrid',
      voice_style_ar: cfPlan?.voice_style?.tone_ar || '',
      voice_acting_style_en: cfPlan?.voice_style?.acting_style_en || '',
      music_allowed: cfPlan?.channel_constitution?.music_allowed ?? true,
      illustrations_allowed: cfPlan?.channel_constitution?.illustrations_allowed ?? true,
      religious_policy: cfPlan?.religious_policy || undefined,
      characters: cfPlan?.characters || [],
    };
    await db.prepare(
      `INSERT INTO creator_channels (
        id, name, handle, youtube_channel_id, niche_ar, default_dialect, ypp_status,
        subscribers, views_28d, character_bible_json, auto_pilot_enabled, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'egyptian', 'growing_to_1000', ?, ?, ?, 0, ?)`,
    ).bind(
      targetChannelId,
      ytTitle,
      ytHandle,
      ytChannelId,
      String(cfProject?.founder_idea_ar || ytDesc || ytTitle).slice(0, 260),
      ytSubs,
      ytViews,
      JSON.stringify(newBible),
      cairo.iso,
    ).run();
    await grantChannel(db, targetChannelId);
  }

  await ensureResourceManagerTables(db);
  if (projectId) await ensureChannelFactoryTables(db);

  // Mark Channel Factory project verified cleanly in canonical `channel_onboarding_projects`
  if (projectId) {
    const verJson = JSON.stringify({
      verified: true,
      verified_via: 'official_google_oauth_callback',
      youtube_channel_id: ytChannelId,
      youtube_title: ytTitle,
      youtube_handle: ytHandle,
      verified_at: cairo.iso,
      note_ar: `تم التحقق الرسمي عبر Google OAuth: ${ytTitle} (${ytHandle} / ${ytChannelId})`,
    });
    await db.prepare(
      `UPDATE channel_onboarding_projects
       SET channel_id = ?, youtube_url = ?, youtube_verification_json = ?,
           activation_status = 'IDENTITY_VERIFIED_READY', updated_at = ?
       WHERE id = ?`,
    ).bind(
      targetChannelId,
      `https://www.youtube.com/channel/${ytChannelId}`,
      verJson,
      cairo.iso,
      projectId,
    ).run().catch(() => {});
  }

  // Snapshot old dedicated credentials; disable them only after verifying the replacement write.
  const prevRows = (await db.prepare(
    `SELECT id, assigned_channels_json FROM studio_resources WHERE provider = 'youtube_oauth' AND enabled = 1`,
  ).all().catch(() => ({ results: [] }))).results || [];
  const replacement = await addStudioResource(env, {
    provider: 'youtube_oauth',
    label_ar: `YouTube OAuth — ${ytTitle} (${ytHandle})`,
    account_project_scope: `yt_${ytChannelId}`,
    assignment_mode: 'dedicated',
    assigned_channels: [targetChannelId],
    cost_policy: 'free_tier_zero_usd',
    credentials: {
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      youtube_channel_id: ytChannelId,
      youtube_handle: ytHandle,
    },
  });
  const storedReplacement = await db.prepare(`SELECT id FROM studio_resources
    WHERE id = ? AND provider = 'youtube_oauth' AND account_project_scope = ? AND enabled = 1
      AND assigned_channels_json = ? AND LENGTH(encrypted_credentials) > 0`)
    .bind(replacement?.id || '', `yt_${ytChannelId}`, JSON.stringify([targetChannelId])).first();
  if (!storedReplacement) {
    return redirectHomeWithParams(request.url, env, { oauth_error: 'youtube_replacement_unverified' });
  }
  for (const pr of prevRows) {
    try {
      const assigned = JSON.parse(pr.assigned_channels_json || '[]');
      if (assigned.length === 1 && assigned[0] === targetChannelId) {
        await db.prepare(`UPDATE studio_resources SET enabled = 0, updated_at = ? WHERE id = ?`).bind(cairo.iso, pr.id).run();
      }
    } catch (_) {}
  }

  await db.prepare(
    `UPDATE studio_resources SET health_status = 'HEALTHY', health_detail_ar = ?, updated_at = ?
     WHERE provider = 'youtube_oauth' AND account_project_scope = ? AND enabled = 1`,
  ).bind(`متصل وموثّق عبر Google OAuth (${ytHandle})`, cairo.iso, `yt_${ytChannelId}`).run().catch(() => {});

  // Immediately pull live YouTube Data v3 + Analytics v2 + create official YouTube Reporting CTR Reach Jobs!
  await syncLiveYouTubeChannelStats(env, targetChannelId).catch(() => null);
  await syncYouTubeReportingJobsAndReports(env, { channelId: targetChannelId, maxDownloadsPerRun: 1 }).catch(() => null);

  await recordAgentMemory(
    db,
    targetChannelId,
    'AGT-01',
    'youtube_oauth_connected',
    `تم ربط وتوثيق قناة «${ytTitle}» (${ytHandle} / ${ytChannelId}) بضغطة واحدة عبر Google OAuth وتشفير التوكن في D1 ومزامنة الإحصائيات والـ CTR تلقائياً.`,
    'CORE_PERMANENT',
  ).catch(() => {});

  return redirectHomeWithParams(request.url, env, {
    oauth_connected: targetChannelId,
    yt_title: ytTitle,
    yt_handle: ytHandle,
  });
}
