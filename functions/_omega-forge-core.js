/**
 * P2Media Clean Architecture — OMEGA FORGE Core Backward-Compatible Facade
 * =========================================================================
 */

export {
  FORGE_LAYER_ID,
  FORGE_DAILY_CEILING_REQUESTS,
  FORGE_LAB_ALLOCATION,
  FORGE_MAX_SELF_REPAIR_ATTEMPTS,
  FORGE_CANARY_DEFAULT_PCT,
  FORGE_VISION_DEFER_CAIRO_SLOT,
  FORGE_LIFECYCLE_STAGES,
  FORGE_TERMINAL_STATES,
  sanitizeUntrustedForgeSignal,
  selectForgeCognitiveRoute,
  validatePayloadAgainstSchema,
  resolveToolDependencyGraph,
  escapeTelegramHtml,
  cleanBusinessArabicText,
  buildForgeGate1TelegramMessage,
  formatForgeVisionScoreLabel,
  buildForgeGate2TelegramMessage,
  evaluateCommitCheckRunsStatus,
  TOOL_GAP_REMEDY_CLASSES,
  classifyInFlightOperationalFailure,
  computeForgeProposalSemanticSimilarity,
} from "./_domain/forge/forge-policies.js";

export {
  ensureForgeTables,
  reserveForgeCognitiveBudget,
  registerForgeTool,
  createForgeProposal,
  advanceForgeProposalStage,
  recordForgeSelfRepairAttempt,
  resolveLiveCommitCiStatus,
  dispatchForgeAutoBuilderWorkflow,
  mergeForgeApprovedPr,
} from "./_infrastructure/d1/forge-repository.js";

export {
  processForgeTelegramGateAction,
  executeForgeToolInCanary,
  getForgeOperationalSummary,
  recordInFlightToolGapIfJustified,
  recordForgeProductionOutcomeMeasurement,
  deliverForgeProposalToFounderImmediately,
  proposeAndDeliverForgeInvention,
  drainQueuedForgeProposalsToGate1,
} from "./_application/forge/forge-gates-and-delivery-use-cases.js";
