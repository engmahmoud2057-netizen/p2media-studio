/**
 * P2Media R003 — Executable P0 Reproducer: Studio Free-Provider 503, Authorized Fallback,
 * Budget/Kill-Switch Boundaries, D1 Persistence Failures, and Stale Lease Expiry
 * ======================================================================================
 * Exercises REAL production code paths (`measuredRequest`, `freeRoute`, `studioCall`,
 * `checkpoint`, `deferStudioStep`, `executeDualReasoning`, `callEmergencyPaidSandBase`,
 * `reapStaleIdempotencyLocks`, `eligibleStudioRevision`, `claimIdempotencyKey`,
 * `completeIdempotencyKey`) against real SQLite D1 (`node:sqlite` + real migrations)
 * and zero-live-egress fake transports (`installNoLiveEgressGuard`).
 *
 * Purpose (Stage 1 -> Stage 2 Gate):
 *   1. Verify existing safety boundaries that MUST remain intact (freeRoute $0 lock,
 *      paused channel denial, daily paid cap fuse, studioCall/checkpoint CAS fencing).
 *   2. Deterministically reproduce exact P0 defects present at baseline SHA `f8a5b1c`
 *      so Stage 2 fixes each defect with permanent before/after behavioral proof.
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
import { checkpoint, deferStudioStep, studioCall } from '../functions/_studio-flight.js';
import { eligibleStudioRevision } from '../functions/_studio-remediation.js';
import { freeRoute, measuredRequest } from '../functions/_studio-transport.js';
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
    CF_PAGES_COMMIT_SHA: 'f8a5b1ca048272306d886b4aafb59f945ffdfb86',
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
      model_card: {
        prompt_token_price: '0',
        completion_token_price: '0',
      },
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

test('P0-A (P01): Studio free SandBase 503 fails over to capped Paid Emergency while preserving freeRoute() lock — reproduces missing transport receipt gap', async () => {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const claim = seedStudioWorkdayClaim(d1);

  // 1) Preserved boundary: _studio-transport.js freeRoute() strictly rejects paid SandBase models
  assert.equal(
    freeRoute('https://api.sandbase.ai/v1/chat/completions', 'deepseek/deepseek-v4.1-flash:free', env),
    true,
  );
  assert.equal(
    freeRoute('https://api.sandbase.ai/v1/chat/completions', EMERGENCY_PAID_SANDBASE_MODEL, env),
    false,
    'freeRoute() MUST reject non-:free SandBase models',
  );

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
        {
          db: d1.db,
          key: claim.key,
          owner: claim.owner,
          channel: claim.channel,
          step: 'writer',
          attempt: 1,
          interval: 60000,
        },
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

    // Spend ledger & execution trace recorded
    const spendRow = d1.sql.prepare('SELECT status, actual_usd, model FROM omega_emergency_spend_ledger').get();
    assert.equal(spendRow.status, 'SETTLED');
    assert.equal(spendRow.actual_usd, 0.0032);

    // P0 GAP REPRODUCED (Stage 2 target — R003 §4.1 / P01):
    // Because studioFallback strips studioCall's fetchImpl (__isStudioFreeTransport) and falls back
    // to raw globalThis.fetch, studio_transport_receipts records ONLY the free SandBase calls
    // (including the 503 inference call) and records ZERO transport receipt for the Paid SandBase egress.
    const transportReceipts = d1.sql.prepare('SELECT provider, model, http_status FROM studio_transport_receipts ORDER BY position').all();
    const free503Receipts = transportReceipts.filter(
      (r) => r.model === 'deepseek/deepseek-v4.1-flash:free' && r.http_status === 503,
    );
    const paidTransportReceipts = transportReceipts.filter((r) => r.model === EMERGENCY_PAID_SANDBASE_MODEL);
    assert.equal(free503Receipts.length, 1, 'Free 503 inference call is recorded in studio_transport_receipts');
    assert.equal(paidTransportReceipts.length, 0, 'P0-A1 REPRODUCED: paid fallback bypassed studio_transport_receipts');
    assert.equal(
      guard.calls.filter((c) => c.url === 'https://api.sandbase.ai/v1/chat/completions').length,
      2,
      'Exactly 2 chat completion calls occurred (1 free 503 + 1 paid 200)',
    );
  } finally {
    guard.restore();
    d1.close();
  }
});

test('P0-B (P02): Cap-exhausted Paid falls back to $0 Gemini Backup, paused channel stays blocked — reproduces fail-open kill switch on D1 error', async () => {
  // Part 1: Cap exhausted -> zero paid egress -> routes to $0 Google Gemini Backup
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
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') {
        return new Response('Service Unavailable', { status: 503 });
      }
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
    assert.equal(paidDispatchCount, 0, 'Cap-exhausted paid route MUST NOT make paid egress');
  } finally {
    guard1.restore();
    d1.close();
  }

  // Part 2: P0 DEFECT REPRODUCED (Stage 2 target — P02 / C24):
  // When D1 fails reading omega_control_state, callEmergencyPaidSandBase catches the DB error as null
  // and FAILS OPEN, dispatching a paid API call despite unreadable kill-switch state!
  const d1Fault = await setupStudioProdD1({
    faultHooks: [
      {
        match: /SELECT\s+kill_switch_active,\s*omega_enabled\s+FROM\s+omega_control_state/i,
        error: new Error('D1_CONTROL_STATE_UNAVAILABLE'),
      },
    ],
  });
  // Activate kill switch in DB (unreachable due to D1 outage during read)
  d1Fault.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1, omega_enabled = 0 WHERE id = 'global'");
  const envFault = makeStudioProdEnv(d1Fault.db);
  let paidCallsDuringKillSwitchDbError = 0;
  const guard2 = installNoLiveEgressGuard(async (url) => {
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      paidCallsDuringKillSwitchDbError += 1;
      return Response.json({
        id: 'sb-paid-failopen-01',
        model: EMERGENCY_PAID_SANDBASE_MODEL,
        choices: [{ message: { content: VALID_WRITER_JSON } }],
        usage: { prompt_tokens: 500, completion_tokens: 200, total_tokens: 700, cost_usd: 0.0021 },
      });
    }
    return undefined;
  });

  try {
    const leakedPaid = await callEmergencyPaidSandBase(d1Fault.db, envFault, {
      prompt: 'test fail-open kill switch',
      channelId: 'tamanina_space',
      capability: 'production_workday_episode_release',
      correlationId: 'CORR-FAILOPEN-1',
      idempotencyKey: 'emg:failopen:1',
    });
    assert.equal(
      leakedPaid.ok,
      true,
      'P0-B1 REPRODUCED: callEmergencyPaidSandBase failed OPEN on D1 kill-switch read error instead of failing closed',
    );
    assert.equal(paidCallsDuringKillSwitchDbError, 1);
  } finally {
    guard2.restore();
    d1Fault.close();
  }
});

test('P0-C (P06): Paid SandBase timeout AFTER dispatch resets conservative budget reservation to FAILED ($0)', async () => {
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  let dispatchedPaidRequests = 0;

  const guard = installNoLiveEgressGuard(async (url) => {
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      dispatchedPaidRequests += 1;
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
      maxTimeoutMs: 12000, // forces single attempt without second retry
    });
    assert.equal(res.ok, false);
    assert.equal(res.error_code, 'EMERGENCY_PAID_TRANSPORT_ERROR');
    assert.equal(dispatchedPaidRequests, 1);

    // P0 DEFECT REPRODUCED (Stage 2 target — P06):
    // Timeout after dispatch is AMBIGUOUS (provider may have billed), yet _omega-paid-emergency.js:397
    // sets status='FAILED' and actual_usd=0, clearing the conservative daily budget reservation!
    const row = d1.sql.prepare("SELECT status, actual_usd, cost_source FROM omega_emergency_spend_ledger WHERE idempotency_key='emg:timeout:1'").get();
    assert.equal(row.status, 'FAILED', 'P0-C1 REPRODUCED: ambiguous timeout marked FAILED instead of UNKNOWN_OUTCOME/RESERVED');
    assert.equal(row.actual_usd, 0);
    assert.equal(row.cost_source, 'TimeoutError');

    const daily = await getEmergencyPaidDailyStatus(d1.db, env);
    assert.equal(daily.spent_usd, 0, 'P0-C1 REPRODUCED: ambiguous paid timeout vanished from daily budget accounting');
  } finally {
    guard.restore();
    d1.close();
  }
});

test('P0-D (P08): D1 persistence failure after Paid succeeds — reproduces silent unsettled ledger and studioCall collapsing failure to PROVIDER_HTTP_503', async () => {
  // Part 1: D1 fails when settling omega_emergency_spend_ledger -> swallowed silently, returns ok=true
  const d1Settle = await setupStudioProdD1({
    faultHooks: [
      {
        match: /UPDATE\s+omega_emergency_spend_ledger\s+SET\s+status='SETTLED'/i,
        error: new Error('D1_SETTLE_WRITE_FAILED'),
      },
    ],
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
    assert.equal(res.ok, true, 'P0-D1 REPRODUCED: callEmergencyPaidSandBase swallowed D1 settlement error and returned ok:true');
    const row = d1Settle.sql.prepare("SELECT status, actual_usd FROM omega_emergency_spend_ledger WHERE idempotency_key='emg:settle-fail:1'").get();
    assert.equal(row.status, 'RESERVED', 'Ledger remained stuck in RESERVED despite ok:true return');
    assert.equal(row.actual_usd, null);
  } finally {
    guard1.restore();
    d1Settle.close();
  }

  // Part 2: D1 fails when writing omega_execution_traces after Paid succeeds ->
  // studioFallback returns DUAL_TRACE_PERSISTENCE_REQUIRED, and studioCall collapses it to PROVIDER_HTTP_503!
  const d1Trace = await setupStudioProdD1({
    faultHooks: [
      {
        match: /INSERT\s+INTO\s+omega_execution_traces/i,
        error: new Error('D1_TRACE_WRITE_FAILED'),
      },
    ],
  });
  const envTrace = makeStudioProdEnv(d1Trace.db);
  const claim = seedStudioWorkdayClaim(d1Trace);
  const guard2 = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') {
        return new Response('Service Unavailable', { status: 503 });
      }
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
      (err) => {
        // P0 DEFECT REPRODUCED (Stage 2 target — R003 §4.1 / P08):
        // Paid SandBase ALREADY SUCCEEDED & SETTLED ($0.0031), then D1 trace insert failed with
        // DUAL_TRACE_PERSISTENCE_REQUIRED — yet studioCall collapsed it into retryable PROVIDER_HTTP_503!
        assert.equal(err.message, 'PROVIDER_HTTP_503', 'P0-D2 REPRODUCED: D1 trace persistence failure collapsed into PROVIDER_HTTP_503');
        return true;
      },
    );
    const settledPaid = d1Trace.sql.prepare("SELECT status, actual_usd FROM omega_emergency_spend_ledger WHERE status='SETTLED'").get();
    assert.equal(settledPaid.actual_usd, 0.0031, 'Paid spend was already incurred before error got masked as 503');
  } finally {
    guard2.restore();
    d1Trace.close();
  }

  // Part 3: P0-D3 REPRODUCED (discovered live during Stage 1 execution):
  // In executeDualReasoning, getOmegaControlState(db) omits `operating_mode`, and studioFallback
  // passes `operatingMode: ctrl.operating_mode` WITHOUT `|| 'LEGACY'` (unlike primary path line 4301).
  // When CF_PAGES_COMMIT_SHA is absent, omega_execution_traces.active_production_mode NOT NULL rejects
  // NULL -> DUAL_TRACE_PERSISTENCE_REQUIRED -> collapsed by studioCall to PROVIDER_HTTP_503!
  const d1NoSha = await setupStudioProdD1();
  const envNoSha = makeStudioProdEnv(d1NoSha.db, { CF_PAGES_COMMIT_SHA: '' });
  const claimNoSha = seedStudioWorkdayClaim(d1NoSha, { owner: 'OMG-REL-NOSHA' });
  const guard3 = installNoLiveEgressGuard(async (url, init) => {
    const cat = handleSandBaseCatalogFixture(url);
    if (cat) return cat;
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      const body = JSON.parse(init.body);
      if (body.model === 'deepseek/deepseek-v4.1-flash:free') {
        return new Response('Service Unavailable', { status: 503 });
      }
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
    await assert.rejects(
      () =>
        measuredRequest(envNoSha, () =>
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
        ),
      /PROVIDER_HTTP_503/,
      'P0-D3 REPRODUCED: missing CF_PAGES_COMMIT_SHA causes studioFallback NULL operating_mode -> NOT NULL fail -> masked as 503',
    );
    assert.equal(
      d1NoSha.sql.prepare("SELECT COUNT(*) AS n FROM omega_emergency_spend_ledger WHERE status='SETTLED'").get().n,
      1,
      'Paid spend was settled before NULL operating_mode trace write failed',
    );
  } finally {
    guard3.restore();
    d1NoSha.close();
  }
});

test('P0-E (P07 + C22): Stale lease reaped at 8m and reclaimed by Worker B — reproduces pre-fence Paid egress by stale Worker A & unfenced legacy completeIdempotencyKey', async () => {
  const clock = createDeterministicClock('2026-12-27T13:00:00.000Z');
  const d1 = await setupStudioProdD1();
  const env = makeStudioProdEnv(d1.db);
  const claimA = seedStudioWorkdayClaim(d1, {
    owner: 'OMG-REL-WORKER-A',
    timestampIso: clock.nowIso(),
  });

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
        return Response.json({
          id: 'sb-stale-worker-a-paid',
          model: EMERGENCY_PAID_SANDBASE_MODEL,
          choices: [{ message: { content: VALID_WRITER_JSON } }],
          usage: { prompt_tokens: 1000, completion_tokens: 400, total_tokens: 1400, cost_usd: 0.0034 },
        });
      }
    }
    return undefined;
  });

  let workerAPromise = null;
  try {
    // 1) Worker A starts studioCall; its free SandBase request stalls
    workerAPromise = measuredRequest(env, () =>
      studioCall(
        {
          db: d1.db,
          key: claimA.key,
          owner: claimA.owner,
          channel: claimA.channel,
          step: 'writer',
          attempt: 1,
          timeout: 5000,
          interval: 60000,
        },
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

    // Wait microtasks so Worker A has logged LLM_CALL_STARTED and entered free SandBase fetch
    await new Promise((r) => setTimeout(r, 25));

    // 2) Advance 9 minutes past studioCall's LLM_CALL_STARTED timestamp -> Heartbeat reaps Worker A's stale lock (8m TTL)
    const reapNowMs = Date.now() + 9 * 60 * 1000;
    const reapNowIso = new Date(reapNowMs).toISOString();
    const reaped = await reapStaleIdempotencyLocks(d1.db, {
      thresholdMinutes: 25,
      nowMs: reapNowMs,
      studioReleaseThresholdMinutes: 8,
    });
    assert.equal(reaped.reaped_count, 1);
    assert.deepEqual(reaped.reaped_keys, [claimA.key]);

    const afterReap = d1.sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key=?').get(claimA.key);
    assert.equal(afterReap.status, 'ABANDONED_STALE_LOCK');
    assert.equal(
      eligibleStudioRevision(afterReap.status, JSON.parse(afterReap.response_json), 'primary', { allowPersistentTransient: true }),
      true,
      'Reaped ABANDONED_STALE_LOCK slot must be reclaimable by Worker B',
    );

    // 3) Worker B reclaims the slot via CAS with its own owner fencing token
    const ownerB = 'OMG-REL-WORKER-B';
    const reclaim = d1.sql.prepare(`
      UPDATE omega_idempotency_keys
         SET correlation_id = ?, status = 'IN_PROGRESS', updated_at = ?
       WHERE scope = 'studio_workday_release' AND idempotency_key = ? AND channel_id = 'tamanina_space' AND status = 'ABANDONED_STALE_LOCK'
    `).run(ownerB, reapNowIso, claimA.key);
    assert.equal(reclaim.changes, 1);

    // 4) Unblock stale Worker A's free 503 response
    releaseWorkerAFreeCall();

    // Preserved fence: studioCall's final event('LLM_CALL_COMPLETED') catches REVISION_FENCE_LOST
    // and does NOT overwrite Worker B's claim!
    await assert.rejects(() => workerAPromise, /REVISION_FENCE_LOST/);

    // P0 DEFECT REPRODUCED (Stage 2 target — P07):
    // Even though Worker A's lease was ALREADY reaped & reclaimed by Worker B BEFORE fallback,
    // stale Worker A STILL dispatched a Paid SandBase HTTP call and spent $0.0034 before fencing!
    assert.equal(
      workerAPaidCallsAfterFenceLost,
      1,
      'P0-E1 REPRODUCED: stale Worker A dispatched Paid SandBase call AFTER losing its lease to Worker B',
    );
    assert.equal(
      d1.sql.prepare("SELECT COUNT(*) AS n FROM omega_emergency_spend_ledger WHERE correlation_id='OMG-REL-WORKER-A' AND status='SETTLED'").get().n,
      1,
    );

    // Verify Worker B's claim row was NOT overwritten by Worker A, and checkpoint()/deferStudioStep() fence Worker A
    const currentRow = d1.sql.prepare('SELECT correlation_id, status FROM omega_idempotency_keys WHERE idempotency_key=?').get(claimA.key);
    assert.equal(currentRow.correlation_id, ownerB);
    assert.equal(currentRow.status, 'IN_PROGRESS');
    await assert.rejects(
      () => checkpoint(d1.db, claimA.key, claimA.owner, { stale: true }),
      /REVISION_FENCE_LOST/,
    );
    assert.equal(
      await deferStudioStep({ db: d1.db, key: claimA.key, owner: claimA.owner }, { slot: 'primary' }, 'writer', 'PROVIDER_HTTP_503'),
      'REVISION_FENCE_LOST',
    );

    // 5) P0 DEFECT REPRODUCED (Stage 2 target — C22 in _omega-foundation.js):
    // Generic claimIdempotencyKey lacks tenant/channel scope, and completeIdempotencyKey lacks fence check!
    const c1 = await claimIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      scope: 'workday_task',
      channelId: 'tamanina_space',
      correlationId: 'CORR-TAM-1',
    });
    assert.equal(c1.claimed, true);
    await completeIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      status: 'COMPLETED',
      response: { secret_tenant: 'tamanina_space', data: 'tamanina_only' },
    });

    const foreignRead = await claimIdempotencyKey(d1.db, {
      idempotencyKey: 'shared-op-key-1',
      scope: 'workday_task',
      channelId: 'zozo_crew',
      correlationId: 'CORR-ZOZO-1',
    });
    assert.equal(foreignRead.duplicate, true);
    assert.equal(
      foreignRead.response?.secret_tenant,
      'tamanina_space',
      'P0-E2 REPRODUCED (C22): cross-tenant claimIdempotencyKey leaked tamanina_space response to zozo_crew',
    );
  } finally {
    releaseWorkerAFreeCall?.();
    await workerAPromise?.catch(() => {});
    guard.restore();
    d1.close();
  }
});
