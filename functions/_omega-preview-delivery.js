/**
 * OMEGA 12 — STEP 3: Permanent Preview Reliability (D1 Receipts, Dedup & Private Founder Chat Guard).
 *
 * Invariants:
 *  - Rejected / unapproved previews go ONLY to the authenticated private Founder chat (positive chat_id).
 *  - Deduplication key = (episode_id, artifact_hash, rejection_reason).
 *  - Ambiguous Telegram outcomes (AMBIGUOUS_OUTCOME / IN_PROGRESS) NEVER blindly retry.
 *  - Founder preview inspection NEVER bypasses mandatory QA or authorizes YouTube publication
 *    (qa_bypassed = 0, youtube_publish_authorized = 0, zero mutation of creator_episodes).
 */

import { configuredPrivateFounderChat } from './_omega-telegram-acceptance-report.js';
import { writeOmegaAuditLog } from './_omega-foundation.js';

export const PREVIEW_REJECTION_REASONS = Object.freeze([
  'PROVIDER_QUOTA_EXHAUSTED',
  'VISUAL_QUALITY_FAILURE',
  'RELIGIOUS_POLICY_REJECTION',
  'DIAGNOSTIC_UNAPPROVED_PREVIEW',
]);

export const PREVIEW_DELIVERY_STATUSES = Object.freeze([
  'IN_PROGRESS',
  'DELIVERED',
  'AMBIGUOUS_OUTCOME',
  'FAILED_DEFINITIVE',
]);

const PRIVATE_CHAT_ID_RE = /^[1-9]\d{4,18}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function isValidPrivateFounderChatId(chatId) {
  return PRIVATE_CHAT_ID_RE.test(String(chatId || '').trim());
}

export function normalizeRejectionReason(reason) {
  const upper = String(reason || '').trim().toUpperCase();
  return PREVIEW_REJECTION_REASONS.includes(upper) ? upper : null;
}

export function buildPreviewDedupKey({ episodeId, artifactHash, rejectionReason }) {
  const ep = String(episodeId || '').trim();
  const hash = String(artifactHash || '').trim().toLowerCase();
  const reason = String(rejectionReason || '').trim().toUpperCase();
  return `${ep}::${hash}::${reason}`;
}

export async function ensurePreviewDeliveryTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS omega_preview_delivery_receipts (
      id TEXT PRIMARY KEY,
      dedup_key TEXT NOT NULL UNIQUE,
      episode_id TEXT NOT NULL,
      channel_id TEXT NOT NULL DEFAULT 'tamanina_space',
      artifact_hash TEXT NOT NULL,
      rejection_reason TEXT NOT NULL,
      rejection_detail TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'IN_PROGRESS',
      telegram_chat_id TEXT NOT NULL DEFAULT '',
      telegram_message_id TEXT,
      telegram_thumbnail_message_id TEXT,
      original_size_bytes INTEGER NOT NULL DEFAULT 0,
      delivered_size_bytes INTEGER NOT NULL DEFAULT 0,
      compressed_for_telegram INTEGER NOT NULL DEFAULT 0,
      reused_existing_artifact INTEGER NOT NULL DEFAULT 0,
      intervention_type TEXT NOT NULL DEFAULT 'AUTONOMOUS_STUDIO_REJECTED_PREVIEW',
      workflow_run_id TEXT NOT NULL DEFAULT '',
      qa_bypassed INTEGER NOT NULL DEFAULT 0,
      youtube_publish_authorized INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run();
}

function makePreviewReceiptId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `PRV-${hex}`;
}

export async function claimPreviewDelivery(db, env, payload = {}) {
  await ensurePreviewDeliveryTable(db);

  const episodeId = String(payload.episode_id || payload.episodeId || '').trim();
  const channelId = String(payload.channel_id || payload.channelId || 'tamanina_space').trim();
  const artifactHash = String(payload.artifact_hash || payload.artifactHash || '').trim().toLowerCase();
  const rejectionReason = normalizeRejectionReason(payload.rejection_reason || payload.rejectionReason);
  const rejectionDetail = String(payload.rejection_detail || payload.rejectionDetail || '').slice(0, 500);
  const interventionType = String(payload.intervention_type || payload.interventionType || 'AUTONOMOUS_STUDIO_REJECTED_PREVIEW').trim();
  const workflowRunId = String(payload.workflow_run_id || payload.workflowRunId || '').trim().slice(0, 80);

  if (!episodeId) {
    return { ok: false, allow_send: false, error: 'EPISODE_ID_REQUIRED' };
  }
  if (!SHA256_HEX_RE.test(artifactHash)) {
    return { ok: false, allow_send: false, error: 'ARTIFACT_SHA256_REQUIRED' };
  }
  if (!rejectionReason) {
    return {
      ok: false,
      allow_send: false,
      error: 'INVALID_REJECTION_REASON',
      allowed_reasons: PREVIEW_REJECTION_REASONS,
    };
  }

  const configuredChat = configuredPrivateFounderChat(env);
  const requestedChat = String(payload.telegram_chat_id || payload.telegramChatId || configuredChat || '').trim();
  if (!isValidPrivateFounderChatId(requestedChat)) {
    return { ok: false, allow_send: false, error: 'FOUNDER_PRIVATE_CHAT_REQUIRED' };
  }
  if (configuredChat && requestedChat !== configuredChat) {
    return { ok: false, allow_send: false, error: 'FOUNDER_PRIVATE_CHAT_MISMATCH' };
  }

  const dedupKey = buildPreviewDedupKey({ episodeId, artifactHash, rejectionReason });
  const now = new Date().toISOString();

  const existing = await db.prepare(
    'SELECT * FROM omega_preview_delivery_receipts WHERE dedup_key = ?'
  ).bind(dedupKey).first();

  if (existing) {
    if (existing.delivery_status === 'DELIVERED') {
      return {
        ok: true,
        allow_send: false,
        deduplicated: true,
        reason: 'ALREADY_DELIVERED',
        dedup_key: dedupKey,
        receipt: existing,
      };
    }
    if (existing.delivery_status === 'AMBIGUOUS_OUTCOME' || existing.delivery_status === 'IN_PROGRESS') {
      return {
        ok: true,
        allow_send: false,
        deduplicated: false,
        blocked_ambiguous: true,
        reason: 'AMBIGUOUS_OUTCOME_NO_BLIND_RETRY',
        dedup_key: dedupKey,
        receipt: existing,
      };
    }
    if (existing.delivery_status === 'FAILED_DEFINITIVE') {
      await db.prepare(
        `UPDATE omega_preview_delivery_receipts
         SET delivery_status = 'IN_PROGRESS',
             rejection_detail = ?,
             intervention_type = ?,
             workflow_run_id = ?,
             qa_bypassed = 0,
             youtube_publish_authorized = 0,
             updated_at = ?
         WHERE id = ? AND delivery_status = 'FAILED_DEFINITIVE'`
      ).bind(rejectionDetail, interventionType, workflowRunId, now, existing.id).run();
      return {
        ok: true,
        allow_send: true,
        deduplicated: false,
        retry_after_definitive_failure: true,
        receipt_id: existing.id,
        dedup_key: dedupKey,
        telegram_chat_id: requestedChat,
        qa_bypassed: false,
        youtube_publish_authorized: false,
      };
    }
  }

  const receiptId = makePreviewReceiptId();
  const ins = await db.prepare(
    `INSERT OR IGNORE INTO omega_preview_delivery_receipts (
      id, dedup_key, episode_id, channel_id, artifact_hash,
      rejection_reason, rejection_detail, delivery_status,
      telegram_chat_id, telegram_message_id, telegram_thumbnail_message_id,
      original_size_bytes, delivered_size_bytes, compressed_for_telegram,
      reused_existing_artifact, intervention_type, workflow_run_id,
      qa_bypassed, youtube_publish_authorized, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'IN_PROGRESS', ?, NULL, NULL, ?, 0, 0, ?, ?, ?, 0, 0, ?, ?)`
  ).bind(
    receiptId,
    dedupKey,
    episodeId,
    channelId,
    artifactHash,
    rejectionReason,
    rejectionDetail,
    requestedChat,
    Math.max(0, Number(payload.original_size_bytes || 0)),
    payload.reused_existing_artifact ? 1 : 0,
    interventionType,
    workflowRunId,
    now,
    now,
  ).run();

  if (!Number(ins?.meta?.changes || 0)) {
    const raced = await db.prepare(
      'SELECT * FROM omega_preview_delivery_receipts WHERE dedup_key = ?'
    ).bind(dedupKey).first();
    const isDel = raced?.delivery_status === 'DELIVERED';
    return {
      ok: true,
      allow_send: false,
      deduplicated: isDel,
      blocked_ambiguous: !isDel,
      reason: isDel ? 'ALREADY_DELIVERED' : 'AMBIGUOUS_OUTCOME_NO_BLIND_RETRY',
      dedup_key: dedupKey,
      receipt: raced || null,
    };
  }

  return {
    ok: true,
    allow_send: true,
    deduplicated: false,
    receipt_id: receiptId,
    dedup_key: dedupKey,
    telegram_chat_id: requestedChat,
    qa_bypassed: false,
    youtube_publish_authorized: false,
  };
}

export async function settlePreviewDelivery(db, payload = {}) {
  await ensurePreviewDeliveryTable(db);

  const receiptId = String(payload.receipt_id || payload.receiptId || '').trim();
  const dedupKey = String(payload.dedup_key || payload.dedupKey || '').trim();
  const status = String(payload.delivery_status || payload.deliveryStatus || '').trim().toUpperCase();

  if (!receiptId && !dedupKey) {
    return { ok: false, error: 'RECEIPT_ID_OR_DEDUP_KEY_REQUIRED' };
  }
  if (!['DELIVERED', 'AMBIGUOUS_OUTCOME', 'FAILED_DEFINITIVE'].includes(status)) {
    return { ok: false, error: 'INVALID_SETTLEMENT_STATUS' };
  }

  const row = receiptId
    ? await db.prepare('SELECT * FROM omega_preview_delivery_receipts WHERE id = ?').bind(receiptId).first()
    : await db.prepare('SELECT * FROM omega_preview_delivery_receipts WHERE dedup_key = ?').bind(dedupKey).first();

  if (!row) {
    return { ok: false, error: 'PREVIEW_RECEIPT_NOT_FOUND' };
  }

  const videoMsgId = payload.telegram_message_id != null && String(payload.telegram_message_id).trim() !== ''
    ? String(payload.telegram_message_id).trim()
    : null;
  const thumbMsgId = payload.telegram_thumbnail_message_id != null && String(payload.telegram_thumbnail_message_id).trim() !== ''
    ? String(payload.telegram_thumbnail_message_id).trim()
    : null;

  if (status === 'DELIVERED' && !videoMsgId) {
    return { ok: false, error: 'TELEGRAM_MESSAGE_ID_REQUIRED_FOR_DELIVERED' };
  }

  const now = new Date().toISOString();
  const detail = payload.rejection_detail != null
    ? String(payload.rejection_detail).slice(0, 500)
    : row.rejection_detail;
  const origBytes = payload.original_size_bytes != null
    ? Math.max(0, Number(payload.original_size_bytes))
    : Number(row.original_size_bytes || 0);
  const delBytes = payload.delivered_size_bytes != null
    ? Math.max(0, Number(payload.delivered_size_bytes))
    : Number(row.delivered_size_bytes || 0);
  const compressed = payload.compressed_for_telegram ? 1 : Number(row.compressed_for_telegram || 0);
  const reused = payload.reused_existing_artifact != null
    ? (payload.reused_existing_artifact ? 1 : 0)
    : Number(row.reused_existing_artifact || 0);

  await db.prepare(
    `UPDATE omega_preview_delivery_receipts
     SET delivery_status = ?,
         rejection_detail = ?,
         telegram_message_id = COALESCE(?, telegram_message_id),
         telegram_thumbnail_message_id = COALESCE(?, telegram_thumbnail_message_id),
         original_size_bytes = ?,
         delivered_size_bytes = ?,
         compressed_for_telegram = ?,
         reused_existing_artifact = ?,
         qa_bypassed = 0,
         youtube_publish_authorized = 0,
         updated_at = ?
     WHERE id = ?`
  ).bind(
    status,
    detail,
    videoMsgId,
    thumbMsgId,
    origBytes,
    delBytes,
    compressed,
    reused,
    now,
    row.id,
  ).run();

  const updated = await db.prepare('SELECT * FROM omega_preview_delivery_receipts WHERE id = ?').bind(row.id).first();

  await writeOmegaAuditLog(db, {
    actor: row.intervention_type === 'FOUNDER_INTERVENTION' ? 'founder' : 'studio_pipeline',
    action: 'OMEGA_PREVIEW_DELIVERY_SETTLED',
    channelId: row.channel_id,
    correlationId: row.workflow_run_id || row.id,
    outcome: status,
    detail: {
      receipt_id: row.id,
      episode_id: row.episode_id,
      artifact_hash: row.artifact_hash,
      rejection_reason: row.rejection_reason,
      telegram_message_id: updated?.telegram_message_id || null,
      telegram_thumbnail_message_id: updated?.telegram_thumbnail_message_id || null,
      compressed_for_telegram: Boolean(updated?.compressed_for_telegram),
      reused_existing_artifact: Boolean(updated?.reused_existing_artifact),
      intervention_type: row.intervention_type,
      autonomous: row.intervention_type !== 'FOUNDER_INTERVENTION',
      qa_bypassed: false,
      youtube_publish_authorized: false,
    },
  }).catch(() => {});

  return { ok: true, receipt: updated };
}

export async function listPreviewDeliveries(db, { episodeId = '', limit = 20 } = {}) {
  await ensurePreviewDeliveryTable(db);
  const safeLimit = Math.max(1, Math.min(100, Number(limit || 20)));
  const rows = episodeId
    ? await db.prepare(
      'SELECT * FROM omega_preview_delivery_receipts WHERE episode_id = ? ORDER BY created_at DESC LIMIT ?'
    ).bind(String(episodeId).trim(), safeLimit).all()
    : await db.prepare(
      'SELECT * FROM omega_preview_delivery_receipts ORDER BY created_at DESC LIMIT ?'
    ).bind(safeLimit).all();
  return { ok: true, receipts: rows?.results || [] };
}

export async function recordFounderIntervention(db, payload = {}) {
  const channelId = String(payload.channel_id || 'tamanina_space').trim();
  const episodeId = String(payload.episode_id || '').trim();
  const commitSha = String(payload.commit_sha || '').trim();
  const workflowRunId = String(payload.workflow_run_id || '').trim();
  const summaryAr = String(payload.summary_ar || 'تدخل تشخيصي بطلب المؤسس (معاينة غير ناشرة)').slice(0, 400);
  const correlationId = workflowRunId || `FI-${Date.now()}`;

  await writeOmegaAuditLog(db, {
    actor: 'founder',
    action: 'FOUNDER_INTERVENTION_DIAGNOSTIC_PREVIEW',
    channelId,
    correlationId,
    outcome: 'RECORDED_NON_AUTONOMOUS',
    detail: {
      intervention_type: 'FOUNDER_INTERVENTION',
      autonomous: false,
      spontaneous_autonomous_activity: false,
      publish_youtube: false,
      normal_production_schedule_preserved: true,
      episode_id: episodeId || null,
      commit_sha: commitSha || null,
      workflow_run_id: workflowRunId || null,
      summary_ar: summaryAr,
      recorded_at: new Date().toISOString(),
    },
  });

  return {
    ok: true,
    intervention_type: 'FOUNDER_INTERVENTION',
    autonomous: false,
    correlation_id: correlationId,
    recorded_at: new Date().toISOString(),
  };
}
