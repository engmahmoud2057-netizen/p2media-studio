const $=id=>document.getElementById(id);
const data=sample.snapshots;
const date=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('ar-EG-u-nu-latn',{timeZone:'UTC',day:'numeric',month:'long'});
$('channel').textContent=sample.channel;
$('title').textContent=$('subject').textContent=sample.title;
$('date').textContent='حتى '+date(data.at(-1)[0])+' '+data.at(-1)[0].slice(0,4);
const metrics=[
 ['المشاهدات','عدد مرات مشاهدة فيديوهات القناة في آخر 28 يوم. ممكن نفس الشخص يشاهد أكتر من مرة.'],
 ['المشتركون','إجمالي المشتركين في القناة في اليوم المحدد، بما فيهم المشتركين القدامى.'],
 ['ساعات المشاهدة','مجموع الوقت اللي قضاه الجمهور في مشاهدة الفيديوهات خلال آخر 28 يوم.'],
 ['متوسط المشاهدة','النسبة اللي شافها الجمهور من مدة الفيديو في المتوسط خلال آخر 28 يوم. مثلًا 50% تعني نص الفيديو.']
];
const format=(v,k)=>v.toLocaleString('en-US',{maximumFractionDigits:1})+(k===3?'%':'');
const buttons=metrics.map(([name],k)=>{
 const el=document.createElement('button');
 el.innerHTML='<span>'+name+'</span><b dir="ltr">'+format(data.at(-1)[k+1],k)+'</b>';
 el.onclick=()=>select(k);
 document.querySelector('.metrics').appendChild(el);
 return el;
});
let current=0,points=[];
const day=$('day');
day.max=data.length-1;day.value=day.max;
function select(k){
 current=k;
 buttons.forEach((el,i)=>el.setAttribute('aria-pressed',String(k===i)));
 $('meaning').textContent=metrics[k][1];
 const series=data.map(row=>row[k+1]),lo=Math.min(...series),range=Math.max(...series)-lo;
 points=series.map((v,i)=>[8+i*484/(data.length-1),range?88-74*(v-lo)/range:51]);
 const line=points.map(([x,y],i)=>i?'L'+x+','+y:'M'+x+','+y).join(' ');
 $('curve').innerHTML=`<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#7258fc" stop-opacity=".32"/><stop offset="1" stop-color="#a591ff" stop-opacity="0"/></linearGradient></defs>
 <path d="M8 18H492M8 53H492M8 88H492" stroke="#d9dbec" stroke-dasharray="4 5" fill="none"/>
 <path d="${line}V102H8Z" fill="url(#fade)"/><path d="${line}" fill="none" stroke="#6050ee" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
 <g id="mark"><path d="M0 0V90" stroke="#9688e8" stroke-dasharray="3 4"/><circle r="6" fill="#6851f4" stroke="white" stroke-width="2"/></g>`;
 read();
}
function read(){
 const i=day.valueAsNumber,[x,y]=points[i];
 $('mark').firstElementChild.setAttribute('d','M0 0V'+(100-y));
 $('mark').setAttribute('transform','translate('+x+' '+y+')');
 const info=date(data[i][0])+'  ·  '+metrics[current][0]+'  '+format(data[i][current+1],current);
 $('reading').textContent=info;day.setAttribute('aria-valuetext',info);
}
day.oninput=read;
for(const i of [0,9,18,data.length-1]){
 const label=document.createElement('bdi');label.textContent=date(data[i][0]);$('dates').appendChild(label);
}
select(0);
for(const b of document.querySelectorAll('.close'))b.onclick=()=>b.closest('dialog').close();
$('feedback').onclick=()=>{$('form').showModal();$('memo').focus()};
$('memo').oninput=()=>{
 $('copy').disabled=!$('memo').value.trim();
 $('manual').hidden=true;$('result').textContent='';
};
$('copy').onclick=async()=>{
 const message=[sample.channel,sample.title,$('memo').value.trim()].join('\n');
 try{
  await navigator.clipboard.writeText(message);
  $('result').textContent='اتنسخت. الصق الرسالة في محادثتك مع الفريق واضغط إرسال.';
  $('manual').hidden=true;
 }catch{
  $('result').textContent='النسخ التلقائي مش متاح. انسخ النص المحدد والصقه في محادثتك مع الفريق.';
  $('manual').hidden=false;$('manual').value=message;$('manual').select();
 }
};
const steps=[
 ['راجع فكرة الحلقة','اقرأ العنوان وشوف هل بيعبر عن الرسالة اللي عايز توصلها. الصورة مثال للشكل المقترح.','شوف الفكرة','episode'],
 ['شارك رأيك','اكتب التعديل المطلوب بكلماتك. انسخ الرسالة وابعتها في محادثتك مع الفريق.','اكتب ملاحظة','feedback'],
 ['افهم أرقامك','اختار أي رقم عشان تشوف معناه وتغيّره مع الوقت. اسحب على الرسم أو استخدم الأسهم بعد اختياره.','شوف الأداء','performance']
];
let step=0;
function guide(i){
 step=i;
 $('number').textContent='خطوة '+(i+1)+' من '+steps.length;
 $('guideTitle').textContent=steps[i][0];$('explain').textContent=steps[i][1];
 $('go').textContent=steps[i][2];$('next').textContent=i===steps.length-1?'إنهاء':'التالي';
 if(!$('guide').open)$('guide').showModal();
}
$('tour').onclick=()=>guide(0);
$('next').onclick=()=>step===steps.length-1?$('guide').close():guide(step+1);
$('go').onclick=()=>{
 $('guide').close();
 const target=$(steps[step][3]);
 if(target===$('feedback'))return target.click();
 target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
 target.classList.add('spot');
 setTimeout(()=>target.classList.remove('spot'),2300);
};
