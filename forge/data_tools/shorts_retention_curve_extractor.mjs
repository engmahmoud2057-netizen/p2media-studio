const failure = status => ({ ok: false, status, cost_usd: 0 });
const columns = ['elapsedVideoTimeRatio', 'audienceWatchRatio', 'relativeRetentionPerformance'];
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
  && new Date(s).toISOString().slice(0, 10) === s;

export function parseRetention(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) return failure('INVALID_REPORT');
  const { rows, columnHeaders } = report;
  if (rows == null || (Array.isArray(rows) && !rows.length))
    return { ...failure('NO_DATA'), possible_processing_lag_hours: [48, 72] };
  if (!Array.isArray(rows) || (columnHeaders && !Array.isArray(columnHeaders))) return failure('INVALID_REPORT');
  const [x, y, z] = columns.map((name, i) => columnHeaders ? columnHeaders.findIndex(c => c?.name === name) : i);
  if (x < 0 || y < 0) return failure('MISSING_COLUMNS');
  const curve = [], seen = new Set();
  for (const row of rows) {
    if (!Array.isArray(row)) return failure('INVALID_POINT');
    const elapsed = row[x], watch = row[y], relative = row[z] ?? null;
    if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 1 || seen.has(elapsed)
      || !Number.isFinite(watch) || watch < 0
      || (relative !== null && (!Number.isFinite(relative) || relative < 0 || relative > 1)))
      return failure('INVALID_POINT');
    seen.add(elapsed);
    curve.push({ elapsed_ratio: elapsed, audience_watch_ratio: watch, relative_retention: relative });
  }
  curve.sort((a,b) => a.elapsed_ratio - b.elapsed_ratio);
  return { ok: true, status: 'MEASURED', curve, cost_usd: 0 };
}

// Caller resolves channel-bound OAuth. Never accept a URL or credential from the proposal.
export async function executeForgeCapability(input, env = {}, { killSwitchActive = false } = {}) {
  if (killSwitchActive) return failure('BLOCKED_KILL_SWITCH');
  const { video_id, startDate, endDate, channel_id } = input || {};
  if (!/^[\w-]{11}$/.test(video_id || '') || typeof video_id !== 'string'
      || !validDate(startDate) || !validDate(endDate) || startDate > endDate) return failure('INVALID_REQUEST');
  const { accessToken, youtubeChannelId, channelId } = env;
  if (!channelId || channel_id !== channelId || !/^UC[\w-]{22}$/.test(youtubeChannelId)) return failure('CHANNEL_MISMATCH');
  if (!accessToken) return failure('AUTH_REQUIRED');
  const query = new URLSearchParams({ ids: 'channel==' + youtubeChannelId, startDate, endDate,
    dimensions: columns[0], metrics: columns.slice(1).join(','), filters: 'video==' + video_id });
  try {
    const r = await fetch('https://youtubeanalytics.googleapis.com/v2/reports?' + query,
      { redirect: 'manual', headers: { Authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      if (r.status === 403) {
        const detail = await r.text();
        return failure(/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(detail)
          ? 'YT_ANALYTICS_SCOPE_REQUIRED' : 'FORBIDDEN');
      }
      return failure(({ 401: 'AUTH_REQUIRED', 429: 'RATE_LIMITED' })[r.status] || 'HTTP_' + r.status);
    }
    return parseRetention(await r.json());
  } catch (err) {
    return failure(['AbortError','TimeoutError'].includes(err?.name) ? 'TIMEOUT' :
      err instanceof SyntaxError ? 'INVALID_REPORT' : 'NETWORK_ERROR');
  }
}
