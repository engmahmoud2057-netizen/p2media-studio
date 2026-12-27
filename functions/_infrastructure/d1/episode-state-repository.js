/**
 * P2Media Clean Architecture — Scoped Episode State Repository (Infrastructure / D1)
 * ==================================================================================
 * Enforces `EpisodeStateMachine` + composite `(channel_id, id)` SQL CAS on every
 * `creator_episodes.publish_status` transition, strictly distinguishing NOT_FOUND,
 * INVALID_EPISODE_STATE_TRANSITION, EPISODE_STATE_CAS_CONFLICT, and DB_UNAVAILABLE.
 */

import { assertValidEpisodeTransition, isKnownEpisodeState } from '../../_domain/media/episode-state-machine.js';

export async function transitionEpisodePublishStatus(db, {
  channelId,
  episodeId,
  nextStatus,
  expectedStatus = null,
  qaReportJson = undefined,
  youtubeVideoId = undefined,
  youtubeUrl = undefined,
  nowIso = new Date().toISOString(),
} = {}) {
  const ch = String(channelId || '').trim();
  const id = String(episodeId || '').trim();
  const target = String(nextStatus || '').trim();
  if (!ch || !id) return { ok: false, code: 'EPISODE_SCOPE_REQUIRED' };
  if (!isKnownEpisodeState(target)) return { ok: false, code: 'UNKNOWN_EPISODE_TARGET_STATE', to: target };
  if (!db || typeof db.prepare !== 'function') return { ok: false, code: 'DB_UNAVAILABLE' };

  try {
    const row = await db.prepare(
      `SELECT id, channel_id, publish_status FROM creator_episodes WHERE id = ? AND channel_id = ? LIMIT 1`
    ).bind(id, ch).first();
    if (!row) return { ok: false, code: 'EPISODE_NOT_FOUND_IN_SCOPE' };

    const current = String(row.publish_status || '').trim();
    if (expectedStatus !== null && current !== String(expectedStatus).trim()) {
      return { ok: false, code: 'EPISODE_STATE_CAS_CONFLICT', expected: String(expectedStatus), actual: current };
    }
    const check = assertValidEpisodeTransition(current, target);
    if (!check.ok) return check;

    const setCols = ['publish_status = ?', 'updated_at = ?'];
    const args = [target, nowIso];
    if (qaReportJson !== undefined) {
      setCols.push('qa_report_json = ?');
      args.push(typeof qaReportJson === 'string' ? qaReportJson : JSON.stringify(qaReportJson));
    }
    if (youtubeVideoId !== undefined) {
      setCols.push('youtube_video_id = ?');
      args.push(youtubeVideoId);
    }
    if (youtubeUrl !== undefined) {
      setCols.push('youtube_url = ?');
      args.push(youtubeUrl);
    }
    args.push(id, ch, current);

    const res = await db.prepare(
      `UPDATE creator_episodes SET ${setCols.join(', ')} WHERE id = ? AND channel_id = ? AND publish_status = ?`
    ).bind(...args).run();

    if (!res?.success || Number(res?.meta?.changes) !== 1) {
      return { ok: false, code: 'EPISODE_STATE_CAS_CONFLICT', from: current, to: target };
    }
    return { ok: true, episode_id: id, channel_id: ch, prev_status: current, status: target };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', detail: String(err?.message || err).slice(0, 140) };
  }
}

export async function getEpisodeScoped(db, { channelId, episodeId } = {}) {
  const ch = String(channelId || '').trim();
  const id = String(episodeId || '').trim();
  if (!ch || !id) return { ok: false, code: 'EPISODE_SCOPE_REQUIRED', episode: null };
  if (!db || typeof db.prepare !== 'function') return { ok: false, code: 'DB_UNAVAILABLE', episode: null };
  try {
    const row = await db.prepare(
      `SELECT * FROM creator_episodes WHERE id = ? AND channel_id = ? LIMIT 1`
    ).bind(id, ch).first();
    if (!row) return { ok: false, code: 'EPISODE_NOT_FOUND_IN_SCOPE', episode: null };
    return { ok: true, episode: row };
  } catch (err) {
    return { ok: false, code: 'DB_UNAVAILABLE', episode: null, detail: String(err?.message || err).slice(0, 140) };
  }
}
