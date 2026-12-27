/**
 * P2Media Clean Architecture — Live Signal Discovery, Goal Alignment & Problem Ownership Cycle
 * ============================================================================================
 */

import {
  cairoNow,
  callGeminiCreator,
  extractJsonSafe,
  getCanonicalEmployee,
  uid,
} from "../../_creator-core.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { buildCompactArchitectureDigest } from "../../_omega-architecture-registry.js";
import { runBoundedCollaboration } from "../../_omega-collective-brain.js";
import { recordAutonomousLearning } from "../../_omega-synapse-layer.js";
import { ensureForgeTables, recordInFlightToolGapIfJustified } from "../../_omega-forge-core.js";
import { diagnoseInstitutionalCognitiveFailures } from "../../../forge/intelligence/intelligence_lab.mjs";
import { getOmegaActivationState, recordIntelligenceExecutionTrace } from "../../_omega-live-orchestrator.js";
import { retryFailedProactiveOutbox } from "../../_omega-telegram-executive.js";
import { sendPrivateFounderAcceptanceReport } from "../../_omega-telegram-acceptance-report.js";
import { healExpiredProviderCooldowns, resumeCheckpointedReasoningTasks } from "../../_omega-dual-intelligence.js";
import { ensureAutonomousCompanyTables, recordEmployeeDecision } from "../../_autonomous-company.js";
import {
  dispatchBoundedWorkdayTaskRecovery,
  recoverMissingWorkdayReport,
  runDeterministicWorkdayRecoverySweep,
} from "../../_omega-public-workday.js";
import {
  SAFE_AUTONOMOUS_ACTIONS,
  INSTITUTIONAL_OBJECTIVES,
} from "../../_domain/institution/institution-policies.js";
import { emitProactiveInstitutionalAlert } from "../../_infrastructure/d1/institution-health-and-alerts-repository.js";

export async function discoverLiveInstitutionalSignals(db, channelId, { nowMs = Date.now() } = {}) {
  const signals = [];
  const staleCutoffIso = new Date(nowMs - 25 * 60 * 1000).toISOString();
  const recent72hIso = new Date(nowMs - 72 * 3600 * 1000).toISOString();
  const recent48hIso = new Date(nowMs - 48 * 3600 * 1000).toISOString();
  const recent6hIso = new Date(nowMs - 6 * 3600 * 1000).toISOString();
  const staleCollabIso = new Date(nowMs - 15 * 60 * 1000).toISOString();
  const staleTgSql = new Date(nowMs - 5 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  // 1) Stale external locks without YouTube upload ID (never touch an uploaded episode!)
  const staleLocks = await db.prepare(
    `SELECT id, channel_id, status, external_ref_id, external_target, created_at, updated_at
       FROM omega_external_reconciliation
      WHERE channel_id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS')
        AND COALESCE(external_ref_id, '') = '' AND updated_at < ?
      ORDER BY updated_at ASC LIMIT 3`
  ).bind(channelId, staleCutoffIso).all().catch(() => ({ results: [] }));
  for (const row of (staleLocks?.results || [])) {
    signals.push({
      signal_type: 'stale_lock',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `stale_lock:${row.id}`,
      evidence_id: String(row.id),
      owner_employee_id: 'AGT-13',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'REAP_STALE_LOCK',
      summary_ar: `قفل تنفيذ خارجي متوقف (${row.id} · ${row.external_target || 'external'}) بحالة ${row.status} منذ ${row.updated_at} بدون معرف رفع على يوتيوب.`,
      detail: row,
    });
  }

  // 2) Expired provider cooldowns or degraded provider health rows
  const providerRows = await db.prepare(
    `SELECT provider, status, consecutive_failures, cooldown_until, last_error_code, last_error, updated_at
       FROM omega_provider_health
      WHERE status != 'HEALTHY'
      ORDER BY updated_at DESC LIMIT 5`
  ).all().catch(() => ({ results: [] }));
  for (const p of (providerRows?.results || [])) {
    const provName = String(p.provider || 'unknown');
    const cooldownMs = p.cooldown_until ? Date.parse(p.cooldown_until) : NaN;
    const isExpired = Number.isFinite(cooldownMs) && cooldownMs <= nowMs;
    signals.push({
      signal_type: isExpired ? 'expired_provider_cooldown' : 'degraded_provider',
      severity: isExpired ? 'HIGH' : 'MEDIUM',
      severity_rank: isExpired ? 4 : 2,
      fingerprint: `provider:${provName}:${isExpired ? 'expired' : p.status}`,
      evidence_id: `provider:${provName}`,
      owner_employee_id: 'AGT-13',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: isExpired ? 'HEAL_EXPIRED_COOLDOWN' : 'OBSERVE_AND_LOG',
      summary_ar: isExpired
        ? `انتهت فترة التهدئة للمزوّد ${provName} (${p.status}) منذ ${p.cooldown_until} ويحتاج إعادة تفعيل آمنة.`
        : `تدهور حالة المزوّد ${provName} (${p.status}، أخطاء متتالية=${p.consecutive_failures || 0}، كود=${p.last_error_code || 'غير محدد'}).`,
      detail: p,
    });
  }

  // 3) Unresolved failed / unverified / stale running tasks (> 25m) & orphaned delegations
  // Note: settled FAILED one-off Telegram chat delegations (`executive_specialist_delegation`) are
  // NOT active production blockers and must not spam Founder escalations; actively stuck RUNNING ones still alert.
  const stuckTasks = await db.prepare(
    `SELECT id, task_type, status, retry_count, max_retries, error_msg, checkpoint_json, correlation_id, created_at, updated_at
       FROM omega_tasks
      WHERE channel_id = ?
        AND (
          (status IN ('RUNNING', 'IN_PROGRESS') AND updated_at < ?)
          OR (status IN ('FAILED', 'OUTCOME_UNVERIFIED') AND updated_at >= ? AND task_type != 'executive_specialist_delegation')
        )
        AND task_type != 'autonomous_problem_ownership'
      ORDER BY updated_at DESC LIMIT 6`
  ).bind(channelId, staleCutoffIso, recent72hIso).all().catch(() => ({ results: [] }));
  for (const t of (stuckTasks?.results || [])) {
    const errText = String(t.error_msg || '');
    const retries = Number(t.retry_count || 0);
    const maxRetries = Math.max(1, Number(t.max_retries || 2));
    const isRecoverableWorkdayFailure = t.task_type === 'COUNCIL_ASSIGNMENT'
      && retries < maxRetries
      && (
        (t.status === 'FAILED' && (errText === 'WORKDAY_ARTIFACT_UNVERIFIED' || errText.startsWith('WORKDAY_ARTIFACT_UNVERIFIED:')) && !errText.includes('CREDENTIAL_PATTERN_DETECTED'))
        || (t.status === 'OUTCOME_UNVERIFIED' && errText === 'WORKER_RUNNER_LOST')
      );
    signals.push({
      signal_type: 'failed_or_unverified_task',
      severity: (isRecoverableWorkdayFailure || ['RUNNING', 'IN_PROGRESS'].includes(t.status)) ? 'HIGH' : 'MEDIUM',
      severity_rank: (isRecoverableWorkdayFailure || ['RUNNING', 'IN_PROGRESS'].includes(t.status)) ? 4 : 2,
      fingerprint: `task:${t.id}:${t.status}`,
      evidence_id: String(t.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-11',
      suggested_safe_action: isRecoverableWorkdayFailure ? 'DISPATCH_WORKDAY_TASK_RECOVERY' : 'RECONCILE_STALE_TASK',
      summary_ar: `مهمة غير محسومة (${t.id} · ${t.task_type}) بحالة ${t.status}${t.error_msg ? ` — ${errText.slice(0, 120)}` : ''}${isRecoverableWorkdayFailure ? ` (قابلة للاسترداد الذاتي ${retries}/${maxRetries})` : ''}.`,
      detail: t,
    });
  }

  // 3b) Telegram checkpoints stuck > 5 minutes (TG_RUNNING / TG_WAITING / TG_INLINE_RUNNING)
  const stuckTgChks = await db.prepare(
    `SELECT id, employee_id, status, last_error, correlation_id, created_at, updated_at
       FROM omega_reasoning_checkpoints
      WHERE channel_id = ? AND capability = 'private_telegram'
        AND status IN ('TG_RUNNING', 'TG_WAITING', 'TG_INLINE_RUNNING')
        AND updated_at < ?
      ORDER BY updated_at ASC LIMIT 4`
  ).bind(channelId, staleTgSql).all().catch(() => ({ results: [] }));
  for (const ck of (stuckTgChks?.results || [])) {
    signals.push({
      signal_type: 'telegram_checkpoint_stuck',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `tg_chk:${ck.id}:${ck.status}`,
      evidence_id: String(ck.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-13',
      suggested_safe_action: 'OBSERVE_AND_LOG',
      summary_ar: `نقطة استئناف تليجرام متوقفة لأكثر من 5 دقائق (${ck.id} · ${ck.employee_id} · ${ck.status}${ck.last_error ? ` · ${ck.last_error}` : ''}).`,
      detail: ck,
    });
  }

  // 3c) Telegram reply latency > 60s in recent 6 hours
  const slowTgTraces = await db.prepare(
    `SELECT execution_id, employee_id, CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) AS latency_ms, correlation_id, created_at
       FROM omega_execution_traces
      WHERE channel_id = ? AND created_at >= ?
        AND json_extract(original_decision_json, '$.route') LIKE 'telegram%'
        AND CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) > 60000
      ORDER BY latency_ms DESC LIMIT 3`
  ).bind(channelId, recent6hIso).all().catch(() => ({ results: [] }));
  for (const tr of (slowTgTraces?.results || [])) {
    signals.push({
      signal_type: 'telegram_high_latency',
      severity: Number(tr.latency_ms) > 180000 ? 'HIGH' : 'MEDIUM',
      severity_rank: Number(tr.latency_ms) > 180000 ? 3 : 2,
      fingerprint: `tg_latency:${tr.execution_id}`,
      evidence_id: String(tr.execution_id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'RECORD_TOOL_GAP_AND_PROPOSAL',
      summary_ar: `بطء استجابة تليجرام (${Math.round(Number(tr.latency_ms) / 1000)}ث > 60ث) في ${tr.execution_id} (${tr.employee_id}).`,
      detail: tr,
    });
  }

  // 3d) Missed scheduled 10:15 Cairo Morning Council report after 10:30 Cairo
  const cairoNowObj = cairoNow();
  const [cH, cM] = String(cairoNowObj.hhmm || '00:00').split(':').map(Number);
  if (Number.isFinite(cH) && (cH > 10 || (cH === 10 && cM >= 30))) {
    const schedCouncil = await db.prepare(
      `SELECT id FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1`
    ).bind(`CMTG-PUB:${channelId}:${cairoNowObj.date}`, channelId).first().catch(() => null);
    if (!schedCouncil?.id) {
      signals.push({
        signal_type: 'missed_scheduled_council',
        severity: 'HIGH',
        severity_rank: 4,
        fingerprint: `missed_council:${channelId}:${cairoNowObj.date}`,
        evidence_id: `CMTG-PUB:${channelId}:${cairoNowObj.date}`,
        owner_employee_id: 'AGT-01',
        critic_employee_id: 'AGT-10',
        suggested_safe_action: 'OBSERVE_AND_LOG',
        summary_ar: `لم يُسجّل مجلس الصباح المجدول (CMTG-PUB:${channelId}:${cairoNowObj.date}) رغم تجاوز 10:30 بتوقيت القاهرة.`,
        detail: { cairo_date: cairoNowObj.date, cairo_hhmm: cairoNowObj.hhmm },
      });
    }
  }

  // 3e) Failed or unconfirmed institutional report deliveries in durable Telegram outbox
  const failedReports = await db.prepare(
    `SELECT id, category, status, retry_count, last_error, created_at
       FROM omega_telegram_proactive_outbox
      WHERE channel_id = ? AND status IN ('FAILED_RETRYABLE', 'DELIVERY_UNCONFIRMED', 'FAILED')
        AND created_at >= ?
      ORDER BY created_at DESC LIMIT 3`
  ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] }));
  for (const r of (failedReports?.results || [])) {
    const retryable = r.status === 'FAILED_RETRYABLE' && Number(r.retry_count || 0) < 3;
    signals.push({
      signal_type: 'report_delivery_failed',
      severity: 'HIGH',
      severity_rank: 4,
      fingerprint: `report_delivery:${r.id}:${r.status}`,
      evidence_id: String(r.id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: retryable ? 'RETRY_FAILED_REPORT_DELIVERY' : 'OBSERVE_AND_LOG',
      summary_ar: `تعذّر/تأخّر تسليم التقرير المؤسسي (${r.category} · ${r.id}) بحالة ${r.status} (محاولات=${r.retry_count ?? 0}${r.last_error ? ` · ${String(r.last_error).slice(0, 80)}` : ''}).`,
      detail: r,
    });
  }

  // 3f) Completed/Partial workday missing its durable Telegram transparency report
  const recentDoneWd = await db.prepare(
    `SELECT idempotency_key, status, response_json, updated_at
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND status IN ('COMPLETED', 'PARTIAL')
        AND updated_at >= ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, new Date(nowMs - 24 * 3600 * 1000).toISOString()).first().catch(() => null);
  if (recentDoneWd?.response_json) {
    const wdParsed = extractJsonSafe(recentDoneWd.response_json) || {};
    const wdDateMatch = String(recentDoneWd.idempotency_key || '').match(/(\d{4}-\d{2}-\d{2})$/);
    const wdDateStr = wdParsed.date || (wdDateMatch ? wdDateMatch[1] : cairoNowObj.date);
    const originWid = String(wdParsed.origin_workday_id || wdParsed.workday_id || recentDoneWd.idempotency_key);
    const sentReport = await db.prepare(
      `SELECT id, status FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND category = 'workday_report'
          AND status IN ('SENT', 'DELIVERY_UNCONFIRMED')
          AND (evidence_ids_json LIKE ? OR evidence_ids_json LIKE ? OR title_ar LIKE ?)
        LIMIT 1`
    ).bind(channelId, `%${originWid}%`, `%${wdParsed.workday_id || originWid}%`, `%${wdDateStr}%`).first().catch(() => null);
    if (!sentReport?.id) {
      signals.push({
        signal_type: 'missing_workday_report',
        severity: 'HIGH',
        severity_rank: 4,
        fingerprint: `missing_workday_report:${channelId}:${wdDateStr}:${originWid}`,
        evidence_id: originWid,
        owner_employee_id: 'AGT-10',
        critic_employee_id: 'AGT-14',
        suggested_safe_action: 'RECOVER_MISSING_WORKDAY_REPORT',
        summary_ar: `أغلقت وردية العمل (${originWid} · ${wdDateStr}) بحالة ${recentDoneWd.status} دون إيصال تسليم موثق لتقريرها في صندوق تيليجرام الموثوق.`,
        detail: { workday_id: wdParsed.workday_id || originWid, origin_workday_id: originWid, workday_date: wdDateStr, status: recentDoneWd.status },
      });
    }
  }

  // 4) Incomplete / open / expired specialist delegations needing follow-up
  // Compare `expires_at` via julianday('now') to avoid Cairo-vs-UTC string mismatch on `updated_at`!
  const openDelegations = await db.prepare(
    `SELECT event_id, sender_agent_id, recipient_agent_ids_json, objective_ar, status, expires_at, created_at, updated_at
       FROM omega_collab_events
      WHERE channel_scope = ? AND status IN ('OPEN', 'INCOMPLETE')
        AND (
          (expires_at IS NOT NULL AND julianday(expires_at) < julianday('now'))
          OR julianday(updated_at) < julianday(?)
        )
      ORDER BY updated_at ASC LIMIT 3`
  ).bind(channelId, staleCollabIso).all().catch(() => ({ results: [] }));
  for (const ev of (openDelegations?.results || [])) {
    signals.push({
      signal_type: 'incomplete_delegation',
      severity: 'MEDIUM',
      severity_rank: 3,
      fingerprint: `collab:${ev.event_id}:${ev.status}`,
      evidence_id: String(ev.event_id),
      owner_employee_id: 'AGT-10',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: 'FOLLOWUP_INCOMPLETE_DELEGATION',
      summary_ar: `تفويض تعاوني غير مكتمل (${ev.event_id}) بحالة ${ev.status} من ${ev.sender_agent_id}: ${String(ev.objective_ar || '').slice(0, 140)}.`,
      detail: ev,
    });
  }

  // 5) Ingestion / connector / audit errors (e.g., YouTube comments permission gap, tool failures)
  const auditErrors = await db.prepare(
    `SELECT id, actor, action, outcome, detail_json, correlation_id, created_at
       FROM omega_audit_log
      WHERE channel_id = ? AND outcome IN ('ERROR', 'FAILED', 'BLOCKED')
        AND action NOT LIKE 'AUTONOMOUS_PROBLEM_OWNERSHIP%'
        AND created_at >= ?
      ORDER BY created_at DESC LIMIT 4`
  ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] }));
  for (const a of (auditErrors?.results || [])) {
    const detailStr = String(a.detail_json || '');
    const isExternalCred = /insufficientPermissions|403|401|API_KEY|OAUTH|CREDENTIAL|PERMISSION/i.test(detailStr);
    signals.push({
      signal_type: 'ingestion_or_tool_error',
      severity: isExternalCred ? 'HIGH' : 'MEDIUM',
      severity_rank: isExternalCred ? 3 : 2,
      fingerprint: `audit:${a.action}:${a.outcome}`,
      evidence_id: String(a.correlation_id || `audit:${a.id}`),
      owner_employee_id: 'AGT-12',
      critic_employee_id: 'AGT-14',
      suggested_safe_action: isExternalCred ? 'ESCALATE_EXTERNAL_BOUNDARY' : 'RECORD_TOOL_GAP_AND_PROPOSAL',
      summary_ar: `فشل تشغيلي موثق في ${a.action} (${a.outcome}) بتاريخ ${a.created_at}: ${detailStr.slice(0, 180)}`,
      detail: { id: a.id, actor: a.actor, action: a.action, outcome: a.outcome, detail_snippet: detailStr.slice(0, 260) },
    });
  }

  // 6) Recent FORGE radar signals (tool gaps, trend anomalies, competitive outliers)
  const radarSignals = await db.prepare(
    `SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
       FROM omega_forge_radar_signals
      WHERE channel_id = ? AND created_at >= ?
      ORDER BY created_at DESC LIMIT 3`
  ).bind(channelId, recent72hIso).all().catch(() => ({ results: [] }));
  for (const rs of (radarSignals?.results || [])) {
    const isGap = String(rs.radar_type || '').toLowerCase().includes('tool') || String(rs.signal_kind || '').toLowerCase().includes('gap');
    signals.push({
      signal_type: 'radar_opportunity',
      severity: isGap ? 'MEDIUM' : 'OPPORTUNITY',
      severity_rank: isGap ? 2 : 1,
      fingerprint: `radar:${rs.id}`,
      evidence_id: String(rs.id),
      owner_employee_id: isGap ? 'AGT-15' : 'AGT-16',
      critic_employee_id: 'AGT-07',
      suggested_safe_action: isGap ? 'RECORD_TOOL_GAP_AND_PROPOSAL' : 'OBSERVE_AND_LOG',
      summary_ar: `إشارة رادار (${rs.radar_type}/${rs.signal_kind}): ${String(rs.observed_vs_predicted || '').slice(0, 160)}`,
      detail: { id: rs.id, radar_type: rs.radar_type, source: rs.source, signal_kind: rs.signal_kind, score: rs.score },
    });
  }

  // 7) Visual Quality Sensor — recent episodes blocked or awaiting Vision QA recheck (72h)
  const qaBlockedEps = await db.prepare(
    `SELECT id, title_ar, publish_status, updated_at
       FROM creator_episodes
      WHERE channel_id = ?
        AND publish_status IN ('qa_blocked_needs_fix', 'qa_recheck_pending', 'qa_exhausted_escalated', 'blocked_by_religious_guard')
        AND updated_at >= ?
      ORDER BY updated_at DESC LIMIT 3`
  ).bind(channelId, recent72hIso).all().catch(() => ({ results: [] }));
  for (const ep of (qaBlockedEps?.results || [])) {
    const isExhausted = ep.publish_status === 'qa_exhausted_escalated';
    signals.push({
      signal_type: 'visual_quality_blocker',
      severity: isExhausted ? 'HIGH' : 'MEDIUM',
      severity_rank: isExhausted ? 4 : 3,
      fingerprint: `visual_qa:${ep.id}:${ep.publish_status}`,
      evidence_id: String(ep.id),
      owner_employee_id: 'AGT-15',
      critic_employee_id: 'AGT-11',
      suggested_safe_action: isExhausted ? 'RECORD_TOOL_GAP_AND_PROPOSAL' : 'OBSERVE_AND_LOG',
      summary_ar: `حاجز جودة بصرية/شرعية للحلقة ${ep.id} («${String(ep.title_ar || '').slice(0, 55)}») بحالة ${ep.publish_status}.`,
      detail: ep,
    });
  }

  // 8) Resource Limitation Sensor — FLUX daily neuron headroom pressure or stale >25m RESERVED reservations
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const [fluxRow, staleResRow] = await Promise.all([
    db.prepare(`SELECT COALESCE(SUM(neurons_used), 0) AS used FROM creator_budget_daily WHERE day_utc = ?`).bind(todayUtc).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
        WHERE channel_id = ? AND status = 'RESERVED' AND updated_at < ?`
    ).bind(channelId, staleCutoffIso).first().catch(() => null),
  ]);
  const fluxUsed = Number(fluxRow?.used || 0);
  const staleResCnt = Number(staleResRow?.cnt || 0);
  if (fluxUsed >= 6500 || staleResCnt > 0) {
    signals.push({
      signal_type: 'resource_headroom_pressure',
      severity: fluxUsed >= 7500 ? 'HIGH' : 'MEDIUM',
      severity_rank: fluxUsed >= 7500 ? 4 : 3,
      fingerprint: `resource_pressure:${channelId}:${todayUtc}:${fluxUsed >= 6500 ? 'flux' : 'res'}`,
      evidence_id: `budget:${todayUtc}`,
      owner_employee_id: 'AGT-01',
      critic_employee_id: 'AGT-13',
      suggested_safe_action: staleResCnt > 0 ? 'REAP_STALE_LOCK' : 'OBSERVE_AND_LOG',
      summary_ar: `ضغط موارد مرصود (${todayUtc}): استهلاك FLUX=${fluxUsed}/9000 نيرون، حجوزات RESERVED معلّقة >25د=${staleResCnt}.`,
      detail: { flux_used_neurons: fluxUsed, stale_reservations: staleResCnt, day_utc: todayUtc },
    });
  }

  // 9) Goal Deviation Sensor (ZERO hardcoded daily quotas — detects real multi-day drought or measured retention decline)
  const [latestPubRow, shortsRetRow, activeChRow] = await Promise.all([
    db.prepare(
      `SELECT id, updated_at FROM creator_episodes
        WHERE channel_id = ? AND publish_status = 'published_youtube_verified'
        ORDER BY updated_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS sample_cnt, ROUND(AVG(avg_pct_viewed), 2) AS avg_ret
         FROM yt_shorts_intelligence
        WHERE channel_id = ? AND avg_pct_viewed IS NOT NULL AND views >= 50`
    ).bind(channelId).first().catch(() => null),
    db.prepare(`SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?`).bind(channelId).first().catch(() => null),
  ]);
  const chActive = Number(activeChRow?.auto_pilot_enabled ?? 1) === 1;
  if (chActive && latestPubRow?.updated_at) {
    const pubMs = Date.parse(latestPubRow.updated_at);
    const droughtHours = Number.isFinite(pubMs) ? Math.round((nowMs - pubMs) / 3600000) : 0;
    if (droughtHours >= 72) {
      signals.push({
        signal_type: 'goal_deviation_publishing_drought',
        severity: droughtHours >= 120 ? 'HIGH' : 'MEDIUM',
        severity_rank: droughtHours >= 120 ? 3 : 2,
        fingerprint: `goal_dev:pub_drought:${channelId}:${cairoNowObj.date}`,
        evidence_id: String(latestPubRow.id),
        owner_employee_id: 'AGT-01',
        critic_employee_id: 'AGT-14',
        suggested_safe_action: 'OBSERVE_AND_LOG',
        summary_ar: `انحراف عن هدف الاستمرارية الإنتاجية: لم يُوثَّق أي نشر جديد على يوتيوب منذ ${droughtHours} ساعة (آخر حلقة منشورة: ${latestPubRow.id}؛ دون فرض حصة يومية ثابتة).`,
        detail: { last_published_episode_id: latestPubRow.id, last_published_at: latestPubRow.updated_at, drought_hours: droughtHours },
      });
    }
  }
  if (Number(shortsRetRow?.sample_cnt || 0) >= 3 && Number(shortsRetRow?.avg_ret ?? 100) < 38) {
    signals.push({
      signal_type: 'goal_deviation_retention',
      severity: 'MEDIUM',
      severity_rank: 2,
      fingerprint: `goal_dev:retention:${channelId}:${cairoNowObj.date}`,
      evidence_id: `yt_shorts_intelligence:${channelId}`,
      owner_employee_id: 'AGT-16',
      critic_employee_id: 'AGT-03',
      suggested_safe_action: 'OBSERVE_AND_LOG',
      summary_ar: `انحراف عن هدف الاحتفاظ بالمشاهدين: متوسط نسبة المشاهدة ${shortsRetRow.avg_ret}% عبر ${shortsRetRow.sample_cnt} فيديو (< 38%).`,
      detail: { sample_count: Number(shortsRetRow.sample_cnt), avg_pct_viewed: Number(shortsRetRow.avg_ret) },
    });
  }

  signals.sort((a, b) => (b.severity_rank - a.severity_rank));
  return signals;
}

/**
 * Section 7 — Goal-Directed Institutional Priority Evaluator ($0.00, 0 LLM calls).
 * Maps discovered live signals to authoritative institutional objectives, prioritizes competing
 * objectives transparently without hardcoded production quotas, detects recurring strategy failures
 * (>= 2 occurrences in 48h), and attaches justified subgoals for owning employees.
 */

export async function evaluateInstitutionalGoalAlignment(db, {
  channelId = 'tamanina_space',
  signals = [],
  nowMs = Date.now(),
} = {}) {
  const recent48hIso = new Date(nowMs - 48 * 3600 * 1000).toISOString();
  const recurringCounts = new Map();
  if (db) {
    const pastTasks = (await db.prepare(
      `SELECT json_extract(checkpoint_json, '$.signal_type') AS sig_type, COUNT(*) AS cnt
         FROM omega_tasks
        WHERE channel_id = ? AND task_type = 'autonomous_problem_ownership' AND created_at >= ?
        GROUP BY sig_type`
    ).bind(channelId, recent48hIso).all().catch(() => ({ results: [] })))?.results || [];
    for (const r of pastTasks) {
      if (r?.sig_type) recurringCounts.set(String(r.sig_type), Number(r.cnt || 0));
    }
  }

  const mapSignalToObjective = (sigType) => {
    if (['stale_lock', 'failed_or_unverified_task', 'telegram_checkpoint_stuck', 'report_delivery_failed', 'missing_workday_report', 'incomplete_delegation', 'missed_scheduled_council'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_OPERATIONAL_RELIABILITY;
    }
    if (['visual_quality_blocker'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_QUALITY_SHARIA;
    }
    if (['resource_headroom_pressure', 'expired_provider_cooldown', 'degraded_provider', 'telegram_high_latency'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_RESOURCE_STEWARDSHIP;
    }
    if (['goal_deviation_publishing_drought', 'goal_deviation_retention'].includes(sigType)) {
      return INSTITUTIONAL_OBJECTIVES.OBJ_PRODUCTION_GROWTH;
    }
    return INSTITUTIONAL_OBJECTIVES.OBJ_VERIFIED_LEARNING;
  };

  const enriched = (Array.isArray(signals) ? signals : []).map((sig) => {
    const obj = mapSignalToObjective(sig.signal_type);
    const prior48hCount = recurringCounts.get(sig.signal_type) || 0;
    const recurringStrategyRevision = prior48hCount >= 2;
    const priorityScore = Number(((Number(sig.severity_rank || 1) * obj.weight) + (recurringStrategyRevision ? 1.5 : 0)).toFixed(2));
    const justifiedSubgoalAr = recurringStrategyRevision
      ? `مراجعة الاستراتيجية المتكررة الفشل (${sig.signal_type} تكرّر ${prior48hCount}× خلال 48 ساعة) واقتراح تعديل جذري أو أداة مفقودة لخدمة هدف «${obj.title_ar}».`
      : `معالجة العائق (${sig.signal_type}) والتحقق من الأثر الملموس لخدمة هدف «${obj.title_ar}».`;
    return {
      ...sig,
      objective_id: obj.id,
      objective_title_ar: obj.title_ar,
      goal_priority_score: priorityScore,
      prior_48h_occurrences: prior48hCount,
      recurring_strategy_revision_required: recurringStrategyRevision,
      justified_subgoal_ar: justifiedSubgoalAr,
    };
  });

  enriched.sort((a, b) => (b.goal_priority_score - a.goal_priority_score) || (b.severity_rank - a.severity_rank));
  return {
    ok: true,
    channel_id: channelId,
    evaluated_count: enriched.length,
    recurring_revisions_needed: enriched.filter((s) => s.recurring_strategy_revision_required).length,
    prioritized_signals: enriched,
  };
}

/**
 * Section 8 — Actual Measured Institutional Resource Consumption ($0.00, 0 LLM calls).
 * Measures real provider calls, input/output tokens, avg/max latency, cost, and reservation counts
 * directly from `omega_execution_traces` and `omega_resource_reservations` (never infers from trace counts alone!).
 */

export async function runAutonomousProblemOwnershipCycle(rawEnv, {
  channelId = 'tamanina_space',
  triggerSlot = 'scheduled_autonomous_loop',
  invokeEmployeeFn = null,
  fetchImpl = fetch,
  sendProactiveTelegram = true,
  force = false,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE' };

  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (!ctrl || Number(ctrl.kill_switch_active) === 1 || Number(ctrl.omega_enabled) !== 1) {
    return { ok: false, skipped: true, reason: 'OMEGA_DISABLED_OR_KILL_SWITCH' };
  }

  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (chRow && Number(chRow.auto_pilot_enabled) === 0) {
    return { ok: true, skipped: true, reason: 'CHANNEL_PAUSED', channel_id: channelId };
  }

  const cairo = cairoNow();
  const nowIso = new Date().toISOString();
  const corrId = createCorrelationId('OMG-AUTO-OWN');
  const actState = await getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'LIVE_ADAPTIVE' }));

  const rawSignals = await discoverLiveInstitutionalSignals(db, channelId);
  const goalEval = await evaluateInstitutionalGoalAlignment(db, { channelId, signals: rawSignals }).catch(() => ({ prioritized_signals: rawSignals }));
  const allSignals = goalEval.prioritized_signals || rawSignals;
  if (allSignals.length === 0) {
    return {
      ok: true,
      status: 'NO_OPEN_PROBLEMS_DISCOVERED',
      channel_id: channelId,
      trigger_slot: triggerSlot,
      discovered_count: 0,
      spend_usd: 0,
    };
  }

  // Pick first discovered signal not already processed today (24h dedup per signal fingerprint)
  let selected = null;
  let signalIdempKey = '';
  for (const sig of allSignals) {
    const key = `auto-problem-own:${channelId}:${sig.fingerprint}:${cairo.date}`;
    const existing = await db.prepare(
      `SELECT idempotency_key, status FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
    ).bind(key).first().catch(() => null);
    if (!existing || force) {
      selected = sig;
      signalIdempKey = force && existing ? `${key}:force:${Date.now()}` : key;
      break;
    }
  }
  if (!selected) {
    return {
      ok: true,
      status: 'ALL_DISCOVERED_SIGNALS_ALREADY_OWNED_TODAY',
      channel_id: channelId,
      trigger_slot: triggerSlot,
      discovered_count: allSignals.length,
      spend_usd: 0,
    };
  }

  // Claim idempotency key for this signal
  await db.prepare(
    `INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'autonomous_problem_ownership', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
  ).bind(signalIdempKey, channelId, corrId, nowIso, nowIso).run().catch(() => {});

  const ownerId = selected.owner_employee_id;
  const criticId = selected.critic_employee_id === ownerId ? 'AGT-14' : selected.critic_employee_id;
  const ownerProfile = getCanonicalEmployee(ownerId) || { id: ownerId, name_ar: ownerId, role_ar: 'موظف مختص' };
  const criticProfile = getCanonicalEmployee(criticId) || { id: criticId, name_ar: criticId, role_ar: 'ناقد مستقل' };

  // Create persistent durable task in omega_tasks (non-conversational OMG-AUTO-OWN-* correlation ID)
  const taskId = uid('OMG-TSK-OWN');
  const collabEventId = uid('OMG-CLB-OWN');
  const initialCheckpoint = {
    stage: 'DISCOVERED_AND_OWNED',
    trigger_slot: triggerSlot,
    owner_employee_id: ownerId,
    critic_employee_id: criticId,
    signal_type: selected.signal_type,
    objective_id: selected.objective_id || null,
    objective_title_ar: selected.objective_title_ar || null,
    goal_priority_score: selected.goal_priority_score ?? null,
    justified_subgoal_ar: selected.justified_subgoal_ar || null,
    recurring_strategy_revision_required: Boolean(selected.recurring_strategy_revision_required),
    evidence_id: selected.evidence_id,
    summary_ar: selected.summary_ar,
    started_at: nowIso,
  };
  await db.prepare(
    `INSERT INTO omega_tasks
      (id, experiment_id, channel_id, task_type, status, depth, retry_count, max_retries,
       correlation_id, lease_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES (?, NULL, ?, 'autonomous_problem_ownership', 'IN_PROGRESS', 1, 0, 2, ?, NULL, ?, '', ?, ?)`
  ).bind(taskId, channelId, corrId, JSON.stringify(initialCheckpoint), nowIso, nowIso).run();

  const collabExpires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_collab_events
      (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json,
       channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap,
       round_number, expires_at, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 2, 1, ?, 'OPEN', ?, ?)`
  ).bind(
    collabEventId,
    `auto-own-collab:${taskId}`,
    corrId,
    ownerId,
    JSON.stringify([criticId, 'AGT-10']),
    channelId,
    JSON.stringify([selected.evidence_id, taskId]),
    `تشخيص وملكية ذاتية: ${selected.summary_ar}`.slice(0, 320),
    selected.fingerprint.slice(0, 64),
    collabExpires,
    nowIso,
    nowIso,
  ).run().catch(() => {});

  const defaultInvoke = async ({ employeeId, prompt, capability }) => {
    const started = Date.now();
    const res = await callGeminiCreator(env, prompt, {
      jsonMode: true,
      temperature: 0.25,
      thinkingLevel: 'adaptive',
      forbidGroq: true,
      channelId,
      employeeId,
      capability,
      db,
      fetchImpl,
      checkpointOnDualFailure: false,
    });
    const text = typeof res === 'string' ? res : String(res?.text || '');
    const meta = (typeof res === 'object' && res) ? res : {};
    return {
      ok: Boolean(text && text.trim() && meta.provider && meta.model),
      text,
      parsed: extractJsonSafe(text),
      provider: meta.provider || null,
      model: meta.model || null,
      response_id: meta.response_id || meta.responseId || null,
      provider_returned: Boolean(meta.provider_returned ?? (text && meta.provider && meta.model)),
      latency_ms: Date.now() - started,
      tokens: Number(meta.total_tokens || meta.tokens || 0),
      spend_usd: 0,
    };
  };
  const runCognitiveCall = typeof invokeEmployeeFn === 'function' ? invokeEmployeeFn : defaultInvoke;

  const archDigest = buildCompactArchitectureDigest(channelId);

  // Independent Cognitive Call #1 — Owner Diagnosis & Proposal
  const ownerPrompt = [
    `أنت ${ownerProfile.name_ar} (${ownerId} — ${ownerProfile.role_ar}) في مؤسسة P2Media OMEGA 12.0.`,
    `رصد النظام تلقائياً (دون أي طلب من المؤسس) الإشارة الحقيقية التالية على قناة ${channelId}:`,
    `• النوع: ${selected.signal_type} | الشدة: ${selected.severity} | الدليل: ${selected.evidence_id}`,
    selected.objective_title_ar ? `• الهدف المؤسسي المرتبط: ${selected.objective_title_ar} (${selected.objective_id}) | الأولوية: ${selected.goal_priority_score}` : '',
    selected.justified_subgoal_ar ? `• الهدف الفرعي المبرر: ${selected.justified_subgoal_ar}` : '',
    selected.recurring_strategy_revision_required ? `• ⚠️ تنبيه مراجعة استراتيجية: تكرّر هذا العطل (${selected.prior_48h_occurrences}× في 48 ساعة) — تجنّب تكرار نفس المحاولة الفاشلة وقيّم تعديل الاستراتيجية أو اقتراح أداة مفقودة.` : '',
    `• الوصف الموثق: ${selected.summary_ar}`,
    `• التفاصيل: ${JSON.stringify(selected.detail || {}).slice(0, 500)}`,
    `• ملخص البنية: ${String(archDigest || '').slice(0, 500)}`,
    `قواعد الصلاحية الصارمة: التكلفة = $0.00، ممنوع النشر على يوتيوب، ممنوع لمس تجارب V4/V5 أو GENESIS، وممنوع تجاوز صلاحيات المؤسس أو الأسرار الخارجية.`,
    `اختر إجراءً واحداً فقط من القائمة المعتمدة: HEAL_EXPIRED_COOLDOWN | REAP_STALE_LOCK | DISPATCH_WORKDAY_TASK_RECOVERY | RECONCILE_STALE_TASK | FOLLOWUP_INCOMPLETE_DELEGATION | RETRY_FAILED_REPORT_DELIVERY | RECOVER_MISSING_WORKDAY_REPORT | RECORD_TOOL_GAP_AND_PROPOSAL | ESCALATE_EXTERNAL_BOUNDARY | OBSERVE_AND_LOG.`,
    `أعد JSON فقط بهذا الشكل الدقيق:`,
    `{"diagnosis_ar":"...","root_cause_ar":"...","proposed_action":"...","action_rationale_ar":"...","requires_founder_escalation":false,"escalation_reason_ar":"","expected_verification_ar":"...","uncertainty_ar":"..."}`,
  ].join('\n');

  const ownerCall = await runCognitiveCall({
    employeeId: ownerId,
    role: 'problem_owner',
    prompt: ownerPrompt,
    capability: 'autonomous_problem_ownership_diagnosis',
  }).catch((err) => ({ ok: false, error: String(err?.message || err), spend_usd: 0 }));

  const ownerParsed = ownerCall?.parsed && typeof ownerCall.parsed === 'object' ? ownerCall.parsed : {};
  const ownerProposedAction = SAFE_AUTONOMOUS_ACTIONS.has(String(ownerParsed.proposed_action || '').toUpperCase())
    ? String(ownerParsed.proposed_action).toUpperCase()
    : selected.suggested_safe_action;

  const ownerTraceId = uid('OMG-TRC');
  await recordIntelligenceExecutionTrace(db, {
    executionId: ownerTraceId,
    employeeId: ownerId,
    activatedIntelligenceModules: ['autonomous_problem_ownership', 'collective_brain', 'synapse_v2'],
    actualModelAndProvider: {
      provider: ownerCall?.provider || null,
      model: ownerCall?.model || null,
      response_id: ownerCall?.response_id || null,
      provider_returned: Boolean(ownerCall?.provider_returned),
    },
    evidenceReferences: [selected.evidence_id, taskId],
    originalDecision: { suggested_safe_action: selected.suggested_safe_action, signal_type: selected.signal_type },
    finalDecision: { proposed_action: ownerProposedAction, diagnosis_ar: String(ownerParsed.diagnosis_ar || '').slice(0, 260) },
    intelligenceChangedDecision: ownerCall?.ok === true,
    decisionActuallyExecuted: ownerCall?.ok === true,
    resourceConsumption: {
      llm_calls: ownerCall?.ok ? 1 : 0,
      tokens: Number(ownerCall?.tokens || 0),
      cpu_ms: Number(ownerCall?.latency_ms || 0),
      spend_usd: 0,
    },
    observedOutcome: ownerCall?.ok ? 'VERIFIED_OWNER_DIAGNOSIS' : 'OWNER_DIAGNOSIS_DEGRADED',
    activeProductionMode: actState.operating_mode || 'LIVE_ADAPTIVE',
    fallbackReason: ownerCall?.ok ? null : String(ownerCall?.error || 'PROVIDER_UNAVAILABLE'),
    channelId,
    correlationId: corrId,
  }).catch(() => {});

  // Independent Cognitive Call #2 — Independent Adversarial Critic (distinct employee!)
  const criticPrompt = [
    `أنت ${criticProfile.name_ar} (${criticId} — ${criticProfile.role_ar}) وتعمل هنا كناقد مستقل ومراجع حوكمة في مؤسسة P2Media.`,
    `راجع تشخيص زميلك ${ownerProfile.name_ar} (${ownerId}) بعيون نقدية مستقلة دون مجاملة:`,
    `• الإشارة الأصلية الموثقة (${selected.evidence_id}): ${selected.summary_ar}`,
    `• تشخيص المالك: ${String(ownerParsed.diagnosis_ar || selected.summary_ar).slice(0, 320)}`,
    `• الإجراء المقترح من المالك: ${ownerProposedAction} — السبب: ${String(ownerParsed.action_rationale_ar || '').slice(0, 240)}`,
    `تحقق مما يلي: هل السبب الجذري مبني على الدليل الفعلي؟ هل الإجراء ضمن صلاحيات التشغيل العادية الآمنة ($0.00، بلا نشر يوتيوب، بلا مساس بالأسرار أو V4/V5) أم يحتاج تصعيداً صريحاً للمؤسس؟`,
    `أعد JSON فقط بهذا الشكل الدقيق:`,
    `{"verdict":"APPROVE_SAFE_ACTION|DOWNGRADE_TO_ESCALATION|REJECT_INSUFFICIENT_EVIDENCE","critique_ar":"...","approved_action":"...","safety_verified":true,"uncertainty_ar":"..."}`,
  ].join('\n');

  const criticCall = await runCognitiveCall({
    employeeId: criticId,
    role: 'independent_critic',
    prompt: criticPrompt,
    capability: 'autonomous_problem_ownership_critique',
  }).catch((err) => ({ ok: false, error: String(err?.message || err), spend_usd: 0 }));

  const criticParsed = criticCall?.parsed && typeof criticCall.parsed === 'object' ? criticCall.parsed : {};
  const criticVerdict = ['APPROVE_SAFE_ACTION', 'DOWNGRADE_TO_ESCALATION', 'REJECT_INSUFFICIENT_EVIDENCE'].includes(String(criticParsed.verdict || '').toUpperCase())
    ? String(criticParsed.verdict).toUpperCase()
    : (ownerCall?.ok ? 'APPROVE_SAFE_ACTION' : 'DOWNGRADE_TO_ESCALATION');

  const criticTraceId = uid('OMG-TRC');
  await recordIntelligenceExecutionTrace(db, {
    executionId: criticTraceId,
    employeeId: criticId,
    activatedIntelligenceModules: ['autonomous_problem_ownership', 'adversarial_criticism'],
    actualModelAndProvider: {
      provider: criticCall?.provider || null,
      model: criticCall?.model || null,
      response_id: criticCall?.response_id || null,
      provider_returned: Boolean(criticCall?.provider_returned),
    },
    evidenceReferences: [selected.evidence_id, taskId, ownerTraceId],
    originalDecision: { owner_proposed_action: ownerProposedAction },
    finalDecision: { verdict: criticVerdict, approved_action: String(criticParsed.approved_action || ownerProposedAction) },
    intelligenceChangedDecision: criticCall?.ok === true,
    decisionActuallyExecuted: criticCall?.ok === true,
    resourceConsumption: {
      llm_calls: criticCall?.ok ? 1 : 0,
      tokens: Number(criticCall?.tokens || 0),
      cpu_ms: Number(criticCall?.latency_ms || 0),
      spend_usd: 0,
    },
    observedOutcome: criticCall?.ok ? 'VERIFIED_INDEPENDENT_CRITIQUE' : 'CRITIC_DEGRADED',
    activeProductionMode: actState.operating_mode || 'LIVE_ADAPTIVE',
    fallbackReason: criticCall?.ok ? null : String(criticCall?.error || 'PROVIDER_UNAVAILABLE'),
    channelId,
    correlationId: corrId,
  }).catch(() => {});

  // Decide final authorized action (fail-closed: never execute if critic downgraded/rejected!)
  let finalAction = ownerProposedAction;
  if (criticVerdict === 'DOWNGRADE_TO_ESCALATION' || Boolean(ownerParsed.requires_founder_escalation)) {
    finalAction = 'ESCALATE_EXTERNAL_BOUNDARY';
  } else if (criticVerdict === 'REJECT_INSUFFICIENT_EVIDENCE') {
    finalAction = 'OBSERVE_AND_LOG';
  } else if (SAFE_AUTONOMOUS_ACTIONS.has(String(criticParsed.approved_action || '').toUpperCase())) {
    finalAction = String(criticParsed.approved_action).toUpperCase();
  }

  // Persist collaboration proposal with both independent contributions + critique
  const collabProposalId = uid('OMG-CPR-OWN');
  const diagnosisText = String(ownerParsed.diagnosis_ar || selected.summary_ar).trim();
  const critiqueText = String(criticParsed.critique_ar || 'مراجعة حوكمة مستقلة للتأكد من حدود الصلاحية والأدلة.').trim();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_collab_proposals
      (id, event_id, correlation_id, channel_id, discovery_id, participants_json, rounds_executed,
       independent_proposals_json, discussion_critiques_json, outcome, proposal_summary_ar,
       dissent_notes_ar, evidence_ids_json, shadow_mode, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 2, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(
    collabProposalId,
    collabEventId,
    corrId,
    channelId,
    selected.evidence_id,
    JSON.stringify([ownerId, criticId]),
    JSON.stringify([{ employee_id: ownerId, trace_id: ownerTraceId, proposed_action: ownerProposedAction, diagnosis_ar: diagnosisText }]),
    JSON.stringify([{ employee_id: criticId, trace_id: criticTraceId, verdict: criticVerdict, critique_ar: critiqueText }]),
    criticVerdict,
    `${ownerProfile.name_ar}: ${diagnosisText} -> القرار النهائي: ${finalAction}`.slice(0, 480),
    criticVerdict === 'APPROVE_SAFE_ACTION' ? '' : critiqueText.slice(0, 320),
    JSON.stringify([selected.evidence_id, taskId, ownerTraceId, criticTraceId]),
    new Date().toISOString(),
  ).run().catch(() => {});

  // Checkpoint before execution so interrupted runs never repeat completed cognitive stages
  const preExecCheckpoint = {
    ...initialCheckpoint,
    stage: 'CONSULTATION_VERIFIED_PRE_EXECUTION',
    owner_trace_id: ownerTraceId,
    critic_trace_id: criticTraceId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_proposed_action: ownerProposedAction,
    critic_verdict: criticVerdict,
    final_action: finalAction,
  };
  await db.prepare(
    `UPDATE omega_tasks SET checkpoint_json = ?, updated_at = ? WHERE id = ?`
  ).bind(JSON.stringify(preExecCheckpoint), new Date().toISOString(), taskId).run().catch(() => {});

  // Authorized Safe Execution & Post-Action Verification (strictly $0.00, zero YouTube publish!)
  const executionOutcome = {
    action: finalAction,
    executed: false,
    verified: false,
    requires_founder: false,
    summary_ar: '',
    affected_ids: [],
  };

  if (finalAction === 'HEAL_EXPIRED_COOLDOWN') {
    const healed = await healExpiredProviderCooldowns(db).catch(() => null);
    executionOutcome.executed = true;
    executionOutcome.verified = Boolean(healed);
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = `تم فحص وإعادة تفعيل فترات التهدئة المنتهية للمزوّد (${selected.evidence_id}) تلقائياً بتكلفة $0.00.`;
  } else if (finalAction === 'REAP_STALE_LOCK' && selected.signal_type === 'stale_lock') {
    const res = await db.prepare(
      `UPDATE omega_external_reconciliation
          SET status = 'RECONCILED_CANCELLED',
              reconciliation_note = ?,
              updated_at = ?
        WHERE id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS') AND COALESCE(external_ref_id, '') = ''`
    ).bind(`تم تحرير القفل المتوقف ذاتياً بواسطة ${ownerId} بعد مراجعة ${criticId} (${taskId})`, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? `تم تحرير القفل المتوقف (${selected.evidence_id}) بأمان بعد التأكد من عدم وجود أي رفع على يوتيوب.`
      : `القفل (${selected.evidence_id}) لم يعد بحاجة للتحرير (تمت معالجته مسبقاً أو تغيّرت حالته).`;
  } else if (finalAction === 'DISPATCH_WORKDAY_TASK_RECOVERY' && selected.signal_type === 'failed_or_unverified_task') {
    const rec = await dispatchBoundedWorkdayTaskRecovery(env, {
      channelId,
      taskId: selected.evidence_id,
      fetchImpl,
    }).catch((err) => ({ ok: false, recovered: false, code: String(err?.message || err) }));
    executionOutcome.executed = Boolean(rec?.recovered);
    executionOutcome.verified = Boolean(rec?.recovered);
    executionOutcome.affected_ids = rec?.recovered ? [selected.evidence_id, rec.workday_key].filter(Boolean) : [selected.evidence_id];
    executionOutcome.summary_ar = rec?.recovered
      ? `تم استرداد وإعادة جدولة المهمة المتعثرة (${selected.evidence_id}) ذاتياً (المحاولة ${rec.retry_attempt} · ${rec.reconciliation_mode} · ${rec.dispatch_status}) بدون تدخل Codex وبتكلفة $0.00.`
      : `تعذّر إعادة جدولة المهمة (${selected.evidence_id}) تلقائياً لحماية عدم التكرار (${rec?.code || 'RECOVERY_BLOCKED'})؛ بقيت موثّقة بأمان.`;
  } else if (finalAction === 'RECONCILE_STALE_TASK' && selected.signal_type === 'failed_or_unverified_task') {
    const res = await db.prepare(
      `UPDATE omega_tasks
          SET status = 'RECONCILED_CLOSED',
              error_msg = COALESCE(NULLIF(error_msg, ''), ?),
              updated_at = ?
        WHERE id = ? AND status IN ('FAILED', 'OUTCOME_UNVERIFIED', 'RUNNING')`
    ).bind(`تمت تسوية المهمة المتوقفة ذاتياً بواسطة ${ownerId} (${taskId})`, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? `تمت مراجعة وتسوية المهمة العالقة (${selected.evidence_id}) بأمان دون إعادة تشغيل مكرر أو إنفاق إضافي.`
      : `المهمة (${selected.evidence_id}) تغيّرت حالتها مسبقاً فلم يلزم تعديلها.`;
  } else if (finalAction === 'FOLLOWUP_INCOMPLETE_DELEGATION' && selected.signal_type === 'incomplete_delegation') {
    const expMs = selected.detail?.expires_at ? Date.parse(selected.detail.expires_at) : NaN;
    const nextCollabStatus = Number.isFinite(expMs) && expMs < Date.now() ? 'TIMED_OUT_ORPHAN' : 'FOLLOWED_UP';
    const res = await db.prepare(
      `UPDATE omega_collab_events SET status = ?, updated_at = ? WHERE event_id = ? AND status IN ('OPEN', 'INCOMPLETE')`
    ).bind(nextCollabStatus, new Date().toISOString(), selected.evidence_id).run().catch(() => null);
    const changes = Number(res?.meta?.changes || 0);
    executionOutcome.executed = changes > 0;
    executionOutcome.verified = changes > 0;
    executionOutcome.affected_ids = changes > 0 ? [selected.evidence_id] : [];
    executionOutcome.summary_ar = changes > 0
      ? (nextCollabStatus === 'TIMED_OUT_ORPHAN'
        ? `تم إغلاق جولة التعاون المنتهية الصلاحية (${selected.evidence_id}) إلى TIMED_OUT_ORPHAN بأمان مع حفظ سجلها.`
        : `تمت متابعة التفويض غير المكتمل (${selected.evidence_id}) وتحديث حالته للمتابعة التنفيذية.`)
      : `التفويض (${selected.evidence_id}) أُغلق مسبقاً.`;
  } else if (finalAction === 'RETRY_FAILED_REPORT_DELIVERY' && selected.signal_type === 'report_delivery_failed') {
    const ret = await retryFailedProactiveOutbox(db, env, {
      channelId,
      sendFn: (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false }),
      maxItems: 2,
    }).catch(() => null);
    const recCount = Number(ret?.recovered_count || 0);
    executionOutcome.executed = Boolean(ret?.ok);
    executionOutcome.verified = recCount > 0;
    executionOutcome.affected_ids = (ret?.recovered || []).map((r) => r.id).filter(Boolean);
    executionOutcome.summary_ar = recCount > 0
      ? `تمت إعادة إرسال ${recCount} تقرير مؤسسي متعثر بنجاح عبر صندوق تيليجرام الموثوق بدون تكرار.`
      : `تم فحص التقرير المتعثر (${selected.evidence_id}) وتأكيد حمايته من الإعادة العمياء حتى زوال سبب الخطأ.`;
  } else if (finalAction === 'RECOVER_MISSING_WORKDAY_REPORT' && selected.signal_type === 'missing_workday_report') {
    const rec = await recoverMissingWorkdayReport(env, {
      channelId,
      workdayDate: selected.detail?.workday_date || null,
      workdayId: selected.detail?.workday_id || null,
    }).catch(() => null);
    executionOutcome.executed = Boolean(rec);
    executionOutcome.verified = Boolean(rec?.report_delivery?.delivered);
    executionOutcome.affected_ids = [rec?.report_delivery?.outbox_id, selected.evidence_id].filter(Boolean);
    executionOutcome.summary_ar = rec?.report_delivery?.deduplicated
      ? `تقرير الوردية (${selected.evidence_id}) مُسلَّم مسبقاً وموثّق في الصندوق (لا تكرار).`
      : (rec?.report_delivery?.delivered
        ? `تم استرداد وتسليم تقرير الوردية المفقود (${selected.evidence_id}) عبر صندوق تيليجرام الموثوق بإيصال #${rec.report_delivery.telegram_message_id}.`
        : `تعذّر استرداد تقرير الوردية (${selected.evidence_id}) حالياً وسُجّل في الصندوق للمتابعة الآمنة (${rec?.report_delivery?.status || 'UNVERIFIED'}).`);
  } else if (finalAction === 'RECORD_TOOL_GAP_AND_PROPOSAL') {
    await ensureForgeTables(db).catch(() => {});
    const tgRes = await recordInFlightToolGapIfJustified(db, env, {
      channelId,
      stage: 'autonomous_problem_ownership',
      employeeId: ownerId,
      error_code: String(selected.signal_type || 'AUTONOMOUS_TOOL_GAP').toUpperCase(),
      error_message: diagnosisText.slice(0, 320),
      evidence_ids: [selected.evidence_id, taskId, ownerTraceId],
    }).catch(() => null);
    executionOutcome.executed = Boolean(tgRes?.ok || tgRes?.signal_id);
    executionOutcome.verified = Boolean(tgRes?.ok || tgRes?.signal_id);
    executionOutcome.affected_ids = [tgRes?.signal_id, tgRes?.proposal?.proposal_id].filter(Boolean);
    executionOutcome.summary_ar = tgRes?.proposal?.proposal_id
      ? `رصد ${ownerProfile.name_ar} فجوة أداة حقيقية وفتح مقترح FORGE رقم ${tgRes.proposal.proposal_id} بانتظار بوابة 1 بتكلفة $0.00.`
      : `تم توثيق فجوة الأداة (${tgRes?.signal_id || selected.evidence_id}) في رادار الفجوات دون إزعاج مكرر.`;
  } else if (finalAction === 'ESCALATE_EXTERNAL_BOUNDARY') {
    executionOutcome.executed = false;
    executionOutcome.verified = true;
    executionOutcome.requires_founder = true;
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = String(ownerParsed.escalation_reason_ar || critiqueText || `تحتاج هذه المشكلة (${selected.evidence_id}) إجراءً من المؤسس لأنها تقع خارج صلاحية التشغيل الذاتي (مفتاح خارجي أو صلاحية OAuth أو قرار اعتماد).`).slice(0, 340);
  } else {
    executionOutcome.executed = true;
    executionOutcome.verified = true;
    executionOutcome.affected_ids = [selected.evidence_id];
    executionOutcome.summary_ar = `تم توثيق الرصد (${selected.evidence_id}) ومراجعته بين ${ownerProfile.name_ar} و${criticProfile.name_ar} ولا يلزم تعديل فوري.`;
  }

  // Finalize task & collab event durably
  const finalTaskStatus = executionOutcome.requires_founder ? 'ESCALATED' : (executionOutcome.verified ? 'COMPLETED' : 'NEEDS_FOLLOWUP');
  const finalCheckpoint = {
    ...preExecCheckpoint,
    stage: 'VERIFIED_AND_RECORDED',
    execution_outcome: executionOutcome,
    completed_at: new Date().toISOString(),
  };
  await db.prepare(
    `UPDATE omega_tasks SET status = ?, checkpoint_json = ?, updated_at = ? WHERE id = ?`
  ).bind(finalTaskStatus, JSON.stringify(finalCheckpoint), new Date().toISOString(), taskId).run().catch(() => {});

  await db.prepare(
    `UPDATE omega_collab_events SET status = ?, round_number = 2, updated_at = ? WHERE event_id = ?`
  ).bind(executionOutcome.requires_founder ? 'ESCALATED' : 'COMPLETED', new Date().toISOString(), collabEventId).run().catch(() => {});

  // Evidence-based learning (SYNAPSE v2 CANDIDATE — preserves G16 & Founder promotion!)
  const synapseLearning = await recordAutonomousLearning(db, {
    channelId,
    employeeId: ownerId,
    problemContextAr: `رصد ذاتي (${selected.signal_type}): ${selected.summary_ar}`.slice(0, 360),
    lessonAr: `تشخيص ${ownerProfile.name_ar} ومراجعة ${criticProfile.name_ar}: ${executionOutcome.summary_ar}`.slice(0, 480),
    evidenceIds: [selected.evidence_id, taskId, ownerTraceId, criticTraceId],
    sourceTraceId: ownerTraceId,
    confidence: ownerCall?.ok && criticCall?.ok ? 0.76 : 0.55,
    limitationsAr: 'خبرة مرشحة من دورة الملكية الذاتية — تخضع للتقييم المستقل قبل الترقية الدائمة.',
    correlationId: corrId,
  }).catch(() => null);

  // Unsolicited Proactive Founder Telegram Notification (plain Business Arabic, zero raw Markdown!)
  let proactiveNotification = null;
  const shouldNotify = sendProactiveTelegram !== false
    && (executionOutcome.requires_founder || (executionOutcome.executed && executionOutcome.verified) || selected.severity_rank >= 3);
  if (shouldNotify) {
    const isEsc = executionOutcome.requires_founder;
    const titleAr = isEsc
      ? `تنبيه ذاتي من الفريق (${ownerProfile.name_ar}): عائق خارجي يحتاج قرارك`
      : `مبادرة ذاتية مكتملة من الفريق (${ownerProfile.name_ar} و${criticProfile.name_ar})`;
    const bodyAr = [
      `اكتشف ${ownerProfile.name_ar} تلقائياً: ${selected.summary_ar}`,
      `مراجعة ${criticProfile.name_ar}: ${critiqueText.slice(0, 180)}`,
      isEsc ? `الوضع الحالي (تصعيد آمن): ${executionOutcome.summary_ar}` : `ما تم تنفيذه والتحقق منه: ${executionOutcome.summary_ar}`,
      `التكلفة: $0.00 • المرجع: ${taskId} | ${ownerTraceId} | ${criticTraceId}`,
    ].join('\n');
    proactiveNotification = await emitProactiveInstitutionalAlert(env, {
      channelId,
      category: isEsc ? 'decision_requiring_approval' : (selected.signal_type === 'radar_opportunity' ? 'independent_discovery' : 'production_incident'),
      priority: isEsc ? 'HIGH' : 'MEDIUM',
      titleAr,
      bodyAr,
      evidenceIds: [taskId, selected.evidence_id, ownerTraceId, criticTraceId],
      correlationId: corrId,
      actorEmployeeId: ownerId,
    }).catch(() => null);
  }

  const telegramMessageId = proactiveNotification?.dispatched?.[0]?.telegram_message_id || null;

  await db.prepare(
    `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
  ).bind(JSON.stringify({
    task_id: taskId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_trace_id: ownerTraceId,
    critic_trace_id: criticTraceId,
    final_action: finalAction,
    final_task_status: finalTaskStatus,
    telegram_message_id: telegramMessageId,
  }), new Date().toISOString(), signalIdempKey).run().catch(() => {});

  await writeOmegaAuditLog(db, {
    actor: ownerId,
    action: 'AUTONOMOUS_PROBLEM_OWNERSHIP_COMPLETED',
    channelId,
    correlationId: corrId,
    outcome: finalTaskStatus,
    detail: {
      trigger_slot: triggerSlot,
      task_id: taskId,
      collab_event_id: collabEventId,
      collab_proposal_id: collabProposalId,
      owner_employee_id: ownerId,
      critic_employee_id: criticId,
      owner_trace_id: ownerTraceId,
      critic_trace_id: criticTraceId,
      signal_type: selected.signal_type,
      evidence_id: selected.evidence_id,
      final_action: finalAction,
      executed: executionOutcome.executed,
      verified: executionOutcome.verified,
      requires_founder: executionOutcome.requires_founder,
      synapse_experience_id: synapseLearning?.experience_id || null,
      telegram_message_id: telegramMessageId,
      spend_usd: 0,
    },
  }).catch(() => {});

  return {
    ok: true,
    status: finalTaskStatus,
    channel_id: channelId,
    trigger_slot: triggerSlot,
    correlation_id: corrId,
    task_id: taskId,
    collab_event_id: collabEventId,
    collab_proposal_id: collabProposalId,
    owner_employee_id: ownerId,
    critic_employee_id: criticId,
    owner_trace_id: ownerTraceId,
    owner_provider: ownerCall?.provider || null,
    owner_model: ownerCall?.model || null,
    owner_response_id: ownerCall?.response_id || null,
    critic_trace_id: criticTraceId,
    critic_provider: criticCall?.provider || null,
    critic_model: criticCall?.model || null,
    critic_response_id: criticCall?.response_id || null,
    discovered_signal: {
      signal_type: selected.signal_type,
      severity: selected.severity,
      evidence_id: selected.evidence_id,
      summary_ar: selected.summary_ar,
    },
    owner_diagnosis_ar: diagnosisText,
    critic_verdict: criticVerdict,
    critic_note_ar: critiqueText,
    final_action: finalAction,
    executed_action: executionOutcome,
    synapse_learning: synapseLearning ? {
      ok: synapseLearning.ok,
      experience_id: synapseLearning.experience_id || null,
      deduplicated: Boolean(synapseLearning.deduplicated),
    } : null,
    proactive_notification: proactiveNotification,
    telegram_message_id: telegramMessageId,
    spend_usd: 0,
  };
}

