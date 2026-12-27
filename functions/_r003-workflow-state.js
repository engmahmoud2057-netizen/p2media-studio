/**
 * P2Media R003 Stage 4 — Canonical Workflow & Effect State Machine (Pure Domain)
 * ==============================================================================
 * Separates Operation/Task lifecycle from External Effect Intent lifecycle.
 * Enforces explicit transition tables, optimistic CAS version + lease fencing epochs,
 * and proof-based reconciliation that NEVER mistakes a DB outage for record absence.
 *
 * Pure zero-I/O domain module (DIP compliant: zero D1, HTTP, SDK, or UI adapter imports).
 * Covers R003 §4.2, C24, C25, C26, C27, and Gate G09.
 */

export const R003_STATE_MACHINE_VERSION = '2026.12.27-r003-stage4-v1';

export const R003_OPERATION_STATES = Object.freeze([
  'PENDING',
  'LEASED',
  'RUNNING',
  'CHECKPOINTED',
  'OUTCOME_UNVERIFIED',
  'FAILED',
  'COMPLETED',
  'CANCELLED',
]);

export const R003_OPERATION_TRANSITIONS = Object.freeze({
  PENDING: Object.freeze(['LEASED', 'RUNNING', 'CANCELLED']),
  LEASED: Object.freeze(['RUNNING', 'CHECKPOINTED', 'OUTCOME_UNVERIFIED', 'FAILED', 'CANCELLED']),
  RUNNING: Object.freeze(['CHECKPOINTED', 'OUTCOME_UNVERIFIED', 'COMPLETED', 'FAILED', 'CANCELLED']),
  CHECKPOINTED: Object.freeze(['LEASED', 'PENDING', 'CANCELLED']),
  OUTCOME_UNVERIFIED: Object.freeze(['COMPLETED', 'FAILED', 'PENDING', 'CANCELLED']),
  FAILED: Object.freeze(['PENDING', 'CANCELLED']),
  COMPLETED: Object.freeze([]),
  CANCELLED: Object.freeze([]),
});

export const R003_EFFECT_STATES = Object.freeze([
  'INTENT_RECORDED',
  'DISPATCHED_UNKNOWN',
  'VERIFIED_RECEIPT',
  'FAILED_BEFORE_DISPATCH',
  'CANCELLED',
]);

export const R003_EFFECT_TRANSITIONS = Object.freeze({
  INTENT_RECORDED: Object.freeze(['DISPATCHED_UNKNOWN', 'VERIFIED_RECEIPT', 'FAILED_BEFORE_DISPATCH', 'CANCELLED']),
  DISPATCHED_UNKNOWN: Object.freeze(['VERIFIED_RECEIPT', 'FAILED_BEFORE_DISPATCH', 'CANCELLED']),
  VERIFIED_RECEIPT: Object.freeze([]),
  FAILED_BEFORE_DISPATCH: Object.freeze([]),
  CANCELLED: Object.freeze([]),
});

export function isValidOperationTransition(fromState, toState) {
  const allowed = R003_OPERATION_TRANSITIONS[String(fromState || '')];
  return Array.isArray(allowed) && allowed.includes(String(toState || ''));
}

export function isValidEffectTransition(fromState, toState) {
  const allowed = R003_EFFECT_TRANSITIONS[String(fromState || '')];
  return Array.isArray(allowed) && allowed.includes(String(toState || ''));
}

/**
 * Evaluates a state transition against FSM rules, optimistic version CAS, lease fence epoch,
 * and bounded attempt budget.
 */
export function evaluateOperationTransition({
  currentState,
  nextState,
  currentVersion = 1,
  expectedVersion = null,
  currentFenceEpoch = 0,
  expectedFenceEpoch = null,
  currentLeaseOwner = null,
  expectedLeaseOwner = null,
  attemptsUsed = 0,
  maxAttempts = 1,
} = {}) {
  if (!isValidOperationTransition(currentState, nextState)) {
    return {
      ok: false,
      code: 'INVALID_OPERATION_TRANSITION',
      detail: `${currentState} -> ${nextState}`,
    };
  }
  if (expectedVersion !== null && Number(currentVersion) !== Number(expectedVersion)) {
    return { ok: false, code: 'VERSION_CAS_CONFLICT', expected: expectedVersion, actual: currentVersion };
  }
  if (expectedFenceEpoch !== null && Number(currentFenceEpoch) !== Number(expectedFenceEpoch)) {
    return { ok: false, code: 'FENCE_EPOCH_MISMATCH', expected: expectedFenceEpoch, actual: currentFenceEpoch };
  }
  if (expectedLeaseOwner !== null && String(currentLeaseOwner || '') !== String(expectedLeaseOwner || '')) {
    return { ok: false, code: 'LEASE_OWNER_MISMATCH', expected: expectedLeaseOwner, actual: currentLeaseOwner };
  }
  const retrying = (currentState === 'FAILED' || currentState === 'OUTCOME_UNVERIFIED') && nextState === 'PENDING';
  if (retrying && Number(attemptsUsed) >= Number(maxAttempts)) {
    return {
      ok: false,
      code: 'ATTEMPT_BUDGET_EXHAUSTED',
      attempts_used: Number(attemptsUsed),
      max_attempts: Number(maxAttempts),
    };
  }
  return {
    ok: true,
    code: 'OK',
    next_state: nextState,
    next_version: Number(currentVersion) + 1,
    next_fence_epoch: nextState === 'LEASED' ? Number(currentFenceEpoch) + 1 : Number(currentFenceEpoch),
    next_attempts_used: nextState === 'LEASED' ? Number(attemptsUsed) + 1 : Number(attemptsUsed),
  };
}

/**
 * Proof-based reconciliation decision (C24, C25, G09):
 * Strictly distinguishes DB_UNAVAILABLE, NOT_FOUND, CONFIRMED_NOT_EXECUTED, DISPATCHED_UNKNOWN,
 * and VERIFIED_RECEIPT so neither a DB outage nor an ambiguous external dispatch causes duplicate replay.
 */
export function evaluateReconciliationDecision({
  lookupStatus = 'DB_UNAVAILABLE',
  effectStatus = null,
  receiptVerified = false,
  leaseExpired = false,
  killSwitchActive = false,
  attemptsUsed = 0,
  maxAttempts = 1,
} = {}) {
  if (killSwitchActive === true) {
    return { action: 'STOP_KILL_SWITCH', allow_reclaim: false, allow_replay: false };
  }
  if (lookupStatus === 'DB_UNAVAILABLE') {
    return { action: 'DEFER_DB_UNAVAILABLE', allow_reclaim: false, allow_replay: false };
  }
  if (effectStatus === 'VERIFIED_RECEIPT' || receiptVerified === true) {
    return { action: 'ALREADY_SETTLED_VERIFIED', allow_reclaim: false, allow_replay: false };
  }
  if (effectStatus === 'DISPATCHED_UNKNOWN') {
    return { action: 'BLOCK_REPLAY_RECONCILE_FIRST', allow_reclaim: false, allow_replay: false };
  }
  if (!leaseExpired) {
    return { action: 'LEASE_STILL_ACTIVE', allow_reclaim: false, allow_replay: false };
  }
  if (Number(attemptsUsed) >= Number(maxAttempts)) {
    return { action: 'ESCALATE_ATTEMPT_BUDGET_EXHAUSTED', allow_reclaim: false, allow_replay: false };
  }
  if (lookupStatus === 'NOT_FOUND' || effectStatus === 'INTENT_RECORDED' || effectStatus === 'FAILED_BEFORE_DISPATCH') {
    return { action: 'SAFE_TO_RECLAIM_WITH_FENCE', allow_reclaim: true, allow_replay: true };
  }
  return { action: 'BLOCK_UNKNOWN_STATE', allow_reclaim: false, allow_replay: false };
}
