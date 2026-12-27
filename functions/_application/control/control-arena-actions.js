/**
 * P2Media Clean Architecture — OMEGA Control Arena & Stress-Test Actions Router (Application)
 * =====================================================================
 */

import {
  auditWorkersAiModels,
} from '../../_omega-workers-ai.js';
import {
  runFinalStressTestPhase,
} from '../../_omega-final-stress-test.js';
import {
  jsonResponse,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  runBidirectionalRouterVerification,
  verifySandBaseSilverQualification,
} from '../../_omega-dual-intelligence.js';
import {
  ARENA_TOOL_CATALOG,
  getArenaAcceptanceStatus,
  getArenaConfirmatoryState,
  listArenaCycleState,
  listArenaPersistentTools,
  diagnosticInputs,
  arenaWeekHistory,
  recordArenaAuditBundle,
  registerAndComposeArenaFractal,
  runArenaAutonomousAdaptation,
  runArenaCausalConditionTrial,
  runArenaDiscoverAndPlan,
  runArenaDiscoverOnly,
  runArenaDistillSynapse,
  runArenaPairedUnseenTrials,
  runArenaPlanFromDiscovery,
  runArenaProposeFractal,
  runArenaSingleUnseenTrial,
  runArenaSpecialistStep,
  settleArenaArtifactExperiment,
  stageArenaSynapseTransfer,
  verifyArenaSynapseAndLearningChain,
} from '../../_omega-arena-cycle.js';

export async function handleOmegaControlArenaAction({ env, body, action }) {
  if (action === 'omega_audit_workers_ai') {
    const res = await auditWorkersAiModels(env, {
      models: Array.isArray(body.models) ? body.models : undefined,
      budgetDb: env.DB,
      arenaDb: env.ARENA_DB || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_status') {
    const res = await getArenaAcceptanceStatus(env);
    return jsonResponse(res.ok ? 200 : 409, { ...res, tool_catalog: ARENA_TOOL_CATALOG });
  }
  if (action === 'arena_cycle_discover_plan') {
    const res = await runArenaDiscoverAndPlan(env, {
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      discovererAgentId: body.discoverer_agent_id || 'AGT-03',
      extraPublicContext: body.extra_public_context || '',
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_discover') {
    const res = await runArenaDiscoverOnly(env, {
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      discovererAgentId: body.discoverer_agent_id || 'AGT-03',
      extraPublicContext: body.extra_public_context || '',
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_week_history') {
    const res = await arenaWeekHistory(env, body.week, body.day);
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_plan') {
    const res = await runArenaPlanFromDiscovery(env, {
      realityWeek: body.reality_week === true,
      discoveryId: body.discovery_id,
      logicalDay: Number(body.logical_day || 1),
      cycleId: body.cycle_id,
      focusEmployees: Array.isArray(body.focus_employees) ? body.focus_employees : [],
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_distill_synapse') {
    const res = await runArenaDistillSynapse(env, {
      sourceAgentId: body.source_agent_id,
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      experimentSummary: body.experiment_summary || '',
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_single_unseen_trial') {
    const res = await runArenaSingleUnseenTrial(env, {
      subjectAgentId: body.subject_agent_id,
      caseIndex: Number(body.case_index || 0),
      promptAr: body.prompt_ar,
      interventionAr: body.intervention_ar || '',
      arm: body.arm || 'before',
      trialBatchId: body.trial_batch_id || '',
      maxOutputTokens: Math.min(4096, Math.max(256, Number(body.max_output_tokens || 4096))),
      jsonMode: body.json_mode !== false,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_causal_condition_trial') {
    const res = await runArenaCausalConditionTrial(env, {
      condition: body.condition || 'A_BASELINE',
      subjectAgentId: body.subject_agent_id || 'AGT-11',
      caseIndex: Number(body.case_index || 0),
      promptAr: body.prompt_ar,
      queryAr: body.query_ar || '',
      trialBatchId: body.trial_batch_id || '',
      rawOriginalExperience: body.raw_original_experience || null,
      skillTexts: Array.isArray(body.skill_texts) ? body.skill_texts : [],
      toolObservations: Array.isArray(body.tool_observations) ? body.tool_observations : [],
      adaptedStrategyAr: body.adapted_strategy_ar || '',
      reusableTools: Array.isArray(body.reusable_tools) ? body.reusable_tools : [],
      allowToolRequest: Boolean(body.allow_tool_request),
      includeCandidateExperiences: body.include_candidate_experiences !== false,
      crossEmployeeOnly: Boolean(body.cross_employee_only),
      maxOutputTokens: Math.min(4096, Math.max(512, Number(body.max_output_tokens || 2048))),
      pinnedWorkersAiModel: String(body.pinned_workers_ai_model || '').trim(),
      pinnedGeminiModel: String(body.pinned_gemini_model || '').trim(),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_confirmatory_state') {
    const res = await getArenaConfirmatoryState(env, { batchId: body.batch_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_autonomous_adapt') {
    const res = await runArenaAutonomousAdaptation(env, {
      employeeId: body.employee_id || 'AGT-11',
      mode: body.mode || 'synapse_adaptation',
      priorFailures: Array.isArray(body.prior_failures) ? body.prior_failures : [],
      currentContext: body.current_context || {},
      correlationId: body.correlation_id || '',
      pinnedWorkersAiModel: String(body.pinned_workers_ai_model || '').trim(),
      pinnedGeminiModel: String(body.pinned_gemini_model || '').trim(),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'verify_sandbase_silver') {
    const res = await verifySandBaseSilverQualification(env, { db: env.DB, arenaDb: env.ARENA_DB });
    await writeOmegaAuditLog(env.DB, {
      actor: 'omega_quota_verifier',
      action: 'SANDBASE_SILVER_QUALIFICATION_VERIFIED',
      channelId: 'tamanina_space',
      correlationId: createCorrelationId('OMG-SB-SLV'),
      outcome: res.silver_qualified ? 'QUALIFIED' : 'UNCONFIRMED',
      detail: res,
    }).catch(() => {});
    return jsonResponse(200, res);
  }
  if (action === 'verify_bidirectional_router') {
    const res = await runBidirectionalRouterVerification(env.DB, env, {
      arenaDb: env.ARENA_DB,
      scenario: String(body.scenario || 'all').trim(),
      preferredGeminiModel: String(body.preferred_gemini_model || '').trim(),
    });
    return jsonResponse(200, res);
  }

  if (action === 'run_final_stress_test') {
    const report = await runFinalStressTestPhase(env, body);
    return jsonResponse(200, report);
  }
  if (action === 'arena_cycle_propose_fractal') {
    const res = await runArenaProposeFractal(env, {
      proposerAgentId: body.proposer_agent_id,
      atomicSkillIds: Array.isArray(body.atomic_skill_ids) ? body.atomic_skill_ids : [],
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_record_audit') {
    const res = await recordArenaAuditBundle(env, {
      action: body.audit_action || 'ARENA_AUDIT_BUNDLE',
      actor: body.actor || 'AGT-11',
      correlationId: body.correlation_id,
      detail: body.detail || {},
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_diagnostic_inputs') {
    const res = await diagnosticInputs(env, body.resume_id);
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_list_persistent_tools') {
    const res = await listArenaPersistentTools(env, { batchId: body.batch_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_list_state') {
    const res = await listArenaCycleState(env, { cycleId: body.cycle_id || '' });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_specialist_step') {
    const res = await runArenaSpecialistStep(env, {
      taskId: body.task_id,
      correlationId: body.correlation_id,
      peerOutputs: Array.isArray(body.peer_outputs) ? body.peer_outputs : [],
      toolObservation: body.tool_observation || null,
      retrievedKnowledgeIds: Array.isArray(body.retrieved_knowledge_ids) ? body.retrieved_knowledge_ids : [],
      nonRecursiveQuran: Boolean(body.non_recursive_quran),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_settle_experiment') {
    const res = await settleArenaArtifactExperiment(env, {
      proposerAgentId: body.proposer_agent_id,
      questionAr: body.question_ar,
      hypothesisAr: body.hypothesis_ar,
      experimentResult: body.experiment_result,
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_paired_trials') {
    const res = await runArenaPairedUnseenTrials(env, {
      subjectAgentId: body.subject_agent_id,
      cases: Array.isArray(body.cases) ? body.cases : [],
      interventionAr: body.intervention_ar || '',
      trialBatchId: body.trial_batch_id || '',
      maxOutputTokens: Math.min(1024, Math.max(128, Number(body.max_output_tokens || 512))),
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_stage_synapse') {
    const res = await stageArenaSynapseTransfer(env, {
      sourceAgentId: body.source_agent_id,
      targetAgentId: body.target_agent_id,
      experienceInput: body.experience_input || {},
      transferPrincipleAr: body.transfer_principle_ar || '',
      correlationId: body.correlation_id,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_verify_synapse_learning') {
    const res = await verifyArenaSynapseAndLearningChain(env, {
      transferId: body.transfer_id,
      synapseSignedRecord: body.synapse_signed_record,
      learningEvalRecord: body.learning_eval_record || null,
      applicationTaskId: body.application_task_id || null,
      retrievalTraceId: body.retrieval_trace_id || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }
  if (action === 'arena_cycle_fractal_compose') {
    const res = await registerAndComposeArenaFractal(env, {
      atomicSkills: Array.isArray(body.atomic_skills) ? body.atomic_skills : [],
      composition: body.composition || null,
    });
    return jsonResponse(res.ok ? 200 : 409, res);
  }

  if (action === 'forge_record_autonomous_learning') {
    const { recordAutonomousLearning, selectSynapseV2AdvisoryHints } = await import("../../_omega-synapse-layer.js");
    const channelId = String(body.channel_id || 'tamanina_space').trim();
    const rec = await recordAutonomousLearning(env.DB, {
      channelId,
      employeeId: String(body.employee_id || 'AGT-03').trim(),
      problemContextAr: String(body.problem_context_ar || ''),
      lessonAr: String(body.lesson_ar || ''),
      evidenceIds: Array.isArray(body.evidence_ids) ? body.evidence_ids : [],
      confidence: body.confidence !== undefined ? Number(body.confidence) : 0.82,
      sourceTraceId: body.source_trace_id || null,
      limitationsAr: String(body.limitations_ar || ''),
      correlationId: String(body.correlation_id || ''),
    });
    const recentRows = (await env.DB.prepare(
      `SELECT id, problem_context_ar, successful_solution_ar, compressed_summary_ar, confidence, original_experience_json
       FROM omega_synapse_experiences WHERE channel_scope = ? ORDER BY created_at DESC LIMIT 12`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const parsedRows = recentRows.map((r) => {
      let orig = {};
      try { orig = JSON.parse(r.original_experience_json || '{}'); } catch {}
      return { ...r, original_experience: orig };
    });
    const synapseV2Proof = selectSynapseV2AdvisoryHints(parsedRows, {
      taskDifficulty: Number(body.task_difficulty ?? 0.75),
      taskUncertainty: Number(body.task_uncertainty ?? 0.72),
      taskQuery: String(body.test_query_ar || body.problem_context_ar || ''),
    });
    const lowUncertaintyGateProof = selectSynapseV2AdvisoryHints(parsedRows, {
      taskDifficulty: 0.2,
      taskUncertainty: 0.2,
      taskQuery: String(body.test_query_ar || body.problem_context_ar || ''),
    });
    return jsonResponse(rec.ok ? 200 : 400, {
      ok: rec.ok,
      recorded: rec,
      synapse_v2_selective_retrieval: synapseV2Proof,
      synapse_v2_low_uncertainty_gate: lowUncertaintyGateProof,
    });
  }
  return null;
}
