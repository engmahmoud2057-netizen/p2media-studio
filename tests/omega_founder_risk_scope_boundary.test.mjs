import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateChannelControlScope } from '../functions/_omega-live-orchestrator.js';

test('founder live workday grant alone cannot turn legacy prompt enrichment or lifecycle into live execution', () => {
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
  assert.equal(evaluateChannelControlScope({...founder,canary_validated:true,observation_gate_passed:true},
    {channelId:'tamanina_space'}).drives_live, true);
});
