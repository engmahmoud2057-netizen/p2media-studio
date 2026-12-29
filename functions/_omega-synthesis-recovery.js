/**
 * P2Media OMEGA 12 — Institution-Wide Autonomous Recovery for TOOLS_ONLY_SYNTHESIS_BLOCKED
 *
 * Preserves ALL anti-hallucination guards at full strength while replacing dead-end rejections
 * with bounded autonomous recovery across all 16 employees and cognitive synthesis paths:
 *   1. Structured unsupported-claim diagnosis (fixing hyphenated OMG-TSK-* extraction without weakening checks)
 *   2. Automatic read-only missing-evidence retrieval (graceful on unavailable tools)
 *   3. Bounded regeneration + strict revalidation (max 2 retries, $0.00 spend, timeout-aware)
 *   4. Verified Partial Result Delivery when full verification is impossible (validated by the same guard)
 *   5. Interrupted-recovery stage checkpointing + duplicate-delivery fencing
 */

import { detectCrossChannelContamination, getCanonicalEmployee } from './_creator-core.js';
import { compactToolResultForSynthesis } from './_domain/tools/executive-tool-policies.js';

export const MAX_SYNTHESIS_RECOVERY_RETRIES = 2;
export const MAX_EVIDENCE_RETRIEVAL_TOOLS = 2;
export const MIN_RECOVERY_REGEN_WINDOW_MS = 8000;

const TASK_ID_REGEX = /\bOMG-TSK-[A-Z0-9][A-Z0-9_-]{1,80}\b/g;

function extractTaskIdsFromText(text) {
  const matches = String(text || '').match(TASK_ID_REGEX) || [];
  return [...new Set(matches.map((m) => m.replace(/[-_]+$/, '')).filter((m) => m.length > 'OMG-TSK-'.length))];
}

export function collectVerifiedTaskIdSet({
  createdTaskIds = [],
  executedTools = [],
  completedSubtasks = [],
  verifiedExistingTaskIds = [],
  userText = '',
} = {}) {
  const verified = new Set();
  const addId = (val) => {
    const s = String(val || '').trim();
    if (/^OMG-TSK-[A-Z0-9][A-Z0-9_-]{1,80}$/.test(s)) verified.add(s);
  };

  for (const id of (Array.isArray(createdTaskIds) ? createdTaskIds : [])) addId(id);
  for (const id of (Array.isArray(verifiedExistingTaskIds) ? verifiedExistingTaskIds : [])) addId(id);

  for (const t of (Array.isArray(executedTools) ? executedTools : [])) {
    if (!t || typeof t !== 'object') continue;
    addId(t.created_task_id);
    const d = t.data && typeof t.data === 'object' ? t.data : {};
    addId(d.task_id);
    addId(d.created_task_id);
    for (const listKey of ['tasks', 'recent_tasks', 'workday_tasks', 'open_tasks', 'delegations', 'subtasks', 'items']) {
      if (!Array.isArray(d[listKey])) continue;
      for (const row of d[listKey]) {
        if (typeof row === 'string') addId(row);
        else if (row && typeof row === 'object') {
          addId(row.id);
          addId(row.task_id);
          addId(row.created_task_id);
        }
      }
    }
    // Also extract any full OMG-TSK-* IDs present in verified tool output data or summaries
    if (t.ok === true && t.data && typeof t.data === 'object') {
      try {
        for (const found of extractTaskIdsFromText(JSON.stringify(t.data))) addId(found);
      } catch {}
    }
    if (t.ok === true && typeof t.summary_ar === 'string') {
      for (const found of extractTaskIdsFromText(t.summary_ar)) addId(found);
    }
  }

  for (const s of (Array.isArray(completedSubtasks) ? completedSubtasks : [])) {
    if (!s || typeof s !== 'object') continue;
    addId(s.task_id);
    addId(s.created_task_id);
  }

  // Task IDs explicitly provided by the Founder in their question are part of the prompt scope
  for (const id of extractTaskIdsFromText(userText)) addId(id);

  return verified;
}

/**
 * Strict Anti-Hallucination & Grounding Validator (zero weakening).
 * Returns structured unsupported_claims + recommended read-only evidence tools.
 */
export function validateGroundedExecutiveReply({
  body = '',
  channelId = 'tamanina_space',
  isChannelPaused = false,
  specialistId = 'AGT-10',
  allEmployeeIds = [],
  executedTools = [],
  completedSubtasks = [],
  createdTaskIds = [],
  verifiedExistingTaskIds = [],
  userText = '',
} = {}) {
  const cleanBody = String(body || '').trim();
  const unsupportedClaims = [];

  if (!cleanBody) {
    unsupportedClaims.push({
      code: 'EMPTY_BODY',
      detail: 'النموذج أرجع رداً فارغاً بدون محتوى قابل للتحقق.',
      recommended_evidence_tools: [],
    });
    return {
      ok: false,
      primary_reason: 'UNVERIFIED_MODEL_REPLY',
      failure_code: 'EMPTY_BODY',
      unsupported_claims: unsupportedClaims,
    };
  }

  const contamination = detectCrossChannelContamination(channelId, cleanBody);
  if (contamination?.contaminated) {
    unsupportedClaims.push({
      code: 'CROSS_CHANNEL_CONTAMINATION',
      detail: `الرد يحتوي على إشارات تخص قناة أخرى (${(contamination.matched_markers || []).join(', ') || contamination.reason || 'cross_channel'}).`,
      offending_tokens: contamination.matched_markers || [],
      recommended_evidence_tools: [],
    });
  }

  const falseActivePausedClaim = Boolean(
    isChannelPaused && /(?:القناة\s*شغال|مفيش\s*أي\s*إيقاف|الرفع\s*والجدولة\s*ماشيين)/i.test(cleanBody)
  );
  if (falseActivePausedClaim) {
    unsupportedClaims.push({
      code: 'FALSE_ACTIVE_ON_PAUSED_CHANNEL',
      detail: 'الرد ادعى أن القناة نشطة بينما حالتها الموثقة في D1 موقوفة مؤقتاً (PAUSED).',
      recommended_evidence_tools: ['inspect_governance_budget_and_team'],
    });
  }

  const mentionedTaskIds = extractTaskIdsFromText(cleanBody);
  const verifiedTaskIdSet = collectVerifiedTaskIdSet({
    createdTaskIds,
    executedTools,
    completedSubtasks,
    verifiedExistingTaskIds,
    userText,
  });
  const unverifiedTaskIds = mentionedTaskIds.filter((id) => !verifiedTaskIdSet.has(id));
  if (unverifiedTaskIds.length > 0) {
    unsupportedClaims.push({
      code: 'UNVERIFIED_TASK_ID_MENTION',
      detail: `الرد ذكر معرفات مهام غير موجودة في نتائج الأدوات الموثقة: ${unverifiedTaskIds.join(', ')}.`,
      offending_tokens: unverifiedTaskIds,
      recommended_evidence_tools: ['inspect_governance_budget_and_team', 'inspect_production_and_schedule'],
    });
  }

  const hasToolEvidence = Array.isArray(executedTools) && executedTools.length > 0;
  const falseMutationClaim = !hasToolEvidence && (
    /OMG-TSK-|(?:سجلت|سجّلت)\s+مقترح|(?:أنشأت|انشات|فتحنا|فتحت|عملت|سجلت|سجّلت|تم إنشاء|تم فتح)\s+(?:(?:لك|أي|اي|متابعة|تنفيذ)\s+)?(?:مهمة|المهمة|task)|(?:I created|we created|created a task|task was created)|(?:تم تعديل|عدّلت|رفعت|جدولت)\s+(?:العنوان|عناوين|الفيديو|الحلقة)/i.test(cleanBody)
  );
  if (falseMutationClaim) {
    unsupportedClaims.push({
      code: 'UNVERIFIED_MUTATION_OR_ACTION_CLAIM',
      detail: 'الرد ادعى تنفيذ إجراء أو إنشاء مهمة بدون تنفيذ أداة موثقة.',
      recommended_evidence_tools: ['inspect_governance_budget_and_team'],
    });
  }

  const declaredEmployee = /^\s*(?:معاك|أنا|انا)\s+([^\s،.(]+)/i.exec(cleanBody)?.[1];
  const wrongEmployee = Boolean(
    declaredEmployee
    && (Array.isArray(allEmployeeIds) ? allEmployeeIds : []).some((id) => {
      if (id === specialistId) return false;
      const other = getCanonicalEmployee(id);
      return other?.name_ar === declaredEmployee;
    })
  );
  if (wrongEmployee) {
    unsupportedClaims.push({
      code: 'WRONG_EMPLOYEE_IDENTITY',
      detail: `الرد افتتح بهوية موظف آخر (${declaredEmployee}) بدلاً من ${specialistId}.`,
      offending_tokens: [declaredEmployee],
      recommended_evidence_tools: [],
    });
  }

  if (unsupportedClaims.length === 0) {
    return {
      ok: true,
      primary_reason: null,
      failure_code: null,
      unsupported_claims: [],
    };
  }

  const primaryReason = contamination?.contaminated
    ? (contamination.reason || 'CROSS_CHANNEL_CONTAMINATION')
    : 'UNVERIFIED_MODEL_REPLY';

  return {
    ok: false,
    primary_reason: primaryReason,
    failure_code: unsupportedClaims[0].code,
    unsupported_claims: unsupportedClaims,
  };
}

export function selectMissingEvidenceTools(unsupportedClaims = [], executedTools = [], allowedReadTools = null) {
  const alreadyRun = new Set(
    (Array.isArray(executedTools) ? executedTools : [])
      .map((t) => String(t?.tool || '').trim())
      .filter(Boolean)
  );
  const wanted = [];
  for (const claim of (Array.isArray(unsupportedClaims) ? unsupportedClaims : [])) {
    for (const toolName of (claim?.recommended_evidence_tools || [])) {
      const clean = String(toolName || '').trim();
      if (!clean || alreadyRun.has(clean) || wanted.includes(clean)) continue;
      if (allowedReadTools && !allowedReadTools.has(clean)) continue;
      wanted.push(clean);
      if (wanted.length >= MAX_EVIDENCE_RETRIEVAL_TOOLS) return wanted;
    }
  }
  return wanted;
}

/**
 * Deterministically builds a strictly grounded, plain-Arabic partial delivery response
 * using ONLY verified tool results and verified specialist subtasks. Never fabricates claims.
 */
export function buildVerifiedPartialDeliveryReply({
  specialistId = 'AGT-10',
  executedTools = [],
  completedSubtasks = [],
  unavailableTools = [],
  unsupportedClaims = [],
  failureCode = 'SYNTHESIS_PARTIAL_FALLBACK',
  channelId = 'tamanina_space',
} = {}) {
  const okTools = (Array.isArray(executedTools) ? executedTools : []).filter((t) => t?.ok === true);
  const failedTools = (Array.isArray(executedTools) ? executedTools : []).filter((t) => t && t.ok === false);
  const subtasks = (Array.isArray(completedSubtasks) ? completedSubtasks : []).filter((s) => s && s.answer_ar);

  const isTransportErr = /(?:TRANSPORT_UNKNOWN|TIMEOUT|OUTCOME_UNKNOWN|REQUEST_BUDGET_EXHAUSTED|HTTP_50[234]|HTTP_429|POOL_UNAVAILABLE|TRANSIENT_EXHAUSTED|SANDBASE_REQUEST_ERROR|SERVICE_COOLDOWN|GEMINI_COOLDOWN)/i.test(String(failureCode || ''));
  const lines = [
    isTransportErr
      ? 'انقطع الاتصال بمزوّد النموذج أثناء صياغة الرد النهائي، فسلّمتلك النتائج الفعلية الموثّقة اللي خلصت بالفعل بدون أي اختلاق:'
      : 'وصلت صياغة غير متحققة من النموذج ووقفت إرسالها، وتم تسليم النتائج الموثّقة جزئياً فقط بدون أي ادعاء غير متحقق:',
  ];

  if (okTools.length > 0) {
    lines.push('');
    lines.push('1) نتائج الأدوات الموثّقة:');
    for (const t of okTools.slice(0, 6)) {
      const rawSummary = String(t.summary_ar || 'تم الفحص بنجاح').replace(/\s+/g, ' ').trim().slice(0, 220);
      const taskNote = t.created_task_id ? ` [مهمة: ${t.created_task_id}]` : '';
      // Strip any accidental cross-channel contamination from raw tool summary before surfacing
      const contam = detectCrossChannelContamination(channelId, rawSummary);
      const safeSummary = contam.contaminated ? 'تم الفحص الموثّق ضمن نطاق القناة الحالية.' : rawSummary;
      lines.push(`• ${t.tool}: ${safeSummary}${taskNote}`);
    }
  }

  if (subtasks.length > 0) {
    lines.push('');
    lines.push('2) مخرجات المتخصصين الموثّقة:');
    for (const s of subtasks.slice(0, 4)) {
      const rawAns = String(s.answer_ar || '').replace(/\s+/g, ' ').trim().slice(0, 280);
      const contam = detectCrossChannelContamination(channelId, rawAns);
      const safeAns = contam.contaminated ? 'مساهمة متخصصة محفوظة في سجل المهمة.' : rawAns;
      const empLabel = `${s.target_name_ar || s.target_employee_id} (${s.target_employee_id})`;
      const ref = s.trace_id || s.subtask_id || '';
      lines.push(`• ${empLabel}${ref ? ` [${ref}]` : ''}: ${safeAns}`);
    }
  }

  const gapNotes = [];
  const allUnavailable = [
    ...(Array.isArray(unavailableTools) ? unavailableTools : []),
    ...failedTools.map((t) => `${t.tool}${t.error ? ` (${String(t.error).slice(0, 60)})` : ''}`),
  ];
  if (allUnavailable.length > 0) {
    gapNotes.push(`أدوات تعذّر الوصول إليها: ${[...new Set(allUnavailable)].slice(0, 4).join('، ')}`);
  }
  if (Array.isArray(unsupportedClaims) && unsupportedClaims.length > 0) {
    gapNotes.push(`سبب حجب الصياغة الكاملة: ${unsupportedClaims.map((c) => c.code).join(' + ')}`);
  }
  if (failureCode && !(Array.isArray(unsupportedClaims) && unsupportedClaims.some((c) => c.code === failureCode))) {
    gapNotes.push(`حالة الاسترداد: ${failureCode}`);
  }
  if (gapNotes.length > 0) {
    lines.push('');
    lines.push(`ما لم يكتمل تحققه: ${gapNotes.join(' | ')}.`);
  }

  const sp = getCanonicalEmployee(specialistId);
  return {
    text: lines.join('\n').trim(),
    verified_tools_count: okTools.length,
    verified_subtasks_count: subtasks.length,
    specialist_name_ar: sp?.name_ar || specialistId,
  };
}

/**
 * Institution-wide bounded autonomous recovery from TOOLS_ONLY_SYNTHESIS_BLOCKED / UNVERIFIED_MODEL_REPLY:
 *  - Checks duplicate delivery before any regeneration/send
 *  - Respects deadlineMs (never hangs past timeout)
 *  - Retrieves missing read-only evidence gracefully (recording unavailable tools)
 *  - Persists stage checkpoint for interrupted recovery
 *  - Runs bounded regeneration + strict revalidation (max 2 retries)
 *  - Delivers strictly validated partial verified results if full verification remains impossible
 */
export async function recoverBlockedExecutiveSynthesis({
  initialValidation = null,
  initialBody = '',
  channelId = 'tamanina_space',
  isChannelPaused = false,
  specialistId = 'AGT-10',
  allEmployeeIds = [],
  userText = '',
  executedTools = [],
  completedSubtasks = [],
  createdTaskIds = [],
  allowedReadTools = null,
  maxRetries = MAX_SYNTHESIS_RECOVERY_RETRIES,
  deadlineMs = null,
  checkAlreadyDelivered = null,
  retrieveEvidenceTool = null,
  invokeRegenerate = null,
  onStageCheckpoint = null,
  sanitizeReply = (s) => String(s || '').trim(),
} = {}) {
  const retryCap = Math.min(MAX_SYNTHESIS_RECOVERY_RETRIES, Math.max(0, Number(maxRetries ?? MAX_SYNTHESIS_RECOVERY_RETRIES)));
  const workingTools = [...(Array.isArray(executedTools) ? executedTools : [])];
  const workingSubtasks = [...(Array.isArray(completedSubtasks) ? completedSubtasks : [])];
  const workingCreatedTaskIds = [...(Array.isArray(createdTaskIds) ? createdTaskIds : [])];
  const unavailableTools = [];
  const retrievedEvidenceTools = [];
  const rejectionHistory = [];

  // 1) Duplicate-delivery guard: if an accepted/verified reply was already sent for this correlation, stop cleanly!
  if (typeof checkAlreadyDelivered === 'function') {
    const already = await checkAlreadyDelivered().catch(() => null);
    if (already?.delivered) {
      return {
        recovered: false,
        duplicate_prevented: true,
        mode: 'DUPLICATE_DELIVERY_PREVENTED',
        existing_message_id: already.message_id || null,
        existing_trace_id: already.trace_id || null,
        attempts: 0,
        executed_tools: workingTools,
        completed_subtasks: workingSubtasks,
        unavailable_tools: unavailableTools,
        retrieved_evidence_tools: retrievedEvidenceTools,
        rejection_history: rejectionHistory,
      };
    }
  }

  let currentValidation = initialValidation || validateGroundedExecutiveReply({
    body: initialBody,
    channelId,
    isChannelPaused,
    specialistId,
    allEmployeeIds,
    executedTools: workingTools,
    completedSubtasks: workingSubtasks,
    createdTaskIds: workingCreatedTaskIds,
    userText,
  });

  if (currentValidation.ok) {
    return {
      recovered: true,
      mode: 'ALREADY_VALID',
      reply: sanitizeReply(initialBody),
      intent: 'DIRECT_ANSWER',
      attempts: 0,
      executed_tools: workingTools,
      completed_subtasks: workingSubtasks,
      unavailable_tools: unavailableTools,
      retrieved_evidence_tools: retrievedEvidenceTools,
      rejection_history: rejectionHistory,
    };
  }

  rejectionHistory.push({
    stage: 'initial',
    failure_code: currentValidation.failure_code,
    claims: currentValidation.unsupported_claims.map((c) => c.code),
  });

  const hasTimeLeft = (minMs = MIN_RECOVERY_REGEN_WINDOW_MS) => {
    if (deadlineMs === null || deadlineMs === undefined || !Number.isFinite(Number(deadlineMs))) return true;
    return (Number(deadlineMs) - Date.now()) >= minMs;
  };

  // 2) Automatic missing-evidence retrieval (read-only tools only, graceful on unavailable tools)
  const missingTools = selectMissingEvidenceTools(currentValidation.unsupported_claims, workingTools, allowedReadTools);
  if (missingTools.length > 0 && typeof retrieveEvidenceTool === 'function' && hasTimeLeft(4000)) {
    for (const toolName of missingTools) {
      if (!hasTimeLeft(3000)) {
        unavailableTools.push(`${toolName} (timeout_budget)`);
        continue;
      }
      try {
        const res = await retrieveEvidenceTool(toolName);
        if (res && res.ok === true) {
          workingTools.push(res);
          retrievedEvidenceTools.push(toolName);
          if (res.created_task_id) workingCreatedTaskIds.push(res.created_task_id);
        } else {
          const errLabel = String(res?.error || res?.status || 'TOOL_UNAVAILABLE').slice(0, 60);
          unavailableTools.push(`${toolName} (${errLabel})`);
          if (res) workingTools.push(res);
        }
      } catch (err) {
        unavailableTools.push(`${toolName} (${String(err?.message || 'UNAVAILABLE').slice(0, 60)})`);
      }
    }
    if (typeof onStageCheckpoint === 'function') {
      await onStageCheckpoint({
        stageLabel: 'synthesis_recovery_evidence',
        executedTools: workingTools,
        completedSubtasks: workingSubtasks,
      }).catch(() => {});
    }
    // Re-check original reply with newly retrieved evidence (maybe the cited task ID WAS real in D1!)
    if (retrievedEvidenceTools.length > 0 && initialBody) {
      const recheck = validateGroundedExecutiveReply({
        body: initialBody,
        channelId,
        isChannelPaused,
        specialistId,
        allEmployeeIds,
        executedTools: workingTools,
        completedSubtasks: workingSubtasks,
        createdTaskIds: workingCreatedTaskIds,
        userText,
      });
      if (recheck.ok) {
        return {
          recovered: true,
          mode: 'EVIDENCE_RETRIEVAL_REVALIDATED',
          reply: sanitizeReply(initialBody),
          intent: 'DIRECT_ANSWER',
          attempts: 0,
          executed_tools: workingTools,
          completed_subtasks: workingSubtasks,
          unavailable_tools: unavailableTools,
          retrieved_evidence_tools: retrievedEvidenceTools,
          rejection_history: rejectionHistory,
        };
      }
      currentValidation = recheck;
    }
  }

  // 3) Bounded regeneration + strict revalidation (max 2 retries, timeout-aware, repeated-rejection fenced)
  let totalRegenCalls = 0;
  let lastRegenMeta = null;
  let timedOut = false;

  if (typeof invokeRegenerate === 'function' && retryCap > 0) {
    for (let attempt = 1; attempt <= retryCap; attempt += 1) {
      if (!hasTimeLeft(MIN_RECOVERY_REGEN_WINDOW_MS)) {
        timedOut = true;
        rejectionHistory.push({ stage: `attempt_${attempt}`, failure_code: 'RECOVERY_TIMEOUT_BUDGET_EXHAUSTED', claims: [] });
        break;
      }

      const sp = getCanonicalEmployee(specialistId);
      const claimsSummary = currentValidation.unsupported_claims
        .map((c) => `- [${c.code}]: ${c.detail}`)
        .join('\n');
      const verifiedEvidenceDigest = workingTools
        .filter((t) => t?.ok === true)
        .slice(0, 6)
        .map((t) => {
          const compacted = compactToolResultForSynthesis(t);
          let compactData = compacted?.data;
          if (compactData !== undefined && compactData !== null) {
            const rawData = JSON.stringify(compactData);
            if (rawData && rawData.length > 1800) {
              compactData = `${rawData.slice(0, 1800)}...(trimmed)`;
            }
          }
          return {
            tool: t.tool,
            summary_ar: String(t.summary_ar || '').slice(0, 320),
            ...(compactData !== undefined && compactData !== null ? { data: compactData } : {}),
            ...(t.created_task_id ? { created_task_id: t.created_task_id } : {}),
          };
        });
      const subtasksDigest = workingSubtasks.slice(0, 5).map((s) => ({
        employee: `${s.target_name_ar || s.target_employee_id} (${s.target_employee_id})`,
        trace_id: s.trace_id || s.subtask_id || null,
        answer_ar: String(s.answer_ar || '').slice(0, 360),
      }));
      const cleanQuestion = String(userText || '').trim().slice(0, 600);

      const correctionPrompt = [
        `تصحيح ذاتي إلزامي (${attempt}/${retryCap}) — أنت ${sp?.name_ar || specialistId} (${specialistId}) لقناة ${channelId}${isChannelPaused ? ' (حالتها الحالية: PAUSED)' : ''}.`,
        cleanQuestion ? `سؤال المؤسس الأصلي الذي يجب الإجابة عليه مباشرة وبنفس الهيكل والنقاط المطلوبة: «${cleanQuestion}»` : null,
        'تم رفض المسودة السابقة بواسطة بوابة منع الهلوسة للأسباب المحددة التالية:',
        claimsSummary,
        '',
        'الأدلة الموثّقة الوحيدة المسموح بالاعتماد عليها (شاملة البيانات المهيكلة الحقيقية):',
        JSON.stringify({ verified_tools: verifiedEvidenceDigest, verified_subtasks: subtasksDigest, unavailable_tools: unavailableTools }),
        '',
        'القواعد الصارمة لإعادة الصياغة:',
        '1) أجب مباشرة على كل جزء من سؤال المؤسس الأصلي وبنفس التنسيق المطلوب (مثلاً نقاط مرقّمة عند طلب ذلك) اعتماداً على البيانات المهيكلة أعلاه، ولا تكتفِ بنسخ summary_ar المختصر.',
        '2) احذف تماماً أي ادعاء أو معرف مهمة (OMG-TSK-...) أو اسم قناة أخرى غير موجود حرفياً في الأدلة أعلاه.',
        '3) إذا كانت هناك أداة غير متاحة أو دليل ناقص، صرّح بوضوح أنه غير متاح بدلاً من التخمين.',
        '4) اكتب بلغة مصرية/عربية صافية تماماً بدون أي كلمات أو حروف أجنبية غير عربية (ممنوع تماماً أي حروف هندية أو صينية أو روسية أو أفعال إنجليزية وسط الكلام العربي).',
        attempt === 1
          ? '5) أرجع كائن JSON واحد صالح فقط: {"intent":"DIRECT_ANSWER","answer":"ردك العربي الموثّق بالمصري"}.'
          : '5) اكتب رداً عربياً مباشراً بنص عادي فقط بدون JSON وبدون علامات برمجية.',
      ].filter(Boolean).join('\n');

      let regenRes = null;
      try {
        regenRes = await invokeRegenerate(correctionPrompt, {
          attempt,
          plainText: attempt >= 2,
          executedTools: workingTools,
          completedSubtasks: workingSubtasks,
        });
      } catch (err) {
        const isAbort = /abort|timeout/i.test(String(err?.name || err?.message || ''));
        if (isAbort) timedOut = true;
        rejectionHistory.push({
          stage: `attempt_${attempt}`,
          failure_code: isAbort ? 'REGENERATION_TIMEOUT' : 'REGENERATION_ERROR',
          error: String(err?.message || err).slice(0, 140),
        });
        break;
      }

      totalRegenCalls += Number(regenRes?.calls || 0);
      if (regenRes?.metadata) lastRegenMeta = regenRes.metadata;
      if (!regenRes || regenRes.reason || !regenRes.text) {
        const isTo = /TIMEOUT|ABORT|WINDOW/i.test(String(regenRes?.reason || ''));
        if (isTo) timedOut = true;
        rejectionHistory.push({
          stage: `attempt_${attempt}`,
          failure_code: regenRes?.reason || 'REGENERATION_EMPTY',
          claims: [],
        });
        break;
      }

      const candidateText = sanitizeReply(regenRes.answer || regenRes.text);
      const reval = validateGroundedExecutiveReply({
        body: candidateText,
        channelId,
        isChannelPaused,
        specialistId,
        allEmployeeIds,
        executedTools: workingTools,
        completedSubtasks: workingSubtasks,
        createdTaskIds: workingCreatedTaskIds,
        userText,
      });

      if (reval.ok) {
        if (typeof onStageCheckpoint === 'function') {
          await onStageCheckpoint({
            stageLabel: `synthesis_recovered_attempt_${attempt}`,
            executedTools: workingTools,
            completedSubtasks: workingSubtasks,
          }).catch(() => {});
        }
        return {
          recovered: true,
          mode: 'FULL_RECOVERED',
          reply: candidateText,
          intent: regenRes.intent || 'DIRECT_ANSWER',
          attempts: attempt,
          regen_calls: totalRegenCalls,
          metadata: lastRegenMeta,
          executed_tools: workingTools,
          completed_subtasks: workingSubtasks,
          unavailable_tools: unavailableTools,
          retrieved_evidence_tools: retrievedEvidenceTools,
          rejection_history: rejectionHistory,
        };
      }

      const prevCodes = currentValidation.unsupported_claims.map((c) => c.code).sort().join(',');
      const nextCodes = reval.unsupported_claims.map((c) => c.code).sort().join(',');
      rejectionHistory.push({
        stage: `attempt_${attempt}`,
        failure_code: reval.failure_code,
        claims: reval.unsupported_claims.map((c) => c.code),
      });
      currentValidation = reval;

      // Repeated-rejection early stop if identical unsupported claim persists with no remaining budget
      if (attempt >= 2 || (prevCodes === nextCodes && unavailableTools.length > 0)) {
        break;
      }
    }
  }

  // 4) Verified Partial Result Delivery when full verification is impossible, IF verified tools/subtasks exist
  const okToolsCount = workingTools.filter((t) => t?.ok === true).length;
  const okSubtasksCount = workingSubtasks.filter((s) => s && s.answer_ar).length;
  if (okToolsCount > 0 || okSubtasksCount > 0) {
    const partial = buildVerifiedPartialDeliveryReply({
      specialistId,
      executedTools: workingTools,
      completedSubtasks: workingSubtasks,
      unavailableTools,
      unsupportedClaims: currentValidation.unsupported_claims,
      failureCode: timedOut ? 'RECOVERY_TIMEOUT' : (currentValidation.failure_code || 'REPEATED_REJECTION'),
      channelId,
    });
    const partialSanitized = sanitizeReply(partial.text);
    const partialCheck = validateGroundedExecutiveReply({
      body: partialSanitized,
      channelId,
      isChannelPaused,
      specialistId,
      allEmployeeIds,
      executedTools: workingTools,
      completedSubtasks: workingSubtasks,
      createdTaskIds: workingCreatedTaskIds,
      userText,
    });
    if (partialCheck.ok) {
      return {
        recovered: true,
        mode: 'VERIFIED_PARTIAL_DELIVERY',
        execution_kind: 'PARTIAL_VERIFIED_DELIVERY',
        execution_state: 'PARTIAL_EXECUTION',
        reply: partialSanitized,
        intent: 'DIRECT_ANSWER',
        attempts: rejectionHistory.length - 1,
        regen_calls: totalRegenCalls,
        metadata: lastRegenMeta,
        timed_out: timedOut,
        executed_tools: workingTools,
        completed_subtasks: workingSubtasks,
        unavailable_tools: unavailableTools,
        retrieved_evidence_tools: retrievedEvidenceTools,
        rejection_history: rejectionHistory,
      };
    }
  }

  // 5) Strict Fail-Closed when ZERO verified tools/subtasks exist and regeneration failed
  return {
    recovered: false,
    mode: 'BLOCKED_UNRECOVERABLE',
    fallback_reason: currentValidation.primary_reason || 'UNVERIFIED_MODEL_REPLY',
    failure_code: currentValidation.failure_code || 'UNVERIFIED_MODEL_REPLY',
    attempts: Math.max(0, rejectionHistory.length - 1),
    regen_calls: totalRegenCalls,
    metadata: lastRegenMeta,
    timed_out: timedOut,
    executed_tools: workingTools,
    completed_subtasks: workingSubtasks,
    unavailable_tools: unavailableTools,
    retrieved_evidence_tools: retrievedEvidenceTools,
    rejection_history: rejectionHistory,
  };
}
