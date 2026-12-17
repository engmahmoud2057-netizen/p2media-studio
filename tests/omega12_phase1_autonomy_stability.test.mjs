import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  dispatchBoundedWorkdayTaskRecovery,
  dispatchProductionContinuationWorkflow,
  runDeterministicWorkdayRecoverySweep,
} from '../functions/_omega-public-workday.js';
import {
  authorizeDurableExecutiveTaskCreation,
  executeAuthorizedExecutiveTool,
} from '../functions/_omega-executive-tools.js';
import {
  detect14DayMeetingRepetition,
  loadRecent14DayTopicsAndVerses,
} from '../functions/api/meeting.js';
import {
  computeForgeProposalSemanticSimilarity,
  ensureForgeTables,
  proposeAndDeliverForgeInvention,
} from '../functions/_omega-forge-core.js';
import {
  runCloudflareHeartbeatSweep,
  runLiveProviderQuotaGuardSweep,
} from '../functions/_omega-autonomous-institution.js';
import {
  authorizeStudioUpload,
  claimStudioEpisode,
  completeStudioReceipt,
} from '../functions/_studio-atomic-claim.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const wrapStmt = (sql) => {
    const bindArgs = (args) => ({
      async first() {
        return raw.prepare(sql).get(...args) ?? null;
      },
      async all() {
        return { results: raw.prepare(sql).all(...args) };
      },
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
    async exec(sql) {
      raw.exec(sql);
      return { ok: true };
    },
  };
}

async function seedCoreDb() {
  const db = createSqliteD1();
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  db.raw.exec(`
    CREATE TABLE IF NOT EXISTS creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, auto_pilot_enabled INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS creator_episodes (
      id TEXT PRIMARY KEY, channel_id TEXT, format TEXT DEFAULT 'short', title_ar TEXT, hook_ar TEXT,
      description_ar TEXT, script_json TEXT, seo_json TEXT, ypp_score INTEGER DEFAULT 100,
      ypp_report_json TEXT, qa_report_json TEXT, publish_status TEXT, youtube_video_id TEXT,
      tiktok_publish_id TEXT, youtube_url TEXT, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_production_state (
      episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, prev_state TEXT,
      publish_idempotency_key TEXT, published_external_id TEXT, checkpoints_json TEXT, last_error TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT,
      chair_agent_id TEXT, live_stats_json TEXT, outliers_json TEXT, decision_json TEXT,
      model_used TEXT, created_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_budget_daily (day_utc TEXT PRIMARY KEY, neurons_used INTEGER DEFAULT 0);
    INSERT OR REPLACE INTO creator_channels (id, name, handle, auto_pilot_enabled) VALUES
      ('tamanina_space', 'مساحة طمأنينة', '@TamaninaSpace', 1),
      ('zozo_crew', 'عائلة زوزو', '@ZozoCrew', 0);
    INSERT OR REPLACE INTO omega_control_state (id, kill_switch_active, kill_epoch, updated_at)
      VALUES ('global', 0, 1, '2026-12-17T00:00:00Z');
  `);
  return db;
}

test('Phase1-Sec1: production_continuation.yml declares inputs; dispatcher aligns & falls back on 422; WORKER_RUNNER_LOST checks reservations+external reconciliation; deterministic recovery is never starved', async () => {
  const wfYml = fs.readFileSync(new URL('../.github/workflows/production_continuation.yml', import.meta.url), 'utf8');
  assert.match(wfYml, /workflow_dispatch:\s*\n\s+inputs:/);
  assert.match(wfYml, /workday_date:/);
  assert.match(wfYml, /trigger_reason:/);

  // 1a) Dispatcher sends declared inputs and falls back once on HTTP 422
  const bodies = [];
  const res422 = await dispatchProductionContinuationWorkflow(
    { GITHUB_DISPATCH_TOKEN: 'tok-test' },
    {
      workdayDate: '2026-12-17',
      triggerReason: 'autonomous_recovery:OMG-TSK-17',
      fetchImpl: async (_url, opts) => {
        bodies.push(JSON.parse(opts.body));
        if (bodies.length === 1) return { ok: false, status: 422 };
        return { ok: true, status: 204 };
      },
    },
  );
  assert.equal(res422.dispatched, true);
  assert.equal(res422.status, 'CONTINUATION_DISPATCHED_NO_INPUTS_FALLBACK');
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0].inputs.workday_date, '2026-12-17');
  assert.equal(bodies[1].inputs, undefined);

  // 1b) WORKER_RUNNER_LOST refuses replay if omega_resource_reservations or omega_external_reconciliation exists (even with 0 traces!)
  const db = await seedCoreDb();
  const sha = 'a'.repeat(40);
  const wdCorr = 'OMG-WD-REC1';
  const wdKey = 'founder-live-workday:tamanina_space:2026-12-17';
  const wdJson = JSON.stringify({
    workday_id: 'WD-11111111-20261217',
    date: '2026-12-17',
    commit_sha: sha,
    history: [{ job: { task_id: 'OMG-TSK-AGT07', owner_role_id: 'AGT-07', task_ar: 'مراجعة شرعية' }, worker_failure: { status: 'WORKER_RUNNER_LOST' } }],
  });
  db.raw.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'PARTIAL', ?, '2026-12-17T09:00:00Z', '2026-12-17T09:05:00Z')`).run(wdKey, wdCorr, wdJson);
  db.raw.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
    VALUES ('OMG-TSK-AGT07', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 0, 2, ?, ?, 'WORKER_RUNNER_LOST', '2026-12-17T09:01:00Z', '2026-12-17T09:02:00Z')`)
    .run(wdCorr, JSON.stringify({ owner_role_id: 'AGT-07', task_ar: 'مراجعة شرعية' }));

  // Seed an omega_resource_reservations row (0 traces!) -> MUST REFUSE REPLAY!
  db.raw.prepare(`INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, status, correlation_id, created_at, updated_at)
    VALUES ('RES-OMG-TSK-AGT07', 'res-key-agt07', '2026-12-17', 'tamanina_space', 'SANDBASE_CALL', 1, 'RESERVED', ?, '2026-12-17T09:01:30Z', '2026-12-17T09:01:30Z')`).run(wdCorr);
  const blockedRes = await dispatchBoundedWorkdayTaskRecovery({ DB: db, CF_PAGES_COMMIT_SHA: sha }, { channelId: 'tamanina_space', taskId: 'OMG-TSK-AGT07' });
  assert.equal(blockedRes.recovered, false);
  assert.equal(blockedRes.code, 'RUNNER_LOST_RESOURCE_RESERVATION_EXISTS_DO_NOT_REPLAY');

  // Remove reservation, seed omega_external_reconciliation -> MUST STILL REFUSE REPLAY!
  db.raw.exec("DELETE FROM omega_resource_reservations WHERE id = 'RES-OMG-TSK-AGT07'");
  db.raw.prepare(`INSERT INTO omega_external_reconciliation (id, idempotency_key, channel_id, external_target, request_fingerprint, status, correlation_id, created_at, updated_at)
    VALUES ('EXT-OMG-TSK-AGT07', 'ext-key-agt07', 'tamanina_space', 'youtube', 'fp-agt07', 'PENDING', ?, '2026-12-17T09:01:40Z', '2026-12-17T09:01:40Z')`).run(wdCorr);
  const blockedExt = await dispatchBoundedWorkdayTaskRecovery({ DB: db, CF_PAGES_COMMIT_SHA: sha }, { channelId: 'tamanina_space', taskId: 'OMG-TSK-AGT07' });
  assert.equal(blockedExt.recovered, false);
  assert.equal(blockedExt.code, 'RUNNER_LOST_EXTERNAL_RECONCILIATION_EXISTS_DO_NOT_REPLAY');

  // Clean external reconciliation -> ALL 4 proofs clean -> recovers cleanly & dispatches!
  db.raw.exec("DELETE FROM omega_external_reconciliation WHERE id = 'EXT-OMG-TSK-AGT07'");
  let dispatchedCalls = 0;
  const okRec = await dispatchBoundedWorkdayTaskRecovery(
    { DB: db, CF_PAGES_COMMIT_SHA: sha, GITHUB_DISPATCH_TOKEN: 'tok-test' },
    {
      channelId: 'tamanina_space',
      taskId: 'OMG-TSK-AGT07',
      fetchImpl: async () => { dispatchedCalls += 1; return { ok: true, status: 204 }; },
    },
  );
  assert.equal(okRec.recovered, true);
  assert.equal(okRec.reconciliation_mode, 'ZERO_PROVIDER_TRACE_RECONCILED_RETRY');
  assert.equal(okRec.reconciliation_checks.zero_resource_reservations, true);
  assert.equal(okRec.reconciliation_checks.zero_external_reconciliation, true);
  assert.equal(okRec.reconciliation_checks.text_only_council_assignment, true);
  assert.equal(okRec.dispatch_status, 'CONTINUATION_DISPATCHED');
  assert.equal(dispatchedCalls, 1);

  // 1c) Deterministic sweep dispatches continuation for JOB_ASSIGNED + PENDING task even when 6/6 ownership slots are exhausted
  for (let i = 0; i < 6; i++) {
    db.raw.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, created_at, updated_at)
      VALUES (?, 'autonomous_problem_ownership_slot', 'tamanina_space', 'OMG-OWN', 'COMPLETED', '2026-12-17T10:00:00Z', '2026-12-17T10:00:00Z')`).run(`autonomous-problem-ownership-slot:tamanina_space:h${i}`);
  }
  let sweepDispatches = 0;
  const sweep = await runDeterministicWorkdayRecoverySweep(
    { DB: db, GITHUB_DISPATCH_TOKEN: 'tok-test' },
    {
      channelId: 'tamanina_space',
      workdayDate: '2026-12-17',
      fetchImpl: async () => { sweepDispatches += 1; return { ok: true, status: 204 }; },
    },
  );
  assert.equal(sweep.action, 'PENDING_TASK_CONTINUATION_DISPATCHED');
  assert.equal(sweep.dispatched, true);
  assert.equal(sweepDispatches, 1);
  db.raw.close();
});

test('Phase1-Sec2: Studio atomic claim supports qa_recheck_pending and re-claims rendered_artifact_ready for scheduled YouTube publication without duplicate risk', async () => {
  const db = await seedCoreDb();
  const sha = 'b'.repeat(40);
  const env = { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: sha };
  db.raw.prepare(`INSERT INTO creator_episodes (id, channel_id, script_json, publish_status, youtube_video_id, tiktok_publish_id, created_at, updated_at)
    VALUES ('EP-RECHECK-1', 'tamanina_space', '{"surah_ayah_ref":"94:5"}', 'qa_recheck_pending', '', '', '2026-12-17T10:00:00Z', '2026-12-17T10:00:00Z')`).run();

  // 1) Claim qa_recheck_pending, pass QA with publish_youtube=false -> settles to rendered_artifact_ready
  const c1 = await claimStudioEpisode(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1001',
    runAttempt: 1,
    deploySha: sha,
    expectedScriptJson: '{"surah_ayah_ref":"94:5"}',
    explicitEpisode: true,
  });
  assert.equal(c1.ok, true);
  const s1 = await completeStudioReceipt(db, env, {
    claimId: c1.studio_claim.claim_id,
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1001',
    runAttempt: 1,
    deploySha: sha,
  }, { status: 'rendered_artifact_ready', qaJson: '{"can_export_publish":true,"artifact_sha256":"deadbeef"}' });
  assert.equal(s1.ok, true);

  // 2) Next scheduled Studio publish window re-claims rendered_artifact_ready (external_id was null), arms upload, and settles published
  const c2 = await claimStudioEpisode(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1002',
    runAttempt: 1,
    deploySha: sha,
    expectedScriptJson: '{"surah_ayah_ref":"94:5"}',
  });
  assert.equal(c2.ok, true);
  assert.equal(c2.studio_claim.qa_recovery.mode, 'publish_verified_artifact');
  const arm = await authorizeStudioUpload(db, env, {
    claimId: c2.studio_claim.claim_id,
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1002',
    runAttempt: 1,
    deploySha: sha,
  });
  assert.equal(arm.ok, true);
  const s2 = await completeStudioReceipt(db, env, {
    claimId: c2.studio_claim.claim_id,
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1002',
    runAttempt: 1,
    deploySha: sha,
  }, {
    status: 'published_youtube_verified',
    externalId: 'abc123XYZ99',
    youtubeUrl: 'https://youtube.com/shorts/abc123XYZ99',
    qaJson: '{"can_export_publish":true}',
    verifiedPublic: true,
  });
  assert.equal(s2.ok, true);
  // 3) Re-claiming after external_id is set is strictly blocked!
  const c3 = await claimStudioEpisode(db, env, {
    channelId: 'tamanina_space',
    episodeId: 'EP-RECHECK-1',
    runId: '1003',
    runAttempt: 1,
    deploySha: sha,
    expectedScriptJson: '{"surah_ayah_ref":"94:5"}',
  });
  assert.equal(c3.ok, false);
  db.raw.close();
});

test('Phase1-Sec3: create_durable_executive_task enforces server-validated auth, allowlist, scope & durable receipt (prefix NEVER grants permission); soft advisory Surah/keyword vs hard 30d verse', async () => {
  const db = await seedCoreDb();
  // Install exact Production P0 conversational trigger
  db.raw.exec(`
    CREATE TRIGGER omega_p0_block_conversational_telegram_tasks
    BEFORE INSERT ON omega_tasks
    WHEN NEW.correlation_id GLOB 'OMG-TG-EX-*'
    BEGIN
      SELECT RAISE(ABORT, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
    END;
  `);

  // 3a) Forged correlation ID prefix WITHOUT founderAuthorized MUST FAIL CLOSED!
  const spoofed = await authorizeDurableExecutiveTaskCreation(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    ownerId: 'AGT-16',
    taskType: 'INTERNAL_INVESTIGATION',
    objectiveAr: 'تحقيق داخلي في معدل الاحتفاظ',
    correlationId: 'OMG-AUTHTSK-SPOOFED',
    founderAuthorized: false,
  });
  assert.equal(spoofed.allowed, false);
  assert.equal(spoofed.code, 'EXECUTIVE_TASK_SERVER_AUTH_REQUIRED');

  // 3b) Forbidden side-effect scope MUST FAIL CLOSED even with founderAuthorized=true!
  const forbidden = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'create_durable_executive_task',
    args: { owner_employee_id: 'AGT-10', task_type: 'INTERNAL_INVESTIGATION', objective_ar: 'نشر على يوتيوب وتعديل V5' },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST1',
    founderAuthorized: true,
  });
  assert.equal(forbidden.ok, false);
  assert.equal(forbidden.error, 'EXECUTIVE_TASK_FORBIDDEN_SCOPE');

  // 3c) Paused channel blocks non-readonly task types
  const pausedBlocked = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'create_durable_executive_task',
    args: { owner_employee_id: 'AGT-04', task_type: 'CREATIVE_REFINEMENT', objective_ar: 'تحسين سيناريو جديد' },
    channelId: 'zozo_crew',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST2',
    founderAuthorized: true,
    isChannelPaused: true,
  });
  assert.equal(pausedBlocked.ok, false);
  assert.equal(pausedBlocked.error, 'PAUSED_CHANNEL_TASK_TYPE_BLOCKED');

  // 3d) Generic un-allowlisted conversational task STILL hits P0 trigger cleanly!
  const convBlocked = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'create_durable_executive_task',
    args: { owner_employee_id: 'AGT-16', task_type: 'FOUNDER_EXECUTIVE_TASK', objective_ar: 'مهمة دردشة عامة' },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST3',
    founderAuthorized: true,
  });
  assert.equal(convBlocked.ok, false);
  assert.equal(convBlocked.error, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');

  // 3e) Legitimate allowlisted internal task succeeds with durable authorization receipt in omega_audit_log!
  const allowed = await executeAuthorizedExecutiveTool(db, { DB: db }, {
    toolName: 'create_durable_executive_task',
    args: { owner_employee_id: 'AGT-16', task_type: 'INTERNAL_INVESTIGATION', objective_ar: 'تحليل أسباب انخفاض الاحتفاظ بعد الثانية 15' },
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-TEST4',
    founderAuthorized: true,
  });
  assert.equal(allowed.ok, true);
  assert.ok(allowed.created_task_id);
  const receipt = db.raw.prepare("SELECT * FROM omega_audit_log WHERE action = 'EXECUTIVE_TASK_AUTHORIZED_RECEIPT'").get();
  assert.ok(receipt?.id);
  const taskRow = db.raw.prepare('SELECT correlation_id, checkpoint_json FROM omega_tasks WHERE id = ?').get(allowed.created_task_id);
  assert.match(taskRow.correlation_id, /^OMG-AUTHTSK-/);
  const cp = JSON.parse(taskRow.checkpoint_json);
  assert.equal(cp.auth_receipt_id, receipt.id);
  assert.equal(cp.source_correlation_id, 'OMG-TG-EX-TEST4');

  // 3f) Anti-repetition split: exact 30d verse & Jaccard>=0.65 stay HARD blocked; same Surah diff ayah & single keyword are SOFT advisory
  db.raw.prepare(`INSERT INTO creator_episodes (id, channel_id, title_ar, script_json, publish_status, youtube_video_id, created_at, updated_at)
    VALUES ('EP-H1', 'tamanina_space', 'ليه بنخاف من الفقد في برد الشتاء؟', '{"surah_ayah_ref":"65:3"}', 'published_youtube_verified', 'vid11111111', '2026-12-10T18:00:00Z', '2026-12-10T18:00:00Z')`).run();
  const win = await loadRecent14DayTopicsAndVerses(db, 'tamanina_space', '2026-12-17');
  const softSameSurahAndKw = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '65:2', title_ar: 'الفرج بعد الشدة وقت البرد', topic_ar: 'معنى المخرج والرزق مع التقوى' },
  }, win);
  assert.equal(softSameSurahAndKw.repeated, false);
  assert.ok(softSameSurahAndKw.advisory_warnings.some((w) => w.includes('REPEATED_SURAH_14D:primary:surah_65(65:2)')));
  assert.ok(softSameSurahAndKw.advisory_warnings.some((w) => w.includes('REPEATED_TITLE_KEYWORD_LAST5:primary:')));

  const hardExactVerse = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '65:3', topic_ar: 'موضوع مختلف تماماً' },
  }, win);
  assert.equal(hardExactVerse.repeated, true);
  assert.ok(hardExactVerse.reasons.some((r) => r.includes('REPEATED_VERSE_30D:primary:65:3')));
  db.raw.close();
});

test('Phase1-Sec4: FORGE semantic deduplication prevents rephrased duplicate cards without capping distinct proposals; Heartbeat runs Provider Quota Guard deterministically', async () => {
  const db = await seedCoreDb();
  let tgSent = 0;
  const mockEnv = {
    DB: db,
    P2MEDIA_RUNTIME_ENV: 'production',
    CREATOR_TELEGRAM_BOT_TOKEN: 'bot-tok',
    CREATOR_TELEGRAM_CHAT_ID: '12345678',
  };
  const mockFetch = async () => {
    tgSent += 1;
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 2000 + tgSent } }) };
  };

  // 4a) First proposal delivers immediately
  const p1 = await proposeAndDeliverForgeInvention(db, mockEnv, {
    channelId: 'tamanina_space',
    proposerEmployeeId: 'AGT-16',
    titleAr: 'رادار تحليل تعليقات الجمهور واكتشاف نية المشاهدين',
    summaryAr: 'أداة تحلل التعليقات اليومية وتستخرج المشاعر والأسئلة المتكررة تلقائياً',
    targetToolId: 'audience_comment_intent_radar',
  }, { fetchImpl: mockFetch });
  assert.equal(p1.ok, true);
  assert.equal(p1.deduplicated, false);
  assert.equal(tgSent, 1);

  // 4b) Semantically rephrased duplicate -> deduplicated cleanly with ZERO extra Telegram message!
  assert.ok(computeForgeProposalSemanticSimilarity(
    'رادار تحليل تعليقات الجمهور واكتشاف نية المشاهدين',
    'تحليل تعليقات الجمهور لاكتشاف نية المشاهدين بالرادار',
  ) >= 0.72);
  const p2 = await proposeAndDeliverForgeInvention(db, mockEnv, {
    channelId: 'tamanina_space',
    proposerEmployeeId: 'AGT-02',
    titleAr: 'تحليل تعليقات الجمهور لاكتشاف نية المشاهدين بالرادار',
    summaryAr: 'تحليل التعليقات اليومية لاستخراج مشاعر وأسئلة المشاهدين تلقائياً',
    targetToolId: 'audience_comment_intent_radar',
  }, { fetchImpl: mockFetch });
  assert.equal(p2.ok, true);
  assert.equal(p2.deduplicated, true);
  assert.equal(p2.dedup_mode, 'SEMANTIC_SIMILARITY');
  assert.equal(p2.proposal_id, p1.proposal_id);
  assert.equal(tgSent, 1);

  // 4c) Distinct proposal from same employee delivers immediately (zero daily cap!)
  const p3 = await proposeAndDeliverForgeInvention(db, mockEnv, {
    channelId: 'tamanina_space',
    proposerEmployeeId: 'AGT-16',
    titleAr: 'محرك فحص تباين الألوان للخط العربي على شاشات الموبايل',
    summaryAr: 'يفحص وضوح الخط العثماني فوق خلفيات الفيديو قبل اعتماد الغلاف',
    targetToolId: 'arabic_mobile_contrast_checker',
  }, { fetchImpl: mockFetch });
  assert.equal(p3.ok, true);
  assert.equal(p3.deduplicated, false);
  assert.equal(tgSent, 2);

  // 4d) Heartbeat deterministically invokes Provider Quota Guard and reaps stale >45m lock
  const staleIso = new Date(Date.now() - 90 * 60 * 1000).toISOString();
  db.raw.prepare(`INSERT INTO omega_external_reconciliation (id, idempotency_key, channel_id, external_target, request_fingerprint, status, external_ref_id, correlation_id, created_at, updated_at)
    VALUES ('EXT-STALE-90M', 'ext-stale-90m', 'tamanina_space', 'youtube_render', 'fp-90m', 'IN_PROGRESS', '', 'OMG-EXT-90M', ?, ?)`).run(staleIso, staleIso);
  const directGuard = await runLiveProviderQuotaGuardSweep(db, 'tamanina_space');
  assert.equal(directGuard.guard_module_invoked, true);
  assert.equal(directGuard.locks_reaped, 1);

  // Re-seed stale lock and prove runCloudflareHeartbeatSweep invokes guard & records audit telemetry
  db.raw.prepare(`INSERT INTO omega_external_reconciliation (id, idempotency_key, channel_id, external_target, request_fingerprint, status, external_ref_id, correlation_id, created_at, updated_at)
    VALUES ('EXT-STALE-HB', 'ext-stale-hb', 'tamanina_space', 'youtube_render', 'fp-hb', 'IN_PROGRESS', '', 'OMG-EXT-HB', ?, ?)`).run(staleIso, staleIso);
  const hb = await runCloudflareHeartbeatSweep(mockEnv, { channelId: 'tamanina_space', fetchImpl: mockFetch });
  assert.equal(hb.ok, true);
  assert.equal(hb.provider_quota_guard.guard_module_invoked, true);
  assert.equal(hb.provider_quota_guard.locks_reaped, 1);
  const hbAudit = db.raw.prepare("SELECT detail_json FROM omega_audit_log WHERE action = 'CLOUDFLARE_HEARTBEAT_SWEEP' ORDER BY created_at DESC LIMIT 1").get();
  const hbDetail = JSON.parse(hbAudit.detail_json);
  assert.equal(hbDetail.provider_quota_guard_invoked, true);
  assert.equal(hbDetail.provider_quota_guard_locks_reaped, 1);
  db.raw.close();
});
