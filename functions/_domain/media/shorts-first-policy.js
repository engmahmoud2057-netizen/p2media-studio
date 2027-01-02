/**
 * P2Media Clean Architecture — Shorts first (Pure Domain, zero I/O)
 * =================================================================
 * Founder order 2027-01-02: a long episode is never public before the day's first Short, on any channel.
 * The long one is already written after the Shorts are uploaded; this rule also covers the hour each one opens to viewers.
 */
import { buildScheduledPublishAtIso } from '../analytics/audience-policies.js';

const cairoDateOf = (ms) => new Date(ms + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);
const cairoTimeOf = (ms) => new Date(ms + 2 * 60 * 60 * 1000).toISOString().slice(11, 16);

/** When an uploaded Short opens to viewers. A planned hour that passed before the upload was moved by the Studio to its next day. */
function opensAtMs({ publish_status: status, scheduled_publish_at: planned, recommended_time: chosen, updated_at: uploadedAt }) {
  const plannedMs = Date.parse(planned || '');
  if (status !== 'youtube_upload_scheduled' || !Number.isFinite(plannedMs)) return 0;
  const uploadedMs = Date.parse(uploadedAt || '');
  if (!Number.isFinite(uploadedMs) || plannedMs - uploadedMs >= 10 * 60000) return plannedMs;
  const moved = buildScheduledPublishAtIso(/^\d{1,2}:\d{2}$/.test(chosen || '') ? chosen : cairoTimeOf(plannedMs), {
    baseDateCairo: cairoDateOf(uploadedMs), nowMs: uploadedMs, rollToNextDay: true,
  });
  return Date.parse(moved.scheduled_publish_at_utc || planned);
}

/** The moment the first of the day's uploaded Shorts is public; 0 when one already is. */
export function firstShortPublicAtMs(shorts = []) {
  return shorts.length ? Math.min(...shorts.map(opensAtMs)) : 0;
}
