/**
 * P2Media Clean Architecture — Institutional Health, Lock Reaper & Alerts Repository (Infrastructure)
 * ===================================================================================================
 */

import { cairoNow, extractJsonSafe, uid } from "../../_creator-core.js";
import { hydrateEnvConfig } from "../../_omega-env-config.js";
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { evaluateProviderAndLockHealth } from "../../../forge/data_tools/provider_quota_guard.mjs";
import { dispatchProactiveExecutiveDigest, retryFailedProactiveOutbox } from "../../_omega-telegram-executive.js";
import { sendPrivateFounderAcceptanceReport } from "../../_omega-telegram-acceptance-report.js";
import { healExpiredProviderCooldowns } from "../../_omega-dual-intelligence.js";

export async function runLiveProviderQuotaGuardSweep(db, channelId = 'tamanina_space') {
  if (!db) return { guard_module_invoked: false, status: 'DB_UNAVAILABLE' };
  const [activeLocksRes, providerRowsRes, fluxBudgetRow, ctrlSnap] = await Promise.all([
    db.prepare(
      `SELECT id AS idempotency_key, external_target AS scope, status, created_at, updated_at
         FROM omega_external_reconciliation
        WHERE channel_id = ? AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS', 'IN_PROGRESS')
          AND COALESCE(external_ref_id, '') = ''
        ORDER BY updated_at ASC LIMIT 25`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT provider AS provider_id, status, last_error_code AS reason FROM omega_provider_health`).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT COALESCE(SUM(neurons_used), 0) AS used FROM creator_budget_daily WHERE day_utc = ?`)
      .bind(new Date().toISOString().slice(0, 10)).first().catch(() => ({ used: 0 })),
    getOmegaControlState(db).catch(() => null),
  ]);
  const normalizedLocks = (activeLocksRes?.results || []).map((r) => ({
    ...r,
    status: ['PENDING', 'PENDING_OUTCOME', 'INPROGRESS'].includes(String(r.status || '').toUpperCase()) ? 'IN_PROGRESS' : r.status,
  }));
  const guardVerdict = evaluateProviderAndLockHealth(
    {
      locks: normalizedLocks,
      flux_used_neurons: Number(fluxBudgetRow?.used || 0),
      providers: providerRowsRes?.results || [],
    },
    { killSwitchActive: Number(ctrlSnap?.kill_switch_active || 0) === 1 },
  );

  let reapedByGuard = 0;
  if (guardVerdict?.ok && Number(guardVerdict?.stale_locks?.abandoned_count || 0) > 0) {
    const nowGuardIso = new Date().toISOString();
    for (const ab of (guardVerdict.stale_locks.abandoned_locks || [])) {
      const reapRes = await db.prepare(
        `UPDATE omega_external_reconciliation
            SET status = 'RECONCILED_CANCELLED',
                reconciliation_note = ?,
                updated_at = ?
          WHERE id = ? AND channel_id = ?
            AND status IN ('PENDING', 'PENDING_OUTCOME', 'INPROGRESS', 'IN_PROGRESS')
            AND COALESCE(external_ref_id, '') = ''`
      ).bind(`provider_quota_guard auto-reaped stale lock (${ab.age_minutes}m > 45m)`, nowGuardIso, ab.idempotency_key, channelId).run().catch(() => null);
      reapedByGuard += Number(reapRes?.meta?.changes || 0);
    }
  }
  const degradedBeforeCnt = (providerRowsRes?.results || []).filter((p) => String(p.status || '').toUpperCase() !== 'HEALTHY').length;
  await healExpiredProviderCooldowns(db).catch(() => null);
  const degradedAfterRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM omega_provider_health WHERE status != 'HEALTHY'`).first().catch(() => ({ cnt: degradedBeforeCnt }));
  const degradedAfterCnt = Number(degradedAfterRow?.cnt || 0);

  return {
    guard_module_invoked: true,
    module_path: 'forge/data_tools/provider_quota_guard.mjs',
    status: guardVerdict?.status || 'ALL_CLEAR',
    locks_scanned: Number(guardVerdict?.stale_locks?.scanned_count || 0),
    locks_flagged_stale: Number(guardVerdict?.stale_locks?.abandoned_count || 0),
    locks_reaped: reapedByGuard,
    flux_used_neurons: Number(guardVerdict?.flux_budget?.used_neurons || 0),
    flux_status: guardVerdict?.flux_budget?.status || 'HEALTHY',
    provider_route_ok: Boolean(guardVerdict?.provider_routing?.ok),
    degraded_providers_before: degradedBeforeCnt,
    degraded_providers_after: degradedAfterCnt,
    _guard_verdict: guardVerdict,
  };
}

/**
 * Phase 4 — Distinguishes FRESH, STALE, CRITICAL_STALE, and UNAVAILABLE timestamps
 * without ever conflating missing/delayed telemetry with numeric zero.
 */

export async function reapStaleIdempotencyLocks(db, { thresholdMinutes = 25, nowMs = Date.now(), studioReleaseThresholdMinutes = null } = {}) {
  if (!db) return { ok: false, reaped_count: 0, reaped_keys: [], reaped_delegations: 0, reaped_sandbase_reservations: 0, reaped_emergency_reservations: 0 };
  const safeMin = Math.max(5, Number(thresholdMinutes || 25));
  const limitMs = safeMin * 60 * 1000;
  const studioRelMs = (Number.isFinite(Number(studioReleaseThresholdMinutes)) && Number(studioReleaseThresholdMinutes) >= 3)
    ? Number(studioReleaseThresholdMinutes) * 60 * 1000
    : null;
  const rows = (await db.prepare(
    `SELECT idempotency_key, scope, channel_id, updated_at, created_at
       FROM omega_idempotency_keys
      WHERE status = 'IN_PROGRESS'
      ORDER BY updated_at ASC LIMIT 50`
  ).all().catch(() => ({ results: [] }))).results || [];
  const isLongRender = async (key) => {
    const ep = await db.prepare('SELECT format FROM creator_episodes WHERE id = ?')
      .bind(String(key).split(':').at(-1)).first().catch(() => null);
    return ep?.format === 'long';
  };
  const reapedKeys = [];
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - limitMs).toISOString();
  for (const r of rows) {
    const rawTs = String(r.updated_at || r.created_at || '').trim();
    const parsed = Date.parse(rawTs.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(rawTs) ? rawTs : `${rawTs.replace(' ', 'T')}Z`);
    if (!Number.isFinite(parsed)) continue;
    // GitHub render jobs have a 45-minute limit for a Short and 90 for a long episode. An armed upload
    // is never reaped; a pre-upload bridge claim gets the whole job window.
    // Conversely, Cloudflare Worker studio_workday_release claims have a hard 104s limit + 30s heartbeats,
    // so when the heartbeat reaper passes studioReleaseThresholdMinutes (e.g. 8m), orphaned Worker locks clear immediately.
    const ttl = r.scope === 'studio_atomic_claim'
      ? Math.max(limitMs, (await isLongRender(r.idempotency_key) ? 90 : 45) * 60000)
      : (r.scope === 'studio_workday_release' && studioRelMs !== null ? studioRelMs : limitMs);
    if ((nowMs - parsed) > ttl) {
      const reaped = await db.prepare(
        `UPDATE omega_idempotency_keys
            SET status = 'ABANDONED_STALE_LOCK', updated_at = ?
          WHERE idempotency_key = ? AND status = 'IN_PROGRESS' AND updated_at IS ?`
      ).bind(nowIso, String(r.idempotency_key),r.updated_at ?? null).run().catch(() => null);
      if (reaped?.meta?.changes===1) reapedKeys.push(String(r.idempotency_key));
    }
  }
  // Anti-stall guard: reap orphaned OMG-TSK-DEL-* delegations stuck IN_PROGRESS > 25m
  let reapedDelegations = 0;
  const delRows = (await db.prepare(
    `SELECT id, updated_at, created_at FROM omega_tasks
      WHERE id LIKE 'OMG-TSK-DEL-%' AND status = 'IN_PROGRESS' LIMIT 30`
  ).all().catch(() => ({ results: [] }))).results || [];
  for (const d of delRows) {
    const rawTs = String(d.updated_at || d.created_at || '').trim();
    const parsed = Date.parse(rawTs.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(rawTs) ? rawTs : `${rawTs.replace(' ', 'T')}+02:00`);
    if (Number.isFinite(parsed) && (nowMs - parsed) > limitMs) {
      const upd = await db.prepare(
        `UPDATE omega_tasks SET status = 'OUTCOME_UNVERIFIED', error_msg = 'DELEGATION_RUNNER_STALE_REAPED', checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',
              json_object('stage','delegation','error','DELEGATION_RUNNER_STALE_REAPED','classification','DELEGATION_RUNNER_STALE_REAPED','http_status',NULL,'trace_id',NULL)), updated_at = ?
          WHERE id = ? AND status = 'IN_PROGRESS'`
      ).bind(nowIso, String(d.id)).run().catch(() => null);
      if (upd?.meta?.changes === 1) reapedDelegations += 1;
    }
  }
  // Anti-stall guard: conservatively reconcile stale >25m RESERVED SandBase reservations (preserving daily quota accounting!)
  const sbReap = await db.prepare(
    `UPDATE omega_resource_reservations
        SET status = 'RECONCILED', units_actual = COALESCE(units_actual, units_reserved), updated_at = ?
      WHERE status = 'RESERVED'
        AND call_category LIKE '%sandbase%'
        AND created_at < ?`
  ).bind(nowIso, cutoffIso).run().catch(() => null);
  const reapedSandbaseReservations = Number(sbReap?.meta?.changes || 0);
  // Anti-stall guard: conservatively reconcile stale >5m RESERVED emergency spend rows so dead Workers never leak budget locks
  let reapedEmergencyReservations = 0;
  try {
    const { reapStaleEmergencyReservations } = await import("../../_omega-paid-emergency.js");
    const emgReap = await reapStaleEmergencyReservations(db, { thresholdMinutes: 5, nowMs }).catch(() => null);
    reapedEmergencyReservations = Number(emgReap?.reaped_count || 0);
  } catch {}
  return {
    ok: true,
    threshold_minutes: safeMin,
    reaped_count: reapedKeys.length,
    reaped_keys: reapedKeys,
    reaped_delegations: reapedDelegations,
    reaped_sandbase_reservations: reapedSandbaseReservations,
    reaped_emergency_reservations: reapedEmergencyReservations,
    cost_usd: 0,
  };
}

// ---------------------------------------------------------------------------
// Section 01 — Channel-Isolated Trend Radar & Competitive Lab Sensor Ingestion
// ---------------------------------------------------------------------------

export async function emitProactiveInstitutionalAlert(rawEnv, {
  channelId = 'tamanina_space',
  category = 'production_incident',
  priority = 'HIGH',
  titleAr = '',
  bodyAr = '',
  evidenceIds = [],
  correlationId = '',
  actorEmployeeId = 'AGT-10',
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db || !titleAr || !bodyAr || !Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, skipped: true, reason: 'EVIDENCE_REQUIRED' };
  }
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (ctrl && Number(ctrl.kill_switch_active) === 1) {
    return { ok: false, skipped: true, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const omegaLiveEnabled = Boolean(ctrl && Number(ctrl.omega_enabled) === 1 && Number(ctrl.kill_switch_active) === 0);
  const dispatchEnv = omegaLiveEnabled
    ? {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: String(env.P2MEDIA_FF_OMEGA_ENABLED || '').toLowerCase() === 'false' ? 'false' : 'true',
        P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: String(env.P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE || '').toLowerCase() === 'false' ? 'false' : 'true',
      }
    : env;

  const cleanText = (s) => String(s || '').replace(/[`*]/g, '').trim();
  const cleanTitle = cleanText(titleAr).slice(0, 140);
  const cleanBody = cleanText(bodyAr).slice(0, 900);

  return dispatchProactiveExecutiveDigest(db, dispatchEnv, {
    channelId,
    correlationId: correlationId || createCorrelationId('OMG-PROACT'),
    items: [
      {
        category,
        priority,
        title_ar: cleanTitle,
        body_ar: cleanBody,
        evidence_ids: evidenceIds,
        actor_employee_id: String(actorEmployeeId || 'AGT-10'),
      },
    ],
    sendFn: (text) => sendPrivateFounderAcceptanceReport(dispatchEnv, text),
  }).catch(() => ({ ok: false, skipped: true, reason: 'OUTBOX_DISPATCH_ERROR' }));
}


export async function measureInstitutionalResourceUsage(db, {
  channelId = null,
  lookbackDays = 7,
} = {}) {
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const days = Math.max(1, Math.min(30, Number(lookbackDays || 7)));
  const windowSql = `-${days} days`;
  const whereCh = channelId ? ' AND channel_id = ?' : '';
  const bindCh = channelId ? [windowSql, channelId] : [windowSql];

  const [totalsRow, byProviderRes, reservationsRes] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS traces,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.llm_calls'), 1)), 0) AS llm_calls,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.input_tokens'), json_extract(resource_consumption_json, '$.prompt_tokens'), 0)), 0) AS input_tokens,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.output_tokens'), json_extract(resource_consumption_json, '$.completion_tokens'), 0)), 0) AS output_tokens,
              ROUND(AVG(NULLIF(json_extract(resource_consumption_json, '$.latency_ms'), 0)), 1) AS avg_latency_ms,
              MAX(json_extract(resource_consumption_json, '$.latency_ms')) AS max_latency_ms,
              ROUND(COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0)), 0), 4) AS cost_usd
         FROM omega_execution_traces
        WHERE created_at >= datetime('now', ?)${whereCh}`
    ).bind(...bindCh).first().catch(() => null),
    db.prepare(
      `SELECT COALESCE(json_extract(actual_model_and_provider_json, '$.provider'), 'unknown') AS provider,
              COALESCE(json_extract(actual_model_and_provider_json, '$.capability'), 'unspecified') AS capability,
              COUNT(*) AS traces,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.llm_calls'), 1)), 0) AS llm_calls,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.input_tokens'), json_extract(resource_consumption_json, '$.prompt_tokens'), 0)), 0) AS input_tokens,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.output_tokens'), json_extract(resource_consumption_json, '$.completion_tokens'), 0)), 0) AS output_tokens,
              ROUND(AVG(NULLIF(json_extract(resource_consumption_json, '$.latency_ms'), 0)), 1) AS avg_latency_ms
         FROM omega_execution_traces
        WHERE created_at >= datetime('now', ?)${whereCh}
        GROUP BY provider, capability
        ORDER BY llm_calls DESC LIMIT 12`
    ).bind(...bindCh).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT call_category, status, COUNT(*) AS rows_count,
              COALESCE(SUM(units_reserved), 0) AS units_reserved,
              COALESCE(SUM(units_actual), 0) AS units_actual
         FROM omega_resource_reservations
        WHERE created_at >= datetime('now', ?)${whereCh}
        GROUP BY call_category, status
        ORDER BY rows_count DESC LIMIT 12`
    ).bind(...bindCh).all().catch(() => ({ results: [] })),
  ]);

  return {
    ok: true,
    lookback_days: days,
    channel_id: channelId || 'ALL',
    measured_traces: Number(totalsRow?.traces || 0),
    measured_llm_calls: Number(totalsRow?.llm_calls || 0),
    measured_input_tokens: Number(totalsRow?.input_tokens || 0),
    measured_output_tokens: Number(totalsRow?.output_tokens || 0),
    avg_latency_ms: totalsRow?.avg_latency_ms ?? null,
    max_latency_ms: totalsRow?.max_latency_ms ?? null,
    total_cost_usd: Number(totalsRow?.cost_usd || 0),
    by_provider_capability: byProviderRes?.results || [],
    reservations_breakdown: reservationsRes?.results || [],
  };
}

/**
 * P0 Executive Autonomy — Autonomous Problem Ownership & Proactive Initiative Cycle ($0.00).
 * Implements the natural operational loop across all 16 employees without waiting for Founder prompts:
 *   Discovery -> Diagnosis -> Ownership -> Independent Specialist Consultation & Critique
 *   -> Persistent Task & Authorized Safe Execution -> Verification -> SYNAPSE Learning
 *   -> Unsolicited Proactive Founder Telegram Notification.
 *
 * Strictly enforces:
 *   - $0.00 spend (approved Gemini 3.8/3.7/3.6 -> DeepSeek V4.1 Flash Free cascade only)
 *   - Zero hardcoded specific problems (discovers dynamically from live D1 telemetry)
 *   - Zero simulation (two separate independent employee cognitive calls & receipts)
 *   - Zero bypass of Founder spending/security/YouTube-publish/V4-V5 boundaries
 */

export async function hasActiveMorningWorkflowRun(ghToken, fetchImpl = fetch, { excludeSelf = false } = {}) {
  if (!ghToken) return null; // Unknown -> fail closed against duplicate dispatch
  try {
    const resp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/runs?per_page=12',
      {
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'P2Media-Autonomous-Recovery/1.0',
        },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!resp?.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!Array.isArray(data?.workflow_runs)) return null;
    // Decouple Telegram interactive runs (`Telegram Executive (...)` / `private-reason:*`) so live chat NEVER blocks Workday recovery!
    const activeWorkdayRuns = data.workflow_runs.filter((r) => {
      if (!['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)) return false;
      const title = String(r.display_title || r.name || '');
      if (/^Telegram Executive\b|private-reason:/i.test(title)) return false;
      return true;
    });
    return activeWorkdayRuns.length > (excludeSelf ? 1 : 0);
  } catch {
    return null;
  }
}

/**
 * Phases 2, 4, 5 & FD-04 / FD-05 / FD-06 — Zero-Founder-Intervention Daily Lifecycle Recovery:
 * Runs automatically on scheduled slots to ensure:
 *   1. Fresh telemetry, CTR CSVs, Shorts intel, Salma findings & YouTube publication readbacks.
 *   2. Recovery of any unstarted or interrupted same-day `LIVE_ADAPTIVE` workday (if no active GitHub run).
 *   3. Post-workday autonomous Studio release (`releaseEpisodesFromCompletedWorkday`) if workday finished.
 *   4. Closed-loop QA remediation (`remediateBlockedEpisodes`, max 1 cap) for `qa_blocked_needs_fix` episodes.
 *   5. Deferred reasoning checkpoint resumption & non-blocking proactive escalation of >48h critical issues.
 *   6. Unattended Arena confirmatory recovery check (`maybeDispatchUnattendedArenaRecovery`).
 */
export async function recoverFailedDailyAuditDelivery(rawEnv, { channelId = 'tamanina_space' } = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, recovered: 0, status: 'DB_UNAVAILABLE' };
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  const ch = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (ctrl?.kill_switch_active || Number(ch?.auto_pilot_enabled) !== 1) {
    return { ok: false, recovered: 0, status: 'CHANNEL_PAUSED_OR_KILLED' };
  }
  const failedRun = await db.prepare(
    `SELECT id, channel_id, correlation_id, overall_status, score_awarded, score_possible, evaluation_coverage_pct, created_at
       FROM omega_audit_runs
      WHERE channel_id = ? AND report_delivery_status = 'DELIVERY_FAILED'
        AND datetime(created_at) >= datetime('now', '-48 hours')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  if (!failedRun?.id) return { ok: true, recovered: 0, status: 'NO_FAILED_AUDIT_DELIVERIES' };

  const claim = await db.prepare(
    `UPDATE omega_audit_runs
        SET report_delivery_status = 'DELIVERY_RETRYING'
      WHERE id = ? AND channel_id = ? AND report_delivery_status = 'DELIVERY_FAILED'`
  ).bind(failedRun.id, channelId).run().catch(() => null);
  if (claim?.meta?.changes !== 1) return { ok: true, recovered: 0, status: 'ALREADY_CLAIMED_OR_DELIVERED' };

  const cleanText = [
    `[استرداد تسليم التدقيق اليومي — بدون تكرار]`,
    `المعرف: ${failedRun.id} | القناة: ${failedRun.channel_id}`,
    `الحالة العامة: ${failedRun.overall_status}`,
    `النتيجة: ${failedRun.score_awarded ?? 0}/${failedRun.score_possible ?? 0} | التغطية: ${failedRun.evaluation_coverage_pct ?? 0}%`,
    `وقت الفحص الأصلي: ${failedRun.created_at}`,
  ].join('\n');
  const sent = await sendPrivateFounderAcceptanceReport(env, cleanText).catch(() => ({ ok: false }));
  if (sent?.ok === true) {
    await db.prepare(
      `UPDATE omega_audit_runs SET report_delivery_status = 'SENT_VERIFIED' WHERE id = ? AND report_delivery_status = 'DELIVERY_RETRYING'`
    ).bind(failedRun.id).run().catch(() => {});
    const dateMatch = String(failedRun.created_at || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateMatch)) {
      await db.prepare(
        `UPDATE omega_idempotency_keys
            SET status = 'COMPLETED',
                response_json = json_set(COALESCE(response_json, '{}'), '$.report_delivery_status', 'SENT_VERIFIED', '$.report_message_id', ?),
                updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_scheduled_audit' AND status = 'FAILED'`
      ).bind(sent.message_id || null, new Date().toISOString(), `scheduled-omega-audit:${dateMatch}:${channelId}`).run().catch(() => {});
    }
    return { ok: true, recovered: 1, audit_run_id: failedRun.id, message_id: sent.message_id || null, status: 'SENT_VERIFIED' };
  }
  await db.prepare(
    `UPDATE omega_audit_runs SET report_delivery_status = 'DELIVERY_FAILED' WHERE id = ? AND report_delivery_status = 'DELIVERY_RETRYING'`
  ).bind(failedRun.id).run().catch(() => {});
  return { ok: false, recovered: 0, audit_run_id: failedRun.id, status: 'DELIVERY_RETRY_FAILED' };
}

