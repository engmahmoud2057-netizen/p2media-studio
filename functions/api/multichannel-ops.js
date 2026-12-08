/**
 * P2Media Studio — Phase 5 Authenticated Multi-Channel Intelligence & Resource Orchestration Endpoint
 * GET  /api/multichannel-ops?channel_id=zozo_crew
 * POST /api/multichannel-ops { action: "reserve_resource" | "reconcile_resource" | "release_resource" | "checkpoint_job" | "recover_paused_jobs" | "multi_channel_daily_report" }
 */
import { isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import {
  CENTRAL_PROVIDER_POOLS,
  enqueueOrCheckpointProductionJob,
  ensureMultiChannelTables,
  generateMultiChannelDailyFounderReport,
  loadChannelContextEnvelope,
  reconcileChannelResourceReservation,
  recoverPausedChannelJobs,
  releaseChannelResourceReservation,
  reserveChannelResourceAtomic,
} from '../_multichannel-intelligence.js';
import { redactSecretsFromObject } from '../_resource-manager.js';

export async function onRequest({ request, env }) {
  if (!(await isStrictFounderAuthorized(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized: strict founder authentication required (configure STUDIO_BRIDGE_KEY or FOUNDER_AUTH_TOKEN on Pages)' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { ok: false, detail: 'D1 database binding missing' });
  await ensureMultiChannelTables(db);

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    try {
      const envelope = await loadChannelContextEnvelope(db, channelId);
      return jsonResponse(200, {
        ok: true,
        context_envelope: envelope,
        central_provider_pools: CENTRAL_PROVIDER_POOLS,
      });
    } catch (err) {
      const msg = redactSecretsFromObject(String(err?.message || err));
      return jsonResponse(/CONTAMINATION/i.test(msg) ? 409 : 404, { ok: false, error: msg });
    }
  }

  if (request.method !== 'POST') return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || '').trim().toLowerCase();

  try {
    if (action === 'reserve_resource') {
      const res = await reserveChannelResourceAtomic(db, {
        channelId: body?.channel_id,
        resourceType: body?.resource_type,
        unitsRequested: body?.units_requested,
        purposeAr: body?.purpose_ar,
        episodeId: body?.episode_id,
        productionEngine: body?.production_engine,
      });
      return jsonResponse(res.granted ? 200 : 429, { ok: res.granted, ...res });
    }
    if (action === 'reconcile_resource') {
      const res = await reconcileChannelResourceReservation(db, {
        reservationId: body?.reservation_id,
        actualUnitsConsumed: body?.actual_units_consumed,
      });
      return jsonResponse(200, { ok: true, ...res });
    }
    if (action === 'release_resource') {
      const res = await releaseChannelResourceReservation(db, { reservationId: body?.reservation_id });
      return jsonResponse(200, { ok: true, ...res });
    }
    if (action === 'checkpoint_job') {
      const res = await enqueueOrCheckpointProductionJob(db, {
        jobId: body?.job_id,
        channelId: body?.channel_id,
        episodeId: body?.episode_id,
        productionEngine: body?.production_engine,
        stage: body?.stage,
        checkpoint: body?.checkpoint,
        pauseReasonAr: body?.pause_reason_ar,
      });
      return jsonResponse(200, { ok: true, job: res });
    }
    if (action === 'recover_paused_jobs') {
      const res = await recoverPausedChannelJobs(db, { channelId: body?.channel_id || '' });
      return jsonResponse(200, res);
    }
    if (action === 'multi_channel_daily_report') {
      const res = await generateMultiChannelDailyFounderReport(env, { sendTelegram: Boolean(body?.send_telegram) });
      return jsonResponse(200, res);
    }
    return jsonResponse(400, { ok: false, detail: `Unsupported action: ${action}` });
  } catch (err) {
    return jsonResponse(400, { ok: false, error: redactSecretsFromObject(String(err?.message || err)) });
  }
}
