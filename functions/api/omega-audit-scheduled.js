import { reconcileStudioYouTubePublications } from '../_studio-atomic-claim.js';
import { retireExpiredPrivateReplies } from '../_omega-private-reply-lifecycle.js';
import { cairoNow, constantTimeEq, jsonResponse } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { createCorrelationId, isOmegaFeatureEnabled } from '../_omega-foundation.js';
import { maybeDispatchUnattendedArenaRecovery } from '../_omega-arena-recovery.js';
import { runDailyAutomatedAudit } from '../_omega-continuous-assurance.js';
import { buildDailyFounderIntelligenceBriefAr, collectDeterministicOperationalChecks } from '../_omega-founder-daily-brief.js';
import { syncAutonomousOperationalFreshness } from '../_omega-autonomous-institution.js';
import { sendPrivateFounderAcceptanceReport } from '../_omega-telegram-acceptance-report.js';
import {
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
  runContinuousDeepSeekProviderDiscovery,
} from '../_omega-dual-intelligence.js';

const MAX_DISPATCH_DELAY_MS = 20 * 60 * 1000;

export async function onRequestPost({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  const bridgeKey = String(env?.STUDIO_BRIDGE_KEY || '').trim();
  const auth = request.headers.get('authorization') || '';
  if (!bridgeKey || !(await constantTimeEq(auth, `Bearer ${bridgeKey}`))) return jsonResponse(401, { ok: false });
  if (env.P2MEDIA_SCHEDULED_OMEGA_AUDIT !== 'true' || !isOmegaFeatureEnabled(env, 'OMEGA_CONTINUOUS_AUDIT')) {
    return jsonResponse(200, { ok: true, status: 'DISABLED' });
  }

  const input = await request.json().catch(() => null);
  const scheduledTime = input?.scheduled_time_ms;
  const now = Date.now();
  if (!Number.isSafeInteger(scheduledTime) || Object.keys(input).length !== 1
      || scheduledTime > now || now - scheduledTime > MAX_DISPATCH_DELAY_MS) {
    return jsonResponse(400, { ok: false, code: 'INVALID_AUDIT_DISPATCH' });
  }
  const scheduled = cairoNow(new Date(scheduledTime));
  if (scheduled.hhmm !== '23:45') return jsonResponse(400, { ok: false, code: 'WRONG_CAIRO_SLOT' });

  const results = [];
  try {
    // No lazy bootstrap or claimed success if control tables are absent.
    const control = await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id = 'global'").first();
    if (!control) return jsonResponse(503, { ok: false, code: 'OMEGA_CONTROL_STATE_UNAVAILABLE' });
    if (Number(control.kill_switch_active) !== 0) return jsonResponse(200, { ok: true, status: 'KILLED' });
    const { results: channels } = await env.DB.prepare(
      'SELECT id FROM creator_channels WHERE auto_pilot_enabled = 1 ORDER BY id'
    ).all();
    for (const { id } of channels) {
      const key = `scheduled-omega-audit:${scheduled.date}:${id}`;
      const corr = createCorrelationId('OMG-AUD-SCHEDULED');
      const stamp = new Date(now).toISOString();
      // A single D1 statement claims the channel/day and rechecks pause and kill state.
      const claim = await env.DB.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
         (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         SELECT ?, 'omega_scheduled_audit', c.id, ?, 'IN_PROGRESS', NULL, ?, ?
           FROM creator_channels c JOIN omega_control_state o ON o.id = 'global'
          WHERE c.id = ? AND c.auto_pilot_enabled = 1 AND o.kill_switch_active = 0`
      ).bind(key, corr, stamp, stamp, id).run();
      if (claim?.success !== true || !Number.isSafeInteger(claim?.meta?.changes)) throw new Error('AUDIT_CLAIM_UNVERIFIED');
      if (claim.meta.changes !== 1) {
        results.push({ channel_id: id, status: 'NOT_CLAIMED' });
        continue;
      }

      const retiredPrivateReplies = env.P2MEDIA_RUNTIME_ENV === 'production' && id === 'tamanina_space'
        ? await retireExpiredPrivateReplies(env.DB, id, now).catch(() => null) : null;
      const freshnessSync = env.P2MEDIA_RUNTIME_ENV === 'production' && id === 'tamanina_space'
        ? await syncAutonomousOperationalFreshness(env, { channelId: id, maxAgeMinutes: 180 }).catch(() => null) : null;
      const studioReadback = env.P2MEDIA_RUNTIME_ENV === 'production' && id === 'tamanina_space'
        ? await reconcileStudioYouTubePublications(env, { channelId: id }) : null;
      let audit;
      try {
        const operationalChecks = await collectDeterministicOperationalChecks(env.DB, env, id).catch(() => ({}));
        audit = await runDailyAutomatedAudit(env.DB, env, {
          channelId: id,
          operationalChecks,
          spareQuotaAvailable: false,
          correlationId: corr,
        });
      } catch {
        audit = { ok: false, status: 'AUDIT_EXECUTION_FAILED' };
      }
      let reportStatus = 'NOT_SENT';
      let messageId = null;
      if (audit.ok && audit.audit_run_id) {
        const allowed = await env.DB.prepare(
          "SELECT c.id FROM creator_channels c JOIN omega_control_state o ON o.id = 'global' WHERE c.id = ? AND c.auto_pilot_enabled = 1 AND o.kill_switch_active = 0"
        ).bind(id).first();
        const brief = (allowed && env.P2MEDIA_RUNTIME_ENV === 'production')
          ? await buildDailyFounderIntelligenceBriefAr(env, { channelId: id }).catch(() => null)
          : null;
        const outboundText = (brief?.ok && brief.report_ar)
          ? `${brief.report_ar.slice(0, 2650)}\n\n${String(audit.report_text_ar || '').slice(0, 1200)}`.slice(0, 3900)
          : audit.report_text_ar;
        const sent = allowed ? await sendPrivateFounderAcceptanceReport(env, outboundText) : null;
        const next = sent?.ok === true ? 'SENT_VERIFIED' : allowed ? 'DELIVERY_FAILED' : 'NOT_SENT';
        const updated = await env.DB.prepare(
          "UPDATE omega_audit_runs SET report_delivery_status = ? WHERE id = ? AND channel_id = ? AND correlation_id = ? AND report_delivery_status = 'NOT_SENT'"
        ).bind(next, audit.audit_run_id, id, corr).run();
        if (updated?.success !== true || updated?.meta?.changes !== 1) throw new Error('AUDIT_DELIVERY_CHECKPOINT_UNVERIFIED');
        reportStatus = next;
        messageId = sent?.ok === true ? sent.message_id : null;
      }
      const completed = audit.ok && Boolean(audit.audit_run_id) && reportStatus === 'SENT_VERIFIED';
      const result = {
        channel_id: id, status: audit.ok ? audit.overall_status : audit.status || 'AUDIT_UNVERIFIED',
        audit_run_id: audit.audit_run_id || null, report_delivery_status: reportStatus,
        ...(messageId ? { report_message_id: messageId } : {}),
        ...(freshnessSync ? { freshness_sync: freshnessSync } : {}),
        ...(studioReadback ? { studio_youtube_readback: studioReadback } : {}),
      };
      const completion = await env.DB.prepare(
        `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND status = 'IN_PROGRESS' AND correlation_id = ?`
      ).bind(completed ? 'COMPLETED' : 'FAILED', JSON.stringify(result), stamp, key, corr).run();
      if (completion?.success !== true || completion?.meta?.changes !== 1) throw new Error('AUDIT_CHECKPOINT_UNVERIFIED');
      results.push({ ...result, ...(retiredPrivateReplies === null ? {} : { private_replies_retired: retiredPrivateReplies }) });
      // FAILED or incomplete claims require reconciliation and will not be retried blindly.
    }
    let checkpointResume = null;
    if (resolveDualIntelligenceMode(env) === 'active') {
      checkpointResume = await resumeCheckpointedReasoningTasks(env.DB, env, { maxItems: 3 }).catch(() => null);
    }
    let providerDiscovery = null;
    if (resolveDualIntelligenceMode(env) === 'active' || String(env?.P2MEDIA_SCHEDULED_PROVIDER_DISCOVERY || '').trim().toLowerCase() === 'true') {
      providerDiscovery = await runContinuousDeepSeekProviderDiscovery(env.DB, env, { recordEvidence: true }).catch(() => null);
    }
    const arenaRecovery = await maybeDispatchUnattendedArenaRecovery(env, {
      triggerSource: 'cloudflare_cron_scheduled_audit',
      slot: '23:45_CAIRO_OMEGA_AUDIT',
    }).catch(() => null);
    const failed = results.some((x) => x.status !== 'NOT_CLAIMED' && x.report_delivery_status !== 'SENT_VERIFIED');
    return jsonResponse(failed ? 503 : 200, {
      ok: !failed,
      cairo_date: scheduled.date,
      results,
      ...(checkpointResume ? { checkpoint_resume: checkpointResume } : {}),
      ...(providerDiscovery ? { provider_discovery: providerDiscovery } : {}),
      ...(arenaRecovery ? { arena_recovery: arenaRecovery } : {}),
    });
  } catch {
    return jsonResponse(503, { ok: false, code: 'SCHEDULED_AUDIT_UNVERIFIED', results });
  }
}
