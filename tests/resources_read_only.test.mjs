import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/resources.js';

test('resource reads never invoke provider or infer $0 or remaining quota from keys', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected provider access'); });
  const sql = [];
  const DB = { prepare(query) {
    sql.push(query.trim().split(/\s+/,1)[0]);
    return { bind: () => ({ first: async () => null }), first: async () => null };
  }};
  const env = { DB, STUDIO_BRIDGE_KEY: 'test', GEMINI_API_KEY: 'test', GROQ_API_KEY: 'test', AI: {} };
  const get = (suffix = '') => onRequestGet({ env, request: new Request('https://fixture.invalid/api/resources' + suffix,
    { headers: { authorization: 'Bearer test' } }) });
  const x = await (await get()).json();
  assert.deepEqual(sql, ['SELECT', 'SELECT']);
  assert.equal(x.probes.gemini_text_vision.status, 'configured_unverified');
  assert.equal(x.probes.gemini_tts_voices.cost, 'unverified');
  assert.equal(x.probes.groq_free_api.provider_quota, null);
  assert.equal(x.probes.cloudflare_flux_images.budget.remaining_neurons, null);
  assert.equal(x.db_queue, null);
  assert.equal((await get('?probe_live=1')).status, 409);
  assert.equal(fetch.mock.callCount(), 0);
});
