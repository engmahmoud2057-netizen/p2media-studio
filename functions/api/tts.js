import {outbound as fetch} from '../_studio-transport.js';
/**
 * P2Media V5 — Canonical Gemini 3.8 Flash TTS Bridge (POST /api/tts)
 * Strictly locks all 4 @ZozoAndCrew character voices to gemini-3.8-flash-tts:
 *   - zozo   (زوزو) -> Aoede
 *   - sambo  (سمبو) -> Puck
 *   - bondoq (بندق) -> Charon
 *   - tota   (توتة) -> Leda
 */
import { isAuthorizedRequest, jsonResponse } from '../_creator-core.js';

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
const VALID_GEMINI_VOICES = new Map([
  'Aoede', 'Puck', 'Charon', 'Leda', 'Kore', 'Fenrir', 'Orus', 'Zephyr',
  'Achernar', 'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Autonoe',
  'Callirrhoe', 'Despina', 'Enceladus', 'Erinome', 'Gacrux', 'Iapetus',
  'Laomedeia', 'Pulcherrima', 'Rasalgethi', 'Sadachbia', 'Sadaltager',
  'Schedar', 'Sulafat', 'Umbriel', 'Vindemiatrix', 'Zubenelgenubi',
].map((v) => [v.toLowerCase(), v]));

const QURAN_TTS_MARKER_RE = /(?:قر[آا]ن|آي[ةه]\s*قر[آا]ن|سور[ةه]\s+(?:الفاتح|البقر|آل\s*عمران|النساء|المائد|الأنعام|الكهف|مريم|طه|يس|الرحمن|الواقع|الملك|الإخلاص|الفلق|الناس|الطلاق|الشرح|الضحى|العصر)|بسم\s+الله\s+الرحمن\s+الرحيم|صدق\s+الله\s+العظيم|قال\s+الله\s+تعالى|﴿|﴾|quran|ayah|surah|recitation)/iu;

/**
 * Code-level hard red line: Quranic verses MUST use official Uthmani text from api.alquran.cloud
 * and approved human reciters ONLY — TTS for Quran is strictly forbidden under all circumstances.
 */
export function detectQuranTtsViolation(body = {}) {
  if (!body || typeof body !== 'object') return { blocked: false };
  const flagHit = body.is_quran_recitation === true
    || body.is_quran === true
    || body.quran === true
    || String(body.is_quran_recitation || '').trim().toLowerCase() === 'true';
  if (flagHit) return { blocked: true, reason: 'EXPLICIT_QURAN_FLAG' };

  const refHit = Boolean(String(body.surah_ayah_ref || body.ayah_ref || body.surah || '').trim());
  if (refHit) return { blocked: true, reason: 'SURAH_AYAH_REF_PRESENT' };

  const metaFields = [body.scene_role, body.content_type, body.category, body.character_id, body.character_ar, body.tag, body.tags]
    .flat().filter(Boolean).map((v) => String(v)).join(' ');
  if (/(?:quran|ayah|surah|reciter|recitation|قر[آا]ن|آي[ةه]|تلاو[ةه]|قارئ)/iu.test(metaFields)) {
    return { blocked: true, reason: 'QURAN_TAG_OR_ROLE_DETECTED' };
  }

  const text = String(body.text || '');
  if (QURAN_TTS_MARKER_RE.test(text)) {
    return { blocked: true, reason: 'QURAN_TEXT_MARKER_DETECTED' };
  }
  return { blocked: false };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { status: 'PERMISSION_DENIED', error: 'Unauthorized bridge request' });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { status: 'FAILURE', error: 'Invalid JSON body' });
  }

  // HARD CODE-LEVEL RED LINE: Reject any Quran-tagged / verse-flagged TTS payload BEFORE checking API keys or making any external call.
  const quranCheck = detectQuranTtsViolation(body);
  if (quranCheck.blocked) {
    return jsonResponse(403, {
      ok: false,
      status: 'BLOCKED',
      code: 'POLICY_QURAN_TTS_FORBIDDEN',
      error: 'POLICY_QURAN_TTS_FORBIDDEN',
      reason: quranCheck.reason,
      message_ar: 'ممنوع تماماً توليد تلاوة قرآنية عبر TTS — يجب استخدام النص العثماني الرسمي من api.alquran.cloud وتلاوة قارئ بشري معتمد فقط.',
    });
  }

  const apiKey = (env?.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(503, { status: 'UNAVAILABLE', error: 'GEMINI_API_KEY not configured' });
  }

  const charKey = String(body.character_id || body.character_ar || '').trim().toLowerCase();
  const requestedVoiceRaw = String(body.voice_name || body.locked_voice || '').trim();
  const requestedVoice = VALID_GEMINI_VOICES.get(requestedVoiceRaw.toLowerCase()) || null;
  const canonicalCastVoice = CANONICAL_VOICES[charKey] || CANONICAL_VOICES[String(body.character_ar || '').trim()] || null;
  // Zozo recurring characters keep their canonical voice; all other channels/narrators strictly honor the employee-selected voice!
  const lockedVoice = canonicalCastVoice || requestedVoice || 'Charon';
  const text = String(body.text || '').trim();
  const style = String(
    body.style || (canonicalCastVoice
      ? 'theatrical Cairo Egyptian sitcom voice acting, lively natural expressive comedic delivery'
      : 'natural expressive human voice narration matching the script emotion and pacing'),
  ).trim();

  if (!text) {
    return jsonResponse(400, { status: 'FAILURE', error: 'Missing text' });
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
