import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { qualifiedRoutes, freeProviderFallback, providers } from '../functions/_omega-free-providers.js';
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
  const profile = {window:'account-window',renewable:true,auto_recharge:false,reset_at:new Date(Date.now()+120000),
    remaining_tokens:3000,production_tokens:1000,remaining_requests:3,production_requests:1,day:new Date().toISOString().slice(0,10),tier:'free',paid_disabled:true,
    expires:new Date(Date.now()+60000),account_receipt:'test',commercial:true,privacy:true,
    key_sha256:createHash('sha256').update(key).digest('hex'),
    models:[...providers.orcarouter.models].map((id,i)=>({id,capability,benchmark_receipt:'fixture',
      arabic:true,tools:true,reasoning:true,delta_vs_primary:i,context_tokens:4096}))};
  const env={ORCAROUTER_API_KEY:key,OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({orcarouter:profile})};
  return {db,sql,profile,capability,env};
}

test('no key-only activation, tier drift, expired proof, lower quality or missing tools',async()=>{
  const {env,profile,capability}=fixture();
  assert.equal((await qualifiedRoutes(env,capability)).length,4);
  for (const change of [{renewable:false},{auto_recharge:true},{remaining_requests:1},{tier:'paid'},{paid_disabled:false},{key_sha256:'other'},{expires:'2001-01-01'},
    {privacy:false},{commercial:false},{models:profile.models.map(m=>({...m,delta_vs_primary:-1}))},
    {models:profile.models.map(m=>({...m,tools:false}))}]) {
    assert.deepEqual(await qualifiedRoutes({...env,OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({orcarouter:{...profile,...change}})},capability),[]);
  }
  assert.deepEqual(await qualifiedRoutes({ORCAROUTER_API_KEY:'fixture'},capability),[]);
});
test('429 advances only to qualified routes, records usage, protects trials and blocks duplicates',async()=>{
  const {db,sql,env,capability}=fixture();
  const calls=[];
  const options={employeeId:'AGT-01',capability,prompt:'اختبار',maxTokens:512,idempotencyKey:'test',
    fetchImpl:async(url,opts)=>{
      if(url.endsWith('/models')) {
        assert.equal(opts.headers,undefined);
        return Response.json({data:providers.orcarouter.models.map(id=>({id,pricing:{request:'0.000'}}))});
      }
      const {model,models,route}=JSON.parse(opts.body);
      assert.equal(models,undefined);
      assert.equal(route,undefined);
      assert.equal(opts.redirect,'error');
      calls.push(model);
      if(calls.length===1) return new Response('',{status:429});
      return Response.json({model,id:'id-1',usage:{cost_usd:0,prompt_tokens:7,completion_tokens:4,total_tokens:11},
        choices:[{message:{content:'اختبار'},finish_reason:'stop'}]});
    }};
  const run=props=>freeProviderFallback(db,env,{...options,...props},async()=> 'trace');
  assert.equal(await run({capability:'arena_unseen_trial_before'}),null);
  assert.equal((await run()).trace_id,'trace');
  assert.equal(await run(),null);
  assert.equal(await run({idempotencyKey:"other"}),null);
  assert.deepEqual(calls,[...providers.orcarouter.models].reverse().slice(0,2));
  assert.equal(sql.prepare('SELECT sum(tokens) n FROM arena_free_usage').get().n,11);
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

test('paid IDs, unknown prices and mixed pricing never reach inference',async()=>{
  const {env,profile,db,capability}=fixture();
  const {zeroPrice,isFreeCandidate}=await import('../functions/_omega-free-providers.js');
  for(const pricing of [{},{request:null},{prompt:0},{request:0,completion:'1'}, {request:''}])
    assert.equal(zeroPrice({pricing}),false);
  assert.ok(zeroPrice({pricing:{prompt:0,completion:'0.000'}}));
  assert.equal(isFreeCandidate('zai','glm-5.3-flash'),false);
  assert.equal(isFreeCandidate('orcarouter','orcarouter/free'),false);
  for (const id of providers.orcarouter.models) assert.equal(isFreeCandidate('orcarouter',id.slice(0,-5)),false);
  const result=await freeProviderFallback(db,env,{capability,prompt:'test',maxTokens:5,idempotencyKey:'1',
    fetchImpl:async(url)=>{
      assert.equal(url,'https://api.orcarouter.ai/v1/models');
      return Response.json({data:profile.models.map(({id})=>({id,pricing:{request:1}}))});
    }});
  assert.equal(result,null);
});
test('Runcrate requires separate renewal, busy-capacity and no-billing evidence',async()=>{
  const {profile,capability}=fixture();
  const candidate={...profile,models:[{...profile.models[0],id:providers.runcrate.models[0]}]};
  const routes=override=>qualifiedRoutes({RUNCRATE_API_KEY:'fixture',
    OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({runcrate:{...candidate,...override}})},capability);
  assert.deepEqual(await routes({}),[]);
  const proof={gpu_disabled:true,balance_usd:0,weekly_receipt:'week',session_receipt:'session',busy_paid_fallback_disabled:true};
  assert.equal((await routes(proof)).length,1);
  for(const field of Object.keys(proof)) assert.deepEqual(await routes({...proof,[field]:null}),[]);
});
