import { makeIndependentEvaluationFixture, strategyFixtureFields } from './helpers/independent-evaluation-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ensureOmegaTables, reconcileOmegaBudget, releaseOmegaBudget, reserveOmegaBudget } from '../functions/_omega-foundation.js';

function d1(sql) {
  return { prepare(statement) {
    const wrap = (args = []) => ({
      async first() { return sql.prepare(statement).get(...args) || null; },
      async run() { return { success: true, meta: { changes: sql.prepare(statement).run(...args).changes } }; },
    });
    return { ...wrap(), bind: (...args) => wrap(args) };
  } };
}

test('atomic D1 reservation applies global cap across two independent connection objects', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'omega-budget-'));
  const a = new DatabaseSync(join(dir, 'fixture.sqlite'));
  const b = new DatabaseSync(join(dir, 'fixture.sqlite'));
  try {
    const db1 = d1(a); const db2 = d1(b);
    await ensureOmegaTables(db1);
    a.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER NOT NULL);
      INSERT INTO creator_channels VALUES ('active-a',1), ('active-b',1), ('zozo_crew',0);
      UPDATE omega_control_state SET global_llm_daily_cap=1 WHERE id='global';`);
    const params = { workloadLane: 'operations', verifiedSpareQuota: true, spareQuotaRemaining: 20, callCategory: 'primary_llm', dayKey: '2026-12-10' };
    const res = await Promise.all([
      reserveOmegaBudget(db1, { ...params, idempotencyKey: 'left', channelId: 'active-a' }),
      reserveOmegaBudget(db2, { ...params, idempotencyKey: 'right', channelId: 'active-b' }),
    ]);
    assert.equal(res.filter((r) => r.reserved).length, 1);
    assert.equal(a.prepare('SELECT COUNT(*) AS count FROM omega_resource_reservations').get().count, 1);
    const existingKey = res[0].reserved ? 'left' : 'right';
    const otherChannel = res[0].reserved ? 'active-b' : 'active-a';
    assert.equal((await reserveOmegaBudget(db1, { ...params, idempotencyKey: existingKey, channelId: otherChannel })).reason, 'OMEGA_RESERVATION_IDEMPOTENCY_MISMATCH');
    assert.equal((await reserveOmegaBudget(db1, { ...params, idempotencyKey: 'paused', channelId: 'zozo_crew' })).reason, 'OMEGA_PAUSED_CHANNEL_BLOCKED');
    assert.equal((await reserveOmegaBudget(db1, { ...params, spareQuotaRemaining: Infinity, idempotencyKey: 'invalid', channelId: 'active-a' })).reason, 'OMEGA_SPARE_QUOTA_UNVERIFIED');
  } finally {
    a.close(); b.close(); rmSync(dir, { force: true, recursive: true });
  }
});

test('configured Gemini 3.8 Flash High sends one exact, reserved provider request or honestly defers', async (t) => {
  const { runTelegramReasoning } = await import('../functions/api/telegram.js');
  const sql = new DatabaseSync(':memory:');
  const DB = d1(sql);
  const calls = [];
  let available = true;
  let servedModel = 'gemini-3.8-flash';
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url, json: JSON.parse(opts.body) });
    if (!available) return new Response(null, { status: 429 });
    return Response.json({ modelVersion: servedModel, responseId: 'fixture-provider-receipt',
      candidates: [{ content: { parts: [{ text: '{"intent":"QUESTION","answer":"fixture"}' }] } }] });
  });
  try {
    await ensureOmegaTables(DB);
    sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('active',1), ('zozo_crew',0);`);
    const env = {
      DB, P2MEDIA_TELEGRAM_QUALIFICATION_REF: 'fixture-exact-high-only',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_THINKING_LEVEL: 'high',
      P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'fixture-key',
      P2MEDIA_TELEGRAM_GEMINI_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
      P2MEDIA_TELEGRAM_GEMINI_SPARE_CALLS: '20',
    };
    const invoke = (correlationId, channelId = 'active') => runTelegramReasoning(env, 'isolated input', { correlationId, channelId });
    const result = await invoke('pass');
    assert.equal(result.metadata.reasoning_config, 'high');
    assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    assert.equal(calls[0].json.generationConfig.thinkingConfig.thinkingLevel, 'high');
    assert.equal(sql.prepare("SELECT units_actual FROM omega_resource_reservations WHERE status='RECONCILED'").get().units_actual, 1);
    await invoke('paused', 'zozo_crew');
    assert.equal(calls.length, 1);
    available = false;
    const deferred = await invoke('quota-exhausted');
    assert.equal(deferred.reason, 'QUALIFIED_PRIMARY_UNAVAILABLE_OR_UNVERIFIED');
    assert.equal(deferred.text, undefined);
    assert.equal(calls.length, 2);
    available = true;
    servedModel = 'gemini-3.8-flash-lite';
    const substituted = await invoke('provider-substitution');
    assert.equal(substituted.reason, 'QUALIFIED_PRIMARY_UNAVAILABLE_OR_UNVERIFIED');
    assert.equal(substituted.metadata.model, servedModel);
    assert.equal(substituted.text, undefined);
    assert.equal(calls.length, 3);
  } finally { sql.close(); }
});

test('Council collaboration defers rather than consuming the operational two-attempt reserve', async (t) => {
  const { proposeFromCouncilObservations } = await import('../functions/_omega-collective-brain.js');
  const { recordOmegaEvidence } = await import('../functions/_omega-foundation.js');
  const sql = new DatabaseSync(':memory:');
  const DB = d1(sql);
  const prompts = [];
  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    prompts.push(prompt);
    const reply = prompts.length < 3
      ? { stance: 'SUPPORT', proposal_ar: `اقتراح تجريبي مستقل رقم ${prompts.length}` }
      : { stance: prompts.length === 3 ? 'BLOCK' : 'SUPPORT', critique_ar: 'العينة الحالية لا تثبت السببية' };
    return Response.json({ modelVersion: 'gemini-3.8-flash', responseId: `fixture-receipt-${prompts.length}`,
      candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] });
  });
  try {
    await ensureOmegaTables(DB);
    sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('active',1);`);
    const ev = await recordOmegaEvidence(DB, {
      channelId: 'active', sourceType: 'youtube_viewer_comments', metricName: 'observed_question_count',
      metricValue: 2, sampleSize: 2, provenance: { source: 'fixture', raw_text: 'NEVER_EXPORTED' },
    });
    const env = {
      P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_EVENT_BUS: 'true',
      P2MEDIA_MEETING_OMEGA_COLLABORATION: 'true', P2MEDIA_OMEGA_COLLAB_FREE_GEMINI_API_KEY: 'fixture',
      P2MEDIA_OMEGA_COLLAB_QUALIFICATION_REF: 'fixture-high', P2MEDIA_OMEGA_COLLAB_SPARE_CALLS: '20',
      P2MEDIA_OMEGA_COLLAB_QUOTA_VALID_UNTIL: new Date(Date.now() + 60000).toISOString(),
    };
    const res = await proposeFromCouncilObservations(DB, env, { channelId: 'active', evidenceIds: [ev.id] });
    assert.equal(res.status, 'OMEGA_OPTIONAL_YIELDED_TO_OPERATIONS');
    assert.equal(prompts.length, 0);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_resource_reservations').get().n, 0);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_collab_proposals').get().n, 0);
  } finally { sql.close(); }
});

test('learning proof counts only a linked and later independent evaluator ledger record', async () => {
  const { recordLearningProofChain } = await import('../functions/_omega-live-orchestrator.js');
  const { recordOmegaEvidence } = await import('../functions/_omega-foundation.js');
  const { readFileSync } = await import('node:fs');
  const sql = new DatabaseSync(':memory:');
  const DB = d1(sql);
  const loadMigration = (file) => sql.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
  try {
    for (const file of ['0010_omega_phase1_foundation.sql', '0011_omega_phase2_collective_brain.sql',
      '0018_omega_phase10_synapse.sql', '0021_omega_intelligence_proof.sql']) loadMigration(file);
    const at = (second) => `2026-12-10T08:00:${String(second).padStart(2, '0')}Z`;
    const source = await recordOmegaEvidence(DB, {
      sourceType: 'fixture_observation', channelId: 'active', metricName: 'baseline',
      metricValue: 0.4, measuredAt: at(0), provenance: { fixture: true },
    });
    sql.prepare(`INSERT INTO omega_synapse_experiences
      (id,channel_scope,source_agent_id,status,dedupe_hash,original_experience_json,problem_context_ar,
       supporting_evidence_ids_json,successful_solution_ar,uncertainty_ar,compressed_summary_ar,correlation_id,created_at,updated_at)
      VALUES ('exp','active','AGT-04','VALIDATED','unique','{}','fixture',?,'fixture','fixture','fixture','corr',?,?)`).run(JSON.stringify([source.id]), at(1), at(1));
    sql.prepare(`INSERT INTO omega_knowledge
      (id,scope_type,scope_id,channel_id,knowledge_class,topic_key,title_ar,content_ar,content_hash,provenance_json,
       source_ref_id,observed_at,created_at,updated_at)
      VALUES ('lesson','CHANNEL','active','active','VALIDATED_LESSON','fixture','fixture','fixture','hash','{}',?,?,?,?)`).run(source.id, at(2), at(2), at(2));
    sql.prepare(`INSERT INTO omega_tasks(id,channel_id,task_type,status,correlation_id,created_at,updated_at)
      VALUES ('task','active','fixture','COMPLETED','corr',?,?)`).run(at(3), at(5));
    sql.prepare(`INSERT INTO omega_execution_traces
      (execution_id,employee_id,channel_id,intelligence_architecture_version,retrieved_knowledge_ids_json,final_decision_json,correlation_id,created_at)
      VALUES ('trace','AGT-04','active','fixture','["lesson"]','{"task_id":"task"}','corr',?)`).run(at(4));
    const evaluation = await recordOmegaEvidence(DB, {
      sourceType: 'omega_independent_heldout_eval', channelId: 'active', metricName: 'matched_eval',
      metricValue: 0.2, measuredAt: at(6),
      provenance: { evaluator_agent_id: 'AGT-13', application_task_id: 'task', retrieval_trace_id: 'trace',
        validated_knowledge_id: 'lesson', passed: true, unseen_task: true, metric_before: 0.4, metric_after: 0.6, fixture: true },
    });
    const args = {
      channelId: 'active', employeeId: 'AGT-04', previousExperienceId: 'exp',
      supportingEvidenceId: source.id, validatedKnowledgeId: 'lesson', laterRetrievalTraceId: 'trace',
      newApplicationTaskId: 'task', learningStatus: 'SUCCESSFUL',
    };
    const unsigned = await recordLearningProofChain(DB, { ...args, independentEvalResult: { passed: true } });
    const crossed = await recordLearningProofChain(DB, { ...args, channelId: 'other', independentEvalEvidenceId: evaluation.id });
    const verified = await recordLearningProofChain(DB, { ...args, independentEvalEvidenceId: evaluation.id });
    assert.equal(unsigned.learning_status, 'PENDING');
    assert.equal(crossed.learning_status, 'PENDING');
    assert.equal(verified.learning_status, 'PENDING');
    assert.equal(verified.counted_as_intelligence_improvement, false);
  } finally { sql.close(); }
});

test('only one measured challenger can atomically replace the same strategy across connections', async () => {
  const { authorizeStrategyPromotion, registerStrategyGenome } = await import('../functions/_omega-bounded-recursive.js');
  const { recordOmegaEvidence } = await import('../functions/_omega-foundation.js');
  const dir = mkdtempSync(join(tmpdir(), 'omega-promotion-'));
  const a = new DatabaseSync(join(dir, 'fixture.sqlite'));
  const b = new DatabaseSync(join(dir, 'fixture.sqlite'));
  try {
    const db1 = d1(a); const db2 = d1(b);
    const { readFileSync } = await import('node:fs');
    await ensureOmegaTables(db1);
    a.exec(readFileSync(new URL('../migrations/0014_omega_phase5_bounded_recursive.sql', import.meta.url), 'utf8'));
    const env = {
      P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_STRATEGY_REGISTRY: 'true',
      P2MEDIA_FF_OMEGA_EVIDENCE_LEDGER: 'true',
    };
    const common = { channel_id: 'active', agent_id: 'AGT-04', domain: 'writing' };
    const champion = await registerStrategyGenome(db1, env, {
      ...common, status: 'CHAMPION_FROZEN', strategy_spec: { enabled_rules: ['baseline'] },
    });
    const signed = await makeIndependentEvaluationFixture();
    Object.assign(env, signed.env);
    const inputs = [];
    for (const rule of ['one', 'two']) {
      const challenger = await registerStrategyGenome(db1, env, {
        ...common, status: 'PENDING_FOUNDER_AUTH', parent_strategy_id: champion.id,
        strategy_spec: { enabled_rules: [rule] }, optimization_round: 1,
      });
      const receipt = await recordOmegaEvidence(db1, {
        channelId: 'active', sourceType: 'omega_independent_strategy_comparison',
        metricName: 'fixture_delta', metricValue: 12, provenance: await signed.attest(
          await strategyFixtureFields(champion, challenger, { enabled_rules: ['baseline'] }, { enabled_rules: [rule] })
        ),
      });
      inputs.push({ strategy_id: challenger.id, channel_id: 'active', founder_authorized: true,
        authorized_by: 'fixture-founder', evaluation_evidence_id: receipt.id });
    }
    const results = await Promise.all([authorizeStrategyPromotion(db1, env, inputs[0]), authorizeStrategyPromotion(db2, env, inputs[1])]);
    assert.equal(results.filter((result) => result.ok).length, 1);
    assert.equal(a.prepare("SELECT COUNT(*) AS n FROM omega_strategy_genomes WHERE status='PROMOTED_AUTHORIZED'").get().n, 1);
    assert.equal(a.prepare('SELECT status FROM omega_strategy_genomes WHERE id=?').get(champion.id).status, 'SUPERSEDED');
  } finally {
    a.close(); b.close(); rmSync(dir, { force: true, recursive: true });
  }
});

test('optional research cannot starve operational work or bypass combined caps', async () => {
  const path = mkdtempSync(join(tmpdir(), 'omega-lanes-'));
  const a = new DatabaseSync(join(path, 'fixture.sqlite'));
  const b = new DatabaseSync(join(path, 'fixture.sqlite'));
  try {
    const first = d1(a), second = d1(b);
    await ensureOmegaTables(first);
    a.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER NOT NULL);
      INSERT INTO creator_channels VALUES ('test_a',1), ('test_b',1), ('test_c',1), ('zozo_crew',0);`);
    const params = { verifiedSpareQuota: true, spareQuotaRemaining: 30, dayKey: '2026-12-11' };
    const take = (db, id, channelId, workloadLane, units) => reserveOmegaBudget(db, {
      ...params, idempotencyKey: id, channelId, workloadLane, units,
    });
    assert.equal((await take(first,'historical-a','test_a','optional',2)).reserved,true);
    const peers = await Promise.all([
      take(first,'last-a','test_a','optional',1), take(second,'concurrent-a','test_a','optional',1),
    ]);
    assert.equal(peers.filter(x=>x.reserved).length,1);
    const ops = await take(first,'ops-a','test_a','operations',2);
    assert.equal(ops.reserved,true);
    assert.equal((await reconcileOmegaBudget(first,{ reservationId: ops.reservation_id, actualUnits: 2 })).ok,true);
    assert.equal((await releaseOmegaBudget(second,{ reservationId: ops.reservation_id })).reason,'OMEGA_RECONCILED_RESERVATION_IMMUTABLE');
    assert.equal((await take(first,'over-a','test_a','operations',1)).reason,'OMEGA_CHANNEL_DAILY_CEILING_EXCEEDED');
    assert.equal((await take(second,'optional-b','test_b','optional',3)).reserved,true);
    assert.equal((await take(first,'optional-c','test_c','optional',1)).reason,'OMEGA_OPTIONAL_YIELDED_TO_OPERATIONS');
    assert.equal((await take(second,'ops-b','test_b','operations',2)).reserved,true);
    assert.equal((await take(first,'over-global','test_c','operations',1)).reason,'OMEGA_GLOBAL_DAILY_CEILING_EXCEEDED');
    assert.equal((await take(first,'bad-lane','test_c','invented',1)).reason,'OMEGA_INVALID_WORKLOAD_LANE');
    assert.equal((await take(first,'ops-a','test_a','optional',2)).reason,'OMEGA_RESERVATION_IDEMPOTENCY_MISMATCH');
    assert.equal((await take(first,'paused','zozo_crew','operations',1)).reason,'OMEGA_PAUSED_CHANNEL_BLOCKED');
    assert.equal(a.prepare('SELECT SUM(units_reserved) AS n FROM omega_resource_reservations').get().n,10);
  } finally {
    a.close(); b.close(); rmSync(path, { force: true, recursive: true });
  }
});
