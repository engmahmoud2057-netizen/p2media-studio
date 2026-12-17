import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { ensureDualIntelligenceTables, runDurableEmployeeReasoning } from '../functions/_omega-dual-intelligence.js';
import { runAutonomousExecutiveLoop } from '../functions/_omega-executive-tools.js';
import { retryFailedProactiveOutbox } from '../functions/_omega-telegram-executive.js';
import { ensureForgeTables, registerForgeTool, recordForgeProductionOutcomeMeasurement } from '../functions/_omega-forge-core.js';
import { resolveCronJob, OMEGA_AUDIT_CRON } from '../cron_dispatcher/src/index.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(stmt.sql); } catch (_) {}
  }
  raw.exec(`
    CREATE TRIGGER IF NOT EXISTS omega_p0_block_conversational_telegram_tasks
    BEFORE INSERT ON omega_tasks
    WHEN NEW.correlation_id GLOB 'OMG-TG-EX-*'
    BEGIN
      SELECT RAISE(ABORT, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
    END;
  `);
  return {
    raw,
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params.map((p) => (p === undefined ? null : p)); return this; },
        async first() { return raw.prepare(sql).get(...this._params) || null; },
        async all() { return { success: true, results: raw.prepare(sql).all(...this._params) }; },
        async run() {
          const info = raw.prepare(sql).run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
  };
}

test('Target 1: Global durable async reasoning works for ANY employee (AGT-01..AGT-16), resumes interrupted stages without repeating completed work', async () => {
  const db = createSqliteD1();
  await ensureDualIntelligenceTables(db);

  const calls = [];
  let failStage2 = true;
  const invokeStageFn = async ({ stageName, employeeId }) => {
    calls.push(`${employeeId}:${stageName}`);
    if (stageName === 'critique' && failStage2) {
      failStage2 = false;
      return { ok: false, error: 'TRANSIENT_EDGE_TIMEOUT', retryable: false };
    }
    return { ok: true, output: { stage: stageName, by: employeeId }, trace_id: `OMG-TRC-${stageName}` };
  };

  // Run 1: interrupts on stage 2 after saving stage 1 durably
  const r1 = await runDurableEmployeeReasoning(db, { DB: db }, {
    employeeId: 'AGT-16',
    channelId: 'tamanina_space',
    capability: 'behavioral_audience_analysis',
    taskKey: 'dec17_hook_study',
    stages: ['research', 'critique', 'synthesize'],
    invokeStageFn,
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.resumable, true);
  assert.deepEqual(r1.completed_stages, ['research']);

  // Run 2: resumes from durable checkpoint, SKIPS 'research' (zero duplicate LLM call!), finishes 'critique' & 'synthesize'
  const r2 = await runDurableEmployeeReasoning(db, { DB: db }, {
    employeeId: 'AGT-16',
    channelId: 'tamanina_space',
    capability: 'behavioral_audience_analysis',
    taskKey: 'dec17_hook_study',
    stages: ['research', 'critique', 'synthesize'],
    invokeStageFn,
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.resumed_from_checkpoint, true);
  assert.deepEqual(r2.skipped_stages, ['research']);
  assert.deepEqual(r2.executed_stages, ['critique', 'synthesize']);
  assert.equal(calls.filter((c) => c === 'AGT-16:research').length, 1, 'completed stage must NEVER run twice');
});

test('Target 1 + P0-4: TOOLS_ONLY_SYNTHESIS_BLOCKED resolved via 2-attempt plain-Arabic synthesis repair AND authenticated delegation persists in omega_tasks without violating P0 conversational trigger', async () => {
  const db = createSqliteD1();
  await ensureDualIntelligenceTables(db);

  let turn = 0;
  const res = await runAutonomousExecutiveLoop(db, { DB: db }, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-SYNTH01',
    founderAuthorized: true,
    basePrompt: 'فوض يوسف لتحليل الهوك ولخص النتيجة',
    maxToolRounds: 1,
    maxSynthesisRepairs: 2,
    invokeSpecialist: async () => ({
      ok: true,
      trace_id: 'OMG-TRC-YOUSSEF-01',
      provider: 'sandbase_deepseek_free',
      model: 'deepseek/deepseek-v4.1-flash:free',
      response_id: 'resp-y-1',
      answer_ar: 'تحليل يوسف: الافتتاحية بسؤال مباشر يرفع الاحتفاظ في أول ثانيتين.',
    }),
    invokeModel: async (_prompt, ctx) => {
      turn += 1;
      if (turn === 1) {
        return {
          text: JSON.stringify({
            tool_calls: [{ name: 'delegate_specialist_subtask', args: { target_employee_id: 'AGT-16', mode: 'investigate', subtask_objective_ar: 'تقييم هوك أول ثانيتين' } }],
          }),
          calls: 1,
        };
      }
      // Simulate model stubbornly returning tool_calls JSON on final round + repair #1
      if (turn === 2 || turn === 3) {
        return { text: JSON.stringify({ tool_calls: [{ name: 'inspect_and_followup_delegations', args: {} }] }), calls: 1 };
      }
      // On repair #2 (plainTextSynthesis=true), model returns plain Business Arabic!
      assert.equal(ctx.plainTextSynthesis, true);
      return {
        text: 'بناءً على تحليل يوسف المختص في علم النفس السلوكي، توصيتنا هي بدء الحلقة بسؤال عاطفي مباشر في أول ثانيتين لرفع الاحتفاظ.',
        calls: 1,
      };
    },
  });

  assert.equal(res.synthesis_failed_tool_only, false, 'plain-Arabic synthesis repair #2 must resolve TOOLS_ONLY_SYNTHESIS_BLOCKED cleanly');
  assert.ok(String(res.parsed?.answer || '').includes('يوسف'));
  assert.equal(res.created_task_ids.length, 1, 'authenticated executive delegation must persist in omega_tasks');
  const taskRow = await db.prepare(`SELECT id, task_type, status, correlation_id FROM omega_tasks WHERE id = ?`).bind(res.created_task_ids[0]).first();
  assert.equal(taskRow?.task_type, 'executive_specialist_delegation');
  assert.equal(taskRow?.status, 'COMPLETED');
  assert.ok(taskRow?.correlation_id.startsWith('OMG-EXEC-DEL-'));
});

test('P0-2: Cloudflare cron dispatcher routes 20:15 UTC (22:15 Cairo) directly to omega12_auto_discovery.yml within existing single cron slot', () => {
  const ts2015Utc = Date.UTC(2026, 11, 17, 20, 15, 0);
  const job = resolveCronJob(OMEGA_AUDIT_CRON, ts2015Utc);
  assert.ok(job, '20:15 UTC must resolve inside existing OMEGA_AUDIT_CRON trigger');
  assert.equal(job.workflow, 'omega12_auto_discovery.yml');
  assert.equal(job.cairo_slot, '22:15');
  assert.equal(job.inputs.channel_id, 'tamanina_space');
});

test('P0-5 & P0-6: FORGE tool registration -> production outcome measurement & proactive outbox retry recovery strip dev jargon and record message_id', async () => {
  const db = createSqliteD1();
  await ensureForgeTables(db);
  const now = new Date().toISOString();
  await db.prepare(`INSERT OR IGNORE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at) VALUES ('global', 1, 0, ?)`).bind(now).run();
  await db.prepare(`UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0 WHERE id = 'global'`).run();

  // P0-5: Register merged tool + record production outcome measurement -> SYNAPSE CANDIDATE
  await db.prepare(
    `INSERT INTO omega_forge_proposals (id, channel_id, lab, title_ar, summary_ar, proposer_employee_id, stage, target_tool_id, created_at, updated_at)
     VALUES ('FRG-PRP-TEST16', 'tamanina_space', 'intelligence', 'حارس الحصص', 'ملخص', 'AGT-11', 'CANARY', 'forge.intelligence.provider_quota_guard', ?, ?)`
  ).bind(now, now).run();
  const reg = await registerForgeTool(db, {
    tool_id: 'forge.intelligence.provider_quota_guard',
    version: '1.0.0',
    lab: 'intelligence',
    entrypoint: 'forge/data_tools/provider_quota_guard.mjs',
    status: 'PRODUCTION',
    cost_usd_per_call: 0,
  });
  assert.equal(reg.ok, true);
  const meas = await recordForgeProductionOutcomeMeasurement(db, {
    proposalId: 'FRG-PRP-TEST16',
    toolId: 'forge.intelligence.provider_quota_guard',
    channelId: 'tamanina_space',
    metricsBefore: { degraded_providers: 2 },
    metricsAfter: { degraded_providers: 0 },
    verdict: 'PRODUCTION_ACTIVATED_VERIFIED',
  });
  assert.equal(meas.ok, true);
  assert.equal(meas.stage, 'LEARNING');

  // P0-6: Retry FAILED_RETRYABLE outbox notification, strip raw jargon & Markdown, record message_id
  await db.prepare(
    `INSERT INTO omega_telegram_proactive_outbox
      (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, last_error, correlation_id, created_at)
     VALUES ('OMG-NOTIF-RET1', 'tamanina_space', 'production_incident', 'HIGH', 'ret-hash-1', 'تنبيه *مهم*', 'تم إصلاح العطل CANARY Commit SHA \`abc\` بنجاح.', '["EV-1"]', 'FAILED_RETRYABLE', 1, 'tg_502', 'OMG-RET-1', ?)`
  ).bind(now).run();

  const sentTexts = [];
  const retryRes = await retryFailedProactiveOutbox(
    db,
    { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true' },
    {
      channelId: 'tamanina_space',
      sendFn: async (text) => {
        sentTexts.push(text);
        return { ok: true, message_id: 554433 };
      },
    },
  );
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.recovered_count, 1);
  assert.equal(retryRes.recovered[0].telegram_message_id, 554433);
  assert.ok(!/CANARY|Commit SHA|[*`]/.test(sentTexts[0]), 'proactive retry must strip dev jargon and broken Markdown');
});
