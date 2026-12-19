import {outbound as fetch} from '../_studio-transport.js';
import { APPROVED_GEMINI_CASCADE, isApprovedProductionCognitiveModel, isCognitivePolicyEnforced } from '../_omega-cognitive-policy.js';
import { inferenceDeadline, inferenceSignal } from '../_omega-inference-window.js';
import { clearProviderCooldown, getProviderHealth, markProviderCooldown } from '../_omega-dual-intelligence.js';
/**
 * P2Media V5 — AGT-11 Layla Independent Vision QA Endpoint (POST /api/vision-qa)
 * Reserves production GEMINI_API_KEY exclusively for Vision / multimodal inspection ($0.00),
 * with automatic $0.00 fallback to Cloudflare Workers AI Vision (`@cf/meta/llama-3.2-11b-vision-instruct`)
 * on Gemini 429/503 or active Vision cooldown.
 */
import { extractJsonSafe, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';

const WORKERS_AI_VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';

export function stripMarkdownCodeFences(rawText) {
  if (typeof rawText !== 'string') return '';
  let text = rawText.trim();
  const fenced = text.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced && fenced[1]) text = fenced[1].trim();
  return text.replace(/^```(?:json|JSON)?\s*/i, '').replace(/\s*```$/i, '').trim();
}

export function validateVisionVerdict(verdictOrRaw, isArtDirectorReview) {
  let verdict = verdictOrRaw;
  if (typeof verdictOrRaw === 'string') {
    const cleaned = stripMarkdownCodeFences(verdictOrRaw);
    try {
      verdict = JSON.parse(cleaned);
    } catch {
      verdict = extractJsonSafe(cleaned);
    }
  }
  if (!verdict || typeof verdict !== 'object') return false;
  if (!Array.isArray(verdict.panel_issues) || !['none', 'minor', 'critical'].includes(verdict.severity)) return false;
  if (isArtDirectorReview) {
    return typeof verdict.art_score === 'number' && verdict.art_score >= 0 && verdict.art_score <= 100
      && typeof verdict.needs_art_upgrade === 'boolean';
  }
  return typeof verdict.passed === 'boolean';
}

function parseVisionVerdictPayload(rawText) {
  const cleaned = stripMarkdownCodeFences(rawText);
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    return extractJsonSafe(cleaned);
  }
}

function buildVisionSuccessResponse(verdict, { isArtDirectorReview, model, provider, channelId, episodeId, fallbackUsed = false, fallbackReason = null }) {
  if (isArtDirectorReview) {
    const score = verdict.art_score;
    const severity = verdict.severity;
    const needsUpgrade = Boolean(verdict.needs_art_upgrade) || score < 85 || severity === 'critical' || verdict.panel_issues.length > 0;
    return jsonResponse(200, {
      status: 'SUCCESS',
      mode: 'modern_graphic_art_review',
      agent: 'AGT-05 يارا (Senior Modern Graphic & Viral Art Director)',
      provider,
      model,
      fallback_used: fallbackUsed,
      ...(fallbackReason ? { fallback_reason: fallbackReason } : {}),
      channel_id: channelId,
      episode_id: episodeId,
      art_score: score,
      passed: !needsUpgrade,
      needs_art_upgrade: needsUpgrade,
      severity,
      critique_ar: String(verdict.critique_ar || verdict.summary || ''),
      viral_ctr_verdict_ar: String(verdict.viral_ctr_verdict_ar || ''),
      panel_issues: Array.isArray(verdict.panel_issues) ? verdict.panel_issues : [],
      art_upgrade_overrides: (verdict.art_upgrade_overrides && typeof verdict.art_upgrade_overrides === 'object') ? verdict.art_upgrade_overrides : {},
    });
  }
  return jsonResponse(200, {
    status: 'SUCCESS',
    agent: provider === 'workers_ai_vision' ? 'AGT-11 ليلى (Workers AI Vision QA Fallback)' : 'AGT-11 ليلى (Gemini Vision QA)',
    provider,
    model,
    fallback_used: fallbackUsed,
    ...(fallbackReason ? { fallback_reason: fallbackReason } : {}),
    episode_id: episodeId,
    passed: verdict.passed === true && verdict.severity !== 'critical' && verdict.panel_issues.length === 0,
    severity: verdict.severity || 'unknown',
    panel_issues: Array.isArray(verdict.panel_issues) ? verdict.panel_issues : [],
    summary: verdict.summary || '',
  });
}

export async function runWorkersAiVisionFallback(env, { prompt, imageBase64, mimeType = 'image/jpeg', isArtDirectorReview, channelId, episodeId, fallbackReason, errorOut = null }) {
  if (!env?.AI || typeof env.AI.run !== 'function') {
    const msg = 'WORKERS_AI_BINDING_MISSING';
    if (errorOut && typeof errorOut === 'object') errorOut.reason = msg;
    console.error('[vision-qa] Workers AI fallback unavailable:', msg);
    return null;
  }
  try {
    const cleanedBase64 = String(imageBase64 || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
    if (!cleanedBase64) {
      const msg = 'WORKERS_AI_EMPTY_IMAGE_BASE64';
      if (errorOut && typeof errorOut === 'object') errorOut.reason = msg;
      console.error('[vision-qa] Workers AI fallback image invalid:', msg);
      return null;
    }
    const rawBytes = Uint8Array.from(atob(cleanedBase64), (c) => c.charCodeAt(0));
    if (rawBytes.length < 32) {
      const msg = `WORKERS_AI_IMAGE_TOO_SMALL:${rawBytes.length}`;
      if (errorOut && typeof errorOut === 'object') errorOut.reason = msg;
      console.error('[vision-qa] Workers AI fallback image invalid:', msg);
      return null;
    }
    const promptWithFormat = `${prompt}\nReturn ONLY strict valid JSON matching the exact schema above (no markdown code fences).`;
    let aiOut;
    try {
      aiOut = await env.AI.run(WORKERS_AI_VISION_MODEL, {
        prompt: promptWithFormat,
        image: [...rawBytes],
        max_tokens: 1024,
        temperature: 0.1,
      });
    } catch (primaryErr) {
      console.error('[vision-qa] Workers AI primary image-bytes payload failed, trying data-URI messages payload:', String(primaryErr?.message || primaryErr).slice(0, 260));
      aiOut = await env.AI.run(WORKERS_AI_VISION_MODEL, {
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: promptWithFormat },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${cleanedBase64}` } },
            ],
          },
        ],
        max_tokens: 1024,
        temperature: 0.1,
      });
    }
    const rawText = typeof aiOut === 'string'
      ? aiOut
      : String(aiOut?.response || aiOut?.description || aiOut?.text || aiOut?.choices?.[0]?.message?.content || '');
    const verdict = parseVisionVerdictPayload(rawText);
    if (!validateVisionVerdict(verdict, isArtDirectorReview)) {
      const msg = `WORKERS_AI_VERDICT_INVALID:${rawText.slice(0, 180)}`;
      if (errorOut && typeof errorOut === 'object') errorOut.reason = msg;
      console.error('[vision-qa] Workers AI fallback returned invalid verdict:', msg);
      return null;
    }
    return buildVisionSuccessResponse(verdict, {
      isArtDirectorReview,
      model: WORKERS_AI_VISION_MODEL,
      provider: 'workers_ai_vision',
      channelId,
      episodeId,
      fallbackUsed: true,
      fallbackReason,
    });
  } catch (err) {
    const msg = String(err?.message || err || 'WORKERS_AI_UNKNOWN_ERROR').slice(0, 260);
    if (errorOut && typeof errorOut === 'object') errorOut.reason = msg;
    console.error('[vision-qa] Workers AI fallback failed:', {
      episode_id: episodeId,
      channel_id: channelId,
      model: WORKERS_AI_VISION_MODEL,
      error: msg,
    });
    return null;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' });
  }
  const apiKey = (env?.GEMINI_API_KEY || '').trim();
  const hasWorkersAi = Boolean(env?.AI && typeof env.AI.run === 'function');
  if (!apiKey && !hasWorkersAi) {
    return jsonResponse(503, { status: 'UNAVAILABLE', passed: false, reason: 'GEMINI_API_KEY not configured on Cloudflare Pages' });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { status: 'FAILURE', error: 'Invalid JSON body' });
  }
  const imageBase64 = String(body.contact_sheet_base64 || '').trim();
  const mimeType = String(body.mime_type || 'image/jpeg').trim();
  const episodeId = String(body.episode_id || 'UNKNOWN');
  const reviewMode = String(body.mode || 'zozo_character_qa').trim().toLowerCase();
  const channelId = String(body.channel_id || 'zozo_crew').trim();
  const expectedCast = Array.isArray(body.expected_cast) ? body.expected_cast : [];
  if (!imageBase64 || imageBase64.length < 1000) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Missing contact_sheet_base64' });
  }

  const isArtDirectorReview = reviewMode === 'modern_graphic_art_review';
  const prompt = isArtDirectorReview
    ? [
        `You are AGT-05 Yara (يارا), Senior Modern Graphic Designer, Motion Art Director & Viral YouTube Shorts CTR Expert for channel "${channelId}" (episode ${episodeId}).`,
        `Episode title: ${String(body.title_ar || '')} | Current graphic_style: ${String(body.graphic_style || 'editorial_luxury')} | Current thumbnail_style: ${String(body.thumbnail_style || 'curiosity_spotlight')}.`,
        'Inspect this 2x2 Contact Sheet (Panels 1-3 = rendered video scenes; Panel 4 = 9:16 Viral Thumbnail) with ruthless agency-grade Art Director eyes.',
        'Evaluate on 6 strict criteria (0-100 total score):',
        '1. 0.3-Second Viral Thumb-Stop Power: Would a scrolling Egyptian/Arab viewer STOP their thumb immediately?',
        '2. 2026 Modern Graphic & Editorial Polish: Does it look like a top-tier modern channel (e.g. Thmanyah/Vox luxury editorial/bento/kinetic), NOT a flat generic HTML box?',
        '3. Arabic Typography & Shaping: Are ALL Arabic letters properly connected (zero broken/disconnected letters, zero garbled diacritics), high-contrast, with a strong focal keyword pop?',
        '4. YouTube Shorts Safe Zone: Is ALL text clear of the bottom 300px title/channel overlay and right-edge action buttons?',
        '5. Scene Visual Variety & Depth: Do scenes have distinct visual mood/lighting depth rather than feeling repetitive?',
        '6. Viral Thumbnail Magnetism: Is Panel 4 ultra-punchy (short 3-6 word curiosity hook, high contrast, zero clutter)?',
        'If art_score < 85 OR any broken Arabic/Safe-Zone/clutter issue exists, set needs_art_upgrade: true and propose exact concrete fixes in art_upgrade_overrides!',
        'Allowed graphic_style values: "editorial_luxury", "modern_bento_glass", "kinetic_spotlight", "split_cinematic", "centered_card".',
        'Allowed thumbnail_style values: "curiosity_spotlight", "editorial_poster", "split_contrast_badge", "cinematic_minimal_glow".',
        'Return ONLY valid JSON:',
        '{"art_score": 0..100, "passed": boolean, "needs_art_upgrade": boolean, "severity": "none"|"minor"|"critical", "critique_ar": "نقد بصري احترافي موجز بالعربية المصرية", "viral_ctr_verdict_ar": "تقييم قابلية الانتشار وجذب العين", "panel_issues": [{"panel": 1..4, "issue": string, "owner": "AGT-05"|"AGT-15"|"AGT-04"}], "art_upgrade_overrides": {"graphic_style": "...", "thumbnail_style": "...", "accent_hex": "#RRGGBB", "bg_hex": "#RRGGBB", "headline_size_px": 54..82, "thumbnail_hook_ar": "عنوان فيرال قصير 3-6 كلمات", "highlight_keywords_ar": ["كلمة1"]}}',
      ].join('\n')
    : [
        'You are AGT-11 Layla, Independent Visual QA Lead for @ZozoAndCrew (photorealistic real Egyptian cats).',
        `Inspect all panels in this contact sheet for episode ${episodeId}. Expected cast per panel: ${JSON.stringify(expectedCast)}.`,
        'Strictly REJECT (passed: false) if ANY panel exhibits:',
        '1. Floating/misplaced oval mouth dots or warp blobs on neck, nose, cheek, or eye.',
        '2. Distorted/blackened eyes, melted fur, or extra limbs.',
        '3. Cartoon/3D/Pixar look instead of real-life candid photorealistic cat photography.',
        '4. Wrong cat coat color vs expected character (zozo=calico, bondoq=ginger-white, sambo=jet-black, tota=Siamese).',
        '5. Broken/garbled Arabic subtitles or severe overlap.',
        'Return ONLY valid JSON: {"passed": boolean, "severity": "none"|"minor"|"critical", "panel_issues": [{"panel": number, "issue": string, "owner": "AGT-15"|"AGT-05"|"AGT-04"}], "summary": string}.',
      ].join('\n');

  try {
    const rawVisionModels = [
      env.GEMINI_VISION_MODEL,
      ...APPROVED_GEMINI_CASCADE,
    ].filter(Boolean);
    const visionModels = [...new Set(
      isCognitivePolicyEnforced(env)
        ? rawVisionModels.filter((m) => isApprovedProductionCognitiveModel(m))
        : rawVisionModels
    )];
    if (!visionModels.length) visionModels.push(...APPROVED_GEMINI_CASCADE);
    let lastStatus = 502;
    let lastErr = '';
    const deadline = inferenceDeadline();
    const visionHealth = env?.DB ? await getProviderHealth(env.DB, 'gemini_vision_qa').catch(() => ({ cooldown_active: false })) : { cooldown_active: false };
    const skipGeminiVision = !apiKey || Boolean(visionHealth?.cooldown_active);
    if (skipGeminiVision && hasWorkersAi) {
      const fbResp = await runWorkersAiVisionFallback(env, {
        prompt, imageBase64, mimeType, isArtDirectorReview, channelId, episodeId,
        fallbackReason: !apiKey ? 'GEMINI_API_KEY_MISSING' : (visionHealth.last_error_code || 'GEMINI_VISION_COOLDOWN_ACTIVE'),
      });
      if (fbResp) return fbResp;
    }
    for (const model of (skipGeminiVision ? [] : visionModels)) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          signal: inferenceSignal(deadline),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType, data: imageBase64 } },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.1,
              thinkingConfig: { thinkingLevel: 'high' },
            },
          }),
        },
      );
      if (resp.status === 503 || resp.status === 429) {
        lastStatus = resp.status;
        lastErr = (await resp.text().catch(() => '')).slice(0, 300);
        continue;
      }
      if (!resp.ok) {
        const txt = await resp.text();
        return jsonResponse(502, { status: 'UNAVAILABLE', passed: false, model, http_status: resp.status, error: txt.slice(0, 300) });
      }
      const data = await resp.json();
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const verdict = parseVisionVerdictPayload(raw);
      if (!validateVisionVerdict(verdict, isArtDirectorReview)) {
        return jsonResponse(502, { status: 'UNAVAILABLE', passed: false, model, reason: 'MODEL_QA_VERDICT_UNVERIFIED' });
      }
      if (env?.DB) await clearProviderCooldown(env.DB, 'gemini_vision_qa').catch(() => {});
      return buildVisionSuccessResponse(verdict, {
        isArtDirectorReview,
        model,
        provider: 'google_gemini_vision',
        channelId,
        episodeId,
        fallbackUsed: false,
      });
    }
    if (!skipGeminiVision && (lastStatus === 429 || lastStatus === 503) && env?.DB) {
      await markProviderCooldown(env.DB, 'gemini_vision_qa', {
        errorCode: `GEMINI_VISION_HTTP_${lastStatus}`,
        reason: lastErr || `Gemini Vision HTTP ${lastStatus}`,
        cooldownSeconds: lastStatus === 429 ? 600 : 180,
      }).catch(() => {});
    }
    const fallbackError = { reason: null };
    if (hasWorkersAi) {
      const fbResp = await runWorkersAiVisionFallback(env, {
        prompt, imageBase64, mimeType, isArtDirectorReview, channelId, episodeId,
        fallbackReason: `GEMINI_VISION_HTTP_${lastStatus}`,
        errorOut: fallbackError,
      });
      if (fbResp) return fbResp;
    }
    return jsonResponse(502, {
      status: 'UNAVAILABLE',
      passed: false,
      http_status: lastStatus,
      error: lastErr || 'All Gemini vision models busy',
      ...(fallbackError.reason ? { workers_ai_fallback_error: fallbackError.reason } : {}),
    });
  } catch (err) {
    return jsonResponse(500, { status: 'FAILURE', passed: false, error: String(err) });
  }
}
