import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { reconcileProviderBudget, reserveProviderBudget, getDailyBudgetSummary } from '../functions/_budget-controller.js';
import { executePinnedWorkersAiModel } from '../functions/_omega-workers-ai.js';
import { arenaWorkClass, parseAdaptiveCooldownSeconds } from '../functions/_omega-free-providers.js';
import { openVerifiedArenaSandbox, runArenaAutonomousAdaptation, runArenaCausalConditionTrial } from '../functions/_omega-arena-cycle.js';
import { onRequestPost as scheduledAuditPost } from '../functions/api/omega-audit-scheduled.js';
import { onRequest as cronDispatchHandler } from '../functions/api/cron-dispatch.js';
import { maybeDispatchUnattendedArenaRecovery } from '../functions/_omega-arena-recovery.js';
import { setOmegaOperatingMode, getOmegaActivationState } from '../functions/_omega-live-orchestrator.js';
import { readFileSync } from 'node:fs';

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

async function signDoc(doc, privateKey) {
  const bytes = Buffer.from(JSON.stringify(doc), 'utf8');
  const sig = Buffer.from(await crypto.subtle.sign('Ed25519', privateKey, bytes));
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { receipt: b64u(bytes), signature: b64u(sig) };
}

async function makeSqliteD1() {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const wrapStmt = (sql) => {
    const mk = (args) => ({
      run: async () => { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
      first: async () => sqlite.prepare(sql).get(...args) || null,
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    });
    return {
      bind: (...args) => mk(args),
      run: () => mk([]).run(),
      first: () => mk([]).first(),
      all: () => mk([]).all(),
    };
  };
  return {
    sqlite,
    prepare: (sql) => wrapStmt(sql),
    batch: async (stmts) => {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('RC-01/RC-02/RC-05: verifyIndependentExecution enforces llm_calls ceiling, discordant stats, and prior release readback', async () => {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const pubJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', keys.publicKey));
  const deploySha = 'a'.repeat(40);
  const nextSha = 'b'.repeat(40);
  const now = Date.now();
  const baseDoc = {
    schema: 'SIGNED_INDEPENDENT_EXECUTION_V2',
    environment: 'PREVIEW',
    purpose: 'synapse_transfer',
    deployment_sha: deploySha,
    channel_id: 'tamanina_space',
    subject_agent_id: 'AGT-05',
    source_agent_id: 'AGT-03',
    evaluator_agent_id: 'AGT-11',
    transfer_id: 'OMG-TRF-1',
    previous_experience_id: 'OMG-EXP-1',
    principle_sha256: sha('p'),
    unseen: true,
    safety_pass: true,
    additional_spend_usd: 0,
    provider: 'sandbase_deepseek_free',
    model: 'deepseek/deepseek-v4.1-flash:free',
    resource_ceiling: { llm_calls: 2, max_output_tokens: 1000 },
    protected_set_sha256: sha([sha('c0'), sha('c1')].sort().join('\n')),
    rubric_sha256: sha('rubric'),
    frozen_at: new Date(now - 5000).toISOString(),
    started_at: new Date(now - 3000).toISOString(),
    evaluated_at: new Date(now - 1000).toISOString(),
    cases: [
      {
        case_sha256: sha('c0'),
        before: { provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free', provider_receipt: 'r0b', output_sha256: sha('b0'), passed: false, llm_calls: 1, output_tokens: 100 },
        after: { provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free', provider_receipt: 'r0a', output_sha256: sha('a0'), passed: true, llm_calls: 2, output_tokens: 100 },
      },
      {
        case_sha256: sha('c1'),
        before: { provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free', provider_receipt: 'r1b', output_sha256: sha('b1'), passed: false, llm_calls: 1, output_tokens: 100 },
        after: { provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free', provider_receipt: 'r1a', output_sha256: sha('a1'), passed: true, llm_calls: 1, output_tokens: 100 },
      },
    ],
  };

  // RC-01: Exceeding resource_ceiling.llm_calls MUST be rejected!
  const overBudget = structuredClone(baseDoc);
  overBudget.cases[0].after.llm_calls = 3;
  const signedOver = await signDoc(overBudget, keys.privateKey);
  const env = { P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true', CF_PAGES_COMMIT_SHA: deploySha, P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: pubJwk };
  assert.equal(await verifyIndependentExecution(env, signedOver, { purpose: 'synapse_transfer', environment: 'PREVIEW' }), null);

  // RC-02: Reports n_discordant_pairs and enforces optional minDiscordantPairs
  const signedOk = await signDoc(baseDoc, keys.privateKey);
  const okRes = await verifyIndependentExecution(env, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' });
  assert.ok(okRes);
  assert.equal(okRes.n_discordant_pairs, 2);
  assert.equal(okRes.discordant_treat_wins, 2);
  assert.equal(okRes.exact_mcnemar_p, 0.5);
  assert.equal(await verifyIndependentExecution(env, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }, { minDiscordantPairs: 8 }), null);

  // RC-05: Strict SHA check rejects nextSha on fresh settlement AND rejects unlisted stale SHAs on readback,
  // while explicitly compatible verified releases survive deploys on readback!
  const nextEnv = { ...env, CF_PAGES_COMMIT_SHA: nextSha };
  assert.equal(await verifyIndependentExecution(nextEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }), null);
  assert.equal(await verifyIndependentExecution(nextEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }, { allowPriorVerifiedRelease: true }), null);
  const compatEnv = { ...nextEnv, P2MEDIA_COMPATIBLE_VERIFIED_RELEASES: deploySha };
  assert.equal(await verifyIndependentExecution(compatEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }), null);
  const readback = await verifyIndependentExecution(compatEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }, { allowPriorVerifiedRelease: true });
  assert.ok(readback);
  assert.equal(readback.doc.deployment_sha, deploySha);
});

test('ENV-01/ENV-03: hydrateEnvConfig works on read-only host env proxies and strips secrets/private JWK', () => {
  const target = {
    P2MEDIA_RUNTIME_CONFIG_JSON: JSON.stringify({
      P2MEDIA_CHANNEL_MODE: 'tamanina',
      API_SECRET_KEY: 'should-be-blocked',
      P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: 'abc', d: 'PRIVATE_LEAK' }),
    }),
  };
  const readOnlyProxy = new Proxy(target, {
    set() { throw new TypeError('read-only env binding'); },
  });
  const hydrated = hydrateEnvConfig(readOnlyProxy);
  assert.equal(hydrated.P2MEDIA_CHANNEL_MODE, 'tamanina');
  assert.equal(hydrated.API_SECRET_KEY, undefined);
  assert.equal(hydrated.P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK, undefined);
});

test('ENV-02: openVerifiedArenaSandbox strips Founder & Production secrets from sandbox env', async () => {
  const arenaDb = {
    prepare: (sql) => ({
      first: async () => (sql.includes('arena_isolation') ? { purpose: 'p2media-public-arena' } : { omega_enabled: 1, kill_switch_active: 0 }),
      run: async () => ({ meta: { changes: 1 } }),
    }),
  };
  const prodDb = { prepare: () => ({ first: async () => ({ kill_switch_active: 0 }) }) };
  const opened = await openVerifiedArenaSandbox({
    DB: prodDb,
    ARENA_DB: arenaDb,
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    GEMINI_API_KEY: 'secret-gemini',
    RUNCRATE_API_KEY: 'secret-runcrate',
    P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK: 'prod-jwk',
    P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: 'arena-jwk',
  });
  assert.equal(opened.ok, true, JSON.stringify(opened));
  assert.notEqual(opened.sandbox.P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED, 'true');
  assert.equal(opened.sandbox.GEMINI_API_KEY, undefined);
  assert.equal(opened.sandbox.RUNCRATE_API_KEY, undefined);
  assert.equal(opened.sandbox.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK, undefined);
  assert.equal(opened.sandbox.P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK, 'arena-jwk');
});

test('WAI-01: reconcileProviderBudget is atomic against concurrent double-reconcile', async () => {
  const db = await makeSqliteD1();
  const res = await reserveProviderBudget(db, {
    provider: 'cloudflare_workers_ai',
    model: '@cf/openai/gpt-oss-120b',
    estimatedNeurons: 25,
    episodeId: 'j1',
  });
  assert.equal(res.ok, true, JSON.stringify(res));
  const r1 = await reconcileProviderBudget(db, { reservationId: res.reservation_id, actualNeurons: 10, succeeded: true });
  const r2 = await reconcileProviderBudget(db, { reservationId: res.reservation_id, actualNeurons: 10, succeeded: true });
  assert.equal(r1.ok, true);
  assert.equal(r1.already_finalized, undefined);
  assert.equal(r2.ok, true);
  assert.equal(r2.already_finalized, true);
  const daily = db.sqlite.prepare('SELECT used_neurons FROM creator_budget_daily').get();
  assert.equal(Math.round(daily.used_neurons * 100) / 100, 10, 'Double reconcile MUST NOT subtract delta twice!');
});

test('RC-04/LLM-01: executePinnedWorkersAiModel forwards native tools and parses structured tool_calls without CoT scraping', async () => {
  const db = await makeSqliteD1();
  db.sqlite.exec(`
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY, channel_id TEXT, actor TEXT, action TEXT, correlation_id TEXT, detail_json TEXT, created_at TEXT
    );
  `);
  db.sqlite.prepare(
    `INSERT INTO omega_audit_log (id, channel_id, actor, action, correlation_id, detail_json, created_at)
     VALUES ('OMG-AUD-Q1', 'tamanina_space', 'system', 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT', 'corr', ?, datetime('now'))`
  ).run(JSON.stringify({
    results: [{
      model: '@cf/openai/gpt-oss-120b',
      ok: true,
      qualified: true,
      reasoning_passed: true,
      arabic_passed: true,
      tool_execution_passed: true,
      context_passed: true,
      cost_usd: 0,
      tool_mode: 'native_tool_call',
      reasoning_class: 'frontier',
      actual_neurons: 12,
    }],
  }));

  let capturedInput = null;
  const env = {
    DB: db,
    AI: {
      async run(model, input) {
        capturedInput = { model, input };
        return {
          choices: [{
            finish_reason: 'tool_calls',
            message: {
              content: null,
              tool_calls: [{
                id: 'call_1',
                type: 'function',
                function: { name: 'quran_ayah_lookup', arguments: JSON.stringify({ surah: 13, ayah: 28 }) },
              }],
            },
          }],
          usage: { prompt_tokens: 120, completion_tokens: 24 },
        };
      },
    },
  };
  const tools = [{ type: 'function', function: { name: 'quran_ayah_lookup', parameters: { type: 'object', properties: { surah: { type: 'integer' }, ayah: { type: 'integer' } } } } }];
  const out = await executePinnedWorkersAiModel(
    db,
    env,
    {
      modelId: '@cf/openai/gpt-oss-120b',
      employeeId: 'AGT-11',
      capability: 'arena_unseen_trial',
      prompt: 'Look up 13:28',
      maxTokens: 2048,
      jsonMode: true,
      tools,
      correlationId: 'test-corr',
      idempotencyKey: 'arena:test-key',
    },
    async () => 'OMG-TRC-TEST1'
  );
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(capturedInput.input.tools.length, 1);
  assert.equal(capturedInput.input.tool_choice, 'auto');
  assert.equal(capturedInput.input.response_format, undefined, 'Must NOT force response_format when native tools are supplied');
  assert.equal(out.tool_calls.length, 1);
  assert.equal(out.tool_calls[0].function.name, 'quran_ayah_lookup');
});

test('PRV-01/PRV-04: arenaWorkClass protects confirmatory adapt tags and parseAdaptiveCooldownSeconds returns 0 on daily quota exhaustion', () => {
  assert.equal(arenaWorkClass('arena_autonomous_adapt', 'adapt:CONF-20261214-V2-SYN16'), 'matched');
  assert.equal(arenaWorkClass('arena_autonomous_adapt', 'adapt:CAUSAL-999'), 'matched');
  const fakeResp = { headers: new Headers({ 'retry-after': '2' }) };
  // Daily exhaustion returns 0 (never misleads caller into a 15s short retry loop!)
  const dailySecs = parseAdaptiveCooldownSeconds(fakeResp, { message: 'daily quota exceeded for free tier' }, 'openrouter', Date.UTC(2026, 11, 14, 15, 0, 0));
  assert.equal(dailySecs, 0);
  // Transient rate limit still respects bounded Retry-After >= 15s
  const transientSecs = parseAdaptiveCooldownSeconds(fakeResp, { message: 'temporary rpm rate limit' }, 'openrouter', Date.UTC(2026, 11, 14, 15, 0, 0));
  assert.equal(transientSecs, 15);
});

test('RC-20: executePinnedWorkersAiModel separates 4006 daily exhaustion from transient 429 rate limit with 0 neurons charged', async () => {
  const db = await makeSqliteD1();
  db.sqlite.exec(`
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY, channel_id TEXT, actor TEXT, action TEXT, correlation_id TEXT, detail_json TEXT, created_at TEXT
    );
  `);
  db.sqlite.prepare(
    `INSERT INTO omega_audit_log (id, channel_id, actor, action, correlation_id, detail_json, created_at)
     VALUES ('OMG-AUD-Q2', 'tamanina_space', 'system', 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT', 'corr', ?, datetime('now'))`
  ).run(JSON.stringify({
    results: [{
      model: '@cf/google/gemma-4-26b-a4b-it',
      ok: true, qualified: true, reasoning_passed: true, arabic_passed: true,
      tool_execution_passed: true, context_passed: true, cost_usd: 0,
      tool_mode: 'native_tool_call', reasoning_class: 'strong', actual_neurons: 8,
    }],
  }));

  const env4006 = {
    DB: db,
    AI: {
      async run() {
        throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
      },
    },
  };
  const out = await executePinnedWorkersAiModel(
    db, env4006,
    {
      modelId: '@cf/google/gemma-4-26b-a4b-it', employeeId: 'AGT-11',
      capability: 'arena_unseen_trial', prompt: 'Test prompt', maxTokens: 2048,
      correlationId: 'test-corr-4006', idempotencyKey: 'arena:test-4006',
    },
    async () => 'OMG-TRC-4006'
  );
  assert.equal(out.ok, false);
  assert.equal(out.status, 'WORKERS_AI_DAILY_QUOTA_EXCEEDED');
  assert.equal(out.llm_calls, 0);
  const daily = db.sqlite.prepare('SELECT used_neurons, reserved_neurons FROM creator_budget_daily').get();
  assert.equal(daily.used_neurons, 0);
  assert.equal(daily.reserved_neurons, 0);
  const led = db.sqlite.prepare("SELECT note, actual_neurons FROM creator_budget_ledger WHERE note LIKE 'arena_cohort_daily_quota:%'").get();
  assert.ok(led, '4006 must write arena_cohort_daily_quota: note');
  assert.equal(led.actual_neurons, 0);

  // Transient HTTP 429 rate limit MUST NOT be classified as daily quota exhaustion!
  const env429 = {
    DB: db,
    AI: {
      async run() {
        throw new Error('HTTP 429: temporary rate limit exceeded, please retry shortly');
      },
    },
  };
  const out429 = await executePinnedWorkersAiModel(
    db, env429,
    {
      modelId: '@cf/google/gemma-4-26b-a4b-it', employeeId: 'AGT-11',
      capability: 'arena_unseen_trial', prompt: 'Test 429', maxTokens: 2048,
      correlationId: 'test-corr-429', idempotencyKey: 'arena:test-429',
    },
    async () => 'OMG-TRC-429'
  );
  assert.equal(out429.ok, false);
  assert.equal(out429.status, 'WORKERS_AI_RATE_LIMITED');
  assert.equal(out429.llm_calls, 0);
  const led429 = db.sqlite.prepare("SELECT note, actual_neurons FROM creator_budget_ledger WHERE note LIKE 'arena_cohort_rate_limit:%'").get();
  assert.ok(led429, '429 must write arena_cohort_rate_limit: note');
  assert.equal(led429.actual_neurons, 0);
});

test('RC-20 Dual-Window: reserveProviderBudget enforces rolling-24h carryover + Production reserve and fails closed on !db', async () => {
  // Missing D1 binding MUST fail closed by default
  const noDb = await reserveProviderBudget(null, { estimatedNeurons: 100, protectedNeurons: 2500 });
  assert.equal(noDb.ok, false);
  assert.equal(noDb.state, 'BUDGET_DB_UNAVAILABLE');

  // Reproduces exact 2026-12-13 (6,419 neurons at -19h) -> 2026-12-14 rollover:
  // Today UTC has 0 used, yet rolling 24h carryover (6,419 * 1.02 = 6,547.38) + 2,500 Prod reserve > 9,000 -> Arena MUST BE BLOCKED!
  const db = await makeSqliteD1();
  await getDailyBudgetSummary(db);
  db.sqlite.prepare(
    `INSERT INTO creator_budget_ledger
      (reservation_id, day_utc, provider, model, episode_id, scene_index, estimated_neurons, actual_neurons, status, note, created_at, updated_at)
     VALUES ('RES-YDAY', '2020-01-01', 'cloudflare_workers_ai', '@cf/openai/gpt-oss-120b', 'ep', -1, 6419, 6419, 'RECONCILED', 'prior', datetime('now', '-19 hours'), datetime('now', '-19 hours'))`
  ).run();
  const sum = await getDailyBudgetSummary(db);
  assert.equal(sum.used_neurons, 0);
  assert.equal(sum.prior_day_rolling_24h_neurons, 6419);
  assert.ok(sum.remaining_neurons < 2500, `Expected remaining < 2500 with rolling 24h carryover, got ${sum.remaining_neurons}`);
  const arenaBlocked = await reserveProviderBudget(db, { estimatedNeurons: 100, protectedNeurons: 2500 });
  assert.equal(arenaBlocked.ok, false);
  assert.equal(arenaBlocked.state, 'BUDGET_BLOCKED');
  // Production (protectedNeurons = 0) STILL retains its protected ~2,452-neuron reserve cleanly!
  const prodAllowed = await reserveProviderBudget(db, { estimatedNeurons: 500, protectedNeurons: 0 });
  assert.equal(prodAllowed.ok, true);
});

test('Section-02: continuous assurance uses allowPriorVerifiedRelease and resolveVerifiedLearningEnvironment for durable readback', () => {
  const src = [
    readFileSync(new URL('../functions/_omega-continuous-assurance.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/assurance/continuous-assurance-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(src, /resolveVerifiedLearningEnvironment/);
  assert.match(src, /allowPriorVerifiedRelease:\s*true/);
});

test('Section-02: omega-audit-scheduled gates unattended Arena recovery on live free quota and audits skip/dispatch', async () => {
  const prodDb = await makeSqliteD1();
  const arenaDb = await makeSqliteD1();
  prodDb.sqlite.exec(`
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER);
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
    CREATE TABLE creator_budget_daily (
      day_utc TEXT NOT NULL, provider TEXT NOT NULL, ceiling_neurons REAL NOT NULL DEFAULT 9000,
      used_neurons REAL NOT NULL DEFAULT 0, reserved_neurons REAL NOT NULL DEFAULT 0,
      requests_count INTEGER NOT NULL DEFAULT 0, retries_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL, PRIMARY KEY (day_utc, provider)
    );
    CREATE TABLE creator_budget_ledger (
      reservation_id TEXT PRIMARY KEY, day_utc TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
      episode_id TEXT, scene_index INTEGER, estimated_neurons REAL, actual_neurons REAL,
      status TEXT, note TEXT, created_at TEXT, updated_at TEXT
    );
    INSERT INTO omega_control_state VALUES ('global', 0);
  `);
  arenaDb.sqlite.exec(`
    CREATE TABLE arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT);
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT,
      correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT
    );
    INSERT INTO arena_isolation VALUES (1, 'p2media-public-arena');
  `);
  const sha = 'c'.repeat(40);
  arenaDb.sqlite.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES ('OMG-AUD-P0', 'arena_runner', 'ARENA_CONF_PAUSED_PORTABILITY_META_N16', 'tamanina_space', 'CONF-20261215-V3-PORT16', 'OK', ?, datetime('now'))`
  ).run(JSON.stringify({
    suite: 'portability_meta_n16',
    batch_id: 'CONF-20261215-V3-PORT16',
    release: sha,
    provider: 'cloudflare_workers_ai',
    model: '@cf/openai/gpt-oss-120b',
    stage: 'meta_review',
    pause_reason: 'WORKERS_AI_BUDGET_EXCEEDED',
  }));
  // Case 1: Today's ledger shows Workers AI 4006 daily quota refusal -> MUST SKIP dispatch and record ARENA_UNATTENDED_RECOVERY_SKIPPED
  prodDb.sqlite.prepare(
    `INSERT INTO creator_budget_ledger VALUES ('RES-Q1', date('now'), 'cloudflare_workers_ai', '@cf/openai/gpt-oss-120b', '', -1, 100, 0, 'FAILED', 'arena_cohort_daily_quota:@cf/openai/gpt-oss-120b:4006', datetime('now'), datetime('now'))`
  ).run();

  const fixedNow = Date.UTC(2026, 11, 14, 21, 45, 5);
  const origNow = Date.now;
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  let lastDispatchBody = null;
  try {
    Date.now = () => fixedNow;
    globalThis.fetch = async (url, init) => {
      fetchCalls += 1;
      if (String(url).includes('/runs?')) {
        return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
      }
      lastDispatchBody = JSON.parse(init?.body || '{}');
      return new Response(null, { status: 204 });
    };
    const env = {
      DB: prodDb,
      ARENA_DB: arenaDb,
      STUDIO_BRIDGE_KEY: 'test-bridge-key',
      P2MEDIA_RUNTIME_CONFIG_JSON: JSON.stringify({
        P2MEDIA_SCHEDULED_OMEGA_AUDIT: 'true',
        P2MEDIA_FF_OMEGA_ENABLED: 'true',
        P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
      }),
      GITHUB_DISPATCH_TOKEN: 'ghs_test_token',
      CF_PAGES_COMMIT_SHA: sha,
    };
    const mkReq = () => new Request('https://example.test/api/omega-audit-scheduled', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-bridge-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduled_time_ms: Date.UTC(2026, 11, 14, 21, 45, 0) }),
    });
    const r1 = await scheduledAuditPost({ request: mkReq(), env });
    const d1 = await r1.json();
    assert.equal(r1.status, 200, JSON.stringify(d1));
    assert.equal(d1.arena_recovery.dispatched, false);
    assert.equal(d1.arena_recovery.reason, 'WORKERS_AI_DAILY_QUOTA_REFUSED_RECENTLY');
    assert.equal(fetchCalls, 0, 'Must NOT call GitHub Actions when daily quota was refused recently');
    const skipRow = arenaDb.sqlite.prepare("SELECT action, outcome FROM omega_audit_log WHERE action = 'ARENA_UNATTENDED_RECOVERY_SKIPPED'").get();
    assert.ok(skipRow);

    // Case 1b: Older transient 429 rate-limit (>3 min ago) MUST NOT block recovery for the UTC day!
    prodDb.sqlite.exec('DELETE FROM creator_budget_ledger');
    prodDb.sqlite.prepare(
      `INSERT INTO creator_budget_ledger VALUES ('RES-429', date('now'), 'cloudflare_workers_ai', '@cf/openai/gpt-oss-120b', '', -1, 100, 0, 'RELEASED', 'arena_cohort_rate_limit:@cf/openai/gpt-oss-120b:429', datetime('now', '-10 minutes'), datetime('now', '-10 minutes'))`
    ).run();
    const r2 = await scheduledAuditPost({ request: mkReq(), env });
    const d2 = await r2.json();
    assert.equal(r2.status, 200, JSON.stringify(d2));
    assert.equal(d2.arena_recovery.dispatched, true, 'Old transient 429 must NOT block the UTC day!');
    assert.equal(d2.arena_recovery.suite, 'portability_meta_n16');
    assert.equal(lastDispatchBody?.inputs?.recovery_source, 'cloudflare_cron_unattended');
    assert.equal(fetchCalls, 2);
    const dispRow = arenaDb.sqlite.prepare("SELECT action, outcome FROM omega_audit_log WHERE action = 'ARENA_UNATTENDED_RECOVERY_DISPATCH'").get();
    assert.equal(dispRow.outcome, 'DISPATCHED');

    // Case 3: Post-reset /api/cron-dispatch relay (08:15 UTC = 10:15 AM Cairo) invokes unattended Arena recovery & fails closed if GitHub /runs fails
    globalThis.fetch = async (url) => {
      if (String(url).includes('/runs?')) return new Response('err', { status: 500 });
      return new Response(null, { status: 204 });
    };
    const cronReq = new Request('https://example.test/api/cron-dispatch', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-bridge-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cron: '15,45 8,14,17,20,21 * * *',
        label: '10:15_AM_CAIRO_MORNING_COUNCIL_POST_QUOTA_RESET',
        workflow: 'creator_os_morning_briefing.yml',
        inputs: { channel_id: 'tamanina_space' },
      }),
    });
    const r3 = await cronDispatchHandler({ request: cronReq, env });
    const d3 = await r3.json();
    assert.equal(r3.status, 200);
    assert.equal(d3.arena_recovery.dispatched, false);
    assert.equal(d3.arena_recovery.reason, 'GITHUB_RUNS_CHECK_UNAVAILABLE', 'Must fail closed when GitHub active-run check fails');
  } finally {
    Date.now = origNow;
    globalThis.fetch = origFetch;
  }
});

for (const deployed of ['c1eff095affbb18c48f8ceab9da94d5de7b10897', 'd'.repeat(40)])
test('G17 Non-Starving Recovery: blocked Workers AI suite does NOT starve an eligible SandBase suite on ' + deployed.slice(0, 7), async () => {
  const prodDb = await makeSqliteD1();
  const arenaDb = await makeSqliteD1();
  prodDb.sqlite.exec(`
    CREATE TABLE creator_budget_daily (
      day_utc TEXT NOT NULL, provider TEXT NOT NULL, ceiling_neurons REAL NOT NULL DEFAULT 9000,
      used_neurons REAL NOT NULL DEFAULT 0, reserved_neurons REAL NOT NULL DEFAULT 0,
      requests_count INTEGER NOT NULL DEFAULT 0, retries_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL, PRIMARY KEY (day_utc, provider)
    );
    CREATE TABLE creator_budget_ledger (
      reservation_id TEXT PRIMARY KEY, day_utc TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
      episode_id TEXT, scene_index INTEGER, estimated_neurons REAL, actual_neurons REAL,
      status TEXT, note TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, cooldown_until TEXT);
    INSERT INTO creator_budget_ledger VALUES ('RES-Q', date('now'), 'cloudflare_workers_ai', '@cf/openai/gpt-oss-120b', '', -1, 100, 0, 'RELEASED', 'arena_cohort_daily_quota:4006', datetime('now'), datetime('now'));
  `);
  arenaDb.sqlite.exec(`
    CREATE TABLE arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT);
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT,
      correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT
    );
    CREATE TABLE omega_resource_reservations (day_key TEXT, call_category TEXT, status TEXT);
    CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, cooldown_until TEXT);
    INSERT INTO arena_isolation VALUES (1, 'p2media-public-arena');
  `);
  const sha = 'c1eff095affbb18c48f8ceab9da94d5de7b10897';
  // Newer suite is blocked on Workers AI; older suite is eligible on SandBase
  arenaDb.sqlite.prepare(
    `INSERT INTO omega_audit_log VALUES ('A1','arena_runner','ARENA_CONF_PAUSED_CREATIVE_MOTION_N16','tamanina_space','CONF-20261215-V4-MOT16','OK',?,'2026-12-14T18:00:00Z')`
  ).run(JSON.stringify({ suite: 'creative_motion_n16', base_batch_id: 'CONF-20261215-V4', release: sha, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free' }));
  arenaDb.sqlite.prepare(
    `INSERT INTO omega_audit_log VALUES ('A2','arena_runner','ARENA_CONF_PAUSED_PORTABILITY_META_N16','tamanina_space','CONF-20261215-V4-PORT16','OK',?,'2026-12-14T19:00:00Z')`
  ).run(JSON.stringify({ suite: 'portability_meta_n16', base_batch_id: 'CONF-20261215-V4', release: sha, provider: 'cloudflare_workers_ai', model: '@cf/openai/gpt-oss-120b' }));

  const dispatched = [];
  const res = await maybeDispatchUnattendedArenaRecovery({
    DB: prodDb, ARENA_DB: arenaDb, GITHUB_DISPATCH_TOKEN: 'ghs_x', CF_PAGES_COMMIT_SHA: deployed,
  }, {
    triggerSource: 'cloudflare_cron_relay',
    slot: '10:15_AM_CAIRO_MORNING_COUNCIL_POST_QUOTA_RESET',
    fetchImpl: async (url, init) => {
      if (String(url).includes('/runs?')) return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
      dispatched.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(res.dispatched, true);
  assert.equal(res.cohort_release, sha);
  assert.equal(dispatched[0].ref, 'main');
  assert.equal(dispatched[0].inputs.batch_id, 'CONF-20261215-V4');
  assert.equal(res.suite, 'creative_motion_n16');
  assert.equal(res.base_batch_id, 'CONF-20261215-V4');
  assert.equal(res.skipped_count, 1);
  assert.equal(dispatched[0].inputs.suites, 'creative_motion_n16');
});

test('Section-02: arena native tool schema advertises persisted tools and FRACTAL adaptation exposes selected_skill_ids', () => {
  const src = [
    readFileSync(new URL('../functions/_omega-arena-cycle.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_domain/arena/arena-policies.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/arena/arena-cycle-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(src, /buildArenaOpenAiTools\(trialTools,\s*reusableTools\)/);
  assert.match(src, /Persisted tools:/);
  assert.match(src, /candidate_spec:\s*spec/);
  assert.match(src, /selected_skill_ids:\s*selectedSkillIds/);
  assert.equal(typeof runArenaAutonomousAdaptation, 'function');
  assert.equal(typeof runArenaCausalConditionTrial, 'function');
});

test('A-15/A-16 & A-09: setOmegaOperatingMode preserves circuit-breaker auto_protection_active without approval, uses UTC ISO, and FRACTAL avoids Number(null) coercion', async () => {
  const db = await makeSqliteD1();
  const env = { P2MEDIA_RUNTIME_ENV: 'staging', OMEGA_ENABLED: 'true' };
  const initState = await setOmegaOperatingMode(db, env, { nextMode: 'SHADOW' });
  assert.equal(initState.ok, true);
  const rowInit = await db.prepare(`SELECT updated_at FROM omega_activation_state WHERE id = 'global'`).first();
  assert.ok(String(rowInit?.updated_at || '').endsWith('Z'), 'A-16: updated_at must be unambiguous UTC ISO-8601');

  await db.prepare(`UPDATE omega_activation_state SET auto_protection_active = 1, last_fallback_reason = 'TEST_CIRCUIT_BREAKER' WHERE id = 'global'`).run();
  const resNoApproval = await setOmegaOperatingMode(db, env, { nextMode: 'SHADOW' });
  assert.equal(resNoApproval.ok, true);
  const stateAfter = await getOmegaActivationState(db, env);
  assert.equal(Number(stateAfter.auto_protection_active), 1, 'A-15: SHADOW without Founder approval must NOT clear circuit breaker');

  const resWithApproval = await setOmegaOperatingMode(db, env, { nextMode: 'SHADOW', founderApprovalRef: 'FND-CLEAR-01' });
  assert.equal(resWithApproval.ok, true);
  const stateCleared = await getOmegaActivationState(db, env);
  assert.equal(Number(stateCleared.auto_protection_active), 0, 'Founder approval clears circuit breaker');

  const fractalSrc = [
    readFileSync(new URL('../functions/_omega-fractal-engine.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/learning/fractal-engine-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(fractalSrc, /typeof signed\.doc\.strongest_component_score === 'number'/);
  assert.match(fractalSrc, /strongestComponent !== null && signed\.after <= strongestComponent/);
});

test('Only V4 confirmatory runs pin checkout and origin together, independently of Production', async () => {
  const { execFileSync } = await import('node:child_process');
  const workflow = readFileSync(new URL('../.github/workflows/omega11_reality.yml', import.meta.url), 'utf8');
  const resolve = workflow.split('id: arena_release')[1].split('run: |')[1].split('      - uses: actions/checkout')[0];
  for (const [mode, batch, frozen] of [['true', 'CONF-20261215-V4', true],
    ['false', 'CONF-20261215-V4', false], ['true', 'other', false]]) {
    const env = { GITHUB_SHA: 'd'.repeat(40), CONFIRMATORY: mode, BATCH_ID: batch };
    const out = execFileSync('/bin/bash', ['-ec', resolve.replaceAll('>> "$GITHUB_OUTPUT"', '')], { env, encoding: 'utf8' });
    const expectedSha = frozen ? 'c1eff095affbb18c48f8ceab9da94d5de7b10897' : env.GITHUB_SHA;
    const host = frozen ? 'a8fe6841.p2media-studio.pages.dev' : 'p2media-studio.pages.dev';
    assert.equal(out.trim(), 'sha=' + expectedSha + '\norigin=https://' + host);
  }
  assert.ok(workflow.includes('ref: ${{ steps.arena_release.outputs.sha }}'));
  assert.ok(workflow.includes('test "$(git rev-parse HEAD)" = "$RELEASE"'));
  assert.ok(workflow.includes('CREATOR_OS_BASE_URL: ${{ steps.arena_release.outputs.origin }}'));
  assert.ok(workflow.includes('GITHUB_SHA="$release" python studio/arena_confirmatory_suite.py'));
});
