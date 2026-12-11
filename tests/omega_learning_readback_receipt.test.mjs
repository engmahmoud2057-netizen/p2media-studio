import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmployeeIntelligenceProfiles } from '../functions/_omega-continuous-assurance.js';
import { INDEPENDENT_EVIDENCE_CLASS } from '../functions/_omega-independent-evidence.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';

test('offline receipt verification fixture: profile rejects unsigned, fixture, stale and mismatched results and deduplicates matching proof', async () => {
  const signer = await makeIndependentEvaluationFixture();
  const channelId = 'tamanina_space', sha = 'a'.repeat(40);
  const env = {...signer.env, P2MEDIA_RUNTIME_ENV:'production', CF_PAGES_COMMIT_SHA:sha};
  const fields = {purpose:'learning_transfer', environment:'PRODUCTION', deployment_sha:sha,
    channel_id:channelId, subject_agent_id:'AGT-03', application_task_id:'task', retrieval_trace_id:'trace',
    validated_knowledge_id:'knowledge', previous_experience_id:'experience'};
  const row = {id:'chain', learning_status:'SUCCESSFUL', counted_as_intelligence_improvement:1,
    employee_id:'AGT-03', new_application_task_id:'task', later_retrieval_trace_id:'trace',
    validated_knowledge_id:'knowledge', previous_experience_id:'experience',
    independent_eval_result_json:JSON.stringify({provenance_class:INDEPENDENT_EVIDENCE_CLASS, evidence_id:'ledger', metric_after:1})};
  let evidence = null;
  const db = {prepare(sql) { return {bind(...args) { return {
    async all() { return {results:sql.includes('omega_learning_proof_chains') ? [row,{...row,id:'duplicate-chain'}] : []}; },
    async first() {
      assert.match(sql,/source_type = 'omega_independent_heldout_eval'/);
      assert.deepEqual(args,['ledger',channelId]);
      return evidence && {provenance_json:JSON.stringify(evidence)};
    },
  }; }}; }};
  async function count(input = env) {
    const r = await buildEmployeeIntelligenceProfiles(db,{channelId,env:input});
    assert.equal(r.employee_count,15);
    return r.profiles.find(p=>p.employee_id==='AGT-03').independent_evaluations_count;
  }
  assert.equal(await count(),0);
  for (const changes of [{environment:'OFFLINE_FIXTURE'}, {deployment_sha:'b'.repeat(40)}, {application_task_id:'other'}, {channel_id:'p2tech_yt'}]) {
    evidence = await signer.attest({...fields,...changes});
    assert.equal(await count(),0);
  }
  evidence = await signer.attest(fields);
  assert.equal(await count({}),0);
  assert.equal(await count(),1);
});
