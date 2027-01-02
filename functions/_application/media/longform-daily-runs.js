/**
 * P2Media Clean Architecture — runs of the daily long episode (Application)
 * ========================================================================
 * A day has one long episode. When the Founder asks for it again, the day gets another run with a key of its own:
 * the first run, its review and its receipts stay as they were, and the new one starts from the council with nothing carried over.
 */
import { longformReleaseKey, MAX_LONGFORM_REMAKES_PER_DAY } from '../../_domain/media/longform-progress-policy.js';

const SCOPE = 'studio_longform_release';
const NOT_YET_FILMED = "'ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready'";

/** Runs of one day, the first one first. The keys are named one by one: the live database refuses a pattern this long. */
export async function longformRunsOfDay(db, channelId, day) {
  const keys = Array.from({ length: MAX_LONGFORM_REMAKES_PER_DAY + 1 }, (_, remake) => longformReleaseKey(channelId, day, remake));
  const rows = await db.prepare(
    `SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys
      WHERE scope = ? AND channel_id = ? AND idempotency_key IN (${keys.map(() => '?').join(', ')})
      ORDER BY idempotency_key`
  ).bind(SCOPE, channelId, ...keys).all();
  return rows?.results || [];
}

const refuse = (status) => ({ ok: false, status });

/** Opens a new run of today's long episode. The production lane writes it on its next turn, like any other episode. */
export async function remakeDailyLongform(db, { channelId, day, nowIso = new Date().toISOString() }) {
  const runs = await longformRunsOfDay(db, channelId, day);
  const last = runs.at(-1);
  if (!last) return refuse('NO_LONG_EPISODE_TODAY');
  if (!['COMPLETED', 'COMPLETED_REJECTED'].includes(last.status)) return refuse('LONG_EPISODE_STILL_BEING_WRITTEN');
  if (runs.length > MAX_LONGFORM_REMAKES_PER_DAY) return refuse('REMAKE_LIMIT_REACHED');

  let previousId = '';
  try { previousId = String(JSON.parse(last.response_json)?.episode_id || ''); } catch { /* a rejected run has no episode */ }
  const previous = previousId
    ? await db.prepare('SELECT id, publish_status, youtube_video_id FROM creator_episodes WHERE id = ? AND channel_id = ?').bind(previousId, channelId).first()
    : null;
  const uploaded = Boolean(String(previous?.youtube_video_id || '').trim());
  if (previous && !uploaded) {
    const filming = await db.prepare(
      `SELECT 1 AS busy FROM omega_idempotency_keys
        WHERE channel_id = ? AND scope = 'studio_atomic_claim' AND status IN ('IN_PROGRESS', 'UPLOAD_ARMED', 'DISPATCHED_UNKNOWN') LIMIT 1`
    ).bind(channelId).first();
    if (filming?.busy) return refuse('STUDIO_ACTIVE');
  }

  const key = longformReleaseKey(channelId, day, runs.length);
  const opened = { slot: 'longform_daily', attempts: 0, code: 'FOUNDER_REMAKE', remake_of: previousId || null };
  // Both writes or neither. A second click finds the key taken and changes nothing.
  const saved = await db.batch([
    db.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'RETRYABLE_ERROR', ?, ?, ?)`
    ).bind(key, SCOPE, channelId, `OMG-LF-REMAKE:${key}`, JSON.stringify(opened), nowIso, nowIso),
    // What is not on YouTube yet is replaced; what is already there belongs to the Founder to keep or remove.
    db.prepare(
      `UPDATE creator_episodes SET publish_status = 'cancelled', updated_at = ?
        WHERE id = ? AND channel_id = ? AND publish_status IN (${NOT_YET_FILMED}) AND COALESCE(TRIM(youtube_video_id), '') = ''`
    ).bind(nowIso, previousId, channelId),
  ]).catch(() => null);
  if (!saved) return refuse('REMAKE_ALREADY_OPEN');
  return { ok: true, status: 'LONG_EPISODE_REMAKE_OPENED', run: runs.length + 1, previous_episode_id: previousId || null, previous_on_youtube: uploaded };
}

/** Where today's long episode stands and what the scheduler last decided about it: the reason of a wait, readable from outside. */
export async function readLongformRunState(db, { channelId, day }) {
  const failure = (err) => ({ error: String(err?.message || err).slice(0, 160) });
  const [runs, lane] = await Promise.all([
    longformRunsOfDay(db, channelId, day).catch(failure),
    db.prepare(
      `SELECT detail_json, created_at FROM omega_audit_log
        WHERE action = 'PRODUCTION_RELEASE_LANE' AND channel_id = ? AND instr(detail_json, '"lane":"longform"') > 0
        ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId).first().catch(failure),
  ]);
  const parse = (text) => { try { return JSON.parse(text) || {}; } catch { return {}; } };
  const last = runs.error ? null : runs.at(-1);
  const saved = parse(last?.response_json);
  const decision = parse(lane?.detail_json);
  return {
    run: runs.error ? null : runs.length,
    status: last?.status || null,
    code: saved.code || null,
    attempts: Number(saved.attempts || 0),
    provider_failure: saved.provider_failure || null,
    last_note: Array.isArray(saved.notes) ? saved.notes.at(-1) || null : null,
    episode_id: saved.episode_id || null,
    updated_at: last?.updated_at || null,
    scheduler: lane && !lane.error ? { status: decision.status || null, reason: decision.reason || null, at: lane.created_at } : null,
    read_error: runs.error || lane?.error || null,
  };
}
