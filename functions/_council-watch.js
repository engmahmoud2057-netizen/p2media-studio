import {claimRecovery} from './_studio-integrity.js';
import {deliverInstitutionalTelegramReport} from './_omega-telegram-executive.js';

const timeout='SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED';
const channel='tamanina_space';

export function recoveryRoute(row,now=Date.now()) {
  if (!row) return 'MISSING';
  if(row.status!=='FAILED') return null;
  const data=JSON.parse(row.response_json||'{}');
  if(data.error?.classification===timeout && data.trace_id && !data.prior_timeout) return 'BACKUP_ONLY';
  if(data.state==='WAITING_RETRY' && Number.isInteger(data.busy_round) && data.busy_round>=0 &&
      data.busy_round<3 && data.retry_after_ms>0 && data.retry_after_ms<=now) return 'DEFERRED';
  return null;
}

export async function alertCouncil(env,date,status,trace) {
  const reason=status===timeout?'انتهت مهلة انتظار رد SandBase من غير إيصال استجابة.'
    :status==='MISSING'?'لم يُرصد تشغيل مكتمل للمجلس.':'لم يكتمل حفظ المحضر أو التحقق منه.';
  const safe=/^[A-Z0-9_]{3,90}$/.test(status||'')?status:'COUNCIL_UNCONFIRMED';
  return deliverInstitutionalTelegramReport(env.DB,env,{
    channelId:channel,category:'council_report',reportKey:'missing-morning:'+date,
    titleAr:'⚠️ تعذّر تأكيد مجلس طمأنينة 10:15 يوم '+date,
    bodyAr:reason+'\n'+safe+(trace?' • '+trace:'')+'\nالاستعادة التلقائية مشروطة بسلامة الحجز ومنع التكرار.',
    evidenceIds:[trace||'CMTG-PUB:'+channel+':'+date],
  });
}

// Dispatch a separate, ordinary workflow. The heartbeat never runs inference,
// and doesn't require a workday (the council creates that row).
export async function watchCouncil(env,clock,active,transport) {
  const {date,hhmm}=clock,db=env.DB;
  if(env.P2MEDIA_RUNTIME_ENV!=='production'||hhmm<'10:30'||hhmm>='16:15') return null;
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
  await alertCouncil(env,date,record.error?.classification||row?.status||'MISSING',record.trace_id).catch(()=>null);
  const route=recoveryRoute(row);
  if(!route || !token || running!==false) return 'GUARDED';
  if(!await claimRecovery(db,'morning:'+channel+':'+date)) return 'COOLDOWN_OR_CAP';
  const res=await transport('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/creator_os_morning_briefing.yml/dispatches',{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),
    headers:{authorization:'Bearer '+token,accept:'application/vnd.github+json','user-agent':'P2Media-Council-Recovery','content-type':'application/json'},
    body:JSON.stringify({ref:'main',inputs:{channel_id:channel,slot:'10:15_morning_briefing'}})
  });
  return res.ok?'DISPATCHED_'+route:'DISPATCH_HTTP_'+res.status;
}
