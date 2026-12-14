import { reconcileStudioYouTubePublications } from '../_studio-atomic-claim.js';
import { retireExpiredPrivateReplies } from '../_omega-private-reply-lifecycle.js';
import { cairoNow, constantTimeEq, jsonResponse } from '../_creator-core.js';
import { getDailyBudgetSummary } from '../_budget-controller.js';
import { createCorrelationId, isOmegaFeatureEnabled, OMEGA_SHARED_SANDBASE_CATEGORY, writeOmegaAuditLog } from '../_omega-foundation.js';
import { runDailyAutomatedAudit } from '../_omega-continuous-assurance.js';
import { sendPrivateFounderAcceptanceReport } from '../_omega-telegram-acceptance-report.js';
import {
  resolveDualIntelligenceMode,
  resumeCheckpointedReasoningTasks,
  runContinuousDeepSeekProviderDiscovery,
} from '../_omega-dual-intelligence.js';

const MAX_DISPATCH_DELAY_MS = 20 * 60 * 1000;

export async function onRequestPost({ request, env }) {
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
      const studioReadback = env.P2MEDIA_RUNTIME_ENV === 'production' && id === 'tamanina_space'
        ? await reconcileStudioYouTubePublications(env, { channelId: id }) : null;
      let audit;
      try {
        audit = await runDailyAutomatedAudit(env.DB, env, {
          channelId: id, spareQuotaAvailable: false, correlationId: corr,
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
        const sent = allowed ? await sendPrivateFounderAcceptanceReport(env, audit.report_text_ar) : null;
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
    let arenaRecovery = null;
    const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
    if (ghToken && env?.ARENA_DB && env.ARENA_DB !== env.DB) {
      try {
        const marker = await env.ARENA_DB.prepare('SELECT purpose FROM arena_isolation WHERE id = 1').first().catch(() => null);
        if (marker?.purpose === 'p2media-public-arena') {
          const currentSha = String(env?.CF_PAGES_COMMIT_SHA || '').trim();
          const paused = currentSha ? await env.ARENA_DB.prepare(
            `SELECT correlation_id,
                    COALESCE(json_extract(detail_json, '$.protocol.suite'), json_extract(detail_json, '$.suite')) AS suite_name,
                    COALESCE(json_extract(detail_json, '$.protocol.model'), json_extract(detail_json, '$.model')) AS model_id,
                    COALESCE(json_extract(detail_json, '$.protocol.provider'), json_extract(detail_json, '$.provider')) AS provider_id
             FROM omega_audit_log
             WHERE channel_id = 'tamanina_space' AND actor = 'arena_runner'
               AND (action LIKE 'ARENA_CONF_PREREG_%' OR action LIKE 'ARENA_CONF_PAUSED_%')
               AND COALESCE(json_extract(detail_json, '$.protocol.release'), json_extract(detail_json, '$.release')) = ?
               AND NOT EXISTS (
                 SELECT 1 FROM omega_audit_log r
                  WHERE r.correlation_id = omega_audit_log.correlation_id
                    AND r.action LIKE 'ARENA_CONF_REPORT_%'
                    AND json_extract(r.detail_json, '$.status') = 'CONFIRMATORY_COMPLETED'
               )
             ORDER BY created_at DESC LIMIT 1`
          ).bind(currentSha).first().catch(() => null) : null;
          if (paused?.correlation_id && paused?.suite_name) {
            let quotaEligible = true;
            let quotaReason = 'QUOTA_AVAILABLE';
            if (paused.provider_id === 'cloudflare_workers_ai') {
              const cfBudget = await getDailyBudgetSummary(env.DB, { provider: 'cloudflare_workers_ai' }).catch(() => null);
              const refusedToday = await env.DB.prepare(
                `SELECT 1 AS hit FROM creator_budget_ledger
                  WHERE day_utc = date('now') AND provider = 'cloudflare_workers_ai'
                    AND note LIKE 'arena_cohort_quota:%' LIMIT 1`
              ).first().catch(() => null);
              if (refusedToday?.hit) {
                quotaEligible = false;
                quotaReason = 'WORKERS_AI_DAILY_QUOTA_REFUSED_TODAY';
              } else if (!cfBudget || Number(cfBudget.remaining_neurons) < 2800) {
                quotaEligible = false;
                quotaReason = `WORKERS_AI_INSUFFICIENT_HEADROOM:${cfBudget?.remaining_neurons ?? 'unknown'}`;
              }
            } else if (paused.provider_id === 'sandbase_deepseek_free') {
              const sbRow = await env.ARENA_DB.prepare(
                `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
                  WHERE day_key = date('now') AND call_category = ? AND status IN ('RESERVED','RECONCILED')`
              ).bind(OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => null);
              const usedArena = Number(sbRow?.cnt ?? 999);
              if (usedArena >= 140) {
                quotaEligible = false;
                quotaReason = `SANDBASE_INSUFFICIENT_HEADROOM:${usedArena}`;
              }
            }

            if (!quotaEligible) {
              arenaRecovery = { dispatched: false, reason: quotaReason, pending_batch: paused.correlation_id, suite: paused.suite_name };
              await writeOmegaAuditLog(env.ARENA_DB, {
                actor: 'scheduled_recovery',
                action: 'ARENA_UNATTENDED_RECOVERY_SKIPPED',
                channelId: 'tamanina_space',
                correlationId: paused.correlation_id,
                outcome: 'SKIPPED_QUOTA',
                detail: { ...arenaRecovery, release: currentSha, provider: paused.provider_id, model: paused.model_id },
              }).catch(() => {});
            } else {
              const runsResp = await fetch(
                'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega11_reality.yml/runs?per_page=5',
                { headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Scheduled-Recovery/1.0' }, signal: AbortSignal.timeout(8000) }
              ).catch(() => null);
              const runsData = runsResp?.ok ? await runsResp.json().catch(() => null) : null;
              const active = (runsData?.workflow_runs || []).some((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status));
              if (!active) {
                const baseBatchId = String(paused.correlation_id).replace(/-(SYN16|PORT16|FRA16|RPORT16|SYN|PORT|FRA|RPORT)$/, '');
                const pinnedModel = paused.provider_id === 'cloudflare_workers_ai' ? String(paused.model_id || '') : '';
                const disp = await fetch(
                  'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega11_reality.yml/dispatches',
                  {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Scheduled-Recovery/1.0', 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ref: 'main',
                      inputs: {
                        mode: 'confirmatory',
                        batch_id: baseBatchId,
                        suites: String(paused.suite_name),
                        ...(pinnedModel ? { pinned_model: pinnedModel } : {}),
                      },
                    }),
                    signal: AbortSignal.timeout(8000),
                  }
                ).catch(() => null);
                arenaRecovery = { dispatched: Boolean(disp?.ok), status: disp?.status || 0, pending_batch: paused.correlation_id, suite: paused.suite_name };
                await writeOmegaAuditLog(env.ARENA_DB, {
                  actor: 'scheduled_recovery',
                  action: 'ARENA_UNATTENDED_RECOVERY_DISPATCH',
                  channelId: 'tamanina_space',
                  correlationId: paused.correlation_id,
                  outcome: disp?.ok ? 'DISPATCHED' : 'DISPATCH_FAILED',
                  detail: { ...arenaRecovery, release: currentSha, base_batch_id: baseBatchId, provider: paused.provider_id, model: paused.model_id },
                }).catch(() => {});
              } else {
                arenaRecovery = { dispatched: false, reason: 'ACTIVE_RUN_PRESENT', pending_batch: paused.correlation_id };
              }
            }
          }
        }
      } catch {
        arenaRecovery = { dispatched: false, reason: 'RECOVERY_CHECK_FAILED' };
      }
    }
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
