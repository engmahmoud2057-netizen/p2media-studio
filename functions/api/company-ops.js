/**
 * P2Media Studio V5 — Autonomous Company Operations, Governance & 11:00 PM Cairo Founder Report Endpoint
 * GET  /api/company-ops?channel_id=zozo_crew
 * POST /api/company-ops { action: "evening_founder_report" | "proactive_watchdog" | "propose_initiative" | "record_decision" | "record_employee_memory" }
 */
import { isAuthorizedRequest, isStrictFounderAuthorized, jsonResponse } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { buildDailyFounderIntelligenceBriefAr, loadEmployeeKnowledgeProfile } from '../_omega-founder-daily-brief.js';
import { runCloudflareHeartbeatSweep, syncAutonomousOperationalFreshness } from '../_omega-autonomous-institution.js';
import { releaseEpisodesFromCompletedWorkday } from './episodes.js';
import { conveneChannelExecutiveMeeting } from './meeting.js';
import { sendPrivateFounderAcceptanceReport } from '../_omega-telegram-acceptance-report.js';
import {
  ensureAutonomousCompanyTables,
  loadIndividualEmployeeMemories,
  proposeAutonomousInitiative,
  recordEmployeeDecision,
  recordIndividualEmployeeMemory,
  runEndOfDayCompanyReview,
  runProactiveProblemDetection,
} from '../_autonomous-company.js';

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  const authorize = production ? isStrictFounderAuthorized : isAuthorizedRequest;
  if (!(await authorize(request, env))) {
    return jsonResponse(401, { ok: false, detail: 'Unauthorized' });
  }
  const db = env?.DB;
  if (!db) return jsonResponse(503, { ok: false, detail: 'D1 database binding missing' });
  await ensureAutonomousCompanyTables(db);

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    const [decs, inits, incs, mems] = await Promise.all([
      db.prepare('SELECT * FROM company_decision_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 20').bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM company_initiatives WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM company_incidents_and_accountability WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(channelId).all().catch(() => ({ results: [] })),
      loadIndividualEmployeeMemories(db, { channelId, limit: 20 }),
    ]);
    return jsonResponse(200, {
      ok: true,
      channel_id: channelId,
      decisions: decs.results || [],
      initiatives: inits.results || [],
      incidents_and_accountability: incs.results || [],
      individual_employee_memories: mems,
    });
  }

  if (request.method !== 'POST') return jsonResponse(405, { ok: false, detail: 'Method not allowed' });
  const body = await request.json().catch(() => ({}));
  const channelId = String(body?.channel_id || 'zozo_crew');
  const action = String(body?.action || 'evening_founder_report');

  if (action === 'daily_founder_intelligence_brief') {
    const targetChannel = String(body?.channel_id || 'tamanina_space');
    const brief = await buildDailyFounderIntelligenceBriefAr(env, { channelId: targetChannel });
    if (!brief.ok) return jsonResponse(503, brief);
    let telegramDelivery = null;
    if (body?.send_telegram === true) {
      telegramDelivery = await sendPrivateFounderAcceptanceReport(env, brief.report_ar);
    }
    return jsonResponse(200, { ...brief, ...(telegramDelivery ? { telegram_delivery: telegramDelivery } : {}) });
  }

  if (action === 'employee_knowledge_profile') {
    const targetChannel = String(body?.channel_id || 'tamanina_space');
    const profile = await loadEmployeeKnowledgeProfile(db, {
      channelId: targetChannel,
      employeeId: String(body?.employee_id || 'AGT-01'),
    });
    return jsonResponse(200, { ok: true, channel_id: targetChannel, profile });
  }

  if (action === 'evening_founder_report') {
    if (production && channelId === 'tamanina_space') {
      await syncAutonomousOperationalFreshness(env, {
        channelId,
        maxAgeMinutes: 120,
        runCuriosityAndExperiments: true,
      }).catch(() => null);
    }
    const res = await runEndOfDayCompanyReview(env, {
      channelId,
      sendTelegram: body?.send_telegram !== false,
    });
    return jsonResponse(res.ok ? 200 : 500, res);
  }

  if (action === 'cloudflare_heartbeat_sweep') {
    const targetChannel = String(body?.channel_id || 'tamanina_space');
    const { runQaAutoRemediationSweep, releaseFastTrackZeroOutputEpisode, replenishEvergreenReserveEpisode } = await import('./episodes.js');
    const res = await runCloudflareHeartbeatSweep(env, {
      channelId: targetChannel,
      releaseWorkdayFn: releaseEpisodesFromCompletedWorkday,
      conveneMeetingFn: conveneChannelExecutiveMeeting,
      qaRemediationSweepFn: runQaAutoRemediationSweep,
      fastTrackRescueFn: releaseFastTrackZeroOutputEpisode,
      replenishReserveFn: replenishEvergreenReserveEpisode,
    });
    return jsonResponse(res.ok ? 200 : 503, res);
  }

  if (action === 'proactive_watchdog') {
    const res = await runProactiveProblemDetection(env, { channelId });
    return jsonResponse(200, res);
  }

  if (action === 'propose_initiative') {
    try {
      const res = await proposeAutonomousInitiative(db, {
        channelId,
        proposedByAgentId: body?.proposed_by_agent_id || 'AGT-03',
        titleAr: body?.title_ar || '',
        rationaleAr: body?.rationale_ar || '',
        evidenceBasisAr: body?.evidence_basis_ar || '',
        scopeCategory: body?.scope_category || '',
      });
      return jsonResponse(201, { ok: true, initiative: res });
    } catch (err) {
      return jsonResponse(403, { ok: false, error: String(err.message || err) });
    }
  }

  if (action === 'record_decision') {
    const requested = String(body?.outcome_status || 'RECORDED');
    if (production && !['RECORDED', 'PROPOSED'].includes(requested)) {
      return jsonResponse(409, { ok: false, code: 'DURABLE_EXECUTION_EVIDENCE_REQUIRED' });
    }
    const res = await recordEmployeeDecision(db, {
      channelId,
      employeeId: body?.employee_id || 'AGT-01',
      decisionType: body?.decision_type || 'operational_decision',
      decisionSummaryAr: body?.decision_summary_ar || '',
      rationaleAr: body?.rationale_ar || '',
      evidenceCited: body?.evidence_cited || {},
      memoryIdsApplied: production ? [] : body?.memory_ids_applied || [],
      outcomeStatus: requested,
    });
    return jsonResponse(201, { ok: true, decision: res });
  }

  if (action === 'record_employee_memory') {
    if (production) {
      return jsonResponse(409, { ok: false, code: 'INDEPENDENT_EMPLOYEE_LEARNING_EVIDENCE_REQUIRED' });
    }
    const res = await recordIndividualEmployeeMemory(db, {
      channelId,
      employeeId: body?.employee_id || 'AGT-03',
      lessonAr: body?.lesson_ar || '',
      evidenceSource: body?.evidence_source || '',
    });
    return jsonResponse(201, { ok: true, memory: res });
  }

  return jsonResponse(400, { ok: false, detail: `Unsupported action: ${action}` });
}
