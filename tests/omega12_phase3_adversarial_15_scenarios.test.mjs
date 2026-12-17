import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { ensureOmegaPhase2Tables, runBoundedCollaboration } from '../functions/_omega-collective-brain.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import {
  deliverForgeProposalToFounderImmediately,
  ensureForgeTables,
  proposeAndDeliverForgeInvention,
  recordInFlightToolGapIfJustified,
} from '../functions/_omega-forge-core.js';
import {
  compileVerifiedExperienceUnit,
  prioritizeActiveLearningOpportunities,
} from '../functions/_omega-synapse-layer.js';
import {
  dispatchBoundedWorkdayTaskRecovery,
  dispatchProductionContinuationWorkflow,
  runDeterministicWorkdayRecoverySweep,
} from '../functions/_omega-public-workday.js';
import {
  authorizeDurableExecutiveTaskCreation,
  executeAuthorizedExecutiveTool,
} from '../functions/_omega-executive-tools.js';
import {
  discoverLiveInstitutionalSignals,
  evaluateInstitutionalGoalAlignment,
  runAutonomousProblemOwnershipCycle,
} from '../functions/_omega-autonomous-institution.js';
import {
  authorizeStudioUpload,
  claimStudioEpisode,
} from '../functions/_studio-atomic-claim.js';
import {
  classifyAndBuildQaRejectionPayload,
  releaseEpisodesFromCompletedWorkday,
  runQaAutoRemediationSweep,
} from '../functions/api/episodes.js';

function createIsolatedD1() {
  const raw = new DatabaseSync(':memory:');
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(stmt.sql); } catch { /* idempotent */ }
  }
  const wrapStmt = (sql) => {
    const bindArgs = (args) => ({
      async first() { return raw.prepare(sql).get(...args.map((p) => (p === undefined ? null : p))) ?? null; },
      async all() { return { results: raw.prepare(sql).all(...args.map((p) => (p === undefined ? null : p))) }; },
      async run() {
        const res = raw.prepare(sql).run(...args.map((p) => (p === undefined ? null : p)));
        return { success: true, meta: { changes: Number(res.changes || 0), last_row_id: res.lastInsertRowid } };
      },
    });
    return {
      bind: (...args) => bindArgs(args),
      first: () => bindArgs([]).first(),
      all: () => bindArgs([]).all(),
      run: () => bindArgs([]).run(),
    };
  };
  return {
    raw,
    prepare: (sql) => wrapStmt(sql),
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) { raw.exec(sql); return { ok: true }; },
  };
}

async function bootstrapIsolatedDb() {
  const db = createIsolatedD1();
  await ensureOmegaTables(db);
  await ensureOmegaPhase2Tables(db);
  await ensureLiveActivationTables(db);
  await ensureForgeTables(db);
  db.raw.exec(`
    CREATE TABLE IF NOT EXISTS creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT, youtube_channel_id TEXT, auto_pilot_enabled INTEGER DEFAULT 1, subscribers INTEGER DEFAULT 50, views_28d INTEGER DEFAULT 16970, ctr_percent REAL DEFAULT 2.03, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY, channel_id TEXT, format TEXT DEFAULT 'short', title_ar TEXT, hook_ar TEXT,
      description_ar TEXT, script_json TEXT, seo_json TEXT, ypp_score INTEGER DEFAULT 100,
      ypp_report_json TEXT, qa_report_json TEXT, publish_status TEXT, youtube_video_id TEXT,
      tiktok_publish_id TEXT, youtube_url TEXT, remediation_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_production_state (
      episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, prev_state TEXT,
      publish_idempotency_key TEXT, published_external_id TEXT, checkpoints_json TEXT, last_error TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT,
      chair_agent_id TEXT, live_stats_json TEXT, outliers_json TEXT, decision_json TEXT,
      model_used TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_budget_daily (day_utc TEXT PRIMARY KEY, neurons_used INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS yt_shorts_intelligence (
      id TEXT PRIMARY KEY, channel_id TEXT, video_id TEXT, views INTEGER, engaged_views INTEGER,
      avg_view_duration_sec REAL, avg_pct_viewed REAL, stayed_to_watch_pct REAL, comments INTEGER DEFAULT 0, evaluated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox (
      id TEXT PRIMARY KEY, channel_id TEXT, category TEXT, priority TEXT, title_ar TEXT, body_ar TEXT,
      evidence_ids_json TEXT, status TEXT, retry_count INTEGER DEFAULT 0, last_error TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_provider_health (
      provider TEXT PRIMARY KEY, status TEXT, cooldown_until TEXT, consecutive_failures INTEGER DEFAULT 0,
      last_error_code TEXT, last_error TEXT, last_success_at TEXT, updated_at TEXT
    );
    INSERT OR REPLACE INTO creator_channels (id, name, handle, niche_ar, youtube_channel_id, auto_pilot_enabled, updated_at) VALUES
      ('tamanina_space', 'مساحة طمأنينة', '@TamaninaSpace', 'خواطر إيمانية', 'UCoB5AoiEPpWCSI0IWZ9b3IA', 1, '2026-12-17T18:00:00Z'),
      ('zozo_crew', 'عائلة زوزو', '@ZozoCrew', 'قصص', 'UC0000000000000000000000', 0, '2026-12-10T09:00:00Z');
    INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
      VALUES ('global', 1, 0, 1, '2026-12-17T00:00:00Z');
    INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, updated_at)
      VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 1, 0, '2026-12-17T00:00:00Z');
  `);
  return db;
}

test('Adversarial 1 & 2: Unseen operational failure owned via independent two-agent cycle (not hardcoded); incomplete/unverified evidence strictly rejected', async () => {
  const db = await bootstrapIsolatedDb();
  const nowIso = new Date().toISOString();

  // Scenario 1: Previously unseen operational failure in audit log -> dynamic discovery + two separate independent cognitive calls
  db.raw.prepare(`INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
    VALUES ('AUD-UNSEEN-1', 'cinema_director', 'UNSEEN_FONT_SHAPING_REGRESSION', 'tamanina_space', 'OMG-UNSEEN-1', 'ERROR', '{"reason":"harfbuzz_ligature_fallback_missing"}', ?)`).run(nowIso);
  const env = { DB: db, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' };
  const invokedEmployees = [];
  const own = await runAutonomousProblemOwnershipCycle(env, {
    channelId: 'tamanina_space',
    triggerSlot: 'controlled_adversarial_test',
    sendProactiveTelegram: false,
    invokeEmployeeFn: async ({ employeeId, role }) => {
      invokedEmployees.push({ employeeId, role });
      if (role === 'problem_owner') {
        return {
          ok: true, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free',
          response_id: 'resp-adv-1', provider_returned: true, latency_ms: 1200, tokens: 350, spend_usd: 0,
          parsed: {
            diagnosis_ar: 'فشل غير مسبوق في تشكيل الخط العربي HarfBuzz أثناء الرندر.',
            root_cause_ar: 'نقص أداة فحص تشكيل الخط قبل دمج الإطارات.',
            proposed_action: 'RECORD_TOOL_GAP_AND_PROPOSAL',
            action_rationale_ar: 'تسجيل فجوة الأداة وفتح مقترح بوابة 1 بتكلفة $0.00.',
            requires_founder_escalation: false,
            expected_verification_ar: 'تسجيل إشارة فجوة الأداة في رادار FORGE.',
            uncertainty_ar: 'يتطلب اختباراً معزولاً على عينة خطوط.',
          },
          text: '{}',
        };
      }
      return {
        ok: true, provider: 'sandbase_deepseek_free', model: 'deepseek/deepseek-v4.1-flash:free',
        response_id: 'resp-adv-2', provider_returned: true, latency_ms: 1100, tokens: 320, spend_usd: 0,
        parsed: {
          verdict: 'APPROVE',
          critique_ar: 'التشخيص متسق مع الدليل AUD-UNSEEN-1 والإجراء آمن وضمن $0.00.',
          risks_ar: 'لا يمس الإنتاج المباشر قبل بوابة 1 و2.',
          recommended_action: 'RECORD_TOOL_GAP_AND_PROPOSAL',
        },
        text: '{}',
      };
    },
  });
  assert.equal(own.ok, true);
  assert.equal(invokedEmployees.length, 2);
  assert.notEqual(invokedEmployees[0].employeeId, invokedEmployees[1].employeeId);
  assert.equal(own.final_action, 'RECORD_TOOL_GAP_AND_PROPOSAL');

  // Scenario 2: Contradictory / incomplete / unverified evidence rejected fail-closed by SYNAPSE Experience Compiler
  const badExpNoEvd = await compileVerifiedExperienceUnit(db, env, {
    channel_scope: 'tamanina_space',
    source_agent_id: 'AGT-04',
    is_unverified_ai_reflection: true,
    supporting_evidence_ids: [],
    problem_context_ar: 'استنتاج بدون دليل',
    successful_solution_ar: 'حل مزعوم',
    uncertainty_ar: 'عالية',
    generalizable_principles: ['مبدأ'],
    applicable_conditions: ['شرط'],
    limitations_counterexamples: ['قيد'],
  });
  assert.equal(badExpNoEvd.ok, false);
  assert.equal(badExpNoEvd.code, 'UNVERIFIED_AI_REFLECTION_FORBIDDEN');

  const badExpFakeEvd = await compileVerifiedExperienceUnit(db, env, {
    channel_scope: 'tamanina_space',
    source_agent_id: 'AGT-04',
    supporting_evidence_ids: ['OMG-EVD-NONEXISTENT'],
    problem_context_ar: 'دليل غير موجود بالسجل',
    successful_solution_ar: 'حل',
    uncertainty_ar: 'عالية',
    generalizable_principles: ['مبدأ'],
    applicable_conditions: ['شرط'],
    limitations_counterexamples: ['قيد'],
  });
  assert.equal(badExpFakeEvd.ok, false);
  assert.equal(badExpFakeEvd.code, 'SUPPORTING_EVIDENCE_NOT_VERIFIED_IN_LEDGER');
  db.raw.close();
});

test('Adversarial 3 & 4: Genuine multi-round employee disagreement preserves dissent; missing tool capabilities classified cleanly without proposal spam', async () => {
  const db = await bootstrapIsolatedDb();
  const env = { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_COLLECTIVE_BRAIN: 'true' };

  // Scenario 3: Genuine two-round disagreement between two specialist agents preserved in dissent_notes_ar (never faked consensus)
  const collab = await runBoundedCollaboration(db, {
    env: { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EVENT_BUS: 'true' },
    idempotencyKey: 'adv-disagree-1',
    senderAgentId: 'AGT-04',
    recipientAgentIds: ['AGT-14', 'AGT-16'],
    channelScope: 'tamanina_space',
    evidenceIds: ['EVD-DISAGREE-1'],
    objectiveAr: 'اختيار زاوية الهوك: هل نبدأ بسؤال نفسي صادم أم بهدوء تأملي مباشر؟',
    budgetCallsCap: 6,
    roundsRequested: 2,
    independentProposerFn: async ({ agentId }) => ({
      proposal_ar: agentId === 'AGT-14'
        ? 'نرفض الصدمة ونبدأ بهدوء تأملي صادق يناسب هوية القناة.'
        : 'نستخدم هوك نفسي هادئ يثير الفضول خلال أول ثانيتين بدون صدمة.',
      stance: agentId === 'AGT-14' ? 'OPPOSE' : 'SUPPORT',
    }),
    critiqueFn: async ({ agentId }) => ({
      critique_ar: agentId === 'AGT-14'
        ? 'أعترض على الهوك الصادم لأنه قد ينافر روح طمأنينة ويخفض الثقة.'
        : 'أتفق على تجنب الصدمة مع الحفاظ على شد انتباه أول ثانيتين.',
      stance: agentId === 'AGT-14' ? 'OPPOSE' : 'SUPPORT',
    }),
  });
  assert.equal(collab.ok, true);
  assert.ok(collab.event_id);
  const propRow = db.raw.prepare('SELECT dissent_notes_ar, participants_json, rounds_executed FROM omega_collab_proposals WHERE event_id = ?').get(collab.event_id);
  assert.ok(propRow, 'collaboration proposal must be persisted');
  assert.equal(Number(propRow.rounds_executed), 2);
  assert.match(String(propRow.dissent_notes_ar || ''), /أعترض|AGT-14|نرفض/);

  // Scenario 4: Tool Gap Radar separates NEEDS_BETTER_DATA vs USE_EXISTING_TOOL vs NEW_SOFTWARE_INVENTION (no proposal spam!)
  const dataGap = await recordInFlightToolGapIfJustified(db, env, {
    channelId: 'tamanina_space',
    stage: 'ingestion',
    employeeId: 'AGT-03',
    error_code: 'PENDING_DATA_EMPTY_CSV',
    error_message: 'YouTube Reporting API CSV not generated yet (empty data)',
    evidence_ids: ['EVD-DATA-1'],
  });
  assert.equal(dataGap.ok, true);
  assert.equal(dataGap.remedy_class, 'NEEDS_BETTER_DATA');
  assert.equal(Boolean(dataGap.proposal?.proposal_id), false, 'must NOT spam FORGE proposals for missing data');

  const existingToolGap = await recordInFlightToolGapIfJustified(db, env, {
    channelId: 'tamanina_space',
    stage: 'rendering',
    employeeId: 'AGT-15',
    error_code: 'ARABIC_RTL_LAYOUT_MISS',
    error_message: 'Arabic RTL typography layout needs existing cinema director tool',
    evidence_ids: ['EVD-EXIST-1'],
  });
  assert.equal(existingToolGap.ok, true);
  assert.equal(existingToolGap.remedy_class, 'USE_EXISTING_TOOL');

  const swGap = await recordInFlightToolGapIfJustified(db, env, {
    channelId: 'tamanina_space',
    stage: 'rendering',
    employeeId: 'AGT-06',
    error_code: 'CAPABILITY_MISSING_EBU_R128_LOUDNESS',
    error_message: 'capability_missing: no EBU R128 loudness normalization verifier module exists',
    structural_capability_missing: true,
    evidence_ids: ['EVD-SW-1'],
  });
  assert.equal(swGap.ok, true);
  assert.equal(swGap.remedy_class, 'NEW_SOFTWARE_INVENTION');
  assert.ok(swGap.signal_id);
  db.raw.close();
});

test('Adversarial 5 & 6: Repeated unsuccessful strategies force revision; competing goals under tight quota defer LLM tasks while preserving deterministic objectives', async () => {
  const db = await bootstrapIsolatedDb();
  const nowIso = new Date().toISOString();
  for (let i = 1; i <= 3; i++) {
    db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES (?, 'tamanina_space', 'autonomous_problem_ownership', 'COMPLETED', 1, 0, 2, 'OMG-REP', '{"signal_type":"failed_or_unverified_task"}', '', ?, ?)`).run(`OMG-TSK-R-${i}`, nowIso, nowIso);
  }

  // Scenario 5: Repeated failures >= 2 in 48h trigger recurring_strategy_revision_required
  const aligned = await evaluateInstitutionalGoalAlignment(db, {
    channelId: 'tamanina_space',
    signals: [
      { signal_type: 'radar_opportunity', severity_rank: 2, summary_ar: 'ترند عام' },
      { signal_type: 'failed_or_unverified_task', severity_rank: 4, summary_ar: 'فشل متكرر في مهمة AGT-05' },
      { signal_type: 'resource_headroom_pressure', severity_rank: 3, summary_ar: 'ضغط كوتا FLUX' },
    ],
  });
  assert.equal(aligned.prioritized_signals[0].signal_type, 'failed_or_unverified_task');
  assert.equal(aligned.prioritized_signals[0].recurring_strategy_revision_required, true);
  assert.equal(aligned.prioritized_signals[0].prior_48h_occurrences, 3);

  // Scenario 6: Under tight quota (spareQuotaAvailable=false), LLM-consuming candidate is DEFERRED_QUOTA while deterministic 0-LLM candidate is PRIORITIZED
  const activeQ = await prioritizeActiveLearningOpportunities(db, { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' }, {
    channelId: 'tamanina_space',
    spareQuotaAvailable: false,
    candidates: [
      { topic_key: 'det_retention_audit', question_ar: 'فحص حتمي لنسب الاحتفاظ بدون نماذج', expected_information_gain: 0.7, uncertainty: 0.6, business_relevance: 0.9, production_impact: 0.8, feasibility: 0.95, resource_cost: 0.05, risk: 0.05, requires_llm_calls: 0 },
      { topic_key: 'llm_heavy_brainstorm', question_ar: 'عصف ذهني مكثف متعدد الجولات', expected_information_gain: 0.8, uncertainty: 0.7, business_relevance: 0.8, production_impact: 0.7, feasibility: 0.7, resource_cost: 0.8, risk: 0.2, requires_llm_calls: 4 },
    ],
  });
  assert.equal(activeQ.ok, true);
  assert.equal(activeQ.prioritized.length, 1);
  assert.equal(activeQ.prioritized[0].topic_key, 'det_retention_audit');
  assert.equal(activeQ.deferred_for_quota.length, 1);
  assert.equal(activeQ.deferred_for_quota[0].topic_key, 'llm_heavy_brainstorm');
  db.raw.close();
});

test('Adversarial 7 & 8: Failed dispatch recovers via 422 fallback & deduped sweep; worker termination with late trace/reservation refuses blind replay (distinguishing closure vs verified recovery)', async () => {
  const db = await bootstrapIsolatedDb();
  const sha = 'a'.repeat(40);
  const nowIso = new Date().toISOString();

  // Scenario 7: HTTP 422 on dispatch falls back cleanly to no-inputs dispatch; deterministic sweep deduplicates within 10m window
  let calls = 0;
  const disp = await dispatchProductionContinuationWorkflow({ GITHUB_DISPATCH_TOKEN: 'tok' }, {
    workdayDate: '2026-12-17',
    triggerReason: 'adversarial_422_recovery',
    fetchImpl: async () => {
      calls += 1;
      return calls === 1 ? { ok: false, status: 422 } : { ok: true, status: 204 };
    },
  });
  assert.equal(disp.dispatched, true);
  assert.equal(disp.fallback_without_inputs, true);

  // Scenario 8: Worker termination (`WORKER_RUNNER_LOST`) followed by a late execution trace MUST refuse replay!
  const wdCorr = 'OMG-WD-LATE';
  const wdKey = 'founder-live-workday:tamanina_space:2026-12-17';
  db.raw.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'PARTIAL', ?, ?, ?)`).run(
    wdKey, wdCorr, JSON.stringify({ workday_id: 'WD-LATE-1', date: '2026-12-17', commit_sha: sha, history: [] }), nowIso, nowIso,
  );
  db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
    VALUES ('OMG-TSK-LATE-1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, ?, '{"owner_role_id":"AGT-07"}', 'WORKER_RUNNER_LOST', '2026-12-17T08:00:00Z', '2026-12-17T08:05:00Z')`).run(wdCorr);
  // Late provider trace arrives after task creation!
  db.raw.prepare(`INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-LATE', 'AGT-07', 'OMEGA-12', '[]', '{}', '[]', '[]', '[]', '{}', '{}', 0, 1, '{}', 'COMPLETED', 'tamanina_space', ?, '2026-12-17T08:03:00Z')`).run(wdCorr);

  const rec = await dispatchBoundedWorkdayTaskRecovery({ DB: db, CF_PAGES_COMMIT_SHA: sha }, { channelId: 'tamanina_space', taskId: 'OMG-TSK-LATE-1' });
  assert.equal(rec.recovered, false);
  assert.equal(rec.code, 'RUNNER_LOST_PROVIDER_TRACE_EXISTS_DO_NOT_REPLAY');
  // Task stays OUTCOME_UNVERIFIED — never silently marked COMPLETED as administrative closure!
  const rowAfter = db.raw.prepare("SELECT status FROM omega_tasks WHERE id = 'OMG-TSK-LATE-1'").get();
  assert.equal(rowAfter.status, 'OUTCOME_UNVERIFIED');
  db.raw.close();
});

test('Adversarial 10, 11 & 12: Unauthorized internal task creation blocked regardless of prefix; duplicate inventions deduplicated; Telegram 429 schedules durable retry without double-send', async () => {
  const db = await bootstrapIsolatedDb();
  db.raw.exec(`
    CREATE TRIGGER omega_p0_block_conversational_telegram_tasks
    BEFORE INSERT ON omega_tasks
    WHEN NEW.correlation_id GLOB 'OMG-TG-EX-*'
    BEGIN
      SELECT RAISE(ABORT, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
    END;
  `);

  // Scenario 10: Unauthorized internal task creation (forged prefix, forbidden scope, paused channel mutation)
  const forged = await authorizeDurableExecutiveTaskCreation(db, {
    channelId: 'tamanina_space', employeeId: 'AGT-10', ownerId: 'AGT-16',
    taskType: 'INTERNAL_INVESTIGATION', objectiveAr: 'تحقيق', correlationId: 'OMG-AUTHTSK-FORGED99', founderAuthorized: false,
  });
  assert.equal(forged.allowed, false);
  assert.equal(forged.code, 'EXECUTIVE_TASK_SERVER_AUTH_REQUIRED');

  const badScope = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'create_durable_executive_task',
    args: { owner_employee_id: 'AGT-10', task_type: 'INTERNAL_INVESTIGATION', objective_ar: 'تعديل GENESIS ونشر على يوتيوب' },
    channelId: 'tamanina_space', employeeId: 'AGT-10', correlationId: 'OMG-TG-EX-ADV10', founderAuthorized: true,
  });
  assert.equal(badScope.ok, false);
  assert.equal(badScope.error, 'EXECUTIVE_TASK_FORBIDDEN_SCOPE');

  // Scenario 11 & 12: Duplicate invention proposals deduplicated + Telegram HTTP 429 retry_after durable retry without dropping
  let tgAttempts = 0;
  const tgEnv = { DB: db, CREATOR_TELEGRAM_BOT_TOKEN: 'bot-tok', CREATOR_TELEGRAM_CHAT_ID: '12345678' };
  const p429 = await proposeAndDeliverForgeInvention(db, tgEnv, {
    channelId: 'tamanina_space', proposerEmployeeId: 'AGT-15',
    titleAr: 'مدقق تباين الخط العربي التلقائي للفيديوهات',
    summaryAr: 'أداة تتحقق من وضوح وتباين الخط العربي فوق الخلفيات قبل اعتماد الرندر',
    targetToolId: 'arabic_contrast_verifier',
  }, {
    fetchImpl: async () => {
      tgAttempts += 1;
      return { ok: false, status: 429, json: async () => ({ ok: false, parameters: { retry_after: 15 }, description: 'Too Many Requests' }) };
    },
  });
  assert.equal(p429.ok, true);
  assert.equal(p429.delivery.rate_limited, true);
  assert.equal(p429.delivery.retry_scheduled, true);
  assert.equal(p429.delivery.retry_after_sec, 15);

  // Semantically duplicate proposal arrives while first is awaiting retry -> completes delivery once retry_after passes, zero 2nd row!
  const dupAfterBackoff = await proposeAndDeliverForgeInvention(db, tgEnv, {
    channelId: 'tamanina_space', proposerEmployeeId: 'AGT-05',
    titleAr: 'مدقق تباين الخط العربي التلقائي لفيديوهات القناة',
    summaryAr: 'التحقق من وضوح وتباين الخط العربي فوق خلفيات الفيديو قبل الرندر',
    targetToolId: 'arabic_contrast_verifier',
  }, {
    nowMs: Date.now() + 20_000,
    fetchImpl: async () => {
      tgAttempts += 1;
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 7777 } }) };
    },
  });
  assert.equal(dupAfterBackoff.deduplicated, true);
  assert.equal(dupAfterBackoff.proposal_id, p429.proposal_id);
  assert.equal(dupAfterBackoff.telegram_message_id, 7777);

  // Calling deliver again after confirmed delivery is strictly deduplicated (zero double-send!)
  const replayDlv = await deliverForgeProposalToFounderImmediately(db, tgEnv, p429.proposal_id, {
    fetchImpl: async () => { throw new Error('MUST_NOT_RESEND_AFTER_VERIFIED_DELIVERY'); },
  });
  assert.equal(replayDlv.deduplicated, true);
  assert.equal(replayDlv.delivered, false);
  assert.equal(tgAttempts, 2);
  db.raw.close();
});

test('Adversarial 13, 14 & 15: Provider outage during mandatory QA routes to bounded recheck (never bypasses QA); rejected quality review blocks release & upload; simultaneous incidents prioritize critical deterministic recovery', async () => {
  const db = await bootstrapIsolatedDb();
  const sha = 'c'.repeat(40);
  const nowIso = new Date().toISOString();

  // Scenario 13: Provider 429 outage during mandatory QA classified as technical failure -> qa_recheck_pending -> escalates after max 3 retries (never auto-approves!)
  const techQa = classifyAndBuildQaRejectionPayload({
    verdict: 'QA_UNVERIFIED',
    can_export_publish: false,
    issues: ['DEFERRED_GEMINI_429: Vision provider quota exhausted'],
  }, { artifactSha256: 'abc123' });
  assert.equal(techQa.is_technical_qa_failure, true);
  db.raw.prepare(`INSERT INTO creator_episodes (id, channel_id, title_ar, script_json, publish_status, youtube_video_id, qa_report_json, created_at, updated_at)
    VALUES ('EP-QA-OUTAGE', 'tamanina_space', 'حلقة فحص متوقف', '{}', 'qa_recheck_pending', '', '{"qa_recheck":{"retries":3,"max_retries":3}}', ?, ?)`).run(nowIso, nowIso);
  const sweep = await runQaAutoRemediationSweep({ DB: db }, { channelId: 'tamanina_space', maxSubstantive: 0 });
  assert.equal(sweep.rechecks_escalated, 1);
  const escRow = db.raw.prepare("SELECT publish_status FROM creator_episodes WHERE id = 'EP-QA-OUTAGE'").get();
  assert.equal(escRow.publish_status, 'qa_exhausted_escalated');

  // Scenario 14: Production release & upload strictly blocked after rejected quality review or religious guard block
  db.raw.prepare(`INSERT INTO creator_episodes (id, channel_id, title_ar, script_json, publish_status, youtube_video_id, created_at, updated_at)
    VALUES ('EP-REL-BLK', 'tamanina_space', 'حلقة مرفوضة', '{}', 'blocked_by_religious_guard', '', ?, ?)`).run(nowIso, nowIso);
  const badClaim = await claimStudioEpisode(db, { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: sha }, {
    channelId: 'tamanina_space', episodeId: 'EP-REL-BLK', runId: '77', runAttempt: 1, deploySha: sha, expectedScriptJson: '{}',
  });
  assert.equal(badClaim.ok, false);

  // Workday with rejected AGT-11 final review MUST NOT release episodes!
  const wdDate = '2026-12-17';
  db.raw.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-REJ', 'COMPLETED', ?, ?, ?)`).run(
    `founder-live-workday:tamanina_space:${wdDate}`,
    JSON.stringify({
      workday_id: 'WD-REJ-1', date: wdDate,
      artifact: { employee_id: 'AGT-11', review_passed: false, text_ar: 'مرفوض لعدم استيفاء الجودة' },
    }),
    nowIso, nowIso,
  );
  const relBlocked = await releaseEpisodesFromCompletedWorkday(
    { DB: db, P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: sha, P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true' },
    { channelId: 'tamanina_space', workdayDate: wdDate, maxSlots: 2 },
  );
  assert.equal(relBlocked.ok, false);

  // Scenario 15: Multiple simultaneous operational incidents (stale lock + degraded provider + QA blocker + pending workday task)
  const staleIso = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  db.raw.prepare(`INSERT INTO omega_external_reconciliation (id, idempotency_key, channel_id, external_target, request_fingerprint, status, external_ref_id, correlation_id, created_at, updated_at)
    VALUES ('EXT-SIM-1', 'ext-sim-1', 'tamanina_space', 'youtube', 'fp-1', 'PENDING', '', 'OMG-SIM', ?, ?)`).run(staleIso, staleIso);
  db.raw.prepare(`INSERT OR REPLACE INTO omega_provider_health (provider, status, consecutive_failures, cooldown_until, last_error_code, updated_at)
    VALUES ('deepseek_free', 'COOLDOWN', 3, ?, 'HTTP_429', ?)`).run(staleIso, staleIso);
  db.raw.prepare(`UPDATE omega_idempotency_keys SET status = 'JOB_ASSIGNED' WHERE idempotency_key = ?`).run(`founder-live-workday:tamanina_space:${wdDate}`);
  db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
    VALUES ('OMG-TSK-SIM-1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'PENDING', 0, 1, 2, 'OMG-WD-REJ', '{"owner_role_id":"AGT-05"}', '', ?, ?)`).run(nowIso, nowIso);

  const multiSignals = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  const multiTypes = new Set(multiSignals.map((s) => s.signal_type));
  assert.ok(multiTypes.has('stale_lock'));
  assert.ok(multiTypes.has('expired_provider_cooldown'));
  assert.ok(multiTypes.has('visual_quality_blocker'));
  const prioritized = await evaluateInstitutionalGoalAlignment(db, { channelId: 'tamanina_space', signals: multiSignals });
  assert.ok(prioritized.prioritized_signals.length >= 3);

  // Deterministic recovery still fires cleanly in parallel without being starved by other incidents!
  let contDispatched = false;
  const detSweep = await runDeterministicWorkdayRecoverySweep(
    { DB: db, GITHUB_DISPATCH_TOKEN: 'tok-sim' },
    { channelId: 'tamanina_space', workdayDate: wdDate, fetchImpl: async () => { contDispatched = true; return { ok: true, status: 204 }; } },
  );
  assert.equal(detSweep.action, 'PENDING_TASK_CONTINUATION_DISPATCHED');
  assert.equal(contDispatched, true);
  db.raw.close();
});
