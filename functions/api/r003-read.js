/**
 * P2Media R003 Stage 7 — Flag-Gated Scoped Read API v2 (`/api/r003-read`)
 * ========================================================================
 * Strictly read-only, zero-DDL-on-GET endpoint implementing `contracts/r003-read-contract.v2.json`.
 *
 * Hard Guarantees:
 *   1. Gated behind `P2MEDIA_FF_R003_READ_CONTRACT_V2` (default FALSE — flags-off leaves V1 untouched).
 *   2. Fail-closed authentication (`isStrictFounderAuthorized` or authenticated dashboard session).
 *   3. Server-derived `[tenant_id, business_id]` scope authorization; NEVER silently defaults to `zozo_crew` or `channels[0]`.
 *   4. Zero DDL / zero writes on GET (`SELECT` only); D1 failures return `503 DB_UNAVAILABLE` (distinct from `404 SCOPE_NOT_FOUND`).
 *   5. `publish_confirmed` is emitted ONLY with a verified matching scoped publish receipt (G04).
 */

import { dashboardAuthorized } from '../_dashboard-session.js';
import { allowed,version,grants,registrationTarget } from '../_astra-command.js';
import { astraRead } from '../_astra-read.js';
import { withRegisteredChannels } from '../_infrastructure/d1/channel-grant-repository.js';
import { resolveEmergencyDailyCapUsd } from '../_domain/provider/emergency-spend-policy.js';
import { isAuthorizedRequest, isStrictFounderAuthorized } from '../_creator-core.js';
import { hydrateEnvConfig } from '../_omega-env-config.js';
import { isR003FlagEnabled, resolveR003FeatureFlags } from '../_r003-feature-flags.js';
import {
  R003_READ_CONTRACT_ID,
  R003_READ_CONTRACT_VERSION,
} from '../_r003-read-contract.js';

export const R003_READ_CONTRACT_RAW_SHA256 = '3a950bc29c2f7f9df9d40aad138c1be957f7c8af4db260eac6e3533e7fdaaa66';
export const R003_READ_CONTRACT_CANONICAL_SHA256 = '74efe91ae49eba2a036258a313b6e5d5448afa78d8ecddc3c49d2b793e476051';

const STALE_AFTER_SECONDS = 3600;

function jsonResp(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-P2Media-Read-Contract': R003_READ_CONTRACT_VERSION,
      'X-P2Media-Contract-Digest': R003_READ_CONTRACT_CANONICAL_SHA256,
    },
  });
}

function parseAuthorizedScopes(env = {}) {
  const scopes = configuredScopes(env);
  for (const id of env?.REGISTERED_CHANNEL_IDS || []) scopes.add(`p2media:${id}`);
  return scopes;
}

function configuredScopes(env = {}) {
  const raw = String(env?.P2MEDIA_R003_AUTHORIZED_SCOPES || '').trim();
  if (raw) {
    return new Set(
      raw.split(',')
        .map((s) => s.trim())
        .filter((s) => /^[a-z0-9_-]{2,64}:[a-z0-9_-]{2,64}$/i.test(s)),
    );
  }
  const cohortRaw = String(env?.P2MEDIA_R003_COHORT_BUSINESSES || '').trim();
  if (cohortRaw) {
    return new Set(
      cohortRaw.split(',')
        .map((b) => b.trim())
        .filter((b) => /^[a-z0-9_-]{2,64}$/i.test(b))
        .map((b) => `p2media:${b}`),
    );
  }
  return new Set(['p2media:tamanina_space', 'p2media:zozo_crew', 'p2media:p2tech_yt']);
}

async function isAuthorizedReadCaller(request, env) {
  if (await isStrictFounderAuthorized(request, env)) return true;
  if (request.headers.get('x-p2media-dashboard')) {
    return isAuthorizedRequest(request, env);
  }
  return false;
}

async function readKillSwitchSafe(db) {
  if (!db) return { ok: false, killSwitchActive: true };
  try {
    const row = await db.prepare(`SELECT kill_switch_active FROM omega_control_state WHERE id = 'global' LIMIT 1`).first();
    return { ok: true, killSwitchActive: Number(row?.kill_switch_active || 0) === 1 };
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ''))) {
      return { ok: true, killSwitchActive: false };
    }
    return { ok: false, killSwitchActive: true, error: String(err?.message || err) };
  }
}

export async function onRequestGet({ request, env: rawEnv }) {
  let env = hydrateEnvConfig(rawEnv || {});
  const db = env?.DB || null;
  const nowIso = new Date().toISOString();
  const url = new URL(request.url);
  const view = String(url.searchParams.get('view') || 'business_today_snapshot').trim();
  const genRaw = Number(url.searchParams.get('generation') || 1);
  const requestGeneration = Number.isSafeInteger(genRaw) && genRaw > 0 ? genRaw : 1;

  if (!(await isAuthorizedReadCaller(request, env))) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: null,
      availability: 'denied',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'UNAUTHENTICATED', message: 'Authentication required for R003 read endpoints.' },
    }, 401);
  }

  env = await withRegisteredChannels(env);
  const ctrl = await readKillSwitchSafe(db);
  if (!ctrl.ok) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: null,
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'DB_UNAVAILABLE', message: 'Control state storage unavailable.' },
    }, 503);
  }

  const tenantId = String(url.searchParams.get('tenant_id') || '').trim();
  const businessId = String(url.searchParams.get('business_id') || '').trim();
  const flags = resolveR003FeatureFlags(env, {
    killSwitchActive: ctrl.killSwitchActive,
    businessId: businessId || null,
  });

  if(view==='astra_channels'){
    if(flags.forced_off||!db)return jsonResp({channels:[]},403);
    if(url.searchParams.get('registration')==='1'){
      if(String(env.P2MEDIA_FF_R003_UI_COMMANDS_V2)!=='true'||!businessId||!allowed(env,businessId)||
         ['global','studio_release','zozo_crew'].includes(businessId)||!await dashboardAuthorized(request,env))return jsonResp({available:[]},403);
      const source=await version(db,businessId);
      if(!source||source.paused)return jsonResp({available:[]},403);
      const rows=await db.prepare('SELECT id FROM creator_channels').all().catch(()=>null);
      if(!Array.isArray(rows?.results))return jsonResp({available:[]},503);
      const taken=new Set(rows.results.map(row=>row.id));
      return jsonResp({available:[...grants(env)].filter(id=>!taken.has(id)&&registrationTarget(env,id))});
    }
    const rows=await db.prepare('SELECT id,name FROM creator_channels ORDER BY name').all().catch(()=>({results:[]}));
    const list=(rows?.results||[]).filter(c=>allowed(env,c.id));
    return jsonResp({channels:list});
  }
  if (view === 'capabilities') {
    const v2Any = isR003FlagEnabled(env, 'R003_READ_CONTRACT_V2', { killSwitchActive: ctrl.killSwitchActive })
      || (Boolean(businessId) && flags.backend.R003_READ_CONTRACT_V2)
      || (String(env?.P2MEDIA_FF_R003_READ_CONTRACT_V2 || '').trim().toLowerCase() === 'true' && !flags.forced_off);
    return jsonResp({
      contract_id: R003_READ_CONTRACT_ID,
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_raw_sha256: R003_READ_CONTRACT_RAW_SHA256,
      contract_canonical_sha256: R003_READ_CONTRACT_CANONICAL_SHA256,
      read_only: true,
      supported_server_versions: v2Any ? ['v1', 'v2'] : ['v1'],
      flags: {
        R003_READ_CONTRACT_V2: v2Any,
        R003_UI_READ_SHELL_V2: flags.ui.R003_UI_READ_SHELL_V2,
      },
      as_of: nowIso,
    }, 200);
  }

  const v2FlagRawOn = String(env?.P2MEDIA_FF_R003_READ_CONTRACT_V2 || '').trim().toLowerCase() === 'true' || env?.P2MEDIA_FF_R003_READ_CONTRACT_V2 === true;
  if (!v2FlagRawOn || flags.forced_off) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: (tenantId && businessId) ? [tenantId, businessId] : null,
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'CONTRACT_VERSION_UNSUPPORTED', message: 'R003_READ_CONTRACT_V2 flag is disabled for this cohort.' },
    }, 404);
  }

  if (!tenantId || !businessId) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: null,
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'SCOPE_MISMATCH', message: 'Explicit tenant_id and business_id are required; silent default is forbidden.' },
    }, 400);
  }

  if (!flags.backend.R003_READ_CONTRACT_V2) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: [tenantId, businessId],
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'CONTRACT_VERSION_UNSUPPORTED', message: 'R003_READ_CONTRACT_V2 flag is disabled for this business cohort.' },
    }, 404);
  }

  const requestedScope = [tenantId, businessId];
  const authorizedScopes = parseAuthorizedScopes(env);
  if (tenantId !== 'p2media' || !/^[a-z0-9_-]{2,64}$/i.test(businessId) || !authorizedScopes.has(`${tenantId}:${businessId}`)) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: requestedScope,
      availability: 'denied',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'SCOPE_DENIED', message: 'Requested scope is outside server-derived session grants.' },
    }, 403);
  }

  if (view === 'astra' && !flags.ui.R003_UI_READ_SHELL_V2) {
    return jsonResp({ error: { code: 'UI_DISABLED' }, snapshot: null }, 404);
  }
  if (!db) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: requestedScope,
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'DB_UNAVAILABLE', message: 'Database binding unavailable.' },
    }, 503);
  }

  try {
    const ch = await db.prepare(
      `SELECT id, name, auto_pilot_enabled, views_28d, updated_at FROM creator_channels WHERE id = ? LIMIT 1`
    ).bind(businessId).first();
    if (!ch) {
      return jsonResp({
        contract_version: R003_READ_CONTRACT_VERSION,
        contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
        request_generation: requestGeneration,
        requested_scope: requestedScope,
        availability: 'error',
        as_of: nowIso,
        time_zone: 'Africa/Cairo',
        snapshot: null,
        error: { code: 'SCOPE_NOT_FOUND', message: 'Business scope not found.' },
      }, 404);
    }

    const [latestDecision, latestEpisode, latestClaim, latestProdState] = await Promise.all([
      db.prepare(`SELECT id, new_value_json, created_at FROM omega_dynamic_publish_decisions WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1`).bind(businessId).first().catch(() => null),
      db.prepare(`SELECT id, title_ar, publish_status, youtube_video_id, updated_at FROM creator_episodes WHERE channel_id = ? ORDER BY updated_at DESC,id DESC LIMIT 1`).bind(businessId).first().catch(() => null),
      db.prepare(`SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys WHERE scope = 'studio_atomic_claim' AND channel_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(businessId).first().catch(() => null),
      db.prepare(`SELECT episode_id, state, published_external_id, updated_at FROM creator_production_state WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 1`).bind(businessId).first().catch(() => null),
    ]);

    const paused = Number(ch.auto_pilot_enabled) !== 1;
    let decObj = {};
    try { decObj = JSON.parse(latestDecision?.new_value_json || '{}') || {}; } catch { decObj = {}; }
    let claimObj = {};
    try { claimObj = JSON.parse(latestClaim?.response_json || '{}') || {}; } catch { claimObj = {}; }

    const slotDecisions = (decObj.slot_decisions && typeof decObj.slot_decisions === 'object') ? decObj.slot_decisions : {};
    const isHeld = Object.values(slotDecisions).some((v) => v === 'HARD_HOLD' || v === 'HOLD_DAY');

    let run = paused ? 'paused' : 'completed';
    let task = paused ? 'blocked' : 'completed';
    let effect = 'not_attempted';
    let receipt = null;
    let reason = paused ? 'BUSINESS_PAUSED' : 'SNAPSHOT_READY';

    if (isHeld) {
      run = 'paused';
      task = 'blocked';
      effect = 'not_attempted';
      reason = 'HOLD_FOR_PRODUCTION_RELEASE';
    } else if (latestClaim?.status === 'UPLOAD_ARMED') {
      run = 'active';
      task = 'blocked';
      effect = 'publish_unknown';
      receipt = null;
      reason = 'OUTCOME_UNVERIFIED_RECONCILIATION_REQUIRED';
    } else if (
      latestEpisode?.publish_status === 'published_youtube_verified'
      && latestEpisode?.youtube_video_id
      && latestProdState?.episode_id === latestEpisode.id
      && latestProdState?.state === 'PUBLISHED'
      && latestProdState?.published_external_id === latestEpisode.youtube_video_id
      && latestClaim?.status === 'COMPLETED'
      && claimObj?.external_id === latestEpisode.youtube_video_id
    ) {
      run = 'completed';
      task = 'completed';
      effect = 'publish_confirmed';
      receipt = {
        scope: requestedScope,
        operation: 'publish',
        id: String(latestEpisode.youtube_video_id),
        revision: String(latestEpisode.id),
        verified: true,
      };
      reason = 'VERIFIED_PUBLIC_RECEIPT_CONFIRMED';
    } else if (latestEpisode?.publish_status === 'rendered_artifact_ready') {
      effect = 'render_confirmed';
      receipt = {
        scope: requestedScope,
        operation: 'render',
        id: String(latestEpisode.id),
        revision: String(latestEpisode.id),
        verified: true,
      };
      reason = 'RENDER_ARTIFACT_CONFIRMED';
    } else if (latestEpisode?.publish_status === 'ypp_approved_ready_to_render') {
      effect = 'render_pending';
      reason = 'APPROVED_READY_FOR_RENDER';
    }

    const updatedMs = Date.parse(ch.updated_at || '');
    const ageSeconds = Number.isFinite(updatedMs) ? Math.max(0, Math.round((Date.now() - updatedMs) / 1000)) : null;
    const isStale = ageSeconds !== null && ageSeconds > STALE_AFTER_SECONDS;
    const availability = effect === 'publish_unknown' ? 'partial' : (isStale ? 'stale' : 'ready');
    const canInitiateWork = !paused && !isHeld && effect !== 'publish_unknown';
    const control=view==='astra'&&String(env.P2MEDIA_FF_R003_UI_COMMANDS_V2)==='true'?
      await version(db,businessId).catch(()=>null):null;
    let sceneCount=0;
    try {sceneCount=JSON.parse(control?.ep?.script_json).scenes.length}catch{}
    const entityRevision = String(latestEpisode?.id || decObj.workday_id || 'baseline-v1');

    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: requestedScope,
      ...(view === 'astra' ? { astra: {...await astraRead(db,ch,latestEpisode,{emergencyCapUsd:resolveEmergencyDailyCapUsd(env),grokKeyPresent:Boolean(env.XAI_API_KEY)}),control:control?{
        revision:control.revision,episode_id:control.ep?.id,format:control.ep?.format,sceneCount,
        global:String(env.P2MEDIA_R003_AUTHORIZED_SCOPES||'').split(',').some(k=>k.trim()==='p2media:global')
      }:null} } : {}),
      availability,
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      freshness: {
        status: ageSeconds === null ? 'unknown' : (isStale ? 'stale' : 'fresh'),
        age_seconds: ageSeconds,
        stale_after_seconds: STALE_AFTER_SECONDS,
      },
      snapshot: {
        scope: requestedScope,
        as_of: nowIso,
        time_zone: 'Africa/Cairo',
        profile: 'media',
        paused,
        revision: {
          entity_revision: entityRevision,
          supersedes_revision: null,
          workday_id: decObj.workday_id || null,
          slot: 'primary',
        },
        run,
        task,
        reason,
        effect,
        receipt,
        metric: {
          unit: 'views',
          value: ch.views_28d != null && Number.isFinite(Number(ch.views_28d)) ? Number(ch.views_28d) : null,
          reason: ch.views_28d != null && Number.isFinite(Number(ch.views_28d)) ? null : 'source_unavailable',
          window: '28d',
        },
        capabilities: { can_initiate_work: canInitiateWork },
        command_preconditions: {
          can_initiate_work: canInitiateWork,
          requires_matching_revision: true,
          expected_revision: entityRevision,
          idempotency_key_required: true,
          blocked_reason: canInitiateWork ? null : reason,
        },
      },
      error: null,
    }, 200);
  } catch (err) {
    return jsonResp({
      contract_version: R003_READ_CONTRACT_VERSION,
      contract_digest: R003_READ_CONTRACT_CANONICAL_SHA256,
      request_generation: requestGeneration,
      requested_scope: requestedScope,
      availability: 'error',
      as_of: nowIso,
      time_zone: 'Africa/Cairo',
      snapshot: null,
      error: { code: 'DB_UNAVAILABLE', message: 'Failed to read scoped business state.' },
    }, 503);
  }
}
