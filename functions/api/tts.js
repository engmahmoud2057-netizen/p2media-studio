/**
 * P2Media V5 — Canonical Gemini 3.8 Flash TTS Bridge (POST /api/tts)
 * Strictly locks all 4 @ZozoAndCrew character voices to gemini-3.8-flash-tts:
 *   - zozo   (زوزو) -> Aoede
 *   - sambo  (سمبو) -> Puck
 *   - bondoq (بندق) -> Charon
 *   - tota   (توتة) -> Leda
 */
import { isAuthorizedBridgeRequest } from '../_lib/auth.js';

const CANONICAL_VOICES = {
  zozo: 'Aoede',
  'زوزو': 'Aoede',
  sambo: 'Puck',
  'سمبو': 'Puck',
  bondoq: 'Charon',
  'بندق': 'Charon',
  tota: 'Leda',
  'توتة': 'Leda',
};

const LOCKED_MODEL = 'gemini-3.8-flash-tts';

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!isAuthorizedBridgeRequest(request, env)) {
    return Response.json({ status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' }, { status: 401 });
  }
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return Response.json({ status: 'UNAVAILABLE', error: 'GEMINI_API_KEY not configured' }, { status: 503 });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return Response.json({ status: 'FAILURE', error: 'Invalid JSON body' }, { status: 400 });
  }

  const charKey = String(body.character_id || body.character_ar || 'zozo').trim().toLowerCase();
  const lockedVoice = CANONICAL_VOICES[charKey] || CANONICAL_VOICES[String(body.character_ar || '').trim()] || 'Aoede';
  const text = String(body.text || '').trim();
  const style = String(
    body.style || 'theatrical Cairo Egyptian sitcom voice acting, lively natural expressive comedic delivery',
  ).trim();

  if (!text) {
    return Response.json({ status: 'FAILURE', error: 'Missing text' }, { status: 400 });
  }

  // 1) Primary: Modern /v1beta/interactions on LOCKED gemini-3.8-flash-tts
  try {
    const intResp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify({
        model: LOCKED_MODEL,
        input: [
          {
            type: 'user_input',
            content: [
              {
                type: 'text',
                text,
                annotations: [{ type: 'speech_metadata', style }],
              },
            ],
          },
        ],
        response_format: { type: 'audio', mime_type: 'audio/wav', sample_rate: 24000 },
        generation_config: { speech_config: [{ voice: lockedVoice }] },
      }),
    });
    if (intResp.ok) {
      const d = await intResp.json();
      let audioB64 = '';
      let mime = 'audio/wav';
      for (const st of d.steps || []) {
        if (st.type === 'model_output') {
          for (const blk of st.content || []) {
            if (blk.type === 'audio' && blk.data) {
              audioB64 = blk.data;
              mime = blk.mime_type || 'audio/wav';
              break;
            }
          }
        }
        if (audioB64) break;
      }
      if (!audioB64) {
        for (const o of d.outputs || []) {
          if (o.type === 'audio' && o.data) {
            audioB64 = o.data;
            mime = o.mime_type || 'audio/wav';
            break;
          }
        }
      }
      if (audioB64) {
        return Response.json({
          status: 'SUCCESS',
          model: LOCKED_MODEL,
          voice_name: lockedVoice,
          mime_type: mime,
          audio_base64: audioB64,
        });
      }
    }
  } catch {
    // Fall through to :generateContent on the EXACT SAME locked model (gemini-3.8-flash-tts)
  }

  // 2) Transport fallback on the EXACT SAME locked model (gemini-3.8-flash-tts)
  const gcResp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${LOCKED_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: lockedVoice } } },
        },
      }),
    },
  );
  if (!gcResp.ok) {
    const errText = await gcResp.text();
    return Response.json(
      {
        status: gcResp.status === 429 ? 'BUDGET_BLOCKED' : 'UNAVAILABLE',
        model: LOCKED_MODEL,
        voice_name: lockedVoice,
        http_status: gcResp.status,
        error: errText.slice(0, 300),
      },
      { status: gcResp.status === 429 ? 429 : 502 },
    );
  }
  const gcData = await gcResp.json();
  const part = ((gcData.candidates || [])[0]?.content?.parts || []).find((p) => p?.inlineData?.data);
  if (!part) {
    return Response.json({ status: 'FAILURE', error: 'No audio returned by gemini-3.8-flash-tts' }, { status: 502 });
  }
  return Response.json({
    status: 'SUCCESS',
    model: LOCKED_MODEL,
    voice_name: lockedVoice,
    mime_type: part.inlineData.mimeType || 'audio/L16;rate=24000',
    audio_base64: part.inlineData.data,
  });
}
