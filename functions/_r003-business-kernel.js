/**
 * P2Media R003 Stage 6 — Generic Digital-Company Business Kernel & Fair Scheduler (Pure Domain)
 * ==============================================================================================
 * Strictly industry-agnostic execution kernel:
 *   - ZERO imports (DIP compliant).
 *   - ZERO media/video/channel/tenant/employee-ID literals hardcoded in the kernel (C29-C37).
 *   - OCP: Onboarding a new conforming industry profile requires ZERO edits to this kernel.
 *   - ISP: Capabilities are granted explicitly per actor/business; unused privileges cannot be acquired.
 *   - Fair multi-business scheduler supports >5 active businesses via bounded round-robin batches,
 *     schedules 0 jobs when 0 businesses are active, and surfaces discovery errors without silent fallback (C33-C34).
 */

export const R003_KERNEL_VERSION = '2026.12.27-r003-stage6-v1';

const REQUIRED_PROFILE_KEYS = Object.freeze([
  'profile_id',
  'business_type',
  'version',
  'capabilities',
  'workflows',
  'artifact_types',
  'metric_definitions',
  'connector_refs',
  'evaluateDomainGuard',
  'buildWorkflowPlan',
]);

export function validateBusinessProfileContract(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') {
    return { ok: false, errors: ['PROFILE_NOT_OBJECT'] };
  }
  for (const key of REQUIRED_PROFILE_KEYS) {
    if (profile[key] === undefined || profile[key] === null) {
      errors.push(`MISSING_REQUIRED_KEY:${key}`);
    }
  }
  if (typeof profile.profile_id !== 'string' || !/^[a-z0-9._-]{3,64}$/i.test(profile.profile_id)) {
    errors.push('INVALID_PROFILE_ID');
  }
  if (!Array.isArray(profile.capabilities) || profile.capabilities.length === 0) {
    errors.push('CAPABILITIES_MUST_BE_NON_EMPTY_ARRAY');
  }
  if (typeof profile.evaluateDomainGuard !== 'function') {
    errors.push('EVALUATE_DOMAIN_GUARD_MUST_BE_FUNCTION');
  }
  if (typeof profile.buildWorkflowPlan !== 'function') {
    errors.push('BUILD_WORKFLOW_PLAN_MUST_BE_FUNCTION');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Creates a generic digital-company runtime kernel with pluggable industry profiles.
 */
export function createBusinessKernel() {
  const profiles = new Map();

  function registerProfile(profile) {
    const check = validateBusinessProfileContract(profile);
    if (!check.ok) {
      throw new Error(`INVALID_BUSINESS_PROFILE:${check.errors.join(',')}`);
    }
    if (profiles.has(profile.profile_id)) {
      throw new Error(`DUPLICATE_BUSINESS_PROFILE:${profile.profile_id}`);
    }
    profiles.set(profile.profile_id, Object.freeze({ ...profile }));
    return { registered: true, profile_id: profile.profile_id, business_type: profile.business_type };
  }

  function getProfile(profileId) {
    return profiles.get(String(profileId || '').trim()) || null;
  }

  function listProfiles() {
    return [...profiles.values()].map((p) => ({
      profile_id: p.profile_id,
      business_type: p.business_type,
      version: p.version,
      capabilities: [...p.capabilities],
      connector_refs: [...p.connector_refs],
    }));
  }

  /**
   * Executes a scoped, capability-checked workflow using ONLY the registered business profile
   * and injected connector port. Never performs external effects without explicit approval and receipt proof.
   */
  async function executeBusinessWorkflow({
    tenantId,
    businessId,
    profileId,
    paused = false,
    killSwitchActive = false,
    grantedCapabilities = [],
    requiredCapability = '',
    workflowId = '',
    payload = {},
    connector = null,
    nowIso = new Date().toISOString(),
  } = {}) {
    const cleanTenant = String(tenantId || '').trim();
    const cleanBiz = String(businessId || '').trim();
    if (!cleanTenant || !cleanBiz) {
      return { ok: false, status: 'SCOPE_REQUIRED', receipt: null };
    }
    if (killSwitchActive === true) {
      return { ok: false, status: 'KILL_SWITCH_ACTIVE', scope: [cleanTenant, cleanBiz], receipt: null };
    }
    if (paused === true) {
      return { ok: false, status: 'PAUSED_BUSINESS_BLOCKED', scope: [cleanTenant, cleanBiz], receipt: null };
    }
    const profile = getProfile(profileId);
    if (!profile) {
      return { ok: false, status: 'UNKNOWN_BUSINESS_PROFILE', scope: [cleanTenant, cleanBiz], receipt: null };
    }
    if (workflowId && !profile.workflows.includes(workflowId)) {
      return { ok: false, status: 'WORKFLOW_NOT_IN_PROFILE', scope: [cleanTenant, cleanBiz], profile_id: profile.profile_id, receipt: null };
    }
    const grantSet = new Set((grantedCapabilities || []).map((c) => String(c).trim()));
    if (requiredCapability) {
      if (!profile.capabilities.includes(requiredCapability)) {
        return { ok: false, status: 'CAPABILITY_NOT_IN_PROFILE', scope: [cleanTenant, cleanBiz], capability: requiredCapability, receipt: null };
      }
      if (!grantSet.has(requiredCapability)) {
        return { ok: false, status: 'CAPABILITY_GRANT_DENIED', scope: [cleanTenant, cleanBiz], capability: requiredCapability, receipt: null };
      }
    }

    // 1) Run profile-owned domain guard before any planning or connector dispatch
    const guardVerdict = profile.evaluateDomainGuard({
      scope: [cleanTenant, cleanBiz],
      workflowId,
      payload,
      nowIso,
    });
    if (!guardVerdict || guardVerdict.allowed !== true) {
      return {
        ok: false,
        status: 'DOMAIN_GUARD_BLOCKED',
        reason: guardVerdict?.reason || 'DOMAIN_GUARD_REJECTED',
        scope: [cleanTenant, cleanBiz],
        profile_id: profile.profile_id,
        business_type: profile.business_type,
        effect: 'not_attempted',
        receipt: null,
      };
    }

    // 2) Build domain workflow plan & artifact
    const plan = profile.buildWorkflowPlan({
      scope: [cleanTenant, cleanBiz],
      workflowId,
      payload,
      nowIso,
    });

    // 3) Optional external effect execution through injected narrow connector port
    if (plan.requires_external_effect) {
      if (payload.explicit_approval !== true) {
        return {
          ok: false,
          status: 'EXPLICIT_APPROVAL_REQUIRED',
          scope: [cleanTenant, cleanBiz],
          profile_id: profile.profile_id,
          artifact: plan.artifact,
          effect: 'not_attempted',
          receipt: null,
        };
      }
      if (!connector || typeof connector.executeEffect !== 'function') {
        return {
          ok: false,
          status: 'CONNECTOR_UNAVAILABLE',
          scope: [cleanTenant, cleanBiz],
          profile_id: profile.profile_id,
          artifact: plan.artifact,
          effect: 'not_attempted',
          receipt: null,
        };
      }
      if (connector.connector_ref && !profile.connector_refs.includes(connector.connector_ref)) {
        return {
          ok: false,
          status: 'CONNECTOR_PROFILE_MISMATCH',
          scope: [cleanTenant, cleanBiz],
          profile_id: profile.profile_id,
          effect: 'not_attempted',
          receipt: null,
        };
      }
      const effectRes = await connector.executeEffect({
        scope: [cleanTenant, cleanBiz],
        operation: plan.effect_operation,
        artifact: plan.artifact,
        idempotency_key: plan.idempotency_key,
      });
      const verifiedReceipt = Boolean(
        effectRes?.ok === true
        && effectRes?.receipt?.verified === true
        && typeof effectRes?.receipt?.id === 'string' && effectRes.receipt.id.trim().length > 0
        && Array.isArray(effectRes?.receipt?.scope)
        && effectRes.receipt.scope[0] === cleanTenant
        && effectRes.receipt.scope[1] === cleanBiz,
      );
      if (!verifiedReceipt) {
        return {
          ok: false,
          status: 'EXTERNAL_RECEIPT_UNVERIFIED',
          scope: [cleanTenant, cleanBiz],
          profile_id: profile.profile_id,
          artifact: plan.artifact,
          effect: 'effect_unknown',
          receipt: null,
        };
      }
      return {
        ok: true,
        status: 'COMPLETED_WITH_VERIFIED_RECEIPT',
        scope: [cleanTenant, cleanBiz],
        profile_id: profile.profile_id,
        business_type: profile.business_type,
        artifact: plan.artifact,
        effect: `${plan.effect_operation}_confirmed`,
        receipt: effectRes.receipt,
      };
    }

    return {
      ok: true,
      status: 'COMPLETED_NO_EXTERNAL_EFFECT',
      scope: [cleanTenant, cleanBiz],
      profile_id: profile.profile_id,
      business_type: profile.business_type,
      artifact: plan.artifact,
      effect: 'not_attempted',
      receipt: null,
    };
  }

  return Object.freeze({
    version: R003_KERNEL_VERSION,
    registerProfile,
    getProfile,
    listProfiles,
    executeBusinessWorkflow,
  });
}

/**
 * Fair paginated multi-business scheduler (C33, C34, G13):
 * - Supports >5 active businesses fairly via least-recently-dispatched ordering & bounded batch backpressure.
 * - Schedules ZERO work when 0 businesses are active (NO silent fallback to a fixed default business!).
 * - Surfaces discovery errors explicitly (never hides DB/API outage behind a hardcoded default).
 */
export function planFairBusinessSchedule({
  businesses = [],
  discoveryError = null,
  batchLimit = 5,
  cursorOffset = 0,
} = {}) {
  if (discoveryError) {
    return {
      ok: false,
      status: 'DISCOVERY_ERROR',
      error: String(discoveryError?.message || discoveryError).slice(0, 160),
      scheduled: [],
      total_active: 0,
      has_more: false,
      next_cursor: 0,
    };
  }
  const safeBatch = Math.max(1, Math.min(50, Number(batchLimit) || 5));
  const active = (businesses || [])
    .filter((b) => b && b.active === true && b.paused !== true && String(b.business_id || '').trim() && String(b.tenant_id || '').trim())
    .sort((a, b) => {
      const ta = Number(a.last_dispatched_ms || 0);
      const tb = Number(b.last_dispatched_ms || 0);
      if (ta !== tb) return ta - tb;
      return String(a.business_id).localeCompare(String(b.business_id));
    });

  if (active.length === 0) {
    return {
      ok: true,
      status: 'NO_ACTIVE_BUSINESSES',
      scheduled: [],
      total_active: 0,
      has_more: false,
      next_cursor: 0,
    };
  }

  const start = Math.max(0, Number(cursorOffset) || 0) % active.length;
  const scheduled = [];
  const count = Math.min(safeBatch, active.length);
  for (let i = 0; i < count; i += 1) {
    scheduled.push(active[(start + i) % active.length]);
  }
  const nextCursor = (start + count) % active.length;
  return {
    ok: true,
    status: 'SCHEDULED_FAIR_BATCH',
    scheduled,
    total_active: active.length,
    has_more: active.length > count,
    next_cursor: nextCursor,
  };
}
