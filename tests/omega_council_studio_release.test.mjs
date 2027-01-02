import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { cairoNow, ensureCreatorTables } from '../functions/_creator-core.js';
import { generateEpisodeWithAgents, onRequest, runQaAutoRemediationSweep } from '../functions/api/episodes.js';
import { ensureBudgetAndStateTables } from '../functions/_budget-controller.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

async function fixture() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    async batch(statements) { const out=[]; for (const statement of statements) out.push(await statement.run()); return out; },
    prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    },
  };
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  await ensureBudgetAndStateTables(DB);
  const { date, iso } = cairoNow();
  // Existing legacy, same-day D1 record appears executable but has no receipt.
  sql.prepare(`INSERT INTO creator_meetings
    (id,channel_id,meeting_date,meeting_slot,live_stats_json,outliers_json,decision_json,model_used,created_at)
    VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', '{}', '[]', ?, 'legacy_claim', ?)`)
    .run('CMTG-existing', date, JSON.stringify({ today_primary_slot: { topic_ar: 'موضوع سابق' }, studio_release_approved: true }), iso);
  async function request(path, body) {
    return onRequest({
      request: new Request('https://fixture.invalid/api/episodes' + path, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: 'Bearer offline-studio' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env: { DB, STUDIO_BRIDGE_KEY: 'offline-studio', CF_PAGES_COMMIT_SHA: 'a'.repeat(40), P2MEDIA_RUNTIME_ENV: 'production' },
    });
  }
  return { DB, sql, request };
}

test('production direct or API generation cannot consume Council without a trusted release or fall back to a static topic', async t => {
  const f = await fixture();
  const network = t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const manualFast = await generateEpisodeWithAgents({ DB: f.DB, P2MEDIA_RUNTIME_ENV: 'production' }, {
    channelId: 'tamanina_space', fastOnDemand: true, topic: 'a topic cannot override autonomous intent',
  });
  assert.equal(manualFast.status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  for (const payload of [
    { meeting_id: 'CMTG-existing' },
    { meeting_id: 'CMTG-existing', topic: 'still linked to a meeting', studio_release_approved: true },
    { topic: '' },
    { topic: 'forced provider', strict_hydrogen: true },
  ]) {
    const response = await f.request('', { action: 'generate', channel_id: 'tamanina_space', ...payload });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  }
  const get = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal(get.status, 409);
  assert.equal((await get.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_episodes').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_meetings').get().n, 1);
  assert.equal(network.mock.calls.length, 0);
});

test('a previously queued production episode still reaches Studio without a new Council run', async t => {
  const f = await fixture();
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const { iso } = cairoNow();
  f.sql.prepare(`INSERT INTO creator_episodes
    (id,channel_id,meeting_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at)
    VALUES ('EP-existing','tamanina_space','CMTG-existing','عنوان','مقدمة','وصف','{"verse_mode":"REFLECTION_ONLY","scenes":[{},{},{}],"workday_provenance":{"slot":"primary","agt07_review":{"decision":"APPROVE","trace_id":"fixture"}}}','{}','{}','ypp_approved_ready_to_render',?,?)`)
    .run(iso, iso);
  const read = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal((await read.json()).status, 'STUDIO_ATOMIC_CLAIM_REQUIRED');
  const base = {action:'claim_studio_episode', channel_id:'tamanina_space', run_attempt:1, deploy_sha:'a'.repeat(40)};
  const approvedScript=f.sql.prepare("SELECT script_json FROM creator_episodes WHERE id='EP-existing'").get().script_json;
  f.sql.exec("UPDATE creator_episodes SET script_json='{}' WHERE id='EP-existing'");
  assert.equal((await (await f.request('',{...base,run_id:'1999'})).json()).status,'AGT07_HOLD');
  f.sql.prepare("UPDATE creator_episodes SET script_json=? WHERE id='EP-existing'").run(approvedScript);
  const [scheduled, manual] = await Promise.all([
    f.request('', {...base, run_id:'2001'}),
    f.request('', {...base, run_id:'2002', episode_id:'EP-existing'}),
  ]);
  assert.deepEqual([scheduled.status,manual.status].sort(),[200,409]);
  const winner = await (scheduled.ok ? scheduled : manual).json();
  assert.equal(winner.episode.id, 'EP-existing');
  const replay = await f.request('', {...base, episode_id:'EP-existing',run_id:winner.studio_claim.run_id});
  assert.equal((await replay.json()).status,'STUDIO_EPISODE_ALREADY_CLAIMED');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_episodes').get().n, 1);
  f.sql.exec("UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'p2tech_yt'");
  const wrongChannel = await f.request('?next_for_studio=true&channel_id=p2tech_yt&episode_id=EP-existing');
  assert.equal(wrongChannel.status, 404);
  const pausedZozo = await f.request('?next_for_studio=true&channel_id=zozo_crew&episode_id=EP-existing');
  assert.equal((await pausedZozo.json()).status, 'STUDIO_CHANNEL_NOT_ACTIVE');
  f.sql.exec("UPDATE creator_episodes SET youtube_video_id = 'already-published' WHERE id = 'EP-existing'");
  const alreadyPublished = await f.request('?next_for_studio=true&channel_id=tamanina_space&episode_id=EP-existing');
  assert.equal(alreadyPublished.status, 404);
  f.sql.exec("UPDATE creator_episodes SET youtube_video_id = NULL WHERE id = 'EP-existing'");
  f.sql.prepare("INSERT INTO creator_production_state (episode_id, channel_id, state, updated_at) VALUES (?, ?, 'CANCELLED', ?)")
    .run('EP-existing', 'tamanina_space', iso);
  const cancelled = await f.request('?next_for_studio=true&channel_id=tamanina_space&episode_id=EP-existing');
  assert.equal(cancelled.status, 404);
  const noEligible = await f.request('?next_for_studio=true&channel_id=tamanina_space');
  assert.equal((await noEligible.json()).status, 'COUNCIL_STUDIO_RELEASE_UNVERIFIED');
  const idle = await f.request('', { ...base, run_id: '2010' });
  assert.equal(idle.status, 200);
  assert.deepEqual(await idle.json(), { ok: true, status: 'STUDIO_QUEUE_EMPTY', episode: null });
});

test('Studio artifact receipt never claims publication or mutates another channel', async t => {
  const f = await fixture();
  await ensureBudgetAndStateTables(f.DB);
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const { iso } = cairoNow();
  f.sql.prepare(`INSERT INTO creator_episodes
    (id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at)
    VALUES ('EP-ART-1','tamanina_space','عنوان','مقدمة','وصف','{"verse_mode":"REFLECTION_ONLY","scenes":[{},{},{}],"workday_provenance":{"slot":"primary","agt07_review":{"decision":"APPROVE","trace_id":"fixture"}}}','{}','{}','ypp_approved_ready_to_render',?,?)`)
    .run(iso, iso);
  const core = {episode_id:'EP-ART-1', channel_id:'tamanina_space', run_id:'2003', run_attempt:1, deploy_sha:'a'.repeat(40)};
  const claim = await (await f.request('', {...core,action:'claim_studio_episode'})).json();
  assert.equal(claim.status,'STUDIO_EPISODE_CLAIMED');
  const base = {...core,action:'mark_published',claim_id:claim.studio_claim.claim_id,qa_report:{verdict:'PASS',can_export_publish:true}};
  let r=await f.request('', {...base, channel_id:'p2tech_yt', publish_status:'rendered_artifact_ready'});
  assert.equal((await r.json()).status,'STUDIO_CLAIM_OR_SCOPE_REQUIRED');
  r=await f.request('', {...base,publish_status:'published_youtube_verified'});
  assert.equal((await r.json()).status,'STUDIO_EXTERNAL_OR_ARTIFACT_RECEIPT_REQUIRED');
  r=await f.request('', {...base,publish_status:'rendered_artifact_ready'});
  assert.equal(r.status,409);
  assert.equal((await r.json()).status,'STUDIO_MEDIA_PROOF_REQUIRED');
  const qa={can_export_publish:true,verdict:'PASS',evidence_scope:'FULL_AUDIOVISUAL_MODEL_REVIEW',
    model:'gemini-3.8-flash',response_id:'provider-fixture',artifact_sha256:'b'.repeat(64),
    score:84,lip_sync_ok:true,pronunciation_ok:true,captions_ok:true,issues:[],
    media_receipt:{video_sha256:'b'.repeat(64),audio_sha256:'a'.repeat(64),video_bytes:90000,audio_bytes:960044,audio_seconds:10,sample_rate:48000,mean_db:-19}};
  r=await f.request('', {...base,publish_status:'rendered_artifact_ready',qa_report:qa});
  const result=await r.json();
  assert.equal(r.status,200,JSON.stringify(result));
  assert.equal(result.publish_verified,false);
  assert.deepEqual({...f.sql.prepare("SELECT publish_status, youtube_video_id FROM creator_episodes WHERE id='EP-ART-1'").get()},
    {publish_status:'rendered_artifact_ready', youtube_video_id:''});
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM creator_production_state WHERE episode_id='EP-ART-1'").get().n,0);
});

test('technical QA recheck budget survives Studio settlements of the same artifact and restarts only for a new render', async t => {
  const f = await fixture();
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider calls allowed'));
  const { iso } = cairoNow();
  f.sql.prepare(`INSERT INTO creator_episodes
    (id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at)
    VALUES ('EP-RC-1','tamanina_space','عنوان','مقدمة','وصف','{"verse_mode":"REFLECTION_ONLY","scenes":[{},{},{}],"workday_provenance":{"slot":"primary","agt07_review":{"decision":"APPROVE","trace_id":"fixture"}}}','{}','{}','ypp_approved_ready_to_render',?,?)`)
    .run(iso, iso);
  let run = 3000;
  const stored = () => JSON.parse(f.sql.prepare("SELECT qa_report_json FROM creator_episodes WHERE id='EP-RC-1'").get().qa_report_json);
  const status = () => f.sql.prepare("SELECT publish_status FROM creator_episodes WHERE id='EP-RC-1'").get().publish_status;
  const age = (patch) => f.sql.prepare("UPDATE creator_episodes SET qa_report_json=? WHERE id='EP-RC-1'").run(JSON.stringify(patch(stored())));
  const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString();
  // One Studio run whose Gemini chain stayed unavailable. Like the real runner, it reports nothing about earlier rechecks.
  async function studioRun(artifact, extra = {}) {
    run += 1;
    const core = { episode_id: 'EP-RC-1', channel_id: 'tamanina_space', run_id: String(run), run_attempt: 1, deploy_sha: 'a'.repeat(40) };
    const claim = await (await f.request('', { ...core, action: 'claim_studio_episode' })).json();
    assert.equal(claim.status, 'STUDIO_EPISODE_CLAIMED', JSON.stringify(claim));
    const settled = await (await f.request('', {
      ...core, action: 'mark_published', claim_id: claim.studio_claim.claim_id, publish_status: 'qa_recheck_pending',
      qa_report: { verdict: 'QA_UNVERIFIED', can_export_publish: false, qa_failure_kind: 'technical_provider_unavailable',
        artifact_sha256: artifact, issues: ['503'], ...extra },
    })).json();
    assert.equal(settled.status, 'qa_recheck_pending', JSON.stringify(settled));
  }
  const sweep = () => runQaAutoRemediationSweep(
    { DB: f.DB, GITHUB_DISPATCH_TOKEN: 'offline-tok', P2MEDIA_RUNTIME_ENV: 'production' },
    { channelId: 'tamanina_space', maxSubstantive: 0,
      fetchImpl: async url => (String(url).includes('/runs?') ? Response.json({ workflow_runs: [] }) : { ok: true, status: 204 }) },
  );
  const artifactA = 'b'.repeat(64);

  await studioRun(artifactA);
  assert.equal(stored().qa_recheck.retries, 0);
  for (const [retry, backoff] of [[1, 15], [2, 30], [3, null]]) {
    assert.equal((await sweep()).recheck_details[0].retry, retry);
    const dispatchedAt = stored().qa_recheck.last_dispatched_at;
    // A runner cannot hand itself a fresh budget either.
    await studioRun(artifactA, { qa_recheck: { retries: 0 }, technical_revivals: 0 });
    assert.equal(stored().qa_recheck.retries, retry, 'settlement must not reset the bounded retry counter');
    assert.equal(stored().qa_recheck.last_dispatched_at, dispatchedAt, 'settlement must not erase the backoff clock');
    const early = (await sweep()).recheck_details[0];
    assert.equal(early.action, backoff ? 'DEFERRED_TECHNICAL_BACKOFF' : 'WAITING_FINAL_RETRY_COMPLETION');
    if (backoff) assert.equal(early.cooldown_minutes, backoff);
    age(qa => ({ ...qa, qa_recheck: { ...qa.qa_recheck, last_dispatched_at: ago(61) } }));
  }
  assert.equal((await sweep()).recheck_details[0].action, 'ESCALATED_QA_EXHAUSTED');
  assert.equal(status(), 'qa_exhausted_escalated');

  // The revival round (max 2) is part of the same budget and must survive its own settlement too.
  age(qa => ({ ...qa, escalated_at: ago(61) }));
  const revived = await sweep();
  assert.equal(revived.technical_revivals, 1);
  assert.equal(revived.recheck_details[0].retry, 1);
  await studioRun(artifactA);
  assert.equal(stored().technical_revivals, 1);
  assert.equal(stored().qa_recheck.retries, 1);

  // A genuinely new render starts its own recheck budget.
  await studioRun('c'.repeat(64));
  assert.equal(stored().qa_recheck.retries, 0);
  assert.equal(stored().qa_recheck.last_dispatched_at ?? null, null);
  assert.equal(stored().technical_revivals ?? 0, 0);
});

test('arm requires QA and timeout or replay cannot issue a second upload admission', async t => {
  const f=await fixture();
  t.mock.method(globalThis,'fetch',async()=>assert.fail('no external calls'));
  const {iso}=cairoNow();
  f.sql.prepare(`INSERT INTO creator_episodes
    (id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at)
     VALUES ('EP-ARM-1','tamanina_space','عنوان','مقدمة','وصف','{"verse_mode":"REFLECTION_ONLY","scenes":[{},{},{}],"workday_provenance":{"slot":"primary","agt07_review":{"decision":"APPROVE","trace_id":"fixture"}}}','{}','{}','ypp_approved_ready_to_render',?,?)`).run(iso,iso);
  const args={channel_id:'tamanina_space',episode_id:'EP-ARM-1',run_id:'2004',run_attempt:1,deploy_sha:'a'.repeat(40)};
  const accepted=await (await f.request('',{...args,action:'claim_studio_episode'})).json();
  const arm={...args,claim_id:accepted.studio_claim.claim_id,action:'arm_studio_upload'};
  assert.equal((await (await f.request('',arm)).json()).status,'STUDIO_QA_NOT_APPROVED');
  assert.equal((await (await f.request('',{...arm,qa_report:{can_export_publish:true}})).json()).status,'STUDIO_QA_NOT_APPROVED');
  const approved={...arm,qa_report:{can_export_publish:true, verdict:'PASS', evidence_scope:'FULL_AUDIOVISUAL_MODEL_REVIEW',
    model:'gemini-3.8-flash', response_id:'provider-fixture', artifact_sha256:'b'.repeat(64),
    score:84, lip_sync_ok:true, pronunciation_ok:true, captions_ok:true, issues:[]}};
  assert.equal((await (await f.request('',{...approved,qa_report:{...approved.qa_report,response_id:null}})).json()).status,'STUDIO_QA_NOT_APPROVED');
  assert.equal((await (await f.request('',{...approved,qa_report:{...approved.qa_report,evidence_scope:'CONTACT_SHEET_ONLY'}})).json()).status,'STUDIO_QA_NOT_APPROVED');
  assert.equal((await (await f.request('',approved)).json()).status,'STUDIO_QA_NOT_APPROVED');
  approved.qa_report.media_receipt={video_sha256:'b'.repeat(64),audio_sha256:'a'.repeat(64),
    video_bytes:90000,audio_bytes:960044,audio_seconds:10,sample_rate:48000,mean_db:-19};
  const both=await Promise.all([f.request('',approved),f.request('',approved)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  for (const code of ['YT_AUTH_ERROR','YT_QUOTA_EXCEEDED','YT_PUBLISH_BLOCKED']) {
    const response=await f.request('',{...args,claim_id:accepted.studio_claim.claim_id,action:'studio_youtube_error',code});
    assert.equal((await response.json()).status,code);
    assert.ok(f.sql.prepare("SELECT 1 FROM omega_audit_log WHERE action='YT_PUBLISH_ERROR' AND outcome=?").get(code));
    assert.equal(f.sql.prepare("SELECT status FROM omega_idempotency_keys WHERE idempotency_key=?").get(accepted.studio_claim.claim_id).status,'UPLOAD_ARMED');
  }
  const second=await f.request('',{...args,run_id:'2005',action:'claim_studio_episode'});
  assert.equal((await second.json()).status,'STUDIO_EPISODE_ALREADY_CLAIMED');
  assert.equal(f.sql.prepare("SELECT status FROM omega_idempotency_keys WHERE idempotency_key=?")
    .get(accepted.studio_claim.claim_id).status,'UPLOAD_ARMED');
  assert.equal(f.sql.prepare("SELECT youtube_video_id FROM creator_episodes WHERE id='EP-ARM-1'").get().youtube_video_id,'');
});

test('explicit production Tamanina topic without a model cannot write a fixed script or YPP approval', async t => {
  const f = await fixture();
  t.mock.method(globalThis, 'fetch', async () => assert.fail('no external provider call expected'));
  const response = await f.request('', { action:'generate', channel_id:'tamanina_space', topic:'مهمة خاصة بموضوع جديد' });
  assert.equal((await response.json()).status,'TAMANINA_GENERATION_UNVERIFIED');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_episodes').get().n,0);
});

test('unmeasured critics do not claim that the draft is good', async () => {
  const {roastAndSelectWithKhaled,evaluateAndSharpenComedy} = await import('../functions/api/episodes.js');
  const input = {channel:{id:'p2tech_yt'},episodeData:{script:{scenes:[{voiceover:'draft'}]}}};
  const {khaledReport} = await roastAndSelectWithKhaled({},input);
  const {comedyReport} = await evaluateAndSharpenComedy({},input);
  assert.equal(khaledReport.critic_score_10,null);
  assert.equal(khaledReport.status,'NOT_EVALUATED');
  assert.equal(comedyReport.comedy_score,null);
  assert.equal(comedyReport.verdict,'NOT_EVALUATED');
});

test('Vision webhook rejects incomplete or string verdicts with no invented score', async t => {
  const {onRequestPost} = await import('../functions/api/vision-qa.js');
  let verdict;
  t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(verdict)}]}}]}));
  const call = mode => onRequestPost({env:{STUDIO_BRIDGE_KEY:'offline-studio',GEMINI_API_KEY:'fixture'},request:new Request('https://fixture.invalid/api/vision-qa',{
    method:'POST',headers:{authorization:'Bearer offline-studio'},body:JSON.stringify({mode,contact_sheet_base64:'A'.repeat(1200)}),
  })});
  for (const [mode,value] of [
    ['modern_graphic_art_review',{passed:true}],
    ['zozo_character_qa',{passed:'false',severity:'none',panel_issues:[]}],
  ]) {
    verdict=value;
    const r=await call(mode);
    assert.equal(r.status,502);
    const body=await r.json();
    assert.equal(body.status,'UNAVAILABLE');
    assert.equal(body.passed,false);
    assert.equal(body.art_score,undefined);
  }
  verdict={passed:true,severity:'none',art_score:91,needs_art_upgrade:false,panel_issues:[]};
  assert.equal((await (await call('modern_graphic_art_review')).json()).art_score,91);
});
