/**
 * P2Media Clean Architecture — Public Workday Backward-Compatible Facade
 * ======================================================================
 * Thin facade preserving 100% export compatibility while delegating to:
 *   - functions/_domain/workday/workday-policies.js
 *   - functions/_domain/workday/workday-state-machine.js
 *   - functions/_infrastructure/d1/workday-evidence-and-receipts.js
 *   - functions/_infrastructure/d1/workday-state-repository.js
 *   - functions/_application/workday/execute-workday-use-cases.js
 *   - functions/_application/workday/workday-recovery-and-reporting.js
 */

export {
  sanitizeWorkdayArtifactText,
  classifyWorkdayArtifactFailure,
  sanitizeWorkdayFollowUpDependencies,
  isOptionalWorkdayTask,
  resolveTransitiveDependencies,
  workdayPeerContext,
  workdayError,
} from "./_domain/workday/workday-policies.js";

export {
  liveGrantSql,
  followupVerdicts,
  validateWorkdayDependencyArtifacts,
  readWorkdayPublicEvidence,
  workdayTextContinuation,
  reconcileOutcomeUnverifiedTasks,
  recordNaturalWorkdayPublishingDecision,
} from "./_infrastructure/d1/workday-evidence-and-receipts.js";

export {
  queueVerifiedFounderPublicWorkday,
  executePublicWorkdayCloudStage,
} from "./_application/workday/execute-workday-use-cases.js";

export {
  buildStructuredCouncilTransparencyReportAr,
  recoverMissingWorkdayReport,
  dispatchBoundedWorkdayTaskRecovery,
  dispatchProductionContinuationWorkflow,
  runDeterministicWorkdayRecoverySweep,
} from "./_application/workday/workday-recovery-and-reporting.js";
