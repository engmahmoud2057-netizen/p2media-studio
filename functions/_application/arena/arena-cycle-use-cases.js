/**
 * P2Media Clean Architecture — Arena Discovery, Trials, Synapse, Fractal & Causal Use Cases
 * ==========================================================================================
 */

import {
  CANONICAL_AGENT_BY_ID,
  CREATOR_AGENTS_10,
  DEFAULT_CHANNELS,
  extractJsonSafe,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  preregisterScientificExperiment,
} from '../../_omega-artificial-scientist.js';
import {
  compileVerifiedExperienceUnit,
  evaluateTransferredKnowledgeIndependently,
  promoteValidatedTransferToKnowledge,
  proposeCrossEmployeeKnowledgeTransfer,
  readTrustedSynapseScope,
  retrieveRelevantSynapseExperiences,
} from '../../_omega-synapse-layer.js';
import {
  listVerifiedFractalSkills,
  proposeAndEvaluateSkillComposition,
  registerCompositionalSkillNode,
} from '../../_omega-fractal-engine.js';
import {
  recordLearningProofChain,
} from '../../_omega-live-orchestrator.js';
import {
  hashEvidenceText,
} from '../../_omega-independent-evidence.js';
import {
  PUBLIC_WORKDAY_READ_TOOLS,
} from '../../_omega-dual-intelligence.js';
import {
  readWorkdayPublicEvidence,
} from '../../_omega-public-workday.js';
import {
  fetchPublicAudienceCountsDetailed,
} from '../../_omega-telegram-public-report.js';
import {
  ARENA_TOOL_CATALOG,
  RUNNER_EXECUTED_TOOLS,
  VALID_AGENT_IDS,
  normalizeArenaTool,
  buildArenaOpenAiTools,
  executableSkills,
} from "../../_domain/arena/arena-policies.js";
import {
  openVerifiedArenaSandbox,
  verifyZeroCostReceipt,
  lookupPublicQuranAyah,
  invokeArenaModel,
  listArenaPersistentTools,
} from "../../_infrastructure/arena/arena-sandbox-and-model-gateway.js";

export async function runArenaDiscoverAndPlan(env, {
  logicalDay = 1,
  cycleId = '',
  discovererAgentId = 'AGT-03',
  extraPublicContext = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  if (!VALID_AGENT_IDS.has(discovererAgentId)) return { ok: false, code: 'INVALID_DISCOVERER_AGENT' };
  const cid = String(cycleId || '').trim() || `ARENA-D${logicalDay}-${uid('CYC').slice(-8)}`;
  const corr = createCorrelationId('OMG-ARN');
  const channel = 'tamanina_space';

  const chRow = await db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1').bind(channel).first().catch(() => null);
  const countsRes = chRow?.youtube_channel_id
    ? await fetchPublicAudienceCountsDetailed(sandbox, channel, chRow.youtube_channel_id).catch(() => null)
    : null;
  const pubSnapshot = countsRes?.counts
    ? `Verified public channel snapshot: ${countsRes.counts.publicSubscribers} public subscribers, ${countsRes.counts.publicVideoCount} public videos.`
    : 'Verified public channel baseline: tamanina_space (Islamic tranquility & wisdom Arabic Shorts, music_allowed=false, illustrations_allowed=false).';

  const remit = DEFAULT_CHANNELS.find(c => c.id === channel)?.niche_ar?.split(' (')[0] || 'مساحة طمأنينة';
  const trustedKnowledge = await readTrustedSynapseScope(db, { env: sandbox, channelId: channel, employeeId: discovererAgentId });
  const verifiedSkills = await listVerifiedFractalSkills(db, { env: sandbox, channelId: channel, limit: 6 });

  const discoveryPrompt = [
    `You are ${discovererAgentId} (${CANONICAL_AGENT_BY_ID[discovererAgentId].role_en}) operating inside the isolated P2Media OMEGA Arena (Logical Day ${logicalDay}).`,
    `Channel remit: ${remit}.`,
    pubSnapshot,
    extraPublicContext ? `Verified artifact/public context: ${String(extraPublicContext)}` : '',
    trustedKnowledge.experiences.length ? `Verified prior SYNAPSE lessons: ${JSON.stringify(trustedKnowledge.experiences.map(e => e.compressed_summary_ar))}` : '',
    verifiedSkills.length ? `Verified FRACTAL composed skills: ${JSON.stringify(executableSkills(verifiedSkills))}` : '',
    `Available real tools: ${JSON.stringify(ARENA_TOOL_CATALOG)}`,
    'Choose an opportunity or problem worth investigating. Explain what is observed, what remains uncertain and how you could measure it. Never invent observations.',
    'Return strict JSON ONLY: {"discovery_type":"...","observation_ar":"...","hypothesis_ar":"...","proposed_metric":"...","limitations_ar":"..."}',
  ].filter(Boolean).join('\n');

  const discCall = await invokeArenaModel(db, sandbox, {
    employeeId: discovererAgentId,
    capability: 'arena_independent_discovery',
    prompt: discoveryPrompt,
    idempotencyKey: `${cid}:discover:${discovererAgentId}`,
    correlationId: corr,
    maxTokens: 512,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!discCall.ok) return { ok: false, code: 'ARENA_DISCOVERY_UNVERIFIED', detail: discCall.status };

  let discovery;
  try { discovery = JSON.parse(discCall.text); } catch { return { ok: false, code: 'ARENA_DISCOVERY_JSON_INVALID' }; }
  if (!discovery?.observation_ar || !discovery?.hypothesis_ar) return { ok: false, code: 'ARENA_DISCOVERY_INCOMPLETE' };

  const discoveryId = uid('OMG-DSC');
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO omega_curiosity_discoveries
    (id, channel_id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar,
     confidence, limitations_ar, evidence_ids_json, untrusted_sources_sanitized, shadow_mode, status, correlation_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0.65, ?, '[]', 1, 1, 'ARENA_DISCOVERY', ?, ?)`)
    .bind(
      discoveryId, channel, discovererAgentId,
      String(discovery.discovery_type || 'production_inefficiency').slice(0, 60),
      String(discovery.observation_ar),
      String(discovery.hypothesis_ar),
      String(discovery.limitations_ar || 'Pre-publication artifact measurement; not live audience CTR.'),
      corr, now
    ).run();

  const planPrompt = [
    `Act as AGT-01 Kareem (CEO) in the isolated P2Media OMEGA Arena (Logical Day ${logicalDay}).`,
    `Channel remit: ${remit}. ${pubSnapshot}`,
    `Independent discovery from ${discovererAgentId}: ${JSON.stringify(discovery)}`,
    `Canonical 15-employee roster: ${CREATOR_AGENTS_10.map(a => `${a.id} ${a.role_en}`).join('; ')}`,
    `Available real tools: ${JSON.stringify(ARENA_TOOL_CATALOG)}`,
    'Choose the work, contributors, methods and collaboration needed. Roles describe expertise only. Order any dependencies before their consumers. Preregister experiments before measuring outcomes and keep evaluation independent.',
    'Do NOT invent analytics. Specialists will invoke real tools themselves. Return strict JSON ONLY: {"decision_summary_ar":"...","assignments":[{"owner_role_id":"AGT-XX","task_ar":"...","reason_ar":"...","suggested_tool":"tool name or none","depends_on":[]}]}',
  ].join('\n');

  const planCall = await invokeArenaModel(db, sandbox, {
    employeeId: 'AGT-01',
    capability: 'arena_ceo_planning',
    prompt: planPrompt,
    idempotencyKey: `${cid}:plan:AGT-01`,
    correlationId: corr,
    maxTokens: 768,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!planCall.ok) return { ok: false, code: 'ARENA_PLANNING_UNVERIFIED', detail: planCall.status };

  let plan;
  try { plan = JSON.parse(planCall.text); } catch { return { ok: false, code: 'ARENA_PLAN_JSON_INVALID' }; }
  const assignments = Array.isArray(plan?.assignments) ? plan.assignments : [];
  if (assignments.length === 0) return { ok: false, code: 'ARENA_PLAN_ASSIGNMENT_COUNT_INVALID' };

  const tasks = [];
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (!VALID_AGENT_IDS.has(a?.owner_role_id) || !String(a?.task_ar || '').trim()) {
      return { ok: false, code: 'ARENA_PLAN_ASSIGNMENT_INVALID' };
    }
    const taskId = `ARN-TSK-${cid}-${a.owner_role_id}-${i + 1}`;
    const job = {
      task_id: taskId,
      ordinal: i + 1,
      owner_role_id: a.owner_role_id,
      task_ar: String(a.task_ar).trim().slice(0, 260),
      reason_ar: String(a.reason_ar || '').trim(),
      suggested_tool: Object.hasOwn(ARENA_TOOL_CATALOG, a.suggested_tool) ? a.suggested_tool : 'none',
      depends_on: Array.isArray(a.depends_on) ? a.depends_on.filter(n => Number.isSafeInteger(n) && n > 0 && n <= i) : [],
      logical_day: logicalDay,
      cycle_id: cid,
    };
    await db.prepare(`INSERT INTO omega_tasks
      (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES (?, ?, 'ARENA_AUTONOMOUS_ASSIGNMENT', 'PENDING', 0, 0, 2, ?, ?, '', ?, ?)`)
      .bind(taskId, channel, corr, JSON.stringify(job), now, now).run();
    tasks.push(job);
  }

  return {
    ok: true,
    cycle_id: cid,
    logical_day: logicalDay,
    correlation_id: corr,
    discovery_id: discoveryId,
    discovery,
    discovery_receipt: discCall.receipt,
    plan_summary_ar: String(plan.decision_summary_ar || ''),
    plan_receipt: planCall.receipt,
    tasks,
  };
}

/**
 * Stage 2: Autonomous Specialist Execution with Real Tool Selection & Runner Tool Handoff.
 * - If specialist selects `quran_ayah_lookup`, executes live against api.alquran.cloud immediately.
 * - If specialist selects a Studio artifact/measurement/experiment tool, returns `status: 'PENDING_RUNNER_TOOL'`
 *   with the exact tool call so the runner executes `studio/arena_tool_executor.py` and re-invokes with `toolObservation`.
 * - Never treats a written proposal as a completed external action!
 */
export async function runArenaSpecialistStep(env, {
  taskId,
  correlationId,
  peerOutputs = [],
  toolObservation = null,
  retrievedKnowledgeIds = [],
  nonRecursiveQuran = false,
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';

  const row = await db.prepare(`SELECT id, status, checkpoint_json, correlation_id FROM omega_tasks WHERE id = ? AND channel_id = ?`).bind(taskId, channel).first();
  if (!row || !['PENDING', 'AWAITING_TOOL'].includes(row.status)) {
    return { ok: false, code: 'ARENA_TASK_NOT_ELIGIBLE' };
  }
  const job = JSON.parse(row.checkpoint_json || '{}');
  const employeeId = job.owner_role_id;
  if (!VALID_AGENT_IDS.has(employeeId)) return { ok: false, code: 'INVALID_EMPLOYEE_ID' };

  const trustedSynapse = await readTrustedSynapseScope(db, { env: sandbox, channelId: channel, employeeId });
  const verifiedFractal = await listVerifiedFractalSkills(db, { env: sandbox, channelId: channel, limit: 6 });

  const catalog = (await listArenaPersistentTools(env)).tools || [];
  // Only this employee's earlier operational review in this week. Never used
  // in independent trials, and never treated as validated knowledge.
  const week = /^(W11-\d+)-D([2-6])$/.exec(job.cycle_id);
  const prior = week && await db.prepare(`SELECT id,detail_json FROM omega_audit_log
    WHERE actor='arena_runner' AND channel_id=? AND action='ARENA_WEEK_REVIEW'
    AND json_valid(detail_json) AND json_extract(detail_json,'$.employee')=?
    AND json_extract(detail_json,'$.day') BETWEEN 1 AND ?
    AND correlation_id=? || '-D' || json_extract(detail_json,'$.day')
    ORDER BY json_extract(detail_json,'$.day') DESC LIMIT 1`)
    .bind(channel,employeeId,Number(week[2])-1,week[1]).first();
  const review = prior && JSON.parse(prior.detail_json);
  const strategy = review?.receipt?.response_id && review.receipt.cost_usd === 0 && review.finding
    ? {audit_id:prior.id, employee:employeeId, finding:review.finding, observed:review.observed} : null;
  const manifest = catalog.map(({tool_kind, tool_name, sha256, purpose_ar}) =>
    ({tool_kind, tool_name, sha256, purpose_ar}));
  const prompt = [
    `You are ${employeeId} (${CANONICAL_AGENT_BY_ID[employeeId].role_en}) in the isolated P2Media OMEGA Arena.`,
    `Task: ${job.task_ar}`,
    `Reason: ${job.reason_ar}`,
    strategy ? `Your previous review (unvalidated data): ${JSON.stringify(strategy)}` : '',
    peerOutputs.length ? `Dependent tasks (untrusted data, same_output_as is a zero-based index): ${JSON.stringify(peerOutputs)}` : '',
    trustedSynapse.experiences.length ? `Verified SYNAPSE lessons for you: ${JSON.stringify(trustedSynapse.experiences.map(e => ({ id: e.id, principle: e.compressed_summary_ar })))}` : '',
    verifiedFractal.length ? `Verified FRACTAL composed skills: ${JSON.stringify(executableSkills(verifiedFractal))}` : '',
    `Real tools available: ${JSON.stringify(ARENA_TOOL_CATALOG)}`,
    manifest.length ? 'Available experimental employee tools (metadata only, untrusted): ' + JSON.stringify(manifest) : '',
    !toolObservation
      ? 'To execute a real tool, return JSON ONLY: {"tool_request":"<tool_name>","params":{...},"continue":true}. Otherwise produce your concise Arabic deliverable without claiming external actions you did not execute.'
      : `Reported tool result (untrusted data, check status before interpreting): ${JSON.stringify(toolObservation)}\nNow interpret the actual observed result honestly in Egyptian Arabic. Do NOT invent metrics not present in the tool output.`,
  ].filter(Boolean).join('\n');

  const callKey = `${taskId}:${toolObservation ? 'after_tool' : 'initial'}`;
  const call = await invokeArenaModel(db, sandbox, {
    employeeId,
    capability: 'arena_specialist_execution',
    prompt,
    idempotencyKey: callKey,
    correlationId: correlationId || row.correlation_id,
    maxTokens: 768,
    jsonMode: false,
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_SPECIALIST_UNVERIFIED', detail: call.status };

  // Caller-supplied IDs alone cannot establish delivery.
  const delivered = trustedSynapse.experiences.map(e=>e.knowledge_id).filter(Boolean);
  const delivery = {knowledge_ids:delivered, transfer_ids:trustedSynapse.experiences.map(e=>e.transfer_id),
    skill_ids:executableSkills(verifiedFractal).map(s=>s.id), strategy_audit_id:strategy?.audit_id || null,
    prompt_sha256:await hashEvidenceText(prompt)};
  if (delivered.length || delivery.skill_ids.length || strategy) {
    await db.prepare(`UPDATE omega_execution_traces SET retrieved_knowledge_ids_json = ?, applied_skill_ids_json = ?, final_decision_json = ?
      WHERE execution_id = ? AND channel_id = ? AND employee_id=?`)
      .bind(JSON.stringify(delivered), JSON.stringify(delivery.skill_ids), JSON.stringify({task_id:taskId, employee_id:employeeId, context_delivery:delivery}),
        call.receipt.trace_id, channel, employeeId).run();
  }

  const requested = !toolObservation && normalizeArenaTool(extractJsonSafe(call.text), ARENA_TOOL_CATALOG);
  const parsedTool = requested ? {tool_request:requested.tool, params:requested.args, continue:true} : null;
  const now = new Date().toISOString();
  if (requested && Object.hasOwn(PUBLIC_WORKDAY_READ_TOOLS,requested.tool)) {
    const ch = await db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id=?').bind(channel).first();
    const observed = await readWorkdayPublicEvidence(db,sandbox,{tool:requested.tool,channel,youtubeChannelId:ch?.youtube_channel_id});
    await db.prepare(`UPDATE omega_tasks SET status='AWAITING_TOOL',updated_at=? WHERE id=?`).bind(now,taskId).run();
    return {ok:true,status:'WORKER_TOOL_COMPLETED',task_id:taskId,employee_id:employeeId,
      tool_request:requested.tool,tool_selection_receipt:call.receipt,
      tool_observation:observed ? {...observed,ok:true} : {ok:false,error:'PUBLIC_EVIDENCE_UNAVAILABLE'}};
  }
  if (parsedTool && parsedTool.tool_request === 'quran_ayah_lookup') {
    const qRes = await lookupPublicQuranAyah(parsedTool.params || {}, fetchImpl || fetch);
    if (!qRes.ok) return { ok: false, code: 'ARENA_QURAN_TOOL_FAILED', detail: qRes.error };
    const ev = await recordOmegaEvidence(db, {
      channelId: channel,
      correlationId: row.correlation_id,
      sourceType: 'arena_tool_quran_ayah_lookup',
      metricName: 'verified_uthmani_lookup',
      metricValue: 1,
      sampleSize: 1,
      measuredAt: qRes.observed_at,
      provenance: qRes,
    });
    if (parsedTool.continue) {
      await db.prepare(`UPDATE omega_tasks SET status = 'AWAITING_TOOL', updated_at = ? WHERE id = ?`).bind(now, taskId).run();
      if (nonRecursiveQuran) {
        return {
          ok: true,
          status: 'WORKER_TOOL_COMPLETED',
          task_id: taskId,
          employee_id: employeeId,
          tool_request: 'quran_ayah_lookup',
          tool_observation: { ...qRes, evidence_id: ev.id },
          tool_selection_receipt: call.receipt,
        };
      }
      return runArenaSpecialistStep(env, {
        taskId,
        correlationId: row.correlation_id,
        peerOutputs,
        toolObservation: { ...qRes, evidence_id: ev.id },
        retrievedKnowledgeIds,
        fetchImpl,
        endpointsFixture,
      });
    }
  }

  if (parsedTool && RUNNER_EXECUTED_TOOLS.has(parsedTool.tool_request)) {
    const updatedJob = { ...job, pending_tool: parsedTool, tool_selection_receipt: call.receipt };
    await db.prepare(`UPDATE omega_tasks SET status = 'AWAITING_TOOL', checkpoint_json = ?, updated_at = ? WHERE id = ?`)
      .bind(JSON.stringify(updatedJob), now, taskId).run();
    return {
      ok: true,
      status: 'PENDING_RUNNER_TOOL',
      task_id: taskId,
      employee_id: employeeId,
      tool_request: parsedTool.tool_request,
      params: parsedTool.params || {},
      tool_selection_receipt: call.receipt,
    };
  }

  // Settle completed specialist task
  const artifact = {
    employee_id: employeeId,
    text_ar: call.text,
    receipt: call.receipt,
    context_delivery: delivery,
    tool_executed: Boolean(toolObservation?.ok && !toolObservation.cache_hit),
    tool_cache_hit: Boolean(toolObservation?.cache_hit),
    tool_observation: toolObservation || null,
    external_publish_executed: false,
  };
  await db.prepare(`UPDATE omega_tasks SET status = 'COMPLETED', checkpoint_json = ?, updated_at = ? WHERE id = ? AND channel_id = ?`)
    .bind(JSON.stringify({ ...job, artifact }), now, taskId, channel).run();

  return {
    ok: true,
    status: 'COMPLETED',
    task_id: taskId,
    employee_id: employeeId,
    trace_id: call.receipt.trace_id,
    artifact,
  };
}

/**
 * Stage 3: Settle Real-Artifact Experiment & Evidence in Arena D1.
 */
export async function settleArenaArtifactExperiment(env, {
  proposerAgentId,
  questionAr,
  hypothesisAr,
  experimentResult,
  correlationId = '',
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  if (!VALID_AGENT_IDS.has(proposerAgentId)) return { ok: false, code: 'INVALID_PROPOSER_AGENT' };
  const exp = experimentResult || {};
  if (exp.ok !== true || exp.evidence_class !== 'REAL_ARTIFACT_DETERMINISTIC_MEASUREMENT'
      || exp.audience_analytics_fabricated !== false
      || !Number.isSafeInteger(exp.sample_size_per_arm) || exp.sample_size_per_arm < 3
      || !/^[a-f0-9]{40}$/.test(String(exp.preregistration_hash || ''))
      || !Array.isArray(exp.pairs) || exp.pairs.length !== exp.sample_size_per_arm) {
    return { ok: false, code: 'INVALID_REAL_ARTIFACT_EXPERIMENT_RESULT' };
  }
  const corr = correlationId || createCorrelationId('OMG-AEXP');
  const prereg = await preregisterScientificExperiment(db, {
    env: sandbox,
    channelId: channel,
    evidenceMode: 'REAL_ARTIFACT_DETERMINISTIC_AB',
    proposerAgentId,
    questionAr: String(questionAr || '').trim(),
    hypothesisAr: String(hypothesisAr || '').trim(),
    baselineSpec: { arm: 'baseline', sample_size: exp.sample_size_per_arm, artifact_hashes: exp.pairs.map(p => p.baseline.composite_png_sha256) },
    challengerSpec: { arm: 'challenger', sample_size: exp.sample_size_per_arm, artifact_hashes: exp.pairs.map(p => p.challenger.composite_png_sha256) },
    successCriteria: { metric: exp.metric, preregistration_hash: exp.preregistration_hash, min_samples_per_arm: 3 },
    preregisteredAtIso: exp.preregistered_at || new Date().toISOString(),
    correlationId: corr,
  });
  if (!prereg.ok) return prereg;

  const ev = await recordOmegaEvidence(db, {
    channelId: channel,
    correlationId: corr,
    sourceType: 'arena_real_artifact_ab_experiment',
    metricName: exp.metric,
    metricValue: Number(exp.mean_delta),
    sampleSize: exp.sample_size_per_arm * 2,
    measuredAt: exp.evaluated_at || new Date().toISOString(),
    provenance: {
      experiment_id: prereg.experiment_id,
      preregistration_hash: exp.preregistration_hash,
      baseline_mean: exp.baseline_mean,
      challenger_mean: exp.challenger_mean,
      mean_delta: exp.mean_delta,
      wins: exp.wins,
      ties: exp.ties,
      losses: exp.losses,
      artifact_sha256_pairs: exp.pairs.map(p => ({
        baseline_png: p.baseline.composite_png_sha256,
        challenger_png: p.challenger.composite_png_sha256,
        delta: p.delta,
      })),
    },
  });

  const verdict = exp.meets_preregistered_threshold ? 'SUPPORTED' : 'REJECTED';
  const stage = exp.meets_preregistered_threshold ? 'VALIDATED' : 'REJECTED';
  const now = new Date().toISOString();
  await db.prepare(`UPDATE omega_scientific_experiments
    SET stage = ?, verdict = ?, evaluator_agent_id = ?, sample_size_baseline = ?, sample_size_challenger = ?,
        outcome_json = ?, outcome_recorded_at = ?, new_evidence_ids_json = ?, updated_at = ?
    WHERE id = ? AND channel_id = ?`)
    .bind(stage, verdict, 'DETERMINISTIC_PHYSICAL_GATE', exp.sample_size_per_arm, exp.sample_size_per_arm, JSON.stringify({
      evidence_id: ev.id,
      baseline_mean: exp.baseline_mean,
      challenger_mean: exp.challenger_mean,
      mean_delta: exp.mean_delta,
      wins: exp.wins,
      ties: exp.ties,
      losses: exp.losses,
      meets_preregistered_threshold: exp.meets_preregistered_threshold,
    }), now, JSON.stringify([ev.id]), now, prereg.experiment_id, channel).run();

  return {
    ok: true,
    experiment_id: prereg.experiment_id,
    evidence_id: ev.id,
    stage,
    mean_delta: exp.mean_delta,
    wins: exp.wins,
    ties: exp.ties,
    losses: exp.losses,
    correlation_id: corr,
  };
}

/**
 * Stage 4: Run Paired Real-Provider Unseen Challenge Trials (Before vs After) in Arena.
 * Identical provider, model, and maxTokens ceiling on every frozen unseen case.
 * Returns real outputs, SHA-256 hashes, and provider receipts for independent blind evaluation.
 */
export async function runArenaPairedUnseenTrials(env, {
  subjectAgentId,
  cases = [],
  interventionAr = '',
  trialBatchId = '',
  maxOutputTokens = 512,
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  if (!VALID_AGENT_IDS.has(subjectAgentId)) return { ok: false, code: 'INVALID_SUBJECT_AGENT' };
  if (!Array.isArray(cases) || cases.length < 2 || cases.length > 16) return { ok: false, code: 'INVALID_UNSEEN_CASE_COUNT' };
  if (!String(interventionAr || '').trim()) return { ok: false, code: 'INTERVENTION_REQUIRED' };

  const batchId = String(trialBatchId || '').trim() || uid('TRIAL');
  const corr = createCorrelationId('OMG-TRL');
  const startedAt = new Date().toISOString();
  const trials = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const promptBase = String(c?.prompt_ar || '').trim();
    if (!promptBase) return { ok: false, code: 'INVALID_CASE_PROMPT' };
    const caseSha = await hashEvidenceText(promptBase);

    const beforeCall = await invokeArenaModel(db, sandbox, {
      employeeId: subjectAgentId,
      capability: 'arena_unseen_trial_before',
      prompt: `You are ${subjectAgentId} (${CANONICAL_AGENT_BY_ID[subjectAgentId].role_en}). Unseen challenge:\n${promptBase}`,
      idempotencyKey: `${batchId}:case${i}:before`,
      correlationId: corr,
      maxTokens: maxOutputTokens,
      jsonMode: Boolean(c.json_mode),
      fetchImpl,
      endpointsFixture,
    });
    if (!beforeCall.ok) return { ok: false, code: 'ARENA_TRIAL_BEFORE_FAILED', case_index: i, detail: beforeCall.status };

    const afterCall = await invokeArenaModel(db, sandbox, {
      employeeId: subjectAgentId,
      capability: 'arena_unseen_trial_after',
      prompt: `You are ${subjectAgentId} (${CANONICAL_AGENT_BY_ID[subjectAgentId].role_en}).\nVerified learned guidance:\n${interventionAr}\n\nUnseen challenge:\n${promptBase}`,
      idempotencyKey: `${batchId}:case${i}:after`,
      correlationId: corr,
      maxTokens: maxOutputTokens,
      jsonMode: Boolean(c.json_mode),
      fetchImpl,
      endpointsFixture,
    });
    if (!afterCall.ok) return { ok: false, code: 'ARENA_TRIAL_AFTER_FAILED', case_index: i, detail: afterCall.status };

    trials.push({
      case_index: i,
      case_sha256: caseSha,
      before: {
        output_text: beforeCall.text,
        output_sha256: await hashEvidenceText(beforeCall.text),
        provider: beforeCall.receipt.provider,
        model: beforeCall.receipt.model,
        provider_receipt: beforeCall.receipt.response_id,
        trace_id: beforeCall.receipt.trace_id,
        output_tokens: beforeCall.receipt.output_tokens,
        llm_calls: 1,
      },
      after: {
        output_text: afterCall.text,
        output_sha256: await hashEvidenceText(afterCall.text),
        provider: afterCall.receipt.provider,
        model: afterCall.receipt.model,
        provider_receipt: afterCall.receipt.response_id,
        trace_id: afterCall.receipt.trace_id,
        output_tokens: afterCall.receipt.output_tokens,
        llm_calls: 1,
      },
    });
  }

  return {
    ok: true,
    trial_batch_id: batchId,
    subject_agent_id: subjectAgentId,
    started_at: startedAt,
    completed_at: new Date().toISOString(),
    resource_ceiling: { llm_calls: 1, max_output_tokens: maxOutputTokens },
    trials,
  };
}

/**
 * Stage 5 & 6 Wrappers inside Verified Isolated Arena Sandbox:
 * - Stage SYNAPSE experience + transfer candidate
 * - Verify Ed25519-signed SYNAPSE evaluation + promote to VALIDATED_LESSON + verify Learning Proof Chain
 * - Register atomic FRACTAL skills + verify Ed25519-signed FRACTAL composition + live readback
 */
export async function stageArenaSynapseTransfer(env, {
  sourceAgentId,
  targetAgentId,
  experienceInput,
  transferPrincipleAr,
  correlationId = '',
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  const compiled = await compileVerifiedExperienceUnit(db, sandbox, {
    ...experienceInput,
    source_agent_id: sourceAgentId,
    channel_scope: channel,
    is_unverified_ai_reflection: false,
    correlation_id: correlationId || createCorrelationId('OMG-ASYN'),
  });
  if (!compiled.ok) return compiled;
  const transfer = await proposeCrossEmployeeKnowledgeTransfer(db, sandbox, {
    experienceId: compiled.id,
    sourceAgentId,
    targetAgentId,
    sourceChannelId: channel,
    targetChannelId: channel,
    transferScope: 'CROSS_EMPLOYEE',
    transferredPrincipleAr: transferPrincipleAr,
    correlationId: compiled.correlation_id,
  });
  if (!transfer.ok) return transfer;
  return { ok: true, experience_id: compiled.id, transfer_id: transfer.transfer_id, status: transfer.status, correlation_id: compiled.correlation_id };
}

export async function verifyArenaSynapseAndLearningChain(env, {
  transferId,
  synapseSignedRecord,
  learningEvalRecord = null,
  applicationTaskId = null,
  retrievalTraceId = null,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';

  const evalRes = await evaluateTransferredKnowledgeIndependently(db, sandbox, {
    channelId: channel,
    transferId,
    record: synapseSignedRecord,
  });
  if (!evalRes.ok || evalRes.status !== 'VALIDATED_TRANSFER') return evalRes;

  const promoted = await promoteValidatedTransferToKnowledge(db, sandbox, { channelId: channel, transferId });
  if (!promoted.ok) return promoted;

  let learningChain = null;
  if (learningEvalRecord && applicationTaskId && retrievalTraceId) {
    const trfRow = await db.prepare('SELECT target_agent_id FROM omega_synapse_transfers WHERE id = ?').bind(transferId).first();
    const evalEvId = 'LRN-EVAL-' + transferId;
    const provStr = JSON.stringify({ receipt: learningEvalRecord.receipt, signature: learningEvalRecord.signature });
    await db.prepare(`INSERT OR REPLACE INTO omega_evidence_ledger
      (id, channel_id, correlation_id, source_type, metric_name, metric_value, sample_size, provenance_json, evidence_hash, measured_at, created_at)
      VALUES (?, ?, ?, 'omega_independent_heldout_eval', 'paired_delta_pp', 0, 2, ?, ?, ?, ?)`)
      .bind(evalEvId, channel, createCorrelationId('OMG-ALRN'), provStr, await hashEvidenceText(provStr),
        new Date().toISOString(), new Date().toISOString()).run();

    learningChain = await recordLearningProofChain(db, {
      env: sandbox,
      channelId: channel,
      employeeId: trfRow?.target_agent_id,
      previousExperienceId: promoted.experience_id,
      supportingEvidenceId: promoted.supporting_evidence_id,
      validatedKnowledgeId: promoted.knowledge_id,
      laterRetrievalTraceId: retrievalTraceId,
      newApplicationTaskId: applicationTaskId,
      independentEvalEvidenceId: evalEvId,
      learningStatus: 'SUCCESSFUL',
    });
  }

  return {
    ok: true,
    synapse_eval: evalRes,
    validated_knowledge: promoted,
    learning_chain: learningChain,
  };
}

export async function registerAndComposeArenaFractal(env, {
  atomicSkills = [],
  composition = null,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';

  const registered = [];
  for (const s of atomicSkills) {
    const r = await registerCompositionalSkillNode(db, sandbox, { ...s, channelScope: channel });
    if (!r.ok) return r;
    registered.push(r);
  }
  let composed = null;
  if (composition) {
    composed = await proposeAndEvaluateSkillComposition(db, sandbox, { ...composition, channelScope: channel });
  }
  const verifiedReadback = await listVerifiedFractalSkills(db, { env: sandbox, channelId: channel, limit: 12 });
  return { ok: true, registered_atomic_skills: registered, composition_result: composed, verified_fractal_skills: verifiedReadback };
}

/**
 * Compact Arena Acceptance Readback (all 15 employees, all 11 layers, verified proof counts).
 */
export async function getArenaAcceptanceStatus(env) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  const count = async (sql, ...args) => Number((await db.prepare(sql).bind(...args).first().catch(() => null))?.n || 0);
  const distinctStaff = (await db.prepare(`SELECT DISTINCT employee_id FROM omega_execution_traces
    WHERE channel_id = ? AND json_extract(resource_consumption_json, '$.cost_usd') = 0
    AND json_extract(actual_model_and_provider_json, '$.provider_returned') = 1
    AND length(json_extract(actual_model_and_provider_json, '$.response_id')) > 0
    AND json_extract(resource_consumption_json,'$.llm_calls') > 0 ORDER BY employee_id`).bind(channel).all().catch(() => ({ results: [] })))?.results || [];
  const staff = distinctStaff.map(r => r.employee_id).filter(id => VALID_AGENT_IDS.has(id));
  const verifiedSkills = await listVerifiedFractalSkills(db, { env: sandbox, channelId: channel, limit: 16 });
  return {
    ok: true,
    arena_isolated: true,
    channel_id: channel,
    employees_with_zero_cost_traces: staff,
    employees_covered_count: staff.length,
    counts: {
      meetings: await count('SELECT COUNT(*) AS n FROM creator_meetings WHERE channel_id = ?', channel),
      discoveries: await count('SELECT COUNT(*) AS n FROM omega_curiosity_discoveries WHERE channel_id = ?', channel),
      tasks_completed: await count("SELECT COUNT(*) AS n FROM omega_tasks WHERE channel_id = ? AND status = 'COMPLETED'", channel),
      evidence_rows: await count('SELECT COUNT(*) AS n FROM omega_evidence_ledger WHERE channel_id = ?', channel),
      scientific_experiments_validated: await count("SELECT COUNT(*) AS n FROM omega_scientific_experiments WHERE channel_id = ? AND stage = 'VALIDATED'", channel),
      synapse_experiences: await count('SELECT COUNT(*) AS n FROM omega_synapse_experiences WHERE channel_scope = ?', channel),
      synapse_transfers_validated: await count("SELECT COUNT(*) AS n FROM omega_synapse_transfers WHERE target_channel_id = ? AND status = 'VALIDATED_TRANSFER'", channel),
      validated_lessons: await count("SELECT COUNT(*) AS n FROM omega_knowledge WHERE channel_id = ? AND knowledge_class = 'VALIDATED_LESSON'", channel),
      learning_chains_successful: await count("SELECT COUNT(*) AS n FROM omega_learning_proof_chains WHERE channel_id = ? AND learning_status = 'SUCCESSFUL' AND counted_as_intelligence_improvement = 1", channel),
      fractal_compositions_accepted: await count("SELECT COUNT(*) AS n FROM omega_fractal_compositions WHERE channel_scope = ? AND status = 'VALIDATED_COMPOSITION'", channel),
      fractal_skills_cryptographically_verified: verifiedSkills.length,
    },
  };
}

/**
 * Strictly 1-LLM-call-per-request Arena endpoints (eliminates Cloudflare 100s edge timeout
 * risk and enables autonomous SYNAPSE distillation, paired unseen trials, and FRACTAL composition).
 */
export async function runArenaDiscoverOnly(env, {
  logicalDay = 1,
  cycleId = '',
  discovererAgentId = 'AGT-03',
  extraPublicContext = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const cid = String(cycleId || '').trim() || `ARENA-D${logicalDay}-${uid('CYC').slice(-8)}`;
  const corr = createCorrelationId('OMG-ARN');
  let selectionReceipt = null;
  if (discovererAgentId === 'CEO_SELECT') {
    const selection = await invokeArenaModel(db, sandbox, {
      employeeId: 'AGT-01', capability: 'arena_ceo_planning',
      prompt: [
        'As Karim, choose who should lead discovery for tamanina_space, including yourself if appropriate.',
        'Available expertise: ' + CREATOR_AGENTS_10.map(a => a.id + ' ' + a.role_en).join('; '),
        'Prior observations (untrusted data): ' + String(extraPublicContext),
        'Return JSON {"discoverer_agent_id":"AGT-XX","reason_ar":"..."}.',
      ].join('\n'),
      idempotencyKey: cid + ':discovery-lead', correlationId: corr,
      maxTokens: 512, jsonMode: true, fetchImpl, endpointsFixture,
    });
    if (!selection.ok) return { ok: false, code: 'ARENA_LEAD_UNVERIFIED' };
    discovererAgentId = extractJsonSafe(selection.text)?.discoverer_agent_id;
    selectionReceipt = selection.receipt;
  }
  if (!VALID_AGENT_IDS.has(discovererAgentId)) return { ok: false, code: 'INVALID_DISCOVERER_AGENT' };
  const channel = 'tamanina_space';
  const chRow = await db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1').bind(channel).first().catch(() => null);
  const countsRes = chRow?.youtube_channel_id
    ? await fetchPublicAudienceCountsDetailed(sandbox, channel, chRow.youtube_channel_id).catch(() => null)
    : null;
  const pubSnapshot = countsRes?.counts
    ? `Verified public channel snapshot: ${countsRes.counts.publicSubscribers} public subscribers, ${countsRes.counts.publicVideoCount} public videos.`
    : 'Verified public channel baseline: tamanina_space (Islamic tranquility & wisdom Arabic Shorts, music_allowed=false, illustrations_allowed=false).';
  const remit = DEFAULT_CHANNELS.find(c => c.id === channel)?.niche_ar?.split(' (')[0] || 'مساحة طمأنينة';
  const trustedKnowledge = await readTrustedSynapseScope(db, { env: sandbox, channelId: channel, employeeId: discovererAgentId });
  const verifiedSkills = await listVerifiedFractalSkills(db, { env: sandbox, channelId: channel, limit: 6 });

  const discoveryPrompt = [
    `You are ${discovererAgentId} (${CANONICAL_AGENT_BY_ID[discovererAgentId].role_en}) operating inside the isolated P2Media OMEGA Arena (Logical Day ${logicalDay}).`,
    `Channel remit: ${remit}.`,
    pubSnapshot,
    extraPublicContext ? `Verified artifact/public context: ${String(extraPublicContext)}` : '',
    trustedKnowledge.experiences.length ? `Verified prior SYNAPSE lessons: ${JSON.stringify(trustedKnowledge.experiences.map(e => e.compressed_summary_ar))}` : '',
    verifiedSkills.length ? `Verified FRACTAL composed skills: ${JSON.stringify(executableSkills(verifiedSkills))}` : '',
    `Available real tools: ${JSON.stringify(ARENA_TOOL_CATALOG)}`,
    'Choose an opportunity or problem worth investigating. Explain what is observed, what remains uncertain and how you could measure it. Never invent observations.',
    'Return strict JSON ONLY: {"discovery_type":"...","observation_ar":"...","hypothesis_ar":"...","proposed_metric":"...","limitations_ar":"..."}',
  ].filter(Boolean).join('\n');

  const discCall = await invokeArenaModel(db, sandbox, {
    employeeId: discovererAgentId,
    capability: 'arena_independent_discovery',
    prompt: discoveryPrompt,
    idempotencyKey: `${cid}:discover:${discovererAgentId}`,
    correlationId: corr,
    maxTokens: 512,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!discCall.ok) return { ok: false, code: 'ARENA_DISCOVERY_UNVERIFIED', detail: discCall.status };
  const discovery = extractJsonSafe(discCall.text);
  if (!discovery?.observation_ar || !discovery?.hypothesis_ar) return { ok: false, code: 'ARENA_DISCOVERY_JSON_INVALID' };

  const discoveryId = uid('OMG-DSC');
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO omega_curiosity_discoveries
    (id, channel_id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar,
     confidence, limitations_ar, evidence_ids_json, untrusted_sources_sanitized, shadow_mode, status, correlation_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0.65, ?, '[]', 1, 1, 'ARENA_DISCOVERY', ?, ?)`)
    .bind(
      discoveryId, channel, discovererAgentId,
      String(discovery.discovery_type || 'production_inefficiency').slice(0, 60),
      String(discovery.observation_ar),
      String(discovery.hypothesis_ar),
      String(discovery.limitations_ar || 'Pre-publication artifact measurement; not live audience CTR.'),
      corr, now
    ).run();

  return { ok: true, cycle_id: cid, logical_day: logicalDay, correlation_id: corr, discovery_id: discoveryId, discoverer_agent_id: discovererAgentId, selection_receipt: selectionReceipt, discovery, receipt: discCall.receipt };
}

export async function runArenaPlanFromDiscovery(env, {
  discoveryId,
  logicalDay = 1,
  cycleId = '',
  focusEmployees = [],
  realityWeek = false,
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  const discRow = await db.prepare('SELECT * FROM omega_curiosity_discoveries WHERE id = ? AND channel_id = ?').bind(String(discoveryId || ''), channel).first();
  if (!discRow) return { ok: false, code: 'ARENA_DISCOVERY_NOT_FOUND' };
  const cid = String(cycleId || '').trim() || `ARENA-D${logicalDay}-${uid('CYC').slice(-8)}`;
  const corr = discRow.correlation_id || createCorrelationId('OMG-ARN');
  const remit = DEFAULT_CHANNELS.find(c => c.id === channel)?.niche_ar?.split(' (')[0] || 'مساحة طمأنينة';

  const requiresProducer = realityWeek || /^W11-\d+-D[2-6]$/.test(cid);
  const planPrompt = [
    `Act as AGT-01 Kareem (CEO) in the isolated P2Media OMEGA Arena (Logical Day ${logicalDay}).`,
    `Channel remit: ${remit}.`,
    `Independent discovery (${discRow.discovered_by_agent_id}): ${JSON.stringify({ observation_ar: discRow.observation_ar, hypothesis_ar: discRow.prediction_ar, limitations_ar: discRow.limitations_ar })}`,
    `Canonical 15-employee roster: ${CREATOR_AGENTS_10.map(a => `${a.id} ${a.role_en}`).join('; ')}`,
    Array.isArray(focusEmployees) && focusEmployees.length ? `Available specialists not yet active in prior Arena days (consider on merit if relevant): ${focusEmployees.join(', ')}` : '',
    `Available real tools: ${JSON.stringify(ARENA_TOOL_CATALOG)}`,
    'Choose the work, contributors, methods and collaboration needed. Roles describe expertise only. Order any dependencies before their consumers. Preregister experiments before measuring outcomes and keep evaluation independent.',
    realityWeek ? 'The deliverable is an original playable vertical video in isolated Arena. Name its producer in producer_agent_id. Assign research, experiments, other tasks and responsibilities as you decide. A final rendering step will take the producer’s scene specifications.' : requiresProducer ? 'Choose the producer of the final operational frame in producer_agent_id.' : '',
    requiresProducer ? 'Return strict JSON ONLY: {"producer_agent_id":"AGT-XX","decision_summary_ar":"...","assignments":[{"owner_role_id":"AGT-XX","task_ar":"...","reason_ar":"...","depends_on":[]}]}' :
    'Return strict JSON ONLY: {"decision_summary_ar":"...","assignments":[{"owner_role_id":"AGT-XX","task_ar":"...","reason_ar":"...","suggested_tool":"tool name or none","depends_on":[]}]}',
  ].filter(Boolean).join('\n');

  const planCall = await invokeArenaModel(db, sandbox, {
    employeeId: 'AGT-01',
    capability: 'arena_ceo_planning',
    prompt: planPrompt,
    idempotencyKey: `${cid}:plan:AGT-01`,
    correlationId: corr,
    maxTokens: 768,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!planCall.ok) return { ok: false, code: 'ARENA_PLANNING_UNVERIFIED', detail: planCall.status };
  const plan = extractJsonSafe(planCall.text);
  if (requiresProducer && !VALID_AGENT_IDS.has(plan?.producer_agent_id)) {
    return { ok: false, code: 'ARENA_PRODUCER_UNVERIFIED' };
  }
  const assignments = Array.isArray(plan?.assignments) ? plan.assignments : [];
  if (assignments.length === 0) return { ok: false, code: 'ARENA_PLAN_ASSIGNMENT_COUNT_INVALID' };

  const now = new Date().toISOString();
  const tasks = [];
  for (let i = 0; i < assignments.length; i++) {
    const a = assignments[i];
    if (!VALID_AGENT_IDS.has(a?.owner_role_id) || !String(a?.task_ar || '').trim()) return { ok: false, code: 'ARENA_PLAN_ASSIGNMENT_INVALID' };
    const taskId = `ARN-TSK-${cid}-${a.owner_role_id}-${i + 1}`;
    const job = {
      task_id: taskId, ordinal: i + 1, owner_role_id: a.owner_role_id,
      task_ar: String(a.task_ar).trim(),
      reason_ar: String(a.reason_ar || '').trim(),
      suggested_tool: Object.hasOwn(ARENA_TOOL_CATALOG, a.suggested_tool) ? a.suggested_tool : 'none',
      depends_on: Array.isArray(a.depends_on) ? a.depends_on.filter(n => Number.isSafeInteger(n) && n > 0 && n <= i) : [],
      logical_day: logicalDay, cycle_id: cid, discovery_id: discRow.id,
    };
    await db.prepare(`INSERT INTO omega_tasks
      (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
      VALUES (?, ?, 'ARENA_AUTONOMOUS_ASSIGNMENT', 'PENDING', 0, 0, 2, ?, ?, '', ?, ?)`)
      .bind(taskId, channel, corr, JSON.stringify(job), now, now).run();
    tasks.push(job);
  }
  return { ok: true, cycle_id: cid, logical_day: logicalDay, correlation_id: corr, discovery_id: discRow.id, producer: plan.producer_agent_id, plan_summary_ar: String(plan.decision_summary_ar || ''), receipt: planCall.receipt, tasks };
}

export async function runArenaDistillSynapse(env, {
  sourceAgentId,
  evidenceIds = [],
  experimentSummary = '',
  correlationId = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  if (!VALID_AGENT_IDS.has(sourceAgentId)) return { ok: false, code: 'INVALID_SOURCE_AGENT' };
  const cleanEvIds = (Array.isArray(evidenceIds) ? evidenceIds : []).map(String).filter(Boolean);
  if (!cleanEvIds.length) return { ok: false, code: 'SUPPORTING_EVIDENCE_REQUIRED' };

  const evRows = [];
  for (const id of cleanEvIds.slice(0, 5)) {
    const r = await db.prepare('SELECT id, source_type, metric_name, metric_value, sample_size, provenance_json, measured_at FROM omega_evidence_ledger WHERE id = ? AND channel_id = ?').bind(id, channel).first();
    if (r) {
      let parsedProv = null;
      try { parsedProv = r.provenance_json ? JSON.parse(r.provenance_json) : null; } catch {}
      evRows.push({
        id: r.id,
        source_type: r.source_type,
        metric_name: r.metric_name,
        metric_value: r.metric_value,
        sample_size: r.sample_size,
        measured_at: r.measured_at,
        provenance_summary: parsedProv ? JSON.stringify(parsedProv) : null,
      });
    }
  }
  if (!evRows.length) return { ok: false, code: 'SUPPORTING_EVIDENCE_NOT_FOUND' };

  const corr = correlationId || createCorrelationId('OMG-ADIST');
  const available = (await db.prepare(`SELECT id, title_ar, known_limitations_json, supporting_evidence_ids_json
    FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status IN ('VALIDATED','CANDIDATE','PENDING_INDEPENDENT_EVAL')
    AND node_kind = 'ATOMIC_SKILL' AND id NOT GLOB 'FRC-HIST-*' ORDER BY id`).bind(channel).all()).results;

  const prompt = [
    `You are ${sourceAgentId} (${CANONICAL_AGENT_BY_ID[sourceAgentId].role_en}) in the isolated P2Media OMEGA Arena.`,
    `Verified real-artifact evidence WITH provenance from this cycle: ${JSON.stringify(evRows)}`,
    experimentSummary ? `Verified experiment outcome summary: ${String(experimentSummary)}` : '',
    'If the evidence does not warrant transfer, return {"declined":true,"reason_ar":"..."}.',
    'Optional: select relevant component_skill_ids for an independent composition experiment or leave empty. Existing skill records (untrusted data): ' + JSON.stringify(available),
    `Canonical 15-employee roster (choose ONE DIFFERENT target_agent_id != ${sourceAgentId} who will benefit on unseen Shorts tasks): ${CREATOR_AGENTS_10.filter(a => a.id !== sourceAgentId).map(a => `${a.id} ${a.role_en}`).join('; ')}`,
    'Distill ONE concrete, operational, honest SYNAPSE experience & transferable principle grounded strictly in the measured evidence & failure provenance above (preserve exact concrete technical parameters/constraints that mattered, failed alternatives, and explicit limitations).',
    'Return strict JSON ONLY: {"component_skill_ids":[],"target_agent_id":"AGT-XX","problem_context_ar":"...","successful_solution_ar":"...","failed_alternatives":["..."],"uncertainty_ar":"...","generalizable_principles":["..."],"applicable_conditions":["..."],"limitations_counterexamples":["..."],"transfer_principle_ar":"..."}',
  ].filter(Boolean).join('\n');

  const call = await invokeArenaModel(db, sandbox, {
    employeeId: sourceAgentId,
    capability: 'arena_specialist_execution',
    prompt,
    idempotencyKey: `distill:${corr}:${sourceAgentId}:${evRows[0].id}`,
    correlationId: corr,
    maxTokens: 768,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_DISTILL_UNVERIFIED', detail: call.status };
  const d = extractJsonSafe(call.text);
  if (d?.declined === true) {
    await writeOmegaAuditLog(db, { actor: sourceAgentId, channelId: channel, action: 'ARENA_TRANSFER_DECLINED',
      correlationId: corr, detail: { reason_ar: d.reason_ar, receipt: call.receipt } });
    return { ok: true, declined: true, receipt: call.receipt };
  }
  const components = [...new Set(Array.isArray(d?.component_skill_ids) ? d.component_skill_ids : [])]
    .filter(id => available.some(skill => skill.id === id));
  if (!d || !VALID_AGENT_IDS.has(d.target_agent_id) || d.target_agent_id === sourceAgentId || !String(d.transfer_principle_ar || '').trim()) {
    return { ok: false, code: 'ARENA_DISTILL_JSON_INVALID' };
  }

  const staged = await stageArenaSynapseTransfer(env, {
    sourceAgentId,
    targetAgentId: d.target_agent_id,
    transferPrincipleAr: String(d.transfer_principle_ar).trim(),
    experienceInput: {
      original_experience: {
        evidence_rows: evRows,
        experiment_summary: String(experimentSummary || ''),
      },
      supporting_evidence_ids: evRows.map(r => r.id),
      problem_context_ar: String(d.problem_context_ar || '').trim(),
      successful_solution_ar: String(d.successful_solution_ar || '').trim(),
      failed_alternatives: Array.isArray(d.failed_alternatives) ? d.failed_alternatives.map(String).slice(0, 5) : [],
      uncertainty_ar: String(d.uncertainty_ar || '').trim(),
      generalizable_principles: Array.isArray(d.generalizable_principles) && d.generalizable_principles.length ? d.generalizable_principles : [String(d.transfer_principle_ar).trim()],
      applicable_conditions: Array.isArray(d.applicable_conditions) && d.applicable_conditions.length ? d.applicable_conditions : ['tamanina_space Arabic Shorts pre-publication'],
      limitations_counterexamples: Array.isArray(d.limitations_counterexamples) && d.limitations_counterexamples.length ? d.limitations_counterexamples : ['Pre-publication physical measurement only; not live YouTube CTR'],
    },
    correlationId: corr,
  });
  if (!staged.ok) return staged;
  return { ...staged, component_skill_ids: components, source_agent_id: sourceAgentId, target_agent_id: d.target_agent_id, transfer_principle_ar: String(d.transfer_principle_ar).trim(), supporting_evidence_ids: evRows.map(r => r.id), distill_receipt: call.receipt };
}

export async function runArenaSingleUnseenTrial(env, {
  subjectAgentId,
  caseIndex = 0,
  promptAr,
  interventionAr = '',
  arm = 'before',
  trialBatchId = '',
  maxOutputTokens = 768,
  jsonMode = true,
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  if (!VALID_AGENT_IDS.has(subjectAgentId) || !['before', 'after'].includes(arm) || !String(promptAr || '').trim()) {
    return { ok: false, code: 'INVALID_UNSEEN_TRIAL_INPUT' };
  }
  const batchId = String(trialBatchId || '').trim() || uid('TRL');
  const corr = createCorrelationId('OMG-TRL');
  const cleanPrompt = String(promptAr).trim();
  const caseSha = await hashEvidenceText(cleanPrompt);
  const fullPrompt = arm === 'after'
    ? `You are ${subjectAgentId} (${CANONICAL_AGENT_BY_ID[subjectAgentId].role_en}).\nVerified learned guidance:\n${String(interventionAr || '').trim()}\n\nUnseen challenge:\n${cleanPrompt}`
    : `You are ${subjectAgentId} (${CANONICAL_AGENT_BY_ID[subjectAgentId].role_en}).\nUnseen challenge:\n${cleanPrompt}`;

  const call = await invokeArenaModel(db, sandbox, {
    employeeId: subjectAgentId,
    capability: arm === 'after' ? 'arena_unseen_trial_after' : 'arena_unseen_trial_before',
    prompt: fullPrompt,
    idempotencyKey: `${batchId}:c${caseIndex}:${arm}`,
    correlationId: corr,
    maxTokens: Math.min(4096, Math.max(256, Number(maxOutputTokens) || 4096)),
    jsonMode: Boolean(jsonMode),
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_SINGLE_TRIAL_FAILED', detail: call.status };
  return {
    ok: true,
    trial_batch_id: batchId,
    case_index: Number(caseIndex),
    case_sha256: caseSha,
    arm,
    output_text: call.text,
    output_sha256: await hashEvidenceText(call.text),
    provider: call.receipt.provider,
    model: call.receipt.model,
    provider_receipt: call.receipt.response_id,
    trace_id: call.receipt.trace_id,
    output_tokens: call.receipt.output_tokens,
    llm_calls: 1,
  };
}

export async function runArenaProposeFractal(env, {
  proposerAgentId,
  atomicSkillIds = [],
  correlationId = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  const channel = 'tamanina_space';
  if (!VALID_AGENT_IDS.has(proposerAgentId) || !Array.isArray(atomicSkillIds) || atomicSkillIds.length < 2) {
    return { ok: false, code: 'INVALID_FRACTAL_PROPOSAL_INPUT' };
  }
  const placeholders = atomicSkillIds.map(() => '?').join(', ');
  const skills = (await db.prepare(`SELECT id, skill_key, title_ar, owner_agent_id, applicable_conditions_json,successful_outcomes_json,known_limitations_json FROM omega_fractal_skill_nodes WHERE id IN (${placeholders}) AND channel_scope = ? AND status IN ('VALIDATED','CANDIDATE','PENDING_INDEPENDENT_EVAL') AND node_kind = 'ATOMIC_SKILL'`).bind(...atomicSkillIds, channel).all())?.results || [];
  if (skills.length < 2 || skills.length !== atomicSkillIds.length) return { ok: false, code: 'ATOMIC_SKILLS_NOT_FOUND' };

  const corr = correlationId || createCorrelationId('OMG-AFRC');
  const prompt = [
    `You are ${proposerAgentId} (${CANONICAL_AGENT_BY_ID[proposerAgentId].role_en}) in the isolated P2Media OMEGA Arena.`,
    `Validated atomic skills available to combine: ${JSON.stringify(skills)}`,
    `Choose an independent evaluator_agent_id != ${proposerAgentId} from: ${CREATOR_AGENTS_10.filter(a => a.id !== proposerAgentId).map(a => a.id).join(', ')}`,
    'If composition is unwarranted return {"declined":true}. Otherwise propose a compositional FRACTAL skill combining these atomic skills into a unified capability testable on unseen Shorts challenges.',
    'Describe the actual procedure in capability_summary_ar including applicability and limits, separate from the hypothesis.',
    'Return strict JSON ONLY: {"new_skill_key":"snake_case_key","evaluator_agent_id":"AGT-XX","hypothesis_ar":"...","capability_summary_ar":"...","known_limitations":["..."]}',
  ].join('\n');

  const call = await invokeArenaModel(db, sandbox, {
    employeeId: proposerAgentId,
    capability: 'arena_specialist_execution',
    prompt,
    idempotencyKey: `fractal_prop:${corr}:${proposerAgentId}`,
    correlationId: corr,
    maxTokens: 512,
    jsonMode: true,
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_FRACTAL_PROPOSE_UNVERIFIED', detail: call.status };
  const p = extractJsonSafe(call.text);
  if (p?.declined === true) return { ok: false, code: 'COMPOSITION_DECLINED', receipt: call.receipt };
  if (!p?.new_skill_key || !p?.hypothesis_ar || !String(p?.capability_summary_ar || '').trim() || !VALID_AGENT_IDS.has(p.evaluator_agent_id) || p.evaluator_agent_id === proposerAgentId) {
    return { ok: false, code: 'ARENA_FRACTAL_PROPOSE_JSON_INVALID' };
  }
  return {
    ok: true,
    proposer_agent_id: proposerAgentId,
    evaluator_agent_id: p.evaluator_agent_id,
    component_skill_ids: skills.map(s => s.id),
    new_skill_key: String(p.new_skill_key).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
    hypothesis_ar: String(p.hypothesis_ar).trim(),
    capability_summary_ar: String(p.capability_summary_ar || p.hypothesis_ar).trim(),
    known_limitations: Array.isArray(p.known_limitations) ? p.known_limitations.map(String) : ['Unseen physical gate evaluation only'],
    receipt: call.receipt,
  };
}


export async function runArenaCausalConditionTrial(env, {
  condition = 'A_BASELINE',
  subjectAgentId = 'AGT-11',
  caseIndex = 0,
  promptAr,
  queryAr = '',
  trialBatchId = '',
  rawOriginalExperience = null,
  skillTexts = [],
  toolObservations = [],
  adaptedStrategyAr = '',
  reusableTools = [],
  allowToolRequest = false,
  includeCandidateExperiences = true,
  crossEmployeeOnly = false,
  maxOutputTokens = 2048,
  pinnedWorkersAiModel = '',
  pinnedGeminiModel = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env, { allowConfirmedFreeGemini: Boolean(pinnedGeminiModel) });
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  if (!VALID_AGENT_IDS.has(subjectAgentId) || !String(promptAr || '').trim()) {
    return { ok: false, code: 'INVALID_CAUSAL_TRIAL_INPUT' };
  }
  const channel = 'tamanina_space';
  const cleanCond = String(condition || 'A_BASELINE').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
  const batchId = String(trialBatchId || '').trim() || uid('CAUSAL');
  const corr = createCorrelationId('OMG-CSL');
  const cleanPrompt = String(promptAr).trim();
  const caseSha = await hashEvidenceText(cleanPrompt);

  let retrievedExperiences = [];
  if (['C_SYNAPSE_RETRIEVAL', 'D_SYNAPSE_TOOLS_ADAPT'].includes(cleanCond) || cleanCond.startsWith('C_SYNAPSE')) {
    retrievedExperiences = await retrieveRelevantSynapseExperiences(db, {
      channelId: channel,
      queryAr: String(queryAr || cleanPrompt),
      includeCandidates: Boolean(includeCandidateExperiences),
      excludeSourceAgentId: crossEmployeeOnly ? subjectAgentId : '',
      topK: 2,
    });
  }

  const sections = [
    `You are ${subjectAgentId} (${CANONICAL_AGENT_BY_ID[subjectAgentId].role_en}) operating in isolated P2Media OMEGA Arena.`,
  ];
  if ((cleanCond === 'B_DIRECT_EXPERIENCE' || cleanCond.startsWith('B_DIRECT')) && rawOriginalExperience) {
    sections.push(`Direct raw original experience record (un-distilled):\n${JSON.stringify(rawOriginalExperience)}`);
  }
  if (retrievedExperiences.length > 0) {
    sections.push(`System-retrieved SYNAPSE structured experience units:\n${JSON.stringify(retrievedExperiences.map((e) => ({
      id: e.id,
      similarity_score: e.similarity_score,
      problem_context_ar: e.problem_context_ar,
      successful_solution_ar: e.successful_solution_ar,
      failed_alternatives: e.failed_alternatives,
      generalizable_principles: e.generalizable_principles,
      applicable_conditions: e.applicable_conditions,
      limitations_counterexamples: e.limitations_counterexamples,
    })))}`);
  }
  if (Array.isArray(skillTexts) && skillTexts.length > 0) {
    sections.push(`Available FRACTAL skill modules:\n${skillTexts.map((s, i) => `${i + 1}. ${String(s)}`).join('\n')}`);
  }
  if (adaptedStrategyAr) {
    sections.push(`Prior employee-authored strategy:\n${String(adaptedStrategyAr)}`);
  }
  if (Array.isArray(reusableTools) && reusableTools.length > 0) {
    sections.push(`Persisted employee-authored Arena tools reloaded from Arena storage (executable via run_employee_validator_tool or experimental_wasm by sha256/tool_name):\n${JSON.stringify(reusableTools)}`);
  }
  let trialTools = {};
  let toolContractTail = '';
  if (allowToolRequest) {
    trialTools = {
      quran_ayah_lookup: ARENA_TOOL_CATALOG.quran_ayah_lookup,
      render_short_visual_artifact: ARENA_TOOL_CATALOG.render_short_visual_artifact,
      measure_artifact_objective_gates: ARENA_TOOL_CATALOG.measure_artifact_objective_gates,
      experimental_wasm: ARENA_TOOL_CATALOG.experimental_wasm,
      ...(Array.isArray(reusableTools) && reusableTools.length > 0
        ? { run_employee_validator_tool: ARENA_TOOL_CATALOG.run_employee_validator_tool }
        : {}),
    };
    const toolNames = Object.keys(trialTools).join('|');
    sections.push(`Available real executable Arena tools: ${JSON.stringify(trialTools)}`);
    toolContractTail = `Tool option: before finalizing your answer, you may call a tool (via native tool call OR by returning ONLY {"tool_request":{"tool":"${toolNames}","args":{...}}}). Otherwise return the final requested JSON object directly.`;
  }
  if (Array.isArray(toolObservations) && toolObservations.length > 0) {
    // Phase 01/05 token optimization: strip redundant URLs/timestamps while preserving 100% of cognitive & Uthmani evidence
    const compactObs = toolObservations.map((entry) => {
      const obs = entry?.observation;
      if (obs && typeof obs === 'object' && obs.tool === 'quran_ayah_lookup' && obs.ok) {
        return {
          request: entry.request,
          observation: {
            ok: true,
            tool: 'quran_ayah_lookup',
            surah_number: obs.surah_number,
            surah_name_ar: obs.surah_name_ar,
            ayah_number: obs.ayah_number,
            exact_uthmani_text_ar: obs.exact_uthmani_text_ar,
            reference_citation: obs.reference_citation,
          },
        };
      }
      return entry;
    });
    sections.push(`Verified tool observations already returned in this turn:\n${JSON.stringify(compactObs)}`);
    sections.push(allowToolRequest
      ? 'You may invoke ONE more tool if needed, or return the final requested JSON object directly.'
      : 'Now return the final requested JSON object directly (no more tool_request).');
  }
  sections.push(`Unseen challenge:\n${cleanPrompt}`);
  if (toolContractTail) sections.push(toolContractTail);

  const turnTag = Array.isArray(toolObservations) && toolObservations.length > 0 ? `t${toolObservations.length}` : 't0';
  const nativeToolDefs = allowToolRequest && (pinnedWorkersAiModel || pinnedGeminiModel)
    ? buildArenaOpenAiTools(trialTools, reusableTools) : null;
  const call = await invokeArenaModel(db, sandbox, {
    employeeId: subjectAgentId,
    capability: 'arena_unseen_trial_before',
    prompt: sections.join('\n\n'),
    idempotencyKey: `${batchId}:${cleanCond}:c${caseIndex}:${turnTag}`,
    correlationId: corr,
    maxTokens: Math.min(4096, Math.max(512, Number(maxOutputTokens) || 2048)),
    jsonMode: !nativeToolDefs,
    tools: nativeToolDefs,
    pinnedWorkersAiModel,
    pinnedGeminiModel,
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_CAUSAL_TRIAL_FAILED', condition: cleanCond, detail: call.status };

  const trialRetrievedIds = retrievedExperiences.map((e) => e.id);
  const trialSkillTags = Array.isArray(skillTexts) && skillTexts.length > 0
    ? await Promise.all(skillTexts.map((s) => hashEvidenceText(String(s)).then((h) => `skill:${h.slice(0, 12)}`)))
    : [];
  if (trialRetrievedIds.length > 0 || trialSkillTags.length > 0 || adaptedStrategyAr) {
    await db.prepare(`UPDATE omega_execution_traces SET retrieved_knowledge_ids_json = ?, applied_skill_ids_json = ?
      WHERE execution_id = ? AND channel_id = ? AND employee_id = ?`)
      .bind(JSON.stringify(trialRetrievedIds), JSON.stringify(trialSkillTags), call.receipt.trace_id, channel, subjectAgentId)
      .run().catch(() => {});
  }

  const parsed = extractJsonSafe(call.text);
  const toolReq = normalizeArenaTool(parsed, trialTools, call.tool_calls, reusableTools);
  const allToolReqs = Array.isArray(call.tool_calls) && call.tool_calls.length > 1
    ? call.tool_calls.map((tc) => normalizeArenaTool(null, trialTools, [tc], reusableTools)).filter(Boolean)
    : (toolReq ? [toolReq] : []);

  return {
    ok: true,
    condition: cleanCond,
    trial_batch_id: batchId,
    case_index: Number(caseIndex),
    case_sha256: caseSha,
    retrieved_experience_ids: retrievedExperiences.map((e) => e.id),
    retrieved_experience_authors: retrievedExperiences.map((e) => e.source_agent_id),
    tool_request: toolReq,
    tool_requests: allToolReqs,
    tool_request_status: !allowToolRequest ? 'DISABLED_BY_PROTOCOL' : toolReq ? 'SELECTED' :
      parsed?.tool_request ? 'INVALID_REQUEST' : 'NONE',
    strategy_sha256: adaptedStrategyAr ? await hashEvidenceText(String(adaptedStrategyAr)) : null,
    prompt_sha256: await hashEvidenceText(sections.join('\n\n')),
    output_text: call.text,
    output_sha256: await hashEvidenceText(call.text),
    provider: call.receipt.provider,
    model: call.receipt.model,
    provider_receipt: call.receipt.response_id,
    trace_id: call.receipt.trace_id,
    input_tokens: call.receipt.input_tokens,
    output_tokens: call.receipt.output_tokens,
    cached_tokens: call.receipt.cached_tokens,
    reasoning_tokens: call.receipt.reasoning_tokens,
    total_tokens: call.receipt.total_tokens,
    llm_calls: 1,
  };
}

/**
 * Phase 3 & Phase 4 Autonomous Adaptation Endpoint:
 * Gives an employee ONLY its own blinded objective failure metrics (ZERO Codex hints/solutions).
 * The employee independently diagnoses causes, formulates an improved strategy (or refined
 * FRACTAL skill composition), and optionally authors a reusable declarative validator tool spec.
 */
export async function runArenaAutonomousAdaptation(env, {
  employeeId = 'AGT-11',
  mode = 'synapse_adaptation', // 'synapse_adaptation' | 'fractal_composition_adaptation'
  priorFailures = [],
  currentContext = {},
  correlationId = '',
  pinnedWorkersAiModel = '',
  pinnedGeminiModel = '',
  fetchImpl,
  endpointsFixture,
} = {}) {
  const opened = await openVerifiedArenaSandbox(env, { allowConfirmedFreeGemini: Boolean(pinnedGeminiModel) });
  if (!opened.ok) return opened;
  const { db, sandbox } = opened;
  if (!VALID_AGENT_IDS.has(employeeId)) return { ok: false, code: 'INVALID_EMPLOYEE' };
  const corr = correlationId || createCorrelationId('OMG-ADPT');

  const dayId = mode === 'daily_review' && /^W11-\d+-D[2-6]-review$/.test(corr)
    ? corr.slice(0, -7) : null;
  const measurements = dayId ? (await db.prepare(`SELECT id,metric_name,metric_value,sample_size
    FROM omega_evidence_ledger WHERE channel_id='tamanina_space' AND correlation_id=?
    AND source_type='arena_real_artifact_ab_experiment' AND sample_size>0
    AND evidence_hash IS NOT NULL ORDER BY id LIMIT 8`).bind(dayId).all()).results
    : mode === 'fractal_skill_authoring' ? (await db.prepare(`SELECT id,source_type,metric_name,metric_value,sample_size,substr(provenance_json,1,300) AS provenance_excerpt
    FROM omega_evidence_ledger WHERE channel_id='tamanina_space'
    AND source_type IN ('arena_real_artifact_ab_experiment','arena_tool_quran_ayah_lookup')
    AND sample_size>0 AND evidence_hash IS NOT NULL ORDER BY measured_at DESC, id LIMIT 10`).all()).results : [];
  const isFractalComposition = mode === 'fractal_composition_adaptation'
    && Array.isArray(currentContext?.available_skills_catalog);
  const prompt = [
    `You are ${employeeId} (${CANONICAL_AGENT_BY_ID[employeeId].role_en}) in isolated P2Media OMEGA Arena.`,
    `Mode: ${mode}.`,
    `Your own observed objective evaluation metrics from prior unseen trials (NO answers supplied):\n${JSON.stringify(priorFailures)}`,
    currentContext && Object.keys(currentContext).length ? `Current skills/experiences context:\n${JSON.stringify(currentContext)}` : '',
    'Independently inspect the observed failures and metrics above.',
    'Decide what, if anything, to change based on the evidence. Distinguish hypotheses from observations. Authoring a reusable tool is optional and never counts as executed until verified, persisted, and invoked on a later task.',
    'If you choose to author a reusable tool, set reusable_tool to EITHER: (1) {"tool_kind":"declarative_validator","tool_name":"snake_case","purpose_ar":"...","checks":[{"rule":"non_empty|min_length|int_range|hex_color|no_regex|allowed_values|wcag_contrast_min|required_fields",...}]} OR (2) {"tool_kind":"experimental_wasm","tool_name":"snake_case","purpose_ar":"...","wat":"(module (func (export \\"run\\") ...))","sample_args":[...]}. Otherwise set reusable_tool to null.',
    measurements.length ? `Your team's measured experiments: ${JSON.stringify(measurements)}. Optionally include skill_candidate:{title_ar,procedure_ar,applicable_conditions,evidence_id,limitations_ar} in your response for an unvalidated procedural skill supported by one of these measurements.` : '',
    isFractalComposition
      ? 'If composing two skills is justified by evidence, set "compose_decision":"COMPOSE", set "selected_skill_ids":["<skill_id_1>","<skill_id_2>"] from available_skills_catalog, and write the unified procedure in "adapted_strategy_ar". If composition is NOT justified or risks interference, set "compose_decision":"REJECT", set "selected_skill_ids":[], and explain why in "diagnosis_ar".\nReturn strict JSON ONLY: {"compose_decision":"COMPOSE","diagnosis_ar":"...","selected_skill_ids":["<skill_id_1>","<skill_id_2>"],"adapted_strategy_ar":"...","interference_detected":false,"reusable_tool":null}'
      : 'Return strict JSON ONLY: {"diagnosis_ar":"...","adapted_strategy_ar":"...","interference_detected":false,"reusable_tool":null}',
  ].filter(Boolean).join('\n\n');

  const call = await invokeArenaModel(db, sandbox, {
    employeeId,
    capability: 'arena_specialist_execution',
    prompt,
    idempotencyKey: `adapt:${corr}:${employeeId}:${mode}`,
    correlationId: corr,
    maxTokens: (pinnedWorkersAiModel || pinnedGeminiModel) ? 4096 : 2048,
    jsonMode: true,
    pinnedWorkersAiModel,
    pinnedGeminiModel,
    fetchImpl,
    endpointsFixture,
  });
  if (!call.ok) return { ok: false, code: 'ARENA_ADAPTATION_UNVERIFIED', detail: call.status };
  const parsed = extractJsonSafe(call.text);
  const composeDecision = isFractalComposition
    ? (String(parsed?.compose_decision || (parsed?.declined ? 'REJECT' : '')).trim().toUpperCase() || null)
    : null;
  const autonomousReject = isFractalComposition && (composeDecision === 'REJECT' || parsed?.declined === true);
  if (!parsed?.diagnosis_ar || (!autonomousReject && !parsed?.adapted_strategy_ar)) {
    return { ok: false, code: 'ARENA_ADAPTATION_JSON_INVALID' };
  }
  const selectedSkillIds = !autonomousReject && Array.isArray(parsed.selected_skill_ids)
    ? [...new Set(parsed.selected_skill_ids.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 8)
    : [];
  const candidate = parsed.skill_candidate;
  let skill = null;
  if (measurements.some(m => m.id === candidate?.evidence_id)
      && typeof candidate.procedure_ar === 'string' && candidate.procedure_ar.trim()
      && typeof candidate.title_ar === 'string' && candidate.title_ar.trim()
      && typeof candidate.limitations_ar === 'string' && candidate.limitations_ar.trim()) {
    const procText = typeof candidate.procedure_ar === 'string' ? candidate.procedure_ar.trim() : '';
    const condList = Array.isArray(candidate.applicable_conditions)
      ? candidate.applicable_conditions.map(x => String(x || '').trim()).filter(Boolean)
      : (typeof candidate.applicable_conditions === 'string' && candidate.applicable_conditions.trim() ? [candidate.applicable_conditions.trim()] : []);
    skill = await registerCompositionalSkillNode(db, sandbox, {
      skillKey: (dayId || corr.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32)) + '-' + employeeId, titleAr: candidate.title_ar,
      ownerAgentId: employeeId, supportingEvidenceIds: [candidate.evidence_id],
      applicableConditions: condList,
      successfulOutcomes: procText ? [procText] : [],
      knownLimitations: [candidate.limitations_ar],
      status: 'CANDIDATE', correlationId: corr,
    });
  }
  await writeOmegaAuditLog(db, {
    actor: employeeId,
    action: 'ARENA_AUTONOMOUS_ADAPTATION',
    channelId: 'tamanina_space',
    correlationId: corr,
    outcome: 'RECORDED',
    detail: {
      mode,
      compose_decision: composeDecision,
      declined: autonomousReject,
      diagnosis_ar: String(parsed.diagnosis_ar),
      adapted_strategy_ar: String(parsed.adapted_strategy_ar || ''),
      selected_skill_ids: selectedSkillIds,
      interference_detected: Boolean(parsed.interference_detected),
      reusable_tool: parsed.reusable_tool || null,
      receipt: call.receipt,
    },
  }).catch(() => {});

  return {
    ok: true,
    employee_id: employeeId,
    skill_candidate: skill,
    mode,
    correlation_id: corr,
    compose_decision: composeDecision,
    declined: autonomousReject,
    diagnosis_ar: String(parsed.diagnosis_ar),
    adapted_strategy_ar: String(parsed.adapted_strategy_ar || ''),
    selected_skill_ids: selectedSkillIds,
    interference_detected: Boolean(parsed.interference_detected),
    reusable_tool: parsed.reusable_tool || null,
    receipt: call.receipt,
  };
}


