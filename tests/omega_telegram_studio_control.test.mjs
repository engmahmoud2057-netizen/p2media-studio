import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import {
  TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE,
  inspectEpisodeForStudioAction,
  parseFounderStudioCallbackData,
  prepareFounderStudioConfirmation,
  processFounderStudioCallbackAction,
} from '../functions/_omega-telegram-studio-control.js';
import { executeAuthorizedExecutiveTool, EXECUTIVE_TOOL_REGISTRY } from '../functions/_omega-executive-tools.js';
import { onRequestPost as telegramPost } from '../functions/api/telegram.js';
import { syncAutonomousOperationalFreshness } from '../functions/_omega-autonomous-institution.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const normalize = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(normalize);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function seedStudioDb() {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureAudienceIntelligenceTables(db);
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1, youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA', updated_at = datetime('now') WHERE id = 'tamanina_space';
    UPDATE creator_channels SET auto_pilot_enabled = 0 WHERE id = 'zozo_crew';
    UPDATE omega_control_state SET kill_switch_active = 0 WHERE id = 'global';
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, tiktok_publish_id, created_at, updated_at)
    VALUES
      ('EP-6788B6FC', 'tamanina_space', 'short', 'لماذا يرهقك التعلّق بالبشر؟', 'هوك اختبار', 'وصف اختبار', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', '', '2026-12-16T10:43:46', '2026-12-16T10:43:46'),
      ('EP-E03F8FB0', 'tamanina_space', 'short', 'شايل هم بكرة ليه؟', 'هوك اختبار', 'وصف اختبار', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', '', '2026-12-16T10:44:53', '2026-12-16T10:44:53'),
      ('EP-PUB-001',  'tamanina_space', 'short', 'حلقة منشورة بالفعل', 'هوك اختبار', 'وصف اختبار', '{}', '{}', '{}', 'published_youtube_verified', 'ZB1835Dyh_0', '', '2026-12-10T19:17:01', '2026-12-10T19:17:01'),
      ('EP-ZOZO-01',  'zozo_crew',      'short', 'زوزو متوقفة', 'هوك اختبار', 'وصف اختبار', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', '', '2026-12-16T09:00:00', '2026-12-16T09:00:00');
  `);
  return db;
}

function makeEnv(db) {
  return {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CREATOR_TELEGRAM_BOT_TOKEN: '123456:FAKE_TOKEN_FOR_TEST',
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    CREATOR_TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
    GITHUB_DISPATCH_TOKEN: 'test-dispatch-token-placeholder',
    GITHUB_WORKFLOW_REF: 'main',
    CF_PAGES_COMMIT_SHA: 'ef7e9846d30e1aa4e2e0ca8b6c8a66b4f3724149',
  };
}

test('AGT-10 tool is registered with mode=propose and blocks direct conversational execution', async () => {
  const db = await seedStudioDb();
  const env = makeEnv(db);
  const tool = EXECUTIVE_TOOL_REGISTRY.request_founder_studio_action_confirmation;
  assert.ok(tool);
  assert.equal(tool.mode, 'propose');
  assert.equal(tool.allowed_on_paused, false);

  const blocked = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'request_founder_studio_action_confirmation',
    args: { action_type: 'dispatch_studio_render', episode_id: 'EP-6788B6FC', bypass_confirmation: true },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    founderAuthorized: true,
    isChannelPaused: false,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE);
  assert.equal(TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');

  const blockedDirect = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'request_founder_studio_action_confirmation',
    args: { action_type: 'archive_episode', episode_id: 'EP-6788B6FC', direct_execute: true },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    founderAuthorized: true,
    isChannelPaused: false,
  });
  assert.equal(blockedDirect.ok, false);
  assert.equal(blockedDirect.error, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
});

test('inspectEpisodeForStudioAction blocks already-published, active upload lock, and paused channel', async () => {
  const db = await seedStudioDb();

  const pub = await inspectEpisodeForStudioAction(db, {
    channelId: 'tamanina_space',
    episodeId: 'EP-PUB-001',
    actionType: 'dispatch_studio_render',
  });
  assert.equal(pub.ok, false);
  assert.equal(pub.code, 'EPISODE_ALREADY_PUBLISHED_YOUTUBE');

  const paused = await inspectEpisodeForStudioAction(db, {
    channelId: 'zozo_crew',
    episodeId: 'EP-ZOZO-01',
    actionType: 'dispatch_studio_render',
  });
  assert.equal(paused.ok, false);
  assert.equal(paused.code, 'PAUSED_CHANNEL_STUDIO_DISPATCH_BLOCKED');

  db.raw.exec(`
    INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-active:tamanina_space:EP-6788B6FC', 'studio_atomic_claim', 'tamanina_space', 'CORR-1', 'IN_PROGRESS', '{}', datetime('now'), datetime('now'));
  `);
  const locked = await inspectEpisodeForStudioAction(db, {
    channelId: 'tamanina_space',
    episodeId: 'EP-E03F8FB0',
    actionType: 'dispatch_studio_render',
  });
  assert.equal(locked.ok, false);
  assert.equal(locked.code, 'STUDIO_ACTIVE_UPLOAD_LOCK_DETECTED');
  assert.equal(locked.active_locks, 1);
});

test('prepare -> cancel, unauthorized chat rejection, and Founder confirm -> single dispatch with dedup', async () => {
  const db = await seedStudioDb();
  const env = makeEnv(db);
  const calls = [];
  const mockFetch = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), method: init.method || 'GET', body });
    if (String(url).includes('/sendMessage')) {
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1001 } }), { status: 200 });
    }
    if (String(url).includes('/creator_os_studio.yml/dispatches')) {
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  // 1) Prepare confirmation card — MUST NOT dispatch studio workflow yet!
  const prep = await prepareFounderStudioConfirmation(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-6788B6FC',
    actionType: 'dispatch_studio_render',
    publishYoutube: true,
    requestedByEmployeeId: 'AGT-10',
    sendTelegram: true,
    fetchImpl: mockFetch,
  });
  assert.equal(prep.ok, true);
  assert.equal(prep.status, 'PENDING_FOUNDER_CONFIRMATION');
  assert.equal(prep.telegram_sent, true);
  assert.equal(prep.telegram_message_id, 1001);
  assert.equal(calls.filter((c) => c.url.includes('/dispatches')).length, 0);
  const buttons = prep.card.reply_markup.inline_keyboard[0];
  assert.equal(buttons[0].text, '🎬 تأكيد الرندر والنشر');
  assert.equal(buttons[1].text, '❌ إلغاء');
  assert.deepEqual(parseFounderStudioCallbackData(buttons[0].callback_data)?.decision, 'ok');

  // 2) Unauthorized chat rejected
  const unauth = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:ok:${prep.action_id}`,
    chatId: '9999999999',
    callbackQueryId: 'cb-unauth-1',
    fetchImpl: mockFetch,
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.code, 'FOUNDER_CHAT_UNAUTHORIZED');
  assert.equal(calls.filter((c) => c.url.includes('/dispatches')).length, 0);

  // 3) Authenticated Founder confirm -> dispatches creator_os_studio.yml ONCE
  const okRes = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:ok:${prep.action_id}`,
    chatId: '6065493331',
    callbackQueryId: 'cb-ok-1',
    fetchImpl: mockFetch,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.deduplicated, false);
  assert.equal(okRes.verdict, 'EXECUTED');
  assert.equal(okRes.code, 'STUDIO_WORKFLOW_DISPATCHED');
  assert.match(okRes.receipt_ar, /EP-6788B6FC/);
  const dispatches = calls.filter((c) => c.url.includes('/dispatches'));
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0].body.ref, 'main');
  assert.equal(dispatches[0].body.inputs.channel_id, 'tamanina_space');
  assert.equal(dispatches[0].body.inputs.episode_id, 'EP-6788B6FC');
  assert.equal(dispatches[0].body.inputs.publish_youtube, 'true');

  // 4) Duplicate tap (same or new callbackQueryId) -> deduplicated, ZERO second dispatch!
  const dup = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:ok:${prep.action_id}`,
    chatId: '6065493331',
    callbackQueryId: 'cb-ok-2',
    fetchImpl: mockFetch,
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.deduplicated, true);
  assert.equal(calls.filter((c) => c.url.includes('/dispatches')).length, 1);

  // 5) Cancel path on a second card -> ZERO dispatch!
  const prep2 = await prepareFounderStudioConfirmation(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-E03F8FB0',
    actionType: 'dispatch_studio_render',
    publishYoutube: true,
    sendTelegram: false,
  });
  const cancelled = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:no:${prep2.action_id}`,
    chatId: '6065493331',
    callbackQueryId: 'cb-no-1',
    fetchImpl: mockFetch,
  });
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.verdict, 'CANCELLED_BY_FOUNDER');
  assert.equal(calls.filter((c) => c.url.includes('/dispatches')).length, 1);
});

test('archive_episode and prioritize_episode mutate D1 ONLY after Founder confirmation tap', async () => {
  const db = await seedStudioDb();
  const env = makeEnv(db);

  // Archive
  const prepArch = await prepareFounderStudioConfirmation(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-E03F8FB0',
    actionType: 'archive_episode',
    sendTelegram: false,
  });
  assert.equal(prepArch.ok, true);
  // Before tap: status unchanged
  const before = db.raw.prepare("SELECT publish_status FROM creator_episodes WHERE id = 'EP-E03F8FB0'").get();
  assert.equal(before.publish_status, 'ypp_approved_ready_to_render');

  const archRes = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:ok:${prepArch.action_id}`,
    chatId: '6065493331',
    callbackQueryId: 'cb-arch-1',
  });
  assert.equal(archRes.ok, true);
  assert.equal(archRes.code, 'EPISODE_ARCHIVED_VERIFIED');
  const after = db.raw.prepare("SELECT publish_status FROM creator_episodes WHERE id = 'EP-E03F8FB0'").get();
  assert.equal(after.publish_status, 'archived_by_founder_telegram');

  // Re-add EP-E03F8FB0 as ready and prioritize it before EP-6788B6FC
  db.raw.exec("UPDATE creator_episodes SET publish_status = 'ypp_approved_ready_to_render' WHERE id = 'EP-E03F8FB0'");
  const prepPrio = await prepareFounderStudioConfirmation(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-E03F8FB0',
    actionType: 'prioritize_episode',
    sendTelegram: false,
  });
  const prioRes = await processFounderStudioCallbackAction(db, env, {
    callbackData: `stact:ok:${prepPrio.action_id}`,
    chatId: '6065493331',
    callbackQueryId: 'cb-prio-1',
  });
  assert.equal(prioRes.ok, true);
  assert.equal(prioRes.code, 'EPISODE_PRIORITIZED_VERIFIED');
  const firstInQueue = db.raw.prepare(
    "SELECT id FROM creator_episodes WHERE channel_id = 'tamanina_space' AND publish_status = 'ypp_approved_ready_to_render' ORDER BY created_at ASC LIMIT 1"
  ).get();
  assert.equal(firstInQueue.id, 'EP-E03F8FB0');
});

test('telegram.js webhook handles stact: callback_query end-to-end with secret validation', async () => {
  const db = await seedStudioDb();
  const env = makeEnv(db);
  const prep = await prepareFounderStudioConfirmation(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-6788B6FC',
    actionType: 'dispatch_studio_render',
    publishYoutube: false,
    sendTelegram: false,
  });

  // Wrong webhook secret -> 401
  const badReq = new Request('https://p2media-studio.pages.dev/api/telegram', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'wrong' },
    body: JSON.stringify({
      callback_query: {
        id: 'cb-wh-bad',
        data: `stact:ok:${prep.action_id}`,
        from: { id: 6065493331 },
        message: { message_id: 999, chat: { id: 6065493331 } },
      },
    }),
  });
  const badResp = await telegramPost({ request: badReq, env });
  assert.equal(badResp.status, 401);

  // Valid webhook secret -> 200, calls dispatch + answerCallbackQuery + editMessageReplyMarkup + sendMessage
  const origFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    seen.push({ u, body: init.body ? JSON.parse(init.body) : null });
    if (u.includes('/dispatches')) return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1002 } }), { status: 200 });
  };
  try {
    const okReq = new Request('https://p2media-studio.pages.dev/api/telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
      body: JSON.stringify({
        callback_query: {
          id: 'cb-wh-ok',
          data: `stact:ok:${prep.action_id}`,
          from: { id: 6065493331 },
          message: { message_id: 999, chat: { id: 6065493331 } },
        },
      }),
    });
    const okResp = await telegramPost({ request: okReq, env });
    assert.equal(okResp.status, 200);
    const payload = await okResp.json();
    assert.equal(payload.ok, true);
    assert.equal(payload.verdict, 'EXECUTED');
    assert.ok(seen.some((s) => s.u.includes('/creator_os_studio.yml/dispatches') && s.body.inputs.episode_id === 'EP-6788B6FC' && s.body.inputs.publish_youtube === 'false'));
    assert.ok(seen.some((s) => s.u.includes('/answerCallbackQuery')));
    assert.ok(seen.some((s) => s.u.includes('/editMessageReplyMarkup')));
    assert.ok(seen.some((s) => s.u.includes('/sendMessage') && /EP-6788B6FC/.test(s.body.text)));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('syncAutonomousOperationalFreshness backfills yt_shorts_intelligence when fresh channel row has 0 rows', async () => {
  const db = await seedStudioDb();
  const env = {
    ...makeEnv(db),
    TAMANINA_YOUTUBE_CLIENT_ID: 'cid',
    TAMANINA_YOUTUBE_CLIENT_SECRET: 'csec',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'rtok',
  };
  const origFetch = globalThis.fetch;
  let shortsAnalyticsCalled = false;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'test-access-token-placeholder', expires_in: 3600 }), { status: 200 });
    }
    if (u.includes('youtubeanalytics.googleapis.com/v2/reports')) {
      shortsAnalyticsCalled = true;
      return new Response(JSON.stringify({
        columnHeaders: [
          { name: 'video' }, { name: 'creatorContentType' }, { name: 'views' },
          { name: 'averageViewDuration' }, { name: 'averageViewPercentage' },
        ],
        rows: [['ZB1835Dyh_0', 'SHORTS', 270, 22, 40.2]],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  };
  try {
    const res = await syncAutonomousOperationalFreshness(env, {
      channelId: 'tamanina_space',
      maxAgeMinutes: 180,
      force: false,
      runCuriosityAndExperiments: false,
      runInstitutionalRadars: false,
      advanceExperiments: false,
    });
    assert.equal(res.ok, true);
    assert.equal(shortsAnalyticsCalled, true);
    const cnt = db.raw.prepare("SELECT COUNT(*) AS c FROM yt_shorts_intelligence WHERE channel_id = 'tamanina_space'").get();
    const sample = db.raw.prepare("SELECT views,retention_curve_json FROM yt_shorts_intelligence WHERE video_id='ZB1835Dyh_0'").get();
    assert.equal(sample?.views,270);
    assert.deepEqual(JSON.parse(sample.retention_curve_json),[]);
    assert.equal(cnt.c, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});
