import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTelegramCognitiveVerification } from '../functions/api/telegram.js';

function makeValidGeminiResult() {
  const directorRes = {
    employee_id: 'AGT-10',
    employee_name_ar: 'طارق',
    specialist_id: 'AGT-10',
    trace_id: 'OMG-TRC-B164EA5A',
    execution_kind: 'LLM_EXECUTION',
    observed_outcome: 'MODEL_REPLY_PREPARED',
    provider: 'google_gemini',
    model: 'gemini-3-flash-preview',
    response_id: 'Tmgha4q7GLr6-sAPoKe3MQ',
    fallback_reason: null,
    failover_triggered: false,
    failover_reason: null,
    cost_usd: 0,
    usage: { promptTokenCount: 3755, candidatesTokenCount: 161, totalTokenCount: 3916 },
    retrieved_knowledge_ids: ['MEM-TAMANINA-SACRED', 'MEM-TAMANINA-FREEDOM'],
    retrieved_memory_ids: ['MEM-TAMANINA-SACRED', 'MEM-TAMANINA-FREEDOM'],
    reply_ar: 'معاك طارق (AGT-10)\nقناة طمأنينة تعمل في وضع LIVE_ADAPTIVE مع الالتزام الكامل بضوابط النص القرآني الموثّق.\n\n🧬 [OMEGA 11.0 | LIVE_ADAPTIVE | ch:tamanina_space(ACTIVE) | OMG-TRC-B164EA5A (VERIFIED) | gemini-3-flash-preview | AGT-10:طارق | omega_foundation | READ_ONLY]',
    telegram_delivery: { ok: true, status: 'SENT_VERIFIED', message_id: 759 },
    generated_reply_accepted: true,
    model_verified: true,
  };
  const traceRow = {
    execution_id: 'OMG-TRC-B164EA5A',
    employee_id: 'AGT-10',
    actual_model_and_provider_json: JSON.stringify({
      provider: 'google_gemini',
      model: 'gemini-3-flash-preview',
      response_id: 'Tmgha4q7GLr6-sAPoKe3MQ',
      provider_returned: true,
      execution_kind: 'LLM_EXECUTION',
      cost_usd: 0,
      failover_triggered: false,
    }),
    retrieved_knowledge_ids_json: JSON.stringify(['MEM-TAMANINA-SACRED', 'MEM-TAMANINA-FREEDOM']),
    final_decision_json: JSON.stringify({ generated_reply_accepted: true }),
    observed_outcome: 'MODEL_REPLY_PREPARED',
    fallback_reason: null,
  };
  return { directorRes, traceRow };
}

test('Regression OMG-TRC-95088AAF: BLOCKED + no_verified_model + provider none MUST NEVER pass even with HTTP 200 and Telegram delivery', () => {
  // Exact production false-positive payload from OMG-AUD-9A9AAB70 / OMG-TRC-95088AAF (message_id: 754)
  const failedDirectorRes = {
    employee_id: 'AGT-10',
    specialist_id: 'AGT-10',
    trace_id: 'OMG-TRC-95088AAF',
    execution_kind: 'BLOCKED',
    observed_outcome: 'DEGRADED:GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
    provider: null,
    model: null,
    response_id: null,
    fallback_reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
    failover_triggered: false,
    cost_usd: null,
    retrieved_knowledge_ids: [],
    reply_ar: 'معاك طارق (AGT-10)\nحاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد.\n\n🧬 [OMEGA 11.0 | LIVE_ADAPTIVE | ch:tamanina_space(ACTIVE) | OMG-TRC-95088AAF (BLOCKED) | no_verified_model | AGT-10:طارق | none | READ_ONLY]',
    telegram_delivery: { ok: true, status: 'SENT_VERIFIED', message_id: 754 },
    generated_reply_accepted: false,
    model_verified: false,
  };
  const failedTraceRow = {
    execution_id: 'OMG-TRC-95088AAF',
    employee_id: 'AGT-10',
    actual_model_and_provider_json: JSON.stringify({
      model: null,
      provider: null,
      llm_invoked: true,
      execution_kind: 'BLOCKED',
    }),
    retrieved_knowledge_ids_json: '[]',
    final_decision_json: JSON.stringify({
      checkpoint: 'AWAITING_QUALIFIED_REASONING',
      generated_reply_accepted: false,
    }),
    observed_outcome: 'DEGRADED:GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
    fallback_reason: 'GEMINI_QUOTA_CHECKPOINT_UNVERIFIED',
  };

  const verdict = evaluateTelegramCognitiveVerification(failedDirectorRes, failedTraceRow, {
    expectedProvider: 'google_gemini',
    expectedEmployeeId: 'AGT-10',
    expectedEmployeeNameAr: 'طارق',
    requireKnowledgeRetrieval: true,
    requireZeroCost: true,
  });

  assert.equal(verdict.ok, false);
  assert.ok(verdict.failures.includes('SYSTEM_FAILURE_OR_BLOCKED_MESSAGE_IN_REPLY'));
  assert.ok(verdict.failures.some((f) => f.startsWith('INVALID_OR_BLOCKED_EXECUTION_KIND:BLOCKED')));
  assert.ok(verdict.failures.some((f) => f.startsWith('DEGRADED_OR_MISSING_OUTCOME:DEGRADED:GEMINI_QUOTA_CHECKPOINT_UNVERIFIED')));
  assert.ok(verdict.failures.some((f) => f.startsWith('UNVERIFIED_OR_MISSING_PROVIDER')));
  assert.ok(verdict.failures.some((f) => f.startsWith('UNVERIFIED_OR_MISSING_MODEL')));
  assert.ok(verdict.failures.some((f) => f.startsWith('UNVERIFIED_PROVIDER_RECEIPT')));
  assert.ok(verdict.failures.includes('TRACE_PROVIDER_RETURNED_FALSE'));
  assert.ok(verdict.failures.includes('TRACE_GENERATED_REPLY_NOT_ACCEPTED'));
  assert.ok(verdict.failures.includes('DIRECTOR_MODEL_VERIFIED_FALSE'));
  assert.ok(verdict.failures.includes('NO_VERIFIED_KNOWLEDGE_OR_MEMORY_RETRIEVED'));
});

test('Strict fail-closed assertions reject missing trace, unverified model/provider, silent failover, non-zero cost, and missing knowledge', () => {
  // 1) Missing trace row even when directorRes claims success
  const { directorRes, traceRow } = makeValidGeminiResult();
  const noTrace = evaluateTelegramCognitiveVerification(directorRes, null, { expectedProvider: 'google_gemini' });
  assert.equal(noTrace.ok, false);
  assert.ok(noTrace.failures.includes('MISSING_PERSISTED_EXECUTION_TRACE'));

  // 2) Provider = none / Model = no_verified_model
  const badModel = makeValidGeminiResult();
  badModel.directorRes.model = 'no_verified_model';
  badModel.directorRes.provider = 'none';
  const rBadModel = evaluateTelegramCognitiveVerification(badModel.directorRes, badModel.traceRow);
  assert.equal(rBadModel.ok, false);
  assert.ok(rBadModel.failures.some((f) => f.startsWith('UNVERIFIED_OR_MISSING_PROVIDER')));
  assert.ok(rBadModel.failures.some((f) => f.startsWith('UNVERIFIED_OR_MISSING_MODEL')));

  // 3) Non-zero cost rejected
  const paid = makeValidGeminiResult();
  paid.directorRes.cost_usd = 0.01;
  const rPaid = evaluateTelegramCognitiveVerification(paid.directorRes, paid.traceRow, { requireZeroCost: true });
  assert.equal(rPaid.ok, false);
  assert.ok(rPaid.failures.some((f) => f.startsWith('NON_ZERO_OR_UNVERIFIED_COST')));

  // 4) Silent failover rejected when primary Gemini was required without failover
  const silentFb = makeValidGeminiResult();
  silentFb.directorRes.provider = 'sandbase_deepseek_free';
  silentFb.directorRes.model = 'deepseek/deepseek-v4.1-flash:free';
  silentFb.directorRes.execution_kind = 'QUALIFIED_FALLBACK';
  silentFb.directorRes.failover_triggered = true;
  silentFb.directorRes.failover_reason = 'GEMINI_HTTP_429';
  silentFb.traceRow.actual_model_and_provider_json = JSON.stringify({
    provider: 'sandbase_deepseek_free',
    model: 'deepseek/deepseek-v4.1-flash:free',
    response_id: 'Tmgha4q7GLr6-sAPoKe3MQ',
    provider_returned: true,
    execution_kind: 'QUALIFIED_FALLBACK',
    failover_triggered: true,
    failover_reason: 'GEMINI_HTTP_429',
    cost_usd: 0,
  });
  const rSilent = evaluateTelegramCognitiveVerification(silentFb.directorRes, silentFb.traceRow, {
    expectedProvider: 'google_gemini',
    allowFailover: false,
  });
  assert.equal(rSilent.ok, false);
  assert.ok(rSilent.failures.some((f) => f.startsWith('PROVIDER_EXPECTATION_MISMATCH')));
  assert.ok(rSilent.failures.some((f) => f.startsWith('UNEXPECTED_SILENT_FAILOVER')));

  // 5) Genuine controlled failover PASSES when requireFailover=true & expectedProvider=sandbase_deepseek_free
  const rValidFb = evaluateTelegramCognitiveVerification(silentFb.directorRes, silentFb.traceRow, {
    expectedProvider: 'sandbase_deepseek_free',
    expectedEmployeeId: 'AGT-10',
    expectedEmployeeNameAr: 'طارق',
    requireFailover: true,
    allowFailover: true,
    requireKnowledgeRetrieval: true,
    requireZeroCost: true,
  });
  assert.equal(rValidFb.ok, true, `Unexpected failures: ${rValidFb.failures.join(', ')}`);

  // 6) Genuine Gemini primary PASSES all strict assertions
  const valid = makeValidGeminiResult();
  const rValid = evaluateTelegramCognitiveVerification(valid.directorRes, valid.traceRow, {
    expectedProvider: 'google_gemini',
    expectedEmployeeId: 'AGT-10',
    expectedEmployeeNameAr: 'طارق',
    requireKnowledgeRetrieval: true,
    requireZeroCost: true,
  });
  assert.equal(rValid.ok, true, `Unexpected failures: ${rValid.failures.join(', ')}`);
  assert.deepEqual(rValid.verified_summary.retrieved_knowledge_ids, ['MEM-TAMANINA-SACRED', 'MEM-TAMANINA-FREEDOM']);
});
