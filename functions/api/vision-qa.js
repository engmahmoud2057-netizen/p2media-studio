/**
 * P2Media V5 — AGT-11 Layla Independent Vision QA Endpoint (POST /api/vision-qa)
 * Uses existing Cloudflare GEMINI_API_KEY (gemini-3-flash-preview multimodal vision, $0 additional budget)
 * to inspect a rendered episode's 6-frame contact sheet with real visual eyes and REJECT any warped faces,
 * misplaced mouth blobs, cartoon drift, broken Arabic captions, or static reference fallbacks.
 */
import { isAuthorizedBridgeRequest } from '../_lib/auth.js';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!isAuthorizedBridgeRequest(request, env)) {
    return Response.json({ status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' }, { status: 401 });
  }
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return Response.json(
      { status: 'UNAVAILABLE', passed: false, reason: 'GEMINI_API_KEY not configured on Cloudflare Pages' },
      { status: 503 },
    );
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ status: 'FAILURE', error: 'Invalid JSON body' }, { status: 400 });
  }
  const imageBase64 = String(body.contact_sheet_base64 || '').trim();
  const mimeType = String(body.mime_type || 'image/jpeg').trim();
  const episodeId = String(body.episode_id || 'UNKNOWN');
  const expectedCast = Array.isArray(body.expected_cast) ? body.expected_cast : [];
  if (!imageBase64 || imageBase64.length < 1000) {
    return Response.json({ status: 'FAILURE', error: 'Missing contact_sheet_base64' }, { status: 400 });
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
    const model = env.GEMINI_VISION_MODEL || 'gemini-3-flash-preview';
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
    if (!resp.ok) {
      const txt = await resp.text();
      return Response.json({ status: 'UNAVAILABLE', passed: false, http_status: resp.status, error: txt.slice(0, 300) }, { status: 502 });
    }
    const data = await resp.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const verdict = JSON.parse(raw);
    return Response.json({
      status: 'SUCCESS',
      agent: 'AGT-11 ليلى (Gemini Vision QA)',
      model,
      episode_id: episodeId,
      passed: Boolean(verdict.passed) && (!Array.isArray(verdict.panel_issues) || verdict.panel_issues.length === 0),
      severity: verdict.severity || 'unknown',
      panel_issues: Array.isArray(verdict.panel_issues) ? verdict.panel_issues : [],
      summary: verdict.summary || '',
    });
  } catch (err) {
    return Response.json({ status: 'FAILURE', passed: false, error: String(err) }, { status: 500 });
  }
}
