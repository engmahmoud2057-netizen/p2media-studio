import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { classifyExecutionProvenance } from '../functions/_omega-live-orchestrator.js';
import { handleFounderIntelligenceProofPrompt, truthfulOmegaStatus } from '../functions/_omega-continuous-assurance.js';
import { onRequest } from '../functions/api/omega-control.js';
import { handleHumanDirectorMessage } from '../functions/api/telegram.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';

function makeDb() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(statement) {
      const bound = (...args) => ({
        async first() { return sql.prepare(statement).get(...args) ?? null; },
        async all() { return { results: sql.prepare(statement).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(statement).run(...args) }; },
      });
      return { ...bound(), bind: bound };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        sql.exec('COMMIT');
        return result;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { sql, DB };
}

test('status prompt and control-plane reconcile report DISABLED/SHADOW honestly without falsifying LIVE_ADAPTIVE', async () => {
  const { sql, DB } = makeDb();
  const env = {
    DB,
    FOUNDER_AUTH_TOKEN: 'sec',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
  };
  try {
    await ensureOmegaTables(DB);
    sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1), ('zozo_crew', 0);`);
    sql.exec(`CREATE TABLE IF NOT EXISTS omega_activation_state (
      id TEXT PRIMARY KEY, operating_mode TEXT NOT NULL, canary_channel_id TEXT, canary_episode_id TEXT,
      canary_meeting_replay_id TEXT, canary_started_at TEXT, canary_validated INTEGER NOT NULL DEFAULT 0,
      canary_validated_at TEXT, observation_window_hours INTEGER NOT NULL DEFAULT 24,
      founder_approval_ref TEXT, founder_approved_at TEXT, p0_blockers_cleared INTEGER NOT NULL DEFAULT 0,
      auto_protection_active INTEGER NOT NULL DEFAULT 0, last_fallback_reason TEXT,
      last_fallback_at TEXT, deployed_commit_sha TEXT, updated_at TEXT NOT NULL
    )`);
    sql.exec(`INSERT INTO omega_activation_state
      (id, operating_mode, canary_channel_id, canary_episode_id, canary_validated, founder_approval_ref, p0_blockers_cleared, updated_at)
      VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 'EP-8B0E3E14', 0, 'FOUNDER-REF', 1, '2026-12-10T12:30:00')`);

    const promptRes = await handleFounderIntelligenceProofPrompt(DB, env, {
      channelId: 'tamanina_space',
      userText: 'هل الذكاء الجديد شغال فعلا؟',
    });
    assert.match(promptRes.reply_ar, /DISABLED/);
    assert.match(promptRes.reply_ar, /LIVE_ADAPTIVE/);
    assert.match(promptRes.reply_ar, /OMEGA_CONTROL_DISABLED/);

    const getBefore = await (await onRequest({
      env,
      request: new Request('https://example.test/api/omega-control?channel_id=tamanina_space', {
        headers: { 'x-founder-token': 'sec' },
      }),
    })).json();
    assert.equal(getBefore.effective_status.effective, 'DISABLED');
    assert.equal(getBefore.effective_status.stored, 'LIVE_ADAPTIVE');
    assert.equal(getBefore.effective_status.governance_block, 'OMEGA_CONTROL_DISABLED');

    // Reconcile omega_control_state with explicit founder approval -> becomes enabled,
    // and still reports SHADOW (NOT LIVE_ADAPTIVE) while canary_validated = 0!
    const reconRes = await (await onRequest({
      env,
      request: new Request('https://example.test/api/omega-control', {
        method: 'POST',
        headers: { 'x-founder-token': 'sec' },
        body: JSON.stringify({
          action: 'reconcile_control_state',
          founder_approval_ref: 'FOUNDER-RECONCILE-2026-12-10',
        }),
      }),
    })).json();
    assert.equal(reconRes.ok, true);
    assert.equal(reconRes.omega_enabled, true);
    assert.equal(reconRes.effective_status.effective, 'SHADOW');
    assert.equal(reconRes.effective_status.governance_block, 'CANARY_VALIDATION_REQUIRED');

    const postStatus = await truthfulOmegaStatus(DB, env);
    assert.equal(postStatus.effective, 'SHADOW');
    assert.equal(postStatus.control_enabled, true);

    assert.equal(classifyExecutionProvenance({
      activeProductionMode: 'DISABLED',
      activatedModules: ['omega_foundation', 'synapse', 'fractal'],
      decisionActuallyExecuted: true,
      verifiedModelResponse: true,
    }), 'NOT_EXECUTED');
  } finally {
    sql.close();
  }
});

test('quarantine_unauthorized_tasks uses real error_msg schema column and preserves rows', async () => {
  const { sql, DB } = makeDb();
  const env = { DB, FOUNDER_AUTH_TOKEN: 'sec' };
  try {
    await ensureOmegaTables(DB);
    sql.exec(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, created_at, updated_at)
      VALUES ('OMG-TSK-TEST1', 'tamanina_space', 'propose_original_format_shadow', 'QUEUED', 0, 0, 2, 'OMG-CORR', '{}', '2026-12-10T12:00:00', '2026-12-10T12:00:00')`);
    const qRes = await (await onRequest({
      env,
      request: new Request('https://example.test/api/omega-control', {
        method: 'POST',
        headers: { 'x-founder-token': 'sec' },
        body: JSON.stringify({ action: 'quarantine_unauthorized_tasks', task_ids: ['OMG-TSK-TEST1'] }),
      }),
    })).json();
    assert.equal(qRes.ok, true);
    assert.equal(qRes.cancelled_count, 1);
    const listRes = await (await onRequest({
      env,
      request: new Request('https://example.test/api/omega-control?view=tasks', {
        headers: { 'x-founder-token': 'sec' },
      }),
    })).json();
    assert.equal(listRes.tasks[0].status, 'CANCELLED_UNAUTHORIZED_P0');
    assert.equal(listRes.tasks[0].error_msg, 'P0_UNAUTHORIZED_HARDCODED_HANDLER_TASK');
  } finally {
    sql.close();
  }
});

test('Direct POST /api/telegram routes Founder intelligence proof prompts deterministically without burning LLM quota', async () => {
  const { sql, DB } = makeDb();
  const env = { DB, P2MEDIA_FF_OMEGA_ENABLED: 'true' };
  try {
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    const res = await handleHumanDirectorMessage(env, {
      channelId: 'tamanina_space',
      userText: 'هل الذكاء الجديد شغال فعلا؟',
      trustedOperator: true,
    });
    assert.equal(res.action_taken, 'proof:live_intelligence_status_proof');
    assert.equal(res.execution_state, 'READ_ONLY');
    assert.match(res.reply_ar, /DISABLED/);
  } finally {
    sql.close();
  }
});
