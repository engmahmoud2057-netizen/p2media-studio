// Use the same standing-grant predicate as the cloud workday. Never include raw
// response_json, private memory, credentials or unscoped tasks in provider context.
import { liveGrantSql } from './_omega-public-workday.js';

export async function readTelegramShift(env, channelId, day) {
  if (channelId !== 'tamanina_space') return null;
  const sha = env.CF_PAGES_COMMIT_SHA;
  if (!/^[a-f0-9]{40}$/.test(sha || '')) return null;
  const db = env.DB;
  const key = 'founder-live-workday:' + channelId + ':' + day;
  const row = await db.prepare(`SELECT c.auto_pilot_enabled, o.kill_switch_active,
    a.auto_protection_active, a.operating_mode, (${liveGrantSql(env)}) AS grant_valid,
    w.status, w.updated_at, json_extract(w.response_json,'$.workday_id') AS workday_id,
    json_extract(w.response_json,'$.job.owner_role_id') AS assigned_employee,
    json_extract(w.response_json,'$.job.ordinal') AS assigned_ordinal,
    json_extract(w.response_json,'$.commit_sha') = ? AS same_release,
    w.correlation_id
    FROM creator_channels c JOIN omega_control_state o ON o.id='global'
    JOIN omega_activation_state a ON a.id='global'
    LEFT JOIN omega_idempotency_keys w ON w.channel_id=c.id AND w.scope='founder_live_workday'
      AND w.idempotency_key=?
    WHERE c.id=?`).bind(sha,sha,sha,key,channelId).first();
  if (!row) return null;
  const { correlation_id, ...shift } = row;
  const tasks = correlation_id ? await db.prepare(`SELECT status,
      json_extract(checkpoint_json,'$.owner_role_id') AS owner,
      substr(json_extract(checkpoint_json,'$.task_ar'),1,130) AS task,
      CASE WHEN error_msg NOT GLOB '*[^A-Z0-9_]*' THEN substr(error_msg,1,64) END AS error
    FROM omega_tasks WHERE channel_id=? AND correlation_id=? AND task_type='COUNCIL_ASSIGNMENT'
    ORDER BY created_at,id LIMIT 30`).bind(channelId,correlation_id).all() : null;
  return { ...shift, as_of_utc:new Date().toISOString(), date_cairo:day,
    standing_release_enabled:String(env.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH).trim().toLowerCase()==='true',
    assignments: tasks?.results ?? null };
}
