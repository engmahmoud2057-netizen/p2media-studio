/**
 * P2Media Clean Architecture — Bounded Recursive Learning Backward-Compatible Facade
 * ===================================================================================
 */

export {
  OMEGA_PHASE5_CONSTANTS,
  MUTABLE_STRATEGY_DOMAINS,
  IMMUTABLE_GOVERNANCE_MODULES,
  SKILL_CATEGORIES,
  PHASE5_TOOL_AUDIT,
  assertMutableStrategyOnly,
  guardHeldOutBenchmarkAccess,
} from "./_domain/learning/bounded-recursive-policies.js";

export {
  registerStrategyGenome,
  proposeRecursiveLearningImprovement,
  generateAutonomousCurriculum,
  evaluateStrategyOnTaskSet,
  runChampionVsChallengerEvaluation,
  authorizeStrategyPromotion,
  rollbackStrategyToParent,
  proposeReusableSkill,
  runOmegaAblationSuite,
  enforceLongTermLearningHygiene,
} from "./_application/learning/bounded-recursive-use-cases.js";
