import {outbound as fetch} from '../_studio-transport.js';
import { APPROVED_GEMINI_CASCADE, isApprovedProductionCognitiveModel, isCognitivePolicyEnforced } from '../_omega-cognitive-policy.js';
import { inferenceDeadline, inferenceSignal } from '../_omega-inference-window.js';
import { clearProviderCooldown, getProviderHealth, markProviderCooldown } from '../_omega-dual-intelligence.js';
import { callEmergencyPaidSandBase, isEmergencyPaidEnabled } from '../_omega-paid-emergency.js';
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
      forge_tool_suggestion_ar: String(verdict.forge_tool_suggestion_ar || '').trim().slice(0, 420),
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

export async function runWorkersAiVisionFallback(env, { prompt, imageBase64, mimeType = 'image/jpeg', isArtDirectorReview, channelId, episodeId, fallbackReason, errorOut = null, onVerdict = null }) {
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
    if (typeof onVerdict === 'function') {
      await onVerdict(verdict).catch(() => null);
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

function validateFinalAvQaVerdict(verdict) {
  return Boolean(
    verdict && typeof verdict === 'object'
    && typeof verdict.score === 'number' && verdict.score >= 0 && verdict.score <= 100
    && typeof verdict.lip_sync_ok === 'boolean'
    && typeof verdict.pronunciation_ok === 'boolean'
    && typeof verdict.captions_ok === 'boolean'
    && Array.isArray(verdict.issues_ar)
  );
}

async function handleFinalAvQaFallback(env, body) {
  const imageBase64 = String(body.contact_sheet_base64 || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
  const mimeType = String(body.mime_type || 'image/jpeg').trim();
  const audioBase64 = String(body.audio_wav_base64 || '').replace(/\s+/g, '');
  const audioMime = body.audio_mime_type === 'audio/mp3' ? 'audio/mp3' : 'audio/wav';
  // Long videos: only reviewers that can hear the complete narration may return a verdict (DeepSeek routes are image-only).
  const requiresAudio = body.requires_audio === true;
  const qaPrompt = String(body.qa_prompt || '').trim();
  const channelId = String(body.channel_id || 'tamanina_space').trim();
  const episodeId = String(body.episode_id || 'UNKNOWN').trim();
  if (!imageBase64 || imageBase64.length < 500 || !qaPrompt) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Missing contact_sheet_base64 or qa_prompt' });
  }
  if (requiresAudio && !audioBase64) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Complete audio track required for this video' });
  }

  const geminiKeys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
    String(env?.GEMINI_API_KEY || '').trim(),
  ].filter(Boolean))];
  const attempts = [];

  // Tier 1: Direct Google AI Studio Free ($0.00) — Gen-4 Hydrogen first, then 3.8/3.7/3.6 Flash
  const gemModels = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'];
  for (const gKey of geminiKeys) {
    const parts = [
      { inlineData: { mimeType, data: imageBase64 } },
      ...(audioBase64 ? [{ inlineData: { mimeType: audioMime, data: audioBase64 } }] : []),
      { text: qaPrompt },
    ];
    for (const model of gemModels) {
      try {
        const resp = await globalThis.fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gKey },
            signal: AbortSignal.timeout(45000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: { temperature: 0.15, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
            }),
          },
        );
        if (!resp.ok) {
          attempts.push({ provider: 'google_gemini_bridge', model, status: resp.status });
          continue;
        }
        const data = await resp.json().catch(() => null);
        const respId = String(data?.responseId || resp.headers?.get?.('x-request-id') || '').trim();
        const finish = data?.candidates?.[0]?.finishReason;
        const modelVer = data?.modelVersion;
        if (modelVer !== model || finish !== 'STOP' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(respId)) {
          attempts.push({ provider: 'google_gemini_bridge', model, status: 'RECEIPT_UNVERIFIED' });
          continue;
        }
        const rawText = (data?.candidates?.[0]?.content?.parts || [])
          .filter((p) => !p?.thought && p?.text)
          .map((p) => String(p.text))
          .join('');
        const verdict = parseVisionVerdictPayload(rawText);
        if (!validateFinalAvQaVerdict(verdict)) {
          attempts.push({ provider: 'google_gemini_bridge', model, status: 'INVALID_VERDICT_JSON' });
          continue;
        }
        return jsonResponse(200, {
          status: 'SUCCESS',
          mode: 'final_av_qa_fallback',
          provider: 'google_gemini_bridge',
          model,
          response_id: respId,
          verdict,
          usage: data?.usageMetadata || null,
          attempts,
        });
      } catch (err) {
        attempts.push({ provider: 'google_gemini_bridge', model, status: String(err?.name || 'ERR') });
      }
    }
  }

  // Tier 2A: SandBase Free ($0.00) deepseek/deepseek-v4.1-flash:free (image + audio telemetry prompt)
  const sbKey = String(env?.SANDBASE_API_KEY || '').trim();
  if (sbKey && !requiresAudio) {
    try {
      const sbResp = await globalThis.fetch('https://api.sandbase.ai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sbKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: AbortSignal.timeout(45000),
        body: JSON.stringify({
          model: 'deepseek/deepseek-v4.1-flash:free',
          max_tokens: 1400,
          temperature: 0.15,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: qaPrompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
            ],
          }],
        }),
      });
      if (sbResp.ok) {
        const sbData = await sbResp.json().catch(() => null);
        const respId = String(sbData?.id || sbResp.headers?.get?.('x-request-id') || '').trim();
        const rawText = String(sbData?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        const verdict = parseVisionVerdictPayload(rawText);
        if (/^[A-Za-z0-9_.:-]{1,128}$/.test(respId) && validateFinalAvQaVerdict(verdict)) {
          return jsonResponse(200, {
            status: 'SUCCESS',
            mode: 'final_av_qa_fallback',
            provider: 'sandbase_deepseek_free_bridge',
            model: 'deepseek/deepseek-v4.1-flash:free',
            response_id: respId,
            verdict,
            usage: sbData?.usage || null,
            attempts,
          });
        }
        attempts.push({ provider: 'sandbase_deepseek_free_bridge', model: 'deepseek/deepseek-v4.1-flash:free', status: 'INVALID_VERDICT' });
      } else {
        attempts.push({ provider: 'sandbase_deepseek_free_bridge', model: 'deepseek/deepseek-v4.1-flash:free', status: sbResp.status });
      }
    } catch (err) {
      attempts.push({ provider: 'sandbase_deepseek_free_bridge', model: 'deepseek/deepseek-v4.1-flash:free', status: String(err?.name || 'ERR') });
    }
  }

  // Tier 2B: SandBase Paid Emergency (Founder daily D1 cap) — google/gemini-3.8-flash (image + WAV audio!) then deepseek/deepseek-v4.1-flash
  if (env?.DB && isEmergencyPaidEnabled(env, { capability: 'studio_final_av_qa', channelId })) {
    const paidPlans = [
      ...(audioBase64 ? [{
        model: 'google/gemini-3.8-flash',
        content: [
          { type: 'text', text: qaPrompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
          { type: 'input_audio', input_audio: { data: audioBase64, format: audioMime.split('/')[1] } },
        ],
      }] : []),
      ...(!requiresAudio ? [{
        model: 'deepseek/deepseek-v4.1-flash',
        content: [
          { type: 'text', text: qaPrompt },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
        ],
      }] : []),
    ];
    for (const plan of paidPlans) {
      const emg = await callEmergencyPaidSandBase(env.DB, env, {
        prompt: qaPrompt,
        multimodalContent: plan.content,
        modelOverride: plan.model,
        channelId,
        employeeId: 'AGT-11',
        capability: 'studio_final_av_qa',
        correlationId: `QA-${episodeId}-${Date.now()}`,
        idempotencyKey: `emg-avqa:${episodeId}:${plan.model}:${crypto.randomUUID().slice(0, 8)}`,
        maxTokens: 1600,
        temperature: 0.15,
        jsonMode: false,
      }).catch(() => null);
      if (emg?.ok && emg.text) {
        const respId = String(emg.provider_response?.response_id || '').trim();
        const verdict = parseVisionVerdictPayload(emg.text);
        if (/^[A-Za-z0-9_.:-]{1,128}$/.test(respId) && validateFinalAvQaVerdict(verdict)) {
          return jsonResponse(200, {
            status: 'SUCCESS',
            mode: 'final_av_qa_fallback',
            provider: 'sandbase_emergency_bridge',
            model: plan.model,
            response_id: respId,
            verdict,
            usage: emg.provider_response?.usage || null,
            cost_usd: emg.cost_usd,
            attempts,
          });
        }
        attempts.push({ provider: 'sandbase_emergency_bridge', model: plan.model, status: 'INVALID_VERDICT' });
      } else {
        attempts.push({ provider: 'sandbase_emergency_bridge', model: plan.model, status: emg?.error_code || 'FAILED' });
      }
    }
  }

  return jsonResponse(502, {
    status: 'UNAVAILABLE',
    mode: 'final_av_qa_fallback',
    passed: false,
    attempts,
    error: 'All Gemini and SandBase audiovisual QA bridge fallbacks unavailable',
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' });
  }
  const geminiKeys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
    String(env?.GEMINI_API_KEY || '').trim(),
  ].filter(Boolean))];
  const apiKey = geminiKeys[0] || '';
  const hasWorkersAi = Boolean(env?.AI && typeof env.AI.run === 'function');
  const hasSandBase = Boolean(String(env?.SANDBASE_API_KEY || '').trim());
  if (!geminiKeys.length && !hasWorkersAi && !hasSandBase) {
    return jsonResponse(503, { status: 'UNAVAILABLE', passed: false, reason: 'GEMINI_API_KEY not configured on Cloudflare Pages' });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { status: 'FAILURE', error: 'Invalid JSON body' });
  }
  const reviewMode = String(body.mode || 'zozo_character_qa').trim().toLowerCase();
  if (reviewMode === 'final_av_qa_fallback') {
    return handleFinalAvQaFallback(env, body);
  }
  const imageBase64 = String(body.contact_sheet_base64 || '').trim();
  const mimeType = String(body.mime_type || 'image/jpeg').trim();
  const episodeId = String(body.episode_id || 'UNKNOWN');
  const channelId = String(body.channel_id || 'zozo_crew').trim();
  const expectedCast = Array.isArray(body.expected_cast) ? body.expected_cast : [];
  if (!imageBase64 || imageBase64.length < 1000) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Missing contact_sheet_base64' });
  }

  const isArtDirectorReview = reviewMode === 'modern_graphic_art_review';
  const prompt = isArtDirectorReview
    ? [
        `You are AGT-05 Yara (يارا), Senior Modern Graphic Designer, Motion Art Director & Viral YouTube Shorts CTR Expert for channel "${channelId}" (episode ${episodeId}).`,
        `Episode title: ${String(body.title_ar || '')} | Format: ${String(body.format || 'short')} | Current graphic_style: ${String(body.graphic_style || 'editorial_luxury')} | Current thumbnail_style: ${String(body.thumbnail_style || 'curiosity_spotlight')} | Current font_family: ${String(body.font_family || 'Cairo')} | Current thumbnail_text_hex: ${String(body.thumbnail_text_hex || '')} | Current thumbnail_text_position: ${String(body.thumbnail_text_position || 'auto')}.`,
        'Inspect this 2x2 Contact Sheet (Panels 1-3 = rendered video scenes; Panel 4 = 9:16 Shorts or 16:9 Long-Form Viral Thumbnail) with ruthless agency-grade Art Director eyes.',
        'Evaluate on 6 strict criteria (0-100 total score):',
        '1. 0.3-Second Viral Thumb-Stop Power: Would a scrolling Egyptian/Arab viewer STOP their thumb immediately?',
        '2. 2026 Modern Graphic & Editorial Polish: Does it look like a top-tier modern channel (e.g. Thmanyah/Vox luxury editorial/bento/kinetic), NOT a flat generic HTML box?',
        '3. Arabic Typography & Shaping: Are ALL Arabic letters properly connected (zero broken/disconnected letters, zero garbled diacritics), high-contrast, with a strong focal keyword pop?',
        '4. Safe Zone Framing: On Shorts (9:16), is ALL text clear of the bottom 300px title/channel overlay and right-edge action buttons? On Long-Form (16:9), is text balanced cleanly without crowding the center?',
        '5. Scene Visual Variety & Depth: Do scenes have distinct visual mood/lighting depth rather than feeling repetitive?',
        '6. Viral Thumbnail Magnetism: Is Panel 4 ultra-punchy (short 3-6 word curiosity hook, high contrast, varied bold text color & placement, zero clutter)?',
        'If art_score < 85 OR any panel looks like a blank/empty solid-color or flat-gradient slide, primitive wireframe SVG (bare shapes with no lighting/depth), low-contrast font color, or a cover whose opaque gradient accidentally buried its background photo, set needs_art_upgrade: true and propose exact concrete fixes in art_upgrade_overrides (including `thumbnail_text_hex`, `text_hex`, `thumbnail_text_position`, `thumbnail_text_align`, `font_family`, or upgraded rich inline SVG art in `custom_svg_art` / `custom_thumbnail_html` using `{{BG_IMAGE}}` — ZERO <script>, ZERO external URLs!).',
        'If you discover a recurring systemic design gap needing a new autonomous tool, describe it briefly in `forge_tool_suggestion_ar` (else leave empty string).',
        'Allowed graphic_style values: "editorial_luxury", "modern_bento_glass", "kinetic_spotlight", "split_cinematic", "centered_card".',
        'Allowed thumbnail_style values: "modern_minimal_clean", "asymmetric_editorial", "bold_contrast_card", "cinematic_minimal_glow", "editorial_poster", "split_contrast_badge", "curiosity_spotlight".',
        'Return ONLY valid JSON:',
        '{"art_score": 0..100, "passed": boolean, "needs_art_upgrade": boolean, "severity": "none"|"minor"|"critical", "critique_ar": "نقد بصري احترافي موجز بالعربية المصرية", "viral_ctr_verdict_ar": "تقييم قابلية الانتشار وجذب العين", "forge_tool_suggestion_ar": "", "panel_issues": [{"panel": 1..4, "issue": string, "owner": "AGT-05"|"AGT-15"|"AGT-04"}], "art_upgrade_overrides": {"graphic_style": "...", "thumbnail_style": "...", "accent_hex": "#RRGGBB", "bg_hex": "#RRGGBB", "text_hex": "#RRGGBB", "thumbnail_text_hex": "#RRGGBB", "thumbnail_text_position": "top|center|bottom", "thumbnail_text_align": "right|center|left", "font_family": "Cairo|Tajawal|Alexandria|El Messiri|Changa|Readex Pro|Almarai|Marhey|Lalezar|Amiri", "headline_size_px": 54..82, "thumbnail_hook_ar": "عنوان فيرال قصير 2-4 كلمات", "highlight_keywords_ar": ["كلمة1"], "custom_svg_art": "", "custom_thumbnail_html": ""}}',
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
    // Put fast multimodal Flash cascade BEFORE slower gemini-4-hydrogen so Yara's 2x2 review responds reliably under Worker budgets!
    const rawVisionModels = [
      env.GEMINI_VISION_MODEL,
      ...APPROVED_GEMINI_CASCADE,
      'gemini-4-hydrogen',
    ].filter(Boolean);
    const visionModels = [...new Set(
      isCognitivePolicyEnforced(env)
        ? rawVisionModels.filter((m) => m === 'gemini-4-hydrogen' || isApprovedProductionCognitiveModel(m))
        : rawVisionModels
    )];
    if (!visionModels.length) visionModels.push(...APPROVED_GEMINI_CASCADE, 'gemini-4-hydrogen');
    const recordYaraForgeGapIfProposed = async (verdict) => {
      const suggestion = String(verdict?.forge_tool_suggestion_ar || '').trim();
      if (!isArtDirectorReview || !env?.DB || suggestion.length < 18) return;
      const cleanEp = String(episodeId || 'EP').replace(/[^A-Za-z0-9]/g, '').slice(-12).toUpperCase() || 'UNKNOWN';
      const gapId = `FRG-ART-${cleanEp}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT OR IGNORE INTO omega_forge_radar_signals
           (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
         VALUES (?, 'tool_gap', ?, 'agt05_yara_art_review', 'cinema_design_tool_gap', 'OBSERVED', ?, ?, ?)`
      ).bind(
        gapId,
        channelId,
        Math.max(10, 100 - Number(verdict?.art_score || 75)),
        JSON.stringify({
          proposer_agent_id: 'AGT-05',
          lab: 'cinema',
          episode_id: episodeId,
          art_score: verdict?.art_score ?? null,
          critique_ar: String(verdict?.critique_ar || '').slice(0, 260),
          forge_tool_suggestion_ar: suggestion.slice(0, 420),
          panel_issues: Array.isArray(verdict?.panel_issues) ? verdict.panel_issues.slice(0, 4) : [],
        }),
        nowIso,
      ).run().catch(() => null);
    };

    let lastStatus = 502;
    let lastErr = '';
    const overallDeadlineMs = Date.now() + 42000;
    const geminiDeadlineMs = overallDeadlineMs - 12000; // Always reserve 12s for SandBase + Workers AI fallbacks!
    const visionHealth = env?.DB ? await getProviderHealth(env.DB, 'gemini_vision_qa').catch(() => ({ cooldown_active: false })) : { cooldown_active: false };
    const skipGeminiVision = !geminiKeys.length || Boolean(visionHealth?.cooldown_active);
    if (skipGeminiVision && hasWorkersAi) {
      const fbResp = await runWorkersAiVisionFallback(env, {
        prompt, imageBase64, mimeType, isArtDirectorReview, channelId, episodeId,
        fallbackReason: !geminiKeys.length ? 'GEMINI_API_KEY_MISSING' : (visionHealth.last_error_code || 'GEMINI_VISION_COOLDOWN_ACTIVE'),
        onVerdict: recordYaraForgeGapIfProposed,
      });
      if (fbResp) return fbResp;
    }
    geminiLoop:
    for (const activeKey of (skipGeminiVision ? [] : geminiKeys)) {
      let keyTransientErrors = 0;
      for (const model of visionModels) {
        const remGeminiMs = geminiDeadlineMs - Date.now();
        if (remGeminiMs < 2500) break geminiLoop;
        try {
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': activeKey },
              signal: AbortSignal.timeout(Math.min(9500, remGeminiMs)),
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
                  temperature: 0.15,
                  thinkingConfig: { thinkingLevel: 'low' },
                },
              }),
            },
          );
          if (resp.status === 429 || resp.status === 403) {
            lastStatus = resp.status;
            lastErr = (await resp.text().catch(() => '')).slice(0, 300);
            // Quota/auth exhausted for this key -> immediately roll over to the next Gemini key (zero wasted calls!)
            break;
          }
          if (!resp.ok) {
            lastStatus = resp.status;
            lastErr = (await resp.text().catch(() => '')).slice(0, 300);
            if (resp.status >= 500) {
              keyTransientErrors += 1;
              if (keyTransientErrors >= 2 && geminiKeys.length > 1) break;
            }
            continue;
          }
          const data = await resp.json().catch(() => null);
          const raw = (data?.candidates?.[0]?.content?.parts || [])
            .filter((p) => !p?.thought && p?.text)
            .map((p) => String(p.text))
            .join('') || '{}';
          const verdict = parseVisionVerdictPayload(raw);
          if (!validateVisionVerdict(verdict, isArtDirectorReview)) {
            lastErr = `MODEL_QA_VERDICT_UNVERIFIED:${model}`;
            continue;
          }
          if (env?.DB) await clearProviderCooldown(env.DB, 'gemini_vision_qa').catch(() => {});
          await recordYaraForgeGapIfProposed(verdict);
          return buildVisionSuccessResponse(verdict, {
            isArtDirectorReview,
            model,
            provider: 'google_gemini_vision',
            channelId,
            episodeId,
            fallbackUsed: false,
          });
        } catch (attemptErr) {
          // Catch per-model timeout / AbortError inside the loop so we NEVER crash straight to HTTP 500!
          lastStatus = 504;
          lastErr = String(attemptErr?.message || attemptErr || 'VISION_ATTEMPT_TIMEOUT').slice(0, 260);
          keyTransientErrors += 1;
          if (keyTransientErrors >= 2 && geminiKeys.length > 1) break;
          continue;
        }
      }
    }
    if (!skipGeminiVision && (lastStatus === 429 || lastStatus === 503) && env?.DB) {
      await markProviderCooldown(env.DB, 'gemini_vision_qa', {
        errorCode: `GEMINI_VISION_HTTP_${lastStatus}`,
        reason: lastErr || `Gemini Vision HTTP ${lastStatus}`,
        cooldownSeconds: lastStatus === 429 ? 600 : 180,
      }).catch(() => {});
    }
    // Tier 2: Only call SandBase Vision when an explicit multimodal vision model is configured (never waste 12s sending images to text-only DeepSeek!)
    const sandbaseVisionModel = String(env?.SANDBASE_VISION_MODEL || '').trim();
    const remSandBaseMs = overallDeadlineMs - Date.now() - 5000;
    if (hasSandBase && sandbaseVisionModel && remSandBaseMs >= 3000) {
      try {
        const sbResp = await globalThis.fetch('https://api.sandbase.ai/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${String(env.SANDBASE_API_KEY).trim()}`, 'Content-Type': 'application/json', Accept: 'application/json' },
          signal: AbortSignal.timeout(Math.min(8000, remSandBaseMs)),
          body: JSON.stringify({
            model: sandbaseVisionModel,
            max_tokens: 1200,
            temperature: 0.15,
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
              ],
            }],
          }),
        });
        if (sbResp?.ok) {
          const sbData = await sbResp.json().catch(() => null);
          const sbRaw = String(sbData?.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          const sbVerdict = parseVisionVerdictPayload(sbRaw);
          if (validateVisionVerdict(sbVerdict, isArtDirectorReview)) {
            await recordYaraForgeGapIfProposed(sbVerdict);
            return buildVisionSuccessResponse(sbVerdict, {
              isArtDirectorReview,
              model: sandbaseVisionModel,
              provider: 'sandbase_free_vision',
              channelId,
              episodeId,
              fallbackUsed: true,
              fallbackReason: `GEMINI_VISION_HTTP_${lastStatus}`,
            });
          }
        }
      } catch { /* fall through cleanly to Workers AI Vision */ }
    }
    const fallbackError = { reason: null };
    if (hasWorkersAi) {
      const fbResp = await runWorkersAiVisionFallback(env, {
        prompt, imageBase64, mimeType, isArtDirectorReview, channelId, episodeId,
        fallbackReason: `GEMINI_VISION_HTTP_${lastStatus}`,
        errorOut: fallbackError,
        onVerdict: recordYaraForgeGapIfProposed,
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
