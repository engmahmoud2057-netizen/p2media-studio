/**
 * P2Media Clean Architecture — Executive Tool Dispatcher & Autonomous Reasoning Loop (Application)
 * =================================================================================================
 */

import {
  cairoNow,
  extractJsonSafe,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  getOmegaControlState,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  buildVerifiedPartialDeliveryReply,
} from '../../_omega-synthesis-recovery.js';
import {
  compactJson,
  sanitizeOutgoingExecutiveReply,
  sanitizeArgsRecursive,
  compactToolResultForSynthesis,
} from "../../_domain/tools/executive-tool-policies.js";
import { PRODUCTION_AND_ANALYTICS_TOOLS } from "./executive-tools-production-and-analytics.js";
import { INTELLIGENCE_AND_DELEGATION_TOOLS } from "./executive-tools-intelligence-and-delegation.js";

export const EXECUTIVE_TOOL_REGISTRY = Object.freeze({
  ...PRODUCTION_AND_ANALYTICS_TOOLS,
  ...INTELLIGENCE_AND_DELEGATION_TOOLS,
});

export const EXECUTIVE_TOOL_NAMES = Object.freeze(Object.keys(EXECUTIVE_TOOL_REGISTRY));

export function describeExecutiveToolCatalogForPrompt({ isChannelPaused = false } = {}) {
  return Object.values(EXECUTIVE_TOOL_REGISTRY)
    .filter((tool) => !isChannelPaused || tool.allowed_on_paused)
    .map((tool) => `- ${tool.name} [${tool.domain}/${tool.layer}]: ${tool.description}`)
    .join('\n');
}

export async function executeAuthorizedExecutiveTool(db, env, {
  toolName,
  args = {},
  channelId,
  employeeId = 'AGT-10',
  correlationId = '',
  founderAuthorized = false,
  isChannelPaused = false,
  toolImplOverrides = null,
  runtime = null,
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-EXEC-TOOL');
  const name = String(toolName || '').trim();
  const startedAt = Date.now();
  const fail = (error, summaryAr) => ({
    tool: name,
    ok: false,
    error,
    executed_at_cairo: cairoNow().iso,
    latency_ms: Date.now() - startedAt,
    summary_ar: summaryAr || `تعذر تنفيذ الأداة ${name}: ${error}`,
  });

  if (founderAuthorized !== true) {
    return fail('FOUNDER_AUTHORIZATION_REQUIRED', 'يتطلب تفويض المؤسس المباشر لتنفيذ الأدوات.');
  }
  if (!db || !channelId) {
    return fail('CHANNEL_OR_DB_UNAVAILABLE', 'قاعدة البيانات أو نطاق القناة غير متاح.');
  }
  const tool = Object.hasOwn(EXECUTIVE_TOOL_REGISTRY, name) ? EXECUTIVE_TOOL_REGISTRY[name] : null;
  if (!tool) {
    return fail('UNKNOWN_EXECUTIVE_TOOL', `الأداة ${name} غير مسجلة في السجل المعتمد.`);
  }

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) {
    return fail('OMEGA_KILL_SWITCH_ACTIVE', 'مفتاح الإيقاف الطارئ مفعّل — تم منع التنفيذ.');
  }
  if (isChannelPaused && !tool.allowed_on_paused) {
    return fail('PAUSED_CHANNEL_ACTION_BLOCKED', `القناة ${channelId} متوقفة حالياً — الأداة ${name} ممنوعة على القنوات المتوقفة.`);
  }

  let cleanArgs = {};
  try {
    cleanArgs = sanitizeArgsRecursive(args && typeof args === 'object' ? args : {}, channelId);
  } catch (e) {
    return fail(String(e?.message || 'INVALID_TOOL_ARGS'), 'تم رفض مدخلات الأداة لحماية العزل والأسرار.');
  }

  let outcome;
  try {
    const fn = toolImplOverrides && typeof toolImplOverrides[name] === 'function'
      ? toolImplOverrides[name]
      : tool.execute;
    outcome = await fn({
      db,
      env,
      channelId,
      employeeId,
      correlationId: corr,
      founderAuthorized: Boolean(founderAuthorized),
      isChannelPaused: Boolean(isChannelPaused),
      runtime,
    }, cleanArgs);
  } catch (e) {
    outcome = {
      ok: false,
      error: String(e?.message || e).slice(0, 160),
      summary_ar: `حدث خطأ أثناء تنفيذ ${name}: ${String(e?.message || e).slice(0, 120)}`,
    };
  }

  const result = {
    tool: name,
    args: cleanArgs,
    domain: tool.domain,
    layer: tool.layer,
    mode: tool.mode,
    ok: Boolean(outcome?.ok),
    blocked_by_safety_gate: Boolean(outcome?.blocked_by_safety_gate),
    non_retryable: Boolean(outcome?.non_retryable),
    executed_at_cairo: cairoNow().iso,
    latency_ms: Date.now() - startedAt,
    created_task_id: outcome?.created_task_id || null,
    experiment_id: outcome?.experiment_id || null,
    summary_ar: sanitizeOutgoingExecutiveReply(outcome?.summary_ar || (outcome?.ok ? 'تم التنفيذ بنجاح.' : 'فشل التنفيذ.')),
    data: outcome?.data ?? null,
    error: outcome?.ok ? null : (outcome?.error || 'TOOL_EXECUTION_FAILED'),
  };

  await writeOmegaAuditLog(db, {
    actor: employeeId,
    action: 'EXECUTIVE_TOOL_EXECUTED',
    channelId,
    correlationId: corr,
    outcome: result.ok ? 'OK' : 'FAILED',
    detail: {
      tool: name,
      domain: tool.domain,
      layer: tool.layer,
      latency_ms: result.latency_ms,
      created_task_id: result.created_task_id,
      experiment_id: result.experiment_id,
      error: result.error,
    },
  }).catch(() => {});

  return result;
}

/**
 * Parse and validate executive model responses cleanly without discarding valid Arabic synthesis
 * when a reasoning model emits USE_TOOL + answer on the final round or clean prose without JSON wrappers.
 */
export function parseExecutiveModelResponse(rawText = '', { allowMoreTools = true, executedTools = [] } = {}) {
  const raw = String(rawText || '').trim();
  if (!raw) return { parsed: null, requestedCalls: [], toolOnlyOnFinalRound: false };

  const parsed = extractJsonSafe(raw);
  if (parsed && typeof parsed === 'object') {
    const requestedCalls = Array.isArray(parsed.tool_calls)
      ? parsed.tool_calls
      : (parsed.tool && typeof parsed.tool === 'string' ? [{ tool: parsed.tool, args: parsed.args || {} }] : []);
    const intentUpper = String(parsed.intent || '').trim().toUpperCase();
    const answerText = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';

    if (!allowMoreTools) {
      if (intentUpper === 'USE_TOOL' || (!intentUpper && requestedCalls.length > 0)) {
        if (answerText.length >= 15) {
          return {
            parsed: {
              ...parsed,
              intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
              answer: answerText,
            },
            requestedCalls: [],
            toolOnlyOnFinalRound: false,
          };
        }
        return { parsed: null, requestedCalls, toolOnlyOnFinalRound: true };
      }
      if (!intentUpper && answerText.length >= 15) {
        return {
          parsed: {
            ...parsed,
            intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
            answer: answerText,
          },
          requestedCalls: [],
          toolOnlyOnFinalRound: false,
        };
      }
    }
    return { parsed, requestedCalls, toolOnlyOnFinalRound: false };
  }

  // Final synthesis recovery: if the model returned grounded Arabic/executive prose directly
  // (without JSON wrapper) when tools are already finished, preserve it for full safety verification.
  if (!allowMoreTools) {
    const stripped = raw.replace(/^```(?:markdown|text|arabic)?\s*/i, '').replace(/\s*```$/, '').trim();
    const looksLikeBrokenJson = stripped.startsWith('{') || stripped.startsWith('[');
    const looksLikeHtmlError = /^<!doctype html|<html\b/i.test(stripped);
    if (stripped.length >= 25 && !looksLikeBrokenJson && !looksLikeHtmlError) {
      return {
        parsed: {
          intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
          answer: stripped,
          _recovered_plain_prose: true,
        },
        requestedCalls: [],
        toolOnlyOnFinalRound: false,
      };
    }
  }

  return { parsed: null, requestedCalls: [], toolOnlyOnFinalRound: false };
}


export async function runAutonomousExecutiveLoop(db, env, {
  basePrompt,
  channelId,
  employeeId = 'AGT-10',
  correlationId = '',
  founderAuthorized = false,
  isChannelPaused = false,
  invokeModel,
  invokeSpecialist = null,
  delegationDepth = 0,
  maxToolRounds = 2,
  maxToolsPerRound = 3,
  maxSynthesisRepairs = 2,
  toolImplOverrides = null,
  initialTools = [],
  initialSubtasks = [],
  onStageCheckpoint = null,
  shouldDeferBeforeNextRound = null,
} = {}) {
  const executedTools = Array.isArray(initialTools) ? [...initialTools] : [];
  const completedSubtasksMap = new Map();
  for (const st of (Array.isArray(initialSubtasks) ? initialSubtasks : [])) {
    if (st?.subtask_id) completedSubtasksMap.set(st.subtask_id, st);
  }
  for (const t of executedTools) {
    if (t?.tool === 'delegate_specialist_subtask' && t?.ok && t?.data?.subtask_id) {
      completedSubtasksMap.set(t.data.subtask_id, t.data);
    }
  }
  const createdTaskIds = executedTools.map((t) => t?.created_task_id).filter(Boolean);
  const createdExperimentIds = executedTools.map((t) => t?.experiment_id).filter(Boolean);
  const stableArgKey = (name, argsObj) => {
    const clean = argsObj && typeof argsObj === 'object' && !Array.isArray(argsObj) ? argsObj : {};
    const sorted = Object.keys(clean).sort().reduce((acc, k) => { acc[k] = clean[k]; return acc; }, {});
    return `${String(name || '').trim()}:${JSON.stringify(sorted)}`;
  };
  const executedReadOnlyKeys = new Set(
    executedTools
      .filter((t) => t?.ok && EXECUTIVE_TOOL_REGISTRY[t.tool]?.mode === 'read_live')
      .map((t) => stableArgKey(t.tool, t.args || {}))
  );
  const blockedNonRetryableTools = new Set(
    executedTools
      .filter((t) => t?.non_retryable || t?.blocked_by_safety_gate)
      .map((t) => String(t.tool || ''))
  );
  let totalCalls = 0;
  let lastInference = null;
  let currentPrompt = String(basePrompt || '');
  let forceFinalSynthesis = false;

  const stripRedundantCatalogForSynthesis = (text) => String(text || '')
    .replace(/\nالأدوات المعتمدة المتاحة لك الآن:\n[\s\S]*?(?=\n\{"channel":)/u, '\n')
    .replace(/\nالأدوات التنفيذية المعتمدة المتاحة لك الآن:\n[\s\S]*?(?=\nلأداة:)/u, '\n')
    .replace(/\nAuthorized Executive Tools:\n[\s\S]*?(?=\nTo invoke tools)/u, '\n');

  const snapshotSubtasks = () => [...completedSubtasksMap.values()];
  const persistStage = async (stageLabel) => {
    if (typeof onStageCheckpoint !== 'function') return;
    await onStageCheckpoint({
      stageLabel,
      executedTools: [...executedTools],
      completedSubtasks: snapshotSubtasks(),
    }).catch(() => {});
  };

  const collectPublishedTitlesFromTools = () => {
    const titles = [];
    const seen = new Set();
    const pushTitle = (val) => {
      const clean = String(val || '').trim();
      if (!clean || clean.length < 4 || /^[A-Za-z0-9_-]{8,16}$/.test(clean) || seen.has(clean)) return;
      seen.add(clean);
      titles.push(clean.slice(0, 72));
    };
    for (const t of executedTools) {
      if (!t?.ok || !t?.data || typeof t.data !== 'object') continue;
      if (Array.isArray(t.data.shorts_intelligence_rows)) {
        for (const r of t.data.shorts_intelligence_rows) pushTitle(r?.title_ar);
      }
      if (Array.isArray(t.data.published_episodes)) {
        for (const e of t.data.published_episodes) pushTitle(e?.title_ar);
      }
      if (Array.isArray(t.data.episodes)) {
        for (const e of t.data.episodes) pushTitle(e?.title_ar);
      }
      if (t.data.episode?.title_ar) pushTitle(t.data.episode.title_ar);
      if (t.data.title_ar) pushTitle(t.data.title_ar);
    }
    return titles.slice(0, 14);
  };

  const buildSynthesisPrompt = (allowMoreTools, repairHint = '') => {
    if (executedTools.length === 0) return currentPrompt;
    const synthesisBase = !allowMoreTools ? stripRedundantCatalogForSynthesis(currentPrompt) : currentPrompt;
    const alreadyRunList = [...new Set(executedTools.filter((t) => t?.ok).map((t) => t.tool))].join(', ');
    const blockedList = [...blockedNonRetryableTools].join(', ');
    const publishedTitles = collectPublishedTitlesFromTools();
    const antiRepitchRule = publishedTitles.length > 0
      ? `قاعدة منع التكرار (مهم جداً): العناوين التالية هي حلقات منشورة أو موجودة بالفعل على قناتنا للتحليل فقط — يُحظر تماماً إعادة اقتراح أيٍّ منها كفكرة أو محور جديد لبكرة: [${publishedTitles.map((t) => `«${t}»`).join('، ')}].`
      : null;
    const pureArabicCreativeRule = 'فصل الدقة عن الابتكار: الأرقام والوقائع تُؤخذ حصرياً من نتائج الأدوات بدون تأليف، أما عند اقتراح أفكار أو محاور جديدة للمستقبل فابتكر زوايا جديدة تماماً غير منشورة، واكتب بلغة مصرية/عربية صافية بدون خلط كلمات إنجليزية وسط الجمل العربية.';
    return [
      synthesisBase,
      '',
      '=== VERIFIED_TOOL_RESULTS (نتائج الأدوات والمهام الفرعية الموثّقة المنفّذة فعلياً الآن) ===',
      JSON.stringify(executedTools.map(compactToolResultForSynthesis)),
      blockedList ? `ملاحظة أمنية: الأدوات [${blockedList}] محظورة ببوابة أمان P0 — ممنوع إعادة استدعائها.` : null,
      antiRepitchRule,
      pureArabicCreativeRule,
      allowMoreTools
        ? `الأدوات المنفّذة بالفعل: [${alreadyRunList}] — ممنوع تكرار استدعاء أي أداة قراءة نُفّذت بالفعل. يمكنك تفويض متخصصين مستقلين عبر delegate_specialist_subtask عند الحاجة، أو تقديم الإجابة النهائية الآن بصيغة JSON {"intent":"EXECUTED|TASK_CREATED|DIRECT_ANSWER|DISCUSS","answer":"..."}.`
        : 'أنهيت كل جولات الأدوات والمهام الفرعية. قدّم الآن الإجابة النهائية الواضحة للمؤسس بالمصري اعتماداً حصرياً على النتائج الموثّقة أعلاه في الأرقام والوقائع (ومع ابتكار أفكار جديدة تماماً عند طلب اقتراحات جديدة) بصيغة JSON صالحة {"intent":"DIRECT_ANSWER","answer":"..."} بدون أسطر خام غير مهربة داخل النص وممنوع تماماً طلب أي أداة إضافية.',
      repairHint || null,
    ].filter(Boolean).join('\n');
  };

  for (let round = 0; round <= maxToolRounds; round += 1) {
    const allowMoreTools = !forceFinalSynthesis && founderAuthorized && round < maxToolRounds && !(round === 0 && executedTools.length > 0 && maxToolRounds === 0);
    const roundPrompt = buildSynthesisPrompt(allowMoreTools);

    const inf = await invokeModel(roundPrompt, { round, executedTools, completedSubtasks: snapshotSubtasks() });
    lastInference = inf;
    totalCalls += Number(inf?.calls || 0);
    if (!inf || inf.reason || !inf.text) {
      return {
        inference: { ...inf, calls: totalCalls },
        parsed: null,
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }

    let { parsed, requestedCalls, toolOnlyOnFinalRound } = parseExecutiveModelResponse(inf.text, {
      allowMoreTools,
      executedTools,
    });
    const wantsTool = allowMoreTools && (
      String(parsed?.intent || '').toUpperCase() === 'USE_TOOL'
      || (requestedCalls.length > 0 && !String(parsed?.answer || '').trim())
    );

    if (!wantsTool || requestedCalls.length === 0) {
      // Bounded in-flight synthesis-only repair (up to 2 attempts: structured JSON first, then plain Arabic synthesis)
      // Permanently eliminates TOOLS_ONLY_SYNTHESIS_BLOCKED when verified tool results exist, without weakening reasoning!
      if (!allowMoreTools && (!parsed || toolOnlyOnFinalRound) && executedTools.length > 0 && maxSynthesisRepairs > 0) {
        const repairMax = Math.min(2, Math.max(1, Number(maxSynthesisRepairs || 2)));
        for (let attempt = 1; attempt <= repairMax; attempt += 1) {
          const hint = attempt === 1
            ? 'تصحيح إلزامي: الرد السابق طلب أداة أو جاء بصيغة JSON غير صالحة. لا تطلب أي أداة جديدة. اكتب الآن كائن JSON واحد فقط {"intent":"DIRECT_ANSWER","answer":"خلاصة عربية واضحة للمؤسس تعتمد على النتائج الموثّقة أعلاه فقط"}.'
            : 'اكتب الآن رداً عربياً مباشراً للمؤسس بنص عادي فقط (بدون JSON وبدون tool_calls وبدون نجوم * أو علامات برمجية) يلخص النتائج الموثّقة أعلاه والقرار النهائي بأمانة ووضوح.';
          const repairPrompt = buildSynthesisPrompt(false, hint);
          const repairInf = await invokeModel(repairPrompt, {
            round: round + attempt,
            executedTools,
            completedSubtasks: snapshotSubtasks(),
            synthesisRepair: true,
            plainTextSynthesis: attempt >= 2,
          });
          if (!repairInf) continue;
          lastInference = repairInf;
          totalCalls += Number(repairInf.calls || 0);
          if (!repairInf.reason && repairInf.text) {
            const repaired = parseExecutiveModelResponse(repairInf.text, { allowMoreTools: false, executedTools });
            if (repaired.parsed && !repaired.toolOnlyOnFinalRound) {
              parsed = repaired.parsed;
              toolOnlyOnFinalRound = false;
              break;
            }
            // On plain-text attempt >= 2, accept genuine non-JSON Arabic prose cleanly if not a raw tool call
            const rawPlain = String(repairInf.text || '').trim();
            const looksLikeToolCallOnly = /^\s*\{[\s\S]*"tool_calls?"[\s\S]*\}\s*$/i.test(rawPlain);
            if (attempt >= 2 && rawPlain.length >= 20 && !looksLikeToolCallOnly) {
              parsed = { intent: 'DIRECT_ANSWER', answer: rawPlain.replace(/[`*]+/g, '').trim(), reply_ar: rawPlain.replace(/[`*]+/g, '').trim() };
              toolOnlyOnFinalRound = false;
              break;
            }
          }
        }
        if (!parsed || toolOnlyOnFinalRound) {
          await persistStage('synthesis_pending_verified_tools');
        }
      }
      const verifiedPartial = (!parsed || toolOnlyOnFinalRound) && (executedTools.some((t) => t?.ok) || snapshotSubtasks().length > 0)
        ? buildVerifiedPartialDeliveryReply({
            specialistId: employeeId,
            executedTools,
            completedSubtasks: snapshotSubtasks(),
            unavailableTools: executedTools.filter((t) => t && !t.ok).map((t) => t.tool),
            failureCode: toolOnlyOnFinalRound ? 'TOOLS_ONLY_SYNTHESIS_EXHAUSTED' : 'SYNTHESIS_INVALID_AFTER_REPAIR',
            channelId,
          })
        : null;
      return {
        inference: { ...(lastInference || inf), calls: totalCalls },
        parsed,
        synthesis_failed_tool_only: Boolean(toolOnlyOnFinalRound),
        ...(verifiedPartial ? { verified_partial_reply: verifiedPartial.text, verified_partial_meta: verifiedPartial } : {}),
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }

    const batch = requestedCalls.slice(0, Math.min(3, Math.max(1, Number(maxToolsPerRound || 3))));
    let executedThisRound = 0;
    for (const req of batch) {
      const toolName = String(req?.tool || req?.name || '').trim();
      const toolArgs = req?.args && typeof req.args === 'object' ? req.args : (req?.arguments && typeof req.arguments === 'object' ? req.arguments : {});
      if (blockedNonRetryableTools.has(toolName)) {
        continue;
      }
      const sig = stableArgKey(toolName, toolArgs);
      if (EXECUTIVE_TOOL_REGISTRY[toolName]?.mode === 'read_live' && executedReadOnlyKeys.has(sig)) {
        continue;
      }
      const res = await executeAuthorizedExecutiveTool(db, env, {
        toolName,
        args: toolArgs,
        channelId,
        employeeId,
        correlationId,
        founderAuthorized,
        isChannelPaused,
        toolImplOverrides,
        runtime: {
          delegationDepth,
          founderAuthorized,
          completedSubtasksMap,
          invokeSpecialist,
        },
      });
      executedTools.push(res);
      executedThisRound += 1;
      if (res.ok && EXECUTIVE_TOOL_REGISTRY[toolName]?.mode === 'read_live') {
        executedReadOnlyKeys.add(sig);
      }
      if (res.non_retryable || res.blocked_by_safety_gate) {
        blockedNonRetryableTools.add(toolName);
      }
      if (res.created_task_id) createdTaskIds.push(res.created_task_id);
      if (res.experiment_id) createdExperimentIds.push(res.experiment_id);
      if (toolName === 'delegate_specialist_subtask' && res.ok) {
        await persistStage(`subtask:${res.data?.subtask_id || executedTools.length}`);
      }
    }

    if (executedThisRound > 0) {
      await persistStage(`round_${round}_tools_${executedTools.length}`);
    } else {
      if (String(parsed?.answer || '').trim()) {
        return {
          inference: { ...inf, calls: totalCalls },
          parsed,
          executed_tools: executedTools,
          completed_subtasks: snapshotSubtasks(),
          created_task_ids: createdTaskIds,
          created_experiment_ids: createdExperimentIds,
        };
      }
      forceFinalSynthesis = true;
    }

    if (typeof shouldDeferBeforeNextRound === 'function' && shouldDeferBeforeNextRound({ round, executedTools, completedSubtasks: snapshotSubtasks() })) {
      return {
        deferred_with_tools: true,
        inference: { calls: totalCalls, reason: 'INTERACTIVE_TOOL_SYNTHESIS_DEFERRED' },
        parsed: null,
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }
  }

  const finalParsed = parseExecutiveModelResponse(lastInference?.text || '', { allowMoreTools: false, executedTools });
  return {
    inference: { ...(lastInference || {}), calls: totalCalls },
    parsed: finalParsed.parsed,
    synthesis_failed_tool_only: Boolean(finalParsed.toolOnlyOnFinalRound),
    executed_tools: executedTools,
    completed_subtasks: snapshotSubtasks(),
    created_task_ids: createdTaskIds,
    created_experiment_ids: createdExperimentIds,
  };
}


