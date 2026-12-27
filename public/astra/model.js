export const digest = '74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051';

export function validate(data,id,generation,tenant='p2media') {
  const match = scope => Array.isArray(scope) && scope.length===2 &&
    Boolean(tenant && id) && scope[0]===tenant && scope[1]===id;
  const s=data?.snapshot;
  if (data?.contract_version!=='2.0.0-draft.1' || data.contract_digest!==digest ||
      data.request_generation!==generation || !match(data.requested_scope) ||
      !match(s?.scope) || !['ready','empty','partial','stale'].includes(data.availability) ||
      data.astra?.version!==1 || typeof s.paused!=='boolean') throw Error('INCOMPATIBLE');
  const panels={...data.astra};
  for (const key of ['history','goals','lessons']) {
    const list=data.astra[key];
    if (list!==null && (!Array.isArray(list)||list.some(v=>!v||typeof v!=='object'))) panels[key]=null;
  }
  const r=s.receipt;
  const evidence=r?.verified===true &&
    typeof r.id==='string' && r.id.trim()!=='' && match(r.scope) && !!s.revision?.entity_revision &&
    r.revision===s.revision.entity_revision;
  const published=evidence && s.effect==='publish_confirmed' && r.operation==='publish';
  const rendered=evidence && s.effect==='render_confirmed' && r.operation==='render';
  const status=published?'نُشرت على يوتيوب':s.effect==='publish_unknown' || s.effect==='publish_confirmed'?
    'النشر قيد التحقق':data.astra.formatHold===true?'بانتظار اختيار الصيغة':String(s.reason).startsWith('HOLD_FOR_PRODUCTION_RELEASE')?'بانتظار قرار الإنتاج':
    rendered?'تم الرندر':s.effect==='render_pending'?'بانتظار الرندر':'لا يوجد إثبات نشر';
  return {...panels,paused:s.paused,status,proof:published?r.id:null,
    stale:data.availability==='stale'||data.freshness?.status!=='fresh',partial:data.availability==='partial'};
}
export async function readLive(id,generation,signal) {
  const url=new URL('/api/r003-read',location.origin);
  url.search=new URLSearchParams({tenant_id:'p2media',business_id:id,generation,view:'astra'});
  const res=await fetch(url,{signal,cache:'no-store',credentials:'same-origin',redirect:'error',headers:{'X-P2Media-Dashboard':'1'}});
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
export async function request(route,values){
 const method=route==='session'?'DELETE':values?'POST':'GET';
 if(method!=='GET'&&new URLSearchParams(location.search).has('demo'))throw Error('BLOCKED');
 const headers={'X-P2media-Dashboard':'1','X-Astra':'1'};
 const init={method,redirect:'error',cache:'no-store',credentials:'same-origin',headers};
 if(method==='POST'&&values!==undefined){
   headers['Content-Type']='application/json';
   init.body=JSON.stringify(values);
 }
 const result=await fetch('/api/'+route,init);
 if(!result.ok)throw Error(String(result.status));
 return result.status===204?null:result.json();
}
