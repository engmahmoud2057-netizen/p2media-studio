import { INDEPENDENT_EVIDENCE_CLASS, hashEvidenceText } from '../../functions/_omega-independent-evidence.js';

// Cryptographic test input only; NOT live observations or a provisioned evaluator.
export async function makeIndependentEvaluationFixture() {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const env = { P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', keys.publicKey)) };
  return { env, async attest(fields, alter = x => x) {
    const cases = await Promise.all([1, 2].map(async i => ({
      case_sha256: await hashEvidenceText(`case-${i}`),
      before: { provider: 'fixture', model: 'fixture', provider_receipt: `before-${i}`, output_sha256: await hashEvidenceText(`before-${i}`), passed: false, llm_calls: 1, output_tokens: 8 },
      after: { provider: 'fixture', model: 'fixture', provider_receipt: `after-${i}`, output_sha256: await hashEvidenceText(`after-${i}`), passed: true, llm_calls: 1, output_tokens: 8 },
    })));
    const doc = alter({ schema: INDEPENDENT_EVIDENCE_CLASS, environment: 'OFFLINE_FIXTURE',
      evaluator_agent_id: 'AGT-13', unseen: true, safety_pass: true, additional_spend_usd: 0,
      frozen_at: '2026-01-01T00:00:00Z', started_at: '2026-01-01T00:00:01Z', evaluated_at: '2026-01-01T00:00:02Z',
      protected_set_sha256: await hashEvidenceText(cases.map(c => c.case_sha256).sort().join('\n')),
      rubric_sha256: await hashEvidenceText('versioned fixture rubric'),
      resource_ceiling: { llm_calls: 1, max_output_tokens: 64 }, provider: 'fixture', model: 'fixture', cases, ...fields });
    const bytes = Buffer.from(JSON.stringify(doc));
    return { receipt: bytes.toString('base64url'),
      signature: Buffer.from(await crypto.subtle.sign('Ed25519', keys.privateKey, bytes)).toString('base64url') };
  } };
}

export async function strategyFixtureFields(champion, challenger, baseline, candidate) {
  return { purpose: 'strategy_comparison', channel_id: challenger.channel_id,
    subject_agent_id: challenger.agent_id, champion_strategy_id: champion.id,
    challenger_strategy_id: challenger.id,
    baseline_sha256: await hashEvidenceText(JSON.stringify(baseline)),
    candidate_sha256: await hashEvidenceText(JSON.stringify(candidate)) };
}
