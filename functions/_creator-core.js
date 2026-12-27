/**
 * P2Media Clean Architecture — CreatorOS Core Backward-Compatible Facade
 * ======================================================================
 */

export {
  CREATOR_OS_VERSION,
  IMMUTABLE_QUALITY_GATES,
  assertImmutableQualityThresholds,
  getCairoSeasonContext,
  AI_COMEDY_CLICHE_BANLIST,
  GOLD_CAIRO_SITCOM_EXAMPLES,
  TASK_HELPER_PODS,
  formatHelperPodBrief,
  CREATOR_AGENTS_10,
  CANONICAL_AGENT_BY_ID,
  getCanonicalEmployee,
  getExplicitlyAddressedEmployeeIds,
  assertCanonicalEmployeeIdentity,
  detectCrossChannelContamination,
  ZOZO_CANONICAL_CHARACTER_BIBLE,
  P2TECH_YT_CHARACTER_BIBLE,
  TAMANINA_CHANNEL_BIBLE,
  DEFAULT_CHANNELS,
  cairoNow,
  uid,
  jsonResponse,
  constantTimeEq,
  IMMUTABLE_HARD_RED_LINES_AR,
  detectReligiousModestyViolation,
  extractJsonSafe,
  runYppMonetizationAudit,
  evaluateAlgorithmAudienceFit,
  computeYppProgress,
  resolveYouTubeOAuthCredentials,
} from "./_domain/media/creator-core-policies.js";

export {
  isAuthorizedRequest,
  isStrictFounderAuthorized,
  ensureCreatorTables,
  recordAgentMemory,
  loadAgentMemoryContext,
  resolveChannelGeminiApiKeyAsync,
  resolveYouTubeOAuthCredentialsAsync,
} from "./_infrastructure/d1/creator-core-repository.js";

export {
  GEMINI_MODELS,
  CREATIVE_WRITER_MODELS,
  PAID_TIER_FLAGSHIP_MODELS,
  GROQ_MODELS,
  callGeminiCreator,
  fetchLiveArabicTrends,
  researchLiveTagsAndHashtags,
} from "./_infrastructure/providers/gemini-creator-and-trends-gateway.js";
