/**
 * R005 — Paid Grok: the first writer of an episode, never its judge, inside the one $1/day ledger.
 * Isolated SQLite D1 + fake transport only ($0.00, zero live egress).
 */

import { buildAstraProviderHealth } from '../functions/_domain/astra/astra-council-projection-policy.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { hydrateEnvConfig } from '../functions/_omega-env-config.js';
import { executeDualReasoning } from '../functions/_omega-dual-intelligence.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { callEmergencyPaidSandBase, ensureEmergencySpendTable } from '../functions/_omega-paid-emergency.js';
import { studioCall } from '../functions/_studio-flight.js';
import { measuredRequest } from '../functions/_studio-transport.js';
import { callPaidGrok } from '../functions/_infrastructure/providers/grok-gateway.js';
import {
  PAID_GROK_MAX_CALL_USD, choosePaidGrokModel, paidGrokLeadWindowMs, estimatePaidGrokUsd, isPaidGrokEnabled,
} from '../functions/_domain/provider/paid-grok-policy.js';
import { onRequestPost as writeScene } from '../functions/api/scene-author.js';
import { onRequestPost as checkFilm } from '../functions/api/film-check.js';
import { hasPassingStudioAvQa } from '../functions/_domain/media/episode-pure-policies.js';
import { REPO_ROOT, createIsolatedD1, installNoLiveEgressGuard } from './helpers/r003_isolated_harness.mjs';

const WRITER = 'production_workday_episode_release';
const ANSWER = '{"title_ar":"سكينة"}';
const listed = (id, input = 20000, output = 60000) => ({ id, aliases: [], prompt_text_token_price: input, completion_text_token_price: output });
const GROK_47 = listed('grok-4.7');
const grokReply = (model, { text = ANSWER, ended = 'stop', ticks = 300_000_000, served = model } = {}) => Response.json({
  id: 'resp-grok-1', model: served, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: ended }],
  usage: { prompt_tokens: 1000, completion_tokens: 1500, total_tokens: 3000, completion_tokens_details: { reasoning_tokens: 500 }, cost_in_usd_ticks: ticks },
});
const grokLook = (model, text) => Response.json({
  id: 'resp-grok-2', model, status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text }] }],
  usage: { input_tokens: 1000, output_tokens: 2000, total_tokens: 3000, cost_in_usd_ticks: 300_000_000 },
});

async function setup({ spent = [] } = {}) {
  const d1 = createIsolatedD1({
    preambleSql: `
      CREATE TABLE IF NOT EXISTS creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER DEFAULT 1);
      CREATE TABLE IF NOT EXISTS creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, decision_json TEXT);
      CREATE TABLE IF NOT EXISTS creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, title_ar TEXT, script_json TEXT, publish_status TEXT, youtube_video_id TEXT);`,
    migrations: ['0010_omega_phase1_foundation.sql', { file: '0026_studio_integrity.sql', stripOrphanBackfill: true }, '0027_r003_execution_ledger_foundation.sql'],
  });
  d1.sql.exec("INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1)");
  await ensureOmegaTables(d1.db);
  await ensureLiveActivationTables(d1.db);
  await ensureEmergencySpendTable(d1.db);
  d1.sql.exec("UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0 WHERE id = 'global'");
  d1.sql.exec("INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 0, datetime('now'))");
  const now = new Date().toISOString();
  for (const [i, { model, usd, status = 'SETTLED' }] of spent.entries()) {
    d1.sql.prepare(`INSERT INTO omega_emergency_spend_ledger
      (id, day_utc, capability, channel_id, correlation_id, idempotency_key, model, estimated_usd, actual_usd, cost_source, status, created_at, updated_at)
      VALUES (?, ?, ?, 'tamanina_space', 'SEED', ?, ?, ?, ?, 'PROVIDER_REPORTED', ?, ?, ?)`)
      .run(`S-${i}`, now.slice(0, 10), WRITER, `seed-${i}`, model, usd, usd, status, now, now);
  }
  return d1;
}

let keyNo = 0;
const prodEnv = (db, overrides = {}) => ({
  DB: db, P2MEDIA_RUNTIME_ENV: 'production', P2MEDIA_PREVIEW_ISOLATED: 'false',
  P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true', P2MEDIA_EMERGENCY_DAILY_CAP_USD: '1.00',
  SANDBASE_API_KEY: 'sb-fixture', XAI_API_KEY: `xai-fixture-${keyNo += 1}`, ...overrides,
});

/** One direct Grok call. `answer(model, body)` is the fake provider. */
async function ask(d1, { models = [GROK_47], answer = (model) => grokReply(model), env = {}, ...request } = {}) {
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    if (url === 'https://api.grok.com/v1/language-models') return Response.json({ models });
    assert.equal(url, 'https://api.grok.com/v1/chat/completions');
    const body = JSON.parse(init.body);
    sent.push(body);
    return answer(body.model, body);
  };
  const result = await callPaidGrok(d1.db, prodEnv(d1.db, env), {
    prompt: 'اكتب', channelId: 'tamanina_space', capability: WRITER, idempotencyKey: crypto.randomUUID(), fetchImpl, ...request,
  });
  return { result, sent, rows: d1.sql.prepare("SELECT model, status, actual_usd, estimated_usd, cost_source FROM omega_emergency_spend_ledger WHERE id LIKE 'OMG-GRK-%'").all() };
}

test('The highest Grok version the account lists at an approved price is used, whatever its number', () => {
  const choose = (models, resting) => choosePaidGrokModel({ models }, resting);
  assert.equal(choose([GROK_47]), 'grok-4.7');
  assert.equal(choose([GROK_47, listed('grok-5-beta', 10000, 30000)]), 'grok-5-beta');
  assert.equal(choose([GROK_47, listed('grok-5-beta'), listed('grok-5')]), 'grok-5');
  assert.equal(choose([GROK_47, listed('grok-5', 50000, 250000)]), 'grok-4.7', 'a dearer Grok 5 needs a new Founder decision');
  assert.equal(choose([GROK_47, { id: 'grok-5' }]), 'grok-4.7', 'an unknown price is not an approved price');
  assert.equal(choose([GROK_47, listed('grok-5-beta')], ['grok-5-beta']), 'grok-4.7');
  assert.equal(choose([listed('grok-4.6'), listed('grok-9'), listed('grok-10-beta'), listed('grok-5')]), 'grok-10-beta');
  assert.equal(choose([listed('grok-4.20'), listed('grok-4.6'), listed('grok-4.5')]), 'grok-4.6', '4.20 is 4.2, not 4.20 releases');
  assert.equal(choose([listed('grok-4.20'), listed('grok-code-9'), listed('grok-9-image'), listed('grok-3')]), null);
  assert.equal(choose([{ ...listed('grok-5-0101'), aliases: ['grok-5'] }, GROK_47]), 'grok-5');
  assert.equal(choosePaidGrokModel(null), null);
});

test('Grok is limited to the council, episode ideas, writing and the backup film review in production, with a key and the switch on', () => {
  const at = (env, scope = {}) => isPaidGrokEnabled(prodEnv(null, env), { capability: WRITER, channelId: 'tamanina_space', ...scope });
  assert.equal(at({}), true);
  for (const env of [{ XAI_API_KEY: '' }, { P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'false' }, { P2MEDIA_RUNTIME_ENV: 'preview' }, { P2MEDIA_PREVIEW_ISOLATED: 'true' }]) assert.equal(at(env), false);
  for (const capability of ['private_telegram_conversation', 'telegram_executive_reasoning', 'arena_synapse_eval', 'production_workday_episode_review', 'longform_mini_council_khalid_veto']) assert.equal(at({}, { capability }), false);
  assert.equal(at({}, { channelId: 'zozo_crew' }), false);
  assert.ok(estimatePaidGrokUsd('س'.repeat(20000), 8192) <= PAID_GROK_MAX_CALL_USD);
  assert.equal(estimatePaidGrokUsd('س'.repeat(200000), 4096), null);
});

test('A Grok answer is billed from the provider receipt', async () => {
  const d1 = await setup();
  try {
    const { result, sent, rows } = await ask(d1);
    assert.equal(result.ok, true);
    assert.equal(result.text, ANSWER);
    assert.equal(result.cost_usd, 0.03);
    assert.deepEqual([sent[0].deferred, sent[0].reasoning_effort, sent[0].response_format.type], [true, 'low', 'json_object']);
    assert.deepEqual(rows.map((r) => ({ ...r, estimated_usd: undefined })), [{ model: 'grok-4.7', status: 'SETTLED', actual_usd: 0.03, estimated_usd: undefined, cost_source: 'PROVIDER_REPORTED' }]);
  } finally { d1.close(); }
});

test('Grok keeps to its share, the daily cap and the kill switch before any paid request', async () => {
  for (const [spent, sql, code] of [
    [[{ model: 'grok-4.7', usd: 0.84 }], null, 'EMERGENCY_DAILY_CAP_REACHED'],
    [[{ model: 'deepseek/deepseek-v4.1-flash', usd: 0.99 }], null, 'EMERGENCY_DAILY_CAP_REACHED'],
    [[], "UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'", 'OMEGA_KILL_SWITCH_OR_DISABLED'],
  ]) {
    const d1 = await setup({ spent });
    try {
      if (sql) d1.sql.exec(sql);
      const { result, sent } = await ask(d1);
      assert.equal(result.error_code, code);
      assert.equal(sent.length, 0);
      if (spent[0]?.model === 'grok-4.7') {
        const cheap = await callEmergencyPaidSandBase(d1.db, prodEnv(d1.db), {
          prompt: 'اكتب', capability: WRITER, idempotencyKey: 'cheap',
          fetchImpl: async () => Response.json({ id: 'sb-1', choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 1, completion_tokens: 1, cost_usd: 0.001 } }),
        });
        assert.equal(cheap.ok, true, 'Grok may not use up the last part of the daily cap');
      }
    } finally { d1.close(); }
  }
});

test('A failed, hung, cut or foreign Grok 5 answer is never returned, and the next call goes to 4.7', async () => {
  const cases = [
    [() => new Response('', { status: 429 }), 'GROK_HTTP_429', 'FAILED', 0],
    [() => { throw new Error('timeout'); }, 'GROK_OUTCOME_UNKNOWN', 'UNKNOWN_OUTCOME', null],
    [(m) => grokReply(m, { ended: 'length' }), 'GROK_UNUSABLE_ANSWER', 'SETTLED', 0.03],
    [(m) => grokReply(m, { text: '{"title_ar":' }), 'GROK_UNUSABLE_ANSWER', 'SETTLED', 0.03],
    [(m) => grokReply(m, { served: 'other-model' }), 'GROK_UNUSABLE_ANSWER', 'SETTLED', 0.03],
  ];
  for (const [answer, code, status, usd] of cases) {
    const d1 = await setup();
    try {
      const models = [GROK_47, listed('grok-5-beta', 10000, 30000)];
      const first = await ask(d1, { models, answer });
      assert.equal(first.result.error_code, code);
      assert.deepEqual([first.rows[0].model, first.rows[0].status, first.rows[0].actual_usd], ['grok-5-beta', status, usd]);
      const second = await ask(d1, { models });
      assert.equal(second.result.model, 'grok-4.7', code);
    } finally { d1.close(); }
  }
});

/** The Studio writer exactly as production runs it, with the free model down. */
async function runWriter(t, { elapsedMs = 9000, grok = (model) => grokReply(model), env = {} } = {}) {
  const d1 = await setup();
  // The deployed production bundle itself, so a lost switch in wrangler.toml fails here.
  const bundle = fs.readFileSync(path.join(REPO_ROOT, 'wrangler.toml'), 'utf8').match(/\[env\.production\.vars\][\s\S]*?P2MEDIA_RUNTIME_CONFIG_JSON\s*=\s*'([^']+)'/)[1];
  const environment = hydrateEnvConfig({
    DB: d1.db, CF_PAGES_COMMIT_SHA: '0ec341bf9eb89d7ca302efed856ad264797ffecd', P2MEDIA_RUNTIME_CONFIG_JSON: bundle,
    SANDBASE_API_KEY: 'sb-fixture', GEMINI_API_KEY_BACKUP: 'gem-fixture', XAI_API_KEY: `xai-fixture-${keyNo += 1}`, ...env,
  });
  const at = new Date().toISOString();
  d1.sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('slot', 'studio_workday_release', 'tamanina_space', 'OWNER', 'IN_PROGRESS', '{}', ?, ?)`).run(at, at);
  const order = [];
  const guard = installNoLiveEgressGuard(async (url, init) => {
    if (url === 'https://api.grok.com/v1/language-models') return Response.json({ models: [GROK_47] });
    if (url === 'https://api.grok.com/v1/chat/completions') { order.push('grok'); return grok(JSON.parse(init.body).model); }
    if (url.startsWith('https://api.sandbase.ai/v1/models')) return Response.json({ enabled: true, id: 'deepseek/deepseek-v4.1-flash:free', name: 'deepseek/deepseek-v4.1-flash:free', model_card: { prompt_token_price: '0', completion_token_price: '0' }, data: [{ id: 'deepseek/deepseek-v4.1-flash:free', context_length: 131072 }] });
    if (url === 'https://api.sandbase.ai/v1/chat/completions') {
      if (JSON.parse(init.body).model.endsWith(':free')) { order.push('free'); return new Response('', { status: 503 }); }
      order.push('cheap_paid');
      return Response.json({ id: 'sb-1', model: 'deepseek/deepseek-v4.1-flash', choices: [{ message: { content: ANSWER } }], usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20, cost_usd: 0.003 } });
    }
    return undefined;
  });
  const realNow = Date.now.bind(Date);
  let offset = 0;
  const clock = t.mock.method(Date, 'now', () => realNow() + offset);
  try {
    const result = await measuredRequest(environment, () => {
      offset = elapsedMs;
      return studioCall({ db: d1.db, key: 'slot', owner: 'OWNER', channel: 'tamanina_space', step: 'writer', attempt: 1, interval: 60000 },
        (fetchImpl) => executeDualReasoning(d1.db, environment, {
          prompt: 'اكتب سكريبت قصير هادئ.', channelId: 'tamanina_space', employeeId: 'AGT-04', capability: WRITER,
          jsonMode: true, correlationId: 'OWNER', fetchImpl, checkpointOnDualFailure: false,
        }));
    });
    const trace = d1.sql.prepare("SELECT actual_model_and_provider_json AS m, resource_consumption_json AS r FROM omega_execution_traces ORDER BY rowid DESC LIMIT 1").get();
    return { result, order, traced: { provider: JSON.parse(trace.m).provider, cost: JSON.parse(trace.r).cost_usd } };
  } finally { clock.mock.restore(); guard.restore(); d1.close(); }
}

test('The Studio accepts a Grok script written first, with its real cost recorded', async (t) => {
  const { result, order, traced } = await runWriter(t, { grok: (model) => grokReply(model, { ticks: 800_000_000 }) });
  assert.deepEqual(order, ['grok']);
  assert.equal(result.provider, 'xai_grok_paid');
  assert.deepEqual(traced, { provider: 'xai_grok_paid', cost: 0.08 });
});

test('Without Grok, with Grok failing, or with too little time, the writer still gets the cheaper paid model', async (t) => {
  const failing = await runWriter(t, { grok: () => new Response('', { status: 500 }) });
  assert.deepEqual([...new Set(failing.order)], ['grok', 'free', 'cheap_paid']);
  assert.equal(failing.order.filter((step) => step === 'grok').length, 1, 'a failed Grok call is never paid for twice');
  assert.equal(failing.result.provider, 'sandbase_deepseek_paid_emergency');
  for (const options of [{ env: { XAI_API_KEY: '' } }, { elapsedMs: 62000 }]) {
    const { result, order } = await runWriter(t, options);
    assert.ok(!order.includes('grok'));
    assert.equal(result.provider, 'sandbase_deepseek_paid_emergency');
  }
});

test('the Studio gets scenes written by Grok through the site, never the key, and a clear refusal otherwise', async () => {
  const d1 = await setup();
  const env = prodEnv(d1.db, { STUDIO_BRIDGE_KEY: 'bridge-fixture' });
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/language-models')) return Response.json({ models: [GROK_47] });
    sent.push(JSON.parse(init.body));
    return grokReply('grok-4.7', { text: '{"scenes":[]}' });
  };
  const post = async (body, { auth = 'Bearer bridge-fixture', over = {} } = {}) => {
    const response = await writeScene({
      request: new Request('https://site.test/api/scene-author', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify(body) }),
      env: { ...env, ...over }, fetchImpl,
    });
    return { status: response.status, body: await response.json() };
  };
  const ask_ = { prompt: 'اكتب مشهد', channel_id: 'tamanina_space' };

  assert.equal((await post(ask_, { auth: 'Bearer wrong' })).status, 401);
  assert.equal((await post(ask_, { over: { STUDIO_BRIDGE_KEY: '' }, auth: '' })).status, 401, 'no configured secret means closed, not open');
  assert.equal((await post({ channel_id: 'tamanina_space' })).status, 400);
  assert.equal((await post({ ...ask_, channel_id: 'zozo_crew' })).body.error, 'GROK_DISABLED');
  assert.equal(sent.length, 0);

  const good = await post(ask_);
  assert.deepEqual([good.status, good.body.ok, good.body.text, good.body.model], [200, true, '{"scenes":[]}', 'grok-4.7']);
  assert.ok(!JSON.stringify(good.body).includes(env.XAI_API_KEY));
  assert.equal(d1.sql.prepare("SELECT COUNT(*) n FROM omega_emergency_spend_ledger WHERE capability='studio_scene_authoring' AND status='SETTLED'").get().n, 1);
  assert.equal((await post({ ...ask_, prompt: 'ن'.repeat(90000) })).body.error, 'GROK_CALL_TOO_LARGE');
  assert.equal(sent.length, 1);
});

const councilSlot = (topic, axis) => ({
  topic_ar: topic, hook_ar: 'لحظة هدوء تغيّر يومك كله', why_chosen_ar: 'فكرة قريبة من حياة المشاهد اليومية',
  next_action_ar: `كتابة افتتاحية قصيرة عن ${axis}`, acceptance_metric_ar: 'افتتاحية واضحة في أول ثانيتين', decision: 'APPROVE_SLOT', owner_role_id: 'AGT-04',
});
const COUNCIL = JSON.stringify({
  meeting_summary_ar: 'اخترنا فكرتين هادئتين لقناة اليوم', limitation_ar: 'الأرقام العامة لا تكشف أسباب المشاهدة', pre_release_check_ar: 'مراجعة النص قبل أي نشر',
  today_primary_slot: councilSlot('الأمانة حين لا يراك أحد', 'الأمانة'), today_secondary_slot: councilSlot('كلمة طيبة أصلحت بيتًا كاملًا', 'الكلمة الطيبة'),
});

test('The morning council is asked from Grok first, and an answer that breaks the council contract goes on to the free model', async () => {
  const { executePublicCouncilDecision } = await import('../functions/_omega-dual-intelligence.js');
  const { cairoNow } = await import('../functions/_creator-core.js');
  const { proof } = await import('../functions/_infrastructure/d1/workday-evidence-and-receipts.js');
  const convene = async (text) => {
    const d1 = await setup();
    d1.sql.exec("ALTER TABLE creator_meetings ADD COLUMN meeting_date TEXT; ALTER TABLE creator_meetings ADD COLUMN meeting_slot TEXT;");
    const order = [];
    const env = prodEnv(d1.db, {
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active', P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase', P2MEDIA_DEEPSEEK_QUALIFIED: 'true', P2MEDIA_GEMINI_VISION_ONLY: 'true',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429', P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    });
    const fetchImpl = async (url) => {
      if (url.endsWith('/language-models')) return Response.json({ models: [GROK_47] });
      if (url === 'https://api.grok.com/v1/chat/completions') { order.push('grok'); return grokReply('grok-4.7', { text }); }
      if (url.includes('sandbase')) order.push('free');
      return new Response('busy', { status: 503 });
    };
    try {
      const result = await measuredRequest(env, () => executePublicCouncilDecision(d1.db, env, {
        councilDate: cairoNow().date, publicSubscribers: 45, publicVideoCount: 12, resumeScheduledCouncil: true, fetchImpl,
      }));
      return { result, order, env, spent: d1.sql.prepare("SELECT capability, status FROM omega_emergency_spend_ledger WHERE model LIKE 'grok-%'").all().map((r) => ({ ...r })) };
    } finally { d1.close(); }
  };
  const good = await convene(COUNCIL);
  assert.equal(good.result.ok, true, JSON.stringify(good.result));
  assert.equal(good.result.provider, 'xai_grok_paid');
  assert.deepEqual(good.order, ['grok']);
  assert.deepEqual(good.spent, [{ capability: 'public_youtube_council_decision', status: 'SETTLED' }]);
  assert.equal(proof(good.result, good.env).cost_usd, 0.03);
  const broken = await convene('{"meeting_summary_ar":"ناقص"}');
  assert.equal(broken.order[0], 'grok');
  assert.ok(broken.order.includes('free'), 'the free route still gets its turn');
});

test('The council stops using Grok early enough to leave money for the episodes', async () => {
  const d1 = await setup({ spent: [{ model: 'grok-4.7', usd: 0.39 }] });
  try {
    assert.equal((await ask(d1, { capability: 'live_workday_task' })).result.error_code, 'EMERGENCY_DAILY_CAP_REACHED');
    assert.equal((await ask(d1)).result.ok, true);
  } finally { d1.close(); }
});

test('One rule decides which saved receipts are approved, in code and in SQL', async () => {
  const { approvedReceiptCostSql, isApprovedReceiptCost } = await import('../functions/_domain/provider/paid-receipt-policy.js');
  const d1 = await setup();
  try {
    for (const [provider, cost, ok] of [
      ['sandbase_deepseek_free', 0, true], ['sandbase_deepseek_free', 0.01, false], ['sandbase_deepseek_paid_emergency', 0.05, true],
      ['sandbase_deepseek_paid_emergency', 0.06, false], ['xai_grok_paid', 0.12, true], ['xai_grok_paid', 0.13, false], ['xai_grok_paid', -1, false], ['constructor', 0.01, false],
    ]) {
      const receipt = { provider, cost_usd: cost };
      assert.equal(isApprovedReceiptCost(receipt), ok, `${provider} ${cost}`);
      const row = d1.sql.prepare(`SELECT ${approvedReceiptCostSql('j', '$.receipt')} AS ok FROM (SELECT ? AS j)`).get(JSON.stringify({ receipt }));
      assert.equal(Boolean(row.ok), ok, `SQL ${provider} ${cost}`);
    }
    assert.equal(isApprovedReceiptCost(null), false);
  } finally { d1.close(); }
});

test('The site says plainly whether Grok has a key, and never shows the key', () => {
  const health = (grokKeyPresent) => buildAstraProviderHealth({ healthRows: [{ provider: 'gemini', status: 'HEALTHY' }], grokKeyPresent });
  assert.equal(health(true).grok.label, 'جاهز، لسه متطلبش', 'a key alone is not a working writer');
  assert.equal(health(false).grok.label, 'المفتاح لسه متضافش');
  assert.ok(!('grok' in health()));
});

test('When Google cannot review, the site transcribes and judges the film inside the daily cap, and never shows the key', async () => {
  const d1 = await setup({ spent: [{ model: 'grok-4.7', usd: 0.86 }] });
  const env = prodEnv(d1.db, { STUDIO_BRIDGE_KEY: 'bridge-fixture' });
  const verdict = { score: 90, verdict: 'PASS', lip_sync_ok: true, pronunciation_ok: true, captions_ok: true, issues_ar: [] };
  const sent = [];
  let speechStatus = 200;
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/language-models')) return Response.json({ models: [GROK_47] });
    sent.push({ url, body: init.body });
    if (url === 'https://api.grok.com/v1/stt') {
      return speechStatus === 200 ? Response.json({ text: 'سكينة', duration: 480, words: [{ text: 'سكينة', start: 0, end: 0.5 }] }) : new Response('', { status: speechStatus });
    }
    return grokLook('grok-4.7', JSON.stringify(verdict));
  };
  const post = async (body, auth = 'Bearer bridge-fixture') => {
    const response = await checkFilm({
      request: new Request('https://site.test/api/film-check', { method: 'POST', headers: { Authorization: auth }, body: JSON.stringify({ channel_id: 'tamanina_space', ...body }) }), env, fetchImpl,
    });
    return { status: response.status, body: await response.json() };
  };
  const listen = { step: 'transcript', audio_mp3_base64: btoa('mp3'), seconds: 480, language: 'ar' };
  const look = { step: 'review', prompt: 'راجع', pictures: ['anBn', 'anBn'] };

  assert.equal((await post(look, 'Bearer wrong')).status, 401);
  for (const bad of [{ step: 'voice' }, { ...listen, seconds: 0 }, { ...look, pictures: [] }, { ...look, pictures: Array(11).fill('anBn') }]) assert.equal((await post(bad)).status, 400);
  assert.equal((await post({ ...look, channel_id: 'zozo_crew' })).body.error, 'GROK_DISABLED');
  assert.equal(sent.length, 0);

  const heard = await post(listen);
  assert.deepEqual([heard.body.ok, heard.body.words.length, heard.body.cost_usd], [true, 1, 0.013333]);
  assert.deepEqual([...sent[0].body.keys()], ['model', 'language', 'file'], 'the provider ignores what comes after the file');
  // Writing stops at 85% of the cap; finishing a film that is already made may still use what is left.
  const seen = await post(look);
  assert.deepEqual([seen.body.ok, seen.body.model, seen.body.verdict.score], [true, 'grok-4.7', 90]);
  const question = JSON.parse(sent[1].body).input.at(-1).content;
  assert.deepEqual(question.map((part) => part.type), ['input_image', 'input_image', 'input_text']);
  assert.ok(!JSON.stringify([heard, seen]).includes(env.XAI_API_KEY));

  const saved = { ...verdict, issues: [], can_export_publish: true, evidence_scope: 'FULL_AUDIOVISUAL_MODEL_REVIEW', response_id: seen.body.response_id, artifact_sha256: 'a'.repeat(64) };
  assert.equal(hasPassingStudioAvQa({ ...saved, model: seen.body.model }), true);
  for (const model of ['grok-4', 'grok-imagine-video', 'grok-4.7-evil', '']) assert.equal(hasPassingStudioAvQa({ ...saved, model }), false, model);

  speechStatus = 503;
  assert.equal((await post(listen)).body.error, 'GROK_HTTP_503');
  assert.equal(d1.sql.prepare("SELECT actual_usd FROM omega_emergency_spend_ledger WHERE cost_source='HTTP_503'").get().actual_usd, 0);
  d1.sql.exec("UPDATE omega_emergency_spend_ledger SET actual_usd = 0.999 WHERE id = 'S-0'");
  assert.equal((await post(look)).body.error, 'EMERGENCY_DAILY_CAP_REACHED');
  d1.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'");
  assert.equal((await post(listen)).body.error, 'OMEGA_KILL_SWITCH_OR_DISABLED');
});

test('The dashboard reports what Grok last did, not only that a key exists', () => {
  const grok = (paidCalls, grokKeyPresent = true) => buildAstraProviderHealth({ emergencySpend: { used_usd: 0 }, grokKeyPresent, paidCalls }).grok.tone;
  const call = (status, cost_source) => [{ model: 'deepseek/x', status: 'SETTLED' }, { model: 'grok-4.7', status, cost_source }];
  assert.deepEqual([grok([], false), grok([]), grok(call('SETTLED', 'PROVIDER_REPORTED')), grok(call('SETTLED', 'PROVIDER_REPORTED_UNUSABLE')), grok(call('FAILED', 'HTTP_403'))],
    ['warn', 'muted', 'green', 'warn', 'warn']);
});

test('A refusal keeps the provider’s reason and never the key', async () => {
  const d1 = await setup();
  const answer = await callPaidGrok(d1.db, prodEnv(d1.db), {
    prompt: 'اكتب', channelId: 'tamanina_space', employeeId: 'AGT-04', capability: WRITER,
    fetchImpl: async (url) => (String(url).endsWith('/language-models') ? Response.json({ models: [GROK_47] }) : new Response('no credits for xai-abc123', { status: 403 })),
  });
  assert.deepEqual([answer.error_code, answer.detail], ['GROK_HTTP_403', 'no credits for [key]']);
});

test('A slow start does not cost Grok its turn: 62 seconds left is enough, 40 is not', () => {
  assert.deepEqual([104000, 62000, 48000, 40000].map(paidGrokLeadWindowMs), [80000, 48000, 34000, 0]);
});

test('One slow answer does not silence Grok for an hour; a refusal does', async () => {
  const ask = async (status, minutesAgo) => {
    const d1 = await setup({ spent: [{ model: 'grok-4.7', usd: 0.01 }] });
    d1.sql.prepare('UPDATE omega_emergency_spend_ledger SET status = ?, created_at = ?').run(status, new Date(Date.now() - minutesAgo * 60000).toISOString());
    const answer = await callPaidGrok(d1.db, prodEnv(d1.db), {
      prompt: 'اكتب', channelId: 'tamanina_space', capability: WRITER,
      fetchImpl: async (url) => (String(url).endsWith('/language-models') ? Response.json({ models: [GROK_47] }) : grokReply('grok-4.7')),
    });
    d1.close();
    return answer.ok;
  };
  assert.deepEqual([await ask('UNKNOWN_OUTCOME', 5), await ask('UNKNOWN_OUTCOME', 12), await ask('FAILED', 12), await ask('FAILED', 61)], [false, true, false, true]);
});

/** The provider's desk: it takes an order, gives a number, and keeps the answer. */
function desk({ readyAfter = Infinity, state = {} } = {}) {
  Object.assign(state, { orders: 0, asked: 0 });
  return { state, fetchImpl: async (url) => {
    if (url.endsWith('/language-models')) return Response.json({ models: [GROK_47] });
    if (url.endsWith('/chat/completions')) { state.orders += 1; return Response.json({ request_id: `order-${state.orders}` }); }
    assert.match(url, /deferred-completion\/order-\d+$/);
    state.asked += 1;
    if (state.lost) return new Response('', { status: state.lost });
    if (state.asked <= (state.readyAfter ?? readyAfter)) return new Response(null, { status: state.asked === 2 ? 503 : 202 });
    return grokReply('grok-4.7');
  } };
}
const write = (d1, env, fetchImpl, over = {}) => callPaidGrok(d1.db, env, {
  prompt: 'اكتب', channelId: 'tamanina_space', capability: WRITER, maxTimeoutMs: 30000, pause: async () => {}, fetchImpl, ...over,
});

test('An answer slower than one request is collected by the next one and paid for once', async (t) => {
  const d1 = await setup();
  const env = prodEnv(d1.db);
  const { state, fetchImpl } = desk();
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const pause = async (ms) => { now += ms; };
  const first = await write(d1, env, fetchImpl, { pause });
  assert.equal(first.error_code, 'GROK_STILL_WRITING');
  const spent = () => d1.sql.prepare("SELECT status, COUNT(*) n, SUM(COALESCE(actual_usd, estimated_usd)) usd FROM omega_emergency_spend_ledger WHERE id LIKE 'OMG-GRK-%'").get();
  assert.deepEqual([spent().status, spent().n, spent().usd > 0], ['UNKNOWN_OUTCOME', 1, true], 'money that may be spent stays counted');

  state.readyAfter = 0;
  now += 15 * 60000;
  const other = await write(d1, env, fetchImpl, { pause, prompt: 'حاجة تانية' });
  assert.deepEqual([other.ok, state.orders], [true, 2], 'another text is another order, and a slow answer does not rest the model');
  const second = await write(d1, env, fetchImpl, { pause });
  assert.deepEqual([second.ok, second.text, second.cost_usd, state.orders], [true, ANSWER, 0.03, 2]);
  assert.equal(d1.sql.prepare("SELECT COUNT(*) n FROM omega_emergency_spend_ledger WHERE status <> 'SETTLED'").get().n, 0);
  assert.equal((await write(d1, env, fetchImpl, { pause })).ok && state.orders, 3, 'a collected answer is not handed out twice');
});

test('Waiting survives a busy provider, and a lost or expired order is written again', async () => {
  const d1 = await setup();
  const env = prodEnv(d1.db);
  const busy = desk({ readyAfter: 3 });
  assert.deepEqual([(await write(d1, env, busy.fetchImpl)).ok, busy.state.asked], [true, 4]);
  busy.state.lost = 404;
  assert.equal((await write(d1, env, busy.fetchImpl)).error_code, 'GROK_HTTP_404');
  assert.equal(d1.sql.prepare("SELECT status FROM omega_emergency_spend_ledger WHERE cost_source = 'LOST_HTTP_404'").get().status, 'UNKNOWN_OUTCOME');
  d1.sql.exec("UPDATE omega_emergency_spend_ledger SET created_at = '2026-01-01T00:00:00Z'");
  busy.state.lost = null;
  assert.equal((await write(d1, env, busy.fetchImpl)).ok, true);
  assert.equal(busy.state.orders, 3);
});

test('The kill switch also stops collecting', async () => {
  const d1 = await setup();
  d1.sql.exec("UPDATE omega_control_state SET kill_switch_active = 1 WHERE id = 'global'");
  const { state, fetchImpl } = desk({ readyAfter: 0 });
  assert.equal((await write(d1, prodEnv(d1.db), fetchImpl)).error_code, 'OMEGA_KILL_SWITCH_OR_DISABLED');
  assert.deepEqual([state.orders, state.asked], [0, 0]);
});

test('A late answer finds its piece of work even when the numbers in the request changed, and no other work gets it', async () => {
  const d1 = await setup();
  const env = prodEnv(d1.db);
  const { state, fetchImpl } = desk();
  const council = { capability: 'longform_mini_council_pitch', maxTimeoutMs: 1000 };
  const late = await write(d1, env, fetchImpl, { ...council, prompt: 'مشاهدات 100', orderName: 'run-1:0:pitch' });
  assert.equal(late.error_code, 'GROK_STILL_WRITING');
  state.readyAfter = 0;
  assert.deepEqual([(await write(d1, env, fetchImpl, { ...council, prompt: 'مشاهدات 101', orderName: 'run-1:1:pitch' })).ok, state.orders], [true, 2], 'a new revision is new work');
  assert.deepEqual([(await write(d1, env, fetchImpl, { ...council, prompt: 'مشاهدات 102', orderName: 'run-1:0:pitch' })).ok, state.orders], [true, 2]);
});

test('Every episode writer, long and short, names its work', () => {
  const read = (name) => fs.readFileSync(path.join(REPO_ROOT, 'functions/_application/media', name), 'utf8');
  const long = read('release-longform-episode-use-case.js');
  for (const step of ['pitch', 'revision', '2a', '2b', 'shots']) assert.ok(long.includes(`orderFor('${step}')`), step);
  assert.match(read('longform-shot-list-use-case.js'), /orderName: orderName &&/);
  assert.match(read('release-workday-episodes.js'), /orderName: `\$\{releaseKey\}/);
});
