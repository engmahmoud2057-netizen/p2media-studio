import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { cairoNow, ensureCreatorTables, getCanonicalEmployee } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { executeHostedTrendStage } from '../functions/_omega-hosted-trend.js';
import { onRequestPost } from '../functions/api/telegram.js';

async function fixture(t, paused = false, additions = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  const db = {
    async batch(stmts) { return Promise.all(stmts.map(stmt => stmt.run())); },
    prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    },
  };
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  sql.exec(`CREATE TABLE IF NOT EXISTS omega_telegram_updates
    (update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INTEGER, status TEXT, correlation_id TEXT, created_at TEXT);
    UPDATE creator_channels SET auto_pilot_enabled = 0;`);
  const channel = paused ? 'zozo_crew' : 'tamanina_space';
  if (!paused) sql.prepare('UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = ?').run(channel);
  sql.prepare(`INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at)
    VALUES ('earlier', ?, 'agent_gm', 'Earlier Tarek response', 'AGT-10:chat', ?)`).run(channel, cairoNow().iso);
  const env = { DB: db, P2MEDIA_RUNTIME_ENV: 'production', CREATOR_TELEGRAM_CHAT_ID: '12345',
    CREATOR_TELEGRAM_WEBHOOK_SECRET: 'fixture-hook', CREATOR_TELEGRAM_BOT_TOKEN: '12345:test-fixture', ...additions };
  const send = (changes = {}, id = 12) => onRequestPost({
    request: new Request('https://fixture.invalid/api/telegram', {
      method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'fixture-hook' },
      body: JSON.stringify({ update_id: id, message: { date: Math.floor(Date.now() / 1000), text: '/trends@P2mediabot',
        from: { id: 12345 }, chat: { id: 12345, type: 'private' }, ...changes } }),
    }), env,
  });
  return { send, sql, channel, env };
}

test('exact authenticated /trends replies and records canonical AGT-02, overriding previous AGT-10', async t => {
  const f = await fixture(t);
  let rss = 0;
  let deliveries = 0;
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const address = new URL(url);
    if (address.hostname === 'trends.google.com') {
      rss++;
      return new Response('<rss><channel><item><title>Public trends fixture</title></item></channel></rss>');
    }
    assert.equal(address.hostname, 'api.telegram.org');
    deliveries++;
    assert.match(JSON.parse(init.body).text.split('\n')[0], new RegExp(getCanonicalEmployee('AGT-02').name_ar + '.*AGT-02'));
    return Response.json({ ok: true, result: { message_id: 256, chat: { id: 12345, type: 'private' } } });
  });
  const response = await f.send();
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.specialist_id, 'AGT-02');
  assert.match(body.reply_ar, /Public trends fixture/);
  assert.doesNotMatch(body.reply_ar, /AGT-10/);
  assert.equal(body.action_taken, 'trend_radar_eg_live:1');
  const row = f.sql.prepare("SELECT action_taken FROM creator_telegram_chat WHERE channel_id = ? AND sender_role = 'agent_gm' AND id != 'earlier'").get(f.channel);
  assert.equal(row.action_taken, 'AGT-02:trend_radar_eg_live:1');
  assert.equal((await (await f.send()).json()).code, 'DUPLICATE_TELEGRAM_UPDATE_IGNORED');
  assert.deepEqual([rss, deliveries], [1, 1]);
});

test('spoofed/forwarded/stale exact /trends is refused without provider contact or chat writes', async t => {
  const f = await fixture(t, true);
  const network = t.mock.method(globalThis, 'fetch', async () => assert.fail('unexpected network request'));
  assert.equal((await f.send({ from: { id: 789 } })).status, 403);
  assert.equal((await f.send({ forward_origin: { type: 'user' } })).status, 403);
  assert.equal((await f.send({ chat: { id: 12345, type: 'group' } })).status, 403);
  assert.equal((await f.send({ date: 1 })).status, 400);
  assert.equal(network.mock.calls.length, 0);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_telegram_chat').get().n, 1);
  assert.equal(f.sql.prepare("SELECT auto_pilot_enabled FROM creator_channels WHERE id = 'zozo_crew'").get().auto_pilot_enabled, 0);
});

test('production trend analysis invokes a free model with numeric public evidence only, retains AGT-02 and deduplicates', async t => {
  const model = 'deepseek/deepseek-v4.1-flash:free';
  const f = await fixture(t, false, {
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429', P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    SANDBASE_API_KEY: 'fixture-provider', YOUTUBE_CLIENT_ID:'fixture-client', YOUTUBE_CLIENT_SECRET:'fixture-secret',
    YOUTUBE_REFRESH_TOKEN: 'fixture-refresh',
    GITHUB_DISPATCH_TOKEN:'fixture-dispatch', CF_PAGES_COMMIT_SHA:'a'.repeat(40),
  });
  let inferences=0, deliveries=0, dispatches=0;
  t.mock.method(globalThis, 'fetch', async (raw, init={}) => {
    const u = new URL(raw);
    if (u.hostname === 'api.github.com') {
      dispatches++;
      assert.deepEqual(JSON.parse(init.body),{ref:'main',inputs:{public_trend_update_id:'12',public_workday_sha:'a'.repeat(40)}});
      return new Response(null,{status:204});
    }
    if (u.hostname === 'trends.google.com') return new Response('<rss><item><title>UNTRUSTED_SEARCH_TITLE</title></item></rss>');
    if (u.hostname === 'oauth2.googleapis.com') {
      assert.equal(init.redirect,'manual');
      return Response.json({access_token:'fixture-access'});
    }
    if (u.hostname === 'www.googleapis.com') {
      assert.equal(init.redirect,'manual');
      return Response.json({items:[
        {id:'private-id-1',snippet:{title:'UNTRUSTED_VIDEO_TITLE',channelTitle:'TEST_CHANNEL_NAME'},statistics:{viewCount:'4600'}},
        {id:'private-id-2',snippet:{title:'SECOND_TITLE'},statistics:{viewCount:'100'}},
        {id:'private-id-3',snippet:{title:'BAD_STAT_TITLE'},statistics:{viewCount:'unknown'}},
      ]});
    }
    if (u.pathname === '/v1/models') return Response.json({data:[{id:model}]});
    if (u.pathname === '/v1/models/' + model) return Response.json({name:model,enabled:true,model_card:{prompt_token_price:0,completion_token_price:0}});
    if (u.pathname === '/v1/chat/completions') {
      inferences++;
      const x=JSON.parse(init.body);assert.equal(x.model,model);assert.equal(x.messages.length,1);
      assert.match(x.messages[0].content,/Entry 1: 4600 views[\s\S]+Entry 2: 100 views/);
      assert.doesNotMatch(x.messages[0].content,/UNTRUSTED_|TEST_CHANNEL|SECOND_TITLE|Earlier Tarek|BAD_STAT|private-id-|fixture-|12345/);
      return Response.json({id:'trend-fixture-receipt',model,choices:[{message:{content:JSON.stringify({
        entry:1,analysis_ar:'الأول عنده مشاهدات إجمالية أكتر من التاني.',
        limitation_ar:'العمر مختلف ومش معروف سبب الانتشار.',next_check_ar:'قارن مشاهدات أول يوم لنفس الفئة.',
      })}}],usage:{prompt_tokens:40,completion_tokens:32,total_tokens:72,cost:0}});
    }
    if (u.hostname === 'api.telegram.org') {
      const msg=JSON.parse(init.body);deliveries++;
      if (msg.text.includes('اتسجّل للتنفيذ السحابي')) return Response.json({ok:true,result:{message_id:100,chat:{id:12345,type:'private'}}});
      assert.match(msg.text,/^مروان \(AGT-02\)/);assert.doesNotMatch(msg.text,/AGT-10/);
      assert.match(msg.text,/UNTRUSTED_VIDEO_TITLE/);assert.match(msg.text,/trend-fixture-receipt/);
      assert.match(msg.text,/الأول عنده مشاهدات/);
      return Response.json({ok:true,result:{message_id:101,chat:{id:12345,type:'private'}}});
    }
    assert.fail('unknown fixture route '+u.hostname);
  });
  const response = await f.send();
  assert.equal(response.status,202);
  assert.equal((await response.json()).status,'TREND_HOSTED_DISPATCH_ACCEPTED');
  assert.equal((await (await f.send()).json()).code,'DUPLICATE_TELEGRAM_UPDATE_IGNORED');
  assert.deepEqual([dispatches,inferences,deliveries],[1,0,1]);
  const run=(stage,sha='a'.repeat(40))=>executeHostedTrendStage(f.env,{updateId:12,sha,stage});
  assert.equal((await run('reason','b'.repeat(40))).status,'TREND_EXACT_RELEASE_REQUIRED');
  assert.equal((await run('deliver')).status,'TREND_STAGE_NOT_ELIGIBLE');
  const reasons=await Promise.all([run('reason'),run('reason')]);
  assert.equal(reasons.filter(x=>x.status==='TREND_RESULT_SAVED').length,1,JSON.stringify(reasons));
  assert.deepEqual([dispatches,inferences,deliveries],[1,1,1]);
  const saved=f.sql.prepare("SELECT status,response_json FROM omega_idempotency_keys WHERE idempotency_key='trend-delivery:12'").get();
  assert.equal(saved.status,'RESULT_SAVED');
  assert.match(saved.response_json,/trend-fixture-receipt/);
  const sends=await Promise.all([run('deliver'),run('deliver')]);
  assert.equal(sends.filter(x=>x.status==='TREND_DELIVERED').length,1,JSON.stringify(sends));
  assert.deepEqual([dispatches,inferences,deliveries],[1,1,2]);
  const x=f.sql.prepare("SELECT employee_id FROM omega_execution_traces WHERE employee_id='AGT-02'").get();
  assert.equal(x?.employee_id,'AGT-02');
});
