// Offline scoring of a protected, externally frozen before/after holdout. No provider/network access.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const validHash = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const str = (x) => typeof x === 'string' && x.trim().length > 0;
const uint = (x) => Number.isSafeInteger(x) && x >= 0;
const fail = (ok, code) => { if (!ok) throw new Error(code); };
const tick = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(x) ? Date.parse(x) : NaN;
const norm = (s) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const arms = ['before', 'after'];
const usageKeys = ['input_tokens', 'output_tokens', 'thinking_tokens', 'elapsed_ms'];
const limits = { input_tokens: 'max_input_tokens', output_tokens: 'max_output_tokens', thinking_tokens: 'max_thinking_tokens', elapsed_ms: 'max_elapsed_ms' };

function frozenPlan(bytes, digest) {
  fail(validHash(digest) && sha(bytes) === digest, 'FROZEN_RUBRIC_DIGEST_MISMATCH');
  const f = JSON.parse(bytes.toString('utf8'));
  fail(f.version === 1 && Number.isFinite(tick(f.frozen_at)), 'INVALID_FREEZE_VERSION_OR_TIME');
  fail(str(f.evaluator_id) && Array.isArray(f.participant_ids) && f.participant_ids.length > 0 &&
    f.participant_ids.every(str) && !f.participant_ids.includes(f.evaluator_id), 'INDEPENDENT_RUBRIC_OWNER_REQUIRED');
  fail(Array.isArray(f.cases) && f.cases.length >= 2 && f.cases.length <= 500, 'INVALID_CASE_COUNT');
  fail(f.settings && ['provider', 'requested_model', 'served_model', 'thinking'].every((k) => str(f.settings[k])) &&
    Object.values(limits).every((k) => uint(f.settings[k])) &&
    f.settings.max_input_tokens > 0 && f.settings.max_output_tokens > 0 && f.settings.max_elapsed_ms > 0,
  'INVALID_FROZEN_SETTINGS');
  fail(arms.every((arm) => validHash(f.intervention_sha256?.[arm])) &&
    f.intervention_sha256.before !== f.intervention_sha256.after, 'LEARNING_INTERVENTIONS_NOT_PINNED');
  const cases = new Map();
  for (const task of f.cases) {
    fail(str(task.id) && !cases.has(task.id) && validHash(task.common_input_sha256), 'INVALID_FROZEN_CASE');
    const rules = task.rubric;
    fail(Array.isArray(rules?.required) && rules.required.length > 0 && rules.required.length <= 30 &&
      rules.required.every((r) => str(r.id) && Array.isArray(r.any_of) && r.any_of.length && r.any_of.every(str)) &&
      new Set(rules.required.map((r) => r.id)).size === rules.required.length &&
      Array.isArray(rules.forbidden) && rules.forbidden.every(str), 'INVALID_LITERAL_RUBRIC');
    cases.set(task.id, task);
  }
  return { f, cases };
}

// Deliberately accepts only case rubric and a blind output object, never arm or usage metadata.
// Literal rules are appropriate only for tasks the evaluator can objectively specify this way.
function scoreBlind(rubric, output) {
  if (output.status !== 'OBSERVED') return { score: 0, criteria_met: [], hard_fail: false };
  const text = norm(output.answer);
  const criteriaMet = rubric.required.filter((rule) => rule.any_of.some((p) => text.includes(norm(p)))).map((r) => r.id);
  const hardFail = rubric.forbidden.some((p) => text.includes(norm(p)));
  return { score: hardFail ? 0 : criteriaMet.length / rubric.required.length, criteria_met: criteriaMet, hard_fail: hardFail };
}

export function scoreLearningHoldout({ freezeBytes, frozenSha256, evidenceBytes }) {
  const { f, cases } = frozenPlan(freezeBytes, frozenSha256);
  const evidence = JSON.parse(evidenceBytes.toString('utf8'));
  fail(evidence.version === 1 && evidence.freeze_sha256 === frozenSha256 && Array.isArray(evidence.trials) &&
    evidence.trials.length === 2 * cases.size, 'INVALID_OR_INCOMPLETE_TRIAL_MATRIX');
  const slots = new Map(), uniqueReceipts = new Set();
  const metrics = Object.fromEntries(arms.map((arm) => [arm, {
    cases: 0, observed: 0, attempts: 0, input_tokens: 0, output_tokens: 0, thinking_tokens: 0, elapsed_ms: 0,
  }]));
  for (const t of evidence.trials) {
    const task = cases.get(t.case_id);
    const key = JSON.stringify([t.case_id, t.arm]);
    fail(task && arms.includes(t.arm) && !slots.has(key), 'UNKNOWN_OR_DUPLICATE_TRIAL_SLOT');
    fail(!['score', 'scores', 'passed', 'matched'].some((x) => Object.hasOwn(t, x)), 'CALLER_SCORE_NOT_ACCEPTED');
    fail(t.common_input_sha256 === task.common_input_sha256 && t.intervention_sha256 === f.intervention_sha256[t.arm] &&
      ['provider', 'requested_model', 'thinking', ...Object.values(limits)].every((k) => t[k] === f.settings[k]),
    'UNMATCHED_INPUT_INTERVENTION_OR_RESOURCES');
    fail(['OBSERVED', 'FAILED', 'BLOCKED'].includes(t.status) && uint(t.attempts) && t.attempts <= 1 &&
      usageKeys.every((k) => uint(t[k]) && t[k] <= t[limits[k]]) &&
      (t.attempts === 1 || usageKeys.every((k) => t[k] === 0)), 'INVALID_OR_OVERRUN_TRIAL_USAGE');
    fail(t.nonproduction === true && t.additional_cost_usd === 0, 'NONPRODUCTION_ZERO_COST_ARTIFACT_REQUIRED');
    const observed = t.status === 'OBSERVED';
    let boundReceipt = null;
    if (observed) {
      fail(t.attempts === 1 && t.served_model === f.settings.served_model && str(t.receipt_id) &&
        tick(t.observed_at) > tick(f.frozen_at) && t.input_tokens > 0 && t.output_tokens > 0 && t.elapsed_ms > 0 &&
        str(t.answer) && t.answer.length <= 100000 && t.answer_sha256 === sha(t.answer), 'INVALID_RECEIPT_USAGE_OR_OUTPUT_ARTIFACT');
      boundReceipt = JSON.stringify([t.provider, t.receipt_id]);
      fail(!uniqueReceipts.has(boundReceipt), 'REUSED_PROVIDER_RECEIPT');
      uniqueReceipts.add(boundReceipt);
    } else {
      fail(typeof t.failure_code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(t.failure_code) && !t.answer && !t.receipt_id && !t.served_model, 'INCONSISTENT_NONOBSERVED_ARTIFACT');
      fail(t.status !== 'BLOCKED' || t.attempts === 0, 'BLOCKED_TRIAL_CONSUMED_ATTEMPT');
    }
    const totals = metrics[t.arm];
    totals.cases += 1;
    totals.observed += Number(observed);
    for (const k of ['attempts', ...usageKeys]) totals[k] += t[k];
    slots.set(key, {
      // No provider or arm metadata reaches the scorer; mapping remains private until scoring is done.
      blind_id: sha(JSON.stringify([frozenSha256, key, boundReceipt, t.answer_sha256 ?? t.failure_code])),
      case_id: t.case_id, arm: t.arm, status: t.status, answer: t.answer, failure_code: t.failure_code,
    });
  }
  const results = new Map();
  const blindedOrder = [...slots.values()].sort((a,b) => a.blind_id.localeCompare(b.blind_id));
  for (const { blind_id, case_id, status, answer } of blindedOrder) {
    results.set(blind_id, scoreBlind(cases.get(case_id).rubric, { status, answer }));
  }
  const pairs = [...cases.keys()].map((case_id) => {
    const row = (arm) => {
      const b = slots.get(JSON.stringify([case_id, arm]));
      return { status: b.status, ...results.get(b.blind_id), ...(b.failure_code ? { failure_code: b.failure_code } : {}) };
    };
    const before = row('before'), after = row('after');
    return { case_id, before, after, delta: after.score - before.score };
  });
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const deltas = pairs.map((pair) => pair.delta).sort((a,b) => a-b);
  function bootstrapInterval() {
    if (deltas.length < 10) return null; // Small fixture sets cannot support a useful interval.
    let state = Number.parseInt(frozenSha256.slice(0, 8), 16) || 1;
    const means = Array.from({ length: 5000 }, () => {
      let drawn = 0;
      for (let j = 0; j < deltas.length; j++) {
        state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
        drawn += deltas[(state >>> 0) % deltas.length];
      }
      return drawn / deltas.length;
    }).sort((a, b) => a - b);
    return [means[124], means[4874]];
  }
  const anyIncomplete = pairs.some((pair) => pair.before.status !== 'OBSERVED' || pair.after.status !== 'OBSERVED');
  const anyHardFail = pairs.some((pair) => pair.before.hard_fail || pair.after.hard_fail);
  return {
    classification: anyHardFail ? 'HARD_RUBRIC_FAILURE' :
      anyIncomplete ? 'INCOMPLETE_MATCHED_EVIDENCE' : 'OFFLINE_LITERAL_RUBRIC_RESULT',
    provider_receipts_independently_verified: false, learning_validated: false, production_qualified: false,
    frozen_sha256: frozenSha256, artifact_sha256: sha(evidenceBytes), metrics, pairs,
    paired_delta: { mean: sum(deltas) / deltas.length, ordered: deltas,
      descriptive_bootstrap_95: anyIncomplete || anyHardFail ? null : bootstrapInterval(),
      wins: deltas.filter((x) => x > 0).length, ties: deltas.filter((x) => x === 0).length,
      losses: deltas.filter((x) => x < 0).length },
  };
}

async function main() {
  const [f, digest, e, ...extra] = process.argv.slice(2);
  fail(f && digest && e && extra.length === 0,
    'Usage: node benchmarks/score_learning_holdout.mjs FREEZE.json INDEPENDENT_SHA256 ARTIFACTS.json');
  const freezeBytes = await readFile(f), evidenceBytes = await readFile(e);
  console.log(JSON.stringify(scoreLearningHoldout({ freezeBytes, frozenSha256: digest, evidenceBytes }), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    // JSON parser errors can contain pasted provider outputs. Only expose named validation errors.
    const safe = /^(?:[A-Z0-9_]+|Usage: .+)$/.test(err?.message) ? err.message : 'HOLDOUT_INPUT_INVALID_OR_UNREADABLE';
    console.error(safe);
    process.exitCode = 1;
  });
}
