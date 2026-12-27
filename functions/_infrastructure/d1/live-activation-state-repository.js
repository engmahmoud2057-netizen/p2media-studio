/**
 * P2Media Clean Architecture — OMEGA Activation Mode, Canary & Protection D1 Repository
 * ======================================================================================
 */

import {
  uid,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  recordOmegaEvidence,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  OMEGA_OPERATING_MODES,
  VALID_MODES,
  FOUNDER_LIVE_SCOPE,
  founderLiveKey,
  PROTECTION_TRIGGER_TYPES,
  PROTECTION_TRIGGER_SET,
  LIVE_ACTIVATION_CONSTANTS,
  nowIso,
  safeJsonParse,
} from "../../_domain/orchestration/live-activation-policies.js";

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


