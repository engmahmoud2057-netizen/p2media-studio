import test from 'node:test';
import assert from 'node:assert/strict';
import { executeForgeCapability as run, parseRetention } from '../forge/data_tools/shorts_retention_curve_extractor.mjs';
const input = { channel_id:'channel', video_id:'abcde_fghij', startDate:'2026-11-01', endDate:'2026-12-01' };
const env = { channelId:'channel', youtubeChannelId:'UC'+'A'.repeat(22), accessToken:'fixture' };

test('one channel, one video, all 100 points, rewatches and nulls', async t => {
  const rows = Array.from({length:100}, (_,i)=>[(i+1)/100,1.51-i/100,i?0.3:null]);
  const fetch = t.mock.method(globalThis,'fetch', async ()=> Response.json({rows}));
  const result = await run(input, env);
  assert.deepEqual(result.curve.map(p=>[p.elapsed_ratio,p.audience_watch_ratio,p.relative_retention]),rows);
  assert.equal(fetch.mock.callCount(),1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(new URL(url).origin,'https://youtubeanalytics.googleapis.com');
  assert.deepEqual(Object.fromEntries(new URL(url).searchParams), { ids:'channel=='+env.youtubeChannelId,
    startDate:input.startDate,endDate:input.endDate, dimensions:'elapsedVideoTimeRatio',
    metrics:'audienceWatchRatio,relativeRetentionPerformance',filters:'video=='+input.video_id });
  assert.ok(options.signal);
  assert.equal(options.redirect,'manual');
  for (const bad of [{...input,video_id:'invalid,ids'}, {...input,channel_id:'other'}])
    assert.equal((await run(bad,env)).ok,false);
  assert.equal((await run(input,env,{killSwitchActive:true})).ok,false);
  assert.equal(fetch.mock.callCount(),1);
});
test('missing versus malformed or unavailable', async t => {
  for (const r of [{},{rows:[]}]) assert.equal(parseRetention(r).status,'NO_DATA');
  for (const rows of [[[1,null]],[[0,1]],[[1,1],[1,1]]]) assert.equal(parseRetention({rows}).ok,false);
  for (const [status,detail,expected] of [[401,'','AUTH_REQUIRED'],[403,'','FORBIDDEN'],
    [403,'insufficientPermissions','YT_ANALYTICS_SCOPE_REQUIRED'],[429,'','RATE_LIMITED']]) {
    t.mock.method(globalThis,'fetch', async ()=>new Response(detail,{status}));
    assert.equal((await run(input,env)).status,expected);
    t.mock.restoreAll();
  }
  t.mock.method(globalThis,'fetch', async ()=>{throw new DOMException('timeout','TimeoutError')});
  assert.equal((await run(input,env)).status,'TIMEOUT');
});
