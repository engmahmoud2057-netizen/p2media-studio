// AGT-05 (يارا): Free Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell) Scene Image Generator
// Gives P2Media ~100 FREE custom AI scene images/day (10,000 Neurons/day Free Tier) with ZERO extra card needed!
import { isAuthorizedRequest, jsonResponse, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../_creator-core.js';

const CHAR_DESC_MAP = Object.fromEntries(
  (ZOZO_CANONICAL_CHARACTER_BIBLE.characters || []).map((c) => [c.id, c.locked_appearance_en])
);

const THEME_ENV_HINTS = {
  breaking_news: 'dramatic glowing red and dark-blue TV breaking news broadcast desk inside an Egyptian news studio, crisp studio broadcast lights, blurred city skyline backdrop',
  police_interrogation: 'moody dark-blue police interrogation room with dramatic overhead spotlight and aluminum metal desk, cinematic thriller rim light',
  cctv_3am: 'late-night moody kitchen at 3:05 AM with slightly open glowing refrigerator door casting cool light onto the cat, subtle green-slate night ambiance',
  shark_tank: 'luxury golden-lit Shark Tank investor pitch stage with dark velvet backdrop and warm dramatic studio spotlights',
  home_pov: 'warm cozy modern Cairo apartment living room with golden evening lamp light and cozy wooden table',
  zozo_podcast: 'warm luxury YouTube podcast studio with vertical wooden acoustic slat panels, blurred golden Edison fairy lights, professional black Shure SM7B broadcast microphone on boom arm',
};

export async function onRequestPost({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) {
    return jsonResponse(401, { detail: 'Unauthorized' });
  }
  if (!env?.AI) {
    return jsonResponse(503, { ok: false, reason: 'cloudflare_ai_binding_missing' });
  }

  const body = await request.json().catch(() => ({}));
  const characterId = String(body.character_id || 'zozo').toLowerCase().trim();
  const sceneTheme = String(body.scene_theme || 'zozo_podcast').toLowerCase().trim();
  const customPrompt = String(body.scene_image_prompt_en || '').trim();
  const isVertical = body.is_vertical !== false;

  const charAppearance = CHAR_DESC_MAP[characterId] || CHAR_DESC_MAP.zozo;
  const themeEnv = THEME_ENV_HINTS[sceneTheme] || `cinematic expressive comedy scene set (${sceneTheme.replace(/_/g, ' ')})`;

  const prompt = [
    `Photorealistic 35mm DSLR cinema portrait photography (${isVertical ? 'vertical framing, clean dark space at very bottom 25%' : 'widescreen framing'}),`,
    `starring ${charAppearance}.`,
    customPrompt ? `Scene setting & action context: ${customPrompt}.` : `Setting: ${themeEnv}.`,
    `Environment style: ${themeEnv}.`,
    `Camera & framing: medium close-up chest-up portrait centered cleanly in the middle of frame, cat looking directly into the camera lens, BOTH EYES WIDE OPEN, MOUTH COMPLETELY CLOSED and relaxed for lip-sync, sharp natural fur texture, dramatic rim lighting.`,
    `STRICTLY NO TEXT, NO LETTERS, NO CAPTIONS, NO LOGOS, NO WATERMARKS, NO SPLIT SCREEN.`,
  ].join(' ');

  try {
    const out = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: prompt.slice(0, 1900),
      steps: 6,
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
      scene_theme: sceneTheme,
      mime_type: 'image/jpeg',
      image_base64: imageB64,
    });
  } catch (err) {
    return jsonResponse(502, { ok: false, reason: String(err?.message || err).slice(0, 220) });
  }
}
