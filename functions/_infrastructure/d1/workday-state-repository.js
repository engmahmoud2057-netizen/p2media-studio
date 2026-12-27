/**
 * P2Media Clean Architecture — Scoped Workday State Repository (Infrastructure / D1)
 * ==================================================================================
 * Enforces `WorkdayStateMachine` + composite `(channel_id, idempotency_key)` SQL CAS
 * on `founder_live_workday` rows inside `omega_idempotency_keys`.
 */

import { assertValidWorkdayTransition, isKnownWorkdayState } from '../../_domain/workday/workday-state-machine.js';

export async function transitionWorkdayRecordStatus(db, {
  channelId,
  idempotencyKey,
  nextStatus,
  expectedStatus = null,
  expectedResponseJson = null,
  nextResponseJson = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const ch = String(channelId || '').trim();
  const key = String(idempotencyKey || '').trim();
  const target = String(nextStatus || '').trim();
  if (!ch || !key) return { ok: false, code: 'WORKDAY_SCOPE_REQUIRED' };
  if (!isKnownWorkdayState(target)) return { ok: false, code: 'UNKNOWN_WORKDAY_TARGET_STATE', to: target };
  if (!db || typeof db.prepare !== 'function') return { ok: false, code: 'DB_UNAVAILABLE' };

  try {
    const row = await db.prepare(
      `SELECT idempotency_key, channel_id, status, response_json
         FROM omega_idempotency_keys
        WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ?
        LIMIT 1`
    ).bind(ch, key).first();
    if (!row) return { ok: false, code: 'WORKDAY_NOT_FOUND_IN_SCOPE' };

    const current = String(row.status || '').trim();
    if (expectedStatus !== null && current !== String(expectedStatus).trim()) {
      return { ok: false, code: 'WORKDAY_STATE_CAS_CONFLICT', expected: String(expectedStatus), actual: current };
    }
    const check = assertValidWorkdayTransition(current, target);
    if (!check.ok) return check;

    const payloadJson = nextResponseJson !== null
      ? (typeof nextResponseJson === 'string' ? nextResponseJson : JSON.stringify(nextResponseJson))
      : row.response_json;

    const sql = expectedResponseJson !== null
      ? `UPDATE omega_idempotency_keys
            SET status = ?, response_json = ?, updated_at = ?
          WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ? AND status = ? AND response_json = ?`
      : `UPDATE omega_idempotency_keys
            SET status = ?, response_json = ?, updated_at = ?
          WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ? AND status = ?`;
    const args = expectedResponseJson !== null
      ? [target, payloadJson, nowIso, ch, key, current, expectedResponseJson]
      : [target, payloadJson, nowIso, ch, key, current];

    const res = await db.prepare(sql).bind(...args).run();
    if (!res?.success || Number(res?.meta?.changes) !== 1) {
      return { ok: false, code: 'WORKDAY_STATE_CAS_CONFLICT', from: current, to: target };
    }
    return { ok: true, idempotency_key: key, channel_id: ch, prev_status: current, status: target };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 140) };
  }
}
