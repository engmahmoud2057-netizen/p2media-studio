import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  ARCHITECTURE_KNOWLEDGE_ID,
  buildAuthoritativeArchitectureKnowledge,
  buildCompactArchitectureDigest,
  computeUtcCairoTimeContract,
  PRODUCTION_STAGE_DEPENDENCIES,
} from '../functions/_omega-architecture-registry.js';
import { getDailyBudgetSummary, reserveProviderBudget } from '../functions/_budget-controller.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureDualIntelligenceTables, runPrivateTelegramGemini } from '../functions/_omega-dual-intelligence.js';
import { buildRoleSpecificEmployeeContext } from '../functions/_omega-autonomous-institution.js';
import { executeAuthorizedExecutiveTool } from '../functions/_omega-executive-tools.js';

function createMemoryD1() {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => ({
        async first() { return raw.prepare(sql).get(...args) ?? null; },
        async all() { return { results: raw.prepare(sql).all(...args) }; },
        async run() {
          const info = raw.prepare(sql).run(...args);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      });
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function seedExhaustedWorkersAiDb(db) {
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' });
  const dayUtc = new Date().toISOString().slice(0, 10);
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0 WHERE id = 'global';
    INSERT OR REPLACE INTO creator_budget_daily (day_utc, provider, ceiling_neurons, used_neurons, reserved_neurons, requests_count, retries_count, updated_at)
    VALUES ('${dayUtc}', 'cloudflare_workers_ai', 9000, 9000, 0, 120, 0, datetime('now'));
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-proof-iso', 'studio_atomic_claim', 'tamanina_space', 'corr-iso', 'COMPLETED', '{"final_qa_model":"gemini-3-flash-preview"}', datetime('now'), datetime('now'));
  `);
}

test('Isolated proof: 100% exhausted Cloudflare Workers AI neurons (9000/9000 + 4006) NEVER block Gemini or SandBase DeepSeek, while FLUX blocks cleanly at $0', async () => {
  const db = createMemoryD1();
  await seedExhaustedWorkersAiDb(db);

  // 1) FLUX Workers AI image reservation MUST block cleanly at 9,000/9,000
  const fluxAttempt = await reserveProviderBudget(db, {
    provider: 'cloudflare_workers_ai',
    model: '@cf/black-forest-labs/flux-2-klein-4b',
    estimatedNeurons: 50,
    episodeId: 'EP-TEST-ISO',
  });
  assert.equal(fluxAttempt.ok, false, 'FLUX must be blocked when Workers AI neurons are exhausted');

  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    AI: {
      async run() {
        throw new Error('4006: Daily free allocation of 10,000 neurons exhausted');
      },
    },
  };

  // 2) External Google Gemini MUST SUCCEED independently despite 9000/9000 Workers AI exhaustion
  const gemRes = await runPrivateTelegramGemini(env, 'اختبار استقلال Gemini', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-ISO-GEM-1',
    model: 'gemini-3-flash-preview',
    thinking: 'low',
    hosted: true,
    fetchImpl: async (url) => {
      assert.ok(String(url).includes('generativelanguage.googleapis.com'));
      return new Response(JSON.stringify({
        responseId: 'gem-iso-receipt-001',
        modelVersion: 'gemini-3-flash-preview',
        candidates: [{ content: { parts: [{ text: '{"intent":"DIRECT_ANSWER","answer":"Gemini مستقل تمامًا عن نيرونات Workers AI"}' }] } }],
        usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 20, totalTokenCount: 50 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(gemRes.executionKind, 'LLM_EXECUTION');
  assert.equal(gemRes.metadata.provider, 'google_gemini');
  assert.equal(gemRes.metadata.response_id, 'gem-iso-receipt-001');

  // 3) External SandBase DeepSeek MUST SUCCEED independently when Gemini returns 429 despite 9000/9000 Workers AI exhaustion
  const dsRes = await runPrivateTelegramGemini(env, 'اختبار استقلال DeepSeek', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    correlationId: 'CORR-ISO-DS-2',
    model: 'gemini-3-flash-preview',
    thinking: 'low',
    hosted: true,
    fetchImpl: async (url) => {
      const s = String(url);
      if (s.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { code: 429, message: 'Quota' } }), { status: 429, headers: { 'content-type': 'application/json' } });
      }
      if (s.includes('sandbase.ai/v1/models/')) {
        return new Response(JSON.stringify({
          id: 'deepseek/deepseek-v4.1-flash:free',
          enabled: true,
          model_card: { prompt_token_price: '0', completion_token_price: '0' },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (s.includes('sandbase.ai/v1/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 1048576 }] }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        id: 'sb-iso-receipt-002',
        model: 'deepseek/deepseek-v4.1-flash:free',
        choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"SandBase DeepSeek مستقل تمامًا عن نيرونات Workers AI"}' } }],
        usage: { prompt_tokens: 40, completion_tokens: 25, total_tokens: 65, cost: 0 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(dsRes.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(dsRes.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(dsRes.metadata.response_id, 'sb-iso-receipt-002');
  assert.equal(dsRes.metadata.usage.cost_usd, 0);
});

test('Timezone contract regression (OMG-TRC-176C3785): 21:57 Cairo is 4h03m before 00:00 UTC (02:00 Cairo), NOT ~2 hours', () => {
  const at176c = computeUtcCairoTimeContract('2026-12-15T19:57:00Z');
  assert.equal(at176c.utc_hhmm, '19:57');
  assert.equal(at176c.cairo_hhmm, '21:57');
  assert.equal(at176c.utc_midnight_in_cairo, '02:00 Africa/Cairo');
  assert.equal(at176c.minutes_until_utc_reset, 243);
  assert.equal(at176c.hours_until_utc_reset, 4.05);

  const unseen = computeUtcCairoTimeContract('2026-12-15T21:15:00Z');
  assert.equal(unseen.cairo_hhmm, '23:15');
  assert.equal(unseen.minutes_until_utc_reset, 165);
  assert.equal(unseen.hours_until_utc_reset, 2.75);
});

test('All 15 canonical employees (AGT-01..AGT-15) receive versioned provenance-backed architecture knowledge & stage dependency map', async () => {
  const db = createMemoryD1();
  await seedExhaustedWorkersAiDb(db);
  const env = { DB: db, CF_PAGES_COMMIT_SHA: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' };

  const fullArch = buildAuthoritativeArchitectureKnowledge(env);
  assert.equal(fullArch.id, ARCHITECTURE_KNOWLEDGE_ID);
  const neuronStages = PRODUCTION_STAGE_DEPENDENCIES.filter((s) => s.requires_workers_ai_neurons);
  assert.deepEqual(neuronStages.map((s) => s.stage), ['scene_image_generation_flux']);

  const sharedStub = {
    subscribers: { value: 50 }, views_28d: { value: 15808 }, avg_pct_viewed: { value: 65 },
    official_ctr: { value: null, status: 'PENDING_DATA' }, telemetry_freshness: { status: 'FRESH' },
    recent_titles_do_not_repeat: [], tomorrow_focus_from_eod: null,
  };
  for (let i = 1; i <= 15; i += 1) {
    const empId = `AGT-${String(i).padStart(2, '0')}`;
    const ctx = await buildRoleSpecificEmployeeContext(db, env, {
      channelId: 'tamanina_space',
      employeeId: empId,
      sharedContext: sharedStub,
    });
    assert.equal(ctx.employee_id, empId);
    assert.ok(ctx.retrieved_knowledge_ids.includes(`arch:${ARCHITECTURE_KNOWLEDGE_ID}`), `${empId} must retrieve versioned arch spec`);
    assert.equal(ctx.architecture_knowledge.resource_isolation.workers_runtime_uses_neurons, false);
    assert.equal(ctx.architecture_knowledge.resource_isolation.gemini_uses_neurons, false);
    assert.equal(ctx.architecture_knowledge.resource_isolation.deepseek_uses_neurons, false);
    assert.equal(ctx.architecture_knowledge.resource_isolation.only_stage_using_neurons_in_prod, 'scene_image_generation_flux');
    assert.equal(ctx.architecture_knowledge.standing_auth.routine_ops_need_founder_reapproval, false);
    assert.equal(ctx.architecture_knowledge.timezone.utc_midnight_cairo, '02:00 Africa/Cairo');
  }
});

test('Executive tools separate per-provider resource pools and surface exact trace fallback_reason for OUTCOME_UNVERIFIED tasks', async () => {
  const db = createMemoryD1();
  await seedExhaustedWorkersAiDb(db);
  const nowIso = new Date().toISOString();
  db.raw.exec(`
    INSERT INTO omega_tasks (id, channel_id, task_type, status, error_msg, correlation_id, checkpoint_json, created_at, updated_at)
    VALUES ('OMG-TSK-UNVER-3', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 'DUAL_PROVIDERS_UNAVAILABLE', 'WD-TEST',
      '{"owner_role_id":"AGT-04","task_ar":"مسودة خاطرة"}', '${nowIso}', '${nowIso}');
    INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, active_production_mode, fallback_reason, provenance_class, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-947F93EA', 'AGT-04', 'OMEGA-11.0', '[]',
      '{"provider":"none","suppressed_fallbacks":["groq","workers_ai"]}', '[]', '[]', '[]', '{}', '{}', 0, 0, '{}',
      'NOT_EXECUTED', 'LIVE_ADAPTIVE', 'GEMINI:GEMINI_HTTP_429|DEEPSEEK:SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED',
      'BLOCKED', 'tamanina_space', 'WD-TEST', '${nowIso}');
  `);

  const env = { DB: db, CF_PAGES_COMMIT_SHA: 'cccccccccccccccccccccccccccccccccccccccc' };
  const budgetRes = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'inspect_governance_budget_and_team',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-AUDIT-TOOL-1',
    founderAuthorized: true,
    isChannelPaused: false,
  });
  assert.equal(budgetRes.ok, true);
  assert.equal(budgetRes.data.provider_resource_pools.cloudflare_workers_runtime.uses_workers_ai_neurons, false);
  assert.equal(budgetRes.data.provider_resource_pools.google_gemini_api.uses_workers_ai_neurons, false);
  assert.equal(budgetRes.data.provider_resource_pools.sandbase_deepseek_silver_api.uses_workers_ai_neurons, false);
  assert.equal(budgetRes.data.provider_resource_pools.cloudflare_workers_ai_neurons.does_not_block_external_gemini_or_deepseek, true);
  assert.equal(budgetRes.data.budget_summary.scope, 'cloudflare_workers_ai_only_not_gemini_or_deepseek');

  const taskRes = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'list_executive_tasks',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-AUDIT-TOOL-2',
    founderAuthorized: true,
    isChannelPaused: false,
    args: { status: 'OUTCOME_UNVERIFIED' },
  });
  assert.equal(taskRes.ok, true);
  assert.equal(taskRes.data.tasks.length, 1);
  assert.equal(taskRes.data.tasks[0].error_msg, 'DUAL_PROVIDERS_UNAVAILABLE');
  assert.equal(taskRes.data.tasks[0].verified_trace_cause.trace_id, 'OMG-TRC-947F93EA');
  assert.match(taskRes.data.tasks[0].verified_trace_cause.fallback_reason, /SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED/);
  assert.ok(taskRes.data.tasks[0].verified_trace_cause.suppressed_fallbacks.includes('workers_ai'));
});
