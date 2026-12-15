import { APPROVED_GEMINI_CASCADE, isApprovedProductionCognitiveModel, isCognitivePolicyEnforced } from '../_omega-cognitive-policy.js';
import { inferenceDeadline, inferenceSignal } from '../_omega-inference-window.js';
/**
 * P2Media V5 — AGT-11 Layla Independent Vision QA Endpoint (POST /api/vision-qa)
 * Uses existing Cloudflare GEMINI_API_KEY (gemini-3-flash-preview multimodal vision, $0 additional budget)
 * to inspect a rendered episode's 6-frame contact sheet with real visual eyes and REJECT any warped faces,
 * misplaced mouth blobs, cartoon drift, broken Arabic captions, or static reference fallbacks.
 */
import { isAuthorizedRequest, jsonResponse } from '../_creator-core.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' });
  }
  const apiKey = (env?.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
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
    for (const model of visionModels) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
      let verdict;
      try { verdict = JSON.parse(raw); } catch { verdict = null; }
      const invalid = !verdict || typeof verdict !== 'object'
        || !Array.isArray(verdict.panel_issues) || !['none', 'minor', 'critical'].includes(verdict.severity)
        || (isArtDirectorReview
          ? typeof verdict.art_score !== 'number' || verdict.art_score < 0 || verdict.art_score > 100 || typeof verdict.needs_art_upgrade !== 'boolean'
          : typeof verdict.passed !== 'boolean');
      if (invalid) {
        return jsonResponse(502, { status: 'UNAVAILABLE', passed: false, model, reason: 'MODEL_QA_VERDICT_UNVERIFIED' });
      }
      if (isArtDirectorReview) {
        const score = verdict.art_score;
        const severity = verdict.severity;
        const needsUpgrade = Boolean(verdict.needs_art_upgrade) || score < 85 || severity === 'critical' || verdict.panel_issues.length > 0;
        return jsonResponse(200, {
          status: 'SUCCESS',
          mode: 'modern_graphic_art_review',
          agent: 'AGT-05 يارا (Senior Modern Graphic & Viral Art Director)',
          model,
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
        agent: 'AGT-11 ليلى (Gemini Vision QA)',
        model,
        episode_id: episodeId,
        passed: verdict.passed === true && verdict.severity !== 'critical' && verdict.panel_issues.length === 0,
        severity: verdict.severity || 'unknown',
        panel_issues: Array.isArray(verdict.panel_issues) ? verdict.panel_issues : [],
        summary: verdict.summary || '',
      });
    }
    return jsonResponse(502, { status: 'UNAVAILABLE', passed: false, http_status: lastStatus, error: lastErr || 'All Gemini vision models busy' });
  } catch (err) {
    return jsonResponse(500, { status: 'FAILURE', passed: false, error: String(err) });
  }
}
