import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  buildForgeGate1TelegramMessage,
  buildForgeGate2TelegramMessage,
  escapeTelegramHtml,
  formatForgeVisionScoreLabel,
} from '../functions/_omega-forge-core.js';
import {
  buildFounderStudioConfirmationCard,
  inspectEpisodeForStudioAction,
  prepareFounderStudioConfirmation,
  processFounderStudioCallbackAction,
} from '../functions/_omega-telegram-studio-control.js';
import { healExpiredProviderCooldowns, ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';
import { reapStaleIdempotencyLocks } from '../functions/_omega-autonomous-institution.js';
import { analyzeAudiencePsychologyFromD1 } from '../functions/_omega-behavioral-psychology.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const norm = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(norm);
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

test('EC-07: Upload idempotency & lock safety (already-published & active lock hard blocks + dedup)', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at)
    VALUES
      ('EP-DONE', 'tamanina_space', 'short', 'منشورة', 'h', 'd', '{}', '{}', '{}', 'published_youtube_verified', 'YT123456789', '2026-12-16', '2026-12-16'),
      ('EP-NEXT', 'tamanina_space', 'short', 'جاهزة', 'h', 'd', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', '2026-12-16', '2026-12-16');
  `);

  const pubCheck = await inspectEpisodeForStudioAction(db, { channelId: 'tamanina_space', episodeId: 'EP-DONE', actionType: 'dispatch_studio_render' });
  assert.equal(pubCheck.ok, false);
  assert.equal(pubCheck.code, 'EPISODE_ALREADY_PUBLISHED_YOUTUBE');

  // Lock present blocks dispatch
  db.raw.exec(`
    INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-active:tamanina_space:EP-NEXT', 'studio_atomic_claim', 'tamanina_space', 'C1', 'IN_PROGRESS', '{}', datetime('now'), datetime('now'));
  `);
  const lockCheck = await inspectEpisodeForStudioAction(db, { channelId: 'tamanina_space', episodeId: 'EP-NEXT', actionType: 'dispatch_studio_render' });
  assert.equal(lockCheck.ok, false);
  assert.equal(lockCheck.code, 'STUDIO_ACTIVE_UPLOAD_LOCK_DETECTED');

  // Releasing lock (COMPLETED) allows preparing; duplicate callback tap never dispatches twice
  db.raw.exec(`UPDATE omega_idempotency_keys SET status = 'COMPLETED' WHERE idempotency_key = 'studio-active:tamanina_space:EP-NEXT'`);
  const env = { DB: db, CREATOR_TELEGRAM_CHAT_ID: '6065493331', GITHUB_DISPATCH_TOKEN: 'tok-placeholder' };
  const prep = await prepareFounderStudioConfirmation(db, env, { channelId: 'tamanina_space', episodeId: 'EP-NEXT', sendTelegram: false });
  assert.equal(prep.ok, true);
  let dispatchCount = 0;
  const mockFetch = async () => { dispatchCount += 1; return new Response(null, { status: 204 }); };
  const r1 = await processFounderStudioCallbackAction(db, env, { callbackData: `stact:ok:${prep.action_id}`, chatId: '6065493331', callbackQueryId: 'cb-1', fetchImpl: mockFetch });
  const r2 = await processFounderStudioCallbackAction(db, env, { callbackData: `stact:ok:${prep.action_id}`, chatId: '6065493331', callbackQueryId: 'cb-2', fetchImpl: mockFetch });
  assert.equal(r1.ok, true);
  assert.equal(r2.deduplicated, true);
  assert.equal(dispatchCount, 1);
});

test('EC-08: Cairo midnight rollover, expired COOLDOWN heal, stale >45m lock reap, empty YouTube sensors', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);

  // Midnight rollover: 2026-12-16 PARTIAL must NOT hijack 2026-12-17 COMPLETED (Cairo UTC+2)
  db.raw.exec(`
    INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES
      ('founder-live-workday:tamanina_space:2026-12-16', 'founder_live_workday', 'tamanina_space', 'C16', 'PARTIAL', '{"workday_id":"WD-16","date":"2026-12-16"}', '2026-12-16T21:55:00Z', '2026-12-16T21:55:00Z'),
      ('founder-live-workday:tamanina_space:2026-12-17', 'founder_live_workday', 'tamanina_space', 'C17', 'COMPLETED', '{"workday_id":"WD-17","date":"2026-12-17"}', '2026-12-16T22:30:00Z', '2026-12-16T22:30:00Z'),
      ('stale-lock-old', 'studio_atomic_claim', 'tamanina_space', 'CS', 'IN_PROGRESS', '{}', datetime('now', '-120 minutes'), datetime('now', '-120 minutes'));
    INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, updated_at)
    VALUES ('gemini_model:gemini-3.6-flash', 'COOLDOWN', datetime('now', '-10 minutes'), 2, datetime('now', '-15 minutes'));
  `);

  const active = db.raw.prepare(`
    SELECT json_extract(response_json, '$.workday_id') AS wid
    FROM omega_idempotency_keys WHERE scope = 'founder_live_workday'
    ORDER BY COALESCE(json_extract(response_json, '$.date'), substr(updated_at, 1, 10)) DESC, updated_at DESC LIMIT 1
  `).get();
  assert.equal(active.wid, 'WD-17');

  const healed = await healExpiredProviderCooldowns(db);
  assert.ok(healed.healed_count >= 1);
  const reaped = await reapStaleIdempotencyLocks(db, { thresholdMinutes: 45 });
  assert.ok(reaped.reaped_count >= 1);

  const emptyPsych = await analyzeAudiencePsychologyFromD1(db, { channelId: 'tamanina_space' });
  assert.equal(emptyPsych.ok, true);
  assert.equal(emptyPsych.comments_sample_size, 0);
  assert.equal(emptyPsych.shorts_sample_size, 0);
});

test('EC-09: Telegram Gate 1/2 & Studio cards use safe HTML escaping (no broken Markdown `_`, `*`, `` ` ``, `<`)', () => {
  assert.equal(escapeTelegramHtml('a < b & c > d'), 'a &lt; b &amp; c &gt; d');
  assert.equal(formatForgeVisionScoreLabel(null), 'مؤجّل مؤقتاً');
  assert.equal(formatForgeVisionScoreLabel(undefined), 'مؤجّل مؤقتاً');
  assert.equal(formatForgeVisionScoreLabel(87), '87/100');

  const trickyTitle = 'إصلاح sync_youtube_stats *مهم* `code` <tag> & اختبار';
  const g1 = buildForgeGate1TelegramMessage({
    id: 'FRG-PRP-EC09',
    lab: 'intelligence',
    proposer_employee_id: 'AGT-16',
    title_ar: trickyTitle,
    summary_ar: 'فحص _underscores_ و <script>alert(1)</script>',
  });
  assert.equal(g1.parse_mode, 'HTML');
  assert.doesNotMatch(g1.text, /<script>/);
  assert.match(g1.text, /&lt;script&gt;/);
  assert.doesNotMatch(g1.text, /[*`]/);
  assert.match(g1.text, /الأداة \/ التحديث:<\/b>.*sync_youtube_stats/);

  const g2 = buildForgeGate2TelegramMessage(
    { id: 'FRG-PRP-EC09', title_ar: trickyTitle },
    { prNumber: 16, commitSha: '9a06ad234f5042b67f5ceede4b984a207f01290a', visionScore: null, ciStatus: 'GREEN' },
  );
  assert.equal(g2.parse_mode, 'HTML');
  assert.doesNotMatch(g2.text, /0\/100/);
  assert.doesNotMatch(g2.text, /<tag>/);
  assert.doesNotMatch(g2.text, /[*`]/);
  assert.match(g2.text, /&lt;tag&gt;/);

  const st = buildFounderStudioConfirmationCard({
    action_id: 'STA-EC09TEST',
    action_type: 'dispatch_studio_render',
    channel_id: 'tamanina_space',
    episode_id: 'EP-6788B6FC',
    episode_title_ar: trickyTitle,
    publish_youtube: true,
    reason_ar: 'سبب مع <tag> & _underscore_',
  });
  assert.equal(st.parse_mode, 'HTML');
  assert.doesNotMatch(st.text, /<tag>/);
  assert.doesNotMatch(st.text, /[*`]/);
  assert.match(st.text, /قناة طمأنينة/);
});
