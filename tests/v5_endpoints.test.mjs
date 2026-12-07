import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestPost as ttsPost } from '../functions/api/tts.js';
import { onRequestPost as visionQaPost } from '../functions/api/vision-qa.js';
import { onRequestGet as adkStatusGet } from '../functions/api/adk-status.js';

test('V5 /api/tts strictly rejects unauthorized bridge callers (401)', async () => {
  const req = new Request('https://p2media-studio.pages.dev/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ character_id: 'zozo', text: 'ازيكم يا جماعة' }),
  });
  const res = await ttsPost({ request: req, env: { STUDIO_BRIDGE_KEY: 'secret-key-test' } });
  assert.equal(res.status, 401);
});

test('V5 /api/tts returns 503 UNAVAILABLE honestly when GEMINI_API_KEY is missing (authorized)', async () => {
  const req = new Request('https://p2media-studio.pages.dev/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-key-test' },
    body: JSON.stringify({ character_id: 'zozo', text: 'ازيكم يا جماعة' }),
  });
  const res = await ttsPost({ request: req, env: { STUDIO_BRIDGE_KEY: 'secret-key-test' } });
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.equal(data.status, 'UNAVAILABLE');
});

test('V5 /api/vision-qa rejects unauthorized callers (401) and missing contact_sheet (400)', async () => {
  const req401 = new Request('https://p2media-studio.pages.dev/api/vision-qa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episode_id: 'EP-1' }),
  });
  const res401 = await visionQaPost({ request: req401, env: { STUDIO_BRIDGE_KEY: 'secret-key-test' } });
  assert.equal(res401.status, 401);

  const req400 = new Request('https://p2media-studio.pages.dev/api/vision-qa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer secret-key-test' },
    body: JSON.stringify({ episode_id: 'EP-1', contact_sheet_base64: 'short' }),
  });
  const res400 = await visionQaPost({
    request: req400,
    env: { STUDIO_BRIDGE_KEY: 'secret-key-test', GEMINI_API_KEY: 'dummy-key' },
  });
  assert.equal(res400.status, 400);
});

test('V5 /api/adk-status strictly rejects unauthorized callers (401)', async () => {
  const req = new Request('https://p2media-studio.pages.dev/api/adk-status', { method: 'GET' });
  const res = await adkStatusGet({ request: req, env: { STUDIO_BRIDGE_KEY: 'secret-key-test' } });
  assert.equal(res.status, 401);
});
