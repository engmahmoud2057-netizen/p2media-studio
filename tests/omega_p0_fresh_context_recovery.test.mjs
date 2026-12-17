import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { buildVerifiedRuntimeIntelligenceSignature, getOmegaActivationState } from '../functions/_omega-live-orchestrator.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  DEEPSEEK_SANDBASE_CHAT_URL,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_MODELS_URL,
  ensureDualIntelligenceTables,
  resumeCheckpointedReasoningTasks,
  runPrivateTelegramGemini,
  sanitizeScopedReasoningContext,
} from '../functions/_omega-dual-intelligence.js';
import { enforceShortsOnly2PerDayPolicy } from '../functions/api/meeting.js';
import { runBoundedCollaboration } from '../functions/_omega-collective-brain.js';
import { EXECUTIVE_TOOL_REGISTRY, runAutonomousExecutiveLoop } from '../functions/_omega-executive-tools.js';
import { readTelegramShift } from '../functions/_omega-telegram-shift.js';
import { chunkTelegramText, sendPrivateFounderAcceptanceReport } from '../functions/_omega-telegram-acceptance-report.js';
import { reconcileOutcomeUnverifiedTasks } from '../functions/_omega-public-workday.js';
import { OMEGA_AUDIT_CRON, resolveCronJob } from '../cron_dispatcher/src/index.js';
import {
  buildPrivateTelegramPrompt,
  evaluateTelegramCognitiveVerification,
  handleHumanDirectorMessage,
  onRequestPost as telegramOnRequestPost,
} from '../functions/api/telegram.js';

async function createMemoryD1() {
  const raw = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind(...b) { return wrap(sql, b); },
    async first() { return raw.prepare(sql).get(...params) ?? null; },
    async all() { return { results: raw.prepare(sql).all(...params), success: true }; },
    async run() {
      const info = raw.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  const db = {
    raw,
    prepare(sql) { return wrap(sql, []); },
    async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await getOmegaActivationState(db, {});
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(typeof stmt === 'string' ? stmt : stmt.sql); } catch {}
  }
  raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
    UPDATE omega_activation_state SET operating_mode = 'LIVE_ADAPTIVE', p0_blockers_cleared = 1, auto_protection_active = 0, founder_approval_ref = 'FOUNDER-LIVE-AUTH', founder_approved_at = datetime('now'), deployed_commit_sha = '8a52e607492c24f543f27304a0090cc3093c5a8c' WHERE id = 'global';
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES
      ('studio-proof-p0', 'studio_atomic_claim', 'tamanina_space', 'corr-p0', 'COMPLETED', '{"final_qa_model":"gemini-3.8-flash"}', datetime('now'), datetime('now')),
      ('founder_live_adaptive_risk:8a52e607492c24f543f27304a0090cc3093c5a8c', 'founder_live_adaptive_risk', 'tamanina_space', 'corr-risk', 'FOUNDER_RISK_ACCEPTED', '{"kill_epoch":1,"commit_sha":"8a52e607492c24f543f27304a0090cc3093c5a8c","actor":"founder_authenticated"}', datetime('now'), datetime('now'));
  `);
  return db;
}

function makeProdEnv(db, sha = '8a52e607492c24f543f27304a0090cc3093c5a8c') {
  return {
    DB: db,
    CF_PAGES_COMMIT_SHA: sha,
    STUDIO_BRIDGE_KEY: 'bridge-secret-p0',
    CREATOR_TELEGRAM_BOT_TOKEN: '123456789:AAHtestTokenForUnitTestVerification0123456789',
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
    P2MEDIA_PREVIEW_ISOLATED: 'false',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_COGNITIVE_POLICY_ENFORCED: 'true',
    P2MEDIA_COGNITIVE_REASONING_DEPTH: 'adaptive',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3.8-flash',
    P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS: 'gemini-3.7-flash,gemini-3.6-flash',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-OMEGA-COG-CASCADE-20261215',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'adaptive',
    P2MEDIA_TELEGRAM_GROQ_FREE_ACCOUNT: 'false',
    P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'false',
    P2MEDIA_DISABLE_SLOW_NOTICE: 'true',
    GEMINI_API_KEY: 'test-gemini-key-p0',
    SANDBASE_API_KEY: 'test-sandbase-key-p0',
  };
}

test('Regression OMG-TRC-E5791EBF: 15K+ base prompt + 3 multi-tool results (>19K chars) succeeds on Round 1 synthesis without TELEGRAM_CONTEXT_TOO_LONG and strips redundant catalog', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  const bigPrompt = [
    'أنت طارق (AGT-10).',
    'الأدوات المعتمدة المتاحة لك الآن:',
    '• tool_a: ' + 'x'.repeat(3800),
    JSON.stringify({ channel: 'tamanina_space', context: { pad: 'y'.repeat(11000) }, request: 'حقق في الإنتاج' }),
  ].join('\n');
  assert.ok(bigPrompt.length > 14800, 'Reproduces exact OMG-CHK-87CF20A6 14.9K base prompt size');

  const seenRoundPrompts = [];
  const loopRes = await runAutonomousExecutiveLoop(db, env, {
    basePrompt: bigPrompt,
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-E5791EBF-REPRO',
    founderAuthorized: true,
    maxToolRounds: 1,
    toolImplOverrides: {
      inspect_production_and_schedule: async () => ({ ok: true, data: { info: 'p'.repeat(2200) }, summary_ar: 'فحص الإنتاج تم' }),
      inspect_governance_budget_and_team: async () => ({ ok: true, data: { info: 'b'.repeat(2200) }, summary_ar: 'فحص الميزانية تم' }),
      inspect_channel_telemetry_and_freshness: async () => ({ ok: true, data: { info: 't'.repeat(2200) }, summary_ar: 'فحص التحليلات تم' }),
    },
    invokeModel: async (turnPrompt, { round }) => {
      seenRoundPrompts.push(turnPrompt);
      const clean = sanitizeScopedReasoningContext(turnPrompt, { channelId: 'tamanina_space' });
      assert.equal(clean.truncated, false, `Round ${round} must NOT truncate (${turnPrompt.length} chars)`);
      if (round === 0) {
        return {
          calls: 1,
          text: JSON.stringify({
            intent: 'USE_TOOL',
            tool_calls: [
              { tool: 'inspect_production_and_schedule', args: {} },
              { tool: 'inspect_governance_budget_and_team', args: {} },
              { tool: 'inspect_channel_telemetry_and_freshness', args: {} },
            ],
          }),
        };
      }
      return {
        calls: 1,
        text: JSON.stringify({ intent: 'EXECUTED', answer: 'فحصت الإنتاج والميزانية والتحليلات بالأدلة الحية.' }),
      };
    },
  });

  assert.equal(loopRes.executed_tools.length, 3);
  assert.equal(loopRes.parsed?.intent, 'EXECUTED');
  assert.equal(seenRoundPrompts.length, 2);
  assert.ok(!seenRoundPrompts[1].includes('• tool_a:'), 'Final synthesis round must strip redundant tool catalog');
  assert.ok(seenRoundPrompts[1].includes('VERIFIED_TOOL_RESULTS'));
});

test('Regression Requirement #7: BLOCKED synthesis after tools ran NEVER stamps EXECUTED in footer or trace, and verifier rejects BLOCKED+EXECUTED', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  let callNum = 0;

  const res = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'يا طارق افحص حالة الإنتاج والجدول الآن',
    telegramChatId: null,
    lockedEmployeeId: 'AGT-10',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'OMG-TG-EX-BLOCKED-FOOTER', hosted: true },
    toolImplOverrides: {
      inspect_production_and_schedule: async () => ({ ok: true, data: { status: 'ok' }, summary_ar: 'تم الفحص' }),
    },
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        callNum += 1;
        if (callNum === 1) {
          return Response.json({
            modelVersion: 'gemini-3.8-flash',
            responseId: 'resp-r0-tool-call',
            candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'inspect_production_and_schedule', args: {} }] }) }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, totalTokenCount: 140 },
          });
        }
        return new Response('{"error":{"code":503,"message":"Busy"}}', { status: 503 });
      }
      if (u.includes('api.sandbase.ai')) {
        return new Response('{"error":{"message":"Busy"}}', { status: 503 });
      }
      throw new Error(`Unexpected URL: ${u}`);
    },
  });

  assert.ok(res.trace_id);
  assert.equal(res.execution_state, 'TOOLS_ONLY_SYNTHESIS_BLOCKED');
  assert.ok(!String(res.reply_ar || '').includes('| EXECUTED |'), 'Footer must NEVER display EXECUTED on a BLOCKED synthesis turn');
  const sig = buildVerifiedRuntimeIntelligenceSignature({
    operatingMode: 'LIVE_ADAPTIVE',
    traceId: res.trace_id,
    provenanceClass: 'BLOCKED',
    modelUsed: 'no_verified_model',
    employeeId: 'AGT-10',
    employeeNameAr: 'طارق',
    channelId: 'tamanina_space',
    channelStatus: 'ACTIVE',
    executionState: res.execution_state,
    modules: [],
  });
  assert.ok(sig.includes('TOOLS_ONLY_SYNTHESIS_BLOCKED') && !sig.includes('| EXECUTED]'), `Footer must show TOOLS_ONLY_SYNTHESIS_BLOCKED, got: ${sig}`);

  const tr = await db.prepare('SELECT * FROM omega_execution_traces WHERE execution_id = ?').bind(res.trace_id).first();
  const fin = JSON.parse(tr.final_decision_json);
  assert.equal(fin.execution_state, 'TOOLS_ONLY_SYNTHESIS_BLOCKED');
  assert.equal(tr.decision_actually_executed, 0);

  // Verifier must also explicitly reject legacy BLOCKED + EXECUTED contradiction
  const badVerdict = evaluateTelegramCognitiveVerification(
    { reply_ar: 'رد طويل'.repeat(5), trace_id: 'OMG-TRC-E5791EBF', execution_kind: 'BLOCKED', fallback_reason: 'TELEGRAM_CONTEXT_TOO_LONG' },
    {
      execution_id: 'OMG-TRC-E5791EBF',
      observed_outcome: 'DEGRADED:TELEGRAM_CONTEXT_TOO_LONG',
      fallback_reason: 'TELEGRAM_CONTEXT_TOO_LONG',
      actual_model_and_provider_json: JSON.stringify({ model: null, provider: null, execution_kind: 'BLOCKED' }),
      final_decision_json: JSON.stringify({ execution_state: 'EXECUTED', generated_reply_accepted: false }),
      retrieved_knowledge_ids_json: '[]',
    }
  );
  assert.equal(badVerdict.ok, false);
  assert.ok(badVerdict.failures.includes('MISLEADING_EXECUTED_STATE_ON_BLOCKED_TURN'));
});

test('Regression OMG-TRC-2183936F: post-fix recovery preserves monotonic attempts (no ALREADY_CHECKPOINTED collision), preserves executive auth, and deduplicates resent messages', async () => {
  const db = await createMemoryD1();
  const newSha = '9999999999999999999999999999999999999999';
  const oldSha = '5fe8af4915ca7457f0ed01475467b34bc5e546b7';
  const env = makeProdEnv(db, newSha);

  // Seed exact OMG-CHK-87CF20A6 + duplicate OMG-CHK-10A588AC state with existing :resume:1 reservation!
  const dupText = 'يا طارق افحص توقف الإنتاج الآن بدون تكرار';
  db.raw.exec(`
    INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
    VALUES
      ('TGC-1', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', '${dupText}', 'OMG-TG-EX-ORIG01', datetime('now','-20 minutes')),
      ('TGC-2', '6065493331', 'tamanina_space', 'AGT-10', 'employee', 'QUESTION', 'معاك طارق (AGT-10)\nحاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد.', 'OMG-TG-EX-ORIG01', datetime('now','-19 minutes')),
      ('TGC-3', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', '${dupText}', 'OMG-TG-EX-DUP002', datetime('now','-10 minutes')),
      ('TGC-4', '6065493331', 'tamanina_space', 'AGT-10', 'employee', 'QUESTION', 'معاك طارق (AGT-10)\nحاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد.', 'OMG-TG-EX-DUP002', datetime('now','-9 minutes'));
    INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, created_at, updated_at)
    VALUES ('RES-OLD-1', 'telegram-studio:OMG-TG-EX-ORIG01:resume:1', date('now'), 'tamanina_space', 'operations:primary_llm:provider:studio-free:gemini-3-flash-preview', 1, 1, 0, 0, 'RECONCILED', 'OMG-TG-EX-ORIG01:resume:1', datetime('now','-19 minutes'), datetime('now','-19 minutes'));
    INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, last_error, resumed_trace_id, created_at, updated_at)
    VALUES
      ('OMG-CHK-87CF20A6', 'private:OMG-TG-EX-ORIG01', 'tamanina_space', 'AGT-10', 'private_telegram', 'TG_RECOVERY_FAILED', 'h1',
       '${JSON.stringify({ prompt: 'old', channelId: 'tamanina_space', corr: 'OMG-TG-EX-ORIG01', employee: 'AGT-10', knowledge: [], skills: [], modules: [], schema_version: 1, sha: oldSha, founderExecutiveAuthorized: true, expires: Date.now() - 1000 })}',
       'OMG-TG-EX-ORIG01', 1, 'MODEL_UNVERIFIED', 'OMG-TRC-OLD1', datetime('now','-20 minutes'), datetime('now','-15 minutes')),
      ('OMG-CHK-10A588AC', 'private:OMG-TG-EX-DUP002', 'tamanina_space', 'AGT-10', 'private_telegram', 'TG_RECOVERY_FAILED', 'h2',
       '${JSON.stringify({ prompt: 'old', channelId: 'tamanina_space', corr: 'OMG-TG-EX-DUP002', employee: 'AGT-10', knowledge: [], skills: [], modules: [], schema_version: 1, sha: oldSha, founderExecutiveAuthorized: true, expires: Date.now() - 1000 })}',
       'OMG-TG-EX-DUP002', 1, 'MODEL_UNVERIFIED', 'OMG-TRC-OLD2', datetime('now','-10 minutes'), datetime('now','-5 minutes'));
  `);

  const origFetch = globalThis.fetch;
  let telegramSends = 0;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      return Response.json({
        modelVersion: 'gemini-3.8-flash',
        responseId: 'resp-postfix-ok-2',
        candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'تم استرداد الطلب بنجاح على السلسلة الجديدة 3.8 مع كامل التفويض التنفيذي.' }) }] } }],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, totalTokenCount: 165 },
      });
    }
    if (u.includes('api.telegram.org')) {
      telegramSends += 1;
      return Response.json({ ok: true, result: { message_id: 900 + telegramSends, chat: { id: 6065493331, type: 'private' } } });
    }
    return origFetch(url, opts);
  };
  try {
    // 1st sweep: recovers OMG-CHK-87CF20A6 on attempt #2 (:resume:2 — ZERO collision with :resume:1!)
    const req1 = new Request('https://p2media-studio.pages.dev/api/telegram', {
      method: 'POST',
      headers: { Authorization: 'Bearer bridge-secret-p0', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume_stalled_private_reply', commit_sha: newSha }),
    });
    const r1 = await (await telegramOnRequestPost({ request: req1, env })).json();
    assert.equal(r1.status, 'SENT_VERIFIED');
    assert.equal(r1.model_verified, true);
    assert.equal(telegramSends, 1);

    const chk1 = await db.prepare("SELECT status, attempts FROM omega_reasoning_checkpoints WHERE id='OMG-CHK-87CF20A6'").first();
    assert.equal(chk1.status, 'SENT_VERIFIED');
    assert.equal(chk1.attempts, 2, 'Attempts must monotonically increment 1 -> 2, never reset to 0');

    // 2nd sweep: duplicate OMG-CHK-10A588AC (same Founder message text) must NOT be replayed!
    const req2 = new Request('https://p2media-studio.pages.dev/api/telegram', {
      method: 'POST',
      headers: { Authorization: 'Bearer bridge-secret-p0', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume_stalled_private_reply', commit_sha: newSha }),
    });
    const r2 = await (await telegramOnRequestPost({ request: req2, env })).json();
    assert.equal(r2.status, 'IDLE', 'Duplicate resent message must be deduplicated cleanly');
    assert.equal(telegramSends, 1, 'Must NOT send a duplicate Telegram reply');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Fresh conversation inherits identical ARCH-SPEC-OMEGA-11-v2, institutional memory, 4-tier cascade, auth & reservations as existing conversation', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  db.raw.exec(`
    INSERT INTO creator_agent_memory (id, channel_id, agent_id, memory_type, title_ar, lesson_ar, importance, created_at, updated_at)
    VALUES ('MEM-FRESH-1', 'tamanina_space', 'ALL', 'institutional', 'سياسة النماذج', 'نلتزم بسلسلة 3.8 ثم 3.7 ثم 3.6 ثم DeepSeek كحد أدنى.', 9, datetime('now'), datetime('now'));
  `);
  const seenPrompts = [];
  const mockFetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      seenPrompts.push(JSON.parse(opts.body).contents[0].parts[0].text);
      return Response.json({
        modelVersion: 'gemini-3.8-flash',
        responseId: `resp-fresh-${seenPrompts.length}`,
        candidates: [{ content: { parts: [{ text: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'المؤسسة تعمل بسلسلة 3.8 ثم 3.7 ثم 3.6 ثم DeepSeek وتفويض دائم ساري.' }) }] } }],
        usageMetadata: { promptTokenCount: 150, candidatesTokenCount: 40, totalTokenCount: 190 },
      });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  // Fresh conversation (zero prior messages in DB)
  const freshRes = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'يا سلمى، إيه سياسة النماذج الحالية في المؤسسة؟',
    telegramChatId: null,
    lockedEmployeeId: 'AGT-03',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'OMG-FRESH-COMP-1', hosted: true },
    fetchImpl: mockFetch,
  });
  const freshTrace = await db.prepare('SELECT * FROM omega_execution_traces WHERE execution_id = ?').bind(freshRes.trace_id).first();
  const freshKnw = JSON.parse(freshTrace.retrieved_knowledge_ids_json);
  assert.ok(freshKnw.includes('arch:ARCH-SPEC-OMEGA-11-v2'));
  assert.ok(freshKnw.includes('MEM-FRESH-1'));
  assert.equal(freshRes.model, 'gemini-3.8-flash');
  assert.equal(freshRes.model_verified, true);
  assert.ok(seenPrompts[0].includes('ARCH-SPEC-OMEGA-11-v2'));
  assert.ok(seenPrompts[0].includes('gemini-3.8-flash'));
});

test('Regression SANDBASE_EMPTY_RESPONSE: private SandBase high-effort reasoning omits artificial max_tokens cap and surfaces real error code instead of masking as PRIVATE_FALLBACK_NOT_QUALIFIED', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  const sandbaseBodies = [];

  const res = await runPrivateTelegramGemini(env, 'يا طارق، حلل سبب توقف الإنتاج بعمق واستخرج الأدلة والتوصيات', {
    channelId: 'tamanina_space',
    correlationId: 'OMG-REPRO-SB-EMPTY-1',
    employeeId: 'AGT-10',
    models: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
    thinking: 'high',
    qualification: 'QUAL-OMEGA-COG-CASCADE-20261215',
    fetchImpl: async (url, opts) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        return new Response('{"error":{"code":429,"message":"You exceeded your current quota"}}', { status: 429 });
      }
      if (u === DEEPSEEK_SANDBASE_MODELS_URL) {
        return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, context_length: 1048576 }] });
      }
      if (u === `${DEEPSEEK_SANDBASE_MODELS_URL}/${DEEPSEEK_SANDBASE_FREE_MODEL_ID}`) {
        return Response.json({
          id: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          enabled: true,
          model_card: { prompt_token_price: 0, completion_token_price: 0 },
        });
      }
      if (u === DEEPSEEK_SANDBASE_CHAT_URL) {
        sandbaseBodies.push(JSON.parse(opts.body));
        return Response.json({
          id: 'sb-empty-test-1',
          model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          choices: [{ finish_reason: 'length', message: { role: 'assistant', content: '' } }],
          usage: { prompt_tokens: 500, completion_tokens: 4096, total_tokens: 4596, cost: 0 },
        });
      }
      throw new Error(`Unexpected URL: ${u}`);
    },
  });

  assert.equal(sandbaseBodies.length, 1);
  assert.equal(sandbaseBodies[0].reasoning_effort, 'high');
  assert.equal(sandbaseBodies[0].max_tokens, undefined, 'SandBase private reasoning must omit tight max_tokens cap so reasoning never starves final JSON');
  assert.equal(res.executionKind, 'BLOCKED');
  assert.equal(res.reason, 'SANDBASE_EMPTY_RESPONSE', 'Must surface true SANDBASE_EMPTY_RESPONSE instead of GEMINI_HTTP_429_PRIVATE_FALLBACK_NOT_QUALIFIED');
});

test('Regression duplicate read-only tool calls: runAutonomousExecutiveLoop prevents repeating identical read-only tools across rounds', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  let listCalls = 0;
  let roundCount = 0;

  const res = await runAutonomousExecutiveLoop(db, env, {
    basePrompt: 'أنت طارق (AGT-10). افحص المهام.',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-NO-DUP-TOOL',
    founderAuthorized: true,
    maxToolRounds: 2,
    toolImplOverrides: {
      list_executive_tasks: async () => {
        listCalls += 1;
        return { ok: true, data: { tasks: [] }, summary_ar: 'قائمة المهام فارغة' };
      },
    },
    invokeModel: async (_prompt, { round }) => {
      roundCount += 1;
      if (round === 0) {
        return { calls: 1, text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'list_executive_tasks', args: {} }] }) };
      }
      if (round === 1) {
        // Model erroneously tries to re-invoke identical read-only tool
        return { calls: 1, text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'list_executive_tasks', args: {} }] }) };
      }
      return { calls: 1, text: JSON.stringify({ intent: 'EXECUTED', answer: 'تم فحص المهام مرة واحدة فقط بنجاح.' }) };
    },
  });

  assert.equal(listCalls, 1, 'Identical read-only tool must NEVER execute twice across rounds');
  assert.equal(res.executed_tools.length, 1);
  assert.equal(res.parsed?.intent, 'EXECUTED');
  assert.equal(roundCount, 3);
});

test('Institutional Decision Sovereignty: enforceShortsOnly2PerDayPolicy honors autonomous episode_count=0, POSTPONE, CANCEL, and RESCHEDULE without hardcoded override', () => {
  const zeroDec = enforceShortsOnly2PerDayPolicy({
    sovereign_override: true,
    autonomous_episode_count: 0,
    publish_action: 'POSTPONE',
    publish_slots_cairo: [],
  });
  assert.equal(zeroDec.daily_target_shorts, 0);
  assert.equal(zeroDec.publish_action, 'POSTPONE');
  assert.deepEqual(zeroDec.publish_slots_cairo, []);
  assert.equal(zeroDec.strategy_mode, 'autonomous_council_sovereign');

  const resched = enforceShortsOnly2PerDayPolicy({
    sovereign_override: true,
    autonomous_episode_count: 1,
    publish_action: 'RESCHEDULE',
    publish_slots_cairo: ['21:30'],
  });
  assert.equal(resched.daily_target_shorts, 1);
  assert.equal(resched.publish_action, 'RESCHEDULE');
  assert.deepEqual(resched.publish_slots_cairo, ['21:30']);
});

test('Durable Cloud Recovery: resumeCheckpointedReasoningTasks reconciles stale synthetic OMG-RTR-VER probes (>30m) without wasting LLM inference', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  db.raw.exec(`
    INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, created_at, updated_at)
    VALUES ('OMG-CHK-STALE-PROBE', 'probe:1', 'tamanina_space', 'AGT-10', 'general_reasoning', 'CHECKPOINTED_AWAITING_RESOURCES', 'h', '{"prompt":"probe"}', 'OMG-RTR-VER-TEST-6', 1, datetime('now','-90 minutes'), datetime('now','-90 minutes'));
  `);
  let fetchCalled = 0;
  const res = await resumeCheckpointedReasoningTasks(db, env, {
    channelId: 'tamanina_space',
    maxItems: 5,
    allowAuthorizedProductionResume: true,
    fetchImpl: async () => { fetchCalled += 1; return new Response('{}', { status: 500 }); },
  });
  assert.equal(res.reconciled_stale_probes, 1);
  assert.equal(res.resumed, 0, 'Expired synthetic router probes must be reconciled without replaying LLM inference');
  const row = await db.prepare("SELECT status, last_error FROM omega_reasoning_checkpoints WHERE id='OMG-CHK-STALE-PROBE'").first();
  assert.equal(row.status, 'RECONCILED_PROBE_EXPIRED');
});

test('Genuine Collaboration Recovery: expired orphan OPEN collab events transition to TIMED_OUT_ORPHAN without causing permanent DUPLICATE_COLLAB_TASK', async () => {
  const db = await createMemoryD1();
  const env = { ...makeProdEnv(db), P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EVENT_BUS: 'true' };
  const objectiveAr = 'اقتراح تجربة محتوى صغيرة قابلة للدحض وتحديد تفسير بديل ونقد قائم على الأدلة من الملاحظات المتاحة. لا تنفيذ ولا نشر.';
  const nowMs = Date.parse('2026-12-16T00:05:00.000Z');
  // Seed an expired orphan OPEN event with the exact same objective hash
  const firstRun = await runBoundedCollaboration(db, {
    env,
    senderAgentId: 'AGT-03',
    recipientAgentIds: ['AGT-04'],
    channelScope: 'tamanina_space',
    evidenceIds: ['OMG-EVD-TEST1'],
    objectiveAr,
    roundsRequested: 2,
    budgetCallsCap: 4,
    useOptionalLlm: false,
    idempotencyKey: 'orphan-ev-1',
    expiresAt: '2026-12-16T00:01:00.000Z',
    nowMs: Date.parse('2026-12-16T00:00:00.000Z'),
    independentProposerFn: async ({ agentId }) => ({ proposal_ar: `مقترح ${agentId}`, stance: 'SUPPORT' }),
    critiqueFn: async ({ agentId }) => ({ critique_ar: `نقد ${agentId}`, stance: 'SUPPORT' }),
  });
  assert.equal(firstRun.ok, true);
  // Simulate an edge timeout leaving the event stuck OPEN past expires_at
  db.raw.exec("UPDATE omega_collab_events SET status = 'OPEN', expires_at = '2026-12-16T00:01:00.000Z' WHERE event_id = '" + firstRun.event_id + "'");
  const retryRun = await runBoundedCollaboration(db, {
    env,
    senderAgentId: 'AGT-03',
    recipientAgentIds: ['AGT-04'],
    channelScope: 'tamanina_space',
    evidenceIds: ['OMG-EVD-TEST1'],
    objectiveAr,
    roundsRequested: 2,
    budgetCallsCap: 4,
    useOptionalLlm: false,
    idempotencyKey: 'orphan-ev-2',
    nowMs,
    independentProposerFn: async ({ agentId }) => ({ proposal_ar: `مقترح جديد ${agentId}`, stance: 'SUPPORT' }),
    critiqueFn: async ({ agentId }) => ({ critique_ar: `نقد جديد ${agentId}`, stance: 'SUPPORT' }),
  });
  assert.equal(retryRun.ok, true);
  assert.notEqual(retryRun.status, 'DUPLICATE_COLLAB_TASK');
  assert.ok(retryRun.proposal_id, 'Fresh collaboration must complete and record a proposal');
  const oldEv = await db.prepare('SELECT status FROM omega_collab_events WHERE event_id = ?').bind(firstRun.event_id).first();
  assert.equal(oldEv.status, 'TIMED_OUT_ORPHAN');
});

test('Durable 2-Step Collaboration: checkpointRound1Only persists Round 1 and Round 2 resumes without repeating Round 1 LLM calls', async () => {
  const db = await createMemoryD1();
  const env = { ...makeProdEnv(db), P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EVENT_BUS: 'true' };
  let r1Calls = 0;
  let r2Calls = 0;
  const r1 = await runBoundedCollaboration(db, {
    env,
    senderAgentId: 'AGT-03',
    recipientAgentIds: ['AGT-04', 'AGT-14'],
    channelScope: 'tamanina_space',
    evidenceIds: ['OMG-EVD-2STEP'],
    objectiveAr: 'اختبار التعاون المرحلي المتين عبر جولتين بدون تكرار استدلال الجولة الأولى',
    roundsRequested: 2,
    budgetCallsCap: 6,
    useOptionalLlm: true,
    authorizedDualCollab: true,
    checkpointRound1Only: true,
    idempotencyKey: 'durable-2step-collab',
    independentProposerFn: async ({ agentId, noteAttempt }) => {
      r1Calls += 1;
      noteAttempt();
      return { proposal_ar: `مقترح مستقل من ${agentId}`, stance: 'SUPPORT', receipt: { response_id: `r1-${agentId}`, model: 'deepseek/deepseek-v4.1-flash:free' } };
    },
    critiqueFn: async () => { throw new Error('Round 2 must not run during checkpointRound1Only'); },
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'ROUND1_CHECKPOINTED');
  assert.equal(r1Calls, 3);
  assert.equal(r1.rounds_executed, 1);

  const r2 = await runBoundedCollaboration(db, {
    env,
    senderAgentId: 'AGT-03',
    recipientAgentIds: ['AGT-04', 'AGT-14'],
    channelScope: 'tamanina_space',
    evidenceIds: ['OMG-EVD-2STEP'],
    objectiveAr: 'اختبار التعاون المرحلي المتين عبر جولتين بدون تكرار استدلال الجولة الأولى',
    roundsRequested: 2,
    budgetCallsCap: 6,
    useOptionalLlm: true,
    authorizedDualCollab: true,
    checkpointRound1Only: false,
    idempotencyKey: 'durable-2step-collab',
    independentProposerFn: async () => { throw new Error('Round 1 must NOT be repeated on Round 2 resume'); },
    critiqueFn: async ({ agentId, peerProposals, noteAttempt }) => {
      r2Calls += 1;
      assert.equal(peerProposals.length, 2, 'Each critic must inspect peer Round 1 proposals');
      noteAttempt();
      return { critique_ar: `نقد قائم على الأدلة من ${agentId}`, stance: agentId === 'AGT-14' ? 'OPPOSE' : 'SUPPORT', receipt: { response_id: `r2-${agentId}`, model: 'deepseek/deepseek-v4.1-flash:free' } };
    },
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.event_id, r1.event_id, 'Round 2 must complete the exact same collaboration event');
  assert.ok(r2.proposal_id, 'Round 2 must record omega_collab_proposals');
  assert.equal(r1Calls, 3, 'Round 1 must not be re-executed');
  assert.equal(r2Calls, 3);
  assert.equal(r2.rounds_executed, 2);
  assert.equal(r2.llm_calls, 6);
  const ev = await db.prepare('SELECT status, round_number FROM omega_collab_events WHERE event_id = ?').bind(r1.event_id).first();
  assert.equal(ev.status, 'COMPLETED');
  assert.equal(ev.round_number, 2);
});

test('Phase 1 Telegram Delivery Layer: chunkTelegramText cleanly splits >4096-char Arabic replies on paragraph/line boundaries without cognition truncation', async () => {
  const longText = Array.from({ length: 45 }, (_, i) => `فقرة تحليلية رقم ${i + 1}: ` + 'تفاصيل تشغيلية موثّقة من قاعدة البيانات '.repeat(4)).join('\n\n');
  assert.ok(longText.length > 7000);
  const chunks = chunkTelegramText(longText, 3800);
  assert.ok(chunks.length >= 2, 'Must split into multiple Telegram-safe chunks');
  for (const c of chunks) {
    assert.ok(c.length <= 3800 && c.length > 0);
  }
  assert.equal(chunks.join('\n\n').replace(/\s+/g, ' ').trim(), longText.replace(/\s+/g, ' ').trim(), 'Zero text loss across chunks');

  const origFetch = globalThis.fetch;
  const sentPayloads = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    sentPayloads.push(body.text);
    return Response.json({ ok: true, result: { message_id: 900 + sentPayloads.length, chat: { id: 6065493331, type: 'private' } } });
  };
  try {
    const env = makeProdEnv(null);
    const res = await sendPrivateFounderAcceptanceReport(env, longText);
    assert.equal(res.ok, true);
    assert.equal(res.status, 'SENT_VERIFIED');
    assert.equal(res.chunks_sent, chunks.length);
    assert.equal(sentPayloads.length, chunks.length);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 2 Complete live_shift, list_executive_tasks full visibility, idempotent executive task creation, and anti-HOLD/no-forced-pub guardrails', async () => {
  const db = await createMemoryD1();
  const env = makeProdEnv(db);
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const todayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  db.raw.exec(`
    INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, founder_approval_ref, founder_approved_at, deployed_commit_sha, updated_at)
    VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, 'FOUNDER-LIVE-AUTH', datetime('now'), '8a52e607492c24f543f27304a0090cc3093c5a8c', datetime('now'));
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('founder-live-workday:tamanina_space:${yesterdayCairo}', 'founder_live_workday', 'tamanina_space', 'CORR-SHIFT-Y', 'PARTIAL',
      '{"workday_id":"WD-TEST-Y","commit_sha":"8a52e607492c24f543f27304a0090cc3093c5a8c","job":{"owner_role_id":"AGT-03","ordinal":17}}', datetime('now'), datetime('now'));
  `);
  for (let i = 1; i <= 7; i += 1) {
    db.raw.exec(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES ('TSK-P-${i}', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'PENDING', 0, 0, 2, 'CORR-SHIFT-Y', '{"owner_role_id":"AGT-13","ordinal":${i},"task_ar":"مهمة ${i}"}', '', datetime('now'), datetime('now'));`);
  }
  for (let i = 1; i <= 3; i += 1) {
    db.raw.exec(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES ('TSK-U-${i}', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, 'CORR-SHIFT-Y', '{"owner_role_id":"AGT-04","ordinal":${10 + i},"task_ar":"مهمة غامضة ${i}"}', 'DUAL_PROVIDERS_UNAVAILABLE', datetime('now'), datetime('now'));`);
  }

  const shift = await readTelegramShift(env, 'tamanina_space', todayCairo);
  assert.ok(shift, 'live_shift must fall back to yesterday when today has not started');
  assert.equal(shift.workday_id, 'WD-TEST-Y');
  assert.equal(shift.counts_by_status.PENDING, 7);
  assert.equal(shift.counts_by_status.OUTCOME_UNVERIFIED, 3);
  assert.equal(shift.assignments.length, 10, 'Must expose all 7 PENDING + 3 OUTCOME_UNVERIFIED tasks');

  const listed = await EXECUTIVE_TOOL_REGISTRY.list_executive_tasks.execute({ db, env, channelId: 'tamanina_space' }, {});
  assert.equal(listed.ok, true);
  assert.equal(listed.data.counts_by_status.PENDING, 7);
  assert.equal(listed.data.counts_by_status.OUTCOME_UNVERIFIED, 3);
  assert.equal(listed.data.tasks.filter((t) => t.status === 'OUTCOME_UNVERIFIED').length, 3);

  const t1 = await EXECUTIVE_TOOL_REGISTRY.create_durable_executive_task.execute(
    { db, env, channelId: 'tamanina_space', employeeId: 'AGT-10', correlationId: 'CORR-EXEC-1', founderAuthorized: true },
    { owner_employee_id: 'AGT-04', task_type: 'FOLLOW_UP', objective_ar: 'تحديث خطة المحتوى', idempotency_key: 'idem-exec-1' },
  );
  const t2 = await EXECUTIVE_TOOL_REGISTRY.create_durable_executive_task.execute(
    { db, env, channelId: 'tamanina_space', employeeId: 'AGT-10', correlationId: 'CORR-EXEC-2', founderAuthorized: true },
    { owner_employee_id: 'AGT-04', task_type: 'FOLLOW_UP', objective_ar: 'تحديث خطة المحتوى', idempotency_key: 'idem-exec-1' },
  );
  assert.equal(t1.ok, true);
  assert.equal(t2.ok, true);
  assert.equal(t2.deduplicated, true);
  assert.equal(t2.created_task_id, t1.created_task_id, 'Idempotency key must prevent duplicate task creation');

  const prompt = buildPrivateTelegramPrompt({
    channel: { name: 'مساحة طمأنينة', auto_pilot_enabled: 1 },
    channelId: 'tamanina_space',
    specialist: { id: 'AGT-10', name_ar: 'طارق', role_ar: 'مدير عام', style_ar: 'مباشر' },
    userText: 'ايه الوضع؟',
    context: { live_shift: shift },
    founderExecutiveAuthorized: true,
  });
  assert.match(prompt, /P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH=true/);
  assert.match(prompt, /ممنوع نهائياً طلب موافقة روتينية/);
  assert.match(prompt, /ممنوع تماماً الوعد بنشر يومي إجباري/);
});

test('Phase 3 OUTCOME_UNVERIFIED reconciliation & UTC-to-Cairo Cron Schedule Accuracy', async () => {
  const db = await createMemoryD1();
  const nowIso = new Date().toISOString();
  db.raw.exec(`
    INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at) VALUES
      ('REC-PROMOTE', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, 'CORR-REC', '{"owner_role_id":"AGT-04","artifact":{"text_ar":"محتوى مكتمل","receipt":{"response_id":"resp-ok-1","cost_usd":0}}}', 'WORKER_RUNNER_LOST', '${nowIso}', '${nowIso}'),
      ('REC-AMBIG', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, 'CORR-REC', '{"owner_role_id":"AGT-14"}', 'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED', '${nowIso}', '${nowIso}'),
      ('REC-ZERO', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, 'CORR-REC', '{"owner_role_id":"AGT-13"}', 'DUAL_PROVIDERS_UNAVAILABLE', '${nowIso}', '${nowIso}');
    INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, active_production_mode, fallback_reason, provenance_class, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-ZERO1', 'AGT-13', 'OMEGA-11', '[]', '{"provider":"none","provider_returned":false,"response_id":null}', '[]', '[]', '[]', '{}', '{}', 0, 0, '{"cost_usd":0}', 'NOT_EXECUTED', 'LIVE_ADAPTIVE', 'GEMINI_HTTP_429|SANDBASE_COOLDOWN', 'NOT_EXECUTED', 'tamanina_space', 'CORR-REC', '${nowIso}');
  `);
  const rec = await reconcileOutcomeUnverifiedTasks(db, { channelId: 'tamanina_space', correlationId: 'CORR-REC', allowIdempotentRequeue: true, nowIso });
  assert.equal(rec.promoted_completed, 1, 'Verified persisted $0.00 artifact must promote to COMPLETED');
  assert.equal(rec.requeued_zero_exec, 1, 'Confirmed zero-provider-call task must requeue idempotently');
  assert.equal(rec.fenced_ambiguous, 1, 'Ambiguous timeout must remain safely fenced without blind replay');

  // Verify UTC-to-Cairo (UTC+2 in Dec) accuracy across all 5 cron slots
  const dec = (h, m) => Date.UTC(2026, 11, 16, h, m, 0);
  const j1015 = resolveCronJob(OMEGA_AUDIT_CRON, dec(8, 15));
  const j1615 = resolveCronJob(OMEGA_AUDIT_CRON, dec(14, 15));
  const j1915 = resolveCronJob(OMEGA_AUDIT_CRON, dec(17, 15));
  const j2315 = resolveCronJob(OMEGA_AUDIT_CRON, dec(21, 15));
  const j2345 = resolveCronJob(OMEGA_AUDIT_CRON, dec(21, 45));
  assert.equal(j1015?.cairo_slot, '10:15');
  assert.equal(j1615?.cairo_slot, '16:15');
  assert.equal(j1615?.execution_opportunity_only, true);
  assert.equal(j1915?.cairo_slot, '19:15');
  assert.equal(j1915?.execution_opportunity_only, true);
  assert.equal(j2315?.cairo_slot, '23:15');
  assert.equal(j2345?.label, '23:45_CAIRO_OMEGA_AUDIT');
});
