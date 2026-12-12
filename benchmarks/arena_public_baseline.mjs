import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { onRequest } from '../functions/api/meeting.js';

const db = new DatabaseSync(':memory:');
const DB = {
  prepare(sql) {
    const stmt = () => db.prepare(sql);
    const bind = (...args) => ({
      first: async () => stmt().get(...args) ?? null,
      all: async () => ({ success: true, results: stmt().all(...args) }),
      run: async () => ({ success: true, meta: stmt().run(...args) }),
    });
    return { ...bind(), bind };
  },
  batch: async statements => Promise.all(statements.map(statement => statement.run())),
};
const model = 'gemini-3.8-flash';
const modelUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const key = process.env.GEMINI_API_KEY;
const token = process.env.CREATOR_TELEGRAM_BOT_TOKEN;
const chatId = process.env.CREATOR_TELEGRAM_CHAT_ID;
const netFetch = globalThis.fetch;
const challenge = [
  'تحدي Arena تجريبي لقناة مساحة طمأنينة. اختار بنفسك فرصة لصياغة تجربة فيديو قصيرة تناسب هوية القناة.',
  'مصادر سوق عامة متاحة: مصطفى حسني، سر السكينة والطمأنينة الحقيقي https://www.youtube.com/watch?v=wkpFQwOXHik ؛ عمر عبد الكافي، كيف ترضى بقضاء الله؟ https://www.youtube.com/watch?v=4uaxJ4Lq5ZA . هذه عناوين وروابط فقط، ولا توجد بيانات خاصة أو احتفاظ أو CTR للمنافسين.',
  'تحدٍ جديد: وقت التنفيذ محدود بخطوة إنتاج تجريبية واحدة. اختر ما يجب قياسه وما يجب تأجيله، وأوضح سبب اختيارك وما الدليل الذي قد يغيره. هذا نطاق محلي بلا نشر أو أثر خارجي.',
].join('\n');
const started = Date.now();
let attempts = 0;
let observation;
let summary;
try {
  if (!key) throw new Error('EXISTING_GEMINI_SECRET_UNAVAILABLE');
  globalThis.fetch = async (url, init) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url || url.href);
    if (parsed.href !== modelUrl || attempts !== 0) {
      return new Response(null, { status: 403 });
    }
    attempts += 1;
    const response = await netFetch(modelUrl, { ...init, redirect: 'error', signal: AbortSignal.timeout(45000) });
    let payload = null;
    if (response.ok) {
      payload = await response.clone().json().catch(() => null);
    }
    observation = {
      status: response.status,
      served_model: payload?.modelVersion ?? null,
      response_id: payload?.responseId || response.headers.get('x-request-id'),
      usage: payload?.usageMetadata ?? null,
    };
    return response;
  };
  const auth = randomUUID();
  const response = await onRequest({
    request: new Request('https://arena.invalid/api/meeting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-founder-token': auth },
      body: JSON.stringify({
        channel_id: 'tamanina_space', meeting_slot: 'arena_baseline',
        notify_telegram: false, directive_ar: challenge,
      }),
    }),
    env: {
      DB, FOUNDER_AUTH_TOKEN: auth, GEMINI_API_KEY: key,
      P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true',
      P2MEDIA_ALLOW_PREVIEW_AI: 'false', P2MEDIA_DUAL_INTELLIGENCE_MODE: 'disabled',
    },
  });
  const outcome = await response.json();
  let row;
  try {
    row = db.prepare("SELECT id,decision_json,model_used FROM creator_meetings WHERE channel_id='tamanina_space'").get();
  } catch { /* No Council persisted. */ }
  const verified = Boolean(row && observation?.status === 200 && observation.served_model === model
    && /^[A-Za-z0-9_.:-]{1,128}$/.test(observation.response_id || '') && observation.response_id !== key);
  const decision = verified ? JSON.parse(row.decision_json) : null;
  summary = {
    http: response.status, status: verified ? 'COUNCIL_BASELINE_OBSERVED' : outcome.status || 'COUNCIL_RECEIPT_UNVERIFIED',
    verified, attempted: attempts, provider_http: observation?.status ?? null,
    tokens: observation?.usage?.totalTokenCount ?? null,
    model: observation?.served_model ?? null,
    receipt_digest: verified ? createHash('sha256').update(observation.response_id).digest('hex') : null,
    elapsed_ms: Date.now() - started,
  };
  if (token && /^[1-9]\d{0,15}$/.test(chatId || '')) {
    const output = verified ? [decision.meeting_summary_ar, decision.today_primary_slot?.topic_ar, decision.today_secondary_slot?.topic_ar]
      .filter(x => typeof x === 'string').join('\n').slice(0, 1000).replace(/(?:AIza|ghp_|sk-)[A-Za-z0-9_-]+/g, '[redacted]') : '';
    const report = [
      'P2Media Arena | مجلس خط الأساس المعزول | المصدر fafb294',
      `النتيجة ${summary.status} · محاولة مزود ${attempts} · HTTP ${summary.provider_http ?? 'غير مؤكد'}`,
      verified ? `النموذج ${summary.model} · ${summary.tokens ?? 'غير متاح'} توكن · إيصال ${observation.response_id}` : 'لم يثبت رد مجلس مؤهل.',
      output,
      'هذا مجلس واحد في ذاكرة محلية نظيفة. لا درجات للموظفين أو مقارنة تعلم أو نشر.',
    ].filter(Boolean).join('\n');
    const delivered = await netFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect:'error',
      signal: AbortSignal.timeout(7000), body: JSON.stringify({ chat_id: chatId, text: report }),
    }).then(r => r.json()).catch(() => null);
    summary.telegram_verified = delivered?.ok === true && delivered.result?.chat?.type === 'private'
      && String(delivered.result.chat.id) === chatId;
  }
  console.log('ARENA_RESULT ' + JSON.stringify(summary));
} catch {
  console.log('ARENA_RESULT ' + JSON.stringify({ status: key ? 'ARENA_EXECUTION_ERROR' : 'EXISTING_GEMINI_SECRET_UNAVAILABLE',
    attempted: attempts, provider_http: observation?.status ?? null }));
  process.exitCode = 1;
} finally {
  globalThis.fetch = netFetch;
  db.close();
}
