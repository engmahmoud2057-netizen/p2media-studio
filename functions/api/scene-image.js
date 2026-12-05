// AGT-05 (يارا): Free Cloudflare Workers AI Scene Image Generator
// Priority #1: @cf/black-forest-labs/flux-2-dev with canonical cat reference photo (input_image_0) for true face identity lock!
// Priority #2 Fallback: @cf/black-forest-labs/flux-1-schnell text-to-image.
import { isAuthorizedRequest, jsonResponse, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../_creator-core.js';

const CHAR_DESC_MAP = Object.fromEntries(
  (ZOZO_CANONICAL_CHARACTER_BIBLE.characters || []).map((c) => [c.id, c.locked_appearance_en])
);
const ALLOWED_CHARS = new Set(['zozo', 'bondoq', 'tota', 'sambo']);

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function extractImagePayload(out) {
  if (!out) return { b64: '', mime: 'image/jpeg' };
  if (typeof out === 'object' && typeof out.image === 'string') {
    const mime = out.image.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
    return { b64: out.image, mime };
  }
  let buf = null;
  if (out instanceof Uint8Array) buf = out;
  else if (out instanceof ArrayBuffer) buf = new Uint8Array(out);
  else if (typeof ReadableStream !== 'undefined' && out instanceof ReadableStream) {
    buf = new Uint8Array(await new Response(out).arrayBuffer());
  }
  if (!buf || buf.length < 500) return { b64: '', mime: 'image/jpeg' };
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  return { b64: bytesToBase64(buf), mime: isPng ? 'image/png' : 'image/jpeg' };
}

export async function onRequestPost({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) {
    return jsonResponse(401, { detail: 'Unauthorized' });
  }
  if (!env?.AI) {
    return jsonResponse(503, { ok: false, reason: 'cloudflare_ai_binding_missing' });
  }

  const body = await request.json().catch(() => ({}));
  const rawChar = String(body.character_id || 'zozo').toLowerCase().trim();
  const characterId = ALLOWED_CHARS.has(rawChar) ? rawChar : 'zozo';
  const sceneTheme = String(body.scene_theme || '').trim();
  const customPrompt = String(body.scene_image_prompt_en || '').trim();
  const isVertical = body.is_vertical !== false;
  const useFlux2Ref = body.use_flux_2_ref !== false;

  const charAppearance = CHAR_DESC_MAP[characterId] || CHAR_DESC_MAP.zozo;
  const creativeDirection = customPrompt || (sceneTheme ? `Cinematic setting matching '${sceneTheme.replace(/_/g, ' ')}'` : 'Expressive cinematic room');

  const prompt = [
    `Photorealistic 35mm DSLR cinema portrait photography (${isVertical ? 'vertical 9:16 framing, clean dark space at very bottom 25%' : 'widescreen framing'}),`,
    `starring ${charAppearance}.`,
    `Art direction & environment: ${creativeDirection}.`,
    `Framing & expression for animation: medium close-up chest-up portrait centered cleanly in frame, natural bare cat fur face (STRICTLY NO GLASSES, NO SUNGLASSES, NO HATS, NO COSTUMES), cat looking directly into the camera lens, BOTH EYES WIDE OPEN, MOUTH COMPLETELY CLOSED and relaxed for lip-sync, sharp natural fur texture, cinematic lighting.`,
    `STRICTLY NO TEXT, NO SIGNS, NO LETTERS, NO CAPTIONS, NO LOGOS, NO WATERMARKS, NO SPLIT SCREEN.`,
  ].join(' ');

  let flux2FallbackReason = '';

  if (useFlux2Ref) {
    try {
      let refBlob = null;
      if (typeof body.reference_image_base64 === 'string' && body.reference_image_base64.length > 200) {
        const raw = atob(body.reference_image_base64);
        const arr = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
        refBlob = new Blob([arr], { type: 'image/jpeg' });
      } else {
        const refUrl = new URL(`/characters/${characterId}.jpg`, request.url).toString();
        const refRes = await fetch(refUrl);
        if (refRes.ok) {
          refBlob = await refRes.blob();
        } else {
          flux2FallbackReason = `ref_fetch_${refRes.status}`;
        }
      }

      if (refBlob) {
        const refPrompt = [
          `Take ONLY the centered main cat from input image 0 (${charAppearance}; preserve exact fur pattern, facial markings, whiskers, pink/dark nose, and eye color; completely ignore any partial cats, ears, or circular frame borders at the edges) and place ONLY this single cat in a brand-new full-bleed photograph:`,
          `${creativeDirection}.`,
          `Framing & expression: photorealistic 35mm DSLR ${isVertical ? 'full-bleed edge-to-edge vertical 9:16 photo filling 100% of the canvas from top to bottom (NO black bars, NO solid black cutoff, NO circular vignette)' : 'full-bleed widescreen photo'}, cat seated naturally behind a dimly lit out-of-focus foreground table/surface in the lower third, natural bare cat face (STRICTLY NO GLASSES, NO SUNGLASSES, NO HATS, NO COSTUMES, NO MICROPHONES, NO OTHER CATS), looking directly into the camera lens, BOTH EYES WIDE OPEN, MOUTH COMPLETELY CLOSED and relaxed for lip-sync.`,
          `STRICTLY NO TEXT, NO SIGNS, NO LETTERS, NO LOGOS, NO WATERMARKS.`,
        ].join(' ');

        const form = new FormData();
        form.append('input_image_0', refBlob, `${characterId}.jpg`);
        form.append('prompt', refPrompt.slice(0, 1900));
        form.append('width', isVertical ? '768' : '1024');
        form.append('height', isVertical ? '1344' : '576');
        form.append('steps', String(Math.min(28, Math.max(8, Number(body.steps) || 20))));

        const formRes = new Response(form);
        const flux2Out = await env.AI.run('@cf/black-forest-labs/flux-2-dev', {
          multipart: {
            body: formRes.body,
            contentType: formRes.headers.get('content-type'),
          },
        });

        const { b64, mime } = await extractImagePayload(flux2Out);
        if (b64 && b64.length > 1000) {
          return jsonResponse(200, {
            ok: true,
            model: '@cf/black-forest-labs/flux-2-dev',
            reference_used: true,
            character_id: characterId,
            scene_theme: sceneTheme || 'custom_ai_direction',
            mime_type: mime,
            image_base64: b64,
          });
        }
        flux2FallbackReason = 'empty_flux2_output';
      }
    } catch (err) {
      flux2FallbackReason = String(err?.message || err).slice(0, 180);
    }
  }

  try {
    const out = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', {
      prompt: prompt.slice(0, 1900),
      steps: 6,
    });

    const { b64, mime } = await extractImagePayload(out);
    if (!b64 || b64.length < 1000) {
      return jsonResponse(502, { ok: false, reason: 'empty_flux_image_output', flux2_fallback_reason: flux2FallbackReason });
    }

    return jsonResponse(200, {
      ok: true,
      model: '@cf/black-forest-labs/flux-1-schnell',
      reference_used: false,
      flux2_fallback_reason: flux2FallbackReason || undefined,
      character_id: characterId,
      scene_theme: sceneTheme || 'custom_ai_direction',
      mime_type: mime,
      image_base64: b64,
    });
  } catch (err) {
    return jsonResponse(502, { ok: false, reason: String(err?.message || err).slice(0, 220), flux2_fallback_reason: flux2FallbackReason });
  }
}
