import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import {
  analyzeYouTubeCohortPerformance,
  loadActiveBanditSummaryForPrompt,
  runSalmaAudienceLearningEngine,
} from '../functions/_audience-intelligence.js';
import {
  ensureAutonomousCompanyTables,
  loadIndividualEmployeeMemories,
  recordEmployeeDecision,
} from '../functions/_autonomous-company.js';
import {
  isTransientInfrastructureCode,
  lessonStatement,
  writerContext,
} from '../functions/_studio-remediation.js';
import { ensureOmegaPhase4Tables } from '../functions/_infrastructure/d1/artificial-scientist-repository.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';

function createSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const wrapStmt = (q) => ({
    _args: [],
    bind(...args) { this._args = args; return this; },
    async run() {
      const r = sql.prepare(q).run(...this._args);
      return { success: true, meta: { changes: Number(r?.changes || 0) } };
    },
    async first() {
      return sql.prepare(q).get(...this._args) ?? null;
    },
    async all() {
      return { results: sql.prepare(q).all(...this._args) };
    },
  });
  return {
    _sql: sql,
    prepare: (q) => wrapStmt(q),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('Learning Loop #1: writerContext & isTransientInfrastructureCode filter STUDIO_STEP_INTERRUPTED noise while preserving editorial lessons', async () => {
  const db = createSqliteD1();
  await ensureAutonomousCompanyTables(db);

  assert.equal(isTransientInfrastructureCode('STUDIO_STEP_INTERRUPTED'), true);
  assert.equal(isTransientInfrastructureCode('LLM_CALL_TIMEOUT'), true);
  assert.equal(isTransientInfrastructureCode('PROVIDER_HTTP_503'), true);
  assert.equal(isTransientInfrastructureCode('AGT07_REVISION_REQUIRED'), false);
  assert.equal(isTransientInfrastructureCode('COUNCIL_AYAH_LOCK'), false);

  // Trigger a dummy prior write so changes()=1 inside lessonStatement works identically to D1 batch
  const seedLesson = async (key, code, reason) => {
    await db.prepare(`INSERT INTO company_decision_ledger (id,channel_id,decision_date,employee_id,decision_type,decision_summary_ar,rationale_ar,evidence_cited_json,memory_ids_applied_json,outcome_status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(`DEC-${key}`, 'tamanina_space', '2026-12-30', 'AGT-04', 'test', 'seed', 'seed', '{}', '[]', 'RECORDED', '2026-12-30T00:00:00Z').run();
    await lessonStatement(db, key, 'tamanina_space', '2026-12-30', {
      slot: 'primary',
      attempts: 2,
      initial_rejection: { code, reasons: [reason] },
    }, 'approved').run();
  };

  await seedLesson('k-timeout-1', 'STUDIO_STEP_INTERRUPTED', 'network_drop');
  await seedLesson('k-timeout-2', 'LLM_CALL_TIMEOUT', 'upstream_timeout');
  await seedLesson('k-editorial-1', 'AGT07_REVISION_REQUIRED', 'avoid_generic_preaching_hook');

  const usedIds = [];
  const ctx = await writerContext(db, 'tamanina_space', '2027-01-02', {}, [], 0, usedIds);
  assert.match(ctx, /AGT07_REVISION_REQUIRED/);
  assert.match(ctx, /avoid_generic_preaching_hook/);
  assert.doesNotMatch(ctx, /STUDIO_STEP_INTERRUPTED/);
  assert.doesNotMatch(ctx, /LLM_CALL_TIMEOUT/);
  assert.deepEqual(usedIds, ['lesson:k-editorial-1']);
});

test('Learning Loop #2: analyzeYouTubeCohortPerformance computes subscriber winners, CTR cohorts & honest immature delayed counts', () => {
  const nowMs = Date.parse('2027-01-02T12:00:00Z');
  const episodes = [
    {
      id: 'EP-1', youtube_video_id: 'vid_win_1', title_ar: 'نفس واحد كان ممكن يكون آخر نفس', format: 'short',
      created_at: '2026-12-28T06:00:00Z',
      script_json: JSON.stringify({ voice_name: 'Charon', font_family: 'Cairo', graphic_style: 'split_cinematic', production_engine: 'engine_d_hybrid', scenes: [{ ambient_sound: 'wind' }] }),
    },
    {
      id: 'EP-2', youtube_video_id: 'vid_win_2', title_ar: 'حكاية جار قديم', format: 'short',
      created_at: '2026-12-29T06:00:00Z',
      script_json: JSON.stringify({ voice_name: 'Alnilam', font_family: 'Alexandria', graphic_style: 'editorial_luxury', production_engine: 'flux_ai_scenic', scenes: [{ ambient_sound: 'tea_cafe_quiet' }] }),
    },
    {
      id: 'EP-3', youtube_video_id: 'vid_flat_3', title_ar: 'الشتا في القاهرة', format: 'short',
      created_at: '2026-12-30T06:00:00Z',
      script_json: JSON.stringify({ voice_name: 'Alnilam', font_family: 'Alexandria', graphic_style: 'editorial_luxury', production_engine: 'flux_ai_scenic', scenes: [{ ambient_sound: 'rain' }] }),
    },
    {
      id: 'EP-4', youtube_video_id: 'vid_new_4', title_ar: 'حلقة لسه منشورة منذ 3 ساعات', format: 'short',
      created_at: '2027-01-02T09:00:00Z',
      script_json: JSON.stringify({ voice_name: 'Zephyr', font_family: 'El Messiri', graphic_style: 'kinetic_spotlight', production_engine: 'engine_d_hybrid', scenes: [{ ambient_sound: 'courtyard_air' }] }),
    },
  ];
  const shorts = [
    { video_id: 'vid_win_1', views: 931, engaged_views: 340, avg_pct_viewed: 47.7, subscribers_gained: 5, shares: 1, thumbnail_impressions: 120, impression_weighted_ctr: 8.5 },
    { video_id: 'vid_win_2', views: 978, engaged_views: 390, avg_pct_viewed: 58.4, subscribers_gained: 3, shares: 2, thumbnail_impressions: 180, impression_weighted_ctr: 5.5 },
    { video_id: 'vid_flat_3', views: 265, engaged_views: 87, avg_pct_viewed: 35.1, subscribers_gained: 0, shares: 0, thumbnail_impressions: 110, impression_weighted_ctr: null },
    { video_id: 'vid_new_4', views: 12, engaged_views: 6, avg_pct_viewed: 88.0, subscribers_gained: 0, shares: 0, thumbnail_impressions: 15, impression_weighted_ctr: 6.0 },
  ];

  const intel = analyzeYouTubeCohortPerformance(shorts, episodes, { nowMs });
  assert.equal(intel.videos_joined, 4);
  assert.equal(intel.mature_videos, 3);
  assert.equal(intel.subscriber_conversion.sample_met, true);
  assert.equal(intel.subscriber_conversion.total_subscribers_gained, 8);
  assert.equal(intel.subscriber_conversion.top_converters[0].video_id, 'vid_win_1');
  assert.equal(intel.subscriber_conversion.top_converters[0].views_per_sub, 186);

  // Immature video (<24h) must ONLY increment pending_delayed_count (pulls === 0)
  const zephyrArm = intel.bandit_arms.find((a) => a.context_bucket === 'voice_name' && a.arm_key === 'Zephyr');
  assert.ok(zephyrArm);
  assert.equal(zephyrArm.pulls, 0);
  assert.equal(zephyrArm.pending_delayed_count, 1);

  // Mature video with missing CTR still gets valid bounded reward without coercing CTR to 0
  const alnilamArm = intel.bandit_arms.find((a) => a.context_bucket === 'voice_name' && a.arm_key === 'Alnilam');
  assert.ok(alnilamArm);
  assert.equal(alnilamArm.pulls, 2);
  assert.ok(alnilamArm.discounted_mean_reward > 0.2 && alnilamArm.discounted_mean_reward <= 1.0);
});

test('Learning Loop #3: Salma syncs 7 specialists + idempotent omega_bandit_arms + diversified retrieval + times_applied persistence', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureAutonomousCompanyTables(db);
  await ensureOmegaPhase4Tables(db);

  // Seed 4 mature YouTube videos + reach rows on tamanina_space
  const eps = [
    ['EP-1', 'vid_1', 'نفس واحد… آخر نفس', '2026-12-26T06:00:00Z', { voice_name: 'Charon', font_family: 'Cairo', graphic_style: 'split_cinematic', production_engine: 'engine_d_hybrid', scenes: [{ ambient_sound: 'wind' }] }, 931, 340, 18, 47.7, 5, 160, 8.0],
    ['EP-2', 'vid_2', 'حكاية جار قديم', '2026-12-27T06:00:00Z', { voice_name: 'Alnilam', font_family: 'Alexandria', graphic_style: 'editorial_luxury', production_engine: 'flux_ai_scenic', scenes: [{ ambient_sound: 'tea_cafe_quiet' }] }, 978, 400, 32, 58.4, 3, 210, 5.2],
    ['EP-3', 'vid_3', 'علبة قديمة خدت مكان في قلبي', '2026-12-28T06:00:00Z', { voice_name: 'Zephyr', font_family: 'Tajawal', graphic_style: 'modern_bento_glass', production_engine: 'engine_d_hybrid', scenes: [{ ambient_sound: 'rain' }] }, 420, 175, 29, 51.0, 2, 180, 4.9],
    ['EP-4', 'vid_4', 'الطابور مش عقاب', '2026-12-29T06:00:00Z', { voice_name: 'Orus', font_family: 'Readex Pro', graphic_style: 'kinetic_spotlight', production_engine: 'flux_ai_scenic', scenes: [{ ambient_sound: 'quiet_street' }] }, 530, 267, 16, 42.0, 2, 190, 6.4],
  ];

  // Ensure audience intelligence tables exist via first empty pass or direct DDL from Salma
  await runSalmaAudienceLearningEngine(db, { channelId: 'tamanina_space' });

  for (const [id, vid, title, createdAt, sc, views, eng, durS, avp, subs, imp, ctr] of eps) {
    await db.prepare(
      `INSERT INTO creator_episodes (id, channel_id, format, dialect, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, youtube_video_id, views_count, avg_pct_viewed, publish_status, created_at, updated_at)
       VALUES (?, 'tamanina_space', 'short', 'egyptian', ?, 'هوك اختباري', 'وصف اختباري', ?, '{}', 95, 'MONETIZATION_SAFE', '{}', ?, ?, ?, 'published_youtube_verified', ?, ?)`
    ).bind(id, title, JSON.stringify(sc), vid, views, avp, createdAt, createdAt).run();
    await db.prepare(
      `INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed, shares, comments, subscribers_gained, traffic_sources_json, thumbnail_impressions, impression_weighted_ctr, source, evaluated_at)
       VALUES (?, 'tamanina_space', ?, 'rolling_28d', ?, ?, ?, ?, 1, 1, ?, '[{"traffic_source_type":"SHORTS","views":500}]', ?, ?, 'youtube_analytics_v2_official_dated_window_v1', ?)`
    ).bind(`SHI-${id}`, vid, views, eng, durS, avp, subs, imp, ctr, '2027-01-02T05:00:00Z').run();
    await db.prepare(
      `INSERT INTO yt_reach_daily_metrics (id, channel_id, report_date, video_id, traffic_source_type, video_thumbnail_impressions, video_thumbnail_impressions_ctr, report_type_id, updated_at)
       VALUES (?, 'tamanina_space', '2027-01-01', ?, 'ALL', ?, ?, 'channel_reach_basic_a1', '2027-01-02T05:00:00Z')`
    ).bind(`RCH-${id}`, vid, imp, ctr).run();
  }

  // Also insert noisy studio-revision rows to prove diversifyByEmployee + excludeStudioRevisions ignores them!
  for (let i = 0; i < 6; i += 1) {
    await db.prepare(
      `INSERT INTO employee_individual_memory (id, channel_id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at)
       VALUES (?, 'tamanina_space', 'AGT-04', '2027-01-02', ?, ?, 0, '2027-01-02T08:00:00Z')`
    ).bind(`lesson:noise-${i}`, JSON.stringify({ rejection_code: 'STUDIO_STEP_INTERRUPTED', root_cause: `timeout_${i}` }), `studio-revision:noise-${i}`).run();
  }

  // Pass 1: Salma runs -> populates ALL 7 specialists + omega_bandit_arms
  const r1 = await runSalmaAudienceLearningEngine(db, { channelId: 'tamanina_space' });
  assert.equal(r1.ok, true);
  assert.equal(r1.findings_delivered_count, 6);
  assert.ok(r1.specialist_memories_synced >= 6, `Expected >=6 specialist memories synced, got ${r1.specialist_memories_synced}`);
  assert.ok(r1.bandit_arms_synced >= 8, `Expected >=8 bandit arms synced, got ${r1.bandit_arms_synced}`);
  assert.equal(r1.bandit_evaluations.layout_style.eligible_for_bandit, false);
  assert.equal(r1.bandit_evaluations.layout_style.decision, 'RETAIN_SIMPLER_BASELINE_INSUFFICIENT_DATA');

  // Verify diversified retrieval returns clean specialist lessons (including AGT-05, AGT-06, AGT-08, AGT-15) and ZERO studio-revision noise!
  const diverse = await loadIndividualEmployeeMemories(db, {
    channelId: 'tamanina_space',
    limit: 8,
    excludeStudioRevisions: true,
    diversifyByEmployee: true,
  });
  const empSet = new Set(diverse.map((m) => m.employee_id));
  for (const mustHave of ['AGT-04', 'AGT-05', 'AGT-06', 'AGT-08', 'AGT-12', 'AGT-15']) {
    assert.ok(empSet.has(mustHave), `Diversified specialist memories missing ${mustHave}; got ${[...empSet]}`);
  }
  assert.ok(diverse.every((m) => !String(m.evidence_source || '').startsWith('studio-revision:')));

  // Simulate episode release recording decision with applied specialist memories -> times_applied increments to 1!
  const appliedIds = diverse.map((m) => m.id);
  await recordEmployeeDecision(db, {
    channelId: 'tamanina_space',
    employeeId: 'AGT-04',
    decisionType: 'workday_episode_studio_release',
    decisionSummaryAr: 'تحرير حلقة اختبارية',
    memoryIdsApplied: appliedIds,
  });

  // Pass 2: Re-running Salma MUST be 100% idempotent on bandit pulls AND MUST preserve times_applied >= 1!
  const r2 = await runSalmaAudienceLearningEngine(db, { channelId: 'tamanina_space' });
  assert.equal(r2.bandit_arms_synced, r1.bandit_arms_synced);
  const armRow = await db.prepare(`SELECT pulls FROM omega_bandit_arms WHERE channel_id='tamanina_space' AND context_bucket='format' AND arm_key='short'`).first();
  assert.equal(Number(armRow?.pulls), 4, 'Bandit pulls must be deterministically idempotent (never double-counted!)');

  const faresRow = await db.prepare(`SELECT times_applied FROM employee_individual_memory WHERE id = 'salma-cohort:tamanina_space:AGT-06:voice_and_sound_retention'`).first();
  assert.equal(Number(faresRow?.times_applied), 1, 'Daily Salma refresh must preserve accumulated times_applied!');

  // Bandit summary prompt helper renders clean non-empty Arabic summary
  const banditPrompt = await loadActiveBanditSummaryForPrompt(db, { channelId: 'tamanina_space' });
  assert.match(banditPrompt, /omega_bandit_arms/);
  assert.match(banditPrompt, /مؤشر رصدي مبكر/);
});
