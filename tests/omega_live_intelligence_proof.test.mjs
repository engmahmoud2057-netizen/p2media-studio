import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PROVENANCE_CLASSES,
  VIDEO_LINEAGE_STAGES,
  classifyExecutionProvenance,
  recordIntelligenceExecutionTrace,
  classifyEpisodeOmegaLabel,
  recordVideoIntelligenceLineageStage,
  recordLearningProofChain,
} from '../functions/_omega-live-orchestrator.js';
import {
  EVOLUTION_METRIC_KEYS,
  EVOLUTION_PERIOD_TYPES,
  evaluateEvolutionVerdict,
  recordEvolutionRollup,
  buildEmployeeIntelligenceProfiles,
  buildEvolutionMonitoringDashboardPayload,
  handleFounderIntelligenceProofPrompt,
  runDailyAutomatedAudit,
} from '../functions/_omega-continuous-assurance.js';
import { runProof20TaskComparison } from '../benchmarks/omega_proof_20task_comparison.mjs';

function createProofTestDb() {
  const store = {
    control: { id: 'global', omega_enabled: 0, kill_switch_active: 0, kill_epoch: 0 },
    activation: { id: 'global', operating_mode: 'LIVE_CANARY', canary_channel_id: 'tamanina_space' },
    traces: [],
    videos: new Map(),
    learningChains: [],
    rollups: new Map(),
    skills: [
      { id: 'SKL-NOUR-1', owner_agent_id: 'AGT-04', skill_key: 'narrative_retention', title_ar: 'دمج السرد مع أسئلة الجمهور', node_kind: 'COMPOSED_SKILL', channel_scope: 'tamanina_space', status: 'VALIDATED', supporting_evidence_ids_json: '["EVD-1","EVD-2"]' },
    ],
    compositions: [{ id: 'CMP-1', channel_scope: 'tamanina_space', status: 'VALIDATED_COMPOSITION' }],
    transfers: [{ id: 'TRN-1', source_agent_id: 'AGT-12', target_agent_id: 'AGT-04', target_channel_id: 'tamanina_space', status: 'VALIDATED_TRANSFER' }],
    knowledge: [{ id: 'KNW-1', channel_id: 'tamanina_space', status: 'ACTIVE' }],
    regressions: [],
    traceSnaps: [{ capability_key: 'live_24h_observation', status: 'NOT_EXECUTED' }],
    auditRuns: [],
    auditLogs: [],
  };

  return {
    store,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      const makeRunner = (a = []) => ({
        async first() {
          if (q.includes('FROM omega_control_state')) return { ...store.control };
          if (q.includes('FROM omega_activation_state')) return { ...store.activation };
          if (q.includes('FROM omega_video_intelligence_lineage WHERE episode_id = ?')) return store.videos.get(a[0]) || null;
          if (q.includes('FROM omega_video_intelligence_lineage WHERE channel_id = ?')) {
            const list = [...store.videos.values()].filter((v) => v.channel_id === a[0]);
            return list[list.length - 1] || null;
          }
          if (q.includes('FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = \'VALIDATED\'')) {
            return store.skills.find((s) => s.channel_scope === a[0] && s.status === 'VALIDATED') || null;
          }
          if (q.includes('FROM omega_learning_proof_chains WHERE channel_id = ? AND learning_status = \'SUCCESSFUL\'')) {
            return [...store.learningChains].reverse().find((l) => l.channel_id === a[0] && l.learning_status === 'SUCCESSFUL' && l.counted_as_intelligence_improvement === 1) || null;
          }
          if (q.includes('COUNT(*) AS c FROM omega_fractal_compositions')) return { c: store.compositions.length };
          if (q.includes('COUNT(*) AS c FROM omega_synapse_transfers')) return { c: store.transfers.length };
          if (q.includes('COUNT(*) AS c FROM omega_knowledge')) return { c: store.knowledge.length };
          if (q.includes('COUNT(*) AS c FROM omega_regression_alerts')) return { c: store.regressions.length };
          if (q.includes('COUNT(*) AS c FROM omega_execution_traces')) {
            return { c: store.traces.filter((t) => t.channel_id === a[0] && ['LIVE_OMEGA', 'PARTIAL_OMEGA'].includes(t.provenance_class)).length };
          }
          return null;
        },
        async all() {
          if (q.includes('FROM omega_execution_traces')) {
            return { results: [...store.traces].reverse().filter((t) => t.channel_id === a[0]) };
          }
          if (q.includes('FROM omega_video_intelligence_lineage')) {
            return { results: [...store.videos.values()].filter((v) => v.channel_id === a[0]) };
          }
          if (q.includes('FROM omega_learning_proof_chains')) {
            return { results: store.learningChains.filter((l) => l.channel_id === a[0]) };
          }
          if (q.includes('FROM omega_evolution_rollups WHERE channel_id = ? AND period_type = ?')) {
            const list = [...store.rollups.values()].filter((r) => r.channel_id === a[0] && r.period_type === a[1]).sort((x, y) => y.period_key.localeCompare(x.period_key));
            return { results: list };
          }
          if (q.includes('FROM omega_evolution_rollups WHERE channel_id = ?')) {
            const list = [...store.rollups.values()].filter((r) => r.channel_id === a[0]).sort((x, y) => y.period_key.localeCompare(x.period_key));
            return { results: list };
          }
          if (q.includes('FROM omega_fractal_skill_nodes')) return { results: store.skills.filter((s) => s.channel_scope === a[0]) };
          if (q.includes('FROM omega_synapse_transfers')) return { results: store.transfers.filter((x) => x.target_channel_id === a[0]) };
          if (q.includes('FROM omega_traceability_snapshots')) return { results: store.traceSnaps };
          return { results: [] };
        },
        async run() {
          if (q.startsWith('INSERT INTO omega_execution_traces')) {
            store.traces.push({
              execution_id: a[0], employee_id: a[1], intelligence_architecture_version: a[2],
              activated_intelligence_modules_json: a[3], actual_model_and_provider_json: a[4],
              retrieved_knowledge_ids_json: a[5], applied_skill_ids_json: a[6],
              evidence_references_json: a[7], original_decision_json: a[8], final_decision_json: a[9],
              intelligence_changed_decision: a[10], decision_actually_executed: a[11],
              resource_consumption_json: a[12], observed_outcome: a[13], active_production_mode: a[14],
              fallback_reason: a[15], provenance_class: a[16], channel_id: a[17], meeting_id: a[18],
              episode_id: a[19], correlation_id: a[20], created_at: a[21],
            });
          } else if (q.startsWith('INSERT INTO omega_video_intelligence_lineage')) {
            store.videos.set(a[0], {
              episode_id: a[0], channel_id: a[1], council_meeting_id: a[2], stages_json: a[3],
              youtube_video_id: a[4], youtube_url: a[5], omega_power_label: a[6],
              modules_participated_json: a[7], decisions_changed_count: a[8], updated_at: a[9], created_at: a[10],
            });
          } else if (q.startsWith('INSERT INTO omega_learning_proof_chains')) {
            store.learningChains.push({
              id: a[0], channel_id: a[1], employee_id: a[2], previous_experience_id: a[3],
              supporting_evidence_id: a[4], validated_knowledge_id: a[5], later_retrieval_trace_id: a[6],
              new_application_task_id: a[7], independent_eval_result_json: a[8], learning_status: a[9],
              counted_as_intelligence_improvement: a[10], correlation_id: a[11], created_at: a[12], updated_at: a[13],
            });
          } else if (q.startsWith('INSERT INTO omega_evolution_rollups')) {
            store.rollups.set(`${a[1]}:${a[2]}:${a[3]}`, {
              id: a[0], channel_id: a[1], period_type: a[2], period_key: a[3], metrics_json: a[4],
              benchmark_coverage_pct: a[5], uncertainty_margin_pts: a[6], validated_capability_score: a[7],
              live_execution_coverage_pct: a[8], evolution_verdict: a[9], audit_run_id: a[10], created_at: a[11],
            });
          } else if (q.startsWith('INSERT INTO omega_audit_runs')) {
            store.auditRuns.push({ id: a[0] });
          } else if (q.startsWith('INSERT INTO omega_audit_logs')) {
            store.auditLogs.push({ raw: a });
          }
          return { success: true };
        },
      });
      return {
        bind(...args) { return makeRunner(args); },
        first() { return makeRunner([]).first(); },
        all() { return makeRunner([]).all(); },
        run() { return makeRunner([]).run(); },
      };
    },
  };
}

test('Proof #1: 16-Field Execution Trace distinguishes all 5 provenance classes & proves flag alone is NOT proof', async () => {
  // Feature flag alone / LIVE_CANARY mode with 0 activated modules or unexecuted decision -> NOT_EXECUTED!
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: [], decisionActuallyExecuted: true }), PROVENANCE_CLASSES.NOT_EXECUTED);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: ['omega_foundation', 'synapse', 'fractal'], decisionActuallyExecuted: false }), PROVENANCE_CLASSES.NOT_EXECUTED);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'SHADOW', activatedModules: ['omega_foundation'], decisionActuallyExecuted: false }), PROVENANCE_CLASSES.SHADOW);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: ['omega_foundation'], decisionActuallyExecuted: true }), PROVENANCE_CLASSES.PARTIAL_OMEGA);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: ['omega_foundation', 'synapse', 'fractal'], decisionActuallyExecuted: true }), PROVENANCE_CLASSES.PARTIAL_OMEGA);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: ['omega_foundation', 'synapse', 'fractal'], decisionActuallyExecuted: true, verifiedModelResponse: true }), PROVENANCE_CLASSES.LIVE_OMEGA);
  assert.equal(classifyExecutionProvenance({ activeProductionMode: 'LIVE_CANARY', activatedModules: ['omega_foundation'], decisionActuallyExecuted: true, fallbackReason: 'provider_503' }), PROVENANCE_CLASSES.LEGACY_FALLBACK);

  const db = createProofTestDb();
  const tr = await recordIntelligenceExecutionTrace(db, {
    employeeId: 'AGT-04',
    activatedIntelligenceModules: ['omega_foundation', 'synapse', 'fractal'],
    actualModelAndProvider: { model: 'gemini-3.6-flash', provider: 'gemini', provider_returned: true, response_id: 'fixture-provider-response' },
    retrievedKnowledgeIds: ['KNW-1'],
    appliedSkillIds: ['SKL-NOUR-1'],
    evidenceReferences: ['EVD-1'],
    originalDecision: { hook: 'generic_hook' },
    finalDecision: { hook: 'human_question_2s_hook' },
    decisionActuallyExecuted: true,
    resourceConsumption: { llm_calls: 1, tokens: 850, cpu_ms: 14, spend_usd: 0 },
    observedOutcome: 'VERIFIED_PUBLISHED',
    activeProductionMode: 'LIVE_CANARY',
    channelId: 'tamanina_space',
    episodeId: 'EP-8B0E3E14',
  });
  assert.equal(tr.ok, true);
  assert.equal(tr.provenance_class, 'LIVE_OMEGA');
  assert.equal(tr.intelligence_changed_decision, true);
  assert.equal(tr.flag_alone_proves_usage, false);
});

test('Proof #2: 10-Stage Production-to-Intelligence Video Lineage blocks false OMEGA labeling & traces full lifecycle', async () => {
  assert.equal(VIDEO_LINEAGE_STAGES.length, 10);
  // Bypassed modules must NEVER be labeled OMEGA_POWERED!
  assert.equal(classifyEpisodeOmegaLabel({ script: { provenance_class: 'LEGACY_FALLBACK', modules: [] } }), 'NOT_OMEGA_POWERED_MODULES_BYPASSED');

  const db = createProofTestDb();
  const fullMods = ['omega_foundation', 'synapse', 'fractal'];
  for (const stage of VIDEO_LINEAGE_STAGES) {
    await recordVideoIntelligenceLineageStage(db, {
      episodeId: 'EP-8B0E3E14',
      channelId: 'tamanina_space',
      councilMeetingId: 'CMTG-RPL-1',
      stage,
      executionTraceId: `OMG-TRC-${stage}`,
      provenanceClass: 'LIVE_OMEGA',
      modules: fullMods,
      intelligenceChangedDecision: stage === 'idea' || stage === 'script' || stage === 'direction',
      contributionSummaryAr: `تنفيذ فعلي لمرحلة ${stage}`,
      youtubeVideoId: stage === 'publishing' ? 'YT_CANARY_999' : null,
      youtubeUrl: stage === 'publishing' ? 'https://youtube.com/shorts/YT_CANARY_999' : null,
    });
  }
  const vid = db.store.videos.get('EP-8B0E3E14');
  assert.equal(vid.omega_power_label, 'OMEGA_POWERED_VERIFIED');
  assert.equal(vid.youtube_video_id, 'YT_CANARY_999');
  assert.equal(vid.decisions_changed_count, 3);
  assert.equal(Object.keys(JSON.parse(vid.stages_json)).length, 10);
});

test('Proof #3: 6-Link Daily Learning Proof prevents memory-growth inflation & downgrades unverified PENDING claims', async () => {
  const db = createProofTestDb();
  // Claiming SUCCESSFUL without later retrieval / new application / independent eval -> downgraded to PENDING!
  const fakeSuccess = await recordLearningProofChain(db, {
    channelId: 'tamanina_space', employeeId: 'AGT-04',
    previousExperienceId: 'EXP-1', supportingEvidenceId: 'EVD-1', validatedKnowledgeId: 'KNW-1',
    learningStatus: 'SUCCESSFUL',
  });
  assert.equal(fakeSuccess.learning_status, 'PENDING');
  assert.equal(fakeSuccess.counted_as_intelligence_improvement, false);
  assert.equal(fakeSuccess.memory_growth_counted_as_intelligence, false);

  // Plausible reference IDs and caller scores are still not linked ledger evidence.
  const proven = await recordLearningProofChain(db, {
    channelId: 'tamanina_space', employeeId: 'AGT-04',
    previousExperienceId: 'EXP-1', supportingEvidenceId: 'EVD-1', validatedKnowledgeId: 'KNW-1',
    laterRetrievalTraceId: 'OMG-TRC-100',
    newApplicationTaskId: 'UNFAMILIAR-TASK-42',
    independentEvalResult: { evaluator_agent_id: 'AGT-13', metric_before: 0.58, metric_after: 0.81, passed: true },
    learningStatus: 'SUCCESSFUL',
  });
  assert.equal(proven.learning_status, 'PENDING');
  assert.equal(proven.counted_as_intelligence_improvement, false);
});

test('Proof #4: 12-Metric Multi-Horizon Evolution, 15 Employee Profiles (0 IQ), Dashboard Payload, 23:45 Report & 8 Telegram Prompts', async () => {
  assert.equal(EVOLUTION_METRIC_KEYS.length, 12);
  assert.deepEqual(EVOLUTION_PERIOD_TYPES, ['daily', 'weekly', 'monthly', 'yearly']);

  // Honest evolution verdict allows REGRESSING, STAGNATING, IMPROVING, INSUFFICIENT_EVIDENCE (never forced up!)
  assert.equal(evaluateEvolutionVerdict({ currentScore: 65, previousScore: 72, coveragePct: 90 }), 'REGRESSING');
  assert.equal(evaluateEvolutionVerdict({ currentScore: 72, previousScore: 72, coveragePct: 90, flatWindowsCount: 4 }), 'STAGNATING');
  assert.equal(evaluateEvolutionVerdict({ currentScore: 80, previousScore: 72, coveragePct: 90 }), 'IMPROVING');
  assert.equal(evaluateEvolutionVerdict({ currentScore: null, previousScore: 72, coveragePct: 20 }), 'INSUFFICIENT_EVIDENCE');

  const db = createProofTestDb();
  // Seed real trace, video lineage, learning proof & 2 daily evolution rollups
  await recordIntelligenceExecutionTrace(db, {
    employeeId: 'AGT-04', activatedIntelligenceModules: ['omega_foundation', 'synapse', 'fractal'],
    actualModelAndProvider: { model: 'gemini-3.6-flash', provider: 'gemini', provider_returned: true },
    resourceConsumption: { llm_calls: 1 },
    retrievedKnowledgeIds: ['KNW-1'], appliedSkillIds: ['SKL-NOUR-1'], evidenceReferences: ['EVD-1'],
    originalDecision: { a: 1 }, finalDecision: { a: 2 }, decisionActuallyExecuted: true,
    activeProductionMode: 'LIVE_CANARY', channelId: 'tamanina_space', episodeId: 'EP-8B0E3E14',
  });
  await recordVideoIntelligenceLineageStage(db, {
    episodeId: 'EP-8B0E3E14', channelId: 'tamanina_space', stage: 'publishing',
    executionTraceId: 'OMG-TRC-PUB', provenanceClass: 'LIVE_OMEGA',
    modules: ['omega_foundation', 'synapse', 'fractal'], intelligenceChangedDecision: true,
    youtubeVideoId: 'YT_LIVE_555', youtubeUrl: 'https://youtube.com/shorts/YT_LIVE_555',
  });
  await recordLearningProofChain(db, {
    channelId: 'tamanina_space', employeeId: 'AGT-04',
    previousExperienceId: 'EXP-1', supportingEvidenceId: 'EVD-1', validatedKnowledgeId: 'KNW-1',
    laterRetrievalTraceId: 'OMG-TRC-1', newApplicationTaskId: 'TASK-UNSEEN-9',
    independentEvalResult: { evaluator_agent_id: 'AGT-13', metric_before: 0.60, metric_after: 0.82, passed: true },
    learningStatus: 'SUCCESSFUL',
  });
  await recordEvolutionRollup(db, {
    channelId: 'tamanina_space', periodType: 'daily', periodKey: '2026-12-09',
    metrics: { novel_task_success_rate: 0.72, memory_accuracy: 0.85, learning_efficiency: 0.55 },
    benchmarkCoveragePct: 80, validatedCapabilityScore: 74, liveExecutionCoveragePct: 50,
  });
  await recordEvolutionRollup(db, {
    channelId: 'tamanina_space', periodType: 'daily', periodKey: '2026-12-10',
    metrics: { novel_task_success_rate: 0.82, memory_accuracy: 0.90, learning_efficiency: 0.78 },
    benchmarkCoveragePct: 85, validatedCapabilityScore: 81, liveExecutionCoveragePct: 100,
    previousComparableScore: 74,
  });

  // 15 Employee Profiles (ZERO fictional IQ scores!)
  const profiles = await buildEmployeeIntelligenceProfiles(db, { channelId: 'tamanina_space' });
  assert.equal(profiles.employee_count, 15);
  assert.equal(profiles.fictional_iq_scores_present, false);
  for (const p of profiles.profiles) {
    assert.equal('iq_score' in p, false);
  }
  const nour = profiles.profiles.find((p) => p.employee_id === 'AGT-04');
  assert.equal(nour.validated_skills_count, 0);
  assert.equal(nour.useful_contributions_count, 0, 'a missing response ID is not verified model evidence');

  // Dashboard payload (daily/weekly/monthly/yearly — never invents charts!)
  const dashDaily = await buildEvolutionMonitoringDashboardPayload(db, {}, { channelId: 'tamanina_space', period: 'daily' });
  assert.equal(dashDaily.fictional_iq_scores_present, false);
  assert.equal(dashDaily.invented_chart_values_present, false);
  assert.equal(dashDaily.historical_trend.length, 0);
  assert.equal(dashDaily.latest_validated_capability_score, null);
  assert.equal(dashDaily.live_intelligence_execution_coverage_pct, 0);
  assert.equal(dashDaily.resource_consumption.additional_spend_usd, null);
  const dashYearly = await buildEvolutionMonitoringDashboardPayload(db, {}, { channelId: 'tamanina_space', period: 'yearly' });
  assert.equal(dashYearly.evolution_verdict, 'INSUFFICIENT_EVIDENCE');
  assert.equal(dashYearly.historical_trend.length, 0);

  // Upgraded 23:45 Cairo Daily Report includes live operating proof, modules & changed decisions
  const auditEnv = { P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true' };
  const dailyReport = await runDailyAutomatedAudit(db, auditEnv, { channelId: 'tamanina_space' });
  assert.ok(dailyReport.report_text_ar.includes('التشغيل الحي الفعلي'));
  assert.ok(dailyReport.report_text_ar.includes('الوحدات المشاركة'));
  assert.ok(dailyReport.report_text_ar.includes('قرارات تغيّرت بالذكاء'));

  // All 8 Egyptian Arabic Telegram Intelligence Monitor Prompts (Section 8)
  const prompts8 = [
    ['هل الذكاء الجديد شغال فعلا؟', 'proof:live_intelligence_status_proof'],
    ['وريني دليل إن الفيديو ده اتعمل بذكاء OMEGA.', 'proof:video_omega_proof'],
    ['قارن ذكاء النهارده بامبارح.', 'proof:compare_today_vs_yesterday'],
    ['مين الموظف اللي طور مهارة جديدة؟', 'proof:employee_developed_new_skill'],
    ['إيه الحاجة اللي اتعلمتوها وطبقتوها فعليا؟', 'proof:learned_and_applied_proof'],
    ['هل SYNAPSE وFRACTAL ساهموا في القرارات؟', 'proof:synapse_fractal_contribution_proof'],
    ['هل معدل تعلمكم بيتحسن؟', 'proof:learning_rate_evolution'],
    ['هل فيه قدرات مش شغالة رغم إنها موجودة في الكود؟', 'proof:unused_code_capabilities_audit'],
  ];
  for (const [text, expected] of prompts8) {
    const r = await handleFounderIntelligenceProofPrompt(db, {}, { channelId: 'tamanina_space', userText: text });
    assert.equal(r.matched, true, `Failed to match prompt: ${text}`);
    assert.equal(r.audit_intent, expected);
    assert.equal(r.production_quota_consumed, 0);
    assert.ok(r.reply_ar.length > 20);
  }
});

test('Proof #5: 20-Task Blinded Comparison & SYNAPSE/FRACTAL Ablation Integrity Verification', () => {
  const res = runProof20TaskComparison();
  assert.equal(res.classification, 'OFFLINE_ENGINEERING_VALIDATION_ONLY');
  assert.equal(res.live_ai_capability_measured, false);
  assert.equal(res.blinded_evaluation_enforced, true);
  assert.equal(res.protected_unseen_tasks_count, 20);
  assert.equal(res.integrity_audit.hardcoded_arm_scores_detected, false);
  assert.equal(res.integrity_audit.synthetic_iq_claims_detected, false);
  assert.ok(res.arms.C_complete_omega_synapse_fractal.blinded_composite_score > res.arms.B_omega_through_phase9.blinded_composite_score);
  assert.ok(res.arms.B_omega_through_phase9.blinded_composite_score > res.arms.A_original_p2media.blinded_composite_score);
  assert.equal(res.ablation.synapse_verdict, 'INDEPENDENT_MEASURED_CONTRIBUTION');
  assert.equal(res.ablation.fractal_verdict, 'INDEPENDENT_MEASURED_CONTRIBUTION');
  const jsonPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../benchmarks/omega_proof_20task_comparison_results.json');
  assert.equal(fs.existsSync(jsonPath), true);
});
