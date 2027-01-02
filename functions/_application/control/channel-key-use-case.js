/**
 * A channel's own Gemini key. `manage` is the port to the resource manager (the only writer of stored keys).
 * A new key replaces the old one only after Google accepts it; a refused one is switched off again.
 */
import { dedicatedResourceIds } from '../../_resource-manager.js';

export async function changeChannelKey({ db, manage, channelId, apiKey = '' }) {
  const previous = await dedicatedResourceIds(db, 'gemini', channelId);
  const disable = (id) => manage({ action: 'toggle', resource_id: id, enabled: false });
  if (!apiKey) {
    for (const id of previous) await disable(id);
    return { result: 'removed' };
  }
  const { resource } = await manage({
    action: 'add', provider: 'gemini', assignment_mode: 'dedicated', assigned_channels: [channelId],
    account_project_scope: `channel:${channelId}`, label_ar: `مفتاح Gemini — ${channelId}`,
    credentials: { api_key: apiKey },
  });
  let health = 'ERROR';
  try {
    health = (await manage({ action: 'test', resource_id: resource.id })).test_result.health_status;
  } finally {
    if (health === 'ERROR') await disable(resource.id);
  }
  if (health === 'ERROR') return null;
  for (const id of previous) await disable(id);
  return { result: health, key_hint: resource.masked_hint };
}
