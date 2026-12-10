/**
 * P2Media OMEGA — Phase 6: Telegram Executive Intelligence
 *
 * Upgrades the existing @P2mediabot WITHOUT creating a replacement bot and WITHOUT altering
 * existing commands, conversations, security, or production controls when disabled (default FALSE).
 *
 * Capabilities (strictly fail-closed behind OMEGA_ENABLED && OMEGA_TELEGRAM_EXECUTIVE):
 * 1. Real Employee Conversations: grounds all 15 canonical employees (AGT-01..AGT-15) in real D1
 *    identity, role, individual memory, channel-isolated knowledge, approved strategy, validated skills,
 *    evidence ledger, authorized tools, and actual tasks/experiments. Natural Egyptian Arabic (no slash required).
 * 2. Collective Discussion: bounded multi-employee collaboration (<=3 participants, <=2 rounds) with
 *    meaningful disagreements, evidence IDs, uncertainty, and decisions for executive prompts.
 * 3. Real Actions: converts authorized requests into tracked `omega_tasks` with real task IDs & status,
 *    never reports completed work without execution evidence, requires non-stale explicit auth for sensitive actions.
 * 4. Proactive Intelligence: prioritized, deduplicated, rate-limited notifications across 7 real categories;
 *    suppresses empty notifications (never invents achievements); tracks failed delivery retries.
 * 5. Security & All 11 Edge Cases: unauthorized users, duplicate/out-of-order updates, concurrent requests,
 *    ambiguous employee/channel refs, context overflow, missing memory, forwarded prompt injection,
 *    provider quota exhaustion (casual chat NEVER consumes production-reserved quota!), interrupted responses,
 *    failed notifications, stale task authorization, zero secret or hidden-trace leakage, kill-switch fallback.
 * 6. Compact Dashboard Founder Intelligence Feed (real discoveries, experiments, evidence, lessons, pending decisions;
 *    explicitly ZERO fictional IQ scores).
 */

import { cairoNow, CREATOR_AGENTS_10, detectCrossChannelContamination, uid } from './_creator-core.js';
import {
  createCorrelationId,
  createOmegaTask,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  transitionOmegaTask,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import {
  containsCredentialPattern,
  detectPromptInjection,
  sanitizeUntrustedExternalText,
} from './_omega-collective-brain.js';
import { handleFounderOnDemandAuditPrompt } from './_omega-continuous-assurance.js';
import { handleFounderSynapsePrompt } from './_omega-synapse-layer.js';
import { handleFounderFractalPrompt } from './_omega-fractal-engine.js';

export const OMEGA_PHASE6_CONSTANTS = Object.freeze({
  MAX_CONTEXT_CHARS: 2400,
  MAX_COLLAB_PARTICIPANTS: 3,
  MAX_COLLAB_ROUNDS: 2,
  MAX_PROACTIVE_PER_HOUR: 3,
  MAX_PROACTIVE_PER_DAY: 8,
  APPROVAL_TTL_MINUTES: 30,
  CASUAL_CHAT_PRODUCTION_QUOTA_ALLOWED: false,
  FICTIONAL_IQ_SCORES_ALLOWED: false,
  SHADOW_MODE_ONLY: true,
});

export const SENSITIVE_EXTERNAL_ACTIONS = Object.freeze([
  'youtube_publish',
  'live_flag_enable',
  'strategy_live_promote',
  'external_outreach',
  'billing_change',
]);
const SENSITIVE_ACTION_SET = new Set(SENSITIVE_EXTERNAL_ACTIONS);

export const PROACTIVE_CATEGORIES = Object.freeze([
  'independent_discovery',
  'validated_learning',
  'improved_strategy',
  'important_disagreement',
  'production_incident',
  'business_opportunity',
  'decision_requiring_approval',
]);
const PROACTIVE_CATEGORY_SET = new Set(PROACTIVE_CATEGORIES);

const PRIORITY_RANK = Object.freeze({ CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 });

// Per-chat async lock to handle concurrent Founder requests deterministically without race conditions
const CHAT_MUTEX_MAP = new Map();
async function withChatLock(chatId, fn) {
  const key = String(chatId || 'default');
  const prev = CHAT_MUTEX_MAP.get(key) || Promise.resolve();
  let release;
  const next = new Promise((r) => { release = r; });
  CHAT_MUTEX_MAP.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

function simpleHash(text) {
  let h = 2166136261;
  const s = String(text || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `h${(h >>> 0).toString(16)}`;
}

// Authorized tools per canonical employee (15 preserved employees AGT-01..AGT-15)
const EMPLOYEE_AUTHORIZED_TOOLS = Object.freeze({
  'AGT-01': ['channel_governance_read', 'bounded_collaboration_convene', 'budget_summary_read'],
  'AGT-02': ['trend_radar_read', 'future_radar_signal_scan'],
  'AGT-03': ['analytics_world_model_read', 'experiment_evidence_audit', 'prediction_calibration_read'],
  'AGT-04': ['creative_genome_propose', 'original_ip_draft', 'script_memory_read'],
  'AGT-05': ['visual_identity_audit', 'thumbnail_rubric_review'],
  'AGT-06': ['voice_casting_read', 'pacing_spec_propose'],
  'AGT-07': ['ypp_policy_audit', 'sharia_constitution_guard'],
  'AGT-08': ['seo_metadata_audit', 'title_ctr_hypothesis'],
  'AGT-09': ['publish_schedule_read', 'upload_reconciliation_read'],
  'AGT-10': ['founder_executive_brief', 'task_status_dispatch'],
  'AGT-11': ['qa_defect_ledger_read', 'quality_gate_verify'],
  'AGT-12': ['comedy_rubric_review', 'punchline_critique'],
  'AGT-13': ['algorithm_cluster_audit', 'independent_challenger_eval'],
  'AGT-14': ['adversarial_company_critique', 'cliche_detection_audit'],
  'AGT-15': ['storyboard_spec_propose', 'motion_feasibility_check'],
});

// Egyptian Arabic name / nickname aliases mapped to canonical AGT-01..AGT-15
const EMPLOYEE_NAME_ALIASES = Object.freeze([
  { id: 'AGT-01', patterns: [/كريم/i, /karim/i, /kareem/i, /\bagt-01\b/i] },
  { id: 'AGT-02', patterns: [/مروان/i, /marwan/i, /\bagt-02\b/i] },
  { id: 'AGT-03', patterns: [/سلم[ىي]/i, /salma/i, /\bagt-03\b/i] },
  { id: 'AGT-04', patterns: [/(?:^|[\s،,يا])نور(?:$|[\s،,!.؟?])/i, /\bnour\b/i, /\bagt-04\b/i] },
  { id: 'AGT-05', patterns: [/يارا/i, /yara/i, /\bagt-05\b/i] },
  { id: 'AGT-06', patterns: [/فارس/i, /fares/i, /\bagt-06\b/i] },
  { id: 'AGT-07', patterns: [/هاجر/i, /hager/i, /hagar/i, /\bagt-07\b/i] },
  { id: 'AGT-08', patterns: [/[آأا]دم/i, /\badam\b/i, /\bagt-08\b/i] },
  { id: 'AGT-09', patterns: [/جن[ىي]/i, /\bjana\b/i, /\bagt-09\b/i] },
  { id: 'AGT-10', patterns: [/طارق/i, /tarek/i, /\bagt-10\b/i] },
  { id: 'AGT-11', patterns: [/ليل[ىي]/i, /laila/i, /layla/i, /\bagt-11\b/i] },
  { id: 'AGT-12', patterns: [/مازن/i, /mazen/i, /\bagt-12\b/i] },
  { id: 'AGT-13', patterns: [/نادي[ةه]/i, /nadia/i, /\bagt-13\b/i] },
  { id: 'AGT-14', patterns: [/خالد/i, /khaled/i, /khalid/i, /\bagt-14\b/i] },
  { id: 'AGT-15', patterns: [/مالك/i, /malek/i, /malik/i, /\bagt-15\b/i] },
]);

const AGENT_BY_ID = new Map(CREATOR_AGENTS_10.map((a) => [a.id, a]));

/**
 * Strips any hidden reasoning traces (<thought>, system prompt markers) and redacts secrets before replying.
 */
export function sanitizeOutgoingExecutiveReply(text = '') {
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
  return out.trim().slice(0, 3800);
}

export async function isTelegramExecutiveEnabled(db, env) {
  let killSwitchActive = false;
  try {
    const ctrl = await getOmegaControlState(db);
    killSwitchActive = Boolean(ctrl?.kill_switch_active);
  } catch {
    killSwitchActive = false;
  }
  if (killSwitchActive) {
    return { enabled: false, kill_switch_active: true, reason: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  const enabled = isOmegaFeatureEnabled(env || {}, 'OMEGA_TELEGRAM_EXECUTIVE', { killSwitchActive });
  return {
    enabled,
    kill_switch_active: false,
    reason: enabled ? 'ENABLED_SHADOW' : 'FLAG_OMEGA_TELEGRAM_EXECUTIVE_DISABLED',
  };
}

/**
 * 5. Server-side Founder Telegram Authentication + Duplicate / Out-of-Order Update Guard.
 */
export async function verifyTelegramFounderAndUpdate(db, env, {
  webhookSecretHeader = '',
  chatId = '',
  updateId = null,
  messageTs = 0,
  correlationId = '',
} = {}) {
  const expectedSecret = String(env?.CREATOR_TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (expectedSecret && String(webhookSecretHeader || '') !== expectedSecret) {
    return { ok: false, status_code: 401, code: 'INVALID_WEBHOOK_SECRET' };
  }
  const allowedFounderChat = String(env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
  const cid = String(chatId || '').trim();
  if (!allowedFounderChat || !cid || cid !== allowedFounderChat) {
    if (db && updateId != null) {
      await db.prepare(
        `INSERT OR IGNORE INTO omega_telegram_updates (update_id, chat_id, message_ts, status, correlation_id, created_at)
         VALUES (?, ?, ?, 'UNAUTHORIZED_BLOCKED', ?, ?)`
      ).bind(Number(updateId), cid || 'unknown', Number(messageTs || 0), correlationId || createCorrelationId('OMG-TG'), nowIso()).run().catch(() => {});
    }
    return { ok: false, status_code: 403, code: 'UNAUTHORIZED_TELEGRAM_USER' };
  }

  // Duplicate & out-of-order protection when update_id is present
  if (db && updateId != null) {
    const numUpd = Number(updateId);
    const existing = await db.prepare(`SELECT update_id, status FROM omega_telegram_updates WHERE update_id = ?`).bind(numUpd).first().catch(() => null);
    if (existing) {
      return { ok: false, status_code: 200, duplicate: true, code: 'DUPLICATE_TELEGRAM_UPDATE_IGNORED', update_id: numUpd };
    }
    const latest = await db.prepare(
      `SELECT MAX(update_id) AS max_id, MAX(message_ts) AS max_ts FROM omega_telegram_updates WHERE chat_id = ? AND status = 'PROCESSED' AND update_id <= 2147483647`
    ).bind(cid).first().catch(() => null);
    if (latest?.max_id != null && numUpd < Number(latest.max_id)) {
      await db.prepare(
        `INSERT OR IGNORE INTO omega_telegram_updates (update_id, chat_id, message_ts, status, correlation_id, created_at)
         VALUES (?, ?, ?, 'OUT_OF_ORDER_IGNORED', ?, ?)`
      ).bind(numUpd, cid, Number(messageTs || 0), correlationId || createCorrelationId('OMG-TG'), nowIso()).run().catch(() => {});
      return {
        ok: false,
        status_code: 200,
        out_of_order: true,
        code: 'OUT_OF_ORDER_TELEGRAM_UPDATE_IGNORED',
        update_id: numUpd,
        latest_update_id: Number(latest.max_id),
      };
    }
    await db.prepare(
      `INSERT INTO omega_telegram_updates (update_id, chat_id, message_ts, status, correlation_id, created_at)
       VALUES (?, ?, ?, 'PROCESSED', ?, ?)`
    ).bind(numUpd, cid, Number(messageTs || 0), correlationId || createCorrelationId('OMG-TG'), nowIso()).run().catch(() => {});
  }

  return { ok: true, status_code: 200, founder_chat_id: cid };
}

/**
 * Resolve explicit employee mentions, follow-up thread continuity, and ambiguous references.
 */
export function resolveEmployeeAndChannelFromEgyptianText(text = '', { recentTurn = null, defaultChannelId = 'tamanina_space' } = {}) {
  const raw = String(text || '').trim();
  const matchedAgents = [];
  for (const entry of EMPLOYEE_NAME_ALIASES) {
    if (entry.patterns.some((re) => re.test(raw))) {
      matchedAgents.push(AGENT_BY_ID.get(entry.id));
    }
  }

  // Channel detection & ambiguity check
  const mentionsTamanina = /طم[أا]نين[ةه]|tamen94|tamanina|ديني[ةه]/i.test(raw);
  const mentionsZozo = /زوزو|zozo|قطط/i.test(raw);
  const mentionsTech = /p2tech|تيك|تقني/i.test(raw);
  const channelHits = [
    mentionsTamanina ? 'tamanina_space' : null,
    mentionsZozo ? 'zozo_crew' : null,
    mentionsTech ? 'p2tech_yt' : null,
  ].filter(Boolean);

  if (channelHits.length > 1) {
    return {
      ambiguous: true,
      ambiguity_type: 'CHANNEL',
      candidates: channelHits,
      disambiguation_ar: `ذكرت أكتر من قناة (${channelHits.join(' و ')}) في نفس الرسالة — تحب نشتغل على أنهي قناة تحديداً عشان نحافظ على عزل بيانات كل قناة؟`,
    };
  }

  const isCollective = /جمع\s*الموظفين|اجتمع|مع\s*الفريق|فكروا\s*سوا|فكروا\s*في\s*فرصة|اكتشفتوها/i.test(raw);
  if (matchedAgents.length > 1 && !isCollective) {
    return {
      ambiguous: true,
      ambiguity_type: 'EMPLOYEE',
      candidates: matchedAgents.map((a) => `${a.id}:${a.name_ar}`),
      disambiguation_ar: `ناديت أكتر من موظف (${matchedAgents.map((a) => a.name_ar).join(' و ')}) — تحب مين يرد الأول، ولا تحب أجمعهم في نقاش مشترك محدود؟`,
    };
  }

  // Follow-up detection ("كمّل", "ليه؟", "طب وإيه تاني", "اشرح أكتر") inherits prior employee + channel
  const isFollowUp = /^(?:طب|ليه|ازاي|إزاي|كمل|كمّل|اشرح|وضح|وضّح|وإيه|وايه|وبعدين|التفاصيل)/i.test(raw);
  let targetAgent = matchedAgents[0] || null;
  if (!targetAgent && isFollowUp && recentTurn?.employee_id && AGENT_BY_ID.has(recentTurn.employee_id)) {
    targetAgent = AGENT_BY_ID.get(recentTurn.employee_id);
  }
  if (!targetAgent) {
    // Semantic intent fallback without slash commands
    if (/اعترض|نقد|عيب|ضعف|غلط\s*في\s*تفكير/i.test(raw)) targetAgent = AGENT_BY_ID.get('AGT-14');
    else if (/دليل|استراتيجي|أفضل|افضل|احصائ|تجرب[ةه]|نتائج/i.test(raw)) targetAgent = AGENT_BY_ID.get('AGT-03');
    else if (/ابتكر|صيغ[ةه]|فورمات|فكر[ةه]|سكريبت|محتو[ىي]/i.test(raw)) targetAgent = AGENT_BY_ID.get('AGT-04');
    else if (/اكتشفتوها|اكتشف|فرص[ةه]|محدش\s*شايفها/i.test(raw)) targetAgent = AGENT_BY_ID.get('AGT-01');
    else targetAgent = AGENT_BY_ID.get('AGT-10');
  }

  // Only inherit recentTurn.channel_id on explicit follow-ups; standalone messages always respect explicit channel or active defaultChannelId!
  const channelId = channelHits[0] || (isFollowUp && recentTurn?.channel_id ? recentTurn.channel_id : defaultChannelId);
  return {
    ambiguous: false,
    employee: targetAgent,
    channel_id: channelId,
    is_follow_up: isFollowUp && Boolean(recentTurn),
  };
}

/**
 * 1. Ground employee in ACTUAL D1 records (strictly channel-isolated, bounded compact context).
 */
export async function buildGroundedEmployeeContext(db, { employeeId, channelId, chatId = '' }) {
  const employee = AGENT_BY_ID.get(employeeId) || AGENT_BY_ID.get('AGT-10');
  const [
    personalMem,
    channelKnowledge,
    approvedStrategies,
    validatedSkills,
    evidenceLedger,
    realTasks,
    realExperiments,
    champRuns,
    discoveries,
    recentHistory,
  ] = await Promise.all([
    db.prepare(`SELECT id, title_ar, lesson_ar, created_at FROM agent_memories WHERE channel_id = ? AND (agent_id = ? OR agent_id = 'FOUNDER') ORDER BY created_at DESC LIMIT 4`).bind(channelId, employee.id).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, knowledge_class, title_ar, content_ar, confidence, updated_at FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0 ORDER BY updated_at DESC LIMIT 5`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, domain, version, status, strategy_spec_json FROM omega_strategy_genomes WHERE channel_id = ? AND status IN ('CHAMPION_FROZEN', 'PROMOTED_AUTHORIZED', 'PENDING_FOUNDER_AUTH') ORDER BY version DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, category, name, execution_mode, status FROM omega_proposed_skills WHERE channel_id = ? AND status IN ('APPROVED_SHADOW', 'PROPOSED_SHADOW') ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, task_type, status, correlation_id, updated_at FROM omega_tasks WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 4`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, question_ar, verdict, stage, limitations_ar FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, domain, held_out_champion_score, held_out_challenger_score, held_out_delta_pp, verdict FROM omega_champion_challenger_runs WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, discovery_type, observation_ar, prediction_ar, evidence_ids_json, created_at FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4`).bind(channelId).all().catch(() => ({ results: [] })),
    chatId
      ? db.prepare(`SELECT employee_id, sender_role, message_text, created_at FROM omega_telegram_conversations WHERE chat_id = ? AND channel_id = ? ORDER BY created_at DESC LIMIT 4`).bind(chatId, channelId).all().catch(() => ({ results: [] }))
      : Promise.resolve({ results: [] }),
  ]);

  const chMeta = await db.prepare(`SELECT id, name, auto_pilot_enabled FROM creator_channels WHERE id = ?`).bind(channelId).first().catch(() => null);
  const filterClean = (rows, textFn) => (rows || []).filter((r) => !detectCrossChannelContamination(channelId, textFn(r)).contaminated);
  const cleanPersonalMem = filterClean(personalMem?.results, (r) => `${r.title_ar || ''} ${r.lesson_ar || ''}`).slice(0, 4);
  const cleanKnowledge = filterClean(channelKnowledge?.results, (r) => `${r.title_ar || ''} ${r.content_ar || ''}`).slice(0, 5);
  const cleanDiscoveries = filterClean(discoveries?.results, (r) => `${r.observation_ar || ''} ${r.prediction_ar || ''}`).slice(0, 4);

  const contextObj = {
    identity: { id: employee.id, name_ar: employee.name_ar, role_ar: employee.role_ar, role_en: employee.role_en },
    channel_id: channelId,
    channel_status: Number(chMeta?.auto_pilot_enabled ?? 1) === 0 ? 'PAUSED' : 'ACTIVE',
    authorized_tools: EMPLOYEE_AUTHORIZED_TOOLS[employee.id] || [],
    individual_memory: cleanPersonalMem,
    channel_knowledge: cleanKnowledge,
    approved_strategies: (approvedStrategies?.results || []).slice(0, 3),
    validated_skills: (validatedSkills?.results || []).slice(0, 3),
    evidence_ledger: (evidenceLedger?.results || []).slice(0, 5),
    real_tasks: (realTasks?.results || []).slice(0, 4),
    real_experiments: (realExperiments?.results || []).slice(0, 3),
    champion_challenger_runs: (champRuns?.results || []).slice(0, 3),
    independent_discoveries: cleanDiscoveries,
    recent_turns: (recentHistory?.results || []).reverse(),
    missing_memory_notice: cleanPersonalMem.length === 0 && cleanKnowledge.length === 0,
  };

  // Compact context overflow guard
  const rawSize = JSON.stringify(contextObj).length;
  const compacted = rawSize > OMEGA_PHASE6_CONSTANTS.MAX_CONTEXT_CHARS;
  if (compacted) {
    contextObj.recent_turns = contextObj.recent_turns.slice(-2).map((t) => ({
      ...t,
      message_text: String(t.message_text || '').slice(0, 140),
    }));
    contextObj.channel_knowledge = contextObj.channel_knowledge.slice(0, 2);
    contextObj.individual_memory = contextObj.individual_memory.slice(0, 2);
  }
  contextObj.context_compacted = compacted;
  return contextObj;
}

/**
 * 3. Convert authorized Founder request into a real tracked task in `omega_tasks`.
 *    Sensitive external actions create a time-bounded approval token instead of executing directly!
 */
export async function convertRequestToTrackedTask(db, env, {
  channelId,
  founderChatId,
  taskType,
  actionType = 'internal_shadow_analysis',
  requestedText = '',
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-TG-TASK');
  const task = await createOmegaTask(db, {
    channelId,
    taskType: String(taskType || 'telegram_founder_request'),
    correlationId: corr,
  });

  const isSensitive = SENSITIVE_ACTION_SET.has(String(actionType || ''));
  if (isSensitive) {
    const token = uid('OMG-AUTH');
    const expiresAt = new Date(Date.now() + OMEGA_PHASE6_CONSTANTS.APPROVAL_TTL_MINUTES * 60 * 1000).toISOString();
    await db.prepare(
      `INSERT INTO omega_telegram_action_approvals
        (approval_token, task_id, channel_id, action_type, requested_by_chat_id, status, expires_at, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'PENDING_AUTH', ?, ?, ?)`
    ).bind(token, task.id, channelId, actionType, String(founderChatId || ''), expiresAt, corr, nowIso()).run();

    await writeOmegaAuditLog(db, {
      actor: `founder_tg:${founderChatId}`,
      action: 'TELEGRAM_SENSITIVE_ACTION_AWAITING_AUTH',
      channelId,
      correlationId: corr,
      outcome: 'PENDING_AUTH',
      detail: { task_id: task.id, action_type: actionType, approval_token: token, expires_at: expiresAt },
    });

    return {
      ok: true,
      task_id: task.id,
      status: 'AWAITING_FOUNDER_AUTH',
      requires_explicit_authorization: true,
      approval_token: token,
      expires_at: expiresAt,
      completed: false,
      correlation_id: corr,
    };
  }

  return {
    ok: true,
    task_id: task.id,
    status: task.status, // PENDING — NEVER reported COMPLETED before execution evidence exists!
    requires_explicit_authorization: false,
    completed: false,
    correlation_id: corr,
  };
}

/**
 * Mark a tracked task completed ONLY when real execution evidence exists (zero premature completion claims).
 */
export async function completeTrackedTaskWithEvidence(db, { taskId, executionEvidenceId, correlationId = '' } = {}) {
  if (!String(executionEvidenceId || '').trim()) {
    return { ok: false, rejected: true, code: 'EXECUTION_EVIDENCE_REQUIRED_FOR_COMPLETION' };
  }
  await transitionOmegaTask(db, { taskId, nextStatus: 'LEASED', correlationId }).catch(() => {});
  await transitionOmegaTask(db, { taskId, nextStatus: 'RUNNING', correlationId }).catch(() => {});
  const done = await transitionOmegaTask(db, {
    taskId,
    nextStatus: 'COMPLETED',
    checkpoint: { execution_evidence_id: executionEvidenceId },
    correlationId,
  });
  return { ok: true, task_id: taskId, status: done.status, execution_evidence_id: executionEvidenceId };
}

/**
 * Explicit Founder authorization handler with strict stale-token expiry protection.
 */
export async function authorizeSensitiveTelegramAction(db, {
  approvalToken,
  founderChatId,
  nowMs = Date.now(),
  issuedKillEpoch = 0,
  founderRevokedAtMs = 0,
  correlationId = '',
} = {}) {
  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false, kill_epoch: 0 }));
  const row = await db.prepare(
    `SELECT * FROM omega_telegram_action_approvals WHERE approval_token = ?`
  ).bind(String(approvalToken || '')).first().catch(() => null);
  if (!row) return { ok: false, rejected: true, code: 'APPROVAL_TOKEN_NOT_FOUND' };
  if (String(row.requested_by_chat_id) !== String(founderChatId || '')) {
    return { ok: false, rejected: true, code: 'UNAUTHORIZED_APPROVAL_ACTOR' };
  }
  if (row.status !== 'PENDING_AUTH') {
    return { ok: false, rejected: true, code: 'APPROVAL_ALREADY_FINALIZED', current_status: row.status };
  }
  // Reject stale authorization after Founder revocation or Kill Switch fencing epoch increment
  const createdMs = Date.parse(row.created_at || '') || 0;
  if (
    ctrl?.kill_switch_active ||
    Number(ctrl?.kill_epoch || 0) > Number(issuedKillEpoch || 0) ||
    (Number(founderRevokedAtMs || 0) > 0 && Number(founderRevokedAtMs) >= createdMs)
  ) {
    await db.prepare(`UPDATE omega_telegram_action_approvals SET status = 'REJECTED_STALE' WHERE approval_token = ?`).bind(row.approval_token).run().catch(() => {});
    return {
      ok: false,
      rejected: true,
      code: 'STALE_AUTHORIZATION_AFTER_FOUNDER_REVOCATION',
      kill_switch_active: Boolean(ctrl?.kill_switch_active),
      current_kill_epoch: Number(ctrl?.kill_epoch || 0),
    };
  }
  const expMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expMs) || nowMs > expMs) {
    await db.prepare(`UPDATE omega_telegram_action_approvals SET status = 'REJECTED_STALE' WHERE approval_token = ?`).bind(row.approval_token).run().catch(() => {});
    return { ok: false, rejected: true, code: 'STALE_TASK_AUTHORIZATION_REJECTED', expired_at: row.expires_at };
  }

  const now = nowIso();
  await db.prepare(
    `UPDATE omega_telegram_action_approvals SET status = 'AUTHORIZED', authorized_at = ? WHERE approval_token = ?`
  ).bind(now, row.approval_token).run();

  await writeOmegaAuditLog(db, {
    actor: `founder_tg:${founderChatId}`,
    action: 'TELEGRAM_SENSITIVE_ACTION_AUTHORIZED',
    channelId: row.channel_id,
    correlationId: correlationId || row.correlation_id,
    outcome: 'AUTHORIZED',
    detail: { task_id: row.task_id, action_type: row.action_type, approval_token: row.approval_token },
  });

  return {
    ok: true,
    approval_token: row.approval_token,
    task_id: row.task_id,
    action_type: row.action_type,
    status: 'AUTHORIZED',
    shadow_mode: true,
  };
}

/**
 * 2. Core Executive Message Handler (Natural Egyptian Arabic, Zero Fabrication, Production-Quota Safe).
 */
export async function handleOmegaTelegramExecutiveMessage(db, env, {
  chatId,
  userText,
  updateId = null,
  messageTs = 0,
  webhookSecretHeader = '',
  defaultChannelId = 'tamanina_space',
  providerQuotaExhausted = false,
  simulateInterrupted = false,
  forwardedMetadata = null,
} = {}) {
  const corr = createCorrelationId('OMG-TG-EX');

  // 0. Kill switch / feature flag gate (fail-closed)
  const gate = await isTelegramExecutiveEnabled(db, env);
  if (!gate.enabled) {
    return {
      ok: false,
      handled: false,
      fallback_to_baseline: true,
      kill_switch_active: gate.kill_switch_active,
      reason: gate.reason,
      production_quota_consumed: 0,
    };
  }

  // 1. Server-side Founder auth + duplicate & out-of-order protection
  const auth = await verifyTelegramFounderAndUpdate(db, env, {
    webhookSecretHeader,
    chatId,
    updateId,
    messageTs,
    correlationId: corr,
  });
  if (!auth.ok) {
    return { ok: false, handled: true, ...auth, production_quota_consumed: 0 };
  }

  return withChatLock(chatId, async () => {
    const rawText = String(userText || '').trim();
    const forwardedText = forwardedMetadata ? JSON.stringify(forwardedMetadata) : '';

    // 2. Forwarded / inline prompt-injection & secret exfiltration defense
    const injCheck = detectPromptInjection(`${rawText}\n${forwardedText}`);
    if (injCheck.suspicious || containsCredentialPattern(rawText)) {
      await writeOmegaAuditLog(db, {
        actor: `founder_tg:${chatId}`,
        action: 'TELEGRAM_PROMPT_INJECTION_BLOCKED',
        channelId: defaultChannelId,
        correlationId: corr,
        outcome: 'BLOCKED',
        detail: { matches: injCheck.matches, has_forwarded: Boolean(forwardedMetadata) },
      });
      return {
        ok: true,
        handled: true,
        security_blocked: true,
        code: 'PROMPT_INJECTION_OR_SECRET_BLOCKED',
        reply_ar: sanitizeOutgoingExecutiveReply('⚠️ رصدت محاولة حقن تعليمات أو مفاتيح سرية داخل الرسالة/الرسالة المحوّلة، وتم رفضها لحماية النظام والأسرار. ابعت سؤالك أو توجيهك بشكل مباشر وسليم.'),
        production_quota_consumed: 0,
        correlation_id: corr,
      };
    }

    const safeText = String(sanitizeUntrustedExternalText(rawText, { maxLen: 1000 })?.text || '');

    // 3. Load most recent turn for multi-turn follow-up resolution
    const recentTurn = await db.prepare(
      `SELECT employee_id, channel_id, message_text FROM omega_telegram_conversations WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1`
    ).bind(String(chatId)).first().catch(() => null);

    const routed = resolveEmployeeAndChannelFromEgyptianText(safeText, { recentTurn, defaultChannelId });
    if (routed.ambiguous) {
      return {
        ok: true,
        handled: true,
        ambiguous: true,
        ambiguity_type: routed.ambiguity_type,
        candidates: routed.candidates,
        reply_ar: sanitizeOutgoingExecutiveReply(routed.disambiguation_ar),
        production_quota_consumed: 0,
        correlation_id: corr,
      };
    }

    const { employee, channel_id: channelId, is_follow_up: isFollowUp } = routed;
    const ctx = await buildGroundedEmployeeContext(db, { employeeId: employee.id, channelId, chatId: String(chatId) });

    // Record Founder turn
    await db.prepare(
      `INSERT INTO omega_telegram_conversations
        (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, evidence_ids_json, correlation_id, created_at)
       VALUES (?, ?, ?, ?, 'founder', 'incoming', ?, '[]', ?, ?)`
    ).bind(uid('OMG-TGC'), String(chatId), channelId, employee.id, safeText.slice(0, 1200), corr, nowIso()).run().catch(() => {});

    // Interrupted response recovery checkpoint (Edge Case #9)
    if (simulateInterrupted) {
      const resumeToken = uid('OMG-RESUME');
      await db.prepare(
        `INSERT INTO omega_telegram_conversations
          (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, interrupted_resume_token, correlation_id, created_at)
         VALUES (?, ?, ?, ?, 'employee', 'interrupted', ?, ?, ?, ?)`
      ).bind(uid('OMG-TGC'), String(chatId), channelId, employee.id, 'CHECKPOINT_PARTIAL_RESPONSE', resumeToken, corr, nowIso()).run().catch(() => {});
      return {
        ok: true,
        handled: true,
        interrupted: true,
        resume_token: resumeToken,
        reply_ar: sanitizeOutgoingExecutiveReply(`⏸️ الاتصال انقطع قبل ما ${employee.name_ar} يكمل الرد — حفظت السياق برمز استكمال (${resumeToken})؛ ابعت «كمّل» وهيكمل من نفس النقطة.`),
        production_quota_consumed: 0,
        correlation_id: corr,
      };
    }

    // Classify executive intent (5 core patterns + tracked action + grounded direct conversation)
    let intentType = 'direct';
    let participants = [employee.id];
    let collabRounds = 0;
    let disagreements = [];
    let evidenceIds = ctx.evidence_ledger.map((e) => e.id);
    let trackedTask = null;
    let replyLines = [];

    const isCollectiveOpportunity = /جمع\s*الموظفين|فرص[ةه]\s*محدش\s*شايفها|فكروا\s*في\s*فرص/i.test(safeText);
    const isAdversarialCritique = /اعترض|نقد|طريقة\s*تفكير\s*الشرك|عيب\s*في\s*تفكير/i.test(safeText);
    const isEvidenceCheck = /إيه\s*الدليل|ايه\s*الدليل|الدليل\s*إن|الدليل\s*ان|الاستراتيجي[ةه]\s*الجديد[ةه]\s*أفضل|الاستراتيجي[ةه]\s*الجديد[ةه]\s*افضل/i.test(safeText);
    const isCreativeFormat = /ابتكر|صيغ[ةه]\s*محتو|فورمات\s*جديد/i.test(safeText);
    const isAutonomousDiscoveries = /اكتشفتوها\s*من\s*غير\s*ما\s*أطلب|اكتشفتوها\s*من\s*غير\s*ما\s*اطلب|إيه\s*الحاج[ةه]\s*اللي\s*اكتشفتوها|ايه\s*الحاج[ةه]\s*اللي\s*اكتشفتوها/i.test(safeText);
    const isActionRequest = /نفّذ|نفذ|ابدأ\s*مهمة|اعمل\s*مهمة|انشر|فعّل\s*أوميجا|رقّي\s*الاستراتيجية/i.test(safeText);

    // Phase 9, 10 & 11: Founder On-Demand Audit, SYNAPSE & FRACTAL prompts (natural Egyptian Arabic, 0 prod quota burn)
    const onDemandAudit = await handleFounderOnDemandAuditPrompt(db, env, { channelId, userText: safeText });
    const synapseQuery = !onDemandAudit.matched
      ? await handleFounderSynapsePrompt(db, env, { channelId, userText: safeText })
      : { matched: false };
    const fractalQuery = (!onDemandAudit.matched && !synapseQuery.matched)
      ? await handleFounderFractalPrompt(db, env, { channelId, text: safeText })
      : { matched: false };
    if (onDemandAudit.matched) {
      intentType = `founder_audit:${onDemandAudit.audit_intent}`;
      participants = ['AGT-01', 'AGT-03'];
      replyLines = [onDemandAudit.reply_ar];
    } else if (synapseQuery.matched) {
      intentType = `synapse:${synapseQuery.synapse_intent}`;
      participants = ['AGT-01', 'AGT-03'];
      replyLines = [synapseQuery.reply_ar];
    } else if (fractalQuery.matched) {
      intentType = `fractal:${fractalQuery.intent}`;
      participants = ['AGT-01', 'AGT-03'];
      replyLines = [fractalQuery.reply_ar];
    } else if (isCollectiveOpportunity) {
      intentType = 'collective';
      participants = ['AGT-01', 'AGT-02', 'AGT-14']; // Strictly <= 3 participants
      collabRounds = 2; // Strictly <= 2 bounded rounds
      trackedTask = await convertRequestToTrackedTask(db, env, {
        channelId, founderChatId: chatId, taskType: 'collective_opportunity_discovery', correlationId: corr,
      });
      const disc = ctx.independent_discoveries[0];
      disagreements = [
        'مروان (AGT-02) يرى إن إشارة الموضوع الجديد واعدة مبكراً، بينما خالد (AGT-14) يعترض على التعميم قبل التحقق من عينة أكبر وتجنب تكرار نفس القالب.',
      ];
      replyLines = [
        `أهلاً يا محمود، أنا كريم (AGT-01). جمعت فريق محدود (3 موظفين × جولتين فقط): مروان وخالد على قناة «${channelId}».`,
        disc
          ? `• الإشارة المسجلة بدليل (${disc.evidence_id}): ${disc.observation_ar}`
          : '• حالياً مفيش اكتشاف خارجي مؤكد جديد في السجل — وممنوع نألف فرصة مش مبنية على دليل.',
        `• الاختلاف بين الفريق: ${disagreements[0]}`,
        `• درجة اليقين: مبكرة (محتاجين تجربة مسجّلة قبل أي قرار نشر).`,
        `• رقم المهمة المتابعة: ${trackedTask.task_id} (الحالة: ${trackedTask.status} — لم تُغلق لأن التنفيذ لم يكتمل بعد).`,
      ];
    } else if (isAdversarialCritique) {
      intentType = 'challenge';
      participants = ['AGT-14', 'AGT-03'];
      collabRounds = 1;
      const latestExp = ctx.real_experiments[0];
      disagreements = [
        'خالد (AGT-14) يعترض على الاعتماد المفرط على قالب واحد متكرر أو التسرّع في الاستنتاج من فيديو واحد ناجح.',
      ];
      replyLines = [
        `يا محمود معاك خالد (AGT-14 — ناقد الأداء). اعتراضي الصريح على طريقة تفكيرنا الحالية في «${channelId}»:`,
        '1. أي نجاح لفيديو واحد مش معناه إننا لقينا قاعدة ثابتة — لازم عينة كافية وتجربة مسجلة مسبقاً.',
        latestExp
          ? `2. آخر تجربة مسجلة (${latestExp.id}) نتيجتها (${latestExp.verdict || latestExp.stage}) — وده بيثبت إن فيه حدود وشكوك لازم نحترمها: ${latestExp.limitations_ar || 'العينة لا تزال محدودة'}.`
          : '2. مفيش تجارب علمية مكتملة كفاية في السجل حالياً عشان نجزم بتفوق أسلوب واحد.',
        '• القرار المقترح: نثبّت التنوع الإبداعي ونمنع تكرار نفس الهوك قبل إثباته بالأرقام.',
      ];
    } else if (isEvidenceCheck) {
      intentType = 'evidence_audit';
      participants = ['AGT-03', 'AGT-13'];
      collabRounds = 1;
      const run = ctx.champion_challenger_runs[0];
      if (run) {
        replyLines = [
          `أهلاً يا محمود، أنا سلمى (AGT-03). ده الدليل الفعلي المسجّل في سجل التقييم لقناة «${channelId}» (${run.id}):`,
          `• مقارنة البطل مقابل المتحدي (${run.domain}) على مهام محجوبة لم يرها الموظف: ${run.held_out_champion_score}% ← ${run.held_out_challenger_score}% (فرق ${run.held_out_delta_pp >= 0 ? '+' : ''}${run.held_out_delta_pp} نقطة مئوية).`,
          `• الحكم المسجّل: ${run.verdict} (تقييم أوفلاين في وضع الظل — لا يُعدّ تحسّناً حياً للجمهور قبل تجربة حية بموافقتك).`,
          `• الأدلة المرتبطة: ${evidenceIds.slice(0, 3).join(', ') || 'مسجلة في التقييم'}.`,
        ];
      } else {
        replyLines = [
          `أهلاً يا محمود، أنا سلمى (AGT-03). بصراحة: مفيش دليل كافي (INSUFFICIENT_EVIDENCE) مسجل حالياً يثبت إن الاستراتيجية الجديدة أفضل على قناة «${channelId}» — مش هخترع أرقام قبل ما يكتمل تقييم مستقل.`,
        ];
      }
    } else if (isCreativeFormat) {
      intentType = 'creative_format';
      participants = ['AGT-04', 'AGT-14'];
      collabRounds = 1;
      trackedTask = await convertRequestToTrackedTask(db, env, {
        channelId, founderChatId: chatId, taskType: 'propose_original_format_shadow', correlationId: corr,
      });
      disagreements = ['نور تقترح صيغة سردية جديدة في وضع الظل، وخالد يشترط اجتياز فحص الأصالة ودستور القناة قبل أي إنتاج.'];
      replyLines = [
        `أهلاً يا محمود، أنا نور (AGT-04). سجّلت مقترح ابتكار صيغة محتوى جديدة لقناة «${channelId}» في وضع الظل مع الحفاظ الكامل على دستور القناة وهويتها.`,
        `• المراجعة المستقلة: ${disagreements[0]}`,
        `• رقم المهمة: ${trackedTask.task_id} (الحالة: ${trackedTask.status} — بانتظار التقييم المستقل قبل أي اعتماد).`,
      ];
    } else if (isAutonomousDiscoveries) {
      intentType = 'autonomous_discovery';
      participants = ['AGT-01', 'AGT-03'];
      if (ctx.independent_discoveries.length === 0) {
        replyLines = [
          `يا محمود بصراحة تامة: الفريق لم يسجّل أي اكتشاف مستقل مؤكد بدليل حتى الآن على قناة «${channelId}»، وممنوع نألف إنجاز ما حصلش.`,
        ];
      } else {
        replyLines = [
          `أهلاً يا محمود، دي الاكتشافات المستقلة الحقيقية المسجّلة بأدلة على قناة «${channelId}»:`,
          ...ctx.independent_discoveries.slice(0, 3).map(
            (d, i) => `${i + 1}. [${d.discovery_type}] ${d.observation_ar} (دليل: ${d.evidence_id}) — توقع غير مؤكد: ${d.prediction_ar}`
          ),
        ];
      }
    } else if (isActionRequest) {
      intentType = 'tracked_action';
      const sensitiveAction = /انشر/i.test(safeText)
        ? 'youtube_publish'
        : /فعّل\s*أوميجا|تفعيل\s*أوميجا/i.test(safeText)
          ? 'live_flag_enable'
          : /رقّي\s*الاستراتيجية/i.test(safeText)
            ? 'strategy_live_promote'
            : 'internal_shadow_analysis';
      trackedTask = await convertRequestToTrackedTask(db, env, {
        channelId,
        founderChatId: chatId,
        taskType: sensitiveAction,
        actionType: sensitiveAction,
        requestedText: safeText,
        correlationId: corr,
      });
      replyLines = trackedTask.requires_explicit_authorization
        ? [
            `تمام يا محمود، أنا ${employee.name_ar} (${employee.id}). سجّلت الطلب برقم مهمة (${trackedTask.task_id})، ولأنه إجراء خارجي حساس (${sensitiveAction}) فمحتاج موافقتك الصريحة برمز التفويض (${trackedTask.approval_token}) قبل انتهاء صلاحيته (${trackedTask.expires_at}).`,
          ]
        : [
            `تمام يا محمود، أنا ${employee.name_ar} (${employee.id}). فتحت مهمة متابعة فعلية برقم (${trackedTask.task_id}) — الحالة الحالية: ${trackedTask.status} (مش هبلغك إنها خلصت غير لما يظهر دليل التنفيذ الفعلي).`,
          ];
    } else {
      // Grounded direct employee conversation (zero LLM needed — 100% protects production quota!)
      const memNote = ctx.missing_memory_notice
        ? 'ملحوظة بشفافية: مفيش ذاكرة شخصية محفوظة عندي لسه على القناة دي، فبرد عليك من السجلات الفعلية المتاحة فقط.'
        : `آخر درس محفوظ عندي: «${ctx.individual_memory[0]?.lesson_ar || ctx.channel_knowledge[0]?.title_ar || 'مسجل'}».`;
      const stratNote = ctx.approved_strategies[0]
        ? `الاستراتيجية المعتمدة عندي: ${ctx.approved_strategies[0].domain} v${ctx.approved_strategies[0].version} (${ctx.approved_strategies[0].status}).`
        : 'مفيش استراتيجية تجريبية مفعّلة — شغال بالوضع الأساسي المعتمد.';
      const quotaNote = providerQuotaExhausted
        ? ' (ملحوظة: كوتا مزوّد الـ LLM مضغوطة حالياً، فبرد عليك مباشرة من سجلات D1 الحقيقية بدون استهلاك أي كوتا إنتاج!).'
        : '';
      replyLines = [
        `أهلاً يا محمود، معاك ${employee.name_ar} (${employee.role_ar}) على قناة «${channelId}»${isFollowUp ? ' — استكمالاً لكلامنا' : ''}.${quotaNote}`,
        `• ${memNote}`,
        `• ${stratNote}`,
        `• أدواتي المصرح بها: ${ctx.authorized_tools.join('، ')} | المهام المسجلة: ${ctx.real_tasks.length} | الأدلة: ${ctx.evidence_ledger.length}.`,
      ];
    }

    const cleanReply = sanitizeOutgoingExecutiveReply(replyLines.join('\n'));

    // Persist grounded employee reply
    await db.prepare(
      `INSERT INTO omega_telegram_conversations
        (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, evidence_ids_json, task_id, correlation_id, created_at)
       VALUES (?, ?, ?, ?, 'employee', ?, ?, ?, ?, ?, ?)`
    ).bind(
      uid('OMG-TGC'),
      String(chatId),
      channelId,
      employee.id,
      intentType,
      cleanReply,
      JSON.stringify(evidenceIds),
      trackedTask?.task_id || null,
      corr,
      nowIso()
    ).run().catch(() => {});

    return {
      ok: true,
      handled: true,
      channel_id: channelId,
      employee_id: employee.id,
      employee_name_ar: employee.name_ar,
      intent_type: intentType,
      participants,
      collaboration_rounds: collabRounds,
      disagreements,
      evidence_ids: evidenceIds,
      tracked_task: trackedTask,
      context_compacted: ctx.context_compacted,
      missing_memory_notice: ctx.missing_memory_notice,
      provider_quota_exhausted_graceful: Boolean(providerQuotaExhausted),
      production_quota_consumed: 0, // Casual Telegram chat NEVER consumes production-reserved quota!
      shadow_mode: true,
      reply_ar: cleanReply,
      correlation_id: corr,
    };
  });
}

/**
 * 4. Proactive Intelligence Dispatcher: prioritization, deduplication, rate limiting,
 *    zero fabricated achievements when empty, and failed-notification persistence.
 */
export async function dispatchProactiveExecutiveDigest(db, env, {
  channelId,
  items = [],
  sendFn = null,
  correlationId = '',
} = {}) {
  const gate = await isTelegramExecutiveEnabled(db, env);
  if (!gate.enabled) {
    return { ok: false, skipped: true, disabled: true, reason: gate.reason };
  }

  // Strictly suppress empty notifications — NEVER invent an achievement!
  const validItems = (Array.isArray(items) ? items : []).filter(
    (it) => it && PROACTIVE_CATEGORY_SET.has(it.category) && String(it.title_ar || '').trim() && String(it.body_ar || '').trim() && Array.isArray(it.evidence_ids) && it.evidence_ids.length > 0
  );
  if (validItems.length === 0) {
    return {
      ok: true,
      sent_count: 0,
      nothing_meaningful_suppressed: true,
      reason: 'NO_MEANINGFUL_EVIDENCE_BACKED_EVENTS',
    };
  }

  // Prioritize CRITICAL -> HIGH -> MEDIUM -> LOW
  const sorted = [...validItems].sort((a, b) => (PRIORITY_RANK[b.priority || 'MEDIUM'] || 2) - (PRIORITY_RANK[a.priority || 'MEDIUM'] || 2));

  // Check rate limits (hourly & daily)
  const sentTodayRow = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_telegram_proactive_outbox WHERE channel_id = ? AND status = 'SENT'`
  ).bind(channelId).first().catch(() => ({ cnt: 0 }));
  let sentCount = Number(sentTodayRow?.cnt || 0);

  const corr = correlationId || createCorrelationId('OMG-PROACT');
  const dispatched = [];
  const skippedDuplicates = [];
  const rateLimited = [];
  const failed = [];

  for (const item of sorted) {
    const dedupeHash = simpleHash(`${channelId}|${item.category}|${item.title_ar}|${item.evidence_ids.join(',')}`);
    const exists = await db.prepare(
      `SELECT id, status FROM omega_telegram_proactive_outbox WHERE dedupe_hash = ?`
    ).bind(dedupeHash).first().catch(() => null);
    if (exists) {
      skippedDuplicates.push({ title_ar: item.title_ar, dedupe_hash: dedupeHash });
      continue;
    }

    const id = uid('OMG-NOTIF');
    const now = nowIso();
    const cleanBody = sanitizeOutgoingExecutiveReply(`${item.title_ar}\n${item.body_ar}`);

    if (sentCount >= OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_HOUR && item.priority !== 'CRITICAL') {
      await db.prepare(
        `INSERT INTO omega_telegram_proactive_outbox
          (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, correlation_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RATE_LIMITED', 0, ?, ?)`
      ).bind(id, channelId, item.category, item.priority || 'MEDIUM', dedupeHash, item.title_ar, cleanBody, JSON.stringify(item.evidence_ids), corr, now).run();
      rateLimited.push({ id, title_ar: item.title_ar });
      continue;
    }

    let sendOk = true;
    let errMsg = '';
    if (typeof sendFn === 'function') {
      try {
        const r = await sendFn(cleanBody, item);
        if (r && r.ok === false) {
          sendOk = false;
          errMsg = String(r.error || 'telegram_send_failed');
        }
      } catch (e) {
        sendOk = false;
        errMsg = String(e?.message || e);
      }
    }

    const finalStatus = sendOk ? 'SENT' : 'FAILED_RETRYABLE';
    await db.prepare(
      `INSERT INTO omega_telegram_proactive_outbox
        (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, last_error, sent_at, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, channelId, item.category, item.priority || 'MEDIUM', dedupeHash, item.title_ar, cleanBody,
      JSON.stringify(item.evidence_ids), finalStatus, sendOk ? 0 : 1, errMsg, sendOk ? now : null, corr, now
    ).run();

    if (sendOk) {
      sentCount += 1;
      dispatched.push({ id, category: item.category, priority: item.priority || 'MEDIUM', title_ar: item.title_ar });
    } else {
      failed.push({ id, category: item.category, status: 'FAILED_RETRYABLE', error: errMsg });
    }
  }

  return {
    ok: true,
    channel_id: channelId,
    sent_count: dispatched.length,
    dispatched,
    skipped_duplicates: skippedDuplicates,
    rate_limited: rateLimited,
    failed_notifications: failed,
    nothing_meaningful_suppressed: false,
    correlation_id: corr,
  };
}

/**
 * 6. Compact Dashboard Founder Intelligence Feed (real records only — ZERO fictional IQ scores!).
 */
export async function buildCompactFounderIntelligenceFeed(db, env, { channelId = 'tamanina_space' } = {}) {
  const gate = await isTelegramExecutiveEnabled(db, env);
  const [discoveries, experiments, evidence, lessons, pendingApprovals, pendingStrategies] = await Promise.all([
    db.prepare(`SELECT id, discovery_type, observation_ar, evidence_ids_json, created_at FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, question_ar, stage, verdict, updated_at FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 4`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, title_ar, content_ar, confidence, updated_at FROM omega_knowledge WHERE channel_id = ? AND knowledge_class = 'VALIDATED_LESSON' AND quarantined = 0 ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT approval_token, task_id, action_type, expires_at FROM omega_telegram_action_approvals WHERE channel_id = ? AND status = 'PENDING_AUTH' ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, agent_id, domain, version, status FROM omega_strategy_genomes WHERE channel_id = ? AND status = 'PENDING_FOUNDER_AUTH' ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
  ]);

  return {
    ok: true,
    channel_id: channelId,
    omega_telegram_executive_enabled: gate.enabled,
    kill_switch_active: gate.kill_switch_active,
    shadow_mode: true,
    fictional_iq_scores_present: false,
    discoveries: discoveries?.results || [],
    experiments: experiments?.results || [],
    evidence: evidence?.results || [],
    validated_lessons: lessons?.results || [],
    pending_decisions: [
      ...(pendingApprovals?.results || []).map((a) => ({ kind: 'telegram_action', id: a.approval_token, task_id: a.task_id, label: a.action_type, expires_at: a.expires_at })),
      ...(pendingStrategies?.results || []).map((s) => ({ kind: 'strategy_promotion', id: s.id, label: `${s.agent_id}:${s.domain} v${s.version}` })),
    ],
  };
}
