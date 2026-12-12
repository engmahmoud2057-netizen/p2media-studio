import { DatabaseSync } from 'node:sqlite';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { retireExpiredPrivateReplies } from '../functions/_omega-private-reply-lifecycle.js';

test('expired discussion and interrupted worker retire without replaying a recent or unrelated task', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(`CREATE TABLE omega_reasoning_checkpoints (
      id TEXT, status TEXT, capability TEXT, channel_id TEXT, payload_json TEXT, updated_at TEXT, last_error TEXT
    )`);
    const insert = sql.prepare('INSERT INTO omega_reasoning_checkpoints VALUES(?,?,?,?,?,?,NULL)');
    const now = Date.now();
    const old = new Date(now - 200000).toISOString();
    const recent = new Date(now).toISOString();
    for (const [id, state, channel, expires, timestamp] of [
      ['waiting', 'TG_WAITING', 'a', now - 1, recent],
      ['interrupted', 'TG_RUNNING', 'a', now - 1, old],
      ['inflight', 'TG_RUNNING', 'a', now - 1, recent],
      ['future', 'TG_WAITING', 'a', now + 5000, old],
      ['other', 'TG_WAITING', 'b', now - 1, old],
      ['sent', 'SENT_VERIFIED', 'a', now - 1, old],
    ]) insert.run(id, state, 'private_telegram', channel, JSON.stringify({ expires }), timestamp);
    const db = { prepare: query => ({
      bind: (...args) => ({ run: async () => ({ success: true, meta: sql.prepare(query).run(...args) }) }),
    }) };
    assert.equal(await retireExpiredPrivateReplies(db, 'a', now), 2);
    assert.equal(await retireExpiredPrivateReplies(db, 'a', now), 0);
    const statuses = sql.prepare('SELECT id,status FROM omega_reasoning_checkpoints').all();
    assert.deepEqual(Object.fromEntries(statuses.map(r => [r.id, r.status])), {
      waiting: 'TG_EXPIRED', interrupted: 'TG_OUTCOME_UNVERIFIED', inflight: 'TG_RUNNING',
      future: 'TG_WAITING', other: 'TG_WAITING', sent: 'SENT_VERIFIED',
    });
  } finally { sql.close(); }
});
