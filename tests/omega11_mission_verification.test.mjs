import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { ensureCreatorTables, CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  ensureDualIntelligenceTables,
  isSandBaseSilverTier,
  resolveSandBaseDailyFreeLimit,
  matchesQualifiedGeminiModel,
  parseQualifiedGeminiModels,
  getProviderHealth,
  markProviderCooldown,
  verifySandBaseSilverQualification,
  executePinnedArenaGeminiModel,
  runBidirectionalRouterVerification,
} from '../functions/_omega-dual-intelligence.js';
import {
  ensureLiveActivationTables,
  applyFounderLiveRiskDecision,
  getOmegaActivationState,
} from '../functions/_omega-live-orchestrator.js';
import { openVerifiedArenaSandbox } from '../functions/_omega-arena-cycle.js';
import { ensureAutonomousCompanyTables } from '../functions/_autonomous-company.js';
import {
  buildRoleSpecificEmployeeContext,
} from '../functions/_omega-autonomous-institution.js';

function createMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const db = {
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    },
    _sql: sql,
  };
  return db;
}

test('Phase 02 & 05: SandBase Silver qualification removes Bronze/500-req limits and verifies $0.00 free model + balance', async () => {
  const db = createMemoryD1();
  await ensureOmegaTables(db);
  const env = {
    DB: db,
    SANDBASE_API_KEY: 'sb-fixture-silver',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
  };
  assert.equal(isSandBaseSilverTier(env), true);
  assert.equal(resolveSandBaseDailyFreeLimit(env), 2000);
  assert.equal(DEEPSEEK_SANDBASE_ACCOUNT_POLICY.arena_daily_free_allocation_silver, 1960);
  assert.equal(DEEPSEEK_SANDBASE_ACCOUNT_POLICY.rate_limit_rpm_free_silver, 60);
  assert.equal(DEEPSEEK_SANDBASE_ACCOUNT_POLICY.max_concurrency_silver, 10);

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/v1/account/balance')) {
      return Response.json({
        tier: 'silver',
        balance_usd: 10.0,
        auto_top_up: false,
        organization_id: 'org_p2media_verified',
        free_requests_per_day: 2000,
        free_rpm: 60,
        max_concurrency: 10,
      });
    }
    if (u.endsWith('/v1/models')) {
      return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] });
    }
    if (u.includes('/v1/models/')) {
      return Response.json({
        enabled: true,
        name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
      });
    }
    if (u.includes('/v1/account/history')) {
      return Response.json({ items: [] });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const res = await verifySandBaseSilverQualification(env, { db, fetchImpl: mockFetch });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.silver_qualified, true);
  assert.equal(res.balance_usd, 10);
  assert.equal(res.auto_top_up_disabled, true);
  assert.equal(res.free_model_zero_cost_verified, true);
  assert.equal(res.expected_silver_limits.daily_free_requests, 2000);
  assert.equal(res.expected_silver_limits.arena_allocation, 1960);
  assert.equal(res.expected_silver_limits.production_emergency_reserve, 40);
  assert.equal(res.expected_silver_limits.fixed_500_reservation_removed, true);
});

test('Phase 03: Gemini model matcher rejects -lite substitution, accepts versioned snapshots, and auto-heals expired cooldowns', async () => {
  assert.equal(matchesQualifiedGeminiModel('gemini-3.8-flash', ['gemini-3.8-flash']), true);
  assert.equal(matchesQualifiedGeminiModel('models/gemini-3.8-flash-001', ['gemini-3.8-flash']), true);
  assert.equal(matchesQualifiedGeminiModel('gemini-3.8-flash-preview-04-17', ['gemini-3.8-flash']), true);
  assert.equal(matchesQualifiedGeminiModel('gemini-3.8-flash-lite', ['gemini-3.8-flash']), false);
  assert.equal(matchesQualifiedGeminiModel('gemini-2.5-pro', ['gemini-3.8-flash', 'gemini-2.5-flash']), false);

  const models = parseQualifiedGeminiModels({
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS: 'gemini-3.6-flash,gemini-2.5-flash,gemini-2.5-pro',
  });
  assert.deepEqual(models, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash']);

  const db = createMemoryD1();
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  // Insert an already-expired cooldown row (stale cooldown from prior day)
  db._sql.prepare(
    `INSERT INTO omega_provider_health (provider, status, cooldown_until, last_error_code, last_error, consecutive_failures, updated_at)
     VALUES ('gemini_public_audience', 'COOLDOWN', '2026-01-01T00:00:00.000Z', 'GEMINI_HTTP_503', 'old outage', 3, '2026-01-01T00:00:00.000Z')`
  ).run();
  const healed = await getProviderHealth(db, 'gemini_public_audience');
  assert.equal(healed.cooldown_active, false);
  assert.equal(healed.status, 'HEALTHY');

  // Active future cooldown still honored
  await markProviderCooldown(db, 'gemini_public_audience', {
    errorCode: 'GEMINI_HTTP_429',
    reason: 'RPM limit',
    cooldownSeconds: 120,
  });
  const active = await getProviderHealth(db, 'gemini_public_audience');
  assert.equal(active.cooldown_active, true);
  assert.equal(active.status, 'COOLDOWN');
});

test('Phase 03 & 09: Isolated Arena Pinned Gemini preserves ENV-02 sandbox isolation and enforces production reserve', async () => {
  const db = createMemoryD1();
  await ensureOmegaTables(db);
  db._sql.exec(`CREATE TABLE IF NOT EXISTS arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT);
    INSERT INTO arena_isolation VALUES (1, 'p2media-public-arena');`);

  // Default Arena sandbox MUST still keep GEMINI_API_KEY === undefined (ENV-02)
  const defaultSandbox = await openVerifiedArenaSandbox({
    ARENA_DB: db,
    GEMINI_API_KEY: 'prod-secret',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'free-studio-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
  });
  assert.equal(defaultSandbox.ok, true);
  assert.equal(defaultSandbox.sandbox.GEMINI_API_KEY, undefined);
  assert.equal(defaultSandbox.sandbox.ARENA_CONFIRMED_FREE_GEMINI_KEY, undefined);

  const geminiSandbox = await openVerifiedArenaSandbox({
    ARENA_DB: db,
    GEMINI_API_KEY: 'prod-secret',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'free-studio-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
  }, { allowConfirmedFreeGemini: true });
  assert.equal(geminiSandbox.ok, true);
  assert.equal(geminiSandbox.sandbox.GEMINI_API_KEY, undefined);
  assert.equal(geminiSandbox.sandbox.ARENA_CONFIRMED_FREE_GEMINI_KEY, 'free-studio-key');

  const arenaEnv = {
    ...geminiSandbox.sandbox,
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS: 'gemini-3.6-flash,gemini-2.5-flash',
  };

  const gemFetch = async () => Response.json({
    responseId: 'gem-arena-001',
    modelVersion: 'gemini-3.8-flash',
    candidates: [{ content: { parts: [{ text: '{"ok":true,"probe":"arena_gemini"}' }] } }],
    usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 15, totalTokenCount: 55 },
  });

  const okRes = await executePinnedArenaGeminiModel(db, arenaEnv, {
    modelId: 'gemini-3.8-flash',
    employeeId: 'AGT-11',
    capability: 'arena_unseen_trial_after',
    prompt: 'Return JSON {"ok":true}',
    jsonMode: true,
    idempotencyKey: 'arena-gem-test-001',
    fetchImpl: gemFetch,
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.provider, 'google_gemini');
  assert.equal(okRes.model, 'gemini-3.8-flash');
  assert.equal(okRes.provider_response.response_id, 'gem-arena-001');
  assert.equal(okRes.provider_response.usage.cost_usd, 0);
});

test('Phase 04: Bidirectional Router verification tests Gemini->DeepSeek, DeepSeek->Gemini, recovery, concurrency, CF fallback, and all-unavailable checkpoint', async () => {
  const db = createMemoryD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  // Seed qualified Workers AI model audit so eligible Cloudflare fallback passes strict qualification check
  db._sql.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES ('AUD-WAI-Q1', 'omega_audit', 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT', 'tamanina_space', 'CORR-WAI', 'OK', ?, datetime('now'))`
  ).run(JSON.stringify({
    qualified_models: ['@cf/google/gemma-4-26b-a4b-it'],
    results: [{
      model: '@cf/google/gemma-4-26b-a4b-it',
      qualified: true,
      ok: true,
      reasoning_passed: true,
      arabic_passed: true,
      tool_execution_passed: true,
      context_passed: true,
      cost_usd: 0,
      tool_mode: 'native',
      actual_neurons: 120,
    }],
  }));
  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    GEMINI_API_KEY: 'gem-free-key',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'gem-free-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS: 'gemini-3.6-flash,gemini-2.5-flash',
    SANDBASE_API_KEY: 'sb-free-key',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_DEEPSEEK_QUOTA_VALID_UNTIL: '2027-12-31T23:59:59Z',
    AI: {
      async run() {
        return { response: '{"status":"cf_fallback_ok"}', usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 } };
      },
    },
  };

  let seq = 0;
  const mockFetch = async (url) => {
    seq += 1;
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      return Response.json({
        responseId: `gem-resp-${seq}`,
        modelVersion: 'gemini-3.8-flash',
        candidates: [{ content: { parts: [{ text: '{"ok":true,"provider":"gemini"}' }] } }],
        usageMetadata: { promptTokenCount: 25, candidatesTokenCount: 12, totalTokenCount: 37 },
      });
    }
    if (u.endsWith('/v1/models')) {
      return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] });
    }
    if (u.includes('/v1/models/')) {
      return Response.json({
        enabled: true,
        name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
      });
    }
    if (u.endsWith('/v1/chat/completions')) {
      return Response.json({
        id: `ds-resp-${seq}`,
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{ message: { content: '{"ok":true,"provider":"deepseek"}' } }],
        usage: { prompt_tokens: 30, completion_tokens: 14, total_tokens: 44, cost: 0 },
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const report = await runBidirectionalRouterVerification(db, env, {
    fetchImpl: mockFetch,
  });

  const byName = Object.fromEntries((report.scenarios || []).map((s) => [s.scenario, s]));
  assert.equal(report.ok, true, JSON.stringify(report, null, 2));
  assert.equal(report.total_cost_usd, 0);
  assert.equal(report.cooldown_verified_during_gemini_503, true);
  assert.equal(report.concurrent_distinct_receipts, true);
  assert.equal(report.cloudflare_fallback_verified, true);
  assert.equal(byName.prod_gemini_direct.ok, true);
  assert.equal(byName.prod_gemini_direct.actual_provider, 'google_gemini');
  assert.equal(byName.prod_deepseek_direct.ok, true);
  assert.equal(byName.prod_deepseek_direct.actual_provider, 'sandbase_deepseek_free');
  assert.equal(byName.fault_gemini_to_deepseek.ok, true);
  assert.equal(byName.fault_gemini_to_deepseek.failover_triggered, true);
  assert.equal(byName.fault_gemini_to_deepseek.actual_provider, 'sandbase_deepseek_free');
  assert.equal(byName.fault_deepseek_to_gemini.ok, true);
  assert.equal(byName.fault_deepseek_to_gemini.failover_triggered, true);
  assert.equal(byName.fault_deepseek_to_gemini.actual_provider, 'google_gemini');
  assert.equal(byName.concurrent_gemini.ok, true);
  assert.equal(byName.concurrent_deepseek.ok, true);
  assert.equal(byName.fault_all_unavailable_checkpoint.status, 'ALL_PROVIDERS_UNAVAILABLE');
  assert.ok(byName.fault_all_unavailable_checkpoint.checkpoint_id);
  assert.equal(byName.fault_eligible_cloudflare_fallback.ok, true);
  assert.equal(byName.fault_eligible_cloudflare_fallback.actual_provider, 'cloudflare_workers_ai');
});

test('Phase 06: Standing Production Release Auth survives routine SHA updates and stays fenced by kill_epoch', async () => {
  const db = createMemoryD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  // Seed qualified Workers AI model audit so eligible Cloudflare fallback passes strict qualification check
  db._sql.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES ('AUD-WAI-Q1', 'omega_audit', 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT', 'tamanina_space', 'CORR-WAI', 'OK', ?, datetime('now'))`
  ).run(JSON.stringify({
    qualified_models: ['@cf/google/gemma-4-26b-a4b-it'],
    results: [{
      model: '@cf/google/gemma-4-26b-a4b-it',
      qualified: true,
      ok: true,
      reasoning_passed: true,
      arabic_passed: true,
      tool_execution_passed: true,
      context_passed: true,
      cost_usd: 0,
      tool_mode: 'native',
      actual_neurons: 120,
    }],
  }));
  await ensureLiveActivationTables(db);
  db._sql.exec("UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 2 WHERE id = 'global'");
  db._sql.exec("INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'SHADOW', 1, 0, datetime('now'))");

  const sha1 = '1'.repeat(40);
  const sha2 = '2'.repeat(40);
  const envStanding = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
    CF_PAGES_COMMIT_SHA: sha1,
  };

  const accepted = await applyFounderLiveRiskDecision(db, envStanding, { commitSha: sha1 });
  assert.equal(accepted.ok, true);

  // New routine commit sha2 MUST stay LIVE_ADAPTIVE under standing auth at same kill_epoch!
  const stateNewSha = await getOmegaActivationState(db, { ...envStanding, CF_PAGES_COMMIT_SHA: sha2 });
  assert.equal(stateNewSha.operating_mode, 'LIVE_ADAPTIVE');
  assert.equal(stateNewSha.standing_authorization_active, true);
  assert.equal(stateNewSha.last_known_good_commit_sha, sha1);

  // Incrementing kill_epoch (emergency stop / revoke) MUST immediately fence back to SHADOW!
  db._sql.exec("UPDATE omega_control_state SET kill_epoch = 3 WHERE id = 'global'");
  const stateAfterRevoke = await getOmegaActivationState(db, { ...envStanding, CF_PAGES_COMMIT_SHA: sha2 });
  assert.equal(stateAfterRevoke.operating_mode, 'SHADOW');
  assert.equal(stateAfterRevoke.standing_authorization_active, false);
});

test('Phase 07: Intelligent Council retrieves deduplicated shared metrics and role-specific knowledge for all 15 employees', async () => {
  const db = createMemoryD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  // Seed qualified Workers AI model audit so eligible Cloudflare fallback passes strict qualification check
  db._sql.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES ('AUD-WAI-Q1', 'omega_audit', 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT', 'tamanina_space', 'CORR-WAI', 'OK', ?, datetime('now'))`
  ).run(JSON.stringify({
    qualified_models: ['@cf/google/gemma-4-26b-a4b-it'],
    results: [{
      model: '@cf/google/gemma-4-26b-a4b-it',
      qualified: true,
      ok: true,
      reasoning_passed: true,
      arabic_passed: true,
      tool_execution_passed: true,
      context_passed: true,
      cost_usd: 0,
      tool_mode: 'native',
      actual_neurons: 120,
    }],
  }));
  await ensureAutonomousCompanyTables(db);

  db._sql.exec(`UPDATE creator_channels SET subscribers = 55, views_28d = 16200, ctr_percent = 1.42, avg_pct_viewed = 52.3 WHERE id = 'tamanina_space'`);
  db._sql.prepare(
    `INSERT INTO employee_individual_memory (id, channel_id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at)
     VALUES ('MEM-AGT04-1', 'tamanina_space', 'AGT-04', '2026-12-15', 'افتح الخطاف بسؤال مباشر في أول ثانيتين', 'test_fixture', 2, datetime('now'))`
  ).run();
  db._sql.exec(`CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
    id TEXT PRIMARY KEY, channel_id TEXT, discovered_by_agent_id TEXT, domain TEXT,
    observation_ar TEXT, prediction_ar TEXT, status TEXT, created_at TEXT, updated_at TEXT
  )`);
  db._sql.prepare(
    `INSERT INTO omega_curiosity_discoveries (id, channel_id, discovered_by_agent_id, domain, observation_ar, prediction_ar, status, created_at, updated_at)
     VALUES ('OMG-DSC-1', 'tamanina_space', 'AGT-02', 'audience', 'الخطافات القصيرة ترفع الاحتفاظ', 'اختبار خطاف 2 ثانية', 'TESTED', datetime('now'), datetime('now'))`
  ).run();

  // First call loads shared context from DB
  const ctx01 = await buildRoleSpecificEmployeeContext(db, { DB: db }, { channelId: 'tamanina_space', employeeId: 'AGT-01' });
  assert.equal(ctx01.employee_id, 'AGT-01');
  assert.equal(ctx01.shared_channel_snapshot.subscribers, 55);
  assert.equal(ctx01.shared_channel_snapshot.views_28d, 16200);
  assert.ok(ctx01.retrieved_knowledge_ids.includes('disc:OMG-DSC-1'));

  // Reuse shared context across all 15 canonical employees without re-querying shared channel data
  assert.equal(CREATOR_AGENTS_10.length, 16);
  for (const emp of CREATOR_AGENTS_10) {
    const ctx = await buildRoleSpecificEmployeeContext(db, { DB: db }, {
      channelId: 'tamanina_space',
      employeeId: emp.id,
      sharedContext: ctx01._shared_raw,
    });
    assert.equal(ctx.employee_id, emp.id);
    assert.equal(ctx._shared_raw, ctx01._shared_raw, `Shared context must be deduplicated for ${emp.id}`);
    assert.ok(Array.isArray(ctx.role_focus) && ctx.role_focus.length > 0, `Role focus required for ${emp.id}`);
    if (emp.id === 'AGT-04') {
      assert.ok(ctx.retrieved_knowledge_ids.includes('mem:MEM-AGT04-1'));
      assert.equal(ctx.individual_memories.length, 1);
    }
  }
});
