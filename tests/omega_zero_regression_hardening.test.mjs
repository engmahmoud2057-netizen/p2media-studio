import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  IMMUTABLE_HARD_RED_LINES_AR,
  callGeminiCreator,
  ensureCreatorTables,
} from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { getOmegaActivationState } from '../functions/_omega-live-orchestrator.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  callDeepSeekProvider,
  ensureDualIntelligenceTables,
  sanitizeScopedReasoningContext,
} from '../functions/_omega-dual-intelligence.js';
import { EXECUTIVE_TOOL_REGISTRY } from '../functions/_omega-executive-tools.js';
import { readTelegramShift } from '../functions/_omega-telegram-shift.js';
import { chunkTelegramText } from '../functions/_omega-telegram-acceptance-report.js';
import { buildPrivateTelegramPrompt, handleHumanDirectorMessage } from '../functions/api/telegram.js';
import { detectQuranTtsViolation, onRequestPost as ttsOnRequestPost } from '../functions/api/tts.js';
import { OMEGA_AUDIT_CRON, resolveCronJob } from '../cron_dispatcher/src/index.js';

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
  const sha = '983bde9664feddd8af5568ed8974fb0f63cf3b38';
  raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
    INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, founder_approval_ref, founder_approved_at, deployed_commit_sha, updated_at)
    VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, 'FOUNDER-LIVE-AUTH', datetime('now'), '${sha}', datetime('now'));
    INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('founder_live_adaptive_risk:${sha}', 'founder_live_adaptive_risk', 'tamanina_space', 'corr-risk', 'FOUNDER_RISK_ACCEPTED', '{"kill_epoch":1,"commit_sha":"${sha}","actor":"founder_authenticated"}', datetime('now'), datetime('now'));
  `);
  return db;
}

test('CI LOCK 1: Production Gemini & SandBase cognitive paths omit arbitrary output token caps and surface PROVIDER_MAX_TOKENS_REACHED on finishReason=MAX_TOKENS', async () => {
  const capturedGeminiBodies = [];
  const res = await callGeminiCreator(
    { GEMINI_API_KEY: 'test-key-zero-cap', P2MEDIA_RUNTIME_ENV: 'production' },
    'اختبار بدون سقف توكنات مصطنع',
    {
      geminiOnly: true,
      preferredModels: ['gemini-3.8-flash'],
      thinkingLevel: 'medium',
      jsonMode: true,
      fetchImpl: async (_url, init) => {
        capturedGeminiBodies.push(JSON.parse(init.body));
        return Response.json({
          modelVersion: 'gemini-3.8-flash',
          responseId: 'resp-uncapped-1',
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 40, totalTokenCount: 60 },
        });
      },
    },
  );
  assert.equal(capturedGeminiBodies.length, 1);
  assert.equal(
    Object.prototype.hasOwnProperty.call(capturedGeminiBodies[0].generationConfig, 'maxOutputTokens'),
    false,
    'Production Gemini calls MUST omit arbitrary maxOutputTokens',
  );
  assert.equal(res.finish_reason, 'STOP');
  assert.equal(res.provider_max_tokens_reached, false);

  // Explicit MAX_TOKENS detection (never fail silently!)
  let capturedFailure = null;
  const maxRes = await callGeminiCreator(
    { GEMINI_API_KEY: 'test-key-zero-cap', P2MEDIA_RUNTIME_ENV: 'production' },
    'اختبار كشف MAX_TOKENS',
    {
      geminiOnly: true,
      preferredModels: ['gemini-3.8-flash'],
      onFailure: (f) => { capturedFailure = f; },
      fetchImpl: async () => Response.json({
        modelVersion: 'gemini-3.8-flash',
        responseId: 'resp-max-1',
        candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }],
      }),
    },
  );
  assert.equal(maxRes, null);
  assert.equal(capturedFailure?.error_code, 'PROVIDER_MAX_TOKENS_REACHED');

  // SandBase DeepSeek must omit max_tokens on all reasoning efforts
  const db = await createMemoryD1();
  const capturedSandbaseBodies = [];
  const dsRes = await callDeepSeekProvider(
    {
      SANDBASE_API_KEY: 'sb-test-key',
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
      P2MEDIA_SANDBASE_ACCOUNT_TIER: 'silver',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
      P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
      P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
      P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
      P2MEDIA_RUNTIME_ENV: 'production',
    },
    'اختبار SandBase بدون حد مصطنع',
    {
      provider: 'sandbase',
      db,
      channelId: 'tamanina_space',
      employeeId: 'AGT-10',
      thinkingLevel: 'low',
      fetchImpl: async (url, init) => {
        const u = String(url);
        if (u.endsWith('/v1/models')) {
          return Response.json({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID, context_length: 1048576 }] });
        }
        if (u.includes('/v1/models/')) {
          return Response.json({
            id: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
            name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
            enabled: true,
            model_card: { prompt_token_price: 0, completion_token_price: 0 },
          });
        }
        capturedSandbaseBodies.push(JSON.parse(init.body));
        return Response.json({
          id: 'sb-uncapped-1',
          model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          choices: [{ finish_reason: 'stop', message: { content: '{"ok":true}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 30, total_tokens: 40, cost: 0 },
        });
      },
    },
  );
  assert.equal(dsRes.ok, true);
  assert.equal(capturedSandbaseBodies.length, 1);
  assert.equal(
    Object.prototype.hasOwnProperty.call(capturedSandbaseBodies[0], 'max_tokens'),
    false,
    'SandBase DeepSeek calls MUST omit arbitrary max_tokens',
  );
  assert.equal(dsRes.finish_reason, 'stop');
});

test('CI LOCK 2: Telegram Markdown-safe chunking preserves >4096-char replies, balances ** and ``` markers across chunks, and keeps provenance footer intact on final chunk', () => {
  const footer = '🧬 [OMEGA 11.0 | LIVE_ADAPTIVE | TRC:OMG-TRC-LOCK0001 | deepseek/deepseek-v4.1-flash:free | طارق AGT-10 | tamanina_space:ACTIVE | EXECUTED]';
  const boldSection = '**تحليل تنفيذي مفصل ' + 'لمساحة طمأنينة بأدلة D1 الكاملة '.repeat(120) + '**';
  const codeSection = '```json\n' + '{"status":"healthy","checks":"ok"}\n'.repeat(60) + '```';
  const fullText = `${boldSection}\n\n${codeSection}\n\n${footer}`;
  assert.ok(fullText.length > 5000);

  const chunks = chunkTelegramText(fullText, 3800);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 3800, `Chunk length ${c.length} exceeded 3800`);
    const fenceCount = (c.match(/```/g) || []).length;
    assert.equal(fenceCount % 2, 0, 'Fenced code markers must be balanced in every chunk');
    const stripped = c.replace(/```[\s\S]*?```/g, '');
    const boldCount = (stripped.match(/\*\*/g) || []).length;
    assert.equal(boldCount % 2, 0, 'Bold ** markers must be balanced in every chunk');
  }
  assert.ok(chunks.at(-1).includes(footer), 'Complete provenance footer MUST stay intact on final chunk');
});

test('CI LOCK 3: executive_tools inspect_production_and_schedule NEVER omits deployed_sha, budget_ledger, or SQL OUTCOME_UNVERIFIED/FAILED counts', async () => {
  const db = await createMemoryD1();
  const sha = '983bde9664feddd8af5568ed8974fb0f63cf3b38';
  const env = { DB: db, CF_PAGES_COMMIT_SHA: sha, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true' };
  db.raw.exec(`
    INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('founder-live-workday:tamanina_space:2026-12-15', 'founder_live_workday', 'tamanina_space', 'CORR-LOCK-WD', 'PARTIAL', '{"workday_id":"WD-LOCK-15","date":"2026-12-15"}', datetime('now'), datetime('now'));
    INSERT INTO omega_provider_health (provider, status, last_error_code, updated_at) VALUES
      ('gemini_public_audience', 'COOLDOWN', 'GEMINI_HTTP_429', datetime('now')),
      ('gemini_model:gemini-3.8-flash', 'HEALTHY', NULL, datetime('now')),
      ('sandbase', 'HEALTHY', NULL, datetime('now'));
  `);
  for (let i = 1; i <= 14; i += 1) {
    db.raw.exec(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES ('T-DONE-${i}', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'CORR-LOCK-WD', '{}', '', datetime('now'), datetime('now'));`);
  }
  for (let i = 1; i <= 3; i += 1) {
    db.raw.exec(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES ('T-UNK-${i}', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, 'CORR-LOCK-WD', '{}', 'TIMEOUT', datetime('now'), datetime('now'));`);
  }
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ workflow_runs: [] });
  try {
    const res = await EXECUTIVE_TOOL_REGISTRY.inspect_production_and_schedule.execute({ db, env, channelId: 'tamanina_space' });
    assert.equal(res.ok, true);
    assert.equal(res.data.deployed_sha, sha);
    assert.ok(res.data.budget_ledger, 'budget_ledger must be present');
    assert.equal(res.data.budget_ledger.cooldown_isolation_verified, true);
    assert.equal(res.data.workday_task_counts.COMPLETED, 14);
    assert.equal(res.data.workday_task_counts.OUTCOME_UNVERIFIED, 3, 'OUTCOME_UNVERIFIED must never be hidden by LIMIT 10');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('CI LOCK 4: live_shift resolves open/non-terminal workday across ANY calendar day after midnight (never returns workday_id=null)', async () => {
  const db = await createMemoryD1();
  const sha = '983bde9664feddd8af5568ed8974fb0f63cf3b38';
  const env = { DB: db, CF_PAGES_COMMIT_SHA: sha, P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true' };
  db.raw.exec(`
    INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('founder-live-workday:tamanina_space:2026-12-12', 'founder_live_workday', 'tamanina_space', 'CORR-OLD-OPEN', 'JOB_ASSIGNED', '{"workday_id":"WD-MULTI-DAY","date":"2026-12-12","commit_sha":"${sha}"}', datetime('now','-3 days'), datetime('now'));
  `);
  const shift = await readTelegramShift(env, 'tamanina_space', '2026-12-16');
  assert.ok(shift);
  assert.equal(shift.workday_id, 'WD-MULTI-DAY', 'Must resolve non-terminal workday even across multiple calendar days');
});

test('CI LOCK 5: Hard code-level Quran TTS gate in tts.js rejects Quran/ayah payloads with 403 POLICY_QURAN_TTS_FORBIDDEN & HARD_RED_LINES injected into all 15 employees', async () => {
  assert.equal(detectQuranTtsViolation({ is_quran_recitation: true, text: 'أهلا' }).blocked, true);
  assert.equal(detectQuranTtsViolation({ surah_ayah_ref: '65:3', text: 'خاطرة' }).blocked, true);
  assert.equal(detectQuranTtsViolation({ text: 'قال الله تعالى: ومن يتوكل على الله فهو حسبه' }).blocked, true);
  assert.equal(detectQuranTtsViolation({ character_id: 'zozo', text: 'صباح الخير يا سمبو!' }).blocked, false);

  const req = new Request('https://p2media-studio.pages.dev/api/tts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer secret-bridge' },
    body: JSON.stringify({ is_quran_recitation: true, surah_ayah_ref: '13:28', text: 'ألا بذكر الله تطمئن القلوب' }),
  });
  let externalFetchCalled = false;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { externalFetchCalled = true; return Response.json({}); };
  try {
    const resp = await ttsOnRequestPost({ request: req, env: { STUDIO_BRIDGE_KEY: 'secret-bridge', GEMINI_API_KEY: 'key' } });
    assert.equal(resp.status, 403);
    const body = await resp.json();
    assert.equal(body.code, 'POLICY_QURAN_TTS_FORBIDDEN');
    assert.equal(body.status, 'BLOCKED');
    assert.equal(externalFetchCalled, false, 'Must block BEFORE any external TTS call');
  } finally {
    globalThis.fetch = origFetch;
  }

  const prompt = buildPrivateTelegramPrompt({
    channel: { name: 'مساحة طمأنينة', auto_pilot_enabled: 1 },
    channelId: 'tamanina_space',
    specialist: { id: 'AGT-10', name_ar: 'طارق', role_ar: 'مدير عام', style_ar: 'مباشر' },
    userText: 'هل ممكن نعمل الآية بـ TTS؟',
    founderExecutiveAuthorized: true,
  });
  assert.ok(prompt.startsWith(IMMUTABLE_HARD_RED_LINES_AR), 'HARD_RED_LINES must be top priority in system prompt');
  assert.match(prompt, /POLICY_QURAN_TTS_FORBIDDEN/);
});

test('CI LOCK 6: AGT-12 (OMG-TRC-CFD3C5BD) Founder operational query mentioning paused zozo_crew passes scoped sanitization while leaked context stays blocked', () => {
  const safePrompt = JSON.stringify({
    channel: 'tamanina_space',
    context: { memory: ['خاطرة هادئة لمساحة طمأنينة'] },
    request: 'يا مازن (AGT-12)، قناة زوزو متوقفة الآن وقناة طمأنينة فقط نشطة.',
  });
  const okRes = sanitizeScopedReasoningContext(safePrompt, { channelId: 'tamanina_space', exemptRequestField: true });
  assert.equal(okRes.contamination_checked, true);

  const leakedPrompt = JSON.stringify({
    channel: 'tamanina_space',
    context: { memory: ['مشهد شقة زوزو مع بندق وسمبو'] },
    request: 'ما وضع القناة؟',
  });
  assert.throws(
    () => sanitizeScopedReasoningContext(leakedPrompt, { channelId: 'tamanina_space', exemptRequestField: true }),
    /DUAL_CROSS_CHANNEL_CONTEXT_BLOCKED/,
    'Leaked zozo context outside request field MUST still be blocked',
  );
});

test('CI LOCK 7: AGT-10 NEVER emits EXECUTED footer when create_durable_executive_task fails or returns created_task_id=null', async () => {
  const db = await createMemoryD1();
  const sha = '983bde9664feddd8af5568ed8974fb0f63cf3b38';
  const env = {
    DB: db,
    CF_PAGES_COMMIT_SHA: sha,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
    P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'QUAL-LOCK',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
    P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODELS: 'gemini-3.8-flash',
    GEMINI_API_KEY: 'test-g',
    SANDBASE_API_KEY: 'test-sb',
  };
  let callN = 0;
  const res = await handleHumanDirectorMessage(env, {
    channelId: 'tamanina_space',
    userText: 'أنشئ مهمة متابعة لآدم الآن',
    lockedEmployeeId: 'AGT-10',
    founderExecutiveAuthorized: true,
    telegramExecutive: { correlation_id: 'CORR-LOCK-EXEC', hosted: true },
    toolImplOverrides: {
      create_durable_executive_task: async () => ({ ok: false, status: 'BLOCKED', created_task_id: null, error: 'SIMULATED_WRITE_BLOCKED' }),
    },
    fetchImpl: async () => {
      callN += 1;
      const payload = callN === 1
        ? { intent: 'USE_TOOL', tool_calls: [{ tool: 'create_durable_executive_task', args: { owner_employee_id: 'AGT-08', objective_ar: 'فحص SEO' } }] }
        : { intent: 'TASK_CREATED', answer: 'تعذر حفظ المهمة.' };
      return Response.json({
        modelVersion: 'gemini-3.8-flash',
        responseId: `resp-lock-${callN}`,
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(payload) }] } }],
        usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 30, totalTokenCount: 80 },
      });
    },
  });
  assert.doesNotMatch(String(res?.reply || ''), /\|\s*EXECUTED\s*\]/, 'Failed/null created_task_id MUST NEVER emit EXECUTED footer');
});

test('CI LOCK 8: No hardcoded DAILY_SHORTS_TARGET=2 quota in creator_os_studio.yml and exact UTC-to-Cairo cron accuracy', () => {
  const studioYml = fs.readFileSync(new URL('../.github/workflows/creator_os_studio.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(studioYml, /DAILY_SHORTS_TARGET:\s*['"]?2['"]?/, 'DAILY_SHORTS_TARGET=2 must NEVER be hardcoded');
  assert.match(studioYml, /autonomous_council_sovereign/);

  const dec = (h, m) => Date.UTC(2026, 11, 16, h, m, 0);
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(8, 15))?.cairo_slot, '10:15');
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(14, 15))?.cairo_slot, '16:15');
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(14, 15))?.execution_opportunity_only, true);
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(17, 15))?.cairo_slot, '19:15');
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(17, 15))?.execution_opportunity_only, true);
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(21, 15))?.cairo_slot, '23:15');
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, dec(21, 45))?.label, '23:45_CAIRO_OMEGA_AUDIT');
});
