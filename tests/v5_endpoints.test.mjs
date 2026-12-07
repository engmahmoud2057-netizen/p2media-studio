import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestPost as ttsPost } from '../functions/api/tts.js';
import { onRequestPost as visionQaPost } from '../functions/api/vision-qa.js';
import { onRequestGet as adkStatusGet } from '../functions/api/adk-status.js';
import {
  buildGroundedTelegramSystemPrompt,
  onRequestPost as telegramPost,
  TELEGRAM_TREND_QUERY_REGEX,
} from '../functions/api/telegram.js';
import { enforceShortsOnly2PerDayPolicy, SHORTS_ONLY_POLICY } from '../functions/api/meeting.js';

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

test('V5 Morning Council enforces Shorts-Only 2 Shorts/day x 5 scenes policy by default', () => {
  const rawDecision = {
    today_primary_slot: { format: 'long', target_duration_sec: 480, visual_engine: 'real_video_broll', topic_ar: 'بودكاست طويل' },
    today_secondary_slot: { format: 'long', target_duration_sec: 300, visual_engine: 'cinematic_ai_scenes', topic_ar: 'حلقة تانية' },
    autonomous_decisions_4: [{ decision_no: 1, format: 'long', title_ar: 'فكرة 1' }],
  };
  const enforced = enforceShortsOnly2PerDayPolicy(rawDecision);
  assert.equal(enforced.strategy_mode, SHORTS_ONLY_POLICY.strategy_mode);
  assert.equal(enforced.daily_target_shorts, 2);
  assert.equal(enforced.scenes_per_short, 5);
  assert.equal(enforced.today_primary_slot.format, 'short');
  assert.equal(enforced.today_primary_slot.scenes_count, 5);
  assert.equal(enforced.today_primary_slot.visual_engine, 'cinematic_ai_scenes');
  assert.equal(enforced.today_secondary_slot.format, 'short');
  assert.equal(enforced.today_secondary_slot.scenes_count, 5);
  assert.equal(enforced.autonomous_decisions_4[0].format, 'short');

  // Explicit founder override still respected when explicitly passed
  const overridden = enforceShortsOnly2PerDayPolicy(rawDecision, { allowLongOverride: true });
  assert.equal(overridden.today_primary_slot.format, 'long');
});

test('V5 /api/telegram enforces webhook secret token and rejects unauthorized briefing triggers', async () => {
  const badWebhookReq = new Request('https://p2media-studio.pages.dev/api/telegram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong-secret' },
    body: JSON.stringify({ message: { chat: { id: 12345 }, text: 'إيه الأخبار؟' } }),
  });
  const badRes = await telegramPost({
    request: badWebhookReq,
    env: { CREATOR_TELEGRAM_WEBHOOK_SECRET: 'real-secret-token' },
  });
  assert.equal(badRes.status, 401);

  const unauthBriefingReq = new Request('https://p2media-studio.pages.dev/api/telegram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'daily_briefing', channel_id: 'zozo_crew' }),
  });
  const unauthRes = await telegramPost({
    request: unauthBriefingReq,
    env: { STUDIO_BRIDGE_KEY: 'secret-key-test' },
  });
  assert.equal(unauthRes.status, 401);
});

test('V5 Telegram anti-hallucination guard matches تراندات spelling and enforces 9:16 + EXECUTED_TOOL_PROOF', () => {
  assert.equal(TELEGRAM_TREND_QUERY_REGEX.test('قولي تراندات الحاليه في مصر'), true);
  assert.equal(TELEGRAM_TREND_QUERY_REGEX.test('/trends'), true);
  assert.equal(TELEGRAM_TREND_QUERY_REGEX.test('إيه التريند اليوم'), true);
  const prompt = buildGroundedTelegramSystemPrompt({
    ch: { name: 'عائلة زوزو', handle: '@ZozoAndCrew', subscribers: 24, views_28d: 3100, watch_hours_28d: 18, ctr_percent: 4.2, avg_pct_viewed: 68, ypp_status: 'growing' },
    charsList: 'زوزو (Aoede)، سمبو (Puck)، بندق (Charon)، توتة (Leda)',
    agentMemory: { formatted_ar: '' },
    epsList: 'لا يوجد',
    latestMtg: null,
    chatContext: 'محمود: فين حلقة النهاردة؟\nطارق: شغالة رندر دلوقتي.',
    executedAction: '',
    actionSummary: '',
    userText: 'اخبار القناة ايه',
  });
  assert.match(prompt, /9:16/);
  assert.match(prompt, /EXECUTED_TOOL_PROOF: NONE/);
  assert.match(prompt, /ممنوع تماماً اختلاق أي أرقام/);
  assert.match(prompt, /فين حلقة النهاردة/);
});
