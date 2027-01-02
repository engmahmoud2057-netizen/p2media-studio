import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {command,version,groups} from '../functions/_astra-command.js';
import {actions,sender} from '../public/astra/commands.js';
import {createIsolatedD1} from './helpers/r003_isolated_harness.mjs';
import {onRequestGet} from '../functions/api/r003-read.js';
import {onRequest as middleware} from '../functions/_middleware.js';
function setup(t){
 const d=createIsolatedD1({preambleSql:`
 CREATE TABLE dashboard_sessions(digest,expires);
 CREATE TABLE creator_channels(id PRIMARY KEY,name,auto_pilot_enabled,updated_at,character_bible_json,views_28d);
 INSERT INTO creator_channels VALUES('alpha','Alpha',1,'1','{}',0),('beta','Beta',1,'1','{}',8),('secret','Hidden',0,'1','{}',9);
 CREATE TABLE omega_control_state(id,kill_switch_active);INSERT INTO omega_control_state VALUES('global',0);
 CREATE TABLE creator_meetings(id,channel_id);INSERT INTO creator_meetings VALUES('MT','alpha');
 CREATE TABLE creator_episodes(id PRIMARY KEY,channel_id,format,script_json,qa_report_json,updated_at,publish_status,meeting_id,dialect,title_ar,hook_ar,description_ar,seo_json,ypp_score,ypp_verdict,ypp_report_json,created_at,youtube_video_id);
 INSERT INTO creator_episodes(id,channel_id,format,script_json,qa_report_json,updated_at,publish_status,title_ar)
 VALUES('ep','alpha','short','{"scenes":[{"voiceover":"الأول"},{"voiceover":"الثاني"}],"agt07_review":"STALE"}','{"requires_format_review":true}','1','qa_blocked_needs_fix','test');
 CREATE TABLE omega_idempotency_keys(idempotency_key TEXT PRIMARY KEY,scope,channel_id,correlation_id,status,response_json,created_at,updated_at);`});
 t.after(()=>d.close());
 const token='c'.repeat(64);
 d.sql.prepare('INSERT INTO dashboard_sessions VALUES(?,unixepoch()+60)').run(createHash('sha256').update(token+'local').digest('hex'));
 const env={DB:d.db,DASHBOARD_PASSWORD:'local',P2MEDIA_R003_AUTHORIZED_SCOPES:'p2media:alpha,p2media:beta,p2media:global,p2media:gamma',P2MEDIA_FF_R003_READ_CONTRACT_V2:true,P2MEDIA_FF_R003_UI_READ_SHELL_V2:true,P2MEDIA_FF_R003_UI_COMMANDS_V2:true};
 const origin='https://p2media-studio.pages.dev';
 const req=(path,x,auth=true)=>new Request(origin+'/api/'+path,{method:x?'POST':'GET',headers:{origin,'x-astra':'1','x-p2media-dashboard':'1',cookie:auth?'__Host-p2media='+token:'','content-type':'application/json'},body:JSON.stringify(x)});
 return {d,env,req};
}
for(const [a,[route]] of Object.entries(actions))test('Stage8 '+a+' authenticated transport / receipt / races',async t=>{
 const {env,req,d}=setup(t);
 assert(groups[route].includes(a));
 const {revision}=await version(env.DB,'alpha');
 const id=a==='release_from_completed_workday'?'tamanina_space':'alpha';
 if(id!=='alpha'){
   d.sql.exec("UPDATE creator_channels SET id='tamanina_space' WHERE id='alpha'");
   env.P2MEDIA_R003_AUTHORIZED_SCOPES+=',p2media:tamanina_space,p2media:studio_release';env.STUDIO_BRIDGE_KEY=crypto.randomUUID();
 }
 const x={tenant_id:'p2media',business_id:id,action:a,confirm:true,revision:(await version(env.DB,id)).revision,episode_id:'ep',
 idempotency_key:crypto.randomUUID(),split:1,id:'gamma',name:'new',enabled:false,character_bible:{channel_slug:id,characters:[{}]},
 next_state:'CANCELLED',api_key:'k'.repeat(24),omega_enabled:false,founder_approval_ref:'local',operating_mode:'SHADOW',replay_of_meeting_id:'MT',workday_id:'wd'};
 let count=0;
 const next=async r=>{
   count++;
   if(a==='release_from_completed_workday')assert.equal(r.headers.get('authorization'),'Bearer '+env.STUDIO_BRIDGE_KEY);
   const data=await r.json();
   // Key commands drive the resource manager in steps (save, then test) instead of forwarding themselves.
   if(route==='resource-manager'){
     assert(['add','test'].includes(data.action));
     return Response.json({ok:true,resource:{id:'RES-1',masked_hint:'••••kkkk'},test_result:{health_status:'HEALTHY'}});
   }
   assert.equal(data.action,a);
   assert.equal(data.channel_id,id);
   return Response.json({ok:true,id:'reply',channel:{id},remediated_count:1,released:[{ok:true,episode_id:'ep'}],rescue:{ok:true,mutated:true},ypp_report:{score:87},
   status:({toggle_autopilot:'autopilot_updated',add_channel:'channel_created',update_character_bible:'character_bible_locked',audit_ypp:'ypp_audited',transition_state:'state_transitioned',remake_daily_long:'LONG_EPISODE_REMAKE_OPENED'})[a]});
 };
 assert.equal((await command(req(route,x,false),env,next)).status,401);
 assert.equal((await command(req(route,x),{...env,P2MEDIA_FF_R003_UI_COMMANDS_V2:false},next)).status,403);
 assert.equal((await command(req(route+'?demo=1',x),env,next)).status,403);
 assert.equal((await command(req(route,{...x,business_id:'secret'}),env,next)).status,403);
 assert.equal((await command(req(route,{...x,revision:'old'}),env,next)).status,409);
 await assert.rejects(sender(next,true)(id,{control:{revision}},a,{}));
 assert.equal(count,0);
 const result=await Promise.all([1,2].map(()=>middleware({request:req(route,x),env,next})));
 assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
 const receipt=(await result.find(r=>r.ok).json()).receipt;
 assert.equal(receipt.key,x.idempotency_key);
 if(['convert_long','clip_long_to_shorts'].includes(a)){
   const rows=d.sql.prepare("SELECT * FROM creator_episodes WHERE publish_status='draft'").all();
   assert.equal(rows.length,a==='convert_long'?1:2);
   assert(!JSON.stringify(rows).includes('STALE'));
   assert(rows.every(r=>r.format==='long'||JSON.parse(r.script_json).scenes.at(-1).voiceover.includes('محمد')));
 }else assert.equal(count,{add_channel_key:2,remove_channel_key:0}[a]??1);
 assert(!JSON.stringify(d.sql.prepare('SELECT * FROM omega_idempotency_keys').all()).includes(x.api_key));
});
test('Stage8 second business, scope revocation, partial panels and local timing',async t=>{
 const {env,req}=setup(t);
 const start=performance.now();
 const res=await onRequestGet({request:req('r003-read?view=astra&tenant_id=p2media&business_id=beta'),env});
 const ms=performance.now()-start;
 const body=await res.text();
 assert.equal(res.status,200);assert(!/Alpha|Hidden|STALE/.test(body));
 assert.equal(JSON.parse(body).astra.history,null);
 console.log('SQLite handler timing ms',ms,'uncompressed bytes',Buffer.byteLength(body));
 env.P2MEDIA_R003_AUTHORIZED_SCOPES='p2media:alpha';
 const list=await onRequestGet({request:req('r003-read?view=astra_channels'),env});
 assert.deepEqual((await list.json()).channels.map(x=>x.id),['alpha']);
});
test('real channels controller through middleware updates only current scope',async t=>{
 const {env,req,d}=setup(t);
 const {onRequest}=await import('../functions/api/channels.js');
 const {revision}=await version(env.DB,'alpha');
 const payload={tenant_id:'p2media',business_id:'alpha',action:'toggle_autopilot',enabled:false,
   confirm:true,idempotency_key:crypto.randomUUID(),revision};
 const res=await middleware({request:req('channels',payload),env,next:request=>onRequest({env,request})});
 assert.equal(res.status,200);
 assert.equal(d.sql.prepare("SELECT auto_pilot_enabled FROM creator_channels WHERE id='alpha'").get().auto_pilot_enabled,0);
 assert.equal(d.sql.prepare("SELECT auto_pilot_enabled FROM creator_channels WHERE id='beta'").get().auto_pilot_enabled,1);
});
test('Stage8 Neon audit hardening: malformed episode script_json returns clean 422 (never 503) and ui.js escapes dynamic channel labels',async t=>{
 const {env,req,d}=setup(t);
 d.sql.exec("UPDATE creator_episodes SET script_json='NOT_VALID_JSON' WHERE id='ep'");
 const {revision}=await version(env.DB,'alpha');
 const badClip={tenant_id:'p2media',business_id:'alpha',action:'clip_long_to_shorts',confirm:true,
   revision,episode_id:'ep',idempotency_key:crypto.randomUUID(),split:1};
 const res=await command(req('episodes',badClip),env,async()=>{throw Error('SHOULD_NOT_CALL');});
 assert.equal(res.status,422);
 const {readFileSync}=await import('node:fs');
 const uiSrc=readFileSync(new URL('../public/astra/ui.js',import.meta.url),'utf8');
 assert.match(uiSrc,/data-id="\$\{e\(k\)\}">\$\{e\(label\)\}/);
});
test('Astra registration accepts only direct channel addresses',async()=>{
 const {channelAddress}=await import('../public/astra/registration.js');
 const id='UC'+'a'.repeat(22);
 assert.deepEqual(channelAddress('youtube.com/channel/'+id+'?si=token'),{youtube_channel_id:id});
 assert.deepEqual(channelAddress('https://m.youtube.com/@%D9%86%D9%88%D8%B1/videos'),{handle:'@نور'});
 assert.deepEqual(channelAddress('@studio_1'),{handle:'@studio_1'});
 for(const s of ['https://www.youtube.com.bad/@hi','https://youtube.com@evil.net/@xx','youtube.com/watch?v=x','@a/b','https://youtube.com/%FF','UCabc','javascript:alert()'])assert.equal(channelAddress(s),null);
});
test('Astra registration lists unused authorized slots, keeps new channels paused and deduplicates by target',async t=>{
 const {env,req,d}=setup(t);
 const {onRequest}=await import('../functions/api/channels.js');
 env.P2MEDIA_R003_AUTHORIZED_SCOPES+=',p2media:studio_release,p2media:delta,p2media:trim_,p2media:invalid-name';
 const route='r003-read?view=astra_channels&registration=1&business_id=alpha';
 const listing=()=>onRequestGet({request:req(route),env});
 assert.equal((await onRequestGet({request:req(route,undefined,false),env})).status,401);
 const slots=async()=> (await (await listing()).json()).available;
 assert.deepEqual(await slots(),['gamma','delta']);
 env.P2MEDIA_FF_R003_UI_COMMANDS_V2=false;
 assert.equal((await listing()).status,403);
 env.P2MEDIA_FF_R003_UI_COMMANDS_V2=true;
 for(const col of ['handle','youtube_channel_id','tiktok_handle','niche_ar','default_dialect','audience_mode','country_code','subscribers','watch_hours_28d','ctr_percent','avg_pct_viewed','ypp_status']){
   d.sql.exec('ALTER TABLE creator_channels ADD COLUMN '+col);
 }
 const {revision}=await version(env.DB,'alpha');
 const submit=id=>middleware({request:req('channels',{action:'add_channel',tenant_id:'p2media',business_id:'alpha',
   id,name:'Studio '+id,handle:'@'+id,revision,confirm:true,idempotency_key:crypto.randomUUID()}),env,next:request=>onRequest({env,request})});
 assert.equal((await submit('trim_')).status,403);
 assert.equal((await submit('unlisted')).status,403);
 for(const id of ['gamma','delta']){
   const res=await submit(id);
   assert.equal(res.status,200,await res.text());
   assert.equal((await submit(id)).status,409);
   const row=d.sql.prepare('SELECT * FROM creator_channels WHERE id=?').get(id);
   assert.equal(row.auto_pilot_enabled,0);
   assert.equal(row.handle,'@'+id);
   assert.equal(row.youtube_channel_id,'PENDING');
 }
 assert.deepEqual(await slots(),[]);
 d.sql.exec("UPDATE creator_channels SET auto_pilot_enabled=0 WHERE id='alpha'");
 assert.equal((await listing()).status,403);
});
