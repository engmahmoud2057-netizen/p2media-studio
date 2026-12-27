/**
 * P2Media Clean Architecture — OMEGA Control GET Views Router (Application)
 * =====================================================================
 */

import {
  cairoNow,
  jsonResponse,
} from '../../_creator-core.js';
import {
  assertOmegaContractInvariants,
  ensureOmegaTables,
  getOmegaBudgetSummary,
  getOmegaControlState,
  inspectPreviewIsolation,
  OMEGA_CONTRACT_POLICY,
  resolveOmegaFeatureFlags,
} from '../../_omega-foundation.js';
import {
  buildCompactFounderIntelligenceFeed,
} from '../../_omega-telegram-executive.js';
import {
  buildEmployeeIntelligenceProfiles,
  buildEvolutionMonitoringDashboardPayload,
  truthfulOmegaStatus,
} from '../../_omega-continuous-assurance.js';
import {
  summarize24hShadowWindow,
} from '../../_omega-shadow-observer.js';
import {
  getDualIntelligenceStatus,
  runContinuousDeepSeekProviderDiscovery,
} from '../../_omega-dual-intelligence.js';
import {
  auditAllOmegaFeatureFlags,
  getOmegaActivationState,
} from '../../_omega-live-orchestrator.js';

export async function handleOmegaControlGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse(503, { ok: false, error: 'D1 database binding missing' });
  }
  if (request.method==='POST' && new URL(request.url).searchParams.get('view')==='studio_integrity') {
    const {runIntegrity}=await import("../../_studio-proof.js");
    const body=await request.json().catch(()=>null);
    return jsonResponse(200,await runIntegrity(env,body));
  }
  if (request.method==='GET' && new URL(request.url).searchParams.get('view')==='production_priority') {
    const now=cairoNow();
    const row=await env.DB.prepare(`SELECT
      EXISTS(SELECT 1 FROM omega_idempotency_keys WHERE channel_id='tamanina_space'
        AND ((scope='founder_live_workday' AND status IN ('QUEUED','COUNCIL_CLAIMED','JOB_ASSIGNED','WORKER_CLAIMED','WAITING_RETRY')
          AND (json_extract(response_json,'$.date')=? OR json_extract(response_json,'$.state')='WAITING_RETRY'))
        OR (scope='public_youtube_council_decision' AND status='FAILED' AND json_extract(response_json,'$.state')='WAITING_RETRY'
          AND idempotency_key='council-public:tamanina_space:'||?))) OR
      EXISTS(SELECT 1 FROM omega_tasks WHERE status IN ('RUNNING','CLAIMED','QUEUED','WAITING_RETRY','IN_PROGRESS')
        OR (status='PENDING' AND (json_extract(checkpoint_json,'$.deferred.state')='WAITING_RETRY'
          OR datetime(updated_at)>=datetime('now','-24 hours')))) OR
      EXISTS(SELECT 1 FROM omega_provider_health WHERE provider IN ('sandbase','deepseek_free')
        AND julianday(cooldown_until)>julianday('now')) OR
      EXISTS(SELECT 1 FROM omega_execution_traces WHERE fallback_reason LIKE '%SANDBASE_HTTP_503%'
        AND datetime(created_at)>datetime('now','-5 minutes')) OR
      EXISTS(SELECT 1 FROM omega_resource_reservations WHERE status='RESERVED'
        AND datetime(created_at)>datetime('now','-5 minutes')) AS busy`).bind(now.date,now.date).first();
    const time=now.iso.slice(11,16);
    const window=[['10:10','10:45'],['15:55','16:30'],['18:55','19:30']].some(([a,b])=>time>=a&&time<b);
    return Response.json({yield_arena:window||row?.busy!==0},{headers:{'Cache-Control':'no-store'}});
  }
  await ensureOmegaTables(env.DB);

  if (request.method === 'GET') {
    const url = new URL(request.url);
    const channelId = String(url.searchParams.get('channel_id') || '').trim();
    const view = String(url.searchParams.get('view') || '').trim().toLowerCase();
    if (view === 'founder_feed') {
      const feed = await buildCompactFounderIntelligenceFeed(env.DB, env, { channelId: channelId || 'tamanina_space' });
      return jsonResponse(200, feed);
    }
    if (view === 'evolution_dashboard') {
      const period = String(url.searchParams.get('period') || 'daily').trim().toLowerCase();
      const dash = await buildEvolutionMonitoringDashboardPayload(env.DB, env, {
        channelId: channelId || 'tamanina_space',
        period,
      });
      return jsonResponse(200, dash);
    }
    if (view === 'employee_profiles') {
      const prof = await buildEmployeeIntelligenceProfiles(env.DB, {
        env,
        channelId: channelId || 'tamanina_space',
      });
      return jsonResponse(200, prof);
    }
    if (view === 'flag_audit') {
      const ctrl = await getOmegaControlState(env.DB);
      return jsonResponse(200, {
        ok: true,
        kill_switch_active: Boolean(ctrl.kill_switch_active),
        flags: auditAllOmegaFeatureFlags(env, { killSwitchActive: ctrl.kill_switch_active }),
      });
    }
    if (view === 'shadow_summary') {
      const summary = await summarize24hShadowWindow(env.DB, {
        windowId: String(url.searchParams.get('window_id') || 'window_24h_default'),
        channelId: channelId || 'tamanina_space',
      });
      return jsonResponse(200, { ok: true, ...summary });
    }
    if (view === 'dual_intelligence_status') {
      const dual = await getDualIntelligenceStatus(env.DB, env, {
        includeLiveProbe: url.searchParams.get('probe_live') === '1',
      });
      return jsonResponse(200, { ok: true, dual_intelligence: dual });
    }
    if (view === 'provider_discovery') {
      const discovery = await runContinuousDeepSeekProviderDiscovery(env.DB, env, { recordEvidence: false });
      return jsonResponse(200, { ok: true, provider_discovery: discovery });
    }
    if (view === 'tasks') {
      const requestedLimit = Number(url.searchParams.get('limit') || 30);
      const limit = Number.isSafeInteger(requestedLimit) ? Math.min(50, Math.max(1, requestedLimit)) : 30;
      const rows = (await env.DB.prepare(
        channelId
          ? `SELECT id, channel_id, task_type, status, correlation_id, error_msg, created_at, updated_at FROM omega_tasks WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
          : `SELECT id, channel_id, task_type, status, correlation_id, error_msg, created_at, updated_at FROM omega_tasks ORDER BY created_at DESC LIMIT ?`
      ).bind(...(channelId ? [channelId, limit] : [limit])).all().catch(() => null))?.results;
      if (!Array.isArray(rows)) return jsonResponse(503, { ok: false, error: 'Task records unavailable' });
      return jsonResponse(200, { ok: true, count: rows.length, tasks: rows });
    }
    if (view === 'trace_detail') {
      const traceId = String(url.searchParams.get('trace_id') || '').trim();
      if (traceId) {
        const row = await env.DB.prepare(
          `SELECT * FROM omega_execution_traces WHERE execution_id = ? LIMIT 1`
        ).bind(traceId).first().catch(() => null);
        return jsonResponse(row ? 200 : 404, { ok: Boolean(row), trace: row || null });
      }
      const limit = Math.min(20, Math.max(1, Number(url.searchParams.get('limit') || 10)));
      const rows = (await env.DB.prepare(
        channelId
          ? `SELECT * FROM omega_execution_traces WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
          : `SELECT * FROM omega_execution_traces ORDER BY created_at DESC LIMIT ?`
      ).bind(...(channelId ? [channelId, limit] : [limit])).all().catch(() => ({ results: [] })))?.results || [];
      return jsonResponse(200, { ok: true, count: rows.length, traces: rows });
    }
    const ctrl = await getOmegaControlState(env.DB);
    const activationState = await getOmegaActivationState(env.DB, env).catch(() => ({ operating_mode: 'LEGACY' }));
    const effectiveStatus = await truthfulOmegaStatus(env.DB, env);
    const flags = resolveOmegaFeatureFlags(env, { killSwitchActive: ctrl.kill_switch_active });
    const budget = await getOmegaBudgetSummary(env.DB, { channelId });
    const activeLeases = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM omega_execution_leases WHERE status = 'ACTIVE'").first().catch(() => ({ cnt: 0 }));
    const pendingRecon = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM omega_external_reconciliation WHERE status IN ('PENDING_OUTCOME', 'RECONCILIATION_REQUIRED')").first().catch(() => ({ cnt: 0 }));
    return jsonResponse(200, {
      ok: true,
      preview_isolation: inspectPreviewIsolation(env),
      contract: assertOmegaContractInvariants({ env }),
      policy: OMEGA_CONTRACT_POLICY,
      control_state: ctrl,
      activation_state: activationState,
      effective_status: effectiveStatus,
      feature_flags: flags,
      budget_summary: budget,
      active_leases_count: Number(activeLeases?.cnt || 0),
      pending_external_reconciliation_count: Number(pendingRecon?.cnt || 0),
    });
  }
}
