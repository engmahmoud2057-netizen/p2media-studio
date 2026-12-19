// Non-publishing reversible CAS. No consumer can observe an intermediate state in a D1 batch.
export async function rehearseClaim(db,channel,id,key) {
  if (!key.startsWith('shadow-')) throw Error('SHADOW_ONLY');
  const [take,release]=await db.batch([
    db.prepare(`UPDATE evergreen_reserve SET consumed_key=? WHERE channel_id=? AND episode_id=?
      AND status='READY' AND consumed_key IS NULL AND consumed_at IS NULL AND EXISTS(
        SELECT 1 FROM creator_episodes e WHERE e.id=evergreen_reserve.episode_id AND e.channel_id=evergreen_reserve.channel_id
        AND e.publish_status='evergreen_reserved' AND e.script_json=evergreen_reserve.approved_script_json
        AND e.ypp_verdict='MONETIZATION_SAFE' AND coalesce(e.youtube_video_id,'')='' AND coalesce(e.tiktok_publish_id,'')='')`)
      .bind(key,channel,id),
    db.prepare(`UPDATE evergreen_reserve SET consumed_key=NULL WHERE channel_id=? AND episode_id=?
      AND consumed_key=? AND status='READY' AND changes()=1`).bind(channel,id,key)
  ]);
  return take.meta.changes===1&&release.meta.changes===1;
}
