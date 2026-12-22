/**
 * P2Media OMEGA — Unified Authorized Executive Tool Runtime (All 15 Employees, All 11 Layers)
 *
 * Gives authenticated Founder Telegram conversations and all OMEGA reasoning layers
 * genuine autonomous tool discovery, invocation, verification, and durable task creation:
 *  - ZERO hardcoded topic/command answers or YouTube-only shortcuts.
 *  - Employees inspect stored freshness vs Cairo time and independently decide whether
 *    to invoke live tools, create durable `omega_tasks`, preregister shadow experiments,
 *    record directives, or answer directly.
 *  - Preserves Founder authentication, kill-switch fencing, paused-channel (`zozo_crew`)
 *    write blocks, P0 cross-channel isolation, credential scrubbing, and $0.00 spend lock.
 *  - Sensitive external mutations (YouTube publish, live flag promotion, billing changes)
 *    remain fenced and are NOT exposed for unconfirmed execution.
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
  detectCrossChannelContamination,
  extractJsonSafe,
  fetchLiveArabicTrends,
  recordAgentMemory,
  researchLiveTagsAndHashtags,
} from './_creator-core.js';
import {
  createCorrelationId,
  createOmegaTask,
  getOmegaControlState,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import {
  containsCredentialPattern,
  retrieveInstitutionalKnowledge,
  runAutonomousCuriosityScan,
} from './_omega-collective-brain.js';
import { scanFutureRadarSignals } from './_omega-creative-evolution.js';
import { preregisterScientificExperiment } from './_omega-artificial-scientist.js';
import { measureActualLearningMetrics, recordAutonomousLearning, readTrustedSynapseScope, selectSynapseV2AdvisoryHints } from './_omega-synapse-layer.js';
import { listVerifiedFractalSkills } from './_omega-fractal-engine.js';
import {
  buildVerifiedPartialDeliveryReply,
  recoverBlockedExecutiveSynthesis,
  validateGroundedExecutiveReply,
} from './_omega-synthesis-recovery.js';
import {
  buildEmployeeIntelligenceProfiles,
  truthfulOmegaStatus,
} from './_omega-continuous-assurance.js';
import { healExpiredProviderCooldowns } from './_omega-dual-intelligence.js';
import {
  computeOptimalPublishSchedule,
  runSalmaAudienceLearningEngine,
  syncYouTubeAudienceComments,
  syncYouTubeReportingJobsAndReports,
} from './_audience-intelligence.js';
import { getDailyBudgetSummary } from './_budget-controller.js';
import { buildCompactArchitectureDigest, computeUtcCairoTimeContract } from './_omega-architecture-registry.js';
import { syncLiveYouTubeChannelStats } from './api/channels.js';
import { conveneChannelExecutiveMeeting } from './api/meeting.js';
import { generateEpisodeWithAgents, releaseEpisodesFromCompletedWorkday } from './api/episodes.js';
import { probeLiveCapabilities } from './api/resources.js';
import { loadEmployeeKnowledgeProfile } from './_omega-founder-daily-brief.js';

function compactJson(obj, maxChars = 1800) {
  const raw = JSON.stringify(obj ?? null);
  if (!raw) return 'null';
  return raw.length > maxChars ? `${raw.slice(0, maxChars)}...(trimmed)` : raw;
}

function sanitizeOutgoingExecutiveReply(text = '') {
  let out = String(text || '');
  out = out.replace(/<thought>[\s\S]*?<\/thought>/gi, '');
  out = out.replace(/\[INTERNAL_TRACE\][\s\S]*?\[\/INTERNAL_TRACE\]/gi, '');
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/ya29\.[0-9A-Za-z_-]{15,}/g, '[REDACTED_SECRET]');
  out = out.replace(/1\/\/[0-9A-Za-z_-]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/GOCSPX-[0-9A-Za-z_-]{10,}/g, '[REDACTED_SECRET]');
  out = out.replace(/ghp_[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/sk-[0-9A-Za-z]{20,}/g, '[REDACTED_SECRET]');
  out = out.replace(/\b(?:client_secret|refresh_token|access_token|api_key|studio_bridge_key|founder_auth_token)\s*[:=]\s*['"]?[A-Za-z0-9_./-]{6,}/gi, '[REDACTED_SECRET]');
  return out.trim().slice(0, 24000);
}

function sanitizeArgsRecursive(value, channelId) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (containsCredentialPattern(value)) {
      throw new Error('EXECUTIVE_TOOL_CREDENTIAL_BLOCKED');
    }
    if (channelId) {
      const check = detectCrossChannelContamination(channelId, value);
      if (check.contaminated) {
        throw new Error(`EXECUTIVE_TOOL_CROSS_CHANNEL_BLOCKED:${check.reason || channelId}`);
      }
    }
    return sanitizeOutgoingExecutiveReply(value).slice(0, 1200);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item) => sanitizeArgsRecursive(item, channelId));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, 20)) {
      out[String(k).slice(0, 64)] = sanitizeArgsRecursive(v, channelId);
    }
    return out;
  }
  return value;
}

function computeStalenessHours(updatedAt, nowMs = Date.now()) {
  if (!updatedAt) return null;
  const s = String(updatedAt).trim();
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(s) ? s : `${s.replace(' ', 'T')}+02:00`;
  const ts = Date.parse(normalized);
  if (!Number.isFinite(ts)) return null;
  return Number(Math.max(0, (nowMs - ts) / 3600000).toFixed(1));
}

async function fetchRecentGitHubRunsCompact(env = {}) {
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

export const PREAUTHORIZED_INTERNAL_TASK_TYPES = new Set([
  'INTERNAL_INVESTIGATION',
  'QUALITY_AUDIT',
  'SEO_TITLE_AUDIT',
  'CREATIVE_REFINEMENT',
  'TELEMETRY_DIAGNOSTIC',
  'REMEDIATION_PLAN',
  'RESEARCH_ANALYSIS',
  'FOLLOWUP_REVIEW',
  'FOLLOW_UP',
  'COMMENT_ANALYSIS',
]);

export const PAUSED_CHANNEL_READONLY_TASK_TYPES = new Set([
  'INTERNAL_INVESTIGATION',
  'QUALITY_AUDIT',
  'TELEMETRY_DIAGNOSTIC',
  'RESEARCH_ANALYSIS',
]);

const FORBIDDEN_EXECUTIVE_TASK_PATTERN = /(?:\b(?:PUBLISH|UPLOAD|YOUTUBE_UPLOAD|TIKTOK_UPLOAD|SPEND|BILLING|PAYMENT|DEPLOY|MERGE_PR|GENESIS|IMMUTABLE_KERNEL|CREDENTIAL|OAUTH|SECRET_KEY|API_KEY|DROP_TABLE|DELETE_DB)\b|\bV4\b|\bV5\b|نشر على يوتيوب|رفع على يوتيوب|رفع يوتيوب|تعديل الميزانية|صرف فلوس|تعديل النواة|فتح جينيسيس)/i;

/**
 * Server-validated authorization gate for `create_durable_executive_task`.
 * A correlation ID or prefix NEVER grants permission on its own:
 *   1) Kill switch must be inactive (`kill_switch_active === 0`).
 *   2) Canonical owner employee must exist in `CANONICAL_AGENT_BY_ID`.
 *   3) Objective and task_type must pass forbidden side-effect/governance blocklist.
 *   4) Server-authenticated `founderAuthorized === true` is mandatory.
 *   5) `task_type` must be in `PREAUTHORIZED_INTERNAL_TASK_TYPES` (and `PAUSED_CHANNEL_READONLY_TASK_TYPES` on paused channels).
 *   6) Durable authorization receipt (`EXECUTIVE_TASK_AUTHORIZED_RECEIPT`) must be persisted in `omega_audit_log`
 *      BEFORE task creation; only then is a receipt-bound correlation ID (`OMG-AUTHTSK-...`) minted.
 */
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

export const EXECUTIVE_TOOL_REGISTRY = Object.freeze({
  sync_channel_analytics_live: {
    name: 'sync_channel_analytics_live',
    domain: 'analytics',
    layer: 'L1+L4+L9',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Sync fresh live YouTube Data v3 + YouTube Analytics v2 (28d views, watch hours, retention, subs, recent comments) and persist updated timestamp in D1. Optional args: {"include_reporting_csv":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const sync = await syncLiveYouTubeChannelStats(env, channelId);
      let reporting = null;
      if (args.include_reporting_csv === true) {
        reporting = await syncYouTubeReportingJobsAndReports(env, { channelId, maxDownloadsPerRun: 1 }).catch((e) => ({
          ok: false, error: String(e?.message || e).slice(0, 120),
        }));
      }
      const freshChannel = db
        ? await db.prepare('SELECT id, name, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null)
        : null;
      const ok = Boolean(sync?.synced || sync?.ok);
      return {
        ok,
        data: {
          synced: Boolean(sync?.synced),
          analytics_v2_synced: Boolean(sync?.analytics_v2_synced),
          synced_at_cairo: sync?.synced_at_cairo || cairoNow().iso,
          subscribers: sync?.subscribers ?? freshChannel?.subscribers ?? null,
          total_views: sync?.total_views ?? null,
          video_count: sync?.video_count ?? null,
          analytics_28d: sync?.analytics_28d || null,
          recent_comments_count: sync?.recent_comments_count ?? 0,
          recent_comments: (sync?.recent_comments || []).slice(0, 3).map((c) => String(c?.text || '').slice(0, 90)),
          analytics_note: sync?.analytics_note || sync?.reason || null,
          db_updated_at: freshChannel?.updated_at || null,
          reporting_csv: reporting ? {
            ok: Boolean(reporting.ok),
            impression_weighted_ctr_pct: reporting?.impression_weighted_summary?.impression_weighted_ctr_pct ?? null,
            total_impressions: reporting?.impression_weighted_summary?.total_impressions ?? null,
          } : undefined,
        },
        summary_ar: ok
          ? `تمت المزامنة الحية بنجاح بتاريخ ${sync.synced_at_cairo || cairoNow().iso}: ${sync.subscribers} مشترك، ${sync.total_views} إجمالي مشاهدات، ${sync.video_count} فيديو.`
          : `تعذرت المزامنة الحية (${sync?.reason || 'sync_failed'}).`,
      };
    },
  },

  inspect_channel_telemetry_and_freshness: {
    name: 'inspect_channel_telemetry_and_freshness',
    domain: 'analytics',
    layer: 'L1+L9',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Read current D1 channel telemetry, exact updated_at staleness in hours vs Cairo now, latest episodes, and recent shorts intelligence. Args: {}.',
    async execute({ db, channelId }) {
      const cairo = cairoNow();
      const [ch, eps, shortsCount] = await Promise.all([
        db.prepare('SELECT id, name, handle, auto_pilot_enabled, subscribers, views_28d, watch_hours_28d, avg_pct_viewed, ctr_percent, updated_at FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
        db.prepare('SELECT id, title_ar, publish_status, youtube_video_id, views_count, ctr_percent, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare("SELECT COUNT(*) AS c FROM yt_shorts_intelligence WHERE channel_id = ?").bind(channelId).first().catch(() => ({ c: 0 })),
      ]);
      const stalenessHours = computeStalenessHours(ch?.updated_at);
      return {
        ok: Boolean(ch),
        data: {
          cairo_now: cairo,
          channel: ch || null,
          staleness_hours: stalenessHours,
          is_stale_over_6h: stalenessHours !== null ? stalenessHours > 6 : true,
          shorts_intelligence_rows: Number(shortsCount?.c || 0),
          recent_episodes: eps?.results || [],
        },
        summary_ar: ch
          ? `آخر تحديث مخزن للقناة ${ch.updated_at || 'غير مسجل'} (عمر البيانات: ${stalenessHours ?? 'غير معروف'} ساعة؛ الوقت الآن ${cairo.date} ${cairo.hhmm}).`
          : 'تعذر قراءة بيانات القناة.',
      };
    },
  },

  run_audience_learning_analysis: {
    name: 'run_audience_learning_analysis',
    domain: 'analytics',
    layer: 'L4+L5',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Run Salma audience learning engine and optimal publish schedule calculation on real channel data. Args: {}.',
    async execute({ db, channelId }) {
      const [learning, schedule] = await Promise.all([
        runSalmaAudienceLearningEngine(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        computeOptimalPublishSchedule(db, { channelId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
      ]);
      return {
        ok: Boolean(learning || schedule),
        data: { learning, publish_schedule: schedule },
        summary_ar: 'تم تشغيل محرك تحليل الجمهور وجدولة النشر المثلى على البيانات المتاحة.',
      };
    },
  },

  fetch_live_egypt_trends: {
    name: 'fetch_live_egypt_trends',
    domain: 'research',
    layer: 'L2+L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Fetch live Google Trends Egypt and YouTube Trending Egypt signals now. Args: {}.',
    async execute({ env, channelId }) {
      const radar = await fetchLiveArabicTrends(env, { channelId });
      const ok = Number(radar?.count || 0) > 0 || (radar?.youtube_trending_eg || []).length > 0;
      return {
        ok,
        data: {
          fetched_at_cairo: cairoNow().iso,
          count: Number(radar?.count || 0),
          google_trends_eg: (radar?.trends || []).slice(0, 8).map((t) => t.topic || t),
          youtube_trending_eg: (radar?.youtube_trending_eg || []).slice(0, 6).map((v) => ({
            title: v.title, views: v.views,
          })),
        },
        summary_ar: ok
          ? `تم سحب ${Number(radar?.count || 0)} ترند حي من مصر الآن.`
          : 'تعذر سحب ترندات مصر الحية حالياً.',
      };
    },
  },

  scan_curiosity_and_future_radar: {
    name: 'scan_curiosity_and_future_radar',
    domain: 'research',
    layer: 'L2+L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Run OMEGA autonomous curiosity scan and future radar signal check for this channel. Args: {}.',
    async execute({ db, channelId, employeeId, correlationId }) {
      const [curiosity, radar, recent] = await Promise.all([
        runAutonomousCuriosityScan(db, { channelId, actorEmployeeId: employeeId, correlationId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        scanFutureRadarSignals(db, { channelId, correlationId }).catch((e) => ({ ok: false, error: String(e?.message || e) })),
        db.prepare('SELECT id, discovery_type, observation_ar, created_at FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      return {
        ok: true,
        data: {
          curiosity_discoveries_count: Array.isArray(curiosity?.discoveries) ? curiosity.discoveries.length : 0,
          future_radar: radar,
          recent_discoveries: recent?.results || [],
        },
        summary_ar: 'تم فحص رادار الفضول والاكتشافات المستقبلية للقناة.',
      };
    },
  },

  research_seo_tags: {
    name: 'research_seo_tags',
    domain: 'research',
    layer: 'L3',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Research live Arabic SEO tags and hashtags for a topic on this channel. Args: {"topic_ar":"...","title_ar":"..."}.',
    async execute({ db, env, channelId }, args = {}) {
      const topicAr = String(args.topic_ar || args.title_ar || '').trim();
      if (!topicAr) return { ok: false, error: 'TOPIC_REQUIRED', summary_ar: 'مطلوب topic_ar للبحث.' };
      const ch = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => ({ id: channelId }));
      const res = await researchLiveTagsAndHashtags(env, {
        topicAr,
        titleAr: String(args.title_ar || topicAr),
        channel: ch,
        dialect: 'egyptian',
      });
      return {
        ok: Boolean(res),
        data: res,
        summary_ar: `تم فحص كلمات البحث والهاشتاجات لموضوع «${topicAr.slice(0, 60)}».`,
      };
    },
  },

  inspect_production_and_schedule: {
    name: 'inspect_production_and_schedule',
    domain: 'production',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect latest Council meeting, recent episodes queue, live GitHub Actions Studio workflow runs, provider budget ledger, workday task counts, and read-only autonomy tables summary (dynamic publish decisions, collab events, collab proposals, proposed skills). Args: {}.',
    async execute({ db, env, channelId }) {
      // Auto-heal expired provider COOLDOWN rows before reporting live health so stale incidents never mislead Tarek (AGT-10)
      await healExpiredProviderCooldowns(db).catch(() => null);
      const [meeting, episodes, gh, activeWorkday, incompletePriorWorkdays, studioReleases, provHealth, dsDaily, cfBudget, autonomySummary] = await Promise.all([
        db.prepare('SELECT id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY meeting_date DESC, created_at DESC LIMIT 2').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT id, title_ar, hook_ar, format, publish_status, ypp_score, youtube_video_id, views_count, json_extract(script_json,\'$.verse_mode\') AS verse_mode, json_extract(script_json,\'$.surah_ayah_ref\') AS surah_ayah_ref, json_extract(script_json,\'$.scheduled_publish_at\') AS scheduled_publish_at, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5').bind(channelId).all().catch(() => ({ results: [] })),
        fetchRecentGitHubRunsCompact(env),
        // Always prioritize the MOST RECENT calendar workday date so an old PARTIAL workday never hijacks today's COMPLETED workday!
        db.prepare(`SELECT idempotency_key, status, correlation_id, updated_at,
            json_extract(response_json,'$.workday_id') AS workday_id,
            json_extract(response_json,'$.date') AS workday_date
          FROM omega_idempotency_keys
          WHERE scope='founder_live_workday' AND channel_id=?
          ORDER BY COALESCE(json_extract(response_json,'$.date'), substr(updated_at,1,10)) DESC, updated_at DESC LIMIT 1`).bind(channelId).first().catch(() => null),
        db.prepare(`SELECT idempotency_key, status, correlation_id, updated_at,
            json_extract(response_json,'$.workday_id') AS workday_id,
            json_extract(response_json,'$.date') AS workday_date
          FROM omega_idempotency_keys
          WHERE scope='founder_live_workday' AND channel_id=? AND status NOT IN ('COMPLETED')
          ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare("SELECT idempotency_key, status, updated_at, substr(response_json,1,160) AS summary FROM omega_idempotency_keys WHERE scope='studio_workday_release' AND channel_id=? ORDER BY updated_at DESC LIMIT 4").bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT provider, status, last_error_code, cooldown_until, last_success_at, updated_at FROM omega_provider_health ORDER BY provider').all().catch(() => ({ results: [] })),
        db.prepare('SELECT usage_key, requests_count, error_429_count, total_tokens FROM omega_deepseek_quota_daily ORDER BY rowid DESC LIMIT 2').all().catch(() => ({ results: [] })),
        db.prepare("SELECT day_utc, ceiling_neurons, used_neurons, reserved_neurons FROM creator_budget_daily WHERE provider='cloudflare_workers_ai' ORDER BY rowid DESC LIMIT 2").all().catch(() => ({ results: [] })),
        readAutonomyTablesSummary(db, channelId, { limit: 3 }),
      ]);
      const wdTaskCountsRes = activeWorkday?.correlation_id
        ? await db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? AND correlation_id = ? GROUP BY status')
            .bind(channelId, activeWorkday.correlation_id).all().catch(() => ({ results: [] }))
        : await db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? GROUP BY status')
            .bind(channelId).all().catch(() => ({ results: [] }));
      const workdayTaskCounts = { COMPLETED: 0, PENDING: 0, RUNNING: 0, OUTCOME_UNVERIFIED: 0, FAILED: 0 };
      for (const r of (wdTaskCountsRes?.results || [])) {
        workdayTaskCounts[String(r.status || 'UNKNOWN')] = Number(r.cnt || 0);
      }
      const nowMs = Date.now();
      const healthRows = (provHealth?.results || []).map((h) => {
        const cdMs = h.cooldown_until ? Date.parse(String(h.cooldown_until)) : NaN;
        const activeCooldown = h.status === 'COOLDOWN' && Number.isFinite(cdMs) && cdMs > nowMs;
        return {
          ...h,
          status: activeCooldown ? 'COOLDOWN' : (h.status === 'COOLDOWN' ? 'HEALTHY' : h.status),
          cooldown_active: activeCooldown,
        };
      });
      const hasHealthyModel = healthRows.some((h) => h.status === 'HEALTHY');
      const hasPublicCooldown = healthRows.some((h) => h.provider === 'gemini_public_audience' && h.cooldown_active);
      const parsedMeetings = (meeting?.results || []).map((m) => {
        const dec = extractJsonSafe(m.decision_json) || {};
        return {
          id: m.id,
          meeting_date: m.meeting_date,
          meeting_slot: m.meeting_slot,
          studio_state: dec.studio_state || null,
          production_plan_approved: dec.production_plan_approved ?? null,
          primary_topic: dec.today_primary_slot?.topic_ar || null,
          primary_why_chosen_ar: dec.today_primary_slot?.why_chosen_ar || null,
          secondary_topic: dec.today_secondary_slot?.topic_ar || null,
          secondary_why_chosen_ar: dec.today_secondary_slot?.why_chosen_ar || null,
        };
      });
      const deployedSha = String(env?.CF_PAGES_COMMIT_SHA || '').trim() || null;
      return {
        ok: true,
        data: {
          deployed_sha: deployedSha,
          health_metadata: {
            status: 'healthy',
            deployed_commit_sha: deployedSha,
            runtime_env: String(env?.P2MEDIA_RUNTIME_ENV || 'unknown'),
            cairo_now: cairoNow(),
          },
          standing_release_auth_active: String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true',
          active_workday: activeWorkday || null,
          incomplete_prior_workdays: (incompletePriorWorkdays?.results || []).filter((w) => w.idempotency_key !== activeWorkday?.idempotency_key),
          workday_task_counts: workdayTaskCounts,
          studio_releases: studioReleases?.results || [],
          budget_ledger: {
            cooldown_isolation_verified: !hasPublicCooldown || hasHealthyModel,
            provider_health: healthRows,
            sandbase_silver_daily: dsDaily?.results || [],
            workers_ai_neurons: cfBudget?.results || [],
          },
          recent_meetings: parsedMeetings,
          recent_episodes: episodes?.results || [],
          autonomy_tables_summary: autonomySummary,
          github_actions_runs: gh,
        },
        summary_ar: `تم فحص الإنتاج والمحاضر (${parsedMeetings.length}) والحلقات (${(episodes?.results || []).length}) وسجل GitHub Actions وملخص جداول الاستقلالية (قرارات النشر=${autonomySummary.omega_dynamic_publish_decisions.total}، أحداث التعاون=${autonomySummary.omega_collab_events.total}، مقترحات التعاون=${autonomySummary.omega_collab_proposals.total}، المهارات المقترحة=${autonomySummary.omega_proposed_skills.total}).`,
      };
    },
  },

  convene_executive_council: {
    name: 'convene_executive_council',
    domain: 'production',
    layer: 'L1+L2+L3',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Convene the channel executive Council meeting (respects hold/release governance; blocked on paused channels). Args: {}.',
    async execute({ env, channelId }) {
      const mtg = await conveneChannelExecutiveMeeting(env, {
        channelId,
        meetingSlot: 'telegram_founder_request',
        notifyTelegram: false,
      });
      const ok = Boolean(mtg && (mtg.id || mtg.meeting_id || mtg.status === 'HOLD_FOR_PRODUCTION_RELEASE' || mtg.status === 'COUNCIL_ALREADY_SAVED'));
      return {
        ok,
        data: {
          meeting_id: mtg?.id || mtg?.meeting_id || null,
          status: mtg?.status || null,
          model_used: mtg?.model_used || null,
          primary_topic: mtg?.decision?.today_primary_slot?.topic_ar || null,
          secondary_topic: mtg?.decision?.today_secondary_slot?.topic_ar || null,
          held_for_production_release: Boolean(mtg?.held_for_production_release || mtg?.status === 'HOLD_FOR_PRODUCTION_RELEASE'),
        },
        summary_ar: ok
          ? `نتيجة المجلس: ${mtg?.status || 'SAVED'} (${mtg?.id || mtg?.meeting_id || 'N/A'}).`
          : `تعذر عقد المجلس (${mtg?.status || 'COUNCIL_UNAVAILABLE'}).`,
      };
    },
  },

  prepare_episode_draft: {
    name: 'prepare_episode_draft',
    domain: 'production',
    layer: 'L3',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Prepare a new Short script draft via the agent pipeline or release verified completed workday episodes (never publishes directly to YouTube; blocked on paused channels). Args: {"slot":"primary|secondary","topic_ar":"optional explicit topic"}.',
    async execute({ env, channelId }, args = {}) {
      const slot = args.slot === 'secondary' ? 'secondary' : 'primary';
      const explicitTopic = String(args.topic_ar || '').trim();
      const isProd = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
      if (isProd && !explicitTopic) {
        const rel = await releaseEpisodesFromCompletedWorkday(env, { channelId, slots: [slot] });
        const item = (rel?.released || [])[0] || null;
        return {
          ok: Boolean(item?.episode_id),
          data: rel,
          summary_ar: item?.episode_id
            ? `تم تحرير مسودة الحلقة من وردية الفريق المعتمدة (${item.episode_id}): «${item.title_ar}» (حالة: ${item.publish_status}).`
            : `تعذر تحرير مسودة من الوردية (${rel?.status || 'WORKDAY_RELEASE_BLOCKED'}).`,
        };
      }
      const ep = await generateEpisodeWithAgents(env, {
        channelId,
        slot,
        topic: explicitTopic,
        fastOnDemand: !isProd,
      });
      return {
        ok: Boolean(ep?.id),
        data: {
          episode_id: ep?.id || null,
          title_ar: ep?.title_ar || null,
          publish_status: ep?.publish_status || null,
          ypp_score: ep?.ypp_score ?? null,
          status: ep?.status || null,
        },
        summary_ar: ep?.id
          ? `تم تجهيز مسودة الحلقة (${ep.id}): «${ep.title_ar}» (حالة: ${ep.publish_status}).`
          : `تعذر تجهيز مسودة الحلقة (${ep?.status || 'GENERATION_BLOCKED'}).`,
      };
    },
  },

  release_verified_workday_episodes: {
    name: 'release_verified_workday_episodes',
    domain: 'production',
    layer: 'L1+L3+L8',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Idempotently release primary/secondary Short episodes from today’s verified completed LIVE_ADAPTIVE workday into the Studio render queue (tamanina_space only, $0.00). Args: {"workday_id":"optional WD-..."}.',
    async execute({ env, channelId }, args = {}) {
      const res = await releaseEpisodesFromCompletedWorkday(env, {
        channelId,
        workdayId: String(args.workday_id || '').trim(),
      });
      const ready = (res?.released || []).filter((r) => r.episode_id);
      return {
        ok: Boolean(res?.ok && ready.length > 0),
        data: res,
        summary_ar: ready.length > 0
          ? `تم تأكيد ${ready.length} حلقة في طابور الاستوديو: ${ready.map((r) => `${r.episode_id} (${r.publish_status})`).join('، ')}.`
          : `لم يتم تحرير حلقات جديدة (${res?.status || 'NOT_RELEASED'}).`,
      };
    },
  },

  inspect_employee_knowledge_profile: {
    name: 'inspect_employee_knowledge_profile',
    domain: 'learning',
    layer: 'L2+L5+L10+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect any employee’s (AGT-01..AGT-16) real completed work, active plans and reasons, acquired individual memories, discoveries (truthful if none), validated/rejected hypotheses, skills/tools, and SYNAPSE transfers. Args: {"employee_id":"AGT-01..AGT-16"}.',
    async execute({ db, channelId, employeeId }, args = {}) {
      const targetId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.employee_id || '').trim())
        ? String(args.employee_id).trim()
        : employeeId;
      const profile = await loadEmployeeKnowledgeProfile(db, { channelId, employeeId: targetId });
      return {
        ok: Boolean(profile?.available),
        data: profile,
        summary_ar: profile?.available
          ? `ملف ${profile.name_ar} (${profile.employee_id}): أعمال مكتملة=${profile.completed_work.length}، خطط حالية=${profile.current_plans_and_reasons.length}، دروس فردية=${profile.acquired_lessons.length}، اكتشافات=${profile.discoveries.length} (${profile.no_discovery_truth_ar || 'موجودة'})، تجارب مؤكدة=${profile.validated_hypotheses.length}/مرفوضة=${profile.rejected_hypotheses.length}.`
          : 'تعذر تحميل ملف المعرفة للموظف.',
      };
    },
  },

  inspect_experiments_and_evidence: {
    name: 'inspect_experiments_and_evidence',
    domain: 'experiments',
    layer: 'L4+L5',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect preregistered scientific experiments and measured evidence ledger entries for this channel. Args: {}.',
    async execute({ db, channelId }) {
      const [exps, evds] = await Promise.all([
        db.prepare('SELECT id, proposer_agent_id, question_ar, hypothesis_ar, stage, verdict, evidence_mode, updated_at FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 6').bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 8').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      return {
        ok: true,
        data: { experiments: exps?.results || [], evidence: evds?.results || [] },
        summary_ar: `تم فحص ${(exps?.results || []).length} تجربة علمية و${(evds?.results || []).length} سجل دليل مقاس.`,
      };
    },
  },

  preregister_scientific_experiment: {
    name: 'preregister_scientific_experiment',
    domain: 'experiments',
    layer: 'L4',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Preregister a falsifiable shadow/offline scientific experiment in D1 ($0 spend). Args: {"question_ar":"...","hypothesis_ar":"...","metric_name":"...","baseline_desc":"...","challenger_desc":"..."}.',
    async execute({ db, env, channelId, employeeId, correlationId }, args = {}) {
      const questionAr = String(args.question_ar || '').trim();
      const hypothesisAr = String(args.hypothesis_ar || '').trim();
      const metricName = String(args.metric_name || 'retention_or_ctr').trim();
      if (!questionAr || !hypothesisAr) {
        return { ok: false, error: 'EXPERIMENT_SPEC_INCOMPLETE', summary_ar: 'مطلوب question_ar و hypothesis_ar لتسجيل تجربة علمية.' };
      }
      const expEnv = {
        ...env,
        P2MEDIA_FF_OMEGA_ENABLED: 'true',
        P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
      };
      const exp = await preregisterScientificExperiment(db, {
        env: expEnv,
        channelId,
        proposerAgentId: employeeId,
        evidenceMode: 'OFFLINE_VALIDATION',
        founderApprovedLive: false,
        questionAr,
        hypothesisAr,
        baselineSpec: { description: String(args.baseline_desc || 'current_baseline') },
        challengerSpec: { description: String(args.challenger_desc || 'proposed_challenger') },
        successCriteria: { metric: metricName, min_improvement_pp: Number(args.min_improvement_pp || 2) },
        correlationId,
      });
      const expId = exp?.experiment_id || exp?.id || null;
      return {
        ok: Boolean(exp?.ok && expId),
        experiment_id: expId,
        data: {
          experiment_id: expId,
          stage: exp?.stage || 'PREREGISTERED',
          evidence_mode: 'OFFLINE_VALIDATION',
          preregistration_hash: exp?.preregistration_hash || null,
          status: exp?.status || null,
        },
        summary_ar: expId
          ? `تم تسجيل التجربة العلمية مسبقاً برقم ${expId} (وضع OFFLINE_VALIDATION بتكلفة $0).`
          : `تعذر تسجيل التجربة العلمية (${exp?.status || 'PREREGISTER_FAILED'}).`,
      };
    },
  },

  inspect_governance_budget_and_team: {
    name: 'inspect_governance_budget_and_team',
    domain: 'management',
    layer: 'L6+L7+L9',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect truthful OMEGA governance status, active providers, local budget ledger, and 15-employee intelligence profiles. Args: {}.',
    async execute({ db, env, channelId }) {
      const [status, budget, probes, profiles, providerHealthRows, dailyProviderRows] = await Promise.all([
        truthfulOmegaStatus(db, env).catch(() => null),
        getDailyBudgetSummary(db, { provider: 'cloudflare_workers_ai' }).catch(() => null),
        probeLiveCapabilities(env).catch(() => null),
        buildEmployeeIntelligenceProfiles(db, { channelId, env }).catch(() => null),
        db.prepare(`SELECT provider, status, last_error_code, cooldown_until, updated_at FROM omega_provider_health ORDER BY provider`).all().then((r) => r.results).catch(() => []),
        db.prepare(`SELECT provider, usage_date_utc, requests_count, total_tokens, error_429_count, updated_at FROM omega_deepseek_quota_daily WHERE usage_date_utc = date('now')`).all().then((r) => r.results).catch(() => []),
      ]);
      const timeContract = computeUtcCairoTimeContract();
      const archDigest = buildCompactArchitectureDigest(env);
      const gemHealth = (providerHealthRows || []).find((h) => h.provider === 'gemini_public_audience') || null;
      const sbHealth = (providerHealthRows || []).find((h) => h.provider === 'sandbase') || null;
      const dsQuota = (dailyProviderRows || []).find((d) => String(d.provider || '').includes('sandbase') || String(d.provider || '').includes('deepseek')) || null;
      return {
        ok: true,
        data: {
          omega_status: status ? {
            operating_mode: status.operating_mode,
            omega_enabled: status.omega_enabled,
            kill_switch_active: status.kill_switch_active,
          } : null,
          timezone_contract: timeContract,
          provider_resource_pools: {
            cloudflare_workers_runtime: {
              uses_workers_ai_neurons: false,
              status: 'ACTIVE_INDEPENDENT',
              note: 'Executes JS Workers, D1 SQL, and outbound HTTPS fetch() to Gemini/DeepSeek with zero Workers AI neuron consumption.',
            },
            google_gemini_api: {
              uses_workers_ai_neurons: false,
              health_status: gemHealth?.status || 'UNKNOWN',
              last_error_code: gemHealth?.last_error_code || null,
              cooldown_until: gemHealth?.cooldown_until || null,
              role: 'Primary external LLM + Gemini TTS + Vision QA',
            },
            sandbase_deepseek_silver_api: {
              uses_workers_ai_neurons: false,
              health_status: sbHealth?.status || 'UNKNOWN',
              last_error_code: sbHealth?.last_error_code || null,
              daily_free_cap: 2000,
              requests_today_utc: Number(dsQuota?.requests_count || 0),
              total_tokens_today_utc: Number(dsQuota?.total_tokens || 0),
              role: 'Minimum qualified free LLM fallback floor (deepseek/deepseek-v4.1-flash:free)',
            },
            cloudflare_workers_ai_neurons: {
              scope: 'cloudflare_workers_ai_only_flux_images_in_prod',
              does_not_block_external_gemini_or_deepseek: true,
              used_neurons: budget?.used_neurons ?? null,
              ceiling_neurons: budget?.ceiling_neurons ?? 9000,
              remaining_neurons: budget?.remaining_neurons ?? null,
              utc_reset_in_cairo: timeContract.utc_midnight_in_cairo,
              hours_until_utc_reset: timeContract.hours_until_utc_reset,
            },
          },
          // Legacy keys preserved for backward compatibility, explicitly scoped to Workers AI only:
          budget_summary: budget ? { ...budget, scope: 'cloudflare_workers_ai_only_not_gemini_or_deepseek' } : null,
          flux_local_ledger: probes?.probes?.cloudflare_flux_images?.budget || null,
          architecture_provenance: archDigest,
          observed_at_utc: timeContract.utc_iso,
          employees_tracked: profiles?.profiles?.length ?? null,
          employees_with_live_receipts: profiles?.profiles?.filter((p) => p.verified_live_traces > 0).length ?? null,
          daily_provider_usage: dailyProviderRows,
        },
        summary_ar: profiles?.profiles ? `تمت قراءة ${profiles.profiles.length} ملفًا وموارد كل مزوّد بشكل مستقل (نيرونات Workers AI تخص صور FLUX فقط ولا تمنع Gemini أو DeepSeek).` : 'تعذرت قراءة ملفات الموظفين.',
      };
    },
  },

  create_durable_executive_task: {
    name: 'create_durable_executive_task',
    domain: 'management',
    layer: 'L1+L6+L8',
    mode: 'task_create',
    allowed_on_paused: true,
    description: 'Create a real durable executable task in omega_tasks assigned to any canonical employee (AGT-01..AGT-16) for allowlisted pre-authorized internal task types (INTERNAL_INVESTIGATION, QUALITY_AUDIT, SEO_TITLE_AUDIT, CREATIVE_REFINEMENT, TELEMETRY_DIAGNOSTIC, REMEDIATION_PLAN, RESEARCH_ANALYSIS, FOLLOWUP_REVIEW, COMMENT_ANALYSIS). Args: {"owner_employee_id":"AGT-..","task_type":"...","objective_ar":"...","acceptance_criteria_ar":"..."}.',
    async execute({ db, channelId, employeeId, correlationId, founderAuthorized = false, isChannelPaused = false, runtime }, args = {}) {
      const serverFounderAuth = founderAuthorized === true || runtime?.founderAuthorized === true;
      const ownerId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.owner_employee_id || '').trim())
        ? String(args.owner_employee_id).trim()
        : employeeId;
      const objectiveAr = String(args.objective_ar || '').trim();
      if (!objectiveAr) {
        return { ok: false, error: 'OBJECTIVE_REQUIRED', summary_ar: 'مطلوب objective_ar لإنشاء مهمة تنفيذية.' };
      }
      const cleanType = String(args.task_type || 'FOUNDER_EXECUTIVE_TASK')
        .trim().toUpperCase().replace(/[ -]+/g, '_') || 'FOUNDER_EXECUTIVE_TASK';

      const authz = await authorizeDurableExecutiveTaskCreation(db, {
        channelId,
        employeeId,
        ownerId,
        taskType: cleanType,
        objectiveAr,
        correlationId,
        founderAuthorized: serverFounderAuth,
        isChannelPaused: Boolean(isChannelPaused || runtime?.isChannelPaused === true),
      });
      if (!authz.allowed || !authz.auth_receipt_id || !authz.authorized_correlation_id) {
        return {
          ok: false,
          blocked_by_safety_gate: Boolean(authz.blocked_by_safety_gate),
          non_retryable: Boolean(authz.non_retryable),
          created_task_id: null,
          error: authz.code,
          summary_ar: authz.summary_ar,
        };
      }

      const idemKey = String(args.idempotency_key || `exec-task:${channelId}:${ownerId}:${cleanType}:${objectiveAr.slice(0, 64)}:${cairoNow().date}`).trim();
      const existingTask = await db.prepare(
        `SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = ? AND scope = 'executive_task_create' AND status = 'COMPLETED' LIMIT 1`
      ).bind(idemKey).first().catch(() => null);
      if (existingTask?.response_json) {
        const prev = extractJsonSafe(existingTask.response_json);
        if (prev?.task_id) {
          return {
            ok: true,
            deduplicated: true,
            created_task_id: prev.task_id,
            idempotency_key: idemKey,
            data: prev,
            summary_ar: `المهمة موجودة وموثّقة مسبقاً برقم ${prev.task_id} (بدون تكرار، مفتاح عدم التكرار: ${idemKey}).`,
          };
        }
      }
      const effectiveCorrelationId = authz.authorized_correlation_id;
      let created;
      try {
        created = await createOmegaTask(db, {
          channelId,
          taskType: cleanType,
          depth: 0,
          correlationId: effectiveCorrelationId,
        });
      } catch (err) {
        const msg = String(err?.message || err);
        if (/P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED|P0_TELEGRAM_TEMPLATE_TASK_BLOCKED/i.test(msg)) {
          return {
            ok: false,
            blocked_by_safety_gate: true,
            non_retryable: true,
            created_task_id: null,
            error: 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED',
            summary_ar: 'إنشاء مهام عامة مباشرة في omega_tasks من المحادثة النصية محظور أمنياً ببوابة P0. استخدم نوع مهمة داخلي مصرّح به (مثل INTERNAL_INVESTIGATION أو RESEARCH_ANALYSIS) أو أداة delegate_specialist_subtask.',
          };
        }
        throw err;
      }
      const checkpoint = {
        source: 'preauthorized_internal_executive_task',
        requested_by: 'founder',
        created_by_employee_id: employeeId,
        owner_employee_id: ownerId,
        owner_name_ar: CANONICAL_AGENT_BY_ID[ownerId]?.name_ar || ownerId,
        objective_ar: objectiveAr,
        acceptance_criteria_ar: String(args.acceptance_criteria_ar || '').trim(),
        idempotency_key: idemKey,
        auth_receipt_id: authz.auth_receipt_id || null,
        authorization_policy: authz.policy || null,
        source_correlation_id: correlationId,
        created_at_cairo: cairoNow().iso,
      };
      await db.prepare(
        `UPDATE omega_tasks SET checkpoint_json = ?, updated_at = ? WHERE id = ?`
      ).bind(JSON.stringify(checkpoint), cairoNow().iso, created.id).run();
      const persistedRow = await db.prepare('SELECT id, status FROM omega_tasks WHERE id = ? AND channel_id = ? LIMIT 1')
        .bind(created.id, channelId).first().catch(() => null);
      if (!persistedRow?.id) {
        return {
          ok: false,
          status: 'BLOCKED',
          created_task_id: null,
          error: 'TASK_PERSISTENCE_UNVERIFIED',
          summary_ar: 'تعذّر التحقق من حفظ المهمة في قاعدة البيانات — لم يُسجّل تنفيذ.',
        };
      }
      const receiptPayload = {
        task_id: created.id,
        status: created.status,
        task_type: cleanType,
        owner_employee_id: ownerId,
        owner_name_ar: checkpoint.owner_name_ar,
        objective_ar: objectiveAr,
        idempotency_key: idemKey,
        auth_receipt_id: authz.auth_receipt_id || null,
        authorization_policy: authz.policy || null,
      };
      await db.prepare(
        `INSERT OR REPLACE INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'executive_task_create', ?, ?, 'COMPLETED', ?, ?, ?)`
      ).bind(idemKey, channelId, effectiveCorrelationId, JSON.stringify(receiptPayload), cairoNow().iso, cairoNow().iso).run().catch(() => {});
      await writeOmegaAuditLog(db, {
        actor: employeeId,
        action: 'EXECUTIVE_TASK_CREATED',
        channelId,
        correlationId: effectiveCorrelationId,
        outcome: 'OK',
        detail: {
          task_id: created.id,
          owner_employee_id: ownerId,
          task_type: cleanType,
          idempotency_key: idemKey,
          auth_receipt_id: authz.auth_receipt_id || null,
          source_correlation_id: correlationId,
          objective_ar: objectiveAr.slice(0, 180),
        },
      }).catch(() => {});
      return {
        ok: true,
        created_task_id: created.id,
        idempotency_key: idemKey,
        data: receiptPayload,
        summary_ar: `تم إنشاء مهمة دائمة موثّقة برقم ${created.id} مسندة إلى ${checkpoint.owner_name_ar} (${ownerId}) بمفتاح عدم تكرار ${idemKey}.`,
      };
    },
  },

  list_executive_tasks: {
    name: 'list_executive_tasks',
    domain: 'management',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'List ALL open, unverified, failed, and recent durable omega_tasks for this channel with full counts_by_status (never omits PENDING or OUTCOME_UNVERIFIED). Optional args: {"status":"PENDING|RUNNING|COMPLETED|OUTCOME_UNVERIFIED|FAILED","limit":25}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(40, Math.max(1, Number(args.limit || 25)));
      const statusFilter = String(args.status || '').trim().toUpperCase();
      const [rows, statusCountsRes] = await Promise.all([
        statusFilter && ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'OUTCOME_UNVERIFIED'].includes(statusFilter)
          ? db.prepare('SELECT id, task_type, status, error_msg, checkpoint_json, created_at, updated_at FROM omega_tasks WHERE channel_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?').bind(channelId, statusFilter, limit).all().catch(() => ({ results: [] }))
          : db.prepare(`SELECT id, task_type, status, error_msg, checkpoint_json, created_at, updated_at FROM omega_tasks WHERE channel_id = ?
              ORDER BY CASE status WHEN 'RUNNING' THEN 0 WHEN 'PENDING' THEN 1 WHEN 'OUTCOME_UNVERIFIED' THEN 2 WHEN 'FAILED' THEN 3 ELSE 4 END, updated_at DESC LIMIT ?`).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_tasks WHERE channel_id = ? GROUP BY status').bind(channelId).all().catch(() => ({ results: [] })),
      ]);
      const countsByStatus = { COMPLETED: 0, PENDING: 0, RUNNING: 0, OUTCOME_UNVERIFIED: 0, FAILED: 0 };
      for (const sc of (statusCountsRes?.results || [])) {
        countsByStatus[String(sc.status || 'UNKNOWN')] = Number(sc.cnt || 0);
      }
      const rawTasks = rows?.results || [];
      const needTraces = rawTasks.some((r) => ['OUTCOME_UNVERIFIED', 'FAILED'].includes(String(r.status || '')));
      const recentFailTraces = needTraces
        ? (await db.prepare(
            `SELECT execution_id, employee_id, observed_outcome, fallback_reason, actual_model_and_provider_json, created_at
               FROM omega_execution_traces
              WHERE channel_id = ? AND fallback_reason IS NOT NULL
              ORDER BY created_at DESC LIMIT 12`
          ).bind(channelId).all().catch(() => ({ results: [] })))?.results || []
        : [];
      const tasks = rawTasks.map((r) => {
        const cp = extractJsonSafe(r.checkpoint_json) || {};
        const owner = cp.owner_employee_id || cp.owner_role_id || null;
        let traceEvidence = null;
        if (['OUTCOME_UNVERIFIED', 'FAILED'].includes(String(r.status || '')) && owner) {
          const match = recentFailTraces.find((t) => {
            if (t.employee_id !== owner) return false;
            const dt = Math.abs(Date.parse(t.created_at || '') - Date.parse(r.updated_at || ''));
            return Number.isFinite(dt) && dt <= 180000;
          });
          if (match) {
            const meta = extractJsonSafe(match.actual_model_and_provider_json) || {};
            traceEvidence = {
              trace_id: match.execution_id,
              observed_outcome: match.observed_outcome,
              fallback_reason: match.fallback_reason,
              suppressed_fallbacks: meta.suppressed_fallbacks || null,
            };
          }
        }
        return {
          id: r.id,
          task_type: r.task_type,
          status: r.status,
          owner,
          objective_ar: cp.objective_ar || cp.task_ar || null,
          error_msg: r.error_msg || null,
          verified_trace_cause: traceEvidence,
          updated_at: r.updated_at,
        };
      });
      return {
        ok: true,
        data: { count: tasks.length, counts_by_status: countsByStatus, tasks },
        summary_ar: `تم قراءة ${tasks.length} مهمة من سجل omega_tasks (إجمالي القناة: COMPLETED=${countsByStatus.COMPLETED}, PENDING=${countsByStatus.PENDING}, RUNNING=${countsByStatus.RUNNING}, OUTCOME_UNVERIFIED=${countsByStatus.OUTCOME_UNVERIFIED}, FAILED=${countsByStatus.FAILED}) مع إرفاق سبب الفشل الفعلي من آثار التنفيذ لأي مهمة غير مكتملة.`,
      };
    },
  },

  inspect_autonomy_decisions_and_collaboration: {
    name: 'inspect_autonomy_decisions_and_collaboration',
    domain: 'governance',
    layer: 'L2+L6+L8+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Read-only live D1 summary of the 4 autonomy tables for this channel: omega_dynamic_publish_decisions (sovereign publish/episode count decisions), omega_collab_events (multi-agent collaboration rounds), omega_collab_proposals (proposals, dissent & consensus), and omega_proposed_skills (proposed institutional skills). Optional args: {"limit":10}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 10)));
      const summary = await readAutonomyTablesSummary(db, channelId, { limit });
      return {
        ok: true,
        data: summary,
        summary_ar: `ملخص جداول الاستقلالية للقناة (${channelId}): قرارات النشر السيادية=${summary.omega_dynamic_publish_decisions.total}، جولات التعاون=${summary.omega_collab_events.total}، مقترحات التعاون=${summary.omega_collab_proposals.total}، المهارات المقترحة=${summary.omega_proposed_skills.total}.`,
      };
    },
  },

  inspect_shorts_performance: {
    name: 'inspect_shorts_performance',
    domain: 'analytics',
    layer: 'L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of per-video yt_shorts_intelligence rows (views, avg_pct_viewed, retention_curve / audienceWatchRatio, insightTrafficSourceType). Strictly forbids unbacked claims when sample_size = 0. Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      const res = await db.prepare(`
        SELECT video_id, window_label, views, engaged_views, avg_view_duration_sec, avg_pct_viewed,
               retention_curve_json, traffic_sources_json, shares, comments, subscribers_gained,
               thumbnail_impressions, impression_weighted_ctr, stayed_to_watch_pct, evaluated_at
        FROM yt_shorts_intelligence
        WHERE channel_id = ?
        ORDER BY evaluated_at DESC, views DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const rows = (res?.results || []).map((r) => {
        const retentionCurve = extractJsonSafe(r.retention_curve_json) || [];
        const trafficSources = extractJsonSafe(r.traffic_sources_json) || [];
        return {
          video_id: r.video_id,
          window_label: r.window_label,
          views: r.views,
          engaged_views: r.engaged_views,
          avg_view_duration_sec: r.avg_view_duration_sec,
          avg_pct_viewed: r.avg_pct_viewed,
          audience_watch_ratio_points: Array.isArray(retentionCurve) ? retentionCurve.slice(0, 6) : [],
          insight_traffic_source_types: Array.isArray(trafficSources) ? trafficSources : [],
          shares: r.shares,
          comments: r.comments,
          subscribers_gained: r.subscribers_gained,
          thumbnail_impressions: r.thumbnail_impressions,
          impression_weighted_ctr: r.impression_weighted_ctr,
          stayed_to_watch_pct: r.stayed_to_watch_pct,
          evaluated_at: r.evaluated_at,
        };
      });
      const sampleSize = rows.length;
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          shorts_intelligence_rows: rows,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} صفًا موثّقًا من yt_shorts_intelligence (الاحتفاظ audienceWatchRatio ومصادر الزيارات insightTrafficSourceType).`
          : 'لا توجد صفوف موثّقة في yt_shorts_intelligence حالياً (sample_size=0) — ممنوع تقديم أي استنتاجات رقمية غير مدعومة ببيانات.',
      };
    },
  },

  inspect_audience_comments: {
    name: 'inspect_audience_comments',
    domain: 'analytics',
    layer: 'L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of PII-stripped, prompt-injection-sanitized recent audience comments from yt_recent_comments (auto-syncs top-10 published videos via YouTube Data API when empty or refresh=true; never replies to comments). Optional args: {"limit":15,"refresh":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 15)));
      const loadComments = async () => (await db.prepare(`
        SELECT id, video_id, viewer_anon_id, comment_text, likes_count, published_at, fetched_at
        FROM yt_recent_comments
        WHERE channel_id = ?
        ORDER BY published_at DESC, fetched_at DESC, likes_count DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] })))?.results || [];

      let rows = await loadComments();
      let syncDiagnostics = null;
      const shouldRefresh = Boolean(args.refresh === true || (rows.length === 0 && env && (env.YOUTUBE_API_KEY || env.GEMINI_YOUTUBE_API_KEY || env.GOOGLE_API_KEY || env.TAMANINA_YOUTUBE_REFRESH_TOKEN || env.YOUTUBE_REFRESH_TOKEN)));
      if (shouldRefresh && env) {
        syncDiagnostics = await syncYouTubeAudienceComments(env, {
          channelId,
          maxVideos: 10,
          maxPagesPerVideo: 3,
        }).catch((e) => ({ ok: false, status: 'COMMENTS_SYNC_ERROR', errors: [{ reason: 'EXCEPTION', message: String(e?.message || e).slice(0, 140) }] }));
        rows = await loadComments();
      }

      const { sanitizeUntrustedForgeSignal } = await import('./_omega-forge-core.js');
      const comments = rows.map((c) => {
        const clean = sanitizeUntrustedForgeSignal(c.comment_text, { maxLen: 260 });
        return {
          id: c.id,
          video_id: c.video_id,
          viewer_anon_id: c.viewer_anon_id,
          text: clean.sanitized,
          likes: Number(c.likes_count || 0),
          published_at: c.published_at,
          pii_stripped: true,
          untrusted_data_only: true,
        };
      });
      const sampleSize = comments.length;
      const syncErrSummary = Array.isArray(syncDiagnostics?.errors) && syncDiagnostics.errors.length
        ? ` (ملاحظات المزامنة: ${syncDiagnostics.errors.slice(0, 2).map((e) => `${e.video_id || e.endpoint}:${e.reason}`).join('، ')})`
        : '';
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          recent_comments: comments,
          sync_diagnostics: syncDiagnostics ? {
            ok: syncDiagnostics.ok,
            status: syncDiagnostics.status,
            comments_source: syncDiagnostics.comments_source,
            videos_scanned: syncDiagnostics.videos_scanned,
            comments_inserted: syncDiagnostics.comments_inserted,
            comments_deduplicated: syncDiagnostics.comments_deduplicated,
            errors: (syncDiagnostics.errors || []).slice(0, 4),
          } : null,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} تعليق جمهور حقيقي منزوع البيانات الشخصية ومنقّى كبيانات غير موثوقة (${[...new Set(comments.map((c) => c.video_id).filter(Boolean))].slice(0, 4).join('، ')}).`
          : `لا توجد تعليقات محفوظة حالياً في yt_recent_comments (sample_size=0) — ممنوع افتراض آراء جمهور غير مقاسة.${syncErrSummary}`,
      };
    },
  },

  inspect_niche_trends_and_outliers: {
    name: 'inspect_niche_trends_and_outliers',
    domain: 'research',
    layer: 'L3+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of FORGE Trend Radar & Competitive Lab normalized niche outliers (omega_forge_radar_signals). Distinguishes observed evidence from predicted opportunities. Optional args: {"limit":12}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(25, Math.max(1, Number(args.limit || 12)));
      const res = await db.prepare(`
        SELECT id, radar_type, source, signal_kind, observed_vs_predicted, score, payload_json, created_at
        FROM omega_forge_radar_signals
        WHERE channel_id = ?
        ORDER BY created_at DESC, score DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const signals = (res?.results || []).map((r) => ({
        id: r.id,
        radar_type: r.radar_type,
        source: r.source,
        signal_kind: r.signal_kind,
        observed_vs_predicted: r.observed_vs_predicted,
        score: Number(r.score || 0),
        payload: extractJsonSafe(r.payload_json) || {},
        created_at: r.created_at,
      }));
      const sampleSize = signals.length;
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          signals,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} إشارة مرصودة من رادارات FORGE والمنافسين المعياريين.`
          : 'لا توجد إشارات رادار محفوظة حالياً (sample_size=0) — ممنوع ادعاء ترندات غير مرصودة.',
      };
    },
  },

  inspect_episode_script: {
    name: 'inspect_episode_script',
    domain: 'production',
    layer: 'L1+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY inspection of the full Arabic script (title, hook, description, every scene voiceover, visual engine, ayah/verse_mode, scheduled publish time, and Council rationale) for a queued, upcoming, or published episode. Use whenever the Founder asks about an episode script, content, scenes, hook, or why a topic was selected. Optional args: {"episode_id":"EP-...","limit":2}.',
    async execute({ db, channelId }, args = {}) {
      const requestedId = String(args?.episode_id || '').trim();
      const limit = Math.min(3, Math.max(1, Number(args?.limit || (requestedId ? 1 : 2))));
      const rowsRes = requestedId
        ? await db.prepare(
            `SELECT id, meeting_id, format, title_ar, hook_ar, description_ar, script_json, publish_status, ypp_score, youtube_video_id, created_at
               FROM creator_episodes
              WHERE channel_id = ? AND id = ?
              LIMIT 1`
          ).bind(channelId, requestedId).all().catch(() => ({ results: [] }))
        : await db.prepare(
            `SELECT id, meeting_id, format, title_ar, hook_ar, description_ar, script_json, publish_status, ypp_score, youtube_video_id, created_at
               FROM creator_episodes
              WHERE channel_id = ?
                AND publish_status NOT IN ('cancelled','archived_pre_dbd2e41_release','archived_superseded_by_dec16','archived_superseded_by_dec17')
              ORDER BY CASE WHEN publish_status IN ('ypp_approved_ready_to_render','remediated_ready_to_rerender','rendered_artifact_ready') THEN 0 ELSE 1 END, created_at DESC
              LIMIT ?`
          ).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const rows = rowsRes?.results || [];
      if (!rows.length) {
        return {
          ok: true,
          data: { channel_id: channelId, episodes: [] },
          summary_ar: requestedId
            ? `لم يتم العثور على الحلقة ${requestedId} في قاعدة بيانات القناة.`
            : 'لا توجد حلقات محفوظة في قاعدة بيانات القناة حالياً.',
        };
      }
      const meetingIds = [...new Set(rows.map((r) => String(r.meeting_id || '').trim()).filter(Boolean))];
      const mtgMap = new Map();
      for (const mid of meetingIds.slice(0, 3)) {
        const mRow = await db.prepare('SELECT id, decision_json FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1')
          .bind(mid, channelId).first().catch(() => null);
        if (mRow?.decision_json) mtgMap.set(mid, extractJsonSafe(mRow.decision_json) || {});
      }
      const episodes = rows.map((r) => {
        const script = extractJsonSafe(r.script_json) || {};
        const scenes = Array.isArray(script.scenes) ? script.scenes : [];
        const mtg = mtgMap.get(String(r.meeting_id || '').trim()) || null;
        const slotName = script?.workday_provenance?.slot || null;
        const mtgSlot = mtg && slotName ? mtg[`today_${slotName}_slot`] : null;
        const scriptLines = scenes
          .map((s, idx) => {
            const vo = String(s?.voiceover || s?.narration_ar || s?.text_ar || '').trim();
            const role = s?.is_quran_recitation ? `تلاوة (${s.surah_ayah_ref || script.surah_ayah_ref || ''})` : `مشهد ${idx + 1}`;
            return vo ? `[${role}]: ${vo}` : (s?.is_quran_recitation ? `[${role}]` : '');
          })
          .filter(Boolean)
          .join('\n')
          .slice(0, 1100);
        return {
          id: r.id,
          title_ar: r.title_ar,
          hook_ar: r.hook_ar,
          format: r.format,
          publish_status: r.publish_status,
          ypp_score: r.ypp_score,
          youtube_video_id: r.youtube_video_id || null,
          verse_mode: script.verse_mode || null,
          surah_ayah_ref: script.surah_ayah_ref || null,
          visual_engine: script.visual_engine || null,
          recommended_publish_time_cairo: script.recommended_publish_time_cairo || null,
          scheduled_publish_at: script.scheduled_publish_at || null,
          why_chosen_ar: mtgSlot?.why_chosen_ar || mtg?.growth_diagnosis_ar || null,
          scenes_count: scenes.length,
          script_text_ar: scriptLines || String(r.description_ar || '').slice(0, 500),
          created_at: r.created_at,
        };
      });
      return {
        ok: true,
        data: { channel_id: channelId, episodes },
        summary_ar: `تمت قراءة النص الكامل وتفاصيل ${episodes.length} حلقة (${episodes.map((e) => e.id).join(', ')}) مباشرة من سجل creator_episodes.`,
      };
    },
  },

  inspect_published_content: {
    name: 'inspect_published_content',
    domain: 'production',
    layer: 'L1+L9+L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY Evidence-First inspection of published YouTube episodes for this channel (video IDs, views, avg_pct_viewed, YPP score, titles). Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      const res = await db.prepare(`
        SELECT id, title_ar, youtube_video_id, publish_status, views_count, avg_pct_viewed, ypp_score, created_at, updated_at
        FROM creator_episodes
        WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND length(trim(youtube_video_id)) > 0
        ORDER BY created_at DESC
        LIMIT ?
      `).bind(channelId, limit).all().catch(() => ({ results: [] }));
      const published = res?.results || [];
      const sampleSize = published.length;
      return {
        ok: true,
        data: {
          channel_id: channelId,
          sample_size: sampleSize,
          evidence_first_rule: true,
          evidence_empty_no_claims_allowed: sampleSize === 0,
          published_episodes: published,
        },
        summary_ar: sampleSize > 0
          ? `تمت قراءة ${sampleSize} حلقة منشورة فعلياً على يوتيوب للقناة.`
          : 'لا توجد حلقات منشورة برقم يوتيوب موثّق حالياً (sample_size=0) — ممنوع افتراض أداء محتوى غير منشور.',
      };
    },
  },

  inspect_forge_status: {
    name: 'inspect_forge_status',
    domain: 'governance',
    layer: 'L12',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY live inspection of OMEGA 12 FORGE Layer 12: tools graph, proposals, daily cognitive budget (100 req/day ceiling), approvals, and radar signal counts. Args: {}.',
    async execute({ db, channelId }) {
      const { getForgeOperationalSummary } = await import('./_omega-forge-core.js');
      const summary = await getForgeOperationalSummary(db, channelId);
      return {
        ok: true,
        data: summary,
        summary_ar: `حالة OMEGA 12 FORGE: أدوات مسجلة=${summary.tools_count}، مقترحات=${summary.proposals.length}، السقف اليومي=${summary.daily_ceiling_requests} طلب ($0.00).`,
      };
    },
  },

  propose_forge_invention: {
    name: 'propose_forge_invention',
    domain: 'governance',
    layer: 'L12',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Allow ANY canonical employee (AGT-01..AGT-16) to independently propose a new invention, tool, architectural improvement, or capability at any time and immediately persist & deliver it to the Founder on Telegram with Gate 1 approval options (no daily cap, no 24h wait; notification never authorizes implementation or deployment). Args: {"lab":"intelligence|cinema|competitive","title_ar":"...","problem_or_opportunity_ar":"...","expected_benefit_ar":"...","technical_feasibility_ar":"...","required_resources_ar":"...","risks_and_limitations_ar":"...","estimated_cost_usd_monthly":0,"target_tool_id":"optional","evidence_ids":["..."]}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const { proposeAndDeliverForgeInvention } = await import('./_omega-forge-core.js');
      const res = await proposeAndDeliverForgeInvention(db, env, {
        channelId,
        lab: String(args.lab || 'intelligence'),
        proposerEmployeeId: employeeId || 'AGT-01',
        titleAr: String(args.title_ar || ''),
        problemOrOpportunityAr: String(args.problem_or_opportunity_ar || args.summary_ar || ''),
        summaryAr: String(args.summary_ar || args.problem_or_opportunity_ar || ''),
        expectedBenefitAr: String(args.expected_benefit_ar || ''),
        technicalFeasibilityAr: String(args.technical_feasibility_ar || ''),
        requiredResourcesAr: String(args.required_resources_ar || ''),
        risksAndLimitationsAr: String(args.risks_and_limitations_ar || ''),
        pricingTier: Number(args.estimated_cost_usd_monthly || 0) > 0 ? 'paid_requires_founder_budget' : 'free',
        estimatedCostUsdMonthly: Number(args.estimated_cost_usd_monthly || 0),
        evidenceIds: Array.isArray(args.evidence_ids) ? args.evidence_ids : [],
        targetToolId: args.target_tool_id ? String(args.target_tool_id) : null,
      });
      return {
        ok: Boolean(res?.ok),
        data: res,
        error: res?.ok ? null : (res?.code || 'FORGE_PROPOSAL_FAILED'),
        summary_ar: res?.ok
          ? (res.deduplicated
            ? `المقترح مسجل مسبقاً بدون تكرار (${res.proposal_id}).`
            : (res.telegram_message_id
              ? `تم تسجيل مقترح الاختراع (${res.proposal_id}) وإرساله فوراً للمؤسس على تليجرام بإيصال #${res.telegram_message_id} بانتظار بوابة 1 (بدون تنفيذ قبل الاعتماد).`
              : `تم تسجيل مقترح الاختراع (${res.proposal_id}) وجدولة إرساله الفوري الموثوق للمؤسس بانتظار بوابة 1 (${res.delivery?.status || 'RETRY_SCHEDULED'}).`))
          : `تعذّر تسجيل مقترح الاختراع (${res?.code || 'FAILED'}).`,
      };
    },
  },

  inspect_learning_synapse_fractal: {
    name: 'inspect_learning_synapse_fractal',
    domain: 'learning',
    layer: 'L2+L5+L10+L11',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect channel-isolated institutional knowledge, G16 approved vs candidate SYNAPSE experiences/transfers, FRACTAL skill nodes/compositions, operational memories, and founder intelligence feed. Optional args: {"query_ar":"..."}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const [
        knowledge,
        synapse,
        skills,
        feed,
        synapseExpStatusRes,
        synapseRecentRes,
        synapseTrfStatusRes,
        fractalNodeStatusRes,
        fractalDistillRes,
        knowledgeClassRes,
        opMemCountsRes,
      ] = await Promise.all([
        retrieveInstitutionalKnowledge(db, { channelId, employeeId, queryAr: String(args.query_ar || ''), topK: 5, includeCompanyWide: false }).catch(() => []),
        readTrustedSynapseScope(db, { env, channelId, employeeId }).catch(() => ({ experiences: [], transfers: [] })),
        listVerifiedFractalSkills(db, { env, channelId, limit: 5 }).catch(() => []),
        import('./_omega-telegram-executive.js')
          .then((m) => m.buildCompactFounderIntelligenceFeed(db, env, { channelId }))
          .catch(() => null),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_synapse_experiences WHERE channel_scope = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare(`SELECT id, source_agent_id, status, confidence, substr(compressed_summary_ar, 1, 180) AS summary_ar, created_at
          FROM omega_synapse_experiences WHERE channel_scope = ? ORDER BY created_at DESC LIMIT 6`)
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_synapse_transfers WHERE target_channel_id = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT status, COUNT(*) AS cnt FROM omega_fractal_skill_nodes WHERE channel_scope = ? GROUP BY status')
          .bind(channelId).all().catch(() => ({ results: [] })),
        db.prepare('SELECT COUNT(*) AS cnt FROM omega_fractal_distillations WHERE channel_scope = ?')
          .bind(channelId).first().catch(() => ({ cnt: 0 })),
        db.prepare('SELECT knowledge_class, COUNT(*) AS cnt FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0 AND source_deleted_at IS NULL GROUP BY knowledge_class')
          .bind(channelId).all().catch(() => ({ results: [] })),
        Promise.all([
          db.prepare('SELECT COUNT(*) AS cnt FROM creator_agent_memory WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
          db.prepare('SELECT COUNT(*) AS cnt FROM employee_individual_memory WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
          db.prepare('SELECT COUNT(*) AS cnt FROM salma_learning_findings WHERE channel_id = ?').bind(channelId).first().catch(() => ({ cnt: 0 })),
        ]),
      ]);

      const toCountMap = (rows, key) => {
        const map = {};
        let total = 0;
        for (const r of (rows || [])) {
          const k = String(r?.[key] || 'UNKNOWN');
          const c = Number(r?.cnt || 0);
          map[k] = c;
          total += c;
        }
        return { total, byKey: map };
      };
      const synExp = toCountMap(synapseExpStatusRes?.results, 'status');
      const synTrf = toCountMap(synapseTrfStatusRes?.results, 'status');
      const frcNodes = toCountMap(fractalNodeStatusRes?.results, 'status');
      const knwClasses = toCountMap(knowledgeClassRes?.results, 'knowledge_class');
      const g16ApprovedSynapse = (synapse?.experiences || []).length;
      const g16VerifiedFractal = (skills || []).length;
      const g16ApprovedKnowledge = Number(knwClasses.byKey.VALIDATED_LESSON || 0);
      const opMemory = {
        creator_agent_memory: Number(opMemCountsRes?.[0]?.cnt || 0),
        employee_individual_memory: Number(opMemCountsRes?.[1]?.cnt || 0),
        salma_learning_findings: Number(opMemCountsRes?.[2]?.cnt || 0),
      };

      return {
        ok: true,
        data: {
          // Strict G16 promoted / cryptographically verified counts (NEVER conflated with candidates!)
          g16_approved_knowledge_count: g16ApprovedKnowledge,
          g16_approved_synapse_transfers_count: g16ApprovedSynapse,
          g16_verified_fractal_compositions_count: g16VerifiedFractal,
          // Full truthful storage visibility (distinguishing candidate / historical vs promoted)
          knowledge_count: Math.max((knowledge || []).length, knwClasses.total),
          knowledge_by_class: knwClasses.byKey,
          knowledge: (knowledge || []).slice(0, 5).map((k) => ({ id: k.id, knowledge_class: k.knowledge_class, title_ar: k.title_ar, content_ar: k.content_ar, limitations_ar: k.limitations_ar })),
          synapse_experiences: synapse?.experiences || [],
          synapse_experiences_count: g16ApprovedSynapse,
          synapse_stored_experiences_total: synExp.total,
          synapse_experiences_by_status: synExp.byKey,
          synapse_recent_candidates: (synapseRecentRes?.results || []),
          synapse_transfers_total: synTrf.total,
          synapse_transfers_by_status: synTrf.byKey,
          fractal_skills_count: g16VerifiedFractal,
          fractal_skills: (skills || []).slice(0, 4).map((s) => ({ id: s.id, title_ar: s.title_ar, procedure_ar: s.procedure_ar, evidence_id: s.evidence_id })),
          fractal_stored_skill_nodes_total: frcNodes.total,
          fractal_stored_skill_nodes_by_status: frcNodes.byKey,
          fractal_distillations_total: Number(fractalDistillRes?.cnt || 0),
          operational_memory_counts: opMemory,
          pending_decisions_count: (feed?.pending_decisions || []).length,
        },
        summary_ar: `المعرفة المؤسسية المخزّنة (${knwClasses.total}، منها G16 معتمدة=${g16ApprovedKnowledge})، SYNAPSE المخزّنة (${synExp.total}: مرشحة=${synExp.byKey.CANDIDATE || 0}، تاريخية=${synExp.byKey.VALIDATED || 0}، انتقالات قيد التقييم المستقل=${synTrf.byKey.PENDING_INDEPENDENT_EVAL || 0}، معتمدة G16=${g16ApprovedSynapse})، FRACTAL (تركيبات G16 معتمدة=${g16VerifiedFractal}، عقد مهارات مخزّنة=${frcNodes.total}، تقطيرات=${Number(fractalDistillRes?.cnt || 0)})، والذاكرة التشغيلية (المؤسسة=${opMemory.creator_agent_memory}، فردية=${opMemory.employee_individual_memory}، سلمى=${opMemory.salma_learning_findings}).`,
      };
    },
  },

  record_autonomous_learning: {
    name: 'record_autonomous_learning',
    domain: 'learning',
    layer: 'L5+L12',
    mode: 'write_safe',
    allowed_on_paused: false,
    description: 'Autonomously persist a verified operational or cognitive learning into SYNAPSE v2 (omega_synapse_experiences) with compressed micro-rule and supporting evidence IDs without waiting for Founder prompts. Args: {"problem_context_ar":"...","lesson_ar":"...","evidence_ids":["..."],"confidence":0.8,"limitations_ar":"..."}.',
    async execute({ db, channelId, employeeId, correlationId }, args = {}) {
      const res = await recordAutonomousLearning(db, {
        channelId,
        employeeId,
        problemContextAr: String(args.problem_context_ar || ''),
        lessonAr: String(args.lesson_ar || ''),
        evidenceIds: Array.isArray(args.evidence_ids) ? args.evidence_ids : [],
        confidence: args.confidence !== undefined ? Number(args.confidence) : 0.78,
        limitationsAr: String(args.limitations_ar || ''),
        correlationId,
      });
      return {
        ok: Boolean(res?.ok),
        data: res,
        error: res?.ok ? null : (res?.code || 'AUTONOMOUS_LEARNING_FAILED'),
        summary_ar: res?.ok
          ? `تم حفظ درس تعلم ذاتي موثّق في SYNAPSE v2 برقم ${res.experience_id} («${res.compressed_summary_ar}»).`
          : `تعذر حفظ درس التعلم الذاتي (${res?.code || 'FAILED'}).`,
      };
    },
  },

  record_founder_directive_memory: {
    name: 'record_founder_directive_memory',
    domain: 'learning',
    layer: 'L2+L5',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Persist a standing founder directive or operational lesson into channel-isolated employee memory. Args: {"title_ar":"...","lesson_ar":"...","target_employee_id":"ALL|AGT-.."}.',
    async execute({ db, channelId, employeeId, correlationId }, args = {}) {
      const titleAr = String(args.title_ar || '').trim();
      const lessonAr = String(args.lesson_ar || '').trim();
      if (!titleAr || !lessonAr) {
        return { ok: false, error: 'DIRECTIVE_FIELDS_REQUIRED', summary_ar: 'مطلوب title_ar و lesson_ar لحفظ التوجيه.' };
      }
      const targetAgent = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(args.target_employee_id || '').trim())
        ? String(args.target_employee_id).trim()
        : 'ALL';
      const memId = await recordAgentMemory(db, {
        channelId,
        agentId: targetAgent,
        memoryType: 'founder_directive',
        titleAr,
        lessonAr,
        importance: 8,
      });
      await writeOmegaAuditLog(db, {
        actor: employeeId,
        action: 'FOUNDER_DIRECTIVE_RECORDED',
        channelId,
        correlationId,
        outcome: 'OK',
        detail: { memory_id: memId, target_agent: targetAgent, title_ar: titleAr.slice(0, 120) },
      }).catch(() => {});
      return {
        ok: Boolean(memId),
        data: { memory_id: memId, target_employee_id: targetAgent, title_ar: titleAr },
        summary_ar: `تم حفظ توجيه المؤسس في الذاكرة المؤسسية للقناة (${memId}).`,
      };
    },
  },

  inspect_audience_psychology_agt16: {
    name: 'inspect_audience_psychology_agt16',
    domain: 'psychology',
    layer: 'L1+L4+L7',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'READ_ONLY AGT-16 (يوسف — Behavioral Psychology & Sociology) inspection of real yt_recent_comments and yt_shorts_intelligence for recurring viewer emotional pain points, actual comment excerpts, retention vs 50.05%, and CTR vs 1.64% (auto-syncs comments when empty; never fabricates signals when sample_size=0). Optional args: {"limit":20,"refresh":false}.',
    async execute({ db, env, channelId }, args = {}) {
      const { analyzeAudiencePsychologyFromD1 } = await import('./_omega-behavioral-psychology.js');
      let brief = await analyzeAudiencePsychologyFromD1(db, { channelId, limit: Number(args.limit || 20) });
      let syncDiagnostics = null;
      const canSync = Boolean(env && (env.YOUTUBE_API_KEY || env.GEMINI_YOUTUBE_API_KEY || env.GOOGLE_API_KEY || env.TAMANINA_YOUTUBE_REFRESH_TOKEN || env.YOUTUBE_REFRESH_TOKEN));
      if (canSync && (args.refresh === true || Number(brief?.comments_sample_size || 0) === 0)) {
        syncDiagnostics = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 3 }).catch(() => null);
        brief = await analyzeAudiencePsychologyFromD1(db, { channelId, limit: Number(args.limit || 20) });
      }
      return {
        ok: Boolean(brief?.ok),
        data: { ...brief, sync_diagnostics: syncDiagnostics ? { ok: syncDiagnostics.ok, status: syncDiagnostics.status, videos_scanned: syncDiagnostics.videos_scanned, comments_fetched: syncDiagnostics.comments_fetched, errors: (syncDiagnostics.errors || []).slice(0, 3) } : null },
        summary_ar: brief?.grounded_note_ar || 'تعذر قراءة التحليل النفسي للجمهور.',
      };
    },
  },

  delegate_specialist_subtask: {
    name: 'delegate_specialist_subtask',
    domain: 'collaboration',
    layer: 'L1+L2+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Delegate an independent analytical, diagnostic, or adversarial critique subtask to any canonical specialist employee (AGT-01..AGT-16). Persists durable ownership in omega_collab_events + critiques/comparisons in omega_collab_proposals, resumes idempotently without repeating completed work, records a real independent provider trace receipt, and spends $0.00. Args: {"target_employee_id":"AGT-16","mode":"investigate|critique|compare","subtask_objective_ar":"...","evidence_context_ar":"...","subtask_key":"optional_stable_key"}.',
    async execute({ db, env, channelId, employeeId, correlationId, runtime }, args = {}) {
      const targetId = String(args.target_employee_id || '').trim().toUpperCase();
      if (!Object.hasOwn(CANONICAL_AGENT_BY_ID, targetId)) {
        return {
          ok: false,
          non_retryable: true,
          error: 'INVALID_TARGET_EMPLOYEE_ID',
          summary_ar: `الموظف المطلوب (${targetId || 'فارغ'}) غير موجود ضمن الموظفين المعتمدين (AGT-01..AGT-16).`,
        };
      }
      if (Number(runtime?.delegationDepth || 0) >= 1) {
        return {
          ok: false,
          non_retryable: true,
          error: 'DELEGATION_DEPTH_LIMIT_REACHED',
          summary_ar: 'تم بلوغ الحد الأقصى لعمق التفويض (1) لمنع الحلقات اللانهائية.',
        };
      }
      const objectiveAr = String(args.subtask_objective_ar || '').trim();
      if (!objectiveAr) {
        return { ok: false, error: 'SUBTASK_OBJECTIVE_REQUIRED', summary_ar: 'مطلوب تحديد subtask_objective_ar لتفويض المهمة الفرعية.' };
      }
      const mode = ['critique', 'compare'].includes(String(args.mode || '').trim().toLowerCase())
        ? String(args.mode).trim().toLowerCase()
        : 'investigate';
      const targetMeta = CANONICAL_AGENT_BY_ID[targetId];
      const stableKey = String(args.subtask_key || `${targetId}:${mode}:${objectiveAr.slice(0, 64)}`).trim();
      let h = 0;
      const keySrc = `${channelId}|${stableKey}`;
      for (let i = 0; i < keySrc.length; i += 1) h = ((h << 5) - h + keySrc.charCodeAt(i)) | 0;
      const subtaskId = `SUB-${targetId}-${Math.abs(h).toString(16).toUpperCase().slice(0, 8)}`;

      const completedMap = runtime?.completedSubtasksMap;
      if (completedMap && completedMap.has(subtaskId)) {
        const cached = completedMap.get(subtaskId);
        return {
          ok: true,
          deduplicated: true,
          data: { ...cached, resumed_from_checkpoint: true },
          summary_ar: `تم استرجاع نتيجة ${targetMeta.name_ar} (${targetId}) المحفوظة مسبقاً (${subtaskId} • أثر ${cached.trace_id || 'محفوظ'}) بدون إعادة تنفيذ.`,
        };
      }

      if (typeof runtime?.invokeSpecialist !== 'function') {
        return {
          ok: false,
          non_retryable: true,
          error: 'SPECIALIST_EXECUTOR_UNAVAILABLE',
          summary_ar: `منفّذ استدعاء المتخصصين غير متاح في هذه الجلسة (${targetId}).`,
        };
      }

      const nowIso = cairoNow().iso;
      const expiresAt = new Date(Date.now() + 3600_000).toISOString();
      const collabIdemKey = `deleg:${channelId}:${subtaskId}:${correlationId || nowIso.slice(0, 10)}`;
      // Persist durable delegation ownership in existing `omega_collab_events` BEFORE specialist execution (resumable if interrupted!)
      await db.prepare(
        `INSERT OR IGNORE INTO omega_collab_events
           (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'OPEN', ?, ?)`
      ).bind(
        subtaskId,
        collabIdemKey,
        correlationId || subtaskId,
        employeeId || 'AGT-10',
        JSON.stringify([targetId]),
        channelId,
        JSON.stringify([correlationId || subtaskId]),
        `[${mode}] ${objectiveAr.slice(0, 320)}`,
        subtaskId,
        mode === 'investigate' ? 1 : 2,
        expiresAt,
        nowIso,
        nowIso,
      ).run().catch(() => {});

      // P0-4: Persist authenticated Founder executive delegations into `omega_tasks` using non-conversational `OMG-EXEC-DEL-*`
      // correlation ID (preserves `omega_p0_block_conversational_telegram_tasks` on casual `OMG-TG-EX-*` writes 100% intact!).
      let execTaskId = null;
      if (runtime?.founderAuthorized) {
        execTaskId = `OMG-TSK-DEL-${subtaskId.slice(-8)}`;
        const execCorr = `OMG-EXEC-DEL-${subtaskId.slice(-8)}`;
        await db.prepare(
          `INSERT OR IGNORE INTO omega_tasks
             (id, experiment_id, channel_id, task_type, status, depth, retry_count, max_retries,
              correlation_id, lease_id, checkpoint_json, error_msg, created_at, updated_at)
           VALUES (?, NULL, ?, 'executive_specialist_delegation', 'IN_PROGRESS', 1, 0, 2, ?, NULL, ?, '', ?, ?)`
        ).bind(
          execTaskId,
          channelId,
          execCorr,
          JSON.stringify({
            subtask_id: subtaskId,
            mode,
            delegated_by: employeeId || 'AGT-10',
            target_employee_id: targetId,
            objective_ar: objectiveAr.slice(0, 240),
            source_correlation_id: correlationId || null,
            stage: 'DISPATCHED_TO_SPECIALIST',
          }),
          nowIso,
          nowIso,
        ).run().catch(() => { execTaskId = null; });
      }

      const specRes = await runtime.invokeSpecialist({
        subtaskId,
        mode,
        targetEmployeeId: targetId,
        targetMeta,
        callerEmployeeId: employeeId,
        channelId,
        correlationId,
        objectiveAr: objectiveAr.slice(0, 600),
        evidenceContextAr: String(args.evidence_context_ar || '').slice(0, 1800),
      });

      if (!specRes?.ok || !specRes?.answer_ar) {
        const failIso = cairoNow().iso;
        await db.prepare(
          `UPDATE omega_collab_events SET status = 'INCOMPLETE', updated_at = ? WHERE event_id = ?`
        ).bind(failIso, subtaskId).run().catch(() => {});
        if (execTaskId) {
          await db.prepare(
            `UPDATE omega_tasks SET status = 'FAILED', error_msg = ?, checkpoint_json=json_set(coalesce(checkpoint_json,'{}'),'$.failure',
              json_object('stage','delegation','error','SPECIALIST_SUBTASK_FAILED','classification','SPECIALIST_SUBTASK_FAILED','http_status',NULL,'trace_id',NULL)), updated_at = ? WHERE id = ?`
          ).bind(/^[A-Z0-9_]{1,96}$/.test(specRes?.error||'')?specRes.error:'SPECIALIST_SUBTASK_FAILED', failIso, execTaskId).run().catch(() => {});
        }
        return {
          ok: false,
          created_task_id: execTaskId,
          error: specRes?.error || 'SPECIALIST_SUBTASK_FAILED',
          data: { subtask_id: subtaskId, task_id: execTaskId, delegation_event_id: subtaskId, target_employee_id: targetId, trace_id: specRes?.trace_id || null },
          summary_ar: `تعذر إكمال المهمة الفرعية لدى ${targetMeta.name_ar} (${targetId}) وبقيت مسجّلة للمتابعة (${subtaskId}): ${specRes?.error || 'PROVIDER_UNAVAILABLE'}.`,
        };
      }

      const doneIso = cairoNow().iso;
      await db.prepare(
        `UPDATE omega_collab_events SET status = 'COMPLETED', evidence_ids_json = ?, updated_at = ? WHERE event_id = ?`
      ).bind(
        JSON.stringify([specRes.trace_id || subtaskId, specRes.response_id].filter(Boolean)),
        doneIso,
        subtaskId,
      ).run().catch(() => {});
      if (execTaskId) {
        await db.prepare(
          `UPDATE omega_tasks SET status = 'COMPLETED', checkpoint_json = ?, updated_at = ? WHERE id = ?`
        ).bind(
          JSON.stringify({
            subtask_id: subtaskId,
            mode,
            delegated_by: employeeId || 'AGT-10',
            target_employee_id: targetId,
            trace_id: specRes.trace_id || null,
            response_id: specRes.response_id || null,
            model: specRes.model || null,
            provider: specRes.provider || null,
            stage: 'COMPLETED_VERIFIED',
          }),
          doneIso,
          execTaskId,
        ).run().catch(() => {});
      }

      let proposalId = null;
      if (mode === 'critique' || mode === 'compare') {
        proposalId = `OMG-PRP-${subtaskId.slice(-8)}`;
        const participants = [...new Set([employeeId || 'AGT-10', targetId, ...([...(completedMap?.values() || [])].map((s) => s.target_employee_id))])];
        await db.prepare(
          `INSERT OR REPLACE INTO omega_collab_proposals
             (id, event_id, correlation_id, channel_id, participants_json, rounds_executed, outcome, proposal_summary_ar, dissent_notes_ar, created_at)
           VALUES (?, ?, ?, ?, ?, 2, ?, ?, ?, ?)`
        ).bind(
          proposalId,
          subtaskId,
          correlationId || subtaskId,
          channelId,
          JSON.stringify(participants),
          mode === 'critique' ? 'CRITIQUED_VERIFIED' : 'COMPARED_SYNTHESIZED',
          `مقارنة/مراجعة مستقلة (${targetId} ${targetMeta.name_ar} • ${specRes.trace_id || 'VERIFIED'}): ${String(specRes.answer_ar).slice(0, 420)}`,
          String(specRes.answer_ar).slice(0, 420),
          doneIso,
        ).run().catch(() => {});
      }

      const persistedRecord = {
        subtask_id: subtaskId,
        task_id: execTaskId,
        delegation_event_id: subtaskId,
        collab_proposal_id: proposalId,
        mode,
        target_employee_id: targetId,
        target_name_ar: targetMeta.name_ar,
        target_role_ar: targetMeta.role_ar,
        objective_ar: objectiveAr.slice(0, 240),
        answer_ar: String(specRes.answer_ar).slice(0, 2200),
        trace_id: specRes.trace_id || null,
        response_id: specRes.response_id || null,
        model: specRes.model || null,
        provider: specRes.provider || null,
        cost_usd: 0,
        completed_at_cairo: doneIso,
      };
      if (completedMap) completedMap.set(subtaskId, persistedRecord);
      return {
        ok: true,
        created_task_id: execTaskId,
        data: persistedRecord,
        summary_ar: `أنجز ${targetMeta.name_ar} (${targetId}) المهمة (${mode === 'critique' ? 'نقد مستقل' : mode === 'compare' ? 'مقارنة' : 'تحقيق'}) برقم ${subtaskId}${execTaskId ? ` / ${execTaskId}` : ''} وإيصال ${persistedRecord.trace_id || persistedRecord.response_id || 'VERIFIED'} (${persistedRecord.model || 'qualified'}): ${persistedRecord.answer_ar.slice(0, 220)}`,
      };
    },
  },

  inspect_and_followup_delegations: {
    name: 'inspect_and_followup_delegations',
    domain: 'collaboration',
    layer: 'L1+L2+L8',
    mode: 'read_live',
    allowed_on_paused: true,
    description: 'Inspect persistent specialist delegations (omega_collab_events & omega_collab_proposals) and open/incomplete omega_tasks for follow-up without duplicating completed stages. Optional args: {"limit":15}.',
    async execute({ db, channelId }, args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit || 15)));
      const [eventsRes, proposalsRes, openTasksRes] = await Promise.all([
        db.prepare(
          `SELECT event_id, sender_agent_id, recipient_agent_ids_json, objective_ar, status, evidence_ids_json, created_at, updated_at
             FROM omega_collab_events WHERE channel_scope = ? ORDER BY updated_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare(
          `SELECT id, event_id, participants_json, outcome, proposal_summary_ar, dissent_notes_ar, created_at
             FROM omega_collab_proposals WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
        db.prepare(
          `SELECT id, task_type, status, error_msg, checkpoint_json, updated_at
             FROM omega_tasks WHERE channel_id = ? AND status IN ('PENDING','RUNNING','OUTCOME_UNVERIFIED','FAILED') ORDER BY updated_at DESC LIMIT ?`
        ).bind(channelId, limit).all().catch(() => ({ results: [] })),
      ]);
      const events = (eventsRes?.results || []).map((e) => ({
        event_id: e.event_id,
        sender: e.sender_agent_id,
        recipients: extractJsonSafe(e.recipient_agent_ids_json) || [],
        objective_ar: e.objective_ar,
        status: e.status,
        evidence_ids: extractJsonSafe(e.evidence_ids_json) || [],
        updated_at: e.updated_at,
      }));
      const incompleteDelegations = events.filter((e) => ['OPEN', 'INCOMPLETE', 'TIMED_OUT_ORPHAN'].includes(String(e.status || '')));
      const openTasks = (openTasksRes?.results || []).map((t) => ({
        id: t.id,
        task_type: t.task_type,
        status: t.status,
        error_msg: t.error_msg,
        owner: extractJsonSafe(t.checkpoint_json)?.owner_employee_id || null,
        updated_at: t.updated_at,
      }));
      return {
        ok: true,
        data: {
          channel_id: channelId,
          delegations_total: events.length,
          incomplete_delegations_count: incompleteDelegations.length,
          incomplete_delegations: incompleteDelegations,
          recent_delegations: events,
          critiques_and_proposals: proposalsRes?.results || [],
          incomplete_omega_tasks_count: openTasks.length,
          incomplete_omega_tasks: openTasks,
        },
        summary_ar: `التفويضات المسجّلة: ${events.length} (غير مكتملة للمتابعة: ${incompleteDelegations.length}) | مهام omega_tasks المفتوحة/غير المتحققة: ${openTasks.length}.`,
      };
    },
  },

  send_proactive_founder_notification: {
    name: 'send_proactive_founder_notification',
    domain: 'communication',
    layer: 'L1+L10',
    mode: 'write_safe',
    allowed_on_paused: true,
    description: 'Initiate an unsolicited, evidence-backed, deduplicated, rate-limited proactive Telegram alert to the Founder in plain Business Arabic for discovered problems, completed autonomous solutions, opportunities, or blockers. Args: {"category":"production_incident|independent_discovery|validated_learning|decision_requiring_approval|strategic_opportunity","priority":"HIGH|MEDIUM|CRITICAL","title_ar":"...","body_ar":"...","evidence_ids":["OMG-TRC-..."]}.',
    async execute({ env, channelId, employeeId, correlationId }, args = {}) {
      const titleAr = String(args.title_ar || '').trim();
      const bodyAr = String(args.body_ar || '').trim();
      const evidenceIds = Array.isArray(args.evidence_ids) ? args.evidence_ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
      if (!titleAr || !bodyAr || evidenceIds.length === 0) {
        return {
          ok: false,
          error: 'PROACTIVE_ALERT_EVIDENCE_REQUIRED',
          summary_ar: 'مطلوب title_ar و body_ar ودليل evidence_ids واحد على الأقل لإرسال تنبيه استباقي موثّق.',
        };
      }
      const { emitProactiveInstitutionalAlert } = await import('./_omega-autonomous-institution.js');
      const res = await emitProactiveInstitutionalAlert(env, {
        channelId,
        actorEmployeeId: employeeId || 'AGT-10',
        category: String(args.category || 'independent_discovery').trim(),
        priority: String(args.priority || 'MEDIUM').trim().toUpperCase(),
        titleAr,
        bodyAr,
        evidenceIds,
        correlationId,
      });
      const firstSent = Array.isArray(res?.dispatched) ? res.dispatched[0] : null;
      const delivered = Boolean(res?.ok && (firstSent || (res?.skipped_duplicates || []).length > 0));
      return {
        ok: delivered,
        error: delivered ? null : (res?.reason || 'PROACTIVE_SEND_FAILED'),
        data: {
          notification_id: firstSent?.id || null,
          telegram_message_id: firstSent?.telegram_message_id || null,
          deduplicated: Boolean(!firstSent && (res?.skipped_duplicates || []).length > 0),
          verified_receipt: Boolean(firstSent?.telegram_message_id),
          raw: res,
        },
        summary_ar: firstSent
          ? `تم إرسال تنبيه استباقي موثّق للمؤسس (${firstSent.id}${firstSent.telegram_message_id ? ` • رسالة تليجرام #${firstSent.telegram_message_id}` : ''}).`
          : (res?.skipped_duplicates?.length
            ? 'تم تسجيل التنبيه مسبقاً — مُنع التكرار تلقائياً.'
            : `تعذر إرسال التنبيه الاستباقي: ${res?.reason || 'RATE_LIMITED_OR_DISABLED'}.`),
      };
    },
  },

  request_founder_studio_action_confirmation: {
    name: 'request_founder_studio_action_confirmation',
    domain: 'production',
    layer: 'L1+L10',
    mode: 'propose',
    allowed_on_paused: false,
    description: 'Founder-confirmed Telegram Studio Control (AGT-10 Tarek): inspect live D1 (youtube_video_id="" and 0 active upload locks) and send an inline confirmation button card (`🎬 تأكيد الرندر والنشر` | `❌ إلغاء`) for queue cleanup (`archive_episode`), reordering (`prioritize_episode`), or launching `creator_os_studio.yml` (`dispatch_studio_render`). NEVER executes queue mutations or studio dispatch from free-text chat alone (`P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED`). Args: {"action_type":"dispatch_studio_render|archive_episode|prioritize_episode","episode_id":"EP-...","publish_youtube":true,"reason_ar":"..."}.',
    async execute({ db, env, channelId, employeeId }, args = {}) {
      const {
        blockUnconfirmedConversationalStudioWrite,
        prepareFounderStudioConfirmation,
      } = await import('./_omega-telegram-studio-control.js');
      if (args.bypass_confirmation === true || args.direct_execute === true || args.skip_button_confirmation === true) {
        return blockUnconfirmedConversationalStudioWrite(args.action_type || 'studio_write');
      }
      const prep = await prepareFounderStudioConfirmation(db, env, {
        channelId,
        episodeId: String(args.episode_id || '').trim(),
        actionType: String(args.action_type || 'dispatch_studio_render').trim(),
        publishYoutube: args.publish_youtube !== false,
        requestedByEmployeeId: employeeId || 'AGT-10',
        reasonAr: String(args.reason_ar || '').trim(),
        sendTelegram: args.send_telegram !== false,
      });
      if (!prep?.ok) {
        return {
          ok: false,
          error: prep?.code || 'STUDIO_PRECHECK_BLOCKED',
          data: prep,
          summary_ar: `⛔ تعذر إرسال بطاقة تأكيد الاستوديو: ${prep?.reason_ar || prep?.code || 'PRECHECK_BLOCKED'}`,
        };
      }
      return {
        ok: true,
        data: {
          status: prep.status,
          action_id: prep.action_id,
          action_type: prep.action_type,
          episode_id: prep.episode_id,
          episode_title_ar: prep.episode_title_ar,
          publish_youtube: prep.publish_youtube,
          telegram_sent: prep.telegram_sent,
          telegram_message_id: prep.telegram_message_id,
          requires_founder_button_tap: true,
        },
        summary_ar: prep.summary_ar,
      };
    },
  },
});

export const EXECUTIVE_TOOL_NAMES = Object.freeze(Object.keys(EXECUTIVE_TOOL_REGISTRY));

export function describeExecutiveToolCatalogForPrompt({ isChannelPaused = false } = {}) {
  return Object.values(EXECUTIVE_TOOL_REGISTRY)
    .filter((tool) => !isChannelPaused || tool.allowed_on_paused)
    .map((tool) => `- ${tool.name} [${tool.domain}/${tool.layer}]: ${tool.description}`)
    .join('\n');
}

export async function executeAuthorizedExecutiveTool(db, env, {
  toolName,
  args = {},
  channelId,
  employeeId = 'AGT-10',
  correlationId = '',
  founderAuthorized = false,
  isChannelPaused = false,
  toolImplOverrides = null,
  runtime = null,
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-EXEC-TOOL');
  const name = String(toolName || '').trim();
  const startedAt = Date.now();
  const fail = (error, summaryAr) => ({
    tool: name,
    ok: false,
    error,
    executed_at_cairo: cairoNow().iso,
    latency_ms: Date.now() - startedAt,
    summary_ar: summaryAr || `تعذر تنفيذ الأداة ${name}: ${error}`,
  });

  if (founderAuthorized !== true) {
    return fail('FOUNDER_AUTHORIZATION_REQUIRED', 'يتطلب تفويض المؤسس المباشر لتنفيذ الأدوات.');
  }
  if (!db || !channelId) {
    return fail('CHANNEL_OR_DB_UNAVAILABLE', 'قاعدة البيانات أو نطاق القناة غير متاح.');
  }
  const tool = Object.hasOwn(EXECUTIVE_TOOL_REGISTRY, name) ? EXECUTIVE_TOOL_REGISTRY[name] : null;
  if (!tool) {
    return fail('UNKNOWN_EXECUTIVE_TOOL', `الأداة ${name} غير مسجلة في السجل المعتمد.`);
  }

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: true }));
  if (ctrl?.kill_switch_active) {
    return fail('OMEGA_KILL_SWITCH_ACTIVE', 'مفتاح الإيقاف الطارئ مفعّل — تم منع التنفيذ.');
  }
  if (isChannelPaused && !tool.allowed_on_paused) {
    return fail('PAUSED_CHANNEL_ACTION_BLOCKED', `القناة ${channelId} متوقفة حالياً — الأداة ${name} ممنوعة على القنوات المتوقفة.`);
  }

  let cleanArgs = {};
  try {
    cleanArgs = sanitizeArgsRecursive(args && typeof args === 'object' ? args : {}, channelId);
  } catch (e) {
    return fail(String(e?.message || 'INVALID_TOOL_ARGS'), 'تم رفض مدخلات الأداة لحماية العزل والأسرار.');
  }

  let outcome;
  try {
    const fn = toolImplOverrides && typeof toolImplOverrides[name] === 'function'
      ? toolImplOverrides[name]
      : tool.execute;
    outcome = await fn({
      db,
      env,
      channelId,
      employeeId,
      correlationId: corr,
      founderAuthorized: Boolean(founderAuthorized),
      isChannelPaused: Boolean(isChannelPaused),
      runtime,
    }, cleanArgs);
  } catch (e) {
    outcome = {
      ok: false,
      error: String(e?.message || e).slice(0, 160),
      summary_ar: `حدث خطأ أثناء تنفيذ ${name}: ${String(e?.message || e).slice(0, 120)}`,
    };
  }

  const result = {
    tool: name,
    args: cleanArgs,
    domain: tool.domain,
    layer: tool.layer,
    mode: tool.mode,
    ok: Boolean(outcome?.ok),
    blocked_by_safety_gate: Boolean(outcome?.blocked_by_safety_gate),
    non_retryable: Boolean(outcome?.non_retryable),
    executed_at_cairo: cairoNow().iso,
    latency_ms: Date.now() - startedAt,
    created_task_id: outcome?.created_task_id || null,
    experiment_id: outcome?.experiment_id || null,
    summary_ar: sanitizeOutgoingExecutiveReply(outcome?.summary_ar || (outcome?.ok ? 'تم التنفيذ بنجاح.' : 'فشل التنفيذ.')),
    data: outcome?.data ?? null,
    error: outcome?.ok ? null : (outcome?.error || 'TOOL_EXECUTION_FAILED'),
  };

  await writeOmegaAuditLog(db, {
    actor: employeeId,
    action: 'EXECUTIVE_TOOL_EXECUTED',
    channelId,
    correlationId: corr,
    outcome: result.ok ? 'OK' : 'FAILED',
    detail: {
      tool: name,
      domain: tool.domain,
      layer: tool.layer,
      latency_ms: result.latency_ms,
      created_task_id: result.created_task_id,
      experiment_id: result.experiment_id,
      error: result.error,
    },
  }).catch(() => {});

  return result;
}

/**
 * Parse and validate executive model responses cleanly without discarding valid Arabic synthesis
 * when a reasoning model emits USE_TOOL + answer on the final round or clean prose without JSON wrappers.
 */
export function parseExecutiveModelResponse(rawText = '', { allowMoreTools = true, executedTools = [] } = {}) {
  const raw = String(rawText || '').trim();
  if (!raw) return { parsed: null, requestedCalls: [], toolOnlyOnFinalRound: false };

  const parsed = extractJsonSafe(raw);
  if (parsed && typeof parsed === 'object') {
    const requestedCalls = Array.isArray(parsed.tool_calls)
      ? parsed.tool_calls
      : (parsed.tool && typeof parsed.tool === 'string' ? [{ tool: parsed.tool, args: parsed.args || {} }] : []);
    const intentUpper = String(parsed.intent || '').trim().toUpperCase();
    const answerText = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';

    if (!allowMoreTools) {
      if (intentUpper === 'USE_TOOL' || (!intentUpper && requestedCalls.length > 0)) {
        if (answerText.length >= 15) {
          return {
            parsed: {
              ...parsed,
              intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
              answer: answerText,
            },
            requestedCalls: [],
            toolOnlyOnFinalRound: false,
          };
        }
        return { parsed: null, requestedCalls, toolOnlyOnFinalRound: true };
      }
      if (!intentUpper && answerText.length >= 15) {
        return {
          parsed: {
            ...parsed,
            intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
            answer: answerText,
          },
          requestedCalls: [],
          toolOnlyOnFinalRound: false,
        };
      }
    }
    return { parsed, requestedCalls, toolOnlyOnFinalRound: false };
  }

  // Final synthesis recovery: if the model returned grounded Arabic/executive prose directly
  // (without JSON wrapper) when tools are already finished, preserve it for full safety verification.
  if (!allowMoreTools) {
    const stripped = raw.replace(/^```(?:markdown|text|arabic)?\s*/i, '').replace(/\s*```$/, '').trim();
    const looksLikeBrokenJson = stripped.startsWith('{') || stripped.startsWith('[');
    const looksLikeHtmlError = /^<!doctype html|<html\b/i.test(stripped);
    if (stripped.length >= 25 && !looksLikeBrokenJson && !looksLikeHtmlError) {
      return {
        parsed: {
          intent: executedTools.length > 0 ? 'DIRECT_ANSWER' : 'DISCUSS',
          answer: stripped,
          _recovered_plain_prose: true,
        },
        requestedCalls: [],
        toolOnlyOnFinalRound: false,
      };
    }
  }

  return { parsed: null, requestedCalls: [], toolOnlyOnFinalRound: false };
}

function compactToolResultForSynthesis(toolRes = {}) {
  const base = {
    tool: toolRes.tool,
    ok: Boolean(toolRes.ok),
    blocked_by_safety_gate: Boolean(toolRes.blocked_by_safety_gate) || undefined,
    executed_at_cairo: toolRes.executed_at_cairo,
    created_task_id: toolRes.created_task_id || null,
    experiment_id: toolRes.experiment_id || null,
    summary_ar: toolRes.summary_ar,
    error: toolRes.error || null,
  };
  if (toolRes.data !== undefined && toolRes.data !== null) {
    const raw = JSON.stringify(toolRes.data);
    const TOTAL_CAP = 3200;
    const KEY_CAP = 800;
    const ARRAY_KEY_CAP = 1400;
    if (raw.length <= TOTAL_CAP) {
      base.data = toolRes.data;
    } else if (typeof toolRes.data === 'object' && !Array.isArray(toolRes.data)) {
      const compactObj = {};
      let usedChars = 2;
      for (const [k, v] of Object.entries(toolRes.data)) {
        if (k === 'character_bible' || k === 'character_bible_json' || k === 'raw_payload' || k === 'workflow_runs_full') continue;
        if (usedChars >= TOTAL_CAP) {
          compactObj._trimmed = true;
          break;
        }
        const s = JSON.stringify(v);
        let entry = v;
        if (Array.isArray(v) && s && s.length > ARRAY_KEY_CAP) {
          // Drop whole trailing elements instead of slicing mid-JSON (prevents truncated OMG-TSK-* IDs!).
          const kept = [];
          let len = 2;
          for (const item of v) {
            const is = JSON.stringify(item);
            if (!is) continue;
            if (len + is.length + 1 > ARRAY_KEY_CAP && kept.length > 0) break;
            if (is.length > ARRAY_KEY_CAP && kept.length === 0) break;
            kept.push(item);
            len += is.length + 1;
          }
          entry = kept;
          if (kept.length < v.length) compactObj[`${k}_trimmed_from`] = v.length;
        } else if (s && s.length > KEY_CAP) {
          entry = `${s.slice(0, KEY_CAP)}...(trimmed)`;
        }
        const entryStr = JSON.stringify(entry);
        const entryLen = k.length + (entryStr?.length || 0) + 6;
        if (usedChars + entryLen > TOTAL_CAP && Object.keys(compactObj).length > 0) {
          compactObj._trimmed = true;
          break;
        }
        compactObj[k] = entry;
        usedChars += entryLen;
      }
      base.data = compactObj;
    } else {
      base.data = `${raw.slice(0, TOTAL_CAP)}...(trimmed)`;
    }
  }
  return base;
}

/**
 * Autonomous multi-turn tool discovery, specialist delegation, durable checkpointing, and grounded synthesis loop.
 * Works identically for private Telegram executive conversations and all 12 OMEGA layers / 16 employees.
 */
export async function runAutonomousExecutiveLoop(db, env, {
  basePrompt,
  channelId,
  employeeId = 'AGT-10',
  correlationId = '',
  founderAuthorized = false,
  isChannelPaused = false,
  invokeModel,
  invokeSpecialist = null,
  delegationDepth = 0,
  maxToolRounds = 2,
  maxToolsPerRound = 3,
  maxSynthesisRepairs = 2,
  toolImplOverrides = null,
  initialTools = [],
  initialSubtasks = [],
  onStageCheckpoint = null,
  shouldDeferBeforeNextRound = null,
} = {}) {
  const executedTools = Array.isArray(initialTools) ? [...initialTools] : [];
  const completedSubtasksMap = new Map();
  for (const st of (Array.isArray(initialSubtasks) ? initialSubtasks : [])) {
    if (st?.subtask_id) completedSubtasksMap.set(st.subtask_id, st);
  }
  for (const t of executedTools) {
    if (t?.tool === 'delegate_specialist_subtask' && t?.ok && t?.data?.subtask_id) {
      completedSubtasksMap.set(t.data.subtask_id, t.data);
    }
  }
  const createdTaskIds = executedTools.map((t) => t?.created_task_id).filter(Boolean);
  const createdExperimentIds = executedTools.map((t) => t?.experiment_id).filter(Boolean);
  const stableArgKey = (name, argsObj) => {
    const clean = argsObj && typeof argsObj === 'object' && !Array.isArray(argsObj) ? argsObj : {};
    const sorted = Object.keys(clean).sort().reduce((acc, k) => { acc[k] = clean[k]; return acc; }, {});
    return `${String(name || '').trim()}:${JSON.stringify(sorted)}`;
  };
  const executedReadOnlyKeys = new Set(
    executedTools
      .filter((t) => t?.ok && EXECUTIVE_TOOL_REGISTRY[t.tool]?.mode === 'read_live')
      .map((t) => stableArgKey(t.tool, t.args || {}))
  );
  const blockedNonRetryableTools = new Set(
    executedTools
      .filter((t) => t?.non_retryable || t?.blocked_by_safety_gate)
      .map((t) => String(t.tool || ''))
  );
  let totalCalls = 0;
  let lastInference = null;
  let currentPrompt = String(basePrompt || '');
  let forceFinalSynthesis = false;

  const stripRedundantCatalogForSynthesis = (text) => String(text || '')
    .replace(/\nالأدوات المعتمدة المتاحة لك الآن:\n[\s\S]*?(?=\n\{"channel":)/u, '\n')
    .replace(/\nالأدوات التنفيذية المعتمدة المتاحة لك الآن:\n[\s\S]*?(?=\nلأداة:)/u, '\n')
    .replace(/\nAuthorized Executive Tools:\n[\s\S]*?(?=\nTo invoke tools)/u, '\n');

  const snapshotSubtasks = () => [...completedSubtasksMap.values()];
  const persistStage = async (stageLabel) => {
    if (typeof onStageCheckpoint !== 'function') return;
    await onStageCheckpoint({
      stageLabel,
      executedTools: [...executedTools],
      completedSubtasks: snapshotSubtasks(),
    }).catch(() => {});
  };

  const buildSynthesisPrompt = (allowMoreTools, repairHint = '') => {
    if (executedTools.length === 0) return currentPrompt;
    const synthesisBase = !allowMoreTools ? stripRedundantCatalogForSynthesis(currentPrompt) : currentPrompt;
    const alreadyRunList = [...new Set(executedTools.filter((t) => t?.ok).map((t) => t.tool))].join(', ');
    const blockedList = [...blockedNonRetryableTools].join(', ');
    return [
      synthesisBase,
      '',
      '=== VERIFIED_TOOL_RESULTS (نتائج الأدوات والمهام الفرعية الموثّقة المنفّذة فعلياً الآن) ===',
      JSON.stringify(executedTools.map(compactToolResultForSynthesis)),
      blockedList ? `ملاحظة أمنية: الأدوات [${blockedList}] محظورة ببوابة أمان P0 — ممنوع إعادة استدعائها.` : null,
      allowMoreTools
        ? `الأدوات المنفّذة بالفعل: [${alreadyRunList}] — ممنوع تكرار استدعاء أي أداة قراءة نُفّذت بالفعل. يمكنك تفويض متخصصين مستقلين عبر delegate_specialist_subtask عند الحاجة، أو تقديم الإجابة النهائية الآن بصيغة JSON {"intent":"EXECUTED|TASK_CREATED|DIRECT_ANSWER|DISCUSS","answer":"..."}.`
        : 'أنهيت كل جولات الأدوات والمهام الفرعية. قدّم الآن الإجابة النهائية الواضحة للمؤسس بالمصري اعتماداً حصرياً على النتائج الموثّقة أعلاه بصيغة JSON صالحة {"intent":"DIRECT_ANSWER","answer":"..."} بدون أسطر خام غير مهربة داخل النص وممنوع تماماً طلب أي أداة إضافية.',
      repairHint || null,
    ].filter(Boolean).join('\n');
  };

  for (let round = 0; round <= maxToolRounds; round += 1) {
    const allowMoreTools = !forceFinalSynthesis && founderAuthorized && round < maxToolRounds && !(round === 0 && executedTools.length > 0 && maxToolRounds === 0);
    const roundPrompt = buildSynthesisPrompt(allowMoreTools);

    const inf = await invokeModel(roundPrompt, { round, executedTools, completedSubtasks: snapshotSubtasks() });
    lastInference = inf;
    totalCalls += Number(inf?.calls || 0);
    if (!inf || inf.reason || !inf.text) {
      return {
        inference: { ...inf, calls: totalCalls },
        parsed: null,
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }

    let { parsed, requestedCalls, toolOnlyOnFinalRound } = parseExecutiveModelResponse(inf.text, {
      allowMoreTools,
      executedTools,
    });
    const wantsTool = allowMoreTools && (
      String(parsed?.intent || '').toUpperCase() === 'USE_TOOL'
      || (requestedCalls.length > 0 && !String(parsed?.answer || '').trim())
    );

    if (!wantsTool || requestedCalls.length === 0) {
      // Bounded in-flight synthesis-only repair (up to 2 attempts: structured JSON first, then plain Arabic synthesis)
      // Permanently eliminates TOOLS_ONLY_SYNTHESIS_BLOCKED when verified tool results exist, without weakening reasoning!
      if (!allowMoreTools && (!parsed || toolOnlyOnFinalRound) && executedTools.length > 0 && maxSynthesisRepairs > 0) {
        const repairMax = Math.min(2, Math.max(1, Number(maxSynthesisRepairs || 2)));
        for (let attempt = 1; attempt <= repairMax; attempt += 1) {
          const hint = attempt === 1
            ? 'تصحيح إلزامي: الرد السابق طلب أداة أو جاء بصيغة JSON غير صالحة. لا تطلب أي أداة جديدة. اكتب الآن كائن JSON واحد فقط {"intent":"DIRECT_ANSWER","answer":"خلاصة عربية واضحة للمؤسس تعتمد على النتائج الموثّقة أعلاه فقط"}.'
            : 'اكتب الآن رداً عربياً مباشراً للمؤسس بنص عادي فقط (بدون JSON وبدون tool_calls وبدون نجوم * أو علامات برمجية) يلخص النتائج الموثّقة أعلاه والقرار النهائي بأمانة ووضوح.';
          const repairPrompt = buildSynthesisPrompt(false, hint);
          const repairInf = await invokeModel(repairPrompt, {
            round: round + attempt,
            executedTools,
            completedSubtasks: snapshotSubtasks(),
            synthesisRepair: true,
            plainTextSynthesis: attempt >= 2,
          });
          if (!repairInf) continue;
          lastInference = repairInf;
          totalCalls += Number(repairInf.calls || 0);
          if (!repairInf.reason && repairInf.text) {
            const repaired = parseExecutiveModelResponse(repairInf.text, { allowMoreTools: false, executedTools });
            if (repaired.parsed && !repaired.toolOnlyOnFinalRound) {
              parsed = repaired.parsed;
              toolOnlyOnFinalRound = false;
              break;
            }
            // On plain-text attempt >= 2, accept genuine non-JSON Arabic prose cleanly if not a raw tool call
            const rawPlain = String(repairInf.text || '').trim();
            const looksLikeToolCallOnly = /^\s*\{[\s\S]*"tool_calls?"[\s\S]*\}\s*$/i.test(rawPlain);
            if (attempt >= 2 && rawPlain.length >= 20 && !looksLikeToolCallOnly) {
              parsed = { intent: 'DIRECT_ANSWER', answer: rawPlain.replace(/[`*]+/g, '').trim(), reply_ar: rawPlain.replace(/[`*]+/g, '').trim() };
              toolOnlyOnFinalRound = false;
              break;
            }
          }
        }
        if (!parsed || toolOnlyOnFinalRound) {
          await persistStage('synthesis_pending_verified_tools');
        }
      }
      const verifiedPartial = (!parsed || toolOnlyOnFinalRound) && (executedTools.some((t) => t?.ok) || snapshotSubtasks().length > 0)
        ? buildVerifiedPartialDeliveryReply({
            specialistId: employeeId,
            executedTools,
            completedSubtasks: snapshotSubtasks(),
            unavailableTools: executedTools.filter((t) => t && !t.ok).map((t) => t.tool),
            failureCode: toolOnlyOnFinalRound ? 'TOOLS_ONLY_SYNTHESIS_EXHAUSTED' : 'SYNTHESIS_INVALID_AFTER_REPAIR',
            channelId,
          })
        : null;
      return {
        inference: { ...(lastInference || inf), calls: totalCalls },
        parsed,
        synthesis_failed_tool_only: Boolean(toolOnlyOnFinalRound),
        ...(verifiedPartial ? { verified_partial_reply: verifiedPartial.text, verified_partial_meta: verifiedPartial } : {}),
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }

    const batch = requestedCalls.slice(0, Math.min(3, Math.max(1, Number(maxToolsPerRound || 3))));
    let executedThisRound = 0;
    for (const req of batch) {
      const toolName = String(req?.tool || req?.name || '').trim();
      const toolArgs = req?.args && typeof req.args === 'object' ? req.args : (req?.arguments && typeof req.arguments === 'object' ? req.arguments : {});
      if (blockedNonRetryableTools.has(toolName)) {
        continue;
      }
      const sig = stableArgKey(toolName, toolArgs);
      if (EXECUTIVE_TOOL_REGISTRY[toolName]?.mode === 'read_live' && executedReadOnlyKeys.has(sig)) {
        continue;
      }
      const res = await executeAuthorizedExecutiveTool(db, env, {
        toolName,
        args: toolArgs,
        channelId,
        employeeId,
        correlationId,
        founderAuthorized,
        isChannelPaused,
        toolImplOverrides,
        runtime: {
          delegationDepth,
          founderAuthorized,
          completedSubtasksMap,
          invokeSpecialist,
        },
      });
      executedTools.push(res);
      executedThisRound += 1;
      if (res.ok && EXECUTIVE_TOOL_REGISTRY[toolName]?.mode === 'read_live') {
        executedReadOnlyKeys.add(sig);
      }
      if (res.non_retryable || res.blocked_by_safety_gate) {
        blockedNonRetryableTools.add(toolName);
      }
      if (res.created_task_id) createdTaskIds.push(res.created_task_id);
      if (res.experiment_id) createdExperimentIds.push(res.experiment_id);
      if (toolName === 'delegate_specialist_subtask' && res.ok) {
        await persistStage(`subtask:${res.data?.subtask_id || executedTools.length}`);
      }
    }

    if (executedThisRound > 0) {
      await persistStage(`round_${round}_tools_${executedTools.length}`);
    } else {
      if (String(parsed?.answer || '').trim()) {
        return {
          inference: { ...inf, calls: totalCalls },
          parsed,
          executed_tools: executedTools,
          completed_subtasks: snapshotSubtasks(),
          created_task_ids: createdTaskIds,
          created_experiment_ids: createdExperimentIds,
        };
      }
      forceFinalSynthesis = true;
    }

    if (typeof shouldDeferBeforeNextRound === 'function' && shouldDeferBeforeNextRound({ round, executedTools, completedSubtasks: snapshotSubtasks() })) {
      return {
        deferred_with_tools: true,
        inference: { calls: totalCalls, reason: 'INTERACTIVE_TOOL_SYNTHESIS_DEFERRED' },
        parsed: null,
        executed_tools: executedTools,
        completed_subtasks: snapshotSubtasks(),
        created_task_ids: createdTaskIds,
        created_experiment_ids: createdExperimentIds,
      };
    }
  }

  const finalParsed = parseExecutiveModelResponse(lastInference?.text || '', { allowMoreTools: false, executedTools });
  return {
    inference: { ...(lastInference || {}), calls: totalCalls },
    parsed: finalParsed.parsed,
    synthesis_failed_tool_only: Boolean(finalParsed.toolOnlyOnFinalRound),
    executed_tools: executedTools,
    completed_subtasks: snapshotSubtasks(),
    created_task_ids: createdTaskIds,
    created_experiment_ids: createdExperimentIds,
  };
}
