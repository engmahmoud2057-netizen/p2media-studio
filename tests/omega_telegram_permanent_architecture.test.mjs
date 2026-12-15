import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  isDirectOperationalShiftQuestion,
  buildDeterministicLiveShiftReportAr,
  onRequestPost as telegramPost,
} from '../functions/api/telegram.js';
import { runPrivateTelegramGemini, ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => ({
        async first() { return raw.prepare(sql).get(...args) ?? null; },
        async all() { return { results: raw.prepare(sql).all(...args) }; },
        async run() {
          const info = raw.prepare(sql).run(...args);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      });
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function seedProductionBase(db, { commitSha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } = {}) {
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  db.raw.exec(`
    CREATE TABLE IF NOT EXISTS omega_telegram_conversations (
      id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, channel_id TEXT NOT NULL, employee_id TEXT NOT NULL,
      sender_role TEXT NOT NULL, intent_type TEXT NOT NULL DEFAULT 'direct', message_text TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]', task_id TEXT, interrupted_resume_token TEXT,
      correlation_id TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS omega_telegram_updates (
      update_id INTEGER PRIMARY KEY, chat_id TEXT NOT NULL, message_ts INTEGER NOT NULL,
      status TEXT NOT NULL, correlation_id TEXT, created_at TEXT NOT NULL
    );
  `);
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1, subscribers = 1200, views_28d = 45000, updated_at = datetime('now')
    WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, updated_at = datetime('now')
    WHERE id = 'global';
    INSERT OR REPLACE INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
    VALUES ('OMG-AUD-GRANT01', 'founder', 'FOUNDER_LIVE_RISK_DECISION', 'tamanina_space', 'CORR-GRANT', 'APPLIED',
      '{"commit_sha":"${commitSha}","standing_authorization":true,"operating_mode":"LIVE_ADAPTIVE","revoked":false}',
      datetime('now'));
    INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, model_used, live_stats_json, outliers_json, decision_json, created_at)
    VALUES ('CMTG-PUB:tamanina_space:2026-12-15', 'tamanina_space', date('now'), 'morning_council', 'gemini-3-flash-preview', '{}', '[]',
      '{"production_plan_approved":true,"studio_state":"STANDING_AUTHORIZED_READY","today_primary_slot":{"topic_ar":"السكينة عند الشدة"}}',
      datetime('now'));
    INSERT OR REPLACE INTO omega_tasks (id, channel_id, task_type, status, correlation_id, checkpoint_json, created_at, updated_at)
    VALUES
      ('OMG-TSK-DONE01', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 'WD-TEST-1', '{"owner_role_id":"AGT-03","task_ar":"كتابة سكريبت السكينة"}', datetime('now'), datetime('now')),
      ('OMG-TSK-PEND01', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'PENDING', 'WD-TEST-1', '{"owner_role_id":"AGT-04","task_ar":"مونتاج الصوت واللقطات"}', datetime('now'), datetime('now'));
  `);
}

test('isDirectOperationalShiftQuestion accurately separates read-only shift asks from creative/write asks', () => {
  // Exact unanswered Founder message from update_id: 791123832
  assert.equal(
    isDirectOperationalShiftQuestion('يا طارق، عايز تحديث مباشر عن حالة المؤسسة دلوقتي. إيه المهام اللي اكتملت من آخر مرة اتكلمنا فيها؟ وإيه اللي لسه معلق وليه؟ وهل عندكم أي عقبات؟'),
    true
  );
  assert.equal(isDirectOperationalShiftQuestion('إيه حالة الوردية النهارده والمجلس والتفويض القائم؟'), true);
  assert.equal(isDirectOperationalShiftQuestion('ملخص حالة الموظفين والمهام اللي اتنفذت واللي لسه شغالة دلوقتي'), true);
  assert.equal(isDirectOperationalShiftQuestion('ملخص حالة الموظفين والمهام المعلقة دلوقتي'), true);

  // Must NOT intercept creative, script-writing, or write-mutation prompts
  assert.equal(isDirectOperationalShiftQuestion('اقترح زاوية افتتاحية قوية لشورت جديد عن السكينة'), false);
  assert.equal(isDirectOperationalShiftQuestion('اكتب سكريبت كامل عن الصبر في 5 مشاهد'), false);
  assert.equal(isDirectOperationalShiftQuestion('أنشئ مهمة جديدة لعمر لمراجعة الصوت'), false);
  assert.equal(isDirectOperationalShiftQuestion('شغّل الإنتاج دلوقتي وارفع الحلقة'), false);
});

test('buildDeterministicLiveShiftReportAr returns honest D1 operational truth with 0 LLM calls and $0.00', async () => {
  const db = createSqliteD1();
  const sha = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  await seedProductionBase(db, { commitSha: sha });

  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
  };

  const report = await buildDeterministicLiveShiftReportAr(db, env, {
    channelId: 'tamanina_space',
    specialist: { id: 'AGT-10', name_ar: 'طارق', role_ar: 'المدير التنفيذي للعمليات' },
    cairo: { date: new Date().toISOString().slice(0, 10), iso: new Date().toISOString() },
  });

  assert.equal(report.ok, true);
  assert.match(report.reply_ar, /بيانات حية حتمية من D1/);
  assert.match(report.reply_ar, /0 استدعاء نموذج/);
  assert.match(report.reply_ar, /\$0\.00/);
  assert.match(report.reply_ar, /التفويض/);
  assert.match(report.reply_ar, /مكتمل|معلّق/);
});

test('Founder quality floor: Gemini 429 fails over ONLY to SandBase DeepSeek ($0.00) and NEVER downgrades to GPT-OSS/Workers AI', async () => {
  const db = createSqliteD1();
  const sha = 'cccccccccccccccccccccccccccccccccccccccc';
  await seedProductionBase(db, { commitSha: sha });
  db.raw.exec(`
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-proof-floor', 'studio_atomic_claim', 'tamanina_space', 'corr-proof-floor', 'COMPLETED', '{"final_qa_model":"gemini-3-flash-preview"}', datetime('now'), datetime('now'));
  `);

  let workersAiCalled = 0;
  let sandbaseCalled = 0;
  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-2026-TEST',
    AI: {
      async run() {
        workersAiCalled += 1;
        throw new Error('Workers AI / GPT-OSS must NEVER be called in Production Telegram');
      },
    },
  };

  const fakeFetch = async (url) => {
    const s = String(url);
    if (s.includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Resource exhausted' } }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '30' },
      });
    }
    if (s.includes('sandbase.ai/v1/models/')) {
      return new Response(JSON.stringify({
        id: 'deepseek/deepseek-v4.1-flash:free',
        name: 'deepseek/deepseek-v4.1-flash:free',
        enabled: true,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('sandbase.ai/v1/models')) {
      return new Response(JSON.stringify({
        data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 1048576 }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('sandbase.ai/v1/chat/completions')) {
      sandbaseCalled += 1;
      return new Response(JSON.stringify({
        id: 'sb-floor-receipt-001',
        model: 'deepseek/deepseek-v4.1-flash:free',
        choices: [{ message: { content: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'توصية طارق عبر DeepSeek: نركز على جودة الهوك الافتتاحي مع الحفاظ على السكينة.' }) } }],
        usage: { prompt_tokens: 180, completion_tokens: 45, total_tokens: 225, cost: 0 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected fetch URL: ' + s);
  };

  const res = await runPrivateTelegramGemini(env, 'اقترح زاوية افتتاحية هادئة لطمأنينة في سطرين.', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-FLOOR-DS-1',
    model: 'gemini-3-flash-preview',
    thinking: 'low',
    qualification: 'QUAL-2026-TEST',
    hosted: false,
    fetchImpl: fakeFetch,
  });

  assert.equal(workersAiCalled, 0, 'Must NEVER downgrade to GPT-OSS / Workers AI');
  assert.equal(sandbaseCalled, 1);
  assert.equal(res.executionKind, 'QUALIFIED_FALLBACK');
  assert.equal(res.metadata.provider, 'sandbase_deepseek_free');
  assert.equal(res.metadata.model, 'deepseek/deepseek-v4.1-flash:free');
  assert.equal(res.metadata.failover_triggered, true);
  assert.equal(res.metadata.usage.cost_usd, 0);
});

test('Founder quality floor: double-fault (Gemini 429 + SandBase 503) fails closed for retry instead of downgrading below DeepSeek', async () => {
  const db = createSqliteD1();
  const sha = 'dddddddddddddddddddddddddddddddddddddddd';
  await seedProductionBase(db, { commitSha: sha });
  db.raw.exec(`
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-proof-df', 'studio_atomic_claim', 'tamanina_space', 'corr-proof-df', 'COMPLETED', '{"final_qa_model":"gemini-3-flash-preview"}', datetime('now'), datetime('now'));
  `);

  let sandbaseTried = 0;
  let workersAiTried = 0;
  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-2026-TEST',
    AI: {
      async run() {
        workersAiTried += 1;
        return {};
      },
    },
  };

  const fakeFetch = async (url) => {
    const s = String(url);
    if (s.includes('generativelanguage.googleapis.com')) {
      return new Response(JSON.stringify({ error: { code: 429, message: 'Quota' } }), { status: 429, headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('sandbase.ai/v1/models/')) {
      return new Response(JSON.stringify({
        id: 'deepseek/deepseek-v4.1-flash:free',
        name: 'deepseek/deepseek-v4.1-flash:free',
        enabled: true,
        model_card: { prompt_token_price: '0', completion_token_price: '0' },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('sandbase.ai/v1/models')) {
      return new Response(JSON.stringify({
        data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 1048576 }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('sandbase.ai')) {
      sandbaseTried += 1;
      return new Response(JSON.stringify({ error: { code: 503, message: 'Overloaded' } }), { status: 503, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('Unexpected fetch URL: ' + s);
  };

  const res = await runPrivateTelegramGemini(env, 'كيف نضمن استمرارية التشغيل السحابي؟', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-12',
    correlationId: 'CORR-FLOOR-DF-2',
    model: 'gemini-3-flash-preview',
    thinking: 'low',
    qualification: 'QUAL-2026-TEST',
    hosted: true,
    fetchImpl: fakeFetch,
  });

  assert.ok(sandbaseTried >= 1, 'Must attempt SandBase DeepSeek before failing closed');
  assert.equal(workersAiTried, 0, 'Must NEVER downgrade to GPT-OSS / Workers AI when both Gemini and DeepSeek fail');
  assert.equal(res.executionKind, 'BLOCKED');
});

test('resume_stalled_private_reply automatically recovers prior-SHA TG_FAILURE_NOTICE_SENT (OMG-CHK-F61CD6E0 class) without hardcoded IDs', async () => {
  const db = createSqliteD1();
  const oldSha = '3aaf6671b06b90059f40544370c9dfb15e2ac608';
  const newSha = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  await seedProductionBase(db, { commitSha: newSha });

  // Seed exact state of update_id: 791123832 / OMG-CHK-F61CD6E0 after 4 failed attempts on oldSha
  db.raw.exec(`
    INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
    VALUES
      ('OMG-TGC-IN1', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming',
       'يا طارق، عايز تحديث مباشر عن حالة المؤسسة دلوقتي وإيه المهام اللي اكتملت وإيه المعلق وليه؟',
       'OMG-TG-EX-TEST791123832', datetime('now', '-10 minutes')),
      ('OMG-TGC-OUT1', '6065493331', 'tamanina_space', 'AGT-10', 'employee', 'QUESTION',
       'حاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد.',
       'OMG-TG-EX-TEST791123832', datetime('now', '-5 minutes'));
    INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, last_error, resumed_trace_id, created_at, updated_at)
    VALUES (
      'OMG-CHK-F61CD6E0',
      'private:OMG-TG-EX-TEST791123832',
      'tamanina_space',
      'AGT-10',
      'private_telegram',
      'TG_FAILURE_NOTICE_SENT',
      'deadbeef',
      '{"schema_version":1,"corr":"OMG-TG-EX-TEST791123832","channelId":"tamanina_space","employee":"AGT-10","sha":"${oldSha}","expires":${Date.now() + 600000},"founderExecutiveAuthorized":true}',
      'OMG-TG-EX-TEST791123832',
      4,
      'MODEL_UNVERIFIED',
      'OMG-TRC-1D655D0B',
      datetime('now', '-10 minutes'),
      datetime('now', '-5 minutes')
    );
  `);

  const sentTelegram = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('api.telegram.org/bot')) {
      sentTelegram.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ ok: true, result: { message_id: 9991, chat: { id: 6065493331, type: 'private' } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return origFetch(url, opts);
  };

  try {
    const env = {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: newSha,
      STUDIO_BRIDGE_KEY: 'test-bridge-secret',
      CREATOR_TELEGRAM_BOT_TOKEN: '123456:TESTTOKEN',
      CREATOR_TELEGRAM_CHAT_ID: '6065493331',
      TELEGRAM_FOUNDER_CHAT_ID: '6065493331',
    };
    const req = new Request('https://p2media-studio.pages.dev/api/telegram', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer test-bridge-secret',
      },
      body: JSON.stringify({
        action: 'resume_stalled_private_reply',
        commit_sha: newSha,
      }),
    });

    const resp = await telegramPost({ request: req, env });
    const data = await resp.json();

    assert.equal(resp.status, 200);
    assert.equal(data.status, 'SENT_VERIFIED');
    assert.equal(data.deterministic_verified, true);
    assert.equal(sentTelegram.length, 1);
    assert.match(sentTelegram[0].text, /بيانات حية حتمية من D1/);
    assert.match(sentTelegram[0].text, /طارق/);

    const chkAfter = await db.prepare('SELECT status, last_error FROM omega_reasoning_checkpoints WHERE id = ?').bind('OMG-CHK-F61CD6E0').first();
    assert.equal(chkAfter.status, 'SENT_VERIFIED');
    assert.equal(chkAfter.last_error, null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Permanent no-short-timeout policy: 20-min cloud ceiling and zero duplicate consumption on uncertain transport failure', async () => {
  const { INFERENCE_WINDOW_MS, inferenceDeadline, remainingInferenceMs } = await import('../functions/_omega-inference-window.js');
  assert.equal(INFERENCE_WINDOW_MS, 20 * 60 * 1000);
  const d = inferenceDeadline();
  const rem = remainingInferenceMs(d);
  assert.ok(rem > 19 * 60 * 1000 && rem <= 20 * 60 * 1000, `Expected ~20min window, got ${rem}ms`);

  const db = createSqliteD1();
  const sha = 'ffffffffffffffffffffffffffffffffffffffff';
  await seedProductionBase(db, { commitSha: sha });
  db.raw.exec(`
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('studio-proof-no-dup', 'studio_atomic_claim', 'tamanina_space', 'corr-proof-nodup', 'COMPLETED', '{"final_qa_model":"gemini-3-flash-preview"}', datetime('now'), datetime('now'));
  `);

  let geminiCalled = 0;
  let deepseekCalls = 0;
  let workersAiCalls = 0;
  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    GEMINI_API_KEY: 'test-gem-key',
    SANDBASE_API_KEY: 'test-sb-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_PROVIDER_METERED: 'free-studio-only',
    P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3-flash-preview',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'low',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-2026-TEST',
    AI: { async run() { workersAiCalls += 1; return {}; } },
  };
  const uncertainDropFetch = async (url) => {
    const s = String(url);
    if (s.includes('generativelanguage.googleapis.com')) {
      geminiCalled += 1;
      throw new DOMException('socket hang up / connection dropped', 'AbortError');
    }
    if (s.includes('sandbase.ai')) deepseekCalls += 1;
    throw new Error('Must not call fallback after uncertain transport drop: ' + s);
  };
  const res = await runPrivateTelegramGemini(env, 'سؤال معرفي عام', {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'CORR-NO-DUP-DROP',
    model: 'gemini-3-flash-preview',
    thinking: 'low',
    qualification: 'QUAL-2026-TEST',
    hosted: true,
    fetchImpl: uncertainDropFetch,
  });
  assert.equal(geminiCalled, 1, 'Primary Gemini attempt must have been sent');
  assert.equal(res.executionKind, 'BLOCKED');
  assert.match(String(res.reason || ''), /_UNKNOWN$/);
  assert.equal(deepseekCalls, 0, 'Must never double-spend onto DeepSeek after uncertain Gemini transport drop');
  assert.equal(workersAiCalls, 0, 'Must never double-spend onto Workers AI after uncertain Gemini transport drop');
});

test('Bounded UNKNOWN & orphan reconciliation clears stale TG_RUNNING and RESERVED (>25m) conservatively without quota leak', async () => {
  const db = createSqliteD1();
  const sha = '1111111111111111111111111111111111111111';
  await seedProductionBase(db, { commitSha: sha });

  // Seed 1 stale TG_RUNNING (>30m old, no employee reply) + 1 stale orphan RESERVED (>30m old)
  db.raw.exec(`
    INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, last_error, created_at, updated_at)
    VALUES ('OMG-CHK-STALE99', 'private:CORR-STALE99', 'tamanina_space', 'AGT-10', 'private_telegram', 'TG_RUNNING', 'abcd',
      '{"schema_version":1,"corr":"CORR-STALE99","channelId":"tamanina_space","employee":"AGT-10","expires":${Date.now() - 1800000}}',
      'CORR-STALE99', 2, 'GEMINI_TIMEOUT_UNKNOWN', datetime('now','-40 minutes'), datetime('now','-35 minutes'));
    INSERT INTO omega_telegram_conversations (id,chat_id,channel_id,employee_id,sender_role,intent_type,message_text,correlation_id,created_at)
    VALUES ('DRAFT99','6065493331','tamanina_space','AGT-10','employee','reply','unsent','CORR-STALE99',datetime('now'));
    INSERT INTO omega_resource_reservations (id,idempotency_key,day_key,channel_id,call_category,units_reserved,units_actual,gpu_seconds_reserved,estimated_cost_usd,status,correlation_id,created_at,updated_at)
    VALUES ('WORKDAY99','shared-sandbase:fixture',date('now'),'tamanina_space','operations',1,NULL,0,0,'RESERVED','workday',datetime('now','-30 minutes'),datetime('now','-30 minutes'));
    INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, gpu_seconds_reserved, estimated_cost_usd, status, correlation_id, created_at, updated_at)
    VALUES ('OMG-RES-ORPHAN1', 'telegram-studio:CORR-STALE99', date('now'), 'tamanina_space', 'operations:primary_llm:provider:studio-free:gemini-3-flash-preview', 1, NULL, 0, 0, 'RESERVED', 'CORR-STALE99', datetime('now','-40 minutes'), datetime('now','-40 minutes'));
  `);

  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    STUDIO_BRIDGE_KEY: 'bridge-secret-1',
    CREATOR_TELEGRAM_CHAT_ID: '6065493331',
  };
  const req = new Request('https://p2media-studio.pages.dev/api/telegram', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer bridge-secret-1' },
    body: JSON.stringify({ action: 'resume_stalled_private_reply', commit_sha: sha }),
  });
  const resp = await telegramPost({ request: req, env });
  const body = await resp.json();

  assert.equal(resp.status, 200);
  assert.equal(body.status, 'IDLE');
  assert.equal(body.reconciled_unknown_checkpoints, 1);
  assert.equal(body.reconciled_orphan_reservations, 1);
  assert.equal(body.reconciled_late_delivered,0);
  assert.equal(db.raw.prepare("SELECT status FROM omega_resource_reservations WHERE id='WORKDAY99'").get().status,'RESERVED');

  const chk = await db.prepare('SELECT status, last_error FROM omega_reasoning_checkpoints WHERE id = ?').bind('OMG-CHK-STALE99').first();
  assert.equal(chk.status, 'TG_OUTCOME_UNKNOWN');
  assert.equal(chk.last_error, 'RUNNER_EXPIRED_UNKNOWN');

  const resRow = await db.prepare('SELECT status, units_reserved, units_actual FROM omega_resource_reservations WHERE id = ?').bind('OMG-RES-ORPHAN1').first();
  assert.equal(resRow.status, 'RECONCILED');
  assert.equal(resRow.units_actual, 1, 'Uncertain expired reservation must stay conservatively counted against daily cap');
});
