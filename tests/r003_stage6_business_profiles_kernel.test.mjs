/**
 * P2Media R003 Stage 6 — Generic Business Kernel, Multi-Industry Profiles (Media, Travel, Commerce),
 * Fair Scheduler (>5 and 0 active), and Gate G13 SOLID Fitness Suite
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  createBusinessKernel,
  planFairBusinessSchedule,
} from '../functions/_r003-business-kernel.js';
import {
  COMMERCE_STORE_PROFILE_V1,
  MEDIA_YOUTUBE_PROFILE_V1,
  TRAVEL_AVIATION_PROFILE_V1,
} from '../functions/_r003-business-profiles.js';
import cronDispatcher from '../cron_dispatcher/src/index.js';
import { REPO_ROOT, installNoLiveEgressGuard } from './helpers/r003_isolated_harness.mjs';

test('Stage 6 / G13 + DIP/OCP: Shared business kernel has zero Media/YouTube/tenant/AGT coupling and zero imports', () => {
  const kernelSrc = fs.readFileSync(path.join(REPO_ROOT, 'functions/_r003-business-kernel.js'), 'utf8');
  assert.equal(/^\s*import\s+/m.test(kernelSrc), false, 'Kernel MUST have zero adapter imports (DIP)');
  for (const forbidden of [/youtube/i, /tamanina_space/i, /zozo_crew/i, /quran/i, /\bAGT-\d{2}\b/, /\bshorts\b/i]) {
    assert.equal(forbidden.test(kernelSrc), false, `Generic kernel must not contain domain literal ${forbidden}`);
  }
});

test('Stage 6 / G13: Media, Travel, and Commerce run independently on unchanged kernel with distinct grants, guards, connectors, and zero cross-profile leakage', async () => {
  const kernel = createBusinessKernel();
  kernel.registerProfile(MEDIA_YOUTUBE_PROFILE_V1);
  kernel.registerProfile(TRAVEL_AVIATION_PROFILE_V1);
  kernel.registerProfile(COMMERCE_STORE_PROFILE_V1);

  assert.equal(kernel.listProfiles().length, 3);

  // 1) MEDIA PROFILE: religious guard blocks music; paused business blocked; approved publish requires verified scoped receipt
  const mediaMusicBlocked = await kernel.executeBusinessWorkflow({
    tenantId: 'p2media',
    businessId: 'tamanina_space',
    profileId: 'media.youtube.v1',
    grantedCapabilities: ['compose', 'publish'],
    requiredCapability: 'publish',
    workflowId: 'content_production',
    payload: { title_ar: 'حلقة هادئة', religious_profile: true, contains_music: true, publish: true, explicit_approval: true },
  });
  assert.equal(mediaMusicBlocked.ok, false);
  assert.equal(mediaMusicBlocked.reason, 'POLICY_MUSIC_FORBIDDEN_ON_RELIGIOUS_PROFILE');

  const mediaPaused = await kernel.executeBusinessWorkflow({
    tenantId: 'p2media',
    businessId: 'zozo_crew',
    profileId: 'media.youtube.v1',
    paused: true,
    grantedCapabilities: ['publish'],
    requiredCapability: 'publish',
    workflowId: 'content_production',
    payload: { title_ar: 'حلقة زوزو', publish: true, explicit_approval: true },
  });
  assert.equal(mediaPaused.status, 'PAUSED_BUSINESS_BLOCKED');

  const mockYtConnector = {
    connector_ref: 'youtube',
    async executeEffect({ scope, idempotency_key }) {
      return { ok: true, receipt: { scope, operation: 'publish', id: `YT-SIM-${idempotency_key}`, verified: true } };
    },
  };
  const mediaPub = await kernel.executeBusinessWorkflow({
    tenantId: 'p2media',
    businessId: 'tamanina_space',
    profileId: 'media.youtube.v1',
    grantedCapabilities: ['compose', 'publish'],
    requiredCapability: 'publish',
    workflowId: 'content_production',
    payload: { episode_id: 'EP-SIM-1', title_ar: 'سكينة الفجر', religious_profile: true, contains_music: false, publish: true, explicit_approval: true },
    connector: mockYtConnector,
  });
  assert.equal(mediaPub.ok, true);
  assert.equal(mediaPub.effect, 'publish_confirmed');
  assert.equal(mediaPub.receipt.verified, true);

  // 2) TRAVEL PROFILE: quote expiry blocked; no YouTube connector accepted; valid quote + approval produces mock booking receipt
  const travelExpired = await kernel.executeBusinessWorkflow({
    tenantId: 'p2travel',
    businessId: 'cairo_wings',
    profileId: 'travel.aviation.v1',
    grantedCapabilities: ['fare_research', 'book_reservation'],
    requiredCapability: 'book_reservation',
    workflowId: 'confirmed_booking',
    payload: {
      quote_id: 'Q-101',
      origin: 'CAI',
      destination: 'JED',
      passengers: 2,
      seats_available: 4,
      fare_usd: 320,
      quote_expires_at: '2026-12-27T10:00:00Z',
      explicit_approval: true,
    },
    nowIso: '2026-12-27T12:00:00Z',
  });
  assert.equal(travelExpired.ok, false);
  assert.equal(travelExpired.reason, 'quote_expired');

  // Cross-profile connector isolation: YouTube connector rejected on Travel!
  const travelWrongConnector = await kernel.executeBusinessWorkflow({
    tenantId: 'p2travel',
    businessId: 'cairo_wings',
    profileId: 'travel.aviation.v1',
    grantedCapabilities: ['book_reservation'],
    requiredCapability: 'book_reservation',
    workflowId: 'confirmed_booking',
    payload: {
      quote_id: 'Q-102',
      origin: 'CAI',
      destination: 'JED',
      passengers: 1,
      seats_available: 3,
      fare_usd: 290,
      quote_expires_at: '2026-12-27T18:00:00Z',
      explicit_approval: true,
    },
    connector: mockYtConnector,
    nowIso: '2026-12-27T12:00:00Z',
  });
  assert.equal(travelWrongConnector.ok, false);
  assert.equal(travelWrongConnector.status, 'CONNECTOR_PROFILE_MISMATCH');

  const mockGdsConnector = {
    connector_ref: 'gds_booking_sim',
    async executeEffect({ scope }) {
      return { ok: true, receipt: { scope, operation: 'booking', id: 'PNR-SIM-8841', verified: true } };
    },
  };
  const travelBooked = await kernel.executeBusinessWorkflow({
    tenantId: 'p2travel',
    businessId: 'cairo_wings',
    profileId: 'travel.aviation.v1',
    grantedCapabilities: ['fare_research', 'book_reservation'],
    requiredCapability: 'book_reservation',
    workflowId: 'confirmed_booking',
    payload: {
      quote_id: 'Q-102',
      origin: 'CAI',
      destination: 'JED',
      passengers: 1,
      seats_available: 3,
      fare_usd: 290,
      quote_expires_at: '2026-12-27T18:00:00Z',
      explicit_approval: true,
    },
    connector: mockGdsConnector,
    nowIso: '2026-12-27T12:00:00Z',
  });
  assert.equal(travelBooked.ok, true);
  assert.equal(travelBooked.effect, 'booking_confirmed');
  assert.equal(travelBooked.receipt.id, 'PNR-SIM-8841');

  // 3) COMMERCE PROFILE: insufficient stock blocked; ISP capability denial works; valid order produces mock order receipt
  const commerceOutOfStock = await kernel.executeBusinessWorkflow({
    tenantId: 'p2shop',
    businessId: 'nile_market',
    profileId: 'commerce.store.v1',
    grantedCapabilities: ['order_fulfillment'],
    requiredCapability: 'order_fulfillment',
    workflowId: 'order_checkout',
    payload: { order_ref: 'ORD-1', sku: 'SKU-55', requested_qty: 5, available_stock: 2, unit_price: 120, explicit_approval: true },
  });
  assert.equal(commerceOutOfStock.ok, false);
  assert.equal(commerceOutOfStock.reason, 'insufficient_stock');

  // ISP check: actor with only product_research CANNOT execute order_fulfillment
  const commerceDeniedCap = await kernel.executeBusinessWorkflow({
    tenantId: 'p2shop',
    businessId: 'nile_market',
    profileId: 'commerce.store.v1',
    grantedCapabilities: ['product_research'],
    requiredCapability: 'order_fulfillment',
    workflowId: 'order_checkout',
    payload: { order_ref: 'ORD-2', sku: 'SKU-55', requested_qty: 1, available_stock: 10, unit_price: 120, explicit_approval: true },
  });
  assert.equal(commerceDeniedCap.status, 'CAPABILITY_GRANT_DENIED');

  const mockCommerceConnector = {
    connector_ref: 'commerce_erp_sim',
    async executeEffect({ scope }) {
      return { ok: true, receipt: { scope, operation: 'order', id: 'ORD-SIM-992', verified: true } };
    },
  };
  const commerceOk = await kernel.executeBusinessWorkflow({
    tenantId: 'p2shop',
    businessId: 'nile_market',
    profileId: 'commerce.store.v1',
    grantedCapabilities: ['order_fulfillment'],
    requiredCapability: 'order_fulfillment',
    workflowId: 'order_checkout',
    payload: { order_ref: 'ORD-2', sku: 'SKU-55', requested_qty: 2, available_stock: 10, unit_price: 120, catalog_price: 120, explicit_approval: true },
    connector: mockCommerceConnector,
  });
  assert.equal(commerceOk.ok, true);
  assert.equal(commerceOk.effect, 'order_confirmed');
  assert.equal(commerceOk.artifact.total_amount, 240);
  assert.equal(commerceOk.receipt.id, 'ORD-SIM-992');

  // Cross-tenant forged receipt MUST be rejected by kernel!
  const forgedConnector = {
    connector_ref: 'commerce_erp_sim',
    async executeEffect() {
      return { ok: true, receipt: { scope: ['other-tenant', 'other-biz'], operation: 'order', id: 'FORGED', verified: true } };
    },
  };
  const forged = await kernel.executeBusinessWorkflow({
    tenantId: 'p2shop',
    businessId: 'nile_market',
    profileId: 'commerce.store.v1',
    grantedCapabilities: ['order_fulfillment'],
    requiredCapability: 'order_fulfillment',
    workflowId: 'order_checkout',
    payload: { order_ref: 'ORD-3', sku: 'SKU-55', requested_qty: 1, available_stock: 5, unit_price: 50, explicit_approval: true },
    connector: forgedConnector,
  });
  assert.equal(forged.ok, false);
  assert.equal(forged.status, 'EXTERNAL_RECEIPT_UNVERIFIED');
});

test('Stage 6 / C33 + C34 + G13: Fair scheduler handles 7+ active businesses without starvation, 0 active schedules 0, and discovery error stays observable', () => {
  // 1) Zero active businesses -> schedules 0 (NEVER falls back to fixed default channel!)
  const noneActive = planFairBusinessSchedule({
    businesses: [
      { tenant_id: 't1', business_id: 'zozo_crew', active: true, paused: true },
      { tenant_id: 't1', business_id: 'p2tech_yt', active: false, paused: false },
    ],
  });
  assert.equal(noneActive.ok, true);
  assert.equal(noneActive.status, 'NO_ACTIVE_BUSINESSES');
  assert.deepEqual(noneActive.scheduled, []);

  // 2) Discovery error -> observable failure, 0 fallback dispatch
  const errPlan = planFairBusinessSchedule({
    discoveryError: new Error('CHANNELS_API_HTTP_503'),
  });
  assert.equal(errPlan.ok, false);
  assert.equal(errPlan.status, 'DISCOVERY_ERROR');
  assert.deepEqual(errPlan.scheduled, []);

  // 3) 7 active businesses with batchLimit=5 -> two fair rounds cover ALL 7 without starving #6 and #7!
  const seven = Array.from({ length: 7 }, (_, i) => ({
    tenant_id: 't1',
    business_id: `biz_${i + 1}`,
    active: true,
    paused: false,
    last_dispatched_ms: i * 1000,
  }));
  const batch1 = planFairBusinessSchedule({ businesses: seven, batchLimit: 5, cursorOffset: 0 });
  assert.equal(batch1.ok, true);
  assert.equal(batch1.scheduled.length, 5);
  assert.equal(batch1.has_more, true);

  const batch2 = planFairBusinessSchedule({ businesses: seven, batchLimit: 5, cursorOffset: batch1.next_cursor });
  const covered = new Set([...batch1.scheduled, ...batch2.scheduled].map((b) => b.business_id));
  assert.equal(covered.size, 7, 'Paginated fair scheduler MUST cover businesses 6 and 7 without starvation');
});

test('Stage 6 / C33 Live Cron Dispatcher: 0 active channels dispatches 0, discovery HTTP 503 fails closed with 0 dispatches, and 7 active channels all dispatch without 5-cap truncation', async () => {
  const controller = { cron: '15 8,14,17,21 * * *', scheduledTime: Date.UTC(2026, 11, 27, 8, 15, 0) };
  const baseEnv = { CREATOR_OS_BASE_URL: 'https://fixture.local', STUDIO_BRIDGE_KEY: 'test-bridge' };

  // 1) 0 active channels -> 0 dispatches (no silent fallback to tamanina_space!)
  let dispatched = [];
  let guard = installNoLiveEgressGuard(async (url, init) => {
    if (url === 'https://fixture.local/api/channels') {
      return Response.json({ channels: [{ id: 'zozo_crew', auto_pilot_enabled: 0 }, { id: 'tamanina_space', auto_pilot_enabled: 0 }] });
    }
    dispatched.push({ url, body: JSON.parse(init?.body || '{}') });
    return Response.json({ ok: true });
  });
  try {
    await cronDispatcher.scheduled(controller, baseEnv);
    assert.equal(dispatched.length, 0, '0 active channels MUST schedule 0 dispatches');
  } finally {
    guard.restore();
  }

  // 2) Discovery HTTP 503 -> 0 dispatches (fail closed!)
  dispatched = [];
  guard = installNoLiveEgressGuard(async (url, init) => {
    if (url === 'https://fixture.local/api/channels') return new Response('unavailable', { status: 503 });
    dispatched.push({ url, body: JSON.parse(init?.body || '{}') });
    return Response.json({ ok: true });
  });
  try {
    await cronDispatcher.scheduled(controller, baseEnv);
    assert.equal(dispatched.length, 0, 'Discovery HTTP 503 MUST fail closed with 0 fallback dispatches');
  } finally {
    guard.restore();
  }

  // 3) 7 active channels -> ALL 7 dispatched (no silent 5-channel truncation!)
  dispatched = [];
  guard = installNoLiveEgressGuard(async (url, init) => {
    if (url === 'https://fixture.local/api/channels') {
      return Response.json({
        channels: Array.from({ length: 7 }, (_, i) => ({
          id: `biz_${i + 1}`,
          auto_pilot_enabled: 1,
          updated_at: `2026-12-27T0${i}:00:00Z`,
        })),
      });
    }
    dispatched.push({ url, body: JSON.parse(init?.body || '{}') });
    return Response.json({ ok: true });
  });
  try {
    await cronDispatcher.scheduled(controller, baseEnv);
    assert.equal(dispatched.length, 7, 'All 7 active channels MUST be dispatched without 5-cap starvation');
  } finally {
    guard.restore();
  }
});
