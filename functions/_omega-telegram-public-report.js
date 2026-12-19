import {outbound as fetch} from './_studio-transport.js';
import { resolveYouTubeOAuthCredentialsAsync } from './_creator-core.js';
import { sanitizeOutgoingExecutiveReply } from './_omega-telegram-executive.js';

// Use the existing channel-scoped OAuth binding for an exact public-only
// projection. No Analytics, cached D1 statistics, or alternate credentials.
export async function fetchPublicAudienceCountsDetailed(env, channelId, youtubeChannelId, fetchImpl = fetch) {
  const unavailable = reason => ({ counts: null, reason });
  if (typeof youtubeChannelId !== 'string' || !/^UC[A-Za-z0-9_-]{22}$/.test(youtubeChannelId)) {
    return unavailable('CHANNEL_ID_INVALID');
  }
  const credentials = await resolveYouTubeOAuthCredentialsAsync(env, channelId).catch(() => null);
  const { clientId, clientSecret, refreshToken, expectedYtChannelId } = credentials || {};
  if (!clientId || !clientSecret || !refreshToken) return unavailable('BINDING_ABSENT');
  if (expectedYtChannelId && expectedYtChannelId !== youtubeChannelId) return unavailable('CHANNEL_BINDING_MISMATCH');

  const fetchJson = async (target, options, stage) => {
    let resp;
    try {
      resp = await fetchImpl(target, {
        ...options,
        // Never forward a bearer token or OAuth credentials to redirect targets.
        redirect: 'manual',
        signal: AbortSignal.timeout(6500),
      });
    } catch {
      return { error: unavailable(stage + '_TRANSPORT_UNAVAILABLE') };
    }
    if (resp.redirected || (resp.status >= 300 && resp.status <= 399)) {
      return { error: { ...unavailable(stage + '_REDIRECT_REJECTED'), httpStatus: resp.status } };
    }
    if (!resp.ok) return { error: { ...unavailable(stage + '_REJECTED'), httpStatus: resp.status } };
    if (!/^application\/json(?:\s*;|$)/i.test(String(resp.headers.get('content-type') || ''))) {
      return { error: unavailable(stage + '_PAYLOAD_MISMATCH') };
    }
    const data = await resp.json().catch(() => null);
    return data ? { data } : { error: unavailable(stage + '_PAYLOAD_MISMATCH') };
  };

  const token = await fetchJson('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  }, 'OAUTH');
  if (token.error) return token.error;
  const accessToken = token.data.access_token;
  if (typeof accessToken !== 'string' || !/^[A-Za-z0-9_.~+:/=-]{6,4096}$/.test(accessToken)) {
    return unavailable('OAUTH_PAYLOAD_MISMATCH');
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('mine', 'true');
  url.searchParams.set('part', 'id,status,statistics');
  url.searchParams.set('fields', 'items(id,status(privacyStatus),statistics(subscriberCount,hiddenSubscriberCount,videoCount))');
  const response = await fetchJson(url, {
    headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
  }, 'SOURCE');
  if (response.error) return response.error;
  const { data } = response;
  if (!Array.isArray(data?.items) || data.items.length !== 1) return unavailable('SOURCE_PAYLOAD_MISMATCH');
  const item = data.items[0];
  const stats = item?.statistics;
  if (item?.id !== youtubeChannelId || typeof stats?.hiddenSubscriberCount !== 'boolean') {
    return unavailable('SOURCE_PAYLOAD_MISMATCH');
  }
  if (item?.status?.privacyStatus !== 'public') return unavailable('CHANNEL_PUBLIC_STATUS_UNVERIFIED');
  if (stats.hiddenSubscriberCount) return unavailable('SUBSCRIBER_COUNT_HIDDEN');
  const count = (s) => typeof s === 'string' && /^\d{1,16}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null;
  const publicSubscribers = count(stats.subscriberCount);
  const publicVideoCount = count(stats.videoCount);
  if (publicSubscribers === null || publicVideoCount === null) return unavailable('SOURCE_PAYLOAD_MISMATCH');
  return { counts: { publicSubscribers, publicVideoCount }, reason: null };
}

export async function fetchPublicAudienceCounts(env, channelId, youtubeChannelId, fetchImpl = fetch) {
  return (await fetchPublicAudienceCountsDetailed(env, channelId, youtubeChannelId, fetchImpl)).counts;
}

const PUBLIC_METRICS_DIAGNOSTICS = new Map([
  ['BINDING_ABSENT', 'ربط YouTube الموجود للقناة غير متاح في بيئة التشغيل.'],
  ['CHANNEL_ID_INVALID', 'معرّف قناة YouTube في إعدادات المشروع غير صالح.'],
  ['CHANNEL_BINDING_MISMATCH', 'ربط YouTube الحالي لا يطابق القناة المحددة.'],
  ['CHANNEL_PUBLIC_STATUS_UNVERIFIED', 'لم يتم التحقق من أن القناة عامة.'],
  ['OAUTH_REJECTED', 'YouTube رفض تجديد الربط الحالي للقناة.'],
  ['OAUTH_REDIRECT_REJECTED', 'خدمة الربط أعادت توجيه الطلب؛ لم نتبع التوجيه.'],
  ['OAUTH_PAYLOAD_MISMATCH', 'تعذّر التحقق من رد خدمة الربط الحالية.'],
  ['OAUTH_TRANSPORT_UNAVAILABLE', 'تعذّر الاتصال بخدمة الربط الحالية لـ YouTube.'],
  ['SOURCE_REJECTED', 'مصدر YouTube رفض طلب الأرقام العامة.'],
  ['SOURCE_REDIRECT_REJECTED', 'مصدر YouTube أعاد توجيه الطلب؛ لم نتبع التوجيه.'],
  ['SOURCE_PAYLOAD_MISMATCH', 'رد YouTube لم يطابق القناة والأرقام العامة المطلوبة.'],
  ['SUBSCRIBER_COUNT_HIDDEN', 'عدد المشتركين مخفي، لذلك لم نستخدمه.'],
  ['SOURCE_TRANSPORT_UNAVAILABLE', 'تعذّر الاتصال بخدمة YouTube Data API.'],
]);

// Only the founder's private report caller supplies a model-independent diagnostic.
export function formatPublicAudienceReport(result, counts, diagnostic = null) {
  if (!counts) {
    const intro = 'لم يتوفر عدد مشتركين وفيديوهات عامة مؤكد لهذه القناة. لم نرسل بيانات للنموذج.';
    const reason = PUBLIC_METRICS_DIAGNOSTICS.get(diagnostic?.reason);
    if (!reason) return intro;
    const code = diagnostic?.httpStatus;
    const sourceStatus = ['OAUTH_REJECTED', 'OAUTH_REDIRECT_REJECTED', 'SOURCE_REJECTED', 'SOURCE_REDIRECT_REJECTED'].includes(diagnostic.reason)
      && Number.isInteger(code) && code >= 100 && code <= 599 ? ` (HTTP ${code})` : '';
    return `${intro}
السبب: ${reason}${sourceStatus}`;
  }
  const stats = `عدد الفيديوهات العامة: ${counts.publicVideoCount}. المشتركين الظاهرين: ${counts.publicSubscribers}. المصدر: YouTube Data API.`;
  if (!result?.ok || !result?.text?.trim()) {
    const code = result?.reason || result?.status || '';
    const reason = /^[A-Z0-9_:|.-]{3,150}$/.test(code) ? code : 'UNVERIFIED';
    return `${stats}\nالتحليل لم يكتمل (${reason}).`;
  }
  const body = sanitizeOutgoingExecutiveReply(result.text).replace(/https?:\/\/\S+/g, '[رابط مستبعد]');
  // The model is neither authorized to take action nor an evidence source.
  const responseId = String(result.provider_response?.response_id || '').trim();
  if (!/^[A-Za-z0-9_.:-]{6,128}$/.test(responseId) || /^(?:sk[-_]|AIza|ya29\.|gh[pousr]_)/i.test(responseId)) return `${stats}\nالتحليل لم يُعتمد: إيصال النموذج غير متحقق.`;
  const model = String(result.model || '').replace(/[^a-zA-Z0-9._:/-]/g, '').slice(0, 100);
  const provider = String(result.provider || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48);
  const usage = result.provider_response?.usage;
  const cost = usage?.cost_usd === 0 ? '\nالتكلفة المثبتة: $0.00' : '';
  const tokens = Number.isSafeInteger(usage?.total_tokens) && usage.total_tokens > 0 ? `\nالتوكنز: ${usage.total_tokens}` : '';
  const skippedCode = result.gemini_skipped_reason;
  const skipped = /^[A-Z0-9_:-]{3,100}$/.test(skippedCode || '') ? `\nGemini لم يُستدعَ: ${skippedCode}` : '';
  return `${stats}\n\nتحليل مقترح، لم ينفذ أي إجراء:\n${body.slice(0, 950)}\n\nالنموذج: ${provider}/${model}\nالإيصال: ${responseId}${cost}${tokens}${skipped}`;
}
