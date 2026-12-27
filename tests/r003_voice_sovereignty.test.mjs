import test from 'node:test';
import assert from 'node:assert/strict';

import { finishDraft, prayer } from '../functions/_short-closing.js';
import { onRequestPost as ttsOnRequestPost } from '../functions/api/tts.js';

test('Employee Voice Sovereignty #1: finishDraft closing prayer scene inherits employee-chosen voice, acting style, dialect, and character (no hardcoded fallback)', () => {
  const script = {
    dialect: 'fusha',
    voice_name: 'Enceladus',
    voice_acting_style_en: 'deep poetic classical Arabic cadence with slow contemplative pauses',
    scenes: [
      {
        scene_role: 'hook',
        character_id: 'storyteller',
        character: 'المُحدِّث',
        voice_name: 'Orus',
        locked_voice: 'Orus',
        dialect: 'fusha',
        voice_acting_style_en: 'warm intimate reflective tone authored by AGT-06',
        voiceover: 'لحظة هدوء واحدة قد تغير يومك بالكامل.',
      },
      {
        scene_role: 'verified_quran_ayah',
        is_quran_recitation: true,
        surah_ayah_ref: '13:28',
        voiceover: '',
      },
    ],
  };

  assert.equal(finishDraft(script, 'short'), true);
  assert.equal(script.scenes.length, 3);
  const closing = script.scenes[2];
  assert.equal(closing.voiceover, prayer);
  assert.equal(closing.locked_voice, 'Orus');
  assert.equal(closing.voice_name, 'Orus');
  assert.equal(closing.dialect, 'fusha');
  assert.equal(closing.character, 'المُحدِّث');
  assert.equal(closing.voice_acting_style_en, 'warm intimate reflective tone authored by AGT-06');
});

test('Employee Voice Sovereignty #2: /api/tts honors employee-chosen official Gemini voice and custom style without forcing Aoede/Charon/sitcom', async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(String(init?.body || '{}'));
    return new Response(
      JSON.stringify({
        outputs: [{ type: 'audio', data: Buffer.from('RIFF' + '0'.repeat(64)).toString('base64') }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  try {
    const env = { GEMINI_API_KEY: 'test-key', STUDIO_BRIDGE_KEY: 'bridge-secret' };
    const req = new Request('https://p2media-studio.pages.dev/api/tts', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer bridge-secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        character_ar: 'الراوي الهادئ',
        voice_name: 'Sulafat',
        style: 'soft cinematic Gulf storytelling pace authored by AGT-06',
        text: 'خذ نفسًا عميقًا قبل أن ترد.',
      }),
    });
    const res = await ttsOnRequestPost({ request: req, env });
    assert.equal(res.status, 200);
    assert.equal(capturedBody?.generation_config?.speech_config?.[0]?.voice, 'Sulafat');
    assert.equal(
      capturedBody?.input?.[0]?.content?.[0]?.annotations?.[0]?.style,
      'soft cinematic Gulf storytelling pace authored by AGT-06',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
