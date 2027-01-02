// Yara's scene writing for the Studio: one paid Grok request, or `ok:false` so the Studio goes on with its free writer.
// The Studio never holds the paid key. Looking at the filmed result stays with the free model, so the writer never judges itself.
import { isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import { callPaidGrok } from '../_infrastructure/providers/grok-gateway.js';

const MAX_SCENE_TOKENS = 10000;
const MAX_WAIT_MS = 90000; // the platform closes a request after 100 seconds

export async function onRequestPost({ request, env, fetchImpl = null }) {
  if (!await isStrictFounderAuthorized(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  const body = await request.json().catch(() => null);
  const prompt = typeof body?.prompt === 'string' ? body.prompt : '';
  const channelId = typeof body?.channel_id === 'string' ? body.channel_id : '';
  if (!prompt.trim() || !channelId) return jsonResponse(400, { ok: false, error: 'PROMPT_AND_CHANNEL_REQUIRED' });
  const temperature = Number.isFinite(body.temperature) ? Math.min(1, Math.max(0, body.temperature)) : 0.7;
  const answer = await callPaidGrok(env?.DB, env, {
    prompt, channelId, capability: 'studio_scene_authoring', employeeId: 'AGT-05', temperature,
    maxTokens: MAX_SCENE_TOKENS, maxTimeoutMs: MAX_WAIT_MS, fetchImpl,
  });
  return jsonResponse(200, answer.ok
    ? { ok: true, model: answer.model, text: answer.text, cost_usd: answer.cost_usd }
    : { ok: false, error: answer.error_code });
}
