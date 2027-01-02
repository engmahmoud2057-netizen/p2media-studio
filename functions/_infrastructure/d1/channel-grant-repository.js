/**
 * Channels the signed-in founder registered from the dashboard. They stay authorized
 * without an environment edit. Reserved ids can never be granted this way.
 */
export const RESERVED_CHANNEL_IDS = Object.freeze(['global', 'studio_release', 'zozo_crew']);
export const CHANNEL_ID_PATTERN = /^[a-z0-9][a-z0-9_]{0,30}[a-z0-9]$/;

export async function withRegisteredChannels(env) {
  const rows = await env?.DB?.prepare(
    "SELECT channel_id FROM omega_idempotency_keys WHERE scope='channel_grant' AND status='GRANTED'"
  ).all().catch(() => null);
  const ids = (rows?.results || []).map((row) => row.channel_id)
    .filter((id) => CHANNEL_ID_PATTERN.test(id) && !RESERVED_CHANNEL_IDS.includes(id));
  return ids.length ? { ...env, REGISTERED_CHANNEL_IDS: Object.freeze(ids) } : env;
}

export async function grantChannel(db, channelId) {
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, created_at, updated_at)
     VALUES (?, 'channel_grant', ?, ?, 'GRANTED', ?, ?)`
  ).bind(`channel_grant:${channelId}`, channelId, channelId, now, now).run();
}
