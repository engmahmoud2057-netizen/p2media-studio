// P2Media V4 — Transactional D1 Resource & Budget Controller + Persistent Production State Machine
// Enforces:
//   - Default financial budget: $0.00 (NEVER enables paid billing without explicit owner authorization)
//   - Cloudflare Workers AI daily ceiling: <= 90% of verified 10,000 free Neurons/day (9,000 cap, 1,000 reserve)
//   - Verified tile-based pricing for @cf/black-forest-labs/flux-2-klein-4b (5.37 input / 26.05 output per 512x512 tile)
//   - Atomic reservation -> reconciliation -> release safe across concurrent GitHub Actions / Cron runners
//   - Persistent per-episode production lifecycle state machine with idempotent publish lock

export const CLOUDFLARE_DAILY_FREE_NEURONS = 10000;
export const CLOUDFLARE_SAFE_CEILING_RATIO = 0.90;
export const CLOUDFLARE_DAILY_CEILING_NEURONS = Math.floor(CLOUDFLARE_DAILY_FREE_NEURONS * CLOUDFLARE_SAFE_CEILING_RATIO); // 9,000

// Verified official Cloudflare Workers AI pricing for FLUX.2 Klein 4B (Apache 2.0, fixed 4-step distilled)
export const FLUX2_KLEIN_PRICING = {
  model: '@cf/black-forest-labs/flux-2-klein-4b',
  input_tile_512_neurons: 5.37,
  output_tile_512_neurons: 26.05,
  tile_px: 512,
};

export const PRODUCTION_STATES = [
  'PLANNED',
  'SCRIPT_APPROVED',
  'STORYBOARD_APPROVED',
  'VISUALS_APPROVED',
  'AUDIO_APPROVED',
  'MOTION_APPROVED',
  'EDITED',
  'QA_APPROVED',
  'READY_TO_PUBLISH',
  'PUBLISHED',
  'PAUSED_QUOTA',
  'RETRY_PENDING',
  'BUDGET_BLOCKED',
  'LICENSE_BLOCKED',
  'QUALITY_REJECTED',
  'CANCELLED',
];

const VALID_STATE_SET = new Set(PRODUCTION_STATES);

export function utcDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

// AGT-01 (كريم): Dynamic Per-Episode & Per-Employee Token Budget Allocator
// Scales output token headroom dynamically based on format (short / mini_podcast / podcast_5min),
// target duration (20s..360s), scene count (4..16), and task complexity so NO employee is ever truncated!
export function allocateDynamicTokenBudget({
  format = 'short',
  targetDurationSec = 0,
  scenesCount = 0,
  episodeMode = 'dynamic_story_world',
} = {}) {
  const isLong = /^long|podcast/i.test(String(format || '').trim());
  const dur = Number(targetDurationSec) > 0 ? Number(targetDurationSec) : (isLong ? 300 : 25);
  const targetScenes = Number(scenesCount) > 0
    ? Math.max(4, Math.min(16, Math.round(Number(scenesCount))))
    : (isLong ? (dur >= 240 ? 12 : 8) : 6);

  // Scale factor: 1.0x for 25s Short (6 scenes), ~1.6x for 2-3m mini-podcast (8 scenes), ~2.4x for 5-min podcast (12-16 scenes)
  const scale = isLong
    ? Math.min(2.6, Math.max(1.4, (dur / 180) * (targetScenes / 8)))
    : Math.min(1.4, Math.max(1.0, targetScenes / 6));

  const round256 = (n, minV, maxV) => Math.max(minV, Math.min(maxV, Math.ceil(n / 256) * 256));
  const tier = !isLong ? 'short_25s' : (dur >= 240 ? 'podcast_5min' : 'podcast_mini');

  const budgets = {
    council_AGT01: round256(6144 * Math.min(1.5, scale), 6144, 10240),
    writer_AGT04: round256(6144 * scale, 6144, 16384),
    critic_AGT14: round256(4096 * scale, 4096, 10240),
    comedy_AGT12: round256(4096 * scale, 4096, 10240),
    director_AGT15: round256((episodeMode === 'podcast_locked' ? 4608 : 6144) * scale, 4608, 12288),
    seo_AGT08: round256(3072 * Math.min(1.35, scale), 3072, 4096),
    ypp_heal_AGT07: round256(3072 * Math.min(1.5, scale), 3072, 6144),
    tts_prep_AGT06: 2048,
    qa_AGT11: round256(4096 * Math.min(1.5, scale), 4096, 6144),
  };

  return {
    allocator: 'AGT-01 كريم (Dynamic Token & Compute Orchestrator)',
    tier,
    format: isLong ? 'long' : 'short',
    target_duration_sec: dur,
    target_scenes: targetScenes,
    scale_factor: Number(scale.toFixed(2)),
    estimated_tts_lines: targetScenes,
    estimated_cf_neurons: episodeMode === 'podcast_locked' ? 0 : Number((targetScenes * 109.57).toFixed(2)),
    budgets,
  };
}

export function calc512Tiles(width, height) {
  const w = Math.max(64, Number(width) || 512);
  const h = Math.max(64, Number(height) || 512);
  return Math.ceil(w / 512) * Math.ceil(h / 512);
}

export function estimateFluxKleinNeurons({ outputWidth = 576, outputHeight = 1024, refDims = [{ width: 512, height: 512 }] } = {}) {
  const refs = Array.isArray(refDims) ? refDims.slice(0, 4) : [];
  const inputTiles = refs.reduce((acc, d) => acc + calc512Tiles(d?.width || 512, d?.height || 512), 0);
  const outputTiles = calc512Tiles(outputWidth, outputHeight);
  const neurons = inputTiles * FLUX2_KLEIN_PRICING.input_tile_512_neurons + outputTiles * FLUX2_KLEIN_PRICING.output_tile_512_neurons;
  return {
    model: FLUX2_KLEIN_PRICING.model,
    input_tiles: inputTiles,
    output_tiles: outputTiles,
    estimated_neurons: Number(neurons.toFixed(2)),
    estimated_usd_if_paid: 0, // strictly $0 free tier allocation
  };
}

export async function ensureBudgetAndStateTables(db) {
  if (!db) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_budget_daily (
      day_utc TEXT NOT NULL,
      provider TEXT NOT NULL,
      ceiling_neurons REAL NOT NULL DEFAULT 9000,
      used_neurons REAL NOT NULL DEFAULT 0,
      reserved_neurons REAL NOT NULL DEFAULT 0,
      requests_count INTEGER NOT NULL DEFAULT 0,
      retries_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (day_utc, provider)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_budget_ledger (
      reservation_id TEXT PRIMARY KEY,
      day_utc TEXT NOT NULL,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      episode_id TEXT DEFAULT '',
      scene_index INTEGER DEFAULT -1,
      estimated_neurons REAL NOT NULL,
      actual_neurons REAL DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'RESERVED',
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS creator_production_state (
      episode_id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'PLANNED',
      prev_state TEXT DEFAULT '',
      publish_idempotency_key TEXT DEFAULT '',
      published_external_id TEXT DEFAULT '',
      checkpoints_json TEXT DEFAULT '{}',
      last_error TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    )`),
  ]);
}

async function getPriorDayRolling24hCarryover(db, provider, dayUtc) {
  if (!db) return { raw: 0, conservative: 0 };
  const row = await db.prepare(
    `SELECT COALESCE(SUM(CASE
        WHEN status = 'RECONCILED' THEN COALESCE(actual_neurons, estimated_neurons)
        WHEN status = 'RESERVED' THEN estimated_neurons
        ELSE 0 END), 0) AS prior_neurons
       FROM creator_budget_ledger
      WHERE provider = ? AND day_utc != ? AND status IN ('RECONCILED', 'RESERVED')
        AND julianday(created_at) > julianday('now', '-24 hours')`
  ).bind(provider, dayUtc).first().catch(() => null);
  const raw = Math.max(0, Number(row?.prior_neurons || 0));
  const conservative = raw > 0 ? Number((Math.ceil(raw * 1.02 * 100) / 100).toFixed(2)) : 0;
  return { raw: Number(raw.toFixed(2)), conservative };
}

export async function getDailyBudgetSummary(db, { provider = 'cloudflare_workers_ai', dayUtc = utcDayKey() } = {}) {
  const ceiling = CLOUDFLARE_DAILY_CEILING_NEURONS;
  if (!db) {
    return {
      day_utc: dayUtc,
      provider,
      free_daily_limit: CLOUDFLARE_DAILY_FREE_NEURONS,
      safe_ceiling_90pct: ceiling,
      emergency_reserve: CLOUDFLARE_DAILY_FREE_NEURONS - ceiling,
      used_neurons: 0,
      reserved_neurons: 0,
      prior_day_rolling_24h_neurons: 0,
      rolling_24h_used_neurons: 0,
      remaining_neurons: 0,
      db_unavailable: true,
      requests_count: 0,
      budget_usd_limit: 0,
    };
  }
  await ensureBudgetAndStateTables(db);
  const row = await db.prepare(
    'SELECT * FROM creator_budget_daily WHERE day_utc = ? AND provider = ?'
  ).bind(dayUtc, provider).first().catch(() => null);
  const prior = await getPriorDayRolling24hCarryover(db, provider, dayUtc);
  const used = Number(row?.used_neurons || 0);
  const reserved = Number(row?.reserved_neurons || 0);
  const effCeiling = Number(row?.ceiling_neurons || ceiling);
  const rollingTotal = Number((used + reserved + prior.conservative).toFixed(2));
  return {
    day_utc: dayUtc,
    provider,
    free_daily_limit: CLOUDFLARE_DAILY_FREE_NEURONS,
    safe_ceiling_90pct: effCeiling,
    emergency_reserve: CLOUDFLARE_DAILY_FREE_NEURONS - effCeiling,
    used_neurons: Number(used.toFixed(2)),
    reserved_neurons: Number(reserved.toFixed(2)),
    prior_day_rolling_24h_neurons: prior.raw,
    prior_day_rolling_24h_conservative: prior.conservative,
    rolling_24h_used_neurons: rollingTotal,
    remaining_neurons: Number(Math.max(0, effCeiling - rollingTotal).toFixed(2)),
    requests_count: Number(row?.requests_count || 0),
    retries_count: Number(row?.retries_count || 0),
    budget_usd_limit: 0,
  };
}

// Atomic reservation enforcing <= 90% ceiling (9,000 Neurons) across BOTH UTC day and rolling 24h window
export async function reserveProviderBudget(db, {
  provider = 'cloudflare_workers_ai',
  model = FLUX2_KLEIN_PRICING.model,
  estimatedNeurons = 110,
  episodeId = '',
  sceneIndex = -1,
  isRetry = false,
  protectedNeurons = 0,
  requireDb = true,
  dayUtc = utcDayKey(),
} = {}) {
  const now = new Date().toISOString();
  const est = Math.max(0, Number(estimatedNeurons) || 0);
  const resId = `RES-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  if (!db) {
    if (requireDb || protectedNeurons > 0) {
      return {
        ok: false,
        state: 'BUDGET_DB_UNAVAILABLE',
        reason: 'Cannot establish Cloudflare free-tier Production protection without D1 budget ledger.',
        estimated_neurons: est,
        remaining_neurons: 0,
      };
    }
    return { ok: true, reservation_id: resId, estimated_neurons: est, remaining_neurons: CLOUDFLARE_DAILY_CEILING_NEURONS - est };
  }

  await ensureBudgetAndStateTables(db);
  // Ensure daily row exists
  await db.prepare(
    `INSERT OR IGNORE INTO creator_budget_daily (day_utc, provider, ceiling_neurons, used_neurons, reserved_neurons, requests_count, retries_count, updated_at)
     VALUES (?, ?, ?, 0, 0, 0, 0, ?)`
  ).bind(dayUtc, provider, CLOUDFLARE_DAILY_CEILING_NEURONS, now).run();

  const prior = await getPriorDayRolling24hCarryover(db, provider, dayUtc);
  const requiredHeadroom = Number((est + Math.max(0, Number(protectedNeurons) || 0) + prior.conservative).toFixed(2));

  // Atomic guarded UPDATE: only succeeds if (today used + reserved + est + protected + rolling-24h prior) <= ceiling_neurons (9,000)!
  const upd = await db.prepare(
    `UPDATE creator_budget_daily
     SET reserved_neurons = reserved_neurons + ?,
         requests_count = requests_count + 1,
         retries_count = retries_count + ?,
         updated_at = ?
     WHERE day_utc = ? AND provider = ?
       AND (used_neurons + reserved_neurons + ?) <= ceiling_neurons`
  ).bind(est, isRetry ? 1 : 0, now, dayUtc, provider, requiredHeadroom).run();

  const changes = Number.isSafeInteger(upd?.meta?.changes) ? upd.meta.changes : 0;
  const summary = await getDailyBudgetSummary(db, { provider, dayUtc });
  if (changes === 0) {
    return {
      ok: false,
      state: 'BUDGET_BLOCKED',
      reason: `90% free ceiling reached across UTC/rolling-24h window (${summary.rolling_24h_used_neurons}/${summary.safe_ceiling_90pct} neurons; prior_24h=${summary.prior_day_rolling_24h_neurons}; 1,000 emergency + Production reserve protected). Paid billing will NOT be auto-enabled.`,
      budget: summary,
    };
  }

  await db.prepare(
    `INSERT INTO creator_budget_ledger (reservation_id, day_utc, provider, model, episode_id, scene_index, estimated_neurons, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'RESERVED', ?, ?)`
  ).bind(resId, dayUtc, provider, model, episodeId, sceneIndex, est, now, now).run();

  return { ok: true, reservation_id: resId, estimated_neurons: est, budget: summary };
}

export async function reconcileProviderBudget(db, { reservationId, actualNeurons = null, succeeded = true, note = '', requireVerified = false } = {}) {
  if (!db || !reservationId) return { ok: !requireVerified };
  await ensureBudgetAndStateTables(db);
  const now = new Date().toISOString();
  const row = await db.prepare('SELECT * FROM creator_budget_ledger WHERE reservation_id = ?').bind(reservationId).first().catch(() => null);
  if (!row || row.status !== 'RESERVED') return { ok: !requireVerified, already_finalized: Boolean(row) };

  const est = Number(row.estimated_neurons || 0);
  const act = succeeded ? (actualNeurons != null ? Number(actualNeurons) : est) : 0;
  const newStatus = succeeded ? 'RECONCILED' : 'RELEASED';

  if (requireVerified && (!Number.isFinite(act) || act < 0)) return { ok: false };
  if (requireVerified) {
    const checkpoint = String(note || '').slice(0, 180) + ':' + crypto.randomUUID();
    const batch = await db.batch([
      db.prepare(`UPDATE creator_budget_ledger SET actual_neurons = ?, status = ?, note = ?, updated_at = ?
        WHERE reservation_id = ? AND status = 'RESERVED' AND EXISTS
          (SELECT 1 FROM creator_budget_daily WHERE day_utc = ? AND provider = ? AND (reserved_neurons + 0.0001) >= ?)`)
        .bind(act, newStatus, checkpoint, now, reservationId, row.day_utc, row.provider, est),
      db.prepare(`UPDATE creator_budget_daily SET reserved_neurons = MAX(0, reserved_neurons - ?), used_neurons = used_neurons + ?, updated_at = ?
        WHERE day_utc = ? AND provider = ? AND EXISTS
          (SELECT 1 FROM creator_budget_ledger WHERE reservation_id = ? AND status = ? AND note = ?)`)
        .bind(est, act, now, row.day_utc, row.provider, reservationId, newStatus, checkpoint),
    ]);
    return { ok: Array.isArray(batch) && batch.length === 2 &&
      batch.every((r) => r?.success === true && r.meta?.changes === 1), status: newStatus, actual_neurons: act };
  }
  const guard = await db.prepare(
    `UPDATE creator_budget_ledger
     SET actual_neurons = ?, status = ?, note = ?, updated_at = ?
     WHERE reservation_id = ? AND status = 'RESERVED'`
  ).bind(act, newStatus, String(note || '').slice(0, 240), now, reservationId).run();
  if (Number(guard?.meta?.changes ?? 0) === 0) {
    return { ok: true, already_finalized: true, status: newStatus, actual_neurons: act };
  }
  await db.prepare(
    `UPDATE creator_budget_daily
     SET reserved_neurons = MAX(0, reserved_neurons - ?),
         used_neurons = used_neurons + ?,
         updated_at = ?
     WHERE day_utc = ? AND provider = ?`
  ).bind(est, act, now, row.day_utc, row.provider).run();
  return { ok: true, status: newStatus, actual_neurons: act };
}

export async function transitionEpisodeState(db, {
  episodeId,
  channelId = 'zozo_crew',
  nextState,
  checkpointKey = '',
  checkpointData = null,
  errorMsg = '',
  publishExternalId = '',
} = {}) {
  if (!episodeId || !VALID_STATE_SET.has(nextState)) {
    throw new Error(`Invalid production state transition: ${nextState}`);
  }
  const now = new Date().toISOString();
  if (!db) {
    return { ok: true, episode_id: episodeId, state: nextState };
  }
  await ensureBudgetAndStateTables(db);
  const cur = await db.prepare('SELECT * FROM creator_production_state WHERE episode_id = ?').bind(episodeId).first().catch(() => null);

  // Idempotent publish lock: NEVER publish the same episode twice!
  if (nextState === 'PUBLISHED' && cur?.state === 'PUBLISHED' && cur?.published_external_id) {
    return {
      ok: true,
      idempotent_duplicate_prevented: true,
      episode_id: episodeId,
      state: 'PUBLISHED',
      published_external_id: cur.published_external_id,
    };
  }

  let checkpoints = {};
  try { checkpoints = JSON.parse(cur?.checkpoints_json || '{}'); } catch {}
  if (checkpointKey) {
    checkpoints[checkpointKey] = { at: now, ...(checkpointData && typeof checkpointData === 'object' ? checkpointData : { value: checkpointData }) };
  }
  const idemKey = cur?.publish_idempotency_key || `PUB-${episodeId}`;

  if (!cur) {
    await db.prepare(
      `INSERT INTO creator_production_state (episode_id, channel_id, state, prev_state, publish_idempotency_key, published_external_id, checkpoints_json, last_error, updated_at)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, ?)`
    ).bind(episodeId, channelId, nextState, idemKey, publishExternalId || '', JSON.stringify(checkpoints), String(errorMsg || '').slice(0, 300), now).run();
  } else {
    await db.prepare(
      `UPDATE creator_production_state
       SET prev_state = state, state = ?, published_external_id = CASE WHEN ? != '' THEN ? ELSE published_external_id END,
           checkpoints_json = ?, last_error = ?, updated_at = ?
       WHERE episode_id = ?`
    ).bind(nextState, publishExternalId || '', publishExternalId || '', JSON.stringify(checkpoints), String(errorMsg || '').slice(0, 300), now, episodeId).run();
  }
  return { ok: true, episode_id: episodeId, prev_state: cur?.state || '', state: nextState, publish_idempotency_key: idemKey };
}
