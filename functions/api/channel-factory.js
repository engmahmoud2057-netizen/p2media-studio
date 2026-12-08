/**
 * P2Media Studio — Phase 3 Authenticated Founder-Only Channel Factory Endpoint
 * GET  /api/channel-factory
 * POST /api/channel-factory { action: "create_new_channel_project" | "connect_existing_youtube" | "verify_youtube_identity" | "approve_autonomous_publishing" }
 */
import { isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import {
  approveChannelAutonomousPublishing,
  buildOfficialGoogleOAuthConsentUrl,
  createChannelOnboardingProject,
  ensureChannelFactoryTables,
  listOnboardingProjects,
  verifyOnboardingYouTubeIdentity,
} from '../_channel-factory.js';
import { redactSecretsFromObject } from '../_resource-manager.js';

export async function onRequest({ request, env }) {
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized: strict founder authentication required (configure STUDIO_BRIDGE_KEY or FOUNDER_AUTH_TOKEN on Pages)' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { ok: false, detail: 'D1 database binding missing' });
  await ensureChannelFactoryTables(db);

  if (request.method === 'GET') {
    const projects = await listOnboardingProjects(db);
    return jsonResponse(200, {
      ok: true,
      projects,
      official_youtube_flow: buildOfficialGoogleOAuthConsentUrl(env),
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || '').trim().toLowerCase();

  try {
    if (action === 'create_new_channel_project' || action === 'connect_existing_youtube') {
      const project = await createChannelOnboardingProject(env, {
        onboardingMode: action === 'connect_existing_youtube' ? 'connect_existing_youtube' : 'new_channel_project',
        ideaAr: body?.idea_ar || '',
        youtubeUrl: body?.youtube_url || '',
        skipLlm: Boolean(body?.skip_llm),
      });
      return jsonResponse(201, { ok: true, project });
    }
    if (action === 'verify_youtube_identity') {
      const res = await verifyOnboardingYouTubeIdentity(env, {
        projectId: String(body?.project_id || '').trim(),
        youtubeOauthResourceId: String(body?.youtube_oauth_resource_id || '').trim(),
      });
      return jsonResponse(200, { ok: true, ...res });
    }
    if (action === 'approve_autonomous_publishing') {
      const res = await approveChannelAutonomousPublishing(db, {
        projectId: String(body?.project_id || '').trim(),
        founderConfirmed: body?.founder_confirmed === true,
      });
      return jsonResponse(200, { ok: true, ...res });
    }
    return jsonResponse(400, { ok: false, detail: `Unsupported action: ${action}` });
  } catch (err) {
    const msg = redactSecretsFromObject(String(err?.message || err));
    const status = /UNVERIFIED|MISMATCH|REQUIRED|VIOLATION/i.test(msg) ? 403 : (/NOT_FOUND/i.test(msg) ? 404 : 400);
    return jsonResponse(status, { ok: false, error: msg });
  }
}
