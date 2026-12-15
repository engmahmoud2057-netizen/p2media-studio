// In-place reconciliation only. Never send a second copy or rerun inference.
import { configuredPrivateFounderChat } from '../_omega-telegram-acceptance-report.js';
import { constantTimeEq, jsonResponse } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { containsCredentialPattern } from '../_omega-collective-brain.js';

export async function reconcileExistingReply(env, digest, fetchImpl=fetch) {
  const chat=configuredPrivateFounderChat(env);
  const token=String(env.CREATOR_TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || '').trim();
  const db=env.DB;
  if (!chat || !db || env.P2MEDIA_RUNTIME_ENV!=='production' || !/^\d{1,20}:[A-Za-z0-9_-]+$/.test(token)
      || !/^[a-f0-9]{64}$/.test(digest)) return false;
  const rows=await db.prepare(`SELECT p.correlation_id,p.resumed_trace_id, c.message_text,
      strftime('%H:%M',u.message_ts,'unixepoch','+2 hours') AS at_cairo,
      json_extract(t.actual_model_and_provider_json,'$.delivery.message_id') AS answer_id,
      json_extract(n.actual_model_and_provider_json,'$.delivery.message_id') AS notice_id
    FROM omega_reasoning_checkpoints p
    JOIN omega_telegram_updates u ON u.correlation_id=p.correlation_id AND u.chat_id=?
      AND u.status='PROCESSED' AND u.message_ts BETWEEN unixepoch('now')-21600 AND unixepoch('now')
    JOIN omega_execution_traces t ON t.execution_id=p.resumed_trace_id
      AND t.correlation_id=p.correlation_id AND t.employee_id=p.employee_id AND t.channel_id=p.channel_id
    JOIN omega_execution_traces n ON n.execution_id=json_extract(p.payload_json,'$.noticeTrace')
      AND n.correlation_id=p.correlation_id AND n.employee_id=p.employee_id AND n.channel_id=p.channel_id
    JOIN omega_telegram_conversations c ON c.correlation_id=p.correlation_id AND c.chat_id=u.chat_id
      AND c.employee_id=p.employee_id AND c.channel_id=p.channel_id AND c.sender_role='employee'
    WHERE p.status='SENT_VERIFIED' AND p.channel_id='tamanina_space' AND p.capability='private_telegram'
      AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1
      AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=1
      AND json_extract(t.actual_model_and_provider_json,'$.delivery.status')='SENT_VERIFIED'
      AND json_extract(n.final_decision_json,'$.generated_reply_accepted')=0
      AND json_extract(n.actual_model_and_provider_json,'$.delivery.status')='SENT_VERIFIED'
      AND json_extract(n.actual_model_and_provider_json,'$.execution_kind')='BLOCKED'
      AND (SELECT COUNT(*) FROM omega_telegram_conversations r
           WHERE r.correlation_id=p.correlation_id AND r.sender_role='employee')=2
      AND c.rowid=(SELECT MAX(r.rowid) FROM omega_telegram_conversations r
           WHERE r.correlation_id=p.correlation_id AND r.sender_role='employee')`).bind(chat).all();
  for (const row of rows.results) {
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(row.correlation_id));
    if ([...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('')!==digest) continue;
    const ids=[row.answer_id,row.notice_id];
    const text='رد على سؤالك الساعة '+row.at_cairo+' بتوقيت القاهرة\n\n'+row.message_text+'\n\nمرجع التتبّع '+row.resumed_trace_id;
    if (!ids.every(i=>Number.isSafeInteger(i)&&i>0) || ids[0]<=ids[1] || !row.message_text
        || text.length>3800 || containsCredentialPattern(text)) return false;
    const key='telegram-reconcile:'+row.resumed_trace_id;
    const claim=await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key,scope,channel_id,correlation_id,status,created_at,updated_at)
        VALUES (?,'telegram_in_place','tamanina_space',?,'IN_PROGRESS',datetime('now'),datetime('now'))`)
      .bind(key,row.correlation_id).run();
    const recheck=claim.meta?.changes!==1;
    if (recheck) {
      // Only one explicit reconciliation of a transport-unknown edit, always
      // against the SAME answer ID. Never touch the notice on this path.
      const retry=await db.prepare(`UPDATE omega_idempotency_keys SET status='RECHECKING',updated_at=datetime('now')
        WHERE idempotency_key=? AND scope='telegram_in_place' AND correlation_id=?
          AND status='UNVERIFIED' AND updated_at < datetime('now','-60 seconds')
          AND json_extract(response_json,'$.message_id')=? AND json_type(response_json,'$.http')='null'
          AND json_extract(response_json,'$.rechecked') IS NULL`)
        .bind(key,row.correlation_id,row.answer_id).run();
      if (retry.meta?.changes!==1) return false;
    }
    for (const id of recheck ? [row.answer_id] : ids) {
      const r=await fetchImpl('https://api.telegram.org/bot'+token+'/editMessageText',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat,message_id:id,text})
      }).catch(()=>null);
      const body=await r?.json().catch(()=>null);
      // A timeout, permissions error or ambiguous receipt never authorizes another edit.
      if (!recheck && id===ids[0] && r?.status===400 && body?.ok===false &&
          body.description==='Bad Request: message to edit not found') continue;
      const m=body?.result;
      const ok=r?.ok && body?.ok===true && m?.message_id===id && m.chat?.type==='private'
        && String(m.chat.id)===chat && m.from?.is_bot===true && String(m.from.id)===token.split(':')[0]
        && m.text===text;
      const receipt={rechecked:recheck,message_id:id,matched:Boolean(ok),edit_date:ok?m.edit_date:null,http:r?.status??null};
      const done=await db.prepare(`UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=datetime('now')
        WHERE idempotency_key=? AND status=?`).bind(ok?'COMPLETED':'UNVERIFIED',JSON.stringify(receipt),key,recheck?'RECHECKING':'IN_PROGRESS').run();
      return Boolean(ok && done.meta?.changes===1);
    }
  }
  return false;
}

export async function onRequestPost({request,env:raw}) {
  const env=hydrateEnvConfig(raw);
  if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'),'Bearer '+env.STUDIO_BRIDGE_KEY))
    return jsonResponse(403,{ok:false});
  const body=await request.json().catch(()=>null);
  const ok=await reconcileExistingReply(env,body?.digest).catch(()=>false);
  return jsonResponse(ok?200:409,{ok});
}
