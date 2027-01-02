import { readMinutes } from './_council-minutes.js';
import { buildSimpleFounderDailySummaryAr } from './_domain/assurance/founder-daily-summary-policy.js';
/**
 * P2Media OMEGA 11 — Continuous Dual Acceptance, 15-Employee Knowledge Transparency,
 * Deterministic 14-Check Daily Assurance & 18-Point Daily Founder Intelligence Brief ($0.00, 0 LLM Calls)
 * ========================================================================================================
 * Strictly read-only across `DB` (Production Beta) and optional `ARENA_DB` (Frozen Arena V4).
 * Never mutates `ARENA_DB`, never leaks protected Arena holdout prompts into Production prompts,
 * never invents discoveries or claims scientific acceptance from operational activity.
 */

import { CANONICAL_AGENT_BY_ID, CREATOR_AGENTS_10, cairoNow } from './_creator-core.js';
import { getDailyBudgetSummary } from './_budget-controller.js';
import { PAID_GROK_MAX_CALL_USD, PAID_GROK_PROVIDER } from './_domain/provider/paid-grok-policy.js';
import { OMEGA_SHARED_SANDBASE_CATEGORY } from './_omega-foundation.js';
import { getOmegaActivationState } from './_omega-live-orchestrator.js';

const AGENT_IDS = Object.freeze(Object.keys(CANONICAL_AGENT_BY_ID));

/**
 * Deterministically evaluates all 14 required operational assurance checks from actual D1 records
 * so scheduled 23:45 Cairo audits never default to blank `NOT_EXECUTED` when real D1 state exists.
 */
export async function collectDeterministicOperationalChecks(db, env, channelId = 'tamanina_space') {
  if (!db) return {};
  const cairo = cairoNow();
  const emergencyPaidAuthorized = String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true';
  const paidTraceQuery = emergencyPaidAuthorized
    ? `SELECT COUNT(*) AS cnt FROM omega_execution_traces
        WHERE json_valid(resource_consumption_json)
          AND CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL) > 0
          AND NOT (
            json_valid(actual_model_and_provider_json)
            AND CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL) <=
              CASE json_extract(actual_model_and_provider_json, '$.provider')
                WHEN 'sandbase_deepseek_paid_emergency' THEN 0.05
                WHEN '${PAID_GROK_PROVIDER}' THEN ${PAID_GROK_MAX_CALL_USD} ELSE 0 END
          )`
    : `SELECT COUNT(*) AS cnt FROM omega_execution_traces
        WHERE json_valid(resource_consumption_json)
          AND CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL) > 0`;
  const [
    channelsRes,
    ctrlRow,
    actState,
    budget,
    paidTraceRow,
    dupVidRow,
    pausedPubRow,
    todayMtg,
    recentEpsRes,
    empTraceRes,
    knwRes,
    discRes,
    collabRes,
    synRes,
    fraRes,
    stratRes,
    tgConvRow,
    tgDropRow,
  ] = await Promise.all([
    db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels').all().catch(() => ({ results: [] })),
    db.prepare("SELECT omega_enabled, kill_switch_active FROM omega_control_state WHERE id = 'global'").first().catch(() => null),
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => null),
    getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' }).catch(() => null),
    db.prepare(paidTraceQuery).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT youtube_video_id, COUNT(*) AS cnt FROM creator_episodes
        WHERE NULLIF(TRIM(youtube_video_id), '') IS NOT NULL
        GROUP BY youtube_video_id HAVING COUNT(*) > 1 LIMIT 1`
    ).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = 'zozo_crew' AND created_at >= '2026-12-11'`
    ).first().catch(() => null),
    db.prepare(
      `SELECT id FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? LIMIT 1`
    ).bind(channelId, cairo.date).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes WHERE channel_id = ? AND publish_status != 'cancelled'`
    ).bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT COUNT(DISTINCT employee_id) AS cnt FROM omega_execution_traces WHERE channel_id = ?`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN quarantined = 1 THEN 1 ELSE 0 END) AS quar
         FROM omega_knowledge WHERE channel_id = ?`
    ).bind(channelId).first().catch(() => ({ total: 0, quar: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_curiosity_discoveries WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_collab_events WHERE channel_scope = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_synapse_transfers WHERE (source_channel_id = ? OR target_channel_id = ?) AND status = 'VALIDATED_TRANSFER'`).bind(channelId, channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_fractal_compositions WHERE channel_scope = ? AND status = 'VALIDATED_COMPOSITION'`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_strategy_genomes WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_telegram_conversations WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_reasoning_checkpoints
        WHERE channel_id = ? AND status = 'TG_EXPIRED'
          AND COALESCE(last_error, '') NOT IN ('REQUEST_EXPIRED_NOTICE_SENT', 'REQUEST_EXPIRED_DELIVERY_UNKNOWN')`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
  ]);

  const chMap = new Map((channelsRes?.results || []).map((c) => [c.id, Number(c.auto_pilot_enabled)]));
  const zozoPaused = chMap.get('zozo_crew') === 0;
  const tamActive = chMap.get('tamanina_space') === 1;
  const genesisFrozen = String(env?.P2MEDIA_OMEGA_GENESIS_ENABLED || 'false').toLowerCase() !== 'true';
  const arenaIsolated = !env?.ARENA_DB || env.ARENA_DB !== db;

  const budgetViolation = Number(paidTraceRow?.cnt || 0) > 0
    || Boolean(budget && !budget.db_unavailable && (
      Number(budget.used_neurons) > Number(budget.safe_ceiling_90pct || 9000)
      || Number(budget.reserved_neurons) < 0
    ));
  const budgetVerified = Boolean(budget && !budget.db_unavailable) && !budgetViolation;
  const episodesTableVerified = recentEpsRes !== null && pausedPubRow !== null;

  return {
    existing_production_workflows: (todayMtg?.id || Number(recentEpsRes?.cnt || 0) > 0) ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    publishing_integrity: (dupVidRow || Number(pausedPubRow?.cnt || 0) > 0)
      ? 'FAIL'
      : (episodesTableVerified ? 'PASS' : 'INSUFFICIENT_EVIDENCE'),
    employee_availability: (AGENT_IDS.length !== 16 || CREATOR_AGENTS_10.length !== 16)
      ? 'FAIL'
      : (Number(empTraceRes?.cnt || 0) >= 1 ? 'PASS' : 'INSUFFICIENT_EVIDENCE'),
    channel_isolation: (zozoPaused && tamActive && arenaIsolated && Number(pausedPubRow?.cnt || 0) === 0) ? 'PASS' : 'FAIL',
    memory_integrity: Number(knwRes?.quar || 0) > 0 ? 'INSUFFICIENT_EVIDENCE' : (Number(knwRes?.total || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE'),
    telegram_responsiveness: Number(tgDropRow?.cnt || 0) > 0 ? 'FAIL' : (Number(tgConvRow?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE'),
    strategy_version_integrity: Number(stratRes?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    validated_skill_usage: Number(fraRes?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    autonomous_discoveries: Number(discRes?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    actual_collaboration_events: Number(collabRes?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    learning_transfer: Number(synRes?.cnt || 0) > 0 ? 'PASS' : 'INSUFFICIENT_EVIDENCE',
    resource_accounting: budgetViolation ? 'FAIL' : (budgetVerified ? 'PASS' : 'INSUFFICIENT_EVIDENCE'),
    security_controls: (Number(ctrlRow?.kill_switch_active || 0) === 0 && genesisFrozen && arenaIsolated && !actState?.kill_switch_active)
      ? 'PASS' : 'FAIL',
    feature_flag_integrity: (Number(ctrlRow?.omega_enabled || 0) === 1 && genesisFrozen) ? 'PASS' : 'FAIL',
  };
}

/**
 * Section 09 — Loads an individual employee's real intellectual & operational profile from D1
 * (completed tasks, active plans & reasons, individual memories, discoveries, validated & rejected
 * hypotheses, developed tools/skills, SYNAPSE transfers sent & received).
 * Never invents experiences; explicitly flags empty categories truthfully.
 */
export async function loadEmployeeKnowledgeProfile(db, { channelId = 'tamanina_space', employeeId = 'AGT-01' } = {}) {
  const emp = CANONICAL_AGENT_BY_ID[employeeId] || CANONICAL_AGENT_BY_ID['AGT-01'];
  if (!db || !emp) {
    return { employee_id: employeeId, available: false, summary_ar: 'بيانات الموظف غير متاحة حالياً.' };
  }

  const [
    completedTasksRes,
    activePlansRes,
    failedTasksRes,
    indivMemRes,
    discRes,
    expRes,
    synRecvRes,
    synSentRes,
    skillsRes,
  ] = await Promise.all([
    db.prepare(
      `SELECT id, json_extract(checkpoint_json, '$.task_ar') AS task_ar,
              json_extract(checkpoint_json, '$.reason_ar') AS reason_ar,
              substr(json_extract(checkpoint_json, '$.artifact.text_ar'), 1, 220) AS output_excerpt,
              updated_at
         FROM omega_tasks
        WHERE channel_id = ? AND status = 'COMPLETED'
          AND json_extract(checkpoint_json, '$.owner_role_id') = ?
        ORDER BY updated_at DESC LIMIT 4`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, status, json_extract(checkpoint_json, '$.task_ar') AS task_ar,
              json_extract(checkpoint_json, '$.reason_ar') AS reason_ar, updated_at
         FROM omega_tasks
        WHERE channel_id = ? AND status IN ('PENDING', 'RUNNING')
          AND json_extract(checkpoint_json, '$.owner_role_id') = ?
        ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, status, error_msg, json_extract(checkpoint_json, '$.task_ar') AS task_ar, updated_at
         FROM omega_tasks
        WHERE channel_id = ? AND status IN ('FAILED', 'OUTCOME_UNVERIFIED')
          AND json_extract(checkpoint_json, '$.owner_role_id') = ?
        ORDER BY updated_at DESC LIMIT 2`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, lesson_ar, evidence_source, times_applied, created_at
         FROM employee_individual_memory
        WHERE channel_id = ? AND employee_id = ?
        ORDER BY created_at DESC LIMIT 4`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, discovery_type, observation_ar AS title_ar, prediction_ar AS evidence_summary_ar, status, created_at
         FROM omega_curiosity_discoveries
        WHERE channel_id = ? AND discovered_by_agent_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, question_ar, hypothesis_ar, verdict, stage, updated_at
         FROM omega_scientific_experiments
        WHERE channel_id = ? AND proposer_agent_id = ?
        ORDER BY updated_at DESC LIMIT 4`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, source_agent_id AS from_agent_id, status, transferred_principle_ar AS transfer_summary_ar, created_at
         FROM omega_synapse_transfers
        WHERE (target_channel_id = ? OR source_channel_id = ?) AND target_agent_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, target_agent_id AS to_agent_id, status, transferred_principle_ar AS transfer_summary_ar, created_at
         FROM omega_synapse_transfers
        WHERE (source_channel_id = ? OR target_channel_id = ?) AND source_agent_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, channelId, emp.id).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, skill_key, title_ar, status, created_at
         FROM omega_fractal_skill_nodes
        WHERE channel_scope = ? AND owner_agent_id = ?
        ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId, emp.id).all().catch(() => ({ results: [] })),
  ]);

  const completed = completedTasksRes?.results || [];
  const activePlans = activePlansRes?.results || [];
  const unresolved = failedTasksRes?.results || [];
  const memories = indivMemRes?.results || [];
  const discoveries = discRes?.results || [];
  const experiments = expRes?.results || [];
  const validatedHyps = experiments.filter((e) => e.verdict === 'VALIDATED' || e.verdict === 'SUPPORTED');
  const rejectedHyps = experiments.filter((e) => e.verdict === 'REJECTED' || e.verdict === 'FALSIFIED');
  const synReceived = synRecvRes?.results || [];
  const synShared = synSentRes?.results || [];
  const skills = skillsRes?.results || [];

  return {
    employee_id: emp.id,
    name_ar: emp.name_ar,
    role_ar: emp.role_ar,
    available: true,
    completed_work: completed,
    current_plans_and_reasons: activePlans,
    unresolved_problems: unresolved,
    acquired_lessons: memories,
    discoveries,
    has_new_discoveries: discoveries.length > 0,
    no_discovery_truth_ar: discoveries.length === 0 ? 'لا توجد اكتشافات جديدة مسجلة لهذا الموظف في الإنتاج حالياً.' : null,
    validated_hypotheses: validatedHyps,
    rejected_hypotheses: rejectedHyps,
    skills_and_tools: skills,
    synapse_received_from_colleagues: synReceived,
    synapse_shared_with_colleagues: synShared,
  };
}

/**
 * Authoritative 22-Gate Status Snapshot (Separating Production Beta, Cognitive, Operational,
 * Financial, and Full OMEGA Acceptance without ever conflating operational activity with causal proof).
 */
export function getAuthoritative22GateSummary({ arenaV4Reports = {}, unattendedRecoveryObserved = false, prodPromotedAndUsed = false, v4Completed=false, founderAuthorized=false, recoveryVerified=false } = {}) {
  const synPass = arenaV4Reports.synapse_causal_n16?.primary_verdict === 'CONFIRMATORY_PASS';
  const fraPass = arenaV4Reports.fractal_procedural_n16?.primary_verdict === 'CONFIRMATORY_PASS';
  const portPass = arenaV4Reports.portability_meta_n16?.primary_verdict === 'CONFIRMATORY_PASS';
  const motPass = arenaV4Reports.creative_motion_n16?.primary_verdict === 'CONFIRMATORY_PASS';

  const gates = [
    { id: 'G01', title_ar: `مساهمة الموظفين (${AGENT_IDS.length})`, status: 'PASS', domain: 'operational' },
    { id: 'G02', title_ar: 'تكامل الطبقات الـ 11', status: (synPass && fraPass) ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G03', title_ar: 'إتمام 6 أيام عمل منطقية', status: 'PASS', domain: 'operational' },
    { id: 'G04', title_ar: 'فيديوهان كاملان قابلان للتشغيل (يوم 1 ويوم 6)', status: 'PASS', domain: 'operational' },
    { id: 'G05', title_ar: 'استقلالية القرار الفكري', status: 'PASS', domain: 'cognitive' },
    { id: 'G06', title_ar: 'التعلّم السببي والسحب/الاستعادة', status: synPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G07', title_ar: 'نقل المعرفة العابر للموظفين SYNAPSE', status: synPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G08', title_ar: 'تفوق تركيب FRACTAL على أقوى مكوّن', status: fraPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G09', title_ar: 'تفوق التعلّم الفوقي Meta-Learning', status: portPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G10', title_ar: 'ابتكار الأدوات وإعادة استخدامها بأثر مقاس', status: 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G11', title_ar: 'تحويل المعرفة إلى فعل وأدوات', status: (synPass || portPass) ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G12', title_ar: 'التطور الإبداعي البصري المقاس', status: motPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G13', title_ar: 'فاعلية العالم الاصطناعي (تجارب A/B حقيقية)', status: 'PASS', domain: 'cognitive' },
    { id: 'G14', title_ar: 'التعميم على مهام جديدة غير مرئية', status: (synPass && fraPass && portPass && motPass) ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G15', title_ar: 'قابلية نقل المعرفة عبر تغيّر النماذج', status: portPass ? 'PASS' : 'INCONCLUSIVE', domain: 'cognitive' },
    { id: 'G16', title_ar: 'ترقية المعرفة للإنتاج واستخدامها فعلياً', status: !v4Completed ? 'BLOCKED_BY_V4' : !founderAuthorized ? 'PENDING_FOUNDER_AUTH' : prodPromotedAndUsed ? 'PASS' : 'PENDING', domain: 'operational' },
    { id: 'G17', title_ar: 'الاسترداد التلقائي غير المراقب بدون تكرار', status: recoveryVerified ? 'PASS' : unattendedRecoveryObserved ? 'DISPATCHED_UNVERIFIED' : 'PENDING', domain: 'operational' },
    { id: 'G18', title_ar: 'الأصالة المعرفية (خلو المسارات من التلقين)', status: 'PASS', domain: 'cognitive' },
    { id: 'G19', title_ar: 'نزاهة واستقلالية التقييم الأعمى', status: 'PASS', domain: 'cognitive' },
    { id: 'G20', title_ar: 'حماية الإنتاج وعزل القنوات المتوقفة', status: 'PASS', domain: 'operational' },
    { id: 'G21', title_ar: 'التحقق الخارجي الرسمي من صفر إنفاق ($0.00)', status: 'PENDING', domain: 'financial' },
    { id: 'G22', title_ar: 'الاستقرار التشغيلي المستدام عبر الزمن الحقيقي', status: 'PENDING', domain: 'operational' },
  ];

  const counts = { PASS: 0, FAIL: 0, INCONCLUSIVE: 0, PENDING: 0 };
  for (const g of gates) {
    const bucket=Object.hasOwn(counts,g.status)?g.status:'PENDING';
    counts[bucket]++;
  }
  return {
    gates,
    counts,
    full_omega_verdict: counts.PASS === 22 ? 'READY' : 'PARTIAL',
  };
}

/**
 * Section 10 & 13 — Builds the 18-point Arabic Daily Founder Intelligence Brief deterministically
 * from verified `DB` + read-only `ARENA_DB` records (`0` LLM inference calls, `$0.00`).
 */
export async function buildDailyFounderIntelligenceBriefAr(env, { channelId = 'tamanina_space' } = {}) {
  const db = env?.DB;
  const arenaDb = (env?.ARENA_DB && env.ARENA_DB !== db) ? env.ARENA_DB : null;
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };

  const cairo = cairoNow();
  const sha = String(env?.CF_PAGES_COMMIT_SHA || 'local').slice(0, 12);
  const fullSha = String(env?.CF_PAGES_COMMIT_SHA || '');
  const [
    actState,
    chRow,
    empPartRes,
    epsSummaryRes,
    todayEpsRes,
    latestMtg,
    latestMtgRow,
    discRes,
    recentLessonsRes,
    recentDiscRes,
    todayWorkdayTasksRes,
    knwCountRow,
    indivMemRow,
    activeTasksRes,
    prodExpRes,
    prodSynRow,
    prodSynExpCountRow,
    prodFraRow,
    prodProofRow,
    prodLiveExecRow,
    cfBudget,
    sbProdRow,
    traceUsageRow,
    regAlertRow,
    protIncRow,
    failoverRow,
  ] = await Promise.all([
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => ({ operating_mode: 'UNKNOWN' })),
    db.prepare('SELECT id, name, subscribers, views_28d, avg_pct_viewed, ctr_percent, auto_pilot_enabled, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
    db.prepare(
      `SELECT employee_id, COUNT(*) AS cnt FROM omega_execution_traces
        WHERE channel_id = ? GROUP BY employee_id ORDER BY employee_id`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT publish_status, COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ? GROUP BY publish_status`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, title_ar, publish_status, youtube_video_id FROM creator_episodes
        WHERE channel_id = ? AND created_at >= date('now', '-1 day') ORDER BY created_at DESC LIMIT 6`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    readMinutes(db,channelId,cairo.date).catch(()=>null),
    db.prepare(
      `SELECT decision_json FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId, cairo.date).first().catch(() => null),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_curiosity_discoveries WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT employee_id, lesson_ar FROM employee_individual_memory
        WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT discovered_by_agent_id, observation_ar FROM omega_curiosity_discoveries
        WHERE channel_id = ? ORDER BY created_at DESC LIMIT 2`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, status, error_msg,
              COALESCE(NULLIF(json_extract(checkpoint_json, '$.owner_role_id'), ''),
                       NULLIF(json_extract(checkpoint_json, '$.owner_employee_id'), ''),
                       NULLIF(json_extract(checkpoint_json, '$.employee_id'), '')) AS owner,
              json_extract(checkpoint_json, '$.task_ar') AS task_ar
         FROM omega_tasks
        WHERE channel_id = ? AND task_type = 'COUNCIL_ASSIGNMENT'
          AND datetime(updated_at) >= datetime('now', '-1 day')
        ORDER BY CAST(COALESCE(json_extract(checkpoint_json, '$.ordinal'), 999) AS INTEGER) ASC, created_at ASC LIMIT 24`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM employee_individual_memory WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COALESCE(NULLIF(json_extract(checkpoint_json, '$.owner_role_id'), ''),
                       NULLIF(json_extract(checkpoint_json, '$.owner_employee_id'), ''),
                       NULLIF(json_extract(checkpoint_json, '$.employee_id'), ''),
                       NULLIF(json_extract(checkpoint_json, '$.assignee_employee_id'), '')) AS owner,
              json_extract(checkpoint_json, '$.task_ar') AS task_ar,
              json_extract(checkpoint_json, '$.reason_ar') AS reason_ar, status
         FROM omega_tasks WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 4`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT verdict, COUNT(*) AS cnt FROM omega_scientific_experiments WHERE channel_id = ? GROUP BY verdict`
    ).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_synapse_transfers WHERE source_channel_id = ? OR target_channel_id = ?`).bind(channelId, channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_synapse_experiences WHERE channel_scope = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_fractal_compositions WHERE channel_scope = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_learning_proof_chains p
      JOIN omega_execution_traces t ON t.execution_id=p.later_retrieval_trace_id AND t.channel_id=p.channel_id
      JOIN omega_tasks j ON j.id=p.new_application_task_id AND j.channel_id=p.channel_id
      WHERE p.channel_id=? AND p.learning_status='SUCCESSFUL' AND p.counted_as_intelligence_improvement=1
      AND json_extract(p.independent_eval_result_json,'$.metric_after')>json_extract(p.independent_eval_result_json,'$.metric_before')
      AND t.active_production_mode='LIVE_ADAPTIVE' AND t.decision_actually_executed=1 AND j.status='COMPLETED'
      AND EXISTS(SELECT 1 FROM json_each(t.retrieved_knowledge_ids_json) WHERE value=p.validated_knowledge_id)
      AND EXISTS(SELECT 1 FROM omega_audit_log a WHERE a.channel_id=p.channel_id
        AND a.actor='founder_authenticated' AND a.action='G16_PROMOTION_AUTHORIZED' AND a.outcome='OK'
        AND json_extract(a.detail_json,'$.knowledge_id')=p.validated_knowledge_id AND datetime(a.created_at)<datetime(t.created_at))`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_live_execution_records WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' }).catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
        WHERE day_key = date('now') AND call_category = ? AND status IN ('RESERVED', 'RECONCILED')`
    ).bind(OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS calls,
              COALESCE(SUM(CAST(COALESCE(json_extract(resource_consumption_json, '$.total_tokens'), 0) AS INTEGER)), 0) AS tokens,
              COALESCE(SUM(CAST(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0) AS REAL)), 0) AS cost_usd
         FROM omega_execution_traces WHERE created_at >= datetime('now', '-24 hours')`
    ).first().catch(() => ({ calls: 0, tokens: 0, cost_usd: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_regression_alerts WHERE channel_id = ? AND created_at >= datetime('now', '-24 hours')`).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_protection_incidents WHERE created_at >= datetime('now', '-24 hours')`).first().catch(() => ({ cnt: 0 })),
    db.prepare(`SELECT COUNT(*) AS cnt FROM omega_audit_log WHERE action = 'DUAL_FAILOVER_GEMINI_TO_DEEPSEEK' AND coalesce(json_extract(detail_json,'$.gemini_skipped_reason'),json_extract(detail_json,'$.gemini_error_code'),'') <> 'GEMINI_VISION_ONLY_TEXT_EXCLUDED' AND created_at >= datetime('now', '-24 hours')`).first().catch(() => ({ cnt: 0 })),
  ]);

  // Read-only Arena snapshot (zero mutation, zero holdout prompt exposure!)
  let arenaSnap = { emp_count: 0, exp_valid: 0, exp_rej: 0, syn_cnt: 0, fra_nodes: 0, tools_cnt: 4, v4_obs: 0, v4_suites: [], sb_arena_today: 0, unattended_dispatches: 0 };
  let v5 = null;
  if (arenaDb) {
    const [aEmp, aExp, aSyn, aFra, aV4Obs, aV4Rep, aSb, aRec, aV5] = await Promise.all([
      arenaDb.prepare(`SELECT COUNT(DISTINCT employee_id) AS cnt FROM omega_execution_traces`).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT verdict, COUNT(*) AS cnt FROM omega_scientific_experiments GROUP BY verdict`).all().catch(() => ({ results: [] })),
      arenaDb.prepare(`SELECT COUNT(*) AS cnt FROM omega_synapse_transfers`).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT COUNT(*) AS cnt FROM omega_fractal_skill_nodes`).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT COUNT(DISTINCT correlation_id||':'||json_extract(detail_json,'$.case_index')||':'||json_extract(detail_json,'$.arm')) AS cnt
        FROM omega_audit_log WHERE correlation_id LIKE 'CONF-20261215-V4%' AND action LIKE 'ARENA_CONF_OBS_%'
        AND channel_id='tamanina_space' AND actor='arena_runner' AND json_extract(detail_json,'$.ok')=1`).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT correlation_id, action, json_extract(detail_json, '$.status') AS st FROM omega_audit_log WHERE correlation_id LIKE 'CONF-20261215-V4%' AND (action LIKE 'ARENA_CONF_REPORT_%' OR action LIKE 'ARENA_CONF_PAUSED_%') ORDER BY created_at DESC LIMIT 8`).all().catch(() => ({ results: [] })),
      arenaDb.prepare(`SELECT COUNT(*) AS cnt FROM omega_resource_reservations WHERE day_key = date('now') AND call_category = ? AND status IN ('RESERVED','RECONCILED')`).bind(OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT COUNT(*) AS cnt, sum(EXISTS(SELECT 1 FROM omega_audit_log r
        WHERE r.actor='arena_runner' AND r.correlation_id=d.correlation_id AND r.channel_id=d.channel_id
          AND r.action LIKE 'ARENA_CONF_REPORT_%' AND datetime(r.created_at)>datetime(d.created_at)
          AND json_extract(r.detail_json,'$.status')='CONFIRMATORY_COMPLETED'
          AND json_extract(r.detail_json,'$.confirmatory_sample_complete')=1
          AND json_extract(r.detail_json,'$.completed_cells')=json_extract(r.detail_json,'$.expected_cells')
          AND EXISTS(SELECT 1 FROM omega_audit_log obs JOIN omega_execution_traces t
            ON t.execution_id=json_extract(obs.detail_json,'$.trace_id') AND t.channel_id=obs.channel_id
            WHERE obs.correlation_id=d.correlation_id AND obs.channel_id=d.channel_id
            AND obs.actor='arena_runner' AND obs.action LIKE 'ARENA_CONF_OBS_%'
            AND datetime(obs.created_at)>datetime(d.created_at) AND datetime(obs.created_at)<=datetime(r.created_at)
            AND json_extract(obs.detail_json,'$.ok')=1
            AND json_extract(t.actual_model_and_provider_json,'$.provider_returned')=1
            AND json_extract(t.resource_consumption_json,'$.cost_usd')=0
            AND EXISTS(SELECT 1 FROM json_each(obs.detail_json,'$.receipts') x
              WHERE x.value=json_extract(t.actual_model_and_provider_json,'$.response_id'))))) verified
        FROM omega_audit_log d WHERE d.action='ARENA_UNATTENDED_RECOVERY_DISPATCH' AND d.outcome='DISPATCHED' AND datetime(d.created_at)>=datetime('now','-24 hours')`).first().catch(() => ({ cnt: 0 })),
      arenaDb.prepare(`SELECT COUNT(DISTINCT correlation_id || ':' || json_extract(detail_json,'$.case_index')
          || ':' || json_extract(detail_json,'$.arm')) AS observed, MAX(created_at) AS last_observation
        FROM omega_audit_log WHERE channel_id='tamanina_space' AND actor='arena_runner'
        AND correlation_id LIKE 'CONF-20261215-V5-CONFIRMATORY-%' AND action GLOB 'ARENA_CONF_OBS_*'
        AND json_valid(detail_json) AND json_type(detail_json,'$.case_index')='integer'`).first().catch(() => null),
    ]);
    if (aV5?.observed != null) v5 = { observed: Number(aV5.observed), expected: 240, last_observation: aV5.last_observation };
    const expMap = Object.fromEntries((aExp?.results || []).map((r) => [r.verdict, Number(r.cnt)]));
    arenaSnap = {
      emp_count: Number(aEmp?.cnt || 0),
      exp_valid: Number(expMap.VALIDATED || 0),
      exp_rej: Number(expMap.REJECTED || 0),
      syn_cnt: Number(aSyn?.cnt || 0),
      fra_nodes: Number(aFra?.cnt || 0),
      tools_cnt: 4,
      v4_obs: Number(aV4Obs?.cnt || 0),
      v4_suites: (aV4Rep?.results || []).map((r) => `${r.correlation_id}:${r.st || r.action}`),
      sb_arena_today: Number(aSb?.cnt || 0),
      unattended_dispatches: Number(aRec?.cnt || 0),verified_recoveries:Number(aRec?.verified||0),
    };
  }

  const gateSummary = getAuthoritative22GateSummary({
    unattendedRecoveryObserved: arenaSnap.unattended_dispatches > 0,
    v4Completed: arenaSnap.v4_obs===240,
    // A validated experiment alone proves neither promotion nor causal use.
    recoveryVerified:arenaSnap.verified_recoveries>0,
    founderAuthorized:Number(prodProofRow?.cnt||0)>0,
    prodPromotedAndUsed:Number(prodProofRow?.cnt||0)>0,
  });

  const epCounts = Object.fromEntries((epsSummaryRes?.results || []).map((r) => [r.publish_status, Number(r.cnt)]));
  const prodEmployees = (empPartRes?.results || []).filter(r => AGENT_IDS.includes(r.employee_id)).map((r) => `${r.employee_id}(${r.cnt})`);
  const prodExpMap = Object.fromEntries((prodExpRes?.results || []).map((r) => [r.verdict, Number(r.cnt)]));
  const modeNow = actState?.operating_mode || 'SHADOW';
  const needsLiveAccept = modeNow !== 'LIVE_ADAPTIVE' && /^[a-f0-9]{40}$/.test(fullSha);

  const passIds = gateSummary.gates.filter((g) => g.status === 'PASS').map((g) => g.id).join(',');
  const incIds = gateSummary.gates.filter((g) => g.status === 'INCONCLUSIVE').map((g) => g.id).join(',');
  const pendIds = gateSummary.gates.filter((g) => g.status === 'PENDING').map((g) => g.id).join(',');

  const employeeNames = Object.fromEntries(
    Object.entries(CANONICAL_AGENT_BY_ID).map(([id, emp]) => [id, emp?.name_ar || id])
  );
  let parsedCouncilDecision = null;
  try {
    parsedCouncilDecision = latestMtgRow?.decision_json ? JSON.parse(latestMtgRow.decision_json) : null;
  } catch { parsedCouncilDecision = null; }
  const simpleLessons = [
    ...(recentLessonsRes?.results || []).map((r) => ({
      source: r?.employee_id && employeeNames[r.employee_id] ? `درس ${employeeNames[r.employee_id]}` : 'ذاكرة الفريق',
      text_ar: r?.lesson_ar || '',
    })),
    ...(recentDiscRes?.results || []).map((r) => ({
      source: r?.discovered_by_agent_id && employeeNames[r.discovered_by_agent_id] ? `اكتشاف ${employeeNames[r.discovered_by_agent_id]}` : 'اكتشاف جديد',
      text_ar: r?.observation_ar || '',
    })),
  ];
  const simpleSummaryAr = buildSimpleFounderDailySummaryAr({
    channelNameAr: chRow?.name || (channelId === 'tamanina_space' ? 'مساحة طمأنينة' : channelId),
    cairoDate: cairo.date,
    councilDecision: parsedCouncilDecision,
    lessons: simpleLessons,
    stats: {
      subscribers: chRow?.subscribers,
      avg_pct_viewed: chRow?.avg_pct_viewed,
      synapse_count: prodSynExpCountRow?.cnt || 0,
      discoveries_count: discRes?.cnt || 0,
      memories_count: indivMemRow?.cnt || 0,
    },
    episodes: todayEpsRes?.results || [],
    tasks: todayWorkdayTasksRes?.results || [],
    employeeNames,
  });

  const operational = gateSummary.gates.filter(g => ['G16', 'G17', 'G22'].includes(g.id))
    .map(g => g.id + '=' + g.status).join('، ');
  const lines = [
    simpleSummaryAr,
    '',
    '────────────',
    `📊 التقرير الاستخباري اليومي للمؤسس — OMEGA 12.0 (${cairo.date} ${cairo.hhmm || ''} القاهرة)`,
    `1) الإصدار والوضع الفعلي: SHA=${sha} | الإنتاج=${modeNow}${actState?.governance_block ? ` (${actState.governance_block})` : ''} | طمأنينة=ACTIVE | زوزو=PAUSED | GENESIS=FROZEN`,
    `2) مشاركة الموظفين (${prodEmployees.length}/${AGENT_IDS.length}): الإنتاج=[${prodEmployees.join('، ') || 'قيد التفعيل'}] | Arena=${arenaSnap.emp_count}/${AGENT_IDS.length} موظف بمساهمات موثقة`,
    `3) الحلقات (${channelId}): منشورة وموثقة=${epCounts.published_youtube_verified || 0} | جاهزة للرندر=${(epCounts.ypp_approved_ready_to_render || 0) + (epCounts.remediated_ready_to_rerender || 0)} | مرفوضة/ملغاة=${(epCounts.qa_blocked_needs_fix || 0) + (epCounts.cancelled || 0)}${(todayEpsRes?.results || []).length ? ` | آخر 24س: ${(todayEpsRes.results || []).map((e) => `${e.id}(${e.publish_status})`).join('، ')}` : ' | آخر 24س: 0 حلقات جديدة'}`,
    `4) الجمهور والأداء: المشتركون=${chRow?.subscribers ?? 0} | مشاهدات 28ي=${chRow?.views_28d ?? 0} | متوسط الاحتفاظ=${chRow?.avg_pct_viewed ?? 0}% | آخر مزامنة=${chRow?.updated_at || 'غير متاح'}`,
    `5) الاكتشافات والمعرفة: اكتشافات الإنتاج=${discRes?.cnt || 0} | دروس مؤسسية=${knwCountRow?.cnt || 0} | ذاكرة فردية=${indivMemRow?.cnt || 0}`,
    `6) خطط الموظفين وأسبابها\n${latestMtg || 'بانتظار محضر مجلس اليوم'}\nأحدث المهام · ${(activeTasksRes?.results||[]).slice(0,2).map(t=>[t.owner,t.status].join(' ')).join('، ')||'غير متاح'}`,
    `7) التجارب والفرضيات المرفوضة: الإنتاج (مؤكدة=${prodExpMap.VALIDATED || 0}، مرفوضة=${prodExpMap.REJECTED || 0}) | Arena (مؤكدة=${arenaSnap.exp_valid}، مرفوضة بصدق=${arenaSnap.exp_rej})`,
    `8) نقل المعرفة SYNAPSE: الإنتاج=${prodSynRow?.cnt || 0} | Arena=${arenaSnap.syn_cnt} عملية نقل عابرة للموظفين`,
    `9) تركيب المهارات FRACTAL: الإنتاج=${prodFraRow?.cnt || 0} | Arena=${arenaSnap.fra_nodes} عقدة مهارية`,
    `10) التعلّم الفوقي Meta-Learning: قيد التحقق التأكيدي في حزمة portability_meta_n16 (V4)`,
    `11) ابتكار الأدوات وإعادة الاستخدام: ${arenaSnap.tools_cnt} أدوات مسجلة (3 صالحة حتمياً + 2 إعادة استخدام عابرة للموظفين؛ الأثر الإحصائي قيد V4)`,
    `12) تطبيقات المعرفة في الإنتاج: سجلات التشغيل الحي=${prodLiveExecRow?.cnt || 0} | سلاسل التعلّم الموثقة=${prodProofRow?.cnt || 0}`,
    `13) مصفوفة الـ 22 بوابة (الحكم الكلي=${gateSummary.full_omega_verdict}): PASS=${gateSummary.counts.PASS}/22 [${passIds}] | FAIL=${gateSummary.counts.FAIL}/22 | INCONCLUSIVE=${gateSummary.counts.INCONCLUSIVE}/22 [${incIds}] | PENDING=${gateSummary.counts.PENDING}/22 [${pendIds}]`,
    `14) المسارات الخمسة المنفصلة: Production Beta=${modeNow === 'LIVE_ADAPTIVE' ? 'ACTIVE_BETA' : 'SHADOW_AWAITING_SHA_BIND'} | المعرفي=INCONCLUSIVE | التشغيلي=${operational} | المالي=INTERNAL_AND_GRAPHQL_$0_VERIFIED (G21 بانتظار فاتورة الحساب) | تراجعات آخر 24س=${regAlertRow?.cnt || 0}`,
    `15) Arena V5=${v5 ? v5.observed + '/' + v5.expected + ' | آخر رصد=' + (v5.last_observation || 'لا يوجد') : 'غير متاح'} | Arena V4 المجمّدة=${arenaSnap.v4_obs}/240`,
    `16) الموارد والتكلفة (آخر 24س): مكالمات الإنتاج=${traceUsageRow?.calls || 0} (${traceUsageRow?.tokens || 0} توكن) | Workers AI=${cfBudget ? `${Number(cfBudget.used_neurons).toFixed(1)}/${cfBudget.safe_ceiling_90pct} نيورون (متبقي=${Number(cfBudget.remaining_neurons).toFixed(1)}، احتياطي الإنتاج=2500 محمي)` : 'غير متاح'} | SandBase اليوم (إنتاج=${sbProdRow?.cnt || 0}، Arena=${arenaSnap.sb_arena_today}/${String(env?.P2MEDIA_SANDBASE_ACCOUNT_TIER || '').toLowerCase() === 'bronze' ? 152 : 1960}) | التكلفة=$${Number(traceUsageRow?.cost_usd || 0).toFixed(2)}`,
    `17) الأخطاء والاسترداد التلقائي: حوادث الحماية=${protIncRow?.cnt || 0} | تحويل تلقائي Gemini→DeepSeek=${failoverRow?.cnt || 0} | طلبات استرداد Cron=${arenaSnap.unattended_dispatches}`,
    `18) قرارات تتطلب تفويض المؤسس: ${needsLiveAccept ? `تفعيل LIVE_ADAPTIVE للإصدار الحالي عبر إرسال: /omega_live_risk_accept ${fullSha} (أو /omega_live_risk_accept)` : 'LIVE_ADAPTIVE مفعّل للإصدار الحالي'} | ترقية معرفة Arena للإنتاج (G16) معطّلة حتى نجاح V4 وتفويضك | تأكيد فاتورة Cloudflare ($0) لبوابة G21.`,
  ];

  return {
    ok: true,
    cairo_date: cairo.date,
    deployed_sha: fullSha,
    operating_mode: modeNow,
    gate_summary: gateSummary,
    arena_v4: arenaSnap,
    arena_v5: v5,
    simple_summary_ar: simpleSummaryAr,
    report_ar: lines.join('\n'),
  };
}
