/**
 * P2Media V5 — Exact-Second Free Cloudflare Worker Cron Dispatcher ($0.00)
 * Replaces unreliable GitHub Actions free-tier `on: schedule:` with exact-second
 * Cloudflare Cron Triggers dispatching `workflow_dispatch` on `main`.
 */

async function dispatchGitHubWorkflow(env, workflowFile, inputs = {}) {
  const token = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!token) {
    return { ok: false, status: 500, error: 'GITHUB_DISPATCH_TOKEN secret not set' };
  }
  const owner = String(env?.GITHUB_OWNER || 'engmahmoud2057-netizen').trim();
  const repo = String(env?.GITHUB_REPO || 'p2media-studio').trim();
  const ref = String(env?.GITHUB_REF || 'main').trim();
  const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflowFile}/dispatches`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'P2Media-Cloudflare-Cron-Dispatcher/1.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref, inputs }),
  });
  const body = resp.ok ? '' : (await resp.text().catch(() => '')).slice(0, 300);
  return { ok: resp.ok, status: resp.status, workflow: workflowFile, ref, inputs, error: body || undefined };
}

export function resolveCronJob(cronExpr) {
  switch (String(cronExpr || '').trim()) {
    case '0 7 * * *':
      return {
        label: '09:00_AM_CAIRO_MORNING_COUNCIL',
        workflow: 'creator_os_morning_briefing.yml',
        inputs: { channel_id: 'zozo_crew', send_telegram: 'true' },
      };
    case '0 16 * * *':
      return {
        label: '06:00_PM_CAIRO_SHORT_1',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'zozo_crew', format: 'short', dialect: 'egyptian', publish_youtube: 'true' },
      };
    case '0 19 * * *':
      return {
        label: '09:00_PM_CAIRO_SHORT_2',
        workflow: 'creator_os_studio.yml',
        inputs: { channel_id: 'zozo_crew', format: 'short', dialect: 'egyptian', publish_youtube: 'true' },
      };
    default:
      return null;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health' || url.pathname === '/') {
      return Response.json({
        ok: true,
        service: 'p2media-cron-dispatcher',
        token_configured: Boolean(String(env?.GITHUB_DISPATCH_TOKEN || '').trim()),
        repo: `${env?.GITHUB_OWNER || 'engmahmoud2057-netizen'}/${env?.GITHUB_REPO || 'p2media-studio'}`,
        ref: env?.GITHUB_REF || 'main',
        crons: ['0 7 * * * (09:00 Cairo)', '0 16 * * * (18:00 Cairo)', '0 19 * * * (21:00 Cairo)'],
      });
    }
    return new Response('Not Found', { status: 404 });
  },

  async scheduled(controller, env, ctx) {
    const job = resolveCronJob(controller.cron);
    if (!job) {
      console.log(`[P2MEDIA-CRON] Unknown cron expression: ${controller.cron}`);
      return;
    }
    const res = await dispatchGitHubWorkflow(env, job.workflow, job.inputs);
    console.log(`[P2MEDIA-CRON] ${job.label} -> ${job.workflow} status=${res.status} ok=${res.ok}${res.error ? ` err=${res.error}` : ''}`);
  },
};
