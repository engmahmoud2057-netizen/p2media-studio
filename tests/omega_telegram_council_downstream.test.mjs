import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestPost } from '../functions/api/telegram.js';

for (const [channel, active, savedId, expectedStatus, expectedCode] of [
  ['tamanina_space', 1, null, 409, 'COUNCIL_PROVIDER_GOVERNANCE_UNVERIFIED'],
  ['zozo_crew', 0, null, 200, 'COUNCIL_CHANNEL_PAUSED'],
  ['tamanina_space', 1, 'MTG-prior', 200, 'COUNCIL_ALREADY_SAVED'],
]) {
  test(`telegram daily briefing cannot prequeue or notify for ${expectedCode}`, async () => {
    const queries = [];
    const db = {
      prepare(sql) {
        queries.push(sql);
        return { bind() { return this; }, async first() {
          if (sql.includes('FROM creator_channels')) return { auto_pilot_enabled: active };
          if (sql.includes('FROM creator_meetings')) return savedId ? { id: savedId } : null;
          throw new Error('Unexpected D1 read');
        } };
      },
    };
    const response = await onRequestPost({
      env: { DB: db, P2MEDIA_RUNTIME_ENV: 'production', STUDIO_BRIDGE_KEY: 'fixture-key' },
      request: new Request('https://fixture.invalid/api/telegram', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer fixture-key' },
        body: JSON.stringify({ action: 'daily_briefing', channel_id: channel, prequeue_episodes: true }),
      }),
    });
    assert.equal(response.status, expectedStatus);
    const result = await response.json();
    assert.equal(result.ok, false);
    assert.equal(result.status, expectedCode);
    assert.deepEqual(result.prequeued_episodes, []);
    assert.equal(queries.some(q => /creator_episodes|INSERT|UPDATE/i.test(q.replace('updated_at', ''))), false);
  });
}
