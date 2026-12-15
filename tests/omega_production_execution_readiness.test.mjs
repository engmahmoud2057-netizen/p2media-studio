import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ensureCreatorTables, cairoNow } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { queueVerifiedFounderPublicWorkday } from '../functions/_omega-public-workday.js';
import { recoverAutonomousDailyProductionLifecycle } from '../functions/_omega-autonomous-institution.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrap = (sql, binds = []) => ({
    bind: (...next) => wrap(sql, next),
    async first() { return raw.prepare(sql).get(...binds) ?? null; },
    async all() { return { results: raw.prepare(sql).all(...binds), success: true }; },
    async run() {
      const info = raw.prepare(sql).run(...binds);
      return { success: true, meta: { changes: Number(info.changes || 0), last_row_id: Number(info.lastInsertRowid || 0) } };
    },
  });
  return {
    raw,
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(sql) { raw.exec(sql); },
  };
}

test('Standing auth recovers COUNCIL_UNVERIFIED workday on same or new SHA without self-blocking morning_council_preflight', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureLiveActivationTables(db);

  const sha = '6f7a56678e658c564fdfd6369a4c01615eea799b';
  const prevSha = '57a19a2209af28cb82b480e37b4a85b3076a2a4a';
  const date = cairoNow().date;
  const mtgId = `CMTG-PUB:tamanina_space:${date}`;
  const staleIso = new Date(Date.now() - 35 * 60 * 1000).toISOString();

  await db.prepare(
    `UPDATE creator_channels SET youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA', auto_pilot_enabled = 1, updated_at = ?
     WHERE id = 'tamanina_space'`
  ).bind(staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
     VALUES ('global', 1, 0, 0, ?)`
  ).bind(staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, canary_episode_id, p0_blockers_cleared, auto_protection_active, founder_approval_ref, deployed_commit_sha, updated_at)
     VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 'EP-8B0E3E14', 1, 0, 'FOUNDER-REF', ?, ?)`
  ).bind(prevSha, staleIso).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_adaptive_risk', 'tamanina_space', 'OMG-RISK-1', 'FOUNDER_RISK_ACCEPTED', ?, ?, ?)`
  ).bind(
    `founder_live_adaptive_risk:${prevSha}`,
    JSON.stringify({ commit_sha: prevSha, kill_epoch: 0, actor: 'founder_authenticated' }),
    staleIso,
    staleIso,
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'gemini-3.8-flash', ?)`
  ).bind(
    mtgId,
    date,
    JSON.stringify({ studio_state: 'HOLD_FOR_PRODUCTION_RELEASE', production_plan_approved: false, model_generated: true }),
    staleIso,
  ).run();

  // Seed same-SHA COUNCIL_UNVERIFIED workday + DUAL_PROVIDERS_UNAVAILABLE failure (stalled 35m)
  const stuckWdId = `WD-${sha.slice(0, 8)}-20261215`;
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-STUCK', 'COUNCIL_UNVERIFIED', ?, ?, ?)`
  ).bind(
    `founder-live-workday:tamanina_space:${date}`,
    JSON.stringify({
      workday_id: stuckWdId,
      date,
      commit_sha: sha,
      scheduledMeeting: mtgId,
      kill_epoch: 0,
      youtube_channel_id: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
      receipt: null,
    }),
    staleIso,
    staleIso,
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'live_workday_council', 'tamanina_space', 'OMG-TRC-FAIL', 'FAILED', ?, ?, ?)`
  ).bind(
    `public-audience:public-workday:council:${stuckWdId}`,
    JSON.stringify({ status: 'DUAL_PROVIDERS_UNAVAILABLE', trace_id: 'OMG-TRC-FAIL' }),
    staleIso,
    staleIso,
  ).run();

  const dispatched = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('/dispatches')) {
      dispatched.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    if (u.includes('/runs?')) {
      // Simulate 1 active morning run (self!) during morning_council_preflight
      return Response.json({ workflow_runs: [{ id: 1, status: 'in_progress' }] });
    }
    return origFetch(url, init);
  };

  try {
    const env = {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      GITHUB_DISPATCH_TOKEN: 'ghp_test_token',
      GITHUB_WORKFLOW_REF: 'main',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    };

    // 1) morning_council_preflight with 1 active run (self) MUST NOT self-block recovery!
    const life = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId: 'tamanina_space',
      triggerSlot: 'morning_council_preflight',
      suppressProactiveTelegram: true,
      fetchImpl: globalThis.fetch,
    });
    assert.equal(life.workday_recovery?.ok, true, `Expected recovery ok, got: ${JSON.stringify(life.workday_recovery)}`);
    assert.equal(life.workday_recovery?.resumed, true);
    assert.equal(dispatched.length, 1);
    assert.equal(dispatched[0].inputs.public_workday_sha, sha);

    const updatedWd = await db.prepare(
      `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?`
    ).bind(`founder-live-workday:tamanina_space:${date}`).first();
    assert.equal(updatedWd.status, 'QUEUED');
    const parsedWd = JSON.parse(updatedWd.response_json);
    assert.equal(parsedWd.planning_resume_id, stuckWdId);
    assert.equal(parsedWd.planning_retry_count, 1);

    // 2) If kill_switch_active = 1, recovery MUST fail closed!
    await db.prepare(`UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'`).run();
    const blocked = await queueVerifiedFounderPublicWorkday(env, {
      updateId: Number(date.replaceAll('-', '')),
      commitSha: sha,
      scheduledMeeting: mtgId,
    });
    assert.equal(blocked.ok, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});
