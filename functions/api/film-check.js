// The Studio's last reviewer, for the hours when every Google reviewer is down: write down what the film says, then judge how it came out.
// The Studio never holds the paid key. Every refusal is `ok:false`, and the film then stays held for a recheck as before.
import { isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import { callPaidGrok } from '../_infrastructure/providers/grok-gateway.js';
import { transcribeWithGrok } from '../_infrastructure/providers/grok-transcript-gateway.js';
import { FILM_REVIEW_CAPABILITY } from '../_domain/provider/paid-grok-policy.js';

const REVIEW_TOKENS = 4000;
const MAX_PICTURES = 10;
const MAX_WAIT_MS = 90000; // the platform closes a request after 100 seconds
const filled = (value) => typeof value === 'string' && Boolean(value.trim());
const refuse = (answer) => jsonResponse(200, { ok: false, error: answer.error_code });
const invalid = () => jsonResponse(400, { ok: false, error: 'INVALID_REQUEST' });

const STEPS = {
  async transcript(env, body, fetchImpl) {
    if (!filled(body.audio_mp3_base64) || !(body.seconds > 0) || !['ar', 'en'].includes(body.language)) return invalid();
    const audio = Uint8Array.from(atob(body.audio_mp3_base64), (c) => c.charCodeAt(0));
    const answer = await transcribeWithGrok(env?.DB, env, { audio, seconds: body.seconds, language: body.language, channelId: body.channel_id, fetchImpl });
    return answer.ok ? jsonResponse(200, { ok: true, model: answer.model, words: answer.words, cost_usd: answer.cost_usd }) : refuse(answer);
  },

  async review(env, body, fetchImpl) {
    const { pictures } = body;
    if (!filled(body.prompt) || !Array.isArray(pictures) || !pictures.length || pictures.length > MAX_PICTURES || !pictures.every(filled)) return invalid();
    const answer = await callPaidGrok(env?.DB, env, {
      prompt: body.prompt, pictures, channelId: body.channel_id, capability: FILM_REVIEW_CAPABILITY, employeeId: 'AGT-11',
      temperature: 0.1, maxTokens: REVIEW_TOKENS, maxTimeoutMs: MAX_WAIT_MS, fetchImpl,
    });
    if (!answer.ok) return refuse(answer);
    const { response_id, usage } = answer.provider_response;
    return jsonResponse(200, { ok: true, model: answer.model, response_id, usage, verdict: JSON.parse(answer.text), cost_usd: answer.cost_usd });
  },
};

export async function onRequestPost({ request, env, fetchImpl = null }) {
  if (!await isStrictFounderAuthorized(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  const body = await request.json().catch(() => null);
  if (!body || !Object.hasOwn(STEPS, body.step) || !filled(body.channel_id)) return invalid();
  return STEPS[body.step](env, body, fetchImpl);
}
