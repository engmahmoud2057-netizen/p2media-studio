import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, resolveCouncilModelPolicy } from '../functions/api/meeting.js';

test('empty meeting GET stays read-only and unauthorized requests never touch D1', async () => {
  const statements = [];
  const DB = { prepare(sql) {
    statements.push(sql);
    return { bind: () => ({ first: async () => null }) };
  } };
  const req = (token) => new Request('https://fixture.invalid/api/meeting?channel_id=tamanina_space', {
    headers: token ? { 'x-founder-token': token } : {},
  });
  assert.equal((await onRequest({ request: req(), env: { DB } })).status, 401);
  assert.equal(statements.length, 0);
  assert.equal((await onRequest({ request: req('fixture'), env: { DB, FOUNDER_AUTH_TOKEN: 'fixture' } })).status, 404);
  assert.equal(statements.length, 1);
  assert.match(statements[0], /^SELECT .*creator_meetings/);
});

test('scheduled Council pins Hydrogen unless both guarded dual-route flags are enabled', () => {
  assert.equal(resolveCouncilModelPolicy({ P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active' }, true).strictHydrogen, true);
  assert.equal(resolveCouncilModelPolicy({ P2MEDIA_COUNCIL_QUALIFIED_DUAL: 'true' }, true).qualifiedDual, false);
  const p = resolveCouncilModelPolicy({ P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active', P2MEDIA_COUNCIL_QUALIFIED_DUAL: 'true' }, true);
  assert.deepEqual(p, { qualifiedDual: true, strictHydrogen: false, preferredModels: ['gemini-4-hydrogen'], forbidGroq: true });
});
