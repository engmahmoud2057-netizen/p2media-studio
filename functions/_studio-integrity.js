export function councilLock(slot,choice) {
  if (choice.mode==='DISABLED'||choice.mode==='REFLECTION_ONLY'&&!choice.ref) return null;
  return choice.ref && slot?.verse_mode!=='REFLECTION_ONLY' && slot?.surah_ayah_ref===choice.ref ? null : 'COUNCIL_AYAH_LOCK';
}

export async function countLessons(db,channel,ids,trace) {
  if (!trace || !ids.length) return;
  await db.prepare(`UPDATE employee_individual_memory SET times_applied=coalesce(times_applied,0)+1,
    last_applied_at=?,last_applied_decision_id=? WHERE channel_id=? AND employee_id='AGT-04'
    AND evidence_source LIKE 'studio-revision:%' AND id IN (SELECT value FROM json_each(?))
    AND last_applied_decision_id IS NOT ?`).bind(new Date().toISOString(),trace,channel,JSON.stringify(ids),trace).run();
}

export function rejectedDraft(db,key,owner,channel,attempt,draft,code,notes,reason) {
  const field=/AYAH|VERSE|RECITATION/.test(code)?'script.surah_ayah_ref':/AGT07|HOLD/.test(code)?'agt07_review':'draft';
  return db.prepare(`INSERT INTO studio_rejected_drafts
    (id,channel_id,slot_key,attempt,payload,failing_field,reason,notes_json)
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM omega_idempotency_keys
      WHERE idempotency_key=? AND correlation_id=? AND status!='IN_PROGRESS')`)
    .bind(crypto.randomUUID(),channel,key,attempt,JSON.stringify(draft),field,[code,...(reason||[])].join('|'),JSON.stringify(notes),key,owner);
}

export async function claimRecovery(db,key,now=Date.now(),{maxAttempts=3,baseBackoffMs=900000,maxBackoffMs=3600000}={}) {
  const cap = Math.max(1, Number(maxAttempts) || 3);
  const existing = cap > 3
    ? await db.prepare('SELECT attempts FROM studio_ops WHERE id=? LIMIT 1').bind('recovery:'+key).first().catch(() => null)
    : null;
  const curAttempts = Number(existing?.attempts || 0);
  const scaledDelay = curAttempts <= 0 ? baseBackoffMs : Math.min(maxBackoffMs, baseBackoffMs * (2 ** Math.min(curAttempts, 4)));
  const nextDueIso = new Date(now + scaledDelay).toISOString();
  const row=await db.prepare(`INSERT INTO studio_ops(id,status,attempts,due_at) VALUES (?,'RECOVERY',1,?)
    ON CONFLICT(id) DO UPDATE SET attempts=attempts+1,updated_at=CURRENT_TIMESTAMP,
      due_at=CASE WHEN attempts+1 < ? THEN ? ELSE NULL END
    WHERE status='RECOVERY' AND attempts<? AND due_at<=? RETURNING attempts`)
    .bind('recovery:'+key,new Date(now+baseBackoffMs).toISOString(),cap,cap>3?nextDueIso:new Date(now+3600000).toISOString(),cap,new Date(now).toISOString()).first();
  return Boolean(row?.attempts);
}

export async function guardedRecovery(env,opts) {
  const {maybeDispatchUnattendedArenaRecovery}=await import('./_omega-arena-recovery.js');
  const transport=opts.fetchImpl||globalThis.fetch;
  return maybeDispatchUnattendedArenaRecovery(env,{...opts,fetchImpl:async(url,init)=>{
    if (env.P2MEDIA_RUNTIME_ENV==='production' && init?.method==='POST' && String(url).endsWith('/dispatches')) {
      const body=JSON.parse(init.body);
      const batch=body.inputs?.batch_id||body.inputs?.correlation_id||'background';
      const key='background:'+batch+':'+new Date().toISOString().slice(0,10);
      if (!await claimRecovery(env.DB,key).catch(()=>false)) return new Response('RECOVERY_COOLDOWN_OR_CAP',{status:429});
    }
    return transport(url,init);
  }});
}

export async function verifiedRefs(db,channel,trace,ids) {
  if (!ids?.length) return [];
  const {checkMemoryReferences}=await import('./_omega-continuous-assurance.js');
  const valid=[];
  for (const id of new Set(ids)) {
    const verdict=await checkMemoryReferences(db,channel,[id]);
    if (verdict==='PASS'||/^psych:AGT-16:s\d+:c\d+$/.test(id)) valid.push(id);
    else if (verdict==='FAIL') await db.prepare('INSERT OR IGNORE INTO omega_orphan_refs(execution_id,channel_id,ref) VALUES (?,?,?)')
      .bind(trace,channel,String(id)).run();
  }
  return valid;
}
