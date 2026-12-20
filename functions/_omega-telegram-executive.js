/**
 * P2Media OMEGA — Phase 6: Telegram Executive Intelligence
 *
 * Upgrades the existing @P2mediabot WITHOUT creating a replacement bot and WITHOUT altering
 * existing commands, conversations, security, or production controls when disabled (default FALSE).
 *
 * Infrastructure (strictly fail-closed behind OMEGA_ENABLED && OMEGA_TELEGRAM_EXECUTIVE):
 * 1. Real Employee Conversations: grounds all 15 canonical employees (AGT-01..AGT-15) in real D1
 *    identity, role, individual memory, channel-isolated knowledge, approved strategy, validated skills,
 *    evidence ledger, authorized tools, and actual tasks/experiments. Natural Egyptian Arabic (no slash required).
 * 2. Conversational requests are passed to the provider with read-only authority.
 * 3. Existing task records retain their evidence and authorization checks.
 * 4. Proactive Intelligence: prioritized, deduplicated, rate-limited notifications across 7 real categories;
 *    suppresses empty notifications (never invents achievements); tracks failed delivery retries.
 * 5. Security & All 11 Edge Cases: unauthorized users, duplicate/out-of-order updates, concurrent requests,
 *    ambiguous employee/channel refs, context overflow, missing memory, forwarded prompt injection,
 *    provider quota exhaustion (casual chat NEVER consumes production-reserved quota!), interrupted responses,
 *    failed notifications, stale task authorization, zero secret or hidden-trace leakage, kill-switch fallback.
 * 6. Compact Dashboard Founder Intelligence Feed (real discoveries, experiments, evidence, lessons, pending decisions;
 *    explicitly ZERO fictional IQ scores).
 */

import { cairoNow, CREATOR_AGENTS_10, detectCrossChannelContamination, getExplicitlyAddressedEmployeeIds, uid } from './_creator-core.js';
import {
  createCorrelationId,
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

export const OMEGA_PHASE6_CONSTANTS = Object.freeze({
  MAX_CONTEXT_CHARS: 2400,
  MAX_COLLAB_PARTICIPANTS: CREATOR_AGENTS_10.length,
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
export const INSTITUTIONAL_REPORT_CATEGORIES = Object.freeze([
  'workday_report',
  'council_report',
  'studio_release_report',
  'report_delivery_alert',
]);
const PROACTIVE_CATEGORY_SET = new Set(PROACTIVE_CATEGORIES);
const INSTITUTIONAL_REPORT_CATEGORY_SET = new Set(INSTITUTIONAL_REPORT_CATEGORIES);
const MANDATORY_INSTITUTIONAL_REPORT_CATEGORIES = new Set([
  'workday_report',
  'council_report',
  'studio_release_report',
]);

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

// Read lazily because the registry also imports the task handlers in this module.
// Discovery is shared. Founder, paused-channel and kill-switch checks remain at invocation.
import { EXECUTIVE_TOOL_NAMES, EXECUTIVE_TOOL_REGISTRY } from './_omega-executive-tools.js';
export const EMPLOYEE_AUTHORIZED_TOOLS = Object.freeze(Object.defineProperties({},
  Object.fromEntries(CREATOR_AGENTS_10.map(({ id }) => [id, {
    enumerable: true, get: () => EXECUTIVE_TOOL_NAMES,
  }]))
));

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
  { id: 'AGT-16', patterns: [/يوسف/i, /youssef/i, /yousef/i, /yusuf/i, /\bagt-16\b/i] },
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
  return out.trim().slice(0, 24000);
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
  requirePersistedClaim = false,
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
  if (requirePersistedClaim && (!db || !Number.isSafeInteger(updateId) || updateId < 0)) {
    return { ok: false, status_code: 400, code: 'TELEGRAM_UPDATE_ID_REQUIRED' };
  }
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
    const claim = await db.prepare(
      `INSERT OR IGNORE INTO omega_telegram_updates (update_id, chat_id, message_ts, status, correlation_id, created_at)
       VALUES (?, ?, ?, 'PROCESSED', ?, ?)`
    ).bind(numUpd, cid, Number(messageTs || 0), correlationId || createCorrelationId('OMG-TG'), nowIso()).run();
    if (claim?.meta?.changes === 0) {
      return { ok: false, status_code: 200, duplicate: true, code: 'DUPLICATE_TELEGRAM_UPDATE_IGNORED', update_id: numUpd };
    }
    if (requirePersistedClaim && (claim?.success !== true || claim?.meta?.changes !== 1)) {
      return { ok: false, status_code: 503, code: 'TELEGRAM_UPDATE_CLAIM_UNVERIFIED' };
    }
  }

  return { ok: true, status_code: 200, founder_chat_id: cid };
}

/**
 * Resolve explicit employee mentions, follow-up thread continuity, and ambiguous references.
 */
export function resolveEmployeeAndChannelFromEgyptianText(text = '', { recentTurn = null, defaultChannelId = 'tamanina_space' } = {}) {
  const raw = String(text || '').trim();
  const isFollowUp = /^(?:طب|ليه|ازاي|إزاي|كمل|كمّل|اشرح|وضح|وضّح|وإيه|وايه|وبعدين|التفاصيل|قصدي|استنى|تصحيح)/i.test(raw);
  const addressed = getExplicitlyAddressedEmployeeIds(raw);
  const weakAliasesCanSelect = !isFollowUp || !AGENT_BY_ID.has(recentTurn?.employee_id);
  const matchedAgents = addressed.length
    ? addressed.map(id => AGENT_BY_ID.get(id))
    : weakAliasesCanSelect
      ? EMPLOYEE_NAME_ALIASES.filter(entry => entry.patterns.some(re => re.test(raw))).map(entry => AGENT_BY_ID.get(entry.id))
      : [];

  // Channel detection & ambiguity check
  const mentionsTamanina = /طم[أا]نين[ةه]|tamen94|tamanina/i.test(raw);
  const mentionsZozo = /زوزو|zozo/i.test(raw);
  const mentionsTech = /p2tech|قنا[ةه]\s+تيك/i.test(raw);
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

  const isCollective = /جمع\s*الموظفين|اجمعهم|اجتمع|مع\s*الفريق|فكروا\s*سوا|فكروا\s*في\s*فرصة|اكتشفتوها|شاور|استشير|اس[أا]ل|قبل\s*ما\s*ترد|اتشاوروا|راجعوا\s*سوا|ناقشوا\s*سوا|فكروا\s*مع\s*بعض/i.test(raw);
  if (matchedAgents.length > 1 && !isCollective) {
    return {
      ambiguous: true,
      ambiguity_type: 'EMPLOYEE',
      candidates: matchedAgents.map((a) => `${a.id}:${a.name_ar}`),
      disambiguation_ar: `ناديت أكتر من موظف (${matchedAgents.map((a) => a.name_ar).join(' و ')}) — تحب مين يرد الأول، ولا تحب أجمعهم في نقاش مشترك محدود؟`,
    };
  }

  // Follow-up detection ("كمّل", "ليه؟", "طب وإيه تاني", "اشرح أكتر") inherits prior employee + channel
  let targetAgent = (matchedAgents.length > 1 && isCollective)
    ? AGENT_BY_ID.get('AGT-10')
    : (matchedAgents[0] || null);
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
    evidenceLedger,
    realTasks,
    realExperiments,
    discoveries,
    recentHistory,
  ] = await Promise.all([
    db.prepare(`SELECT id, title_ar, lesson_ar, created_at FROM agent_memories WHERE channel_id = ? AND (agent_id = ? OR agent_id = 'FOUNDER') ORDER BY created_at DESC LIMIT 4`).bind(channelId, employee.id).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, knowledge_class, title_ar, content_ar, confidence, updated_at FROM omega_knowledge WHERE channel_id = ? AND quarantined = 0
      AND knowledge_class NOT IN ('INVALIDATED','VALIDATED_LESSON') AND source_deleted_at IS NULL
      AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))
      AND (scope_type='CHANNEL' OR (scope_type='EMPLOYEE' AND scope_id=?))
      ORDER BY updated_at DESC LIMIT 5`).bind(channelId,employee.id).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? AND source_type NOT IN ('champion_vs_challenger_simulation') ORDER BY created_at DESC LIMIT 5`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, task_type, status, correlation_id, updated_at FROM omega_tasks WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 4`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, question_ar, verdict, stage, limitations_ar FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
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
    authorized_tools: EMPLOYEE_AUTHORIZED_TOOLS[employee.id].filter(name =>
      Number(chMeta?.auto_pilot_enabled) === 1 || EXECUTIVE_TOOL_REGISTRY[name].allowed_on_paused),
    individual_memory: cleanPersonalMem,
    channel_knowledge: cleanKnowledge,
    approved_strategies: [], // Archived labels are not independent approval evidence.
    validated_skills: [], // Standalone specs are proposals, not verified executable skills.
    evidence_ledger: (evidenceLedger?.results || []).slice(0, 5),
    real_tasks: (realTasks?.results || []).slice(0, 4),
    real_experiments: (realExperiments?.results || []).slice(0, 3),
    champion_challenger_runs: [], // Historical simulations are not observed test results.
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
      `SELECT employee_id, channel_id, message_text FROM omega_telegram_conversations WHERE chat_id = ? AND sender_role = 'employee' ORDER BY created_at DESC, rowid DESC LIMIT 1`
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

    const { employee, channel_id: channelId } = routed;
    if (!simulateInterrupted) {
      await db.prepare(
        `INSERT INTO omega_telegram_conversations
         (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
         VALUES (?, ?, ?, ?, 'founder', 'incoming', ?, ?, ?)`
      ).bind(uid('OMG-TGC'), String(chatId), channelId, employee.id, safeText, corr, nowIso()).run().catch(() => {});
      return {
        ok: true,
        handled: false,
        requires_llm_reasoning: true,
        employee_id: employee.id,
        channel_id: channelId,
        user_text: safeText,
        correlation_id: corr,
      };
    }

    // Interrupted response recovery checkpoint (Edge Case #9)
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

  // Check rate limits (hourly AND daily windows — never lifetime cumulative!)
  const [sentHourRow, sentDayRow] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'SENT' AND datetime(sent_at) >= datetime('now', '-1 hour')`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'SENT' AND datetime(sent_at) >= datetime('now', '-24 hours')`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
  ]);
  let sentHourCount = Number(sentHourRow?.cnt || 0);
  let sentDayCount = Number(sentDayRow?.cnt || 0);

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
    const cleanBody = sanitizeOutgoingExecutiveReply(`${item.title_ar}\n${item.body_ar}`)
      .replace(/[*`]+/g, '')
      .replace(/\b(?:Commit\s+SHA|js_tests\s*=\s*\S+|py_tests\s*=\s*\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204)\b/gi, '')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if ((sentHourCount >= OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_HOUR || sentDayCount >= OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_DAY) && item.priority !== 'CRITICAL') {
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
    let telegramMessageId = null;
    if (typeof sendFn === 'function') {
      try {
        const r = await sendFn(cleanBody, item);
        telegramMessageId = r?.message_id ?? r?.result?.message_id ?? null;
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
      sentHourCount += 1;
      sentDayCount += 1;
      dispatched.push({
        id,
        category: item.category,
        priority: item.priority || 'MEDIUM',
        title_ar: item.title_ar,
        telegram_message_id: telegramMessageId,
      });
      await writeOmegaAuditLog(db, {
        actor: item.actor_employee_id || 'AGT-10',
        action: 'PROACTIVE_TELEGRAM_SENT',
        channelId,
        correlationId: corr,
        outcome: 'OK',
        detail: {
          notification_id: id,
          category: item.category,
          priority: item.priority || 'MEDIUM',
          telegram_message_id: telegramMessageId,
          evidence_ids: item.evidence_ids,
        },
      }).catch(() => {});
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
 * P0-6 — Retry recovery for `FAILED_RETRYABLE` rows in `omega_telegram_proactive_outbox`
 * without duplicating already-SENT notifications or exceeding hourly/daily limits.
 */
export async function retryFailedProactiveOutbox(db, env, {
  channelId = 'tamanina_space',
  sendFn = null,
  maxItems = 2,
  maxRetryCount = 3,
} = {}) {
  const gate = await isTelegramExecutiveEnabled(db, env);
  if (!gate.enabled || typeof sendFn !== 'function') {
    return { ok: false, skipped: true, reason: !gate.enabled ? gate.reason : 'SEND_FN_REQUIRED', recovered: [] };
  }
  const limit = Math.max(1, Math.min(5, Number(maxItems || 2)));
  const [sentHourRow, sentDayRow, retryRowsRes] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'SENT' AND datetime(sent_at) >= datetime('now', '-1 hour')`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'SENT' AND datetime(sent_at) >= datetime('now', '-24 hours')`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT id, category, priority, status, title_ar, body_ar, evidence_ids_json, retry_count, correlation_id
         FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'FAILED_RETRYABLE' AND retry_count < ?
        ORDER BY created_at ASC LIMIT ?`
    ).bind(channelId, maxRetryCount, limit).all().catch(() => ({ results: [] })),
  ]);
  let sentHourCount = Number(sentHourRow?.cnt || 0);
  let sentDayCount = Number(sentDayRow?.cnt || 0);
  const queue = [...(retryRowsRes?.results || [])];
  if (queue.length < limit && sentHourCount < OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_HOUR && sentDayCount < OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_DAY) {
    const capRoom = Math.min(
      limit - queue.length,
      OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_HOUR - sentHourCount,
      OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_DAY - sentDayCount,
    );
    const rateRowsRes = await db.prepare(
      `SELECT id, category, priority, status, title_ar, body_ar, evidence_ids_json, retry_count, correlation_id
         FROM omega_telegram_proactive_outbox
        WHERE channel_id = ? AND status = 'RATE_LIMITED' AND retry_count < ?
          AND datetime(created_at) >= datetime('now', '-72 hours')
        ORDER BY CASE priority WHEN 'CRITICAL' THEN 4 WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END DESC, created_at ASC
        LIMIT ?`
    ).bind(channelId, maxRetryCount, Math.max(1, capRoom)).all().catch(() => ({ results: [] }));
    queue.push(...(rateRowsRes?.results || []));
  }

  const recovered = [];
  const stillFailed = [];
  for (const row of queue) {
    if (row.status === 'RATE_LIMITED' && row.priority !== 'CRITICAL'
        && (sentHourCount >= OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_HOUR || sentDayCount >= OMEGA_PHASE6_CONSTANTS.MAX_PROACTIVE_PER_DAY)) {
      continue;
    }
    const cleanText = String(row.body_ar || `${row.title_ar || ''}`)
      .replace(/[*`]+/g, '')
      .replace(/\b(?:Commit\s+SHA|js_tests\s*=\s*\S+|py_tests\s*=\s*\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204)\b/gi, '')
      .trim();
    let sendOk = true;
    let errMsg = '';
    let telegramMessageId = null;
    let sendResp = null;
    let isAmbiguousTransport = false;
    try {
      sendResp = await sendFn(cleanText, row);
      telegramMessageId = sendResp?.message_id ?? sendResp?.result?.message_id ?? null;
      if (sendResp && sendResp.ok === false) {
        sendOk = false;
        errMsg = String(sendResp.code || sendResp.error || 'telegram_retry_failed');
        isAmbiguousTransport = sendResp.retry_safe === false;
      }
    } catch (e) {
      sendOk = false;
      errMsg = String(e?.message || e);
      isAmbiguousTransport = true;
    }
    const now = nowIso();
    if (sendOk) {
      const prevEv = (() => { try { return JSON.parse(row.evidence_ids_json || '[]'); } catch { return []; } })();
      const nextEv = telegramMessageId ? [...new Set([...(Array.isArray(prevEv) ? prevEv : []), `tg_msg:${telegramMessageId}`])] : prevEv;
      await db.prepare(
        `UPDATE omega_telegram_proactive_outbox SET status = 'SENT', sent_at = ?, last_error = '', evidence_ids_json = ?, retry_count = retry_count + 1 WHERE id = ?`
      ).bind(now, JSON.stringify(nextEv), row.id).run().catch(() => {});
      await writeOmegaAuditLog(db, {
        actor: 'proactive_outbox_recovery',
        action: 'PROACTIVE_TELEGRAM_RETRY_SENT',
        channelId,
        correlationId: row.correlation_id || createCorrelationId('OMG-PROACT-RET'),
        outcome: 'OK',
        detail: { notification_id: row.id, category: row.category, telegram_message_id: telegramMessageId },
      }).catch(() => {});
      recovered.push({ id: row.id, category: row.category, telegram_message_id: telegramMessageId, from_status: row.status });
      sentHourCount += 1;
      sentDayCount += 1;
    } else if (isAmbiguousTransport) {
      await db.prepare(
        `UPDATE omega_telegram_proactive_outbox SET status = 'DELIVERY_UNCONFIRMED', retry_count = retry_count + 1, last_error = ? WHERE id = ?`
      ).bind(errMsg.slice(0, 240), row.id).run().catch(() => {});
      stillFailed.push({ id: row.id, status: 'DELIVERY_UNCONFIRMED', retry_safe: false, error: errMsg.slice(0, 140) });
    } else {
      await db.prepare(
        `UPDATE omega_telegram_proactive_outbox SET retry_count = retry_count + 1, last_error = ? WHERE id = ?`
      ).bind(errMsg.slice(0, 240), row.id).run().catch(() => {});
      stillFailed.push({ id: row.id, status: 'FAILED_RETRYABLE', retry_safe: true, error: errMsg.slice(0, 140) });
    }
  }
  return { ok: true, recovered_count: recovered.length, recovered, still_failed: stillFailed };
}

/**
 * Durable Institutional Report Delivery via `omega_telegram_proactive_outbox`:
 * - Single source of truth for workday_report, council_report, studio_release_report & report_delivery_alert.
 * - Deterministic `dedupe_hash` prevents duplicate sends across workflow restarts, heartbeats, and manual recoveries.
 * - Preserves full multi-chunk Arabic reports (never truncating to 900 chars) and persists `tg_msg:<id>` receipts.
 * - Fail-closed on ambiguous transport (`retry_safe: false` -> `DELIVERY_UNCONFIRMED`; never blindly replays).
 * - Safely retries `FAILED_RETRYABLE` rows in-place (up to `maxRetryCount`) with zero duplicate outbox rows.
 */
export async function deliverInstitutionalTelegramReport(db, env, {
  channelId = 'tamanina_space',
  category = 'workday_report',
  reportKey = '',
  titleAr = '',
  bodyAr = '',
  evidenceIds = [],
  priority = 'CRITICAL',
  actorEmployeeId = 'AGT-10',
  correlationId = '',
  sendFn = null,
  maxRetryCount = 3,
} = {}) {
  if (!db) return { ok: false, delivered: false, status: 'DB_UNAVAILABLE' };
  const ctrl = await getOmegaControlState(db).catch(() => null);
  if (ctrl && Number(ctrl.kill_switch_active) === 1) {
    return { ok: false, delivered: false, skipped: true, status: 'OMEGA_KILL_SWITCH_ACTIVE' };
  }
  if (!PROACTIVE_CATEGORY_SET.has(category) && !INSTITUTIONAL_REPORT_CATEGORY_SET.has(category)) {
    return { ok: false, delivered: false, status: 'INVALID_REPORT_CATEGORY' };
  }
  const cleanTitle = String(titleAr || '').replace(/[*`]+/g, '').trim().slice(0, 180);
  const cleanRawBody = sanitizeOutgoingExecutiveReply(String(bodyAr || ''))
    .replace(/[*`]+/g, '')
    .replace(/\b(?:Commit\s+SHA|js_tests\s*=\s*\S+|py_tests\s*=\s*\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204)\b/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!cleanTitle || !cleanRawBody) {
    return { ok: false, delivered: false, status: 'EMPTY_REPORT_BODY' };
  }
  const evList = Array.isArray(evidenceIds) && evidenceIds.length ? [...new Set(evidenceIds.map((e) => String(e || '').trim()).filter(Boolean))] : [reportKey || category];
  const canonicalKey = String(reportKey || `${channelId}|${category}|${cleanTitle}|${evList.join(',')}`).trim();
  const dedupeHash = simpleHash(canonicalKey);
  const corr = correlationId || createCorrelationId('OMG-RPT');
  const fullText = cleanRawBody.startsWith(cleanTitle) ? cleanRawBody : `${cleanTitle}\n${cleanRawBody}`;

  const existing = await db.prepare(
    `SELECT id, status, retry_count, sent_at, evidence_ids_json, last_error
       FROM omega_telegram_proactive_outbox
      WHERE dedupe_hash = ? LIMIT 1`
  ).bind(dedupeHash).first().catch(() => null);

  if (existing?.status === 'SENT') {
    const prevEv = (() => { try { return JSON.parse(existing.evidence_ids_json || '[]'); } catch { return []; } })();
    const msgRef = Array.isArray(prevEv) ? prevEv.find((x) => typeof x === 'string' && x.startsWith('tg_msg:')) : null;
    return {
      ok: true,
      delivered: true,
      deduplicated: true,
      outbox_id: existing.id,
      status: 'SENT',
      sent_at: existing.sent_at || null,
      telegram_message_id: msgRef ? Number(msgRef.slice(7)) : null,
      dedupe_hash: dedupeHash,
    };
  }
  if (existing?.status === 'DELIVERY_UNCONFIRMED') {
    return {
      ok: false,
      delivered: false,
      deduplicated: true,
      retry_safe: false,
      outbox_id: existing.id,
      status: 'DELIVERY_UNCONFIRMED',
      last_error: existing.last_error || 'TELEGRAM_TRANSPORT_UNCONFIRMED',
      dedupe_hash: dedupeHash,
    };
  }
  if (existing && Number(existing.retry_count || 0) >= maxRetryCount) {
    return {
      ok: false,
      delivered: false,
      outbox_id: existing.id,
      status: 'RETRY_EXHAUSTED',
      retry_count: Number(existing.retry_count || 0),
      last_error: existing.last_error || '',
      dedupe_hash: dedupeHash,
    };
  }

  let effectiveSendFn = typeof sendFn === 'function' ? sendFn : null;
  if (!effectiveSendFn) {
    const { sendPrivateFounderAcceptanceReport } = await import('./_omega-telegram-acceptance-report.js');
    effectiveSendFn = (text) => sendPrivateFounderAcceptanceReport(env, text, { useMarkdown: false });
  }

  let sendResult = null;
  let sendOk = false;
  let retrySafe = true;
  let errMsg = '';
  let telegramMessageId = null;
  let messageIds = [];
  try {
    sendResult = await effectiveSendFn(fullText, { channelId, category, priority, title_ar: cleanTitle, evidence_ids: evList });
    telegramMessageId = sendResult?.message_id ?? sendResult?.result?.message_id ?? null;
    if (Array.isArray(sendResult?.message_ids)) messageIds = sendResult.message_ids;
    else if (telegramMessageId) messageIds = [telegramMessageId];
    if (sendResult?.ok === true && Number.isSafeInteger(Number(telegramMessageId)) && Number(telegramMessageId) > 0) {
      sendOk = true;
    } else {
      sendOk = false;
      errMsg = String(sendResult?.code || sendResult?.error || 'TELEGRAM_DELIVERY_UNVERIFIED');
      // Only HTTP 429/5xx or explicit missing config before sending is retry-safe;
      // ambiguous transport timeout or partial multi-chunk delivery must NEVER be blindly replayed.
      const httpSt = Number(sendResult?.provider_http_status || 0);
      const chunksSent = Number(sendResult?.chunks_sent || 0);
      const preSendConfigErr = errMsg === 'PRIVATE_FOUNDER_TELEGRAM_NOT_CONFIGURED' || errMsg === 'INVALID_REPORT_TEXT';
      const retryableHttp = errMsg === 'TELEGRAM_PROVIDER_REJECTED' && chunksSent === 0 && (httpSt === 429 || httpSt >= 500 || httpSt === 0);
      retrySafe = sendResult?.retry_safe === true || (sendResult?.retry_safe !== false && chunksSent === 0) || preSendConfigErr || retryableHttp;
    }
  } catch (e) {
    sendOk = false;
    errMsg = String(e?.message || e).slice(0, 220);
    retrySafe = false; // Unknown transport exception -> fail closed (DELIVERY_UNCONFIRMED)
  }

  const now = nowIso();
  const finalStatus = sendOk ? 'SENT' : (retrySafe ? 'FAILED_RETRYABLE' : 'DELIVERY_UNCONFIRMED');
  const receiptTags = messageIds.map((m) => `tg_msg:${m}`);
  const mergedEvidence = [...new Set([...evList, ...receiptTags])];
  const outboxId = existing?.id || uid('OMG-NOTIF');

  if (existing?.id) {
    await db.prepare(
      `UPDATE omega_telegram_proactive_outbox
          SET body_ar = ?, evidence_ids_json = ?, status = ?, retry_count = retry_count + 1,
              last_error = ?, sent_at = COALESCE(?, sent_at)
        WHERE id = ?`
    ).bind(
      fullText,
      JSON.stringify(mergedEvidence),
      finalStatus,
      sendOk ? '' : errMsg.slice(0, 240),
      sendOk ? now : null,
      outboxId,
    ).run().catch(() => {});
  } else {
    await db.prepare(
      `INSERT INTO omega_telegram_proactive_outbox
        (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, last_error, sent_at, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      outboxId,
      channelId,
      category,
      (MANDATORY_INSTITUTIONAL_REPORT_CATEGORIES.has(category) && !['MEDIUM', 'LOW'].includes(String(priority || '').toUpperCase()))
        ? 'CRITICAL'
        : (priority || 'HIGH'),
      dedupeHash,
      cleanTitle,
      fullText,
      JSON.stringify(mergedEvidence),
      finalStatus,
      sendOk ? 0 : 1,
      sendOk ? '' : errMsg.slice(0, 240),
      sendOk ? now : null,
      corr,
      now,
    ).run().catch(() => {});
  }

  await writeOmegaAuditLog(db, {
    actor: String(actorEmployeeId || 'AGT-10'),
    action: sendOk ? 'INSTITUTIONAL_REPORT_DELIVERED' : 'INSTITUTIONAL_REPORT_DELIVERY_FAILED',
    channelId,
    correlationId: corr,
    outcome: sendOk ? 'OK' : 'ERROR',
    detail: {
      outbox_id: outboxId,
      category,
      dedupe_hash: dedupeHash,
      status: finalStatus,
      retry_safe: retrySafe,
      telegram_message_id: telegramMessageId,
      message_ids: messageIds,
      error: sendOk ? null : errMsg.slice(0, 200),
      evidence_ids: evList,
    },
  }).catch(() => {});

  return {
    ok: sendOk,
    delivered: sendOk,
    deduplicated: false,
    outbox_id: outboxId,
    status: finalStatus,
    retry_safe: retrySafe,
    telegram_message_id: telegramMessageId,
    message_ids: messageIds,
    dedupe_hash: dedupeHash,
    ...(sendOk ? { sent_at: now } : { error: errMsg.slice(0, 200) }),
  };
}

/**
 * 6. Compact Dashboard Founder Intelligence Feed (real records only — ZERO fictional IQ scores!).
 */
export async function buildCompactFounderIntelligenceFeed(db, env, { channelId = 'tamanina_space' } = {}) {
  // Defer loading the orchestrator: its shadow observer already imports
  // this module's reply sanitizer. Reporting must not initialize D1 state.
  const { getOmegaActivationState } = await import('./_omega-live-orchestrator.js');
  const [ctrl, activation] = await Promise.all([
    db.prepare("SELECT omega_enabled, kill_switch_active FROM omega_control_state WHERE id = 'global'").first().catch(() => null),
    getOmegaActivationState(db, env, { readOnly: true }).catch(() => null),
  ]);
  const controlOn = Number(ctrl?.omega_enabled) === 1;
  const killSwitchActive = Number(ctrl?.kill_switch_active) === 1 || activation?.kill_switch_active === true;
  const featureOn = Boolean(ctrl && isOmegaFeatureEnabled(env, 'OMEGA_ENABLED', { killSwitchActive }));
  const executiveOn = Boolean(controlOn && featureOn && activation?.governance_state_readable
    && isOmegaFeatureEnabled(env, 'OMEGA_TELEGRAM_EXECUTIVE', { killSwitchActive }));
  const effectiveOperatingMode = controlOn && featureOn && activation?.governance_state_readable
    ? activation.operating_mode : 'DISABLED';
  const governanceBlock = killSwitchActive ? 'KILL_SWITCH_ACTIVE' : !ctrl || !activation?.governance_state_readable
    ? 'GOVERNANCE_STATE_UNAVAILABLE' : !controlOn ? 'OMEGA_CONTROL_DISABLED' : !featureOn
      ? 'OMEGA_FEATURE_DISABLED' : activation.governance_block;
  const [discoveries, experiments, evidence, lessons, pendingApprovals, pendingStrategies] = await Promise.all([
    db.prepare(`SELECT id, discovery_type, observation_ar, evidence_ids_json, created_at FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, question_ar, stage, verdict, updated_at FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? AND source_type NOT IN ('champion_vs_challenger_simulation') ORDER BY created_at DESC LIMIT 4`).bind(channelId).all().catch(() => ({ results: [] })),
    Promise.resolve({ results: [] }), // No independently validated lesson producer is connected.
    db.prepare(`SELECT approval_token, task_id, action_type, expires_at FROM omega_telegram_action_approvals WHERE channel_id = ? AND status = 'PENDING_AUTH' ORDER BY created_at DESC LIMIT 3`).bind(channelId).all().catch(() => ({ results: [] })),
    Promise.resolve({ results: [] }), // Legacy status does not qualify a challenger for founder approval.
  ]);

  return {
    ok: true,
    channel_id: channelId,
    omega_telegram_executive_enabled: executiveOn,
    kill_switch_active: killSwitchActive,
    shadow_mode: effectiveOperatingMode === 'SHADOW',
    effective_operating_mode: effectiveOperatingMode,
    stored_operating_mode: activation?.stored_mode || null,
    omega_control_enabled: controlOn,
    omega_feature_enabled: featureOn,
    governance_block: governanceBlock,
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
