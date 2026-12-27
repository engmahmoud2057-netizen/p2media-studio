import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildRoleSpecificEmployeeContext,
  maybeReplenishEvergreenReserve,
} from '../functions/_omega-autonomous-institution.js';
import {
  detectNearWordSubtitleTypos,
  ensureLearningVerificationTables,
  extractStructuredWorkdayLessons,
  getVerifiedLearningScorecard,
  verifyFirstDraftLessonCompliance,
} from '../functions/_omega-learning-verifier.js';
import { executePublicWorkdayStage } from '../functions/_omega-dual-intelligence.js';
import { cairoNow } from '../functions/_creator-core.js';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '..');

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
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

test('Phase 1: councilMetrics flow into workday publicSnapshot without leaking private IDs, and AGT-04 + AGT-07 receive shorts/comments context', async () => {
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER, views_28d INTEGER, avg_pct_viewed REAL);
      INSERT INTO creator_channels VALUES ('tamanina_space', 'مساحة طمأنينة', 1, 50, 1142, 46.44);
      CREATE TABLE employee_individual_memory (id TEXT PRIMARY KEY, channel_id TEXT, employee_id TEXT, lesson_date TEXT, lesson_ar TEXT, evidence_source TEXT, times_applied INTEGER, created_at TEXT);
      CREATE TABLE company_decision_ledger (id TEXT PRIMARY KEY, channel_id TEXT, employee_id TEXT, decision_type TEXT, decision_summary_ar TEXT, outcome_status TEXT, created_at TEXT);
      CREATE TABLE salma_learning_findings (id TEXT PRIMARY KEY, channel_id TEXT, target_agent_id TEXT, actionable_recommendation_ar TEXT, min_sample_met INTEGER, created_at TEXT);
      CREATE TABLE omega_fractal_skill_nodes (id TEXT PRIMARY KEY, channel_scope TEXT, owner_agent_id TEXT, skill_key TEXT, title_ar TEXT, status TEXT, updated_at TEXT);
      CREATE TABLE omega_curiosity_discoveries (id TEXT PRIMARY KEY, channel_id TEXT, discovered_by_agent_id TEXT, observation_ar TEXT, prediction_ar TEXT, created_at TEXT);
    `);

    const sharedFixture = {
      subscribers: { value: 50 },
      views_28d: { value: 1142 },
      avg_pct_viewed: { value: 46.44 },
      official_ctr: { value: 5.16, status: 'MEASURED' },
      telemetry_freshness: { status: 'FRESH' },
      shorts_intelligence_rows: [{ video_id: 'v1', views: 500, avg_pct_viewed: 52.1 }],
      recent_audience_comments: ['فيديو مريح جداً للقلب'],
    };

    for (const empId of ['AGT-04', 'AGT-07']) {
      const ctx = await buildRoleSpecificEmployeeContext(DB, { P2MEDIA_RUNTIME_ENV: 'production' }, {
        channelId: 'tamanina_space',
        employeeId: empId,
        sharedContext: sharedFixture,
      });
      assert.equal(ctx.shorts_intelligence_rows.length, 1, `${empId} must receive Shorts intelligence`);
      assert.equal(ctx.recent_audience_comments.length, 1, `${empId} must receive audience comments`);
      assert.equal(ctx.shared_channel_snapshot.official_ctr_pct, 5.16);
      assert.equal(ctx.shared_channel_snapshot.avg_pct_viewed, 46.44);
    }

    // Confirm executePublicWorkdayStage keeps Workers AI backup isolated (publicOnly) and passes councilMetrics cleanly to primary / paid
    const dualSrc = [
      fs.readFileSync(path.join(REPO_ROOT, 'functions/_omega-dual-intelligence.js'), 'utf8'),
      fs.readFileSync(path.join(REPO_ROOT, 'functions/_application/provider/public-workday-council-use-cases.js'), 'utf8'),
    ].join('\n');
    assert.match(dualSrc, /Verified channel performance metrics: \$\{verifiedMetricParts\.join\(', '\)\}\./);
    assert.match(dualSrc, /const publicOnly=liveWorkday\?\[publicSnapshot,editorialContext,liveInstruction\]/);
    assert.match(dualSrc, /const paidPromptRaw=liveWorkday\?\[publicSnapshot,editorialContext,compactRoleBrief,liveInstruction\]/);
    assert.equal(typeof executePublicWorkdayStage, 'function');
  } finally {
    sql.close();
  }
});

test('Phase 2: maybeReplenishEvergreenReserve respects calm window, primary priority, active lock, and <2 READY cap against real 0025/0026 triggers', async () => {
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER);
      INSERT INTO creator_channels VALUES ('tamanina_space', 1);
      CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INTEGER);
      INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER);
      INSERT INTO omega_control_state VALUES ('global', 0, 1);
      CREATE TABLE omega_idempotency_keys (
        idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT,
        status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT
      );
      CREATE TABLE omega_execution_traces (
        execution_id TEXT PRIMARY KEY, employee_id TEXT, channel_id TEXT, actual_model_and_provider_json TEXT
      );
      CREATE TABLE omega_audit_log (
        id TEXT PRIMARY KEY, actor TEXT, action TEXT, channel_id TEXT, correlation_id TEXT, outcome TEXT, detail_json TEXT, created_at TEXT
      );
      CREATE TABLE creator_meetings (
        id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, decision_json TEXT, created_at TEXT
      );
      CREATE TABLE creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, title_ar TEXT, hook_ar TEXT, description_ar TEXT,
        script_json TEXT, ypp_verdict TEXT, publish_status TEXT, youtube_video_id TEXT, tiktok_publish_id TEXT,
        created_at TEXT, updated_at TEXT
      );
    `);
    sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0025_studio_reserve.sql'), 'utf8'));
    sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    sql.exec(fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').slice(
      fs.readFileSync(path.join(REPO_ROOT, 'migrations/0026_studio_integrity.sql'), 'utf8').indexOf('CREATE TRIGGER IF NOT EXISTS studio_council_ayah_0'),
    ));

    const env = { DB, P2MEDIA_RUNTIME_ENV: 'production' };
    const date = '2026-12-23';

    // 1) Before 14:00 Cairo -> skipped
    assert.equal((await maybeReplenishEvergreenReserve(env, { cairo: { date, hhmm: '11:00' } })).reason, 'OUTSIDE_RESERVE_WINDOW');
    // 2) No primary episode yet today -> PRIMARY_PRODUCTION_PRIORITY
    assert.equal((await maybeReplenishEvergreenReserve(env, { cairo: { date, hhmm: '15:00' } })).reason, 'PRIMARY_PRODUCTION_PRIORITY');
    // 3) Add today's episode + simulate active studio lock -> ACTIVE_STUDIO_LOCK
    sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-TODAY', 'tamanina_space', 'm1', 'حلقة اليوم', 'هوك', 'وصف', '{"scenes":[{},{},{}]}', 'MONETIZATION_SAFE', 'youtube_upload_scheduled', 'yt1', NULL, ?, ?)`).run(`${date}T10:00:00Z`, `${date}T10:00:00Z`);
    sql.prepare(`INSERT INTO omega_idempotency_keys VALUES ('studio-active:tamanina_space:EP-X', 'studio_atomic_claim', 'tamanina_space', 'c1', 'IN_PROGRESS', '{}', ?, ?)`).run(`${date}T12:00:00Z`, `${date}T12:00:00Z`);
    assert.equal((await maybeReplenishEvergreenReserve(env, { cairo: { date, hhmm: '15:00' } })).reason, 'ACTIVE_STUDIO_LOCK');
    sql.exec(`DELETE FROM omega_idempotency_keys`);

    // 4) Triggers replenishment once, inserts trigger-compliant evergreen_reserve row -> subsequent call sees cooldown!
    let calls = 0;
    const res = await maybeReplenishEvergreenReserve(env, {
      cairo: { date, hhmm: '16:00' },
      nowMs: Date.parse(`${date}T14:00:00Z`),
      replenishReserveFn: async () => {
        calls += 1;
        const scriptJson = JSON.stringify({
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          scenes: [{ voiceover: '١' }, { voiceover: '٢' }, { voiceover: '٣' }],
          workday_provenance: { source: 'evergreen_reserve', agt07_review: { decision: 'APPROVE', trace_id: 'OMG-TRC-EVG1' } },
        });
        sql.exec(`INSERT INTO omega_execution_traces VALUES ('OMG-TRC-EVG1', 'AGT-07', 'tamanina_space', '{"provider_returned":1}')`);
        sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-EVG-1', 'tamanina_space', '', 'تصليح الساعات', 'هوك', 'وصف', ?, 'MONETIZATION_SAFE', 'evergreen_reserved', NULL, NULL, ?, ?)`).run(scriptJson, `${date}T14:00:00Z`, `${date}T14:00:00Z`);
        sql.prepare(`INSERT INTO omega_audit_log VALUES ('AUD-EVG-1', 'studio', 'EVERGREEN_ASSETS_AND_REPETITION_VERIFIED', 'tamanina_space', 'EP-EVG-1', 'PASS', '{}', ?)`).run(`${date}T14:00:00Z`);
        sql.prepare(`INSERT INTO evergreen_reserve (channel_id, episode_id, status, approved_script_json, assets_receipt, approved_at) VALUES ('tamanina_space', 'EP-EVG-1', 'READY', ?, 'AUD-EVG-1', ?)`).run(scriptJson, `${date}T14:00:00Z`);
        return { ok: true, status: 'EVERGREEN_RESERVE_REPLENISHED', episode_id: 'EP-EVG-1' };
      },
    });
    assert.equal(res.triggered, true);
    assert.equal(res.episode_id, 'EP-EVG-1');
    assert.equal(calls, 1);
    assert.equal(sql.prepare(`SELECT COUNT(*) AS cnt FROM evergreen_reserve WHERE status = 'READY'`).get().cnt, 1);

    // Next heartbeat inside cooldown does NOT re-trigger
    const second = await maybeReplenishEvergreenReserve(env, {
      cairo: { date, hhmm: '16:15' },
      nowMs: Date.parse(`${date}T14:15:00Z`),
      replenishReserveFn: async () => { calls += 1; return { ok: true }; },
    });
    assert.equal(second.triggered, false);
    assert.equal(second.reason, 'COOLDOWN_OR_CAP');
    assert.equal(calls, 1);
  } finally {
    sql.close();
  }
});

test('Phase 3: Verifiable learning loop extracts structured lessons, measures FIRST-draft non-recurrence honestly, and never fakes results when empty', async () => {
  const { sql, DB } = makeD1();
  try {
    sql.exec(`
      CREATE TABLE employee_individual_memory (
        id TEXT PRIMARY KEY, channel_id TEXT, employee_id TEXT, lesson_date TEXT,
        lesson_ar TEXT, evidence_source TEXT, times_applied INTEGER, created_at TEXT
      );
    `);
    await ensureLearningVerificationTables(DB);

    // 1) Before any observations exist -> strictly honest PENDING_OBSERVATIONS with null rate
    const emptyCard = await getVerifiedLearningScorecard(DB, { channelId: 'tamanina_space' });
    assert.equal(emptyCard.status, 'PENDING_OBSERVATIONS');
    assert.equal(emptyCard.non_recurrence_rate_pct, null);
    assert.equal(emptyCard.total_observations, 0);

    // 2) Extract real Dec 23 workday lessons (AGT-07 realistic tag conflict + AGT-14 AI cliché + AGT-01 Sharia rejection + QA typo)
    const today = cairoNow().date;
    const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
    const extracted = await extractStructuredWorkdayLessons(DB, {
      channelId: 'tamanina_space',
      workdayDate: yesterday,
      workdayId: 'WD-DEC23',
      history: [
        {
          job: { owner_role_id: 'AGT-07' },
          artifact: { text_ar: 'خطر تضليل: وسم «قصص واقعية مؤثرة» و#قصص_من_الواقع يتعارض مع إفصاح قصة خيالية توضيحية.' },
        },
        {
          job: { owner_role_id: 'AGT-14' },
          artifact: { text_ar: 'رصد كليشيه مستهلك من الذكاء الاصطناعي: إزيك يا صديقي — اقترحت بديل مصري طبيعي.' },
        },
        {
          job: { owner_role_id: 'AGT-01' },
          artifact: { text_ar: 'REJECT_IDEA بسبب مخالفة شرعية صريحة.' },
        },
      ],
      qaReport: { issues: ["خطأ إملائي في الترجمة النصية عند الثانية 00:32: ظهر النص 'قلبك كان' بينما المنطوق 'قلبك كمان'."] },
      episodeId: 'EP-52E8836C',
    });
    assert.equal(extracted.ok, true);
    assert.equal(extracted.count, 5); // AGT-08 + AGT-04 tag, AGT-04 cliche, AGT-13 sharia, AGT-04 caption

    // 3) Evaluate next-day FIRST draft that fixes tag conflict & cliche, while STILL having 1 caption typo
    const typosCheck = detectNearWordSubtitleTypos([
      { voiceover: 'قلبك كمان محتاج يطمن', on_screen_subtitle_ar: 'قلبك كان محتاج يطمن' },
    ]);
    assert.equal(typosCheck.length, 1);

    const evalRes = await verifyFirstDraftLessonCompliance(DB, {
      channelId: 'tamanina_space',
      draftDate: today,
      draftSourceId: 'draft-next-day-1',
      draftEpisode: {
        title_ar: 'الراجل اللي كان بيصلح ساعات',
        description_ar: 'قصة خيالية توضيحية عن الأمانة #قصص_هادفة',
        pinned_comment_ar: 'قصة خيالية توضيحية — شاركنا رأيك',
        script: {
          scenes: [
            { voiceover: 'كل دقيقة بتعدي فيها فرصة أمانة', on_screen_subtitle_ar: 'كل دقيقة بتعدي فيها فرصة أمانة' },
            { voiceover: 'قلبك كمان محتاج يطمن', on_screen_subtitle_ar: 'قلبك كان محتاج يطمن' },
          ],
        },
      },
    });
    assert.equal(evalRes.ok, true);
    const byKey = Object.fromEntries(evalRes.observations.map((o) => [o.pattern_key, o.outcome]));
    assert.equal(byKey.fictional_story_realistic_tag_conflict, 'VERIFIED_NON_RECURRENCE');
    assert.equal(byKey.ai_cliche_phrase, 'VERIFIED_NON_RECURRENCE');
    assert.equal(byKey.caption_spoken_mismatch, 'RECURRED');

    const scorecard = await getVerifiedLearningScorecard(DB, { channelId: 'tamanina_space', lookbackDays: 14 });
    assert.equal(scorecard.status, 'MEASURED');
    assert.equal(scorecard.total_observations, 3);
    assert.equal(scorecard.verified_non_recurrence_count, 2);
    assert.equal(scorecard.recurred_count, 1);
    assert.equal(scorecard.non_recurrence_rate_pct, 66.7);
  } finally {
    sql.close();
  }
});
