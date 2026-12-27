/**
 * P2Media Clean Architecture — Live Orchestrator Backward-Compatible Facade
 * ==========================================================================
 */

export {
  OMEGA_OPERATING_MODES,
  PROTECTION_TRIGGER_TYPES,
  LIVE_ACTIVATION_CONSTANTS,
  PROVENANCE_CLASSES,
  VIDEO_LINEAGE_STAGES,
  LEARNING_PROOF_STATUSES,
  classifyExecutionProvenance,
  classifyEpisodeOmegaLabel,
  DYNAMIC_PUBLISHING_CONSTANTS,
  SELECTIVE_TASK_LAYER_PROFILES,
} from "./_domain/orchestration/live-activation-policies.js";

export {
  applyFounderLiveRiskDecision,
  ensureLiveActivationTables,
  getOmegaActivationState,
  evaluateChannelControlScope,
  setOmegaOperatingMode,
  markCanaryValidated,
  triggerAutomaticProtectionFallback,
} from "./_infrastructure/d1/live-activation-state-repository.js";

export {
  recordIntelligenceExecutionTrace,
  recordVideoIntelligenceLineageStage,
  recordLearningProofChain,
  buildVerifiedRuntimeIntelligenceSignature,
  auditAllOmegaFeatureFlags,
  ingestValidatedHistoricalEvidence,
  executeP0NonDestructiveRecovery,
  quarantineUnauthorizedOmegaTasks,
} from "./_infrastructure/d1/live-lineage-and-recovery-repository.js";

export {
  runPreMeetingIntelligenceEnrichment,
  runPostMeetingIntelligenceRecording,
  runEpisodeLifecycleIntelligenceHook,
  assertDynamicPublishingAuthorized,
  evaluateAndTriggerEventDrivenProduction,
  computeDynamicPublishingScheduleAndFrequency,
  rescheduleUnpublishedEpisodeAutonomously,
  authorizeAutonomousPublishExecution,
  orchestrateSelectiveLayersExecution,
} from "./_application/orchestration/live-lifecycle-and-publishing-use-cases.js";
