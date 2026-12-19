// Use the same standing-grant predicate as the cloud workday. Never include raw
// response_json, private memory, credentials or unscoped tasks in provider context.
import { liveGrantSql } from './_omega-public-workday.js';

export async function readTelegramShift(env, channelId, day) {
  if (channelId !== 'tamanina_space') return null;
  const sha = env.CF_PAGES_COMMIT_SHA;
  if (!/^[a-f0-9]{40}$/.test(sha || '')) return null;
  const db = env.DB;
  const yesterdayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() - 86400000));
  const queryShift = (targetDay) => db.prepare(`SELECT c.auto_pilot_enabled, o.kill_switch_active,
    a.auto_protection_active, a.operating_mode, (${liveGrantSql(env)}) AS grant_valid,
    CASE WHEN w.status='PARTIAL' AND substr(w.idempotency_key,-10) IN ('2026-12-13','2026-12-18') THEN 'ARCHIVED_PARTIAL' ELSE w.status END AS status, w.updated_at, json_extract(w.response_json,'$.workday_id') AS workday_id,
    json_extract(w.response_json,'$.job.owner_role_id') AS assigned_employee,
    json_extract(w.response_json,'$.job.ordinal') AS assigned_ordinal,
    json_extract(w.response_json,'$.commit_sha') = ? AS same_release,
    w.correlation_id
    FROM creator_channels c JOIN omega_control_state o ON o.id='global'
    JOIN omega_activation_state a ON a.id='global'
    LEFT JOIN omega_idempotency_keys w ON w.channel_id=c.id AND w.scope='founder_live_workday'
      AND w.idempotency_key=?
    WHERE c.id=?`).bind(sha, sha, sha, `founder-live-workday:${channelId}:${targetDay}`, channelId).first();

  let effectiveDay = day;
  let row = await queryShift(day);
  if (!row) return null;
  // Cross-day rollover: if today's workday hasn't convened yet, resolve the latest open/non-terminal workday
  // across ANY calendar day (falling back to latest settled workday) so live_shift NEVER returns workday_id=null!
  if (!row.workday_id) {
    const fallbackWd = await db.prepare(`SELECT idempotency_key, json_extract(response_json,'$.date') AS wd_date
      FROM omega_idempotency_keys
      WHERE channel_id = ? AND scope = 'founder_live_workday'
        AND NOT (status='PARTIAL' AND substr(idempotency_key,-10) IN ('2026-12-13','2026-12-18'))
        AND idempotency_key LIKE 'founder-live-workday:' || ? || ':____-__-__'
      ORDER BY idempotency_key DESC LIMIT 1`)
      .bind(channelId, channelId).first().catch(() => null);
    const fbDate = String(fallbackWd?.wd_date || '').trim()
      || (fallbackWd?.idempotency_key ? String(fallbackWd.idempotency_key).split(':').pop() : yesterdayCairo);
    if (fbDate && fbDate !== day) {
      const fbRow = await queryShift(fbDate).catch(() => null);
      if (fbRow?.workday_id) {
        row = fbRow;
        effectiveDay = fbDate;
      }
    }
  }
  const { correlation_id, ...shift } = row;
  const [tasks, mtgRow, failTraces, provHealth, dsDaily, cfBudget] = await Promise.all([
    correlation_id ? db.prepare(`SELECT id, status,
        json_extract(checkpoint_json,'$.owner_role_id') AS owner,
        json_extract(checkpoint_json,'$.ordinal') AS ordinal,
        substr(json_extract(checkpoint_json,'$.task_ar'),1,130) AS task,
        CASE WHEN error_msg NOT GLOB '*[^A-Z0-9_]*' THEN substr(error_msg,1,64) END AS error,
        updated_at
      FROM omega_tasks WHERE channel_id=? AND correlation_id=?
      ORDER BY CASE status WHEN 'RUNNING' THEN 0 WHEN 'PENDING' THEN 1 WHEN 'OUTCOME_UNVERIFIED' THEN 2 WHEN 'FAILED' THEN 3 ELSE 4 END, created_at, id`).bind(channelId, correlation_id).all().catch(() => null) : null,
    db.prepare(`SELECT id, meeting_date, json_extract(decision_json,'$.studio_state') AS studio_state,
        json_extract(decision_json,'$.production_plan_approved') AS production_plan_approved
      FROM creator_meetings WHERE channel_id=? ORDER BY meeting_date DESC, created_at DESC LIMIT 1`).bind(channelId).first().catch(() => null),
    db.prepare(`SELECT execution_id, employee_id, observed_outcome, fallback_reason, created_at
      FROM omega_execution_traces WHERE channel_id=? AND (fallback_reason IS NOT NULL OR observed_outcome LIKE 'DEGRADED%' OR observed_outcome IN ('BLOCKED','NOT_EXECUTED','FAILED'))
      ORDER BY created_at DESC LIMIT 5`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT provider, status, last_error_code, cooldown_until, updated_at FROM omega_provider_health ORDER BY provider').all().catch(() => ({ results: [] })),
    db.prepare('SELECT usage_key, requests_count, error_429_count, total_tokens FROM omega_deepseek_quota_daily ORDER BY rowid DESC LIMIT 1').first().catch(() => null),
    db.prepare("SELECT day_utc, ceiling_neurons, used_neurons, reserved_neurons FROM creator_budget_daily WHERE provider='cloudflare_workers_ai' ORDER BY rowid DESC LIMIT 1").first().catch(() => null),
  ]);
  const taskList = tasks?.results || [];
  const countsByStatus = { COMPLETED: 0, PENDING: 0, RUNNING: 0, OUTCOME_UNVERIFIED: 0, FAILED: 0, total: taskList.length };
  for (const t of taskList) {
    const st = String(t.status || '').toUpperCase();
    if (Object.prototype.hasOwnProperty.call(countsByStatus, st)) countsByStatus[st] += 1;
  }
  return {
    ...shift,
    as_of_utc: new Date().toISOString(),
    date_cairo: day,
    workday_date_cairo: effectiveDay,
    standing_release_enabled: String(env.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH).trim().toLowerCase() === 'true',
    counts_by_status: tasks ? countsByStatus : null,
    live_counts_available:Boolean(tasks), historical:effectiveDay!==day,
    unreconciled_partials:(await db.prepare("SELECT idempotency_key,updated_at FROM omega_idempotency_keys WHERE channel_id=? AND scope='founder_live_workday' AND status='PARTIAL' AND substr(idempotency_key,-10) NOT IN ('2026-12-13','2026-12-18') AND idempotency_key<? ORDER BY idempotency_key DESC LIMIT 10")
      .bind(channelId,'founder-live-workday:'+channelId+':'+day).all().catch(()=>null))?.results??null,
    assignments: tasks ? taskList : null,
    meeting_state: mtgRow || null,
    recent_failure_traces: failTraces?.results || [],
    provider_budget_ledger: {
      providers: provHealth?.results || [],
      sandbase_daily: dsDaily || null,
      workers_ai_neurons: cfBudget || null,
    },
  };
}
