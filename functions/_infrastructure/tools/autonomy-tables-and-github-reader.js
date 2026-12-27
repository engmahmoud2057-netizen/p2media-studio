/**
 * P2Media Clean Architecture — Executive Tool Autonomy D1 Reader & GitHub Runs Gateway
 * =====================================================================================
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
  extractJsonSafe,
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
} from '../../_omega-foundation.js';
import {
  measureActualLearningMetrics,
} from '../../_omega-synapse-layer.js';
import {
  computeStalenessHours,
  PREAUTHORIZED_INTERNAL_TASK_TYPES,
  PAUSED_CHANNEL_READONLY_TASK_TYPES,
  FORBIDDEN_EXECUTIVE_TASK_PATTERN,
} from "../../_domain/tools/executive-tool-policies.js";

export async function fetchRecentGitHubRunsCompact(env = {}) {
  try {
    const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
    const headers = {
      'User-Agent': 'P2Media-OMEGA-Executive/1.0',
      Accept: 'application/vnd.github+json',
      ...(ghToken ? { Authorization: `Bearer ${ghToken}` } : {}),
    };
    const r = await fetch('https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/runs?per_page=8', {
      headers,
      signal: AbortSignal.timeout(4500),
    });
    const rlRemaining = r.headers.get('x-ratelimit-remaining');
    if (!r.ok) {
      const errTxt = await r.text().catch(() => '');
      return {
        ok: false,
        http_status: r.status,
        authenticated: Boolean(ghToken),
        x_ratelimit_remaining: rlRemaining,
        error: errTxt.slice(0, 160) || `HTTP_${r.status}`,
        runs: [],
      };
    }
    const d = await r.json();
    return {
      ok: true,
      authenticated: Boolean(ghToken),
      x_ratelimit_remaining: rlRemaining,
      runs: (d.workflow_runs || []).slice(0, 8).map((run) => ({
        id: run.id,
        name: String(run.name || '').slice(0, 64),
        status: run.status,
        conclusion: run.conclusion,
        event: run.event,
        created_at: run.created_at,
      })),
    };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 120), runs: [] };
  }
}

export async function readAutonomyTablesSummary(db, channelId, { limit = 5 } = {}) {
  const safeLimit = Math.min(25, Math.max(1, Number(limit || 5)));
  const countMap = (rows, keyField) => {
    const byKey = {};
    let total = 0;
    for (const r of (rows || [])) {
      const k = String(r?.[keyField] || 'UNKNOWN');
      const n = Number(r?.cnt || 0);
      byKey[k] = n;
      total += n;
    }
    return { total, byKey };
  };

  const [
    dynCountsRes,
    dynRecentRes,
    evCountsRes,
    evRecentRes,
    propCountsRes,
    propRecentRes,
    skillCountsRes,
    skillRecentRes,
    ownTasksRes,
    guardRunsRes,
  ] = await Promise.all([
    db.prepare('SELECT verdict, COUNT(*) AS cnt FROM omega_dynamic_publish_decisions WHERE channel_id = ? GROUP BY verdict')
      .bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, episode_id, decision_kind, operating_mode, initiated_by_agent_id,
        participating_agents_json, outside_scheduled_meeting, new_value_json,
        verdict, block_code, explanation_ar, execution_trace_id, created_at
      FROM omega_dynamic_publish_decisions
      WHERE channel_id = ?
      ORDER BY created_at DESC
      LIMIT ?`).bind(channelId, safeLimit).all().catch(() => ({ results: [] })),
    db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_collab_events WHERE channel_scope = ? GROUP BY status')
      .bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT event_id, correlation_id, sender_agent_id, recipient_agent_ids_json,
        objective_ar, budget_calls_cap, round_number, status, expires_at, created_at, updated_at
      FROM omega_collab_events
      WHERE channel_scope = ?
      ORDER BY updated_at DESC
      LIMIT ?`).bind(channelId, safeLimit).all().catch(() => ({ results: [] })),
    db.prepare('SELECT outcome, COUNT(*) AS cnt FROM omega_collab_proposals WHERE channel_id = ? GROUP BY outcome')
      .bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, event_id, correlation_id, discovery_id, participants_json,
        rounds_executed, outcome, proposal_summary_ar, dissent_notes_ar,
        shadow_mode, approved_for_live, created_at
      FROM omega_collab_proposals
      WHERE channel_id = ?
      ORDER BY created_at DESC
      LIMIT ?`).bind(channelId, safeLimit).all().catch(() => ({ results: [] })),
    db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_proposed_skills WHERE channel_id = ? GROUP BY status')
      .bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, proposer_agent_id, category, name, execution_mode,
        sandbox_verified, status, shadow_mode, correlation_id, created_at
      FROM omega_proposed_skills
      WHERE channel_id = ?
      ORDER BY created_at DESC
      LIMIT ?`).bind(channelId, safeLimit).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, status, correlation_id, checkpoint_json, created_at, updated_at
      FROM omega_tasks
      WHERE channel_id = ? AND task_type = 'autonomous_problem_ownership'
      ORDER BY created_at DESC
      LIMIT 10`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, proposal_id, tool_id, phase, status, detail_json, created_at
      FROM omega_forge_runs
      WHERE tool_id = 'forge.intelligence.provider_quota_guard'
      ORDER BY created_at DESC
      LIMIT 5`).all().catch(() => ({ results: [] })),
  ]);

  const dynStats = countMap(dynCountsRes?.results, 'verdict');
  const evStats = countMap(evCountsRes?.results, 'status');
  const propStats = countMap(propCountsRes?.results, 'outcome');
  const skillStats = countMap(skillCountsRes?.results, 'status');
  const evStatusBreakdownStr = Object.entries(evStats.byKey).map(([k, v]) => `${k}=${v}`).join('، ') || 'لا توجد جولات';
  const ownList = (ownTasksRes?.results || []).map((r) => {
    const cp = extractJsonSafe(r.checkpoint_json || '{}') || {};
    const trig = String(cp.trigger_slot || '');
    const origin = /controlled|codex|manual|founder/i.test(trig) ? 'CONTROLLED_OR_MANUAL' : 'NATURAL_AUTONOMOUS';
    return {
      task_id: r.id,
      status: r.status,
      origin,
      trigger_slot: trig || null,
      signal_type: cp.signal_type || null,
      owner_employee_id: cp.owner_employee_id || null,
      critic_employee_id: cp.critic_employee_id || null,
      final_action: cp.final_action || null,
      executed: Boolean(cp.execution_outcome?.executed),
      verified: Boolean(cp.execution_outcome?.verified),
      created_at: r.created_at,
    };
  });
  const guardRuns = (guardRunsRes?.results || []).map((r) => {
    const d = extractJsonSafe(r.detail_json || '{}') || {};
    return {
      run_id: r.id,
      status: r.status,
      guard_module_invoked: Boolean(d?.metrics_after?.guard_module_invoked || d?.guard_module_invoked),
      metrics_before: d?.metrics_before || null,
      metrics_after: d?.metrics_after || null,
      created_at: r.created_at,
    };
  });

  const [learningMetrics, resTotals7d, resReservations7d] = await Promise.all([
    measureActualLearningMetrics(db, channelId).catch(() => null),
    db.prepare(
      `SELECT COUNT(*) AS traces,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.llm_calls'), 1)), 0) AS llm_calls,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.input_tokens'), json_extract(resource_consumption_json, '$.prompt_tokens'), 0)), 0) AS input_tokens,
              COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.output_tokens'), json_extract(resource_consumption_json, '$.completion_tokens'), 0)), 0) AS output_tokens,
              ROUND(AVG(NULLIF(json_extract(resource_consumption_json, '$.latency_ms'), 0)), 1) AS avg_latency_ms,
              MAX(json_extract(resource_consumption_json, '$.latency_ms')) AS max_latency_ms,
              ROUND(COALESCE(SUM(COALESCE(json_extract(resource_consumption_json, '$.cost_usd'), 0)), 0), 4) AS cost_usd
         FROM omega_execution_traces
        WHERE created_at >= datetime('now', '-7 days')`
    ).first().catch(() => null),
    db.prepare(
      `SELECT status, COUNT(*) AS cnt, COALESCE(SUM(units_reserved), 0) AS units_reserved, COALESCE(SUM(units_actual), 0) AS units_actual
         FROM omega_resource_reservations
        WHERE created_at >= datetime('now', '-7 days')
        GROUP BY status`
    ).all().catch(() => ({ results: [] })),
  ]);

  return {
    channel_id: channelId,
    omega_dynamic_publish_decisions: {
      total: dynStats.total,
      by_verdict: dynStats.byKey,
      recent: (dynRecentRes?.results || []).map((r) => ({
        id: r.id,
        episode_id: r.episode_id || null,
        decision_kind: r.decision_kind || null,
        operating_mode: r.operating_mode || null,
        initiated_by_agent_id: r.initiated_by_agent_id || null,
        participating_agents: extractJsonSafe(r.participating_agents_json) || [],
        outside_scheduled_meeting: Number(r.outside_scheduled_meeting || 0) === 1,
        new_value: extractJsonSafe(r.new_value_json) ?? null,
        verdict: r.verdict || null,
        block_code: r.block_code || null,
        explanation_ar: r.explanation_ar || null,
        execution_trace_id: r.execution_trace_id || null,
        created_at: r.created_at || null,
      })),
    },
    omega_collab_events: {
      total: evStats.total,
      by_status: evStats.byKey,
      status_breakdown_exact_ar: evStatusBreakdownStr,
      accounting_verified: Object.values(evStats.byKey).reduce((s, n) => s + Number(n || 0), 0) === evStats.total,
      recent: (evRecentRes?.results || []).map((r) => ({
        event_id: r.event_id,
        correlation_id: r.correlation_id || null,
        sender_agent_id: r.sender_agent_id || null,
        recipient_agent_ids: extractJsonSafe(r.recipient_agent_ids_json) || [],
        objective_ar: r.objective_ar || null,
        budget_calls_cap: r.budget_calls_cap ?? null,
        round_number: r.round_number ?? null,
        status: r.status || null,
        expires_at: r.expires_at || null,
        created_at: r.created_at || null,
        updated_at: r.updated_at || null,
      })),
    },
    omega_collab_proposals: {
      total: propStats.total,
      by_outcome: propStats.byKey,
      recent: (propRecentRes?.results || []).map((r) => ({
        id: r.id,
        event_id: r.event_id || null,
        correlation_id: r.correlation_id || null,
        discovery_id: r.discovery_id || null,
        participants: extractJsonSafe(r.participants_json) || [],
        rounds_executed: Number(r.rounds_executed || 0),
        outcome: r.outcome || null,
        proposal_summary_ar: r.proposal_summary_ar || null,
        dissent_notes_ar: r.dissent_notes_ar || null,
        shadow_mode: Number(r.shadow_mode || 0) === 1,
        approved_for_live: Number(r.approved_for_live || 0) === 1,
        created_at: r.created_at || null,
      })),
    },
    omega_proposed_skills: {
      total: skillStats.total,
      by_status: skillStats.byKey,
      recent: (skillRecentRes?.results || []).map((r) => ({
        id: r.id,
        proposer_agent_id: r.proposer_agent_id || null,
        category: r.category || null,
        name: r.name || null,
        execution_mode: r.execution_mode || null,
        sandbox_verified: Number(r.sandbox_verified || 0) === 1,
        status: r.status || null,
        shadow_mode: Number(r.shadow_mode || 0) === 1,
        correlation_id: r.correlation_id || null,
        created_at: r.created_at || null,
      })),
    },
    autonomous_problem_ownership: {
      total_recent: ownList.length,
      natural_autonomous_count: ownList.filter((o) => o.origin === 'NATURAL_AUTONOMOUS').length,
      controlled_or_manual_count: ownList.filter((o) => o.origin === 'CONTROLLED_OR_MANUAL').length,
      recent: ownList,
    },
    provider_quota_guard_runs: {
      total_recent: guardRuns.length,
      invoked_runtime_count: guardRuns.filter((g) => g.guard_module_invoked).length,
      recent: guardRuns,
    },
    learning_metrics: learningMetrics,
    measured_resource_usage_7d: resTotals7d
      ? {
          traces: Number(resTotals7d.traces || 0),
          llm_calls: Number(resTotals7d.llm_calls || 0),
          input_tokens: Number(resTotals7d.input_tokens || 0),
          output_tokens: Number(resTotals7d.output_tokens || 0),
          avg_latency_ms: resTotals7d.avg_latency_ms ?? null,
          max_latency_ms: resTotals7d.max_latency_ms ?? null,
          cost_usd: Number(resTotals7d.cost_usd || 0),
          reservations_by_status: resReservations7d?.results || [],
        }
      : null,
  };
}


export async function authorizeDurableExecutiveTaskCreation(db, {
  channelId,
  employeeId,
  ownerId,
  taskType,
  objectiveAr,
  correlationId,
  founderAuthorized = false,
  isChannelPaused = false,
} = {}) {
  const ctrl = await db.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id = 'global'").first().catch(() => null);
  if (Number(ctrl?.kill_switch_active) === 1) {
    return { ok: false, allowed: false, non_retryable: true, blocked_by_safety_gate: true, code: 'KILL_SWITCH_ACTIVE', summary_ar: 'مفتاح الإيقاف الطارئ مفعّل — لا يمكن إنشاء مهام تنفيذية جديدة.' };
  }
  if (!ownerId || !Object.hasOwn(CANONICAL_AGENT_BY_ID, ownerId)) {
    return { ok: false, allowed: false, non_retryable: true, blocked_by_safety_gate: true, code: 'INVALID_TASK_OWNER', summary_ar: 'الموظف المكلّف غير مسجّل في الهيكل الرسمي.' };
  }
  if (FORBIDDEN_EXECUTIVE_TASK_PATTERN.test(`${taskType} ${objectiveAr}`)) {
    return {
      ok: false,
      allowed: false,
      non_retryable: true,
      blocked_by_safety_gate: true,
      code: 'EXECUTIVE_TASK_FORBIDDEN_SCOPE',
      summary_ar: 'تم رفض إنشاء المهمة لأن نطاقها يمسّ النشر أو الإنفاق أو النواة المحمية أو V4/V5 أو GENESIS.',
    };
  }
  if (founderAuthorized !== true) {
    return {
      ok: false,
      allowed: false,
      non_retryable: true,
      blocked_by_safety_gate: true,
      code: 'EXECUTIVE_TASK_SERVER_AUTH_REQUIRED',
      summary_ar: 'يتطلب إنشاء المهام الداخلية تفويضاً مُتحقّقاً منه على مستوى الخادم (معرف الارتباط وحده لا يمنح صلاحية).',
    };
  }
  const inAllowlist = PREAUTHORIZED_INTERNAL_TASK_TYPES.has(taskType);
  if (!inAllowlist) {
    // Reject before INSERT even if the database trigger is unavailable.
    if (/^OMG-TG-EX-/i.test(String(correlationId || ''))) {
      return { ok: false, allowed: false, non_retryable: true, blocked_by_safety_gate: true,
        code: 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED',
        summary_ar: 'يتطلب إنشاء المهمة نوعًا داخليًا مصرحًا به وتفويضًا موثقًا.' };
    }
    return {
      ok: false,
      allowed: false,
      non_retryable: true,
      blocked_by_safety_gate: true,
      code: 'EXECUTIVE_TASK_TYPE_NOT_ALLOWLISTED',
      summary_ar: `نوع المهمة (${taskType}) غير مدرج في قائمة المهام الداخلية المصرّح بها مسبقاً.`,
    };
  }
  if (isChannelPaused && !PAUSED_CHANNEL_READONLY_TASK_TYPES.has(taskType)) {
    return {
      ok: false,
      allowed: false,
      non_retryable: true,
      blocked_by_safety_gate: true,
      code: 'PAUSED_CHANNEL_TASK_TYPE_BLOCKED',
      summary_ar: `القناة ${channelId} متوقفة حالياً — يُسمح فقط بمهام التشخيص والتحقيق القرائية.`,
    };
  }

  const authReceiptId = createCorrelationId('OMG-AUTH-RCPT');
  const nowIso = cairoNow().iso;
  try {
    const receiptRes = await db.prepare(
      `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
       VALUES (?, ?, 'EXECUTIVE_TASK_AUTHORIZED_RECEIPT', ?, ?, 'AUTHORIZED', ?, ?)`
    ).bind(
      authReceiptId,
      employeeId,
      channelId,
      String(correlationId || authReceiptId),
      JSON.stringify({
        auth_receipt_id: authReceiptId,
        policy: 'PREAUTHORIZED_INTERNAL_ALLOWLIST_V1',
        source_correlation_id: String(correlationId || ''),
        owner_employee_id: ownerId,
        task_type: taskType,
        is_channel_paused: Boolean(isChannelPaused),
        objective_preview: String(objectiveAr || '').slice(0, 140),
      }),
      nowIso,
    ).run();
    if (receiptRes?.success !== true || Number(receiptRes.meta?.changes) !== 1) {
      throw new Error('AUTH_RECEIPT_INSERT_FAILED');
    }
  } catch {
    return {
      ok: false,
      allowed: false,
      non_retryable: true,
      blocked_by_safety_gate: true,
      code: 'EXECUTIVE_TASK_AUTH_RECEIPT_FAILED',
      summary_ar: 'تعذّر حفظ إيصال التفويض الدائم في سجل التدقيق — تم إيقاف إنشاء المهمة بأمان.',
    };
  }

  const suffix = authReceiptId.replace(/[^A-Za-z0-9]/g, '').slice(-10) || uid('AT').replace(/[^A-Za-z0-9]/g, '').slice(-10);
  return {
    ok: true,
    allowed: true,
    auth_receipt_id: authReceiptId,
    policy: 'PREAUTHORIZED_INTERNAL_ALLOWLIST_V1',
    authorized_correlation_id: `OMG-AUTHTSK-${suffix}`,
  };
}


