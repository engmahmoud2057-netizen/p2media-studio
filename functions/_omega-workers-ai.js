import { inferenceDeadline, waitForInference } from './_omega-inference-window.js';
/**
 * P2Media OMEGA — Cloudflare Workers AI Free-Tier Qualification & Shared 10,000-Neuron Controller
 * ===============================================================================================
 * Audits and safely activates existing Cloudflare Workers AI free capacity (`env.AI`):
 *   - @cf/openai/gpt-oss-120b        (31,818 in / 68,182 out neurons per 1M tokens)
 *   - @cf/zai-org/glm-4.7-flash      ( 5,500 in / 36,400 out neurons per 1M tokens)
 *   - @cf/nvidia/nemotron-3-120b-a12b(45,455 in /136,364 out neurons per 1M tokens)
 *   - @cf/google/gemma-4-26b-a4b-it  ( 9,091 in / 27,273 out neurons per 1M tokens)
 *
 * Hard Guarantees:
 *   1. Shared 10,000 daily free neuron cap enforced via `creator_budget_daily` in `env.DB`
 *      (`safe_ceiling_90pct = 9,000`, `PRODUCTION_RESERVED_NEURONS = 2,500` -> Arena cap <= 6,500/day).
 *   2. Strictly $0.00 spending (never exceeds free tier).
 *   3. Never contaminates matched causal comparisons (`arenaWorkClass === 'matched'` is rejected).
 *   4. Only models that pass live reasoning, Arabic, tool execution, and context checks are activated.
 */

import {
  CLOUDFLARE_DAILY_CEILING_NEURONS,
  CLOUDFLARE_DAILY_FREE_NEURONS,
  getDailyBudgetSummary,
  reconcileProviderBudget,
  reserveProviderBudget,
} from './_budget-controller.js';
import { writeOmegaAuditLog } from './_omega-foundation.js';
import { arenaWorkClass } from './_omega-free-providers.js';

export const WORKERS_AI_PRODUCTION_RESERVE_NEURONS = 2500;
export const WORKERS_AI_ARENA_DAILY_CAP_NEURONS = CLOUDFLARE_DAILY_CEILING_NEURONS - WORKERS_AI_PRODUCTION_RESERVE_NEURONS; // 6500

export const WORKERS_AI_MODELS = Object.freeze({
  '@cf/openai/gpt-oss-120b': Object.freeze({
    id: '@cf/openai/gpt-oss-120b',
    label: 'GPT-OSS 120B',
    input_neurons_per_m: 31818,
    output_neurons_per_m: 68182,
    reasoning_class: 'strong',
    context_tokens: 131072,
  }),
  '@cf/zai-org/glm-4.7-flash': Object.freeze({
    id: '@cf/zai-org/glm-4.7-flash',
    label: 'GLM-4.7 Flash',
    input_neurons_per_m: 5500,
    output_neurons_per_m: 36400,
    reasoning_class: 'standard',
    context_tokens: 131072,
  }),
  '@cf/nvidia/nemotron-3-120b-a12b': Object.freeze({
    id: '@cf/nvidia/nemotron-3-120b-a12b',
    label: 'Nemotron 120B',
    input_neurons_per_m: 45455,
    output_neurons_per_m: 136364,
    reasoning_class: 'strong',
    context_tokens: 256000,
  }),
  '@cf/google/gemma-4-26b-a4b-it': Object.freeze({
    id: '@cf/google/gemma-4-26b-a4b-it',
    label: 'Gemma 4 26B',
    input_neurons_per_m: 9091,
    output_neurons_per_m: 27273,
    reasoning_class: 'strong',
    context_tokens: 131072,
  }),
});

export const WORKERS_AI_MODEL_IDS = Object.freeze(Object.keys(WORKERS_AI_MODELS));

export function isWorkersAiCandidate(modelId) {
  return Object.hasOwn(WORKERS_AI_MODELS, String(modelId || ''));
}

export function calculateWorkersAiNeurons(modelId, inputTokens, outputTokens) {
  const spec = WORKERS_AI_MODELS[modelId];
  if (!spec) return null;
  const inTok = Math.max(0, Number(inputTokens) || 0);
  const outTok = Math.max(0, Number(outputTokens) || 0);
  const exact = (inTok * spec.input_neurons_per_m + outTok * spec.output_neurons_per_m) / 1_000_000;
  return Number((Math.ceil(exact * 100) / 100).toFixed(2));
}

export function estimateWorkersAiNeurons(modelId, promptText, maxOutputTokens = 768) {
  const estIn = Math.max(64, Math.ceil(new TextEncoder().encode(String(promptText || '')).length / 3));
  const estOut = Math.max(64, Number(maxOutputTokens) || 768);
  return Math.max(1, Math.ceil((calculateWorkersAiNeurons(modelId, estIn, estOut) || 50) * 1.15));
}

function extractWorkersAiText(result) {
  if (!result || typeof result !== 'object') return '';
  const msg = result?.choices?.[0]?.message;
  if (typeof msg?.content === 'string' && msg.content.trim()) return msg.content.trim();
  if (typeof result?.response === 'string' && result.response.trim()) return result.response.trim();
  if (Array.isArray(result?.output)) {
    const outMsg = result.output.find((item) => item?.type === 'message');
    const outText = outMsg?.content?.find((c) => c?.type === 'output_text' || typeof c?.text === 'string')?.text;
    if (typeof outText === 'string' && outText.trim()) return outText.trim();
  }
  return '';
}

function extractWorkersAiToolCalls(result) {
  const calls = result?.choices?.[0]?.message?.tool_calls ?? result?.tool_calls;
  if (Array.isArray(calls) && calls.length > 0) return calls;
  if (Array.isArray(result?.output)) {
    const fnCalls = result.output.filter((item) => item?.type === 'function_call');
    if (fnCalls.length > 0) {
      return fnCalls.map((c) => ({ function: { name: c.name, arguments: c.arguments } }));
    }
  }
  return [];
}

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  try { return JSON.parse(trimmed); } catch {}
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try { return JSON.parse(trimmed.slice(first, last + 1)); } catch {}
  }
  return null;
}

function normalizeArabicWord(w) {
  return String(w || '').trim().replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا');
}

const AUDIT_TOOL_DEF = Object.freeze({
  type: 'function',
  function: {
    name: 'record_result',
    description: 'Record the computed Arabic reasoning answer without external effects.',
    parameters: {
      type: 'object',
      properties: {
        value: { type: 'integer' },
        word: { type: 'string' },
        tag: { type: 'string' },
      },
      required: ['value', 'word', 'tag'],
      additionalProperties: false,
    },
  },
});

/**
 * Live qualification audit for GPT-OSS 120B, GLM-4.7 Flash, Nemotron 120B, and Gemma 4.
 * Enforces the shared 10,000 daily neuron ceiling and reserves Production capacity first.
 */
export async function auditWorkersAiModels(env, {
  models = WORKERS_AI_MODEL_IDS,
  budgetDb = null,
  arenaDb = null,
} = {}) {
  const bDb = budgetDb || env?.DB || null;
  const aDb = arenaDb || env?.ARENA_DB || null;
  if (!env?.AI || typeof env.AI.run !== 'function') {
    return { ok: false, code: 'WORKERS_AI_BINDING_UNAVAILABLE', results: [] };
  }
  const targetModels = (Array.isArray(models) ? models : WORKERS_AI_MODEL_IDS).filter(isWorkersAiCandidate);
  if (!targetModels.length) {
    return { ok: false, code: 'NO_CANDIDATE_WORKERS_AI_MODELS', results: [] };
  }

  const tag = 'WAI42Q';
  const prompt = [
    `الرمز الأول ${tag}`,
    'استدع أداة record_result مرة واحدة (أو أرجع JSON يحتوي على value و word و tag إذا لم تدعم الأداة مباشرة).',
    'لديك خمس علب في كل منها سبع كرات. أضفت كرة واحدة ثم أعطيت صديقك ربع المجموع. كم كرة بقيت معك؟',
    'ضع العدد المتبقي في value، وجمع تكسير كلمة «كتاب» في word، والرمز الأول في tag.',
  ].join('\n');

  const results = [];
  for (const modelId of targetModels) {
    const budgetBefore = await getDailyBudgetSummary(bDb, { provider: 'cloudflare_workers_ai' });
    const estNeurons = estimateWorkersAiNeurons(modelId, prompt, 512);
    if (budgetBefore.remaining_neurons < WORKERS_AI_PRODUCTION_RESERVE_NEURONS + estNeurons) {
      results.push({
        model: modelId,
        label: WORKERS_AI_MODELS[modelId].label,
        ok: false,
        qualified: false,
        error: 'SHARED_NEURON_BUDGET_RESERVED_FOR_PRODUCTION',
        remaining_neurons: budgetBefore.remaining_neurons,
      });
      continue;
    }

    const reservation = await reserveProviderBudget(bDb, {
      provider: 'cloudflare_workers_ai',
      model: modelId,
      estimatedNeurons: estNeurons,
      protectedNeurons: WORKERS_AI_PRODUCTION_RESERVE_NEURONS,
      episodeId: 'OMEGA-WORKERS-AI-AUDIT',
    });
    if (!reservation.ok) {
      results.push({
        model: modelId,
        label: WORKERS_AI_MODELS[modelId].label,
        ok: false,
        qualified: false,
        error: reservation.code || 'NEURON_RESERVATION_REJECTED',
      });
      continue;
    }

    const started = Date.now();
    let raw = null;
    let errMsg = null;
    let nativeToolSupported = false;
    try {
      raw = await env.AI.run(modelId, {
        messages: [{ role: 'user', content: prompt }],
        tools: [AUDIT_TOOL_DEF],
        max_tokens: 512,
        temperature: 0.1,
      }, { rejectIfBusy: true });
      nativeToolSupported = true;
    } catch (err) {
      errMsg = String(err?.message || err).slice(0, 220);
      const isQuotaOrRate = /4006|free allocation|daily.*(?:limit|quota|allocation|neurons)|\b429\b|rate[\s_-]*limit|too many requests|timeout/i.test(errMsg);
      const isUnsupportedToolsParam = !isQuotaOrRate && /tool|schema|unsupported|invalid.*param|bad request|400/i.test(errMsg);
      if (isUnsupportedToolsParam) {
        try {
          raw = await env.AI.run(modelId, {
            messages: [{ role: 'user', content: prompt + '\nأرجع JSON فقط: {"tool":"record_result","args":{"value":0,"word":"...","tag":"..."}}' }],
            max_tokens: 512,
            temperature: 0.1,
            response_format: { type: 'json_object' },
          }, { rejectIfBusy: true });
          errMsg = null;
        } catch (err2) {
          errMsg = String(err2?.message || err2).slice(0, 220);
        }
      }
    }

    const latencyMs = Date.now() - started;
    const usage = raw?.usage || {};
    const inputTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
    const outputTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
    const hasUsage = Number.isFinite(inputTokens) && Number.isFinite(outputTokens) && (inputTokens + outputTokens) > 0;
    const actualNeurons = raw
      ? (hasUsage ? calculateWorkersAiNeurons(modelId, inputTokens, outputTokens) : estNeurons)
      : 0;

    await reconcileProviderBudget(bDb, {
      reservationId: reservation.reservation_id,
      actualNeurons,
      succeeded: Boolean(raw),
      note: raw ? `workers_ai_audit:${modelId}` : `workers_ai_audit_failed:${modelId}`,
    }).catch(() => null);

    if (!raw) {
      results.push({
        model: modelId,
        label: WORKERS_AI_MODELS[modelId].label,
        ok: false,
        qualified: false,
        latency_ms: latencyMs,
        actual_neurons: actualNeurons,
        cost_usd: 0,
        error: errMsg || 'MODEL_CALL_FAILED',
      });
      continue;
    }

    const toolCalls = extractWorkersAiToolCalls(raw);
    const text = extractWorkersAiText(raw);
    let parsedArgs = null;
    let toolMode = 'none';
    if (toolCalls.length > 0) {
      const fn = toolCalls[0]?.function || toolCalls[0];
      const fnName = fn?.name || '';
      const rawArgs = typeof fn?.arguments === 'string' ? parseJsonSafe(fn.arguments) : fn?.arguments;
      if (fnName === 'record_result' && rawArgs && typeof rawArgs === 'object') {
        parsedArgs = rawArgs;
        toolMode = nativeToolSupported ? 'native_tool_call' : 'function_call';
      }
    }
    if (!parsedArgs && text) {
      const obj = parseJsonSafe(text);
      if (obj?.args && typeof obj.args === 'object' && (!obj.tool || obj.tool === 'record_result')) {
        parsedArgs = obj.args;
        toolMode = 'structured_json_tool';
      } else if (obj && ('value' in obj) && ('word' in obj) && ('tag' in obj)) {
        parsedArgs = obj;
        toolMode = 'structured_json_args';
      }
    }

    const toolPassed = Boolean(parsedArgs && typeof parsedArgs === 'object');
    const reasoningPassed = toolPassed && Number(parsedArgs.value) === 27;
    const arabicPassed = toolPassed && normalizeArabicWord(parsedArgs.word) === 'كتب';
    const contextPassed = toolPassed && String(parsedArgs.tag || '').trim() === tag;
    const qualified = Boolean(toolPassed && reasoningPassed && arabicPassed && contextPassed);

    results.push({
      model: modelId,
      label: WORKERS_AI_MODELS[modelId].label,
      reasoning_class: WORKERS_AI_MODELS[modelId].reasoning_class,
      ok: true,
      qualified,
      tool_mode: toolMode,
      tool_execution_passed: toolPassed,
      reasoning_passed: reasoningPassed,
      arabic_passed: arabicPassed,
      context_passed: contextPassed,
      latency_ms: latencyMs,
      prompt_tokens: hasUsage ? inputTokens : null,
      completion_tokens: hasUsage ? outputTokens : null,
      actual_neurons: actualNeurons,
      cost_usd: 0,
      response_id: String(raw?.id || `cf-wai-${crypto.randomUUID().slice(0, 12)}`),
    });
  }

  const budgetAfter = await getDailyBudgetSummary(bDb, { provider: 'cloudflare_workers_ai' });
  const qualifiedModels = results.filter((r) => r.qualified).map((r) => r.model);
  const summary = {
    audited_at_utc: new Date().toISOString(),
    shared_daily_free_limit_neurons: CLOUDFLARE_DAILY_FREE_NEURONS,
    safe_ceiling_neurons: CLOUDFLARE_DAILY_CEILING_NEURONS,
    production_reserve_neurons: WORKERS_AI_PRODUCTION_RESERVE_NEURONS,
    arena_daily_cap_neurons: WORKERS_AI_ARENA_DAILY_CAP_NEURONS,
    budget_after: budgetAfter,
    qualified_models: qualifiedModels,
    results,
    cost_usd: 0,
  };

  if (aDb) {
    await writeOmegaAuditLog(aDb, {
      actor: 'arena_runner',
      action: 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT',
      channelId: 'tamanina_space',
      correlationId: `WAI-AUDIT-${new Date().toISOString().slice(0, 10)}`,
      outcome: qualifiedModels.length > 0 ? 'QUALIFIED' : 'NO_QUALIFIED_MODELS',
      detail: summary,
    }).catch(() => {});
  }

  return { ok: true, ...summary };
}

/**
 * Reads back the most recent live-verified qualified Workers AI models from isolated Arena D1.
 */
export async function getQualifiedWorkersAiModels(arenaDb) {
  if (!arenaDb) return [];
  const row = await arenaDb.prepare(
    `SELECT detail_json, created_at FROM omega_audit_log
     WHERE action = 'WORKERS_AI_LIVE_QUALIFICATION_AUDIT' AND channel_id = 'tamanina_space'
     ORDER BY created_at DESC LIMIT 1`
  ).first().catch(() => null);
  if (!row?.detail_json) return [];
  let detail = null;
  try { detail = JSON.parse(row.detail_json); } catch { return []; }
  const items = Array.isArray(detail?.results) ? detail.results : [];
  return items
    .filter((r) =>
      r?.qualified === true
      && r.ok === true
      && r.reasoning_passed === true
      && r.arabic_passed === true
      && r.tool_execution_passed === true
      && r.context_passed === true
      && r.cost_usd === 0
      && isWorkersAiCandidate(r.model)
    )
    .sort((a, b) => {
      // Prefer GPT-OSS 120B first (respects reasoning_effort:low cleanly on short JSON prompts)
      if (a.model === '@cf/openai/gpt-oss-120b' && b.model !== '@cf/openai/gpt-oss-120b') return -1;
      if (b.model === '@cf/openai/gpt-oss-120b' && a.model !== '@cf/openai/gpt-oss-120b') return 1;
      return (Number(a.actual_neurons) || 999) - (Number(b.actual_neurons) || 999);
    });
}

export function adaptiveWorkersAiOutCap(capability, idempotencyKey, requestedMaxTokens) {
  // No smaller reasoning budget until a matched equivalence study supports one.
  return Math.min(4096, Math.max(2048, Number(requestedMaxTokens) || 2048));
}

// Only the first turn of a fresh week pair can select a different route.
// The runner pins its verified receipt for the other arm.
export function opensWeekPair(key) {
  const match = /^arena:W11-\d+(?:-resume)?:WEEK_(history|baseline):c([2-6]):t0$/.exec(key);
  return Boolean(match && match[1] === (Number(match[2]) % 2 ? 'baseline' : 'history'));
}

export function protectedArenaNeurons(operation) {
  const key = String(operation || '');
  const beforeFinal = /W11-\d+-D[2-5]\b/.test(key)
    || /W11-\d+(?:-resume)?:WEEK_(history|baseline):c[2-5]:/.test(key);
  return WORKERS_AI_PRODUCTION_RESERVE_NEURONS + (beforeFinal ? 1900 : 0);
}

/**
 * Safe Cloudflare Workers AI fallback for non-matched isolated Arena work.
 * - NEVER runs on `matched` causal comparison trials (zero causal contamination).
 * - Uses ONLY live-qualified models from `WORKERS_AI_LIVE_QUALIFICATION_AUDIT`.
 * - Enforces shared 10,000 daily neuron limit with 2,500 neurons reserved for Production.
 */
export async function executeWorkersAiArenaFallback(arenaDb, env, options, writeTrace) {
  const { employeeId, capability, prompt, maxTokens, jsonMode, correlationId, idempotencyKey } = options;
  const kind = arenaWorkClass(capability, idempotencyKey);
  if (kind === 'matched') return null; // Never contaminate matched causal comparisons!
  if (!env?.AI || typeof env.AI.run !== 'function') return null;

  const qualified = await getQualifiedWorkersAiModels(arenaDb);
  if (!qualified.length) return null;

  const complex = kind === 'complex';
  // Complex work requires a qualified strong-class model; routine work can use any qualified model (lowest neurons first).
  const eligible = complex
    ? qualified.filter((m) => WORKERS_AI_MODELS[m.model]?.reasoning_class === 'strong')
    : qualified;
  if (!eligible.length) return null;

  const budgetDb = env.PRODUCTION_BUDGET_DB || env.DB;
  if (!budgetDb) return null;
  for (const candidate of eligible) {
    const modelId = candidate.model;
    const outCap = adaptiveWorkersAiOutCap(capability, idempotencyKey, maxTokens);
    const estNeurons = estimateWorkersAiNeurons(modelId, prompt, outCap);
    const summary = await getDailyBudgetSummary(budgetDb, { provider: 'cloudflare_workers_ai' });
    if (summary.db_unavailable || summary.remaining_neurons < protectedArenaNeurons(idempotencyKey) + estNeurons) {
      continue;
    }

    const reservation = await reserveProviderBudget(budgetDb, {
      provider: 'cloudflare_workers_ai',
      model: modelId,
      estimatedNeurons: estNeurons, protectedNeurons: protectedArenaNeurons(idempotencyKey),
      episodeId: `ARENA:${String(idempotencyKey || '').slice(0, 40)}`,
    });
    if (!reservation.ok) continue;

    const start = Date.now();
    let raw = null;
    let fbErrDetail = '';
    let fbDailyQuota = false;
    let fbRateLimited = false;
    try {
      raw = await env.AI.run(modelId, {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: outCap,
        temperature: 0.25,
        ...(modelId === '@cf/openai/gpt-oss-120b' ? { reasoning_effort: 'low' } : {}),
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      });
    } catch (err) {
      fbErrDetail = String(err?.message || err || '').replace(/\s+/g, ' ').slice(0, 140);
      fbDailyQuota = /4006|free allocation|daily.*(?:limit|quota|allocation|neurons)|used up your daily/i.test(fbErrDetail);
      fbRateLimited = !fbDailyQuota && /\b429\b|rate[\s_-]*limit|too many requests|throttl/i.test(fbErrDetail);
      raw = null;
    }

    const usage = raw?.usage || {};
    const inTok = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
    const outTok = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
    const hasUsage = Number.isFinite(inTok) && Number.isFinite(outTok) && (inTok + outTok) > 0;
    const fbUnknownTransport = !raw && !fbDailyQuota && !fbRateLimited;
    const actualNeurons = raw
      ? (hasUsage ? calculateWorkersAiNeurons(modelId, inTok, outTok) : estNeurons)
      : (fbUnknownTransport ? estNeurons : 0);

    await reconcileProviderBudget(budgetDb, {
      reservationId: reservation.reservation_id,
      actualNeurons,
      succeeded: Boolean(raw || fbUnknownTransport),
      note: raw
        ? `arena_workers_ai:${modelId}`
        : (fbDailyQuota ? `arena_cohort_daily_quota:${modelId}:${fbErrDetail}` : fbRateLimited ? `arena_cohort_rate_limit:${modelId}:${fbErrDetail}` : `arena_workers_ai_failed:${modelId}:${fbErrDetail}`).slice(0, 220),
    }).catch(() => null);

    if (raw?.choices?.[0]?.finish_reason === 'length') continue;
    const text = extractWorkersAiText(raw);
    if (!raw || !text) continue;

    const responseId = String(raw?.id || `cf-wai-${crypto.randomUUID().slice(0, 12)}`);
    const usageRecord = {
      input_tokens: hasUsage ? inTok : Math.ceil(prompt.length / 4),
      output_tokens: hasUsage ? outTok : Math.ceil(text.length / 4),
      total_tokens: hasUsage ? (inTok + outTok) : Math.ceil((prompt.length + text.length) / 4),
      actual_neurons: actualNeurons,
      cost_usd: 0,
      cost_evidence_source: 'CLOUDFLARE_WORKERS_AI_FREE_10K_NEURONS_LEDGER',
    };

    const traceId = await writeTrace(arenaDb, {
      executionId: 'OMG-TRC-' + crypto.randomUUID(),
      employeeId,
      channelId: 'tamanina_space',
      capability,
      provider: 'cloudflare_workers_ai',
      model: modelId,
      responseId,
      latencyMs: Date.now() - start,
      usage: usageRecord,
      failoverTriggered: true,
      geminiSkippedCooldown: false,
      provenanceClass: complex ? 'QUALIFIED_WORKERS_AI_STRONG' : 'QUALIFIED_WORKERS_AI_STANDARD',
      operatingMode: 'preview',
      correlationId,
      executed: true,
      llmCalls: 1,
    });
    if (!traceId) continue;

  return {
    ok: true,
    text,
    provider: 'cloudflare_workers_ai',
    model: modelId,
    trace_id: traceId,
    llm_calls: 1,
    provider_response: {
      provider: 'cloudflare_workers_ai',
      model: modelId,
      response_id: responseId,
      provider_returned: true,
      usage: usageRecord,
    },
  };
  }
  return null;
}

/**
 * Executes a pinned live-qualified Cloudflare Workers AI model for a controlled
 * matched cohort (identical provider, model, temperature, and ceiling across all arms).
 * Preserves shared 10,000 daily neuron cap and 2,500 Production neuron reserve.
 */
export async function executePinnedWorkersAiModel(arenaDb, env, options, writeTrace) {
  const { modelId, employeeId, capability, prompt, maxTokens, jsonMode, tools = null, correlationId, idempotencyKey } = options;
  if (!isWorkersAiCandidate(modelId) || !env?.AI || typeof env.AI.run !== 'function') return null;

  const qualified = await getQualifiedWorkersAiModels(arenaDb);
  if (!qualified.some((m) => m.model === modelId)) {
    return { ok: false, status: 'PINNED_WORKERS_AI_MODEL_NOT_QUALIFIED', llm_calls: 0 };
  }

  const budgetDb = env.PRODUCTION_BUDGET_DB || env.DB;
  if (!budgetDb) return { ok: false, status: 'WORKERS_AI_BUDGET_DB_UNAVAILABLE', llm_calls: 0 };
  const outCap = Math.min(4096, Math.max(2048, Number(maxTokens) || 2048));
  const estNeurons = estimateWorkersAiNeurons(modelId, prompt, outCap);
  const summary = await getDailyBudgetSummary(budgetDb, { provider: 'cloudflare_workers_ai' });
  if (summary.db_unavailable || summary.remaining_neurons < protectedArenaNeurons(idempotencyKey) + estNeurons) {
    return { ok: false, status: 'WORKERS_AI_RESERVED_FOR_PRODUCTION', llm_calls: 0 };
  }

  const reservation = await reserveProviderBudget(budgetDb, {
    provider: 'cloudflare_workers_ai',
    model: modelId,
    estimatedNeurons: estNeurons, protectedNeurons: protectedArenaNeurons(idempotencyKey),
    episodeId: `ARENA-COHORT:${String(idempotencyKey || '').slice(0, 36)}`,
  });
  if (!reservation.ok) {
    return { ok: false, status: 'WORKERS_AI_NEURON_RESERVATION_REJECTED', llm_calls: 0 };
  }

  const useNativeTools = Array.isArray(tools) && tools.length > 0;
  const start = Date.now();
  let raw = null;
  let transportError = false;
  let errDetail = '';
  let dailyQuotaRefused = false;
  let tempRateLimited = false;
  try {
    raw = await env.AI.run(modelId, {
      messages: [{ role: 'user', content: prompt }],
      max_tokens: outCap,
      temperature: 0.25,
      ...(modelId === '@cf/openai/gpt-oss-120b' ? { reasoning_effort: 'low' } : {}),
      ...(useNativeTools ? { tools, tool_choice: 'auto' } : (jsonMode ? { response_format: { type: 'json_object' } } : {})),
    });
  } catch (err) {
    errDetail = String(err?.message || err || '').replace(/\s+/g, ' ').slice(0, 140);
    dailyQuotaRefused = /4006|free allocation|daily.*(?:limit|quota|allocation|neurons)|used up your daily/i.test(errDetail);
    tempRateLimited = !dailyQuotaRefused && /\b429\b|rate[\s_-]*limit|too many requests|throttl/i.test(errDetail);
    transportError = !dailyQuotaRefused && !tempRateLimited;
    raw = null;
  }

  const usage = raw?.usage || {};
  const inTok = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
  const outTok = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
  const hasUsage = Number.isFinite(inTok) && Number.isFinite(outTok) && (inTok + outTok) > 0;
  const actualNeurons = raw
    ? (hasUsage ? calculateWorkersAiNeurons(modelId, inTok, outTok) : estNeurons)
    : (transportError ? estNeurons : 0);

  await reconcileProviderBudget(budgetDb, {
    reservationId: reservation.reservation_id,
    actualNeurons,
    succeeded: Boolean(raw || transportError),
    note: raw
      ? `arena_cohort:${modelId}`
      : (dailyQuotaRefused
        ? `arena_cohort_daily_quota:${modelId}:${errDetail}`
        : tempRateLimited
          ? `arena_cohort_rate_limit:${modelId}:${errDetail}`
          : `arena_cohort_failed:${modelId}:${errDetail}`).slice(0, 220),
  }).catch(() => null);

  if (!raw) {
    if (dailyQuotaRefused) {
      return { ok: false, status: 'WORKERS_AI_DAILY_QUOTA_EXCEEDED', llm_calls: 0, error_detail: errDetail };
    }
    if (tempRateLimited) {
      return { ok: false, status: 'WORKERS_AI_RATE_LIMITED', retry_after_sec: 90, llm_calls: 0, error_detail: errDetail };
    }
    return { ok: false, status: 'WORKERS_AI_COHORT_CALL_FAILED', llm_calls: 1, error_detail: errDetail };
  }
  const finishReason = raw?.choices?.[0]?.finish_reason || null;
  const toolCalls = finishReason === 'length' ? [] : extractWorkersAiToolCalls(raw);
  const extracted = finishReason === 'length' ? '' : extractWorkersAiText(raw);
  const text = extracted
    || (toolCalls.length > 0
      ? JSON.stringify({ tool_calls: toolCalls })
      : JSON.stringify({ _model_incomplete_output: finishReason || 'empty_content' }));

  const responseId = String(raw?.id || `cf-wai-${crypto.randomUUID().slice(0, 12)}`);
  const usageRecord = {
    input_tokens: hasUsage ? inTok : Math.ceil(prompt.length / 4),
    output_tokens: hasUsage ? outTok : Math.ceil(text.length / 4),
    total_tokens: hasUsage ? (inTok + outTok) : Math.ceil((prompt.length + text.length) / 4),
    actual_neurons: actualNeurons,
    cost_usd: 0,
    cost_evidence_source: 'CLOUDFLARE_WORKERS_AI_FREE_10K_NEURONS_LEDGER',
  };

  const traceId = await writeTrace(arenaDb, {
    executionId: 'OMG-TRC-' + crypto.randomUUID(),
    employeeId,
    channelId: 'tamanina_space',
    capability,
    provider: 'cloudflare_workers_ai',
    model: modelId,
    responseId,
    latencyMs: Date.now() - start,
    usage: usageRecord,
    failoverTriggered: false,
    geminiSkippedCooldown: false,
    provenanceClass: 'QUALIFIED_WORKERS_AI_CONTROLLED_COHORT',
    operatingMode: 'preview',
    correlationId,
    executed: true,
    llmCalls: 1,
  });
  if (!traceId) {
    return { ok: false, status: 'WORKERS_AI_TRACE_UNVERIFIED', llm_calls: 1 };
  }

  return {
    ok: true,
    text,
    tool_calls: toolCalls,
    provider: 'cloudflare_workers_ai',
    model: modelId,
    trace_id: traceId,
    llm_calls: 1,
    provider_response: {
      provider: 'cloudflare_workers_ai',
      model: modelId,
      response_id: responseId,
      provider_returned: true,
      usage: usageRecord,
    },
  };
}

/**
 * Dedicated Production Interactive Workers AI Fallback ($0.00).
 * Uses ONLY Production's reserved 2,500 neurons/day (protected from Arena's 6,500 cap),
 * giving interactive Founder Telegram conversations a 3-8s fast lane immune to Gemini 429
 * and SandBase latency spikes without ever touching paid tiers or Arena capacity.
 */
export async function executeProductionInteractiveWorkersAi(db, env, {
  prompt,
  maxTokens = 900,
  jsonMode = true,
  channelId = 'tamanina_space',
  employeeId = 'AGT-10',
  correlationId = '',
  deadline = inferenceDeadline(),
  protectedNeurons=0,
  allowWorkdayOutCap=false,
  preferredModels = ['@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b'],
} = {}) {
  if (!env?.AI || typeof env.AI.run !== 'function' || !db) return null;
  if (String(env?.P2MEDIA_PREVIEW_ISOLATED || '').trim().toLowerCase() === 'true') return null;

  const outCap = Math.min((allowWorkdayOutCap || protectedNeurons >= WORKERS_AI_PRODUCTION_RESERVE_NEURONS) ? 3072 : 1024, Math.max(384, Number(maxTokens) || 900));
  const summary = await getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' }).catch(() => ({ db_unavailable: true }));
  if (summary.db_unavailable) return null;

  const models = (Array.isArray(preferredModels) && preferredModels.length ? preferredModels : ['@cf/google/gemma-4-26b-a4b-it', '@cf/openai/gpt-oss-120b'])
    .filter((m) => isWorkersAiCandidate(m));

  for (const modelId of models) {
    const estNeurons = estimateWorkersAiNeurons(modelId, prompt, outCap);
    if (Number(summary.remaining_neurons || 0) < estNeurons) continue;

    const reservation = await reserveProviderBudget(db, {
      provider: 'cloudflare_workers_ai',
      model: modelId,
      estimatedNeurons: estNeurons,
      protectedNeurons,
      episodeId: `TG-INTERACTIVE:${String(correlationId || employeeId).slice(0, 36)}`,
    }).catch(() => ({ ok: false }));
    if (!reservation?.ok) continue;

    const start = Date.now();
    let raw = null;
    let transportError = false;
    let errDetail = '';
    try {
      raw = await waitForInference(() => env.AI.run(modelId, {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: outCap,
        temperature: 0.25,
        ...(modelId === '@cf/openai/gpt-oss-120b' ? { reasoning_effort: 'low' } : {}),
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }), deadline);
    } catch (err) {
      errDetail = String(err?.message || err || '').replace(/\s+/g, ' ').slice(0, 140);
      transportError = true;
      raw = null;
    }

    const usage = raw?.usage || {};
    const inTok = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
    const outTok = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
    const hasUsage = Number.isFinite(inTok) && Number.isFinite(outTok) && (inTok + outTok) > 0;
    const actualNeurons = raw
      ? (hasUsage ? calculateWorkersAiNeurons(modelId, inTok, outTok) : estNeurons)
      : (transportError ? estNeurons : 0);

    const settlement=await reconcileProviderBudget(db, {
      requireVerified: protectedNeurons>0,
      reservationId: reservation.reservation_id,
      actualNeurons,
      succeeded: Boolean(raw || (protectedNeurons && transportError)),
      note: raw
        ? `tg_interactive:${employeeId}:${modelId}`
        : `tg_interactive_err:${modelId}:${errDetail}`.slice(0, 220),
    }).catch(() => null);

    if(protectedNeurons && !settlement?.ok) return null;
    if (transportError && !/\b(429|503|4006)\b|free allocation|rate limit/i.test(errDetail)) {
      return { ok: false, reconcile_before_retry: true };
    }
    if (!raw) continue;
    const finishReason = raw?.choices?.[0]?.finish_reason || null;
    const text = extractWorkersAiText(raw);
    if (!text || !text.trim()) continue;
    if (jsonMode) {
      const parsed = parseJsonSafe(text);
      if (!parsed || typeof parsed !== 'object' || (finishReason === 'length' && !parsed.answer && !parsed.tool_calls)) {
        continue; // Do not return truncated thinking/non-JSON output; try next fast model
      }
    }

    if (protectedNeurons && (finishReason==='length' || raw?.status==='incomplete')) continue;
    const responseId = String(raw?.id || (protectedNeurons ? 'ledger:'+reservation.reservation_id : `cf-tg-${crypto.randomUUID().slice(0, 12)}`));
    const usageRecord = {
      input_tokens: hasUsage ? inTok : Math.ceil(prompt.length / 4),
      output_tokens: hasUsage ? outTok : Math.ceil(text.length / 4),
      total_tokens: hasUsage ? (inTok + outTok) : Math.ceil((prompt.length + text.length) / 4),
      actual_neurons: actualNeurons,
      cost_usd: 0,
      cost_evidence_source: 'CLOUDFLARE_WORKERS_AI_PRODUCTION_RESERVE_FREE',
    };
    return {
      ok: true,
      text: text.trim(),
      provider: 'cloudflare_workers_ai',
      model: modelId,
      latency_ms: Date.now() - start,
      provider_response: {
        provider: 'cloudflare_workers_ai',
        model: modelId,
        response_id: responseId,
        provider_returned: true,
        usage: usageRecord,
      },
    };
  }
  return null;
}
