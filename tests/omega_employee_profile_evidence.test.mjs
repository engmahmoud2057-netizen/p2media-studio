import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { CREATOR_AGENTS_10 } from '../functions/_creator-core.js';
import { buildEmployeeIntelligenceProfiles } from '../functions/_omega-continuous-assurance.js';

test('all 15 employee profiles use canonical names and roles; simulations do not count as live performance', async () => {
  const sql = new DatabaseSync(':memory:');
  const db = { prepare(statement) { return { bind(...args) { return { async all() {
    return { results: sql.prepare(statement).all(...args) };
  } }; } }; } };
  try {
    sql.exec(`
      CREATE TABLE omega_execution_traces (
        employee_id, execution_id, channel_id, provenance_class, retrieved_knowledge_ids_json,
        intelligence_changed_decision, observed_outcome, resource_consumption_json,
        actual_model_and_provider_json, created_at
      );
      CREATE TABLE omega_fractal_skill_nodes (owner_agent_id, id, skill_key, status, channel_scope);
      CREATE TABLE omega_synapse_transfers (source_agent_id, target_agent_id, status, target_channel_id);
      CREATE TABLE omega_learning_proof_chains
        (employee_id, learning_status, counted_as_intelligence_improvement, independent_eval_result_json, channel_id);
    `);
    const put = sql.prepare('INSERT INTO omega_execution_traces VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    put.run('AGT-04', 'fixture', 'test-a', 'SIMULATION', '["not-live"]',
      1, 'ERROR_FIXTURE', '{"llm_calls":30}', '{}', '2026-12-11');
    put.run('AGT-03', 'fixture-live-envelope', 'test-a', 'LIVE_OMEGA', '["example"]',
      1, 'SUCCESS', '{"llm_calls":2}', '{"provider_returned":true,"provider":"fixture","model":"fixture-model","response_id":"fixture-receipt"}', '2026-12-11');

    const same = await buildEmployeeIntelligenceProfiles(db, { channelId: 'test-a' });
    const other = await buildEmployeeIntelligenceProfiles(db, { channelId: 'test-b' });
    assert.equal(same.employee_count, 16);
    assert.equal(other.employee_count, 16);
    assert.equal(same.fictional_iq_scores_present, false);
    for (const [index, emp] of CREATOR_AGENTS_10.entries()) {
      assert.equal(same.profiles[index].employee_id, emp.id);
      assert.equal(same.profiles[index].name_ar, emp.name_ar);
      assert.equal(same.profiles[index].role_ar, emp.role_ar);
      assert.equal(other.profiles[index].evidence_status, 'INSUFFICIENT_EVIDENCE');
      assert.equal(other.profiles[index].resource_efficiency, null);
    }
    const fake = same.profiles.find(x => x.employee_id === 'AGT-04');
    assert.equal(fake.evidence_status, 'INSUFFICIENT_EVIDENCE');
    assert.equal(fake.applied_knowledge_count, 0);
    assert.equal(fake.repeated_errors_count, 0);
    assert.equal(fake.resource_efficiency, null);
    const admitted = same.profiles.find(x => x.employee_id === 'AGT-03');
    assert.equal(admitted.evidence_status, 'EVIDENCE_BACKED');
    assert.equal(admitted.applied_knowledge_count, 1);
    assert.equal(admitted.useful_contributions_count, 1);
    assert.equal(admitted.resource_efficiency, 0.5);
  } finally {
    sql.close();
  }
});

test('memory lookup resolves typed sources, distinguishes uncertain summaries and rejects other channels',async()=>{
  const {checkMemoryReferences}=await import('../functions/_omega-continuous-assurance.js');
  const sql=new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE employee_individual_memory(id,channel_id); INSERT INTO employee_individual_memory VALUES ('m','a'),('private','b')");
  const db={prepare:q=>({bind:(...args)=>({all:async()=>({results:sql.prepare(q).all(...args)})})})};
  assert.equal(await checkMemoryReferences(db,'a',['mem:m']),'PASS');
  assert.equal(await checkMemoryReferences(db,'a',['mem:private']),'FAIL');
  assert.equal(await checkMemoryReferences(db,'a',['mem:m','psych:AGT-16:s3:c8']),'INSUFFICIENT_EVIDENCE');
  sql.close();
});
