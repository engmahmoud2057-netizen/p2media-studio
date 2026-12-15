import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reconcileExistingReply } from '../functions/api/telegram-reconcile.js';

test('Reconcile only the stored answer, never send, ambiguous edits never retry',async()=>{
  for (const scenario of ['matched','missing','timeout','wrong-chat']) {
    const ids=[];
    const row={answer_id:12,notice_id:11,correlation_id:'original',resumed_trace_id:'trace',at_cairo:'09:00',message_text:'الحالة'};
    let claimed=false;
    const DB={prepare:sql=>({bind:()=>({all:async()=>({results:[row]}),run:async()=>{
      if(sql.includes("SET status='RECHECKING'") || (sql.includes('INSERT') && claimed)) return {meta:{changes:0}};
      claimed=true;
      return {meta:{changes:1}};
    }})})};
    const env={DB,P2MEDIA_RUNTIME_ENV:'production',CREATOR_TELEGRAM_CHAT_ID:'12345',CREATOR_TELEGRAM_BOT_TOKEN:'123:fixture'};
    const fetchImpl=async(url,opts)=>{
      assert.ok(url.endsWith('/editMessageText'));
      const {message_id,text}=JSON.parse(opts.body);
      ids.push(message_id);
      if(scenario==='timeout') throw new Error('timeout');
      if(scenario==='missing' && message_id===12) return Response.json({ok:false,description:'Bad Request: message to edit not found'},{status:400});
      return Response.json({ok:true,result:{message_id,text,chat:{type:'private',id:scenario==='wrong-chat'?9:12345},from:{is_bot:true,id:123}}});
    };
    const digest=createHash('sha256').update('original').digest('hex');
    assert.equal(await reconcileExistingReply(env,'0'.repeat(64),fetchImpl),false);
    assert.equal(await reconcileExistingReply(env,digest,fetchImpl),['matched','missing'].includes(scenario));
    assert.equal(await reconcileExistingReply(env,digest,fetchImpl),false);
    assert.deepEqual(ids,scenario==='missing'?[12,11]:[12]);
  }
});

test('An explicit transport recheck can only edit the original answer ID',async()=>{
  const row={answer_id:9,notice_id:8,correlation_id:'target',resumed_trace_id:'trace',at_cairo:'10:00',message_text:'الحالة'};
  const DB={prepare:sql=>({bind:()=>({all:async()=>({results:[row]}),run:async()=>({meta:{changes:sql.includes('INSERT')?0:1}})})})};
  const env={DB,P2MEDIA_RUNTIME_ENV:'production',CREATOR_TELEGRAM_CHAT_ID:'12345',CREATOR_TELEGRAM_BOT_TOKEN:'123:fixture'};
  const ids=[];
  await reconcileExistingReply(env,createHash('sha256').update('target').digest('hex'),async(url,init)=>{
    ids.push(JSON.parse(init.body).message_id);
    return Response.json({ok:false,description:'Bad Request: message to edit not found'},{status:400});
  });
  assert.deepEqual(ids,[9]);
});
