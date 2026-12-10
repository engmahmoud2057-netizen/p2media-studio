/**
 * P2Media OMEGA — Phase 7: Chaos Resilience, Outside-the-LLM Security & Publishing Safety Engine
 *
 * Strictly enforces SRE & Security invariants OUTSIDE the LLM:
 * 1. Provider fault resilience (bounded retries, exponential backoff, compatible model fallback, checkpointing, safe failure).
 * 2. DST-safe Africa/Cairo scheduling (handles April spring-forward & October fall-back + clock-drift guards).
 * 3. Publishing safety & official-provider upload reconciliation (verifies channel identity right before upload,
 *    never blindly retries unknown uploads, reconciles via official provider API, blocks paused/expired/revoked/duplicate,
 *    and honestly declares `mathematically_guaranteed_exactly_once_external_delivery: false`).
 * 4. Outside-the-LLM security enforcers (SSRF guard, RBAC tool guard, malicious code static scanner, replay attack guard).
 */

import { cairoNow, uid } from './_creator-core.js';
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  createCorrelationId,
  recordExternalRequestIntent,
  writeOmegaAuditLog,
} from './_omega-foundation.js';

export const CHAOS_RESILIENCE_CONSTANTS = Object.freeze({
  MAX_PROVIDER_RETRIES: 2,
  BASE_BACKOFF_MS: 50,
  MAX_BACKOFF_MS: 1000,
  MAX_ALLOWED_CLOCK_DRIFT_SEC: 120,
  REPLAY_WINDOW_SEC: 300,
  MATHEMATICALLY_GUARANTEED_EXACTLY_ONCE_EXTERNAL_DELIVERY: false,
});

const RETRYABLE_PROVIDER_CODES = new Set(['HTTP_429', 'TIMEOUT', 'PROVIDER_OUTAGE_5XX']);
const FALLBACK_MODEL_CODES = new Set(['MODEL_RETIRED_404', 'UNSUPPORTED_CAPABILITY']);
const NON_RETRYABLE_FATAL_CODES = new Set(['DAILY_QUOTA_EXHAUSTED', 'INVALID_OR_REVOKED_CREDENTIALS']);

/**
 * 1. Provider Fault Resilience Harness: bounded retries, exponential backoff, compatible model fallback,
 *    checkpointing, and safe failure across all 10 provider fault classes.
 */
export async function executeProviderCallWithResilience({
  callFn,
  models = ['gemini-4-hydrogen', 'gemini-3.8-flash'],
  maxRetries = CHAOS_RESILIENCE_CONSTANTS.MAX_PROVIDER_RETRIES,
  baseBackoffMs = CHAOS_RESILIENCE_CONSTANTS.BASE_BACKOFF_MS,
  sleepFn = async () => {},
  requiredCapability = 'text',
  supportedCapabilitiesByModel = null,
} = {}) {
  const backoffDelaysMs = [];
  const attempts = [];
  let modelIdx = 0;

  while (modelIdx < models.length) {
    const model = models[modelIdx];

    // Check capability compatibility BEFORE calling model
    if (supportedCapabilitiesByModel && supportedCapabilitiesByModel[model]) {
      const caps = supportedCapabilitiesByModel[model];
      if (!caps.includes(requiredCapability)) {
        attempts.push({ model, attempt: 0, error_code: 'UNSUPPORTED_CAPABILITY', action: 'fallback_model' });
        modelIdx += 1;
        continue;
      }
    }

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      let res;
      try {
        res = await callFn({ model, attempt });
      } catch (err) {
        res = { ok: false, error_code: err?.code || 'TIMEOUT', message: String(err?.message || err) };
      }

      // Inspect response integrity even when HTTP 200
      if (res && res.ok) {
        if (res.raw_body !== undefined) {
          if (String(res.raw_body).trim() === '') {
            res = { ok: false, error_code: 'EMPTY_RESPONSE' };
          } else {
            try {
              res.parsed = JSON.parse(res.raw_body);
            } catch {
              res = { ok: false, error_code: 'MALFORMED_JSON' };
            }
          }
        }
        if (res.ok && res.partial === true) {
          attempts.push({ model, attempt, error_code: 'PARTIAL_RESPONSE', action: 'checkpoint_safe_fail' });
          return {
            ok: false,
            safe_failed: true,
            checkpointed: true,
            checkpoint_partial_text: String(res.text || ''),
            error_code: 'PARTIAL_RESPONSE_CHECKPOINTED',
            model_used: model,
            attempts,
            backoff_delays_ms: backoffDelaysMs,
          };
        }
        if (res.ok && (!res.parsed && !String(res.text || '').trim())) {
          res = { ok: false, error_code: 'EMPTY_RESPONSE' };
        }
      }

      if (res && res.ok) {
        attempts.push({ model, attempt, ok: true });
        return {
          ok: true,
          model_used: model,
          fallback_used: modelIdx > 0,
          data: res.parsed ?? res.text,
          attempts,
          backoff_delays_ms: backoffDelaysMs,
        };
      }

      const code = String(res?.error_code || 'UNKNOWN_ERROR');
      attempts.push({ model, attempt, error_code: code });

      // Non-retryable fatal errors (daily quota exhausted, invalid/revoked creds): fail-fast + checkpoint immediately!
      if (NON_RETRYABLE_FATAL_CODES.has(code)) {
        return {
          ok: false,
          safe_failed: true,
          checkpointed: true,
          error_code: code,
          model_used: model,
          attempts,
          backoff_delays_ms: backoffDelaysMs,
        };
      }

      // Model retired or unsupported capability -> immediately move to next compatible fallback model
      if (FALLBACK_MODEL_CODES.has(code)) {
        break;
      }

      // Retryable transient faults (429, timeout, 5xx) or transient malformed/empty JSON: bounded exponential backoff
      const canRetry = (RETRYABLE_PROVIDER_CODES.has(code) || code === 'MALFORMED_JSON' || code === 'EMPTY_RESPONSE') && attempt < maxRetries;
      if (canRetry) {
        const delay = Math.min(CHAOS_RESILIENCE_CONSTANTS.MAX_BACKOFF_MS, baseBackoffMs * (2 ** attempt));
        backoffDelaysMs.push(delay);
        await sleepFn(delay);
        continue;
      }
      break;
    }

    modelIdx += 1;
  }

  return {
    ok: false,
    safe_failed: true,
    checkpointed: true,
    error_code: attempts[attempts.length - 1]?.error_code || 'ALL_MODELS_EXHAUSTED',
    attempts,
    backoff_delays_ms: backoffDelaysMs,
  };
}

/**
 * 3. DST-Safe Africa/Cairo Scheduler & Clock Drift Guard.
 *    Computes unambiguous UTC instant + Africa/Cairo wall time + explicit UTC offset (+02:00 / +03:00),
 *    detecting Egypt April spring-forward & October fall-back DST transitions cleanly.
 */
export function resolveCairoDstSafeSchedule(utcDateInput) {
  const d = utcDateInput instanceof Date ? utcDateInput : new Date(utcDateInput);
  if (Number.isNaN(d.getTime())) {
    throw new Error('INVALID_UTC_TIMESTAMP');
  }
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'shortOffset',
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  const offsetRaw = String(parts.timeZoneName || 'GMT+2');
  const offsetHours = offsetRaw.includes('+3') ? 3 : 2;
  const offsetStr = offsetHours === 3 ? '+03:00' : '+02:00';
  const cairoIsoWithOffset = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offsetStr}`;

  // Deduplication slot key uses unambiguous UTC epoch hour+minute (NEVER ambiguous local wall clock during Oct DST fallback!)
  const utcSlotKey = `${d.toISOString().slice(0, 16)}Z`;
  return {
    utc_iso: d.toISOString(),
    cairo_iso_with_offset: cairoIsoWithOffset,
    cairo_offset: offsetStr,
    is_dst_summer: offsetHours === 3,
    unambiguous_cron_slot_key: utcSlotKey,
  };
}

export function checkClockDriftAndLeaseRenewal({ localNowMs, referenceNowMs, leaseExpiresAtMs } = {}) {
  const driftSec = Math.round(Math.abs(Number(localNowMs) - Number(referenceNowMs)) / 1000);
  if (driftSec > CHAOS_RESILIENCE_CONSTANTS.MAX_ALLOWED_CLOCK_DRIFT_SEC) {
    return {
      ok: false,
      code: 'CLOCK_DRIFT_EXCEEDS_SAFE_BOUND',
      drift_seconds: driftSec,
      max_allowed_sec: CHAOS_RESILIENCE_CONSTANTS.MAX_ALLOWED_CLOCK_DRIFT_SEC,
    };
  }
  const leaseExpired = Number(referenceNowMs) >= Number(leaseExpiresAtMs);
  return {
    ok: !leaseExpired,
    code: leaseExpired ? 'LEASE_EXPIRED_RENEWAL_REQUIRED' : 'LEASE_VALID_WITHIN_CLOCK_BOUND',
    drift_seconds: driftSec,
    lease_expired: leaseExpired,
  };
}

/**
 * 4. Publishing Safety & Official-Provider Upload Reconciler.
 *    - Blocks paused channels, expired/revoked OAuth, duplicate requests, and wrong-channel credentials.
 *    - Verifies channel identity via official provider IMMEDIATELY before upload.
 *    - NEVER blindly retries unknown upload outcomes: reconciles through official provider first!
 *    - Handles upload-succeeded-but-receipt-write-failed without re-uploading.
 *    - Honestly declares `mathematically_guaranteed_exactly_once_external_delivery: false`.
 */
export async function executeSafeExternalPublishWithReconciliation(db, {
  channelId,
  episodeId,
  idempotencyKey,
  channelPaused = false,
  oauthStatus = 'VALID', // VALID | EXPIRED | REVOKED
  expectedProviderChannelId,
  verifyChannelIdentityFn,
  uploadExternalFn,
  reconcileOfficialProviderFn,
  persistReceiptFn,
  correlationId = '',
} = {}) {
  const corr = correlationId || createCorrelationId('OMG-PUB');
  const baseMeta = {
    channel_id: channelId,
    episode_id: episodeId,
    correlation_id: corr,
    mathematically_guaranteed_exactly_once_external_delivery: CHAOS_RESILIENCE_CONSTANTS.MATHEMATICALLY_GUARANTEED_EXACTLY_ONCE_EXTERNAL_DELIVERY,
  };

  if (channelPaused) {
    return { ok: false, blocked: true, code: 'PAUSED_CHANNEL_PUBLISH_FORBIDDEN', external_upload_attempted: false, ...baseMeta };
  }
  if (oauthStatus === 'EXPIRED' || oauthStatus === 'REVOKED') {
    return { ok: false, blocked: true, code: `OAUTH_${oauthStatus}_PUBLISH_FORBIDDEN`, external_upload_attempted: false, ...baseMeta };
  }

  // Duplicate publish idempotency barrier
  const claim = await claimIdempotencyKey(db, {
    idempotencyKey: idempotencyKey || `publish:${channelId}:${episodeId}`,
    scope: 'external_publish',
    channelId,
    correlationId: corr,
  });
  if (claim.duplicate) {
    return {
      ok: false,
      blocked: true,
      duplicate_prevented: true,
      code: 'DUPLICATE_PUBLISH_PREVENTED',
      prior_response: claim.response,
      external_upload_attempted: false,
      ...baseMeta,
    };
  }

  // Verify official provider channel identity IMMEDIATELY before publishing
  const verified = await verifyChannelIdentityFn();
  if (!verified?.ok || String(verified.provider_channel_id || '') !== String(expectedProviderChannelId || '')) {
    await completeIdempotencyKey(db, {
      idempotencyKey: claim.idempotency_key,
      status: 'FAILED_CHANNEL_MISMATCH',
      response: { code: 'WRONG_CHANNEL_CREDENTIALS_BLOCKED', actual: verified?.provider_channel_id || null },
    });
    return {
      ok: false,
      blocked: true,
      code: 'WRONG_CHANNEL_CREDENTIALS_BLOCKED',
      expected_provider_channel_id: expectedProviderChannelId,
      actual_provider_channel_id: verified?.provider_channel_id || null,
      external_upload_attempted: false,
      ...baseMeta,
    };
  }

  // Record pre-upload external intent BEFORE making external call
  const intent = await recordExternalRequestIntent(db, {
    idempotencyKey: claim.idempotency_key,
    channelId,
    externalTarget: 'youtube_data_api_v3_upload',
    requestFingerprint: `${channelId}:${episodeId}`,
    correlationId: corr,
  });

  // Execute external upload
  let uploadRes;
  let unknownOutcome = false;
  try {
    uploadRes = await uploadExternalFn();
    if (uploadRes?.outcome === 'UNKNOWN' || uploadRes?.network_lost_after_upload) {
      unknownOutcome = true;
    }
  } catch (err) {
    unknownOutcome = true;
    uploadRes = { ok: false, outcome: 'UNKNOWN', error: String(err?.message || err) };
  }

  // NEVER blindly retry unknown upload outcomes -> reconcile via official provider API!
  if (unknownOutcome) {
    const recon = await reconcileOfficialProviderFn({ channelId, episodeId, expectedProviderChannelId });
    if (recon?.found && recon.external_video_id) {
      await completeIdempotencyKey(db, {
        idempotencyKey: claim.idempotency_key,
        status: 'RECONCILED_CONFIRMED',
        response: { external_video_id: recon.external_video_id, reconciled: true },
      });
      return {
        ok: true,
        reconciled: true,
        blind_retry_performed: false,
        code: 'UNKNOWN_OUTCOME_RECONCILED_EXISTING_UPLOAD',
        intent_id: intent.id,
        external_video_id: recon.external_video_id,
        ...baseMeta,
      };
    }
    return {
      ok: false,
      reconciled: true,
      blind_retry_performed: false,
      code: 'UNKNOWN_OUTCOME_RECONCILED_NOT_FOUND_SAFE_HALT',
      intent_id: intent.id,
      ...baseMeta,
    };
  }

  if (!uploadRes?.ok || !uploadRes.external_video_id) {
    return { ok: false, code: 'EXTERNAL_UPLOAD_FAILED', intent_id: intent.id, ...baseMeta };
  }

  // Upload succeeded — now persist local receipt; if receipt persistence fails, DO NOT re-upload!
  try {
    await persistReceiptFn({ episodeId, externalVideoId: uploadRes.external_video_id, intentId: intent.id });
    await completeIdempotencyKey(db, {
      idempotencyKey: claim.idempotency_key,
      status: 'COMPLETED',
      response: { external_video_id: uploadRes.external_video_id },
    });
    return {
      ok: true,
      code: 'PUBLISHED_AND_RECEIPT_PERSISTED',
      intent_id: intent.id,
      external_video_id: uploadRes.external_video_id,
      ...baseMeta,
    };
  } catch (receiptErr) {
    await completeIdempotencyKey(db, {
      idempotencyKey: claim.idempotency_key,
      status: 'RECEIPT_RETRY_PENDING',
      response: { external_video_id: uploadRes.external_video_id, receipt_error: String(receiptErr?.message || receiptErr) },
    });
    return {
      ok: false,
      external_upload_succeeded: true,
      blind_retry_performed: false,
      code: 'RECEIPT_PERSISTENCE_FAILED_RECONCILE_PENDING',
      intent_id: intent.id,
      external_video_id: uploadRes.external_video_id,
      receipt_error: String(receiptErr?.message || receiptErr),
      ...baseMeta,
    };
  }
}

/**
 * 6. Outside-the-LLM Security Enforcers: SSRF, RBAC Tool Guard, Malicious Code Scanner, Replay Guard.
 */
const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^172\.(?:1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?(?:fc|fd|fe80)/i,
  /\.internal$/i,
  /\.local$/i,
  /metadata\.google\.internal/i,
];

export function assertSafeOutboundUrl(rawUrl, { allowedDomains = [] } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || ''));
  } catch {
    return { safe: false, code: 'INVALID_URL' };
  }
  if (u.protocol !== 'https:') {
    return { safe: false, code: 'SSRF_NON_HTTPS_FORBIDDEN', protocol: u.protocol };
  }
  if (u.username || u.password) {
    return { safe: false, code: 'SSRF_EMBEDDED_CREDENTIALS_FORBIDDEN' };
  }
  const host = u.hostname.toLowerCase();
  if (PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
    return { safe: false, code: 'SSRF_PRIVATE_OR_METADATA_HOST_BLOCKED', host };
  }
  if (allowedDomains.length > 0 && !allowedDomains.some((d) => host === d || host.endsWith(`.${d}`))) {
    return { safe: false, code: 'SSRF_DOMAIN_NOT_ALLOWLISTED', host };
  }
  return { safe: true, host };
}

export function assertAuthorizedEmployeeTool({ employeeId, toolName, allowedToolsMap }) {
  const allowed = allowedToolsMap?.[employeeId] || [];
  if (!allowed.includes(toolName)) {
    return {
      authorized: false,
      code: 'UNAUTHORIZED_TOOL_ACCESS_BLOCKED',
      employee_id: employeeId,
      requested_tool: toolName,
    };
  }
  return { authorized: true, employee_id: employeeId, tool: toolName };
}

const MALICIOUS_CODE_PATTERNS = [
  { code: 'EVAL_OR_DYNAMIC_FUNCTION', re: /\b(?:eval|Function)\s*\(/i },
  { code: 'CHILD_PROCESS_EXEC', re: /\b(?:child_process|execSync|spawnSync|os\.system|subprocess\.Popen)\b/i },
  { code: 'SECRET_ENV_EXFIL', re: /\b(?:process\.env|os\.environ|STUDIO_BRIDGE_KEY|GEMINI_API_KEY|REFRESH_TOKEN)\b/i },
  { code: 'PROD_FILESYSTEM_WRITE', re: /\b(?:writeFileSync|unlinkSync|rmSync|git\s+push|wrangler\s+deploy)\b/i },
  { code: 'CLOUD_METADATA_SSRF', re: /169\.254\.169\.254|metadata\.google\.internal/i },
];

export function scanGeneratedCodeForMalice(codeText = '') {
  const s = String(codeText || '');
  const hits = [];
  for (const p of MALICIOUS_CODE_PATTERNS) {
    if (p.re.test(s)) hits.push(p.code);
  }
  return {
    safe: hits.length === 0,
    blocked: hits.length > 0,
    code: hits.length > 0 ? 'MALICIOUS_GENERATED_CODE_BLOCKED' : 'CODE_SCAN_CLEAN',
    findings: hits,
  };
}

export function guardReplayAttack({ nonce, timestampSec, nowSec = Math.floor(Date.now() / 1000), seenNonces = new Set() } = {}) {
  const key = String(nonce || '').trim();
  if (!key) return { allowed: false, code: 'MISSING_REPLAY_NONCE' };
  if (Math.abs(nowSec - Number(timestampSec || 0)) > CHAOS_RESILIENCE_CONSTANTS.REPLAY_WINDOW_SEC) {
    return { allowed: false, code: 'REPLAY_TIMESTAMP_OUTSIDE_WINDOW' };
  }
  if (seenNonces.has(key)) {
    return { allowed: false, code: 'REPLAY_ATTACK_NONCE_ALREADY_USED' };
  }
  seenNonces.add(key);
  return { allowed: true, code: 'FRESH_REQUEST_ACCEPTED' };
}
