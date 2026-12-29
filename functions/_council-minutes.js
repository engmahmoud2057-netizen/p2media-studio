import { containsCredentialPattern } from './_omega-collective-brain.js';
import { buildKnownSelfViewerAnonIds } from './_domain/analytics/audience-policies.js';

const missing = 'غير مسجل / غير متاح';
const clean = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string' || !value.trim() || containsCredentialPattern(value)) return missing;
  return value.replace(/[\x00-\x1f*`]/g,' ').trim();
};
const parse = raw => { try { return JSON.parse(raw) || {}; } catch { return {}; } };
const list = values => Array.isArray(values) && values.length ? values.map(clean).join('، ') : missing;

// Only published episode titles may cross the public route. Memory IDs and
// internal titles stay in D1 and in the private founder report.
export function audienceSignal(value){
  if(typeof value!=='string') return '';
  value=value.normalize('NFKC').replace(/[\p{C}]/gu,' ');
  if(containsCredentialPattern(value)||
    /https?:|www\.|[@_<>]|(?:\d[\s-]*){7}|(?:[٠-٩][\s-]*){7}|ignore|instructions?|system\s*:|prompt|تجاهل|تعليمات|نفذ|نفّذ|رقمي|اسمي|واتساب/i.test(value)) return '';
  return value.replace(/[\p{C}*{}"\x60]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100);
}
export async function councilInputs(db, channel, radar) {
  const memories = await db.prepare(`SELECT m.id,m.title_ar,e.title_ar AS published_title,
    (SELECT count(*) FROM creator_agent_memory WHERE channel_id=m.channel_id) pool
    FROM creator_agent_memory m JOIN creator_episodes e ON e.id=m.source_episode_id AND e.channel_id=m.channel_id
    WHERE m.channel_id=? AND m.memory_type IN ('learning_window_24h','learning_window_72h','learning_window_168h')
    AND e.publish_status='published_youtube_verified' AND length(e.youtube_video_id)>0
    ORDER BY m.updated_at DESC,m.id LIMIT 60`).bind(channel).all().catch(()=>null);
  const rows = [...new Map((memories?.results || []).filter(m=>clean(m.published_title)!==missing)
    .map(m=>[m.published_title,m])).values()].slice(0,15);
  const google = radar?.all_google_trends_eg?.length;
  const youtube = (radar?.youtube_trending_eg || []).map(v=>v.verified_public_view_count)
    .filter(n=>Number.isSafeInteger(n)&&n>=0).slice(0,8);
  const query=async sql=>{try{return (await db.prepare(sql).bind(channel).all()).results||[];}catch{return [];}};
  const [chMeta, shorts,snapshots,recent]=await Promise.all([
    db.prepare('SELECT handle, name FROM creator_channels WHERE id=?').bind(channel).first().catch(()=>null),
    query(`SELECT views,engaged_views,avg_pct_viewed,impression_weighted_ctr AS ctr_percent
      FROM yt_shorts_intelligence WHERE channel_id=? ORDER BY evaluated_at DESC,video_id LIMIT 1`),
    query(`SELECT avg_pct_viewed,ctr_percent FROM creator_analytics_snapshots WHERE channel_id=?
      ORDER BY snapshot_date DESC,created_at DESC LIMIT 1`),
    query(`SELECT * FROM yt_recent_comments WHERE channel_id=? AND length(trim(comment_text))>0
      ORDER BY published_at DESC,id LIMIT 16`)]);
  const selfAnonSet = new Set(buildKnownSelfViewerAnonIds({
    channelId: channel,
    channelHandle: chMeta?.handle || '',
    channelName: chMeta?.name || '',
  }));
  const pureRecent = recent.filter((r) => !selfAnonSet.has(String(r?.viewer_anon_id || '')));
  const short=shorts[0],snap=snapshots[0];
  const number=n=>Number.isFinite(n)&&n>=0?n:null;
  const signals=items=>[...new Set(items.map(audienceSignal).filter(Boolean))].slice(0,6);
  const audience={queries:signals((radar?.all_google_trends_eg||[]).map(r=>r.topic)),
    titles:signals((radar?.youtube_trending_eg||[]).map(r=>r.title)),
    comments:signals(pureRecent.map(r=>r.comment_text))};
  const metrics={views:number(short?.views),engagedViews:number(short?.engaged_views),
    avg_pct_viewed:number(short?.avg_pct_viewed)??number(snap?.avg_pct_viewed),
    ctr_percent:number(short?.ctr_percent)??number(snap?.ctr_percent)};
  return {rows,google,youtube,audience,metrics,channelFallback:['avg_pct_viewed','ctr_percent']
    .filter(k=>number(short?.[k])===null&&metrics[k]!==null)};

}

export async function readMinutes(db, channel, date) {
  const id = 'CMTG-PUB:'+channel+':'+date;
  const row = await db.prepare('SELECT id,model_used,meeting_slot,created_at,decision_json FROM creator_meetings WHERE id=? AND channel_id=? AND meeting_date=?')
    .bind(id,channel,date).first();
  if (!row) return null;
  const wd = await db.prepare(`SELECT status,response_json FROM omega_idempotency_keys
    WHERE scope='founder_live_workday' AND channel_id=? AND json_extract(response_json,'$.scheduledMeeting')=?
    ORDER BY updated_at DESC LIMIT 1`).bind(channel,id).first().catch(()=>null);
  return formatMinutes(row,{...parse(wd?.response_json),workday_status:wd?.status});
}

export function formatMinutes(row={}, wd={}) {
  const d = parse(row.decision_json), s=d.source || {}, p=d.provenance || {}, ctx=d.council_context || {};
  const approved=d.production_plan_approved;
  const evidenceCount=ctx.memories?.length || 0;
  const slot=(label,v={})=>{
    const ref=v?.surah_ayah_ref || v?.surah_ayah || [v?.surah_number??v?.surah,v?.ayah_number??v?.ayah].join(':');
    return [label+' · '+clean(v?.topic_ar), 'السورة والآية '+(/^\d{1,3}:\d{1,3}$/.test(ref)?ref:'⚠️ '+missing),
      'سبب الاختيار · '+clean(v?.why_chosen_ar),'التنفيذ · '+clean(v?.owner_role_id)+' — '+clean(v?.next_action_ar),
      'معيار القبول · '+clean(v?.acceptance_metric_ar)].join('\n');
  };
  const participants=new Set(), failures=new Set();
  if(wd.council?.receipt?.response_id && wd.council.employee_id==='AGT-01') participants.add('AGT-01');
  for(const entry of [...(Array.isArray(wd.history)?wd.history:[]),wd]){
    const agent=entry?.job?.owner_role_id;
    if(!/^AGT-(0[1-9]|1[0-6])$/.test(agent)) continue;
    if(entry.artifact?.receipt?.response_id) participants.add(agent);
    const f=entry.worker_failure;
    const code=f?.provider_code || f?.status;
    if(f) failures.add(agent+' '+(/^[A-Z0-9_]{2,80}$/.test(code)?code:missing));
  }
  const ideas=arr=>Array.isArray(arr)&&arr.length?arr.map(i=>typeof i==='string'?clean(i):clean(i?.topic_ar)+' — '+clean(i?.reason_ar)).join(' | '):missing;
  const slotTimeMatch = String(row.meeting_slot || '').match(/^(\d{2}:\d{2})/);
  const createdTimeMatch = String(row.created_at || '').match(/T(\d{2}:\d{2})/);
  const meetingHeading = slotTimeMatch ? `📋 مجلس ${slotTimeMatch[1]}`
    : (createdTimeMatch ? `📋 مجلس ${createdTimeMatch[1]}` : '📋 مجلس الفجر (02:15)');
  return [
    meetingHeading+' · '+clean(row.id),
    'قرار المجلس · '+(approved===true?'APPROVED · ':'')+clean(d.studio_state)+' | production_plan_approved='+ (typeof approved==='boolean'?approved:missing),
    clean(p.provider)+' · '+clean(p.model || row.model_used),
    clean(d.meeting_summary_ar),slot('الأساسية',d.today_primary_slot),slot('الثانوية',d.today_secondary_slot),
    'الأدلة المرسلة للمجلس · مشتركون '+clean(s.publicSubscribers)+' | فيديوهات '+clean(s.publicVideoCount),
    'مشاهدات '+clean(s.views)+' | متفاعلة '+clean(s.engagedViews)+' | احتفاظ % '+clean(s.avg_pct_viewed)+' | CTR % '+clean(s.ctr_percent),
    'التعليقات · '+clean(s.comments_status)+' | العدد '+clean(s.comments),
    'Google Trends · '+(ctx.google?'عدد النتائج المرسلة '+ctx.google:'لم تُستخدم')+' | YouTube Trends · '+(ctx.youtube?.length?'مشاهدات العينة '+list(ctx.youtube):'لم تُستخدم'),
    'ذاكرة منع التكرار · '+(ctx.pool!=null?evidenceCount+' من '+clean(ctx.pool):missing)+' · '+list(ctx.memories?.map(m=>clean(m.id)+' — '+clean(m.title_ar)+' ← '+clean(m.injected))),
    'عناوين المقارنة · '+list(ctx.titles),
    'آيات منع التكرار · '+list(ctx.verses)+' | السور · '+list(ctx.surahs)+' | كلمات · '+list(ctx.keywords),
    'مرشحات إضافية · '+ideas(d.candidates)+' | الرفض وأسبابه · '+ideas(d.rejected_candidates??d.rejected_ideas),
    'اعتراضات · '+clean(d.dissent_notes_ar),
    'المداولات الفردية · '+(d.independent_employee_deliberation_verified===false?'غير مثبتة':missing),
    'مخرجات الفريق بإيصال من أصل 16 · '+list([...participants])+' | تعثر · '+list([...failures]),
    'حالة مهام الفريق · '+clean(wd.workday_status),
    'حدود الأدلة · '+clean(d.limitation_ar),
    (approved===false?'HOLD · لم تُعتمد خطة الإنتاج. ':'')+'الفحص التالي · '+clean(d.pre_release_check_ar),
    ...(ctx.warnings?.length?['⚠️ تشابه محتمل للتنبيه فقط · '+list(ctx.warnings)]:[])
  ].join('\n');
}

export async function draftWarnings(db,channel,date,decision) {
  const drafts=await db.prepare(`SELECT id,title_ar FROM creator_episodes WHERE channel_id=?
    AND date(created_at) BETWEEN date(?,'-14 days') AND date(?) AND publish_status NOT LIKE 'published%'
    ORDER BY created_at DESC LIMIT 10`).bind(channel,date,date).all();
  const words=t=>new Set(String(t||'').replace(/[\u064b-\u065f]/g,'').match(/[\p{L}]{4,}/gu)||[]);
  return (drafts.results||[]).filter(r=>[decision.today_primary_slot,decision.today_secondary_slot].some(v=>{
    const terms=words(v?.topic_ar);
    return r.title_ar===v?.topic_ar || [...words(r.title_ar)].filter(w=>terms.has(w)).length>=2;
  })).map(r=>r.id+' '+r.title_ar);
}
