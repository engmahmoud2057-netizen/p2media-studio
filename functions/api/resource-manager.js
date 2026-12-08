/**
 * P2Media Studio — Phase 3 Authenticated Founder-Only Universal Resource Manager Endpoint
 * GET  /api/resource-manager
 * POST /api/resource-manager { action: "add" | "test" | "edit" | "assign" | "toggle" | "rotate" | "set_budget" }
 *
 * Security:
 * - Strictly requires authenticated founder/bridge session (isAuthorizedRequest).
 * - Never returns plaintext credentials or ciphertexts in any response.
 */
import { isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import {
  addStudioResource,
  ensureResourceManagerTables,
  listStudioResources,
  redactSecretsFromObject,
  rotateStudioResourceCredentials,
  setChannelInternalBudget,
  testStudioResource,
  updateStudioResource,
} from '../_resource-manager.js';

export async function onRequest({ request, env }) {
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized: strict founder authentication required (configure STUDIO_BRIDGE_KEY or FOUNDER_AUTH_TOKEN on Pages)' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { ok: false, detail: 'D1 database binding missing' });
  await ensureResourceManagerTables(db);

  if (request.method === 'GET') {
    const data = await listStudioResources(db);
    return jsonResponse(200, { ok: true, ...data });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || '').trim().toLowerCase();

  try {
    if (action === 'add') {
      const resource = await addStudioResource(env, body);
      return jsonResponse(201, { ok: true, resource });
    }
    if (action === 'test') {
      const resourceId = String(body?.resource_id || '').trim();
      if (!resourceId) return jsonResponse(400, { ok: false, detail: 'resource_id is required' });
      const result = await testStudioResource(env, resourceId);
      return jsonResponse(200, { ok: true, test_result: result });
    }
    if (action === 'edit' || action === 'assign' || action === 'toggle') {
      const resourceId = String(body?.resource_id || '').trim();
      if (!resourceId) return jsonResponse(400, { ok: false, detail: 'resource_id is required' });
      const resource = await updateStudioResource(env, resourceId, body);
      return jsonResponse(200, { ok: true, resource });
    }
    if (action === 'rotate') {
      const resourceId = String(body?.resource_id || '').trim();
      if (!resourceId) return jsonResponse(400, { ok: false, detail: 'resource_id is required' });
      const resource = await rotateStudioResourceCredentials(env, resourceId, body?.credentials || {});
      return jsonResponse(200, { ok: true, resource });
    }
    if (action === 'set_budget') {
      const res = await setChannelInternalBudget(db, {
        channelId: body?.channel_id,
        provider: body?.provider,
        dailyLimit: body?.daily_limit,
      });
      return jsonResponse(200, { ok: true, budget: res });
    }
    return jsonResponse(400, { ok: false, detail: `Unsupported action: ${action}` });
  } catch (err) {
    const msg = redactSecretsFromObject(String(err?.message || err));
    const status = /VIOLATION|SSRF_BLOCKED/i.test(msg) ? 403 : (/NOT_FOUND/i.test(msg) ? 404 : 400);
    return jsonResponse(status, { ok: false, error: msg });
  }
}
