// Public synthetic probes only. Never modify a profile, an employee, or a provider account.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { providers,freeCatalog } from '../functions/_omega-free-providers.js';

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
  const prompt='الرمز الأول '+tag+'\n'+('بيانات تجريبية عامة. '.repeat(blocks))+'\n'+question;
  const started=Date.now();
  const res=await fetch(providers[provider].base+'/chat/completions',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',
      ...(provider==='orcarouter'?{'X-OrcaRouter-Include-Cost':'true'}:{})},
    body:JSON.stringify({model,messages:[{role:'user',content:prompt}],tools:[tool],stream:false,max_tokens:1024})});
  const body=await res.json();
  if (!res.ok) return {status:res.status,prompt_cap:body.error?.metadata?.reason==='err_free_prompt_cap'};
  const u=body.usage;
  const prices=[body.cost,body.cost_usd,u?.cost_usd,u?.cost].filter(v=>v!==undefined);
  if (body.model!==model || !body.id || !u?.total_tokens || (provider==='orcarouter' && u.cost_usd===undefined)
      || !prices.every(n=>/^0(?:\.0+)?$/.test(String(n)))) throw Error('unverified');
  const calls=body.choices?.[0]?.message?.tool_calls;
  const fn=calls?.[0]?.function;
  let args;
  try { args=JSON.parse(fn.arguments); } catch {}
  const tools=!!args && calls.length===1 && fn.name==='record_result';
  return {status:res.status,receipt_hash:createHash('sha256').update(body.id).digest('hex'),
    elapsed_ms:Date.now()-started,input_tokens:u.prompt_tokens,total_tokens:u.total_tokens,
    cost_evidence:prices.length?'reported_zero':'zero_rate_card',zdr_header:res.headers.get('x-orca-zdr')==='active',
    tools,reasoning:tools && args.value===27,arabic:tools && args.word==='كتب',context:tools && args.tag===tag};
}
const live=process.argv.includes('--live');
for (const [provider,spec] of Object.entries(providers)) {
  const models=await freeCatalog(provider).catch(()=>null);
  const key=live && models?.length && provider!=='runcrate' ? secret(spec.key) : '';
  console.log(JSON.stringify({provider,zero_price_ids:models,live:!!key,
    state:provider==='runcrate'?'RENEWAL_AND_BILLING_PROOF_REQUIRED':!key?'NO_LIVE_PROBE':'SYNTHETIC_ONLY'}));
  if (!key) continue;
  for (const model of models) {
    for (const blocks of [0,384]) {
      const result=await probe(provider,model,key,blocks).catch(()=>({status:'UNCERTAIN'}));
      console.log(JSON.stringify({provider,model,blocks,...result}));
      if (result.status==='UNCERTAIN' || result.status===429 || result.status===401) process.exit(2);
      if (!result.tools || !result.reasoning || !result.arabic || !result.context) break;
    }
  }
}
