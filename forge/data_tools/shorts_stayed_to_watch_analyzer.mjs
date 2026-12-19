// YouTube Studio export only. Engaged views / views is not the swipe decision rate.
const failure = status => ({ ok: false, status, stayed_to_watch_pct: null, cost_usd: 0 });
const percent = n => Number.isFinite(n) && n >= 0 && n <= 100;

export function analyzeStayed(current, previous) {
  if (current?.stayed_to_watch_pct == null) return failure('STUDIO_EXPORT_REQUIRED');
  const rate = current.stayed_to_watch_pct, swipe = current.swiped_away_pct;
  if (!percent(rate) || (swipe != null && (!percent(swipe) || Math.abs(rate + swipe - 100) > 0.11)))
    return failure('INVALID_STUDIO_METRICS');
  const prior = previous?.stayed_to_watch_pct;
  const comparable = percent(prior) && previous.report_date < current.report_date
    && previous.video_id === current.video_id && previous.channel_id === current.channel_id;
  return { ok: true, status: 'MEASURED', source: 'yt_studio_csv_imports', report_date: current.report_date,
    stayed_to_watch_pct: rate, swiped_away_pct: swipe ?? null,
    change_percentage_points: comparable ? Number((rate - prior).toFixed(6)) : null, cost_usd: 0 };
}

export async function executeForgeCapability(input, env = {}, { killSwitchActive = false } = {}) {
  if (killSwitchActive) return failure('BLOCKED_KILL_SWITCH');
  const { channel_id, video_id } = input || {};
  if (!channel_id || channel_id !== env.channelId || typeof video_id !== 'string'
      || !/^[\w-]{11}$/.test(video_id)) return failure('INVALID_REQUEST');
  try {
    const { results } = await env.DB.prepare(
      'SELECT channel_id, video_id, report_date, stayed_to_watch_pct, swiped_away_pct, shown_in_feed, impressions, ctr_pct FROM yt_studio_csv_imports WHERE channel_id = ? AND video_id = ? ORDER BY report_date DESC LIMIT 2'
    ).bind(channel_id, video_id).all();
    if (!Array.isArray(results) || results.some(r => r.channel_id !== channel_id || r.video_id !== video_id))
      return failure('INVALID_STUDIO_RESULT');
    return { ...analyzeStayed(...results), studio: results[0] ?? null };
  } catch { return failure('STUDIO_READ_FAILED'); }
}
