/**
 * P2Media Clean Architecture — Arena Sandbox, Receipt Verifier & Query Repository (Infrastructure)
 * =================================================================================================
 */

import {
  isFreeCandidate,
} from '../../_omega-free-providers.js';
import {
  isWorkersAiCandidate,
} from '../../_omega-workers-ai.js';
import {
  hydrateEnvConfig,
} from '../../_omega-env-config.js';
import {
  createCorrelationId,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  containsCredentialPattern,
} from '../../_omega-collective-brain.js';
import {
  hashEvidenceText,
} from '../../_omega-independent-evidence.js';
import {
  DEEPSEEK_SANDBASE_FREE_MODEL_ID,
  QUALIFIED_FREE_GEMINI_FLASH_MODELS,
  executeArenaPublicReasoning,
  resolveTelegramFreeGeminiApiKey,
} from '../../_omega-dual-intelligence.js';
import {
  ARENA_TOOL_CATALOG,
  RUNNER_EXECUTED_TOOLS,
  VALID_AGENT_IDS,
  normalizeArenaTool,
  buildArenaOpenAiTools,
  executableSkills,
} from "../../_domain/arena/arena-policies.js";

export async function openVerifiedArenaSandbox(rawEnv, { allowConfirmedFreeGemini = false } = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const isolated = env?.ARENA_DB;
  if (!isolated || isolated === env?.DB) {
    return { ok: false, code: 'ARENA_DATABASE_UNAVAILABLE' };
  }
  const marker = await isolated.prepare('SELECT purpose FROM arena_isolation WHERE id = 1').first().catch(() => null);
  if (marker?.purpose !== 'p2media-public-arena') {
    return { ok: false, code: 'ARENA_ISOLATION_UNVERIFIED' };
  }
  if (env?.DB) {
    const prod = await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id = 'global'").first().catch(() => null);
    if (prod && Number(prod.kill_switch_active) !== 0) {
      return { ok: false, code: 'OMEGA_KILL_SWITCH_ACTIVE' };
    }
  }
  const arenaCtrl = await isolated.prepare("SELECT omega_enabled, kill_switch_active FROM omega_control_state WHERE id = 'global'").first().catch(() => null);
  if (!arenaCtrl) {
    await isolated.prepare(`INSERT OR IGNORE INTO omega_control_state (id, omega_enabled, kill_switch_active, updated_at)
      VALUES ('global', 1, 0, datetime('now'))`).run().catch(() => {});
  } else if (Number(arenaCtrl.kill_switch_active) !== 0) {
    return { ok: false, code: 'ARENA_KILL_SWITCH_ACTIVE' };
  }

  const sandbox = {
    DB: isolated,
    AI: env.AI,
    PRODUCTION_BUDGET_DB: env.DB,
    ORCAROUTER_API_KEY: env.ORCAROUTER_API_KEY,
    ZAI_API_KEY: env.ZAI_API_KEY,
    OPENROUTER_API_KEY: env.OPENROUTER_API_KEY,
    AIHUBMIX_API_KEY: env.AIHUBMIX_API_KEY,
    OMEGA_FREE_PROVIDER_PROFILES: env.OMEGA_FREE_PROVIDER_PROFILES,
    ARENA_PIN_SANDBASE: Boolean(env.CF_PAGES_COMMIT_SHA),
    P2MEDIA_ALLOW_PREVIEW_AI: 'true',
    ARENA_PRODUCTION_USAGE: env.CF_PAGES_COMMIT_SHA ? async () => {
      const usage = await env.DB.prepare(`SELECT date('now') day, max(requests_count) peak,
        max(CASE WHEN usage_date_utc=date('now') THEN requests_count ELSE 0 END) today
        FROM omega_deepseek_quota_daily WHERE provider='sandbase'`).first();
      if (!Number.isSafeInteger(usage?.peak)) return null;
      const [blockedArena, blockedProd, prodRej] = await Promise.all([
        Promise.resolve().then(() => isolated.prepare(`SELECT 1 FROM omega_provider_health
          WHERE provider IN ('sandbase','deepseek_free') AND julianday(cooldown_until)>julianday('now')`).first()).catch(() => null),
        Promise.resolve().then(() => env.DB.prepare(`SELECT 1 FROM omega_provider_health
          WHERE provider IN ('sandbase','deepseek_free') AND julianday(cooldown_until)>julianday('now')`).first()).catch(() => null),
        Promise.resolve().then(() => env.DB.prepare(`SELECT coalesce(error_429_count, 0) AS n FROM omega_deepseek_quota_daily
          WHERE provider='sandbase' AND usage_date_utc=date('now')`).first()).catch(() => null),
      ]);
      const meter = await isolated.prepare(`SELECT
        (SELECT count(*) FROM omega_resource_reservations WHERE day_key=date('now') AND call_category LIKE '%shared-sandbase%' AND status IN ('RESERVED','RECONCILED')) arena,
        coalesce((SELECT error_429_count FROM omega_deepseek_quota_daily
          WHERE provider='sandbase' AND usage_date_utc=date('now')),0) rejected`).first();
      return {...usage,arena:meter.arena,exhausted:Boolean(blockedArena || blockedProd || meter.rejected || prodRej?.n)};
    } : null,
    P2MEDIA_RUNTIME_ENV: 'preview',
    P2MEDIA_PREVIEW_ISOLATED: 'true',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_SYNAPSE: 'true',
    P2MEDIA_FF_OMEGA_FRACTAL: 'true',
    P2MEDIA_FF_OMEGA_EXPERIMENT_REGISTRY: 'true',
    CF_PAGES_COMMIT_SHA: env.CF_PAGES_COMMIT_SHA || '',
    P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK: env.P2MEDIA_ARENA_EVALUATOR_PUBLIC_JWK || '',
    P2MEDIA_DEEPSEEK_PROVIDER: env.P2MEDIA_DEEPSEEK_PROVIDER,
    P2MEDIA_DEEPSEEK_QUALIFIED: env.P2MEDIA_DEEPSEEK_QUALIFIED,
    P2MEDIA_DUAL_INTELLIGENCE_MODE: env.P2MEDIA_DUAL_INTELLIGENCE_MODE,
    P2MEDIA_SANDBASE_ACCOUNT_TIER: env.P2MEDIA_SANDBASE_ACCOUNT_TIER,
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: env.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS,
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: env.P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED,
    P2MEDIA_SANDBASE_PRIVACY_VERIFIED: env.P2MEDIA_SANDBASE_PRIVACY_VERIFIED,
    SANDBASE_API_KEY: env.SANDBASE_API_KEY,
    ...(allowConfirmedFreeGemini && env.P2MEDIA_GEMINI_CONFIRMED_FREE_TIER === 'true' ? {
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
      P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL: env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL,
      ARENA_CONFIRMED_FREE_GEMINI_KEY: resolveTelegramFreeGeminiApiKey(env),
    } : {}),
    TAMANINA_YOUTUBE_CLIENT_ID: env.TAMANINA_YOUTUBE_CLIENT_ID,
    TAMANINA_YOUTUBE_CLIENT_SECRET: env.TAMANINA_YOUTUBE_CLIENT_SECRET,
    TAMANINA_YOUTUBE_REFRESH_TOKEN: env.TAMANINA_YOUTUBE_REFRESH_TOKEN,
  };
  return { ok: true, db: isolated, sandbox };
}

export function verifyZeroCostReceipt(result, sandbox) {
  const p = result?.provider_response;
  if (!result?.ok || p?.usage?.cost_usd !== 0 || p.provider_returned !== true
      || p.model !== result.model || p.provider !== result.provider
      || !/^[A-Za-z0-9_.:-]{1,128}$/.test(p.response_id || '') || containsCredentialPattern(p.response_id)
      || (sandbox.SANDBASE_API_KEY && p.response_id === sandbox.SANDBASE_API_KEY)
      || (sandbox.GEMINI_API_KEY && p.response_id === sandbox.GEMINI_API_KEY)
      || (sandbox.ARENA_CONFIRMED_FREE_GEMINI_KEY && p.response_id === sandbox.ARENA_CONFIRMED_FREE_GEMINI_KEY)
      || (sandbox.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY && p.response_id === sandbox.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY)
      || !result.trace_id
      || !((p.provider === 'sandbase_deepseek_free' && p.model === DEEPSEEK_SANDBASE_FREE_MODEL_ID)
        || (isFreeCandidate(p.provider,p.model) && ![sandbox.ORCAROUTER_API_KEY,sandbox.RUNCRATE_API_KEY,sandbox.ZAI_API_KEY,sandbox.OPENROUTER_API_KEY,sandbox.AIHUBMIX_API_KEY].includes(p.response_id))
        || (p.provider === 'cloudflare_workers_ai' && isWorkersAiCandidate(p.model))
        || (p.provider === 'google_gemini' && (p.model === sandbox.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL || QUALIFIED_FREE_GEMINI_FLASH_MODELS.includes(p.model))))) {
    return null;
  }
  return {
    provider: p.provider,
    model: p.model,
    response_id: p.response_id,
    trace_id: result.trace_id,
    cost_usd: 0,
    input_tokens: Number.isSafeInteger(p.usage?.input_tokens) ? p.usage.input_tokens
      : Number.isSafeInteger(p.usage?.prompt_tokens) ? p.usage.prompt_tokens : null,
    output_tokens: Number.isSafeInteger(p.usage?.output_tokens) ? p.usage.output_tokens
      : Number.isSafeInteger(p.usage?.completion_tokens) ? p.usage.completion_tokens
      : Math.max(1, Math.ceil(String(result.text || '').length / 4)),
    cached_tokens: Number.isSafeInteger(p.usage?.cached_tokens) ? p.usage.cached_tokens : 0,
    reasoning_tokens: Number.isSafeInteger(p.usage?.reasoning_tokens) ? p.usage.reasoning_tokens : 0,
    total_tokens: Number.isSafeInteger(p.usage?.total_tokens) ? p.usage.total_tokens : null,
  };
}

export async function lookupPublicQuranAyah({ surah, ayah, reciter = 'ar.alafasy' } = {}, fetchImpl = fetch) {
  const s = Number(surah), a = Number(ayah);
  if (!Number.isSafeInteger(s) || s < 1 || s > 114 || !Number.isSafeInteger(a) || a < 1 || a > 286) {
    return { ok: false, error: 'INVALID_SURAH_OR_AYAH' };
  }
  const cleanReciter = /^[a-z0-9._-]{3,40}$/i.test(String(reciter || '')) ? String(reciter) : 'ar.alafasy';
  const url = `https://api.alquran.cloud/v1/ayah/${s}:${a}/editions/quran-uthmani,${cleanReciter}`;
  try {
    const resp = await fetchImpl(url, { headers: { 'user-agent': 'P2Media-Arena-Tool/1.0' }, signal: AbortSignal.timeout(10000) });
    if (!resp.ok) return { ok: false, error: `QURAN_API_HTTP_${resp.status}` };
    const payload = await resp.json();
    if (payload?.code !== 200 || !Array.isArray(payload.data) || payload.data.length < 2) {
      return { ok: false, error: 'QURAN_API_PAYLOAD_INVALID' };
    }
    const textEd = payload.data[0], audioEd = payload.data[1];
    const text = String(textEd?.text || '').trim();
    const audio = String(audioEd?.audio || '').trim();
    if (!text || !audio) return { ok: false, error: 'QURAN_VERIFICATION_INCOMPLETE' };
    return {
      ok: true,
      tool: 'quran_ayah_lookup',
      observed_at: new Date().toISOString(),
      surah_number: s,
      ayah_number: a,
      surah_name_ar: String(textEd?.surah?.name || `سورة ${s}`),
      exact_uthmani_text_ar: text,
      reciter_edition: cleanReciter,
      verified_reciter_audio_url: audio,
      text_sha256: await hashEvidenceText(text),
    };
  } catch {
    return { ok: false, error: 'QURAN_API_UNREACHABLE' };
  }
}

/**
 * Execute one real free-tier LLM call inside the isolated Arena sandbox.
 * Used by Arena discovery, specialist reasoning, and paired unseen holdout trials.
 */

export async function invokeArenaModel(db, sandbox, {
  employeeId, capability, prompt, idempotencyKey, correlationId,
  maxTokens = 768, jsonMode = false, tools = null, pinnedWorkersAiModel = '', pinnedGeminiModel = '', fetchImpl, endpointsFixture,
}) {
  if (!VALID_AGENT_IDS.has(employeeId)) return { ok: false, status: 'INVALID_EMPLOYEE_ID' };
  if (prompt.length > 16000) return {ok:false,status:'ARENA_CONTEXT_TOO_LONG'};
  const result = await executeArenaPublicReasoning(db, sandbox, {
    prompt,
    idempotencyKey: `arena:${idempotencyKey}`,
    correlationId,
    employeeId,
    capability,
    maxTokens,
    jsonMode,
    tools,
    pinnedWorkersAiModel,
    pinnedGeminiModel,
    fetchImpl,
    endpointsFixture,
  }).catch(() => null);
  const receipt = verifyZeroCostReceipt(result, sandbox);
  if (!receipt) return { ok: false, status: result?.status || 'ARENA_PROVIDER_RECEIPT_UNVERIFIED', raw: result };
  return { ok: true, text: String(result.text || '').trim(), tool_calls: result?.tool_calls || [], receipt };
}

/**
 * Stage 1: Independent Discovery & Autonomous Planning in Arena.
 * No decisions or tools are hardcoded; AGT-02/AGT-03 discover from real public context
 * and AGT-01 Karim plans autonomous assignments across the 15 employees.
 */

export async function recordArenaAuditBundle(env, { action = 'ARENA_AUDIT_BUNDLE', actor = 'AGT-11', correlationId = '', detail = {} } = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db } = opened;
  const corr = correlationId || createCorrelationId('OMG-AAUD');
  const audit = await writeOmegaAuditLog(db, {
    actor: VALID_AGENT_IDS.has(actor) ? actor : 'arena_runner',
    action: String(action).slice(0, 80),
    channelId: 'tamanina_space',
    correlationId: corr,
    outcome: 'RECORDED',
    detail,
  });
  return { ok: true, audit_id: audit.id, correlation_id: corr };
}

export async function listArenaCycleState(env, { cycleId = '' } = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db } = opened;
  const channel = 'tamanina_space';
  const tasks = cycleId
    ? (await db.prepare(`SELECT id, status, checkpoint_json, correlation_id, updated_at FROM omega_tasks WHERE channel_id = ? AND id LIKE ? ORDER BY created_at ASC`).bind(channel, `ARN-TSK-${cycleId}-%`).all())?.results || []
    : (await db.prepare(`SELECT id, status, checkpoint_json, correlation_id, updated_at FROM omega_tasks WHERE channel_id = ? AND task_type = 'ARENA_AUTONOMOUS_ASSIGNMENT' ORDER BY created_at DESC LIMIT 20`).bind(channel).all())?.results || [];
  const experiments = (await db.prepare(`SELECT id, proposer_agent_id, stage, verdict, question_ar, hypothesis_ar, outcome_json, new_evidence_ids_json FROM omega_scientific_experiments WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10`).bind(channel).all())?.results || [];
  const evidence = (await db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size, measured_at FROM omega_evidence_ledger WHERE channel_id = ? ORDER BY created_at DESC LIMIT 20`).bind(channel).all())?.results || [];
  return { ok: true, tasks, experiments, evidence };
}

// Read-only treatment inputs for the isolated experiment. Atomic titles are
// observations, never proof that a composition or a transfer has succeeded.
export async function diagnosticInputs(env, resumeId = null) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const { db } = opened;
  const channel = 'tamanina_space';
  const skills = (await db.prepare(`SELECT id, version, title_ar, owner_agent_id, supporting_evidence_ids_json,
    applicable_conditions_json, known_limitations_json, successful_outcomes_json, status
    FROM omega_fractal_skill_nodes WHERE channel_scope = ? AND status IN ('VALIDATED','CANDIDATE','PENDING_INDEPENDENT_EVAL')
    AND node_kind = 'ATOMIC_SKILL' AND id NOT GLOB 'FRC-HIST-*' ORDER BY id`).bind(channel).all()).results;
  const evidence = (await db.prepare(`SELECT id, source_type, metric_name, metric_value, sample_size,
    evidence_hash, provenance_json FROM omega_evidence_ledger WHERE channel_id = ?
    AND source_type IN ('arena_real_artifact_ab_experiment','arena_tool_quran_ayah_lookup')
    ORDER BY measured_at DESC, id`).bind(channel).all()).results;
  const ids = new Set(evidence.map(e => e.id));
  const supported = skills.filter(s => {
    const refs = JSON.parse(s.supporting_evidence_ids_json);
    return Array.isArray(refs) && refs.length && refs.every(id => ids.has(id));
  });
  let resume = null;
  if (resumeId) {
    const saved = await db.prepare(`SELECT r.detail_json report,p.detail_json registration
      FROM omega_audit_log r JOIN omega_audit_log p
      ON p.id=json_extract(r.detail_json,'$.preregistration_id') AND p.correlation_id=r.correlation_id
      WHERE r.id=? AND r.actor='arena_runner' AND p.actor=r.actor AND r.channel_id=? AND p.channel_id=r.channel_id
      AND r.action='ARENA_CAUSAL_DIAGNOSTIC_REPORT' AND p.action='ARENA_CAUSAL_PREREGISTRATION'`)
      .bind(resumeId,channel).first();
    if (!saved) return {ok:false,code:'UNKNOWN_DIAGNOSTIC_CHECKPOINT'};
    resume = {report:JSON.parse(saved.report),registration:JSON.parse(saved.registration)};
  }
  return { ok: true, skills: supported, evidence, resume };
}

/**
 * Controlled Causal Diagnostic Trial Endpoint (Phases 2, 3, and 4 inside Isolated Arena):
 * Executes ONE matched trial under any condition:
 *   - A_BASELINE           : No prior experience, no tools
 *   - B_DIRECT_EXPERIENCE  : Direct un-distilled original experience context, no tools
 *   - C_SYNAPSE_RETRIEVAL  : Autonomous semantic retrieval from `omega_synapse_experiences`
 *   - D_SYNAPSE_TOOLS_ADAPT: Autonomous SYNAPSE retrieval + real Arena tools + employee-authored validator tools
 *   - F0..F4               : Controlled FRACTAL skill isolation & composition conditions
 * Zero expected solutions or hardcoded decisions supplied by harness.
 */

export async function arenaWeekHistory(env, week, day) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  if (!/^W11-[0-9]+$/.test(week) || !Number.isInteger(day) || day < 1 || day > 7) {
    return { ok: false, code: 'INVALID_WEEK' };
  }
  const rows = (await opened.db.prepare(`SELECT correlation_id,detail_json FROM omega_audit_log
    WHERE action = 'ARENA_WEEK_REVIEW' AND actor = 'arena_runner' AND channel_id = 'tamanina_space'
    AND correlation_id LIKE ? ORDER BY created_at DESC`).bind(week + '-D%').all()).results;
  const history = [];
  const completedDays = new Set();
  for (const row of rows) {
    const item = JSON.parse(row.detail_json);
    if (row.correlation_id !== week + '-D' + item.day ||
        !item.receipt?.response_id || item.receipt.cost_usd !== 0 || !VALID_AGENT_IDS.has(item.employee)) continue;
    completedDays.add(item.day);
    if (item.day >= day) continue;
    history.push({day:item.day, employee:item.employee, finding:item.finding, observed:item.observed});
  }
  const obsRows = (await opened.db.prepare(`SELECT correlation_id,detail_json FROM omega_audit_log
    WHERE action = 'ARENA_WEEK_OBSERVED' AND actor = 'arena_runner' AND channel_id = 'tamanina_space'
    AND correlation_id LIKE ? ORDER BY created_at ASC`).bind(week + '-D%').all().catch(() => ({ results: [] }))).results || [];
  const observedDays = [];
  for (const row of obsRows) {
    try {
      const d = JSON.parse(row.detail_json);
      if (Number.isInteger(d.day) && row.correlation_id === week + '-D' + d.day) {
        observedDays.push({
          day: d.day,
          day_mode: d.day_mode || (d.day === 1 || d.day === 6 ? 'COMPLETE_VIDEO' : 'OPERATIONS_AND_LEARNING'),
          lead: d.lead,
          producer: d.producer,
          contributors: (d.contributions || []).map((c) => c.employee),
          scores: d.scores,
          delta: d.delta ?? null,
          resource_metrics: d.resource_metrics || null,
        });
      }
    } catch {}
  }
  // A review alone never establishes execution or artifact delivery.
  for (const d of completedDays) {
    if (observedDays.filter(o => o.day === d).length !== 1)
      return {ok:false,code:'RECONCILE_ORPHAN_REVIEW'};
  }
  const finalEvents = (await opened.db.prepare(`SELECT action,detail_json FROM omega_audit_log
    WHERE correlation_id=? AND actor='arena_runner' AND channel_id='tamanina_space'
    AND action IN ('ARENA_WEEK_DELIVERY_STARTED','ARENA_WEEK_DELIVERED','ARENA_WEEK_FINAL_SUMMARY','ARENA_WEEK_CORRECTION_REPORT')`)
    .bind(week+'-D6').all()).results;
  const finalization = Object.fromEntries(finalEvents.map(r=>[r.action.slice(11),JSON.parse(r.detail_json)]));
  const recovery = {};
  if (!completedDays.has(day) && (await opened.db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='arena_action_journal'").first())) {
    const cid = week + '-D' + day;
    const records = (await opened.db.prepare(`SELECT result FROM arena_action_journal
      WHERE result IS NOT NULL AND (json_extract(result,'$.cycle_id') = ?
      OR json_extract(result,'$.task_id') LIKE ?) ORDER BY created_at`)
      .bind(cid, 'ARN-TSK-' + cid + '-%').all()).results;
    const observed = obsRows.filter(r => r.correlation_id === cid);
    if (observed.length > 1) return {ok:false,code:'DUPLICATE_OBSERVATION'};
    if (observed.length) recovery.observed = JSON.parse(observed[0].detail_json);
    recovery.completed = {};
    recovery.tools = {};
    for (const {result} of records) {
      const r = JSON.parse(result);
      if (!r.ok) continue;
      if (r.cycle_id === cid && r.discovery_id) {
        if (r.tasks) recovery.plan = r;
        else if (r.discovery) recovery.discovery = r;
      } else if (r.task_id && r.artifact?.receipt) {
        recovery.completed[r.task_id] = r.artifact;
      } else if (r.task_id && r.tool_selection_receipt) {
        recovery.tools[r.task_id] = {name:r.tool_request, receipt:r.tool_selection_receipt};
      }
    }
    const reg = await opened.db.prepare(`SELECT id,detail_json FROM omega_audit_log
      WHERE correlation_id=? AND action='ARENA_WEEK_PREREG' AND actor='arena_runner'
      AND channel_id='tamanina_space' ORDER BY created_at LIMIT 1`).bind(cid).first();
    if (reg) recovery.registration = {id:reg.id, ...JSON.parse(reg.detail_json)};
  }
  return { ok: true, history, recovery, finalization, completed_days: [...completedDays].sort((a, b) => a - b), observed_days: observedDays };
}

export async function listArenaPersistentTools(env, { batchId = '' } = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const rows = (await opened.db.prepare(
    `SELECT id, actor, correlation_id, detail_json, created_at FROM omega_audit_log
     WHERE action = 'ARENA_PERSISTENT_TOOL_REGISTERED' AND channel_id = 'tamanina_space'
     ORDER BY created_at DESC LIMIT 40`
  ).all().catch(() => ({ results: [] })))?.results || [];
  const tools = [];
  const seen = new Set();
  const cleanBatch = String(batchId || '').trim();
  for (const row of rows) {
    let item = null;
    try { item = JSON.parse(row.detail_json || '{}'); } catch { continue; }
    if (cleanBatch && item.batch_id !== cleanBatch && !String(row.correlation_id || '').startsWith(cleanBatch)) continue;
    const sha = String(item.sha256 || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha) || seen.has(sha)) continue;
    if (!VALID_AGENT_IDS.has(String(item.author_agent_id || ''))) continue;
    if (!item.receipt?.response_id || item.receipt.cost_usd !== 0) continue;
    if (!['declarative_validator', 'experimental_wasm'].includes(item.tool_kind)) continue;
    seen.add(sha);
    tools.push({
      audit_id: row.id,
      batch_id: item.batch_id || null,
      author_agent_id: item.author_agent_id,
      tool_kind: item.tool_kind,
      tool_name: String(item.tool_name || '').slice(0, 48),
      purpose_ar: String(item.purpose_ar || ''),
      sha256: sha,
      spec: item.spec || null,
      wat: item.wat || null,
      created_at: row.created_at,
    });
  }
  return { ok: true, tools };
}

export async function getArenaConfirmatoryState(env, { batchId = '' } = {}) {
  const opened = await openVerifiedArenaSandbox(env);
  if (!opened.ok) return opened;
  const cleanBatch = String(batchId || '').trim();
  if (!cleanBatch || cleanBatch.length > 80) return { ok: false, code: 'INVALID_BATCH_ID' };
  const rows = (await opened.db.prepare(
    `SELECT id, action, correlation_id, detail_json, created_at FROM omega_audit_log
     WHERE channel_id = 'tamanina_space' AND actor = 'arena_runner'
       AND correlation_id = ? AND action LIKE 'ARENA_CONF_%'
     ORDER BY created_at ASC`
  ).bind(cleanBatch).all().catch(() => ({ results: [] })))?.results || [];
  let prereg = null;
  let report = null;
  let meta = null;
  let fractal = null;
  let motion = null;
  let paused = null;
  const observations = {};
  const duplicateObservations = [];
  for (const row of rows) {
    let detail = null;
    try { detail = JSON.parse(row.detail_json || '{}'); } catch { continue; }
    if (row.action.startsWith('ARENA_CONF_PREREG_') && !prereg) {
      prereg = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_META_') && !meta) {
      meta = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_FRACTAL_') && !fractal) {
      fractal = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_MOTION_') && !motion) {
      motion = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_PAUSED_')) {
      paused = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_REPORT_')) {
      report = { audit_id: row.id, action: row.action, ...detail };
    } else if (row.action.startsWith('ARENA_CONF_OBS_') && detail && Number.isInteger(detail.case_index) && detail.arm) {
      const obsKey = `${detail.case_index}:${detail.arm}`;
      if (Object.hasOwn(observations, obsKey)) {
        duplicateObservations.push({ key: obsKey, audit_id: row.id });
      } else {
        observations[obsKey] = detail;
      }
    }
  }
  return {
    ok: true,
    batch_id: cleanBatch,
    prereg,
    meta,
    fractal,
    motion,
    paused,
    report,
    observations,
    duplicate_observations: duplicateObservations,
  };
}


