// P2Media V4 / P2Motion V3 — AGT-01 (كريم) Cloud GPU Resource Manager
// Enforces STRICT $0.00 OUT-OF-POCKET monthly budget across Modal Starter ($30/mo credits) & Hugging Face ZeroGPU:
//   - Modal internal monthly ceiling: $25.00 USD (reserving $5.00 of $30.00 credits for startup/storage/overhead)
//   - Provider out-of-pocket spending limit MUST be verified $0 (MODAL_SPEND_LIMIT_ZERO_VERIFIED === '1'), otherwise FAILS CLOSED!
//   - Hugging Face ZeroGPU Free safe daily ceiling: 270s/day (90% of 300s/day free pool, reserving 30s)
//   - Automatic provider selection & fail-closed fallback: Modal -> HF ZeroGPU -> CPU P2Motion V3 (NEVER paid!)

export const MODAL_MONTHLY_FREE_CREDITS_USD = 30.0;
export const MODAL_MONTHLY_CEILING_USD = 25.0; // Strictly reserves $5.00 overhead buffer
export const MODAL_RESERVE_USD = 5.0;

export const HF_ZEROGPU_DAILY_FREE_SEC = 300; // ~5 min/day free tier
export const HF_ZEROGPU_SAFE_CEILING_SEC = 270; // 90% ceiling (30s buffer)

// Verified official Modal per-second billing rates (modal.com/pricing, verified 2026-12-06)
export const MODAL_GPU_RATES_PER_SEC = {
  L4: 0.000206,        // 24GB VRAM (~$0.74/hr) — best quality-to-cost for Wan2.2-TI2V-5B
  A10: 0.000275,       // 24GB VRAM (~$0.99/hr)
  L40S: 0.000553,      // 48GB VRAM (~$1.99/hr) — supports Wan2.2-Animate-14B
  'A100-40GB': 0.000608, // 40GB VRAM (~$2.19/hr)
  'A100-80GB': 0.000747, // 80GB VRAM (~$2.69/hr)
};
export const MODAL_CPU_CORE_PER_SEC = 0.0000131;
export const MODAL_MEM_GIB_PER_SEC = 0.00000222;

export function utcMonthKey(date = new Date()) {
  return date.toISOString().slice(0, 7); // YYYY-MM
}

export function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

export function estimateModalJobCostUsd({
  gpuType = 'L4',
  estimatedInferenceSec = 38,
  coldStartSec = 18,
  cpuCores = 4,
  memoryGib = 24,
  retryMultiplier = 1.15,
} = {}) {
  const gpuRate = MODAL_GPU_RATES_PER_SEC[gpuType] || MODAL_GPU_RATES_PER_SEC.L4;
  const totalSec = Math.max(5, Number(estimatedInferenceSec || 35) + Number(coldStartSec || 15));
  const gpuCost = totalSec * gpuRate;
  const cpuCost = totalSec * Number(cpuCores || 4) * MODAL_CPU_CORE_PER_SEC;
  const memCost = totalSec * Number(memoryGib || 24) * MODAL_MEM_GIB_PER_SEC;
  const rawTotal = gpuCost + cpuCost + memCost;
  const conservativeTotal = rawTotal * Math.max(1.0, Number(retryMultiplier || 1.15));
  return {
    gpu_type: gpuType,
    total_estimated_sec: Number(totalSec.toFixed(1)),
    gpu_usd: Number(gpuCost.toFixed(5)),
    cpu_mem_usd: Number((cpuCost + memCost).toFixed(5)),
    raw_usd: Number(rawTotal.toFixed(5)),
    estimated_credit_usd: Number(conservativeTotal.toFixed(5)),
    out_of_pocket_usd: 0.0,
  };
}

export async function ensureGpuBudgetTables(db) {
  if (!db) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_gpu_budget_monthly (
      month_utc TEXT NOT NULL,
      provider TEXT NOT NULL,
      ceiling_usd REAL NOT NULL DEFAULT 25.0,
      used_usd REAL NOT NULL DEFAULT 0.0,
      reserved_usd REAL NOT NULL DEFAULT 0.0,
      jobs_count INTEGER NOT NULL DEFAULT 0,
      retries_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (month_utc, provider)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_zerogpu_daily (
      day_utc TEXT PRIMARY KEY,
      ceiling_sec REAL NOT NULL DEFAULT 270.0,
      used_sec REAL NOT NULL DEFAULT 0.0,
      reserved_sec REAL NOT NULL DEFAULT 0.0,
      jobs_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_gpu_ledger (
      reservation_id TEXT PRIMARY KEY,
      period_key TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      gpu_type TEXT DEFAULT '',
      episode_id TEXT DEFAULT '',
      scene_index INTEGER DEFAULT -1,
      estimated_amount REAL NOT NULL,
      actual_amount REAL DEFAULT NULL,
      unit TEXT NOT NULL DEFAULT 'usd',
      status TEXT NOT NULL DEFAULT 'RESERVED',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
  ]);
}

export async function getGpuBudgetSummary(db, env = {}, { monthUtc = utcMonthKey(), dayUtc = utcDayKey() } = {}) {
  const modalEndpointSet = Boolean(String(env?.MODAL_ENDPOINT_URL || '').trim());
  const modalSpendLimitZeroVerified = String(env?.MODAL_SPEND_LIMIT_ZERO_VERIFIED || '').trim() === '1';
  const hfZeroGpuSpaceSet = Boolean(String(env?.HF_ZEROGPU_SPACE_ID || '').trim()) && Boolean(String(env?.HF_TOKEN || '').trim());

  let mUsed = 0, mRes = 0, mJobs = 0;
  let zUsed = 0, zRes = 0, zJobs = 0;
  if (db) {
    await ensureGpuBudgetTables(db);
    const mRow = await db.prepare('SELECT * FROM creator_gpu_budget_monthly WHERE month_utc = ? AND provider = ?').bind(monthUtc, 'modal').first().catch(() => null);
    mUsed = Number(mRow?.used_usd || 0);
    mRes = Number(mRow?.reserved_usd || 0);
    mJobs = Number(mRow?.jobs_count || 0);
    const zRow = await db.prepare('SELECT * FROM creator_zerogpu_daily WHERE day_utc = ?').bind(dayUtc).first().catch(() => null);
    zUsed = Number(zRow?.used_sec || 0);
    zRes = Number(zRow?.reserved_sec || 0);
    zJobs = Number(zRow?.jobs_count || 0);
  }

  const mRem = Math.max(0, MODAL_MONTHLY_CEILING_USD - mUsed - mRes);
  const zRem = Math.max(0, HF_ZEROGPU_SAFE_CEILING_SEC - zUsed - zRes);
  const l4ClipUsd = estimateModalJobCostUsd({ gpuType: 'L4', estimatedInferenceSec: 38, coldStartSec: 12 }).estimated_credit_usd;

  return {
    manager: 'AGT-01 كريم (Cloud GPU Resource Manager)',
    out_of_pocket_limit_usd: 0.0,
    modal: {
      month_utc: monthUtc,
      endpoint_configured: modalEndpointSet,
      spend_limit_zero_verified: modalSpendLimitZeroVerified,
      eligible_fail_closed: modalEndpointSet && modalSpendLimitZeroVerified && mRem >= l4ClipUsd,
      free_credits_usd: MODAL_MONTHLY_FREE_CREDITS_USD,
      internal_ceiling_usd: MODAL_MONTHLY_CEILING_USD,
      overhead_reserve_usd: MODAL_RESERVE_USD,
      used_usd: Number(mUsed.toFixed(4)),
      reserved_usd: Number(mRes.toFixed(4)),
      remaining_usd: Number(mRem.toFixed(4)),
      jobs_count: mJobs,
      est_l4_clips_remaining: Math.floor(mRem / Math.max(0.001, l4ClipUsd)),
    },
    hf_zerogpu: {
      day_utc: dayUtc,
      space_configured: hfZeroGpuSpaceSet,
      eligible_fail_closed: hfZeroGpuSpaceSet && zRem >= 45,
      free_daily_sec: HF_ZEROGPU_DAILY_FREE_SEC,
      safe_ceiling_sec: HF_ZEROGPU_SAFE_CEILING_SEC,
      used_sec: Number(zUsed.toFixed(1)),
      reserved_sec: Number(zRes.toFixed(1)),
      remaining_sec: Number(zRem.toFixed(1)),
      jobs_count: zJobs,
    },
  };
}

export async function reserveGpuBudget(db, env = {}, {
  provider = 'auto',
  gpuType = 'L4',
  model = 'Wan-AI/Wan2.2-TI2V-5B',
  estimatedInferenceSec = 38,
  coldStartSec = 15,
  episodeId = '',
  sceneIndex = -1,
  isRetry = false,
  monthUtc = utcMonthKey(),
  dayUtc = utcDayKey(),
} = {}) {
  const now = new Date().toISOString();
  const sum = await getGpuBudgetSummary(db, env, { monthUtc, dayUtc });
  const chosenProvider = provider === 'auto'
    ? (sum.modal.eligible_fail_closed ? 'modal' : (sum.hf_zerogpu.eligible_fail_closed ? 'hf_zerogpu' : 'none'))
    : provider;

  if (chosenProvider === 'none') {
    return {
      ok: false,
      state: 'ZERO_COST_UNVERIFIED_OR_EXHAUSTED',
      fallback_backend: 'cpu_p2motion_v3',
      reason: 'Fail-closed: neither verified $0-spend Modal GPU nor eligible HF ZeroGPU Space has available free quota. Falling back to CPU P2Motion V3 ($0).',
      summary: sum,
    };
  }

  const resId = `GPU-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  if (chosenProvider === 'modal') {
    if (!sum.modal.spend_limit_zero_verified || !sum.modal.endpoint_configured) {
      return {
        ok: false,
        state: 'ZERO_COST_UNVERIFIED',
        fallback_backend: 'cpu_p2motion_v3',
        reason: 'Fail-closed: MODAL_ENDPOINT_URL or MODAL_SPEND_LIMIT_ZERO_VERIFIED=1 is missing. Cannot guarantee $0 out-of-pocket.',
        summary: sum,
      };
    }
    const est = estimateModalJobCostUsd({ gpuType, estimatedInferenceSec, coldStartSec });
    if (!db) {
      return { ok: true, provider: 'modal', reservation_id: resId, estimated_cost: est, gpu_type: gpuType };
    }
    await ensureGpuBudgetTables(db);
    await db.prepare(
      `INSERT OR IGNORE INTO creator_gpu_budget_monthly (month_utc, provider, ceiling_usd, used_usd, reserved_usd, jobs_count, retries_count, updated_at)
       VALUES (?, 'modal', ?, 0, 0, 0, 0, ?)`
    ).bind(monthUtc, MODAL_MONTHLY_CEILING_USD, now).run();

    const upd = await db.prepare(
      `UPDATE creator_gpu_budget_monthly
       SET reserved_usd = reserved_usd + ?, jobs_count = jobs_count + 1, retries_count = retries_count + ?, updated_at = ?
       WHERE month_utc = ? AND provider = 'modal' AND (used_usd + reserved_usd + ?) <= ceiling_usd`
    ).bind(est.estimated_credit_usd, isRetry ? 1 : 0, now, monthUtc, est.estimated_credit_usd).run();

    const changes = Number(upd?.meta?.changes ?? (upd?.success ? 1 : 0));
    if (changes === 0) {
      return {
        ok: false,
        state: 'GPU_BUDGET_BLOCKED',
        fallback_backend: sum.hf_zerogpu.eligible_fail_closed ? 'hf_zerogpu' : 'cpu_p2motion_v3',
        reason: `Modal internal monthly ceiling ($${MODAL_MONTHLY_CEILING_USD} of $${MODAL_MONTHLY_FREE_CREDITS_USD}) reached ($5.00 safety reserve protected).`,
        summary: await getGpuBudgetSummary(db, env, { monthUtc, dayUtc }),
      };
    }

    await db.prepare(
      `INSERT INTO creator_gpu_ledger (reservation_id, period_key, provider, model, gpu_type, episode_id, scene_index, estimated_amount, unit, status, created_at, updated_at)
       VALUES (?, ?, 'modal', ?, ?, ?, ?, ?, 'usd', 'RESERVED', ?, ?)`
    ).bind(resId, monthUtc, model, gpuType, episodeId, sceneIndex, est.estimated_credit_usd, now, now).run();

    return { ok: true, provider: 'modal', reservation_id: resId, gpu_type: gpuType, estimated_cost: est };
  }

  if (chosenProvider === 'hf_zerogpu') {
    if (!sum.hf_zerogpu.space_configured) {
      return {
        ok: false,
        state: 'ZEROGPU_UNCONFIGURED',
        fallback_backend: 'cpu_p2motion_v3',
        reason: 'HF_ZEROGPU_SPACE_ID or HF_TOKEN not configured.',
        summary: sum,
      };
    }
    const estSec = Math.max(15, Math.min(120, Number(estimatedInferenceSec || 55)));
    if (!db) {
      return { ok: true, provider: 'hf_zerogpu', reservation_id: resId, estimated_sec: estSec };
    }
    await ensureGpuBudgetTables(db);
    await db.prepare(
      `INSERT OR IGNORE INTO creator_zerogpu_daily (day_utc, ceiling_sec, used_sec, reserved_sec, jobs_count, updated_at)
       VALUES (?, ?, 0, 0, 0, ?)`
    ).bind(dayUtc, HF_ZEROGPU_SAFE_CEILING_SEC, now).run();

    const upd = await db.prepare(
      `UPDATE creator_zerogpu_daily
       SET reserved_sec = reserved_sec + ?, jobs_count = jobs_count + 1, updated_at = ?
       WHERE day_utc = ? AND (used_sec + reserved_sec + ?) <= ceiling_sec`
    ).bind(estSec, now, dayUtc, estSec).run();

    const changes = Number(upd?.meta?.changes ?? (upd?.success ? 1 : 0));
    if (changes === 0) {
      return {
        ok: false,
        state: 'ZEROGPU_QUOTA_BLOCKED',
        fallback_backend: 'cpu_p2motion_v3',
        reason: `HF ZeroGPU daily 90% free ceiling (${HF_ZEROGPU_SAFE_CEILING_SEC}s/day) reached.`,
        summary: await getGpuBudgetSummary(db, env, { monthUtc, dayUtc }),
      };
    }

    await db.prepare(
      `INSERT INTO creator_gpu_ledger (reservation_id, period_key, provider, model, gpu_type, episode_id, scene_index, estimated_amount, unit, status, created_at, updated_at)
       VALUES (?, ?, 'hf_zerogpu', ?, 'ZeroGPU', ?, ?, ?, 'sec', 'RESERVED', ?, ?)`
    ).bind(resId, dayUtc, model, episodeId, sceneIndex, estSec, now, now).run();

    return { ok: true, provider: 'hf_zerogpu', reservation_id: resId, estimated_sec: estSec };
  }

  return { ok: false, state: 'UNSUPPORTED_PROVIDER', fallback_backend: 'cpu_p2motion_v3' };
}

export async function reconcileGpuBudget(db, { reservationId, actualAmount = null, succeeded = true, note = '' } = {}) {
  if (!db || !reservationId) return { ok: true };
  await ensureGpuBudgetTables(db);
  const now = new Date().toISOString();
  const row = await db.prepare('SELECT * FROM creator_gpu_ledger WHERE reservation_id = ?').bind(reservationId).first().catch(() => null);
  if (!row || row.status !== 'RESERVED') return { ok: true, already_finalized: true };

  const est = Number(row.estimated_amount || 0);
  const act = succeeded ? (actualAmount != null ? Number(actualAmount) : est) : 0;
  const st = succeeded ? 'RECONCILED' : 'RELEASED';

  if (row.provider === 'modal') {
    await db.batch([
      db.prepare(
        `UPDATE creator_gpu_budget_monthly
         SET reserved_usd = MAX(0, reserved_usd - ?), used_usd = used_usd + ?, updated_at = ?
         WHERE month_utc = ? AND provider = 'modal'`
      ).bind(est, act, now, row.period_key),
      db.prepare(
        `UPDATE creator_gpu_ledger SET actual_amount = ?, status = ?, note = ?, updated_at = ? WHERE reservation_id = ?`
      ).bind(act, st, String(note || '').slice(0, 240), now, reservationId),
    ]);
  } else if (row.provider === 'hf_zerogpu') {
    await db.batch([
      db.prepare(
        `UPDATE creator_zerogpu_daily
         SET reserved_sec = MAX(0, reserved_sec - ?), used_sec = used_sec + ?, updated_at = ?
         WHERE day_utc = ?`
      ).bind(est, act, now, row.period_key),
      db.prepare(
        `UPDATE creator_gpu_ledger SET actual_amount = ?, status = ?, note = ?, updated_at = ? WHERE reservation_id = ?`
      ).bind(act, st, String(note || '').slice(0, 240), now, reservationId),
    ]);
  }
  return { ok: true, status: st, actual_amount: act, unit: row.unit };
}
