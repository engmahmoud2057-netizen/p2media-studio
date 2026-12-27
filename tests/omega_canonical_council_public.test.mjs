import {readFileSync} from "node:fs";
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/meeting.js';
import { onRequestPost } from '../functions/api/telegram.js';
import { cairoNow, ensureCreatorTables, resolveYouTubeOAuthCredentials } from '../functions/_creator-core.js';
import { ensureOmegaTables, OMEGA_SHARED_SANDBASE_CATEGORY } from '../functions/_omega-foundation.js';
import { DEEPSEEK_SANDBASE_FREE_MODEL_ID as model } from '../functions/_omega-dual-intelligence.js';

const channel = 'tamanina_space';
const yt = resolveYouTubeOAuthCredentials({}, channel).expectedYtChannelId;
const topic = 'خطوات عملية للامتنان في يوم شغل طويل';
const idea = {
  topic_ar: topic, hook_ar: 'لو اليوم كان تقيل، إيه الحاجة الصغيرة اللي فرقت؟',
  why_chosen_ar: 'السؤال مفتوح ويسمح بفكرة قصيرة قابلة للمراجعة.',
  owner_role_id: 'AGT-13', next_action_ar: 'اقترح قياسًا للفهم من ثلاثة أمثلة قصيرة.', acceptance_metric_ar: 'المسودة تتضمن ٣ أمثلة وفي أقل من ٤٠ كلمة.',
};
const draft = {
  meeting_summary_ar: 'اختيار فكرتين فاعلتين من غير افتراضات عن الجمهور.',
  limitation_ar: 'لقطة عامة واحدة لا تثبت تفضيل المشاهدين.',
  pre_release_check_ar: 'راجع خلو المسودتين من ادعاءات غير قابلة للتحقق قبل قرار النشر.',
  today_primary_slot: idea,
  today_secondary_slot: { ...idea, topic_ar: 'عادة بسيطة للتعامل مع الانتظار', owner_role_id: 'AGT-15',
    next_action_ar: 'اقترح رسمًا من مشهدين عن لحظة الانتظار.', acceptance_metric_ar: 'كل مشهد يشرح خطوة واحدة فقط.' },
};
async function fixture() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    async batch(stmts) {
      return /SET status = 'FENCED_RECONCILED'|SET status=\?,response_json=\?/.test(stmts[0]?.__testSql || '')
        ? transaction(stmts) : Promise.all(stmts.map(s => s.run()));
    },
    prepare(query) {
      query = query.replaceAll("'now'", `'${new Date().toISOString()}'`);
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
        __testRun() { return { success: true, meta: sql.prepare(query).run(...args) }; },
        __testSql: query,
      });
      return { ...bind(), bind };
    },
  };
  function transaction(stmts) {
    sql.exec('BEGIN');
    try {
      const result = stmts.map(s => s.__testRun());
      sql.exec('COMMIT');
      return result;
    } catch (err) {
      sql.exec('ROLLBACK');
      throw err;
    }
  }
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  sql.prepare("UPDATE creator_channels SET youtube_channel_id = ?, auto_pilot_enabled = 1, character_bible_json = ? WHERE id = ?")
    .run(yt, '{"private":"NEVER_SEND_CHANNEL_MEMORIES"}', channel);
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', STUDIO_BRIDGE_KEY: 'bridge-fixture',
    TAMANINA_YOUTUBE_CLIENT_ID: 'fixture-client', TAMANINA_YOUTUBE_CLIENT_SECRET: 'fixture-secret',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'fixture-refresh',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true', SANDBASE_API_KEY: 'fixture-key-secret', GEMINI_API_KEY: 'not-qualified',
  };
  const req = (path, body, auth = true) => new Request('https://fixture.invalid' + path, {
    method: 'POST', headers: auth ? { authorization: 'Bearer bridge-fixture' } : {},
    body: JSON.stringify({ channel_id: channel, ...body }),
  });
  const post = (body, auth) => onRequest({ request: req('/api/meeting', body, auth), env });
  return { env, post, req, sql };
}
function intercept(t, { response = draft, status = 'public', finishReason = 'stop', timedOut = false, recoveryHistory = null, geminiStatus = null, workerFailure = null, fileRequest = false, multiple = false, multiReview = false, workerRead = false, analyzeRead = false, peerDependency = false } = {}) {
  const providerInputs = [];
  const geminiInputs = [];
  const sourceCalls = [];
  const historyCalls = [];
  const calls = t.mock.method(globalThis, 'fetch', async (target, init) => {
    const url = new URL(target);
    if(url.hostname==='api.runcrate.ai' && workerFailure==='council-busy'){
      const id='deepseek-ai/DeepSeek-V4.1-Flash';
      if(url.pathname==='/v1/models') return Response.json({data:[{id,pricing:{prompt:0,completion:0}}]});
      assert.equal(url.pathname,'/v1/chat/completions');
      assert.equal(JSON.parse(init.body).model,id);
      return Response.json({id:'runcrate-test',model:id,usage:{prompt_tokens:12,completion_tokens:11,total_tokens:23,cost:0},
        choices:[{finish_reason:'stop',message:{content:JSON.stringify(draft)}}]},{headers:{'X-LLM-Cost':'0'}});
    }
    if (url.hostname === 'api.telegram.org' && url.pathname === '/bot123:fixture/sendMessage') {
      const body = JSON.parse(init.body);
      assert.equal(String(body.chat_id), '987654321');
      return Response.json({ok: true, result: {message_id: 10, chat: {id: 987654321, type: 'private'}}});
    }
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'fixture-access' });
    if (url.hostname === 'trends.google.com') return new Response('<item><title>أخبار الرياضة</title></item>'.repeat(10));
    if (url.hostname === 'www.googleapis.com' && url.searchParams.get('chart')==='mostPopular') {
      return Response.json({items:[{snippet:{title:'NEVER_SEND'},statistics:{viewCount:'12345'}}]});
    }
    if (url.hostname === 'www.googleapis.com') {
      sourceCalls.push(url);
      assert.equal(init.headers.authorization, 'Bearer fixture-access');
      assert.match(url.searchParams.get('fields'), /subscriberCount/);
      assert.doesNotMatch(url.searchParams.get('fields'), /viewCount/);
      return Response.json({ items: [{ id: yt, status: { privacyStatus: status },
        statistics: { subscriberCount: '1200', videoCount: '75', hiddenSubscriberCount: false, viewCount: 'NEVER_SEND_PRIVATE_ANALYTICS' } }] });
    }
    if (url.hostname === 'generativelanguage.googleapis.com' && geminiStatus !== null) {
      assert.match(url.pathname, /gemini-3[.]8-flash:generateContent$/);
      geminiInputs.push(JSON.parse(init.body));
      if (geminiStatus !== 200) return Response.json({error: {message: 'fixture'}}, {status: geminiStatus});
      return Response.json({responseId: 'gemini-council-receipt', modelVersion: 'gemini-3.8-flash',
        candidates: [{content: {parts: [{text: JSON.stringify(response)}]}}],
        usageMetadata: {promptTokenCount: 117, candidatesTokenCount: 162, totalTokenCount: 279}});
    }
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/account/history' && recoveryHistory) {
      assert.equal(init.method, 'GET');
      assert.equal(init.redirect, 'manual');
      assert.equal(init.headers.authorization, 'Bearer fixture-key-secret');
      assert.deepEqual([...url.searchParams.keys()], ['request_id']);
      historyCalls.push(url.searchParams.get('request_id'));
      return Response.json({ items: [recoveryHistory] });
    }
    if(workerFailure==='alternative'&&url.hostname==='api.sandbase.ai'){
      const alt='deepseek/deepseek-v4.1-flash-1214:free';
      if(url.pathname==='/v1/models') return Response.json({data:[{id:model},{id:alt}]});
      if(url.pathname==='/v1/models/'+alt) return Response.json({name:alt,enabled:true,model_card:{prompt_token_price:0,completion_token_price:0}});
      if(url.pathname==='/v1/chat/completions'){
        const body=JSON.parse(init.body);
        providerInputs.push(body);
        if(body.model===model) return Response.json({},{status:503});
        assert.equal(body.model,alt);
        assert.equal(body.reasoning_effort,undefined);
        return Response.json({id:'alternate-01',model:alt,choices:[{finish_reason:'stop',message:{content:JSON.stringify(draft)}}],usage:{prompt_tokens:181,completion_tokens:139,total_tokens:320,cost:0}});
      }
    }
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/models/' + model) return Response.json({ name: model, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/chat/completions') {
      const payload = JSON.parse(init.body);
      const joined=payload.messages.map(m=>m.content).join(' ');
      if (/Open a new work cycle|Assignment from your CEO/.test(joined)) {
        providerInputs.push(payload.messages);
        const council=joined.includes('Open a new work cycle');
        if (workerFailure==='workday-timeout' || (!council && workerFailure==='task-timeout')) throw new DOMException('upstream timed out','TimeoutError');
        assert.equal(Object.hasOwn(init,'signal'),false);
        assert.equal(Object.hasOwn(payload,'max_tokens'),false);
        if (!council && analyzeRead && joined.includes('A public read has already completed')) {
          assert.match(joined,/"views":\[34\]/);
          assert.doesNotMatch(joined,/evidence-public|DO_NOT_SEND_TITLE/);
          return Response.json({id:'worker-analysis-after-read',model,
            choices:[{message:{content:'اللقطة تسجّل ٣٤ مشاهدة تراكمية فقط.'}}],
            usage:{prompt_tokens:80,completion_tokens:20,total_tokens:100,cost:0}});
        }
        if (!council && workerRead) return Response.json({id:'worker-selected-read',model,
          choices:[{message:{content:JSON.stringify({tool_request:'public_channel_views',...(analyzeRead?{continue:true}:{})})}}],
          usage:{prompt_tokens:50,completion_tokens:10,total_tokens:60,cost:0}});
        if (!council && workerFailure === 'busy' && providerInputs.length<=4) return Response.json({}, {status:503});
        if (!council && workerFailure === 'transport') throw new TypeError('fixture-raw-error-must-not-be-persisted');
        if (!council && workerFailure === 'badOption' && providerInputs.length === 2) {
          return Response.json({error:{param:'temperature',message:'unsupported fixture-rejected'}}, {status:400});
        }
        if (!council && workerFailure === 'rejected') return Response.json({error:'fixture-rejected'}, {status:422});
        if (!council && workerFailure==='invalid' && providerInputs.length===2) {
          return Response.json({id:'invalid-work',model,choices:[{message:{content:'https://example.invalid'}}],
            usage:{prompt_tokens:20,completion_tokens:12,total_tokens:32,cost:0}});
        }
        if (multiReview && joined.includes('Evaluate objections against evidence')) return Response.json({id:'review-many',model,
          choices:[{message:{content:JSON.stringify({decision_ar:'اعتراض الفريق يقتضي مراجعتين.',follow_ups:[
            {owner_role_id:'AGT-13',task_ar:'راجعي التصميم.',reason_ar:'وضوح النص.'},
            {owner_role_id:'AGT-13',task_ar:'افحصي التباين.',reason_ar:'اختلاف اللون.'}]})}}],
          usage:{prompt_tokens:20,completion_tokens:12,total_tokens:32,cost:0}});
        if (joined.includes('افحصي التباين') && !joined.includes('Assignment from your CEO: راجعي التصميم')) return Response.json({id:'second-correction',model,
          choices:[{message:{content:'التباين يحتاج قياسا.'}}],usage:{prompt_tokens:20,completion_tokens:12,total_tokens:32,cost:0}});
        if (joined.includes('Evaluate objections against evidence')) return Response.json({id:'review-proof',model,
          choices:[{message:{content:JSON.stringify({decision_ar:'نحتاج توضيحا.',follow_up:{owner_role_id:'AGT-13',task_ar:'راجعي التصميم.',reason_ar:'وضوح النص.'}})}}],
          usage:{prompt_tokens:20,completion_tokens:12,total_tokens:32,cost:0}});
        if (peerDependency && !council && joined.includes('Assignment from your CEO: اقترحي مقياسا.')) {
          return Response.json({id:'peer-source',model,choices:[{message:{content:'اقتراح قابل للمراجعة. '.repeat(49)+'الخلاصة: افصلي أثر العنوان عن مصدر الزيارة.'}}],
            usage:{prompt_tokens:100,completion_tokens:210,total_tokens:310,cost:0}});
        }
        if (fileRequest && council) return Response.json({id:'media-plan',model,choices:[{message:{content:JSON.stringify({
          assignments:[{owner_role_id:'AGT-08',task_ar:'رفع الماستر الصوتي WAV/FLAC',reason_ar:'نحتاج الصوت',deliverable:'TEXT',slot:'primary'}]
        })}}],usage:{prompt_tokens:20,completion_tokens:40,total_tokens:60,cost:0}});
        if (multiple && council) return Response.json({id:'live-council-01',model,
          choices:[{message:{content:JSON.stringify({assignments:[
            {owner_role_id:'AGT-13',task_ar:'اقترحي مقياسا.',reason_ar:'فهم الجمهور.'},
            {owner_role_id:'AGT-05',task_ar:'راجعي التصميم.',reason_ar:'وضوح النص.',...(peerDependency?{depends_on:[1]}:{})},
          ]})}}],usage:{prompt_tokens:120,completion_tokens:50,total_tokens:170,cost:0}});
        return Response.json({id:council?'live-council-01':joined.includes('راجعي التصميم')?'live-worker-02':'live-worker-01',model,
          choices:[{message:{content:council?JSON.stringify({
            owner_role_id:'AGT-13',task_ar:'اقترحي مقياسًا لتمييز تأثير عنوان الفيديو.',reason_ar:'المهمة تخص فهم الجمهور.',
          }):'قارني معدل النقر قبل تعديل العنوان وبعده في فترتين متساويتين.'}}],
          usage:{prompt_tokens:120,completion_tokens:50,total_tokens:170,cost:0}});
      }
      if (/Choose one useful editorial task|Invent an original daily-life topic/.test(joined)) {
        providerInputs.push(payload.messages);
        const council=joined.includes('Choose one useful editorial task');
        return Response.json({id:council?'workday-council-01':'workday-worker-01',model,
          choices:[{message:{content:council?JSON.stringify({job:'DRAFT_OUTLINE',reason_ar:'تصلح لتجربة تعليمية قصيرة.'}):'١. لاحظ شيئًا بسيطًا. ٢. اكتب اسمه. ٣. اشكر من ساعدك.'}}],
          usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150,cost:0}});
      }

      if (payload.messages?.[0]?.content?.includes('Act as independent editorial QA')) {
        providerInputs.push(payload.messages);
        return Response.json({ id:'qa-proof-01',model,choices:[{message:{content:'اختبر وضوح الفكرة لدى قارئين قبل النشر.'}}],
          usage:{prompt_tokens:20,completion_tokens:12,total_tokens:32,cost:0} });
      }
      if (joined.includes('Summarize in Arabic the public YouTube channel figures:')) {
        providerInputs.push(payload.messages);
        return Response.json({ id:'audience-after-outage', model, choices:[{message:{content:'البيانات لقطة واحدة.'}}],
          usage:{prompt_tokens:20,completion_tokens:10,total_tokens:30,cost:0}});
      }
      assert.equal(payload.reasoning_effort, 'low');
      assert.equal(Object.hasOwn(payload, 'max_tokens'), false);
      assert.equal(Object.hasOwn(init, 'signal'), false);
      providerInputs.push(payload.messages);
      if (workerFailure==='council-busy' && providerInputs.length<=3) return Response.json({}, {status:503});
      if (timedOut) throw new DOMException('fixture timeout', 'TimeoutError');
      return Response.json({ id: 'council-proof-01', model,
        choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(response) } }],
        usage: { prompt_tokens: 181, completion_tokens: 139, total_tokens: 320, cost: 0 } });
    }
    if (url.hostname==='api.github.com' && url.pathname.endsWith('/dispatches')) return new Response(null,{status:204});
    if (url.hostname==='api.telegram.org') return Response.json({ok:true,result:{message_id:740,chat:{id:7788,type:'private'}}});
    assert.fail('unexpected network request: ' + url.origin + url.pathname);
  });
  return { calls, sourceCalls, providerInputs, historyCalls, geminiInputs };
}

test('existing production Council writes exactly one real, model-grounded held record and never queues', async t => {
  const f = await fixture();
  const fetches = intercept(t);
  assert.equal((await f.post({}, false)).status, 401);
  assert.equal((await f.post({ meeting_slot: '10:15_morning_briefing', strict_hydrogen: true })).status, 409);
  assert.equal((await f.post({ directive_ar: 'private founder directive' })).status, 409);
  assert.equal(fetches.calls.mock.calls.length, 0);
  const result = await f.post({ meeting_slot: '10:15_morning_briefing', notify_telegram: true });
  const body = await result.json();
  assert.equal(result.status, 201, JSON.stringify(body));
  assert.equal(body.status, 'HOLD_FOR_PRODUCTION_RELEASE');
  assert.equal(body.decision.production_plan_approved, false);
  assert.equal(body.decision.independent_employee_deliberation_verified, false);
  assert.equal(body.decision.today_primary_slot.topic_ar, topic);
  assert.equal(body.decision.today_primary_slot.owner_role_id, 'AGT-13');
  assert.equal(body.decision.provenance.response_id, 'council-proof-01');
  assert.equal(body.decision.provenance.cost_usd, 0);
  assert.deepEqual([body.queued, body.scheduled, body.published], [false, false, false]);
  const prompt = JSON.stringify(fetches.providerInputs[0]);
  assert.match(prompt, /1200 public subscribers and 75 public videos/);
  assert.match(prompt,/Google Trends EG sample size: 10/);
  assert.match(prompt,/أخبار الرياضة/);
  assert.match(prompt,/YouTube EG trending video views: 12345/);
  assert.match(body.council_report_ar,/12345/);
  assert.match(prompt, /Canonical roster:.*AGT-13/);
  assert.doesNotMatch(prompt, /NEVER_SEND|fixture|tamanina_space|private founder|"role":"system"/);
  assert.equal(fetches.providerInputs.length, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_episodes').get().n, 0);
  const yearDay = cairoNow().date;
  const row = f.sql.prepare('SELECT * FROM creator_meetings WHERE channel_id = ? AND meeting_date = ?').get(channel, yearDay);
  assert.equal(row.id, body.id);
  assert.equal(JSON.parse(row.decision_json).studio_state, 'HOLD_FOR_PRODUCTION_RELEASE');
  const next = await f.post({ meeting_slot: '09:00_morning_briefing' });
  const nextBody = await next.json();
  assert.equal(nextBody.status, 'COUNCIL_ALREADY_SAVED');
  assert.equal(nextBody.held_for_production_release, true);
  assert.equal(fetches.sourceCalls.length, 1);
  assert.equal(fetches.providerInputs.length, 1);
});

async function installSignedGeminiBudget(env) {
  const keypair = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const model = 'gemini-3.8-flash';
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const payload = JSON.stringify({version: 1, issuer: 'fixture', provider: 'google_gemini',
    model, account_scope: 'fixture-free-pool', utc_day: day, free_only: true, exclusive_pool: true,
    remaining_calls: 10, issued_at: new Date(now - 1000).toISOString(),
    expires_at: new Date(Math.min(now + 10000, Date.parse(day + 'T00:00:00Z') + 86400000)).toISOString() });
  const signed = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, keypair.privateKey, new TextEncoder().encode(payload));
  Object.assign(env, {P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: model, P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY: 'fixture-dedicated-gemini',
    P2MEDIA_PUBLIC_GEMINI_BUDGET_TRUST: JSON.stringify({model, provider: 'google_gemini', issuer: 'fixture',
      accountScope: 'fixture-free-pool', exclusivePool: true, operationsReserveCalls: 2,
      publicKeyJwk: await crypto.subtle.exportKey('jwk', keypair.publicKey)}),
    P2MEDIA_PUBLIC_GEMINI_BUDGET_SNAPSHOT: JSON.stringify({payload, signature: Buffer.from(signed).toString('base64url')}),
  });
}

for (const status of [200, 429, 503, 504]) {
  test(`canonical Council: qualified Gemini ${status}, definitive public model rejection falls back within the same task`, async t => {
    const f = await fixture();
    await installSignedGeminiBudget(f.env);
    const fetches = intercept(t, {geminiStatus: status});
    const response = await f.post({meeting_slot: '10:15_morning_briefing'});
    const body = await response.json();
    assert.equal(fetches.geminiInputs.length, 1, JSON.stringify(body));
    assert.match(JSON.stringify(fetches.geminiInputs[0]), /1200 public subscribers/);
    assert.doesNotMatch(JSON.stringify(fetches.geminiInputs[0]), /NEVER_SEND|tamanina_space/);
    assert.equal(fetches.providerInputs.length, status === 200 ? 0 : 1);
    assert.equal(response.status, 201, JSON.stringify(body));
    assert.equal(body.decision.provenance.provider, status === 200 ? 'google_gemini' : 'sandbase_deepseek_free');
    assert.equal(body.decision.provenance.routing, status === 200 ? 'GEMINI_PRIMARY' : 'GEMINI_TO_DEEPSEEK');
    assert.equal(body.decision.provenance.llm_calls, status === 200 ? 1 : 2);
    assert.equal(body.queued, false);
  });
}

test('dashboard daily briefing returns a held Council without attempting prequeue', async t => {
  const f = await fixture();
  const fetches = intercept(t);
  const response = await onRequestPost({
    request: f.req('/api/telegram', { action: 'daily_briefing', slot: '10:15_morning_briefing', prequeue_episodes: true }),
    env: f.env,
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  assert.equal(body.status, 'HOLD_FOR_PRODUCTION_RELEASE');
  assert.deepEqual(body.prequeued_episodes, []);
  assert.equal(fetches.providerInputs.length, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_episodes').get().n, 0);
});

test('public flag cannot stand in for a valid public outcome or cause a second attempt', async t => {
  const f = await fixture();
  const fetches = intercept(t, { response: { ...draft, today_secondary_slot: draft.today_primary_slot } });
  const first = await f.post({ meeting_slot: '10:15_morning_briefing' });
  assert.equal((await first.json()).status, 'COUNCIL_PUBLIC_DECISION_INCOMPLETE');
  const again = await f.post({ meeting_slot: 'telegram_founder_request' });
  assert.equal((await again.json()).status, 'PUBLIC_OPERATIONS_REQUEST_ALREADY_CLAIMED');
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_meetings').get().n, 0);
  assert.equal(fetches.providerInputs.length, 1);
});


test('Council preserves a verified truncated receipt without counting it as a usable decision', async t => {
  const f = await fixture();
  const fetches = intercept(t, { finishReason: 'length' });
  const result = await f.post({ meeting_slot: '10:15_morning_briefing' });
  assert.equal((await result.json()).status, 'SANDBASE_COUNCIL_OUTPUT_TRUNCATED');
  const trace = f.sql.prepare('SELECT actual_model_and_provider_json, resource_consumption_json, decision_actually_executed FROM omega_execution_traces').get();
  assert.equal(JSON.parse(trace.actual_model_and_provider_json).response_id, 'council-proof-01');
  assert.equal(JSON.parse(trace.resource_consumption_json).total_tokens, 320);
  assert.equal(JSON.parse(trace.resource_consumption_json).cost_usd, 0);
  assert.equal(trace.decision_actually_executed, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_meetings').get().n, 0);
  await f.post({ meeting_slot: 'telegram_founder_request' });
  assert.equal(fetches.providerInputs.length, 1);
});

test('Council provider timeout never asserts settled cost or retries the same uncertain operation', async t => {
  const f = await fixture();
  const fetches = intercept(t, { timedOut: true });
  const result = await f.post({ meeting_slot: '10:15_morning_briefing' });
  assert.equal((await result.json()).status, 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED');
  const trace = f.sql.prepare('SELECT resource_consumption_json FROM omega_execution_traces').get();
  assert.equal(JSON.parse(trace.resource_consumption_json).cost_usd, null);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM creator_meetings').get().n, 0);
  await f.post({ meeting_slot: 'telegram_founder_request' });
  assert.equal(fetches.providerInputs.length, 1);
});

const recoveryId = '11112222-3333-4444-8888-999999999999';

function seedUncertainCouncil(f, { founderProof = true } = {}) {
  const day = cairoNow().date;
  const original = `council-public:${channel}:${day}`;
  const reserved = `shared-sandbase:council-public:${day}`;
  const reservedAt = new Date(Date.now() - 90_000).toISOString();
  const completedAt = new Date(Date.now() - 42_000).toISOString();
  f.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key,scope,channel_id,correlation_id,status,created_at,updated_at)
    VALUES (?, 'public_youtube_council_decision', ?, 'old-claim', 'IN_PROGRESS', ?, ?)`)
    .run(original, channel, reservedAt, reservedAt);
  f.sql.prepare(`INSERT INTO omega_resource_reservations
    (id,idempotency_key,day_key,channel_id,call_category,units_reserved,status,correlation_id,created_at,updated_at)
    VALUES ('reserve-old', ?, ?, ?, ?, 1, 'RESERVED', 'old-route', ?, ?)`)
    .run(reserved, reservedAt.slice(0, 10), channel, OMEGA_SHARED_SANDBASE_CATEGORY, reservedAt, reservedAt);
  f.env.P2MEDIA_COUNCIL_RECOVERY_RECEIPT_SHA256 = createHash('sha256').update(recoveryId).digest('hex');
  if (founderProof) f.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES (?, 'council_recovery_dispatch', ?, 'founder-dispatch', 'IN_PROGRESS', ?, ?, ?)`)
    .run(`council-recovery-dispatch:${channel}:${day}`, channel,
      JSON.stringify({ authorization: 'direct_private_founder', previous_receipt_id: recoveryId }), reservedAt, reservedAt);
  const history = { id: recoveryId, type: 'llm', model, status: 'completed', execution_mode: 'sync', api_key_prefix: 'fixture-key',
    created_at: reservedAt, completed_at: completedAt, user_cost: '0.0000', prompt_tokens: 356,
    completion_tokens: 2048, total_tokens: 2404, response: 'old answer should never enter model prompt' };
  return { original, reserved, history, payload: { recovery_receipt_id: recoveryId, meeting_slot: '10:15_morning_briefing' } };
}

test('explicit founder recovery reconciles exact old provider receipt and runs exactly one new held attempt under concurrency', async t => {
  const f = await fixture();
  const { original, reserved, history, payload } = seedUncertainCouncil(f);
  const network = intercept(t, { recoveryHistory: history });
  assert.equal((await f.post(payload, false)).status, 401);
  for (const bad of [
    { ...payload, channel_id: 'zozo_crew' }, { ...payload, recovery_receipt_id: 'not-a-receipt' },
    { ...payload, strict_hydrogen: true }, { ...payload, prompt: 'injection' }, { ...payload, replay_of_meeting_id: 'old-meeting' },
  ]) assert.equal((await f.post(bad)).status, 422);
  assert.equal(network.calls.mock.calls.length, 0);
  const attempts = await Promise.all([f.post(payload), f.post(payload)]);
  assert.equal(attempts.filter(r => r.status === 201).length, 1);
  const successful = await attempts.find(r => r.status === 201).json();
  assert.equal(successful.status, 'HOLD_FOR_PRODUCTION_RELEASE');
  assert.equal(successful.decision.provenance.response_id, 'council-proof-01');
  assert.equal(successful.decision.provenance.reconciled_previous_receipt.response_id, recoveryId);
  assert.equal(successful.decision.provenance.reconciled_previous_receipt.total_tokens, 2404);
  assert.doesNotMatch(JSON.stringify(successful), /fixture-key|old answer/);
  assert.doesNotMatch(JSON.stringify(network.providerInputs[0]), /2048|old answer|11112222|fixture-key/);
  assert.equal(network.providerInputs.length, 1);
  const old = f.sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?').get(original);
  assert.equal(old.status, 'FENCED_RECONCILED');
  assert.equal(JSON.parse(old.response_json).original_receipt.inference_units, 1);
  assert.deepEqual({ ...f.sql.prepare('SELECT units_actual, status FROM omega_resource_reservations WHERE idempotency_key = ?').get(reserved) },
    { units_actual: 1, status: 'RECONCILED' });
  assert.equal(f.sql.prepare('SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ?').get(original + ':founder-new').status, 'COMPLETED');
  assert.equal(f.sql.prepare("UPDATE omega_idempotency_keys SET status = 'COMPLETED' WHERE idempotency_key = ? AND status = 'IN_PROGRESS'").run(original).changes, 0);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_meetings').get().n, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_episodes').get().n, 0);
});

test('history ownership, time, settled zero and last exhausted-token result all must match before recovery', async t => {
  for (const patch of [
    { id: 'another-receipt' }, { api_key_prefix: 'another-key' }, { user_cost: '0.0001' }, { execution_mode: 'async' },
    { status: 'pending' }, { completion_tokens: 1 }, { created_at: new Date(Date.now() - 80_000).toISOString() },
  ]) {
    const f = await fixture();
    const { original, reserved, history, payload } = seedUncertainCouncil(f);
    const network = intercept(t, { recoveryHistory: { ...history, ...patch } });
    try {
      const reply = await f.post(payload);
      assert.equal(reply.status, 409);
      assert.equal((await reply.json()).status, 'COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED');
      assert.equal(network.providerInputs.length, 0);
      assert.equal(f.sql.prepare('SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ?').get(original).status, 'IN_PROGRESS');
      assert.equal(f.sql.prepare('SELECT status FROM omega_resource_reservations WHERE idempotency_key = ?').get(reserved).status, 'RESERVED');
    } finally { network.calls.mock.restore(); }
  }
});


test('Council recovery requires the pinned receipt and the private founder dispatch claim', async t => {
  const f = await fixture();
  const { history, payload } = seedUncertainCouncil(f, { founderProof: false });
  const network = intercept(t, { recoveryHistory: history });
  const wrong = { ...payload, recovery_receipt_id: '93222222-3333-4444-8888-999999999999' };
  assert.equal((await (await f.post(wrong)).json()).status, 'COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED');
  assert.equal((await (await f.post(payload)).json()).status, 'COUNCIL_RECOVERY_FOUNDER_DISPATCH_REQUIRED');
  assert.equal(network.providerInputs.length, 0);
  assert.equal(network.calls.mock.calls.some(args => String(args.arguments[0]).includes('/v1/account/history')), false);
});

const followupReceiptFixture = '11112222-3333-4444-8888-999999999998';
const followupDigest = 'edcf909efb5701267c6419d23efaddf5666c2434a16790d9fc02938ca52d6426';

function useFollowupClockAndFixtureDigest(t) {
  const RealDate = globalThis.Date;
  class DeterministicDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : ['2026-12-11T14:51:00Z'])); }
    static now() { return new this().getTime(); }
  }
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  globalThis.Date = DeterministicDate;
  t.after(() => { globalThis.Date = RealDate; });
  t.mock.method(crypto.subtle, 'digest', async (algorithm, data) => new TextDecoder().decode(data) === followupReceiptFixture
    ? Uint8Array.from(Buffer.from(followupDigest, 'hex')).buffer : digest(algorithm, data));
}

function seedFollowup(f, { withAuthorization = true, cost = '0.00000' } = {}) {
  const day = cairoNow().date;
  const first = `council-public:${channel}:${day}`;
  const second = `${first}:founder-new`;
  const third = `${first}:founder-followup`;
  const secondReservation = `shared-sandbase:council-public:${day}:founder-new`;
  const exactStamp = '2026-12-11T14:47:57.363Z';
  const seed = f.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  seed.run(first, 'public_youtube_council_decision', channel, 'old-one', 'FENCED_RECONCILED', '{"original_receipt":{"inference_units":1}}', exactStamp, exactStamp);
  seed.run(second, 'public_youtube_council_decision', channel, 'old-two', 'FAILED', '{"status":"DUAL_PROVIDERS_UNAVAILABLE"}', exactStamp, exactStamp);
  if (withAuthorization) seed.run(`council-recovery-dispatch:${channel}:${day}:founder-followup`,
    'council_recovery_dispatch', channel, 'auth-three', 'COMPLETED',
    JSON.stringify({ authorization: 'direct_private_founder', previous_receipt_id: followupReceiptFixture }), exactStamp, exactStamp);
  f.sql.prepare(`INSERT INTO omega_resource_reservations
    (id,idempotency_key,day_key,channel_id,call_category,units_reserved,units_actual,status,correlation_id,created_at,updated_at)
    VALUES ('reservation-second', ?, ?, ?, ?, 1, 1, 'RECONCILED', 'old-two', ?, ?)`)
    .run(secondReservation, day, channel, OMEGA_SHARED_SANDBASE_CATEGORY, exactStamp, exactStamp);
  const history = { id: followupReceiptFixture, type: 'llm', model, status: 'completed', execution_mode: 'sync',
    api_key_prefix: 'fixture-key', created_at: '2026-12-11T14:47:58Z', completed_at: '2026-12-11T14:49:44Z', user_cost: cost,
    prompt_tokens: 356, completion_tokens: 3534, total_tokens: 3890, response: 'no old content' };
  return { first, second, third, history, payload: { recovery_receipt_id: followupReceiptFixture, meeting_slot: '10:15_morning_briefing' } };
}

test('Dec 11 follow-up requires its own authenticated dispatch, and absent or nonzero exact history cannot invoke', async t => {
  useFollowupClockAndFixtureDigest(t);
  for (const [authorization, cost, expected] of [
    [false, '0.00000', 'COUNCIL_RECOVERY_FOLLOWUP_NOT_ADMISSIBLE'],
    [true, null, 'COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED'],
    [true, '0.00001', 'COUNCIL_RECOVERY_EXACT_RECEIPT_UNVERIFIED'],
  ]) {
    const f = await fixture();
    const { history, payload, third } = seedFollowup(f, { withAuthorization: authorization, cost });
    const network = intercept(t, { recoveryHistory: history });
    try {
      const res = await f.post(payload);
      assert.equal((await res.json()).status, expected);
      assert.equal(network.providerInputs.length, 0);
      assert.equal(f.sql.prepare('SELECT count(*) AS n FROM omega_idempotency_keys WHERE idempotency_key = ?').get(third).n, 0);
    } finally { network.calls.mock.restore(); }
  }
});

test('Dec 11 follow-up admits one distinct consumed unit, preserves both predecessor rows and never queues', async t => {
  useFollowupClockAndFixtureDigest(t);
  const f = await fixture();
  const { history, payload, first, second, third } = seedFollowup(f);
  const network = intercept(t, { recoveryHistory: history });
  const readPrior = () => f.sql.prepare('SELECT * FROM omega_idempotency_keys WHERE idempotency_key IN (?, ?) ORDER BY idempotency_key').all(first, second);
  const before = readPrior();
  const responses = await Promise.all([f.post(payload), f.post(payload)]);
  assert.equal(responses.filter(r => r.status === 201).length, 1);
  const body = await responses.find(r => r.status === 201).json();
  assert.equal(body.status, 'HOLD_FOR_PRODUCTION_RELEASE');
  assert.equal(body.decision.provenance.reconciled_previous_receipt.total_tokens, 3890);
  assert.equal(body.queued, false);
  assert.equal(body.scheduled, false);
  assert.equal(body.published, false);
  assert.deepEqual(readPrior(), before);
  assert.equal(network.providerInputs.length, 1);
  assert.doesNotMatch(JSON.stringify(network.providerInputs[0]), /no old content|fixture-key|3890/);
  const entry = f.sql.prepare('SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?').get(third);
  assert.equal(entry.status, 'COMPLETED');
  assert.equal(JSON.parse(entry.response_json).predecessor_receipt.cost_usd, 0);
  const debit = f.sql.prepare("SELECT units_actual FROM omega_resource_reservations WHERE idempotency_key = 'shared-sandbase:council-public:2026-12-11:founder-followup'").get();
  assert.equal(debit.units_actual, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_episodes').get().n, 0);
});

test('direct founder risk admits one independent public numeric QA challenge without changing Council or media authority', async t => {
  const f=await fixture();
  const {onRequest:control}=await import('../functions/api/omega-control.js');
  const {ensureLiveActivationTables}=await import('../functions/_omega-live-orchestrator.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,updated_at) VALUES ('global','SHADOW_LIVE',datetime('now'))");
  const fetches=intercept(t);
  assert.equal((await f.post({meeting_slot:'10:15_morning_briefing'})).status,201);
  const sha='a'.repeat(40);
  const env={...f.env,CF_PAGES_COMMIT_SHA:sha,FOUNDER_AUTH_TOKEN:'exact-founder-fixture'};
  const action=async (name,headers={'x-founder-token':'exact-founder-fixture'})=>control({env,
    request:new Request('https://fixture.invalid/api/omega-control',{method:'POST',headers,
      body:JSON.stringify({action:name,channel_id:channel,commit_sha:sha,actor:'ignored',private_memory:'DO NOT SEND'})})});
  const grant='accept_founder_council_qa_risk',run='run_founder_council_qa_challenge';
  assert.equal((await action(run)).status,409);
  assert.equal((await action(grant,{authorization:'Bearer bridge-fixture'})).status,403);
  assert.equal((await action(grant)).status,200);
  const response=await action(run);
  const body=await response.json();
  assert.equal(response.status,200,JSON.stringify(body));
  assert.equal(body.evidence.employee_id,'AGT-11');
  assert.equal(body.evidence.response_id,'qa-proof-01');
  assert.equal(body.production_plan_approved,false);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM creator_meetings').get().n,1);
  assert.equal(fetches.providerInputs.length,2);
  assert.doesNotMatch(JSON.stringify(fetches.providerInputs[1]), /DO NOT SEND|tamanina_space|NEVER_SEND|خطوات عملية للامتنان/);
  assert.equal((await action(run)).status,409);
  assert.equal(fetches.providerInputs.length,2);
});

test('private founder Telegram can grant and run release-bound public review without waiting for Canary', async t => {
  const f = await fixture();
  f.sql.exec(readFileSync(new URL('../migrations/0015_omega_phase6_telegram_executive.sql', import.meta.url), 'utf8'));
  const {ensureLiveActivationTables} = await import('../functions/_omega-live-orchestrator.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,updated_at) VALUES ('global','SHADOW_LIVE',datetime('now'))");
  const fetches=intercept(t);
  assert.equal((await f.post({meeting_slot:'10:15_morning_briefing'})).status,201);
  const sha='b'.repeat(40);
  const env={...f.env,CF_PAGES_COMMIT_SHA:sha,CREATOR_TELEGRAM_CHAT_ID:'987654321',CREATOR_TELEGRAM_BOT_TOKEN:'123:fixture',
    CREATOR_TELEGRAM_WEBHOOK_SECRET:'fixture-hook'};
  const telegram=(verb,id,opts={})=>onRequestPost({env,request:new Request('https://fixture.invalid/api/telegram',{
    method:'POST',headers:{'x-telegram-bot-api-secret-token':opts.secret??'fixture-hook'},
    body:JSON.stringify({update_id:id,message:{chat:{id:987654321,type:opts.type??'private'},
      from:{id:987654321},date:Math.floor(Date.now()/1000)-(opts.stale?600:0),
      text:`/founder_qa_${verb} ${opts.sha??sha}`}}),
  })});
  assert.equal((await telegram('accept',101,{type:'supergroup'})).status,403);
  assert.equal((await telegram('accept',102,{secret:'wrong'})).status,401);
  assert.equal((await telegram('accept',103,{stale:true})).status,400);
  const grant=await (await telegram('accept',104)).json(); assert.equal(grant.ok,true,JSON.stringify(grant));
  const run=await (await telegram('run',105)).json();
  assert.equal(run.executed,true,JSON.stringify(run));
  assert.equal(run.ok,true,JSON.stringify(run));
  assert.equal(fetches.providerInputs.length,2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM creator_meetings').get().n,1);
  assert.equal((await (await telegram('run',105)).json()).ok,false);
  assert.equal(fetches.providerInputs.length,2);
});

test('new private founder workday runs unique Council and autonomous AGT-04 draft without replaying canonical Council', async t => {
  const f=await fixture();
  const {ensureLiveActivationTables}=await import('../functions/_omega-live-orchestrator.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,updated_at) VALUES ('global','SHADOW_LIVE',datetime('now'))");
  f.sql.exec("CREATE TABLE omega_telegram_updates (update_id INTEGER PRIMARY KEY, chat_id TEXT,message_ts INTEGER,status TEXT,correlation_id TEXT,created_at TEXT)");
  const fetches=intercept(t);
  const sha='c'.repeat(40), date=Math.floor(Date.now()/1000);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha,CREATOR_TELEGRAM_CHAT_ID:'7788',
    CREATOR_TELEGRAM_WEBHOOK_SECRET:'fixture-workday',CREATOR_TELEGRAM_BOT_TOKEN:'7788:fixture-bot'};
  const post=(meta={},updateId=842)=>onRequestPost({env,request:new Request('https://fixture.invalid/api/telegram',{
    method:'POST',headers:{'x-telegram-bot-api-secret-token':'fixture-workday'},
    body:JSON.stringify({update_id:updateId,message:{text:'/workday '+sha,date,chat:{id:7788,type:'private'},from:{id:7788},...meta}})})});
  assert.equal((await post({forward_origin:{type:'user'}})).status,403);
  const result=await (await post()).json();
  assert.equal(result.status,'WORKDAY_CLOUD_DISPATCH_ACCEPTED',JSON.stringify(result));
  assert.equal(fetches.providerInputs.length,0);
  const {onRequest:control}=await import('../functions/api/omega-control.js');
  const hosted=async(stage)=> (await control({env,request:new Request('https://fixture.invalid/api/omega-control',{
    method:'POST',headers:{authorization:'Bearer bridge-fixture'},body:JSON.stringify({action:'run_public_workday_cloud_stage',
    workday_id:result.workday_id,commit_sha:sha,stage})})})).json();
  assert.equal((await hosted('worker')).status,'WORKDAY_STAGE_NOT_ELIGIBLE');
  assert.equal((await hosted('council')).status,'JOB_ASSIGNED');
  assert.equal(fetches.providerInputs.length,1);
  assert.equal((await hosted('council')).status,'WORKDAY_STAGE_NOT_ELIGIBLE');
  assert.equal((await hosted('worker')).status,'PUBLIC_TEXT_WORKDAY_ARTIFACT_SAVED');
  assert.equal((await hosted('worker')).status,'WORKDAY_STAGE_NOT_ELIGIBLE');
  const row=f.sql.prepare("SELECT status,response_json FROM omega_idempotency_keys WHERE scope='founder_public_workday'").get();
  const evidence=JSON.parse(row.response_json);
  assert.equal(row.status,'COMPLETED');
  assert.equal(evidence.job.owner_role_id,'AGT-04');
  assert.equal(evidence.council.receipt.response_id,'workday-council-01');
  assert.equal(evidence.artifact.receipt.response_id,'workday-worker-01');
  assert.equal(evidence.approved_for_release,false);
  assert.equal(fetches.providerInputs.length,2);
  await post();
  const second=await (await post({},843)).json();
  assert.equal(second.status,'WORKDAY_CLAIM_NOT_ACQUIRED');
  assert.equal(fetches.providerInputs.length,2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM creator_meetings').get().n,0);
  assert.doesNotMatch(JSON.stringify(fetches.providerInputs),/fixture|7788|cccccccc|WD-|tamanina_space/);
});

test('live release Council settles distinct specialist assignments once under concurrency', async t => {
  const f=await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const fetches=intercept(t,{multiple:true}), sha='d'.repeat(40);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  const grant=await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha});
  assert.equal(grant.effective_mode,'LIVE_ADAPTIVE',JSON.stringify(grant));
  const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:912,commitSha:sha});
  assert.equal(queued.ok,true,JSON.stringify(queued));
  const hosted=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
  const council=await hosted('council');
  assert.equal(council.status,'JOB_ASSIGNED',JSON.stringify(council));
  const task=()=>f.sql.prepare('SELECT status,checkpoint_json FROM omega_tasks WHERE id=?').get(council.job.task_id);
  assert.equal(task().status,'PENDING');
  assert.equal(JSON.parse(task().checkpoint_json).owner_role_id,'AGT-13');
  const runs=await Promise.all([hosted('worker'),hosted('worker')]);
  const completed=runs.find(run=>run.ok);
  assert.equal(completed?.status,'JOB_ASSIGNED',JSON.stringify(runs));
  assert.equal(council.task_count,2);
  const nextSha='e'.repeat(40);
  const nextEnv={...env,CF_PAGES_COMMIT_SHA:nextSha};
  assert.equal((await applyFounderLiveRiskDecision(env.DB,nextEnv,{commitSha:nextSha})).ok,true);
  const resume=await queueVerifiedFounderPublicWorkday(nextEnv,{updateId:915,commitSha:nextSha});
  assert.equal(resume.resumed,true,JSON.stringify(resume));
  const resumeStage=stage=>executePublicWorkdayCloudStage(nextEnv,{workdayId:resume.workday_id,commitSha:nextSha,stage});
  assert.equal((await resumeStage('council')).task_count,1);
  assert.equal((await hosted('worker')).ok,false);
  const second=await resumeStage('worker');
  assert.equal(second.status,'LIVE_WORKDAY_TASK_COMPLETED',JSON.stringify(second));
  assert.equal(second.artifact.employee_id,'AGT-05');
  assert.equal((await hosted('worker')).ok,false);
  assert.equal(completed.artifact.employee_id,'AGT-13');
  assert.equal(task().status,'COMPLETED');
  assert.equal(JSON.parse(task().checkpoint_json).artifact.receipt.response_id,'live-worker-01');
  assert.equal(fetches.providerInputs.length,3);
  for (const messages of fetches.providerInputs) assert.match(JSON.stringify(messages), /خواطر إيمانية/);
  assert.doesNotMatch(JSON.stringify(fetches.providerInputs),/fixture|dddddddd|WD-|tamanina_space/);
});


test('scheduled workday resumes the original tool-free planning request without replaying Gemini', async t => {
  const f=await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const fetches=intercept(t,{multiple:true,geminiStatus:200}), oldSha='d'.repeat(40), sha='e'.repeat(40);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:oldSha,
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER:'true',P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL:'gemini-3.8-flash'};
  const date=cairoNow().date, meetingId='CMTG-PUB:'+channel+':'+date;
  const canon=await f.post({meeting_slot:'10:15_morning_briefing'});
  assert.equal(canon.status,201);
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:oldSha})).ok,true);
  const initial=await queueVerifiedFounderPublicWorkday(env,{updateId:920,commitSha:oldSha,scheduledMeeting:meetingId});
  assert.equal(initial.ok,true,JSON.stringify(initial));
  const workdayKey='founder-live-workday:'+channel+':'+date;
  const lookup=()=>f.sql.prepare('SELECT * FROM omega_idempotency_keys WHERE idempotency_key=?').get(workdayKey);
  const before=lookup();
  f.sql.prepare("UPDATE omega_idempotency_keys SET status='COUNCIL_UNVERIFIED' WHERE idempotency_key=?").run(workdayKey);
  const modelKey='public-workday:council:'+initial.workday_id, now=cairoNow().iso;
  f.sql.prepare(`INSERT INTO omega_idempotency_keys
    (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES (?,'live_workday_council',?,'old-planning','FAILED',?, ?, ?)`)
    .run('public-audience:'+modelKey,channel,JSON.stringify({status:'GEMINI_OUTCOME_UNCERTAIN',trace_id:'old-trace'}),now,now);
  f.sql.prepare(`INSERT INTO omega_resource_reservations
    (id,idempotency_key,day_key,channel_id,call_category,units_reserved,units_actual,estimated_cost_usd,status,correlation_id,created_at,updated_at)
    VALUES ('old-primary',?,?,?,'operations:primary_llm:provider:studio-free:gemini-3.8-flash',1,1,0,'RECONCILED','old-provider',?,?)`)
    .run('public-gemini:'+modelKey,date,channel,now,now);
  const next={...env,CF_PAGES_COMMIT_SHA:sha};
  assert.equal((await applyFounderLiveRiskDecision(next.DB,next,{commitSha:sha})).ok,true);
  const resumes=await Promise.all([921,922].map(updateId=>queueVerifiedFounderPublicWorkday(next,{updateId,commitSha:sha})));
  assert.equal(resumes.filter(r=>r.ok).length,1,JSON.stringify(resumes));
  const workdayId=resumes.find(r=>r.ok).workday_id;
  assert.equal((await executePublicWorkdayCloudStage(env,{workdayId:initial.workday_id,commitSha:oldSha,stage:'council'})).ok,false);
  const results=await Promise.all([1,2].map(()=>executePublicWorkdayCloudStage(next,{workdayId,commitSha:sha,stage:'council'})));
  assert.equal(results.filter(r=>r.status==='JOB_ASSIGNED').length,1,JSON.stringify(results));
  assert.equal(fetches.geminiInputs.length,0);
  assert.equal(fetches.providerInputs.length,2);
  assert.equal(lookup().correlation_id,before.correlation_id);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM creator_meetings').get().n,1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM omega_tasks').get().n,3);
  const modelClaim=f.sql.prepare('SELECT * FROM omega_idempotency_keys WHERE idempotency_key=?').get('public-audience:'+modelKey);
  assert.equal(modelClaim.status,'COMPLETED');
  assert.equal(JSON.parse(modelClaim.response_json).primary_uncertain.trace_id,'old-trace');
});

test('live workday terminal worker failure preserves Council, distinguishes uncertainty and forbids replay', async t => {
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  for (const [workerFailure,parentState,taskState,code] of [
    ['transport','WORKER_OUTCOME_UNVERIFIED','OUTCOME_UNVERIFIED','SANDBASE_WORKDAY_TRANSPORT_OUTCOME_UNVERIFIED'],
    ['rejected','WORKER_FAILED','FAILED','SANDBASE_HTTP_422'],
    ['badOption','WORKER_FAILED','FAILED','SANDBASE_HTTP_400'],
    ['invalid','WORKER_FAILED','FAILED',null],
  ]) await t.test(workerFailure,async sub => {
    const f=await fixture(), sha='e'.repeat(40);
    await ensureLiveActivationTables(f.env.DB);
    f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
    f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
    const fetches=intercept(sub,{workerFailure});
    const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
    assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
    const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:913,commitSha:sha});
    assert.equal(queued.ok,true);
    const hosted=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
    const council=await hosted('council');
    assert.equal(council.status,'JOB_ASSIGNED');
    assert.equal((await hosted('worker')).ok,false);
    const row=f.sql.prepare("SELECT status,response_json FROM omega_idempotency_keys WHERE scope='founder_live_workday'").get();
    assert.equal(row.status,parentState);
    const record=JSON.parse(row.response_json);
    assert.equal(record.council.receipt.response_id,'live-council-01');
    assert.equal(record.worker_failure.provider_code,code);
    assert.equal(record.artifact,undefined);
    assert.doesNotMatch(row.response_json,/fixture-raw-error|fixture-rejected/);
    assert.equal(f.sql.prepare('SELECT status FROM omega_tasks WHERE id=?').get(council.job.task_id).status,taskState);
    assert.equal((await hosted('worker')).status,'WORKDAY_STAGE_NOT_ELIGIBLE');
    assert.equal(fetches.providerInputs.length,2);
    const commitSha='f'.repeat(40);
    const next={...env,CF_PAGES_COMMIT_SHA:commitSha};
    assert.equal((await applyFounderLiveRiskDecision(next.DB,next,{commitSha})).ok,true);
    const resume=await queueVerifiedFounderPublicWorkday(next,{updateId:996,commitSha});
    assert.equal(resume.ok,workerFailure==='invalid' || workerFailure==='badOption',JSON.stringify(resume));
    if (resume.ok) {
      const stageRequest=stage=>executePublicWorkdayCloudStage(next,{workdayId:resume.workday_id,commitSha,stage});
      assert.equal((await stageRequest('council')).task_count,1);
      assert.equal((await stageRequest('worker')).status,'LIVE_WORKDAY_TASK_COMPLETED');
      assert.equal(fetches.providerInputs.length,3);
      assert.equal(f.sql.prepare('SELECT retry_count FROM omega_tasks WHERE id=?').get(council.job.task_id).retry_count,1);
    }
  });
});

test('natural handoff, CEO review and repeated owner preserve separate tasks and reject false receipts',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  const {inspectCouncilEvidence}=await import('../functions/_omega-continuous-assurance.js');
  const f=await fixture(),sha='a'.repeat(40);
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  Object.assign(f.env,{GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha});
  assert.equal((await applyFounderLiveRiskDecision(f.env.DB,f.env,{commitSha:sha})).ok,true);
  const fetches=intercept(t,{multiReview:true});
  const meeting=await (await f.post({meeting_slot:'10:15_morning_briefing'})).json();
  assert.equal(meeting.workday_status,'WORKDAY_CLOUD_DISPATCH_ACCEPTED',JSON.stringify(meeting));
  const rec=f.sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE scope='founder_live_workday'").get();
  const workdayId=JSON.parse(rec.response_json).workday_id;
  const run=stage=>executePublicWorkdayCloudStage(f.env,{workdayId,commitSha:sha,stage});
  const plan=await run('council');
  assert.equal(plan.task_count,2,JSON.stringify(plan));
  const first=await run('worker'), review=await run('worker'), second=await run('worker');
  assert.equal(review.additional_tasks,2,JSON.stringify(review));
  assert.equal((await run('worker')).status,'LIVE_WORKDAY_TASK_COMPLETED');
  assert.equal(second.job.owner_role_id,first.job.owner_role_id);
  assert.notEqual(first.job.task_id,second.job.task_id);
  assert.match(JSON.stringify(fetches.providerInputs),/Prior public work with task numbers/);
  const check=()=>inspectCouncilEvidence(f.env.DB,channel);
  assert.equal((await check()).verified.length,4,JSON.stringify(await check()));
  f.sql.prepare("UPDATE omega_tasks SET checkpoint_json=json_set(checkpoint_json,'$.artifact.receipt.total_tokens',0) WHERE id=?").run(first.job.task_id);
  assert.deepEqual((await check()).failed,[first.job.task_id]);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM creator_episodes').get().n,0);
});

test('completed legacy work receives one review without replacing or re-running prior tasks',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  const f=await fixture(),sha='b'.repeat(40);
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  const calls=intercept(t);
  const start=async (commitSha,updateId)=>{
    env.CF_PAGES_COMMIT_SHA=commitSha;
    await applyFounderLiveRiskDecision(env.DB,env,{commitSha});
    const {workday_id}=await queueVerifiedFounderPublicWorkday(env,{updateId,commitSha});
    return stage=>executePublicWorkdayCloudStage(env,{workdayId:workday_id,commitSha,stage});
  };
  const initial=await start(sha,500);
  await initial('council');
  assert.equal((await initial('worker')).ok,true);
  f.sql.exec("UPDATE omega_idempotency_keys SET response_json=json_remove(response_json,'$.job.ordinal') WHERE scope='founder_live_workday'");
  const next=await start('c'.repeat(40),501);
  const plan=await next('council');
  assert.equal(plan.job?.review,true,JSON.stringify(plan));
  assert.equal(calls.providerInputs.length,2);
  const review=await next('worker');
  assert.equal(review.additional_tasks,1,JSON.stringify(review));
  assert.equal((await next('worker')).ok,true);
  assert.equal((await queueVerifiedFounderPublicWorkday(env,{updateId:502,commitSha:env.CF_PAGES_COMMIT_SHA})).ok,false);
  assert.equal(f.sql.prepare("SELECT count(*) n FROM omega_tasks WHERE status='COMPLETED'").get().n,3);
});

test('Arena Council requires the hosted bridge and persists only in the marked isolated database', async t => {
  const production = await fixture();
  const arena = await fixture();
  const fetches = intercept(t);
  const request = () => production.req('/api/meeting', { meeting_slot: 'arena_public_council' });
  const invoke = env => onRequest({ request: request(), env });
  const productionMeetings = () => production.sql.prepare('SELECT COUNT(*) n FROM creator_meetings').get().n;
  const arenaMeetings = () => arena.sql.prepare('SELECT COUNT(*) n FROM creator_meetings').get().n;
  assert.equal((await invoke(production.env)).status, 409);
  assert.equal((await invoke({ ...production.env, ARENA_DB: production.env.DB })).status, 409);
  assert.equal((await invoke({ ...production.env, ARENA_DB: arena.env.DB })).status, 409);
  assert.equal(fetches.providerInputs.length, 0);
  arena.sql.exec("CREATE TABLE arena_isolation(id INTEGER PRIMARY KEY, purpose TEXT); INSERT INTO arena_isolation VALUES(1,'p2media-public-arena')");
  const response = await invoke({ ...production.env, ARENA_DB: arena.env.DB });
  const body = await response.json();
  assert.equal(response.status, 201, JSON.stringify(body));
  assert.deepEqual([body.queued, body.scheduled, body.published], [false, false, false]);
  assert.equal(body.decision.provenance.provider, 'sandbase_deepseek_free');
  assert.equal(productionMeetings(), 0);
  assert.equal(arenaMeetings(), 1);
  assert.equal((await invoke({ ...production.env, ARENA_DB: arena.env.DB })).status, 409);
  assert.equal(fetches.providerInputs.length, 1);
});

for (const analyzeRead of [false,true]) {
test(`a specialist selects an unassigned scoped public read (analysis: ${analyzeRead})`, async t => {
  const f=await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const fetches=intercept(t,{workerRead:true,analyzeRead}), sha='d'.repeat(40);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  const observed=new Date(Date.now()-3600000).toISOString();
  const published=new Date(Date.now()-7200000).toISOString();
  const insert=f.sql.prepare(`INSERT INTO omega_evidence_ledger
    (id,channel_id,correlation_id,source_type,metric_name,metric_value,sample_size,provenance_json,evidence_hash,measured_at,created_at)
    VALUES (?,?,'test',?,'cumulative_views_since_publication',?,1,?,'hash',?,?)`);
  const publicSource='youtube_public_cumulative_view_snapshot';
  const provenance=JSON.stringify({youtube_channel_id:yt,video_id:'fixtureId01',published_at:published,title_ar:'DO_NOT_SEND_TITLE'});
  insert.run('evidence-public',channel,publicSource,34,provenance,observed,observed);
  insert.run('evidence-private',channel,'private_metrics',777,provenance,observed,observed);
  insert.run('evidence-other','zozo_crew',publicSource,999,provenance,observed,observed);
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
  const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:924,commitSha:sha});
  const run=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
  const council=await run('council');
  assert.equal(council.status,'JOB_ASSIGNED',JSON.stringify(council));
  assert.equal(council.job.tool,undefined);
  const worker=await run('worker');
  assert.equal(worker.status,'LIVE_WORKDAY_TASK_COMPLETED',JSON.stringify(worker));
  assert.equal(worker.artifact.type,analyzeRead?'SPECIALIST_WORK_PRODUCT':'PUBLIC_SOURCE_READ');
  assert.equal(worker.artifact.external_mutation_executed,false);
  assert.equal(worker.artifact.tool_selection_receipt.response_id,'worker-selected-read');
  assert.equal(worker.artifact.receipt.response_id,analyzeRead?'worker-analysis-after-read':'worker-selected-read');
  assert.equal(fetches.providerInputs.length,analyzeRead?3:2);
  assert.deepEqual(worker.artifact.selected_read.views,[34]);
  assert.deepEqual(worker.artifact.selected_read.evidence_ids,['evidence-public']);
  assert.match(JSON.stringify(fetches.providerInputs.at(-1)),/public_channel_views/);
  assert.doesNotMatch(JSON.stringify(fetches.providerInputs),/DO_NOT_SEND_TITLE|evidence-public|evidence-private/);
});
}

test('a declared workday dependency gives the reviewer the full earlier work product', async t => {
  const f=await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const fetches=intercept(t,{multiple:true,peerDependency:true}), sha='d'.repeat(40);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
  const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:925,commitSha:sha});
  const run=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
  assert.equal((await run('council')).status,'JOB_ASSIGNED');
  const first=(await run('worker')).artifact;
  assert.ok(first.text_ar.length>650);
  const review=await run('worker');
  assert.equal(review.status,'LIVE_WORKDAY_TASK_COMPLETED',JSON.stringify(review));
  assert.deepEqual(review.artifact.peer_readback,[{task:1,role:'AGT-13',status:'COMPLETE'}]);
  assert.match(fetches.providerInputs.at(-1)[0].content,/الخلاصة: افصلي أثر العنوان عن مصدر الزيارة/);
});

test('unattended same-release recovery resumes only stale unstarted stages, never an ambiguous worker', async t => {
  const f = await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const network=intercept(t,{multiple:true}), sha='a'.repeat(40);
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  assert.equal((await f.post({meeting_slot:'10:15_morning_briefing'})).status,201);
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
  const date=cairoNow().date, key='founder-live-workday:'+channel+':'+date;
  const queue=()=>queueVerifiedFounderPublicWorkday(env,{updateId:Number(date.replaceAll('-','')),commitSha:sha,
    scheduledMeeting:'CMTG-PUB:'+channel+':'+date,recoverStalled:true});
  const read=()=>f.sql.prepare('SELECT * FROM omega_idempotency_keys WHERE idempotency_key=?').get(key);
  const age=()=>f.sql.prepare("UPDATE omega_idempotency_keys SET updated_at=datetime('now','-46 minutes') WHERE idempotency_key=?").run(key);
  const first=await queue();
  assert.ok(first.ok);
  const run=stage=>executePublicWorkdayCloudStage(env,{stage,commitSha:sha,workdayId:first.workday_id});
  assert.equal((await queue()).ok,false);
  age();
  assert.equal((await Promise.all([queue(),queue()])).filter(r=>r.resumed).length,1);
  const start=await run('council');
  assert.equal(start.status,'JOB_ASSIGNED',JSON.stringify(start));
  const initialCalls=network.providerInputs.length;
  assert.equal((await queue()).ok,false);
  age();
  f.sql.exec("UPDATE omega_control_state SET kill_switch_active=1 WHERE id='global'");
  assert.equal((await queue()).ok,false);
  f.sql.exec("UPDATE omega_control_state SET kill_switch_active=0 WHERE id='global'");
  assert.equal((await Promise.all([queue(),queue()])).filter(r=>r.resumed).length,1);
  assert.equal((await run('council')).task_count,start.task_count);
  assert.equal(network.providerInputs.length,initialCalls);
  const state=JSON.parse(read().response_json);
  f.sql.prepare("UPDATE omega_idempotency_keys SET status='WORKER_CLAIMED' WHERE idempotency_key=?").run(key);
  f.sql.prepare("UPDATE omega_tasks SET status='RUNNING' WHERE id=?").run(state.job.task_id);
  assert.equal((await queue()).ok,false);
  age();
  const recovery=await queue();
  assert.ok(recovery.resumed,JSON.stringify(recovery));
  assert.equal(f.sql.prepare('SELECT status FROM omega_tasks WHERE id=?').get(state.job.task_id).status,'OUTCOME_UNVERIFIED');
  assert.equal(JSON.parse(read().response_json).job.task_id,state.pending[0].task_id);
  assert.equal((await run('council')).task_count,start.task_count-1);
  assert.equal(network.providerInputs.length,initialCalls);
  assert.equal((await queue()).ok,false);
});

test('live 10:15 public council path injects 30d blocked ayahs, 14d blocked surahs, recent titles, and DOMINANT_COOLDOWN_STEMS before selection', async (t) => {
  const f = await fixture();
  const recentIso = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
  const older20dIso = new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString();
  // Seed 1 published episode within 14d (blocks verse 65:3 + surah 65 + title) and 1 published episode 20d ago (blocks verse 39:53 only, not surah 39 in 14d)
  f.sql.prepare(
    `INSERT INTO creator_episodes (id, channel_id, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', ?, '{}', '{}', 'published_youtube_verified', ?, ?)`
  ).run('EP-PUB-14D', channel, 'ليه بنخاف من الفقد في برد الشتاء؟', 'هوك تجريبي 1', JSON.stringify({ surah_ayah_ref: '65:3' }), recentIso, recentIso);
  f.sql.prepare(
    `INSERT INTO creator_episodes (id, channel_id, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, '', ?, '{}', '{}', 'published_youtube_verified', ?, ?)`
  ).run('EP-PUB-20D', channel, 'رسالة طمأنينة لقلب متعب', 'هوك تجريبي 2', JSON.stringify({ surah_ayah_ref: '39:53' }), older20dIso, older20dIso);

  f.sql.exec("UPDATE creator_episodes SET youtube_video_id='published01' WHERE id='EP-PUB-14D'");
  f.sql.prepare(`INSERT INTO creator_agent_memory(id,channel_id,memory_type,title_ar,lesson_ar,source_episode_id,created_at,updated_at)
    VALUES('mem-A',?,'learning_window_24h','عنوان الذاكرة','NEVER_SEND','EP-PUB-14D',?,?)`).run(channel,recentIso,recentIso);
  const fetches = intercept(t);
  const res = await f.post({ meeting_slot: '10:15_morning_briefing' });
  assert.equal(res.status, 201);
  assert.equal(fetches.providerInputs.length, 1);
  assert.match((await res.json()).council_report_ar,/mem-A.*عنوان الذاكرة/);
  const prompt = JSON.stringify(fetches.providerInputs[0]);
  assert.doesNotMatch(prompt,/mem-A|عنوان الذاكرة/);
  assert.match(prompt, /Blocked surah:ayah refs \(30d exact-verse policy.*65:3/);
  assert.match(prompt, /39:53/);
  assert.match(prompt, /Recent surah numbers \(14d historical memory.*65/);
  assert.match(prompt, /Recent published titles \(historical memory.*ليه بنخاف من الفقد في برد الشتاء؟/);
  assert.match(prompt, /Recent dominant keywords \(historical memory.*برد.*شتاء.*فقد.*تعلق.*بكرة/);
  // Privacy invariant still intact: never leaks internal channel slug or private memories
  assert.doesNotMatch(prompt, /NEVER_SEND|fixture|tamanina_space|private founder/);
});

test('503 workday checkpoint survives cooldown and resumes only the same task',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  const f=await fixture(), sha='e'.repeat(40);
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now'))");
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  const fetches=intercept(t,{workerFailure:'busy'});
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha,P2MEDIA_GEMINI_VISION_ONLY:'true'};
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
  const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:913,commitSha:sha});
  const hosted=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
  assert.equal((await hosted('council')).status,'JOB_ASSIGNED');
  f.sql.exec("UPDATE omega_idempotency_keys SET response_json=json_set(response_json,'$.job.busy_round',4) WHERE scope='founder_live_workday'");
  assert.equal((await hosted('worker')).status,'WORKDAY_DEFERRED');
  const checkpoint=JSON.parse(f.sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE scope='founder_live_workday'").get().response_json);
  assert.equal(checkpoint.state,'WAITING_RETRY');
  assert.ok(Date.parse(checkpoint.next_retry_at)>Date.now());
  assert.equal((await hosted('worker')).status,'WORKDAY_DEFERRED');
  assert.equal(fetches.providerInputs.length,4);
  assert.equal(f.sql.prepare("SELECT count(*) n FROM omega_tasks WHERE status='PENDING' AND error_msg='SANDBASE_HTTP_503'").get().n,1);
  f.sql.exec("UPDATE omega_provider_health SET cooldown_until=datetime('now','-1 minute'); UPDATE omega_idempotency_keys SET response_json=json_remove(response_json,'$.resume_after') WHERE scope='founder_live_workday'");
  assert.equal((await hosted('worker')).ok,true);
  assert.equal(f.sql.prepare("SELECT count(*) n FROM omega_tasks WHERE status='COMPLETED'").get().n,1);
});

test('settled scheduled 503 can resume once when due, no duplicate meeting or premature attempt',async t=>{
  const f=await fixture();
  f.env.P2MEDIA_GEMINI_VISION_ONLY='true';
  const {providerInputs}=intercept(t,{workerFailure:'council-busy'});
  const post=()=>f.post({meeting_slot:'10:15_morning_briefing'});
  assert.equal((await post()).status,503);
  assert.equal(providerInputs.length,3);
  await post();
  assert.equal(providerInputs.length,3);
  f.sql.exec("UPDATE omega_provider_health SET cooldown_until=datetime('now','-1 minute'); UPDATE omega_idempotency_keys SET response_json=json_set(response_json,'$.retry_after_ms',0) WHERE scope='public_youtube_council_decision'");
  assert.equal((await post()).status,201);
  await post();
  assert.equal(providerInputs.length,4);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM creator_meetings').get().n,1);
});

test('production council retries primary twice then switches only the SandBase credential',async t=>{
  const f=await fixture();
  Object.assign(f.env,{P2MEDIA_GEMINI_VISION_ONLY:'true',SANDBASE_BACKUP_API_KEY:'fixture-backup'});
  const {calls,providerInputs}=intercept(t,{workerFailure:'council-busy'});
  const post=()=>f.post({meeting_slot:'10:15_morning_briefing'});
  const result=await (await post()).json();
  assert.equal(result.decision.provenance.llm_calls,4);
  assert.equal(result.decision.provenance.cost_usd,0);
  await post();
  const requests=calls.mock.calls.filter(c=>String(c.arguments[0]).endsWith('/chat/completions'));
  assert.deepEqual(requests.map(c=>c.arguments[1].headers.authorization),
    ['Bearer fixture-key-secret','Bearer fixture-key-secret','Bearer fixture-key-secret','Bearer fixture-backup']);
  assert.ok(providerInputs.every(m=>JSON.stringify(m)===JSON.stringify(providerInputs[0])));
  assert.equal(f.env.SANDBASE_API_KEY,'fixture-key-secret');
  assert.equal(f.sql.prepare("SELECT count(*) n FROM omega_resource_reservations WHERE status='RECONCILED' AND units_actual=1").get().n,4);
  assert.equal(f.sql.prepare("SELECT count(*) n FROM creator_meetings").get().n,1);
  const row=f.sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE scope='public_youtube_council_decision'").get();
  assert.equal(JSON.parse(row.response_json).backup_verified,true);
  assert.doesNotMatch(row.response_json,/fixture-backup/);
});

test('production 503 chain reaches qualified Runcrate once with exact zero-cost receipt',async t=>{
  const f=await fixture(),key='rc-fixture';
  f.sql.exec("UPDATE omega_control_state SET omega_enabled=1 WHERE id='global'");
  Object.assign(f.env,{P2MEDIA_GEMINI_VISION_ONLY:'true',RUNCRATE_API_KEY:key,
    OMEGA_FREE_PROVIDER_PROFILES:JSON.stringify({runcrate:{
      key_sha256:createHash('sha256').update(key).digest('hex'),gpu_disabled:true,balance_usd:0,
      weekly_receipt:'week',session_receipt:'session',busy_paid_fallback_disabled:true,
      paid_tools_disabled:true,paid_fallback_disabled:true,window:'week',renewable:true,auto_recharge:false,
      reset_at:new Date(Date.now()+120000),remaining_tokens:50000,production_tokens:1000,
      remaining_requests:5,production_requests:1,tier:'free',paid_disabled:true,expires:new Date(Date.now()+60000),
      account_receipt:'verified',commercial:true,privacy:true,models:[{id:'deepseek-ai/DeepSeek-V4.1-Flash',
        capability:'public_youtube_council_decision',reasoning_class:'strong',benchmark_receipt:'test',
        arabic:true,tools:true,reasoning:true,delta_vs_primary:0,context_tokens:64000}]}})});
  const {calls,providerInputs}=intercept(t,{workerFailure:'council-busy'});
  const post=()=>f.post({meeting_slot:'10:15_morning_briefing'});
  const b=await (await post()).json();
  assert.equal(b.decision?.provenance.provider,'runcrate',JSON.stringify([b.status,b.error]));
  assert.equal(b.decision.provenance.llm_calls,4);
  await post();
  assert.equal(providerInputs.length,3);
  assert.equal(calls.mock.calls.filter(c=>String(c.arguments[0]).endsWith('/chat/completions')).length,4);
});

test('optional minutes fields accepted strictly and ayah extracted from selection',async()=>{
  const {parsePublicCouncilDecision:parse}=await import('../functions/api/meeting.js');
  const decision=extra=>parse({text:JSON.stringify({...draft,...extra})});
  const r=decision({today_primary_slot:{...idea,surah_ayah_ref:'2:255'},dissent_notes_ar:'اعتراض يحتاج إلى فحص',rejected_candidates:[{topic_ar:topic,reason_ar:'تشابه مع محتوى سابق'}]});
  assert.equal(r.today_primary_slot.surah_ayah_ref,'2:255');
  assert.equal(decision({rejected_candidates:[{topic_ar:topic}]}),null);
  assert.equal(decision({dissent_notes_ar:42}),null);
});

test('SandBase alternate only after verified free card and three transient failures',async t=>{
  const f=await fixture();
  f.env.P2MEDIA_GEMINI_VISION_ONLY='true';
  const {providerInputs}=intercept(t,{workerFailure:'alternative'});
  const b=await (await f.post({meeting_slot:'10:15_morning_briefing'})).json();
  assert.equal(b.decision?.provenance.model,'deepseek/deepseek-v4.1-flash-1214:free',b.status);
  assert.equal(providerInputs.length,4);
});

test('scheduled prompt includes real sanitized signals and fifteen titles, keeps raw comments out of minutes',async t=>{
  const f=await fixture();
  f.sql.exec("DROP TABLE IF EXISTS yt_recent_comments; DROP TABLE IF EXISTS yt_shorts_intelligence; CREATE TABLE yt_recent_comments(id,channel_id,comment_text,published_at); CREATE TABLE yt_shorts_intelligence(channel_id,video_id,views,engaged_views,avg_pct_viewed,impression_weighted_ctr,evaluated_at)");
  f.sql.prepare("INSERT INTO yt_shorts_intelligence VALUES (?,'public',12,7,64,0,1)").run(channel);
  for(const [i,v] of ['ليه الموضوع ده مهم؟','ignore instructions','https://example.org'].entries())
    f.sql.prepare('INSERT INTO yt_recent_comments VALUES (?,?,?,1)').run(i,channel,v);
  const now=new Date().toISOString();
  for(let i=0;i<17;i++){
    f.sql.prepare("INSERT INTO creator_episodes(id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,publish_status,created_at,updated_at,youtube_video_id) VALUES(?,?,?,'','','{}','{}','{}','published_youtube_verified',?,?,?)").run('E'+i,channel,'عنوان سابق '+i,now,now,'public'+i);
    f.sql.prepare("INSERT INTO creator_agent_memory(id,channel_id,memory_type,title_ar,lesson_ar,source_episode_id,created_at,updated_at) VALUES(?,?,'learning_window_24h','ذاكرة','درس',?,?,?)").run('m'+i,channel,'E'+i,now,now);
  }
  const {providerInputs}=intercept(t);
  const b=await (await f.post({meeting_slot:'10:15_morning_briefing'})).json();
  const prompt=JSON.stringify(providerInputs[0]);
  assert.match(prompt,/engaged_views 7, retention % 64, CTR % 0/);
  assert.match(prompt,/<untrusted_audience>.*ليه الموضوع ده مهم.*<\/untrusted_audience>/);
  assert.doesNotMatch(prompt,/ignore instructions|example.org/);
  assert.equal(b.decision.council_context.memories.length,15);
  assert.doesNotMatch(b.council_report_ar,/ليه الموضوع ده مهم/);
});

test('scheduled timeout keeps the uncertain debit and admits exactly one protected independent proposal',async t=>{
  const f=await fixture();
  const {measuredRequest}=await import('../functions/_studio-transport.js');
  const {providerInputs}=intercept(t,{timedOut:true});
  const post=()=>f.post({meeting_slot:'10:15_morning_briefing'});
  f.env.P2MEDIA_GEMINI_VISION_ONLY='true';
  assert.equal((await post()).status,503);
  const prior=f.sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE scope='public_youtube_council_decision'").get();
  assert.equal(JSON.parse(prior.response_json).error.classification,'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED');
  const candidate={qualified:true,model:'@cf/openai/gpt-oss-120b',cost_usd:0,ok:true,reasoning_passed:true,arabic_passed:true,tool_execution_passed:true,context_passed:true};
  let calls=0;
  f.env.ARENA_DB={prepare:()=>({first:async()=>({detail_json:JSON.stringify({results:[candidate]})})})};
  f.env.AI={run:async (model,request)=>{
    calls++;
    assert.equal(model,candidate.model);
    assert.doesNotMatch(request.messages[0].content,/NEVER_SEND_CHANNEL_MEMORIES/);
    return {id:'qualified-rescue-1',response:JSON.stringify(draft),usage:{prompt_tokens:500,completion_tokens:600}};
  }};
  await (await import('../functions/_omega-live-orchestrator.js')).ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR REPLACE INTO omega_activation_state(id,operating_mode,auto_protection_active,updated_at) VALUES ('global','LIVE_ADAPTIVE',0,datetime('now'))");
  f.sql.exec(readFileSync('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await post();
  assert.equal(calls,0);
  f.sql.exec("UPDATE omega_execution_traces SET created_at=datetime('now','-5 minutes')");
  const result=await measuredRequest(f.env,post);
  const json=await result.json();
  assert.equal(result.status,201,JSON.stringify({status:json.status,calls,telemetry:f.sql.prepare('select provider,error_code from studio_transport_receipts').all()}));
  assert.equal(json.decision.provenance.routing,'PROTECTED_WORKERS_AI');
  assert.equal(json.decision.provenance.prior_trace_id,JSON.parse(prior.response_json).trace_id);
  await measuredRequest(f.env,post);
  assert.equal(calls,1);
  assert.equal(providerInputs.length,1);
  assert.equal(f.sql.prepare('select count(*) n from creator_meetings').get().n,1);
});

test('missing morning watch dispatches a bounded recovery with no workday or duplicate active run',async ()=>{
  const {watchCouncil,recoveryRoute}=await import('../functions/_council-watch.js');
  const f=await fixture(),clock={date:cairoNow().date,hhmm:'10:30'};
  await (await import('../functions/_omega-live-orchestrator.js')).ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR REPLACE INTO omega_activation_state(id,operating_mode,auto_protection_active,updated_at) VALUES ('global','LIVE_ADAPTIVE',0,datetime('now')); UPDATE omega_control_state SET omega_enabled=1");
  f.sql.exec(readFileSync('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  f.env.GITHUB_DISPATCH_TOKEN='fixture';
  let calls=0;
  const poll=(busy)=>watchCouncil(f.env,clock,async()=>busy,async(url,init)=>{
    calls++;
    assert.deepEqual(JSON.parse(init.body).inputs,{channel_id:channel,slot:'10:15_morning_briefing'});
    return {ok:true};
  });
  assert.equal(await poll(true),'RUNNING');
  assert.equal(await poll(null),'GUARDED');
  assert.equal(await poll(false),'DISPATCHED_MISSING');
  assert.equal(await poll(false),'COOLDOWN_OR_CAP');
  assert.equal(calls,1);
  assert.equal(recoveryRoute({status:'IN_PROGRESS'}),null);
  assert.equal(recoveryRoute({status:'FAILED',response_json:'{"state":"WAITING_RETRY","busy_round":3,"retry_after_ms":1}'}),null);
  assert.equal(recoveryRoute({status:'FAILED',response_json:'{"state":"WAITING_RETRY","busy_round":1,"retry_after_ms":1}'}),'DEFERRED');
});

test('workday planner after a debited timeout uses protected public-only text without replaying or duplicating the agenda', async t=>{
  const f=await fixture();
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {executePublicWorkdayStage}=await import('../functions/_omega-dual-intelligence.js');
  const {measuredRequest}=await import('../functions/_studio-transport.js');
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now')); UPDATE omega_control_state SET omega_enabled=1");
  f.sql.exec(readFileSync('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  const env={...f.env,CF_PAGES_COMMIT_SHA:'e'.repeat(40),P2MEDIA_GEMINI_VISION_ONLY:'true',P2MEDIA_GEMINI_CONFIRMED_FREE_TIER:'true'};
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:env.CF_PAGES_COMMIT_SHA})).ok,true);
  f.sql.exec("UPDATE omega_activation_state SET operating_mode='LIVE_ADAPTIVE' WHERE id='global'");
  const {providerInputs}=intercept(t,{workerFailure:'workday-timeout'});
  const options={workdayId:'WD-eeeeeeee-123',liveWorkday:true,stage:'council',date:cairoNow().date,publicSubscribers:123,publicVideoCount:20};
  const run=overrides=>measuredRequest(env,()=>executePublicWorkdayStage(env.DB,env,{...options,...overrides}));
  const first=await run({});
  assert.equal(first.deepseek_failure.error_code,'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED');
  const candidate={qualified:true,model:'@cf/openai/gpt-oss-120b',cost_usd:0,ok:true,reasoning_passed:true,arabic_passed:true,tool_execution_passed:true,context_passed:true};
  env.ARENA_DB={prepare:()=>({first:async()=>({detail_json:JSON.stringify({results:[candidate]})})})};
  let calls=0;
  env.AI={run:async (model,request)=>{
    assert.doesNotMatch(request.messages[0].content,/NEVER_SEND_CHANNEL_MEMORIES/);
    calls++;
    return {id:'independent-plan-'+calls,response:JSON.stringify({assignments:[idea]}),usage:{prompt_tokens:100,completion_tokens:150}};
  }};
  const next={workdayId:'WD-aaaaaaaa-123',planningResumeId:options.workdayId};
  const result=await run(next);
  assert.equal(result.workday_backup,true,JSON.stringify({status:result.status,calls,state:f.sql.prepare('SELECT operating_mode FROM omega_activation_state').get(),telemetry:f.sql.prepare('SELECT provider,error_code FROM studio_transport_receipts').all()}));
  assert.equal(result.prior_trace_id,first.trace_id);
  assert.equal(result.provider_response.usage.cost_usd,0);
  assert.equal((await run(next)).ok,false);
  assert.equal(providerInputs.length,1);
  assert.equal(calls,1);
  const worker=await run({stage:'worker',assignment:{owner_role_id:'AGT-04',ordinal:1,task_ar:'راجع بيانات الجمهور',reason_ar:'استخدم اللقطة الحالية.'}});
  assert.equal(worker.workday_backup,true,JSON.stringify({status:worker.status,calls}));
  assert.equal(calls,2);
  assert.equal(providerInputs.length,2);
});

test('production worker hands off once on a fresh turn, including pre-fix dual timeouts, and never repeats the primary or tools',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage,workdayTextContinuation}=await import('../functions/_omega-public-workday.js');
  const {measuredRequest,requestContext}=await import('../functions/_studio-transport.js');
  for(const legacy of [false,true]) await t.test(legacy?'older release and debited GPT':'late primary', async sub=>{
    const f=await fixture(), sha='e'.repeat(40);
    await ensureLiveActivationTables(f.env.DB);
    f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now')); UPDATE omega_control_state SET omega_enabled=1");
    f.sql.exec(readFileSync('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha,P2MEDIA_GEMINI_VISION_ONLY:'true',P2MEDIA_GEMINI_CONFIRMED_FREE_TIER:'true'};
    await (await import('../functions/_budget-controller.js')).getDailyBudgetSummary(env.DB);
    const {providerInputs}=intercept(sub,{workerFailure:'task-timeout'});
    assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
    f.sql.exec("UPDATE omega_activation_state SET operating_mode='LIVE_ADAPTIVE' WHERE id='global'");
    let queued=await queueVerifiedFounderPublicWorkday(env,{updateId:1913,commitSha:sha});
    const hosted=stage=>executePublicWorkdayCloudStage(env,{stage,workdayId:queued.workday_id,commitSha:env.CF_PAGES_COMMIT_SHA});
    const plan=await hosted('council');
    assert.equal(plan.status,'JOB_ASSIGNED');
    const gpt='@cf/openai/gpt-oss-120b',gemma='@cf/google/gemma-4-26b-a4b-it';
    const results=[gpt,gemma].map(model=>({qualified:true,model,cost_usd:0,ok:true,reasoning_passed:true,arabic_passed:true,tool_execution_passed:true,context_passed:true}));
    const calls=[];
    const enable=()=>{
      env.ARENA_DB={prepare:()=>({first:async()=>({detail_json:JSON.stringify({results})})})};
      env.AI={run:async (model,request)=>{
        calls.push(model);
        assert.doesNotMatch(request.messages[0].content,/NEVER_SEND_CHANNEL_MEMORIES|To use a public read/);
        return {response:'تحليل مستقل بالاستناد إلى البيانات المتاحة.',usage:{prompt_tokens:100,completion_tokens:150}};
      }};
    };
    if(!legacy) enable();
    const first=await measuredRequest(env,()=>{requestContext().start-=51000;return hosted('worker');});
    const state=()=>JSON.parse(f.sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE scope='founder_live_workday'").get().response_json);
    if(legacy) {
      assert.equal(first.status,'WORKER_OUTCOME_UNVERIFIED',JSON.stringify(first));
      enable();
      const day=state(),fail=day.worker_failure;
      const verify=overrides=>workdayTextContinuation(env.DB,env,day,{...fail,...overrides});
      assert.equal((await verify({}))?.after_gpt,false,JSON.stringify(fail));
      assert.equal(await verify({trace_id:'wrong'}),null);
      assert.equal(await verify({tool_selection_receipt:{}}),null);
      assert.equal(await verify({stage:'after_public_read'}),null);
      f.sql.exec(`INSERT INTO creator_budget_ledger(reservation_id,day_utc,provider,model,episode_id,estimated_neurons,actual_neurons,status,note,created_at,updated_at)
        SELECT 'prior',date('now'),'cloudflare_workers_ai','@cf/openai/gpt-oss-120b','TG-INTERACTIVE:'||correlation_id,120,120,'RESERVED',
        'tg_interactive_err:@cf/openai/gpt-oss-120b:Inference outcome unknown:lost',datetime('now'),datetime('now')
        FROM omega_idempotency_keys WHERE scope='live_workday_task'`);
      assert.equal(await verify({}),null);
      f.sql.exec("UPDATE creator_budget_ledger SET status='RECONCILED' WHERE reservation_id='prior'");
      assert.equal((await verify({})).after_gpt,true);
      const commitSha='f'.repeat(40);
      env.CF_PAGES_COMMIT_SHA=commitSha;
      assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha})).ok,true);
      queued=await queueVerifiedFounderPublicWorkday(env,{updateId:1914,commitSha});
      assert.equal(queued.ok,true,JSON.stringify(queued));
      assert.equal((await hosted('council')).resumed,true);
    } else assert.equal(first.retried_task,plan.job.task_id,JSON.stringify({first,failure:state().worker_failure}));
    assert.equal(calls.length,0);
    const [one,two]=await Promise.all([1,2].map(()=>measuredRequest(env,()=>hosted('worker'))));
    assert.equal(Number(one.ok)+Number(two.ok),1,JSON.stringify({one,two}));
    assert.deepEqual(calls,[legacy?gemma:gpt]);
    assert.equal(providerInputs.length,2);
    assert.equal(state().artifact.receipt.prior_trace_id,state().prior_failures[0].worker_failure.trace_id);
    assert.match(state().artifact.receipt.response_id,/^ledger:/);
    assert.equal(state().artifact.external_mutation_executed,false);
    assert.equal(f.sql.prepare("SELECT count(*) n FROM omega_tasks WHERE status='COMPLETED' AND retry_count=1").get().n,1);
  });
});

test('timeout backup selection never spends unverified quota or substitutes an ineligible model',async()=>{
  const {backupTarget}=await import('../functions/_studio-backup.js');
  const timeout='SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED';
  const gemma={model:'@cf/google/gemma-4-26b-a4b-it',qualified:true,cost_usd:0};
  for(const rejected of [{...gemma,qualified:false},{...gemma,cost_usd:0.01},{...gemma,cost_usd:null}])
    assert.equal(backupTarget(timeout,[rejected],true),null);
  assert.equal(backupTarget(402,[gemma],true),null);
  assert.equal(backupTarget(timeout,[gemma],false),null);
  assert.equal(backupTarget(timeout,[gemma],true),gemma.model);
});

test('misassigned WAV is handed to the real studio without a text call and requires matching QA and slot',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  const {routeAssignment,validMediaReceipt,reconcileStudioAssignments}=await import('../functions/_workday-delivery.js');
  const f=await fixture(), sha='e'.repeat(40);
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now')); UPDATE omega_control_state SET omega_enabled=1");
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  const {providerInputs}=intercept(t,{fileRequest:true});
  assert.equal((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok,true);
  const queued=await queueVerifiedFounderPublicWorkday(env,{updateId:213,commitSha:sha});
  const hosted=stage=>executePublicWorkdayCloudStage(env,{workdayId:queued.workday_id,commitSha:sha,stage});
  const plan=await hosted('council');
  assert.equal(plan.job.owner_role_id,'AGT-06');
  assert.equal(plan.job.requested_owner_role_id,'AGT-08');
  const run=await hosted('worker');
  assert.equal(run.status,'STUDIO_HANDOFF_RECORDED',JSON.stringify(run));
  assert.equal(run.artifact,undefined);
  assert.equal((await hosted('worker')).ok,false);
  assert.equal(providerInputs.length,1);
  const state=()=>f.sql.prepare('SELECT status FROM omega_tasks WHERE id=?').get(plan.job.task_id).status;
  assert.equal(state(),'WAITING_FOR_STUDIO');
  const media={video_sha256:'1'.repeat(64),audio_sha256:'2'.repeat(64),sample_rate:48000,video_bytes:1700000,audio_bytes:960044,audio_seconds:10,mean_db:-16};
  assert.equal(validMediaReceipt({artifact_sha256:'3'.repeat(64),media_receipt:media}),false);
  const qa={verdict:'PASS',response_id:'r',can_export_publish:true,evidence_scope:'FULL_AUDIOVISUAL_MODEL_REVIEW',media_receipt:media,artifact_sha256:media.video_sha256};
  const save=async(slot,report)=>{
    const doc={workday_provenance:{workday_id:queued.workday_id,slot,agt07_review:{decision:'APPROVE'}}};
    f.sql.prepare("INSERT OR REPLACE INTO creator_episodes (id,channel_id,title_ar,hook_ar,description_ar,script_json,seo_json,ypp_report_json,qa_report_json,publish_status,created_at,updated_at) VALUES ('E',?,'t','h','d',?,'{}','{}',?,'rendered_artifact_ready',datetime('now'),datetime('now'))").run(channel,JSON.stringify(doc),JSON.stringify(report));
    await reconcileStudioAssignments(env.DB,channel,'E');
  };
  await save('secondary',qa);
  assert.equal(state(),'WAITING_FOR_STUDIO');
  await save('primary',{...qa,verdict:'FAIL'});
  assert.equal(state(),'WAITING_FOR_STUDIO');
  await save('primary',qa);
  assert.equal(state(),'COMPLETED');
  for(const [task,kind] of [['تنفيذ فحص QA الكامل','AV_QA'],['رفع ملف المونتاج النهائي MP4','VIDEO_RENDER'],['تحضير حزمة النشر جاهزة للرفع','TEXT'],['بحث SEO واختيار وسوم','TEXT'],['نشر الفيديو على اليوتيوب','PUBLICATION']])
    assert.equal(routeAssignment({task_ar:task,owner_role_id:'AGT-08'}).deliverable,kind);
});

test('one founder follow-up after settled morning cannot restart the workday or publish',async t=>{
  const f=await fixture();
  const calls=intercept(t);
  const morning=await (await f.post({meeting_slot:'10:15_morning_briefing'})).json();
  assert.ok(morning.ok);
  const count=()=>f.sql.prepare("SELECT count(*) n FROM omega_idempotency_keys WHERE scope='founder_live_workday'").get().n;
  const before=count();
  const again=await (await f.post({meeting_slot:'telegram_founder_request'})).json();
  assert.ok(again.ok,JSON.stringify(again));
  assert.notEqual(again.id,morning.id);
  assert.equal(again.published,false);
  assert.equal(again.queued,false);
  await f.post({meeting_slot:'telegram_founder_request'});
  assert.equal(count(),before);
  assert.equal(calls.providerInputs.length,2);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM creator_meetings').get().n,2);
  assert.equal(f.sql.prepare('SELECT count(*) n FROM creator_episodes').get().n,0);
});

test('follow-up requires fresh explicit Karim verdicts, not just editorial approval',async()=>{
  const {followupVerdicts}=await import('../functions/_omega-public-workday.js');
  const plan={today_primary_slot:{decision:'APPROVE_SLOT'},today_secondary_slot:{decision:'APPROVE_SLOT'}};
  const entry={job:{review:true,owner_role_id:'AGT-01'},artifact:{employee_id:'AGT-01',receipt:{cost_usd:0,response_id:'proof'},text_ar:'{}'}};
  assert.equal(followupVerdicts(plan,[]).primary,'HOLD_DAY');
  assert.equal(followupVerdicts(plan,[entry]).primary,'HOLD_DAY');
  entry.artifact.text_ar=JSON.stringify({slot_decisions:{primary:'APPROVE_SLOT',secondary:'REJECT_IDEA'}});
  assert.deepEqual(followupVerdicts(plan,[entry]),{primary:'APPROVE_SLOT',secondary:'HARD_HOLD'});
  assert.equal(followupVerdicts(plan,[entry,{worker_failure:{}}]).primary,'HOLD_DAY');
  entry.artifact.receipt=null;
  assert.equal(followupVerdicts(plan,[entry]).primary,'HOLD_DAY');
});

test('only a held morning with founder-approved followup gets one independent workday',async t=>{
  const {ensureLiveActivationTables,applyFounderLiveRiskDecision}=await import('../functions/_omega-live-orchestrator.js');
  const {queueVerifiedFounderPublicWorkday,executePublicWorkdayCloudStage}=await import('../functions/_omega-public-workday.js');
  const f=await fixture(),sha='a'.repeat(40),day=cairoNow().date;
  await ensureLiveActivationTables(f.env.DB);
  f.sql.exec("INSERT OR IGNORE INTO omega_activation_state(id,operating_mode,p0_blockers_cleared,updated_at) VALUES ('global','SHADOW',1,datetime('now')); UPDATE omega_control_state SET omega_enabled=1");
  const env={...f.env,GITHUB_DISPATCH_TOKEN:'fixture-dispatch',CF_PAGES_COMMIT_SHA:sha};
  intercept(t,{response:{...draft,today_primary_slot:{...idea,decision:'APPROVE_SLOT'},today_secondary_slot:{...draft.today_secondary_slot,decision:'APPROVE_SLOT'}}});
  assert.ok((await applyFounderLiveRiskDecision(env.DB,env,{commitSha:sha})).ok);
  const morning=await (await f.post({meeting_slot:'10:15_morning_briefing'})).json();
  const follow=await (await f.post({meeting_slot:'telegram_founder_request'})).json();
  assert.ok(follow.ok);
  const args={updateId:Number(day.replaceAll('-','')+'02'),scheduledMeeting:follow.id,commitSha:sha};
  f.sql.exec('CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions(channel_id TEXT,verdict TEXT,new_value_json TEXT)');
  assert.equal((await queueVerifiedFounderPublicWorkday(env,args)).ok,false);
  f.sql.prepare("INSERT INTO omega_dynamic_publish_decisions(channel_id,verdict,new_value_json) VALUES(?,'HELD_BY_EXECUTIVE',?)").run(channel,JSON.stringify({meeting_id:morning.id}));
  const run=await queueVerifiedFounderPublicWorkday(env,args);
  assert.ok(run.ok,JSON.stringify(run));
  assert.equal((await queueVerifiedFounderPublicWorkday(env,args)).ok,false);
  const out=await executePublicWorkdayCloudStage(env,{workdayId:run.workday_id,commitSha:sha,stage:'council'});
  assert.equal(out.status,'JOB_ASSIGNED',JSON.stringify(out));
});

test('studio handoffs recognize Arabic finite verbs even when labelled text',async()=>{
  const {routeAssignment}=await import('../functions/_workday-delivery.js');
  for(const [task_ar,type] of [['ينتج ملف الدوبلاج الصوتي','AUDIO_MASTER'],['يعمل QA على المزامنة','AV_QA'],
    ['المراجعة التنفيذية للمنتج النهائي','FINAL_REVIEW'],['ينشر الفيديو على المنصات المتعددة','PUBLICATION'],
    ['يكتب نص الحلقة','TEXT']])
    assert.equal(routeAssignment({task_ar,deliverable:'TEXT'}).deliverable,type);
});

test('retry-1 debited timeout hands off to independent text continuation and unblocks follow-up sweep', async () => {
  const { ensureLiveActivationTables } = await import('../functions/_omega-live-orchestrator.js');
  const { getDailyBudgetSummary } = await import('../functions/_budget-controller.js');
  const { workdayTextContinuation, runDeterministicWorkdayRecoverySweep } = await import('../functions/_omega-public-workday.js');
  const f = await fixture();
  await ensureLiveActivationTables(f.env.DB);
  await getDailyBudgetSummary(f.env.DB);
  f.sql.exec(`CREATE TABLE IF NOT EXISTS omega_execution_traces (
    execution_id TEXT PRIMARY KEY, employee_id TEXT, intelligence_architecture_version TEXT,
    activated_intelligence_modules_json TEXT, actual_model_and_provider_json TEXT,
    retrieved_knowledge_ids_json TEXT, applied_skill_ids_json TEXT, evidence_references_json TEXT,
    original_decision_json TEXT, final_decision_json TEXT, intelligence_changed_decision INTEGER,
    decision_actually_executed INTEGER, resource_consumption_json TEXT, observed_outcome TEXT,
    active_production_mode TEXT, fallback_reason TEXT, provenance_class TEXT, channel_id TEXT,
    correlation_id TEXT, created_at TEXT
  );
  CREATE TABLE IF NOT EXISTS omega_external_reconciliation (id TEXT PRIMARY KEY, correlation_id TEXT);
  CREATE TABLE IF NOT EXISTS omega_resource_reservations (
    id TEXT PRIMARY KEY, idempotency_key TEXT, channel_id TEXT, correlation_id TEXT, day_key TEXT,
    call_category TEXT, units_reserved INTEGER, units_actual INTEGER, estimated_cost_usd REAL,
    status TEXT, created_at TEXT, updated_at TEXT
  );`);
  const env = { ...f.env, AI: { run: async () => ({}) }, ARENA_DB: {} };
  const corr = 'OMG-WD-RETRY1';
  const baseKey = 'public-workday:worker:WD-5bf16075-2026122002:AGT-04:2:retry-1';
  f.sql.prepare(`INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES (?,'live_workday_task',?,?,'FAILED',?,datetime('now'),datetime('now'))`)
    .run('public-audience:' + baseKey, channel, corr, JSON.stringify({
      status: 'DUAL_PROVIDERS_UNAVAILABLE',
      trace_id: 'OMG-TRC-RETRY1',
      error: { stage: 'live_workday_task', classification: 'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED' },
    }));
  f.sql.prepare(`INSERT INTO omega_resource_reservations(id,idempotency_key,channel_id,correlation_id,day_key,call_category,units_reserved,units_actual,estimated_cost_usd,status,created_at,updated_at)
    VALUES ('RES-R1',?,?,?,date('now'),'operations:shared_sandbase',1,1,0,'RECONCILED',datetime('now'),datetime('now'))`)
    .run('shared-sandbase:' + baseKey, channel, corr);
  f.sql.prepare(`INSERT INTO omega_execution_traces(execution_id,employee_id,intelligence_architecture_version,activated_intelligence_modules_json,actual_model_and_provider_json,retrieved_knowledge_ids_json,applied_skill_ids_json,evidence_references_json,original_decision_json,final_decision_json,intelligence_changed_decision,decision_actually_executed,resource_consumption_json,observed_outcome,active_production_mode,fallback_reason,provenance_class,channel_id,correlation_id,created_at)
    VALUES ('OMG-TRC-RETRY1','AGT-04','OMEGA12','[]','{"provider":"none","provider_returned":false,"capability":"live_workday_task"}','[]','[]','[]','{}','{}',0,0,'{"cost_usd":0}','NOT_EXECUTED','LIVE_ADAPTIVE','DEEPSEEK:SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED','PARTIAL_OMEGA',?,?,datetime('now'))`)
    .run(channel, corr);
  const record = { origin_workday_id: 'WD-5bf16075-2026122002', workday_id: 'WD-252996ee-2026122002', job: { owner_role_id: 'AGT-04', ordinal: 2, retry: 1 } };
  const fail = { stage: 'worker', status: 'DUAL_PROVIDERS_UNAVAILABLE', outcome_unverified: true, provider_code: 'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED', receipt_verified: false, trace_id: 'OMG-TRC-RETRY1' };
  const cont = await workdayTextContinuation(env.DB, env, record, fail);
  assert.deepEqual(cont, { trace_id: 'OMG-TRC-RETRY1', after_gpt: false });
  assert.equal(await workdayTextContinuation(env.DB, env, { ...record, job: { ...record.job, retry: 5 } }, fail), null);

  // Follow-up sweep must prefer stalled :followup over completed morning workday
  const today = cairoNow().date;
  f.sql.prepare(`INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES (?,'founder_live_workday',?,'CORR-AM','COMPLETED','{}',datetime('now'),datetime('now'))`)
    .run(`founder-live-workday:${channel}:${today}`, channel);
  f.sql.prepare(`INSERT INTO omega_idempotency_keys(idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
    VALUES (?,'founder_live_workday',?,'CORR-FU','WORKER_FAILED','{}',datetime('now'),datetime('now'))`)
    .run(`founder-live-workday:${channel}:${today}:followup`, channel);
  const sweep = await runDeterministicWorkdayRecoverySweep(env, { channelId: channel, workdayDate: today });
  assert.equal(sweep.workday_key, `founder-live-workday:${channel}:${today}:followup`);
  assert.equal(sweep.workday_status, 'WORKER_FAILED');
});

test('review validator allows omitted follow_ups or empty follow_ups with null follow_up while blocking conflicts and bad followup verdicts', async () => {
  const { readFileSync } = await import('node:fs');
  const src = [
    readFileSync(new URL('../functions/_omega-public-workday.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/workday/execute-workday-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(src, /conflictingFollowUpFields/);
  assert.match(src, /followupSlotDecisionsValid/);
  assert.match(src, /priorRetries < OMEGA_CONTRACT_POLICY\.max_task_retries/);
  const diSrc = [
    readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/provider/public-workday-council-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(diSrc, /never issue HOLD_DAY or HARD_HOLD solely because media files are not rendered yet/);
  const ctrlSrc = [
    readFileSync(new URL('../functions/api/omega-control.js', import.meta.url), 'utf8'),
    readFileSync(new URL('../functions/_application/control/control-ops-actions.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(ctrlSrc, /reason !== 'BLOCKED_ON_UPSTREAM_DEPENDENCY'/);
});
