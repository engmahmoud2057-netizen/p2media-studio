import test from 'node:test';
import assert from 'node:assert/strict';
import {intelligencePanel,providerHealthPanel} from '../public/astra/council-views.js';
const escape=s=>String(s).replaceAll('<','&lt;');
test('Astra presents measured percentages under strict CSP, without a synthetic forecast',()=>{
 const view=intelligencePanel({intelligence:{learning_pct:35,sensors_pct:0,or_readiness:{progress_pct:28}}},escape,()=> '');
 assert(!view.includes('+35%')&&!view.includes('style='));
 assert.match(view,/value="35"/);
 assert.match(view,/value="0"/);
 assert.match(view,/value="28"/);
 assert(!view.includes('قياس حي'));
});
test('Astra distinguishes an absent emergency budget from an explicit zero',()=>{
 const health=data=>providerHealthPanel({health:data},escape,()=> '');
 assert(!health({emergency_spent_usd:0}).includes('$0.20'));
 assert(health({emergency_spent_usd:0,emergency_cap_usd:0}).includes('$0.00'));
 assert(!health({emergency_spent_usd:null}).includes('$0.00'));
});
