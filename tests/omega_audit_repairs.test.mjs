import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { reconcileProviderBudget, reserveProviderBudget } from '../functions/_budget-controller.js';
import { executePinnedWorkersAiModel } from '../functions/_omega-workers-ai.js';
import { arenaWorkClass, parseAdaptiveCooldownSeconds } from '../functions/_omega-free-providers.js';
import { openVerifiedArenaSandbox, runArenaAutonomousAdaptation, runArenaCausalConditionTrial } from '../functions/_omega-arena-cycle.js';
import { onRequestPost as scheduledAuditPost } from '../functions/api/omega-audit-scheduled.js';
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

test('RC-20: executePinnedWorkersAiModel classifies Cloudflare 4006 quota refusal as WORKERS_AI_BUDGET_EXCEEDED with 0 neurons charged', async () => {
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

  const env = {
    DB: db,
    AI: {
      async run() {
        throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
      },
    },
  };
  const out = await executePinnedWorkersAiModel(
    db,
    env,
    {
      modelId: '@cf/google/gemma-4-26b-a4b-it',
      employeeId: 'AGT-11',
      capability: 'arena_unseen_trial',
      prompt: 'Test prompt',
      maxTokens: 2048,
      correlationId: 'test-corr-4006',
      idempotencyKey: 'arena:test-4006',
    },
    async () => 'OMG-TRC-4006'
  );
  assert.equal(out.ok, false);
  assert.equal(out.status, 'WORKERS_AI_BUDGET_EXCEEDED');
  assert.equal(out.llm_calls, 0);
  const daily = db.sqlite.prepare('SELECT used_neurons, reserved_neurons FROM creator_budget_daily').get();
  assert.equal(daily.used_neurons, 0);
  assert.equal(daily.reserved_neurons, 0);
  const led = db.sqlite.prepare('SELECT note, actual_neurons FROM creator_budget_ledger').get();
  assert.match(led.note, /^arena_cohort_quota:/);
  assert.equal(led.actual_neurons, 0);
});

test('Section-02: continuous assurance uses allowPriorVerifiedRelease and resolveVerifiedLearningEnvironment for durable readback', () => {
  const src = readFileSync(new URL('../functions/_omega-continuous-assurance.js', import.meta.url), 'utf8');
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
  // Case 1: Today's ledger shows Workers AI 4006 quota refusal -> MUST SKIP dispatch and record ARENA_UNATTENDED_RECOVERY_SKIPPED
  prodDb.sqlite.prepare(
    `INSERT INTO creator_budget_ledger VALUES ('RES-Q1', date('now'), 'cloudflare_workers_ai', '@cf/openai/gpt-oss-120b', '', -1, 100, 0, 'FAILED', 'arena_cohort_quota:@cf/openai/gpt-oss-120b:4006', datetime('now'), datetime('now'))`
  ).run();

  const fixedNow = Date.UTC(2026, 11, 14, 21, 45, 5);
  const origNow = Date.now;
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;
  try {
    Date.now = () => fixedNow;
    globalThis.fetch = async (url, init) => {
      fetchCalls += 1;
      if (String(url).includes('/runs?')) {
        return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
      }
      return new Response(null, { status: 204 });
    };
    const env = {
      DB: prodDb,
      ARENA_DB: arenaDb,
      STUDIO_BRIDGE_KEY: 'test-bridge-key',
      P2MEDIA_SCHEDULED_OMEGA_AUDIT: 'true',
      P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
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
    assert.equal(d1.arena_recovery.reason, 'WORKERS_AI_DAILY_QUOTA_REFUSED_TODAY');
    assert.equal(fetchCalls, 0, 'Must NOT call GitHub Actions when daily quota was refused today');
    const skipRow = arenaDb.sqlite.prepare("SELECT action, outcome FROM omega_audit_log WHERE action = 'ARENA_UNATTENDED_RECOVERY_SKIPPED'").get();
    assert.ok(skipRow);

    // Case 2: Clear refusal after daily reset -> MUST dispatch and record ARENA_UNATTENDED_RECOVERY_DISPATCH
    prodDb.sqlite.exec('DELETE FROM creator_budget_ledger');
    const r2 = await scheduledAuditPost({ request: mkReq(), env });
    const d2 = await r2.json();
    assert.equal(r2.status, 200, JSON.stringify(d2));
    assert.equal(d2.arena_recovery.dispatched, true);
    assert.equal(d2.arena_recovery.suite, 'portability_meta_n16');
    assert.equal(fetchCalls, 2);
    const dispRow = arenaDb.sqlite.prepare("SELECT action, outcome FROM omega_audit_log WHERE action = 'ARENA_UNATTENDED_RECOVERY_DISPATCH'").get();
    assert.equal(dispRow.outcome, 'DISPATCHED');
  } finally {
    Date.now = origNow;
    globalThis.fetch = origFetch;
  }
});

test('Section-02: arena native tool schema advertises persisted tools and FRACTAL adaptation exposes selected_skill_ids', () => {
  const src = readFileSync(new URL('../functions/_omega-arena-cycle.js', import.meta.url), 'utf8');
  assert.match(src, /buildArenaOpenAiTools\(trialTools,\s*reusableTools\)/);
  assert.match(src, /Persisted tools:/);
  assert.match(src, /candidate_spec:\s*spec/);
  assert.match(src, /selected_skill_ids:\s*selectedSkillIds/);
  assert.equal(typeof runArenaAutonomousAdaptation, 'function');
  assert.equal(typeof runArenaCausalConditionTrial, 'function');
});
