import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVIDER_ADAPTERS,
  ZOZO_PROTECTED_ALLOCATION,
  addStudioResource,
  assertSafeProviderEndpoint,
  decryptCredentialsServerSide,
  encryptCredentialsServerSide,
  listStudioResources,
  redactSecretsFromObject,
  rotateStudioResourceCredentials,
  setChannelInternalBudget,
  testStudioResource,
  updateStudioResource,
} from '../functions/_resource-manager.js';
import { onRequest as resourceManagerHandler } from '../functions/api/resource-manager.js';
import {
  approveChannelAutonomousPublishing,
  classifyProductionModeFromIdea,
  createChannelOnboardingProject,
  listOnboardingProjects,
  verifyOnboardingYouTubeIdentity,
} from '../functions/_channel-factory.js';
import { onRequest as channelFactoryHandler } from '../functions/api/channel-factory.js';

function createPhase3MockDb() {
  const resources = new Map();
  const budgets = new Map();
  const channels = new Map();
  const projects = new Map();

  return {
    resources,
    budgets,
    channels,
    projects,
    async batch(stmts = []) {
      const results = [];
      for (const st of stmts) {
        if (st && typeof st.run === 'function') results.push(await st.run());
      }
      return results;
    },
    prepare(sql) {
      const s = String(sql || '');
      const exec = (args = []) => ({
        async run() {
          if (s.includes('INSERT INTO studio_resources')) {
            resources.set(args[0], {
              id: args[0], label_ar: args[1], provider: args[2], capabilities_json: args[3],
              account_project_scope: args[4], assignment_mode: args[5], assigned_channels_json: args[6],
              encrypted_credentials: args[7], secret_fingerprint: args[8], masked_hint: args[9],
              cost_policy: args[10], quota_info_json: '{}', reset_at: '', health_status: 'UNTESTED',
              health_detail_ar: '', last_tested_at: '', enabled: 1, rotation_version: 1,
              created_at: args[11], updated_at: args[12],
            });
          } else if (s.includes('UPDATE studio_resources') && s.includes('last_tested_at')) {
            const row = resources.get(args[6]);
            if (row) {
              row.health_status = args[0]; row.health_detail_ar = args[1];
              row.quota_info_json = args[2]; row.reset_at = args[3];
              row.last_tested_at = args[4]; row.updated_at = args[5];
            }
          } else if (s.includes('UPDATE studio_resources') && s.includes('rotation_version')) {
            const row = resources.get(args[5]);
            if (row) {
              row.encrypted_credentials = args[0]; row.secret_fingerprint = args[1];
              row.masked_hint = args[2]; row.rotation_version = args[3];
              row.health_status = 'UNTESTED'; row.updated_at = args[4];
            }
          } else if (s.includes('UPDATE studio_resources') && s.includes('assignment_mode')) {
            const row = resources.get(args[7]);
            if (row) {
              row.label_ar = args[0]; row.account_project_scope = args[1];
              row.assignment_mode = args[2]; row.assigned_channels_json = args[3];
              row.cost_policy = args[4]; row.enabled = args[5]; row.updated_at = args[6];
            }
          } else if (s.includes('INSERT INTO channel_resource_budgets')) {
            budgets.set(`${args[0]}::${args[1]}`, {
              channel_id: args[0], provider: args[1], daily_limit: args[2], day_utc: args[3], protected_floor: args[4],
            });
          } else if (s.includes('INSERT INTO creator_channels')) {
            channels.set(args[0], { id: args[0], name: args[1], handle: args[2], youtube_channel_id: args[3], auto_pilot_enabled: 0 });
          } else if (s.includes('INSERT INTO channel_onboarding_projects')) {
            projects.set(args[0], {
              id: args[0], channel_id: args[1], onboarding_mode: args[2], founder_idea_ar: args[3],
              youtube_url: args[4], recommended_production_mode: args[5], requires_gpu: args[6],
              blueprint_json: args[7], youtube_verification_json: args[8],
              founder_approved_autonomous_publish: 0, founder_approved_at: '', adapter_validated: 0,
              activation_status: 'PENDING_YOUTUBE_VERIFICATION', created_at: args[9], updated_at: args[10],
            });
          } else if (s.includes('UPDATE channel_onboarding_projects') && s.includes('youtube_verification_json')) {
            const p = projects.get(args[3]);
            if (p) { p.youtube_verification_json = args[0]; p.activation_status = args[1]; p.updated_at = args[2]; }
          } else if (s.includes('UPDATE channel_onboarding_projects') && s.includes('founder_approved_autonomous_publish')) {
            const p = projects.get(args[3]);
            if (p) { p.founder_approved_autonomous_publish = 1; p.founder_approved_at = args[0]; p.activation_status = args[1]; p.updated_at = args[2]; }
          }
          return { success: true };
        },
        async first() {
          if (s.includes('FROM studio_resources WHERE id = ?')) return resources.get(args[0]) || null;
          if (s.includes('FROM channel_onboarding_projects WHERE id = ?')) return projects.get(args[0]) || null;
          if (s.includes('FROM creator_channels WHERE id = ?')) return channels.get(args[0]) || null;
          return null;
        },
        async all() {
          if (s.includes('FROM studio_resources')) return { results: [...resources.values()] };
          if (s.includes('FROM channel_onboarding_projects')) return { results: [...projects.values()] };
          return { results: [] };
        },
      });
      return {
        async run() { return { success: true }; },
        async all() { return exec([]).all(); },
        bind(...args) { return exec(args); },
      };
    },
  };
}

test('Phase 3 Security: AES-256-GCM server-side encryption, random IV, fail-closed key requirement & secret redaction', async () => {
  const env = { RESOURCE_ENCRYPTION_KEY: 'test-master-secret-key-32bytes-ok' };
  const secretObj = { api_key: 'AIzaSyTestSecretKeyValue1234567890' };
  const c1 = await encryptCredentialsServerSide(env, secretObj);
  const c2 = await encryptCredentialsServerSide(env, secretObj);

  assert.ok(c1.startsWith('v1:'));
  assert.notEqual(c1, c2, 'Random IV must produce distinct ciphertexts');
  assert.ok(!c1.includes('AIzaSyTestSecretKeyValue'), 'Ciphertext must never contain plaintext secret');

  const dec = await decryptCredentialsServerSide(env, c1);
  assert.deepEqual(dec, secretObj);

  await assert.rejects(() => encryptCredentialsServerSide({}, secretObj), /ENCRYPTION_KEY_MISSING/);

  const scrubbed = redactSecretsFromObject({
    api_key: 'gsk_1234567890abcdefghijklmnop',
    msg: 'Failed call with hf_abcdef1234567890abcdef and AIzaSyA1B2C3D4E5F6G7H8I9J0',
    masked_hint: '••••7890',
  });
  assert.equal(scrubbed.api_key, '[REDACTED]');
  assert.ok(!scrubbed.msg.includes('hf_abcdef') && !scrubbed.msg.includes('AIzaSy'));
  assert.equal(scrubbed.masked_hint, '••••7890');
});

test('Phase 3 Security: Anti-SSRF guard blocks metadata IPs, localhost, HTTP, embedded creds & foreign hosts', () => {
  assert.equal(
    assertSafeProviderEndpoint('gemini', 'https://generativelanguage.googleapis.com/v1beta/models'),
    'https://generativelanguage.googleapis.com/v1beta/models',
  );
  assert.throws(() => assertSafeProviderEndpoint('gemini', 'http://generativelanguage.googleapis.com/v1beta/models'), /SSRF_BLOCKED/);
  assert.throws(() => assertSafeProviderEndpoint('gemini', 'https://169.254.169.254/latest/meta-data'), /SSRF_BLOCKED/);
  assert.throws(() => assertSafeProviderEndpoint('pexels', 'https://127.0.0.1:8080/internal'), /SSRF_BLOCKED/);
  assert.throws(() => assertSafeProviderEndpoint('pexels', 'https://localhost/admin'), /SSRF_BLOCKED/);
  assert.throws(() => assertSafeProviderEndpoint('groq', 'https://evil.example.com/exfiltrate'), /SSRF_BLOCKED/);
  assert.throws(() => assertSafeProviderEndpoint('groq', 'https://user:pass@api.groq.com/openai/v1/models'), /SSRF_BLOCKED/);
});

test('Phase 3 Security: Resource Manager & Channel Factory endpoints strictly enforce founder auth (401) even when env secrets unset (fail-closed)', async () => {
  const env = { DB: createPhase3MockDb(), STUDIO_BRIDGE_KEY: 'super-secret-founder-token' };
  const unauthRes = await resourceManagerHandler({ request: new Request('https://p2media.test/api/resource-manager'), env });
  assert.equal(unauthRes.status, 401);
  const unauthCf = await channelFactoryHandler({ request: new Request('https://p2media.test/api/channel-factory'), env });
  assert.equal(unauthCf.status, 401);

  // Even if env secrets are missing, MUST fail closed (401) and NEVER fail open!
  const unsetEnv = { DB: createPhase3MockDb() };
  assert.equal((await resourceManagerHandler({ request: new Request('https://p2media.test/api/resource-manager'), env: unsetEnv })).status, 401);
  assert.equal((await channelFactoryHandler({ request: new Request('https://p2media.test/api/channel-factory'), env: unsetEnv })).status, 401);
});

test('Phase 3 Universal Resource Manager: all 8 providers, add/test/edit/assign/disable/rotate, zero secret leaks & Zozo quota protection', async () => {
  assert.deepEqual(
    Object.keys(PROVIDER_ADAPTERS).sort(),
    ['cloudflare', 'gemini', 'groq', 'huggingface', 'modal', 'pexels', 'pixabay', 'youtube_oauth'],
  );
  const db = createPhase3MockDb();
  const env = { DB: db, RESOURCE_ENCRYPTION_KEY: 'phase3-master-key-strong-secret' };

  const added1 = await addStudioResource(env, {
    provider: 'pexels',
    label_ar: 'Pexels لقناة السيارات',
    account_project_scope: 'pexels_acct_1',
    assignment_mode: 'dedicated',
    assigned_channels: ['cars_world'],
    credentials: { api_key: 'pexels_live_secret_987654321' },
  });
  assert.ok(added1.id.startsWith('RES-'));
  assert.equal(added1.masked_hint, '••••4321');
  assert.equal(added1.encrypted_credentials, undefined, 'Never leak encrypted credentials in API object');
  assert.ok(!JSON.stringify(added1).includes('pexels_live_secret'), 'Never leak raw secret in API object');

  // Add second key in SAME account scope -> must warn that different keys share provider quota!
  await addStudioResource(env, {
    provider: 'pexels',
    label_ar: 'Pexels مفتاح ثاني نفس الحساب',
    account_project_scope: 'pexels_acct_1',
    assignment_mode: 'shared',
    assigned_channels: [],
    credentials: { api_key: 'pexels_live_secret_00001111' },
  });
  const listed = await listStudioResources(db);
  assert.equal(listed.resources.length, 2);
  assert.ok(listed.resources[0].shared_provider_quota_warning.includes('تشترك في نفس حصة المزود'));

  // Test connection with mocked safe Pexels headers
  const mockFetch = async () => new Response('{}', {
    status: 200,
    headers: { 'x-ratelimit-limit': '20000', 'x-ratelimit-remaining': '19950', 'x-ratelimit-reset': '1797000000' },
  });
  const testRes = await testStudioResource(env, added1.id, { fetchImpl: mockFetch });
  assert.equal(testRes.health_status, 'HEALTHY');
  assert.equal(testRes.quota_info.remaining, '19950');
  assert.ok(testRes.reset_at);

  // Edit / Disable / Rotate
  const toggled = await updateStudioResource(env, added1.id, { enabled: false });
  assert.equal(toggled.enabled, false);
  const rotated = await rotateStudioResourceCredentials(env, added1.id, { api_key: 'pexels_rotated_secret_5555' });
  assert.equal(rotated.rotation_version, 2);
  assert.equal(rotated.masked_hint, '••••5555');
  assert.equal(rotated.health_status, 'UNTESTED');

  // Quota Isolation: dedicated resource cannot assign 2 channels; Zozo floor cannot be reduced
  await assert.rejects(
    () => addStudioResource(env, { provider: 'groq', assignment_mode: 'dedicated', assigned_channels: ['ch1', 'ch2'], credentials: { api_key: 'gsk_12345678901234567890' } }),
    /QUOTA_ISOLATION_VIOLATION/,
  );
  await assert.rejects(
    () => setChannelInternalBudget(db, { channelId: 'zozo_crew', provider: 'cloudflare', dailyLimit: 4000 }),
    /ZOZO_QUOTA_PROTECTION_VIOLATION/,
  );
  const okZozoBudget = await setChannelInternalBudget(db, { channelId: 'zozo_crew', provider: 'cloudflare', dailyLimit: ZOZO_PROTECTED_ALLOCATION.cloudflare_neurons_floor });
  assert.equal(okZozoBudget.daily_limit, 9000);
});

test('Phase 3 Channel Factory: onboarding new & existing channels, zero GPU for stock/motion, OAuth verification & founder approval gate', async () => {
  const db = createPhase3MockDb();
  const env = { DB: db, RESOURCE_ENCRYPTION_KEY: 'phase3-master-key-strong-secret', YOUTUBE_CLIENT_ID: 'client-123.apps.googleusercontent.com' };

  // Non-GPU classification checks
  assert.equal(classifyProductionModeFromIdea('قناة عالم السيارات لقطات حقيقية وتعليق صوتي').requires_gpu, false);
  assert.equal(classifyProductionModeFromIdea('قناة رحلة الإيمان موشن جرافيك وتفسير').requires_gpu, false);
  assert.equal(classifyProductionModeFromIdea('قصص قطط كرتون شخصيات متكررة').requires_gpu, true);

  // Flow 1: Create new channel project from idea only
  const projNew = await createChannelOnboardingProject(env, {
    onboardingMode: 'new_channel_project',
    ideaAr: 'عالم السيارات الخارقة بالمصري بأسلوب Stock Footage وتعليق صوتي',
    skipLlm: true,
  });
  assert.ok(projNew.id.startsWith('CHPRJ-'));
  assert.equal(projNew.recommended_production_mode, 'stock_voiceover');
  assert.equal(projNew.requires_gpu, false, 'Stock channels must NOT require GPU credentials');
  assert.equal(projNew.auto_pilot_enabled, false, 'New channel must remain INACTIVE');
  assert.equal(projNew.activation_status, 'PENDING_YOUTUBE_VERIFICATION');
  assert.ok(projNew.official_youtube_flow.oauth_consent_url.includes('accounts.google.com/o/oauth2/v2/auth'));
  for (const field of ['market_research', 'channel_name_and_handle', 'logo_and_banner', 'description_ar', 'target_audience', 'channel_constitution', 'visual_identity', 'voice_style', 'content_strategy', 'publishing_plan', 'initial_video_ideas', 'required_resources']) {
    assert.ok(projNew.blueprint[field], `Blueprint missing required component: ${field}`);
  }

  // Flow 2: Connect existing YouTube channel + OAuth verification + Founder approval gate
  const projExisting = await createChannelOnboardingProject(env, {
    onboardingMode: 'connect_existing_youtube',
    ideaAr: 'رحلة الإيمان موشن جرافيك وتأملات قصيرة',
    youtubeUrl: 'https://www.youtube.com/@FaithJourneyAR',
    skipLlm: true,
  });
  assert.equal(projExisting.requires_gpu, false);

  // Approval BEFORE YouTube identity verification MUST fail!
  await assert.rejects(
    () => approveChannelAutonomousPublishing(db, { projectId: projExisting.id, founderConfirmed: true }),
    /YOUTUBE_IDENTITY_UNVERIFIED/,
  );

  // Add authorized YouTube OAuth resource & verify identity
  const ytRes = await addStudioResource(env, {
    provider: 'youtube_oauth',
    label_ar: 'OAuth رحلة الإيمان',
    account_project_scope: 'gcp:faith-project',
    assignment_mode: 'dedicated',
    assigned_channels: [projExisting.channel_id],
    credentials: { client_id: 'cid', client_secret: 'csec', refresh_token: '1//refresh-token-valid-9999' },
  });

  // Identity mismatch test
  const mismatchFetch = async (url) => {
    if (String(url).includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'at-1' }), { status: 200 });
    return new Response(JSON.stringify({ items: [{ id: 'UC_WRONG', snippet: { title: 'Wrong', customUrl: '@WrongHandle' }, statistics: { subscriberCount: '5' } }] }), { status: 200 });
  };
  await assert.rejects(
    () => verifyOnboardingYouTubeIdentity(env, { projectId: projExisting.id, youtubeOauthResourceId: ytRes.id, fetchImpl: mismatchFetch }),
    /CHANNEL_IDENTITY_MISMATCH/,
  );

  // Matching YouTube OAuth verification succeeds
  const validFetch = async (url) => {
    if (String(url).includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'at-2' }), { status: 200 });
    return new Response(JSON.stringify({ items: [{ id: 'UC_FAITH_001', snippet: { title: 'رحلة الإيمان', customUrl: '@FaithJourneyAR' }, statistics: { subscriberCount: '120' } }] }), { status: 200 });
  };
  const verified = await verifyOnboardingYouTubeIdentity(env, { projectId: projExisting.id, youtubeOauthResourceId: ytRes.id, fetchImpl: validFetch });
  assert.equal(verified.verification.verified, true);
  assert.equal(verified.verification.youtube_channel_id, 'UC_FAITH_001');
  assert.equal(verified.auto_pilot_enabled, false);

  // Explicit Founder approval recorded, yet channel stays INACTIVE until Phase 4 adapter_validated = 1!
  const approved = await approveChannelAutonomousPublishing(db, { projectId: projExisting.id, founderConfirmed: true });
  assert.equal(approved.founder_approved_autonomous_publish, true);
  assert.equal(approved.adapter_validated, false);
  assert.equal(approved.auto_pilot_enabled, false);
  assert.equal(approved.activation_status, 'VERIFIED_INACTIVE_AWAITING_ADAPTER');

  const allProjs = await listOnboardingProjects(db);
  assert.equal(allProjs.length, 2);
});
