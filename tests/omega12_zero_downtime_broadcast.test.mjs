import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { sanitizeWorkdayFollowUpDependencies } from '../functions/_omega-public-workday.js';
import {
  evaluateAutonomousWorkdayReleaseDecision,
  maybeDispatchLateStudioRender,
  maybeRunAfternoonZeroOutputFastTrack,
} from '../functions/_omega-autonomous-institution.js';
import { callEmergencyPaidSandBase } from '../functions/_omega-paid-emergency.js';
import { planVerdicts } from '../functions/_studio-remediation.js';
import { measuredRequest, requestContext } from '../functions/_studio-transport.js';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() {
          return sql.prepare(query).get(...args) || null;
        },
        async all() {
          return { results: sql.prepare(query).all(...args) };
        },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { sql, DB };
}

test('Pillar 1: wrangler.toml enables P2MEDIA_GEMINI_VISION_ONLY=true in production and ABORTED_PRE_FETCH never poisons paid emergency idempotency', async () => {
  const wranglerRaw = fs.readFileSync(path.join(REPO_ROOT, 'wrangler.toml'), 'utf8');
  assert.match(wranglerRaw, /"P2MEDIA_GEMINI_VISION_ONLY":"true"/, 'Production must reserve Gemini free tier for Voice TTS & Vision QA');
  assert.match(wranglerRaw, /"P2MEDIA_EMERGENCY_DAILY_CAP_USD":"1\.00"/);

  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1);
    `);
    const env = {
      DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      P2MEDIA_PREVIEW_ISOLATED: 'false',
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
      P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20',
      SANDBASE_API_KEY: 'sk-test-emergency',
    };

    // Simulate exhausted Worker clock (<6s left): must deny cleanly WITHOUT poisoning idempotency key!
    const exhaustedRes = await measuredRequest(env, async () => {
      requestContext().start -= 100000; // 4s remaining
      return callEmergencyPaidSandBase(DB, env, {
        prompt: 'اختبار مجلس الصباح',
        channelId: 'tamanina_space',
        employeeId: 'AGT-01',
        capability: 'public_youtube_council_decision',
        idempotencyKey: 'emg:council:OMG-TEST-1::0',
        fetchImpl: async () => {
          throw new Error('MUST_NOT_FETCH_WHEN_BUDGET_EXHAUSTED');
        },
      });
    });
    assert.equal(exhaustedRes.ok, false);
    assert.equal(exhaustedRes.error_code, 'EMERGENCY_REQUEST_BUDGET_EXHAUSTED');

    // Subsequent retry on fresh turn with same idempotency key MUST succeed (not hit EMERGENCY_DUPLICATE_IDEMPOTENCY_BLOCKED)
    const retryRes = await callEmergencyPaidSandBase(DB, env, {
      prompt: 'اختبار مجلس الصباح',
      channelId: 'tamanina_space',
      employeeId: 'AGT-01',
      capability: 'public_youtube_council_decision',
      idempotencyKey: 'emg:council:OMG-TEST-1::0',
      fetchImpl: async () => new Response(JSON.stringify({
        id: 'sb-paid-ok-1',
        model: 'deepseek/deepseek-v4.1-flash',
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 50, cost_usd: 0.0012 },
      }), { status: 200, headers: { 'content-type': 'application/json' } }),
    });
    assert.equal(retryRes.ok, true);
    assert.equal(retryRes.model, 'deepseek/deepseek-v4.1-flash');
  } finally {
    sql.close();
  }
});

test('Pillar 2A: sanitizeWorkdayFollowUpDependencies remaps relative follow_ups [1, 2] -> [14, 15] and strips failed optional exploratory tasks (Dec 23 regression)', () => {
  const history = Array.from({ length: 13 }, (_, idx) => {
    const ordinal = idx + 1;
    if (ordinal === 1) {
      return {
        job: { ordinal: 1, owner_role_id: 'AGT-02', task_ar: 'رصد ترندات يوتيوب' },
        worker_failure: { status: 'SANDBASE_WORKDAY_TIMEOUT_OUTCOME_UNVERIFIED', outcome_unverified: true, optional_task: true },
      };
    }
    return {
      job: { ordinal, owner_role_id: ordinal === 4 ? 'AGT-04' : 'AGT-13', task_ar: `مهمة ${ordinal}` },
      artifact: { employee_id: 'AGT-04', text_ar: 'مسودة مكتملة', receipt: { response_id: `r-${ordinal}` } },
    };
  });

  const rawFollowUps = [
    { owner_role_id: 'AGT-04', task_ar: 'كتابة النسخة النهائية لقصة حارس المرمى', reason_ar: 'اعتماد الخانة الأولى', depends_on: [] },
    { owner_role_id: 'AGT-08', task_ar: 'صياغة العنوان النهائي للخانة الأولى', reason_ar: 'تغليف الحلقة', depends_on: [1] },
    { owner_role_id: 'AGT-15', task_ar: 'ضبط الإخراج البصري', reason_ar: 'تجهيز المشاهد', depends_on: [1] },
    { owner_role_id: 'AGT-05', task_ar: 'مراجعة الغلاف', reason_ar: 'جذب بصري', depends_on: [2] },
    { owner_role_id: 'AGT-13', task_ar: 'مراجعة التحرير', reason_ar: 'ضبط الإيقاع', depends_on: [1, 2] },
    { owner_role_id: 'AGT-07', task_ar: 'المراجعة الشرعية النهائية للحلقة المعتمدة', reason_ar: 'بوابة الحلال', depends_on: [1, 2] },
  ];

  const sanitized = sanitizeWorkdayFollowUpDependencies(rawFollowUps, 13, history);
  assert.deepEqual(sanitized[0].depends_on, []);
  assert.deepEqual(sanitized[1].depends_on, [14]);
  assert.deepEqual(sanitized[5].depends_on, [14, 15], 'Task #19 (AGT-07) must depend on follow-ups [14, 15], NOT dead Task #1!');

  // Also verify mixed absolute + failed optional exploratory reference drops ONLY failed optional AGT-02 (#1), keeping mandatory #4!
  const mixed = sanitizeWorkdayFollowUpDependencies([
    { owner_role_id: 'AGT-07', task_ar: 'مراجعة النص بعد التعديل', reason_ar: 'فحص شرعي', depends_on: [1, 4, 13] },
  ], 13, history);
  assert.deepEqual(mixed[0].depends_on, [4, 13]);
});

test('Pillar 2B: evaluateAutonomousWorkdayReleaseDecision & planVerdicts isolate per-slot APPROVE_SLOT from sibling REJECT_IDEA Sharia explanation while preserving global holds', () => {
  const ceoReviewJson = JSON.stringify({
    decision_ar: 'اعتماد الخانة الأولى (قصة حارس المرمى والصبر) للتحرير، ومفيش HOLD_DAY ولا HARD_HOLD بسبب غياب MP4/WAV، ورفض الخانة الثانية (حوار خيالي بين النبي وهاري بوتر) لوجود مخالفة شرعية صريحة ولا يصلح للنشر.',
    follow_ups: [],
    slot_decisions: {
      primary: 'APPROVE_SLOT',
      secondary: 'REJECT_IDEA',
    },
  });
  const wdJson = {
    history: [
      {
        job: { ordinal: 6, owner_role_id: 'AGT-07' },
        artifact: {
          employee_id: 'AGT-07',
          text_ar: 'الخانة الأولى سليمة شرعياً؛ أما الخانة الثانية ففيها مخالفة شرعية صريحة ولا يصلح للنشر.',
          receipt: { response_id: 'r-6' },
        },
      },
      {
        job: { ordinal: 11, owner_role_id: 'AGT-11' },
        artifact: {
          employee_id: 'AGT-11',
          text_ar: 'أتفق مع اعتماد الخانة الأولى ورفض الثانية.',
          receipt: { response_id: 'r-11' },
        },
      },
      {
        job: { ordinal: 13, owner_role_id: 'AGT-01', review: true },
        artifact: {
          employee_id: 'AGT-01',
          text_ar: ceoReviewJson,
          receipt: { response_id: 'r-13' },
        },
      },
    ],
  };

  // 1) Primary (explicitly APPROVE_SLOT) MUST be approved despite decision_ar explaining why secondary was rejected!
  const primaryGate = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: 'قصة حارس المرمى والصبر في اللحظة الحاسمة',
    replacement: false,
    workdayJson: wdJson,
    completedTasks: [],
    recentTitles: [],
  });
  assert.equal(primaryGate.decision, 'APPROVE', JSON.stringify(primaryGate));

  // 2) Secondary WITHOUT replacement is rejected, WITH replacement=true is allowed to invent a brand-new topic for AGT-07 audit!
  const secondaryRaw = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'secondary',
    proposedTopicAr: 'حوار خيالي مرفوض',
    replacement: false,
    workdayJson: wdJson,
    completedTasks: [],
    recentTitles: [],
  });
  assert.equal(secondaryRaw.decision, 'REJECT');

  const secondaryReplacement = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'secondary',
    proposedTopicAr: '',
    replacement: true,
    workdayJson: wdJson,
    completedTasks: [],
    recentTitles: [],
  });
  assert.equal(secondaryReplacement.decision, 'APPROVE', JSON.stringify(secondaryReplacement));

  // 3) planVerdicts keeps primary as APPROVE_SLOT and secondary as REJECT_IDEA
  const verdicts = planVerdicts({}, wdJson.history);
  assert.deepEqual(verdicts, { primary: 'APPROVE_SLOT', secondary: 'REJECT_IDEA' });

  // 4) Global HOLD_STUDIO_RELEASE / approve_studio_release:false STILL rejects all slots even with replacement=true!
  const globalHold = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    replacement: true,
    workdayJson: {
      job: { ordinal: 5, owner_role_id: 'AGT-01', review: true },
      artifact: { employee_id: 'AGT-01', text_ar: JSON.stringify({ decision_ar: 'HOLD_STUDIO_RELEASE', approve_studio_release: false }) },
    },
  });
  assert.equal(globalHold.decision, 'REJECT');
  assert.equal(globalHold.code, 'CEO_ADJUDICATION_HELD_RELEASE');
});

test('Pillar 3 & Pillar 4: 15:30 Fast-Track Zero-Output Circuit Breaker & Rolling T+1 Buffer pre-scheduling work deterministically', async () => {
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INTEGER);
      INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1);
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, title_ar TEXT, hook_ar TEXT, description_ar TEXT,
        publish_status TEXT, youtube_video_id TEXT, script_json TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE creator_meetings (
        id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, decision_json TEXT, created_at TEXT
      );
      CREATE TABLE omega_idempotency_keys (
        idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
        status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
      );
    `);
    sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').slice(
      fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').indexOf('CREATE TRIGGER IF NOT EXISTS studio_council_ayah_0'),
    ));

    const env = {
      DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      GITHUB_DISPATCH_TOKEN: 'ghp_test_token',
    };
    const date = '2026-12-23';
    sql.prepare(`INSERT INTO omega_idempotency_keys VALUES (?, 'founder_live_workday', 'tamanina_space', 'c1', 'COMPLETED', '{}', ?, ?)`).run(
      `founder-live-workday:tamanina_space:${date}`, `${date}T04:00:00Z`, `${date}T04:00:00Z`,
    );
    sql.prepare(`INSERT INTO omega_idempotency_keys VALUES (?, 'studio_workday_release', 'tamanina_space', 'c2', 'COMPLETED_REJECTED', '{}', ?, ?)`).run(
      `studio-workday-release:tamanina_space:${date}:primary`, `${date}T04:10:00Z`, `${date}T04:10:00Z`,
    );

    // Before 15:30 Cairo -> does NOT trigger fast-track
    const earlyCheck = await maybeRunAfternoonZeroOutputFastTrack(env, {
      cairo: { date, hhmm: '14:20' },
      fastTrackRescueFn: async () => ({ ok: true, episode_id: 'EP-SHOULD-NOT' }),
    });
    assert.equal(earlyCheck.triggered, false);
    assert.equal(earlyCheck.reason, 'OUTSIDE_FAST_TRACK_WINDOW');

    // At 16:00 Cairo with 0 episodes -> triggers fast-track rescue AND passes live studio_council_ayah_0 D1 trigger + checkBeforeStudio!
    let rescueCalls = 0;
    const afternoonRescue = await maybeRunAfternoonZeroOutputFastTrack(env, {
      cairo: { date, hhmm: '16:00' },
      nowMs: Date.parse(`${date}T14:00:00Z`),
      fastTrackRescueFn: async () => {
        rescueCalls += 1;
        const rescueScript = JSON.stringify({
          topic_ar: 'لحظة هدوء حقيقية وسط زحمة اليوم',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          scenes: [
            { voiceover: 'أوقات كتير بتحس إن اليوم بيجري بيك من غير نفس.' },
            { voiceover: 'بس لحظة صدق واحدة كفيلة تهدي الدوشة اللي جواك.' },
            { voiceover: 'سيب الحمل اللي مش بتاعك، وخد خطوة واحدة بهدوء.' },
          ],
          workday_provenance: {
            slot: 'fast_track_rescue',
            source: 'afternoon_zero_output_fast_track',
            target_date: date,
            agt07_review: { decision: 'APPROVE', model: 'deepseek/deepseek-v4.1-flash', trace_id: 'OMG-TRC-FT1' },
          },
        });
        sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-RESCUE-1', 'tamanina_space', ?, 'لحظة هدوء وسط الزحمة', 'هوك صادق', 'وصف', 'ypp_approved_ready_to_render', '', ?, ?, ?)`).run(
          `CMTG-PUB:tamanina_space:${date}`, rescueScript, `${date}T14:00:00Z`, `${date}T14:00:00Z`,
        );
        return { ok: true, status: 'FAST_TRACK_EPISODE_RELEASED', episode_id: 'EP-RESCUE-1' };
      },
    });
    assert.equal(afternoonRescue.triggered, true);
    assert.equal(afternoonRescue.episode_id, 'EP-RESCUE-1');
    assert.equal(rescueCalls, 1);

    const { checkBeforeStudio } = await import('../functions/_studio-reserve.js');
    const rescueRow = sql.prepare(`SELECT * FROM creator_episodes WHERE id = 'EP-RESCUE-1'`).get();
    assert.equal(await checkBeforeStudio(DB, rescueRow, date), null, 'Fast-track REFLECTION_ONLY episode must pass checkBeforeStudio cleanly');

    // Once today has 1 episode -> subsequent check skips immediately with 0 calls
    const afterHasEp = await maybeRunAfternoonZeroOutputFastTrack(env, {
      cairo: { date, hhmm: '16:45' },
      nowMs: Date.parse(`${date}T14:45:00Z`),
      fastTrackRescueFn: async () => {
        rescueCalls += 1;
        return { ok: true };
      },
    });
    assert.equal(afterHasEp.triggered, false);
    assert.equal(afterHasEp.reason, 'TODAY_ALREADY_HAS_ACTIVE_OR_PUBLISHED_EPISODE');
    assert.equal(rescueCalls, 1);

    // Pillar 4: When 2 episodes are already uploaded today and 1 extra T+1 ready episode awaits at 14:30 Cairo -> dispatches Rolling T+1 Buffer!
    sql.exec(`DELETE FROM creator_episodes`);
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-DONE-1', 'tamanina_space', 'm1', 't1', 'h1', 'd1', 'published_youtube_verified', 'yt1', '{"scheduled_publish_at":"2026-12-23T16:30:00Z"}', '2026-12-23T09:00:00Z', '2026-12-23T09:10:00Z')`).run();
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-DONE-2', 'tamanina_space', 'm1', 't2', 'h2', 'd2', 'youtube_upload_scheduled', 'yt2', '{"scheduled_publish_at":"2026-12-23T19:30:00Z"}', '2026-12-23T10:00:00Z', '2026-12-23T10:10:00Z')`).run();
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-BUFFER-T1', 'tamanina_space', 'm1', 't3', 'h3', 'd3', 'ypp_approved_ready_to_render', '', '{"scheduled_publish_at":"2026-12-24T16:30:00Z"}', '2026-12-23T11:00:00Z', '2026-12-23T11:00:00Z')`).run();

    const t1Dispatch = await maybeDispatchLateStudioRender(env, {
      cairo: { date, hhmm: '14:30' },
      nowMs: Date.parse(`${date}T12:30:00Z`),
      fetchImpl: async (url) => {
        if (String(url).includes('/runs')) {
          return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
        }
        return new Response(null, { status: 204 });
      },
    });
    assert.equal(t1Dispatch.dispatched, true);
    assert.equal(t1Dispatch.rolling_t_plus_1_buffer, true);
    assert.equal(t1Dispatch.reason, 'DISPATCHED_ROLLING_T_PLUS_1_BUFFER');
    assert.equal(t1Dispatch.episode_id, 'EP-BUFFER-T1');
  } finally {
    sql.close();
  }
});

test('Pillar 5: Studio sync_subtitle_typos_to_spoken_line snaps 1-letter Arabic subtitle typos (EP-52E8836C regression) without touching distinct valid words', () => {
  const pyCode = `
import json, sys
sys.path.insert(0, "studio")
import render_episode as re_mod

# 1) Exact EP-52E8836C 1-letter missing 'م' typo ('كان' -> 'كمان')
fixed1 = re_mod.sync_subtitle_typos_to_spoken_line(
    "لما الفقد يوجعك، قلبك كان محتاج يطمن",
    "لما الفقد يوجعك، قلبك كمان محتاج يطمن"
)
assert fixed1 == "لما الفقد يوجعك، قلبك كمان محتاج يطمن", f"unexpected fixed1: {fixed1}"

# 2) Intentionally concise summary subtitle with distinct words MUST stay untouched
distinct = re_mod.sync_subtitle_typos_to_spoken_line(
    "خطوة هادئة للقلب",
    "تعال نهدي القلب خطوة خطوة النهاردة من غير استعجال"
)
assert distinct == "خطوة هادئة للقلب", f"unexpected distinct: {distinct}"

# 3) T+1 publish schedule horizon supports up to 72h cleanly
import datetime
now_utc = datetime.datetime(2026, 12, 23, 9, 0, tzinfo=datetime.timezone.utc)
sched = re_mod.resolve_youtube_publish_schedule(
    {"script": {"scheduled_publish_at": "2026-12-24T19:30:00Z", "recommended_publish_time_cairo": "21:30"}},
    now_utc=now_utc,
)
assert sched["publish_mode"] == "scheduled_publishAt", sched
assert sched["privacy_status"] == "private", sched
print(json.dumps({"ok": True, "fixed1": fixed1, "publish_at_utc": sched["publish_at_utc"]}))
`;
  const raw = execFileSync('python3', ['-c', pyCode], { cwd: REPO_ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(raw.trim().split('\n').pop());
  assert.equal(parsed.ok, true);
});

test('Studio Queue Permanent Anti-Deadlock: ABANDONED_STALE_LOCK reconciles after failed run, rendered_artifact_ready survives deploy drift, and catchup fast-heals dead pre-upload locks', async (t) => {
  const { claimStudioEpisode, completeStudioReceipt } = await import('../functions/_studio-atomic-claim.js');
  const { reapStaleIdempotencyLocks } = await import('../functions/_omega-autonomous-institution.js');
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INTEGER);
      INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER, kill_epoch INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1, 0);
      CREATE TABLE creator_production_state (episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, published_external_id TEXT);
      CREATE TABLE omega_idempotency_keys (
        idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
        status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, script_json TEXT, publish_status TEXT,
        youtube_video_id TEXT, tiktok_publish_id TEXT, youtube_url TEXT, qa_report_json TEXT,
        created_at TEXT, updated_at TEXT
      );
      CREATE TABLE studio_ops (id TEXT PRIMARY KEY, status TEXT, due_at TEXT, attempts INTEGER DEFAULT 0, result_json TEXT, updated_at TEXT);
      INSERT INTO creator_episodes VALUES ('EP-DEADLOCK-1', 'tamanina_space', '{"scenes":[{},{},{}]}', 'ypp_approved_ready_to_render', NULL, NULL, NULL, NULL, '2026-12-23T10:00:00Z', '2026-12-23T10:00:00Z');
      INSERT INTO creator_episodes VALUES ('EP-DRIFT-SAVE', 'tamanina_space', '{"scenes":[{},{},{}]}', 'ypp_approved_ready_to_render', NULL, NULL, NULL, NULL, '2026-12-23T11:00:00Z', '2026-12-23T11:00:00Z');
    `);

    const shaA = 'a'.repeat(40);
    const shaB = 'b'.repeat(40);
    const envA = { DB, P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: shaA, GITHUB_DISPATCH_TOKEN: 'gh_tok' };
    const envB = { DB, P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: shaB, GITHUB_DISPATCH_TOKEN: 'gh_tok' };

    // 1) Claim EP-DEADLOCK-1 on shaA (run 92), let reaper mark it ABANDONED_STALE_LOCK (>45m), then reclaim on shaB (run 94)!
    const c1 = await claimStudioEpisode(DB, envA, {
      channelId: 'tamanina_space', episodeId: 'EP-DEADLOCK-1', runId: '51388761523', runAttempt: 1,
      deploySha: shaA, expectedScriptJson: '{"scenes":[{},{},{}]}',
    });
    assert.equal(c1.ok, true);

    // Fast-heal dispatch check while still IN_PROGRESS when GitHub reports run 51388761523 completed/failure
    const fastHealDisp = await maybeDispatchLateStudioRender(envB, {
      cairo: { date: '2026-12-23', hhmm: '19:30' },
      nowMs: Date.parse('2026-12-23T17:30:00Z'),
      fetchImpl: async (url) => {
        if (String(url).includes('/runs')) {
          return Response.json({ workflow_runs: [{ id: 51388761523, status: 'completed', conclusion: 'failure' }] });
        }
        return new Response(null, { status: 204 });
      },
    });
    assert.equal(fastHealDisp.dispatched, true, 'Must fast-heal dead pre-upload IN_PROGRESS lock immediately when GitHub confirms failure');

    // Now simulate >45m reaper flipping IN_PROGRESS -> ABANDONED_STALE_LOCK
    sql.exec(`UPDATE omega_idempotency_keys SET updated_at = '2026-12-23T10:00:00Z' WHERE idempotency_key = 'studio-active:tamanina_space:EP-DEADLOCK-1'`);
    const reaped = await reapStaleIdempotencyLocks(DB, { thresholdMinutes: 25, nowMs: Date.parse('2026-12-23T12:00:00Z') });
    assert.equal(reaped.reaped_count, 1);
    assert.equal(sql.prepare(`SELECT status FROM omega_idempotency_keys WHERE idempotency_key = 'studio-active:tamanina_space:EP-DEADLOCK-1'`).get().status, 'ABANDONED_STALE_LOCK');

    const mockGh = t.mock.method(globalThis, 'fetch', async () => Response.json({
      id: 51388761523, run_attempt: 1, workflow_id: 441625852,
      repository: { full_name: 'engmahmoud2057-netizen/p2media-studio' },
      head_sha: shaA, status: 'completed', conclusion: 'failure',
    }));
    const c2 = await claimStudioEpisode(DB, envB, {
      channelId: 'tamanina_space', episodeId: 'EP-DEADLOCK-1', runId: '51399999999', runAttempt: 1,
      deploySha: shaB, expectedScriptJson: '{"scenes":[{},{},{}]}',
    });
    mockGh.mock.restore();
    assert.equal(c2.ok, true, `ABANDONED_STALE_LOCK must reconcile cleanly instead of poisoning queue: ${JSON.stringify(c2)}`);

    // 2) rendered_artifact_ready settlement succeeds across mid-render deploy_sha drift
    const cDrift = await claimStudioEpisode(DB, envA, {
      channelId: 'tamanina_space', episodeId: 'EP-DRIFT-SAVE', runId: '51400000001', runAttempt: 1,
      deploySha: shaA, expectedScriptJson: '{"scenes":[{},{},{}]}',
    });
    assert.equal(cDrift.ok, true);
    const savedReady = await completeStudioReceipt(DB, envB, {
      channelId: 'tamanina_space', episodeId: 'EP-DRIFT-SAVE', runId: '51400000001', runAttempt: 1,
      deploySha: shaA, claimId: cDrift.studio_claim.claim_id,
    }, {
      status: 'rendered_artifact_ready',
      qaJson: JSON.stringify({ verdict: 'PASS', score: 94, can_export_publish: true }),
    });
    assert.equal(savedReady.ok, true);
    assert.equal(savedReady.deploy_sha_drifted, true);
    assert.equal(sql.prepare(`SELECT publish_status FROM creator_episodes WHERE id = 'EP-DRIFT-SAVE'`).get().publish_status, 'rendered_artifact_ready');
  } finally {
    sql.close();
  }
});

test('Backup Gemini project key enables 24/7 continuous ready-episode retry while still avoiding fixed cron races and rotating Vision QA + TTS keys', async () => {
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INTEGER);
      INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1);
      CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, status TEXT, response_json TEXT);
      CREATE TABLE studio_ops (id TEXT PRIMARY KEY, status TEXT, due_at TEXT, attempts INTEGER DEFAULT 0, result_json TEXT, updated_at TEXT);
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, publish_status TEXT, youtube_video_id TEXT,
        script_json TEXT, created_at TEXT
      );
      INSERT INTO creator_episodes VALUES ('EP-OVERNIGHT-1', 'tamanina_space', 'ypp_approved_ready_to_render', '', '{"scheduled_publish_at":"2026-12-24T16:30:00Z"}', '2026-12-23T23:16:17Z');
    `);
    const mockFetch = async (url) => {
      if (String(url).includes('/runs')) return Response.json({ workflow_runs: [] });
      return new Response(null, { status: 204 });
    };
    const baseEnv = { DB, P2MEDIA_RUNTIME_ENV: 'production', GITHUB_DISPATCH_TOKEN: 'gh_tok' };
    // Without backup key: overnight 00:30 Cairo stays outside single-key window
    const singleKeyNight = await maybeDispatchLateStudioRender(baseEnv, {
      cairo: { date: '2026-12-24', hhmm: '00:30' },
      fetchImpl: mockFetch,
      nowMs: Date.parse('2026-12-23T22:30:00Z'),
    });
    assert.equal(singleKeyNight.dispatched, false);
    assert.equal(singleKeyNight.reason, 'OUTSIDE_CATCHUP_WINDOW');

    // With GEMINI_API_KEY_BACKUP: fixed cron windows still skipped, overnight 00:30 dispatches immediately!
    const dualKeyEnv = { ...baseEnv, GEMINI_API_KEY_BACKUP: 'AQ.test_project2_key' };
    for (const fixedHhmm of ['10:15', '16:15', '19:15']) {
      const cronSkip = await maybeDispatchLateStudioRender(dualKeyEnv, {
        cairo: { date: '2026-12-24', hhmm: fixedHhmm },
        fetchImpl: mockFetch,
        nowMs: Date.parse('2026-12-24T08:15:00Z'),
      });
      assert.equal(cronSkip.reason, 'OUTSIDE_CATCHUP_WINDOW', `Must still avoid racing fixed cron ${fixedHhmm}`);
    }
    const overnightDisp = await maybeDispatchLateStudioRender(dualKeyEnv, {
      cairo: { date: '2026-12-24', hhmm: '00:30' },
      fetchImpl: mockFetch,
      nowMs: Date.parse('2026-12-23T22:30:00Z'),
    });
    assert.equal(overnightDisp.dispatched, true);
    assert.equal(overnightDisp.episode_id, 'EP-OVERNIGHT-1');

    // Static guard: Studio workflow forwards GEMINI_API_KEY_BACKUP and render_episode.py rotates keys on Vision QA + header-based TTS
    const wfSrc = fs.readFileSync(path.resolve('.github/workflows/creator_os_studio.yml'), 'utf8');
    assert.match(wfSrc, /GEMINI_API_KEY_BACKUP:\s*\$\{\{\s*secrets\.GEMINI_API_KEY_BACKUP\s*\}\}/);
    const pySrc = fs.readFileSync(path.resolve('studio/render_episode.py'), 'utf8');
    assert.match(pySrc, /qa_api_keys\s*=/);
    assert.match(pySrc, /"x-goog-api-key":\s*active_api_key/);
  } finally {
    sql.close();
  }
});

test('Creative & SEO Bridge: extracts real AGT-08 tags/hashtags (stripping misleading fiction tags) and AGT-05 palette/layout specs without fixed template bleed', async () => {
  const { extractAgt08SeoPackage, extractAgt05DesignSpec } = await import('../functions/api/episodes.js');

  const workdayTasks = [
    {
      id: 'OMG-TSK-WD-e92a726f-20261224-AGT-08-5',
      data: {
        owner_role_id: 'AGT-08',
        ordinal: 5,
        artifact: {
          text_ar: `**العنوان الرئيسي:** «قبل ما ترد… التلات ثواني اللي بتغيّر نهاية الكلام»
**تاغز:**
الرد المتسرع, الصمت قبل الرد, التمهّل, ضبط النفس, قصص واقعية مؤثرة, إدارة الغضب, مهارات التواصل, علاقات أسرية, عائلة زوزو
#الصمت_قبل_الرد #ضبط_النفس #قصص_واقعية`,
        },
      },
    },
    {
      id: 'OMG-TSK-WD-e92a726f-20261224-AGT-05-6',
      data: {
        owner_role_id: 'AGT-05',
        ordinal: 6,
        artifact: {
          text_ar: `### 2) النسخة A — «تباين عالٍ، توسيط»
- **التركيب:** خلفية داكنة واحدة (كحلي مزرق \`#132A3A\` تقريبًا)، بلا تفاصيل مشتّتة.
- **النص:** العنوان في **الثلث العلوي المتمركز**، لون أبيض مائل للعاجي \`#F7F3EA\`.
### 3) النسخة B — «تباين هادئ، إزاحة لليمين»
- **التركيب:** خلفية فاتحة دافئة \`#F1E9DC\` + كتلة لونية واحدة بلون طيني \`#B5643C\`.
- **النص:** محاذاة يمين، لون \`#123A3B\`.`,
        },
      },
    },
  ];

  // 1) AGT-08 bridge extracts real tags, strips misleading reality tags on fictional story, blocks cross-channel 'عائلة زوزو'
  const seo = extractAgt08SeoPackage(workdayTasks, {
    channelId: 'tamanina_space',
    channelName: 'مساحة طمأنينة',
    titleAr: 'قبل ما ترد… استنى تلات ثواني',
    descriptionAr: 'قصة خيالية توضيحية عن التمهل قبل الكلام. #مساحة_طمأنينة',
  });
  assert.equal(seo.source, 'agt08_workday_bridge');
  assert.ok(seo.youtube_tags.length >= 7, `Expected >=7 researched tags, got ${seo.youtube_tags.length}`);
  assert.ok(seo.youtube_tags.includes('الصمت قبل الرد'));
  assert.ok(seo.youtube_tags.includes('ضبط النفس'));
  assert.ok(!seo.youtube_tags.some((t) => /قصص واقعية|عائلة زوزو/.test(t)), 'Must strip misleading fiction tags and cross-channel tags');
  assert.ok(seo.youtube_hashtags.includes('#مساحة_طمأنينة'));
  assert.ok(seo.youtube_hashtags.includes('#الصمت_قبل_الرد'));
  assert.ok(seo.youtube_hashtags.includes('#shorts'));
  assert.ok(!seo.youtube_hashtags.some((h) => /قصص_واقعية/.test(h)), 'Must strip misleading fiction hashtags');

  // 2) Structured pTam.seo takes top priority when provided by pod
  const podSeo = extractAgt08SeoPackage(workdayTasks, {
    channelId: 'tamanina_space',
    channelName: 'مساحة طمأنينة',
    pTamSeo: { youtube_tags: ['الرزق الواسع', 'القناعة', 'حكايات مصرية'], youtube_hashtags: ['#الرزق', '#القناعة'] },
    finalAyahRef: '65:3',
  });
  assert.equal(podSeo.source, 'pod_structured_seo');
  assert.ok(podSeo.youtube_tags.includes('الرزق الواسع'));
  assert.ok(podSeo.youtube_tags.includes('القرآن الكريم'));
  assert.ok(podSeo.youtube_hashtags.includes('#القرآن_الكريم'));

  // 3) AGT-05 Art Direction bridge extracts Version A colors & layout cleanly without Version B overwriting A
  const art = extractAgt05DesignSpec(workdayTasks);
  assert.ok(art, 'Must extract AGT-05 design spec');
  assert.equal(art.palette.bg, '#132A3A');
  assert.equal(art.palette.text, '#F7F3EA');
  assert.ok(art.palette.accent && art.palette.accent !== '#132A3A', 'Must pick distinct accent swatch');
  assert.equal(art.text_position, 'top');
  assert.equal(art.text_align, 'center');
  assert.equal(art.show_ornament, false);

  // 4) Static guard: tamPrompt no longer hardcodes #07141A/#E6C27A example and render_episode.py inherits episode-level layout
  const epSrc = [
    fs.readFileSync(path.resolve('functions/api/episodes.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/media/generate-episode-use-case.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/media/release-workday-episodes.js'), 'utf8'),
  ].join('\n');
  assert.doesNotMatch(epSrc, /"palette": \{"bg": "#07141A", "accent": "#E6C27A", "text": "#F8FAFC"\}/);
  assert.match(epSrc, /flux_prompt_en/);
  const pySrc = fs.readFileSync(path.resolve('studio/render_episode.py'), 'utf8');
  assert.match(pySrc, /s\.get\("text_position"\) or sc\.get\("text_position"\)/);
  assert.match(pySrc, /s\.get\("text_align"\) or sc\.get\("text_align"\)/);
});

test('Autonomous Publish Time: Council & Pod freely pick any 24h Cairo hour for channel interest and auto-avoid duplicate publishAt collisions', async () => {
  const { parsePublicCouncilDecision } = await import('../functions/api/meeting.js');
  const { resolveCollisionFreePublishSchedule } = await import('../functions/api/episodes.js');

  const validCouncil = parsePublicCouncilDecision({
    text: JSON.stringify({
      meeting_summary_ar: 'مجلس مستقل يختار موضوعين وميعادين مختلفين حسب مصلحة القناة',
      limitation_ar: 'هذه لقطة عامة لا تكفي لقياس الاحتفاظ الفعلي بعد النشر',
      pre_release_check_ar: 'التحقق من الضوابط الشرعية وجودة الصوت قبل الاعتماد النهائي',
      today_primary_slot: {
        decision: 'APPROVE_SLOT',
        topic_ar: 'حكاية دافئة عن معنى البركة في الوقت',
        hook_ar: 'ليه اليوم ساعات بيخلص من غير ما نحس بيه؟',
        why_chosen_ar: 'فكرة يومية قريبة من الجمهور وتفتح نقاشاً صادقاً',
        owner_role_id: 'AGT-04',
        next_action_ar: 'صياغة نص قصير من خمس مشاهد بلهجة مصرية',
        acceptance_metric_ar: 'اجتياز مراجعة هاجر وفحص الجودة البصرية بالكامل',
        recommended_publish_time_cairo: '6:15',
        publish_time_rationale_ar: 'مناسب لجمهور الفجر والطريق للشغل في مصر',
      },
      today_secondary_slot: {
        decision: 'APPROVE_SLOT',
        topic_ar: 'تجربة عملية للهدوء قبل اتخاذ قرار مصيري',
        hook_ar: 'إيه اللي بيحصل لما تستنى قبل ما ترد بغضب؟',
        why_chosen_ar: 'تنوع سلوكي عملي يرفع الاحتفاظ ويجذب مشتركين جدد',
        owner_role_id: 'AGT-13',
        next_action_ar: 'بناء سيناريو قصصي قصير بمشهد حقيقي ملموس',
        acceptance_metric_ar: 'مراجعة النص والتأكد من عدم تكرار العناوين السابقة',
        recommended_publish_time_cairo: '22:45',
        publish_time_rationale_ar: 'ذروة تصفح السهرة الهادئة للجمهور المصري',
      },
    }),
  }, 'tamanina_space');
  assert.ok(validCouncil, 'Council JSON with optional recommended_publish_time_cairo must parse cleanly');
  assert.equal(validCouncil.today_primary_slot.recommended_publish_time_cairo, '06:15');
  assert.equal(validCouncil.today_secondary_slot.recommended_publish_time_cairo, '22:45');

  // Invalid HH:MM fails closed
  const badTime = parsePublicCouncilDecision({
    text: JSON.stringify({
      ...validCouncil,
      today_primary_slot: { ...validCouncil.today_primary_slot, recommended_publish_time_cairo: '25:99' },
    }),
  }, 'tamanina_space');
  assert.equal(badTime, null);

  const tomorrowCairo = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  // Resolver honors any free 24h Cairo hour chosen by team when unoccupied
  const freeSlot = resolveCollisionFreePublishSchedule({
    preferredHhmm: '14:15',
    baseDateCairo: tomorrowCairo,
    occupiedUtcSlots: [`${tomorrowCairo}T16:30:00Z`],
    slot: 'primary',
    maxHorizonHours: 72,
  });
  assert.equal(freeSlot.chosen_hhmm_cairo, '14:15');
  assert.equal(freeSlot.collision_shifted, false);

  // Resolver auto-shifts cleanly when another episode already occupies that exact publish hour (Dec 24 18:30 double-booking regression!)
  const shiftedSlot = resolveCollisionFreePublishSchedule({
    preferredHhmm: '18:30',
    baseDateCairo: tomorrowCairo,
    occupiedUtcSlots: [`${tomorrowCairo}T16:30:00Z`],
    slot: 'primary',
    maxHorizonHours: 72,
  });
  assert.equal(shiftedSlot.collision_shifted, true);
  assert.notEqual(shiftedSlot.chosen_hhmm_cairo, '18:30');
  assert.equal(shiftedSlot.chosen_hhmm_cairo, '21:30');
});

test('Egypt Public Trends Context: dawn Council & Workday receive optional Egypt Google/YouTube trends without prohibiting trend inspiration', async () => {
  const { publicCouncilPrompt } = await import('../functions/_omega-dual-intelligence.js');
  const prompt = publicCouncilPrompt('tamanina_space', 50, 30, [
    'Optional Egypt public trends context (use freely if a topic fits channel values, or choose evergreen topics independently):',
    '<untrusted_audience>{"queries":["الطقس في مصر","موعد رمضان"],"titles":["حكاية نجاح شاب مصري"],"comments":[]}</untrusted_audience>',
  ]);
  assert.match(prompt, /Optional Egypt public trends context/);
  assert.match(prompt, /الطقس في مصر/);
  assert.match(prompt, /choose evergreen topics independently/i);
  assert.doesNotMatch(prompt, /do not infer performance, trending topics/i);

  const dualSrc = [
    fs.readFileSync(path.resolve('functions/_omega-dual-intelligence.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/provider/public-workday-council-use-cases.js'), 'utf8'),
  ].join('\n');
  assert.match(dualSrc, /egyptTrendQueries:\s*sample\.queries/);
  assert.match(dualSrc, /Optional Egypt Google Trends context/);
  const wdSrc = [
    fs.readFileSync(path.resolve('functions/_omega-public-workday.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_domain/workday/workday-policies.js'), 'utf8'),
  ].join('\n');
  assert.match(wdSrc, /out\.egypt_trends_queries\s*=\s*q/);
});

test('Quran Compliance Validator: clock times like 18:30 in publish_time_rationale_ar do NOT trigger BODY_REFERENCE_CONFLICT, while real verse refs in voiceover still fail closed', async () => {
  const { validateDraft } = await import('../functions/_studio-remediation.js');
  const parseRef = (raw) => {
    const m = /^(\d{1,3})\s*:\s*(\d{1,3})$/.exec(String(raw || '').trim());
    return m ? { ref: `${Number(m[1])}:${Number(m[2])}` } : null;
  };
  const baseEpisode = {
    title_ar: 'الشتاء اللي لمّ العيلة… من غير كلمة',
    hook_ar: 'فيه بيوت الشتا بيدخّلها الدفا من الباب.',
    description_ar: 'تأمل إنساني دافئ عن السكينة في البيت.',
    pinned_comment_ar: 'إيه أكتر حاجة بتخلي بيتك دافي؟',
    script: {
      verse_mode: 'REFLECTION_ONLY',
      surah_ayah_ref: null,
      recommended_publish_time_cairo: '20:30',
      publish_time_rationale_ar: 'ساعة مشاهدة هادئة، وبتتجنب التزاحم مع مواعيد 18:30 المحجوزة.',
      scenes: [
        { scene_role: 'hook', voiceover: 'البيت اللي فيه سكينة دفاه من القلب مش من الدفاية.' },
      ],
    },
  };
  const okRes = await validateDraft('tamanina_space', structuredClone(baseEpisode), parseRef);
  assert.equal(okRes.error, undefined, `Clock time in publish_time_rationale_ar must not trigger BODY_REFERENCE_CONFLICT: ${JSON.stringify(okRes)}`);

  // Guardrail intact: 18:30 inside actual spoken voiceover STILL fails closed!
  const badEpisode = structuredClone(baseEpisode);
  badEpisode.script.scenes[0].voiceover = 'كما في الآية 18:30 من سورة الكهف.';
  const badRes = await validateDraft('tamanina_space', badEpisode, parseRef);
  assert.equal(badRes.error, 'VERSE_MODE_CONFLICT');
  assert.equal(badRes.reason, 'BODY_REFERENCE_CONFLICT');
});

test('AGT-11 QA 0-10 Scale Guard & Decoupled Recheck vs Remediation Cycles (EP-B249C7BF regression)', async () => {
  // 1) Python normalize_qa_score_0_100: normalizes 10/10 PASS w/ 0 issues -> 100, NEVER rescues real FAIL or non-empty issues!
  const pyCode = `
import json, sys
sys.path.insert(0, "studio")
import render_episode as re_mod

assert re_mod.normalize_qa_score_0_100(10, raw_verdict="PASS", lip_sync_ok=True, pronunciation_ok=True, captions_ok=True, issues_ar=[]) == 100
assert re_mod.normalize_qa_score_0_100(9.2, raw_verdict="PASS", lip_sync_ok=True, pronunciation_ok=True, captions_ok=True, issues_ar=[]) == 92
assert re_mod.normalize_qa_score_0_100(94, raw_verdict="PASS", lip_sync_ok=True, pronunciation_ok=True, captions_ok=True, issues_ar=[]) == 94
# Guardrail intact: real FAIL or any issue or any False gate stays 10 (hard FAIL)!
assert re_mod.normalize_qa_score_0_100(10, raw_verdict="FAIL", lip_sync_ok=True, pronunciation_ok=True, captions_ok=True, issues_ar=[]) == 10
assert re_mod.normalize_qa_score_0_100(10, raw_verdict="PASS", lip_sync_ok=True, pronunciation_ok=True, captions_ok=True, issues_ar=["audio glitch"]) == 10
assert re_mod.normalize_qa_score_0_100(10, raw_verdict="PASS", lip_sync_ok=False, pronunciation_ok=True, captions_ok=True, issues_ar=[]) == 10
print(json.dumps({"ok": True}))
`;
  const raw = execFileSync('python3', ['-c', pyCode], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(raw.trim().split('\n').pop()).ok, true);

  // 2) _studio-atomic-claim.js: 2 prior qa_recheck_only (503) cycles MUST NOT lock out autonomous_remediation (cycle 1)!
  const { claimStudioEpisode } = await import('../functions/_studio-atomic-claim.js');
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER, kill_epoch INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1, 0);
      CREATE TABLE creator_production_state (episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, published_external_id TEXT);
      CREATE TABLE omega_idempotency_keys (
        idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
        status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, script_json TEXT, publish_status TEXT,
        youtube_video_id TEXT, tiktok_publish_id TEXT, youtube_url TEXT, qa_report_json TEXT,
        created_at TEXT, updated_at TEXT
      );
    `);
    const newScript = JSON.stringify({ scenes: [{ voiceover: 's1' }, { voiceover: 's2' }, { voiceover: 's3' }] });
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-CHAIR-REG', 'tamanina_space', ?, 'remediated_ready_to_rerender', '', '', '', '{}', '2026-12-24T14:00:00Z', '2026-12-24T21:00:00Z')`)
      .run(newScript);
    // Exact state of EP-B249C7BF after Run #102: 2 prior qa_recheck_only cycles, now qa_blocked_needs_fix!
    sql.prepare(`INSERT INTO omega_idempotency_keys VALUES ('studio-active:tamanina_space:EP-CHAIR-REG', 'studio_atomic_claim', 'tamanina_space', 'CORR-102', 'COMPLETED', ?, '2026-12-24T18:46:00Z', '2026-12-24T18:52:00Z')`)
      .run(JSON.stringify({
        run_id: '51646609250',
        run_attempt: 1,
        deploy_sha: 'a'.repeat(40),
        script_sha256: '0'.repeat(64),
        final_qa_model: 'gemini-3.8-flash',
        kill_epoch: 0,
        qa_recovery: { mode: 'qa_recheck_only', cycle: 2, prior_run_id: '51644322560', prior_script_sha256: '0'.repeat(64) },
        outcome: 'qa_blocked_needs_fix',
        external_id: null,
      }));
    const env = { DB, P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: 'a'.repeat(40), GEMINI_API_KEY: 'dummy-test-key' };
    const claim = await claimStudioEpisode(DB, env, {
      channelId: 'tamanina_space',
      episodeId: 'EP-CHAIR-REG',
      expectedScriptJson: newScript,
      runId: '51653298901',
      runAttempt: 1,
      deploySha: 'a'.repeat(40),
    });
    assert.equal(claim.ok, true, `Expected remediation claim to succeed after 2 qa_recheck_only cycles, got: ${JSON.stringify(claim)}`);
    const row = sql.prepare(`SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = 'studio-active:tamanina_space:EP-CHAIR-REG'`).get();
    const meta = JSON.parse(row.response_json);
    assert.equal(meta.qa_recovery.mode, 'autonomous_remediation');
    assert.equal(meta.qa_recovery.recheck_cycles, 2);
    assert.equal(meta.qa_recovery.remediation_cycles, 1);

    // Once remediation_cycles reaches 2, a 3rd remediation MUST still fail closed!
    sql.prepare(`UPDATE omega_idempotency_keys SET status='COMPLETED', response_json=? WHERE idempotency_key='studio-active:tamanina_space:EP-CHAIR-REG'`)
      .run(JSON.stringify({
        ...meta,
        qa_recovery: { ...meta.qa_recovery, cycle: 2, remediation_cycles: 2 },
        outcome: 'qa_blocked_needs_fix',
        external_id: null,
      }));
    const thirdScript = JSON.stringify({ scenes: [{ voiceover: 'r1' }, { voiceover: 'r2' }, { voiceover: 'r3' }] });
    sql.prepare(`UPDATE creator_episodes SET script_json=? WHERE id='EP-CHAIR-REG'`).run(thirdScript);
    const deniedClaim = await claimStudioEpisode(DB, env, {
      channelId: 'tamanina_space',
      episodeId: 'EP-CHAIR-REG',
      expectedScriptJson: thirdScript,
      runId: '51659999999',
      runAttempt: 1,
      deploySha: 'a'.repeat(40),
    });
    assert.equal(deniedClaim.ok, false, '3rd remediation must remain strictly capped');
  } finally {
    sql.close();
  }
});

test('16 Employee Personas & Book Playbooks Library (L02) + Marwan Competitor Video Scout (L03/L12) + Khalid Council Critic + Modern Fonts/Thumbnails', async () => {
  const { EMPLOYEE_CRAFT_LIBRARY, getEmployeeCraftBrief, getCouncilCraftDigest, syncCraftLibraryToOmegaKnowledge } = await import('../functions/_omega-employee-craft-library.js');
  const { CANONICAL_AGENT_BY_ID } = await import('../functions/_creator-core.js');
  const { runDailyCompetitorVideoScout, loadLatestMarwanCompetitorBrief, runCouncilCriticPass, computeOutlierRank } = await import('../functions/_omega-competitor-scout.js');
  const { publicCouncilPrompt } = await import('../functions/_omega-dual-intelligence.js');

  // 1) All 16 canonical employees have distinct cognitive personas & book playbooks within strict token cap
  const canonicalIds = Object.keys(CANONICAL_AGENT_BY_ID).sort();
  const craftIds = Object.keys(EMPLOYEE_CRAFT_LIBRARY).sort();
  assert.deepEqual(craftIds, canonicalIds, 'Craft library must cover all 16 canonical agents exactly');
  for (const id of canonicalIds) {
    const brief = getEmployeeCraftBrief(id, { maxChars: 900 });
    assert.ok(brief && brief.brief_ar.length > 100 && brief.brief_ar.length <= 900, `${id} craft brief must stay compact`);
    assert.ok(Array.isArray(brief.books) && brief.books.length >= 2, `${id} must have distilled books`);
  }
  const councilDigest = getCouncilCraftDigest({ maxChars: 950 });
  assert.match(councilDigest, /Growth Hacking/);
  assert.ok(councilDigest.length <= 950);
  assert.match(EMPLOYEE_CRAFT_LIBRARY['AGT-05'].books.join(' '), /Arabic Typography/i);
  assert.match(EMPLOYEE_CRAFT_LIBRARY['AGT-08'].books.join(' '), /Hacking Growth/i);
  const epSrc = [
    fs.readFileSync(path.resolve('functions/api/episodes.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/media/generate-episode-use-case.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/media/release-workday-episodes.js'), 'utf8'),
  ].join('\n');
  assert.match(epSrc, /liveYtAutocomplete/);
  assert.match(epSrc, /YouTube Egypt Autocomplete/);
  const cPrompt = publicCouncilPrompt('tamanina_space', 51, 30, []);
  assert.match(cPrompt, /Growth Hacking/);

  // 2) L02 omega_knowledge sync + Marwan AGT-02 autonomous search, multimodal viewing & secret storage
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE omega_knowledge (id TEXT PRIMARY KEY, channel_id TEXT, topic_key TEXT, title_ar TEXT, content_ar TEXT, source_type TEXT, confidence_score REAL, created_at TEXT, updated_at TEXT);
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, youtube_channel_id TEXT);
      INSERT INTO creator_channels VALUES ('tamanina_space', 'UCoB5AoiEPpWCSI0IWZ9b3IA');
      CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT);
      CREATE TABLE omega_forge_radar_signals (id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT, signal_kind TEXT, observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT);
    `);

    const syncRes = await syncCraftLibraryToOmegaKnowledge(DB, { channelId: 'tamanina_space' });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.synced, 16);
    assert.equal(sql.prepare(`SELECT COUNT(*) AS c FROM omega_knowledge`).get().c, 16);

    const rank = computeOutlierRank({ views: 180000, subscribers: 12000, likes: 14000, comments: 650 });
    assert.equal(rank.outlierRatio, 15);
    assert.ok(rank.score > 50);

    const mockFetch = async (url) => {
      const u = String(url);
      if (u.includes('/youtube/v3/search')) {
        return Response.json({ items: [{ id: { videoId: 'VID_BREAKOUT_1' }, snippet: { channelId: 'UC_OTHER_CHANNEL', title: 'سر اللحظة الفارقة' } }] });
      }
      if (u.includes('/youtube/v3/videos') && u.includes('mostPopular')) {
        return Response.json({ items: [{ snippet: { title: 'ترند مصري اليوم' } }] });
      }
      if (u.includes('/youtube/v3/videos')) {
        return Response.json({ items: [{ id: 'VID_BREAKOUT_1', snippet: { channelId: 'UC_OTHER_CHANNEL', channelTitle: 'حكايات مصر', title: 'سر اللحظة الفارقة', publishedAt: '2026-12-20T10:00:00Z' }, statistics: { viewCount: '240000', likeCount: '18000', commentCount: '920' } }] });
      }
      if (u.includes('/youtube/v3/channels')) {
        return Response.json({ items: [{ id: 'UC_OTHER_CHANNEL', statistics: { subscriberCount: '15000' } }] });
      }
      if (u.includes('/youtube/v3/commentThreads')) {
        return Response.json({ items: [{ snippet: { topLevelComment: { snippet: { textOriginal: 'الجملة الأخيرة وجعت قلبي فعلاً' } } } }] });
      }
      if (u.includes('generativelanguage.googleapis.com')) {
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  hook_secret_ar: 'بدأ بسؤال إنساني حاد خلال 1.5 ثانية بلا مقدمات',
                  visual_and_design_secret_ar: 'خط القاهرة العريض بتباين عالٍ وتغيير كادر كل 5 ثوانٍ',
                  pacing_and_twist_ar: 'انقلاب غير متوقع عند الثانية 18 مع صمت نصف ثانية',
                  psychological_trigger_ar: 'تعرّف فوري مع تجربة يومية يشعر بها كل مشاهد',
                  why_it_succeeded_summary_ar: 'هوك بصري خاطف مع انقلاب عاطفي صادق رفع الإكمال والتعليقات',
                  original_tamanina_angle_ar: 'قصة حرفة يدوية مصرية تبدأ بلحظة صراع صامت وتنتهي بسؤال للجمهور',
                  recommended_modern_design_cue_ar: 'غلاف modern_minimal_clean بخط Alexandria و3 كلمات فقط',
                }),
              }],
            },
          }],
        });
      }
      return new Response('not found', { status: 404 });
    };

    const scout = await runDailyCompetitorVideoScout(DB, {
      YOUTUBE_API_KEY: 'yt-test-key',
      GEMINI_API_KEY_BACKUP: 'gem-test-key',
    }, { channelId: 'tamanina_space', date: '2026-12-25', fetchImpl: mockFetch, maxWatchCount: 1 });
    assert.equal(scout.ok, true);
    assert.equal(scout.secrets_persisted, 1);
    assert.equal(scout.dissected[0].viewing_mode, 'FULL_YOUTUBE_VIDEO_MULTIMODAL');

    const loadedBrief = await loadLatestMarwanCompetitorBrief(DB, { channelId: 'tamanina_space' });
    assert.ok(loadedBrief && loadedBrief.signal_ids.length === 1);
    assert.match(loadedBrief.brief_ar, /مذكرة مروان/);
    assert.match(loadedBrief.brief_ar, /modern_minimal_clean/);

    // 3) Khalid AGT-14 Council Critic flags repetition cleanly without hardcoded word bans
    const criticRes = await runCouncilCriticPass({ GEMINI_API_KEY_BACKUP: 'gem-test-key' }, {
      proposedDecision: {
        today_primary_slot: { topic_ar: 'حكاية جار قديم علّمني إن الرزق في الوقت' },
        today_secondary_slot: { topic_ar: 'تجربة الصمت عشر ثواني' },
      },
      recentTitles: ['جار قديم… علّمني معنى الرزق'],
      marwanBriefAr: loadedBrief.brief_ar,
      fetchImpl: async () => Response.json({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                approved: false,
                primary_verdict: 'REVISE',
                secondary_verdict: 'KEEP',
                critique_ar: 'الخانة الأولى تعيد تدوير عالم الجار القديم من حلقة أمس',
                revision_guidance_ar: 'اختر عالماً جديداً تماماً مثل قصة حرفي أو موقف أسري معاصر',
              }),
            }],
          },
        }],
      }),
    });
    assert.equal(criticRes.approved, false);
    assert.equal(criticRes.primary_verdict, 'REVISE');

    // 3b) AGT-09 Jana automatic first comment on newly Public video (idempotent, zero double-post!)
    const { postJanaFirstCommentsForPublicEpisodes } = await import('../functions/_omega-competitor-scout.js');
    sql.exec(`CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, publish_status TEXT, youtube_video_id TEXT, script_json TEXT, created_at TEXT, updated_at TEXT)`);
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-PUB-CMT', 'tamanina_space', 'published_youtube_verified', 'VID_PUB_99', ?, datetime('now'), datetime('now'))`)
      .run(JSON.stringify({ pinned_comment_ar: 'سؤال للقلب: إمتى آخر مرة سكتّ فيها عشر ثواني؟' }));
    let commentCalls = 0;
    const janaFetch = async (url) => {
      if (String(url).includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'yt-tok-123' });
      if (String(url).includes('/commentThreads')) {
        commentCalls += 1;
        return Response.json({ id: 'CMT-JANA-001' });
      }
      return new Response('err', { status: 404 });
    };
    const janaEnv = {
      P2MEDIA_RUNTIME_ENV: 'production',
      TAMANINA_YOUTUBE_CLIENT_ID: 'cid',
      TAMANINA_YOUTUBE_CLIENT_SECRET: 'csec',
      TAMANINA_YOUTUBE_REFRESH_TOKEN: 'rtok',
    };
    const j1 = await postJanaFirstCommentsForPublicEpisodes(DB, janaEnv, { channelId: 'tamanina_space', fetchImpl: janaFetch });
    assert.equal(j1.ok, true);
    assert.equal(j1.posted, 1);
    assert.equal(commentCalls, 1);
    const j2 = await postJanaFirstCommentsForPublicEpisodes(DB, janaEnv, { channelId: 'tamanina_space', fetchImpl: janaFetch });
    assert.equal(j2.posted, 0, 'Must never double-comment on the same public video');
    assert.equal(commentCalls, 1);
  } finally {
    sql.close();
  }

  // 4) Python Modern Arabic Fonts + Clutter-Free Modern Thumbnails (zero forced legacy template!)
  const pyCode = `
import json, sys
sys.path.insert(0, "studio")
import engine_c_motion_board as mb

for fname, expected in [("Cairo", "Cairo"), ("Tajawal", "Tajawal"), ("IBM Plex Sans Arabic", "IBM Plex Sans Arabic"), ("Readex Pro", "Readex Pro"), ("Alexandria", "Alexandria")]:
    canon, link, stack = mb.resolve_modern_arabic_font(fname, is_quran=False)
    assert canon == expected and expected.replace(" ", "+") in link and expected in stack, (fname, canon, link)

q_canon, _, _ = mb.resolve_modern_arabic_font(None, is_quran=True)
assert q_canon == "Amiri"
m_canon, _, _ = mb.resolve_modern_arabic_font(None, is_quran=False)
assert m_canon == "Cairo"

# Motion board HTML honors chosen modern font & ZERO hardcoded legacy gold/emerald bleed!
html_out = mb._render_scene_html({
    "mode": "arabic_kinetic_typography", "duration_sec": 4.0, "eyebrow_ar": "",
    "headline_ar": "عشر ثواني صمت", "body_ar": "جرب تسكت", "spoken_caption_ar": "جرب تسكت",
    "caption_phrases": [], "citation_ar": "", "cta_ar": "",
    "accent_hex": "#B5643C", "bg_hex": "#132A3A", "text_hex": "#F7F3EA",
    "bg_image_data_uri": "", "font_family": "Alexandria",
    "bars": [], "steps": [], "nodes": [], "show_ornament": False,
}, 1080, 1920, 0.5)
assert "Alexandria" in html_out and "fonts.googleapis.com" in html_out
assert "230,194,122" not in html_out and "#34d399" not in html_out, "No hardcoded legacy gold/emerald bleed!"
print(json.dumps({"ok": True}))
`;
  const pyRaw = execFileSync('python3', ['-c', pyCode], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(pyRaw.trim().split('\n').pop()).ok, true);
});

test('Scalable Khalid Archive Anti-Repetition (unlimited history, zero 20-cap), Khalid Revision Idempotency, and Salma Visual Self-Audit of Own Winner vs Underperformer', async () => {
  const {
    buildScalableHistoryForCritic,
    runSalmaChannelSelfVideoAudit,
    loadLatestSalmaSelfAuditBrief,
  } = await import('../functions/_omega-competitor-scout.js');

  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, hook_ar TEXT,
        publish_status TEXT, youtube_video_id TEXT, created_at TEXT
      );
      CREATE TABLE yt_shorts_intelligence (
        video_id TEXT PRIMARY KEY, channel_id TEXT, views INTEGER, engaged_views INTEGER,
        impression_weighted_ctr REAL, avg_pct_viewed REAL, evaluated_at TEXT
      );
      CREATE TABLE omega_forge_radar_signals (
        id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT,
        signal_kind TEXT, observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT
      );
    `);

    // 1) Seed 35 historical episodes: put an old "حارس المرمى" episode at rank #32 (far beyond 8 or 20!)
    // and put "عشر ثواني صمت… رجّعت أخويا" as the newest episode (#1)!
    for (let i = 1; i <= 35; i++) {
      const created = new Date(Date.parse('2026-11-01T10:00:00Z') + i * 86400000).toISOString().slice(0, 19);
      let title = `حلقة تاريخية رقم ${i} عن السعي والبركة`;
      let hook = `موقف مختلف رقم ${i}`;
      if (i === 4) {
        // Older episode -> rank #32 when sorted DESC!
        title = 'حارس المرمى اللي فقد ابنه… وفضل واقف في مرماه';
        hook = 'المرمى فاضي والراجل لسه واقف مكانه';
      } else if (i === 35) {
        // Newest episode -> rank #1!
        title = 'عشر ثواني صمت… رجّعت أخويا';
        hook = 'لو سكت عشر ثواني قبل ما ترد';
      }
      sql.prepare(`INSERT INTO creator_episodes VALUES (?, 'tamanina_space', ?, ?, 'published_youtube_verified', ?, ?)`)
        .run(`EP-HIST-${i}`, title, hook, `VID_${i}`, created);
    }

    const hist = await buildScalableHistoryForCritic(DB, {
      channelId: 'tamanina_space',
      proposedDecision: {
        today_primary_slot: { topic_ar: 'قصة صمت عشر ثواني قبل الرد مع أخويا', hook_ar: 'لو سكت عشر ثواني' },
        today_secondary_slot: { topic_ar: 'حارس المرمى اللي فقد ابنه وفضل واقف', hook_ar: 'مرماه كان فاضي' },
      },
    });
    assert.equal(hist.total_archive_scanned, 35, 'Must scan entire 35-episode archive (not capped at 8 or 20)');
    assert.match(hist.newest_15[0], /عشر ثواني صمت/, 'Newest episode MUST appear at index 0');
    assert.ok(
      hist.historical_matches.some((m) => m.slot === 'secondary' && m.title.includes('حارس المرمى') && m.rank > 20),
      `Archive-wide retriever MUST catch historical duplicate beyond rank 20: ${JSON.stringify(hist.historical_matches)}`,
    );
    assert.ok(
      hist.historical_matches.some((m) => m.slot === 'primary' && m.title.includes('عشر ثواني صمت')),
      'Must catch yesterday silence episode on primary slot',
    );

    // 2) Verify Khalid revision round uses distinct idempotency key (`:khalid-rev-1`)
    const dualSrc = [
    fs.readFileSync(path.resolve('functions/_omega-dual-intelligence.js'), 'utf8'),
    fs.readFileSync(path.resolve('functions/_application/provider/public-workday-council-use-cases.js'), 'utf8'),
  ].join('\n');
    assert.match(dualSrc, /:khalid-rev-\$\{/);
    assert.match(dualSrc, /salmaSelfAuditBrief/);
    const meetingSrc = [
      fs.readFileSync(path.resolve('functions/api/meeting.js'), 'utf8'),
      fs.readFileSync(path.resolve('functions/_application/workday/convene-executive-meeting-use-case.js'), 'utf8'),
    ].join('\n');
    assert.match(meetingSrc, /khalidRevisionRound:\s*1/);
    assert.match(meetingSrc, /runSalmaChannelSelfVideoAudit/);

    // 3) Salma (AGT-03) + Yara (AGT-05) Visual Self-Audit of our own Winner vs Underperformer ($0.00, backup key ONLY!)
    sql.prepare(`INSERT INTO yt_shorts_intelligence VALUES ('VID_35', 'tamanina_space', 1420, 480, 5.1, 58.4, '2026-12-25T20:00:00')`).run();
    sql.prepare(`INSERT INTO yt_shorts_intelligence VALUES ('VID_4', 'tamanina_space', 95, 22, 1.4, 31.2, '2026-12-25T20:00:00')`).run();

    let geminiCalls = 0;
    let sawPrimaryKey = false;
    let sawTwoYouTubeUris = false;
    const salmaFetch = async (url, init) => {
      const hdrs = init?.headers || {};
      if (hdrs['x-goog-api-key'] === 'PRIMARY_MUST_NOT_BE_USED') sawPrimaryKey = true;
      if (String(url).includes(':generateContent')) {
        geminiCalls += 1;
        const body = JSON.parse(init?.body || '{}');
        const uris = (body?.contents?.[0]?.parts || []).filter((p) => p?.fileData?.fileUri).map((p) => p.fileData.fileUri);
        if (uris.length === 2 && uris.some((u) => u.includes('VID_35')) && uris.some((u) => u.includes('VID_4'))) {
          sawTwoYouTubeUris = true;
        }
        return Response.json({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  winner_visual_hook_secret_ar: 'غلاف داكن نظيف بعبارة 3 كلمات وهوك فوري في أول ثانية.',
                  loser_visual_failure_ar: 'بداية بطيئة وصورة مزدحمة أضعفت النقر.',
                  channel_proven_win_formula_ar: 'تباين لوني حاد + سؤال مصري مباشر في أول ثانيتين.',
                  stop_doing_immediately_ar: 'وقف المقدمات الهادئة البطيئة والزخرفة المزدحمة.',
                  recommended_next_experiment_ar: 'اختبار مقارنة بصرية بشاشة مقسّمة في أول 3 ثوانٍ.',
                }),
              }],
            },
          }],
        });
      }
      return new Response('not found', { status: 404 });
    };

    const envSalma = {
      GEMINI_API_KEY: 'PRIMARY_MUST_NOT_BE_USED',
      GEMINI_API_KEY_BACKUP: 'BACKUP_KEY_OK',
    };
    const s1 = await runSalmaChannelSelfVideoAudit(DB, envSalma, { channelId: 'tamanina_space', date: '2026-12-26', fetchImpl: salmaFetch });
    assert.equal(s1.ok, true);
    assert.equal(s1.status, 'SALMA_SELF_VIDEO_AUDIT_COMPLETED');
    assert.equal(s1.viewing_mode, 'FULL_OWN_VIDEO_MULTIMODAL');
    assert.equal(sawPrimaryKey, false, 'Self-audit MUST NEVER consume primary GEMINI_API_KEY');
    assert.equal(sawTwoYouTubeUris, true, 'Self-audit MUST send BOTH Winner and Underperformer YouTube URLs');
    assert.equal(geminiCalls, 1);

    // Deduplication check: same pair within 7 days -> 0 extra Gemini calls!
    const s2 = await runSalmaChannelSelfVideoAudit(DB, envSalma, { channelId: 'tamanina_space', date: '2026-12-26', fetchImpl: salmaFetch });
    assert.equal(s2.skipped, true);
    assert.equal(s2.reason, 'ALREADY_AUDITED_SAME_PAIR_3D');
    assert.equal(geminiCalls, 1);

    // Brief loader check
    const brief = await loadLatestSalmaSelfAuditBrief(DB, { channelId: 'tamanina_space' });
    assert.ok(brief?.brief_ar && brief.brief_ar.includes('تباين لوني حاد'), 'Brief must include proven channel win formula');
    assert.equal(brief.signal_ids.length, 1);
  } finally {
    sql.close();
  }
});

test('Scene Image API (/api/scene-image) scenic-only FLUX.2 Klein path accepts string director_shot for tamanina_space without Zozo cat injection while keeping modesty guard', async () => {
  const { onRequestPost } = await import('../functions/api/scene-image.js');
  let capturedPrompt = '';
  let capturedHasInputImage = false;
  const fakeEnv = {
    STUDIO_BRIDGE_KEY: 'test-bridge-secret',
    AI: {
      run: async (_model, opts) => {
        const rawText = await new Response(opts.multipart.body, { headers: { 'content-type': opts.multipart.contentType } }).text();
        capturedPrompt = rawText;
        capturedHasInputImage = rawText.includes('input_image_0');
        return { image: Buffer.alloc(1600, 0x41).toString('base64') };
      },
    },
  };
  const req = new Request('https://p2media-studio.pages.dev/api/scene-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-bridge-secret' },
    body: JSON.stringify({
      channel_id: 'tamanina_space',
      director_shot: 'close-up of a steaming cup of tea on a worn wooden kitchen table, warm dim light',
      width: 576,
      height: 1024,
      character_id: 'thumbnail_poster',
      allow_scenic_only: true,
    }),
  });
  const res = await onRequestPost({ request: req, env: fakeEnv });
  assert.equal(res.status, 200, 'Scenic FLUX.2 Klein request with string director_shot must return 200 (not 400 MISSING_DIRECTOR_PROMPT)');
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.reference_used, false, 'tamanina_space scenic poster must NOT attach Zozo cat reference');
  assert.equal(capturedHasInputImage, false);
  assert.match(capturedPrompt, /steaming cup of tea/);
  assert.doesNotMatch(capturedPrompt, /domestic house cat/i);
});

test('Autonomous Generative Design Sandbox (AGT-05 custom_svg_art / custom_scene_html / editorial fail-safe) strips unsafe code while preserving vector art & CSS vars', async () => {
  const pyCheck = `
import json
from studio.engine_c_motion_board import (
    sanitize_agent_custom_markup,
    validate_motion_board_spec,
    _render_scene_html,
)

# 1) Security sandbox strips script, iframe, inline handlers, javascript:, external URLs, @import
dirty = """
<style>@import url('https://evil.example/a.css'); .g { stroke: var(--accent); }</style>
<script>alert('xss')</script>
<iframe src="https://evil.example"></iframe>
<svg viewBox="0 0 1080 1920" onclick="steal()" onload="bad()">
  <a href="javascript:alert(1)"><rect width="1080" height="1920" fill="url(#g1)"/></a>
  <image href="https://evil.example/track.png" width="10" height="10"/>
  <circle cx="540" cy="640" r="180" fill="var(--accent)" opacity="0.35"/>
</svg>
"""
clean = sanitize_agent_custom_markup(dirty)
assert "<script" not in clean.lower(), f"script leaked: {clean}"
assert "<iframe" not in clean.lower(), f"iframe leaked: {clean}"
assert "onclick" not in clean.lower() and "onload" not in clean.lower(), f"handler leaked: {clean}"
assert "javascript:" not in clean.lower(), f"javascript: leaked: {clean}"
assert "https://evil.example" not in clean.lower(), f"external url leaked: {clean}"
assert "@import" not in clean.lower(), f"@import leaked: {clean}"
assert "<svg" in clean and "<circle" in clean and "var(--accent)" in clean, f"valid SVG lost: {clean}"

# 2) validate_motion_board_spec preserves sanitized custom_svg_art and custom_scene_html
spec = validate_motion_board_spec({
    "title_ar": "اختبار",
    "scenes": [{
        "on_screen_title_ar": "الزهد مش فقر",
        "on_screen_subtitle_ar": "الزهد إن الدنيا في إيدك مش في قلبك",
        "custom_svg_art": "<svg viewBox='0 0 1080 1920'><circle cx='540' cy='500' r='220' stroke='#D4AF37' fill='none'/></svg>",
    }],
})
assert "<circle" in spec["scenes"][0]["custom_svg_art"]

# 3) _render_scene_html renders agent custom_svg_art cleanly inside .agent-svg-layer
html_svg = _render_scene_html(spec["scenes"][0], 1080, 1920, 0.5, t_sec=1.5)
assert "agent-svg-layer" in html_svg and "<circle" in html_svg and "--p: 0.5;" in html_svg

# 4) _render_scene_html with full custom_scene_html substitutes placeholders + injects CTA guard
spec_custom = validate_motion_board_spec({
    "title_ar": "اختبار حر",
    "scenes": [{
        "headline_ar": "اختبار حر",
        "body_ar": "السطر الأساسي",
        "cta_ar": "صلِّ على النبي ﷺ",
        "accent_hex": "#D4AF37",
        "bg_hex": "#0B1020",
        "custom_scene_html": "<div style='padding:80px'><h1>{{HEADLINE}}</h1><p>{{CAPTION}}</p></div>",
    }],
})
html_custom = _render_scene_html(spec_custom["scenes"][0], 1080, 1920, 0.75, t_sec=2.2)
assert "اختبار" in html_custom and "حر" in html_custom and "السطر الأساسي" in html_custom and "صلِّ على النبي ﷺ" in html_custom and "--p: 0.75;" in html_custom

# 5) Image-free motion_board with NO custom_svg_art NEVER renders a blank empty gradient (editorial fail-safe triggers!)
spec_plain = validate_motion_board_spec({
    "title_ar": "مشهد بدون صورة",
    "scenes": [{
        "headline_ar": "مشهد بدون صورة",
        "body_ar": "نص تجريبي",
        "accent_hex": "#D4AF37",
        "bg_hex": "#1B120C",
        "mode": "arabic_kinetic_typography",
    }],
})
html_plain = _render_scene_html(spec_plain["scenes"][0], 1080, 1920, 0.4, t_sec=1.2)
assert 'id="edGrid"' in html_plain and 'id="edBeam"' in html_plain, "Editorial SVG fail-safe must trigger for image-free motion_board"

# 6) Edge Case #1: noisy <script>/onload inside custom_svg_art sanitizes safely WITHOUT crashing validate_motion_board_spec,
#    while <script> in standard headline_ar STILL raises ValueError!
spec_noisy = validate_motion_board_spec({
    "title_ar": "اختبار أمان",
    "scenes": [{
        "headline_ar": "عنوان سليم",
        "custom_svg_art": "<style>body{display:none}</style><script>alert(1)</script><svg viewBox='0 0 1080 1920' onload='evil()'><circle cx='540' cy='500' r='120' fill='#D4AF37'/></svg>",
    }],
})
assert "<circle" in spec_noisy["scenes"][0]["custom_svg_art"]
assert "<style" not in spec_noisy["scenes"][0]["custom_svg_art"].lower()
assert "<script" not in spec_noisy["scenes"][0]["custom_svg_art"].lower()
blocked_std = False
try:
    validate_motion_board_spec({"title_ar": "x", "scenes": [{"headline_ar": "<script>alert(1)</script>"}]})
except ValueError:
    blocked_std = True
assert blocked_std, "Standard headline_ar script injection MUST still fail closed with ValueError"

# 7) Edge Case #2: custom_scene_html rendered at 720x1280 uses virtual 1080x1920 stage scaled proportionally + Shorts safe-zone guards!
html_720 = _render_scene_html(spec_custom["scenes"][0], 720, 1280, 0.5, t_sec=1.0)
assert "agent-stage-1080" in html_720 and "transform:scale(0.66667,0.66667)" in html_720 and "bottom:330px" in html_720

# 8) Edge Case #3 & #6: truncated <svg>, unclosed <style>, unquoted URLs, SMIL <set>, data:image/svg+xml, broken {{BG_IMAGE}}
assert sanitize_agent_custom_markup("<svg viewBox='0 0 1080 1920'><circle cx='100' cy='100' r='50'", allow_style=False, require_closed_svg=True) == ""
unclosed_style = sanitize_agent_custom_markup("<div style='padding:20px'>مرحبا</div><style>body{display:none", allow_style=True)
assert "<style" not in unclosed_style.lower() and "مرحبا" in unclosed_style
smil_unquoted = sanitize_agent_custom_markup(
    "<svg viewBox='0 0 1080 1920'><set attributeName='href' to='javascript:alert(1)'/><image href=https://evil.example/a.png /><rect fill='url(data:image/svg+xml;base64,abc)' style='width:expression(alert(1))' width='10' height='10'/></svg>",
    allow_style=False, require_closed_svg=True,
)
assert "https://evil.example" not in smil_unquoted and "attributeName='href'" not in smil_unquoted and "data:image/svg+xml" not in smil_unquoted and "expression(" not in smil_unquoted
from studio.engine_c_motion_board import _substitute_safe_bg_image_placeholder
no_broken_img = _substitute_safe_bg_image_placeholder("<img src='{{BG_IMAGE}}' style='width:100%'/>", "", "#E6B85C", "#0D131F")
assert "<img" not in no_broken_img and "radial-gradient" in no_broken_img
print(json.dumps({"ok": True}))
`;
  const out = execFileSync('python3', ['-c', pyCheck], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(out.trim()).ok, true);
});

test('Vision QA (/api/vision-qa) survives Gemini AbortError/timeout & 429 instant key rollover (zero HTTP 500), deduplicates FRG-ART-* gap, and logs gap on Workers AI fallback', async () => {
  const { onRequestPost } = await import('../functions/api/vision-qa.js');
  const { sql, DB } = makeD1();
  sql.exec(`
    CREATE TABLE provider_health (
      provider TEXT PRIMARY KEY,
      status TEXT,
      last_error_code TEXT,
      last_error_message TEXT,
      cooldown_until TEXT,
      updated_at TEXT
    );
    CREATE TABLE omega_forge_radar_signals (
      id TEXT PRIMARY KEY,
      radar_type TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      source TEXT NOT NULL,
      signal_kind TEXT NOT NULL,
      observed_vs_predicted TEXT NOT NULL,
      score REAL DEFAULT 0,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const origFetch = globalThis.fetch;
  let key1Calls = 0;
  let key2Calls = 0;
  let sawThinkingLow = false;
  globalThis.fetch = async (url, init) => {
    const hdrKey = init?.headers?.['x-goog-api-key'];
    const bodyObj = JSON.parse(init?.body || '{}');
    if (bodyObj?.generationConfig?.thinkingConfig?.thinkingLevel === 'low') sawThinkingLow = true;
    // Key 1 returns 429 -> MUST break immediately after 1 call on Key 1 (zero wasted calls!) and roll over to Key 2!
    if (hdrKey === 'KEY_BACKUP_1') {
      key1Calls += 1;
      return new Response('quota exceeded', { status: 429 });
    }
    if (hdrKey === 'KEY_BACKUP_2') {
      key2Calls += 1;
      // First model on Key 2 throws AbortError timeout -> must roll to next model without HTTP 500!
      if (key2Calls === 1) {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }
    }
    return Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              art_score: 68,
              passed: false,
              needs_art_upgrade: true,
              severity: 'minor',
              critique_ar: 'الشريحة التالتة لونها بني سادة فاضي ومحتاجة رسم بصري معاصر.',
              viral_ctr_verdict_ar: 'الغلاف قوي لكن المشهد الثالث محتاج عمق بصري.',
              forge_tool_suggestion_ar: 'نحتاج أداة رسم مقارنات بصرية متحركة SVG تلقائية للمشاهد الخالية من الصور في قناة مساحة طمأنينة.',
              panel_issues: [{ panel: 3, issue: 'Flat empty brown slide without visual graphic', owner: 'AGT-05' }],
              art_upgrade_overrides: {
                graphic_style: 'editorial_luxury',
                thumbnail_style: 'modern_minimal_clean',
                accent_hex: '#E6B85C',
                bg_hex: '#0E1525',
                headline_size_px: 64,
                thumbnail_hook_ar: 'فضّي مكان لقلبك',
                highlight_keywords_ar: ['قلبك'],
                custom_svg_art: '<svg viewBox="0 0 1080 1920"><circle cx="540" cy="600" r="240" stroke="#E6B85C" fill="none"/></svg>',
                custom_thumbnail_html: '',
              },
            }),
          }],
        },
      }],
    });
  };
  try {
    const makeReq = (epId) => new Request('https://p2media-studio.pages.dev/api/vision-qa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer bridge-secret-test' },
      body: JSON.stringify({
        mode: 'modern_graphic_art_review',
        channel_id: 'tamanina_space',
        episode_id: epId,
        contact_sheet_base64: Buffer.alloc(1200, 0x42).toString('base64'),
        mime_type: 'image/jpeg',
      }),
    });
    const envObj = {
      DB,
      STUDIO_BRIDGE_KEY: 'bridge-secret-test',
      GEMINI_API_KEY_BACKUP: 'KEY_BACKUP_1',
      GEMINI_API_KEY_BACKUP_2: 'KEY_BACKUP_2',
    };
    const res = await onRequestPost({ request: makeReq('EP-TEST-GENART'), env: envObj });
    assert.equal(res.status, 200, 'Vision QA must survive 429 + timeout/AbortError via key rollover and return 200 (NEVER HTTP 500)');
    const data = await res.json();
    assert.equal(data.art_score, 68);
    assert.equal(data.needs_art_upgrade, true);
    assert.match(data.forge_tool_suggestion_ar || '', /مقارنات بصرية متحركة SVG/);
    assert.match(data.art_upgrade_overrides?.custom_svg_art || '', /<circle/);
    assert.equal(sawThinkingLow, true, 'Vision QA must use fast thinkingLevel=low to prevent Cloudflare 500 timeouts');
    assert.equal(key1Calls, 1, 'HTTP 429 on Key 1 MUST break immediately after 1 call instead of wasting 4 calls');
    assert.equal(key2Calls, 2, 'Key 2 must survive first-model TimeoutError and succeed on second model');

    // Second call for SAME episode_id must NOT duplicate omega_forge_radar_signals row!
    const resDup = await onRequestPost({ request: makeReq('EP-TEST-GENART'), env: envObj });
    assert.equal(resDup.status, 200);
    const gaps = sql.prepare(`SELECT * FROM omega_forge_radar_signals WHERE radar_type = 'tool_gap'`).all();
    assert.equal(gaps.length, 1, 'Deterministic FRG-ART-* ID must deduplicate Forge gap per episode');
    assert.equal(gaps[0].id, 'FRG-ART-EPTESTGENART');
    assert.equal(gaps[0].source, 'agt05_yara_art_review');
    assert.equal(gaps[0].signal_kind, 'cinema_design_tool_gap');
    const payload = JSON.parse(gaps[0].payload_json);
    assert.equal(payload.lab, 'cinema');
    assert.equal(payload.proposer_agent_id, 'AGT-05');

    // Workers AI Vision fallback path (when Gemini keys absent) MUST also persist Forge cinema gap!
    const resWorkers = await onRequestPost({
      request: makeReq('EP-WORKERS-GAP'),
      env: {
        DB,
        STUDIO_BRIDGE_KEY: 'bridge-secret-test',
        AI: {
          run: async () => ({
            response: JSON.stringify({
              art_score: 72,
              passed: false,
              needs_art_upgrade: true,
              severity: 'minor',
              critique_ar: 'يحتاج تباين أقوى في المشهد الأخير.',
              viral_ctr_verdict_ar: 'جيد لكنه يحتاج تحسين.',
              forge_tool_suggestion_ar: 'بناء أداة تباين ألوان تلقائية للمشاهد المظلمة على الموبايل.',
              panel_issues: [{ panel: 3, issue: 'Low contrast', owner: 'AGT-05' }],
              art_upgrade_overrides: { graphic_style: 'editorial_luxury' },
            }),
          }),
        },
      },
    });
    assert.equal(resWorkers.status, 200);
    const allGaps = sql.prepare(`SELECT id FROM omega_forge_radar_signals WHERE radar_type = 'tool_gap' ORDER BY id`).all();
    assert.equal(allGaps.length, 2, 'Workers AI Vision fallback MUST also record Yara Forge cinema tool_gap');
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('End-to-End Motion Board Graphic Animation: SVG SMIL <animate>/<animateTransform>, CSS @keyframes, {{PROGRESS_PCT}}, and Workday motion_mode extraction all animate across frames', async () => {
  const { extractAgt05DesignSpec } = await import('../functions/api/episodes.js');
  const specFromWorkday = extractAgt05DesignSpec([
    {
      id: 'TSK-ART-1',
      owner_role_id: 'AGT-05',
      ordinal: 5,
      artifact: {
        text_ar: 'خلفية #0D131F والنص #F8FAFC ولون تباين #E6B85C بدون زخرفة مع إنفوجرافيك مقارنة رقمية متحركة.',
      },
    },
  ]);
  assert.equal(specFromWorkday?.preferred_motion_mode, 'infographics');
  assert.equal(specFromWorkday?.show_ornament, false);

  // Verify Playwright frame scrubbing actually moves BOTH SVG <animate> AND CSS @keyframes between t=0.0s and t=1.0s!
  const pyAnimTest = `
import json, tempfile
from pathlib import Path
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from studio.engine_c_motion_board import validate_motion_board_spec, _render_scene_html, render_motion_board_mp4

# 1) Verify {{PROGRESS_PCT}} and {{TIME_SEC}} interpolate cleanly in both custom_svg_art and custom_scene_html
spec_svg = validate_motion_board_spec({
    "title_ar": "أنيميشن موشن بورد",
    "scenes": [{
        "headline_ar": "عداد الثواني",
        "body_ar": "ثانيتين بتفرق",
        "duration_sec": 2.0,
        "custom_svg_art": "<svg viewBox='0 0 1080 1920'><rect x='100' y='300' width='{{PROGRESS_PCT}}%' height='60' fill='#E6B85C'/><circle cx='200' cy='900' r='80' fill='#38BDF8'><animate attributeName='cx' from='150' to='930' dur='2s' fill='freeze'/></circle></svg>",
    }],
})
h0 = _render_scene_html(spec_svg["scenes"][0], 360, 640, 0.0, t_sec=0.0)
h1 = _render_scene_html(spec_svg["scenes"][0], 360, 640, 1.0, t_sec=2.0)
assert "width='0.0%'" in h0 and "width='100.0%'" in h1

# 2) Verify CSS @keyframes inside custom_scene_html AND SVG <animate> inside custom_svg_art produce REAL pixel motion when scrubbed by Playwright!
spec_kf = validate_motion_board_spec({
    "title_ar": "اختبار @keyframes",
    "scenes": [{
        "headline_ar": "حركة CSS",
        "body_ar": "تحريك فعلي",
        "duration_sec": 2.0,
        "custom_scene_html": "<style>@keyframes slideBox { 0% { transform: translateX(0px); } 100% { transform: translateX(650px); } } .box { width:260px; height:260px; background:#E6B85C; animation: slideBox 2s linear forwards; }</style><div style='padding:120px'><div class='box'></div></div>",
    }],
})
with tempfile.TemporaryDirectory() as td:
    td_p = Path(td)
    out_mp4 = td_p / "anim_check.mp4"
    res = render_motion_board_mp4({
        "title_ar": "اختبار",
        "width": 360,
        "height": 640,
        "fps": 8,
        "scenes": [spec_kf["scenes"][0]],
    }, out_mp4)
    assert res["ok"] and out_mp4.exists() and res["file_bytes"] > 1000

    # Direct 2-frame pixel comparison at t=0.0s vs t=1.5s for CSS @keyframes + SVG SMIL
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_page(viewport={"width": 360, "height": 640})
        imgs = []
        for prog, ts in [(0.2, 0.05), (0.2, 1.6)]:
            doc = _render_scene_html(spec_kf["scenes"][0], 360, 640, prog, t_sec=ts)
            page.set_content(doc, wait_until="load")
            page.evaluate("""(tSec) => {
                for (const svg of document.querySelectorAll('svg')) { if (svg.setCurrentTime) svg.setCurrentTime(tSec); }
                for (const anim of document.getAnimations({ subtree: true })) { anim.pause(); anim.currentTime = tSec * 1000; }
            }""", float(ts))
            fp = td_p / f"f_{ts}.png"
            page.screenshot(path=str(fp), type="png")
            imgs.append(Image.open(fp).convert("RGB"))
        b.close()
        diff_bbox = ImageChops.difference(imgs[0], imgs[1]).getbbox()
        assert diff_bbox is not None, "CSS @keyframes MUST visibly move pixels between t=0.05s and t=1.6s!"
print(json.dumps({"ok": True, "diff_bbox": list(diff_bbox)}))
`;
  const out = execFileSync('python3', ['-c', pyAnimTest], { cwd: REPO_ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(out.trim());
  assert.equal(parsed.ok, true);
  assert.equal(parsed.diff_bbox.length, 4);
});

test('Unconstrained Studio Superpowers ($0.00): camera_motion, SVG-over-Video RGBA overlays, Halal natural foley DSP (zero music), and ai_video_gen routing', async () => {
  const pyStudioCheck = `
import inspect, json, struct, tempfile, wave
from pathlib import Path
from PIL import Image
from studio.engine_c_motion_board import (
    _compute_camera_css_transform,
    render_timed_caption_overlays_batch,
    validate_motion_board_spec,
)
from studio.render_episode import (
    _video_camera_crop_filter,
    mix_halal_ambience_under_voice_wav,
    normalize_halal_ambient_sound,
    resolve_episode_visual_mode,
    synthesize_halal_natural_ambience_wav,
)
from studio.cloud_gpu_client import call_hf_zerogpu_wan22_direct

# 1) Camera motion freedom on both still/FLUX images and Stock/AI video
assert "translateX(" in _compute_camera_css_transform("pan_right", 0.8, 1.5)
assert "scale(1.0)" == _compute_camera_css_transform("static_clean", 0.5, 1.0)
assert _compute_camera_css_transform("pull_out", 0.0) != _compute_camera_css_transform("pull_out", 1.0)
assert "crop=1080:1920:x=" in _video_camera_crop_filter("pan_left", 4.0)
assert "crop=1080:1920:x=" in _video_camera_crop_filter("dramatic_drift", 4.0)

spec = validate_motion_board_spec({
    "title_ar": "كاميرا حرة",
    "scenes": [{"headline_ar": "لقطة", "camera_motion": "pan_right"}],
})
assert spec["scenes"][0]["camera_motion"] == "pan_right"

# 2) AI Video Gen routing + ZeroGPU stream_timeout_sec guard
vm = resolve_episode_visual_mode({"script": {"scenes": [{"visual_source": "ai_video_gen"}]}})
assert vm["production_engine"] == "ai_video_gen"
sig = inspect.signature(call_hf_zerogpu_wan22_direct)
assert "stream_timeout_sec" in sig.parameters

# 3) AGT-06 Halal Natural Foley & Ambience DSP (100% zero music fail-closed!)
for banned_music in ("background_music", "piano_soft", "oud_melody", "guitar", "nasheed_chant", "synth_pad"):
    assert normalize_halal_ambient_sound(banned_music) == "none", f"Music token MUST be blocked: {banned_music}"
for allowed_nat in ("rain", "wind", "ocean", "clock_tick", "page_turn", "fireplace", "dawn_birds"):
    assert normalize_halal_ambient_sound(allowed_nat) == allowed_nat

with tempfile.TemporaryDirectory() as td:
    td_p = Path(td)
    for kind in ("rain", "clock_tick", "ocean", "dawn_birds", "page_turn"):
        w_p = synthesize_halal_natural_ambience_wav(kind, 1.6, td_p / f"{kind}.wav", seed=7)
        assert w_p is not None and w_p.exists() and w_p.stat().st_size > 20000

    # Mix -24dB clock_tick under clean voice WAV via FFmpeg
    voice_p = td_p / "voice.wav"
    with wave.open(str(voice_p), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(48000)
        wf.writeframes(struct.pack("<2h", 1200, -1200) * 48000)
    mixed_kind = mix_halal_ambience_under_voice_wav(voice_p, "clock_tick", 1.0, td_p, gain_db=-24.0, seed=11)
    assert mixed_kind == "clock_tick" and voice_p.exists() and voice_p.stat().st_size > 50000

    # 4) SVG-over-Video transparent RGBA overlay with dynamic {{PROGRESS_PCT}}
    ov_scene = {
        "headline_ar": "مؤشر فوق الفيديو",
        "accent_hex": "#E6B85C",
        "custom_svg_art": "<svg viewBox='0 0 1080 1920'><rect x='120' y='260' width='840' height='90' rx='20' fill='#E6B85C' opacity='0.88'/></svg>",
    }
    phrases = [
        {"text": "الجزء الأول", "start": 0.0, "end": 1.5, "index": 0, "total": 2},
        {"text": "الجزء الثاني", "start": 1.5, "end": 3.0, "index": 1, "total": 2},
    ]
    ov_list = render_timed_caption_overlays_batch(ov_scene, phrases, td_p / "ovs", width=360, height=640)
    assert len(ov_list) == 2 and ov_list[0][0].exists()
    im_rgba = Image.open(ov_list[0][0])
    assert im_rgba.mode == "RGBA", "SVG-over-Video overlay MUST preserve RGBA transparency"
    # Top-left corner (5, 5) has semi-transparent dark vignette (alpha < 255), while SVG rect at (180, 100) has opaque gold!
    assert im_rgba.getpixel((5, 5))[3] < 220
    r_px, g_px, b_px, a_px = im_rgba.getpixel((180, 100))
    assert r_px > 150 and g_px > 110 and a_px > 180, f"SVG rect must render visibly on transparent video overlay: {(r_px, g_px, b_px, a_px)}"

print(json.dumps({"ok": True}))
`;
  const out = execFileSync('python3', ['-c', pyStudioCheck], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(JSON.parse(out.trim()).ok, true);
});

test('Dec 27 P0 SPOF Fix: 10-attempt Council timeout recovery + independent $0.00 Google Gemini Backup failover when BOTH SandBase :free and SandBase Paid time out', async () => {
  const {
    callBackupGeminiEmergency,
    claimTimedOutCouncil,
    executePublicCouncilDecision,
    extractPriorCouncilTimeoutInfo,
  } = await import('../functions/_omega-dual-intelligence.js');
  const { recoveryRoute } = await import('../functions/_council-watch.js');
  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { ensureLiveActivationTables } = await import('../functions/_omega-live-orchestrator.js');
  const { cairoNow } = await import('../functions/_creator-core.js');

  // 1) Verify extractPriorCouncilTimeoutInfo & recoveryRoute handle Dec 27 exact nested D1 failure JSON up to 10 attempts!
  const dec27NestedShape = {
    status: 'DUAL_PROVIDERS_UNAVAILABLE',
    trace_id: 'OMG-TRC-6E65210C',
    error: { stage: 'public_youtube_council_decision', classification: 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED', http_status: null, trace_id: 'OMG-TRC-6E65210C' },
    council_retry_count: 1,
    primary_uncertain: {
      status: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
      trace_id: null,
      prior_timeout: {
        status: 'DUAL_PROVIDERS_UNAVAILABLE',
        trace_id: 'OMG-TRC-2EF307E9',
        error: { stage: 'public_youtube_council_decision', classification: 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED' },
      },
    },
  };
  const info0 = extractPriorCouncilTimeoutInfo(dec27NestedShape);
  assert.equal(info0?.trace_id, 'OMG-TRC-6E65210C');
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: JSON.stringify(dec27NestedShape) }), 'BACKUP_ONLY');
  assert.equal(
    recoveryRoute({ status: 'FAILED', response_json: JSON.stringify({ status: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED', timeout_backup_attempts: 9, prior_timeout: dec27NestedShape }) }),
    'TRANSIENT_RETRY',
  );

  // 2) Verify claimTimedOutCouncil allows attempts 1 through 10 and stops cleanly after 10!
  const { sql, DB } = makeD1();
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INT DEFAULT 1, youtube_channel_id TEXT DEFAULT 'UC_TEST');
    INSERT INTO creator_channels VALUES ('tamanina_space', 1, 'UC_TEST');
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT, decision_json TEXT);
  `);
  const { ensureDualIntelligenceTables } = await import('../functions/_omega-dual-intelligence.js');
  await ensureOmegaTables(DB);
  await ensureDualIntelligenceTables(DB);
  await ensureLiveActivationTables(DB);
  const today = cairoNow().date;
  const auditKey = `council-public:tamanina_space:${today}`;
  const corrId = 'OMG-CORR-DEC27';
  const twoMinAgoCairo = cairoNow(new Date(Date.now() - 180000)).iso;

  sql.prepare(`INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 0, datetime('now'))`).run();
  sql.prepare(`UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'`).run();
  sql.prepare(`INSERT INTO omega_execution_traces
               (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json, evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision, decision_actually_executed, resource_consumption_json, observed_outcome, active_production_mode, provenance_class, channel_id, correlation_id, created_at)
               VALUES ('OMG-TRC-6E65210C', 'AGT-01', 'OMEGA_11.0_DUAL_GEMINI_DEEPSEEK', '[]', '{"provider_returned":0}', '[]', '[]', '[]', '{}', '{}', 0, 0, '{}', 'NOT_EXECUTED', 'LIVE_ADAPTIVE', 'PARTIAL_OMEGA', 'tamanina_space', ?, datetime('now','-5 minutes'))`).run(corrId);
  sql.prepare(`INSERT INTO omega_resource_reservations (id, idempotency_key, day_key, channel_id, call_category, units_reserved, units_actual, estimated_cost_usd, status, correlation_id, created_at, updated_at)
               VALUES ('RES-DEC27', ?, ?, 'tamanina_space', 'shared_sandbase', 1, 1, 0, 'RECONCILED', ?, datetime('now','-5 minutes'), datetime('now','-5 minutes'))`).run(`shared-sandbase:council-public:${today}`, today, corrId);
  sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
               VALUES (?, 'public_youtube_council_decision', 'tamanina_space', ?, 'FAILED', ?, ?, ?)`).run(auditKey, corrId, JSON.stringify(dec27NestedShape), twoMinAgoCairo, twoMinAgoCairo);

  for (let attempt = 1; attempt <= 10; attempt++) {
    const rowNow = sql.prepare(`SELECT status, correlation_id, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?`).get(auditKey);
    const claimed = await claimTimedOutCouncil(DB, {
      auditKey,
      channelId: 'tamanina_space',
      councilDate: today,
      claim: { status: rowNow.status, correlation_id: rowNow.correlation_id, response: JSON.parse(rowNow.response_json) },
    });
    assert.ok(claimed?.correlation_id, `Timeout backup attempt #${attempt} of 10 MUST be admitted`);
    assert.equal(claimed.timeout_backup_attempts, attempt);
    // Simulate backup failure after 2 minutes to test the next attempt up to 10
    const failedPayload = {
      status: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED',
      trace_id: null,
      timeout_backup_attempts: attempt,
      prior_timeout: JSON.parse(rowNow.response_json),
    };
    sql.prepare(`UPDATE omega_idempotency_keys SET status = 'FAILED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`)
      .run(JSON.stringify(failedPayload), twoMinAgoCairo, auditKey);
  }
  // Attempt #11 MUST be blocked (10-attempt cap enforced!)
  const row11 = sql.prepare(`SELECT status, correlation_id, response_json FROM omega_idempotency_keys WHERE idempotency_key = ?`).get(auditKey);
  const claimed11 = await claimTimedOutCouncil(DB, {
    auditKey,
    channelId: 'tamanina_space',
    councilDate: today,
    claim: { status: row11.status, correlation_id: row11.correlation_id, response: JSON.parse(row11.response_json) },
  });
  assert.equal(claimed11, null, 'Attempt #11 MUST return null after reaching 10-attempt cap');

  // 3) End-to-End Council Failover: SandBase :free timed out + SandBase Paid times out -> Direct Google Gemini Backup ($0.00) rescues Council!
  // Reset row to attempt 1 ready state
  sql.prepare(`UPDATE omega_idempotency_keys SET status = 'FAILED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`)
    .run(JSON.stringify(dec27NestedShape), twoMinAgoCairo, auditKey);

  let sandbaseCalls = 0;
  let primaryGeminiUsed = false;
  let backup1Calls = 0;
  let backup2Calls = 0;
  const validCouncilJson = JSON.stringify({
    meeting_summary_ar: 'اخترنا حلقتين جديدتين بأسلوب بصري حديث.',
    limitation_ar: 'البيانات العامة لا تقيس الإكمال الفعلي قبل النشر.',
    pre_release_check_ar: 'مراجعة الضوابط الشرعية ووضوح التصميم على الموبايل.',
    today_primary_slot: {
      topic_ar: 'حرفة قديمة في سوق النحاسين علّمتني معنى الإتقان بدون استعجال',
      hook_ar: 'صوت المطرقة في دكان عم حسن كان أهدى من دوشة التليفون.',
      why_chosen_ar: 'عالم حرفي بصري جديد تماماً على القناة.',
      next_action_ar: 'كتابة سيناريو من ٤ مشاهد مع مؤثر صوتي حلال.',
      acceptance_metric_ar: 'وضوح الرسالة من أول ٣ ثوانٍ بدون وعظ.',
      owner_role_id: 'AGT-15',
      decision: 'APPROVE_SLOT',
    },
    today_secondary_slot: {
      topic_ar: 'دفتر حسابات البقال القديم ومعنى جبر الخاطر في الخفاء',
      hook_ar: 'لقيت صفحة مشطوبة في دفتر جدي مكتوب جنبها: مسامح لوجه الله.',
      why_chosen_ar: 'قصة مصرية دافئة بعيدة عن قوالب الصمت والشتاء.',
      next_action_ar: 'تصميم مقارنة بصرية متحركة.',
      acceptance_metric_ar: 'اجتياز فحص خالد للتكرار وفحص هاجر الشرعي.',
      owner_role_id: 'AGT-05',
      decision: 'APPROVE_SLOT',
    },
  });

  const multiOutageFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api.sandbase.ai')) {
      sandbaseCalls += 1;
      const err = new Error('SandBase upstream gateway timeout');
      err.name = 'TimeoutError';
      throw err;
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      const k = init?.headers?.['x-goog-api-key'];
      if (k === 'PRIMARY_VISION_KEY_FORBIDDEN') primaryGeminiUsed = true;
      if (k === 'BACKUP_KEY_1_429') {
        backup1Calls += 1;
        return new Response('quota exceeded', { status: 429 });
      }
      if (k === 'BACKUP_KEY_2_HEALTHY') {
        backup2Calls += 1;
        return Response.json({
          responseId: 'gem-bkp-council-20261227',
          candidates: [{
            finishReason: 'STOP',
            content: { parts: [{ text: validCouncilJson }] },
          }],
          usageMetadata: { promptTokenCount: 410, candidatesTokenCount: 320, totalTokenCount: 730 },
        });
      }
    }
    return new Response('unexpected url', { status: 500 });
  };

  const councilEnv = {
    DB,
    P2MEDIA_RUNTIME_ENV: 'production',
    P2MEDIA_GEMINI_VISION_ONLY: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
    P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
    P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
    SANDBASE_API_KEY: 'sb_hung_key',
    GEMINI_API_KEY: 'PRIMARY_VISION_KEY_FORBIDDEN',
    GEMINI_API_KEY_BACKUP: 'BACKUP_KEY_1_429',
    GEMINI_API_KEY_BACKUP_2: 'BACKUP_KEY_2_HEALTHY',
  };

  const rescued = await measuredRequest(councilEnv, () =>
    executePublicCouncilDecision(DB, councilEnv, {
      councilDate: today,
      publicSubscribers: 51,
      publicVideoCount: 32,
      resumeScheduledCouncil: true,
      fetchImpl: multiOutageFetch,
    }),
  );
  assert.equal(rescued.ok, true, `Council MUST recover via Google Gemini Backup when SandBase free+paid both time out: ${JSON.stringify(rescued)}`);
  assert.equal(rescued.provider, 'google_gemini_backup_free');
  assert.equal(rescued.provider_response?.usage?.cost_usd, 0);
  assert.equal(rescued.scheduled_backup, true);
  assert.equal(rescued.prior_trace_id, 'OMG-TRC-6E65210C');
  assert.equal(primaryGeminiUsed, false, 'Primary Vision/TTS GEMINI_API_KEY MUST NEVER be touched');
  assert.equal(sandbaseCalls, 1, 'Paid SandBase fast-probe MUST NOT double-retry when backup Gemini keys exist (zero SandBase :free replay)');
  assert.equal(backup1Calls, 1, 'Backup Key 1 429 MUST break immediately after 1 call');
  assert.equal(backup2Calls, 1, 'Backup Key 2 MUST rescue Council at $0.00');

  // Verify standalone callBackupGeminiEmergency rejects malformed JSON in jsonMode
  const badJsonRes = await callBackupGeminiEmergency(DB, { GEMINI_API_KEY_BACKUP: 'K1' }, {
    prompt: 'test',
    jsonMode: true,
    fetchImpl: async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json at all' }] } }] }),
  });
  assert.equal(badJsonRes, null);

  // 4) Exact OMG-TRC-8FEB8DF2 Regression: Orphaned COMPLETED council row (0 rows in creator_meetings) + Paid DeepSeek returning >16-word incomplete Council JSON
  //    -> recoveryRoute returns ORPHANED_COMPLETED_RETRY, persistentCouncilRetryEnabled reopens it, Paid incomplete JSON is rejected inline, and Google Gemini Backup ($0.00) rescues!
  assert.equal(recoveryRoute({ status: 'COMPLETED', response_json: JSON.stringify({ trace_id: 'OMG-TRC-8FEB8DF2', prior_timeout: dec27NestedShape }) }), 'ORPHANED_COMPLETED_RETRY');
  sql.prepare(`UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ? WHERE idempotency_key = ?`)
    .run(JSON.stringify({ status: null, trace_id: 'OMG-TRC-8FEB8DF2', prior_timeout: dec27NestedShape }), auditKey);

  let paidVerboseCalled = false;
  let geminiCleanCalled = false;
  const orphanRescueFetch = async (url) => {
    const u = String(url);
    if (u.includes('api.sandbase.ai')) {
      paidVerboseCalled = true;
      // Paid returns JSON with a 25-word field (>16 words -> fails parsePublicCouncilDecision!)
      return Response.json({
        id: 'paid-verbose-json-1',
        choices: [{ message: { content: JSON.stringify({ meeting_summary_ar: 'هذا ملخص طويل جداً يتجاوز ست عشرة كلمة بكثير جداً ولذلك تفشل دالة التحقق الصارمة للمجلس في قبوله نهائياً اليوم' }) } }],
        usage: { prompt_tokens: 100, completion_tokens: 80, cost_usd: 0.001 },
      });
    }
    if (u.includes('generativelanguage.googleapis.com')) {
      geminiCleanCalled = true;
      return Response.json({
        responseId: 'gem-bkp-clean-schema-ok',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: validCouncilJson }] } }],
        usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 260, totalTokenCount: 660 },
      });
    }
    return new Response('unexpected', { status: 500 });
  };
  const rescuedOrphan = await measuredRequest(councilEnv, () =>
    executePublicCouncilDecision(DB, { ...councilEnv, GEMINI_API_KEY_BACKUP: 'BACKUP_KEY_OK_NOW' }, {
      councilDate: today,
      publicSubscribers: 51,
      publicVideoCount: 32,
      resumeScheduledCouncil: true,
      fetchImpl: orphanRescueFetch,
    }),
  );
  assert.equal(rescuedOrphan.ok, true, 'Orphaned COMPLETED Council MUST reopen and roll over from verbose Paid JSON to valid $0.00 Gemini Backup JSON');
  assert.equal(paidVerboseCalled, true);
  assert.equal(geminiCleanCalled, true);
  assert.equal(rescuedOrphan.provider, 'google_gemini_backup_free');

  // 5) Raw messy LLM Council JSON (22-word Arabic strings, "لا يوجد" dissent, null surah_ayah_ref, extra viral_score key,
  //    "AGT-04 Narrative Writer", identical next_action_ar, and HTTP 400 thinkingConfig fallback) normalizes cleanly and passes parsePublicCouncilDecision!
  const { normalizeBackupCouncilJson } = await import('../functions/_omega-dual-intelligence.js');
  const { parsePublicCouncilDecision } = await import('../functions/api/meeting.js');
  const messyGeminiCouncilJson = JSON.stringify({
    meeting_summary_ar: 'اجتماع المجلس الصباحي ناقش اليوم مؤشرات القناة العامة واعتمد فكرتين جديدتين تماماً تكسران التكرار البصري والسردي المعتاد في الحلقات السابقة بشكل واضح جداً',
    limitation_ar: 'لا تتوفر بيانات احتفاظ تفصيلية لكل ثانية من يوتيوب في اللقطة العامة الحالية ويجب فحص الجودة البصرية بدقة قبل اعتماد النشر النهائي اليوم',
    pre_release_check_ar: 'التحقق الإلزامي من وضوح الغلاف وتطابق الصوت مع المشاهد وخلو النص من أي تكرار لعناوين الأسبوعين الماضيين قبل الإطلاق',
    dissent_notes_ar: 'لا يوجد',
    rejected_candidates: [{ topic_ar: 'قصير', reason_ar: '' }, null],
    viral_score: 95,
    today_primary_slot: {
      decision: 'APPROVE_SLOT|REJECT_IDEA',
      topic_ar: 'لحظة جبر الخاطر الصامتة في طابور الصباح الزحام وكيف تغير يوم إنسان متعب بالكامل دون كلمة واحدة إضافية أو مبالغة درامية',
      hook_ar: 'كلمة واحدة بلعها في الزحمة أنقذت كرامة راجل غلبان قدام الناس كلها في عز البرد القارس الصبح بدري',
      why_chosen_ar: 'زاوية إنسانية يومية قريبة جداً من الشارع المصري ولم تُطرح في القناة خلال آخر ثلاثين يوماً على الإطلاق',
      owner_role_id: 'AGT-04 Narrative Writer',
      next_action_ar: 'كتابة سيناريو مكثف وبناء مشاهد بصرية متحركة مع فحص الجودة الشرعية والبصرية قبل الرندر النهائي',
      acceptance_metric_ar: 'تخطي نسبة الاحتفاظ خمسة وستين بالمئة واجتياز بوابة الجودة البصرية والشرعية من المحاولة الأولى',
      recommended_publish_time_cairo: '٢٠:٠٠ بتوقيت القاهرة',
      publish_time_rationale_ar: '',
      surah_ayah_ref: null,
      verse_mode: 'AYAH_ANCHORED',
      extra_slot_key: true,
    },
    today_secondary_slot: {
      decision: 'APPROVE',
      topic_ar: 'رسالة اعتذار متأخرة بين أخين بعد قطيعة طويلة بسبب سوء فهم بسيط وكيف يفتح التواضع أبواب الطمأنينة والسكينة في البيوت',
      hook_ar: 'المكالمة اللي أجّلها سنتين كاملين خوفاً من الإحراج طلعت مستنية رنة واحدة بس عشان ترجّع الود القديم',
      why_chosen_ar: 'تنويع عاطفي يكمل الحلقة الأولى بزاوية أسرية دافئة ومختلفة تماماً في الإيقاع والصورة والخطاف الافتتاحي',
      owner_role_id: 'AGT-15:مالك',
      next_action_ar: 'كتابة سيناريو مكثف وبناء مشاهد بصرية متحركة مع فحص الجودة الشرعية والبصرية قبل الرندر النهائي',
      acceptance_metric_ar: 'تحقيق معدل نقر مرتفع على الغلاف مع خلو المشاهد من أي قوالب مكررة',
      recommended_publish_time_cairo: '22:30',
      publish_time_rationale_ar: 'وقت هدوء المساء وتصفح الجمهور قبل النوم يزيد التفاعل ومعدل الإكمال',
      surah_ayah_ref: '94:99',
      verse_mode: 'AYAH_ANCHORED',
    },
  });
  const normalizedJson = normalizeBackupCouncilJson(messyGeminiCouncilJson, {
    councilParser: parsePublicCouncilDecision,
    channelId: 'tamanina_space',
  });
  const parsedClean = parsePublicCouncilDecision({ text: normalizedJson }, 'tamanina_space');
  assert.ok(parsedClean, `normalizeBackupCouncilJson MUST produce valid parsePublicCouncilDecision output: ${normalizedJson}`);
  assert.equal(parsedClean.today_primary_slot.owner_role_id, 'AGT-04');
  assert.equal(parsedClean.today_secondary_slot.owner_role_id, 'AGT-15');
  assert.equal(parsedClean.today_primary_slot.decision, 'APPROVE_SLOT');
  assert.equal(parsedClean.today_primary_slot.recommended_publish_time_cairo, '20:00');
  assert.equal(parsedClean.today_secondary_slot.verse_mode, 'REFLECTION_ONLY');

  // Verify HTTP 400 on thinkingConfig automatically retries without thinkingConfig and succeeds!
  let gem400Attempts = 0;
  const gem400RetryRes = await callBackupGeminiEmergency(DB, { GEMINI_API_KEY_BACKUP: 'K1_400_TEST' }, {
    prompt: 'council test',
    jsonMode: true,
    transformTextFn: (txt) => normalizeBackupCouncilJson(txt, { councilParser: parsePublicCouncilDecision, channelId: 'tamanina_space' }),
    validateTextFn: (txt) => Boolean(parsePublicCouncilDecision({ text: txt }, 'tamanina_space')),
    fetchImpl: async (_url, init) => {
      gem400Attempts += 1;
      const parsedBody = JSON.parse(init.body);
      if (parsedBody?.generationConfig?.thinkingConfig) {
        return new Response(JSON.stringify({ error: { code: 400, message: 'Unknown name "thinkingConfig"' } }), { status: 400 });
      }
      return Response.json({
        responseId: 'gem-no-thinking-ok',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: messyGeminiCouncilJson }] } }],
        usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 180, totalTokenCount: 380 },
      });
    },
  });
  assert.equal(gem400RetryRes?.ok, true);
  assert.equal(gem400Attempts, 2, 'HTTP 400 on thinkingConfig MUST retry same model once without thinkingConfig');

  // Verify Gemini TimeoutError stops after 1 attempt (never chains 4 timeouts that would starve Tier-3 Workers AI!)
  let gemTimeoutCalls = 0;
  const gemTimeoutRes = await callBackupGeminiEmergency(DB, { GEMINI_API_KEY_BACKUP: 'K1_TO', GEMINI_API_KEY_BACKUP_2: 'K2_TO' }, {
    prompt: 'council timeout fast break test',
    jsonMode: true,
    fetchImpl: async () => {
      gemTimeoutCalls += 1;
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(gemTimeoutRes, null);
  assert.equal(gemTimeoutCalls, 1, 'Gemini TimeoutError MUST break after 1 call to preserve Tier-3 Workers AI 84s window');

  // 6) Dec 27 P0 Workday Delivery Negation Fix + Strict Strong-Provider Policy (DeepSeek Free -> DeepSeek Paid -> Google Gemini Hydrogen/3.8 ONLY; ZERO Workers AI!)
  const { routeAssignment } = await import('../functions/_workday-delivery.js');
  const { BACKUP_GEMINI_EMERGENCY_MODELS } = await import('../functions/_omega-dual-intelligence.js');
  assert.equal(BACKUP_GEMINI_EMERGENCY_MODELS[0], 'gemini-4-hydrogen', 'gemini-4-hydrogen MUST be first in Google Gemini Backup emergency cascade');

  // Exact failed Dec 27 Karim Task #1 ("نص فقط، بدون أي إنتاج فيديو") MUST stay TEXT / AGT-16!
  const karimTask1 = routeAssignment({
    owner_role_id: 'AGT-16',
    deliverable: 'TEXT',
    task_ar: 'ابحث في علم النفس والاجتماع موضوع «الصبر على الفشل وباب الرزق» وقدّم 3 قصص واقعية موثّقة نصيًا مع الأبعاد النفسية لكل قصة، جاهزة كخامة سكربت (نص فقط، بدون أي إنتاج فيديو).',
  });
  assert.equal(karimTask1.deliverable, 'TEXT', 'Negated "بدون أي إنتاج فيديو" MUST NEVER become VIDEO_RENDER');
  assert.equal(karimTask1.owner_role_id, 'AGT-16', 'Negated text research task MUST remain assigned to AGT-16');

  // Affirmative video render task MUST STILL route to VIDEO_RENDER / AGT-05!
  const realRenderTask = routeAssignment({
    owner_role_id: 'AGT-04',
    deliverable: 'TEXT',
    task_ar: 'تصدير وإنتاج فيديو الحلقة النهائي وتسليم ملف mp4 جاهز للرفع',
  });
  assert.equal(realRenderTask.deliverable, 'VIDEO_RENDER');
  assert.equal(realRenderTask.owner_role_id, 'AGT-05');

  // Strict Strong-Provider Policy: when P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY=true, Workers AI (env.AI.run) MUST NEVER be invoked even if SandBase + Gemini fail!
  let workersAiCalled = false;
  sql.prepare(`UPDATE omega_idempotency_keys SET status = 'FAILED', response_json = ?, updated_at = ? WHERE idempotency_key = ?`)
    .run(JSON.stringify(dec27NestedShape), twoMinAgoCairo, auditKey);
  const strictEnv = {
    ...councilEnv,
    P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
    ARENA_DB: { prepare: () => ({ all: async () => ({ results: [] }), first: async () => null }) },
    AI: { run: async () => { workersAiCalled = true; return { response: validCouncilJson }; } },
  };
  const strictFailRes = await measuredRequest(strictEnv, () =>
    executePublicCouncilDecision(DB, strictEnv, {
      councilDate: today,
      publicSubscribers: 53,
      publicVideoCount: 34,
      resumeScheduledCouncil: true,
      fetchImpl: async () => new Response('upstream overloaded', { status: 503 }),
    }),
  );
  assert.equal(strictFailRes.ok, false);
  assert.equal(workersAiCalled, false, 'Workers AI (@cf/openai/gpt-oss-120b) MUST NEVER be called under P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY=true');
  assert.equal(recoveryRoute({ status: 'FAILED', response_json: JSON.stringify({ status: 'COUNCIL_PROTECTED_BACKUP_UNVERIFIED', timeout_backup_attempts: 25, prior_timeout: dec27NestedShape }) }, Date.now(), { maxAttempts: 48, maxTransientRetries: 48 }), 'TRANSIENT_RETRY');

  // 7) Verify Marwan 14-day seen-video exclusion + parallel dissection + bounded SandBase 503 backoff + Khalid Critic on Paid failover
  const { withSandBaseBackoff } = await import('../functions/_omega-dual-intelligence.js');
  let backoff503Calls = 0;
  const bounded503 = await withSandBaseBackoff(
    async () => {
      backoff503Calls += 1;
      return { ok: false, status: 'DUAL_PROVIDERS_UNAVAILABLE', llm_calls: 1, deepseek_failure: { status: 503, error_code: 'SANDBASE_HTTP_503' } };
    },
    async () => {},
    async () => {},
    true,
    { maxAttempts: 2, minRemainingMsForRetry: 66000 },
  );
  assert.equal(backoff503Calls, 2, 'Strict mode 503 backoff MUST cap at maxAttempts=2 instead of burning 4 calls (80s)');
  assert.equal(bounded503.llm_calls, 2);

  // Verify Khalid critic in meeting.js is enabled on Paid/Backup failover whenever >=34s remain
  const meetingSrcCheck = [
    fs.readFileSync(path.join(REPO_ROOT, 'functions/api/meeting.js'), 'utf8'),
    fs.readFileSync(path.join(REPO_ROOT, 'functions/_application/workday/convene-executive-meeting-use-case.js'), 'utf8'),
  ].join('\n');
  assert.match(meetingSrcCheck, /remBeforeCriticMs >= 34000/);
  assert.ok(!meetingSrcCheck.includes('!result.failover_triggered && env?.P2MEDIA_RUNTIME_ENV === \'production\' && hasBackupGemini'), 'Khalid Critic MUST NOT be bypassed on DeepSeek Paid failover');

  // Verify Marwan strictly excludes any video_id dissected in the last 14 days and dissects 2 unseen videos in parallel!
  const { runDailyCompetitorVideoScout, loadLatestMarwanCompetitorBrief } = await import('../functions/_omega-competitor-scout.js');
  sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_forge_radar_signals (
      id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT, signal_kind TEXT,
      observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT
    );
  `);
  sql.prepare(`INSERT INTO omega_forge_radar_signals VALUES ('FRG-CMP-OLD1','competitive_lab','tamanina_space','marwan_daily_youtube_scout','viral_video_secret','OBSERVED',176,?,datetime('now','-1 day'))`)
    .run(JSON.stringify({ video_id: 'RcQhRt1g3Ho', title: 'كلمة واحدة أغضبت فرعون', why_it_succeeded_summary_ar: 'قديم', scouted_on_cairo_date: '2026-12-26' }));
  const watchedVids = [];
  const marwanParallelFetch = async (url, init) => {
    const u = String(url);
    if (u.includes('youtube/v3/search')) {
      return Response.json({
        items: [
          { id: { videoId: 'RcQhRt1g3Ho' }, snippet: { channelId: 'CH_OLD' } },
          { id: { videoId: 'NEW_VID_AAA' }, snippet: { channelId: 'CH_A' } },
          { id: { videoId: 'NEW_VID_BBB' }, snippet: { channelId: 'CH_B' } },
        ],
      });
    }
    if (u.includes('chart=mostPopular')) return Response.json({ items: [] });
    if (u.includes('youtube/v3/videos')) {
      return Response.json({
        items: [
          { id: 'RcQhRt1g3Ho', snippet: { channelId: 'CH_OLD', channelTitle: 'quran_heart', title: 'فيديو قديم متكرر' }, statistics: { viewCount: '6700000', likeCount: '90000', commentCount: '2000' } },
          { id: 'NEW_VID_AAA', snippet: { channelId: 'CH_A', channelTitle: 'أثر', title: 'قصة جديدة تماماً ١' }, statistics: { viewCount: '250000', likeCount: '15000', commentCount: '600' } },
          { id: 'NEW_VID_BBB', snippet: { channelId: 'CH_B', channelTitle: 'بصيرة', title: 'قصة جديدة تماماً ٢' }, statistics: { viewCount: '180000', likeCount: '12000', commentCount: '450' } },
        ],
      });
    }
    if (u.includes('youtube/v3/channels')) {
      return Response.json({ items: [{ id: 'CH_OLD', statistics: { subscriberCount: '38000' } }, { id: 'CH_A', statistics: { subscriberCount: '12000' } }, { id: 'CH_B', statistics: { subscriberCount: '9000' } }] });
    }
    if (u.includes('youtube/v3/commentThreads')) return Response.json({ items: [] });
    if (u.includes('generativelanguage.googleapis.com')) {
      const bodyStr = String(init?.body || '');
      const vidMatch = bodyStr.match(/watch\?v=([A-Za-z0-9_-]+)/);
      if (vidMatch) watchedVids.push(vidMatch[1]);
      return Response.json({
        candidates: [{
          finishReason: 'STOP',
          content: {
            parts: [{
              text: JSON.stringify({
                hook_secret_ar: 'افتتاحية قوية جداً',
                visual_and_design_secret_ar: 'إضاءة دافئة نظيفة',
                pacing_and_twist_ar: 'تحول مفاجئ في الثانية 18',
                psychological_trigger_ar: 'الفضول العاطفي',
                why_it_succeeded_summary_ar: 'نجح لقوة التحول البصري والقصة الجديدة',
                original_tamanina_angle_ar: 'زاوية أصلية جديدة تماماً',
                recommended_modern_design_cue_ar: 'بطاقة متوسطة بخط عربي أنيق',
              }),
            }],
          },
        }],
      });
    }
    return new Response('not found', { status: 404 });
  };
  const mScoutRes = await runDailyCompetitorVideoScout(DB, { YOUTUBE_API_KEY: 'yt_test_key', GEMINI_API_KEY_BACKUP: 'gem_bkp_test' }, {
    channelId: 'tamanina_space',
    date: '2026-12-27',
    fetchImpl: marwanParallelFetch,
  });
  assert.equal(mScoutRes.ok, true);
  assert.equal(mScoutRes.excluded_seen_14d, 1, 'Previously dissected video RcQhRt1g3Ho MUST be excluded for 14 days');
  assert.equal(mScoutRes.secrets_persisted, 2, 'Marwan MUST dissect 2 brand-new unseen videos');
  assert.ok(!watchedVids.includes('RcQhRt1g3Ho'), 'RcQhRt1g3Ho MUST NOT be re-watched by Gemini');
  assert.ok(watchedVids.includes('NEW_VID_AAA') && watchedVids.includes('NEW_VID_BBB'));
  const dedupBrief = await loadLatestMarwanCompetitorBrief(DB, { channelId: 'tamanina_space', limit: 3 });
  assert.equal(dedupBrief.items.length, 3);
  assert.equal(dedupBrief.latest_scout_date, '2026-12-27');

  // 8) Dec 27 Exact Production Root-Cause Regression:
  //    (a) Egyptian Arabic verb "بندقّ عليه" (we knock on it) MUST NOT false-positive as Zozo cat "بندق"!
  const { detectCrossChannelContamination } = await import('../functions/_creator-core.js');
  assert.equal(
    detectCrossChannelContamination('tamanina_space', 'الرزق مش دايمًا بييجي من الباب اللي إحنا بندقّ عليه.').contaminated,
    false,
    'Egyptian Arabic verb "بندقّ عليه" (we knock on it) MUST NOT trigger Zozo cross-channel contamination',
  );
  assert.equal(detectCrossChannelContamination('tamanina_space', 'الباب اللي بندق عليه كل يوم').contaminated, false);
  assert.equal(detectCrossChannelContamination('tamanina_space', 'بندقية قديمة وتوتال المشاهدات').contaminated, false);
  assert.equal(detectCrossChannelContamination('tamanina_space', 'زوزو وبندق اتنكدوا من التلاجة').contaminated, true);
  assert.equal(detectCrossChannelContamination('tamanina_space', '[بندق]: إنت بتفتح التلاجة تاني؟').contaminated, true);

  //    (b) runDeterministicWorkdayRecoverySweep recovers zero-receipt PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED (#4),
  //        transitively unblocks #5/#7/#8, AND recovers trailing review #9 in ONE atomic batch!
  const { runDeterministicWorkdayRecoverySweep } = await import('../functions/_omega-public-workday.js');
  const wdDate = '2026-12-27';
  const wdCorr = 'OMG-WD-DEC27-REC';
  const wdId = 'WD-34c6e310-20261227';
  const oldIso = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  sql.exec(`
    CREATE TABLE IF NOT EXISTS omega_external_reconciliation (
      id TEXT PRIMARY KEY, channel_id TEXT, correlation_id TEXT, external_target TEXT,
      status TEXT, external_ref_id TEXT, reconciliation_note TEXT, created_at TEXT, updated_at TEXT
    );
  `);
  const wdJsonState = {
    workday_id: wdId,
    date: wdDate,
    commit_sha: '34c6e310e0f391f5666c1e3bbc93f6479e119643',
    history: [
      { job: { ordinal: 3, owner_role_id: 'AGT-16', task_id: 'T-3' }, artifact: { employee_id: 'AGT-16', text_ar: 'الباب اللي إحنا بندقّ عليه', receipt: { response_id: 'r-3' } } },
      { job: { ordinal: 4, owner_role_id: 'AGT-04', task_id: 'T-4', depends_on: [3] }, worker_failure: { status: 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', trace_id: null, receipt_verified: false, outcome_unverified: true } },
      { job: { ordinal: 5, owner_role_id: 'AGT-14', task_id: 'T-5', depends_on: [4] }, worker_failure: { status: 'BLOCKED_ON_UPSTREAM_DEPENDENCY', missing_dependencies: [{ task: 4 }], outcome_unverified: false } },
      { job: { ordinal: 7, owner_role_id: 'AGT-08', task_id: 'T-7', depends_on: [4] }, worker_failure: { status: 'BLOCKED_ON_UPSTREAM_DEPENDENCY', missing_dependencies: [{ task: 4 }], outcome_unverified: false } },
      { job: { ordinal: 8, owner_role_id: 'AGT-01', task_id: 'T-8', depends_on: [7] }, worker_failure: { status: 'BLOCKED_ON_UPSTREAM_DEPENDENCY', missing_dependencies: [{ task: 7 }], outcome_unverified: false } },
    ],
    job: { ordinal: 9, owner_role_id: 'AGT-01', review: true, task_id: 'T-9' },
    worker_failure: { status: 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', trace_id: null, receipt_verified: false, outcome_unverified: true },
    pending: [],
  };
  sql.prepare(`INSERT OR REPLACE INTO omega_idempotency_keys VALUES (?,?,?,?,?,?,?,?)`).run(
    `founder-live-workday:tamanina_space:${wdDate}`, 'founder_live_workday', 'tamanina_space', wdCorr, 'WORKER_OUTCOME_UNVERIFIED', JSON.stringify(wdJsonState), oldIso, oldIso,
  );
  sql.prepare(`INSERT OR REPLACE INTO omega_idempotency_keys VALUES (?,?,?,?,?,?,?,?)`).run(
    `public-audience:public-workday:worker:${wdId}:AGT-04:4`, 'live_workday_task', 'tamanina_space', 'C-T4', 'ABANDONED_STALE_LOCK', null, oldIso, oldIso,
  );
  const insTask = sql.prepare(`INSERT OR REPLACE INTO omega_tasks (id, channel_id, task_type, status, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  insTask.run('T-4', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 2, wdCorr, JSON.stringify({ owner_role_id: 'AGT-04', ordinal: 4, failure: { status: 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', trace_id: null, receipt_verified: false } }), 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', oldIso, oldIso);
  insTask.run('T-5', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'FAILED', 0, 2, wdCorr, JSON.stringify({ owner_role_id: 'AGT-14', ordinal: 5 }), 'BLOCKED_ON_UPSTREAM_DEPENDENCY:4', oldIso, oldIso);
  insTask.run('T-7', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'FAILED', 0, 2, wdCorr, JSON.stringify({ owner_role_id: 'AGT-08', ordinal: 7 }), 'BLOCKED_ON_UPSTREAM_DEPENDENCY:4', oldIso, oldIso);
  insTask.run('T-8', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'FAILED', 0, 2, wdCorr, JSON.stringify({ owner_role_id: 'AGT-01', ordinal: 8 }), 'BLOCKED_ON_UPSTREAM_DEPENDENCY:7', oldIso, oldIso);
  insTask.run('T-9', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'OUTCOME_UNVERIFIED', 0, 2, wdCorr, JSON.stringify({ owner_role_id: 'AGT-01', ordinal: 9, review: true, failure: { status: 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', trace_id: null, receipt_verified: false } }), 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED', oldIso, oldIso);

  let contDispatched = false;
  const detRec = await runDeterministicWorkdayRecoverySweep(
    { DB, P2MEDIA_RUNTIME_ENV: 'production', GITHUB_DISPATCH_TOKEN: 'gh_tok', CF_PAGES_COMMIT_SHA: '34c6e310e0f391f5666c1e3bbc93f6479e119643' },
    { channelId: 'tamanina_space', workdayDate: wdDate, fetchImpl: async () => { contDispatched = true; return new Response('', { status: 204 }); } },
  );
  assert.equal(detRec.action, 'DETERMINISTIC_TASK_RECOVERED', JSON.stringify(detRec));
  assert.equal(detRec.task_id, 'T-4');
  assert.equal(contDispatched, true);
  const wdAfter = sql.prepare(`SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key=?`).get(`founder-live-workday:tamanina_space:${wdDate}`);
  assert.equal(wdAfter.status, 'JOB_ASSIGNED');
  const parsedAfter = JSON.parse(wdAfter.response_json);
  assert.equal(parsedAfter.job.task_id, 'T-4');
  assert.equal(parsedAfter.job.retry, 1);
  assert.deepEqual(parsedAfter.pending.map((p) => p.task_id), ['T-5', 'T-7', 'T-8', 'T-9'], 'Must transitively unblock #5,#7,#8 AND recover trailing review #9');
  assert.equal(sql.prepare(`SELECT status FROM omega_tasks WHERE id='T-9'`).get().status, 'PENDING');
  sql.close();
});

test('Dec 27 Studio Failover Budget, Fast 8m Studio Stale-Lock Reaper, Stale Emergency Reservation Reap, and Sibling Paid->Gemini Guarantees', async (t) => {
  const { computePaidProbeTimeoutMs } = await import('../functions/_omega-dual-intelligence.js');
  const { reapStaleIdempotencyLocks } = await import('../functions/_omega-autonomous-institution.js');
  const { ensureEmergencySpendTable, getEmergencyPaidDailyStatus } = await import('../functions/_omega-paid-emergency.js');

  // 1) computePaidProbeTimeoutMs mathematically guarantees Google Gemini Backup never starves at 0ms
  const now = 1798380000000;
  t.mock.method(Date, 'now', () => now);
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 92000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 20000, reserveForBackupMs: 26000 }),
    0,
    'When only 12s remain (Dec 27 15:02 regression), Paid MUST return 0 so Gemini Backup gets the remaining window immediately',
  );
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 66000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 20000, reserveForBackupMs: 26000 }),
    12000,
    'When 38s remain, Paid gets 12s leaving >=26s guaranteed for Google Gemini Backup',
  );
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 20000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 20000, reserveForBackupMs: 26000 }),
    20000,
    'When 84s remain, Paid gets full 20s cap',
  );
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 9000 }, { hasBackupGemini: true, strictStrongOnly: true, baseCapMs: 45000, reserveForBackupMs: 42000 }),
    45000,
    'With 95s headroom after DDL fix, Studio Paid gets full 45s while leaving >=45s for gemini-3.8-flash',
  );
  assert.equal(
    computePaidProbeTimeoutMs({ start: now - 90000 }, { hasBackupGemini: false, strictStrongOnly: true }),
    null,
    'Without Gemini Backup keys, Paid is not artificially capped',
  );

  // 2) reapStaleIdempotencyLocks reaps dead studio_workday_release locks at 8m when studioReleaseThresholdMinutes=8,
  //    preserves 25m default when omitted, AND reconciles stale >5m RESERVED emergency spend rows conservatively.
  const { DB, sql } = makeD1();
  sql.exec(`
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_tasks (id TEXT PRIMARY KEY, status TEXT, error_msg TEXT, checkpoint_json TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE omega_resource_reservations (id TEXT PRIMARY KEY, status TEXT, call_category TEXT, units_reserved INTEGER, units_actual INTEGER, created_at TEXT, updated_at TEXT);
  `);
  await ensureEmergencySpendTable(DB);
  const ts10mAgo = new Date(now - 10 * 60000).toISOString();
  const ts6mAgo = new Date(now - 6 * 60000).toISOString();
  sql.prepare(`INSERT INTO omega_idempotency_keys VALUES (?,?,?,?,?,?,?,?)`).run(
    'studio-workday-release:tamanina_space:2026-12-27:primary', 'studio_workday_release', 'tamanina_space', 'C-REL', 'IN_PROGRESS',
    JSON.stringify({ slot: 'primary', attempts: 1, code: 'STUDIO_STEP_INTERRUPTED' }), ts10mAgo, ts10mAgo,
  );
  sql.prepare(`INSERT INTO omega_emergency_spend_ledger VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    'OMG-EMG-STALE-1', '2026-12-27', 'production_workday_episode_release', 'tamanina_space', 'dual-1', 'emg:stale:1',
    'deepseek/deepseek-v4.1-flash', 0.008253, null, 'RESERVED_ESTIMATE', 'RESERVED', null, ts6mAgo, ts6mAgo,
  );

  // Default 25m call does NOT prematurely reap 10m-old studio_workday_release (preserves existing 25m contract),
  // but DOES reconcile the 6m-old stale RESERVED emergency spend row!
  const defaultReap = await reapStaleIdempotencyLocks(DB, { nowMs: now });
  assert.equal(sql.prepare(`SELECT status FROM omega_idempotency_keys WHERE idempotency_key LIKE '%:primary'`).get().status, 'IN_PROGRESS');
  assert.equal(defaultReap.reaped_emergency_reservations, 1);
  assert.equal(sql.prepare(`SELECT status FROM omega_emergency_spend_ledger WHERE id='OMG-EMG-STALE-1'`).get().status, 'RECONCILED_STALE_RESERVED');
  const spendAfter = await getEmergencyPaidDailyStatus(DB, { P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20' }, { dayUtc: '2026-12-27' });
  assert.equal(spendAfter.spent_usd, 0.008253, 'Conservative budget accounting must still count reconciled stale reservations');

  // Heartbeat 8m studio_workday_release TTL immediately reaps the 10m-old dead Worker lock!
  const hbReap = await reapStaleIdempotencyLocks(DB, { thresholdMinutes: 25, nowMs: now, studioReleaseThresholdMinutes: 8 });
  assert.equal(hbReap.reaped_count, 1);
  assert.equal(sql.prepare(`SELECT status FROM omega_idempotency_keys WHERE idempotency_key LIKE '%:primary'`).get().status, 'ABANDONED_STALE_LOCK');

  // 3) Verify sibling guards in source: Paid skipSecondTimeoutRetry covers <=24000, Telegram has Gemini Backup + strictStrongPrivate
  const paidSrc = fs.readFileSync(new URL('../functions/_omega-paid-emergency.js', import.meta.url), 'utf8');
  assert.match(paidSrc, /Number\(maxTimeoutMs\)\s*<=\s*24000/, 'skipSecondTimeoutRetry must cover 22s strict Paid probes');
  const dualSrc = [
    fs.readFileSync(new URL('../functions/_omega-dual-intelligence.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_infrastructure/providers/sandbase-gateway.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/private-telegram-reasoning-use-case.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/provider/execute-dual-reasoning-use-case.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.match(dualSrc, /tryBackupGeminiPrivateBackup/, 'Telegram private path must include $0.00 Google Gemini Backup after Paid');
  assert.match(dualSrc, /if \(!workersAiEmergencyOn \|\| strictStrongPrivate\) return null;/, 'Telegram private path must honor strict strong-provider-only mode');
  // 4) Under tight Worker budget (<40s left), callBackupGeminiEmergency leads with fast gemini-3.8-flash
  //    (without slow thinkingConfig when <30s) instead of letting heavy gemini-4-hydrogen time out (Dec 27 15:17 regression).
  const { callBackupGeminiEmergency } = await import('../functions/_omega-dual-intelligence.js');
  const tightModelsHit = [];
  const tightBodies = [];
  const tightRes = await measuredRequest({ P2MEDIA_RUNTIME_ENV: 'production', DB }, async () => {
    requestContext().start = Date.now() - 78000; // 26s left (<40s & <30s!)
    return callBackupGeminiEmergency(DB, {
      GEMINI_API_KEY_BACKUP: 'K1_TIGHT',
      P2MEDIA_STRICT_STRONG_LLM_PROVIDERS_ONLY: 'true',
    }, {
      prompt: 'اكتب حلقة قصيرة',
      jsonMode: true,
      fetchImpl: async (url, init) => {
        const m = String(url).match(/models\/([^:]+):/)?.[1];
        tightModelsHit.push(m);
        tightBodies.push(JSON.parse(init.body));
        return new Response(JSON.stringify({
          responseId: 'resp-fast-38',
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50, totalTokenCount: 150 },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      },
    });
  });
  assert.equal(tightRes?.ok, true);
  assert.equal(tightModelsHit[0], 'gemini-3.8-flash', 'Under tight <40s budget, fast gemini-3.8-flash MUST run BEFORE heavy gemini-4-hydrogen');
  assert.equal(tightBodies[0]?.generationConfig?.thinkingConfig, undefined, 'Under <30s budget, Flash omits thinkingConfig for ~6-9s completion');

  // 5) Verify Dec 27 15:32 fixes: Studio skips slow SandBase :free when <46s remain (SANDBASE_SKIPPED_RESERVE_BUDGET),
  //    reserveForStudioRelease never drops its timeout cap past 55s, and 15:30 Fast-Track checks created_at only (not updated_at).
  assert.match(dualSrc, /const skipSlowFreeForStudioReserve = Boolean\(isStudioTierFirst && hasStudioReserveBackup && liveCtxFirst && remStudioFirstMs < 46000\);/);
  assert.match(dualSrc, /const reserveForStudioRelease = Boolean\(ctx && hasAnyProdBackup && isStudioReleaseCap && !arena\);/);
  const autoSrc = [
    fs.readFileSync(new URL('../functions/_omega-autonomous-institution.js', import.meta.url), 'utf8'),
    fs.readFileSync(new URL('../functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js', import.meta.url), 'utf8'),
  ].join('\n');
  assert.doesNotMatch(autoSrc, /substr\(created_at, 1, 10\) = \? OR substr\(updated_at, 1, 10\) = \?/, 'Fast-Track must not be fooled by daily view-sync updated_at on yesterday episodes');
  sql.close();
});
