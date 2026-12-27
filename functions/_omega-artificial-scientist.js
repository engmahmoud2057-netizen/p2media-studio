/**
 * P2Media Clean Architecture — Artificial Scientist Backward-Compatible Facade
 * ============================================================================
 */

export {
  MIN_CALIBRATION_SAMPLES_FOR_RANKING,
  MIN_EXPERIMENT_SAMPLES_PER_ARM,
  MIN_BANDIT_SAMPLES_PER_ARM,
  YOUTUBE_DATA_RETENTION_MAX_DAYS,
  MIN_MATURE_OBSERVATION_HOURS,
  SCIENTIFIC_EXPERIMENT_STAGES,
  OFFICIAL_METRIC_KEYS,
  normalizeOfficialYouTubeMetrics,
  attemptMutatePrediction,
} from "./_domain/science/artificial-scientist-policies.js";

export {
  ensureOmegaPhase4Tables,
  upsertChannelWorldModel,
  recordImmutablePrediction,
  evaluatePredictionOutcome,
  computeEmployeeCalibration,
} from "./_infrastructure/d1/artificial-scientist-repository.js";

export {
  preregisterScientificExperiment,
  evaluateScientificExperimentIndependently,
  evaluateBanditVsSimplerBaseline,
  generateSyntheticPreliminaryHypothesis,
  promotePreregisteredExperimentToEligible,
  assignEpisodeToOperationalExperiment,
  recordExperimentLearningTransition,
  advanceOperationalExperimentsLifecycle,
} from "./_application/science/artificial-scientist-use-cases.js";
