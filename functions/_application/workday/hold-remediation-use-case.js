/**
 * P2Media Clean Architecture — Autonomous Hold-Remediation Use Case (Application)
 * ===============================================================================
 * Handles Layla (AGT-11 #14) and Hajar (AGT-07) `HOLD_FOR_PRODUCTION_RELEASE` /
 * `HARD_HOLD` outcomes autonomously without ever bypassing quality/sharia gates
 * and without leaving the channel stalled with zero daily output.
 *
 * Flow:
 *   1. The rejected/held revision (R1) remains permanently HELD (0 writer/render/upload).
 *   2. This use case detects held slots, enforces bounded max-2 rounds + zero-progress
 *      duplicate-reason stop guard + CAS D1 claim against concurrent heartbeats.
 *   3. Triggers a NEW distinct scoped remediation revision (`R1-rem-1`, `R1-rem-2`)
 *      either by reconvening the Council (`conveneMeetingFn`) or dispatching the
 *      hosted Council workflow (`creator_os_morning_briefing.yml`), carrying verbatim
 *      rejection reasons and requiring fresh structured Layla + Hajar approval.
 *   4. On exhaustion or zero-progress, escalates cleanly to the Founder via durable
 *      Telegram outbox and records an immutable audit decision.
 */

import { cairoNow, extractJsonSafe } from '../../_creator-core.js';
import { createCorrelationId, getOmegaControlState } from '../../_omega-foundation.js';
import { getOmegaActivationState } from '../../_omega-live-orchestrator.js';
import { recordEmployeeDecision } from '../../_autonomous-company.js';
import { deliverInstitutionalTelegramReport } from '../../_omega-telegram-executive.js';
import { outbound as defaultFetch } from '../../_studio-transport.js';
import {
  MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS,
  evaluateHoldRemediationEligibility,
  buildAutonomousHoldRemediationDirectiveAr,
} from '../../_domain/workday/hold-remediation-policy.js';

export async function collectHeldSlotsForRemediation(db, {
  channelId = 'tamanina_space',
  workdayDate,
  studioRelease = null,
} = {}) {
  const bySlot = new Map();

  // 1) Collect slots explicitly held in the current studioRelease result (e.g. Layla #14 HARD_HOLD)
  const relList = Array.isArray(studioRelease?.released) ? studioRelease.released : [];
  for (const item of relList) {
    const slot = String(item?.slot || '').trim().toLowerCase();
    if (!['primary', 'secondary'].includes(slot)) continue;
    if (item?.status === 'HOLD_FOR_PRODUCTION_RELEASE' || item?.code === 'HARD_HOLD' || item?.reason_code === 'HARD_HOLD') {
      bySlot.set(slot, {
        slot,
        status: item.status || 'HOLD_FOR_PRODUCTION_RELEASE',
        reason_code: item.reason_code || item.code || 'HOLD_FOR_PRODUCTION_RELEASE',
        decided_by: item.decided_by || 'AGT-11',
        blocking_ordinal: Number.isInteger(item.blocking_ordinal) ? item.blocking_ordinal : null,
        reason_ar: item.reason_ar || (Array.isArray(item.notes) ? item.notes.join(' | ') : ''),
        workday_id: item.workday_id || studioRelease?.workday_id || null,
        revision: item.revision || null,
        notes: Array.isArray(item.notes) ? item.notes : [],
      });
    }
  }

  // 2) Also inspect persisted D1 studio_workday_release rows for post-draft Hajar (AGT-07) HARD_HOLD
  if (db && workdayDate) {
    const rows = (await db.prepare(
      `SELECT idempotency_key, status, response_json
         FROM omega_idempotency_keys
        WHERE scope = 'studio_workday_release'
          AND channel_id = ?
          AND idempotency_key LIKE ?`
    ).bind(channelId, `studio-workday-release:${channelId}:${workdayDate}:%`).all().catch(() => ({ results: [] })))?.results || [];

    for (const row of rows) {
      const slot = String(row?.idempotency_key || '').split(':').at(-1);
      if (!['primary', 'secondary'].includes(slot)) continue;
      // Never touch a slot that already has a COMPLETED episode release for today
      if (row.status === 'COMPLETED') {
        bySlot.delete(slot);
        continue;
      }
      if (bySlot.has(slot)) continue;
      if (row.status !== 'COMPLETED_REJECTED') continue;
      const payload = extractJsonSafe(row.response_json) || {};
      const code = String(payload?.code || payload?.error?.code || payload?.status || '').trim().toUpperCase();
      if (code === 'HARD_HOLD' || payload?.status === 'HOLD_FOR_PRODUCTION_RELEASE') {
        bySlot.set(slot, {
          slot,
          status: 'HOLD_FOR_PRODUCTION_RELEASE',
          reason_code: code || 'HARD_HOLD',
          decided_by: payload?.decided_by || 'AGT-07',
          blocking_ordinal: Number.isInteger(payload?.blocking_ordinal) ? payload.blocking_ordinal : null,
          reason_ar: payload?.reason_ar || (Array.isArray(payload?.notes) ? payload.notes.join(' | ') : ''),
          workday_id: payload?.workday_id || studioRelease?.workday_id || null,
          revision: payload?.revision || null,
          notes: Array.isArray(payload?.notes) ? payload.notes : [],
        });
      }
    }
  }

  return [...bySlot.values()];
}

export async function remediateHeldWorkdaySlots(env, {
  channelId = 'tamanina_space',
  workdayDate = null,
  heldSlots = null,
  studioRelease = null,
  conveneMeetingFn = null,
  dispatchWorkflowFn = null,
  fetchImpl = defaultFetch,
  now = Date.now(),
  maxRounds = MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS,
} = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', remediations: [] };
  const effectiveDate = workdayDate || studioRelease?.workday_date || cairoNow().date;

  const [ctrl, ch, actState] = await Promise.all([
    getOmegaControlState(db).catch(() => null),
    db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'SHADOW' })),
  ]);

  const slotsToCheck = Array.isArray(heldSlots)
    ? heldSlots
    : await collectHeldSlotsForRemediation(db, { channelId, workdayDate: effectiveDate, studioRelease });

  if (!slotsToCheck.length) {
    return { ok: true, status: 'NO_HELD_SLOTS', channel_id: channelId, workday_date: effectiveDate, remediations: [] };
  }

  const remediations = [];
  const nowIso = new Date(now).toISOString();

  for (const slotHold of slotsToCheck) {
    const slot = String(slotHold?.slot || '').trim().toLowerCase();
    const remKey = `workday-hold-remediation:${channelId}:${effectiveDate}:${slot}`;

    const existingRow = await db.prepare(
      `SELECT idempotency_key, status, correlation_id, response_json, updated_at
         FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'workday_hold_remediation' LIMIT 1`
    ).bind(remKey).first().catch(() => null);
    const priorRecord = existingRow ? {
      ...(extractJsonSafe(existingRow.response_json) || {}),
      status: existingRow.status,
      updated_at: existingRow.updated_at,
    } : null;

    const eligibility = evaluateHoldRemediationEligibility({
      slotHold,
      priorRecord,
      operatingMode: actState?.operating_mode || 'SHADOW',
      killSwitchActive: Boolean(ctrl?.kill_switch_active),
      autoPilotEnabled: Number(ch?.auto_pilot_enabled) === 1,
      maxRounds,
      nowMs: now,
    });

    if (!eligibility.eligible) {
      if (eligibility.escalate) {
        const escCorr = existingRow?.correlation_id || createCorrelationId('OMG-HREM-ESC');
        const escPayload = {
          ...(priorRecord || {}),
          slot,
          stop_code: eligibility.stop_code,
          blocked_code: eligibility.blocked_code || null,
          rounds: eligibility.rounds_attempted || 0,
          escalated_at: nowIso,
          held_workday_id: slotHold?.workday_id || priorRecord?.held_workday_id || null,
          held_revision: slotHold?.revision || priorRecord?.held_revision || null,
        };
        if (existingRow) {
          await db.prepare(
            `UPDATE omega_idempotency_keys SET status = 'ESCALATED', response_json = ?, updated_at = ?
              WHERE idempotency_key = ? AND scope = 'workday_hold_remediation'`
          ).bind(JSON.stringify(escPayload), nowIso, remKey).run().catch(() => null);
        } else {
          await db.prepare(
            `INSERT OR IGNORE INTO omega_idempotency_keys
              (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
             VALUES (?, 'workday_hold_remediation', ?, ?, 'ESCALATED', ?, ?, ?)`
          ).bind(remKey, channelId, escCorr, JSON.stringify(escPayload), nowIso, nowIso).run().catch(() => null);
        }

        await deliverInstitutionalTelegramReport(db, env, {
          channelId,
          category: 'hold_remediation_escalated',
          reportKey: `hold_rem_esc:${channelId}:${effectiveDate}:${slot}:${eligibility.stop_code}`,
          titleAr: `⚠️ تصعيد إيقاف خانة (${slot}) بعد تعذّر الإصلاح الذاتي (${effectiveDate})`,
          bodyAr: `السبب: ${eligibility.stop_code}\nجهة الإيقاف: ${slotHold?.decided_by || 'AGT-11'}\nالمحاولات: ${eligibility.rounds_attempted || 0}/${maxRounds}\nالتفاصيل: ${String(slotHold?.reason_ar || '').slice(0, 320)}`,
          evidenceIds: [slotHold?.workday_id, slotHold?.revision].filter(Boolean),
          priority: 'CRITICAL',
          actorEmployeeId: 'AGT-01',
          correlationId: escCorr,
        }).catch(() => null);
      }

      remediations.push({
        slot,
        action: 'STOPPED',
        stop_code: eligibility.stop_code,
        blocked_code: eligibility.blocked_code || null,
        escalated: Boolean(eligibility.escalate),
        rounds_attempted: eligibility.rounds_attempted || 0,
      });
      continue;
    }

    // Atomic CAS claim so concurrent heartbeats NEVER double-dispatch the same remediation round
    const corr = createCorrelationId('OMG-HREM');
    const directiveAr = buildAutonomousHoldRemediationDirectiveAr({
      channelId,
      workdayDate: effectiveDate,
      slot,
      eligibility,
    });
    const claimPayload = {
      slot,
      rounds: eligibility.next_round,
      max_rounds: eligibility.max_rounds,
      held_workday_id: eligibility.held_workday_id,
      held_revision: eligibility.held_revision,
      remediation_revision: eligibility.remediation_revision,
      decided_by: eligibility.decided_by,
      blocking_ordinal: eligibility.blocking_ordinal,
      reason_code: eligibility.reason_code,
      reason_ar: eligibility.reason_ar,
      last_reason_fingerprint: eligibility.reason_fingerprint,
      started_at: nowIso,
    };

    let claimed = false;
    if (!existingRow) {
      const ins = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'workday_hold_remediation', ?, ?, 'IN_PROGRESS', ?, ?, ?)`
      ).bind(remKey, channelId, corr, JSON.stringify(claimPayload), nowIso, nowIso).run().catch(() => null);
      claimed = Number(ins?.meta?.changes || 0) === 1;
    } else {
      const upd = await db.prepare(
        `UPDATE omega_idempotency_keys
            SET status = 'IN_PROGRESS', correlation_id = ?, response_json = ?, updated_at = ?
          WHERE idempotency_key = ?
            AND scope = 'workday_hold_remediation'
            AND status != 'IN_PROGRESS'
            AND status != 'RESOLVED_AND_RELEASED'`
      ).bind(corr, JSON.stringify(claimPayload), nowIso, remKey).run().catch(() => null);
      claimed = Number(upd?.meta?.changes || 0) === 1;
    }

    if (!claimed) {
      remediations.push({
        slot,
        action: 'SKIPPED_CONCURRENT_CLAIM',
        stop_code: 'REMEDIATION_IN_PROGRESS',
        escalated: false,
        rounds_attempted: eligibility.next_round - 1,
      });
      continue;
    }

    let dispatchMode = 'queued_no_transport';
    let dispatchResult = null;
    let finalStatus = 'REMEDIATION_QUEUED_AWAITING_DISPATCH';

    try {
      if (typeof conveneMeetingFn === 'function') {
        dispatchMode = 'direct_council_reconvene';
        dispatchResult = await conveneMeetingFn(env, {
          channelId,
          meetingSlot: 'autonomous_hold_remediation',
          notifyTelegram: false,
          directiveAr,
          remediationContext: {
            slot,
            round: eligibility.next_round,
            max_rounds: eligibility.max_rounds,
            held_workday_id: eligibility.held_workday_id,
            held_revision: eligibility.held_revision,
            remediation_revision: eligibility.remediation_revision,
            resolves_revision: eligibility.held_revision,
            decided_by: eligibility.decided_by,
            blocking_ordinal: eligibility.blocking_ordinal,
            reason_code: eligibility.reason_code,
            reason_ar: eligibility.reason_ar,
          },
        });
        finalStatus = dispatchResult?.ok ? 'REMEDIATION_DISPATCHED' : 'REMEDIATION_FAILED_RETRYABLE';
      } else if (typeof dispatchWorkflowFn === 'function') {
        dispatchMode = 'custom_workflow_dispatch';
        dispatchResult = await dispatchWorkflowFn({
          channel_id: channelId,
          slot: 'autonomous_hold_remediation',
          remediation_slot: slot,
          remediation_round: String(eligibility.next_round),
          held_revision: eligibility.held_revision,
          remediation_revision: eligibility.remediation_revision,
          directive_ar: directiveAr,
        });
        finalStatus = dispatchResult?.ok ? 'REMEDIATION_DISPATCHED' : 'REMEDIATION_FAILED_RETRYABLE';
      } else if (String(env?.GITHUB_DISPATCH_TOKEN || '').trim()) {
        dispatchMode = 'github_workflow_dispatch';
        const owner = String(env?.GITHUB_OWNER || 'engmahmoud2057-netizen').trim();
        const repo = String(env?.GITHUB_REPO || 'p2media-studio').trim();
        const ref = String(env?.GITHUB_WORKFLOW_REF || 'main').trim();
        const resp = await fetchImpl(
          `https://api.github.com/repos/${owner}/${repo}/actions/workflows/creator_os_morning_briefing.yml/dispatches`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${String(env.GITHUB_DISPATCH_TOKEN).trim()}`,
              Accept: 'application/vnd.github+json',
              'User-Agent': 'P2Media-Hold-Remediation/1.0',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              ref,
              inputs: {
                channel_id: channelId,
                slot: `autonomous_hold_remediation:${slot}:r${eligibility.next_round}`,
              },
            }),
            signal: AbortSignal.timeout(8000),
          },
        );
        dispatchResult = { ok: Boolean(resp?.ok), status: resp?.status || 0 };
        finalStatus = resp?.ok ? 'REMEDIATION_DISPATCHED' : 'REMEDIATION_FAILED_RETRYABLE';
      }
    } catch (err) {
      dispatchResult = { ok: false, error: String(err?.message || err).slice(0, 180) };
      finalStatus = 'REMEDIATION_FAILED_RETRYABLE';
    }

    const settledPayload = {
      ...claimPayload,
      dispatch_mode: dispatchMode,
      dispatch_ok: Boolean(dispatchResult?.ok),
      remediation_meeting_id: dispatchResult?.meeting_id || dispatchResult?.id || null,
      settled_status: finalStatus,
      settled_at: new Date().toISOString(),
    };

    await db.prepare(
      `UPDATE omega_idempotency_keys
          SET status = ?, response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND scope = 'workday_hold_remediation' AND correlation_id = ?`
    ).bind(finalStatus, JSON.stringify(settledPayload), settledPayload.settled_at, remKey, corr).run().catch(() => null);

    await recordEmployeeDecision(db, {
      channelId,
      employeeId: 'AGT-01',
      decisionType: 'autonomous_hold_remediation_dispatched',
      decisionSummaryAr: `إطلاق جولة إصلاح ذاتية (${eligibility.next_round}/${eligibility.max_rounds}) للخانة (${slot}) بعد إيقاف ${eligibility.decided_by} — النسخة الجديدة ${eligibility.remediation_revision}`,
      rationaleAr: eligibility.reason_ar,
      evidenceCited: {
        held_workday_id: eligibility.held_workday_id,
        held_revision: eligibility.held_revision,
        remediation_revision: eligibility.remediation_revision,
        dispatch_mode: dispatchMode,
        dispatch_ok: Boolean(dispatchResult?.ok),
      },
      memoryIdsApplied: [],
      outcomeStatus: finalStatus,
    }).catch(() => null);

    remediations.push({
      slot,
      action: finalStatus === 'REMEDIATION_DISPATCHED' ? 'REMEDIATION_DISPATCHED' : finalStatus,
      round: eligibility.next_round,
      max_rounds: eligibility.max_rounds,
      held_revision: eligibility.held_revision,
      remediation_revision: eligibility.remediation_revision,
      dispatch_mode: dispatchMode,
      dispatch_ok: Boolean(dispatchResult?.ok),
      directive_ar: directiveAr,
    });
  }

  const anyDispatched = remediations.some((r) => r.action === 'REMEDIATION_DISPATCHED');
  return {
    ok: true,
    status: anyDispatched ? 'HOLD_REMEDIATION_DISPATCHED' : 'HOLD_REMEDIATION_EVALUATED',
    channel_id: channelId,
    workday_date: effectiveDate,
    remediations,
  };
}
