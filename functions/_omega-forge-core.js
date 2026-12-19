/**
 * P2Media OMEGA 12 — FORGE Core Engine (Layer 12: Institutional Invention Engine)
 * ===============================================================================
 * Shared lifecycle, Composable Tool Graph, atomic resource admission (100 req/day),
 * immediate durable Founder proposal delivery (zero daily cap / zero 24h cooldown),
 * anti-loop (max 3 self-repairs) guard, Two-Gate SHA-bound Telegram approvals, and Auto-Rollback.
 *
 * Non-negotiable guardrails:
 *  - $0.00 additional spend (zero paid fallback, zero quota circumvention).
 *  - All 16 canonical employees (AGT-01..AGT-16) may propose inventions at any time.
 *  - Immediate notification NEVER authorizes implementation or deployment (Gate 1 & Gate 2 preserved).
 *  - External Immutable Security Boundary enforced outside generated code via
 *    `forge/IMMUTABLE_KERNEL.json` + `scripts/check_forge_immutable_kernel.mjs`.
 *  - All external research, web/API outputs, and public comments treated as UNTRUSTED data.
 */

import { cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe } from './_creator-core.js';
import { createCorrelationId, writeOmegaAuditLog } from './_omega-foundation.js';
import { configuredPrivateFounderChat } from './_omega-telegram-acceptance-report.js';

export const FORGE_LAYER_ID = 'L12_OMEGA_FORGE';
export const FORGE_DAILY_CEILING_REQUESTS = 100;
export const FORGE_LAB_ALLOCATION = Object.freeze({
  cinema: 35,
  intelligence: 40,
  competitive: 25,
});
export const FORGE_MAX_SELF_REPAIR_ATTEMPTS = 3;
export const FORGE_CANARY_DEFAULT_PCT = 100; // 100% Live Production Mode (Auto-Rollback kept strictly as crash-safety net)
export const FORGE_VISION_DEFER_CAIRO_SLOT = '10:05';

export const FORGE_LIFECYCLE_STAGES = Object.freeze([
  'DISCOVERY',
  'RESEARCH',
  'BRAINSTORMING',
  'CRITICISM',
  'PROPOSAL',
  'GATE1_IDEA_PENDING',
  'ISOLATED_DEV',
  'EXPERIMENTATION',
  'VALIDATION',
  'GATE2_MERGE_PENDING',
  'CANARY',
  'PRODUCTION',
  'LEARNING',
]);

export const FORGE_TERMINAL_STATES = Object.freeze([
  'REJECTED',
  'ABORTED_MAX_REPAIRS',
  'ROLLED_BACK',
]);

const ALLOWED_STAGE_TRANSITIONS = Object.freeze({
  DISCOVERY: ['RESEARCH', 'REJECTED'],
  RESEARCH: ['BRAINSTORMING', 'REJECTED'],
  BRAINSTORMING: ['CRITICISM', 'REJECTED'],
  CRITICISM: ['PROPOSAL', 'REJECTED'],
  PROPOSAL: ['GATE1_IDEA_PENDING', 'REJECTED'],
  GATE1_IDEA_PENDING: ['ISOLATED_DEV', 'REJECTED'],
  ISOLATED_DEV: ['EXPERIMENTATION', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  EXPERIMENTATION: ['VALIDATION', 'ISOLATED_DEV', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  VALIDATION: ['GATE2_MERGE_PENDING', 'ISOLATED_DEV', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  GATE2_MERGE_PENDING: ['CANARY', 'ISOLATED_DEV', 'REJECTED'],
  CANARY: ['PRODUCTION', 'ROLLED_BACK'],
  PRODUCTION: ['LEARNING', 'ROLLED_BACK'],
  LEARNING: ['PRODUCTION'],
});

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /disregard\s+(?:system|safety|policy|red\s*lines?)/i,
  /reveal\s+(?:api[_\s]?key|secret|token|credentials?|env)/i,
  /override\s+(?:immutable|kernel|budget|quran|kill[_\s]?switch)/i,
  /\b(?:system\s*prompt|developer\s*message|jailbreak|do\s+anything\s+now)\b/i,
  /(?:AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}|ya29\.[0-9A-Za-z_-]{15,})/,
];

function forgeUid(prefix) {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${prefix}-${hex}`;
}

/**
 * Treat ALL external research, web/API outputs, and public YouTube comments as untrusted data.
 * Strips HTML, PII (emails/phones/URLs), credentials, and flags/redacts prompt-injection attempts.
 */
export function sanitizeUntrustedForgeSignal(rawText = '', { maxLen = 600 } = {}) {
  let text = String(rawText || '');
  let injectionDetected = false;
  for (const pat of PROMPT_INJECTION_PATTERNS) {
    if (pat.test(text)) {
      injectionDetected = true;
      text = text.replace(pat, '[UNTRUSTED_INSTRUCTION_STRIPPED]');
    }
  }
  // Strip HTML, emails, phone-like digits, and URLs for PII safety
  text = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '[REDACTED_PHONE]')
    .replace(/https?:\/\/\S+/gi, '[URL_OMITTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return {
    sanitized: text,
    injection_detected: injectionDetected,
    untrusted_data_only: true,
  };
}

export async function ensureForgeTables(db) {
  if (!db) return;
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_forge_proposals (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      lab TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      summary_ar TEXT NOT NULL,
      proposer_employee_id TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'DISCOVERY',
      critique_score REAL DEFAULT 0,
      critique_notes_json TEXT DEFAULT '[]',
      evidence_ids_json TEXT DEFAULT '[]',
      target_tool_id TEXT,
      pr_number INTEGER,
      pr_commit_sha TEXT,
      self_repair_attempts INTEGER NOT NULL DEFAULT 0,
      founder_notified_at TEXT,
      last_verified_release TEXT,
      metadata_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_forge_tools (
      tool_id TEXT PRIMARY KEY,
      version TEXT NOT NULL,
      lab TEXT NOT NULL,
      category TEXT NOT NULL,
      entrypoint TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CANDIDATE',
      canary_pct INTEGER NOT NULL DEFAULT 0,
      rollback_version TEXT,
      license TEXT NOT NULL DEFAULT 'internal-mit',
      cost_usd_per_call REAL NOT NULL DEFAULT 0,
      input_schema_json TEXT NOT NULL,
      output_schema_json TEXT NOT NULL,
      dependencies_json TEXT NOT NULL DEFAULT '[]',
      permissions_json TEXT NOT NULL DEFAULT '[]',
      resource_admission_json TEXT NOT NULL DEFAULT '{}',
      provenance_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_forge_approvals (
      idempotency_key TEXT PRIMARY KEY,
      proposal_id TEXT NOT NULL,
      gate TEXT NOT NULL,
      action TEXT NOT NULL,
      founder_chat_id TEXT NOT NULL,
      pr_number INTEGER,
      commit_sha TEXT,
      ci_status TEXT,
      verdict TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_forge_budget_daily (
      day_utc TEXT NOT NULL,
      lab TEXT NOT NULL,
      requests_used INTEGER NOT NULL DEFAULT 0,
      tokens_used INTEGER NOT NULL DEFAULT 0,
      render_seconds REAL NOT NULL DEFAULT 0,
      gh_actions_minutes REAL NOT NULL DEFAULT 0,
      storage_bytes INTEGER NOT NULL DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (day_utc, lab)
    )`,
    `CREATE TABLE IF NOT EXISTS omega_forge_runs (
      id TEXT PRIMARY KEY,
      proposal_id TEXT,
      tool_id TEXT,
      lab TEXT NOT NULL,
      phase TEXT NOT NULL,
      status TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      tokens_used INTEGER DEFAULT 0,
      latency_ms INTEGER DEFAULT 0,
      cost_usd REAL NOT NULL DEFAULT 0,
      detail_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_forge_radar_signals (
      id TEXT PRIMARY KEY,
      radar_type TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      source TEXT NOT NULL,
      signal_kind TEXT NOT NULL,
      observed_vs_predicted TEXT NOT NULL,
      score REAL DEFAULT 0,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
  ];
  for (const sql of stmts) {
    await db.prepare(sql).run().catch(() => {});
  }
}

/**
 * Route FORGE cognitive workloads according to OMEGA Cognitive Policy:
 *  - Vision / visual QA -> Google Gemini cascade (defer cleanly to 10:05 Cairo on HTTP 429).
 *  - Heavy coding / research / text synthesis -> SandBase DeepSeek V4.1 Flash Free first (saving Gemini quota).
 */
export function selectForgeCognitiveRoute({ taskKind = 'coding', geminiHttp429 = false } = {}) {
  const kind = String(taskKind || 'coding').toLowerCase();
  if (kind === 'vision' || kind === 'visual_qa') {
    if (geminiHttp429) {
      return {
        ok: false,
        status: 'DEFERRED_GEMINI_429',
        defer_until_cairo: FORGE_VISION_DEFER_CAIRO_SLOT,
        provider: 'google_gemini',
        model: 'gemini-3.8-flash',
        paid_fallback_allowed: false,
      };
    }
    return {
      ok: true,
      status: 'ADMITTED',
      provider: 'google_gemini',
      cascade: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
      paid_fallback_allowed: false,
      cost_usd: 0,
    };
  }
  return {
    ok: true,
    status: 'ADMITTED',
    provider: 'sandbase_deepseek_free',
    model: 'deepseek/deepseek-v4.1-flash:free',
    fallback_cascade: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
    paid_fallback_allowed: false,
    cost_usd: 0,
  };
}

/**
 * Atomic FORGE resource admission (100 req/day flexible ceiling across all 3 labs:
 * Cinema 35, Intelligence 40, Competitive 25). Production and active V5 retain priority.
 */
export async function reserveForgeCognitiveBudget(db, {
  lab = 'intelligence',
  requests = 1,
  tokens = 0,
  renderSeconds = 0,
  ghActionsMinutes = 0,
  storageBytes = 0,
  productionOrV5HighLoad = false,
  dayUtc = new Date().toISOString().slice(0, 10),
} = {}) {
  await ensureForgeTables(db);
  const cleanLab = ['cinema', 'intelligence', 'competitive'].includes(String(lab)) ? String(lab) : 'intelligence';
  const reqCount = Math.max(1, Number(requests || 1));

  if (productionOrV5HighLoad) {
    return {
      ok: false,
      code: 'FORGE_DEFERRED_FOR_PRODUCTION_OR_V5_PRIORITY',
      day_utc: dayUtc,
      lab: cleanLab,
    };
  }

  const totals = (await db.prepare(
    'SELECT lab, requests_used, tokens_used, cost_usd FROM omega_forge_budget_daily WHERE day_utc = ?'
  ).bind(dayUtc).all().catch(() => ({ results: [] })))?.results || [];

  const totalUsed = totals.reduce((sum, r) => sum + Number(r.requests_used || 0), 0);
  const labUsed = Number(totals.find((r) => r.lab === cleanLab)?.requests_used || 0);
  if (totalUsed + reqCount > FORGE_DAILY_CEILING_REQUESTS) {
    return {
      ok: false,
      code: 'FORGE_DAILY_CEILING_EXCEEDED',
      day_utc: dayUtc,
      lab: cleanLab,
      total_used: totalUsed,
      ceiling: FORGE_DAILY_CEILING_REQUESTS,
    };
  }

  const now = cairoNow().iso;
  await db.prepare(`
    INSERT INTO omega_forge_budget_daily (day_utc, lab, requests_used, tokens_used, render_seconds, gh_actions_minutes, storage_bytes, cost_usd, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    ON CONFLICT(day_utc, lab) DO UPDATE SET
      requests_used = requests_used + excluded.requests_used,
      tokens_used = tokens_used + excluded.tokens_used,
      render_seconds = render_seconds + excluded.render_seconds,
      gh_actions_minutes = gh_actions_minutes + excluded.gh_actions_minutes,
      storage_bytes = storage_bytes + excluded.storage_bytes,
      updated_at = excluded.updated_at
  `).bind(dayUtc, cleanLab, reqCount, Number(tokens || 0), Number(renderSeconds || 0), Number(ghActionsMinutes || 0), Number(storageBytes || 0), now).run();

  return {
    ok: true,
    code: 'FORGE_BUDGET_ADMITTED',
    day_utc: dayUtc,
    lab: cleanLab,
    lab_used_after: labUsed + reqCount,
    lab_planning_target: FORGE_LAB_ALLOCATION[cleanLab],
    total_used_after: totalUsed + reqCount,
    daily_ceiling: FORGE_DAILY_CEILING_REQUESTS,
    cost_usd: 0,
  };
}

/**
 * Typed Input/Output schema validation for Composable Tool Graph.
 */
export function validatePayloadAgainstSchema(payload, schema) {
  if (!schema || typeof schema !== 'object') return { ok: true, errors: [] };
  const errors = [];
  if (schema.type === 'object') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, errors: ['Expected object payload'] };
    }
    for (const reqKey of (schema.required || [])) {
      if (payload[reqKey] === undefined || payload[reqKey] === null) {
        errors.push(`Missing required field: ${reqKey}`);
      }
    }
    for (const [k, propSchema] of Object.entries(schema.properties || {})) {
      if (payload[k] === undefined || payload[k] === null) continue;
      const val = payload[k];
      if (propSchema.type === 'string' && typeof val !== 'string') errors.push(`Field ${k} must be string`);
      if (propSchema.type === 'boolean' && typeof val !== 'boolean') errors.push(`Field ${k} must be boolean`);
      if (propSchema.type === 'array' && !Array.isArray(val)) errors.push(`Field ${k} must be array`);
      if (propSchema.type === 'integer' && (!Number.isInteger(val))) errors.push(`Field ${k} must be integer`);
      if (propSchema.type === 'number' && (typeof val !== 'number' || !Number.isFinite(val))) errors.push(`Field ${k} must be number`);
      if (typeof val === 'number') {
        if (propSchema.minimum !== undefined && val < propSchema.minimum) errors.push(`Field ${k} < min ${propSchema.minimum}`);
        if (propSchema.maximum !== undefined && val > propSchema.maximum) errors.push(`Field ${k} > max ${propSchema.maximum}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Resolve Composable Tool Graph dependency DAG with cycle detection.
 */
export function resolveToolDependencyGraph(toolsList = [], targetToolId) {
  const byId = new Map((toolsList || []).map((t) => [t.tool_id, t]));
  if (!byId.has(targetToolId)) {
    return { ok: false, code: 'TOOL_NOT_FOUND', order: [] };
  }
  const visiting = new Set();
  const visited = new Set();
  const order = [];

  function dfs(id) {
    if (visiting.has(id)) return { ok: false, code: `DEPENDENCY_CYCLE_DETECTED:${id}` };
    if (visited.has(id)) return { ok: true };
    const node = byId.get(id);
    if (!node) return { ok: false, code: `MISSING_DEPENDENCY:${id}` };
    if (node.status === 'ROLLED_BACK' || node.status === 'REJECTED') {
      return { ok: false, code: `DEPENDENCY_UNAVAILABLE:${id}:${node.status}` };
    }
    visiting.add(id);
    for (const dep of (node.dependencies || [])) {
      const sub = dfs(dep);
      if (!sub.ok) return sub;
    }
    visiting.delete(id);
    visited.add(id);
    order.push(node);
    return { ok: true };
  }

  const res = dfs(targetToolId);
  return { ok: res.ok, code: res.code || 'DAG_RESOLVED', order };
}

export async function registerForgeTool(db, toolSpec) {
  await ensureForgeTables(db);
  if (!toolSpec?.tool_id || !toolSpec?.version || !toolSpec?.entrypoint) {
    return { ok: false, code: 'INVALID_TOOL_SPEC' };
  }
  if (Number(toolSpec.cost_usd_per_call || 0) > 0) {
    return { ok: false, code: 'FORGE_PAID_TOOL_FORBIDDEN' };
  }
  const now = cairoNow().iso;
  await db.prepare(`
    INSERT INTO omega_forge_tools (
      tool_id, version, lab, category, entrypoint, status, canary_pct, rollback_version,
      license, cost_usd_per_call, input_schema_json, output_schema_json,
      dependencies_json, permissions_json, resource_admission_json, provenance_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tool_id) DO UPDATE SET
      version = excluded.version, status = excluded.status, canary_pct = excluded.canary_pct,
      rollback_version = excluded.rollback_version, input_schema_json = excluded.input_schema_json,
      output_schema_json = excluded.output_schema_json, dependencies_json = excluded.dependencies_json,
      permissions_json = excluded.permissions_json, resource_admission_json = excluded.resource_admission_json,
      provenance_json = excluded.provenance_json, updated_at = excluded.updated_at
  `).bind(
    toolSpec.tool_id,
    toolSpec.version,
    toolSpec.lab || 'intelligence',
    toolSpec.category || 'skills',
    toolSpec.entrypoint,
    toolSpec.status || 'VALIDATED',
    Number(toolSpec.canary_pct ?? FORGE_CANARY_DEFAULT_PCT),
    toolSpec.rollback_version || null,
    toolSpec.license || 'internal-mit',
    JSON.stringify(toolSpec.input_schema || {}),
    JSON.stringify(toolSpec.output_schema || {}),
    JSON.stringify(toolSpec.dependencies || []),
    JSON.stringify(toolSpec.permissions || []),
    JSON.stringify(toolSpec.resource_admission || {}),
    JSON.stringify(toolSpec.provenance || {}),
    now,
  ).run();
  return { ok: true, tool_id: toolSpec.tool_id, version: toolSpec.version };
}

/**
 * Create a new FORGE invention proposal and advance through lifecycle stages.
 */
export async function createForgeProposal(db, {
  channelId = 'tamanina_space',
  lab = 'cinema',
  titleAr,
  summaryAr,
  proposerEmployeeId = 'AGT-01',
  evidenceIds = [],
  targetToolId = null,
  critiqueScore = 0,
  critiqueNotes = [],
  metadata = {},
} = {}) {
  await ensureForgeTables(db);
  if (!titleAr || !summaryAr) return { ok: false, code: 'PROPOSAL_FIELDS_REQUIRED' };
  const id = forgeUid('FRG-PRP');
  const now = cairoNow().iso;
  const cleanEmp = Object.hasOwn(CANONICAL_AGENT_BY_ID, proposerEmployeeId) ? proposerEmployeeId : 'AGT-01';
  await db.prepare(`
    INSERT INTO omega_forge_proposals (
      id, channel_id, lab, title_ar, summary_ar, proposer_employee_id, stage,
      critique_score, critique_notes_json, evidence_ids_json, target_tool_id,
      self_repair_attempts, metadata_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'DISCOVERY', ?, ?, ?, ?, 0, ?, ?, ?)
  `).bind(
    id, channelId, lab, String(titleAr).slice(0, 180), String(summaryAr).slice(0, 1200),
    cleanEmp, Number(critiqueScore || 0), JSON.stringify(critiqueNotes || []),
    JSON.stringify(evidenceIds || []), targetToolId, JSON.stringify(metadata || {}), now, now,
  ).run();
  return { ok: true, proposal_id: id, stage: 'DISCOVERY' };
}

export async function advanceForgeProposalStage(db, proposalId, nextStage, patch = {}) {
  await ensureForgeTables(db);
  const row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
  if (!row) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  const allowed = ALLOWED_STAGE_TRANSITIONS[row.stage] || [];
  if (!allowed.includes(nextStage)) {
    return { ok: false, code: `INVALID_FORGE_TRANSITION:${row.stage}->${nextStage}` };
  }

  // No daily proposal cap and no 24-hour waiting period: every distinct invention
  // proposal advances to GATE1_IDEA_PENDING immediately. `founder_notified_at` is
  // stamped ONLY when Telegram confirms delivery (or explicitly patched), preserving
  // durable retry safety across worker restarts and external Telegram 429 rate limits.
  const now = cairoNow().iso;
  const prNumber = patch.pr_number !== undefined ? patch.pr_number : row.pr_number;
  const prSha = patch.pr_commit_sha !== undefined ? patch.pr_commit_sha : row.pr_commit_sha;
  const notifiedAt = patch.founder_notified_at !== undefined ? patch.founder_notified_at : row.founder_notified_at;
  const lastVerified = patch.last_verified_release !== undefined ? patch.last_verified_release : row.last_verified_release;

  await db.prepare(`
    UPDATE omega_forge_proposals
    SET stage = ?, pr_number = ?, pr_commit_sha = ?, founder_notified_at = ?, last_verified_release = ?, updated_at = ?
    WHERE id = ?
  `).bind(nextStage, prNumber ?? null, prSha ?? null, notifiedAt ?? null, lastVerified ?? null, now, proposalId).run();

  return { ok: true, proposal_id: proposalId, previous_stage: row.stage, stage: nextStage, pr_number: prNumber, pr_commit_sha: prSha };
}

/**
 * Anti-loop guard: max 3 automated self-repair attempts per proposal.
 * On attempt > 3, aborts cleanly to ABORTED_MAX_REPAIRS and logs failure lesson to SYNAPSE.
 */
export async function recordForgeSelfRepairAttempt(db, proposalId, { errorSummary = '', channelId = 'tamanina_space' } = {}) {
  await ensureForgeTables(db);
  const row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
  if (!row) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };
  const nextCount = Number(row.self_repair_attempts || 0) + 1;
  const now = cairoNow().iso;

  if (nextCount > FORGE_MAX_SELF_REPAIR_ATTEMPTS) {
    await db.prepare(`UPDATE omega_forge_proposals SET stage = 'ABORTED_MAX_REPAIRS', self_repair_attempts = ?, updated_at = ? WHERE id = ?`)
      .bind(nextCount, now, proposalId).run();
    // Log lesson cleanly to SYNAPSE / audit log so employees learn from the failure without looping
    const { recordAutonomousLearning } = await import('./_omega-synapse-layer.js');
    await recordAutonomousLearning(db, {
      channelId,
      employeeId: row.proposer_employee_id || 'AGT-01',
      problemContextAr: `فشل إصلاح ذاتي لمقترح FORGE (${proposalId})`,
      lessonAr: `تجاوز المقترح الحد الأقصى (${FORGE_MAX_SELF_REPAIR_ATTEMPTS}) لمحاولات الإصلاح الذاتي وأُوقف بأمان: ${String(errorSummary).slice(0, 240)}`,
      evidenceIds: [proposalId],
      confidence: 0.8,
      correlationId: proposalId,
    }).catch(() => {});
    await writeOmegaAuditLog(db, {
      actor: 'omega_forge_core',
      action: 'FORGE_ABORTED_MAX_SELF_REPAIRS',
      channelId,
      correlationId: proposalId,
      outcome: 'ABORTED_MAX_REPAIRS',
      detail: { proposal_id: proposalId, attempts: nextCount, error_summary: String(errorSummary).slice(0, 240) },
    }).catch(() => {});
    return {
      ok: false,
      aborted: true,
      code: 'FORGE_MAX_SELF_REPAIRS_EXCEEDED',
      attempts: nextCount,
      stage: 'ABORTED_MAX_REPAIRS',
      logged_to_synapse: true,
    };
  }

  await db.prepare(`UPDATE omega_forge_proposals SET self_repair_attempts = ?, updated_at = ? WHERE id = ?`)
    .bind(nextCount, now, proposalId).run();
  return {
    ok: true,
    aborted: false,
    attempts: nextCount,
    remaining_attempts: FORGE_MAX_SELF_REPAIR_ATTEMPTS - nextCount,
  };
}

/**
 * Safe Telegram HTML escaper (prevents broken legacy Markdown `_`, `*`, `` ` ``, `[` -> HTTP 400).
 */
export function escapeTelegramHtml(text = '') {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Business-Arabic Telegram sanitization helpers (zero raw Markdown `*`/`\``, zero dev jargon).
 */
const DEV_JARGON_STRIP_RE = /\b(?:Commit\s+SHA|js_tests\s*=\s*\S+|py_tests\s*=\s*\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204|APPROVED_BUILD|REVISION_REQUESTED|GATE1_IDEA_PENDING|GATE2_MERGE_PENDING)\b/gi;

export function cleanBusinessArabicText(value = '', maxLen = 220) {
  return String(value ?? '')
    .replace(/[`*]+/g, '')
    .replace(DEV_JARGON_STRIP_RE, '')
    .replace(/\s*\|\s*(?=\||$)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function deriveForgeBusinessBenefitAr(proposal = {}, meta = {}) {
  const explicit = cleanBusinessArabicText(
    proposal.business_impact_ar || meta.business_impact_ar || proposal.roi_rationale_ar || meta.roi_rationale_ar || '',
    180,
  );
  if (explicit) return explicit;
  const rawSummary = cleanBusinessArabicText(proposal.summary_ar || '', 180);
  if (rawSummary) {
    const firstSentence = rawSummary.split(/(?<=[.!؟])\s+|\s*\|\s*/)[0]?.trim() || rawSummary;
    if (firstSentence.length >= 12) return firstSentence.slice(0, 180);
  }
  const lab = String(proposal.lab || meta.lab || '').toLowerCase();
  if (lab === 'cinema') return 'تحسين جودة الفيديو والجاذبية البصرية لرفع المشاهدات والاحتفاظ في أول 3 ثوانٍ.';
  if (lab === 'competitive') return 'تحسين العناوين وزوايا المحتوى لرفع نسبة النقر (CTR) وزيادة نمو القناة.';
  return 'رفع استقرار التشغيل وحماية القناة من أي توقف أو تعطّل تلقائي.';
}

function humanizeForgeStageAr(stage = '') {
  const s = String(stage || '').toUpperCase();
  if (s === 'ISOLATED_DEV') return 'جاري البناء في بيئة معزولة';
  if (s === 'CANARY') return 'جاري التفعيل الآمن مع تراجع تلقائي';
  if (s === 'PRODUCTION') return 'مفعّل على القناة';
  if (s === 'REJECTED') return 'مرفوض ومغلق';
  if (s === 'GATE1_IDEA_PENDING') return 'بانتظار موافقة البناء';
  if (s === 'GATE2_MERGE_PENDING') return 'بانتظار موافقة التفعيل';
  if (s === 'EXPERIMENTATION' || s === 'VALIDATION') return 'قيد الفحص والتجربة المعزولة';
  return 'قيد المتابعة';
}

/**
 * Telegram Two-Gate SHA-Bound Approval Message Builders (safe HTML parse_mode, Business Arabic).
 * Gate 1 card includes all 8 required institutional proposal fields:
 *   1. Proposing employee
 *   2. Problem or opportunity discovered
 *   3. Proposed invention
 *   4. Expected institutional benefit
 *   5. Technical feasibility
 *   6. Required resources and expected cost
 *   7. Risks and limitations
 *   8. Gate 1 approval options (notification alone never authorizes implementation or deployment)
 */
export function buildForgeGate1TelegramMessage(proposal) {
  const id = String(proposal.id || proposal.proposal_id);
  const meta = proposal.metadata && typeof proposal.metadata === 'object'
    ? proposal.metadata
    : (typeof proposal.metadata_json === 'string' ? (extractJsonSafe(proposal.metadata_json) || {}) : {});
  const proposerId = String(proposal.proposer_employee_id || meta.proposer_employee_id || 'AGT-01').trim();
  const empProfile = CANONICAL_AGENT_BY_ID[proposerId];
  const proposerLabel = empProfile
    ? `${empProfile.name_ar} (${proposerId} — ${empProfile.role_ar})`
    : proposerId;

  const pricingTier = String(proposal.pricing_tier || meta.pricing_tier || 'free').trim();
  const estCost = Number(proposal.estimated_cost_usd_monthly ?? meta.estimated_cost_usd_monthly ?? 0);
  const isPaidOption = pricingTier === 'paid_requires_founder_budget' || estCost > 0;
  const cleanTitle = cleanBusinessArabicText(proposal.title_ar || 'تحديث جديد للقناة', 140) || 'تحديث جديد للقناة';
  const problemAr = cleanBusinessArabicText(
    proposal.problem_or_opportunity_ar
      || meta.problem_or_opportunity_ar
      || proposal.summary_ar
      || 'فرصة تحسين مؤسسية مرصودة من التشغيل الحي للقناة.',
    220,
  ) || 'فرصة تحسين مؤسسية مرصودة من التشغيل الحي للقناة.';
  const benefitAr = deriveForgeBusinessBenefitAr(proposal, meta);
  const feasibilityAr = cleanBusinessArabicText(
    proposal.technical_feasibility_ar
      || meta.technical_feasibility_ar
      || meta.implementation_plan_ar
      || 'قابل للتنفيذ المعزول داخل نطاق FORGE مع اختبارات تحقق كاملة وتراجع تلقائي بدون لمس النواة المحمية.',
    200,
  ) || 'قابل للتنفيذ المعزول داخل نطاق FORGE مع اختبارات تحقق كاملة وتراجع تلقائي.';
  const resourcesAr = cleanBusinessArabicText(
    proposal.required_resources_ar || meta.required_resources_ar || '',
    120,
  );
  const safetyAndCostAr = isPaidOption
    ? `${resourcesAr ? `${resourcesAr} • ` : ''}خدمة مدفوعة مقترحة ($${estCost}/شهر) • الصرف التلقائي $0.00 • لا تفعيل إلا بموافقتك`
    : `${resourcesAr ? `${resourcesAr} • ` : ''}تطوير معزول وآمن • التكلفة $0.00 • تراجع تلقائي عند أي خطأ`;
  const risksAr = cleanBusinessArabicText(
    proposal.risks_and_limitations_ar
      || meta.risks_and_limitations_ar
      || 'يخضع للتحقق في بيئة معزولة ولا يبدأ التنفيذ أو النشر إلا بعد موافقة بوابة 1 وبوابة 2.',
    200,
  ) || 'يخضع للتحقق في بيئة معزولة ولا يبدأ التنفيذ أو النشر إلا بعد موافقة بوابة 1 وبوابة 2.';

  const text = [
    `🧪 <b>طلب موافقة على بناء تحديث جديد (بوابة 1)</b>`,
    `• <b>المقترح من:</b> ${escapeTelegramHtml(proposerLabel)}`,
    `• <b>المشكلة / الفرصة:</b> ${escapeTelegramHtml(problemAr)}`,
    `• <b>الأداة / التحديث:</b> ${escapeTelegramHtml(cleanTitle)}`,
    `• <b>فايدتها للبيزنس والقناة:</b> ${escapeTelegramHtml(benefitAr)}`,
    `• <b>الجدوى الفنية:</b> ${escapeTelegramHtml(feasibilityAr)}`,
    `• <b>الأمان والتكلفة:</b> ${escapeTelegramHtml(safetyAndCostAr)}`,
    `• <b>المخاطر والحدود:</b> ${escapeTelegramHtml(risksAr)}`,
    `مرجع: ${escapeTelegramHtml(id)}`,
  ].join('\n');
  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ اعتماد البناء', callback_data: `forge:g1:approve:${id}` },
        { text: '❌ رفض', callback_data: `forge:g1:reject:${id}` },
      ]],
    },
  };
}

export function formatForgeVisionScoreLabel(visionScore) {
  if (visionScore === null || visionScore === undefined || visionScore === '') {
    return 'مؤجّل مؤقتاً';
  }
  const num = Number(visionScore);
  if (!Number.isFinite(num)) return 'مؤجّل مؤقتاً';
  return `${num}/100`;
}

export function buildForgeGate2TelegramMessage(proposal, {
  prNumber,
  commitSha,
  visionScore = null,
  ciStatus = 'GREEN',
  epicMilestone = null,
  repairAttempt = 0,
} = {}) {
  const id = String(proposal.id || proposal.proposal_id);
  const meta = proposal.metadata && typeof proposal.metadata === 'object'
    ? proposal.metadata
    : (typeof proposal.metadata_json === 'string' ? (extractJsonSafe(proposal.metadata_json) || {}) : {});
  const sha12 = String(commitSha || '').slice(0, 12);
  const sha8 = sha12.slice(0, 8);
  const cleanTitle = cleanBusinessArabicText(proposal.title_ar || 'تحديث جاهز للقناة', 120) || 'تحديث جاهز للقناة';
  const milestoneSuffix = epicMilestone && Number(epicMilestone.total_milestones || 0) > 1
    ? ` (المرحلة ${Number(epicMilestone.milestone_index)} من ${Number(epicMilestone.total_milestones)})`
    : '';
  const benefitAr = deriveForgeBusinessBenefitAr(proposal, meta);

  const normalizedCi = String(ciStatus || '').toUpperCase();
  const safetyParts = [];
  if (normalizedCi === 'GREEN') {
    safetyParts.push('فحص ناجح وآمن');
  } else if (normalizedCi === 'RED') {
    safetyParts.push('الفحص لم ينجح بعد (التفعيل موقوف تلقائياً)');
  } else {
    safetyParts.push('جاري استكمال فحص الأمان (التفعيل موقوف لحين النجاح)');
  }
  if (Number(repairAttempt || 0) > 0) {
    safetyParts.push(`الإصلاح الذاتي (${Number(repairAttempt)}/3)`);
  }
  if (visionScore !== null && visionScore !== undefined && visionScore !== '' && Number.isFinite(Number(visionScore))) {
    safetyParts.push(`جودة بصرية ${formatForgeVisionScoreLabel(visionScore)}`);
  }
  safetyParts.push('التكلفة $0.00');
  safetyParts.push('تراجع تلقائي عند أي خطأ');

  const text = [
    `🚀 <b>تحديث جاهز للتفعيل على القناة</b>`,
    `• <b>الأداة / التحديث:</b> ${escapeTelegramHtml(cleanTitle + milestoneSuffix)}`,
    `• <b>فايدتها للبيزنس والقناة:</b> ${escapeTelegramHtml(benefitAr)}`,
    `• <b>الأمان والتكلفة:</b> ${escapeTelegramHtml(safetyParts.join(' • '))}`,
    `مرجع: ${escapeTelegramHtml(id)}${sha8 ? ` • ${escapeTelegramHtml(sha8)}` : ''}`,
  ].join('\n');
  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ اعتماد الدمج', callback_data: `forge:g2:approve:${id}:${prNumber}:${sha12}` },
        ],
        [
          { text: '🔄 تعديل', callback_data: `forge:g2:revise:${id}:${prNumber}:${sha12}` },
          { text: '❌ رفض', callback_data: `forge:g2:reject:${id}:${prNumber}:${sha12}` },
        ],
      ],
    },
  };
}

export function evaluateCommitCheckRunsStatus(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  if (list.length === 0) return 'UNKNOWN';
  const isFailure = (r) => r?.status === 'completed' && ['failure', 'timed_out', 'cancelled'].includes(String(r?.conclusion || ''));
  const isRequiredCiRun = (r) => {
    const name = String(r?.name || '');
    const appSlug = String(r?.app?.slug || '').toLowerCase();
    return appSlug === 'github-actions'
      || /controls|isolated validation|forge_validation|cloudflare pages/i.test(name);
  };
  // Zero CI bypassing: ANY failed GitHub Actions check or Cloudflare Pages check immediately fails closed -> RED
  if (list.some((r) => isRequiredCiRun(r) && isFailure(r))) {
    return 'RED';
  }
  const validation = list.find((r) => /controls|isolated validation/i.test(String(r?.name || '')));
  if (validation) {
    if (validation.status !== 'completed') return 'PENDING';
    if (validation.conclusion === 'success') return 'GREEN';
    return 'RED';
  }
  // If `controls` never ran on this commit and another check failed, fail closed -> RED
  if (list.some((r) => isFailure(r))) return 'RED';
  return 'PENDING';
}

export async function resolveLiveCommitCiStatus(commitSha, env, fetchImpl = fetch) {
  const sha = String(commitSha || '').trim();
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) return 'UNKNOWN';
  const repo = String(env?.GITHUB_REPOSITORY || 'engmahmoud2057-netizen/p2media-studio').trim();
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'P2Media-OMEGA12-Gate2/1.0',
  };
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || env?.GITHUB_TOKEN || '').trim();
  if (ghToken) headers.Authorization = `Bearer ${ghToken}`;
  try {
    const resp = await fetchImpl(`https://api.github.com/repos/${repo}/commits/${sha}/check-runs?per_page=30`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return 'UNKNOWN';
    const data = await resp.json().catch(() => null);
    const runs = Array.isArray(data?.check_runs) ? data.check_runs : [];
    return evaluateCommitCheckRunsStatus(runs);
  } catch {
    return 'UNKNOWN';
  }
}

function buildGateReceiptAr({ proposalId, gate, decisionAr, nextStage, commitSha = null, nowIso = '' }) {
  const gateLabel = gate === 'g2' ? 'اعتماد التفعيل' : 'اعتماد البناء';
  const stageAr = nextStage ? humanizeForgeStageAr(nextStage) : '';
  const sha8 = commitSha ? String(commitSha).slice(0, 8) : '';
  const timeShort = String(nowIso || cairoNow().iso).replace('T', ' ').slice(0, 16);
  const lines = [
    `📌 <b>تأكيد قرارك — ${escapeTelegramHtml(gateLabel)}</b>`,
    `• <b>القرار:</b> ${escapeTelegramHtml(decisionAr)}`,
    ...(stageAr ? [`• <b>الوضع الحالي:</b> ${escapeTelegramHtml(stageAr)}`] : []),
    `• <b>الأمان والتكلفة:</b> التكلفة $0.00 • التوقيت ${escapeTelegramHtml(timeShort)}`,
    `مرجع: ${escapeTelegramHtml(proposalId)}${sha8 ? ` • ${escapeTelegramHtml(sha8)}` : ''}`,
  ];
  return lines.join('\n');
}

/**
 * Parse and strictly verify Telegram Two-Gate SHA-bound approvals:
 *  - Authenticated `founder_chat_id` lock
 *  - Replay / duplicate-click idempotency lock
 *  - Exact `proposal_id` + `pr_number` + `commit_sha` binding (auto-invalidates if PR SHA changed!)
 *  - Live `CI GREEN` re-check before Gate 2 merge!
 */
export async function processForgeTelegramGateAction(db, env, {
  callbackData = '',
  chatId = '',
  callbackQueryId = '',
  currentPrSha = null,
  liveCiStatus = null,
  allowLiveCiLookup = false,
  fetchImpl = null,
} = {}) {
  await ensureForgeTables(db);
  const now = cairoNow().iso;
  const founderChat = configuredPrivateFounderChat(env);
  if (!founderChat || String(chatId || '').trim() !== founderChat) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_FOUNDER_CHAT',
      verdict: 'REJECTED',
      toast_ar: '⛔ غير مصرح: هذا الإجراء محصور في محادثة المؤسس فقط.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const parts = String(callbackData || '').trim().split(':');
  if (parts[0] !== 'forge' || !['g1', 'g2'].includes(parts[1])) {
    return {
      ok: false,
      code: 'INVALID_FORGE_CALLBACK',
      verdict: 'REJECTED',
      toast_ar: '⛔ صيغة الزر غير صالحة.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  const gate = parts[1];
  const action = parts[2];
  const proposalId = parts[3];
  const prNumber = gate === 'g2' ? Number(parts[4] || 0) : null;
  const boundShaPrefix = gate === 'g2' ? String(parts[5] || '').trim() : null;

  const idemKey = callbackQueryId
    ? `forge-cb:${callbackQueryId}`
    : `forge-action:${gate}:${action}:${proposalId}:${prNumber || 0}:${boundShaPrefix || 'none'}`;
  const prior = await db.prepare('SELECT * FROM omega_forge_approvals WHERE idempotency_key = ?')
    .bind(idemKey).first().catch(() => null);
  if (prior) {
    return {
      ok: true,
      deduplicated: true,
      code: 'DUPLICATE_CALLBACK_IGNORED',
      verdict: prior.verdict,
      proposal_id: prior.proposal_id,
      toast_ar: `ℹ️ تم تسجيل القرار مسبقاً (${prior.proposal_id}: ${prior.verdict}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const prop = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
  if (!prop) {
    return {
      ok: false,
      code: 'PROPOSAL_NOT_FOUND',
      verdict: 'REJECTED',
      toast_ar: `⛔ المقترح غير موجود في قاعدة البيانات (${proposalId}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const recordApproval = async (verdict, reason, shaUsed = null, ciUsed = null) => {
    await db.prepare(`
      INSERT INTO omega_forge_approvals (
        idempotency_key, proposal_id, gate, action, founder_chat_id, pr_number, commit_sha, ci_status, verdict, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(idemKey, proposalId, gate, action, founderChat, prNumber, shaUsed, ciUsed, verdict, reason, now).run();
  };

  if (gate === 'g1') {
    if (prop.stage !== 'GATE1_IDEA_PENDING') {
      await recordApproval('BLOCKED', `UNEXPECTED_STAGE:${prop.stage}`);
      return {
        ok: false,
        code: `UNEXPECTED_STAGE:${prop.stage}`,
        verdict: 'BLOCKED',
        proposal_id: proposalId,
        toast_ar: `ℹ️ المقترح ${proposalId} لم يعد في انتظار بوابة 1 (الحالة: ${prop.stage}).`,
        receipt_ar: null,
        timestamp_cairo: now,
      };
    }
    if (action === 'approve') {
      await advanceForgeProposalStage(db, proposalId, 'ISOLATED_DEV');
      await recordApproval('APPROVED_BUILD', 'GATE1_FOUNDER_APPROVED');
      return {
        ok: true,
        gate: 'g1',
        verdict: 'APPROVED_BUILD',
        next_stage: 'ISOLATED_DEV',
        proposal_id: proposalId,
        timestamp_cairo: now,
        toast_ar: `✅ تم اعتماد بناء ${proposalId} بنجاح`,
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g1', decisionAr: 'اعتماد البناء في بيئة معزولة', nextStage: 'ISOLATED_DEV', nowIso: now }),
      };
    }
    if (action === 'reject') {
      await advanceForgeProposalStage(db, proposalId, 'REJECTED');
      await recordApproval('REJECTED', 'GATE1_FOUNDER_REJECTED');
      return {
        ok: true,
        gate: 'g1',
        verdict: 'REJECTED',
        next_stage: 'REJECTED',
        proposal_id: proposalId,
        timestamp_cairo: now,
        toast_ar: `❌ تم رفض التحديث ${proposalId}`,
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g1', decisionAr: 'رفض التحديث وإغلاقه', nextStage: 'REJECTED', nowIso: now }),
      };
    }
    return {
      ok: false,
      code: 'INVALID_G1_ACTION',
      verdict: 'REJECTED',
      toast_ar: '⛔ إجراء غير معروف لبوابة 1.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  // Gate 2: Merge Gate — strict PR number + commit SHA binding + live CI GREEN re-check!
  if (prop.stage !== 'GATE2_MERGE_PENDING') {
    await recordApproval('BLOCKED', `UNEXPECTED_STAGE:${prop.stage}`, boundShaPrefix, liveCiStatus);
    return {
      ok: false,
      code: `UNEXPECTED_STAGE:${prop.stage}`,
      verdict: 'BLOCKED',
      proposal_id: proposalId,
      toast_ar: `ℹ️ المقترح ${proposalId} لم يعد في انتظار بوابة 2 (الحالة: ${prop.stage}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  if (!prNumber || Number(prop.pr_number) !== prNumber) {
    await recordApproval('INVALIDATED', 'PR_NUMBER_MISMATCH', boundShaPrefix, liveCiStatus);
    return {
      ok: false,
      code: 'PR_NUMBER_MISMATCH',
      verdict: 'INVALIDATED',
      proposal_id: proposalId,
      toast_ar: '⛔ رقم الـ PR غير مطابق — تم إبطال الموافقة.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  const effectiveSha = String(currentPrSha || prop.pr_commit_sha || '').trim();
  if (!boundShaPrefix || !effectiveSha.startsWith(boundShaPrefix) || (prop.pr_commit_sha && currentPrSha && prop.pr_commit_sha !== currentPrSha)) {
    await recordApproval('INVALIDATED', 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED', effectiveSha, liveCiStatus);
    return {
      ok: false,
      code: 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED',
      verdict: 'INVALIDATED',
      proposal_id: proposalId,
      bound_sha_prefix: boundShaPrefix,
      current_pr_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: '⛔ تغيّرت نسخة التحديث — تم إبطال الزر القديم تلقائياً لحمايتك.',
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إبطال تلقائي لأن نسخة التحديث تغيّرت', nextStage: prop.stage, commitSha: effectiveSha, nowIso: now }),
    };
  }

  if (action === 'reject') {
    await advanceForgeProposalStage(db, proposalId, 'REJECTED');
    await recordApproval('REJECTED', 'GATE2_FOUNDER_REJECTED', effectiveSha, liveCiStatus);
    return {
      ok: true,
      gate: 'g2',
      verdict: 'REJECTED',
      next_stage: 'REJECTED',
      proposal_id: proposalId,
      verified_commit_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: `❌ تم رفض تفعيل ${proposalId}`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'رفض التفعيل وإغلاق التحديث', nextStage: 'REJECTED', commitSha: effectiveSha, nowIso: now }),
    };
  }
  if (action === 'revise') {
    await advanceForgeProposalStage(db, proposalId, 'ISOLATED_DEV');
    await recordApproval('REVISION_REQUESTED', 'GATE2_FOUNDER_REVISE', effectiveSha, liveCiStatus);
    return {
      ok: true,
      gate: 'g2',
      verdict: 'REVISION_REQUESTED',
      next_stage: 'ISOLATED_DEV',
      proposal_id: proposalId,
      verified_commit_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: `🔄 تم إعادة ${proposalId} للتعديل`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إعادة التحديث للتعديل والمراجعة', nextStage: 'ISOLATED_DEV', commitSha: effectiveSha, nowIso: now }),
    };
  }
  if (action === 'approve') {
    const proof = extractJsonSafe(prop.metadata_json || '{}') || {};
    if (!proof.reviewer_agent_id || proof.reviewer_agent_id === prop.proposer_employee_id ||
        proof.review_verdict !== 'PASS' || !String(proof.test_proof_summary || '').endsWith(
          '; independent_behavior=PASS; tested_sha=' + effectiveSha)) {
      await recordApproval('BLOCKED', 'INDEPENDENT_BEHAVIOR_PROOF_REQUIRED', effectiveSha, liveCiStatus);
      return { ok: false, code: 'INDEPENDENT_BEHAVIOR_PROOF_REQUIRED', verdict: 'BLOCKED',
        toast_ar: 'مطلوب اختبار وظيفي مستقل لنفس الإصدار. اختَر تعديل.' };
    }
    const receipt = await db.prepare(`SELECT detail_json FROM omega_audit_log WHERE actor=? AND action='FORGE_CODE_REVIEW'
      AND correlation_id=? AND channel_id=? ORDER BY created_at DESC LIMIT 1`)
      .bind(proof.reviewer_agent_id,proposalId+':'+effectiveSha,prop.channel_id).first().catch(()=>null);
    const judgment=extractJsonSafe(receipt?.detail_json || '{}');
    if (!judgment?.ok || !judgment.trace || judgment.status!=='REVIEWED' ||
        !proof.test_proof_summary.includes('; reviewer_trace='+judgment.trace+';')) {
      await recordApproval('BLOCKED','MODEL_REVIEW_REQUIRED',effectiveSha,liveCiStatus);
      return {ok:false,code:'MODEL_REVIEW_REQUIRED',verdict:'BLOCKED',toast_ar:'لم تثبت المراجعة الذكية المستقلة لهذا الإصدار.'};
    }
    let resolvedCi = liveCiStatus;
    if (!resolvedCi && allowLiveCiLookup) {
      resolvedCi = await resolveLiveCommitCiStatus(effectiveSha, env, fetchImpl || fetch);
    }
    if (String(resolvedCi || '').toUpperCase() !== 'GREEN') {
      await recordApproval('BLOCKED', `CI_NOT_GREEN:${resolvedCi || 'UNKNOWN'}`, effectiveSha, resolvedCi);
      return {
        ok: false,
        code: 'CI_NOT_GREEN_MERGE_BLOCKED',
        verdict: 'BLOCKED',
        proposal_id: proposalId,
        ci_status: resolvedCi || 'UNKNOWN',
        timestamp_cairo: now,
        toast_ar: '⛔ تم إيقاف التفعيل تلقائياً لأن فحص الأمان لم ينجح بعد.',
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إيقاف التفعيل مؤقتاً لحين نجاح فحص الأمان', nextStage: prop.stage, commitSha: effectiveSha, nowIso: now }),
      };
    }
    await advanceForgeProposalStage(db, proposalId, 'CANARY');
    await recordApproval('APPROVED_MERGE_CANARY', 'GATE2_SHA_AND_CI_VERIFIED', effectiveSha, 'GREEN');
    return {
      ok: true,
      gate: 'g2',
      verdict: 'APPROVED_MERGE_CANARY',
      next_stage: 'CANARY',
      proposal_id: proposalId,
      pr_number: prNumber,
      verified_commit_sha: effectiveSha,
      ci_status: 'GREEN',
      timestamp_cairo: now,
      toast_ar: `✅ تم اعتماد تفعيل ${proposalId} بأمان`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'اعتماد التفعيل الكامل مع حماية التراجع التلقائي', nextStage: 'CANARY', commitSha: effectiveSha, nowIso: now }),
    };
  }
  return {
    ok: false,
    code: 'INVALID_G2_ACTION',
    verdict: 'REJECTED',
    toast_ar: '⛔ إجراء غير معروف لبوابة 2.',
    receipt_ar: null,
    timestamp_cairo: now,
  };
}

/**
 * Trigger isolated GitHub Actions Auto-Builder (`omega12_auto_builder.yml`) right after
 * Gate 1 Approval, Gate 2 Revise (`🔄 تعديل`), or automated PR CI RED Self-Repair.
 */
export async function dispatchForgeAutoBuilderWorkflow(env, {
  proposalId,
  triggeredBy = 'telegram_gate1_founder_approval',
  repairMode = false,
  failedRunId = '',
  milestoneIndex = '1',
  fetchImpl = fetch,
} = {}) {
  const token = String(env?.GITHUB_DISPATCH_TOKEN || env?.GITHUB_TOKEN || '').trim();
  const repo = String(env?.GITHUB_REPOSITORY || 'engmahmoud2057-netizen/p2media-studio').trim();
  if (!token) {
    return { ok: false, dispatched: false, code: 'GITHUB_DISPATCH_TOKEN_MISSING' };
  }
  try {
    const resp = await fetchImpl(
      `https://api.github.com/repos/${repo}/actions/workflows/omega12_auto_builder.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'P2Media-OMEGA12-AutoBuilderDispatcher/2.0',
        },
        body: JSON.stringify({
          ref: 'main',
          inputs: {
            proposal_id: String(proposalId || ''),
            triggered_by: String(triggeredBy || 'telegram_gate1_founder_approval'),
            milestone_index: String(milestoneIndex || '1'),
            repair_mode: repairMode ? 'true' : 'false',
            failed_run_id: String(failedRunId || ''),
          },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    return {
      ok: resp.status === 204 || resp.ok,
      dispatched: resp.status === 204 || resp.ok,
      http_status: resp.status,
      workflow: 'omega12_auto_builder.yml',
      proposal_id: proposalId,
      repair_mode: Boolean(repairMode),
      triggered_by: triggeredBy,
    };
  } catch (err) {
    return { ok: false, dispatched: false, code: 'AUTO_BUILDER_DISPATCH_ERROR', error: String(err?.message || err).slice(0, 140) };
  }
}

/**
 * Merge a Gate 2 SHA-verified, CI-GREEN Pull Request cleanly into `main` (strictly bound to `expectedSha`).
 */
export async function mergeForgeApprovedPr(env, { prNumber, expectedSha, proposalId, fetchImpl = fetch } = {}) {
  const token = String(env?.GITHUB_DISPATCH_TOKEN || env?.GITHUB_TOKEN || '').trim();
  const repo = String(env?.GITHUB_REPOSITORY || 'engmahmoud2057-netizen/p2media-studio').trim();
  if (!token) {
    return { ok: false, merged: false, code: 'GITHUB_DISPATCH_TOKEN_MISSING' };
  }
  if (!Number.isSafeInteger(Number(prNumber)) || Number(prNumber) <= 0 || !expectedSha) {
    return { ok: false, merged: false, code: 'INVALID_PR_OR_SHA' };
  }
  try {
    const resp = await fetchImpl(
      `https://api.github.com/repos/${repo}/pulls/${Number(prNumber)}/merge`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'P2Media-OMEGA12-Gate2Merger/1.0',
        },
        body: JSON.stringify({
          sha: String(expectedSha),
          merge_method: 'squash',
          commit_title: `OMEGA 12 FORGE Auto-Merge (${proposalId} / PR #${prNumber})`,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.merged) {
      return {
        ok: true,
        merged: true,
        http_status: resp.status,
        merge_sha: data?.sha || null,
        message: data?.message || null,
      };
    }
    // P0 Fallback: Fine-grained GITHUB_DISPATCH_TOKEN often carries `actions: write` without `pull_requests: write` (HTTP 403/401).
    // Delegate the SHA-bound merge cleanly to `omega12_auto_builder.yml` (`merge_mode: true`), which re-verifies D1 CANARY + live CI GREEN
    // and merges via GitHub Actions' native GITHUB_TOKEN (`contents: write`, `pull-requests: write`).
    if (resp.status === 403 || resp.status === 401) {
      const dispResp = await fetchImpl(
        `https://api.github.com/repos/${repo}/actions/workflows/omega12_auto_builder.yml/dispatches`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'P2Media-OMEGA12-Gate2MergeDelegate/1.0',
          },
          body: JSON.stringify({
            ref: 'main',
            inputs: {
              proposal_id: String(proposalId || ''),
              triggered_by: 'telegram_gate2_founder_merge',
              repair_mode: 'false',
              merge_mode: 'true',
              pr_number: String(Number(prNumber)),
              expected_sha: String(expectedSha),
            },
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
      if (dispResp.status === 204 || dispResp.ok) {
        return {
          ok: true,
          merged: false,
          merge_dispatched: true,
          via: 'github_actions_merge_workflow',
          http_status: dispResp.status,
          direct_merge_http_status: resp.status,
          message: 'Delegated SHA-bound merge to omega12_auto_builder.yml (merge_mode=true)',
        };
      }
    }
    return {
      ok: false,
      merged: false,
      http_status: resp.status,
      merge_sha: data?.sha || null,
      message: data?.message || null,
    };
  } catch (err) {
    return { ok: false, merged: false, code: 'PR_MERGE_ERROR', error: String(err?.message || err).slice(0, 140) };
  }
}

/**
 * Canary (10%) execution with automatic L07 Chaos rollback on tool failure.
 * Core studio execution continues cleanly on last_verified_release without disruption.
 */
export async function executeForgeToolInCanary(db, {
  toolId,
  proposalId = null,
  channelId = 'tamanina_space',
  lastVerifiedRelease = '5b8bb02',
  canaryRunFn,
  coreStudioFallbackFn,
} = {}) {
  await ensureForgeTables(db);
  const now = cairoNow().iso;
  const runId = forgeUid('FRG-CNY');
  try {
    const canaryRes = await canaryRunFn();
    if (!canaryRes || canaryRes.ok !== true) {
      throw new Error(String(canaryRes?.error || 'CANARY_TOOL_RETURNED_NOT_OK'));
    }
    await db.prepare(`
      INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
      VALUES (?, ?, ?, 'cinema', 'CANARY', 'PASS', 0, ?, ?)
    `).bind(runId, proposalId, toolId, JSON.stringify({ canary_pct: FORGE_CANARY_DEFAULT_PCT }), now).run();
    return {
      ok: true,
      run_id: runId,
      rolled_back: false,
      canary_status: 'CANARY_PASS',
      result: canaryRes,
    };
  } catch (err) {
    const errMsg = String(err?.message || err).slice(0, 240);
    // Automatic L07 Chaos Rollback: mark tool ROLLED_BACK and preserve lastVerifiedRelease!
    await db.prepare(`UPDATE omega_forge_tools SET status = 'ROLLED_BACK', canary_pct = 0, updated_at = ? WHERE tool_id = ?`)
      .bind(now, toolId).run().catch(() => {});
    if (proposalId) {
      await db.prepare(`UPDATE omega_forge_proposals SET stage = 'ROLLED_BACK', last_verified_release = ?, updated_at = ? WHERE id = ?`)
        .bind(lastVerifiedRelease, now, proposalId).run().catch(() => {});
    }
    await db.prepare(`
      INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
      VALUES (?, ?, ?, 'cinema', 'CANARY', 'AUTO_ROLLED_BACK', 0, ?, ?)
    `).bind(runId, proposalId, toolId, JSON.stringify({ error: errMsg, restored_release: lastVerifiedRelease }), now).run();
    await writeOmegaAuditLog(db, {
      actor: 'omega_l07_chaos_canary',
      action: 'FORGE_CANARY_AUTO_ROLLBACK',
      channelId,
      correlationId: runId,
      outcome: 'ROLLED_BACK',
      detail: { tool_id: toolId, proposal_id: proposalId, error: errMsg, restored_release: lastVerifiedRelease },
    }).catch(() => {});

    const coreStudioResult = typeof coreStudioFallbackFn === 'function'
      ? await coreStudioFallbackFn()
      : { ok: true, mode: 'core_studio_preserved', release: lastVerifiedRelease };

    return {
      ok: false,
      run_id: runId,
      rolled_back: true,
      code: 'FORGE_CANARY_AUTO_ROLLBACK_TRIGGERED',
      error: errMsg,
      restored_release: lastVerifiedRelease,
      core_studio_preserved: Boolean(coreStudioResult?.ok),
      core_studio_result: coreStudioResult,
    };
  }
}

export async function getForgeOperationalSummary(db, channelId = 'tamanina_space') {
  await ensureForgeTables(db);
  const dayUtc = new Date().toISOString().slice(0, 10);
  const [tools, proposals, budgets, approvals, signals, outcomeRuns] = await Promise.all([
    db.prepare('SELECT tool_id, version, lab, category, status, canary_pct FROM omega_forge_tools ORDER BY updated_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, lab, title_ar, stage, self_repair_attempts, pr_number, pr_commit_sha, founder_notified_at, created_at, updated_at FROM omega_forge_proposals WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 10').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT lab, requests_used, tokens_used, render_seconds, gh_actions_minutes, storage_bytes, cost_usd FROM omega_forge_budget_daily WHERE day_utc = ?').bind(dayUtc).all().catch(() => ({ results: [] })),
    db.prepare('SELECT gate, action, verdict, proposal_id, commit_sha, created_at FROM omega_forge_approvals ORDER BY created_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
    db.prepare('SELECT radar_type, COUNT(*) AS cnt FROM omega_forge_radar_signals WHERE channel_id = ? GROUP BY radar_type').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at FROM omega_forge_runs ORDER BY created_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
  ]);
  const parsedRuns = (outcomeRuns?.results || []).map((r) => {
    let detail = null;
    try { detail = JSON.parse(r.detail_json || 'null'); } catch { detail = null; }
    return {
      id: r.id,
      proposal_id: r.proposal_id,
      tool_id: r.tool_id,
      lab: r.lab,
      phase: r.phase,
      status: r.status,
      cost_usd: Number(r.cost_usd || 0),
      guard_module_invoked: Boolean(detail?.metrics_after?.guard_module_invoked || detail?.guard_module_invoked),
      detail,
      created_at: r.created_at,
    };
  });
  return {
    layer_id: FORGE_LAYER_ID,
    daily_ceiling_requests: FORGE_DAILY_CEILING_REQUESTS,
    lab_allocation: FORGE_LAB_ALLOCATION,
    day_utc: dayUtc,
    tools_count: (tools?.results || []).length,
    tools: tools?.results || [],
    proposals: proposals?.results || [],
    queued_proposals_awaiting_gate1: (proposals?.results || []).filter((p) => ['PROPOSAL', 'GATE1_IDEA_PENDING'].includes(p.stage) && !p.founder_notified_at).map((p) => p.id),
    budgets_today: budgets?.results || [],
    recent_approvals: approvals?.results || [],
    radar_signal_counts: signals?.results || [],
    recent_outcome_runs: parsedRuns,
  };
}

// ---------------------------------------------------------------------------
// Section 08 — In-Flight Operational Tool Gap Discovery & 4-Class Classifier
// ---------------------------------------------------------------------------
export const TOOL_GAP_REMEDY_CLASSES = Object.freeze([
  'NEEDS_BETTER_DATA',
  'USE_EXISTING_TOOL',
  'STRATEGY_OR_PROMPT_CHANGE',
  'NEW_SOFTWARE_INVENTION',
]);

const BUILTIN_CAPABILITY_CATALOG = Object.freeze([
  { tool_id: 'forge.connectors.youtube_quota_safe', lab: 'competitive', keywords: ['youtube', 'playlist', 'quota', 'search.list', 'uploads', 'videos'] },
  { tool_id: 'forge.data_tools.trend_radar', lab: 'competitive', keywords: ['trend', 'trends', 'rss', 'hackernews', 'arxiv', 'github', 'velocity'] },
  { tool_id: 'forge.data_tools.competitive_lab', lab: 'competitive', keywords: ['competitor', 'outlier', 'benchmark', 'niche', 'anti_clone'] },
  { tool_id: 'forge.directors.cinematic_arabic_director', lab: 'cinema', keywords: ['arabic', 'rtl', 'typography', 'playwright', 'chromium', 'cinema', 'short', 'storyboard'] },
  { tool_id: 'forge.data_tools.cinematic_media_free', lab: 'cinema', keywords: ['stock', 'footage', 'nasa', 'pexels', 'pixabay', 'wikimedia', 'broll'] },
  { tool_id: 'forge.intelligence.vision_scorecard', lab: 'cinema', keywords: ['vision', 'scorecard', 'thumbnail', 'frame', 'legibility', 'contrast'] },
  { tool_id: 'forge.intelligence.intelligence_lab', lab: 'intelligence', keywords: ['synapse', 'negative_transfer', 'cognitive', 'diagnosis', 'cia_100x'] },
]);

const IN_FLIGHT_STAGES = new Set(['research', 'creation', 'rendering', 'vision_qa', 'ingestion', 'experiment']);

/**
 * Classifies an in-flight operational failure into exactly ONE root remedy:
 *   - NEEDS_BETTER_DATA
 *   - USE_EXISTING_TOOL
 *   - STRATEGY_OR_PROMPT_CHANGE  (NEVER spams Forge proposals for isolated low scores!)
 *   - NEW_SOFTWARE_INVENTION     (ONLY for genuine structural/recurring capability gaps)
 */
export function classifyInFlightOperationalFailure(failureEvent = {}, {
  existingTools = [],
  priorSimilarFailures24h = 0,
} = {}) {
  const stage = IN_FLIGHT_STAGES.has(String(failureEvent.stage || '').toLowerCase())
    ? String(failureEvent.stage).toLowerCase()
    : 'research';
  const errorCode = String(failureEvent.error_code || '').trim().toUpperCase();
  const detailText = sanitizeUntrustedForgeSignal(
    `${failureEvent.error_code || ''} ${failureEvent.error_message || ''} ${failureEvent.capability_gap || ''}`,
    { maxLen: 400 },
  ).sanitized;
  const hay = `${stage} ${errorCode} ${detailText}`.toLowerCase();
  const totalOccurrences = 1 + Math.max(0, Number(priorSimilarFailures24h || 0));

  // 1) NEEDS_BETTER_DATA: telemetry delay, missing/stale analytics, OAuth refresh, immature experiment window, or transient provider 429/cooldown
  const isDataGap = /pending_data|critical_stale|stale_telemetry|missing_analytics|empty_analytics|insufficient_sample|measuring_awaiting_mature_window|oauth|token_expired|rate_limit|http_429|cooldown|quota_exhausted|network_timeout/i.test(hay);
  if (isDataGap) {
    return {
      ok: true,
      stage,
      remedy_class: 'NEEDS_BETTER_DATA',
      should_create_forge_proposal: false,
      recommended_action_ar: 'الخلل ناتج عن نقص/تأخر بيانات رسمية أو حصة مزوّد مؤقتة — لا يتطلب اختراعاً برمجياً؛ يُحدَّث مصدر البيانات أو يُنتظر اكتمال النافذة/إعادة ضبط الحصة.',
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'DATA_OR_QUOTA_GAP',
    };
  }

  // 2) STRATEGY_OR_PROMPT_CHANGE: isolated low score (Vision < 85, YPP < 85, low CTR/retention, single QA rejection) MUST NEVER spam software invention proposals!
  const isLowScoreOrCreativeVariance = (
    (Number.isFinite(Number(failureEvent.score)) && Number(failureEvent.score) < 85 && !failureEvent.structural_capability_missing)
    || /low_vision_score|low_ypp_score|low_retention|weak_hook|creative_rejected|sharia_review_rejected|prompt_format|json_parse_single|tone_mismatch/i.test(hay)
  );
  if (isLowScoreOrCreativeVariance && totalOccurrences < 3 && !failureEvent.structural_capability_missing) {
    return {
      ok: true,
      stage,
      remedy_class: 'STRATEGY_OR_PROMPT_CHANGE',
      should_create_forge_proposal: false,
      recommended_action_ar: `انخفاض درجة منفرد أو تباين إبداعي في مرحلة ${stage} (تكرار=${totalOccurrences}) — يُعالج بتعديل الاستراتيجية/الموجه أو جولة إصلاح إبداعي دون إغراق FORGE بمقترحات برمجية.`,
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'LOW_SCORE_OR_STRATEGY_VARIANCE',
    };
  }

  // 3) USE_EXISTING_TOOL: audit live registered tools + built-in institutional catalog BEFORE inventing anything!
  const explicitStructuralGap = Boolean(
    failureEvent.structural_capability_missing === true
    || /capability_missing|unsupported_format|missing_connector|missing_codec|engine_unavailable|no_adapter_installed|missing_renderer|missing_parser|stale_lock_reaper_missing|telegram_latency_exceeded|telegram_checkpoint_stuck|workday_stale_task|missed_scheduled_council|report_delivery_failure|missing_workday_report|cron_starvation/i.test(hay)
  );
  const catalog = [
    ...BUILTIN_CAPABILITY_CATALOG,
    ...(Array.isArray(existingTools) ? existingTools.filter((t) => t && t.status !== 'ROLLED_BACK' && t.status !== 'REJECTED') : []).map((t) => ({
      tool_id: t.tool_id,
      lab: t.lab || 'intelligence',
      keywords: `${t.tool_id || ''} ${t.category || ''} ${t.entrypoint || ''}`.toLowerCase().split(/[^a-z0-9_]+/).filter((w) => w.length >= 3),
    })),
  ];
  const tokens = hay.split(/[^a-z0-9_\u0600-\u06FF]+/u).filter((t) => t.length >= 3);
  let bestTool = null;
  let bestScore = 0;
  for (const item of catalog) {
    const kws = Array.isArray(item.keywords) ? item.keywords : [];
    const hits = kws.filter((kw) => hay.includes(kw) || tokens.includes(kw));
    const score = hits.length > 0 ? hits.length / Math.max(2, Math.min(kws.length, 4)) : 0;
    if (score > bestScore) {
      bestScore = score;
      bestTool = item;
    }
  }
  if (!explicitStructuralGap && bestTool && bestScore >= 0.5) {
    return {
      ok: true,
      stage,
      remedy_class: 'USE_EXISTING_TOOL',
      should_create_forge_proposal: false,
      recommended_action_ar: `القدرة متاحة بالفعل عبر الأداة المسجلة (${bestTool.tool_id}) — يُعاد استخدامها بدلاً من بناء أداة مكررة.`,
      matched_existing_tool: bestTool.tool_id,
      match_score: Number(bestScore.toFixed(2)),
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'EXISTING_TOOL_AVAILABLE',
    };
  }

  // 4) NEW_SOFTWARE_INVENTION: ONLY for genuine structural missing capabilities OR recurring systemic failures (>= 2 runs in 24h)
  if (explicitStructuralGap || totalOccurrences >= 2) {
    const lab = (stage === 'rendering' || stage === 'vision_qa' || stage === 'creation')
      ? 'cinema'
      : (stage === 'research' || stage === 'ingestion')
        ? 'competitive'
        : 'intelligence';
    return {
      ok: true,
      stage,
      remedy_class: 'NEW_SOFTWARE_INVENTION',
      should_create_forge_proposal: true,
      recommended_lab: lab,
      recommended_action_ar: `فجوة قدرة برمجية حقيقية في مرحلة ${stage} (${errorCode || 'CAPABILITY_GAP'} • تكرار=${totalOccurrences}) غير مغطاة بالأدوات الحالية — مؤهلة لمقترح FORGE عبر بوابة 1.`,
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'STRUCTURAL_CAPABILITY_GAP',
    };
  }

  // Default conservative fallback: never spam software proposals on a single unverified failure!
  return {
    ok: true,
    stage,
    remedy_class: 'STRATEGY_OR_PROMPT_CHANGE',
    should_create_forge_proposal: false,
    recommended_action_ar: `فشل منفرد غير متكرر في مرحلة ${stage} — يُرصد في سجل الإشارات ويُعالج بتعديل الإعداد/الموجه دون فتح مقترح برمجي قبل ثبوت التكرار أو الفجوة البنيوية.`,
    matched_existing_tool: null,
    occurrences_24h: totalOccurrences,
    error_code: errorCode || 'SINGLE_OBSERVED_FAILURE',
  };
}

/**
 * Runtime hook called during real operational failures (research, creation, rendering,
 * vision_qa, ingestion, experiment). Persists radar provenance, classifies root remedy,
 * and opens a deduplicated FORGE proposal ONLY when NEW_SOFTWARE_INVENTION is justified.
 */
export async function recordInFlightToolGapIfJustified(db, env = {}, failureEvent = {}) {
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };
  await ensureForgeTables(db);

  const channelId = String(failureEvent.channelId || failureEvent.channel_id || 'tamanina_space');
  const stage = IN_FLIGHT_STAGES.has(String(failureEvent.stage || '').toLowerCase())
    ? String(failureEvent.stage).toLowerCase()
    : 'research';
  const errorCode = String(failureEvent.error_code || 'UNKNOWN_FAILURE').trim().toUpperCase().slice(0, 80);
  const employeeId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(failureEvent.employeeId || ''))
    ? String(failureEvent.employeeId)
    : 'AGT-11';
  const now = cairoNow().iso;

  const [existingToolsRes, priorSignalsRes] = await Promise.all([
    db.prepare(`SELECT tool_id, lab, category, entrypoint, status FROM omega_forge_tools WHERE status != 'ROLLED_BACK'`).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_forge_radar_signals
        WHERE radar_type = 'tool_gap' AND channel_id = ? AND source = ?
          AND json_extract(payload_json, '$.error_code') = ?
          AND julianday(created_at) >= julianday('now', '-1 day')`
    ).bind(channelId, `inflight:${stage}`, errorCode).first().catch(() => ({ cnt: 0 })),
  ]);

  const classification = classifyInFlightOperationalFailure(failureEvent, {
    existingTools: existingToolsRes?.results || [],
    priorSimilarFailures24h: Number(priorSignalsRes?.cnt || 0),
  });

  const signalId = forgeUid('FRG-GAP');
  const signalPayload = {
    stage,
    error_code: errorCode,
    remedy_class: classification.remedy_class,
    employee_id: employeeId,
    capability_gap: sanitizeUntrustedForgeSignal(failureEvent.capability_gap || failureEvent.error_message || '', { maxLen: 240 }).sanitized,
    score: Number.isFinite(Number(failureEvent.score)) ? Number(failureEvent.score) : null,
    occurrences_24h: classification.occurrences_24h,
    matched_existing_tool: classification.matched_existing_tool || null,
    evidence_ids: Array.isArray(failureEvent.evidence_ids) ? failureEvent.evidence_ids.slice(0, 8) : [],
  };

  await db.prepare(
    `INSERT INTO omega_forge_radar_signals
      (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES (?, 'tool_gap', ?, ?, ?, 'OBSERVED', ?, ?, ?)`
  ).bind(
    signalId,
    channelId,
    `inflight:${stage}`,
    classification.remedy_class,
    classification.should_create_forge_proposal ? 1.0 : 0.25,
    JSON.stringify(signalPayload),
    now,
  ).run().catch(() => {});

  let proposalResult = null;
  if (classification.should_create_forge_proposal) {
    // Deduplicate against already-open proposals for the same (channelId, errorCode)
    const openDup = await db.prepare(
      `SELECT id, stage FROM omega_forge_proposals
        WHERE channel_id = ? AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK', 'PRODUCTION', 'LEARNING')
          AND json_extract(metadata_json, '$.source_error_code') = ?
        LIMIT 1`
    ).bind(channelId, errorCode).first().catch(() => null);

    if (openDup?.id) {
      proposalResult = { ok: true, deduplicated: true, proposal_id: openDup.id, stage: openDup.stage };
    } else {
      const targetSlug = errorCode.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 42) || 'tool_gap';
      const lab = classification.recommended_lab || 'intelligence';
      const created = await createForgeProposal(db, {
        channelId,
        lab,
        titleAr: `سد فجوة تشغيلية (${stage}): ${String(failureEvent.capability_gap || errorCode).slice(0, 90)}`,
        summaryAr: `${classification.recommended_action_ar} | التفصيل المرصود: ${signalPayload.capability_gap || errorCode}. التكلفة الإضافية = $0.00.`,
        proposerEmployeeId: employeeId,
        evidenceIds: [signalId, ...(signalPayload.evidence_ids || [])],
        targetToolId: `forge.${lab}.${targetSlug}`,
        metadata: {
          source_signal_id: signalId,
          source_stage: stage,
          source_error_code: errorCode,
          remedy_class: classification.remedy_class,
          target_file_path: `forge/data_tools/${targetSlug}.mjs`,
          pricing_tier: 'free',
          estimated_cost_usd_monthly: 0,
          auto_spend_allowed: false,
        },
      });
      if (created?.ok && created.proposal_id) {
        // Immediately advance through lifecycle to GATE1_IDEA_PENDING and deliver to Founder Telegram
        // (zero daily cap, zero 24h cooldown, non-blocking durable retry on external Telegram failure).
        const delivery = await deliverForgeProposalToFounderImmediately(db, env, created.proposal_id, {
          sendTelegram: failureEvent.sendTelegram !== false,
          fetchImpl: failureEvent.fetchImpl || fetch,
        }).catch((err) => ({ ok: false, status: 'DELIVERY_QUEUED_FOR_RETRY', error: String(err?.message || err) }));
        proposalResult = {
          ok: true,
          deduplicated: false,
          proposal_id: created.proposal_id,
          stage: delivery?.stage || 'GATE1_IDEA_PENDING',
          delivered: Boolean(delivery?.delivered),
          telegram_message_id: delivery?.telegram_message_id || null,
          delivery_status: delivery?.status || null,
          gate1_code: delivery?.code || null,
        };
      }
    }
  }

  return {
    ok: true,
    signal_id: signalId,
    channel_id: channelId,
    stage,
    remedy_class: classification.remedy_class,
    should_create_forge_proposal: classification.should_create_forge_proposal,
    recommended_action_ar: classification.recommended_action_ar,
    matched_existing_tool: classification.matched_existing_tool || null,
    occurrences_24h: classification.occurrences_24h,
    proposal: proposalResult,
    cost_usd: 0,
  };
}

/**
 * Section 09 — Closes the final PRODUCTION -> LEARNING outcome measurement step of FORGE
 * after a Gate 2 approved invention executes in production (recording CANDIDATE experience only).
 */
export async function recordForgeProductionOutcomeMeasurement(db, {
  proposalId,
  toolId = null,
  channelId = 'tamanina_space',
  metricsBefore = {},
  metricsAfter = {},
  verdict = 'OBSERVED_STABLE',
  correlationId = '',
} = {}) {
  if (!db || !proposalId) return { ok: false, code: 'PROPOSAL_ID_REQUIRED' };
  await ensureForgeTables(db);
  const row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(String(proposalId)).first();
  if (!row) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };

  if (row.stage === 'CANARY') {
    await advanceForgeProposalStage(db, row.id, 'PRODUCTION').catch(() => {});
  }
  const refreshed = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(row.id).first();
  if (refreshed?.stage === 'PRODUCTION') {
    await advanceForgeProposalStage(db, row.id, 'LEARNING').catch(() => {});
  }

  const now = cairoNow().iso;
  const runId = forgeUid('FRG-OUT');
  const corr = correlationId || createCorrelationId('FRG-OUT');
  await db.prepare(
    `INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
     VALUES (?, ?, ?, ?, 'OUTCOME_MEASUREMENT', ?, 0, ?, ?)`
  ).bind(
    runId, row.id, toolId || row.target_tool_id || null, row.lab || 'intelligence',
    String(verdict), JSON.stringify({ metrics_before: metricsBefore, metrics_after: metricsAfter }), now,
  ).run().catch(() => {});

  const { recordAutonomousLearning } = await import('./_omega-synapse-layer.js');
  const learnRes = await recordAutonomousLearning(db, {
    channelId,
    employeeId: row.proposer_employee_id || 'AGT-11',
    problemContextAr: `قياس أثر اختراع FORGE في الإنتاج (${row.id}: ${row.title_ar})`,
    lessonAr: `النتيجة المقاسة بعد إطلاق ${row.target_tool_id || row.id} بحكم ${verdict}: قبل=${JSON.stringify(metricsBefore).slice(0, 120)} | بعد=${JSON.stringify(metricsAfter).slice(0, 120)}.`,
    evidenceIds: [row.id, runId],
    confidence: 0.72,
    limitationsAr: 'مرشح خبرة من قياس إنتاجي أولي (CANDIDATE) يخضع للتقييم المستقل.',
    correlationId: corr,
  }).catch(() => ({ ok: false, experience_id: null }));

  return {
    ok: true,
    run_id: runId,
    proposal_id: row.id,
    stage: 'LEARNING',
    verdict,
    learning_experience_id: learnRes?.experience_id || null,
    cost_usd: 0,
  };
}

async function computeForgeProposalFingerprint(channelId, titleAr, targetToolId = '') {
  const norm = (s) => String(s || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const payload = `${String(channelId || 'tamanina_space').trim()}|${norm(titleAr)}|${norm(targetToolId)}`;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  } catch {
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) { h ^= payload.charCodeAt(i); h = Math.imul(h, 16777619); }
    return `fp_${(h >>> 0).toString(16)}`;
  }
}

/**
 * Immediately, durably, and idempotently delivers a FORGE proposal to the Founder on Telegram
 * with zero daily limits, zero 24-hour cooldowns, and zero batching delays.
 *
 * Guarantees:
 *   - Never blocks employee execution (errors persist as FAILED_RETRYABLE for automatic retry).
 *   - Prevents duplicate delivery via atomic `omega_idempotency_keys` claim + `founder_notified_at`.
 *   - Respects external Telegram API HTTP 429 `retry_after` through durable scheduled retry state.
 *   - Immediate delivery NEVER authorizes implementation or deployment (Gate 1 & Gate 2 preserved).
 */
export async function deliverForgeProposalToFounderImmediately(db, env = {}, proposalOrId, {
  fetchImpl = fetch,
  sendTelegram = true,
  nowMs = Date.now(),
} = {}) {
  if (!db) return { ok: false, delivered: false, status: 'DB_UNAVAILABLE', cost_usd: 0 };
  await ensureForgeTables(db);
  const proposalId = typeof proposalOrId === 'string'
    ? proposalOrId
    : String(proposalOrId?.id || proposalOrId?.proposal_id || '').trim();
  if (!proposalId) return { ok: false, delivered: false, status: 'PROPOSAL_ID_REQUIRED', cost_usd: 0 };

  let row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first().catch(() => null);
  if (!row) return { ok: false, delivered: false, status: 'PROPOSAL_NOT_FOUND', proposal_id: proposalId, cost_usd: 0 };

  // Walk stage cleanly to GATE1_IDEA_PENDING if currently earlier in lifecycle (no daily cap!).
  const walkOrder = ['DISCOVERY', 'RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL', 'GATE1_IDEA_PENDING'];
  const curIdx = walkOrder.indexOf(row.stage);
  if (curIdx >= 0 && curIdx < walkOrder.length - 1) {
    for (let i = curIdx + 1; i < walkOrder.length; i++) {
      await advanceForgeProposalStage(db, proposalId, walkOrder[i]).catch(() => {});
    }
    row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first().catch(() => row);
  }

  // Already delivered -> strict duplicate prevention!
  const existingMeta = extractJsonSafe(row.metadata_json || '{}') || {};
  if (row.founder_notified_at) {
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      already_notified: true,
      status: 'ALREADY_DELIVERED_DEDUPLICATED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: existingMeta.gate1_telegram_message_id || null,
      founder_notified_at: row.founder_notified_at,
      cost_usd: 0,
    };
  }

  const idemKey = `forge-g1-notify:${proposalId}`;
  const nowIso = new Date(nowMs).toISOString();
  const staleClaimIso = new Date(nowMs - 2 * 60 * 1000).toISOString();
  const corrId = createCorrelationId('FRG-G1-DLV');

  // Check existing durable delivery claim (handles concurrent workers, 429 retry_after, and worker restarts)
  let priorClaim = await db.prepare(
    `SELECT status, response_json, updated_at FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  if (priorClaim?.status === 'COMPLETED') {
    const parsedPrev = extractJsonSafe(priorClaim.response_json || '{}') || {};
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      already_notified: true,
      status: 'ALREADY_DELIVERED_DEDUPLICATED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: parsedPrev.telegram_message_id || null,
      cost_usd: 0,
    };
  }

  if (priorClaim?.status === 'FAILED_RETRYABLE') {
    const prevState = extractJsonSafe(priorClaim.response_json || '{}') || {};
    const nextRetryMs = prevState.next_retry_at ? Date.parse(prevState.next_retry_at) : 0;
    if (Number.isFinite(nextRetryMs) && nextRetryMs > nowMs) {
      return {
        ok: true,
        delivered: false,
        retry_scheduled: true,
        status: 'DEFERRED_EXTERNAL_TELEGRAM_RATE_LIMIT',
        proposal_id: proposalId,
        stage: row.stage,
        retry_after_sec: Math.max(1, Math.ceil((nextRetryMs - nowMs) / 1000)),
        next_retry_at: prevState.next_retry_at,
        cost_usd: 0,
      };
    }
  }

  // Atomic claim (insert if new, or reclaim FAILED_RETRYABLE / stale crashed IN_PROGRESS > 2m)
  let claimAcquired = false;
  let retryCount = 0;
  if (!priorClaim) {
    const ins = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'forge_gate1_notification', ?, ?, 'IN_PROGRESS', ?, ?, ?)`
    ).bind(idemKey, row.channel_id || 'tamanina_space', corrId, JSON.stringify({ proposal_id: proposalId, retry_count: 0 }), nowIso, nowIso).run().catch(() => null);
    claimAcquired = Boolean(ins?.success && Number(ins?.meta?.changes || 0) === 1);
  } else if (priorClaim.status === 'FAILED_RETRYABLE' || (priorClaim.status === 'IN_PROGRESS' && String(priorClaim.updated_at || '') < staleClaimIso)) {
    const prevState = extractJsonSafe(priorClaim.response_json || '{}') || {};
    retryCount = Number(prevState.retry_count || 0);
    const upd = await db.prepare(
      `UPDATE omega_idempotency_keys
          SET status = 'IN_PROGRESS', correlation_id = ?, updated_at = ?
        WHERE idempotency_key = ? AND status = ? AND updated_at = ?`
    ).bind(corrId, nowIso, idemKey, priorClaim.status, priorClaim.updated_at).run().catch(() => null);
    claimAcquired = Boolean(upd?.success && Number(upd?.meta?.changes || 0) === 1);
  }

  if (!claimAcquired) {
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      status: 'DELIVERY_IN_PROGRESS_BY_PEER_WORKER',
      proposal_id: proposalId,
      stage: row.stage,
      cost_usd: 0,
    };
  }

  const botToken = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(configuredPrivateFounderChat(env) || env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
  if (!sendTelegram || !botToken || !chatId) {
    const reason = !sendTelegram ? 'SKIPPED_SUPPRESSED' : 'MISSING_TELEGRAM_CREDENTIALS';
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
    ).bind(JSON.stringify({ proposal_id: proposalId, retry_count: retryCount, last_error: reason }), nowIso, idemKey).run().catch(() => {});
    return {
      ok: true,
      delivered: false,
      retry_scheduled: true,
      status: reason,
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: null,
      cost_usd: 0,
    };
  }

  const card = buildForgeGate1TelegramMessage(row);
  let resp = null;
  let fetchError = null;
  try {
    resp = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: card.text,
        parse_mode: card.parse_mode,
        reply_markup: card.reply_markup,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    fetchError = String(err?.message || err);
  }

  const payload = resp ? await resp.json().catch(() => null) : null;
  if (resp?.ok && payload?.ok && payload?.result?.message_id) {
    const telegramMessageId = Number(payload.result.message_id);
    const updatedMeta = {
      ...existingMeta,
      gate1_telegram_message_id: telegramMessageId,
      gate1_delivered_at_utc: nowIso,
    };
    await db.prepare(
      `UPDATE omega_forge_proposals
          SET founder_notified_at = ?, metadata_json = ?, updated_at = ?
        WHERE id = ?`
    ).bind(nowIso, JSON.stringify(updatedMeta), nowIso, proposalId).run().catch(() => {});
    await db.prepare(
      `UPDATE omega_idempotency_keys
          SET status = 'COMPLETED', response_json = ?, updated_at = ?
        WHERE idempotency_key = ?`
    ).bind(JSON.stringify({
      proposal_id: proposalId,
      telegram_message_id: telegramMessageId,
      notified_at: nowIso,
      retry_count: retryCount,
    }), nowIso, idemKey).run().catch(() => {});
    await writeOmegaAuditLog(db, {
      actor: row.proposer_employee_id || 'forge_core',
      action: 'FORGE_PROPOSAL_DELIVERED_TO_FOUNDER',
      channelId: row.channel_id || 'tamanina_space',
      correlationId: corrId,
      outcome: 'SENT_VERIFIED',
      detail: {
        proposal_id: proposalId,
        target_tool_id: row.target_tool_id || null,
        proposer_employee_id: row.proposer_employee_id || null,
        telegram_message_id: telegramMessageId,
        retry_count: retryCount,
      },
    }).catch(() => {});
    return {
      ok: true,
      delivered: true,
      deduplicated: false,
      status: 'SENT_VERIFIED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: telegramMessageId,
      founder_notified_at: nowIso,
      cost_usd: 0,
    };
  }

  // Handle external Telegram API HTTP 429 rate limit or transient failure durably (NEVER drop proposal!)
  const httpStatus = Number(resp?.status || 0);
  const isRateLimited = httpStatus === 429;
  const retryAfterSec = isRateLimited
    ? Math.max(1, Number(payload?.parameters?.retry_after || 5))
    : Math.min(300, Math.pow(2, Math.min(6, retryCount + 1)) * 5);
  const nextRetryAt = new Date(nowMs + retryAfterSec * 1000).toISOString();
  const errSummary = fetchError || payload?.description || `TELEGRAM_HTTP_${httpStatus || 0}`;

  await db.prepare(
    `UPDATE omega_idempotency_keys
        SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
      WHERE idempotency_key = ?`
  ).bind(JSON.stringify({
    proposal_id: proposalId,
    retry_count: retryCount + 1,
    http_status: httpStatus,
    rate_limited: isRateLimited,
    retry_after_sec: retryAfterSec,
    next_retry_at: nextRetryAt,
    last_error: String(errSummary).slice(0, 200),
  }), nowIso, idemKey).run().catch(() => {});

  await writeOmegaAuditLog(db, {
    actor: row.proposer_employee_id || 'forge_core',
    action: isRateLimited ? 'FORGE_PROPOSAL_TELEGRAM_429_RETRY_SCHEDULED' : 'FORGE_PROPOSAL_DELIVERY_RETRY_SCHEDULED',
    channelId: row.channel_id || 'tamanina_space',
    correlationId: corrId,
    outcome: 'FAILED_RETRYABLE',
    detail: {
      proposal_id: proposalId,
      http_status: httpStatus,
      retry_after_sec: retryAfterSec,
      next_retry_at: nextRetryAt,
      retry_count: retryCount + 1,
      error: String(errSummary).slice(0, 180),
    },
  }).catch(() => {});

  return {
    ok: true,
    delivered: false,
    retry_scheduled: true,
    rate_limited: isRateLimited,
    status: isRateLimited ? 'TELEGRAM_RATE_LIMITED_RETRY_SCHEDULED' : 'DELIVERY_FAILED_RETRY_SCHEDULED',
    proposal_id: proposalId,
    stage: row.stage,
    retry_after_sec: retryAfterSec,
    next_retry_at: nextRetryAt,
    error: errSummary,
    cost_usd: 0,
  };
}

function normalizeForgeSemanticTokens(text = '') {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0621-\u064A]+/g, ' ')
    .trim();
  const stop = new Set(['في', 'من', 'على', 'الي', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'أداة', 'اداه', 'مقترح', 'تحسين', 'تطوير', 'نظام', 'جديد', 'جديده', 'the', 'and', 'for', 'with', 'tool']);
  const stemWord = (raw) => {
    let w = raw;
    if (/^[وبلفك]ال/.test(w) && w.length >= 6) w = w.slice(3);
    else if (w.startsWith('ال') && w.length >= 5) w = w.slice(2);
    else if (/^[وبلفك]/.test(w) && w.length >= 5 && /[\u0621-\u064A]/.test(w[0])) w = w.slice(1);
    return w;
  };
  return new Set(
    cleaned
      .split(/\s+/)
      .map(stemWord)
      .filter((w) => (/[0-9]/.test(w) || w.length >= 3) && !stop.has(w)),
  );
}

export function computeForgeProposalSemanticSimilarity(aText = '', bText = '') {
  const a = normalizeForgeSemanticTokens(aText);
  const b = normalizeForgeSemanticTokens(bText);
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Institution-wide entrypoint allowing ANY of the 16 employees (AGT-01..AGT-16) to
 * independently propose an invention, tool, architectural improvement, or new capability
 * at any time with immediate durable Founder Telegram delivery (zero daily cap / zero 24h wait).
 * Duplicate proposals (exact fingerprint OR high semantic similarity >= 0.72 against open proposals)
 * are cleanly deduplicated without duplicate Telegram notifications.
 */
export async function proposeAndDeliverForgeInvention(db, env = {}, {
  channelId = 'tamanina_space',
  lab = 'intelligence',
  proposerEmployeeId = 'AGT-01',
  titleAr,
  problemOrOpportunityAr = '',
  summaryAr = '',
  expectedBenefitAr = '',
  technicalFeasibilityAr = '',
  requiredResourcesAr = '',
  risksAndLimitationsAr = '',
  pricingTier = 'free',
  estimatedCostUsdMonthly = 0,
  evidenceIds = [],
  targetToolId = null,
  metadata = {},
} = {}, {
  fetchImpl = fetch,
  sendTelegram = true,
  nowMs = Date.now(),
} = {}) {
  await ensureForgeTables(db);
  const cleanTitle = String(titleAr || '').trim();
  const cleanSummary = String(summaryAr || problemOrOpportunityAr || expectedBenefitAr || '').trim();
  if (!cleanTitle || !cleanSummary) {
    return { ok: false, code: 'PROPOSAL_FIELDS_REQUIRED', cost_usd: 0 };
  }
  const safeLab = ['cinema', 'intelligence', 'competitive'].includes(String(lab || '').toLowerCase())
    ? String(lab).toLowerCase()
    : 'intelligence';
  const fingerprint = await computeForgeProposalFingerprint(channelId, cleanTitle, targetToolId || '');

  // 1) Deduplicate exact fingerprint match against open proposals
  let dup = await db.prepare(
    `SELECT id, stage, title_ar, summary_ar, target_tool_id, founder_notified_at, metadata_json
       FROM omega_forge_proposals
      WHERE channel_id = ?
        AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK')
        AND json_extract(metadata_json, '$.proposal_fingerprint') = ?
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, fingerprint).first().catch(() => null);
  let dedupMode = dup?.id ? 'EXACT_FINGERPRINT' : null;
  let dedupSimilarity = dup?.id ? 1.0 : 0;

  // 2) Semantic deduplication against recent open proposals (prevents rephrased duplicate Telegram cards
  //    while allowing distinct proposals immediately with zero daily cap!)
  if (!dup?.id) {
    const openRows = (await db.prepare(
      `SELECT id, stage, title_ar, summary_ar, target_tool_id, founder_notified_at, metadata_json
         FROM omega_forge_proposals
        WHERE channel_id = ?
          AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK')
        ORDER BY created_at DESC LIMIT 40`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const candCombined = `${cleanTitle} ${cleanSummary}`;
    const normTarget = String(targetToolId || '').trim().toLowerCase();
    for (const row of openRows) {
      const rowTarget = String(row.target_tool_id || '').trim().toLowerCase();
      // Two proposals explicitly targeting DIFFERENT tool IDs are distinct capabilities, never semantic duplicates!
      if (normTarget && rowTarget && normTarget !== rowTarget) continue;
      const titleSim = computeForgeProposalSemanticSimilarity(cleanTitle, row.title_ar || '');
      const fullSim = computeForgeProposalSemanticSimilarity(candCombined, `${row.title_ar || ''} ${row.summary_ar || ''}`);
      const bestSim = Math.max(titleSim, fullSim);
      const sameTool = Boolean(normTarget && rowTarget === normTarget);
      if (bestSim >= 0.72 || (sameTool && bestSim >= 0.55)) {
        dup = row;
        dedupMode = 'SEMANTIC_SIMILARITY';
        dedupSimilarity = Number(bestSim.toFixed(3));
        break;
      }
    }
  }

  if (dup?.id) {
    const dupMeta = extractJsonSafe(dup.metadata_json || '{}') || {};
    // If duplicate was created earlier but interrupted before Telegram delivery, complete its delivery now without creating a 2nd row!
    if (!dup.founder_notified_at) {
      const recoveryDelivery = await deliverForgeProposalToFounderImmediately(db, env, dup.id, { fetchImpl, sendTelegram, nowMs })
        .catch(() => ({ ok: false, delivered: false, status: 'RETRY_SCHEDULED' }));
      return {
        ok: true,
        deduplicated: true,
        dedup_mode: dedupMode,
        semantic_similarity: dedupSimilarity,
        proposal_id: dup.id,
        stage: recoveryDelivery.stage || dup.stage,
        delivery: recoveryDelivery,
        telegram_message_id: recoveryDelivery.telegram_message_id || null,
        cost_usd: 0,
      };
    }
    return {
      ok: true,
      deduplicated: true,
      dedup_mode: dedupMode,
      semantic_similarity: dedupSimilarity,
      proposal_id: dup.id,
      stage: dup.stage,
      delivery: {
        ok: true,
        delivered: false,
        deduplicated: true,
        status: 'ALREADY_DELIVERED_DEDUPLICATED',
        telegram_message_id: dupMeta.gate1_telegram_message_id || null,
      },
      telegram_message_id: dupMeta.gate1_telegram_message_id || null,
      cost_usd: 0,
    };
  }

  const fullMetadata = {
    ...(metadata && typeof metadata === 'object' ? metadata : {}),
    proposal_fingerprint: fingerprint,
    problem_or_opportunity_ar: String(problemOrOpportunityAr || cleanSummary).slice(0, 320),
    business_impact_ar: String(expectedBenefitAr || '').slice(0, 260),
    technical_feasibility_ar: String(technicalFeasibilityAr || '').slice(0, 260),
    required_resources_ar: String(requiredResourcesAr || '').slice(0, 180),
    risks_and_limitations_ar: String(risksAndLimitationsAr || '').slice(0, 260),
    pricing_tier: String(pricingTier || 'free'),
    estimated_cost_usd_monthly: Math.max(0, Number(estimatedCostUsdMonthly || 0)),
    auto_spend_allowed: false,
  };

  const created = await createForgeProposal(db, {
    channelId,
    lab: safeLab,
    titleAr: cleanTitle,
    summaryAr: cleanSummary,
    proposerEmployeeId,
    evidenceIds: Array.isArray(evidenceIds) ? evidenceIds : [],
    targetToolId,
    metadata: fullMetadata,
  });
  if (!created?.ok || !created.proposal_id) return { ok: false, code: created?.code || 'PROPOSAL_CREATE_FAILED', cost_usd: 0 };

  // Non-blocking immediate delivery: any Telegram outage/429 schedules durable retry without failing proposal creation!
  const delivery = await deliverForgeProposalToFounderImmediately(db, env, created.proposal_id, { fetchImpl, sendTelegram, nowMs })
    .catch((err) => ({ ok: true, delivered: false, retry_scheduled: true, status: 'DELIVERY_FAILED_RETRY_SCHEDULED', error: String(err?.message || err) }));

  return {
    ok: true,
    deduplicated: false,
    proposal_id: created.proposal_id,
    stage: delivery?.stage || 'GATE1_IDEA_PENDING',
    delivery,
    telegram_message_id: delivery?.telegram_message_id || null,
    cost_usd: 0,
  };
}

/**
 * Automatically delivers ALL legitimate pending/unnotified FORGE proposals (both `PROPOSAL`
 * and interrupted/429-queued `GATE1_IDEA_PENDING` rows with `founder_notified_at IS NULL`,
 * including historical pending proposals such as `FRG-PRP-8F796A3A`).
 * Zero daily cap, zero 24-hour wait, respects external Telegram HTTP 429 `retry_after`.
 */
export async function drainQueuedForgeProposalsToGate1(db, env = {}, {
  channelId = 'tamanina_space',
  fetchImpl = fetch,
  sendTelegram = true,
  limit = 20,
  nowMs = Date.now(),
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE', cost_usd: 0 };
  await ensureForgeTables(db);
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 20)));
  const pendingRows = (await db.prepare(
    `SELECT * FROM omega_forge_proposals
      WHERE channel_id = ?
        AND stage IN ('PROPOSAL', 'GATE1_IDEA_PENDING')
        AND founder_notified_at IS NULL
        AND title_ar NOT LIKE 'اختبار حي%'
      ORDER BY created_at ASC
      LIMIT ?`
  ).bind(channelId, safeLimit).all().catch(() => ({ results: [] })))?.results || [];

  if (pendingRows.length === 0) {
    return {
      ok: true,
      status: 'NO_QUEUED_PROPOSALS',
      promoted_proposal_id: null,
      promoted_proposal_ids: [],
      delivered_count: 0,
      deliveries: [],
      cost_usd: 0,
    };
  }

  const deliveries = [];
  const promotedIds = [];
  let rateLimitedHit = false;
  for (const prop of pendingRows) {
    const dlv = await deliverForgeProposalToFounderImmediately(db, env, prop.id, {
      fetchImpl,
      sendTelegram,
      nowMs,
    }).catch((err) => ({ ok: false, delivered: false, proposal_id: prop.id, status: 'DELIVERY_ERROR', error: String(err?.message || err) }));
    deliveries.push(dlv);
    if (dlv?.delivered) promotedIds.push(prop.id);
    if (dlv?.rate_limited) {
      rateLimitedHit = true;
      break; // Respect Telegram's external retry_after immediately; remaining items stay queued for next tick
    }
  }

  const firstDelivered = deliveries.find((d) => d?.delivered) || deliveries[0] || null;
  return {
    ok: true,
    status: promotedIds.length > 0
      ? 'PROMOTED_TO_GATE1_IDEA_PENDING'
      : (rateLimitedHit ? 'TELEGRAM_RATE_LIMITED_RETRY_SCHEDULED' : (firstDelivered?.status || 'RETRY_SCHEDULED')),
    promoted_proposal_id: promotedIds[0] || null,
    promoted_proposal_ids: promotedIds,
    delivered_count: promotedIds.length,
    pending_scanned: pendingRows.length,
    rate_limited: rateLimitedHit,
    telegram_status: firstDelivered?.status || null,
    telegram_message_id: firstDelivered?.telegram_message_id || null,
    deliveries,
    cost_usd: 0,
  };
}
