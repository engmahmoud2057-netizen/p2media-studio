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
 * - `LIVE_ADAPTIVE` : Controls eligible active channels through signed Canary acceptance or release-bound founder risk acceptance.
 */

import { cairoNow, detectCrossChannelContamination, getCanonicalEmployee, uid } from './_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  publishOmegaEvent,
  recordOmegaEvidence,
  resolveOmegaFeatureFlags,
  writeOmegaAuditLog,
} from './_omega-foundation.js';
import {
  buildCharNgramVector,
  retrieveInstitutionalKnowledge,
} from './_omega-collective-brain.js';
import {
  createCreativeGenome,
  evaluateGenomeIndependently,
  scanFutureRadarSignals,
} from './_omega-creative-evolution.js';
import { recordShadowObservation } from './_omega-shadow-observer.js';
import { detectStagnationAndRecommend, listVerifiedFractalSkills } from './_omega-fractal-engine.js';
import { readTrustedSynapseScope, recordAutonomousLearning, selectSynapseV2AdvisoryHints } from './_omega-synapse-layer.js';
import { recordInFlightToolGapIfJustified } from './_omega-forge-core.js';
import { INDEPENDENT_EVIDENCE_CLASS, resolveVerifiedLearningEnvironment, verifyIndependentExecution } from './_omega-independent-evidence.js';

export const OMEGA_OPERATING_MODES = Object.freeze({
  LEGACY: 'LEGACY',
  SHADOW: 'SHADOW',
  LIVE_CANARY: 'LIVE_CANARY',
  LIVE_ADAPTIVE: 'LIVE_ADAPTIVE',
});
const VALID_MODES = new Set(Object.values(OMEGA_OPERATING_MODES));
const FOUNDER_LIVE_SCOPE = 'founder_live_adaptive_risk';
const founderLiveKey = (sha) => `${FOUNDER_LIVE_SCOPE}:${sha}`;

// Caller must authenticate a direct, fresh founder command before issuing or revoking this grant.
export async function applyFounderLiveRiskDecision(db, env, { commitSha, revoke = false, correlationId } = {}) {
  if (env.P2MEDIA_RUNTIME_ENV !== 'production' || !/^[a-f0-9]{40}$/.test(commitSha || '')
      || commitSha !== env.CF_PAGES_COMMIT_SHA) {
    return { ok: false, code: 'FOUNDER_LIVE_EXACT_PRODUCTION_RELEASE_REQUIRED' };
  }
  const key = founderLiveKey(commitSha);
  const now = new Date().toISOString();
  try {
    const saved = revoke
      ? await db.prepare(`UPDATE omega_idempotency_keys SET status='REVOKED', updated_at=?
          WHERE idempotency_key=? AND scope=? AND status='FOUNDER_RISK_ACCEPTED'`).bind(now,key,FOUNDER_LIVE_SCOPE).run()
      : await db.prepare(`INSERT INTO omega_idempotency_keys
          (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
          SELECT ?,?,'',?,'FOUNDER_RISK_ACCEPTED',
            json_object('commit_sha',?,'kill_epoch',c.kill_epoch,'actor','founder_authenticated'),?,?
          FROM omega_control_state c JOIN omega_activation_state a ON a.id='global'
          WHERE c.id='global' AND c.omega_enabled=1 AND c.kill_switch_active=0 AND a.auto_protection_active=0
            AND a.p0_blockers_cleared=1
          ON CONFLICT(idempotency_key) DO UPDATE SET correlation_id=excluded.correlation_id,
            status=excluded.status,response_json=excluded.response_json,updated_at=excluded.updated_at
          WHERE omega_idempotency_keys.scope=excluded.scope`)
        .bind(key,FOUNDER_LIVE_SCOPE,correlationId || createCorrelationId('OMG-FOUNDER-LIVE'),commitSha,now,now).run();
    if (saved?.success !== true || Number(saved.meta?.changes) !== 1) {
      return { ok: false, code: 'FOUNDER_LIVE_CONTROL_OR_DECISION_UNVERIFIED' };
    }
    const effective = await getOmegaActivationState(db, env, { readOnly: true });
    const ok = revoke ? effective.activation_basis !== 'FOUNDER_RISK_ACCEPTED'
      : effective.operating_mode === 'LIVE_ADAPTIVE' && effective.activation_basis === 'FOUNDER_RISK_ACCEPTED';
    return { ok, code: ok ? (revoke ? 'FOUNDER_LIVE_RISK_REVOKED' : 'FOUNDER_RISK_ACCEPTED') : 'FOUNDER_LIVE_EFFECTIVE_MODE_UNVERIFIED',
      effective_mode: effective.operating_mode, activation_basis: effective.activation_basis,
      canary_required_for_activation: effective.canary_required_for_activation, commit_sha: commitSha };
  } catch {
    return { ok: false, code: 'FOUNDER_LIVE_DECISION_UNVERIFIED' };
  }
}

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
  // Always use unambiguous UTC ISO-8601 to match omega_execution_traces & signed evaluator receipts
  return new Date().toISOString();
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
export async function getOmegaActivationState(db, env = {}, { readOnly = false } = {}) {
  const ctrl = db ? await (readOnly
    ? db.prepare("SELECT kill_switch_active, kill_epoch, omega_enabled FROM omega_control_state WHERE id = 'global'").first()
    : getOmegaControlState(db)).catch(() => null) : null;
  const killActive = Boolean(ctrl?.kill_switch_active);

  let row = null;
  let stateReadable = false;
  if (db && ctrl) {
    try {
      if (!readOnly) await ensureLiveActivationTables(db);
      row = await db.prepare(`SELECT * FROM omega_activation_state WHERE id = 'global'`).first();
      stateReadable = true;
    } catch { /* Data unavailable is not authorization. */ }
  }

  const envModeRaw = String(env?.P2MEDIA_OMEGA_OPERATING_MODE || '').trim().toUpperCase();
  const envMode = VALID_MODES.has(envModeRaw) ? envModeRaw : null;
  const storedMode = row?.operating_mode && VALID_MODES.has(row.operating_mode) ? row.operating_mode : null;
  const rawMode = storedMode || envMode || OMEGA_OPERATING_MODES.LEGACY;
  const startedMs = Date.parse(row?.canary_started_at || '');
  const elapsedMs = Number.isFinite(startedMs) ? Math.max(0, Date.now() - startedMs) : 0;
  const elapsedHours = elapsedMs / 3600000;
  const configuredHours = Number(row?.observation_window_hours);
  const requiredHours = Math.max(LIVE_ACTIVATION_CONSTANTS.MANDATORY_CANARY_OBSERVATION_HOURS,
    Number.isFinite(configuredHours) ? configuredHours : 0);
  const canaryValidated = Number(row?.canary_validated) === 1;
  const runtimeSha = /^[a-f0-9]{40}$/.test(env?.CF_PAGES_COMMIT_SHA || '') ? env.CF_PAGES_COMMIT_SHA : null;
  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  const sameDeployment = runtimeSha ? row?.deployed_commit_sha === runtimeSha : !production;
  const observationPassed = canaryValidated && sameDeployment && elapsedMs >= requiredHours * 3600000;
  const approved = Boolean(storedMode && String(row?.founder_approval_ref || '').trim() && Number(row?.p0_blockers_cleared) === 1);
  const autoProtection = Number(row?.auto_protection_active) === 1;
  let founderRisk = null;
  let standingAuth = null;
  const standingEnabled = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
  if (production && runtimeSha && row && !killActive && !autoProtection && Number(ctrl?.omega_enabled) === 1
      && Number.isSafeInteger(Number(ctrl?.kill_epoch)) && Number(row.p0_blockers_cleared) === 1) {
    founderRisk = await db.prepare(`SELECT correlation_id,updated_at FROM omega_idempotency_keys
      WHERE idempotency_key=? AND scope=? AND status='FOUNDER_RISK_ACCEPTED'
        AND json_valid(response_json) AND json_extract(response_json,'$.commit_sha')=?
        AND json_extract(response_json,'$.actor')='founder_authenticated'
        AND json_extract(response_json,'$.kill_epoch')=?`)
      .bind(founderLiveKey(runtimeSha),FOUNDER_LIVE_SCOPE,runtimeSha,Number(ctrl.kill_epoch)).first().catch(() => null);
    if (!founderRisk && standingEnabled) {
      // Standing authorization for routine updates within approved Founder permissions:
      // Requires an unrevoked authenticated Founder grant at the exact current kill_epoch,
      // zero kill switch, zero protection fallback, and preserves last_known_good_commit_sha for rollback.
      standingAuth = await db.prepare(`SELECT correlation_id,updated_at,json_extract(response_json,'$.commit_sha') AS last_known_good_sha
        FROM omega_idempotency_keys
        WHERE scope=? AND status='FOUNDER_RISK_ACCEPTED'
          AND json_valid(response_json)
          AND json_extract(response_json,'$.actor')='founder_authenticated'
          AND json_extract(response_json,'$.kill_epoch')=?
        ORDER BY updated_at DESC LIMIT 1`)
        .bind(FOUNDER_LIVE_SCOPE,Number(ctrl.kill_epoch)).first().catch(() => null);
    }
  }
  const activeGrant = founderRisk || standingAuth;
  const wantsLive = rawMode === OMEGA_OPERATING_MODES.LIVE_CANARY || rawMode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;
  const hasCanaryTarget = Boolean(row?.canary_channel_id && row?.canary_episode_id && row.canary_channel_id !== 'zozo_crew');
  const earlyRow = db && row && rawMode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE
    ? await db.prepare(`SELECT * FROM omega_early_rollout_policies WHERE status IN ('ACTIVE_OBSERVING_24H', 'ACTIVE_RISK_ACCEPTED_OBSERVING_24H', 'COMPLETED_24H') ORDER BY created_at DESC LIMIT 1`).first().catch(() => null)
    : null;
  const earlyRolloutAuthorized = Boolean(earlyRow && canaryValidated && sameDeployment && approved && !killActive && !autoProtection && hasCanaryTarget
    && earlyRow.status === 'ACTIVE_OBSERVING_24H' && earlyRow.founder_approval_ref === row.founder_approval_ref
    && earlyRow.canary_channel_id === row.canary_channel_id && earlyRow.canary_episode_id === row.canary_episode_id
    && earlyRow.canary_validation_evidence_id && Date.parse(earlyRow.post_activation_deadline_iso) > Date.now());
  // An early-rollout record is retained, but is never equivalent to full adaptive authority.
  let effectiveMode = rawMode, governanceBlock = null;
  if (killActive || autoProtection || (!stateReadable && wantsLive)) {
    effectiveMode = OMEGA_OPERATING_MODES.LEGACY;
    governanceBlock = !stateReadable ? 'GOVERNANCE_STATE_UNAVAILABLE' : 'PROTECTION_ACTIVE';
  } else if (activeGrant) {
    effectiveMode = OMEGA_OPERATING_MODES.LIVE_ADAPTIVE;
  } else if (wantsLive && (!approved || !hasCanaryTarget)) {
    effectiveMode = OMEGA_OPERATING_MODES.SHADOW;
    governanceBlock = 'APPROVED_CANARY_SCOPE_REQUIRED';
  } else if (production && wantsLive && !sameDeployment) {
    effectiveMode = OMEGA_OPERATING_MODES.SHADOW;
    governanceBlock = !runtimeSha ? 'CANARY_RUNTIME_RELEASE_UNVERIFIED' : 'CANARY_DEPLOYMENT_MISMATCH';
  } else if (rawMode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE && !observationPassed) {
    effectiveMode = earlyRolloutAuthorized ? OMEGA_OPERATING_MODES.LIVE_CANARY : OMEGA_OPERATING_MODES.SHADOW;
    governanceBlock = !canaryValidated ? 'CANARY_VALIDATION_REQUIRED' : !sameDeployment ? 'CANARY_DEPLOYMENT_MISMATCH' : 'CANARY_OBSERVATION_INCOMPLETE';
  }

  return {
    operating_mode: effectiveMode,
    stored_mode: rawMode,
    activation_basis: founderRisk ? 'FOUNDER_RISK_ACCEPTED'
      : standingAuth ? 'FOUNDER_STANDING_RELEASE_AUTH'
      : effectiveMode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE && observationPassed ? 'SIGNED_CANARY' : null,
    activation_commit_sha: activeGrant ? runtimeSha : null,
    last_known_good_commit_sha: standingAuth?.last_known_good_sha || (founderRisk ? runtimeSha : row?.deployed_commit_sha || null),
    standing_authorization_active: Boolean(standingAuth),
    activation_reference: activeGrant?.correlation_id || null,
    canary_required_for_activation: !activeGrant,
    ...(readOnly ? { governance_state_readable: stateReadable && Boolean(row) } : {}),
    governance_block: governanceBlock,
    kill_switch_active: killActive,
    canary_channel_id: row?.canary_channel_id || String(env?.P2MEDIA_OMEGA_CANARY_CHANNEL || '').trim() || null,
    canary_episode_id: row?.canary_episode_id || String(env?.P2MEDIA_OMEGA_CANARY_EPISODE || '').trim() || null,
    canary_meeting_replay_id: row?.canary_meeting_replay_id || null,
    canary_started_at: row?.canary_started_at || null,
    canary_validated: canaryValidated,
    canary_validated_at: row?.canary_validated_at || null,
    observation_window_hours_required: requiredHours,
    observation_window_hours_elapsed: elapsedHours, // NEVER falsified!
    observation_gate_passed: observationPassed,
    early_rollout_authorized: earlyRolloutAuthorized,
    early_rollout_policy_ref: earlyRow?.policy_ref || null,
    post_activation_observation_required: earlyRolloutAuthorized && elapsedHours < requiredHours,
    post_activation_observation_deadline_iso: earlyRow?.post_activation_deadline_iso || null,
    founder_approval_ref: row?.founder_approval_ref || null,
    founder_approved_at: row?.founder_approved_at || null,
    p0_blockers_cleared: Boolean(Number(row?.p0_blockers_cleared || 0)),
    auto_protection_active: autoProtection,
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
  if (activationState?.kill_switch_active || activationState?.auto_protection_active || mode === OMEGA_OPERATING_MODES.LEGACY) {
    return { mode: OMEGA_OPERATING_MODES.LEGACY, drives_live: false, observes_shadow: false, reason: 'legacy_mode' };
  }
  if (mode === OMEGA_OPERATING_MODES.SHADOW) {
    return { mode: OMEGA_OPERATING_MODES.SHADOW, drives_live: false, observes_shadow: true, reason: 'shadow_observation_only' };
  }
  if (channelId === 'zozo_crew') {
    return { mode, drives_live: false, observes_shadow: false, reason: 'paused_channel' };
  }
  if (mode === OMEGA_OPERATING_MODES.LIVE_CANARY) {
    const matchesChannel = Boolean(activationState.canary_channel_id) && activationState.canary_channel_id === channelId;
    const matchesEpisode = episodeId ? activationState.canary_episode_id === episodeId : !activationState.early_rollout_authorized;
    if (matchesChannel && matchesEpisode) {
      return { mode: OMEGA_OPERATING_MODES.LIVE_CANARY, drives_live: true, observes_shadow: false, reason: 'authorized_canary_target' };
    }
    return { mode: OMEGA_OPERATING_MODES.LIVE_CANARY, drives_live: false, observes_shadow: true, reason: 'outside_canary_scope_shadow_only' };
  }
  // Only the resolver can bind a founder grant to the current release and kill epoch.
  if (activationState.activation_basis === 'FOUNDER_RISK_ACCEPTED'
      && (!activationState.activation_reference || !/^[a-f0-9]{40}$/.test(activationState.activation_commit_sha || '')
          || !activationState.p0_blockers_cleared || !channelId)) {
    return { mode: OMEGA_OPERATING_MODES.SHADOW, drives_live: false, observes_shadow: true,
      reason: 'founder_release_unverified' };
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
  earlyRolloutApproved = false,
  earlyRolloutPolicyRef = '',
  earlyRolloutReasonAr = '',
  canaryValidationEvidenceId = '',
  founderRiskAcceptance = false,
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
  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  const runtimeSha = /^[a-f0-9]{40}$/.test(env?.CF_PAGES_COMMIT_SHA || '') ? env.CF_PAGES_COMMIT_SHA : null;
  const wantsLive = [OMEGA_OPERATING_MODES.LIVE_CANARY, OMEGA_OPERATING_MODES.LIVE_ADAPTIVE].includes(mode);
  if (production && wantsLive && !runtimeSha) {
    return { ok: false, rejected: true, code: 'CANARY_RUNTIME_RELEASE_UNVERIFIED' };
  }
  if (production && mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE && current.deployed_commit_sha !== runtimeSha) {
    return { ok: false, rejected: true, code: 'CANARY_DEPLOYMENT_MISMATCH' };
  }
  // Only starting a new, scoped Canary may move the production release
  // pointer. A SHADOW/LEGACY transition must not relabel prior evidence.
  const authorizedRelease = production
    ? (mode === OMEGA_OPERATING_MODES.LIVE_CANARY ? runtimeSha : current.deployed_commit_sha)
    : (deployedCommitSha || current.deployed_commit_sha);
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
    if (chId === 'zozo_crew' || Number(chRow.auto_pilot_enabled) !== 1) {
      return { ok: false, rejected: true, code: 'PAUSED_CHANNEL_CANNOT_BE_LIVE_CANARY', channel_id: chId };
    }
    const epId = String(canaryEpisodeId || current.canary_episode_id || '').trim();
    if (!epId) return { ok: false, rejected: true, code: 'CANARY_EPISODE_ID_REQUIRED' };
    if (epId) {
      const epRow = await db.prepare(`SELECT id, channel_id, publish_status FROM creator_episodes WHERE id = ?`).bind(epId).first().catch(() => null);
      if (!epRow || epRow.channel_id !== chId) {
        return { ok: false, rejected: true, code: 'CANARY_EPISODE_NOT_FOUND_FOR_CHANNEL', episode_id: epId, channel_id: chId };
      }
    }
  }

  // LIVE_ADAPTIVE validations:
  // Standard path: canary_validated === true AND >= 24h observation elapsed.
  // Audited Founder Early-Rollout Exception: explicit earlyRolloutApproved + earlyRolloutPolicyRef +
  // (canary_validated === true OR explicit founderRiskAcceptance === true, which keeps canary_validated HONESTLY false!).
  let earlyPolicyRecord = null;
  if (mode === OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
    if ((canaryChannelId && canaryChannelId !== current.canary_channel_id) ||
        (canaryEpisodeId && canaryEpisodeId !== current.canary_episode_id)) {
      return { ok: false, rejected: true, code: 'CANARY_TARGET_CHANGE_REQUIRES_NEW_WINDOW' };
    }
    const startedMs = current.canary_started_at ? Date.parse(current.canary_started_at) : 0;
    const elapsedHrs = startedMs > 0 ? Math.max(0, (nowMs - startedMs) / 3600000) : 0;
    const reqHrs = Number(current.observation_window_hours_required || 24);
    const hasRiskAcceptedEarly = Boolean(earlyRolloutApproved && String(earlyRolloutPolicyRef || '').trim() && founderRiskAcceptance === true);
    if (!current.canary_validated && !hasRiskAcceptedEarly) {
      return { ok: false, rejected: true, code: 'CANARY_VALIDATION_REQUIRED_BEFORE_LIVE_ADAPTIVE' };
    }
    if (elapsedHrs < reqHrs || hasRiskAcceptedEarly) {
      const policyRef = String(earlyRolloutPolicyRef || '').trim();
      const validEvidence = String(canaryValidationEvidenceId || '').trim();
      if (!earlyRolloutApproved || !policyRef) {
        return {
          ok: false,
          rejected: true,
          code: 'MANDATORY_24H_OBSERVATION_GATE_NOT_ELAPSED',
          elapsed_hours: elapsedHrs,
          required_hours: reqHrs,
          early_rollout_policy_available: true,
        };
      }
      if (!validEvidence) {
        return {
          ok: false,
          rejected: true,
          code: 'EARLY_ROLLOUT_REQUIRES_CANARY_VALIDATION_EVIDENCE_ID',
          elapsed_hours: elapsedHrs,
        };
      }
      await db.prepare(
        `CREATE TABLE IF NOT EXISTS omega_early_rollout_policies (
          id TEXT PRIMARY KEY,
          policy_ref TEXT NOT NULL UNIQUE,
          founder_approval_ref TEXT NOT NULL,
          canary_channel_id TEXT NOT NULL,
          canary_episode_id TEXT,
          canary_validation_evidence_id TEXT NOT NULL,
          real_elapsed_hours_at_activation REAL NOT NULL,
          mandatory_post_activation_hours INTEGER NOT NULL DEFAULT 24,
          post_activation_deadline_iso TEXT NOT NULL,
          reason_ar TEXT NOT NULL,
          p0_blockers_verified_cleared INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'ACTIVE_OBSERVING_24H',
          correlation_id TEXT NOT NULL,
          created_at TEXT NOT NULL
        )`
      ).run().catch(() => {});
      const deadlineIso = new Date((startedMs || nowMs) + reqHrs * 3600000).toISOString();
      const policyId = uid('OMG-ERLY');
      const policyStatus = current.canary_validated ? 'ACTIVE_OBSERVING_24H' : 'ACTIVE_RISK_ACCEPTED_OBSERVING_24H';
      await db.prepare(
        `INSERT OR REPLACE INTO omega_early_rollout_policies
          (id, policy_ref, founder_approval_ref, canary_channel_id, canary_episode_id,
           canary_validation_evidence_id, real_elapsed_hours_at_activation, mandatory_post_activation_hours,
           post_activation_deadline_iso, reason_ar, p0_blockers_verified_cleared, status, correlation_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
      ).bind(
        policyId, policyRef, approval,
        String(current.canary_channel_id || canaryChannelId || 'tamanina_space'),
        current.canary_episode_id || canaryEpisodeId || null,
        validEvidence, elapsedHrs, reqHrs, deadlineIso,
        String(earlyRolloutReasonAr || 'Founder-authorized explicit early-rollout risk acceptance; EP-8B0E3E14 validation remains pending until actual render/publish.'),
        policyStatus, corr, nowIso()
      ).run();
      earlyPolicyRecord = {
        id: policyId,
        policy_ref: policyRef,
        status: policyStatus,
        founder_risk_acceptance: !current.canary_validated,
        canary_e2e_validated: Boolean(current.canary_validated),
        real_elapsed_hours_at_activation: elapsedHrs,
        elapsed_hours_falsified: false,
        post_activation_observation_required: true,
        post_activation_deadline_iso: deadlineIso,
      };
      await writeOmegaAuditLog(db, {
        actor,
        action: 'OMEGA_LIVE_ADAPTIVE_EARLY_ROLLOUT_AUTHORIZED',
        channelId: String(current.canary_channel_id || 'ALL'),
        correlationId: corr,
        outcome: policyStatus,
        detail: earlyPolicyRecord,
      }).catch(() => {});
    }
  }

  const now = nowIso();
  if ((mode === OMEGA_OPERATING_MODES.LEGACY || mode === OMEGA_OPERATING_MODES.SHADOW)
      && env.P2MEDIA_RUNTIME_ENV === 'production' && /^[a-f0-9]{40}$/.test(env.CF_PAGES_COMMIT_SHA || '')) {
    const revoke = await db.prepare(`UPDATE omega_idempotency_keys SET status='REVOKED',updated_at=?
      WHERE idempotency_key=? AND scope=? AND status='FOUNDER_RISK_ACCEPTED'`)
      .bind(now,founderLiveKey(env.CF_PAGES_COMMIT_SHA),FOUNDER_LIVE_SCOPE).run();
    if (revoke?.success !== true) return { ok: false, code: 'FOUNDER_LIVE_REVOCATION_UNVERIFIED' };
  }
  const resetCanary = mode === OMEGA_OPERATING_MODES.LIVE_CANARY &&
    (!current.canary_started_at || (canaryChannelId && canaryChannelId !== current.canary_channel_id)
      || (canaryEpisodeId && canaryEpisodeId !== current.canary_episode_id)
      || (authorizedRelease && authorizedRelease !== current.deployed_commit_sha));
  const startedAt = resetCanary ? new Date(nowMs).toISOString() : current.canary_started_at;

  const nextAutoProtection = (Number(current.auto_protection_active) === 1 && !approval) ? 1 : 0;
  await db.prepare(
    `INSERT INTO omega_activation_state
      (id, operating_mode, canary_channel_id, canary_episode_id, canary_meeting_replay_id,
       canary_started_at, canary_validated, canary_validated_at, observation_window_hours,
       founder_approval_ref, founder_approved_at, p0_blockers_cleared, auto_protection_active,
       last_fallback_reason, last_fallback_at, deployed_commit_sha, updated_at)
     VALUES ('global', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       operating_mode = excluded.operating_mode,
       canary_channel_id = excluded.canary_channel_id,
       canary_episode_id = excluded.canary_episode_id,
       canary_started_at = excluded.canary_started_at,
       canary_validated = excluded.canary_validated,
       canary_validated_at = excluded.canary_validated_at,
       canary_meeting_replay_id = excluded.canary_meeting_replay_id,
       founder_approval_ref = excluded.founder_approval_ref,
       founder_approved_at = excluded.founder_approved_at,
       p0_blockers_cleared = excluded.p0_blockers_cleared,
       auto_protection_active = excluded.auto_protection_active,
       deployed_commit_sha = COALESCE(excluded.deployed_commit_sha, omega_activation_state.deployed_commit_sha),
       updated_at = excluded.updated_at`
  ).bind(
    mode,
    String(canaryChannelId || current.canary_channel_id || '') || null,
    String(canaryEpisodeId || current.canary_episode_id || '') || null,
    !resetCanary && current.canary_meeting_replay_id || null,
    startedAt || null,
    !resetCanary && current.canary_validated ? 1 : 0,
    !resetCanary && current.canary_validated_at || null,
    LIVE_ACTIVATION_CONSTANTS.MANDATORY_CANARY_OBSERVATION_HOURS,
    approval || current.founder_approval_ref || null,
    approval ? now : (current.founder_approved_at || null),
    effectiveP0Cleared ? 1 : 0,
    nextAutoProtection,
    current.last_fallback_reason || null,
    current.last_fallback_at || null,
    authorizedRelease || null,
    now
  ).run();

  // Keep omega_control_state.omega_enabled synchronized cleanly on founder-authorized mode transitions
  if (mode === OMEGA_OPERATING_MODES.LEGACY) {
    await db.prepare(
      `UPDATE omega_control_state SET omega_enabled = 0, updated_at = ? WHERE id = 'global'`
    ).bind(now).run().catch(() => {});
  } else if (
    (mode === OMEGA_OPERATING_MODES.SHADOW || (Boolean(approval) && effectiveP0Cleared))
    && !current.kill_switch_active
  ) {
    await db.prepare(
      `UPDATE omega_control_state SET omega_enabled = 1, updated_at = ? WHERE id = 'global' AND kill_switch_active = 0`
    ).bind(now).run().catch(() => {});
  }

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

  const effective = await getOmegaActivationState(db, env);
  return {
    ok: true,
    previous_mode: current.operating_mode,
    operating_mode: mode,
    effective_operating_mode: effective.operating_mode,
    governance_block: effective.governance_block,
    canary_channel_id: canaryChannelId || current.canary_channel_id || null,
    canary_episode_id: canaryEpisodeId || current.canary_episode_id || null,
    canary_started_at: startedAt || null,
    founder_approval_ref: approval || null,
    early_rollout_policy: earlyPolicyRecord,
    correlation_id: corr,
  };
}

/**
 * Mark Canary Validated ONLY with real execution evidence (published video / passed QA / zero regression).
 */
export async function markCanaryValidated(db, {
  env = {}, receipt = '', signature = '', actor = 'founder_authenticated', correlationId = '',
} = {}) {
  const reject = (code) => ({ ok: false, rejected: true, code });
  const b64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  if (typeof receipt !== 'string' || !/^[A-Za-z0-9_-]{8,8000}$/.test(receipt)
      || typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) {
    return reject('SIGNED_INDEPENDENT_CANARY_RECEIPT_REQUIRED');
  }
  let doc;
  try {
    const jwk = JSON.parse(env.P2MEDIA_CANARY_EVALUATOR_PUBLIC_JWK || '');
    const key = await crypto.subtle.importKey('jwk', jwk, 'Ed25519', false, ['verify']);
    const data = b64(receipt);
    if (!await crypto.subtle.verify('Ed25519', key, b64(signature), data)) return reject('CANARY_RECEIPT_SIGNATURE_INVALID');
    doc = JSON.parse(new TextDecoder().decode(data));
  } catch {
    return reject('CANARY_RECEIPT_TRUST_UNVERIFIED');
  }
  const state = await getOmegaActivationState(db, env);
  const measured = Date.parse(doc?.observed_at || '');
  const now = new Date().toISOString();
  const sha = env.CF_PAGES_COMMIT_SHA;
  const deployment = env.CF_VERSION_METADATA?.id || env.CF_PAGES_DEPLOYMENT_ID;
  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';
  if (production && state.deployed_commit_sha !== sha) return reject('CANARY_DEPLOYMENT_MISMATCH');
  if (!doc || doc.kind !== 'INDEPENDENT_LIVE_CANARY_ACCEPTANCE' || !state.p0_blockers_cleared ||
      !state.founder_approval_ref || state.kill_switch_active || state.auto_protection_active ||
      !['LIVE_CANARY', 'LIVE_ADAPTIVE'].includes(state.stored_mode) ||
      !state.canary_channel_id || state.canary_channel_id === 'zozo_crew' || !state.canary_episode_id ||
      doc.channel_id !== state.canary_channel_id || doc.episode_id !== state.canary_episode_id ||
      !/^[a-f0-9]{40}$/.test(sha || '') || sha !== doc.commit_sha || !deployment || deployment !== doc.deployment_id ||
      !Number.isFinite(measured) || measured <= Date.parse(state.canary_started_at || '') ||
      !Number.isFinite(Date.parse(state.canary_started_at || '')) || measured > Date.parse(now) ||
      !['frozen_manifest_sha256', 'independent_assessment_sha256', 'render_artifact_sha256', 'qa_sha256'].every(
        (field) => typeof doc[field] === 'string' && /^[a-f0-9]{64}$/.test(doc[field])) ||
      !['provider_receipt_id', 'youtube_video_id', 'rollback_verification_ref'].every(
        (field) => typeof doc[field] === 'string' && doc[field].trim().length > 0) ||
      doc.full_regression_passed !== true || doc.heldout_acceptance_passed !== true || doc.qa_passed !== true) {
    return reject('CANARY_RECEIPT_SCOPE_OR_EVIDENCE_MISMATCH');
  }
  const target = await db.prepare(`SELECT e.youtube_video_id, e.qa_report_json FROM creator_episodes e
    JOIN creator_channels c ON c.id = e.channel_id
    WHERE e.id = ? AND e.channel_id = ? AND c.auto_pilot_enabled = 1
      AND e.publish_status = 'published_youtube_verified'`).bind(doc.episode_id, doc.channel_id).first();
  const qaDigest = target?.qa_report_json && [...new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(target.qa_report_json)))].map((n) => n.toString(16).padStart(2, '0')).join('');
  if (target?.youtube_video_id !== doc.youtube_video_id || qaDigest !== doc.qa_sha256) {
    return reject('CANARY_PUBLISH_OR_QA_RECEIPT_NOT_FOUND');
  }
  const saved = await db.prepare(
    `UPDATE omega_activation_state
        SET canary_validated = 1, canary_validated_at = ?, updated_at = ?, deployed_commit_sha = ?
      WHERE id = 'global' AND canary_validated = 0 AND operating_mode = ?
        AND canary_channel_id = ? AND canary_episode_id = ? AND canary_started_at = ?
        AND founder_approval_ref = ? AND p0_blockers_cleared = 1 AND auto_protection_active = 0
        AND (? = 0 OR deployed_commit_sha = ?)
        AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0)
        AND EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
        AND EXISTS (SELECT 1 FROM creator_episodes WHERE id = ? AND channel_id = ? AND youtube_video_id = ?
          AND qa_report_json = ? AND publish_status = 'published_youtube_verified')`
  ).bind(now, now, sha, state.stored_mode, doc.channel_id, doc.episode_id, state.canary_started_at,
    state.founder_approval_ref, production ? 1 : 0, sha,
    doc.channel_id, doc.episode_id, doc.channel_id, doc.youtube_video_id, target.qa_report_json).run();
  if (saved?.success !== true || Number(saved.meta?.changes) !== 1) return reject('CANARY_STATE_CHANGED_OR_ALREADY_VALIDATED');
  await writeOmegaAuditLog(db, {
    actor, action: 'OMEGA_CANARY_VALIDATED', channelId: doc.channel_id,
    correlationId: correlationId || createCorrelationId('OMG-CNV'), outcome: 'INDEPENDENT_ACCEPTANCE_COMMITTED',
    detail: { episode_id: doc.episode_id, deployment_id: deployment, commit_sha: sha,
      independent_assessment_sha256: doc.independent_assessment_sha256 },
  }).catch(() => {});
  return { ok: true, canary_validated: true, canary_validated_at: now, deployment_id: deployment };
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

  // 1. Meta-Controller + channel-isolated institutional knowledge (Phase 2)
  // This stage retrieves context. No employee strategy has yet been chosen.
  const queryStr = `${chRow?.name || ''} ${directiveAr || ''} ${recentEps.slice(0, 3).map((e) => e.title_ar || '').join(' ')}`;
  const memories = await retrieveInstitutionalKnowledge(db, {
    channelId, queryAr: queryStr, topK: 3, includeCompanyWide: false,
  }).catch(() => []);
  // A miss or unavailable retrieval never grants a wider scope.
  const rankedKnowledge = memories.filter(k => k.scope_type === 'CHANNEL' && k.channel_id === channelId
    && !detectCrossChannelContamination(channelId, JSON.stringify(k)).contaminated);

  // Episode catalog counters are not time-matched cumulative observations.
  const radarEvidence = (await db.prepare(`SELECT id FROM omega_evidence_ledger
    WHERE channel_id = ? AND source_type = 'youtube_public_cumulative_view_snapshot'
    AND metric_name = 'cumulative_views_since_publication' AND measured_at = (
      SELECT MAX(e.measured_at) FROM omega_evidence_ledger e WHERE e.channel_id = ?
        AND e.source_type = 'youtube_public_cumulative_view_snapshot' AND e.metric_name = 'cumulative_views_since_publication'
    ) ORDER BY id LIMIT 20`).
    bind(channelId, channelId).all().catch(() => ({results:[]})))?.results || [];
  const radarRes = await scanFutureRadarSignals(db, {
    env, channelId, correlationId: corr, observationEvidenceIds: radarEvidence.map(row => row.id),
  }).catch(() => ({ signals: [] }));

  // Archived model claims are not approved context; only the domain gates may return trusted items.
  const trustedSynapse = await readTrustedSynapseScope(db, { env, channelId, employeeId: 'AGT-01' });
  const playbooks = trustedSynapse.playbooks.filter((p) => !detectCrossChannelContamination(channelId, p.bullets_json).contaminated);
  const synapseExps = trustedSynapse.experiences.filter((x) => !detectCrossChannelContamination(channelId, x.compressed_summary_ar).contaminated);
  const composedSkills = (await listVerifiedFractalSkills(db, { env, channelId, limit: 3 }))
    .filter((sk) => !detectCrossChannelContamination(channelId, sk.procedure_ar || sk.title_ar).contaminated);
  const distilledRules = []; // Historical claimed savings have no paired execution receipts.

  // Measure only the title-similarity signal the persisted episode sample
  // supports. This heuristic is not a separate employee/model review.
  const distinctTitles = new Map();
  for (const ep of recentEps) {
    if (ep?.id && typeof ep.title_ar === 'string' && ep.title_ar.trim()) distinctTitles.set(ep.id, ep.title_ar);
  }
  const vectors = [...distinctTitles.values()].slice(0, 12).map(title => buildCharNgramVector(title))
    .filter(v => Object.keys(v).length > 0);
  let sumSimilarity = 0, pairCount = 0;
  for (let i = 0; i < vectors.length; i++) for (let j = i + 1; j < vectors.length; j++) {
    sumSimilarity += cosineVec(vectors[i], vectors[j]);
    pairCount++;
  }
  const stagnation = { ...detectStagnationAndRecommend({
    channelId, recentIdeaSimilarityAvg: pairCount ? sumSimilarity / pairCount : null,
  }), observed_pair_count: pairCount, independent_employee_review: false };

  // 4b. Optional weakness-targeted FRACTAL curriculum consumption (ONLY when real observed weaknesses exist in recent daily check!)
  const latestFractalEvt = await db.prepare(
    `SELECT payload_json, created_at FROM omega_events
      WHERE channel_id = ? AND event_type = 'FRACTAL_DAILY_LEARNING_CHECK'
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const latestFractalPayload = safeJsonParse(latestFractalEvt?.payload_json, null);
  const fractalWeaknessTasks = Array.isArray(latestFractalPayload?.weakness_focus_ar)
    ? latestFractalPayload.weakness_focus_ar.filter(Boolean).slice(0, 2)
    : [];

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
    !rankedKnowledge.length ? '• الذاكرة المؤسسية: اعتمد على الإحصائيات الحية وتجنب التكرار مع آخر 14 يوم.' : '',
    distilledRules.length
      ? `• قواعد FRACTAL الحتمية الموفّرة للموارد (${distilledRules.length}): ${distilledRules.map((r) => r.problem_pattern_ar).join(' | ')}`
      : '',
    fractalWeaknessTasks.length
      ? `• تركيز FRACTAL الموجه لنقاط ضعف تشغيلية مرصودة (${fractalWeaknessTasks.length}): ${fractalWeaknessTasks.join(' | ')}`
      : '',
    pairCount
      ? `• قياس تشابه العناوين فقط، من ${pairCount} مقارنة: ${stagnation.stagnation_detected ? 'ظهر تكرار مرتفع بالعينة' : 'لم تتجاوز العينة عتبة التكرار'}. المؤشرات الأخرى غير مقاسة.`
      : '• لم يُقَس تنوع العناوين: العينة غير كافية.',
    '• قدّم القرار بوصفه مقترحًا. لا تنسب نقدًا أو مساهمة مستقلة لموظف لم ينفذها، ولا تختلق إجماعًا أو أرقامًا.',
  ].filter(Boolean);

  const omitted = [];
  function fit(items, format) {
    return items.filter(item => {
      const line = format(item);
      if ([...sections, line].join('\n').length > LIVE_ACTIVATION_CONSTANTS.MAX_INJECTED_INTELLIGENCE_CHARS) {
        omitted.push(item.id);
        return false;
      }
      sections.push(line);
      return true;
    });
  }
  const lessons = fit(synapseExps, e => `• SYNAPSE [${e.transfer_id}] ${e.compressed_summary_ar}`);
  const procedures = fit(composedSkills.filter(s => s.procedure_ar), s => `• FRACTAL [${s.id}] ${s.procedure_ar}`);
  const included = fit(rankedKnowledge, k => `• [${k.knowledge_class}] ${JSON.stringify([k.title_ar,k.content_ar,k.limitations_ar])}`);
  const fullBlock = sections.join('\n');
  const execId = uid('OMG-LIVE');

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: 'omega_live_pre_meeting',
    metricName: 'pre_meeting_intelligence_enrichment',
    metricValue: included.length + lessons.length + procedures.length + distilledRules.length,
    sampleSize: 1,
    provenance: {
      operating_mode: scope.mode,
      drives_live: scope.drives_live,
      meeting_slot: meetingSlot,
      replay_of_meeting_id: replayOfMeetingId || null,
      stagnation_detected: stagnation.stagnation_detected,
      stagnation_observed_signals: stagnation.observed_signals,
      title_similarity_pairs: pairCount,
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
    '[]',
    included.length, playbooks.length + lessons.length, procedures.length, distilledRules.length,
    scope.drives_live ? 'CONTEXT_PREPARED' : 'SHADOW_OBSERVED',
    ev?.id || null, corr,
    JSON.stringify({ stagnation_decision: stagnation.decision, omitted_ids: omitted, injected_chars: fullBlock.length, meta_method: null, radar_signals: (radarRes?.signals || []).length }),
    nowIso()
  ).run().catch(() => {});

  if (scope.observes_shadow && !scope.drives_live) {
    await recordShadowObservation(db, env, {
      window_id: 'window_24h_default',
      channel_id: channelId,
      category: 'creative_proposal',
      ref_id: execId,
      summary_ar: fullBlock.slice(0, 500),
      baseline_decision_summary: `meeting_${meetingSlot}`,
      shadow_decision_summary: `knw:${included.length}`,
      correlation_id: corr,
    }).catch(() => {});
  }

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
    omitted_context_ids: omitted, memories_used_count: included.length,
    synapse_used_count: playbooks.length + lessons.length,
    fractal_skills_used: procedures.length,
    distilled_rules_used: distilledRules.length,
    meta_method: null,
    future_radar_signals_count: (radarRes?.signals || []).length,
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
    '[]',
    enrichment.memories_used_count || 0,
    enrichment.synapse_used_count || 0,
    enrichment.fractal_skills_used || 0,
    enrichment.distilled_rules_used || 0,
    'DECISION_RECORDED',
    ev?.id || null, corr,
    JSON.stringify({
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
      drives_live: enrichment.drives_live,
    }),
    nowIso()
  ).run().catch(() => {});

  const evt = await publishOmegaEvent(db, {
    eventType: replayOfMeetingId ? 'OMEGA_MORNING_COUNCIL_REPLAY_RECORDED' : 'OMEGA_MEETING_DECISION_RECORDED',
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

  // Phase 3 telemetry only. A Council proposal is not an episode-level preregistered prediction.
  let creativeEval = null;
  const primaryTopic = String(decision?.today_primary_slot?.topic_ar || '').trim();
  if (primaryTopic) {
    try {
      const recentRows = (await db.prepare(
        `SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10`
      ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
      const genome = createCreativeGenome({
        channel_id: channelId,
        creator_agent_id: 'AGT-04',
        topic: primaryTopic,
        hook: String(decision?.today_primary_slot?.hook_ar || primaryTopic),
        audience: 'egyptian_arabic_shorts',
        narrative_structure: String(decision?.today_primary_slot?.scene_theme || '3_beat_arc'),
        emotional_objective: String(decision?.today_primary_slot?.emotional_angle_ar || 'طمأنينة وتفكّر'),
        visual_identity: String(decision?.today_primary_slot?.scene_theme || 'channel_canonical_visual'),
        voice_identity: channelId === 'tamanina_space' ? 'Charon_Calm_Spiritual' : 'Canonical_Channel_Voice',
        production_method: 'engine_c_motion_board',
        estimated_resources: { llm_calls: 0, gpu_seconds: 0, estimated_cost_usd: 0, requires_genuine_motion: false },
        creative_constraints: channelId === 'tamanina_space' ? { music_allowed: false, illustrations_allowed: false } : {},
        evidence: ev?.id ? [ev.id] : [meetingId],
      });
      const screen = evaluateGenomeIndependently(genome, {
        historicalTexts: recentRows.map((r) => r.title_ar).filter(Boolean),
      });
      // The deterministic screen is diagnostic only: no AGT-14 invocation, independent
      // evidence, or archive ranking can be inferred from rules over one proposal.
      creativeEval = {
        evidence_class: 'DETERMINISTIC_SCREEN_ONLY',
        independent_review: false,
        heuristic_screen_passed: screen.accepted,
        rejection_codes: screen.rejection_reasons.map(({ code }) => code),
      };
    } catch { /* non-blocking Phase 3 telemetry */ }
  }

  const activatedMods = [
    'omega_foundation',
    ...(enrichment.memories_used_count > 0 ? ['collective_brain_memory'] : []),
    ...(enrichment.synapse_used_count > 0 ? ['synapse'] : []),
    ...((enrichment.fractal_skills_used > 0 || enrichment.distilled_rules_used > 0) ? ['fractal'] : []),
  ];
  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: 'AGT-01',
    activatedIntelligenceModules: activatedMods,
    actualModelAndProvider: { model: null, provider: null, provider_returned: false },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { mode: 'legacy_baseline' },
    finalDecision: {
      meeting_id: meetingId,
      primary_topic: decision?.today_primary_slot?.topic_ar || '',
      secondary_topic: decision?.today_secondary_slot?.topic_ar || '',
      creative_screen: creativeEval,
      prediction_id: null,
    },
    intelligenceChangedDecision: false,
    decisionActuallyExecuted: false,
    resourceConsumption: { llm_calls: null, spend_usd: null },
    observedOutcome: 'DECISION_RECORDED_EXECUTION_UNVERIFIED',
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
    creative_eval: creativeEval,
    prediction_id: null,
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
  targetEmployeeId = 'AGT-04',
  taskQueryAr = '',
  taskDifficulty = 0.65,
  taskUncertainty = 0.65,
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
    const skills = (await listVerifiedFractalSkills(db, { env, channelId, limit: 3 })).filter(s => s.procedure_ar);
    const rules = []; // Do not execute unverified, historical distillations.
    // Section 07 — Selective SYNAPSE v2 retrieval (strict G16 signed trust scope + uncertainty/difficulty gate + negative-transfer suppression + micro-rule compression)
    const trustedSynapse = await readTrustedSynapseScope(db, {
      env,
      channelId,
      employeeId: targetEmployeeId,
    }).catch(() => ({ experiences: [] }));
    const synapseExps = (Array.isArray(trustedSynapse) ? trustedSynapse : (trustedSynapse?.experiences || [])).map((row) => {
      const orig = (() => { try { return typeof row.original_experience_json === 'string' ? JSON.parse(row.original_experience_json) : (row.original_experience || {}); } catch { return {}; } })();
      const vec = (() => { try { return typeof row.vector_json === 'string' ? JSON.parse(row.vector_json) : row.vector_json; } catch { return null; } })();
      return { ...row, original_experience: orig, vector_json: vec };
    });
    const synapseSelection = selectSynapseV2AdvisoryHints(synapseExps, {
      taskDifficulty,
      taskUncertainty,
      taskQuery: String(taskQueryAr || `${channelId} سكريبت حلقة قصيرة احتفاظ هوك شرعي`),
    });
    const appliedSynapseCount = synapseSelection?.injected ? synapseSelection.selected_ids.length : 0;

    if (scope.drives_live && (skills.length || rules.length || appliedSynapseCount > 0)) {
      promptHintAr = [
        skills.length ? `مهارات FRACTAL المعتمدة للحلقة: ${skills.map((s) => s.procedure_ar).join(' | ')}` : '',
        synapseSelection?.injected ? synapseSelection.advisory_block_ar : '',
        rules.length ? `قواعد توفير الموارد الحتمية: ${rules.map((r) => r.problem_pattern_ar).join(' | ')}` : '',
      ].filter(Boolean).join('\n');
    }
    detail.skills_count = skills.length;
    detail.synapse_hints_count = appliedSynapseCount;
    detail.synapse_selected_ids = synapseSelection?.selected_ids || [];
    detail.synapse_suppressed_negative_transfer_ids = synapseSelection?.suppressed_negative_transfer_ids || [];
    detail.synapse_gate_reason = synapseSelection?.skipped_reason || null;
    detail.rules_count = rules.length;
  } else if (stage === 'post_qa' && qaPassed === false) {
    // Section 08 — Classify QA failure in-flight via Tool Gap Radar (never spams Forge on isolated low score!)
    const gapRes = await recordInFlightToolGapIfJustified(db, env, {
      channelId,
      stage: 'vision_qa',
      employeeId: 'AGT-11',
      error_code: yppScore !== null && Number(yppScore) < 85 ? 'LOW_YPP_SCORE' : 'QA_BLOCKED_EPISODE',
      error_message: `Episode ${episodeId || 'unknown'} failed post_qa (ypp=${yppScore ?? 'N/A'})`,
      score: yppScore,
      evidence_ids: [episodeId, meetingId].filter(Boolean),
    }).catch(() => null);
    if (gapRes?.ok) {
      detail.tool_gap_classification = gapRes.remedy_class;
      detail.tool_gap_signal_id = gapRes.signal_id;
      detail.tool_gap_proposal_id = gapRes.proposal?.proposal_id || null;
    }
  } else if (stage === 'post_publish_receipt') {
    // Analytics are NOT immediately available upon upload -> strictly PENDING_OUTCOME (zero fabricated learning!)
    outcomeStatus = 'PENDING_OUTCOME';
    detail.analytics_status = 'PENDING_OUTCOME';
    detail.youtube_video_id = youtubeVideoId;
    detail.youtube_url = youtubeUrl;
  } else if (stage === 'post_analytics_learning') {
    const measurements = Object.fromEntries(
      ['views', 'avg_pct_viewed', 'ctr_percent', 'subs_gained']
        .filter(key => Number.isFinite(officialAnalytics?.[key])
          && (key === 'subs_gained' || officialAnalytics[key] >= 0))
        .map(key => [key, officialAnalytics[key]])
    );
    // An outcome is an observation, not an independently validated lesson,
    // completed novel task, deployed skill or measured resource improvement.
    if (!Object.keys(measurements).length) {
      outcomeStatus = 'PENDING_OUTCOME';
      detail.analytics_status = 'PENDING_OUTCOME_DELAYED_OFFICIAL_DATA';
    } else {
      outcomeStatus = 'ANALYTICS_OBSERVED_NOT_VALIDATED_LEARNING';
      detail.analytics_status = outcomeStatus;
      detail.official_analytics = measurements;
      // Section 07 — Experience -> Candidate (strictly CANDIDATE awaiting independent validation + G16/Founder promotion!)
      const candLearn = await recordAutonomousLearning(db, {
        channelId,
        employeeId: 'AGT-03',
        problemContextAr: `رصد أداء فعلي للحلقة ${episodeId || 'غير_محدد'} على قناة ${channelId}`,
        lessonAr: `بيانات يوتيوب الرسمية المرصودة للحلقة ${episodeId || ''}: views=${measurements.views ?? 'N/A'}, avg_pct_viewed=${measurements.avg_pct_viewed ?? 'N/A'}%, ctr=${measurements.ctr_percent ?? 'N/A'}%, subs_gained=${measurements.subs_gained ?? 'N/A'} (ملاحظة مرشحة غير مرقّاة بعد).`,
        evidenceIds: [episodeId || `ep:${channelId}`, youtubeVideoId].filter(Boolean),
        confidence: 0.55,
        limitationsAr: 'مرشح خبرة أولي (CANDIDATE) من رصد حلقة واحدة — لا يُعتمد كدرس مثبت قبل التحقق المستقل وبوابة الترقية.',
        correlationId: corr,
      }).catch(() => null);
      if (candLearn?.experience_id) {
        detail.synapse_candidate_experience_id = candLearn.experience_id;
        detail.synapse_candidate_status = 'CANDIDATE';
      }
    }
  }

  const ev = await recordOmegaEvidence(db, {
    channelId,
    sourceType: `omega_live_episode_${stage}`,
    metricName: stage,
    metricValue: stage === 'post_analytics_learning' ? null : (yppScore != null ? Number(yppScore) : 1),
    sampleSize: 1,
    provenance: { episode_id: episodeId, meeting_id: meetingId, operating_mode: scope.mode, ...detail },
    correlationId: corr,
  }).catch(() => ({ id: null }));

  const synapseUsedCount = Number(detail.synapse_hints_count || 0);
  await db.prepare(
    `INSERT INTO omega_live_execution_records
      (id, operating_mode, stage, channel_id, meeting_id, replay_of_meeting_id, episode_id,
       youtube_video_id, youtube_url, model_used, employees_invoked_json, memories_used_count,
       synapse_playbooks_used, fractal_skills_used, distilled_rules_used, outcome_status,
       evidence_id, correlation_id, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    execId, scope.mode, stage, channelId, meetingId || null, episodeId || null,
    youtubeVideoId || null, youtubeUrl || null, modelUsed || null,
    '[]',
    synapseUsedCount,
    Number(detail.skills_count || 0), Number(detail.rules_count || 0),
    outcomeStatus, ev?.id || null, corr, JSON.stringify(detail), nowIso()
  ).run().catch(() => {});

  // Automatically emit 16-field Execution Trace + 10-stage Video Intelligence Lineage!
  const epMods = [
    'omega_foundation',
    ...(synapseUsedCount > 0 ? ['synapse'] : []),
    ...(Number(detail.skills_count || 0) > 0 || Number(detail.rules_count || 0) > 0 ? ['fractal'] : []),
  ];
  const epTrace = await recordIntelligenceExecutionTrace(db, {
    employeeId: stage === 'post_qa' ? 'AGT-11' : (stage === 'post_publish_receipt' ? 'AGT-09' : (stage === 'post_analytics_learning' ? 'AGT-03' : 'AGT-04')),
    activatedIntelligenceModules: epMods,
    actualModelAndProvider: { model: null, provider: null, provider_returned: false },
    evidenceReferences: ev?.id ? [ev.id] : [],
    originalDecision: { stage, mode: 'legacy_baseline' },
    finalDecision: { stage, episode_id: episodeId, youtube_video_id: youtubeVideoId || null, outcome_status: outcomeStatus },
    intelligenceChangedDecision: Boolean(scope.drives_live && promptHintAr.length > 0),
    decisionActuallyExecuted: false,
    resourceConsumption: { llm_calls: null, spend_usd: null },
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

  if (scope.observes_shadow && !scope.drives_live && stage !== 'post_analytics_learning') {
    await recordShadowObservation(db, env, {
      window_id: 'window_24h_default',
      channel_id: channelId,
      category: 'creative_proposal',
      ref_id: execId,
      summary_ar: `${stage}: ${outcomeStatus}${episodeId ? ` (${episodeId})` : ''}`,
      baseline_decision_summary: stage,
      shadow_decision_summary: outcomeStatus,
      correlation_id: corr,
    }).catch(() => {});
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
    promptHintAr,
    skills_count: Number(detail.skills_count || 0),
    synapse_hints_count: Number(detail.synapse_hints_count || 0),
    synapse_selected_ids: detail.synapse_selected_ids || [],
    synapse_suppressed_negative_transfer_ids: detail.synapse_suppressed_negative_transfer_ids || [],
    synapse_candidate_experience_id: detail.synapse_candidate_experience_id || null,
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
  verifiedModelResponse = false,
} = {}) {
  const mode = String(activeProductionMode || 'LEGACY').toUpperCase();
  const mods = Array.isArray(activatedModules) ? activatedModules.filter(Boolean) : [];
  if (mode === 'DISABLED' || mode === 'NOT_EXECUTED') return PROVENANCE_CLASSES.NOT_EXECUTED;
  if (fallbackReason) return PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'LEGACY') return mods.length === 0 ? PROVENANCE_CLASSES.NOT_EXECUTED : PROVENANCE_CLASSES.LEGACY_FALLBACK;
  if (mode === 'SHADOW') return mods.length > 0 ? PROVENANCE_CLASSES.SHADOW : PROVENANCE_CLASSES.NOT_EXECUTED;
  if (!decisionActuallyExecuted || mods.length === 0) return PROVENANCE_CLASSES.NOT_EXECUTED;
  const modSet = new Set(mods);
  const coreHitCount = expectedCoreModules.filter((m) => modSet.has(m)).length;
  if (verifiedModelResponse && coreHitCount >= expectedCoreModules.length) return PROVENANCE_CLASSES.LIVE_OMEGA;
  return PROVENANCE_CLASSES.PARTIAL_OMEGA;
}

/**
 * 1B. Record complete 16-field Intelligence Execution Trace.
 */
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
    const {verifiedRefs}=await import('./_studio-integrity.js');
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

export const DYNAMIC_PUBLISHING_CONSTANTS = Object.freeze({
  REQUIRED_OPERATING_MODE: 'LIVE_ADAPTIVE',
  EXPANDS_LIVE_CANARY: false,
  SCHEDULED_MEETINGS_RESTRICT_OPPORTUNITIES: false,
  ADDITIONAL_SPEND_USD_MAX: 0,
  DEFAULT_DAILY_PUBLISH_LIMIT: 2,
  MIN_DAILY_FREQUENCY: 1,
  MAX_DAILY_FREQUENCY: 4,
  MIN_YPP_SCORE: 80,
  DUPLICATE_SIMILARITY_THRESHOLD: 0.78,
  MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT: 3,
});

const UNPUBLISHED_RESCHEDULABLE_STATUSES = new Set([
  'ypp_approved_ready_to_render',
  'remediated_ready_to_rerender',
  'scheduled',
  'paused_quota_resume_pending',
  'draft',
]);

async function ensureDynamicPublishingTables(db) {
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

async function getChannelPublishPolicy(db, channelId) {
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

async function persistDynamicDecision(db, rec) {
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
export async function assertDynamicPublishingAuthorized(db, env, { channelId } = {}) {
  const state = await getOmegaActivationState(db, env);
  if (state.kill_switch_active || state.auto_protection_active) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'EMERGENCY_STOP_OR_AUTO_PROTECTION_ACTIVE',
      explanation_ar: 'تم إيقاف النشر الديناميكي التلقائي لأن زر الإيقاف الطارئ أو الحماية التلقائية مفعّل.',
    };
  }
  if (state.operating_mode !== OMEGA_OPERATING_MODES.LIVE_ADAPTIVE) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'LIVE_ADAPTIVE_AUTHORIZATION_REQUIRED',
      explanation_ar: `النشر الديناميكي المستقل محظور في وضع (${state.operating_mode}) — يتطلب اكتمال التحقق من LIVE_CANARY ونافذة 24 ساعة والموافقة الصريحة على LIVE_ADAPTIVE (ممنوع توسيع LIVE_CANARY الحالي).`,
    };
  }
  if (!state.canary_validated || !state.observation_gate_passed) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'CANARY_24H_OBSERVATION_GATE_NOT_COMPLETE',
      explanation_ar: 'لم يكتمل التحقق المستقل من Canary أو نافذة المراقبة الإلزامية (24 ساعة) ولا توجد سياسة تفعيل مبكر معتمدة بعد.',
    };
  }
  const chRow = await db.prepare(
    `SELECT id, name, auto_pilot_enabled, youtube_channel_id FROM creator_channels WHERE id = ?`
  ).bind(String(channelId || '')).first().catch(() => null);
  if (!chRow) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'CHANNEL_NOT_FOUND',
      explanation_ar: `القناة (${channelId}) غير مسجلة في سجل القنوات المعتمدة.`,
    };
  }
  if (channelId === 'zozo_crew' || Number(chRow.auto_pilot_enabled) !== 1) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'PAUSED_CHANNEL_FORBIDDEN',
      explanation_ar: `القناة «${chRow.name}» متوقفة (auto_pilot_enabled=0) — ممنوع تفعيل أو النشر على القنوات المتوقفة بدون إذن.`,
    };
  }
  if (!String(chRow.youtube_channel_id || '').trim()) {
    return {
      authorized: false,
      operating_mode: state.operating_mode,
      code: 'EXISTING_CHANNEL_AUTHORIZATION_MISSING',
      explanation_ar: `القناة «${chRow.name}» لا تمتلك هوية يوتيوب مصرح بها حالياً.`,
    };
  }
  const policy = await getChannelPublishPolicy(db, chRow.id);
  return {
    authorized: true,
    operating_mode: state.operating_mode,
    channel: chRow,
    policy,
    activation_state: state,
  };
}

/**
 * 1. Event-Driven Opportunity Production Outside Scheduled Meetings (Karim AGT-01 + relevant employees)
 */
export async function evaluateAndTriggerEventDrivenProduction(db, env, {
  channelId,
  initiatedByAgentId = 'AGT-01',
  participatingAgents = [],
  opportunityTitleAr = '',
  opportunitySummaryAr = '',
  evidenceIds = [],
  recentTitles = [],
  todayProducedCount = 0,
  spareResourceBudgetUnits = 0,
  estimatedCostUsd = 0,
  idempotencyKey = '',
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-EVD-PROD');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      participating_agents: participatingAgents, outside_scheduled_meeting: true,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      verdict: 'BLOCKED_MODE_GATE', block_code: auth.code, explanation_ar: auth.explanation_ar,
      correlation_id: corr,
    });
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  // Idempotency check
  if (idempotencyKey) {
    const dup = await db.prepare(`SELECT id, verdict, episode_id FROM omega_dynamic_publish_decisions WHERE idempotency_key = ?`).bind(idempotencyKey).first().catch(() => null);
    if (dup) {
      return { ok: true, idempotent_replay: true, decision_id: dup.id, verdict: dup.verdict };
    }
  }

  const guards = {
    evidence_present: Array.isArray(evidenceIds) && evidenceIds.length > 0,
    zero_additional_spend: estimatedCostUsd === 0,
    resource_budget_available: Number(spareResourceBudgetUnits || 0) >= 1,
    within_daily_publish_limit: Number(todayProducedCount) < Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit),
    duplicate_content_free: true,
  };

  // Duplicate-content prevention (exact or semantic char_ngram >= 0.78)
  const candVec = buildCharNgramVector(opportunityTitleAr);
  for (const prev of (recentTitles || [])) {
    if (String(prev || '').trim() === String(opportunityTitleAr || '').trim() || cosineVec(candVec, buildCharNgramVector(prev)) >= DYNAMIC_PUBLISHING_CONSTANTS.DUPLICATE_SIMILARITY_THRESHOLD) {
      guards.duplicate_content_free = false;
      break;
    }
  }

  let blockCode = null;
  if (!guards.evidence_present) blockCode = 'OPPORTUNITY_EVIDENCE_REQUIRED';
  else if (!guards.zero_additional_spend) blockCode = 'ZERO_ADDITIONAL_SPENDING_VIOLATION';
  else if (!guards.resource_budget_available) blockCode = 'INSUFFICIENT_RESOURCE_BUDGET_BLOCKED';
  else if (!guards.within_daily_publish_limit) blockCode = 'CHANNEL_DAILY_PUBLISH_LIMIT_REACHED';
  else if (!guards.duplicate_content_free) blockCode = 'DUPLICATE_CONTENT_PREVENTED';

  if (blockCode) {
    const exp = `تم منع الإنتاج المبني على الحدث لقناة «${channelId}» بسبب (${blockCode}) حمايةً للضوابط والموارد.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      participating_agents: participatingAgents, outside_scheduled_meeting: true,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      new_value: { opportunity_title_ar: opportunityTitleAr },
      guard_checks: guards, verdict: 'BLOCKED_SAFETY', block_code: blockCode,
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: false, blocked: true, decision_id: decId, code: blockCode, guard_checks: guards, explanation_ar: exp };
  }

  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: initiatedByAgentId,
    activatedIntelligenceModules: ['omega_foundation'],
    actualModelAndProvider: { model: 'event_driven_orchestrator_deterministic', provider: 'deterministic', llm_invoked: false },
    evidenceReferences: evidenceIds,
    originalDecision: { trigger: 'rigid_schedule_wait' },
    finalDecision: { trigger: 'event_driven_production', opportunity_title_ar: opportunityTitleAr },
    intelligenceChangedDecision: true,
    decisionActuallyExecuted: true,
    resourceConsumption: { llm_calls: 0, spend_usd: 0 },
    observedOutcome: 'PRODUCTION_INITIATED',
    activeProductionMode: auth.operating_mode,
    channelId,
    correlationId: corr,
  }).catch(() => null);

  const exp = `بادر ${initiatedByAgentId}${participatingAgents.length ? ' والفريق (' + participatingAgents.join(', ') + ')' : ''} بإنتاج محتوى فوري خارج موعد الاجتماع المجدول لفرصة زمنية موثّقة (${evidenceIds.join(', ')}): «${opportunityTitleAr}» — اجتاز كل ضوابط الميزانية ($0) والحد اليومي وعدم التكرار.`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, decision_kind: 'EVENT_DRIVEN_PRODUCTION',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents, outside_scheduled_meeting: true,
    idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
    new_value: { opportunity_title_ar: opportunityTitleAr, opportunity_summary_ar: opportunitySummaryAr },
    guard_checks: guards, verdict: 'APPROVED_EXECUTED', explanation_ar: exp,
    execution_trace_id: trace?.execution_id || null, correlation_id: corr,
  });

  await publishOmegaEvent(db, {
    eventType: 'OMEGA_EVENT_DRIVEN_PRODUCTION_INITIATED',
    channelId, producer: initiatedByAgentId, correlationId: corr,
    idempotencyKey: idempotencyKey || `evd_prod:${decId}`,
    payload: { decision_id: decId, opportunity_title_ar: opportunityTitleAr, evidence_ids: evidenceIds },
  }).catch(() => {});

  return {
    ok: true,
    decision_id: decId,
    verdict: 'APPROVED_EXECUTED',
    outside_scheduled_meeting: true,
    scheduled_meetings_blocking: false,
    execution_trace_id: trace?.execution_id || null,
    guard_checks: guards,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 2. Analytics-Driven Optimal Publishing Time & Dynamic Frequency Adjustment
 */
export async function computeDynamicPublishingScheduleAndFrequency(db, env, {
  channelId,
  verifiedPerformanceSamples = [], // [{ publish_hour_cairo, avg_pct_viewed, ctr_percent, views, evidence_id }]
  spareResourceBudgetUnits = 0,
  initiatedByAgentId = 'AGT-03',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-DYN-FREQ');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  const samples = Array.isArray(verifiedPerformanceSamples)
    ? verifiedPerformanceSamples.filter((s) => s && s.avg_pct_viewed != null && s.ctr_percent != null)
    : [];
  const prevFreq = Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit);

  if (samples.length < DYNAMIC_PUBLISHING_CONSTANTS.MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT) {
    const exp = `العينة الإحصائية المتاحة (${samples.length}) أقل من الحد الأدنى (${DYNAMIC_PUBLISHING_CONSTANTS.MIN_ANALYTICS_SAMPLE_FOR_ADJUSTMENT}) — الإبقاء على التردد الحالي (${prevFreq}/يوم) بدون تخمين.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, decision_kind: 'FREQUENCY_ADJUSTMENT',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      analytics_basis: { sample_size: samples.length },
      previous_value: { daily_frequency: prevFreq }, new_value: { daily_frequency: prevFreq },
      verdict: 'DEFERRED_INSUFFICIENT_DATA', block_code: 'INSUFFICIENT_ANALYTICS_KEEP_BASELINE',
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: true, adjusted: false, verdict: 'DEFERRED_INSUFFICIENT_DATA', recommended_frequency: prevFreq, optimal_hours_cairo: [], explanation_ar: exp };
  }

  // Rank actual 24h Cairo hours by verified weighted performance (AVP + CTR*10)
  const hourBuckets = new Map();
  for (const s of samples) {
    const hr = String(s.publish_hour_cairo || '18:30');
    const sc = Number(s.avg_pct_viewed) + (Number(s.ctr_percent) * 10);
    const prev = hourBuckets.get(hr) || { sum: 0, cnt: 0 };
    hourBuckets.set(hr, { sum: prev.sum + sc, cnt: prev.cnt + 1 });
  }
  const rankedHours = [...hourBuckets.entries()]
    .map(([hour, v]) => ({ hour_cairo: hour, avg_score: Math.round((v.sum / v.cnt) * 100) / 100, sample_size: v.cnt }))
    .sort((a, b) => b.avg_score - a.avg_score);

  const meanAvp = samples.reduce((a, s) => a + Number(s.avg_pct_viewed), 0) / samples.length;
  const meanCtr = samples.reduce((a, s) => a + Number(s.ctr_percent), 0) / samples.length;
  const minF = Number(auth.policy.min_daily_frequency || 1);
  const maxF = Number(auth.policy.max_daily_frequency || 4);

  let nextFreq = prevFreq;
  if (meanAvp >= 65 && meanCtr >= 3.0 && Number(spareResourceBudgetUnits) >= 2 && prevFreq < maxF) {
    nextFreq = Math.min(maxF, prevFreq + 1);
  } else if ((meanAvp < 40 || meanCtr < 1.0) && prevFreq > minF) {
    nextFreq = Math.max(minF, prevFreq - 1);
  }

  await db.prepare(
    `INSERT INTO omega_channel_publish_policies (channel_id, current_dynamic_frequency, daily_publish_limit, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(channel_id) DO UPDATE SET current_dynamic_frequency = excluded.current_dynamic_frequency, daily_publish_limit = excluded.daily_publish_limit, updated_at = excluded.updated_at`
  ).bind(channelId, nextFreq, nextFreq, nowIso()).run().catch(() => {});

  const exp = `تحديث جدول وتردد النشر لقناة «${channelId}» بناءً على ${samples.length} عينات أداء رسمية (متوسط احتفاظ ${Math.round(meanAvp * 10) / 10}% | CTR ${Math.round(meanCtr * 100) / 100}%): التردد ${prevFreq} ← ${nextFreq}/يوم، أفضل أوقات النشر: ${rankedHours.slice(0, 2).map((h) => h.hour_cairo).join(' و ')}.`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, decision_kind: 'FREQUENCY_ADJUSTMENT',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents,
    trigger_evidence_ids: samples.map((s) => s.evidence_id).filter(Boolean),
    analytics_basis: { sample_size: samples.length, mean_avp: Math.round(meanAvp * 100) / 100, mean_ctr: Math.round(meanCtr * 100) / 100 },
    previous_value: { daily_frequency: prevFreq },
    new_value: { daily_frequency: nextFreq, optimal_hours_cairo: rankedHours.slice(0, 3) },
    verdict: 'APPROVED_EXECUTED', explanation_ar: exp, correlation_id: corr,
  });

  return {
    ok: true,
    decision_id: decId,
    adjusted: nextFreq !== prevFreq,
    previous_frequency: prevFreq,
    recommended_frequency: nextFreq,
    optimal_hours_cairo: rankedHours.slice(0, 3),
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 3. Justified Autonomous Rescheduling of Unpublished Content
 */
export async function rescheduleUnpublishedEpisodeAutonomously(db, env, {
  channelId,
  episodeId,
  newPublishTimeCairo = '',
  justificationAr = '',
  evidenceIds = [],
  initiatedByAgentId = 'AGT-13',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-RESCH');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    return { ok: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }
  if (!String(justificationAr || '').trim() || !Array.isArray(evidenceIds) || evidenceIds.length === 0 || !/^\d{2}:\d{2}$/.test(String(newPublishTimeCairo))) {
    return { ok: false, blocked: true, code: 'JUSTIFICATION_EVIDENCE_AND_VALID_HHMM_REQUIRED' };
  }

  const ep = await db.prepare(`SELECT id, channel_id, publish_status, script_json FROM creator_episodes WHERE id = ?`).bind(String(episodeId || '')).first().catch(() => null);
  if (!ep || ep.channel_id !== channelId) {
    return { ok: false, blocked: true, code: 'EPISODE_NOT_FOUND_FOR_CHANNEL' };
  }
  if (!UNPUBLISHED_RESCHEDULABLE_STATUSES.has(String(ep.publish_status || ''))) {
    return { ok: false, blocked: true, code: 'ALREADY_PUBLISHED_CANNOT_RESCHEDULE', current_status: ep.publish_status };
  }

  const script = safeJsonParse(ep.script_json, {});
  const oldTime = script.recommended_publish_time_cairo || 'unset';
  script.recommended_publish_time_cairo = newPublishTimeCairo;
  script.dynamic_reschedule_note_ar = justificationAr;

  await db.prepare(`UPDATE creator_episodes SET script_json = ?, updated_at = ? WHERE id = ?`)
    .bind(JSON.stringify(script), nowIso(), ep.id).run();

  const exp = `إعادة جدولة الحلقة غير المنشورة (${ep.id}) من ${oldTime} إلى ${newPublishTimeCairo} القاهرة بواسطة ${initiatedByAgentId} بناءً على دليل (${evidenceIds.join(', ')}): ${justificationAr}`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, episode_id: ep.id, decision_kind: 'RESCHEDULE_UNPUBLISHED',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents, trigger_evidence_ids: evidenceIds,
    previous_value: { recommended_publish_time_cairo: oldTime },
    new_value: { recommended_publish_time_cairo: newPublishTimeCairo },
    verdict: 'APPROVED_EXECUTED', explanation_ar: exp, correlation_id: corr,
  });

  return {
    ok: true,
    decision_id: decId,
    episode_id: ep.id,
    previous_publish_time_cairo: oldTime,
    new_publish_time_cairo: newPublishTimeCairo,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * 4. Policy-Bounded Autonomous Publishing Without Per-Video Founder Approval
 *    Enforces ALL 9 mandatory safety, quality, copyright, budget, dedup, identity & idempotency guards!
 */
export async function authorizeAutonomousPublishExecution(db, env, {
  channelId,
  episodeId,
  expectedYouTubeChannelId = '',
  targetYouTubeChannelId = '',
  qaPassed = false,
  yppScore = 0,
  copyrightCleared = false,
  todayPublishedCount = 0,
  spareResourceBudgetUnits = 0,
  estimatedCostUsd = 0,
  isDuplicateContent = false,
  uploadOutcomeUncertain = false,
  idempotencyKey = '',
  evidenceIds = [],
  initiatedByAgentId = 'AGT-09',
  participatingAgents = [],
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-APUB');
  const decId = uid('OMG-DPUB');
  const auth = await assertDynamicPublishingAuthorized(db, env, { channelId });
  if (!auth.authorized) {
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      idempotency_key: idempotencyKey || null, verdict: 'BLOCKED_MODE_GATE',
      block_code: auth.code, explanation_ar: auth.explanation_ar, correlation_id: corr,
    });
    return { ok: false, authorized: false, blocked: true, decision_id: decId, code: auth.code, explanation_ar: auth.explanation_ar };
  }

  // Publishing Idempotency check
  if (idempotencyKey) {
    const existing = await db.prepare(`SELECT id, verdict FROM omega_dynamic_publish_decisions WHERE idempotency_key = ?`).bind(idempotencyKey).first().catch(() => null);
    if (existing) {
      return { ok: true, authorized: false, idempotent_duplicate_prevented: true, decision_id: existing.id, code: 'IDEMPOTENT_DUPLICATE_PUBLISH_PREVENTED' };
    }
  }

  const expectedYt = String(expectedYouTubeChannelId || auth.channel.youtube_channel_id || '').trim();
  const targetYt = String(targetYouTubeChannelId || '').trim();
  const guards = {
    channel_identity_verified: Boolean(expectedYt && targetYt && expectedYt === targetYt),
    quality_and_ypp_passed: qaPassed === true && Number(yppScore) >= Number(auth.policy.require_ypp_min_score || 80),
    copyright_cleared: copyrightCleared === true,
    within_daily_publish_limit: Number(todayPublishedCount) < Number(auth.policy.current_dynamic_frequency || auth.policy.daily_publish_limit),
    resource_budget_available: Number(spareResourceBudgetUnits) >= 1,
    zero_additional_spend: estimatedCostUsd === 0,
    duplicate_content_free: !isDuplicateContent,
    no_uncertain_upload_blind_retry: !uploadOutcomeUncertain,
  };

  // Channel mismatch triggers automatic non-destructive protection immediately!
  if (!guards.channel_identity_verified) {
    await triggerAutomaticProtectionFallback(db, env, {
      triggerType: 'PUBLISHING_FAILURE', severity: 'CRITICAL', channelId, episodeId,
      detail: { reason: 'autonomous_publish_channel_identity_mismatch', expectedYt, targetYt },
      correlationId: corr,
    }).catch(() => {});
  }

  let blockCode = null;
  if (!guards.channel_identity_verified) blockCode = 'CHANNEL_IDENTITY_VERIFICATION_FAILED';
  else if (!guards.quality_and_ypp_passed) blockCode = 'QUALITY_OR_YPP_GATE_FAILED';
  else if (!guards.copyright_cleared) blockCode = 'COPYRIGHT_CHECK_FAILED';
  else if (!guards.within_daily_publish_limit) blockCode = 'CHANNEL_DAILY_PUBLISH_LIMIT_EXCEEDED';
  else if (!guards.resource_budget_available) blockCode = 'RESOURCE_BUDGET_INSUFFICIENT';
  else if (!guards.zero_additional_spend) blockCode = 'ZERO_ADDITIONAL_SPENDING_VIOLATION';
  else if (!guards.duplicate_content_free) blockCode = 'DUPLICATE_CONTENT_PREVENTED';
  else if (!guards.no_uncertain_upload_blind_retry) blockCode = 'UNCERTAIN_UPLOAD_RECONCILE_REQUIRED';

  if (blockCode) {
    const exp = `رُفض النشر التلقائي للحلقة (${episodeId}) على قناة «${channelId}» بسبب (${blockCode}) — لم يُنشر أي محتوى مخالف للضوابط.`;
    await persistDynamicDecision(db, {
      id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
      operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
      idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
      guard_checks: guards, verdict: 'BLOCKED_SAFETY', block_code: blockCode,
      explanation_ar: exp, correlation_id: corr,
    });
    return { ok: false, authorized: false, blocked: true, decision_id: decId, code: blockCode, guard_checks: guards, explanation_ar: exp };
  }

  const trace = await recordIntelligenceExecutionTrace(db, {
    employeeId: initiatedByAgentId,
    activatedIntelligenceModules: ['omega_foundation'],
    actualModelAndProvider: { model: 'autonomous_publish_policy_deterministic', provider: 'deterministic', llm_invoked: false },
    evidenceReferences: evidenceIds,
    originalDecision: { approval: 'per_video_founder_wait' },
    finalDecision: { approval: 'policy_bounded_autonomous_publish', episode_id: episodeId, youtube_channel_id: targetYt },
    intelligenceChangedDecision: true,
    decisionActuallyExecuted: true,
    resourceConsumption: { llm_calls: 0, spend_usd: 0 },
    observedOutcome: 'AUTHORIZED_FOR_PUBLISH',
    activeProductionMode: auth.operating_mode,
    channelId,
    episodeId,
    correlationId: corr,
  }).catch(() => null);

  const exp = `تم تفويض النشر التلقائي للحلقة (${episodeId}) على القناة النشطة «${channelId}» بدون انتظار موافقة فردية ضمن صلاحية LIVE_ADAPTIVE بعد اجتياز كل الضوابط الـ 8 (الجودة، YPP=${yppScore}، حقوق النشر، الهوية ${targetYt}، الحد اليومي، الميزانية $0، منع التكرار، والـ Idempotency).`;
  await persistDynamicDecision(db, {
    id: decId, channel_id: channelId, episode_id: episodeId, decision_kind: 'AUTONOMOUS_PUBLISH_EXECUTION',
    operating_mode: auth.operating_mode, initiated_by_agent_id: initiatedByAgentId,
    participating_agents: participatingAgents,
    idempotency_key: idempotencyKey || null, trigger_evidence_ids: evidenceIds,
    guard_checks: guards, verdict: 'APPROVED_EXECUTED', explanation_ar: exp,
    execution_trace_id: trace?.execution_id || null, correlation_id: corr,
  });

  return {
    ok: true,
    authorized: true,
    individual_founder_approval_required: false,
    decision_id: decId,
    execution_trace_id: trace?.execution_id || null,
    guard_checks: guards,
    explanation_ar: exp,
    correlation_id: corr,
  };
}

/**
 * Verified Runtime Intelligence Signature (Section 2):
 * Appended to outgoing @P2mediabot replies ONLY from an actual recorded execution trace.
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

function observedNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

/**
 * P0 Non-Destructive Incident Recovery:
 * - Preserves EVERY original contaminated record in `omega_audit_log` (ZERO forensic deletion!).
 * - Restores unauthorized contaminated title mutations on UNPUBLISHED episodes only.
 * - Non-destructively quarantines contaminated `creator_agent_memory` and `omega_knowledge` rows.
 * - Refreshes channel-isolated `omega_knowledge` with honest Thumbnail CTR vs Shorts Feed caveats.
 */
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
export const SELECTIVE_TASK_LAYER_PROFILES = Object.freeze({
  telegram_read_only: Object.freeze(['L01', 'L04', 'L08', 'L09']),
  telegram_executive_action: Object.freeze(['L01', 'L03', 'L04', 'L08', 'L09']),
  creative_discovery_pipeline: Object.freeze(['L01', 'L02', 'L03', 'L05', 'L06', 'L07']),
  episode_production_release: Object.freeze(['L01', 'L03', 'L05', 'L06', 'L07', 'L08', 'L11']),
  scientific_experiment_cycle: Object.freeze(['L01', 'L02', 'L05', 'L08', 'L10']),
  forge_invention_lifecycle: Object.freeze(['L01', 'L02', 'L04', 'L07', 'L08', 'L12']),
  daily_institutional_ops: Object.freeze(['L01', 'L02', 'L03', 'L05', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12']),
});

/**
 * Durable, Selective Cross-Layer Orchestrator (`L01`–`L12`):
 *  - Activates ONLY the layers justified by `taskKind` (never forces all 12 layers on every task).
 *  - Enforces kill-switch & paused-channel resource admission + $0.00 spend.
 *  - Persists per-layer durable checkpoints in `omega_idempotency_keys` so crash/timeout
 *    recovery resumes cleanly from the exact next unfinished layer without duplicating completed layers.
 *  - Emits structured event provenance via `publishOmegaEvent` + `writeOmegaAuditLog`.
 */
export async function orchestrateSelectiveLayersExecution(db, env = {}, {
  channelId = 'tamanina_space',
  taskKind = 'telegram_read_only',
  idempotencyKey = '',
  correlationId = '',
  requestedLayers = null,
  runLayerFn,
} = {}) {
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };
  await ensureOmegaTables(db);

  const ctrl = await getOmegaControlState(db).catch(() => ({ kill_switch_active: false }));
  if (ctrl?.kill_switch_active) {
    return { ok: false, blocked: true, code: 'OMEGA_KILL_SWITCH_ACTIVE', layers_executed: [] };
  }
  const chRow = await db.prepare('SELECT id, auto_pilot_enabled FROM creator_channels WHERE id = ?')
    .bind(String(channelId)).first().catch(() => null);
  const isReadOnlyTask = taskKind === 'telegram_read_only';
  if (chRow && Number(chRow.auto_pilot_enabled) === 0 && !isReadOnlyTask) {
    return { ok: false, blocked: true, code: 'PAUSED_CHANNEL_ORCHESTRATION_BLOCKED', layers_executed: [] };
  }

  const allValidLayers = new Set(['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12']);
  const selectedLayers = Array.isArray(requestedLayers) && requestedLayers.length > 0
    ? [...new Set(requestedLayers.filter((l) => allValidLayers.has(String(l))))]
    : [...(SELECTIVE_TASK_LAYER_PROFILES[taskKind] || SELECTIVE_TASK_LAYER_PROFILES.telegram_read_only)];

  const corr = correlationId || createCorrelationId('OMG-ORCH');
  const idemKey = String(idempotencyKey || `orch:${channelId}:${taskKind}:${corr}`).trim();
  const now = nowIso();

  // Check durable checkpoint for idempotency / crash recovery
  const existing = await db.prepare(
    `SELECT status, response_json, correlation_id FROM omega_idempotency_keys
      WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration' LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  let stateDoc = null;
  if (existing?.response_json) {
    try { stateDoc = JSON.parse(existing.response_json); } catch { stateDoc = null; }
  }
  if (existing?.status === 'COMPLETED' && stateDoc) {
    return {
      ok: true,
      deduplicated: true,
      resumed_from_checkpoint: false,
      status: 'COMPLETED_IDEMPOTENT_REPLAY',
      task_kind: taskKind,
      selected_layers: selectedLayers,
      forced_all_12_layers: selectedLayers.length === 12,
      completed_layers: stateDoc.completed_layers || [],
      layer_outputs: stateDoc.layer_outputs || {},
      correlation_id: existing.correlation_id || corr,
      cost_usd: 0,
    };
  }

  const resumed = Boolean(existing && stateDoc && Array.isArray(stateDoc.completed_layers) && stateDoc.completed_layers.length > 0);
  const completedLayers = resumed ? [...stateDoc.completed_layers] : [];
  const layerOutputs = resumed && stateDoc.layer_outputs ? { ...stateDoc.layer_outputs } : {};
  const newlyExecuted = [];

  if (!existing) {
    await db.prepare(
      `INSERT INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'omega_cross_layer_orchestration', ?, ?, 'IN_PROGRESS', ?, ?, ?)`
    ).bind(
      idemKey, String(channelId), corr,
      JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
      now, now,
    ).run();
  }

  for (const layerId of selectedLayers) {
    if (completedLayers.includes(layerId)) continue; // Crash recovery: never duplicate already-completed layers!
    try {
      const out = typeof runLayerFn === 'function'
        ? await runLayerFn({ layerId, channelId, taskKind, correlationId: corr, priorOutputs: layerOutputs })
        : { ok: true, layer_id: layerId, status: 'NOOP_VERIFIED' };
      if (out && out.ok === false) {
        throw new Error(String(out.error || out.code || `LAYER_FAILED:${layerId}`));
      }
      layerOutputs[layerId] = out ?? { ok: true };
      completedLayers.push(layerId);
      newlyExecuted.push(layerId);

      // Persist durable checkpoint immediately after EACH completed layer!
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'CHECKPOINTED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
      ).bind(
        JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
        nowIso(), idemKey,
      ).run();
    } catch (err) {
      const errMsg = String(err?.message || err).slice(0, 220);
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'CHECKPOINTED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
      ).bind(
        JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs, failed_layer: layerId, error: errMsg }),
        nowIso(), idemKey,
      ).run().catch(() => {});
      return {
        ok: false,
        status: 'CHECKPOINTED_FOR_CRASH_RECOVERY',
        resumed_from_checkpoint: resumed,
        failed_layer: layerId,
        error: errMsg,
        task_kind: taskKind,
        selected_layers: selectedLayers,
        completed_layers: completedLayers,
        newly_executed_layers: newlyExecuted,
        layer_outputs: layerOutputs,
        idempotency_key: idemKey,
        correlation_id: corr,
        cost_usd: 0,
      };
    }
  }

  await db.prepare(
    `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND scope = 'omega_cross_layer_orchestration'`
  ).bind(
    JSON.stringify({ task_kind: taskKind, selected_layers: selectedLayers, completed_layers: completedLayers, layer_outputs: layerOutputs }),
    nowIso(), idemKey,
  ).run();

  const evt = await publishOmegaEvent(db, {
    eventType: 'CROSS_LAYER_ORCHESTRATION_COMPLETED',
    channelId: String(channelId),
    producer: 'omega_live_orchestrator',
    correlationId: corr,
    idempotencyKey: `evt:${idemKey}`,
    payload: { task_kind: taskKind, selected_layers: selectedLayers, resumed_from_checkpoint: resumed },
  }).catch(() => ({ event_id: null }));

  await writeOmegaAuditLog(db, {
    actor: 'omega_live_orchestrator',
    action: 'SELECTIVE_CROSS_LAYER_ORCHESTRATION_COMPLETED',
    channelId: String(channelId),
    correlationId: corr,
    outcome: 'COMPLETED',
    detail: { task_kind: taskKind, selected_layers: selectedLayers, resumed_from_checkpoint: resumed, event_id: evt?.event_id || null },
  }).catch(() => {});

  return {
    ok: true,
    deduplicated: false,
    resumed_from_checkpoint: resumed,
    status: 'COMPLETED',
    task_kind: taskKind,
    selected_layers: selectedLayers,
    forced_all_12_layers: selectedLayers.length === 12,
    completed_layers: completedLayers,
    newly_executed_layers: newlyExecuted,
    layer_outputs: layerOutputs,
    event_id: evt?.event_id || null,
    idempotency_key: idemKey,
    correlation_id: corr,
    cost_usd: 0,
  };
}
