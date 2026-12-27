/**
 * P2Media Clean Architecture — Execution Trace, Video Lineage, Learning Proof & Recovery Repository
 * =================================================================================================
 */

import {
  detectCrossChannelContamination,
  getCanonicalEmployee,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  recordOmegaEvidence,
  resolveOmegaFeatureFlags,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  buildCharNgramVector,
} from '../../_omega-collective-brain.js';
import {
  readTrustedSynapseScope,
} from '../../_omega-synapse-layer.js';
import {
  INDEPENDENT_EVIDENCE_CLASS,
  resolveVerifiedLearningEnvironment,
  verifyIndependentExecution,
} from '../../_omega-independent-evidence.js';
import {
  OMEGA_OPERATING_MODES,
  LIVE_ACTIVATION_CONSTANTS,
  nowIso,
  safeJsonParse,
  PROVENANCE_CLASSES,
  VIDEO_LINEAGE_STAGES,
  VIDEO_STAGE_SET,
  LEARNING_PROOF_STATUSES,
  LEARNING_STATUS_SET,
  classifyExecutionProvenance,
  classifyEpisodeOmegaLabel,
  DYNAMIC_PUBLISHING_CONSTANTS,
  observedNumber,
} from "../../_domain/orchestration/live-activation-policies.js";
import {
  ensureLiveActivationTables,
  getOmegaActivationState,
  evaluateChannelControlScope,
} from "./live-activation-state-repository.js";

export async function recordIntelligenceExecutionTrace(db, {
  executionId = '',
  employeeId = 'AGT-01',
  intelligenceArchitectureVersion = 'OMEGA-12.0+SYNAPSE+FRACTAL+FORGE',
  activatedIntelligenceModules = [],
  actualModelAndProvider = { model: null, provider: null },
  retrievedKnowledgeIds = [],
  appliedSkillIds = [],
  evidenceReferences = [],
  originalDecision = {},
  finalDecision = {},
  intelligenceChangedDecision = null,
  decisionActuallyExecuted = false,
  resourceConsumption = { llm_calls: 0, tokens: 0, cpu_ms: 0, spend_usd: 0 },
  observedOutcome = 'PENDING_OUTCOME',
  activeProductionMode = 'LEGACY',
  fallbackReason = null,
  channelId = 'tamanina_space',
  meetingId = null,
  episodeId = null,
  correlationId = '',
} = {}) {
  const execId = String(executionId || '').trim() || uid('OMG-TRC');
  const corr = correlationId || createCorrelationId('OMG-TRC');
  if (retrievedKnowledgeIds?.length) {
    const {verifiedRefs}=await import("../../_studio-integrity.js");
    retrievedKnowledgeIds=await verifiedRefs(db,channelId,execId,retrievedKnowledgeIds);
  }
  const origStr = JSON.stringify(originalDecision || {});
  const finalStr = JSON.stringify(finalDecision || {});
  const changed = intelligenceChangedDecision !== null && intelligenceChangedDecision !== undefined
    ? Boolean(intelligenceChangedDecision)
    : (origStr !== finalStr && activatedIntelligenceModules.length > 0);

  const provenanceClass = classifyExecutionProvenance({
    activeProductionMode,
    activatedModules: activatedIntelligenceModules,
    decisionActuallyExecuted,
    fallbackReason,
    verifiedModelResponse: actualModelAndProvider?.provider_returned === true
      && Boolean(actualModelAndProvider?.provider && actualModelAndProvider?.model)
      && actualModelAndProvider.provider !== 'deterministic'
      && typeof actualModelAndProvider.response_id === 'string'
      && /^[A-Za-z0-9_.:-]{1,128}$/.test(actualModelAndProvider.response_id)
      && Number.isSafeInteger(resourceConsumption?.llm_calls) && resourceConsumption.llm_calls > 0,
  });

  const now = nowIso();
  await db.prepare(
    `INSERT INTO omega_execution_traces
      (execution_id, employee_id, intelligence_architecture_version, activated_intelligence_modules_json,
       actual_model_and_provider_json, retrieved_knowledge_ids_json, applied_skill_ids_json,
       evidence_references_json, original_decision_json, final_decision_json,
       intelligence_changed_decision, decision_actually_executed, resource_consumption_json,
       observed_outcome, active_production_mode, fallback_reason, provenance_class,
       channel_id, meeting_id, episode_id, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId,
    String(employeeId),
    String(intelligenceArchitectureVersion),
    JSON.stringify(activatedIntelligenceModules || []),
    JSON.stringify(actualModelAndProvider || {}),
    JSON.stringify(retrievedKnowledgeIds || []),
    JSON.stringify(appliedSkillIds || []),
    JSON.stringify(evidenceReferences || []),
    origStr,
    finalStr,
    changed ? 1 : 0,
    decisionActuallyExecuted ? 1 : 0,
    JSON.stringify(resourceConsumption || {}),
    String(observedOutcome || 'PENDING_OUTCOME'),
    String(activeProductionMode || 'LEGACY'),
    fallbackReason || null,
    provenanceClass,
    String(channelId),
    meetingId || null,
    episodeId || null,
    corr,
    now
  ).run();

  return {
    ok: true,
    execution_id: execId,
    employee_id: employeeId,
    intelligence_architecture_version: intelligenceArchitectureVersion,
    activated_intelligence_modules: activatedIntelligenceModules,
    actual_model_and_provider: actualModelAndProvider,
    retrieved_knowledge_ids: retrievedKnowledgeIds,
    applied_skill_ids: appliedSkillIds,
    evidence_references: evidenceReferences,
    original_decision: originalDecision,
    final_decision: finalDecision,
    intelligence_changed_decision: changed,
    decision_actually_executed: Boolean(decisionActuallyExecuted),
    resource_consumption: resourceConsumption,
    observed_outcome: observedOutcome,
    active_production_mode: activeProductionMode,
    fallback_reason: fallbackReason || null,
    provenance_class: provenanceClass,
    flag_alone_proves_usage: false,
    correlation_id: corr,
  };
}

/**
 * 2A. Anti-False-Labeling Classifier for Produced Episodes:
 *     NEVER labels an episode OMEGA_POWERED_VERIFIED if core modules were bypassed or unused!
 */

export async function recordVideoIntelligenceLineageStage(db, {
  episodeId,
  channelId = 'tamanina_space',
  councilMeetingId = null,
  stage,
  executionTraceId = null,
  provenanceClass = 'NOT_EXECUTED',
  modules = [],
  intelligenceChangedDecision = false,
  contributionSummaryAr = '',
  youtubeVideoId = null,
  youtubeUrl = null,
} = {}) {
  const epId = String(episodeId || '').trim();
  const st = String(stage || '').trim().toLowerCase();
  if (!epId || !VIDEO_STAGE_SET.has(st)) {
    return { ok: false, rejected: true, code: 'INVALID_EPISODE_OR_LINEAGE_STAGE', allowed_stages: VIDEO_LINEAGE_STAGES };
  }

  const existing = await db.prepare(`SELECT * FROM omega_video_intelligence_lineage WHERE episode_id = ?`).bind(epId).first().catch(() => null);
  const stagesMap = existing ? safeJsonParse(existing.stages_json, {}) : {};
  stagesMap[st] = {
    stage: st,
    execution_trace_id: executionTraceId || null,
    provenance_class: provenanceClass,
    modules: Array.isArray(modules) ? modules : [],
    intelligence_changed_decision: Boolean(intelligenceChangedDecision),
    contribution_summary_ar: String(contributionSummaryAr || ''),
    recorded_at: nowIso(),
  };

  const allModules = Array.from(new Set(Object.values(stagesMap).flatMap((x) => x.modules || [])));
  const changedCount = Object.values(stagesMap).filter((x) => x.intelligence_changed_decision).length;
  const label = classifyEpisodeOmegaLabel(stagesMap);
  const now = nowIso();

  const finalYtId = youtubeVideoId || existing?.youtube_video_id || null;
  const finalYtUrl = youtubeUrl || existing?.youtube_url || null;
  const finalCouncil = councilMeetingId || existing?.council_meeting_id || null;

  await db.prepare(
    `INSERT INTO omega_video_intelligence_lineage
      (episode_id, channel_id, council_meeting_id, stages_json, youtube_video_id, youtube_url,
       omega_power_label, modules_participated_json, decisions_changed_count, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(episode_id) DO UPDATE SET
       council_meeting_id = COALESCE(excluded.council_meeting_id, omega_video_intelligence_lineage.council_meeting_id),
       stages_json = excluded.stages_json,
       youtube_video_id = COALESCE(excluded.youtube_video_id, omega_video_intelligence_lineage.youtube_video_id),
       youtube_url = COALESCE(excluded.youtube_url, omega_video_intelligence_lineage.youtube_url),
       omega_power_label = excluded.omega_power_label,
       modules_participated_json = excluded.modules_participated_json,
       decisions_changed_count = excluded.decisions_changed_count,
       updated_at = excluded.updated_at`
  ).bind(
    epId, channelId, finalCouncil, JSON.stringify(stagesMap), finalYtId, finalYtUrl,
    label, JSON.stringify(allModules), changedCount, now, existing?.created_at || now
  ).run();

  return {
    ok: true,
    episode_id: epId,
    stage: st,
    stages_recorded_count: Object.keys(stagesMap).length,
    omega_power_label: label,
    modules_participated: allModules,
    decisions_changed_count: changedCount,
    youtube_video_id: finalYtId,
    youtube_url: finalYtUrl,
  };
}

/**
 * 4. Daily Learning Proof Chain:
 *    Previous experience -> Supporting evidence -> Validated knowledge -> Later retrieval -> New application -> Independently measured result.
 *    NEVER counts memory growth as intelligence growth; NEVER counts PENDING as SUCCESSFUL!
 */
export async function recordLearningProofChain(db, {
  env = {},
  channelId = 'tamanina_space',
  employeeId = 'AGT-04',
  previousExperienceId,
  supportingEvidenceId,
  validatedKnowledgeId,
  laterRetrievalTraceId = null,
  newApplicationTaskId = null,
  independentEvalEvidenceId = null,
  learningStatus = 'PROPOSED',
  correlationId = '',
} = {}) {
  const status = String(learningStatus || 'PROPOSED').toUpperCase();
  if (!LEARNING_STATUS_SET.has(status)) {
    return { ok: false, rejected: true, code: 'INVALID_LEARNING_STATUS', allowed: LEARNING_PROOF_STATUSES };
  }
  if (!String(previousExperienceId || '').trim() || !String(supportingEvidenceId || '').trim() || !String(validatedKnowledgeId || '').trim()) {
    return { ok: false, rejected: true, code: 'INCOMPLETE_CAUSAL_LEARNING_ORIGIN', detail: 'Requires previousExperienceId, supportingEvidenceId, and validatedKnowledgeId.' };
  }

  // Resolve every causal link from channel-scoped records. Request scores are not evidence.
  let effectiveStatus = status;
  let countedAsImprovement = 0;
  let downgradeReason = null;
  let verifiedEvaluation = null;

  if (['VALIDATED', 'APPLIED', 'SUCCESSFUL'].includes(status)) {
    const get = (query, id) => id ? db.prepare(query).bind(id, channelId).first().catch(() => null) : null;
    const [trusted, source, knowledge, trace, task, evaluation] = await Promise.all([
      readTrustedSynapseScope(db, { env, channelId, employeeId }),
      get('SELECT id, measured_at FROM omega_evidence_ledger WHERE id = ? AND channel_id = ?', supportingEvidenceId),
      get("SELECT source_ref_id, observed_at, provenance_json FROM omega_knowledge WHERE id = ? AND channel_id = ? AND knowledge_class = 'VALIDATED_LESSON' AND quarantined = 0", validatedKnowledgeId),
      get('SELECT employee_id, retrieved_knowledge_ids_json, final_decision_json, created_at FROM omega_execution_traces WHERE execution_id = ? AND channel_id = ?', laterRetrievalTraceId),
      get("SELECT id, created_at, updated_at FROM omega_tasks WHERE id = ? AND channel_id = ? AND status = 'COMPLETED'", newApplicationTaskId),
      get("SELECT provenance_json, measured_at FROM omega_evidence_ledger WHERE id = ? AND channel_id = ? AND source_type = 'omega_independent_heldout_eval'", independentEvalEvidenceId),
    ]);
    const experience = trusted.experiences.find(x => x.id === previousExperienceId);
    const links = safeJsonParse(experience?.supporting_evidence_ids_json, []);
    const knowledgeProv = safeJsonParse(knowledge?.provenance_json, {});
    const retrieved = safeJsonParse(trace?.retrieved_knowledge_ids_json, []);
    const decision = safeJsonParse(trace?.final_decision_json, {});
    const evalProv = safeJsonParse(evaluation?.provenance_json, {});
    const originVerified = Boolean(source && knowledge && Array.isArray(links) && links.includes(supportingEvidenceId)
      && (knowledge.source_ref_id === supportingEvidenceId || knowledgeProv?.experience_id === previousExperienceId));
    const applicationVerified = Boolean(originVerified && trace?.employee_id === employeeId && task
      && Array.isArray(retrieved) && retrieved.includes(validatedKnowledgeId) && decision?.task_id === task.id
      && Date.parse(trace.created_at) > Date.parse(knowledge.observed_at)
      && Date.parse(task.updated_at) >= Date.parse(trace.created_at));
    const expectedEnv = applicationVerified ? await resolveVerifiedLearningEnvironment(db, env) : null;
    const signed = expectedEnv && await verifyIndependentExecution(env, evalProv, {
      purpose: 'learning_transfer', environment: expectedEnv, channel_id: channelId, subject_agent_id: employeeId,
      application_task_id: task.id, retrieval_trace_id: laterRetrievalTraceId,
      validated_knowledge_id: validatedKnowledgeId, previous_experience_id: previousExperienceId,
    });
    const evalVerified = Boolean(signed && signed.delta_pp > 0
      && Date.parse(signed.doc.evaluated_at) > Date.parse(task.updated_at));
    if (!originVerified || (status !== 'VALIDATED' && !applicationVerified) || (status === 'SUCCESSFUL' && !evalVerified)) {
      effectiveStatus = 'PENDING';
      downgradeReason = 'DOWNGRADED_TO_PENDING_UNVERIFIED_SCOPED_EVIDENCE';
    } else if (status === 'SUCCESSFUL') {
      countedAsImprovement = 1;
      verifiedEvaluation = {
        provenance_class: INDEPENDENT_EVIDENCE_CLASS, evidence_id: independentEvalEvidenceId,
        evaluator_agent_id: signed.doc.evaluator_agent_id, metric_before: signed.before, metric_after: signed.after,
      };
    }
  }

  const chainId = uid('OMG-LRN');
  const corr = correlationId || createCorrelationId('OMG-LRN');
  const now = nowIso();

  await db.prepare(
    `INSERT INTO omega_learning_proof_chains
      (id, channel_id, employee_id, previous_experience_id, supporting_evidence_id,
       validated_knowledge_id, later_retrieval_trace_id, new_application_task_id,
       independent_eval_result_json, learning_status, counted_as_intelligence_improvement,
       correlation_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    chainId, channelId, employeeId, previousExperienceId, supportingEvidenceId,
    validatedKnowledgeId, laterRetrievalTraceId || null, newApplicationTaskId || null,
    verifiedEvaluation ? JSON.stringify(verifiedEvaluation) : null,
    effectiveStatus, countedAsImprovement, corr, now, now
  ).run();

  return {
    ok: true,
    chain_id: chainId,
    learning_status: effectiveStatus,
    counted_as_intelligence_improvement: countedAsImprovement === 1,
    downgrade_reason: downgradeReason,
    memory_growth_counted_as_intelligence: false,
    pending_counted_as_success: false,
    correlation_id: corr,
  };
}

// ============================================================================
// AUTONOMOUS DYNAMIC PUBLISHING AUTHORITY (Strictly Gated Behind LIVE_ADAPTIVE)
// Reuses existing OMEGA + SYNAPSE + FRACTAL registries & safety controls.
// NEVER expands current LIVE_CANARY authorization; NEVER activates paused channels.
// ============================================================================


export async function ensureDynamicPublishingTables(db) {
  if (!db) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS omega_channel_publish_policies (
      channel_id TEXT PRIMARY KEY,
      daily_publish_limit INTEGER NOT NULL DEFAULT 2,
      min_daily_frequency INTEGER NOT NULL DEFAULT 1,
      max_daily_frequency INTEGER NOT NULL DEFAULT 4,
      current_dynamic_frequency INTEGER NOT NULL DEFAULT 2,
      allow_event_driven_production INTEGER NOT NULL DEFAULT 1,
      allow_autonomous_reschedule INTEGER NOT NULL DEFAULT 1,
      allow_autonomous_publish_without_per_video_approval INTEGER NOT NULL DEFAULT 1,
      require_ypp_min_score INTEGER NOT NULL DEFAULT 80,
      require_copyright_clearance INTEGER NOT NULL DEFAULT 1,
      require_channel_identity_match INTEGER NOT NULL DEFAULT 1,
      additional_spend_usd_max REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`
  ).run().catch(() => {});
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS omega_dynamic_publish_decisions (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT,
      decision_kind TEXT NOT NULL,
      operating_mode TEXT NOT NULL,
      initiated_by_agent_id TEXT NOT NULL,
      participating_agents_json TEXT NOT NULL DEFAULT '[]',
      outside_scheduled_meeting INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT UNIQUE,
      trigger_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      analytics_basis_json TEXT NOT NULL DEFAULT '{}',
      previous_value_json TEXT NOT NULL DEFAULT '{}',
      new_value_json TEXT NOT NULL DEFAULT '{}',
      guard_checks_json TEXT NOT NULL DEFAULT '{}',
      verdict TEXT NOT NULL,
      block_code TEXT,
      explanation_ar TEXT NOT NULL,
      execution_trace_id TEXT,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`
  ).run().catch(() => {});
}


export async function getChannelPublishPolicy(db, channelId) {
  await ensureDynamicPublishingTables(db);
  const row = await db.prepare(`SELECT * FROM omega_channel_publish_policies WHERE channel_id = ?`).bind(channelId).first().catch(() => null);
  if (row) return row;
  return {
    channel_id: channelId,
    daily_publish_limit: DYNAMIC_PUBLISHING_CONSTANTS.DEFAULT_DAILY_PUBLISH_LIMIT,
    min_daily_frequency: DYNAMIC_PUBLISHING_CONSTANTS.MIN_DAILY_FREQUENCY,
    max_daily_frequency: DYNAMIC_PUBLISHING_CONSTANTS.MAX_DAILY_FREQUENCY,
    current_dynamic_frequency: DYNAMIC_PUBLISHING_CONSTANTS.DEFAULT_DAILY_PUBLISH_LIMIT,
    allow_event_driven_production: 1,
    allow_autonomous_reschedule: 1,
    allow_autonomous_publish_without_per_video_approval: 1,
    require_ypp_min_score: DYNAMIC_PUBLISHING_CONSTANTS.MIN_YPP_SCORE,
    require_copyright_clearance: 1,
    require_channel_identity_match: 1,
    additional_spend_usd_max: 0,
  };
}


export async function persistDynamicDecision(db, rec) {
  await ensureDynamicPublishingTables(db);
  await db.prepare(
    `INSERT INTO omega_dynamic_publish_decisions
      (id, channel_id, episode_id, decision_kind, operating_mode, initiated_by_agent_id,
       participating_agents_json, outside_scheduled_meeting, idempotency_key,
       trigger_evidence_ids_json, analytics_basis_json, previous_value_json, new_value_json,
       guard_checks_json, verdict, block_code, explanation_ar, execution_trace_id,
       correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    rec.id, rec.channel_id, rec.episode_id || null, rec.decision_kind, rec.operating_mode,
    rec.initiated_by_agent_id, JSON.stringify(rec.participating_agents || []),
    rec.outside_scheduled_meeting ? 1 : 0, rec.idempotency_key || null,
    JSON.stringify(rec.trigger_evidence_ids || []),
    JSON.stringify(rec.analytics_basis || {}),
    JSON.stringify(rec.previous_value || {}),
    JSON.stringify(rec.new_value || {}),
    JSON.stringify(rec.guard_checks || {}),
    rec.verdict, rec.block_code || null, rec.explanation_ar,
    rec.execution_trace_id || null, rec.correlation_id, nowIso()
  ).run().catch(() => {});
}

/**
 * Strict Gate: Autonomous Dynamic Publishing Authority requires:
 *   1. Kill Switch OFF & Automatic Protection inactive
 *   2. Explicit LIVE_ADAPTIVE operating mode (NEVER expands LIVE_CANARY!)
 *   3. Validated Canary + mandatory >=24h observation gate passed
 *   4. Existing active authorized channel (NEVER activates paused channels!)
 */

export function buildVerifiedRuntimeIntelligenceSignature({
  operatingMode = 'LEGACY',
  traceId = null,
  provenanceClass = 'NOT_EXECUTED',
  modelUsed = 'deterministic',
  employeeId = 'AGT-10',
  employeeNameAr = '',
  channelId = '',
  channelStatus = '',
  executionState = '',
  modules = [],
} = {}) {
  const modsTxt = Array.isArray(modules) && modules.length ? modules.join('+') : 'none';
  const canon = getCanonicalEmployee(employeeId);
  const empTag = employeeNameAr ? `${canon.id}:${canon.name_ar}` : canon.id;
  const chTag = channelId ? ` | ch:${channelId}${channelStatus ? `(${channelStatus})` : ''}` : '';
  const execTag = executionState ? ` | ${executionState}` : '';
  return `🧬 [OMEGA 12.0 | ${operatingMode}${chTag} | ${traceId || 'NO_TRACE'} (${provenanceClass}) | ${modelUsed || 'deterministic'} | ${empTag} | ${modsTxt}${execTag}]`;
}

/**
 * Audit all 11 OMEGA Feature Flags against dependencies & safety requirements (Section 1).
 */
export function auditAllOmegaFeatureFlags(env = {}, { killSwitchActive = false } = {}) {
  const catalog = [
    { flag: 'OMEGA_ENABLED', dependency: 'none', note: 'Master fail-closed switch.' },
    { flag: 'OMEGA_EVIDENCE_LEDGER', dependency: 'D1 omega_evidence_ledger', note: 'Immutable provenance ledger ($0, 0 LLM).' },
    { flag: 'OMEGA_STRATEGY_REGISTRY', dependency: 'D1 omega_strategy_registry', note: 'Versioned strategy storage with rollback ($0, 0 LLM).' },
    { flag: 'OMEGA_EXPERIMENT_REGISTRY', dependency: 'D1 omega_experiments', note: 'Preregistered experiments with n=1 INCONCLUSIVE guard ($0).' },
    { flag: 'OMEGA_EVENT_BUS', dependency: 'D1 omega_events', note: 'Idempotent structured event bus ($0).' },
    { flag: 'OMEGA_RESEARCH_OPTIMIZER', dependency: 'Budget ceiling 5/ch/day & 10/global/day', note: 'Bounded <=2 rounds; experimental_verbose_multi_pass_formatter remains DISABLED per ablation.' },
    { flag: 'OMEGA_UPLOAD_RECONCILER', dependency: 'D1 omega_external_reconciliation', note: 'Prevents blind retries of uncertain uploads ($0).' },
    { flag: 'OMEGA_TELEGRAM_EXECUTIVE', dependency: 'CREATOR_TELEGRAM_WEBHOOK_SECRET + Founder chat ID', note: 'Founder-only executive office on @P2mediabot.' },
    { flag: 'OMEGA_CONTINUOUS_AUDIT', dependency: 'D1 omega_audit_runs + 0021 proof tables', note: '23:45 Cairo audit, 12-metric evolution, 15 employee profiles.' },
    { flag: 'OMEGA_SYNAPSE', dependency: 'D1 omega_synapse_*', note: 'Experience compiler, ACE playbooks, transfer & compression.' },
    { flag: 'OMEGA_FRACTAL', dependency: 'D1 omega_fractal_*', note: 'Skill graph, composition, distillation & anti-stagnation.' },
  ];
  const effectiveFlags = resolveOmegaFeatureFlags(env, { killSwitchActive });
  return catalog.map((item) => {
    const rawVal = String(env?.[`P2MEDIA_FF_${item.flag}`] ?? '').trim().toLowerCase();
    const configuredEnabled = rawVal === 'true' || rawVal === '1';
    const currentlyEnabled = effectiveFlags[item.flag] === true;
    return {
      ...item,
      configured_enabled: configuredEnabled,
      currently_enabled: currentlyEnabled,
      validated: false,
      safe_to_enable: false,
      verification_status: 'CONFIGURATION_ONLY_DEPENDENCIES_UNVERIFIED',
      recommended_action: currentlyEnabled ? 'VERIFY_RUNTIME_DEPENDENCIES' : 'KEEP_DISABLED',
    };
  });
}

/**
 * 5. Historical observations only. A published episode does not prove transfer,
 *    skill composition, or a measured cost saving. Do not mint those artifacts
 *    or reclassify prior records from this import.
 */
export async function ingestValidatedHistoricalEvidence(db, env, {
  channelId = 'tamanina_space',
  correlationId = '',
} = {}) {
  await ensureLiveActivationTables(db);
  const corr = correlationId || createCorrelationId('OMG-HIST');
  const now = nowIso();

  const chRow = await db.prepare(
    `SELECT id, name, subscribers, views_28d, watch_hours_28d, ctr_percent, avg_pct_viewed FROM creator_channels WHERE id = ?`
  ).bind(channelId).first().catch(() => null);
  const pubEps = (await db.prepare(
    `SELECT id, title_ar, hook_ar, ypp_score, youtube_video_id, youtube_url, script_json, created_at
       FROM creator_episodes
      WHERE channel_id = ? AND publish_status = 'published_youtube_verified'
      ORDER BY created_at DESC LIMIT 5`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  if (!chRow && pubEps.length === 0) {
    return {
      ok: true,
      channel_id: channelId,
      ingested_evidence_count: 0,
      ingested_knowledge_count: 0,
      ingested_synapse_count: 0,
      ingested_fractal_skills_count: 0,
      ingested_distillations_count: 0,
      fabricated_items: 0,
      status: 'NO_HISTORICAL_RECORDS_FOUND',
    };
  }

  let evCount = 0;
  let knwCount = 0;
  const createdIds = { evidence: [], knowledge: [], synapse: [], skills: [], distillations: [] };

  // 1. Ingest real live YouTube channel metrics as FACT evidence + institutional knowledge
  if (chRow && (Number(chRow.views_28d || 0) > 0 || Number(chRow.subscribers || 0) > 0)) {
    const ev = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'historical_youtube_channel_stats',
      metricName: 'channel_live_snapshot',
      metricValue: observedNumber(chRow.avg_pct_viewed),
      sampleSize: observedNumber(chRow.views_28d) ?? 0,
      provenance: {
        channel_id: chRow.id,
        subscribers: chRow.subscribers,
        views_28d: chRow.views_28d,
        watch_hours_28d: chRow.watch_hours_28d,
        ctr_percent: chRow.ctr_percent,
        avg_pct_viewed: chRow.avg_pct_viewed,
      },
      correlationId: corr,
    });
    evCount += 1;
    createdIds.evidence.push(ev.id);

    const kId = `KNW-HIST-STATS-${channelId}`;
    const kTitle = `إحصائيات محفوظة لقناة ${chRow.name}`;
    const kContent = `المشتركون: ${chRow.subscribers} | المشاهدات (28 يوم): ${chRow.views_28d} | ساعات المشاهدة: ${chRow.watch_hours_28d} | متوسط الاحتفاظ: ${chRow.avg_pct_viewed}% | Thumbnail Impression CTR (تصفح/بحث — ليس Shorts Feed Stayed-to-Watch): ${chRow.ctr_percent}% (يُعامل كمؤشر رصدي أولي فقط ما لم تتجاوز الانطباعات 1,000 انطباع؛ ممنوع التضحية بهوية القناة).`;
    if (!detectCrossChannelContamination(channelId, `${kTitle} ${kContent}`).contaminated) {
      const write = await db.prepare(
        `INSERT OR REPLACE INTO omega_knowledge
          (id, scope_type, scope_id, channel_id, knowledge_class, topic_key, title_ar, content_ar,
           content_hash, provenance_json, confidence, limitations_ar, source_ref_id, quarantined,
           embedding_version, vector_json, observed_at, created_at, updated_at)
         VALUES (?, 'CHANNEL', ?, ?, 'FACT', 'channel_live_stats', ?, ?, ?, ?, 0.95, ?, ?, 0, 'char_ngram_v1', ?, ?, ?, ?)`
      ).bind(
        kId, channelId, channelId, kTitle, kContent,
        `hist_stats_${channelId}_${chRow.subscribers}_${chRow.views_28d}`,
        JSON.stringify({ source: 'creator_channels', evidence_class: 'HISTORICAL_OBSERVATION', agent_id: 'AGT-03', evidence_ids: [ev.id], ctr_metric_definition: 'thumbnail_impression_ctr_not_shorts_feed' }),
        'أرقام YouTube Analytics تتأخر 24-48 ساعة طبيعياً؛ وThumbnail Impression CTR يختلف عن معدل البقاء في Shorts Feed.',
        ev.id,
        JSON.stringify(buildCharNgramVector(`${kTitle} ${kContent}`)),
        now, now, now
      ).run();
      if (write?.success === false) throw new Error('OMEGA_HISTORICAL_KNOWLEDGE_WRITE_FAILED');
      if (write?.meta?.changes !== 0) {
        knwCount += 1;
        createdIds.knowledge.push(kId);
      }
    }
  }

  for (const ep of pubEps.slice(0, 2)) {
    if (!ep.youtube_video_id) continue;
    const sc = safeJsonParse(ep.script_json, {});
    const storedScore = observedNumber(ep.ypp_score);
    const score = storedScore !== null && storedScore >= 0 && storedScore <= 100 ? storedScore : null;
    const ev = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'historical_published_episode',
      metricName: 'ypp_score',
      metricValue: score,
      sampleSize: score === null ? 0 : 1,
      provenance: {
        evidence_class: 'HISTORICAL_OBSERVATION',
        source: 'creator_episodes',
        episode_id: ep.id,
        youtube_video_id: ep.youtube_video_id,
        youtube_url: ep.youtube_url || null,
        engine: sc.production_engine || sc.visual_engine || null,
        ypp_score_observed: score !== null,
      },
      correlationId: corr,
    });
    evCount += 1;
    createdIds.evidence.push(ev.id);
  }

  return {
    ok: true,
    channel_id: channelId,
    ingested_evidence_count: evCount,
    ingested_knowledge_count: knwCount,
    ingested_synapse_count: 0,
    ingested_fractal_skills_count: 0,
    ingested_distillations_count: 0,
    status: 'HISTORICAL_OBSERVATIONS_ONLY',
    created_ids: createdIds,
    fabricated_items: 0,
    correlation_id: corr,
  };
}


export async function executeP0NonDestructiveRecovery(db, env, {
  channelId = 'tamanina_space',
  restoreEpisodes = [],
  quarantineMemoryIds = [],
  actor = 'founder_authorized_p0_recovery',
  correlationId = '',
} = {}) {
  await ensureLiveActivationTables(db);
  const now = nowIso();
  const corr = correlationId || createCorrelationId('OMG-P0REC');
  const restoredEpisodes = [];
  const quarantinedMemories = [];
  const quarantinedKnowledge = [];

  for (const item of (Array.isArray(restoreEpisodes) ? restoreEpisodes : [])) {
    const epId = String(item?.episode_id || '').trim();
    const expectedTitle = String(item?.restore_title_ar || '').trim();
    if (!epId || !expectedTitle) continue;
    if (detectCrossChannelContamination(channelId, expectedTitle).contaminated) continue;
    const row = await db.prepare(
      `SELECT id, channel_id, title_ar, publish_status, ctr_rescue_count, youtube_video_id FROM creator_episodes WHERE id = ? AND channel_id = ?`
    ).bind(epId, channelId).first().catch(() => null);
    if (!row || row.youtube_video_id || row.publish_status === 'published_youtube_verified') continue;
    await writeOmegaAuditLog(db, {
      action: 'p0_episode_title_restored',
      actor,
      channelId,
      targetId: epId,
      correlationId: corr,
      detail: {
        previous_contaminated_title_ar: row.title_ar,
        previous_ctr_rescue_count: row.ctr_rescue_count,
        restored_title_ar: expectedTitle,
        publish_status: row.publish_status,
      },
    }).catch(() => {});
    await db.prepare(
      `UPDATE creator_episodes SET title_ar = ?, ctr_rescue_count = 0, updated_at = ? WHERE id = ? AND channel_id = ?`
    ).bind(expectedTitle, now, epId, channelId).run();
    restoredEpisodes.push({ episode_id: epId, previous_title_ar: row.title_ar, restored_title_ar: expectedTitle });
  }

  // Scan ALL creator_agent_memory rows for channelId: quarantine both explicit IDs AND any detected cross-channel contamination (non-destructive!)
  const memRows = (await db.prepare(
    `SELECT id, agent_id, memory_type, title_ar, lesson_ar, importance FROM creator_agent_memory WHERE channel_id = ?`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const explicitMemSet = new Set((Array.isArray(quarantineMemoryIds) ? quarantineMemoryIds : []).map(String));
  for (const m of memRows) {
    const contam = detectCrossChannelContamination(channelId, `${m.title_ar || ''} ${m.lesson_ar || ''}`);
    const shouldQuarantine = (contam.contaminated || explicitMemSet.has(m.id)) && !String(m.memory_type || '').startsWith('quarantined');
    if (!shouldQuarantine) continue;
    await writeOmegaAuditLog(db, {
      action: 'p0_memory_quarantined_non_destructive',
      actor,
      channelId,
      targetId: m.id,
      correlationId: corr,
      detail: {
        original_memory_type: m.memory_type,
        original_importance: m.importance,
        title_ar: m.title_ar,
        lesson_ar: m.lesson_ar,
        contamination: contam,
      },
    }).catch(() => {});
    await db.prepare(
      `UPDATE creator_agent_memory SET memory_type = 'quarantined_p0_contamination', importance = 0, updated_at = ? WHERE id = ? AND channel_id = ?`
    ).bind(now, m.id, channelId).run();
    quarantinedMemories.push({ id: m.id, title_ar: m.title_ar, reason: contam.reason || 'EXPLICIT_P0_QUARANTINE' });
  }

  // Non-destructively quarantine any contaminated omega_knowledge rows while preserving originals
  const knwRows = (await db.prepare(
    `SELECT id, title_ar, content_ar, quarantined FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  for (const k of knwRows) {
    const contam = detectCrossChannelContamination(channelId, `${k.title_ar || ''} ${k.content_ar || ''}`);
    if (!contam.contaminated) continue;
    await db.prepare(
      `UPDATE omega_knowledge SET quarantined = 1, quarantine_reason = ?, updated_at = ? WHERE id = ?`
    ).bind(contam.reason, now, k.id).run().catch(() => {});
    quarantinedKnowledge.push({ id: k.id, reason: contam.reason });
  }

  // Non-destructively archive & replace contaminated salma_learning_findings for this channel
  const salmaRows = (await db.prepare(
    `SELECT id, target_agent_id, dimension_key, finding_ar, actionable_recommendation_ar FROM salma_learning_findings WHERE channel_id = ?`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  let sanitizedSalmaCount = 0;
  for (const sf of salmaRows) {
    const contam = detectCrossChannelContamination(channelId, `${sf.finding_ar || ''} ${sf.actionable_recommendation_ar || ''}`);
    if (!contam.contaminated) continue;
    await writeOmegaAuditLog(db, {
      action: 'p0_salma_finding_quarantined',
      actor,
      channelId,
      targetId: sf.id,
      correlationId: corr,
      detail: { original: sf, contamination: contam },
    }).catch(() => {});
    await db.prepare(
      `UPDATE salma_learning_findings SET actionable_recommendation_ar = ?, confidence_level = 'quarantined_remediated' WHERE id = ? AND channel_id = ?`
    ).bind(
      `[مُعالَج P0 — عزل القناة] الالتزام الكامل بالهوية البصرية ودستور قناة ${channelId} (ممنوع استعارة عناصر قنوات أخرى).`,
      sf.id,
      channelId
    ).run().catch(() => {});
    sanitizedSalmaCount += 1;
  }

  const reingest = await ingestValidatedHistoricalEvidence(db, env, { channelId, correlationId: corr });

  return {
    ok: true,
    non_destructive: true,
    original_evidence_preserved_in_audit_log: true,
    channel_id: channelId,
    restored_episodes: restoredEpisodes,
    quarantined_memories: quarantinedMemories,
    quarantined_knowledge: quarantinedKnowledge,
    sanitized_salma_findings_count: sanitizedSalmaCount,
    refreshed_historical_knowledge: reingest,
    correlation_id: corr,
  };
}

/**
 * Auditable, non-destructive quarantine of unauthorized `omega_tasks`
 * (using the real D1 column `error_msg`, preserving original rows cleanly).
 */
export async function quarantineUnauthorizedOmegaTasks(db, {
  taskIds = [],
  taskTypes = [],
  actor = 'founder_p0_containment',
  reason = 'P0_UNAUTHORIZED_HARDCODED_HANDLER_TASK',
  correlationId = '',
} = {}) {
  await ensureLiveActivationTables(db);
  const now = nowIso();
  const corr = correlationId || createCorrelationId('OMG-TSK-QRN');
  const allTasks = (await db.prepare(
    `SELECT id, channel_id, task_type, status, correlation_id, error_msg, created_at, updated_at FROM omega_tasks ORDER BY created_at DESC LIMIT 100`
  ).all().catch(() => ({ results: [] })))?.results || [];

  const idSet = new Set((Array.isArray(taskIds) ? taskIds : []).map((x) => String(x || '').trim()).filter(Boolean));
  const typeSet = new Set((Array.isArray(taskTypes) ? taskTypes : []).map((x) => String(x || '').trim()).filter(Boolean));
  const cancelled = [];

  for (const t of allTasks) {
    const match = idSet.has(t.id) || typeSet.has(t.task_type);
    if (!match || t.status === 'CANCELLED_UNAUTHORIZED_P0') continue;
    await writeOmegaAuditLog(db, {
      actor,
      action: 'P0_UNAUTHORIZED_TASK_CANCELLED',
      channelId: t.channel_id || 'ALL',
      correlationId: corr,
      outcome: 'CANCELLED_UNAUTHORIZED_P0',
      detail: { task_id: t.id, task_type: t.task_type, previous_status: t.status, reason },
    }).catch(() => {});
    await db.prepare(
      `UPDATE omega_tasks SET status = 'CANCELLED_UNAUTHORIZED_P0', error_msg = ?, updated_at = ? WHERE id = ?`
    ).bind(String(reason).slice(0, 240), now, t.id).run();
    cancelled.push({ id: t.id, channel_id: t.channel_id, task_type: t.task_type, previous_status: t.status, new_status: 'CANCELLED_UNAUTHORIZED_P0' });
  }

  return {
    ok: true,
    non_destructive: true,
    original_rows_preserved: true,
    total_scanned: allTasks.length,
    cancelled_count: cancelled.length,
    cancelled_tasks: cancelled,
    remaining_tasks: allTasks.filter((t) => !cancelled.some((c) => c.id === t.id)).slice(0, 25),
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// Section 10 — Durable Cross-Layer Orchestration Across All 12 OMEGA Layers
// ---------------------------------------------------------------------------

