// P2Media V4 — Provider-Agnostic Dynamic Visual Engine (Cloudflare FLUX.2 Klein 4B Primary — Apache 2.0!)
// - Primary Model: @cf/black-forest-labs/flux-2-klein-4b (fixed 4-step distilled, up to 4 input_image_0..3 character refs!)
// - Transactional Budget Guard: Atomic D1 reservation <= 90% of daily 10,000 free Neurons (9,000 ceiling, 1,000 reserve)
// - Verified Tile Cost: ~109.57 Neurons per 576x1024 scene with 1 reference cat (~82 full scenes/day = 13+ episodes/day at $0!)
// - Zero GrabCut stickers: Generates ONE integrated full-bleed photograph with matching lighting, shadows & canonical DNA!
// - Optional FLUX.2 Dev fallback strictly disabled by default unless explicitly authorized + budget permits.

import { detectReligiousModestyViolation, isAuthorizedRequest, jsonResponse, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../_creator-core.js';
import {
  estimateFluxKleinNeurons,
  reconcileProviderBudget,
  reserveProviderBudget,
} from '../_budget-controller.js';
import { sanitizeAiVisualPromptForChannel } from '../_domain/media/ai-visual-policy.js';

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
  const reqChannelId = String(body.channel_id || '').trim().toLowerCase();
  if (reqChannelId === 'tamanina_space') {
    const modestyCheck = detectReligiousModestyViolation(body, { channelId: 'tamanina_space' });
    if (modestyCheck.blocked) {
      return jsonResponse(403, {
        ok: false,
        status: 'BLOCKED',
        code: 'POLICY_RELIGIOUS_MODESTY_GUARD',
        matched_terms: modestyCheck.matched_terms,
        reason: modestyCheck.reason_ar,
      });
    }
  }
  const rawChar = String(body.character_id || 'zozo').toLowerCase().trim();
  const isScenicOnly = Boolean(body.allow_scenic_only)
    || reqChannelId === 'tamanina_space'
    || ['scenic_backdrop', 'thumbnail_poster'].includes(rawChar);
  const primaryChar = ALLOWED_CHARS.has(rawChar) ? rawChar : 'zozo';

  // Support multi-character scenes (up to 4 canonical references: input_image_0..3!) — skipped for scenic-only channels!
  const requestedIds = isScenicOnly
    ? []
    : (Array.isArray(body.character_ids) && body.character_ids.length
      ? [...new Set(body.character_ids.map((c) => String(c || '').toLowerCase().trim()).filter((c) => ALLOWED_CHARS.has(c)))].slice(0, 4)
      : [primaryChar]);
  if (!isScenicOnly && !requestedIds.length) requestedIds.push(primaryChar);

  const sceneTheme = String(body.scene_theme || '').trim();
  const directorShotStr = typeof body.director_shot === 'string' ? body.director_shot.trim() : '';
  const customPrompt = String(body.scene_image_prompt_en || directorShotStr || '').trim();
  const directorShot = body.director_shot && typeof body.director_shot === 'object' ? body.director_shot : {};
  const isVertical = body.is_vertical !== false;
  const outW = Number(body.width) || (isVertical ? 576 : 1024);
  const outH = Number(body.height) || (isVertical ? 1024 : 576);
  const episodeId = String(body.episode_id || '');
  const sceneIndex = Number.isInteger(body.scene_index) ? body.scene_index : -1;
  const isRetry = Boolean(body.is_retry);

  // Guard: NEVER generate a generic/empty prompt scene that ignores AGT-15's direction!
  const hasDirectorPrompt = customPrompt.length >= 12
    || String(directorShot.location_prompt_en || '').trim().length >= 12
    || String(directorShot.physical_action || '').trim().length >= 8;
  if (!hasDirectorPrompt) {
    return jsonResponse(400, {
      ok: false,
      state: 'MISSING_DIRECTOR_PROMPT',
      reason: 'Every dynamic scene requires an explicit AGT-15 director prompt (location, action, pose, expression, camera angle). Static/generic fallback is forbidden.',
    });
  }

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
  const requireBudgetDb = Boolean(env?.DB || env?.CF_PAGES === '1' || env?.P2MEDIA_RUNTIME_ENV === 'production' || env?.P2MEDIA_RUNTIME_ENV === 'preview');
  const budgetRes = await reserveProviderBudget(env?.DB, {
    provider: 'cloudflare_workers_ai',
    model: '@cf/black-forest-labs/flux-2-klein-4b',
    estimatedNeurons: costEst.estimated_neurons,
    episodeId,
    sceneIndex,
    isRetry,
    requireDb: requireBudgetDb,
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
  const shotDirectives = [
    directorShot.location_prompt_en ? `Location/Setting: ${String(directorShot.location_prompt_en).trim()}` : '',
    directorShot.wardrobe_and_props ? `Wardrobe & Props: ${String(directorShot.wardrobe_and_props).trim()}` : '',
    directorShot.pose ? `Body Pose: ${String(directorShot.pose).trim()}` : '',
    directorShot.physical_action ? `Action/Event: ${String(directorShot.physical_action).trim()}` : '',
    directorShot.expression ? `Facial Expression: ${String(directorShot.expression).trim()}` : '',
    directorShot.gaze_direction ? `Gaze Direction: ${String(directorShot.gaze_direction).trim()}` : '',
    directorShot.camera_angle || directorShot.shot_type
      ? `Camera Angle & Shot Type: ${[directorShot.shot_type, directorShot.camera_angle].filter(Boolean).join(', ')}`
      : '',
    directorShot.lighting_tint ? `Lighting Mood: ${String(directorShot.lighting_tint).trim()}` : '',
  ].filter(Boolean).join(' | ');
  const rawCreativeDirection = [customPrompt, shotDirectives].filter(Boolean).join(' | ')
    || (sceneTheme ? `Cinematic setting matching '${sceneTheme.replace(/_/g, ' ')}'` : 'Expressive cinematic Egyptian story scene');
  const aiVisualPolicy = sanitizeAiVisualPromptForChannel(rawCreativeDirection, {
    channelId: String(body.channel_id || '').trim(),
    allowAiLivingBeings: typeof body.allow_ai_living_beings === 'boolean' ? body.allow_ai_living_beings : null,
    isScenicOnly,
    visualVerdict: typeof body.visual_verdict === 'string' ? body.visual_verdict : null,
  });
  const creativeDirection = aiVisualPolicy.prompt_en;
  if (!creativeDirection) {
    await reconcileProviderBudget(env?.DB, { reservationId: budgetRes.reservation_id, succeeded: false, note: 'no_scene_without_living_being' });
    return jsonResponse(422, { ok: false, state: 'NO_SCENE_WITHOUT_LIVING_BEING', matched_terms: aiVisualPolicy.matched_terms });
  }

  const unifiedPrompt = isScenicOnly
    ? [
        creativeDirection,
        `Photorealistic ultra-clean ${isVertical ? 'vertical 9:16' : 'widescreen 16:9'} cinema photography, rich natural texture, atmospheric lighting, clean negative space for typography.`,
        `NO TEXT, NO LETTERS, NO ARABIC OR ENGLISH WORDS, NO LOGOS, NO WATERMARKS.`,
      ].join(' ')
    : [
        `Raw unedited candid real-life iPhone home photograph (${isVertical ? 'vertical 9:16' : 'widescreen 16:9'}) of the EXACT SAME real domestic house cat shown in input_image_0`,
        `(${charManifestDesc}).`,
        `STRICT 1:1 IDENTITY & NATURAL ANATOMY LOCK: copy the exact face shape, fur patch geometry, nose color/freckles, ear shape, whiskers, and natural eye color directly from input_image_0 (ignore any neighboring cat ears at the edges of the reference crop).`,
        `Natural ordinary real pet posture (sitting, lying, or standing on all four paws like a real house cat — NEVER standing upright like a human, NEVER anthropomorphic eyebrows or human smirk, NEVER holding spoons/food/objects in paws, NEVER wearing clothes/hats/glasses).`,
        `Ordinary realistic Cairo home ambient light, authentic imperfect natural fur texture, zero CGI gloss, zero overly dramatic movie lighting, zero cartoon/3D look.`,
        `Scene setting & natural feline moment (AGT-15 Director): ${creativeDirection}.`,
        `Clear unobstructed natural cat face with both eyes open, relaxed natural closed mouth, clean lower 22% space for Arabic subtitles. NO TEXT, NO LOGOS, NO WATERMARKS, NO EXTRA RANDOM CATS.`,
      ].join(' ');
  const promptTrimmed = unifiedPrompt.slice(0, 1900);
  const promptDigestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(promptTrimmed));
  const promptSha256 = [...new Uint8Array(promptDigestBuf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);

  let kleinError = '';
  try {
    // Official Cloudflare Workers AI @cf/black-forest-labs/flux-2-klein-4b multipart/form-data API
    // NOTE: Distilled fixed 4-step inference — DO NOT pass `steps` parameter!
    const form = new FormData();
    for (let i = 0; i < refBlobs.length; i++) {
      form.append(`input_image_${i}`, refBlobs[i].blob, `${refBlobs[i].cid}.jpg`);
    }
    form.append('prompt', promptTrimmed);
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
        note: `flux-2-klein-4b ${outW}x${outH} refs=${refBlobs.length} sha=${promptSha256}`,
      });
      return jsonResponse(200, {
        ok: true,
        model: '@cf/black-forest-labs/flux-2-klein-4b',
        license: 'Apache-2.0',
        reference_used: refBlobs.length > 0,
        reference_role: 'identity_conditioning_only',
        character_manifest: requestedIds,
        ai_visual_policy: {
          policy: aiVisualPolicy.policy,
          enforced: aiVisualPolicy.enforced,
          reframed: aiVisualPolicy.reframed,
          matched_terms: aiVisualPolicy.matched_terms,
        },
        character_id: primaryChar,
        scene_theme: sceneTheme || 'custom_ai_direction',
        dimensions: { width: outW, height: outH },
        prompt_sha256: promptSha256,
        prompt_sent_preview: promptTrimmed.slice(0, 320),
        director_shot_applied: {
          has_location: Boolean(directorShot.location_prompt_en),
          has_wardrobe_props: Boolean(directorShot.wardrobe_and_props),
          has_pose: Boolean(directorShot.pose),
          has_action: Boolean(directorShot.physical_action),
          has_camera_angle: Boolean(directorShot.camera_angle || directorShot.shot_type),
          has_expression: Boolean(directorShot.expression),
        },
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

  // Optional secondary fallback: FLUX.2 Dev ONLY if explicitly authorized, metered, AND non-4006/429 error
  if (body.allow_flux_2_dev === true && !/4006|\b429\b|rate.?limit|allocation|neuron/i.test(kleinError) && refBlobs.length > 0) {
    const devEst = Math.max(150, Math.ceil((budgetRes.estimated_neurons || 110) * 1.5));
    const devBudget = await reserveProviderBudget(env?.DB, {
      provider: 'cloudflare_workers_ai',
      model: '@cf/black-forest-labs/flux-2-dev',
      estimatedNeurons: devEst,
      episodeId: String(body.episode_id || ''),
      sceneIndex: Number(body.scene_index ?? -1),
      isRetry: true,
    });
    if (!devBudget.ok) {
      return jsonResponse(429, { ok: false, state: 'BUDGET_BLOCKED', reason: devBudget.reason || 'flux_2_dev_budget_blocked', klein_error: kleinError });
    }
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
        await reconcileProviderBudget(env?.DB, {
          reservationId: devBudget.reservation_id,
          actualNeurons: devEst,
          succeeded: true,
          note: 'flux_2_dev_fallback_ok',
        });
        return jsonResponse(200, {
          ok: true,
          model: '@cf/black-forest-labs/flux-2-dev',
          reference_used: true,
          character_manifest: requestedIds,
        ai_visual_policy: {
          policy: aiVisualPolicy.policy,
          enforced: aiVisualPolicy.enforced,
          reframed: aiVisualPolicy.reframed,
          matched_terms: aiVisualPolicy.matched_terms,
        },
          character_id: primaryChar,
          fallback_from_klein: kleinError,
          mime_type: mime,
          image_base64: b64,
        });
      }
      await reconcileProviderBudget(env?.DB, {
        reservationId: devBudget.reservation_id,
        actualNeurons: 0,
        succeeded: false,
        note: 'flux_2_dev_empty_output',
      });
    } catch (e2) {
      await reconcileProviderBudget(env?.DB, {
        reservationId: devBudget.reservation_id,
        actualNeurons: 0,
        succeeded: false,
        note: String(e2?.message || e2).slice(0, 200),
      });
      return jsonResponse(502, { ok: false, reason: String(e2?.message || e2), klein_error: kleinError });
    }
  }

  return jsonResponse(502, {
    ok: false,
    state: /4006|allocation|neuron/i.test(kleinError) ? 'BUDGET_BLOCKED' : 'RETRY_PENDING',
    reason: kleinError || 'flux_2_klein_4b_failed',
  });
}
