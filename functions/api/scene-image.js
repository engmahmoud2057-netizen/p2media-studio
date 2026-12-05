// AGT-05 (يارا): Free Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell) Scene Image Generator
// 100% Pure AI Art Direction — ZERO hardcoded preset scene tables; Yara supplies the complete creative world & lighting!
import { isAuthorizedRequest, jsonResponse, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../_creator-core.js';

const CHAR_DESC_MAP = Object.fromEntries(
  (ZOZO_CANONICAL_CHARACTER_BIBLE.characters || []).map((c) => [c.id, c.locked_appearance_en])
);

export async function onRequestPost({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) {
    return jsonResponse(401, { detail: 'Unauthorized' });
  }
  if (!env?.AI) {
    return jsonResponse(503, { ok: false, reason: 'cloudflare_ai_binding_missing' });
  }

  const body = await request.json().catch(() => ({}));
  const characterId = String(body.character_id || 'zozo').toLowerCase().trim();
  const sceneTheme = String(body.scene_theme || '').trim();
  const customPrompt = String(body.scene_image_prompt_en || '').trim();
  const isVertical = body.is_vertical !== false;

  const charAppearance = CHAR_DESC_MAP[characterId] || CHAR_DESC_MAP.zozo;
  const creativeDirection = customPrompt || (sceneTheme ? `Cinematic setting matching '${sceneTheme.replace(/_/g, ' ')}'` : 'Expressive cinematic room');

  const prompt = [
    `Photorealistic 35mm DSLR cinema portrait photography (${isVertical ? 'vertical framing, clean dark space at very bottom 25%' : 'widescreen framing'}),`,
    `starring ${charAppearance}.`,
    `Art direction & environment: ${creativeDirection}.`,
    `Framing & expression for animation: medium close-up chest-up portrait centered cleanly in frame, natural bare cat fur face (STRICTLY NO GLASSES, NO SUNGLASSES, NO HATS, NO COSTUMES), cat looking directly into the camera lens, BOTH EYES WIDE OPEN, MOUTH COMPLETELY CLOSED and relaxed for lip-sync, sharp natural fur texture, cinematic lighting.`,
    `STRICTLY NO TEXT, NO SIGNS, NO LETTERS, NO CAPTIONS, NO LOGOS, NO WATERMARKS, NO SPLIT SCREEN.`,
  ].join(' ');

  try {
    const seed = Math.floor(Math.random() * 999999);
    const out = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: prompt.slice(0, 1900),
      steps: 6,
      seed: Number(body.seed || seed),
    });

    let imageB64 = '';
    if (out && typeof out === 'object' && typeof out.image === 'string') {
      imageB64 = out.image;
    } else if (out instanceof Uint8Array || out instanceof ArrayBuffer) {
      const bytes = new Uint8Array(out);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      imageB64 = btoa(bin);
    }

    if (!imageB64 || imageB64.length < 1000) {
      return jsonResponse(502, { ok: false, reason: 'empty_flux_image_output' });
    }

    return jsonResponse(200, {
      ok: true,
      model: '@cf/black-forest-labs/flux-1-schnell',
      character_id: characterId,
      scene_theme: sceneTheme || 'custom_ai_direction',
      mime_type: 'image/jpeg',
      image_base64: imageB64,
    });
  } catch (err) {
    return jsonResponse(502, { ok: false, reason: String(err?.message || err).slice(0, 220) });
  }
}
