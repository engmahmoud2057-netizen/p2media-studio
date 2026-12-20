import {readFileSync as readIntegrity} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { ensureOmegaPhase2Tables } from '../functions/_omega-collective-brain.js';
import { ensureForgeTables } from '../functions/_omega-forge-core.js';
import { syncYouTubeAudienceComments } from '../functions/_audience-intelligence.js';
import {
  evaluateOrDispatchPendingSynapseTransfers,
  measureActualLearningMetrics,
  recordAutonomousLearning,
} from '../functions/_omega-synapse-layer.js';
import { runDailyFractalLearningHook } from '../functions/_omega-fractal-engine.js';
import { ensureLiveActivationTables, runPreMeetingIntelligenceEnrichment } from '../functions/_omega-live-orchestrator.js';
import {
  discoverLiveInstitutionalSignals,
  evaluateInstitutionalGoalAlignment,
  measureInstitutionalResourceUsage,
  runCloudflareHeartbeatSweep,
} from '../functions/_omega-autonomous-institution.js';
import { isDirectOperationalShiftQuestion } from '../functions/api/telegram.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrapStmt = (sql) => {
    const bindArgs = (args) => ({
      async first() { return raw.prepare(sql).get(...args) ?? null; },
      async all() { return { results: raw.prepare(sql).all(...args) }; },
      async run() {
        const res = raw.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(res.changes || 0), last_row_id: res.lastInsertRowid } };
      },
    });
    return {
      bind: (...args) => bindArgs(args),
      first: () => bindArgs([]).first(),
      all: () => bindArgs([]).all(),
      run: () => bindArgs([]).run(),
    };
  };
  return {
    raw,
    prepare: (sql) => wrapStmt(sql),
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    async exec(sql) { raw.exec(sql); return { ok: true }; },
  };
}

async function seedPhase2Db() {
  const db = createSqliteD1();
  await ensureOmegaTables(db);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { db.raw.exec(stmt.sql); } catch { /* idempotent */ }
  }
  await ensureOmegaPhase2Tables(db);
  await ensureLiveActivationTables(db);
  await ensureForgeTables(db);
  db.raw.exec(`
    CREATE TABLE IF NOT EXISTS creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, auto_pilot_enabled INTEGER DEFAULT 1, youtube_channel_id TEXT, subscribers INTEGER DEFAULT 50, views_28d INTEGER DEFAULT 16970, ctr_percent REAL DEFAULT 2.03, updated_at TEXT);
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, script_json TEXT, publish_status TEXT,
      youtube_video_id TEXT, views_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_budget_daily (day_utc TEXT PRIMARY KEY, neurons_used INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS creator_budget_ledger (id TEXT PRIMARY KEY, provider TEXT, day_utc TEXT, note TEXT, created_at TEXT);
    CREATE TABLE IF NOT EXISTS yt_shorts_intelligence (
      id TEXT PRIMARY KEY, channel_id TEXT, video_id TEXT, views INTEGER, engaged_views INTEGER,
      avg_view_duration_sec REAL, avg_pct_viewed REAL, stayed_to_watch_pct REAL, comments INTEGER DEFAULT 0, evaluated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_curiosity_discoveries (
      id TEXT PRIMARY KEY, channel_id TEXT, discovery_type TEXT, summary_ar TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS omega_telegram_proactive_outbox (
      id TEXT PRIMARY KEY, channel_id TEXT, category TEXT, status TEXT, retry_count INTEGER DEFAULT 0, last_error TEXT, title_ar TEXT, evidence_ids_json TEXT, created_at TEXT
    );
    INSERT OR REPLACE INTO creator_channels (id, name, handle, auto_pilot_enabled, youtube_channel_id, updated_at)
      VALUES ('tamanina_space', 'مساحة طمأنينة', '@TamaninaSpace', 1, 'UCoB5AoiEPpWCSI0IWZ9b3IA', '2026-12-17T18:00:00Z');
    INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
      VALUES ('global', 1, 0, 1, '2026-12-17T00:00:00Z');
    INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, updated_at)
      VALUES ('global', 'LIVE_CANARY', 'tamanina_space', 1, 0, '2026-12-17T00:00:00Z');
  `);
  return db;
}

test('Phase2-Sec5: YouTube comments sync never uses GEMINI_API_KEY, short-circuits on 403 insufficientPermissions without subrequest explosion, and discoverLiveInstitutionalSignals senses visual QA, resource pressure & goal deviation', async () => {
  const db = await seedPhase2Db();
  const nowIso = new Date().toISOString();
  for (let i = 1; i <= 6; i++) {
    db.raw.prepare(`INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, views, engaged_views, avg_view_duration_sec, avg_pct_viewed, comments, evaluated_at)
      VALUES (?, 'tamanina_space', ?, ?, 80, 18, 32.5, 2, ?)`).run(`SH-${i}`, `vid0000000${i}`, 300 + i * 10, nowIso);
  }

  // 5a) Even with GEMINI_API_KEY present + OAuth token returning 403 insufficientPermissions, MUST NOT use GEMINI_API_KEY and MUST short-circuit after 1 failed OAuth check per endpoint!
  let fetchCalls = 0;
  const cmtRes = await syncYouTubeAudienceComments(
    { DB: db, GEMINI_API_KEY: 'AIzaSyFakeGeminiKeyShouldNeverBeUsedForYouTube' },
    {
      channelId: 'tamanina_space',
      accessToken: 'fake-oauth-without-comments-scope',
      youtubeChannelId: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
      maxVideos: 6,
      fetchImpl: async (url) => {
        fetchCalls += 1;
        assert.ok(!String(url).includes('key=AIzaSyFakeGeminiKey'), 'must NEVER pass GEMINI_API_KEY to YouTube commentThreads');
        return {
          ok: false,
          status: 403,
          text: async () => JSON.stringify({ error: { errors: [{ reason: 'insufficientPermissions' }], message: 'Request had insufficient authentication scopes.' } }),
        };
      },
    },
  );
  assert.equal(cmtRes.ok, false);
  assert.equal(cmtRes.status, 'CREDENTIAL_OR_API_SCOPE_REQUIRED');
  assert.equal(cmtRes.credential_gap.required, true);
  assert.match(cmtRes.credential_gap.minimum_founder_action_ar, /YOUTUBE_API_KEY/);
  assert.ok(fetchCalls <= 2, `expected immediate auth short-circuit (<=2 calls), got ${fetchCalls}`);

  // 5b) discoverLiveInstitutionalSignals detects visual quality blocker, resource pressure, publishing drought (>72h), and retention goal deviation (<38%)
  const oldPubIso = new Date(Date.now() - 100 * 3600 * 1000).toISOString();
  const staleResIso = new Date(Date.now() - 40 * 60 * 1000).toISOString();
  const todayUtc = new Date().toISOString().slice(0, 10);
  db.raw.prepare(`INSERT INTO creator_episodes (id, channel_id, title_ar, script_json, publish_status, youtube_video_id, created_at, updated_at)
    VALUES ('EP-OLD-PUB', 'tamanina_space', 'حلقة قديمة', '{}', 'published_youtube_verified', 'vidold11111', ?, ?),
           ('EP-QA-BLK', 'tamanina_space', 'حلقة جودة', '{}', 'qa_exhausted_escalated', '', ?, ?)`).run(oldPubIso, oldPubIso, nowIso, nowIso);
  db.raw.prepare(`INSERT INTO creator_budget_daily (day_utc, neurons_used) VALUES (?, 7600)`).run(todayUtc);
  db.raw.prepare(`INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, status, correlation_id, created_at, updated_at)
    VALUES ('RES-STALE-1', 'res-stale-1', ?, 'tamanina_space', 'sandbase', 1, 'RESERVED', 'OMG-C1', ?, ?)`).run(todayUtc, staleResIso, staleResIso);

  const signals = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  const types = new Set(signals.map((s) => s.signal_type));
  assert.ok(types.has('visual_quality_blocker'));
  assert.ok(types.has('resource_headroom_pressure'));
  assert.ok(types.has('goal_deviation_publishing_drought'));
  assert.ok(types.has('goal_deviation_retention'));
  db.raw.close();
});

test('Phase2-Sec6: SYNAPSE deduplicates semantic repeat candidates, preserves strict G16 cryptographic gate (zero unsigned promotion), measures actual reuse, and feeds FRACTAL weaknesses into pre-meeting enrichment', async () => {
  const db = await seedPhase2Db();
  const nowIso = new Date().toISOString();

  // 6a) Semantic candidate deduplication prevents duplicate inflation on repeated workday runs
  const l1 = await recordAutonomousLearning(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    problemContextAr: 'تحرير حلقات وردية العمل اليومية للقناة بعد اكتمال المراجعة الشرعية والرقابية',
    lessonAr: 'التحقق المسبق من صلاحية المرجع القرآني يمنع تعطل خط الاستوديو قبل الرندر',
    evidenceIds: ['EVD-1'],
  });
  assert.equal(l1.ok, true);
  assert.equal(l1.deduplicated, false);

  const l2 = await recordAutonomousLearning(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    problemContextAr: 'تحرير حلقات وردية العمل اليومية للقناة بعد اكتمال المراجعة الشرعية والرقابية (تشغيل مكرر)',
    lessonAr: 'التحقق المسبق من صلاحية المرجع القرآني يمنع تعطل خط الاستوديو قبل الرندر',
    evidenceIds: ['EVD-2'],
  });
  assert.equal(l2.ok, true);
  assert.equal(l2.deduplicated, true);
  assert.equal(l2.experience_id, l1.experience_id);

  // 6b) Pending transfer evaluation NEVER promotes without G16 Ed25519 signature, while honestly counting post-transfer traces
  db.raw.prepare(`INSERT INTO omega_synapse_transfers (id, experience_id, source_agent_id, target_agent_id, source_channel_id, target_channel_id, transfer_scope, transferred_principle_ar, status, shadow_mode, correlation_id, created_at, updated_at)
    VALUES ('OMG-TRF-TEST1', ?, 'AGT-10', 'AGT-04', 'tamanina_space', 'tamanina_space', 'CROSS_EMPLOYEE', 'مبدأ اختباري', 'PENDING_INDEPENDENT_EVAL', 1, 'OMG-C2', '2026-12-16T00:00:00Z', '2026-12-16T00:00:00Z')`).run(l1.experience_id);
  db.raw.prepare(`INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, channel_id, correlation_id, created_at)
    VALUES ('OMG-TRC-POST1', 'AGT-04', 'OMEGA-12', '[]', '{"provider":"sandbase_deepseek_free","capability":"live_workday_task"}', '["K-1"]', '["SK-1"]', '[]', '{}', '{}', 1, 1, '{"llm_calls":1,"input_tokens":500,"output_tokens":300,"latency_ms":4200,"cost_usd":0}', 'VERIFIED_PASS', 'tamanina_space', 'OMG-C3', ?)`).run(nowIso);

  const qRes = await evaluateOrDispatchPendingSynapseTransfers(db, { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' }, { channelId: 'tamanina_space' });
  assert.equal(qRes.ok, true);
  assert.equal(qRes.pending_transfers, 1);
  assert.equal(qRes.evaluated_signed_count, 0);
  assert.equal(qRes.awaiting_signed_evaluator_count, 1);
  assert.equal(qRes.results[0].promoted, false);
  assert.equal(qRes.results[0].observational_post_traces, 1);

  // Verify transfer remains PENDING_INDEPENDENT_EVAL (zero unvalidated G16 promotion!)
  const trfRow = db.raw.prepare("SELECT status FROM omega_synapse_transfers WHERE id = 'OMG-TRF-TEST1'").get();
  assert.equal(trfRow.status, 'PENDING_INDEPENDENT_EVAL');

  // 6c) Actual learning & reuse metrics read real trace reuse
  const metrics = await measureActualLearningMetrics(db, 'tamanina_space');
  assert.equal(metrics.ok, true);
  assert.equal(metrics.synapse_experiences.CANDIDATE.distinct, 1);
  assert.equal(metrics.reuse_7d.traces_reusing_knowledge, 1);
  assert.equal(metrics.reuse_7d.traces_reusing_skills, 1);

  // 6d) FRACTAL weakness-targeted curriculum persists weakness_focus_ar and reaches pre-meeting enrichment
  const fracEnv = { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_FRACTAL: 'true', P2MEDIA_FF_OMEGA_LIVE_ACTIVATION: 'true' };
  const frac = await runDailyFractalLearningHook(db, fracEnv, {
    channelId: 'tamanina_space',
    meetingId: 'CMTG-PUB:tamanina_space:2026-12-17',
    observedWeaknesses: { qa_compliance: 0.42 },
    hasUsefulObjective: true,
  });
  assert.equal(frac.ok, true);
  assert.equal(frac.curriculum.status, 'CURRICULUM_GENERATED');
  assert.equal(frac.curriculum.tasks[0].domain, 'production_optimization');
  const enrich = await runPreMeetingIntelligenceEnrichment(db, fracEnv, {
    channelId: 'tamanina_space',
    meetingSlot: '10:15_morning_briefing',
    chRow: { id: 'tamanina_space', name: 'مساحة طمأنينة' },
  });
  assert.equal(enrich.active, true);
  assert.match(enrich.shadow_brief_ar || enrich.prompt_injection_block_ar, /تركيز FRACTAL الموجه لنقاط ضعف تشغيلية مرصودة/);
  db.raw.close();
});

test('Phase2-Sec7: Goal-directed autonomy prioritizes competing objectives objectively without hardcoded quotas and flags recurring failures (>=2 in 48h) for strategy revision', async () => {
  const db = await seedPhase2Db();
  const nowIso = new Date().toISOString();
  // Seed 2 recent autonomous ownership tasks for visual_quality_blocker -> MUST trigger recurring_strategy_revision_required!
  for (let i = 1; i <= 2; i++) {
    db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES (?, 'tamanina_space', 'autonomous_problem_ownership', 'COMPLETED', 1, 0, 2, 'OMG-O', '{"signal_type":"visual_quality_blocker"}', '', ?, ?)`).run(`OMG-TSK-REC-${i}`, nowIso, nowIso);
  }
  const evalGoal = await evaluateInstitutionalGoalAlignment(db, {
    channelId: 'tamanina_space',
    signals: [
      { signal_type: 'radar_opportunity', severity_rank: 1, summary_ar: 'فرصة ترند' },
      { signal_type: 'visual_quality_blocker', severity_rank: 3, summary_ar: 'حاجز جودة متكرر' },
      { signal_type: 'goal_deviation_retention', severity_rank: 2, summary_ar: 'انخفاض الاحتفاظ' },
    ],
  });
  assert.equal(evalGoal.ok, true);
  assert.equal(evalGoal.recurring_revisions_needed, 1);
  assert.equal(evalGoal.prioritized_signals[0].signal_type, 'visual_quality_blocker');
  assert.equal(evalGoal.prioritized_signals[0].objective_id, 'OBJ_QUALITY_SHARIA');
  assert.equal(evalGoal.prioritized_signals[0].recurring_strategy_revision_required, true);
  assert.match(evalGoal.prioritized_signals[0].justified_subgoal_ar, /مراجعة الاستراتيجية المتكررة الفشل/);
  db.raw.close();
});

test('Phase2-Sec8: Telegram Fast-Path protects Production from routine status reasoning while preserving deep reasoning; resource usage measures calls/tokens/latency/reservations; Heartbeat advances V5 background continuity when reserves permit', async () => {
  // 8a) Telegram Fast-Path classification
  assert.equal(isDirectOperationalShiftQuestion('اخبار v5 ايه؟'), true);
  assert.equal(isDirectOperationalShiftQuestion('استهلاك الموارد والكوتا كام؟'), true);
  assert.equal(isDirectOperationalShiftQuestion('عدد المشتركين كام دلوقتي؟'), true);
  // Complex creative/strategic asks MUST NOT be intercepted by Fast-Path!
  assert.equal(isDirectOperationalShiftQuestion('اكتب سكريبت خاطرة جديدة عن الصبر'), false);
  assert.equal(isDirectOperationalShiftQuestion('ناقش وانتقد خطة المحتوى للاسبوع الجاي'), false);

  // 8b) Actual measured resource consumption (calls, tokens, latency, reservations)
  const db = await seedPhase2Db();
  const nowIso = new Date().toISOString();
  db.raw.prepare(`INSERT INTO omega_execution_traces (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, channel_id, correlation_id, created_at)
    VALUES ('T-1', 'AGT-10', 'OMEGA-12', '[]', '{"provider":"sandbase_deepseek_free","capability":"live_workday_task"}', '[]', '[]', '[]', '{}', '{}', 0, 1, '{"llm_calls":3,"input_tokens":1200,"output_tokens":950,"latency_ms":14500,"cost_usd":0}', 'COMPLETED', 'tamanina_space', 'C-1', ?)`).run(nowIso);
  db.raw.prepare(`INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, status, correlation_id, created_at, updated_at)
    VALUES ('R-1', 'rk-1', '2026-12-17', 'tamanina_space', 'sandbase', 3, 3, 'RECONCILED', 'C-1', ?, ?)`).run(nowIso, nowIso);
  const usage = await measureInstitutionalResourceUsage(db, { channelId: 'tamanina_space', lookbackDays: 7 });
  assert.equal(usage.ok, true);
  assert.equal(usage.measured_llm_calls, 3);
  assert.equal(usage.measured_input_tokens, 1200);
  assert.equal(usage.measured_output_tokens, 950);
  assert.equal(usage.avg_latency_ms, 14500);
  assert.equal(usage.reservations_breakdown.length, 1);

  // 8c) Heartbeat advances V5 Arena continuity in background when reserves permit (no 7-day postponement!)
  const arenaDb = createSqliteD1();
  await ensureOmegaTables(arenaDb);
  arenaDb.raw.exec(`
    CREATE TABLE IF NOT EXISTS arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT);
    INSERT INTO arena_isolation VALUES (1, 'p2media-public-arena');
  `);
  const v5Sha = 'c9b9ce0a2cca9d8bf124c37cfb3186e008d5ab5c';
  arenaDb.raw.prepare(`INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
    VALUES ('AUD-V5-1', 'arena_runner', 'ARENA_CONF_PAUSED_QUOTA', 'tamanina_space', 'CONF-20261215-V5-CONFIRMATORY-FRA16', 'PAUSED', ?, ?)`).run(
    JSON.stringify({ protocol: { release: v5Sha, suite: 'FRA16', model: 'deepseek/deepseek-v4.1-flash:free', provider: 'sandbase_deepseek_free', base_batch_id: 'CONF-20261215-V5-CONFIRMATORY' } }),
    nowIso,
  );
  db.raw.exec(readIntegrity('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  let arenaDispatched = false;
  const hb = await runCloudflareHeartbeatSweep(
    {
      DB: db,
      ARENA_DB: arenaDb,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: 'f'.repeat(40),
      GITHUB_DISPATCH_TOKEN: 'gh-tok-test',
      SANDBASE_TIER: 'silver',
    },
    {
      channelId: 'tamanina_space',
      nowMs: Date.parse('2026-12-16T12:00:00Z'),
      fetchImpl: async (url, opts) => {
        if (String(url).includes('/omega11_reality.yml/runs')) {
          return { ok: true, status: 200, json: async () => ({ workflow_runs: [] }) };
        }
        if (String(url).includes('/omega11_reality.yml/dispatches') && opts?.method === 'POST') {
          arenaDispatched = true;
          return { ok: true, status: 204 };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      },
    },
  );
  assert.equal(hb.ok, true);
  assert.equal(arenaDispatched, true);
  assert.equal(hb.arena_background_recovery.dispatched, true);
  assert.equal(hb.arena_background_recovery.suite, 'FRA16');

  arenaDb.raw.close();
  db.raw.close();
});
