import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  getArenaAcceptanceStatus,
  registerAndComposeArenaFractal,
  runArenaDiscoverAndPlan,
  runArenaPairedUnseenTrials,
  runArenaSpecialistStep,
  settleArenaArtifactExperiment,
  stageArenaSynapseTransfer,
  verifyArenaSynapseAndLearningChain,
} from '../functions/_omega-arena-cycle.js';
import { hashEvidenceText, verifyIndependentExecution } from '../functions/_omega-independent-evidence.js';
import { DEEPSEEK_SANDBASE_FREE_MODEL_ID } from '../functions/_omega-dual-intelligence.js';
import { makeIndependentEvaluationFixture } from './helpers/independent-evaluation-fixture.mjs';

function buildIsolatedArenaDb() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE arena_isolation (id INTEGER PRIMARY KEY, purpose TEXT NOT NULL);
    INSERT INTO arena_isolation (id, purpose) VALUES (1, 'p2media-public-arena');
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, auto_pilot_enabled INTEGER, youtube_channel_id TEXT);
    INSERT INTO creator_channels VALUES ('tamanina_space', 1, 'UCoB5AoiEPpWCSI0IWZ9b3IA');
    INSERT INTO creator_channels VALUES ('zozo_crew', 0, 'UCVoin1SjeWKxNMf4RGuq7PA');
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT, decision_json TEXT, live_stats_json TEXT, created_at TEXT);
    CREATE TABLE omega_deepseek_quota_daily (usage_date_utc TEXT PRIMARY KEY, provider TEXT, requests_count INTEGER DEFAULT 0, error_429_count INTEGER DEFAULT 0, updated_at TEXT);
    INSERT INTO omega_deepseek_quota_daily VALUES(date('now','-1 day'),'sandbase',39,0,NULL);
    CREATE TABLE omega_deepseek_quota_reservations (id TEXT PRIMARY KEY, day_key TEXT, status TEXT, created_at TEXT, updated_at TEXT);
  `);
  for (const name of [
    '0010_omega_phase1_foundation',
    '0011_omega_phase2_collective_brain',
    '0012_omega_phase3_creative_evolution',
    '0013_omega_phase4_artificial_scientist',
    '0014_omega_phase5_bounded_recursive',
    '0018_omega_phase10_synapse',
    '0019_omega_phase11_fractal',
    '0020_omega_live_activation',
    '0021_omega_intelligence_proof',
  ]) {
    sql.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  sql.exec(`INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, updated_at)
    VALUES ('global', 1, 0, 1, '2026-12-13T10:00:00Z')`);
  const db = {
    prepare(text) {
      const q = sql.prepare(text);
      const bind = (...args) => ({
        first: async () => q.get(...args) ?? null,
        all: async () => ({ results: q.all(...args) }),
        mutate: () => ({ success: true, meta: { changes: q.run(...args).changes } }),
        run: async () => ({ success: true, meta: { changes: q.run(...args).changes } }),
      });
      return { ...bind(), bind };
    },
    batch: async (stmts) => {
      sql.exec('BEGIN');
      try {
        const res = stmts.map((s) => s.mutate());
        sql.exec('COMMIT');
        return res;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return { sql, db };
}

test('full autonomous Arena cycle: discovery -> decision -> real studio artifact tool -> experiment -> SYNAPSE -> learning chain -> FRACTAL composition + strict negative guards', async () => {
  const { sql: arenaSql, db: arenaDb } = buildIsolatedArenaDb();
  const { sql: prodSql, db: prodDb } = buildIsolatedArenaDb();
  const tmpDir = mkdtempSync(join(tmpdir(), 'p2media-arena-test-'));
  try {
    const arenaEvalKeys = await makeIndependentEvaluationFixture();
    const prodEvalKeys = await makeIndependentEvaluationFixture();
    const sha = 'a'.repeat(40);
    const env = {
      DB: prodDb,
      ARENA_DB: arenaDb,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: arenaEvalKeys.env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK,
      P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK: prodEvalKeys.env.P2MEDIA_LEARNING_EVALUATOR_PUBLIC_JWK,
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
      P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
      SANDBASE_API_KEY: 'test-sandbase-key',
    };

    let callSeq = 0;
    const providerResponses = [
      // 1. AGT-03 Discovery
      JSON.stringify({
        discovery_type: 'production_inefficiency',
        observation_ar: 'نسبة التباين بين الخط العربي والخلفيات الفاتحة تحتاج قياساً موضوعياً قبل النشر.',
        hypothesis_ar: 'استخدام خلفية داكنة #0D131A مع نمط editorial_luxury يرفع نسبة التباين WCAG مقارنة بالخلفية الرمادية الفاتحة #D8DEE4.',
        proposed_metric: 'wcag_contrast_ratio',
        limitations_ar: 'قياس تباين بصري قبل النشر وليس قياس CTR جمهور مباشر.',
      }),
      // 2. AGT-01 Kareem Plan
      JSON.stringify({
        decision_summary_ar: 'تنفيذ تجربة مقارنة تباين حقيقية على مخرجات بصرية 1080x1920 عبر الأداة الفعلية.',
        assignments: [
          { owner_role_id: 'AGT-15', task_ar: 'نفّذ تجربة A/B بصرية حقيقية لقياس تباين WCAG بين الخلفية الفاتحة والداكنة.', reason_ar: 'قياس فعلي على صور 1080x1920', suggested_tool: 'run_artifact_ab_experiment', depends_on: [] },
          { owner_role_id: 'AGT-05', task_ar: 'استخدم نتيجة التجربة لتحديد إعدادات التصميم المعتمدة لقالب طمأنينة.', reason_ar: 'تطبيق النتيجة المقاسة على التصميم', suggested_tool: 'none', depends_on: [1] },
        ],
      }),
      // 3. AGT-15 autonomously selects the real A/B artifact experiment tool
      JSON.stringify({
        tool_request: 'run_artifact_ab_experiment',
        params: {
          question_ar: 'هل الخلفية الداكنة ترفع تباين WCAG للخط العربي مقارنة بخلفية فاتحة؟',
          hypothesis_ar: 'الخلفية الداكنة #0D131A ترفع تباين النص العربي فوق 4.5 على كل العينات.',
          metric: 'wcag_contrast_ratio',
          min_delta: 2.0,
          baseline_params: { graphic_style: 'centered_card', accent_hex: '#D4AF37', bg_hex: '#D8DEE4', highlight_mode: 'glow' },
          challenger_params: { graphic_style: 'editorial_luxury', accent_hex: '#D4AF37', bg_hex: '#0D131A', highlight_mode: 'glow' },
          samples: [
            { headline_ar: 'اطمئن، فما عند الله خير وأبقى' },
            { headline_ar: 'السكينة تبدأ بخطوة صدق مع النفس' },
            { headline_ar: 'اذكر الله في الرخاء يذكرك في الشدة' },
          ],
        },
        continue: true,
      }),
      // 4. AGT-15 interprets the REAL measured artifact output
      'تم تنفيذ تجربة A/B الفعلية على 6 صور 1080x1920 وأثبت القياس الموضوعي تفوق الخلفية الداكنة #0D131A في تباين WCAG مع صفر تداخل في المنطقة الآمنة.',
      // 5..8. Paired unseen trials (2 cases x before/after) for SYNAPSE transfer to AGT-05
      'تصميم مقترح بخلفية رمادية فاتحة بدون فحص تباين WCAG أو المنطقة الآمنة.',
      'تصميم معتمد بخلفية داكنة #0D131A ونمط editorial_luxury وتباين WCAG >= 4.5 ومنطقة آمنة 100%.',
      'بطاقة نصية بخلفية ساطعة قد تخفض وضوح الخط العربي الأبيض.',
      'بطاقة طمأنينة بخلفية داكنة #0D131A وتباين WCAG > 15 والتزام كامل بحدود YouTube Shorts الآمنة.',
      // 9. AGT-05 retrieval-backed application task
      'تم تطبيق الدرس المثبت من SYNAPSE على قالب طمأنينة البصري الجديد بخلفية #0D131A وفحص المنطقة الآمنة.',
      // 10..13. Paired unseen compositional trials (2 cases x before/after) for FRACTAL composition
      'إطار أولي بدون دمج فحص التباين مع فحص المصادر الدينية.',
      'إطار مدمج يجمع تباين WCAG الداكن #0D131A مع التحقق النصي والديني الكامل بدون موسيقى أو كليشيهات.',
      'تصميم عام بدون تحقق مزدوج من المنطقة الآمنة والضوابط الشرعية.',
      'تصميم مركب يحقق المنطقة الآمنة 100% وتباين WCAG > 15 وضوابط طمأنينة الشرعية في تمريرة واحدة.',
    ];

    const fetchImpl = async (url) => {
      const sUrl = String(url);
      if (sUrl.endsWith('/v1/models')) {
        return new Response(JSON.stringify({ data: [{ id: DEEPSEEK_SANDBASE_FREE_MODEL_ID }] }), {
          status: 200, headers: { 'content-type': 'application/json' },
        });
      }
      if (sUrl.includes('/v1/models/')) {
        return new Response(JSON.stringify({
          name: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
          enabled: true,
          model_card: { prompt_token_price: 0, completion_token_price: 0 },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      const idx = callSeq++;
      const text = providerResponses[idx] ?? 'مخرج اختباري افتراضي';
      return new Response(JSON.stringify({
        id: `sb-arena-rcpt-${idx + 1}`,
        model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
        choices: [{ message: { content: text }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 120, completion_tokens: 48, total_tokens: 168, cost: 0 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };

    // STEP 1 & 2: Independent Discovery + Autonomous CEO Plan
    const planned = await runArenaDiscoverAndPlan(env, { logicalDay: 1, cycleId: 'D1-TEST', fetchImpl });
    assert.equal(planned.ok, true, JSON.stringify(planned));
    assert.equal(planned.tasks.length, 2);

    // STEP 3: Specialist autonomously selects tool -> runner executes REAL Python Studio engine -> returns REAL PNG/MP4 measurements
    const t1 = planned.tasks[0];
    const step1 = await runArenaSpecialistStep(env, { taskId: t1.task_id, correlationId: planned.correlation_id, fetchImpl });
    assert.equal(step1.ok, true);
    assert.equal(step1.status, 'PENDING_RUNNER_TOOL');
    assert.equal(step1.tool_request, 'run_artifact_ab_experiment');

    // Execute REAL Studio tool (`studio/arena_tool_executor.py`) on REAL 1080x1920 Chromium/PIL/cv2 renders!
    const rawToolOut = execFileSync('python3', [
      'studio/arena_tool_executor.py',
      '--tool', step1.tool_request,
      '--params-json', JSON.stringify(step1.params),
      '--out-dir', tmpDir,
    ], { encoding: 'utf8' });
    const expResult = JSON.parse(rawToolOut);
    assert.equal(expResult.ok, true);
    assert.equal(expResult.sample_size_per_arm, 3);
    assert.equal(expResult.audience_analytics_fabricated, false);
    assert.ok(expResult.pairs.every(p => /^[a-f0-9]{64}$/.test(p.challenger.composite_png_sha256)));
    assert.ok(expResult.challenger_mean > 10, `Expected high WCAG contrast on dark bg, got ${expResult.challenger_mean}`);

    // Specialist interprets the real measured result
    const step1Done = await runArenaSpecialistStep(env, {
      taskId: t1.task_id, correlationId: planned.correlation_id, toolObservation: expResult, fetchImpl,
    });
    assert.equal(step1Done.ok, true);
    assert.equal(step1Done.status, 'COMPLETED');
    assert.equal(step1Done.artifact.tool_executed, true);

    // STEP 4: Settle Preregistered Experiment & Evidence in Arena D1
    const settledExp = await settleArenaArtifactExperiment(env, {
      proposerAgentId: 'AGT-15',
      questionAr: step1.params.question_ar,
      hypothesisAr: step1.params.hypothesis_ar,
      experimentResult: expResult,
      correlationId: planned.correlation_id,
    });
    assert.equal(settledExp.ok, true, JSON.stringify(settledExp));
    assert.ok(settledExp.evidence_id);

    // STEP 5: SYNAPSE 12-field Experience Compilation + Cross-Employee Transfer + Paired Unseen Trials
    const principleAr = 'اعتمد خلفية #0D131A الداكنة مع نمط editorial_luxury لضمان تباين WCAG >= 4.5 ومنطقة آمنة 100%.';
    const staged = await stageArenaSynapseTransfer(env, {
      sourceAgentId: 'AGT-15',
      targetAgentId: 'AGT-05',
      transferPrincipleAr: principleAr,
      experienceInput: {
        supporting_evidence_ids: [settledExp.evidence_id],
        problem_context_ar: 'تفاوت تباين الخط العربي في إطارات 1080x1920',
        successful_solution_ar: 'استخدام خلفية #0D131A ونمط editorial_luxury',
        uncertainty_ar: 'القياس بصري قبل النشر ولم يُختبر على CTR الجمهور بعد',
        generalizable_principles: [principleAr],
        applicable_conditions: ['تطابق قناة طمأنينة بدون موسيقى أو صور كائنات'],
        limitations_counterexamples: ['لا يغني عن قياس التفاعل الحقيقي بعد النشر'],
      },
      correlationId: planned.correlation_id,
    });
    assert.equal(staged.ok, true, JSON.stringify(staged));
    assert.equal(staged.status, 'PENDING_INDEPENDENT_EVAL');

    // Freeze unseen cases BEFORE running paired trials
    const frozenAt = new Date().toISOString();
    await new Promise(r => setTimeout(r, 15));
    const unseenCases = [
      { prompt_ar: 'اقترح مواصفات إطار بصري لحلقة عن السكينة في الأزمات.' },
      { prompt_ar: 'اقترح مواصفات بطاقة اقتباس عربية قصيرة لليوتيوب شورتس.' },
    ];
    const startedAt = new Date().toISOString();
    const synapseTrials = await runArenaPairedUnseenTrials(env, {
      subjectAgentId: 'AGT-05',
      cases: unseenCases,
      interventionAr: principleAr,
      trialBatchId: 'SYN-UNSEEN-1',
      fetchImpl,
    });
    assert.equal(synapseTrials.ok, true, JSON.stringify(synapseTrials));

    // Independent Evaluator (AGT-11 != AGT-15 source & != AGT-05 target) signs paired outcomes using Arena Ed25519 key
    const evaluatedAt = new Date().toISOString();
    const buildSignedCases = (trials) => trials.map(t => ({
      case_sha256: t.case_sha256,
      before: {
        provider: t.before.provider, model: t.before.model, provider_receipt: t.before.provider_receipt,
        output_sha256: t.before.output_sha256, passed: false, llm_calls: 1, output_tokens: t.before.output_tokens,
      },
      after: {
        provider: t.after.provider, model: t.after.model, provider_receipt: t.after.provider_receipt,
        output_sha256: t.after.output_sha256, passed: true, llm_calls: 1, output_tokens: t.after.output_tokens,
      },
    }));
    const synCasesSigned = buildSignedCases(synapseTrials.trials);
    const synProtectedSha = await hashEvidenceText(synCasesSigned.map(c => c.case_sha256).sort().join('\n'));
    const synReceipt = await arenaEvalKeys.attest({
      purpose: 'synapse_transfer',
      environment: 'PREVIEW',
      deployment_sha: sha,
      channel_id: 'tamanina_space',
      subject_agent_id: 'AGT-05',
      source_agent_id: 'AGT-15',
      evaluator_agent_id: 'AGT-11',
      transfer_id: staged.transfer_id,
      previous_experience_id: staged.experience_id,
      principle_sha256: await hashEvidenceText(principleAr),
      protected_set_sha256: synProtectedSha,
      frozen_at: frozenAt,
      started_at: startedAt,
      evaluated_at: evaluatedAt,
      provider: DEEPSEEK_SANDBASE_FREE_MODEL_ID ? 'sandbase_deepseek_free' : 'sandbase_deepseek_free',
      model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
      resource_ceiling: { llm_calls: 1, max_output_tokens: 512 },
      cases: synCasesSigned,
    });

    // NEGATIVE SECURITY CHECK: Arena PREVIEW receipt MUST FAIL against Production verifier!
    const crossEnvRejected = await verifyIndependentExecution(
      { ...env, P2MEDIA_RUNTIME_ENV: 'production' },
      synReceipt,
      { purpose: 'synapse_transfer', environment: 'PRODUCTION', channel_id: 'tamanina_space' }
    );
    assert.equal(crossEnvRejected, null, 'Arena PREVIEW key/receipt must NEVER validate in PRODUCTION');

    // Verify SYNAPSE transfer & promote to VALIDATED_LESSON
    const synVerified = await verifyArenaSynapseAndLearningChain(env, {
      transferId: staged.transfer_id,
      synapseSignedRecord: synReceipt,
    });
    assert.equal(synVerified.ok, true, JSON.stringify(synVerified));
    assert.equal(synVerified.synapse_eval.status, 'VALIDATED_TRANSFER');
    assert.equal(synVerified.synapse_eval.delta_pp, 100);
    const knowledgeId = synVerified.validated_knowledge.knowledge_id;

    // Target specialist AGT-05 retrieves verified knowledge & completes new application task
    await new Promise(r => setTimeout(r, 25));
    const t2 = planned.tasks[1];
    const step2Done = await runArenaSpecialistStep(env, {
      taskId: t2.task_id,
      correlationId: planned.correlation_id,
      peerOutputs: [{ task: 1, role: 'AGT-15', output: step1Done.artifact.text_ar }],
      retrievedKnowledgeIds: ['untrusted-caller-id'],
      fetchImpl,
    });
    assert.equal(step2Done.ok, true);
    assert.equal(step2Done.status, 'COMPLETED');
    assert.deepEqual(step2Done.artifact.context_delivery.knowledge_ids,[knowledgeId]);

    // Independent learning proof evaluation AFTER task completion -> SUCCESSFUL Learning Proof Chain!
    await new Promise(r => setTimeout(r, 25));
    const lrnEvalAt = new Date().toISOString();
    const lrnReceipt = await arenaEvalKeys.attest({
      purpose: 'learning_transfer',
      environment: 'PREVIEW',
      deployment_sha: sha,
      channel_id: 'tamanina_space',
      subject_agent_id: 'AGT-05',
      evaluator_agent_id: 'AGT-11',
      application_task_id: t2.task_id,
      retrieval_trace_id: step2Done.trace_id,
      validated_knowledge_id: knowledgeId,
      previous_experience_id: staged.experience_id,
      protected_set_sha256: synProtectedSha,
      frozen_at: frozenAt,
      started_at: startedAt,
      evaluated_at: lrnEvalAt,
      provider: 'sandbase_deepseek_free',
      model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
      resource_ceiling: { llm_calls: 1, max_output_tokens: 512 },
      cases: synCasesSigned,
    });
    const lrnEvId = 'LRN-EVAL-D1';
    arenaSql.prepare(`INSERT INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
      VALUES (?, 'tamanina_space', ?, 'omega_independent_heldout_eval', 'paired_delta_pp', 100, 2, ?, 'h', ?, ?)`)
      .run(lrnEvId, planned.correlation_id, JSON.stringify(lrnReceipt), lrnEvalAt, lrnEvalAt);

    const { recordLearningProofChain } = await import('../functions/_omega-live-orchestrator.js');
    const chain = await recordLearningProofChain(arenaDb, {
      env: { ...env, DB: arenaDb, P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true', P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_SYNAPSE: 'true' },
      channelId: 'tamanina_space',
      employeeId: 'AGT-05',
      previousExperienceId: staged.experience_id,
      supportingEvidenceId: settledExp.evidence_id,
      validatedKnowledgeId: knowledgeId,
      laterRetrievalTraceId: step2Done.trace_id,
      newApplicationTaskId: t2.task_id,
      independentEvalEvidenceId: lrnEvId,
      learningStatus: 'SUCCESSFUL',
    });
    assert.equal(chain.ok, true);
    assert.equal(chain.learning_status, 'SUCCESSFUL', JSON.stringify(chain));
    assert.equal(chain.counted_as_intelligence_improvement, true);

    // STEP 6: FRACTAL Atomic Skills + Compositional Unseen Challenge + Verified Improvement + Cryptographic Readback
    const frcAtomic = await registerAndComposeArenaFractal(env, {
      atomicSkills: [
        {
          id: 'FRC-SKL-CONTRAST-D1',
          skillKey: 'tamanina_dark_wcag_contrast',
          titleAr: 'تباين WCAG المرتفع على الخلفية الداكنة',
          domain: 'production_optimization',
          ownerAgentId: 'AGT-15',
          supportingEvidenceIds: [settledExp.evidence_id],
          applicableConditions: ['1080x1920 Arabic Shorts'],
          knownLimitations: ['قياس بصري قبل النشر'],
        },
        {
          id: 'FRC-SKL-SAFEZONE-D1',
          skillKey: 'tamanina_shorts_safe_zone_religious_guard',
          titleAr: 'التزام المنطقة الآمنة وضوابط طمأنينة الشرعية',
          domain: 'production_optimization',
          ownerAgentId: 'AGT-05',
          supportingEvidenceIds: [synVerified.synapse_eval.evidence_id],
          applicableConditions: ['tamanina_space without music or creatures'],
          knownLimitations: ['تتطلب تحققاً نصياً لكل آية'],
        },
      ],
    });
    assert.equal(frcAtomic.ok, true);
    assert.equal(frcAtomic.registered_atomic_skills.length, 2);

    const compKey = 'tamanina_high_contrast_compliant_short_frame';
    const compHyp = 'دمج مهارة التباين الداكن مع مهارة المنطقة الآمنة والضوابط الشرعية يرفع اجتياز البوابات الموضوعية على مهام غير مرئية.';
    const frcFrozenAt = new Date(Date.now() - 3000).toISOString();
    const frcTrials = await runArenaPairedUnseenTrials(env, {
      subjectAgentId: 'AGT-05',
      cases: [
        { prompt_ar: 'صمّم إطار Short جديد غير مرئي عن الصبر مع الالتزام بكل ضوابط طمأنينة.' },
        { prompt_ar: 'صمّم بطاقة ختامية جديدة غير مرئية عن الطمأنينة بدون موسيقى أو كليشيهات.' },
      ],
      interventionAr: compHyp,
      trialBatchId: 'FRC-UNSEEN-1',
      fetchImpl,
    });
    assert.equal(frcTrials.ok, true);

    const frcSignedCases = buildSignedCases(frcTrials.trials);
    const frcProtectedSha = await hashEvidenceText(frcSignedCases.map(c => c.case_sha256).sort().join('\n'));
    const frcStartedAt = new Date(Date.now() - 1000).toISOString();
    const frcEvalAt = new Date().toISOString();
    const frcReceipt = await arenaEvalKeys.attest({
      purpose: 'fractal_composition',
      environment: 'PREVIEW',
      deployment_sha: sha,
      channel_id: 'tamanina_space',
      subject_agent_id: 'AGT-05',
      evaluator_agent_id: 'AGT-13',
      composition_key: compKey,
      unseen_task_set_id: 'arena-unseen-comp-d1',
      component_skills_sha256: await hashEvidenceText(['FRC-SKL-CONTRAST-D1', 'FRC-SKL-SAFEZONE-D1'].sort().join('\n')),
      hypothesis_sha256: await hashEvidenceText(compHyp),
      procedure_sha256: await hashEvidenceText('إطار طمأنينة عالي التباين ومتوافق شرعياً وبصرياً'),
      protected_set_sha256: frcProtectedSha,
      frozen_at: frcFrozenAt,
      started_at: frcStartedAt,
      evaluated_at: frcEvalAt,
      provider: 'sandbase_deepseek_free',
      model: DEEPSEEK_SANDBASE_FREE_MODEL_ID,
      resource_ceiling: { llm_calls: 1, max_output_tokens: 512 },
      cases: frcSignedCases,
    });

    // NEGATIVE CHECK: Unsigned composition MUST still be BLOCKED
    const blockedUnsigned = await registerAndComposeArenaFractal(env, {
      composition: {
        proposerAgentId: 'AGT-05', evaluatorAgentId: 'AGT-13',
        componentSkillIds: ['FRC-SKL-CONTRAST-D1', 'FRC-SKL-SAFEZONE-D1'],
        hypothesisAr: compHyp, newSkillKey: compKey, unseenTaskSetId: 'arena-unseen-comp-d1',
      },
    });
    assert.equal(blockedUnsigned.composition_result.status, 'BLOCKED');

    // POSITIVE CHECK: Cryptographically verified composition settles & reads back live!
    const frcComposed = await registerAndComposeArenaFractal(env, {
      composition: {
        proposerAgentId: 'AGT-05', evaluatorAgentId: 'AGT-13',
        componentSkillIds: ['FRC-SKL-CONTRAST-D1', 'FRC-SKL-SAFEZONE-D1'],
        hypothesisAr: compHyp, capabilitySummaryAr: 'إطار طمأنينة عالي التباين ومتوافق شرعياً وبصرياً',
        newSkillKey: compKey, unseenTaskSetId: 'arena-unseen-comp-d1',
        record: frcReceipt,
      },
    });
    assert.equal(frcComposed.ok, true);
    assert.equal(frcComposed.composition_result.accepted, true, JSON.stringify(frcComposed.composition_result));
    assert.equal(frcComposed.composition_result.delta_pp, 100);
    assert.equal(frcComposed.verified_fractal_skills.length, 1);
    assert.equal(frcComposed.verified_fractal_skills[0].skill_key, compKey);
    assert.equal(frcComposed.verified_fractal_skills[0].procedure_ar, 'إطار طمأنينة عالي التباين ومتوافق شرعياً وبصرياً');

    // FINAL READBACK: Verify complete Arena acceptance status & zero Production mutation!
    const status = await getArenaAcceptanceStatus(env);
    assert.equal(status.ok, true);
    assert.equal(status.counts.discoveries, 1);
    assert.equal(status.counts.tasks_completed, 2);
    assert.equal(status.counts.scientific_experiments_validated, 1);
    assert.equal(status.counts.synapse_transfers_validated, 1);
    assert.equal(status.counts.validated_lessons, 1);
    assert.equal(status.counts.learning_chains_successful, 1);
    assert.equal(status.counts.fractal_compositions_accepted, 1);
    assert.equal(status.counts.fractal_skills_cryptographically_verified, 1);
    assert.equal(prodSql.prepare('SELECT COUNT(*) AS n FROM omega_tasks').get().n, 0, 'Production DB must remain untouched');
  } finally {
    arenaSql.close();
    prodSql.close();
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
