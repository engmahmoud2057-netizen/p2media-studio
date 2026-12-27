/**
 * P2Media Clean Architecture — Live Activation & Provenance Pure Policies (Domain)
 * =================================================================================
 * 100% pure zero-I/O operating modes, trigger enums, provenance & label classifiers.
 */

export const OMEGA_OPERATING_MODES = Object.freeze({
  LEGACY: 'LEGACY',
  SHADOW: 'SHADOW',
  LIVE_CANARY: 'LIVE_CANARY',
  LIVE_ADAPTIVE: 'LIVE_ADAPTIVE',
});
export const VALID_MODES = new Set(Object.values(OMEGA_OPERATING_MODES));
export const FOUNDER_LIVE_SCOPE = 'founder_live_adaptive_risk';
export const founderLiveKey = (sha) => `${FOUNDER_LIVE_SCOPE}:${sha}`;

// Caller must authenticate a direct, fresh founder command before issuing or revoking this grant.

export const PROTECTION_TRIGGER_TYPES = Object.freeze([
  'SECURITY_VIOLATION',
  'PRODUCTION_REGRESSION',
  'PUBLISHING_FAILURE',
  'RESOURCE_OVERRUN',
  'DATA_INTEGRITY_ERROR',
]);
export const PROTECTION_TRIGGER_SET = new Set(PROTECTION_TRIGGER_TYPES);

export const LIVE_ACTIVATION_CONSTANTS = Object.freeze({
  MANDATORY_CANARY_OBSERVATION_HOURS: 24,
  MAX_INJECTED_INTELLIGENCE_CHARS: 2400,
  ADDITIONAL_SPEND_USD: 0,
  DEFAULT_OPERATING_MODE: 'LEGACY',
  DESTRUCTIVE_AUTO_ROLLBACK_ALLOWED: false,
  STOP_BEFORE_PHASES_12_13: true,
});

export function nowIso() {
  // Always use unambiguous UTC ISO-8601 to match omega_execution_traces & signed evaluator receipts
  return new Date().toISOString();
}

export function safeJsonParse(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

export function cosineVec(a = {}, b = {}) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  return (na > 0 && nb > 0) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}


export const PROVENANCE_CLASSES = Object.freeze({
  LIVE_OMEGA: 'LIVE_OMEGA',
  PARTIAL_OMEGA: 'PARTIAL_OMEGA',
  LEGACY_FALLBACK: 'LEGACY_FALLBACK',
  SHADOW: 'SHADOW',
  NOT_EXECUTED: 'NOT_EXECUTED',
});

export const VIDEO_LINEAGE_STAGES = Object.freeze([
  'council',
  'opportunity',
  'idea',
  'script',
  'direction',
  'production',
  'qa',
  'publishing',
  'analytics',
  'learning',
]);
export const VIDEO_STAGE_SET = new Set(VIDEO_LINEAGE_STAGES);

export const LEARNING_PROOF_STATUSES = Object.freeze([
  'PROPOSED',
  'VALIDATED',
  'APPLIED',
  'SUCCESSFUL',
  'REJECTED',
  'PENDING',
]);
export const LEARNING_STATUS_SET = new Set(LEARNING_PROOF_STATUSES);

/**
 * 1A. Strict Provenance Classification:
 *     A feature flag alone NEVER proves intelligence usage!
 */
export function classifyExecutionProvenance({
  activeProductionMode = 'LEGACY',
  activatedModules = [],
  expectedCoreModules = ['omega_foundation', 'synapse', 'fractal'],
  decisionActuallyExecuted = false,
  fallbackReason = null,
  verifiedModelResponse = false,
} = {}) {
  const mode = String(activeProductionMode || 'LEGACY').toUpperCase();
  const mods = Array.isArray(activatedModules) ? activatedModules.filter(Boolean) : [];
  if (mode === 'DISABLED' || mode === 'NOT_EXECUTED') return PROVENANCE_CLASSES.NOT_EXECUTED;
  if (fallbackReason) return PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'LEGACY') return mods.length === 0 ? PROVENANCE_CLASSES.NOT_EXECUTED : PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'SHADOW') return mods.length > 0 ? PROVENANCE_CLASSES.SHADOW : PROVENANCE_CLASSES.NOT_EXECUTED;
  if (!decisionActuallyExecuted || mods.length === 0) return PROVENANCE_CLASSES.NOT_EXECUTED;
  const modSet = new Set(mods);
  const coreHitCount = expectedCoreModules.filter((m) => modSet.has(m)).length;
  if (verifiedModelResponse && coreHitCount >= expectedCoreModules.length) return PROVENANCE_CLASSES.LIVE_OMEGA;
  return PROVENANCE_CLASSES.PARTIAL_OMEGA;
}

/**
 * 1B. Record complete 16-field Intelligence Execution Trace.
 */

export function classifyEpisodeOmegaLabel(stagesMap = {}) {
  const entries = Object.values(stagesMap || {});
  if (entries.length === 0) return 'NOT_OMEGA_POWERED_MODULES_BYPASSED';
  const liveStages = entries.filter((s) => s && (s.provenance_class === 'LIVE_OMEGA' || s.provenance_class === 'PARTIAL_OMEGA') && Array.isArray(s.modules) && s.modules.length > 0);
  const fullLiveStages = entries.filter((s) => s && s.provenance_class === 'LIVE_OMEGA');
  const fallbackOnly = entries.every((s) => s && (s.provenance_class === 'LEGACY_FALLBACK' || s.provenance_class === 'NOT_EXECUTED'));
  if (fallbackOnly || liveStages.length === 0) return 'NOT_OMEGA_POWERED_MODULES_BYPASSED';
  if (fullLiveStages.length >= 3 && liveStages.length >= 5) return 'OMEGA_POWERED_VERIFIED';
  return 'PARTIAL_OMEGA_VERIFIED';
}

/**
 * 2B. Record & update 10-stage Production-to-Intelligence Video Lineage.
 */

export const DYNAMIC_PUBLISHING_CONSTANTS = Object.freeze({
  REQUIRED_OPERATING_MODE: 'LIVE_ADAPTIVE',
  EXPANDS_LIVE_CANARY: false,
  SCHEDULED_MEETINGS_RESTRICT_OPPORTUNITIES: false,
  ADDITIONAL_SPEND_USD_MAX: 0,
  DEFAULT_DAILY_PUBLISH_LIMIT: 2,
  MIN_DAILY_FREQUENCY: 1,
  MAX_DAILY_FREQUENCY: 4,
  MIN_YPP_SCORE: 80,
  DUPLICATE_SIMILARITY_THRESHOLD: 0.78,
  MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT: 3,
});

export const UNPUBLISHED_RESCHEDULABLE_STATUSES = new Set([
  'ypp_approved_ready_to_render',
  'remediated_ready_to_rerender',
  'scheduled',
  'paused_quota_resume_pending',
  'draft',
]);


export function observedNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * P0 Non-Destructive Incident Recovery:
 * - Preserves EVERY original contaminated record in `omega_audit_log` (ZERO forensic deletion!).
 * - Restores unauthorized contaminated title mutations on UNPUBLISHED episodes only.
 * - Non-destructively quarantines contaminated `creator_agent_memory` and `omega_knowledge` rows.
 * - Refreshes channel-isolated `omega_knowledge` with honest Thumbnail CTR vs Shorts Feed caveats.
 */

export const SELECTIVE_TASK_LAYER_PROFILES = Object.freeze({
  telegram_read_only: Object.freeze(['L01', 'L04', 'L08', 'L09']),
  telegram_executive_action: Object.freeze(['L01', 'L03', 'L04', 'L08', 'L09']),
  creative_discovery_pipeline: Object.freeze(['L01', 'L02', 'L03', 'L05', 'L06', 'L07']),
  episode_production_release: Object.freeze(['L01', 'L03', 'L05', 'L06', 'L07', 'L08', 'L11']),
  scientific_experiment_cycle: Object.freeze(['L01', 'L02', 'L05', 'L08', 'L10']),
  forge_invention_lifecycle: Object.freeze(['L01', 'L02', 'L04', 'L07', 'L08', 'L12']),
  daily_institutional_ops: Object.freeze(['L01', 'L02', 'L03', 'L05', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12']),
});

/**
 * Durable, Selective Cross-Layer Orchestrator (`L01`–`L12`):
 *  - Activates ONLY the layers justified by `taskKind` (never forces all 12 layers on every task).
 *  - Enforces kill-switch & paused-channel resource admission + $0.00 spend.
 *  - Persists per-layer durable checkpoints in `omega_idempotency_keys` so crash/timeout
 *    recovery resumes cleanly from the exact next unfinished layer without duplicating completed layers.
 *  - Emits structured event provenance via `publishOmegaEvent` + `writeOmegaAuditLog`.
 */
