/**
 * P2Media R003 Stage 4 — Scoped CAS/Lease Operation & Effect Intent Repository
 * ============================================================================
 * Storage adapter over additive `r003_operation_ledger` and `r003_effect_intents` (migration 0027).
 * Enforces composite `(tenant_id, business_id)` scoping, optimistic version CAS, monotonic
 * `fence_epoch`, durable effect intent before dispatch, and DB-outage-safe reconciliation (G09/G14).
 */

import {
  evaluateOperationTransition,
  evaluateReconciliationDecision,
  isValidEffectTransition,
} from './_r003-workflow-state.js';

function assertScope(tenantId, businessId) {
  const t = String(tenantId || '').trim();
  const b = String(businessId || '').trim();
  if (!t || !b) throw new Error('R003_SCOPED_REPO_REQUIRES_TENANT_AND_BUSINESS');
  return { t, b };
}

export async function createScopedOperation(db, {
  operationId,
  tenantId,
  businessId,
  operationKey,
  capability,
  policyVersion = '2026.12.27-r003-v1',
  maxAttempts = 3,
  deadlineAt = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const opId = String(operationId || `OP-${crypto.randomUUID().slice(0, 12).toUpperCase()}`);
  const opKey = String(operationKey || '').trim();
  if (!opKey) return { ok: false, code: 'OPERATION_KEY_REQUIRED' };

  try {
    const res = await db.prepare(`
      INSERT INTO r003_operation_ledger
        (operation_id, tenant_id, business_id, operation_key, capability, policy_version,
         state, version, lease_owner, fence_epoch, lease_expires_at,
         max_attempts, attempts_used, deadline_at, cause_chain_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 1, NULL, 0, NULL, ?, 0, ?, '[]', ?, ?)
    `).bind(
      opId, t, b, opKey, String(capability || 'generic'), String(policyVersion),
      Math.max(1, Number(maxAttempts) || 1), deadlineAt, nowIso, nowIso,
    ).run();
    return { ok: res?.success === true && Number(res?.meta?.changes) === 1, operation_id: opId, state: 'PENDING', version: 1, fence_epoch: 0 };
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
      return { ok: false, code: 'DUPLICATE_SCOPED_OPERATION_KEY' };
    }
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Atomically claims or reclaims an expired lease with monotonic fence_epoch & version CAS (G09).
 */
export async function claimScopedOperationLease(db, {
  tenantId,
  businessId,
  operationId,
  leaseOwner,
  ttlMs = 300_000,
  nowMs = Date.now(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const owner = String(leaseOwner || '').trim();
  if (!owner) return { ok: false, code: 'LEASE_OWNER_REQUIRED' };
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + Math.max(1000, Number(ttlMs) || 300_000)).toISOString();

  try {
    const row = await db.prepare(
      'SELECT * FROM r003_operation_ledger WHERE tenant_id = ? AND business_id = ? AND operation_id = ? LIMIT 1',
    ).bind(t, b, String(operationId)).first();
    if (!row) return { ok: false, code: 'OPERATION_NOT_FOUND_IN_SCOPE' };

    const expired = row.lease_expires_at ? Date.parse(row.lease_expires_at) <= nowMs : true;
    const canClaim = row.state === 'PENDING'
      || row.state === 'CHECKPOINTED'
      || ((row.state === 'LEASED' || row.state === 'RUNNING') && expired);
    if (!canClaim) {
      return { ok: false, code: 'LEASE_ALREADY_HELD', current_state: row.state, current_owner: row.lease_owner };
    }
    if (Number(row.attempts_used) >= Number(row.max_attempts)) {
      return { ok: false, code: 'ATTEMPT_BUDGET_EXHAUSTED', attempts_used: Number(row.attempts_used), max_attempts: Number(row.max_attempts) };
    }

    const nextVersion = Number(row.version) + 1;
    const nextFence = Number(row.fence_epoch) + 1;
    const nextAttempts = Number(row.attempts_used) + 1;

    const upd = await db.prepare(`
      UPDATE r003_operation_ledger
         SET state = 'LEASED',
             version = ?,
             lease_owner = ?,
             fence_epoch = ?,
             lease_expires_at = ?,
             attempts_used = ?,
             updated_at = ?
       WHERE tenant_id = ? AND business_id = ? AND operation_id = ?
         AND version = ? AND fence_epoch = ? AND state = ?
    `).bind(
      nextVersion, owner, nextFence, expiresIso, nextAttempts, nowIso,
      t, b, String(operationId), Number(row.version), Number(row.fence_epoch), row.state,
    ).run();

    if (!upd?.success || Number(upd?.meta?.changes) !== 1) {
      return { ok: false, code: 'CONCURRENT_CLAIM_LOST' };
    }
    return {
      ok: true,
      operation_id: String(operationId),
      state: 'LEASED',
      version: nextVersion,
      fence_epoch: nextFence,
      lease_owner: owner,
      lease_expires_at: expiresIso,
      attempts_used: nextAttempts,
    };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Transitions an operation strictly via scoped CAS (version + fence_epoch + lease_owner).
 * Stale workers after lease expiry or fencing fail cleanly with zero state mutation (G09).
 */
export async function transitionScopedOperation(db, {
  tenantId,
  businessId,
  operationId,
  nextState,
  expectedVersion,
  expectedFenceEpoch,
  leaseOwner,
  causeEvent = null,
  nowMs = Date.now(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const nowIso = new Date(nowMs).toISOString();

  try {
    const row = await db.prepare(
      'SELECT * FROM r003_operation_ledger WHERE tenant_id = ? AND business_id = ? AND operation_id = ? LIMIT 1',
    ).bind(t, b, String(operationId)).first();
    if (!row) return { ok: false, code: 'OPERATION_NOT_FOUND_IN_SCOPE' };

    const check = evaluateOperationTransition({
      currentState: row.state,
      nextState,
      currentVersion: row.version,
      expectedVersion,
      currentFenceEpoch: row.fence_epoch,
      expectedFenceEpoch,
      currentLeaseOwner: row.lease_owner,
      expectedLeaseOwner: leaseOwner,
      attemptsUsed: row.attempts_used,
      maxAttempts: row.max_attempts,
    });
    if (!check.ok) return check;

    let chain = [];
    try { chain = JSON.parse(row.cause_chain_json || '[]'); } catch { chain = []; }
    if (causeEvent) chain.push({ ...causeEvent, at: nowIso, fence_epoch: Number(row.fence_epoch) });

    const upd = await db.prepare(`
      UPDATE r003_operation_ledger
         SET state = ?,
             version = ?,
             cause_chain_json = ?,
             updated_at = ?
       WHERE tenant_id = ? AND business_id = ? AND operation_id = ?
         AND version = ? AND fence_epoch = ? AND lease_owner = ?
    `).bind(
      nextState, check.next_version, JSON.stringify(chain), nowIso,
      t, b, String(operationId), Number(expectedVersion), Number(expectedFenceEpoch), String(leaseOwner),
    ).run();

    if (!upd?.success || Number(upd?.meta?.changes) !== 1) {
      return { ok: false, code: 'FENCE_OR_VERSION_CONFLICT' };
    }
    return {
      ok: true,
      operation_id: String(operationId),
      prev_state: row.state,
      state: nextState,
      version: check.next_version,
      fence_epoch: Number(row.fence_epoch),
    };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Persists durable external effect intent BEFORE dispatch (scoped composite idempotency, G09).
 */
export async function recordScopedEffectIntent(db, {
  intentId,
  operationId,
  tenantId,
  businessId,
  effectType,
  targetRef,
  idempotencyKey,
  fenceEpoch,
  nowIso = new Date().toISOString(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  const id = String(intentId || `INT-${crypto.randomUUID().slice(0, 12).toUpperCase()}`);
  try {
    const res = await db.prepare(`
      INSERT INTO r003_effect_intents
        (intent_id, operation_id, tenant_id, business_id, effect_type, target_ref,
         idempotency_key, status, fence_epoch, external_receipt_id, receipt_verified, receipt_json,
         created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'INTENT_RECORDED', ?, NULL, 0, NULL, ?, ?)
    `).bind(
      id, String(operationId), t, b, String(effectType), String(targetRef),
      String(idempotencyKey), Number(fenceEpoch || 0), nowIso, nowIso,
    ).run();
    return { ok: res?.success === true && Number(res?.meta?.changes) === 1, intent_id: id, status: 'INTENT_RECORDED' };
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String(err?.message || ''))) {
      return { ok: false, code: 'DUPLICATE_EFFECT_INTENT' };
    }
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Transitions an effect intent (e.g. INTENT_RECORDED -> DISPATCHED_UNKNOWN -> VERIFIED_RECEIPT).
 * Late verified receipts can settle DISPATCHED_UNKNOWN without re-sending (G04, G09).
 */
export async function transitionScopedEffectIntent(db, {
  tenantId,
  businessId,
  intentId,
  nextStatus,
  expectedFenceEpoch = null,
  externalReceiptId = null,
  receiptVerified = false,
  receiptPayload = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  try {
    const row = await db.prepare(
      'SELECT * FROM r003_effect_intents WHERE tenant_id = ? AND business_id = ? AND intent_id = ? LIMIT 1',
    ).bind(t, b, String(intentId)).first();
    if (!row) return { ok: false, code: 'EFFECT_INTENT_NOT_FOUND' };
    if (!isValidEffectTransition(row.status, nextStatus)) {
      return { ok: false, code: 'INVALID_EFFECT_TRANSITION', from: row.status, to: nextStatus };
    }
    if (nextStatus === 'VERIFIED_RECEIPT' && (!externalReceiptId || receiptVerified !== true)) {
      return { ok: false, code: 'VERIFIED_RECEIPT_PROOF_REQUIRED' };
    }
    if (expectedFenceEpoch !== null && Number(row.fence_epoch) !== Number(expectedFenceEpoch)) {
      return { ok: false, code: 'EFFECT_FENCE_EPOCH_MISMATCH' };
    }

    const upd = await db.prepare(`
      UPDATE r003_effect_intents
         SET status = ?,
             external_receipt_id = COALESCE(?, external_receipt_id),
             receipt_verified = ?,
             receipt_json = COALESCE(?, receipt_json),
             updated_at = ?
       WHERE tenant_id = ? AND business_id = ? AND intent_id = ? AND status = ?
    `).bind(
      nextStatus,
      externalReceiptId,
      receiptVerified ? 1 : 0,
      receiptPayload ? JSON.stringify(receiptPayload) : null,
      nowIso,
      t, b, String(intentId), row.status,
    ).run();
    if (!upd?.success || Number(upd?.meta?.changes) !== 1) {
      return { ok: false, code: 'EFFECT_CAS_CONFLICT' };
    }
    return { ok: true, intent_id: String(intentId), prev_status: row.status, status: nextStatus, external_receipt_id: externalReceiptId };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Inspects external effect reconciliation proof strictly distinguishing NOT_FOUND vs DB_UNAVAILABLE (C24).
 */
export async function inspectScopedEffectProof(db, {
  tenantId,
  businessId,
  effectType,
  idempotencyKey,
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  try {
    const row = await db.prepare(`
      SELECT intent_id, status, fence_epoch, external_receipt_id, receipt_verified
        FROM r003_effect_intents
       WHERE tenant_id = ? AND business_id = ? AND effect_type = ? AND idempotency_key = ?
       LIMIT 1
    `).bind(t, b, String(effectType), String(idempotencyKey)).first();
    if (!row) {
      return { lookup_status: 'NOT_FOUND', effect: null };
    }
    return {
      lookup_status: 'FOUND',
      effect: {
        intent_id: row.intent_id,
        status: row.status,
        fence_epoch: Number(row.fence_epoch),
        external_receipt_id: row.external_receipt_id || null,
        receipt_verified: Number(row.receipt_verified) === 1,
      },
    };
  } catch (err) {
    return { lookup_status: 'DB_UNAVAILABLE', effect: null, detail: String(err?.message || err).slice(0, 120) };
  }
}

/**
 * Proof-based lease recovery: checks external effect evidence + DB health BEFORE reclaiming (C24, C25, G09).
 */
export async function recoverExpiredScopedOperation(db, {
  tenantId,
  businessId,
  operationId,
  effectType,
  effectIdempotencyKey,
  newLeaseOwner,
  ttlMs = 300_000,
  killSwitchActive = false,
  nowMs = Date.now(),
} = {}) {
  const { t, b } = assertScope(tenantId, businessId);
  let opRow;
  try {
    opRow = await db.prepare(
      'SELECT * FROM r003_operation_ledger WHERE tenant_id = ? AND business_id = ? AND operation_id = ? LIMIT 1',
    ).bind(t, b, String(operationId)).first();
  } catch (err) {
    return { ok: false, action: 'DEFER_DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 120) };
  }
  if (!opRow) return { ok: false, action: 'OPERATION_NOT_FOUND_IN_SCOPE' };

  const proof = await inspectScopedEffectProof(db, {
    tenantId: t,
    businessId: b,
    effectType,
    idempotencyKey: effectIdempotencyKey,
  });
  const leaseExpired = opRow.lease_expires_at ? Date.parse(opRow.lease_expires_at) <= nowMs : true;
  const decision = evaluateReconciliationDecision({
    lookupStatus: proof.lookup_status,
    effectStatus: proof.effect?.status || null,
    receiptVerified: proof.effect?.receipt_verified === true,
    leaseExpired,
    killSwitchActive,
    attemptsUsed: opRow.attempts_used,
    maxAttempts: opRow.max_attempts,
  });
  if (!decision.allow_reclaim) {
    return { ok: false, action: decision.action, proof };
  }
  const claimed = await claimScopedOperationLease(db, {
    tenantId: t,
    businessId: b,
    operationId,
    leaseOwner: newLeaseOwner,
    ttlMs,
    nowMs,
  });
  return { ...claimed, action: claimed.ok ? 'RECLAIMED_WITH_FENCE' : claimed.code, proof };
}
