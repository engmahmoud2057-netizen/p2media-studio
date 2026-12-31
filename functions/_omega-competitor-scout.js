/**
 * P2Media Clean Architecture — Competitor Scout Backward-Compatible Facade
 * =========================================================================
 */

export {
  selectDailyScoutQueries,
  selectDailyLongformScoutQueries,
  parseIso8601DurationSec,
  deriveUploadsPlaylistId,
  computeChannelBaselineMedianViews,
  computeOutlierRank,
  detectCrossChannelTrendWaves,
  formatMarwanLongformBrief,
  extractNormalizedArabicTokens,
  isCompetitorVideoEligibleForChannel,
} from "./_domain/analytics/competitor-scout-policies.js";

export {
  watchAndDissectBreakoutVideo,
  runDailyCompetitorVideoScout,
  loadLatestMarwanCompetitorBrief,
  runDailyLongformCompetitorScout,
  loadLatestMarwanLongformBrief,
  buildScalableHistoryForCritic,
  runCouncilCriticPass,
  runSalmaChannelSelfVideoAudit,
  loadLatestSalmaSelfAuditBrief,
  runKhalidChannelRetrospectiveAudit,
  loadLatestKhalidRetrospectiveBrief,
  postJanaFirstCommentsForPublicEpisodes,
} from "./_application/analytics/competitor-scout-use-cases.js";
