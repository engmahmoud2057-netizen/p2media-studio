import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';
import {
  ensureOmegaPhase2Tables,
  retrieveInstitutionalKnowledge,
} from '../functions/_omega-collective-brain.js';
import { recordAutonomousLearning } from '../functions/_omega-synapse-layer.js';
import {
  createForgeProposal,
  advanceForgeProposalStage,
  drainQueuedForgeProposalsToGate1,
  ensureForgeTables,
  getForgeOperationalSummary,
  registerForgeTool,
} from '../functions/_omega-forge-core.js';
import {
  executeAuthorizedExecutiveTool,
  readAutonomyTablesSummary,
} from '../functions/_omega-executive-tools.js';
import {
  discoverLiveInstitutionalSignals,
  runAutonomousProblemOwnershipCycle,
  recoverAutonomousDailyProductionLifecycle,
} from '../functions/_omega-autonomous-institution.js';
import { dispatchBoundedWorkdayTaskRecovery } from '../functions/_omega-public-workday.js';

function createInMemoryD1() {
  const raw = new DatabaseSync(':memory:');
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(stmt.sql); } catch (_) {}
  }
  return {
    raw,
    prepare(sql) {
      return {
        _params: [],
        bind(...params) {
          this._params = params.map((p) => (p === undefined ? null : p));
          return this;
        },
        async first() {
          const stmt = raw.prepare(sql);
          return stmt.get(...this._params) || null;
        },
        async all() {
          const stmt = raw.prepare(sql);
          return { success: true, results: stmt.all(...this._params) };
        },
        async run() {
          const stmt = raw.prepare(sql);
          const info = stmt.run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
    async batch(stmts) {
      const results = [];
      for (const s of stmts) results.push(await s.run());
      return results;
    },
  };
}

async function setupFullSchema(db) {
  await ensureDualIntelligenceTables(db);
  await ensureOmegaPhase2Tables(db);
  await ensureForgeTables(db);

  await db.prepare(`CREATE TABLE IF NOT EXISTS creator_channels (
    id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT, youtube_channel_id TEXT,
    auto_pilot_enabled INTEGER DEFAULT 1, subscribers INTEGER DEFAULT 50, views_28d INTEGER DEFAULT 16970,
    watch_hours_28d REAL DEFAULT 85.37, avg_pct_viewed REAL DEFAULT 50.1, updated_at TEXT
  )`).run();
  await db.prepare(`INSERT OR IGNORE INTO creator_channels (id, name, handle, youtube_channel_id, auto_pilot_enabled, updated_at)
    VALUES ('tamanina_space', 'مساحة طمأنينة', '@tamanina', 'UCoB5AoiEPpWCSI0IWZ9b3IA', 1, datetime('now'))`).run();

  await db.prepare(`CREATE TABLE IF NOT EXISTS creator_agent_memory (
    id TEXT PRIMARY KEY, channel_id TEXT, agent_id TEXT, memory_type TEXT, content_ar TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS employee_individual_memory (
    id TEXT PRIMARY KEY, channel_id TEXT, employee_id TEXT, summary_ar TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS salma_learning_findings (
    id TEXT PRIMARY KEY, channel_id TEXT, finding_ar TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS creator_budget_daily (
    day_utc TEXT PRIMARY KEY, neurons_used REAL DEFAULT 0
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
    id TEXT PRIMARY KEY, channel_id TEXT, episode_id TEXT, decision_kind TEXT, operating_mode TEXT,
    initiated_by_agent_id TEXT, participating_agents_json TEXT, outside_scheduled_meeting INTEGER DEFAULT 0,
    new_value_json TEXT, verdict TEXT, block_code TEXT, explanation_ar TEXT, execution_trace_id TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_proposed_skills (
    id TEXT PRIMARY KEY, channel_id TEXT, proposer_agent_id TEXT, category TEXT, name TEXT,
    execution_mode TEXT, sandbox_verified INTEGER DEFAULT 0, status TEXT, shadow_mode INTEGER DEFAULT 1,
    correlation_id TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_external_reconciliation (
    id TEXT PRIMARY KEY, channel_id TEXT, status TEXT, external_ref_id TEXT, external_target TEXT,
    reconciliation_note TEXT, created_at TEXT, updated_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_provider_health (
    provider TEXT PRIMARY KEY, status TEXT, cooldown_until TEXT, consecutive_failures INTEGER DEFAULT 0,
    last_error_code TEXT, last_error TEXT, last_success_at TEXT, updated_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_reasoning_checkpoints (
    id TEXT PRIMARY KEY, idempotency_key TEXT, channel_id TEXT, employee_id TEXT, capability TEXT,
    status TEXT, last_error TEXT, correlation_id TEXT, created_at TEXT, updated_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox (
    id TEXT PRIMARY KEY, channel_id TEXT, category TEXT, priority TEXT, title_ar TEXT, body_ar TEXT,
    evidence_ids_json TEXT, status TEXT, retry_count INTEGER DEFAULT 0, last_error TEXT, created_at TEXT, updated_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
    id TEXT PRIMARY KEY, channel_id TEXT, source_type TEXT, summary_ar TEXT, status TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_scientific_experiments (
    id TEXT PRIMARY KEY, channel_id TEXT, status TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS creator_episodes (
    id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, youtube_video_id TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS creator_meetings (
    id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT, decision_json TEXT, created_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS omega_activation_state (
    id TEXT PRIMARY KEY, operating_mode TEXT DEFAULT 'LIVE_ADAPTIVE', auto_protection_active INTEGER DEFAULT 0
  )`).run();
  await db.prepare(`INSERT OR IGNORE INTO omega_activation_state (id, operating_mode, auto_protection_active) VALUES ('global', 'LIVE_ADAPTIVE', 0)`).run();

  await db.prepare(`UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0 WHERE id = 'global'`).run();
}

test('P0-1: inspect_learning_synapse_fractal returns stored knowledge/SYNAPSE/FRACTAL with empty query_ar while keeping G16 approved=0 (zero unvalidated promotion)', async () => {
  const db = createInMemoryD1();
  await setupFullSchema(db);
  const now = new Date().toISOString();

  // Seed 1 channel FACT in omega_knowledge, 2 CANDIDATE SYNAPSE experiences, 1 pending transfer, 1 historical FRACTAL node/distillation, operational memories
  await db.prepare(
    `INSERT INTO omega_knowledge
      (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar, content_hash,
       provenance_json, confidence, limitations_ar, source_ref_id, quarantined, embedding_version, vector_json, observed_at, created_at, updated_at)
     VALUES ('KNW-HIST-STATS-tamanina_space', 'CHANNEL', 'tamanina_space', 'tamanina_space', 'FACT', 'channel_live_stats',
       'إحصائيات قناة مساحة طمأنينة الحية', 'المشتركون: 50 | المشاهدات: 16970', 'hash1', '{}', 0.95, 'تتأخر 24-48 ساعة', 'OMG-EVD-1', 0, 'char_ngram_v1', '{}', ?, ?, ?)`
  ).bind(now, now, now).run();

  await recordAutonomousLearning(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    problemContextAr: 'اختبار تعلم ذاتي مرشح 1',
    lessonAr: 'التحقق من الأثر قبل إعادة التشغيل يمنع التكرار.',
    evidenceIds: ['OMG-EVD-1'],
    confidence: 0.78,
  });
  await recordAutonomousLearning(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-13',
    problemContextAr: 'اختبار تعلم ذاتي مرشح 2',
    lessonAr: 'إعادة تفعيل فترات التهدئة المنتهية تحمي استمرارية المزود.',
    evidenceIds: ['OMG-EVD-2'],
    confidence: 0.8,
  });

  await db.prepare(
    `INSERT INTO omega_synapse_transfers
      (id, experience_id, source_agent_id, target_agent_id, source_channel_id, target_channel_id,
       transfer_scope, transferred_principle_ar, status, shadow_mode, correlation_id, created_at, updated_at)
     VALUES ('OMG-TRF-TEST1', 'OMG-EXP-1', 'AGT-03', 'AGT-04', 'tamanina_space', 'tamanina_space',
       'CROSS_EMPLOYEE', 'مبدأ اختباري', 'PENDING_INDEPENDENT_EVAL', 1, 'OMG-CORR-1', ?, ?)`
  ).bind(now, now).run();

  await db.prepare(
    `INSERT INTO omega_fractal_skill_nodes
      (id, version, skill_key, title_ar, domain, owner_agent_id, channel_scope, is_generalizable, node_kind, supporting_evidence_ids_json, status, created_at, updated_at)
     VALUES ('FRC-HIST-SKL-1', 1, 'cpu_ypp', 'إخراج CPU', 'production', 'AGT-05', 'tamanina_space', 1, 'COMPOSED_SKILL', '["OMG-EVD-1"]', 'VALIDATED', ?, ?)`
  ).bind(now, now).run();
  await db.prepare(
    `INSERT INTO omega_fractal_distillations
      (id, channel_scope, agent_id, artifact_kind, problem_pattern_ar, distilled_rule_json, source_evidence_ids_json, source_experience_ids_json, status, created_at)
     VALUES ('FRC-HIST-DST-1', 'tamanina_space', 'AGT-05', 'DETERMINISTIC_OPERATION', 'نمط CPU', '{}', '["OMG-EVD-1"]', '["SYN-1"]', 'VALIDATED', ?)`
  ).bind(now).run();

  await db.prepare(`INSERT INTO creator_agent_memory (id, channel_id, content_ar, created_at) VALUES ('M1', 'tamanina_space', 'ذاكرة', ?)`).bind(now).run();
  await db.prepare(`INSERT INTO employee_individual_memory (id, channel_id, employee_id, summary_ar, created_at) VALUES ('EM1', 'tamanina_space', 'AGT-10', 'فردية', ?)`).bind(now).run();
  await db.prepare(`INSERT INTO salma_learning_findings (id, channel_id, finding_ar, created_at) VALUES ('SL1', 'tamanina_space', 'رصد سلمى', ?)`).bind(now).run();

  // Direct browse mode on retrieveInstitutionalKnowledge with empty queryAr
  const browseRows = await retrieveInstitutionalKnowledge(db, { channelId: 'tamanina_space', employeeId: 'AGT-10', queryAr: '', includeCompanyWide: false });
  assert.equal(browseRows.length, 1);
  assert.equal(browseRows[0].id, 'KNW-HIST-STATS-tamanina_space');
  assert.equal(browseRows[0].retriever_used, 'scoped_recency_browse');

  // Tarek tool call with empty args {} (exact production call from OMG-TRC-59D13E3D!)
  const env = { DB: db, P2MEDIA_RUNTIME_ENV: 'production' };
  const res = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'inspect_learning_synapse_fractal',
    args: {},
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    founderAuthorized: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.data.knowledge_count, 1);
  assert.equal(res.data.g16_approved_knowledge_count, 0);
  assert.equal(res.data.g16_approved_synapse_transfers_count, 0);
  assert.equal(res.data.g16_verified_fractal_compositions_count, 0);
  assert.equal(res.data.synapse_stored_experiences_total, 2);
  assert.equal(res.data.synapse_experiences_by_status.CANDIDATE, 2);
  assert.equal(res.data.synapse_transfers_by_status.PENDING_INDEPENDENT_EVAL, 1);
  assert.equal(res.data.fractal_stored_skill_nodes_total, 1);
  assert.equal(res.data.fractal_distillations_total, 1);
  assert.equal(res.data.operational_memory_counts.creator_agent_memory, 1);
  assert.equal(res.data.operational_memory_counts.employee_individual_memory, 1);
  assert.equal(res.data.operational_memory_counts.salma_learning_findings, 1);
  assert.match(res.summary_ar, /مرشحة=2/);
  assert.match(res.summary_ar, /معتمدة G16=0/);
});

test('P0-2: readAutonomyTablesSummary accounts for all 17 collab rounds (including FOLLOWED_UP) and separates natural vs controlled ownership', async () => {
  const db = createInMemoryD1();
  await setupFullSchema(db);
  const now = new Date().toISOString();

  const statuses = [
    ...Array(12).fill('COMPLETED'),
    'FOLLOWED_UP',
    'OPEN', 'OPEN',
    'TIMED_OUT_ORPHAN', 'TIMED_OUT_ORPHAN',
  ];
  for (let i = 0; i < statuses.length; i++) {
    await db.prepare(
      `INSERT INTO omega_collab_events
        (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope,
         evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
       VALUES (?, ?, 'CORR', 'AGT-10', '["AGT-09"]', 'tamanina_space', '[]', 'obj', 'h', 2, 1, ?, ?, ?, ?)`
    ).bind(`EV-${i}`, `ik-${i}`, now, statuses[i], now, now).run();
  }

  // Seed 1 natural + 1 controlled autonomous_problem_ownership task
  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-OWN-NAT1', 'tamanina_space', 'autonomous_problem_ownership', 'COMPLETED', 'C1', ?, '', ?, ?)`
  ).bind(JSON.stringify({ trigger_slot: 'natural_lifecycle:production_continuation', signal_type: 'expired_provider_cooldown', final_action: 'HEAL_EXPIRED_COOLDOWN', execution_outcome: { executed: true, verified: true } }), now, now).run();

  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-OWN-CTL1', 'tamanina_space', 'autonomous_problem_ownership', 'COMPLETED', 'C2', ?, '', ?, ?)`
  ).bind(JSON.stringify({ trigger_slot: 'controlled_p0_autonomy_verification', signal_type: 'expired_provider_cooldown', final_action: 'HEAL_EXPIRED_COOLDOWN', execution_outcome: { executed: true, verified: true } }), now, now).run();

  const summary = await readAutonomyTablesSummary(db, 'tamanina_space', { limit: 10 });
  assert.equal(summary.omega_collab_events.total, 17);
  assert.equal(summary.omega_collab_events.accounting_verified, true);
  assert.equal(summary.omega_collab_events.by_status.COMPLETED, 12);
  assert.equal(summary.omega_collab_events.by_status.FOLLOWED_UP, 1);
  assert.equal(summary.omega_collab_events.by_status.OPEN, 2);
  assert.equal(summary.omega_collab_events.by_status.TIMED_OUT_ORPHAN, 2);
  assert.match(summary.omega_collab_events.status_breakdown_exact_ar, /FOLLOWED_UP=1/);
  assert.equal(summary.autonomous_problem_ownership.natural_autonomous_count, 1);
  assert.equal(summary.autonomous_problem_ownership.controlled_or_manual_count, 1);
});

test('P0-3: dispatchBoundedWorkdayTaskRecovery recovers AGT-05 WORKDAY_ARTIFACT_UNVERIFIED and zero-trace AGT-07 WORKER_RUNNER_LOST, but blocks replay when provider trace exists', async () => {
  const db = createInMemoryD1();
  await setupFullSchema(db);
  const now = new Date().toISOString();
  const wdKey = 'founder-live-workday:tamanina_space:2026-12-17';
  const corrId = 'OMG-WD-CFE5B0EA';

  const wdState = {
    workday_id: 'WD-fb81a444-20261217',
    date: '2026-12-17',
    commit_sha: 'fb81a444c42da8d199b0754f67847c824894a54f',
    history: [
      {
        job: { ordinal: 9, owner_role_id: 'AGT-07', task_id: 'OMG-TSK-AGT07-9', task_ar: 'راجع العنوان والثمبنيل' },
        worker_failure: { status: 'WORKER_RUNNER_LOST', outcome_unverified: true, receipt_verified: false },
      },
      {
        job: { ordinal: 10, owner_role_id: 'AGT-08', task_id: 'OMG-TSK-AGT08-10', task_ar: 'راجع SEO' },
        worker_failure: { status: 'WORKER_RUNNER_LOST', outcome_unverified: true, receipt_verified: false },
      },
    ],
    job: { ordinal: 17, owner_role_id: 'AGT-05', task_id: 'OMG-TSK-AGT05-17', task_ar: 'نفّذ الثمبنيل' },
    worker_failure: { status: 'WORKDAY_ARTIFACT_UNVERIFIED', trace_id: 'OMG-TRC-83B5313F', outcome_unverified: false, receipt_verified: true },
    pending: [],
  };

  await db.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'PARTIAL', ?, ?, ?)`
  ).bind(wdKey, corrId, JSON.stringify(wdState), now, now).run();

  // Task 17: AGT-05 WORKDAY_ARTIFACT_UNVERIFIED (recoverable)
  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-AGT05-17', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'FAILED', 0, 2, ?, ?, 'WORKDAY_ARTIFACT_UNVERIFIED', ?, ?)`
  ).bind(corrId, JSON.stringify(wdState.job), now, now).run();

  // Task 9: AGT-07 WORKER_RUNNER_LOST with ZERO traces (recoverable!)
  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-AGT07-9', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 2, ?, ?, 'WORKER_RUNNER_LOST', ?, ?)`
  ).bind(corrId, JSON.stringify(wdState.history[0].job), now, now).run();

  // Task 10: AGT-08 WORKER_RUNNER_LOST WITH an existing provider trace (MUST NOT REPLAY!)
  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-AGT08-10', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 2, ?, ?, 'WORKER_RUNNER_LOST', ?, ?)`
  ).bind(corrId, JSON.stringify(wdState.history[1].job), now, now).run();
  await db.prepare(
    `INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, observed_outcome, channel_id, correlation_id, created_at)
     VALUES ('OMG-TRC-AGT08-EXISTS', 'AGT-08', 'OMEGA-12.0', 'PENDING_OUTCOME', 'tamanina_space', ?, ?)`
  ).bind(corrId, now).run();

  let dispatchedUrls = [];
  const mockFetch = async (url) => {
    dispatchedUrls.push(String(url));
    return { ok: true, status: 204, json: async () => ({}) };
  };
  const env = { DB: db, GITHUB_DISPATCH_TOKEN: 'ghp_test_token', CF_PAGES_COMMIT_SHA: 'fb81a444c42da8d199b0754f67847c824894a54f' };

  // 1) AGT-08 with existing trace MUST be refused (no blind replay!)
  const blockedRes = await dispatchBoundedWorkdayTaskRecovery(env, { channelId: 'tamanina_space', taskId: 'OMG-TSK-AGT08-10', fetchImpl: mockFetch });
  assert.equal(blockedRes.recovered, false);
  assert.equal(blockedRes.code, 'RUNNER_LOST_PROVIDER_TRACE_EXISTS_DO_NOT_REPLAY');

  // 2) AGT-05 WORKDAY_ARTIFACT_UNVERIFIED recovers cleanly WITHOUT a new commit_sha!
  const recAgt05 = await dispatchBoundedWorkdayTaskRecovery(env, { channelId: 'tamanina_space', taskId: 'OMG-TSK-AGT05-17', fetchImpl: mockFetch });
  assert.equal(recAgt05.ok, true);
  assert.equal(recAgt05.recovered, true);
  assert.equal(recAgt05.retry_attempt, 1);
  assert.equal(recAgt05.reconciliation_mode, 'VERIFIED_NON_AMBIGUOUS_ARTIFACT_RETRY');
  assert.equal(recAgt05.dispatch_status, 'CONTINUATION_DISPATCHED');
  assert.equal(dispatchedUrls.length, 1);

  const task17After = await db.prepare('SELECT status, retry_count FROM omega_tasks WHERE id = ?').bind('OMG-TSK-AGT05-17').first();
  assert.equal(task17After.status, 'PENDING');
  assert.equal(task17After.retry_count, 1);

  // Reset workday back to PARTIAL to verify AGT-07 zero-trace WORKER_RUNNER_LOST recovery
  await db.prepare(`UPDATE omega_idempotency_keys SET status = 'PARTIAL' WHERE idempotency_key = ?`).bind(wdKey).run();
  const recAgt07 = await dispatchBoundedWorkdayTaskRecovery(env, { channelId: 'tamanina_space', taskId: 'OMG-TSK-AGT07-9', fetchImpl: mockFetch });
  assert.equal(recAgt07.ok, true);
  assert.equal(recAgt07.recovered, true);
  assert.equal(recAgt07.reconciliation_mode, 'ZERO_PROVIDER_TRACE_RECONCILED_RETRY');
  const task9After = await db.prepare('SELECT status, retry_count FROM omega_tasks WHERE id = ?').bind('OMG-TSK-AGT07-9').first();
  assert.equal(task9After.status, 'PENDING');
  assert.equal(task9After.retry_count, 1);
});

test('P0-4: Autonomous ownership cycle detects AGT-05 failure + expired Cairo-timestamp OPEN collab, dispatches real recovery (not RECONCILED_CLOSED), and records SYNAPSE candidate', async () => {
  const db = createInMemoryD1();
  await setupFullSchema(db);
  const now = new Date().toISOString();
  const expiredPastUtc = new Date(Date.now() - 90 * 60 * 1000).toISOString();
  // Simulate Cairo UTC+2 string that would fool string comparison against UTC
  const cairoAheadStr = new Date(Date.now() + 90 * 60 * 1000).toISOString().slice(0, 19);

  await db.prepare(
    `INSERT INTO omega_collab_events
      (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope,
       evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
     VALUES ('SUB-AGT-01-EXPIRED', 'ik-exp', 'CORR-EXP', 'AGT-10', '["AGT-01"]', 'tamanina_space', '[]', 'جولة منتهية', 'h', 1, 2, ?, 'OPEN', ?, ?)`
  ).bind(expiredPastUtc, cairoAheadStr, cairoAheadStr).run();

  const signals = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  assert.ok(signals.some((s) => s.signal_type === 'incomplete_delegation' && s.evidence_id === 'SUB-AGT-01-EXPIRED'),
    'Expired OPEN collab event must be detected via julianday(expires_at) even when updated_at is Cairo local time');

  // Now test full ownership cycle picking up a recoverable WORKDAY_ARTIFACT_UNVERIFIED failure
  const wdKey = 'founder-live-workday:tamanina_space:2026-12-17';
  const wdState = {
    workday_id: 'WD-test-20261217',
    date: '2026-12-17',
    commit_sha: 'fb81a444c42da8d199b0754f67847c824894a54f',
    history: [],
    job: { ordinal: 17, owner_role_id: 'AGT-05', task_id: 'OMG-TSK-OWN-TARGET17', task_ar: 'نفّذ الثمبنيل' },
    worker_failure: { status: 'WORKDAY_ARTIFACT_UNVERIFIED', outcome_unverified: false },
    pending: [],
  };
  await db.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-TEST17', 'PARTIAL', ?, ?, ?)`
  ).bind(wdKey, JSON.stringify(wdState), now, now).run();
  await db.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-OWN-TARGET17', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'FAILED', 0, 2, 'OMG-WD-TEST17', ?, 'WORKDAY_ARTIFACT_UNVERIFIED', ?, ?)`
  ).bind(JSON.stringify(wdState.job), now, now).run();

  const invokedAgents = [];
  const invokeEmployeeFn = async ({ employeeId, role }) => {
    invokedAgents.push({ employeeId, role });
    if (role === 'problem_owner') {
      return {
        ok: true,
        provider: 'sandbase_deepseek_free',
        model: 'deepseek/deepseek-v4.1-flash:free',
        response_id: 'resp-owner-1',
        provider_returned: true,
        spend_usd: 0,
        parsed: {
          diagnosis_ar: 'فشل مخرج AGT-05 غير ملتبس وقابل للاسترداد الذاتي',
          root_cause_ar: 'WORKDAY_ARTIFACT_UNVERIFIED بدون إعادة محاولة',
          proposed_action: 'DISPATCH_WORKDAY_TASK_RECOVERY',
          action_rationale_ar: 'إعادة جدولة المهمة بأمان ضمن max_retries وبتكلفة $0.00',
          requires_founder_escalation: false,
        },
      };
    }
    return {
      ok: true,
      provider: 'sandbase_deepseek_free',
      model: 'deepseek/deepseek-v4.1-flash:free',
      response_id: 'resp-critic-1',
      provider_returned: true,
      spend_usd: 0,
      parsed: {
        verdict: 'APPROVE_SAFE_ACTION',
        critique_ar: 'التشخيص موثق والإجراء آمن دون تكلفة أو نشر يوتيوب.',
        approved_action: 'DISPATCH_WORKDAY_TASK_RECOVERY',
        safety_verified: true,
      },
    };
  };

  const ownRes = await runAutonomousProblemOwnershipCycle(
    { DB: db },
    { channelId: 'tamanina_space', triggerSlot: 'natural_lifecycle:cloudflare_heartbeat', invokeEmployeeFn, sendProactiveTelegram: false },
  );
  assert.equal(ownRes.ok, true);
  assert.equal(ownRes.final_action, 'DISPATCH_WORKDAY_TASK_RECOVERY');
  assert.equal(invokedAgents.length, 2);
  assert.notEqual(invokedAgents[0].employeeId, invokedAgents[1].employeeId);

  const recoveredRow = await db.prepare('SELECT status, retry_count FROM omega_tasks WHERE id = ?').bind('OMG-TSK-OWN-TARGET17').first();
  assert.equal(recoveredRow.status, 'PENDING');
  assert.equal(recoveredRow.retry_count, 1);

  // SYNAPSE experience recorded as CANDIDATE only (never promoted without G16)
  const synRow = await db.prepare(`SELECT status FROM omega_synapse_experiences WHERE channel_scope = 'tamanina_space' ORDER BY created_at DESC LIMIT 1`).first();
  assert.equal(synRow.status, 'CANDIDATE');
});

test('P0-5: recoverAutonomousDailyProductionLifecycle actually invokes provider_quota_guard.mjs, reaps stale unuploaded locks, retires expired OPEN collab events, and drains queued FORGE PROPOSAL to GATE1', async () => {
  const db = createInMemoryD1();
  await setupFullSchema(db);
  const oldIso = new Date(Date.now() - 95 * 60 * 1000).toISOString();

  // Seed stale unuploaded lock (> 45m) + healthy provider + FORGE tool + queued PROPOSAL + expired OPEN collab event
  await db.prepare(
    `INSERT INTO omega_external_reconciliation (id, idempotency_key, request_fingerprint, correlation_id, channel_id, status, external_ref_id, external_target, created_at, updated_at)
     VALUES ('LOCK-STALE-95M', 'lock-stale-95m', 'fp-95m', 'OMG-CORR-95M', 'tamanina_space', 'INPROGRESS', '', 'studio_render', ?, ?)`
  ).bind(oldIso, oldIso).run();
  await db.prepare(
    `INSERT INTO omega_provider_health (provider, status, updated_at) VALUES ('deepseek/deepseek-v4.1-flash:free', 'HEALTHY', ?)`
  ).bind(new Date().toISOString()).run();

  await db.prepare(
    `INSERT INTO omega_collab_events
      (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope,
       evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
     VALUES ('OMG-CEV-STALE-OPEN', 'ik-so', 'CORR-SO', 'AGT-04', '["AGT-16"]', 'tamanina_space', '[]', 'جولة منتهية', 'h2', 4, 1, ?, 'OPEN', ?, ?)`
  ).bind(oldIso, oldIso, oldIso).run();

  // Register provider_quota_guard tool + its proposal (already PRODUCTION)
  const guardProp = await createForgeProposal(db, {
    channelId: 'tamanina_space',
    lab: 'intelligence',
    titleAr: 'حارس الحصص والأقفال المعلقة',
    summaryAr: 'حماية الحصص وتحرير الأقفال المعلقة',
    proposerEmployeeId: 'AGT-11',
    targetToolId: 'forge.intelligence.provider_quota_guard',
  });
  await db.prepare(`UPDATE omega_forge_proposals SET stage = 'PRODUCTION', founder_notified_at = ? WHERE id = ?`)
    .bind(new Date(Date.now() - 30 * 3600 * 1000).toISOString(), guardProp.proposal_id).run();
  await registerForgeTool(db, {
    tool_id: 'forge.intelligence.provider_quota_guard',
    version: '1.0.0',
    lab: 'intelligence',
    category: 'skills',
    entrypoint: 'forge/data_tools/provider_quota_guard.mjs',
    status: 'PRODUCTION',
    canary_pct: 100,
    provenance: { proposal_id: guardProp.proposal_id },
  });

  // Seed a queued PROPOSAL waiting for Gate 1 (like FRG-PRP-8F796A3A!)
  const queuedProp = await createForgeProposal(db, {
    channelId: 'tamanina_space',
    lab: 'intelligence',
    titleAr: 'محلل البقاء للمشاهدة للشورتس',
    summaryAr: 'سد فجوة stayed_to_watch_pct الفارغة',
    proposerEmployeeId: 'AGT-11',
    targetToolId: 'forge.intelligence.shorts_stayed_to_watch_analyzer',
  });
  await advanceForgeProposalStage(db, queuedProp.proposal_id, 'RESEARCH');
  await advanceForgeProposalStage(db, queuedProp.proposal_id, 'BRAINSTORMING');
  await advanceForgeProposalStage(db, queuedProp.proposal_id, 'CRITICISM');
  await advanceForgeProposalStage(db, queuedProp.proposal_id, 'PROPOSAL');

  // Verify drainQueuedForgeProposalsToGate1 promotes queued PROPOSAL -> GATE1_IDEA_PENDING and sends Telegram card
  const tgPosts = [];
  const mockFetch = async (url, init) => {
    if (String(url).includes('api.telegram.org')) {
      tgPosts.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 9901 } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  // Run natural lifecycle in recoveryOnly mode? No, run normal mode with suppressProactiveTelegram: false on mockFetch
  const res = await recoverAutonomousDailyProductionLifecycle(
    {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CREATOR_TELEGRAM_BOT_TOKEN: 'bot-test-token',
      CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    },
    {
      channelId: 'tamanina_space',
      triggerSlot: 'production_blocker_verification',
      fetchImpl: mockFetch,
      suppressProactiveTelegram: true,
    },
  );
  assert.equal(res.ok, true);
  assert.equal(res.expired_collab_reaped, 1);
  assert.equal(res.provider_quota_guard.guard_module_invoked, true);
  assert.equal(res.provider_quota_guard.locks_flagged_stale, 1);
  assert.equal(res.provider_quota_guard.locks_reaped, 1);
  assert.equal(res.forge_outcome_measurement.verdict, 'OBSERVED_REMEDIATED_VERIFIED');

  const lockAfter = await db.prepare(`SELECT status, reconciliation_note FROM omega_external_reconciliation WHERE id = 'LOCK-STALE-95M'`).first();
  assert.equal(lockAfter.status, 'RECONCILED_CANCELLED');
  assert.match(lockAfter.reconciliation_note, /provider_quota_guard/);

  const collabAfter = await db.prepare(`SELECT status FROM omega_collab_events WHERE event_id = 'OMG-CEV-STALE-OPEN'`).first();
  assert.equal(collabAfter.status, 'TIMED_OUT_ORPHAN');

  // Verify getForgeOperationalSummary exposes recent_outcome_runs with guard_module_invoked=true AND queued_proposals_awaiting_gate1
  const forgeSummaryBefore = await getForgeOperationalSummary(db, 'tamanina_space');
  assert.ok(forgeSummaryBefore.recent_outcome_runs.some((r) => r.guard_module_invoked === true));
  assert.ok(forgeSummaryBefore.queued_proposals_awaiting_gate1.includes(queuedProp.proposal_id));

  // Verify drainQueuedForgeProposalsToGate1 promotes queued proposal to GATE1_IDEA_PENDING + sends inline card, then respects 24h cap!
  const drain1 = await drainQueuedForgeProposalsToGate1(
    db,
    { CREATOR_TELEGRAM_BOT_TOKEN: 'bot-test-token', CREATOR_TELEGRAM_CHAT_ID: '6065493331' },
    { channelId: 'tamanina_space', fetchImpl: mockFetch, sendTelegram: true },
  );
  assert.equal(drain1.ok, true);
  assert.equal(drain1.status, 'PROMOTED_TO_GATE1_IDEA_PENDING');
  assert.equal(drain1.promoted_proposal_id, queuedProp.proposal_id);
  assert.equal(drain1.telegram_message_id, 9901);
  assert.equal(tgPosts.length, 1);
  assert.equal(tgPosts[0].reply_markup.inline_keyboard[0][0].callback_data, `forge:g1:approve:${queuedProp.proposal_id}`);

  // Second queued proposal within 24h MUST also be delivered immediately (zero 24h cap!)
  const queuedProp2 = await createForgeProposal(db, {
    channelId: 'tamanina_space',
    lab: 'intelligence',
    titleAr: 'مقترح ثانٍ خلال 24 ساعة',
    summaryAr: 'يجب تسليمه فوراً بدون أي سقف يومي',
    proposerEmployeeId: 'AGT-11',
  });
  await advanceForgeProposalStage(db, queuedProp2.proposal_id, 'RESEARCH');
  await advanceForgeProposalStage(db, queuedProp2.proposal_id, 'BRAINSTORMING');
  await advanceForgeProposalStage(db, queuedProp2.proposal_id, 'CRITICISM');
  await advanceForgeProposalStage(db, queuedProp2.proposal_id, 'PROPOSAL');

  const drain2 = await drainQueuedForgeProposalsToGate1(
    db,
    { CREATOR_TELEGRAM_BOT_TOKEN: 'bot-test-token', CREATOR_TELEGRAM_CHAT_ID: '6065493331' },
    { channelId: 'tamanina_space', fetchImpl: mockFetch, sendTelegram: true },
  );
  assert.equal(drain2.ok, true);
  assert.equal(drain2.status, 'PROMOTED_TO_GATE1_IDEA_PENDING');
  assert.equal(drain2.promoted_proposal_id, queuedProp2.proposal_id);
  assert.equal(drain2.delivered_count, 1);
});
