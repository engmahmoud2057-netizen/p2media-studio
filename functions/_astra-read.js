import { CANONICAL_AGENT_BY_ID, cairoNow } from './_creator-core.js';
import { readLongformRunState } from './_application/media/longform-daily-runs.js';
import {
  buildAstraCouncilBrief,
  buildAstraCompetitorInsights,
  buildAstraStudyNotes,
  buildAstraRecentEpisodes,
  buildAstraProviderHealth,
  buildAstraIntelligenceOverview,
  safeText,
} from './_domain/astra/astra-council-projection-policy.js';
import { buildTeamPlan, latestEditorialNotes } from './_domain/astra/astra-team-notes-policy.js';

// Optional read projection. No bootstrap, no raw prompts, private notes or task artifacts.
export async function astraRead(db, channel, latestEpisode, { emergencyCapUsd, grokKeyPresent } = {}) {
  const id = channel.id;
  const rows = async (sql, ...args) => {
    try {
      const result = await db.prepare(sql).bind(...args).all();
      return result.success === false || !Array.isArray(result.results) ? null : result.results;
    } catch { return null; }
  };
  const first = async (sql, ...args) => {
    try {
      const result = await db.prepare(sql).bind(...args).first();
      return result || null;
    } catch { return null; }
  };

  const [
    history,
    goals,
    lessons,
    formatCheck,
    holds,
    latestMeeting,
    latestWorkday,
    recentEpisodes,
    indivMemories,
    memoriesCountRow,
    discoveries,
    discoveriesCountRow,
    experiments,
    experimentsCountRow,
    synapseRows,
    synapseCountRow,
    futureRadar,
    forgeRadar,
    healthRows,
    emergencySpendRow,
    shortsIntelRows,
    recentCommentsRows,
    synapseStatusRows,
    playbooksCountRow,
    publishedEpisodesCountRow,
    auditRadarRows,
  ] = await Promise.all([
    rows(`SELECT snapshot_date, views_28d, subscribers, watch_hours_28d, avg_pct_viewed, created_at
      FROM creator_analytics_snapshots WHERE channel_id=? AND source='youtube_analytics_v2_live'
      ORDER BY created_at DESC, id DESC LIMIT 90`, id),
    rows(`SELECT id,status,created_at, json_extract(checkpoint_json,'$.owner_role_id') AS owner,
        json_extract(checkpoint_json,'$.task_ar') AS goal
      FROM omega_tasks WHERE channel_id=? AND task_type='COUNCIL_ASSIGNMENT'
      AND correlation_id=(SELECT correlation_id FROM omega_tasks WHERE channel_id=?
        AND task_type='COUNCIL_ASSIGNMENT' ORDER BY created_at DESC,id DESC LIMIT 1)
      ORDER BY json_extract(checkpoint_json,'$.ordinal'),id`, id, id),
    rows(`SELECT e.event_id,e.created_at,e.event_type,e.artifact_id,m.title_full AS title,m.author_agent_id AS owner
      FROM r003_memory_application_events e JOIN r003_memory_versions m
      ON m.tenant_id=e.tenant_id AND m.business_id=e.business_id AND m.memory_id=e.memory_id AND m.version=e.memory_version
      WHERE e.tenant_id='p2media' AND e.business_id=? AND (e.event_type='CITED'
        OR (e.event_type='VERIFIED_APPLIED' AND e.artifact_accepted=1 AND length(trim(e.artifact_id))>0))
      ORDER BY e.created_at DESC,e.event_id DESC LIMIT 30`, id),
    latestEpisode ? rows(`SELECT json_extract(qa_report_json,'$.requires_format_review') AS held,
      json_extract(qa_report_json,'$.visual_routes') AS routes
      FROM creator_episodes WHERE channel_id=? AND id=? AND json_valid(qa_report_json)`, id, latestEpisode.id) : [],
    rows(`SELECT status,json_extract(response_json,'$.rounds') AS rounds,
      json_extract(response_json,'$.held_revision') AS held,
      json_extract(response_json,'$.remediation_revision') AS revision,
      json_extract(response_json,'$.stop_code') AS stop FROM omega_idempotency_keys
      WHERE scope='workday_hold_remediation' AND channel_id=? ORDER BY updated_at DESC LIMIT 2`, id),
    first(`SELECT id, meeting_date, meeting_slot, decision_json, model_used, created_at
      FROM creator_meetings WHERE channel_id=? ORDER BY created_at DESC, id DESC LIMIT 1`, id),
    first(`SELECT status, updated_at FROM omega_idempotency_keys
      WHERE scope='founder_live_workday' AND channel_id=? ORDER BY updated_at DESC LIMIT 1`, id),
    rows(`SELECT id, title_ar, format, publish_status, youtube_video_id, ypp_score, created_at
      FROM creator_episodes WHERE channel_id=? ORDER BY created_at DESC, id DESC LIMIT 6`, id),
    rows(`SELECT id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at
      FROM employee_individual_memory WHERE channel_id=? ORDER BY created_at DESC LIMIT 6`, id),
    first(`SELECT COUNT(*) AS cnt FROM employee_individual_memory WHERE channel_id=?`, id),
    rows(`SELECT id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar, confidence, limitations_ar, created_at
      FROM omega_curiosity_discoveries WHERE channel_id=? ORDER BY created_at DESC LIMIT 4`, id),
    first(`SELECT COUNT(*) AS cnt FROM omega_curiosity_discoveries WHERE channel_id=?`, id),
    rows(`SELECT id, proposer_agent_id, question_ar, hypothesis_ar, verdict, limitations_ar, created_at, updated_at
      FROM omega_scientific_experiments WHERE channel_id=? ORDER BY updated_at DESC LIMIT 4`, id),
    first(`SELECT COUNT(*) AS cnt FROM omega_scientific_experiments WHERE channel_id=?`, id),
    rows(`SELECT id, source_agent_id, status, problem_context_ar, successful_solution_ar, compressed_summary_ar, created_at
      FROM omega_synapse_experiences WHERE channel_scope=? ORDER BY created_at DESC LIMIT 4`, id),
    first(`SELECT COUNT(*) AS cnt FROM omega_synapse_experiences WHERE channel_scope=?`, id),
    rows(`SELECT id, detected_by_agent_id, topic_ar, views_per_hour, early_evidence_ar, speculation_ar, created_at
      FROM omega_future_radar_signals WHERE channel_id=? ORDER BY created_at DESC LIMIT 4`, id),
    rows(`SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
      FROM omega_forge_radar_signals WHERE channel_id=? AND radar_type IN ('competitive_lab', 'trend_radar')
      ORDER BY created_at DESC LIMIT 4`, id),
    rows(`SELECT provider, status, updated_at FROM omega_provider_health
      WHERE provider IN ('sandbase','deepseek_free','gemini','gemini_model:gemini-3.8-flash','gemini_public_audience')`),
    first(`SELECT ROUND(COALESCE(SUM(COALESCE(actual_usd, estimated_usd)), 0), 6) AS used_usd
      FROM omega_emergency_spend_ledger
      WHERE day_utc = date('now') AND channel_id = ?
        AND status IN ('RESERVED','SETTLED','RECONCILED_STALE_RESERVED','UNKNOWN_OUTCOME')`, id),
    rows(`SELECT video_id, views, engaged_views, avg_pct_viewed
      FROM yt_shorts_intelligence WHERE channel_id=? AND window_label='rolling_28d'
      ORDER BY views DESC LIMIT 30`, id),
    rows(`SELECT viewer_anon_id, comment_text
      FROM yt_recent_comments WHERE channel_id=? ORDER BY fetched_at DESC LIMIT 60`, id),
    rows(`SELECT status, COUNT(*) AS cnt
      FROM omega_synapse_experiences WHERE channel_scope=? GROUP BY status`, id),
    first(`SELECT COUNT(*) AS cnt FROM omega_synapse_playbooks WHERE channel_id=?`, id),
    first(`SELECT COUNT(*) AS cnt FROM creator_episodes WHERE channel_id=? AND publish_status='published_youtube_verified'`, id),
    rows(`SELECT id, source, payload_json, created_at
      FROM omega_forge_radar_signals
      WHERE channel_id=? AND source IN ('marwan_daily_youtube_scout','salma_channel_self_audit','khalid_channel_retro_audit')
      ORDER BY created_at DESC LIMIT 6`, id),
  ]);

  let routes = [];
  try { routes = JSON.parse(formatCheck?.[0]?.routes).filter((x) => ['REROUTE_TO_REAL_STOCK', 'REFRAME_AI_SYMBOLIC'].includes(x)); } catch {}
  const employeeNames = Object.fromEntries(
    Object.entries(CANONICAL_AGENT_BY_ID).map(([k, v]) => [k, v?.name_ar || k])
  );
  const withOwner = (item) => ({ ...item, name: employeeNames[item.owner] || item.owner });

  let councilDecisionObj = null;
  try { councilDecisionObj = latestMeeting?.decision_json ? JSON.parse(latestMeeting.decision_json) : null; } catch {}

  const review = (source) => first(`SELECT payload_json, created_at FROM omega_forge_radar_signals
    WHERE channel_id=? AND source=? ORDER BY created_at DESC LIMIT 1`, id, source);
  const [khalidReview, salmaReview, noteRows, identity, keyRows] = await Promise.all([
    review('khalid_channel_retro_audit'),
    review('salma_channel_self_audit'),
    rows(`SELECT employee_id, lesson_ar, created_at FROM employee_individual_memory
      WHERE channel_id=? ORDER BY created_at DESC LIMIT 100`, id),
    first('SELECT youtube_channel_id FROM creator_channels WHERE id=?', id),
    rows(`SELECT masked_hint, health_status, assigned_channels_json FROM studio_resources
      WHERE provider='gemini' AND enabled=1 ORDER BY updated_at DESC`),
  ]);
  // The same row the key resolver picks: the newest enabled one assigned to this channel. Only the hint leaves.
  const ownKey = (keyRows || []).find((row) => {
    try { return JSON.parse(row.assigned_channels_json).includes(id); } catch { return false; }
  });
  const paidCalls = await rows(`SELECT model, capability, status, cost_source, actual_usd, estimated_usd, created_at
    FROM omega_emergency_spend_ledger WHERE channel_id=? ORDER BY created_at DESC LIMIT 6`, id);
  const paidRefusals = await rows(`SELECT outcome, detail_json, created_at FROM omega_audit_log
    WHERE channel_id=? AND action='STUDIO_PAID_SKIPPED' ORDER BY created_at DESC LIMIT 4`, id);
  const longRun = await readLongformRunState(db, { channelId: id, day: cairoNow().date }).catch(() => null);
  const notes = latestEditorialNotes(noteRows || []);
  const teamPlan = buildTeamPlan(
    { khalid_channel_retro_audit: khalidReview, salma_channel_self_audit: salmaReview },
    Date.now(), (text) => safeText(text, 600));
  // null means the record could not be read, which is not the same as "not linked".
  const linked = identity ? Boolean(identity.youtube_channel_id) && identity.youtube_channel_id !== 'PENDING' : null;

  const council = buildAstraCouncilBrief({
    meetingRow: latestMeeting,
    workdayRow: latestWorkday,
    tasks: goals || [],
    episodes: recentEpisodes || [],
    employeeNames,
  });
  const competitors = buildAstraCompetitorInsights({
    futureRadar: futureRadar || [],
    forgeRadar: forgeRadar || [],
    discoveries: discoveries || [],
    councilDecision: councilDecisionObj,
    employeeNames,
  });
  const study = buildAstraStudyNotes({
    memories: indivMemories || [],
    discoveries: discoveries || [],
    experiments: experiments || [],
    synapse: synapseRows || [],
    counts: {
      memories: memoriesCountRow?.cnt,
      discoveries: discoveriesCountRow?.cnt,
      experiments: experimentsCountRow?.cnt,
      synapse: synapseCountRow?.cnt,
    },
    employeeNames,
  });
  const episodes = buildAstraRecentEpisodes(recentEpisodes || []);
  const health = buildAstraProviderHealth({
    healthRows: healthRows || [],
    emergencySpend: emergencySpendRow,
    emergencyCapUsd,
    grokKeyPresent,
    paidCalls: paidCalls || [],
    paidRefusals: paidRefusals || [],
  });
  const synapseStatusCounts = Object.fromEntries(
    (synapseStatusRows || []).map((r) => [String(r?.status || '').toUpperCase(), Number(r?.cnt || 0)])
  );
  const intelligence = buildAstraIntelligenceOverview({
    channelId: id,
    channelHandle: channel.handle || '',
    channelName: channel.name || '',
    shortsRows: shortsIntelRows || [],
    commentsRows: recentCommentsRows || [],
    synapseRows: synapseRows || [],
    synapseStatusCounts,
    playbooksCount: playbooksCountRow?.cnt || 0,
    memoryRows: indivMemories || [],
    memoriesCount: memoriesCountRow?.cnt || 0,
    discoveriesCount: discoveriesCountRow?.cnt || 0,
    measuredEpisodesCount: publishedEpisodesCountRow?.cnt || 0,
    radarRows: auditRadarRows || forgeRadar || [],
    employeeNames,
  });

  return {
    routes,
    holds,
    version: 1,
    formatHold: formatCheck?.[0]?.held === 1,
    name: channel.name,
    episode: latestEpisode?.title_ar || null,
    history: history && history.filter((v, i) => history.findIndex((h) => h.snapshot_date === v.snapshot_date) === i).slice(0, 28),
    goals: goals && goals.map((goal) => ({ ...withOwner(goal), note: notes[goal.owner] || null })),
    linked,
    longRun,
    teamPlan,
    geminiKey: ownKey ? { hint: ownKey.masked_hint, health: ownKey.health_status } : null,
    lessons: lessons && lessons.map(withOwner),
    council,
    competitors,
    study,
    episodes,
    health,
    intelligence,
  };
}
