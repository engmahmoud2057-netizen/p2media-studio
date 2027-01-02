/**
 * P2Media Clean Architecture — Audience Intelligence Backward-Compatible Facade
 * =============================================================================
 */

export {
  REQUIRED_REPORT_TYPES,
  LEARNING_WINDOWS_HOURS,
  SALMA_COMPARISON_DIMENSIONS,
  DEFAULT_PORTFOLIO_ALLOCATION,
  buildScheduledPublishAtIso,
  unavailablePublishSchedule,
  MIN_SAMPLE_PER_COHORT,
  MIN_IMPRESSIONS_FOR_CTR_CONCLUSION,
  parseCsvRows,
  parseNullableNumber,
  normalizeCtrPercent,
  computeImpressionWeightedCtr,
  computeStayedToWatchPct,
  computeViewerAnonId,
  isChannelSelfComment,
  buildKnownSelfViewerAnonIds,
  analyzeYouTubeCohortPerformance,
  OFFICIAL_SHORTS_WINDOW_SOURCE,
} from "./_domain/analytics/audience-policies.js";

export {
  ensureAudienceIntelligenceTables,
  refreshYouTubeAccessToken,
  readPublicYouTubeVideos,
  syncYouTubeReportingJobsAndReports,
  collectOfficialShortsIntelligence,
  syncYouTubeAudienceComments,
} from "./_infrastructure/youtube/youtube-analytics-gateway.js";

export {
  computeOptimalPublishSchedule,
  importYouTubeStudioCsv,
  runSalmaAudienceLearningEngine,
  getOrUpdatePortfolioStrategy,
  loadLatestSalmaFeedbackForAgents,
  loadActiveBanditSummaryForPrompt,
} from "./_application/analytics/salma-audience-learning-use-case.js";
