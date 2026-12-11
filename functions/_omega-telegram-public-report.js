import { sanitizeOutgoingExecutiveReply } from './_omega-telegram-executive.js';

// The public-operational route must not fall back to OAuth, Analytics or D1
// counters. The only two external model inputs are anonymously visible counts.
export async function fetchPublicAudienceCounts(apiKey, youtubeChannelId, fetchImpl = fetch) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || !/^UC[A-Za-z0-9_-]{22}$/.test(youtubeChannelId || '')) return null;
  const url = new URL('https://www.googleapis.com/youtube/v3/channels');
  url.searchParams.set('id', youtubeChannelId);
  url.searchParams.set('part', 'statistics');
  url.searchParams.set('fields', 'items(id,statistics(viewCount,subscriberCount,hiddenSubscriberCount))');
  try {
    const resp = await fetchImpl(url, {
      headers: { 'x-goog-api-key': apiKey.trim(), accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
    });
    if (!resp.ok || !String(resp.headers.get('content-type')).includes('application/json')) return null;
    const data = await resp.json();
    if (!Array.isArray(data?.items) || data.items.length !== 1) return null;
    const item = data.items[0];
    const stats = item?.statistics;
    if (item?.id !== youtubeChannelId || stats?.hiddenSubscriberCount !== false) return null;
    const count = (s) => typeof s === 'string' && /^\d{1,16}$/.test(s) && Number.isSafeInteger(Number(s)) ? Number(s) : null;
    const publicSubscribers = count(stats.subscriberCount);
    const publicTotalViews = count(stats.viewCount);
    if (publicSubscribers === null || publicTotalViews === null) return null;
    return { publicSubscribers, publicTotalViews };
  } catch {
    return null;
  }
}

export function formatPublicAudienceReport(result, counts) {
  if (!counts) return 'لم يتوفر رقم مشتركين ومشاهدات منشور مؤكد لهذه القناة. لم نرسل بيانات للنموذج.';
  const stats = `إجمالي المشاهدات العامة: ${counts.publicTotalViews}. المشتركين الظاهرين: ${counts.publicSubscribers}. المصدر: YouTube Data API.`;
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
