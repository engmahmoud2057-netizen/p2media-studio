/**
 * P2Media Clean Architecture — OMEGA Foundation Backward-Compatible Facade
 * =======================================================================
 */

export {
  OMEGA_CONTRACT_POLICY,
  OMEGA_SHARED_SANDBASE_CATEGORY,
  OMEGA_DEFAULT_FEATURE_FLAGS,
  OMEGA_ALLOWED_CALL_CATEGORIES,
  OMEGA_TASK_TRANSITIONS,
  OMEGA_EXPERIMENT_TRANSITIONS,
  createCorrelationId,
  resolveOmegaFeatureFlags,
  isOmegaFeatureEnabled,
  inspectPreviewIsolation,
} from "./_domain/governance/omega-foundation-policies.js";

export {
  assertOmegaContractInvariants,
  ensureOmegaTables,
  getOmegaControlState,
  writeOmegaAuditLog,
  claimIdempotencyKey,
  completeIdempotencyKey,
  publishOmegaEvent,
  recordOmegaEvidence,
  registerOmegaStrategy,
  createOmegaExperiment,
  transitionOmegaExperiment,
  createOmegaTask,
  transitionOmegaTask,
  acquireOmegaExecutionLease,
  assertOmegaLeaseActive,
  reserveOmegaBudget,
  reconcileOmegaBudget,
  releaseOmegaBudget,
  getOmegaBudgetSummary,
  recordExternalRequestIntent,
  triggerOmegaEmergencyKillSwitch,
} from "./_infrastructure/d1/omega-foundation-repository.js";
