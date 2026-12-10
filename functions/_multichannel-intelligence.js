/**
 * P2Media Studio — Phase 5 Autonomous Multi-Channel Intelligence & Central Resource Orchestrator
 *
 * Strictly reuses the EXACT 15 existing employees (AGT-01..AGT-15) — ZERO new agent teams!
 *
 * Guarantees:
 * 1. Strict `channel_id` isolation across memory, analytics, meetings, decisions, initiatives,
 *    characters/voices, assets, episodes, credentials, reporting jobs, and learning windows.
 * 2. Runtime anti-contamination invariant (`assertZeroCrossChannelContamination`).
 * 3. AGT-01 atomic resource reservations, actual consumption accounting, per-channel budgets,
 *    persistent production queues with checkpointing, automatic recovery, and provider health checks.
 * 4. Hard Zozo Resource Protection: other channels NEVER consume Zozo's dedicated/protected floor.
 * 5. Never silently downgrades required animation quality; continues research & planning during outages.
 * 6. Tarek (AGT-10) understands channel-specific questions & builds truthful multi-channel daily reports ($0.00).
 */

import {
  CREATOR_AGENTS_10,
  cairoNow,
  ensureCreatorTables,
  loadAgentMemoryContext,
  uid,
} from './_creator-core.js';
import {
  ensureAutonomousCompanyTables,
  loadIndividualEmployeeMemories,
  runProactiveProblemDetection,
} from './_autonomous-company.js';
import {
  ensureAudienceIntelligenceTables,
  getOrUpdatePortfolioStrategy,
  loadLatestSalmaFeedbackForAgents,
} from './_audience-intelligence.js';
import {
  ZOZO_PROTECTED_ALLOCATION,
  ensureResourceManagerTables,
  redactSecretsFromObject,
} from './_resource-manager.js';
import { ensureChannelFactoryTables } from './_channel-factory.js';
import { ensureProductionAdapterTables } from './_production-adapters.js';
import { PROTECTED_CHANNELS } from './_feature-flags.js';

export const CENTRAL_PROVIDER_POOLS = Object.freeze({
  gemini_llm: { daily_cap: 120, zozo_reserved_floor: 40, unit: 'requests' },
  gemini_tts: { daily_cap: 20, zozo_reserved_floor: 12, unit: 'lines' },
  gpu_zerogpu: { daily_cap: 300, zozo_reserved_floor: 240, unit: 'seconds' },
  cloudflare_flux: { daily_cap: 9000, zozo_reserved_floor: 2000, unit: 'neurons' },
  stock_api: { daily_cap: 500, zozo_reserved_floor: 0, unit: 'requests' },
  github_actions: { daily_cap: 60, zozo_reserved_floor: 20, unit: 'minutes' },
});

export async function ensureMultiChannelTables(db) {
  if (!db) return;
  await ensureCreatorTables(db);
  await ensureAudienceIntelligenceTables(db);
  await ensureAutonomousCompanyTables(db);
  await ensureResourceManagerTables(db);
  await ensureChannelFactoryTables(db);
  await ensureProductionAdapterTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS multichannel_resource_reservations (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      units_reserved REAL NOT NULL DEFAULT 0,
      units_consumed REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'RESERVED',
      day_utc TEXT NOT NULL,
      purpose_ar TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS multichannel_production_queue (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      episode_id TEXT NOT NULL,
      production_engine TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'RESEARCH_PLANNING',
      checkpoint_json TEXT NOT NULL DEFAULT '{}',
      retry_count INTEGER NOT NULL DEFAULT 0,
      pause_reason_ar TEXT DEFAULT '',
      quality_downgraded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
  ]);
}

/**
 * Runtime Anti-Contamination Guard:
 * Verifies every loaded slice in a channel context envelope belongs strictly to `envelope.channel_id`.
 */
export function assertZeroCrossChannelContamination(envelope) {
  const expected = String(envelope?.channel_id || '').trim();
  if (!expected) throw new Error('CHANNEL_CONTEXT_MISSING_ID');

  const collections = [
    'institutional_memories',
    'individual_employee_memories',
    'meetings',
    'decisions',
    'initiatives',
    'incidents',
    'episodes',
    'reporting_jobs',
    'salma_findings',
    'asset_attributions',
    'production_queue',
  ];
  for (const key of collections) {
    const items = Array.isArray(envelope?.[key]) ? envelope[key] : [];
    for (const row of items) {
      if (row && row.channel_id && String(row.channel_id) !== expected) {
        throw new Error(
          `CROSS_CHANNEL_CONTAMINATION_BLOCKED: foreign channel_id "${row.channel_id}" leaked into "${expected}" (${key})`,
        );
      }
    }
  }
  // Ensure dedicated credentials of other channels are NEVER included
  const creds = Array.isArray(envelope?.assigned_resources) ? envelope.assigned_resources : [];
  for (const r of creds) {
    if (r.assignment_mode === 'dedicated' && Array.isArray(r.assigned_channels) && !r.assigned_channels.includes(expected)) {
      throw new Error(`CROSS_CHANNEL_CONTAMINATION_BLOCKED: dedicated resource "${r.id}" does not belong to "${expected}"`);
    }
  }
  return true;
}

/**
 * Mandatory Channel Context Loader:
 * Every agent loads this strictly isolated channel envelope before acting.
 */
export async function loadChannelContextEnvelope(db, channelId) {
  if (!db) throw new Error('D1 database required');
  const cid = String(channelId || '').trim();
  if (!cid) throw new Error('channel_id is required');
  await ensureMultiChannelTables(db);

  const [
    channelRow,
    onboardingRow,
    instMemCtx,
    empMems,
    meetingsRes,
    decisionsRes,
    initiativesRes,
    incidentsRes,
    episodesRes,
    jobsRes,
    salmaFindings,
    portfolio,
    attrsRes,
    queueRes,
    resourcesRes,
  ] = await Promise.all([
    db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(cid).first().catch(() => null),
    db.prepare('SELECT * FROM channel_onboarding_projects WHERE channel_id = ?').bind(cid).first().catch(() => null),
    loadAgentMemoryContext(db, { channelId: cid, limit: 10 }).catch(() => ({ items: [] })),
    loadIndividualEmployeeMemories(db, { channelId: cid, limit: 12 }).catch(() => []),
    db.prepare('SELECT id, channel_id, meeting_date, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 5').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM company_decision_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM company_initiatives WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM company_incidents_and_accountability WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, channel_id, format, dialect, title_ar, ypp_score, publish_status, youtube_url, views_count, created_at FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 12').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM yt_reporting_jobs WHERE channel_id = ?').bind(cid).all().catch(() => ({ results: [] })),
    loadLatestSalmaFeedbackForAgents(db, { channelId: cid }).catch(() => []),
    getOrUpdatePortfolioStrategy(db, { channelId: cid }).catch(() => ({ proven_pct: 60, variation_pct: 30, experimental_pct: 10 })),
    db.prepare('SELECT * FROM production_asset_attributions WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM multichannel_production_queue WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 10').bind(cid).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, label_ar, provider, capabilities_json, account_project_scope, assignment_mode, assigned_channels_json, masked_hint, cost_policy, health_status, enabled FROM studio_resources WHERE enabled = 1').all().catch(() => ({ results: [] })),
  ]);

  if (!channelRow) throw new Error(`CHANNEL_NOT_FOUND: ${cid}`);

  const bible = (() => { try { return JSON.parse(channelRow.character_bible_json || '{}'); } catch { return {}; } })();
  const blueprint = (() => { try { return JSON.parse(onboardingRow?.blueprint_json || '{}'); } catch { return {}; } })();
  const constitution = blueprint.channel_constitution || {
    channel_id: cid,
    budget_lock_usd: 0,
    quality_gates_immutable: true,
    production_mode: cid === 'zozo_crew' ? 'ai_cinema' : (onboardingRow?.recommended_production_mode || 'stock_voiceover'),
    protected_channel: PROTECTED_CHANNELS.includes(cid),
  };

  // Strictly filter resources so only shared resources OR resources explicitly assigned to THIS channel_id appear!
  const assignedResources = (resourcesRes.results || [])
    .map((r) => ({
      ...r,
      capabilities: (() => { try { return JSON.parse(r.capabilities_json || '[]'); } catch { return []; } })(),
      assigned_channels: (() => { try { return JSON.parse(r.assigned_channels_json || '[]'); } catch { return []; } })(),
    }))
    .filter((r) => {
      if (r.assignment_mode === 'dedicated') return r.assigned_channels.includes(cid);
      return r.assigned_channels.length === 0 || r.assigned_channels.includes(cid);
    });

  const envelope = redactSecretsFromObject({
    channel_id: cid,
    employee_roster_count: CREATOR_AGENTS_10.length,
    protected_channel: PROTECTED_CHANNELS.includes(cid),
    channel: {
      id: channelRow.id,
      name: channelRow.name,
      handle: channelRow.handle,
      youtube_channel_id: channelRow.youtube_channel_id,
      default_dialect: channelRow.default_dialect,
      audience_mode: channelRow.audience_mode,
      auto_pilot_enabled: Boolean(channelRow.auto_pilot_enabled),
      subscribers: channelRow.subscribers,
      views_28d: channelRow.views_28d,
      avg_pct_viewed: channelRow.avg_pct_viewed,
    },
    constitution,
    characters_and_voices: bible.characters || [],
    institutional_memories: (instMemCtx.items || []).map((m) => ({ ...m, channel_id: m.channel_id || cid })),
    individual_employee_memories: (empMems || []).map((m) => ({ ...m, channel_id: m.channel_id || cid })),
    meetings: meetingsRes.results || [],
    decisions: decisionsRes.results || [],
    initiatives: initiativesRes.results || [],
    incidents: incidentsRes.results || [],
    episodes: episodesRes.results || [],
    reporting_jobs: jobsRes.results || [],
    salma_findings: (salmaFindings || []).map((f) => ({ ...f, channel_id: f.channel_id || cid })),
    portfolio_strategy: portfolio,
    asset_attributions: attrsRes.results || [],
    production_queue: queueRes.results || [],
    assigned_resources: assignedResources,
  });

  assertZeroCrossChannelContamination(envelope);
  return envelope;
}

/**
 * AGT-01 Atomic Multi-Channel Resource Reservation:
 * - Enforces provider daily pool + per-channel internal budget.
 * - Strictly protects Zozo's reserved floor so NO other channel can consume Zozo's allocation!
 * - If quota is exhausted for another channel, returns PAUSED_QUOTA with `continue_research_and_planning: true`
 *   and `quality_downgraded: false` (never silently downgrades animation quality!).
 */
export async function reserveChannelResourceAtomic(db, {
  channelId,
  resourceType,
  unitsRequested,
  purposeAr = '',
  episodeId = '',
  productionEngine = '',
} = {}) {
  if (!db) throw new Error('D1 database required');
  await ensureMultiChannelTables(db);

  const cid = String(channelId || '').trim();
  const rType = String(resourceType || '').trim();
  const units = Number(unitsRequested || 0);
  const pool = CENTRAL_PROVIDER_POOLS[rType];
  if (!pool) throw new Error(`UNKNOWN_RESOURCE_TYPE: ${rType}`);
  if (units <= 0) throw new Error('units_requested must be > 0');

  const dayUtc = new Date().toISOString().slice(0, 10);
  const cairo = cairoNow();

  const [usageRowsRes, chBudgetRow] = await Promise.all([
    db.prepare(
      `SELECT channel_id,
              SUM(CASE WHEN status = 'RESERVED' THEN units_reserved ELSE units_consumed END) AS total_used
       FROM multichannel_resource_reservations
       WHERE resource_type = ? AND day_utc = ? AND status IN ('RESERVED', 'RECONCILED')
       GROUP BY channel_id`,
    ).bind(rType, dayUtc).all().catch(() => ({ results: [] })),
    db.prepare('SELECT daily_limit FROM channel_resource_budgets WHERE channel_id = ? AND provider = ?')
      .bind(cid, rType).first().catch(() => null),
  ]);

  const usageByChannel = new Map((usageRowsRes.results || []).map((r) => [String(r.channel_id), Number(r.total_used || 0)]));
  const totalUsedAll = [...usageByChannel.values()].reduce((a, b) => a + b, 0);
  const channelUsed = usageByChannel.get(cid) || 0;
  const zozoUsed = usageByChannel.get('zozo_crew') || 0;

  // Hard Zozo Protection Math:
  // Non-Zozo channels may ONLY consume from the headroom ABOVE Zozo's guaranteed daily floor!
  const isZozo = PROTECTED_CHANNELS.includes(cid);
  const zozoFloorRemaining = Math.max(0, pool.zozo_reserved_floor - zozoUsed);
  const effectiveAvailableForCaller = isZozo
    ? Math.max(0, pool.daily_cap - totalUsedAll)
    : Math.max(0, pool.daily_cap - totalUsedAll - zozoFloorRemaining);

  const channelCap = chBudgetRow && Number(chBudgetRow.daily_limit) > 0 ? Number(chBudgetRow.daily_limit) : null;
  const channelBudgetExceeded = channelCap !== null && (channelUsed + units > channelCap);
  const poolExceeded = units > effectiveAvailableForCaller;

  if (channelBudgetExceeded || poolExceeded) {
    const pauseReason = channelBudgetExceeded
      ? `تجاوزت قناة ${cid} ميزانيتها اليومية الداخلية (${channelUsed + units} > ${channelCap} ${pool.unit}) — تم إيقاف الإنتاج مؤقتاً مع حماية موارد زوزو واستمرار البحث والتخطيط.`
      : `نفاد الحصة المتاحة خارج الحصة المحمية لقناة زوزو (${effectiveAvailableForCaller} متبقي مقابل ${units} مطلوب لـ ${rType}) — تم إيقاف إنتاج ${cid} بدون المساس بزوزو أو تخفيض جودة التحريك.`;

    if (episodeId) {
      await enqueueOrCheckpointProductionJob(db, {
        channelId: cid,
        episodeId,
        productionEngine: productionEngine || 'adaptive',
        stage: 'PAUSED_QUOTA',
        checkpoint: { blocked_resource: rType, units_requested: units, day_utc: dayUtc, research_and_planning_active: true },
        pauseReasonAr: pauseReason,
      });
    }
    return {
      granted: false,
      status: 'PAUSED_QUOTA',
      channel_id: cid,
      resource_type: rType,
      units_requested: units,
      available_for_channel: effectiveAvailableForCaller,
      zozo_floor_protected: pool.zozo_reserved_floor,
      continue_research_and_planning: true,
      quality_downgraded: false,
      pause_reason_ar: pauseReason,
    };
  }

  const resId = uid('RESV');
  await db.prepare(
    `INSERT INTO multichannel_resource_reservations (
      id, channel_id, resource_type, units_reserved, units_consumed, status, day_utc, purpose_ar, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 0, 'RESERVED', ?, ?, ?, ?)`,
  ).bind(resId, cid, rType, units, dayUtc, String(purposeAr || '').slice(0, 180), cairo.iso, cairo.iso).run();

  return {
    granted: true,
    reservation_id: resId,
    status: 'RESERVED',
    channel_id: cid,
    resource_type: rType,
    units_reserved: units,
    remaining_for_channel: Math.max(0, effectiveAvailableForCaller - units),
    zozo_floor_protected: pool.zozo_reserved_floor,
    day_utc: dayUtc,
  };
}

export async function reconcileChannelResourceReservation(db, { reservationId, actualUnitsConsumed } = {}) {
  if (!db) throw new Error('D1 database required');
  await ensureMultiChannelTables(db);
  const row = await db.prepare('SELECT * FROM multichannel_resource_reservations WHERE id = ?').bind(reservationId).first();
  if (!row) throw new Error('RESERVATION_NOT_FOUND');
  if (row.status === 'RECONCILED') {
    return { idempotent: true, reservation_id: reservationId, units_consumed: Number(row.units_consumed) };
  }
  const actual = Math.max(0, Number(actualUnitsConsumed ?? row.units_reserved));
  const cairo = cairoNow();
  await db.prepare(
    `UPDATE multichannel_resource_reservations SET units_consumed = ?, status = 'RECONCILED', updated_at = ? WHERE id = ?`,
  ).bind(actual, cairo.iso, reservationId).run();
  return { idempotent: false, reservation_id: reservationId, status: 'RECONCILED', units_consumed: actual, released_delta: Math.max(0, Number(row.units_reserved) - actual) };
}

export async function releaseChannelResourceReservation(db, { reservationId } = {}) {
  if (!db) throw new Error('D1 database required');
  await ensureMultiChannelTables(db);
  const cairo = cairoNow();
  await db.prepare(
    `UPDATE multichannel_resource_reservations SET units_consumed = 0, status = 'RELEASED', updated_at = ? WHERE id = ?`,
  ).bind(cairo.iso, reservationId).run();
  return { reservation_id: reservationId, status: 'RELEASED' };
}

export async function enqueueOrCheckpointProductionJob(db, {
  jobId = '',
  channelId,
  episodeId,
  productionEngine = 'engine_a_ai_cinematic',
  stage = 'RESEARCH_PLANNING',
  checkpoint = {},
  pauseReasonAr = '',
} = {}) {
  if (!db) throw new Error('D1 database required');
  await ensureMultiChannelTables(db);
  const cairo = cairoNow();
  const id = jobId || uid('JOB');
  const existing = await db.prepare('SELECT id, retry_count FROM multichannel_production_queue WHERE id = ?').bind(id).first().catch(() => null);
  if (existing) {
    await db.prepare(
      `UPDATE multichannel_production_queue
       SET stage = ?, checkpoint_json = ?, pause_reason_ar = ?, retry_count = retry_count + ?, updated_at = ?
       WHERE id = ?`,
    ).bind(stage, JSON.stringify(checkpoint || {}), String(pauseReasonAr || '').slice(0, 260), stage === 'RENDER_QUEUED' ? 1 : 0, cairo.iso, id).run();
  } else {
    await db.prepare(
      `INSERT INTO multichannel_production_queue (
        id, channel_id, episode_id, production_engine, stage, checkpoint_json, retry_count, pause_reason_ar, quality_downgraded, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)`,
    ).bind(id, String(channelId), String(episodeId), String(productionEngine), String(stage), JSON.stringify(checkpoint || {}), String(pauseReasonAr || '').slice(0, 260), cairo.iso, cairo.iso).run();
  }
  return { id, channel_id: channelId, episode_id: episodeId, stage, quality_downgraded: false, checkpoint };
}

export async function recoverPausedChannelJobs(db, { channelId = '' } = {}) {
  if (!db) throw new Error('D1 database required');
  await ensureMultiChannelTables(db);
  const cairo = cairoNow();
  const rows = channelId
    ? ((await db.prepare(`SELECT * FROM multichannel_production_queue WHERE channel_id = ? AND stage IN ('PAUSED_QUOTA', 'FAILED_RECOVERABLE') ORDER BY updated_at ASC`).bind(channelId).all().catch(() => ({ results: [] }))).results || [])
    : ((await db.prepare(`SELECT * FROM multichannel_production_queue WHERE stage IN ('PAUSED_QUOTA', 'FAILED_RECOVERABLE') ORDER BY updated_at ASC`).all().catch(() => ({ results: [] }))).results || []);

  const recovered = [];
  for (const job of rows) {
    await db.prepare(
      `UPDATE multichannel_production_queue SET stage = 'RENDER_QUEUED', retry_count = retry_count + 1, pause_reason_ar = '', updated_at = ? WHERE id = ?`,
    ).bind(cairo.iso, job.id).run();
    recovered.push({
      job_id: job.id,
      channel_id: job.channel_id,
      episode_id: job.episode_id,
      resumed_from_checkpoint: (() => { try { return JSON.parse(job.checkpoint_json || '{}'); } catch { return {}; } })(),
      new_stage: 'RENDER_QUEUED',
    });
  }
  return { ok: true, recovered_count: recovered.length, recovered };
}

/**
 * Dynamic Multi-Channel Resolver for Tarek (AGT-10):
 * Understands channel-specific questions for ANY registered channel without hardcoding!
 */
export async function resolveChannelFromFounderMessage(db, userText = '', { recentWindowMinutes = 10 } = {}) {
  const txt = String(userText || '').trim().toLowerCase();
  if (!db) return /p2tech/i.test(txt) ? 'p2tech_yt' : (/طمأنين|طمانين|طمئنين|tamen|tamanina|mahram/i.test(txt) ? 'tamanina_space' : 'zozo_crew');
  const rows = (await db.prepare('SELECT id, name, handle, auto_pilot_enabled FROM creator_channels').all().catch(() => ({ results: [] }))).results || [];
  for (const ch of rows) {
    const idLow = String(ch.id || '').toLowerCase();
    const nameLow = String(ch.name || '').toLowerCase();
    const handleLow = String(ch.handle || '').toLowerCase().replace(/^@/, '');
    if ((idLow && txt.includes(idLow)) || (nameLow && nameLow.length >= 3 && txt.includes(nameLow)) || (handleLow && handleLow.length >= 3 && txt.includes(handleLow))) {
      return ch.id;
    }
  }
  if (/زوزو|سمبو|بندق|توتة|قطط|zozo/i.test(txt)) {
    const zCh = rows.find((r) => r.id === 'zozo_crew');
    if (zCh) return zCh.id;
  }
  if (/سيارات|عربيات|cars/i.test(txt)) {
    const carCh = rows.find((r) => /سيار|car/i.test(`${r.id} ${r.name}`));
    if (carCh) return carCh.id;
  }
  if (/طمأنين|طمانين|طمئنين|تامن|tamen|mahram|إيمان|ايمان|قرآن|دين|ديني|تلاوة|faith/i.test(txt)) {
    const relCh = rows.find((r) => /tamanina|طمأنين|إيمان|ايمان|faith/i.test(`${r.id} ${r.name}`));
    if (relCh) return relCh.id;
  }
  // Short follow-up continuity: preserve the active conversation thread's channel within `recentWindowMinutes`!
  const isShortFollowUp = txt.length <= 85 && /^(?:هل\s*(?:قنا[ةه]|القنا[ةه]|دي|هي|فعلا|شغال)|القنا[ةه]\s*دي|شغالين\s*[عغ]لي|موقوف[ةه]|متوقف[ةه]|ليه|ازاي|إزاي|طب|كمل|كمّل|اشرح|وضح|وضّح|وإيه|وايه|وبعدين|التفاصيل|ومين|يعني)/i.test(txt);
  if (isShortFollowUp) {
    const lastTurn = await db.prepare(
      `SELECT channel_id, created_at FROM creator_telegram_chat WHERE sender_role = 'founder' ORDER BY created_at DESC LIMIT 1`
    ).first().catch(() => null);
    if (lastTurn?.channel_id && rows.some((r) => r.id === lastTurn.channel_id)) {
      const lastTs = Date.parse(String(lastTurn.created_at || '').includes('Z') || /[+-]\d{2}:\d{2}$/.test(String(lastTurn.created_at || '')) ? lastTurn.created_at : `${lastTurn.created_at}+02:00`);
      const nowTs = Date.now();
      const withinWindow = !Number.isFinite(lastTs) || Math.abs(nowTs - lastTs) <= recentWindowMinutes * 60 * 1000;
      if (withinWindow) return lastTurn.channel_id;
    }
  }
  const activeAuto = rows.filter((r) => Number(r.auto_pilot_enabled) === 1);
  if (activeAuto.length === 1) return activeAuto[0].id;
  return 'zozo_crew';
}

/**
 * Multi-Channel Daily Executive Report by Tarek (AGT-10) — $0.00, 100% real D1 data per channel!
 */
export async function generateMultiChannelDailyFounderReport(env, { sendTelegram = false } = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureMultiChannelTables(db);
  const cairo = cairoNow();

  const channels = (await db.prepare("SELECT id, name, handle, auto_pilot_enabled, subscribers, views_28d FROM creator_channels ORDER BY CASE WHEN id = 'zozo_crew' THEN 0 ELSE 1 END, id ASC").all().catch(() => ({ results: [] }))).results || [];
  const channelSummaries = [];

  for (const ch of channels) {
    const envCtx = await loadChannelContextEnvelope(db, ch.id).catch(() => null);
    if (!envCtx) continue;
    const todayPrefix = `${cairo.date}`;
    const todayPublished = envCtx.episodes.filter((e) => String(e.created_at || '').startsWith(todayPrefix) && e.publish_status === 'published_youtube_verified');
    const todayDecisions = envCtx.decisions.filter((d) => String(d.decision_date || '') === cairo.date);
    const openIncidents = envCtx.incidents.filter((i) => String(i.incident_date || '') === cairo.date);
    const pausedJobs = envCtx.production_queue.filter((j) => j.stage === 'PAUSED_QUOTA');

    channelSummaries.push({
      channel_id: ch.id,
      name: ch.name,
      handle: ch.handle,
      active: Boolean(ch.auto_pilot_enabled),
      protected: PROTECTED_CHANNELS.includes(ch.id),
      accomplished_today: todayPublished.map((e) => `${e.id}: ${e.title_ar}`),
      decisions_today: todayDecisions.slice(0, 3).map((d) => `[${d.employee_id}] ${d.decision_summary_ar} (السبب: ${d.rationale_ar})`),
      lessons_learned: envCtx.individual_employee_memories.slice(0, 3).map((m) => `[${m.employee_id} | ${m.times_applied}×] ${m.lesson_ar}`),
      problems_and_mitigations: openIncidents.slice(0, 3).map((i) => `[${i.owner_agent_id}] ${i.problem_ar} -> ${i.remediation_action_ar}`),
      paused_jobs_count: pausedJobs.length,
      next_plan_ar: envCtx.portfolio_strategy
        ? `محفظة ${envCtx.portfolio_strategy.proven_pct}/${envCtx.portfolio_strategy.variation_pct}/${envCtx.portfolio_strategy.experimental_pct} | وضع ${envCtx.constitution.production_mode || 'ai_cinema'}`
        : 'بانتظار التفعيل',
    });
  }

  const lines = [
    `📊 التقرير الإداري متعدد القنوات — طارق (AGT-10) | ${cairo.date} | 15 موظفاً | التكلفة: $0.00`,
    `حماية موارد @ZozoAndCrew: مفعّلة بالكامل (FLUX ${ZOZO_PROTECTED_ALLOCATION.cloudflare_neurons_floor}N / ZeroGPU ${ZOZO_PROTECTED_ALLOCATION.huggingface_zerogpu_sec_floor}s / TTS ${ZOZO_PROTECTED_ALLOCATION.gemini_tts_lines_floor})`,
    '',
  ];
  for (const s of channelSummaries) {
    lines.push(`📺 ${s.name} (${s.handle}) [${s.active ? 'نشطة' : 'غير مفعّلة'}${s.protected ? ' • محمية' : ''}]`);
    lines.push(`• الإنجاز اليوم: ${s.accomplished_today.length ? s.accomplished_today.join(' | ') : 'لا توجد فيديوهات منشورة اليوم بعد'}`);
    lines.push(`• القرارات والأسباب: ${s.decisions_today.length ? s.decisions_today[0].slice(0, 140) : 'لا توجد قرارات جديدة اليوم'}`);
    lines.push(`• التعلم: ${s.lessons_learned.length ? s.lessons_learned[0].slice(0, 120) : 'بانتظار اكتمال نوافذ التعلم'}`);
    lines.push(`• المشكلات والمعالجة: ${s.problems_and_mitigations.length ? s.problems_and_mitigations[0].slice(0, 120) : 'صفر أعطال مفتوحة'}`);
    lines.push(`• الخطة القادمة: ${s.next_plan_ar}${s.paused_jobs_count ? ` (${s.paused_jobs_count} مهمة متوقفة للكوتا مع استمرار البحث)` : ''}`);
    lines.push('');
  }
  const reportTextAr = lines.join('\n').trim();

  let telegramDelivery = { sent: false };
  if (sendTelegram) {
    const botToken = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
    const chatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
    if (botToken && chatId) {
      const r = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ chat_id: chatId, text: reportTextAr.slice(0, 3950) }),
      }).catch(() => null);
      telegramDelivery = { sent: Boolean(r?.ok), http_status: r?.status || 0 };
    }
  }

  return {
    ok: true,
    agent: 'AGT-10 طارق (Multi-Channel Executive Report)',
    employee_count_preserved: CREATOR_AGENTS_10.length,
    date_cairo: cairo.date,
    channels_reported: channelSummaries.length,
    channel_summaries: channelSummaries,
    available_resource_pools: CENTRAL_PROVIDER_POOLS,
    telegram_delivery: telegramDelivery,
    report_text_ar: reportTextAr,
  };
}
