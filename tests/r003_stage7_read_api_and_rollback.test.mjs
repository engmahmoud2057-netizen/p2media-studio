import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import {
  computeContractDigestHex,
  negotiateReadCompatibility,
  validateReadEnvelope,
} from '../functions/_r003-read-contract.js';
import { resolveR003FeatureFlags } from '../functions/_r003-feature-flags.js';
import { computeReplayEfficiencyComparison } from '../functions/_r003-context-compiler.js';
import {
  storeVersionedMemory,
  recordMemoryEvidenceEvent,
  getDerivedMemoryEvidenceCounts,
} from '../functions/_r003-knowledge-repo.js';
import {
  createScopedOperation,
  recordScopedEffectIntent,
  transitionScopedEffectIntent,
} from '../functions/_r003-operation-repo.js';
import { onRequestGet as r003ReadGet } from '../functions/api/r003-read.js';
import { createIsolatedD1, REPO_ROOT } from './helpers/r003_isolated_harness.mjs';

test('Seam 3-01 (Astra Contract & 10 Sanitized Fixtures): Exact raw + canonical SHA-256 digests match, zero secrets/prompts embedded, and all 10 states validate accurately', async () => {
  const contractPath = path.join(REPO_ROOT, 'contracts', 'r003-read-contract.v2.json');
  const rawBytes = fs.readFileSync(contractPath);
  const contractObj = JSON.parse(rawBytes.toString('utf8'));
  const rawSha256 = createHash('sha256').update(rawBytes).digest('hex');
  const canonicalSha256 = await computeContractDigestHex(contractObj);

  assert.equal(rawSha256, '3a950bc29c2f7f9df9d40aad138c1be957f7c8af4db260eac6e3533e7fdaaa66');
  assert.equal(canonicalSha256, '74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051');

  const packRaw = fs.readFileSync(path.join(REPO_ROOT, 'contracts', 'fixtures', 'r003-astra-read-v2-sanitized.json'), 'utf8');
  // Zero secrets or real production prompts
  assert.equal(/(?:sk-or-v1-|AIzaSy|ghp_|github_pat_|Bearer\s+[A-Za-z0-9._-]{20,}|tamanina_space|zozo_crew)/i.test(packRaw), false, 'Sanitized Astra fixtures must contain zero secrets or real channel IDs');

  const pack = JSON.parse(packRaw);
  assert.equal(pack.contract_raw_sha256, rawSha256);
  assert.equal(pack.contract_canonical_sha256, canonicalSha256);

  const expectedStates = [
    'complete', 'partial', 'stale', 'denied', 'missing_scope',
    'mismatch', 'hold', 'newer_approved_revision', 'unknown_effect', 'confirmed_result',
  ];
  assert.deepEqual(Object.keys(pack.states), expectedStates);

  for (const name of expectedStates) {
    const item = pack.states[name];
    const env = item.envelope;
    const reqScope = env.requested_scope;
    const check = validateReadEnvelope(env, {
      requestedScope: reqScope,
      expectedGeneration: env.request_generation,
      expectedContractDigest: canonicalSha256,
    });
    if (name === 'missing_scope') {
      assert.equal(check.ok, false);
      assert.equal(check.action, 'REJECT_MISSING_SCOPE');
    } else if (name === 'mismatch') {
      assert.equal(check.ok, false);
      assert.equal(check.action, 'REJECT_WITHOUT_RENDER');
      assert.ok(check.violations.includes('SCOPE_MISMATCH'));
    } else if (name === 'denied') {
      assert.equal(check.ok, true);
      assert.equal(check.action, 'RENDER_AVAILABILITY_STATE');
      assert.equal(check.publish_label_allowed, false);
    } else if (name === 'confirmed_result') {
      assert.equal(check.ok, true);
      assert.equal(check.action, 'RENDER_SNAPSHOT');
      assert.equal(check.publish_label_allowed, true);
    } else {
      assert.equal(check.ok, true, `Fixture "${name}" failed validation: ${JSON.stringify(check)}`);
      assert.equal(check.publish_label_allowed, false, `Only confirmed_result may display published label, failed on "${name}"`);
    }
  }
});

test('Seam 3-02 (Real V2 Read API /api/r003-read): Flags-off default, all 4 client/server matrix cells, strict auth, server-derived scope, zero DDL on GET, and live states (hold/unknown_effect/confirmed/paused/DB outage)', async () => {
  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER DEFAULT 1, views_28d INTEGER DEFAULT 0, updated_at TEXT);
      CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, script_json TEXT, publish_status TEXT, youtube_video_id TEXT, updated_at TEXT);
      CREATE TABLE creator_production_state (episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, publish_idempotency_key TEXT, published_external_id TEXT, updated_at TEXT);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, omega_enabled INTEGER DEFAULT 1, kill_switch_active INTEGER DEFAULT 0, kill_epoch INTEGER DEFAULT 1);
      CREATE TABLE omega_dynamic_publish_decisions (id TEXT PRIMARY KEY, channel_id TEXT, idempotency_key TEXT, new_value_json TEXT, created_at TEXT);
      CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, status TEXT, response_json TEXT, updated_at TEXT);
    `,
    migrations: ['0027_r003_execution_ledger_foundation.sql', '0028_r003_knowledge_evidence_ledger.sql'],
  });

  try {
    const nowIso = new Date().toISOString();
    d1.sql.exec(`
      INSERT INTO omega_control_state VALUES ('global', 1, 0, 1);
      INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 4500, '${nowIso}');
      INSERT INTO creator_channels VALUES ('zozo_crew', 'عائلة زوزو', 0, 1200, '${nowIso}');
    `);

    const makeReq = (qs, headers = { 'x-founder-token': 'founder-secret-1' }) =>
      new Request(`https://p2media.test/api/r003-read?${qs}`, { method: 'GET', headers });

    const baseEnv = {
      DB: d1.db,
      P2MEDIA_RUNTIME_ENV: 'production',
      FOUNDER_AUTH_TOKEN: 'founder-secret-1',
      P2MEDIA_R003_AUTHORIZED_SCOPES: 'p2media:tamanina_space,p2media:zozo_crew',
    };

    // 1) Flags-off default MUST keep V2 disabled and leave V1 behavior untouched!
    const flagsOffRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space&generation=1'), env: baseEnv });
    assert.equal(flagsOffRes.status, 404);
    const flagsOffBody = await flagsOffRes.json();
    assert.equal(flagsOffBody.error.code, 'CONTRACT_VERSION_UNSUPPORTED');

    // Capabilities endpoint reports v1-only when flag is off, v1+v2 when enabled -> exercises all 4 G08 cells!
    const capOff = await (await r003ReadGet({ request: makeReq('view=capabilities'), env: baseEnv })).json();
    assert.deepEqual(capOff.supported_server_versions, ['v1']);
    assert.equal(negotiateReadCompatibility({ uiVersion: 'v1', serverVersions: capOff.supported_server_versions, v2ReadFlagEnabled: false }).cell, 'V1_UI__V1_SERVER');
    assert.equal(negotiateReadCompatibility({ uiVersion: 'v2', serverVersions: capOff.supported_server_versions, v2ReadFlagEnabled: false }).fallback_to_v1_ui, true);

    const v2Env = { ...baseEnv, P2MEDIA_FF_R003_READ_CONTRACT_V2: 'true', P2MEDIA_R003_COHORT_BUSINESSES: 'tamanina_space,zozo_crew' };
    const capOn = await (await r003ReadGet({ request: makeReq('view=capabilities'), env: v2Env })).json();
    assert.deepEqual(capOn.supported_server_versions, ['v1', 'v2']);
    assert.equal(negotiateReadCompatibility({ uiVersion: 'v1', serverVersions: capOn.supported_server_versions, v2ReadFlagEnabled: true }).cell, 'V1_UI__V2_SERVER');
    assert.equal(negotiateReadCompatibility({ uiVersion: 'v2', serverVersions: capOn.supported_server_versions, v2ReadFlagEnabled: true, v2UiFlagEnabled: true }).active_contract, 'v2');

    // 2) Unauthenticated -> 401
    const unauth = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space', {}), env: v2Env });
    assert.equal(unauth.status, 401);

    // 3) Missing scope -> 400 (NO silent zozo_crew default!)
    const missingScope = await r003ReadGet({ request: makeReq('view=business_today_snapshot'), env: v2Env });
    assert.equal(missingScope.status, 400);
    assert.equal((await missingScope.json()).error.code, 'SCOPE_MISMATCH');

    // 4) Foreign tenant / unauthorized business -> 403 denied with snapshot=null
    const deniedRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=foreign_tenant&business_id=tamanina_space&generation=2'), env: v2Env });
    assert.equal(deniedRes.status, 403);
    const deniedBody = await deniedRes.json();
    assert.equal(deniedBody.availability, 'denied');
    assert.equal(deniedBody.snapshot, null);

    // 5) Unknown business within authorized tenant -> 404 SCOPE_NOT_FOUND
    const unknownEnv = { ...v2Env, P2MEDIA_R003_AUTHORIZED_SCOPES: 'p2media:tamanina_space,p2media:ghost_biz', P2MEDIA_R003_COHORT_BUSINESSES: 'tamanina_space,ghost_biz' };
    const notFoundRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=ghost_biz&generation=3'), env: unknownEnv });
    assert.equal(notFoundRes.status, 404);
    assert.equal((await notFoundRes.json()).error.code, 'SCOPE_NOT_FOUND');

    // 6) Paused business (zozo_crew) -> valid snapshot with paused=true & can_initiate_work=false
    const pausedRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=zozo_crew&generation=4'), env: v2Env });
    assert.equal(pausedRes.status, 200);
    const pausedEnv = await pausedRes.json();
    assert.equal(pausedEnv.snapshot.paused, true);
    assert.equal(pausedEnv.snapshot.command_preconditions.can_initiate_work, false);
    assert.equal(validateReadEnvelope(pausedEnv, { requestedScope: ['p2media', 'zozo_crew'], expectedGeneration: 4 }).ok, true);

    // 7) Live HOLD state -> task='blocked', can_initiate_work=false
    d1.sql.exec(`INSERT INTO omega_dynamic_publish_decisions VALUES ('D1', 'tamanina_space', 'natural-workday-sovereign:tamanina_space:2026-12-27:WD1', '{"workday_id":"WD1","slot_decisions":{"primary":"HARD_HOLD"}}', '${nowIso}')`);
    const holdRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space&generation=5'), env: v2Env });
    const holdEnv = await holdRes.json();
    assert.equal(holdEnv.snapshot.task, 'blocked');
    assert.equal(holdEnv.snapshot.effect, 'not_attempted');
    assert.equal(holdEnv.snapshot.command_preconditions.can_initiate_work, false);

    // 8) Live UNKNOWN_EFFECT (UPLOAD_ARMED without receipt) -> effect='publish_unknown', receipt=null
    d1.sql.exec(`DELETE FROM omega_dynamic_publish_decisions`);
    d1.sql.exec(`INSERT INTO creator_episodes VALUES ('EP-U1', 'tamanina_space', 'عنوان', '{}', 'ypp_approved_ready_to_render', NULL, '${nowIso}')`);
    d1.sql.exec(`INSERT INTO omega_idempotency_keys VALUES ('studio-active:tamanina_space:EP-U1', 'studio_atomic_claim', 'tamanina_space', 'UPLOAD_ARMED', '{}', '${nowIso}')`);
    const unkRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space&generation=6'), env: v2Env });
    const unkEnv = await unkRes.json();
    assert.equal(unkEnv.snapshot.effect, 'publish_unknown');
    assert.equal(unkEnv.snapshot.receipt, null);
    assert.equal(validateReadEnvelope(unkEnv, { requestedScope: ['p2media', 'tamanina_space'], expectedGeneration: 6 }).publish_label_allowed, false);

    // 9) Live CONFIRMED_RESULT -> publish_confirmed ONLY with matching verified scoped receipt!
    d1.sql.exec(`UPDATE creator_episodes SET publish_status='published_youtube_verified', youtube_video_id='VidConfirmed1' WHERE id='EP-U1'`);
    d1.sql.exec(`UPDATE omega_idempotency_keys SET status='COMPLETED', response_json='{"external_id":"VidConfirmed1","outcome":"published_youtube_verified"}' WHERE idempotency_key='studio-active:tamanina_space:EP-U1'`);
    d1.sql.exec(`INSERT INTO creator_production_state VALUES ('EP-U1', 'tamanina_space', 'PUBLISHED', 'studio-active:tamanina_space:EP-U1', 'VidConfirmed1', '${nowIso}')`);
    const confRes = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space&generation=7'), env: v2Env });
    const confEnv = await confRes.json();
    const confCheck = validateReadEnvelope(confEnv, { requestedScope: ['p2media', 'tamanina_space'], expectedGeneration: 7 });
    assert.equal(confCheck.ok, true);
    assert.equal(confCheck.publish_label_allowed, true);
    assert.equal(confEnv.snapshot.receipt.id, 'VidConfirmed1');

    // 10) ZERO DDL or write statements executed across ALL GET calls!
    const writeQueries = d1.queryLog.filter((q) => /^\s*(?:CREATE|ALTER|DROP|INSERT|UPDATE|DELETE|REPLACE)\b/i.test(q.query));
    assert.equal(writeQueries.length, 0, `GET /api/r003-read MUST NEVER execute DDL or mutations, got ${JSON.stringify(writeQueries)}`);

    // 11) DB outage returns 503 DB_UNAVAILABLE (not 404/empty!)
    d1.addFaultHook({ match: /creator_channels/i, error: new Error('D1_READ_ERROR') });
    const dbDown = await r003ReadGet({ request: makeReq('view=business_today_snapshot&tenant_id=p2media&business_id=tamanina_space&generation=8'), env: v2Env });
    assert.equal(dbDown.status, 503);
    assert.equal((await dbDown.json()).error.code, 'DB_UNAVAILABLE');
  } finally {
    d1.close();
  }
});

test('Seam 3-03 (Knowledge Evidence Separation & Honest Replay Comparison): Exposure/citation/application/outcome tracked separately, replay is idempotent, unknown tokens stay unknown, and citation != causation', async () => {
  const d1 = createIsolatedD1({ migrations: ['0028_r003_knowledge_evidence_ledger.sql'] });
  try {
    const saved = await storeVersionedMemory(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      authorAgentId: 'AGT-03',
      titleFull: 'تباين الألوان العالي يرفع وضوح الغلاف على الجوال',
      originalContent: 'تحذير سلمى الكامل: استخدام #101820 مع #F5F1E8 يحافظ على وضوح الغلاف بدون تشتيت.',
      summaryText: 'تباين #101820 + #F5F1E8 يرفع الوضوح.',
    });
    assert.equal(saved.ok, true);

    // Exposure & citation tracked separately; citation alone MUST NOT increment verified_applied
    const exposed = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: saved.memory_id, memoryVersion: 1,
      decisionId: 'DEC-K1', artifactId: 'ART-1', eventType: 'EXPOSED', artifactAccepted: false,
    });
    const cited = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: saved.memory_id, memoryVersion: 1,
      decisionId: 'DEC-K1', artifactId: 'ART-1', eventType: 'CITED', artifactAccepted: false,
    });
    assert.equal(exposed.ok, true);
    assert.equal(cited.ok, true);

    // Verified application requires accepted artifact; replaying same decisionId MUST NOT double-increment!
    const app1 = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: saved.memory_id, memoryVersion: 1,
      decisionId: 'DEC-K1', artifactId: 'ART-1', eventType: 'VERIFIED_APPLIED', artifactAccepted: true,
    });
    const appReplay = await recordMemoryEvidenceEvent(d1.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: saved.memory_id, memoryVersion: 1,
      decisionId: 'DEC-K1', artifactId: 'ART-1', eventType: 'VERIFIED_APPLIED', artifactAccepted: true,
    });
    assert.equal(app1.ok, true);
    assert.equal(app1.inserted, true);
    assert.equal(appReplay.ok, true);
    assert.equal(appReplay.deduplicated, true);

    const summary = await getDerivedMemoryEvidenceCounts(d1.db, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: saved.memory_id, legacyTimesApplied: 12,
    });
    assert.equal(summary.exposed_count, 1);
    assert.equal(summary.cited_count, 1);
    assert.equal(summary.verified_applied_count, 1, 'Replaying event MUST NOT double-increment verified_applied_count');
    assert.equal(summary.legacy_counter_label, 'legacy_unverified');

    // Honest Replay Comparison (G12): includes failed attempts/retries, cost/latency per verified outcome, preserves UNKNOWN token usage!
    const cmp = computeReplayEfficiencyComparison(
      [
        { attempts: 3, accepted: false, false_rejection: true, latency_ms: 4200, input_tokens: 2000, output_tokens: 400, cost_usd: 0.004, quality_score: 7.5 },
        { attempts: 2, accepted: true, latency_ms: 3100, input_tokens: 1800, output_tokens: 500, cost_usd: 0.003, quality_score: 8.0 },
      ],
      [
        { attempts: 1, accepted: true, latency_ms: 1900, input_tokens: null, output_tokens: null, usage_status: 'UNKNOWN', cost_usd: 0, quality_score: 8.4 },
        { attempts: 1, accepted: true, latency_ms: 2100, input_tokens: 1400, output_tokens: 450, cost_usd: 0, quality_score: 8.6 },
      ],
    );
    assert.equal(cmp.before.total_attempts, 5, 'Failed attempts MUST be included in numerator');
    assert.equal(cmp.after.unknown_usage_count, 1, 'Unknown token usage MUST stay recorded as unknown');
    assert.equal(cmp.after.accepted_artifacts, 2);
  } finally {
    d1.close();
  }
});

test('Seam 3-04 (Disposable-DB Rollback & Backup-Restore Drill): Stop admissions -> disable UI independently -> reconcile in-flight -> restore backup -> retain 0027/0028 receipts & learning history intact', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p2media-r003-rollback-'));
  const liveDbPath = path.join(tmpDir, 'live.sqlite');
  const backupDbPath = path.join(tmpDir, 'backup.sqlite');
  const restoredDbPath = path.join(tmpDir, 'restored.sqlite');

  const wrapSqlite = (sqlite) => ({
    prepare(query) {
      const mk = (args = []) => ({
        async first() { return sqlite.prepare(query).get(...args) || null; },
        async all() { return { results: sqlite.prepare(query).all(...args) }; },
        async run() {
          const info = sqlite.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...mk(), bind: (...args) => mk(args) };
    },
  });

  try {
    // 1) Run live disposable DB with additive 0027 + 0028 tables populated with real operation, receipt, and learning history
    const liveSql = new DatabaseSync(liveDbPath);
    liveSql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations', '0027_r003_execution_ledger_foundation.sql'), 'utf8'));
    liveSql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations', '0028_r003_knowledge_evidence_ledger.sql'), 'utf8'));
    const liveDb = wrapSqlite(liveSql);

    await createScopedOperation(liveDb, {
      operationId: 'OP-RB-1', tenantId: 'p2media', businessId: 'tamanina_space', operationKey: 'rb:op:1', capability: 'publish',
    });
    await recordScopedEffectIntent(liveDb, {
      intentId: 'INT-RB-1', operationId: 'OP-RB-1', tenantId: 'p2media', businessId: 'tamanina_space',
      effectType: 'youtube_upload', targetRef: 'EP-RB-1', idempotencyKey: 'rb:yt:1', fenceEpoch: 1,
    });
    await transitionScopedEffectIntent(liveDb, {
      tenantId: 'p2media', businessId: 'tamanina_space', intentId: 'INT-RB-1', nextStatus: 'DISPATCHED_UNKNOWN', expectedFenceEpoch: 1,
    });
    const mem = await storeVersionedMemory(liveDb, {
      tenantId: 'p2media', businessId: 'tamanina_space', authorAgentId: 'AGT-03',
      titleFull: 'درس محفوظ لا يُحذف عند التراجع', originalContent: 'سجل تعلم موثق يجب الحفاظ عليه بعد التراجع.',
    });
    await recordMemoryEvidenceEvent(liveDb, {
      tenantId: 'p2media', businessId: 'tamanina_space', memoryId: mem.memory_id, memoryVersion: 1,
      decisionId: 'DEC-RB-1', artifactId: 'ART-RB-1', eventType: 'VERIFIED_APPLIED', artifactAccepted: true,
    });

    // 2) Rollback Step 1 & 2: Disable UI independently while backend drains, then stop backend admissions
    const uiOffBackendDrain = resolveR003FeatureFlags({ P2MEDIA_FF_R003_READ_CONTRACT_V2: 'true', P2MEDIA_FF_R003_UI_READ_SHELL_V2: 'false' });
    assert.equal(uiOffBackendDrain.ui.R003_UI_READ_SHELL_V2, false);
    assert.equal(uiOffBackendDrain.backend.R003_READ_CONTRACT_V2, true);

    // 3) Rollback Step 3: Reconcile in-flight DISPATCHED_UNKNOWN work using its owning version before rollback
    const settled = await transitionScopedEffectIntent(liveDb, {
      tenantId: 'p2media', businessId: 'tamanina_space', intentId: 'INT-RB-1',
      nextStatus: 'VERIFIED_RECEIPT', externalReceiptId: 'yt-rb-receipt-01', receiptVerified: true,
    });
    assert.equal(settled.ok, true);

    // 4) Stop new admissions (flags all OFF) & backup/restore disposable DB
    const allOff = resolveR003FeatureFlags({ P2MEDIA_FF_R003_READ_CONTRACT_V2: 'false', P2MEDIA_FF_R003_UI_READ_SHELL_V2: 'false' });
    assert.equal(allOff.backend.R003_READ_CONTRACT_V2, false);
    assert.equal(allOff.ui.R003_UI_READ_SHELL_V2, false);
    liveSql.close();

    fs.copyFileSync(liveDbPath, backupDbPath);
    fs.copyFileSync(backupDbPath, restoredDbPath);

    // 5) Verify restored DB retains 0027 & 0028 tables, verified receipt, AND learning history 100% intact (NEVER dropped!)
    const restoredSql = new DatabaseSync(restoredDbPath);
    const receiptRow = restoredSql.prepare(`SELECT status, external_receipt_id, receipt_verified FROM r003_effect_intents WHERE intent_id = 'INT-RB-1'`).get();
    const learnRow = restoredSql.prepare(`SELECT COUNT(*) AS cnt FROM r003_memory_application_events WHERE memory_id = ?`).get(mem.memory_id);
    assert.equal(receiptRow.status, 'VERIFIED_RECEIPT');
    assert.equal(receiptRow.external_receipt_id, 'yt-rb-receipt-01');
    assert.equal(receiptRow.receipt_verified, 1);
    assert.equal(learnRow.cnt, 1, 'Learning history MUST be retained intact across rollback and backup restore');
    restoredSql.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
