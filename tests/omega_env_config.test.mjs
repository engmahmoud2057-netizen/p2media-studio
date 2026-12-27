import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { hydrateEnvConfig, parseValidatedConfigJson } from '../functions/_omega-env-config.js';

test('Consolidated JSON env hydration preserves all non-secret settings, never overrides Secrets, and rejects secret keys', () => {
  const env = {
    GEMINI_API_KEY: 'secret-live-key',
    P2MEDIA_RUNTIME_ENV: 'explicit-override',
    P2MEDIA_RUNTIME_CONFIG_JSON: JSON.stringify({
      P2MEDIA_RUNTIME_ENV: 'production',
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
      GEMINI_API_KEY: 'must-be-rejected',
      P2MEDIA_FAKE_SECRET_TOKEN: 'must-be-rejected',
    }),
    P2MEDIA_TELEGRAM_CONFIG_JSON: JSON.stringify({
      P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL: 'gemini-3.8-flash',
      P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT: 'true',
    }),
  };

  const hydrated = hydrateEnvConfig(env);
  assert.equal(hydrated.P2MEDIA_RUNTIME_ENV, 'explicit-override');
  assert.equal(hydrated.P2MEDIA_DUAL_INTELLIGENCE_MODE, 'active');
  assert.equal(hydrated.P2MEDIA_DEEPSEEK_PROVIDER, 'sandbase');
  assert.equal(hydrated.P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED, 'true');
  assert.equal(hydrated.P2MEDIA_TELEGRAM_QUALIFIED_GEMINI_MODEL, 'gemini-3.8-flash');
  assert.equal(hydrated.P2MEDIA_TELEGRAM_WORKERS_AI_FREE_ACCOUNT, 'true');
  assert.equal(hydrated.GEMINI_API_KEY, 'secret-live-key');
  assert.equal(hydrated.P2MEDIA_FAKE_SECRET_TOKEN, undefined);

  // Oversized (>= 5 KB) payload rejected cleanly
  const oversized = JSON.stringify({ P2MEDIA_BIG: 'x'.repeat(5100) });
  assert.deepEqual(parseValidatedConfigJson(oversized), {});
});

test('Deployment preflight variable-count check passes with < 50 total estimated vars and < 5 KB bundles', () => {
  const out = execFileSync(process.execPath, ['scripts/check_cf_env_budget.mjs'], { encoding: 'utf8' });
  const parsed = JSON.parse(out);
  assert.equal(parsed.ok, true, out);
  assert.equal(parsed.wrangler_prod_vars, 2);
  assert.ok(parsed.estimated_total_prod_vars < 50, `Expected < 50, got ${parsed.estimated_total_prod_vars}`);
  assert.ok(parsed.bundles.P2MEDIA_RUNTIME_CONFIG_JSON.bytes < 5000);
  assert.ok(parsed.bundles.P2MEDIA_TELEGRAM_CONFIG_JSON.bytes < 5000);
  const bundles=[...readFileSync('wrangler.toml','utf8').matchAll(/^P2MEDIA_RUNTIME_CONFIG_JSON = '([^']+)'/gm)].map(m=>parseValidatedConfigJson(m[1]));
  assert.equal(bundles.find(x=>x.P2MEDIA_RUNTIME_ENV==='production').P2MEDIA_RUNCRATE_PUBLIC_FREE_ONLY,'true');
  assert.equal(bundles.find(x=>x.P2MEDIA_RUNTIME_ENV==='production').P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY,'true');
  assert.equal(bundles.find(x=>x.P2MEDIA_RUNTIME_ENV==='preview').P2MEDIA_RUNCRATE_PUBLIC_FREE_ONLY,undefined);
  assert.equal(parsed.bundles.P2MEDIA_RUNTIME_CONFIG_JSON.keys_count, 34);
  assert.equal(parsed.bundles.P2MEDIA_TELEGRAM_CONFIG_JSON.keys_count, 16);
});
