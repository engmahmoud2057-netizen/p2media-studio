import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/health.js';

test('health reads only counts and reports the SHA supplied by the hosting platform', async () => {
  const seen = [];
  const DB = {
    prepare(sql) {
      assert.match(sql, /^SELECT COUNT\(\*\) AS cnt FROM creator_(channels|episodes)$/);
      seen.push(sql);
      return { first: async () => ({ cnt: sql.endsWith('channels') ? 0 : 7 }) };
    },
  };
  const deploy = 'abc123'.repeat(6) + 'abcd';
  const response = await onRequestGet({ env: { DB, CF_PAGES_COMMIT_SHA: deploy } });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.channels_count, 0);
  assert.equal(body.episodes_count, 7);
  assert.equal(body.deployed_commit_sha, deploy);
  assert.equal(body.agents_count, 15);
  assert.equal(seen.length, 2);
});

test('health distinguishes unavailable data and unverified SHA from zero', async () => {
  for (const env of [{}, { CF_PAGES_COMMIT_SHA: 'fake', DB: { prepare() { throw new Error('no table'); } } }]) {
    const response = await onRequestGet({ env });
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(body.status, 'degraded');
    assert.equal(body.channels_count, null);
    assert.equal(body.episodes_count, null);
    assert.equal(body.deployed_commit_sha, null);
  }
});
