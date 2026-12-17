import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROVIDER_QUOTA_GUARD_META,
  checkFluxBudget,
  evaluateProviderAndLockHealth,
  reapStaleLocks,
  routeProvider,
} from '../forge/data_tools/provider_quota_guard.mjs';

test('FORGE (FRG-PRP-1389DC13) — reapStaleLocks flags >45m IN_PROGRESS locks as ABANDONED while preserving fresh locks', () => {
  const nowMs = Date.parse('2026-12-16T18:00:00Z');
  const res = reapStaleLocks([
    { idempotency_key: 'public_workday_script_artifact', scope: 'workday', status: 'IN_PROGRESS', updated_at: '2026-12-16T16:50:00Z' },
    { idempotency_key: 'public_egypt_trend_analysis', scope: 'trend', status: 'IN_PROGRESS', updated_at: '2026-12-16T17:00:00Z' },
    { idempotency_key: 'active_recent_job', scope: 'workday', status: 'IN_PROGRESS', updated_at: '2026-12-16T17:45:00Z' },
  ], { thresholdMin: 45, nowMs });
  assert.equal(res.ok, true);
  assert.equal(res.abandoned_count, 2);
  assert.equal(res.active_locks.length, 1);
  assert.equal(res.abandoned_locks[0].next_status, 'ABANDONED');
  assert.equal(res.cost_usd, 0);
});

test('FORGE (FRG-PRP-1389DC13) — checkFluxBudget alerts at >=85% (99.7% incident) and routeProvider skips COOLDOWN to HEALTHY', () => {
  const near = checkFluxBudget(8975.2, { ceilingNeurons: 9000, warnPct: 85 });
  assert.equal(near.status, 'WARNING_NEAR_CEILING');
  assert.equal(near.alert_required, true);
  assert.equal(near.should_record_synapse_alert, true);

  const okBudget = checkFluxBudget(3200, { ceilingNeurons: 9000, warnPct: 85 });
  assert.equal(okBudget.status, 'HEALTHY');
  assert.equal(okBudget.alert_required, false);

  const routed = routeProvider([
    { provider_id: 'gemini-3.8-flash', status: 'COOLDOWN', reason: 'GEMINI_HTTP_429' },
    { provider_id: 'gemini-3.6-flash', status: 'COOLDOWN', reason: 'GEMINI_HTTP_503' },
    { provider_id: 'deepseek/deepseek-v4.1-flash:free', status: 'HEALTHY' },
  ]);
  assert.equal(routed.ok, true);
  assert.equal(routed.selected_provider_id, 'deepseek/deepseek-v4.1-flash:free');
  assert.equal(routed.skipped_providers.length, 2);

  const blocked = evaluateProviderAndLockHealth({}, { killSwitchActive: true });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'BLOCKED_KILL_SWITCH');
  assert.equal(PROVIDER_QUOTA_GUARD_META.auto_spend_allowed, false);
});
