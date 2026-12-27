/**
 * P2Media Clean Architecture — Telegram Studio Confirmation Pure Policies & Card Builders (Domain)
 * =================================================================================================
 */

export const TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE = 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED';
export const STUDIO_ACTION_TYPES = Object.freeze([
  'dispatch_studio_render',
  'archive_episode',
  'prioritize_episode',
]);

export const ACTION_SCOPE = 'telegram_studio_action';
export const CB_SCOPE = 'telegram_studio_callback';
export const ACTION_TTL_MS = 24 * 60 * 60 * 1000;
export const REPO_SLUG = 'engmahmoud2057-netizen/p2media-studio';

export function safeJsonParse(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

export function normalizeEpisodeId(id) {
  const s = String(id || '').trim();
  return /^EP-[A-Za-z0-9_-]{4,64}$/.test(s) ? s : '';
}

export function normalizeActionType(actionType) {
  const s = String(actionType || '').trim().toLowerCase();
  return STUDIO_ACTION_TYPES.includes(s) ? s : '';
}

export function blockUnconfirmedConversationalStudioWrite(actionType = 'studio_write') {
  return {
    ok: false,
    code: TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE,
    error: TELEGRAM_CONVERSATIONAL_WRITE_BLOCK_CODE,
    action_type: String(actionType || 'studio_write'),
    summary_ar: '⛔ ممنوع تنفيذ تعديل طابور الاستوديو أو تشغيل الرندر/النشر من المحادثة النصية مباشرة — يلزم إرسال بطاقة تأكيد بأزرار وضغط المؤسس على زر التأكيد.',
  };
}

/**
 * Live D1 pre-flight inspection for any Founder Studio action.
 * Enforces: kill switch off, channel active (for dispatch), `youtube_video_id = ''`,
 * `tiktok_publish_id = ''`, zero active upload/render locks, and eligible publish_status.
 */

export function parseFounderStudioCallbackData(callbackData) {
  const raw = String(callbackData || '').trim();
  const m = raw.match(/^stact:(ok|no):(STA-[A-Z0-9]{6,16})$/);
  if (!m) return null;
  return {
    decision: m[1],
    action_id: m[2],
    raw,
  };
}

export function escHtml(text = '') {
  return String(text ?? '')
    .replace(/[*`]+/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function humanizeChannelNameAr(channelId = '') {
  const ch = String(channelId || '').trim();
  if (ch === 'tamanina_space') return 'قناة طمأنينة';
  if (ch === 'zozo_crew') return 'قناة زوزو (متوقفة)';
  if (ch === 'p2tech_yt') return 'قناة P2Tech (متوقفة)';
  return ch || 'قناة طمأنينة';
}

export function humanizeStudioActionAr(actionType = '', publishYoutube = true) {
  if (actionType === 'archive_episode') return 'أرشفة الحلقة وإخراجها من الطابور';
  if (actionType === 'prioritize_episode') return 'تقديم الحلقة للمركز الأول في الطابور';
  return publishYoutube ? 'تجهيز الفيديو ونشره على يوتيوب' : 'تجهيز فيديو تجريبي بدون نشر';
}

export function buildFounderStudioConfirmationCard(record = {}) {
  const actionId = String(record.action_id || '');
  const actionType = String(record.action_type || 'dispatch_studio_render');
  const chId = String(record.channel_id || 'tamanina_space');
  const epId = String(record.episode_id || '');
  const titleAr = String(record.episode_title_ar || 'بدون عنوان');
  const publishYoutube = record.publish_youtube !== false;
  const reasonAr = String(record.reason_ar || '').trim();
  const channelNameAr = humanizeChannelNameAr(chId);

  let headline = publishYoutube
    ? '🎬 <b>طلب تأكيد إنتاج ونشر حلقة جديدة</b>'
    : '🎬 <b>طلب تأكيد إنتاج حلقة تجريبية (بدون نشر)</b>';
  let confirmLabel = publishYoutube ? '🎬 تأكيد الرندر والنشر' : '🎬 تأكيد الرندر (بدون نشر)';
  let benefitLine = publishYoutube
    ? '• <b>الإجراء والتأثير:</b> إنتاج الفيديو ومراجعة جودته ثم نشره على يوتيوب في الموعد.'
    : '• <b>الإجراء والتأثير:</b> إنتاج الفيديو ومراجعة جودته البصرية بدون نشر على يوتيوب.';

  if (actionType === 'archive_episode') {
    headline = '🗂️ <b>طلب تأكيد إزالة حلقة من الطابور</b>';
    confirmLabel = '✅ تأكيد الأرشفة';
    benefitLine = '• <b>الإجراء والتأثير:</b> حفظ الحلقة في الأرشيف لإفساح المجال للحلقات الأهم في الطابور.';
  } else if (actionType === 'prioritize_episode') {
    headline = '⬆️ <b>طلب تأكيد تقديم حلقة لتكون الأولى</b>';
    confirmLabel = '✅ تقديم الحلقة #1';
    benefitLine = '• <b>الإجراء والتأثير:</b> نقل الحلقة للصدارة لتكون أول ما يتم إنتاجه ونشره في الدورة القادمة.';
  }

  const text = [
    headline,
    `• <b>الحلقة / القناة:</b> «${escHtml(titleAr)}» — ${escHtml(channelNameAr)}`,
    benefitLine,
    `• <b>الأمان والتكلفة:</b> غير منشورة مسبقاً • لا يوجد رفع نشط حالياً • التكلفة $0.00`,
    reasonAr ? `• <b>السبب:</b> ${escHtml(reasonAr.slice(0, 180))}` : null,
    `مرجع: ${escHtml(epId)} • ${escHtml(actionId)}`,
  ].filter(Boolean).join('\n');

  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: confirmLabel, callback_data: `stact:ok:${actionId}` },
        { text: '❌ إلغاء', callback_data: `stact:no:${actionId}` },
      ]],
    },
  };
}

/**
 * Inspects D1, persists a pending Founder confirmation record in `omega_idempotency_keys`,
 * and optionally sends the inline confirmation card to Founder's private Telegram chat.
 * NEVER mutates `creator_episodes` or dispatches GitHub Actions!
 */
