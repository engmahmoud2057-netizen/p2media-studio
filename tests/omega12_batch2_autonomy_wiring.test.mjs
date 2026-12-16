import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables, recordOmegaEvidence } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import { runAutonomousCuriosityScan } from '../functions/_omega-collective-brain.js';
import {
  advanceOperationalExperimentsLifecycle,
  assignEpisodeToOperationalExperiment,
  preregisterScientificExperiment,
  promotePreregisteredExperimentToEligible,
  SCIENTIFIC_EXPERIMENT_STAGES,
} from '../functions/_omega-artificial-scientist.js';
import { recordNaturalWorkdayPublishingDecision } from '../functions/_omega-public-workday.js';
import {
  applyFounderLiveRiskDecision,
  ensureLiveActivationTables,
  runEpisodeLifecycleIntelligenceHook,
} from '../functions/_omega-live-orchestrator.js';
import {
  recoverAutonomousDailyProductionLifecycle,
  runAutonomousCreativeIntelligencePipeline,
} from '../functions/_omega-autonomous-institution.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/api/episodes.js';
import { evaluateTransferredKnowledgeIndependently } from '../functions/_omega-synapse-layer.js';
import { hashEvidenceText } from '../functions/_omega-independent-evidence.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';
import { diagnoseInstitutionalCognitiveFailures } from '../forge/intelligence/intelligence_lab.mjs';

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

async function seedInstitutionDb() {
  const { sql, DB } = makeD1();
  await ensureCreatorTables(DB);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { sql.exec(stmt.sql); } catch { /* idempotent additive statements */ }
  }
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);

  const now = new Date().toISOString();
  const sha = 'a'.repeat(40);
  sql.prepare(
    `INSERT OR REPLACE INTO creator_channels
      (id, name, handle, youtube_channel_id, niche_ar, character_bible_json, auto_pilot_enabled, subscribers, views_28d, avg_pct_viewed, updated_at)
     VALUES ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'UC_TAM_TEST', 'طمأنينة وقرآن', '{"religious_policy":{"verified_quran_api_only":true}}', 1, 1200, 18500, 54.0, ?)`
  ).run(now);
  sql.prepare(
    `UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global'`
  ).run();
  sql.prepare(
    `INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
     VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 1, 0, ?, ?)`
  ).run(sha, now);

  const env = {
    DB,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_EVENT_BUS: 'true',
    P2MEDIA_FF_OMEGA_RESEARCH_OPTIMIZER: 'true',
    P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
    P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
    P2MEDIA_FF_OMEGA_FRACTAL: 'true',
  };
  await applyFounderLiveRiskDecision(DB, env, { commitSha: sha });
  return { sql, DB, env, sha };
}

test('Batch 2 [Section 02] — Curiosity dedup suppresses unprogressed repeats & Creative Intelligence enforces separate employee receipts with zero hardcoded Silence', async () => {
  const { sql, DB, env } = await seedInstitutionDb();
  try {
    // 1) First Curiosity scan records discovery
    const scan1 = await runAutonomousCuriosityScan(DB, {
      env,
      channelId: 'tamanina_space',
      analyticsSnapshot: {
        avg_pct_viewed: 42.5,
        top_videos: [{ title: 'سكينة القلب قبل النوم', views: 980, avg_pct_viewed: 76.5, subs_gained: 18 }],
      },
    });
    assert.equal(scan1.ok, true);
    assert.equal(scan1.status, 'DISCOVERIES_RECORDED_SHADOW');
    assert.equal(scan1.discoveries.length, 1);

    // 2) Immediate repeat without progress is suppressed cleanly (zero duplicate discovery rows!)
    const scan2 = await runAutonomousCuriosityScan(DB, {
      env,
      channelId: 'tamanina_space',
      analyticsSnapshot: {
        avg_pct_viewed: 42.5,
        top_videos: [{ title: 'سكينة القلب قبل النوم', views: 980, avg_pct_viewed: 76.5, subs_gained: 18 }],
      },
    });
    assert.equal(scan2.ok, true);
    assert.equal(scan2.status, 'REPEATED_DISCOVERIES_SUPPRESSED_NO_PROGRESS');
    assert.equal(scan2.discoveries.length, 0);
    assert.equal(scan2.skipped_repeated_count, 1);
    const discCnt = sql.prepare('SELECT COUNT(*) AS n FROM omega_curiosity_discoveries WHERE channel_id = ?').get('tamanina_space').n;
    assert.equal(discCnt, 1);

    // 3) Reject simulated multi-employee batch response (fail-closed!)
    const simBlocked = await runAutonomousCreativeIntelligencePipeline(DB, env, {
      channelId: 'tamanina_space',
      discoveries: scan1.discoveries,
      executeEmployeeTurnFn: async ({ agentId }) => ({
        simulated_employees: ['AGT-04', 'AGT-15', 'AGT-14'],
        stance: 'SUPPORT',
        proposal_ar: 'محاكاة مرفوضة',
        receipt: { employee_id: agentId, response_id: 'SAME-REUSED-ID', model: 'deepseek/deepseek-v4.1-flash:free', cost_usd: 0 },
      }),
    });
    assert.equal(simBlocked.ok, false);
    assert.equal(simBlocked.status, 'SIMULATED_MULTI_AGENT_RESPONSE_FORBIDDEN');
    assert.equal(simBlocked.simulated_multi_agent_blocked, true);

    // 4) Run genuine separate per-employee cognitive turns (6 distinct receipts across 2 rounds)
    let callIdx = 0;
    const seenPrompts = [];
    const pipe = await runAutonomousCreativeIntelligencePipeline(DB, env, {
      channelId: 'tamanina_space',
      discoveries: scan1.discoveries,
      recentTitles: ['عنوان قديم مختلف تماماً عن المقترحات الجديدة'],
      executeEmployeeTurnFn: async ({ agentId, round, promptAr }) => {
        callIdx += 1;
        seenPrompts.push(promptAr);
        const receipt = {
          employee_id: agentId,
          response_id: `RSP-REAL-${agentId}-R${round}-${callIdx}`,
          trace_id: `OMG-TRC-${agentId}-R${round}`,
          model: 'deepseek/deepseek-v4.1-flash:free',
          provider: 'sandbase_deepseek_free',
          cost_usd: 0,
        };
        if (round === 1) {
          if (agentId === 'AGT-04') {
            return {
              stance: 'SUPPORT',
              proposal_ar: 'فكرة تأملية قصيرة تبدأ بسؤال وجداني عن السكينة عند ضيق الرزق مع آية سورة الطلاق 65:3.',
              concept: {
                topic: 'سكينة القلب وقت قلق الرزق وتدبر ومن يتوكل على الله فهو حسبه',
                hook: 'لو بالك مشغول بالرزق قبل ما تنام اسمع الوعد ده في ثانية',
                narrative_structure: 'question_then_ayah_reflection',
                emotional_objective: 'tranquility',
                visual_identity: 'editorial_luxury',
                voice_identity: 'calm_egyptian_narrator',
                production_method: 'engine_d_hybrid',
                surah_ayah_ref: '65:3',
              },
              receipt,
            };
          }
          if (agentId === 'AGT-15') {
            return {
              stance: 'SUPPORT',
              proposal_ar: 'تجربة بصرية حركية بالخط العربي المضيء مع لقطات طبيعة الفجر حول معنى الطمأنينة بذكر الله.',
              concept: {
                topic: 'خط عربي متحرك مع مشاهد الفجر لتدبر ألا بذكر الله تطمئن القلوب',
                hook: 'ليه قلبك بيهدى فجأة في الفجر لما تفتكر الآية دي؟',
                narrative_structure: 'contrast_before_after',
                emotional_objective: 'reflective_awe',
                visual_identity: 'kinetic_arabic_typography',
                voice_identity: 'warm_reflective_narrator',
                production_method: 'engine_c_motion_board',
                surah_ayah_ref: '13:28',
              },
              receipt,
            };
          }
          return {
            stance: 'SUPPORT',
            proposal_ar: 'مراجعة الضوابط: كلا المقترحين يلتزمان بالمصحف الموثق وPOLICY_RELIGIOUS_MODESTY_GUARD وصفر موسيقى.',
            receipt,
          };
        }
        return {
          stance: 'SUPPORT',
          blocking_objection: false,
          critique_ar: `نقد مستقل من ${agentId}: الفكرة أصلية وغير مكررة وتراعي الجودة والضوابط الشرعية بدون صمت مصطنع.`,
          receipt,
        };
      },
    });

    assert.equal(pipe.ok, true);
    assert.equal(pipe.status, 'CONCEPT_SELECTED_AND_DELEGATED');
    assert.equal(pipe.separate_receipts_verified, true);
    assert.equal(pipe.employee_receipts.length, 6);
    assert.equal(new Set(pipe.employee_receipts.map((r) => r.response_id)).size, 6);
    assert.equal(pipe.hardcoded_silence, false);
    assert.ok(seenPrompts.every((p) => !/0\.45s|صمت\s+إلزامي/i.test(p)));
    assert.ok(pipe.collab_event_id);
    assert.ok(pipe.competition_id);
    assert.ok(pipe.winner_genome_id);
    assert.ok(pipe.delegated_task_id);

    const taskRow = sql.prepare('SELECT id, task_type, status, checkpoint_json FROM omega_tasks WHERE id = ?').get(pipe.delegated_task_id);
    assert.equal(taskRow.task_type, 'AUTONOMOUS_CREATIVE_CONCEPT');
    assert.equal(taskRow.status, 'PENDING');
    const cp = JSON.parse(taskRow.checkpoint_json);
    assert.equal(cp.separate_receipts_verified, true);
    assert.equal(cp.hardcoded_silence, false);
    assert.equal(cp.employee_receipts.length, 6);

    const updatedDisc = sql.prepare('SELECT status FROM omega_curiosity_discoveries WHERE id = ?').get(scan1.discoveries[0].id);
    assert.equal(updatedDisc.status, 'DELEGATED_TO_CREATIVE_PIPELINE');
  } finally {
    sql.close();
  }
});

test('Batch 2 [Section 03] — Artificial Scientist durable 6-state lifecycle enforces >=72h anti-noise guard, independent evaluator & CANDIDATE learning transition', async () => {
  const { sql, DB, env } = await seedInstitutionDb();
  try {
    assert.deepEqual(SCIENTIFIC_EXPERIMENT_STAGES, [
      'PREREGISTERED', 'ELIGIBLE', 'EXECUTING', 'MEASURING', 'EVALUATED', 'LEARNING',
    ]);

    // 1) PREREGISTERED
    const pre = await preregisterScientificExperiment(DB, {
      env,
      channelId: 'tamanina_space',
      proposerAgentId: 'AGT-03',
      questionAr: 'هل الافتتاحية بسؤال مباشر ترفع الاحتفاظ فوق خط الأساس؟',
      hypothesisAr: 'رفع avg_pct_viewed بمقدار >= 5% على عينة ناضجة >= 3 حلقات لكل ذراع بعد 72 ساعة.',
      baselineSpec: { hook_style: 'classic' },
      challengerSpec: { hook_style: 'direct_question' },
      successCriteria: { metric_name: 'avg_pct_viewed', min_lift_pct: 5.0, min_samples_per_arm: 3 },
    });
    assert.equal(pre.ok, true);
    assert.equal(pre.stage, 'PREREGISTERED');

    // 2) PREREGISTERED -> ELIGIBLE
    const elig = await promotePreregisteredExperimentToEligible(DB, {
      experimentId: pre.experiment_id,
      channelId: 'tamanina_space',
    });
    assert.equal(elig.ok, true);
    assert.equal(elig.stage, 'ELIGIBLE');

    // 3) ELIGIBLE -> EXECUTING via 6 episode assignments (3 BASELINE + 3 CHALLENGER)
    const pubTimeMs = Date.parse('2026-12-10T10:00:00Z');
    const pubIso = new Date(pubTimeMs).toISOString();
    const assignedArms = [];
    for (let i = 1; i <= 6; i += 1) {
      const epId = `EP-SCI-${i}`;
      const asn = await assignEpisodeToOperationalExperiment(DB, {
        channelId: 'tamanina_space',
        episodeId: epId,
        experimentId: pre.experiment_id,
      });
      assert.equal(asn.ok, true);
      assert.equal(asn.assigned, true);
      assert.equal(asn.stage, 'EXECUTING');
      assignedArms.push({ epId, arm: asn.arm });

      const avp = asn.arm === 'BASELINE' ? 50 + i : 65 + i;
      sql.prepare(
        `INSERT INTO creator_episodes
          (id, channel_id, format, dialect, title_ar, hook_ar, description_ar, script_json, seo_json,
           ypp_score, ypp_verdict, ypp_report_json, publish_status, youtube_video_id, views_count, avg_pct_viewed, created_at, updated_at)
         VALUES (?, 'tamanina_space', 'short', 'egyptian', ?, 'افتتاحية اختبار', 'وصف اختبار', '{}', '{}',
                 92, 'PASS', '{"score":92,"can_auto_publish":true}', 'published_youtube_verified', ?, 500, ?, ?, ?)`
      ).run(epId, `حلقة تجربة ${i}`, `YT_${epId}`, avp, pubIso, pubIso);
    }
    assert.equal(assignedArms.filter((a) => a.arm === 'BASELINE').length, 3);
    assert.equal(assignedArms.filter((a) => a.arm === 'CHALLENGER').length, 3);

    // 4) EXECUTING -> MEASURING, blocked from early verdict at 36h (anti-noise 24-72h guard!)
    const earlyCheck = await advanceOperationalExperimentsLifecycle(DB, {
      channelId: 'tamanina_space',
      evaluatorAgentId: 'AGT-11',
      nowMs: pubTimeMs + 36 * 3600 * 1000,
    });
    assert.equal(earlyCheck.ok, true);
    const awaiting = earlyCheck.transitions.find((t) => t.status === 'MEASURING_AWAITING_MATURE_WINDOW');
    assert.ok(awaiting, 'Must stay in MEASURING when episodes are < 72h old');
    assert.equal(awaiting.immature_early_noise_count, 6);
    const midRow = sql.prepare('SELECT stage, verdict FROM omega_scientific_experiments WHERE id = ?').get(pre.experiment_id);
    assert.equal(midRow.stage, 'MEASURING');
    assert.equal(midRow.verdict, null);

    // 5) Mature >= 72h (80h) -> EVALUATED (independent AGT-11 !== AGT-03) -> LEARNING (CANDIDATE only!)
    const matureCheck = await advanceOperationalExperimentsLifecycle(DB, {
      channelId: 'tamanina_space',
      evaluatorAgentId: 'AGT-11',
      nowMs: pubTimeMs + 80 * 3600 * 1000,
    });
    assert.equal(matureCheck.ok, true);
    assert.ok(matureCheck.transitions.some((t) => t.from === 'MEASURING' && t.to === 'EVALUATED' && t.verdict === 'SUPPORTED'));
    assert.ok(matureCheck.transitions.some((t) => t.from === 'EVALUATED' && t.to === 'LEARNING'));

    const finalRow = sql.prepare('SELECT stage, verdict, evaluator_agent_id, outcome_json FROM omega_scientific_experiments WHERE id = ?').get(pre.experiment_id);
    assert.equal(finalRow.stage, 'LEARNING');
    assert.equal(finalRow.verdict, 'SUPPORTED');
    assert.equal(finalRow.evaluator_agent_id, 'AGT-11');
    const finalOut = JSON.parse(finalRow.outcome_json);
    assert.ok(finalOut.learning_experience_id);
    const synRow = sql.prepare('SELECT status FROM omega_synapse_experiences WHERE id = ?').get(finalOut.learning_experience_id);
    assert.equal(synRow.status, 'CANDIDATE');
  } finally {
    sql.close();
  }
});

test('Batch 2 [Section 04] — Decision Sovereignty records natural workday decisions (0 episodes POSTPONE & N episodes -> executable omega_tasks without routine Founder approval)', async () => {
  const { sql, DB, env } = await seedInstitutionDb();
  try {
    // 1) Sovereign 0-episode decision (POSTPONE) creates ZERO tasks and zero hardcoded quotas
    const zeroDec = await recordNaturalWorkdayPublishingDecision(DB, env, {
      channelId: 'tamanina_space',
      workdayId: 'WD-SOV-ZERO',
      workdayDate: '2026-12-16',
      meetingId: 'CMTG-PUB:tamanina_space:2026-12-16',
      episodeCount: 0,
      topics: [],
      creativeDirectionAr: 'تأجيل النشر اليوم للحفاظ على الجودة',
      rationaleAr: 'قرار سيادي بتأجيل النشر (0 حلقات) دون حصص مفروضة.',
    });
    assert.equal(zeroDec.ok, true);
    assert.equal(zeroDec.episode_count, 0);
    assert.equal(zeroDec.publish_action, 'POSTPONE_ZERO_EPISODES');
    assert.equal(zeroDec.verdict, 'EXECUTED_POSTPONE');
    assert.equal(zeroDec.hardcoded_quota_used, false);
    assert.equal(zeroDec.production_tasks_created.length, 0);

    // 2) Sovereign 2-episode decision converts directly into 2 executable omega_tasks under FOUNDER_STANDING_RELEASE_AUTH
    const twoDec = await recordNaturalWorkdayPublishingDecision(DB, env, {
      channelId: 'tamanina_space',
      workdayId: 'WD-SOV-TWO',
      workdayDate: '2026-12-17',
      meetingId: 'CMTG-PUB:tamanina_space:2026-12-17',
      episodeCount: 2,
      topics: ['سكينة الليل وسورة الضحى', 'جبر الخواطر في القرآن'],
      creativeDirectionAr: 'سرد مصري دافئ مع خط عربي معاصر ومشاهد طبيعة 4K',
      targetDurationSec: 95,
      publishWindowsCairo: ['19:15', '21:30'],
    });
    assert.equal(twoDec.ok, true);
    assert.equal(twoDec.episode_count, 2);
    assert.equal(twoDec.verdict, 'AUTHORIZED_BY_STANDING_RELEASE');
    assert.equal(twoDec.routine_founder_approval_required, false);
    assert.equal(twoDec.hardcoded_quota_used, false);
    assert.equal(twoDec.production_tasks_created.length, 2);

    // Replay is cleanly idempotent (zero duplicate tasks!)
    const replay = await recordNaturalWorkdayPublishingDecision(DB, env, {
      channelId: 'tamanina_space',
      workdayId: 'WD-SOV-TWO',
      workdayDate: '2026-12-17',
      meetingId: 'CMTG-PUB:tamanina_space:2026-12-17',
      episodeCount: 2,
      topics: ['سكينة الليل وسورة الضحى', 'جبر الخواطر في القرآن'],
    });
    assert.equal(replay.deduplicated, true);
    assert.equal(replay.production_tasks_created.length, 0);

    const taskCount = sql.prepare("SELECT COUNT(*) AS n FROM omega_tasks WHERE task_type = 'SOVEREIGN_PRODUCTION_SLOT'").get().n;
    assert.equal(taskCount, 2);

    // 3) releaseEpisodesFromCompletedWorkday honors sovereign_episode_count === 0 cleanly (never forces an episode!)
    const now = new Date().toISOString();
    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES ('founder-live-workday:tamanina_space:2026-12-18', 'founder_live_workday', 'tamanina_space', 'CORR-WD-ZERO', 'COMPLETED', ?, ?, ?)`
    ).run(JSON.stringify({
      workday_id: 'WD-ZERO-18',
      date: '2026-12-18',
      sovereign_episode_count: 0,
      council: { receipt: { response_id: 'RESP-COUNCIL-0', cost_usd: 0, trace_id: 'TRC-0' } },
    }), now, now);
    sql.prepare(
      `INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES ('OMG-TSK-Z1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'CORR-WD-ZERO', ?, '', ?, ?)`
    ).run(JSON.stringify({
      owner_role_id: 'AGT-03',
      task_ar: 'تحليل الجدوى',
      artifact: { text_ar: 'نوصي بتأجيل النشر اليوم', receipt: { response_id: 'RESP-SPEC-0', cost_usd: 0 } },
    }), now, now);

    const relZero = await releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space',
      workdayDate: '2026-12-18',
    });
    assert.equal(relZero.ok, true);
    assert.equal(relZero.status, 'POSTPONED_BY_SOVEREIGN_DECISION');
    assert.equal(relZero.episode_count, 0);
    assert.equal(relZero.released.length, 0);
    assert.ok(relZero.sovereign_decision_id);
  } finally {
    sql.close();
  }
});

test('Batch 2 [Sections 06 & 07] — Intelligence Lab diagnoses real failures & negative transfer (V4/V5 untouched) + selective SYNAPSE v2/FRACTAL wired into episode & daily operational lifecycle', async () => {
  const { sql, DB, env } = await seedInstitutionDb();
  try {
    // 1) Intelligence Lab strictly refuses frozen V4 & active V5 protocols
    const v4Blocked = await diagnoseInstitutionalCognitiveFailures(DB, { campaignId: 'CONF-20261215-V4' });
    assert.equal(v4Blocked.ok, false);
    assert.equal(v4Blocked.code, 'FROZEN_OMEGA11_PROTOCOL_MODIFICATION_FORBIDDEN');
    const v5Blocked = await diagnoseInstitutionalCognitiveFailures(DB, { campaignId: 'CONF-20261215-V5-CONFIRMATORY' });
    assert.equal(v5Blocked.ok, false);
    assert.equal(v5Blocked.code, 'FROZEN_OMEGA11_PROTOCOL_MODIFICATION_FORBIDDEN');

    const now = new Date().toISOString();
    // Seed real operational failures: recurring trace error, QA-blocked episode, and negative-transfer SYNAPSE candidate
    for (let i = 1; i <= 2; i += 1) {
      sql.prepare(
        `INSERT INTO omega_execution_traces
          (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json, actual_model_and_provider_json,
           evidence_references_json, original_decision_json, final_decision_json, intelligence_changed_decision,
           decision_actually_executed, resource_consumption_json, observed_outcome, fallback_reason, active_production_mode,
           provenance_class, channel_id, correlation_id, created_at)
         VALUES (?, 'AGT-04', 'OMEGA-12.0', '["omega_foundation"]', '{}', '[]', '{}', '{}', 0, 0, '{"llm_calls":1,"spend_usd":0}',
                 'FAILED', 'JSON_TRUNCATION_RECURRING', 'LIVE_ADAPTIVE', 'LIVE_PRODUCTION', 'tamanina_space', 'CORR-ERR', ?)`
      ).run(`OMG-TRC-ERR-${i}`, now);
    }
    sql.prepare(
      `INSERT INTO creator_episodes
        (id, channel_id, format, dialect, title_ar, hook_ar, description_ar, script_json, seo_json,
         ypp_score, ypp_verdict, ypp_report_json, publish_status, remediation_count, created_at, updated_at)
       VALUES ('EP-QA-BLK-1', 'tamanina_space', 'short', 'egyptian', 'حلقة محجوبة للجودة', 'هوك اختبار', 'وصف', '{}', '{}',
               55, 'BLOCKED', '{"score":55,"can_auto_publish":false}', 'qa_blocked_needs_fix', 1, ?, ?)`
    ).run(now, now);

    // Seed one VALIDATED SYNAPSE experience + one severe negative-transfer CANDIDATE (unsigned)
    sql.prepare(
      `INSERT INTO omega_synapse_experiences
        (id, channel_scope, source_agent_id, version, status, dedupe_hash, original_experience_json,
         problem_context_ar, supporting_evidence_ids_json, successful_solution_ar, failed_alternatives_json,
         generalizable_principles_json, applicable_conditions_json, limitations_counterexamples_json,
         confidence, uncertainty_ar, compressed_summary_ar, vector_json, invalidation_reason, shadow_mode, correlation_id, created_at, updated_at)
       VALUES
        ('OMG-EXP-GOOD-1', 'tamanina_space', 'AGT-03', 1, 'CANDIDATE', 'hash-good-1',
         '{"negative_transfer_count":0,"avg_transfer_delta_pp":12}',
         'سكريبت حلقة قصيرة احتفاظ هوك سكينة القلب', '["EVD-1"]',
         'ابدأ بسؤال مصري مباشر في أول ثانيتين لرفع الاحتفاظ في حلقات سكينة القلب.', '[]', '[]', '[]', '[]',
         0.88, 'موثق', 'ابدأ بسؤال مصري مباشر في أول ثانيتين لرفع الاحتفاظ.', '{}', '', 0, 'CORR-G1', ?, ?),
        ('OMG-EXP-NEG-1', 'tamanina_space', 'AGT-04', 1, 'CANDIDATE', 'hash-neg-1',
         '{"negative_transfer_count":2,"avg_transfer_delta_pp":-25}',
         'سكريبت حلقة قصيرة احتفاظ هوك سكينة القلب', '["EVD-2"]',
         'نصيحة مضرة تسبب نقل سلبي وتراجع 25 نقطة.', '[]', '[]', '[]', '[]',
         0.40, 'نقل سلبي', 'نصيحة مضرة تسبب نقل سلبي.', '{}', '', 0, 'CORR-N1', ?, ?)`
    ).run(now, now, now, now);

    // 2a) G16 Fail-Closed: unsigned CANDIDATE / negative-transfer experiences MUST NOT inject into live pre_generate!
    const preUnsigned = await runEpisodeLifecycleIntelligenceHook(DB, env, {
      stage: 'pre_generate',
      channelId: 'tamanina_space',
      episodeId: 'EP-HOOK-0',
      taskQueryAr: 'سكريبت حلقة قصيرة احتفاظ هوك سكينة القلب',
      taskDifficulty: 0.7,
      taskUncertainty: 0.7,
    });
    assert.equal(preUnsigned.ok, true);
    assert.equal(preUnsigned.synapse_hints_count, 0);

    // 2b) Cryptographically signed G16 VALIDATED_TRANSFER -> selectively injected by SYNAPSE v2 at high uncertainty, gated out at low uncertainty!
    const fixture = await makeIndependentEvaluationFixture();
    const signedEnv = { ...env, ...fixture.env };
    const principleAr = 'ابدأ بسؤال مصري مباشر في أول ثانيتين لرفع الاحتفاظ في حلقات سكينة القلب';
    const priorCreatedIso = '2025-12-31T00:00:00Z';
    sql.prepare(`UPDATE omega_synapse_experiences SET created_at = ?, updated_at = ? WHERE id = 'OMG-EXP-GOOD-1'`).run(priorCreatedIso, priorCreatedIso);
    sql.prepare(
      `INSERT INTO omega_synapse_transfers
        (id, experience_id, source_agent_id, target_agent_id, source_channel_id, target_channel_id,
         transfer_scope, transferred_principle_ar, correlation_id, created_at, updated_at)
       VALUES ('TRF-SIGNED-1', 'OMG-EXP-GOOD-1', 'AGT-03', 'AGT-04', 'tamanina_space', 'tamanina_space',
               'CROSS_EMPLOYEE', ?, 'CORR-G1', ?, ?)`
    ).run(principleAr, priorCreatedIso, priorCreatedIso);
    const signedRec = await fixture.attest({
      purpose: 'synapse_transfer',
      environment: 'PRODUCTION',
      deployment_sha: signedEnv.CF_PAGES_COMMIT_SHA,
      channel_id: 'tamanina_space',
      subject_agent_id: 'AGT-04',
      source_agent_id: 'AGT-03',
      transfer_id: 'TRF-SIGNED-1',
      previous_experience_id: 'OMG-EXP-GOOD-1',
      principle_sha256: await hashEvidenceText(principleAr),
    });
    const evalTrf = await evaluateTransferredKnowledgeIndependently(DB, signedEnv, {
      channelId: 'tamanina_space',
      transferId: 'TRF-SIGNED-1',
      record: signedRec,
    });
    assert.equal(evalTrf.status, 'VALIDATED_TRANSFER');

    const preHook = await runEpisodeLifecycleIntelligenceHook(DB, signedEnv, {
      stage: 'pre_generate',
      channelId: 'tamanina_space',
      episodeId: 'EP-HOOK-1',
      targetEmployeeId: 'AGT-04',
      taskQueryAr: 'سكريبت حلقة قصيرة احتفاظ هوك سكينة القلب',
      taskDifficulty: 0.7,
      taskUncertainty: 0.7,
    });
    assert.equal(preHook.ok, true);
    assert.equal(preHook.synapse_hints_count, 1);
    assert.deepEqual(preHook.synapse_selected_ids, ['OMG-EXP-GOOD-1']);
    assert.ok(preHook.prompt_hint_ar.includes('SYNAPSE v2'));
    assert.equal(preHook.promptHintAr, preHook.prompt_hint_ar);

    const recRow = sql.prepare('SELECT synapse_playbooks_used FROM omega_live_execution_records WHERE id = ?').get(preHook.execution_record_id);
    assert.equal(recRow.synapse_playbooks_used, 1);
    const trcRow = sql.prepare('SELECT activated_intelligence_modules_json FROM omega_execution_traces WHERE execution_id = ?').get(preHook.trace_id);
    const mods = JSON.parse(trcRow.activated_intelligence_modules_json);
    assert.ok(mods.includes('synapse'));

    // Low-uncertainty selective gate prevents bloat on easy tasks!
    const preEasy = await runEpisodeLifecycleIntelligenceHook(DB, signedEnv, {
      stage: 'pre_generate',
      channelId: 'tamanina_space',
      episodeId: 'EP-HOOK-EASY',
      targetEmployeeId: 'AGT-04',
      taskQueryAr: 'سكريبت حلقة قصيرة احتفاظ هوك سكينة القلب',
      taskDifficulty: 0.1,
      taskUncertainty: 0.1,
    });
    assert.equal(preEasy.synapse_hints_count, 0);

    // 3) Run Episode Lifecycle post_analytics_learning -> preserves ANALYTICS_OBSERVED_NOT_VALIDATED_LEARNING & saves CANDIDATE only!
    const postHook = await runEpisodeLifecycleIntelligenceHook(DB, env, {
      stage: 'post_analytics_learning',
      channelId: 'tamanina_space',
      episodeId: 'EP-HOOK-1',
      youtubeVideoId: 'YT-HOOK-1',
      officialAnalytics: { views: 840, avg_pct_viewed: 74.5, ctr_percent: 6.2, subs_gained: 14 },
    });
    assert.equal(postHook.outcome_status, 'ANALYTICS_OBSERVED_NOT_VALIDATED_LEARNING');
    assert.ok(postHook.synapse_candidate_experience_id);
    const postSyn = sql.prepare('SELECT status FROM omega_synapse_experiences WHERE id = ?').get(postHook.synapse_candidate_experience_id);
    assert.equal(postSyn.status, 'CANDIDATE');

    // 4) Seed verified evidence & run natural daily autonomous operational lifecycle -> triggers Intelligence Lab + FRACTAL + SYNAPSE!
    await recordOmegaEvidence(DB, {
      channelId: 'tamanina_space',
      sourceType: 'youtube_analytics_v2',
      metricName: 'avg_pct_viewed',
      metricValue: 61.5,
      sampleSize: 120,
      provenance: { verified: true },
    });

    const daily = await recoverAutonomousDailyProductionLifecycle(env, {
      channelId: 'tamanina_space',
      triggerSlot: 'batch2_natural_ops_test',
      suppressProactiveTelegram: true,
      recoveryOnly: false,
    });
    assert.equal(daily.ok, true);
    assert.equal(daily.intelligence_lab.status, 'FAILURES_DIAGNOSED_PLAN_GENERATED');
    assert.equal(daily.intelligence_lab.frozen_v4_v5_untouched, true);
    assert.equal(daily.intelligence_lab.additional_spend_usd, 0);
    assert.equal(daily.intelligence_lab.qa_blocked_count, 1);
    assert.ok(daily.intelligence_lab.withdrawn_negative_transfer_ids.includes('OMG-EXP-NEG-1'));
    const withdrawnRow = sql.prepare('SELECT status, invalidation_reason FROM omega_synapse_experiences WHERE id = ?').get('OMG-EXP-NEG-1');
    assert.equal(withdrawnRow.status, 'INVALIDATED');
    assert.equal(withdrawnRow.invalidation_reason, 'NEGATIVE_TRANSFER_WITHDRAWN_BY_INTELLIGENCE_LAB');

    assert.equal(daily.fractal_daily_learning.ok, true);
    assert.equal(daily.fractal_daily_learning.status, 'DAILY_FRACTAL_CHECK_RECORDED');
    assert.equal(daily.synapse_daily_lifecycle.ok, true);
    assert.equal(daily.synapse_daily_lifecycle.transfer_status, 'PENDING_INDEPENDENT_EVAL');
  } finally {
    sql.close();
  }
});
