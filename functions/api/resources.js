// P2Media Live Infrastructure & Quota Self-Diagnostic Engine
// Gives all 13 AI Agents real-time visibility into available APIs, quotas, Free-Tier 429 limits,
// Cloudflare Workers AI Flux capacity, D1 queue state, and AGT-11 QA blocks so they can solve bottlenecks autonomously!
import { cairoNow, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';

export async function probeLiveCapabilities(env) {
  const probes = {
    cairo_time: cairoNow().iso,
    gemini_text_vision: { status: 'missing_key', model: 'gemini-4-hydrogen', cost: '0_egp' },
    gemini_tts_voices: { status: env?.GEMINI_API_KEY ? 'ready' : 'missing_key', model: 'gemini-3.8-flash-tts', cost: '0_egp' },
    gemini_image_api: { status: 'unknown', model: 'gemini-3.1-flash-image' },
    gemini_omni_video_api: { status: 'unknown', model: 'gemini-omni-1.2-flash' },
    cloudflare_flux_images: {
      status: env?.AI ? 'ready_flux2_ref_and_schnell' : 'binding_missing',
      model: '@cf/black-forest-labs/flux-2-dev (input_image_0 ref) -> @cf/black-forest-labs/flux-1-schnell',
      daily_free_limit: '10,000 Neurons/day free bucket (automatic fallback on 4006)',
    },
    pixabay_4k_broll: { status: env?.PIXABAY_API_KEY ? 'ready_free' : 'studio_runner_only' },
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

    // 3. Live probe Gemini 4 Hydrogen on Interactions API
    try {
      const rH = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
          'Api-Revision': '2026-05-20',
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          model: 'gemini-4-hydrogen',
          input: 'Reply with OK',
          generation_config: { thinking_level: 'low', max_output_tokens: 64 },
        }),
      });
      if (rH.ok) {
        probes.gemini_text_vision = { status: 'ready_hydrogen_interactions', model: 'gemini-4-hydrogen', cost: '0_egp' };
      } else {
        const errTxt = (await rH.text().catch(() => '')).slice(0, 180);
        probes.gemini_text_vision = { status: `http_${rH.status}`, model: 'gemini-4-hydrogen', detail: errTxt, fallback: 'gemini-3.8-flash / gemini-3.6-flash' };
      }
    } catch (e) {
      probes.gemini_text_vision = { status: 'probe_timeout', model: 'gemini-4-hydrogen', fallback: 'gemini-3.8-flash' };
    }
  }

  // Build autonomous zero-cost strategy summary for the 13 AI Agents
  const activeZeroCostStack = [
    'gemini-4-hydrogen (العقل التنفيذي والإخراج الحر والذاكرة طويلة المدى + Vision فحص الفريمات)',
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
  const diag = await probeLiveCapabilities(env);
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
  return jsonResponse(200, { ok: true, ...diag, db_queue: dbStats });
}
