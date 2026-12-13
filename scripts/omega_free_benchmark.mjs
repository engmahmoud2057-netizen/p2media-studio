// Public synthetic probes only. Never modify a profile, an employee, or a provider account.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { providers,freeCatalog,verifiedAccounts } from '../functions/_omega-free-providers.js';

function secret(name) {
  if (process.env[name]) return process.env[name];
  if (process.platform==='darwin') {
    try { return execFileSync('/usr/bin/security',['find-generic-password','-s',name,'-w'],
      {encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); } catch {}
  }
  return '';
}
const tool={type:'function',function:{name:'record_result',description:'Record an answer without external effects.',
  parameters:{type:'object',properties:{value:{type:'integer'},word:{type:'string'},tag:{type:'string'}},
    required:['value','word','tag'],additionalProperties:false}}};
const tag='N42Q';
const question='استدع أداة record_result مرة واحدة. لديك خمس علب في كل منها سبع كرات. أعطيت صديقك ربع الكرات بعد إضافة كرة. ضع العدد المتبقي في value وجمع تكسير كلمة كتاب في word والرمز الأول في tag.';
async function probe(provider,model,key,blocks) {
  const challenge=blocks ? 'استدع أداة record_result مرة واحدة. في صندوق ٣ كرات حمراء و٤ زرقاء و٥ بيضاء. ما أقل عدد تسحبه دون نظر لتضمن ثلاث كرات من لون واحد وكرة من كل لون؟ ضع العدد في value وجمع تكسير قلم في word والرمز الأول في tag.' : question;
  const prompt='الرمز الأول '+tag+'\n'+('بيانات تجريبية عامة. '.repeat(blocks))+'\n'+challenge;
  const started=Date.now();
  const res=await fetch(providers[provider].base+'/chat/completions',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
      ...(provider==='orcarouter'?{'X-OrcaRouter-Include-Cost':'true'}:{})},
    body:JSON.stringify({model,messages:[{role:'user',content:prompt}],tools:[tool],stream:false,max_tokens:1024})});
  const limits=Object.fromEntries([...res.headers].filter(([k,v])=>
    /^(?:x-)?ratelimit-(?:limit|remaining|reset)(?:-(?:requests|tokens|day|minute))?$|^retry-after$/.test(k)
    && /^[0-9. T:Zdhms+-]{1,40}$/.test(v)));
  const body=await res.json();
  if (!res.ok) return {status:res.status,limits,prompt_cap:body.error?.metadata?.reason==='err_free_prompt_cap'};
  const u=body.usage;
  const prices=[body.cost,body.cost_usd,u?.cost_usd,u?.cost].filter(v=>v!==undefined);
  if (body.model!==model || !body.id || !u?.total_tokens || (provider==='orcarouter' && u.cost_usd===undefined)
      || !prices.every(n=>/^0(?:\.0+)?$/.test(String(n)))) throw Error('unverified');
  const calls=body.choices?.[0]?.message?.tool_calls;
  const fn=calls?.[0]?.function;
  let args;
  try { args=JSON.parse(fn.arguments); } catch {}
  const tools=!!args && Object.keys(args).sort().join(',')==='tag,value,word' && calls.length===1 && fn.name==='record_result';
  return {status:res.status,limits,receipt_hash:createHash('sha256').update(body.id).digest('hex'),
    elapsed_ms:Date.now()-started,input_tokens:u.prompt_tokens,total_tokens:u.total_tokens,
    cost_evidence:prices.length?'reported_zero':'zero_rate_card',zdr_header:res.headers.get('x-orca-zdr')==='active',
    tools,reasoning:tools && args.value===(blocks?10:27),arabic:tools && args.word===(blocks?'أقلام':'كتب'),context:tools && args.tag===tag};
}
const live=process.argv.includes('--live');
for (const [provider,spec] of Object.entries(providers)) {
  const models=await freeCatalog(provider).catch(()=>null);
  const key=live && models?.length ? secret(spec.key) : '';
  const accounts=key ? await verifiedAccounts({...process.env,[spec.key]:key}) : [];
  const p=accounts.find(a=>a.provider===provider)?.p;
  // Dedicated synthetic account only. One local claim per key/window, even on timeout.
  const permitted=p?.probe_only===true && p.remaining_requests-p.production_requests>=models.length*2 &&
    p.remaining_tokens-p.production_tokens>=models.length*2*24000;
  console.log(JSON.stringify({provider,zero_price_ids:models,live:!!permitted,
    state:!models?.length?'NO_VERIFIED_ZERO_PRICE':!permitted?'ACCOUNT_PROOF_REQUIRED':'SYNTHETIC_ONLY'}));
  if (!permitted) continue;
  const claim=createHash('sha256').update(p.key_sha256+'|'+p.window).digest('hex');
  writeFileSync('.omega-probe-'+claim,provider,{flag:'wx',mode:0o600});
  for (const model of models) {
    for (const blocks of [0,384]) {
      if (!(await freeCatalog(provider)).includes(model) || Date.parse(p.expires)<=Date.now()) process.exit(2);
      const result=await probe(provider,model,key,blocks).catch(()=>({status:'UNCERTAIN'}));
      console.log(JSON.stringify({provider,model,blocks,...result}));
      if (result.status!==200 || (provider==='orcarouter' && !result.zdr_header)) process.exit(2);
      if (!result.tools || !result.reasoning || !result.arabic || !result.context) break;
    }
  }
}
