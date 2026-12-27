// Persistent Long-Term Agent Memory API (Cloudflare D1)
// Allows agents and the Founder to inspect, add, pin, or prune institutional memories per channel.
import { APPROVED_GEMINI_CASCADE } from '../_omega-cognitive-policy.js';
import {
  ensureCreatorTables,
  isAuthorizedRequest,
  jsonResponse,
  loadAgentMemoryContext,
  recordAgentMemory,
} from '../_creator-core.js';

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { error: 'Unauthorized' });
  }
  const db = env?.DB;
  await ensureCreatorTables(db);
  const url = new URL(request.url);
  const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
  const limit = Math.min(30, Math.max(1, Number(url.searchParams.get('limit') || 20)));
  const mem = await loadAgentMemoryContext(db, { channelId, limit });
  return jsonResponse(200, {
    channel_id: channelId,
    brain_model_primary: APPROVED_GEMINI_CASCADE[0],
    memory_count: mem.items.length,
    memories: mem.items,
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!(await isAuthorizedRequest(request, env))) {
    return jsonResponse(401, { error: 'Unauthorized' });
  }
  const db = env?.DB;
  await ensureCreatorTables(db);
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || 'add').toLowerCase();
  const channelId = String(body.channel_id || 'zozo_crew');

  if (action === 'delete' && body.memory_id) {
    await db.prepare('DELETE FROM creator_agent_memory WHERE id = ? AND channel_id = ?')
      .bind(String(body.memory_id), channelId).run();
    return jsonResponse(200, { status: 'deleted', memory_id: body.memory_id, channel_id: channelId });
  }

  if (!body.lesson_ar) {
    return jsonResponse(400, { error: 'lesson_ar is required' });
  }
  const saved = await recordAgentMemory(db, {
    channelId,
    agentId: String(body.agent_id || 'FOUNDER'),
    memoryType: String(body.memory_type || 'founder_directive'),
    titleAr: String(body.title_ar || body.lesson_ar.slice(0, 60)),
    lessonAr: String(body.lesson_ar),
    importance: Number(body.importance || 9),
    sourceEpisodeId: String(body.source_episode_id || ''),
  });
  return jsonResponse(201, { status: 'memory_saved', channel_id: channelId, memory: saved });
}
