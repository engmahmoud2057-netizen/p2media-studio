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
