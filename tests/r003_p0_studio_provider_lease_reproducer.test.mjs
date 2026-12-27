/**
 * P2Media R003 Stage 2 — Permanent P01-P10 & G09 Provider Policy, Fail-Closed Guards,
 * Transport Receipts, Ambiguous Timeout Accounting, Lease Fencing & Scoped Idempotency Suite
 * ===========================================================================================
 * Converted from the Stage 1 P0 reproducer into permanent behavioral acceptance gates.
 * Exercises REAL production code paths (`measuredRequest`, `freeRoute`, `studioCall`,
 * `checkpoint`, `deferStudioStep`, `executeDualReasoning`, `callEmergencyPaidSandBase`,
 * `reapStaleIdempotencyLocks`, `eligibleStudioRevision`, `claimIdempotencyKey`,
 * `completeIdempotencyKey`, `GET /api/memory`) plus `_r003-provider-policy.js` against
 * real SQLite D1 (`node:sqlite` + real migrations) and zero-live-egress fake transports.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  ensureOmegaTables,
} from '../functions/_omega-foundation.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { executeDualReasoning } from '../functions/_omega-dual-intelligence.js';
import {
  EMERGENCY_PAID_SANDBASE_MODEL,
  callEmergencyPaidSandBase,
  ensureEmergencySpendTable,
  getEmergencyPaidDailyStatus,
} from '../functions/_omega-paid-emergency.js';
import { reapStaleIdempotencyLocks } from '../functions/_omega-autonomous-institution.js';
import {
  classifyProviderFailureChain,
  computeBoundedRetryAfterMs,
  createLogicalOperationBudget,
  evaluateProviderCandidateRoutes,
  validateDispatchPermit,
} from '../functions/_r003-provider-policy.js';
import { checkpoint, deferStudioStep, studioCall } from '../functions/_studio-flight.js';
import { eligibleStudioRevision } from '../functions/_studio-remediation.js';
import { freeRoute, measuredRequest } from '../functions/_studio-transport.js';
import { onRequestGet as memoryGetHandler } from '../functions/api/memory.js';
import {
  REPO_ROOT,
  createDeterministicClock,
  createIsolatedD1,
  installNoLiveEgressGuard,
} from './helpers/r003_isolated_harness.mjs';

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

test('P01 (FIXED): Studio free SandBase 503 fails over to capped Paid Emergency, preserves freeRoute() lock, AND records transport receipt', async () => {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const claim = seedStudioWorkdayClaim(d1);

  assert.equal(freeRoute('https://api.sandbase.ai/v1/chat/completions', 'deepseek/deepseek-v4.1-flash:free', env), true);
  assert.equal(freeRoute('https://api.sandbase.ai/v1/chat/completions', EMERGENCY_PAID_SANDBASE_MODEL, env), false);

  const guard = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') {
        return new Response('Service Unavailable', { status: 503, headers: { 'Retry-After': '120' } });
      }
      if (body.model === EMERGENCY_PAID_SANDBASE_MODEL) {
        return Response.json({
          id: 'sb-paid-ok-01',
          model: EMERGENCY_PAID_SANDBASE_MODEL,
          choices: [{ message: { content: VALID_WRITER_JSON } }],
          usage: { prompt_tokens: 1100, completion_tokens: 450, total_tokens: 1550, cost_usd: 0.0032 },
        });
      }
    }
    return undefined;
  });

  try {
    const result = await measuredRequest(env, () =>
      studioCall(
        { db: d1.db, key: claim.key, owner: claim.owner, channel: claim.channel, step: 'writer', attempt: 1, interval: 60000 },
        (fetchImpl) =>
          executeDualReasoning(d1.db, env, {
            prompt: 'اكتب سكريبت قصير هادئ لقناة طمأنينة.',
            channelId: 'tamanina_space',
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            jsonMode: true,
            correlationId: claim.owner,
            fetchImpl,
            checkpointOnDualFailure: false,
          }),
      ),
    );

    assert.equal(result.ok, true);
    assert.equal(result.provider, 'sandbase_deepseek_paid_emergency');
    assert.equal(result.failover_triggered, true);
    assert.equal(result.cost_usd, 0.0032);

    const spendRow = d1.sql.prepare('SELECT status, actual_usd FROM omega_emergency_spend_ledger').get();
    assert.equal(spendRow.status, 'SETTLED');
    assert.equal(spendRow.actual_usd, 0.0032);

    // P0-A1 FIXED: BOTH free 503 AND authorized Paid egress are recorded in studio_transport_receipts
    const receipts = d1.sql.prepare('SELECT provider, model, http_status, cost_status FROM studio_transport_receipts ORDER BY position').all();
    assert.equal(receipts.filter((r) => r.model === 'deepseek/deepseek-v4.1-flash:free' && r.http_status === 503).length, 1);
    const paidReceipt = receipts.find((r) => r.provider === 'sandbase_paid_emergency' && r.model === EMERGENCY_PAID_SANDBASE_MODEL);
    assert.ok(paidReceipt, 'Authorized Paid SandBase egress MUST record a receipt in studio_transport_receipts');
    assert.equal(paidReceipt.http_status, 200);
    assert.equal(paidReceipt.cost_status, 'PROVIDER_REPORTED_PAID');
  } finally {
    guard.restore();
    d1.close();
  }
});

test('P02 (FIXED): Cap-exhausted Paid routes to $0 Gemini Backup with receipt, and D1 kill-switch read outage FAILS CLOSED with 0 paid calls', async () => {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db, { P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.01' });
  const claim = seedStudioWorkdayClaim(d1);
  const todayUtc = new Date().toISOString().slice(0, 10);
  d1.sql.prepare(`
    INSERT INTO omega_emergency_spend_ledger
      (id, day_utc, capability, channel_id, correlation_id, idempotency_key, model, estimated_usd, actual_usd, cost_source, status, response_id, created_at, updated_at)
    VALUES ('OMG-EMG-CAP', ?, 'live_workday_council', 'tamanina_space', 'C-CAP', 'emg:cap:1', ?, 0.01, 0.01, 'PROVIDER_REPORTED', 'SETTLED', 'resp-cap', datetime('now'), datetime('now'))
  `).run(todayUtc, EMERGENCY_PAID_SANDBASE_MODEL);

  let paidDispatchCount = 0;
  const guard1 = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') return new Response('Service Unavailable', { status: 503 });
      paidDispatchCount += 1;
      return new Response('should-not-hit-paid', { status: 500 });
    }
    if (url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/')) {
      return Response.json({
        responseId: 'gem-backup-ok-01',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: VALID_WRITER_JSON }] } }],
        usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 300, totalTokenCount: 1100 },
      });
    }
    return undefined;
  });

  try {
    const res = await measuredRequest(env, () =>
      studioCall(
        { db: d1.db, key: claim.key, owner: claim.owner, channel: claim.channel, step: 'writer', attempt: 1, interval: 60000 },
        (fetchImpl) =>
          executeDualReasoning(d1.db, env, {
            prompt: 'اكتب سكريبت هادئ.',
            channelId: 'tamanina_space',
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            jsonMode: true,
            correlationId: claim.owner,
            fetchImpl,
            checkpointOnDualFailure: false,
          }),
      ),
    );
    assert.equal(res.ok, true);
    assert.equal(res.provider, 'google_gemini_backup_free');
    assert.equal(res.cost_usd, 0);
    assert.equal(paidDispatchCount, 0);
    const gemReceipt = d1.sql.prepare("SELECT provider, http_status, cost_status FROM studio_transport_receipts WHERE provider='google_gemini_backup_free'").get();
    assert.ok(gemReceipt, 'Backup Gemini egress MUST also record a transport receipt');
    assert.equal(gemReceipt.cost_status, 'REPORTED_ZERO');
  } finally {
    guard1.restore();
    d1.close();
  }

  // P0-B1 FIXED: D1 read error on omega_control_state FAILS CLOSED (zero paid calls!)
  const d1Fault = await setupStudioProdD1({
    faultHooks: [
      { match: /SELECT\s+kill_switch_active,\s*omega_enabled\s+FROM\s+omega_control_state/i, error: new Error('D1_CONTROL_STATE_UNAVAILABLE') },
    ],
  });
  d1Fault.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1, omega_enabled = 0 WHERE id = 'global'");
  const envFault = makeStudioProdEnv(d1Fault.db);
  let paidCallsDuringDbError = 0;
  const guard2 = installNoLiveEgressGuard(async () => {
    paidCallsDuringDbError += 1;
    return new Response('should-never-egress', { status: 500 });
  });

  try {
    const denied = await callEmergencyPaidSandBase(d1Fault.db, envFault, {
      prompt: 'test fail-closed kill switch',
      channelId: 'tamanina_space',
      capability: 'production_workday_episode_release',
      correlationId: 'CORR-FAILCLOSED-1',
      idempotencyKey: 'emg:failclosed:1',
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.error_code, 'EMERGENCY_CONTROL_STATE_UNVERIFIED');
    assert.equal(paidCallsDuringDbError, 0, 'Unreadable kill-switch state MUST block paid egress completely');
  } finally {
    guard2.restore();
    d1Fault.close();
  }
});

test('P06 (FIXED): Paid SandBase timeout AFTER dispatch stays conservatively accounted as UNKNOWN_OUTCOME', async () => {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);

  const guard = installNoLiveEgressGuard(async (url) => {
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      throw new DOMException('Simulated post-dispatch timeout', 'TimeoutError');
    }
    return undefined;
  });

  try {
    const res = await callEmergencyPaidSandBase(d1.db, env, {
      prompt: 'اكتب سكريبت طويل',
      channelId: 'tamanina_space',
      capability: 'production_workday_episode_release',
      correlationId: 'CORR-TIMEOUT-1',
      idempotencyKey: 'emg:timeout:1',
      maxTimeoutMs: 12000,
    });
    assert.equal(res.ok, false);
    assert.equal(res.error_code, 'EMERGENCY_PAID_OUTCOME_UNKNOWN');
    assert.equal(res.ambiguous, true);

    const row = d1.sql.prepare("SELECT status, estimated_usd, actual_usd FROM omega_emergency_spend_ledger WHERE idempotency_key='emg:timeout:1'").get();
    assert.equal(row.status, 'UNKNOWN_OUTCOME');
    assert.equal(row.actual_usd, null);
    assert.ok(row.estimated_usd > 0);

    const daily = await getEmergencyPaidDailyStatus(d1.db, env);
    assert.equal(daily.spent_usd, row.estimated_usd, 'Ambiguous post-dispatch timeout MUST remain conservatively counted in daily spend');
    assert.equal(daily.calls, 1);
  } finally {
    guard.restore();
    d1.close();
  }
});

test('P08 (FIXED): D1 settlement/trace persistence failures surface explicitly (never masked as PROVIDER_HTTP_503) and missing CF_PAGES_COMMIT_SHA succeeds cleanly', async () => {
  // Part 1: Settlement D1 write failure MUST NOT return ok:true
  const d1Settle = await setupStudioProdD1({
    faultHooks: [{ match: /UPDATE\s+omega_emergency_spend_ledger\s+SET\s+status='SETTLED'/i, error: new Error('D1_SETTLE_WRITE_FAILED') }],
  });
  const envSettle = makeStudioProdEnv(d1Settle.db);
  const guard1 = installNoLiveEgressGuard(async (url) => {
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      return Response.json({
        id: 'sb-paid-settlefail-1',
        model: EMERGENCY_PAID_SANDBASE_MODEL,
        choices: [{ message: { content: VALID_WRITER_JSON } }],
        usage: { prompt_tokens: 900, completion_tokens: 300, total_tokens: 1200, cost_usd: 0.0025 },
      });
    }
    return undefined;
  });
  try {
    const res = await callEmergencyPaidSandBase(d1Settle.db, envSettle, {
      prompt: 'test settlement write failure',
      channelId: 'tamanina_space',
      capability: 'production_workday_episode_release',
      correlationId: 'CORR-SETTLE-FAIL',
      idempotencyKey: 'emg:settle-fail:1',
    });
    assert.equal(res.ok, false);
    assert.equal(res.error_code, 'EMERGENCY_PAID_SETTLEMENT_PERSISTENCE_FAILED');
    assert.equal(res.settlement_failed, true);
  } finally {
    guard1.restore();
    d1Settle.close();
  }

  // Part 2: Trace insert failure after Paid succeeds MUST surface DUAL_TRACE_PERSISTENCE_REQUIRED (NEVER collapsed to PROVIDER_HTTP_503!)
  const d1Trace = await setupStudioProdD1({
    faultHooks: [{ match: /INSERT\s+INTO\s+omega_execution_traces/i, error: new Error('D1_TRACE_WRITE_FAILED') }],
  });
  const envTrace = makeStudioProdEnv(d1Trace.db);
  const claim = seedStudioWorkdayClaim(d1Trace);
  const guard2 = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') return new Response('Service Unavailable', { status: 503 });
      if (body.model === EMERGENCY_PAID_SANDBASE_MODEL) {
        return Response.json({
          id: 'sb-paid-tracefail-1',
          model: EMERGENCY_PAID_SANDBASE_MODEL,
          choices: [{ message: { content: VALID_WRITER_JSON } }],
          usage: { prompt_tokens: 900, completion_tokens: 400, total_tokens: 1300, cost_usd: 0.0031 },
        });
      }
    }
    return undefined;
  });
  try {
    await assert.rejects(
      () =>
        measuredRequest(envTrace, () =>
          studioCall(
            { db: d1Trace.db, key: claim.key, owner: claim.owner, channel: claim.channel, step: 'writer', attempt: 1, interval: 60000 },
            (fetchImpl) =>
              executeDualReasoning(d1Trace.db, envTrace, {
                prompt: 'اكتب سكريبت هادئ.',
                channelId: 'tamanina_space',
                employeeId: 'AGT-04',
                capability: 'production_workday_episode_release',
                jsonMode: true,
                correlationId: claim.owner,
                fetchImpl,
                checkpointOnDualFailure: false,
              }),
          ),
        ),
      /DUAL_TRACE_PERSISTENCE_REQUIRED/,
      'studioCall MUST preserve DUAL_TRACE_PERSISTENCE_REQUIRED instead of collapsing to PROVIDER_HTTP_503',
    );
  } finally {
    guard2.restore();
    d1Trace.close();
  }

  // Part 3: P0-D3 FIXED — omitting CF_PAGES_COMMIT_SHA defaults operatingMode to 'LEGACY' and succeeds cleanly!
  const d1NoSha = await setupStudioProdD1();
  const envNoSha = makeStudioProdEnv(d1NoSha.db, { CF_PAGES_COMMIT_SHA: '' });
  const claimNoSha = seedStudioWorkdayClaim(d1NoSha, { owner: 'OMG-REL-NOSHA' });
  const guard3 = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') return new Response('Service Unavailable', { status: 503 });
      if (body.model === EMERGENCY_PAID_SANDBASE_MODEL) {
        return Response.json({
          id: 'sb-paid-nosha-1',
          model: EMERGENCY_PAID_SANDBASE_MODEL,
          choices: [{ message: { content: VALID_WRITER_JSON } }],
          usage: { prompt_tokens: 800, completion_tokens: 300, total_tokens: 1100, cost_usd: 0.0029 },
        });
      }
    }
    return undefined;
  });
  try {
    const res = await measuredRequest(envNoSha, () =>
      studioCall(
        { db: d1NoSha.db, key: claimNoSha.key, owner: claimNoSha.owner, channel: claimNoSha.channel, step: 'writer', attempt: 1, interval: 60000 },
        (fetchImpl) =>
          executeDualReasoning(d1NoSha.db, envNoSha, {
            prompt: 'اكتب سكريبت هادئ.',
            channelId: 'tamanina_space',
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            jsonMode: true,
            correlationId: claimNoSha.owner,
            fetchImpl,
            checkpointOnDualFailure: false,
          }),
      ),
    );
    assert.equal(res.ok, true);
    const trace = d1NoSha.sql.prepare('SELECT active_production_mode FROM omega_execution_traces LIMIT 1').get();
    assert.equal(trace.active_production_mode, 'LEGACY');
  } finally {
    guard3.restore();
    d1NoSha.close();
  }
});

test('P07 + C22 + Auth (FIXED): Stale Worker A is fenced BEFORE Paid dispatch, cross-tenant idempotency denied, and GET /api/memory requires auth', async () => {
  const clock = createDeterministicClock('2026-12-27T13:00:00.000Z');
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const claimA = seedStudioWorkdayClaim(d1, { owner: 'OMG-REL-WORKER-A', timestampIso: clock.nowIso() });

  let releaseWorkerAFreeCall;
  const workerAFreeBlocked = new Promise((resolve) => {
    releaseWorkerAFreeCall = resolve;
  });
  let workerAPaidCallsAfterFenceLost = 0;

  const guard = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') {
        await workerAFreeBlocked;
        return new Response('Service Unavailable', { status: 503 });
      }
      if (body.model === EMERGENCY_PAID_SANDBASE_MODEL) {
        workerAPaidCallsAfterFenceLost += 1;
        return new Response('stale-worker-must-not-call-paid', { status: 500 });
      }
    }
    return undefined;
  });

  let workerAPromise = null;
  try {
    workerAPromise = measuredRequest(env, () =>
      studioCall(
        { db: d1.db, key: claimA.key, owner: claimA.owner, channel: claimA.channel, step: 'writer', attempt: 1, timeout: 5000, interval: 60000 },
        (fetchImpl) =>
          executeDualReasoning(d1.db, env, {
            prompt: 'اكتب سكريبت هادئ.',
            channelId: 'tamanina_space',
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            jsonMode: true,
            correlationId: claimA.owner,
            fetchImpl,
            checkpointOnDualFailure: false,
          }),
      ),
    );

    await new Promise((r) => setTimeout(r, 25));

    const reapNowMs = Date.now() + 9 * 60 * 1000;
    const reapNowIso = new Date(reapNowMs).toISOString();
    const reaped = await reapStaleIdempotencyLocks(d1.db, {
      thresholdMinutes: 25,
      nowMs: reapNowMs,
      studioReleaseThresholdMinutes: 8,
    });
    assert.equal(reaped.reaped_count, 1);

    const afterReap = d1.sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key=?').get(claimA.key);
    assert.equal(eligibleStudioRevision(afterReap.status, JSON.parse(afterReap.response_json), 'primary', { allowPersistentTransient: true }), true);

    const ownerB = 'OMG-REL-WORKER-B';
    const reclaim = d1.sql.prepare(`
      UPDATE omega_idempotency_keys
         SET correlation_id = ?, status = 'IN_PROGRESS', updated_at = ?
       WHERE scope = 'studio_workday_release' AND idempotency_key = ? AND channel_id = 'tamanina_space' AND status = 'ABANDONED_STALE_LOCK'
    `).run(ownerB, reapNowIso, claimA.key);
    assert.equal(reclaim.changes, 1);

    releaseWorkerAFreeCall();
    await assert.rejects(() => workerAPromise, /REVISION_FENCE_LOST/);

    // P0-E1 FIXED: 0 Paid calls & $0 spend by stale Worker A!
    assert.equal(workerAPaidCallsAfterFenceLost, 0, 'Stale Worker A MUST be fenced BEFORE dispatching Paid fallback');
    assert.equal(d1.sql.prepare('SELECT COUNT(*) AS n FROM omega_emergency_spend_ledger').get().n, 0);

    const currentRow = d1.sql.prepare('SELECT correlation_id, status FROM omega_idempotency_keys WHERE idempotency_key=?').get(claimA.key);
    assert.equal(currentRow.correlation_id, ownerB);
    await assert.rejects(() => checkpoint(d1.db, claimA.key, claimA.owner, { stale: true }), /REVISION_FENCE_LOST/);
    assert.equal(await deferStudioStep({ db: d1.db, key: claimA.key, owner: claimA.owner }, { slot: 'primary' }, 'writer', 'PROVIDER_HTTP_503'), 'REVISION_FENCE_LOST');

    // C22 FIXED: cross-tenant claimIdempotencyKey denies foreign tenant; fenced completeIdempotencyKey rejects stale owner
    const c1 = await claimIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      scope: 'workday_task',
      channelId: 'tamanina_space',
      correlationId: 'CORR-TAM-1',
    });
    assert.equal(c1.claimed, true);

    const staleComplete = await completeIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      status: 'COMPLETED',
      response: { forged: true },
      channelId: 'tamanina_space',
      correlationId: 'CORR-STALE-OWNER',
    });
    assert.equal(staleComplete.ok, false);
    assert.equal(staleComplete.fenced, true);

    const validComplete = await completeIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      status: 'COMPLETED',
      response: { secret_tenant: 'tamanina_space' },
      channelId: 'tamanina_space',
      correlationId: 'CORR-TAM-1',
    });
    assert.equal(validComplete.ok, true);

    const foreignRead = await claimIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      scope: 'workday_task',
      channelId: 'zozo_crew',
      correlationId: 'CORR-ZOZO-1',
    });
    assert.equal(foreignRead.claimed, false);
    assert.equal(foreignRead.scope_denied, true);
    assert.equal(foreignRead.error_code, 'IDEMPOTENCY_CROSS_SCOPE_DENIED');
    assert.equal(foreignRead.response, null);

    // GET /api/memory MUST reject unauthenticated requests (401)
    const unauthMem = await memoryGetHandler({
      request: new Request('https://p2media-studio.pages.dev/api/memory?channel_id=tamanina_space'),
      env: { ...env, STUDIO_BRIDGE_KEY: 'secret-bridge-key' },
    });
    assert.equal(unauthMem.status, 401);
  } finally {
    releaseWorkerAFreeCall?.();
    await workerAPromise?.catch(() => {});
    guard.restore();
    d1.close();
  }
});

test('P03, P04, P05, P09, P10: Unified Provider Policy catalog, permit validation, Retry-After/cooldowns, cross-entrypoint parity, and shared logical budget', () => {
  const baseEnv = {
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20',
    SANDBASE_API_KEY: 'sb-key',
    GEMINI_API_KEY_BACKUP: 'gem-bkp',
  };

  // P03: Capability mismatch excludes SandBase for vision requests; permit rejects guessed model/origin
  const visionPlan = evaluateProviderCandidateRoutes({
    env: baseEnv,
    entrypoint: 'studio',
    capability: 'studio_final_av_qa',
    channelId: 'tamanina_space',
    requiredCapabilities: ['vision', 'json'],
    dailyPaidStatus: { cap_usd: 0.20, spent_usd: 0 },
  });
  assert.deepEqual(visionPlan.eligible.map((r) => r.route_id), ['google_gemini_backup_free']);
  assert.ok(visionPlan.skipped.some((s) => s.route_id === 'sandbase_deepseek_free' && s.reason.includes('CAPABILITY_MISMATCH:vision')));

  const permit = visionPlan.eligible[0];
  assert.equal(validateDispatchPermit({
    permit,
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent',
    method: 'POST',
    model: 'gemini-3.8-flash',
    requiredCapabilities: ['vision', 'json'],
  }).ok, true);
  assert.equal(validateDispatchPermit({
    permit,
    url: 'https://generativelanguage.googleapis.com/v1beta/models/unapproved-model:generateContent',
    method: 'POST',
    model: 'unapproved-model',
    requiredCapabilities: ['vision'],
  }).reason, 'PATH_PATTERN_MISMATCH:/v1beta/models/unapproved-model:generateContent');

  // P04: 429 Retry-After bounded within deadline + circuit breaker skips failing route
  const retryInfo = computeBoundedRetryAfterMs('120', { remainingDeadlineMs: 45000 });
  assert.equal(retryInfo.retry_after_ms, 120000);
  assert.equal(retryInfo.fits_within_deadline, false);

  const nowMs = 1_700_000_000_000;
  const cooledPlan = evaluateProviderCandidateRoutes({
    env: baseEnv,
    entrypoint: 'studio',
    capability: 'production_workday_episode_release',
    channelId: 'tamanina_space',
    requiredCapabilities: ['text', 'json'],
    dailyPaidStatus: { cap_usd: 0.20, spent_usd: 0 },
    routeHealthMap: {
      sandbase_deepseek_free: { cooldown_until_ms: nowMs + 120_000 },
      sandbase_deepseek_paid_emergency: { circuit_open: true, failure_class: 'PROVIDER_FAILURE' },
    },
    remainingDeadlineMs: 30_000,
    nowMs,
  });
  assert.deepEqual(cooledPlan.eligible.map((r) => r.route_id), ['google_gemini_backup_free']);
  assert.ok(cooledPlan.skipped.some((s) => s.route_id === 'sandbase_deepseek_free' && s.reason === 'COOLDOWN_EXCEEDS_DEADLINE'));

  // P05: All candidates unavailable -> clean typed denial (no guessed route)
  const exhausted = evaluateProviderCandidateRoutes({
    env: { ...baseEnv, SANDBASE_API_KEY: '', GEMINI_API_KEY_BACKUP: '' },
    entrypoint: 'studio',
    capability: 'production_workday_episode_release',
    channelId: 'tamanina_space',
    dailyPaidStatus: { cap_usd: 0.20, spent_usd: 0 },
  });
  assert.equal(exhausted.allowed, false);
  assert.equal(exhausted.deny_reason, 'ALL_ELIGIBLE_ROUTES_UNAVAILABLE');

  // P09: Identical authority and ordered routes across studio, workday, council, and recovery
  const orders = ['studio', 'workday', 'council', 'recovery'].map((ep) =>
    evaluateProviderCandidateRoutes({
      env: baseEnv,
      entrypoint: ep,
      capability: 'production_workday_episode_release',
      channelId: 'tamanina_space',
      requiredCapabilities: ['text', 'json'],
      dailyPaidStatus: { cap_usd: 0.20, spent_usd: 0 },
    }).eligible.map((r) => r.route_id),
  );
  for (const ord of orders) {
    assert.deepEqual(ord, ['sandbase_deepseek_free', 'sandbase_deepseek_paid_emergency', 'google_gemini_backup_free']);
  }

  // P10: Shared logical attempt budget enforces total & paid caps across nested retry/fallback/resume/review
  let clockMs = 1000;
  const budget = createLogicalOperationBudget({
    operationId: 'OP-STUDIO-1',
    maxTotalAttempts: 3,
    maxPaidAttempts: 1,
    deadlineMs: 60000,
    nowFn: () => clockMs,
  });
  assert.equal(budget.reserveAttempt({ stage: 'primary', routeId: 'sandbase_deepseek_free', routeClass: 'free' }).allowed, true);
  assert.equal(budget.reserveAttempt({ stage: 'fallback', routeId: 'sandbase_deepseek_paid_emergency', routeClass: 'paid_emergency' }).allowed, true);
  // Nested retry cannot acquire a second paid attempt
  assert.equal(
    budget.reserveAttempt({ stage: 'review_retry', routeId: 'sandbase_deepseek_paid_emergency', routeClass: 'paid_emergency' }).reason,
    'LOGICAL_PAID_ATTEMPT_BUDGET_EXHAUSTED',
  );
  assert.equal(budget.reserveAttempt({ stage: 'backup', routeId: 'google_gemini_backup_free', routeClass: 'backup_free' }).allowed, true);
  // Fourth attempt blocked by logical budget
  assert.equal(
    budget.reserveAttempt({ stage: 'resume', routeId: 'google_gemini_backup_free', routeClass: 'backup_free' }).reason,
    'LOGICAL_ATTEMPT_BUDGET_EXHAUSTED',
  );

  // Cause chain preserves storage/fence errors over earlier 503
  const classified = classifyProviderFailureChain([
    { stage: 'free', code: 'PROVIDER_HTTP_503' },
    { stage: 'paid_trace', code: 'DUAL_TRACE_PERSISTENCE_REQUIRED' },
  ]);
  assert.equal(classified.primary_code, 'DUAL_TRACE_PERSISTENCE_REQUIRED');
  assert.equal(classified.retryable, false);
});
