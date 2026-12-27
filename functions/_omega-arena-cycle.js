/**
 * P2Media Clean Architecture — Arena Cycle Backward-Compatible Facade
 * ====================================================================
 */

export {
  ARENA_TOOL_CATALOG,
  normalizeArenaTool,
} from "./_domain/arena/arena-policies.js";

export {
  openVerifiedArenaSandbox,
  lookupPublicQuranAyah,
  recordArenaAuditBundle,
  listArenaCycleState,
  diagnosticInputs,
  arenaWeekHistory,
  listArenaPersistentTools,
  getArenaConfirmatoryState,
} from "./_infrastructure/arena/arena-sandbox-and-model-gateway.js";

export {
  runArenaDiscoverAndPlan,
  runArenaSpecialistStep,
  settleArenaArtifactExperiment,
  runArenaPairedUnseenTrials,
  stageArenaSynapseTransfer,
  verifyArenaSynapseAndLearningChain,
  registerAndComposeArenaFractal,
  getArenaAcceptanceStatus,
  runArenaDiscoverOnly,
  runArenaPlanFromDiscovery,
  runArenaDistillSynapse,
  runArenaSingleUnseenTrial,
  runArenaProposeFractal,
  runArenaCausalConditionTrial,
  runArenaAutonomousAdaptation,
} from "./_application/arena/arena-cycle-use-cases.js";
