import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';
import { onRequestGet } from '../functions/api/r003-read.js';
import { finishDraft, prayer } from '../functions/_short-closing.js';
import {reader} from '../public/astra/race-guard.js';
import { validate, digest } from '../public/astra/model.js';
import { preview } from '../public/astra/preview.js';

test('R005 session → scoped Astra read → browser model, rollback and isolation',async t=>{
  const d=createIsolatedD1({preambleSql:`
    CREATE TABLE dashboard_sessions(digest TEXT,expires INTEGER);
    CREATE TABLE omega_control_state(id TEXT,kill_switch_active INTEGER);
    INSERT INTO omega_control_state VALUES('global',0);
    CREATE TABLE creator_channels(id TEXT,name TEXT,auto_pilot_enabled INTEGER,views_28d INTEGER,updated_at TEXT);
    INSERT INTO creator_channels VALUES ('alpha','Alpha',1,0,NULL),('beta','Beta',0,NULL,NULL);
    CREATE TABLE omega_tasks(id TEXT,channel_id TEXT,task_type TEXT,status TEXT,correlation_id TEXT,checkpoint_json TEXT,created_at TEXT);
    INSERT INTO omega_tasks VALUES ('1','alpha','COUNCIL_ASSIGNMENT','PENDING','01','{"owner_role_id":"AGT-01","task_ar":"مراجعة","secret":"PRIVATE"}','2026-01-02'),
      ('2','beta','COUNCIL_ASSIGNMENT','COMPLETED','01','{"task_ar":"PRIVATE"}','2026-01-02');
    CREATE TABLE creator_analytics_snapshots(id TEXT,channel_id TEXT,snapshot_date TEXT,views_28d INTEGER,subscribers INTEGER,watch_hours_28d REAL,avg_pct_viewed REAL,source TEXT,created_at TEXT);
    INSERT INTO creator_analytics_snapshots VALUES('1','alpha','2026-01-02',0,15,0,0,'youtube_analytics_v2_live','2026-01-02'),
      ('2','alpha','2026-01-03',444,888,99,3,'sample','2026-01-03');
  `,migrations:['0028_r003_knowledge_evidence_ledger.sql']});
  t.after(()=>d.close());
  d.sql.exec(`INSERT INTO r003_memory_versions VALUES('m',1,'p2media','alpha','AGT-04','lesson','عنوان','hash','PRIVATE','PRIVATE','content',7,NULL,'today');
    INSERT INTO r003_memory_application_events VALUES('e','p2media','alpha','m',1,'decision',NULL,0,'CITED','{}','now'),
    ('bad','p2media','alpha','m',1,'d2','bad',0,'VERIFIED_APPLIED','{}','now'),
    ('good','p2media','alpha','m',1,'d3','proof',1,'VERIFIED_APPLIED','{}','now');`);
  const env={DB:d.db,DASHBOARD_PASSWORD:'fixture',P2MEDIA_R003_AUTHORIZED_SCOPES:'p2media:alpha,p2media:beta',
    P2MEDIA_FF_R003_READ_CONTRACT_V2:true,P2MEDIA_FF_R003_UI_READ_SHELL_V2:true};
  const session='e'.repeat(64);
  d.sql.prepare('INSERT INTO dashboard_sessions VALUES(?,unixepoch()+30)').run(createHash('sha256').update(session+'fixture').digest('hex'));
  const call=(id,extra={},cookie=session,view='astra')=>onRequestGet({env:{...env,...extra},request:new Request(
    'https://p2media-studio.pages.dev/api/r003-read?tenant_id=p2media&business_id='+id+'&generation=3&view='+view,
    {headers:{'x-p2media-dashboard':'1',cookie:'__Host-p2media='+cookie}})});
  assert.equal((await call('alpha',{},'')).status,401);
  assert.equal((await call('foreign')).status,403);
  assert.equal((await call('alpha',{P2MEDIA_RUNTIME_ENV:'preview'})).status,404);
  const res=await call('alpha');
  assert.equal(res.status,200);
  const body=await res.json();
  assert.doesNotMatch(JSON.stringify(body),/PRIVATE/);
  const model=validate(body,'alpha',3);
  assert.equal(model.goals.length,1);
  assert.equal(model.goals[0].name,'كريم');
  assert.equal(model.history[0].views_28d,0);
  assert.equal(model.lessons.length,2);
  assert(model.lessons.some(v=>v.artifact_id==='proof'));
  const paused=await (await call('beta')).json();
  assert.equal(paused.snapshot.metric.value,null);
  assert.equal(validate(paused,'beta',3).paused,true);
  d.sql.exec('DROP TABLE creator_analytics_snapshots');
  assert.equal((await (await call('alpha')).json()).astra.history,null);
  assert.equal((await call('alpha',{P2MEDIA_FF_R003_UI_READ_SHELL_V2:false})).status,404);
  assert.equal((await call('alpha',{P2MEDIA_FF_R003_UI_READ_SHELL_V2:false},session,'business_today_snapshot')).status,200);
  assert(d.queryLog.every(({query})=>/^\s*SELECT\b/i.test(query)));
});
test('A → B → A ignores stale reads and stale/foreign publication evidence',async()=>{
  const data=preview('tamanina_space',1),s=data.snapshot;
  s.effect='publish_confirmed'; s.revision={entity_revision:'new'};
  s.receipt={operation:'publish',id:'v1',revision:'new',verified:true,scope:s.scope};
  assert.equal(validate(data,'tamanina_space',1).proof,'v1');
  for(const bad of [{revision:'old'},{verified:false},{scope:['p2media','beta']},{operation:'render'},{id:''}]){
    const envelope=structuredClone(data); Object.assign(envelope.snapshot.receipt,bad);
    assert.equal(validate(envelope,'tamanina_space',1).proof,null);
  }
  assert.throws(()=>validate(data,'beta',1));
  assert.throws(()=>validate(data,'tamanina_space',2));
  const resolves=[],events=[];
  const read=reader((id,n)=>new Promise(r=>resolves.push(()=>r(preview(id,n)))),x=>events.push(x));
  const actions=['tamanina_space','zozo_crew','tamanina_space'].map(read);
  resolves.reverse().forEach(f=>f()); await Promise.all(actions);
  assert.equal(events.filter(x=>x.model).length,1);
  assert.equal(events.at(-1).model.paused,false);
});
test('draft preserves words, recitation isolation, no duplicate closing or format conversion',()=>{
  for(const n of [1,2,6,17,121]){
    const scenes=Array.from({length:n},(_,i)=>({voiceover:'نص '+i+' '+ 'كلمة '.repeat(300)}));
    const before=structuredClone(scenes);
    assert.equal(finishDraft({scenes},'long'),false);
    assert.deepEqual(scenes,before);
    assert(finishDraft({scenes},'short'));
    assert.equal(scenes.at(-1).voiceover,before.at(-1).voiceover+'\n'+prayer);
    assert.equal(finishDraft({scenes},'short'),false);
    assert.equal(scenes.length,n);
  }
  const sc={scenes:[{is_quran_recitation:true,voiceover:''}]};
  finishDraft(sc,'short');finishDraft(sc,'short');
  assert.equal(sc.scenes[0].voiceover,'');
  assert.equal(sc.scenes[1].voiceover,prayer);
  assert.equal(sc.scenes.length,2);
});
test('R005 enforce contract digest and module boundaries',()=>{
  const file=path=>readFileSync(path,'utf8');
  const canonical=v=>Array.isArray(v)?v.map(canonical):v && typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
  assert.equal(createHash('sha256').update(JSON.stringify(canonical(JSON.parse(file('contracts/r003-read-contract.v2.json'))))).digest('hex'),digest);
  for(const domain of ['functions/_r003-business-kernel.js','functions/_short-closing.js']){
    assert.doesNotMatch(file(domain),/^\s*import\b|\b(?:fetch|document|window|require)\s*[.(]/m);
  }
  for (const path of readdirSync('public/astra').filter(p=>p.endsWith('.js'))){
    const src=file('public/astra/'+path);
    assert.doesNotMatch(src,/functions\/|localStorage|sessionStorage|\.prepare\(|x-founder-token|Bearer |sendBeacon/);
    if(path!=='model.js')assert.doesNotMatch(src,/\bfetch\s*\(/);
    else assert.doesNotMatch(src,/document\.|innerHTML|\.\/preview/);
  }
});
test('all ten Neon states retain scope, revision and availability in the Astra adapter',()=>{
  const {states}=JSON.parse(readFileSync('contracts/fixtures/r003-astra-read-v2-sanitized.json','utf8'));
  assert.equal(Object.keys(states).length,10);
  for(const [key,{envelope}] of Object.entries(states)){
    const [tenant,id]=envelope.requested_scope||[];
    const consume=()=>validate({...envelope,astra:{version:1,history:null,goals:null,lessons:null}},id,envelope.request_generation,tenant);
    if(['denied','missing_scope','mismatch'].includes(key)) {assert.throws(consume);continue}
    const model=consume();
    assert.equal(!!model.proof,key==='confirmed_result');
    if(key==='unknown_effect') assert.match(model.status,/التحقق/);
    if(key==='stale') assert.equal(model.stale,true);
    if(key==='partial') assert.equal(model.partial,true);
    if(key==='hold') assert.match(model.status,/قرار/);
  }
});
