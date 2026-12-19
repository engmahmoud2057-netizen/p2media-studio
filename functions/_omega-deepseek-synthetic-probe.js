import {outbound as fetch} from './_studio-transport.js';
import {
  DEEPSEEK_SANDBASE_FREE_MODEL_ID as MODEL,
  DEEPSEEK_SANDBASE_MODELS_URL as CATALOG,
  DEEPSEEK_SANDBASE_CHAT_URL as INFERENCE,
} from './_omega-dual-intelligence.js';

export const DEEPSEEK_PROBE_COMMAND = /^\/omega_deepseek_probe(?:@P2mediabot)?$/i;

const HISTORY = 'https://api.sandbase.ai/v1/account/history';
const SCOPE = 'synthetic_public_probe_only';
const PUZZLE = 'Five cards are A=3, B=7, C=9, D=12, E=14. Pick exactly three distinct cards with the greatest total not exceeding 26. Return only JSON with keys "cards" (array of letters) and "total" (integer).';

function priceClass(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value === 0 ? 'ZERO' : 'NONZERO_OR_INVALID';
  if (value === null || value === undefined) return 'MISSING';
  if (typeof value !== 'string' || !/^\d{1,24}(?:\.\d{1,24})?$/.test(value)) return 'NONZERO_OR_INVALID';
  return /^0+(?:\.0+)?$/.test(value) ? 'ZERO' : 'NONZERO_OR_INVALID';
}

function opaqueReceipt(value) {
  // Never disclose a key-shaped string or any arbitrary provider text.
  return typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(value)
    && !/^(?:sk[-_]|AIza|ya29\.|gh[pousr]_)/i.test(value) ? value : null;
}

function httpVerdict(response, otherwise) {
  if (response.status === 429) return 'RATE_LIMITED_NO_RETRY';
  if (response.status >= 300 && response.status < 400) return 'REDIRECT_BLOCKED_NO_RETRY';
  if (response.status === 401 || response.status === 403) return 'ACCESS_DENIED_NO_RETRY';
  if (response.status === 402) return 'BILLING_BLOCKED_NO_RETRY';
  return otherwise;
}

function correctAnswer(value) {
  try {
    const answer = JSON.parse(value);
    return Object.keys(answer).length === 2 && answer.total === 26
      && Array.isArray(answer.cards) && answer.cards.length === 3
      && answer.cards.every(card => typeof card === 'string')
      && [...answer.cards].sort().join(',') === 'A,C,E';
  } catch { return false; }
}

function measuredUsage(data) {
  const usage = {};
  for (const field of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
    if (Number.isSafeInteger(data?.[field]) && data[field] >= 0) usage[field] = data[field];
  }
  return Object.keys(usage).length ? usage : null;
}

function outcome(verdict, { receipt = null, cost = null, usage = null } = {}) {
  return { verdict, receipt, proved_cost_usd: cost, usage, scope: SCOPE };
}

export async function runSandbaseSyntheticProbe(db, env, {productionSettings=false}={}) {
  const key = String(env?.SANDBASE_API_KEY || '').trim();
  if (env?.P2MEDIA_RUNTIME_ENV !== 'production' || !db || !key) return outcome('PROBE_NOT_CONFIGURED');
  const readKillSwitch = async () => {
    const control = await db.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id = 'global'").first();
    return control?.kill_switch_active === 0;
  };
  const transport = (url, options = {}) => fetch(url, {
    method: options.method || 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(options.timeout || 6000),
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  try {
    if (!await readKillSwitch()) return outcome('PROTECTION_ACTIVE_OR_UNVERIFIED');
    const catalog = await transport(CATALOG);
    if (!catalog.ok) return outcome(httpVerdict(catalog, 'FREE_CATALOG_UNVERIFIED'));
    const list = await catalog.json();
    if (!Array.isArray(list?.data) || !list.data.some(item => item?.id === MODEL)) return outcome('FREE_CATALOG_UNVERIFIED');
    const detail = await transport(`${CATALOG}/${MODEL}`);
    if (!detail.ok) return outcome(httpVerdict(detail, 'FREE_CATALOG_UNVERIFIED'));
    const model = await detail.json();
    const card = model?.model_card;
    if (model?.enabled !== true || (model.name ?? model.id) !== MODEL || !card
        || priceClass(card.prompt_token_price) !== 'ZERO' || priceClass(card.completion_token_price) !== 'ZERO'
        || Object.entries(card).some(([field, value]) =>
          /(?:price|cost)$/.test(field) && value != null && priceClass(value) !== 'ZERO')) {
      return outcome('FREE_CATALOG_UNVERIFIED');
    }
  } catch {
    return outcome('FREE_CATALOG_OR_PROTECTION_UNVERIFIED');
  }

  const now = new Date();
  const stamp = now.toISOString();
  const date = stamp.slice(0, 10);
  const dailyKey = `sandbase-synthetic-deepseek-probe:${date}`;
  // One durable global claim per UTC day, atomically fenced by the production
  // kill switch. A crash or uncertain send leaves its claim consumed.
  try {
    const claim = await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      SELECT ?, ?, '', ?, 'IN_PROGRESS', NULL, ?, ?
      WHERE EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)`)
      .bind(dailyKey, SCOPE, dailyKey, stamp, stamp).run();
    if (claim?.success !== true || !Number.isSafeInteger(claim?.meta?.changes)) return outcome('DAY_CLAIM_UNVERIFIED');
    if (claim.meta.changes !== 1) return outcome('DAY_ALREADY_CLAIMED_OR_PROTECTION_ACTIVE');
  } catch {
    return outcome('DAY_CLAIM_UNVERIFIED');
  }

  async function attempt() {
    // Recheck after the D1 write; never carry a prior day's authorization into a new day.
    try {
      if (!await readKillSwitch() || new Date().toISOString().slice(0, 10) !== date) {
        return outcome('PROTECTION_ACTIVE_OR_DAY_CHANGED');
      }
    } catch { return outcome('PROTECTION_STATE_UNVERIFIED'); }

    try {
      const response = await transport(INFERENCE, {
        method: 'POST',
        timeout: productionSettings?75000:20000,
        body: {
          model: MODEL, messages: [{ role: 'user', content: PUZZLE }],
          max_tokens: 768, ...(productionSettings?{reasoning_effort:'high',response_format:{type:'json_object'}}:{temperature:0}), stream: false,
        },
      });
      if (!response.ok) return outcome(httpVerdict(response, 'INFERENCE_UNVERIFIED_NO_RETRY'));
      const data = await response.json();
      const candidates = [...new Set([response.headers.get('x-request-id'), data?.id]
        .map(opaqueReceipt).filter(id => id && id !== key))];
      if (!candidates.length || data?.model !== MODEL) return outcome('MODEL_OR_RECEIPT_UNVERIFIED_NO_RETRY');
      const usage = measuredUsage(data.usage);
      const details = { receipt: candidates[0], usage };
      const costs = [priceClass(data.usage?.cost), priceClass(data.usage?.cost_usd)];
      if (costs.includes('NONZERO_OR_INVALID')) return outcome('NONZERO_OR_INVALID_COST_STOP', details);
      if (!costs.includes('ZERO')) {
        let costProved = false;
        try {
          for (const requestId of candidates) {
            const url = new URL(HISTORY);
            url.searchParams.set('request_id', requestId);
            const history = await transport(url.toString());
            if (history.status === 404) continue;
            if (!history.ok) return outcome(httpVerdict(history, 'MATCHED_SETTLEMENT_UNVERIFIED_NO_RETRY'), details);
            const entries = (await history.json())?.items;
            // Try the alternate exact identifier only for an explicit no-result,
            // never for a pending, mismatched, malformed, 429 or positive receipt.
            if (Array.isArray(entries) && entries.length === 0) continue;
            const entry = Array.isArray(entries) && entries.length === 1 ? entries[0] : null;
            if (entry?.id !== requestId || entry?.model !== MODEL || entry?.status !== 'completed') break;
            details.receipt = requestId;
            const settled = priceClass(entry.user_cost);
            if (settled === 'NONZERO_OR_INVALID') return outcome('NONZERO_OR_INVALID_COST_STOP', details);
            costProved = settled === 'ZERO';
            break;
          }
        } catch { /* Keep the opaque inexact receipt for manual reconciliation. */ }
        if (!costProved) return outcome('MATCHED_SETTLEMENT_UNVERIFIED_NO_RETRY', details);
      }
      const answer = data?.choices?.[0]?.message?.content;
      return outcome(correctAnswer(answer) ? 'PASSED' : 'WRONG_OR_BLANK_ANSWER', { ...details, cost: 0 });
    } catch {
      return outcome('INFERENCE_OR_SETTLEMENT_UNVERIFIED_NO_RETRY');
    }
  }

  const result = await attempt();
  try {
    const saved = await db.prepare(`UPDATE omega_idempotency_keys
      SET status = 'COMPLETED', response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND scope = ? AND status = 'IN_PROGRESS'`)
      .bind(JSON.stringify(result), new Date().toISOString(), dailyKey, SCOPE).run();
    if (saved?.success !== true || saved?.meta?.changes !== 1) return outcome('EVIDENCE_WRITE_UNVERIFIED_NO_RETRY');
  } catch {
    return outcome('EVIDENCE_WRITE_UNVERIFIED_NO_RETRY');
  }
  return result;
}

export function formatSandbaseSyntheticProbe(result) {
  const usage = result.usage;
  return [
    'P2Media | اختبار DeepSeek محدود من الإنتاج',
    `النتيجة: ${result.verdict}`,
    `الإيصال: ${result.receipt ?? 'غير مثبت'}`,
    `التكلفة المثبتة: ${result.proved_cost_usd === 0 ? '$0.00' : 'غير مثبتة'}`,
    `الاستهلاك المقاس (دخل/خرج/إجمالي): ${usage?.prompt_tokens ?? '—'}/${usage?.completion_tokens ?? '—'}/${usage?.total_tokens ?? '—'}`,
    'النطاق: أحجية اصطناعية ثابتة، محاولة واحدة يوميًا بتوقيت UTC. لا سياق للمستخدم، ولا تفعيل للبديل أو إثبات للتحويل التلقائي أو الخصوصية.',
  ].join('\n');
}
