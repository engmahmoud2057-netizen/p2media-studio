/**
 * P2Media Clean Architecture — Authenticated OMEGA Control Plane HTTP Controller
 * ===============================================================================
 * Thin HTTP dispatcher enforcing strict Founder auth, preview isolation, and arena checkpointing
 * while delegating every view & action family to dedicated Application routers:
 *   - functions/_application/control/control-get-views.js
 *   - functions/_application/control/control-ops-actions.js
 *   - functions/_application/control/control-arena-actions.js
 *   - functions/_application/control/control-telegram-verification-actions.js
 *   - functions/_application/control/control-cognitive-audit-actions.js
 *   - functions/_application/control/control-forge-and-preview-actions.js
 */

import { checkpointArena } from "../_omega-arena-journal.js";
import { hydrateEnvConfig } from "../_omega-env-config.js";
import { isStrictFounderAuthorized, jsonResponse } from "../_creator-core.js";
import { createCorrelationId, inspectPreviewIsolation } from "../_omega-foundation.js";
import { handleOmegaControlGet } from "../_application/control/control-get-views.js";
import { handleOmegaControlOpsAction } from "../_application/control/control-ops-actions.js";
import { handleOmegaControlArenaAction } from "../_application/control/control-arena-actions.js";
import { handleOmegaControlTelegramVerificationAction } from "../_application/control/control-telegram-verification-actions.js";
import { handleOmegaControlCognitiveAuditAction } from "../_application/control/control-cognitive-audit-actions.js";
import { handleOmegaControlForgeAndPreviewAction } from "../_application/control/control-forge-and-preview-actions.js";

async function dispatchSecondaryControlAction(action, env, body) {
  return (
    (await handleOmegaControlArenaAction({ env, body, action }))
    || (await handleOmegaControlTelegramVerificationAction({ env, body, action }))
    || (await handleOmegaControlCognitiveAuditAction({ env, body, action }))
    || (await handleOmegaControlForgeAndPreviewAction({ env, body, action }))
    || jsonResponse(400, { ok: false, error: `Unsupported omega-control action: ${action || "missing"}` })
  );
}

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, {
      ok: false,
      error: "Unauthorized: strict founder/bridge authentication required (configure STUDIO_BRIDGE_KEY or FOUNDER_AUTH_TOKEN)",
    });
  }

  if (request.method === "GET") {
    return handleOmegaControlGet({ request, env });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { ok: false, error: "Method not allowed" });
  }
  const previewGate = inspectPreviewIsolation(env);
  if (previewGate.unsafe_shared_preview) {
    return jsonResponse(403, { ok: false, code: "UNSAFE_SHARED_PREVIEW_BLOCKED", preview_isolation: previewGate });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "").trim().toLowerCase();
  const actor = String(body.actor || "founder_authenticated").trim().slice(0, 80);
  const correlationId = String(body.correlation_id || createCorrelationId("OMG-CTL")).trim();

  const opsRes = await handleOmegaControlOpsAction({ request, env, body, action, actor, correlationId });
  if (opsRes) return opsRes;

  if (body.checkpoint_id && action.startsWith("arena_")) {
    if (!/^[a-f0-9]{64}$/.test(body.checkpoint_id) || !env.ARENA_DB || env.ARENA_DB === env.DB ||
        (await env.ARENA_DB.prepare("SELECT purpose FROM arena_isolation WHERE id=1").first())?.purpose !== "p2media-public-arena") {
      return jsonResponse(409, { ok: false, code: "INVALID_ARENA_CHECKPOINT" });
    }
    return checkpointArena(env.ARENA_DB, body.checkpoint_id, body, () => dispatchSecondaryControlAction(action, env, body));
  }
  return dispatchSecondaryControlAction(action, env, body);
}
