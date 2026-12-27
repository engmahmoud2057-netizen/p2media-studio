import {validate} from './model.js';
export function reader(load,show) {
  let current=0, inflight;
  return async id=>{
    const generation=++current;
    inflight?.abort();
    inflight=new AbortController();
    const controller=inflight;
    const timer=setTimeout(()=>controller.abort(),15000);
    show({loading:true});
    try {
      const data=await load(id,generation,inflight.signal);
      if (current===generation) show({model:validate(data,id,generation)});
    } catch(e) {
      if (current===generation) show({error:e.message||'READ_ERROR'});
    } finally { clearTimeout(timer); }
  };
}
