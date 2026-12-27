/**
 * P2Media Clean Architecture — Telegram Studio Confirmation & Callback Dispatch Use Cases
 * ========================================================================================
 */

import { cairoNow, uid } from "../../_creator-core.js";
import { createCorrelationId, getOmegaControlState, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { configuredPrivateFounderChat } from "../../_omega-telegram-acceptance-report.js";
import {
  STUDIO_ACTION_TYPES,
  ACTION_SCOPE,
  CB_SCOPE,
  ACTION_TTL_MS,
  REPO_SLUG,
  safeJsonParse,
  normalizeEpisodeId,
  normalizeActionType,
  parseFounderStudioCallbackData,
  escHtml,
  humanizeChannelNameAr,
  humanizeStudioActionAr,
  buildFounderStudioConfirmationCard,
} from "../../_domain/telegram/studio-control-policies.js";

export async function inspectEpisodeForStudioAction(db, {
  channelId = 'tamanina_space',
  episodeId = '',
  actionType = 'dispatch_studio_render',
} = {}) {
  const chId = String(channelId || 'tamanina_space').trim();
  const act = normalizeActionType(actionType);
  if (!act) {
    return { ok: false, code: 'INVALID_STUDIO_ACTION_TYPE', reason_ar: `نوع الإجراء غير معتمد (${actionType}).` };
  }
  if (!db) {
    return { ok: false, code: 'DB_UNAVAILABLE', reason_ar: 'قاعدة البيانات غير متاحة للفحص.' };
  }

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, code: 'OMEGA_KILL_SWITCH_ACTIVE', reason_ar: 'مفتاح الإيقاف الطارئ مفعّل — ممنوع أي عملية استوديو.' };
  }

  const chRow = await db.prepare('SELECT id, name, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(chId).first().catch(() => null);
  if (!chRow) {
    return { ok: false, code: 'CHANNEL_NOT_FOUND', reason_ar: `القناة ${chId} غير موجودة.` };
  }
  const channelActive = Number(chRow.auto_pilot_enabled ?? 0) === 1;
  if (act === 'dispatch_studio_render' && !channelActive) {
    return {
      ok: false,
      code: 'PAUSED_CHANNEL_STUDIO_DISPATCH_BLOCKED',
      reason_ar: `القناة ${chId} متوقفة حالياً (PAUSED) — ممنوع إطلاق الاستوديو عليها.`,
    };
  }

  const explicitEpId = normalizeEpisodeId(episodeId);
  let epRow = null;
  if (explicitEpId) {
    epRow = await db.prepare(
      `SELECT id, channel_id, title_ar, publish_status, COALESCE(youtube_video_id, '') AS youtube_video_id,
              COALESCE(tiktok_publish_id, '') AS tiktok_publish_id, created_at
       FROM creator_episodes
       WHERE id = ? AND channel_id = ?`
    ).bind(explicitEpId, chId).first().catch(() => null);
  } else if (act === 'dispatch_studio_render') {
    epRow = await db.prepare(
      `SELECT id, channel_id, title_ar, publish_status, COALESCE(youtube_video_id, '') AS youtube_video_id,
              COALESCE(tiktok_publish_id, '') AS tiktok_publish_id, created_at
       FROM creator_episodes
       WHERE channel_id = ?
         AND publish_status IN ('remediated_ready_to_rerender', 'ypp_approved_ready_to_render')
         AND NULLIF(TRIM(COALESCE(youtube_video_id, '')), '') IS NULL
         AND NULLIF(TRIM(COALESCE(tiktok_publish_id, '')), '') IS NULL
       ORDER BY CASE publish_status WHEN 'remediated_ready_to_rerender' THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`
    ).bind(chId).first().catch(() => null);
  }

  if (!epRow) {
    return {
      ok: false,
      code: 'EPISODE_NOT_FOUND',
      reason_ar: explicitEpId
        ? `الحلقة ${explicitEpId} غير موجودة في قناة ${chId}.`
        : `لا توجد حلقة جاهزة للرندر في طابور قناة ${chId}.`,
    };
  }

  const ytId = String(epRow.youtube_video_id || '').trim();
  if (ytId) {
    return {
      ok: false,
      code: 'EPISODE_ALREADY_PUBLISHED_YOUTUBE',
      youtube_video_id: ytId,
      reason_ar: `الحلقة ${epRow.id} منشورة بالفعل على يوتيوب (${ytId}) — ممنوع أي تعديل أو إعادة رفع لمنع التكرار.`,
    };
  }

  const ttId = String(epRow.tiktok_publish_id || '').trim();
  if (ttId) {
    return {
      ok: false,
      code: 'EPISODE_ALREADY_PUBLISHED_EXTERNAL',
      reason_ar: `الحلقة ${epRow.id} لها معرّف نشر خارجي (${ttId}) — ممنوع التكرار.`,
    };
  }

  const prodState = await db.prepare(
    `SELECT state, COALESCE(published_external_id, '') AS published_external_id
     FROM creator_production_state
     WHERE episode_id = ? AND channel_id = ?`
  ).bind(epRow.id, chId).first().catch(() => null);
  if (prodState && String(prodState.published_external_id || '').trim()) {
    return {
      ok: false,
      code: 'EPISODE_ALREADY_PUBLISHED_EXTERNAL',
      reason_ar: `سجل الإنتاج يثبت وجود نشر خارجي للحلقة ${epRow.id} (${prodState.published_external_id}).`,
    };
  }
  if (prodState && String(prodState.state || '').toUpperCase() === 'CANCELLED' && act === 'dispatch_studio_render') {
    return {
      ok: false,
      code: 'EPISODE_CANCELLED_IN_PRODUCTION_STATE',
      reason_ar: `الحلقة ${epRow.id} ملغاة في سجل الإنتاج.`,
    };
  }

  // Verify ZERO active studio upload/render locks for this episode (and channel-wide on dispatch)
  const epClaimKey = `studio-active:${chId}:${epRow.id}`;
  const lockRows = (await db.prepare(
    `SELECT idempotency_key, status, updated_at
     FROM omega_idempotency_keys
     WHERE scope = 'studio_atomic_claim'
       AND status = 'IN_PROGRESS'
       AND (idempotency_key = ? OR (? = 'dispatch_studio_render' AND channel_id = ?))`
  ).bind(epClaimKey, act, chId).all().catch(() => ({ results: [] }))).results || [];

  if (lockRows.length > 0) {
    return {
      ok: false,
      code: 'STUDIO_ACTIVE_UPLOAD_LOCK_DETECTED',
      active_locks: lockRows.length,
      lock_keys: lockRows.map((r) => r.idempotency_key),
      reason_ar: `يوجد قفل استوديو/رفع نشط حالياً (${lockRows[0].idempotency_key}) — ممنوع التشغيل المتزامن أو التعديل حتى ينتهي القفل.`,
    };
  }

  const eligibleDispatchStatuses = new Set(['ypp_approved_ready_to_render', 'remediated_ready_to_rerender']);
  if ((act === 'dispatch_studio_render' || act === 'prioritize_episode') && !eligibleDispatchStatuses.has(String(epRow.publish_status || ''))) {
    return {
      ok: false,
      code: 'EPISODE_NOT_ELIGIBLE_FOR_STUDIO_RENDER',
      publish_status: epRow.publish_status,
      reason_ar: `حالة الحلقة ${epRow.id} الحالية هي (${epRow.publish_status}) وليست جاهزة للرندر في الطابور.`,
    };
  }

  return {
    ok: true,
    channel_id: chId,
    channel_name_ar: chRow.name || chId,
    channel_active: channelActive,
    action_type: act,
    youtube_video_id: '',
    active_locks: 0,
    episode: {
      id: epRow.id,
      channel_id: epRow.channel_id,
      title_ar: String(epRow.title_ar || '').trim(),
      publish_status: String(epRow.publish_status || ''),
      created_at: String(epRow.created_at || ''),
      youtube_video_id: '',
    },
  };
}


export async function prepareFounderStudioConfirmation(db, env, {
  channelId = 'tamanina_space',
  episodeId = '',
  actionType = 'dispatch_studio_render',
  publishYoutube = true,
  requestedByEmployeeId = 'AGT-10',
  reasonAr = '',
  sendTelegram = true,
  fetchImpl = fetch,
} = {}) {
  const precheck = await inspectEpisodeForStudioAction(db, { channelId, episodeId, actionType });
  if (!precheck.ok) {
    return {
      ok: false,
      code: precheck.code,
      reason_ar: precheck.reason_ar,
      precheck,
    };
  }

  const nowMs = Date.now();
  const nowIso = cairoNow().iso;
  const expiresAtIso = new Date(nowMs + ACTION_TTL_MS).toISOString();
  const actionId = uid('STA').toUpperCase();
  const corr = createCorrelationId('STACT');

  const record = {
    action_id: actionId,
    action_type: precheck.action_type,
    channel_id: precheck.channel_id,
    episode_id: precheck.episode.id,
    episode_title_ar: precheck.episode.title_ar,
    publish_status_at_request: precheck.episode.publish_status,
    publish_youtube: Boolean(publishYoutube),
    requested_by_employee_id: String(requestedByEmployeeId || 'AGT-10'),
    reason_ar: String(reasonAr || '').trim().slice(0, 220),
    precheck: {
      youtube_video_id: '',
      active_locks: 0,
      channel_active: precheck.channel_active,
    },
    created_at_cairo: nowIso,
    expires_at: expiresAtIso,
  };

  const idemKey = `telegram-studio-action:${actionId}`;
  await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'PENDING_FOUNDER_CONFIRMATION', ?, ?, ?)`
  ).bind(idemKey, ACTION_SCOPE, precheck.channel_id, corr, JSON.stringify(record), nowIso, nowIso).run();

  await writeOmegaAuditLog(db, {
    actor: record.requested_by_employee_id,
    action: 'TELEGRAM_STUDIO_ACTION_PROPOSED',
    channelId: precheck.channel_id,
    correlationId: corr,
    outcome: 'PENDING_FOUNDER_CONFIRMATION',
    detail: {
      action_id: actionId,
      action_type: record.action_type,
      episode_id: record.episode_id,
      publish_youtube: record.publish_youtube,
      youtube_video_id: '',
      active_locks: 0,
    },
  }).catch(() => {});

  const card = buildFounderStudioConfirmationCard(record);
  let telegramSend = { sent: false, telegram_message_id: null, reason: 'SEND_DISABLED' };

  if (sendTelegram) {
    const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
    const founderChat = configuredPrivateFounderChat(env);
    if (!token || !founderChat) {
      telegramSend = { sent: false, telegram_message_id: null, reason: 'TELEGRAM_CREDENTIALS_UNCONFIGURED' };
    } else {
      let resp = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ chat_id: founderChat, ...card }),
      }).catch(() => null);
      let data = resp ? await resp.json().catch(() => null) : null;
      if (!data?.ok) {
        const plainCard = { ...card };
        delete plainCard.parse_mode;
        resp = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ chat_id: founderChat, ...plainCard }),
        }).catch(() => null);
        data = resp ? await resp.json().catch(() => null) : null;
      }
      telegramSend = {
        sent: Boolean(data?.ok),
        telegram_message_id: data?.result?.message_id ?? null,
        http_status: resp?.status ?? null,
        error: data?.ok ? null : String(data?.description || `HTTP_${resp?.status || 0}`),
      };
      if (telegramSend.sent && telegramSend.telegram_message_id) {
        await db.prepare(
          `UPDATE omega_idempotency_keys SET response_json = ?, updated_at = ? WHERE idempotency_key = ?`
        ).bind(
          JSON.stringify({ ...record, telegram_message_id: telegramSend.telegram_message_id }),
          cairoNow().iso,
          idemKey,
        ).run().catch(() => {});
      }
    }
  }

  return {
    ok: true,
    status: 'PENDING_FOUNDER_CONFIRMATION',
    action_id: actionId,
    action_type: record.action_type,
    channel_id: record.channel_id,
    episode_id: record.episode_id,
    episode_title_ar: record.episode_title_ar,
    publish_youtube: record.publish_youtube,
    card,
    telegram_sent: telegramSend.sent,
    telegram_message_id: telegramSend.telegram_message_id,
    telegram_delivery: telegramSend,
    summary_ar: telegramSend.sent
      ? `تم فحص D1 (${record.episode_id}: غير منشورة، أقفال=0) وإرسال بطاقة التأكيد إلى تليجرام (${actionId}) — بانتظار ضغط المؤسس على زر التأكيد.`
      : `تم تجهيز طلب التأكيد (${actionId}) للحلقة ${record.episode_id} بعد فحص D1 (غير منشورة، أقفال=0) — بانتظار ضغط المؤسس على زر التأكيد.`,
  };
}

/**
 * Processes Founder-only Telegram inline button taps (`stact:ok:<id>` | `stact:no:<id>`).
 * Re-verifies D1 before executing, guarantees idempotency, and returns Arabic toast + receipt.
 */
export async function processFounderStudioCallbackAction(db, env, {
  callbackData = '',
  chatId = '',
  callbackQueryId = '',
  fetchImpl = fetch,
} = {}) {
  const parsed = parseFounderStudioCallbackData(callbackData);
  if (!parsed) {
    return {
      ok: false,
      code: 'INVALID_STUDIO_CALLBACK_DATA',
      verdict: 'REJECTED',
      toast_ar: '⛔ بيانات الزر غير صالحة.',
      receipt_ar: null,
    };
  }

  const founderChat = configuredPrivateFounderChat(env);
  if (!founderChat || String(chatId || '').trim() !== founderChat) {
    return {
      ok: false,
      code: 'FOUNDER_CHAT_UNAUTHORIZED',
      verdict: 'REJECTED',
      toast_ar: '⛔ غير مصرح — هذا الإجراء حصري لمحادثة المؤسس المعتمدة فقط.',
      receipt_ar: null,
    };
  }

  const nowIso = cairoNow().iso;
  const actionKey = `telegram-studio-action:${parsed.action_id}`;

  // Callback-level deduplication (prevents Telegram webhook retry / double-tap replay)
  if (callbackQueryId) {
    const cbKey = `stact-cb:${String(callbackQueryId).trim()}`;
    const existingCb = await db.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?')
      .bind(cbKey).first().catch(() => null);
    if (existingCb) {
      const prev = safeJsonParse(existingCb.response_json, {});
      return {
        ok: true,
        deduplicated: true,
        action_id: parsed.action_id,
        verdict: prev?.verdict || existingCb.status,
        toast_ar: 'ℹ️ تم تنفيذ هذا القرار مسبقاً — لم يُكرَّر أي إجراء.',
        receipt_ar: null,
      };
    }
  }

  const row = await db.prepare(
    `SELECT idempotency_key, status, response_json, correlation_id
     FROM omega_idempotency_keys
     WHERE idempotency_key = ? AND scope = ?`
  ).bind(actionKey, ACTION_SCOPE).first().catch(() => null);

  if (!row) {
    return {
      ok: false,
      code: 'STUDIO_ACTION_NOT_FOUND',
      verdict: 'REJECTED',
      action_id: parsed.action_id,
      toast_ar: `⛔ لم يتم العثور على طلب التأكيد ${parsed.action_id}.`,
      receipt_ar: null,
    };
  }

  const record = safeJsonParse(row.response_json, {});
  const currentStatus = String(row.status || '');
  if (currentStatus !== 'PENDING_FOUNDER_CONFIRMATION') {
    return {
      ok: true,
      deduplicated: true,
      action_id: parsed.action_id,
      episode_id: record?.episode_id || null,
      verdict: currentStatus,
      toast_ar: `ℹ️ تم حسم الطلب ${parsed.action_id} مسبقاً (${currentStatus}) — لا يوجد تكرار.`,
      receipt_ar: null,
    };
  }

  if (record?.expires_at && Date.parse(record.expires_at) < Date.now()) {
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'EXPIRED', updated_at = ?
       WHERE idempotency_key = ? AND status = 'PENDING_FOUNDER_CONFIRMATION'`
    ).bind(nowIso, actionKey).run().catch(() => {});
    return {
      ok: false,
      code: 'STUDIO_ACTION_EXPIRED',
      verdict: 'EXPIRED',
      action_id: parsed.action_id,
      toast_ar: '⏰ انتهت صلاحية بطاقة التأكيد (24 ساعة) — اطلب من طارق بطاقة جديدة.',
      receipt_ar: `⏰ <b>انتهت صلاحية بطاقة التأكيد</b>\n• لم يُنفّذ أي إجراء على الحلقة حمايةً للقناة.\nمرجع: ${escHtml(record.episode_id || '')} • ${escHtml(parsed.action_id)}`,
    };
  }

  const recordCallbackReceipt = async (verdict) => {
    if (!callbackQueryId) return;
    await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
         (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      `stact-cb:${String(callbackQueryId).trim()}`,
      CB_SCOPE,
      record.channel_id || 'tamanina_space',
      row.correlation_id || createCorrelationId('STACB'),
      verdict,
      JSON.stringify({ action_id: parsed.action_id, verdict, at: nowIso }),
      nowIso,
      nowIso,
    ).run().catch(() => {});
  };

  // Cancel path
  if (parsed.decision === 'no') {
    const upd = await db.prepare(
      `UPDATE omega_idempotency_keys
       SET status = 'CANCELLED_BY_FOUNDER',
           response_json = ?,
           updated_at = ?
       WHERE idempotency_key = ? AND status = 'PENDING_FOUNDER_CONFIRMATION'`
    ).bind(JSON.stringify({ ...record, cancelled_at_cairo: nowIso }), nowIso, actionKey).run();
    if (Number(upd?.meta?.changes || 0) !== 1) {
      return {
        ok: true,
        deduplicated: true,
        action_id: parsed.action_id,
        verdict: 'ALREADY_PROCESSED',
        toast_ar: 'ℹ️ تم حسم الطلب مسبقاً.',
        receipt_ar: null,
      };
    }
    await recordCallbackReceipt('CANCELLED_BY_FOUNDER');
    await writeOmegaAuditLog(db, {
      actor: 'founder_telegram',
      action: 'TELEGRAM_STUDIO_ACTION_CANCELLED',
      channelId: record.channel_id || 'tamanina_space',
      correlationId: row.correlation_id || parsed.action_id,
      outcome: 'CANCELLED_BY_FOUNDER',
      detail: { action_id: parsed.action_id, episode_id: record.episode_id, action_type: record.action_type },
    }).catch(() => {});
    return {
      ok: true,
      deduplicated: false,
      action_id: parsed.action_id,
      action_type: record.action_type,
      episode_id: record.episode_id,
      verdict: 'CANCELLED_BY_FOUNDER',
      toast_ar: '❌ تم إلغاء الطلب — لم يحدث أي تعديل أو نشر.',
      receipt_ar: `❌ <b>تم إلغاء طلب الاستوديو بناءً على قرارك</b>\n• لم يتم أي تعديل أو تشغيل على القناة.\nمرجع: ${escHtml(record.episode_id || '')} • ${escHtml(parsed.action_id)}`,
    };
  }

  // Confirm path: re-verify live D1 BEFORE claiming & executing!
  const liveCheck = await inspectEpisodeForStudioAction(db, {
    channelId: record.channel_id,
    episodeId: record.episode_id,
    actionType: record.action_type,
  });
  if (!liveCheck.ok) {
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'BLOCKED_PRECHECK', response_json = ?, updated_at = ?
       WHERE idempotency_key = ? AND status = 'PENDING_FOUNDER_CONFIRMATION'`
    ).bind(JSON.stringify({ ...record, blocked_code: liveCheck.code, blocked_at_cairo: nowIso }), nowIso, actionKey).run().catch(() => {});
    await recordCallbackReceipt(`BLOCKED:${liveCheck.code}`);
    return {
      ok: false,
      code: liveCheck.code,
      verdict: 'BLOCKED',
      action_id: parsed.action_id,
      episode_id: record.episode_id,
      toast_ar: '⛔ تم إيقاف التنفيذ تلقائياً لحماية القناة.',
      receipt_ar: `⛔ <b>تم إيقاف التنفيذ تلقائياً لحماية القناة</b>\n• <b>السبب:</b> ${escHtml(liveCheck.reason_ar)}\nمرجع: ${escHtml(record.episode_id || '')} • ${escHtml(parsed.action_id)}`,
    };
  }

  // Atomic transition PENDING_FOUNDER_CONFIRMATION -> EXECUTING (guarantees single execution!)
  const claim = await db.prepare(
    `UPDATE omega_idempotency_keys
     SET status = 'EXECUTING', updated_at = ?
     WHERE idempotency_key = ? AND status = 'PENDING_FOUNDER_CONFIRMATION'`
  ).bind(nowIso, actionKey).run();
  if (Number(claim?.meta?.changes || 0) !== 1) {
    return {
      ok: true,
      deduplicated: true,
      action_id: parsed.action_id,
      episode_id: record.episode_id,
      verdict: 'ALREADY_EXECUTING',
      toast_ar: 'ℹ️ هذا الطلب قيد التنفيذ أو نُفّذ بالفعل — تم منع التكرار.',
      receipt_ar: null,
    };
  }

  let execResult = { ok: false, code: 'EXECUTION_UNHANDLED', detail_ar: '' };

  if (record.action_type === 'archive_episode') {
    const upd = await db.prepare(
      `UPDATE creator_episodes
       SET publish_status = 'archived_by_founder_telegram'
       WHERE id = ? AND channel_id = ?
         AND NULLIF(TRIM(COALESCE(youtube_video_id, '')), '') IS NULL
         AND NULLIF(TRIM(COALESCE(tiktok_publish_id, '')), '') IS NULL`
    ).bind(record.episode_id, record.channel_id).run();
    const changed = Number(upd?.meta?.changes || 0) === 1;
    execResult = changed
      ? {
          ok: true,
          code: 'EPISODE_ARCHIVED_VERIFIED',
          new_publish_status: 'archived_by_founder_telegram',
          detail_ar: 'تمت أرشفة الحلقة وإخراجها من طابور الإنتاج بأمان بعد التأكد أنها غير منشورة.',
        }
      : {
          ok: false,
          code: 'ARCHIVE_UPDATE_GUARD_REJECTED',
          detail_ar: 'لم تتم أرشفة الحلقة لأن حالتها تغيّرت أثناء التنفيذ.',
        };
  } else if (record.action_type === 'prioritize_episode') {
    const earliest = await db.prepare(
      `SELECT MIN(created_at) AS min_created_at
       FROM creator_episodes
       WHERE channel_id = ? AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender')`
    ).bind(record.channel_id).first().catch(() => null);
    const baseMs = earliest?.min_created_at && Number.isFinite(Date.parse(earliest.min_created_at))
      ? Date.parse(earliest.min_created_at) - 60000
      : Date.now() - 60000;
    const prioritizedTs = new Date(baseMs).toISOString().slice(0, 19);
    const upd = await db.prepare(
      `UPDATE creator_episodes
       SET created_at = ?
       WHERE id = ? AND channel_id = ?
         AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender')
         AND NULLIF(TRIM(COALESCE(youtube_video_id, '')), '') IS NULL`
    ).bind(prioritizedTs, record.episode_id, record.channel_id).run();
    const changed = Number(upd?.meta?.changes || 0) === 1;
    execResult = changed
      ? {
          ok: true,
          code: 'EPISODE_PRIORITIZED_VERIFIED',
          prioritized_created_at: prioritizedTs,
          detail_ar: `تم تقديم الحلقة لتصبح الأولى في طابور ${humanizeChannelNameAr(record.channel_id)}.`,
        }
      : {
          ok: false,
          code: 'PRIORITIZE_UPDATE_GUARD_REJECTED',
          detail_ar: 'تعذّر تقديم الحلقة في الطابور حالياً.',
        };
  } else if (record.action_type === 'dispatch_studio_render') {
    const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
    const targetRef = String(env?.GITHUB_WORKFLOW_REF || 'main').trim();
    if (!ghToken) {
      execResult = {
        ok: false,
        code: 'GITHUB_DISPATCH_TOKEN_MISSING',
        detail_ar: 'صلاحية تشغيل الاستوديو السحابي غير مفعّلة حالياً في الإعدادات.',
      };
    } else {
      const dispatchInputs = {
        channel_id: record.channel_id,
        format: 'short',
        dialect: 'egyptian',
        episode_id: record.episode_id,
        tts_engine: 'gemini',
        publish_youtube: record.publish_youtube ? 'true' : 'false',
      };
      const disp = await fetchImpl(
        `https://api.github.com/repos/${REPO_SLUG}/actions/workflows/creator_os_studio.yml/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'P2Media-Telegram-Studio-Control/1.0',
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify({ ref: targetRef, inputs: dispatchInputs }),
        }
      ).catch((e) => ({ ok: false, status: 0, _err: String(e?.message || e) }));

      if (disp?.ok) {
        execResult = {
          ok: true,
          code: 'STUDIO_WORKFLOW_DISPATCHED',
          http_status: disp.status,
          workflow: 'creator_os_studio.yml',
          ref: targetRef,
          inputs: dispatchInputs,
          detail_ar: record.publish_youtube
            ? 'بدأ الاستوديو السحابي الآن إنتاج الفيديو ومراجعته ثم نشره على يوتيوب.'
            : 'بدأ الاستوديو السحابي الآن إنتاج نسخة تجريبية للمراجعة بدون نشر على يوتيوب.',
        };
      } else {
        const errBody = disp && typeof disp.text === 'function' ? await disp.text().catch(() => '') : (disp?._err || '');
        execResult = {
          ok: false,
          code: `STUDIO_DISPATCH_HTTP_${disp?.status || 0}`,
          http_status: disp?.status || 0,
          error: String(errBody || '').slice(0, 140),
          detail_ar: 'تعذّر تشغيل الاستوديو السحابي في هذه اللحظة ولم يحدث أي نشر.',
        };
      }
    }
  }

  const finalStatus = execResult.ok ? 'EXECUTED' : 'FAILED';
  await db.prepare(
    `UPDATE omega_idempotency_keys
     SET status = ?, response_json = ?, updated_at = ?
     WHERE idempotency_key = ?`
  ).bind(
    finalStatus,
    JSON.stringify({ ...record, executed_at_cairo: nowIso, execution: execResult }),
    nowIso,
    actionKey,
  ).run().catch(() => {});

  await recordCallbackReceipt(finalStatus);
  await writeOmegaAuditLog(db, {
    actor: 'founder_telegram',
    action: execResult.ok ? 'TELEGRAM_STUDIO_ACTION_EXECUTED' : 'TELEGRAM_STUDIO_ACTION_FAILED',
    channelId: record.channel_id || 'tamanina_space',
    correlationId: row.correlation_id || parsed.action_id,
    outcome: finalStatus,
    detail: {
      action_id: parsed.action_id,
      action_type: record.action_type,
      episode_id: record.episode_id,
      code: execResult.code,
      http_status: execResult.http_status ?? null,
    },
  }).catch(() => {});

  return {
    ok: execResult.ok,
    deduplicated: false,
    code: execResult.code,
    verdict: finalStatus,
    action_id: parsed.action_id,
    action_type: record.action_type,
    channel_id: record.channel_id,
    episode_id: record.episode_id,
    execution: execResult,
    toast_ar: execResult.ok
      ? `✅ تم التنفيذ المعتمد (${record.episode_id})`
      : '⛔ تعذّر تنفيذ الطلب حالياً — لم يحدث أي نشر غير آمن.',
    receipt_ar: execResult.ok
      ? [
          `✅ <b>تأكيد تنفيذ طلب الاستوديو</b>`,
          `• <b>الحلقة:</b> «${escHtml(record.episode_title_ar || '')}»`,
          `• <b>الإجراء:</b> ${escHtml(humanizeStudioActionAr(record.action_type, record.publish_youtube))}`,
          `• <b>النتيجة والتكلفة:</b> ${escHtml(execResult.detail_ar)} • التكلفة $0.00`,
          `مرجع: ${escHtml(record.episode_id || '')} • ${escHtml(parsed.action_id)}`,
        ].join('\n')
      : [
          `⛔ <b>تعذّر تنفيذ طلب الاستوديو</b>`,
          `• <b>الحلقة:</b> «${escHtml(record.episode_title_ar || '')}»`,
          `• <b>السبب:</b> ${escHtml(execResult.detail_ar)}`,
          `مرجع: ${escHtml(record.episode_id || '')} • ${escHtml(parsed.action_id)}`,
        ].join('\n'),
  };
}

