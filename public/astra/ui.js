const $ = id=>document.getElementById(id);
const icons={
 home:'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 channels:'M4 6h16a2 2 0 0 1 2 2v11H2V8a2 2 0 0 1 2-2ZM7 3h10m-7 7 5 2.5-5 2.5Z',
 production:'M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 9 2 5l18-3 1 4ZM6 4l3 4m3-5 3 4',
 resources:'m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5',
 bell:'M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7m5 10q2 2 4 0',
 sliders:'M4 7h5m4 0h7M4 17h9m4 0h3M9 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m4 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 calendar:'M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4m8-4v4M4 10h16',
 down:'m6 9 6 6 6-6',left:'m15 6-6 6 6 6',refresh:'M20 10a8 8 0 1 0-2 8M20 4v6h-6',close:'M6 6l12 12M6 18 18 6',
 check:'m5 12 4 4L19 6',time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 alert:'M12 8v5m0 3v.2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
 file:'M6 3h8l5 5v13H5V3Zm7 0v6h6M9 13h6M9 17h5',list:'M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2m-3 8 1 1 2-2m-3 7 1 1 2-2',
 person:'M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 21v-2a8 5 0 0 1 16 0v2',filter:'M3 6h18M6 12h12M9 18h6',
 arrow:'M21 12H3m7-7-7 7 7 7',sun:'M5 17a7 7 0 0 1 14 0M2 17h20M6 21h12M12 3v3M3 8l2 2m16-2-2 2',
 upload:'M12 16V3M7 8l5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
 art:'M3 4h18v16H3ZM3 16l6-6 5 5 3-3 4 4M15 8h.2',pen:'M4 16 16 4l4 4L8 20l-5 1Zm9-9 4 4',pause:'M8 5v14m8-14v14'
};
const icon=(name,size=20)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
import {reader,readLive} from './model.js';
Object.assign(icons,{
 team:'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm4-3a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6',
 learn:'M12 6Q6 2 2 5v14q5-2 10 1 5-3 10-1V5q-4-3-10 1v14',
 stats:'M4 20v-7m8 7V4m8 16V9', eye:'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 play:'M9 8v8l7-4ZM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 star:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-1v6m-3-3h6'
});
const nav={home:'الرئيسية',stats:'القناة',team:'الفريق',learn:'التعلّم',production:'الإنتاج'};
const metrics=[['views_28d','المشاهدات','eye'],['subscribers','المشتركون','team'],['watch_hours_28d','ساعات المشاهدة','time'],['avg_pct_viewed','متوسط المشاهدة','play']];
const channels={tamanina_space:'مساحة طمأنينة',zozo_crew:'عائلة زوزو',p2tech_yt:'P2Tech'};
const e=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=new URLSearchParams(location.search);
const demo=q.get('demo')==='1';
let id=q.get('business_id')||(demo?'tamanina_space':''),state={},page='home',metric=0;
const main=$('main'),dialog=document.querySelector('dialog');
const empty=msg=>'<p class="empty">'+e(msg)+'</p>';
const num=(n,key)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1})+(key==='avg_pct_viewed'?'%':''):'—';
function chart(list,key) {
  if(!list||list.length<2||!list.every(row=>Number.isFinite(row[key])))return '';
  const nums=list.map(row=>row[key]).reverse(),lo=Math.min(...nums),range=Math.max(...nums)-lo;
  const path=nums.map((n,i)=>(i?'L':'M')+(3+i*354/(nums.length-1))+','+(range?70-(n-lo)*59/range:40)).join(' ');
  return `<svg class="graph" viewBox="0 0 360 84" preserveAspectRatio="none" role="img" aria-label="من ${e(list.at(-1).snapshot_date)} إلى ${e(list[0].snapshot_date)}"><defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#635bee" stop-opacity=".29"/><stop offset="1" stop-color="#635bee" stop-opacity="0"/></linearGradient></defs><path d="${path}V84H3Z" fill="url(#area)"/><path d="${path}" fill="none" stroke="#5753db" stroke-linejoin="round" stroke-linecap="round" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`;
}
function stats(m) {
  const h=m.history,latest=h?.[0],key=metrics[metric][0];
  if(!latest) return empty(h?'لا توجد لقطات موثّقة من YouTube Analytics.':'تعذّرت قراءة إحصاءات القناة.');
  const table=page==='stats'?`<section><h2>سجل القياسات</h2>${h.map(row=>`<div class="row"><bdi>${e(row.snapshot_date)}</bdi><b dir="ltr">${num(row[key],key)}</b></div>`).join('')}</section>`:'';
  return `<section class="metrics"><div class="between"><h2>أداء القناة</h2><small>آخر 28 يومًا حتى <bdi>${e(latest.snapshot_date)}</bdi></small></div>
  <div class="numbers">${metrics.map(([k,label,ico],i)=>`<button data-metric="${i}" aria-pressed="${i===metric}"><span>${icon(ico,17)}${label}</span><strong dir="ltr">${num(latest[k],k)}</strong></button>`).join('')}</div>
  ${chart(h,key)}<small>${e(metrics[metric][1])} · ${key==='subscribers'?'الإجمالي عند كل قياس':'نافذة متحركة من 28 يومًا'}${h.length>1?' · من <bdi>'+e(h.at(-1).snapshot_date)+'</bdi>':''}</small></section>${table}`;
}
function heading(k,title){
  return `<div class="between"><h2>${icon(k,22)}${title}</h2>${page==='home'?`<button data-page="${k}">عرض الكل ${icon('left',15)}</button>`:''}</div>`;
}
const statuses={PENDING:'لم تبدأ',COMPLETED:'مكتملة',IN_PROGRESS:'قيد التنفيذ',RUNNING:'قيد التنفيذ',FAILED:'تعثرت',OUTCOME_UNVERIFIED:'تحتاج تحققًا'};
function applied(x){return x.event_type==='VERIFIED_APPLIED' && Boolean(x.artifact_id)}
function list(m,k){
  const team=k==='team',items=team?m.goals:m.lessons;
  const rows=items?.slice(0,page==='home'?3:undefined).map((x,i)=>{
    const name=e(x.name||'غير محدد');
    const label=team?(statuses[x.status]||'غير مؤكدة'):applied(x)?'طُبّق':x.event_type==='CITED'?'استشهاد':'غير مؤكّد';
    return `<button class="row" data-item="${k}-${i}"><i class="avatar">${team?e(String(x.name||'؟')[0]):icon('star')}</i>
    <span class="text">${team?'<b>'+name+'</b>':''}<span>${e((team?x.goal:x.title)||'التفاصيل غير متاحة')}</span>${team?'':'<small>'+name+'</small>'}</span>
    <small class="tag ${['مكتملة','طُبّق'].includes(label)?'green':label==='قيد التنفيذ'?'blue':''}">${label}</small>${icon('left',15)}</button>`;
  }).join('');
  return `<section>${heading(k,team?'أهداف الفريق':'آخر ما تعلّمناه')}${rows||empty(items?'لا توجد سجلات لهذه القناة.':'مصدر البيانات غير متاح.')}
    ${page==='home'?'':empty(team?'آخر تكليفات المجلس المسجلة لهذه القناة.':'التطبيق مرتبط بمخرج مقبول. قياس الأثر يحتاج تجربة مستقلة.')}</section>`;
}
function production(m){
  return `<section class="production"><i class="avatar">${icon('production',23)}</i><div><small>أحدث حلقة</small><h2>${e(m.episode||'لا توجد حلقة متاحة')}</h2></div>
    ${m.episode?`<span class="tag">${e(m.status)}</span>`:''}${m.proof?`<bdi>${e(m.proof)}</bdi>`:''}</section>
    ${page==='production'?'<section><h2>مراجعة الشورت</h2><p>تُضاف الصلاة على النبي في نهاية النص قبل المراجعة. إذا تجاوز الملف النهائي ٣ دقائق، احتفظ بالنص كاملًا واختر حلقة عادية أو راجع تقسيمه إلى أجزاء مستقلة.</p></section>':''}`;
}
function openBox(html){
  dialog.querySelector('article').innerHTML=html;
  dialog.showModal();
}
function draw(){
  document.querySelector('nav').innerHTML=Object.entries(nav).map(([k,label])=>`<button data-page="${k}" aria-current="${page===k?'page':'false'}">${icon(k)}${label}</button>`).join('');
  const m=state.model;
  const title=`<div class="hero"><div>${m?`<span class="live ${m.paused?'off':''}">${m.paused?'التشغيل متوقف':'التشغيل التلقائي مفعّل'}</span>`:''}
    <h1><button data-choose>${e(m?.name||channels[id]||'اختر القناة')}${icon('down',24)}</button></h1></div></div>`;
  if(!m) {
    const errors={'401':'سجّل الدخول من لوحة التحكم ثم أعد المحاولة.','403':'لا تملك صلاحية عرض القناة.','404':'العرض غير مفعّل أو القناة غير متاحة.',INCOMPATIBLE:'البيانات لا تطابق القناة أو إصدار العقد.'};
    main.innerHTML=title+'<section>'+empty(!id?'اختر قناة لعرض بياناتها.':state.loading?'جارٍ تحميل بيانات القناة…':errors[state.error]||'تعذّرت القراءة. أعد المحاولة.')+
      (state.error==='401'?'<a href="/login">تسجيل الدخول</a>':'')+'</section>';
    return;
  }
  const views={home:()=>stats(m)+'<div class="columns">'+list(m,'team')+list(m,'learn')+'</div>'+production(m),
    team:()=>list(m,'team'),learn:()=>list(m,'learn'),stats:()=>stats(m),production:()=>production(m)};
  main.innerHTML=title+(m.stale?empty('تحديث القناة قديم أو غير معروف.'):'')+
    (m.partial?empty('البيانات جزئية. راجع حالة الإنتاج قبل اتخاذ قرار.'):'')+views[page]();
}
const refresh=reader(demo?async (...args)=>(await import('./preview.js')).preview(...args):readLive,s=>{
  state=s;dialog.close();
  try{draw()}catch{state={error:'INCOMPATIBLE'};draw()}
});
function choose(){
  openBox('<h2>اختر القناة</h2>'+Object.entries(channels).filter(([k])=>!demo||k!=='p2tech_yt').map(([k,label])=>`<button class="row" data-id="${k}">${label}${icon('left')}</button>`).join(''));
}
$('close').onclick=()=>dialog.close();
$('demo').hidden=!demo;
$('refresh').innerHTML=icon('refresh');
$('refresh').onclick=()=>id?refresh(id):choose();
document.addEventListener('click',event=>{
  const b=event.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if('choose' in d)choose();
  if(d.id){
    id=d.id;page='home';metric=0;
    if(!demo){
      const url=new URL(location.href);
      url.searchParams.set('business_id',id);
      history.replaceState(null,'',url);
    }
    refresh(id);
  }
  if(d.page){page=d.page;draw();window.scrollTo(0,0);document.querySelector('nav [aria-current=page]').focus()}
  if(d.metric!==undefined){metric=Number(d.metric);draw();main.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  if(d.item){
    const [kind,index]=d.item.split('-'),team=kind==='team';
    const item=(team?state.model.goals:state.model.lessons)[index];
    openBox(`<small>${e(item.name)}</small><h2>${e(team?item.goal:item.title)}</h2><p>${team?e(statuses[item.status]||item.status):
      applied(item)?'تطبيق موثّق في مخرج مقبول':'لا يوجد دليل تطبيق في هذا السجل.'}</p>
      ${team?'':'<p>الأثر على أداء القناة غير مقاس في هذا السجل.</p>'}
      <bdi>${e(team?item.id:item.artifact_id||item.event_id)}</bdi><p>${e(item.created_at)}</p>`);
  }
});
if(q.has('tenant_id') && q.get('tenant_id')!=='p2media'){
  id=''; main.textContent='نطاق الحساب غير مدعوم.'; $('refresh').disabled=true;
} else if(id)refresh(id);else draw();
