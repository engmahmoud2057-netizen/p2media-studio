import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_SHARED_SANDBASE_CATEGORY, ensureOmegaTables, getOmegaBudgetSummary, reconcileOmegaBudget, releaseOmegaBudget, reserveOmegaBudget } from '../functions/_omega-foundation.js';

function setup() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
    INSERT INTO creator_channels VALUES ('a', 1), ('b', 1), ('zozo', 0);`);
  function wrap() {
    return { prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    } };
  }
  return { sql, db: wrap(), otherWorker: wrap() };
}

async function signer() {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const trust = { exclusivePool: true, publicKeyJwk: await crypto.subtle.exportKey('jwk', keys.publicKey), issuer: 'fixture-only', provider: 'specific-provider',
    accountScope: 'dedicated-pool-fixture', model: 'verified-free-model', operationsReserveCalls: 3 };
  const dayKey = new Date().toISOString().slice(0, 10);
  const sign = async (extra = {}) => {
    const now = Date.now();
    const payload = JSON.stringify({ version: 1, issuer: trust.issuer, provider: trust.provider, account_scope: trust.accountScope, model: trust.model,
      utc_day: dayKey, free_only: true, exclusive_pool: true, remaining_calls: 12, issued_at: new Date(now - 1000).toISOString(),
      expires_at: new Date(Math.min(now + 60000, Date.parse(dayKey + 'T00:00:00Z') + 86400000)).toISOString(), ...extra });
    const bytes = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, new TextEncoder().encode(payload));
    return { payload, signature: Buffer.from(bytes).toString('base64url') };
  };
  return { trust, dayKey, sign };
}

test('cross-channel/provider-model pool protects operations from optional and keeps same-day legacy rows', async () => {
  const { sql, db, otherWorker } = setup();
  const { trust, dayKey, sign } = await signer();
  const opts = { providerBudgetTrust: trust, providerBudgetSnapshot: await sign(), dayKey };
  await ensureOmegaTables(db);
  await ensureOmegaTables(otherWorker);
  const legacy = await reserveOmegaBudget(db, { idempotencyKey: 'legacy', channelId: 'a', workloadLane: 'operations',
    units: 3, verifiedSpareQuota: true, spareQuotaRemaining: 40 });
  assert.equal(legacy.reserved, true);

  const accepted = await reserveOmegaBudget(db, { ...opts, channelId: 'a', idempotencyKey: 'opt', units: 6 });
  assert.equal(accepted.reserved, true); // 6 > former channel maximum 5, but optional leaves 3.
  assert.equal((await reserveOmegaBudget(db, { ...opts, channelId: 'b', idempotencyKey: 'opt-b', units: 1 })).reserved, false);
  const newModel = 'another-free-model';
  const alternate = { ...opts, providerBudgetTrust: { ...trust, model: newModel }, providerBudgetSnapshot: await sign({ model: newModel }) };
  const candidates = await Promise.all([db, otherWorker].map((worker, index) => reserveOmegaBudget(worker, {
    ...alternate, channelId: index ? 'a' : 'b', workloadLane: 'operations', idempotencyKey: 'ops-' + index, units: 3,
  })));
  assert.equal(candidates.filter(x => x.reserved).length, 1);
  const winner = candidates.find(x => x.reserved);
  assert.equal((await getOmegaBudgetSummary(db)).global_used, 12);
  const replay = await reserveOmegaBudget(db, { ...opts, channelId: 'a', idempotencyKey: 'opt', units: 6 });
  assert.equal(replay.idempotent_replay, true);
  assert.equal((await reserveOmegaBudget(db, { ...alternate, channelId: 'a', idempotencyKey: 'opt', units: 6 })).reserved, false);
  const refreshed = { ...alternate, providerBudgetSnapshot: await sign({ model: newModel }) };
  assert.equal((await reserveOmegaBudget(db, { ...refreshed, channelId: 'a', workloadLane: 'operations', idempotencyKey: 'refresh', units: 1 })).reserved, false);

  const over = await reconcileOmegaBudget(db, { reservationId: winner.reservation_id, actualUnits: 4 });
  assert.deepEqual([over.ok, over.units_actual, over.overage], [false, 4, true]);
  assert.equal((await reconcileOmegaBudget(db, { reservationId: winner.reservation_id, actualUnits: 2 })).ok, false);
  assert.equal((await releaseOmegaBudget(db, { reservationId: winner.reservation_id })).ok, false);
  assert.equal((await getOmegaBudgetSummary(db)).global_used, 13);
  assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM omega_resource_reservations').get().count, 3);
});

test('missing, spoofed, expired, out-of-scope or paid provider evidence never falls back to legacy', async () => {
  const { db } = setup();
  const { trust, sign } = await signer();
  const valid = await sign();
  const spoofed = { ...valid, payload: valid.payload.replace('"remaining_calls":12', '"remaining_calls":1000') };
  const invalid = [null, spoofed, await sign({ free_only: false }), await sign({ account_scope: 'unapproved' }), await sign({ model: 'paid' }),
    await sign({ utc_day: '2000-01-01' }), await sign({ expires_at: new Date(Date.now() - 100).toISOString() })];
  for (let i = 0; i < invalid.length; i++) {
    const result = await reserveOmegaBudget(db, {
      channelId: 'a', idempotencyKey: 'bad-' + i, providerBudgetTrust: trust,
      providerBudgetSnapshot: invalid[i], verifiedSpareQuota: true, spareQuotaRemaining: 99,
    });
    assert.equal(result.reason, 'OMEGA_PROVIDER_BUDGET_SNAPSHOT_UNVERIFIED');
  }
  const opts = { providerBudgetTrust: trust, providerBudgetSnapshot: valid };
  assert.equal((await reserveOmegaBudget(db, { ...opts, providerBudgetTrust: { ...trust, exclusivePool: false }, channelId: 'a', idempotencyKey: 'shared' })).reason, 'OMEGA_PROVIDER_BUDGET_SNAPSHOT_UNVERIFIED');
  assert.equal((await reserveOmegaBudget(db, { ...opts, channelId: 'zozo', idempotencyKey: 'zozo' })).reason, 'OMEGA_PAUSED_CHANNEL_BLOCKED');
  assert.equal((await reserveOmegaBudget(db, { ...opts, channelId: 'a', idempotencyKey: 'pay', estimatedCostUsd: 0.001 })).reason, 'OMEGA_ZERO_SPEND_VIOLATION');
});


test('legacy admission no longer bills separately admitted SandBase work to another provider', async () => {
  const { sql, db } = setup();
  await ensureOmegaTables(db);
  const today = new Date().toISOString().slice(0, 10);
  sql.prepare(`INSERT INTO omega_resource_reservations
    (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, created_at, updated_at)
    VALUES ('separate', 'separate', ?, 'a', ?, 11, 11, 0, 0, 'RECONCILED', 'test', datetime('now'), datetime('now'))`)
    .run(today, OMEGA_SHARED_SANDBASE_CATEGORY);
  const options = { channelId: 'a', workloadLane: 'operations', verifiedSpareQuota: true, spareQuotaRemaining: 40, dayKey: today };
  assert.equal((await reserveOmegaBudget(db, { ...options, idempotencyKey: 'legacy-a', units: 5 })).reserved, true);
  assert.equal((await reserveOmegaBudget(db, { ...options, idempotencyKey: 'legacy-b', units: 1 })).reason,
    'OMEGA_CHANNEL_DAILY_CEILING_EXCEEDED');
  assert.equal((await getOmegaBudgetSummary(db)).global_used, 16); // Total evidence is unchanged.
});
