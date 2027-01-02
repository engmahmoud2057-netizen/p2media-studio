/**
 * R005 — Writer time budget, $1/day paid cap & per-lane scheduled requests.
 * Reproduces 2027-01-02: the Studio writer started late inside the shared heartbeat request, paid failover was
 * cut at ~10s or skipped with no recorded reason, and the daily cap was pinned at $0.25 in code.
 * Isolated SQLite D1 + fake transport only ($0.00, zero live egress).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import cronDispatcher, { OMEGA_HEARTBEAT_CRON } from '../cron_dispatcher/src/index.js';
import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { computePaidProbeTimeoutMs, executeDualReasoning } from '../functions/_omega-dual-intelligence.js';
import { runCloudflareHeartbeatSweep } from '../functions/_omega-autonomous-institution.js';
import {
  EMERGENCY_PAID_SANDBASE_MODEL,
  callEmergencyPaidSandBase,
  ensureEmergencySpendTable,
  resolveEmergencyDailyCapUsd,
} from '../functions/_omega-paid-emergency.js';
import { evaluateProviderCandidateRoutes } from '../functions/_r003-provider-policy.js';
import { FOUNDER_LIVE_SCOPE, founderLiveKey } from '../functions/_domain/orchestration/live-activation-policies.js';
import { studioCall } from '../functions/_studio-flight.js';
import { measuredRequest } from '../functions/_studio-transport.js';
import { cairoNow } from '../functions/_creator-core.js';
import { REPO_ROOT, createIsolatedD1, installNoLiveEgressGuard } from './helpers/r003_isolated_harness.mjs';

const PAID_OK = (text) => Response.json({
  id: 'sb-paid-r005', model: EMERGENCY_PAID_SANDBASE_MODEL,
  choices: [{ message: { content: text } }],
  usage: { prompt_tokens: 1100, completion_tokens: 450, total_tokens: 1550, cost_usd: 0.0032 },
});

const VALID_WRITER_JSON = JSON.stringify({
  release_decision: 'APPROVE',
  format: 'short',
  title_ar: 'سكينة القلب في لحظة الهدوء',
  script: {
    scenes: [
      { scene_role: 'hook', voiceover: 'في لحظة هدوء واحدة يتغير إيقاع يومك كله.' },
      { scene_role: 'body', voiceover: 'تأمل بسيط يعيد ترتيب أنفاسك وأفكارك بوضوح.' },
      { scene_role: 'close', voiceover: 'ابدأ الآن بدقيقة واحدة من السكون الصادق.' },
    ],
  },
  sharia_review: { passed: true, notes_ar: 'سليم ومتزن.' },
});

async function setupStudioProdD1({ faultHooks = [] } = {}) {
  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE IF NOT EXISTS creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER DEFAULT 1);
      CREATE TABLE IF NOT EXISTS creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, decision_json TEXT);
      CREATE TABLE IF NOT EXISTS creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, title_ar TEXT, script_json TEXT, publish_status TEXT, youtube_video_id TEXT);
    `,
    migrations: [
      '0010_omega_phase1_foundation.sql',
      { file: '0026_studio_integrity.sql', stripOrphanBackfill: true },
      '0027_r003_execution_ledger_foundation.sql',
    ],
    faultHooks,
  });
  d1.sql.exec(`
    INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1);
    INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0);
  `);
  await ensureOmegaTables(d1.db);
  await ensureLiveActivationTables(d1.db);
  await ensureEmergencySpendTable(d1.db);
  d1.sql.exec("UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0 WHERE id = 'global'");
  d1.sql.exec("INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 0, datetime('now'))");
  return d1;
}

function loadProdRuntimeBundleFromWrangler() {
  const toml = fs.readFileSync(path.join(REPO_ROOT, 'wrangler.toml'), 'utf8');
  const m = toml.match(/\[env\.production\.vars\][\s\S]*?P2MEDIA_RUNTIME_CONFIG_JSON\s*=\s*'([^']+)'/);
  assert.ok(m && m[1], 'wrangler.toml must define [env.production.vars] P2MEDIA_RUNTIME_CONFIG_JSON');
  return m[1];
}

function makeStudioProdEnv(db, overrides = {}) {
  const raw = {
    DB: db,
    CF_PAGES_COMMIT_SHA: '0ec341bf9eb89d7ca302efed856ad264797ffecd',
    P2MEDIA_RUNTIME_CONFIG_JSON: loadProdRuntimeBundleFromWrangler(),
    SANDBASE_API_KEY: 'sb-fixture-key-000',
    GEMINI_API_KEY_BACKUP: 'gem-backup-fixture-000',
    ...overrides,
  };
  return hydrateEnvConfig(raw);
}

function handleSandBaseCatalogFixture(url) {
  if (url === 'https://api.sandbase.ai/v1/models') {
    return Response.json({
      data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }],
    });
  }
  if (url === 'https://api.sandbase.ai/v1/models/deepseek/deepseek-v4.1-flash:free') {
    return Response.json({
      enabled: true,
      id: 'deepseek/deepseek-v4.1-flash:free',
      name: 'deepseek/deepseek-v4.1-flash:free',
      model_card: { prompt_token_price: '0', completion_token_price: '0' },
    });
  }
  return undefined;
}

function seedStudioWorkdayClaim(d1, {
  key = 'studio-workday-release:tamanina_space:2026-12-27:primary',
  owner = 'OMG-REL-WORKER-A',
  channel = 'tamanina_space',
  status = 'IN_PROGRESS',
  timestampIso = '2026-12-27T13:00:00.000Z',
} = {}) {
  const payload = JSON.stringify({
    slot: 'primary',
    attempts: 0,
    checkpoint: { resumeCount: 0 },
    code: 'STUDIO_STEP_INTERRUPTED',
  });
  d1.sql.prepare(`
    INSERT INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'studio_workday_release', ?, ?, ?, ?, ?, ?)
  `).run(key, channel, owner, status, payload, timestampIso, timestampIso);
  return { key, owner, channel };
}


function seedPaidSpend(d1, usd, status = 'SETTLED') {
  const now = new Date().toISOString();
  d1.sql.prepare(`INSERT INTO omega_emergency_spend_ledger
    (id, day_utc, capability, channel_id, correlation_id, idempotency_key, model, estimated_usd, actual_usd, cost_source, status, created_at, updated_at)
    VALUES (?, ?, 'live_workday_council', 'tamanina_space', 'C-SEED', ?, ?, ?, ?, 'PROVIDER_REPORTED', ?, ?, ?)`)
    .run(`SEED-${usd}`, now.slice(0, 10), `seed:${usd}`, EMERGENCY_PAID_SANDBASE_MODEL, usd, usd, status, now, now);
}

/** Runs the Studio writer exactly as production does, with `elapsedMs` of the 104s request already spent. */
async function runWriterAfter(t, elapsedMs, { paidSpentUsd = 0 } = {}) {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const claim = seedStudioWorkdayClaim(d1);
  if (paidSpentUsd) seedPaidSpend(d1, paidSpentUsd);
  const order = [];
  const guard = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const { model } = JSON.parse(init.body);
      if (model === EMERGENCY_PAID_SANDBASE_MODEL) { order.push('paid'); return PAID_OK(VALID_WRITER_JSON); }
      order.push('free');
      return new Response('Service Unavailable', { status: 503 });
    }
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      order.push('gemini_backup');
      return Response.json({
        responseId: 'gem-backup-r005',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: VALID_WRITER_JSON }] } }],
        usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 300, totalTokenCount: 1100 },
      });
    }
    return undefined;
  });
  const realNow = Date.now.bind(Date);
  let offset = 0;
  const clock = t.mock.method(Date, 'now', () => realNow() + offset);
  try {
    const result = await measuredRequest(env, () => {
      offset = elapsedMs;
      return studioCall(
        { db: d1.db, key: claim.key, owner: claim.owner, channel: claim.channel, step: 'writer', attempt: 1, interval: 60000 },
        (fetchImpl) => executeDualReasoning(d1.db, env, {
          prompt: 'اكتب سكريبت قصير هادئ.', channelId: 'tamanina_space', employeeId: 'AGT-04',
          capability: 'production_workday_episode_release', jsonMode: true, correlationId: claim.owner,
          fetchImpl, checkpointOnDualFailure: false,
        }),
      );
    });
    const skips = d1.sql.prepare("SELECT outcome, detail_json FROM omega_audit_log WHERE action='STUDIO_PAID_SKIPPED'").all()
      .map((r) => ({ outcome: r.outcome, ...JSON.parse(r.detail_json) }));
    return { result, order, skips };
  } finally {
    clock.mock.restore();
    guard.restore();
    d1.close();
  }
}

test('Founder cap: paid emergency honours $1.00/day everywhere, clamps above it, and stays conservative when unset', async () => {
  assert.equal(resolveEmergencyDailyCapUsd({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '1.00' }), 1);
  assert.equal(resolveEmergencyDailyCapUsd({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '9.99' }), 1, 'nothing may exceed $1/day');
  assert.equal(resolveEmergencyDailyCapUsd({}), 0.20, 'a lost config must not silently spend the full Founder cap');

  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  assert.equal(resolveEmergencyDailyCapUsd(env), 1, 'the deployed production bundle carries the $1 cap');
  const plan = evaluateProviderCandidateRoutes({
    env, entrypoint: 'studio', capability: 'production_workday_episode_release', channelId: 'tamanina_space',
    requiredCapabilities: ['text', 'json'], dailyPaidStatus: { cap_usd: 1, spent_usd: 0.6 },
  });
  assert.ok(plan.eligible.some((r) => r.route_id === 'sandbase_deepseek_paid_emergency'), 'the policy catalog must not re-clamp to $0.25');

  let paid = 0;
  const call = (key) => callEmergencyPaidSandBase(d1.db, env, {
    prompt: 'اكتب', capability: 'production_workday_episode_release', idempotencyKey: key,
    fetchImpl: async () => { paid += 1; return PAID_OK('{"ok":true}'); },
  });
  try {
    seedPaidSpend(d1, 0.6);
    assert.equal((await call('r005-a')).ok, true);
    seedPaidSpend(d1, 0.396);
    assert.equal((await call('r005-b')).error_code, 'EMERGENCY_DAILY_CAP_REACHED');
    assert.equal(paid, 1, 'the $1 fuse still blocks before any network call');
  } finally {
    d1.close();
  }
});

test('Paid probe is never dispatched with less time than a real writer call needs', (t) => {
  const now = 1_798_900_000_000;
  t.mock.method(Date, 'now', () => now);
  const studio = { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 45000, reserveForBackupMs: 42000, minProbeMs: 25000, minBackupMs: 12000 };
  const at = (elapsed) => computePaidProbeTimeoutMs({ start: now - elapsed }, studio);
  assert.equal(at(9000), 45000);
  assert.equal(at(52000), 25000, '52s left: previously cut at the 10s floor');
  assert.equal(at(62000), 25000, '42s left: previously skipped outright');
  assert.equal(at(67000), 25000);
  assert.equal(at(67001), 0, 'below 25s + 12s the paid call is skipped, never half-funded');
  for (let e = 0; e <= 104000; e += 500) assert.ok(at(e) === 0 || at(e) >= 25000, `elapsed ${e}`);
});

test('Writer reached at 62s of the request still gets its paid failover', async (t) => {
  const { result, order, skips } = await runWriterAfter(t, 62000);
  assert.equal(result.provider, 'sandbase_deepseek_paid_emergency');
  assert.ok(!order.includes('gemini_backup'));
  assert.deepEqual(skips, []);
});

test('A skipped or refused paid failover leaves a recorded reason and the free backup still writes', async (t) => {
  const late = await runWriterAfter(t, 72000);
  assert.equal(late.result.provider, 'google_gemini_backup_free');
  assert.ok(!late.order.includes('paid'));
  assert.equal(late.skips.length, 1);
  assert.equal(late.skips[0].outcome, 'PAID_WINDOW_TOO_SHORT');
  assert.ok(late.skips[0].remaining_ms > 0 && late.skips[0].remaining_ms < 37000);

  const capped = await runWriterAfter(t, 5000, { paidSpentUsd: 0.999 });
  assert.equal(capped.result.provider, 'google_gemini_backup_free');
  assert.deepEqual(capped.skips.map((s) => s.outcome), ['EMERGENCY_DAILY_CAP_REACHED']);
});

test('Heartbeat tick opens one request per production lane, and one failing lane never hides the others', async () => {
  const posts = [];
  const guard = installNoLiveEgressGuard(async (url, init) => {
    if (url !== 'https://fixture.local/api/company-ops') return new Response('', { status: 503 });
    const body = JSON.parse(init.body);
    posts.push(body);
    if (body.lane === 'workday') throw new Error('connection reset');
    return Response.json({ ok: true });
  });
  try {
    await cronDispatcher.scheduled(
      { cron: OMEGA_HEARTBEAT_CRON, scheduledTime: Date.UTC(2027, 0, 2, 8, 30) },
      { CREATOR_OS_BASE_URL: 'https://fixture.local', STUDIO_BRIDGE_KEY: 'test-bridge' },
    );
  } finally {
    guard.restore();
  }
  const sweep = posts.find((p) => p.action === 'cloudflare_heartbeat_sweep');
  assert.equal(sweep?.release_lanes_dispatched, true);
  assert.deepEqual(posts.filter((p) => p.action === 'production_release_lane').map((p) => p.lane).sort(), ['longform', 'workday']);
  assert.equal(posts.length, 3);
});

async function setupCompletedWorkday() {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const date = cairoNow().date;
  const now = new Date().toISOString();
  d1.sql.exec('ALTER TABLE creator_channels ADD COLUMN updated_at TEXT; ALTER TABLE creator_meetings ADD COLUMN meeting_date TEXT;');
  d1.sql.prepare('INSERT INTO creator_meetings (id, channel_id, meeting_date, decision_json) VALUES (?, ?, ?, ?)')
    .run(`CMTG-PUB:tamanina_space:${date}`, 'tamanina_space', date, '{}');
  d1.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'founder_live_workday', 'tamanina_space', 'WD-R005', 'COMPLETED', '{}', ?, ?)`)
    .run(`founder-live-workday:tamanina_space:${date}`, now, now);
  d1.sql.exec("UPDATE omega_activation_state SET p0_blockers_cleared = 1 WHERE id = 'global'");
  const { kill_epoch: killEpoch } = d1.sql.prepare("SELECT kill_epoch FROM omega_control_state WHERE id = 'global'").get();
  d1.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, ?, 'tamanina_space', 'LIVE-R005', 'FOUNDER_RISK_ACCEPTED', ?, ?, ?)`)
    .run(founderLiveKey(env.CF_PAGES_COMMIT_SHA), FOUNDER_LIVE_SCOPE,
      JSON.stringify({ commit_sha: env.CF_PAGES_COMMIT_SHA, actor: 'founder_authenticated', kill_epoch: killEpoch }), now, now);
  const releases = [];
  return { d1, env, date, releases, releaseWorkdayFn: async (_env, opts) => { releases.push(opts.slots); return { ok: true, released: [] }; } };
}

test('Writer runs in its own request: the sweep leaves it to the lane, the lane runs it, and an old scheduler keeps the old path', async () => {
  const guard = installNoLiveEgressGuard(async () => new Response('{}', { status: 503 }));
  const { runProductionReleaseLane } = await import('../functions/_application/institution/production-release-lane-use-case.js');
  try {
    const split = await setupCompletedWorkday();
    const hb = await runCloudflareHeartbeatSweep(split.env, { releaseWorkdayFn: split.releaseWorkdayFn, releaseLanesDispatched: true });
    assert.equal(hb.ok, true);
    assert.equal(split.releases.length, 0, 'the shared sweep must not spend its clock on the writer');
    assert.equal(hb.daily_longform_release?.status, 'RUNS_IN_OWN_REQUEST');

    const lane = await runProductionReleaseLane(split.env, { lane: 'workday', releaseWorkdayFn: split.releaseWorkdayFn });
    assert.equal(lane.ok, true);
    assert.equal(split.releases.length, 1);

    const long = await runProductionReleaseLane(split.env, { lane: 'longform', releaseWorkdayFn: split.releaseWorkdayFn });
    assert.equal(long.status, 'SHORTS_RELEASE_FIRST', 'long-form still waits while a Short slot is unreleased');
    assert.equal(split.releases.length, 1);
    split.d1.close();

    const legacy = await setupCompletedWorkday();
    await runCloudflareHeartbeatSweep(legacy.env, { releaseWorkdayFn: legacy.releaseWorkdayFn });
    assert.equal(legacy.releases.length, 1, 'either deploy order keeps releasing episodes');
    legacy.d1.close();
  } finally {
    guard.restore();
  }
});

test('Release lane fails closed on the kill switch, outside production and on an unknown lane', async () => {
  const { runProductionReleaseLane } = await import('../functions/_application/institution/production-release-lane-use-case.js');
  const s = await setupCompletedWorkday();
  const run = (env, lane = 'workday') => runProductionReleaseLane(env, { lane, releaseWorkdayFn: s.releaseWorkdayFn });
  assert.equal((await run(s.env, 'other')).status, 'UNKNOWN_RELEASE_LANE');
  assert.equal((await run({ ...s.env, P2MEDIA_RUNTIME_ENV: 'preview' })).status, 'PRODUCTION_ONLY');
  s.d1.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'");
  assert.equal((await run(s.env)).status, 'OMEGA_KILL_SWITCH_ACTIVE');
  assert.equal(s.releases.length, 0);
  s.d1.close();
});

test('Long-video review bridge: no audio is refused, and image-only reviewers are never asked', async () => {
  const { onRequestPost } = await import('../functions/api/vision-qa.js');
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db, { GEMINI_API_KEY: 'gem-fixture', STUDIO_BRIDGE_KEY: 'bridge-fixture' });
  const review = (body) => onRequestPost({
    env,
    request: new Request('https://fixture.local/api/vision-qa', {
      method: 'POST',
      headers: { Authorization: 'Bearer bridge-fixture', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'final_av_qa_fallback', channel_id: 'tamanina_space', episode_id: 'EP-LONG', qa_prompt: 'review',
        contact_sheet_base64: 'A'.repeat(800), requires_audio: true, ...body,
      }),
    }),
  });
  const sent = [];
  const guard = installNoLiveEgressGuard(async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.startsWith('https://generativelanguage.googleapis.com/')) {
      sent.push({ model: 'gemini', audio: body.contents[0].parts[1]?.inlineData?.mimeType });
      return new Response('{}', { status: 503 });
    }
    sent.push({ model: body.model, audio: body.messages[0].content[2]?.input_audio?.format });
    return PAID_OK(JSON.stringify({
      score: 93, verdict: 'PASS', lip_sync_ok: true, pronunciation_ok: true, captions_ok: true, issues_ar: [], summary_ar: 'ok',
    }));
  });
  try {
    assert.equal((await review({})).status, 400);
    assert.equal(sent.length, 0);
    const res = await (await review({ audio_wav_base64: 'B'.repeat(800), audio_mime_type: 'audio/mp3' })).json();
    assert.equal(res.status, 'SUCCESS');
    assert.equal(res.model, 'google/gemini-3.8-flash');
    assert.ok(sent.filter((c) => c.model === 'gemini').every((c) => c.audio === 'audio/mp3'));
    assert.deepEqual(sent.filter((c) => c.model !== 'gemini'), [{ model: 'google/gemini-3.8-flash', audio: 'mp3' }]);
    assert.equal(d1.sql.prepare("SELECT COUNT(*) AS n FROM omega_emergency_spend_ledger WHERE status='SETTLED'").get().n, 1, 'metered by the daily cap');
  } finally {
    guard.restore();
    d1.close();
  }
});
