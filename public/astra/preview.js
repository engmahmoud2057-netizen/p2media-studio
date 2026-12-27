import {digest} from './model.js';
export function preview(id,generation) {
  const scope=['p2media',id], paused=id!=='tamanina_space';
  const samples=[12200,13400,13130,14500,14880,14522,14518,15800,16180,16302,17150,19000,18920,18560,19685,20411,21130,20950,21460,22108,21345,21144,21120,23010,24340,24580,24130,24860];
  const history=samples.map((views_28d,i)=>({snapshot_date:'2026-12-'+String(i+1).padStart(2,'0'),views_28d,
    subscribers:1014+10*i,watch_hours_28d:294+i*4,avg_pct_viewed:41+i*0.6})).reverse();
  return {contract_version:'2.0.0-draft.1',contract_digest:digest,requested_scope:scope,
    request_generation:generation,availability:'ready',freshness:{status:'fresh'},
    snapshot:{scope,paused,effect:'not_attempted',reason:'HOLD_FOR_PRODUCTION_RELEASE'},
    astra:{version:1,name:paused?'عائلة زوزو':'مساحة طمأنينة',history:paused?[]:history,
      episode:paused?null:'حين يهدأ قلبك قبل أن تتغيّر الظروف',
      goals:paused?[]:[
        ['نور','كتابة افتتاحية الحلقة القادمة','COMPLETED'],
        ['يارا','تجهيز المشاهد البصرية للحلقة','IN_PROGRESS'],
        ['هاجر','مراجعة النص ومصادر الاقتباسات','PENDING'],
        ['آدم','مراجعة عنوان الحلقة ووصفها','PENDING'],
        ['ليلى','فحص وضوح الصوت والترجمة','PENDING']
      ].map(([name,goal,status],i)=>({name,goal,status,id:'DEMO-'+i,created_at:'2026-12-28'})),
      lessons:paused?[]:[
        {name:'نور',title:'ابدأ بموقف يومي قبل طرح الفكرة',event_type:'VERIFIED_APPLIED',artifact_id:'DEMO-1'},
        {name:'يارا',title:'اترك مساحة للترجمة أسفل الكادر',event_type:'CITED'},
        {name:'آدم',title:'استخدم سؤالًا واحدًا في العنوان',event_type:'CITED'}
      ]}};
}
