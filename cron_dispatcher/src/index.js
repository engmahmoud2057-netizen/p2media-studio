/**
 * P2Media V5 — Exact-Second Free Cloudflare Worker Cron Dispatcher ($0.00)
 * Replaces unreliable GitHub Actions free-tier `on: schedule:` with exact-second
 * Cloudflare Cron Triggers dispatching `workflow_dispatch` on `main`.
 *
 * Supports two zero-cost auth modes:
 *   1) Direct: `GITHUB_DISPATCH_TOKEN` secret on this Worker
 *   2) Relay:  `STUDIO_BRIDGE_KEY` secret calling `https://p2media-studio.pages.dev/api/cron-dispatch`
 */

export function resolveCronJob(cronExpr, scheduledTimeMs = null) {
  const expr = String(cronExpr || '').trim();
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
        type: 'github_workflow',
        workflow: 'creator_os_morning_briefing.yml',
        inputs: { channel_id: 'tamanina_space', slot: '10:15_morning_briefing' },
      };
    case '0 14 * * *':
    case '0 16 * * *':
      return {
        label: '04:00_PM_CAIRO_SHORT_1_RENDER_FOR_PUBLISH_AT',
        type: 'github_workflow',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'tamanina_space', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    case '0 17 * * *':
    case '0 19 * * *':
      return {
        label: '07:00_PM_CAIRO_SHORT_2_RENDER_FOR_PUBLISH_AT',
        type: 'github_workflow',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'tamanina_space', format: 'short', dialect: 'egyptian', tts_engine: 'gemini', publish_youtube: 'true' },
      };
    case '0 21 * * *':
      return {
        label: '11:00_PM_CAIRO_EOD_FOUNDER_REPORT',
        type: 'pages_api',
        path: '/api/company-ops',
        body: { action: 'evening_founder_report', channel_id: 'tamanina_space', send_telegram: true },
      };
    default:
      return null;
  }
}

async function dispatchJob(env, cronExpr, job) {
  if (job?.type === 'pages_api') {
    const bridgeKey = String(env?.STUDIO_BRIDGE_KEY || '').trim();
    if (!bridgeKey) {
      return { mode: 'unconfigured', ok: false, status: 500, error: 'STUDIO_BRIDGE_KEY required for /api/company-ops EOD Founder Report' };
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
        crons: ['15 8,14,17,21 * * * (10:15 AM Post-Reset Council / 16:15 & 19:15 Render / 23:15 Tarek EOD Report — 1 Free Cron Slot)'],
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
    // Dynamic Multi-Channel Discovery: read all channels with auto_pilot_enabled=1 directly from D1!
    let activeChannelIds = [baseJob.inputs?.channel_id || baseJob.body?.channel_id || 'tamanina_space'];
    try {
      const baseUrl = String(env?.CREATOR_OS_BASE_URL || 'https://p2media-studio.pages.dev').replace(/\/+$/, '');
      const chResp = await fetch(`${baseUrl}/api/channels`, {
        headers: { 'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (chResp.ok) {
        const chData = await chResp.json();
        const enabled = (chData?.channels || [])
          .filter((c) => Number(c?.auto_pilot_enabled) === 1 && String(c?.id || '').trim())
          .map((c) => String(c.id).trim());
        if (enabled.length > 0) activeChannelIds = enabled.slice(0, 5);
      }
    } catch (_) {}

    for (const chId of activeChannelIds) {
      const job = baseJob.type === 'pages_api'
        ? { ...baseJob, body: { ...(baseJob.body || {}), channel_id: chId } }
        : { ...baseJob, inputs: { ...(baseJob.inputs || {}), channel_id: chId } };
      const res = await dispatchJob(env, controller.cron, job);
      console.log(`[P2MEDIA-CRON] ${job.label} channel=${chId} mode=${res.mode} -> ${job.workflow || job.path} status=${res.status} ok=${res.ok}${res.error ? ` err=${res.error}` : ''}`);
    }
  },
};
