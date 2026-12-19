import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { arenaWorkClass, qualifiedRoutes, freeProviderFallback, providers } from '../functions/_omega-free-providers.js';
import { checkpointArena } from '../functions/_omega-arena-journal.js';

function fixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec("CREATE TABLE creator_channels(id,auto_pilot_enabled); INSERT INTO creator_channels VALUES('tamanina_space',1); CREATE TABLE omega_control_state(id,kill_switch_active,omega_enabled); INSERT INTO omega_control_state VALUES('global',0,1)");
  const db = {prepare(query){
    const stmt=sql.prepare(query);
    const bind=(...args)=>({first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:stmt.run(...args)})});
    return {...bind(),bind};
  }};
  const capability='arena_specialist_execution';
  const key='fixture';
  const profile = {paid_tools_disabled:true,paid_fallback_disabled:true,window:'account-window',renewable:true,auto_recharge:false,reset_at:new Date(Date.now()+120000),
    remaining_tokens:3000,production_tokens:1000,remaining_requests:3,production_requests:1,day:new Date().toISOString().slice(0,10),tier:'free',paid_disabled:true,
    expires:new Date(Date.now()+60000),account_receipt:'test',commercial:true,privacy:true,
    key_sha256:createHash('sha256').update(key).digest('hex'),
    models:[...providers.orcarouter.models].map((id,i)=>({id,capability,reasoning_class:"standard",benchmark_receipt:'fixture',
      arabic:true,tools:true,reasoning:true,delta_vs_primary:i,context_tokens:4096}))};
  const env={ORCAROUTER_API_KEY:key,OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({orcarouter:profile})};
  return {db,sql,profile,capability,env};
}

test('no key-only activation, tier drift, expired proof, lower quality or missing tools',async()=>{
  const {env,profile,capability}=fixture();
  assert.equal((await qualifiedRoutes(env,capability)).length,providers.orcarouter.models.length);
  for (const change of [{paid_tools_disabled:false},{paid_fallback_disabled:false},{renewable:false},{auto_recharge:true},{remaining_requests:1},{tier:'paid'},{paid_disabled:false},{key_sha256:'other'},{expires:'2001-01-01'},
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
      if(calls.length===1) return Response.json({error:{metadata:{reason:'err_free_model_rate'}}},{status:429});
      return Response.json({model,id:'id-1',usage:{cost_usd:0,prompt_tokens:7,completion_tokens:4,total_tokens:11},
        choices:[{message:{content:'اختبار'},finish_reason:'stop'}]},{headers:{'x-orca-zdr':'active'}});
    }};
  const run=props=>freeProviderFallback(db,env,{...options,...props},async()=> 'trace');
  assert.equal(await run({capability:'arena_unseen_trial_before'}),null);
  assert.equal((await run()).trace_id,'trace');
  assert.equal((await run()).status,'FREE_OPERATION_ALREADY_CLAIMED');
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
  // Definite non-uncertain failure releases claim, while uncertain outcomes stay fenced at 503.
  assert.equal((await checkpointArena(db,'transient',1,async()=>Response.json({ok:false,code:'ARENA_SPECIALIST_UNVERIFIED',detail:'DUAL_PROVIDERS_UNAVAILABLE'},{status:409}))).status,409);
  assert.equal((await (await checkpointArena(db,'transient',1,run)).json()).n,2);
  assert.equal((await checkpointArena(db,'uncertain',1,async()=>Response.json({ok:false,code:'ARENA_SPECIALIST_UNVERIFIED',detail:'ARENA_OUTCOME_UNVERIFIED'},{status:409}))).status,409);
  assert.equal((await checkpointArena(db,'uncertain',1,run)).status,503);
  await checkpointArena(db,'invalid',1,async()=>Response.json({ok:false,code:'ARENA_ADAPTATION_JSON_INVALID'},{status:409}));
  assert.equal((await checkpointArena(db,'invalid',1,run)).status,503);
  assert.equal(calls,2);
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

test('complex tasks reserve strong profiles, standard tasks cannot drain them',async()=>{
  const {profile,env,capability}=fixture();
  profile.models[0].reasoning_class='strong';
  env.OMEGA_FREE_PROVIDER_PROFILES=JSON.stringify({orcarouter:profile});
  const complex=await qualifiedRoutes(env,capability,Date.now(),true);
  assert.deepEqual(complex.map(r=>r.id),[profile.models[0].id]);
  assert.ok((await qualifiedRoutes(env,capability)).every(r=>r.id!==complex[0].id));
  assert.ok(providers.zai.models.includes('glm-4.6v-flash'));
});

test('unknown 429 fences the whole shared window across models and operations',async()=>{
  const {db,env,capability}=fixture();
  let sent=0;
  const fetchImpl=async url=>{
    if(url.endsWith('/models')) return Response.json({data:providers.orcarouter.models.map(id=>({id,pricing:{request:0}}))});
    sent++;
    return new Response('',{status:429});
  };
  for(const idempotencyKey of ['first','second']) {
    assert.equal(await freeProviderFallback(db,env,{capability,prompt:'test',maxTokens:20,idempotencyKey,fetchImpl}),null);
  }
  assert.equal(sent,1);
});
test('runner prefixes cannot bypass scientific model pins or misclassify cognitive work',()=>{
  for(const prefix of ['','arena:']){
    const kind=op=>arenaWorkClass('arena_specialist_execution',prefix+op);
    assert.equal(kind('adapt:CAUSAL-123:AGT-11'),'matched');
    for(const id of ['distill:day','fractal_prop:week','adapt:day']) assert.equal(kind(id),'complex');
    assert.equal(kind('task:initial'),'routine');
    assert.equal(arenaWorkClass('arena_unseen_trial_after',prefix+'task'),'matched');
  }
});

test('shared 429 fails over independently to a qualified Z.ai model, never retries the same op',async()=>{
  const {env,profile,db,capability}=fixture();
  env.ZAI_API_KEY='fixture';
  env.OMEGA_FREE_PROVIDER_PROFILES=JSON.stringify({orcarouter:profile,zai:{...profile,
    models:[{...profile.models[0],id:'glm-4.6v-flash'}]}});
  const sent=[];
  const fetchImpl=async(url,opts)=>{
    if(url.endsWith('/models')) return Response.json({data:providers.orcarouter.models.map(id=>({id,pricing:{request:0}}))});
    if(url.endsWith('pricing.md')) return new Response('> | GLM-4.6V-Flash | Free | Free | Free | Free |');
    const body=JSON.parse(opts.body);
    assert.equal(body.tools,undefined);
    assert.equal(body.models,undefined);
    sent.push(body.model);
    if(url.includes('orcarouter')) return Response.json({error:{metadata:{reason:'err_free_rate'}}},{status:429});
    return Response.json({model:body.model,id:'receipt-zai',usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7},
      choices:[{message:{content:'verified'},finish_reason:'stop'}]});
  };
  const run=()=>freeProviderFallback(db,env,{capability,prompt:'test',maxTokens:20,idempotencyKey:'op-id',fetchImpl},async()=> 'trace');
  assert.equal((await run()).provider,'zai');
  assert.equal((await run()).status,'FREE_OPERATION_ALREADY_CLAIMED');
  assert.equal(sent.length,2);
});

test('OpenRouter and AIHubMix require live zero-price catalog verification and reject paid models', async () => {
  const { freeCatalog } = await import('../functions/_omega-free-providers.js');
  const orModels = await freeCatalog('openrouter', async () => Response.json({
    data: [
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', pricing: { prompt: '0', completion: '0' } },
      { id: 'google/gemma-4-31b-it:free', pricing: { prompt: '0.001', completion: '0' } },
      { id: 'openai/gpt-4o', pricing: { prompt: '0', completion: '0' } },
    ],
  }));
  assert.deepEqual(orModels, ['nvidia/nemotron-3-ultra-550b-a55b:free']);

  const ahModels = await freeCatalog('aihubmix', async () => Response.json({
    data: [
      { model_id: 'muse-ember-1.1-free', retire_stage: 'active', pricing: { input: 0, output: 0 } },
      { model_id: 'coding-glm-5.3-free', retire_stage: 'retired', pricing: { input: 0, output: 0 } },
      { model_id: 'gemma-4-31b-it-free', retire_stage: 'active', pricing: { input: 0.1, output: 0 } },
    ],
  }));
  assert.deepEqual(ahModels, ['muse-ember-1.1-free']);
});

test('Adaptive cooldown skips transiently rate-limited free route without exhausting window and retries when eligible', async () => {
  const { env, profile, db, capability } = fixture();
  env.OPENROUTER_API_KEY = 'fixture';
  env.AIHUBMIX_API_KEY = 'fixture';
  env.OMEGA_FREE_PROVIDER_PROFILES = JSON.stringify({
    openrouter: { ...profile, models: [{ ...profile.models[0], id: 'nvidia/nemotron-3-ultra-550b-a55b:free', delta_vs_primary: 5 }] },
    aihubmix: { ...profile, models: [{ ...profile.models[0], id: 'muse-ember-1.1-free', delta_vs_primary: 1 }] },
  });
  const calls = [];
  const fetchImpl = async (url, opts) => {
    if (url.includes('openrouter.ai') && url.endsWith('/models')) {
      return Response.json({ data: [{ id: 'nvidia/nemotron-3-ultra-550b-a55b:free', pricing: { prompt: '0', completion: '0' } }] });
    }
    if (url.includes('aihubmix.com/api/v1/models')) {
      return Response.json({ data: [{ model_id: 'muse-ember-1.1-free', retire_stage: 'active', pricing: { input: 0, output: 0 } }] });
    }
    const body = JSON.parse(opts.body);
    calls.push(body.model);
    if (body.model === 'nvidia/nemotron-3-ultra-550b-a55b:free' && calls.length === 1) {
      return new Response(JSON.stringify({ error: { message: 'Temporary RPM rate limit' } }), {
        status: 429, headers: { 'content-type': 'application/json', 'retry-after': '30' },
      });
    }
    return Response.json({
      model: body.model, id: 'rcpt-' + calls.length,
      usage: { prompt_tokens: 4, completion_tokens: 5, total_tokens: 9 },
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
    });
  };
  const first = await freeProviderFallback(db, env, { capability, prompt: 't1', maxTokens: 20, idempotencyKey: 'op-cd-1', fetchImpl }, async () => 'tr1');
  assert.equal(first.provider, 'aihubmix');
  // Second op immediately skips cooling-down openrouter without calling it
  const second = await freeProviderFallback(db, env, { capability, prompt: 't2', maxTokens: 20, idempotencyKey: 'op-cd-2', fetchImpl }, async () => 'tr2');
  assert.equal(second.provider, 'aihubmix');
  assert.equal(calls.filter((m) => m.includes('nemotron')).length, 1);
  // Once cooldown expires, openrouter is eligible again
  await db.prepare('UPDATE arena_free_cooldowns SET cooldown_until_ms = 0').run();
  const third = await freeProviderFallback(db, env, { capability, prompt: 't3', maxTokens: 20, idempotencyKey: 'op-cd-3', fetchImpl }, async () => 'tr3');
  assert.equal(third.provider, 'openrouter');
});

test('preserve the original reasoning budget and reserve final video capacity',async()=>{
  const {adaptiveWorkersAiOutCap,protectedArenaNeurons}=await import('../functions/_omega-workers-ai.js');
  assert.equal(adaptiveWorkersAiOutCap('arena_specialist_execution','x',768),2048);
  assert.equal(adaptiveWorkersAiOutCap('arena_ceo_planning','x',3072),3072);
  assert.equal(protectedArenaNeurons('arena:ARN-TSK-W11-49165149325-D3-AGT-11-1'),4400);
  assert.equal(protectedArenaNeurons('arena:W11-49165149325-D6:plan'),2500);
  assert.equal(protectedArenaNeurons('W11-49165149325-resume:WEEK_baseline:c2:t0'),4400);
  assert.equal(protectedArenaNeurons('arena:W11-49165149325:WEEK_history:c5:t0'),4400);
});

test('only an opening week arm may select a qualified fallback',async()=>{
  const {opensWeekPair}=await import('../functions/_omega-workers-ai.js');
  for (const day of [2,3,4,5,6]) {
    for (const arm of ['history','baseline']) {
      const key = `arena:W11-123-resume:WEEK_${arm}:c${day}:t`;
      assert.equal(opensWeekPair(key+'0'),arm === (day%2 ? 'baseline' : 'history'));
      assert.equal(opensWeekPair(key+'1'),false);
    }
  }
  assert.equal(opensWeekPair('arena:CAUSAL-123:A_BASELINE:c2:t0'),false);
});

test('both Arena request formats preserve arguments, tool permissions remain per turn',async()=>{
  const {normalizeArenaTool}=await import('../functions/_omega-arena-cycle.js');
  const args = {value:0};
  const catalog = {sample:true};
  assert.deepEqual(normalizeArenaTool({tool_request:'sample',params:args},catalog),{tool:'sample',args});
  assert.deepEqual(normalizeArenaTool({tool_request:{tool:'sample',args}},catalog),{tool:'sample',args});
  for(const bad of [{tool_request:'other'}, {tool_request:'sample',params:[]}, {tool_request:'constructor'}])
    assert.equal(normalizeArenaTool(bad,catalog),null);
  assert.equal(normalizeArenaTool({tool_request:'sample'},{}),null);
});

test('a private holdout set is release bound, single use and atomic',async()=>{
  const {claimArenaHoldouts}=await import('../functions/_omega-arena-journal.js');
  const {db,sql}=fixture();
  sql.exec('CREATE TABLE arena_action_journal(result TEXT)');
  const claim={release:'rev',manifest_sha256:'a'.repeat(64),hashes:Array.from({length:16},(_,i)=>i.toString(16).repeat(64))};
  assert.equal((await claimArenaHoldouts(db,'other',claim)).ok,false);
  assert.equal((await claimArenaHoldouts(db,'rev',claim)).claimed,16);
  claim.hashes[0]='10'.repeat(32);
  assert.equal((await claimArenaHoldouts(db,'rev',claim)).ok,false);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM arena_holdout_claims').get().n,16);
});

test('cross-employee SYNAPSE retrieval excludes self-authored experiences when requested',async()=>{
  const {retrieveRelevantSynapseExperiences}=await import('../functions/_omega-synapse-layer.js');
  const {buildCharNgramVector}=await import('../functions/_omega-collective-brain.js');
  const {db,sql}=fixture();
  sql.exec(`CREATE TABLE omega_synapse_experiences (
    id TEXT PRIMARY KEY, channel_scope TEXT, source_agent_id TEXT, status TEXT,
    original_experience_json TEXT, problem_context_ar TEXT, supporting_evidence_ids_json TEXT,
    successful_solution_ar TEXT, failed_alternatives_json TEXT, generalizable_principles_json TEXT,
    applicable_conditions_json TEXT, limitations_counterexamples_json TEXT, confidence REAL,
    uncertainty_ar TEXT, compressed_summary_ar TEXT, vector_json TEXT, expires_at TEXT, created_at TEXT)`);
  const vec = JSON.stringify(buildCharNgramVector('تصميم شورتس عربي وتباين الألوان وتحقق الآيات'));
  sql.prepare(`INSERT INTO omega_synapse_experiences VALUES
    ('EXP-SELF','tamanina_space','AGT-11','CANDIDATE','{}','سياق','[]','حل ذاتي','[]','[]','[]','[]',0.8,'u','s',?,NULL,'2026-12-14T10:00:00Z'),
    ('EXP-PEER','tamanina_space','AGT-04','CANDIDATE','{}','سياق','[]','حل زميل','[]','[]','[]','[]',0.8,'u','s',?,NULL,'2026-12-14T09:00:00Z')`).run(vec, vec);
  const cross = await retrieveRelevantSynapseExperiences(db, {
    channelId: 'tamanina_space', queryAr: 'تصميم شورتس عربي وتباين الألوان وتحقق الآيات',
    includeCandidates: true, excludeSourceAgentId: 'AGT-11', topK: 2,
  });
  assert.deepEqual(cross.map((e) => e.id), ['EXP-PEER']);
  assert.deepEqual(cross.map((e) => e.source_agent_id), ['AGT-04']);
});

test('Runcrate production rejects HTTP 402, positive header or positive usage',async()=>{
  for(const kind of ['402','header','usage']){
    const {db,profile,capability}=fixture(),id=providers.runcrate.models[0];
    const env={P2MEDIA_RUNTIME_ENV:'production',RUNCRATE_API_KEY:'fixture',
      OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({runcrate:{...profile,gpu_disabled:true,balance_usd:0,
        weekly_receipt:'w',session_receipt:'s',busy_paid_fallback_disabled:true,models:[{...profile.models[0],id}]}})};
    const fetchImpl=async url=>url.endsWith('/models')?Response.json({data:[{id,pricing:{prompt:0,completion:0}}]}):
      Response.json({id:'r1',model:id,choices:[{finish_reason:'stop',message:{content:'ok'}}],
        usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2,cost:kind==='usage'?1:0}},
        {status:kind==='402'?402:200,headers:{'X-LLM-Cost':kind==='header'?'1':'0'}});
    await assert.rejects(freeProviderFallback(db,env,{production:true,capability,prompt:'test',maxTokens:20,
      idempotencyKey:'test',fetchImpl},async()=> 'unexpected'),/FREE_COST_BLOCKED|RECEIPT_INVALID/);
  }
});

test('Production Runcrate shared capacity is independent of list prices and fenced by account checks',async()=>{
  for(const scenario of ['paused','charged','recharge','missing','paid','success']){
    const {db,sql}=fixture(),model=providers.runcrate.models[0];
    const env={RUNCRATE_API_KEY:'fixture',P2MEDIA_RUNTIME_ENV:'production',P2MEDIA_RUNCRATE_PUBLIC_FREE_ONLY:'true'};
    let calls=0;
    const send=async(url,init)=>{
      assert.equal(init.redirect,'error');
      if(url.endsWith('/models')) return Response.json({data:[{id:model,pricing:{prompt:0.1,completion:1},context_length:10000}]});
      if(url.includes('/billing/')){
        assert.equal(init.method,'GET');
        const data=url.endsWith('/balance')?{creditsBalance:scenario==='charged'?1:0,activeUsageCost:0,burn_usd_per_hour:0,floating_balance_usd:0}
          :url.endsWith('/auto-recharge')?{enabled:scenario==='recharge'}:{total_cost:0};
        return Response.json({data});
      }
      assert.equal(url,'https://api.runcrate.ai/v1/chat/completions');
      const question=JSON.parse(init.body).messages[0].content;
      calls++;
      if(scenario==='paused')return Response.json({error:{code:'free_tier_paused'}},{status:503});
      const answer=calls===1?JSON.stringify({tag:question.match(/الرمز (\w+)/)[1],value:Number(question.match(/ضرب (\d+)/)[1])*3-2,word:'كتب'}):'ok';
      return Response.json({id:'r'+calls,model,usage:{total_tokens:3,prompt_tokens:1,completion_tokens:2,
        ...(scenario==='missing'?{}:{cost:scenario==='paid'?1:0})},choices:[{finish_reason:'stop',message:{content:answer}}]});
    };
    const run=()=>freeProviderFallback(db,env,{production:true,afterDeepSeek:true,capability:'live_workday_task',
      prompt:'public task',idempotencyKey:'op',maxTokens:80,fetchImpl:send},async()=> 'verified');
    const result=await run();
    if(scenario==='success'){
      assert.equal(result.provider,'runcrate');
      assert.equal(result.llm_calls,2);
      assert.equal(result.provider_response.usage.cost_usd,0);
    }else{
      assert.equal(result,null);
      await run();
      assert.equal(calls,['charged','recharge'].includes(scenario)?0:1);
      if(scenario==='paused')assert.equal(sql.prepare("SELECT reason FROM arena_free_cooldowns WHERE model='*'").get().reason,'FREE_TIER_PAUSED');
    }
  }
});
