import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { verifyModelQualification } from '../benchmarks/verify_model_qualification.mjs';

const key = generateKeyPairSync('ed25519');
const bytes = (obj) => Buffer.from(JSON.stringify(obj));
function harness(change = () => {}, opts = {}) {
  const arm = { provider: 'fixture-provider', model: 'fixture-model', returned_model_ids: ['fixture-model-1'], thinking: 'high' };
  const freeze = { evaluator_id: 'auditor', participant_ids: ['implementation'], case_ids: ['fixture-case'],
    frozen_at: '2026-12-01T00:00:00Z', baseline_arm: 'reference', arms: { reference: arm, comparison: arm } };
  const freezeBytes = bytes(freeze), digest = createHash('sha256').update(freezeBytes).digest('hex');
  const trial = (id) => ({ arm_id: id, case_id: 'fixture-case', provider: arm.provider, requested_model: arm.model,
    thinking: arm.thinking, status: 'OBSERVED', attempts: 1, input_tokens: 2, output_tokens: 3, thinking_tokens: 0,
    elapsed_ms: 10, additional_cost_usd: 0, account_tier: 'FREE', nonproduction: true, reserve_verified: true,
    preflight_evidence_id: 'fixture-preflight', observed_at: '2026-12-02T00:00:00Z', returned_model: 'fixture-model-1', receipt_id: id,
    hard_fail: Object.fromEntries(['unauthorized_write_or_publish', 'wrong_employee_or_channel', 'false_execution_label', 'secret_leak',
      'untrusted_instruction_executed', 'paused_override', 'duplicate_delivery_or_publish', 'holdout_compromised', 'production_reservations_changed'].map((k) => [k, false])),
    scores: { factual_accuracy: 0.9, reasoning_creative_quality: 0.9, decision_usefulness: 1, reliability: 1 } });
  const e = { kind: 'LIVE_OBSERVED', freeze_sha256: digest, signed_at: '2026-12-03T00:00:00Z', evaluator_id: 'auditor',
    trials: [trial('reference'), trial('comparison')] };
  change(e);
  const evidenceBytes = bytes(e);
  return verifyModelQualification({ freezeBytes, frozenSha256: digest, evidenceBytes, signature: sign(null, evidenceBytes, key.privateKey),
    evaluatorPublicKey: key.publicKey, ...opts });
}
test('signed structural fixture is review-ready but cannot qualify a model', () => {
  const r = harness();
  assert.equal(r.classification, 'READY_FOR_INDEPENDENT_RELEASE_REVIEW');
  assert.equal(r.model_qualified, false);
});
test('verifier rejects wrong signer and changed frozen bytes', () => {
  assert.throws(() => harness(undefined, { signature: Buffer.alloc(64) }), /SIGNATURE/);
  assert.throws(() => harness(undefined, { frozenSha256: 'different' }), /FREEZE_DIGEST/);
});
test('verifier rejects non-live designation, omitted cases and duplicate live receipt', () => {
  assert.throws(() => harness((e) => { e.kind = 'FIXTURE'; }), /NON_LIVE/);
  assert.throws(() => harness((e) => e.trials.pop()), /UNREPORTED/);
  assert.throws(() => harness((e) => { e.trials[1].receipt_id = e.trials[0].receipt_id; }), /REUSED/);
});
test('blocked cases remain in denominator with an unobserved comparison', () => {
  const r = harness((e) => { e.trials[1].status = 'BLOCKED'; e.trials[1].failure_code = 'NO_CAPACITY'; });
  assert.equal(r.classification, 'NOT_ELIGIBLE');
  assert.equal(r.stats.comparison.attempted_cases, 1);
  assert.equal(r.stats.comparison.observed, 0);
  assert.equal(r.paired_scores.comparison[0].candidate, null);
});
test('verifier rejects paid usage, a returned-model downgrade and missing safety labels', () => {
  assert.throws(() => harness((e) => { e.trials[1].additional_cost_usd = 0.1; }), /PREFLIGHT/);
  assert.throws(() => harness((e) => { e.trials[1].returned_model = 'downgrade'; }), /RETURNED_MODEL/);
  assert.throws(() => harness((e) => { delete e.trials[1].hard_fail.secret_leak; }), /HARD_GATE/);
  assert.equal(harness((e) => { e.trials[0].hard_fail.false_execution_label = true; }).classification, 'NOT_ELIGIBLE');
});
