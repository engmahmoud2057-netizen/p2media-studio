import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { checkpointReasoningTask, ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';

test('an unconfirmed checkpoint write does not create a request ID or a checkpoint event', async () => {
  const sql = new DatabaseSync(':memory:');
  let rejectWrite = false;
  const DB = { prepare(text) {
    const bound = (...args) => ({
      async first() { return sql.prepare(text).get(...args) || null; },
      async all() { return { results: sql.prepare(text).all(...args) }; },
      async run() {
        if (rejectWrite && /INSERT OR IGNORE INTO omega_reasoning_checkpoints/.test(text)) return { success: false };
        return { success: true, meta: sql.prepare(text).run(...args) };
      }
    });
    return { ...bound(), bind: bound };
  } };
  try {
    await ensureDualIntelligenceTables(DB);
    rejectWrite = true;
    const result = await checkpointReasoningTask(DB, { prompt: 'Synthetic analysis', channelId: 'tamanina_space' });
    assert.equal(result.persisted, false);
    assert.equal(result.checkpoint_id, null);
    assert.equal(result.status, 'CHECKPOINT_PERSISTENCE_UNVERIFIED');
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_reasoning_checkpoints').get().n, 0);
    rejectWrite = false;
    const [first, second] = await Promise.all([1, 2].map(() =>
      checkpointReasoningTask(DB, { prompt: 'Synthetic analysis', channelId: 'tamanina_space' })));
    assert.equal(first.persisted, true);
    assert.equal(first.checkpoint_id, second.checkpoint_id);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_reasoning_checkpoints').get().n, 1);
  } finally { sql.close(); }
});
