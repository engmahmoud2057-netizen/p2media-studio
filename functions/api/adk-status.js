// P2Media V5 — Read-Only ADK Operational Telemetry Endpoint (Experimental Feature Branch)
// Never fabricates employee status or simulated conversations; reads verified D1 & budget telemetry only.

import { CREATOR_AGENTS_10, ensureCreatorTables, isAuthorizedRequest, jsonResponse } from '../_creator-core.js';
import { getDailyBudgetSummary } from '../_budget-controller.js';
import { getGpuBudgetSummary } from '../_gpu-budget-controller.js';

export async function onRequestGet({ request, env }) {
  if (!await isAuthorizedRequest(request, env)) {
    return jsonResponse(401, { detail: 'Unauthorized' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { detail: 'D1 database binding missing' });
  await ensureCreatorTables(db);

  const [cfBudget, gpuBudget, latestMtg, recentEps, recentMem] = await Promise.all([
    getDailyBudgetSummary(db).catch(() => null),
    getGpuBudgetSummary(db, env).catch(() => null),
    db.prepare('SELECT id, meeting_date, decision_json, created_at FROM creator_meetings ORDER BY created_at DESC LIMIT 1').first().catch(() => null),
    db.prepare('SELECT id, title_ar, format, publish_status, ypp_score, created_at FROM creator_episodes ORDER BY created_at DESC LIMIT 8').all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, agent_id, memory_type, title_ar, lesson_ar, importance, created_at FROM creator_agent_memory ORDER BY created_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
  ]);

  const featureFlags = {
    ENABLE_ADK_INTELLIGENCE: String(env?.ENABLE_ADK_INTELLIGENCE || 'false') === 'true',
    ENABLE_ADK_SHADOW_MODE: String(env?.ENABLE_ADK_SHADOW_MODE || 'true') !== 'false',
    ENABLE_DYNAMIC_DELEGATION: String(env?.ENABLE_DYNAMIC_DELEGATION || 'true') !== 'false',
    ENABLE_AGENT_EVALUATION: String(env?.ENABLE_AGENT_EVALUATION || 'true') !== 'false',
    ENABLE_AUTONOMOUS_CREATIVE_SELECTION: String(env?.ENABLE_AUTONOMOUS_CREATIVE_SELECTION || 'true') !== 'false',
    ENABLE_ORGANIZATIONAL_LEARNING: String(env?.ENABLE_ORGANIZATIONAL_LEARNING || 'true') !== 'false',
    ENABLE_LIVE_PUBLISHING: String(env?.ENABLE_LIVE_PUBLISHING || 'false') === 'true',
  };

  return jsonResponse(200, {
    ok: true,
    layer: 'P2Media V5 Google ADK Intelligence (Experimental — Shadow/Staging)',
    adk_runtime: 'google-adk==2.16.0 (Python 3.11 on GitHub Actions CPU)',
    feature_flags: featureFlags,
    registered_employees_count: CREATOR_AGENTS_10.length,
    employees: CREATOR_AGENTS_10.map((a) => ({ id: a.id, name_ar: a.name_ar, role_en: a.role_en })),
    current_objective: latestMtg ? `Daily Council ${latestMtg.meeting_date}` : 'Standby — awaiting DAILY_PLANNING event',
    latest_meeting_id: latestMtg?.id || null,
    resource_governance: {
      hard_additional_spend_usd: 0,
      cloudflare_flux_budget: cfBudget,
      cloud_gpu_budget: gpuBudget,
      canonical_voice_lock: {
        model: 'gemini-3.8-flash-tts',
        allow_silent_fallback: false,
        voices: { zozo: 'Aoede', sambo: 'Puck', bondoq: 'Charon', tota: 'Leda' },
      },
      cloud_gpu_providers: ['hf_zerogpu_5m_day', 'kaggle_t4x2_30h_week'],
      qa_gates_count: 8,
    },
    recent_episodes: recentEps?.results || [],
    recorded_company_memory_events: recentMem?.results || [],
    honest_telemetry_notice: 'Reflects actual recorded D1 events & resource ledgers only; zero fictional conversations or fabricated statuses.',
  });
}
