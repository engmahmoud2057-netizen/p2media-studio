/**
 * P2Media Clean Architecture — OMEGA FORGE D1 Persistence & GitHub CI/PR Gateways (Infrastructure)
 * =================================================================================================
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
} from '../../_creator-core.js';
import {
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  FORGE_LAYER_ID,
  FORGE_DAILY_CEILING_REQUESTS,
  FORGE_LAB_ALLOCATION,
  FORGE_MAX_SELF_REPAIR_ATTEMPTS,
  FORGE_CANARY_DEFAULT_PCT,
  FORGE_LIFECYCLE_STAGES,
  FORGE_TERMINAL_STATES,
  ALLOWED_STAGE_TRANSITIONS,
  forgeUid,
  sanitizeUntrustedForgeSignal,
  evaluateCommitCheckRunsStatus,
} from "../../_domain/forge/forge-policies.js";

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
    const { recordAutonomousLearning } = await import("../../_omega-synapse-layer.js");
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

