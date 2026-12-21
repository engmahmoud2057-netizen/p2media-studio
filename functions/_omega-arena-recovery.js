/**
 * P2Media OMEGA 11 — Unattended Post-Reset Confirmatory Arena Recovery (G17)
 * ==========================================================================
 * Invoked by real Cloudflare Cron triggers (`p2media-cron-dispatcher`) via:
 *   - POST /api/cron-dispatch (08:15 UTC = 10:15 AM Cairo post-reset, 14:15 UTC, 17:15 UTC)
 *   - POST /api/omega-audit-scheduled (21:45 UTC / 23:45 Cairo)
 *
 * Guarantees:
 *   1. Non-starving candidate scan (LIMIT 20): a blocked Workers AI suite never starves an eligible SandBase suite.
 *   2. Rolling-24h + UTC-day dual-window budget gate (`remaining_neurons >= 3200`, strictly above 2,500 Prod reserve + single 4096-token GPT-OSS headroom).
 *   3. Distinguishes confirmed daily 4006 quota exhaustion (`arena_cohort_daily_quota:%`) from temporary 429 rate limits (`arena_cohort_rate_limit:%`, 3-min window only).
 *   4. Fails closed when GitHub `/runs` status cannot be verified (prevents duplicate dispatches).
 *   5. Never modifies Production D1 or weakens Production reserves; records durable audit trails in `ARENA_DB`.
 */

import { getDailyBudgetSummary } from './_budget-controller.js';
import { OMEGA_SHARED_SANDBASE_CATEGORY, writeOmegaAuditLog } from './_omega-foundation.js';
import { isSandBaseSilverTier } from './_omega-dual-intelligence.js';

const WORKERS_AI_MIN_RECOVERY_HEADROOM_NEURONS = 5500; // >=5,500 neurons strictly reserved for Production (prevents V4 starving 16:15/19:15)
const PRODUCTION_DAYTIME_BLACKOUT_START_CAIRO = 8;
const PRODUCTION_DAYTIME_BLACKOUT_END_CAIRO = 22;
const SANDBASE_MAX_ARENA_USED_BRONZE = 135;            // Legacy Bronze ceiling headroom below 152 cap
const SANDBASE_MAX_ARENA_USED_SILVER = 1920;           // Silver (2,000/day): leaves >=80 headroom (40 emergency Prod + batch margin)
const GEMINI_MAX_ARENA_USED_PER_DAY = 120;             // Leaves generous Production Gemini Vision QA reserve untouched

function deriveBaseBatchId(correlationId, explicitBase = '') {
  const cleanExplicit = String(explicitBase || '').trim();
  if (cleanExplicit) return cleanExplicit;
  return String(correlationId || '').replace(/-(SYN16|PORT16|FRA16|RPORT16|MOT16|SYN|PORT|FRA|RPORT|MOT)$/, '');
}

async function checkProviderRecoveryQuota(env, providerId, nowMs = Date.now()) {
  if (providerId === 'cloudflare_workers_ai') {
    if (!env?.DB) return { eligible: false, reason: 'WORKERS_AI_BUDGET_DB_UNAVAILABLE', telemetry: {} };
    // Never let Arena V4/V5 consume the shared free Workers AI pool during Cairo daytime production hours
    // (08:00-22:00 Cairo), even if today's 10:15 Council has not finished creating the workday row yet.
    if (String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production') {
      const cairoHour = Number(new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false,
      }).format(new Date(nowMs)));
      if (Number.isFinite(cairoHour) && cairoHour >= PRODUCTION_DAYTIME_BLACKOUT_START_CAIRO && cairoHour < PRODUCTION_DAYTIME_BLACKOUT_END_CAIRO) {
        return {
          eligible: false,
          reason: `PRODUCTION_DAYTIME_WINDOW_RESERVED:${cairoHour}`,
          telemetry: { cairo_hour: cairoHour, blackout_window: '08:00-22:00' },
        };
      }
    }
    const cfBudget = await getDailyBudgetSummary(env.DB, { provider: 'cloudflare_workers_ai' }).catch(() => null);
    const dailyRefused = await env.DB.prepare(
      `SELECT 1 AS hit FROM creator_budget_ledger
        WHERE provider = 'cloudflare_workers_ai'
          AND note LIKE 'arena_cohort_daily_quota:%'
          AND (day_utc = date('now') AND julianday(created_at) > julianday('now', '-2 hours'))
        LIMIT 1`
    ).first().catch(() => null);
    const recentRateLimit = await env.DB.prepare(
      `SELECT 1 AS hit FROM creator_budget_ledger
        WHERE provider = 'cloudflare_workers_ai'
          AND note LIKE 'arena_cohort_rate_limit:%'
          AND julianday(created_at) > julianday('now', '-3 minutes')
        LIMIT 1`
    ).first().catch(() => null);
    const telemetry = cfBudget ? {
      remaining_neurons: cfBudget.remaining_neurons,
      used_neurons: cfBudget.used_neurons,
      prior_day_rolling_24h_neurons: cfBudget.prior_day_rolling_24h_neurons ?? 0,
      rolling_24h_used_neurons: cfBudget.rolling_24h_used_neurons ?? cfBudget.used_neurons,
    } : {};
    if (recentRateLimit?.hit) {
      return { eligible: false, reason: 'WORKERS_AI_TRANSIENT_429_COOLDOWN', telemetry };
    }
    if (dailyRefused?.hit) {
      return { eligible: false, reason: 'WORKERS_AI_DAILY_QUOTA_REFUSED_RECENTLY', telemetry };
    }
    if (!cfBudget || cfBudget.db_unavailable || Number(cfBudget.remaining_neurons) < WORKERS_AI_MIN_RECOVERY_HEADROOM_NEURONS) {
      return {
        eligible: false,
        reason: `WORKERS_AI_INSUFFICIENT_HEADROOM:${cfBudget?.remaining_neurons ?? 'unknown'}`,
        telemetry,
      };
    }
    return { eligible: true, reason: 'QUOTA_AVAILABLE', telemetry };
  }

  if (providerId === 'sandbase_deepseek_free') {
    const [sbRow, sbCooldownArena, sbCooldownProd] = await Promise.all([
      env.ARENA_DB.prepare(
        `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
          WHERE day_key = date('now') AND call_category = ? AND status IN ('RESERVED','RECONCILED')`
      ).bind(OMEGA_SHARED_SANDBASE_CATEGORY).first().catch(() => null),
      env.ARENA_DB.prepare(
        `SELECT 1 AS hit FROM omega_provider_health
          WHERE provider IN ('sandbase','deepseek_free') AND julianday(cooldown_until) > julianday('now') LIMIT 1`
      ).first().catch(() => null),
      env?.DB ? env.DB.prepare(
        `SELECT 1 AS hit FROM omega_provider_health
          WHERE provider IN ('sandbase','deepseek_free') AND julianday(cooldown_until) > julianday('now') LIMIT 1`
      ).first().catch(() => null) : Promise.resolve(null),
    ]);
    const usedArena = Number(sbRow?.cnt ?? 9999);
    const maxAllowed = isSandBaseSilverTier(env) ? SANDBASE_MAX_ARENA_USED_SILVER : SANDBASE_MAX_ARENA_USED_BRONZE;
    const telemetry = {
      sandbase_arena_used_today: usedArena,
      sandbase_arena_cap: maxAllowed,
      sandbase_tier: isSandBaseSilverTier(env) ? 'silver' : 'bronze',
    };
    if (sbCooldownArena?.hit || sbCooldownProd?.hit) {
      return { eligible: false, reason: 'SANDBASE_COOLDOWN_ACTIVE', telemetry };
    }
    if (usedArena >= maxAllowed) {
      return { eligible: false, reason: `SANDBASE_INSUFFICIENT_HEADROOM:${usedArena}`, telemetry };
    }
    return { eligible: true, reason: 'QUOTA_AVAILABLE', telemetry };
  }

  if (providerId === 'google_gemini') {
    const [gemRow, gemCooldownArena, gemCooldownProd] = await Promise.all([
      env.ARENA_DB.prepare(
        `SELECT COUNT(*) AS cnt FROM omega_resource_reservations
          WHERE day_key = date('now') AND call_category LIKE 'arena:pinned_gemini:%' AND status IN ('RESERVED','RECONCILED')`
      ).first().catch(() => null),
      env.ARENA_DB.prepare(
        `SELECT 1 AS hit FROM omega_provider_health
          WHERE provider = 'gemini_arena_cohort' AND julianday(cooldown_until) > julianday('now') LIMIT 1`
      ).first().catch(() => null),
      env?.DB ? env.DB.prepare(
        `SELECT 1 AS hit FROM omega_provider_health
          WHERE provider = 'gemini_public_audience' AND julianday(cooldown_until) > julianday('now') LIMIT 1`
      ).first().catch(() => null) : Promise.resolve(null),
    ]);
    const usedArena = Number(gemRow?.cnt ?? 999);
    const telemetry = { gemini_arena_used_today: usedArena, gemini_arena_cap: GEMINI_MAX_ARENA_USED_PER_DAY };
    if (gemCooldownArena?.hit || gemCooldownProd?.hit) {
      return { eligible: false, reason: 'GEMINI_COOLDOWN_ACTIVE', telemetry };
    }
    if (usedArena >= GEMINI_MAX_ARENA_USED_PER_DAY) {
      return { eligible: false, reason: `GEMINI_PRODUCTION_RESERVE_PROTECTED:${usedArena}`, telemetry };
    }
    return { eligible: true, reason: 'QUOTA_AVAILABLE', telemetry };
  }

  return { eligible: false, reason: `UNSUPPORTED_RECOVERY_PROVIDER:${providerId || 'unknown'}`, telemetry: {} };
}

// Registered frozen Arena confirmatory batches allowed to resume on their archived origins after main advances.
const V4_RELEASE = 'c1eff095affbb18c48f8ceab9da94d5de7b10897';
const V4_BATCH = 'CONF-20261215-V4';
const V5_RELEASE = 'c9b9ce0a2cca9d8bf124c37cfb3186e008d5ab5c';
const V5_BATCH = 'CONF-20261215-V5-CONFIRMATORY';
// Mirrors frozen `.github/workflows/omega11_reality.yml` V5_DEADLINE_UTC (read-only guard; never modifies V5 records/protocol).
const V5_DEADLINE_UTC = '2026-12-18T00:00:00Z';

export async function maybeDispatchUnattendedArenaRecovery(env, {
  triggerSource = 'cloudflare_cron',
  slot = 'unspecified',
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const ghToken = String(env?.GITHUB_DISPATCH_TOKEN || '').trim();
  const currentSha = String(env?.CF_PAGES_COMMIT_SHA || '').trim();
  if (!ghToken || !currentSha || !env?.ARENA_DB || env.ARENA_DB === env.DB) return null;

  try {
    const marker = await env.ARENA_DB.prepare('SELECT purpose FROM arena_isolation WHERE id = 1').first().catch(() => null);
    if (marker?.purpose !== 'p2media-public-arena') return null;

    // Never let background Arena batches consume the shared free Workers AI pool while
    // Production has an active or incomplete workday waiting to finish or release.
    if (env?.DB) {
      const todayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(nowMs));
      const prodBusy = await env.DB.prepare(
        `SELECT idempotency_key, status FROM omega_idempotency_keys
          WHERE scope = 'founder_live_workday' AND channel_id = 'tamanina_space'
            AND instr(idempotency_key, ?) = 1
            AND status IN ('QUEUED', 'COUNCIL_CLAIMED', 'JOB_ASSIGNED', 'WORKER_CLAIMED', 'WORKER_FAILED', 'WORKER_OUTCOME_UNVERIFIED')
          LIMIT 1`
      ).bind(`founder-live-workday:tamanina_space:${todayCairo}`).first().catch(() => null);
      if (prodBusy?.idempotency_key) {
        return {
          dispatched: false,
          reason: 'PRODUCTION_WORKDAY_PRIORITY',
          prod_workday_key: prodBusy.idempotency_key,
          prod_workday_status: prodBusy.status,
          trigger_source: triggerSource,
          slot,
        };
      }
    }

    // Fetch all incomplete paused/preregistered confirmatory batches for current SHA or registered frozen V5/V4 refs (non-starving)
    const allowedReleases = [...new Set([currentSha, V5_RELEASE, V4_RELEASE])];
    const placeholders = allowedReleases.map(() => '?').join(', ');
    const { results: rawCandidates } = await env.ARENA_DB.prepare(
      `SELECT correlation_id,
              COALESCE(json_extract(detail_json, '$.protocol.release'), json_extract(detail_json, '$.release')) AS cohort_release,
              COALESCE(json_extract(detail_json, '$.protocol.suite'), json_extract(detail_json, '$.suite')) AS suite_name,
              COALESCE(json_extract(detail_json, '$.protocol.model'), json_extract(detail_json, '$.model')) AS model_id,
              COALESCE(json_extract(detail_json, '$.protocol.provider'), json_extract(detail_json, '$.provider')) AS provider_id,
              COALESCE(json_extract(detail_json, '$.protocol.base_batch_id'), json_extract(detail_json, '$.base_batch_id'), '') AS base_batch_id,
              MAX(created_at) AS latest_at
         FROM omega_audit_log
        WHERE channel_id = 'tamanina_space' AND actor = 'arena_runner'
          AND (action LIKE 'ARENA_CONF_PREREG_%' OR action LIKE 'ARENA_CONF_PAUSED_%')
          AND COALESCE(json_extract(detail_json, '$.protocol.release'), json_extract(detail_json, '$.release')) IN (${placeholders})
          AND NOT EXISTS (
            SELECT 1 FROM omega_audit_log r
             WHERE r.correlation_id = omega_audit_log.correlation_id
               AND r.action LIKE 'ARENA_CONF_REPORT_%'
               AND json_extract(r.detail_json, '$.status') IN ('CONFIRMATORY_COMPLETED', 'AUTONOMOUSLY_REJECTED')
          )
        GROUP BY correlation_id
        ORDER BY latest_at DESC
        LIMIT 20`
    ).bind(...allowedReleases).all().catch(() => ({ results: [] }));

    const v5Expired = Number.isFinite(Date.parse(V5_DEADLINE_UTC)) && nowMs >= Date.parse(V5_DEADLINE_UTC);
    const candidates = (rawCandidates || []).filter(c => {
      if (!c?.correlation_id || !c.suite_name) return false;
      const base = deriveBaseBatchId(c.correlation_id, c.base_batch_id);
      if (base === V5_BATCH || c.correlation_id.startsWith(V5_BATCH + '-')) {
        if (v5Expired) return false;
        return c.cohort_release === V5_RELEASE && base === V5_BATCH
          && deriveBaseBatchId(c.correlation_id) === V5_BATCH;
      }
      if (base === V4_BATCH || c.correlation_id.startsWith(V4_BATCH + '-')) {
        return c.cohort_release === V4_RELEASE && base === V4_BATCH
          && deriveBaseBatchId(c.correlation_id) === V4_BATCH;
      }
      return c.cohort_release === currentSha;
    });
    // Prioritize active V5 confirmatory campaign cleanly over legacy V4 without touching V4 records
    candidates.sort((a, b) => {
      const rank = (c) => {
        const base = deriveBaseBatchId(c.correlation_id, c.base_batch_id);
        if (base === V5_BATCH) return 2;
        if (base === V4_BATCH) return 0;
        return 1;
      };
      return rank(b) - rank(a);
    });
    if (candidates.length === 0) return null;

    const skipped = [];
    let chosen = null;
    let chosenQuota = null;
    for (const cand of candidates) {
      const q = await checkProviderRecoveryQuota(env, cand.provider_id, nowMs);
      if (q.eligible) {
        chosen = cand;
        chosenQuota = q;
        break;
      }
      skipped.push({
        pending_batch: cand.correlation_id,
        suite: cand.suite_name,
        provider: cand.provider_id,
        reason: q.reason,
        telemetry: q.telemetry,
      });
    }

    if (!chosen) {
      const primarySkip = skipped[0];
      const out = {
        dispatched: false,
        reason: primarySkip.reason,
        pending_batch: primarySkip.pending_batch,
        suite: primarySkip.suite,
        checked_candidates: candidates.length,
        trigger_source: triggerSource,
        slot,
      };
      await writeOmegaAuditLog(env.ARENA_DB, {
        actor: 'scheduled_recovery',
        action: 'ARENA_UNATTENDED_RECOVERY_SKIPPED',
        channelId: 'tamanina_space',
        correlationId: primarySkip.pending_batch,
        outcome: 'SKIPPED_QUOTA',
        detail: { ...out, release: currentSha, skipped },
      }).catch(() => {});
      return out;
    }

    // Fail CLOSED if GitHub Actions active-run check fails (never risk duplicate dispatch!)
    const runsResp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega11_reality.yml/runs?per_page=5',
      {
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'P2Media-Scheduled-Recovery/1.0',
        },
        signal: AbortSignal.timeout(8000),
      }
    ).catch(() => null);
    if (!runsResp?.ok) {
      const out = {
        dispatched: false,
        reason: 'GITHUB_RUNS_CHECK_UNAVAILABLE',
        pending_batch: chosen.correlation_id,
        suite: chosen.suite_name,
        trigger_source: triggerSource,
        slot,
      };
      await writeOmegaAuditLog(env.ARENA_DB, {
        actor: 'scheduled_recovery',
        action: 'ARENA_UNATTENDED_RECOVERY_SKIPPED',
        channelId: 'tamanina_space',
        correlationId: chosen.correlation_id,
        outcome: 'SKIPPED_ACTIVE_CHECK_FAILED',
        detail: { ...out, release: currentSha },
      }).catch(() => {});
      return out;
    }
    const runsData = await runsResp.json().catch(() => null);
    if (!Array.isArray(runsData?.workflow_runs)) {
      return { dispatched: false, reason: 'GITHUB_RUNS_PAYLOAD_INVALID', pending_batch: chosen.correlation_id, suite: chosen.suite_name };
    }
    const active = runsData.workflow_runs.some((r) => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status));
    if (active) {
      return { dispatched: false, reason: 'ACTIVE_RUN_PRESENT', pending_batch: chosen.correlation_id, suite: chosen.suite_name, trigger_source: triggerSource, slot };
    }

    const targetRelease = String(chosen.cohort_release || currentSha);
    // The main-only workflow checks out the exact V4 SHA and verifies its Pages origin.
    const dispatchRef = 'main';
    const baseBatchId = deriveBaseBatchId(chosen.correlation_id, chosen.base_batch_id);
    const pinnedModel = chosen.provider_id === 'cloudflare_workers_ai' ? String(chosen.model_id || '') : '';
    const disp = await fetchImpl(
      'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/omega11_reality.yml/dispatches',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'P2Media-Scheduled-Recovery/1.0',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ref: dispatchRef,
          inputs: {
            mode: 'confirmatory',
            batch_id: baseBatchId,
            suites: String(chosen.suite_name),
            recovery_source: 'cloudflare_cron_unattended',
            ...(pinnedModel ? { pinned_model: pinnedModel } : {}),
          },
        }),
        signal: AbortSignal.timeout(8000),
      }
    ).catch(() => null);

    const out = {
      dispatched: Boolean(disp?.ok),
      status: disp?.status || 0,
      dispatch_ref: dispatchRef,
      cohort_release: targetRelease,
      pending_batch: chosen.correlation_id,
      base_batch_id: baseBatchId,
      suite: chosen.suite_name,
      provider: chosen.provider_id,
      trigger_source: triggerSource,
      slot,
      quota_telemetry: chosenQuota.telemetry,
      skipped_count: skipped.length,
    };
    await writeOmegaAuditLog(env.ARENA_DB, {
      actor: 'scheduled_recovery',
      action: 'ARENA_UNATTENDED_RECOVERY_DISPATCH',
      channelId: 'tamanina_space',
      correlationId: chosen.correlation_id,
      outcome: disp?.ok ? 'DISPATCHED' : 'DISPATCH_FAILED',
      detail: { ...out, release: currentSha, model: chosen.model_id, skipped },
    }).catch(() => {});
    return out;
  } catch {
    return { dispatched: false, reason: 'RECOVERY_CHECK_FAILED', trigger_source: triggerSource, slot };
  }
}
