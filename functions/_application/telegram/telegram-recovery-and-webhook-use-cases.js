/**
 * P2Media Clean Architecture — Telegram Checkpoint Recovery & Webhook Orchestration Use Cases
 * ============================================================================================
 */

import { OMEGA_AUDIT_CRON, resolveCronJob } from "../../../cron_dispatcher/src/index.js";
import { runDailyAutomatedAudit } from "../../_omega-continuous-assurance.js";
import { queueHostedTrendAnalysis } from "../../_omega-hosted-trend.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import {
  constantTimeEq,
  cairoNow,
  extractJsonSafe,
  ensureCreatorTables,
  getCanonicalEmployee,
  isAuthorizedRequest,
  jsonResponse,
  uid,
} from "../../_creator-core.js";
import { createCorrelationId } from "../../_omega-foundation.js";
import { runEndOfDayCompanyReview } from "../../_autonomous-company.js";
import { resolveChannelFromFounderMessage } from "../../_multichannel-intelligence.js";
import {
  handleOmegaTelegramExecutiveMessage,
  isTelegramExecutiveEnabled,
  sanitizeOutgoingExecutiveReply,
  verifyTelegramFounderAndUpdate,
} from "../../_omega-telegram-executive.js";
import { applyVerifiedFounderCouncilQaDecision } from "../../_omega-founder-planning.js";
import { queueVerifiedFounderPublicWorkday } from "../../_omega-public-workday.js";
import {
  classifyAuthorizedCouncilRecovery,
  isFounderAuthorizedSandBaseFallback,
  readPrivateTelegramProviderCooldown,
  resolveTelegramFreeGeminiApiKey,
} from "../../_omega-dual-intelligence.js";
import {
  ACCEPTANCE_REPORT_COMMAND,
  buildTelegramAcceptanceReport,
  configuredPrivateFounderChat,
  sendPrivateFounderAcceptanceReport,
} from "../../_omega-telegram-acceptance-report.js";
import { buildSandbaseQuotaDiagnostic, QUOTA_DIAGNOSTIC_COMMAND } from "../../_omega-sandbase-quota-diagnostic.js";
import {
  buildDailyFounderIntelligenceBriefAr,
  collectDeterministicOperationalChecks,
} from "../../_omega-founder-daily-brief.js";
import {
  DEEPSEEK_PROBE_COMMAND,
  formatSandbaseSyntheticProbe,
  runSandbaseSyntheticProbe,
} from "../../_omega-deepseek-synthetic-probe.js";
import {
  applyFounderLiveRiskDecision,
  getOmegaActivationState,
  OMEGA_OPERATING_MODES,
} from "../../_omega-live-orchestrator.js";
import { conveneChannelExecutiveMeeting } from "../workday/convene-executive-meeting-use-case.js";
import { generateEpisodeWithAgents } from "../media/generate-episode-use-case.js";
import {
  CREATOR_EMPLOYEE_IDS,
  getSimpleTelegramAnswer,
  stripTelegramMarkupToPlain,
  parseFounderCommand,
  checkpointDigest,
  isDirectOperationalShiftQuestion,
  PRIVATE_RETRYABLE_REJECTION,
  PRIVATE_ATTEMPT_LIMIT,
  FOUNDER_PRIVATE_REPLY_TTL_MS,
  hasOperationalCouncilResult,
} from "../../_domain/telegram/telegram-policies.js";
import {
  sendTelegramReply,
  dispatchPrivateCheckpoint,
  sendTelegramTypingAction,
  createPreFlightCheckpoint,
  deferPrivateReply,
  dispatchPrivateCouncilRecovery,
} from "../../_infrastructure/telegram/telegram-transport-gateway.js";
import {
  buildCanonicalSpecialist,
  buildPrivateTelegramPrompt,
  buildOperationalPublicAudienceReport,
} from "./telegram-status-and-prompt-use-cases.js";
import { handleHumanDirectorMessage } from "./handle-human-director-message-use-case.js";

export async function recoverFailedShift(env, targetDigest) {
  const chat = configuredPrivateFounderChat(env);
  if (!chat || !env.GITHUB_DISPATCH_TOKEN || env.P2MEDIA_RUNTIME_ENV!=='production'
      || (env.GITHUB_WORKFLOW_REF || 'main')!=='main' || !/^[a-f0-9]{64}$/.test(targetDigest)) return false;
  const rows=await env.DB.prepare(`SELECT p.*,c.message_text FROM omega_reasoning_checkpoints p
    JOIN omega_telegram_conversations c ON c.correlation_id=p.correlation_id
      AND c.chat_id=? AND c.channel_id=p.channel_id AND c.employee_id=p.employee_id
      AND c.sender_role='founder' AND c.intent_type='incoming'
    JOIN omega_execution_traces t ON t.execution_id=p.resumed_trace_id AND t.correlation_id=p.correlation_id
    WHERE p.channel_id='tamanina_space' AND p.capability='private_telegram'
      AND p.status='TG_FAILURE_NOTICE_SENT' AND p.attempts < ?
      AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=0
      AND json_extract(t.actual_model_and_provider_json,'$.delivery.status')='SENT_VERIFIED'
      AND json_extract(t.actual_model_and_provider_json,'$.execution_kind')='BLOCKED'
      AND json_extract(t.actual_model_and_provider_json,'$.delivery.message_id')>0
      AND EXISTS(SELECT 1 FROM omega_telegram_updates u WHERE u.chat_id=c.chat_id
        AND u.correlation_id=p.correlation_id AND u.status='PROCESSED' AND u.message_ts>=unixepoch('now')-21600)
      AND (SELECT COUNT(*) FROM omega_telegram_conversations r WHERE r.correlation_id=p.correlation_id
        AND r.sender_role='employee')=1
      AND NOT EXISTS (SELECT 1 FROM omega_execution_traces x WHERE x.correlation_id=p.correlation_id
        AND x.execution_id<>p.resumed_trace_id)
    LIMIT 100`).bind(chat,PRIVATE_ATTEMPT_LIMIT).all();
  for (const row of rows.results) {
    if (await checkpointDigest(row.correlation_id)!==targetDigest) continue;
    if (!/(?:ورد[يى]|مهام|workday|shift)/iu.test(row.message_text)) return false;
    const ctx=JSON.parse(row.payload_json);
    if (ctx.corr!==row.correlation_id || ctx.noticeTrace || !ctx.founderExecutiveAuthorized) return false;
    const payload=JSON.stringify({...ctx,noticeTrace:row.resumed_trace_id,refreshContext:true,
      founderExecutiveAuthorized:false,initialTools:[],expires:Date.now()+FOUNDER_PRIVATE_REPLY_TTL_MS});
    const saved=await env.DB.prepare(`UPDATE omega_reasoning_checkpoints SET status='TG_WAITING',
      payload_json=?,prompt_hash=?,last_error='READ_ONLY_SHIFT_RECOVERY',updated_at=datetime('now')
      WHERE id=? AND status='TG_FAILURE_NOTICE_SENT' AND resumed_trace_id=? AND payload_json=?`)
      .bind(payload,await checkpointDigest(payload),row.id,row.resumed_trace_id,row.payload_json).run();
    if (saved?.meta?.changes!==1) return false;
    return dispatchPrivateCheckpoint(env.GITHUB_DISPATCH_TOKEN,ctx,row.id);
  }
  return false;
}


export async function recoverUnansweredFounderMessages(env, { maxMessages = 5, lookbackHours = 6, minAgeSeconds = 0, targetDigest = null } = {}) {
  const db = env?.DB;
  const chat = configuredPrivateFounderChat(env);
  if (!db || !chat) return { ok: false, code: 'RECOVERY_NOT_CONFIGURED', recovered: [] };
  const minAgeSec = Math.max(0, Math.min(3600, Number(minAgeSeconds || 0)));
  const rows = (await db.prepare(
    `SELECT c.id, c.channel_id, c.employee_id, c.message_text, c.correlation_id, c.created_at
     FROM omega_telegram_conversations c
     WHERE c.chat_id = ?
       AND c.sender_role = 'founder'
       AND c.intent_type = 'incoming'
       AND datetime(c.created_at) >= datetime('now', ?)
       ${minAgeSec > 0 ? `AND datetime(c.created_at) <= datetime('now', '-${minAgeSec} seconds')` : ''}
       ${targetDigest ? `AND EXISTS (SELECT 1 FROM omega_telegram_updates u
          WHERE u.correlation_id=c.correlation_id AND u.chat_id=c.chat_id AND u.status='PROCESSED'
          AND u.message_ts < unixepoch('now') - 150)` : ''}
       AND NOT EXISTS (
         SELECT 1 FROM omega_telegram_conversations r
         WHERE r.correlation_id = c.correlation_id AND r.sender_role = 'employee'
       )
       AND NOT EXISTS (
         SELECT 1 FROM omega_reasoning_checkpoints p
         WHERE p.idempotency_key = 'private:' || c.correlation_id
       )
     ORDER BY c.created_at ASC
     LIMIT ?`
  ).bind(chat, `-${Math.max(1, Math.min(24, Number(lookbackHours || 6)))} hours`, targetDigest ? 100 : Math.max(1, Math.min(10, Number(maxMessages || 5)))).all().catch(() => ({ results: [] })))?.results || [];

  const recovered = [];
  const cairo = cairoNow();
  for (const row of rows) {
    if (targetDigest) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(row.correlation_id));
      if ([...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('') !== targetDigest) continue;
    }
    const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(row.channel_id).first().catch(() => null);
    if (!ch || Number(ch.auto_pilot_enabled) === 0) continue;
    const sp = buildCanonicalSpecialist(row.employee_id || 'AGT-10');
    const prompt = buildPrivateTelegramPrompt({
      channel: ch,
      channelId: row.channel_id,
      specialist: sp,
      userText: row.message_text,
      founderExecutiveAuthorized: true,
      cairo,
      context: { recovered_unanswered_at_cairo: cairo.iso, original_received_at: row.created_at },
    });
    const chkId = await deferPrivateReply(env, {
      prompt,
      channelId: row.channel_id,
      corr: row.correlation_id,
      employee: sp.id,
      knowledge: [],
      skills: [],
      modules: ['omega_foundation', 'executive_tools'],
      initialCalls: 0,
      founderExecutiveAuthorized: true,
      refreshContext: true,
    }, 'UNANSWERED_FOUNDER_MESSAGE_RECOVERY', { sendImmediateAck: !targetDigest });
    if (chkId) {
      recovered.push({ correlation_id: row.correlation_id, employee_id: sp.id, checkpoint_id: chkId, created_at: row.created_at });
    }
  }
  return { ok: true, found_unanswered: rows.length, recovered_count: recovered.length, recovered };
}

async function resumePrivateReply(request, env, body) {
  const { DB: db, STUDIO_BRIDGE_KEY: bridge } = env;
  const chat = configuredPrivateFounderChat(env);
  const deny = () => jsonResponse(409,{ok:false,status:'PRIVATE_CHECKPOINT_UNAVAILABLE'});
  if (!chat || !bridge || env.P2MEDIA_RUNTIME_ENV !== 'production'
      || !await constantTimeEq(request.headers.get('authorization'),'Bearer '+bridge)
      || !/^OMG-CHK-[A-F0-9]{8}$/.test(body.checkpoint_id || '')
      || !/^[a-f0-9]{40}$/.test(body.commit_sha || '')) return deny();
  const row = await db.prepare(`SELECT p.*, c.message_text AS founder_text FROM omega_reasoning_checkpoints p
    JOIN omega_telegram_conversations c ON c.correlation_id=p.correlation_id AND c.chat_id=?
      AND c.channel_id=p.channel_id AND c.employee_id=p.employee_id AND c.sender_role='founder' AND c.intent_type='incoming'
    WHERE p.id=? AND (SELECT COUNT(*) FROM omega_telegram_conversations sent
      WHERE sent.correlation_id=p.correlation_id AND sent.sender_role='employee') <=
      CASE WHEN json_extract(p.payload_json,'$.noticeTrace') IS NOT NULL THEN 1 ELSE 0 END
      AND NOT EXISTS (SELECT 1 FROM omega_execution_traces t
        WHERE t.correlation_id=p.correlation_id AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1)
      AND p.capability='private_telegram' AND p.channel_id='tamanina_space'
      AND (p.status='TG_EXPIRED' OR (p.status='TG_WAITING' AND p.attempts<?))`).bind(chat,body.checkpoint_id,PRIVATE_ATTEMPT_LIMIT).first();
  if (!row) return deny();
  const ctx = JSON.parse(row.payload_json);
  // A dispatch can pick up a different main SHA when Pages skips a commit.
  // Versioned private payloads resume via the authenticated bridge and stored scope.
  const compatible = ctx.schema_version === 1 || ctx.schema_version === 2 || (ctx.schema_version == null && ctx.sha === body.commit_sha);
  if (!compatible || ctx.corr!==row.correlation_id || ctx.channelId!==row.channel_id
      || ctx.employee!==row.employee_id || !CREATOR_EMPLOYEE_IDS.includes(ctx.employee)) return deny();
  const health = await readPrivateTelegramProviderCooldown(db, env);
  const until = Date.parse(health?.cooldown_until || '');
  if (!Number.isSafeInteger(ctx.expires)) return deny();
  if (ctx.expires <= Date.now() && ctx.noticeTrace) return deny();
  if (ctx.expires <= Date.now()) {
    // A Telegram send without a receipt can still have succeeded. Claim the
    // expiry notice once and never replay an unconfirmed delivery.
    const claim = await db.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='TG_EXPIRED', last_error='REQUEST_EXPIRED_DELIVERY_UNKNOWN', updated_at=datetime('now')
      WHERE id=? AND status IN ('TG_WAITING','TG_EXPIRED') AND payload_json=?
        AND COALESCE(last_error, '') NOT IN ('REQUEST_EXPIRED_DELIVERY_UNKNOWN','REQUEST_EXPIRED_NOTICE_SENT')`)
      .bind(row.id, row.payload_json).run();
    if (claim?.meta?.changes !== 1) return deny();
    const specialist = getCanonicalEmployee(row.employee_id);
    const notice = await sendPrivateFounderAcceptanceReport(env,
      'معاك ' + specialist.name_ar + ' (' + specialist.id + ')\nالطلب ' + row.id + ' انتهت صلاحيته قبل وصول رد موثّق من النموذج.');
    if (notice.ok) {
      await db.prepare("UPDATE omega_reasoning_checkpoints SET last_error='REQUEST_EXPIRED_NOTICE_SENT', updated_at=datetime('now') WHERE id=? AND last_error='REQUEST_EXPIRED_DELIVERY_UNKNOWN'")
        .bind(row.id).run();
    }
    return jsonResponse(200, { ok: false, status: 'TG_EXPIRED', delivery: notice.ok });
  }
  if (row.status === 'TG_EXPIRED') return deny();
  const deterministic = getSimpleTelegramAnswer(row.founder_text, getCanonicalEmployee(row.employee_id), {}) !== null;
  const hasDeepSeekFallback = isFounderAuthorizedSandBaseFallback(env);
  if (!deterministic && !hasDeepSeekFallback && until>Date.now() && until<ctx.expires) return jsonResponse(200,{status:'WAITING',retry_after:Math.max(1,Math.ceil((until-Date.now())/1000))});
  const claimed=await db.prepare(`UPDATE omega_reasoning_checkpoints SET status='TG_RUNNING',attempts=attempts+1,updated_at=datetime('now')
    WHERE id=? AND status='TG_WAITING' AND attempts=? AND payload_json=?
    AND EXISTS(SELECT 1 FROM creator_channels WHERE id=? AND auto_pilot_enabled=1)
    AND EXISTS(SELECT 1 FROM omega_control_state WHERE id='global' AND kill_switch_active=0 AND omega_enabled=1)`)
    .bind(row.id,row.attempts,row.payload_json,row.channel_id).run();
  if (claimed?.meta?.changes!==1) return deny();
  const attempt = row.attempts + 1;
  const start = Date.now();
  let latestPayloadJson = row.payload_json;
  let latestCtx = { ...ctx };
  let progressNoticeCount = Number(ctx.progressNoticeCount ?? (ctx.progressNoticeSent ? 1 : 0));
  let lastProgressNoticeMs = Number(ctx.lastProgressNoticeMs || 0);
  let lastProgressSig = String(ctx.lastProgressSig || '');

  const onStageCheckpoint = async ({ stageLabel = '', executedTools = [], completedSubtasks = [] } = {}) => {
    const okToolsCount = executedTools.filter((t) => t?.ok).length;
    const subtasksCount = completedSubtasks.length;
    const sig = `${stageLabel}|t:${okToolsCount}|s:${subtasksCount}`;
    const hasRealProgress = (okToolsCount > 0 || subtasksCount > 0) && sig !== lastProgressSig;
    if (hasRealProgress) lastProgressSig = sig;
    latestCtx = {
      ...latestCtx,
      schema_version: 2,
      initialTools: executedTools,
      completedSubtasks,
      lastStage: stageLabel,
      lastProgressSig,
      progressNoticeSent: progressNoticeCount > 0,
      progressNoticeCount,
      lastProgressNoticeMs,
    };
    const nextPayload = JSON.stringify(latestCtx);
    const nextHash = await checkpointDigest(nextPayload);
    const upd = await db.prepare(
      `UPDATE omega_reasoning_checkpoints
          SET payload_json=?, prompt_hash=?, last_error=?, updated_at=datetime('now')
        WHERE id=? AND status='TG_RUNNING' AND attempts=?`
    ).bind(nextPayload, nextHash, `STAGE_SAVED:${stageLabel || 'progress'}`, row.id, attempt).run().catch(() => null);
    if (upd?.meta?.changes === 1) {
      latestPayloadJson = nextPayload;
    }
    const nowMs = Date.now();
    const elapsedSinceStart = nowMs - start;
    const elapsedSinceLastNotice = lastProgressNoticeMs ? (nowMs - lastProgressNoticeMs) : elapsedSinceStart;
    const isSubtaskDone = String(stageLabel || '').startsWith('subtask:');
    const shouldSendGroundedProgress = hasRealProgress
      && progressNoticeCount < 2
      && env.P2MEDIA_DISABLE_SLOW_NOTICE !== 'true'
      && (
        (progressNoticeCount === 0 && (elapsedSinceStart >= 15000 || isSubtaskDone))
        || (progressNoticeCount === 1 && elapsedSinceLastNotice >= 90000)
      );
    if (shouldSendGroundedProgress) {
      progressNoticeCount += 1;
      lastProgressNoticeMs = nowMs;
      latestCtx.progressNoticeSent = true;
      latestCtx.progressNoticeCount = progressNoticeCount;
      latestCtx.lastProgressNoticeMs = lastProgressNoticeMs;
      const syncedPayload = JSON.stringify(latestCtx);
      const syncedHash = await checkpointDigest(syncedPayload);
      await db.prepare(
        `UPDATE omega_reasoning_checkpoints SET payload_json=?, prompt_hash=?, updated_at=datetime('now')
          WHERE id=? AND status='TG_RUNNING' AND attempts=?`
      ).bind(syncedPayload, syncedHash, row.id, attempt).run().catch(() => {});
      latestPayloadJson = syncedPayload;
      const sp = getCanonicalEmployee(row.employee_id || 'AGT-10');
      const progressBits = [];
      if (okToolsCount > 0) progressBits.push(`فحص ${okToolsCount} مصادر حية من D1`);
      if (subtasksCount > 0) {
        const names = [...new Set(completedSubtasks.map((s) => s.target_name_ar || s.target_employee_id))].slice(0, 3).join('، ');
        progressBits.push(`استلام مراجعة المتخصصين (${names})`);
      }
      const nextStepAr = isSubtaskDone
        ? 'وجاري دلوقتي استكمال باقي النقاش وصياغة الخلاصة النهائية'
        : 'وجاري دلوقتي صياغة الخلاصة النهائية بالأدلة';
      await sendPrivateFounderAcceptanceReport(
        env,
        `معاك ${sp.name_ar} (${sp.id}) — تحديث متابعة (${progressNoticeCount}/2):\nخلصنا فعليًا ${progressBits.join(' + ')} وحفظنا النتائج الموثّقة، ${nextStepAr}.\nمرجع: ${row.id}`
      ).catch(() => {});
    }
  };

  const result = await handleHumanDirectorMessage(env,{channelId:row.channel_id,lockedEmployeeId:row.employee_id,
    userText:row.founder_text,telegramChatId:chat,telegramExecutive:{correlation_id:row.correlation_id},
    founderExecutiveAuthorized: ctx.founderExecutiveAuthorized !== false,
    resume:{...latestCtx, attempt, onStageCheckpoint,
      providerUnavailable: !hasDeepSeekFallback && until >= ctx.expires,
      canRetry: attempt < PRIVATE_ATTEMPT_LIMIT && ctx.expires - start > 120000 && (hasDeepSeekFallback || !(until >= ctx.expires))}});

  if (result.retry_reason) {
    const provider = await readPrivateTelegramProviderCooldown(db, env);
    const next = Date.parse(provider?.cooldown_until || '');
    const isTransientTelegramOutage = /^(?:TELEGRAM_|DEEPSEEK_TEXT_POOL_UNAVAILABLE|SANDBASE_|GEMINI_REQUEST_BUDGET_EXHAUSTED)/.test(String(result.retry_reason || ''));
    const hasSavedToolsForSynthesis = Array.isArray(result.retryTools) && result.retryTools.length > 0;
    const hasIndependentFailover = Boolean(String(env?.OPENROUTER_API_KEY || env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
    const defaultRetryMs = (isTransientTelegramOutage && (hasSavedToolsForSynthesis || hasIndependentFailover))
      ? (attempt <= 1 ? 15000 : 25000)
      : 30000;
    // Never let a single provider's 20-minute cooldown_until stall Telegram retries when independent failover providers exist!
    const targetRetryAtMs = (hasIndependentFailover || !Number.isFinite(next))
      ? (Date.now() + defaultRetryMs)
      : next;
    const delay = result.retry_reason === 'SYNTHESIS_RETRY_REQUIRED'
      ? 5
      : Math.max(1, Math.min(1200, Math.ceil((targetRetryAtMs - Date.now()) / 1000)));
    const retryTools = Array.isArray(result.retryTools) && result.retryTools.length
      ? result.retryTools
      : (Array.isArray(latestCtx.initialTools) ? latestCtx.initialTools : []);
    const retrySubtasks = Array.isArray(result.retrySubtasks) && result.retrySubtasks.length
      ? result.retrySubtasks
      : (Array.isArray(latestCtx.completedSubtasks) ? latestCtx.completedSubtasks : []);
    const payload = JSON.stringify({
      ...latestCtx,
      schema_version: 2,
      initialTools: retryTools,
      completedSubtasks: retrySubtasks,
      synthesisOnly: Boolean(retryTools.length || retrySubtasks.length || latestCtx.synthesisOnly),
      synthesisAttempts: Number(result.synthesisAttempts ?? latestCtx.synthesisAttempts ?? 0),
    });
    const saved = await db.prepare("UPDATE omega_reasoning_checkpoints SET status='TG_WAITING',last_error=?,payload_json=?,prompt_hash=?,updated_at=datetime('now') WHERE id=? AND status='TG_RUNNING' AND attempts=?")
      .bind(result.retry_reason,payload,await checkpointDigest(payload),row.id,attempt).run();
    return saved?.meta?.changes === 1 ? jsonResponse(200,{status:'WAITING',retry_after:delay}) : deny();
  }
  const deterministicVerified = Boolean(result.telegram_delivery?.ok && result.trace_id
    && result.execution_kind === 'DETERMINISTIC_EXECUTION' && (deterministic || result.action_taken));
  const uncertain = /_UNKNOWN$|_TRANSPORT_UNVERIFIED$/.test(result.fallback_reason || '');
  const status = uncertain ? 'TG_OUTCOME_UNKNOWN' : result.notice_suppressed ? 'TG_RECOVERY_FAILED' : result.telegram_delivery?.ok
    ? (result.model_verified || deterministicVerified ? 'SENT_VERIFIED' : 'TG_FAILURE_NOTICE_SENT')
    : 'TG_DELIVERY_UNVERIFIED';
  const saved=await db.prepare(`UPDATE omega_reasoning_checkpoints SET status=?,resumed_trace_id=?,updated_at=datetime('now'),
      last_error=? WHERE id=? AND status='TG_RUNNING'`).bind(status,result.trace_id,result.model_verified || deterministicVerified ? null : (result.fallback_reason || 'MODEL_UNVERIFIED'),row.id).run();
  return saved?.meta?.changes===1 ? jsonResponse(200,{status,model_verified:result.model_verified,deterministic_verified:deterministicVerified}) : deny();
}


export async function handleTelegramWebhookPost({ request, env: rawEnv, waitUntil }) {
  const env = hydrateEnvConfig(rawEnv);
  const body = await request.json().catch(() => null);
  if (!body) return jsonResponse(400, { detail: 'JSON required' });

  // General automatic cloud recovery for ALL stalled, orphaned, or unanswered Founder messages
  // (zero hardcoded update IDs, runs every 5 minutes via private_telegram_recovery.yml).
  if (body.action==='resume_stalled_private_reply') {
    const chat = configuredPrivateFounderChat(env);
    if (!chat || !env.STUDIO_BRIDGE_KEY || env.P2MEDIA_RUNTIME_ENV !== 'production'
        || !await constantTimeEq(request.headers.get('authorization'),'Bearer '+env.STUDIO_BRIDGE_KEY))
      return jsonResponse(403,{ok:false});

    // 0a) Reconcile expired TG_RUNNING checkpoints (> 20m inference window):
    //     - Require an accepted response and Telegram receipt. A saved draft is insufficient.
    //     - Otherwise fence as TG_OUTCOME_UNKNOWN (NEVER replay blindly on a timer!).
    const lateDelivered = await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='SENT_VERIFIED', last_error=NULL, updated_at=datetime('now')
      WHERE capability='private_telegram' AND channel_id='tamanina_space'
        AND status='TG_RUNNING'
        AND (json_extract(payload_json,'$.expires') < ? OR datetime(updated_at) < datetime('now','-25 minutes'))
        AND EXISTS (SELECT 1 FROM omega_telegram_conversations r JOIN omega_execution_traces t
          ON t.correlation_id=r.correlation_id AND t.employee_id=r.employee_id AND t.channel_id=r.channel_id
          WHERE r.correlation_id=omega_reasoning_checkpoints.correlation_id AND r.sender_role='employee'
            AND r.chat_id=? AND r.employee_id=omega_reasoning_checkpoints.employee_id AND r.channel_id=omega_reasoning_checkpoints.channel_id
            AND json_extract(t.actual_model_and_provider_json,'$.delivery.status')='SENT_VERIFIED'
            AND json_extract(t.actual_model_and_provider_json,'$.delivery.message_id')>0
            AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1)`)
      .bind(Date.now() - 60000,chat).run().catch(() => null);

    // 0a-2) Recover interrupted TG_RUNNING checkpoints that already persisted verified intermediate stages
    //       (initialTools / completedSubtasks) instead of stranding them forever — NEVER repeating completed stages!
    const recoverableRunning = (await env.DB.prepare(`SELECT id, payload_json, attempts FROM omega_reasoning_checkpoints
      WHERE capability='private_telegram' AND channel_id='tamanina_space'
        AND status='TG_RUNNING'
        AND (
          datetime(updated_at) < datetime('now','-15 minutes')
          OR (COALESCE(last_error,'') LIKE 'STAGE_SAVED:%' AND datetime(updated_at) < datetime('now','-6 minutes'))
        )
        AND attempts < ?
        AND (COALESCE(json_array_length(json_extract(payload_json,'$.initialTools')), 0) > 0
             OR COALESCE(json_array_length(json_extract(payload_json,'$.completedSubtasks')), 0) > 0)
        AND NOT EXISTS (SELECT 1 FROM omega_execution_traces t
          WHERE t.correlation_id=omega_reasoning_checkpoints.correlation_id
            AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1)
      LIMIT 3`).bind(PRIVATE_ATTEMPT_LIMIT).all().catch(() => ({ results: [] })))?.results || [];
    let recoveredStagedCheckpoints = 0;
    for (const rChk of recoverableRunning) {
      let rCtx = {};
      try { rCtx = JSON.parse(rChk.payload_json || '{}'); } catch {}
      if (Number(rCtx.stageResumeCount || 0) >= 2) continue;
      const resumedPayload = JSON.stringify({
        ...rCtx,
        schema_version: 2,
        synthesisOnly: true,
        stageResumeCount: Number(rCtx.stageResumeCount || 0) + 1,
        expires: Math.max(Number(rCtx.expires || 0), Date.now() + 900000),
      });
      const recUpd = await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
        SET status='TG_WAITING', payload_json=?, prompt_hash=?, last_error='INTERRUPTED_STAGE_RESUMED', updated_at=datetime('now')
        WHERE id=? AND status='TG_RUNNING'`).bind(resumedPayload, await checkpointDigest(resumedPayload), rChk.id).run().catch(() => null);
      if (recUpd?.meta?.changes === 1) recoveredStagedCheckpoints += 1;
    }

    const fencedUnknown = await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='TG_OUTCOME_UNKNOWN', last_error='RUNNER_EXPIRED_UNKNOWN', updated_at=datetime('now')
      WHERE capability='private_telegram' AND channel_id='tamanina_space'
        AND status='TG_RUNNING'
        AND (json_extract(payload_json,'$.expires') < ? OR datetime(updated_at) < datetime('now','-25 minutes'))`)
      .bind(Date.now() - 60000).run().catch(() => null);

    // 0a-3) Cleanly retire expired TG_WAITING checkpoints (> 20m past expires) so they never spam late replies or false stuck alerts
    await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='TG_EXPIRED', last_error=COALESCE(last_error, 'CHECKPOINT_WINDOW_EXPIRED'), updated_at=datetime('now')
      WHERE capability='private_telegram' AND channel_id='tamanina_space'
        AND status IN ('TG_WAITING','TG_DISPATCH_UNVERIFIED')
        AND CAST(COALESCE(json_extract(payload_json,'$.expires'), 0) AS INTEGER) > 0
        AND CAST(json_extract(payload_json,'$.expires') AS INTEGER) < ?`)
      .bind(Date.now() - 1200000).run().catch(() => null);

    // 0b) Bounded orphan reservation reconciliation: any RESERVED row older than 25 minutes
    //     (past the 20-min inference safety ceiling) is conservatively reconciled with
    //     units_actual = units_reserved so daily quota caps remain strict with ZERO stuck RESERVED orphans.
    const reconciledOrphans = await env.DB.prepare(`UPDATE omega_resource_reservations
      SET status='RECONCILED', units_actual=COALESCE(units_actual, units_reserved), updated_at=datetime('now')
      WHERE status='RESERVED' AND channel_id='tamanina_space'
        AND (idempotency_key LIKE 'telegram-studio:%' OR idempotency_key LIKE 'telegram-signed-gemini:%')
        AND datetime(created_at) < datetime('now','-25 minutes')`)
      .run().catch(() => null);

    const maintenanceMeta = {
      reconciled_late_delivered: Number(lateDelivered?.meta?.changes || 0),
      recovered_staged_checkpoints: recoveredStagedCheckpoints,
      reconciled_unknown_checkpoints: Number(fencedUnknown?.meta?.changes || 0),
      reconciled_orphan_reservations: Number(reconciledOrphans?.meta?.changes || 0),
    };

    // 1) Reclaim any TG_INLINE_RUNNING checkpoint orphaned by Cloudflare waitUntil cutoff (> 60s old)
    await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='TG_WAITING', last_error='INLINE_WAITUNTIL_ORPHAN_RECLAIMED', updated_at=datetime('now')
      WHERE capability='private_telegram' AND channel_id='tamanina_space'
        AND status='TG_INLINE_RUNNING' AND updated_at < datetime('now','-60 seconds')
        AND json_extract(payload_json,'$.expires')>?`)
      .bind(Date.now()).run().catch(() => {});

    // 2) Reclaim any recent TG_FAILURE_NOTICE_SENT or TG_RECOVERY_FAILED from a prior commit SHA
    //    (max 1 automatic post-fix recovery per SHA, NEVER resetting attempts=0 so reservation keys never collide!)
    const shaNow = String(body.commit_sha || env.CF_PAGES_COMMIT_SHA || '').trim();
    if (/^[a-f0-9]{40}$/.test(shaNow)) {
      const targetChkId = /^OMG-CHK-[A-F0-9]{8}$/.test(String(body.target_checkpoint_id || '').trim())
        ? String(body.target_checkpoint_id).trim() : null;
      const priorNotice = await env.DB.prepare(`SELECT p.id, p.resumed_trace_id, p.payload_json, p.correlation_id, p.attempts FROM omega_reasoning_checkpoints p
        JOIN omega_telegram_conversations c ON c.correlation_id=p.correlation_id AND c.chat_id=? AND c.sender_role='founder' AND c.intent_type='incoming'
        WHERE p.capability='private_telegram' AND p.channel_id='tamanina_space'
          AND (p.status IN ('TG_FAILURE_NOTICE_SENT','TG_RECOVERY_FAILED')
               OR (p.status='TG_EXPIRED' AND p.attempts=0))
          AND p.updated_at >= datetime('now','-6 hours')
          AND p.attempts < ?
          AND COALESCE(json_extract(p.payload_json,'$.sha'),'') <> ?
          AND COALESCE(json_extract(p.payload_json,'$.postFixSha'),'') <> ?
          AND (? IS NULL OR p.id = ?)
          AND NOT EXISTS (SELECT 1 FROM omega_execution_traces t
            WHERE t.correlation_id=p.correlation_id AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1)
          AND NOT EXISTS (SELECT 1 FROM omega_telegram_conversations c2
            JOIN omega_execution_traces t2 ON t2.correlation_id=c2.correlation_id
            WHERE c2.chat_id=c.chat_id AND c2.sender_role='founder' AND c2.message_text=c.message_text
              AND c2.created_at >= datetime('now','-6 hours')
              AND json_extract(t2.final_decision_json,'$.generated_reply_accepted')=1)
          AND (SELECT COUNT(*) FROM omega_telegram_conversations r WHERE r.correlation_id=p.correlation_id AND r.sender_role='employee') <= 1
        ORDER BY p.created_at ASC LIMIT 1`).bind(chat, PRIVATE_ATTEMPT_LIMIT, shaNow, shaNow, targetChkId, targetChkId).first().catch(() => null);
      if (priorNotice?.id) {
        let pCtx = {};
        try { pCtx = JSON.parse(priorNotice.payload_json || '{}'); } catch {}
        const upgradedPayload = JSON.stringify({
          ...pCtx,
          sha: shaNow,
          postFixSha: shaNow,
          noticeTrace: priorNotice.resumed_trace_id || pCtx.noticeTrace || 'prior_failure_notice',
          refreshContext: true,
          founderExecutiveAuthorized: pCtx.founderExecutiveAuthorized !== false,
          initialTools: Array.isArray(pCtx.initialTools) ? pCtx.initialTools : [],
          completedSubtasks: Array.isArray(pCtx.completedSubtasks) ? pCtx.completedSubtasks : [],
          expires: Date.now() + FOUNDER_PRIVATE_REPLY_TTL_MS,
        });
        await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
          SET status='TG_WAITING', payload_json=?, prompt_hash=?, last_error='AUTO_POST_FIX_RECOVERY', updated_at=datetime('now')
          WHERE id=? AND (status IN ('TG_FAILURE_NOTICE_SENT','TG_RECOVERY_FAILED') OR (status='TG_EXPIRED' AND attempts=0))`)
          .bind(upgradedPayload, await checkpointDigest(upgradedPayload), priorNotice.id).run().catch(() => {});
      }
    }

    // 2.5) Cleanly close duplicate TG_WAITING checkpoints whose identical Founder message was already answered (<6h)
    await env.DB.prepare(`UPDATE omega_reasoning_checkpoints
      SET status='TG_DEDUPLICATED', last_error='DUPLICATE_ALREADY_ANSWERED', updated_at=datetime('now')
      WHERE capability='private_telegram' AND channel_id='tamanina_space' AND status IN ('TG_WAITING','TG_DISPATCH_UNVERIFIED')
        AND EXISTS (SELECT 1 FROM omega_telegram_conversations c
          JOIN omega_telegram_conversations c2
            ON c2.chat_id=c.chat_id AND c2.sender_role='founder' AND c2.message_text=c.message_text
              AND c2.correlation_id<>c.correlation_id AND c2.created_at >= datetime('now','-6 hours')
          JOIN omega_execution_traces t2 ON t2.correlation_id=c2.correlation_id
            AND json_extract(t2.final_decision_json,'$.generated_reply_accepted')=1
          WHERE c.correlation_id=omega_reasoning_checkpoints.correlation_id AND c.chat_id=? AND c.sender_role='founder')`)
      .bind(chat).run().catch(() => {});

    // 3) Resume the oldest eligible stalled TG_WAITING / TG_DISPATCH_UNVERIFIED checkpoint
    const row = await env.DB.prepare(`SELECT p.id FROM omega_reasoning_checkpoints p
      JOIN omega_telegram_conversations c ON c.correlation_id=p.correlation_id AND c.chat_id=?
        AND c.sender_role='founder' AND c.intent_type='incoming'
      WHERE p.capability='private_telegram' AND p.channel_id='tamanina_space'
        AND p.status IN ('TG_WAITING','TG_DISPATCH_UNVERIFIED') AND p.attempts<?
        AND (p.updated_at < datetime('now','-90 seconds') OR p.last_error IN ('INLINE_WAITUNTIL_ORPHAN_RECLAIMED','AUTO_POST_FIX_RECOVERY','INTERRUPTED_STAGE_RESUMED','SYNTHESIS_RETRY_REQUIRED'))
        AND json_extract(p.payload_json,'$.expires')>?
        AND NOT EXISTS (SELECT 1 FROM omega_execution_traces t
          WHERE t.correlation_id=p.correlation_id AND json_extract(t.final_decision_json,'$.generated_reply_accepted')=1)
        AND (SELECT COUNT(*) FROM omega_telegram_conversations r
          WHERE r.correlation_id=p.correlation_id AND r.sender_role='employee') <=
          CASE WHEN json_extract(p.payload_json,'$.noticeTrace') IS NOT NULL THEN 1 ELSE 0 END
      ORDER BY p.updated_at LIMIT 1`).bind(chat, PRIVATE_ATTEMPT_LIMIT, Date.now()).first();
    if (row) {
      await env.DB.prepare("UPDATE omega_reasoning_checkpoints SET status='TG_WAITING' WHERE id=? AND status='TG_DISPATCH_UNVERIFIED' AND attempts=0").bind(row.id).run();
      return resumePrivateReply(request,env,{checkpoint_id:row.id,commit_sha:shaNow});
    }

    // 4) Catch-all safety net: recover any recent unanswered incoming Founder message (> 90s old) with no checkpoint at all
    const orphaned = await recoverUnansweredFounderMessages(env, { maxMessages: 2, lookbackHours: 6, minAgeSeconds: 90 }).catch(() => ({ recovered_count: 0 }));
    if (orphaned?.recovered_count > 0) {
      return jsonResponse(200, { status: 'WAITING', ...maintenanceMeta, recovered_count: orphaned.recovered_count, recovered: orphaned.recovered });
    }
    return jsonResponse(200,{status:'IDLE', ...maintenanceMeta});
  }
  if (body.action==='resume_private_reasoning') return resumePrivateReply(request,env,body);

  // 0. OMEGA 12 FORGE Two-Gate SHA-Bound Founder Callback Query Handler
  if (body.callback_query?.data && String(body.callback_query.data).startsWith('forge:')) {
    const secret = env?.CREATOR_TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      return jsonResponse(401, { detail: 'Invalid Telegram webhook secret' });
    }
    const cbId = String(body.callback_query.id || '');
    const cbChatId = String(body.callback_query?.message?.chat?.id || body.callback_query?.from?.id || '');
    const cbMessageId = body.callback_query?.message?.message_id || null;
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    let gateRes;
    try {
      const {
        dispatchForgeAutoBuilderWorkflow,
        mergeForgeApprovedPr,
        processForgeTelegramGateAction,
      } = await import("../../_omega-forge-core.js");
      gateRes = await processForgeTelegramGateAction(env.DB, env, {
        callbackData: String(body.callback_query.data),
        chatId: cbChatId,
        callbackQueryId: cbId,
        currentPrSha: body.current_pr_sha || null,
        liveCiStatus: body.live_ci_status || null,
        allowLiveCiLookup: true,
      });
      // End-to-End Automation: Gate 1 Approve -> auto-dispatch isolated omega12_auto_builder.yml
      if (gateRes?.ok && !gateRes.deduplicated && gateRes.gate === 'g1' && gateRes.verdict === 'APPROVED_BUILD') {
        const dispatchRes = await dispatchForgeAutoBuilderWorkflow(env, { proposalId: gateRes.proposal_id });
        gateRes.auto_builder_dispatch = dispatchRes;
        if (gateRes.receipt_ar) {
          gateRes.receipt_ar += dispatchRes.dispatched
            ? `\n• <b>البناء التلقائي:</b> بدأ التجهيز الآن في بيئة معزولة، وستصلك بطاقة التفعيل فور نجاح الفحص.`
            : `\n• <b>البناء التلقائي:</b> تم حفظ موافقتك وسيبدأ التجهيز فور توفر التنفيذ السحابي.`;
        }
      }
      // End-to-End Automation: Gate 2 Revise (`🔄 تعديل`) -> auto-dispatch Auto-Builder PR Self-Repair (<= 3 attempts)
      if (gateRes?.ok && !gateRes.deduplicated && gateRes.gate === 'g2' && gateRes.verdict === 'REVISION_REQUESTED') {
        const repairDispatch = await dispatchForgeAutoBuilderWorkflow(env, {
          proposalId: gateRes.proposal_id,
          triggeredBy: 'telegram_gate2_founder_revise',
          repairMode: true,
        });
        gateRes.auto_builder_dispatch = repairDispatch;
        if (gateRes.receipt_ar) {
          gateRes.receipt_ar += repairDispatch.dispatched
            ? `\n• <b>التعديل الذاتي:</b> بدأ الفريق مراجعة التحديث وإصلاحه وإعادة فحصه تلقائياً، وستصلك بطاقة جديدة فور الجاهزية.`
            : `\n• <b>التعديل الذاتي:</b> تم حفظ طلب التعديل وسيبدأ الإصلاح فور توفر التنفيذ السحابي.`;
        }
      }
      // End-to-End Automation: Gate 2 Approve (CI GREEN + SHA verified) -> auto-merge PR into main
      if (gateRes?.ok && !gateRes.deduplicated && gateRes.gate === 'g2' && gateRes.verdict === 'APPROVED_MERGE_CANARY') {
        const mergeRes = await mergeForgeApprovedPr(env, {
          prNumber: gateRes.pr_number,
          expectedSha: gateRes.verified_commit_sha,
          proposalId: gateRes.proposal_id,
        });
        gateRes.pr_merge_result = mergeRes;
        if (gateRes.receipt_ar) {
          gateRes.receipt_ar += mergeRes.merged
            ? `\n• <b>التفعيل المباشر:</b> تم تفعيل التحديث بنجاح على القناة مع حماية التراجع التلقائي.`
            : mergeRes.merge_dispatched
              ? `\n• <b>التفعيل المباشر:</b> جاري التفعيل الآمن تلقائياً على النسخة المباشرة وسيصلك تأكيد فور الانتهاء.`
              : `\n• <b>التفعيل المباشر:</b> تعذّر إكمال التفعيل تلقائياً الآن ولم يتم أي تغيير غير آمن.`;
        }
      }
    } catch (err) {
      gateRes = {
        ok: false,
        code: 'FORGE_CALLBACK_EXCEPTION',
        verdict: 'ERROR',
        error: String(err?.message || err).slice(0, 140),
        toast_ar: '⛔ حدث خطأ تقني أثناء تنفيذ القرار — أُبلغ السجل دون أي تغيير غير آمن.',
        receipt_ar: null,
      };
    }

    const answerText = String(
      gateRes?.toast_ar || (gateRes?.ok ? `✅ ${gateRes.verdict}` : `⛔ ${gateRes?.code || gateRes?.verdict || 'ERROR'}`)
    ).slice(0, 190);

    if (token && cbId) {
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          callback_query_id: cbId,
          text: answerText,
          show_alert: !gateRes?.ok,
        }),
      }).catch(() => {});
    }

    if (token && cbChatId && gateRes?.receipt_ar) {
      // Clear inline buttons on the original card once a terminal decision is applied cleanly
      if (gateRes.ok && !gateRes.deduplicated && cbMessageId) {
        await fetch(`https://api.telegram.org/bot${token}/editMessageReplyMarkup`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({
            chat_id: cbChatId,
            message_id: cbMessageId,
            reply_markup: { inline_keyboard: [] },
          }),
        }).catch(() => {});
      }
      // Send immediate Arabic confirmation receipt with clean HTML (zero broken Markdown)
      const sendPayload = {
        chat_id: cbChatId,
        text: gateRes.receipt_ar,
        parse_mode: 'HTML',
        ...(cbMessageId ? { reply_to_message_id: cbMessageId } : {}),
      };
      const sent = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify(sendPayload),
      }).catch(() => null);
      if (sent && !sent.ok) {
        const plainPayload = { ...sendPayload, text: stripTelegramMarkupToPlain(sendPayload.text) };
        delete plainPayload.parse_mode;
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify(plainPayload),
        }).catch(() => {});
      }
    }

    // Always return HTTP 200 to Telegram after authenticating the webhook secret so Telegram
    // never marks the webhook as failing or retries rejected/deduplicated clicks infinitely.
    return jsonResponse(200, gateRes);
  }

  // 0b. Founder-Confirmed Telegram Studio Control Callback Handler (`stact:ok:<id>` | `stact:no:<id>`)
  // Queue updates and `creator_os_studio.yml` dispatches execute ONLY here after explicit Founder button tap.
  if (body.callback_query?.data && String(body.callback_query.data).startsWith('stact:')) {
    const secret = env?.CREATOR_TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      return jsonResponse(401, { detail: 'Invalid Telegram webhook secret' });
    }
    const cbId = String(body.callback_query.id || '');
    const cbChatId = String(body.callback_query?.message?.chat?.id || body.callback_query?.from?.id || '');
    const cbMessageId = body.callback_query?.message?.message_id || null;
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    let studioRes;
    try {
      const { processFounderStudioCallbackAction } = await import("../../_omega-telegram-studio-control.js");
      studioRes = await processFounderStudioCallbackAction(env.DB, env, {
        callbackData: String(body.callback_query.data),
        chatId: cbChatId,
        callbackQueryId: cbId,
      });
    } catch (err) {
      studioRes = {
        ok: false,
        code: 'STUDIO_CALLBACK_EXCEPTION',
        verdict: 'ERROR',
        error: String(err?.message || err).slice(0, 140),
        toast_ar: '⛔ حدث خطأ تقني أثناء تنفيذ إجراء الاستوديو — لم يحدث أي نشر غير آمن.',
        receipt_ar: null,
      };
    }

    const answerText = String(
      studioRes?.toast_ar || (studioRes?.ok ? `✅ ${studioRes.verdict}` : `⛔ ${studioRes?.code || 'ERROR'}`)
    ).slice(0, 190);

    if (token && cbId) {
      await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          callback_query_id: cbId,
          text: answerText,
          show_alert: !studioRes?.ok,
        }),
      }).catch(() => {});
    }

    if (token && cbChatId && studioRes?.receipt_ar) {
      if (studioRes.ok && !studioRes.deduplicated && cbMessageId) {
        await fetch(`https://api.telegram.org/bot${token}/editMessageReplyMarkup`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({
            chat_id: cbChatId,
            message_id: cbMessageId,
            reply_markup: { inline_keyboard: [] },
          }),
        }).catch(() => {});
      }
      const sendPayload = {
        chat_id: cbChatId,
        text: studioRes.receipt_ar,
        parse_mode: 'HTML',
        ...(cbMessageId ? { reply_to_message_id: cbMessageId } : {}),
      };
      const sent = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify(sendPayload),
      }).catch(() => null);
      if (sent && !sent.ok) {
        const plainPayload = { ...sendPayload, text: stripTelegramMarkupToPlain(sendPayload.text) };
        delete plainPayload.parse_mode;
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify(plainPayload),
        }).catch(() => {});
      }
    }

    return jsonResponse(200, studioRes);
  }

  // 1. Live Telegram Webhook path (secured by X-Telegram-Bot-Api-Secret-Token when set)
  if (body.message?.chat?.id && body.message?.text) {
    const secret = env?.CREATOR_TELEGRAM_WEBHOOK_SECRET;
    if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
      return jsonResponse(401, { detail: 'Invalid Telegram webhook secret' });
    }
    const allowedChat = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
    const chatId = String(body.message.chat.id);
    if (allowedChat && chatId !== String(allowedChat)) {
      return jsonResponse(200, { ok: true, ignored: 'non_founder_chat' });
    }
    const text = String(body.message.text || '').trim();
    if (!secret || !allowedChat || !env?.DB) {
      return jsonResponse(503, { detail: 'Founder Telegram authentication is not configured' });
    }
    const forwardedMetadata = body.message?.forward_origin || body.message?.forward_from || body.message?.is_automatic_forward || null;
    const quotaDiagnostic = QUOTA_DIAGNOSTIC_COMMAND.test(text);
    const deepseekProbe = DEEPSEEK_PROBE_COMMAND.test(text);
    const publicAudienceReport = /^\/report(?:@P2mediabot)?$/i.test(text)
      && env.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS === 'verified-no-charge-429';
    const publicTrendAnalysis = /^\/trends(?:@P2mediabot)?$/i.test(text)
      && env.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS === 'verified-no-charge-429';
    const councilRecovery = /^\/meeting(?:@P2mediabot)?\s+(.*)$/i.exec(text);
    const arenaCommand = /^\/arena_(council|qa|cycle|diagnostic|week)(?:@P2mediabot)?(?:\s+([1-7]))?$/i.exec(text);
    const dailyAudit=/^\/omega_audit(?:@P2mediabot)?$/i.test(text);
    const dailyBriefCmd = /^\/omega_(?:daily_)?brief(?:@P2mediabot)?$/i.test(text);
    const recoverUnanswered = /^\/recover_unanswered(?:@P2mediabot)?$/i.test(text);
    const workday = /^\/workday(?:@P2mediabot)?(?:\s+([a-f0-9]{40}|current))?$/i.exec(text);
    const founderQa = /^\/founder_qa_(accept|run|revoke)(?:@P2mediabot)? ([a-f0-9]{40})$/i.exec(text);
    const founderLive = /^\/omega_live_risk_(accept|revoke)(?:@P2mediabot)?(?:\s+([a-f0-9]{40}|current))?$/i.exec(text);
    if ((!founderQa && /^\/founder_qa_/i.test(text)) || (!founderLive && /^\/omega_live_risk_/i.test(text)) || (!workday && /^\/workday(?:\s|$)/i.test(text))) {
      return jsonResponse(400, { ok: false, code: 'FOUNDER_POLICY_EXACT_COMMAND_REQUIRED' });
    }
    if (arenaCommand || dailyAudit || dailyBriefCmd || recoverUnanswered || deepseekProbe || quotaDiagnostic || publicAudienceReport || publicTrendAnalysis || councilRecovery || founderQa || founderLive || workday || ACCEPTANCE_REPORT_COMMAND.test(text)) {
      const privateFounderChat = configuredPrivateFounderChat(env);
      if (!privateFounderChat || privateFounderChat !== chatId || body.message.chat.type !== 'private'
          || String(body.message.from?.id) !== privateFounderChat || body.message.sender_chat
          || forwardedMetadata || body.message.forward_date || body.message.forward_from_chat
          || body.message.forward_sender_name) {
        return jsonResponse(403, { ok: false, code: 'DIRECT_PRIVATE_FOUNDER_COMMAND_REQUIRED' });
      }
      if (env.P2MEDIA_RUNTIME_ENV !== 'production') {
        return jsonResponse(403, { ok: false, code: 'REPORT_DELIVERY_REQUIRES_PRODUCTION' });
      }
      if (!Number.isSafeInteger(body.update_id) || body.update_id < 0
          || !Number.isSafeInteger(body.message.date) || body.message.date <= 0) {
        return jsonResponse(400, { ok: false, code: 'TELEGRAM_UPDATE_ID_REQUIRED' });
      }
      const messageAge = Math.floor(Date.now() / 1000) - body.message.date;
      if ((arenaCommand || dailyAudit || dailyBriefCmd || publicAudienceReport || publicTrendAnalysis || councilRecovery || founderQa || founderLive || workday) && (messageAge > 300 || messageAge < -60)) {
        return jsonResponse(400, { ok: false, code: 'PUBLIC_REPORT_UPDATE_STALE' });
      }
      if (councilRecovery && !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(councilRecovery[1])) {
        return jsonResponse(400, { ok: false, code: 'COUNCIL_RECOVERY_RECEIPT_REQUIRED' });
      }
      const auth = await verifyTelegramFounderAndUpdate(env.DB, env, {
        chatId, updateId: body.update_id, messageTs: body.message.date,
        webhookSecretHeader: request.headers.get('x-telegram-bot-api-secret-token') || '',
        requirePersistedClaim: true,
      }).catch(() => ({ ok: false, status_code: 503, code: 'TELEGRAM_UPDATE_CLAIM_UNVERIFIED' }));
      if (!auth.ok) return jsonResponse(auth.status_code, auth);
      if (arenaCommand) {
        const token = String(env.GITHUB_DISPATCH_TOKEN || '').trim();
        if (!token || String(env.GITHUB_WORKFLOW_REF || 'main') !== 'main') {
          return jsonResponse(503, { ok: false, status: 'ARENA_WORKFLOW_UNAVAILABLE' });
        }
        const subCmd = arenaCommand[1].toLowerCase();
        const isWeek = subCmd === 'week';
        const workflowUrl = isWeek
          ? 'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega11_reality.yml/dispatches'
          : 'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches';
        const dispatchBody = isWeek
          ? { ref: 'main', inputs: { mode: 'full' } }
          : { ref: 'main', inputs: { channel_id: 'tamanina_space', slot: subCmd === 'qa' ? 'arena_public_qa' : subCmd === 'cycle' ? 'arena_autonomous_cycle' : subCmd === 'diagnostic' ? 'arena_causal_diagnostic' : 'arena_public_council', ...(arenaCommand[2] ? { continuation_round: arenaCommand[2] } : {}) } };
        const dispatched = await fetch(workflowUrl, {
          method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'P2Media-Arena' },
          body: JSON.stringify(dispatchBody),
        }).catch(() => null);
        const accepted = dispatched?.status === 204 || dispatched?.status === 200;
        const delivery = await sendPrivateFounderAcceptanceReport(env, accepted
          ? (isWeek ? 'تم إطلاق أسبوع Arena المعزول (التشخيص السببي + 7 أيام عمل متسارعة بفيديو كامل يومي 1 و7) عبر GitHub Actions.' : 'تم إطلاق خطوة Arena المعزولة عبر GitHub Actions. النتيجة بعد التحقق من الإيصال.')
          : 'لم يتأكد إطلاق مجلس Arena السحابي. ' + (dispatched?.status || 'تعذر الاتصال'));
        return jsonResponse(accepted ? 202 : 503, { ok: accepted, telegram_delivery: delivery });
      }
      if (recoverUnanswered) {
        const rec = await recoverUnansweredFounderMessages(env, { maxMessages: 5, lookbackHours: 6 });
        const msg = rec.recovered_count > 0
          ? `تم استئناف ${rec.recovered_count} رسالة لم يُرد عليها في المسار السحابي بدون تكرار: ${rec.recovered.map((r) => `${r.employee_id} (${r.checkpoint_id})`).join('، ')}. الردود هتوصل تلقائياً.`
          : 'لا توجد رسائل معلّقة بدون رد خلال آخر 6 ساعات.';
        const delivery = await sendPrivateFounderAcceptanceReport(env, msg);
        return jsonResponse(delivery.ok ? 200 : 502, { ...rec, telegram_delivery: delivery });
      }
      if (dailyBriefCmd) {
        const brief = await buildDailyFounderIntelligenceBriefAr(env, { channelId: 'tamanina_space' });
        if (!brief.ok) return jsonResponse(503, brief);
        const delivery = await sendPrivateFounderAcceptanceReport(env, brief.report_ar);
        return jsonResponse(delivery.ok ? 200 : 502, { ...brief, telegram_delivery: delivery });
      }
      if (dailyAudit) {
        const operationalChecks = await collectDeterministicOperationalChecks(env.DB, env, 'tamanina_space').catch(() => ({}));
        const result=await runDailyAutomatedAudit(env.DB,env,{channelId:'tamanina_space',operationalChecks,spareQuotaAvailable:false,
          correlationId:'FOUNDER-TG-AUDIT-'+body.update_id,sendTelegramFn:msg=>sendPrivateFounderAcceptanceReport(env,msg)});
        return jsonResponse(result.ok?200:409,{ok:result.ok,status:result.overall_status,delivery:result.report_delivery_status});
      }
      if (founderLive) {
        const resolvedLiveSha = (!founderLive[2] || founderLive[2].toLowerCase() === 'current')
          ? String(env.CF_PAGES_COMMIT_SHA || '').toLowerCase()
          : founderLive[2].toLowerCase();
        const result = await applyFounderLiveRiskDecision(env.DB, env, {
          commitSha: resolvedLiveSha, revoke: founderLive[1].toLowerCase() === 'revoke',
          correlationId: `FOUNDER-TELEGRAM-LIVE-${body.update_id}`,
        });
        const report = result.ok
          ? `تم تسجيل قرار المؤسس للإصدار ${result.commit_sha}. وضع OMEGA الفعلي ${result.effective_mode}. مرجع التفعيل ${result.activation_basis || 'التفويض المسحوب'}.`
          : `تعذّر تطبيق قرار المؤسس (${result.code}).`;
        const delivery = await sendPrivateFounderAcceptanceReport(env, report);
        return jsonResponse(delivery.ok ? (result.ok ? 200 : 409) : 502, { ...result, telegram_delivery: delivery });
      }
      if (workday) {
        const resolvedWdSha = (!workday[1] || workday[1].toLowerCase() === 'current')
          ? String(env.CF_PAGES_COMMIT_SHA || '').toLowerCase()
          : workday[1].toLowerCase();
        const result=await queueVerifiedFounderPublicWorkday(env,{updateId:body.update_id,commitSha:resolvedWdSha});
        const report=result.resumed ? `استئناف المهام المتبقية في ${result.workday_id} من آخر قرار محفوظ لكريم.`
          : result.ok ? `دورة ${result.workday_id} اتبعت للمسار السحابي لبدء اجتماع كريم.`
          : `الوردية ${result.workday_id || ''} لم يثبت إطلاقها (${result.status}). لا إعادة تلقائية أو نشر.`;
        const delivery=await sendPrivateFounderAcceptanceReport(env,report);
        return jsonResponse(delivery.ok?200:502,{ok:result.ok&&delivery.ok,status:result.status,
          workday_id:result.workday_id || null,telegram_delivery:delivery});
      }
      if (founderQa) {
        const verb = founderQa[1].toLowerCase();
        const action = { accept: 'accept_founder_council_qa_risk', run: 'run_founder_council_qa_challenge',
          revoke: 'revoke_founder_council_qa_risk' }[verb];
        const result = await applyVerifiedFounderCouncilQaDecision(env.DB, env, {
          action, channel_id: 'tamanina_space', commit_sha: founderQa[2].toLowerCase(),
        }, createCorrelationId('OMG-FOUNDER-QA'));
        const outcome = result.ok
          ? (verb === 'run'
            ? ['ليلى (AGT-11): مراجعة مستقلة للأرقام العامة فقط، بدون مراجعة نص المجلس أو ترخيص النشر.',
              result.evidence.challenge_ar,
              `النموذج: ${result.evidence.model} | إيصال: ${result.evidence.response_id} | التكلفة: $0.00`].join('\n\n')
            : verb === 'accept'
              ? 'سُجل قرار المؤسس لهذا الإصدار لمراجعة ليلى فقط قبل Canary. لا يعني اعتماد Canary أو تفعيل LIVE_ADAPTIVE العام.'
              : 'أُلغي قرار تشغيل مراجعة ليلى لهذا الإصدار.')
          : `لم يكتمل إجراء مراجعة المجلس (${result.code}). لم تُجدول حلقات.`;
        const delivery = await sendPrivateFounderAcceptanceReport(env, outcome);
        return jsonResponse(delivery.ok ? 200 : 502, { ok: result.ok && delivery.ok,
          scope: result.scope || null, executed: result.executed === true,
          code: result.code || null, telegram_delivery: delivery });
      }
      if (councilRecovery) {
        const code = await dispatchPrivateCouncilRecovery(env, councilRecovery[1].toLowerCase());
        const accepted = code === 'COUNCIL_RECOVERY_CLOUD_DISPATCH_ACCEPTED';
        const delivery = await sendPrivateFounderAcceptanceReport(env, accepted
          ? 'تشغيل المجلس الجديد اتبعت للمسار السحابي. المحضر مش معتمد لحد ما يوصل ردّ موثّق، ومفيش حلقات اتجدولت.'
          : `تشغيل المجلس الجديد لم يتأكد (${code}). لم نكرر الإرسال.`);
        return jsonResponse(200, { ok: accepted, status: code, telegram_delivery: delivery });
      }
      if (publicTrendAnalysis) {
        const result = await queueHostedTrendAnalysis(env, body.update_id);
        const delivery = await sendPrivateFounderAcceptanceReport(env, result.ok
          ? 'طلب رادار الترندات اتسجّل للتنفيذ السحابي. النتيجة هتظهر بعد اكتمال التحليل.'
          : `إطلاق تحليل الترندات لم يتأكد (${result.status}). لم نكرر الطلب.`);
        return jsonResponse(delivery.ok ? (result.ok ? 202 : 409) : 502, { ...result, telegram_delivery: delivery });
      }
      const report = await (deepseekProbe
        ? runSandbaseSyntheticProbe(env.DB, env).then(formatSandbaseSyntheticProbe)
        : quotaDiagnostic
          ? buildSandbaseQuotaDiagnostic(env)
          : publicAudienceReport
            ? buildOperationalPublicAudienceReport(env, body.update_id)
            : buildTelegramAcceptanceReport(env.DB, env)).catch(() => null);
      if (!report) return jsonResponse(503, { ok: false, code: 'ACCEPTANCE_EVIDENCE_UNAVAILABLE' });
      const delivery = await sendPrivateFounderAcceptanceReport(env, report);
      if (!delivery.ok) console.warn('OMEGA_TELEGRAM_ACCEPTANCE_DELIVERY', delivery.code, delivery.provider_http_status ?? delivery.error_kind ?? null);
      return jsonResponse(delivery.ok ? 200 : 502, delivery);
    }
    if (parseFounderCommand(text) === 'trends') {
      const privateFounderChat = configuredPrivateFounderChat(env);
      if (!privateFounderChat || privateFounderChat !== chatId || body.message.chat.type !== 'private'
          || String(body.message.from?.id) !== privateFounderChat || body.message.sender_chat
          || forwardedMetadata || body.message.forward_date || body.message.forward_from_chat
          || body.message.forward_sender_name) {
        return jsonResponse(403, { ok: false, code: 'DIRECT_PRIVATE_FOUNDER_COMMAND_REQUIRED' });
      }
      const messageAge = Math.floor(Date.now() / 1000) - body.message.date;
      if (!Number.isSafeInteger(body.message.date) || messageAge > 300 || messageAge < -60) {
        return jsonResponse(400, { ok: false, code: 'TREND_UPDATE_STALE' });
      }
    }
    const channelId = await resolveChannelFromFounderMessage(env.DB, text);
    const omegaGate = await isTelegramExecutiveEnabled(env.DB, env).catch(() => ({ enabled: false }));
    const actState = await getOmegaActivationState(env.DB, env).catch(() => ({ operating_mode: 'LEGACY' }));
    const liveExecutiveActive = actState.operating_mode === OMEGA_OPERATING_MODES.LIVE_CANARY
      || actState.operating_mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;
    const command = !forwardedMetadata && parseFounderCommand(text);
    let routed = null;
    if (command) {
      const auth = await verifyTelegramFounderAndUpdate(env.DB, env, {
        chatId, updateId: body.update_id ?? null,
        messageTs: Number(body.message?.date || 0),
        webhookSecretHeader: request.headers.get('x-telegram-bot-api-secret-token') || '',
        requirePersistedClaim: command === 'trends',
      });
      if (!auth.ok) return jsonResponse(auth.status_code, auth);
    } else if (omegaGate.enabled || liveExecutiveActive) {
      const execEnv = liveExecutiveActive
        ? { ...env, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true' }
        : env;
      const result = await handleOmegaTelegramExecutiveMessage(env.DB, execEnv, {
        chatId, userText: text, updateId: body.update_id ?? null,
        messageTs: Number(body.message?.date || 0),
        webhookSecretHeader: request.headers.get('x-telegram-bot-api-secret-token') || '',
        defaultChannelId: channelId, forwardedMetadata,
      });
      if (result.handled) {
        if (result.reply_ar) await sendTelegramReply(env, chatId, result.reply_ar).catch(() => {});
        return jsonResponse(result.status_code || 200, result);
      }
      if (result.requires_llm_reasoning) routed = result;
    }
    const privateFounderChat = configuredPrivateFounderChat(env);
    const directPrivateFounder = Boolean(
      privateFounderChat && privateFounderChat === chatId && body.message.chat.type === 'private'
      && String(body.message.from?.id) === privateFounderChat && !body.message.sender_chat
      && !forwardedMetadata && !body.message.forward_date && !body.message.forward_from_chat
      && !body.message.forward_sender_name
    );
    // Permanent Cloud-Native Interactive + Pre-Flight Checkpoint Architecture:
    // 1) Immediate visual typing acknowledgment (< 250ms).
    // 2) Deterministic queries (greetings, channel status, live operational shift) execute inline (< 1.5s, 0 LLM calls).
    // 3) Cognitive/executive messages persist a durable TG_INLINE_RUNNING checkpoint BEFORE any LLM call,
    //    then execute inline via the fast interactive lane (Gemini 11s -> Dedicated Production Workers AI 4-8s -> SandBase).
    //    If longer work is needed or waitUntil is cut off, the existing checkpoint seamlessly hands off to cloud recovery!
    if (directPrivateFounder && !command) {
      const typingPromise = sendTelegramTypingAction(env, chatId);
      if (typeof waitUntil === 'function') waitUntil(typingPromise);
      else await typingPromise;
    }
    let preFlightChkId = null;
    const isDeterministicFastPath = Boolean(
      routed && (
        getSimpleTelegramAnswer(routed.user_text, getCanonicalEmployee(routed.employee_id), {}) !== null
        || isDirectOperationalShiftQuestion(routed.user_text)
      )
    );
    if (directPrivateFounder && routed?.channel_id === 'tamanina_space' && !command
        && env.P2MEDIA_RUNTIME_ENV === 'production' && typeof waitUntil === 'function'
        && !isDeterministicFastPath) {
      preFlightChkId = await createPreFlightCheckpoint(env, {
        prompt: routed.user_text,
        channelId: routed.channel_id,
        corr: routed.correlation_id,
        employee: routed.employee_id,
        knowledge: [],
        skills: [],
        modules: ['omega_foundation', 'executive_tools'],
        initialCalls: 0,
        founderExecutiveAuthorized: true,
        refreshContext: true,
      });
    }
    let signalReady;
    const ready = new Promise(resolve => { signalReady = resolve; });
    const processing = handleHumanDirectorMessage(env, {
      onReasoningReady: signalReady,
      channelId: routed?.channel_id || channelId,
      userText: routed?.user_text || text,
      telegramChatId: chatId,
      lockedEmployeeId: routed?.employee_id || null,
      trustedOperator: Boolean(command),
      founderExecutiveAuthorized: directPrivateFounder,
      telegramExecutive: routed,
    }).then(async (res) => {
      if (preFlightChkId && !res?.pending) {
        const verifiedOk = Boolean((res?.model_verified || res?.execution_kind === 'DETERMINISTIC_EXECUTION') && res?.telegram_delivery?.ok);
        if (verifiedOk) {
          await env.DB.prepare(
            `UPDATE omega_reasoning_checkpoints SET status='SENT_VERIFIED', resumed_trace_id=?, last_error=NULL, updated_at=datetime('now')
              WHERE id=? AND status='TG_INLINE_RUNNING'`
          ).bind(res.trace_id || null, preFlightChkId).run().catch(() => {});
        } else if (res?.telegram_delivery?.ok) {
          await env.DB.prepare(
            `UPDATE omega_reasoning_checkpoints SET status='TG_FAILURE_NOTICE_SENT', resumed_trace_id=?, last_error=?, updated_at=datetime('now')
              WHERE id=? AND status='TG_INLINE_RUNNING'`
          ).bind(res.trace_id || null, res?.fallback_reason || 'INLINE_UNVERIFIED_NOTICE', preFlightChkId).run().catch(() => {});
        } else {
          await env.DB.prepare(
            `UPDATE omega_reasoning_checkpoints SET status='TG_WAITING', last_error=?, updated_at=datetime('now')
              WHERE id=? AND status='TG_INLINE_RUNNING'`
          ).bind(res?.fallback_reason || 'INLINE_DELIVERY_INCOMPLETE', preFlightChkId).run().catch(() => {});
        }
      }
      return res;
    });
    // Once authenticated and routed, disconnect provider latency from the
    // webhook deadline. Commands still wait for actual tool settlement.
    if (routed && !command && typeof waitUntil === 'function') {
      const done = await Promise.race([ready.then(() => false), processing.then(() => true)]);
      if (!done) {
        waitUntil(processing.catch(async (err) => {
          console.error('TELEGRAM_REASONING_FAILED', String(err?.message || err));
          if (preFlightChkId && env.GITHUB_DISPATCH_TOKEN) {
            await env.DB.prepare(
              `UPDATE omega_reasoning_checkpoints SET status='TG_WAITING', last_error='INLINE_ERROR_AUTO_ESCALATED', updated_at=datetime('now')
                WHERE id=? AND status='TG_INLINE_RUNNING'`
            ).bind(preFlightChkId).run().catch(() => {});
            await dispatchPrivateCheckpoint(env.GITHUB_DISPATCH_TOKEN, { channelId: routed.channel_id }, preFlightChkId).catch(() => {});
            const sp = getCanonicalEmployee(routed?.employee_id || 'AGT-10');
            await sendPrivateFounderAcceptanceReport(
              env,
              `معاك ${sp.name_ar} (${sp.id})\nرسالتك محفوظة وتم تحويلها للمسار السحابي المستقل لاستكمالها تلقائياً (مرجع: ${preFlightChkId}).`
            ).catch(() => {});
          }
        }));
        return jsonResponse(200, { accepted: true, checkpoint_id: preFlightChkId });
      }
    }
    const res = await processing;
    return jsonResponse(200, { ok: true, ...res });
  }

  // 2. Direct Dashboard / Cron invocation (auth-protected)
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (body.action === 'recover_failed_shift') {
    if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'),'Bearer '+env.STUDIO_BRIDGE_KEY))
      return jsonResponse(403,{ok:false});
    const ok=await recoverFailedShift(env,body.target_digest);
    return jsonResponse(ok?200:409,{ok,recovered_count:ok?1:0});
  }
  if (body.action === 'recover_unanswered_founder_messages') {
    if (Object.hasOwn(body,'target_digest') && !/^[a-f0-9]{64}$/.test(body.target_digest || '')) return jsonResponse(400,{ok:false});
    const rec = await recoverUnansweredFounderMessages(env, {
      targetDigest: body.target_digest || null,
      maxMessages: Number(body.max_messages || 5),
      lookbackHours: Number(body.lookback_hours || 6),
    });
    return jsonResponse(rec.ok ? 200 : 409, rec);
  }
  const channelId = String(body.channel_id || 'zozo_crew');

  if (body.action === 'daily_briefing') {
    const mtg = await conveneChannelExecutiveMeeting(env, {
      channelId,
      meetingSlot: String(body.slot || '09:00_morning_briefing'),
      notifyTelegram: true,
    });
    if (mtg?.status === 'HOLD_FOR_PRODUCTION_RELEASE' || (mtg?.status === 'COUNCIL_ALREADY_SAVED' && mtg.held_for_production_release === true)) {
      return jsonResponse(200, { ok: true, status: mtg.status, meeting: mtg, prequeued_episodes: [] });
    }
    if (!hasOperationalCouncilResult(mtg, channelId)) {
      const status = mtg?.status || 'COUNCIL_RESULT_NOT_VERIFIED';
      return jsonResponse(mtg?.skipped === true ? 200 : mtg?.retryable === true ? 503 : 409,
        { ok: false, status, retryable: mtg?.retryable === true, meeting: mtg, prequeued_episodes: [] });
    }
    // Autonomous Pre-Queuing: after Morning Council finishes, employees immediately write & queue
    // today's 2 Shorts (primary + secondary) in D1 so 4:00 PM & 7:00 PM studio runs never timeout!
    const prequeued = [];
    if (env?.DB && body.prequeue_episodes !== false) {
      try {
        const today = cairoNow().date;
        const existingReady = await env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM creator_episodes
           WHERE channel_id = ? AND created_at >= ?
             AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'paused_quota_resume_pending')`
        ).bind(channelId, `${today}T00:00:00`).first().catch(() => ({ cnt: 0 }));
        const needCount = Math.max(0, 2 - Number(existingReady?.cnt || 0));
        const slots = needCount >= 2 ? ['primary', 'secondary'] : (needCount === 1 ? ['secondary'] : []);
        for (const slot of slots) {
          try {
            const ep = await generateEpisodeWithAgents(env, {
              channelId,
              format: 'short',
              slot,
              meetingId: mtg?.id || '',
              fastOnDemand: true,
            });
            prequeued.push({ id: ep?.id, slot, publish_status: ep?.publish_status, title_ar: ep?.title_ar });
          } catch (qErr) {
            prequeued.push({ slot, error: String(qErr?.message || qErr) });
          }
        }
        const founderChatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
        if (founderChatId && prequeued.length > 0) {
          const lines = prequeued.map((p, i) => (
            p.error
              ? `${i + 1}. ❌ تعذّر تجهيز الحلقة (${p.slot === 'primary' ? 'الأولى' : 'التانية'}): ${p.error.slice(0, 120)}`
              : `${i + 1}. ${p.publish_status === 'ypp_approved_ready_to_render' ? '✅ جاهزة للإنتاج' : '⏸️ قيد المراجعة'}: «${p.title_ar || 'بدون عنوان'}»`
          ));
          await sendTelegramReply(
            env,
            founderChatId,
            `✍️ تمّام يا محمود — الكتّاب والمخرج خلّصوا كتابة ومراجعة حلقات النهارده ودخلوهم طابور الإنتاج:\n${lines.join('\n')}\n\nالفيديوهات هتبدأ تترندر تلقائياً في مواعيدها وهبعتلك كل فيديو أول ما يخلص!`
          ).catch(() => {});
        }
      } catch (_) {}
    }
    return jsonResponse(200, { status: 'daily_briefing_sent', meeting: mtg, prequeued_episodes: prequeued });
  }

  if (body.action === 'evening_founder_report') {
    const eod = await runEndOfDayCompanyReview(env, {
      channelId,
      sendTelegram: body.send_telegram !== false,
    });
    return jsonResponse(eod.ok ? 200 : 503, {
      ...eod, status: eod.telegram_delivery?.sent ? 'evening_founder_report_sent'
        : eod.ok ? 'evening_founder_report_preview' : 'evening_founder_report_unverified',
    });
  }

  const userText = String(body.message || body.text || '').trim();
  if (!userText) return jsonResponse(400, { detail: 'message is required' });
  // Hard Pause Guard: block legacy `p2media-cron` Worker (`CreatorOS-Cron/1.0`) from triggering nightly reports on paused channels!
  const reqUa = String(request.headers.get('user-agent') || '');
  if (/CreatorOS-Cron/i.test(reqUa) && env?.DB && !body.force_paused_channel) {
    const chState = await env.DB.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
    if (chState && Number(chState.auto_pilot_enabled) === 0) {
      return jsonResponse(200, { ok: true, skipped: true, paused: true, channel_id: channelId, reason: 'Legacy cron blocked for paused channel (auto_pilot_enabled=0).' });
    }
  }
  const chatId = body.send_telegram ? (env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID) : null;
  const res = await handleHumanDirectorMessage(env, { channelId, userText, telegramChatId: chatId, trustedOperator: true });
  return jsonResponse(200, res);
}

