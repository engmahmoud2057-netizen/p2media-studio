/**
 * P2Media Clean Architecture — Competitor Scout Backward-Compatible Facade
 * =========================================================================
 */

export {
  selectDailyScoutQueries,
  deriveUploadsPlaylistId,
  computeChannelBaselineMedianViews,
  computeOutlierRank,
  detectCrossChannelTrendWaves,
  extractNormalizedArabicTokens,
  isCompetitorVideoEligibleForChannel,
} from "./_domain/analytics/competitor-scout-policies.js";

export {
  watchAndDissectBreakoutVideo,
  runDailyCompetitorVideoScout,
  loadLatestMarwanCompetitorBrief,
  buildScalableHistoryForCritic,
  runCouncilCriticPass,
  runSalmaChannelSelfVideoAudit,
  loadLatestSalmaSelfAuditBrief,
  runKhalidChannelRetrospectiveAudit,
  loadLatestKhalidRetrospectiveBrief,
  postJanaFirstCommentsForPublicEpisodes,
} from "./_application/analytics/competitor-scout-use-cases.js";
