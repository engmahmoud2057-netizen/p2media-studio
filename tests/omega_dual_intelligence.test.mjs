import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  assertZeroCostDeepSeekModel,
  callDeepSeekProvider,
  checkpointReasoningTask,
  DEEPSEEK_FREE_MODEL_ID,
  DEEPSEEK_PAID_MODEL_ID,
  DEEPSEEK_SANDBASE_ECONOMY_MODEL_ID,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_PAID_MODEL_ID,
  DUAL_INTELLIGENCE_CAPABILITIES,
  ensureDualIntelligenceTables,
  evaluateDualQualificationResults,
  executeDualReasoning,
  executePublicAudienceSummary,
  getDeepSeekDailyQuotaUsage,
  getDualIntelligenceStatus,
  getProviderHealth,
  recordDeepSeekQuotaTelemetry,
  resolveDeepSeekProvider,
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
  runContinuousDeepSeekProviderDiscovery,
  runDualIntelligenceCapability,
  sanitizeScopedReasoningContext,
  verifyDeepSeekFreeAvailability,
} from '../functions/_omega-dual-intelligence.js';
import { callGeminiCreator } from '../functions/_creator-core.js';
import { encryptCredentialsServerSide } from '../functions/_resource-manager.js';
import { ensureOmegaTables, recordOmegaEvidence } from '../functions/_omega-foundation.js';
import { proposeFromCouncilObservations } from '../functions/_omega-collective-brain.js';
import { handleHumanDirectorMessage, runTelegramReasoning } from '../functions/api/telegram.js';
import { onRequest as omegaControlHandler } from '../functions/api/omega-control.js';
import { onRequestPost as omegaScheduledPost } from '../functions/api/omega-audit-scheduled.js';
import { probeLiveCapabilities } from '../functions/api/resources.js';

function createMemoryD1() {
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
  return DB;
}

async function seedBaseTables(DB) {
  await ensureOmegaTables(DB);
  await ensureDualIntelligenceTables(DB);
  DB.sql.exec(`
    CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY,
      name_ar TEXT,
      youtube_handle TEXT,
      auto_pilot_enabled INTEGER NOT NULL DEFAULT 1,
      niche TEXT,
      character_bible_json TEXT DEFAULT '{}',
      subscribers_count INTEGER DEFAULT 41,
      total_views INTEGER DEFAULT 10467,
      last_28d_views INTEGER DEFAULT 10467,
      ctr_percent REAL DEFAULT 4.2,
      avg_completion_percent REAL DEFAULT 51.3
    );
    INSERT OR IGNORE INTO creator_channels (id, name_ar, youtube_handle, auto_pilot_enabled, niche)
    VALUES
      ('tamanina_space', 'مساحة طمأنينة', '@tamen94', 1, 'spiritual_reflection'),
      ('zozo_crew', 'عائلة زوزو', '@ZozoAndCrew', 0, 'comedy_cats');
  `);
}

function fakeFreeEndpointsResponse(activeCount = 1) {
  const endpoints = activeCount > 0
    ? [{
        name: 'Chutes (:free)',
        provider_name: 'Chutes',
        context_length: 131072,
        max_completion_tokens: 8192,
        status: 0,
        uptime_last_30m: 99.5,
        pricing: { prompt: '0', completion: '0', request: '0' },
        supported_parameters: ['reasoning', 'include_reasoning', 'reasoning_effort', 'response_format'],
      }]
    : [];
  return new Response(JSON.stringify({ data: { id: DEEPSEEK_FREE_MODEL_ID, endpoints } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('Requirement 3 & 20: fails closed by default and strictly blocks paid DeepSeek routes or non-zero pricing', () => {
  assert.equal(resolveDualIntelligenceMode({}), 'disabled');
  assert.equal(resolveDualIntelligenceMode({ P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active' }), 'active');
  assert.throws(() => assertZeroCostDeepSeekModel(DEEPSEEK_PAID_MODEL_ID), /DEEPSEEK_PAID_ROUTE_BLOCKED/);
  assert.throws(
    () => assertZeroCostDeepSeekModel(DEEPSEEK_FREE_MODEL_ID, { prompt: '0.000000045', completion: '0.00000025' }),
    /DEEPSEEK_PAID_ROUTE_BLOCKED/,
  );
  assert.equal(assertZeroCostDeepSeekModel(DEEPSEEK_FREE_MODEL_ID, { prompt: '0', completion: '0', request: '0' }), true);
});

test('Requirement 2 & 14: verifyDeepSeekFreeAvailability rejects 0 active endpoints, missing keys, and unverified privacy', async () => {
  const zeroEndpoints = await verifyDeepSeekFreeAvailability(
    { OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000', P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true' },
    { fetchImpl: async () => fakeFreeEndpointsResponse(0) },
  );
  assert.equal(zeroEndpoints.available, false);
  assert.ok(zeroEndpoints.blockers.includes('DEEPSEEK_FREE_ZERO_ACTIVE_ENDPOINTS'));

  const missingKey = await verifyDeepSeekFreeAvailability(
    {},
    { fetchImpl: async () => fakeFreeEndpointsResponse(1) },
  );
  assert.equal(missingKey.available, false);
  assert.ok(missingKey.blockers.includes('OPENROUTER_API_KEY_MISSING'));
  assert.ok(missingKey.blockers.includes('OPENROUTER_PRIVACY_UNVERIFIED'));

  const ready = await verifyDeepSeekFreeAvailability(
    {
      OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
      P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true',
      P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
    },
    { fetchImpl: async () => fakeFreeEndpointsResponse(1) },
  );
  assert.equal(ready.available, true);
  assert.equal(ready.production_eligible, true);
  assert.equal(ready.zero_spend_verified, true);
  assert.equal(ready.reasoning_supported, true);
});

test('Requirement 1, 4, 12, 13 & 17: Gemini 429 triggers cooldown, avoids redundant Gemini retries, and fails over directly to DeepSeek with telemetry & privacy controls', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);

  let geminiHttpCalls = 0;
  let openrouterChatCalls = 0;
  let lastOpenRouterBody = null;

  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      geminiHttpCalls += 1;
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota exceeded' } }), { status: 429 });
    }
    if (u.includes('/endpoints')) {
      return fakeFreeEndpointsResponse(1);
    }
    if (u.includes('openrouter.ai/api/v1/chat/completions')) {
      openrouterChatCalls += 1;
      lastOpenRouterBody = JSON.parse(opts.body || '{}');
      return new Response(JSON.stringify({
        id: 'gen-ds-001',
        model: DEEPSEEK_FREE_MODEL_ID,
        choices: [{
          message: {
            content: JSON.stringify({ intent: 'QUESTION', answer: 'الاعتماد المزدوج على جيميني ثم ديب سيك شغال بميزانية 0 دولار.' }),
            reasoning: 'Analyzed risk cleanly.',
          },
        }],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 45,
          total_tokens: 165,
          cost: 0,
          completion_tokens_details: { reasoning_tokens: 20 },
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const env = {
    DB,
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    GEMINI_API_KEY: 'AIzaSyFakeKeyForTesting1234567890123456',
    OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
    P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
  };

  // First call: tries Gemini -> hits 429 -> sets cooldown -> fails over directly to DeepSeek
  const first = await executeDualReasoning(DB, env, {
    prompt: 'اقترح خطة طوارئ ذكية لقناة مساحة طمأنينة بميزانية 0 دولار.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    capability: 'collective_brain',
    preferredGeminiModels: ['gemini-3-flash-preview'],
    jsonMode: true,
    thinkingLevel: 'low',
    fetchImpl,
  });

  assert.equal(first.ok, true);
  assert.equal(first.provider, 'openrouter_deepseek_free');
  assert.equal(first.model, DEEPSEEK_FREE_MODEL_ID);
  assert.equal(first.failover_triggered, true);
  assert.equal(first.gemini_skipped_cooldown, false);
  assert.equal(geminiHttpCalls, 1);
  assert.equal(openrouterChatCalls, 1);
  assert.equal(lastOpenRouterBody.provider.allow_fallbacks, false);
  assert.equal(lastOpenRouterBody.provider.data_collection, 'deny');
  assert.equal(lastOpenRouterBody.reasoning.effort, 'low');
  assert.equal(first.provider_response.usage.cost_usd, 0);
  assert.equal(first.provider_response.usage.reasoning_tokens, 20);

  const gHealth = await getProviderHealth(DB, 'gemini');
  assert.equal(gHealth.cooldown_active, true);
  assert.equal(gHealth.last_error_code, 'GEMINI_HTTP_429');

  // Second call while cooldown is active: MUST skip Gemini completely (0 extra Gemini HTTP calls!)
  const second = await executeDualReasoning(DB, env, {
    prompt: 'هل توجد ملاحظة أخرى عن احتفاظ الجمهور؟',
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    capability: 'collective_brain',
    preferredGeminiModels: ['gemini-3-flash-preview'],
    fetchImpl,
  });
  assert.equal(second.ok, true);
  assert.equal(second.gemini_skipped_cooldown, true);
  assert.equal(geminiHttpCalls, 1);
  assert.equal(openrouterChatCalls, 2);

  const trace = DB.sql.prepare('SELECT provenance_class, fallback_reason FROM omega_execution_traces WHERE execution_id = ?').get(first.trace_id);
  assert.equal(trace.provenance_class, 'PARTIAL_OMEGA');
  assert.equal(trace.fallback_reason, 'GEMINI_HTTP_429');
});

test('Requirement 5 & 16: Active Dual mode suppresses Groq & Workers AI fallbacks while preserving them when disabled', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);

  let groqCalls = 0;
  let workersAiCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api.groq.com')) groqCalls += 1;
    if (u.includes('openrouter.ai/api/v1/models')) return fakeFreeEndpointsResponse(0);
    return new Response('{}', { status: 429 });
  };

  try {
    const baseEnv = {
      DB,
      GEMINI_API_KEY: 'AIzaSyFakeKeyForTesting1234567890123456',
      GROQ_API_KEY: 'gsk_fake_groq_key_1234567890123456',
      OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
      P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true',
      P2MEDIA_TEST_MOCK_QUOTA: 'true',
      P2MEDIA_TELEGRAM_PREFER_GROQ: 'true',
      P2MEDIA_TELEGRAM_GROQ_QUALIFICATION_REF: 'QUAL-GROQ-TEST',
      P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT: 'true',
      P2MEDIA_TELEGRAM_GROQ_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_TELEGRAM_GROQ_SPARE_CALLS: '50',
      P2MEDIA_TELEGRAM_WORKERS_AI_QUALIFICATION_REF: 'QUAL-WAI-TEST',
      P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'true',
      P2MEDIA_TELEGRAM_WORKERS_AI_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_TELEGRAM_WORKERS_AI_SPARE_CALLS: '20',
      AI: { async run() { workersAiCalls += 1; return { id: 'w1', model: '@cf/openai/gpt-oss-120b', response: '{"answer":"legacy"}' }; } },
    };

    // In active Dual mode, Groq & Workers AI MUST NOT run when Gemini + DeepSeek fail!
    const dualTg = await runTelegramReasoning(
      { ...baseEnv, P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active' },
      'سؤال للموظف في الوضع المزدوج',
      { channelId: 'tamanina_space', correlationId: 'corr-dual-suppress-1' },
    );
    assert.equal(groqCalls, 0);
    assert.equal(workersAiCalls, 0);
    assert.equal(dualTg.checkpointed, true);
    assert.ok(dualTg.checkpoint_id?.startsWith('OMG-CHK-'));

    const dualCore = await callGeminiCreator(
      { ...baseEnv, P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active' },
      'اختبار من قلب النظام',
      { channelId: 'tamanina_space', preferredModels: ['gemini-3-flash-preview'] },
    );
    assert.equal(dualCore, null);
    assert.equal(groqCalls, 0);

    // When disabled (legacy preservation), Groq still works cleanly as before
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('api.groq.com')) {
        groqCalls += 1;
        return new Response(JSON.stringify({ id: 'groq-1', model: 'openai/gpt-oss-120b', choices: [{ message: { content: 'legacy ok' } }] }), { status: 200 });
      }
      return new Response('{}', { status: 429 });
    };
    const legacyRes = await callGeminiCreator(
      { ...baseEnv, P2MEDIA_DUAL_INTELLIGENCE_MODE: 'disabled' },
      'اختبار الحفاظ على التكامل القديم',
      { channelId: 'tamanina_space', preferredModels: ['gemini-3-flash-preview'] },
    );
    assert.equal(groqCalls, 1);
    assert.equal(legacyRes.model, 'groq:llama-3.3-70b-versatile');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Requirement 15: Both models unavailable checkpoints durably and auto-resumes when DeepSeek recovers', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  let endpointsOnline = false;

  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) return new Response('{}', { status: 429 });
    if (u.includes('/endpoints')) return fakeFreeEndpointsResponse(endpointsOnline ? 1 : 0);
    if (u.includes('openrouter.ai/api/v1/chat/completions')) {
      return new Response(JSON.stringify({
        id: 'resumed-ds-01',
        model: DEEPSEEK_FREE_MODEL_ID,
        choices: [{ message: { content: 'تم استئناف المهمة بنجاح عبر DeepSeek بعد عودة الموارد.' } }],
        usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60, cost: 0 },
      }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const env = {
    DB,
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    GEMINI_API_KEY: 'AIzaSyFakeKeyForTesting1234567890123456',
    OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
    P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
  };

  const pausedAttempt = await executeDualReasoning(DB, env, {
    prompt: 'حلل أداء الأسبوع الماضي لقناة مساحة طمأنينة',
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    capability: 'artificial_scientist',
    preferredGeminiModels: ['gemini-3-flash-preview'],
    fetchImpl,
  });
  assert.equal(pausedAttempt.ok, false);
  assert.equal(pausedAttempt.checkpointed, true);
  assert.equal(pausedAttempt.status, 'CHECKPOINTED_AWAITING_RESOURCES');

  // While still unavailable, auto-resume stays safely idle
  const earlyResume = await resumeCheckpointedReasoningTasks(DB, env, { fetchImpl });
  assert.equal(earlyResume.resumed, 0);

  // Now DeepSeek recovers -> checkpoint resumes automatically!
  endpointsOnline = true;
  const recovered = await resumeCheckpointedReasoningTasks(DB, env, { fetchImpl });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.resumed, 1);
  assert.equal(recovered.results[0].provider, 'openrouter_deepseek_free');
  assert.equal(recovered.results[0].status, 'COMPLETED');

  const chkRow = DB.sql.prepare('SELECT status, resumed_trace_id FROM omega_reasoning_checkpoints WHERE id = ?').get(pausedAttempt.checkpoint_id);
  assert.equal(chkRow.status, 'COMPLETED');
  assert.ok(chkRow.resumed_trace_id);
});

test('Production checkpoints remain pending without verified spare quota, before contacting providers', async () => {
  const DB = createMemoryD1();
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    GEMINI_API_KEY: 'configured-key-is-not-quota', P2MEDIA_TEST_MOCK_QUOTA: 'true' };
  const pending = await checkpointReasoningTask(DB, {
    prompt: 'Draft a private, channel-scoped plan', channelId: 'tamanina_space',
  });
  let fetches = 0;
  for (let i = 0; i < 5; i += 1) {
    const resumed = await resumeCheckpointedReasoningTasks(DB, env, {
      fetchImpl: async () => { fetches += 1; throw new Error('Provider contacted without quota'); },
    });
    assert.deepEqual(resumed, { ok: false, resumed: 0, skipped_reason: 'OMEGA_SPARE_QUOTA_UNVERIFIED' });
  }
  const row = DB.sql.prepare('SELECT status, attempts FROM omega_reasoning_checkpoints WHERE id = ?').get(pending.checkpoint_id);
  assert.equal(fetches, 0);
  assert.equal(row.status, 'CHECKPOINTED_AWAITING_RESOURCES');
  assert.equal(row.attempts, 1);
});

test('A failed persistence prerequisite does not produce a usable checkpoint ID', async () => {
  const result = await checkpointReasoningTask(null, { prompt: 'Plan analysis', channelId: 'tamanina_space' });
  assert.equal(result.persisted, false);
  assert.equal(result.checkpoint_id, null);
  assert.equal(result.status, 'D1_DB_UNAVAILABLE');
});

test('Requirement 6, 14 & 18: Context privacy redaction, P0 cross-channel blocker, and 15-employee identity preservation after DeepSeek failover', async () => {
  // 1) Credential scrubbing & cross-channel blocking
  const scrubbed = sanitizeScopedReasoningContext(
    'My token is AIzaSyFakeSecretFixture123456789012 and sk-or-v1-fakefixture12345678901234',
    { channelId: 'tamanina_space' },
  );
  assert.ok(!scrubbed.text.includes('AIzaSy'));
  assert.ok(!scrubbed.text.includes('sk-or-v1-'));
  assert.equal(scrubbed.redacted_credentials_count, 2);

  assert.throws(
    () => sanitizeScopedReasoningContext('شوف حلقة زوزو وبندق الكوميدية النهاردة', { channelId: 'tamanina_space' }),
    /DUAL_CROSS_CHANNEL_CONTEXT_BLOCKED/,
  );

  // 2) Full live Telegram director conversation test with employee Salma (AGT-03) on Gemini->DeepSeek failover
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) return new Response('{}', { status: 429 });
    if (u.includes('/endpoints')) return fakeFreeEndpointsResponse(1);
    if (u.includes('openrouter.ai/api/v1/chat/completions')) {
      return new Response(JSON.stringify({
        id: 'tg-ds-99',
        model: DEEPSEEK_FREE_MODEL_ID,
        choices: [{
          message: {
            content: JSON.stringify({
              intent: 'QUESTION',
              answer: 'الاحتفاظ على آخر 28 يوم في مساحة طمأنينة 51.3% وبنقترح اختبار عنوان أوضح بدون تغيير هوية القناة.',
            }),
          },
        }],
        usage: { prompt_tokens: 90, completion_tokens: 35, total_tokens: 125, cost: 0 },
      }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  try {
    const env = {
      DB,
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
      OMEGA_ENABLED: 'true',
      GEMINI_API_KEY: 'AIzaSyFakeKeyForTesting1234567890123456',
      OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
      P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_TEST_MOCK_QUOTA: 'true',
      P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-TEST',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3-flash-preview',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    };

    const res = await handleHumanDirectorMessage(env, {
      channelId: 'tamanina_space',
      userText: 'يا سلمى إيه رأيك في نسبة الاحتفاظ الحالية؟',
      lockedEmployeeId: 'AGT-03',
      trustedOperator: true,
    });

    assert.equal(res.specialist_id, 'AGT-03');
    assert.equal(res.channel_id, 'tamanina_space');
    assert.ok(res.reply_ar.includes('سلمى'));
    assert.ok(res.reply_ar.includes('51.3%'));
    assert.ok(!/زوزو|بندق/.test(res.reply_ar));
    assert.ok(res.trace_id);
    const traceRow = DB.sql.prepare('SELECT employee_id, channel_id, actual_model_and_provider_json FROM omega_execution_traces WHERE execution_id = ?').get(res.trace_id);
    assert.equal(traceRow.employee_id, 'AGT-03');
    assert.equal(traceRow.channel_id, 'tamanina_space');
    assert.ok(traceRow.actual_model_and_provider_json.includes(DEEPSEEK_FREE_MODEL_ID));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Requirement 7, 8, 9 & 10: Phases 1-11 capabilities route cleanly, reject unmeasured equivalence claims, and wire omega-control & resources diagnostics', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  const ev = await recordOmegaEvidence(DB, {
    channelId: 'tamanina_space',
    sourceType: 'youtube_analytics_v2',
    metricName: 'avg_completion_percent',
    metricValue: 51.3,
    sampleSize: 100,
    provenance: { source: 'test_fixture' },
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) return new Response('{}', { status: 429 });
    if (u.includes('/endpoints')) return fakeFreeEndpointsResponse(1);
    if (u.includes('openrouter.ai/api/v1/chat/completions')) {
      return new Response(JSON.stringify({
        id: 'cap-ds-01',
        model: DEEPSEEK_FREE_MODEL_ID,
        choices: [{ message: { content: JSON.stringify({ stance: 'SUPPORT', proposal_ar: 'اقتراح اختبار فرضية بدون تكرار', critique_ar: 'النقد جاهز ومستند للأدلة.' }) } }],
        usage: { prompt_tokens: 70, completion_tokens: 28, total_tokens: 98, cost: 0 },
      }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  try {
    const env = {
      DB,
      STUDIO_BRIDGE_KEY: 'test-bridge-secret-123456',
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
      P2MEDIA_MEETING_OMEGA_COLLABORATION: 'true',
      P2MEDIA_OMEGA_COLLAB_QUALIFICATION_REF: 'QUAL-COL',
      P2MEDIA_OMEGA_COLLAB_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_OMEGA_COLLAB_SPARE_CALLS: '20',
      OPENROUTER_API_KEY: 'sk-or-v1-test0000000000000000000',
      P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_SCHEDULED_OMEGA_AUDIT: 'false',
    };

    // 1) All 11 capability names registered & executable
    assert.ok(DUAL_INTELLIGENCE_CAPABILITIES.includes('collective_brain'));
    assert.ok(DUAL_INTELLIGENCE_CAPABILITIES.includes('synapse_knowledge_fusion'));
    assert.ok(DUAL_INTELLIGENCE_CAPABILITIES.includes('fractal_skill_composition'));

    const capOut = await runDualIntelligenceCapability(DB, env, {
      capability: 'recursive_meta_learning',
      channelId: 'tamanina_space',
      employeeId: 'AGT-14',
      prompt: 'قيم ضعف استراتيجية اختيار العنوان الحالية.',
    });
    assert.equal(capOut.ok, true);
    assert.equal(capOut.model, DEEPSEEK_FREE_MODEL_ID);

    // 2) Collective Brain Phase 2 proposal reaches DeepSeek via callGeminiCreator when Gemini is absent in active mode
    const colOut = await proposeFromCouncilObservations(DB, env, {
      channelId: 'tamanina_space',
      evidenceIds: [ev.id],
    });
    assert.equal(colOut.shadow_mode, true);
    assert.ok(colOut.proposal_id || colOut.status);

    // 3) Honest qualification evaluator rejects unmeasured equivalence (including solo DeepSeek when Gemini 429s!)
    const unverifiedEval = evaluateDualQualificationResults([
      { gemini: { ok: true, latency_ms: 400, score: 1, total_tokens: 100 }, deepseek: { ok: false, latency_ms: 0, score: 0, total_tokens: 0 } },
    ]);
    assert.equal(unverifiedEval.qualified, false);
    assert.equal(unverifiedEval.equivalence_claim_allowed, false);
    assert.equal(unverifiedEval.status, 'BLOCKED_NO_DEEPSEEK_EXECUTION');

    const soloNoGemini = evaluateDualQualificationResults(
      Array.from({ length: 8 }, () => ({
        gemini: { ok: false, quota_exhausted: true, latency_ms: 350, score: 0, total_tokens: 0 },
        deepseek: { ok: true, latency_ms: 15000, score: 1, total_tokens: 600 },
      })),
    );
    assert.equal(soloNoGemini.qualified, true);
    assert.equal(soloNoGemini.equivalence_claim_allowed, false);

    // 4) Diagnostics & control plane endpoints work cleanly
    const resDiag = await probeLiveCapabilities(env);
    assert.equal(resDiag.probes.groq_free_api.status, 'optional_not_set'); // preserved cleanly!
    assert.equal(resDiag.probes.deepseek_v41_flash_free.architecture, 'DUAL_GEMINI_DEEPSEEK');

    const ctrlReq = new Request('https://p2media-studio.pages.dev/api/omega-control?view=dual_intelligence_status&probe_live=1', {
      headers: { authorization: 'Bearer test-bridge-secret-123456' },
    });
    const ctrlResp = await omegaControlHandler({ request: ctrlReq, env });
    assert.equal(ctrlResp.status, 200);
    const ctrlJson = await ctrlResp.json();
    assert.equal(ctrlJson.dual_intelligence.mode, 'active');

    const ctrlResumeResp = await omegaControlHandler({
      request: new Request('https://p2media-studio.pages.dev/api/omega-control', {
        method: 'POST',
        headers: { authorization: 'Bearer test-bridge-secret-123456', 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'resume_reasoning_checkpoints', channel_id: 'tamanina_space', max_items: 2 }),
      }),
      env,
    });
    assert.equal(ctrlResumeResp.status, 200);

    const auditDisabled = await omegaScheduledPost({
      request: new Request('https://p2media-studio.pages.dev/api/omega-audit-scheduled', {
        method: 'POST',
        headers: { authorization: 'Bearer test-bridge-secret-123456', 'content-type': 'application/json' },
        body: JSON.stringify({ scheduled_time_ms: Date.now() }),
      }),
      env,
    });
    assert.equal(auditDisabled.status, 200);

    const statusObj = await getDualIntelligenceStatus(DB, env, { includeLiveProbe: true });
    assert.equal(statusObj.secondary.preflight.available, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Requirement 1-4 & 6-7: SandBase onboarded provider enforces $0.00 :free lock, fails over from Gemini 429, tracks 200 RPD quota, and runs $0 provider discovery', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);

  assert.equal(resolveDeepSeekProvider({ P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase' }), 'sandbase');
  assert.equal(resolveDeepSeekProvider({ SANDBASE_API_KEY: 'sk-test1234567890abcdef1234567890abcd' }), 'sandbase');
  assert.equal(assertZeroCostDeepSeekModel(DEEPSEEK_SANDBASE_FREE_MODEL_ID), true);
  assert.throws(() => assertZeroCostDeepSeekModel(DEEPSEEK_SANDBASE_PAID_MODEL_ID), /DEEPSEEK_PAID_ROUTE_BLOCKED/);
  assert.throws(() => assertZeroCostDeepSeekModel(DEEPSEEK_SANDBASE_ECONOMY_MODEL_ID), /DEEPSEEK_PAID_ROUTE_BLOCKED/);

  // Redacts SandBase keys too
  const redacted = sanitizeScopedReasoningContext('key SANDBASE_API_KEY=sk-ab2c778fb5de32fd606762692356b11bf358e6b4ac2b99700db25bb7ada1d2f9', {
    channelId: 'tamanina_space',
  });
  assert.equal(redacted.text.includes('ab2c778'), false);
  assert.ok(redacted.redacted_credentials_count >= 1);

  let sbChatCalls = 0;
  let lastSbBody = null;
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota exhausted' } }), { status: 429 });
    }
    if (u === 'https://api.sandbase.ai/v1/models') {
      return new Response(JSON.stringify({
        data: [
          { id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, object: 'model', owned_by: 'deepseek' },
          { id: DEEPSEEK_SANDBASE_PAID_MODEL_ID, object: 'model', owned_by: 'deepseek' },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u === `https://api.sandbase.ai/v1/models/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`) {
      return new Response(JSON.stringify({ enabled: true, id: '01234567-abcd-4321-9876-fedcba987654', name: DEEPSEEK_SANDBASE_FREE_MODEL_ID, model_card: { prompt_token_price: '0', completion_token_price: '0' } }), { status: 200 });
    }
    if (u === 'https://api.sandbase.ai/v1/chat/completions') {
      sbChatCalls += 1;
      lastSbBody = JSON.parse(opts.body || '{}');
      return new Response(JSON.stringify({
        id: 'sb-test-001',
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{
          message: {
            role: 'assistant',
            content: JSON.stringify({ intent: 'QUESTION', answer: 'ساندبيز شغال بـ 0 دولار ويدعم الاستدلال باللهجة المصرية.' }),
            reasoning_content: 'Thought through Egyptian Arabic founder question carefully.',
          },
        }],
        usage: {
          prompt_tokens: 90,
          completion_tokens: 40,
          completion_tokens_details: { reasoning_tokens: 18 },
          total_tokens: 130,
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('sandbase.ai/models/deepseek.md')) {
      return new Response('# DeepSeek\n- `deepseek/deepseek-v4.1-flash:free`; $0 per 1M', { status: 200 });
    }
    if (u.includes('openrouter.ai/api/v1/models')) {
      return new Response(JSON.stringify({ data: { endpoints: [] } }), { status: 200 });
    }
    if (u.includes('orcarouter.ai/api/free-package/public')) {
      return new Response(JSON.stringify({
        data: {
          models: [{ free_alias: 'deepseek/deepseek-v4.1-flash-free' }],
          free_tier: { tiers: [{ min_paid_usd: 0, rpm: 10, rpd: 50 }] },
        },
      }), { status: 200 });
    }
    if (u.includes('api-docs.deepseek.com/updates')) {
      return new Response('<html>DeepSeek-V4.1-Flash release notes</html>', { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const env = {
    DB,
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    GEMINI_API_KEY: 'AIzaSyFakeKeyForTesting1234567890123456',
    SANDBASE_API_KEY: 'sk-test1234567890abcdef1234567890abcdef1234567890abcdef1234567890ab',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
    P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '0.000001',
    STUDIO_BRIDGE_KEY: 'test-bridge-secret-123456',
  };

  const avail = await verifyDeepSeekFreeAvailability(env, { fetchImpl });
  assert.equal(avail.available, true);
  assert.equal(avail.production_eligible, true);
  assert.equal(avail.provider, 'sandbase_deepseek_free');
  assert.equal(avail.model_id, DEEPSEEK_SANDBASE_FREE_MODEL_ID);
  assert.equal(avail.reasoning_supported, true);

  const missingPrice = await verifyDeepSeekFreeAvailability(env, { endpointsData: { data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] } });
  assert.equal(missingPrice.production_eligible, false);
  assert.ok(missingPrice.blockers.includes('SANDBASE_PRICING_UNVERIFIED_OR_PAID'));
  const paidPrice = await verifyDeepSeekFreeAvailability(env, { endpointsData: { data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }], model_card: { prompt_token_price: '0', completion_token_price: '1' } } });
  assert.equal(paidPrice.production_eligible, false);
  const unverified = await callDeepSeekProvider({ ...env, P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'false' }, 'test', { fetchImpl });
  assert.equal(unverified.ok, false);
  assert.equal(sbChatCalls, 0);

  for (const spendCap of [undefined, '', '-1']) {
    const missingCap = await callDeepSeekProvider({ ...env, P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: spendCap }, 'test', { fetchImpl });
    assert.equal(missingCap.ok, false);
    assert.equal(missingCap.error_code, 'SANDBASE_SPEND_CAP_UNVERIFIED');
    assert.equal(sbChatCalls, 0);
  }

  const badCap = await verifyDeepSeekFreeAvailability({ ...env, P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '10' }, { fetchImpl });
  assert.equal(badCap.available, false);
  assert.ok(badCap.blockers.includes('DEEPSEEK_PAID_ROUTE_DETECTED'));

  // Gemini 429 fails over cleanly to SandBase :free without sending OpenRouter-only keys
  const failRes = await executeDualReasoning(DB, env, {
    prompt: 'قارن خطة النشر لمساحة طمأنينة بأسلوب مصري واضح.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    capability: 'telegram_executive_reasoning',
    preferredGeminiModels: ['gemini-3-flash-preview'],
    jsonMode: true,
    fetchImpl,
  });
  assert.equal(failRes.ok, true);
  assert.equal(failRes.failover_triggered, true);
  assert.equal(failRes.provider, 'sandbase_deepseek_free');
  assert.equal(failRes.model, DEEPSEEK_SANDBASE_FREE_MODEL_ID);
  assert.equal(sbChatCalls, 1);
  assert.equal(lastSbBody.provider, undefined); // Clean OpenAI schema on SandBase!
  assert.equal(lastSbBody.model, DEEPSEEK_SANDBASE_FREE_MODEL_ID);

  // Daily quota telemetry incremented & caps cleanly at soft ceiling
  const q1 = await getDeepSeekDailyQuotaUsage(DB, 'sandbase');
  assert.equal(q1.requests_count, 1);
  assert.equal(q1.daily_limit, 200);
  await recordDeepSeekQuotaTelemetry(DB, { provider: 'sandbase', status: 200, tokens: 100, latencyMs: 1200 });
  const capped = await callDeepSeekProvider({ ...env, P2MEDIA_SANDBASE_SAFE_DAILY_CEILING: '2' }, 'test', {
    db: DB,
    fetchImpl,
  });
  assert.equal(capped.ok, false);
  assert.equal(capped.error_code, 'SANDBASE_DAILY_FREE_QUOTA_REACHED');
  assert.equal(capped.quota_exhausted, true);

  // Continuous $0.00 provider discovery records evidence & NEVER auto-activates unverified routers
  const discovery = await runContinuousDeepSeekProviderDiscovery(DB, env, { fetchImpl });
  assert.equal(discovery.ok, true);
  assert.equal(discovery.additional_spend_usd, 0);
  assert.equal(discovery.auto_deployed, false);
  assert.equal(discovery.candidates.find((c) => c.provider === 'sandbase')?.auto_activation_allowed, false);
  assert.equal(discovery.candidates.find((c) => c.provider === 'orcarouter')?.auto_activation_allowed, false);

  const resDiag = await probeLiveCapabilities({ ...env, OPENROUTER_API_KEY: '' });
  assert.equal(resDiag.probes.sandbase_free_api.status, 'configured_unverified');
});


test('Unknown Gemini outcome does not retry another model or invoke DeepSeek', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  let geminiCalls = 0;
  let otherCalls = 0;
  const result = await executeDualReasoning(DB, {
    GEMINI_API_KEY: 'test-key', OPENROUTER_API_KEY: 'test-key',
    P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
  }, {
    prompt: 'Test request', channelId: 'tamanina_space',
    preferredGeminiModels: ['gemini-3-flash-preview', 'gemini-3.8-flash'],
    fetchImpl: async (url) => {
      if (String(url).includes('generativelanguage.googleapis.com')) { geminiCalls++; throw new Error('timeout'); }
      otherCalls++; throw new Error('unexpected provider request');
    },
  });
  assert.equal(result.status, 'GEMINI_OUTCOME_UNCERTAIN');
  assert.equal(geminiCalls, 1);
  assert.equal(otherCalls, 0);
});

test('SandBase quota is reserved atomically before calls and denies requests without a ledger', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  let chatCalls = 0;
  const env = { SANDBASE_API_KEY: 'test-key', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
    P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '0.000001',
    P2MEDIA_SANDBASE_SAFE_DAILY_CEILING: '1' };
  const fetchImpl = async (url) => {
    const target = String(url);
    if (target.endsWith('/v1/models')) return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] });
    if (target.includes('/v1/models/')) return Response.json({ enabled: true, id: '01234567-abcd-4321-9876-fedcba987654', name: DEEPSEEK_SANDBASE_FREE_MODEL_ID, model_card: { prompt_token_price: '0', completion_token_price: '0' } });
    if (target.endsWith('/v1/chat/completions')) {
      chatCalls++;
      return Response.json({ id: 'sb-atomic-fixture', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, choices: [{ message: { content: 'ok' } }] });
    }
    throw Error('unexpected request');
  };
  const noDb = await callDeepSeekProvider(env, 'test', { fetchImpl });
  assert.equal(noDb.error_code, 'SANDBASE_QUOTA_LEDGER_UNAVAILABLE');
  const results = await Promise.all([
    callDeepSeekProvider(env, 'first', { fetchImpl, db: DB }),
    callDeepSeekProvider(env, 'second', { fetchImpl, db: DB }),
  ]);
  assert.equal(chatCalls, 1);
  assert.equal(results.filter((item) => item.ok).length, 1);
  assert.equal(results.filter((item) => item.error_code === 'SANDBASE_DAILY_FREE_QUOTA_REACHED').length, 1);
});


test('Production dual execution fails before provider calls without verified central quota', async () => {
  const DB = createMemoryD1(); await seedBaseTables(DB);
  let calls = 0;
  const result = await executeDualReasoning(DB, { P2MEDIA_RUNTIME_ENV: 'production', GEMINI_API_KEY: 'test' }, {
    prompt: 'test', channelId: 'tamanina_space', fetchImpl: async () => { calls++; throw Error('unexpected'); },
  });
  assert.equal(result.status, 'OMEGA_SPARE_QUOTA_UNVERIFIED');
  assert.equal(calls, 0);
});

test('DeepSeek providers cannot infer from a public listing without fresh quota and privacy qualification', async () => {
  const sandbaseFixture = {
    data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, enabled: true }],
    model_card: { prompt_token_price: '0', completion_token_price: '0' },
  };
  for (const provider of ['sandbase', 'openrouter']) {
    let chatCalls = 0;
    const fetchImpl = async (url) => {
      if (String(url).endsWith('/chat/completions')) { chatCalls++; throw new Error('must not call inference'); }
      return provider === 'sandbase' ? Response.json(sandbaseFixture) : fakeFreeEndpointsResponse(1);
    };
    const env = {
      SANDBASE_API_KEY: 'testing-fixture', OPENROUTER_API_KEY: 'testing-fixture',
      P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true', P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'true',
      P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    };
    for (const [expiry, code] of [['', 'DEEPSEEK_QUOTA_UNVERIFIED'], ['invalid', 'DEEPSEEK_QUOTA_UNVERIFIED'],
      ['2000-01-01T00:00:00Z', 'DEEPSEEK_QUOTA_EXPIRED']]) {
      const result = await callDeepSeekProvider({ ...env, P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: expiry }, 'fixture', { provider, fetchImpl });
      assert.equal(result.ok, false);
      assert.ok(result.blockers.includes(code));
    }
    const privacy = await callDeepSeekProvider({
      ...env, P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
      P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'false', P2MEDIA_OPENROUTER_PRIVACY_VERIFIED: 'false',
    }, 'fixture', { provider, fetchImpl });
    assert.equal(privacy.ok, false);
    assert.equal(chatCalls, 0);
  }
});

test('Production-shaped dual accounting settles both actual attempts, checks receipts, and fails closed on ledger errors', async () => {
  for (const variant of ['accepted', 'missing_receipt', 'settlement_failed']) {
    const DB = createMemoryD1();
    try {
      await seedBaseTables(DB);
      if (variant === 'settlement_failed') {
        DB.sql.exec(`CREATE TRIGGER fixture_fail_dual_settlement BEFORE UPDATE OF status
          ON omega_resource_reservations WHEN NEW.status='RECONCILED'
          BEGIN SELECT RAISE(ABORT, 'fixture: settlement failed'); END`);
      }
      const env = { P2MEDIA_RUNTIME_ENV: 'production', GEMINI_API_KEY: 'gemini-test-only',
        SANDBASE_API_KEY: 'sandbase-test-only', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
        P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
        P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(),
        P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '0.000001',
        P2MEDIA_SANDBASE_SAFE_DAILY_CEILING: '10' };
      const called = [];
      const result = await executeDualReasoning(DB, env, {
        channelId: 'tamanina_space', employeeId: 'AGT-03', prompt: 'synthetic bounded fixture',
        preferredGeminiModels: ['gemini-3-flash-preview'],
        reserveBudget: { verifiedSpareQuota: true, spareQuotaRemaining: 150 },
        fetchImpl: async (value) => {
          const url = String(value);
          if (url.includes('generativelanguage.googleapis.com')) {
            called.push('gemini'); return new Response('{}', { status: 429 });
          }
          if (url.endsWith('/v1/models')) return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] });
          if (url.includes('/v1/models/')) return Response.json({ enabled: true, id: '01234567-abcd-4321-9876-fedcba987654', name: DEEPSEEK_SANDBASE_FREE_MODEL_ID, model_card: { prompt_token_price: '0', completion_token_price: '0' } });
          if (url.endsWith('/v1/chat/completions')) {
            called.push('deepseek');
            return Response.json({ model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
              ...(variant === 'missing_receipt' ? {} : { id: 'fixture-upstream-id' }),
              choices: [{ message: { content: 'fixture reply' } }], usage: { prompt_tokens: 5, completion_tokens: 4, cost: 0 } });
          }
          throw Error('unexpected endpoint');
        },
      });
      assert.deepEqual(called, ["gemini", "deepseek"], variant + " " + result.status + " " + result.reason);
      const row = DB.sql.prepare('SELECT status, units_actual FROM omega_resource_reservations').get();
      if (variant === 'settlement_failed') {
        assert.equal(result.status, 'DUAL_BUDGET_RECONCILIATION_REQUIRED');
        assert.equal(result.text, undefined);
        assert.equal(row.status, 'RESERVED');
        continue;
      }
      assert.equal(row.status, 'RECONCILED');
      assert.equal(row.units_actual, 2);
      if (variant === 'missing_receipt') {
        assert.equal(result.ok, false);
        assert.equal(result.deepseek_failure.error_code, 'DEEPSEEK_RECEIPT_UNVERIFIED');
      } else {
        assert.equal(result.ok, true);
        assert.equal(result.provider_response.provider_returned, true);
        const trace = DB.sql.prepare(`SELECT actual_model_and_provider_json AS model, resource_consumption_json AS usage
            FROM omega_execution_traces WHERE execution_id=?`).get(result.trace_id);
        assert.equal(JSON.parse(trace.model).response_id, 'fixture-upstream-id');
        assert.equal(JSON.parse(trace.usage).llm_calls, 2);
      }
    } finally {
      DB.sql.close();
    }
  }
});

test('Telegram dual ingress pins the free credential, ignores channel and unconfirmed keys, and counts actual attempts', async () => {
  const DB = createMemoryD1();
  try {
    await seedBaseTables(DB);
    const env = {
      DB, P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      P2MEDIA_TEST_MOCK_QUOTA: 'true',
      P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'fixture-free-qualification',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
      P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'fixture-telegram-free-key',
      GEMINI_API_KEY: 'fixture-global-billing-unknown',
      RESOURCE_ENCRYPTION_KEY: 'fixture-account-encryption-key',
    };
    DB.sql.exec('CREATE TABLE IF NOT EXISTS studio_resources (provider TEXT, enabled INTEGER, encrypted_credentials TEXT, assigned_channels_json TEXT, assignment_mode TEXT, updated_at TEXT)');
    const assigned = await encryptCredentialsServerSide(env, { api_key: 'fixture-channel-key' });
    DB.sql.prepare("INSERT INTO studio_resources (provider, enabled, encrypted_credentials, assigned_channels_json, assignment_mode, updated_at) VALUES ('gemini', 1, ?, ?, 'explicit', ?)").run(assigned, '["tamanina_space"]', new Date().toISOString());
    const calls = [];
    const invoke = (overrides, correlationId, fail = false) => runTelegramReasoning({ ...env, ...overrides }, 'اختبار تجريبي بلا بيانات خاصة', {
      channelId: 'tamanina_space', correlationId,
      fetchImpl: async (url, opts) => {
        calls.push(String(opts?.headers?.['x-goog-api-key'] || 'unexpected-provider'));
        assert.match(String(url), /gemini-3-flash-preview:generateContent$/);
        if (fail) return Response.json({}, { status: 503 });
        return Response.json({
          modelVersion: 'gemini-3-flash-preview', responseId: 'fixture-google-receipt',
          candidates: [{ content: { parts: [{ text: '{"answer":"fixture"}' }] } }],
        });
      },
    });
    const dedicated = await invoke({ P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true' }, 'dedicated');
    assert.deepEqual(calls, ['fixture-telegram-free-key']);
    assert.equal(dedicated.executionKind, 'LLM_EXECUTION');
    assert.equal(dedicated.calls, 1);

    const blocked = await invoke({ P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: '' }, 'no-confirmed-key');
    assert.deepEqual(calls, ['fixture-telegram-free-key']);
    assert.equal(blocked.calls, 0);
    assert.match(blocked.reason, /GEMINI_API_KEY_MISSING/);

    const ambiguous = await invoke({
      P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: '  ', P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    }, 'confirmed-generic', true);
    assert.deepEqual(calls, ['fixture-telegram-free-key', 'fixture-global-billing-unknown']);
    assert.equal(ambiguous.calls, 1);
    assert.match(ambiguous.reason, /did not return a definite quota rejection/);

    const production = await invoke({ P2MEDIA_RUNTIME_ENV: 'production' }, 'production-gated');
    assert.equal(production.calls, 0);
    assert.equal(production.reason, 'TELEGRAM_GEMINI_ADMISSION_UNCONFIGURED');
    assert.equal(calls.length, 2);
  } finally {
    DB.sql.close();
  }
});

test('Production SandBase withholds an answer unless the exact provider request settles at zero', async () => {
  const env = { P2MEDIA_RUNTIME_ENV: 'production', SANDBASE_API_KEY: 'test-key', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '0.000001',
    P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString() };
  for (const fixture of [
    { cost: '0.000000', okay: true }, { cost: '0.000001', okay: false, code: 'DEEPSEEK_PAID_ROUTE_BLOCKED' },
    { cost: '', okay: false, code: 'SANDBASE_COST_RECEIPT_UNVERIFIED' },
    { cost: '0', different: true, okay: false, code: 'SANDBASE_COST_RECEIPT_UNVERIFIED' },
  ]) {
    const DB = createMemoryD1();
    try {
      await seedBaseTables(DB);
      let calls = 0, receipts = 0;
      const fetchImpl = async (url, opts) => {
        const parsed = new URL(url);
        assert.equal(parsed.hostname, 'api.sandbase.ai');
        if (parsed.pathname.endsWith('/v1/models')) return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] });
        if (parsed.pathname.includes('/v1/models/')) return Response.json({ enabled: true, id: '01234567-abcd-4321-9876-fedcba987654', name: DEEPSEEK_SANDBASE_FREE_MODEL_ID, model_card: { prompt_token_price: '0', completion_token_price: '0' } });
        if (parsed.pathname.endsWith('/v1/chat/completions')) {
          calls++;
          return Response.json({ id: 'settled-id', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, choices: [{ message: { content: 'fixture answer' } }] });
        }
        assert.equal(parsed.pathname, '/v1/account/history');
        assert.equal(parsed.searchParams.get('request_id'), 'settled-id');
        assert.equal(opts.method, 'GET');
        assert.equal(opts.redirect, 'manual');
        receipts++;
        return Response.json({ items: [{ id: fixture.different ? 'other' : 'settled-id', model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, status: 'completed', user_cost: fixture.cost }] });
      };
      const r = await callDeepSeekProvider(env, 'synthetic task', { fetchImpl, db: DB });
      assert.equal(r.ok, fixture.okay, JSON.stringify(r));
      assert.equal(calls, 1);
      assert.equal(receipts, 1);
      if (fixture.okay) {
        assert.equal(r.provider_response.usage.cost_usd, 0);
        assert.equal(r.provider_response.usage.cost_evidence_source, 'SANDBASE_SETTLED_ACCOUNT_HISTORY');
      } else {
        assert.equal(r.error_code, fixture.code);
        assert.equal(r.reconcile_before_retry, true);
        assert.equal(r.text, undefined);
      }
    } finally { DB.sql.close(); }
  }
});

test('fixture-only SandBase 429 prevents a second local inference reservation', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  const env = { SANDBASE_API_KEY: 'fixture-not-a-real-key', P2MEDIA_SANDBASE_KEY_SPEND_CAP_USD: '0.000001', P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString() };
  const endpointsFixture = { data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }],
    model_card: { prompt_token_price: 0, completion_token_price: 0 } };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return Response.json({ error: 'Free model daily limit reached: fixture' }, { status: 429 });
  };
  const options = { provider: 'sandbase', db: DB, endpointsFixture, fetchImpl };
  const first = await callDeepSeekProvider(env, 'synthetic fixture', options);
  assert.equal(first.error_code, 'SANDBASE_HTTP_429');
  const expectedUtcReset = new Date().setUTCHours(24, 0, 0, 0);
  const second = await callDeepSeekProvider(env, 'synthetic fixture', options);
  assert.equal(second.error_code, 'SANDBASE_SHARED_FREE_POOL_COOLDOWN');
  assert.ok(Date.parse(second.retry_after_utc) >= expectedUtcReset);
  assert.equal(calls, 1);
  assert.equal(DB.sql.prepare('SELECT requests_reserved FROM omega_deepseek_quota_reservations').get().requests_reserved, 1);
});

test('offline public operations reserve each provider separately, bypass legacy only for SandBase, and reject duplicate or generic tasks', async () => {
  const DB = createMemoryD1();
  await seedBaseTables(DB);
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429', P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'false', P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: new Date(Date.now() + 600000).toISOString(), SANDBASE_API_KEY: 'synthetic',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'fixture-account', P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview' };
  const endpointsFixture = { data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }],
    model_card: { prompt_token_price: 0, completion_token_price: 0 } };
  let geminis = 0, sandbases = 0;
  const fetchImpl = async (url, opts) => {
    const u = new URL(url);
    if (u.hostname === 'generativelanguage.googleapis.com') { geminis++; return Response.json({}, { status: 429 }); }
    if (u.pathname === '/v1/chat/completions') {
      sandbases++;
      const body = JSON.parse(opts.body);
      assert.deepEqual(body.messages.map(x => x.role), ['user']);
      assert.match(body.messages[0].content, /271 subscribers and 1532 public videos/);
      assert.doesNotMatch(body.messages[0].content, /private|untrusted-prompt|tamanina_space/i);
      return Response.json({ id: 'public-fixture-' + sandbases, model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{ message: { content: 'synthetic test response' } }] });
    }
    assert.equal(u.pathname, '/v1/account/history');
    return Response.json({ items: [{ id: u.searchParams.get('request_id'), model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
      status: 'completed', user_cost: '0' }] });
  };
  const args = { channelId: 'tamanina_space', idempotencyKey: 'public-test-0', publicSubscribers: 271, publicVideoCount: 1532,
    reserveBudget: { verifiedSpareQuota: true, spareQuotaRemaining: 20 }, fetchImpl, endpointsFixture,
    prompt: 'untrusted-prompt', systemPrompt: 'private' };
  try {
    // A saturated old adapter allowance is irrelevant to the exact separate shared route.
    DB.sql.prepare('INSERT INTO omega_deepseek_quota_reservations VALUES (?, 195)').run(
      new Date().toISOString().slice(0, 10) + ':sandbase');
    const first = await executePublicAudienceSummary(DB, env, args);
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.llm_calls, 2);
    const firstRow = DB.sql.prepare("SELECT created_at FROM omega_resource_reservations WHERE idempotency_key = 'shared-sandbase:public-test-0'").get();
    assert.match(firstRow.created_at, /Z$/);
    // Twenty same-pool rows older than the minute cannot exhaust the rolling window.
    const stale = new Date(Date.now() - 120000).toISOString();
    const copy = DB.sql.prepare(`INSERT INTO omega_resource_reservations
        SELECT ?, ?, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved,
          estimated_cost_usd, status, correlation_id, lease_id, ?, ?
        FROM omega_resource_reservations WHERE idempotency_key = 'shared-sandbase:public-test-0'`);
    for (let n = 0; n < 20; n++) copy.run('stale-' + n, 'stale-' + n, stale, stale);
    const repeated = await executePublicAudienceSummary(DB, env, args);
    assert.equal(repeated.status, 'PUBLIC_OPERATIONS_REQUEST_ALREADY_CLAIMED');
    for (let n = 1; n <= 5; n++) {
      const next = await executePublicAudienceSummary(DB, env, { ...args, idempotencyKey: 'public-test-' + n });
      assert.equal(next.ok, true, JSON.stringify(next));
      assert.equal(next.llm_calls, 1);
    }
    const rows = DB.sql.prepare('SELECT idempotency_key, units_actual, status FROM omega_resource_reservations ORDER BY idempotency_key').all();
    assert.equal(rows.filter(row => row.idempotency_key.startsWith('public-gemini:')).length, 1);
    assert.equal(rows.filter(row => row.idempotency_key.startsWith('shared-sandbase:')).length, 6);
    assert.ok(rows.every(row => row.units_actual === 1 && row.status === 'RECONCILED'));
    const unauthorized = await callDeepSeekProvider(env, 'invalid generic task', { ...args, db: DB, provider: 'sandbase' });
    assert.equal(unauthorized.error_code, 'SANDBASE_SHARED_POOL_OPERATIONS_ONLY');
    const privacyOff = await executePublicAudienceSummary(DB, { ...env, P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'false' }, {
      ...args, idempotencyKey: 'public-test-privacy',
    });
    assert.equal(privacyOff.status, 'PUBLIC_OPERATIONS_ROUTE_UNAVAILABLE');
    assert.deepEqual([geminis, sandbases], [1, 6]);
  } finally { DB.sql.close(); }
});

test('production private Telegram Gemini reserves signed scope instead of using legacy channel caps or a generic key', async () => {
  const DB = createMemoryD1();
  try {
    await seedBaseTables(DB);
    DB.sql.exec("UPDATE omega_control_state SET per_channel_llm_daily_cap=0,global_llm_daily_cap=0 WHERE id='global'");
    const key='fixture-exact-free-project',model='gemini-3.8-flash',qualification='fixture-private-only';
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const trust={exclusivePool:true,provider:'google_gemini',accountScope:'test-project',model,issuer:'fixture',operationsReserveCalls:2,
      publicKeyJwk:await crypto.subtle.exportKey('jwk',keys.publicKey)};
    const sign=async (extra={})=>{
      const now=Date.now(), day=new Date(now).toISOString().slice(0,10);
      const keyHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))).toString('hex');
      const payload=JSON.stringify({version:1,provider:trust.provider,issuer:trust.issuer,model,account_scope:trust.accountScope,
        free_only:true,exclusive_pool:true,remaining_calls:4,utc_day:day,issued_at:new Date(now-500).toISOString(),
        expires_at:new Date(Math.min(now+30000,Date.parse(day+'T00:00:00Z')+86400000)).toISOString(),
        scope:'private_telegram',qualification_ref:qualification,key_sha256:keyHash,thinking_level:'low',...extra});
      const signature=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(payload))).toString('base64url');
      return JSON.stringify({payload,signature});
    };
    const env={DB,P2MEDIA_RUNTIME_ENV:'production',P2MEDIA_DUAL_INTELLIGENCE_MODE:'active',
      P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY:key,GEMINI_API_KEY:'wrong-global',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL:model,P2MEDIA_TELEGRAM_QUALIFICATION_REF:qualification,
      P2MEDIA_TELEGRAM_GEMINI_BUDGET_TRUST:JSON.stringify(trust),P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT:await sign()};
    let calls=0;
    const invoke=(settings,id,status=200)=>runTelegramReasoning(settings,'offline test prompt',{
      channelId:'tamanina_space',employeeId:'AGT-10',correlationId:id,fetchImpl:async (url,opts)=>{
        assert.match(String(url),/generativelanguage\.googleapis\.com/);
        assert.equal(opts.headers['x-goog-api-key'],key);
        calls++;
        if(status!==200)return Response.json({}, {status});
        return Response.json({responseId:'fixture-private-request',modelVersion:model,
          candidates:[{content:{parts:[{text:'{"intent":"QUESTION","answer":"اختبار."}'}]}}]});
      },
    });
    assert.equal((await invoke({...env,P2MEDIA_TELEGRAM_GEMINI_BUDGET_SNAPSHOT:await sign({scope:'public'})},'bad')).calls,0);
    assert.equal((await invoke({...env,P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY:'rotated'},'bad-key')).calls,0);
    assert.equal((await invoke(env,'qualified')).metadata?.response_id,'fixture-private-request');
    assert.equal((await invoke(env,'qualified')).calls,0);
    assert.equal((await invoke(env,'rate-limited',429)).reason,'GEMINI_HTTP_429_PRIVATE_FALLBACK_NOT_QUALIFIED');
    assert.equal(calls,2);
  } finally {DB.sql.close();}
});
