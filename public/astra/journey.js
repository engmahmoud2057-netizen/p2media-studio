// The road to a strong episode: three measured signals, the current stage, and what is left to set up.
// Targets are proposals for the team to aim at, not a promise of reach.
export const SIGNALS=[
  {key:'stayed',label:'توقّف للمشاهدة',target:60,blocker:'أول ثانيتين: المشاهد يمرّ على الفيديو قبل أن يتوقف.'},
  {key:'watched',label:'متوسط المشاهدة',target:55,blocker:'وسط الفيديو: المشاهد يمل قبل النهاية.'},
  {key:'completion',label:'إكمال الفيديو',target:75,blocker:'النهاية: كثيرون لا يكملون الفيديو.'}
];
export const STAGES=['الفكرة','النص','المراجعة','الفيديو','النشر','القياس'];
const STAGE_OF={'بانتظار الحصة':1,'مسودة':2,'موقوفة للمراجعة':2,'جاهزة للرندر':3,'مُصحّحة وجاهزة للرندر':3,'جاري الرندر':3,
  'تم الرندر':4,'مجدولة للنشر':4,'منشورة على يوتيوب':5};

export function readSignals(m){
  const k=m?.intelligence?.metrics||{};
  const values={stayed:k.avg_stayed_to_watch_pct,watched:m?.history?.[0]?.avg_pct_viewed,completion:k.avg_completion_pct};
  return SIGNALS.map(s=>({...s,value:Number.isFinite(values[s.key])?values[s.key]:null}));
}
export function biggestBlocker(signals){
  const behind=signals.filter(s=>s.value!==null&&s.value<s.target).sort((a,b)=>a.value/a.target-b.value/b.target);
  return behind[0]||null;
}

function gauge(s,e){
  const share=s.value===null?0:Math.min(100,Math.round(s.value/s.target*100));
  const shown=s.value===null?'—':s.value.toLocaleString('en-US',{maximumFractionDigits:1})+'%';
  return `<div class="signal"><small>${e(s.label)}</small><strong dir="ltr">${shown}</strong>
    <svg class="meter" viewBox="0 0 100 8" preserveAspectRatio="none" role="img" aria-label="${e(s.label)} ${shown} من هدف ${s.target}%">
    <rect class="rail" width="100" height="8" rx="4"/><rect class="fill" x="${100-share}" width="${share}" height="8" rx="4"/></svg>
    <small class="goal">هدف مقترح ${s.target}%</small></div>`;
}
function road(m,e){
  const episode=m?.episodes?.[0];
  const current=episode?STAGE_OF[episode.status_label]:undefined;
  if(current===undefined)return '';
  return `<div class="road-head"><small>أحدث حلقة</small><b>${e(episode.title)}</b></div>
    <ol class="road" aria-label="مراحل أحدث حلقة">${STAGES.map((name,i)=>
      `<li class="${i<current?'done':i===current?'current':''}"${i===current?' aria-current="step"':''}><i></i><span>${name}</span></li>`).join('')}</ol>`;
}
function plan(m,e){
  const p=m?.teamPlan;
  if(!p?.items?.length)return '<div class="plan"><h3>خطة الفريق للحلقة القادمة</h3><p class="caption">لا يوجد تقييم حديث من الفريق بعد.</p></div>';
  return `<div class="plan"><h3>خطة الفريق للحلقة القادمة</h3><small>بكلامهم، من تقييم ${e(p.date)}</small>
    <dl>${p.items.map(x=>`<div><dt><b>${e(x.label)}</b><small>${e(x.owner)}</small></dt><dd>${e(x.text)}</dd></div>`).join('')}</dl></div>`;
}
export function journeyPanel(m,e){
  const signals=readSignals(m),worst=biggestBlocker(signals);
  const measured=signals.some(s=>s.value!==null);
  const verdict=worst?`<p class="blocker"><b>أكبر عائق الآن</b> ${e(worst.blocker)}</p>`:
    measured?'<p class="blocker good"><b>المؤشرات المقاسة وصلت الهدف المقترح.</b></p>':
    '<p class="blocker"><b>لا توجد قياسات كافية بعد.</b> تظهر بعد نشر أول حلقات.</p>';
  return `<section class="journey"><h2>الطريق إلى حلقة منتشرة</h2>
    <div class="signals">${signals.map(s=>gauge(s,e)).join('')}</div>${verdict}${road(m,e)}${plan(m,e)}
    <p class="caption">هذه مؤشرات تساعد يوتيوب على ترشيح الفيديو، وليست ضمانًا للانتشار.</p></section>`;
}
export function connectHref(channelId){
  return '/api/oauth/youtube/start?channel_id='+encodeURIComponent(channelId);
}
const HEALTH={HEALTHY:'يعمل',DEGRADED:'مقبول، لكن حصته مستهلكة الآن',UNTESTED:'لم يُختبر'};
// What a channel needs, in one place. Only settings the system really reads are offered.
export function setupPanel(m,channelId,e){
  if(!m||channelId==='zozo_crew')return '';
  const linked=m.linked,key=m.geminiKey,daily=channelId==='tamanina_space';
  const line=(state,title,text,actions='')=>`<li class="${state}"><i aria-hidden="true"></i><div><b>${title}</b><small>${text}</small></div><span>${actions}</span></li>`;
  return `<section class="setup${linked===false?' urgent':''}"><h2>تفعيل القناة</h2><ul>
    ${line(linked?'ok':'todo','حساب يوتيوب',linked?'مربوط':linked===false?'غير مربوط. بدونه لا تُقرأ الإحصاءات.':'تعذر التحقق من الربط.',
      linked===false?`<a class="primary" href="${e(connectHref(channelId))}">ربط يوتيوب</a>`:'')}
    ${line(key?'ok':'optional','مفتاح Gemini خاص (اختياري)',
      key?`<bdi dir="ltr">${e(key.hint)}</bdi> · ${e(HEALTH[key.health]||key.health)}`:'بدونه تستخدم القناة إعدادات الاستوديو المشتركة.',
      `<button data-key="add">${key?'تغيير':'إضافة مفتاح'}</button>${key?'<button data-key="remove">إيقاف</button>':''}`)}
    ${line(daily&&!m.paused?'ok':'optional','الإنتاج اليومي التلقائي',
      daily?(m.paused?'متوقف':'يعمل'):'متاح حاليًا لقناة «مساحة طمأنينة» فقط.')}
  </ul></section>`;
}
export function keyForm(){
  return `<h2>مفتاح Gemini للقناة</h2>
    <p>تحصل عليه من Google AI Studio (aistudio.google.com) ثم «Get API key».</p>
    <label>الصق المفتاح<input type="password" name="api_key" dir="ltr" autocomplete="off" spellcheck="false" maxlength="200"></label>
    <p class="caption">يُختبر ثم يُحفظ مشفّرًا في الخادم، ولا يظهر مرة أخرى. تستخدمه مهام Gemini النصية الخاصة بالقناة، أما مجلس الإنتاج ورندر الفيديو فيظلان على مفاتيح الاستوديو.</p>
    <p class="hint" role="status"></p><button class="primary" data-save>اختبار وحفظ</button>`;
}
const OAUTH_ERRORS={
  founder_session_required:'سجّل الدخول، ثم اضغط «ربط يوتيوب» من داخل أسترا.',
  youtube_channel_mismatch:'حساب جوجل المختار لا يطابق القناة المسجلة.',
  youtube_scopes_incomplete:'وافق على كل الصلاحيات المطلوبة ثم أعد الربط.',
  no_youtube_channel_on_google_account:'حساب جوجل المختار لا يملك قناة يوتيوب.'
};
// Only fixed messages are shown; nothing from the address bar is echoed back.
export function oauthResult(query){
  const channel=query.get('oauth_connected');
  if(channel&&/^[a-z0-9_]{2,32}$/.test(channel))return {channel,title:'تم ربط يوتيوب',message:'التشغيل التلقائي ما زال متوقفًا.'};
  const error=query.get('oauth_error');
  if(error)return {title:'لم يكتمل الربط',message:OAUTH_ERRORS[error]||'حاول مرة أخرى.'};
  return null;
}
