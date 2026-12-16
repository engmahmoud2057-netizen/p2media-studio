import { containsCredentialPattern } from './_omega-collective-brain.js';
import { CREATOR_AGENTS_10 } from './_creator-core.js';
import { getOmegaActivationState } from './_omega-live-orchestrator.js';
import { resolveDualIntelligenceMode } from './_omega-dual-intelligence.js';

export const ACCEPTANCE_REPORT_COMMAND = /^\/omega_acceptance(?:@P2mediabot)?$/i;
const PRIVATE_CHAT_ID = /^[1-9]\d{0,15}$/;
const BOT_TOKEN = /^\d{1,20}:[A-Za-z0-9_-]+$/;
const REPORT_SCOPE = 'tamanina_space';

export function configuredPrivateFounderChat(env) {
  const value = String(env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
  return PRIVATE_CHAT_ID.test(value) ? value : null;
}

export async function buildTelegramAcceptanceReport(db, env) {
  const state = await getOmegaActivationState(db, env, { readOnly: true });
  const sha = /^[a-f0-9]{40}$/i.test(String(env?.CF_PAGES_COMMIT_SHA || '')) ? env.CF_PAGES_COMMIT_SHA : null;
  // Attach a dated operator assessment only to its reviewed production release.
  // The live status always comes from the resolver, never from the assessment.
  if (sha && env.P2MEDIA_RUNTIME_ENV === 'production' && state.governance_state_readable) {
    const review = await db.prepare(`SELECT created_at,json_extract(detail_json,'$.report_ar') AS report
      FROM omega_audit_log WHERE channel_id=? AND action='PRODUCTION_OPERATIONAL_REVIEW'
      AND actor='codex' AND correlation_id=? AND json_valid(detail_json)
      AND julianday(created_at) BETWEEN julianday('now','-1 day') AND julianday('now')
      ORDER BY created_at DESC LIMIT 1`).bind(REPORT_SCOPE,sha).first().catch(()=>null);
    if (typeof review?.report==='string' && review.report.trim() && review.report.length<=3400
        && !containsCredentialPattern(review.report)) {
      return [
        `P2Media · ${sha}`,
        `وضع التشغيل الفعلي: ${state.operating_mode} · ${state.activation_basis || 'غير محدد'}`,
        `تقرير المراجعة الخارجية · ${review.created_at}`,
        review.report,
      ].join('\n');
    }
  }
  const traces = await db.prepare(`
    SELECT employee_id, COUNT(DISTINCT json_extract(actual_model_and_provider_json, '$.response_id')) AS receipts
    FROM omega_execution_traces
    WHERE channel_id = ?
      -- A returned, receipted model reply need not have executed a business decision.
      AND provenance_class IN ('LIVE_OMEGA', 'PARTIAL_OMEGA', 'NOT_EXECUTED')
      AND CASE WHEN json_valid(actual_model_and_provider_json) AND json_valid(resource_consumption_json)
        THEN json_extract(actual_model_and_provider_json, '$.provider_returned') = 1
          AND length(trim(json_extract(actual_model_and_provider_json, '$.response_id'))) > 0
          AND length(trim(json_extract(actual_model_and_provider_json, '$.model'))) > 0
          AND length(trim(json_extract(actual_model_and_provider_json, '$.provider'))) > 0
          AND json_extract(resource_consumption_json, '$.llm_calls') > 0
        ELSE 0 END
    GROUP BY employee_id
  `).bind(REPORT_SCOPE).all();
  if (traces?.success !== true || !Array.isArray(traces.results)) throw new Error('RECEIPTS_UNAVAILABLE');
  const byEmployee = new Map(traces.results.map(r => [r.employee_id, Number(r.receipts)]));
  const readCount = async (query) => {
    const row = await db.prepare(query).bind(REPORT_SCOPE).first().catch(() => null);
    return Number.isSafeInteger(row?.n) ? row.n : null;
  };
  const [synapseArchived, fractalArchived] = await Promise.all([
    readCount("SELECT COUNT(*) AS n FROM omega_synapse_experiences WHERE channel_scope = ? AND status = 'VALIDATED'"),
    readCount("SELECT COUNT(*) AS n FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED'"),
  ]);
  return [
    'تقرير قبول P2Media | قراءة من الإنتاج',
    `نسخة Pages الحالية: ${sha || 'غير متحققة'}`,
    `وضع التشغيل الفعلي: ${state.governance_state_readable ? state.operating_mode : 'غير قابل للتحقق'}`,
    ...(state.activation_basis ? [`أساس التفعيل: ${state.activation_basis}`] : []),
    `Canary: ${sha && state.canary_validated && sha === state.deployed_commit_sha ? 'معتمد للنسخة الحالية' : 'اعتماد النسخة الحالية غير مثبت'}`,
    `مسار Gemini ثم DeepSeek: ${resolveDualIntelligenceMode(env) === 'active' ? 'مفعّل بالإعدادات دون إثبات انتقال بهذا التقرير' : 'غير مفعّل بالإعدادات'}`,
    `سجلات سابقة تحمل وسم اعتماد قديم وغير مستخدمة كدليل نجاح: SYNAPSE (${synapseArchived ?? 'غير متاح'})، FRACTAL (${fractalArchived ?? 'غير متاح'}). السجلات محفوظة.`,
    'نطاق الموظفين: قناة طمأنينة فقط. الأعداد إيصالات نموذج مميزة في السجل وقد تخص إصدارات سابقة، وليست درجات أداء.',
    ...CREATOR_AGENTS_10.map(a => `• ${a.id} ${a.name_ar} — ${a.role_ar.split(' (')[0]}: ${byEmployee.get(a.id) || 0} إيصال`),
    'هذا فحص أدلة فقط. لم يشغّل اختبار المحادثة للموظفين أو يقس الجودة والسرعة أو يعتمد المراحل 1–11 أو يثبت التعلّم. لم يستدعِ نموذجًا أو يطلق إنتاجًا.',
  ].join('\n');
}

const OMEGA_FOOTER_RE = /\n*(🧬\s*\[OMEGA[^\]]*\])\s*$/u;

function balanceMarkdownChunk(chunk) {
  let out = String(chunk || '');
  const reopen = [];
  // Track fenced code blocks (```)
  const fenceMatches = out.match(/```/g) || [];
  if (fenceMatches.length % 2 === 1) {
    out += '\n```';
    reopen.push('```\n');
  }
  // Track bold markers (**) outside fenced code blocks
  const strippedFences = out.replace(/```[\s\S]*?```/g, '');
  const boldMatches = strippedFences.match(/\*\*/g) || [];
  if (boldMatches.length % 2 === 1) {
    out += '**';
    reopen.push('**');
  }
  // Track inline code (`) outside fenced code blocks
  const singleTicks = strippedFences.replace(/```/g, '').match(/`/g) || [];
  if (singleTicks.length % 2 === 1) {
    out += '`';
    reopen.push('`');
  }
  return { closed: out, reopenPrefix: reopen.join('') };
}

export function chunkTelegramText(text, maxChunkLen = 3800) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const cap = Math.min(4000, Math.max(500, Number(maxChunkLen) || 3800));
  if (clean.length <= cap) return [clean];

  // Separate provenance footer so it is NEVER split and ALWAYS lands intact on the final chunk.
  const footerMatch = clean.match(OMEGA_FOOTER_RE);
  const footer = footerMatch ? footerMatch[1].trim() : '';
  const body = footerMatch ? clean.slice(0, footerMatch.index).trim() : clean;

  const chunks = [];
  let remaining = body;
  const reserveForClosers = 12;
  const effectiveCap = Math.max(400, cap - reserveForClosers);

  while (remaining.length > effectiveCap) {
    // Priority: paragraph -> newline -> sentence boundary -> space (never mid-word if avoidable)
    let cut = remaining.lastIndexOf('\n\n', effectiveCap);
    if (cut < Math.floor(effectiveCap * 0.4)) cut = remaining.lastIndexOf('\n', effectiveCap);
    if (cut < Math.floor(effectiveCap * 0.4)) {
      const slice = remaining.slice(0, effectiveCap);
      const sentIdx = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('؟ '), slice.lastIndexOf('! '), slice.lastIndexOf('، '));
      if (sentIdx >= Math.floor(effectiveCap * 0.4)) cut = sentIdx + 1;
    }
    if (cut < Math.floor(effectiveCap * 0.4)) cut = remaining.lastIndexOf(' ', effectiveCap);
    if (cut < Math.floor(effectiveCap * 0.25)) cut = effectiveCap;

    const rawPart = remaining.slice(0, cut).trim();
    const { closed, reopenPrefix } = balanceMarkdownChunk(rawPart);
    if (closed) chunks.push(closed);
    remaining = (reopenPrefix + remaining.slice(cut).trim()).trim();
  }
  if (remaining) chunks.push(remaining);

  if (footer) {
    if (chunks.length > 0 && chunks[chunks.length - 1].length + 2 + footer.length <= cap) {
      chunks[chunks.length - 1] = `${chunks[chunks.length - 1]}\n\n${footer}`;
    } else {
      chunks.push(footer);
    }
  }
  return chunks;
}

export async function sendPrivateFounderAcceptanceReport(env, text, { useMarkdown = false } = {}) {
  const chatId = configuredPrivateFounderChat(env);
  const token = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
  if (!chatId || !BOT_TOKEN.test(token)) return { ok: false, code: 'PRIVATE_FOUNDER_TELEGRAM_NOT_CONFIGURED' };
  if (typeof text !== 'string' || !text.trim()) return { ok: false, code: 'INVALID_REPORT_TEXT' };
  const chunks = chunkTelegramText(text, 3800);
  let lastMessageId = null;
  const messageIds = [];
  const hasMarkdownTokens = (s) => /(?:\*\*|\*[^*\n]+\*|`[^`\n]+`|```)/.test(String(s || ''));
  try {
    for (const chunk of chunks) {
      const wantMd = Boolean(useMarkdown || hasMarkdownTokens(chunk));
      let response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify(wantMd ? { chat_id: chatId, text: chunk, parse_mode: 'Markdown' } : { chat_id: chatId, text: chunk }),
      });
      let payload = await response.json().catch(() => null);
      // Safe automatic plain-text fallback if Telegram rejects Markdown entity parsing (HTTP 400)
      if (wantMd && (!response.ok || payload?.ok !== true) && response.status === 400) {
        response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(7000),
          body: JSON.stringify({ chat_id: chatId, text: chunk }),
        });
        payload = await response.json().catch(() => null);
      }
      if (!response.ok || payload?.ok !== true) {
        return { ok: false, code: 'TELEGRAM_PROVIDER_REJECTED', provider_http_status: response.status, retry_safe: false, ...(messageIds.length > 0 ? { chunks_sent: messageIds.length } : {}) };
      }
      const message = payload.result;
      if (!(message?.chat?.type === 'private'
          && String(message.chat.id) === chatId
          && Number.isSafeInteger(message.message_id) && message.message_id > 0)) {
        return { ok: false, code: 'TELEGRAM_DELIVERY_UNVERIFIED', retry_safe: false, ...(messageIds.length > 0 ? { chunks_sent: messageIds.length } : {}) };
      }
      lastMessageId = message.message_id;
      messageIds.push(message.message_id);
    }
    if (lastMessageId) {
      return {
        ok: true,
        status: 'SENT_VERIFIED',
        message_id: lastMessageId,
        ...(messageIds.length > 1 ? { chunks_sent: messageIds.length, message_ids: messageIds } : {}),
      };
    }
  } catch (err) {
    // Never retry an unknown send outcome or expose credentials in an error.
    const error_kind = ['AbortError','TimeoutError','TypeError','NetworkError'].includes(err?.name) ? err.name : 'Unknown';
    return { ok: false, code: 'TELEGRAM_TRANSPORT_UNCONFIRMED', error_kind, retry_safe: false };
  }
  return { ok: false, code: 'TELEGRAM_DELIVERY_UNVERIFIED', retry_safe: false };
}
