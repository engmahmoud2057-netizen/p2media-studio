import { CREATOR_OS_VERSION, CREATOR_AGENTS_10, cairoNow, ensureCreatorTables, jsonResponse } from '../_creator-core.js';

export async function onRequestGet({ env }) {
  let channelsCount = 0;
  let episodesCount = 0;
  if (env?.DB) {
    await ensureCreatorTables(env.DB);
    const c = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM creator_channels').first().catch(() => null);
    const e = await env.DB.prepare('SELECT COUNT(*) AS cnt FROM creator_episodes').first().catch(() => null);
    channelsCount = Number(c?.cnt || 0);
    episodesCount = Number(e?.cnt || 0);
  }
  return jsonResponse(200, {
    status: 'healthy',
    brand: 'P2Media (by P2Tech Holding)',
    holding_company: 'P2Tech — Power To Tech Egypt',
    service: 'P2Media Autonomous YouTube & TikTok Growth Studio',
    version: CREATOR_OS_VERSION,
    cairo_time: cairoNow().iso,
    agents_count: CREATOR_AGENTS_10.length,
    channels_count: channelsCount,
    episodes_count: episodesCount,
    capabilities: {
      gemini_configured: Boolean(env?.GEMINI_API_KEY),
      youtube_api_configured: Boolean(env?.YOUTUBE_API_KEY || env?.YOUTUBE_REFRESH_TOKEN),
      tiktok_api_configured: Boolean(env?.TIKTOK_ACCESS_TOKEN),
      telegram_gm_configured: Boolean(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN),
    },
  });
}
