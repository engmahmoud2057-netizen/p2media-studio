// A lost worker may already have sent its response. Retire it without replay.
export async function retireExpiredPrivateReplies(db, channelId, now = Date.now()) {
  const result = await db.prepare(`UPDATE omega_reasoning_checkpoints
    SET status = CASE status WHEN 'TG_RUNNING' THEN 'TG_OUTCOME_UNVERIFIED' ELSE 'TG_EXPIRED' END,
        last_error = CASE status WHEN 'TG_RUNNING' THEN 'INTERRUPTED_OUTCOME_UNKNOWN' ELSE 'REQUEST_EXPIRED' END,
        updated_at = datetime('now')
    WHERE capability = 'private_telegram' AND channel_id = ?
      AND status IN ('TG_WAITING', 'TG_RUNNING')
      AND json_valid(payload_json)
      AND json_type(payload_json, '$.expires') = 'integer'
      AND json_extract(payload_json, '$.expires') <= ?
      AND (status <> 'TG_RUNNING' OR julianday(updated_at) < julianday('now', '-150 seconds'))`)
    .bind(channelId, now).run();
  if (result?.success !== true || !Number.isSafeInteger(result.meta?.changes)) {
    throw new Error('PRIVATE_CHECKPOINT_RETIREMENT_UNVERIFIED');
  }
  return result.meta.changes;
}
