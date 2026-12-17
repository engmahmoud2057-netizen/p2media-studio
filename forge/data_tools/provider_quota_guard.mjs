/**
 * OMEGA 12 FORGE — Provider Quota & Stale-Lock Guard (FRG-PRP-1389DC13)
 * ===========================================================
 * Pure read/decision guard module inside `forge/` (zero IMMUTABLE_KERNEL edits, $0.00 spend):
 *   1. `reapStaleLocks(locks, thresholdMin, nowMs)` — flags `IN_PROGRESS` locks older than
 *      `thresholdMin` minutes (default 45m) as `ABANDONED` for safe idempotent release.
 *   2. `checkFluxBudget(usedNeurons, ceilingNeurons, warnPct)` — triggers proactive warning
 *      at >= 85% ceiling (default 9,000 neurons) before production pipeline starvation.
 *   3. `routeProvider(providers, priorityOrder)` — skips `COOLDOWN`/`UNHEALTHY` providers and
 *      routes cleanly to the highest-priority `HEALTHY` qualified provider (never below DeepSeek floor).
 *   4. `evaluateProviderAndLockHealth(snapshot)` — unified operational health & alert verdict.
 */

export const PROVIDER_QUOTA_GUARD_META = Object.freeze({
  proposal_id: 'FRG-PRP-1389DC13',
  lab: 'intelligence',
  module_path: 'forge/data_tools/provider_quota_guard.mjs',
  auto_spend_allowed: false,
  kill_switch_respected: true,
  default_stale_lock_minutes: 45,
  default_flux_ceiling_neurons: 9000,
  default_flux_warn_pct: 85,
});

export function reapStaleLocks(locks = [], { thresholdMin = 45, nowMs = Date.now() } = {}) {
  const limitMs = Math.max(1, Number(thresholdMin || 45)) * 60 * 1000;
  const abandoned = [];
  const active = [];
  for (const row of (Array.isArray(locks) ? locks : [])) {
    if (!row || typeof row !== 'object') continue;
    const status = String(row.status || '').toUpperCase();
    const updatedMs = Date.parse(String(row.updated_at || row.created_at || ''));
    const ageMs = Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : 0;
    const ageMin = Number((ageMs / 60000).toFixed(2));
    if (status === 'IN_PROGRESS' && ageMs > limitMs) {
      abandoned.push({
        idempotency_key: row.idempotency_key || row.id || 'unknown',
        scope: row.scope || 'unknown',
        previous_status: status,
        next_status: 'ABANDONED',
        age_minutes: ageMin,
      });
    } else {
      active.push({
        idempotency_key: row.idempotency_key || row.id || 'unknown',
        status,
        age_minutes: ageMin,
      });
    }
  }
  return {
    ok: true,
    threshold_minutes: Math.max(1, Number(thresholdMin || 45)),
    scanned_count: (Array.isArray(locks) ? locks.length : 0),
    abandoned_count: abandoned.length,
    abandoned_locks: abandoned,
    active_locks: active,
    cost_usd: 0,
  };
}

export function checkFluxBudget(usedNeurons = 0, { ceilingNeurons = 9000, warnPct = 85 } = {}) {
  const used = Math.max(0, Number(usedNeurons || 0));
  const ceiling = Math.max(1, Number(ceilingNeurons || 9000));
  const usedPct = Number(((used / ceiling) * 100).toFixed(2));
  const remaining = Number(Math.max(0, ceiling - used).toFixed(2));
  const threshold = Math.min(100, Math.max(1, Number(warnPct || 85)));
  const status = used >= ceiling
    ? 'EXHAUSTED_HARD_STOP'
    : usedPct >= threshold
      ? 'WARNING_NEAR_CEILING'
      : 'HEALTHY';
  return {
    ok: true,
    used_neurons: used,
    ceiling_neurons: ceiling,
    remaining_neurons: remaining,
    used_pct: usedPct,
    warn_threshold_pct: threshold,
    alert_required: status !== 'HEALTHY',
    status,
    should_record_synapse_alert: status !== 'HEALTHY',
    cost_usd: 0,
  };
}

export function routeProvider(providers = [], {
  priorityOrder = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'deepseek/deepseek-v4.1-flash:free'],
} = {}) {
  const byId = new Map();
  for (const p of (Array.isArray(providers) ? providers : [])) {
    if (!p || !p.provider_id) continue;
    byId.set(String(p.provider_id), p);
  }
  const skipped = [];
  for (const candidateId of priorityOrder) {
    const entry = byId.get(candidateId);
    if (!entry) continue;
    const st = String(entry.status || '').toUpperCase();
    if (st === 'HEALTHY') {
      return {
        ok: true,
        selected_provider_id: candidateId,
        selected_status: 'HEALTHY',
        skipped_providers: skipped,
        checkpoint_required: false,
        cost_usd: 0,
      };
    }
    skipped.push({ provider_id: candidateId, status: st || 'UNKNOWN', reason: entry.reason || null });
  }
  return {
    ok: false,
    selected_provider_id: null,
    selected_status: 'ALL_QUALIFIED_PROVIDERS_UNAVAILABLE',
    skipped_providers: skipped,
    checkpoint_required: true,
    cost_usd: 0,
  };
}

export function evaluateProviderAndLockHealth(snapshot = {}, options = {}) {
  if (options?.killSwitchActive) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', cost_usd: 0, meta: PROVIDER_QUOTA_GUARD_META };
  }
  const lockReport = reapStaleLocks(snapshot.locks || [], {
    thresholdMin: options.thresholdMin ?? PROVIDER_QUOTA_GUARD_META.default_stale_lock_minutes,
    nowMs: options.nowMs ?? Date.now(),
  });
  const fluxReport = checkFluxBudget(snapshot.flux_used_neurons ?? 0, {
    ceilingNeurons: options.ceilingNeurons ?? PROVIDER_QUOTA_GUARD_META.default_flux_ceiling_neurons,
    warnPct: options.warnPct ?? PROVIDER_QUOTA_GUARD_META.default_flux_warn_pct,
  });
  const routeReport = routeProvider(snapshot.providers || [], {
    priorityOrder: options.priorityOrder,
  });
  const needsIntervention = lockReport.abandoned_count > 0 || fluxReport.alert_required || !routeReport.ok;
  return {
    ok: true,
    status: needsIntervention ? 'ACTION_RECOMMENDED' : 'ALL_CLEAR',
    stale_locks: lockReport,
    flux_budget: fluxReport,
    provider_routing: routeReport,
    cost_usd: 0,
    meta: PROVIDER_QUOTA_GUARD_META,
  };
}
