import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  isGeminiVisionOnlyPolicy,
  selectComplexityRoutingTier,
  COMPLEXITY_ROUTING_TIERS,
} from '../functions/_omega-cognitive-policy.js';
import {
  readPrivateTelegramProviderCooldown,
  runPrivateTelegramGemini,
  markProviderCooldown,
  executeDualReasoning,
} from '../functions/_omega-dual-intelligence.js';
import { onRequestPost as visionQaPost } from '../functions/api/vision-qa.js';
import {
  hasActiveMorningWorkflowRun,
  reapStaleIdempotencyLocks,
  discoverLiveInstitutionalSignals,
} from '../functions/_omega-autonomous-institution.js';
import {
  isDirectOperationalShiftQuestion,
  getSimpleTelegramAnswer,
} from '../functions/api/telegram.js';
import {
  OMEGA_AUDIT_CRON,
  OMEGA_HEARTBEAT_CRON,
  resolveCronJob,
  reapStaleArenaJournalLocks,
} from '../cron_dispatcher/src/index.js';
import { diagnoseInstitutionalCognitiveFailures } from '../forge/intelligence/intelligence_lab.mjs';
import { classifyInFlightOperationalFailure } from '../functions/_omega-forge-core.js';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE IF NOT EXISTS omega_control_state (
      id TEXT PRIMARY KEY, omega_enabled INTEGER DEFAULT 1, kill_switch_active INTEGER DEFAULT 0,
      kill_epoch INTEGER DEFAULT 0, kill_reason TEXT DEFAULT '', killed_by TEXT DEFAULT '',
      killed_at TEXT, global_llm_daily_cap INTEGER DEFAULT 10, per_channel_llm_daily_cap INTEGER DEFAULT 5, updated_at TEXT
    );
    INSERT INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at) VALUES ('global', 1, 0, 0, '2026-12-17T00:00:00Z');
    CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER DEFAULT 1, youtube_channel_id TEXT, subscribers INTEGER DEFAULT 50, updated_at TEXT
    );
    INSERT INTO creator_channels VALUES ('tamanina_space', 1, 'UCoB5AoiEPpWCSI0IWZ9b3IA', 50, '2026-12-17T00:00:00Z');
    CREATE TABLE IF NOT EXISTS omega_provider_health (
      provider TEXT PRIMARY KEY, status TEXT, cooldown_until TEXT, consecutive_failures INTEGER DEFAULT 0,
      last_error_code TEXT, last_error TEXT, last_success_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_resource_reservations (
      id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE, day_key TEXT, channel_id TEXT, call_category TEXT,
      units_reserved INTEGER, units_actual INTEGER, gpu_seconds_reserved REAL DEFAULT 0,
      estimated_cost_usd REAL DEFAULT 0, status TEXT, correlation_id TEXT, lease_id TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_idempotency_keys (
      idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
      status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_tasks (
      id TEXT PRIMARY KEY, experiment_id TEXT, channel_id TEXT, task_type TEXT, status TEXT,
      depth INTEGER DEFAULT 0, retry_count INTEGER DEFAULT 0, max_retries INTEGER DEFAULT 2,
      correlation_id TEXT, lease_id TEXT, checkpoint_json TEXT, error_msg TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_execution_traces (
      execution_id TEXT PRIMARY KEY, employee_id TEXT, intelligence_architecture_version TEXT,
      activated_intelligence_modules_json TEXT, actual_model_and_provider_json TEXT,
      retrieved_knowledge_ids_json TEXT, applied_skill_ids_json TEXT, evidence_references_json TEXT,
      original_decision_json TEXT, final_decision_json TEXT, intelligence_changed_decision INTEGER DEFAULT 0,
      decision_actually_executed INTEGER DEFAULT 0, resource_consumption_json TEXT, observed_outcome TEXT,
      active_production_mode TEXT, fallback_reason TEXT, provenance_class TEXT, channel_id TEXT,
      meeting_id TEXT, episode_id TEXT, correlation_id TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_reasoning_checkpoints (
      id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE, channel_id TEXT, employee_id TEXT, capability TEXT,
      status TEXT, prompt_hash TEXT, payload_json TEXT, correlation_id TEXT, attempts INTEGER DEFAULT 0,
      last_error TEXT, resumed_trace_id TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_external_reconciliation (
      id TEXT PRIMARY KEY, channel_id TEXT, status TEXT, external_ref_id TEXT, external_target TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_collab_events (
      event_id TEXT PRIMARY KEY, sender_agent_id TEXT, recipient_agent_ids_json TEXT, channel_scope TEXT,
      objective_ar TEXT, status TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_audit_log (
      id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT,
      outcome TEXT, detail_json TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT,
      chair_agent_id TEXT, live_stats_json TEXT, outliers_json TEXT, decision_json TEXT, model_used TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, remediation_count INTEGER DEFAULT 0, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_synapse_transfers (
      id TEXT PRIMARY KEY, experience_id TEXT, source_agent_id TEXT, target_agent_id TEXT, source_channel_id TEXT,
      status TEXT, delta_score REAL, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_synapse_experiences (
      id TEXT PRIMARY KEY, channel_scope TEXT, status TEXT, original_experience_json TEXT,
      compressed_summary_ar TEXT, invalidation_reason TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_events (
      id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE, channel_id TEXT, event_type TEXT,
      producer TEXT, correlation_id TEXT, payload_json TEXT, created_at TEXT
    );
  `);
  return {
    raw,
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params.map((p) => (p === undefined ? null : p)); return this; },
        async first() { return raw.prepare(sql).get(...this._params) || null; },
        async all() { return { success: true, results: raw.prepare(sql).all(...this._params) }; },
        async run() {
          const info = raw.prepare(sql).run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
  };
}

test('P0-1 GEMINI_VISION_ONLY: text-only requests make ZERO Gemini calls even during active Gemini cooldown, and Vision QA falls back to Workers AI Vision at $0.00', async () => {
  const db = makeDb();
  assert.equal(isGeminiVisionOnlyPolicy({ P2MEDIA_GEMINI_VISION_ONLY: 'true' }), true);

  const textPlan = selectComplexityRoutingTier({ capability: 'live_workday_task', prompt: 'تحليل استراتيجي معقد', geminiVisionOnly: true });
  assert.equal(textPlan.routing_tier, COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST);
  assert.equal(textPlan.allow_gemini_escalation, false);
  assert.deepEqual(textPlan.preferred_order, ['deepseek/deepseek-v4.1-flash:free']);

  const visionPlan = selectComplexityRoutingTier({ capability: 'thumbnail_qa', isVision: true, geminiVisionOnly: true });
  assert.equal(visionPlan.routing_tier, COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED);
  assert.equal(visionPlan.allow_deepseek_fallback, false);

  // Put Gemini in active COOLDOWN — Telegram text must NEVER be blocked or call Gemini
  await markProviderCooldown(db, 'gemini_public_audience', { errorCode: 'GEMINI_HTTP_429', reason: 'test_cd', cooldownSeconds: 600 });
  const env = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_COMPLEXITY_ROUTER_ENABLED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
    SANDBASE_API_KEY: 'sb_test_key_only',
    GEMINI_API_KEY: 'gem_prod_vision_only_key',
  };

  // Decoupled cooldown check: reads deepseek_free (HEALTHY), NOT gemini_public_audience (COOLDOWN)
  const tgHealth = await readPrivateTelegramProviderCooldown(db, env);
  assert.equal(tgHealth.provider, 'deepseek_free');
  assert.equal(tgHealth.cooldown_active, false);

  const calledUrls = [];
  const mockFetch = async (url) => {
    const u = String(url);
    calledUrls.push(u);
    if (u.includes('/models/deepseek/')) {
      return new Response(JSON.stringify({
        enabled: true,
        id: 'deepseek/deepseek-v4.1-flash:free',
        model_card: { prompt_token_price: 0, completion_token_price: 0 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.includes('/models')) {
      return new Response(JSON.stringify({
        data: [{ id: 'deepseek/deepseek-v4.1-flash:free', pricing: { prompt: '0', completion: '0' } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      id: '11111111-2222-3333-4444-555555555555',
      model: 'deepseek/deepseek-v4.1-flash:free',
      choices: [{ message: { content: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'رد سليم من ديب سيك بدون أي استدعاء لجيميناي.' }) } }],
      usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140, cost: 0, cost_usd: 0 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const tgRes = await runPrivateTelegramGemini(env, 'سؤال نصي تنفيذي من المؤسس', {
    channelId: 'tamanina_space',
    correlationId: 'OMG-TG-VISION-ONLY-1',
    employeeId: 'AGT-10',
    model: 'gemini-3.8-flash',
    thinking: 'adaptive',
    fetchImpl: mockFetch,
  });
  assert.equal(tgRes.calls, 1);
  assert.equal(tgRes.metadata?.provider, 'sandbase_deepseek_free');
  assert.equal(calledUrls.some((u) => u.includes('generativelanguage.googleapis.com')), false, 'ZERO Gemini URLs may be called for text-only Telegram');

  // Verify executeDualReasoning text-only also makes ZERO Gemini calls
  const dualRes = await executeDualReasoning(db, env, {
    prompt: 'حلل خطة الحلقة القادمة لقناة طمأنينة',
    channelId: 'tamanina_space',
    employeeId: 'AGT-04',
    capability: 'live_workday_task',
    fetchImpl: mockFetch,
  });
  assert.equal(dualRes.ok, true);
  assert.equal(dualRes.failover_triggered,false);
  assert.equal(dualRes.failover_reason,null);
  assert.equal(dualRes.provider, 'sandbase_deepseek_free');
  assert.equal(calledUrls.some((u) => u.includes('generativelanguage.googleapis.com')), false, 'ZERO Gemini URLs may be called for text-only workday');

  // Verify Vision QA automatic $0.00 fallback to Workers AI Vision when Gemini Vision is in cooldown
  await markProviderCooldown(db, 'gemini_vision_qa', { errorCode: 'GEMINI_VISION_HTTP_429', reason: 'vision_cd', cooldownSeconds: 600 });
  const fakePngB64 = Buffer.from('x'.repeat(1200)).toString('base64');
  let workersAiCalled = false;
  const visionReq = new Request('https://p2media-studio.pages.dev/api/vision-qa', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test-bridge' },
    body: JSON.stringify({
      episode_id: 'EP-VISION-FB',
      channel_id: 'tamanina_space',
      mode: 'modern_graphic_art_review',
      contact_sheet_base64: fakePngB64,
    }),
  });
  const visionResp = await visionQaPost({
    request: visionReq,
    env: {
      DB: db,
      STUDIO_BRIDGE_KEY: 'test-bridge',
      GEMINI_API_KEY: 'gem_prod_vision_only_key',
      AI: {
        async run(model) {
          workersAiCalled = true;
          assert.equal(model, '@cf/meta/llama-3.2-11b-vision-instruct');
          return {
            response: JSON.stringify({
              art_score: 91,
              passed: true,
              needs_art_upgrade: false,
              severity: 'none',
              critique_ar: 'تصميم متزن وواضح داخل منطقة الأمان.',
              viral_ctr_verdict_ar: 'جاذبية عالية',
              panel_issues: [],
              art_upgrade_overrides: {},
            }),
          };
        },
      },
    },
  });
  assert.equal(visionResp.status, 200);
  const vJson = await visionResp.json();
  assert.equal(workersAiCalled, true);
  assert.equal(vJson.provider, 'workers_ai_vision');
  assert.equal(vJson.fallback_used, true);
  assert.equal(vJson.passed, true);
});

test('P0-2 Workday graceful <30m checkpoint, unified 25m stale reaper, and Telegram excluded from hasActiveMorningWorkflowRun', async () => {
  const wdSrc = [
    fs.readFileSync(new URL('../functions/_omega-public-workday.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/workday/execute-workday-use-cases.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/workday/workday-recovery-and-reporting.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(wdSrc, /datetime\('now','-25 minutes'\)/);
  assert.doesNotMatch(wdSrc, /datetime\('now','-45 minutes'\)/);

  const pySrc = fs.readFileSync(new URL('../studio/hydrogen_patient_client.py', import.meta.url), 'utf8');
  assert.match(pySrc, /WORKDAY_GRACEFUL_BUDGET_SEC/);
  assert.match(pySrc, /WORKDAY_GRACEFUL_CHECKPOINT/);
  assert.match(pySrc, /workday_graceful_continuation/);

  const wfSrc = fs.readFileSync(new URL('../.github/workflows/creator_os_morning_briefing.yml', import.meta.url), 'utf8');
  assert.match(wfSrc, /Telegram Executive/);
  assert.match(wfSrc, /WORKDAY_GRACEFUL_BUDGET_SEC:\s*'1680'/);

  // Telegram active run MUST NOT block workday recovery!
  const blockedByTelegramOnly = await hasActiveMorningWorkflowRun('gh_test', async () => new Response(JSON.stringify({
    workflow_runs: [
      { id: 1, status: 'in_progress', display_title: 'Telegram Executive (private-reason:OMG-CHK-123)' },
      { id: 2, status: 'completed', display_title: 'Workday & Council (WD-123)' },
    ],
  }), { status: 200 }));
  assert.equal(blockedByTelegramOnly, false);

  const blockedByRealWorkday = await hasActiveMorningWorkflowRun('gh_test', async () => new Response(JSON.stringify({
    workflow_runs: [
      { id: 1, status: 'in_progress', display_title: 'Telegram Executive (private-reason:OMG-CHK-123)' },
      { id: 3, status: 'in_progress', display_title: 'Workday & Council (WD-ffc744a6-20261217)' },
    ],
  }), { status: 200 }));
  assert.equal(blockedByRealWorkday, true);

  // Orphaned OMG-TSK-DEL-* (>25m) & stale SandBase RESERVED (>25m) reaping
  const db = makeDb();
  const oldIso = new Date(Date.now() - 35 * 60 * 1000).toISOString();
  db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, correlation_id, created_at, updated_at) VALUES ('OMG-TSK-DEL-OLD1', 'tamanina_space', 'executive_specialist_delegation', 'IN_PROGRESS', 'C1', ?, ?)`).run(oldIso, oldIso);
  db.raw.prepare(`INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, status, correlation_id, created_at, updated_at) VALUES ('RES-SB-1', 'sb:old1', '2026-12-17', 'tamanina_space', 'operations:primary_llm:provider:shared-sandbase:deepseek-v4.1-flash-free', 1, 'RESERVED', 'C1', ?, ?)`).run(oldIso, oldIso);
  const reaped = await reapStaleIdempotencyLocks(db, { thresholdMinutes: 25 });
  assert.equal(reaped.reaped_delegations, 1);
  assert.equal(reaped.reaped_sandbase_reservations, 1);
});

test('P0-3 Cloudflare 15m Heartbeat cron preserves OMEGA_AUDIT_CRON, resolves cloudflare_heartbeat_sweep, and auto-reaps stale Arena NULL locks fail-closed', async () => {
  const hb = resolveCronJob(OMEGA_HEARTBEAT_CRON, Date.UTC(2026, 11, 17, 12, 15, 0));
  assert.equal(hb?.label, '15M_CLOUDFLARE_INSTITUTIONAL_HEARTBEAT');
  assert.equal(hb?.path, '/api/company-ops');
  assert.equal(hb?.body?.action, 'cloudflare_heartbeat_sweep');
  assert.equal(resolveCronJob(OMEGA_AUDIT_CRON, Date.UTC(2026, 11, 17, 8, 15, 0))?.cairo_slot, '10:15');

  const rawArena = new DatabaseSync(':memory:');
  rawArena.exec(`
    CREATE TABLE arena_action_journal (op TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, status TEXT, cooldown_until TEXT, consecutive_failures INTEGER DEFAULT 0, last_error_code TEXT, last_error TEXT, updated_at TEXT);
    CREATE TABLE omega_audit_log (id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT);
  `);
  rawArena.prepare(`INSERT INTO arena_action_journal (op, digest, result, created_at) VALUES ('stale_null', 'd1', NULL, datetime('now','-40 minutes'))`).run();
  rawArena.prepare(`INSERT INTO arena_action_journal (op, digest, result, created_at) VALUES ('fresh_null', 'd2', NULL, datetime('now','-5 minutes'))`).run();
  rawArena.prepare(`INSERT INTO arena_action_journal (op, digest, result, created_at) VALUES ('completed_cell', 'd3', '{"ok":true}', datetime('now','-90 minutes'))`).run();
  rawArena.prepare(`INSERT INTO omega_provider_health (provider, status, cooldown_until, consecutive_failures, last_error_code, updated_at) VALUES ('gemini_arena_cohort', 'COOLDOWN', datetime('now','-10 minutes'), 2, 'GEMINI_HTTP_429', datetime('now','-20 minutes'))`).run();
  const arenaDb = {
    prepare(sql) {
      return {
        _p: [],
        bind(...a) { this._p = a; return this; },
        async run() { const info = rawArena.prepare(sql).run(...this._p); return { success: true, meta: { changes: Number(info?.changes || 0) } }; },
      };
    },
  };
  const skippedActive = await reapStaleArenaJournalLocks({ ARENA_DB: arenaDb }, {
    fetchImpl: async () => new Response(JSON.stringify({ workflow_runs: [{ id: 1, status: 'in_progress' }] }), { status: 200 }),
  });
  assert.equal(skippedActive.skipped, true);
  assert.equal(skippedActive.reason, 'ACTIVE_ARENA_RUN_PRESENT');
  assert.equal(rawArena.prepare('SELECT COUNT(*) AS c FROM arena_action_journal').get().c, 3);

  const reapedIdle = await reapStaleArenaJournalLocks({ ARENA_DB: arenaDb }, {
    fetchImpl: async () => new Response(JSON.stringify({ workflow_runs: [{ id: 1, status: 'completed' }] }), { status: 200 }),
  });
  assert.equal(reapedIdle.ok, true);
  assert.equal(reapedIdle.reaped_locks, 1);
  assert.equal(reapedIdle.healed_cooldowns, 1);
  const remainingOps = rawArena.prepare('SELECT op FROM arena_action_journal ORDER BY op').all().map((r) => r.op);
  assert.deepEqual(remainingOps, ['completed_cell', 'fresh_null'], 'Must delete ONLY stale >25m NULL locks and preserve completed + fresh rows');
  assert.equal(rawArena.prepare("SELECT status FROM omega_provider_health WHERE provider='gemini_arena_cohort'").get().status, 'HEALTHY');
});

test('P0-4 Scheduled 10:15 Council scope separated from pre-10:15 Telegram meeting + Arena fail-closed key isolation', () => {
  const mtgSrc = [
    fs.readFileSync(new URL('../functions/api/meeting.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/workday/convene-executive-meeting-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(mtgSrc, /const isTelegramAdhocSlot = meetingSlot === 'telegram_founder_request';/);
  assert.match(mtgSrc, /CMTG-TG:\$\{channelId\}:\$\{cairo\.date\}/);
  assert.match(mtgSrc, /WHERE id = \? AND channel_id = \? LIMIT 1/);

  const dualSrc = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/providers/gemini-emergency-and-arena-gateway.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(dualSrc, /env\?\.GEMINI_ARENA_API_KEY \|\| env\?\.ARENA_CONFIRMED_FREE_GEMINI_KEY \|\| ''/);
});

test('P0-5 Arabic Fast-Path (0 LLM), Telegram latency/timestamp fixes, Progress UX cap, and Lab/Radar/Signals operational bottleneck detection', async () => {
  for (const q of [
    'اخبار اليوم ايه؟',
    'مجلس الساعه 10 وربع عمل ايه',
    'مجلس ساعه ١٠ وربع عمل ايه',
    'ايه اخبار البروفة',
    'حالة الوردية',
    'المشتركين كام',
    'هل احنا هولد؟',
  ]) {
    assert.equal(isDirectOperationalShiftQuestion(q), true, `Expected fast-path match for: ${q}`);
  }
  assert.equal(isDirectOperationalShiftQuestion('اجمعهم في نقاش مشترك من جولتين وانتقد التحليل'), false);
  assert.equal(getSimpleTelegramAnswer('كام عدد المشتركين', { name_ar: 'طارق' }, { subscribers: 50, updated_at: '2026-12-17' })?.includes('50'), true);

  const tgSrc = [
    fs.readFileSync(new URL('../functions/api/telegram.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/telegram/handle-human-director-message-use-case.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/telegram/telegram-recovery-and-webhook-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(tgSrc, /latency_ms:\s*Math\.max\(0,\s*Date\.now\(\)\s*-\s*msgExecStartMs\)/);
  assert.match(tgSrc, /const replyCompletedCairoIso = cairoNow\(\)\.iso;/);
  assert.match(tgSrc, /progressNoticeCount < 2/);

  // Operational degradation detection across Signals, Intelligence Lab, and Tool Gap Radar
  const db = makeDb();
  const old5m = new Date(Date.now() - 12 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
  const old30m = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const nowIso = new Date().toISOString();
  db.raw.prepare(`INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, created_at, updated_at) VALUES ('OMG-CHK-STUCK1', 'k1', 'tamanina_space', 'AGT-10', 'private_telegram', 'TG_RUNNING', 'h', '{}', 'C1', 1, ?, ?)`).run(old5m, old5m);
  db.raw.prepare(`INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at) VALUES ('OMG-TRC-SLOW1', 'AGT-10', 'OMEGA_12', '[]', '{}', '[]', '[]', '[]', '{"route":"telegram"}', '{}', '{"llm_calls":7,"latency_ms":542000}', 'EXECUTIVE_TOOLS_EXECUTED', 'LIVE_ADAPTIVE', 'LIVE_OMEGA', 'tamanina_space', 'C1', ?)`).run(nowIso);
  db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, correlation_id, created_at, updated_at) VALUES ('OMG-TSK-WD-STUCK', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'RUNNING', 'C2', ?, ?)`).run(old30m, old30m);

  const signals = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  const types = new Set(signals.map((s) => s.signal_type));
  assert.equal(types.has('telegram_checkpoint_stuck'), true);
  assert.equal(types.has('telegram_high_latency'), true);
  assert.equal(types.has('failed_or_unverified_task'), true);

  const labDiag = await diagnoseInstitutionalCognitiveFailures(db, { channelId: 'tamanina_space' });
  const labOutcomes = new Set((labDiag.recurring_reasoning_errors || []).map((e) => e.observed_outcome));
  assert.equal(labOutcomes.has('TELEGRAM_LATENCY_EXCEEDED'), true);
  assert.equal(labOutcomes.has('TELEGRAM_CHECKPOINT_STUCK'), true);
  assert.equal(labOutcomes.has('WORKDAY_STALE_TASK'), true);

  const radarClass = classifyInFlightOperationalFailure({
    stage: 'research',
    error_code: 'TELEGRAM_LATENCY_EXCEEDED',
    error_message: 'Telegram reply latency 542s exceeded 60s SLA',
  }, { priorSimilarFailures24h: 2 });
  assert.equal(radarClass.remedy_class, 'NEW_SOFTWARE_INVENTION');
});
