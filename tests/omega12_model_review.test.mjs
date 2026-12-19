import {parseReview,onRequestPost} from '../functions/api/forge-review.js';
import test from 'node:test';
import assert from 'node:assert/strict';
test('independent review must cover each tool exactly once, with evidence and a challenge',()=>{
  const row={tool:'a',verdict:'PASS',evidence:'measured reading at input',counterexample:'opposite signed delta at boundary'};
  const other={...row,tool:'b'};
  const check=reviews=>parseReview(JSON.stringify({reviews}),['a','b']).ok;
  assert.equal(check([row,other]),true);
  for (const bad of [[row],[row,row],[row,{...other,verdict:'INSUFFICIENT'}],[row,{...other,evidence:''}],[row,{...other,counterexample:''}]])
    assert.equal(check(bad),false);
  assert.equal(parseReview('PASS',['a']).ok,false);
});
test('no unauthenticated reviewer or Telegram requests', async()=>{
  const response=await onRequestPost({request:new Request('https://example.org/api/forge-review',{method:'POST'}),env:{}});
  assert.equal(response.status,401);
});
test('only same-origin founder session may request Shorts review, candidate requires bridge',async()=>{
  const {dashboardAuthorized}=await import('../functions/_dashboard-session.js');
  const origin='https://p2media-studio.pages.dev';
  const env={DASHBOARD_PASSWORD:'fixture',FOUNDER_AUTH_TOKEN:'fixture',DB:{prepare:()=>({bind:()=>({first:async()=>({})})})}};
  const make=from=>new Request(origin+'/api/forge-review',{method:'POST',
    headers:{cookie:'__Host-p2media='+'a'.repeat(64),origin:from,'x-p2media-dashboard':'1'},
    body:JSON.stringify({action:'review_candidate'})});
  assert.equal(await dashboardAuthorized(make(origin),env),true);
  assert.equal(await dashboardAuthorized(make('https://example.org'),env),false);
  assert.equal((await onRequestPost({request:make(origin),env})).status,403);
});
test('reviewer receives the actual internal points, duplicate timestamps cannot pass by length and endpoints',async()=>{
  const {shortsEvidence}=await import('../functions/api/forge-review.js');
  const points=Array.from({length:100},(_,i)=>({elapsed_ratio:(i+1)/100,audience_watch_ratio:1.2-i/100,relative_retention:0.42}));
  const read=()=>shortsEvidence([{video_id:'abcde_fghij',retention_curve_json:JSON.stringify(points),stayed_to_watch_pct:null}])[0];
  assert.equal(read().full,true);
  assert.deepEqual(read().rows,points.map(p=>[p.elapsed_ratio,p.audience_watch_ratio,p.relative_retention]));
  points[48]=points[47];
  assert.equal(read().full,false);
});
