/**
 * P2Media Clean Architecture — Collective Brain Backward-Compatible Facade
 * ========================================================================
 */

export {
  OMEGA_EMBEDDING_VERSION,
  MAX_COLLAB_PARTICIPANTS,
  MAX_COLLAB_ROUNDS,
  KNOWLEDGE_SCOPES,
  KNOWLEDGE_CLASSES,
  DISCOVERY_TYPES,
  META_CONTROLLER_METHODS,
  containsCredentialPattern,
  detectPromptInjection,
  sanitizeUntrustedExternalText,
  normalizeArabicForNgrams,
  extractCharNgrams,
  buildCharNgramVector,
  selectMinimumSufficientMethod,
  detectCircularDelegation,
} from "./_domain/knowledge/collective-brain-policies.js";

export {
  ensureOmegaPhase2Tables,
  recordInstitutionalKnowledge,
  retrieveInstitutionalKnowledge,
  markKnowledgeSourceDeleted,
  reindexStaleEmbeddingVersions,
} from "./_infrastructure/d1/collective-brain-repository.js";

export {
  runAutonomousCuriosityScan,
  runBoundedCollaboration,
  proposeFromCouncilObservations,
} from "./_application/knowledge/collective-brain-use-cases.js";
