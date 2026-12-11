import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/omega-control.js';
import { recordLearningProofChain } from '../functions/_omega-live-orchestrator.js';
import { verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { readTrustedSynapseScope } from '../functions/_omega-synapse-layer.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';

test('isolated learning chain preserves candidate and does not promote a signed offline evaluation', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    for (const name of ['0010_omega_phase1_foundation', '0011_omega_phase2_collective_brain',
      '0018_omega_phase10_synapse', '0021_omega_intelligence_proof']) {
      sql.exec(readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8'));
    }
    const DB = {
      prepare(text) {
        const q = sql.prepare(text);
        const bind = (...args) => ({
          first: async () => q.get(...args) ?? null,
          all: async () => ({ results: q.all(...args) }),
          run: async () => ({ success: true, meta: { changes: q.run(...args).changes } }),
        });
        return { ...bind(), bind };
      },
      batch: async stmts => Promise.all(stmts.map(s => s.run())),
    };
    const channel = 'isolated_learning';
    const fixture = await makeIndependentEvaluationFixture();
    const env = { ...fixture.env, DB, FOUNDER_AUTH_TOKEN: 'fixture-founder', P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_FF_OMEGA_SYNAPSE: 'true' };
    const ledger = sql.prepare(`INSERT INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, provenance_json, evidence_hash, measured_at, created_at)
      VALUES (?,?,'fixture',?,'fixture',?,'fixture',?,?)`);
    const addEvidence = (id, source, value, at) => ledger.run(id, channel, source, JSON.stringify(value), at, at);
    addEvidence('observation', 'isolated_observation', { test_fixture: true }, '2025-12-29T00:00:00Z');
    const submit = body => onRequest({ env, request: new Request('https://isolated.invalid/api/omega-control', {
      method: 'POST', headers: { 'x-founder-token': 'fixture-founder' }, body: JSON.stringify({ channel_id: channel, ...body }),
    }) });
    const stage = await submit({ action: 'stage_synapse_candidate', source_agent_id: 'AGT-12', target_agent_id: 'AGT-04',
      transfer_principle_ar: 'استخدم الاختبار فقط', experience_input: { supporting_evidence_ids: ['observation'],
        problem_context_ar: 'مسألة تجريبية', successful_solution_ar: 'حل تجريبي',
        uncertainty_ar: 'نتيجة حقيقية غير متاحة', generalizable_principles: ['مبدأ تجريبي'],
        applicable_conditions: ['وضع تجريبي'], limitations_counterexamples: ['ليست نتيجة تشغيلية'],
        independently_verified: true } });
    assert.equal(stage.status, 200);
    const candidate = await stage.json();
    assert.equal(candidate.transfer_status, 'PENDING_INDEPENDENT_EVAL');
    const scope = { purpose: 'learning_transfer', channel_id: channel, subject_agent_id: 'AGT-04',
      application_task_id: 'task', retrieval_trace_id: 'trace', validated_knowledge_id: 'knowledge',
      previous_experience_id: candidate.experience_id };
    const receipt = await fixture.attest(scope);
    const acceptedAsFixture = await verifyIndependentExecution(env, receipt, scope);
    assert.equal(acceptedAsFixture.doc.environment, 'OFFLINE_FIXTURE');
    assert.equal(await verifyIndependentExecution(env, receipt, { ...scope, environment: 'PRODUCTION' }), null);
    assert.equal(await verifyIndependentExecution(env, receipt, { ...scope, channel_id: 'foreign' }), null);
    addEvidence('signed-fixture', 'omega_independent_heldout_eval', receipt, '2026-01-01T00:00:03Z');
    addEvidence('unsigned-fixture', 'omega_independent_heldout_eval',
      { ...receipt, signature: 'A'.repeat(86) }, '2026-01-01T00:00:03Z');
    const input = { env, channelId: channel, employeeId: scope.subject_agent_id, previousExperienceId: candidate.experience_id,
      supportingEvidenceId: 'observation', validatedKnowledgeId: 'knowledge', laterRetrievalTraceId: 'trace',
      newApplicationTaskId: 'task', learningStatus: 'SUCCESSFUL' };
    const unchanged = () => sql.prepare('SELECT status FROM omega_synapse_experiences WHERE id = ?').get(candidate.experience_id).status;
    const before = unchanged();
    for (const independentEvalEvidenceId of ['signed-fixture', 'unsigned-fixture', 'missing']) {
      const result = await recordLearningProofChain(DB, { ...input, independentEvalEvidenceId });
      assert.equal(result.learning_status, 'PENDING');
      assert.equal(result.counted_as_intelligence_improvement, false);
    }
    assert.equal(before, 'CANDIDATE');
    assert.equal(unchanged(), before);
    assert.deepEqual((await readTrustedSynapseScope(DB, { channelId: channel })).experiences, []);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_synapse_playbooks').get().n, 0);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM omega_synapse_transfers WHERE status='PENDING_INDEPENDENT_EVAL'").get().n, 1);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_learning_proof_chains WHERE counted_as_intelligence_improvement <> 0 OR independent_eval_result_json IS NOT NULL').get().n, 0);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_learning_proof_chains').get().n, 3);
  } finally { sql.close(); }
});
