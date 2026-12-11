import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';

test('independent evaluation derives measured effect from signed, paired and comparable observations', async () => {
  const fixture = await makeIndependentEvaluationFixture();
  const scope = { subject_agent_id: 'AGT-04', channel_id: 'active', purpose: 'learning_transfer' };
  const good = await fixture.attest(scope, doc => ({ ...doc, measured_delta_pp: 17 }));
  const verified = await verifyIndependentExecution(fixture.env, good, scope);
  assert.equal(verified.before, 0);
  assert.equal(verified.after, 1);
  assert.equal(verified.delta_pp, 100);
  assert.equal(await verifyIndependentExecution(fixture.env, good, { ...scope, channel_id: 'other' }), null);
  assert.equal(await verifyIndependentExecution({ ...fixture.env, CF_PAGES_COMMIT_SHA: 'production-sha' }, good, scope), null);
  assert.equal(await verifyIndependentExecution(fixture.env, { ...good, signature: 'A'.repeat(86) }, scope), null);
  for (const alter of [
    doc => ({ ...doc, evaluator_agent_id: 'AGT-04' }),
    doc => ({ ...doc, unseen: false }),
    doc => ({ ...doc, additional_spend_usd: 1 }),
    doc => ({ ...doc, cases: [{ ...doc.cases[0], before: null }, doc.cases[1]] }),
    doc => ({ ...doc, cases: [{ ...doc.cases[0], after: { ...doc.cases[0].after, model: 'different' } }, doc.cases[1]] }),
    doc => ({ ...doc, cases: [{ ...doc.cases[0], after: { ...doc.cases[0].after, provider_receipt: doc.cases[0].before.provider_receipt } }, doc.cases[1]] }),
    doc => ({ ...doc, protected_set_sha256: '0'.repeat(64) }),
  ]) assert.equal(await verifyIndependentExecution(fixture.env, await fixture.attest(scope, alter), scope), null);
});
