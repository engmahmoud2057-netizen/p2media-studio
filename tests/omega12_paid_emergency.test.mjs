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

test('Dec 21 P0 regression: paid emergency covers Council & Workday tasks inside $0.10/day cap, accepts verified receipts in workday proof() & meeting.js, and blocks unapproved paid costs', async () => {
  const fs = await import('node:fs');
  // 1) Capabilities allowlist
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'public_youtube_council_decision', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'live_workday_task', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'arena_synapse_eval', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'forge_discovery', channelId: 'tamanina_space' }), false);

  // 2) _studio-backup.js routes Gemini network/timeout to GPT-OSS 120B (unless afterGptTimeout)
  const { backupTarget } = await import('../functions/_studio-backup.js');
  const qual = [{ model: '@cf/openai/gpt-oss-120b', cost_usd: 0, qualified: true }];
  assert.equal(backupTarget('GEMINI_NETWORK_OR_TIMEOUT', qual), '@cf/openai/gpt-oss-120b');
  assert.equal(backupTarget('GEMINI_OUTCOME_UNCERTAIN', qual), '@cf/openai/gpt-oss-120b');
  assert.equal(backupTarget('GEMINI_NETWORK_OR_TIMEOUT', qual, true), null);

  // 3) _omega-dual-intelligence.js wires paid emergency to BOTH council & liveWorkday (with matching jsonMode) and handles GEMINI_OUTCOME_UNCERTAIN
  const dual = fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8');
  assert.match(dual, /if \(!other && \(isCouncil \|\| liveWorkday\)\)/);
  assert.match(dual, /const emergencyJsonMode = !isWorkdayWorker \|\| draftJson \|\| assignment\?\.review === true;/);
  assert.match(dual, /const geminiTransportUncertain = result\?\.status === 'GEMINI_OUTCOME_UNCERTAIN'/);

  // 4) Both workday proof() and meeting.js whitelist ONLY capped sandbase_deepseek_paid_emergency
  const wd = fs.readFileSync(new URL('../functions/_omega-public-workday.js', import.meta.url), 'utf8');
  const mtg = fs.readFileSync(new URL('../functions/api/meeting.js', import.meta.url), 'utf8');
  assert.match(wd, /const approvedEmergencyPaid = p\?\.provider === 'sandbase_deepseek_paid_emergency'/);
  assert.match(wd, /p\.usage\.cost_usd <= 0\.05/);
  assert.match(mtg, /const emergencyPaidCouncil=\(scheduled \|\| founderFollowup\)/);
  assert.match(mtg, /receipt\.usage\.cost_usd<=0\.05/);
});

test('Dec 21 P0 regression: exact 7-task cascade recovery unblocks #2-#4 when #1 recovers, keeps #6 blocked until #5, enforces 10m cooldown & NOT_EXECUTED trace proof', async () => {
  const { runDeterministicWorkdayRecoverySweep, dispatchBoundedWorkdayTaskRecovery } = await import('../functions/_omega-public-workday.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_tasks (id TEXT PRIMARY KEY, channel_id TEXT, task_type TEXT, status TEXT, retry_count INT DEFAULT 0, max_retries INT DEFAULT 2, correlation_id TEXT, lease_id TEXT, checkpoint_json TEXT, error_msg TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_execution_traces (execution_id TEXT PRIMARY KEY, employee_id TEXT, provenance_class TEXT, observed_outcome TEXT, fallback_reason TEXT, channel_id TEXT, correlation_id TEXT, created_at TEXT);
    CREATE TABLE omega_resource_reservations (id TEXT PRIMARY KEY, channel_id TEXT, correlation_id TEXT, idempotency_key TEXT, call_category TEXT, status TEXT, created_at TEXT);
    CREATE TABLE omega_external_reconciliation (id TEXT PRIMARY KEY, channel_id TEXT, correlation_id TEXT, external_target TEXT, external_ref_id TEXT, status TEXT, reconciliation_note TEXT, created_at TEXT);
    CREATE TABLE omega_audit_log (id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT);
  `);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = {
    prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };

  const today = '2026-12-21';
  const corr = 'CORR-DEC21';
  const oldTs = '2026-12-21T18:49:51.000Z';
  const nowTooSoon = Date.parse('2026-12-21T18:55:00.000Z');
  const nowReady = Date.parse('2026-12-21T19:05:00.000Z');
  const sha = 'd0a118639e635f8ba51356e9c03f9eefb8f1193b';

  const makeEntry = (ord, role, status, deps = [], traceId = null) => ({
    job: { ordinal: ord, owner_role_id: role, task_id: `T-${ord}` },
    worker_failure: status === 'BLOCKED_ON_UPSTREAM_DEPENDENCY'
      ? { status, missing_dependencies: deps.map((d) => ({ task: d })), checksum_failures: [], outcome_unverified: false }
      : { status, trace_id: traceId, outcome_unverified: true },
  });
  const wdState = {
    workday_id: 'WD-DEC21', date: today, commit_sha: sha,
    history: [
      makeEntry(1, 'AGT-16', 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED'),
      makeEntry(2, 'AGT-04', 'BLOCKED_ON_UPSTREAM_DEPENDENCY', [1]),
      makeEntry(3, 'AGT-13', 'BLOCKED_ON_UPSTREAM_DEPENDENCY', [2]),
      makeEntry(4, 'AGT-08', 'BLOCKED_ON_UPSTREAM_DEPENDENCY', [3]),
      makeEntry(5, 'AGT-05', 'GEMINI_OUTCOME_UNCERTAIN', [], 'TRC-5'),
      makeEntry(6, 'AGT-01', 'BLOCKED_ON_UPSTREAM_DEPENDENCY', [3, 4, 5]),
    ],
    job: { ordinal: 7, owner_role_id: 'AGT-01', task_id: 'T-7' },
    worker_failure: { status: 'GEMINI_OUTCOME_UNCERTAIN', trace_id: 'TRC-7', outcome_unverified: true },
    pending: [],
  };
  sql.prepare(`INSERT INTO omega_idempotency_keys VALUES ('founder-live-workday:tamanina_space:${today}','founder_live_workday','tamanina_space',?,'WORKER_OUTCOME_UNVERIFIED',?,?,?)`).run(corr, JSON.stringify(wdState), oldTs, oldTs);
  const insT = (ord, role, status, err, retry, traceId = null) =>
    sql.prepare(`INSERT INTO omega_tasks VALUES (?,?, 'COUNCIL_ASSIGNMENT', ?, ?, 2, ?, NULL, ?, ?, ?, ?)`).run(
      `T-${ord}`, 'tamanina_space', status, retry, corr,
      JSON.stringify({ ordinal: ord, owner_role_id: role, ...(traceId ? { failure: { trace_id: traceId } } : {}) }),
      err, oldTs, oldTs,
    );
  insT(1, 'AGT-16', 'OUTCOME_UNVERIFIED', 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED', 1);
  insT(2, 'AGT-04', 'FAILED', 'BLOCKED_ON_UPSTREAM_DEPENDENCY:1', 0);
  insT(3, 'AGT-13', 'FAILED', 'BLOCKED_ON_UPSTREAM_DEPENDENCY:2', 0);
  insT(4, 'AGT-08', 'FAILED', 'BLOCKED_ON_UPSTREAM_DEPENDENCY:3', 0);
  insT(5, 'AGT-05', 'OUTCOME_UNVERIFIED', 'GEMINI_OUTCOME_UNCERTAIN', 0, 'TRC-5');
  insT(6, 'AGT-01', 'FAILED', 'BLOCKED_ON_UPSTREAM_DEPENDENCY:3,4,5', 0);
  insT(7, 'AGT-01', 'OUTCOME_UNVERIFIED', 'GEMINI_OUTCOME_UNCERTAIN', 0, 'TRC-7');
  sql.prepare(`INSERT INTO omega_execution_traces VALUES ('TRC-5','AGT-05','NOT_EXECUTED','NOT_EXECUTED','GEMINI_NETWORK_OR_TIMEOUT','tamanina_space',?,?)`).run(corr, oldTs);
  sql.prepare(`INSERT INTO omega_execution_traces VALUES ('TRC-7','AGT-01','LIVE_OMEGA','EXECUTED',NULL,'tamanina_space',?,?)`).run(corr, oldTs);

  const env = { DB: db, CF_PAGES_COMMIT_SHA: sha, GITHUB_DISPATCH_TOKEN: 'gh_test' };
  const mockFetch = async () => new Response(null, { status: 204 });

  // A) Within 10-minute cooldown -> does NOT hot-loop
  const tooSoon = await runDeterministicWorkdayRecoverySweep(env, { channelId: 'tamanina_space', workdayDate: today, nowMs: nowTooSoon, fetchImpl: mockFetch });
  assert.equal(tooSoon.action, 'NO_DETERMINISTIC_RECOVERY_NEEDED');

  // B) After 10m -> recovers #1 (lowest ordinal!) and transitively unblocks #2,#3,#4 while keeping #6 blocked on #5!
  const recovered = await runDeterministicWorkdayRecoverySweep(env, { channelId: 'tamanina_space', workdayDate: today, nowMs: nowReady, fetchImpl: mockFetch });
  assert.equal(recovered.action, 'DETERMINISTIC_TASK_RECOVERED');
  assert.equal(recovered.task_id, 'T-1');
  assert.deepEqual(recovered.recovery.unblocked_dependents.sort(), ['T-2', 'T-3', 'T-4']);
  assert.equal(sql.prepare("SELECT status FROM omega_tasks WHERE id='T-2'").get().status, 'PENDING');
  assert.equal(sql.prepare("SELECT status FROM omega_tasks WHERE id='T-3'").get().status, 'PENDING');
  assert.equal(sql.prepare("SELECT status FROM omega_tasks WHERE id='T-4'").get().status, 'PENDING');
  assert.equal(sql.prepare("SELECT status FROM omega_tasks WHERE id='T-6'").get().status, 'FAILED', '#6 must stay blocked while #5 is still unverified');

  // C) Executed trace (TRC-7) MUST be refused for replay!
  sql.prepare(`UPDATE omega_idempotency_keys SET status='WORKER_OUTCOME_UNVERIFIED' WHERE idempotency_key='founder-live-workday:tamanina_space:${today}'`).run();
  const refuseExecuted = await dispatchBoundedWorkdayTaskRecovery(env, { channelId: 'tamanina_space', taskId: 'T-7', fetchImpl: mockFetch });
  assert.equal(refuseExecuted.recovered, false);
  assert.equal(refuseExecuted.code, 'GEMINI_UNCERTAIN_TRACE_NOT_RECOVERABLE');
});

test('Dec 21 P0 regression: Arena V4 Workers AI recovery is blocked during Cairo daytime production hours (08:00-22:00) and allowed overnight', async () => {
  const { maybeDispatchUnattendedArenaRecovery } = await import('../functions/_omega-arena-recovery.js');
  const makeDb = (isArena = false) => {
    const sql = new DatabaseSync(':memory:');
    if (isArena) {
      sql.exec(`
        CREATE TABLE arena_isolation (id INT PRIMARY KEY, purpose TEXT);
        INSERT INTO arena_isolation VALUES (1, 'p2media-public-arena');
        CREATE TABLE omega_audit_log (id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT);
        CREATE TABLE omega_resource_reservations (day_key TEXT, call_category TEXT, status TEXT);
        CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, cooldown_until TEXT);
      `);
      sql.prepare(`INSERT INTO omega_audit_log VALUES ('A1','arena_runner','ARENA_CONF_PAUSED_PORTABILITY_META_N16','tamanina_space','CONF-20261215-V4-PORT16','OK',?,'2026-12-20T00:00:00Z')`)
        .run(JSON.stringify({ suite: 'portability_meta_n16', base_batch_id: 'CONF-20261215-V4', release: 'c1eff095affbb18c48f8ceab9da94d5de7b10897', provider: 'cloudflare_workers_ai', model: '@cf/openai/gpt-oss-120b' }));
    } else {
      sql.exec(`
        CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, status TEXT);
        CREATE TABLE creator_budget_daily (day_utc TEXT, provider TEXT, ceiling_neurons REAL, used_neurons REAL, reserved_neurons REAL, requests_count INT, retries_count INT, updated_at TEXT, PRIMARY KEY (day_utc, provider));
        CREATE TABLE creator_budget_ledger (reservation_id TEXT PRIMARY KEY, day_utc TEXT, provider TEXT, model TEXT, episode_id TEXT, scene_index INT, estimated_neurons REAL, actual_neurons REAL, status TEXT, note TEXT, created_at TEXT, updated_at TEXT);
      `);
    }
    const wrap = (q, args = []) => ({
      async first() { return sql.prepare(q).get(...args) || null; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
      async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
    });
    return {
      prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
      async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
      async exec(s) { sql.exec(s); },
    };
  };
  const env = { DB: makeDb(false), ARENA_DB: makeDb(true), P2MEDIA_RUNTIME_ENV: 'production', GITHUB_DISPATCH_TOKEN: 'gh_x', CF_PAGES_COMMIT_SHA: '9'.repeat(40) };
  const mockFetch = async (url) => String(url).includes('/runs?') ? new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 }) : new Response(null, { status: 204 });

  // 14:31 Cairo (12:31 UTC) -> BLOCKED!
  const dayRes = await maybeDispatchUnattendedArenaRecovery(env, { nowMs: Date.parse('2026-12-21T12:31:00Z'), fetchImpl: mockFetch });
  assert.equal(dayRes.dispatched, false);
  assert.match(dayRes.reason, /^PRODUCTION_DAYTIME_WINDOW_RESERVED:14$/);

  // 23:30 Cairo (21:30 UTC) -> ALLOWED!
  const nightRes = await maybeDispatchUnattendedArenaRecovery(env, { nowMs: Date.parse('2026-12-21T21:30:00Z'), fetchImpl: mockFetch });
  assert.equal(nightRes.dispatched, true);
});
