import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  R003_BACKEND_DEFAULT_FLAGS,
  R003_DEFAULT_FEATURE_FLAGS,
  R003_UI_DEFAULT_FLAGS,
  isR003FlagEnabled,
  resolveR003FeatureFlags,
} from '../functions/_r003-feature-flags.js';
import {
  R003_READ_CONTRACT_ID,
  R003_READ_CONTRACT_VERSION,
  buildEnvelopeFromPilotScenario,
  computeContractDigestHex,
  isVerifiedPublishedSnapshot,
  negotiateReadCompatibility,
  validateReadEnvelope,
} from '../functions/_r003-read-contract.js';
import {
  REPO_ROOT,
  createIsolatedD1,
  installNoLiveEgressGuard,
} from './helpers/r003_isolated_harness.mjs';

const R003_TABLES = [
  'r003_operation_ledger',
  'r003_provider_attempts',
  'r003_effect_intents',
  'r003_rollout_flags',
];

test('Stage 1 / G05: No-Live-Egress safety harness blocks unexpected outbound network calls and redacts secrets', async () => {
  const guard = installNoLiveEgressGuard((url) => {
    if (url === 'https://fixture.local/ok') {
      return Response.json({ ok: true, synthetic: true });
    }
    return undefined;
  });
  try {
    const okResp = await fetch('https://fixture.local/ok', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer sk-fake-secret-token',
        'x-goog-api-key': 'AIzaSyFakeKey000',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: 'deepseek/deepseek-v4.1-flash:free' }),
    });
    assert.equal(okResp.status, 200);
    assert.equal(guard.calls[0].headers.Authorization, '[REDACTED]');
    assert.equal(guard.calls[0].headers['x-goog-api-key'], '[REDACTED]');
    assert.equal(guard.calls[0].handled, true);

    await assert.rejects(
      () => fetch('https://api.sandbase.ai/v1/chat/completions', { method: 'POST' }),
      /R003_LIVE_EGRESS_BLOCKED/,
    );
    assert.equal(guard.calls[1].handled, false);
  } finally {
    guard.restore();
  }
});

test('Stage 1 / G14: Migration 0027 is strictly additive, idempotent, preserves V1 readers/writers, and rolls back cleanly', async () => {
  const migPath = path.join(REPO_ROOT, 'migrations/0027_r003_execution_ledger_foundation.sql');
  const rawSql = fs.readFileSync(migPath, 'utf8');
  const cleanSql = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  assert.equal(/\b(DROP|TRUNCATE|DELETE|ALTER)\b/i.test(cleanSql), false, 'Migration 0027 must be strictly additive');
  for (const tbl of R003_TABLES) {
    assert.ok(cleanSql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table DDL for ${tbl}`);
  }

  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER);
      CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, decision_json TEXT);
      CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, title_ar TEXT, script_json TEXT, publish_status TEXT, youtube_video_id TEXT);
    `,
    migrations: [
      '0010_omega_phase1_foundation.sql',
      { file: '0026_studio_integrity.sql', stripOrphanBackfill: true },
    ],
  });
  try {
    // 1) Seed pre-existing V1 creator_* and in-flight omega_* rows
    d1.sql.exec(`
      INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 19);
      INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 45);
      INSERT INTO creator_episodes VALUES ('EP-V1-EXISTING', 'tamanina_space', NULL, 'حلقة قائمة', '{}', 'published_youtube_verified', 'YT_VID_01');
      INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
        VALUES ('studio-workday-release:tamanina_space:2026-12-27:primary', 'studio_workday_release', 'tamanina_space', 'OMG-V1-INFLIGHT', 'IN_PROGRESS', '{"slot":"primary"}', '2026-12-27T10:00:00Z', '2026-12-27T10:00:00Z');
    `);

    // 2) Apply 0027 TWICE to prove idempotency
    d1.applyMigrationFile('0027_r003_execution_ledger_foundation.sql');
    d1.applyMigrationFile('0027_r003_execution_ledger_foundation.sql');

    // 3) Prove composite (tenant_id, business_id, effect_type, idempotency_key) isolation (C22 prevention)
    d1.sql.prepare(`
      INSERT INTO r003_effect_intents
        (intent_id, operation_id, tenant_id, business_id, effect_type, target_ref, idempotency_key, status, fence_epoch, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'INTENT_RECORDED', 1, '2026-12-27T11:00:00Z', '2026-12-27T11:00:00Z')
    `).run('INT-1', 'OP-1', 'tenant-a', 'tamanina_space', 'publish', 'EP-1', 'shared-key-1');

    // Same idempotency_key under a different business MUST remain isolated, not collide
    d1.sql.prepare(`
      INSERT INTO r003_effect_intents
        (intent_id, operation_id, tenant_id, business_id, effect_type, target_ref, idempotency_key, status, fence_epoch, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'INTENT_RECORDED', 1, '2026-12-27T11:00:00Z', '2026-12-27T11:00:00Z')
    `).run('INT-2', 'OP-2', 'tenant-a', 'zozo_crew', 'publish', 'EP-2', 'shared-key-1');

    // Exact duplicate within same (tenant, business, effect_type, idempotency_key) MUST fail unique constraint
    assert.throws(() => {
      d1.sql.prepare(`
        INSERT INTO r003_effect_intents
          (intent_id, operation_id, tenant_id, business_id, effect_type, target_ref, idempotency_key, status, fence_epoch, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'INTENT_RECORDED', 2, '2026-12-27T11:01:00Z', '2026-12-27T11:01:00Z')
      `).run('INT-DUP', 'OP-3', 'tenant-a', 'tamanina_space', 'publish', 'EP-1', 'shared-key-1');
    }, /UNIQUE constraint failed/i);

    // 4) Simulate V1 writer completing an in-flight workday release AND adding a newer episode while 0027 tables exist
    d1.sql.prepare(`
      UPDATE omega_idempotency_keys SET status = 'COMPLETED', updated_at = '2026-12-27T11:05:00Z'
      WHERE idempotency_key = 'studio-workday-release:tamanina_space:2026-12-27:primary' AND correlation_id = 'OMG-V1-INFLIGHT'
    `).run();
    d1.sql.prepare(`
      INSERT INTO creator_episodes VALUES ('EP-V1-NEWER', 'tamanina_space', NULL, 'حلقة بعد 0027', '{}', 'ypp_approved_ready_to_render', '')
    `).run();

    // 5) Rollback drill: drop ONLY r003_* tables -> 100% of V1 pre-existing and newer rows MUST survive
    for (const tbl of R003_TABLES) {
      d1.sql.exec(`DROP TABLE IF EXISTS ${tbl}`);
    }
    const tablesAfter = new Set(
      d1.sql.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name),
    );
    for (const tbl of R003_TABLES) {
      assert.equal(tablesAfter.has(tbl), false, `Rollback must remove ${tbl}`);
    }
    assert.equal(tablesAfter.has('creator_episodes'), true);
    assert.equal(tablesAfter.has('omega_idempotency_keys'), true);

    const eps = d1.sql.prepare('SELECT id FROM creator_episodes ORDER BY id').all().map((r) => r.id);
    assert.deepEqual(eps, ['EP-V1-EXISTING', 'EP-V1-NEWER']);
    const claim = d1.sql.prepare(
      "SELECT status FROM omega_idempotency_keys WHERE idempotency_key='studio-workday-release:tamanina_space:2026-12-27:primary'",
    ).get();
    assert.equal(claim.status, 'COMPLETED');
    const zozo = d1.sql.prepare("SELECT auto_pilot_enabled FROM creator_channels WHERE id='zozo_crew'").get();
    assert.equal(zozo.auto_pilot_enabled, 0, 'Paused channel state must survive rollback');
  } finally {
    d1.close();
  }
});

test('Stage 1 / G14: Independent backend and UI R003 feature flags default strictly OFF, obey kill switch and cohort gates', () => {
  assert.equal(Object.isFrozen(R003_BACKEND_DEFAULT_FLAGS), true);
  assert.equal(Object.isFrozen(R003_UI_DEFAULT_FLAGS), true);
  assert.equal(Object.isFrozen(R003_DEFAULT_FEATURE_FLAGS), true);

  const defaultRes = resolveR003FeatureFlags({});
  for (const [k, v] of Object.entries(defaultRes.all)) {
    assert.equal(v, false, `R003 flag ${k} MUST default to false`);
  }
  assert.equal(isR003FlagEnabled({ P2MEDIA_FF_NONEXISTENT: 'true' }, 'NONEXISTENT'), false);

  // Enabling backend flag MUST NOT enable UI flags and vice versa
  const backendOnly = resolveR003FeatureFlags({ P2MEDIA_FF_R003_PROVIDER_POLICY_V2: 'true' });
  assert.equal(backendOnly.backend.R003_PROVIDER_POLICY_V2, true);
  assert.equal(backendOnly.ui.R003_UI_READ_SHELL_V2, false);

  const uiOnly = resolveR003FeatureFlags({ P2MEDIA_FF_R003_UI_READ_SHELL_V2: 'true' });
  assert.equal(uiOnly.ui.R003_UI_READ_SHELL_V2, true);
  assert.equal(uiOnly.backend.R003_PROVIDER_POLICY_V2, false);

  // Kill switch overrides ALL flags to OFF
  const killed = resolveR003FeatureFlags(
    { P2MEDIA_FF_R003_PROVIDER_POLICY_V2: 'true', P2MEDIA_FF_R003_UI_READ_SHELL_V2: 'true' },
    { killSwitchActive: true },
  );
  assert.equal(killed.forced_off, true);
  assert.equal(killed.backend.R003_PROVIDER_POLICY_V2, false);
  assert.equal(killed.ui.R003_UI_READ_SHELL_V2, false);

  // Unsafe un-isolated preview overrides ALL flags to OFF
  const unsafePreview = resolveR003FeatureFlags({
    CF_PAGES_BRANCH: 'preview-feature',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_FF_R003_READ_CONTRACT_V2: 'true',
  });
  assert.equal(unsafePreview.forced_off, true);
  assert.equal(unsafePreview.backend.R003_READ_CONTRACT_V2, false);

  // Per-business cohort gating activates ONLY approved cohort
  const cohortEnv = {
    P2MEDIA_FF_R003_READ_CONTRACT_V2: 'true',
    P2MEDIA_R003_COHORT_BUSINESSES: 'tamanina_space',
  };
  assert.equal(isR003FlagEnabled(cohortEnv, 'R003_READ_CONTRACT_V2', { businessId: 'tamanina_space' }), true);
  assert.equal(isR003FlagEnabled(cohortEnv, 'R003_READ_CONTRACT_V2', { businessId: 'zozo_crew' }), false);
  assert.equal(isR003FlagEnabled(cohortEnv, 'R003_READ_CONTRACT_V2', {}), false);
});

test('Stage 0+1 / G01-G08: Versioned Read Contract v2 digest, all 17 pilot scenarios, and 4-cell V1/V2 matrix', async () => {
  const contractJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'contracts/r003-read-contract.v2.json'), 'utf8'),
  );
  assert.equal(contractJson.contract_id, R003_READ_CONTRACT_ID);
  assert.equal(contractJson.contract_version, R003_READ_CONTRACT_VERSION);

  const digest1 = await computeContractDigestHex(contractJson);
  const digest2 = await computeContractDigestHex(contractJson);
  assert.match(digest1, /^[a-f0-9]{64}$/);
  assert.equal(digest1, digest2, 'Contract SHA-256 digest must be deterministic');

  const pilot = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'tests/fixtures/r003-pilot-scenarios.json'), 'utf8'),
  );
  assert.equal(pilot.synthetic, true);
  assert.equal(pilot.readOnly, true);
  assert.equal(pilot.scenarios.length, 17);

  for (const scenario of pilot.scenarios) {
    const env = buildEnvelopeFromPilotScenario(scenario, { contractDigest: digest1, requestGeneration: 7 });
    const verdict = validateReadEnvelope(env, {
      requestedScope: scenario.requestedScope,
      expectedGeneration: 7,
      expectedContractDigest: digest1,
    });

    if (scenario.id === 'mismatched') {
      assert.equal(verdict.ok, false, 'Mismatched scope scenario MUST be rejected');
      assert.equal(verdict.action, 'REJECT_WITHOUT_RENDER');
      assert.ok(verdict.violations.includes('SCOPE_MISMATCH'));
      continue;
    }
    assert.equal(verdict.ok, true, `Scenario "${scenario.id}" should pass contract validation: ${JSON.stringify(verdict)}`);

    if (scenario.id === 'published') {
      assert.equal(verdict.publish_label_allowed, true);
    } else {
      assert.equal(verdict.publish_label_allowed, false, `Scenario "${scenario.id}" MUST NOT earn published label`);
    }
    if (scenario.id === 'paused') {
      assert.equal(verdict.new_work_initiation_allowed, false, 'Paused business cannot initiate new work');
    }
  }

  // Stale generation (G01) and cross-scope publish receipt (G07) MUST be rejected
  const publishedScenario = pilot.scenarios.find((s) => s.id === 'published');
  const staleEnv = buildEnvelopeFromPilotScenario(publishedScenario, { contractDigest: digest1, requestGeneration: 3 });
  assert.equal(
    validateReadEnvelope(staleEnv, { requestedScope: publishedScenario.requestedScope, expectedGeneration: 4 }).action,
    'IGNORE_STALE_GENERATION',
  );

  const crossScopeReceiptEnv = structuredClone(staleEnv);
  crossScopeReceiptEnv.request_generation = 4;
  crossScopeReceiptEnv.snapshot.receipt.scope = ['demo-tenant', 'demo-b'];
  const crossVerdict = validateReadEnvelope(crossScopeReceiptEnv, {
    requestedScope: ['demo-tenant', 'demo-a'],
    expectedGeneration: 4,
  });
  assert.equal(crossVerdict.ok, false);
  assert.ok(crossVerdict.violations.includes('CROSS_SCOPE_RECEIPT'));
  assert.equal(isVerifiedPublishedSnapshot(crossScopeReceiptEnv.snapshot, ['demo-tenant', 'demo-a']), false);

  // Unknown enum & unexplained null metric MUST fail validation (G07)
  const badMetricEnv = structuredClone(staleEnv);
  badMetricEnv.request_generation = 4;
  badMetricEnv.snapshot.metric = { unit: 'accepted_artifacts', value: null, reason: null };
  assert.equal(
    validateReadEnvelope(badMetricEnv, { requestedScope: ['demo-tenant', 'demo-a'], expectedGeneration: 4 }).ok,
    false,
  );

  // G08 4-cell compatibility matrix
  assert.equal(negotiateReadCompatibility({ uiVersion: 'v1', serverVersions: ['v1'] }).cell, 'V1_UI__V1_SERVER');
  const v1v2 = negotiateReadCompatibility({ uiVersion: 'v1', serverVersions: ['v1', 'v2'], v2ReadFlagEnabled: true });
  assert.equal(v1v2.cell, 'V1_UI__V2_SERVER');
  assert.equal(v1v2.preserve_v1_semantics, true);

  const v2v1 = negotiateReadCompatibility({ uiVersion: 'v2', serverVersions: ['v1'], v2UiFlagEnabled: true });
  assert.equal(v2v1.cell, 'V2_UI__V1_SERVER');
  assert.equal(v2v1.fallback_to_v1_ui, true);
  assert.equal(v2v1.allow_speculative_v2_writes, false);

  const v2v2 = negotiateReadCompatibility({
    uiVersion: 'v2',
    serverVersions: ['v1', 'v2'],
    v2ReadFlagEnabled: true,
    v2UiFlagEnabled: true,
  });
  assert.equal(v2v2.cell, 'V2_UI__V2_SERVER');
  assert.equal(v2v2.allow_v2_reads, true);
  assert.equal(v2v2.allow_speculative_v2_writes, false);
});

test('Stage 1 / DIP & G15: Pure R003 domain modules have zero adapter imports and CI covers UI/contract/migration PRs', () => {
  // 1) Pure domain modules MUST NOT import HTTP handlers, D1, SDKs, or UI adapters (DIP fitness test)
  for (const relPath of ['functions/_r003-feature-flags.js', 'functions/_r003-read-contract.js']) {
    const src = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
    assert.equal(/^\s*import\s+/m.test(src), false, `${relPath} must remain a pure zero-import domain module`);
  }

  // 2) Stage 0 Module Owner Map exists and anchors real repository files
  const ownerMap = fs.readFileSync(path.join(REPO_ROOT, 'docs/r003/MODULE_OWNER_MAP.md'), 'utf8');
  for (const anchor of [
    'functions/_studio-transport.js',
    'functions/_omega-paid-emergency.js',
    'functions/_omega-dual-intelligence.js',
    'functions/_r003-feature-flags.js',
    'contracts/r003-read-contract.v2.json',
  ]) {
    assert.ok(ownerMap.includes(anchor), `MODULE_OWNER_MAP.md must reference ${anchor}`);
    assert.equal(fs.existsSync(path.join(REPO_ROOT, anchor)), true, `Referenced anchor ${anchor} must exist`);
  }

  // 3) G15 CI path coverage: omega11_validation.yml MUST run on pull_request and cover UI-only, contract, migration & backend changes
  const wf = fs.readFileSync(path.join(REPO_ROOT, '.github/workflows/omega11_validation.yml'), 'utf8');
  assert.match(wf, /^\s*pull_request:\s*$/m, 'omega11_validation.yml must trigger on pull_request');
  for (const requiredGlob of ["'public/**'", "'contracts/**'", "'migrations/**'", "'functions/**'", "'tests/*.test.mjs'"]) {
    assert.ok(wf.includes(requiredGlob), `omega11_validation.yml must cover ${requiredGlob}`);
  }
  // Must keep existing FORGE IMMUTABLE_KERNEL boundary, CF env budget, preflight audit, Node & Python suites
  assert.ok(wf.includes('check_forge_immutable_kernel.mjs'));
  assert.ok(wf.includes('check_cf_env_budget.mjs'));
  assert.ok(wf.includes('run_omega12_preflight_audit.mjs'));
  assert.ok(wf.includes('node --test --test-concurrency=4 tests/*.test.mjs'));
});
