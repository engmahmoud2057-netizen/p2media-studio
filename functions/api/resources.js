// P2Media Live Infrastructure & Quota Self-Diagnostic Engine
// Gives all 13 AI Agents real-time visibility into available APIs, quotas, Free-Tier 429 limits,
// Cloudflare Workers AI Flux capacity, D1 queue state, and AGT-11 QA blocks so they can solve bottlenecks autonomously!
import { cairoNow, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import { getDailyBudgetSummary } from '../_budget-controller.js';
import { getDualIntelligenceStatus } from '../_omega-dual-intelligence.js';

export async function probeLiveCapabilities(env) {
  const probes = {
    cairo_time: cairoNow().iso,
    gemini_text_vision: { status: 'missing_key', model: 'gemini-4-hydrogen', cost: '0_egp' },
    gemini_tts_voices: { status: env?.GEMINI_API_KEY ? 'ready' : 'missing_key', model: 'gemini-3.8-flash-tts', cost: '0_egp' },
    gemini_image_api: { status: 'unknown', model: 'gemini-3.1-flash-image' },
    gemini_omni_video_api: { status: 'unknown', model: 'gemini-omni-1.2-flash' },
    cloudflare_flux_images: {
      status: env?.AI ? 'ready_flux2_klein_4b_apache2' : 'binding_missing',
      model: '@cf/black-forest-labs/flux-2-klein-4b (input_image_0..3, fixed 4-step, ~109.6 Neurons/scene = ~82 scenes/day at 90% cap)',
      daily_free_limit: '9,000 Neurons/day safe ceiling (90% of 10,000 free; 1,000 emergency reserve)',
      budget: await getDailyBudgetSummary(env?.DB),
    },
    pixabay_4k_broll: { status: env?.PIXABAY_API_KEY ? 'ready_free' : 'studio_runner_only' },
    groq_free_api: { status: env?.GROQ_API_KEY ? 'ready_1000_rpd_free' : 'optional_not_set', model: 'openai/gpt-oss-120b + whisper-large-v3-turbo', cost: '0_egp' },
    sandbase_free_api: { status: env?.SANDBASE_API_KEY ? 'configured_unverified' : 'optional_not_set', model: 'deepseek/deepseek-v4.1-flash:free', cost: 'unverified', api_key_spend_cap_usd: null },
    openrouter_free_api: { status: env?.OPENROUTER_API_KEY ? 'ready_free' : 'optional_not_set', model: 'meta-llama/llama-3.3-70b-instruct:free', cost: '0_egp' },
    deepseek_v41_flash_free: await getDualIntelligenceStatus(env?.DB || null, env, { includeLiveProbe: false }).catch((e) => ({
      mode: 'disabled',
      release_gate_ready: false,
      release_blockers: ['DUAL_PROBE_ERROR', String(e?.message || e)],
    })),
    youtube_auto_upload: { status: (env?.YOUTUBE_REFRESH_TOKEN && env?.YOUTUBE_CLIENT_ID) ? 'ready' : 'pending_google_mfa_oauth' },
    tiktok_auto_upload: { status: env?.TIKTOK_ACCESS_TOKEN ? 'ready' : 'pending_tiktok_token' },
    telegram_gm_bot: { status: (env?.CREATOR_TELEGRAM_BOT_TOKEN && env?.CREATOR_TELEGRAM_CHAT_ID) ? 'ready' : 'pending_bot_token' },
  };

  if (env?.GEMINI_API_KEY) {
    // 1. Live probe Gemini Image quota (so agents know whether Gemini Image is Tier-1 or Free Tier 429!)
    try {
      const rImg = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
          signal: AbortSignal.timeout(5500),
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: 'tiny test dot' }] }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
        }
      );
      if (rImg.ok) {
        probes.gemini_image_api = { status: 'ready_tier1', model: 'gemini-3.1-flash-image' };
      } else if (rImg.status === 429) {
        probes.gemini_image_api = { status: 'blocked_429_free_tier', model: 'gemini-3.1-flash-image', reason: 'AI Studio API Billing is Free tier (limit 0/day)' };
      } else {
        probes.gemini_image_api = { status: `http_${rImg.status}`, model: 'gemini-3.1-flash-image' };
      }
    } catch (_) {
      probes.gemini_image_api = { status: 'probe_timeout', model: 'gemini-3.1-flash-image' };
    }

    // 2. Gemini Omni 1.2 Flash shares Free Tier 0/day gating unless AI Studio Billing is active
    probes.gemini_omni_video_api = probes.gemini_image_api.status === 'ready_tier1'
      ? { status: 'available_tier1', model: 'gemini-omni-1.2-flash' }
      : { status: 'blocked_429_free_tier', model: 'gemini-omni-1.2-flash', workaround: 'Use Cloudflare Flux + IPD Vision Lip-Sync + 6 Camera Motion Refs (0 EGP)' };

    // 3. Report Gemini 4 Hydrogen primary brain readiness (zero wasted RPD on routine meeting probes!)
    probes.gemini_text_vision = {
      status: 'ready_hydrogen_primary',
      model: 'gemini-4-hydrogen',
      endpoint: '/v1beta/interactions',
      fallback_chain: 'gemini-4-neon -> gemini-3.8-flash -> gemini-3.6-flash',
      cost: '0_egp',
    };
  }

  // Build autonomous zero-cost strategy summary for the 13 AI Agents
  const activeZeroCostStack = [
    'gemini-4-hydrogen (العقل التنفيذي الرئيسي + الكتابة الكوميدية + الإخراج الحر والذاكرة طويلة المدى + Vision فحص الفريمات)',
    'gemini-3.8-flash-tts (4 أصوات بشرية ثابتة: Aoede, Puck, Charon, Leda)',
    (probes.cloudflare_flux_images.status || '').startsWith('ready')
      ? 'Cloudflare Workers AI Flux.2 Dev بالصور المرجعية + Flux.1 Schnell احتياطي مجاناً'
      : 'مكتبة DSLR puppets المحلية',
    'Google Trends RSS (مصر والسعودية لايف) + YouTube Suggest + فحص ليلى الكامل للـ MP4',
  ];

  return {
    probes,
    active_zero_cost_stack: activeZeroCostStack,
    credit_bottlenecks_detected: [
      ...(probes.gemini_image_api.status === 'blocked_429_free_tier'
        ? ['Gemini Image & Omni Video مقفولين على Free tier (429) -> الحل النشط التلقائي: Cloudflare Flux (~100 صورة/يوم مجاناً) + IPD Lip-Sync']
        : []),
    ],
  };
}

export async function onRequestGet({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  const url = new URL(request.url);
  const diag = await probeLiveCapabilities(env);
  let liveHydrogenCheck = null;
  if (url.searchParams.get('probe_live') === '1' && env?.GEMINI_API_KEY) {
    const t0 = Date.now();
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY, 'Api-Revision': '2026-05-20' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ model: 'gemini-4-hydrogen', input: 'رد بكلمة واحدة: جاهز', generation_config: { temperature: 0.1, max_output_tokens: 128, thinking_level: 'low' } }),
      });
      const txt = await r.text().catch(() => '');
      liveHydrogenCheck = { model: 'gemini-4-hydrogen', status: r.status, ok: r.ok, ms: Date.now() - t0, preview: txt.slice(0, 260) };
    } catch (e) {
      liveHydrogenCheck = { model: 'gemini-4-hydrogen', ok: false, error: String(e?.message || e) };
    }
  }
  let dbStats = null;
  if (env?.DB) {
    const counts = await env.DB.prepare(
      `SELECT
        COUNT(*) as total_episodes,
        SUM(CASE WHEN publish_status = 'ypp_approved_ready_to_render' THEN 1 ELSE 0 END) as ready_queue,
        SUM(CASE WHEN publish_status = 'qa_blocked_needs_fix' THEN 1 ELSE 0 END) as qa_blocked,
        SUM(CASE WHEN publish_status = 'rendered_artifact_ready' THEN 1 ELSE 0 END) as rendered_ok
       FROM creator_episodes`
    ).first().catch(() => null);
    dbStats = counts;
  }
  return jsonResponse(200, { ok: true, ...diag, ...(liveHydrogenCheck ? { live_hydrogen_check: liveHydrogenCheck } : {}), db_queue: dbStats });
}
