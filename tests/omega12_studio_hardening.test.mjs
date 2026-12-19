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
import {eligibleStudioRevision,resumeData,writerContext,planVerdicts,validateDraft,lessonStatement} from '../functions/_studio-remediation.js';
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
  for (const n of [1,2,3,4]) assert.equal(eligibleStudioRevision(read().status,{slot,code:'STUDIO_STEP_INTERRUPTED',attempts:n},slot),n<3);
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
  assert.equal((await read()).unreconciled_partials.length,1);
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
