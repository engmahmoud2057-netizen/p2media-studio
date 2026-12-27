import { CANONICAL_AGENT_BY_ID } from './_creator-core.js';

// Optional read projection. No bootstrap, no raw prompts, private notes or task artifacts.
export async function astraRead(db, channel, latestEpisode) {
  const id = channel.id;
  const rows = async (sql, ...args) => {
    try {
      const result = await db.prepare(sql).bind(...args).all();
      return result.success === false || !Array.isArray(result.results) ? null : result.results;
    } catch { return null; }
  };
  const [history, goals, lessons, formatCheck, holds] = await Promise.all([
    rows(`SELECT snapshot_date, views_28d, subscribers, watch_hours_28d, avg_pct_viewed, created_at
      FROM creator_analytics_snapshots WHERE channel_id=? AND source='youtube_analytics_v2_live'
      ORDER BY created_at DESC, id DESC LIMIT 90`, id),
    rows(`SELECT id,status,created_at, json_extract(checkpoint_json,'$.owner_role_id') AS owner,
        json_extract(checkpoint_json,'$.task_ar') AS goal
      FROM omega_tasks WHERE channel_id=? AND task_type='COUNCIL_ASSIGNMENT'
      AND correlation_id=(SELECT correlation_id FROM omega_tasks WHERE channel_id=?
        AND task_type='COUNCIL_ASSIGNMENT' ORDER BY created_at DESC,id DESC LIMIT 1)
      ORDER BY json_extract(checkpoint_json,'$.ordinal'),id`, id,id),
    rows(`SELECT e.event_id,e.created_at,e.event_type,e.artifact_id,m.title_full AS title,m.author_agent_id AS owner
      FROM r003_memory_application_events e JOIN r003_memory_versions m
      ON m.tenant_id=e.tenant_id AND m.business_id=e.business_id AND m.memory_id=e.memory_id AND m.version=e.memory_version
      WHERE e.tenant_id='p2media' AND e.business_id=? AND (e.event_type='CITED'
        OR (e.event_type='VERIFIED_APPLIED' AND e.artifact_accepted=1 AND length(trim(e.artifact_id))>0))
      ORDER BY e.created_at DESC,e.event_id DESC LIMIT 30`,id),
    latestEpisode ? rows(`SELECT json_extract(qa_report_json,'$.requires_format_review') AS held,
      json_extract(qa_report_json,'$.visual_routes') AS routes
      FROM creator_episodes WHERE channel_id=? AND id=? AND json_valid(qa_report_json)`,id,latestEpisode.id) : [],
    rows(`SELECT status,json_extract(response_json,'$.rounds') AS rounds,
      json_extract(response_json,'$.held_revision') AS held,
      json_extract(response_json,'$.remediation_revision') AS revision,
      json_extract(response_json,'$.stop_code') AS stop FROM omega_idempotency_keys
      WHERE scope='workday_hold_remediation' AND channel_id=? ORDER BY updated_at DESC LIMIT 2`,id)
  ]);
  let routes=[];
  try {routes=JSON.parse(formatCheck?.[0]?.routes).filter(x=>['REROUTE_TO_REAL_STOCK','REFRAME_AI_SYMBOLIC'].includes(x))}catch{}
  const withOwner = item => ({...item, name: CANONICAL_AGENT_BY_ID[item.owner]?.name_ar || item.owner});
  return {
    routes, holds, version: 1, formatHold: formatCheck?.[0]?.held === 1, name: channel.name, episode: latestEpisode?.title_ar || null,
    history: history && history.filter((v,i) => history.findIndex(h=>h.snapshot_date===v.snapshot_date)===i).slice(0,28),
    goals: goals && goals.map(withOwner), lessons: lessons && lessons.map(withOwner)
  };
}
