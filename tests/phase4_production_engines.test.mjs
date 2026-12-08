import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOTION_BOARD_REPO_BENCHMARK,
  PRODUCTION_ENGINES,
  assertLicensedStockUrlJs,
  recordAssetAttribution,
} from '../functions/_production-adapters.js';

test('Phase 4 Edge Registry: registers Engines A-D and benchmarks all 5 Motion Board repositories with licenses', () => {
  assert.deepEqual(
    Object.keys(PRODUCTION_ENGINES).sort(),
    ['engine_a_ai_cinematic', 'engine_b_stock_footage', 'engine_c_motion_board', 'engine_d_hybrid'],
  );
  assert.equal(PRODUCTION_ENGINES.engine_a_ai_cinematic.protected_channel, 'zozo_crew');
  assert.equal(PRODUCTION_ENGINES.engine_b_stock_footage.requires_gpu, false);
  assert.equal(PRODUCTION_ENGINES.engine_c_motion_board.requires_gpu, false);

  const repos = MOTION_BOARD_REPO_BENCHMARK.map((r) => r.repo).sort();
  assert.deepEqual(repos, [
    'FFmpeg/FFmpeg',
    'ManimCommunity/manim',
    'givemotion/givemotion',
    'microsoft/playwright',
    'motion-canvas/motion-canvas',
  ]);
});

test('Phase 4 Engine B Security: allows official licensed stock/Wikimedia URLs and blocks unauthorized social media downloads', () => {
  assert.equal(
    assertLicensedStockUrlJs('https://commons.wikimedia.org/wiki/File:Car.jpg'),
    'https://commons.wikimedia.org/wiki/File:Car.jpg',
  );
  assert.equal(
    assertLicensedStockUrlJs('https://videos.pexels.com/video-files/1234/hd.mp4'),
    'https://videos.pexels.com/video-files/1234/hd.mp4',
  );
  for (const bad of [
    'https://www.tiktok.com/@creator/video/123',
    'https://www.instagram.com/reel/abc/',
    'https://www.youtube.com/watch?v=xyz',
    'https://x.com/user/status/1',
    'http://commons.wikimedia.org/wiki/File:Car.jpg',
  ]) {
    assert.throws(() => assertLicensedStockUrlJs(bad), /BLOCKED/);
  }
});

test('Phase 4 Attribution Tracker: persists source_url, license, and creator attribution into D1', async () => {
  const inserted = [];
  const mockDb = {
    async batch() { return []; },
    prepare(sql) {
      return {
        async run() { return { success: true }; },
        bind(...args) {
          return {
            async run() {
              if (sql.includes('INSERT INTO production_asset_attributions')) inserted.push(args);
              return { success: true };
            },
          };
        },
      };
    },
  };
  const saved = await recordAssetAttribution(mockDb, {
    channel_id: 'cars_world',
    episode_id: 'EP-AUTO-1',
    scene_index: 0,
    engine_id: 'engine_b_stock_footage',
    provider: 'wikimedia_commons',
    asset_id: 'wm_12345',
    source_url: 'https://commons.wikimedia.org/wiki/File:Lamborghini.jpg',
    license_name: 'CC BY-SA 4.0',
    license_url: 'https://creativecommons.org/licenses/by-sa/4.0/',
    creator_attribution: 'Auto Photographer',
    vision_verified: true,
  });
  assert.ok(saved.id.startsWith('ATTR-'));
  assert.equal(inserted.length, 1);
});
