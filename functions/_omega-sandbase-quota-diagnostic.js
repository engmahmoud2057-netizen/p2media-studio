/** Read-only organization-scoped SandBase history. This is NOT a quota or inference probe. */
export const QUOTA_DIAGNOSTIC_COMMAND = /^\/omega_quota(?:@P2mediabot)?$/i;
const HISTORY_URL = 'https://api.sandbase.ai/v1/account/history';
const FREE_MODEL = 'deepseek/deepseek-v4.1-flash:free';

function makeHistoryUrl(now, exactModel) {
  const url = new URL(HISTORY_URL);
  const utc = now.toISOString();
  url.searchParams.set('type', 'llm');
  url.searchParams.set('time_basis', 'created_at');
  url.searchParams.set('start_at', utc.slice(0, 10) + 'T00:00:00.000Z');
  url.searchParams.set('end_at', utc);
  url.searchParams.set('page_size', '1');
  if (exactModel) url.searchParams.set('model', exactModel);
  return url;
}

function classifyPublishedCost(item) {
  if (item?.status !== 'completed') return 'UNAVAILABLE';
  const cost = item?.user_cost;
  if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) return cost === 0 ? 'ZERO' : 'NONZERO';
  if (typeof cost !== 'string' || !/^\d{1,24}(?:\.\d{1,24})?$/.test(cost)) return 'UNAVAILABLE';
  return /^0+(?:\.0+)?$/.test(cost) ? 'ZERO' : 'NONZERO';
}

async function countHistory(key, now, model = '') {
  try {
    const response = await fetch(makeHistoryUrl(now, model), {
      method: 'GET',
      redirect: 'manual',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (response.status === 401 || response.status === 403) return { status: 'ACCESS_DENIED' };
    if (response.status >= 300 && response.status < 400) return { status: 'REDIRECT_BLOCKED' };
    if (response.status === 429) return { status: 'HISTORY_RATE_LIMITED' };
    if (!response.ok) return { status: 'UNAVAILABLE' };
    const body = await response.json();
    if (!Number.isSafeInteger(body?.total) || body.total < 0 || !Array.isArray(body.items)
        || body.items.length !== Math.min(body.total, 1)) return { status: 'RESPONSE_UNVERIFIED' };
    const item = body.items[0];
    if (item && (item.type !== 'llm' || (model && item.model !== model))) return { status: 'RESPONSE_UNVERIFIED' };
    return { status: 'OK', total: body.total, latestCost: model ? classifyPublishedCost(item) : 'UNAVAILABLE' };
  } catch {
    return { status: 'UNAVAILABLE' };
  }
}

export async function buildSandbaseQuotaDiagnostic(env, { now = new Date() } = {}) {
  const key = String(env?.SANDBASE_API_KEY || '').trim();
  const label = 'P2Media | فحص سجل SandBase من الإنتاج';
  const disclaimer = 'هذه أعداد سجلات المؤسسة منذ بداية يوم UTC، وليست الرصيد المتبقي أو إثبات التأهيل أو الخصوصية. لم يُستدعَ نموذج ولم تُغيّر الإعدادات.';
  if (!key) return [label, 'الحالة: لم تُضبط بيانات الاعتماد لهذا الفحص.', disclaimer].join('\n');
  if (now.toISOString().endsWith('T00:00:00.000Z')) {
    return [label, 'الحالة: بدأ يوم UTC للتو؛ نافذة السجل غير متاحة بعد.', disclaimer].join('\n');
  }
  const all = await countHistory(key, now);
  const specific = all.status === 'OK' ? await countHistory(key, now, FREE_MODEL) : { status: 'NOT_CHECKED' };
  const latest = { ZERO: 'صفر حسب السجل', NONZERO: 'غير صفر حسب السجل', UNAVAILABLE: 'غير متحقق' };
  return [
    label,
    `سجل LLM: ${all.status === 'OK' ? String(all.total) : all.status}`,
    `سجل DeepSeek V4.1 Flash Free: ${specific.status === 'OK' ? String(specific.total) : specific.status}`,
    ...(specific.status === 'OK' ? [`تكلفة آخر سجل ظاهر للنموذج المجاني: ${latest[specific.latestCost]}`] : []),
    disclaimer,
  ].join('\n');
}
