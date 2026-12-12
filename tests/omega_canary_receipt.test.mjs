import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/omega-control.js';
import { applyFounderLiveRiskDecision, evaluateChannelControlScope, getOmegaActivationState } from '../functions/_omega-live-orchestrator.js';

test('stored risk-accepted LIVE_ADAPTIVE remains shadow until signed pinned canary acceptance and the full measured window', async () => {
  const sql = new DatabaseSync(':memory:');
  const DB = { prepare(statement) {
    const stmt = () => sql.prepare(statement);
    const bound = (...args) => ({
      async run() { return { success: true, meta: stmt().run(...args) }; },
      async first() { return stmt().get(...args) ?? null; },
      async all() { return { results: stmt().all(...args) }; },
    });
    return { ...bound(), bind: bound };
  } };
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const env = { DB, FOUNDER_AUTH_TOKEN: 'test', CF_PAGES_COMMIT_SHA: 'a'.repeat(40), CF_VERSION_METADATA: { id: 'isolated-deployment' },
    P2MEDIA_CANARY_EVALUATOR_PUBLIC_JWK: JSON.stringify(publicKey.export({ format: 'jwk' })) };
  const send = (input) => onRequest({ env, request: new Request('https://example.test/api/omega-control', {
    method: 'POST', headers: { 'x-founder-token': 'test' }, body: JSON.stringify({ action: 'mark_canary_validated', ...input }),
  }) });
  try {
    await getOmegaActivationState(DB);
    sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1), ('zozo_crew', 0);
      CREATE TABLE creator_episodes (id TEXT, channel_id TEXT, youtube_video_id TEXT, qa_report_json TEXT, publish_status TEXT);
      INSERT INTO creator_episodes VALUES ('existing-ep','tamanina_space','fixture-video','{"passed":true}','published_youtube_verified');`);
    const startedAt = new Date(Date.now() - 60_000).toISOString();
    sql.prepare(`INSERT INTO omega_activation_state (id,operating_mode,canary_channel_id,canary_episode_id,
      canary_started_at,canary_validated,observation_window_hours,founder_approval_ref,p0_blockers_cleared,updated_at)
      VALUES ('global','LIVE_ADAPTIVE','tamanina_space','existing-ep',?,0,1,'test-approval',1,?)`).run(startedAt, startedAt);
    // A historical early-risk row does not authorize full adaptive operation.
    sql.exec(`CREATE TABLE omega_early_rollout_policies (status TEXT, created_at TEXT, canary_channel_id TEXT,
      canary_episode_id TEXT, founder_approval_ref TEXT, canary_validation_evidence_id TEXT, post_activation_deadline_iso TEXT);
      INSERT INTO omega_early_rollout_policies VALUES ('ACTIVE_RISK_ACCEPTED_OBSERVING_24H','2026-01-01',
        'tamanina_space','existing-ep','test-approval','old-decision-ref','2099-01-01T00:00:00Z');`);
    const state = await getOmegaActivationState(DB, env);
    assert.equal(state.stored_mode, 'LIVE_ADAPTIVE');
    assert.equal(state.operating_mode, 'SHADOW');
    assert.equal(state.governance_block, 'CANARY_VALIDATION_REQUIRED');
    assert.equal(evaluateChannelControlScope(state, { channelId:'tamanina_space' }).drives_live, false);
    assert.equal((await (await send({ evidence_id:'fake' })).json()).code, 'SIGNED_INDEPENDENT_CANARY_RECEIPT_REQUIRED');

    const evidence = { kind:'INDEPENDENT_LIVE_CANARY_ACCEPTANCE', observed_at: new Date().toISOString(),
      channel_id:'tamanina_space', episode_id:'existing-ep', commit_sha:env.CF_PAGES_COMMIT_SHA,
      deployment_id:env.CF_VERSION_METADATA.id, frozen_manifest_sha256:'b'.repeat(64), independent_assessment_sha256:'c'.repeat(64),
      render_artifact_sha256:'d'.repeat(64), provider_receipt_id:'fixture-only-receipt', youtube_video_id:'fixture-video',
      rollback_verification_ref:'fixture-restore', full_regression_passed:true, heldout_acceptance_passed:true, qa_passed:true,
      qa_sha256: createHash('sha256').update('{"passed":true}').digest('hex') };
    const signed = (fields = {}) => {
      const bytes = Buffer.from(JSON.stringify({ ...evidence, ...fields }));
      return { signed_receipt: bytes.toString('base64url'), detached_signature: sign(null, bytes, privateKey).toString('base64url') };
    };
    assert.equal((await (await send(signed({deployment_id:'wrong'}))).json()).code, 'CANARY_RECEIPT_SCOPE_OR_EVIDENCE_MISMATCH');
    assert.equal((await (await send(signed({youtube_video_id:'wrong'}))).json()).code, 'CANARY_PUBLISH_OR_QA_RECEIPT_NOT_FOUND');
    assert.equal((await (await send(signed())).json()).canary_validated, true);
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'SHADOW');
    sql.prepare('UPDATE omega_activation_state SET canary_started_at=?').run(new Date(Date.now()-23.999 * 3600_000).toISOString());
    assert.equal((await getOmegaActivationState(DB, env)).observation_gate_passed, false);
    sql.prepare('UPDATE omega_activation_state SET canary_started_at=?').run(new Date(Date.now()-25 * 3600_000).toISOString());
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'LIVE_ADAPTIVE');
    sql.exec('UPDATE omega_control_state SET kill_switch_active=1');
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'LEGACY');
  } finally { sql.close(); }
});

test('production cannot relabel prior accepted Canary evidence or its window under a new or missing release', async () => {
  const sql = new DatabaseSync(':memory:');
  const DB = { prepare(statement) {
    const stmt = () => sql.prepare(statement);
    const bound = (...args) => ({
      async run() { return { success: true, meta: stmt().run(...args) }; },
      async first() { return stmt().get(...args) ?? null; },
      async all() { return { results: stmt().all(...args) }; },
    });
    return { ...bound(), bind: bound };
  } };
  const release = 'b'.repeat(40);
  const prior = 'a'.repeat(40);
  const env = { DB, FOUNDER_AUTH_TOKEN: 'test', P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: release };
  const send = (operating_mode, overrides = {}, overrideEnv = {}) => onRequest({ env: { ...env, ...overrideEnv }, request: new Request('https://example.test/api/omega-control', {
    method: 'POST', headers: { 'x-founder-token': 'test' }, body: JSON.stringify({
      action: 'set_operating_mode', operating_mode, founder_approval_ref: 'founder-proof',
      canary_channel_id: 'tamanina_space', canary_episode_id: 'existing-ep', ...overrides,
    }),
  }) });
  try {
    await getOmegaActivationState(DB);
    sql.exec(`CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE creator_episodes (id TEXT, channel_id TEXT, publish_status TEXT);
      INSERT INTO creator_episodes VALUES ('existing-ep','tamanina_space','ypp_approved_ready_to_render');`);
    const old = new Date(Date.now() - 48 * 3600_000).toISOString();
    sql.prepare(`INSERT INTO omega_activation_state (id,operating_mode,canary_channel_id,canary_episode_id,
      canary_started_at,canary_validated,canary_validated_at,observation_window_hours,founder_approval_ref,
      p0_blockers_cleared,deployed_commit_sha,updated_at)
      VALUES ('global','LIVE_ADAPTIVE','tamanina_space','existing-ep',?,1,?,24,'founder-proof',1,?,?)`).run(old, old, prior, old);
    let read = await getOmegaActivationState(DB, env);
    assert.equal(read.operating_mode, 'SHADOW');
    assert.equal(read.observation_gate_passed, false);
    assert.equal(read.governance_block, 'CANARY_DEPLOYMENT_MISMATCH');

    read = await getOmegaActivationState(DB, { ...env, CF_PAGES_COMMIT_SHA: '' });
    assert.equal(read.operating_mode, 'SHADOW');
    assert.equal(read.governance_block, 'CANARY_RUNTIME_RELEASE_UNVERIFIED');
    assert.equal((await (await send('LIVE_CANARY', {}, { CF_PAGES_COMMIT_SHA: '' })).json()).code,
      'CANARY_RUNTIME_RELEASE_UNVERIFIED');
    assert.equal((await (await send('LIVE_ADAPTIVE')).json()).code, 'CANARY_DEPLOYMENT_MISMATCH');

    sql.exec("UPDATE omega_control_state SET omega_enabled=1");
    const beforeFounder = sql.prepare('SELECT * FROM omega_activation_state').get();
    assert.equal((await applyFounderLiveRiskDecision(DB, env, { commitSha:prior })).ok, false);
    const grant = await applyFounderLiveRiskDecision(DB, env, { commitSha:release, correlationId:'private-founder-1' });
    assert.equal(grant.ok, true);
    read = await getOmegaActivationState(DB, env);
    assert.equal(read.operating_mode, 'LIVE_ADAPTIVE');
    assert.equal(read.activation_basis, 'FOUNDER_RISK_ACCEPTED');
    assert.equal(read.canary_required_for_activation, false);
    assert.equal(evaluateChannelControlScope(read, {channelId:'tamanina_space'}).drives_live, true);
    assert.equal(read.observation_gate_passed, false);
    assert.equal(evaluateChannelControlScope(read, { channelId:'zozo_crew' }).drives_live, false);
    assert.deepEqual(sql.prepare('SELECT * FROM omega_activation_state').get(), beforeFounder);
    assert.equal((await getOmegaActivationState(DB, {...env, CF_PAGES_COMMIT_SHA:'c'.repeat(40)})).operating_mode, 'SHADOW');
    sql.exec('UPDATE omega_control_state SET kill_switch_active=1,kill_epoch=kill_epoch+1');
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'LEGACY');
    sql.exec('UPDATE omega_control_state SET kill_switch_active=0');
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'SHADOW');
    assert.equal((await applyFounderLiveRiskDecision(DB, env, { commitSha:release })).ok, true);
    assert.equal((await send('SHADOW')).status, 200);
    assert.equal((await getOmegaActivationState(DB, env)).operating_mode, 'SHADOW');

    sql.exec("UPDATE omega_activation_state SET operating_mode='LIVE_CANARY'");
    read = await getOmegaActivationState(DB, env);
    assert.equal(read.operating_mode, 'SHADOW');
    assert.equal(evaluateChannelControlScope(read, { channelId: 'tamanina_space', episodeId: 'existing-ep' }).drives_live, false);

    assert.equal((await send('SHADOW')).status, 200);
    assert.equal(sql.prepare('SELECT deployed_commit_sha AS sha FROM omega_activation_state').get().sha, prior);
    assert.equal((await (await send('LIVE_ADAPTIVE')).json()).code, 'CANARY_DEPLOYMENT_MISMATCH');
    assert.equal((await send('LIVE_CANARY')).status, 200);
    read = await getOmegaActivationState(DB, env);
    assert.equal(read.operating_mode, 'LIVE_CANARY');
    assert.equal(read.deployed_commit_sha, release);
    assert.equal(read.canary_validated, false);
    assert.notEqual(read.canary_started_at, old);
    assert.equal(read.observation_gate_passed, false);
  } finally { sql.close(); }
});
