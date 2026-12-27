/**
 * P2Media Clean Architecture — Dual Intelligence Backward-Compatible Facade
 * =========================================================================
 * Preserves 100% named export compatibility while delegating cleanly to:
 *   - functions/_domain/provider/dual-routing-policies.js
 *   - functions/_infrastructure/d1/dual-state-and-quota-repository.js
 *   - functions/_infrastructure/providers/sandbase-gateway.js
 *   - functions/_infrastructure/providers/gemini-emergency-and-arena-gateway.js
 *   - functions/_application/provider/dual-prompt-and-context-helpers.js
 *   - functions/_application/provider/private-telegram-reasoning-use-case.js
 *   - functions/_application/provider/execute-dual-reasoning-use-case.js
 *   - functions/_application/provider/public-workday-council-use-cases.js
 *   - functions/_application/provider/dual-router-and-verification-use-cases.js
 */

export {
  DUAL_INTELLIGENCE_MODES,
  DEEPSEEK_FREE_MODEL_ID,
  DEEPSEEK_PAID_MODEL_ID,
  DEEPSEEK_OPENROUTER_ENDPOINTS_URL,
  DEEPSEEK_OPENROUTER_CHAT_URL,
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  DEEPSEEK_SANDBASE_PAID_MODEL_ID,
  DEEPSEEK_SANDBASE_ECONOMY_MODEL_ID,
  DEEPSEEK_SANDBASE_MODELS_URL,
  DEEPSEEK_SANDBASE_CHAT_URL,
  DEEPSEEK_ORCAROUTER_PUBLIC_PACKAGE_URL,
  DEEPSEEK_ORCAROUTER_ENDPOINTS_URL,
  DEEPSEEK_OFFICIAL_RELEASES_URL,
  publicAlternates,
  ALLOWED_FREE_DEEPSEEK_MODEL_IDS,
  DEEPSEEK_SANDBASE_ACCOUNT_POLICY,
  isSandBaseSilverTier,
  resolveSandBaseDailyFreeLimit,
  matchesQualifiedGeminiModel,
  DEEPSEEK_OPENROUTER_ACCOUNT_POLICY,
  FREE_DEEPSEEK_PROVIDER_ADAPTERS,
  DUAL_FORBIDDEN_FALLBACK_PROVIDERS,
  resolveTelegramFreeGeminiApiKey,
  isFounderAuthorizedSandBaseFallback,
  resolveDualIntelligenceMode,
  resolveDeepSeekProvider,
  assertZeroCostDeepSeekModel,
  COUNCIL_RECEIPT_UUID,
  classifyAuthorizedCouncilRecovery,
  isAuthorizedCouncilRecoveryReceipt,
  PUBLIC_WORKDAY_READ_TOOLS,
  isTransientText,
  BACKUP_GEMINI_EMERGENCY_MODELS,
  computePaidProbeTimeoutMs,
  PRIVATE_TELEGRAM_CAPABILITIES,
  planBackupGeminiEmergencyAttempts,
  shouldSkipDegradedSandBaseFreeForTelegram,
  resolveTelegramPaidEmergencyPlan,
  classifyPrivateTelegramExhaustionReason,
  extractPriorCouncilTimeoutInfo,
  retryCheckpoint,
  buildSandBaseTextPayload,
  evaluateDualQualificationResults,
  DUAL_INTELLIGENCE_CAPABILITIES,
} from "./_domain/provider/dual-routing-policies.js";

export {
  QUALIFIED_FREE_GEMINI_FLASH_MODELS,
  parseQualifiedGeminiModels,
  withSandBaseBackoff,
} from "./_infrastructure/providers/provider-runtime-helpers.js";

export {
  reserveStudioGemini,
  readPrivateTelegramProviderCooldown,
  ensureDualIntelligenceTables,
  sanitizeScopedReasoningContext,
  getDeepSeekDailyQuotaUsage,
  recordDeepSeekQuotaTelemetry,
  healExpiredProviderCooldowns,
  getProviderHealth,
  markProviderCooldown,
  recordSandBaseTransientFailure,
  clearProviderCooldown,
  claimTimedOutCouncil,
  checkpointReasoningTask,
} from "./_infrastructure/d1/dual-state-and-quota-repository.js";

export {
  verifyDeepSeekFreeAvailability,
  callDeepSeekProvider,
  runContinuousDeepSeekProviderDiscovery,
  verifySandBaseSilverQualification,
} from "./_infrastructure/providers/sandbase-gateway.js";

export {
  callBackupGeminiEmergency,
  executePinnedArenaGeminiModel,
} from "./_infrastructure/providers/gemini-emergency-and-arena-gateway.js";

export {
  normalizeBackupCouncilJson,
  publicCouncilPrompt,
} from "./_application/provider/dual-prompt-and-context-helpers.js";

export {
  runPrivateTelegramGemini,
} from "./_application/provider/private-telegram-reasoning-use-case.js";

export {
  executePublicAudienceSummary,
  executePublicTrendAnalysis,
  executePublicCouncilDecision,
  executePublicCouncilQaChallenge,
  executePublicWorkdayStage,
  executeArenaPublicReasoning,
} from "./_application/provider/public-workday-council-use-cases.js";

export {
  executeDualReasoning,
  resumeCheckpointedReasoningTasks,
} from "./_application/provider/execute-dual-reasoning-use-case.js";

export {
  getDualIntelligenceStatus,
  runDualIntelligenceCapability,
  runDualIntelligenceCapabilityWithTools,
  executeBidirectionalDualRouter,
  runBidirectionalRouterVerification,
  runDurableEmployeeReasoning,
} from "./_application/provider/dual-router-and-verification-use-cases.js";
