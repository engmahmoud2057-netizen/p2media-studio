import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CREATOR_AGENTS_10,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
} from '../functions/_creator-core.js';
import {
  acquireOmegaExecutionLease,
  assertOmegaContractInvariants,
  assertOmegaLeaseActive,
  claimIdempotencyKey,
  completeIdempotencyKey,
  createCorrelationId,
  createOmegaExperiment,
  createOmegaTask,
  ensureOmegaTables,
  getOmegaBudgetSummary,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
  OMEGA_DEFAULT_FEATURE_FLAGS,
  publishOmegaEvent,
  reconcileOmegaBudget,
  recordExternalRequestIntent,
  recordOmegaEvidence,
  registerOmegaStrategy,
  releaseOmegaBudget,
  reserveOmegaBudget,
  resolveOmegaFeatureFlags,
  transitionOmegaExperiment,
  transitionOmegaTask,
  triggerOmegaEmergencyKillSwitch,
} from '../functions/_omega-foundation.js';
import { onRequest as omegaControlHandler } from '../functions/api/omega-control.js';

/**
 * Stateful relational mock D1 executing all OMEGA Phase 1 + production preservation SQL statements accurately.
 */
function createOmegaMockD1() {
  const state = {
    control: null,
    channels: [
      { id: 'zozo_crew', name: 'عائلة زوزو', auto_pilot_enabled: 0, subscribers: 19 },
      { id: 'tamanina_space', name: 'مساحة طمأنينة', auto_pilot_enabled: 1, subscribers: 41 },
      { id: 'p2tech_yt', name: 'P2TECH', auto_pilot_enabled: 0, subscribers: 4 },
      { id: 'active_ch_2', name: 'قناة تجريبية نشطة', auto_pilot_enabled: 1, subscribers: 120 },
      { id: 'active_ch_3', name: 'قناة ثالثة نشطة', auto_pilot_enabled: 1, subscribers: 80 },
    ],
    evidence: [],
    strategies: [],
    experiments: [],
    idempotency: new Map(),
    events: [],
    tasks: [],
    leases: [],
    reservations: [],
    reconciliation: [],
    audit: [],
    productionEpisodes: [
      { id: 'EP-PROD-BASELINE-1', channel_id: 'tamanina_space', publish_status: 'published_youtube_verified' },
    ],
  };

  function prepare(sql) {
    const q = String(sql || '').replace(/\s+/g, ' ').trim();
    return {
      _args: [],
      bind(...args) {
        this._args = args;
        return this;
      },
      async run() {
        const a = this._args;
        if (/^CREATE TABLE/i.test(q) || /^CREATE INDEX/i.test(q)) {
          return { success: true };
        }
        if (q.startsWith('INSERT OR IGNORE INTO omega_control_state')) {
          if (!state.control) {
            state.control = {
              id: 'global',
              omega_enabled: 0,
              kill_switch_active: 0,
              kill_epoch: 0,
              kill_reason: '',
              killed_by: '',
              killed_at: null,
              global_llm_daily_cap: a[0],
              per_channel_llm_daily_cap: a[1],
              updated_at: a[2],
            };
          }
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_control_state SET omega_enabled = 0, kill_switch_active = 1')) {
          state.control.omega_enabled = 0;
          state.control.kill_switch_active = 1;
          state.control.kill_epoch = a[0];
          state.control.kill_reason = a[1];
          state.control.killed_by = a[2];
          state.control.killed_at = a[3];
          state.control.updated_at = a[4];
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_audit_log')) {
          state.audit.push({ id: a[0], actor: a[1], action: a[2], channel_id: a[3], correlation_id: a[4], outcome: a[5], detail_json: a[6], created_at: a[7] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_idempotency_keys')) {
          if (state.idempotency.has(a[0])) throw new Error('UNIQUE constraint failed: omega_idempotency_keys.idempotency_key');
          state.idempotency.set(a[0], { idempotency_key: a[0], scope: a[1], channel_id: a[2], correlation_id: a[3], status: 'IN_PROGRESS', response_json: null, created_at: a[4], updated_at: a[5] });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_idempotency_keys')) {
          const row = state.idempotency.get(a[3]);
          if (row) {
            row.status = a[0];
            row.response_json = a[1];
            row.updated_at = a[2];
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_events')) {
          if (state.events.some((e) => e.idempotency_key === a[1])) throw new Error('UNIQUE constraint failed: omega_events.idempotency_key');
          state.events.push({ id: a[0], idempotency_key: a[1], correlation_id: a[2], channel_id: a[3], event_type: a[4], producer: a[5], payload_json: a[6], created_at: a[7] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_evidence_ledger')) {
          state.evidence.push({ id: a[0], channel_id: a[1], correlation_id: a[2], source_type: a[3], metric_name: a[4], metric_value: a[5], sample_size: a[6], provenance_json: a[7], evidence_hash: a[8], measured_at: a[9], created_at: a[10] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_strategy_registry')) {
          state.strategies.push({ id: a[0], channel_id: a[1], strategy_key: a[2], version: a[3], status: 'DRAFT', config_json: a[4], evidence_ids_json: a[5], rollback_parent_version: a[6], proposed_by_agent_id: a[7], approved_by_founder: 0, correlation_id: a[8], created_at: a[9], updated_at: a[10] });
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_experiments')) {
          state.experiments.push({ id: a[0], channel_id: a[1], strategy_id: a[2], hypothesis_ar: a[3], status: 'DRAFT', budget_cap_calls: a[4], calls_consumed: 0, checkpoint_json: '{}', correlation_id: a[5], kill_epoch: a[6], created_at: a[7], updated_at: a[8] });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_experiments SET status = ?, checkpoint_json = ?')) {
          const row = state.experiments.find((x) => x.id === a[3]);
          if (row) { row.status = a[0]; row.checkpoint_json = a[1]; row.updated_at = a[2]; }
          return { success: true };
        }
        if (q.startsWith("UPDATE omega_experiments SET status = 'CANCELLED_KILL_SWITCH'")) {
          for (const row of state.experiments) {
            if (['DRAFT', 'RUNNING', 'CHECKPOINTED'].includes(row.status)) {
              row.status = 'CANCELLED_KILL_SWITCH';
              row.updated_at = a[0];
            }
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_tasks')) {
          state.tasks.push({ id: a[0], experiment_id: a[1], channel_id: a[2], task_type: a[3], status: 'PENDING', depth: a[4], retry_count: 0, max_retries: a[5], correlation_id: a[6], lease_id: null, checkpoint_json: '{}', error_msg: '', created_at: a[7], updated_at: a[8] });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_tasks SET status = ?, retry_count = ?')) {
          const row = state.tasks.find((x) => x.id === a[6]);
          if (row) { row.status = a[0]; row.retry_count = a[1]; row.lease_id = a[2]; row.checkpoint_json = a[3]; row.error_msg = a[4]; row.updated_at = a[5]; }
          return { success: true };
        }
        if (q.startsWith("UPDATE omega_tasks SET status = 'CANCELLED_KILL_SWITCH'")) {
          for (const row of state.tasks) {
            if (['PENDING', 'LEASED', 'RUNNING', 'CHECKPOINTED'].includes(row.status)) {
              row.status = 'CANCELLED_KILL_SWITCH';
              row.error_msg = a[0];
              row.updated_at = a[1];
            }
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_execution_leases')) {
          state.leases.push({ id: a[0], task_id: a[1], experiment_id: a[2], channel_id: a[3], holder_id: a[4], kill_epoch: a[5], status: 'ACTIVE', correlation_id: a[6], acquired_at: a[7], expires_at: a[8], revoked_at: null });
          return { success: true };
        }
        if (q.startsWith("UPDATE omega_execution_leases SET status = 'REVOKED'")) {
          for (const l of state.leases) {
            if (l.status === 'ACTIVE') { l.status = 'REVOKED'; l.revoked_at = a[0]; }
          }
          return { success: true };
        }
        if (q.startsWith('INSERT INTO omega_resource_reservations')) {
          if (state.reservations.some((r) => r.idempotency_key === a[1])) throw new Error('UNIQUE constraint failed');
          state.reservations.push({ id: a[0], idempotency_key: a[1], day_key: a[2], channel_id: a[3], call_category: a[4], units_reserved: a[5], units_actual: null, gpu_seconds_reserved: 0, estimated_cost_usd: 0, status: 'RESERVED', correlation_id: a[6], lease_id: a[7], created_at: a[8], updated_at: a[9] });
          return { success: true, meta: { changes: 1 } };
        }
        if (q.startsWith("UPDATE omega_resource_reservations SET units_actual = ?, status = 'RECONCILED'")) {
          const row = state.reservations.find((r) => r.id === a[2]);
          if (row) { row.units_actual = a[0]; row.status = 'RECONCILED'; row.updated_at = a[1]; }
          return { success: true };
        }
        if (q.startsWith("UPDATE omega_resource_reservations SET units_actual = 0, status = 'RELEASED'")) {
          let changes = 0;
          if (q.includes('WHERE id = ?')) {
            const row = state.reservations.find((r) => r.id === a[1]);
            if (row?.status === 'RESERVED') { changes++; row.units_actual = 0; row.status = 'RELEASED'; row.updated_at = a[0]; }
          } else {
            for (const row of state.reservations) {
              if (row.status === 'RESERVED') { changes++; row.units_actual = 0; row.status = 'RELEASED'; row.updated_at = a[0]; }
            }
          }
          return { success: true, meta: { changes } };
        }
        if (q.startsWith('INSERT INTO omega_external_reconciliation')) {
          state.reconciliation.push({ id: a[0], idempotency_key: a[1], channel_id: a[2], lease_id: a[3], experiment_id: a[4], external_target: a[5], request_fingerprint: a[6], status: 'PENDING_OUTCOME', external_ref_id: null, reconciliation_note: '', correlation_id: a[7], created_at: a[8], updated_at: a[9] });
          return { success: true };
        }
        if (q.startsWith('UPDATE omega_external_reconciliation SET status = ?')) {
          const row = state.reconciliation.find((r) => r.id === a[4]);
          if (row) {
            row.status = a[0];
            if (a[1]) row.external_ref_id = a[1];
            row.reconciliation_note = a[2];
            row.updated_at = a[3];
          }
          return { success: true };
        }
        return { success: true };
      },
      async first() {
        const a = this._args;
        if (q.includes("FROM omega_control_state WHERE id = 'global'")) return state.control;
        if (q.includes('FROM omega_idempotency_keys WHERE idempotency_key = ?')) return state.idempotency.get(a[0]) || null;
        if (q.includes('FROM omega_events WHERE idempotency_key = ?')) return state.events.find((e) => e.idempotency_key === a[0]) || null;
        if (q.includes('MAX(version) AS max_v FROM omega_strategy_registry')) {
          const matches = state.strategies.filter((s) => s.channel_id === a[0] && s.strategy_key === a[1]);
          return { max_v: matches.length ? Math.max(...matches.map((m) => m.version)) : null };
        }
        if (q.includes('FROM omega_experiments WHERE id = ?')) return state.experiments.find((x) => x.id === a[0]) || null;
        if (q.includes('FROM omega_tasks WHERE id = ?')) return state.tasks.find((x) => x.id === a[0]) || null;
        if (q.includes('FROM omega_execution_leases WHERE id = ?')) return state.leases.find((x) => x.id === a[0]) || null;
        if (q.includes("COUNT(*) AS cnt FROM omega_execution_leases WHERE status = 'ACTIVE'")) {
          return { cnt: state.leases.filter((x) => x.status === 'ACTIVE').length };
        }
        if (q.includes('COUNT(*) AS cnt FROM omega_external_reconciliation')) {
          return { cnt: state.reconciliation.filter((x) => ['PENDING_OUTCOME', 'RECONCILIATION_REQUIRED'].includes(x.status)).length };
        }
        if (q.includes('FROM omega_resource_reservations WHERE idempotency_key = ?')) return state.reservations.find((r) => r.idempotency_key === a[0]) || null;
        if (q.includes('FROM omega_resource_reservations WHERE id = ?')) return state.reservations.find((r) => r.id === a[0]) || null;
        if (q.includes('FROM creator_channels WHERE id = ?')) return state.channels.find((c) => c.id === a[0]) || null;
        if (q.includes('AS channel_used') && q.includes("call_category NOT LIKE 'operations:%'")) {
          const rows = state.reservations.filter(r => r.day_key === a[1] && !r.call_category.startsWith('operations:') && ['RESERVED', 'RECONCILED'].includes(r.status));
          const used = rows => rows.reduce((sum,r) => sum + Number(r.units_actual ?? r.units_reserved), 0);
          return { channel_used: used(rows.filter(r => r.channel_id === a[0])), global_used: used(rows) };
        }
        if (q.includes('FROM omega_resource_reservations WHERE day_key = ? AND channel_id = ?')) {
          const used = state.reservations
            .filter((r) => r.day_key === a[0] && r.channel_id === a[1] && ['RESERVED', 'RECONCILED'].includes(r.status))
            .reduce((acc, r) => acc + Number(r.units_actual ?? r.units_reserved), 0);
          return { used };
        }
        if (q.includes('FROM omega_resource_reservations WHERE day_key = ? AND status IN')) {
          const used = state.reservations
            .filter((r) => r.day_key === a[0] && ['RESERVED', 'RECONCILED'].includes(r.status))
            .reduce((acc, r) => acc + Number(r.units_actual ?? r.units_reserved), 0);
          return { used };
        }
        if (q.includes('FROM omega_external_reconciliation WHERE idempotency_key = ?')) {
          return state.reconciliation.find((r) => r.idempotency_key === a[0]) || null;
        }
        return null;
      },
      async all() {
        const a = this._args;
        if (q.includes("FROM omega_execution_leases WHERE status = 'ACTIVE'")) {
          return { results: state.leases.filter((l) => l.status === 'ACTIVE') };
        }
        if (q.includes('FROM omega_experiments WHERE status IN')) {
          return { results: state.experiments.filter((x) => ['DRAFT', 'RUNNING', 'CHECKPOINTED'].includes(x.status)) };
        }
        if (q.includes('FROM omega_tasks WHERE status IN')) {
          return { results: state.tasks.filter((x) => ['PENDING', 'LEASED', 'RUNNING', 'CHECKPOINTED'].includes(x.status)) };
        }
        if (q.includes("FROM omega_resource_reservations WHERE status = 'RESERVED'")) {
          return { results: state.reservations.filter((r) => r.status === 'RESERVED') };
        }
        if (q.includes("FROM omega_external_reconciliation WHERE status = 'PENDING_OUTCOME'")) {
          return { results: state.reconciliation.filter((r) => r.status === 'PENDING_OUTCOME') };
        }
        if (q.includes('GROUP BY call_category')) {
          const grouped = new Map();
          for (const r of state.reservations) {
            if (r.day_key === a[0] && ['RESERVED', 'RECONCILED'].includes(r.status)) {
              grouped.set(r.call_category, (grouped.get(r.call_category) || 0) + Number(r.units_actual ?? r.units_reserved));
            }
          }
          return { results: [...grouped.entries()].map(([call_category, used]) => ({ call_category, used })) };
        }
        return { results: [] };
      },
    };
  }

  return { prepare, _state: state };
}

test('OMEGA Gate #1: Contract invariants enforce 15 employees, $0 spend, no GPU research, no code edit & all flags OFF by default', () => {
  // Verify OMEGA_CONTRACT.md exists and encodes permanent contract
  const contractMd = fs.readFileSync(path.resolve(process.cwd(), 'OMEGA_CONTRACT.md'), 'utf8');
  assert.match(contractMd, /OMEGA-INV-01/);
  assert.match(contractMd, /OMEGA-INV-11/);

  // Baseline contract check passes with actual 15 employees & Zozo DNA untouched
  const verdict = assertOmegaContractInvariants({ agents: CREATOR_AGENTS_10, env: {} });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.employees_verified, 15);
  assert.equal(ZOZO_CANONICAL_CHARACTER_BIBLE.characters.length, 4);

  // Disabled OMEGA by default: every flag strictly false, even if sub-flags are true while master OMEGA_ENABLED is false!
  assert.deepEqual(resolveOmegaFeatureFlags({}), OMEGA_DEFAULT_FEATURE_FLAGS);
  for (const flag of Object.keys(OMEGA_DEFAULT_FEATURE_FLAGS)) {
    assert.equal(isOmegaFeatureEnabled({}, flag), false);
    assert.equal(isOmegaFeatureEnabled({ [`P2MEDIA_FF_${flag}`]: 'true' }, flag), flag === 'OMEGA_ENABLED');
  }
  assert.equal(isOmegaFeatureEnabled({ P2MEDIA_FF_OMEGA_ENABLED: 'true' }, 'UNKNOWN_FLAG'), false);

  // Contract violations MUST throw programmatically
  assert.throws(() => assertOmegaContractInvariants({ requestedSpendUsd: 0.01 }), /OMEGA-INV-03/);
  assert.throws(() => assertOmegaContractInvariants({ requestBillingActivation: true }), /OMEGA-INV-03/);
  assert.throws(() => assertOmegaContractInvariants({ requestAutonomousCodeEdit: true }), /OMEGA-INV-07/);
  assert.throws(() => assertOmegaContractInvariants({ requestResearchGpuSec: 1 }), /OMEGA_GPU_FORBIDDEN_FOR_RESEARCH/);
  assert.throws(() => assertOmegaContractInvariants({ agents: CREATOR_AGENTS_10.slice(0, 14) }), /OMEGA-INV-01/);
});

test('OMEGA Gate #2: Disabled OMEGA blocks experimental creation and leaves baseline production untouched', async () => {
  const db = createOmegaMockD1();
  await ensureOmegaTables(db);
  await assert.rejects(
    () => createOmegaExperiment(db, { channelId: 'tamanina_space', hypothesisAr: 'تجربة بدون تفعيل', env: {} }),
    /OMEGA_DISABLED/,
  );
  // Production baseline rows untouched
  assert.equal(db._state.productionEpisodes.length, 1);
  assert.equal(db._state.channels.find((c) => c.id === 'zozo_crew').auto_pilot_enabled, 0);
  assert.equal(db._state.channels.find((c) => c.id === 'tamanina_space').auto_pilot_enabled, 1);
});

test('OMEGA Gate #3: Atomic resource reservations follow verified pool under concurrency instead of former 5/10 ceilings & count all call categories', async () => {
  const db = createOmegaMockD1();
  await ensureOmegaTables(db);
  const dayKey = '2026-12-10';

  // Fire 12 concurrent reservations for tamanina_space across ALL 5 call categories (primary_llm, retry, evaluator, tool_mediated, optimizer)
  const categories = ['primary_llm', 'retry', 'evaluator', 'tool_mediated', 'optimizer', 'primary_llm', 'retry', 'evaluator', 'tool_mediated', 'optimizer', 'retry', 'evaluator'];
  const ch1Results = await Promise.all(
    categories.map((cat, i) => reserveOmegaBudget(db, {
      idempotencyKey: `tam-call-${i}`,
      channelId: 'tamanina_space',
      callCategory: cat,
      workloadLane: 'operations',
      units: 1,
      verifiedSpareQuota: true,
      spareQuotaRemaining: 50,
      dayKey,
    })),
  );
  const ch1Ok = ch1Results.filter((r) => r.reserved);
  const ch1Blocked = ch1Results.filter((r) => !r.reserved);
  assert.equal(ch1Ok.length, 12);
  assert.equal(ch1Blocked.length, 0);

  // Replaying an existing idempotency key does NOT double-charge
  const replay = await reserveOmegaBudget(db, {
    idempotencyKey: 'tam-call-0',
    channelId: 'tamanina_space',
    callCategory: 'primary_llm',
    workloadLane: 'operations',
    units: 1,
    verifiedSpareQuota: true,
    spareQuotaRemaining: 50,
    dayKey,
  });
  assert.equal(replay.idempotent_replay, true);

  // Other channels share the same verified pool, not a configured global cap.
  const ch2Results = await Promise.all(
    [0, 1, 2, 3, 4].map((i) => reserveOmegaBudget(db, {
      idempotencyKey: `ch2-call-${i}`,
      channelId: 'active_ch_2',
      callCategory: 'optimizer',
      workloadLane: 'operations',
      units: 1,
      verifiedSpareQuota: true,
      spareQuotaRemaining: 50,
      dayKey,
    })),
  );
  assert.equal(ch2Results.filter((r) => r.reserved).length, 5);

  const ch3Attempt = await reserveOmegaBudget(db, {
    idempotencyKey:'ch3-call-0',channelId:'active_ch_3',callCategory:'primary_llm',workloadLane:'operations',
    verifiedSpareQuota:true,spareQuotaRemaining:32,dayKey,
  });
  assert.equal(ch3Attempt.reserved,false);
  assert.equal(ch3Attempt.reason,'OMEGA_VERIFIED_POOL_EXHAUSTED');
  const unsignedProduction = await reserveOmegaBudget(db, {
    idempotencyKey:'prod-unsigned',channelId:'active_ch_3',runtimeEnv:'production',
    verifiedSpareQuota:true,spareQuotaRemaining:1000,dayKey,
  });
  assert.equal(unsignedProduction.reason,'OMEGA_PROVIDER_BUDGET_EVIDENCE_REQUIRED');

  // Verify hard safety rejections: unverified spare quota, GPU for research, $0 spend, paused channel (zozo_crew)
  const unverified = await reserveOmegaBudget(db, { idempotencyKey: 'u1', channelId: 'active_ch_3', verifiedSpareQuota: false, spareQuotaRemaining: 0, dayKey: '2026-12-11' });
  assert.equal(unverified.reason, 'OMEGA_SPARE_QUOTA_UNVERIFIED');

  const gpuAttempt = await reserveOmegaBudget(db, { idempotencyKey: 'g1', channelId: 'active_ch_3', gpuSeconds: 10, verifiedSpareQuota: true, spareQuotaRemaining: 50, dayKey: '2026-12-11' });
  assert.equal(gpuAttempt.reason, 'OMEGA_GPU_FORBIDDEN_FOR_RESEARCH');

  const paidAttempt = await reserveOmegaBudget(db, { idempotencyKey: 'p1', channelId: 'active_ch_3', estimatedCostUsd: 0.5, verifiedSpareQuota: true, spareQuotaRemaining: 50, dayKey: '2026-12-11' });
  assert.equal(paidAttempt.reason, 'OMEGA_ZERO_SPEND_VIOLATION');

  // A malformed or negative estimate isn't trusted evidence of zero cost.
  for (const [i, value] of [-0.01, NaN, Infinity, null, false, '', '0', 'unknown'].entries()) {
    const admission = {
      channelId: 'active_ch_3', verifiedSpareQuota: true, spareQuotaRemaining: 50, dayKey,
    };
    const cost = await reserveOmegaBudget(db, { ...admission, idempotencyKey: `invalid-cost-${i}`, estimatedCostUsd: value });
    const gpu = await reserveOmegaBudget(db, { ...admission, idempotencyKey: `invalid-gpu-${i}`, gpuSeconds: value });
    assert.equal(cost.reason, 'OMEGA_ZERO_SPEND_VIOLATION');
    assert.equal(gpu.reason, 'OMEGA_GPU_FORBIDDEN_FOR_RESEARCH');
  }

  const pausedAttempt = await reserveOmegaBudget(db, { idempotencyKey: 'z1', channelId: 'zozo_crew', verifiedSpareQuota: true, spareQuotaRemaining: 50, dayKey: '2026-12-11' });
  assert.equal(pausedAttempt.reason, 'OMEGA_PAUSED_CHANNEL_BLOCKED');

  // Reconcile & release check
  const rec = await reconcileOmegaBudget(db, { reservationId: ch1Ok[0].reservation_id, actualUnits: 1 });
  assert.equal(rec.ok, true);
  const rel = await releaseOmegaBudget(db, { reservationId: ch1Ok[1].reservation_id });
  assert.equal(rel.ok, true);
  const summary = await getOmegaBudgetSummary(db, { channelId: 'tamanina_space', dayKey });
  assert.equal(summary.channel_used, 11);
  assert.equal(summary.global_used, 16);
  assert.equal(summary.additional_spend_usd, 0);
  assert.equal(summary.research_gpu_seconds, 0);
});

test('OMEGA Gate #4: Repeated events & idempotency keys are strictly deduplicated + Evidence, Strategy & Bounded Task FSM work', async () => {
  const db = createOmegaMockD1();
  const corr = createCorrelationId();

  // Concurrent identical event publications -> strictly 1 inserted, 4 deduplicated!
  const evs = await Promise.all(
    [0, 1, 2, 3, 4].map(() => publishOmegaEvent(db, {
      idempotencyKey: 'evt-yt-sync-2026-12-10-tamanina',
      channelId: 'tamanina_space',
      eventType: 'ANALYTICS_SNAPSHOT_CAPTURED',
      producer: 'AGT-03',
      payload: { subs: 41, avp: 51.1 },
      correlationId: corr,
    })),
  );
  assert.equal(evs.filter((e) => e.inserted).length, 1);
  assert.equal(evs.filter((e) => e.deduplicated).length, 4);
  assert.equal(db._state.events.length, 1);

  // Idempotency key claim + complete
  const c1 = await claimIdempotencyKey(db, { idempotencyKey: 'op-key-1', scope: 'strategy_eval', channelId: 'tamanina_space', correlationId: corr });
  const c2 = await claimIdempotencyKey(db, { idempotencyKey: 'op-key-1', scope: 'strategy_eval', channelId: 'tamanina_space', correlationId: corr });
  assert.equal(c1.claimed, true);
  assert.equal(c2.claimed, false);
  assert.equal(c2.duplicate, true);
  await completeIdempotencyKey(db, { idempotencyKey: 'op-key-1', status: 'COMPLETED', response: { ok: true } });

  // Evidence Ledger rejects missing provenance (zero fabrication) and records valid evidence
  await assert.rejects(() => recordOmegaEvidence(db, { channelId: 'tamanina_space', sourceType: 'yt', metricName: 'ctr' }), /OMEGA_EVIDENCE_INVALID/);
  const evd = await recordOmegaEvidence(db, {
    channelId: 'tamanina_space',
    sourceType: 'youtube_analytics_v2',
    metricName: 'avg_pct_viewed',
    metricValue: 51.1,
    sampleSize: 19,
    provenance: { endpoint: 'youtubeAnalytics.reports.query', window_days: 28 },
    correlationId: corr,
  });
  assert.ok(evd.evidence_hash.length === 32);

  // Versioned Strategy Registry increments monotonically with rollback parent
  const s1 = await registerOmegaStrategy(db, { channelId: 'tamanina_space', strategyKey: 'hook_cadence', config: { style: 'editorial_luxury' }, evidenceIds: [evd.id], correlationId: corr });
  const s2 = await registerOmegaStrategy(db, { channelId: 'tamanina_space', strategyKey: 'hook_cadence', config: { style: 'kinetic_spotlight' }, evidenceIds: [evd.id], correlationId: corr });
  assert.equal(s1.version, 1);
  assert.equal(s1.rollback_parent_version, null);
  assert.equal(s2.version, 2);
  assert.equal(s2.rollback_parent_version, 1);

  // Bounded Task State Machine: forbids excessive recursion depth & excessive retries
  await assert.rejects(() => createOmegaTask(db, { channelId: 'tamanina_space', taskType: 'recursive_eval', depth: OMEGA_CONTRACT_POLICY.max_task_depth + 1 }), /OMEGA_RECURSION_BOUND_EXCEEDED/);
  const tsk = await createOmegaTask(db, { channelId: 'tamanina_space', taskType: 'research_scan', depth: 1, maxRetries: 1, correlationId: corr });
  await transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'LEASED' });
  await transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'FAILED', errorMsg: 'transient_503' });
  await transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'PENDING' }); // retry 1/1 allowed
  await transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'LEASED' });
  await transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'FAILED', errorMsg: 'transient_503_again' });
  await assert.rejects(() => transitionOmegaTask(db, { taskId: tsk.id, nextStatus: 'PENDING' }), /OMEGA_RETRY_BOUND_EXCEEDED/);
});

test('OMEGA Gate #5: Authenticated Emergency Kill Switch works under concurrency, revokes leases, blocks stale external actions & preserves production', async () => {
  const db = createOmegaMockD1();
  await ensureOmegaTables(db);
  const envEnabledForTest = {
    DB: db,
    STUDIO_BRIDGE_KEY: 'omega-test-secret',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
  };

  // Unauthenticated caller MUST get 401 fail-closed!
  const unauthRes = await omegaControlHandler({
    request: new Request('https://p2media-studio.pages.dev/api/omega-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'emergency_kill_switch' }),
    }),
    env: envEnabledForTest,
  });
  assert.equal(unauthRes.status, 401);

  // Live activation attempt in Phase 1 MUST be denied (403)!
  const actRes = await omegaControlHandler({
    request: new Request('https://p2media-studio.pages.dev/api/omega-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer omega-test-secret' },
      body: JSON.stringify({ action: 'enable_omega' }),
    }),
    env: envEnabledForTest,
  });
  assert.equal(actRes.status, 403);

  // Seed active experiment, active task, active lease, open reservation, and an already-issued external request
  const exp = await createOmegaExperiment(db, { channelId: 'tamanina_space', hypothesisAr: 'اختبار هوك سريع', env: envEnabledForTest });
  await transitionOmegaExperiment(db, { experimentId: exp.id, nextStatus: 'RUNNING', checkpoint: { step: 2 } });
  const tsk = await createOmegaTask(db, { experimentId: exp.id, channelId: 'tamanina_space', taskType: 'eval_hook' });
  const lease = await acquireOmegaExecutionLease(db, { taskId: tsk.id, experimentId: exp.id, channelId: 'tamanina_space', holderId: 'worker-A' });
  assert.equal(lease.acquired, true);
  assert.equal(lease.kill_epoch, 0);

  const resv = await reserveOmegaBudget(db, {
    idempotencyKey: 'inflight-res-1',
    channelId: 'tamanina_space',
    callCategory: 'evaluator',
    verifiedSpareQuota: true,
    spareQuotaRemaining: 40,
    leaseId: lease.lease_id,
    expectedEpoch: lease.kill_epoch,
  });
  assert.equal(resv.reserved, true);

  const extIntent = await recordExternalRequestIntent(db, {
    idempotencyKey: 'ext-req-1',
    channelId: 'tamanina_space',
    leaseId: lease.lease_id,
    expectedEpoch: lease.kill_epoch,
    experimentId: exp.id,
    externalTarget: 'gemini_research_eval',
    requestFingerprint: 'sha256:abc',
  });
  assert.equal(extIntent.allowed, true);

  // Trigger Emergency Kill Switch concurrently alongside stale worker attempts!
  const [killResult, staleNewLease, staleBudget, staleExternal] = await Promise.all([
    triggerOmegaEmergencyKillSwitch(db, {
      actor: 'founder_mahmoud',
      reason: 'Concurrency safety drill',
      reconcileExternalFn: async (ext) => ({ status: 'RECONCILED_CANCELLED', external_ref_id: ext.id, note: 'Verified safe stop' }),
    }),
    acquireOmegaExecutionLease(db, { channelId: 'tamanina_space', holderId: 'stale-worker-B' }),
    reserveOmegaBudget(db, {
      idempotencyKey: 'stale-budget-after-kill',
      channelId: 'tamanina_space',
      callCategory: 'primary_llm',
      verifiedSpareQuota: true,
      spareQuotaRemaining: 40,
      leaseId: lease.lease_id,
      expectedEpoch: lease.kill_epoch,
    }),
    recordExternalRequestIntent(db, {
      idempotencyKey: 'stale-ext-after-kill',
      channelId: 'tamanina_space',
      leaseId: lease.lease_id,
      expectedEpoch: lease.kill_epoch,
      externalTarget: 'youtube_comment_test',
      requestFingerprint: 'sha256:stale',
    }),
  ]);

  assert.equal(killResult.ok, true);
  assert.equal(killResult.kill_switch_active, true);
  assert.equal(killResult.kill_epoch, 1);
  assert.equal(killResult.revoked_leases_count, 1);
  assert.equal(killResult.cancelled_experiments_count, 1);
  assert.equal(killResult.cancelled_tasks_count, 1);
  assert.equal(killResult.released_reservations_count, 1);
  assert.equal(killResult.reconciled_external_requests.length, 1);
  assert.equal(killResult.reconciled_external_requests[0].status, 'RECONCILED_CANCELLED');
  assert.equal(killResult.production_preserved, true);

  // Every stale/concurrent worker attempt MUST be blocked!
  assert.equal(staleNewLease.acquired, false);
  assert.equal(staleBudget.reserved, false);
  assert.equal(staleExternal.allowed, false);

  // Original lease is permanently invalidated by both status & fencing epoch!
  const leaseCheck = await assertOmegaLeaseActive(db, lease.lease_id, lease.kill_epoch);
  assert.equal(leaseCheck.valid, false);
  assert.equal(leaseCheck.current_epoch, 1);

  // Verify feature flags are overridden to FALSE even when env had true!
  const ctrl = await getOmegaControlState(db);
  assert.equal(isOmegaFeatureEnabled(envEnabledForTest, 'OMEGA_ENABLED', { killSwitchActive: ctrl.kill_switch_active }), false);

  // Verify production data remained 100% intact!
  assert.equal(db._state.productionEpisodes.length, 1);
  assert.equal(db._state.productionEpisodes[0].id, 'EP-PROD-BASELINE-1');
  assert.equal(db._state.audit.length >= 1, true);
});
