import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  describeExecutiveToolCatalogForPrompt,
  executeAuthorizedExecutiveTool,
  EXECUTIVE_TOOL_NAMES,
  EXECUTIVE_TOOL_REGISTRY,
} from '../functions/_omega-executive-tools.js';
import {
  DEEPSEEK_SANDBASE_CHAT_URL,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_MODELS_URL,
  DUAL_INTELLIGENCE_CAPABILITIES,
  ensureDualIntelligenceTables,
  runDualIntelligenceCapabilityWithTools,
} from '../functions/_omega-dual-intelligence.js';
import { CREATOR_AGENTS_10, ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { EMPLOYEE_AUTHORIZED_TOOLS } from '../functions/_omega-telegram-executive.js';
import { buildPrivateTelegramPrompt, handleHumanDirectorMessage, recoverUnansweredFounderMessages } from '../functions/api/telegram.js';

function createMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    sql,
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.run());
        sql.exec('COMMIT');
        return out;
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return DB;
}

async function seedFullDb(db) {
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await db.prepare(
    `INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at)
     VALUES ('global', 1, 0, datetime('now'))`
  ).run();
  await db.prepare(
    `UPDATE creator_channels SET auto_pilot_enabled = 1, subscribers = 45, views_28d = 13439, watch_hours_28d = 76.68, avg_pct_viewed = 50.7, ctr_percent = 1.29, updated_at = '2026-12-11T10:00:00' WHERE id = 'tamanina_space'`
  ).run();
  await db.prepare(
    `UPDATE creator_channels SET auto_pilot_enabled = 0, updated_at = '2026-12-10T10:00:00' WHERE id = 'zozo_crew'`
  ).run();
  await db.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES ('studio-proof-exec', 'studio_atomic_claim', 'tamanina_space', 'corr-proof', 'COMPLETED', ?, datetime('now'), datetime('now'))`
  ).bind(JSON.stringify({ final_qa_model: 'gemini-3.8-flash' })).run();
  // Seed Telegram executive conversation tables used by private read path
  db.sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_telegram_conversations (
      id TEXT PRIMARY KEY, chat_id TEXT, channel_id TEXT, employee_id TEXT,
      sender_role TEXT, intent_type TEXT, message_text TEXT, interrupted_resume_token TEXT,
      correlation_id TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
      id TEXT PRIMARY KEY, channel_id TEXT, discovery_type TEXT, observation_ar TEXT,
      evidence_ids_json TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_telegram_action_approvals (
      approval_token TEXT PRIMARY KEY, channel_id TEXT, task_id TEXT, action_type TEXT,
      status TEXT, expires_at TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS yt_shorts_intelligence (
      id TEXT PRIMARY KEY, channel_id TEXT, window_label TEXT
    );
  `);
}

function makeFounderEnv(db, overrides = {}) {
  return {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_TELEGRAM_PREFER_GROQ: 'false',
    CREATOR_TELEGRAM_CHAT_ID: '14141414',
    GEMINI_API_KEY: 'test-gemini-key',
    SANDBASE_API_KEY: 'test-sandbase-key',
    ...overrides,
  };
}

function makeScriptedProviderFetch(turnResponses, { failGeminiWith429 = false } = {}) {
  let idx = 0;
  const capturedPrompts = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      const body = JSON.parse(opts.body || '{}');
      capturedPrompts.push(body?.contents?.[0]?.parts?.[0]?.text || '');
      if (failGeminiWith429) {
        return new Response(JSON.stringify({ error: { message: '429' } }), {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': '120' },
        });
      }
      const reply = turnResponses[Math.min(idx, turnResponses.length - 1)];
      idx += 1;
      const text = typeof reply === 'function' ? reply(capturedPrompts[capturedPrompts.length - 1]) : reply;
      return new Response(JSON.stringify({
        responseId: `gem-exec-${idx}`,
        modelVersion: 'gemini-3.8-flash',
        candidates: [{ content: { parts: [{ text }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 60, totalTokenCount: 160 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u === DEEPSEEK_SANDBASE_MODELS_URL) {
      return new Response(JSON.stringify({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, context_length: 1048576 }] }), { status: 200 });
    }
    if (u === `${DEEPSEEK_SANDBASE_MODELS_URL}/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`) {
      return new Response(JSON.stringify({
        id: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        enabled: true,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
      }), { status: 200 });
    }
    if (u === DEEPSEEK_SANDBASE_CHAT_URL) {
      const body = JSON.parse(opts.body || '{}');
      const promptTxt = (body.messages || []).map((m) => m.content).join('\n');
      capturedPrompts.push(promptTxt);
      const reply = turnResponses[Math.min(idx, turnResponses.length - 1)];
      idx += 1;
      const text = typeof reply === 'function' ? reply(promptTxt) : reply;
      return new Response(JSON.stringify({
        id: `sb-exec-${idx}`,
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{ message: { content: text } }],
        usage: { prompt_tokens: 90, completion_tokens: 50, total_tokens: 140 },
      }), { status: 200 });
    }
    if (u.includes('/v1/account/history')) {
      const reqId = new URL(u).searchParams.get('request_id') || 'sb-exec-1';
      return new Response(JSON.stringify({ items: [{ id: reqId, model: DEEPSEEK_SANDBASE_FREE_MODEL_ID, status: 'completed', user_cost: '0' }] }), { status: 200 });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  return { fetchImpl, capturedPrompts };
}

test('Root-cause repair for OMG-TRC-8497A1CB: AGT-10 sees stale updated_at, independently invokes sync_channel_analytics_live, updates data, and replies with EXECUTED trace (including on Gemini->DeepSeek fallback)', async () => {
  const db = createMemoryD1();
  await seedFullDb(db);
  const env = makeFounderEnv(db);

  let syncInvoked = 0;
  const { fetchImpl, capturedPrompts } = makeScriptedProviderFetch([
    // Turn 1: AGT-10 independently detects stale updated_at (2026-12-11) vs today and invokes sync_channel_analytics_live
    JSON.stringify({
      intent: 'USE_TOOL',
      tool_calls: [{ tool: 'sync_channel_analytics_live', args: {} }],
      rationale_ar: 'البيانات المخزنة بتاريخ 2026-12-11 قديمة مقارنة بتاريخ اليوم، يجب المزامنة الحية الآن.',
    }),
    // Turn 2: AGT-10 receives verified live tool output and answers Founder with fresh updated figures
    (promptWithResults) => {
      assert.ok(promptWithResults.includes('VERIFIED_TOOL_RESULTS'));
      assert.ok(promptWithResults.includes('52'));
      return JSON.stringify({
        intent: 'EXECUTED',
        answer: 'عملت مزامنة حية دلوقتي مع يوتيوب بتاريخ النهاردة: المشتركين بقوا 52 مشترك، والمشاهدات آخر 28 يوم وصلت 14,900 مشاهدة بنسبة احتفاظ 53.4%.',
      });
    },
  ], { failGeminiWith429: true });

  const res = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'ليه اخر تحديث ١١؟ انا عاوزها بتاريخ اليوم',
    telegramChatId: null,
    lockedEmployeeId: 'AGT-10',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'OMG-TG-EX-TEST-SYNC' },
    fetchImpl,
    toolImplOverrides: {
      sync_channel_analytics_live: async ({ db: d, channelId }) => {
        syncInvoked += 1;
        await d.prepare(`UPDATE creator_channels SET subscribers = 52, views_28d = 14900, avg_pct_viewed = 53.4, updated_at = '2026-12-13T16:40:00' WHERE id = ?`).bind(channelId).run();
        return {
          ok: true,
          data: { synced: true, analytics_v2_synced: true, synced_at_cairo: '2026-12-13T16:40:00', subscribers: 52, views_28d: 14900, avg_pct_viewed: 53.4 },
          summary_ar: 'تمت المزامنة الحية بتاريخ 2026-12-13T16:40:00: 52 مشترك، 14900 مشاهدة.',
        };
      },
    },
  });

  assert.equal(syncInvoked, 1);
  assert.equal(res.execution_state, 'EXECUTED');
  assert.equal(res.intent_mode, 'EXECUTED');
  assert.ok(res.action_taken.includes('sync_channel_analytics_live:ok'));
  assert.ok(res.reply_ar.includes('52'));
  assert.ok(capturedPrompts[0].includes('2026-12-11T10:00:00'));
  assert.ok(capturedPrompts[0].includes('sync_channel_analytics_live'));
  assert.ok(!capturedPrompts[0].includes('المحادثة للقراءة فقط'));

  const freshRow = await db.prepare('SELECT subscribers, views_28d, updated_at FROM creator_channels WHERE id = ?').bind('tamanina_space').first();
  assert.equal(freshRow.subscribers, 52);
  assert.equal(freshRow.updated_at, '2026-12-13T16:40:00');

  const trace = await db.prepare('SELECT decision_actually_executed, observed_outcome, final_decision_json FROM omega_execution_traces WHERE execution_id = ?').bind(res.trace_id).first();
  assert.equal(trace.decision_actually_executed, 1);
  assert.equal(trace.observed_outcome, 'EXECUTIVE_TOOLS_EXECUTED');
  assert.ok(trace.final_decision_json.includes('sync_channel_analytics_live'));

  const audit = await db.prepare("SELECT actor, outcome, detail_json FROM omega_audit_log WHERE action = 'EXECUTIVE_TOOL_EXECUTED' AND correlation_id = 'OMG-TG-EX-TEST-SYNC'").first();
  assert.equal(audit.actor, 'AGT-10');
  assert.equal(audit.outcome, 'OK');
});

test('Generalization across research, experiments, management/durable tasks, production, and learning — plus strict fake-task-ID blocking', async () => {
  const db = createMemoryD1();
  await seedFullDb(db);
  const env = makeFounderEnv(db);

  // 1) Management & Durable Task Creation (real OMG-TSK row in omega_tasks)
  const taskMock = makeScriptedProviderFetch([
    JSON.stringify({
      intent: 'USE_TOOL',
      tool_calls: [{
        tool: 'create_durable_executive_task',
        args: {
          owner_employee_id: 'AGT-08',
          task_type: 'SEO_TITLE_AUDIT',
          objective_ar: 'مراجعة عناوين آخر 5 شورتس لرفع نسبة النقر للظهور',
          acceptance_criteria_ar: 'تقديم 3 بدائل عناوين واضحة مع مبرر قياسي',
        },
      }],
    }),
    (promptTxt) => {
      const m = /OMG-TSK-[A-Z0-9]+/.exec(promptTxt);
      assert.ok(m, 'Real task ID must be returned in VERIFIED_TOOL_RESULTS');
      return JSON.stringify({
        intent: 'TASK_CREATED',
        answer: `تمام يا محمود، أنشأت مهمة دائمة موثّقة برقم ${m[0]} وأسندتها لآدم (AGT-08) لمراجعة عناوين آخر 5 شورتس.`,
      });
    },
  ]);
  const taskRes = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'خلي آدم يراجع عناوين آخر 5 شورتس واعملي بيها مهمة متابعة',
    lockedEmployeeId: 'AGT-10',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'OMG-TG-EX-TASK-1' },
    fetchImpl: taskMock.fetchImpl,
  });
  assert.equal(taskRes.execution_state, 'EXECUTED');
  assert.equal(taskRes.intent_mode, 'TASK_CREATED');
  const createdId = /OMG-TSK-[A-Z0-9]+/.exec(taskRes.reply_ar)?.[0];
  assert.ok(createdId);
  const taskRow = await db.prepare('SELECT id, task_type, status, checkpoint_json FROM omega_tasks WHERE id = ?').bind(createdId).first();
  assert.equal(taskRow.status, 'PENDING');
  assert.equal(taskRow.task_type, 'SEO_TITLE_AUDIT');
  assert.ok(taskRow.checkpoint_json.includes('AGT-08'));

  // 2) Scientific Experiments: preregister_scientific_experiment writes real OMG-SCI row at $0
  const expRes = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'preregister_scientific_experiment',
    args: {
      question_ar: 'هل التباين العالي في العنوان يرفع قراءة الشورتس؟',
      hypothesis_ar: 'تغيير خط العنوان مع تباين > 7:1 يقلل معدل التخطي في أول ثانيتين',
      metric_name: 'avg_pct_viewed',
      baseline_desc: 'editorial_luxury_default',
      challenger_desc: 'centered_card_high_contrast',
    },
    channelId: 'tamanina_space',
    employeeId: 'AGT-03',
    founderAuthorized: true,
  });
  assert.equal(expRes.ok, true);
  assert.match(expRes.experiment_id, /^OMG-SCI-/);

  // 3) Learning & Memory: record_founder_directive_memory + inspect_learning_synapse_fractal
  const memRes = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'record_founder_directive_memory',
    args: {
      title_ar: 'مزامنة الأرقام قبل التقرير',
      lesson_ar: 'أي تقرير أداء للمؤسس يجب أن يتحقق من حداثة البيانات أولاً.',
      target_employee_id: 'AGT-03',
    },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    founderAuthorized: true,
  });
  assert.equal(memRes.ok, true);
  const learnRes = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'inspect_learning_synapse_fractal',
    args: { query_ar: 'طمأنينة' },
    channelId: 'tamanina_space',
    employeeId: 'AGT-14',
    founderAuthorized: true,
  });
  assert.equal(learnRes.ok, true);

  // 4) Research & Production via runDualIntelligenceCapabilityWithTools across OMEGA layers
  const researchMock = makeScriptedProviderFetch([
    JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'fetch_live_egypt_trends', args: {} }] }),
    JSON.stringify({ intent: 'EXECUTED', answer: 'تم سحب ترندات مصر الحية: الطمأنينة النفسية وتنظيم الوقت.' }),
  ]);
  const layerRes = await runDualIntelligenceCapabilityWithTools(db, env, {
    capability: 'autonomous_curiosity',
    channelId: 'tamanina_space',
    employeeId: 'AGT-02',
    prompt: 'افحص ترندات مصر الحية الآن لقناة طمأنينة.',
    founderAuthorized: true,
    fetchImpl: researchMock.fetchImpl,
    toolImplOverrides: {
      fetch_live_egypt_trends: async () => ({
        ok: true,
        data: { count: 2, google_trends_eg: ['الطمأنينة النفسية', 'تنظيم الوقت'] },
        summary_ar: 'تم سحب ترندين حيين.',
      }),
    },
  });
  assert.equal(layerRes.ok, true);
  assert.equal(layerRes.executed_tools.length, 1);
  assert.equal(layerRes.executed_tools[0].tool, 'fetch_live_egypt_trends');

  // 5) Fabricated task ID STILL blocked even when another tool executed!
  const fakeTaskMock = makeScriptedProviderFetch([
    JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'list_executive_tasks', args: {} }] }),
    JSON.stringify({ intent: 'EXECUTED', answer: 'أنشأت لك مهمة برقم OMG-TSK-FAKE9999 الآن.' }),
  ]);
  const blockedFake = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'اعرض المهام المفتوحة',
    lockedEmployeeId: 'AGT-10',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'OMG-TG-EX-FAKE-1' },
    fetchImpl: fakeTaskMock.fetchImpl,
  });
  assert.ok(blockedFake.reply_ar.includes('وقفت إرسالها'));
});

test('All 15 employees map to real executable tools and security boundaries (auth, paused zozo_crew, kill switch, cross-channel, credentials) fail closed', async () => {
  const db = createMemoryD1();
  await seedFullDb(db);
  const env = makeFounderEnv(db);

  // Every canonical employee AGT-01..AGT-15 has real executable tools in EXECUTIVE_TOOL_REGISTRY
  assert.equal(CREATOR_AGENTS_10.length, 15);
  assert.equal(DUAL_INTELLIGENCE_CAPABILITIES.length, 11);
  for (const emp of CREATOR_AGENTS_10) {
    const tools = EMPLOYEE_AUTHORIZED_TOOLS[emp.id];
    assert.ok(Array.isArray(tools) && tools.length >= 3, `Missing tools for ${emp.id}`);
    assert.deepEqual(tools, EXECUTIVE_TOOL_NAMES);
    for (const toolName of tools) {
      assert.ok(EXECUTIVE_TOOL_NAMES.includes(toolName), `Unimplemented tool ${toolName} for ${emp.id}`);
    }
  }

  // Unauthenticated caller fails closed
  const unauth = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'create_durable_executive_task',
    args: { objective_ar: 'test' },
    channelId: 'tamanina_space',
    founderAuthorized: false,
  });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.error, 'FOUNDER_AUTHORIZATION_REQUIRED');

  // Paused channel (zozo_crew) blocks production mutations while allowing safe inspection
  const pausedWrite = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'prepare_episode_draft',
    args: { slot: 'primary' },
    channelId: 'zozo_crew',
    founderAuthorized: true,
    isChannelPaused: true,
  });
  assert.equal(pausedWrite.ok, false);
  assert.equal(pausedWrite.error, 'PAUSED_CHANNEL_ACTION_BLOCKED');
  assert.ok(!describeExecutiveToolCatalogForPrompt({ isChannelPaused: true }).includes('prepare_episode_draft'));

  // Cross-channel & credential injection in tool args strictly blocked
  const crossCh = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'create_durable_executive_task',
    args: { objective_ar: 'نقل سكريبت zozo_crew إلى طمأنينة' },
    channelId: 'tamanina_space',
    founderAuthorized: true,
  });
  assert.equal(crossCh.ok, false);
  assert.match(crossCh.error, /EXECUTIVE_TOOL_CROSS_CHANNEL_BLOCKED/);

  const credLeak = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'record_founder_directive_memory',
    args: { title_ar: 'test', lesson_ar: 'use api_key=AIzaSyDummySecretValue1234567890123' },
    channelId: 'tamanina_space',
    founderAuthorized: true,
  });
  assert.equal(credLeak.ok, false);
  assert.equal(credLeak.error, 'EXECUTIVE_TOOL_CREDENTIAL_BLOCKED');

  // Kill switch blocks all tools immediately
  await db.prepare("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'").run();
  const killed = await executeAuthorizedExecutiveTool(db, env, {
    toolName: 'inspect_channel_telemetry_and_freshness',
    args: {},
    channelId: 'tamanina_space',
    founderAuthorized: true,
  });
  assert.equal(killed.ok, false);
  assert.equal(killed.error, 'OMEGA_KILL_SWITCH_ACTIVE');

  // Legacy prompt without founderExecutiveAuthorized stays read-only
  const legacyPrompt = buildPrivateTelegramPrompt({
    channel: { name: 'مساحة طمأنينة', auto_pilot_enabled: 1, updated_at: '2026-12-11' },
    channelId: 'tamanina_space',
    specialist: { id: 'AGT-10', name_ar: 'طارق', role_ar: 'مدير', style_ar: 'عملي' },
    userText: 'اخبار القناة',
    context: {},
    founderExecutiveAuthorized: false,
  });
  assert.ok(legacyPrompt.includes('المحادثة للقراءة فقط'));
});


test('Zero silent drops: recovers unanswered Founder messages idempotently without duplicate execution and preserves initialTools across deferred resume', async () => {
  const db = createMemoryD1();
  await seedFullDb(db);
  const dispatches = [];
  const sentAcks = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('actions/workflows/creator_os_morning_briefing.yml/dispatches')) {
      dispatches.push(JSON.parse(opts.body || '{}'));
      return new Response(null, { status: 204 });
    }
    if (u.includes('api.telegram.org/bot') && u.includes('/sendMessage')) {
      sentAcks.push(JSON.parse(opts.body || '{}'));
      return new Response(JSON.stringify({ ok: true, result: { message_id: 900 + sentAcks.length } }), { status: 200 });
    }
    return origFetch(url, opts);
  };
  try {
    const env = makeFounderEnv(db, {
      CF_PAGES_COMMIT_SHA: '867ec8ec7eddb57f9e248f7ac2295274e8c61889',
      GITHUB_DISPATCH_TOKEN: 'ghp-test-dispatch-token',
      CREATOR_TELEGRAM_BOT_TOKEN: '123456:ABCDEF_valid_bot_token_1234567890',
      CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    });

    // Seed two unanswered Founder messages matching 16:37 and 16:43 + one already-answered message
    db.sql.exec(`
      INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
      VALUES
        ('OMG-TGC-UNANS-1', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', 'مسا الفل ايه ممكن يزود المشاهدات؟', 'OMG-TG-EX-4D36094E', datetime('now')),
        ('OMG-TGC-UNANS-2', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', 'اخر تحليل للقناه واضعها ايه وتوقعاتكم ايه ممكن يزيد المشاهدات', 'OMG-TG-EX-A7B7867B', datetime('now')),
        ('OMG-TGC-ANS-1', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', 'رسالة مردود عليها', 'OMG-TG-EX-DONE-1', datetime('now')),
        ('OMG-TGC-ANS-2', '6065493331', 'tamanina_space', 'AGT-10', 'employee', 'DIRECT_ANSWER', 'تم الرد سابقاً', 'OMG-TG-EX-DONE-1', datetime('now'));
    `);

    // First recovery pass claims both unanswered messages, dispatches cloud runner, and sends immediate acks
    const rec1 = await recoverUnansweredFounderMessages(env, { maxMessages: 5, lookbackHours: 6 });
    assert.equal(rec1.ok, true);
    assert.equal(rec1.found_unanswered, 2);
    assert.equal(rec1.recovered_count, 2);
    assert.equal(dispatches.length, 2);
    assert.equal(sentAcks.length, 2);
    assert.ok(sentAcks[0].text.includes('وصلني طلبك'));

    // Second recovery pass MUST be strictly idempotent (zero duplicates!)
    const rec2 = await recoverUnansweredFounderMessages(env, { maxMessages: 5, lookbackHours: 6 });
    assert.equal(rec2.ok, true);
    assert.equal(rec2.recovered_count, 0);
    assert.equal(dispatches.length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Targeted private recovery selects one old verified update and does not repeat it', async t => {
  const db = createMemoryD1();
  await seedFullDb(db);
  db.sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_telegram_updates (
      update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INTEGER, status TEXT, correlation_id TEXT, created_at TEXT);
    INSERT INTO omega_telegram_conversations(id,chat_id,channel_id,employee_id,sender_role,intent_type,message_text,correlation_id,created_at)
    VALUES ('older','10001','tamanina_space','AGT-10','founder','incoming','older','older',datetime('now','-15 minutes')),
           ('original','10001','tamanina_space','AGT-10','founder','incoming','original','original',datetime('now','-10 minutes'));
    INSERT INTO omega_telegram_updates(update_id,chat_id,message_ts,status,correlation_id)
    VALUES (1,'10001',unixepoch('now')-900,'PROCESSED','older'),(2,'10001',unixepoch('now')-600,'PROCESSED','original');
  `);
  const env = makeFounderEnv(db, {CF_PAGES_COMMIT_SHA:'a'.repeat(40), GITHUB_DISPATCH_TOKEN:'fixture',
    CREATOR_TELEGRAM_CHAT_ID:'10001'});
  let calls=0;
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    calls++;
    assert.equal(new URL(url).hostname,'api.github.com');
    assert.equal(init.body.includes('original'),false);
    return new Response(null,{status:204});
  });
  const {createHash}=await import('node:crypto');
  const targetDigest=createHash('sha256').update('original').digest('hex');
  const attempt=()=>recoverUnansweredFounderMessages(env,{targetDigest});
  const results=await Promise.all([attempt(),attempt()]);
  assert.equal(results.reduce((sum,r)=>sum+r.recovered_count,0),1);
  assert.equal(calls,1);
  const row=db.sql.prepare("SELECT correlation_id, status, payload_json FROM omega_reasoning_checkpoints WHERE capability='private_telegram'").get();
  assert.equal(row.correlation_id,'original');
  assert.equal(row.status,'TG_WAITING');
  assert.equal(JSON.parse(row.payload_json).refreshContext,true);
  const {recoverFailedShift}=await import('../functions/api/telegram.js');
  db.sql.exec(`
    UPDATE omega_telegram_conversations SET message_text='حالة الوردية' WHERE id='original';
    INSERT INTO omega_telegram_conversations(id,chat_id,channel_id,employee_id,sender_role,intent_type,message_text,correlation_id,created_at)
    VALUES ('notice','10001','tamanina_space','AGT-10','employee','QUESTION','notice','original',datetime('now'));
    UPDATE omega_reasoning_checkpoints SET status='TG_FAILURE_NOTICE_SENT',attempts=1,resumed_trace_id='notice'
      WHERE correlation_id='original';
    CREATE TEMP TABLE omega_execution_traces(execution_id TEXT,correlation_id TEXT,final_decision_json TEXT,actual_model_and_provider_json TEXT);
    INSERT INTO omega_execution_traces VALUES ('notice','original','{"generated_reply_accepted":false}',
      '{"execution_kind":"BLOCKED","delivery":{"status":"SENT_VERIFIED","message_id":3}}');
  `);
  assert.equal(await recoverFailedShift(env,'f'.repeat(64)),false);
  assert.equal(await recoverFailedShift(env,targetDigest),true);
  assert.equal(await recoverFailedShift(env,targetDigest),false);
  assert.equal(calls,2);
  const ctx=JSON.parse(db.sql.prepare("SELECT payload_json FROM omega_reasoning_checkpoints WHERE correlation_id='original'").get().payload_json);
  assert.equal(ctx.founderExecutiveAuthorized,false);
  assert.equal(ctx.noticeTrace,'notice');
});

test('Private shift separates current grant from a prior release and excludes unrelated work',async()=>{
  const {readTelegramShift}=await import('../functions/_omega-telegram-shift.js');
  const DB=createMemoryD1();
  await seedFullDb(DB);
  DB.sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_activation_state(id TEXT PRIMARY KEY,operating_mode TEXT,auto_protection_active INTEGER,p0_blockers_cleared INTEGER);
    INSERT OR REPLACE INTO omega_activation_state(id,operating_mode,auto_protection_active,p0_blockers_cleared) VALUES('global','LIVE_ADAPTIVE',0,1);
    UPDATE omega_control_state SET kill_epoch=5 WHERE id='global';
    INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES ('grant','founder_live_adaptive_risk','tamanina_space','g','FOUNDER_RISK_ACCEPTED','{"actor":"founder_authenticated","kill_epoch":5}',datetime('now'),datetime('now')),
    ('founder-live-workday:tamanina_space:2026-12-15','founder_live_workday','tamanina_space','work','JOB_ASSIGNED','{"commit_sha":"prior","job":{"ordinal":3}}',datetime('now'),datetime('now'));
  `);
  const env={DB,CF_PAGES_COMMIT_SHA:'e'.repeat(40),P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH:'true'};
  const read=()=>readTelegramShift(env,'tamanina_space','2026-12-15');
  const shift=await read();
  assert.equal(shift.grant_valid,1);
  assert.equal(shift.same_release,0);
  assert.equal(shift.assigned_ordinal,3);
  assert.equal(await readTelegramShift(env,'zozo_crew','2026-12-15'),null);
  DB.sql.exec("UPDATE omega_control_state SET kill_epoch=6 WHERE id='global'");
  assert.equal((await read()).grant_valid,0);
});
