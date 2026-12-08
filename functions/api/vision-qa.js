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
  const expectedCast = Array.isArray(body.expected_cast) ? body.expected_cast : [];
  if (!imageBase64 || imageBase64.length < 1000) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Missing contact_sheet_base64' });
  }

  const prompt = [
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
    const visionModels = [
      env.GEMINI_VISION_MODEL || 'gemini-4-hydrogen',
      'gemini-3-flash-preview',
      'gemini-3.6-flash',
    ];
    let lastStatus = 502;
    let lastErr = '';
    for (const model of visionModels) {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(22000),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType, data: imageBase64 } },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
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
      const verdict = JSON.parse(raw);
      return jsonResponse(200, {
        status: 'SUCCESS',
        agent: 'AGT-11 ليلى (Gemini Vision QA)',
        model,
        episode_id: episodeId,
        passed: Boolean(verdict.passed) && (!Array.isArray(verdict.panel_issues) || verdict.panel_issues.length === 0),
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
