// Resource reporting is passive: credentials and policy ceilings do not prove
// provider availability, billing status or actual remaining quota.
import { cairoNow, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import { getDualIntelligenceStatus } from '../_omega-dual-intelligence.js';

const configured = (value, missing = 'missing_key') => ({
  status: value ? 'configured_unverified' : missing,
  provider_quota: null,
  cost: 'unverified',
});

async function readLocalFluxBudget(db) {
  const day = new Date().toISOString().slice(0, 10);
  const provider = 'cloudflare_workers_ai';
  const row = await (db?.prepare(
    'SELECT ceiling_neurons, used_neurons, reserved_neurons FROM creator_budget_daily WHERE day_utc = ? AND provider = ?',
  ).bind(day, provider).first().catch(() => null) ?? null);
  const isCounter = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  if (!row || ![row.ceiling_neurons, row.used_neurons, row.reserved_neurons].every(isCounter)) {
    return { status: 'LOCAL_LEDGER_UNAVAILABLE', day_utc: day, remaining_neurons: null };
  }
  return {
    status: 'LOCAL_LEDGER_ONLY', day_utc: day, local_ceiling_neurons: row.ceiling_neurons,
    used_neurons: row.used_neurons, reserved_neurons: row.reserved_neurons,
    remaining_neurons: Math.max(0, row.ceiling_neurons - row.used_neurons - row.reserved_neurons),
  };
}

export async function probeLiveCapabilities(env) {
  const budget = await readLocalFluxBudget(env?.DB);
  const probes = {
    cairo_time: cairoNow().iso,
    gemini_text_vision: configured(env?.GEMINI_API_KEY),
    gemini_tts_voices: configured(env?.GEMINI_API_KEY),
    gemini_image_api: configured(env?.GEMINI_API_KEY),
    gemini_omni_video_api: configured(env?.GEMINI_API_KEY),
    cloudflare_flux_images: { ...configured(env?.AI, 'binding_missing'), budget },
    pixabay_4k_broll: configured(env?.PIXABAY_API_KEY, 'studio_runner_only'),
    groq_free_api: configured(env?.GROQ_API_KEY, 'optional_not_set'),
    sandbase_free_api: configured(env?.SANDBASE_API_KEY, 'optional_not_set'),
    openrouter_free_api: configured(env?.OPENROUTER_API_KEY, 'optional_not_set'),
    deepseek_v41_flash_free: await getDualIntelligenceStatus(null, env, { includeLiveProbe: false }).catch(() => ({
      mode: 'unverified', release_gate_ready: false, release_blockers: ['DIAGNOSTIC_UNAVAILABLE'],
    })),
    youtube_auto_upload: configured(env?.YOUTUBE_REFRESH_TOKEN && env?.YOUTUBE_CLIENT_ID, 'oauth_not_configured'),
    tiktok_auto_upload: configured(env?.TIKTOK_ACCESS_TOKEN),
    telegram_gm_bot: configured(env?.CREATOR_TELEGRAM_BOT_TOKEN && env?.CREATOR_TELEGRAM_CHAT_ID),
  };
  return { probes, provider_probe_executed: false, active_zero_cost_stack: [], credit_bottlenecks_detected: [] };
}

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
