import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { claimStudioEpisode, checkStudioClaim, authorizeStudioUpload, completeStudioReceipt, reconcileStudioYouTubePublications } from '../functions/_studio-atomic-claim.js';

test('shared episode admission and upload arm are one-time, and kill/release changes block further external work', async t => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY,scope TEXT,channel_id TEXT,correlation_id TEXT,status TEXT,response_json TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE creator_episodes(id TEXT,channel_id TEXT,script_json TEXT,publish_status TEXT,youtube_video_id TEXT,tiktok_publish_id TEXT,youtube_url TEXT,qa_report_json TEXT,updated_at TEXT);
    CREATE TABLE creator_channels(id TEXT,auto_pilot_enabled INTEGER);
    CREATE TABLE omega_control_state(id TEXT,kill_switch_active INTEGER,kill_epoch INTEGER);
    CREATE TABLE creator_production_state(episode_id TEXT,channel_id TEXT,state TEXT,published_external_id TEXT);
    INSERT INTO creator_channels VALUES ('tamanina_space',1),('zozo_crew',1);
    INSERT INTO omega_control_state VALUES ('global',0,9);
    INSERT INTO creator_episodes VALUES ('EP-FIRST','tamanina_space','{}','ypp_approved_ready_to_render',NULL,NULL,NULL,NULL,NULL),
      ('EP-ALREADY','tamanina_space','{}','ypp_approved_ready_to_render','prior',NULL,NULL,NULL,NULL),
      ('EP-CANCELLED','tamanina_space','{}','ypp_approved_ready_to_render',NULL,NULL,NULL,NULL,NULL);
    INSERT INTO creator_production_state VALUES ('EP-CANCELLED','tamanina_space','CANCELLED',NULL);`);
  const worker = () => ({async batch(batch) { sql.exec('BEGIN'); try {
      const rows = []; for (const item of batch) rows.push(await item.run()); sql.exec('COMMIT'); return rows;
    } catch (e) { sql.exec('ROLLBACK'); throw e; } },prepare(query) {
    return {bind(...args) { return {
      async run() { return {success:true, meta:sql.prepare(query).run(...args)}; },
      async first() { return sql.prepare(query).get(...args); },
    }; }};
  }});
  const env = {P2MEDIA_RUNTIME_ENV:'production',CF_PAGES_COMMIT_SHA:'a'.repeat(40)};
  const args = {channelId:'tamanina_space',episodeId:'EP-FIRST',runId:'11',runAttempt:1,deploySha:'a'.repeat(40),expectedScriptJson:'{}'};
  for (const bad of [{episodeId:'EP-ALREADY'}, {episodeId:'EP-CANCELLED'}, {channelId:'zozo_crew'},
    {deploySha:'b'.repeat(40)}, {expectedScriptJson:'{"changed":true}'}]) {
    assert.equal((await claimStudioEpisode(worker(),env,{...args,...bad})).ok,false);
  }
  const attempts = await Promise.all(['11','22'].map(runId=>claimStudioEpisode(worker(),env,{...args,runId})));
  assert.equal(attempts.filter(x=>x.ok).length,1);
  const winner = attempts.find(x=>x.ok).studio_claim;
  assert.equal(winner.kill_epoch,9);
  const context = {...args,runId:winner.run_id,claimId:winner.claim_id};
  assert.equal((await checkStudioClaim(worker(),env,context)).ok,true);
  assert.equal((await claimStudioEpisode(worker(),env,context)).status,'STUDIO_EPISODE_ALREADY_CLAIMED');
  sql.exec("UPDATE creator_episodes SET script_json='{\"changed\":true}' WHERE id='EP-FIRST'");
  assert.equal((await authorizeStudioUpload(worker(),env,context)).ok,false);
  sql.exec("UPDATE creator_episodes SET script_json='{}' WHERE id='EP-FIRST'");
  const arms = await Promise.all([worker(),worker()].map(db=>authorizeStudioUpload(db,env,context)));
  assert.equal(arms.filter(x=>x.ok).length,1);
  assert.equal((await checkStudioClaim(worker(),env,context)).ok,false);
  assert.equal((await checkStudioClaim(worker(),env,context,{allowUploadArmed:true})).ok,true);
  sql.exec("UPDATE omega_control_state SET kill_epoch=10");
  assert.equal((await checkStudioClaim(worker(),env,context,{allowUploadArmed:true})).ok,false);
  assert.equal((await claimStudioEpisode(worker(),env,{...context,runAttempt:2})).ok,false);
  sql.exec("UPDATE omega_control_state SET kill_epoch=9");
  assert.equal((await completeStudioReceipt(worker(), env, context, { status:'rendered_artifact_ready',qaJson:'{}' })).ok,false);
  const scheduled = { status:'youtube_upload_scheduled',externalId:'fixtureId01',youtubeUrl:'https://youtube.com/shorts/fixtureId01',qaJson:'{}' };
  assert.equal((await completeStudioReceipt(worker(), env, context, scheduled)).ok,true);
  assert.equal((await completeStudioReceipt(worker(), env, context, scheduled)).ok,false);
  assert.equal(sql.prepare("SELECT publish_status FROM creator_episodes WHERE id='EP-FIRST'").get().publish_status,scheduled.status);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM creator_production_state WHERE state='PUBLISHED'").get().n,0);
  sql.exec(`INSERT INTO creator_episodes VALUES
    ('EP-SAFE-RECOVERY','tamanina_space','{}','ypp_approved_ready_to_render',NULL,NULL,NULL,NULL,NULL)`);
  const recovery = {...args,episodeId:'EP-SAFE-RECOVERY'};
  const original = await claimStudioEpisode(worker(),env,recovery);
  assert.equal(original.ok,true);
  let conclusion='cancelled', runStatus='in_progress', reads=0;
  const transport=t.mock.method(globalThis,'fetch',async (url,opts)=>{
    reads++;
    assert.equal(opts.method,'GET');
    assert.equal(opts.redirect,'manual');
    assert.equal(url,'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/runs/11/attempts/1');
    return Response.json({id:11,run_attempt:1,workflow_id:441625852,repository:{full_name:'engmahmoud2057-netizen/p2media-studio'},
      head_sha:args.deploySha,status:runStatus,conclusion});
  });
  const recoverEnv={...env,GITHUB_DISPATCH_TOKEN:'offline-credential'};
  const next={...recovery,runAttempt:2};
  assert.equal((await claimStudioEpisode(worker(),recoverEnv,next)).ok,false);
  runStatus='completed';conclusion='failure';
  const recovered = await Promise.all([worker(),worker()].map(db=>claimStudioEpisode(db,recoverEnv,next)));
  assert.equal(recovered.filter(x=>x.ok).length,1);
  const resumed=recovered.find(x=>x.ok).studio_claim;
  assert.deepEqual(resumed.reconciled_predecessors.map(({run_id,run_attempt,conclusion})=>[run_id,run_attempt,conclusion]),[['11',1,'failure']]);
  assert.equal((await authorizeStudioUpload(worker(),recoverEnv,{...recovery,claimId:resumed.claim_id})).ok,false);
  assert.equal((await authorizeStudioUpload(worker(),recoverEnv,{...next,claimId:resumed.claim_id})).ok,true);
  const readsAfterArm=reads;
  assert.equal((await claimStudioEpisode(worker(),recoverEnv,{...next,runAttempt:3})).ok,false);
  assert.equal(reads,readsAfterArm,'an armed upload is never handed off');
  transport.mock.restore();

  sql.exec(`INSERT INTO creator_episodes VALUES
    ('EP-QA-MISSED','tamanina_space','{}','ypp_approved_ready_to_render',NULL,NULL,NULL,NULL,NULL)`);
  const missed = {...args,episodeId:'EP-QA-MISSED'};
  const past = await claimStudioEpisode(worker(),env,missed);
  const blocked = {status:'qa_blocked_needs_fix',qaJson:JSON.stringify({
    verdict:'QA_UNVERIFIED', issues:['Full audiovisual Vision QA did not run on the final artifact.'],
  })};
  assert.equal((await completeStudioReceipt(worker(),env,{...missed,claimId:past.studio_claim.claim_id},blocked)).ok,true);
  const newRelease = 'c'.repeat(40);
  const newEnv = {...env,CF_PAGES_COMMIT_SHA:newRelease,GEMINI_API_KEY:'free-credential-fixture',P2MEDIA_GEMINI_CONFIRMED_FREE_TIER:'true'};
  const keyProof = createHmac('sha256', newEnv.GEMINI_API_KEY)
    .update(`studio-final-qa:tamanina_space:55:1:${newRelease}`).digest('hex');
  const retry = {...missed,runId:'55',deploySha:newRelease,keyProof,explicitEpisode:true};
  assert.equal((await claimStudioEpisode(worker(),newEnv,{...retry,keyProof:'0'.repeat(64)})).ok,false);
  assert.equal((await claimStudioEpisode(worker(),newEnv,{...retry,explicitEpisode:false})).ok,false);
  const retryAttempts = await Promise.all([worker(),worker()].map(db=>claimStudioEpisode(db,newEnv,retry)));
  assert.equal(retryAttempts.filter(x=>x.ok).length,1);
  const retryProof = retryAttempts.find(x=>x.ok).studio_claim;
  assert.equal(retryProof.final_qa_model,'gemini-3.8-flash');
  assert.equal(retryProof.qa_recovery.prior_run_id,missed.runId);
  const retried = {...retry,claimId:retryProof.claim_id};
  assert.equal((await completeStudioReceipt(worker(),newEnv,retried,blocked)).ok,true);
  assert.equal((await claimStudioEpisode(worker(),newEnv,retry)).ok,false);
  sql.close();
});

test('native publication readback requires exact provider ownership and updates the original Studio receipt once', async t => {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const owner = 'UCoB5AoiEPpWCSI0IWZ9b3IA';
  sql.exec(`CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY,scope TEXT,channel_id TEXT,status TEXT,response_json TEXT);
    CREATE TABLE creator_episodes(id TEXT PRIMARY KEY,channel_id TEXT,publish_status TEXT,youtube_video_id TEXT,updated_at TEXT);
    CREATE TABLE creator_channels(id TEXT,auto_pilot_enabled INTEGER,youtube_channel_id TEXT);
    CREATE TABLE omega_control_state(id TEXT,kill_switch_active INTEGER,kill_epoch INTEGER);
    CREATE TABLE creator_production_state(episode_id TEXT PRIMARY KEY,channel_id TEXT,state TEXT,prev_state TEXT,
      publish_idempotency_key TEXT,published_external_id TEXT,checkpoints_json TEXT,updated_at TEXT);
    INSERT INTO creator_channels VALUES ('tamanina_space',1,'${owner}');
    INSERT INTO omega_control_state VALUES ('global',0,9);
    INSERT INTO creator_episodes VALUES ('EP-ONE','tamanina_space','youtube_upload_scheduled','fixtureId01','2020-01-01');
    INSERT INTO omega_idempotency_keys VALUES ('studio-active:tamanina_space:EP-ONE','studio_atomic_claim','tamanina_space',
      'COMPLETED','{"external_id":"fixtureId01","outcome":"youtube_upload_scheduled"}');`);
  const db = { async batch(queries) {
    sql.exec('BEGIN');
    try {
      const results = queries.map(query => query.run());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  }, prepare(query) { return { bind(...args) { return {
    all: () => ({ results: sql.prepare(query).all(...args) }),
    run: () => ({ success: true, meta: sql.prepare(query).run(...args) }),
  }; } }; } };
  const env = { DB: db, P2MEDIA_RUNTIME_ENV:'production', TAMANINA_YOUTUBE_CLIENT_ID:'fixture',
    TAMANINA_YOUTUBE_CLIENT_SECRET:'fixture', TAMANINA_YOUTUBE_REFRESH_TOKEN:'fixture' };
  const video = { id:'fixtureId01', snippet:{ channelId:owner, publishedAt:'2020-01-01T12:00:00Z' },
    status:{ uploadStatus:'processed', privacyStatus:'private' } };
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (raw, options) => {
    const url = new URL(raw);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token:'fixture-token' });
    assert.equal(url.origin + url.pathname, 'https://www.googleapis.com/youtube/v3/videos');
    assert.equal(url.searchParams.get('id'), 'fixtureId01');
    assert.equal(options.headers.authorization, 'Bearer fixture-token');
    assert.equal(options.method, undefined);
    reads++;
    return Response.json({ items:[video] });
  });
  const run = () => reconcileStudioYouTubePublications(env, { channelId:'tamanina_space', episodeId:'EP-ONE' });
  assert.equal((await run()).pending, 1);
  video.status.privacyStatus = 'public';
  video.snippet.channelId = 'UCVoin1SjeWKxNMf4RGuq7PA';
  assert.equal((await run()).pending, 1);
  video.snippet.channelId = owner;
  assert.equal((await run()).verified[0]?.video_id, 'fixtureId01');
  assert.equal((await run()).status, 'NO_MATCHING_STUDIO_UPLOADS');
  assert.equal(reads, 3);
  assert.equal(sql.prepare('SELECT publish_status FROM creator_episodes').get().publish_status, 'published_youtube_verified');
  const production = sql.prepare('SELECT * FROM creator_production_state').get();
  assert.equal(production.state, 'PUBLISHED');
  assert.equal(production.published_external_id, 'fixtureId01');
  assert.equal(JSON.parse(production.checkpoints_json).publication_readback.published_at, '2020-01-01T12:00:00.000Z');
  assert.equal(JSON.parse(sql.prepare('SELECT response_json FROM omega_idempotency_keys').get().response_json).outcome, 'youtube_upload_scheduled');
});
