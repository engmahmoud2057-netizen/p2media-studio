import { cairoNow, extractJsonSafe, fetchLiveArabicTrends } from './_creator-core.js';
import { containsCredentialPattern } from './_omega-collective-brain.js';
import { executePublicTrendAnalysis } from './_omega-dual-intelligence.js';
import { createCorrelationId } from './_omega-foundation.js';
import { sendPrivateFounderAcceptanceReport } from './_omega-telegram-acceptance-report.js';

const scope = 'hosted_private_public_trend';
const chan = 'tamanina_space';
const key = updateId => `trend-delivery:${updateId}`;
const utc = () => new Date().toISOString();
const once = result => result?.success === true && result.meta?.changes === 1;
const status = (code, ok = false) => ({ ok, status: code });

export async function queueHostedTrendAnalysis(env, updateId) {
  const sha = env?.CF_PAGES_COMMIT_SHA, token = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (env?.P2MEDIA_RUNTIME_ENV !== 'production' || !Number.isSafeInteger(updateId) || updateId < 0
      || !/^[a-f0-9]{40}$/.test(sha || '') || !token || String(env?.GITHUB_WORKFLOW_REF || 'main') !== 'main') {
    return status('TREND_HOSTED_ADMISSION_UNVERIFIED');
  }
  const db = env.DB, corr = createCorrelationId('OMG-TRND-CLOUD');
  try {
    const created = await db.prepare(`INSERT OR IGNORE INTO omega_idempotency_keys
      (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
      SELECT ?,?,?,?,'QUEUED',json_set(?, '$.kill_epoch',o.kill_epoch),?,? FROM omega_control_state o
      JOIN creator_channels c ON c.id=? WHERE o.id='global' AND o.kill_switch_active=0 AND c.auto_pilot_enabled=1`)
      .bind(key(updateId),scope,chan,corr,JSON.stringify({sha,day:cairoNow().date}),utc(),utc(),chan).run();
    if (!once(created)) return status('TREND_HOSTED_CLAIM_NOT_ACQUIRED');
    const r = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
      headers:{authorization:`Bearer ${token}`,accept:'application/vnd.github+json','content-type':'application/json','user-agent':'P2Media-Private-Trend'},
      body:JSON.stringify({ref:'main',inputs:{public_trend_update_id:String(updateId),public_workday_sha:sha}}),
    });
    return [200,204].includes(r.status) ? status('TREND_HOSTED_DISPATCH_ACCEPTED',true) : status('TREND_HOSTED_DISPATCH_UNVERIFIED');
  } catch { return status('TREND_HOSTED_DISPATCH_UNVERIFIED'); }
}

export async function executeHostedTrendStage(env,{updateId,sha,stage}={}) {
  const db = env?.DB;
  if (env?.P2MEDIA_RUNTIME_ENV !== 'production' || !Number.isSafeInteger(updateId) || updateId < 0
      || !/^[a-f0-9]{40}$/.test(sha || '') || sha !== env.CF_PAGES_COMMIT_SHA || !['reason','deliver'].includes(stage)) {
    return status('TREND_EXACT_RELEASE_REQUIRED');
  }
  const [pending,active] = stage === 'reason' ? ['QUEUED','RUNNING'] : ['RESULT_SAVED','DELIVERY_CLAIMED'];
  try {
    const row = await db.prepare(`SELECT response_json,correlation_id FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope=? AND channel_id=? AND status=?`).bind(key(updateId),scope,chan,pending).first();
    if (!row) return status('TREND_STAGE_NOT_ELIGIBLE');
    const record = JSON.parse(row.response_json);
    if (record.sha !== sha || !Number.isSafeInteger(record.kill_epoch) || record.day !== cairoNow().date) return status('TREND_STAGE_NOT_ELIGIBLE');
    const update = (before,after,data) => db.prepare(`UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=?
      WHERE idempotency_key=? AND scope=? AND channel_id=? AND correlation_id=? AND status=? AND response_json=?
      AND EXISTS (SELECT 1 FROM omega_control_state o JOIN creator_channels c ON c.id=? WHERE o.id='global'
        AND o.kill_switch_active=0 AND o.kill_epoch=? AND c.auto_pilot_enabled=1)`)
      .bind(after,data,utc(),key(updateId),scope,chan,row.correlation_id,before,row.response_json,chan,record.kill_epoch).run();
    if (!once(await update(pending,active,row.response_json))) return status('TREND_STAGE_NOT_ACQUIRED');
    if (stage === 'reason') {
      const result = await buildOperationalPublicTrendAnalysis(env,updateId,record.day);
      const saved = await update(active,'RESULT_SAVED',JSON.stringify({...record,result}));
      return once(saved) ? status('TREND_RESULT_SAVED',true) : status('TREND_RESULT_PERSISTENCE_UNVERIFIED');
    }
    const delivery = await sendPrivateFounderAcceptanceReport(env,record.result?.text);
    const saved = await update(active,delivery.ok?'DELIVERED':'DELIVERY_UNVERIFIED',JSON.stringify({...record,
      delivery:delivery.ok?{message_id:delivery.message_id || null}:null}));
    return once(saved) && delivery.ok ? { ...status('TREND_DELIVERED',true), analysis_verified: Boolean(record.result?.receipt_id) }
      : status('TREND_DELIVERY_UNVERIFIED');
  } catch { return status('TREND_STAGE_OUTCOME_UNVERIFIED'); }
}

async function buildOperationalPublicTrendAnalysis(env, updateId, day) {
  const heading = 'مروان (AGT-02) | تحليل رادار مصر العام';
  const [scope, control] = await Promise.all([
    env.DB.prepare("SELECT auto_pilot_enabled FROM creator_channels WHERE id = 'tamanina_space'").first(),
    env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id = 'global'").first(),
  ]);
  if (scope?.auto_pilot_enabled !== 1 || control?.kill_switch_active !== 0) {
    return { text: heading + '\nلم يبدأ التحليل لأن القناة أو ضوابط الحماية غير متاحة.', receipt_id: null };
  }
  const radar = await fetchLiveArabicTrends(env);
  const ranked = radar.youtube_trending_eg.filter(item => Number.isSafeInteger(item.verified_public_view_count));
  const publicYouTubeViews = ranked.map(item => item.verified_public_view_count);
  if (publicYouTubeViews.length < 2) return { text: heading + '\nتعذّر التحقق من عينة يوتيوب عامة كافية للتحليل.', receipt_id: null };
  const result = await executePublicTrendAnalysis(env.DB, env, {
    updateId, hostedCairoDate: day, publicGoogleResultCount: radar.google_trends_count, publicYouTubeViews,
  });
  const receipt = result?.provider_response;
  const ref = typeof receipt?.response_id === 'string' && /^[a-z0-9_.:-]{1,128}$/i.test(receipt.response_id)
    ? receipt.response_id : null;
  if (!result?.ok || !ref || receipt.usage?.cost_usd !== 0) {
    return { text: heading + '\nلم يثبت وصول تحليل من نموذج مؤهّل بتكلفة صفر. لم نكرر الطلب.', receipt_id: null };
  }
  const doc = extractJsonSafe(result.text);
  const clean = s => typeof s === 'string' && s.trim() && s.length <= 300
    && !/[\x00-\x1f]|https?:/i.test(s) && !containsCredentialPattern(s);
  if (!Number.isSafeInteger(doc?.entry) || doc.entry < 1 || doc.entry > publicYouTubeViews.length
      || !['analysis_ar','limitation_ar','next_check_ar'].every(key => clean(doc[key]))) {
    return { text: heading + '\nوصل رد من النموذج لكن بنيته غير صالحة للتحليل. لم نعتبره نتيجة.', receipt_id: null };
  }
  return { receipt_id:ref, text:[heading, `العينة: ${publicYouTubeViews.length} فيديو عام و${radar.google_trends_count} نتيجة بحث عامة.`,
    `الفيديو المقترح للبحث: رقم ${doc.entry} في العينة (${publicYouTubeViews[doc.entry - 1]} مشاهدة عامة).`,
    `عنوانه في المصدر: ${ranked[doc.entry - 1].title.replace(/[\x00-\x1f]/g, ' ')}`,
    `التحليل: ${doc.analysis_ar.trim()}`, `الحدود: ${doc.limitation_ar.trim()}`, `التحقق التالي: ${doc.next_check_ar.trim()}`,
    `النموذج: ${receipt.model} | التكلفة: $0.00 | الإيصال: ${ref}`,
    'مقترح تحليلي فقط، لم يطلق مهام أو نشرًا. لم تُرسل العناوين أو ذاكرة القناة إلى النموذج.',
  ].join('\n') };
}
