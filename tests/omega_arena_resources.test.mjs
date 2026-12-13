import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { qualifiedRoutes, munitoFallback, MUNITO_LIMITS } from '../functions/_omega-munito.js';
import { checkpointArena } from '../functions/_omega-arena-journal.js';

function fixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE omega_control_state(id,kill_switch_active,omega_enabled); INSERT INTO omega_control_state VALUES('global',0,1)");
  const db = {prepare(query){
    const stmt=sql.prepare(query);
    const bind=(...args)=>({first:async()=>stmt.get(...args),run:async()=>({meta:stmt.run(...args)})});
    return {...bind(),bind};
  }};
  const capability='arena_specialist_execution';
  const key='fixture';
  const profile = {day:new Date().toISOString().slice(0,10),tier:'free',paid_disabled:true,
    expires:new Date(Date.now()+60000),account_receipt:'test',commercial:true,privacy:true,
    key_sha256:createHash('sha256').update(key).digest('hex'),
    models:Object.keys(MUNITO_LIMITS).map((id,i)=>({id,capability,benchmark_receipt:'fixture',
      arabic:true,tools:true,reasoning:true,delta_vs_primary:i,arena_tokens:2000,production_tokens:1000}))};
  const env={MUNITO_API_KEY:key,MUNITO_VERIFIED_PROFILE:JSON.stringify(profile)};
  return {db,sql,profile,capability,env};
}

test('no key-only activation, tier drift, expired proof, lower quality or missing tools',async()=>{
  const {env,profile,capability}=fixture();
  assert.equal((await qualifiedRoutes(env,capability)).length,3);
  for (const change of [{tier:'paid'},{paid_disabled:false},{key_sha256:'other'},{expires:'2001-01-01'},
    {privacy:false},{commercial:false},{models:profile.models.map(m=>({...m,delta_vs_primary:-1}))},
    {models:profile.models.map(m=>({...m,tools:false}))}]) {
    assert.deepEqual(await qualifiedRoutes({...env,MUNITO_VERIFIED_PROFILE:JSON.stringify({...profile,...change})},capability),[]);
  }
  assert.deepEqual(await qualifiedRoutes({MUNITO_API_KEY:'fixture'},capability),[]);
});
test('429 advances only to qualified routes, records usage, protects trials and blocks duplicates',async()=>{
  const {db,sql,env,capability}=fixture();
  const calls=[];
  const options={employeeId:'AGT-01',capability,prompt:'اختبار',maxTokens:512,idempotencyKey:'test',
    fetchImpl:async(url,opts)=>{
      const {model,store}=JSON.parse(opts.body);
      assert.equal(store,false);
      calls.push(model);
      if(calls.length===1) return new Response('',{status:429});
      return Response.json({model,id:'id-1',usage:{prompt_tokens:7,completion_tokens:4,total_tokens:11},
        choices:[{message:{content:'اختبار'},finish_reason:'stop'}]});
    }};
  const run=props=>munitoFallback(db,env,{...options,...props},async()=> 'trace');
  assert.equal(await run({capability:'arena_unseen_trial_before'}),null);
  assert.equal((await run()).trace_id,'trace');
  assert.equal(await run(),null);
  assert.deepEqual(calls,Object.keys(MUNITO_LIMITS).reverse().slice(0,2));
  assert.equal(sql.prepare('SELECT sum(tokens) n FROM arena_munito_usage').get().n,11);
});
test('524 replay reuses receipt, rejects input drift and fences uncertain outcomes',async()=>{
  const {db}=fixture();
  let calls=0;
  const run=async()=>Response.json({ok:true,n:++calls});
  const invoke=(input)=>checkpointArena(db,'action',input,run);
  const [a,b]=await Promise.all([invoke(1),invoke(1)]);
  assert.ok([200,503].includes(b.status));
  assert.equal((await (await invoke(1)).json()).n,1);
  assert.equal((await invoke(2)).status,409);
  assert.equal(calls,1);
  await assert.rejects(checkpointArena(db,'lost',1,async()=>{throw Error('timeout')}));
  assert.equal((await checkpointArena(db,'lost',1,run)).status,503);
  assert.equal(calls,1);
});
