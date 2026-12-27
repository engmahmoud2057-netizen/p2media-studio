/**
 * P2Media Clean Architecture — Continuous Assurance Backward-Compatible Facade
 * =============================================================================
 */

export {
  OMEGA_PHASE9_CONSTANTS,
  AUDIT_STATUSES,
  DAILY_RUBRIC_MAX_POINTS,
  BENCHMARK_DOMAINS_11,
  evaluateTelegramConversationalIntelligence,
  PROTECTED_ASSURANCE_CASES,
  assertBenchmarkImmutableForAgents,
  selectDailyBenchmarkSlice,
  EVOLUTION_METRIC_KEYS,
  EVOLUTION_PERIOD_TYPES,
  evaluateEvolutionVerdict,
} from "./_domain/assurance/continuous-assurance-policies.js";

export {
  truthfulOmegaStatus,
  computeDailyPerformanceScorecard,
  runRequirementTraceabilityMonitor,
  detectLongitudinalRegressions,
  inspectCouncilEvidence,
  checkMemoryReferences,
  runDailyAutomatedAudit,
  handleFounderOnDemandAuditPrompt,
  recordEvolutionRollup,
  buildEmployeeIntelligenceProfiles,
  buildEvolutionMonitoringDashboardPayload,
  handleFounderIntelligenceProofPrompt,
} from "./_application/assurance/continuous-assurance-use-cases.js";
