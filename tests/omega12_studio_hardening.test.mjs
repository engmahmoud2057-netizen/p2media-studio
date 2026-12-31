import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
function makeSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        _q: query,
        _a: args,
        async first() {
          return sql.prepare(query).get(...args) || null;
        },
        async all() {
          return { results: sql.prepare(query).all(...args) };
        },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      // Model D1 batch transaction boundaries even when two consumers race.
      sql.exec('BEGIN IMMEDIATE');
      try {
        const results=stmts.map(s=>({success:true,meta:{changes:sql.prepare(s._q).run(...s._a).changes}}));
        sql.exec('COMMIT');
        return results;
      } catch (err) { sql.exec('ROLLBACK');throw err; }
    },
  };
  return { sql, DB };
}
import {studioCall,checkpoint,deferStudioStep,retryDelay} from '../functions/_studio-flight.js';
import {eligibleStudioRevision,resumeData,writerContext,planVerdicts,validateDraft,lessonStatement,MAX_REVISIONS} from '../functions/_studio-remediation.js';
import {releasePolicy,pullReserve,checkBeforeStudio} from '../functions/_studio-reserve.js';
import {parseValidSurahAyahRef as parse,loadRecent14DayTopicsAndVerses,detect14DayMeetingRepetition} from '../functions/api/meeting.js';
import {cairoNow,extractJsonSafe} from '../functions/_creator-core.js';
import {getDeepSeekDailyQuotaUsage} from '../functions/_omega-dual-intelligence.js';
import {readTelegramShift} from '../functions/_omega-telegram-shift.js';
import {reapStaleIdempotencyLocks} from '../functions/_omega-autonomous-institution.js';
import {recordNaturalWorkdayPublishingDecision} from '../functions/_omega-public-workday.js';
import {resolveCronJob,OMEGA_AUDIT_CRON} from '../cron_dispatcher/src/index.js';

const channel='tamanina_space',date='2026-12-20',slot='primary',clock={date,hhmm:'16:15'};
const yes=async()=>true;
function fixture(){
  const {sql,DB:db}=makeSqliteD1();
  sql.exec(`CREATE TABLE omega_idempotency_keys(idempotency_key TEXT PRIMARY KEY,scope,channel_id,correlation_id,status,response_json,created_at,updated_at);
    INSERT INTO omega_idempotency_keys VALUES ('k','studio_workday_release','tamanina_space','old','IN_PROGRESS',NULL,NULL,datetime('now'));
    CREATE TABLE omega_audit_log(id PRIMARY KEY,actor,action,channel_id,correlation_id,outcome,detail_json,created_at);
    CREATE TABLE creator_channels(id PRIMARY KEY,auto_pilot_enabled);
    INSERT INTO creator_channels VALUES('tamanina_space',1);
    CREATE TABLE omega_control_state(id PRIMARY KEY,omega_enabled,kill_switch_active,kill_epoch);
    INSERT INTO omega_control_state VALUES('global',1,0,1);
    CREATE TABLE omega_activation_state(id PRIMARY KEY,operating_mode,auto_protection_active,p0_blockers_cleared);
    INSERT INTO omega_activation_state VALUES('global','LIVE_ADAPTIVE',0,1);
    CREATE TABLE omega_tasks(id PRIMARY KEY,status,checkpoint_json,channel_id,correlation_id,error_msg,updated_at,created_at);
    CREATE TABLE creator_meetings(id PRIMARY KEY,channel_id,meeting_date,decision_json,created_at);
    CREATE TABLE creator_production_state(episode_id,state,published_external_id);
    CREATE TABLE creator_episodes(id PRIMARY KEY,channel_id,title_ar,script_json,publish_status,ypp_verdict,youtube_video_id,tiktok_publish_id,created_at,updated_at);
    CREATE TABLE omega_execution_traces(execution_id PRIMARY KEY,employee_id,channel_id,actual_model_and_provider_json);
    CREATE TABLE employee_individual_memory(id PRIMARY KEY,channel_id,employee_id,lesson_date,lesson_ar,evidence_source,times_applied,created_at);`);
  sql.exec(readFileSync('migrations/0025_studio_reserve.sql','utf8'));
  const flight={db,key:'k',owner:'old',step:'writer',attempt:1,channel};
  return {db,sql,flight,read:()=>sql.prepare("SELECT * FROM omega_idempotency_keys WHERE idempotency_key='k'").get(),
    events:()=>sql.prepare('SELECT * FROM omega_audit_log').all()};
}
const anchored=ref=>({verse_mode:'AYAH_ANCHORED',surah_ayah_ref:ref,reciter_edition:'ar.husary',
  scenes:[{},{is_quran_recitation:true,voiceover:'',surah_ayah_ref:ref},{}]});
const review={decision:'APPROVE',trace_id:'trace'};
function stock(sql,script=anchored('9:51')){
  script.workday_provenance={slot,agt07_review:review};
  sql.exec(`INSERT INTO omega_execution_traces VALUES('trace','AGT-07','tamanina_space','{"provider_returned":true}');
    INSERT INTO omega_audit_log VALUES ('asset','studio','EVERGREEN_ASSETS_AND_REPETITION_VERIFIED','tamanina_space','E','PASS','{}','today');`);
  sql.prepare("INSERT INTO creator_episodes VALUES('E',?,'عنوان مختلف',?,'evergreen_reserved','MONETIZATION_SAFE',NULL,NULL,?,?)").run(channel,JSON.stringify(script),date,date);
  sql.exec(`INSERT INTO evergreen_reserve(channel_id,episode_id,approved_script_json,assets_receipt,approved_at)
    SELECT channel_id,id,script_json,'asset','today' FROM creator_episodes WHERE id='E'`);
}
function history(sql,created){
  sql.prepare("INSERT INTO creator_episodes VALUES ('H',?,'سابق',?,'published_youtube_verified','MONETIZATION_SAFE','vid',NULL,?,?)")
    .run(channel,JSON.stringify(anchored('9:51')),created,created);
}
async function decide(db,plan={},tasks=[]){
  return recordNaturalWorkdayPublishingDecision(db,{P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH:'true'},{
    channelId:channel,workdayDate:date,workdayId:'wd',episodeCount:2,createProductionTasks:false,slotDecisions:planVerdicts(plan,tasks)});
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('01 live heartbeat supersedes a lease older than the reaper TTL',async()=>{
  const {db,sql,flight,events,read}=fixture();
  sql.exec("UPDATE omega_idempotency_keys SET updated_at=datetime('now','-26 minutes')");
  await studioCall({...flight,interval:5,timeout:3000},async()=>{
    sql.exec("UPDATE omega_idempotency_keys SET updated_at=datetime('now','-26 minutes')");
    await sleep(60);
    await reapStaleIdempotencyLocks(db);
    return {model:'free'};
  });
  assert.equal(read().status,'IN_PROGRESS');
  assert.ok(events().some(e=>e.action==='LLM_CALL_HEARTBEAT'));
  assert.equal(events().at(-1).action,'LLM_CALL_COMPLETED');
});
test('02 hanging transport aborts, records timeout and immediately releases the lease',async t=>{
  const {flight,events,read}=fixture();
  let aborted=false;
  t.mock.method(globalThis,'fetch',(_,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>{aborted=true;reject(Error());})));
  await assert.rejects(studioCall({...flight,timeout:30},f=>f('https://api.sandbase.ai/v1/chat/completions')),/LLM_CALL_TIMEOUT/);
  await deferStudioStep(flight,{slot,attempts:1,code:'STUDIO_STEP_INTERRUPTED'},'writer','LLM_CALL_TIMEOUT');
  assert.equal(aborted,true);
  assert.equal(read().status,'RETRYABLE_TIMEOUT');
  assert.equal(events().at(-1).action,'LLM_CALL_TIMEOUT');
});
test('03 expired owner cannot checkpoint or defer on behalf of new owner',async()=>{
  const {sql,flight,read,db}=fixture();
  sql.exec("UPDATE omega_idempotency_keys SET correlation_id='new'");
  await assert.rejects(checkpoint(db,'k','old',{}),/FENCE_LOST/);
  assert.equal(await deferStudioStep(flight,{},'review','LLM_CALL_TIMEOUT'),'REVISION_FENCE_LOST');
  assert.equal(read().correlation_id,'new');
  assert.equal(read().response_json,null);
});
test('04 D1 draft and review resume without regenerating a completed step; interruptions bounded',async()=>{
  const {db,read}=fixture();
  await checkpoint(db,'k','old',{slot,attempts:1,code:'STUDIO_STEP_INTERRUPTED',checkpoint:{draft:{model:'m'},review,resumeCount:0}});
  const resumed=resumeData(JSON.parse(read().response_json),slot,[]);
  assert.deepEqual(resumed.checkpoint.review,review);
  assert.equal(resumed.attempts,1);
  assert.equal(resumeData(resumeData(resumed,slot,[]),slot,[]).attempts,2);
});
test('05 recovered stale lease only eligible before terminal cap',async()=>{
  const {sql,db,read}=fixture();
  sql.exec("UPDATE omega_idempotency_keys SET updated_at=datetime('now','-27 minutes')");
  await reapStaleIdempotencyLocks(db);
  assert.equal(read().status,'ABANDONED_STALE_LOCK');
  for (const n of [1,2,MAX_REVISIONS-1,MAX_REVISIONS,MAX_REVISIONS+1]) assert.equal(eligibleStudioRevision(read().status,{slot,code:'STUDIO_STEP_INTERRUPTED',attempts:n},slot),n<MAX_REVISIONS);
});
test('06 canonical reference repaired only from supplied unambiguous fields',async()=>{
  for (const ref of ['009:051','سورة ٩ آية ٥١','٩：٥١']){
    const script=anchored(ref);
    delete script.surah_ayah_ref;
    assert.equal((await validateDraft(channel,{script},parse)).ref,'9:51');
    assert.equal(script.scenes[1].surah_ayah_ref,'9:51');
  }
  for(const ref of [null,'9:900']) assert.equal((await validateDraft(channel,{script:anchored(ref)},parse)).error,'MISSING_SURAH_AYAH_REF');
});
test('07 stale claims and mismatched Uthmani quotations blocked; retain exact official text',async()=>{
  for(const notes of ['قديم 65:3','سورة ٦٥ آية ٣']) assert.equal((await validateDraft(channel,{script:anchored('9:51'),notes},parse)).reason,'BODY_REFERENCE_CONFLICT');
  const script=anchored('9:51');
  script.ayah_text='مختلف';
  const source=async()=>Response.json({data:{edition:{identifier:'quran-uthmani'},surah:{number:9},numberInSurah:51,text:'نَصّ'}});
  assert.equal((await validateDraft(channel,{script},parse,source)).reason,'UTHMANI_MISMATCH');
  script.ayah_text='نص';
  await validateDraft(channel,{script},parse,source);
  assert.equal(script.ayah_text,'نَصّ');
});
test('08 reflection strips stale metadata but rejects recitation claims',async()=>{
  const script={verse_mode:'REFLECTION_ONLY',reciter_edition:'stale',surah_ayah_ref:'9:51',scenes:[{}]};
  assert.equal((await validateDraft(channel,{script},parse)).ref,null);
  assert.equal(script.reciter_edition,undefined);
  script.scenes[0].voiceover='قال الله تعالى';
  assert.equal((await validateDraft(channel,{script},parse)).error,'UNVERIFIED_RECITATION');
});
test('09 deduped future lessons restricted to author, channel and non-disabled mode',async()=>{
  const {sql,db}=fixture();
  for(let i=0;i<2;i++){
    sql.exec("UPDATE omega_idempotency_keys SET status='COMPLETED'");
    await lessonStatement(db,'k',channel,'2026-12-19',{slot,attempts:2,initial_rejection:{code:'SPECIAL_SAMPLE'}},'reviewed').run();
  }
  assert.equal(sql.prepare('SELECT count(*) n FROM employee_individual_memory').get().n,1);
  assert.match(await writerContext(db,channel,date,{}),/SPECIAL_SAMPLE/);
  assert.doesNotMatch(await writerContext(db,'tech',date,{}),/SPECIAL_SAMPLE|BANNED_VERSES/);
  assert.equal((await validateDraft('tech',{script:{}},parse)).mode,'DISABLED');
});
test('10 both upfront and final checks use full 14/30 day history, excluding self',async()=>{
  for(const day of ['2026-12-01','2026-12-18']){
    const {sql,db}=fixture();stock(sql);
    const row=sql.prepare("SELECT * FROM creator_episodes WHERE id='E'").get();
    assert.equal(await checkBeforeStudio(db,row,date),null);
    history(sql,day);
    const window=await loadRecent14DayTopicsAndVerses(db,channel,date,{forEpisodeRelease:true});
    const proposal={today_primary_slot:{surah_ayah_ref:'9:51'}};
    assert.ok(detect14DayMeetingRepetition(proposal,window).repeated);
    assert.match(await checkBeforeStudio(db,row,date),day.endsWith('01')?/30D/:/14D/);
  }
});


test('11 discarded concept creates a fresh bounded replacement, not a polishing instruction',async()=>{
  const {db}=fixture();
  await decide(db,{today_primary_slot:{decision:'REJECT_IDEA'}});
  assert.equal((await releasePolicy(db,channel,date)).slots.primary,'REJECT_IDEA');
  assert.equal(eligibleStudioRevision('FAILED_RETRYABLE',{slot,code:'REJECT_IDEA'},slot),true);
  const fresh=resumeData({slot,code:'REJECT_IDEA'},slot,[]);
  assert.equal(fresh.attempts,1);
  assert.equal(fresh.checkpoint,undefined);
});
test('12 explicit Hajar hold dominates standing release and Karim approval',async()=>{
  const {db}=fixture();
  const decision=await decide(db,{},[{owner_role_id:'AGT-07',artifact:{text_ar:'HOLD_FOR_PRODUCTION_RELEASE'}}]);
  assert.equal(decision.standing_release_auth_applied,false);
  assert.equal(decision.publish_action,'HOLD_FOR_PRODUCTION_RELEASE');
  assert.equal((await pullReserve(db,channel,clock,yes)).reason,'HOLD_FOR_PRODUCTION_RELEASE');
});
test('13 strategic day stop never consumes stock or logs empty queue',async()=>{
  const {db,sql,events}=fixture();stock(sql);
  await decide(db,{day_decision:'HOLD_DAY'});
  assert.equal((await pullReserve(db,channel,clock,yes)).reason,'HELD_BY_EXECUTIVE');
  assert.equal(events().length,1);
  assert.equal(sql.prepare('SELECT status FROM evergreen_reserve').get().status,'READY');
});
test('14 racing slots cannot share reserve, and new exclusions invalidate approvals',async()=>{
  const {db,sql}=fixture();stock(sql);await decide(db);
  const results=await Promise.all(['16:15','19:15'].map(hhmm=>pullReserve(db,channel,{date,hhmm},yes)));
  assert.equal(results.filter(r=>r.row).length,1);
  assert.equal(sql.prepare("SELECT count(*) n FROM omega_idempotency_keys WHERE status='COMPLETED'").get().n,1);
  for(const day of ['2026-12-01','2026-12-19']){
    const f=fixture();stock(f.sql);history(f.sql,day);await decide(f.db);
    assert.equal((await pullReserve(f.db,channel,clock,yes)).reason,'RESERVE_EMPTY');
    assert.ok(f.events().some(e=>e.action==='RESERVE_SKIPPED' && e.outcome.includes('REPEATED_VERSE')));
  }
});
test('15 empty cutoff or exhausted budget creates explicit D1 alert',async()=>{
  const {db,events,sql}=fixture();await decide(db);
  assert.equal((await pullReserve(db,channel,clock,yes)).reason,'RESERVE_EMPTY');
  sql.prepare('UPDATE omega_idempotency_keys SET idempotency_key=?,status=?,response_json=?')
    .run('studio-workday-release:'+channel+':'+date+':primary','COMPLETED_REJECTED','{"attempts":3}');
  assert.equal((await pullReserve(db,channel,{date,hhmm:'15:00'},yes)).reason,'RESERVE_EMPTY');
  assert.equal(events().filter(e=>e.action==='RESERVE_EMPTY').length,2);
});
test('16 bounded provider errors, refusals, fenced JSON, billing block and actual cost classification',async t=>{
  const {flight,events}=fixture();
  let status=429;
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status,headers:{'retry-after':'120'}}));
  for(status of [429,503,402]){
    await assert.rejects(studioCall(flight,async f=>{await f('https://api.sandbase.ai/v1/chat/completions');return null;}),e=>
      e.message==='PROVIDER_HTTP_'+status && (status===402 || (e.retryAfter>=120000 && e.retryAfter<121000)));
  }
  assert.equal(retryDelay('9000000'),86400000);
  const call=text=>studioCall({...flight,valid:r=>!!extractJsonSafe(r.text)},async()=>({text}));
  for (const invalid of ['','{"x":','refused']) await assert.rejects(call(invalid),/INVALID_PROVIDER_PAYLOAD/);
  await call('```json\n{"valid":1}\n```');
  assert.equal(JSON.parse(events().at(-1).detail_json).cost_status,'COST_UNREPORTED');
  await assert.rejects(studioCall(flight,async()=>({provider_response:{usage:{cost_usd:1}}})),/BILLING_BLOCKED/);
});
test('17 reserve slot idempotency persists after a lost response even with new stock',async()=>{
  const {db,sql}=fixture();stock(sql);await decide(db);
  assert.equal((await pullReserve(db,channel,clock,yes)).row.id,'E');
  assert.equal((await pullReserve(db,channel,clock,yes)).row,undefined);
  assert.throws(()=>sql.exec("UPDATE evergreen_reserve SET status='READY'"),/IMMUTABLE/);
});
test('18 live counts include production, preserve old partials, Cairo slots and UTC quota boundary',async()=>{
  const {db,sql}=fixture();
  sql.exec(`INSERT INTO omega_idempotency_keys VALUES ('founder-live-workday:tamanina_space:2026-12-20','founder_live_workday','tamanina_space','C','COMPLETED','{"workday_id":"W"}',NULL,NULL),
    ('founder-live-workday:tamanina_space:2026-12-18','founder_live_workday','tamanina_space','B','PARTIAL','{}',NULL,NULL);
    INSERT INTO omega_tasks VALUES ('1','COMPLETED','{}','tamanina_space','C',NULL,NULL,NULL);`);
  const read=()=>readTelegramShift({DB:db,CF_PAGES_COMMIT_SHA:'a'.repeat(40)},channel,date);
  assert.equal((await read()).counts_by_status.PENDING,0);
  sql.exec("INSERT INTO omega_tasks VALUES ('2','PENDING','{}','tamanina_space','C',NULL,NULL,NULL),('3','PENDING','{}','tamanina_space','C',NULL,NULL,NULL)");
  assert.equal((await read()).counts_by_status.PENDING,2);
  assert.equal((await read()).unreconciled_partials.length,0);
  assert.equal(sql.prepare("SELECT status FROM omega_idempotency_keys WHERE correlation_id='B'").get().status,'PARTIAL');
  for (const [utc,local] of [['08:15','10:15'],['14:15','16:15'],['17:15','19:15']]) {
    const ts=Date.parse(date+'T'+utc+':00Z');
    assert.equal(resolveCronJob(OMEGA_AUDIT_CRON,ts).cairo_slot,local);
    assert.equal(cairoNow(new Date(ts)).hhmm,local);
  }
  const midnight=Date.parse(date+'T00:00:00Z');
  assert.equal(cairoNow(new Date(midnight)).hhmm,'02:00');
  assert.equal((await getDeepSeekDailyQuotaUsage(null,'sandbase',midnight-1)).usage_date_utc,'2026-12-19');
  assert.equal((await getDeepSeekDailyQuotaUsage(null,'sandbase',midnight)).usage_date_utc,date);
});

import {councilLock,claimRecovery,countLessons,rejectedDraft,verifiedRefs} from '../functions/_studio-integrity.js';
import {backupTarget} from '../functions/_studio-backup.js';
import {rehearseClaim} from '../functions/_studio-stock.js';
import {measuredRequest,freeRoute,outbound} from '../functions/_studio-transport.js';
import {dispatchReset,OMEGA_HEARTBEAT_CRON} from '../cron_dispatcher/src/index.js';

function migrated() {
  const f=fixture();
  f.sql.exec(`ALTER TABLE creator_episodes ADD meeting_id;
    ALTER TABLE omega_execution_traces ADD retrieved_knowledge_ids_json;
    ALTER TABLE employee_individual_memory ADD last_applied_decision_id;
    ALTER TABLE employee_individual_memory ADD last_applied_at;
    CREATE TABLE omega_knowledge(id,channel_id,quarantined,source_deleted_at,expires_at);
    CREATE TABLE creator_agent_memory(id,channel_id);
    CREATE TABLE omega_synapse_playbooks(id,channel_id);
    CREATE TABLE omega_synapse_experiences(id,channel_scope);
    INSERT INTO omega_execution_traces VALUES('legacy','AGT-04','tamanina_space','{}','["EMEM-BC0317C4","EMEM-gone"]');
    INSERT INTO employee_individual_memory VALUES('EMEM-BC0317C4','tamanina_space','AGT-04','2026-12-19','{"rejection_code":"X"}','studio-revision:k',0,'today',NULL,NULL);`);
  for(const name of ['omega_curiosity_discoveries','salma_learning_findings','company_decision_ledger','omega_scientific_experiments','omega_collab_proposals','omega_forge_radar_signals'])
    f.sql.exec('CREATE TABLE '+name+'(id,channel_id)');
  f.sql.exec(readFileSync('migrations/0026_studio_integrity.sql','utf8'));
  return f;
}
test('council, writer, reserve use identical 14/30 exclusions; D1 rejects drift and inconsistent scenes',async()=>{
  const {sql,db}=migrated();
  const meeting=(id,day,ref)=>sql.prepare("INSERT INTO creator_meetings VALUES (?,?,?,?,?)").run(id,channel,day,JSON.stringify({today_primary_slot:{surah_ayah_ref:ref}}),day);
  meeting('A','2026-12-10','13:28');meeting('B','2026-11-29','2:3');meeting('M',date,'42:36');
  const w=await loadRecent14DayTopicsAndVerses(db,channel,date,{forEpisodeRelease:true});
  assert.deepEqual(w,await loadRecent14DayTopicsAndVerses(db,channel,date));
  assert.ok(w.verses_14d.includes('13:28')&&!w.verses_14d.includes('2:3')&&w.verses_30d.includes('2:3'));
  const script=anchored('65:3');script.workday_provenance={slot:'primary'};
  const save=()=>sql.prepare("INSERT INTO creator_episodes(id,channel_id,meeting_id,script_json) VALUES ('new',?,'M',?)").run(channel,JSON.stringify(script));
  assert.equal(councilLock({surah_ayah_ref:'42:36'},{ref:'65:3'}),'COUNCIL_AYAH_LOCK');
  assert.throws(save,/COUNCIL_AYAH_LOCK/);
  script.surah_ayah_ref='42:36';assert.throws(save,/COUNCIL_AYAH_LOCK/);
  script.scenes=anchored('42:36').scenes;save();
  assert.throws(()=>sql.exec("UPDATE creator_episodes SET script_json=json_set(script_json,'$.surah_ayah_ref','65:3')"),/COUNCIL_AYAH_LOCK/);
  sql.exec("UPDATE creator_episodes SET script_json=json_object('verse_mode','REFLECTION_ONLY','workday_provenance',json_object('slot','primary'))");
});
test('recovery enforces elapsed backoff, per-slot cap and independent keys',async()=>{
  const {db}=migrated();
  for(const [now,ok] of [[0,true],[899999,false],[900000,true],[4499999,false],[4500000,true],[99999999,false]])
    assert.equal(await claimRecovery(db,'slot',now),ok);
  assert.equal(await claimRecovery(db,'other',1),true);
});
test('reference quarantine, successful injection count and rejected payload retain literal evidence',async()=>{
  const {db,sql}=migrated();
  assert.equal(sql.prepare('SELECT ref FROM omega_orphan_refs').get().ref,'EMEM-gone');
  assert.deepEqual(await verifiedRefs(db,channel,'t',['EMEM-BC0317C4','EMEM-missing']),['EMEM-BC0317C4']);
  assert.equal(sql.prepare("SELECT count(*) n FROM omega_orphan_refs WHERE status='ORPHAN_REF'").get().n,2);
  const ids=[];assert.match(await writerContext(db,channel,date,{},[],1,ids),/X/);
  await countLessons(db,channel,ids,'tr');await countLessons(db,channel,ids,'tr');
  assert.equal(sql.prepare('SELECT times_applied FROM employee_individual_memory').get().times_applied,1);
  const notes=['تفاصيل'.repeat(80)],draft={original:'full'};
  sql.exec("UPDATE omega_idempotency_keys SET status='COMPLETED_REJECTED'");
  await rejectedDraft(db,'k','old',channel,1,draft,'MISSING_SURAH_AYAH_REF',notes).run();
  const log=sql.prepare('SELECT * FROM studio_rejected_drafts').get();
  assert.equal(log.failing_field,'script.surah_ayah_ref');assert.deepEqual(JSON.parse(log.payload),draft);assert.deepEqual(JSON.parse(log.notes_json),notes);
});
test('billing circuit breaker, telemetry, 40-request ceiling and protected fallback',async t=>{
  const {db,sql}=migrated();
  const model='deepseek/deepseek-v4.1-flash:free',url='https://api.sandbase.ai/v1/chat/completions';
  assert.ok(!freeRoute(url,'paid',{}));assert.ok(!freeRoute('https://unknown.com/chat/completions',model,{}));
  const verified=[{model:'@cf/openai/gpt-oss-120b',qualified:true,cost_usd:0}];
  for (const status of [429,503]) assert.equal(backupTarget(status,verified),verified[0].model);
  assert.equal(backupTarget(402,verified),null);assert.equal(backupTarget(503,[]),null);
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:402}));
  const env={DB:db,P2MEDIA_RUNTIME_ENV:'production'};
  await measuredRequest(env,async()=>{
    const request=()=>outbound(url,{method:'POST',body:JSON.stringify({model})});
    assert.equal((await request()).status,402);await assert.rejects(request,/BILLING_BLOCKED/);
  });
  assert.equal(mock.mock.callCount(),1);
  assert.equal(sql.prepare('SELECT cost_status FROM studio_transport_receipts WHERE http_status=402').get().cost_status,'COST_UNREPORTED');
  await measuredRequest(env,async()=>{
    for(let i=0;i<40;i++) await outbound('https://example.com/');
    await assert.rejects(outbound('https://example.com/'),/SUBREQUEST_BUDGET/);
  });
});
test('single reset cron window and non-publishing atomic claim restore READY',async t=>{
  const {db,sql}=fixture();stock(sql);
  assert.equal(await rehearseClaim(db,channel,'E','shadow-1'),true);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM evergreen_reserve WHERE status='READY' AND consumed_key IS NULL").get().n,1);
  const mock=t.mock.method(globalThis,'fetch',async()=>new Response('{}'));
  const midnight=Date.parse('2026-12-20T00:00:00Z');
  let now=midnight;
  for(const ts of [midnight,midnight+900000,midnight+86400000]) await dispatchReset({cron:OMEGA_HEARTBEAT_CRON,scheduledTime:ts},{STUDIO_BRIDGE_KEY:'test'},()=>now,async ms=>{now+=ms;});
  assert.equal(now,midnight+180000);assert.equal(mock.mock.callCount(),1);
});

test('final revision attempt can resume saved review once without replaying its writer',()=>{
  const prior={slot,attempts:MAX_REVISIONS,failure:'REVIEW_DEFERRED',checkpoint:{draft:{text:'draft'},episode:{},resumeCount:0}};
  assert.ok(eligibleStudioRevision('RETRYABLE_ERROR',prior,slot));
  assert.equal(resumeData(prior,slot,[]).attempts,MAX_REVISIONS);
  delete prior.checkpoint.draft;
  assert.equal(eligibleStudioRevision('RETRYABLE_ERROR',prior,slot),false);
});

test('D1 reads the full production decision prefix literally and honors a day hold across both slots',async()=>{
  const {db,sql}=fixture();stock(sql);
  await decide(db,{},[{owner_role_id:'AGT-01',artifact:{text_ar:JSON.stringify({
    slot_decisions:{primary:'APPROVE_SLOT',secondary:'HOLD_DAY'}
  })}}]);
  const prefix='natural-workday-sovereign:'+channel+':'+date+':';
  assert.ok(prefix.length>50);
  sql.function('glob',()=>{throw Error('LIKE or GLOB pattern too complex');});
  sql.function('like',()=>{throw Error('LIKE or GLOB pattern too complex');});
  assert.equal((await releasePolicy(db,channel,date)).held,true);
  assert.equal((await releasePolicy(db,channel,'2026-12-21')).held,false);
  assert.equal((await releasePolicy(db,'tamaninaXspace',date)).held,false);
  sql.prepare('UPDATE omega_dynamic_publish_decisions SET new_value_json=?').run('{');
  await assert.rejects(()=>releasePolicy(db,channel,date),SyntaxError);
  assert.equal(sql.prepare('SELECT status FROM evergreen_reserve').get().status,'READY');
});

test('rehearsal does not accept a truncated, mismatched or contradictory AV verdict', async()=>{
  const {rehearsalVerdict}=await import('../functions/_studio-proof.js');
  const model='gemini-3.8-flash',sha='f'.repeat(64);
  const verdict=(override={},meta={})=>rehearsalVerdict({modelVersion:model,responseId:'r',
    candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({score:86,verdict:'PASS',
      lip_sync_ok:true,pronunciation_ok:true,captions_ok:true,issues_ar:[],...override})}]}}],...meta},model,sha);
  assert.equal(verdict({}, {modelVersion:'other'}),null);
  assert.equal(verdict({}, {candidates:[{finishReason:'MAX_TOKENS'}]}),null);
  assert.equal(verdict({score:null}),null);
  assert.equal(verdict({issues_ar:['bad sync']}).can_export_publish,false);
  assert.equal(verdict({pronunciation_ok:false}).can_export_publish,false);
  assert.equal(verdict().can_export_publish,true);
});

test('shadow council fallback requires a settled same-trace public 429 or 503',async()=>{
  const {settledShadowFailure}=await import('../functions/_studio-proof.js');
  for (const code of [429,503,402,500,408]) {
    const prior={status:'DUAL_PROVIDERS_UNAVAILABLE',trace_id:'abc',error:{trace_id:'abc',
      stage:'public_youtube_council_decision',http_status:code,classification:'SANDBASE_HTTP_'+code}};
    assert.equal(settledShadowFailure(prior),[429,503].includes(code)?code:null);
    prior.error.trace_id='wrong';
    assert.equal(settledShadowFailure(prior),null);
  }
  assert.equal(settledShadowFailure(null),null);
});

test('public approval schema always asks both owners for explicit slot decisions',async()=>{
  const {publicCouncilPrompt}=await import('../functions/_omega-dual-intelligence.js');
  const prompt=publicCouncilPrompt('tamanina_space',123,23);
  const schema=JSON.parse(prompt.split('Return JSON ONLY: ').at(-1));
  for(const key of ['today_primary_slot','today_secondary_slot']) {
    assert.equal(schema[key].decision,'APPROVE_SLOT|REJECT_IDEA');
  }
});

test('a fresh QA turn requires authenticated timeout evidence and refuses a previous verdict',async()=>{
  const {runIntegrity}=await import('../functions/_studio-proof.js');
  const {measuredRequest}=await import('../functions/_studio-transport.js');
  for (const prior of [null,{ok:false,shadow_test:true,request_id:'a'},{ok:true,shadow_test:true,request_id:'b',review:{verdict:'FAIL'}}]) {
    const env={P2MEDIA_RUNTIME_ENV:'production',DB:{prepare(sql){return {
      bind(){return this;},async first(){return sql.includes('studio_ops')?{result_json:JSON.stringify(prior)}:null;}
    };}}};
    const result=await measuredRequest(env,()=>runIntegrity(env,{shadow_test:true,action:'rehearsal_qa_retry'}));
    assert.equal(result.error,'NO_VERIFIED_AV_TIMEOUT');
  }
});

test('studio release backup picks GPT-OSS for heavy writer, Gemma 4 for light review, covers timeouts/soft-reserve, and blocks 402',async()=>{
  const {studioReleaseBackupTargets}=await import('../functions/_studio-backup.js');
  const {selectComplexityRoutingTier}=await import('../functions/_omega-cognitive-policy.js');
  const qualified=[
    {model:'@cf/openai/gpt-oss-120b',qualified:true,cost_usd:0},
    {model:'@cf/google/gemma-4-26b-a4b-it',qualified:true,cost_usd:0},
    {model:'@cf/zai-org/glm-4.7-flash',qualified:false,cost_usd:0},
  ];
  for (const s of [429,503,504,'LLM_CALL_TIMEOUT','TIMEOUT_OR_ABORT','SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED','SANDBASE_COOLDOWN_FAST_FAILOVER','GEMINI_VISION_SOFT_RESERVE_PROTECTED']) {
    assert.deepEqual(studioReleaseBackupTargets(s,qualified,{maxTokens:2048}),['@cf/google/gemma-4-26b-a4b-it','@cf/openai/gpt-oss-120b']);
    assert.deepEqual(studioReleaseBackupTargets(s,qualified,{maxTokens:3072}),['@cf/openai/gpt-oss-120b','@cf/google/gemma-4-26b-a4b-it']);
  }
  assert.deepEqual(studioReleaseBackupTargets(402,qualified,{maxTokens:3072}),[]);
  assert.deepEqual(studioReleaseBackupTargets('DEEPSEEK_PAID_ROUTE_BLOCKED',qualified,{maxTokens:1024}),[]);
  assert.deepEqual(studioReleaseBackupTargets(503,[{model:'@cf/google/gemma-4-26b-a4b-it',qualified:true,cost_usd:0.01}]),[]);
  // With geminiVisionOnly=false: DeepSeek stays primary and Gemini 3.8->3.7->3.6 acts as 2nd fallback!
  for (const cap of ['production_workday_episode_release','production_workday_episode_review']) {
    const plan=selectComplexityRoutingTier({capability:cap,geminiVisionOnly:false});
    assert.equal(plan.routing_tier,'deepseek_first');
    assert.equal(plan.preferred_order[0],'deepseek/deepseek-v4.1-flash:free');
    assert.deepEqual(plan.preferred_order.slice(1),['gemini-3.8-flash','gemini-3.7-flash','gemini-3.6-flash']);
    assert.notEqual(plan.allow_gemini_escalation,false);
  }
});

test('SandBase transient circuit breaker trips on 2 failures and mirrors cooldown onto deepseek_free',async()=>{
  const {recordSandBaseTransientFailure,getProviderHealth}=await import('../functions/_omega-dual-intelligence.js');
  const {db,sql}=migrated();
  sql.exec(`DROP TABLE IF EXISTS omega_control_state;
    CREATE TABLE omega_control_state(id TEXT PRIMARY KEY,omega_enabled INT DEFAULT 1,kill_switch_active INT DEFAULT 0,kill_epoch INT DEFAULT 0,kill_reason TEXT DEFAULT '',killed_by TEXT DEFAULT '',killed_at TEXT,global_llm_daily_cap INT DEFAULT 0,per_channel_llm_daily_cap INT DEFAULT 0,updated_at TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS omega_provider_health (
    provider TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'HEALTHY', cooldown_until TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0, last_error_code TEXT, last_error TEXT,
    last_success_at TEXT, updated_at TEXT NOT NULL)`);
  const first=await recordSandBaseTransientFailure(db,{errorCode:'SANDBASE_HTTP_503',reason:'http_503',threshold:2});
  assert.equal(first.status,'DEGRADED');
  assert.equal(first.cooldown_active,false);
  const second=await recordSandBaseTransientFailure(db,{errorCode:'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED',reason:'timeout',threshold:2});
  assert.equal(second.status,'COOLDOWN');
  assert.equal(second.cooldown_active,true);
  const sb=await getProviderHealth(db,'sandbase');
  const ds=await getProviderHealth(db,'deepseek_free');
  assert.equal(sb.cooldown_active,true);
  assert.equal(ds.cooldown_active,true);
});

test('proactive outbox drains RATE_LIMITED rows FIFO within cap and honors explicit MEDIUM priority on workday_report',async()=>{
  const {retryFailedProactiveOutbox,deliverInstitutionalTelegramReport}=await import('../functions/_omega-telegram-executive.js');
  const {db,sql}=migrated();
  sql.exec(`CREATE TABLE IF NOT EXISTS omega_control_state(id TEXT PRIMARY KEY,omega_enabled INT DEFAULT 1,kill_switch_active INT DEFAULT 0,kill_epoch INT DEFAULT 0,shadow_mode INT DEFAULT 0,updated_at TEXT);
    INSERT OR IGNORE INTO omega_control_state(id,omega_enabled,kill_switch_active) VALUES ('global',1,0);
    CREATE TABLE IF NOT EXISTS omega_feature_flags(flag_key TEXT PRIMARY KEY,enabled INT DEFAULT 1,updated_at TEXT);
    CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox(id TEXT PRIMARY KEY,channel_id TEXT,category TEXT,priority TEXT,dedupe_hash TEXT UNIQUE,title_ar TEXT,body_ar TEXT,evidence_ids_json TEXT,status TEXT,retry_count INT DEFAULT 0,last_error TEXT DEFAULT '',sent_at TEXT,correlation_id TEXT,created_at TEXT);`);
  const env={DB:db,P2MEDIA_FF_OMEGA_ENABLED:'true',P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE:'true'};
  // Explicit MEDIUM priority on transient workday_report retry notice must NOT escalate to CRITICAL
  const r=await deliverInstitutionalTelegramReport(db,env,{
    channelId:'tamanina_space',category:'workday_report',reportKey:'rk-med',priority:'MEDIUM',
    titleAr:'تنبيه مؤقت',bodyAr:'جاري إعادة المحاولة',evidenceIds:['WD-1'],
    sendFn:async()=>({ok:true,message_id:701}),
  });
  assert.equal(r.ok,true);
  assert.equal(sql.prepare("SELECT priority FROM omega_telegram_proactive_outbox WHERE id=?").get(r.outbox_id).priority,'MEDIUM');
  // Insert 3 RATE_LIMITED rows; 1 SENT already used this hour -> cap room = 2
  const recent=new Date().toISOString().replace('T',' ').slice(0,19);
  for (const [id,prio] of [['RL-1','MEDIUM'],['RL-2','HIGH'],['RL-3','LOW']]) {
    sql.prepare(`INSERT INTO omega_telegram_proactive_outbox(id,channel_id,category,priority,dedupe_hash,title_ar,body_ar,evidence_ids_json,status,retry_count,correlation_id,created_at)
      VALUES (?,'tamanina_space','production_incident',?,?,?,?,'[]','RATE_LIMITED',0,'c',?)`).run(id,prio,'dh-'+id,'t-'+id,'body-'+id,recent);
  }
  const sentIds=[];
  const drained=await retryFailedProactiveOutbox(db,env,{channelId:'tamanina_space',maxItems:5,sendFn:async(_,row)=>{sentIds.push(row.id);return {ok:true,message_id:800+sentIds.length};}});
  assert.equal(drained.recovered_count,2);
  assert.deepEqual(sentIds,['RL-2','RL-1']);
  assert.equal(sql.prepare("SELECT status FROM omega_telegram_proactive_outbox WHERE id='RL-3'").get().status,'RATE_LIMITED');
});

test('recovery key isolation gives new deploy SHA a fresh bounded 3-attempt window',async()=>{
  const {db}=migrated();
  for (let i=0;i<3;i++) assert.equal(await claimRecovery(db,'tamanina_space:2026-12-20:primary:m:sha1111',i*4000000),true);
  assert.equal(await claimRecovery(db,'tamanina_space:2026-12-20:primary:m:sha1111',20000000),false);
  assert.equal(await claimRecovery(db,'tamanina_space:2026-12-20:primary:fu:sha2222',20000000),true);
});

test('claimRecovery scales exponential backoff and allows persistent attempts up to cap',async()=>{
  const {db,sql}=migrated();
  const base=1700000000000;
  let t=base;
  for (let i=0;i<6;i++) {
    assert.equal(await claimRecovery(db,'persistent-slot',t,{maxAttempts:6,baseBackoffMs:900000,maxBackoffMs:3600000}),true);
    const row=sql.prepare("SELECT attempts,due_at FROM studio_ops WHERE id='recovery:persistent-slot'").get();
    assert.equal(row.attempts,i+1);
    if (i===0) assert.equal(Date.parse(row.due_at),t+900000);
    if (i===1) assert.equal(Date.parse(row.due_at),t+1800000);
    if (i===2) assert.equal(Date.parse(row.due_at),t+3600000);
    if (i===5) assert.equal(row.due_at,null);
    else assert.equal(await claimRecovery(db,'persistent-slot',t+60000,{maxAttempts:6,baseBackoffMs:900000,maxBackoffMs:3600000}),false);
    t=row.due_at?Date.parse(row.due_at):t+4000000;
  }
  assert.equal(await claimRecovery(db,'persistent-slot',t+10000000,{maxAttempts:6,baseBackoffMs:900000,maxBackoffMs:3600000}),false);
});

test('eligibleStudioRevision retries transient provider errors past 3 in persistent mode while keeping hard blocks closed',async()=>{
  const {eligibleStudioRevision,PERSISTENT_TRANSIENT_MAX_ATTEMPTS,MAX_REVISIONS}=await import('../functions/_studio-remediation.js');
  const past=Date.now()-1000;
  const transientPrior={slot:'primary',attempts:MAX_REVISIONS+1,failure:'PROVIDER_HTTP_503',retryAt:past,error:{terminal:true,code:'PROVIDER_HTTP_503'}};
  // Default (non-persistent) mode keeps strict MAX_REVISIONS and respects error.terminal
  assert.equal(eligibleStudioRevision('RETRYABLE_ERROR',transientPrior,'primary'),false);
  // Persistent mode retries transient errors up to cap across RETRYABLE_*/FAILED_RETRYABLE/ABANDONED_STALE_LOCK
  for (const code of ['PROVIDER_HTTP_503','LLM_CALL_TIMEOUT','LLM_CALL_FAILED','WORKDAY_EPISODE_GENERATION_UNVERIFIED']) {
    const prior={slot:'primary',attempts:MAX_REVISIONS+2,failure:code,code,retryAt:past};
    assert.equal(eligibleStudioRevision('RETRYABLE_ERROR',prior,'primary',{allowPersistentTransient:true}),true);
    assert.equal(eligibleStudioRevision('FAILED_RETRYABLE',prior,'primary',{allowPersistentTransient:true}),true);
  }
  // Future retryAt must wait
  assert.equal(eligibleStudioRevision('RETRYABLE_TIMEOUT',{slot:'primary',attempts:MAX_REVISIONS+1,failure:'LLM_CALL_TIMEOUT',retryAt:Date.now()+60000},'primary',{allowPersistentTransient:true}),false);
  // Cap stops at PERSISTENT_TRANSIENT_MAX_ATTEMPTS
  assert.equal(eligibleStudioRevision('RETRYABLE_ERROR',{slot:'primary',attempts:PERSISTENT_TRANSIENT_MAX_ATTEMPTS,failure:'PROVIDER_HTTP_503',retryAt:past},'primary',{allowPersistentTransient:true}),false);
  // Already-settled COMPLETED_REJECTED is never reopened
  assert.equal(eligibleStudioRevision('COMPLETED_REJECTED',{slot:'primary',attempts:MAX_REVISIONS,failure:'PROVIDER_HTTP_503',retryAt:past},'primary',{allowPersistentTransient:true}),false);
  // Hard blocks & committed episodes remain strictly fail-closed even on attempt 1
  for (const hard of ['PROVIDER_HTTP_402','BILLING_BLOCKED','DEEPSEEK_PAID_ROUTE_BLOCKED','HARD_HOLD','HOLD_DAY','POLICY_QURAN_TTS_FORBIDDEN','POLICY_RELIGIOUS_MODESTY_GUARD','CREATIVE_POD_REJECTED','INVALID_PROVIDER_PAYLOAD']) {
    assert.equal(eligibleStudioRevision('FAILED_RETRYABLE',{slot:'primary',attempts:1,code:hard,failure:hard,retryAt:past},'primary',{allowPersistentTransient:true}),false,hard);
  }
  // Policy/creative revision codes stay capped at MAX_REVISIONS (never extended to 24 by persistent transient mode)
  for (const rev of ['SHARIA_REVIEW_REJECTED','ANTI_REPETITION_BLOCKED','COUNCIL_AYAH_LOCK','REJECT_IDEA']) {
    assert.equal(eligibleStudioRevision('FAILED_RETRYABLE',{slot:'primary',attempts:MAX_REVISIONS,code:rev,failure:rev,retryAt:past},'primary',{allowPersistentTransient:true}),false,rev);
  }
  assert.equal(eligibleStudioRevision('RETRYABLE_ERROR',{slot:'primary',attempts:1,episode_id:'EP-DONE',failure:'PROVIDER_HTTP_503',retryAt:past},'primary',{allowPersistentTransient:true}),false);
});

test('recoveryOnly slot isolation claims at most 1 slot per heartbeat and falls through to secondary if primary is cooling down',()=>{
  const src=readFileSync(new URL('../functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js',import.meta.url),'utf8');
  const block=src.slice(src.indexOf('const recoveryKey = [channelId, effectiveDate, slot'),src.indexOf('if (slots.length) studioRelease ='));
  assert.match(block,/allowed\.push\(slot\);/);
  assert.match(block,/if \(recoveryOnly\) break;/);
});
