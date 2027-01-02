/**
 * P2Media Clean Architecture — Founder-authorized paid emergency spend limits (Pure Domain, zero I/O)
 * ===================================================================================================
 * Single owner of the daily cap. The ledger fuse, the provider catalog and the dashboard all read it from here.
 */

/** Used only when `P2MEDIA_EMERGENCY_DAILY_CAP_USD` is missing or unreadable, so a lost config never widens spend. */
export const DEFAULT_EMERGENCY_DAILY_CAP_USD = 0.20;
/** Founder decision 2027-01-02: at most $1.00 per UTC day, whatever the configured value says. */
export const HARD_MAX_EMERGENCY_DAILY_CAP_USD = 1.00;

export function resolveEmergencyDailyCapUsd(env = {}) {
  const raw = Number(env?.P2MEDIA_EMERGENCY_DAILY_CAP_USD);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_EMERGENCY_DAILY_CAP_USD;
  return Math.min(HARD_MAX_EMERGENCY_DAILY_CAP_USD, Math.max(0.01, Number(raw.toFixed(4))));
}
