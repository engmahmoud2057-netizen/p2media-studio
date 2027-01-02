import { dashboardAuthorized } from './_dashboard-session.js';
import { resolveR003FeatureFlags } from './_r003-feature-flags.js';
import { finishDraft } from './_short-closing.js';
import { changeChannelKey } from './_application/control/channel-key-use-case.js';
import { CHANNEL_ID_PATTERN, RESERVED_CHANNEL_IDS, grantChannel, withRegisteredChannels } from './_infrastructure/d1/channel-grant-repository.js';

export const groups={
 channels:['toggle_autopilot','sync_youtube_stats','add_channel','update_character_bible'],
 'omega-control':['emergency_kill_switch','reconcile_control_state','set_operating_mode','replay_morning_council'],
 meeting:['meeting'],
 'resource-manager':['add_channel_key','remove_channel_key'],
 episodes:['release_from_completed_workday','remake_daily_long','remediate_blocked','clip_long_to_shorts','ctr_rescue','audit_ypp','transition_state','convert_long']
};
const json=(status,code,receipt)=>Response.json({code,receipt},{status,headers:{'Cache-Control':'no-store'}});
export function grants(env){
 const list=env.P2MEDIA_R003_AUTHORIZED_SCOPES;
 const configured=list?list.split(',').map(x=>x.trim()).filter(x=>/^p2media:[\w-]{2,64}$/.test(x)).map(x=>x.slice(8)):
 (env.P2MEDIA_R003_COHORT_BUSINESSES||'tamanina_space,zozo_crew,p2tech_yt').split(',').map(x=>x.trim());
 return new Set([...configured,...(env.REGISTERED_CHANNEL_IDS||[])]);
}
export function allowed(env,id){
 const flags=resolveR003FeatureFlags(env,{businessId:id});
 return grants(env).has(id)&&flags.ui.R003_UI_READ_SHELL_V2&&flags.backend.R003_READ_CONTRACT_V2;
}
// Keep the authorization check identical on discovery and on submission.
// Reject names the underlying channel writer would normalize to a different scope.
export function registrationTarget(env,id){
 return typeof id==='string'&&CHANNEL_ID_PATTERN.test(id)
   &&!['global','studio_release'].includes(id)&&!!env.P2MEDIA_R003_AUTHORIZED_SCOPES&&allowed(env,id);
}
const DIALECTS=['egyptian','fusha','gulf','levantine','english'];
// Setting a channel up is allowed while it is paused; the protected channel is not.
const SETUP_ACTIONS=['add_channel_key','remove_channel_key'];
const API_KEY_PATTERN=/^[\w.-]{20,200}$/;
// A founder registering a new channel never picks the id: it is derived here from the handle.
export function newChannelId(handle,key,taken){
 let base=String(handle||'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,24).replace(/_+$/,'');
 if(base.length<3||RESERVED_CHANNEL_IDS.includes(base))base='ch_'+String(key).replace(/-/g,'').slice(0,8);
 let id=base;
 for(let n=2;taken.has(id);n++)id=base+'_'+n;
 return id;
}
export async function version(db,id){
 const c=await db.prepare('SELECT id,updated_at,auto_pilot_enabled,character_bible_json FROM creator_channels WHERE id=?').bind(id).first();
 if(!c)return null;
 const ep=await db.prepare('SELECT id,format,updated_at,publish_status,script_json,qa_report_json FROM creator_episodes WHERE channel_id=? ORDER BY updated_at DESC,id DESC LIMIT 1').bind(id).first();
 const control=await db.prepare("SELECT * FROM omega_control_state WHERE id='global'").first();
 if(!control||control.kill_switch_active!==0)return null;
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([c,ep,control])));
 return {revision:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''),ep,paused:c.auto_pilot_enabled!==1};
}
async function drafts(db,id,source,split,key){
 const script=JSON.parse(source.script_json);
 if(!script.scenes?.length)throw Error();
 const sets=split?[script.scenes.slice(0,split),script.scenes.slice(split)]:[script.scenes];
 const ids=[];
 const writes=sets.map((scenes,i)=>{
   const draft={...script,scenes,source_episode_id:source.id};
   for(const k of ['agt07_review','workday_provenance','revision_checksum','qa_report','reviewed_episode_sha256'])delete draft[k];
   const fmt=split?'short':'long';
   finishDraft(draft,fmt);
   const eid='EP-'+crypto.randomUUID();ids.push(eid);
   return db.prepare(`INSERT INTO creator_episodes
    (id,channel_id,meeting_id,format,dialect,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_score,ypp_verdict,ypp_report_json,publish_status,created_at,updated_at)
    SELECT ?,channel_id,meeting_id,?,dialect,title_ar||?,hook_ar,description_ar,?,'{}',0,'PENDING','{}','draft',?,?
    FROM creator_episodes WHERE id=? AND channel_id=? AND updated_at=? AND script_json=?`)
    .bind(eid,fmt,split?' · '+(i+1):' · حلقة',JSON.stringify(draft),key,key,source.id,id,source.updated_at,source.script_json);
 });
 const saved=await db.batch(writes);
 return saved.every(r=>r.meta?.changes===1)?{draft_ids:ids}:null;
}
export function verified(a,r){
 if(!r||r.ok===false||r.skipped)return false;
 switch(a){
 case 'meeting':case 'replay_morning_council':return !!(r.id||r.meeting_id);
 case 'sync_youtube_stats':return r.ok===true&&!!r.channel;
 case 'remake_daily_long':return r.status==='LONG_EPISODE_REMAKE_OPENED';
 case 'remediate_blocked':return r.remediated_count>0;
 case 'clip_long_to_shorts':return r.clipped_count>0;
 case 'release_from_completed_workday':return r.ok===true&&r.released?.some(x=>x.ok&&x.episode_id);
 case 'ctr_rescue':return r.rescue?.ok===true&&r.rescue.mutated===true;
 case 'audit_ypp':return r.status==='ypp_audited'&&!!r.ypp_report;
 case 'transition_state':return r.status==='state_transitioned';
 case 'toggle_autopilot':return r.status==='autopilot_updated';
 case 'update_character_bible':return r.status==='character_bible_locked';
 case 'add_channel':return r.status==='channel_created';
 default:return r.ok===true;
 }
}
export async function command(request,env,next){
 if(request.method!=='POST'||request.headers.get('x-astra')!=='1')return json(403,'INVALID_TRANSPORT');
 if(!await dashboardAuthorized(request,env))return json(401,'SESSION');
 env=await withRegisteredChannels(env);
 const url=new URL(request.url), ref=new URL(request.headers.get('referer')||url);
 if(url.searchParams.has('demo')||ref.searchParams.has('demo')||String(env.P2MEDIA_FF_R003_UI_COMMANDS_V2)!=='true')return json(403,'OFF');
 const x=await request.json().catch(()=>null);
 const id=x?.business_id,a=x?.action,route=url.pathname.split('/').pop(),db=env.DB;
 if(!Object.hasOwn(groups,route)||!groups[route].includes(a)||x.tenant_id!=='p2media'||!allowed(env,id)||x.confirm!==true||!/^[-a-f0-9]{36}$/.test(x.idempotency_key))return json(403,'SCOPE');
 if(url.pathname!=='/api/'+route||['studio_release','global'].includes(id))return json(403,'ROUTE');
 const global=route==='omega-control'&&a!=='replay_morning_council';
 if(global&&!String(env.P2MEDIA_R003_AUTHORIZED_SCOPES||'').split(',').map(s=>s.trim()).includes('p2media:global'))return json(403,'GLOBAL');
 const v=await version(db,id);
 if(!v||v.revision!==x.revision)return json(409,'STALE');
 const ep=v.ep, b={action:a,channel_id:id},key='astra:'+x.idempotency_key;
 const episode=route==='episodes'&&!['release_from_completed_workday','remake_daily_long'].includes(a);
 if(episode){
   if(!ep||ep.id!==x.episode_id)return json(409,'EPISODE');
   b.episode_id=ep.id;
 }
 // Registering a channel only writes a new paused record, so a paused current channel does not block it.
 const registering=a==='add_channel'&&x.id===undefined;
 const keys=SETUP_ACTIONS.includes(a);
 if((v.paused&&!registering&&!keys||id==='zozo_crew')&&!['sync_youtube_stats','toggle_autopilot','audit_ypp','emergency_kill_switch'].includes(a))return json(403,'PAUSED');
 const bad=()=>json(422,'INPUT');
 const apiKey=a==='add_channel_key'&&typeof x.api_key==='string'?x.api_key.trim():'';
 if(a==='add_channel_key'&&!API_KEY_PATTERN.test(apiKey))return bad();
 if(a==='toggle_autopilot'){
   if(typeof x.enabled!=='boolean'||x.enabled!==v.paused||id==='zozo_crew'&&x.enabled)return bad();
   b.enabled=x.enabled;
 }
 if(registering){
   const name=typeof x.name==='string'?x.name.trim():'',handle=typeof x.handle==='string'?x.handle.trim():'';
   const youtubeId=typeof x.youtube_channel_id==='string'?x.youtube_channel_id.trim():'';
   if(!name||!(handle||youtubeId)||x.default_dialect!==undefined&&!DIALECTS.includes(x.default_dialect))return bad();
   const rows=(await db.prepare('SELECT id,handle,youtube_channel_id FROM creator_channels').all()).results||[];
   if(rows.some(c=>handle&&String(c.handle||'').toLowerCase()===handle.toLowerCase()||youtubeId&&c.youtube_channel_id===youtubeId))return json(409,'EXISTS');
   Object.assign(b,{id:newChannelId(handle,x.idempotency_key,new Set([...rows.map(c=>c.id),...grants(env)])),name,handle:handle||undefined,
     youtube_channel_id:youtubeId||undefined,niche_ar:typeof x.niche_ar==='string'&&x.niche_ar.trim()?x.niche_ar.trim():undefined,default_dialect:x.default_dialect});
 }else if(a==='add_channel'){
   if(!registrationTarget(env,x.id))return json(403,'TARGET');
   if(await db.prepare('SELECT id FROM creator_channels WHERE id=?').bind(x.id).first())return json(409,'EXISTS');
   if(typeof x.name!=='string'||!x.name.trim())return bad();
   Object.assign(b,{id:x.id,name:x.name,handle:x.handle,youtube_channel_id:x.youtube_channel_id});
 }
 if(a==='update_character_bible'){
   if(!Array.isArray(x.character_bible?.characters)||!x.character_bible.characters.length||x.character_bible.channel_slug!==id)return bad();
   b.character_bible=x.character_bible;
 }
 if(a==='meeting')b.meeting_slot='manual_1click_council';
 if(a==='replay_morning_council'){
   if(!x.replay_of_meeting_id||!await db.prepare('SELECT id FROM creator_meetings WHERE channel_id=? AND id=?').bind(id,x.replay_of_meeting_id).first())return bad();
   b.replay_of_meeting_id=x.replay_of_meeting_id;
 }
 if(['reconcile_control_state','set_operating_mode'].includes(a)){
   if(!x.founder_approval_ref?.trim())return bad();
   b.founder_approval_ref=x.founder_approval_ref;
   if(a==='set_operating_mode'){
     if(!['SHADOW','LEGACY','LIVE_CANARY'].includes(x.operating_mode))return bad();
     b.operating_mode=x.operating_mode;b.canary_channel_id=id;
   }else{
     if(typeof x.omega_enabled!=='boolean')return bad();
     b.omega_enabled=x.omega_enabled;
   }
 }
 if(a==='transition_state'){
   if(await db.prepare("SELECT idempotency_key FROM omega_idempotency_keys WHERE channel_id=? AND scope='studio_atomic_claim' AND status IN ('IN_PROGRESS','UPLOAD_ARMED','DISPATCHED_UNKNOWN')").bind(id).first())return json(409,'STUDIO_ACTIVE');
   if(!['planned','draft','needs_ypp_fix','qa_blocked_needs_fix'].includes(ep.publish_status))return json(409,'STATE');
   if(!['CANCELLED','QUALITY_REJECTED'].includes(x.next_state))return bad();
   b.next_state=x.next_state;
 }
 if(a==='release_from_completed_workday'){
   if(!x.workday_id||id!=='tamanina_space')return bad();
   if(!String(env.P2MEDIA_R003_AUTHORIZED_SCOPES||'').split(',').some(s=>s.trim()==='p2media:studio_release')||!env.STUDIO_BRIDGE_KEY)return json(403,'BRIDGE_GRANT_REQUIRED');
   b.workday_id=x.workday_id;
 }
 const conversion=a==='convert_long'||a==='clip_long_to_shorts';
 if(conversion){
   let qaObj={},sceneCount=0;
   try{qaObj=JSON.parse(ep.qa_report_json||'{}')||{}}catch{}
   try{sceneCount=Array.isArray(JSON.parse(ep.script_json||'{}')?.scenes)?JSON.parse(ep.script_json).scenes.length:0}catch{}
   const held=qaObj.requires_format_review===true;
   if(!held&&!(a==='clip_long_to_shorts'&&ep.format==='long'))return bad();
   if(a==='clip_long_to_shorts'&&(!Number.isInteger(x.split)||x.split<1||x.split>=sceneCount))return bad();
 }
 const now=new Date().toISOString();
 const lane=a==='emergency_kill_switch'?'global-kill':global?'global-control':id;
 // A key change does not move the channel revision, so each attempt is its own operation.
 const operation=[lane,a,v.revision,...(a==='add_channel'?[b.id]:keys?[x.idempotency_key]:[])].join(':');
 const lock=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
 (idempotency_key,scope,channel_id,correlation_id,status,created_at,updated_at)
 SELECT ?,'astra_command',?,?,'IN_PROGRESS',?,? WHERE NOT EXISTS
 (SELECT 1 FROM omega_idempotency_keys WHERE scope='astra_command' AND
 (status IN ('IN_PROGRESS','UNCERTAIN') AND correlation_id LIKE ? ESCAPE '!' OR correlation_id=? AND status!='REJECTED'))`)
 .bind(key,id,operation,now,now,lane.replaceAll('_','!_')+':%',operation).run();
 if(lock.meta?.changes!==1)return json(409,'DUPLICATE');
 let receipt=null,status=502;
 try{
   if((await version(db,id))?.revision!==v.revision)status=409;
   else if(conversion)receipt=await drafts(db,id,ep,a==='convert_long'?0:x.split,now);
   else{
     const headers=new Headers(request.headers);
     const post=body=>next(new Request(request.url,{method:'POST',headers,body:JSON.stringify(body)}));
     for(const h of ['content-length','authorization','x-founder-token','x-creator-token'])headers.delete(h);
     // Only this exact local route can receive scoped server delegation.
     if(a==='release_from_completed_workday'){
       if(url.pathname!=='/api/episodes')throw Error('INVALID_PATH');
       headers.set('authorization','Bearer '+env.STUDIO_BRIDGE_KEY);
     }
     if(keys){
       const manage=async body=>{
         const response=await post(body),r=await response.json();
         if(!response.ok||r.ok!==true)throw Error('KEY_NOT_SAVED');
         return r;
       };
       receipt=await changeChannelKey({db,manage,channelId:id,apiKey});
       if(!receipt)status=422;
     }else{
       const response=await post(b);
       const r=await response.json();
       if(response.ok&&verified(a,r)){
         if(registering)await grantChannel(db,b.id);
         receipt={result:r.status||r.id||r.meeting_id||a,score:r.ypp_report?.score,channel_id:registering?b.id:undefined};
       }
       else if([401,403,409,422].includes(response.status))status=response.status;
     }
   }
 }catch{
   // Storing a key has no external effect to reconcile, so a failure must not lock the channel.
   if(keys)status=422;
 }
 const record={action:a,business_id:id,key:x.idempotency_key,revision:v.revision,...receipt};
 const saved=await db.prepare("UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=? WHERE idempotency_key=? AND status='IN_PROGRESS'")
 .bind(receipt?'CONFIRMED':status===502?'UNCERTAIN':'REJECTED',JSON.stringify(record),new Date().toISOString(),key).run();
 return receipt&&saved.meta?.changes===1?json(200,'CONFIRMED',record):json(status,'NOT_CONFIRMED');
}
