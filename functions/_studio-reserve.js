import {validateDraft,planVerdicts} from './_studio-remediation.js';
import { computeEpisodeMaterialDigest } from './_r003-handoff-bridge.js';
import {cairoNow} from './_creator-core.js';

export async function auditStudio(db,channel,action,outcome,correlation,detail={}) {
  await db.prepare(`INSERT INTO omega_audit_log(id,actor,action,channel_id,correlation_id,outcome,detail_json,created_at)
    VALUES (?,'studio',?,?,?,?,?,?)`).bind(crypto.randomUUID(),action,channel,correlation,outcome,JSON.stringify(detail),new Date().toISOString()).run();
}

export async function releasePolicy(db,channel,date) {
  const m=await db.prepare('SELECT decision_json FROM creator_meetings WHERE channel_id=? AND meeting_date=? AND id NOT LIKE \'CMTG-TG:%\' ORDER BY created_at DESC LIMIT 1').bind(channel,date).first();
  const plan=JSON.parse(m?.decision_json || '{}');
  const table=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='omega_dynamic_publish_decisions'").first();
  // The full production prefix exceeds D1's pattern limit. Match it literally,
  // including the date separator, without interpreting wildcard characters.
  const prefix='natural-workday-sovereign:'+channel+':'+date+':';
  const row=table && await db.prepare(`SELECT id,new_value_json FROM omega_dynamic_publish_decisions
    WHERE channel_id=? AND instr(idempotency_key,?)=1 ORDER BY created_at DESC, rowid DESC LIMIT 1`).bind(channel,prefix).first();
  const saved=JSON.parse(row?.new_value_json || '{}');
  const followup=saved.meeting_id==='CMTG-TG:'+channel+':'+date;
  const decisions=followup?saved.slot_decisions||{}:planVerdicts(plan);
  const held=decisions.primary==='HOLD_DAY' || saved.episode_count===0 || saved.publish_action==='HELD_BY_EXECUTIVE'
    || Object.values(saved.slot_decisions||{}).includes('HOLD_DAY');
  const slots={...decisions,...saved.slot_decisions};
  for (const slot of Object.keys(decisions)) {
    if (decisions[slot]==='HARD_HOLD' || (decisions[slot]==='REJECT_IDEA' && !saved.released?.[slot] && slots[slot]!=='HARD_HOLD')) slots[slot]=decisions[slot];
  }
  return {id:row?.id,held,...(followup?{followup:saved.workday_id}:{}),planned:saved.episode_count,slots,released:saved.released||{}};
}

export async function checkBeforeStudio(db,row,date=cairoNow().date) {
  const channel=row.channel_id;
  const policy=await releasePolicy(db,channel,date);
  if (policy.held) return 'HELD_BY_EXECUTIVE';
  const script=JSON.parse(row.script_json);
  const proof=script.workday_provenance;
  const mtgDateMatch=/^CMTG-(?:PUB|TG):[^:]+:(\d{4}-\d{2}-\d{2})$/.exec(String(row.meeting_id||''));
  const isPriorDayApprovedEpisode=Boolean(mtgDateMatch && mtgDateMatch[1]!==date && row.publish_status!=='evergreen_reserved' && proof?.agt07_review?.decision==='APPROVE');
  const slotPolicy=isPriorDayApprovedEpisode ? await releasePolicy(db,channel,mtgDateMatch[1]) : policy;
  const assigned=Object.keys(slotPolicy.released).find(s=>slotPolicy.released[s]===row.id) || proof?.slot;
  if (slotPolicy.followup && (slotPolicy.followup!==proof?.workday_id || !assigned ||
      slotPolicy.slots[assigned]!=='APPROVE_SLOT' || slotPolicy.released[assigned]!==row.id ||
      row.meeting_id!=='CMTG-TG:'+channel+':'+(isPriorDayApprovedEpisode?mtgDateMatch[1]:date))) return 'HELD_BY_EXECUTIVE';
  if (row.publish_status!=='evergreen_reserved' && slotPolicy.slots[assigned]==='REJECT_IDEA' && slotPolicy.released[assigned]!==row.id) return 'REJECT_IDEA';
  if (proof?.agt07_review?.decision!=='APPROVE'||slotPolicy.slots[assigned]==='HARD_HOLD') return 'AGT07_HOLD';
  if (proof?.agt07_review?.reviewed_episode_sha256) {
    const liveDigest = await computeEpisodeMaterialDigest({
      format: row.format,
      title_ar: row.title_ar,
      hook_ar: row.hook_ar,
      description_ar: row.description_ar,
      pinned_comment_ar: script.pinned_comment_ar || '',
      script,
    });
    if (liveDigest && liveDigest !== proof.agt07_review.reviewed_episode_sha256) {
      return 'AGT07_APPROVAL_REVOKED_MATERIAL_CHANGE';
    }
  }
  if (!Array.isArray(script.scenes)||script.scenes.length<2) return 'INVALID_SCRIPT';
  const {parseValidSurahAyahRef,loadRecent14DayTopicsAndVerses,detect14DayMeetingRepetition}=await import('./api/meeting.js');
  const choice=await validateDraft(channel,{script,title_ar:row.title_ar,hook_ar:row.hook_ar,description_ar:row.description_ar},parseValidSurahAyahRef);
  if (choice.error) return choice.error;
  const window=await loadRecent14DayTopicsAndVerses(db,channel,date,{excludeMeetingId:proof?.slot && row.publish_status!=='evergreen_reserved'?row.meeting_id:null,excludeEpisodeId:row.id});
  for (const topic of [script.topic_ar,row.title_ar].filter(Boolean)) {
    const check=detect14DayMeetingRepetition({today_primary_slot:{topic_ar:topic,surah_ayah_ref:choice.ref}},window);
    if (check.repeated) return check.reasons[0];
  }
  return null;
}

export async function pullReserve(db,channel,clock=cairoNow(),authorize=async()=>false) {
  const {date,hhmm}=clock;
  const policy=await releasePolicy(db,channel,date);
  if (policy.held || policy.followup) return {reason:'HELD_BY_EXECUTIVE'};
  const slot=hhmm>='19:15' && policy.planned>1?'secondary':'primary';
  const key='studio-workday-release:'+channel+':'+date+':'+slot;
  const claim=await db.prepare('SELECT status,response_json FROM omega_idempotency_keys WHERE idempotency_key=?').bind(key).first();
  const prior=JSON.parse(claim?.response_json||'{}');
  if (policy.slots[slot]==='HARD_HOLD'||['HARD_HOLD','SPECIALIST_COMPLIANCE_VETO','WORKDAY_TASK_COMPLIANCE_VETO','CEO_ADJUDICATION_HELD_RELEASE'].includes(prior.code)) return {reason:'HOLD_FOR_PRODUCTION_RELEASE'};
  if (!policy.planned || (slot==='secondary' && policy.planned<2) || prior.episode_id ||
      ['IN_PROGRESS','OUTCOME_UNVERIFIED','COMPLETED'].includes(claim?.status)) return {reason:'NO_READY_EPISODE'};
  if (hhmm<'16:15' && !(prior.attempts>=3 || /402|503|BILLING_BLOCKED/.test(prior.failure||prior.code))) return {reason:'NO_READY_EPISODE'};
  if (!await authorize()) return {reason:'HOLD_FOR_PRODUCTION_RELEASE'};
  const {results}=await db.prepare(`SELECT e.* FROM evergreen_reserve r JOIN creator_episodes e ON e.channel_id=r.channel_id AND e.id=r.episode_id
    WHERE r.channel_id=? AND r.status='READY'
    AND NOT EXISTS(SELECT 1 FROM creator_production_state ps WHERE ps.episode_id=e.id AND (ps.state='CANCELLED' OR nullif(trim(ps.published_external_id),'') IS NOT NULL))
    AND NOT EXISTS(SELECT 1 FROM omega_idempotency_keys k WHERE k.idempotency_key='studio-active:'||e.channel_id||':'||e.id) AND e.publish_status='evergreen_reserved' AND e.script_json=r.approved_script_json
    AND e.ypp_verdict='MONETIZATION_SAFE' AND nullif(trim(e.youtube_video_id),'') IS NULL AND nullif(trim(e.tiktok_publish_id),'') IS NULL
    ORDER BY r.approved_at,r.episode_id`).bind(channel).all();
  for (const row of results) {
    const reason=await checkBeforeStudio(db,row,date);
    if (reason) {await auditStudio(db,channel,'RESERVE_SKIPPED',reason,key,{episode_id:row.id});continue;}
    const now=new Date().toISOString();
    const result=JSON.stringify({slot,episode_id:row.id,source:'evergreen_reserve',prior});
    const changes=await db.batch([
      db.prepare(`INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
        SELECT ?,'studio_workday_release',?,?,'COMPLETED',?,?,? WHERE EXISTS(
          SELECT 1 FROM evergreen_reserve r JOIN creator_episodes e ON e.id=r.episode_id AND e.channel_id=r.channel_id
          JOIN creator_channels c ON c.id=e.channel_id JOIN omega_control_state o ON o.id='global'
          WHERE r.channel_id=? AND r.episode_id=? AND r.status='READY' AND e.script_json=? AND e.publish_status='evergreen_reserved' AND e.ypp_verdict='MONETIZATION_SAFE'
          AND EXISTS(SELECT 1 FROM omega_activation_state WHERE id='global' AND auto_protection_active=0)
          AND EXISTS(SELECT 1 FROM omega_dynamic_publish_decisions WHERE id=? AND coalesce(json_extract(new_value_json,'$.publish_action'),'')!='HELD_BY_EXECUTIVE'
            AND coalesce(json_extract(new_value_json,'$.slot_decisions.'||?),'') NOT IN ('HOLD_DAY','HARD_HOLD'))
          AND c.auto_pilot_enabled=1 AND o.kill_switch_active=0 AND coalesce(e.youtube_video_id,'')='' AND coalesce(e.tiktok_publish_id,'')='')
        ON CONFLICT(idempotency_key) DO UPDATE SET status='COMPLETED',response_json=excluded.response_json,
        correlation_id=excluded.correlation_id,updated_at=excluded.updated_at
        WHERE omega_idempotency_keys.status=? AND omega_idempotency_keys.response_json IS ?`)
        .bind(key,channel,crypto.randomUUID(),result,now,now,channel,row.id,row.script_json,policy.id,slot,claim?.status??null,claim?.response_json??null),
      db.prepare("UPDATE evergreen_reserve SET status='CONSUMED',consumed_key=?,consumed_at=? WHERE episode_id=? AND channel_id=? AND status='READY' AND changes()=1")
        .bind(key,now,row.id,channel),
      db.prepare("UPDATE creator_episodes SET publish_status='ypp_approved_ready_to_render',updated_at=? WHERE id=? AND channel_id=? AND changes()=1")
        .bind(now,row.id,channel),
      db.prepare(`UPDATE omega_dynamic_publish_decisions SET verdict='STUDIO_RELEASED_PER_SLOT',
        new_value_json=json_set(new_value_json,'$.released.'||?,?,'$.reserve_slot.'||?,?,'$.publish_action','STUDIO_RELEASED_PER_SLOT')
        WHERE id=? AND changes()=1`).bind(slot,row.id,slot,row.id,policy.id)
    ]);
    if (changes.every(c=>c.meta.changes===1)) return {row:{...row,publish_status:'ypp_approved_ready_to_render'}};
  }
  await auditStudio(db,channel,'RESERVE_EMPTY','NO_ELIGIBLE_ITEM',key);
  return {reason:'RESERVE_EMPTY'};
}
