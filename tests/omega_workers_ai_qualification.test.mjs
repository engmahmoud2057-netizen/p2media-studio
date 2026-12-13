import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  WORKERS_AI_ARENA_DAILY_CAP_NEURONS,
  WORKERS_AI_MODELS,
  WORKERS_AI_PRODUCTION_RESERVE_NEURONS,
  auditWorkersAiModels,
  calculateWorkersAiNeurons,
  executeWorkersAiArenaFallback,
  getQualifiedWorkersAiModels,
} from '../functions/_omega-workers-ai.js';

function createMemD1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_audit_log (
      id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT,
      correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT
    );
  `);
  const db = {
    prepare(text) {
      const q = sql.prepare(text);
      const bind = (...args) => ({
        first: async () => q.get(...args) ?? null,
        all: async () => ({ results: q.all(...args) }),
        mutate: () => ({ success: true, meta: { changes: q.run(...args).changes } }),
        run: async () => ({ success: true, meta: { changes: q.run(...args).changes } }),
      });
      return { ...bind(), bind };
    },
    batch: async (stmts) => {
      sql.exec('BEGIN');
      try {
        const res = stmts.map((s) => s.mutate());
        sql.exec('COMMIT');
        return res;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { sql, db };
}

test('Workers AI official neuron calculation & shared 10,000 daily ceiling constants', () => {
  assert.equal(WORKERS_AI_PRODUCTION_RESERVE_NEURONS, 2500);
  assert.equal(WORKERS_AI_ARENA_DAILY_CAP_NEURONS, 6500);
  // 1,000 input + 1,000 output tokens
  assert.equal(calculateWorkersAiNeurons('@cf/google/gemma-4-26b-a4b-it', 1000, 1000), 36.37);
  assert.equal(calculateWorkersAiNeurons('@cf/zai-org/glm-4.7-flash', 1000, 1000), 41.9);
  assert.equal(calculateWorkersAiNeurons('@cf/openai/gpt-oss-120b', 1000, 1000), 100);
  assert.equal(calculateWorkersAiNeurons('@cf/nvidia/nemotron-3-120b-a12b', 1000, 1000), 181.82);
  assert.equal(Object.keys(WORKERS_AI_MODELS).length, 4);
});

test('Workers AI live audit qualifies passing models, rejects failing/deprecated models, enforces Production neuron reserve, and never contaminates matched causal trials', async () => {
  const { db: budgetDb } = createMemD1();
  const { db: arenaDb } = createMemD1();

  const mockAI = {
    async run(modelId) {
      if (modelId === '@cf/nvidia/nemotron-3-120b-a12b') {
        throw new Error('Model deprecated or unavailable');
      }
      if (modelId === '@cf/zai-org/glm-4.7-flash') {
        return {
          id: 'cf-glm-1',
          usage: { prompt_tokens: 200, completion_tokens: 100 },
          choices: [{ message: { tool_calls: [{ function: { name: 'record_result', arguments: JSON.stringify({ value: 27, word: 'كتب', tag: 'WAI42Q' }) } }] } }],
        };
      }
      if (modelId === '@cf/google/gemma-4-26b-a4b-it') {
        return {
          id: 'cf-gemma4-1',
          usage: { prompt_tokens: 200, completion_tokens: 150 },
          choices: [{ message: { tool_calls: [{ function: { name: 'record_result', arguments: JSON.stringify({ value: 27, word: 'كتب', tag: 'WAI42Q' }) } }] } }],
        };
      }
      // GPT-OSS 120B wrong answer in this mock to prove audit rejects failing reasoning
      return {
        id: 'cf-oss-1',
        usage: { prompt_tokens: 200, completion_tokens: 150 },
        choices: [{ message: { content: JSON.stringify({ value: 99, word: 'كتاب', tag: 'WRONG' }) } }],
      };
    },
  };

  const env = { AI: mockAI, DB: budgetDb, ARENA_DB: arenaDb, PRODUCTION_BUDGET_DB: budgetDb };
  const audit = await auditWorkersAiModels(env, { budgetDb, arenaDb });
  assert.equal(audit.ok, true);
  assert.equal(audit.cost_usd, 0);
  assert.deepEqual(audit.qualified_models.sort(), ['@cf/google/gemma-4-26b-a4b-it', '@cf/zai-org/glm-4.7-flash']);

  const qualified = await getQualifiedWorkersAiModels(arenaDb);
  assert.equal(qualified.length, 2);

  // 1) Matched causal trials MUST NEVER use Workers AI fallback (zero causal contamination!)
  const matchedBlocked = await executeWorkersAiArenaFallback(arenaDb, env, {
    employeeId: 'AGT-11',
    capability: 'arena_unseen_trial_before',
    prompt: 'test',
    maxTokens: 256,
    jsonMode: true,
    correlationId: 'C1',
    idempotencyKey: 'arena:CAUSAL-1:A_BASELINE:c0:t0',
  }, async () => 'tr-never');
  assert.equal(matchedBlocked, null);

  // 2) Complex non-matched Arena task MUST pick qualified strong model (Gemma 4), NOT standard GLM-4.7 Flash
  const complexAI = {
    async run(modelId) {
      return {
        id: 'cf-live-ok',
        usage: { prompt_tokens: 300, completion_tokens: 200 },
        choices: [{ message: { content: '{"ok":true}' } }],
      };
    },
  };
  const complexRes = await executeWorkersAiArenaFallback(arenaDb, { ...env, AI: complexAI }, {
    employeeId: 'AGT-01',
    capability: 'arena_ceo_plan',
    prompt: 'خطة يوم 1 في Arena',
    maxTokens: 256,
    jsonMode: true,
    correlationId: 'W1',
    idempotencyKey: 'arena:plan:W11-1-D1',
  }, async () => 'OMG-TRC-WAI-1');
  assert.equal(complexRes.ok, true);
  assert.equal(complexRes.provider, 'cloudflare_workers_ai');
  assert.equal(complexRes.model, '@cf/google/gemma-4-26b-a4b-it');
  assert.equal(complexRes.provider_response.usage.cost_usd, 0);
  assert.ok(complexRes.provider_response.usage.actual_neurons > 0);

  // 3) Enforces Production 2,500-neuron reserve: once used_neurons = 6500, Arena is blocked!
  await budgetDb.prepare("UPDATE creator_budget_daily SET used_neurons = 6500 WHERE provider = 'cloudflare_workers_ai'").run();
  const blockedReserve = await executeWorkersAiArenaFallback(arenaDb, { ...env, AI: complexAI }, {
    employeeId: 'AGT-01',
    capability: 'arena_ceo_plan',
    prompt: 'خطة يوم 2',
    maxTokens: 256,
    jsonMode: true,
    correlationId: 'W2',
    idempotencyKey: 'arena:plan:W11-1-D2',
  }, async () => 'OMG-TRC-WAI-2');
  assert.equal(blockedReserve, null);
});
