/**
 * P2Media Clean Architecture — OpenRouter Free Emergency Failover Gateway (Infrastructure)
 * =========================================================================================
 * Strictly additive $0.00 failover lane using verified `:free` models on OpenRouter
 * (`OPENROUTER_API_KEY`). Designed to absorb text/JSON load during SandBase 503/COOLDOWN
 * spikes while keeping Google Gemini Backup keys dedicated to Vision/Multimodal QA & last-line
 * recovery.
 *
 * Hard Guarantees:
 *   1. Zero-regression: returns `null` with 0 outbound calls when `OPENROUTER_API_KEY` is unset.
 *   2. Fail-closed on `omega_control_state.kill_switch_active !== 0` (and D1 read failure in prod).
 *   3. Enforces `:free` models ONLY (`cost_usd === 0`, `OPENROUTER_FREE_TIER`), tries `data_collection: 'deny'`
 *      first, and only falls back to standard `:free` routing on HTTP 404 after verifying zero credentials exist
 *      in the prompt/systemPrompt.
 *   4. Reserves >=22s of Worker request budget for Google Gemini Backup when backup keys exist.
 *   5. Never leaks credentials or accepts `response_id === apiKey`.
 */

import { requestContext, recordAuthorizedTransportReceipt } from "../../_studio-transport.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import { extractJsonSafe } from "../../_domain/media/creator-core-policies.js";
import {
  DEEPSEEK_OPENROUTER_CHAT_URL,
  OPENROUTER_FREE_EMERGENCY_MODELS,
  containsForeignScriptLeakage,
  isQualifiedOpenRouterFreeModel,
  planOpenRouterEmergencyTimeoutMs,
  isDbAvailable,
} from "../../_domain/provider/dual-routing-policies.js";

export async function callOpenRouterEmergency(db, env, {
  prompt,
  systemPrompt = '',
  channelId = 'tamanina_space',
  employeeId = 'AGT-01',
  capability = '',
  maxTokens = 4096,
  temperature = 0.3,
  jsonMode = false,
  skipGeminiReserve = false,
  transformTextFn = null,
  validateTextFn = null,
  fetchImpl = null,
  diagnosticsOut = null,
} = {}) {
  const setDiag = (patch) => {
    if (diagnosticsOut && typeof diagnosticsOut === 'object') {
      Object.assign(diagnosticsOut, patch);
    }
  };
  const orKey = String(env?.OPENROUTER_API_KEY || '').trim();
  if (!orKey || !String(prompt || '').trim()) {
    setDiag({ attempts: [], skipped_reason: !orKey ? 'NO_OPENROUTER_KEY' : 'EMPTY_PROMPT' });
    return null;
  }

  if (isDbAvailable(db)) {
    let ctrl;
    try {
      ctrl = await db.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
    } catch (ctrlErr) {
      const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
      if (isProd || !/no such table/i.test(String(ctrlErr?.message || ''))) {
        setDiag({ attempts: [], skipped_reason: 'CONTROL_STATE_UNVERIFIED' });
        return null;
      }
      ctrl = null;
    }
    if (ctrl && Number(ctrl.kill_switch_active) !== 0) {
      setDiag({ attempts: [], skipped_reason: 'KILL_SWITCH_ACTIVE' });
      return null;
    }
  }

  const liveCtx = requestContext();
  const hasBackupGemini = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
  const reserveMs = (hasBackupGemini && !skipGeminiReserve) ? 22000 : 4000;
  const fetchFn = (fetchImpl && !fetchImpl.__isStudioFreeTransport) ? fetchImpl : globalThis.fetch;

  const messages = [];
  if (String(systemPrompt || '').trim()) {
    messages.push({ role: 'system', content: String(systemPrompt).trim() });
  }
  const userContent = String(prompt).trim();
  messages.push({ role: 'user', content: userContent });

  const attemptNotes = [];
  const models = OPENROUTER_FREE_EMERGENCY_MODELS.filter(isQualifiedOpenRouterFreeModel);
  const promptHasCredentials = containsCredentialPattern(systemPrompt) || containsCredentialPattern(userContent);
  const effectiveMaxTokens = Math.max(4096, Number(maxTokens) || 4096);
  let preferRelaxedDataPolicy = false;
  let totalAttempts = 0;

  for (const model of models) {
    if (totalAttempts >= models.length) break;
    const budgetLeftMs = liveCtx ? (101500 - (Date.now() - liveCtx.start)) : 65000;
    const attemptTimeoutMs = planOpenRouterEmergencyTimeoutMs(budgetLeftMs, {
      reserveForGeminiBackupMs: reserveMs,
      minAttemptMs: 7000,
      maxAttemptMs: 20000,
    });
    if (attemptTimeoutMs === 0) {
      attemptNotes.push(`skip:${model}:BUDGET_RESERVED`);
      break;
    }

    totalAttempts += 1;
    const t0 = Date.now();
    // `reasoning: { enabled: false }` prevents OpenRouter hybrid thinking models from burning 16-20s
    // in hidden CoT with empty content, cutting live response latency from >20s timeout to ~3.0-4.2s!
    const buildBody = (withJsonFormat, relaxDataPolicy = false, withReasoningGuard = true) => JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: effectiveMaxTokens,
      ...(withJsonFormat ? { response_format: { type: 'json_object' } } : {}),
      ...(withReasoningGuard ? { reasoning: { enabled: false } } : {}),
      provider: relaxDataPolicy
        ? { allow_fallbacks: true }
        : { allow_fallbacks: false, data_collection: 'deny' },
      usage: { include: true },
    });

    const postAttempt = (withJsonFormat, relaxDataPolicy, timeoutMs, withReasoningCap = true) => fetchFn(DEEPSEEK_OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${orKey}`,
        'HTTP-Referer': 'https://p2media-studio.pages.dev',
        'X-Title': 'P2Media-OMEGA',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      body: buildBody(withJsonFormat, relaxDataPolicy, withReasoningCap),
    });

    try {
      let relaxedThisModel = preferRelaxedDataPolicy && !promptHasCredentials;
      let resp = await postAttempt(Boolean(jsonMode), relaxedThisModel, attemptTimeoutMs, true);

      // OpenRouter `:free` models without ZDR return HTTP 404 when `data_collection: 'deny'` is set.
      // Retry once without `data_collection: 'deny'` ONLY if the prompt contains zero credential patterns.
      if (resp.status === 404 && !relaxedThisModel && !promptHasCredentials) {
        const remainingNow = liveCtx ? (101500 - (Date.now() - liveCtx.start)) : 50000;
        const retryTimeoutMs = planOpenRouterEmergencyTimeoutMs(remainingNow, {
          reserveForGeminiBackupMs: reserveMs,
          minAttemptMs: 7000,
          maxAttemptMs: 20000,
        });
        if (retryTimeoutMs > 0) {
          relaxedThisModel = true;
          preferRelaxedDataPolicy = true;
          attemptNotes.push(`${model}:HTTP_404_ZDR_RETRY_FREE`);
          resp = await postAttempt(Boolean(jsonMode), true, retryTimeoutMs, true);
        }
      }

      // Some free models reject response_format=json_object or reasoning.effort with HTTP 400 -> retry once cleanly without optional params
      if (resp.status === 400) {
        const remainingNow = liveCtx ? (101500 - (Date.now() - liveCtx.start)) : 50000;
        const retryTimeoutMs = planOpenRouterEmergencyTimeoutMs(remainingNow, {
          reserveForGeminiBackupMs: reserveMs,
          minAttemptMs: 7000,
          maxAttemptMs: 18000,
        });
        if (retryTimeoutMs > 0) {
          resp = await postAttempt(false, relaxedThisModel, retryTimeoutMs, false);
        }
      }

      if (resp.status === 401 || resp.status === 403) {
        attemptNotes.push(`${model}:HTTP_${resp.status}`);
        break;
      }
      if (!resp.ok) {
        attemptNotes.push(`${model}:HTTP_${resp.status}`);
        continue;
      }

      const data = await resp.json().catch(() => null);
      const finishReason = String(data?.choices?.[0]?.finish_reason || 'stop').trim();
      if (/^(?:length|MAX_TOKENS|content_filter)$/i.test(finishReason)) {
        attemptNotes.push(`${model}:FINISH_${finishReason}`);
        continue;
      }
      const rawContent = data?.choices?.[0]?.message?.content;
      const textTrimmed = typeof rawContent === 'string' ? rawContent.trim() : '';
      const textRaw = jsonMode
        ? textTrimmed.replace(/^```(?:json|JSON)?\s*/i, '').replace(/\s*```$/i, '').trim()
        : textTrimmed;
      const responseId = String(data?.id || '').trim();
      const returnedModel = String(data?.model || model).trim();
      const reportedCost = Number(data?.usage?.cost ?? 0);

      if (
        !textRaw
        || !responseId
        || responseId === orKey
        || !/^[A-Za-z0-9_.:-]{1,128}$/.test(responseId)
        || containsCredentialPattern(responseId)
        || (Number.isFinite(reportedCost) && reportedCost > 0)
        || (model === 'openrouter/free' && returnedModel && !isQualifiedOpenRouterFreeModel(returnedModel))
      ) {
        attemptNotes.push(`${model}:UNVERIFIED_RECEIPT_OR_EMPTY`);
        continue;
      }

      const finalText = typeof transformTextFn === 'function' ? String(transformTextFn(textRaw) || '') : textRaw;
      if (!finalText.trim()) {
        attemptNotes.push(`${model}:EMPTY_AFTER_TRANSFORM`);
        continue;
      }
      if (/[\u0600-\u06FF]/.test(userContent) && containsForeignScriptLeakage(finalText)) {
        attemptNotes.push(`${model}:FOREIGN_SCRIPT_LEAKAGE`);
        continue;
      }
      if (jsonMode && !extractJsonSafe(finalText)) {
        attemptNotes.push(`${model}:INVALID_JSON`);
        continue;
      }
      if (typeof validateTextFn === 'function' && !validateTextFn(finalText)) {
        attemptNotes.push(`${model}:SCHEMA_VALIDATION_REJECTED`);
        continue;
      }

      const latencyMs = Date.now() - t0;
      const promptTokens = Number(data?.usage?.prompt_tokens || 0);
      const completionTokens = Number(data?.usage?.completion_tokens || 0);
      const totalTokens = Number(data?.usage?.total_tokens || (promptTokens + completionTokens));

      await recordAuthorizedTransportReceipt({
        provider: 'openrouter_deepseek_free',
        model,
        status: resp.status,
        elapsedMs: latencyMs,
        error: null,
        cost: 'REPORTED_ZERO',
        quota: 'ACCEPTED',
      });

      setDiag({ attempts: attemptNotes, succeeded_model: model, channel_id: channelId, employee_id: employeeId, capability });
      return {
        ok: true,
        text: finalText,
        provider: 'openrouter_deepseek_free',
        model,
        returned_model: returnedModel,
        latency_ms: latencyMs,
        cost_usd: 0,
        provider_response: {
          provider: 'openrouter_deepseek_free',
          model,
          response_id: responseId,
          finish_reason: 'STOP',
          provider_returned: true,
          usage: {
            input_tokens: promptTokens,
            output_tokens: completionTokens,
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: totalTokens,
            cost_usd: 0,
            cost_evidence_source: 'OPENROUTER_FREE_TIER',
          },
        },
      };
    } catch (err) {
      attemptNotes.push(`${model}:${err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'TIMEOUT' : 'NET_ERR'}`);
    }
  }

  setDiag({ attempts: attemptNotes, exhausted: true, channel_id: channelId, employee_id: employeeId, capability });
  return null;
}
