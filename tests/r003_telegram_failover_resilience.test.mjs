/**
 * P2Media R003 Senior Regression & Edge-Case Suite — Telegram Multi-Provider Failover Resilience
 * ==============================================================================================
 * Reproduces the exact Dec 27 20:45–20:50 Cairo live Telegram production incidents
 * (`OMG-TRC-D246037F` / `BACKUP_GEMINI_EMERGENCY_EXHAUSTED`) and locks every edge case:
 *   1. Multi-model + multi-key (k1/k2) interactive pacing under tight post-tool Worker budgets
 *   2. Key quota/auth isolation (`429`/`401`/`403`/`KEY_INVALID` skips exhausted key immediately)
 *   3. Degraded SandBase Free skip-under-pressure vs self-healing probe on fresh requests
 *   4. Paid Emergency fast `thinkingLevel='none'` + singleAttempt + >=28s Gemini Backup reserve
 *   5. Exact 45-second Studio Release/Review emergency window preserved (zero regression)
 *   6. Truthful, retryable failure classification (no misleading DEEPSEEK_TEXT_POOL_UNAVAILABLE)
 *   7. Kill-switch and D1-outage fail-closed guarantees (zero unauthorized spend or network egress)
 *   8. Zero duplicate tool replay via `PRIVATE_RETRYABLE_REJECTION` + honest partial-delivery text
 *   9. Zero raw secret leakage in diagnostics or audit details
 *  10. Strict strong-provider mode (`P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY=true`) zero Workers AI
 *
 * 100% offline ($0.00): isolated in-memory SQLite D1 + fake fetch transports only.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { measuredRequest, requestContext } from '../functions/_studio-transport.js';
import {
  planBackupGeminiEmergencyAttempts,
  shouldSkipDegradedSandBaseFreeForTelegram,
  resolveTelegramPaidEmergencyPlan,
  classifyPrivateTelegramExhaustionReason,
} from '../functions/_domain/provider/dual-routing-policies.js';
import {
  callBackupGeminiEmergency,
  runPrivateTelegramGemini,
} from '../functions/_omega-dual-intelligence.js';
import { PRIVATE_RETRYABLE_REJECTION } from '../functions/_domain/telegram/telegram-policies.js';
import { buildVerifiedPartialDeliveryReply } from '../functions/_omega-synthesis-recovery.js';

function makeOfflineD1({ killSwitch = 0, omegaEnabled = 1, degradedSandBase = false, degradedMinutesAgo = 1 } = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_control_state (
      id TEXT PRIMARY KEY,
      omega_enabled INTEGER DEFAULT 1,
      kill_switch_active INTEGER DEFAULT 0,
      kill_epoch INTEGER DEFAULT 0
    );
    CREATE TABLE omega_provider_health (
      provider TEXT PRIMARY KEY,
      status TEXT,
      cooldown_until TEXT,
      consecutive_failures INTEGER DEFAULT 0,
      last_error_code TEXT,
      last_error TEXT,
      last_success_at TEXT,
      updated_at TEXT
    );
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT,
      action TEXT,
      channel_id TEXT,
      correlation_id TEXT,
      outcome TEXT,
      detail_json TEXT,
      created_at TEXT
    );
    CREATE TABLE omega_deepseek_quota_daily (
      usage_key TEXT PRIMARY KEY,
      provider TEXT,
      day_utc TEXT,
      requests_count INTEGER DEFAULT 0,
      tokens_total INTEGER DEFAULT 0,
      avg_latency_ms REAL DEFAULT 0,
      rate_limited_count INTEGER DEFAULT 0,
      last_status INTEGER,
      last_error_code TEXT,
      updated_at TEXT
    );
    CREATE TABLE omega_deepseek_quota_reservations (
      usage_key TEXT PRIMARY KEY,
      requests_reserved INTEGER DEFAULT 0
    );
    CREATE TABLE omega_emergency_spend_ledger (
      id TEXT PRIMARY KEY,
      day_utc TEXT NOT NULL,
      capability TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      idempotency_key TEXT UNIQUE NOT NULL,
      model TEXT NOT NULL,
      estimated_usd REAL NOT NULL,
      actual_usd REAL,
      cost_source TEXT,
      status TEXT NOT NULL,
      response_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  sql.prepare(`INSERT INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch) VALUES ('global', ?, ?, 0)`)
    .run(omegaEnabled, killSwitch);

  if (degradedSandBase) {
    const updatedIso = new Date(Date.now() - degradedMinutesAgo * 60 * 1000).toISOString();
    for (const p of ['deepseek_free', 'sandbase']) {
      sql.prepare(`INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, last_error, last_success_at, updated_at)
        VALUES (?, 'DEGRADED', NULL, 3, 'SANDBASE_REQUEST_ERROR', 'sandbase_timeout_or_abort', NULL, ?)`)
        .run(p, updatedIso);
    }
  }

  const DB = {
    async exec(q) { sql.exec(q); return { count: 1 }; },
    async batch(stmts) { return Promise.all(stmts.map((s) => s.run())); },
    prepare(query) {
      let bound = [];
      const stmt = {
        bind(...args) { bound = args; return stmt; },
        async first() { return sql.prepare(query).get(...bound) || null; },
        async all() { return { results: sql.prepare(query).all(...bound) }; },
        async run() {
          const info = sql.prepare(query).run(...bound);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
      return stmt;
    },
  };
  return { DB, sql };
}

function makeProdTelegramEnv(DB, extra = {}) {
  return {
    DB,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_COMPLEXITY_ROUTER_ENABLED: 'true',
    P2MEDIA_COGNITIVE_POLICY_ENFORCED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20',
    P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
    P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED: 'true',
    SANDBASE_API_KEY: 'sb_fake_test_key_do_not_leak',
    GEMINI_API_KEY: 'gem_primary_vision_only_never_touch',
    GEMINI_API_KEY_BACKUP: 'gem_backup_k1_secret_value',
    GEMINI_API_KEY_BACKUP_2: 'gem_backup_k2_secret_value',
    ...extra,
  };
}

function makeGeminiOkResponse(text, responseId = 'gem-ok-resp-1') {
  return new Response(JSON.stringify({
    responseId,
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 180, candidatesTokenCount: 95, totalTokenCount: 275 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('Edge Case 1 (OMG-TRC-D246037F exact repro): 50s elapsed after live tools + Paid timeout + k1:3.8 timeout -> rotates cleanly to k2:3.7-flash (thinking=none) at $0.00', async () => {
  const { DB, sql } = makeOfflineD1({ degradedSandBase: true, degradedMinutesAgo: 1 });
  const env = makeProdTelegramEnv(DB);
  const calls = [];

  const res = await measuredRequest(env, async () => {
    requestContext().start = Date.now() - 50000; // 54s left (exact Dec 27 20:45:44 state after 3 live tools!)
    return runPrivateTelegramGemini(env, 'حلّل أداء القناة من الأرقام الموثّقة.', {
      channelId: 'tamanina_space',
      correlationId: 'OMG-TG-REPRO-1',
      employeeId: 'AGT-03',
      thinking: 'adaptive',
      fetchImpl: async (url, init) => {
        const u = String(url);
        const body = init?.body ? JSON.parse(init.body) : null;
        const apiKey = init?.headers?.['x-goog-api-key'] || null;
        calls.push({ url: u, apiKey, body });

        // Primary Gemini key MUST NEVER be touched in GEMINI_VISION_ONLY mode
        assert.notEqual(apiKey, env.GEMINI_API_KEY, 'Primary vision-only GEMINI_API_KEY must NEVER be touched');

        if (u.includes('api.sandbase.ai')) {
          const err = new Error('SandBase congested timeout');
          err.name = 'TimeoutError';
          throw err;
        }
        if (u.includes('gemini-3.8-flash') && apiKey === env.GEMINI_API_KEY_BACKUP) {
          const err = new Error('k1 gemini-3.8-flash stalled');
          err.name = 'TimeoutError';
          throw err;
        }
        if (u.includes('gemini-3.7-flash') && apiKey === env.GEMINI_API_KEY_BACKUP_2) {
          return makeGeminiOkResponse(
            JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'تحليل سلمى الكامل من الأرقام الموثّقة جاهز.' }),
            'gem-k2-37-rescued',
          );
        }
        return new Response('unexpected', { status: 500 });
      },
    });
  });

  assert.equal(res.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(res.metadata?.provider, 'google_gemini_backup_free');
  assert.equal(res.metadata?.model, 'gemini-3.7-flash');
  assert.equal(res.metadata?.cost_usd, 0);

  // Degraded SandBase Free was skipped under <62s budget (zero wasted 24s free stall!)
  const sandbaseFreeCalls = calls.filter((c) => c.url.includes('api.sandbase.ai') && c.body?.model?.endsWith(':free'));
  assert.equal(sandbaseFreeCalls.length, 0, 'Recently degraded SandBase Free must be skipped when <62s remain');

  // Paid Emergency ran SINGLE attempt with reasoning_effort='none' (no 2nd paid retry!)
  const paidCalls = calls.filter((c) => c.url.includes('api.sandbase.ai') && c.body?.model === 'deepseek/deepseek-v4.1-flash');
  assert.equal(paidCalls.length, 1, 'Paid Emergency must be singleAttempt when Gemini Backup is queued behind it');
  assert.equal(paidCalls[0].body?.reasoning_effort, 'none', 'Paid Emergency must use reasoning_effort=none after degraded/tight Telegram budget');

  // Gemini Backup tried k1:3.8 (without thinkingConfig!) then immediately rotated to k2:3.7 (without thinkingConfig!)
  const gemCalls = calls.filter((c) => c.url.includes('generativelanguage.googleapis.com'));
  assert.equal(gemCalls.length, 2);
  assert.match(gemCalls[0].url, /gemini-3\.8-flash/);
  assert.equal(gemCalls[0].apiKey, env.GEMINI_API_KEY_BACKUP);
  assert.equal(gemCalls[0].body?.generationConfig?.thinkingConfig, undefined, 'Interactive Telegram Flash omits slow thinkingConfig under <48s');
  assert.match(gemCalls[1].url, /gemini-3\.7-flash/);
  assert.equal(gemCalls[1].apiKey, env.GEMINI_API_KEY_BACKUP_2);
  assert.equal(gemCalls[1].body?.generationConfig?.thinkingConfig, undefined);
  sql.close();
});

test('Edge Case 2 (Dec 27 20:50:11 repro): k1:3.8 HTTP 503 + k2:3.7 TimeoutError -> rolls over to k1:3.6-flash and succeeds', async () => {
  const { DB, sql } = makeOfflineD1();
  const env = makeProdTelegramEnv(DB);
  const attempts = [];

  const res = await measuredRequest(env, async () => {
    requestContext().start = Date.now() - 60000; // 44s left
    return callBackupGeminiEmergency(DB, env, {
      prompt: 'لخّص نتائج فحص السكربت',
      capability: 'private_telegram_conversation',
      jsonMode: true,
      fetchImpl: async (url, init) => {
        const model = String(url).match(/models\/([^:]+):/)?.[1];
        const keyTag = init.headers['x-goog-api-key'] === env.GEMINI_API_KEY_BACKUP ? 'k1' : 'k2';
        attempts.push(`${keyTag}:${model}`);
        if (keyTag === 'k1' && model === 'gemini-3.8-flash') {
          return new Response('overloaded', { status: 503 });
        }
        if (keyTag === 'k2' && model === 'gemini-3.7-flash') {
          const err = new Error('timed out');
          err.name = 'TimeoutError';
          throw err;
        }
        if (keyTag === 'k1' && model === 'gemini-3.6-flash') {
          return makeGeminiOkResponse('{"intent":"DIRECT_ANSWER","answer":"الخلاصة وصلت من 3.6 بنجاح."}');
        }
        return new Response('err', { status: 503 });
      },
    });
  });

  assert.equal(res?.ok, true);
  assert.equal(res?.model, 'gemini-3.6-flash');
  assert.deepEqual(attempts, ['k1:gemini-3.8-flash', 'k2:gemini-3.7-flash', 'k1:gemini-3.6-flash']);
  sql.close();
});

test('Edge Case 3 (Key Quota/Auth Exhaustion): HTTP 429 on k1 permanently skips all remaining k1 pairs and rotates exclusively to k2', async () => {
  const { DB, sql } = makeOfflineD1();
  const env = makeProdTelegramEnv(DB);
  const attempts = [];

  const res = await measuredRequest(env, async () => {
    requestContext().start = Date.now() - 52000;
    return callBackupGeminiEmergency(DB, env, {
      prompt: 'اختبار تدوير المفاتيح عند 429',
      capability: 'private_telegram_conversation',
      jsonMode: true,
      fetchImpl: async (url, init) => {
        const model = String(url).match(/models\/([^:]+):/)?.[1];
        const keyTag = init.headers['x-goog-api-key'] === env.GEMINI_API_KEY_BACKUP ? 'k1' : 'k2';
        attempts.push(`${keyTag}:${model}`);
        if (keyTag === 'k1') return new Response('quota exceeded', { status: 429 });
        if (keyTag === 'k2' && model === 'gemini-3.7-flash') return new Response('busy', { status: 503 });
        if (keyTag === 'k2' && model === 'gemini-3.8-flash') {
          return makeGeminiOkResponse('{"intent":"DIRECT_ANSWER","answer":"نجح على المفتاح الاحتياطي التاني k2!"}');
        }
        return new Response('err', { status: 503 });
      },
    });
  });

  assert.equal(res?.ok, true);
  assert.equal(res?.model, 'gemini-3.8-flash');
  // k1 MUST NEVER appear again after HTTP 429 (skips k1:3.6-flash directly to k2:3.8-flash!)
  assert.deepEqual(attempts, ['k1:gemini-3.8-flash', 'k2:gemini-3.7-flash', 'k2:gemini-3.8-flash']);
  sql.close();
});

test('Edge Case 4 (Degraded SandBase Free Policy): skips under <62s pressure, probes with 12s cap when fresh (>=62s), resets when stale (>10m)', () => {
  const now = 1798390000000;
  const freshDegraded = {
    status: 'DEGRADED',
    consecutive_failures: 3,
    updated_at: new Date(now - 2 * 60 * 1000).toISOString(),
  };
  const staleDegraded = {
    status: 'DEGRADED',
    consecutive_failures: 3,
    updated_at: new Date(now - 15 * 60 * 1000).toISOString(),
  };

  // Under <42s always skip for reserve regardless of health
  assert.deepEqual(
    shouldSkipDegradedSandBaseFreeForTelegram({ remMs: 38000, dsHealth: { status: 'HEALTHY', consecutive_failures: 0 }, hasBackup: true, nowMs: now }),
    { skip: true, reason: 'SANDBASE_SKIPPED_RESERVE_BUDGET', timeoutCapMs: null },
  );

  // Recently DEGRADED + post-tool budget (54s left) -> skip slow free SandBase
  assert.deepEqual(
    shouldSkipDegradedSandBaseFreeForTelegram({ remMs: 54000, dsHealth: freshDegraded, hasBackup: true, nowMs: now }),
    { skip: true, reason: 'SANDBASE_DEGRADED_SKIPPED_FOR_BACKUP', timeoutCapMs: null },
  );

  // Recently DEGRADED + fresh request (92s left) -> STILL probe with fast 12s cap for self-healing!
  assert.deepEqual(
    shouldSkipDegradedSandBaseFreeForTelegram({ remMs: 92000, dsHealth: freshDegraded, hasBackup: true, nowMs: now }),
    { skip: false, reason: null, timeoutCapMs: 12000 },
  );

  // Stale DEGRADED (>10m ago) + 54s left -> NOT skipped permanently
  assert.deepEqual(
    shouldSkipDegradedSandBaseFreeForTelegram({ remMs: 54000, dsHealth: staleDegraded, hasBackup: true, nowMs: now }),
    { skip: false, reason: null, timeoutCapMs: null },
  );

  // No backup -> never skip
  assert.deepEqual(
    shouldSkipDegradedSandBaseFreeForTelegram({ remMs: 30000, dsHealth: freshDegraded, hasBackup: false, nowMs: now }),
    { skip: false, reason: null, timeoutCapMs: null },
  );
});

test('Edge Case 5 (Studio 45s Window & Non-Strict Council Zero Regression): Studio preserves exact 45000ms cap, non-strict Council preserves maxTimeouts=1', () => {
  const studioPlan = planBackupGeminiEmergencyAttempts({
    capability: 'production_workday_episode_release',
    budgetLeftMs: 60000,
    strictStrongOnly: true,
    backupKeyCount: 2,
  });
  assert.equal(studioPlan.computeAttemptTimeoutMs(60000, 'gemini-3.8-flash'), 45000, 'Studio 45s emergency window MUST stay intact');
  assert.equal(studioPlan.maxTimeouts, 2);
  assert.equal(studioPlan.minRemAfterTimeoutMs, 14000);
  assert.equal(studioPlan.attempts[0].model, 'gemini-3.8-flash');

  const nonStrictCouncil = planBackupGeminiEmergencyAttempts({
    capability: '',
    budgetLeftMs: 70000,
    strictStrongOnly: false,
    backupKeyCount: 2,
  });
  assert.equal(nonStrictCouncil.maxTimeouts, 1, 'Non-strict Council must break after 1 timeout to preserve Workers AI window');
  assert.equal(nonStrictCouncil.attempts[0].model, 'gemini-4-hydrogen');

  // Telegram pacing splits 36s remaining across >=2 independent attempts (~15s each) instead of burning all 36s on 1 call!
  const tgPlan = planBackupGeminiEmergencyAttempts({
    capability: 'private_telegram_conversation',
    budgetLeftMs: 36000,
    strictStrongOnly: true,
    backupKeyCount: 2,
  });
  const firstCap = tgPlan.computeAttemptTimeoutMs(36000, 'gemini-3.8-flash');
  assert.ok(firstCap >= 10000 && firstCap <= 15000, `Expected Telegram fast cap in 10..15s, got ${firstCap}ms`);
  assert.equal(tgPlan.maxTimeouts, 3);
  assert.equal(tgPlan.shouldUseThinking('gemini-3.8-flash', 36000), false);
  assert.equal(tgPlan.attempts[0].keyIndex, 0);
  assert.equal(tgPlan.attempts[0].model, 'gemini-3.8-flash');
  assert.equal(tgPlan.attempts[1].keyIndex, 1);
  assert.equal(tgPlan.attempts[1].model, 'gemini-3.7-flash');
});

test('Edge Case 6 (Total Outage + Secret Hygiene + Strict Zero Workers AI): returns truthful retryable reason, accurate call count, zero raw secrets, zero Workers AI', async () => {
  const { DB, sql } = makeOfflineD1({ degradedSandBase: true, degradedMinutesAgo: 1 });
  let workersAiCalled = false;
  const env = makeProdTelegramEnv(DB, {
    ARENA_DB: { prepare: () => ({ all: async () => ({ results: [] }), first: async () => null }) },
    AI: { run: async () => { workersAiCalled = true; return { response: '{"intent":"DIRECT_ANSWER","answer":"nope"}' }; } },
  });

  const res = await measuredRequest(env, async () => {
    requestContext().start = Date.now() - 52000;
    return runPrivateTelegramGemini(env, 'سؤال وقت انقطاع كامل لكل المزوّدين', {
      channelId: 'tamanina_space',
      correlationId: 'OMG-TG-OUTAGE-1',
      employeeId: 'AGT-03',
      thinking: 'adaptive',
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (u.includes('api.sandbase.ai')) {
          const err = new Error('sandbase timeout');
          err.name = 'TimeoutError';
          throw err;
        }
        if (u.includes('gemini-3.8-flash')) {
          return new Response('service unavailable', { status: 503 });
        }
        const err = new Error('gemini timeout');
        err.name = 'TimeoutError';
        throw err;
      },
    });
  });

  assert.equal(workersAiCalled, false, 'Strict strong-provider mode must NEVER fall down to Workers AI');
  assert.equal(res.executionKind, 'BLOCKED');
  assert.equal(res.reason, 'TELEGRAM_PROVIDERS_HTTP_503_AND_TIMEOUT');
  assert.ok(PRIVATE_RETRYABLE_REJECTION.has(res.reason), 'Total transient provider outage MUST be retryable so saved tools synthesize on next attempt');
  assert.ok(res.calls >= 2, `Expected accurate attempted calls >= 2, got ${res.calls}`);
  const serialized = JSON.stringify(res);
  assert.equal(serialized.includes(env.SANDBASE_API_KEY), false, 'Must NEVER leak SANDBASE_API_KEY');
  assert.equal(serialized.includes(env.GEMINI_API_KEY_BACKUP), false, 'Must NEVER leak GEMINI_API_KEY_BACKUP');
  assert.equal(serialized.includes(env.GEMINI_API_KEY_BACKUP_2), false, 'Must NEVER leak GEMINI_API_KEY_BACKUP_2');
  sql.close();
});

test('Edge Case 7 (Kill Switch & D1 Outage Fail-Closed): ZERO paid/backup egress and non-retryable kill-switch code', async () => {
  const { DB, sql } = makeOfflineD1({ killSwitch: 1, degradedSandBase: true });
  const env = makeProdTelegramEnv(DB);
  let egressCalls = 0;

  const res = await measuredRequest(env, async () => {
    requestContext().start = Date.now() - 55000;
    return runPrivateTelegramGemini(env, 'رسالة وقت تفعيل مفتاح الإيقاف الطارئ', {
      channelId: 'tamanina_space',
      correlationId: 'OMG-TG-KILL-1',
      employeeId: 'AGT-03',
      thinking: 'adaptive',
      fetchImpl: async () => { egressCalls += 1; return makeGeminiOkResponse('{"intent":"DIRECT_ANSWER","answer":"should never run"}'); },
    });
  });

  assert.equal(egressCalls, 0, 'Kill switch MUST prevent all paid and backup Gemini network calls');
  assert.equal(res.reason, 'OMEGA_KILL_SWITCH_ACTIVE');
  assert.equal(PRIVATE_RETRYABLE_REJECTION.has(res.reason), false, 'Kill switch MUST NEVER be auto-retried');
  sql.close();

  // D1 outage fail-closed check on callBackupGeminiEmergency
  const brokenDb = {
    prepare() {
      return {
        async first() { throw new Error('D1_NETWORK_DISCONNECTED'); },
      };
    },
  };
  let backupEgressOnD1Fail = 0;
  const d1FailDiag = {};
  const bkpRes = await callBackupGeminiEmergency(brokenDb, makeProdTelegramEnv(brokenDb), {
    prompt: 'test',
    capability: 'private_telegram_conversation',
    diagnosticsOut: d1FailDiag,
    fetchImpl: async () => { backupEgressOnD1Fail += 1; return makeGeminiOkResponse('ok'); },
  });
  assert.equal(bkpRes, null);
  assert.equal(backupEgressOnD1Fail, 0, 'D1 outage in production MUST fail closed with zero backup Gemini calls');
  assert.equal(d1FailDiag.skipped_reason, 'CONTROL_STATE_UNVERIFIED');
});

test('Edge Case 8 (Honest Partial Delivery & Retryability Contract): provider outages report transport drop (NOT model hallucination), while real hallucinations keep verification warning', () => {
  const retryableCodes = [
    'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
    'SANDBASE_REQUEST_ERROR',
    'SANDBASE_OUTCOME_UNKNOWN',
    'TELEGRAM_PROVIDERS_HTTP_503_AND_TIMEOUT',
    'TELEGRAM_BACKUP_GEMINI_TIMEOUT',
    'TELEGRAM_BACKUP_GEMINI_HTTP_503',
    'TELEGRAM_BACKUP_GEMINI_HTTP_429',
    'TELEGRAM_PROVIDERS_TRANSIENT_EXHAUSTED',
  ];
  for (const code of retryableCodes) {
    assert.ok(PRIVATE_RETRYABLE_REJECTION.has(code), `${code} MUST be retryable so verified tools are never discarded on attempt 1`);
    const partial = buildVerifiedPartialDeliveryReply({
      specialistId: 'AGT-03',
      executedTools: [{ tool: 'sync_channel_analytics_live', ok: true, summary_ar: '53 مشترك، 19470 مشاهدة' }],
      failureCode: code,
      channelId: 'tamanina_space',
    });
    assert.match(partial.text, /انقطع الاتصال بمزوّد النموذج/, `${code} MUST report transport/provider interruption honestly`);
    assert.doesNotMatch(partial.text, /صياغة غير متحققة من النموذج/, `${code} MUST NOT falsely blame a model hallucination`);
  }

  // Genuine unverified claim STILL prints the verification warning
  const hallucinationPartial = buildVerifiedPartialDeliveryReply({
    specialistId: 'AGT-03',
    executedTools: [{ tool: 'inspect_published_content', ok: true, summary_ar: '15 حلقة' }],
    unsupportedClaims: [{ code: 'UNVERIFIED_TASK_ID_MENTION' }],
    failureCode: 'UNVERIFIED_TASK_ID_MENTION',
    channelId: 'tamanina_space',
  });
  assert.match(hallucinationPartial.text, /وصلت صياغة غير متحققة من النموذج/);
});

test('Edge Case 9 (Tight 12s Final Budget & Single-Key Backup): Paid skips completely (0ms) so single-key Gemini Backup gets the entire fast shot', async () => {
  const now = 1798390000000;
  const paidPlan = resolveTelegramPaidEmergencyPlan({
    liveCtx: { start: now - 92000 }, // only 12s left!
    hasBackupGemini: true,
    strictStrongOnly: true,
    deepseekFirstReason: 'SANDBASE_SKIPPED_RESERVE_BUDGET',
    nowMs: now,
  });
  assert.equal(paidPlan.paidCapMs, 0, 'With only 12s left, Paid MUST skip (0ms) so Gemini Backup is never starved');

  const { DB, sql } = makeOfflineD1();
  const singleKeyEnv = makeProdTelegramEnv(DB, { GEMINI_API_KEY_BACKUP_2: '' });
  const hitModels = [];
  const res = await measuredRequest(singleKeyEnv, async () => {
    requestContext().start = Date.now() - 90000; // 14s left
    return callBackupGeminiEmergency(DB, singleKeyEnv, {
      prompt: 'خلاصة سريعة',
      capability: 'private_telegram_conversation',
      jsonMode: true,
      fetchImpl: async (url) => {
        const m = String(url).match(/models\/([^:]+):/)?.[1];
        hitModels.push(m);
        return makeGeminiOkResponse('{"intent":"DIRECT_ANSWER","answer":"وصلت الخلاصة في 3 ثواني."}');
      },
    });
  });
  assert.equal(res?.ok, true);
  assert.deepEqual(hitModels, ['gemini-3.8-flash']);
  assert.equal(classifyPrivateTelegramExhaustionReason({ deepseekReason: 'DEEPSEEK_TEXT_POOL_UNAVAILABLE', paidErrorCode: null, backupGeminiDiag: null }), 'DEEPSEEK_TEXT_POOL_UNAVAILABLE');
  sql.close();
});

test('Edge Case 10 (Heavy Tool Run Deferral Without Re-Execution): after 45s live tool execution, loop defers cleanly with verified tools saved and ZERO starved synthesis call', async () => {
  const { runAutonomousExecutiveLoop } = await import('../functions/_omega-executive-tools.js');
  const { createIsolatedD1 } = await import('./helpers/r003_isolated_harness.mjs');
  const harness = createIsolatedD1();
  let modelCalls = 0;
  let toolExecutions = 0;
  const fakeReqStart = Date.now() - 46000; // simulates sync_channel_analytics_live taking 46s!

  try {
    const loopRes = await runAutonomousExecutiveLoop(harness.db, { P2MEDIA_RUNTIME_ENV: 'production' }, {
      basePrompt: 'احسب أداء القناة',
      channelId: 'tamanina_space',
      employeeId: 'AGT-03',
      correlationId: 'OMG-TG-DEFER-10',
      founderAuthorized: true,
      isChannelPaused: false,
      maxToolRounds: 1,
      toolImplOverrides: {
        sync_channel_analytics_live: async () => {
          toolExecutions += 1;
          return { ok: true, summary_ar: '53 مشترك، 19470 إجمالي مشاهدات، 34 فيديو.', data: { subscribers: 53, views: 19470 } };
        },
      },
      shouldDeferBeforeNextRound: ({ executedTools: doneTools }) =>
        Array.isArray(doneTools) && doneTools.some((t) => t?.ok) && (Date.now() - fakeReqStart) >= 42000,
      invokeModel: async () => {
        modelCalls += 1;
        return {
          calls: 1,
          text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'sync_channel_analytics_live', args: {} }] }),
        };
      },
    });

    assert.equal(loopRes.deferred_with_tools, true, 'Must defer cleanly after >=42s tool round');
    assert.equal(loopRes.inference?.reason, 'INTERACTIVE_TOOL_SYNTHESIS_DEFERRED');
    assert.ok(PRIVATE_RETRYABLE_REJECTION.has(loopRes.inference.reason));
    assert.equal(modelCalls, 1, 'Must NOT attempt starved synthesis after deferring');
    assert.equal(toolExecutions, 1, 'Tool executes exactly once and is preserved on checkpoint');
    assert.equal(loopRes.executed_tools.length, 1);
    assert.equal(loopRes.executed_tools[0].ok, true);
  } finally {
    harness.close();
  }
});

