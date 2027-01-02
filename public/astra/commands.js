export const actions={
 toggle_autopilot:['channels','تغيير التشغيل التلقائي'],
 sync_youtube_stats:['channels','مزامنة يوتيوب'],
 add_channel:['channels','إضافة قناة متوقفة','name','handle','youtube_channel_id','niche_ar','default_dialect'],
 update_character_bible:['channels','تحديث دليل الشخصيات','character_bible'],
 emergency_kill_switch:['omega-control','إيقاف طارئ للشركة كلها'],
 reconcile_control_state:['omega-control','تسوية تشغيل الشركة','founder_approval_ref','omega_enabled'],
 set_operating_mode:['omega-control','تغيير وضع الشركة','founder_approval_ref','operating_mode'],
 replay_morning_council:['omega-control','إعادة اجتماع سابق','replay_of_meeting_id'],
 meeting:['meeting','عقد اجتماع'],
 add_channel_key:['resource-manager','حفظ مفتاح Gemini للقناة','api_key'],
 remove_channel_key:['resource-manager','إيقاف مفتاح القناة'],
 release_from_completed_workday:['episodes','بدء الإنتاج من وردية مكتملة','workday_id'],
 remake_daily_long:['episodes','إعادة حلقة النهارده الطويلة من أول المجلس'],
 remediate_blocked:['episodes','إصلاح الحلقة الموقوفة'],
 clip_long_to_shorts:['episodes','تقسيم إلى مسودتي شورت','split'],
 convert_long:['episodes','إنشاء مسودة حلقة كاملة'],
 ctr_rescue:['episodes','تحسين نسبة النقر'],
 audit_ypp:['episodes','فحص أهلية الربح'],
 transition_state:['episodes','تغيير حالة الحلقة','next_state']
};
export function sender(post,demo){
 let busy=false;
 return async (id,m,a,values)=>{
   if(demo||busy||!m?.control?.revision||!Object.hasOwn(actions,a))throw Error('BLOCKED');
   busy=true;
   try{
     const key=crypto.randomUUID();
     const payload={...values,action:a,tenant_id:'p2media',business_id:id,confirm:true,
       revision:m.control.revision,episode_id:m.control.episode_id,idempotency_key:key};
     const r=await post(actions[a][0],payload);
     const t=r?.receipt;
     if(r?.code!=='CONFIRMED'||t?.key!==key||t.action!==a||t.business_id!==id||t.revision!==payload.revision)throw Error('UNKNOWN');
     return t;
   } finally{busy=false}
 };
}
