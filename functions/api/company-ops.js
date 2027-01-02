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
      releaseLanesDispatched: body?.release_lanes_dispatched === true,
    });
    return jsonResponse(res.ok ? 200 : 503, res);
  }

  if (action === 'production_release_lane') {
    const { releaseFastTrackZeroOutputEpisode } = await import('./episodes.js');
    const { runProductionReleaseLane } = await import('../_application/institution/production-release-lane-use-case.js');
    const res = await runProductionReleaseLane(env, {
      lane: String(body?.lane || ''),
      channelId: String(body?.channel_id || 'tamanina_space'),
      releaseWorkdayFn: releaseEpisodesFromCompletedWorkday,
      conveneMeetingFn: conveneChannelExecutiveMeeting,
      fastTrackRescueFn: releaseFastTrackZeroOutputEpisode,
    });
    return jsonResponse(res.ok ? 200 : res.status === 'UNKNOWN_RELEASE_LANE' ? 400 : 503, res);
  }

  if (action === 'founder_exception_workday_release') {
    const targetChannel = String(body?.channel_id || 'tamanina_space').trim();
    const baseSlot = String(body?.base_slot || 'primary').trim();
    const exceptionId = String(body?.exception_id || '').trim();
    if (targetChannel !== 'tamanina_space' || !['primary', 'secondary'].includes(baseSlot) || !/^[A-Za-z0-9_-]{3,32}$/.test(exceptionId)) {
      return jsonResponse(400, { ok: false, status: 'INVALID_FOUNDER_EXCEPTION_PARAMS' });
    }
    const reasonAr = String(body?.reason_ar || 'إطلاق استثنائي معتمد صراحةً من المؤسس').trim().slice(0, 240);
    await db.prepare(
      `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
       VALUES (?, 'founder', 'founder_exception_workday_release', ?, ?, 'REQUESTED', ?, ?)`
    ).bind(
      crypto.randomUUID(),
      targetChannel,
      `EXC-${exceptionId}`,
      JSON.stringify({ base_slot: baseSlot, exception_id: exceptionId, reason_ar: reasonAr }),
      new Date().toISOString(),
    ).run().catch(() => {});

    const release = await releaseEpisodesFromCompletedWorkday(env, {
      channelId: targetChannel,
      workdayId: String(body?.workday_id || ''),
      workdayDate: typeof body?.workday_date === 'string' ? body.workday_date : null,
      slots: [baseSlot],
      founderException: { exceptionId },
    });

    const readyEp = (release?.released || []).find((r) =>
      r?.episode_id && ['ypp_approved_ready_to_render', 'remediated_ready_to_rerender'].includes(r?.publish_status)
    );
    let studioDispatch = null;
    if (body?.dispatch_studio === true && readyEp?.episode_id) {
      const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
      if (!ghToken) {
        studioDispatch = { dispatched: false, reason: 'GITHUB_DISPATCH_TOKEN_MISSING', episode_id: readyEp.episode_id };
      } else {
        try {
          const runsResp = await fetch(
            'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/runs?per_page=5',
            {
              headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json', 'User-Agent': 'P2Media-Founder-Exception/1.0' },
              signal: AbortSignal.timeout(8000),
            },
          );
          const runsData = runsResp?.ok ? await runsResp.json().catch(() => null) : null;
          const activeRun = (Array.isArray(runsData?.workflow_runs) ? runsData.workflow_runs : [])
            .find((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r?.status));
          if (!runsResp?.ok) {
            studioDispatch = { dispatched: false, reason: `GITHUB_CHECK_HTTP_${runsResp?.status || 0}`, episode_id: readyEp.episode_id };
          } else if (activeRun) {
            studioDispatch = { dispatched: false, reason: 'STUDIO_ALREADY_RUNNING', run_id: activeRun.id, episode_id: readyEp.episode_id };
          } else {
            const disp = await fetch(
              'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${ghToken}`,
                  Accept: 'application/vnd.github+json',
                  'Content-Type': 'application/json',
                  'User-Agent': 'P2Media-Founder-Exception/1.0',
                },
                signal: AbortSignal.timeout(8000),
                body: JSON.stringify({
                  ref: String(env?.GITHUB_WORKFLOW_REF || 'main').trim() || 'main',
                  inputs: {
                    channel_id: targetChannel,
                    episode_id: readyEp.episode_id,
                    format: 'short',
                    dialect: 'egyptian',
                    tts_engine: 'gemini',
                    publish_youtube: body?.publish_youtube === false ? 'false' : 'true',
                  },
                }),
              },
            );
            studioDispatch = {
              dispatched: Boolean(disp?.ok || disp?.status === 204),
              http_status: disp?.status || 0,
              episode_id: readyEp.episode_id,
              publish_youtube: body?.publish_youtube !== false,
            };
          }
        } catch (err) {
          studioDispatch = { dispatched: false, reason: String(err?.message || 'STUDIO_DISPATCH_ERROR').slice(0, 120), episode_id: readyEp.episode_id };
        }
      }
    }
    return jsonResponse(release?.ok ? 200 : (release?.retryable ? 503 : 409), {
      ok: Boolean(release?.ok),
      exception_id: exceptionId,
      base_slot: baseSlot,
      release,
      ...(studioDispatch ? { studio_dispatch: studioDispatch } : {}),
    });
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
