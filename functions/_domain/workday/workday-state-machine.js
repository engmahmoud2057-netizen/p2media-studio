/**
 * P2Media Clean Architecture — Canonical Workday Lifecycle State Machine (Pure Domain)
 * ====================================================================================
 * Pure zero-I/O domain module (ZERO DB, ZERO HTTP, ZERO external adapters).
 * Governs legal transitions of `founder_live_workday` state in `omega_idempotency_keys`.
 */

export const WORKDAY_STATES = Object.freeze([
  'INITIATED',
  'COUNCIL_READY',
  'JOB_ASSIGNED',
  'WAITING_FOR_STUDIO',
  'HELD_BY_EXECUTIVE',
  'PARTIAL',
  'COMPLETED',
  'FAILED',
]);

const WORKDAY_STATE_SET = new Set(WORKDAY_STATES);

export const WORKDAY_ALLOWED_TRANSITIONS = Object.freeze({
  INITIATED: Object.freeze(['COUNCIL_READY', 'FAILED']),
  COUNCIL_READY: Object.freeze(['JOB_ASSIGNED', 'HELD_BY_EXECUTIVE', 'COMPLETED', 'FAILED']),
  JOB_ASSIGNED: Object.freeze(['JOB_ASSIGNED', 'WAITING_FOR_STUDIO', 'HELD_BY_EXECUTIVE', 'PARTIAL', 'COMPLETED', 'FAILED']),
  WAITING_FOR_STUDIO: Object.freeze(['PARTIAL', 'COMPLETED', 'HELD_BY_EXECUTIVE', 'FAILED']),
  HELD_BY_EXECUTIVE: Object.freeze(['JOB_ASSIGNED', 'WAITING_FOR_STUDIO', 'COMPLETED', 'FAILED']),
  PARTIAL: Object.freeze(['JOB_ASSIGNED', 'WAITING_FOR_STUDIO', 'COMPLETED', 'FAILED']),
  COMPLETED: Object.freeze([]),
  FAILED: Object.freeze(['JOB_ASSIGNED', 'PARTIAL']),
});

export function isKnownWorkdayState(state) {
  return WORKDAY_STATE_SET.has(String(state || '').trim());
}

export function isValidWorkdayTransition(fromState, toState) {
  const from = String(fromState || '').trim();
  const to = String(toState || '').trim();
  if (!WORKDAY_STATE_SET.has(from) || !WORKDAY_STATE_SET.has(to)) return false;
  return (WORKDAY_ALLOWED_TRANSITIONS[from] || []).includes(to);
}

export function assertValidWorkdayTransition(fromState, toState) {
  if (!isValidWorkdayTransition(fromState, toState)) {
    return {
      ok: false,
      code: 'INVALID_WORKDAY_STATE_TRANSITION',
      from: String(fromState || ''),
      to: String(toState || ''),
    };
  }
  return { ok: true, from: String(fromState), to: String(toState) };
}
