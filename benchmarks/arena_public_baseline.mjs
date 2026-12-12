import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { ensureCreatorTables, cairoNow } from '../functions/_creator-core.js';
import { executePublicCouncilDecision } from '../functions/_omega-dual-intelligence.js';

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
const key = process.env.SANDBASE_API_KEY;
const token = process.env.CREATOR_TELEGRAM_BOT_TOKEN;
const chatId = process.env.CREATOR_TELEGRAM_CHAT_ID;
let report;
let outcome;
try {
  if (key) {
    await ensureCreatorTables(DB);
    outcome = await executePublicCouncilDecision(DB, {
      DB, SANDBASE_API_KEY: key, P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true',
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
      P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    }, {
      councilDate: cairoNow().date, publicSubscribers: 45, publicVideoCount: 24,
    });
  }
  const receipt = outcome?.provider_response;
  const verified = outcome?.ok === true && receipt?.provider === 'sandbase_deepseek_free'
    && receipt.model === 'deepseek/deepseek-v4.1-flash:free' && receipt.usage?.cost_usd === 0
    && /^[A-Za-z0-9_.:-]{1,128}$/.test(receipt.response_id || '') && receipt.response_id !== key;
  report = { status: !key ? 'EXISTING_SANDBASE_SECRET_UNAVAILABLE_IN_ACTIONS' :
      verified ? 'PUBLIC_DEEPSEEK_DECISION_OBSERVED' : outcome?.status || 'UNVERIFIED',
    attempted: outcome?.llm_calls ?? 0, verified,
    tokens: verified ? receipt.usage.total_tokens : null, cost_usd: verified ? 0 : null,
    receipt_digest: verified ? createHash('sha256').update(receipt.response_id).digest('hex') : null };
  if (token && /^[1-9]\d{0,15}$/.test(chatId || '')) {
    let snippet = '';
    if (verified) {
      try {
        const decision = JSON.parse(outcome.text);
        snippet = [decision.meeting_summary_ar,decision.today_primary_slot?.topic_ar,decision.today_secondary_slot?.topic_ar]
          .filter(value=>typeof value==='string').join('\n').slice(0,900).replace(/(?:AIza|sk-|ghp_)[A-Za-z0-9_-]+/g,'[redacted]');
      } catch { /* No independently verified decision structure. */ }
    }
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error', signal: AbortSignal.timeout(7000),
      body: JSON.stringify({chat_id:chatId,text:['P2Media Arena | المصدر الحالي DeepSeek',report.status,
        verified ? `إيصال ${receipt.response_id} · ${report.tokens} توكن · تكلفة مثبتة $0` : 'لا يوجد رد نموذج مثبت من هذا الفحص.',
        snippet].filter(Boolean).join('\n')}),
    }).then(res => res.json()).catch(() => null);
    report.telegram_verified = response?.ok === true && response.result?.chat?.type === 'private'
      && String(response.result.chat.id) === chatId;
  }
  console.log('ARENA_RESULT ' + JSON.stringify(report));
} catch {
  console.log('ARENA_RESULT ' + JSON.stringify({status:'ARENA_SANDBASE_EXECUTION_ERROR'}));
  process.exitCode = 1;
} finally {
  db.close();
}
