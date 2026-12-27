/**
 * P2Media R003 — Versioned Read API Contract Validator & Compatibility Negotiator (Pure Domain)
 * ==============================================================================================
 * Pure zero-I/O module (DIP compliant: no D1, HTTP, SDK, or UI adapter imports).
 * Shared contract semantics agreed between Neon (backend) and Astra (UI) for R003 G01-G08.
 */

export const R003_READ_CONTRACT_ID = 'p2media.r003.read_api';
export const R003_READ_CONTRACT_VERSION = '2.0.0-draft.1';
export const R003_SCOPE_ORDER = Object.freeze(['tenant', 'business']);

export const R003_AVAILABILITY_STATES = Object.freeze([
  'loading',
  'ready',
  'empty',
  'partial',
  'stale',
  'error',
  'denied',
]);

export const R003_PROFILE_TYPES = Object.freeze(['media', 'travel', 'commerce']);
export const R003_RUN_STATES = Object.freeze(['pending', 'active', 'paused', 'completed', 'failed']);
export const R003_TASK_STATES = Object.freeze(['pending', 'running', 'blocked', 'completed', 'failed']);
export const R003_EFFECT_STATES = Object.freeze([
  'not_attempted',
  'render_pending',
  'render_confirmed',
  'publish_pending',
  'publish_unknown',
  'publish_confirmed',
  'failed',
]);
export const R003_RECEIPT_OPERATIONS = Object.freeze(['render', 'publish', 'booking', 'order']);
export const R003_METRIC_NULL_REASONS = Object.freeze([
  'source_unavailable',
  'measuring',
  'not_applicable',
  'insufficient_evidence',
  'denied',
]);

const AVAILABILITY_SET = new Set(R003_AVAILABILITY_STATES);
const PROFILE_SET = new Set(R003_PROFILE_TYPES);
const RUN_SET = new Set(R003_RUN_STATES);
const TASK_SET = new Set(R003_TASK_STATES);
const EFFECT_SET = new Set(R003_EFFECT_STATES);
const RECEIPT_OP_SET = new Set(R003_RECEIPT_OPERATIONS);
const METRIC_NULL_REASON_SET = new Set(R003_METRIC_NULL_REASONS);

function canonicalizeJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalizeJson(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`).join(',')}}`;
}

/**
 * Computes a deterministic SHA-256 hex digest of any versioned contract document.
 */
export async function computeContractDigestHex(contractObject) {
  const canonical = canonicalizeJson(contractObject);
  const bytes = new TextEncoder().encode(canonical);
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidScopeTuple(scope) {
  return (
    Array.isArray(scope)
    && scope.length === 2
    && typeof scope[0] === 'string' && scope[0].trim().length > 0
    && typeof scope[1] === 'string' && scope[1].trim().length > 0
  );
}

export function scopesEqual(a, b) {
  return isValidScopeTuple(a) && isValidScopeTuple(b) && a[0] === b[0] && a[1] === b[1];
}

/**
 * Verifies whether a snapshot is legally allowed to display a "published" label (G04).
 * Task/run completion or render confirmation NEVER grants a published label.
 */
export function isVerifiedPublishedSnapshot(snapshot, requestedScope) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (!scopesEqual(snapshot.scope, requestedScope)) return false;
  if (snapshot.effect !== 'publish_confirmed') return false;
  const r = snapshot.receipt;
  if (!r || typeof r !== 'object') return false;
  return (
    r.verified === true
    && r.operation === 'publish'
    && typeof r.id === 'string' && r.id.trim().length > 0
    && scopesEqual(r.scope, requestedScope)
  );
}

/**
 * Validates a read response envelope against R003 G01-G07 invariants.
 * Rejects mismatched scope, unverified publish claims, invalid enums, and unexplained null metrics.
 */
export function validateReadEnvelope(envelope, {
  requestedScope,
  expectedGeneration = null,
  expectedContractDigest = null,
} = {}) {
  const violations = [];
  if (!envelope || typeof envelope !== 'object') {
    return { ok: false, action: 'REJECT_INVALID_ENVELOPE', violations: ['ENVELOPE_NOT_OBJECT'], publish_label_allowed: false };
  }
  if (!isValidScopeTuple(requestedScope)) {
    return { ok: false, action: 'REJECT_MISSING_SCOPE', violations: ['REQUESTED_SCOPE_INVALID'], publish_label_allowed: false };
  }
  if (expectedGeneration !== null && envelope.request_generation !== expectedGeneration) {
    return { ok: false, action: 'IGNORE_STALE_GENERATION', violations: ['STALE_REQUEST_GENERATION'], publish_label_allowed: false };
  }
  if (expectedContractDigest && envelope.contract_digest && envelope.contract_digest !== expectedContractDigest) {
    violations.push('CONTRACT_DIGEST_MISMATCH');
  }
  if (!AVAILABILITY_SET.has(envelope.availability)) {
    violations.push(`UNKNOWN_AVAILABILITY:${String(envelope.availability)}`);
  }
  if (envelope.requested_scope && !scopesEqual(envelope.requested_scope, requestedScope)) {
    return { ok: false, action: 'REJECT_WITHOUT_RENDER', violations: ['REQUESTED_SCOPE_MISMATCH'], publish_label_allowed: false };
  }

  const snap = envelope.snapshot;
  if (['loading', 'error', 'denied'].includes(envelope.availability)) {
    if (snap !== null && snap !== undefined) {
      violations.push('SNAPSHOT_MUST_BE_NULL_FOR_NON_DATA_AVAILABILITY');
    }
    return {
      ok: violations.length === 0,
      action: violations.length === 0 ? 'RENDER_AVAILABILITY_STATE' : 'REJECT_WITHOUT_RENDER',
      violations,
      publish_label_allowed: false,
    };
  }

  if (!snap || typeof snap !== 'object') {
    violations.push('SNAPSHOT_REQUIRED_FOR_DATA_AVAILABILITY');
    return { ok: false, action: 'REJECT_WITHOUT_RENDER', violations, publish_label_allowed: false };
  }
  if (!scopesEqual(snap.scope, requestedScope)) {
    return { ok: false, action: 'REJECT_WITHOUT_RENDER', violations: ['SCOPE_MISMATCH'], publish_label_allowed: false };
  }
  if (!PROFILE_SET.has(snap.profile)) {
    violations.push(`UNKNOWN_PROFILE:${String(snap.profile)}`);
  }
  if (typeof snap.paused !== 'boolean') {
    violations.push('PAUSED_MUST_BE_BOOLEAN');
  }
  if (snap.run !== null && !RUN_SET.has(snap.run)) {
    violations.push(`UNKNOWN_RUN_STATE:${String(snap.run)}`);
  }
  if (snap.task !== null && !TASK_SET.has(snap.task)) {
    violations.push(`UNKNOWN_TASK_STATE:${String(snap.task)}`);
  }
  if (!EFFECT_SET.has(snap.effect)) {
    violations.push(`UNKNOWN_EFFECT_STATE:${String(snap.effect)}`);
  }

  if (snap.receipt !== null && snap.receipt !== undefined) {
    if (!scopesEqual(snap.receipt.scope, requestedScope)) {
      return { ok: false, action: 'REJECT_WITHOUT_RENDER', violations: ['CROSS_SCOPE_RECEIPT'], publish_label_allowed: false };
    }
    if (!RECEIPT_OP_SET.has(snap.receipt.operation)) {
      violations.push(`UNKNOWN_RECEIPT_OPERATION:${String(snap.receipt.operation)}`);
    }
    if (typeof snap.receipt.id !== 'string' || !snap.receipt.id.trim()) {
      violations.push('RECEIPT_ID_REQUIRED');
    }
    if (typeof snap.receipt.verified !== 'boolean') {
      violations.push('RECEIPT_VERIFIED_MUST_BE_BOOLEAN');
    }
  }
  if (snap.effect === 'publish_confirmed' && !isVerifiedPublishedSnapshot(snap, requestedScope)) {
    violations.push('PUBLISH_CONFIRMED_REQUIRES_VERIFIED_SCOPED_RECEIPT');
  }

  const metric = snap.metric;
  if (!metric || typeof metric !== 'object' || typeof metric.unit !== 'string' || !metric.unit.trim()) {
    violations.push('METRIC_UNIT_REQUIRED');
  } else if (metric.value === null) {
    if (!METRIC_NULL_REASON_SET.has(metric.reason)) {
      violations.push(`NULL_METRIC_REQUIRES_VALID_REASON:${String(metric.reason)}`);
    }
  } else if (typeof metric.value !== 'number' || !Number.isFinite(metric.value) || metric.value < 0) {
    violations.push('METRIC_VALUE_INVALID');
  }

  return {
    ok: violations.length === 0,
    action: violations.length === 0 ? 'RENDER_SNAPSHOT' : 'REJECT_WITHOUT_RENDER',
    violations,
    publish_label_allowed: violations.length === 0 && isVerifiedPublishedSnapshot(snap, requestedScope),
    new_work_initiation_allowed: violations.length === 0 && snap.paused === false,
  };
}

/**
 * Evaluates the G08 4-cell UI/Server version compatibility matrix.
 * Ensures V2 UI never issues speculative writes against a V1 server.
 */
export function negotiateReadCompatibility({
  uiVersion = 'v1',
  serverVersions = ['v1'],
  v2ReadFlagEnabled = false,
  v2UiFlagEnabled = false,
} = {}) {
  const ui = String(uiVersion || 'v1').toLowerCase();
  const supported = new Set((serverVersions || ['v1']).map((v) => String(v).toLowerCase()));
  const serverSupportsV2 = supported.has('v2') && v2ReadFlagEnabled === true;

  if (ui === 'v1' && !serverSupportsV2) {
    return {
      cell: 'V1_UI__V1_SERVER',
      active_contract: 'v1',
      allow_v2_reads: false,
      allow_speculative_v2_writes: false,
      fallback_to_v1_ui: false,
    };
  }
  if (ui === 'v1' && serverSupportsV2) {
    return {
      cell: 'V1_UI__V2_SERVER',
      active_contract: 'v1',
      allow_v2_reads: false,
      allow_speculative_v2_writes: false,
      preserve_v1_semantics: true,
      fallback_to_v1_ui: false,
    };
  }
  if (ui === 'v2' && !serverSupportsV2) {
    return {
      cell: 'V2_UI__V1_SERVER',
      active_contract: 'v1',
      allow_v2_reads: false,
      allow_speculative_v2_writes: false,
      fallback_to_v1_ui: true,
      reason: 'SERVER_V2_CONTRACT_UNAVAILABLE_OR_DISABLED',
    };
  }
  if (!v2UiFlagEnabled) {
    return {
      cell: 'V2_UI__V2_SERVER',
      active_contract: 'v1',
      allow_v2_reads: false,
      allow_speculative_v2_writes: false,
      fallback_to_v1_ui: true,
      reason: 'UI_V2_FLAG_DISABLED',
    };
  }
  return {
    cell: 'V2_UI__V2_SERVER',
    active_contract: 'v2',
    allow_v2_reads: true,
    allow_speculative_v2_writes: false,
    fallback_to_v1_ui: false,
    contract_version: R003_READ_CONTRACT_VERSION,
  };
}

/**
 * Wraps a synthetic pilot scenario (from supporting/pilot-scenarios.json) into a R003 v2 envelope.
 */
export function buildEnvelopeFromPilotScenario(scenario, { contractDigest, requestGeneration = 1 } = {}) {
  const snap = scenario?.snapshot
    ? {
        scope: scenario.snapshot.scope,
        as_of: scenario.snapshot.asOf,
        time_zone: scenario.snapshot.timeZone,
        profile: scenario.snapshot.profile,
        paused: scenario.snapshot.paused,
        run: scenario.snapshot.run,
        task: scenario.snapshot.task,
        reason: scenario.snapshot.reason,
        effect: scenario.snapshot.effect,
        receipt: scenario.snapshot.receipt,
        metric: scenario.snapshot.metric,
        capabilities: { can_initiate_work: scenario.snapshot.paused === false },
      }
    : null;
  return {
    contract_version: R003_READ_CONTRACT_VERSION,
    contract_digest: contractDigest || null,
    request_generation: requestGeneration,
    requested_scope: scenario?.requestedScope || null,
    availability: scenario?.availability || 'error',
    as_of: snap?.as_of || null,
    time_zone: snap?.time_zone || 'Africa/Cairo',
    snapshot: snap,
    error: scenario?.availability === 'error'
      ? { code: 'DB_UNAVAILABLE' }
      : (scenario?.availability === 'denied' ? { code: 'SCOPE_DENIED' } : null),
  };
}
