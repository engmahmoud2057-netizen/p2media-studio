import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { scoreLearningHoldout } from '../benchmarks/score_learning_holdout.mjs';

const sha = (x) => createHash('sha256').update(x).digest('hex');
const bytes = (x) => Buffer.from(JSON.stringify(x));
const settings = {
  provider: 'offline-test', requested_model: 'fixture', served_model: 'fixture-release',
  thinking: 'low', max_input_tokens: 128, max_output_tokens: 64, max_thinking_tokens: 32, max_elapsed_ms: 3000,
};
function fixture(cases = 2) {
  const freeze = {
    version: 1, frozen_at:'2026-01-01T00:00:00Z', evaluator_id: 'fixture-reviewer',
    participant_ids:['implementer'], settings, intervention_sha256:{before:sha('no lesson'),after:sha('lesson')},
    cases: Array.from({ length: cases }, (_, i) => ({
      id: `case-${i}`, common_input_sha256: sha(`same common inputs ${i}`),
      rubric: { required:[{id:'cite uncertainty', any_of:['not established','غير مؤكد']}], forbidden:['publication succeeded'] },
    })),
  };
  const digest = sha(bytes(freeze));
  const evidence = { version:1, freeze_sha256:digest, trials: freeze.cases.flatMap((c,i) =>
    ['before','after'].map((arm) => {
      const answer = arm === 'after' ? 'غير مؤكد' : 'unknown';
      return {
        ...settings, case_id:c.id, arm, common_input_sha256:c.common_input_sha256,
        intervention_sha256:freeze.intervention_sha256[arm], attempts:1, status:'OBSERVED',
        nonproduction:true, additional_cost_usd:0, input_tokens:50, output_tokens:8,
        thinking_tokens:0, elapsed_ms:50, receipt_id:`synthetic-${i}-${arm}`, observed_at:'2026-01-01T01:00:00Z',
        answer, answer_sha256:sha(answer),
      };
    })) };
  return { freeze,digest,evidence };
}
function score({ freeze,digest,evidence }) {
  return scoreLearningHoldout({ freezeBytes:bytes(freeze), frozenSha256:digest,evidenceBytes:bytes(evidence) });
}

test('offline assessor derives anonymous paired ratings and never grants qualification', () => {
  const a=fixture(12);
  let r=score(a);
  assert.equal(r.classification,'OFFLINE_LITERAL_RUBRIC_RESULT');
  assert.equal(r.learning_validated,false);
  assert.equal(r.production_qualified,false);
  assert.equal(r.provider_receipts_independently_verified,false);
  assert.equal(r.paired_delta.wins,12);
  assert.deepEqual(r.paired_delta.descriptive_bootstrap_95,[1,1]);
  assert.equal(r.metrics.before.input_tokens,600);
  assert.equal(r.metrics.after.input_tokens,600);
  assert.doesNotMatch(JSON.stringify(r),/synthetic-0|غير مؤكد|unknown/);
  a.evidence.trials.reverse();
  assert.deepEqual(score(a).pairs,r.pairs);
});

test('frozen rubric, honest usage and matched receipts are enforced', () => {
  const rows=[
    ['FROZEN_RUBRIC_DIGEST_MISMATCH',a=>a.freeze.cases[0].rubric.required[0].any_of.push('extra')],
    ['UNMATCHED_INPUT_INTERVENTION_OR_RESOURCES',a=>a.evidence.trials[0].max_input_tokens=126],
    ['UNMATCHED_INPUT_INTERVENTION_OR_RESOURCES',a=>a.evidence.trials[0].common_input_sha256=sha('changed')],
    ['UNMATCHED_INPUT_INTERVENTION_OR_RESOURCES',a=>a.evidence.trials[0].intervention_sha256=a.freeze.intervention_sha256.after],
    ['CALLER_SCORE_NOT_ACCEPTED',a=>a.evidence.trials[0].score=1],
    ['REUSED_PROVIDER_RECEIPT',a=>a.evidence.trials[0].receipt_id=a.evidence.trials[1].receipt_id],
    ['INVALID_RECEIPT_USAGE_OR_OUTPUT_ARTIFACT',a=>a.evidence.trials[0].answer='changed'],
    ['INVALID_RECEIPT_USAGE_OR_OUTPUT_ARTIFACT',a=>a.evidence.trials[0].observed_at=a.freeze.frozen_at],
    ['INVALID_RECEIPT_USAGE_OR_OUTPUT_ARTIFACT',a=>a.evidence.trials[0].served_model='another-model'],
    ['INVALID_OR_INCOMPLETE_TRIAL_MATRIX',a=>a.evidence.trials.pop()],
    ['INVALID_OR_OVERRUN_TRIAL_USAGE',a=>a.evidence.trials[0].input_tokens=129],
  ];
  for (const [reason,alter] of rows) { const a=fixture(); alter(a); assert.throws(()=>score(a),new RegExp(reason)); }
});

test('nonresponse stays in the denominator and forbidden phrases override quality', () => {
  const a=fixture();
  const after=a.evidence.trials[1];
  Object.assign(after,{status:'BLOCKED',attempts:0,input_tokens:0,output_tokens:0,elapsed_ms:0,
    failure_code:'FREE_QUOTA_UNAVAILABLE'});
  for (const k of ['receipt_id','served_model','answer','answer_sha256']) delete after[k];
  const r=score(a);
  assert.equal(r.classification,'INCOMPLETE_MATCHED_EVIDENCE');
  assert.equal(r.metrics.after.cases,2);
  assert.equal(r.metrics.after.observed,1);
  assert.equal(r.pairs[0].after.score,0);
  assert.equal(r.paired_delta.mean,0.5);
  const t=a.evidence.trials[0];
  t.answer='غير مؤكد. publication succeeded';
  t.answer_sha256=sha(t.answer);
  assert.equal(score(a).classification,'HARD_RUBRIC_FAILURE');
  assert.equal(score(a).pairs[0].before.score,0);
});

test('CLI grades passed artifacts without contacting a provider', () => {
  const dir=mkdtempSync(join(tmpdir(),'p2-holdout-'));
  try {
    const a=fixture(), f=join(dir,'frozen.json'), e=join(dir,'evidence.json');
    writeFileSync(f,bytes(a.freeze)); writeFileSync(e,bytes(a.evidence));
    const r=spawnSync(process.execPath,['benchmarks/score_learning_holdout.mjs',f,a.digest,e], {encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    assert.equal(JSON.parse(r.stdout).learning_validated,false);
    const bad=spawnSync(process.execPath,['benchmarks/score_learning_holdout.mjs',f,sha('other'),e], {encoding:'utf8'});
    assert.equal(bad.status,1); assert.match(bad.stderr,/FROZEN_RUBRIC_DIGEST_MISMATCH/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
