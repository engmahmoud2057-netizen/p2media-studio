import test from 'node:test';
import assert from 'node:assert/strict';
import {formatMinutes} from '../functions/_council-minutes.js';
import {chunkTelegramText} from '../functions/_omega-telegram-acceptance-report.js';
import {buildSandBaseTextPayload,withSandBaseBackoff} from '../functions/_omega-dual-intelligence.js';
import {workdayError} from '../functions/_omega-public-workday.js';

test('held minutes preserve zero, missing evidence, role vs participation and split without loss',()=>{
  const text=formatMinutes({decision_json:JSON.stringify({source:{comments:0},studio_state:'HOLD_FOR_PRODUCTION_RELEASE',
    production_plan_approved:false,today_primary_slot:{owner_role_id:'AGT-10'},today_secondary_slot:null})});
  for(const field of ['HOLD_FOR_PRODUCTION_RELEASE','العدد 0','غير مسجل','لم تُستخدم','approved=false']) assert.ok(text.includes(field));
  assert.doesNotMatch(text,/undefined|null/);
  const chunks=chunkTelegramText(Array(8).fill(text).join('\n'));
  assert.ok(chunks.length>1 && chunks.every(c=>c.length<=3900));
  assert.equal(chunks.join(' ').split('HOLD_FOR_PRODUCTION_RELEASE').length,9);
});
test('SandBase text payload is allowlisted',()=>{
  const messages=[{role:'user',content:'sample'}];
  assert.deepEqual(buildSandBaseTextPayload({model:'m',messages,effort:'medium',jsonMode:true,tools:null,temperature:1,max_tokens:null}),
    {model:'m',messages,reasoning_effort:'high',response_format:{type:'json_object'}});
  assert.equal(workdayError({status:null,trace_id:'bad trace'},'worker').status,'WORKDAY_OUTCOME_UNVERIFIED');
});
test('two quick retries for confirmed 503 only',async()=>{
  for(const status of [503,400,504]){
    const waits=[],busy=[];
    const result=await withSandBaseBackoff(async()=>({llm_calls:1,status:'DUAL_PROVIDERS_UNAVAILABLE',
      deepseek_failure:{status,error_code:'SANDBASE_HTTP_'+status}}),last=>busy.push(last),ms=>waits.push(ms));
    assert.equal(result.llm_calls,status===503?3:1);
    assert.deepEqual(busy,status===503?[false,false,true]:[]);
    if(status===503) assert.ok(waits[0]<waits[1]);
  }
});

test('backup exhaustion opens breaker once and never bypasses quota or uncertain outcomes',async()=>{
  for(const status of [400,429,503,504]){
    const keys=[],breakers=[];
    const result=await withSandBaseBackoff(async(n,backup)=>{
      keys.push(backup);
      return {llm_calls:1,status:'DUAL_PROVIDERS_UNAVAILABLE',deepseek_failure:{status,error_code:'SANDBASE_HTTP_'+status}};
    },stop=>breakers.push(stop),async()=>{},true);
    assert.deepEqual(keys,status===503?[false,false,false,true]:[false]);
    assert.equal(result.llm_calls,keys.length);
    assert.deepEqual(breakers,status===503?[false,false,false,true]:[]);
  }
});

test('backup insufficient credit defers the original task without reporting success',async()=>{
  const circuit=[];
  const out=await withSandBaseBackoff(async(n,backup)=>{
    const status=backup?402:503;
    return {ok:false,llm_calls:1,status:'DUAL_PROVIDERS_UNAVAILABLE',trace_id:'trace'+n,
      deepseek_failure:{status,error_code:'SANDBASE_HTTP_'+status}};
  },last=>circuit.push(last),async()=>{},true);
  assert.equal(out.backup_rejection,'SANDBASE_HTTP_402');
  assert.equal(out.deepseek_failure.status,503);
  assert.equal(out.ok,false);
  assert.equal(out.trace_id,'trace2');
  assert.equal(out.llm_calls,4);
  assert.equal(circuit.at(-1),true);
});
