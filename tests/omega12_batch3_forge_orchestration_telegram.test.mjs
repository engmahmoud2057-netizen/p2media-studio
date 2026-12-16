import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  buildForgeGate2TelegramMessage,
  classifyInFlightOperationalFailure,
  createForgeProposal,
  advanceForgeProposalStage,
  ensureForgeTables,
  recordForgeProductionOutcomeMeasurement,
  recordInFlightToolGapIfJustified,
} from '../functions/_omega-forge-core.js';
import {
  applyFounderLiveRiskDecision,
  buildVerifiedRuntimeIntelligenceSignature,
  ensureLiveActivationTables,
  orchestrateSelectiveLayersExecution,
  runEpisodeLifecycleIntelligenceHook,
} from '../functions/_omega-live-orchestrator.js';
import { emitProactiveInstitutionalAlert } from '../functions/_omega-autonomous-institution.js';
import { resolveHonestExecutionState } from '../functions/api/telegram.js';
import { evaluateForgeDiffAgainstKernel } from '../scripts/check_forge_immutable_kernel.mjs';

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

async function seedDb() {
  const { sql, DB } = makeD1();
  await ensureCreatorTables(DB);
  for (const stmt of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { sql.exec(stmt.sql); } catch { /* additive */ }
  }
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  await ensureForgeTables(DB);

  const now = new Date().toISOString();
  const sha = 'b'.repeat(40);
  sql.prepare(
    `INSERT OR REPLACE INTO creator_channels
      (id, name, handle, youtube_channel_id, niche_ar, character_bible_json, auto_pilot_enabled, subscribers, views_28d, avg_pct_viewed, updated_at)
     VALUES ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'UC_TAM_B3', 'طمأنينة وقرآن', '{}', 1, 1500, 22000, 62.0, ?)`
  ).run(now);
  sql.prepare(`UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global'`).run();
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
  };
  await applyFounderLiveRiskDecision(DB, env, { commitSha: sha });
  return { sql, DB, env, sha };
}

test('Batch 3 [Section 08] — In-Flight Tool Gap Classifier accurately routes 4 remedy classes & NEVER spams Forge on isolated low scores', async () => {
  // 1) NEEDS_BETTER_DATA
  const dataGap = classifyInFlightOperationalFailure({
    stage: 'ingestion',
    error_code: 'OAUTH_TOKEN_EXPIRED',
    error_message: 'YouTube analytics OAuth refresh failed / PENDING_DATA',
  });
  assert.equal(dataGap.remedy_class, 'NEEDS_BETTER_DATA');
  assert.equal(dataGap.should_create_forge_proposal, false);

  // 2) USE_EXISTING_TOOL
  const existingTool = classifyInFlightOperationalFailure({
    stage: 'research',
    error_code: 'YOUTUBE_QUOTA_ERROR',
    error_message: 'Need quota safe youtube playlist uploads reader',
  });
  assert.equal(existingTool.remedy_class, 'USE_EXISTING_TOOL');
  assert.equal(existingTool.matched_existing_tool, 'forge.connectors.youtube_quota_safe');
  assert.equal(existingTool.should_create_forge_proposal, false);

  // 3) STRATEGY_OR_PROMPT_CHANGE — isolated low Vision/YPP score MUST NOT spam Forge proposals!
  const lowScore = classifyInFlightOperationalFailure({
    stage: 'vision_qa',
    error_code: 'LOW_VISION_SCORE',
    error_message: 'Thumbnail scored 72/100 on typography legibility',
    score: 72,
  });
  assert.equal(lowScore.remedy_class, 'STRATEGY_OR_PROMPT_CHANGE');
  assert.equal(lowScore.should_create_forge_proposal, false);

  // 4) NEW_SOFTWARE_INVENTION — real structural missing capability creates deduplicated proposal in D1
  const { sql, DB, env } = await seedDb();
  try {
    // First test post_qa hook with low YPP score -> zero Forge proposals created!
    const qaHook = await runEpisodeLifecycleIntelligenceHook(DB, env, {
      stage: 'post_qa',
      channelId: 'tamanina_space',
      episodeId: 'EP-LOW-YPP-1',
      qaPassed: false,
      yppScore: 71,
    });
    assert.equal(qaHook.ok, true);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM omega_forge_proposals').get().n, 0);

    // Now test genuine structural capability gap -> creates 1 deduplicated GATE1_IDEA_PENDING proposal
    const gap1 = await recordInFlightToolGapIfJustified(DB, env, {
      channelId: 'tamanina_space',
      stage: 'rendering',
      employeeId: 'AGT-15',
      error_code: 'MISSING_CODEC_AV1_HDR_PIPELINE',
      capability_gap: 'Missing deterministic 10-bit HDR AV1 mastering pipeline adapter',
      structural_capability_missing: true,
      evidence_ids: ['RUN-4988001'],
    });
    assert.equal(gap1.ok, true);
    assert.equal(gap1.remedy_class, 'NEW_SOFTWARE_INVENTION');
    assert.equal(gap1.proposal.ok, true);
    assert.equal(gap1.proposal.stage, 'GATE1_IDEA_PENDING');
    assert.equal(gap1.cost_usd, 0);

    // Duplicate in-flight signal for same gap deduplicates cleanly
    const gap2 = await recordInFlightToolGapIfJustified(DB, env, {
      channelId: 'tamanina_space',
      stage: 'rendering',
      employeeId: 'AGT-15',
      error_code: 'MISSING_CODEC_AV1_HDR_PIPELINE',
      structural_capability_missing: true,
    });
    assert.equal(gap2.proposal.deduplicated, true);
    assert.equal(gap2.proposal.proposal_id, gap1.proposal.proposal_id);
  } finally {
    sql.close();
  }
});

test('Batch 3 [Section 09] — Multi-PR Epic Kernel Scope (allows forge/ & studio/ engines, locks arena/religious/kernel) + Gate 2 Milestone Card + Outcome Measurement', async () => {
  // 1) Multi-file engines inside forge/ and studio/ PASS kernel check!
  const allowedEngine = evaluateForgeDiffAgainstKernel([
    'forge/directors/cinematic_3d_engine.py',
    'studio/vfx_pipeline/color_grading.py',
    'studio/vfx_pipeline/audio_master.py',
    'tests/test_omega12_forge_vfx_m1.py',
    'forge/registry.json',
  ], { mode: 'forge_pr' });
  assert.equal(allowedEngine.ok, true);
  assert.equal(allowedEngine.verdict, 'KERNEL_BOUNDARY_PASS');

  // 2) Protected arena V4/V5, religious_content_guard, IMMUTABLE_KERNEL, workflows & tts MUST FAIL CLOSED!
  for (const forbidden of [
    'studio/arena_v5_suite.py',
    'studio/arena_confirmatory_suite.py',
    'studio/religious_content_guard.py',
    'forge/IMMUTABLE_KERNEL.json',
    '.github/workflows/omega12_auto_builder.yml',
    'functions/api/tts.js',
  ]) {
    const blocked = evaluateForgeDiffAgainstKernel(['forge/data_tools/ok.mjs', forbidden], { mode: 'forge_pr' });
    assert.equal(blocked.ok, false, `Expected ${forbidden} to be blocked by IMMUTABLE_KERNEL`);
    assert.equal(blocked.verdict, 'FORGE_IMMUTABLE_KERNEL_VIOLATION');
  }

  // 3) Gate 2 Telegram card includes Multi-PR Epic Milestone in plain Business Arabic (zero raw dev jargon)
  const sha = 'c'.repeat(40);
  const g2 = buildForgeGate2TelegramMessage(
    { id: 'FRG-PRP-EPIC1', title_ar: 'محرك مونتاج متعدد المراحل' },
    {
      prNumber: 42,
      commitSha: sha,
      ciStatus: 'GREEN',
      epicMilestone: { milestone_index: 1, total_milestones: 3, title: 'Core Engine Contracts' },
      reviewerAgentId: 'AGT-14',
      reviewVerdict: 'PASS',
      testProofSummary: 'js_tests=1+arch PASS',
    },
  );
  assert.ok(g2.text.includes('المرحلة 1 من 3'));
  assert.ok(g2.text.includes('تراجع تلقائي عند أي خطأ'));
  assert.ok(!g2.text.includes('js_tests=1+arch'));

  // 4) Outcome Measurement closes CANARY -> PRODUCTION -> LEARNING with CANDIDATE experience at $0.00
  const { sql, DB } = await seedDb();
  try {
    const prp = await createForgeProposal(DB, {
      channelId: 'tamanina_space',
      lab: 'intelligence',
      titleAr: 'حارس الحصص والأقفال',
      summaryAr: 'منع الأقفال العالقة >45 دقيقة',
      proposerEmployeeId: 'AGT-11',
      targetToolId: 'forge.intelligence.provider_quota_guard',
    });
    await advanceForgeProposalStage(DB, prp.proposal_id, 'RESEARCH');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'BRAINSTORMING');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'CRITICISM');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'PROPOSAL');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'GATE1_IDEA_PENDING');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'ISOLATED_DEV');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'EXPERIMENTATION');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'VALIDATION');
    await advanceForgeProposalStage(DB, prp.proposal_id, 'GATE2_MERGE_PENDING', { pr_number: 16, pr_commit_sha: sha });
    await advanceForgeProposalStage(DB, prp.proposal_id, 'CANARY');

    const measured = await recordForgeProductionOutcomeMeasurement(DB, {
      proposalId: prp.proposal_id,
      channelId: 'tamanina_space',
      metricsBefore: { stale_locks: 2 },
      metricsAfter: { stale_locks: 0 },
      verdict: 'VERIFIED_STALE_LOCKS_ELIMINATED',
    });
    assert.equal(measured.ok, true);
    assert.equal(measured.stage, 'LEARNING');
    assert.equal(measured.cost_usd, 0);
    assert.ok(measured.learning_experience_id);
    const syn = sql.prepare('SELECT status FROM omega_synapse_experiences WHERE id = ?').get(measured.learning_experience_id);
    assert.equal(syn.status, 'CANDIDATE');
  } finally {
    sql.close();
  }
});

test('Batch 3 [Sections 10 & 11] — Durable Selective 12-Layer Orchestration (crash recovery without duplicate layers), Honest READ_ONLY/PROPOSED/EXECUTED/VERIFIED Labels, OMEGA 12.0 Footer & Proactive Dedup Alerts', async () => {
  const { sql, DB, env } = await seedDb();
  try {
    // 1) Selective Layer Activation: telegram_read_only runs ONLY 4 layers (NOT all 12!)
    const readLayersRun = [];
    const roRes = await orchestrateSelectiveLayersExecution(DB, env, {
      channelId: 'tamanina_space',
      taskKind: 'telegram_read_only',
      idempotencyKey: 'orch-test-ro-1',
      runLayerFn: async ({ layerId }) => {
        readLayersRun.push(layerId);
        return { ok: true, layer: layerId };
      },
    });
    assert.equal(roRes.ok, true);
    assert.equal(roRes.forced_all_12_layers, false);
    assert.deepEqual(readLayersRun, ['L01', 'L04', 'L08', 'L09']);

    // 2) Crash Recovery: fails on L05 after L01+L02 checkpointed -> resume skips L01+L02 cleanly!
    const crashCalls = [];
    let shouldCrash = true;
    const crashed = await orchestrateSelectiveLayersExecution(DB, env, {
      channelId: 'tamanina_space',
      taskKind: 'scientific_experiment_cycle',
      idempotencyKey: 'orch-test-crash-1',
      runLayerFn: async ({ layerId }) => {
        crashCalls.push(layerId);
        if (layerId === 'L05' && shouldCrash) throw new Error('SIMULATED_EDGE_CRASH');
        return { ok: true, layer: layerId };
      },
    });
    assert.equal(crashed.ok, false);
    assert.equal(crashed.status, 'CHECKPOINTED_FOR_CRASH_RECOVERY');
    assert.deepEqual(crashed.completed_layers, ['L01', 'L02']);

    shouldCrash = false;
    const resumed = await orchestrateSelectiveLayersExecution(DB, env, {
      channelId: 'tamanina_space',
      taskKind: 'scientific_experiment_cycle',
      idempotencyKey: 'orch-test-crash-1',
      runLayerFn: async ({ layerId }) => {
        crashCalls.push(layerId);
        return { ok: true, layer: layerId };
      },
    });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.resumed_from_checkpoint, true);
    assert.deepEqual(resumed.newly_executed_layers, ['L05', 'L08', 'L10']);
    // L01 & L02 ran ONCE total across crash + resume!
    assert.equal(crashCalls.filter((x) => x === 'L01').length, 1);
    assert.equal(crashCalls.filter((x) => x === 'L02').length, 1);

    // 3) Replay after completion is cleanly idempotent (zero re-execution!)
    const replay = await orchestrateSelectiveLayersExecution(DB, env, {
      channelId: 'tamanina_space',
      taskKind: 'scientific_experiment_cycle',
      idempotencyKey: 'orch-test-crash-1',
      runLayerFn: async () => { throw new Error('MUST_NOT_REEXECUTE'); },
    });
    assert.equal(replay.ok, true);
    assert.equal(replay.deduplicated, true);
    assert.equal(replay.status, 'COMPLETED_IDEMPOTENT_REPLAY');

    // 4) Honest Execution State Labels (zero misleading EXECUTED on READ_ONLY or PROPOSED!)
    assert.equal(resolveHonestExecutionState({
      executedTools: [{ tool: 'inspect_production_and_meetings', mode: 'read_live', ok: true }],
      intentMode: 'DIRECT_ANSWER',
    }), 'READ_ONLY');
    assert.equal(resolveHonestExecutionState({
      executedTools: [],
      intentMode: 'PROPOSE',
    }), 'PROPOSED');
    assert.equal(resolveHonestExecutionState({
      executedTools: [{ tool: 'create_durable_executive_task', mode: 'task_create', ok: true, created_task_id: 'OMG-TSK-1' }],
      createdTaskIds: ['OMG-TSK-1'],
      intentMode: 'TASK_CREATED',
    }), 'EXECUTED');
    assert.equal(resolveHonestExecutionState({
      executedTools: [{ tool: 'sync_channel_analytics_live', mode: 'write_safe', ok: true, data: { verified_readback: true } }],
      intentMode: 'EXECUTED',
    }), 'VERIFIED');
    assert.equal(resolveHonestExecutionState({
      fallbackReason: 'GEMINI_HTTP_429',
      executedTools: [],
    }), 'READ_ONLY');
    assert.equal(resolveHonestExecutionState({
      fallbackReason: 'GEMINI_HTTP_429',
      executedTools: [{ tool: 'inspect_production_and_meetings', mode: 'read_live', ok: true }],
    }), 'TOOLS_ONLY_SYNTHESIS_BLOCKED');
    assert.equal(resolveHonestExecutionState({
      failedTaskCreate: true,
      executedTools: [{ tool: 'create_durable_executive_task', mode: 'task_create', ok: false }],
    }), 'BLOCKED');

    // 5) Footer strictly reflects live OMEGA 12.0 (never outdated OMEGA 11.0!)
    const sig = buildVerifiedRuntimeIntelligenceSignature({
      operatingMode: 'LIVE_ADAPTIVE',
      traceId: 'OMG-TRC-LIVE12',
      provenanceClass: 'VERIFIED',
      modelUsed: 'deepseek/deepseek-v4.1-flash:free',
      employeeId: 'AGT-10',
      employeeNameAr: 'طارق',
      channelId: 'tamanina_space',
      channelStatus: 'ACTIVE',
      executionState: 'READ_ONLY',
      modules: ['omega_foundation'],
    });
    assert.ok(sig.includes('OMEGA 12.0'));
    assert.ok(!sig.includes('OMEGA 11.0'));
    assert.ok(sig.includes('| READ_ONLY]'));

    // 6) Proactive Founder Telegram Alerts deduplicate repeats cleanly
    let tgSentCount = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      tgSentCount += 1;
      return Response.json({ ok: true, result: { message_id: 9900 + tgSentCount, chat: { id: 555000111, type: 'private' } } });
    };
    try {
      const alertEnv = {
        ...env,
        P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true',
        CREATOR_TELEGRAM_BOT_TOKEN: '123:test',
        CREATOR_TELEGRAM_CHAT_ID: '555000111',
      };
      const a1 = await emitProactiveInstitutionalAlert(alertEnv, {
        channelId: 'tamanina_space',
        category: 'validated_learning',
        priority: 'HIGH',
        titleAr: 'حكم تجربة علمية ناضجة',
        bodyAr: 'نتيجة ناضجة بعد 72 ساعة',
        evidenceIds: ['OMG-SCI-1'],
      });
      const a2 = await emitProactiveInstitutionalAlert(alertEnv, {
        channelId: 'tamanina_space',
        category: 'validated_learning',
        priority: 'HIGH',
        titleAr: 'حكم تجربة علمية ناضجة',
        bodyAr: 'نتيجة ناضجة بعد 72 ساعة',
        evidenceIds: ['OMG-SCI-1'],
      });
      assert.equal(a1.dispatched?.length, 1);
      assert.equal(a2.skipped_duplicates?.length, 1);
      assert.equal(tgSentCount, 1);
    } finally {
      globalThis.fetch = origFetch;
    }
  } finally {
    sql.close();
  }
});
