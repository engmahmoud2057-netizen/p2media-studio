/**
 * P2Media Clean Architecture — D1 Read Indexes
 * ============================================
 * D1's free plan allows 5,000,000 rows read a day and then refuses every query until 00:00 UTC. It counts rows
 * scanned, not rows returned. On 2027-01-02 the scheduler's small questions, each scanning a whole table hundreds of
 * times, used the day up at 18:58 Cairo and stopped the company. These indexes answer them from a few rows.
 * Additive only.
 */
const READ_INDEXES = [
  'idx_omega_idem_scope ON omega_idempotency_keys (scope, channel_id, updated_at)',
  'idx_omega_idem_status ON omega_idempotency_keys (status, updated_at)',
  'idx_omega_audit_action ON omega_audit_log (action, channel_id, created_at)',
  'idx_omega_res_status ON omega_resource_reservations (status, created_at)',
  'idx_omega_tasks_state ON omega_tasks (status, updated_at)',
  'idx_omega_traces_recent ON omega_execution_traces (channel_id, created_at)',
  'idx_omega_spend_day ON omega_emergency_spend_ledger (day_utc)',
  'idx_creator_episodes_video ON creator_episodes (channel_id, youtube_video_id)',
  'idx_salma_findings_recent ON salma_learning_findings (channel_id, created_at)',
];

const prepared = new WeakSet();

/** Runs once per worker. A table that does not exist yet is skipped and tried again by the next worker. */
export async function ensureReadIndexes(db) {
  if (prepared.has(db)) return;
  prepared.add(db);
  for (const index of READ_INDEXES) {
    await db.prepare(`CREATE INDEX IF NOT EXISTS ${index}`).run().catch(() => null);
  }
}
