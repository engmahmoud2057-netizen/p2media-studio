import { isStrictFounderAuthorized, jsonResponse } from '../../../_creator-core.js';
import { sessionNavigationAuthorized } from '../../../_dashboard-session.js';

export const YOUTUBE_MONETARY_SCOPE = 'https://www.googleapis.com/auth/yt-analytics-monetary.readonly';

export const YOUTUBE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
].join(' ');

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str || '').length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveStateSecret(env) {
  const material = String(
    env?.STUDIO_BRIDGE_KEY
    || env?.RESOURCE_ENCRYPTION_KEY
    || env?.TAMANINA_YOUTUBE_CLIENT_SECRET
    || env?.YOUTUBE_CLIENT_SECRET
    || 'p2media-oauth-state-fallback',
  );
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`p2media-oauth-state:${material}`));
  return crypto.subtle.importKey('raw', hash, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signOAuthState(env, payloadObj) {
  const key = await deriveStateSecret(env);
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
  const sigBuf = await crypto.subtle.sign('HMAC', key, payloadBytes);
  return `${toBase64Url(payloadBytes)}.${toBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifyOAuthState(env, rawState, maxAgeMs = 15 * 60 * 1000) {
  const parts = String(rawState || '').split('.');
  if (parts.length !== 2) throw new Error('INVALID_OAUTH_STATE_FORMAT');
  const payloadBytes = fromBase64Url(parts[0]);
  const sigBytes = fromBase64Url(parts[1]);
  const key = await deriveStateSecret(env);
  const ok = await crypto.subtle.verify('HMAC', key, sigBytes, payloadBytes);
  if (!ok) throw new Error('INVALID_OAUTH_STATE_SIGNATURE');
  const parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  if (!parsed?.ts || Math.abs(Date.now() - Number(parsed.ts)) > maxAgeMs) {
    throw new Error('OAUTH_STATE_EXPIRED');
  }
  return parsed;
}

export function resolveOAuthAppCredentials(env) {
  // Prefer dedicated Production OAuth client (P2Media Tamanina Uploader — External In Production), fallback to primary client
  const clientId = String(env?.TAMANINA_YOUTUBE_CLIENT_ID || env?.YOUTUBE_CLIENT_ID || '').trim();
  const clientSecret = String(env?.TAMANINA_YOUTUBE_CLIENT_SECRET || env?.YOUTUBE_CLIENT_SECRET || '').trim();
  return { clientId, clientSecret };
}

export function buildOAuthRedirectUri(requestUrl, env) {
  const base = String(env?.CREATOR_OS_BASE_URL || new URL(requestUrl).origin).replace(/\/+$/, '');
  return `${base}/api/oauth/youtube/callback`;
}

export async function buildYouTubeConnectUrl(env, requestUrl, { channelId = '', projectId = '', includeMonetary = false, founder = false } = {}) {
  const { clientId } = resolveOAuthAppCredentials(env);
  if (!clientId) {
    throw new Error('YOUTUBE_OAUTH_CLIENT_NOT_CONFIGURED');
  }
  const cleanChannelId = String(channelId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanProjectId = String(projectId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const state = await signOAuthState(env, {
    channel_id: cleanChannelId,
    project_id: cleanProjectId,
    ts: Date.now(),
    nonce: crypto.randomUUID().slice(0, 12),
    ...(founder ? { founder: true } : {}),
  });
  const redirectUri = buildOAuthRedirectUri(requestUrl, env);
  const requestedScope = includeMonetary ? `${YOUTUBE_OAUTH_SCOPES} ${YOUTUBE_MONETARY_SCOPE}` : YOUTUBE_OAUTH_SCOPES;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: requestedScope,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent select_account',
    state,
  });
  return {
    auth_url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirect_uri: redirectUri,
    channel_id: cleanChannelId,
    project_id: cleanProjectId,
    include_monetary: Boolean(includeMonetary),
  };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const channelId = url.searchParams.get('channel_id') || '';
  const projectId = url.searchParams.get('project_id') || '';
  const includeMonetary = ['1', 'true', 'yes'].includes(String(url.searchParams.get('include_monetary') || '').trim().toLowerCase());
  if (!channelId && !projectId) {
    return jsonResponse(400, { ok: false, error: 'channel_id or project_id is required' });
  }
  try {
    // Only a founder-started flow may bind a channel that has no YouTube identity yet.
    const founder = await isStrictFounderAuthorized(request, env) || await sessionNavigationAuthorized(request, env);
    const built = await buildYouTubeConnectUrl(env, request.url, { channelId, projectId, includeMonetary, founder });
    return Response.redirect(built.auth_url, 302);
  } catch (err) {
    return jsonResponse(503, { ok: false, error: String(err?.message || err) });
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, { ok: false, error: 'Unauthorized: strict founder session required' });
  }
  const body = await request.json().catch(() => ({}));
  const channelId = String(body.channel_id || '').trim();
  const projectId = String(body.project_id || '').trim();
  const includeMonetary = body.include_monetary === true || String(body.include_monetary || '').trim() === '1';
  if (!channelId && !projectId) {
    return jsonResponse(400, { ok: false, error: 'channel_id or project_id is required' });
  }
  try {
    const built = await buildYouTubeConnectUrl(env, request.url, { channelId, projectId, includeMonetary, founder: true });
    return jsonResponse(200, { ok: true, ...built });
  } catch (err) {
    return jsonResponse(503, { ok: false, error: String(err?.message || err) });
  }
}
