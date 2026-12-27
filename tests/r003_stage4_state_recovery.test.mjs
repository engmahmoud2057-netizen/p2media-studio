/**
 * P2Media R003 Stage 4 — Canonical State Machine, Scoped CAS/Lease Repository & Recovery Suite
 * ============================================================================================
 * Covers R003 §4.2, C24, C25, C26, C27, and Release Gates G09 & G14:
 *   - Concurrent lease claim race (only 1 winner)
 *   - Wrong tenant with same operation/effect key isolated cleanly
 *   - Lease loss + stale owner fencing (old worker cannot commit after fencing)
 *   - Replay after DISPATCHED_UNKNOWN blocked until proof; late receipt settles without re-send
 *   - DB outage during reconciliation returns DEFER_DB_UNAVAILABLE (never treated as NOT_FOUND)
 *   - Legacy OMEGA_TASK_TRANSITIONS supports OUTCOME_UNVERIFIED + PENDING->RUNNING with CAS fence
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  OMEGA_TASK_TRANSITIONS,
  createOmegaTask,
  ensureOmegaTables,
  transitionOmegaTask,
} from '../functions/_omega-foundation.js';
import {
  R003_EFFECT_TRANSITIONS,
  R003_OPERATION_TRANSITIONS,
  evaluateOperationTransition,
  evaluateReconciliationDecision,
} from '../functions/_r003-workflow-state.js';
import {
  claimScopedOperationLease,
  createScopedOperation,
  inspectScopedEffectProof,
  recordScopedEffectIntent,
  recoverExpiredScopedOperation,
  transitionScopedEffectIntent,
  transitionScopedOperation,
} from '../functions/_r003-operation-repo.js';
import {
  REPO_ROOT,
  createDeterministicClock,
  createIsolatedD1,
} from './helpers/r003_isolated_harness.mjs';

test('Stage 4 / G09: Concurrent lease claim, cross-tenant key isolation, stale fence rejection, DISPATCHED_UNKNOWN replay block, and late receipt settlement', async () => {
  const clock = createDeterministicClock('2026-12-27T14:00:00.000Z');
  const d1 = createIsolatedD1({
    migrations: ['0027_r003_execution_ledger_foundation.sql'],
  });
  try {
    // 1) Cross-tenant isolation with identical operationKey & effect idempotencyKey
    const opTam = await createScopedOperation(d1.db, {
      operationId: 'OP-TAM-1',
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationKey: 'daily-publish:2026-12-27:primary',
      capability: 'publish_episode',
      maxAttempts: 2,
      nowIso: clock.nowIso(),
    });
    const opZozo = await createScopedOperation(d1.db, {
      operationId: 'OP-ZOZO-1',
      tenantId: 'p2media',
      businessId: 'zozo_crew',
      operationKey: 'daily-publish:2026-12-27:primary',
      capability: 'publish_episode',
      maxAttempts: 2,
      nowIso: clock.nowIso(),
    });
    assert.equal(opTam.ok, true);
    assert.equal(opZozo.ok, true);

    // Duplicate within same (tenant, business, operationKey) blocked
    const dupTam = await createScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationKey: 'daily-publish:2026-12-27:primary',
      capability: 'publish_episode',
      nowIso: clock.nowIso(),
    });
    assert.equal(dupTam.ok, false);
    assert.equal(dupTam.code, 'DUPLICATE_SCOPED_OPERATION_KEY');

    // 2) Concurrent claim race: Worker A vs Worker B on OP-TAM-1 -> strictly 1 winner
    const [claimA, claimB] = await Promise.all([
      claimScopedOperationLease(d1.db, {
        tenantId: 'p2media',
        businessId: 'tamanina_space',
        operationId: 'OP-TAM-1',
        leaseOwner: 'worker-A',
        ttlMs: 60_000,
        nowMs: clock.nowMs(),
      }),
      claimScopedOperationLease(d1.db, {
        tenantId: 'p2media',
        businessId: 'tamanina_space',
        operationId: 'OP-TAM-1',
        leaseOwner: 'worker-B',
        ttlMs: 60_000,
        nowMs: clock.nowMs(),
      }),
    ]);
    const winners = [claimA, claimB].filter((c) => c.ok);
    const losers = [claimA, claimB].filter((c) => !c.ok);
    assert.equal(winners.length, 1, 'Exactly one concurrent worker may win the lease');
    assert.equal(losers.length, 1);
    const w1 = winners[0];
    assert.equal(w1.fence_epoch, 1);

    // 3) Winner transitions LEASED -> RUNNING and records durable effect intent BEFORE dispatch
    const running = await transitionScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-TAM-1',
      nextState: 'RUNNING',
      expectedVersion: w1.version,
      expectedFenceEpoch: w1.fence_epoch,
      leaseOwner: w1.lease_owner,
      nowMs: clock.nowMs(),
    });
    assert.equal(running.ok, true);

    const intent = await recordScopedEffectIntent(d1.db, {
      intentId: 'INT-PUB-1',
      operationId: 'OP-TAM-1',
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      effectType: 'youtube_publish',
      targetRef: 'EP-100',
      idempotencyKey: 'pub:EP-100',
      fenceEpoch: w1.fence_epoch,
      nowIso: clock.nowIso(),
    });
    assert.equal(intent.ok, true);

    // 4) Simulate external dispatch timeout -> intent enters DISPATCHED_UNKNOWN
    const unknown = await transitionScopedEffectIntent(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      intentId: 'INT-PUB-1',
      nextStatus: 'DISPATCHED_UNKNOWN',
      expectedFenceEpoch: w1.fence_epoch,
      nowIso: clock.nowIso(),
    });
    assert.equal(unknown.ok, true);

    // 5) Lease expires -> Recovery checks proof -> BLOCKS replay because effect is DISPATCHED_UNKNOWN!
    clock.advanceMinutes(5);
    const blockedRecovery = await recoverExpiredScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-TAM-1',
      effectType: 'youtube_publish',
      effectIdempotencyKey: 'pub:EP-100',
      newLeaseOwner: 'worker-C',
      nowMs: clock.nowMs(),
    });
    assert.equal(blockedRecovery.ok, false);
    assert.equal(blockedRecovery.action, 'BLOCK_REPLAY_RECONCILE_FIRST');

    // 6) Late external receipt arrives -> settles DISPATCHED_UNKNOWN -> VERIFIED_RECEIPT without replay!
    const settled = await transitionScopedEffectIntent(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      intentId: 'INT-PUB-1',
      nextStatus: 'VERIFIED_RECEIPT',
      externalReceiptId: 'YT_VIDEO_ABC123',
      receiptVerified: true,
      receiptPayload: { video_id: 'YT_VIDEO_ABC123' },
      nowIso: clock.nowIso(),
    });
    assert.equal(settled.ok, true);
    assert.equal(settled.external_receipt_id, 'YT_VIDEO_ABC123');

    // Subsequent recovery sees ALREADY_SETTLED_VERIFIED -> zero duplicate send!
    const settledRecovery = await recoverExpiredScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-TAM-1',
      effectType: 'youtube_publish',
      effectIdempotencyKey: 'pub:EP-100',
      newLeaseOwner: 'worker-C',
      nowMs: clock.nowMs(),
    });
    assert.equal(settledRecovery.ok, false);
    assert.equal(settledRecovery.action, 'ALREADY_SETTLED_VERIFIED');
  } finally {
    d1.close();
  }
});

test('Stage 4 / C24 + C25 + G09: DB outage NEVER treated as record absence; pre-dispatch expired lease reclaims safely and fences stale worker', async () => {
  const clock = createDeterministicClock('2026-12-27T14:30:00.000Z');
  const d1 = createIsolatedD1({
    migrations: ['0027_r003_execution_ledger_foundation.sql'],
  });
  try {
    await createScopedOperation(d1.db, {
      operationId: 'OP-PRE-1',
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationKey: 'render:EP-200',
      capability: 'render',
      maxAttempts: 2,
      nowIso: clock.nowIso(),
    });
    const claimA = await claimScopedOperationLease(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-PRE-1',
      leaseOwner: 'worker-A',
      ttlMs: 30_000,
      nowMs: clock.nowMs(),
    });
    assert.equal(claimA.ok, true);

    clock.advanceMinutes(2);

    // 1) Inject DB outage on r003_effect_intents lookup -> MUST return DEFER_DB_UNAVAILABLE (not NOT_FOUND!)
    d1.addFaultHook({
      match: /FROM\s+r003_effect_intents/i,
      error: new Error('SQLITE_BUSY_OUTAGE'),
      once: true,
    });
    const duringOutage = await recoverExpiredScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-PRE-1',
      effectType: 'render',
      effectIdempotencyKey: 'render:EP-200',
      newLeaseOwner: 'worker-B',
      nowMs: clock.nowMs(),
    });
    assert.equal(duringOutage.ok, false);
    assert.equal(duringOutage.action, 'DEFER_DB_UNAVAILABLE');

    // 2) Once DB recovers and genuinely proves NOT_FOUND -> Worker B reclaims with incremented fence_epoch=2!
    const reclaimed = await recoverExpiredScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-PRE-1',
      effectType: 'render',
      effectIdempotencyKey: 'render:EP-200',
      newLeaseOwner: 'worker-B',
      nowMs: clock.nowMs(),
    });
    assert.equal(reclaimed.ok, true);
    assert.equal(reclaimed.action, 'RECLAIMED_WITH_FENCE');
    assert.equal(reclaimed.fence_epoch, 2);

    // 3) Stale Worker A attempts to commit using old fence_epoch=1 -> FENCED!
    const staleCommit = await transitionScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-PRE-1',
      nextState: 'RUNNING',
      expectedVersion: claimA.version,
      expectedFenceEpoch: claimA.fence_epoch,
      leaseOwner: 'worker-A',
      nowMs: clock.nowMs(),
    });
    assert.equal(staleCommit.ok, false);
    assert.equal(staleCommit.code, 'VERSION_CAS_CONFLICT');

    // 4) Exhausted attempt budget prevents further reclaim
    clock.advanceMinutes(10);
    const exhausted = await recoverExpiredScopedOperation(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      operationId: 'OP-PRE-1',
      effectType: 'render',
      effectIdempotencyKey: 'render:EP-200',
      newLeaseOwner: 'worker-C',
      nowMs: clock.nowMs(),
    });
    assert.equal(exhausted.ok, false);
    assert.equal(exhausted.action, 'ESCALATE_ATTEMPT_BUDGET_EXHAUSTED');

    // Direct proof inspection check
    const proof = await inspectScopedEffectProof(d1.db, {
      tenantId: 'p2media',
      businessId: 'tamanina_space',
      effectType: 'render',
      idempotencyKey: 'render:EP-200',
    });
    assert.equal(proof.lookup_status, 'NOT_FOUND');
  } finally {
    d1.close();
  }
});

test('Stage 4 / C26 + DIP: OMEGA_TASK_TRANSITIONS supports OUTCOME_UNVERIFIED & PENDING->RUNNING with CAS fence; pure workflow-state has zero imports', async () => {
  // DIP check on pure state machine
  const stateSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/_r003-workflow-state.js'), 'utf8');
  assert.equal(/^\s*import\s+/m.test(stateSrc), false, '_r003-workflow-state.js must be zero-import pure domain');
  assert.ok(R003_OPERATION_TRANSITIONS.PENDING.includes('RUNNING'));
  assert.ok(R003_OPERATION_TRANSITIONS.RUNNING.includes('OUTCOME_UNVERIFIED'));
  assert.ok(R003_EFFECT_TRANSITIONS.DISPATCHED_UNKNOWN.includes('VERIFIED_RECEIPT'));

  // Pure decision checks
  assert.equal(evaluateReconciliationDecision({ lookupStatus: 'DB_UNAVAILABLE', leaseExpired: true }).action, 'DEFER_DB_UNAVAILABLE');
  assert.equal(evaluateReconciliationDecision({ lookupStatus: 'FOUND', effectStatus: 'DISPATCHED_UNKNOWN', leaseExpired: true }).action, 'BLOCK_REPLAY_RECONCILE_FIRST');
  assert.equal(evaluateOperationTransition({ currentState: 'COMPLETED', nextState: 'RUNNING' }).code, 'INVALID_OPERATION_TRANSITION');

  // Legacy omega_tasks transitionOmegaTask supports PENDING->RUNNING->OUTCOME_UNVERIFIED with channel scope
  const d1 = createIsolatedD1({ migrations: ['0010_omega_phase1_foundation.sql'] });
  try {
    await ensureOmegaTables(d1.db);
    assert.ok(OMEGA_TASK_TRANSITIONS.PENDING.includes('RUNNING'));
    assert.ok(OMEGA_TASK_TRANSITIONS.RUNNING.includes('OUTCOME_UNVERIFIED'));

    const t = await createOmegaTask(d1.db, { channelId: 'tamanina_space', taskType: 'stage4_test' });
    const r1 = await transitionOmegaTask(d1.db, { taskId: t.id, channelId: 'tamanina_space', nextStatus: 'RUNNING' });
    assert.equal(r1.status, 'RUNNING');
    const r2 = await transitionOmegaTask(d1.db, { taskId: t.id, channelId: 'tamanina_space', nextStatus: 'OUTCOME_UNVERIFIED', errorMsg: 'ACK_TIMEOUT' });
    assert.equal(r2.status, 'OUTCOME_UNVERIFIED');

    // Wrong channel denied
    await assert.rejects(
      () => transitionOmegaTask(d1.db, { taskId: t.id, channelId: 'zozo_crew', nextStatus: 'FAILED' }),
      /OMEGA_TASK_NOT_FOUND/,
    );
  } finally {
    d1.close();
  }
});
