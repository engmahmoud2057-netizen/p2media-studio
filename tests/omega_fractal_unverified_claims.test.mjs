import assert from 'node:assert/strict';
import test from 'node:test';
import {
  handleFounderFractalPrompt,
  listVerifiedFractalSkills,
  proposeAndEvaluateSkillComposition,
  rollbackSkillNode,
  runBoundedCompoundingLoop,
} from '../functions/_omega-fractal-engine.js';

const env = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_FRACTAL: 'true' };
const channelId = 'tamanina_space';
const historical = { id: 'FRC-HIST-x', channel_scope: channelId, status: 'VALIDATED' };
const legacy = { id: 'FRC-CSK-legacy', channel_scope: channelId, status: 'VALIDATED', rollback_parent_id: historical.id };
const candidate = { id: 'FRC-SKL-candidate', channel_scope: channelId, status: 'PENDING_INDEPENDENT_EVAL' };

function readOnlyD1(rows = [historical, legacy, candidate]) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      return { bind(...values) {
        return {
          async first() {
            if (sql.includes('omega_control_state')) return { id: 'global', omega_enabled: 1, kill_switch_active: 0 };
            return rows.find(row => row.id === values[0]);
          },
          async all() { return { results: rows.filter(row => values.includes(row.id)) }; },
          async run() { writes.push(sql); throw new Error('unexpected mutation'); },
        };
      } };
    },
  };
}

test('historical and old VALIDATED rows are retained but not returned for runtime', async () => {
  const db = readOnlyD1();
  assert.deepEqual(await listVerifiedFractalSkills(db, { channelId }), []);
  const proof = await handleFounderFractalPrompt(db, env, { channelId, text: 'إيه المهارات اللي دمجتوها؟' });
  assert.equal(proof.evidence_status, 'UNVERIFIED');
  assert.deepEqual(proof.evidence_ids, []);
  assert.match(proof.reply_ar, /السجلات القديمة محفوظة/);
  const rollback = await rollbackSkillNode(db, env, { skillId: legacy.id });
  assert.equal(rollback.code, 'HISTORICAL_COMPONENT_UNVERIFIED');
  assert.deepEqual(db.writes, []);
});

test('caller scores, alleged receipts and resource numbers cannot produce learning evidence', async () => {
  const db = readOnlyD1();
  const proposed = await proposeAndEvaluateSkillComposition(db, env, {
    channelScope: channelId, componentSkillIds: [legacy.id, candidate.id], unseenTaskSetId: 'holdout-1',
    baselineScore: 0.1, composedScore: 1, factualGatePassed: true, qualityGatePassed: true,
    resourceDeltaUnits: -100, evaluationReceiptId: 'caller-supplied',
  });
  assert.equal(proposed.status, 'BLOCKED');
  assert.equal(proposed.code, 'INDEPENDENT_COMPOSITION_EVIDENCE_REQUIRED');
  assert.equal(proposed.composed_skill_id, null);
  assert.equal(proposed.evidence_id, null);
  const old = await proposeAndEvaluateSkillComposition(db, env, {
    channelScope: channelId, componentSkillIds: [historical.id, candidate.id], unseenTaskSetId: 'holdout-1',
  });
  assert.equal(old.code, 'HISTORICAL_COMPONENT_UNVERIFIED');
  const loop = await runBoundedCompoundingLoop(db, env, {
    supportingEvidenceId: 'EVD-existing', principleAr: 'مبدأ', existingSkillIdToCombineWith: legacy.id,
    baselineScore: 0.1, composedScore: 1, priorResourceUnits: 100, currentResourceUnits: 0,
  });
  assert.equal(loop.executed, false);
  assert.equal(loop.code, 'INDEPENDENT_COMPOSITION_EVIDENCE_REQUIRED');
  assert.deepEqual(db.writes, []);
});
