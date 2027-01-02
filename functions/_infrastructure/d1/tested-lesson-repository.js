/**
 * P2Media Clean Architecture — Tested lessons read model (Infrastructure, read only)
 * The lesson is saved inside its episode, so its history is the episodes themselves and can never drift from them.
 */
import { judgeLessons } from '../../_domain/learning/tested-lesson-policy.js';

export async function loadJudgedLessons(db, channelId) {
  const { results } = await db.prepare(
    `SELECT json_extract(e.script_json, '$.tested_lesson') AS lesson, json_extract(e.script_json, '$.scheduled_publish_at') AS published_at,
            e.created_at, s.evaluated_at, s.views, s.engaged_views, s.stayed_to_watch_pct, s.avg_pct_viewed
       FROM creator_episodes e
       LEFT JOIN yt_shorts_intelligence s ON s.channel_id = e.channel_id AND s.video_id = e.youtube_video_id AND s.window_label = 'rolling_28d'
      WHERE e.channel_id = ? AND COALESCE(e.format, 'short') = 'short' AND json_valid(e.script_json)
        AND COALESCE(TRIM(e.youtube_video_id), '') <> ''
      ORDER BY e.created_at DESC LIMIT 90`
  ).bind(channelId).all();
  return judgeLessons(results.reverse().map((row) => ({ ...row, lesson: row.lesson ? JSON.parse(row.lesson) : null })));
}
