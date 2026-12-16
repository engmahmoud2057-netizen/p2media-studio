import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  claimPreviewDelivery,
  settlePreviewDelivery,
  listPreviewDeliveries,
  recordFounderIntervention,
  isValidPrivateFounderChatId,
} from '../functions/_omega-preview-delivery.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const norm = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(norm);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

test('STEP 3: Private Founder chat guard rejects group/channel IDs and mismatched chats', async () => {
  const db = createSqliteD1();
  await ensureOmegaTables(db);
  const env = { CREATOR_TELEGRAM_CHAT_ID: '6065493331' };

  assert.equal(isValidPrivateFounderChatId('6065493331'), true);
  assert.equal(isValidPrivateFounderChatId('-1001999888777'), false);
  assert.equal(isValidPrivateFounderChatId(''), false);

  const grp = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-6788B6FC',
    artifact_hash: HASH_A,
    rejection_reason: 'PROVIDER_QUOTA_EXHAUSTED',
    telegram_chat_id: '-1001999888777',
  });
  assert.equal(grp.ok, false);
  assert.equal(grp.allow_send, false);
  assert.equal(grp.error, 'FOUNDER_PRIVATE_CHAT_REQUIRED');

  const wrong = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-6788B6FC',
    artifact_hash: HASH_A,
    rejection_reason: 'PROVIDER_QUOTA_EXHAUSTED',
    telegram_chat_id: '999888777',
  });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.error, 'FOUNDER_PRIVATE_CHAT_MISMATCH');
});

test('STEP 3: D1 receipt persistence, dedup by (episode, hash, reason), and zero QA/YouTube bypass', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  db.raw.exec(`
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at)
    VALUES ('EP-6788B6FC', 'tamanina_space', 'short', 'اختبار', 'h', 'd', '{}', '{}', '{}', 'qa_blocked_needs_fix', '', '2026-12-16', '2026-12-16');
  `);
  const env = { CREATOR_TELEGRAM_CHAT_ID: '6065493331' };

  const c1 = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-6788B6FC',
    channel_id: 'tamanina_space',
    artifact_hash: HASH_A,
    rejection_reason: 'PROVIDER_QUOTA_EXHAUSTED',
    rejection_detail: 'Gemini 429',
    original_size_bytes: 9500000,
    reused_existing_artifact: true,
    intervention_type: 'FOUNDER_INTERVENTION',
    workflow_run_id: 'RUN-1',
  });
  assert.equal(c1.ok, true);
  assert.equal(c1.allow_send, true);
  assert.equal(c1.qa_bypassed, false);
  assert.equal(c1.youtube_publish_authorized, false);

  // Fail-closed: cannot settle DELIVERED without telegram_message_id
  const badSettle = await settlePreviewDelivery(db, {
    receipt_id: c1.receipt_id,
    delivery_status: 'DELIVERED',
  });
  assert.equal(badSettle.ok, false);
  assert.equal(badSettle.error, 'TELEGRAM_MESSAGE_ID_REQUIRED_FOR_DELIVERED');

  const s1 = await settlePreviewDelivery(db, {
    receipt_id: c1.receipt_id,
    delivery_status: 'DELIVERED',
    telegram_message_id: '1055',
    telegram_thumbnail_message_id: '1054',
    original_size_bytes: 9500000,
    delivered_size_bytes: 9500000,
    compressed_for_telegram: false,
    reused_existing_artifact: true,
  });
  assert.equal(s1.ok, true);
  assert.equal(s1.receipt.telegram_message_id, '1055');
  assert.equal(s1.receipt.telegram_thumbnail_message_id, '1054');
  assert.equal(s1.receipt.qa_bypassed, 0);
  assert.equal(s1.receipt.youtube_publish_authorized, 0);

  // Duplicate with identical (episode_id, artifact_hash, rejection_reason) MUST deduplicate
  const dup = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-6788B6FC',
    artifact_hash: HASH_A,
    rejection_reason: 'PROVIDER_QUOTA_EXHAUSTED',
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.allow_send, false);
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.reason, 'ALREADY_DELIVERED');

  // Different rejection_reason on same artifact IS allowed
  const diffReason = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-6788B6FC',
    artifact_hash: HASH_A,
    rejection_reason: 'VISUAL_QUALITY_FAILURE',
  });
  assert.equal(diffReason.ok, true);
  assert.equal(diffReason.allow_send, true);

  // Episode status in creator_episodes MUST remain untouched (never bypass QA or authorize YouTube)
  const epRow = db.raw.prepare('SELECT publish_status, youtube_video_id FROM creator_episodes WHERE id = ?').get('EP-6788B6FC');
  assert.equal(epRow.publish_status, 'qa_blocked_needs_fix');
  assert.equal(epRow.youtube_video_id, '');

  const listed = await listPreviewDeliveries(db, { episodeId: 'EP-6788B6FC', limit: 10 });
  assert.equal(listed.ok, true);
  assert.equal(listed.receipts.length, 2);
});

test('STEP 3: Ambiguous Telegram outcome NEVER blindly retries; definitive failure allows retry; founder intervention logged', async () => {
  const db = createSqliteD1();
  await ensureOmegaTables(db);
  const env = { CREATOR_TELEGRAM_CHAT_ID: '6065493331' };

  const c1 = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-AMB',
    artifact_hash: HASH_B,
    rejection_reason: 'RELIGIOUS_POLICY_REJECTION',
  });
  assert.equal(c1.allow_send, true);

  // While IN_PROGRESS, concurrent claim is blocked
  const inflight = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-AMB',
    artifact_hash: HASH_B,
    rejection_reason: 'RELIGIOUS_POLICY_REJECTION',
  });
  assert.equal(inflight.allow_send, false);
  assert.equal(inflight.blocked_ambiguous, true);

  // Settle AMBIGUOUS_OUTCOME -> MUST NOT blindly retry
  await settlePreviewDelivery(db, {
    receipt_id: c1.receipt_id,
    delivery_status: 'AMBIGUOUS_OUTCOME',
    rejection_detail: 'curl_exit_28 timeout after upload started',
  });
  const afterAmb = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-AMB',
    artifact_hash: HASH_B,
    rejection_reason: 'RELIGIOUS_POLICY_REJECTION',
  });
  assert.equal(afterAmb.allow_send, false);
  assert.equal(afterAmb.blocked_ambiguous, true);
  assert.equal(afterAmb.reason, 'AMBIGUOUS_OUTCOME_NO_BLIND_RETRY');

  // Definitive failure -> safe controlled retry allowed
  const cDef = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-DEF',
    artifact_hash: HASH_B,
    rejection_reason: 'VISUAL_QUALITY_FAILURE',
  });
  await settlePreviewDelivery(db, {
    receipt_id: cDef.receipt_id,
    delivery_status: 'FAILED_DEFINITIVE',
    rejection_detail: 'telegram_api_400:bad_request',
  });
  const retryDef = await claimPreviewDelivery(db, env, {
    episode_id: 'EP-DEF',
    artifact_hash: HASH_B,
    rejection_reason: 'VISUAL_QUALITY_FAILURE',
  });
  assert.equal(retryDef.allow_send, true);
  assert.equal(retryDef.retry_after_definitive_failure, true);

  // Founder intervention audit record explicitly marked non-autonomous
  const fi = await recordFounderIntervention(db, {
    channel_id: 'tamanina_space',
    episode_id: 'EP-6788B6FC',
    commit_sha: 'abcdef1234',
    workflow_run_id: 'RUN-99',
  });
  assert.equal(fi.ok, true);
  assert.equal(fi.intervention_type, 'FOUNDER_INTERVENTION');
  assert.equal(fi.autonomous, false);
  const auditRow = db.raw.prepare(
    "SELECT actor, action, outcome, detail_json FROM omega_audit_log WHERE action = 'FOUNDER_INTERVENTION_DIAGNOSTIC_PREVIEW'"
  ).get();
  assert.equal(auditRow.actor, 'founder');
  assert.equal(auditRow.outcome, 'RECORDED_NON_AUTONOMOUS');
  const detail = JSON.parse(auditRow.detail_json);
  assert.equal(detail.autonomous, false);
  assert.equal(detail.publish_youtube, false);
});
