import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { reconcileProviderBudget, reserveProviderBudget } from '../functions/_budget-controller.js';
import { executePinnedWorkersAiModel } from '../functions/_omega-workers-ai.js';
import { arenaWorkClass, parseAdaptiveCooldownSeconds } from '../functions/_omega-free-providers.js';
import { openVerifiedArenaSandbox } from '../functions/_omega-arena-cycle.js';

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

  // RC-05: Strict SHA check rejects nextSha on fresh settlement, while allowPriorVerifiedRelease permits durable readback!
  const nextEnv = { ...env, CF_PAGES_COMMIT_SHA: nextSha };
  assert.equal(await verifyIndependentExecution(nextEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }), null);
  const readback = await verifyIndependentExecution(nextEnv, signedOk, { purpose: 'synapse_transfer', environment: 'PREVIEW' }, { allowPriorVerifiedRelease: true });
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
