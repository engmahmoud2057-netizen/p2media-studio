import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/meeting.js';
import { onRequestPost } from '../functions/api/telegram.js';
import { cairoNow, ensureCreatorTables, resolveYouTubeOAuthCredentials } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { DEEPSEEK_SANDBASE_FREE_MODEL_ID as model } from '../functions/_omega-dual-intelligence.js';

const channel = 'tamanina_space';
const yt = resolveYouTubeOAuthCredentials({}, channel).expectedYtChannelId;
const topic = 'خطوات عملية للامتنان في يوم شغل طويل';
const idea = {
  topic_ar: topic, hook_ar: 'لو اليوم كان تقيل، إيه الحاجة الصغيرة اللي فرقت؟',
  why_chosen_ar: 'السؤال مفتوح ويسمح بفكرة قصيرة قابلة للمراجعة.',
  owner_role_id: 'AGT-04', next_action_ar: 'اكتب ٣ أمثلة قصيرة من يوم عادي.', acceptance_metric_ar: 'المسودة تتضمن ٣ أمثلة وفي أقل من ٤٠ كلمة.',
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
    async batch(stmts) { await Promise.all(stmts.map(s => s.run())); },
    prepare(query) {
      const bind = (...args) => ({
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
      });
      return { ...bind(), bind };
    },
  };
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  sql.prepare("UPDATE creator_channels SET youtube_channel_id = ?, auto_pilot_enabled = 1, character_bible_json = ? WHERE id = ?")
    .run(yt, '{"private":"NEVER_SEND_CHANNEL_MEMORIES"}', channel);
  const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', STUDIO_BRIDGE_KEY: 'bridge-fixture',
    TAMANINA_YOUTUBE_CLIENT_ID: 'fixture-client', TAMANINA_YOUTUBE_CLIENT_SECRET: 'fixture-secret',
    TAMANINA_YOUTUBE_REFRESH_TOKEN: 'fixture-refresh',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true', SANDBASE_API_KEY: 'fixture-key', GEMINI_API_KEY: 'not-qualified',
  };
  const req = (path, body, auth = true) => new Request('https://fixture.invalid' + path, {
    method: 'POST', headers: auth ? { authorization: 'Bearer bridge-fixture' } : {},
    body: JSON.stringify({ channel_id: channel, ...body }),
  });
  const post = (body, auth) => onRequest({ request: req('/api/meeting', body, auth), env });
  return { env, post, req, sql };
}
function intercept(t, { response = draft, status = 'public', finishReason = 'stop', timedOut = false } = {}) {
  const providerInputs = [];
  const sourceCalls = [];
  const calls = t.mock.method(globalThis, 'fetch', async (target, init) => {
    const url = new URL(target);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'fixture-access' });
    if (url.hostname === 'www.googleapis.com') {
      sourceCalls.push(url);
      assert.equal(init.headers.authorization, 'Bearer fixture-access');
      assert.match(url.searchParams.get('fields'), /subscriberCount/);
      assert.doesNotMatch(url.searchParams.get('fields'), /viewCount/);
      return Response.json({ items: [{ id: yt, status: { privacyStatus: status },
        statistics: { subscriberCount: '1200', videoCount: '75', hiddenSubscriberCount: false, viewCount: 'NEVER_SEND_PRIVATE_ANALYTICS' } }] });
    }
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/models') return Response.json({ data: [{ id: model }] });
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/models/' + model) return Response.json({ name: model, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    if (url.hostname === 'api.sandbase.ai' && url.pathname === '/v1/chat/completions') {
      const payload = JSON.parse(init.body);
      assert.equal(payload.reasoning_effort, 'low');
      assert.equal(Object.hasOwn(payload, 'max_tokens'), false);
      providerInputs.push(payload.messages);
      if (timedOut) throw new DOMException('fixture timeout', 'TimeoutError');
      return Response.json({ id: 'council-proof-01', model,
        choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(response) } }],
        usage: { prompt_tokens: 181, completion_tokens: 139, total_tokens: 320, cost: 0 } });
    }
    assert.fail('unexpected network request: ' + url.origin + url.pathname);
  });
  return { calls, sourceCalls, providerInputs };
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
  assert.equal(body.decision.provenance.response_id, 'council-proof-01');
  assert.equal(body.decision.provenance.cost_usd, 0);
  assert.deepEqual([body.queued, body.scheduled, body.published], [false, false, false]);
  const prompt = JSON.stringify(fetches.providerInputs[0]);
  assert.match(prompt, /1200 public subscribers and 75 public videos/);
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
