/**
 * P2Media Clean Architecture — Episodes HTTP Route Controller & Backward-Compatible Facade
 * ========================================================================================
 * Thin HTTP controller delegating all domain rules and business orchestration to:
 *   - functions/_domain/media/episode-pure-policies.js
 *   - functions/_domain/media/episode-state-machine.js
 *   - functions/_application/media/*.js
 *   - functions/_infrastructure/d1/episode-state-repository.js
 */

import { validMediaReceipt, reconcileStudioAssignments } from '../_workday-delivery.js';
import { auditStudio, checkBeforeStudio, pullReserve } from '../_studio-reserve.js';
import {
  cairoNow,
  constantTimeEq,
  ensureCreatorTables,
  isAuthorizedRequest,
  jsonResponse,
  recordAgentMemory,
  runYppMonetizationAudit,
} from '../_creator-core.js';
import { conveneChannelExecutiveMeeting } from './meeting.js';
import { getDailyBudgetSummary, transitionEpisodeState } from '../_budget-controller.js';
import { recordEmployeeDecision, recordIndividualEmployeeMemory } from '../_autonomous-company.js';
import { getOmegaActivationState, runEpisodeLifecycleIntelligenceHook } from '../_omega-live-orchestrator.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { recoverAutonomousDailyProductionLifecycle } from '../_omega-autonomous-institution.js';
import {
  checkStudioClaim,
  claimStudioEpisode,
  authorizeStudioUpload,
  completeStudioReceipt,
  reconcileStudioYouTubePublications,
} from '../_studio-atomic-claim.js';
import { deliverInstitutionalTelegramReport } from '../_omega-telegram-executive.js';

import {
  truncateOnWordBoundary,
  sanitizeSpeakerSelfAttribution,
  APPROVED_STUDIO_QA_MODELS,
  hasPassingStudioAvQa,
  extractApprovedAgt08Title,
  extractAgt05DesignSpec,
  carryQaRecheckBudget,
  classifyAndBuildQaRejectionPayload,
} from '../_domain/media/episode-pure-policies.js';
import {
  isProduction,
  productionChannelPaused,
  councilReleaseBlocked,
  resolveLockedEpisodeTitle,
  extractAgt08SeoPackage,
  resolveCollisionFreePublishSchedule,
  enforceTamaninaReligiousModestyGate,
} from '../_application/media/episode-metadata-and-guards.js';
import {
  selfHealEpisodeForYpp,
  roastAndSelectWithKhaled,
  evaluateAndSharpenComedy,
  directEpisodeVisualStoryboard,
  reviewStudioDraft,
} from '../_application/media/creative-polish-use-cases.js';
import { generateEpisodeWithAgents } from '../_application/media/generate-episode-use-case.js';
import {
  rescueSingleEpisodeCtr,
  runAutonomousCtrSweep,
  remediateBlockedEpisodes,
  runQaAutoRemediationSweep,
  clipLongEpisodeToShorts,
  learnFromEpisodeAnalytics,
} from '../_application/media/remediation-and-analytics-use-cases.js';
import { releaseEpisodesFromCompletedWorkday } from '../_application/media/release-workday-episodes.js';
import {
  releaseFastTrackZeroOutputEpisode,
  replenishEvergreenReserveEpisode,
} from '../_application/media/fast-track-and-reserve.js';
import { remakeDailyLongform } from '../_application/media/longform-daily-runs.js';

export {
  truncateOnWordBoundary,
  sanitizeSpeakerSelfAttribution,
  APPROVED_STUDIO_QA_MODELS,
  hasPassingStudioAvQa,
  extractApprovedAgt08Title,
  extractAgt05DesignSpec,
  classifyAndBuildQaRejectionPayload,
  resolveLockedEpisodeTitle,
  extractAgt08SeoPackage,
  resolveCollisionFreePublishSchedule,
  enforceTamaninaReligiousModestyGate,
  selfHealEpisodeForYpp,
  roastAndSelectWithKhaled,
  evaluateAndSharpenComedy,
  directEpisodeVisualStoryboard,
  reviewStudioDraft,
  generateEpisodeWithAgents,
  rescueSingleEpisodeCtr,
  runAutonomousCtrSweep,
  remediateBlockedEpisodes,
  runQaAutoRemediationSweep,
  clipLongEpisodeToShorts,
  learnFromEpisodeAnalytics,
  releaseEpisodesFromCompletedWorkday,
  releaseFastTrackZeroOutputEpisode,
  replenishEvergreenReserveEpisode,
};

export async function onRequest({ request, env: rawEnv }) {
  const env = hydrateEnvConfig(rawEnv);
  if (!await isAuthorizedRequest(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (!env?.DB) return jsonResponse(503, { detail: 'D1 database binding missing' });
  const url = new URL(request.url);
  const body = request.method === 'POST' ? (await request.json().catch(() => null) || {}) : {};
  const wantsStudioClaim = request.method === 'POST' && body.action === 'claim_studio_episode';
  const wantsStudioUpload = request.method === 'POST' && body.action === 'arm_studio_upload';
  const wantsStudioReconcile = request.method === 'POST' && body.action === 'reconcile_studio_youtube';
  const productionStudioWrite = isProduction(env) && request.method === 'POST'
    && ['claim_studio_episode','arm_studio_upload','mark_published','reconcile_studio_youtube','release_from_completed_workday','autonomous_pre_studio_sync'].includes(body.action);
  const studioBridgeValid = Boolean(env.STUDIO_BRIDGE_KEY
    && await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`));
  if (productionStudioWrite && !studioBridgeValid) {
    return jsonResponse(401, { ok: false, status: 'STUDIO_BRIDGE_AUTHORIZATION_REQUIRED' });
  }
  if ((wantsStudioClaim || wantsStudioUpload || wantsStudioReconcile) && (!isProduction(env) || !studioBridgeValid)) {
    return jsonResponse(409, { ok: false, status: 'STUDIO_CLAIM_REQUIRES_PRODUCTION' });
  }
  await ensureCreatorTables(env.DB);
  const studioInput = {
    channelId: typeof body.channel_id === 'string' ? body.channel_id : '',
    episodeId: typeof body.episode_id === 'string' ? body.episode_id : '',
    runId: body.run_id, runAttempt: body.run_attempt, deploySha: body.deploy_sha, claimId: body.claim_id,
  };
  if (body?.action==='studio_youtube_error') {
    if (!studioBridgeValid || !['YT_AUTH_ERROR','YT_QUOTA_EXCEEDED','YT_PUBLISH_BLOCKED'].includes(body.code)
        || !(await checkStudioClaim(env.DB,env,studioInput,{allowUploadArmed:true})).ok)
      return jsonResponse(409,{ok:false,status:'CLAIM_UNVERIFIED'});
    await auditStudio(env.DB,studioInput.channelId,'YT_PUBLISH_ERROR',body.code,studioInput.claimId,
      {episode_id:studioInput.episodeId,run_id:studioInput.runId,code:body.code});
    return jsonResponse(200,{ok:true,status:body.code});
  }
  if (wantsStudioReconcile) {
    const result = await reconcileStudioYouTubePublications(env, {
      channelId: studioInput.channelId, episodeId: studioInput.episodeId || null,
    });
    return jsonResponse(result.ok ? 200 : 409, result);
  }
  if (wantsStudioUpload) {
    if (!hasPassingStudioAvQa(body.qa_report) || !validMediaReceipt(body.qa_report)) {
      return jsonResponse(409, { ok: false, status: 'STUDIO_QA_NOT_APPROVED' });
    }
    const current=await env.DB.prepare('SELECT * FROM creator_episodes WHERE id=? AND channel_id=?').bind(studioInput.episodeId,studioInput.channelId).first();
    if (!current) return jsonResponse(409,{ok:false,status:'STUDIO_EPISODE_UNAVAILABLE'});
    const blocked=await checkBeforeStudio(env.DB,current);
    if (blocked) return jsonResponse(409,{ok:false,status:blocked});
    const outcome = await authorizeStudioUpload(env.DB, env, studioInput);
    return jsonResponse(outcome.ok ? 200 : 409, outcome);
  }

  if (request.method === 'GET' || wantsStudioClaim) {
    const channelId = wantsStudioClaim ? studioInput.channelId : url.searchParams.get('channel_id') || 'zozo_crew';
    if (wantsStudioClaim || url.searchParams.get('next_for_studio') === 'true') {
      const production = isProduction(env);
      if (production) {
        const ch = await env.DB.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?')
          .bind(channelId).first().catch(() => null);
        if (channelId === 'zozo_crew' || Number(ch?.auto_pilot_enabled) !== 1) return jsonResponse(409, productionChannelPaused());
      }
      const requestedId = (wantsStudioClaim ? studioInput.episodeId : String(url.searchParams.get('episode_id') || '')).trim();
      const budgetNow = await getDailyBudgetSummary(env.DB).catch(() => null);
      const canResumePaused = !production && (url.searchParams.get('resume_paused') === 'true' || Number(budgetNow?.remaining_neurons ?? 0) >= 150);
      let row;
      try {
        const eligibleState = `NOT EXISTS (SELECT 1 FROM creator_production_state ps
          WHERE ps.episode_id = e.id AND ps.channel_id = e.channel_id AND ps.state = 'CANCELLED')`
          + (production ? ` AND NULLIF(TRIM(e.youtube_video_id), '') IS NULL
            AND EXISTS (SELECT 1 FROM creator_channels c WHERE c.id = e.channel_id AND c.auto_pilot_enabled = 1)` : '');
        const explicitAllowed = !production ? ''
          : canResumePaused
            ? " AND e.publish_status IN ('paused_quota_resume_pending', 'rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render', 'qa_recheck_pending')"
            : wantsStudioClaim
              ? " AND e.publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render', 'qa_recheck_pending', 'qa_blocked_needs_fix')"
              : " AND e.publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')";
        const reqFmtRaw = String(body.format || url.searchParams.get('format') || '').trim().toLowerCase();
        const reqFmt = (reqFmtRaw === 'short' || reqFmtRaw === 'long') ? reqFmtRaw : '';
        const hasFormatCol = !requestedId
          ? await env.DB.prepare('SELECT format FROM creator_episodes LIMIT 1').first().then(() => true).catch(() => false)
          : false;
        const fmtFilterSql = (hasFormatCol && reqFmt) ? " AND COALESCE(e.format, 'short') = ?" : '';
        const fmtOrderSql = hasFormatCol ? "CASE WHEN COALESCE(e.format, 'short') = 'short' THEN 0 ELSE 1 END ASC, " : '';
        const queueBinds = (hasFormatCol && reqFmt) ? [channelId, reqFmt] : [channelId];
        row = requestedId
          ? await env.DB.prepare(`SELECT e.* FROM creator_episodes e
              WHERE e.id = ? AND e.channel_id = ? AND ${eligibleState}${explicitAllowed} LIMIT 1`).bind(requestedId, channelId).first()
          : await env.DB.prepare(
              canResumePaused
                ? `SELECT e.* FROM creator_episodes e
                   WHERE e.channel_id = ?${fmtFilterSql} AND e.publish_status IN ('paused_quota_resume_pending', 'rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
                     AND ${eligibleState}
                     AND NOT EXISTS (SELECT 1 FROM omega_idempotency_keys k WHERE k.idempotency_key = 'studio-active:' || e.channel_id || ':' || e.id AND k.scope = 'studio_atomic_claim' AND k.status = 'UPLOAD_ARMED')
                   ORDER BY
                     ${fmtOrderSql}
                     EXISTS (SELECT 1 FROM omega_idempotency_keys k WHERE k.idempotency_key = 'studio-active:' || e.channel_id || ':' || e.id AND k.scope = 'studio_atomic_claim' AND k.status = 'IN_PROGRESS') ASC,
                     CASE e.publish_status WHEN 'paused_quota_resume_pending' THEN 0 WHEN 'rendered_artifact_ready' THEN 1 WHEN 'remediated_ready_to_rerender' THEN 2 ELSE 3 END, e.created_at ASC LIMIT 1`
                : `SELECT e.* FROM creator_episodes e
                   WHERE e.channel_id = ?${fmtFilterSql} AND e.publish_status IN ('rendered_artifact_ready', 'remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
                     AND ${eligibleState}
                     AND NOT EXISTS (SELECT 1 FROM omega_idempotency_keys k WHERE k.idempotency_key = 'studio-active:' || e.channel_id || ':' || e.id AND k.scope = 'studio_atomic_claim' AND k.status = 'UPLOAD_ARMED')
                   ORDER BY
                     ${fmtOrderSql}
                     EXISTS (SELECT 1 FROM omega_idempotency_keys k WHERE k.idempotency_key = 'studio-active:' || e.channel_id || ':' || e.id AND k.scope = 'studio_atomic_claim' AND k.status = 'IN_PROGRESS') ASC,
                     CASE e.publish_status WHEN 'rendered_artifact_ready' THEN 0 WHEN 'remediated_ready_to_rerender' THEN 1 ELSE 2 END, e.created_at ASC LIMIT 1`
            ).bind(...queueBinds).first();
      } catch {
        return jsonResponse(503, { ok: false, status: 'STUDIO_QUEUE_READ_UNVERIFIED', retryable: false, episode: null });
      }
      if (!row && requestedId) return jsonResponse(404, { ok: false, status: 'STUDIO_EPISODE_UNAVAILABLE', episode: null });
      const reqFmtForReserve = String(body.format || url.searchParams.get('format') || '').trim().toLowerCase();
      if (!row && wantsStudioClaim && production && reqFmtForReserve === 'long') {
        await auditStudio(env.DB, channelId, 'STUDIO_QUEUE_EMPTY', 'NO_READY_LONGFORM_EPISODE', String(studioInput.runId));
        return jsonResponse(200, { ok: true, status: 'STUDIO_QUEUE_EMPTY', episode: null });
      }
      if (!row && wantsStudioClaim && production) {
        if (studioInput.deploySha!==env.CF_PAGES_COMMIT_SHA || channelId!=='tamanina_space'
            || !/^[1-9]\d{0,19}$/.test(String(studioInput.runId||'')) || !Number.isSafeInteger(studioInput.runAttempt) || studioInput.runAttempt<1) return jsonResponse(409,{ok:false,status:'STUDIO_CLAIM_SCOPE_UNVERIFIED'});
        const fallback=await pullReserve(env.DB,channelId,cairoNow(),async()=>{
          const state=await getOmegaActivationState(env.DB,env,{readOnly:true});
          return state.operating_mode==='LIVE_ADAPTIVE' && !state.kill_switch_active &&
            String(env.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH).trim().toLowerCase()==='true';
        });
        row=fallback.row;
        if (!row) {
          await auditStudio(env.DB,channelId,'STUDIO_QUEUE_EMPTY',fallback.reason,String(studioInput.runId));
          return jsonResponse(200,{ok:true,status:'STUDIO_QUEUE_EMPTY',episode:null,
            ...(fallback.reason==='NO_READY_EPISODE'?{}:{reason:fallback.reason})});
        }
      }
      if (!row) {
        if (isProduction(env)) return jsonResponse(409, councilReleaseBlocked());
        // Full Executive Autonomy: convene fresh daily council if today has none, then generate & self-heal!
        const today = cairoNow().date;
        const todayMtg = await env.DB.prepare(
          'SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(channelId, today).first().catch(() => null);
        const mtgId = todayMtg?.id || (await conveneChannelExecutiveMeeting(env, {
          channelId,
          meetingSlot: 'studio_autonomous_council',
          notifyTelegram: false,
        })).id;
        const fresh = await generateEpisodeWithAgents(env, {
          channelId,
          format: url.searchParams.get('format') || '',
          meetingId: mtgId,
          fastOnDemand: true,
        });
        if (String(fresh?.publish_status || '') === 'quota_wait_retry') {
          return jsonResponse(503, {
            detail: 'QUOTA_WAIT_RETRY: all LLM providers exhausted during on-demand script generation',
            episode: null,
            quota_wait_episode_id: fresh?.id || null,
          });
        }
        return jsonResponse(200, { episode: fresh, generated_on_demand: true, autonomy_mode: 'FULL_EXECUTIVE_AUTONOMY' });
      }
      if (production && !wantsStudioClaim) {
        return jsonResponse(409, { ok: false, status: 'STUDIO_ATOMIC_CLAIM_REQUIRED', episode: null, retryable: false });
      }
      let claim = null;
      if (wantsStudioClaim) {
        const blocked=await checkBeforeStudio(env.DB,row);
        if (blocked) {
          await auditStudio(env.DB,channelId,'STUDIO_GATE_BLOCKED',blocked,row.id);
          if (blocked==='HELD_BY_EXECUTIVE' && !requestedId) return jsonResponse(200,{ok:true,status:'STUDIO_QUEUE_EMPTY',reason:blocked,episode:null});
          return jsonResponse(409,{ok:false,status:blocked,episode:null});
        }
        claim = await claimStudioEpisode(env.DB, env, { ...studioInput, episodeId: row.id, expectedScriptJson: row.script_json,
          keyProof: body.qa_key_proof, explicitEpisode: Boolean(requestedId) });
        if (!claim.ok) return jsonResponse(409, { ...claim, episode: null, retryable: false });
      }
      return jsonResponse(200, {
        ...(claim || {}),
        episode: {
          ...row,
          script: JSON.parse(row.script_json || '{}'),
          seo: JSON.parse(row.seo_json || '{}'),
          ypp_report: JSON.parse(row.ypp_report_json || '{}'),
        },
        generated_on_demand: false,
      });
    }

    const rows = (await env.DB.prepare('SELECT * FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 20').bind(channelId).all()).results || [];
    const episodes = rows.map(({ script_json, seo_json, ypp_report_json, ...r }) => ({
      ...r,
      script: JSON.parse(script_json || '{}'),
      seo: JSON.parse(seo_json || '{}'),
      ypp_report: JSON.parse(ypp_report_json || '{}'),
    }));
    return jsonResponse(200, { channel_id: channelId, episodes });
  }

  if (request.method !== 'POST') return jsonResponse(405, { detail: 'Method not allowed' });
  const action = String(body.action || 'generate');
  const now = cairoNow().iso;

  // Hard Pause Guard: block legacy cron / automated generation & sweeps on paused channels (auto_pilot_enabled=0)
  if (['generate', 'remediate_blocked', 'auto_optimize_ctr'].includes(action) && !body.force_paused_channel) {
    const reqChId = String(body.channel_id || 'zozo_crew');
    const chState = await env.DB.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(reqChId).first().catch(() => null);
    if (chState && Number(chState.auto_pilot_enabled) === 0) {
      return jsonResponse(200, {
        ok: true,
        skipped: true,
        paused: true,
        channel_id: reqChId,
        action,
        reason: 'Channel is paused (auto_pilot_enabled=0) — automated episode action blocked cleanly.',
      });
    }
  }

  if (action === 'autonomous_pre_studio_sync') {
    const continuation = body.trigger_slot === 'production_continuation';
    if (continuation && (!productionStudioWrite || !studioBridgeValid || !/^[a-f0-9]{40}$/.test(body.commit_sha || '')
        || body.commit_sha !== env.CF_PAGES_COMMIT_SHA)) {
      return jsonResponse(409,{ok:false,status:'RECOVERY_RELEASE_MISMATCH'});
    }
    const res = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      triggerSlot: String(body.trigger_slot || 'studio_workflow_preflight'),
      suppressProactiveTelegram: Boolean(body.suppress_proactive_telegram === true),
      releaseWorkdayFn: releaseEpisodesFromCompletedWorkday,
      remediateBlockedFn: remediateBlockedEpisodes,
      conveneMeetingFn: conveneChannelExecutiveMeeting,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'remake_daily_long') {
    const res = await remakeDailyLongform(env.DB, { channelId: String(body.channel_id || ''), day: cairoNow().date });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'release_from_completed_workday') {
    const res = await releaseEpisodesFromCompletedWorkday(env, {
      channelId: String(body.channel_id || 'tamanina_space'),
      workdayId: String(body.workday_id || ''),
      slots: Array.isArray(body.slots) ? body.slots : ['primary', 'secondary'],
    });
    const httpCode = res.ok ? 200 : (res.retryable ? 503 : 409);
    return jsonResponse(httpCode, res);
  }

  if (action === 'generate') {
    const ep = await generateEpisodeWithAgents(env, {
      channelId: String(body.channel_id || 'zozo_crew'),
      topic: String(body.topic || body.topic_ar || ''),
      format: String(body.format || ''),
      dialect: String(body.dialect || ''),
      sceneTheme: String(body.scene_theme || ''),
      slot: String(body.slot || 'primary'),
      meetingId: String(body.meeting_id || ''),
      directiveAr: String(body.directive_ar || ''),
      targetDurationSec: Number(body.target_duration_sec || 0),
      strictHydrogen: Boolean(body.strict_hydrogen),
    });
    if (['COUNCIL_STUDIO_RELEASE_UNVERIFIED', 'STUDIO_CHANNEL_NOT_ACTIVE'].includes(ep?.status)) return jsonResponse(409, ep);
    if (ep?.ok === false) {
      return jsonResponse(503, ep);
    }
    return jsonResponse(201, { status: 'episode_ready', episode: ep });
  }

  if (action === 'clip_long_to_shorts') {
    const res = await clipLongEpisodeToShorts(env, {
      channelId: String(body.channel_id || 'zozo_crew'),
      episodeId: String(body.episode_id || ''),
      maxClips: Number(body.max_clips || 3),
    });
    return jsonResponse(201, { status: 'shorts_clipped', ...res });
  }

  if (action === 'learn_from_analytics') {
    const res = await learnFromEpisodeAnalytics(env, {
      channelId: String(body.channel_id || 'zozo_crew'),
      episodeId: String(body.episode_id || ''),
      windowLabel: String(body.window || '24h'),
      views: Number(body.views || 0),
      ctrPercent: Number(body.ctr_percent || 0),
      avgPctViewed: Number(body.avg_pct_viewed || 0),
      dropOffSceneIdx: Number(body.drop_off_scene_idx || 0),
      topCommentAr: String(body.top_comment_ar || ''),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'audit_ypp') {
    const epId = String(body.episode_id || '');
    const row = await env.DB.prepare('SELECT * FROM creator_episodes WHERE id = ?').bind(epId).first();
    if (!row) return jsonResponse(404, { detail: 'Episode not found' });
    const ch = await env.DB.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(row.channel_id).first();
    const report = runYppMonetizationAudit({
      channel: ch,
      episode: {
        title_ar: row.title_ar,
        hook_ar: row.hook_ar,
        description_ar: row.description_ar,
        format: row.format,
        script: JSON.parse(row.script_json || '{}'),
        seo: JSON.parse(row.seo_json || '{}'),
      },
    });
    await env.DB.prepare('UPDATE creator_episodes SET ypp_score = ?, ypp_verdict = ?, ypp_report_json = ?, updated_at = ? WHERE id = ?')
      .bind(report.score, report.verdict, JSON.stringify(report), now, epId).run();
    return jsonResponse(200, { status: 'ypp_audited', episode_id: epId, ypp_report: report });
  }

  if (action === 'ctr_rescue') {
    const epId = String(body.episode_id || '');
    const row = await env.DB.prepare('SELECT * FROM creator_episodes WHERE id = ?').bind(epId).first();
    if (!row) return jsonResponse(404, { detail: 'Episode not found' });
    const rescue = await rescueSingleEpisodeCtr(env, row);
    return jsonResponse(200, { status: 'ctr_rescued', episode_id: epId, rescue });
  }

  if (action === 'auto_optimize_ctr') {
    const channelId = String(body.channel_id || 'zozo_crew');
    const sweep = await runAutonomousCtrSweep(env, {
      channelId,
      thresholdCtr: Number(body.threshold_ctr || 4.5),
      maxRescues: Number(body.max_rescues || 2),
    });
    return jsonResponse(200, { status: 'autonomous_ctr_sweep_done', ...sweep });
  }

  if (action === 'record_qa_feedback') {
    const epId = String(body.episode_id || '');
    if (!epId) return jsonResponse(400, { detail: 'episode_id required' });
    const qaReport = body.qa_report || {};
    const passed = Boolean(qaReport.can_export_publish);
    const nextStatus = String(body.publish_status || (passed ? 'qa_passed_ready_to_publish' : 'qa_blocked_needs_fix'));
    await env.DB.prepare(
      `UPDATE creator_episodes SET publish_status = ?, qa_report_json = ?, updated_at = ? WHERE id = ?`
    ).bind(nextStatus, JSON.stringify(qaReport), now, epId).run();
    const qaScore = Number(qaReport.score || 0);
    const qaIssues = Array.isArray(qaReport.issues) ? qaReport.issues.join('، ') : '';
    if (qaScore > 0) {
      await recordAgentMemory(env.DB, {
        channelId: String(body.channel_id || 'zozo_crew'),
        agentId: 'AGT-11',
        memoryType: passed ? 'winning_pattern' : 'qa_feedback',
        titleAr: passed ? `نجاح جودة ليلى (${epId}: ${qaScore}/100)` : `عيب جودة رصدته ليلى (${epId}: ${qaScore}/100)`,
        lessonAr: passed
          ? `الحلقة ${epId} نجحت عند ليلى بـ ${qaScore}/100: ${qaReport.summary_ar || 'إخراج سليم وترجمة في منطقة الأمان'}`
          : `الحلقة ${epId} اترفضت بـ ${qaScore}/100 بسبب: ${qaIssues || qaReport.summary_ar || 'جودة بصرية غير كافية'} — ممنوع تكرار العيب ده.`,
        importance: 9,
        sourceEpisodeId: epId,
      });
      await recordEmployeeDecision(env.DB, {
        channelId: String(body.channel_id || 'zozo_crew'),
        employeeId: 'AGT-11',
        decisionType: 'qa_gate_verdict',
        decisionSummaryAr: `فحص جودة ليلى للحلقة ${epId}: ${passed ? 'PASS' : 'BLOCKED'} (${qaScore}/100)`,
        rationaleAr: qaIssues || qaReport.summary_ar || 'قرار بوابة الجودة الحتمية.',
        evidenceCited: { episode_id: epId, qa_score: qaScore, passed },
        outcomeStatus: nextStatus,
      }).catch(() => {});
      if (!passed) {
        await recordIndividualEmployeeMemory(env.DB, {
          channelId: String(body.channel_id || 'zozo_crew'),
          employeeId: 'AGT-15',
          lessonAr: `تجنب عيب الإخراج المرفوض في ${epId}: ${qaIssues || qaReport.summary_ar || 'جودة بصرية غير كافية'}`,
          evidenceSource: `QA_${epId}`,
        }).catch(() => {});
      }
    }
    let autoRem = null;
    let autoRerender = { dispatched: false, reason: 'not_applicable' };
    const targetChannelId = String(body.channel_id || 'zozo_crew');
    if (!passed && body.auto_remediate !== false) {
      autoRem = await remediateBlockedEpisodes(env, { channelId: targetChannelId, episodeId: epId, maxRemediations: 1 });
      const remItem = Array.isArray(autoRem?.remediated)
        ? autoRem.remediated.find((r) => r.episode_id === epId)
        : null;
      if (remItem && body.auto_dispatch_rerender !== false) {
        if (Number(remItem.attempt || 0) === 1) {
          const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
          const targetRef = String(env?.GITHUB_WORKFLOW_REF || 'main').trim();
          const livePub = String(env?.ENABLE_LIVE_PUBLISHING || 'true').trim().toLowerCase() === 'false' ? 'false' : 'true';
          if (ghToken) {
            try {
              const disp = await fetch(
                'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_studio.yml/dispatches',
                {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${ghToken}`,
                    Accept: 'application/vnd.github+json',
                    'User-Agent': 'P2Media-QA-AutoRerender/1.0',
                    'Content-Type': 'application/json',
                  },
                  signal: AbortSignal.timeout(12000),
                  body: JSON.stringify({
                    ref: targetRef,
                    inputs: {
                      channel_id: targetChannelId,
                      episode_id: epId,
                      format: String(remItem.new_format || 'short'),
                      dialect: 'egyptian',
                      publish_youtube: livePub,
                    },
                  }),
                }
              );
              autoRerender = {
                dispatched: disp.ok,
                http_status: disp.status,
                attempt: 1,
                max_attempts: 1,
                episode_id: epId,
                ref: targetRef,
                reason: disp.ok ? 'dispatched_immediately' : `github_http_${disp.status}`,
              };
            } catch (dErr) {
              autoRerender = { dispatched: false, attempt: 1, max_attempts: 1, reason: `dispatch_error:${String(dErr?.message || dErr).slice(0, 120)}` };
            }
          } else {
            autoRerender = { dispatched: false, attempt: 1, max_attempts: 1, reason: 'github_dispatch_token_missing' };
          }
          // Send immediate Founder Telegram report about auto-remediation + auto-rerender
          try {
            const tgToken = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
            const tgChatId = String(env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
            if (tgToken && tgChatId && env?.DISABLE_STAGE_TELEGRAM !== 'true') {
              const fixesTxt = Array.isArray(remItem.fixes_applied) && remItem.fixes_applied.length
                ? remItem.fixes_applied.slice(0, 2).join(' + ')
                : `visual_engine=${remItem.new_visual_engine}, use_lip_sync=${remItem.new_use_lip_sync}`;
              const statusLine = autoRerender.dispatched
                ? '✅ تم تشغيل إعادة الرندر والنشر فوراً على GitHub Actions الآن (محاولة تلقائية 1/1).'
                : `⚠️ تعذّر تشغيل إعادة الرندر التلقائي (${autoRerender.reason}) — الحلقة جاهزة في أول الطابور.`;
              await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                signal: AbortSignal.timeout(8000),
                body: JSON.stringify({
                  chat_id: tgChatId,
                  text:
                    `🔁 [إعادة رندر تلقائية فورية — محاولة 1/1]\n` +
                    `• الحلقة: ${epId} — «${remItem.title_ar || ''}»\n` +
                    `• سبب رفض ليلى: ${(qaIssues || qaReport.summary_ar || 'عيب جودة').slice(0, 200)}\n` +
                    `• الإصلاح المطبّق: ${fixesTxt.slice(0, 200)}\n` +
                    `• ${statusLine}`,
                }),
              }).catch(() => {});
            }
          } catch (_) {}
        } else {
          autoRerender = {
            dispatched: false,
            attempt: Number(remItem.attempt || 0),
            max_attempts: 1,
            reason: 'max_1_auto_rerender_reached',
          };
        }
      }
    }
    await runEpisodeLifecycleIntelligenceHook(env.DB, env, {
      stage: 'post_qa',
      channelId: String(body.channel_id || 'zozo_crew'),
      episodeId: epId,
      qaPassed: nextStatus !== 'qa_blocked_needs_remediation',
    }).catch(() => {});
    return jsonResponse(200, { status: 'qa_feedback_recorded', episode_id: epId, publish_status: nextStatus, auto_remediation: autoRem, auto_rerender: autoRerender });
  }

  if (action === 'remediate_blocked') {
    const res = await remediateBlockedEpisodes(env, {
      channelId: String(body.channel_id || 'zozo_crew'),
      episodeId: String(body.episode_id || ''),
      maxRemediations: Number(body.max_remediations || 2),
    });
    return jsonResponse(200, { status: 'remediation_completed', ...res });
  }

  if (action === 'pause_for_quota') {
    const epId = String(body.episode_id || '');
    if (!epId) return jsonResponse(400, { detail: 'episode_id required' });
    const pausedScene = Number.isInteger(body.paused_at_scene_index) ? body.paused_at_scene_index : 0;
    const completedScenes = Array.isArray(body.completed_scene_indices) ? body.completed_scene_indices : [];
    const pauseReason = String(body.reason || 'Daily image generation quota exhausted — halted without static reference fallback').slice(0, 260);
    const checkpointPayload = {
      paused_at_scene_index: pausedScene,
      completed_scene_indices: completedScenes,
      provider: String(body.provider || 'cloudflare_workers_ai'),
      reason: pauseReason,
      resume_policy: 'resume_when_daily_neurons_reset_utc_00_00',
    };
    const stRes = await transitionEpisodeState(env.DB, {
      episodeId: epId,
      channelId: String(body.channel_id || 'zozo_crew'),
      nextState: 'PAUSED_QUOTA',
      checkpointKey: 'paused_quota',
      checkpointData: checkpointPayload,
      errorMsg: pauseReason,
    });
    await env.DB.prepare(
      `UPDATE creator_episodes SET publish_status = 'paused_quota_resume_pending', updated_at = ? WHERE id = ?`
    ).bind(now, epId).run().catch(() => {});
    const budget = await getDailyBudgetSummary(env.DB).catch(() => null);
    return jsonResponse(200, {
      status: 'paused_quota_saved_for_resume',
      episode_id: epId,
      production_state: 'PAUSED_QUOTA',
      publish_status: 'paused_quota_resume_pending',
      checkpoint: checkpointPayload,
      state_result: stRes,
      daily_budget: budget,
    });
  }

  if (action === 'transition_state') {
    const epId = String(body.episode_id || '');
    const nextState = String(body.next_state || '');
    if (!epId || !nextState) return jsonResponse(400, { detail: 'episode_id and next_state required' });
    try {
      const res = await transitionEpisodeState(env.DB, {
        episodeId: epId,
        channelId: String(body.channel_id || 'zozo_crew'),
        nextState,
        checkpointKey: String(body.checkpoint_key || nextState.toLowerCase()),
        checkpointData: body.checkpoint_data || null,
        errorMsg: String(body.error_msg || ''),
        publishExternalId: String(body.publish_external_id || ''),
      });
      if (nextState.toUpperCase() === 'CANCELLED') {
        await env.DB.prepare("UPDATE creator_episodes SET publish_status = 'cancelled', updated_at = ? WHERE id = ?")
          .bind(cairoNow().iso, epId).run().catch(() => {});
      }
      const budget = await getDailyBudgetSummary(env.DB).catch(() => null);
      return jsonResponse(200, { status: 'state_transitioned', ...res, daily_budget: budget });
    } catch (err) {
      return jsonResponse(400, { detail: String(err?.message || err) });
    }
  }

  if (action === 'mark_published') {
    const epId = String(body.episode_id || '');
    if (!epId) return jsonResponse(400, { detail: 'episode_id required' });
    const epChannelId = String(body.channel_id || 'zozo_crew');
    if (isProduction(env)) {
      if (!studioInput.claimId || studioInput.channelId !== 'tamanina_space' || body.tiktok_publish_id) {
        return jsonResponse(409, { ok: false, status: 'STUDIO_CLAIM_OR_SCOPE_REQUIRED' });
      }
      const ytId = typeof body.youtube_video_id === 'string' ? body.youtube_video_id : '';
      const qa = body.qa_report;
      const rawStatus = String(body.publish_status || '');
      const qaJson = qa && typeof qa === 'object' && !Array.isArray(qa) ? JSON.stringify(qa) : null;
      if (!qaJson || qaJson.length > 50000) {
        return jsonResponse(409, { ok: false, status: 'STUDIO_QA_RECEIPT_REQUIRED' });
      }
      if (rawStatus==='rendered_artifact_ready' && (!hasPassingStudioAvQa(qa) || !validMediaReceipt(qa))) {
        return jsonResponse(409,{ok:false,status:'STUDIO_MEDIA_PROOF_REQUIRED'});
      }
      if (ytId) {
        if (!/^[A-Za-z0-9_-]{11}$/.test(ytId) || !hasPassingStudioAvQa(qa) || !validMediaReceipt(qa)
            || !['public', 'private', 'unlisted', 'unknown'].includes(body.youtube_privacy_status)) {
          return jsonResponse(409, { ok: false, status: 'STUDIO_EXTERNAL_RECEIPT_UNVERIFIED' });
        }
        const notYetPublic = Boolean(body.scheduled_publish_at_utc) || body.youtube_privacy_status !== 'public'
          || body.youtube_publicly_verified !== true;
        const verifiedPublic = !notYetPublic;
        const status = verifiedPublic ? 'published_youtube_verified' : body.scheduled_publish_at_utc
          ? 'youtube_upload_scheduled' : 'youtube_upload_not_public_verified';
        const epFmtRow = await env.DB.prepare('SELECT format FROM creator_episodes WHERE id = ? AND channel_id = ? LIMIT 1')
          .bind(epId, studioInput.channelId).first().catch(() => null);
        const isLongFmt = String(epFmtRow?.format || '').toLowerCase() === 'long'
          || body.youtube_url === `https://www.youtube.com/watch?v=${ytId}`;
        const canonicalYtUrl = isLongFmt ? `https://www.youtube.com/watch?v=${ytId}` : `https://youtube.com/shorts/${ytId}`;
        const result = await completeStudioReceipt(env.DB, env, studioInput, {
          status, externalId: ytId, youtubeUrl: canonicalYtUrl, qaJson, verifiedPublic,
        });
        if (!result.ok) return jsonResponse(409, result);
        await reconcileStudioAssignments(env.DB,epChannelId,epId,verifiedPublic).catch(()=>console.error('STUDIO_TASK_LINK_PENDING'));
        return jsonResponse(200, { ok: true, status: verifiedPublic ? 'episode_marked_published' : 'studio_youtube_upload_recorded',
          episode_id: epId, publish_verified: verifiedPublic });
      }
      if (!['rendered_artifact_ready','blocked_by_religious_guard','qa_blocked_needs_fix','qa_recheck_pending','failed'].includes(rawStatus) ||
          (rawStatus === 'rendered_artifact_ready' ? qa.can_export_publish !== true : qa.can_export_publish !== false)) {
        return jsonResponse(409, { ok: false, status: 'STUDIO_EXTERNAL_OR_ARTIFACT_RECEIPT_REQUIRED' });
      }
      const structuredQa = (rawStatus === 'qa_blocked_needs_fix' || rawStatus === 'qa_recheck_pending')
        ? classifyAndBuildQaRejectionPayload(qa, { artifactSha256: qa.artifact_sha256 || null })
        : null;
      const effectiveStatus = (rawStatus === 'qa_blocked_needs_fix' && !qa?.requires_format_review && structuredQa?.is_technical_qa_failure)
        ? 'qa_recheck_pending'
        : rawStatus;
      const priorQaRow = effectiveStatus === 'qa_recheck_pending'
        ? await env.DB.prepare('SELECT qa_report_json FROM creator_episodes WHERE id = ? AND channel_id = ? LIMIT 1')
          .bind(epId, studioInput.channelId).first().catch(() => null)
        : null;
      const { technical_revivals, ...recheckBudget } = carryQaRecheckBudget(priorQaRow?.qa_report_json, structuredQa?.artifact_sha256);
      const enrichedQaJson = structuredQa
        ? JSON.stringify({
            ...qa,
            structured_rejection: structuredQa,
            ...(effectiveStatus === 'qa_recheck_pending'
              ? {
                  technical_revivals,
                  qa_recheck: {
                    artifact_sha256: structuredQa.artifact_sha256,
                    artifact_pointer: qa?.artifact_pointer || null,
                    ...recheckBudget,
                    max_retries: 3,
                    queued_at: new Date().toISOString(),
                  },
                }
              : {}),
          })
        : qaJson;
      const result = await completeStudioReceipt(env.DB, env, studioInput, { status: effectiveStatus, qaJson: enrichedQaJson });
      if (!result.ok) return jsonResponse(409, result);
      if (effectiveStatus==='rendered_artifact_ready') {
        await reconcileStudioAssignments(env.DB,epChannelId,epId).catch(()=>console.error('STUDIO_TASK_LINK_PENDING'));
      }
      let autoRemediation = null;
      if (effectiveStatus === 'qa_blocked_needs_fix') {
        autoRemediation = await remediateBlockedEpisodes(env, {
          channelId: studioInput.channelId,
          episodeId: epId,
          maxRemediations: 1,
          maxSubstantiveCycles: 2,
        }).catch(() => null);
      }
      return jsonResponse(200, {
        ok: true,
        status: effectiveStatus,
        episode_id: epId,
        publish_verified: false,
        render_deploy_sha: result.render_deploy_sha || null,
        deploy_sha_drifted: Boolean(result.deploy_sha_drifted),
        ...(autoRemediation ? { auto_remediation: autoRemediation } : {}),
      });
    }
    const prePubCheck = await runEpisodeLifecycleIntelligenceHook(env.DB, env, {
      stage: 'pre_publish',
      channelId: epChannelId,
      episodeId: epId,
      qaPassed: body.qa_passed !== false,
      expectedYouTubeChannelId: body.expected_youtube_channel_id || null,
      targetYouTubeChannelId: body.target_youtube_channel_id || null,
      channelAutoPilotEnabled: body.channel_auto_pilot_enabled !== undefined ? body.channel_auto_pilot_enabled : 1,
      uploadOutcomeUncertain: Boolean(body.upload_outcome_uncertain),
    }).catch(() => ({ ok: true }));
    if (prePubCheck?.blocked) {
      return jsonResponse(409, { ok: false, blocked: true, ...prePubCheck });
    }
    const extId = String(body.youtube_video_id || body.tiktok_publish_id || '').trim();
    const stateRes = await transitionEpisodeState(env.DB, {
      episodeId: epId,
      channelId: String(body.channel_id || 'zozo_crew'),
      nextState: 'PUBLISHED',
      checkpointKey: 'published',
      checkpointData: { youtube_video_id: body.youtube_video_id || null, tiktok_publish_id: body.tiktok_publish_id || null },
      publishExternalId: extId || `PUB-${epId}`,
    }).catch(() => null);
    if (stateRes?.idempotent_duplicate_prevented) {
      return jsonResponse(200, {
        status: 'idempotent_duplicate_prevented',
        episode_id: epId,
        published_external_id: stateRes.published_external_id,
      });
    }
    const qaJson = body.qa_report ? JSON.stringify(body.qa_report) : null;
    await env.DB.prepare(
      `UPDATE creator_episodes SET publish_status = ?, youtube_video_id = COALESCE(?, youtube_video_id),
       youtube_url = COALESCE(?, youtube_url), tiktok_publish_id = COALESCE(?, tiktok_publish_id),
       qa_report_json = COALESCE(?, qa_report_json), updated_at = ? WHERE id = ? AND channel_id = ?`
    ).bind(
      String(body.publish_status || 'published_youtube_verified'),
      body.youtube_video_id || null,
      body.youtube_url || null,
      body.tiktok_publish_id || null,
      qaJson,
      now, epId, epChannelId
    ).run();
    await runEpisodeLifecycleIntelligenceHook(env.DB, env, {
      stage: 'post_publish_receipt',
      channelId: epChannelId,
      episodeId: epId,
      youtubeVideoId: body.youtube_video_id || null,
      youtubeUrl: body.youtube_url || null,
    }).catch(() => {});
    return jsonResponse(200, { status: 'episode_marked_published', episode_id: epId, production_state: 'PUBLISHED', analytics_status: 'PENDING_OUTCOME' });
  }

  return jsonResponse(400, { detail: 'Unsupported action' });
}

/**
 * Pillar 3 — 15:30 Cairo Zero-Output Fast-Track Rescue (`releaseFastTrackZeroOutputEpisode`):
 * Runs ONLY when the clock reaches 15:30–22:30 Cairo on an authorized LIVE_ADAPTIVE production day
 * where `tamanina_space` still has 0 active/ready/published episodes for today AND the Council did NOT
 * declare an intentional strategic `HOLD_DAY`.
 *   1. Tries pre-approved `evergreen_reserve` first ($0.00, 0 LLM calls).
 *   2. Otherwise generates 1 fresh, original out-of-the-box Short (`AGT-04`) and subjects it to the full
 *      deterministic Quran/Modesty/Anti-Repetition/YPP gates + independent `AGT-07` (`reviewStudioDraft`)
 *      Sharia & editorial audit before committing `ypp_approved_ready_to_render`.
 */
