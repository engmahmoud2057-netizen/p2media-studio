import {
  jsonResponse,
  resolveYouTubeOAuthCredentialsAsync,
} from '../../../_creator-core.js';

function isBridgeAuthorized(request, env) {
  const expected = String(env?.STUDIO_BRIDGE_KEY || env?.CREATOR_OS_ADMIN_TOKEN || '').trim();
  if (!expected) return false; // Strictly fail-closed when bridge key is unconfigured!
  const auth = String(request.headers.get('Authorization') || '').trim();
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const xKey = String(request.headers.get('X-Studio-Bridge-Key') || '').trim();
  return (bearer && bearer === expected) || (xKey && xKey === expected);
}

/**
 * Authenticated Founder/Studio Bridge endpoint (`POST /api/oauth/youtube/studio-token`):
 * - Strictly requires `Authorization: Bearer <STUDIO_BRIDGE_KEY>` (401 fail-closed otherwise!).
 * - Exchanges the channel's AES-256-GCM encrypted `refresh_token` from Cloudflare D1 server-side
 *   and returns ONLY a short-lived (1h) Google `access_token` + canonical `expected_youtube_channel_id`.
 * - Permanent `refresh_token` and `client_secret` NEVER leave Cloudflare D1!
 */
export async function onRequestPost({ request, env }) {
  if (!isBridgeAuthorized(request, env)) {
    return jsonResponse(401, { ok: false, error: 'Unauthorized: STUDIO_BRIDGE_KEY required' });
  }
  const body = await request.json().catch(() => ({}));
  const channelId = String(body.channel_id || '').trim();
  if (!channelId) {
    return jsonResponse(400, { ok: false, error: 'channel_id is required' });
  }

  const creds = await resolveYouTubeOAuthCredentialsAsync(env, channelId);
  if (!creds.clientId || !creds.clientSecret || !creds.refreshToken) {
    return jsonResponse(404, {
      ok: false,
      error: `youtube_oauth_not_configured_${channelId}`,
      hint_ar: 'اضغط «ربط قناة يوتيوب» من الداشبورد لربط هذه القناة بضغطة واحدة.',
    });
  }

  const tokResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!tokResp.ok) {
    return jsonResponse(502, { ok: false, error: `google_oauth_http_${tokResp.status}` });
  }
  const tokJson = await tokResp.json().catch(() => ({}));
  const accessToken = String(tokJson?.access_token || '').trim();
  if (!accessToken) {
    return jsonResponse(502, { ok: false, error: 'google_missing_access_token' });
  }

  return jsonResponse(200, {
    ok: true,
    channel_id: channelId,
    access_token: accessToken,
    expires_in: Number(tokJson?.expires_in || 3600),
    expected_youtube_channel_id: creds.expectedYtChannelId || '',
    credential_source: creds.source || 'vault',
  });
}
