// Resource reporting is passive: credentials and policy ceilings do not prove
// provider availability, billing status or actual remaining quota.
import { isAuthorizedRequest, jsonResponse } from "../_creator-core.js";
import { probeLiveCapabilities } from "../_infrastructure/providers/live-capabilities-probe.js";

export { probeLiveCapabilities };

export async function onRequestGet({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (new URL(request.url).searchParams.get('probe_live') === '1') {
    return jsonResponse(409, { ok: false, code: 'LIVE_PROBE_REQUIRES_GOVERNED_OPERATION' });
  }
  const diag = await probeLiveCapabilities(env);
  const dbStats = await (env?.DB?.prepare(`SELECT COUNT(*) AS total_episodes,
    COUNT(CASE WHEN publish_status = 'ypp_approved_ready_to_render' THEN 1 END) AS ready_queue,
    COUNT(CASE WHEN publish_status = 'qa_blocked_needs_fix' THEN 1 END) AS qa_blocked,
    COUNT(CASE WHEN publish_status = 'rendered_artifact_ready' THEN 1 END) AS rendered_ok
    FROM creator_episodes`).first().catch(() => null) ?? null);
  return jsonResponse(200, { ok: true, ...diag, db_queue: dbStats });
}
