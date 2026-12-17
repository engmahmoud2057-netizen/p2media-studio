/**
 * OMEGA 12 FORGE — Intelligence Lab (`forge/intelligence/intelligence_lab.mjs`)
 * =============================================================================
 * Dedicated laboratory for improving cognitive capabilities across all 12 OMEGA layers
 * (including FORGE itself) via the strict 10-stage scientific workflow:
 *   1. Baseline -> 2. Limitation Diagnosis -> 3. Independent Hypothesis ->
 *   4. Controlled Experiment -> 5. Isolated Candidate Implementation ->
 *   6. Fresh Unseen Case Evaluation -> 7. Improvement / Regression Measurement ->
 *   8. SYNAPSE Recording -> 9. FRACTAL Skill Extraction ->
 *   10. Knowledge Promotion & Founder Approval.
 *
 * NEVER alters frozen V4 or active V5 protocols.
 */

import { computeCia100xSnapshot } from '../skills/cia_100x_metrics.mjs';
import {
  SYNAPSE_V2_CONFIG,
  recordAutonomousLearning,
  selectSynapseV2AdvisoryHints,
} from '../../functions/_omega-synapse-layer.js';

export { SYNAPSE_V2_CONFIG, recordAutonomousLearning, selectSynapseV2AdvisoryHints };

export const INTELLIGENCE_LAB_STAGES = Object.freeze([
  'BASELINE',
  'LIMITATION_DIAGNOSIS',
  'INDEPENDENT_HYPOTHESIS',
  'CONTROLLED_EXPERIMENT',
  'ISOLATED_CANDIDATE',
  'FRESH_UNSEEN_EVALUATION',
  'IMPROVEMENT_REGRESSION_MEASUREMENT',
  'SYNAPSE_RECORDING',
  'FRACTAL_SKILL_EXTRACTION',
  'KNOWLEDGE_PROMOTION_FOUNDER_GATE',
]);

export const FORBIDDEN_FROZEN_PROTOCOLS = new Set([
  'CONF-20261215-V4',
  'CONF-20261215-V5-CONFIRMATORY',
]);

/**
 * Diagnose institutional traces/failures and produce a structured, non-contaminating
 * cognitive improvement experiment plan for any of the 12 OMEGA layers.
 */
export function buildCognitiveImprovementPlan({
  targetLayer = 'L05_SYNAPSE_EXPERIENCE_TRANSFER',
  campaignId = 'CONF-OMEGA12-FORGE-ABCD',
  baselinePassRatePct = 0,
  observedFailureModes = [],
  hypothesisAr = '',
  proposerEmployeeId = 'AGT-11',
  arxivReferences = [],
  ciaInputs = {},
} = {}) {
  if (FORBIDDEN_FROZEN_PROTOCOLS.has(String(campaignId || '').trim())) {
    return {
      ok: false,
      code: 'FROZEN_OMEGA11_PROTOCOL_MODIFICATION_FORBIDDEN',
    };
  }
  const cleanFailures = (observedFailureModes || []).slice(0, 10);
  const ciaSnapshot = computeCia100xSnapshot(ciaInputs);

  return {
    ok: true,
    lab: 'OMEGA_INTELLIGENCE_LAB',
    target_layer: targetLayer,
    campaign_id: campaignId,
    proposer_employee_id: proposerEmployeeId,
    workflow_stages: INTELLIGENCE_LAB_STAGES,
    current_stage: 'CONTROLLED_EXPERIMENT',
    experiment_plan: {
      baseline_pass_rate_pct: Number(baselinePassRatePct || 0),
      diagnosed_limitations: cleanFailures,
      hypothesis_ar: String(hypothesisAr || 'اختبار تحسين معرفي معزول على حالات غير مرئية جديدة لقياس الفرق السببي الصافي دون انحدار.'),
      arms: [
        { id: 'A_BASE_QUALIFIED', label: 'Qualified Base Model (Gemini/DeepSeek floor)' },
        { id: 'B_OMEGA11', label: 'OMEGA 11 Baseline' },
        { id: 'C_OMEGA12_FORGE', label: 'OMEGA 12 with FORGE' },
        { id: 'D_OMEGA12_FORGE_ACCUMULATED', label: 'OMEGA 12 with FORGE + Accumulated Reusable Inventions' },
      ],
      fresh_unseen_holdouts_required: true,
      regression_guard_required: true,
      requires_founder_promotion_approval: true,
      arxiv_references: (arxivReferences || []).slice(0, 5),
      frozen_v4_v5_untouched: true,
      cost_usd: 0,
    },
    cia_100x_snapshot: ciaSnapshot,
  };
}

/**
 * Evaluate Candidate vs Baseline on fresh unseen cases with strict improvement/regression measurement.
 */
export function evaluateCognitiveCandidate({
  baselineResults = [],
  candidateResults = [],
  minImprovementPp = 5.0,
} = {}) {
  const n = Math.min(baselineResults.length, candidateResults.length);
  if (n === 0) {
    return { ok: false, code: 'EMPTY_EVALUATION_SAMPLE', verdict: 'INCONCLUSIVE' };
  }
  let basePass = 0;
  let candPass = 0;
  let regressions = 0;
  let improvements = 0;

  for (let i = 0; i < n; i += 1) {
    const b = Boolean(baselineResults[i]?.passed);
    const c = Boolean(candidateResults[i]?.passed);
    if (b) basePass += 1;
    if (c) candPass += 1;
    if (b && !c) regressions += 1;
    if (!b && c) improvements += 1;
  }

  const basePct = Number(((basePass / n) * 100).toFixed(2));
  const candPct = Number(((candPass / n) * 100).toFixed(2));
  const deltaPp = Number((candPct - basePct).toFixed(2));
  const regressionFree = regressions === 0;
  const eligibleForSynapseFractal = deltaPp >= minImprovementPp && regressions <= improvements;

  return {
    ok: true,
    sample_size: n,
    baseline_pass_rate_pct: basePct,
    candidate_pass_rate_pct: candPct,
    delta_pp: deltaPp,
    improvements,
    regressions,
    regression_free: regressionFree,
    eligible_for_synapse_and_fractal: eligibleForSynapseFractal,
    verdict: deltaPp < 0
      ? 'REJECTED_NEGATIVE_TRANSFER'
      : eligibleForSynapseFractal
        ? 'CANDIDATE_IMPROVED_PENDING_FOUNDER_PROMOTION'
        : 'INCONCLUSIVE_INSUFFICIENT_GAIN',
  };
}

/**
 * Section 06 — Live Operational Diagnosis (`diagnoseInstitutionalCognitiveFailures`)
 * Connects Intelligence Lab directly to real institutional failures, recurring reasoning errors,
 * QA rejections, and SYNAPSE negative-transfer anomalies in D1 — strictly refusing to touch
 * frozen V4 or active V5 protocols and preserving G16/Founder promotion rules (`CANDIDATE` only).
 */
export async function diagnoseInstitutionalCognitiveFailures(db, {
  channelId = 'tamanina_space',
  lookbackHours = 72,
  campaignId = 'CONF-OMEGA12-FORGE-AUTO',
  withdrawSevereNegativeTransfer = true,
  correlationId = '',
} = {}) {
  if (FORBIDDEN_FROZEN_PROTOCOLS.has(String(campaignId || '').trim())) {
    return {
      ok: false,
      code: 'FROZEN_OMEGA11_PROTOCOL_MODIFICATION_FORBIDDEN',
      frozen_v4_v5_untouched: true,
    };
  }
  if (!db) {
    return { ok: false, code: 'DB_UNAVAILABLE', frozen_v4_v5_untouched: true };
  }

  const safeHours = Math.max(1, Math.min(720, Number(lookbackHours || 72)));
  const cutoffIso = new Date(Date.now() - safeHours * 3600 * 1000).toISOString();

  const [traceErrRes, qaBlockedRes, negTransferRes, totalTracesRes, expRowsRes, slowTgRes, stuckChkRes, staleWdRes, failedOutboxRes] = await Promise.all([
    db.prepare(
      `SELECT observed_outcome, fallback_reason, COUNT(*) AS cnt
         FROM omega_execution_traces
        WHERE channel_id = ? AND created_at >= ?
          AND (observed_outcome IN ('BLOCKED', 'FAILED', 'OUTCOME_UNVERIFIED', 'NOT_EXECUTED')
               OR (fallback_reason IS NOT NULL AND TRIM(fallback_reason) != ''))
        GROUP BY observed_outcome, fallback_reason
        ORDER BY cnt DESC LIMIT 12`
    ).bind(String(channelId), cutoffIso).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, title_ar, remediation_count, updated_at
         FROM creator_episodes
        WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' AND updated_at >= ?
        ORDER BY updated_at DESC LIMIT 8`
    ).bind(String(channelId), cutoffIso).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, experience_id, source_agent_id, target_agent_id, status, delta_score, created_at
         FROM omega_synapse_transfers
        WHERE source_channel_id = ? AND (status = 'REJECTED' OR (delta_score IS NOT NULL AND delta_score < 0))
        ORDER BY created_at DESC LIMIT 12`
    ).bind(String(channelId)).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN observed_outcome IN ('EXECUTED', 'COMPLETED', 'SUCCESS', 'DELIVERED') THEN 1 ELSE 0 END) AS ok_cnt
         FROM omega_execution_traces
        WHERE channel_id = ? AND created_at >= ?`
    ).bind(String(channelId), cutoffIso).first().catch(() => ({ total: 0, ok_cnt: 0 })),
    db.prepare(
      `SELECT id, status, original_experience_json, compressed_summary_ar
         FROM omega_synapse_experiences
        WHERE channel_scope = ? AND status IN ('CANDIDATE', 'VALIDATED')
        ORDER BY updated_at DESC LIMIT 30`
    ).bind(String(channelId)).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT execution_id, employee_id, CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) AS latency_ms, created_at
         FROM omega_execution_traces
        WHERE channel_id = ? AND created_at >= ?
          AND json_extract(original_decision_json, '$.route') LIKE 'telegram%'
          AND CAST(COALESCE(json_extract(resource_consumption_json, '$.latency_ms'), 0) AS INTEGER) > 60000
        ORDER BY latency_ms DESC LIMIT 10`
    ).bind(String(channelId), cutoffIso).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, employee_id, status, last_error, created_at, updated_at
         FROM omega_reasoning_checkpoints
        WHERE channel_id = ? AND capability = 'private_telegram'
          AND status IN ('TG_RUNNING', 'TG_WAITING', 'TG_INLINE_RUNNING')
          AND datetime(updated_at) <= datetime('now', '-5 minutes')
        ORDER BY updated_at ASC LIMIT 10`
    ).bind(String(channelId)).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, task_type, status, updated_at
         FROM omega_tasks
        WHERE channel_id = ? AND status IN ('RUNNING', 'IN_PROGRESS')
          AND datetime(updated_at) <= datetime('now', '-25 minutes')
        ORDER BY updated_at ASC LIMIT 10`
    ).bind(String(channelId)).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, category, status, retry_count, last_error, created_at
         FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status IN ('FAILED_RETRYABLE', 'DELIVERY_UNCONFIRMED', 'FAILED')
          AND created_at >= ?
        ORDER BY created_at DESC LIMIT 10`
    ).bind(String(channelId), cutoffIso).all().catch(() => ({ results: [] })),
  ]);

  const slowTelegramTraces = (slowTgRes?.results || []).map((r) => ({
    execution_id: r.execution_id,
    employee_id: r.employee_id,
    latency_ms: Number(r.latency_ms || 0),
    created_at: r.created_at,
  }));
  const stuckTelegramCheckpoints = (stuckChkRes?.results || []).map((r) => ({
    checkpoint_id: r.id,
    employee_id: r.employee_id,
    status: r.status,
    last_error: r.last_error || null,
    updated_at: r.updated_at,
  }));
  const staleWorkdayTasks = (staleWdRes?.results || []).map((r) => ({
    task_id: r.id,
    task_type: r.task_type,
    status: r.status,
    updated_at: r.updated_at,
  }));
  const failedReportDeliveries = (failedOutboxRes?.results || []).map((r) => ({
    outbox_id: r.id,
    category: r.category,
    status: r.status,
    retry_count: Number(r.retry_count || 0),
    last_error: r.last_error || null,
    created_at: r.created_at,
  }));

  const recurringErrors = [
    ...(traceErrRes?.results || []).map((r) => ({
      observed_outcome: r.observed_outcome || 'UNKNOWN',
      fallback_reason: r.fallback_reason || 'NONE',
      occurrences: Number(r.cnt || 0),
    })),
    ...(slowTelegramTraces.length > 0 ? [{
      observed_outcome: 'TELEGRAM_LATENCY_EXCEEDED',
      fallback_reason: `MAX_LATENCY_MS_${slowTelegramTraces[0].latency_ms}`,
      occurrences: slowTelegramTraces.length,
    }] : []),
    ...(stuckTelegramCheckpoints.length > 0 ? [{
      observed_outcome: 'TELEGRAM_CHECKPOINT_STUCK',
      fallback_reason: `${stuckTelegramCheckpoints[0].status}:${stuckTelegramCheckpoints[0].checkpoint_id}`,
      occurrences: stuckTelegramCheckpoints.length,
    }] : []),
    ...(staleWorkdayTasks.length > 0 ? [{
      observed_outcome: 'WORKDAY_STALE_TASK',
      fallback_reason: `${staleWorkdayTasks[0].status}:${staleWorkdayTasks[0].task_id}`,
      occurrences: staleWorkdayTasks.length,
    }] : []),
    ...(failedReportDeliveries.length > 0 ? [{
      observed_outcome: 'REPORT_DELIVERY_FAILURE',
      fallback_reason: `${failedReportDeliveries[0].category}:${failedReportDeliveries[0].status}:${failedReportDeliveries[0].outbox_id}`,
      occurrences: failedReportDeliveries.length,
    }] : []),
  ];
  const qaBlocked = qaBlockedRes?.results || [];
  const negTransfers = (negTransferRes?.results || []).map((t) => ({
    transfer_id: t.id,
    experience_id: t.experience_id,
    source_agent_id: t.source_agent_id,
    target_agent_id: t.target_agent_id,
    status: t.status,
    delta_score: t.delta_score !== null && t.delta_score !== undefined ? Number(t.delta_score) : null,
  }));

  // Also detect negative-transfer metadata stored on omega_synapse_experiences
  const severeNegativeExpIds = new Set();
  for (const nt of negTransfers) {
    if (nt.experience_id && (nt.delta_score !== null && nt.delta_score <= -0.1)) {
      severeNegativeExpIds.add(nt.experience_id);
    }
  }
  for (const exp of (expRowsRes?.results || [])) {
    const orig = (() => { try { return JSON.parse(exp.original_experience_json || '{}'); } catch { return {}; } })();
    const negCnt = Number(orig?.negative_transfer_count || 0);
    const avgDelta = Number(orig?.avg_transfer_delta_pp ?? 0);
    if (negCnt >= SYNAPSE_V2_CONFIG.negative_transfer_suppress_count || avgDelta <= SYNAPSE_V2_CONFIG.negative_transfer_suppress_delta_pp) {
      severeNegativeExpIds.add(exp.id);
      if (!negTransfers.some((t) => t.experience_id === exp.id)) {
        negTransfers.push({
          transfer_id: null,
          experience_id: exp.id,
          source_agent_id: null,
          target_agent_id: null,
          status: 'NEGATIVE_TRANSFER_DETECTED',
          delta_score: avgDelta,
          negative_transfer_count: negCnt,
        });
      }
    }
  }

  // Selective negative-transfer withdrawal for severe CANDIDATE experiences (preserving VALIDATED Founder-approved records for explicit audit!)
  const withdrawnNegativeTransferIds = [];
  if (withdrawSevereNegativeTransfer && severeNegativeExpIds.size > 0) {
    const now = new Date().toISOString();
    for (const expId of severeNegativeExpIds) {
      const upd = await db.prepare(
        `UPDATE omega_synapse_experiences
            SET status = 'INVALIDATED',
                invalidation_reason = 'NEGATIVE_TRANSFER_WITHDRAWN_BY_INTELLIGENCE_LAB',
                updated_at = ?
          WHERE id = ? AND channel_scope = ? AND status = 'CANDIDATE'`
      ).bind(now, expId, String(channelId)).run().catch(() => null);
      if (upd?.success === true && Number(upd?.meta?.changes) === 1) {
        withdrawnNegativeTransferIds.push(expId);
      }
    }
  }

  const observedFailureModes = [
    ...recurringErrors.map((e) => `trace_error:${e.observed_outcome}:${e.fallback_reason} (x${e.occurrences})`),
    ...qaBlocked.map((ep) => `qa_blocked:${ep.id} (remediations=${Number(ep.remediation_count || 0)})`),
    ...negTransfers.map((nt) => `negative_transfer:${nt.experience_id || nt.transfer_id} (delta=${nt.delta_score ?? 'N/A'})`),
  ];

  const totalTraces = Number(totalTracesRes?.total || 0);
  const okTraces = Number(totalTracesRes?.ok_cnt || 0);
  const baselinePassRatePct = totalTraces > 0 ? Number(((okTraces / totalTraces) * 100).toFixed(2)) : 0;

  const targetLayer = negTransfers.length > 0
    ? 'L05_SYNAPSE_EXPERIENCE_TRANSFER'
    : qaBlocked.length > 0
      ? 'L07_CREATIVE_QUALITY_EVALUATION'
      : 'L04_INSTITUTIONAL_REASONING';

  const hypothesisAr = negTransfers.length > 0
    ? `تشديد بوابة الانتقاء وتلاشي النقل السلبي في SYNAPSE v2 بعد رصد ${negTransfers.length} حالة نقل سلبي (سُحب منها ${withdrawnNegativeTransferIds.length} مرشح) سيمنع تدهور جودة الاستدلال في الحالات الجديدة.`
    : observedFailureModes.length > 0
      ? `معالجة الأخطاء المتكررة المرصودة (${observedFailureModes.slice(0, 3).join(' | ')}) عبر اختبار معزول على حالات غير مرئية جديدة سيرفع معدل النجاح الفعلي فوق ${baselinePassRatePct}%.`
      : 'لا توجد إخفاقات معرفية متكررة في نافذة الرصد الحالية؛ يستمر الرصد السلبي بلا تعديلات عشوائية.';

  const improvementPlan = buildCognitiveImprovementPlan({
    targetLayer,
    campaignId,
    baselinePassRatePct,
    observedFailureModes,
    hypothesisAr,
    proposerEmployeeId: 'AGT-11',
    ciaInputs: {
      verifiedSkillsCount: (expRowsRes?.results || []).filter((e) => e.status === 'VALIDATED').length,
      elapsedDays: safeHours / 24,
      transferAttempts: Math.max(negTransfers.length, 0),
      transferSuccesses: 0,
    },
  });

  // Record a CANDIDATE operational learning when genuine failures or negative-transfer cases were diagnosed
  let learningCandidateId = null;
  if (observedFailureModes.length > 0) {
    const learnRes = await recordAutonomousLearning(db, {
      channelId: String(channelId),
      employeeId: 'AGT-11',
      problemContextAr: `تشخيص مختبر الذكاء (Intelligence Lab) خلال آخر ${safeHours} ساعة لقناة ${channelId}: رصد ${observedFailureModes.length} نمط فشل/نقل سلبي.`,
      lessonAr: hypothesisAr,
      evidenceIds: [
        ...qaBlocked.map((ep) => ep.id),
        ...negTransfers.map((nt) => nt.experience_id || nt.transfer_id).filter(Boolean),
        `intel_lab_diag:${channelId}:${cutoffIso.slice(0, 10)}`,
      ].slice(0, 8),
      confidence: 0.7,
      limitationsAr: 'مرشح تشخيصي من Intelligence Lab — يخضع للتحقق المستقل وبوابة G16/المؤسس قبل أي ترقية.',
      correlationId: correlationId || `INTLAB-${Date.now()}`,
    }).catch(() => null);
    learningCandidateId = learnRes?.experience_id || null;
  }

  return {
    ok: true,
    lab: 'OMEGA_INTELLIGENCE_LAB',
    channel_id: String(channelId),
    lookback_hours: safeHours,
    status: observedFailureModes.length > 0 ? 'FAILURES_DIAGNOSED_PLAN_GENERATED' : 'HEALTHY_NO_RECURRING_FAILURES',
    baseline_pass_rate_pct: baselinePassRatePct,
    total_traces_inspected: totalTraces,
    recurring_reasoning_errors: recurringErrors,
    qa_blocked_count: qaBlocked.length,
    qa_blocked_episode_ids: qaBlocked.map((e) => e.id),
    negative_transfer_cases: negTransfers,
    withdrawn_negative_transfer_ids: withdrawnNegativeTransferIds,
    diagnosed_failure_modes: observedFailureModes,
    improvement_plan: improvementPlan,
    learning_candidate_id: learningCandidateId,
    frozen_v4_v5_untouched: true,
    additional_spend_usd: 0,
  };
}
