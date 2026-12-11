import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCompactFounderIntelligenceFeed } from '../functions/_omega-telegram-executive.js';

const fixtureSha = 'a'.repeat(40);
const env = {
  P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: fixtureSha,
  P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
};
const control = { omega_enabled: 1, kill_switch_active: 0 };
const active = {
  operating_mode: 'LIVE_ADAPTIVE', canary_validated: 1, canary_channel_id: 'tamanina_space',
  canary_episode_id: 'authorized-episode', canary_started_at: new Date(Date.now() - 26 * 3600000).toISOString(),
  observation_window_hours: 24, founder_approval_ref: 'approved', p0_blockers_cleared: 1,
  deployed_commit_sha: fixtureSha, auto_protection_active: 0,
};
function readOnlyD1(activation, ctrl = control) {
  return { prepare(sql) {
    assert.match(sql, /^\s*SELECT\b/i);
    const read = {
      async first() {
        if (sql.includes('omega_control_state')) return ctrl;
        if (sql.includes('omega_activation_state')) return activation;
        return null;
      },
      async all() { return { results: [] }; },
      async run() { assert.fail('founder feed must not initialize or write D1'); },
    };
    return { ...read, bind: () => read };
  } };
}

test('founder feed reports actual effective mode and denial from authoritative production activation', async () => {
  for (const [row, effective, denied] of [
    [active, 'LIVE_ADAPTIVE', null],
    [{ ...active, deployed_commit_sha: 'b'.repeat(40) }, 'SHADOW', 'CANARY_DEPLOYMENT_MISMATCH'],
    [{ ...active, canary_started_at: new Date().toISOString() }, 'SHADOW', 'CANARY_OBSERVATION_INCOMPLETE'],
    [{ ...active, canary_validated: 0 }, 'SHADOW', 'CANARY_VALIDATION_REQUIRED'],
    [{ ...active, p0_blockers_cleared: 0 }, 'SHADOW', 'APPROVED_CANARY_SCOPE_REQUIRED'],
    [null, 'DISABLED', 'GOVERNANCE_STATE_UNAVAILABLE'],
  ]) {
    const feed = await buildCompactFounderIntelligenceFeed(readOnlyD1(row), env);
    assert.equal(feed.effective_operating_mode, effective);
    assert.equal(feed.governance_block, denied);
    if (row) assert.equal(feed.stored_operating_mode, 'LIVE_ADAPTIVE');
  }

  const kill = await buildCompactFounderIntelligenceFeed(readOnlyD1(active, { ...control, kill_switch_active: 1 }), env);
  assert.equal(kill.effective_operating_mode, 'DISABLED');
  assert.equal(kill.governance_block, 'KILL_SWITCH_ACTIVE');
  assert.equal(kill.omega_telegram_executive_enabled, false);
  assert.equal(kill.kill_switch_active, true);
});
