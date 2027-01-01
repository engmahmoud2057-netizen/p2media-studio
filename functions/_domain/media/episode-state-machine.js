/**
 * P2Media Clean Architecture — Canonical Episode Lifecycle State Machine (Pure Domain)
 * ====================================================================================
 * Pure zero-I/O domain module (ZERO DB, ZERO HTTP, ZERO external adapters).
 * Governs every legal transition of `creator_episodes.publish_status` and maps
 * `(publish_status, claim_status)` deterministically to R003 Read Contract v2 `effect_state`.
 */

export const EPISODE_PUBLISH_STATES = Object.freeze([
  'draft',
  'needs_ypp_fix',
  'ypp_approved_ready_to_render',
  'remediated_ready_to_rerender',
  'rendered_artifact_ready',
  'qa_recheck_pending',
  'qa_blocked_needs_fix',
  'qa_exhausted_escalated',
  'blocked_by_religious_guard',
  'evergreen_reserved',
  'youtube_upload_scheduled',
  'youtube_upload_not_public_verified',
  'published_youtube_verified',
  'failed',
  'cancelled',
]);

const VALID_STATE_SET = new Set(EPISODE_PUBLISH_STATES);

/**
 * Exhaustive allowed transition table for `creator_episodes.publish_status`.
 * Key invariants:
 *   - `published_youtube_verified` and `cancelled` are strictly terminal (zero outbound edges).
 *   - `blocked_by_religious_guard` CANNOT transition directly to upload or published without remediation.
 *   - `draft` / `needs_ypp_fix` CANNOT jump directly to `published_youtube_verified`.
 */
export const EPISODE_ALLOWED_TRANSITIONS = Object.freeze({
  draft: Object.freeze(['needs_ypp_fix', 'ypp_approved_ready_to_render', 'blocked_by_religious_guard', 'failed', 'cancelled']),
  needs_ypp_fix: Object.freeze(['ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'blocked_by_religious_guard', 'failed', 'cancelled']),
  ypp_approved_ready_to_render: Object.freeze([
    'rendered_artifact_ready',
    'qa_recheck_pending',
    'qa_blocked_needs_fix',
    'blocked_by_religious_guard',
    'evergreen_reserved',
    'youtube_upload_scheduled',
    'youtube_upload_not_public_verified',
    'published_youtube_verified',
    'failed',
    'cancelled',
  ]),
  remediated_ready_to_rerender: Object.freeze([
    'rendered_artifact_ready',
    'qa_recheck_pending',
    'qa_blocked_needs_fix',
    'qa_exhausted_escalated',
    'blocked_by_religious_guard',
    'youtube_upload_scheduled',
    'youtube_upload_not_public_verified',
    'published_youtube_verified',
    'failed',
    'cancelled',
  ]),
  rendered_artifact_ready: Object.freeze([
    'qa_recheck_pending',
    'qa_blocked_needs_fix',
    'blocked_by_religious_guard',
    'youtube_upload_scheduled',
    'youtube_upload_not_public_verified',
    'published_youtube_verified',
    'failed',
    'cancelled',
  ]),
  qa_recheck_pending: Object.freeze([
    'rendered_artifact_ready',
    'qa_blocked_needs_fix',
    'qa_exhausted_escalated',
    'remediated_ready_to_rerender',
    'youtube_upload_scheduled',
    'youtube_upload_not_public_verified',
    'published_youtube_verified',
    'failed',
    'cancelled',
  ]),
  qa_blocked_needs_fix: Object.freeze([
    'remediated_ready_to_rerender',
    'qa_recheck_pending',
    'qa_exhausted_escalated',
    'blocked_by_religious_guard',
    'failed',
    'cancelled',
  ]),
  qa_exhausted_escalated: Object.freeze(['remediated_ready_to_rerender', 'qa_recheck_pending', 'cancelled']),
  blocked_by_religious_guard: Object.freeze(['remediated_ready_to_rerender', 'cancelled']),
  evergreen_reserved: Object.freeze(['ypp_approved_ready_to_render', 'rendered_artifact_ready', 'cancelled']),
  youtube_upload_scheduled: Object.freeze(['published_youtube_verified', 'youtube_upload_not_public_verified', 'failed']),
  youtube_upload_not_public_verified: Object.freeze(['published_youtube_verified', 'youtube_upload_scheduled', 'failed']),
  published_youtube_verified: Object.freeze([]),
  failed: Object.freeze(['remediated_ready_to_rerender', 'ypp_approved_ready_to_render', 'cancelled']),
  cancelled: Object.freeze([]),
});

export function isKnownEpisodeState(state) {
  return VALID_STATE_SET.has(String(state || '').trim());
}

export function isValidEpisodeTransition(fromState, toState) {
  const from = String(fromState || '').trim();
  const to = String(toState || '').trim();
  if (!VALID_STATE_SET.has(from) || !VALID_STATE_SET.has(to)) return false;
  return (EPISODE_ALLOWED_TRANSITIONS[from] || []).includes(to);
}

export function assertValidEpisodeTransition(fromState, toState) {
  if (!isValidEpisodeTransition(fromState, toState)) {
    return {
      ok: false,
      code: 'INVALID_EPISODE_STATE_TRANSITION',
      from: String(fromState || ''),
      to: String(toState || ''),
    };
  }
  return { ok: true, from: String(fromState), to: String(toState) };
}

/**
 * Maps persisted `(publish_status, claim_status, hasVerifiedReceipt)` to canonical
 * R003 Read Contract v2 `effect_state` (enforcing G04 publish-label honesty).
 */
export function classifyEpisodeEffectState({
  publishStatus = '',
  claimStatus = '',
  hasVerifiedPublishReceipt = false,
} = {}) {
  const pub = String(publishStatus || '').trim();
  const claim = String(claimStatus || '').trim();
  if (claim === 'UPLOAD_ARMED') return 'publish_unknown';
  if (pub === 'published_youtube_verified') {
    return hasVerifiedPublishReceipt ? 'publish_confirmed' : 'publish_unknown';
  }
  if (pub === 'youtube_upload_scheduled' || pub === 'youtube_upload_not_public_verified') {
    return 'publish_pending';
  }
  if (pub === 'rendered_artifact_ready') return 'render_confirmed';
  if (pub === 'ypp_approved_ready_to_render' || pub === 'remediated_ready_to_rerender' || pub === 'qa_recheck_pending') {
    return 'render_pending';
  }
  if (pub === 'failed' || pub === 'qa_exhausted_escalated' || pub === 'blocked_by_religious_guard') {
    return 'failed';
  }
  return 'not_attempted';
}
