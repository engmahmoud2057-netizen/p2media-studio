import { CREATOR_OS_VERSION, CREATOR_AGENTS_10, cairoNow, jsonResponse } from '../_creator-core.js';

export async function onRequestGet({ env }) {
  const results = await Promise.allSettled([
    countRows(env?.DB, 'SELECT COUNT(*) AS cnt FROM creator_channels'),
    countRows(env?.DB, 'SELECT COUNT(*) AS cnt FROM creator_episodes'),
  ]);
  const counts = results.map((result) => result.status === 'fulfilled' ? result.value : null);
  const healthy = counts.every((count) => count !== null);
  const pagesSha = typeof env?.CF_PAGES_COMMIT_SHA === 'string' ? env.CF_PAGES_COMMIT_SHA : '';
  return jsonResponse(healthy ? 200 : 503, {
    status: healthy ? 'healthy' : 'degraded',
    database: healthy ? 'readable' : 'unverified',
    deployed_commit_sha: /^[a-f0-9]{40}$/i.test(pagesSha) ? pagesSha.toLowerCase() : null,
    brand: 'P2Media (by P2Tech Holding)',
    holding_company: 'P2Tech — Power To Tech Egypt',
    service: 'P2Media Autonomous YouTube & TikTok Growth Studio',
    version: CREATOR_OS_VERSION,
    cairo_time: cairoNow().iso,
    agents_count: CREATOR_AGENTS_10.length,
    channels_count: counts[0],
    episodes_count: counts[1],
    capabilities: {
      gemini_configured: Boolean(env?.GEMINI_API_KEY),
      grok_configured: Boolean(env?.XAI_API_KEY),
      youtube_api_configured: Boolean(env?.YOUTUBE_API_KEY || env?.YOUTUBE_REFRESH_TOKEN),
      tiktok_api_configured: Boolean(env?.TIKTOK_ACCESS_TOKEN),
      telegram_gm_configured: Boolean(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN),
      omega_forge_enabled: String(env?.P2MEDIA_OMEGA_FORGE_ENABLED || env?.OMEGA_FORGE_ENABLED || '').toLowerCase() === 'true',
      omega_forge_mode: env?.P2MEDIA_OMEGA_FORGE_MODE || env?.OMEGA_FORGE_MODE || null,
    },
  });
}

async function countRows(db, query) {
  // This GET is a probe, not a schema bootstrap or data seeding path.
  if (!db) return null;
  const row = await db.prepare(query).first();
  return Number.isSafeInteger(row?.cnt) && row.cnt >= 0 ? row.cnt : null;
}
