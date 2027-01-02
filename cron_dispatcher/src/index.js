/**
 * P2Media V5 — Exact-Second Free Cloudflare Worker Cron Dispatcher ($0.00)
 * Replaces unreliable GitHub Actions free-tier `on: schedule:` with exact-second
 * Cloudflare Cron Triggers dispatching `workflow_dispatch` on `main`.
 *
 * Supports two zero-cost auth modes:
 *   1) Direct: `GITHUB_DISPATCH_TOKEN` secret on this Worker
 *   2) Relay:  `STUDIO_BRIDGE_KEY` secret calling `https://p2media-studio.pages.dev/api/cron-dispatch`
 */

export const OMEGA_AUDIT_CRON = '15,45 8,14,17,20,21 * * *';
export const OMEGA_HEARTBEAT_CRON = '*/15 * * * *';
const RELEASE_LANES = Object.freeze(['workday', 'longform']);
// Pitch, critic, two writing halves and the review: a long episode needs at most this many requests in one tick.
const MAX_LANE_REQUESTS = 5;
const LEGACY_COMBINED_CRON = '15 8,14,17,21 * * *';
const CAIRO_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function resolveCronJob(cronExpr, scheduledTimeMs = null) {
  const expr = String(cronExpr || '').trim();
  if (expr === OMEGA_HEARTBEAT_CRON) {
    return {
      label: '15M_CLOUDFLARE_INSTITUTIONAL_HEARTBEAT',
      type: 'pages_api',
      path: '/api/company-ops',
      body: {
        action: 'cloudflare_heartbeat_sweep',
        channel_id: 'tamanina_space',
        scheduled_time_ms: Number.isSafeInteger(scheduledTimeMs) ? scheduledTimeMs : Date.now(),
      },
    };
  }
  if (expr === OMEGA_AUDIT_CRON) {
    if (!Number.isSafeInteger(scheduledTimeMs)) return null;
    const when = new Date(scheduledTimeMs);
    if (!Number.isFinite(when.getTime())) return null;
    if (when.getUTCMinutes() === 15 && [8, 14, 17, 21].includes(when.getUTCHours())) {
      return resolveCronJob(LEGACY_COMBINED_CRON, scheduledTimeMs);
    }
    if (when.getUTCMinutes() === 15 && when.getUTCHours() === 20) {
      return {
        label: '22:15_CAIRO_FORGE_AUTONOMOUS_DISCOVERY',
        cairo_slot: '22:15',
        type: 'github_workflow',
        workflow: 'omega12_auto_discovery.yml',
        inputs: { channel_id: 'tamanina_space', force_live_discovery: 'false' },
      };
    }
    if (when.getUTCMinutes() === 45 && [20, 21].includes(when.getUTCHours()) && CAIRO_TIME.format(when) === '23:45') {
      return {
        label: '23:45_CAIRO_OMEGA_AUDIT',
        type: 'pages_api',
        path: '/api/omega-audit-scheduled',
        body: { scheduled_time_ms: scheduledTimeMs },
      };
    }
    return null;
  }

  if (expr === '15 8,14,17,21 * * *' || expr === '0 14,17,21 * * *' || expr === '0 7,14,17,21 * * *' || expr === '0 7,14,17 * * *' || expr === '0 7,16,19 * * *') {
    const utcHour = new Date(scheduledTimeMs ?? Date.now()).getUTCHours();
    if (utcHour === 7 || utcHour === 8) return resolveCronJob('15 8 * * *');
    if (utcHour === 14 || utcHour === 16) return resolveCronJob('0 14 * * *');
    if (utcHour === 17 || utcHour === 19) return resolveCronJob('0 17 * * *');
    if (utcHour === 21) return resolveCronJob('0 21 * * *');
    return null;
  }
  switch (expr) {
    case '15 8 * * *':
    case '0 7 * * *':
      return {
        label: '10:15_AM_CAIRO_MORNING_COUNCIL_POST_QUOTA_RESET',
        cairo_slot: '10:15',
        type: 'github_workflow',
        workflow: 'creator_os_morning_briefing.yml',
        inputs: { channel_id: 'tamanina_space', slot: '10:15_morning_briefing' },
      };
    case '0 14 * * *':
    case '0 16 * * *':
      return {
        label: '04:00_PM_CAIRO_SHORT_1_RENDER_FOR_PUBLISH_AT',
        cairo_slot: '16:15',
        execution_opportunity_only: true,
        type: 'github_workflow',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'tamanina_space', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    case '0 17 * * *':
    case '0 19 * * *':
      return {
        label: '07:00_PM_CAIRO_SHORT_2_RENDER_FOR_PUBLISH_AT',
        cairo_slot: '19:15',
        execution_opportunity_only: true,
        type: 'github_workflow',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'tamanina_space', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    case '0 21 * * *':
      return {
        label: '11:00_PM_CAIRO_EOD_FOUNDER_REPORT',
        cairo_slot: '23:15',
        type: 'pages_api',
        path: '/api/company-ops',
        body: { action: 'evening_founder_report', channel_id: 'tamanina_space', send_telegram: true },
      };
    case '15 20 * * *':
    case '0 20 * * *':
      return {
        label: '22:15_CAIRO_FORGE_AUTONOMOUS_DISCOVERY',
        cairo_slot: '22:15',
        type: 'github_workflow',
        workflow: 'omega12_auto_discovery.yml',
        inputs: { channel_id: 'tamanina_space', force_live_discovery: 'false' },
      };
    default:
      return null;
  }
}

async function dispatchJob(env, cronExpr, job) {
  if (job?.type === 'pages_api') {
    const bridgeKey = String(env?.STUDIO_BRIDGE_KEY || '').trim();
    if (!bridgeKey) {
      return { mode: 'unconfigured', ok: false, status: 500, error: 'STUDIO_BRIDGE_KEY required for Pages scheduler request' };
    }
    const baseUrl = String(env?.CREATOR_OS_BASE_URL || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
    const resp = await fetch(`${baseUrl}${job.path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bridgeKey}`,
        'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(job.body || {}),
    });
    if (resp.ok && job.body?.action === 'production_release_lane') {
      const result = await resp.json().catch(() => null);
      return { mode: 'pages_company_ops', ok: true, status: resp.status, path: job.path, continueNow: result?.continue_now === true };
    }
    const body = resp.ok ? '' : (await resp.text().catch(() => '')).slice(0, 300);
    return { mode: 'pages_company_ops', ok: resp.ok, status: resp.status, path: job.path, error: body || undefined };
  }

  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (ghToken) {
    const owner = String(env?.GITHUB_OWNER || 'engmahmoud2057-netizen').trim();
    const repo = String(env?.GITHUB_REPO || 'p2media-studio').trim();
    const ref = String(env?.GITHUB_REF || 'main').trim();
    const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${job.workflow}/dispatches`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref, inputs: job.inputs }),
    });
    const body = resp.ok ? '' : (await resp.text().catch(() => '')).slice(0, 300);
    return { mode: 'direct_github', ok: resp.ok, status: resp.status, workflow: job.workflow, ref, error: body || undefined };
  }

  const bridgeKey = String(env?.STUDIO_BRIDGE_KEY || '').trim();
  if (bridgeKey) {
    const baseUrl = String(env?.CREATOR_OS_BASE_URL || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
    const resp = await fetch(`${baseUrl}/api/cron-dispatch`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bridgeKey}`,
        'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cron: cronExpr, label: job.label, workflow: job.workflow, inputs: job.inputs }),
    });
    const body = resp.ok ? '' : (await resp.text().catch(() => '')).slice(0, 300);
    return { mode: 'pages_relay', ok: resp.ok, status: resp.status, workflow: job.workflow, error: body || undefined };
  }

  return { mode: 'unconfigured', ok: false, status: 500, error: 'Neither GITHUB_DISPATCH_TOKEN nor STUDIO_BRIDGE_KEY is configured' };
}

export async function reapStaleArenaJournalLocks(env, { fetchImpl = fetch, staleMinutes = 25 } = {}) {
  const arenaDb = env?.ARENA_DB;
  if (!arenaDb) return { ok: false, skipped: true, reason: 'ARENA_DB_UNBOUND', reaped_locks: 0, healed_cooldowns: 0 };

  // Fail-closed: check GitHub Actions first — NEVER reap if an Arena run is active OR if GitHub status is unreadable!
  const owner = String(env?.GITHUB_OWNER || 'engmahmoud2057-netizen').trim();
  const repo = String(env?.GITHUB_REPO || 'p2media-studio').trim();
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  try {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0',
      ...(ghToken ? { Authorization: `Bearer ${ghToken}` } : {}),
    };
    const runsResp = await fetchImpl(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/omega11_reality.yml/runs?per_page=5`,
      { headers, signal: AbortSignal.timeout(8000) },
    );
    if (!runsResp?.ok) {
      return { ok: true, skipped: true, reason: `GITHUB_RUNS_HTTP_${runsResp?.status || 0}`, reaped_locks: 0, healed_cooldowns: 0 };
    }
    const runsData = await runsResp.json().catch(() => null);
    const activeRun = (runsData?.workflow_runs || []).find((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status));
    if (activeRun) {
      return { ok: true, skipped: true, reason: 'ACTIVE_ARENA_RUN_PRESENT', active_run_id: activeRun.id, reaped_locks: 0, healed_cooldowns: 0 };
    }
  } catch (err) {
    return { ok: true, skipped: true, reason: 'GITHUB_CHECK_UNAVAILABLE', error: String(err?.message || err).slice(0, 120), reaped_locks: 0, healed_cooldowns: 0 };
  }

  const mins = Math.max(15, Math.min(180, Number(staleMinutes || 25)));
  // Delete ONLY stale `result IS NULL` journal locks older than `mins` minutes.
  // NEVER touches any completed (`result IS NOT NULL`) observation or V4/V5 protocol rows!
  const delRes = await arenaDb.prepare(
    `DELETE FROM arena_action_journal
      WHERE result IS NULL
        AND datetime(created_at) <= datetime('now', '-' || ? || ' minutes')`
  ).bind(mins).run().catch(() => null);
  const reapedLocks = Number(delRes?.meta?.changes || 0);

  // Also heal expired Arena provider cooldowns cleanly
  const healRes = await arenaDb.prepare(
    `UPDATE omega_provider_health
        SET status = 'HEALTHY', cooldown_until = NULL, consecutive_failures = 0,
            last_error_code = NULL, last_error = NULL, updated_at = datetime('now')
      WHERE status = 'COOLDOWN'
        AND cooldown_until IS NOT NULL
        AND julianday(cooldown_until) <= julianday('now')`
  ).run().catch(() => null);
  const healedCooldowns = Number(healRes?.meta?.changes || 0);

  let resumeDispatch = null;
  if (reapedLocks > 0 || healedCooldowns > 0) {
    const nowIso = new Date().toISOString();
    const auditId = `OMG-AUD-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
    await arenaDb.prepare(
      `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
       VALUES (?, 'cloudflare_arena_reaper', 'ARENA_STALE_LOCK_AUTO_REAPED', 'tamanina_space', ?, 'OK', ?, ?)`
    ).bind(
      auditId,
      `OMG-ARENA-REAP-${auditId.slice(-8)}`,
      JSON.stringify({ reaped_locks: reapedLocks, healed_cooldowns: healedCooldowns, stale_minutes: mins, spend_usd: 0 }),
      nowIso,
    ).run().catch(() => {});

    // Automatically resume V5 Confirmatory immediately after freeing a stale lock/cooldown!
    resumeDispatch = await dispatchJob(env, OMEGA_HEARTBEAT_CRON, {
      label: 'V5_STALE_LOCK_AUTO_RESUME',
      type: 'github_workflow',
      workflow: 'omega11_reality.yml',
      inputs: {
        mode: 'confirmatory',
        batch_id: 'CONF-20261215-V5-CONFIRMATORY',
        recovery_source: 'cloudflare_cron_unattended',
      },
    }).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 120) }));
  }

  return {
    ok: true,
    skipped: false,
    reaped_locks: reapedLocks,
    healed_cooldowns: healedCooldowns,
    resume_dispatched: Boolean(resumeDispatch?.ok),
    resume_dispatch: resumeDispatch,
  };
}

export async function dispatchReset(controller,env,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms))) {
  const midnight=Date.parse('2026-12-20T00:00:00Z');
  if (controller.cron!==OMEGA_HEARTBEAT_CRON || Number(controller.scheduledTime)!==midnight) return;
  // Awaited inside scheduled(), independently of the usual sweep, never waitUntil().
  await sleep(Math.max(0,midnight+180000-now()));
  if (now()>=midnight+300000) return;
  const result=await dispatchJob(env,controller.cron,{type:'pages_api',path:'/api/omega-control?view=studio_integrity',body:{action:'reset-20261220'}});
  console.log('[RESET-PROBE]',result.status);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health' || url.pathname === '/') {
      const hasGh = Boolean(String(env?.GITHUB_DISPATCH_TOKEN || '').trim());
      const hasBridge = Boolean(String(env?.STUDIO_BRIDGE_KEY || '').trim());
      return Response.json({
        ok: true,
        service: 'p2media-cron-dispatcher',
        auth_mode: hasGh ? 'direct_github' : (hasBridge ? 'pages_relay' : 'unconfigured'),
        token_configured: hasGh || hasBridge,
        repo: `${env?.GITHUB_OWNER || 'engmahmoud2057-netizen'}/${env?.GITHUB_REPO || 'p2media-studio'}`,
        ref: env?.GITHUB_REF || 'main',
        configured_candidate_cron: OMEGA_AUDIT_CRON,
        configured_heartbeat_cron: OMEGA_HEARTBEAT_CRON,
        omega_audit_dispatch_configured: env?.P2MEDIA_SCHEDULED_OMEGA_AUDIT === 'true',
        arena_stale_lock_reaper_bound: Boolean(env?.ARENA_DB),
      });
    }
    return new Response('Not Found', { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    const baseJob = resolveCronJob(controller.cron, controller.scheduledTime);
    if (!baseJob) {
      console.log(`[P2MEDIA-CRON] Unknown cron expression/hour: ${controller.cron} @ ${controller.scheduledTime}`);
      return;
    }
    if (baseJob.path === '/api/omega-audit-scheduled') {
      if (env?.P2MEDIA_SCHEDULED_OMEGA_AUDIT !== 'true') return;
      const res = await dispatchJob(env, controller.cron, baseJob);
      console.log(`[P2MEDIA-CRON] ${baseJob.label} status=${res.status} ok=${res.ok}`);
      return;
    }
    if (baseJob.body?.action === 'cloudflare_heartbeat_sweep') {
      // Writing an episode needs a full Pages request clock, so each release lane gets its own request next to the sweep.
      const send = (job) => dispatchJob(env, controller.cron, job)
        .catch((err) => ({ ok: false, status: 0, error: String(err?.message || err).slice(0, 120) }));
      // A lane that saved a step and ran out of clock continues in a fresh request instead of waiting 15 minutes.
      const sendLane = async (job) => {
        let result = await send(job);
        for (let n = 1; result.continueNow && n < MAX_LANE_REQUESTS; n += 1) result = await send(job);
        return result;
      };
      const lanes = RELEASE_LANES.map((lane) => ({
        ...baseJob,
        label: `15M_RELEASE_LANE_${lane.toUpperCase()}`,
        body: { action: 'production_release_lane', lane, channel_id: baseJob.body.channel_id },
      }));
      const [res, , arenaReap, ...laneResults] = await Promise.all([
        send({ ...baseJob, body: { ...baseJob.body, release_lanes_dispatched: true } }),
        dispatchReset(controller,env).catch(()=>console.error("RESET_TRANSPORT_FAILED")),
        reapStaleArenaJournalLocks(env).catch((err) => ({ ok: false, error: String(err?.message || err).slice(0, 120) })),
        ...lanes.map(sendLane),
      ]);
      lanes.forEach((job, i) => console.log(`[P2MEDIA-CRON] ${job.label} status=${laneResults[i].status} ok=${laneResults[i].ok}`));
      console.log(`[P2MEDIA-CRON] ${baseJob.label} status=${res.status} ok=${res.ok} arena_reaped=${arenaReap?.reaped_locks || 0} arena_healed=${arenaReap?.healed_cooldowns || 0} arena_resumed=${Boolean(arenaReap?.resume_dispatched)}${res.error ? ` err=${res.error}` : ''}`);
      return;
    }
    // Dynamic Multi-Channel Discovery (R003 C33/C34):
    // - Zero active businesses => zero dispatches (NEVER silently fall back to a hardcoded channel).
    // - Discovery HTTP/network error => observable log and zero dispatches (fail closed).
    // - >5 active businesses => fair bounded batching (default up to 25 per tick; configurable via P2MEDIA_CRON_BATCH_LIMIT).
    let activeChannelIds = [];
    let discoveryOk = false;
    try {
      const baseUrl = String(env?.CREATOR_OS_BASE_URL || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
      const headers = { 'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0' };
      const bridgeKey = String(env?.STUDIO_BRIDGE_KEY || '').trim();
      if (bridgeKey) headers.Authorization = `Bearer ${bridgeKey}`;
      const chResp = await fetch(`${baseUrl}/api/channels`, {
        headers,
        signal: AbortSignal.timeout(8000),
      });
      if (!chResp.ok) {
        console.error(`[P2MEDIA-CRON] CHANNEL_DISCOVERY_HTTP_${chResp.status} label=${baseJob.label} — skipping dispatch (fail-closed)`);
        return;
      }
      const chData = await chResp.json();
      const enabled = (chData?.channels || [])
        .filter((c) => Number(c?.auto_pilot_enabled) === 1 && String(c?.id || '').trim())
        .sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')) || String(a.id).localeCompare(String(b.id)))
        .map((c) => String(c.id).trim());
      const maxBatch = Math.max(1, Math.min(50, Number(env?.P2MEDIA_CRON_BATCH_LIMIT || 25)));
      activeChannelIds = enabled.slice(0, maxBatch);
      discoveryOk = true;
    } catch (discErr) {
      console.error(`[P2MEDIA-CRON] CHANNEL_DISCOVERY_ERROR label=${baseJob.label} err=${String(discErr?.message || discErr).slice(0, 140)} — skipping dispatch`);
      return;
    }

    if (!discoveryOk || activeChannelIds.length === 0) {
      console.log(`[P2MEDIA-CRON] NO_ACTIVE_CHANNELS label=${baseJob.label} — 0 jobs dispatched`);
      return;
    }

    for (const chId of activeChannelIds) {
      const job = baseJob.type === 'pages_api'
        ? { ...baseJob, body: { ...(baseJob.body || {}), channel_id: chId } }
        : { ...baseJob, inputs: { ...(baseJob.inputs || {}), channel_id: chId } };
      const res = await dispatchJob(env, controller.cron, job);
      console.log(`[P2MEDIA-CRON] ${job.label} channel=${chId} mode=${res.mode} -> ${job.workflow || job.path} status=${res.status} ok=${res.ok}${res.error ? ` err=${res.error}` : ''}`);
    }
  },
};
