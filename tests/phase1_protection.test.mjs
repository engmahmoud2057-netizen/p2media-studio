import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FEATURE_FLAGS,
  PROTECTED_CHANNELS,
  assertZozoProtectionInvariant,
  isFeatureEnabled,
  resolveFeatureFlags,
} from '../functions/_feature-flags.js';
import { CREATOR_AGENTS_10, ZOZO_CANONICAL_CHARACTER_BIBLE } from '../functions/_creator-core.js';

test('Phase 1 Feature Flags: all upcoming multi-channel flags default strictly to FALSE (fail-closed)', () => {
  assert.equal(Object.isFrozen(DEFAULT_FEATURE_FLAGS), true);
  const resolved = resolveFeatureFlags({});
  for (const [k, v] of Object.entries(resolved)) {
    assert.equal(v, false, `Flag ${k} must default to false in Phase 1`);
  }
  assert.equal(isFeatureEnabled({}, 'MULTI_CHANNEL_FACTORY'), false);
  assert.equal(isFeatureEnabled({}, 'DASHBOARD_V6_MULTICHANNEL_UX'), false);
  assert.equal(isFeatureEnabled({ P2MEDIA_FF_UNKNOWN: 'true' }, 'UNKNOWN'), false);
});

test('Phase 1 Feature Flags: explicit env opt-in enables only the named flag without altering others', () => {
  const env = { P2MEDIA_FF_MULTI_CHANNEL_FACTORY: 'true', P2MEDIA_FF_MULTI_PRODUCTION_MODES: '1' };
  assert.equal(isFeatureEnabled(env, 'MULTI_CHANNEL_FACTORY'), true);
  assert.equal(isFeatureEnabled(env, 'MULTI_PRODUCTION_MODES'), true);
  assert.equal(isFeatureEnabled(env, 'MULTI_CHANNEL_CRON_DISPATCH'), false);
  assert.equal(isFeatureEnabled({ P2MEDIA_FF_MULTI_CHANNEL_FACTORY: 'yes' }, 'MULTI_CHANNEL_FACTORY'), false);
});

test('Phase 1 Production Protection Guard: protects zozo_crew from deletion, DNA/voice mutation, QA weakening, and paid spend', () => {
  assert.deepEqual([...PROTECTED_CHANNELS], ['zozo_crew']);
  assert.throws(() => assertZozoProtectionInvariant('zozo_crew', { delete_channel: true }), /ZOZO_PROTECTION_VIOLATION/);
  assert.throws(() => assertZozoProtectionInvariant('zozo_crew', { mutate_canonical_voices: true }), /ZOZO_PROTECTION_VIOLATION/);
  assert.throws(() => assertZozoProtectionInvariant('zozo_crew', { mutate_character_dna: true }), /ZOZO_PROTECTION_VIOLATION/);
  assert.throws(() => assertZozoProtectionInvariant('zozo_crew', { weaken_quality_gates: true }), /ZOZO_PROTECTION_VIOLATION/);
  assert.throws(() => assertZozoProtectionInvariant('zozo_crew', { monthly_budget_usd: 5 }), /ZOZO_PROTECTION_VIOLATION/);

  assert.equal(assertZozoProtectionInvariant('zozo_crew', { monthly_budget_usd: 0 }).allowed, true);
  assert.equal(assertZozoProtectionInvariant('cars_world', { delete_channel: true }).protected_channel, false);
});

test('Phase 1 Preservation Check: all 15 employees and Zozo 4 canonical voices remain intact', () => {
  assert.equal(CREATOR_AGENTS_10.length, 15);
  const voiceMap = Object.fromEntries(ZOZO_CANONICAL_CHARACTER_BIBLE.characters.map((c) => [c.id, c.locked_voice]));
  assert.deepEqual(voiceMap, { zozo: 'Aoede', sambo: 'Puck', bondoq: 'Charon', tota: 'Leda' });
});
