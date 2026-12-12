import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateChannelControlScope } from '../functions/_omega-live-orchestrator.js';

test('unbound activation labels never authorize channel control', () => {
  const founder = { operating_mode: 'LIVE_ADAPTIVE', activation_basis: 'FOUNDER_RISK_ACCEPTED', canary_validated: false,
    observation_gate_passed: false };
  for (const episodeId of [null, 'EP-fixture']) {
    const scope = evaluateChannelControlScope(founder, {channelId:'tamanina_space',episodeId});
    assert.equal(scope.drives_live, false);
    assert.equal(scope.mode, 'SHADOW');
  }
  assert.equal(evaluateChannelControlScope(founder, {channelId:'zozo_crew'}).drives_live, false);
  assert.equal(evaluateChannelControlScope({...founder,kill_switch_active:true},
    {channelId:'tamanina_space'}).mode, 'LEGACY');
  assert.equal(evaluateChannelControlScope({...founder,activation_reference:'verified',activation_commit_sha:'b'.repeat(40),p0_blockers_cleared:true},
    {channelId:'tamanina_space'}).drives_live, true);
});
