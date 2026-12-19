import assert from 'node:assert/strict';
import test from 'node:test';
import { FORGE_AUTO_MODULE_META, executeForgeCapability, validateCapabilityInput } from '../forge/data_tools/shorts_retention_curve_extractor.mjs';

test('OMEGA 12 Functional Capability (FRG-PRP-870E9A5F) validates inputs, enforces kill-switch and $0.00 lock', () => {
  assert.equal(FORGE_AUTO_MODULE_META.proposal_id, 'FRG-PRP-870E9A5F');
  assert.equal(FORGE_AUTO_MODULE_META.auto_spend_allowed, false);
  assert.equal(validateCapabilityInput(null).ok, false);
  const blocked = executeForgeCapability({ channel_id: 'tamanina_space' }, {}, { killSwitchActive: true });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 'BLOCKED_KILL_SWITCH');
  const ran = executeForgeCapability({ channel_id: 'tamanina_space', signal: 'test' }, {}, { killSwitchActive: false });
  assert.equal(ran.ok, true);
  assert.equal(ran.cost_usd, 0);
});
