import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runTelegramReasoning } from '../functions/api/telegram.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

test('Workers AI fallback respects Omega scope/cap and withholds a plausible response without confirmed settlement', async () => {
  const sql = new DatabaseSync(':memory:');
  let calls = 0, brokenSettlement = false;
  const DB = {
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
        isSettlement: statement.includes('UPDATE creator_budget_ledger') && statement.includes("status = 'RESERVED'"),
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      if (brokenSettlement && statements.some((s) => s.isSettlement)) throw new Error('fixture D1 batch failure');
      sql.exec('BEGIN');
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        sql.exec('COMMIT');
        return result;
      } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
  };
  const env = {
    DB, P2MEDIA_TELEGRAM_WORKERS_AI_QUALIFICATION_REF: 'offline-only-fixture',
    P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'true', P2MEDIA_TELEGRAM_WORKERS_AI_SPARE_CALLS: '20',
    P2MEDIA_TELEGRAM_WORKERS_AI_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
    AI: { async run(model) { calls++; return { model, id: 'fixture-receipt', response: '{"answer":"fixture"}' }; } },
  };
  try {
    await ensureOmegaTables(DB);
    sql.exec("CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER); INSERT INTO creator_channels VALUES ('active',1),('paused',0),('zozo_crew',1);");
    const invoke = (correlationId, channelId = 'active', overrides = {}) => runTelegramReasoning({ ...env, ...overrides }, 'fixture', { channelId, correlationId });
    await invoke('paused', 'paused');
    await invoke('zozo', 'zozo_crew');
    await invoke('stale', 'active', { P2MEDIA_TELEGRAM_WORKERS_AI_QUOTA_VALID_UNTIL: '' });
    sql.exec("UPDATE omega_control_state SET kill_switch_active=1 WHERE id='global'");
    await invoke('killed');
    sql.exec("UPDATE omega_control_state SET kill_switch_active=0, global_llm_daily_cap=2 WHERE id='global'");
    assert.equal(calls, 0);
    const good = await invoke('good');
    assert.equal(good.executionKind, 'QUALIFIED_FALLBACK');
    assert.equal(good.metadata.response_id, 'fixture-receipt');
    assert.equal((await invoke('good')).reason, 'FALLBACK_OMEGA_RESERVE_UNVERIFIED');
    brokenSettlement = true;
    const blocked = await invoke('unsettled');
    assert.equal(blocked.reason, 'FALLBACK_QUOTA_CHECKPOINT_UNVERIFIED');
    assert.equal(blocked.text, undefined);
    assert.equal((await invoke('cap', 'active', {P2MEDIA_TELEGRAM_WORKERS_AI_SPARE_CALLS:'17'})).reason, 'FALLBACK_OMEGA_RESERVE_UNVERIFIED');
    assert.equal(calls, 2);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM creator_budget_ledger WHERE status='RESERVED'").get().n, 1);
  } finally { sql.close(); }
});

test('Qualified Groq alternate enforces Omega reserve/settlement and model provenance match', async (t) => {
  const sql = new DatabaseSync(':memory:');
  const origFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = origFetch; sql.close(); });
  const DB = {
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      const res = [];
      for (const s of statements) res.push(await s.run());
      return res;
    },
  };
  await ensureOmegaTables(DB);
  sql.exec("CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER); INSERT INTO creator_channels VALUES ('tamanina_space', 1);");
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount += 1;
    return new Response(JSON.stringify({
      id: 'chatcmpl-groq-verified-1',
      model: 'openai/gpt-oss-120b',
      choices: [{ message: { content: '{"intent":"QUESTION","answer":"الوضع مستقر."}' } }],
      usage: { prompt_tokens: 10, completion_tokens: 8 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const out = await runTelegramReasoning({
    DB,
    GROQ_API_KEY: 'gsk_test_fixture',
    P2MEDIA_TELEGRAM_GROQ_QUALIFICATION_REF: 'QUAL-GROQ-120B',
    P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT: 'true',
    P2MEDIA_TELEGRAM_GROQ_SPARE_CALLS: '25',
    P2MEDIA_TELEGRAM_GROQ_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
  }, 'test prompt', { channelId: 'tamanina_space', correlationId: 'CORR-GROQ-1' });
  assert.equal(fetchCount, 1);
  assert.equal(out.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(out.metadata.provider, 'groq_free');
  assert.equal(out.metadata.response_id, 'chatcmpl-groq-verified-1');

  // Preferring Groq executes primary_llm in a single unit without burning Gemini 429 first
  const outPref = await runTelegramReasoning({
    DB,
    GEMINI_API_KEY: 'broken-or-exhausted-key',
    GROQ_API_KEY: 'gsk_test_fixture',
    P2MEDIA_TELEGRAM_PREFER_GROQ: 'true',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-GEM',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_GEMINI_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
    P2MEDIA_TELEGRAM_GEMINI_SPARE_CALLS: '25',
    P2MEDIA_TELEGRAM_GROQ_QUALIFICATION_REF: 'QUAL-GROQ-120B',
    P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT: 'true',
    P2MEDIA_TELEGRAM_GROQ_SPARE_CALLS: '25',
    P2MEDIA_TELEGRAM_GROQ_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
  }, 'test prompt', { channelId: 'tamanina_space', correlationId: 'CORR-GROQ-PREF' });
  assert.equal(fetchCount, 2);
  assert.equal(outPref.calls, 1);
  assert.equal(outPref.executionKind, 'LLM_EXECUTION');
  assert.equal(outPref.metadata.provider, 'groq_free');
});
