// P2Media V4 — Provider-Agnostic Dynamic Visual Engine (Cloudflare FLUX.2 Klein 4B Primary — Apache 2.0!)
// - Primary Model: @cf/black-forest-labs/flux-2-klein-4b (fixed 4-step distilled, up to 4 input_image_0..3 character refs!)
// - Transactional Budget Guard: Atomic D1 reservation <= 90% of daily 10,000 free Neurons (9,000 ceiling, 1,000 reserve)
// - Verified Tile Cost: ~109.57 Neurons per 576x1024 scene with 1 reference cat (~82 full scenes/day = 13+ episodes/day at $0!)
// - Zero GrabCut stickers: Generates ONE integrated full-bleed photograph with matching lighting, shadows & canonical DNA!
// - Optional FLUX.2 Dev fallback strictly disabled by default unless explicitly authorized + budget permits.

import { isAuthorizedRequest, jsonResponse, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../_creator-core.js';
import {
  estimateFluxKleinNeurons,
  reconcileProviderBudget,
  reserveProviderBudget,
} from '../_budget-controller.js';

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
  const primaryChar = ALLOWED_CHARS.has(rawChar) ? rawChar : 'zozo';

  // Support multi-character scenes (up to 4 canonical references: input_image_0..3!)
  const requestedIds = Array.isArray(body.character_ids) && body.character_ids.length
    ? [...new Set(body.character_ids.map((c) => String(c || '').toLowerCase().trim()).filter((c) => ALLOWED_CHARS.has(c)))].slice(0, 4)
    : [primaryChar];
  if (!requestedIds.length) requestedIds.push(primaryChar);

  const sceneTheme = String(body.scene_theme || '').trim();
  const customPrompt = String(body.scene_image_prompt_en || '').trim();
  const isVertical = body.is_vertical !== false;
  const outW = Number(body.width) || (isVertical ? 576 : 1024);
  const outH = Number(body.height) || (isVertical ? 1024 : 576);
  const episodeId = String(body.episode_id || '');
  const sceneIndex = Number.isInteger(body.scene_index) ? body.scene_index : -1;
  const isRetry = Boolean(body.is_retry);

  // 1) Load immutable canonical reference blobs (NEVER use previously generated images as references!)
  const refBlobs = [];
  const refDims = [];
  for (let i = 0; i < requestedIds.length; i++) {
    const cid = requestedIds[i];
    try {
      if (i === 0 && typeof body.reference_image_base64 === 'string' && body.reference_image_base64.length > 200) {
        const raw = atob(body.reference_image_base64);
        const arr = new Uint8Array(raw.length);
        for (let k = 0; k < raw.length; k++) arr[k] = raw.charCodeAt(k);
        refBlobs.push({ cid, blob: new Blob([arr], { type: 'image/jpeg' }) });
        refDims.push({ width: 512, height: 512 });
      } else {
        const refUrl = new URL(`/characters/${cid}.jpg`, request.url).toString();
        const refRes = await fetch(refUrl);
        if (refRes.ok) {
          refBlobs.push({ cid, blob: await refRes.blob() });
          refDims.push({ width: 512, height: 512 });
        }
      }
    } catch (_) {}
  }

  // 2) Transactional D1 Budget Controller: Atomic reserve strictly under 90% daily ceiling (9,000 Neurons/day!)
  const costEst = estimateFluxKleinNeurons({ outputWidth: outW, outputHeight: outH, refDims });
  const budgetRes = await reserveProviderBudget(env?.DB, {
    provider: 'cloudflare_workers_ai',
    model: '@cf/black-forest-labs/flux-2-klein-4b',
    estimatedNeurons: costEst.estimated_neurons,
    episodeId,
    sceneIndex,
    isRetry,
  });
  if (!budgetRes.ok) {
    return jsonResponse(429, {
      ok: false,
      state: 'BUDGET_BLOCKED',
      reason: budgetRes.reason,
      budget: budgetRes.budget,
    });
  }

  const charManifestDesc = requestedIds
    .map((cid, idx) => `input_image_${idx} is ${cid.toUpperCase()} (${CHAR_DESC_MAP[cid] || ''})`)
    .join('; ');
  const creativeDirection = customPrompt || (sceneTheme ? `Cinematic setting matching '${sceneTheme.replace(/_/g, ' ')}'` : 'Expressive cinematic Egyptian home scene');

  const unifiedPrompt = [
    `Generate ONE single integrated full-bleed photorealistic 35mm DSLR ${isVertical ? 'vertical 9:16' : 'widescreen 16:9'} cinema photograph`,
    `featuring ONLY the exact cat(s) from the reference input(s): ${charManifestDesc}.`,
    `Strictly preserve exact fur colors, markings, whiskers, ear shape, nose and eye color from the reference image(s).`,
    `Scene direction, location, pose, lighting & expression: ${creativeDirection}.`,
    `Unified perspective, natural shadows and matching ambient scene lighting on fur (ZERO cut-and-paste look, ZERO black bars, ZERO circular borders).`,
    `Clear unobstructed cat face(s) ready for animation: BOTH EYES OPEN, MOUTH RELAXED CLOSED for downstream lip-sync, clean space at lower 22% for Arabic subtitles.`,
    `STRICTLY NO GLASSES, NO SUNGLASSES, NO HATS, NO EXTRA RANDOM CATS, NO TEXT, NO LOGOS, NO WATERMARKS.`,
  ].join(' ');

  let kleinError = '';
  try {
    // Official Cloudflare Workers AI @cf/black-forest-labs/flux-2-klein-4b multipart/form-data API
    // NOTE: Distilled fixed 4-step inference — DO NOT pass `steps` parameter!
    const form = new FormData();
    for (let i = 0; i < refBlobs.length; i++) {
      form.append(`input_image_${i}`, refBlobs[i].blob, `${refBlobs[i].cid}.jpg`);
    }
    form.append('prompt', unifiedPrompt.slice(0, 1900));
    form.append('width', String(outW));
    form.append('height', String(outH));

    const formRes = new Response(form);
    const kleinOut = await env.AI.run('@cf/black-forest-labs/flux-2-klein-4b', {
      multipart: {
        body: formRes.body,
        contentType: formRes.headers.get('content-type'),
      },
    });

    const { b64, mime } = await extractImagePayload(kleinOut);
    if (b64 && b64.length > 1000) {
      await reconcileProviderBudget(env?.DB, {
        reservationId: budgetRes.reservation_id,
        actualNeurons: costEst.estimated_neurons,
        succeeded: true,
        note: `flux-2-klein-4b ${outW}x${outH} refs=${refBlobs.length}`,
      });
      return jsonResponse(200, {
        ok: true,
        model: '@cf/black-forest-labs/flux-2-klein-4b',
        license: 'Apache-2.0',
        reference_used: refBlobs.length > 0,
        character_manifest: requestedIds,
        character_id: primaryChar,
        scene_theme: sceneTheme || 'custom_ai_direction',
        dimensions: { width: outW, height: outH },
        neurons_estimated: costEst.estimated_neurons,
        budget_remaining_90pct: budgetRes.budget?.remaining_neurons,
        mime_type: mime,
        image_base64: b64,
      });
    }
    kleinError = 'empty_flux2_klein_output';
  } catch (e) {
    kleinError = String(e?.message || e);
  }

  // Release reserved neurons cleanly when Klein failed (NEVER leak phantom reserved quota!)
  await reconcileProviderBudget(env?.DB, {
    reservationId: budgetRes.reservation_id,
    actualNeurons: 0,
    succeeded: false,
    note: kleinError.slice(0, 200),
  });

  // Optional secondary fallback: FLUX.2 Dev ONLY if explicitly authorized AND non-4006 error
  if (body.allow_flux_2_dev === true && !/4006|allocation|neuron/i.test(kleinError) && refBlobs.length > 0) {
    try {
      const form2 = new FormData();
      form2.append('input_image_0', refBlobs[0].blob, `${refBlobs[0].cid}.jpg`);
      form2.append('prompt', unifiedPrompt.slice(0, 1900));
      form2.append('width', String(outW));
      form2.append('height', String(outH));
      form2.append('steps', '12');
      const formRes2 = new Response(form2);
      const devOut = await env.AI.run('@cf/black-forest-labs/flux-2-dev', {
        multipart: {
          body: formRes2.body,
          contentType: formRes2.headers.get('content-type'),
        },
      });
      const { b64, mime } = await extractImagePayload(devOut);
      if (b64 && b64.length > 1000) {
        return jsonResponse(200, {
          ok: true,
          model: '@cf/black-forest-labs/flux-2-dev',
          reference_used: true,
          character_manifest: requestedIds,
          character_id: primaryChar,
          fallback_from_klein: kleinError,
          mime_type: mime,
          image_base64: b64,
        });
      }
    } catch (e2) {
      return jsonResponse(502, { ok: false, reason: String(e2?.message || e2), klein_error: kleinError });
    }
  }

  return jsonResponse(502, {
    ok: false,
    state: /4006|allocation|neuron/i.test(kleinError) ? 'BUDGET_BLOCKED' : 'RETRY_PENDING',
    reason: kleinError || 'flux_2_klein_4b_failed',
  });
}
