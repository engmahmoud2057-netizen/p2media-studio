import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  EMERGENCY_PAID_SANDBASE_MODEL,
  callEmergencyPaidSandBase,
  getEmergencyPaidDailyStatus,
  isEmergencyPaidEnabled,
  resolveEmergencyDailyCapUsd,
} from '../functions/_omega-paid-emergency.js';

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, omega_enabled INT DEFAULT 1, kill_switch_active INT DEFAULT 0);
    INSERT INTO omega_control_state (id, omega_enabled, kill_switch_active) VALUES ('global', 1, 0);
    CREATE TABLE omega_audit_log (id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT);
  `);
  const wrap = (query, args = []) => ({
    async first() { return sql.prepare(query).get(...args) || null; },
    async all() { return { results: sql.prepare(query).all(...args) }; },
    async run() {
      const info = sql.prepare(query).run(...args);
      return { success: true, meta: { changes: Number(info.changes || 0) } };
    },
  });
  return {
    sql,
    prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
  };
}

function makeProdEnv(overrides = {}) {
  return {
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.10',
    SANDBASE_API_KEY: 'test-sb-key-000',
    ...overrides,
  };
}

test('emergency paid guard strictly blocks disabled, preview, zozo_crew, Arena, and Auto-Discovery', () => {
  assert.equal(isEmergencyPaidEnabled({}, { capability: 'live_workday_council', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv({ P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'false' }), { capability: 'live_workday_council', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv({ P2MEDIA_PREVIEW_ISOLATED: 'true' }), { capability: 'live_workday_council', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'live_workday_council', channelId: 'zozo_crew' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'arena_synapse_eval', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'forge_discovery', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'private_telegram_conversation', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'live_workday_council', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'production_workday_episode_release', channelId: 'tamanina_space' }), true);
  assert.equal(resolveEmergencyDailyCapUsd({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '9.99' }), 0.25, 'hard cap clamps to $0.25');
});

test('emergency paid call enforces model without :free, logs audit receipt, prevents duplicates, and stops at $0.10/day fuse', async () => {
  const db = makeD1();
  const env = makeProdEnv({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.015' });
  let hits = 0;
  let lastModel = null;

  const mockFetch = async (_url, init) => {
    hits += 1;
    const body = JSON.parse(init.body);
    lastModel = body.model;
    return Response.json({
      id: `sb-emg-${hits}`,
      model: body.model,
      choices: [{ message: { content: '{"intent":"DIRECT_ANSWER","answer":"رد طوارئ سريع"}' } }],
      usage: { prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500, cost_usd: 0.012 },
    });
  };

  // 1) Happy path
  const r1 = await callEmergencyPaidSandBase(db, env, {
    prompt: 'تحليل طارئ',
    capability: 'private_telegram_conversation',
    correlationId: 'CORR-EMG-1',
    idempotencyKey: 'emg-key-1',
    fetchImpl: mockFetch,
  });
  assert.equal(r1.ok, true);
  assert.equal(lastModel, EMERGENCY_PAID_SANDBASE_MODEL);
  assert.ok(!lastModel.endsWith(':free'));
  assert.equal(r1.cost_usd, 0.012);
  assert.equal(r1.provider_response.usage.cost_evidence_source, 'PROVIDER_REPORTED');
  assert.equal(db.sql.prepare("SELECT COUNT(*) AS n FROM omega_audit_log WHERE action='EMERGENCY_PAID_SANDBASE_USED'").get().n, 1);

  // 2) Duplicate idempotency key blocked with zero extra fetch
  const dup = await callEmergencyPaidSandBase(db, env, {
    prompt: 'تحليل طارئ',
    capability: 'private_telegram_conversation',
    correlationId: 'CORR-EMG-1',
    idempotencyKey: 'emg-key-1',
    fetchImpl: mockFetch,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.error_code, 'EMERGENCY_DUPLICATE_IDEMPOTENCY_BLOCKED');
  assert.equal(hits, 1);

  // 3) Second call exceeds $0.015 daily cap ($0.012 + worst-case > $0.015) -> HARD BLOCKED!
  const blocked = await callEmergencyPaidSandBase(db, env, {
    prompt: 'تحليل تاني',
    capability: 'live_workday_council',
    correlationId: 'CORR-EMG-2',
    idempotencyKey: 'emg-key-2',
    fetchImpl: mockFetch,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error_code, 'EMERGENCY_DAILY_CAP_REACHED');
  assert.equal(hits, 1);

  const st = await getEmergencyPaidDailyStatus(db, env);
  assert.equal(st.spent_usd, 0.012);
  assert.equal(st.calls, 1);
});

test('emergency paid refuses spend immediately when kill switch is active', async () => {
  const db = makeD1();
  db.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'");
  let hits = 0;
  const r = await callEmergencyPaidSandBase(db, makeProdEnv(), {
    prompt: 'test',
    capability: 'live_workday_council',
    correlationId: 'CORR-KILL',
    fetchImpl: async () => { hits += 1; throw new Error('must not call'); },
  });
  assert.equal(r.ok, false);
  assert.equal(r.error_code, 'OMEGA_KILL_SWITCH_OR_DISABLED');
  assert.equal(hits, 0);
});

test('studio-flight allows only capped sandbase_deepseek_paid_emergency while keeping all other non-zero costs BILLING_BLOCKED', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../functions/_studio-flight.js', import.meta.url), 'utf8');
  assert.match(src, /const approvedEmergencyPaid = result\?\.provider==='sandbase_deepseek_paid_emergency'/);
  assert.match(src, /cost<=0\.05/);
  assert.match(src, /if \(cost!==null && cost!==0 && !approvedEmergencyPaid\) throw Error\('BILLING_BLOCKED'\);/);
});

test('Telegram 4-tier ladder guarantees Tier-4 reserve headroom and never leaves Tier-1 unbounded past 65s (OMG-TRC-26223A23 regression)', async () => {
  const fs = await import('node:fs');
  const dual = fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8');
  const tg = fs.readFileSync(new URL('../functions/api/telegram.js', import.meta.url), 'utf8');
  // 1) Tier-1 SandBase :free MUST ALWAYS be bounded inside private_telegram_conversation (no Date.now()-ctx.start<65000 cliff)
  assert.match(dual, /const reserveForPrivateTelegram = Boolean\(ctx && capability === 'private_telegram_conversation' && !arena\);/);
  assert.match(dual, /Math\.min\(24000, Math\.max\(8000, ctx\.start \+ 66000 - Date\.now\(\)\)\)/);
  // 2) Late multi-tool rounds skip slow Tier-1, order is SandBase :free -> Gemini -> Workers AI -> Paid Emergency
  assert.match(dual, /SANDBASE_SKIPPED_RESERVE_BUDGET/);
  assert.match(dual, /GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE/);
  assert.match(dual, /const tier4ReserveW = emergencyPaidReady \? 16000 : 8000;/);
  const idxSoft = dual.indexOf('const softReserve = await evaluateGeminiSoftReserve');
  const idxTryW = dual.indexOf('const wBackupAfterGem = await tryWorkersAiPrivateBackup');
  const idxSoftW = dual.indexOf('const wBackup = await tryWorkersAiPrivateBackup');
  assert.ok(idxSoft > 0 && idxSoftW > idxSoft && idxTryW > idxSoftW, 'Workers AI must run ONLY after Gemini soft-reserve deny or Gemini cascade failure');
  // 3) Budget exhaustion codes stay retryable/deferrable so verified tool results are synthesized on GitHub Actions recovery if needed
  for (const code of ['GEMINI_REQUEST_BUDGET_EXHAUSTED', 'GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE', 'EMERGENCY_REQUEST_BUDGET_EXHAUSTED']) {
    assert.ok(tg.includes(`'${code}'`), `missing ${code} in PRIVATE_RETRYABLE_REJECTION`);
  }
});
