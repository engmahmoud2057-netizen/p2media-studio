/**
 * P2Media V5 — Authenticated GitHub Actions Cron & Studio Dispatch Relay (POST /api/cron-dispatch)
 * Uses the encrypted GITHUB_DISPATCH_TOKEN already stored on Cloudflare Pages Production so the
 * free Cloudflare Cron Trigger Worker (`p2media-cron-dispatcher`) never needs a duplicate PAT.
 */
import { cairoNow, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from '../_omega-foundation.js';
import { guardedRecovery as maybeDispatchUnattendedArenaRecovery } from '../_studio-integrity.js';
import { conveneChannelExecutiveMeeting } from './meeting.js';
import { releaseEpisodesFromCompletedWorkday, remediateBlockedEpisodes } from './episodes.js';
import { recoverAutonomousDailyProductionLifecycle } from '../_omega-autonomous-institution.js';

const ALLOWED_WORKFLOWS = new Set([
  'creator_os_morning_briefing.yml',
  'creator_os_studio.yml',
  'omega11_reality.yml',
  'omega12_auto_discovery.yml',
]);

export function resolveScheduledWorkflow(cronExpr) {
  switch (String(cronExpr || '').trim()) {
    case '0 7 * * *':
      return {
        label: '09:00_AM_CAIRO_MORNING_COUNCIL',
        workflow: 'creator_os_morning_briefing.yml',
        inputs: { channel_id: 'zozo_crew', slot: '09:00_morning_briefing' },
      };
    case '0 14 * * *':
    case '0 16 * * *':
      return {
        label: '04:00_PM_CAIRO_SHORT_1_RENDER_FOR_PUBLISH_AT',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'zozo_crew', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    case '0 17 * * *':
    case '0 19 * * *':
      return {
        label: '07:00_PM_CAIRO_SHORT_2_RENDER_FOR_PUBLISH_AT',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'zozo_crew', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    default:
      return null;
  }
}

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized' });
  }
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  const ref = String(env?.GITHUB_WORKFLOW_REF || 'main').trim();

  if (request.method === 'GET') {
    return jsonResponse(200, {
      ok: true,
      service: 'p2media-cron-dispatch-relay',
      github_dispatch_configured: Boolean(ghToken),
      ref,
      allowed_workflows: [...ALLOWED_WORKFLOWS],
    });
  }
  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  }
  if (!ghToken) {
    return jsonResponse(503, { ok: false, detail: 'GITHUB_DISPATCH_TOKEN not configured on Cloudflare Pages' });
  }

  const body = await request.json().catch(() => ({}));
  let workflow = String(body?.workflow || '').trim();
  let inputs = (body?.inputs && typeof body.inputs === 'object') ? body.inputs : {};
  let label = String(body?.label || 'manual_dispatch');

  if (!workflow && body?.cron) {
    const resolved = resolveScheduledWorkflow(body.cron);
    if (!resolved) {
      return jsonResponse(400, { ok: false, detail: `Unsupported cron expression: ${body.cron}` });
    }
    workflow = resolved.workflow;
    inputs = resolved.inputs;
    label = resolved.label;
  }

  if (!ALLOWED_WORKFLOWS.has(workflow)) {
    return jsonResponse(400, { ok: false, detail: `Unsupported workflow: ${workflow || 'missing'}` });
  }

  const dryRun = Boolean(body?.dry_run);
  if (dryRun) {
    return jsonResponse(200, { ok: true, dry_run: true, label, workflow, ref, inputs, github_dispatch_configured: true });
  }

  let preStudioRelease = null;
  if (workflow === 'creator_os_studio.yml' && !dryRun && String(inputs?.channel_id || '') === 'tamanina_space') {
    preStudioRelease = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId: 'tamanina_space',
      triggerSlot: label || 'cron_dispatch_pre_studio',
      releaseWorkdayFn: releaseEpisodesFromCompletedWorkday,
      remediateBlockedFn: remediateBlockedEpisodes,
      conveneMeetingFn: conveneChannelExecutiveMeeting,
    }).catch(() => null);

    // Prevent fixed 16:15/19:15 crons from launching a colliding second Studio workflow when an earlier
    // heartbeat/cron Studio run is already queued or running (eliminates false EC-10 lock-collision alerts!).
    try {
      const runsCheck = await fetch(
        'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/runs?per_page=5',
        {
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'P2Media-Cloudflare-Pages-Dispatcher/1.0',
          },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (runsCheck?.ok) {
        const runsJson = await runsCheck.json().catch(() => null);
        const activeStudioRun = (runsJson?.workflow_runs || []).find((r) =>
          ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status),
        );
        if (activeStudioRun) {
          return jsonResponse(200, {
            ok: true,
            skipped: true,
            reason: 'STUDIO_ALREADY_RUNNING',
            active_run_id: activeStudioRun.id,
            label,
            workflow,
            inputs,
            ...(preStudioRelease ? { workday_studio_release: preStudioRelease } : {}),
          });
        }
      }
    } catch { /* proceed safely; workflow concurrency group serializes on GitHub side */ }
  }

  // P0-2: Duplicate prevention, $0.00 resource admission & D1 receipt for daily omega12_auto_discovery.yml
  const targetChannelId = String(inputs?.channel_id || 'tamanina_space').trim() || 'tamanina_space';
  let discoveryIdemKey = null;
  if (workflow === 'omega12_auto_discovery.yml' && !dryRun && env?.DB) {
    const ctrl = await getOmegaControlState(env.DB).catch(() => null);
    if (!ctrl || ctrl.kill_switch_active || !ctrl.omega_enabled) {
      return jsonResponse(409, {
        ok: false,
        skipped: true,
        reason: 'OMEGA_DISABLED_OR_KILL_SWITCH',
        workflow,
        channel_id: targetChannelId,
        spend_usd: 0,
      });
    }
    const todayCairo = cairoNow().date;
    const forceDiscovery = String(inputs?.force_live_discovery || '').toLowerCase() === 'true';
    discoveryIdemKey = `cron-auto-discovery:${targetChannelId}:${todayCairo}`;
    if (!forceDiscovery) {
      const nowIso = new Date().toISOString();
      const claim = await env.DB.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
           (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'cron_auto_discovery', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(discoveryIdemKey, targetChannelId, createCorrelationId('OMG-DISC-CRON'), nowIso, nowIso).run().catch(() => null);
      if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
        return jsonResponse(200, {
          ok: true,
          deduplicated: true,
          skipped: true,
          reason: 'DISCOVERY_ALREADY_DISPATCHED_TODAY',
          idempotency_key: discoveryIdemKey,
          workflow,
          channel_id: targetChannelId,
          spend_usd: 0,
        });
      }
    }
  }

  const resp = await fetch(
    `https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'P2Media-Cloudflare-Pages-Dispatcher/1.0',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ ref, inputs }),
    },
  );
  const errText = resp.ok ? '' : (await resp.text().catch(() => '')).slice(0, 300);
  if (workflow === 'omega12_auto_discovery.yml' && !dryRun && env?.DB) {
    const corr = createCorrelationId('OMG-DISC-CRON');
    if (discoveryIdemKey) {
      await env.DB.prepare(
        `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?`
      ).bind(
        resp.ok ? 'COMPLETED' : 'FAILED',
        JSON.stringify({ http_status: resp.status, label, workflow, channel_id: targetChannelId, spend_usd: 0 }),
        new Date().toISOString(),
        discoveryIdemKey,
      ).run().catch(() => {});
    }
    await writeOmegaAuditLog(env.DB, {
      actor: 'cloudflare_cron_dispatcher',
      action: 'CRON_AUTO_DISCOVERY_DISPATCHED',
      channelId: targetChannelId,
      correlationId: corr,
      outcome: resp.ok ? 'OK' : 'ERROR',
      detail: {
        label,
        workflow,
        http_status: resp.status,
        idempotency_key: discoveryIdemKey,
        spend_usd: 0,
        ...(errText ? { error: errText } : {}),
      },
    }).catch(() => {});
  }
  // Real post-reset Cloudflare Cron hook (08:15 UTC = 10:15 AM Cairo, 14:15 UTC, 17:15 UTC):
  // Non-fatally checks if a quota-paused Arena confirmatory cohort can resume on renewed free quota.
  let arenaRecovery = null;
  if (resp.ok && body?.cron && !dryRun) {
    arenaRecovery = await maybeDispatchUnattendedArenaRecovery(env, {
      triggerSource: 'cloudflare_cron_relay',
      slot: label,
    }).catch(() => null);
  }
  return jsonResponse(resp.ok ? 200 : 502, {
    ok: resp.ok,
    status: resp.status,
    label,
    workflow,
    ref,
    inputs,
    ...(preStudioRelease ? { workday_studio_release: preStudioRelease } : {}),
    ...(arenaRecovery ? { arena_recovery: arenaRecovery } : {}),
    ...(errText ? { error: errText } : {}),
  });
}
