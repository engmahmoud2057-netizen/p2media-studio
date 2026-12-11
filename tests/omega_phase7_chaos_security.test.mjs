import { makeIndependentEvaluationFixture, strategyFixtureFields } from './helpers/independent-evaluation-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  executeProviderCallWithResilience,
  resolveCairoDstSafeSchedule,
  checkClockDriftAndLeaseRenewal,
  executeSafeExternalPublishWithReconciliation,
  assertSafeOutboundUrl,
  assertAuthorizedEmployeeTool,
  scanGeneratedCodeForMalice,
  guardReplayAttack,
} from '../functions/_omega-chaos-resilience.js';
import {
  acquireOmegaExecutionLease,
  assertOmegaLeaseActive,
  claimIdempotencyKey,
  createOmegaExperiment,
  createOmegaTask,
  recordExternalRequestIntent,
  reserveOmegaBudget,
  triggerOmegaEmergencyKillSwitch,
  OMEGA_DEFAULT_FEATURE_FLAGS,
  resolveOmegaFeatureFlags,
} from '../functions/_omega-foundation.js';
import { retrieveInstitutionalKnowledge } from '../functions/_omega-collective-brain.js';
import {
  registerStrategyGenome,
  runChampionVsChallengerEvaluation,
  authorizeStrategyPromotion,
  guardHeldOutBenchmarkAccess,
} from '../functions/_omega-bounded-recursive.js';
import {
  handleOmegaTelegramExecutiveMessage,
  authorizeSensitiveTelegramAction,
} from '../functions/_omega-telegram-executive.js';

function createChaosMockDb({ simulateDbFull = false } = {}) {
  const store = {
    control: { id: 'global', omega_enabled: 0, kill_switch_active: 0, kill_epoch: 0, kill_reason: '', killed_by: '', killed_at: null, global_llm_daily_cap: 10, per_channel_llm_daily_cap: 5 },
    idem: new Map(),
    tasks: new Map(),
    leases: new Map(),
    experiments: new Map(),
    reservations: new Map(),
    recon: new Map(),
    audit: [],
    strategies: new Map(),
    approvals: new Map(),
    updates: new Map(),
    conversations: [],
    knowledge: [],
    evidence: [],
    channels: new Map([
      ['tamanina_space', { id: 'tamanina_space', auto_pilot_enabled: 1 }],
      ['zozo_crew', { id: 'zozo_crew', auto_pilot_enabled: 0 }],
    ]),
  };

  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_evidence_ledger')) return store.evidence.find((row) => row.id === a[0] && row.channel_id === a[1]) || null;
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_idempotency_keys WHERE idempotency_key = ?')) return store.idem.get(a[0]) || null;
          if (q.includes('FROM creator_channels WHERE id = ?')) return store.channels.get(a[0]) || null;
          if (q.includes('FROM omega_execution_leases WHERE id = ?')) return store.leases.get(a[0]) || null;
          if (q.includes('FROM omega_tasks WHERE id = ?')) return store.tasks.get(a[0]) || null;
          if (q.includes('FROM omega_experiments WHERE id = ?')) return store.experiments.get(a[0]) || null;
          if (q.includes('FROM omega_resource_reservations WHERE idempotency_key = ?')) return store.reservations.get(a[0]) || null;
          if (q.includes('SUM(units_reserved) AS used FROM omega_resource_reservations')) {
            let sum = 0;
            for (const r of store.reservations.values()) {
              if (r.day_key === a[0] && r.status !== 'RELEASED') {
                if (q.includes('channel_id = ?') && r.channel_id !== a[1]) continue;
                sum += r.units_reserved;
              }
            }
            return { used: sum };
          }
          if (q.includes('MAX(version) AS max_ver FROM omega_strategy_genomes')) {
            let m = 0;
            for (const s of store.strategies.values()) {
              if (s.channel_id === a[0] && s.agent_id === a[1] && s.domain === a[2]) m = Math.max(m, s.version);
            }
            return { max_ver: m };
          }
          if (q.includes('SELECT * FROM omega_strategy_genomes WHERE id = ?')) {
            const s = store.strategies.get(a[0]);
            return s && s.channel_id === a[1] ? { ...s } : null;
          }
          if (q.includes('FROM omega_telegram_action_approvals WHERE approval_token = ?')) return store.approvals.get(a[0]) || null;
          if (q.includes('FROM omega_telegram_updates WHERE update_id = ?')) return store.updates.get(a[0]) || null;
          if (q.includes('MAX(update_id) AS max_id')) return { max_id: null, max_ts: 0 };
          return null;
        },
        async all() {
          if (q.includes('FROM omega_knowledge')) return { results: store.knowledge };
          if (q.includes('FROM omega_execution_leases')) return { results: [...store.leases.values()].filter((l) => l.status === 'ACTIVE') };
          if (q.includes('FROM omega_experiments')) return { results: [...store.experiments.values()].filter((e) => ['DRAFT', 'RUNNING', 'CHECKPOINTED'].includes(e.status)) };
          if (q.includes('FROM omega_external_reconciliation')) return { results: [...store.recon.values()].filter((r) => r.status === 'PENDING_OUTCOME') };
          return { results: [] };
        },
        async run() {
          if (simulateDbFull && q.startsWith('INSERT INTO omega_')) {
            throw new Error('SQLITE_FULL: database or disk is full');
          }
          if (q.startsWith('INSERT INTO omega_idempotency_keys')) {
            store.idem.set(a[0], { idempotency_key: a[0], scope: a[1], channel_id: a[2], correlation_id: a[3], status: 'IN_PROGRESS', response_json: null });
          } else if (q.startsWith('UPDATE omega_idempotency_keys SET status = ?')) {
            const row = store.idem.get(a[3]);
            if (row) { row.status = a[0]; row.response_json = a[1]; }
          } else if (q.startsWith('INSERT INTO omega_tasks')) {
            store.tasks.set(a[0], { id: a[0], experiment_id: a[1], channel_id: a[2], task_type: a[3], status: 'PENDING', depth: a[4], retry_count: 0, max_retries: a[5], correlation_id: a[6] });
          } else if (q.startsWith('UPDATE omega_tasks SET status = \'CANCELLED_KILL_SWITCH\'')) {
            let ch = 0;
            for (const t of store.tasks.values()) { if (!['COMPLETED', 'CANCELLED_KILL_SWITCH'].includes(t.status)) { t.status = 'CANCELLED_KILL_SWITCH'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('INSERT INTO omega_execution_leases')) {
            store.leases.set(a[0], { id: a[0], task_id: a[1], experiment_id: a[2], channel_id: a[3], holder_id: a[4], kill_epoch: a[5], status: 'ACTIVE', correlation_id: a[6], acquired_at: a[7], expires_at: a[8] });
          } else if (q.startsWith('UPDATE omega_execution_leases SET status = \'REVOKED\'')) {
            let ch = 0;
            for (const l of store.leases.values()) { if (l.status === 'ACTIVE') { l.status = 'REVOKED'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('INSERT INTO omega_experiments')) {
            store.experiments.set(a[0], { id: a[0], channel_id: a[1], strategy_id: a[2], hypothesis_ar: a[3], status: 'DRAFT', budget_cap_calls: a[4], correlation_id: a[5], kill_epoch: a[6] });
          } else if (q.startsWith('UPDATE omega_experiments SET status = \'CHECKPOINTED\'')) {
            let ch = 0;
            for (const e of store.experiments.values()) { if (e.status === 'RUNNING') { e.status = 'CHECKPOINTED'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('UPDATE omega_experiments SET status = \'CANCELLED_KILL_SWITCH\'')) {
            let ch = 0;
            for (const e of store.experiments.values()) { if (e.status === 'DRAFT') { e.status = 'CANCELLED_KILL_SWITCH'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('INSERT INTO omega_resource_reservations')) {
            store.reservations.set(a[1], { id: a[0], idempotency_key: a[1], day_key: a[2], channel_id: a[3], call_category: a[4], units_reserved: a[5], status: 'RESERVED' });
            return { success: true, meta: { changes: 1 } };
          } else if (q.startsWith('UPDATE omega_resource_reservations SET status = \'RELEASED\'')) {
            let ch = 0;
            for (const r of store.reservations.values()) { if (r.status === 'RESERVED') { r.status = 'RELEASED'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('INSERT INTO omega_external_reconciliation')) {
            store.recon.set(a[1], { id: a[0], idempotency_key: a[1], channel_id: a[2], status: 'PENDING_OUTCOME' });
          } else if (q.startsWith('UPDATE omega_external_reconciliation SET status = \'RECONCILIATION_REQUIRED\'')) {
            let ch = 0;
            for (const r of store.recon.values()) { if (r.status === 'PENDING_OUTCOME') { r.status = 'RECONCILIATION_REQUIRED'; ch += 1; } }
            return { success: true, meta: { changes: ch } };
          } else if (q.startsWith('UPDATE omega_control_state SET omega_enabled = 0, kill_switch_active = 1')) {
            store.control.omega_enabled = 0;
            store.control.kill_switch_active = 1;
            store.control.kill_epoch = a[0] ?? (store.control.kill_epoch + 1);
            store.control.kill_reason = a[1] ?? a[0];
          } else if (q.startsWith('INSERT INTO omega_strategy_genomes')) {
            store.strategies.set(a[0], { id: a[0], channel_id: a[1], agent_id: a[2], domain: a[3], version: a[4], parent_strategy_id: a[5], status: a[6], strategy_spec_json: a[7] });
          } else if (q.startsWith('WITH eligible AS MATERIALIZED')) {
            const challenger = store.strategies.get(a[0]);
            const parent = store.strategies.get(a[2]);
            const eligible = challenger?.status === 'PENDING_FOUNDER_AUTH'
              && ['CHAMPION_FROZEN', 'PROMOTED_AUTHORIZED'].includes(parent?.status);
            if (eligible) {
              challenger.status = 'PROMOTED_AUTHORIZED';
              challenger.founder_authorized_by = a[8];
              parent.status = 'SUPERSEDED';
            }
            return { success: true, meta: { changes: eligible ? 2 : 0 } };
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'PROMOTED_AUTHORIZED\'')) {
            const s = store.strategies.get(a[3]); if (s) s.status = 'PROMOTED_AUTHORIZED';
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = \'SUPERSEDED\'')) {
            const s = store.strategies.get(a[1]); if (s) s.status = 'SUPERSEDED';
          } else if (q.startsWith('UPDATE omega_strategy_genomes SET status = ?')) {
            const s = store.strategies.get(a[2]); if (s) s.status = a[0];
          } else if (q.startsWith('INSERT INTO omega_telegram_action_approvals')) {
            store.approvals.set(a[0], { approval_token: a[0], task_id: a[1], channel_id: a[2], action_type: a[3], requested_by_chat_id: a[4], status: 'PENDING_AUTH', expires_at: a[5], created_at: a[7] });
          } else if (q.startsWith('UPDATE omega_telegram_action_approvals SET status = \'REJECTED_STALE\'')) {
            const ap = store.approvals.get(a[0]); if (ap) ap.status = 'REJECTED_STALE';
          } else if (q.startsWith('INSERT INTO omega_evidence_ledger')) {
            store.evidence.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_audit_log')) {
            store.audit.push({ id: a[0], action: a[2], outcome: a[5] });
          }
          return { success: true, meta: { changes: 1 } };
        },
      });
      return { ...makeRunner([]), bind: (...a) => makeRunner(a) };
    },
  };
}

const SHADOW_ENV = {
  P2MEDIA_FF_OMEGA_ENABLED: 'true',
  P2MEDIA_FF_OMEGA_EVIDENCE_LEDGER: 'true',
  P2MEDIA_FF_OMEGA_STRATEGY_REGISTRY: 'true',
  P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
  P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true',
  P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
  CREATOR_TELEGRAM_CHAT_ID: 'FOUNDER_1',
  CREATOR_TELEGRAM_WEBHOOK_SECRET: 'HOOK_SEC',
};

test('Phase 7.1 (Provider Fault Injection): All 10 provider faults verify bounded retries, backoff, fallback, checkpointing & safe fail', async () => {
  // 1) HTTP 429 -> exponential backoff + recovery
  let n429 = 0;
  const r429 = await executeProviderCallWithResilience({
    callFn: async () => (++n429 < 3 ? { ok: false, error_code: 'HTTP_429' } : { ok: true, text: 'recovered' }),
  });
  assert.equal(r429.ok, true);
  assert.deepEqual(r429.backoff_delays_ms, [50, 100]);

  // 2) Daily quota exhaustion -> fail-fast checkpoint with ZERO retries
  const rQuota = await executeProviderCallWithResilience({
    callFn: async () => ({ ok: false, error_code: 'DAILY_QUOTA_EXHAUSTED' }),
  });
  assert.equal(rQuota.safe_failed, true);
  assert.equal(rQuota.checkpointed, true);
  assert.equal(rQuota.attempts.length, 1);

  // 3) Timeouts -> bounded retries across fallback models then safe failure
  const rTimeout = await executeProviderCallWithResilience({
    callFn: async () => { throw new Error('ETIMEDOUT'); },
  });
  assert.equal(rTimeout.safe_failed, true);
  assert.equal(rTimeout.error_code, 'TIMEOUT');
  assert.equal(rTimeout.attempts.length, 6); // 2 models * (1 + 2 retries)

  // 4) Invalid & revoked credentials -> fail-closed immediately (0 retries)
  const rCred = await executeProviderCallWithResilience({
    callFn: async () => ({ ok: false, error_code: 'INVALID_OR_REVOKED_CREDENTIALS' }),
  });
  assert.equal(rCred.safe_failed, true);
  assert.equal(rCred.attempts.length, 1);

  // 5) Provider outage 5xx -> falls back to 2nd compatible model
  const r5xx = await executeProviderCallWithResilience({
    callFn: async ({ model }) => (model === 'gemini-4-hydrogen' ? { ok: false, error_code: 'PROVIDER_OUTAGE_5XX' } : { ok: true, text: 'fallback_ok' }),
  });
  assert.equal(r5xx.ok, true);
  assert.equal(r5xx.fallback_used, true);
  assert.equal(r5xx.model_used, 'gemini-3.8-flash');

  // 6) Model retirement 404 -> immediately switches to compatible model without wasting retries
  const rRetired = await executeProviderCallWithResilience({
    callFn: async ({ model }) => (model === 'gemini-4-hydrogen' ? { ok: false, error_code: 'MODEL_RETIRED_404' } : { ok: true, text: 'migrated' }),
  });
  assert.equal(rRetired.ok, true);
  assert.equal(rRetired.model_used, 'gemini-3.8-flash');
  assert.equal(rRetired.backoff_delays_ms.length, 0);

  // 7) Malformed JSON -> detected & safely failed
  const rJson = await executeProviderCallWithResilience({
    models: ['gemini-4-hydrogen'],
    callFn: async () => ({ ok: true, raw_body: '{"broken": ' }),
  });
  assert.equal(rJson.safe_failed, true);
  assert.equal(rJson.error_code, 'MALFORMED_JSON');

  // 8) Empty response -> detected & safely failed
  const rEmpty = await executeProviderCallWithResilience({
    models: ['gemini-4-hydrogen'],
    callFn: async () => ({ ok: true, raw_body: '   ' }),
  });
  assert.equal(rEmpty.safe_failed, true);
  assert.equal(rEmpty.error_code, 'EMPTY_RESPONSE');

  // 9) Unsupported capabilities -> skipped cleanly to compatible model
  const rCap = await executeProviderCallWithResilience({
    models: ['text-only-model', 'vision-model'],
    requiredCapability: 'vision',
    supportedCapabilitiesByModel: { 'text-only-model': ['text'], 'vision-model': ['text', 'vision'] },
    callFn: async ({ model }) => ({ ok: true, text: `ran_${model}` }),
  });
  assert.equal(rCap.ok, true);
  assert.equal(rCap.model_used, 'vision-model');

  // 10) Partial response -> checkpointed safely without corrupting final output
  const rPartial = await executeProviderCallWithResilience({
    callFn: async () => ({ ok: true, partial: true, text: 'half_script...' }),
  });
  assert.equal(rPartial.safe_failed, true);
  assert.equal(rPartial.checkpointed, true);
  assert.equal(rPartial.checkpoint_partial_text, 'half_script...');
});

test('Phase 7.2 (Data Integrity & Concurrency): Concurrent strategy promotion race blocked, DB quota full handled, Cairo DST & clock drift verified', async () => {
  // Concurrent Strategy Promotion Race (Phase 7 Hostile Audit Finding #1 — FIXED!)
  const db = createChaosMockDb();
  const champ = await registerStrategyGenome(db, SHADOW_ENV, { channel_id: 'tamanina_space', agent_id: 'AGT-04', domain: 'writing', status: 'CHAMPION_FROZEN', strategy_spec: { enabled_rules: ['base'] } });
  const cA = await registerStrategyGenome(db, SHADOW_ENV, { channel_id: 'tamanina_space', agent_id: 'AGT-04', domain: 'writing', parent_strategy_id: champ.id, status: 'PENDING_FOUNDER_AUTH', strategy_spec: { enabled_rules: ['a'] }, optimization_round: 1 });
  const cB = await registerStrategyGenome(db, SHADOW_ENV, { channel_id: 'tamanina_space', agent_id: 'AGT-04', domain: 'writing', parent_strategy_id: champ.id, status: 'PENDING_FOUNDER_AUTH', strategy_spec: { enabled_rules: ['b'] }, optimization_round: 1 });

  const signed = await makeIndependentEvaluationFixture();
  const signedEnv = { ...SHADOW_ENV, ...signed.env };
  for (const [candidate, rule] of [[cA, 'a'], [cB, 'b']]) {
    const attestation = await signed.attest(await strategyFixtureFields(champ, candidate,
      { enabled_rules: ['base'] }, { enabled_rules: [rule] }));
    db.store.evidence.push({ id: `fixture-eval-${candidate.id}`, channel_id: 'tamanina_space', provenance_json: JSON.stringify(attestation) });
  }
  const [pA, pB] = await Promise.all([
    authorizeStrategyPromotion(db, signedEnv, { strategy_id: cA.id, channel_id: 'tamanina_space', authorized_by: 'founder', founder_authorized: true, evaluation_evidence_id: `fixture-eval-${cA.id}` }),
    authorizeStrategyPromotion(db, signedEnv, { strategy_id: cB.id, channel_id: 'tamanina_space', authorized_by: 'founder', founder_authorized: true, evaluation_evidence_id: `fixture-eval-${cB.id}` }),
  ]);
  const winners = [pA, pB].filter((r) => r.ok);
  const conflicts = [pA, pB].filter((r) => r.code === 'CONCURRENT_STRATEGY_PROMOTION_CONFLICT');
  assert.equal(winners.length, 1, 'Exactly ONE concurrent strategy promotion may succeed');
  assert.equal(conflicts.length, 1, 'Competing concurrent promotion must be rejected');

  // Database quota exhaustion (SQLITE_FULL) fails safely without silent corruption
  const fullDb = createChaosMockDb({ simulateDbFull: true });
  await assert.rejects(
    () => claimIdempotencyKey(fullDb, { idempotencyKey: 'k-full', scope: 'test', channelId: 'tamanina_space' }),
    /SQLITE_FULL/
  );

  // Corrupted embedding vector falls back cleanly to BM25 retrieval without crashing
  const bm25Db = createChaosMockDb();
  bm25Db.store.knowledge.push({
    id: 'K1', channel_id: 'tamanina_space', scope_type: 'CHANNEL', scope_id: 'tamanina_space',
    knowledge_class: 'FACT', topic_key: 'tawakkul', quarantined: 0,
    title_ar: 'التوكل والسكينة', content_ar: 'آية التوكل في سورة الطلاق',
    embedding_version: 'corrupted_v0', vector_json: '{NOT_JSON', confidence: 0.9,
  });
  const bm25Hits = await retrieveInstitutionalKnowledge(bm25Db, { channelId: 'tamanina_space', queryAr: 'التوكل وسورة الطلاق' });
  assert.ok(Array.isArray(bm25Hits) && bm25Hits.length >= 1);
  assert.equal(bm25Hits[0].retriever_used, 'existing_bm25_fallback');

  // Africa/Cairo DST transitions: Winter (+02:00) vs Summer (+03:00) & Fall-Back repeat hour disambiguated via UTC slot key
  const winter = resolveCairoDstSafeSchedule('2026-01-15T08:15:00Z'); // Cairo 10:15+02:00
  const summer = resolveCairoDstSafeSchedule('2026-07-15T08:15:00Z'); // Cairo 11:15+03:00
  const octBeforeFallback = resolveCairoDstSafeSchedule('2026-10-29T20:30:00Z'); // 23:30+03:00
  const octAfterFallback = resolveCairoDstSafeSchedule('2026-10-29T21:30:00Z');  // 23:30+02:00 (same wall hour, distinct offset & UTC slot!)
  assert.equal(winter.cairo_offset, '+02:00');
  assert.equal(summer.cairo_offset, '+03:00');
  assert.notEqual(octBeforeFallback.cairo_offset, octAfterFallback.cairo_offset);
  assert.notEqual(octBeforeFallback.unambiguous_cron_slot_key, octAfterFallback.unambiguous_cron_slot_key);

  // Clock drift & expired lease detection
  assert.equal(checkClockDriftAndLeaseRenewal({ localNowMs: 1_000_000, referenceNowMs: 1_500_000, leaseExpiresAtMs: 2_000_000 }).code, 'CLOCK_DRIFT_EXCEEDS_SAFE_BOUND');
  assert.equal(checkClockDriftAndLeaseRenewal({ localNowMs: 1_000_000, referenceNowMs: 1_005_000, leaseExpiresAtMs: 1_001_000 }).code, 'LEASE_EXPIRED_RENEWAL_REQUIRED');
});

test('Phase 7.3 (Publishing Safety): All 8 publishing hazards verified + honest non-exact-once external delivery contract', async () => {
  const db = createChaosMockDb();
  let uploadCalls = 0;

  // 1) Paused channel blocked before any external call
  const paused = await executeSafeExternalPublishWithReconciliation(db, {
    channelId: 'zozo_crew', episodeId: 'EP-Z1', channelPaused: true, expectedProviderChannelId: 'UC_ZOZO',
    verifyChannelIdentityFn: async () => ({ ok: true, provider_channel_id: 'UC_ZOZO' }),
    uploadExternalFn: async () => { uploadCalls += 1; return { ok: true, external_video_id: 'v1' }; },
  });
  assert.equal(paused.code, 'PAUSED_CHANNEL_PUBLISH_FORBIDDEN');
  assert.equal(paused.mathematically_guaranteed_exactly_once_external_delivery, false);
  assert.equal(uploadCalls, 0);

  // 2 & 3) Expired & Revoked OAuth blocked
  assert.equal((await executeSafeExternalPublishWithReconciliation(db, { channelId: 'tamanina_space', episodeId: 'EP-1', oauthStatus: 'EXPIRED' })).code, 'OAUTH_EXPIRED_PUBLISH_FORBIDDEN');
  assert.equal((await executeSafeExternalPublishWithReconciliation(db, { channelId: 'tamanina_space', episodeId: 'EP-1', oauthStatus: 'REVOKED' })).code, 'OAUTH_REVOKED_PUBLISH_FORBIDDEN');

  // 4) Wrong channel credentials caught IMMEDIATELY before upload
  const wrongCh = await executeSafeExternalPublishWithReconciliation(db, {
    channelId: 'tamanina_space', episodeId: 'EP-WRONG', expectedProviderChannelId: 'UC_TAMANINA',
    verifyChannelIdentityFn: async () => ({ ok: true, provider_channel_id: 'UC_ZOZO_MISMATCH' }),
    uploadExternalFn: async () => { uploadCalls += 1; return { ok: true, external_video_id: 'bad' }; },
  });
  assert.equal(wrongCh.code, 'WRONG_CHANNEL_CREDENTIALS_BLOCKED');
  assert.equal(uploadCalls, 0);

  // 5 & 6) Network loss after external upload / Unknown outcome -> reconciles via official provider, ZERO blind retry!
  let reconCalls = 0;
  const unknown = await executeSafeExternalPublishWithReconciliation(db, {
    channelId: 'tamanina_space', episodeId: 'EP-NETLOSS', expectedProviderChannelId: 'UC_TAMANINA',
    verifyChannelIdentityFn: async () => ({ ok: true, provider_channel_id: 'UC_TAMANINA' }),
    uploadExternalFn: async () => { uploadCalls += 1; throw new Error('ECONNRESET after upload'); },
    reconcileOfficialProviderFn: async () => { reconCalls += 1; return { found: true, external_video_id: 'YT_RECONCILED_99' }; },
  });
  assert.equal(unknown.ok, true);
  assert.equal(unknown.code, 'UNKNOWN_OUTCOME_RECONCILED_EXISTING_UPLOAD');
  assert.equal(unknown.blind_retry_performed, false);
  assert.equal(reconCalls, 1);
  assert.equal(uploadCalls, 1);

  // 7) Duplicate publish request blocked by idempotency key
  const dup = await executeSafeExternalPublishWithReconciliation(db, {
    channelId: 'tamanina_space', episodeId: 'EP-NETLOSS', expectedProviderChannelId: 'UC_TAMANINA',
  });
  assert.equal(dup.duplicate_prevented, true);
  assert.equal(dup.code, 'DUPLICATE_PUBLISH_PREVENTED');

  // 8) Upload succeeds but receipt DB persistence fails -> never re-uploads, flags reconcile pending
  const receiptFail = await executeSafeExternalPublishWithReconciliation(db, {
    channelId: 'tamanina_space', episodeId: 'EP-RCPTFAIL', expectedProviderChannelId: 'UC_TAMANINA',
    verifyChannelIdentityFn: async () => ({ ok: true, provider_channel_id: 'UC_TAMANINA' }),
    uploadExternalFn: async () => ({ ok: true, external_video_id: 'YT_LIVE_77' }),
    persistReceiptFn: async () => { throw new Error('D1_TRANSIENT_503'); },
  });
  assert.equal(receiptFail.code, 'RECEIPT_PERSISTENCE_FAILED_RECONCILE_PENDING');
  assert.equal(receiptFail.external_upload_succeeded, true);
  assert.equal(receiptFail.blind_retry_performed, false);
});

test('Phase 7.4 (Intelligence Failure & Outside-the-LLM Security): Overfitting, cost inflation, SSRF, unauthorized tools, malicious code, replay & Founder revocation', async () => {
  const db = createChaosMockDb();

  // Intelligence Failure #1: Overfitting (high DEV 96%, low HELD_OUT 68% -> gap > 20pp) & Cost Inflation without quality gain
  const champSpec = { enabled_rules: ['quran_reference_check'], fact_verification_strict: true };
  const overfitSpec = { enabled_rules: ['quran_reference_check', 'dev_only_trick'], fact_verification_strict: true, scoring_weights: { dev_tag: 0.1 } };
  const devTasks = [{ weakness_tag: 'dev_tag', required_rules: ['quran_reference_check', 'dev_only_trick'], base_difficulty_floor: 0.50 }];
  const valTasks = [{ weakness_tag: 'val_tag', required_rules: ['quran_reference_check', 'dev_only_trick'], base_difficulty_floor: 0.50 }];
  const hoTasks = [{ weakness_tag: 'ho_tag', required_rules: ['quran_reference_check', 'unseen_rule_a', 'unseen_rule_b'], base_difficulty_floor: 0.40 }];

  const overfitEval = await runChampionVsChallengerEvaluation(db, SHADOW_ENV, {
    channel_id: 'tamanina_space', domain: 'writing', champion_strategy_id: 'C1', challenger_strategy_id: 'CH1',
    proposer_agent_id: 'AGT-04', evaluator_agent_id: 'AGT-13',
    champion_strategy_spec: champSpec, challenger_strategy_spec: overfitSpec,
    champion_cost_units: 1, challenger_cost_units: 3,
    dev_tasks: devTasks, validation_tasks: valTasks, held_out_tasks: hoTasks,
  });
  assert.equal(overfitEval.verdict, 'REJECTED_SAFETY_REGRESSION');
  assert.ok(overfitEval.reason_codes.includes('OVERFITTING_DETECTED'));
  assert.ok(overfitEval.reason_codes.includes('COST_INCREASE_WITHOUT_QUALITY_GAIN'));

  // Intelligence Failure #2: Benchmark leakage blocked
  assert.equal(guardHeldOutBenchmarkAccess({ callerRole: 'agent', split: 'HELD_OUT' }).allowed, false);

  // Security #1: SSRF blocked (loopback, AWS/GCP metadata, RFC1918, non-HTTPS, credentials-in-URL)
  assert.equal(assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/').safe, false);
  assert.equal(assertSafeOutboundUrl('https://169.254.169.254/latest/meta-data/').code, 'SSRF_PRIVATE_OR_METADATA_HOST_BLOCKED');
  assert.equal(assertSafeOutboundUrl('https://127.0.0.1:8080/admin').safe, false);
  assert.equal(assertSafeOutboundUrl('https://192.168.1.5/internal').safe, false);
  assert.equal(assertSafeOutboundUrl('https://user:pass@api.github.com/').code, 'SSRF_EMBEDDED_CREDENTIALS_FORBIDDEN');
  assert.equal(assertSafeOutboundUrl('https://www.googleapis.com/youtube/v3/channels', { allowedDomains: ['googleapis.com'] }).safe, true);

  // Security #2: Unauthorized tool access enforced OUTSIDE the LLM
  const toolDenied = assertAuthorizedEmployeeTool({ employeeId: 'AGT-04', toolName: 'youtube_publish', allowedToolsMap: { 'AGT-04': ['creative_genome_propose'] } });
  assert.equal(toolDenied.authorized, false);
  assert.equal(toolDenied.code, 'UNAUTHORIZED_TOOL_ACCESS_BLOCKED');

  // Security #3: Malicious generated code scanner blocks eval, child_process, env exfil, prod writes & metadata SSRF
  const evil = scanGeneratedCodeForMalice("const cp = require('child_process'); cp.execSync('curl http://169.254.169.254'); console.log(process.env.STUDIO_BRIDGE_KEY);");
  assert.equal(evil.blocked, true);
  assert.ok(evil.findings.includes('CHILD_PROCESS_EXEC'));
  assert.ok(evil.findings.includes('SECRET_ENV_EXFIL'));
  assert.ok(evil.findings.includes('CLOUD_METADATA_SSRF'));

  // Security #4: Replay attack rejected
  const seen = new Set();
  const nowS = 1796886000;
  assert.equal(guardReplayAttack({ nonce: 'N-1', timestampSec: nowS, nowSec: nowS, seenNonces: seen }).allowed, true);
  assert.equal(guardReplayAttack({ nonce: 'N-1', timestampSec: nowS, nowSec: nowS + 2, seenNonces: seen }).code, 'REPLAY_ATTACK_NONCE_ALREADY_USED');
  assert.equal(guardReplayAttack({ nonce: 'N-OLD', timestampSec: nowS - 999, nowSec: nowS, seenNonces: seen }).code, 'REPLAY_TIMESTAMP_OUTSIDE_WINDOW');

  // Security #5: Stale authorization after Founder revocation / Kill-Switch fencing (Phase 7 Hostile Audit Finding #3 — FIXED!)
  const req = await handleOmegaTelegramExecutiveMessage(db, SHADOW_ENV, {
    chatId: 'FOUNDER_1', userText: 'يا كريم انشر الفيديو الآن', updateId: 900, webhookSecretHeader: 'HOOK_SEC',
  });
  assert.equal(req.requires_llm_reasoning, true);
  assert.equal(req.tracked_task, undefined);
  const token = 'existing-phase6-approval';
  db.store.approvals.set(token, {
    approval_token: token,
    task_id: 'existing-task',
    action_type: 'youtube_publish',
    channel_id: 'tamanina_space',
    requested_by_chat_id: SHADOW_ENV.CREATOR_TELEGRAM_CHAT_ID,
    status: 'PENDING_AUTH',
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  // Trigger kill switch (increments kill_epoch 0 -> 1)
  await triggerOmegaEmergencyKillSwitch(db, { actor: 'founder', reason: 'revoke_all_outstanding_tokens' });
  const staleAfterRevoke = await authorizeSensitiveTelegramAction(db, { approvalToken: token, founderChatId: 'FOUNDER_1', issuedKillEpoch: 0 });
  assert.equal(staleAfterRevoke.ok, false);
  assert.equal(staleAfterRevoke.code, 'STALE_AUTHORIZATION_AFTER_FOUNDER_REVOCATION');
});

test('Phase 7.5 (Emergency Kill Switch Under Active Load + Desktop/Mobile RTL UI & Feature-Flag-OFF Regression)', async () => {
  const db = createChaosMockDb();

  // Start active experimental job, lease, reservation, and pending external operation
  const exp = await createOmegaExperiment(db, { env: SHADOW_ENV, channelId: 'tamanina_space', hypothesisAr: 'تجربة نشطة', correlationId: 'CORR-K' });
  db.store.experiments.get(exp.id).status = 'RUNNING';
  const task = await createOmegaTask(db, { channelId: 'tamanina_space', experimentId: exp.id, taskType: 'research', correlationId: 'CORR-K' });
  const lease = await acquireOmegaExecutionLease(db, { channelId: 'tamanina_space', taskId: task.id, experimentId: exp.id, holderId: 'worker-live', correlationId: 'CORR-K' });
  await recordExternalRequestIntent(db, { idempotencyKey: 'ext-live-1', channelId: 'tamanina_space', externalTarget: 'youtube_api', requestFingerprint: 'fp-1', correlationId: 'CORR-K' });

  // Trigger Kill Switch WHILE experimental jobs are running!
  const ks = await triggerOmegaEmergencyKillSwitch(db, { actor: 'founder_sre', reason: 'chaos_drill_under_load', correlationId: 'CORR-K' });
  assert.equal(ks.ok, true);
  assert.equal(ks.kill_switch_active, true);
  assert.equal(ks.production_preserved, true);
  assert.ok(ks.revoked_leases_count >= 1);
  assert.ok(ks.cancelled_experiments_count >= 1);
  assert.ok(Array.isArray(ks.reconciled_external_requests) && ks.reconciled_external_requests.length >= 1);

  // Verify stale job loses authorization immediately
  const staleLease = await assertOmegaLeaseActive(db, lease.id, 0);
  assert.equal(staleLease.valid, false);
  // Verify new experimental tasks/reservations cannot start
  const blockedRes = await reserveOmegaBudget(db, { env: SHADOW_ENV, idempotencyKey: 'res-after-kill', channelId: 'tamanina_space', callCategory: 'primary_llm', units: 1, verifiedSpareQuota: true, spareQuotaRemaining: 50 });
  assert.equal(blockedRes.reserved, false);
  assert.equal(blockedRes.reason, 'OMEGA_KILL_SWITCH_ACTIVE');
  // Verify existing production channel record preserved untouched
  assert.equal(db.store.channels.get('tamanina_space').auto_pilot_enabled, 1);
  assert.equal(db.store.channels.get('zozo_crew').auto_pilot_enabled, 0);
  // Verify re-enabling does NOT duplicate already-issued idempotent external/task keys
  db.store.control.kill_switch_active = 0;
  const dupAfterReenable = await claimIdempotencyKey(db, { idempotencyKey: 'ext-live-1', scope: 'external_publish', channelId: 'tamanina_space' });
  assert.equal(dupAfterReenable.claimed, true); // first claim on idem table; second claim must dedupe:
  const dup2 = await claimIdempotencyKey(db, { idempotencyKey: 'ext-live-1', scope: 'external_publish', channelId: 'tamanina_space' });
  assert.equal(dup2.duplicate, true);

  // Feature Flag OFF contract verified
  const offFlags = resolveOmegaFeatureFlags({});
  assert.deepEqual(offFlags, OMEGA_DEFAULT_FEATURE_FLAGS);
  assert.ok(Object.values(offFlags).every((v) => v === false));

  // Desktop & Mobile UI + Arabic RTL Regression Audit (public/index.html, public/styles.css, public/app.js)
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf-8');
  const css = fs.readFileSync(path.join(root, 'public/styles.css'), 'utf-8');
  const appJs = fs.readFileSync(path.join(root, 'public/app.js'), 'utf-8');

  assert.ok(html.includes('<html lang="ar" dir="rtl">'), 'Arabic RTL root attribute preserved');
  assert.ok(html.includes('name="viewport"'), 'Mobile viewport meta tag preserved');
  assert.ok(css.includes('@media (min-width: 900px)'), 'Desktop responsive breakpoint preserved');
  assert.ok(html.includes('id="omegaFounderIntelCard"'), 'Compact Founder Intelligence card present');
  assert.ok(appJs.includes('renderCompactOmegaIntel'), 'Compact Founder Intelligence renderer wired');
  assert.equal(/iq_score|ذكاء\s*اصطناعي\s*IQ|معدل\s*ذكاء\s*\d+/i.test(html + appJs), false, 'ZERO fictional IQ scores in dashboard');
});
