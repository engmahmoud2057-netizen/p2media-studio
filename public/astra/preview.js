import {digest} from './model.js';
export function preview(id,generation) {
  const scope=['p2media',id], paused=id!=='tamanina_space';
  const samples=[12200,13400,13130,14500,14880,14522,14518,15800,16180,16302,17150,19000,18920,18560,19685,20411,21130,20950,21460,22108,21345,21144,21120,23010,24340,24580,24130,24860];
  const history=samples.map((views_28d,i)=>({snapshot_date:'2026-12-'+String(i+1).padStart(2,'0'),views_28d,
    subscribers:1014+10*i,watch_hours_28d:294+i*4,avg_pct_viewed:41+i*0.6})).reverse();
  return {contract_version:'2.0.0-draft.1',contract_digest:digest,requested_scope:scope,
    request_generation:generation,availability:'ready',freshness:{status:'fresh'},
    snapshot:{scope,paused,effect:'not_attempted',reason:'HOLD_FOR_PRODUCTION_RELEASE'},
    astra:{version:1,linked:true,geminiKey:null,teamPlan:paused?null:{date:'2026-12-28',items:[
        {label:'المشكلة',owner:'خالد',text:'البداية هادئة؛ المشاهد يمرّ قبل أن تظهر الفكرة.'},
        {label:'نوقف',owner:'سلمى',text:'المقدمات التي تبدأ بشرح عام.'},
        {label:'نجرّب',owner:'سلمى',text:'سؤال قصير على الشاشة في أول ثانية.'}]},name:paused?'عائلة زوزو':'مساحة طمأنينة',history:paused?[]:history,
      episode:paused?null:'حين يهدأ قلبك قبل أن تتغيّر الظروف',
      goals:paused?[]:[
        ['نور','كتابة افتتاحية الحلقة القادمة','COMPLETED'],
        ['يارا','تجهيز المشاهد البصرية للحلقة','IN_PROGRESS'],
        ['هاجر','مراجعة النص ومصادر الاقتباسات','PENDING'],
        ['آدم','مراجعة عنوان الحلقة ووصفها','PENDING'],
        ['ليلى','فحص وضوح الصوت والترجمة','PENDING']
      ].map(([name,goal,status],i)=>({name,goal,status,id:'DEMO-'+i,created_at:'2026-12-28',
        note:i<2?{kind:'fix',text:i?'المشهد الأول يحتاج حركة أوضح.':'المقدمة طويلة قبل الفكرة.',date:'2026-12-28'}:null})),
      lessons:paused?[]:[
        {name:'نور',title:'ابدأ بموقف يومي قبل طرح الفكرة',event_type:'VERIFIED_APPLIED',artifact_id:'DEMO-1'},
        {name:'يارا',title:'اترك مساحة للترجمة أسفل الكادر',event_type:'CITED'},
        {name:'آدم',title:'استخدم سؤالًا واحدًا في العنوان',event_type:'CITED'}
      ],
      council:paused?null:{
        meeting_id:'CMTG-DEMO',meeting_date:'2026-12-28',meeting_time_cairo:'02:15',approved:false,
        summary:'اختار الفريق زاويتين إنسانيتين بعيدتين عن التكرار بناءً على أداء آخر 28 يومًا (بيانات تجريبية).',
        primary:{topic:'حين يهدأ قلبك قبل أن تتغيّر الظروف',why:'تجمع بين الهوك الإنساني القصير والتباين البصري العالي.',owner:'كريم',next_action:'كتابة سيناريو 90 ثانية',acceptance:'احتفاظ أعلى من 48%'},
        secondary:{topic:'ثانيتين صمت قبل الرد',why:'اختبار صيغة قصيرة بسؤال مفتوح للجمهور.',owner:'يارا',next_action:'غلاف بتباين عالٍ بدون زحام بصري',acceptance:'CTR أعلى من 4.5%'},
        rejected:[{topic:'موضوع مكرّر من الشتاء',reason:'تكرّر خلال آخر 14 يومًا.'}],
        dissent:'اقترح خالد تقصير المقدمة لتبدأ مباشرة من الموقف.',
        stages:[
          {key:'council',label:'المجلس (02:15)',state:'done',detail:'انعقد'},
          {key:'deliberation',label:'مداولات الفريق',state:'active',detail:'1/5'},
          {key:'decision',label:'الاعتماد والمراجعة',state:'hold',detail:'قيد المراجعة'},
          {key:'render',label:'تجهيز الفيديو',state:'waiting',detail:'لم يبدأ'},
          {key:'publish',label:'النشر على يوتيوب',state:'waiting',detail:'بانتظار النشر'}
        ],
        evidence:{subscribers:1284,avg_pct_viewed:55.2,ctr_percent:4.6,comments:12,memories_reviewed:11,memories_pool:47,youtube_trends_count:8}
      },
      competitors:paused?[]:[
        {kind:'تحليل المنافسين',title:'الهوك القصير في أول ثانيتين يرفع الاحتفاظ',takeaway:'تجنّب المقدمات الطويلة والبدء بمشهد يومي مباشر.',metric:'عيّنة تجريبية',owner:'مروان'}
      ],
      study:paused?{counts:{memories:0,synapse:0,discoveries:0,experiments:0},items:[]}:{
        counts:{memories:12,synapse:24,discoveries:4,experiments:3},
        items:[{id:'STD-1',kind:'درس فردي',status:'مسجّل للقياس',owner:'سلمى',title:'لا نحكم على حلقة قبل مرور 24–72 ساعة من النشر.',detail:'عينة تجريبية للتوضيح.',created_at:'2026-12-28'}]
      },
      episodes:paused?[]:[
        {id:'EP-DEMO-1',title:'حين يهدأ قلبك قبل أن تتغيّر الظروف',format:'شورت',status_label:'جاهزة للرندر',tone:'blue',ypp_score:98,youtube_url:null,created_at:'2026-12-28'}
      ],
      health:paused?null:{sandbase:{label:'سليم',tone:'green'},gemini:{label:'سليم',tone:'green'},emergency_spent_usd:0,emergency_cap_usd:0.20},
      intelligence:paused?null:{
        maturity_pct:64,sensors_pct:100,virality_pct:58,learning_pct:35,
        metrics:{avg_stayed_to_watch_pct:41.2,avg_completion_pct:51.4,shorts_measured:12,pure_human_comments:19,self_comments_filtered:14,validated_experiences:3,candidate_experiences:24,playbooks_count:1,active_memories:28,discoveries_count:6},
        layers_summary:{active_daily:8,maturing:4,total:12,label_ar:'8 من 12 طبقة تعمل يومياً · 4 طبقات في مرحلة التراكم'},
        or_readiness:{ready:false,measured_episodes:14,target_episodes:50,progress_pct:28,status_ar:'قيد تجميع البيانات (14/50 حلقة ناضجة قبل تفعيل بحوث العمليات)',next_unlock_ar:'تفعيل توزيع المحاور والمحركات رياضياً (Thompson Sampling) وجدولة الكوتا المجانية بأعلى عائد.'},
        top_lessons:[
          {title:'افتتاحية التناقض في أول ثانية ترفع البقاء في Shorts Feed.',status_label:'مثبت بالأرقام',tone:'green',owner:'نور',times_applied:4},
          {title:'توظيف الصلاة على النبي ﷺ بذكاء داخل القصة يحفظ ذروة الإكمال.',status_label:'قيد الاختبار',tone:'blue',owner:'فارس',times_applied:2}
        ],
        khalid_quote_ar:'أول ثانيتين في آخر حلقاتنا محتاجة صدمة فضول أسرع وإيقاع مشدود.',
        salma_quote_ar:'القصص اليومية الملموسة حققت أعلى إكمال مقارنة بالأسئلة التقليدية البطيئة.'
      }}};
}
