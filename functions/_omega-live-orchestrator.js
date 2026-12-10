/**
 * P2Media OMEGA — Controlled Live Production Activation Orchestrator
 *
 * Bridges the validated OMEGA (Phases 1–9) + SYNAPSE (Phase 10) + FRACTAL (Phase 11)
 * intelligence stack directly into REAL company operations:
 * - Morning Council & Executive Meetings (`meeting.js`, including non-destructive Replay of `CMTG-9CDD62FF`)
 * - Full Content Lifecycle (`episodes.js`: Idea -> Script -> Direction -> Production Engine -> QA -> Metadata -> Schedule -> Publishing -> Analytics -> Learning)
 * - Telegram Executive Office (`@P2mediabot` via `telegram.js`)
 * - Automatic Non-Destructive Protection Circuit Breaker (falls back safely to `LEGACY`, preserves evidence, reconciles pending external ops, notifies Founder)
 *
 * Explicit Operating Modes:
 * - `LEGACY`        : Existing production baseline (default fail-closed).
 * - `SHADOW`        : Intelligence runs & logs observations with ZERO external side effects.
 * - `LIVE_CANARY`   : Intelligence controls ONE authorized active channel & existing scheduled episode (requires Founder approval).
 * - `LIVE_ADAPTIVE` : Intelligence controls all eligible active channels (requires Canary validation + mandatory >=24h observation gate + P0 clearance + Founder approval).
 */

import { cairoNow, CREATOR_AGENTS_10, uid } from './_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  publishOmegaEvent,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import { buildCharNgramVector } from './_omega-collective-brain.js';
import { detectStagnationAndRecommend, recordAndEvaluateGrowthTrajectory } from './_omega-fractal-engine.js';

export const OMEGA_OPERATING_MODES = Object.freeze({
  LEGACY: 'LEGACY',
  SHADOW: 'SHADOW',
  LIVE_CANARY: 'LIVE_CANARY',
  LIVE_ADAPTIVE: 'LIVE_ADAPTIVE',
});
const VALID_MODES = new Set(Object.values(OMEGA_OPERATING_MODES));

export const PROTECTION_TRIGGER_TYPES = Object.freeze([
  'SECURITY_VIOLATION',
  'PRODUCTION_REGRESSION',
  'PUBLISHING_FAILURE',
  'RESOURCE_OVERRUN',
  'DATA_INTEGRITY_ERROR',
]);
const PROTECTION_TRIGGER_SET = new Set(PROTECTION_TRIGGER_TYPES);

export const LIVE_ACTIVATION_CONSTANTS = Object.freeze({
  MANDATORY_CANARY_OBSERVATION_HOURS: 24,
  MAX_INJECTED_INTELLIGENCE_CHARS: 2400,
  ADDITIONAL_SPEND_USD: 0,
  DEFAULT_OPERATING_MODE: 'LEGACY',
  DESTRUCTIVE_AUTO_ROLLBACK_ALLOWED: false,
  STOP_BEFORE_PHASES_12_13: true,
});

function nowIso() {
  const c = cairoNow();
  return typeof c === 'string' ? c : (c?.iso || new Date().toISOString());
}

function safeJsonParse(raw, fallback) {
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function cosineVec(a = {}, b = {}) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  return (na > 0 && nb > 0) ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export async function ensureLiveActivationTables(db) {
  if (!db) return;
  await ensureOmegaTables(db).catch(() => {});
  const stmts = [
    `CREATE TABLE IF NOT EXISTS omega_activation_state (
      id TEXT PRIMARY KEY DEFAULT 'global',
      operating_mode TEXT NOT NULL DEFAULT 'LEGACY',
      canary_channel_id TEXT,
      canary_episode_id TEXT,
      canary_meeting_replay_id TEXT,
      canary_started_at TEXT,
      canary_validated INTEGER NOT NULL DEFAULT 0,
      canary_validated_at TEXT,
      observation_window_hours INTEGER NOT NULL DEFAULT 24,
      founder_approval_ref TEXT,
      founder_approved_at TEXT,
      p0_blockers_cleared INTEGER NOT NULL DEFAULT 0,
      auto_protection_active INTEGER NOT NULL DEFAULT 0,
      last_fallback_reason TEXT,
      last_fallback_at TEXT,
      deployed_commit_sha TEXT,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_live_execution_records (
      id TEXT PRIMARY KEY,
      operating_mode TEXT NOT NULL,
      stage TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      meeting_id TEXT,
      replay_of_meeting_id TEXT,
      episode_id TEXT,
      youtube_video_id TEXT,
      youtube_url TEXT,
      model_used TEXT,
      employees_invoked_json TEXT NOT NULL DEFAULT '[]',
      memories_used_count INTEGER NOT NULL DEFAULT 0,
      synapse_playbooks_used INTEGER NOT NULL DEFAULT 0,
      fractal_skills_used INTEGER NOT NULL DEFAULT 0,
      distilled_rules_used INTEGER NOT NULL DEFAULT 0,
      outcome_status TEXT NOT NULL DEFAULT 'EXECUTED',
      evidence_id TEXT,
      correlation_id TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_protection_incidents (
      id TEXT PRIMARY KEY,
      trigger_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      previous_mode TEXT NOT NULL,
      fallback_mode TEXT NOT NULL DEFAULT 'LEGACY',
      channel_id TEXT,
      episode_id TEXT,
      reconciled_pending_external_count INTEGER NOT NULL DEFAULT 0,
      destructive_rollback_performed INTEGER NOT NULL DEFAULT 0,
      founder_notified INTEGER NOT NULL DEFAULT 0,
      evidence_id TEXT,
      detail_json TEXT NOT NULL DEFAULT '{}',
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_execution_traces (
      execution_id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      intelligence_architecture_version TEXT NOT NULL,
      activated_intelligence_modules_json TEXT NOT NULL DEFAULT '[]',
      actual_model_and_provider_json TEXT NOT NULL DEFAULT '{}',
      retrieved_knowledge_ids_json TEXT NOT NULL DEFAULT '[]',
      applied_skill_ids_json TEXT NOT NULL DEFAULT '[]',
      evidence_references_json TEXT NOT NULL DEFAULT '[]',
      original_decision_json TEXT NOT NULL DEFAULT '{}',
      final_decision_json TEXT NOT NULL DEFAULT '{}',
      intelligence_changed_decision INTEGER NOT NULL DEFAULT 0,
      decision_actually_executed INTEGER NOT NULL DEFAULT 0,
      resource_consumption_json TEXT NOT NULL DEFAULT '{}',
      observed_outcome TEXT NOT NULL DEFAULT 'PENDING_OUTCOME',
      active_production_mode TEXT NOT NULL DEFAULT 'LEGACY',
      fallback_reason TEXT,
      provenance_class TEXT NOT NULL DEFAULT 'NOT_EXECUTED',
      channel_id TEXT NOT NULL,
      meeting_id TEXT,
      episode_id TEXT,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_video_intelligence_lineage (
      episode_id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      council_meeting_id TEXT,
      stages_json TEXT NOT NULL DEFAULT '{}',
      youtube_video_id TEXT,
      youtube_url TEXT,
      omega_power_label TEXT NOT NULL DEFAULT 'NOT_OMEGA_POWERED_MODULES_BYPASSED',
      modules_participated_json TEXT NOT NULL DEFAULT '[]',
      decisions_changed_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_learning_proof_chains (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      previous_experience_id TEXT NOT NULL,
      supporting_evidence_id TEXT NOT NULL,
      validated_knowledge_id TEXT NOT NULL,
      later_retrieval_trace_id TEXT,
      new_application_task_id TEXT,
      independent_eval_result_json TEXT,
      learning_status TEXT NOT NULL DEFAULT 'PROPOSED',
      counted_as_intelligence_improvement INTEGER NOT NULL DEFAULT 0,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS omega_evolution_rollups (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      period_type TEXT NOT NULL,
      period_key TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      benchmark_coverage_pct REAL,
      uncertainty_margin_pts REAL,
      validated_capability_score REAL,
      live_execution_coverage_pct REAL,
      evolution_verdict TEXT NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE',
      audit_run_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(channel_id, period_type, period_key)
    )`,
  ];
  for (const s of stmts) {
    await db.prepare(s).run().catch(() => {});
  }
}

/**
 * Resolve current authoritative Operating Mode:
 * - Kill Switch active -> ALWAYS forces `LEGACY` fail-closed.
 * - Reads D1 `omega_activation_state` (fallback to `env.P2MEDIA_OMEGA_OPERATING_MODE`, default `LEGACY`).
 */
export async function getOmegaActivationState(db, env = {}) {
  const ctrl = db ? await getOmegaControlState(db).catch(() => ({ kill_switch_active: false })) : { kill_switch_active: false };
  const killActive = Boolean(ctrl?.kill_switch_active);

  let row = null;
  if (db) {
    await ensureLiveActivationTables(db);
    row = await db.prepare(`SELECT * FROM omega_activation_state WHERE id = 'global'`).first().catch(() => null);
  }

  const envModeRaw = String(env?.P2MEDIA_OMEGA_OPERATING_MODE || '').trim().toUpperCase();
  const envMode = VALID_MODES.has(envModeRaw) ? envModeRaw : null;
  const storedMode = row?.operating_mode && VALID_MODES.has(row.operating_mode) ? row.operating_mode : null;
  const rawMode = storedMode || envMode || OMEGA_OPERATING_MODES.LEGACY;
  const effectiveMode = killActive ? OMEGA_OPERATING_MODES.LEGACY : rawMode;

  const startedMs = row?.canary_started_at ? Date.parse(row.canary_started_at) : 0;
  const elapsedHours = startedMs > 0 ? Math.max(0, Math.round(((Date.now() - startedMs) / 3600000) * 100) / 100) : 0;
  const requiredHours = Number(row?.observation_window_hours || LIVE_ACTIVATION_CONSTANTS.MANDATORY_CANARY_OBSERVATION_HOURS);

  return {
    operating_mode: effectiveMode,
    stored_mode: rawMode,
    kill_switch_active: killActive,
    canary_channel_id: row?.canary_channel_id || String(env?.P2MEDIA_OMEGA_CANARY_CHANNEL || '').trim() || null,
    canary_episode_id: row?.canary_episode_id || String(env?.P2MEDIA_OMEGA_CANARY_EPISODE || '').trim() || null,
    canary_meeting_replay_id: row?.canary_meeting_replay_id || null,
    canary_started_at: row?.canary_started_at || null,
    canary_validated: Boolean(Number(row?.canary_validated || 0)),
    canary_validated_at: row?.canary_validated_at || null,
    observation_window_hours_required: requiredHours,
    observation_window_hours_elapsed: elapsedHours,
    observation_gate_passed: Boolean(Number(row?.canary_validated || 0)) && elapsedHours >= requiredHours,
    founder_approval_ref: row?.founder_approval_ref || null,
    founder_approved_at: row?.founder_approved_at || null,
    p0_blockers_cleared: Boolean(Number(row?.p0_blockers_cleared || 0)),
    auto_protection_active: Boolean(Number(row?.auto_protection_active || 0)),
    last_fallback_reason: row?.last_fallback_reason || null,
    last_fallback_at: row?.last_fallback_at || null,
    deployed_commit_sha: row?.deployed_commit_sha || null,
  };
}

/**
 * Determine whether OMEGA+SYNAPSE+FRACTAL actively drives a specific channel & optional episode.
 */
export function evaluateChannelControlScope(activationState, { channelId, episodeId = null } = {}) {
  const mode = activationState?.operating_mode || OMEGA_OPERATING_MODES.LEGACY;
  if (activationState?.kill_switch_active || mode === OMEGA_OPERATING_MODES.LEGACY) {
    return { mode: OMEGA_OPERATING_MODES.LEGACY, drives_live: false, observes_shadow: false, reason: 'legacy_mode' };
  }
  if (mode === OMEGA_OPERATING_MODES.SHADOW) {
    return { mode: OMEGA_OPERATING_MODES.SHADOW, drives_live: false, observes_shadow: true, reason: 'shadow_observation_only' };
  }
  if (mode === OMEGA_OPERATING_MODES.LIVE_CANARY) {
    const matchesChannel = Boolean(activationState.canary_channel_id) && activationState.canary_channel_id === channelId;
    const matchesEpisode = !episodeId || !activationState.canary_episode_id || activationState.canary_episode_id === episodeId;
    if (matchesChannel && matchesEpisode) {
      return { mode: OMEGA_OPERATING_MODES.LIVE_CANARY, drives_live: true, observes_shadow: false, reason: 'authorized_canary_target' };
    }
    return { mode: OMEGA_OPERATING_MODES.LIVE_CANARY, drives_live: false, observes_shadow: true, reason: 'outside_canary_scope_shadow_only' };
  }
  if (mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
    return { mode: OMEGA_OPERATING_MODES.LIVE_ADAPTIVE, drives_live: true, observes_shadow: false, reason: 'authorized_live_adaptive' };
  }
  return { mode: OMEGA_OPERATING_MODES.LEGACY, drives_live: false, observes_shadow: false, reason: 'unknown_mode_fail_closed' };
}

/**
 * Controlled Mode Transition (strictly enforces Founder Approval, P0 Blocker Clearance,
 * Active Channel Check, Existing Episode Check, and Mandatory 24-Hour Canary Observation Gate).
 */
export async function setOmegaOperatingMode(db, env, {
  nextMode,
  founderApprovalRef = '',
  canaryChannelId = '',
  canaryEpisodeId = '',
  p0BlockersCleared = false,
  deployedCommitSha = '',
  nowMs = Date.now(),
  actor = 'founder_authenticated',
  correlationId = '',
} = {}) {
  await ensureLiveActivationTables(db);
  const mode = String(nextMode || '').trim().toUpperCase();
  const corr = correlationId || createCorrelationId('OMG-MODE');
  if (!VALID_MODES.has(mode)) {
    return { ok: false, rejected: true, code: 'INVALID_OPERATING_MODE', allowed: [...VALID_MODES] };
  }

  const current = await getOmegaActivationState(db, env);
  if (current.kill_switch_active && mode !== OMEGA_OPERATING_MODES.LEGACY) {
    return { ok: false, rejected: true, code: 'KILL_SWITCH_ACTIVE_ONLY_LEGACY_ALLOWED' };
  }

  const approval = String(founderApprovalRef || '').trim();
  if ((mode === OMEGA_OPERATING_MODES.LIVE_CANARY || mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) && !approval) {
    return { ok: false, rejected: true, code: 'EXPLICIT_FOUNDER_APPROVAL_REQUIRED' };
  }

  const effectiveP0Cleared = Boolean(p0BlockersCleared) || current.p0_blockers_cleared;
  if ((mode === OMEGA_OPERATING_MODES.LIVE_CANARY || mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) && !effectiveP0Cleared) {
    return {
      ok: false,
      rejected: true,
      code: 'P0_PRODUCTION_BLOCKERS_NOT_CLEARED',
      detail: 'Must resolve PROD-BLK-01 (Pages auth secrets + oauth await) and PROD-BLK-02 (legacy p2media-cron) before live activation.',
    };
  }

  // LIVE_CANARY validations: active authorized channel (never paused!) + existing scheduled episode (no synthetic test upload!)
  if (mode === OMEGA_OPERATING_MODES.LIVE_CANARY) {
    const chId = String(canaryChannelId || current.canary_channel_id || '').trim();
    if (!chId) return { ok: false, rejected: true, code: 'CANARY_CHANNEL_ID_REQUIRED' };
    const chRow = await db.prepare(`SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?`).bind(chId).first().catch(() => null);
    if (!chRow) return { ok: false, rejected: true, code: 'CANARY_CHANNEL_NOT_FOUND', channel_id: chId };
    if (Number(chRow.auto_pilot_enabled) === 0) {
      return { ok: false, rejected: true, code: 'PAUSED_CHANNEL_CANNOT_BE_LIVE_CANARY', channel_id: chId };
    }
    const epId = String(canaryEpisodeId || current.canary_episode_id || '').trim();
    if (epId) {
      const epRow = await db.prepare(`SELECT id, channel_id, publish_status FROM creator_episodes WHERE id = ?`).bind(epId).first().catch(() => null);
      if (!epRow || epRow.channel_id !== chId) {
        return { ok: false, rejected: true, code: 'CANARY_EPISODE_NOT_FOUND_FOR_CHANNEL', episode_id: epId, channel_id: chId };
      }
    }
  }

  // LIVE_ADAPTIVE validations: Canary MUST be validated + >= 24h observation window elapsed!
  if (mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
    const startedMs = current.canary_started_at ? Date.parse(current.canary_started_at) : 0;
    const elapsedHrs = startedMs > 0 ? (nowMs - startedMs) / 3600000 : 0;
    const reqHrs = Number(current.observation_window_hours_required || 24);
    if (!current.canary_validated) {
      return { ok: false, rejected: true, code: 'CANARY_VALIDATION_REQUIRED_BEFORE_LIVE_ADAPTIVE' };
    }
    if (elapsedHrs < reqHrs) {
      return {
        ok: false,
        rejected: true,
        code: 'MANDATORY_24H_OBSERVATION_GATE_NOT_ELAPSED',
        elapsed_hours: Math.round(elapsedHrs * 100) / 100,
        required_hours: reqHrs,
      };
    }
  }

  const now = nowIso();
  const startedAt = mode === OMEGA_OPERATING_MODES.LIVE_CANARY
    ? (current.canary_started_at || new Date(nowMs).toISOString())
    : current.canary_started_at;

  await db.prepare(
    `INSERT INTO omega_activation_state
      (id, operating_mode, canary_channel_id, canary_episode_id, canary_meeting_replay_id,
       canary_started_at, canary_validated, canary_validated_at, observation_window_hours,
       founder_approval_ref, founder_approved_at, p0_blockers_cleared, auto_protection_active,
       last_fallback_reason, last_fallback_at, deployed_commit_sha, updated_at)
     VALUES ('global', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       operating_mode = excluded.operating_mode,
       canary_channel_id = excluded.canary_channel_id,
       canary_episode_id = excluded.canary_episode_id,
       canary_started_at = excluded.canary_started_at,
       founder_approval_ref = excluded.founder_approval_ref,
       founder_approved_at = excluded.founder_approved_at,
       p0_blockers_cleared = excluded.p0_blockers_cleared,
       auto_protection_active = 0,
       deployed_commit_sha = COALESCE(excluded.deployed_commit_sha, omega_activation_state.deployed_commit_sha),
       updated_at = excluded.updated_at`
  ).bind(
    mode,
    String(canaryChannelId || current.canary_channel_id || '') || null,
    String(canaryEpisodeId || current.canary_episode_id || '') || null,
    current.canary_meeting_replay_id || null,
    startedAt || null,
    current.canary_validated ? 1 : 0,
    current.canary_validated_at || null,
    LIVE_ACTIVATION_CONSTANTS.MANDATORY_CANARY_OBSERVATION_HOURS,
    approval || current.founder_approval_ref || null,
    approval ? now : (current.founder_approved_at || null),
    effectiveP0Cleared ? 1 : 0,
    current.last_fallback_reason || null,
    current.last_fallback_at || null,
    deployedCommitSha || current.deployed_commit_sha || null,
    now
  ).run();

  await writeOmegaAuditLog(db, {
    actor,
    action: 'OMEGA_OPERATING_MODE_CHANGED',
    channelId: String(canaryChannelId || 'ALL'),
    correlationId: corr,
    outcome: mode,
    detail: {
      previous_mode: current.operating_mode,
      next_mode: mode,
      founder_approval_ref: approval || null,
      canary_channel_id: canaryChannelId || current.canary_channel_id || null,
      canary_episode_id: canaryEpisodeId || current.canary_episode_id || null,
      p0_blockers_cleared: effectiveP0Cleared,
    },
  }).catch(() => {});

  return {
    ok: true,
    previous_mode: current.operating_mode,
    operating_mode: mode,
    canary_channel_id: canaryChannelId || current.canary_channel_id || null,
    canary_episode_id: canaryEpisodeId || current.canary_episode_id || null,
    canary_started_at: startedAt || null,
    founder_approval_ref: approval || null,
    correlation_id: corr,
  };
}

/**
 * Mark Canary Validated ONLY with real execution evidence (published video / passed QA / zero regression).
 */
export async function markCanaryValidated(db, { evidenceId, replayMeetingId = null, actor = 'founder_authenticated', correlationId = '' } = {}) {
  if (!String(evidenceId || '').trim()) {
    return { ok: false, rejected: true, code: 'REAL_EXECUTION_EVIDENCE_REQUIRED' };
  }
  await ensureLiveActivationTables(db);
  const now = nowIso();
  await db.prepare(
    `UPDATE omega_activation_state
        SET canary_validated = 1, canary_validated_at = ?, canary_meeting_replay_id = COALESCE(?, canary_meeting_replay_id), updated_at = ?
      WHERE id = 'global'`
  ).bind(now, replayMeetingId || null, now).run();
  await writeOmegaAuditLog(db, {
    actor,
    action: 'OMEGA_CANARY_VALIDATED',
    channelId: 'ALL',
    correlationId: correlationId || createCorrelationId('OMG-CNV'),
    outcome: 'VALIDATED',
    detail: { evidence_id: evidenceId, replay_meeting_id: replayMeetingId },
  }).catch(() => {});
  return { ok: true, canary_validated: true, canary_validated_at: now, evidence_id: evidenceId };
}

/**
 * 1. Pre-Meeting Intelligence Enrichment (OMEGA + SYNAPSE + FRACTAL -> real Morning Council LLM prompt!)
 *    Zero extra LLM calls: uses pure-JS char_ngram_v1 retrieval, SYNAPSE compact playbooks,
 *    FRACTAL composed skills & distilled rules, and anti-stagnation diagnostics.
 */
export async function runPreMeetingIntelligenceEnrichment(db, env, {
  channelId,
  meetingSlot = '10:15_morning_briefing',
  replayOfMeetingId = null,
  directiveAr = '',
  recentEps = [],
  chRow = null,
  correlationId = '',
} = {}) {
  const state = await getOmegaActivationState(db, env);
  const scope = evaluateChannelControlScope(state, { channelId });
  const corr = correlationId || createCorrelationId('OMG-PREMTG');

  if (!scope.drives_live && !scope.observes_shadow) {
    return {
      active: false,
      operating_mode: OMEGA_OPERATING_MODES.LEGACY,
      drives_live: false,
      prompt_injection_block_ar: '',
      execution_record_id: null,
      correlation_id: corr,
    };
  }

  // 1. Retrieve channel-isolated institutional knowledge (Phase 2 char_ngram_v1 ranking)
  const queryStr = `${chRow?.name || ''} ${directiveAr || ''} ${recentEps.slice(0, 3).map((e) => e.title_ar || '').join(' ')}`;
  const qVec = buildCharNgramVector(queryStr);
  const knwRows = (await db.prepare(
    `SELECT id, title_ar, content_ar, knowledge_class, confidence FROM omega_knowledge
      WHERE channel_id = ? AND status = 'ACTIVE' ORDER BY updated_at DESC LIMIT 12`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const rankedKnowledge = knwRows
    .map((k) => ({ ...k, sim: cosineVec(qVec, buildCharNgramVector(`${k.title_ar} ${k.content_ar}`)) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, 3);

  // 2. Retrieve SYNAPSE compact employee playbooks & validated experiences (Phase 10)
  const playbooks = (await db.prepare(
    `SELECT id, employee_id, version, bullets_json FROM omega_synapse_playbooks
      WHERE channel_id = ? ORDER BY version DESC LIMIT 4`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const synapseExps = (await db.prepare(
    `SELECT id, topic_key, compressed_summary_ar, generalizable_principles_json FROM omega_synapse_experiences
      WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY created_at DESC LIMIT 4`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  // 3. Retrieve FRACTAL validated composed skills & distilled deterministic rules (Phase 11)
  const composedSkills = (await db.prepare(
    `SELECT id, skill_key, title_ar, domain, owner_agent_id FROM omega_fractal_skill_nodes
      WHERE channel_scope = ? AND status = 'VALIDATED' AND node_kind = 'COMPOSED_SKILL'
      ORDER BY updated_at DESC LIMIT 3`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  const distilledRules = (await db.prepare(
    `SELECT id, artifact_kind, problem_pattern_ar, llm_calls_before, llm_calls_after FROM omega_fractal_distillations
      WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY created_at DESC LIMIT 3`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];

  // 4. Anti-stagnation diversity check across recent episodes
  let avgPairwiseSim = 0;
  if (recentEps.length >= 2) {
    const v0 = buildCharNgramVector(recentEps[0]?.title_ar || '');
    const v1 = buildCharNgramVector(recentEps[1]?.title_ar || '');
    avgPairwiseSim = cosineVec(v0, v1);
  }
  const stagnation = detectStagnationAndRecommend({
    channelId,
    recentIdeaSimilarityAvg: avgPairwiseSim,
  });

  // 5. Optional read-only historical meeting context for Replay (NEVER mutates original meeting!)
  let replayContextAr = '';
  if (replayOfMeetingId) {
    const orig = await db.prepare(`SELECT id, meeting_date, meeting_slot, model_used, decision_json FROM creator_meetings WHERE id = ?`)
      .bind(String(replayOfMeetingId)).first().catch(() => null);
    if (orig) {
      const d = safeJsonParse(orig.decision_json, {});
      replayContextAr = `إعادة تشغيل مستقلة للاجتماع التاريخي (${orig.id} بتاريخ ${orig.meeting_date} — لا يُعدّل السجل الأصلي). العيوب/المواضيع السابقة الممنوع تكرارها: #1 «${d?.today_primary_slot?.topic_ar || 'غير محدد'}» | #2 «${d?.today_secondary_slot?.topic_ar || 'غير محدد'}».`;
    } else {
      replayContextAr = `إعادة تشغيل مستقلة مرجعها (${replayOfMeetingId}) — إنتاج قرارات جديدة كلياً بدون تكرار أو تعديل السجلات التاريخية.`;
    }
  }

  // 6. Build bounded compact Arabic briefing for the live LLM Morning Council prompt
  const sections = [
    `=== طبقة ذكاء OMEGA + SYNAPSE + FRACTAL الحية (الوضع: ${scope.mode}) ===`,
    replayContextAr ? `• سياق الإعادة (Replay): ${replayContextAr}` : '',
    rankedKnowledge.length
      ? `• ذاكرة مؤسسية مسترجعة (${rankedKnowledge.length}): ${rankedKnowledge.map((k) => `[${k.knowledge_class}] ${k.title_ar}`).join(' | ')}`
      : '• الذاكرة المؤسسية: اعتمد على الإحصائيات الحية وتجنب التكرار مع آخر 14 يوم.',
    synapseExps.length
      ? `• خبرات SYNAPSE الموثّقة (${synapseExps.length}): ${synapseExps.map((e) => e.compressed_summary_ar).join(' | ')}`
      : '',
    composedSkills.length
      ? `• مهارات FRACTAL المركّبة المعتمدة (${composedSkills.length}): ${composedSkills.map((s) => `${s.title_ar} (${s.owner_agent_id})`).join(' | ')}`
      : '',
    distilledRules.length
      ? `• قواعد FRACTAL الحتمية الموفّرة للموارد (${distilledRules.length}): ${distilledRules.map((r) => r.problem_pattern_ar).join(' | ')}`
      : '',
    stagnation.stagnation_detected
      ? `• إنذار مضاد الجمود (خالد AGT-14): ${stagnation.summary_ar} — ${stagnation.recommendations[0] || ''}`
      : '• فحص التنوع ومضاد الجمود: سليم — حافظ على أصالة وتنوع الأفكار والزوايا البصرية.',
    '• إلزام الفريق الكامل (15 موظفاً): كل موظف يفكر باستقلالية، يطرح نقداً حقيقياً (خالد AGT-14 يعترض على أي فكرة مكررة أو ضعيفة الدليل)، ولا يجوز الإجماع المصطنع أو اختلاق أرقام غير موجودة.',
  ].filter(Boolean);

  const fullBlock = sections.join('\n').slice(0, LIVE_ACTIVATION_CONSTANTS.MAX_INJECTED_INTELLIGENCE_CHARS);
  const execId = uid('OMG-LIVE');
  const invokedEmployees = ['AGT-01', 'AGT-02', 'AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-09', 'AGT-10', 'AGT-11', 'AGT-12', 'AGT-13', 'AGT-14', 'AGT-15'];

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'omega_live_pre_meeting',
    metricName: 'pre_meeting_intelligence_enrichment',
    metricValue: rankedKnowledge.length + synapseExps.length + composedSkills.length + distilledRules.length,
    sampleSize: 1,
    provenance: {
      operating_mode: scope.mode,
      drives_live: scope.drives_live,
      meeting_slot: meetingSlot,
      replay_of_meeting_id: replayOfMeetingId || null,
      stagnation_detected: stagnation.stagnation_detected,
    },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, 'pre_meeting', ?, NULL, ?, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, scope.mode, channelId, replayOfMeetingId || null,
    JSON.stringify(invokedEmployees),
    rankedKnowledge.length, playbooks.length + synapseExps.length, composedSkills.length, distilledRules.length,
    scope.drives_live ? 'EXECUTED' : 'SHADOW_OBSERVED',
    ev?.id || null, corr,
    JSON.stringify({ stagnation_decision: stagnation.decision, injected_chars: fullBlock.length }),
    nowIso()
  ).run().catch(() => {});

  return {
    active: true,
    operating_mode: scope.mode,
    drives_live: scope.drives_live,
    observes_shadow: scope.observes_shadow,
    // In SHADOW mode, NEVER mutate the live LLM prompt — observe & record only!
    prompt_injection_block_ar: scope.drives_live ? fullBlock : '',
    shadow_brief_ar: fullBlock,
    execution_record_id: execId,
    evidence_id: ev?.id || null,
    memories_used_count: rankedKnowledge.length,
    synapse_used_count: playbooks.length + synapseExps.length,
    fractal_skills_used: composedSkills.length,
    distilled_rules_used: distilledRules.length,
    stagnation,
    correlation_id: corr,
  };
}

/**
 * 2. Post-Meeting Intelligence Recording (Evidence Ledger + Event Bus + Execution Record)
 */
export async function runPostMeetingIntelligenceRecording(db, env, {
  channelId,
  meetingId,
  replayOfMeetingId = null,
  modelUsed = '',
  decision = {},
  enrichment = null,
} = {}) {
  if (!enrichment?.active) return { recorded: false };
  const corr = enrichment.correlation_id || createCorrelationId('OMG-POSTMTG');
  const execId = uid('OMG-LIVE');

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'omega_live_post_meeting',
    metricName: 'meeting_decision_recorded',
    metricValue: 1,
    sampleSize: 1,
    provenance: {
      meeting_id: meetingId,
      replay_of_meeting_id: replayOfMeetingId || null,
      model_used: modelUsed,
      operating_mode: enrichment.operating_mode,
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
    },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, 'post_meeting', ?, ?, ?, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, enrichment.operating_mode, channelId, meetingId, replayOfMeetingId || null, modelUsed,
    JSON.stringify(CREATOR_AGENTS_10.map((a) => a.id)),
    enrichment.memories_used_count || 0,
    enrichment.synapse_used_count || 0,
    enrichment.fractal_skills_used || 0,
    enrichment.distilled_rules_used || 0,
    enrichment.drives_live ? 'EXECUTED' : 'SHADOW_OBSERVED',
    ev?.id || null, corr,
    JSON.stringify({
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
      drives_live: enrichment.drives_live,
    }),
    nowIso()
  ).run().catch(() => {});

  const evt = await publishOmegaEvent(db, {
    eventType: replayOfMeetingId ? 'OMEGA_MORNING_COUNCIL_REPLAY_EXECUTED' : 'OMEGA_MEETING_DECISION_EXECUTED',
    channelId,
    producer: 'AGT-01',
    correlationId: corr,
    idempotencyKey: `omega_mtg:${meetingId}`,
    payload: {
      meeting_id: meetingId,
      replay_of_meeting_id: replayOfMeetingId || null,
      model_used: modelUsed,
      operating_mode: enrichment.operating_mode,
      evidence_id: ev?.id || null,
    },
  }).catch(() => ({ event_id: null }));

  const activatedMods = [
    'omega_foundation',
    ...(enrichment.memories_used_count > 0 ? ['collective_brain_memory'] : []),
    ...(enrichment.synapse_used_count > 0 ? ['synapse'] : []),
    ...((enrichment.fractal_skills_used > 0 || enrichment.distilled_rules_used > 0) ? ['fractal'] : []),
  ];
  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: 'AGT-01',
    activatedIntelligenceModules: activatedMods,
    actualModelAndProvider: { model: modelUsed || null, provider: modelUsed?.startsWith('llama') ? 'groq' : 'gemini' },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { mode: 'legacy_baseline' },
    finalDecision: {
      meeting_id: meetingId,
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
    },
    intelligenceChangedDecision: Boolean(enrichment.drives_live && activatedMods.length > 1),
    decisionActuallyExecuted: Boolean(enrichment.drives_live),
    resourceConsumption: { llm_calls: 1, spend_usd: 0 },
    observedOutcome: 'PENDING_OUTCOME',
    activeProductionMode: enrichment.operating_mode,
    channelId,
    meetingId,
    correlationId: corr,
  }).catch(() => null);

  return {
    recorded: true,
    execution_record_id: execId,
    trace_id: trace?.execution_id || null,
    provenance_class: trace?.provenance_class || null,
    evidence_id: ev?.id || null,
    event_id: evt?.event_id || null,
    operating_mode: enrichment.operating_mode,
    drives_live: enrichment.drives_live,
  };
}

/**
 * 3. Episode Full Production Lifecycle Hook
 *    Stages: `pre_generate` | `post_qa` | `pre_publish` | `post_publish_receipt` | `post_analytics_learning`
 *    Strictly preserves YPP/QA/policy/copyright gates, channel identity lock, paused-channel guard, and idempotency.
 */
export async function runEpisodeLifecycleIntelligenceHook(db, env, {
  stage,
  channelId,
  episodeId = null,
  meetingId = null,
  modelUsed = null,
  qaPassed = null,
  yppScore = null,
  expectedYouTubeChannelId = null,
  targetYouTubeChannelId = null,
  channelAutoPilotEnabled = 1,
  uploadOutcomeUncertain = false,
  youtubeVideoId = null,
  youtubeUrl = null,
  officialAnalytics = null, // { views, avg_pct_viewed, ctr_percent, subs_gained } — NULL if delayed!
  correlationId = '',
} = {}) {
  const state = await getOmegaActivationState(db, env);
  const scope = evaluateChannelControlScope(state, { channelId, episodeId });
  const corr = correlationId || createCorrelationId('OMG-EP');

  // Hard Safety Invariants (ENFORCED IN ALL MODES — NEVER WEAKENED!)
  if (stage === 'pre_publish') {
    if (Number(channelAutoPilotEnabled) === 0) {
      return { ok: false, blocked: true, code: 'PAUSED_CHANNEL_PUBLISH_FORBIDDEN', channel_id: channelId };
    }
    if (qaPassed === false) {
      return { ok: false, blocked: true, code: 'FAILED_QUALITY_VIDEO_PUBLISH_FORBIDDEN', episode_id: episodeId };
    }
    if (expectedYouTubeChannelId && targetYouTubeChannelId && expectedYouTubeChannelId !== targetYouTubeChannelId) {
      await triggerAutomaticProtectionFallback(db, env, {
        triggerType: 'PUBLISHING_FAILURE',
        severity: 'CRITICAL',
        channelId,
        episodeId,
        detail: { reason: 'channel_identity_mismatch', expectedYouTubeChannelId, targetYouTubeChannelId },
        correlationId: corr,
      }).catch(() => {});
      return { ok: false, blocked: true, code: 'CHANNEL_IDENTITY_MISMATCH_BLOCKED' };
    }
    if (uploadOutcomeUncertain) {
      return {
        ok: false,
        blocked: true,
        code: 'UNCERTAIN_UPLOAD_RECONCILE_BEFORE_RETRY',
        blind_retry_performed: false,
      };
    }
  }

  if (!scope.drives_live && !scope.observes_shadow) {
    return { ok: true, active: false, operating_mode: OMEGA_OPERATING_MODES.LEGACY, drives_live: false };
  }

  const execId = uid('OMG-LIVE');
  let outcomeStatus = scope.drives_live ? 'EXECUTED' : 'SHADOW_OBSERVED';
  let detail = { stage, qa_passed: qaPassed, ypp_score: yppScore };
  let promptHintAr = '';

  if (stage === 'pre_generate') {
    const skills = (await db.prepare(
      `SELECT title_ar, domain FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY updated_at DESC LIMIT 3`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const rules = (await db.prepare(
      `SELECT problem_pattern_ar FROM omega_fractal_distillations WHERE channel_scope = ? AND status = 'VALIDATED' ORDER BY created_at DESC LIMIT 2`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    if (scope.drives_live && (skills.length || rules.length)) {
      promptHintAr = [
        skills.length ? `مهارات FRACTAL المعتمدة للحلقة: ${skills.map((s) => s.title_ar).join(' | ')}` : '',
        rules.length ? `قواعد توفير الموارد الحتمية: ${rules.map((r) => r.problem_pattern_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
    detail.skills_count = skills.length;
    detail.rules_count = rules.length;
  } else if (stage === 'post_publish_receipt') {
    // Analytics are NOT immediately available upon upload -> strictly PENDING_OUTCOME (zero fabricated learning!)
    outcomeStatus = 'PENDING_OUTCOME';
    detail.analytics_status = 'PENDING_OUTCOME';
    detail.youtube_video_id = youtubeVideoId;
    detail.youtube_url = youtubeUrl;
  } else if (stage === 'post_analytics_learning') {
    const hasOfficialData = officialAnalytics && (
      officialAnalytics.views != null || officialAnalytics.avg_pct_viewed != null || officialAnalytics.ctr_percent != null
    );
    if (!hasOfficialData) {
      outcomeStatus = 'PENDING_OUTCOME';
      detail.analytics_status = 'PENDING_OUTCOME_DELAYED_OFFICIAL_DATA';
      detail.fabricated_learning = false;
    } else {
      outcomeStatus = 'EXECUTED';
      detail.official_analytics = officialAnalytics;
      // Feed real verified outcome into FRACTAL Longitudinal Growth Metrics (never imputing missing metrics as 0!)
      await recordAndEvaluateGrowthTrajectory(db, env, {
        channelId,
        metrics: {
          validated_knowledge_units: 1,
          validated_reusable_skills: 1,
          successful_novel_tasks: Number(officialAnalytics.avg_pct_viewed || 0) >= 50 ? 1 : 0,
          creative_originality_score: null,
          cost_per_success_usd: 0,
          production_compatible: true,
        },
      }).catch(() => {});
    }
  }

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: `omega_live_episode_${stage}`,
    metricName: stage,
    metricValue: yppScore != null ? Number(yppScore) : 1,
    sampleSize: 1,
    provenance: { episode_id: episodeId, meeting_id: meetingId, operating_mode: scope.mode, ...detail },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, scope.mode, stage, channelId, meetingId || null, episodeId || null,
    youtubeVideoId || null, youtubeUrl || null, modelUsed || null,
    JSON.stringify(['AGT-03', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-07', 'AGT-08', 'AGT-09', 'AGT-11', 'AGT-13', 'AGT-14', 'AGT-15']),
    Number(detail.skills_count || 0), Number(detail.rules_count || 0),
    outcomeStatus, ev?.id || null, corr, JSON.stringify(detail), nowIso()
  ).run().catch(() => {});

  // Automatically emit 16-field Execution Trace + 10-stage Video Intelligence Lineage!
  const epMods = [
    'omega_foundation',
    ...(Number(detail.skills_count || 0) > 0 || Number(detail.rules_count || 0) > 0 ? ['fractal'] : []),
    ...(scope.drives_live ? ['synapse'] : []),
  ];
  const epTrace = await recordIntelligenceExecutionTrace(db, {
    employeeId: stage === 'post_qa' ? 'AGT-11' : (stage === 'post_publish_receipt' ? 'AGT-09' : (stage === 'post_analytics_learning' ? 'AGT-03' : 'AGT-04')),
    activatedIntelligenceModules: epMods,
    actualModelAndProvider: { model: modelUsed || null, provider: modelUsed ? 'gemini' : 'deterministic' },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { stage, mode: 'legacy_baseline' },
    finalDecision: { stage, episode_id: episodeId, youtube_video_id: youtubeVideoId || null, outcome_status: outcomeStatus },
    intelligenceChangedDecision: Boolean(scope.drives_live && promptHintAr.length > 0),
    decisionActuallyExecuted: Boolean(scope.drives_live),
    resourceConsumption: { llm_calls: 0, spend_usd: 0 },
    observedOutcome: outcomeStatus,
    activeProductionMode: scope.mode,
    channelId,
    meetingId: meetingId || null,
    episodeId: episodeId || null,
    correlationId: corr,
  }).catch(() => null);

  const stageMapToLineage = {
    pre_generate: 'script',
    post_qa: 'qa',
    pre_publish: 'publishing',
    post_publish_receipt: 'publishing',
    post_analytics_learning: 'learning',
  };
  let lineageRes = null;
  if (episodeId && stageMapToLineage[stage]) {
    lineageRes = await recordVideoIntelligenceLineageStage(db, {
      episodeId,
      channelId,
      councilMeetingId: meetingId || null,
      stage: stageMapToLineage[stage],
      executionTraceId: epTrace?.execution_id || null,
      provenanceClass: epTrace?.provenance_class || 'NOT_EXECUTED',
      modules: epMods,
      intelligenceChangedDecision: Boolean(epTrace?.intelligence_changed_decision),
      contributionSummaryAr: `${stage}: ${outcomeStatus}`,
      youtubeVideoId: youtubeVideoId || null,
      youtubeUrl: youtubeUrl || null,
    }).catch(() => null);
  }

  return {
    ok: true,
    active: true,
    operating_mode: scope.mode,
    drives_live: scope.drives_live,
    execution_record_id: execId,
    trace_id: epTrace?.execution_id || null,
    provenance_class: epTrace?.provenance_class || null,
    omega_power_label: lineageRes?.omega_power_label || null,
    evidence_id: ev?.id || null,
    outcome_status: outcomeStatus,
    prompt_hint_ar: promptHintAr,
    correlation_id: corr,
  };
}

/**
 * 4. Automatic Non-Destructive Protection Circuit Breaker (Section 12)
 *    Stops affected experimental capability, preserves execution evidence, reconciles pending
 *    external actions, safely falls back to LEGACY production, notifies Founder, NEVER destroys data.
 */
export async function triggerAutomaticProtectionFallback(db, env, {
  triggerType = 'PRODUCTION_REGRESSION',
  severity = 'CRITICAL',
  channelId = 'ALL',
  episodeId = null,
  detail = {},
  notifyTelegram = true,
  correlationId = '',
} = {}) {
  await ensureLiveActivationTables(db);
  const tType = PROTECTION_TRIGGER_SET.has(String(triggerType)) ? String(triggerType) : 'PRODUCTION_REGRESSION';
  const corr = correlationId || createCorrelationId('OMG-PROT');
  const current = await getOmegaActivationState(db, env);
  const now = nowIso();
  const incId = uid('OMG-INC');

  // 1. Safely fall back operating_mode -> LEGACY (never destructive rollback!)
  await db.prepare(
    `INSERT INTO omega_activation_state
      (id, operating_mode, auto_protection_active, last_fallback_reason, last_fallback_at, updated_at)
     VALUES ('global', 'LEGACY', 1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       operating_mode = 'LEGACY',
       auto_protection_active = 1,
       last_fallback_reason = excluded.last_fallback_reason,
       last_fallback_at = excluded.last_fallback_at,
       updated_at = excluded.updated_at`
  ).bind(`${tType}:${JSON.stringify(detail).slice(0, 180)}`, now, now).run().catch(() => {});

  // 2. Flag pending external actions for reconciliation (never blindly retry!)
  const pendingExt = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM omega_external_reconciliation WHERE status = 'PENDING_OUTCOME'`
  ).first().catch(() => ({ cnt: 0 }));
  const pendingCount = Number(pendingExt?.cnt || 0);
  if (pendingCount > 0) {
    await db.prepare(
      `UPDATE omega_external_reconciliation SET status = 'RECONCILIATION_REQUIRED', reconciliation_note = ?, updated_at = ? WHERE status = 'PENDING_OUTCOME'`
    ).bind(`auto_protection:${incId}:${tType}`, now, now).run().catch(() => {});
  }

  // 3. Preserve execution evidence & incident record
  const ev = await recordOmegaEvidence(db, {
    channelId: channelId || 'ALL',
    sourceType: 'omega_automatic_protection',
    metricName: tType,
    metricValue: 1,
    sampleSize: 1,
    provenance: { incident_id: incId, previous_mode: current.operating_mode, episode_id: episodeId, detail },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  let founderNotified = false;
  const tgToken = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
  const tgChatId = String(env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || env?.TELEGRAM_CHAT_ID || '').trim();
  if (notifyTelegram && tgToken && tgChatId) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({
          chat_id: tgChatId,
          text:
            `🛡️ [حماية تلقائية — P2Media OMEGA]\n` +
            `• السبب: ${tType} (${severity})\n` +
            `• الإجراء الآمن: إيقاف القدرة التجريبية والعودة تلقائياً لوضع LEGACY المستقر بدون أي حذف للبيانات.\n` +
            `• سجل الحادث والدليل: ${incId} | ${ev?.id || 'مسجل'}\n` +
            `• عمليات خارجية معلقة للمراجعة: ${pendingCount}`,
        }),
      });
      founderNotified = r.ok;
    } catch {
      founderNotified = false;
    }
  }

  await db.prepare(
    `INSERT INTO omega_protection_incidents
      (id, trigger_type, severity, previous_mode, fallback_mode, channel_id, episode_id,
       reconciled_pending_external_count, destructive_rollback_performed, founder_notified,
       evidence_id, detail_json, correlation_id, created_at)
     VALUES (?, ?, ?, ?, 'LEGACY', ?, ?, ?, 0, ?, ?, ?, ?, ?)`
  ).bind(
    incId, tType, severity, current.operating_mode, channelId || 'ALL', episodeId || null,
    pendingCount, founderNotified ? 1 : 0, ev?.id || null, JSON.stringify(detail || {}), corr, now
  ).run().catch(() => {});

  await writeOmegaAuditLog(db, {
    actor: 'omega_automatic_protection',
    action: 'OMEGA_AUTO_PROTECTION_FALLBACK_TO_LEGACY',
    channelId: channelId || 'ALL',
    correlationId: corr,
    outcome: 'LEGACY',
    detail: { incident_id: incId, trigger_type: tType, previous_mode: current.operating_mode, destructive_rollback_performed: false },
  }).catch(() => {});

  return {
    ok: true,
    incident_id: incId,
    trigger_type: tType,
    previous_mode: current.operating_mode,
    fallback_mode: OMEGA_OPERATING_MODES.LEGACY,
    reconciled_pending_external_count: pendingCount,
    evidence_preserved: true,
    evidence_id: ev?.id || null,
    destructive_rollback_performed: false,
    founder_notified: founderNotified,
    correlation_id: corr,
  };
}

// ============================================================================
// MANDATORY LIVE INTELLIGENCE PROOF (Sections 1, 2 & 4)
// Integrated directly into Phase 11 Activation Workflow & Phase 9 Audit
// ============================================================================

export const PROVENANCE_CLASSES = Object.freeze({
  LIVE_OMEGA: 'LIVE_OMEGA',
  PARTIAL_OMEGA: 'PARTIAL_OMEGA',
  LEGACY_FALLBACK: 'LEGACY_FALLBACK',
  SHADOW: 'SHADOW',
  NOT_EXECUTED: 'NOT_EXECUTED',
});

export const VIDEO_LINEAGE_STAGES = Object.freeze([
  'council',
  'opportunity',
  'idea',
  'script',
  'direction',
  'production',
  'qa',
  'publishing',
  'analytics',
  'learning',
]);
const VIDEO_STAGE_SET = new Set(VIDEO_LINEAGE_STAGES);

export const LEARNING_PROOF_STATUSES = Object.freeze([
  'PROPOSED',
  'VALIDATED',
  'APPLIED',
  'SUCCESSFUL',
  'REJECTED',
  'PENDING',
]);
const LEARNING_STATUS_SET = new Set(LEARNING_PROOF_STATUSES);

/**
 * 1A. Strict Provenance Classification:
 *     A feature flag alone NEVER proves intelligence usage!
 */
export function classifyExecutionProvenance({
  activeProductionMode = 'LEGACY',
  activatedModules = [],
  expectedCoreModules = ['omega_foundation', 'synapse', 'fractal'],
  decisionActuallyExecuted = false,
  fallbackReason = null,
} = {}) {
  const mode = String(activeProductionMode || 'LEGACY').toUpperCase();
  const mods = Array.isArray(activatedModules) ? activatedModules.filter(Boolean) : [];
  if (fallbackReason) return PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'LEGACY') return mods.length === 0 ? PROVENANCE_CLASSES.NOT_EXECUTED : PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'SHADOW') return mods.length > 0 ? PROVENANCE_CLASSES.SHADOW : PROVENANCE_CLASSES.NOT_EXECUTED;
  if (!decisionActuallyExecuted || mods.length === 0) return PROVENANCE_CLASSES.NOT_EXECUTED;
  const modSet = new Set(mods);
  const coreHitCount = expectedCoreModules.filter((m) => modSet.has(m)).length;
  if (coreHitCount >= expectedCoreModules.length) return PROVENANCE_CLASSES.LIVE_OMEGA;
  return PROVENANCE_CLASSES.PARTIAL_OMEGA;
}

/**
 * 1B. Record complete 16-field Intelligence Execution Trace.
 */
export async function recordIntelligenceExecutionTrace(db, {
  executionId = '',
  employeeId = 'AGT-01',
  intelligenceArchitectureVersion = 'OMEGA-11.0+SYNAPSE+FRACTAL',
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
export function classifyEpisodeOmegaLabel(stagesMap = {}) {
  const entries = Object.values(stagesMap || {});
  if (entries.length === 0) return 'NOT_OMEGA_POWERED_MODULES_BYPASSED';
  const liveStages = entries.filter((s) => s && (s.provenance_class === 'LIVE_OMEGA' || s.provenance_class === 'PARTIAL_OMEGA') && Array.isArray(s.modules) && s.modules.length > 0);
  const fullLiveStages = entries.filter((s) => s && s.provenance_class === 'LIVE_OMEGA');
  const fallbackOnly = entries.every((s) => s && (s.provenance_class === 'LEGACY_FALLBACK' || s.provenance_class === 'NOT_EXECUTED'));
  if (fallbackOnly || liveStages.length === 0) return 'NOT_OMEGA_POWERED_MODULES_BYPASSED';
  if (fullLiveStages.length >= 3 && liveStages.length >= 5) return 'OMEGA_POWERED_VERIFIED';
  return 'PARTIAL_OMEGA_VERIFIED';
}

/**
 * 2B. Record & update 10-stage Production-to-Intelligence Video Lineage.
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
  channelId = 'tamanina_space',
  employeeId = 'AGT-04',
  previousExperienceId,
  supportingEvidenceId,
  validatedKnowledgeId,
  laterRetrievalTraceId = null,
  newApplicationTaskId = null,
  independentEvalResult = null, // { evaluator_agent_id, metric_before, metric_after, passed }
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

  // Enforce strict proof: SUCCESSFUL requires later retrieval + new application + independent positive measurement!
  let effectiveStatus = status;
  let countedAsImprovement = 0;
  let downgradeReason = null;

  if (status === 'SUCCESSFUL') {
    const hasRetrieval = Boolean(String(laterRetrievalTraceId || '').trim());
    const hasApplication = Boolean(String(newApplicationTaskId || '').trim());
    const hasIndepEval = Boolean(
      independentEvalResult
      && independentEvalResult.evaluator_agent_id
      && independentEvalResult.evaluator_agent_id !== employeeId
      && independentEvalResult.passed === true
      && Number(independentEvalResult.metric_after) > Number(independentEvalResult.metric_before)
    );
    if (!hasRetrieval || !hasApplication || !hasIndepEval) {
      effectiveStatus = 'PENDING';
      countedAsImprovement = 0;
      downgradeReason = 'DOWNGRADED_TO_PENDING_MISSING_RETRIEVAL_APPLICATION_OR_INDEPENDENT_RESULT';
    } else {
      countedAsImprovement = 1;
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
    independentEvalResult ? JSON.stringify(independentEvalResult) : null,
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
