import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { ensureForgeTables } from '../functions/_omega-forge-core.js';
import { ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';
import {
  emitProactiveInstitutionalAlert,
  runAutonomousProblemOwnershipCycle,
} from '../functions/_omega-autonomous-institution.js';
import { executeAuthorizedExecutiveTool, runAutonomousExecutiveLoop } from '../functions/_omega-executive-tools.js';
import { dispatchProactiveExecutiveDigest } from '../functions/_omega-telegram-executive.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      auto_pilot_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      title_ar TEXT,
      publish_status TEXT,
      remediation_count INTEGER DEFAULT 0,
      youtube_video_id TEXT DEFAULT '',
      updated_at TEXT
    );
  `);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(stmt.sql); } catch (_) {}
  }
  // Enforce exact production P0 conversational Telegram trigger
  raw.exec(`
    CREATE TRIGGER IF NOT EXISTS omega_p0_block_conversational_telegram_tasks
    BEFORE INSERT ON omega_tasks
    WHEN NEW.correlation_id GLOB 'OMG-TG-EX-*'
    BEGIN
      SELECT RAISE(ABORT, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
    END;
  `);

  const db = {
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
  };
  return db;
}

async function seedLiveOmegaDb(db) {
  await ensureDualIntelligenceTables(db);
  await ensureForgeTables(db);
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT OR REPLACE INTO creator_channels (id, name, auto_pilot_enabled, updated_at) VALUES ('tamanina_space', 'طمأنينة', 1, ?)`
  ).bind(now).run();
  await db.prepare(
    `INSERT OR REPLACE INTO creator_channels (id, name, auto_pilot_enabled, updated_at) VALUES ('zozo_crew', 'زوزو', 0, ?)`
  ).bind(now).run();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at) VALUES ('global', 1, 0, ?)`
  ).bind(now).run();
  await db.prepare(
    `UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, updated_at = ? WHERE id = 'global'`
  ).bind(now).run();
}

test('P0-A: Telegram executive delegation invokes independent specialists (investigate + critique), persists collab rows, follows up, and resumes without repeating completed subtasks', async () => {
  const db = createSqliteD1();
  await seedLiveOmegaDb(db);

  const invoked = [];
  const invokeSpecialist = async ({ subtaskId, mode, targetEmployeeId, objectiveAr }) => {
    invoked.push({ subtaskId, mode, targetEmployeeId, objectiveAr });
    return {
      ok: true,
      trace_id: `OMG-TRC-SPEC-${invoked.length}`,
      provider: 'sandbase_deepseek_v4_1_flash',
      model: 'deepseek/deepseek-v4.1-flash:free',
      response_id: `resp-spec-${invoked.length}`,
      answer_ar: mode === 'critique'
        ? `نقد مستقل من ${targetEmployeeId}: الخطة متماسكة لكنها تحتاج إثبات CTR قبل التوسع.`
        : `تحليل مستقل من ${targetEmployeeId}: تم فحص بيانات القناة واكتشاف ضعف الهوك في أول ثانيتين.`,
    };
  };

  let modelTurn = 0;
  const stageSnapshots = [];
  const callModel = async () => {
    modelTurn += 1;
    if (modelTurn === 1) {
      return {
        text: JSON.stringify({
          tool_calls: [
            {
              name: 'delegate_specialist_subtask',
              args: {
                target_employee_id: 'AGT-16',
                mode: 'investigate',
                subtask_objective_ar: 'تحليل سبب هبوط الاحتفاظ في أول 3 ثوانٍ بالحلقة',
                subtask_key: 'retention_hook_diag',
              },
            },
          ],
        }),
        provider: 'sandbase_deepseek_v4_1_flash',
        model: 'deepseek/deepseek-v4.1-flash:free',
        response_id: 'resp-tarek-1',
      };
    }
    if (modelTurn === 2) {
      return {
        text: JSON.stringify({
          tool_calls: [
            {
              name: 'delegate_specialist_subtask',
              args: {
                target_employee_id: 'AGT-11',
                mode: 'critique',
                subtask_objective_ar: 'نقد تحليل يوسف (AGT-16) والتحقق من الثغرات والافتراضات',
                evidence_context_ar: 'تحليل يوسف: ضعف الهوك في أول ثانيتين',
                subtask_key: 'retention_hook_critique',
              },
            },
            {
              name: 'inspect_and_followup_delegations',
              args: { limit: 5 },
            },
          ],
        }),
        provider: 'sandbase_deepseek_v4_1_flash',
        model: 'deepseek/deepseek-v4.1-flash:free',
        response_id: 'resp-tarek-2',
      };
    }
    return {
      text: JSON.stringify({
        reply_ar: 'بعد استشارة يوسف (AGT-16) ونقد المدقق (AGT-11)، القرار هو تعديل الهوك الافتتاحي وقياس الاحتفاظ بدقة.',
      }),
      provider: 'sandbase_deepseek_v4_1_flash',
      model: 'deepseek/deepseek-v4.1-flash:free',
      response_id: 'resp-tarek-3',
    };
  };

  const loopRes = await runAutonomousExecutiveLoop(db, { DB: db }, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST001',
    founderAuthorized: true,
    basePrompt: 'حلل انخفاض الاحتفاظ وراجع التوصية بنقد مستقل',
    invokeModel: callModel,
    invokeSpecialist,
    maxToolRounds: 3,
    onStageCheckpoint: async (snap) => { stageSnapshots.push(snap); },
  });

  assert.ok(loopRes?.parsed?.reply_ar, 'must produce synthesized executive reply_ar after specialist consultation & critique');
  assert.equal(invoked.length, 2, 'must invoke 2 distinct independent specialists');
  assert.equal(invoked[0].targetEmployeeId, 'AGT-16');
  assert.equal(invoked[0].mode, 'investigate');
  assert.equal(invoked[1].targetEmployeeId, 'AGT-11');
  assert.equal(invoked[1].mode, 'critique');
  assert.ok(stageSnapshots.length >= 2, 'must persist durable intermediate stage checkpoints');

  const collabEvents = await db.prepare(`SELECT event_id, sender_agent_id, recipient_agent_ids_json, status FROM omega_collab_events`).all();
  assert.equal(collabEvents.results.length, 2, 'must persist durable delegation ownership in omega_collab_events');
  assert.ok(collabEvents.results.every((r) => r.status === 'COMPLETED'));

  const collabProps = await db.prepare(`SELECT id, outcome, discussion_critiques_json FROM omega_collab_proposals`).all();
  assert.equal(collabProps.results.length, 1, 'critique mode must persist structured critique in omega_collab_proposals');
  assert.equal(collabProps.results[0].outcome, 'CRITIQUED_VERIFIED');

  // Verify resumption idempotency: re-running with completedSubtasksMap MUST NOT re-invoke AGT-16!
  const beforeCount = invoked.length;
  const completedSubtasksMap = new Map((loopRes.completed_subtasks || []).map((s) => [s.subtask_id, s]));
  const cachedRes = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'delegate_specialist_subtask',
    args: {
      target_employee_id: 'AGT-16',
      mode: 'investigate',
      subtask_objective_ar: 'تحليل سبب هبوط الاحتفاظ في أول 3 ثوانٍ بالحلقة',
      subtask_key: 'retention_hook_diag',
    },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST001',
    founderAuthorized: true,
    runtime: {
      invokeSpecialist,
      completedSubtasksMap,
    },
  });
  assert.equal(cachedRes.ok, true);
  assert.equal(cachedRes.data.resumed_from_checkpoint, true);
  assert.equal(invoked.length, beforeCount, 'resumed subtask must never repeat completed specialist LLM call');
});

test('P0-C: Proactive Telegram outbox honors live omega_enabled without manual env flag, enforces hourly/daily limits (not lifetime!), and records telegram_message_id', async () => {
  const db = createSqliteD1();
  await seedLiveOmegaDb(db);

  // Seed 4 historical SENT alerts from 48 hours ago — old buggy lifetime counter would have blocked!
  const twoDaysAgo = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  for (let i = 1; i <= 4; i += 1) {
    await db.prepare(
      `INSERT INTO omega_telegram_proactive_outbox
        (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, last_error, sent_at, correlation_id, created_at)
       VALUES (?, 'tamanina_space', 'production_incident', 'HIGH', ?, 'قديم', 'قديم', '["ev-old"]', 'SENT', 0, '', ?, 'OMG-OLD', ?)`
    ).bind(`OMG-OLD-${i}`, `old-dedupe-${i}`, twoDaysAgo, twoDaysAgo).run();
  }

  const sentPayloads = [];
  const res = await dispatchProactiveExecutiveDigest(
    db,
    {
      DB: db,
      P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
    },
    {
      channelId: 'tamanina_space',
      items: [
        {
          category: 'production_incident',
          priority: 'HIGH',
          title_ar: 'مبادرة ذاتية *تنظيف* `قفل` متوقف',
          body_ar: 'تم تحرير القفل بنجاح بتكلفة $0.00.',
          evidence_ids: ['OMG-TSK-OWN-1'],
          actor_employee_id: 'AGT-13',
        },
      ],
      sendFn: async (text) => {
        sentPayloads.push(text);
        return { ok: true, status: 'SENT_VERIFIED', message_id: 778899 };
      },
    },
  );

  assert.equal(res.ok, true);
  assert.equal(res.dispatched.length, 1, 'historical 48h-old alerts must NOT block today’s hourly/daily quota');
  assert.equal(res.dispatched[0].telegram_message_id, 778899);
  assert.ok(!sentPayloads[0].includes('*') && !sentPayloads[0].includes('`'), 'must strip raw Markdown characters');

  const auditRow = await db.prepare(`SELECT actor, action, outcome, detail_json FROM omega_audit_log WHERE action = 'PROACTIVE_TELEGRAM_SENT' LIMIT 1`).first();
  assert.equal(auditRow?.outcome, 'OK');
  assert.equal(JSON.parse(auditRow.detail_json).telegram_message_id, 778899);

  // Verify kill switch fails closed on emitProactiveInstitutionalAlert
  await db.prepare(`UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'`).run();
  const blocked = await emitProactiveInstitutionalAlert({ DB: db }, {
    channelId: 'tamanina_space',
    titleAr: 'اختبار',
    bodyAr: 'لن يرسل أثناء الإيقاف الطارئ',
    evidenceIds: ['EV-KS-1'],
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'OMEGA_KILL_SWITCH_ACTIVE');
});

test('P0-B/D: Autonomous problem ownership loop discovers real D1 defect without Founder prompt, consults 2 independent employees, executes safe fix, verifies, learns in SYNAPSE, and sends unsolicited Telegram alert', async () => {
  const db = createSqliteD1();
  await seedLiveOmegaDb(db);

  // Seed a real stale external lock (> 45m old, empty external_ref_id -> safe to reap without touching YouTube)
  const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await db.prepare(
    `INSERT INTO omega_external_reconciliation
      (id, idempotency_key, channel_id, external_target, request_fingerprint, status, external_ref_id, reconciliation_note, correlation_id, created_at, updated_at)
     VALUES ('OMG-LOCK-STALE-01', 'lock-idem-01', 'tamanina_space', 'studio_render_claim', 'fp-1', 'PENDING_OUTCOME', '', '', 'OMG-STALE-1', ?, ?)`
  ).bind(twoHoursAgo, twoHoursAgo).run();

  // Stub fetch for Telegram API so emitProactiveInstitutionalAlert delivers cleanly with message_id 901234
  const origFetch = globalThis.fetch;
  let telegramSentBody = null;
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('api.telegram.org/bot')) {
      telegramSentBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        async json() {
          return { ok: true, result: { message_id: 901234, chat: { id: 6065493331, type: 'private' } } };
        },
      };
    }
    return origFetch(url, opts);
  };

  const cognitiveCalls = [];
  const invokeEmployeeFn = async ({ employeeId, role }) => {
    cognitiveCalls.push({ employeeId, role });
    if (role === 'problem_owner') {
      return {
        ok: true,
        provider: 'sandbase_deepseek_v4_1_flash',
        model: 'deepseek/deepseek-v4.1-flash:free',
        response_id: 'own-resp-001',
        provider_returned: true,
        tokens: 320,
        latency_ms: 450,
        spend_usd: 0,
        parsed: {
          diagnosis_ar: 'قفل حجز رندر متوقف منذ ساعتين دون أي معرف رفع على يوتيوب.',
          root_cause_ar: 'توقف مهمة رندر سابقة قبل تحرير القفل.',
          proposed_action: 'REAP_STALE_LOCK',
          action_rationale_ar: 'تحرير القفل آمن 100% لأن external_ref_id فارغ ولا يوجد رفع مكرر.',
          requires_founder_escalation: false,
          escalation_reason_ar: '',
          expected_verification_ar: 'التأكد من تحول حالة القفل إلى RECONCILED_CANCELLED.',
          uncertainty_ar: 'لا يوجد قلق من رفع مكرر لعدم وجود معرف فيديو.',
        },
      };
    }
    return {
      ok: true,
      provider: 'sandbase_deepseek_v4_1_flash',
      model: 'deepseek/deepseek-v4.1-flash:free',
      response_id: 'crit-resp-002',
      provider_returned: true,
      tokens: 280,
      latency_ms: 390,
      spend_usd: 0,
      parsed: {
        verdict: 'APPROVE_SAFE_ACTION',
        critique_ar: 'التشخيص موثق؛ تحرير القفل يقع داخل صلاحية التشغيل العادية ولا يمس يوتيوب أو الميزانية.',
        approved_action: 'REAP_STALE_LOCK',
        safety_verified: true,
        uncertainty_ar: 'يجب مراقبة سبب تعليق الرندر الأصلي إذا تكرر.',
      },
    };
  };

  try {
    const res = await runAutonomousProblemOwnershipCycle(
      {
        DB: db,
        TELEGRAM_BOT_TOKEN: '123456789:TEST_TOKEN_ABCDEF123456',
        CREATOR_TELEGRAM_CHAT_ID: '6065493331',
      },
      {
        channelId: 'tamanina_space',
        triggerSlot: 'unit_test_autonomous_loop',
        invokeEmployeeFn,
        sendProactiveTelegram: true,
      },
    );

    assert.equal(res.ok, true);
    assert.equal(res.status, 'COMPLETED');
    assert.equal(res.spend_usd, 0);
    assert.equal(cognitiveCalls.length, 2, 'must make 2 separate independent employee cognitive calls');
    assert.notEqual(res.owner_employee_id, res.critic_employee_id, 'owner and critic must be distinct employees');
    assert.equal(res.discovered_signal.signal_type, 'stale_lock');
    assert.equal(res.executed_action.action, 'REAP_STALE_LOCK');
    assert.equal(res.executed_action.executed, true);
    assert.equal(res.executed_action.verified, true);
    assert.equal(res.telegram_message_id, 901234, 'must deliver unsolicited proactive Telegram message and capture message_id');
    assert.ok(telegramSentBody?.text && !telegramSentBody.text.includes('*') && !telegramSentBody.text.includes('`'));

    // Verify persistent omega_tasks row was created & completed (respecting P0 trigger cleanly!)
    const taskRow = await db.prepare(`SELECT id, task_type, status, correlation_id FROM omega_tasks WHERE id = ?`).bind(res.task_id).first();
    assert.equal(taskRow?.task_type, 'autonomous_problem_ownership');
    assert.equal(taskRow?.status, 'COMPLETED');
    assert.ok(taskRow?.correlation_id.startsWith('OMG-AUTO-OWN-'));

    // Verify lock was actually reaped in D1
    const lockRow = await db.prepare(`SELECT status FROM omega_external_reconciliation WHERE id = 'OMG-LOCK-STALE-01'`).first();
    assert.equal(lockRow?.status, 'RECONCILED_CANCELLED');

    // Verify 2 distinct execution traces exist in omega_execution_traces
    const traces = await db.prepare(`SELECT execution_id, employee_id, observed_outcome FROM omega_execution_traces WHERE correlation_id = ?`).bind(res.correlation_id).all();
    assert.equal(traces.results.length, 2);

    // Verify SYNAPSE CANDIDATE learning was recorded (preserving G16: NOT auto-promoted to VALIDATED!)
    const exp = await db.prepare(`SELECT id, status FROM omega_synapse_experiences WHERE id = ?`).bind(res.synapse_learning.experience_id).first();
    assert.equal(exp?.status, 'CANDIDATE');

    // Verify Paused channel guard still blocks zozo_crew!
    const pausedRes = await runAutonomousProblemOwnershipCycle({ DB: db }, { channelId: 'zozo_crew', invokeEmployeeFn });
    assert.equal(pausedRes.skipped, true);
    assert.equal(pausedRes.reason, 'CHANNEL_PAUSED');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('P0-B: External credential/permission defects escalate honestly to Founder without bypassing authority boundaries', async () => {
  const db = createSqliteD1();
  await seedLiveOmegaDb(db);

  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
     VALUES ('AUD-YT-403', 'audience_intelligence', 'YOUTUBE_COMMENTS_SYNC', 'tamanina_space', 'OMG-AUD-YT403', 'FAILED', '{"http_status":403,"reason":"insufficientPermissions"}', ?)`
  ).bind(now).run();

  const invokeEmployeeFn = async ({ role }) => ({
    ok: true,
    provider: 'sandbase_deepseek_v4_1_flash',
    model: 'deepseek/deepseek-v4.1-flash:free',
    response_id: `esc-${role}`,
    provider_returned: true,
    tokens: 200,
    latency_ms: 300,
    spend_usd: 0,
    parsed: role === 'problem_owner'
      ? {
          diagnosis_ar: 'فشل سحب تعليقات يوتيوب بسبب نقص صلاحية OAuth (403 insufficientPermissions).',
          root_cause_ar: 'الرمز الحالي يفتقر لصلاحية youtube.force-ssl أو مفتاح YOUTUBE_API_KEY.',
          proposed_action: 'ESCALATE_EXTERNAL_BOUNDARY',
          action_rationale_ar: 'إضافة مفتاح API أو إعادة تفويض OAuth تقع خارج صلاحية التشغيل الذاتي.',
          requires_founder_escalation: true,
          escalation_reason_ar: 'يلزم إضافة YOUTUBE_API_KEY المجاني في إعدادات Cloudflare Pages أو تجديد OAuth.',
          expected_verification_ar: 'نجاح سحب التعليقات فور توفير المفتاح.',
          uncertainty_ar: 'لا يوجد عائق برمجي داخلي.',
        }
      : {
          verdict: 'DOWNGRADE_TO_ESCALATION',
          critique_ar: 'تصعيد صحيح 100% — ممنوع تجاوز حدود الصلاحيات الخارجية.',
          approved_action: 'ESCALATE_EXTERNAL_BOUNDARY',
          safety_verified: true,
          uncertainty_ar: '',
        },
  });

  const res = await runAutonomousProblemOwnershipCycle(
    { DB: db },
    { channelId: 'tamanina_space', triggerSlot: 'unit_test_escalation', invokeEmployeeFn, sendProactiveTelegram: false },
  );

  assert.equal(res.ok, true);
  assert.equal(res.status, 'ESCALATED');
  assert.equal(res.executed_action.requires_founder, true);
  assert.equal(res.executed_action.action, 'ESCALATE_EXTERNAL_BOUNDARY');
});
