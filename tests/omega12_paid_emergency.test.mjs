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
  assert.equal(resolveEmergencyDailyCapUsd({}), 0.20, 'default daily safety cap is $0.20');
  assert.equal(resolveEmergencyDailyCapUsd({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20' }), 0.20);
  assert.equal(resolveEmergencyDailyCapUsd({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '9.99' }), 1, 'hard cap clamps to the Founder $1.00/day limit');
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

test('emergency paid DeepSeek raises wire max_tokens>=8192 with low reasoning and auto-retries with reasoning_effort=none on empty reasoning-truncated output (TOKEN_ESTIMATED_EMPTY regression)', async () => {
  const db = makeD1();
  const env = makeProdEnv({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.10' });
  const calls = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ model: body.model, max_tokens: body.max_tokens, reasoning_effort: body.reasoning_effort });
    if (calls.length === 1) {
      // Simulate live OMG-EMG-4E9027AA-31B / OMG-EMG-2E6D49EB-BED failure: reasoning exhausted content
      return Response.json({
        id: 'sb-empty-1',
        model: body.model,
        choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'long arabic thinking...' } }],
        usage: { prompt_tokens: 1800, completion_tokens: 2048, total_tokens: 3848 },
      });
    }
    return Response.json({
      id: 'sb-rescued-2',
      model: body.model,
      choices: [{ finish_reason: 'stop', message: { content: '{"meeting_summary_ar":"قرار مجلس حقيقي بدون تكرار"}' } }],
      usage: { prompt_tokens: 1800, completion_tokens: 420, total_tokens: 2220 },
    });
  };

  const res = await callEmergencyPaidSandBase(db, env, {
    prompt: 'قرار مجلس صباحي لقناة طمأنينة',
    capability: 'public_youtube_council_decision',
    correlationId: 'CORR-EMPTY-FIX',
    idempotencyKey: 'emg-empty-fix-1',
    maxTokens: 2048,
    thinkingLevel: 'medium',
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  assert.equal(calls.length, 2, 'must retry once with reasoning_effort=none after empty output');
  assert.equal(calls[0].reasoning_effort, 'low');
  assert.ok(calls[0].max_tokens >= 8192, 'wire max_tokens must be >= 8192 for DeepSeek V4.1 reasoning headroom');
  assert.equal(calls[1].reasoning_effort, 'none');
  assert.ok(calls[1].max_tokens >= 8192);
  assert.match(res.text, /قرار مجلس حقيقي/);
  assert.equal(res.provider_response.response_id, 'sb-rescued-2');
  assert.equal(res.provider_response.usage.cost_evidence_source, 'TOKEN_ESTIMATED');
  assert.equal(res.provider_response.usage.input_tokens, 3600);
  assert.equal(res.provider_response.usage.output_tokens, 2468);
  const ledgerRows = db.sql.prepare('SELECT status, cost_source, actual_usd FROM omega_emergency_spend_ledger').all();
  assert.equal(ledgerRows.length, 1, 'inline retry must reuse single idempotent ledger row');
  assert.equal(ledgerRows[0].status, 'SETTLED');
  assert.equal(ledgerRows[0].cost_source, 'TOKEN_ESTIMATED');
  assert.ok(ledgerRows[0].actual_usd > 0.003 && ledgerRows[0].actual_usd < 0.006);
});

test('emergency paid DeepSeek rescues TimeoutError on large workday council prompts with inline reasoning_effort=none retry (OMG-EMG-F9A2AA19-6AE regression)', async () => {
  const db = makeD1();
  const env = makeProdEnv({ P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.10' });
  const efforts = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    efforts.push(body.reasoning_effort);
    if (efforts.length === 1) {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    }
    return Response.json({
      id: 'sb-timeout-rescued-2',
      model: body.model,
      choices: [{ finish_reason: 'stop', message: { content: '{"assignments":[{"owner_role_id":"AGT-16","task_ar":"تحليل","reason_ar":"سبب","depends_on":[]}]}' } }],
      usage: { prompt_tokens: 2400, completion_tokens: 350, total_tokens: 2750 },
    });
  };

  const res = await callEmergencyPaidSandBase(db, env, {
    prompt: 'خطة وردية كاملة لقناة طمأنينة',
    capability: 'live_workday_council',
    correlationId: 'CORR-TIMEOUT-RESCUE',
    idempotencyKey: 'emg-timeout-rescue-1',
    maxTokens: 3072,
    thinkingLevel: 'low',
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  assert.deepEqual(efforts, ['low', 'none']);
  assert.equal(res.provider_response.response_id, 'sb-timeout-rescued-2');
  assert.equal(res.provider_response.usage.cost_evidence_source, 'TOKEN_ESTIMATED');
  const rows = db.sql.prepare('SELECT status, cost_source, actual_usd FROM omega_emergency_spend_ledger').all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'SETTLED');
  assert.equal(rows[0].cost_source, 'TOKEN_ESTIMATED');
  assert.ok(rows[0].actual_usd > 0 && rows[0].actual_usd < 0.005);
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
  const dual = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/providers/sandbase-gateway.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/private-telegram-reasoning-use-case.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/public-workday-council-use-cases.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/execute-dual-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(src, /const approvedEmergencyPaid = result\?\.provider==='sandbase_deepseek_paid_emergency'/);
  assert.match(src, /cost<=0\.05/);
  assert.match(src, /if \(cost!==null && cost!==0 && !approvedEmergencyPaid\) throw Error\('BILLING_BLOCKED'\);/);
  assert.match(src, /fetchImpl\.__isStudioFreeTransport = true;/, 'studioCall must mark its free-only outbound transport wrapper');
  assert.match(dual, /fetchImpl: fetchImpl\?\.__isStudioFreeTransport \? null : fetchImpl/, 'tryPaidStudio must not route capped paid SandBase through freeRoute() outbound wrapper (OMG-EMG-EA61DBB5-646 regression)');
});

test('Telegram 4-tier ladder guarantees Tier-4 reserve headroom and never leaves Tier-1 unbounded past 65s (OMG-TRC-26223A23 regression)', async () => {
  const fs = await import('node:fs');
  const dual = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/providers/sandbase-gateway.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/private-telegram-reasoning-use-case.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/public-workday-council-use-cases.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/execute-dual-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  const tg = [
    fs.readFileSync(new URL('../functions/api/telegram.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_domain/telegram/telegram-policies.js', import.meta.url), 'utf8'),
  ].join('\n');
  // 1) Tier-1 SandBase :free MUST ALWAYS be bounded inside private_telegram_conversation (no Date.now()-ctx.start<65000 cliff)
  assert.match(dual, /const reserveForPrivateTelegram = Boolean\(ctx && capability === 'private_telegram_conversation' && !arena\);/);
  assert.match(dual, /Math\.min\(24000, Math\.max\(8000, ctx\.start \+ 66000 - Date\.now\(\)\)\)/);
  // 2) Late multi-tool rounds skip slow Tier-1, order is SandBase :free -> Gemini -> Paid SandBase -> Workers AI (LAST RESORT)
  assert.match(dual, /SANDBASE_SKIPPED_RESERVE_BUDGET/);
  assert.match(dual, /GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE/);
  assert.match(dual, /const lastResortReserveW = 6000;/);
  const idxSoft = dual.indexOf('const softReserve = await evaluateGeminiSoftReserve');
  const idxPaidSoft = dual.indexOf('const paidSoft = await tryEmergencyPaidPrivateBackup');
  const idxSoftW = dual.indexOf('const wBackup = await tryWorkersAiPrivateBackup');
  const idxPaidCool = dual.indexOf('const paidCooldown = await tryEmergencyPaidPrivateBackup');
  const idxCoolW = dual.indexOf('const wCooldown = await tryWorkersAiPrivateBackup');
  const idxPaidGem = dual.indexOf('const paidAfterGem = await tryEmergencyPaidPrivateBackup');
  const idxTryW = dual.indexOf('const wBackupAfterGem = await tryWorkersAiPrivateBackup');
  assert.ok(idxSoft > 0 && idxPaidSoft > idxSoft && idxSoftW > idxPaidSoft, 'Paid SandBase must run BEFORE Workers AI on soft-reserve deny');
  assert.ok(idxPaidCool > idxSoftW && idxCoolW > idxPaidCool, 'Paid SandBase must run BEFORE Workers AI on Gemini cooldown');
  assert.ok(idxPaidGem > idxCoolW && idxTryW > idxPaidGem, 'Paid SandBase must run BEFORE Workers AI after Gemini cascade failure');
  // Council/Workday and Studio release/review MUST ALSO run Paid SandBase BEFORE Workers AI (Workers AI strictly LAST resort)
  const idxCouncilPaid = dual.indexOf('other = await tryPaidCouncilOrWorkday();');
  const idxCouncilW = dual.indexOf('other = await protectedBackup(env,reason,');
  assert.ok(idxCouncilPaid > 0 && idxCouncilW > idxCouncilPaid, 'backupProposal must run Paid SandBase BEFORE Workers AI for Council & Workday');
  const idxStudioPaid = dual.indexOf('const paidFirst = await tryPaidStudio();');
  const idxStudioW = dual.indexOf('const backup=await protectedBackup(env,statusOrReason,');
  assert.ok(idxStudioPaid > 0 && idxStudioW > idxStudioPaid, 'studioFallback must run Paid SandBase BEFORE Workers AI for release & review');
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
  const dual = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/providers/sandbase-gateway.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/private-telegram-reasoning-use-case.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/public-workday-council-use-cases.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/execute-dual-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(dual, /if \(!other && \(isCouncil \|\| liveWorkday\)\)/);
  assert.match(dual, /const emergencyJsonMode = !isWorkdayWorker \|\| draftJson \|\| assignment\?\.review === true;/);
  assert.match(dual, /const geminiTransportUncertain = result\?\.status === 'GEMINI_OUTCOME_UNCERTAIN'/);

  // 4) Both workday proof() and meeting.js whitelist ONLY capped sandbase_deepseek_paid_emergency
  const wd = [
    fs.readFileSync(new URL('../functions/_omega-public-workday.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/d1/workday-evidence-and-receipts.js', import.meta.url), 'utf8'),
  ].join('\n');
  const mtg = [
    fs.readFileSync(new URL('../functions/api/meeting.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/workday/convene-executive-meeting-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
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

test('Dec 22 P0 regression: persistent anytime watchCouncil runs 02:05-23:45 Cairo (post-00:00 UTC DeepSeek reset), recovers OMG-TRC-102EDD18 GEMINI_OUTCOME_UNCERTAIN, caps at 12 retries, and stops once meeting exists', async () => {
  const fs = await import('node:fs');
  const { watchCouncil, recoveryRoute } = await import('../functions/_council-watch.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INT DEFAULT 1);
    INSERT INTO creator_channels VALUES ('tamanina_space', 1);
    CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INT DEFAULT 0);
    INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, omega_enabled INT DEFAULT 1, kill_switch_active INT DEFAULT 0);
    INSERT INTO omega_control_state VALUES ('global', 1, 0);
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT);
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_telegram_outbox (id TEXT PRIMARY KEY, channel_id TEXT, category TEXT, report_key TEXT, title_ar TEXT, body_ar TEXT, evidence_ids_json TEXT, status TEXT, created_at TEXT, updated_at TEXT);
  `);
  sql.exec(fs.readFileSync(new URL('../migrations/0026_studio_integrity.sql', import.meta.url), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = { prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }) };
  const env = { DB: db, P2MEDIA_RUNTIME_ENV: 'production', GITHUB_DISPATCH_TOKEN: 'gh_test_tok' };
  const date = '2026-12-22';

  // 1) recoveryRoute handles exact OMG-TRC-102EDD18 failure shape + transient failures + caps at 12 + blocks HTTP 400
  const dec22Row = {
    status: 'FAILED',
    response_json: JSON.stringify({
      status: 'GEMINI_OUTCOME_UNCERTAIN',
      trace_id: 'OMG-TRC-102EDD18',
      error: { stage: 'public_youtube_council_decision', classification: 'PROVIDER_UNVERIFIED', http_status: null, trace_id: 'OMG-TRC-102EDD18' },
    }),
  };
  assert.equal(recoveryRoute(dec22Row), 'TRANSIENT_RETRY');
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: JSON.stringify({ status: 'DUAL_PROVIDERS_UNAVAILABLE', council_retry_count: 11 }) }), 'TRANSIENT_RETRY');
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: JSON.stringify({ status: 'DUAL_PROVIDERS_UNAVAILABLE', council_retry_count: 12 }) }), null);
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: JSON.stringify({ status: 'DUAL_PROVIDERS_UNAVAILABLE', error: { http_status: 400 } }) }), null);
  assert.equal(recoveryRoute({ status: 'IN_PROGRESS', response_json: '{}' }), null);
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: '{"state":"WAITING_RETRY","busy_round":3,"retry_after_ms":1}' }), null);

  // 2) watchCouncil starts at 02:05 Cairo (right after 00:00 UTC DeepSeek & Workers AI reset) through 23:45, blocked before 02:05 and >= 23:45
  let dispatched = 0;
  const transport = async () => { dispatched += 1; return { ok: true, status: 204 }; };
  assert.equal(await watchCouncil(env, { date, hhmm: '00:30' }, async () => false, transport, 1000), null);
  assert.equal(await watchCouncil(env, { date, hhmm: '01:55' }, async () => false, transport, 1000), null);
  assert.equal(await watchCouncil(env, { date, hhmm: '23:50' }, async () => false, transport, 1000), null);

  // Insert the exact live Dec 22 FAILED row and verify 18:45 Cairo dispatches TRANSIENT_RETRY!
  sql.prepare(`INSERT INTO omega_idempotency_keys VALUES (?,?,?,?,?,?,?,?)`).run(
    `council-public:tamanina_space:${date}`, 'public_youtube_council_decision', 'tamanina_space', 'OMG-CNL-DEC22', 'FAILED', dec22Row.response_json, '2026-12-22T08:19:15Z', '2026-12-22T08:19:15Z',
  );
  const t0 = Date.parse('2026-12-22T16:45:00Z');
  assert.equal(await watchCouncil(env, { date, hhmm: '18:45' }, async () => false, transport, t0), 'DISPATCHED_TRANSIENT_RETRY');
  assert.equal(await watchCouncil(env, { date, hhmm: '18:50' }, async () => false, transport, t0 + 300_000), 'COOLDOWN_OR_CAP');
  // After 20m backoff (at 22:30 Cairo) -> retries again past old 3-attempt cap!
  assert.equal(await watchCouncil(env, { date, hhmm: '22:30' }, async () => false, transport, t0 + 3_600_000), 'DISPATCHED_TRANSIENT_RETRY');
  assert.equal(dispatched, 2);

  // 3) Once CMTG-PUB:tamanina_space:<date> is saved -> watchCouncil returns null forever
  sql.prepare(`INSERT INTO creator_meetings VALUES (?,?,?)`).run(`CMTG-PUB:tamanina_space:${date}`, 'tamanina_space', date);
  assert.equal(await watchCouncil(env, { date, hhmm: '23:00' }, async () => false, transport, t0 + 7_200_000), null);
  assert.equal(dispatched, 2);
});

test('Dec 22 P0 regression: Production Council with GEMINI_VISION_ONLY=false fails over on GEMINI_NETWORK_OR_TIMEOUT to Tier-4 Paid Emergency AND reopens prior FAILED row with fresh :cr1 key', async () => {
  const { executePublicCouncilDecision } = await import('../functions/_omega-dual-intelligence.js');
  const { measuredRequest } = await import('../functions/_studio-transport.js');
  const { cairoNow } = await import('../functions/_creator-core.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { ensureLiveActivationTables } = await import('../functions/_omega-live-orchestrator.js');

  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INT DEFAULT 1, youtube_channel_id TEXT DEFAULT 'UC_TEST');
    INSERT INTO creator_channels VALUES ('tamanina_space', 1, 'UC_TEST');
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT, decision_json TEXT);
    CREATE TABLE creator_budget_daily (day_utc TEXT, provider TEXT, ceiling_neurons REAL, used_neurons REAL, reserved_neurons REAL, requests_count INT, retries_count INT, updated_at TEXT, PRIMARY KEY (day_utc, provider));
    CREATE TABLE creator_budget_ledger (reservation_id TEXT PRIMARY KEY, day_utc TEXT, provider TEXT, model TEXT, episode_id TEXT, scene_index INT, estimated_neurons REAL, actual_neurons REAL, status TEXT, note TEXT, created_at TEXT, updated_at TEXT);
  `);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = {
    prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
    async exec(s) { sql.exec(s); },
  };
  await ensureOmegaTables(db);
  await ensureLiveActivationTables(db);
  sql.exec("INSERT OR REPLACE INTO omega_activation_state(id,operating_mode,auto_protection_active,updated_at) VALUES ('global','LIVE_ADAPTIVE',0,datetime('now'))");
  sql.exec("UPDATE omega_control_state SET omega_enabled=1, kill_switch_active=0 WHERE id='global'");
  sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-qual-proof','studio_atomic_claim','tamanina_space','OMG-QUAL','COMPLETED',?,datetime('now','-1 day'),datetime('now','-1 day'))`)
    .run(JSON.stringify({ final_qa_model: 'gemini-3.8-flash' }));

  const today = cairoNow().date;
  const auditKey = `council-public:tamanina_space:${today}`;
  // Pre-seed an ALREADY-FAILED row with BOTH primary reservations already used (so legacy single-resume cannot match, proving multi-attempt :cr1 reopen!)
  sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'public_youtube_council_decision', 'tamanina_space', 'OMG-PRIOR-CORR', 'FAILED', ?, datetime('now','-20 minutes'), datetime('now','-20 minutes'))`)
    .run(auditKey, JSON.stringify({
      status: 'GEMINI_OUTCOME_UNCERTAIN',
      trace_id: 'OMG-TRC-102EDD18',
      error: { stage: 'public_youtube_council_decision', classification: 'PROVIDER_UNVERIFIED', http_status: null, trace_id: 'OMG-TRC-102EDD18' },
    }));
  sql.prepare(`INSERT INTO omega_resource_reservations (id, channel_id, correlation_id, idempotency_key, day_key, call_category, units_reserved, units_actual, estimated_cost_usd, status, created_at, updated_at)
    VALUES ('RES-G1','tamanina_space','OMG-PRIOR-CORR',?,?,'operations:primary_llm:provider:studio-free:gemini-3.8-flash',1,1,0,'RECONCILED',datetime('now','-20 minutes'),datetime('now','-20 minutes'))`)
    .run(`public-gemini:council-public:${today}`, today);
  sql.prepare(`INSERT INTO omega_resource_reservations (id, channel_id, correlation_id, idempotency_key, day_key, call_category, units_reserved, units_actual, estimated_cost_usd, status, created_at, updated_at)
    VALUES ('RES-S1','tamanina_space','OMG-PRIOR-CORR',?,?,'operations:primary_llm:provider:sandbase-shared-free',1,1,0,'RECONCILED',datetime('now','-20 minutes'),datetime('now','-20 minutes'))`)
    .run(`shared-sandbase:council-public:${today}`, today);

  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_GEMINI_VISION_ONLY: 'false',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_WORKERS_AI_EMERGENCY_ENABLED: 'true',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.10',
  };

  let gemCalls = 0;
  let paidCalls = 0;
  const mockFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      gemCalls += 1;
      throw new DOMException('Simulated Gemini timeout', 'TimeoutError');
    }
    if (u.includes('api.sandbase.ai/v1/chat/completions')) {
      const body = JSON.parse(init.body);
      if (body.model === EMERGENCY_PAID_SANDBASE_MODEL) {
        paidCalls += 1;
        return Response.json({
          id: 'sb-council-rescue-1',
          model: EMERGENCY_PAID_SANDBASE_MODEL,
          choices: [{ message: { content: JSON.stringify({ growth_diagnosis_ar: 'تشخيص موثق', today_primary_slot: { topic_ar: 'فكرة جديدة', hook_ar: 'خطاف', decision: 'APPROVE_SLOT' } }) } }],
          usage: { prompt_tokens: 900, completion_tokens: 400, total_tokens: 1300, cost_usd: 0.0028 },
        });
      }
      return new Response('busy', { status: 503 });
    }
    return new Response('not found', { status: 404 });
  };

  // Run with fetchImpl injected directly via executePublicCouncilDecision -> must reopen FAILED row with :cr1,
  // hit Gemini timeout, and IMMEDIATELY fail over to Tier-4 Paid Emergency (even with GEMINI_VISION_ONLY='false'!)
  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  let res;
  try {
    res = await measuredRequest(env, () => executePublicCouncilDecision(db, env, {
      councilDate: today,
      publicSubscribers: 45,
      publicVideoCount: 12,
      resumeScheduledCouncil: true,
    }));
  } finally {
    globalThis.fetch = origFetch;
  }

  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.provider, 'sandbase_deepseek_paid_emergency');
  assert.equal(res.scheduled_backup, true);
  assert.equal(res.failover_triggered, true);
  assert.ok(res.prior_trace_id, 'must preserve prior_trace_id for meeting.js verification');
  assert.equal(gemCalls, 1, 'reopened :cr1 attempt must get a fresh Gemini reservation without GEMINI_ALREADY_CLAIMED');
  assert.equal(paidCalls, 1, 'must fail over cleanly to capped SandBase Paid Emergency');
  const settled = sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key=?').get(auditKey);
  assert.equal(settled.status, 'COMPLETED');
  assert.equal(JSON.parse(settled.response_json).council_retry_count, 1);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM omega_emergency_spend_ledger WHERE status='SETTLED'").get().n, 1);
});

test('Dec 22 P0 regression: maybeDispatchLateStudioRender catches up ready episodes outside 16:15/19:15 while respecting 2/day cap, active locks, active GitHub runs, and cooldown', async () => {
  const fs = await import('node:fs');
  const { maybeDispatchLateStudioRender } = await import('../functions/_omega-autonomous-institution.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INT DEFAULT 1);
    INSERT INTO creator_channels VALUES ('tamanina_space', 1);
    CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INT DEFAULT 0);
    INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
    CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, omega_enabled INT DEFAULT 1, kill_switch_active INT DEFAULT 0);
    INSERT INTO omega_control_state VALUES ('global', 1, 0);
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, status TEXT);
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, publish_status TEXT, youtube_video_id TEXT, created_at TEXT, updated_at TEXT);
  `);
  sql.exec(fs.readFileSync(new URL('../migrations/0026_studio_integrity.sql', import.meta.url), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = { prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }) };
  const env = { DB: db, P2MEDIA_RUNTIME_ENV: 'production', GITHUB_DISPATCH_TOKEN: 'gh_tok' };
  const date = '2026-12-22';

  let dispatches = 0;
  let activeRuns = [];
  const mockFetch = async (url, init) => {
    if (String(url).includes('/runs?')) return Response.json({ workflow_runs: activeRuns });
    if (String(url).includes('/dispatches')) {
      dispatches += 1;
      const body = JSON.parse(init.body);
      assert.equal(body.inputs.channel_id, 'tamanina_space');
      assert.equal(body.inputs.publish_youtube, 'true');
      return new Response(null, { status: 204 });
    }
    return new Response('err', { status: 500 });
  };

  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-LATE-1','tamanina_space','ypp_approved_ready_to_render','','2026-12-22T15:00:00Z','2026-12-22T15:00:00Z')`).run();

  // 1) Before 10:30 quota reset OR right on 16:15/19:15 fixed cron -> OUTSIDE_CATCHUP_WINDOW
  const beforeReset = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '10:15', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(beforeReset.reason, 'OUTSIDE_CATCHUP_WINDOW');
  const onCron = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '16:15', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(onCron.reason, 'OUTSIDE_CATCHUP_WINDOW');
  const onCron2 = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '19:15', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(onCron2.reason, 'OUTSIDE_CATCHUP_WINDOW');

  // 2) Active GitHub run -> fail-closed
  activeRuns = [{ id: 99, status: 'in_progress' }];
  const busy = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '11:45', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(busy.reason, 'STUDIO_ALREADY_RUNNING');
  activeRuns = [];

  // 3) Active studio lock -> blocked
  sql.prepare(`INSERT INTO omega_idempotency_keys VALUES ('studio-active:tamanina_space:EP-X','studio_active','tamanina_space','IN_PROGRESS')`).run();
  const locked = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '11:45', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(locked.reason, 'ACTIVE_STUDIO_LOCK');
  sql.exec('DELETE FROM omega_idempotency_keys');

  // 3b) Old published videos whose updated_at was touched today by YouTube stats sync MUST NOT block today's early render!
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-OLD-1','tamanina_space','published_youtube_verified','old1','2026-12-10T10:00:00','2026-12-22T10:16:22')`).run();
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-OLD-2','tamanina_space','published_youtube_verified','old2','2026-12-10T16:00:00','2026-12-22T10:16:22')`).run();

  // 4) Early morning render at 11:45 (right after episode ready, 6+ hours before 18:30 publishAt!) -> dispatches once, then enforces 40m cooldown
  const ok1 = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '11:45', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_000_000 });
  assert.equal(ok1.dispatched, true);
  assert.equal(ok1.reason, 'DISPATCHED_EARLY_STUDIO_RENDER');
  const cd = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '12:00', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 1_900_000 });
  assert.equal(cd.reason, 'COOLDOWN_OR_CAP');
  assert.equal(dispatches, 1);

  // 5) Once 2 episodes published/scheduled today -> WINDOW_DAILY_TARGET_MET (never exceeds 2 Shorts/day!)
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-PUB-1','tamanina_space','published_youtube_verified','vid1','2026-12-22T10:00:00Z','2026-12-22T10:30:00Z')`).run();
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-PUB-2','tamanina_space','youtube_upload_scheduled','vid2','2026-12-22T11:00:00Z','2026-12-22T11:30:00Z')`).run();
  const full = await maybeDispatchLateStudioRender(env, { cairo: { date, hhmm: '13:30', offset: '+2 hours' }, fetchImpl: mockFetch, nowMs: 9_000_000 });
  assert.equal(full.dispatched, false);
  assert.equal(full.reason, 'WINDOW_DAILY_TARGET_MET');
  assert.equal(dispatches, 1);
});

test('Dec 22 noise regression: discoverLiveInstitutionalSignals ignores settled FAILED executive_specialist_delegation chat tasks while preserving active RUNNING delegations & real COUNCIL_ASSIGNMENT failures', async () => {
  const { discoverLiveInstitutionalSignals } = await import('../functions/_omega-autonomous-institution.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_external_reconciliation (id TEXT PRIMARY KEY, channel_id TEXT, status TEXT, external_ref_id TEXT, updated_at TEXT);
    CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, status TEXT, consecutive_failures INT, cooldown_until TEXT, last_error_code TEXT, updated_at TEXT);
    CREATE TABLE omega_tasks (id TEXT PRIMARY KEY, channel_id TEXT, task_type TEXT, status TEXT, retry_count INT, max_retries INT, error_msg TEXT, checkpoint_json TEXT, correlation_id TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_reasoning_checkpoints (id TEXT PRIMARY KEY, channel_id TEXT, capability TEXT, employee_id TEXT, status TEXT, last_error TEXT, correlation_id TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, youtube_video_id TEXT, qa_report_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT);
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, status TEXT, response_json TEXT, updated_at TEXT);
    CREATE TABLE omega_telegram_outbox (id TEXT PRIMARY KEY, channel_id TEXT, category TEXT, status TEXT, retry_safe INT, created_at TEXT, updated_at TEXT);
    CREATE TABLE creator_budget_daily (day_utc TEXT, provider TEXT, used_neurons REAL, ceiling_neurons REAL, updated_at TEXT);
    CREATE TABLE omega_execution_traces (execution_id TEXT PRIMARY KEY, channel_id TEXT, capability TEXT, latency_ms INT, observed_outcome TEXT, created_at TEXT);
  `);
  const recent = new Date().toISOString();
  const stale = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  // Settled FAILED Telegram chat delegation -> MUST NOT trigger escalation noise
  sql.prepare(`INSERT INTO omega_tasks VALUES ('OMG-TSK-DEL-OLD','tamanina_space','executive_specialist_delegation','FAILED',0,1,'GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE','{}','C1',?,?)`).run(recent, recent);
  // Actively stuck RUNNING delegation > 25m -> MUST still trigger
  sql.prepare(`INSERT INTO omega_tasks VALUES ('OMG-TSK-DEL-STUCK','tamanina_space','executive_specialist_delegation','RUNNING',0,1,'','{}','C2',?,?)`).run(stale, stale);
  // Real FAILED workday COUNCIL_ASSIGNMENT -> MUST still trigger
  sql.prepare(`INSERT INTO omega_tasks VALUES ('OMG-TSK-WD-REAL','tamanina_space','COUNCIL_ASSIGNMENT','FAILED',0,2,'WORKDAY_ARTIFACT_UNVERIFIED','{}','C3',?,?)`).run(recent, recent);

  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = { prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }) };
  const sigs = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  const taskIds = sigs.filter((s) => s.signal_type === 'failed_or_unverified_task').map((s) => s.evidence_id);
  assert.ok(!taskIds.includes('OMG-TSK-DEL-OLD'), 'settled FAILED Telegram delegation must not spam escalations');
  assert.ok(taskIds.includes('OMG-TSK-DEL-STUCK'), 'actively stuck RUNNING delegation must still alert');
  assert.ok(taskIds.includes('OMG-TSK-WD-REAL'), 'real COUNCIL_ASSIGNMENT failure must still alert');
});

test('Dec 22 P0 regression: followupVerdicts & release receipt gates accept capped sandbase_deepseek_paid_emergency (<= $0.05) and reject unapproved paid costs', async () => {
  const { followupVerdicts } = await import('../functions/_omega-public-workday.js');
  const plan = {
    today_primary_slot: { decision: 'APPROVE_SLOT' },
    today_secondary_slot: { decision: 'APPROVE_SLOT' },
  };
  const makeReview = (receipt) => [{
    job: { review: true, owner_role_id: 'AGT-01' },
    artifact: {
      employee_id: 'AGT-01',
      receipt,
      text_ar: JSON.stringify({ slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' } }),
    },
  }];
  assert.deepEqual(followupVerdicts(plan, makeReview({ response_id: 'r1', provider: 'sandbase_deepseek_paid_emergency', cost_usd: 0.004 })), { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' });
  assert.deepEqual(followupVerdicts(plan, makeReview({ response_id: 'r2', provider: 'sandbase_deepseek_paid_emergency', cost_usd: 0.09 })), { primary: 'HOLD_DAY', secondary: 'HOLD_DAY' });
  assert.deepEqual(followupVerdicts(plan, makeReview({ response_id: 'r3', provider: 'unknown_paid', cost_usd: 0.004 })), { primary: 'HOLD_DAY', secondary: 'HOLD_DAY' });
});

test('Dec 22 studio-release regression: cooldown SANDBASE_HTTP_503 triggers studioFallback, dual-cooldown null response throws retryable PROVIDER_HTTP_503 (not terminal INVALID_PROVIDER_PAYLOAD), and sandbase :free 429 never blocks paid model', async () => {
  const fs = await import('node:fs');
  const { studioCall } = await import('../functions/_studio-flight.js');

  // 1) studioFallback recognizes string SANDBASE_HTTP_503/429/504 when dsHealth.cooldown_active leaves dsResult.status undefined
  const dualSrc = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/execute-dual-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(dualSrc, /\^?\(\?:SANDBASE\|GEMINI\)_HTTP_\(\?:429\|503\|504\)/);

  // 2) studioCall classifies dual-cooldown null response (0 HTTP calls) as retryable PROVIDER_HTTP_503, while real empty payload stays INVALID_PROVIDER_PAYLOAD
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, updated_at TEXT);
    CREATE TABLE omega_audit_log (id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT);
    INSERT INTO omega_idempotency_keys VALUES ('k1','studio_workday_release','tamanina_space','own1','IN_PROGRESS',datetime('now'));
  `);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = {
    prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
  const baseFlight = { db, key: 'k1', owner: 'own1', channel: 'tamanina_space', step: 'writer', attempt: 0, cooldowns: new Map(), blocked: new Set() };

  // Dual-cooldown skip -> invoke returns null without calling fetchImpl -> retryable PROVIDER_HTTP_503!
  await assert.rejects(studioCall(baseFlight, async () => null), /PROVIDER_HTTP_503/);
  // Real malformed payload returned -> still INVALID_PROVIDER_PAYLOAD!
  await assert.rejects(studioCall({ ...baseFlight, valid: () => false }, async () => ({ text: 'bad' })), /INVALID_PROVIDER_PAYLOAD/);

  // 3) Free sandbase 429 cooldown does NOT block paid sandbase model inside studioCall
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body || '{}');
    if (String(body.model || '').endsWith(':free')) return new Response('busy', { status: 429, headers: { 'retry-after': '120' } });
    return Response.json({ id: 'paid-ok', choices: [{ message: { content: '{"ok":true}' } }] });
  };
  try {
    const out = await studioCall({ ...baseFlight, valid: () => true }, async (f) => {
      const r1 = await f('https://api.sandbase.ai/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'deepseek/deepseek-v4.1-flash:free' }) });
      assert.equal(r1.status, 429);
      const r2 = await f('https://api.sandbase.ai/v1/chat/completions', { method: 'POST', body: JSON.stringify({ model: 'deepseek/deepseek-v4.1-flash' }) });
      assert.equal(r2.status, 200);
      return {
        text: '{"ok":true}',
        provider: 'sandbase_deepseek_paid_emergency',
        model: 'deepseek/deepseek-v4.1-flash',
        failover_triggered: true,
        provider_response: { usage: { cost_usd: 0.003, cost_evidence_source: 'TOKEN_ESTIMATED' } },
      };
    });
    assert.equal(out.provider, 'sandbase_deepseek_paid_emergency');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Dec 22 Telegram regression: GEMINI_COOLDOWN_ACTIVE with SandBase :free in cooldown escalates to Tier-3 Workers AI / Tier-4 Paid Emergency instead of leaving messages TG_WAITING forever, and multi-round paid calls use unique keys', async () => {
  const { runPrivateTelegramGemini } = await import('../functions/_omega-dual-intelligence.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INT DEFAULT 1);
    INSERT INTO creator_channels VALUES ('tamanina_space', 1);
    CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, status TEXT, consecutive_failures INT, cooldown_until TEXT, last_error_code TEXT, last_error TEXT, updated_at TEXT);
  `);
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { const info = sql.prepare(q).run(...args); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  });
  const db = {
    prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }),
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
    async exec(s) { sql.exec(s); },
  };
  await ensureOmegaTables(db);
  sql.exec("UPDATE omega_control_state SET omega_enabled=1, kill_switch_active=0 WHERE id='global'");
  const futureIso = new Date(Date.now() + 600_000).toISOString();
  sql.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, consecutive_failures, cooldown_until, last_error_code, last_error, updated_at) VALUES (?,?,?,?,?,?,datetime('now'))`).run('deepseek_free', 'COOLDOWN', 4, futureIso, 'SANDBASE_HTTP_503', 'sandbase_http_503');
  sql.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, consecutive_failures, cooldown_until, last_error_code, last_error, updated_at) VALUES (?,?,?,?,?,?,datetime('now'))`).run('gemini', 'COOLDOWN', 1, futureIso, 'GEMINI_HTTP_429', 'quota');
  sql.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, consecutive_failures, cooldown_until, last_error_code, last_error, updated_at) VALUES (?,?,?,?,?,?,datetime('now'))`).run('gemini_public_audience', 'COOLDOWN', 1, futureIso, 'GEMINI_HTTP_429', 'quota');

  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_COMPLEXITY_ROUTER_ENABLED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_VISION_ONLY: 'false',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.10',
  };

  let paidHits = 0;
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body || '{}');
    assert.equal(body.model, EMERGENCY_PAID_SANDBASE_MODEL);
    paidHits += 1;
    return Response.json({
      id: `tg-paid-${paidHits}`,
      model: EMERGENCY_PAID_SANDBASE_MODEL,
      choices: [{ message: { content: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: `رد فوري ${paidHits}` }) } }],
      usage: { prompt_tokens: 400, completion_tokens: 100, total_tokens: 500, cost_usd: 0.002 },
    });
  };

  // Two consecutive rounds sharing the exact same correlationId must BOTH succeed (no GEMINI_COOLDOWN_ACTIVE drop & no duplicate key block!)
  const r1 = await runPrivateTelegramGemini(env, 'ايه الاخبار المجلس وحلقات', {
    channelId: 'tamanina_space',
    correlationId: 'OMG-TG-EX-SAME',
    employeeId: 'AGT-10',
    model: 'gemini-3.8-flash',
    thinking: 'medium',
    fetchImpl: mockFetch,
  });
  assert.equal(r1.executionKind, 'QUALIFIED_FALLBACK', JSON.stringify(r1));
  const r2 = await runPrivateTelegramGemini(env, 'صياغة الرد النهائي', {
    channelId: 'tamanina_space',
    correlationId: 'OMG-TG-EX-SAME',
    employeeId: 'AGT-10',
    model: 'gemini-3.8-flash',
    thinking: 'medium',
    fetchImpl: mockFetch,
  });
  assert.equal(r2.executionKind, 'QUALIFIED_FALLBACK', JSON.stringify(r2));
  assert.equal(paidHits, 2);
});

test('Dec 22 Telegram script inspection: inspect_episode_script returns verbatim Arabic scene voiceover, hook, schedule, and Council rationale for ready episodes', async () => {
  const { EXECUTIVE_TOOL_REGISTRY } = await import('../functions/_omega-executive-tools.js');
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, format TEXT, title_ar TEXT, hook_ar TEXT, description_ar TEXT, script_json TEXT, publish_status TEXT, ypp_score INT, youtube_video_id TEXT, created_at TEXT);
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, decision_json TEXT);
  `);
  sql.prepare(`INSERT INTO creator_meetings VALUES ('CMTG-PUB:tamanina_space:2026-12-22','tamanina_space',?)`).run(JSON.stringify({
    today_primary_slot: { topic_ar: 'توكل عملي', why_chosen_ar: 'تلبية احتياج الجمهور للطمأنينة اليومية العملية' },
  }));
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-TEST-1','tamanina_space','CMTG-PUB:tamanina_space:2026-12-22','short','عنوان تجريبي','هوك قوي','وصف',?,'ypp_approved_ready_to_render',100,'','2026-12-22T12:00:00')`).run(JSON.stringify({
    verse_mode: 'REFLECTION_ONLY',
    visual_engine: 'engine_b_stock_footage',
    recommended_publish_time_cairo: '18:30',
    scheduled_publish_at: '2026-12-22T16:30:00Z',
    workday_provenance: { slot: 'primary' },
    scenes: [
      { voiceover: 'مشهد البداية: لما تحس بضغط، ابدأ بخطوة صغيرة وتوكل على الله.' },
      { voiceover: 'مشهد الختام: الطمأنينة بتيجي لما تعمل اللي عليك وتسيب الباقي على ربنا.' },
    ],
  }));
  const wrap = (q, args = []) => ({
    async first() { return sql.prepare(q).get(...args) || null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
  });
  const db = { prepare: (q) => ({ ...wrap(q), bind: (...a) => wrap(q, a) }) };

  const res = await EXECUTIVE_TOOL_REGISTRY.inspect_episode_script.execute({ db, channelId: 'tamanina_space' }, {});
  assert.equal(res.ok, true);
  assert.equal(res.data.episodes.length, 1);
  assert.equal(res.data.episodes[0].id, 'EP-TEST-1');
  assert.match(res.data.episodes[0].script_text_ar, /مشهد البداية/);
  assert.match(res.data.episodes[0].script_text_ar, /مشهد الختام/);
  assert.match(res.data.episodes[0].why_chosen_ar, /احتياج الجمهور/);
  assert.ok(JSON.stringify(res.data).length < 3200, 'script payload must stay cleanly below synthesis TOTAL_CAP=3200');
});

test('Dec 31 Long-Form Failover Stability: Mini Council joins capped paid emergency + fast paced Flash + OpenRouter skipGeminiReserve unlock + Stage 1A checkpoint', async () => {
  const { planBackupGeminiEmergencyAttempts } = await import('../functions/_domain/provider/dual-routing-policies.js');
  const { callOpenRouterEmergency } = await import('../functions/_infrastructure/providers/openrouter-emergency-gateway.js');
  const { measuredRequest, requestContext } = await import('../functions/_studio-transport.js');
  const { runMiniLongformCouncil } = await import('../functions/_application/media/release-longform-episode-use-case.js');

  // 1) Long-Form Mini Council Pitch & Khalid Veto inherit the exact same capped Paid Emergency allow-list (inside $0.20/day D1 cap)
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'longform_mini_council_pitch', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'longform_mini_council_khalid_veto', channelId: 'tamanina_space' }), true);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv({ P2MEDIA_PREVIEW_ISOLATED: 'true' }), { capability: 'longform_mini_council_pitch', channelId: 'tamanina_space' }), false);
  assert.equal(isEmergencyPaidEnabled(makeProdEnv(), { capability: 'longform_mini_council_pitch', channelId: 'zozo_crew' }), false);

  // 2) Backup Gemini pacing routes Long-Form Mini Council through fast interleaved k1/k2 Flash (zero slow thinking overhead)
  const lfPlan = planBackupGeminiEmergencyAttempts({
    capability: 'longform_mini_council_pitch',
    budgetLeftMs: 75000,
    strictStrongOnly: true,
    backupKeyCount: 2,
  });
  assert.equal(lfPlan.mode, 'workday_paced');
  assert.equal(lfPlan.attempts[0].model, 'gemini-3.8-flash');
  assert.equal(lfPlan.attempts[1].keyIndex, 1);
  assert.equal(lfPlan.shouldUseThinking('gemini-3.8-flash', 75000), false);
  assert.ok(lfPlan.computeAttemptTimeoutMs(75000, 'gemini-3.8-flash') <= 20000);

  // 3) OpenRouter skipGeminiReserve=true unlocks remaining Worker budget when running AFTER Gemini Backup already finished
  const tightStart = Date.now() - 83000; // ~18.5s remaining before 101.5s budget ceiling (< 22s Gemini reserve!)
  let orCalls = 0;
  const mockOrFetch = async (_url, init) => {
    orCalls += 1;
    const b = JSON.parse(init.body);
    return Response.json({
      id: 'gen-or-after-gem-ok',
      model: b.model,
      choices: [{ message: { content: '{"ok":true,"note":"تم الإنقاذ بنجاح"}' } }],
      usage: { prompt_tokens: 80, completion_tokens: 30, total_tokens: 110, cost: 0 },
    });
  };
  const envWithBoth = {
    P2MEDIA_RUNTIME_ENV: 'production',
    DB: { prepare: () => ({ bind: () => ({ first: async () => null, run: async () => ({ success: true }) }), first: async () => null, run: async () => ({ success: true }) }) },
    OPENROUTER_API_KEY: 'sk-or-v1-test-key-000000000',
    GEMINI_API_KEY_BACKUP: 'AIzaTestBackupKey',
  };
  const skippedRes = await measuredRequest(envWithBoth, () => {
    requestContext().start = tightStart;
    return callOpenRouterEmergency(null, envWithBoth, {
      prompt: 'اختبار حجز 22 ثانية',
      jsonMode: true,
      skipGeminiReserve: false,
      fetchImpl: mockOrFetch,
    });
  });
  assert.equal(skippedRes, null, 'Default skipGeminiReserve=false must still reserve 22s for Gemini Backup');
  assert.equal(orCalls, 0);

  const unlockedRes = await measuredRequest(envWithBoth, () => {
    requestContext().start = tightStart;
    return callOpenRouterEmergency(null, envWithBoth, {
      prompt: 'اختبار فك الحجز بعد جيميناي',
      jsonMode: true,
      skipGeminiReserve: true,
      fetchImpl: mockOrFetch,
    });
  });
  assert.equal(unlockedRes?.ok, true, 'skipGeminiReserve=true must execute cleanly after Gemini Backup already finished');
  assert.equal(orCalls, 1);

  // 4) Stage 1A pitches_checkpoint resumes directly at Stage 1B (Khalid) with 0 Stage 1A LLM calls
  const savedPitches = [
    {
      title_ar: 'الليلة التي غيّرت خريطة الطريق كله',
      topic_ar: 'رحلة تخطيط وتوكل عملية في السيرة',
      hook_ar: 'لماذا اتجه القافلة جنوباً حين كان الهدف شمالاً؟',
      why_longform_not_stretched_short_ar: 'قوس سردي من 6 محطات مترابطة يستحق 7 دقائق كاملة.',
      chapter_outline_ar: ['الفصل 1', 'الفصل 2', 'الفصل 3', 'الفصل 4', 'الفصل 5', 'الفصل 6'],
      visual_angle_ar: 'خرائط تضاريس ومشاهد ليلية سينمائية',
      recommended_engine: 'engine_athar_cinema',
    },
    {
      title_ar: 'كيف تصنع الطمأنينة في قلب الضجيج اليومي',
      topic_ar: 'تجربة عملية لهدوء النفس في شوارع القاهرة',
      hook_ar: 'في وسط الزحام، لحظة صمت واحدة بتكشف الحقيقة.',
      why_longform_not_stretched_short_ar: 'تحليل عملي متعدد الفصول.',
      chapter_outline_ar: ['الفصل 1', 'الفصل 2', 'الفصل 3', 'الفصل 4', 'الفصل 5', 'الفصل 6'],
      visual_angle_ar: 'لقطات مدينة حقيقية وإضاءة فجر',
      recommended_engine: 'engine_d_hybrid',
    },
  ];
  const khalidFetchCalls = [];
  const resFromCheckpoint = await runMiniLongformCouncil(
    { GEMINI_API_KEY: 'AIzaTestDirectKey', P2MEDIA_RUNTIME_ENV: 'test', P2MEDIA_DUAL_INTELLIGENCE_MODE: 'off' },
    {
      db: null,
      channelId: 'tamanina_space',
      chRow: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
      lfPolicy: { chapters_min: 6, chapters_max: 8 },
      missionDirectiveAr: 'هدف القناة: حسنات وطمأنينة',
      recentTitles: [],
      savedPitchesCheckpoint: { pitches: savedPitches, pitch_model: 'deepseek/deepseek-v4.1-flash' },
      fetchImpl: async (url) => {
        khalidFetchCalls.push(String(url));
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  verdict: 'SELECT',
                  winning_index: 0,
                  winning_score: 91,
                  summary_ar: 'الفكرة الأولى أعمق وتستحق 7 دقائق حقيقية.',
                  pitch_audits: [
                    { pitch_index: 0, score: 91, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false, critique_ar: 'قوية ومشوقة' },
                    { pitch_index: 1, score: 74, decision: 'VETO', is_stretched_short: false, is_preachy_or_boring: false, critique_ar: 'أقل عمقاً' },
                  ],
                  vetoed_reasons_ar: ['الفكرة الثانية أقل عمقاً'],
                  required_structural_fixes_ar: [],
                }),
              }],
            },
          }],
        });
      },
    },
  );
  assert.equal(resFromCheckpoint.ok, true);
  assert.equal(resFromCheckpoint.approved, true);
  assert.equal(resFromCheckpoint.pitch_model, 'deepseek/deepseek-v4.1-flash');
  assert.equal(khalidFetchCalls.length, 1, 'Resuming from Stage 1A checkpoint must make ONLY 1 LLM call (Stage 1B Khalid), never re-running Stage 1A');
});
