import assert from 'node:assert/strict';
import test from 'node:test';
import { reapStaleLocks } from '../forge/data_tools/provider_quota_guard.mjs';

test('Only expired work is released', () => {
  const nowMs = Date.now();
  const locks = [1,90].map((minutes,i) => ({ idempotency_key: String(i), scope:'workday',
    status:'IN_PROGRESS', updated_at:new Date(nowMs-minutes*60000).toISOString() }));
  const result = reapStaleLocks(locks, { nowMs, ttlMinutes:45 });
  assert.equal(result.abandoned_count,1);
  assert.equal(result.active_locks[0].idempotency_key,'0');
  assert.equal(result.abandoned_locks[0].idempotency_key,'1');
});
