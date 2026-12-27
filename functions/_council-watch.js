import {claimRecovery} from './_studio-integrity.js';
import {deliverInstitutionalTelegramReport} from './_omega-telegram-executive.js';

const timeout='SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED';
const channel='tamanina_space';
const RECOVERABLE_COUNCIL_STATUSES = new Set([
  'GEMINI_OUTCOME_UNCERTAIN',
  'DUAL_PROVIDERS_UNAVAILABLE',
  'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
  'COUNCIL_PUBLIC_MODEL_UNVERIFIED',
  'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED',
  'SANDBASE_SHARED_FREE_POOL_COOLDOWN',
  'GEMINI_COOLDOWN_ACTIVE',
  'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
  'DUAL_BUDGET_RECONCILIATION_REQUIRED',
  'SANDBASE_SHARED_OPERATIONS_RESERVATION_NOT_ACQUIRED',
]);

export function recoveryRoute(row,now=Date.now(),{maxAttempts=10,maxTransientRetries=12}={}) {
  if (!row) return 'MISSING';
  // Self-heal orphaned COMPLETED council claim when watchCouncil already verified NO creator_meetings & NO workday row exist!
  if(row.status==='COMPLETED') {
    const data=JSON.parse(row.response_json||'{}');
    if(Number(data.council_retry_count || 0) < maxAttempts) return 'ORPHANED_COMPLETED_RETRY';
    return null;
  }
  if(row.status!=='FAILED') return null;
  const data=JSON.parse(row.response_json||'{}');
  const timeoutAttempts = Number(data.timeout_backup_attempts || 0);
  if((data.error?.classification===timeout || data.status==='COUNCIL_PROTECTED_BACKUP_UNVERIFIED')
      && timeoutAttempts < maxAttempts && (data.trace_id || data.prior_timeout)) {
    return timeoutAttempts === 0 && !data.prior_timeout ? 'BACKUP_ONLY' : 'TRANSIENT_RETRY';
  }
  if(data.state==='WAITING_RETRY') {
    if(Number.isInteger(data.busy_round) && data.busy_round>=0 &&
        data.busy_round<3 && data.retry_after_ms>0 && data.retry_after_ms<=now) return 'DEFERRED';
    return null;
  }
  const retryCount = Number(data.council_retry_count || 0);
  if(RECOVERABLE_COUNCIL_STATUSES.has(data.status) && data.error?.http_status !== 400 && retryCount < maxTransientRetries) {
    return 'TRANSIENT_RETRY';
  }
  return null;
}

export async function alertCouncil(env,date,status,trace) {
  const reason=status===timeout?'انتهت مهلة انتظار رد SandBase من غير إيصال استجابة.'
    :status==='MISSING'?'لم يُرصد تشغيل مكتمل للمجلس اليوم بعد.':'لم يكتمل حفظ المحضر في المحاولة السابقة.';
  const safe=/^[A-Z0-9_]{3,90}$/.test(status||'')?status:'COUNCIL_UNCONFIRMED';
  return deliverInstitutionalTelegramReport(env.DB,env,{
    channelId:channel,category:'council_report',reportKey:'missing-morning:'+date,
    titleAr:'⚠️ تأخّر انعقاد مجلس طمأنينة اليومي يوم '+date,
    bodyAr:reason+'\n'+safe+(trace?' • '+trace:'')+'\nإعادة المحاولة التلقائية مستمرة طوال اليوم حتى ينعقد المجلس بأمان وتبدأ الوردية دون تكرار.',
    evidenceIds:[trace||'CMTG-PUB:'+channel+':'+date],
  });
}

// Dispatch a separate, ordinary workflow. The heartbeat never runs inference,
// and doesn't require a workday (the council creates that row).
// Persistent anytime policy: not tied to 10:15 only — starts right after the
// 00:00 UTC (02:00 Cairo) DeepSeek + Workers AI daily free-quota reset and keeps
// retrying throughout the Cairo day (02:05–23:45) with safe cooldown/dedup until today's Council convenes.
export async function watchCouncil(env,clock,active,transport,now=Date.now()) {
  const {date,hhmm}=clock,db=env.DB;
  if(env.P2MEDIA_RUNTIME_ENV!=='production'||hhmm<'02:05'||hhmm>='23:45') return null;
  const allowed=await db.prepare(`SELECT 1 live FROM creator_channels c JOIN omega_activation_state a ON a.id='global'
    JOIN omega_control_state o ON o.id=a.id WHERE c.id=? AND c.auto_pilot_enabled=1 AND a.operating_mode='LIVE_ADAPTIVE'
    AND a.auto_protection_active=0 AND o.kill_switch_active=0 AND o.omega_enabled=1
    AND NOT EXISTS(SELECT 1 FROM creator_meetings WHERE channel_id=c.id AND id=?)
    AND NOT EXISTS(SELECT 1 FROM omega_idempotency_keys WHERE idempotency_key=?)`)
    .bind(channel,'CMTG-PUB:'+channel+':'+date,'founder-live-workday:'+channel+':'+date).first();
  if (!allowed?.live) return null;
  const row=await db.prepare("SELECT status,response_json FROM omega_idempotency_keys WHERE idempotency_key=? AND scope='public_youtube_council_decision'")
    .bind('council-public:'+channel+':'+date).first();
  const token=env.GITHUB_DISPATCH_TOKEN?.trim();
  const running=await active(token,transport);
  if(running===true) return 'RUNNING';
  const record=JSON.parse(row?.response_json||'{}');
  if (row || hhmm >= '10:30') {
    await alertCouncil(env,date,record.error?.classification||row?.status||'MISSING',record.trace_id).catch(()=>null);
  }
  const strictStrongOnly = String(env?.P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY || '').trim().toLowerCase() === 'true';
  const retryCap = strictStrongOnly ? 48 : 12;
  const route=recoveryRoute(row,now,{maxAttempts:strictStrongOnly?48:10,maxTransientRetries:retryCap});
  if(!route || !token || running!==false) return 'GUARDED';
  const recKey = route === 'ORPHANED_COMPLETED_RETRY'
    ? ('morning:orphan:' + channel + ':' + date)
    : (record.status === 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED'
        ? ('morning:bkp:' + channel + ':' + date)
        : ('morning:' + channel + ':' + date));
  if(!await claimRecovery(db,recKey,now,{maxAttempts:retryCap,baseBackoffMs:600000,maxBackoffMs:840000})) return 'COOLDOWN_OR_CAP';
  const res=await transport('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','user-agent':'P2Media-Council-Recovery','content-type':'application/json'},
    body:JSON.stringify({ref:'main',inputs:{channel_id:channel,slot:'10:15_morning_briefing'}})
  });
  return res.ok?'DISPATCHED_'+route:'DISPATCH_HTTP_'+res.status;
}
