import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  APPROVED_DEEPSEEK_FLOOR_MODEL,
  APPROVED_GEMINI_CASCADE,
  APPROVED_INSTITUTION_CASCADE,
  COGNITIVE_POLICY_ID,
  FORBIDDEN_PRODUCTION_COGNITIVE_MODELS,
  MANDATORY_INSTITUTION_SCOPE,
  buildCognitivePolicySummary,
  classifyGeminiRestriction,
  isApprovedProductionCognitiveModel,
  modelCooldownKey,
  resolveInstitutionGeminiCascade,
  selectAdaptiveReasoningDepth,
} from '../functions/_omega-cognitive-policy.js';
import {
  CREATIVE_WRITER_MODELS,
  CREATOR_AGENTS_10,
  GEMINI_MODELS,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
} from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  DUAL_INTELLIGENCE_CAPABILITIES,
  ensureDualIntelligenceTables,
  getProviderHealth,
  runDualIntelligenceCapability,
} from '../functions/_omega-dual-intelligence.js';
import { runTelegramReasoning } from '../functions/api/telegram.js';
import {
  ARCHITECTURE_KNOWLEDGE_ID,
  buildAuthoritativeArchitectureKnowledge,
  buildCompactArchitectureDigest,
} from '../functions/_omega-architecture-registry.js';
import { buildRoleSpecificEmployeeContext } from '../functions/_omega-autonomous-institution.js';

async function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind(...b) { return wrap(sql, b); },
    async first() { return raw.prepare(sql).get(...params) ?? null; },
    async all() { return { results: raw.prepare(sql).all(...params), success: true }; },
    async run() {
      const info = raw.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  const db = {
    raw,
    prepare(sql) { return wrap(sql, []); },
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-proof-cog', 'studio_atomic_claim', 'tamanina_space', 'corr-cog', 'COMPLETED', '{"final_qa_model":"gemini-3.8-flash"}', datetime('now'), datetime('now'));
  `);
  return db;
}

function makeProductionPolicyEnv(db) {
  return {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_COGNITIVE_POLICY_ENFORCED: 'true',
    P2MEDIA_COGNITIVE_REASONING_DEPTH: 'adaptive',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS: 'gemini-3.7-flash,gemini-3.6-flash',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-OMEGA-COG-CASCADE-20261215',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'adaptive',
    P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT: 'false',
    P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'false',
    GEMINI_API_KEY: 'test-gemini-key-000',
    SANDBASE_API_KEY: 'test-sandbase-key-000',
    GROQ_API_KEY: 'test-groq-must-not-be-called',
    OPENROUTER_API_KEY: 'test-openrouter-must-not-be-called',
  };
}

test('wrangler.toml production vars enforce 3.8 -> 3.7 -> 3.6 -> DeepSeek cascade and disable weaker fallbacks', () => {
  const toml = fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const runtimeMatch = toml.match(/P2MEDIA_RUNTIME_CONFIG_JSON\s*=\s*'([^']+)'/);
  const tgMatch = toml.match(/P2MEDIA_TELEGRAM_CONFIG_JSON\s*=\s*'([^']+)'/);
  assert.ok(runtimeMatch && tgMatch, 'Production JSON config vars must exist');

  const runtimeCfg = JSON.parse(runtimeMatch[1]);
  const tgCfg = JSON.parse(tgMatch[1]);

  assert.equal(runtimeCfg.P2MEDIA_COGNITIVE_POLICY_ENFORCED, 'true');
  assert.equal(runtimeCfg.P2MEDIA_COGNITIVE_REASONING_DEPTH, 'adaptive');
  assert.equal(runtimeCfg.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL, 'gemini-3.8-flash');
  assert.equal(runtimeCfg.P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS, 'gemini-3.7-flash,gemini-3.6-flash');

  assert.equal(tgCfg.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL, 'gemini-3.8-flash');
  assert.equal(tgCfg.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS, 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash');
  assert.equal(tgCfg.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL, 'adaptive');
  assert.equal(tgCfg.P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT, 'false');
  assert.equal(tgCfg.P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT, 'false');

  assert.deepEqual(GEMINI_MODELS, ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash']);
  assert.deepEqual(CREATIVE_WRITER_MODELS, ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash']);
  assert.deepEqual(APPROVED_INSTITUTION_CASCADE, [
    'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'deepseek/deepseek-v4.1-flash:free',
  ]);
});

test('model whitelist strictly approves 3.8/3.7/3.6/DeepSeek and rejects all weaker or unapproved models', () => {
  for (const okModel of APPROVED_INSTITUTION_CASCADE) {
    assert.equal(isApprovedProductionCognitiveModel(okModel), true, `Expected approved: ${okModel}`);
  }
  assert.equal(isApprovedProductionCognitiveModel('gemini-3.8-flash-001'), true);
  for (const banned of FORBIDDEN_PRODUCTION_COGNITIVE_MODELS) {
    assert.equal(isApprovedProductionCognitiveModel(banned), false, `Expected rejected: ${banned}`);
  }
  const filtered = resolveInstitutionGeminiCascade(
    { P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview' },
    ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.7-flash'],
    { enforceProductionWhitelist: true }
  );
  assert.deepEqual(filtered, ['gemini-3.7-flash']);

  const fallbackAll = resolveInstitutionGeminiCascade(
    {},
    ['gemini-2.5-flash', 'gemini-3.5-flash'],
    { enforceProductionWhitelist: true }
  );
  assert.deepEqual(fallbackAll, [...APPROVED_GEMINI_CASCADE]);
});

test('adaptive reasoning depth selects high/medium/low by complexity and never downgrades medium to low', async () => {
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'council_planning' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'synapse_knowledge_transfer' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'fractal_procedural_skills' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'meta_learning' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'quality_evaluation' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'artificial_scientist' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'telegram_executive_reasoning', userText: 'اعمل تحليل سببي متعمق للمشكلة' }), 'high');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'episode_script_writing' }), 'medium');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'telegram_executive_reasoning', userText: 'إيه خطة بكرة؟' }), 'medium');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'trivial_format', prompt: 'hi' }), 'low');
  assert.equal(selectAdaptiveReasoningDepth({ capability: 'council_planning', explicitThinkingLevel: 'low' }), 'low');

  const capturedPayloads = [];
  const res = await callGeminiCreator(
    { GEMINI_API_KEY: 'k', P2MEDIA_COGNITIVE_POLICY_ENFORCED: 'true', P2MEDIA_RUNTIME_ENV: 'production' },
    'Write episode draft',
    {
      geminiOnly: true,
      capability: 'episode_script_writing',
      thinkingLevel: 'adaptive',
      preferredModels: ['gemini-3.8-flash'],
      fetchImpl: async (_url, opts) => {
        capturedPayloads.push(JSON.parse(opts.body));
        return Response.json({
          modelVersion: 'gemini-3.8-flash',
          responseId: 'resp-med-01',
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 10, totalTokenCount: 30 },
        });
      },
    }
  );
  assert.equal(res?.model, 'gemini-3.8-flash');
  assert.equal(capturedPayloads[0]?.generationConfig?.thinkingConfig?.thinkingLevel, 'medium');
});

test('per-model cooldown isolation cascades 3.8(503) -> 3.7(200) without poisoning shared cooldown, skips 3.8 on next call, and auto-restores 3.8 on recovery', async () => {
  const db = await createSqliteD1();
  const env = makeProductionPolicyEnv(db);
  const hitModels = [];
  const capturedThinking = [];

  const fetchMock = async (url, opts) => {
    const u = String(url);
    const m = u.match(/\/models\/([^:]+):generateContent/);
    const modelName = m?.[1] || '';
    hitModels.push(modelName);
    capturedThinking.push(JSON.parse(opts.body)?.generationConfig?.thinkingConfig?.thinkingLevel);
    if (modelName === 'gemini-3.8-flash' && hitModels.length === 1) {
      return new Response(JSON.stringify({ error: { code: 503, message: 'High demand on 3.8' } }), {
        status: 503, headers: { 'content-type': 'application/json', 'retry-after': '60' },
      });
    }
    return Response.json({
      modelVersion: modelName,
      responseId: `resp-${modelName}-${hitModels.length}`,
      candidates: [{ content: { parts: [{ text: '{"intent":"DIRECT_ANSWER","answer":"تم بنجاح"}' }] } }],
      usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 30, thoughtsTokenCount: 40, totalTokenCount: 120 },
    });
  };

  // Call 1: 3.8 returns 503 -> cascades to 3.7 with independent atomic reservations and adaptive 'high' depth
  const r1 = await runTelegramReasoning(env, '{"task":"causal audit"}', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-11',
    capability: 'quality_evaluation',
    userText: 'تحليل سببي وتدقيق جودة',
    correlationId: 'CORR-CAS-1',
    fetchImpl: fetchMock,
  });
  assert.equal(r1.executionKind, 'LLM_EXECUTION');
  assert.equal(r1.metadata.model, 'gemini-3.7-flash');
  assert.equal(r1.metadata.reasoning_config, 'high');
  assert.equal(r1.metadata.cognitive_policy_id, COGNITIVE_POLICY_ID);
  assert.deepEqual(hitModels, ['gemini-3.8-flash', 'gemini-3.7-flash']);
  assert.deepEqual(capturedThinking, ['high', 'high']);

  // Verify independent atomic reservations reconciled to 1 each (zero over-consumption)
  const reservations = (await db.prepare(
    `SELECT idempotency_key, status, units_reserved, units_actual FROM omega_resource_reservations WHERE correlation_id = 'CORR-CAS-1' ORDER BY idempotency_key`
  ).all()).results;
  assert.equal(reservations.length, 2);
  assert.equal(reservations[0].units_reserved, 1);
  assert.equal(reservations[0].units_actual, 1);
  assert.equal(reservations[1].units_reserved, 1);
  assert.equal(reservations[1].units_actual, 1);

  // Verify 3.8 per-model cooldown is active while shared gemini_public_audience is NOT poisoned!
  const h38 = await getProviderHealth(db, modelCooldownKey('gemini-3.8-flash'));
  const hShared = await getProviderHealth(db, 'gemini_public_audience');
  assert.equal(h38.cooldown_active, true);
  assert.equal(hShared.cooldown_active, false);

  // Call 2: while 3.8 cooldown is active, router skips 3.8 (0 wasted requests) and goes directly to 3.7
  const r2 = await runTelegramReasoning(env, '{"task":"follow up"}', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-01',
    capability: 'strategic_planning_and_decisions',
    correlationId: 'CORR-CAS-2',
    fetchImpl: fetchMock,
  });
  assert.equal(r2.executionKind, 'LLM_EXECUTION');
  assert.equal(r2.metadata.model, 'gemini-3.7-flash');
  assert.deepEqual(hitModels, ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.7-flash']);

  // Call 3: expire 3.8 cooldown -> router automatically restores 3.8 as rank #1!
  await db.prepare(`UPDATE omega_provider_health SET cooldown_until = datetime('now', '-5 seconds') WHERE provider = ?`)
    .bind(modelCooldownKey('gemini-3.8-flash')).run();
  const r3 = await runTelegramReasoning(env, '{"task":"restored primary"}', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    capability: 'telegram_executive_reasoning',
    userText: 'تحديث سريع',
    correlationId: 'CORR-CAS-3',
    fetchImpl: fetchMock,
  });
  assert.equal(r3.executionKind, 'LLM_EXECUTION');
  assert.equal(r3.metadata.model, 'gemini-3.8-flash');
  assert.equal(r3.metadata.reasoning_config, 'medium');
  assert.deepEqual(hitModels, ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.7-flash', 'gemini-3.8-flash']);
});

test('full cascade 3.8(503) -> 3.7(429) -> 3.6(503) falls back cleanly to SandBase DeepSeek with adaptive high effort and ZERO downgrade below DeepSeek', async () => {
  const db = await createSqliteD1();
  const env = makeProductionPolicyEnv(db);
  const visited = [];
  let sandbasePayload = null;

  const fetchMock = async (url, opts) => {
    const u = String(url);
    visited.push(u);
    assert.ok(!u.includes('api.groq.com'), 'Groq must NEVER be called');
    assert.ok(!u.includes('openrouter.ai'), 'OpenRouter Llama must NEVER be called');
    if (u.includes('/models/gemini-3.8-flash:generateContent')) {
      return new Response('{"error":{"code":503,"message":"High demand"}}', { status: 503 });
    }
    if (u.includes('/models/gemini-3.7-flash:generateContent')) {
      return new Response('{"error":{"code":429,"message":"Per-model RPM limit"}}', { status: 429 });
    }
    if (u.includes('/models/gemini-3.6-flash:generateContent')) {
      return new Response('{"error":{"code":503,"message":"High demand"}}', { status: 503 });
    }
    if (u.includes('api.sandbase.ai/v1/models')) {
      return Response.json({
        id: APPROVED_DEEPSEEK_FLOOR_MODEL,
        name: APPROVED_DEEPSEEK_FLOOR_MODEL,
        enabled: true,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
        data: [{ id: APPROVED_DEEPSEEK_FLOOR_MODEL, enabled: true, pricing: { prompt: '0', completion: '0', request: '0' } }],
      });
    }
    if (u.includes('api.sandbase.ai/v1/account/history')) {
      const reqId = new URL(u).searchParams.get('request_id') || 'sb-resp-high-01';
      return Response.json({
        items: [{ id: reqId, model: APPROVED_DEEPSEEK_FLOOR_MODEL, status: 'completed', user_cost: '0' }],
      });
    }
    if (u.includes('api.sandbase.ai/v1/chat/completions')) {
      sandbasePayload = JSON.parse(opts.body);
      return Response.json({
        id: 'sb-resp-high-01',
        model: APPROVED_DEEPSEEK_FLOOR_MODEL,
        choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"إجابة ديب سيك عالية العمق"}' } }],
        usage: { prompt_tokens: 90, completion_tokens: 45, reasoning_tokens: 180, total_tokens: 315, cost: 0 },
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const r = await runTelegramReasoning(env, '{"task":"deep council review"}', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-01',
    capability: 'executive_council_and_deliberation',
    correlationId: 'CORR-FULL-CAS',
    fetchImpl: fetchMock,
  });
  assert.equal(r.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(r.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(r.metadata.model, APPROVED_DEEPSEEK_FLOOR_MODEL);
  assert.equal(r.metadata.reasoning_config, 'high');
  assert.equal(sandbasePayload?.reasoning_effort, 'high');
  assert.equal(r.metadata.cost_usd, 0);
  assert.equal(r.metadata.cascade_attempts.length, 3);
  assert.deepEqual(r.metadata.cascade_attempts.map((a) => a.model), [...APPROVED_GEMINI_CASCADE]);
});

test('uncertain transport drop on 3.8-flash stops immediately without duplicate consumption, and all-4-unavailable checkpoints durably', async () => {
  const db = await createSqliteD1();
  const env = makeProductionPolicyEnv(db);
  let calls = 0;

  const rDrop = await runTelegramReasoning(env, '{"task":"drop test"}', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-DROP-1',
    fetchImpl: async () => {
      calls += 1;
      throw new Error('ECONNRESET');
    },
  });
  assert.equal(rDrop.executionKind, 'BLOCKED');
  assert.equal(rDrop.reason, 'GEMINI_TRANSPORT_UNKNOWN');
  assert.equal(calls, 1, 'Must stop after uncertain transport drop without retrying 3.7/3.6/DeepSeek');

  // All 4 tiers explicitly unavailable -> durable checkpoint in executeDualReasoning (no weaker fallback!)
  const rChk = await runDualIntelligenceCapability(db, env, {
    capability: 'synapse_knowledge_fusion',
    channelId: 'tamanina_space',
    employeeId: 'AGT-13',
    prompt: 'Analyze transfer learning hypothesis',
    jsonMode: true,
    correlationId: 'CORR-CHK-ALL4',
    fetchImpl: async (url) => {
      const u = String(url);
      assert.ok(!u.includes('api.groq.com') && !u.includes('openrouter.ai'));
      if (u.includes('api.sandbase.ai/v1/models')) {
        return Response.json({ data: [{ id: APPROVED_DEEPSEEK_FLOOR_MODEL, pricing: { prompt: '0', completion: '0' } }] });
      }
      return new Response('{"error":{"code":503,"message":"All models busy"}}', { status: 503 });
    },
  });
  assert.equal(rChk.ok, false);
  assert.equal(rChk.checkpointed, true);
  assert.ok(rChk.checkpoint_id, 'Must create durable checkpoint when all 4 tiers unavailable');

  // Production callGeminiCreator must hard-block Groq/OpenRouter even if keys are set
  const directBlock = await callGeminiCreator(env, 'test direct block', {
    geminiOnly: false,
    strictHydrogen: false,
    strictNeon: false,
    preferredModels: ['gemini-3.8-flash'],
    fetchImpl: async (url) => {
      assert.ok(!String(url).includes('api.groq.com') && !String(url).includes('openrouter.ai'));
      return new Response('{"error":{"code":503}}', { status: 503 });
    },
  });
  assert.equal(directBlock, null);
});

test('all 15 canonical employees and all 11 intelligence layers are covered by ARCH-SPEC-OMEGA-11-v2 with zero cross-channel contamination', async () => {
  const db = await createSqliteD1();
  const env = makeProductionPolicyEnv(db);
  assert.equal(CREATOR_AGENTS_10.length, 16);
  assert.equal(ARCHITECTURE_KNOWLEDGE_ID, 'ARCH-SPEC-OMEGA-11-v2');
  assert.ok(MANDATORY_INSTITUTION_SCOPE.length >= 17);
  assert.ok(DUAL_INTELLIGENCE_CAPABILITIES.length >= 10);

  const summary = buildCognitivePolicySummary(env);
  assert.equal(summary.policy_id, COGNITIVE_POLICY_ID);
  assert.equal(summary.forbids_downgrade_below_deepseek, true);
  assert.equal(summary.priority_cascade.length, 4);
  assert.deepEqual(summary.priority_cascade.map((p) => p.model), [...APPROVED_INSTITUTION_CASCADE]);

  const fullArch = buildAuthoritativeArchitectureKnowledge(env);
  assert.equal(fullArch.cognitive_quality_policy.policy_id, COGNITIVE_POLICY_ID);

  const digest = buildCompactArchitectureDigest(env);
  assert.equal(detectCrossChannelContamination('tamanina_space', JSON.stringify(digest)).contaminated, false);

  for (const emp of CREATOR_AGENTS_10) {
    const ctx = await buildRoleSpecificEmployeeContext(db, env, { employeeId: emp.id, channelId: 'tamanina_space' });
    assert.equal(ctx.architecture_knowledge.id, 'ARCH-SPEC-OMEGA-11-v2');
    assert.deepEqual(ctx.architecture_knowledge.resource_isolation.cognitive_cascade, [...APPROVED_INSTITUTION_CASCADE]);
    assert.equal(detectCrossChannelContamination('tamanina_space', JSON.stringify(ctx)).contaminated, false);
  }

  // Verify restriction classifier separates model-specific 503/404/429 from account-wide daily 429
  assert.equal(classifyGeminiRestriction({ httpStatus: 503 }).scope, 'model');
  assert.equal(classifyGeminiRestriction({ httpStatus: 404 }).scope, 'model');
  assert.equal(classifyGeminiRestriction({ httpStatus: 429, detail: 'GenerateRequestsPerMinutePerProjectPerModel' }).scope, 'model');
  assert.equal(classifyGeminiRestriction({ httpStatus: 429, detail: 'Free_tier_input_token_count per_project_per_day exceeded' }).scope, 'shared_provider');
});

test('live measuredRequest caps Telegram thinkingLevel high->medium and guards each Gemini attempt with 28s timeout cascade', async () => {
  const { measuredRequest } = await import('../functions/_studio-transport.js');
  const fs = await import('node:fs');
  const db = await createSqliteD1();
  const env = makeProductionPolicyEnv(db);
  const capturedThinking = [];
  const hitModels = [];

  const r = await measuredRequest(env, () => runTelegramReasoning(env, 'تحليل استراتيجي معقد: قارن آخر 10 أيام واقترح خطة شاملة', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    capability: 'executive_strategic_reasoning',
    userText: 'تحليل استراتيجي معقد: إيه أكبر 3 أسباب إن الحلقات موصلتش للنشر آخر 10 أيام، وإيه خطتك لبكره؟',
    correlationId: 'CORR-LIVE-CAP-1',
    fetchImpl: async (url, init) => {
      const m = String(url).match(/models\/([^:]+):/)?.[1];
      hitModels.push(m);
      const body = JSON.parse(init.body);
      capturedThinking.push(body?.generationConfig?.thinkingConfig?.thinkingLevel);
      if (m === 'gemini-3.8-flash') {
        return new Response('{"error":{"code":504,"message":"Deadline exceeded"}}', { status: 504 });
      }
      return Response.json({
        modelVersion: m,
        responseId: 'resp-37-fast',
        candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'تمام يا محمود، التحليل جاهز.' }) }] } }],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30, totalTokenCount: 150 },
      });
    },
  }));
  assert.equal(r.executionKind, 'LLM_EXECUTION');
  assert.equal(r.metadata.model, 'gemini-3.7-flash');
  assert.equal(r.metadata.reasoning_config, 'medium');
  assert.deepEqual(hitModels, ['gemini-3.8-flash', 'gemini-3.7-flash']);
  assert.deepEqual(capturedThinking, ['medium', 'medium']);

  const dualSrc = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/private-telegram-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(dualSrc, /const perAttemptCapMs = deepseekFirst \? 18000 : 28000;/);
  assert.match(dualSrc, /Math\.min\(perAttemptCapMs, Math\.max\(8000, remBudgetMs - paidReserveMs\)\)/);
  assert.match(dualSrc, /if \(!attemptTimedOut && \(transportError \|\| \(attemptCalls && !failure\?\.status && !answer\?\.text\)\)\)/);
});

test('Complexity Router Telegram policy calls SandBase DeepSeek FIRST, falls back to Gemini on 503 without repeating SandBase, and enforces soft reserve', async () => {
  const { readPrivateTelegramProviderCooldown } = await import('../functions/_omega-dual-intelligence.js');
  const db = await createSqliteD1();
  const baseEnv = {
    ...makeProductionPolicyEnv(db),
    P2MEDIA_COMPLEXITY_ROUTER_ENABLED: 'true',
    P2MEDIA_GEMINI_VISION_ONLY: 'false',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
  };
  const cd = await readPrivateTelegramProviderCooldown(db, baseEnv);
  assert.equal(cd.provider, 'deepseek_free');

  // 1) SandBase healthy -> ZERO Gemini calls
  const hit1 = [];
  const r1 = await runTelegramReasoning(baseEnv, 'تحليل بسيط لحالة القناة', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-DS-FIRST-1',
    fetchImpl: async (url) => {
      const u = String(url);
      hit1.push(u);
      if (u.includes('api.sandbase.ai/v1/models/')) return Response.json({ id: APPROVED_DEEPSEEK_FLOOR_MODEL, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
      if (u.includes('api.sandbase.ai/v1/models')) return Response.json({ data: [{ id: APPROVED_DEEPSEEK_FLOOR_MODEL, context_length: 1048576 }] });
      if (u.includes('/v1/chat/completions')) return Response.json({ id: 'sb-first-1', model: APPROVED_DEEPSEEK_FLOOR_MODEL, choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"تمام من SandBase"}' } }], usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60, cost_usd: 0 } });
      if (u.includes('/v1/account/history')) return Response.json({ items: [{ id: 'sb-first-1', model: APPROVED_DEEPSEEK_FLOOR_MODEL, status: 'completed', user_cost: 0 }] });
      throw new Error(`Unexpected URL: ${u}`);
    },
  });
  assert.equal(r1.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(r1.metadata.provider, 'sandbase_deepseek_free');
  assert.ok(hit1.every((u) => !u.includes('generativelanguage.googleapis.com')), 'Must NOT hit Gemini when SandBase succeeds');

  // 2) SandBase HTTP 503 -> falls back to Gemini 3.8 ONCE (no double SandBase hit!)
  let sbChatHits = 0;
  let gemHits = 0;
  const r2 = await runTelegramReasoning(baseEnv, 'تحليل احتياطي لحالة القناة', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-DS-FIRST-2',
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('api.sandbase.ai/v1/models/')) return Response.json({ id: APPROVED_DEEPSEEK_FLOOR_MODEL, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
      if (u.includes('api.sandbase.ai/v1/models')) return Response.json({ data: [{ id: APPROVED_DEEPSEEK_FLOOR_MODEL, context_length: 1048576 }] });
      if (u.includes('/v1/chat/completions')) { sbChatHits += 1; return new Response('{"error":"overload"}', { status: 503 }); }
      if (u.includes('generativelanguage.googleapis.com')) {
        gemHits += 1;
        return Response.json({
          modelVersion: 'gemini-3.8-flash',
          responseId: 'gem-fb-2',
          candidates: [{ content: { parts: [{ text: '{"intent":"DIRECT_ANSWER","answer":"بديل Gemini جاهز"}' }] } }],
          usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20, totalTokenCount: 70 },
        });
      }
      throw new Error(`Unexpected URL: ${u}`);
    },
  });
  assert.equal(sbChatHits, 1, 'SandBase must NOT be retried a second time after Gemini escalation');
  assert.equal(gemHits, 1);
  assert.equal(r2.executionKind, 'LLM_EXECUTION');
  assert.equal(r2.metadata.provider, 'google_gemini');
  assert.equal(r2.metadata.model, 'gemini-3.8-flash');

  // 3) Soft reserve exhausted (12 non-Vision Gemini traces today) + SandBase 503 -> blocks Gemini to protect TTS/Vision QA!
  const todayIso = new Date().toISOString().slice(0, 10) + 'T05:00:00Z';
  for (let i = 0; i < 12; i++) {
    await db.prepare(
      `INSERT INTO omega_execution_traces (execution_id, intelligence_architecture_version, channel_id, employee_id, correlation_id, actual_model_and_provider_json, created_at)
       VALUES (?, 'OMEGA-12', 'tamanina_space', 'AGT-10', ?, '{"provider":"google_gemini"}', ?)`
    ).bind(`OMG-TRC-SR-${i}`, `CORR-SR-${i}`, todayIso).run();
  }
  let gemBlockedHits = 0;
  const r3 = await runTelegramReasoning(baseEnv, 'تحليل محجوب بحارس الاحتياطي', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-DS-FIRST-3',
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('api.sandbase.ai/v1/models/')) return Response.json({ id: APPROVED_DEEPSEEK_FLOOR_MODEL, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
      if (u.includes('api.sandbase.ai/v1/models')) return Response.json({ data: [{ id: APPROVED_DEEPSEEK_FLOOR_MODEL, context_length: 1048576 }] });
      if (u.includes('/v1/chat/completions')) return new Response('{"error":"overload"}', { status: 503 });
      if (u.includes('generativelanguage.googleapis.com')) { gemBlockedHits += 1; throw new Error('must not call Gemini'); }
      throw new Error(`Unexpected URL: ${u}`);
    },
  });
  assert.equal(gemBlockedHits, 0);
  assert.equal(r3.executionKind, 'BLOCKED');
  assert.equal(r3.reason, 'GEMINI_VISION_SOFT_RESERVE_PROTECTED');
});
