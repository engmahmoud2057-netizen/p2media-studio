import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_MODELS_URL,
  DEEPSEEK_SANDBASE_CHAT_URL,
  DUAL_INTELLIGENCE_CAPABILITIES,
  ensureDualIntelligenceTables,
  executeArenaPublicReasoning,
  executeDualReasoning,
  isFounderAuthorizedSandBaseFallback,
  runDualIntelligenceCapability,
  runPrivateTelegramGemini,
} from '../functions/_omega-dual-intelligence.js';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { runTelegramReasoning } from '../functions/api/telegram.js';

function createMemoryD1({ arena = false } = {}) {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    sql,
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  sql.exec(`
    CREATE TABLE creator_channels (
      id TEXT PRIMARY KEY,
      auto_pilot_enabled INTEGER NOT NULL DEFAULT 1
    );
    INSERT INTO creator_channels (id, auto_pilot_enabled) VALUES ('tamanina_space', 1);
    INSERT INTO creator_channels (id, auto_pilot_enabled) VALUES ('zozo_crew', 0);
  `);
  if (arena) {
    sql.exec(`
      CREATE TABLE arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT NOT NULL);
      INSERT INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena');
    `);
  }
  return DB;
}

async function seedStudioProof(db, model = 'gemini-3.8-flash') {
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at)
     VALUES ('global', 1, 0, datetime('now'))`
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES ('studio-proof-1', 'studio_atomic_claim', 'tamanina_space', 'corr-proof', 'COMPLETED', ?, datetime('now'), datetime('now'))`
  ).bind(JSON.stringify({ final_qa_model: model })).run();
}

function makeFounderEnv(db, overrides = {}) {
  return {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_TELEGRAM_PREFER_GROQ: 'false',
    GEMINI_API_KEY: 'test-gemini-free-key-1234',
    SANDBASE_API_KEY: 'test-sandbase-free-key-5678',
    GROQ_API_KEY: 'test-groq-must-never-be-called',
    ...overrides,
  };
}

function makeDualFetchMock({
  geminiMode = 'ok', // 'ok' | '429' | '503' | 'timeout'
  sandbasePrice = '0',
  sandbaseReply = '{"intent":"DIRECT_ANSWER","answer":"رد عملي كامل من ديب سيك يحافظ على السياق"}',
  geminiReply = '{"intent":"DIRECT_ANSWER","answer":"رد مباشر من جيميني الأساسي"}',
  callsLog = [],
  capturedSandbaseBodies = [],
} = {}) {
  return async (url, opts = {}) => {
    const u = String(url);
    callsLog.push(u);
    assert.ok(!u.includes('api.groq.com'), `Groq must NEVER be called in Gemini->DeepSeek dual mode: ${u}`);
    assert.ok(!u.includes('openrouter.ai'), `OpenRouter must not be called when SandBase is configured: ${u}`);

    if (u.includes('generativelanguage.googleapis.com')) {
      if (geminiMode === 'timeout') {
        const err = new Error('Simulated Gemini timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      if (geminiMode === '429' || geminiMode === '503') {
        return new Response(JSON.stringify({ error: { message: `Simulated ${geminiMode}` } }), {
          status: Number(geminiMode),
          headers: { 'content-type': 'application/json', 'retry-after': '120' },
        });
      }
      return new Response(JSON.stringify({
        responseId: 'gem-resp-ok-001',
        modelVersion: 'gemini-3.8-flash',
        candidates: [{ content: { parts: [{ text: geminiReply }] } }],
        usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 30, totalTokenCount: 70 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u === DEEPSEEK_SANDBASE_MODELS_URL) {
      return new Response(JSON.stringify({
        data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, context_length: 1048576 }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u === `${DEEPSEEK_SANDBASE_MODELS_URL}/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`) {
      return new Response(JSON.stringify({
        id: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        enabled: true,
        model_card: {
          prompt_token_price: sandbasePrice,
          completion_token_price: sandbasePrice,
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u === DEEPSEEK_SANDBASE_CHAT_URL) {
      const parsed = JSON.parse(opts.body || '{}');
      capturedSandbaseBodies.push(parsed);
      const reqId = `sb-resp-${capturedSandbaseBodies.length}`;
      return new Response(JSON.stringify({
        id: reqId,
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{
          message: {
            content: sandbaseReply,
            ...(parsed.tools ? { tool_calls: [{ id: 'tc-1', type: 'function', function: { name: parsed.tools[0].function.name, arguments: '{"surah":13,"ayah":28}' } }] } : {}),
          },
        }],
        usage: { prompt_tokens: 55, completion_tokens: 45, total_tokens: 100 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    if (u.includes('/v1/account/history')) {
      const reqId = new URL(u).searchParams.get('request_id') || 'sb-resp-1';
      return new Response(JSON.stringify({
        items: [{
          id: reqId,
          model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          status: 'completed',
          user_cost: sandbasePrice,
        }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }

    throw new Error(`Unexpected fetch URL in test: ${u}`);
  };
}

test('Private Telegram uses Gemini primary first, then auto-falls back to SandBase DeepSeek on 429, cooldown, and timeout while preserving private context and $0 lock', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db);
  assert.equal(isFounderAuthorizedSandBaseFallback(env), true);

  // 1) Gemini primary succeeds when healthy
  const primaryCalls = [];
  const privatePrompt = 'سياق محادثة تيليجرام خاصة مع المؤسس: ذاكرة الموظف AGT-10 وحالة قناة طمأنينة الداخلية. أرجع JSON فقط.';
  const okRes = await runTelegramReasoning(env, privatePrompt, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'corr-tg-primary-1',
    fetchImpl: makeDualFetchMock({ geminiMode: 'ok', callsLog: primaryCalls }),
  });
  assert.equal(okRes.executionKind, 'LLM_EXECUTION');
  assert.equal(okRes.metadata.provider, 'google_gemini');
  assert.equal(primaryCalls.filter(u => u.includes('sandbase')).length, 0);

  // 2) Same-task fallback when Gemini returns 429
  const failoverCalls = [];
  const sandbaseBodies = [];
  const fb429 = await runTelegramReasoning(env, privatePrompt, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'corr-tg-429-1',
    fetchImpl: makeDualFetchMock({ geminiMode: '429', callsLog: failoverCalls, capturedSandbaseBodies: sandbaseBodies }),
  });
  assert.equal(fb429.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(fb429.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(fb429.metadata.model, DEEPSEEK_SANDBASE_FREE_MODEL_ID);
  assert.equal(fb429.metadata.failover_triggered, true);
  assert.equal(fb429.metadata.failover_reason, 'GEMINI_HTTP_429');
  assert.equal(fb429.metadata.cost_usd, 0);
  assert.equal(fb429.calls, 2); // 1 Gemini attempt + 1 DeepSeek fallback in the same task
  assert.ok(sandbaseBodies[0].messages.some(m => m.content.includes('ذاكرة الموظف AGT-10')));
  assert.equal(sandbaseBodies[0].reasoning_effort, 'low');

  const auditRow = await db.prepare(
    "SELECT action, actor, outcome, detail_json FROM omega_audit_log WHERE action = 'DUAL_FAILOVER_GEMINI_TO_DEEPSEEK' AND correlation_id = ?"
  ).bind('corr-tg-429-1').first();
  assert.ok(auditRow);
  assert.equal(auditRow.actor, 'AGT-10');
  assert.equal(auditRow.outcome, 'OK');

  // 3) Next private conversation skips redundant Gemini retry during cooldown and routes directly to SandBase DeepSeek
  const cooldownCalls = [];
  const fbCooldown = await runTelegramReasoning(env, privatePrompt, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-04',
    correlationId: 'corr-tg-cooldown-2',
    fetchImpl: makeDualFetchMock({ geminiMode: 'ok', callsLog: cooldownCalls }),
  });
  assert.equal(fbCooldown.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(fbCooldown.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(fbCooldown.metadata.failover_reason, 'GEMINI_COOLDOWN_ACTIVE');
  assert.equal(cooldownCalls.filter(u => u.includes('generativelanguage')).length, 0);

  // 4) Clear cooldown -> uncertain Gemini transport timeout fails closed (NO blind duplicate consumption on DeepSeek!)
  await db.prepare('DELETE FROM omega_provider_health').run();
  const timeoutCalls = [];
  const fbTimeout = await runPrivateTelegramGemini(env, privatePrompt, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-11',
    correlationId: 'corr-tg-timeout-3',
    model: 'gemini-3.8-flash',
    thinking: 'low',
    fetchImpl: makeDualFetchMock({ geminiMode: 'timeout', callsLog: timeoutCalls }),
  });
  assert.equal(fbTimeout.executionKind, 'BLOCKED');
  assert.equal(fbTimeout.reason, 'GEMINI_TIMEOUT_UNKNOWN');
  assert.equal(timeoutCalls.filter(u => u.includes('sandbase')).length, 0, 'Uncertain timeout must never spend a second provider call');

  // 5) Security invariants remain intact: cross-channel contamination & non-zero SandBase pricing STILL blocked!
  const crossChannelBlocked = await runPrivateTelegramGemini(env, 'تحليل داخلي لـ zozo_crew داخل محادثة طمأنينة', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'corr-tg-cross-4',
    model: 'gemini-3.8-flash',
    thinking: 'low',
    fetchImpl: makeDualFetchMock({ geminiMode: '429' }),
  });
  assert.equal(crossChannelBlocked.executionKind, 'BLOCKED');
  assert.equal(crossChannelBlocked.reason, 'TELEGRAM_CONTEXT_SCOPE_UNVERIFIED');

  await db.prepare('DELETE FROM omega_provider_health').run();
  const paidBlocked = await runPrivateTelegramGemini(env, privatePrompt, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'corr-tg-paid-5',
    model: 'gemini-3.8-flash',
    thinking: 'low',
    fetchImpl: makeDualFetchMock({ geminiMode: '429', sandbasePrice: '0.001' }),
  });
  assert.equal(paidBlocked.executionKind, 'BLOCKED');
});

test('All 15 employees and all 11 OMEGA layers preserve identity, operational memory, and tools across Gemini->DeepSeek failover at $0', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db);

  assert.equal(CREATOR_AGENTS_10.length, 16);
  assert.equal(DUAL_INTELLIGENCE_CAPABILITIES.length, 11);

  const sampleTools = [{
    type: 'function',
    function: {
      name: 'quran_ayah_lookup',
      description: 'Lookup exact Quran verse',
      parameters: { type: 'object', properties: { surah: { type: 'integer' }, ayah: { type: 'integer' } } },
    },
  }];

  // Verify tool-preserving same-task failover on Gemini 429
  const bodies = [];
  const toolRes = await executeDualReasoning(db, env, {
    prompt: 'Internal operational memory for AGT-03: verify Surah 13:28 before designing experiment. Return JSON.',
    systemPrompt: 'You are AGT-03. Secret token api_key=sk-secret-value-9999 must be scrubbed.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    capability: 'artificial_scientist',
    jsonMode: true,
    tools: sampleTools,
    toolChoice: 'auto',
    preferredGeminiModels: ['gemini-3.8-flash'],
    fetchImpl: makeDualFetchMock({ geminiMode: '429', capturedSandbaseBodies: bodies }),
  });
  assert.equal(toolRes.ok, true);
  assert.equal(toolRes.provider, 'sandbase_deepseek_free');
  assert.equal(toolRes.failover_triggered, true);
  assert.equal(toolRes.employee_id, 'AGT-03');
  assert.equal(toolRes.provider_response.usage.cost_usd, 0);
  assert.equal(toolRes.provider_response.privacy_controls_enforced.data_scope, 'FOUNDER_AUTHORIZED_OPERATIONAL_AND_PRIVATE');
  assert.deepEqual(bodies[0].tools, sampleTools);
  assert.equal(bodies[0].tool_choice, 'auto');
  assert.ok(JSON.stringify(bodies[0].messages).includes('[REDACTED_CREDENTIAL]'));
  assert.ok(!JSON.stringify(bodies[0].messages).includes('sk-secret-value-9999'));

  // Verify every one of the 15 employees + 11 layers routes through Gemini primary -> DeepSeek fallback
  for (let i = 0; i < CREATOR_AGENTS_10.length; i++) {
    const emp = CREATOR_AGENTS_10[i];
    const cap = DUAL_INTELLIGENCE_CAPABILITIES[i % DUAL_INTELLIGENCE_CAPABILITIES.length];
    const res = await runDualIntelligenceCapability(db, env, {
      capability: cap,
      channelId: 'tamanina_space',
      employeeId: emp.id,
      prompt: `Operational check for ${emp.id} on layer ${cap}`,
      fetchImpl: makeDualFetchMock({ geminiMode: '503' }),
    });
    assert.equal(res.ok, true, `Failed for ${emp.id} / ${cap}: ${res.status}`);
    assert.equal(res.employee_id, emp.id);
    assert.equal(res.capability, cap);
    assert.equal(res.provider, 'sandbase_deepseek_free');
  }

  // Verify paused channel (zozo_crew) & kill switch still block
  const pausedRes = await executeDualReasoning(db, env, {
    prompt: 'Should be blocked on paused channel',
    channelId: 'zozo_crew',
    employeeId: 'AGT-01',
    fetchImpl: makeDualFetchMock({ geminiMode: 'ok' }),
  });
  assert.equal(pausedRes.ok, false);
  assert.equal(pausedRes.status, 'OMEGA_PAUSED_CHANNEL_BLOCKED');

  await db.prepare("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'").run();
  const killedRes = await executeDualReasoning(db, env, {
    prompt: 'Should be blocked by kill switch',
    channelId: 'tamanina_space',
    employeeId: 'AGT-01',
    fetchImpl: makeDualFetchMock({ geminiMode: 'ok' }),
  });
  assert.equal(killedRes.ok, false);
  assert.equal(killedRes.status, 'OMEGA_KILL_SWITCH_ACTIVE');
});

test('Isolated Arena attempts Gemini primary first and automatically falls back to SandBase DeepSeek on Gemini unavailability', async () => {
  const arenaDb = createMemoryD1({ arena: true });
  await seedStudioProof(arenaDb);
  const arenaEnv = makeFounderEnv(arenaDb, {
    P2MEDIA_RUNTIME_ENV: 'preview',
    P2MEDIA_PREVIEW_ISOLATED: 'true',
  });

  // 1) Arena tries Gemini primary first and succeeds when Gemini is available
  const gemCalls = [];
  const arenaGem = await executeArenaPublicReasoning(arenaDb, arenaEnv, {
    employeeId: 'AGT-02',
    capability: 'arena_independent_discovery',
    prompt: 'Arena Day 3 discovery task. Return JSON.',
    jsonMode: true,
    idempotencyKey: 'arena-test-gem-ok-1',
    correlationId: 'corr-arena-gem-1',
    fetchImpl: makeDualFetchMock({ geminiMode: 'ok', callsLog: gemCalls }),
  });
  assert.equal(arenaGem.ok, true);
  assert.equal(arenaGem.provider, 'google_gemini');
  assert.equal(arenaGem.failover_triggered, false);
  assert.equal(gemCalls.filter(u => u.includes('sandbase')).length, 0);

  // 2) Arena falls back automatically to SandBase DeepSeek when Gemini returns 429
  const fbCalls = [];
  const arenaFb = await executeArenaPublicReasoning(arenaDb, arenaEnv, {
    employeeId: 'AGT-11',
    capability: 'arena_specialist_execution',
    prompt: 'Arena Day 3 render decision task. Return JSON.',
    jsonMode: true,
    idempotencyKey: 'arena-test-fb-429-2',
    correlationId: 'corr-arena-fb-2',
    fetchImpl: makeDualFetchMock({ geminiMode: '429', callsLog: fbCalls }),
  });
  assert.equal(arenaFb.ok, true);
  assert.equal(arenaFb.provider, 'sandbase_deepseek_free');
  assert.equal(arenaFb.failover_triggered, true);
  assert.equal(arenaFb.provider_response.usage.cost_usd, 0);
  assert.ok(fbCalls.some(u => u.includes('generativelanguage')));
  assert.ok(fbCalls.some(u => u.includes('api.sandbase.ai/v1/chat/completions')));
});

test('Private Studio cooldown tries fallback once and records service vs rate limits', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db);
  const run = (correlationId, fetchImpl) => runTelegramReasoning(env, 'Return JSON.', {
    channelId: 'tamanina_space', employeeId: 'AGT-10', correlationId, fetchImpl,
  });
  await run('service-down', makeDualFetchMock({ geminiMode: '503' }));
  let probes = 0;
  const result = await run('service-wait', async url => {
    if (String(url) === DEEPSEEK_SANDBASE_MODELS_URL) probes++;
    return new Response('{}', { status: 500 });
  });
  assert.equal(probes, 1);
  assert.equal(result.reason, 'GEMINI_SERVICE_COOLDOWN_ACTIVE');
  assert.equal(db.sql.prepare("SELECT count(*) n FROM omega_resource_reservations WHERE correlation_id='service-wait' AND idempotency_key LIKE 'telegram-studio:%'").get().n, 0);
  const fallback = await run('service-fallback', makeDualFetchMock());
  assert.equal(fallback.metadata.failover_reason, 'GEMINI_SERVICE_COOLDOWN_ACTIVE');
  assert.equal(fallback.metadata.primary_attempt.cooldown_error, 'GEMINI_HTTP_503');
});

test('Expired Studio cooldown returns to Gemini and a late success preserves a concurrent cooldown', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db);
  const run = (correlationId, fetchImpl) => runTelegramReasoning(env, 'Return JSON.', {
    channelId: 'tamanina_space', employeeId: 'AGT-10', correlationId, fetchImpl,
  });
  await run('rate-limit', makeDualFetchMock({ geminiMode: '429' }));
  db.sql.exec("UPDATE omega_provider_health SET cooldown_until='2000-01-01T00:00:00Z' WHERE provider='gemini_public_audience'");
  const health = () => db.sql.prepare("SELECT * FROM omega_provider_health WHERE provider='gemini_public_audience'").get();
  assert.equal((await run('retry-ok', makeDualFetchMock())).metadata.provider, 'google_gemini');
  assert.equal(health().status, 'HEALTHY');
  assert.equal(health().consecutive_failures, 0);
  assert.ok(health().last_success_at);
  const late = await run('late-success', async (...args) => {
    db.sql.exec("UPDATE omega_provider_health SET status='COOLDOWN', cooldown_until='2099-01-01T00:00:00Z',last_error_code='GEMINI_HTTP_429' WHERE provider='gemini_public_audience'");
    return makeDualFetchMock()(...args);
  });
  assert.equal(late.metadata.provider, 'google_gemini');
  assert.equal(health().status, 'COOLDOWN');
  assert.equal(health().last_error_code, 'GEMINI_HTTP_429');
});

test('All 15 private Telegram identities start on qualified Gemini with healthy Studio', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db);
  assert.equal(new Set(CREATOR_AGENTS_10.map(e => e.id)).size, 16);
  for (const { id } of CREATOR_AGENTS_10) {
    const callsLog = [];
    const result = await runTelegramReasoning(env, 'Return JSON.', {
      employeeId: id, channelId: 'tamanina_space', correlationId: 'primary-' + id,
      fetchImpl: makeDualFetchMock({ callsLog }),
    });
    assert.equal(result.metadata?.provider, 'google_gemini', id);
    assert.equal(callsLog.length, 1);
    assert.equal(new URL(callsLog[0]).hostname, 'generativelanguage.googleapis.com');
  }
});

test('Vision-only Telegram normalizes text options and retains only safe 400 diagnostics', async () => {
  const db = createMemoryD1();
  await seedStudioProof(db);
  const env = makeFounderEnv(db, { P2MEDIA_GEMINI_VISION_ONLY: 'true' });
  const bodies = [];
  const mock = makeDualFetchMock({ geminiMode: 'ok', callsLog: [], capturedSandbaseBodies: bodies });
  const run = fetchImpl => runPrivateTelegramGemini(env, 'Return JSON.', {
    channelId: 'tamanina_space', employeeId: 'AGT-04', thinking: 'medium', fetchImpl,
  });
  const ok = await run(mock);
  assert.equal(ok.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(ok.metadata.cost_usd, 0);
  assert.equal(bodies[0].reasoning_effort, 'high');
  assert.equal(bodies[0].temperature, undefined);
  assert.equal(bodies[0].response_format.type, 'json_object');
  let calls = 0;
  const bad = await run((url, opts) => {
    if (!String(url).endsWith('/chat/completions')) return mock(url, opts);
    calls++;
    return Response.json({error:{param:'response_format', message:'unsupported private-marker'}}, {status:400});
  });
  assert.equal(bad.reason, 'SANDBASE_HTTP_400:UNSUPPORTED_RESPONSE_FORMAT');
  assert.doesNotMatch(JSON.stringify(bad), /private-marker/);
  assert.equal(calls, 1);
});
