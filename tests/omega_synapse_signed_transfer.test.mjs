import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { evaluateTransferredKnowledgeIndependently, readTrustedSynapseScope } from '../functions/_omega-synapse-layer.js';
import { hashEvidenceText } from '../functions/_omega-independent-evidence.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';

test('a signed SYNAPSE comparison survives a new database binding and grounds only the target employee', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    for (const migration of ['0010_omega_phase1_foundation', '0018_omega_phase10_synapse']) {
      sql.exec(readFileSync(new URL(`../migrations/${migration}.sql`, import.meta.url), 'utf8'));
    }
    sql.exec(`
      CREATE TABLE creator_channels(id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('channel-a', 1);
      INSERT INTO omega_control_state(id,omega_enabled,updated_at) VALUES('global',1,'2025-12-31T00:00:00Z');
      INSERT INTO omega_synapse_experiences
        (id,channel_scope,source_agent_id,dedupe_hash,original_experience_json,problem_context_ar,supporting_evidence_ids_json,
        successful_solution_ar,correlation_id,created_at,updated_at)
        VALUES ('experience-a','channel-a','AGT-05','hash','{}','مشكلة','["observation"]','حل','correlation','2025-12-31T00:00:00Z','2025-12-31T00:00:00Z');
      INSERT INTO omega_synapse_transfers
        (id,experience_id,source_agent_id,target_agent_id,source_channel_id,target_channel_id,transfer_scope,transferred_principle_ar,
        correlation_id,created_at,updated_at)
        VALUES ('transfer-a','experience-a','AGT-05','AGT-15','channel-a','channel-a','CROSS_EMPLOYEE','قارن القياسات على نفس المصدر',
        'correlation','2025-12-31T00:00:00Z','2025-12-31T00:00:00Z');
    `);
    const newBinding = () => ({
      prepare(text) {
        const query = sql.prepare(text);
        const bind = (...args) => ({
          first: async () => query.get(...args),
          all: async () => ({ results: query.all(...args) }),
          mutate: () => ({ success: true, meta: query.run(...args) }),
          run: async () => ({ success: true, meta: query.run(...args) }),
        });
        return { ...bind(), bind };
      },
      batch: async stmts => {
        sql.exec('BEGIN');
        try {
          const results = stmts.map(s => s.mutate());
          sql.exec('COMMIT');
          return results;
        } catch (error) {
          sql.exec('ROLLBACK');
          throw error;
        }
      },
    });
    const fixture = await makeIndependentEvaluationFixture();
    const env = { ...fixture.env, P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: 'a'.repeat(40),
      P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' };
    const fields = { purpose: 'synapse_transfer', environment: 'PRODUCTION', deployment_sha: env.CF_PAGES_COMMIT_SHA,
      channel_id: 'channel-a', subject_agent_id: 'AGT-15', source_agent_id: 'AGT-05', transfer_id: 'transfer-a',
      previous_experience_id: 'experience-a', principle_sha256: await hashEvidenceText('قارن القياسات على نفس المصدر') };
    const submit = record => evaluateTransferredKnowledgeIndependently(newBinding(), env,
      { channelId: 'channel-a', transferId: 'transfer-a', record });
    const read = (employeeId, channelId = 'channel-a') => readTrustedSynapseScope(newBinding(), { env, channelId, employeeId });
    assert.equal((await submit(await fixture.attest({ ...fields, evaluator_agent_id: 'AGT-05' }))).ok, false);
    assert.equal((await submit(await fixture.attest({ ...fields, principle_sha256: '0'.repeat(64) }))).ok, false);
    const signed = await fixture.attest(fields);
    const result = await submit(signed);
    assert.equal(result.status, 'VALIDATED_TRANSFER', JSON.stringify(result));
    assert.equal((await submit(signed)).ok, false);
    assert.equal((await read('AGT-15')).experiences[0]?.transfer_id, 'transfer-a');
    assert.equal((await read('AGT-05')).experiences.length, 0);
    assert.equal((await read('AGT-15', 'channel-b')).experiences.length, 0);
    sql.exec("UPDATE omega_evidence_ledger SET provenance_json='{}'");
    assert.equal((await read('AGT-15')).experiences.length, 0);
  } finally { sql.close(); }
});
