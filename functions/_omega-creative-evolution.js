/**
 * P2Media Clean Architecture — Creative Evolution Backward-Compatible Facade
 * ===========================================================================
 */

export {
  IP_CATEGORIES,
  BUSINESS_CATEGORIES,
  CANONICAL_ZOZO_LOCKED,
  REQUIRED_GENOME_FIELDS,
  semanticSimilarityAr,
  buildNicheCellKey,
} from "./_domain/creative/creative-evolution-policies.js";

export {
  ensureOmegaPhase3Tables,
  upsertMapElitesArchive,
} from "./_infrastructure/d1/creative-evolution-repository.js";

export {
  createCreativeGenome,
  mutateCreativeGenome,
  recombineCreativeGenomes,
  proposeOriginalIP,
  evaluateGenomeIndependently,
  runIndependentCreativeCompetition,
  scanFutureRadarSignals,
  generateBusinessDiscoveryProposal,
} from "./_application/creative/creative-evolution-use-cases.js";
