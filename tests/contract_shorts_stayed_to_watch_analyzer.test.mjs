import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { executeForgeCapability as run, analyzeStayed } from '../forge/data_tools/shorts_stayed_to_watch_analyzer.mjs';

test('channel scoped Studio readings and signed change, never engaged/views', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE yt_studio_csv_imports(channel_id,video_id,report_date,stayed_to_watch_pct,swiped_away_pct,shown_in_feed,impressions,ctr_pct)');
  const env = {channelId:'channel',DB:{prepare:sql=>({bind:(...args)=>({all:()=>({results:db.prepare(sql).all(...args)})})})}};
  const input = {channel_id:'channel',video_id:'abcde_fghij',views:7,engaged_views:6};
  assert.equal((await run(input,env)).status,'STUDIO_EXPORT_REQUIRED');
  for (const [ch,date,rate] of [['other','2026-12-04',87],['channel','2026-12-02',65.3],['channel','2026-12-01',70.5]])
    db.prepare('INSERT INTO yt_studio_csv_imports VALUES (?,?,?,?,?,NULL,NULL,NULL)').run(ch,input.video_id,date,rate,100-rate);
  const result = await run(input,env);
  assert.equal(result.stayed_to_watch_pct,65.3);
  assert.equal(result.change_percentage_points,-5.2);
  assert.equal((await run(input,env,{killSwitchActive:true})).ok,false);
  assert.equal(analyzeStayed({stayed_to_watch_pct:0}).stayed_to_watch_pct,0);
  assert.equal(analyzeStayed({stayed_to_watch_pct:57,swiped_away_pct:57}).ok,false);
});
