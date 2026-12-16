import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureForgeTables } from '../functions/_omega-forge-core.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import { ensureAutonomousCompanyTables } from '../functions/_autonomous-company.js';
import { ensureOmegaPhase3Tables } from '../functions/_omega-creative-evolution.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  buildRoleSpecificEmployeeContext,
  filterRelevantSignalsForChannel,
} from '../functions/_omega-autonomous-institution.js';
import { buildStructuredCouncilTransparencyReportAr } from '../functions/_omega-public-workday.js';
import { collectDeterministicOperationalChecks } from '../functions/_omega-founder-daily-brief.js';

function createSqliteD1() {
  const raw = new DatabaseSync(':memory:');
  const norm = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(norm);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('Phase 2: Strict Trend Radar niche filter blocks football matches & off-niche GitHub repos on tamanina_space', () => {
  const { kept, rejected } = filterRelevantSignalsForChannel([
    { topic: 'المصري ضد غزل المحلة', source: 'google_trends_rss', relevance_score: 0.8 },
    { topic: 'rahma-boughale/Open-Data-Mauritania: Open NLP datasets for Mauritania Arabic', source: 'github', relevance_score: 0.9 },
    { topic: 'دعاء تهدئة القلق والتوكل على الله قبل النوم', source: 'google_trends_rss', relevance_score: 0.85 },
    { topic: 'arabic typography kinetic motion ffmpeg renderer', source: 'github', relevance_score: 0.75 },
  ], 'tamanina_space');

  assert.equal(kept.length, 2);
  assert.equal(rejected.length, 2);
  assert.ok(rejected.some((r) => r.topic.includes('غزل المحلة')));
  assert.ok(rejected.some((r) => r.topic.includes('Mauritania')));
});

test('Phase 2: Relevance-driven cross-layer context reaches AGT-01 & AGT-16 without bloating unrelated roles', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);
  await ensureAutonomousCompanyTables(db);
  await ensureOmegaPhase3Tables(db);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    await db.prepare(stmt.sql || stmt).run().catch(() => {});
  }

  db.raw.exec(`
    INSERT INTO omega_forge_radar_signals (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
    VALUES
      ('FRG-TRD-GOOD', 'trend_radar', 'tamanina_space', 'google_trends_rss', 'trend_signal', 'OBSERVED', 0.85, '{"topic":"دعاء السكينة وطمأنينة القلب وقت القلق"}', datetime('now')),
      ('FRG-TRD-NOISE', 'trend_radar', 'tamanina_space', 'google_trends_rss', 'trend_signal', 'OBSERVED', 0.61, '{"topic":"المصري ضد غزل المحلة"}', datetime('now')),
      ('FRG-GAP-1', 'tool_gap', 'tamanina_space', 'inflight:render', 'NEEDS_BETTER_DATA', 'OBSERVED', 0.4, '{"capability_gap":"missing_contrast_check"}', datetime('now'));
    INSERT INTO omega_scientific_experiments (id, channel_id, proposer_agent_id, experiment_fingerprint, evidence_mode, stage, question_ar, hypothesis_ar, baseline_spec_json, challenger_spec_json, success_criteria_json, preregistration_hash, preregistered_at, correlation_id, created_at, updated_at)
    VALUES ('OMG-SCI-TEST1', 'tamanina_space', 'AGT-03', 'fp1', 'HISTORICAL_REPLAY', 'ELIGIBLE', 'هل السؤال المباشر يرفع الاحتفاظ؟', 'فرضية', '{}', '{"hook":"question"}', '{"metric_name":"avg_pct_viewed","min_delta":3}', 'h1', datetime('now'), 'C1', datetime('now'), datetime('now'));
    INSERT INTO omega_synapse_experiences (id, channel_scope, source_agent_id, dedupe_hash, original_experience_json, problem_context_ar, supporting_evidence_ids_json, successful_solution_ar, generalizable_principles_json, status, confidence, correlation_id, created_at, updated_at)
    VALUES
      ('OMG-EXP-VAL', 'tamanina_space', 'AGT-03', 'dh1', '{}', 'سياق', '["EV1"]', 'حل', '["قاعدة مثبتة: ابدأ بسؤال إنساني هادئ في أول ثانيتين"]', 'VALIDATED', 0.85, 'C1', datetime('now'), datetime('now')),
      ('OMG-EXP-CAND', 'tamanina_space', 'AGT-03', 'dh2', '{}', 'سياق', '["EV2"]', 'حل', '["مرشح غير معتمد لا يجب حقنه"]', 'CANDIDATE', 0.5, 'C1', datetime('now'), datetime('now'));
    INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, engaged_views, avg_pct_viewed, subscribers_gained, source, evaluated_at)
    VALUES ('SI-1', 'tamanina_space', 'VID1', 'rolling_28d', 1200, 900, 74.5, 11, 'yt_analytics', datetime('now'));
  `);

  const ceoCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-01' });
  assert.equal(ceoCtx.institutional_radar_signals.length, 1);
  assert.equal(ceoCtx.institutional_radar_signals[0].id, 'FRG-TRD-GOOD'); // Noise filtered out!
  assert.equal(ceoCtx.eligible_scientific_experiments.length, 1);
  assert.equal(ceoCtx.validated_synapse_knowledge.length, 1);
  assert.equal(ceoCtx.validated_synapse_knowledge[0].id, 'OMG-EXP-VAL'); // CANDIDATE excluded!
  assert.ok(ceoCtx.agt16_psychology_brief);
  assert.equal(ceoCtx.active_tool_gaps_and_forge.tool_gaps.length, 1);
  assert.ok(ceoCtx.retrieved_knowledge_ids.includes('radar:FRG-TRD-GOOD'));
  assert.ok(ceoCtx.retrieved_knowledge_ids.includes('exp:OMG-SCI-TEST1'));
  assert.ok(ceoCtx.retrieved_knowledge_ids.includes('syn:OMG-EXP-VAL'));

  const psychCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-16' });
  assert.ok(psychCtx.role_focus.includes('behavioral_psychology'));
  assert.equal(psychCtx.shorts_intelligence_rows.length, 1);
  assert.equal(psychCtx.active_tool_gaps_and_forge, null); // Relevance-driven: not bloated with Forge gaps!

  const voiceCtx = await buildRoleSpecificEmployeeContext(db, {}, { channelId: 'tamanina_space', employeeId: 'AGT-06' });
  assert.equal(voiceCtx.institutional_radar_signals.length, 0); // Relevance-driven!
  assert.equal(voiceCtx.eligible_scientific_experiments.length, 0);
});

test('Phase 5: Unified Telegram Council Transparency Report & collab channel_scope SQL fix', async () => {
  const db = createSqliteD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureForgeTables(db);
  await ensureAudienceIntelligenceTables(db);
  await ensureOmegaPhase3Tables(db);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    await db.prepare(stmt.sql || stmt).run().catch(() => {});
  }

  db.raw.exec(`
    INSERT INTO omega_curiosity_discoveries (id, channel_id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar, status, correlation_id, created_at)
    VALUES ('OMG-DSC-R1', 'tamanina_space', 'AGT-03', 'creative_opportunity', 'ارتفاع الاحتفاظ في فيديوهات السكينة المسائية إلى 77%', 'توقع', 'OBSERVATION_ONLY', 'C1', datetime('now'));
    INSERT INTO omega_collab_events (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope, objective_ar, objective_hash, expires_at, status, created_at, updated_at)
    VALUES ('OMG-CEV-TEST1', 'k1', 'C1', 'AGT-04', '["AGT-16","AGT-14"]', 'tamanina_space', 'تطوير فكرة', 'h1', datetime('now','+1 hour'), 'COMPLETED', datetime('now'), datetime('now'));
    INSERT INTO omega_collab_proposals (id, event_id, correlation_id, channel_id, participants_json, rounds_executed, outcome, proposal_summary_ar, dissent_notes_ar, created_at)
    VALUES ('OMG-PRP-TEST1', 'OMG-CEV-TEST1', 'C1', 'tamanina_space', '["AGT-04","AGT-16","AGT-14"]', 2, 'CONSENSUS', 'فكرة التوكل وتهدئة القلق قبل النوم', 'اعتراض خالد AGT-14: تجنب المبالغة في العنوان', datetime('now'));
    INSERT INTO omega_scientific_experiments (id, channel_id, proposer_agent_id, experiment_fingerprint, evidence_mode, stage, question_ar, hypothesis_ar, baseline_spec_json, challenger_spec_json, success_criteria_json, preregistration_hash, preregistered_at, correlation_id, created_at, updated_at)
    VALUES ('OMG-SCI-R1', 'tamanina_space', 'AGT-03', 'fp2', 'HISTORICAL_REPLAY', 'ELIGIBLE', 'هل الهوك العاطفي المباشر يرفع الاحتفاظ؟', 'فرضية', '{}', '{}', '{"metric_name":"avg_pct_viewed","min_delta":3,"min_samples_per_arm":3}', 'h2', datetime('now'), 'C1', datetime('now'), datetime('now'));
  `);

  const report = await buildStructuredCouncilTransparencyReportAr(db, {}, {
    channelId: 'tamanina_space',
    workdayId: 'WD-12345678-20261217',
    workdayDate: '2026-12-17',
    commitSha: '1234567890abcdef',
    record: {
      agenda: [{ topic_ar: 'كيف يهدأ قلبك من قلق الغد بالتوكل؟' }],
      history: [
        { job: { task_id: 'OMG-TSK-WD-AGT-16-1', owner_role_id: 'AGT-16' }, artifact: { employee_id: 'AGT-16', text_ar: 'تحليل سلوكي: القلق المسائي يرتبط بالحاجة لليقين والاحتواء.', receipt: { response_id: 'resp-16' } } },
        { job: { task_id: 'OMG-TSK-WD-AGT-14-2', owner_role_id: 'AGT-14' }, artifact: { employee_id: 'AGT-14', text_ar: 'نقد: الالتزام بالبساطة وعدم اختلاق وعود غير موثقة.', receipt: { response_id: 'resp-14' } } },
      ],
      job: { task_id: 'OMG-TSK-WD-AGT-01-3', owner_role_id: 'AGT-01', review: true },
    },
    finalArtifact: {
      employee_id: 'AGT-01',
      text_ar: JSON.stringify({ decision_ar: 'اعتماد فكرة التوكل المسائي مع تطبيق ملاحظة خالد AGT-14.' }),
      receipt: { response_id: 'resp-01' },
    },
    sovereignDecision: {
      decision_id: 'OMG-DYN-TEST1',
      episode_count: 1,
      publish_action: 'PUBLISH_ELIGIBLE',
      creative_direction_ar: 'مشاهد طبيعة هادئة مع تايبوجرافي عربي واضح',
      production_tasks_created: [{ task_id: 'OMG-TSK-PROD-1' }],
    },
  });

  for (const required of [
    'تقرير شفافية المجلس التنفيذي',
    'الفرص المكتشفة والأبحاث الداعمة',
    'الأفكار المتنافسة والمفهوم المختار والبدائل المرفوضة',
    'الموظفون المشاركون ومساهماتهم الموثّقة',
    'أهم الانتقادات والخلافات',
    'التوجيه الإبداعي والسينمائي + تحليل AGT-16 السلوكي',
    'التجارب العلمية المختارة ومعايير النجاح',
    'القرارات السيادية والمهام المفوّضة',
    'أوجه عدم اليقين والموارد والمعوّقات',
    'OMG-TSK-WD-AGT-16-1',
    'OMG-SCI-R1',
    'resp-16',
    'resp-01',
  ]) {
    assert.ok(report.includes(required), `Missing required transparency section/ID: ${required}`);
  }

  // Verify fixed channel_scope SQL in collectDeterministicOperationalChecks
  const checks = await collectDeterministicOperationalChecks(db, {}, 'tamanina_space');
  assert.equal(checks.actual_collaboration_events, 'PASS');
});
