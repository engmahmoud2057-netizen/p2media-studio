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
import {readLive,request} from './model.js';
import {registration} from './registration.js';
import {journeyPanel,setupPanel,keyForm,connectHref,oauthResult} from './journey.js';
import {reader} from './race-guard.js';
import {actions,sender} from './commands.js';
import {form,reviewCommand,evidence,controls} from './renderers.js';
import {councilPanel,competitorsPanel,studyNotesPanel,recentEpisodesPanel,providerHealthPanel,intelligencePanel} from './council-views.js';
Object.assign(icons,{
 team:'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm4-3a3.5 3.5 0 0 1 0 7m2 3q4 1 4 6',
 learn:'M12 6Q6 2 2 5v14q5-2 10 1 5-3 10-1V5q-4-3-10 1v14',
 stats:'M4 20v-7m8 7V4m8 16V9', eye:'M2 12Q12-3 22 12 12 27 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 play:'M9 8v8l7-4ZM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 star:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Zm9-1v6m-3-3h6'
});
const titles={stats:'تحليلات القناة',team:'مساحة الفريق',learn:'مركز التعلّم',production:'استوديو الإنتاج'};
const nav={home:'الرئيسية',stats:'القناة',team:'الفريق',learn:'التعلّم',production:'الإنتاج'};
const metrics=[['views_28d','المشاهدات','eye'],['subscribers','المشتركون','team'],['watch_hours_28d','ساعات المشاهدة','time'],['avg_pct_viewed','متوسط المشاهدة','play']];
const channels=qDemo()?{tamanina_space:'مساحة طمأنينة',zozo_crew:'عائلة زوزو',p2tech_yt:'P2Tech'}:Object.create(null);
function qDemo(){return new URLSearchParams(location.search).has('demo')}
const e=text=>String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=new URLSearchParams(location.search);
const demo=qDemo();
let id=q.get('business_id')||(demo?'tamanina_space':''),state={},page='home',metric=0;
const main=$('main'),dialog=document.querySelector('dialog');
const empty=msg=>'<p class="empty">'+e(msg)+'</p>';
const num=(n,key)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1})+(key==='avg_pct_viewed'?'%':''):'—';
function chart(list,key) {
  if(!list||list.length<2||!list.every(row=>Number.isFinite(row[key])))return '';
  const nums=list.map(row=>row[key]).reverse(),lo=Math.min(...nums),range=Math.max(...nums)-lo;
  const points=nums.map((n,i)=>[5+i*990/(nums.length-1),range?96-(n-lo)*81/range:55]);
  const path=points.reduce((d,[x,y],i)=>{
    if(!i)return 'M'+x+','+y;
    const [a,b]=points[i-1],mid=(a+x)/2;
    return d+' C'+mid+','+b+' '+mid+','+y+' '+x+','+y;
  },'');
  const dates=list.slice().reverse().filter((_,i)=>i===list.length-1||i%Math.ceil((list.length-1)/4)===0);
  const date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+'T00:00:00Z').toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'short',timeZone:'UTC'}):d;
  return `<div class="plot" dir="ltr"><svg class="graph" viewBox="0 0 1000 115" preserveAspectRatio="none" role="img" aria-label="${e(metrics[metric][1])} من ${e(list.at(-1).snapshot_date)} إلى ${e(list[0].snapshot_date)}">
  <defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#7675ff" stop-opacity=".38"/><stop offset="1" stop-color="#917cff" stop-opacity=".01"/></linearGradient>
  <linearGradient id="curve"><stop stop-color="#3c98fa"/><stop offset=".48" stop-color="#5952f5"/><stop offset="1" stop-color="#9753f1"/></linearGradient></defs>
  <path d="M5 20H995M5 60H995M5 100H995" stroke="#c5cade" stroke-dasharray="4 6" opacity=".65" fill="none"/>
  <path d="${path}V115H5Z" fill="url(#area)"/><path class="trace" pathLength="1" d="${path}" fill="none" stroke="url(#curve)" stroke-linecap="round" stroke-width="3" vector-effect="non-scaling-stroke"/>
  ${points.map(([x,y],i)=>`<g class="point" data-point="${i}"><circle cx="${x}" cy="${y}" r="10" fill="#965dfa" opacity=".2"/><circle cx="${x}" cy="${y}" r="5" fill="#9454f5" stroke="white" stroke-width="2"/><rect x="${Math.max(0,x-495/(nums.length-1))}" width="${i===0||i===nums.length-1?5+495/(nums.length-1):990/(nums.length-1)}" height="115" fill="transparent"/></g>`).join('')}</svg>
  <output hidden></output><div class="dates">${dates.map(r=>'<bdi>'+e(date(r.snapshot_date))+'</bdi>').join('')}</div></div>`;
}
function ledger(h){
  const rows=h.map((row,i)=>`<tr ${i>=7?'hidden':''}><th scope="row"><bdi>${e(row.snapshot_date)}</bdi></th>${metrics.map(([k,label],j)=>`<td class="${j===metric?'current':''}" data-label="${label}"><bdi dir="ltr">${num(row[k],k)}</bdi></td>`).join('')}</tr>`).join('');
  return `<section class="ledger"><div class="between"><h2>${icon('calendar',20)}سجل القياسات</h2><small>عدد اللقطات ${h.length}</small></div>
    <table aria-label="قياسات القناة حسب التاريخ"><thead><tr><th>تاريخ القياس</th>${metrics.map(([,label])=>'<th>'+label+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table>
    ${h.length>7?`<button data-history class="more" aria-expanded="false">كل القياسات ${icon('down',16)}</button>`:''}</section>`;
}
function stats(m) {
  const h=m.history,latest=h?.[0],key=metrics[metric][0];
  if(!latest) return empty(h?'لا توجد لقطات موثّقة من YouTube Analytics.':'تعذّرت قراءة إحصاءات القناة.');
  const table=page==='stats'?ledger(h):'';
  return `<section class="metrics"><div class="between"><h2>${icon('stats',21)}أداء القناة</h2><small>${icon('calendar',16)}${key==='subscribers'?'الإجمالي':'آخر 28 يومًا'} حتى <bdi>${e(latest.snapshot_date)}</bdi></small></div>
  <div class="numbers">${metrics.map(([k,label,ico],i)=>`<button data-metric="${i}" aria-pressed="${i===metric}"><span>${icon(ico,17)}${label}</span><strong dir="ltr">${num(latest[k],k)}</strong></button>`).join('')}</div>
  ${chart(h,key)}${page==='stats'?'<p class="caption">كل نقطة تمثّل لقطة مسجّلة. المشتركون إجمالي في تاريخ القياس، وباقي المؤشرات لآخر 28 يومًا.</p>':''}</section>${table}`;
}
function heading(k,title){
  return `<div class="between"><h2>${icon(k,22)}${title}</h2>${page==='home'?`<button data-page="${k}">عرض الكل ${icon('left',15)}</button>`:''}</div>`;
}
const statuses={PENDING:'لم تبدأ',COMPLETED:'مكتملة',IN_PROGRESS:'قيد التنفيذ',RUNNING:'قيد التنفيذ',FAILED:'تعثرت',OUTCOME_UNVERIFIED:'تحتاج تحققًا'};
function applied(x){return x.event_type==='VERIFIED_APPLIED' && Boolean(x.artifact_id)}
function category(x,team){
  if(!team)return applied(x)?'applied':x.event_type==='CITED'?'cited':'unverified';
  if(x.status==='COMPLETED')return 'done';
  if(['IN_PROGRESS','RUNNING'].includes(x.status))return 'running';
  return x.status==='PENDING'?'pending':'review';
}
function filters(items,team){
  if(page==='home'||!items?.length)return '';
  const categories=team?{running:'قيد التنفيذ',pending:'لم تبدأ',done:'مكتملة',review:'تحتاج مراجعة'}:{applied:'طُبّق',cited:'استشهاد',unverified:'غير مؤكّد'};
  return '<div class="filters" role="group" aria-label="تصفية حسب الحالة">'+Object.entries({all:'الكل',...categories}).map(([value,label])=>{
    const count=value==='all'?items.length:items.filter(x=>category(x,team)===value).length;
    return count?`<button data-filter="${value}" aria-pressed="${value==='all'}">${label} <b>${count}</b></button>`:'';
  }).join('')+'</div>';
}
function list(m,k){
  const team=k==='team',items=team?m.goals:m.lessons;
  const rows=items?.slice(0,page==='home'?3:undefined).map((x,i)=>{
    const name=e(x.name||'غير محدد');
    const label=team?(statuses[x.status]||'غير مؤكدة'):applied(x)?'طُبّق':x.event_type==='CITED'?'استشهاد':'غير مؤكّد';
    return `<button class="row" data-group="${category(x,team)}" data-item="${k}-${i}"><i class="avatar">${team?e(String(x.name||'؟')[0]):icon('star')}</i>
    <span class="text">${team?'<b>'+name+'</b>':''}<span>${e((team?x.goal:x.title)||'التفاصيل غير متاحة')}</span>${team?(x.note?(x.note.kind==='fix'?'<small class="note">يحتاج تحسين: ':'<small>آخر درس: ')+e(x.note.text)+'</small>':''):'<small>'+name+'</small>'}</span>
    <small class="tag ${['مكتملة','طُبّق'].includes(label)?'green':label==='قيد التنفيذ'?'blue':''}">${label}</small>${icon('left',15)}</button>`;
  }).join('');
  const completed=team?items?.filter(x=>x.status==='COMPLETED').length:0;
  const track=page==='team'&&items?.length?`<div class="progress-note"><progress value="${completed}" max="${items.length}" aria-label="نسبة المهام المكتملة"></progress><small>اكتمل ${completed} من ${items.length}</small></div>`:'';
  return `<section class="roster">${heading(k,team?'الفريق: أهدافه وما يعمل عليه':'آخر ما تعلّمناه')}${track}${filters(items,team)}${rows||empty(items?'لا توجد سجلات لهذه القناة.':'مصدر البيانات غير متاح.')}
    ${page!=='home'&&items?.length?'<p class="caption">'+(team?'اضغط على أي تكليف لعرض تفاصيله.':'تطبيق الدرس في مخرج مسجّل لا يثبت أثره على أداء القناة.')+'</p>':''}</section>`;
}
function production(m){
  return `<section class="feature">
    <div class="film" aria-hidden="true"><i></i><i></i><i>${icon('production',52)}</i></div>
    <div><small>${icon('production',17)}آخر حلقة حصل عليها تحديث</small><h2>${e(m.episode||'لا توجد حلقة متاحة')}</h2>
    ${m.episode?`<span class="tag">${e(m.status)}</span>`:''}
    ${m.proof?`<p>إيصال النشر <bdi>${e(m.proof)}</bdi></p>`:''}</div></section>`;
}
function studio(m,safe){
  const review=`<section class="review"><h2>${icon('pen',21)}مراجعة الشورت</h2>
    <p>تُضاف الصلاة على النبي ﷺ في نهاية النص قبل المراجعة.</p>
    <p>إذا تجاوز الفيديو ٣ دقائق، احتفظ بالنص كاملًا واختر حلقة عادية أو راجع تقسيمه إلى أجزاء مستقلة.</p></section>`;
  return `<div class="workspace"><div class="stack">${production(m)}${safe(()=>recentEpisodesPanel(m,e,icon))}</div><div class="stack">${safe(()=>providerHealthPanel(m,e,icon))}${review}</div></div>`;
}
function openBox(html){
  dialog.querySelector('article').innerHTML=html;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  dialog.setAttribute('aria-label',dialog.querySelector('h2')?.textContent||'التفاصيل');
}
function draw(){
  document.querySelector('nav').innerHTML=Object.entries(nav).map(([k,label])=>`<button data-page="${k}" aria-current="${page===k?'page':'false'}">${icon(k)}${label}</button>`).join('');
  const m=state.model;
  document.querySelectorAll('nav button').forEach(btn=>btn.disabled=!m);
  $('add').hidden=!m||id==='zozo_crew'||(!demo&&!m.control?.revision);
  const stage=Array.isArray(m?.council?.stages)?m.council.stages.find(x=>x?.state==='active'):null;
  const shortcut=m?.council&&!m.paused?`<button data-page="team" class="now">${icon('star',19)}${e(stage?.label||'عرض آخر مجلس')}${icon('left',16)}</button>`:'';
  const inner=page!=='home'&&m;
  document.body.dataset.view=inner?page:'home';
  document.title=(inner?titles[page]:'Astra')+' · P2Media';
  const title=`<div class="hero"><div>${m?`<div class="badges"><span class="live ${m.paused?'off':''}">${m.paused?'التشغيل متوقف':'التشغيل التلقائي مفعّل'}</span></div>`:''}
    ${inner?`<h1>${titles[page]}</h1><button class="now" data-choose>${icon('channels',17)}${e(m.name)}${icon('down',16)}</button>`:`<h1><button data-choose>${e(m?.name||channels[id]||'اختر القناة')}${icon('down',24)}</button></h1>${shortcut}`}</div></div>`;
  if(!m) {
    document.body.append($('demo'));
    const errors={'401':'سجّل الدخول من لوحة التحكم ثم أعد المحاولة.','403':'لا تملك صلاحية عرض القناة.','404':'العرض غير مفعّل أو القناة غير متاحة.',INCOMPATIBLE:'البيانات لا تطابق القناة أو إصدار العقد.'};
    main.innerHTML=title+'<section class="notice"><i class="avatar">'+icon(state.loading?'refresh':!id?'channels':'alert',25)+'</i>'+empty(!id?'اختر قناة لعرض بياناتها.':state.loading?'جارٍ تحميل بيانات القناة…':errors[state.error]||'تعذّرت القراءة. أعد المحاولة.')+
      (state.error==='401'?'<a class="primary" href="/login?from=astra">تسجيل الدخول</a>':state.loading?'':!id||state.error==='403'?'<button class="primary" data-choose>عرض القنوات</button>':'<button class="primary" data-retry>إعادة المحاولة</button>')+'</section>';
    return;
  }
  const safe=fn=>{try{return fn()}catch{return empty('تعذّر عرض هذه اللوحة')}};
  const views={
    // An unlinked channel is set up first; a working one leads with its results.
    home:()=>safe(()=>m.linked===false?setupPanel(m,id,e):'')+safe(()=>journeyPanel(m,e))+safe(()=>m.linked===false?'':setupPanel(m,id,e))+'<div class="columns">'+safe(()=>list(m,'team'))+safe(()=>list(m,'learn'))+'</div>'+safe(()=>stats(m)),
    team:()=>`<div class="workspace team-view">${list(m,'team')}${safe(()=>councilPanel(m,e,icon,{compact:false}))||'<section><h2>مجلس الفجر</h2>'+empty('لا يوجد محضر متاح للقناة.')+'</section>'}</div>`,
    learn:()=>`<div class="workspace learning"><div class="stack">${list(m,'learn')}${safe(()=>studyNotesPanel(m,e,icon))}${safe(()=>competitorsPanel(m,e,icon))}</div>${safe(()=>intelligencePanel(m,e,icon,{compact:false}))||'<section><h2>مؤشرات التعلّم</h2>'+empty('لا توجد قياسات متاحة.')+'</section>'}</div>`,
    stats:()=>stats(m),
    production:()=>studio(m,safe)
  };
  const demoBadge=$('demo');
  main.innerHTML=title+(m.stale?empty('تحديث القناة قديم أو غير معروف.'):'')+
    (m.partial?empty('البيانات جزئية. راجع حالة الإنتاج قبل اتخاذ قرار.'):'') +safe(views[page])+(page==='production'?safe(()=>evidence(m,e)):'')+
    (!demo&&m.control&&['home','production'].includes(page)?safe(()=>controls(m,id)):'');
  main.querySelector('.badges').append(demoBadge);
}
const refresh=reader(demo?async (...args)=>(await import('./preview.js')).preview(...args):readLive,s=>{
  state=s;dialog.close();dialog.querySelector("article").replaceChildren();
  try{draw()}catch{state={error:'INCOMPATIBLE'};draw()}
});
// A touch or pointer selects a measured snapshot, never an interpolated figure.
function inspectPoint(event){
  const point=event.target.closest('[data-point]');
  if(!point)return;
  const plot=point.closest('.plot'),output=plot.querySelector('output');
  const i=Number(point.dataset.point),history=state.model.history,key=metrics[metric][0];
  const row=history[history.length-1-i];
  output.textContent=row.snapshot_date+' · '+num(row[key],key);
  output.hidden=false;
  const width=plot.clientWidth, pos=width*(.005+.99*i/(history.length-1));
  output.style.left=Math.max(0,Math.min(width-output.offsetWidth,pos-output.offsetWidth/2))+'px';
}
main.addEventListener('pointermove',inspectPoint);
main.addEventListener('pointerdown',inspectPoint);
main.addEventListener('pointerout',event=>{
  const plot=event.target.closest('.plot');
  if(plot&&!plot.contains(event.relatedTarget)&&event.pointerType!=='touch')plot.querySelector('output').hidden=true;
});
async function choose(){
  if(!demo){
    try{
      const result=await request('r003-read?view=astra_channels');
      for(const k of Object.keys(channels))delete channels[k];
      for(const ch of result.channels)channels[ch.id]=ch.name;
      if(id&&state.model&&!Object.hasOwn(channels,id))return revoke();
    }catch{revoke();return}
  }
  const choices=Object.entries(channels).filter(([k])=>!demo||k!=='p2tech_yt').map(([k,label])=>`<button class="row" data-id="${e(k)}">${e(label)}${k===id?'<small class="tag green">الحالية</small>':icon('left')}</button>`).join('');
  openBox('<h2>اختر القناة</h2>'+(choices||empty('لا توجد قنوات متاحة لهذا الحساب.')));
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
  if('retry' in d&&id)refresh(id);
  if('filter' in d){
    const card=b.closest('.roster');
    for(const chip of card.querySelectorAll('[data-filter]'))chip.setAttribute('aria-pressed',String(chip===b));
    for(const row of card.querySelectorAll('[data-group]'))row.hidden=d.filter!=='all'&&row.dataset.group!==d.filter;
  }
  if('expand' in d||'history' in d){
    const expanded=b.getAttribute('aria-expanded')==='true';
    b.setAttribute('aria-expanded',String(!expanded));
    if('expand' in d)b.nextElementSibling.hidden=expanded;
    else{
      for(const row of b.closest('.ledger').querySelectorAll('tbody tr:nth-child(n+8)'))row.hidden=expanded;
      b.firstChild.textContent=expanded?'كل القياسات ':'أحدث 7 قياسات ';
      if(expanded)b.closest('section').scrollIntoView({block:'nearest'});
    }
  }
  if(b.id==='add'||d.act==='add_channel')addChannel();
  else if(d.act&&!demo&&state.model?.control)startCommand(d.act);
  if(d.key)changeKey(d.key);

  if(d.id){
    id=d.id;page='home';metric=0;
    history.replaceState(null,'','#home');
    if(!demo){
      const url=new URL(location.href);
      url.searchParams.set('business_id',id);
      history.replaceState(null,'',url);
    }
    refresh(id);
  }
  if(d.page&&Object.hasOwn(nav,d.page)&&state.model){
    page=d.page;
    if(location.hash!=='#'+page)history.pushState(null,'','#'+page);
    draw();window.scrollTo(0,0);
    document.querySelector('nav [aria-current=page]').focus({preventScroll:true});
  }
  if(d.metric!==undefined&&metric!==Number(d.metric)){
    metric=Number(d.metric);
    if(page==='stats'){
      const expanded=main.querySelector('[data-history]')?.getAttribute('aria-expanded')==='true';
      draw();
      if(expanded)main.querySelector('[data-history]')?.click();
    }
    else{
      const template=document.createElement('template');
      template.innerHTML=stats(state.model);
      main.querySelector('.metrics').replaceWith(template.content);
    }
    main.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
  if(d.item){
    const [kind,index]=d.item.split('-'),team=kind==='team';
    const item=(team?state.model.goals:state.model.lessons)[index];
    openBox(`<small>${e(item.name)}</small><h2>${e(team?item.goal:item.title)}</h2><p>${team?e(statuses[item.status]||item.status):
      applied(item)?'تطبيق موثّق في مخرج مقبول':'لا يوجد دليل تطبيق في هذا السجل.'}</p>
      ${team?'':'<p>الأثر على أداء القناة غير مقاس في هذا السجل.</p>'}
      <bdi>${e(team?item.id:item.artifact_id||item.event_id)}</bdi><p>${e(item.created_at)}</p>`);
  }
  if(d.study!==undefined){
    const item=state.model?.study?.items?.[Number(d.study)];
    if(item){
      openBox(`<small>${e(item.kind)} · ${e(item.owner)}</small><h2>${e(item.title)}</h2><p>${e(item.detail)}</p>
        <p class="tag">${e(item.status)}</p><p>هذه الملاحظة مسجّلة في ذاكرة الفريق ومنفصلة عن إثبات الأثر السببي.</p>
        <bdi>${e(item.id)}</bdi>${item.created_at?`<p>${e(item.created_at)}</p>`:''}`);
    }
  }
});
const send=sender(request,demo);
function revoke(){
  for(const k of Object.keys(channels))delete channels[k];
  dialog.close();dialog.querySelector('article').replaceChildren();
  state={error:'403'};draw();
}
function addChannel(){
  const m=state.model,scope=id;
  if(!m||scope==='zozo_crew'||(!demo&&!m.control?.revision))return;
  const current=()=>m===state.model&&scope===id;
  registration({openBox,dialog,e,icon,preview:demo,save:async fields=>{
    if(demo||!current())return;
    const pending=dialog.querySelector('[data-create]');
    pending.textContent='جارٍ التسجيل…';
    try{
      const t=await send(scope,m,'add_channel',fields);
      if(!current()||!pending.isConnected||!dialog.open)return;
      openBox('<h2>تم تسجيل القناة</h2><p>'+e(fields.name)+' · التشغيل متوقف</p><p>الخطوة التالية: اربط حساب يوتيوب الخاص بها.</p><a class="primary" href="'+e(connectHref(t.channel_id))+'">ربط يوتيوب</a><button data-id="'+e(t.channel_id)+'">عرض القناة</button><small>رقم الإيصال</small><p dir="ltr">'+e(t.key)+'</p>');
    }catch(err){
      if(!current())return;
      if(['401','403'].includes(err.message))return revoke();
      if(pending.isConnected&&dialog.open)openBox(empty(err.message==='409'?'القناة مسجلة من قبل، أو تغيّرت البيانات. حدّث قائمة القنوات.':'لم يصل تأكيد. راجع قائمة القنوات قبل أي محاولة أخرى.'));
    }
  }});
}
// The key goes straight from the field to the server; it is never kept in the page.
function changeKey(mode){
  const m=state.model,scope=id;
  if(!m||scope==='zozo_crew'||(!demo&&!m.control?.revision))return;
  const adding=mode==='add';
  openBox(adding?keyForm():'<h2>إيقاف مفتاح القناة</h2><p>ستعود القناة إلى إعدادات الاستوديو المشتركة.</p><p class="hint" role="status"></p><button class="primary" data-save>إيقاف المفتاح</button>');
  const save=dialog.querySelector('[data-save]'),note=dialog.querySelector('[role=status]');
  save.onclick=async()=>{
    if(save.disabled||m!==state.model||scope!==id)return;
    const input=dialog.querySelector('[name=api_key]');
    const values=adding?{api_key:input.value.trim()}:{};
    if(adding&&!/^[\w.-]{20,200}$/.test(values.api_key)){note.textContent='هذا لا يبدو مفتاحًا صحيحًا. انسخه كاملًا.';return}
    if(demo){if(input)input.value='';openBox('<h2>انتهت المعاينة</h2><p>لم يُحفظ أي شيء.</p>');return}
    save.disabled=true;note.textContent='جارٍ الاختبار والحفظ…';
    try{
      const t=await send(scope,m,adding?'add_channel_key':'remove_channel_key',values);
      if(input)input.value='';
      if(scope!==id)return;
      // Reloading closes open dialogs, so reload first and confirm on the fresh page.
      await refresh(scope);
      if(scope!==id)return;
      openBox('<h2>'+(adding?'تم حفظ المفتاح':'تم إيقاف المفتاح')+'</h2>'+(t.key_hint?'<p><bdi dir="ltr">'+e(t.key_hint)+'</bdi></p>':''));
    }catch(err){
      if(scope!==id)return;
      if(['401','403'].includes(err.message))return revoke();
      save.disabled=false;
      note.textContent=adding&&err.message==='422'?'لم يقبل Google المفتاح. تأكد منه وحاول مرة أخرى.':
        err.message==='409'?'تغيّرت بيانات القناة. حدّث الصفحة ثم حاول.':'لم يصل تأكيد. حدّث الصفحة وتأكد قبل المحاولة مرة أخرى.';
    }
  };
}
function startCommand(a){
  const m=state.model,scope=id;
  openBox(form(a,m,e));
  dialog.querySelector('[data-review]').onclick=()=>{
    const fields={};
    for(const input of dialog.querySelectorAll('[name]')){
      if(!input.reportValidity())return;
      fields[input.name]=input.value.trim();
    }
    if(a==='toggle_autopilot')fields.enabled=m.paused;
    if(fields.omega_enabled)fields.omega_enabled=fields.omega_enabled==='true';
    if(fields.split)fields.split=Number(fields.split);
    if(fields.character_bible){
      try{fields.character_bible=JSON.parse(fields.character_bible)}catch{return alert('راجع صيغة JSON')}
    }
    const note=fields.split?'المشاهد 1–'+fields.split+' ثم '+(fields.split+1)+'–'+m.control.sceneCount+' · مسودتان فقط':
      a==='remake_daily_long'?'موضوع جديد من أول المجلس، وتتصوّر وتترفع عادي. لو الحلقة القديمة على يوتيوب هتفضل مكانها.':
      a==='convert_long'?'حفظ حلقة كاملة كمسودة بدون تعديل الأصل':a==='toggle_autopilot'?(fields.enabled?'تشغيل':'إيقاف'):'';
    openBox(reviewCommand(a,m,fields,note,e));
    const confirm=dialog.querySelector('[data-confirm]');
    confirm.onclick=async()=>{
      if(confirm.disabled||m!==state.model||scope!==id)return;
      confirm.disabled=true;confirm.textContent='بانتظار الإيصال…';
      try{
        const t=await send(scope,m,a,fields);
        if(scope!==id||m!==state.model)return;
        await refresh(scope);
        if(scope===id&&state.model)openBox('<h2>إيصال مؤكّد</h2><p>'+e(actions[a][1])+' · '+e(m.name)+'</p><small>رقم الإيصال</small><p dir="ltr">'+e(t.key)+'</p><details><summary>تفاصيل الإيصال</summary><pre>'+e(JSON.stringify(t,null,2))+'</pre></details>');
      }catch(err){
        if(scope!==id||m!==state.model)return;
        if(['401','403'].includes(err.message))return revoke();
        openBox(empty(err.message==='409'?'تعارض نسخة أو طلب مكرّر. حدّث البيانات.':'لم يصل تأكيد. راجع السجل قبل أي محاولة أخرى.'));
      }
    };
  };
}
if(!demo){
 const logout=document.createElement('button');
 logout.textContent='خروج';logout.onclick=async()=>{
   try{await request('session');location.replace('/login')}catch{revoke()}
 };
 document.querySelector('.actions').append(logout);
 const check=async()=>{
   const scope=id,model=state.model;
   if(!scope||!model)return;
   try{
     const data=await request('r003-read?view=astra_channels');
     if(model===state.model&&!data.channels.some(ch=>ch.id===scope))revoke();
   }catch{if(model===state.model)revoke()}
 };
 setInterval(check,60000);
 window.addEventListener('focus',check);
}
function route(){
  const hash=location.hash.slice(1);
  return Object.hasOwn(nav,hash)?hash:'home';
}
page=route();
const linked=demo?null:oauthResult(q);
if(linked){
  if(linked.channel)id=linked.channel;
  const url=new URL(location.href);
  url.search=id?'?business_id='+encodeURIComponent(id):'';
  history.replaceState(null,'',url);
}
window.addEventListener('popstate',()=>{
  dialog.close();page=route();
  const nextId=new URLSearchParams(location.search).get('business_id')||'';
  if(!demo&&nextId!==id){
    id=nextId;metric=0;
    if(id)refresh(id);
    else {state={};draw()}
  }else if(state.model)draw();
  window.scrollTo(0,0);
});
if(q.has('tenant_id') && q.get('tenant_id')!=='p2media'){
  id=''; main.textContent='نطاق الحساب غير مدعوم.'; $('refresh').disabled=true;
} else if(id)Promise.resolve(refresh(id)).then(()=>{
  if(linked)openBox('<h2>'+e(linked.title)+'</h2><p>'+e(linked.message)+'</p>');
});
else{
  draw();
  if(linked)openBox('<h2>'+e(linked.title)+'</h2><p>'+e(linked.message)+'</p>');
}
