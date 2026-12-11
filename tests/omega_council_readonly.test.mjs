import test from 'node:test';
import assert from 'node:assert/strict';
import { describePinnedCouncilFailure, onRequest, resolveCouncilModelPolicy } from '../functions/api/meeting.js';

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

test('only a provider-confirmed 503 requests a Council retry', () => {
  const failed = describePinnedCouncilFailure({
    failure: { status: 429, error_code: 'GEMINI_HTTP_429', detail: 'provider error body' },
  });
  assert.equal(failed.status, 'COUNCIL_PROVIDER_RESULT_REJECTED');
  assert.equal(failed.retryable, false);
  assert.equal(failed.provider_http_status, 429);
  assert.equal(Object.hasOwn(failed, 'detail'), false);
  assert.equal(describePinnedCouncilFailure({ reply: { text: 'invalid' } }).retryable, false);
  const busy = describePinnedCouncilFailure({ failure: { status: 503, retry_after: '90' } });
  assert.equal(busy.status, 'HYDROGEN_BUSY_RETRY');
  assert.equal(busy.retry_after, '90');
  assert.equal(busy.retryable, true);
});

test('either name of the daily briefing reconciles a saved Council before inference', async () => {
  const calls = [];
  const DB = {
    async batch() {},
    prepare(sql) {
      const run = async () => ({ success: true });
      return { run, bind: (...args) => ({
        run,
        async first() {
          calls.push({ sql, args });
          if (sql.includes('FROM creator_channels')) return { auto_pilot_enabled: 1 };
          if (sql.includes('FROM creator_meetings')) return { id: 'CMTG-existing' };
          assert.fail('unexpected query after Council reconciliation');
        },
      }) };
    },
  };
  const request = new Request('https://fixture.invalid/api/meeting', {
    method: 'POST',
    headers: { 'x-founder-token': 'fixture' },
    body: JSON.stringify({ channel_id: 'tamanina_space', meeting_slot: '10:15_morning_briefing', strict_hydrogen: true }),
  });
  const response = await onRequest({ request, env: { DB, FOUNDER_AUTH_TOKEN: 'fixture' } });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).meeting_id, 'CMTG-existing');
  assert.deepEqual(calls[1].args.slice(2), ['09:00_morning_briefing', '10:15_morning_briefing']);
  assert.equal(calls.length, 2);
});
