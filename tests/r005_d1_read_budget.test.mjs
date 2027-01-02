/**
 * R005 — The scheduler's repeated questions read a few rows, not whole tables (D1 free plan: 5M rows read a day).
 * Isolated SQLite D1 only ($0.00, zero live egress).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { runCloudflareHeartbeatSweep } from '../functions/_omega-autonomous-institution.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureDualIntelligenceTables } from '../functions/_infrastructure/d1/dual-state-and-quota-repository.js';
import { ensureReadIndexes } from '../functions/_infrastructure/d1/read-indexes-repository.js';
import { ensureAudienceIntelligenceTables } from '../functions/_infrastructure/youtube/youtube-analytics-gateway.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureEmergencySpendTable } from '../functions/_omega-paid-emergency.js';
import { createIsolatedD1, installNoLiveEgressGuard } from './helpers/r003_isolated_harness.mjs';

// The queries that read the most rows on 2027-01-02, from Cloudflare's own list.
const BUSIEST = {
  'audience psychology': "SELECT s.video_id, e.title_ar FROM yt_shorts_intelligence s LEFT JOIN creator_episodes e ON e.channel_id = s.channel_id AND e.youtube_video_id = s.video_id WHERE s.channel_id = 'c' ORDER BY s.evaluated_at DESC LIMIT 15",
  'founder authority': "SELECT correlation_id FROM omega_idempotency_keys WHERE scope='s' AND status='FOUNDER_RISK_ACCEPTED' AND json_valid(response_json) ORDER BY updated_at DESC LIMIT 1",
  'channel grants': "SELECT channel_id FROM omega_idempotency_keys WHERE scope='channel_grant' AND status='GRANTED'",
  'shorts done today': "SELECT COUNT(*) AS cnt FROM omega_idempotency_keys WHERE scope='studio_workday_release' AND channel_id='c' AND idempotency_key LIKE 'k%' AND status IN ('COMPLETED','COMPLETED_REJECTED')",
  'locks by age': "SELECT idempotency_key FROM omega_idempotency_keys WHERE status = 'IN_PROGRESS' ORDER BY updated_at ASC LIMIT 20",
  'locks by name': "SELECT idempotency_key FROM omega_idempotency_keys WHERE idempotency_key LIKE 'k%' AND status = 'IN_PROGRESS' LIMIT 1",
  'workday of today': "SELECT status FROM omega_idempotency_keys WHERE scope='founder_live_workday' AND channel_id='c' ORDER BY updated_at DESC LIMIT 1",
  'team findings': "SELECT finding_ar FROM salma_learning_findings WHERE channel_id = 'c' ORDER BY created_at DESC LIMIT 8",
  'release decision': "SELECT detail_json FROM omega_audit_log WHERE action = 'PRODUCTION_RELEASE_LANE' AND channel_id = 'c' AND instr(detail_json, 'longform') > 0 ORDER BY created_at DESC LIMIT 1",
  'recent traces': "SELECT execution_id FROM omega_execution_traces WHERE channel_id = 'c' ORDER BY created_at DESC LIMIT 20",
  'stale reservations': "UPDATE omega_resource_reservations SET status = 'RECONCILED' WHERE status = 'RESERVED' AND call_category LIKE '%sandbase%' AND created_at < '2027'",
  'task leases': "SELECT id FROM omega_tasks WHERE id LIKE 'OMG-TSK-DEL-%' AND status = 'IN_PROGRESS' LIMIT 1",
  'spent today': "SELECT SUM(estimated_usd) FROM omega_emergency_spend_ledger WHERE day_utc = '2027-01-02' AND status IN ('RESERVED','SETTLED')",
};

async function database() {
  const d1 = createIsolatedD1();
  for (const ensure of [ensureCreatorTables, ensureOmegaTables, ensureDualIntelligenceTables, ensureAudienceIntelligenceTables, ensureEmergencySpendTable]) await ensure(d1.db);
  return d1;
}
const plan = (d1, query) => d1.sql.prepare(`EXPLAIN QUERY PLAN ${query}`).all().map((step) => step.detail);

test('The busiest questions are answered from an index', async () => {
  const d1 = await database();
  const scans = (query) => plan(d1, query).some((step) => /^SCAN /.test(step));
  assert.equal(scans(BUSIEST['channel grants']), true, 'without the indexes the whole table is read');
  await ensureReadIndexes(d1.db);
  for (const [name, query] of Object.entries(BUSIEST)) assert.equal(scans(query), false, `${name}: ${plan(d1, query).join(' / ')}`);
  for (const name of ['locks by age', 'workday of today', 'team findings', 'release decision', 'recent traces']) {
    assert.ok(!plan(d1, BUSIEST[name]).some((step) => step.includes('TEMP B-TREE')), `${name} stops at its first rows`);
  }
  d1.close();
});

test('The heartbeat prepares the indexes, and a missing table does not stop it', async () => {
  const d1 = createIsolatedD1();
  await ensureOmegaTables(d1.db);
  const guard = installNoLiveEgressGuard();
  try {
    await runCloudflareHeartbeatSweep({ DB: d1.db }, { fetchImpl: async () => new Response('', { status: 503 }) }).catch(() => null);
    const names = d1.sql.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_omega_idem%'").all().map((row) => row.name).sort();
    assert.deepEqual(names, ['idx_omega_idem_scope', 'idx_omega_idem_status']);
  } finally { guard.restore(); d1.close(); }
});
