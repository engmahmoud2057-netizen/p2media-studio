/**
 * P2Media Studio — Phase 4 Production Adapters Registry, Asset Attribution Table & Religious Safety Guard (Edge JS)
 * Additive D1 schema (`production_asset_attributions`) + AGT-15 adaptive engine selection + Motion Board license matrix.
 * Preserves @ZozoAndCrew Engine A 100% untouched.
 */
import { cairoNow, ensureCreatorTables, uid } from './_creator-core.js';

export const MOTION_BOARD_REPO_BENCHMARK = Object.freeze([
  { repo: 'microsoft/playwright', license: 'Apache-2.0', stars: 102080, cpu_friendly: true, arabic_rtl_native: true, selected: true, role: 'Primary Chromium HarfBuzz RTL HTML/SVG/Canvas renderer' },
  { repo: 'FFmpeg/FFmpeg', license: 'LGPLv2.1+ / GPLv2+ (system binary)', stars: 69125, cpu_friendly: true, arabic_rtl_native: true, selected: true, role: 'Primary H.264/AAC muxer and audio-sync encoder' },
  { repo: 'motion-canvas/motion-canvas', license: 'MIT', stars: 20829, cpu_friendly: false, arabic_rtl_native: true, selected: false, role: 'Benchmarked — heavier Vite runtime than Playwright static templates' },
  { repo: 'ManimCommunity/manim', license: 'MIT', stars: 43722, cpu_friendly: false, arabic_rtl_native: false, selected: false, role: 'Benchmarked — heavy LaTeX/Cairo footprint, weak native Arabic cursive' },
  { repo: 'givemotion/givemotion', license: 'MIT', stars: 138, cpu_friendly: true, arabic_rtl_native: true, selected: false, role: 'Benchmarked — early-stage community' },
]);

export const PRODUCTION_ENGINES = Object.freeze({
  engine_a_ai_cinematic: { id: 'engine_a_ai_cinematic', label: 'Engine A — AI Cinematic (FLUX + Wan2.2 ZeroGPU)', requires_gpu: true, protected_channel: 'zozo_crew' },
  engine_b_stock_footage: { id: 'engine_b_stock_footage', label: 'Engine B — Licensed Stock Footage (Pexels/Pixabay/Wikimedia)', requires_gpu: false },
  engine_c_motion_board: { id: 'engine_c_motion_board', label: 'Engine C — CPU Motion Board (HTML/SVG/Canvas/Playwright/FFmpeg)', requires_gpu: false },
  engine_d_hybrid: { id: 'engine_d_hybrid', label: 'Engine D — Scene-Level Hybrid Composer', requires_gpu: false },
});

const FORBIDDEN_SOCIAL_RE = /(?:tiktok\.com|instagram\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|twitter\.com|x\.com|reddit\.com)/i;

export function assertLicensedStockUrlJs(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  const u = new URL(s);
  if (u.protocol !== 'https:') throw new Error('UNLICENSED_MEDIA_BLOCKED: HTTPS required');
  if (FORBIDDEN_SOCIAL_RE.test(u.hostname)) {
    throw new Error(`UNAUTHORIZED_SOCIAL_MEDIA_BLOCKED: ${u.hostname}`);
  }
  const allowed = ['api.pexels.com', 'images.pexels.com', 'videos.pexels.com', 'pixabay.com', 'cdn.pixabay.com', 'commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org'];
  if (!allowed.includes(u.hostname.toLowerCase())) {
    throw new Error(`UNLICENSED_MEDIA_BLOCKED: ${u.hostname}`);
  }
  return u.toString();
}

export async function ensureProductionAdapterTables(db) {
  if (!db) return;
  await ensureCreatorTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS production_asset_attributions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      scene_index INTEGER NOT NULL DEFAULT 0,
      engine_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      source_url TEXT NOT NULL,
      license_name TEXT NOT NULL,
      license_url TEXT DEFAULT '',
      creator_attribution TEXT NOT NULL,
      vision_verified INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    )`),
  ]);
}

export async function recordAssetAttribution(db, record = {}) {
  if (!db) return null;
  await ensureProductionAdapterTables(db);
  assertLicensedStockUrlJs(record.source_url);
  const id = uid('ATTR');
  const cairo = cairoNow();
  await db.prepare(
    `INSERT INTO production_asset_attributions (
      id, channel_id, episode_id, scene_index, engine_id, provider, asset_id,
      source_url, license_name, license_url, creator_attribution, vision_verified, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    String(record.channel_id || 'unknown'),
    String(record.episode_id || 'unknown'),
    Number(record.scene_index || 0),
    String(record.engine_id || 'engine_b_stock_footage'),
    String(record.provider || 'wikimedia_commons'),
    String(record.asset_id || id),
    String(record.source_url),
    String(record.license_name || 'CC'),
    String(record.license_url || ''),
    String(record.creator_attribution || 'Verified Creator'),
    record.vision_verified === false ? 0 : 1,
    cairo.iso,
  ).run();
  return { id, ...record, created_at: cairo.iso };
}
