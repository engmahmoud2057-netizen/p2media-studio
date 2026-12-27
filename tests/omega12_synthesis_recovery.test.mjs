import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateGroundedExecutiveReply,
  recoverBlockedExecutiveSynthesis,
  buildVerifiedPartialDeliveryReply,
} from '../functions/_omega-synthesis-recovery.js';
import { validateAndRecoverInstitutionalSynthesis } from '../functions/_omega-autonomous-institution.js';

const ALL_EMPLOYEES = [
  'AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08',
  'AGT-09', 'AGT-10', 'AGT-11', 'AGT-12', 'AGT-13', 'AGT-14', 'AGT-15', 'AGT-16',
];

test('OMG-TRC-C44F687C regression: full hyphenated OMG-TSK-DEL--* IDs verify cleanly while fabricated IDs stay strictly blocked', () => {
  const executedTools = [
    { tool: 'inspect_governance_budget_and_team', ok: true, summary_ar: 'ميزانية $0.00 وفريق 16 موظفاً' },
    { tool: 'inspect_forge_status', ok: true, summary_ar: 'FORGE جاهز بأداة إنتاجية واحدة' },
    { tool: 'delegate_specialist_subtask', ok: true, created_task_id: 'OMG-TSK-DEL--FFFA761', summary_ar: 'استشارة يارا AGT-05' },
    { tool: 'delegate_specialist_subtask', ok: true, created_task_id: 'OMG-TSK-DEL--524C918', summary_ar: 'استشارة AGT-09' },
  ];

  // Genuine reply citing exact delegated hyphenated task IDs MUST pass
  const valid = validateGroundedExecutiveReply({
    body: 'تمت دراسة جدوى محرك التصميم عبر المهمتين OMG-TSK-DEL--FFFA761 وOMG-TSK-DEL--524C918 بدون بدء التنفيذ.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools,
    createdTaskIds: ['OMG-TSK-DEL--FFFA761', 'OMG-TSK-DEL--524C918'],
  });
  assert.equal(valid.ok, true);

  // Fabricated task ID MUST still be strictly caught by anti-hallucination guard
  const fabricated = validateGroundedExecutiveReply({
    body: 'فتحت مهمة إضافية برقم OMG-TSK-DEL--FAKE999 لتطوير المحرك.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools,
    createdTaskIds: ['OMG-TSK-DEL--FFFA761', 'OMG-TSK-DEL--524C918'],
  });
  assert.equal(fabricated.ok, false);
  assert.equal(fabricated.failure_code, 'UNVERIFIED_TASK_ID_MENTION');
  assert.deepEqual(fabricated.unsupported_claims[0].offending_tokens, ['OMG-TSK-DEL--FAKE999']);
});

test('Case 1 (Missing Evidence): retrieves missing read-only evidence automatically, revalidates or regenerates cleanly', async () => {
  const retrievedCalls = [];
  const res = await recoverBlockedExecutiveSynthesis({
    initialBody: 'مهمة المراجعة OMG-TSK-REAL-404 مسجلة في النظام.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools: [{ tool: 'inspect_forge_status', ok: true, summary_ar: 'FORGE نشط' }],
    allowedReadTools: new Set(['inspect_governance_budget_and_team', 'inspect_production_and_schedule']),
    retrieveEvidenceTool: async (toolName) => {
      retrievedCalls.push(toolName);
      if (toolName === 'inspect_governance_budget_and_team') {
        return {
          tool: toolName,
          ok: true,
          summary_ar: 'مهام الفريق النشطة',
          data: { tasks: [{ id: 'OMG-TSK-REAL-404', status: 'COMPLETED' }] },
        };
      }
      return { tool: toolName, ok: true, summary_ar: 'طابور الاستوديو فارغ' };
    },
  });

  assert.equal(res.recovered, true);
  assert.equal(res.mode, 'EVIDENCE_RETRIEVAL_REVALIDATED');
  assert.ok(retrievedCalls.includes('inspect_governance_budget_and_team'));
  assert.equal(res.attempts, 0, 'no extra LLM spend needed once retrieved evidence verifies the cited task ID');
});

test('Case 2 (Bounded Regeneration & Revalidation): identifies unsupported claims, regenerates once, and passes strict guard', async () => {
  const promptsSeen = [];
  const res = await recoverBlockedExecutiveSynthesis({
    initialBody: 'تم فتح مهمة وهمية OMG-TSK-HALLUC-1 لتحريك شخصية زوزو.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools: [{ tool: 'inspect_forge_status', ok: true, summary_ar: 'FORGE جاهز بميزانية $0.00' }],
    invokeRegenerate: async (prompt, { attempt }) => {
      promptsSeen.push({ attempt, prompt });
      return {
        calls: 1,
        intent: 'DIRECT_ANSWER',
        text: 'بناءً على فحص FORGE الموثّق، الموارد الحالية جاهزة بميزانية صفر دولار دون فتح مهام تنفيذية جديدة.',
        answer: 'بناءً على فحص FORGE الموثّق، الموارد الحالية جاهزة بميزانية صفر دولار دون فتح مهام تنفيذية جديدة.',
        metadata: { model: 'deepseek/deepseek-v4.1-flash:free', provider: 'sandbase_deepseek_free', cost_usd: 0 },
      };
    },
  });

  assert.equal(res.recovered, true);
  assert.equal(res.mode, 'FULL_RECOVERED');
  assert.equal(res.attempts, 1);
  assert.equal(res.regen_calls, 1);
  assert.match(promptsSeen[0].prompt, /UNVERIFIED_TASK_ID_MENTION/);
  assert.match(promptsSeen[0].prompt, /CROSS_CHANNEL_CONTAMINATION/);
});

test('Case 3 (Repeated Rejection + Unavailable Tools): bounds retries at 2 and delivers strictly validated partial results', async () => {
  let regenAttempts = 0;
  const stageCheckpoints = [];
  const res = await recoverBlockedExecutiveSynthesis({
    initialBody: 'تم فتح مهمة OMG-TSK-FAKE-1 على قناة زوزو.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools: [
      { tool: 'inspect_forge_status', ok: true, summary_ar: 'حالة FORGE: أداة إنتاجية واحدة (quota guard)' },
      { tool: 'delegate_specialist_subtask', ok: true, created_task_id: 'OMG-TSK-DEL--FFFA761', summary_ar: 'مقترح يارا محفوظ' },
    ],
    completedSubtasks: [
      { target_employee_id: 'AGT-05', target_name_ar: 'يارا', trace_id: 'OMG-TRC-5DB4EF6B', answer_ar: 'يمكن بناء محرك جرافيك خفيف عبر SVG/Canvas وFFmpeg بدون تكلفة إضافية.' },
    ],
    createdTaskIds: ['OMG-TSK-DEL--FFFA761'],
    allowedReadTools: new Set(['inspect_governance_budget_and_team']),
    retrieveEvidenceTool: async () => { throw new Error('D1_READ_TIMEOUT'); },
    onStageCheckpoint: async (stage) => { stageCheckpoints.push(stage.stageLabel); },
    invokeRegenerate: async () => {
      regenAttempts += 1;
      // Model keeps repeating hallucinated task ID across retries
      return {
        calls: 1,
        intent: 'DIRECT_ANSWER',
        text: 'لا تزال المهمة OMG-TSK-FAKE-1 قيد العمل.',
        answer: 'لا تزال المهمة OMG-TSK-FAKE-1 قيد العمل.',
      };
    },
  });

  assert.equal(res.recovered, true);
  assert.equal(res.mode, 'VERIFIED_PARTIAL_DELIVERY');
  assert.equal(res.execution_kind, 'PARTIAL_VERIFIED_DELIVERY');
  assert.equal(res.execution_state, 'PARTIAL_EXECUTION');
  assert.ok(regenAttempts <= 2, 'retries must be strictly bounded');
  assert.ok(res.unavailable_tools.some((u) => u.includes('inspect_governance_budget_and_team')));
  assert.ok(stageCheckpoints.includes('synthesis_recovery_evidence'), 'interrupted-recovery stage checkpoint must be saved');
  assert.match(res.reply, /OMG-TSK-DEL--FFFA761/);
  assert.match(res.reply, /يارا/);
  assert.doesNotMatch(res.reply, /OMG-TSK-FAKE-1/, 'unverified claim must NEVER leak into verified partial delivery');
});

test('Case 4 (Timeout): skips LLM regeneration when deadline budget is exhausted and delivers verified partial results immediately', async () => {
  let regenCalled = 0;
  const res = await recoverBlockedExecutiveSynthesis({
    initialBody: 'مهمة غير موثقة OMG-TSK-TIMEOUT-1',
    channelId: 'tamanina_space',
    specialistId: 'AGT-15',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools: [{ tool: 'inspect_forge_status', ok: true, summary_ar: 'قدرات Cinema Lab متاحة بـ $0.00' }],
    deadlineMs: Date.now() + 1000, // < 8000ms recovery window
    invokeRegenerate: async () => {
      regenCalled += 1;
      return { calls: 1, text: 'should not run' };
    },
  });

  assert.equal(regenCalled, 0, 'must not start a new LLM call past timeout budget');
  assert.equal(res.recovered, true);
  assert.equal(res.timed_out, true);
  assert.equal(res.mode, 'VERIFIED_PARTIAL_DELIVERY');
  assert.match(res.reply, /RECOVERY_TIMEOUT/);
});

test('Case 5 (Duplicate Delivery Prevention): fences recovery immediately if correlation already delivered', async () => {
  let toolCalled = 0;
  let regenCalled = 0;
  const res = await recoverBlockedExecutiveSynthesis({
    initialBody: 'مهمة غير موثقة OMG-TSK-DUP-1',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    allEmployeeIds: ALL_EMPLOYEES,
    executedTools: [{ tool: 'inspect_forge_status', ok: true, summary_ar: 'FORGE نشط' }],
    checkAlreadyDelivered: async () => ({ delivered: true, trace_id: 'OMG-TRC-PREV1', message_id: 1135 }),
    retrieveEvidenceTool: async () => { toolCalled += 1; return { ok: true }; },
    invokeRegenerate: async () => { regenCalled += 1; return { calls: 1, text: 'dup' }; },
  });

  assert.equal(res.duplicate_prevented, true);
  assert.equal(res.mode, 'DUPLICATE_DELIVERY_PREVENTED');
  assert.equal(res.existing_message_id, 1135);
  assert.equal(toolCalled, 0);
  assert.equal(regenCalled, 0);
});

test('Case 6 (Institution-Wide Non-Telegram Recovery): works for any of the 16 employees without weakening guards', async () => {
  const inst = await validateAndRecoverInstitutionalSynthesis({}, {
    body: 'أنا طارق وأؤكد أن القناة شغالة بدون أي إيقاف ومهمة OMG-TSK-NONEXIST-77 تمت.',
    channelId: 'zozo_crew',
    isChannelPaused: true,
    employeeId: 'AGT-15',
    executedTools: [{ tool: 'inspect_governance_budget_and_team', ok: true, summary_ar: 'قناة zozo_crew متوقفة مؤقتاً (PAUSED)' }],
    invokeRegenerate: async () => ({
      calls: 1,
      intent: 'DIRECT_ANSWER',
      text: 'بصفتي مالك (AGT-15)، قناة zozo_crew متوقفة مؤقتاً (PAUSED) حسب الفحص الموثّق ولا توجد مهام تنفيذية جديدة.',
      answer: 'بصفتي مالك (AGT-15)، قناة zozo_crew متوقفة مؤقتاً (PAUSED) حسب الفحص الموثّق ولا توجد مهام تنفيذية جديدة.',
    }),
  });
  assert.equal(inst.recovered, true);
  assert.equal(inst.mode, 'FULL_RECOVERED');
  assert.equal(inst.attempts, 1);

  // Zero verified tools + persistent hallucination -> strict FAIL-CLOSED BLOCKED
  const hardBlocked = await validateAndRecoverInstitutionalSynthesis({}, {
    body: 'أنشأت لك مهمة تنفيذية برقم OMG-TSK-BOGUS-9',
    channelId: 'tamanina_space',
    employeeId: 'AGT-04',
    executedTools: [],
    invokeRegenerate: async () => ({
      calls: 1,
      intent: 'DIRECT_ANSWER',
      text: 'أنشأت لك مهمة برقم OMG-TSK-BOGUS-9',
      answer: 'أنشأت لك مهمة برقم OMG-TSK-BOGUS-9',
    }),
  });
  assert.equal(hardBlocked.recovered, false);
  assert.equal(hardBlocked.mode, 'BLOCKED_UNRECOVERABLE');
});

test('Case 7 (Transport Drop Partial Delivery + Tool Compaction): surfaces verified tools cleanly and uses honest transport message', async () => {
  const { buildVerifiedPartialDeliveryReply } = await import('../functions/_omega-synthesis-recovery.js');
  const reply = buildVerifiedPartialDeliveryReply({
    specialistId: 'AGT-10',
    executedTools: [{ tool: 'inspect_production_and_schedule', ok: true, summary_ar: 'طابور الرندر فارغ حالياً' }],
    failureCode: 'GEMINI_TRANSPORT_UNKNOWN',
    channelId: 'tamanina_space',
  });
  assert.match(reply.text, /انقطع الاتصال بمزوّد النموذج/);
  assert.match(reply.text, /inspect_production_and_schedule: طابور الرندر فارغ حالياً/);
  assert.doesNotMatch(reply.text, /صياغة غير متحققة/);

  // Verify telegram.js delivers partial verified results whenever inference will NOT actually retry
  const fs = await import('node:fs');
  const tgSrc = [
    fs.readFileSync(new URL('../functions/api/telegram.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/telegram/handle-human-director-message-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(tgSrc, /const willRetryInference = Boolean\(resume\?\.canRetry && PRIVATE_RETRYABLE_REJECTION\.has\(inference\.reason\)\);/);
  assert.match(tgSrc, /if \(resume && !willRetryInference && \(okToolsOnErr\.length > 0 \|\| completedSubtasks\.length > 0\)\)/);

  // Verify compactToolResultForSynthesis strictly caps oversized tool JSON payloads
  const exSrc = [
    fs.readFileSync(new URL('../functions/_omega-executive-tools.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_domain/tools/executive-tool-policies.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(exSrc, /const TOTAL_CAP = 3200;/);
  assert.match(exSrc, /const KEY_CAP = 800;/);
});

test('Case 8 (OMG-TRC-76922A20 regression): never slices OMG-TSK-* arrays mid-JSON and accepts verified existing/nested task IDs while still blocking fabricated IDs', async () => {
  const { validateGroundedExecutiveReply } = await import('../functions/_omega-synthesis-recovery.js');
  const fs = await import('node:fs');
  const exSrc = [
    fs.readFileSync(new URL('../functions/_omega-executive-tools.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_domain/tools/executive-tool-policies.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(exSrc, /Array\.isArray\(v\) && s && s\.length > ARRAY_KEY_CAP/);
  assert.match(exSrc, /_trimmed_from/);

  // Nested task ID inside verified tool output passes
  const nestedOk = validateGroundedExecutiveReply({
    body: 'المهمة OMG-TSK-NESTED-99 لسه معلّقة.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    executedTools: [{ tool: 'inspect_production_and_schedule', ok: true, data: { summary: { pending_map: { first: 'OMG-TSK-NESTED-99' } } } }],
  });
  assert.equal(nestedOk.ok, true);

  // D1-verified existing task ID for THIS channel passes
  const existingOk = validateGroundedExecutiveReply({
    body: 'متابعة المهمة OMG-TSK-REAL-42.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    executedTools: [{ tool: 'list_executive_tasks', ok: true, data: { count: 1 } }],
    verifiedExistingTaskIds: ['OMG-TSK-REAL-42'],
  });
  assert.equal(existingOk.ok, true);

  // Fabricated task ID STILL fails closed
  const fakeBlocked = validateGroundedExecutiveReply({
    body: 'متابعة المهمة OMG-TSK-FAKE9999.',
    channelId: 'tamanina_space',
    specialistId: 'AGT-10',
    executedTools: [{ tool: 'list_executive_tasks', ok: true, data: { count: 1 } }],
    verifiedExistingTaskIds: ['OMG-TSK-REAL-42'],
  });
  assert.equal(fakeBlocked.ok, false);
  assert.equal(fakeBlocked.failure_code, 'UNVERIFIED_TASK_ID_MENTION');
});
