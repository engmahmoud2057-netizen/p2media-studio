/**
 * P2Media Clean Architecture — Telegram Delivery, Typing, GitHub Runs & Checkpoints Gateway
 * ==========================================================================================
 */

import { cairoNow, getCanonicalEmployee, uid } from "../../_creator-core.js";
import { createCorrelationId } from "../../_omega-foundation.js";
import {
  classifyAuthorizedCouncilRecovery,
  sanitizeScopedReasoningContext,
} from "../../_omega-dual-intelligence.js";
import {
  chunkTelegramText,
  configuredPrivateFounderChat,
  sendPrivateFounderAcceptanceReport,
} from "../../_omega-telegram-acceptance-report.js";
import {
  renderSafeTelegramHtml,
  stripTelegramMarkupToPlain,
  checkpointDigest,
  FOUNDER_PRIVATE_REPLY_TTL_MS,
} from "../../_domain/telegram/telegram-policies.js";

export async function fetchLiveGitHubStudioRuns() {
  try {
    const r = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/runs?per_page=5', {
      headers: { 'User-Agent': 'P2Media-Telegram-GM/1.0', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!r.ok) return 'تعذر قراءة سجل GitHub Actions حالياً.';
    const d = await r.json();
    const runs = (d.workflow_runs || []).slice(0, 4);
    if (!runs.length) return 'لا توجد تشغيلات مسجلة على GitHub Actions بعد.';
    return runs.map((run) => {
      const st = run.conclusion || run.status || 'unknown';
      const ts = String(run.created_at || '').replace('T', ' ').replace('Z', ' UTC');
      return `• [${st}] ${String(run.name || '').slice(0, 42)} (${run.event}, ${ts})`;
    }).join('\n');
  } catch {
    return 'سجل GitHub Actions غير متاح مؤقتاً.';
  }
}


export async function sendTelegramReply(env, chatId, text) {
  const token = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return { ok: false, reason: 'telegram_not_configured' };
  const chunks = chunkTelegramText(text, 3800);
  if (!chunks.length) return { ok: false, reason: 'empty_text' };
  let lastResult = { ok: false };
  const messageIds = [];
  const hasMd = (s) => /(?:\*\*|\*[^*\n]+\*|`[^`\n]+`|```)/.test(String(s || ''));
  for (const chunk of chunks) {
    const wantHtml = hasMd(chunk);
    const bodyPayload = wantHtml
      ? { chat_id: chatId, text: renderSafeTelegramHtml(chunk), parse_mode: 'HTML' }
      : { chat_id: chatId, text: stripTelegramMarkupToPlain(chunk) };
    let r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify(bodyPayload),
    });
    let parsed = await r.json().catch(() => ({ ok: r.ok }));
    if (wantHtml && (!r.ok || !parsed?.ok) && r.status === 400) {
      r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({ chat_id: chatId, text: stripTelegramMarkupToPlain(chunk) }),
      });
      parsed = await r.json().catch(() => ({ ok: r.ok }));
    }
    lastResult = parsed;
    if (!parsed?.ok) return { ...parsed, chunks_sent: messageIds.length };
    if (parsed?.result?.message_id) messageIds.push(parsed.result.message_id);
  }
  return { ...lastResult, chunks_sent: messageIds.length, ...(messageIds.length > 1 ? { message_ids: messageIds } : {}) };
}


export async function dispatchPrivateCheckpoint(token,ctx,id) {
  const sent = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(4500),
    headers:{authorization:'Bearer '+token,'user-agent':'P2Media-Telegram','content-type':'application/json'},
    body:JSON.stringify({ref:'main',inputs:{channel_id:ctx.channelId,slot:'private-reason:'+id}}),
  }).catch(()=>null);
  return Boolean(sent && [200,204].includes(sent.status));
}


export async function sendTelegramTypingAction(env, chatId) {
  const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || '').trim();
  if (!token || !chatId) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendChatAction`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({ chat_id: String(chatId), action: 'typing' }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/**
 * Recognizes direct read-only operational questions about live institution / workday / tasks / blockers
 * so verified live D1 data can be returned immediately (< 1.5s, 0 LLM calls, $0.00) without
 * unnecessary LLM rounds and without ever misrepresenting deterministic reads as LLM reasoning.
 */

export async function createPreFlightCheckpoint(env, ctx) {
  const { DB: db, CF_PAGES_COMMIT_SHA: sha } = env;
  const chat = configuredPrivateFounderChat(env);
  if (!db || !chat) return null;
  const id = uid('OMG-CHK');
  const now = Date.now();
  const payload = JSON.stringify({
    ...ctx,
    schema_version: 1,
    sha: /^[a-f0-9]{40}$/.test(sha || '') ? sha : 'inline',
    expires: now + FOUNDER_PRIVATE_REPLY_TTL_MS,
  });
  const hash = await checkpointDigest(payload);
  const written = await db.prepare(`INSERT OR IGNORE INTO omega_reasoning_checkpoints
    (id,idempotency_key,channel_id,employee_id,capability,status,prompt_hash,payload_json,correlation_id,attempts,last_error,created_at,updated_at)
    SELECT ?,?,channel_id,employee_id,'private_telegram','TG_INLINE_RUNNING',?,?,correlation_id,0,'INLINE_PREFLIGHT',datetime('now'),datetime('now')
    FROM omega_telegram_conversations WHERE correlation_id=? AND chat_id=? AND employee_id=? AND channel_id=?
      AND sender_role='founder' AND intent_type='incoming' LIMIT 1`)
    .bind(id, 'private:' + ctx.corr, hash, payload, ctx.corr, chat, ctx.employee, ctx.channelId).run().catch(() => null);
  return written?.meta?.changes === 1 ? id : null;
}

export async function deferPrivateReply(env, ctx, reason, { sendImmediateAck = true } = {}) {
  const { DB: db, CF_PAGES_COMMIT_SHA: sha, GITHUB_DISPATCH_TOKEN: token } = env;
  if (!token || !/^[a-f0-9]{40}$/.test(sha || '') || (env.GITHUB_WORKFLOW_REF || 'main') !== 'main') return false;
  const clean = sanitizeScopedReasoningContext(ctx.prompt, { channelId: ctx.channelId });
  if (clean.truncated) return false;
  const newId = uid('OMG-CHK'), now = Date.now();
  const payload = JSON.stringify({ ...ctx, schema_version: 1, prompt: clean.text, sha, expires: now + FOUNDER_PRIVATE_REPLY_TTL_MS });
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)))]
    .map(x => x.toString(16).padStart(2,'0')).join('');
  let id = newId;
  const written = await db.prepare(`INSERT OR IGNORE INTO omega_reasoning_checkpoints
    (id,idempotency_key,channel_id,employee_id,capability,status,prompt_hash,payload_json,correlation_id,attempts,last_error,created_at,updated_at)
    SELECT ?,?,channel_id,employee_id,'private_telegram','TG_WAITING',?,?,correlation_id,?,?,datetime('now'),datetime('now')
    FROM omega_telegram_conversations WHERE correlation_id=? AND chat_id=? AND employee_id=? AND channel_id=?
      AND sender_role='founder' AND intent_type='incoming' LIMIT 1`)
    .bind(newId,'private:'+ctx.corr,hash,payload,ctx.initialCalls ? 1 : 0,reason,ctx.corr,configuredPrivateFounderChat(env),ctx.employee,ctx.channelId).run();
  if (written?.meta?.changes !== 1) {
    // Upgrade an existing pre-flight TG_INLINE_RUNNING checkpoint cleanly without duplicating rows!
    const existing = await db.prepare(
      `SELECT id FROM omega_reasoning_checkpoints WHERE idempotency_key=? AND status='TG_INLINE_RUNNING' LIMIT 1`
    ).bind('private:' + ctx.corr).first().catch(() => null);
    if (!existing?.id) return false;
    const upgraded = await db.prepare(
      `UPDATE omega_reasoning_checkpoints SET status='TG_WAITING', prompt_hash=?, payload_json=?, last_error=?, updated_at=datetime('now')
        WHERE id=? AND status='TG_INLINE_RUNNING'`
    ).bind(hash, payload, reason, existing.id).run().catch(() => null);
    if (upgraded?.meta?.changes !== 1) return false;
    id = existing.id;
  }
  if (await dispatchPrivateCheckpoint(token,ctx,id)) {
    if (sendImmediateAck) {
      const sp = getCanonicalEmployee(ctx.employee || 'AGT-10');
      const toolsNote = Array.isArray(ctx.initialTools) && ctx.initialTools.length
        ? ` (نفّذت ${ctx.initialTools.map((t) => t.tool).join('، ')} وجاري تجهيز الخلاصة)`
        : '';
      await sendPrivateFounderAcceptanceReport(
        env,
        `معاك ${sp.name_ar} (${sp.id})\nوصلني طلبك وشغال عليه في الخلفية الآن${toolsNote}، وهبعتلك الرد الموثّق فور اكتماله (مرجع: ${id}).`
      ).catch(() => {});
    }
    return id;
  }
  // Fence unknown dispatch before emitting any error message.
  const fenced = await db.prepare("UPDATE omega_reasoning_checkpoints SET status='TG_DISPATCH_UNVERIFIED' WHERE id=? AND status='TG_WAITING'").bind(id).run();
  return fenced?.meta?.changes !== 1 ? id : false;
}


export async function dispatchPrivateCouncilRecovery(env, receiptId) {
  const token = String(env.GITHUB_DISPATCH_TOKEN || '').trim();
  const configuredRef = String(env.GITHUB_WORKFLOW_REF || 'main').trim();
  if (!token || configuredRef !== 'main') return 'COUNCIL_RECOVERY_CLOUD_DISPATCH_UNAVAILABLE';
  const db = env.DB;
  const day = cairoNow().date;
  const kind = await classifyAuthorizedCouncilRecovery(env, day, receiptId);
  if (!kind) return 'COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED';
  const followup = kind === 'followup';
  const stamp = new Date().toISOString();
  const dispatchKey = `council-recovery-dispatch:tamanina_space:${day}${followup ? ':founder-followup' : ''}`;
  const correlation = createCorrelationId('OMG-COUNCIL-DISPATCH');
  const result = await db.prepare(`
    INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    SELECT ?, 'council_recovery_dispatch', 'tamanina_space', ?, 'IN_PROGRESS', ?, ?, ?
     WHERE EXISTS (SELECT 1 FROM creator_channels WHERE id = 'tamanina_space' AND auto_pilot_enabled = 1)
       AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)
       AND EXISTS (SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key = ?
          AND scope = 'public_youtube_council_decision' AND channel_id = 'tamanina_space' AND status = ?)
       AND NOT EXISTS (SELECT 1 FROM creator_meetings WHERE channel_id = 'tamanina_space' AND meeting_date = ?)
  `).bind(dispatchKey, correlation, JSON.stringify({ authorization: 'direct_private_founder', previous_receipt_id: receiptId }),
    stamp, stamp, `council-public:tamanina_space:${day}${followup ? ':founder-new' : ''}`, followup ? 'FAILED' : 'IN_PROGRESS', day).run().catch(() => null);
  if (result?.success !== true || !Number.isSafeInteger(result?.meta?.changes)) return 'COUNCIL_RECOVERY_DISPATCH_UNVERIFIED';
  if (result.meta.changes !== 1) return 'COUNCIL_RECOVERY_DISPATCH_NOT_ACQUIRED';

  let status = 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED';
  try {
    const response = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches', {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json',
        'user-agent': 'P2Media-Founder-Council-Recovery', 'content-type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs: { channel_id: 'tamanina_space', slot: '10:15_morning_briefing', recovery_receipt_id: receiptId } }),
    });
    if (response.status === 204 || response.status === 200) status = 'COUNCIL_RECOVERY_CLOUD_DISPATCH_ACCEPTED';
    else if ([400, 401, 403, 404, 422].includes(response.status)) status = 'COUNCIL_RECOVERY_CLOUD_DISPATCH_REJECTED';
  } catch { /* The dispatch may have reached GitHub. Never retry here. */ }

  const recorded = await db.prepare(`
    UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
     WHERE idempotency_key = ? AND status = 'IN_PROGRESS' AND correlation_id = ?
  `).bind(status === 'COUNCIL_RECOVERY_CLOUD_DISPATCH_ACCEPTED' ? 'COMPLETED' : 'FAILED',
    JSON.stringify({ authorization: 'direct_private_founder', status, previous_receipt_id: receiptId }), new Date().toISOString(), dispatchKey, correlation).run().catch(() => null);
  return recorded?.success === true && recorded?.meta?.changes === 1 ? status : 'COUNCIL_RECOVERY_DISPATCH_OUTCOME_UNVERIFIED';
}

// Only a newly persisted operational Council may authorize downstream work.
