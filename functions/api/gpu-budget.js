// P2Motion V3 Cloud GPU Resource Manager API (AGT-01 كريم)
// GET  /api/gpu-budget  -> Live monthly Modal credit accounting ($25 ceiling / $5 reserve) + HF ZeroGPU daily quota
// POST /api/gpu-budget  -> Atomic reserve / reconcile called by GitHub Actions studio runners
import { isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import {
  estimateModalJobCostUsd,
  getGpuBudgetSummary,
  reconcileGpuBudget,
  reserveGpuBudget,
} from '../_gpu-budget-controller.js';

export async function onRequest({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) {
    return jsonResponse(401, { detail: 'Unauthorized' });
  }

  if (request.method === 'GET') {
    const summary = await getGpuBudgetSummary(env?.DB, env);
    return jsonResponse(200, {
      ok: true,
      ...summary,
      sample_cost_estimates: {
        L4_4s_clip: estimateModalJobCostUsd({ gpuType: 'L4', estimatedInferenceSec: 38, coldStartSec: 12 }),
        A10_4s_clip: estimateModalJobCostUsd({ gpuType: 'A10', estimatedInferenceSec: 32, coldStartSec: 12 }),
        L40S_animate14b_clip: estimateModalJobCostUsd({ gpuType: 'L40S', estimatedInferenceSec: 55, coldStartSec: 18 }),
        A100_40GB_clip: estimateModalJobCostUsd({ gpuType: 'A100-40GB', estimatedInferenceSec: 28, coldStartSec: 15 }),
      },
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { detail: 'Method not allowed' });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body.action || 'reserve').trim();

  if (action === 'reserve') {
    const res = await reserveGpuBudget(env?.DB, env, {
      provider: String(body.provider || 'auto'),
      gpuType: String(body.gpu_type || 'L4'),
      model: String(body.model || 'Wan-AI/Wan2.2-TI2V-5B'),
      estimatedInferenceSec: Number(body.estimated_inference_sec || 38),
      coldStartSec: Number(body.cold_start_sec || 15),
      episodeId: String(body.episode_id || ''),
      sceneIndex: Number(body.scene_index ?? -1),
      isRetry: Boolean(body.is_retry),
    });
    return jsonResponse(res.ok ? 200 : 429, res);
  }

  if (action === 'reconcile') {
    const res = await reconcileGpuBudget(env?.DB, {
      reservationId: String(body.reservation_id || ''),
      actualAmount: body.actual_amount != null ? Number(body.actual_amount) : null,
      succeeded: body.succeeded !== false,
      note: String(body.note || ''),
    });
    return jsonResponse(200, res);
  }

  return jsonResponse(400, { detail: 'Unsupported action (expected reserve or reconcile)' });
}
