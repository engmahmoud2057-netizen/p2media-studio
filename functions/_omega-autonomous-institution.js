/**
 * P2Media Clean Architecture — Autonomous Institution Backward-Compatible Facade
 * ============================================================================
 * Preserves 100% named export compatibility while delegating cleanly to:
 *   - functions/_domain/institution/institution-policies.js
 *   - functions/_infrastructure/d1/institution-health-and-alerts-repository.js
 *   - functions/_infrastructure/youtube/channel-stats-sync.js
 *   - functions/_application/institution/freshness-and-sensors-use-cases.js
 *   - functions/_application/institution/operational-context-and-adjudication.js
 *   - functions/_application/institution/problem-ownership-use-cases.js
 *   - functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js
 */

export {
  computeFreshnessClassification,
  classifyMetricValue,
  INSTITUTIONAL_OBJECTIVES,
} from "./_domain/institution/institution-policies.js";

export {
  runLiveProviderQuotaGuardSweep,
  reapStaleIdempotencyLocks,
  emitProactiveInstitutionalAlert,
  measureInstitutionalResourceUsage,
  hasActiveMorningWorkflowRun,
  recoverFailedDailyAuditDelivery,
} from "./_infrastructure/d1/institution-health-and-alerts-repository.js";

export {
  syncAutonomousOperationalFreshness,
  filterRelevantSignalsForChannel,
  syncInstitutionalRadarsAndCompetitiveSensors,
  runAutonomousCreativeIntelligencePipeline,
} from "./_application/institution/freshness-and-sensors-use-cases.js";

export {
  buildVerifiedOperationalContextForDecisions,
  buildRoleSpecificEmployeeContext,
  evaluateAutonomousWorkdayReleaseDecision,
  validateAndRecoverInstitutionalSynthesis,
} from "./_application/institution/operational-context-and-adjudication.js";

export {
  discoverLiveInstitutionalSignals,
  evaluateInstitutionalGoalAlignment,
  runAutonomousProblemOwnershipCycle,
} from "./_application/institution/problem-ownership-use-cases.js";

export {
  recoverAutonomousDailyProductionLifecycle,
  maybeDispatchLateStudioRender,
  maybeRunAfternoonZeroOutputFastTrack,
  maybeReplenishEvergreenReserve,
  runCloudflareHeartbeatSweep,
} from "./_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js";
