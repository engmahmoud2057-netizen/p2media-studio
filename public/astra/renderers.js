import {actions} from './commands.js';
const labels={enabled:'التشغيل التلقائي',name:'اسم القناة',id:'معرّف القناة الجديدة',handle:'اسم المستخدم',youtube_channel_id:'معرّف يوتيوب',
 character_bible:'دليل الشخصيات كاملًا بصيغة JSON مع channel_slug',founder_approval_ref:'مرجع موافقة المؤسس',
 omega_enabled:'تفعيل التشغيل',operating_mode:'الوضع',replay_of_meeting_id:'معرّف الاجتماع',workday_id:'معرّف الوردية',
 next_state:'الحالة المطلوبة',split:'آخر مشهد في الجزء الأول'};
const options={omega_enabled:['false','true'],next_state:['CANCELLED','QUALITY_REJECTED'],operating_mode:['SHADOW','LEGACY','LIVE_CANARY']};
export function form(a,m,e){
 const [,label,...fields]=actions[a];
 return '<h2>'+label+'</h2><p>'+e(m.name)+(m.control.episode_id?' · '+e(m.control.episode_id):'')+'</p>'+
 fields.map(k=>'<label>'+labels[k]+(options[k]?'<select name="'+k+'">'+options[k].map(v=>'<option>'+v+'</option>').join('')+'</select>':
 k==='character_bible'?'<textarea name="character_bible" required></textarea>':
 '<input required name="'+k+'" '+(k==='split'?'type="number" min="1" max="'+(m.control.sceneCount-1)+'"':'')+'>')+'</label>').join('')+
 '<button class="row" data-review>معاينة الأمر</button>';
}
export function reviewCommand(a,m,fields,note,e){
 const rows=Object.entries(fields).map(([key,value])=>{
   const text=typeof value==='boolean'?(value?'تشغيل':'إيقاف'):value;
   return '<div class="pair"><small>'+e(labels[key]||key)+'</small>'+(typeof value==='object'?'<pre>'+e(JSON.stringify(value,null,2))+'</pre>':'<bdi>'+e(text)+'</bdi>')+'</div>';
 }).join('');
 const company=actions[a][0]==='omega-control'&&a!=='replay_morning_council';
 const scope=company?'الشركة كلها':m.name;
 return '<div class="register"><small>مراجعة قبل التنفيذ</small><h2>'+e(actions[a][1])+'</h2><p>'+e(scope)+'</p>'+
   (actions[a][0]==='episodes'&&m.episode?'<b>'+e(m.episode)+'</b>':'')+
   (note&&a!=='toggle_autopilot'?'<p>'+e(note)+'</p>':'')+rows+
   '<button data-confirm>تأكيد التنفيذ</button></div>';
}
export function evidence(m,e){
 const states={REMEDIATION_DISPATCHED:'أُرسلت جولة إصلاح',HOLD_REMEDIATION_ZERO_PROGRESS:'لا يوجد تقدّم',HOLD_REMEDIATION_EXHAUSTED:'استُنفدت الجولات'};
 const notes=(m.holds||[]).map(h=>'<p>'+e(states[h.stop||h.status]||h.status)+' · '+e(h.rounds)+'/2 <bdi>'+e(h.held)+' → '+e(h.revision||'—')+'</bdi></p>').join('');
 const routes=(m.routes||[]).map(v=>'<p>'+e(v==='REROUTE_TO_REAL_STOCK'?'توجيه للقطات حقيقية':'إعادة صياغة رمزية')+' · <bdi>'+e(v)+'</bdi></p>').join('');
 return '<section><details><summary>أدلة الإصلاح والإخراج</summary>'+(notes+routes||'لا توجد إيصالات متاحة')+'</details></section>';
}
export function controls(m,id){
 const visible=Object.entries(actions).filter(([a,[r]])=>{
   if(r==='omega-control'&&a!=='replay_morning_council'&&!m.control.global)return false;
   if((m.paused||id==='zozo_crew')&&!['sync_youtube_stats','toggle_autopilot','audit_ypp','emergency_kill_switch'].includes(a))return false;
   if(a==='toggle_autopilot'&&id==='zozo_crew'&&m.paused)return false;
   if(a==='convert_long')return m.formatHold;
   if(a==='clip_long_to_shorts')return (m.formatHold||m.control.format==='long')&&m.control.sceneCount>1;
   if(a==='remake_daily_long')return id==='tamanina_space';
   if(a==='release_from_completed_workday')return id==='tamanina_space';
   return r!=='episodes'||m.control.episode_id;
 });
 const buckets=[
   ['الإنتاج والحلقات',a=>['episodes'].includes(actions[a][0])||a==='release_from_completed_workday'],
   ['المجلس والوردية',a=>['telegram','omega-control'].includes(actions[a][0])&&!['emergency_kill_switch','set_operating_mode','reconcile_control_state'].includes(a)],
   ['القناة والطوارئ',a=>['channels'].includes(actions[a][0])||['emergency_kill_switch','set_operating_mode','reconcile_control_state'].includes(a)],
 ];
 const danger=new Set(['emergency_kill_switch','transition_state']);
 const html=buckets.map(([title,match])=>{
   const list=visible.filter(([a])=>match(a));
   if(!list.length)return '';
   return '<h3 class="cmd-group">'+title+'</h3>'+list.map(([a,[,name]])=>'<button class="row'+(danger.has(a)?' danger':'')+'" data-act="'+a+'">'+name+'</button>').join('');
 }).join('');
 return '<section><details><summary>أوامر التحكم</summary>'+html+'</details></section>';
}
