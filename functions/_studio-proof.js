// One founder-authorized, non-publishing rehearsal. No production workday claims,
// external inputs to the model, upload capability, or dispatch to the studio.
import {cairoNow,callGeminiCreator,extractJsonSafe,runYppMonetizationAudit} from './_creator-core.js';
import {studioCall} from './_studio-flight.js';
import {councilLock,countLessons,rejectedDraft} from './_studio-integrity.js';
import {validateDraft,writerContext} from './_studio-remediation.js';
import {outbound,requestContext} from './_studio-transport.js';
import {runSandbaseSyntheticProbe} from './_omega-deepseek-synthetic-probe.js';
import {getProviderHealth} from './_omega-dual-intelligence.js';
import {backupTarget,protectedBackup} from './_studio-backup.js';
import {getQualifiedWorkersAiModels} from './_omega-workers-ai.js';

const channel='tamanina_space',reset='reset-20261220',prefix='shadow-20261220:';
const archive=['EP-E03F8FB0','EP-2001F978'];

async function vision(env) {
  const model=env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL;
  if (!env.GEMINI_API_KEY || !/^gemini-3\.[678]-flash$/.test(model) ||
      (await getProviderHealth(env.DB,'gemini_vision_qa')).cooldown_active) return {ok:false,reason:'VISION_KEY_OR_COOLDOWN'};
  const res=await outbound('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
    method:'POST',headers:{'content-type':'application/json','x-goog-api-key':env.GEMINI_API_KEY},
    signal:AbortSignal.timeout(35000),body:JSON.stringify({contents:[{parts:[
      {text:'Name the dominant color of this image. Return one English word.'},
      {inline_data:{mime_type:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAIAAABt+uBvAAAA00lEQVR4nO3SsREAIBDDsIf9d4YJwAtIbTpf1swZ3vZnQ6DmQUGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAgUBAoCBYGCQEGgIFAQKAg0fxcJvgG/U76XgwAAAABJRU5ErkJggg=='}}
    ]}],generationConfig:{maxOutputTokens:256}})});
  const data=await res.json().catch(()=>null);
  const answer=data?.candidates?.[0]?.content?.parts?.find(p=>p.text&&!p.thought)?.text||'';
  return {ok:res.ok&&/^blue[.!]?$/i.test(answer.trim()),model,returned:data?.modelVersion||null,http:res.status,
    answer:answer.slice(0,30),reason:data?.error?.status||null};
}

async function primary(env) {
  const result=await runSandbaseSyntheticProbe(env.DB,env,{productionSettings:true});
  const row=await env.DB.prepare(`SELECT provider,model,http_status,elapsed_ms,quota_status FROM studio_transport_receipts
    WHERE request_id=? AND provider='sandbase' ORDER BY model IS NOT NULL DESC,position DESC LIMIT 1`).bind(requestContext().id).first();
  return {...row,...result,ok:result.verdict==='PASSED'&&result.proved_cost_usd===0&&row?.http_status===200,
    cost_status:result.proved_cost_usd===0?'VERIFIED_ZERO':'COST_UNREPORTED'};
}
async function backup(env) {
  const models=await getQualifiedWorkersAiModels(env.ARENA_DB);
  const routes=[429,503].map(status=>({simulated_status:status,target:backupTarget(status,models)}));
  if(!routes[0].target||routes[0].target!==routes[1].target) return {ok:false,routes};
  const result=await protectedBackup(env,429,{prompt:'Return JSON only, with integer field sum equal to 17 plus 24.',maxTokens:512,
    correlationId:requestContext().id,jsonMode:true});
  return {routes,ok:result?.ok===true&&extractJsonSafe(result.text)?.sum===41,
    model:result?.model,usage:result?.provider_response.usage,latency:result?.latency_ms};
}
async function screen(db,ep,date) {
  const {parseValidSurahAyahRef,loadRecent14DayTopicsAndVerses,detect14DayMeetingRepetition}=await import('./api/meeting.js');
  const choice=await validateDraft(channel,ep,parseValidSurahAyahRef);
  if(choice.error) return {error:choice.error,reason:choice.reason};
  const window=await loadRecent14DayTopicsAndVerses(db,channel,date);
  for(const topic of [ep.title_ar,ep.script.topic_ar].filter(Boolean)) {
    const result=detect14DayMeetingRepetition({today_primary_slot:{topic_ar:topic,surah_ayah_ref:choice.ref}},window);
    if(result.repeated) return {error:'ANTI_REPETITION_BLOCKED',reasons:result.reasons};
  }
  const ch=await db.prepare('SELECT * FROM creator_channels WHERE id=?').bind(channel).first();
  const ypp=runYppMonetizationAudit({channel:ch,episode:ep,recentTitles:window.last_5_published_titles});
  return {choice,ypp};
}
async function studio(env,action,key,owner) {
  const db=env.DB,date=cairoNow().date;
  const writer=action==='writer';
  const invoke=fn=>studioCall({db,key,owner,channel,step:writer?'writer':'review',attempt:1,interval:5000},fn);
  if(writer) {
    const {loadRecent14DayTopicsAndVerses}=await import('./api/meeting.js');
    const window=await loadRecent14DayTopicsAndVerses(db,channel,date);
    const ids=[];
    const brief=await writerContext(db,channel,date,window,[],1,ids);
    const ch=await db.prepare('SELECT name,niche_ar FROM creator_channels WHERE id=?').bind(channel).first();
    const prompt=[brief,ch.name,ch.niche_ar,
      'أنت نور AGT-04. اكتبي حلقة احتياطية أصلية دائمة الصلاحية، تأمل بلا تلاوة أو اقتباس أو وعود. اختاري الفكرة والزاوية والأسلوب بحرية. لا تعيدي عناوين سابقة.',
      JSON.stringify(window.last_5_published_titles),
      'Return JSON only. release_decision APPROVE or REJECT, format short, title_ar, description_ar, hook_ar, sharia_review {passed:boolean,notes_ar}, script {verse_mode:REFLECTION_ONLY,topic_ar,production_engine:engine_c_motion_board,scenes: 3-5 distinct motion graphic scenes each with visual_source:motion_board, motion_mode, on_screen_title_ar, on_screen_subtitle_ar, voiceover (Arabic narration), character}.'].join('\n');
    const result=await invoke(fetchImpl=>callGeminiCreator(env,prompt,{fetchImpl,db,channelId:channel,employeeId:'AGT-04',
      capability:'production_workday_episode_release',checkpointOnDualFailure:false,forbidGroq:true,jsonMode:true,thinkingLevel:'low'}));
    if(!result.dual_trace_id || result.provider_response?.usage?.cost_usd!==0) throw Error('WRITER_PROOF_REQUIRED');
    await countLessons(db,channel,ids,result.dual_trace_id);
    const ep=extractJsonSafe(result.text);
    const ok=ep?.release_decision==='APPROVE' && ep.sharia_review?.passed===true && ep.script?.verse_mode==='REFLECTION_ONLY'
      && ep.script?.scenes?.length>=3 && Boolean(ep.title_ar&&ep.description_ar&&ep.hook_ar);
    return {ok,lessons:ids,trace:result.dual_trace_id,ep:ep||null,...(!ok?{error:'WRITER_HOLD_OR_INVALID',raw:result.text}:{})};
  }
  let ep;
  if(archive.includes(action)) {
    const row=await db.prepare(`SELECT title_ar,description_ar,hook_ar,script_json,seo_json FROM creator_episodes
      WHERE channel_id=? AND id=? AND publish_status LIKE 'archived%' AND coalesce(youtube_video_id,'')=''
      AND coalesce(tiktok_publish_id,'')='' AND NOT EXISTS (SELECT 1 FROM creator_production_state p
      WHERE p.episode_id=creator_episodes.id AND (p.state='CANCELLED' OR coalesce(p.published_external_id,'')<>''))`).bind(channel,action).first();
    if (!row) return {ok:false,error:'ARCHIVE_NOT_ELIGIBLE'};
    ep={title_ar:row.title_ar,description_ar:row.description_ar,hook_ar:row.hook_ar,script:JSON.parse(row.script_json),seo:JSON.parse(row.seo_json)};
  } else {
    const saved=await db.prepare("SELECT result_json FROM studio_ops WHERE id=? AND status='PASSED'").bind(prefix+'writer').first();
    ep=JSON.parse(saved?.result_json||'{}').ep;
    if(!ep) return {ok:false,error:'NO_VERIFIED_DRAFT'};
  }
  const gate=await screen(db,ep,date);
  if(gate.error) return {...gate,ok:false,ep};
  if(action==='review' && councilLock(null,gate.choice)) return {ok:false,error:'COUNCIL_AYAH_LOCK',ep};
  const {reviewStudioDraft}=await import('./api/episodes.js');
  const review=await invoke(fetchImpl=>reviewStudioDraft(env,db,channel,ep,[],fetchImpl));
  if(!review.raw?.dual_trace_id||review.raw.provider_response?.usage?.cost_usd!==0) throw Error('REVIEW_PROOF_REQUIRED');
  return {ok:Boolean(review.receipt && gate.ypp.can_auto_publish),ep,...gate,trace:review.raw.dual_trace_id,
    review:extractJsonSafe(review.raw.text),approval:review.receipt,error:review.error||(!gate.ypp.can_auto_publish?'YPP_HOLD':null)};
}
// Media hashes come only from the operator's separate D1 write after local decode,
// never from the HTTP caller or an agent. The permanent approval trigger rechecks the trace.
async function enroll(db,stage,key) {
  const {rehearseClaim}=await import('./_studio-stock.js');
  const read=async id=>JSON.parse((await db.prepare("SELECT result_json FROM studio_ops WHERE id=? AND status='PASSED'").bind(id).first())?.result_json||'null');
  const proof=await read(prefix+stage), media=await read(prefix+'media:'+stage);
  if (!proof?.approval?.trace_id || proof.trace!==media?.trace || !media.shadow_test || !media.metadata_valid ||
      !media.assets_complete || !/^[a-f0-9]{64}$/.test(media.sha256) || !(media.bytes>0 && media.duration>0 && media.audio_db>-60))
    return {ok:false,error:'MEDIA_PROOF_REQUIRED'};
  const ep=proof.ep,gate=await screen(db,ep,cairoNow().date);
  if (gate.error||!gate.ypp.can_auto_publish) return {ok:false,error:gate.error||'YPP_HOLD'};
  const id=stage==='review'?'EP-'+crypto.randomUUID().slice(0,8).toUpperCase():stage;
  const assetId=crypto.randomUUID(), now=new Date().toISOString();
  ep.script.workday_provenance={agt07_review:proof.approval,source:'evergreen_reserve'};
  const script=JSON.stringify(ep.script);
  const save=stage==='review'?db.prepare(`INSERT INTO creator_episodes
    (id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,ypp_verdict,publish_status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,'MONETIZATION_SAFE','evergreen_reserved',?,?)`)
    .bind(id,channel,ep.title_ar,ep.hook_ar,ep.description_ar,script,JSON.stringify(ep.seo||{}),JSON.stringify(gate.ypp),now,now)
    :db.prepare(`UPDATE creator_episodes SET publish_status='evergreen_reserved',script_json=?,updated_at=? WHERE id=? AND channel_id=?
      AND publish_status LIKE 'archived%' AND coalesce(youtube_video_id,'')='' AND coalesce(tiktok_publish_id,'')=''
      AND title_ar=? AND hook_ar=? AND description_ar=? AND json(script_json)=json(?)`)
    .bind(script,now,id,channel,ep.title_ar,ep.hook_ar,ep.description_ar,JSON.stringify((await read(prefix+stage)).ep.script));
  await db.batch([save,
    db.prepare(`INSERT INTO omega_audit_log(id,actor,action,channel_id,correlation_id,outcome,detail_json,created_at)
      SELECT ?,'studio','EVERGREEN_ASSETS_AND_REPETITION_VERIFIED',?,?,'PASS',?,? WHERE changes()=1`)
      .bind(assetId,channel,id,JSON.stringify(media),now),
    db.prepare(`INSERT INTO evergreen_reserve(channel_id,episode_id,approved_script_json,assets_receipt,approved_at)
      VALUES (?,?,?,?,?)`).bind(channel,id,script,assetId,now)]);
  const rolledBack=await rehearseClaim(db,channel,id,key);
  return {ok:rolledBack,id,assetId,rolledBack};
}

export async function runIntegrity(env,body) {
  const action=body?.action,db=env.DB,ctx=requestContext(),scheduled=action===reset;
  const now=Date.now(),iso=new Date(now).toISOString();
  // A late, explicitly requested measurement shares the same one-shot claim.
  // Never label a missed window as an on-time observation.
  const late=scheduled && body?.catch_up===true && iso.slice(0,10)==='2026-12-20' && now>=Date.parse('2026-12-20T00:05Z');
  if (!ctx || env.P2MEDIA_RUNTIME_ENV!=='production'||(scheduled?
      !late && (now<Date.parse('2026-12-20T00:02Z')||now>=Date.parse('2026-12-20T00:05Z')):
      body?.shadow_test!==true||cairoNow().date!=='2026-12-20'||!['primary','backup','vision','writer','review',...archive,...[...archive,'review'].map(id=>'stock:'+id)].includes(action)))
    return {ok:false,error:'OUT_OF_SCOPE'};
  ctx.shadow=!scheduled;
  if (action==='primary' && iso.slice(0,10)!=='2026-12-19') return {ok:false,error:'RESET_PROBE_RESERVED'};
  const key=scheduled?reset:prefix+action;
  const claim=scheduled?await db.prepare("UPDATE studio_ops SET status='RUNNING',attempts=1 WHERE id=? AND status='SCHEDULED' AND attempts=0").bind(key).run()
    :await db.prepare("INSERT OR IGNORE INTO studio_ops(id,status,attempts) VALUES (?,'RUNNING',1)").bind(key).run();
  if (claim.meta.changes!==1) return {ok:false,error:'ALREADY_CLAIMED'};
  let result,flight=false;
  try {
    const control=await db.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
    if(control?.kill_switch_active!==0) throw Error('PROTECTION_ACTIVE');
    if(scheduled||action==='primary') result=await primary(env);
    else if(action==='vision') result=await vision(env);
    else if(action.startsWith('stock:')) result=await enroll(db,action.slice(6),key);
    else if(action==='backup') result=await backup(env);
    else {
      await db.prepare(`INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,created_at,updated_at)
        VALUES (?,'studio_shadow',?,?,'IN_PROGRESS',?,?)`).bind(key,channel,ctx.id,iso,iso).run();
      flight=true;
      result=await studio(env,action,key,ctx.id);
    }
  } catch(e) {
    result={ok:false,error:/^[A-Z0-9_]{3,80}$/.test(e.message)?e.message:'UNVERIFIED_OPERATION'};
  }
  Object.assign(result,{shadow_test:!scheduled,request_id:ctx.id,fetch_count:ctx.count,elapsed_total:Date.now()-now});
  if(scheduled) Object.assign(result,{window:late?'MISSED':'ON_TIME',observed_at:iso});
  const status=late?(result.ok?'LATE_PASSED':'LATE_FAILED'):result.ok?'PASSED':'FAILED';
  const batch=[db.prepare("UPDATE studio_ops SET status=?,result_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='RUNNING'")
    .bind(status,JSON.stringify(result),key)];
  if(flight) {
    batch.push(db.prepare("UPDATE omega_idempotency_keys SET status=?,updated_at=? WHERE idempotency_key=? AND correlation_id=? AND scope='studio_shadow'")
      .bind(status,new Date().toISOString(),key,ctx.id));
    if(!result.ok&&(result.ep||result.raw)) batch.push(rejectedDraft(db,key,ctx.id,channel,1,result.raw||result.ep,result.error,result.review||[],result.reasons));
  }
  await db.batch(batch);
  if(scheduled&&(!result.ok||late)) {
    const {deliverInstitutionalTelegramReport}=await import('./_omega-telegram-executive.js');
    const alert=await deliverInstitutionalTelegramReport(db,env,{channelId:channel,category:'report_delivery_alert',
      reportKey:'probe-failure:'+key,titleAr:late?'فاتت نافذة فحص SandBase الساعة 02:03':'تعذّر فحص SandBase بعد تجدد الحصة',
      bodyAr:(late?'نتيجة القياس المتأخر فقط • ':'')+(result.verdict||result.error)+' '+(result.http_status||'')+' • '+ctx.id,
      evidenceIds:[ctx.id]});
    result.alert_status=alert?.status;
  }
  return result;
}
