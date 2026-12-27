/**
 * P2Media Clean Architecture — FRACTAL Engine Backward-Compatible Facade
 * =======================================================================
 */

export {
  OMEGA_FRACTAL_CONSTANTS,
  FRACTAL_CURRICULUM_DOMAINS,
  DISTILLATION_ARTIFACT_KINDS,
  detectCircularSkillDependencies,
} from "./_domain/learning/fractal-policies.js";

export {
  listVerifiedFractalSkills,
  registerCompositionalSkillNode,
  propagateEvidenceInvalidationCascade,
  detectAndQuarantineStaleSkills,
  rollbackSkillNode,
} from "./_infrastructure/d1/fractal-skill-repository.js";

export {
  proposeAndEvaluateSkillComposition,
  runBoundedCompoundingLoop,
  allocateGenuineSavingsReinvestment,
  generateWeaknessTargetedFractalCurriculum,
  distillRepeatedReasoningToDeterministicRule,
  detectStagnationAndRecommend,
  shareCrossEmployeeExpertisePreservingSpecialization,
  recordAndEvaluateGrowthTrajectory,
  runDailyFractalLearningHook,
  handleFounderFractalPrompt,
  quarantineStaleFractalSkillsForChannel,
} from "./_application/learning/fractal-engine-use-cases.js";
