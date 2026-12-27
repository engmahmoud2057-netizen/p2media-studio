/**
 * P2Media Clean Architecture — Executive Council Pure Policies (Domain)
 * ======================================================================
 * 100% pure zero-I/O council scheduling, Shorts-only policy, and failure descriptors.
 */

export const SHORTS_ONLY_POLICY = Object.freeze({
  strategy_mode: 'shorts_only_2_per_day',
  daily_target_shorts: 2,
  scenes_per_short: 5,
  target_duration_sec: 22,
  publish_slots_cairo: ['18:00', '21:00'],
  free_quota_envelope: {
    hf_zerogpu_video_sec_per_day: 206,
    hf_zerogpu_daily_free_sec: 300,
    hf_zerogpu_audio_sec: 0,
    gemini_38_tts_lines_per_day: 10,
    gemini_38_tts_daily_free_lines: 20,
    cf_flux_neurons_per_day: 1096,
    cf_flux_daily_safe_ceiling: 9000,
    paid_usd: 0.0,
  },
});

export function enforceShortsOnly2PerDayPolicy(decision = {}, { allowLongOverride = false } = {}) {
  const out = { ...(decision || {}) };
  // Institutional Decision Sovereignty: if the autonomous council explicitly chose a sovereign
  // episode count (including 0!), publish action (PUBLISH|POSTPONE|CANCEL|RESCHEDULE), or schedule,
  // honor the council's decision instead of overwriting it with a hardcoded quota.
  const hasSovereignCount = Boolean(out.sovereign_override)
    || (Number.isInteger(out.autonomous_episode_count) && out.autonomous_episode_count >= 0 && out.autonomous_episode_count <= 4);
  const resolvedTarget = hasSovereignCount
    ? (Number.isInteger(out.autonomous_episode_count) ? out.autonomous_episode_count : Number(out.daily_target_shorts ?? 0))
    : SHORTS_ONLY_POLICY.daily_target_shorts;
  const sovereignAction = ['PUBLISH', 'POSTPONE', 'CANCEL', 'RESCHEDULE'].includes(String(out.publish_action || '').toUpperCase())
    ? String(out.publish_action).toUpperCase()
    : (resolvedTarget === 0 ? 'POSTPONE' : 'PUBLISH');
  out.strategy_mode = allowLongOverride
    ? (out.strategy_mode || 'mixed_override')
    : (hasSovereignCount ? (out.strategy_mode || 'autonomous_council_sovereign') : SHORTS_ONLY_POLICY.strategy_mode);
  out.daily_target_shorts = Math.max(0, Math.min(4, resolvedTarget));
  out.publish_action = sovereignAction;
  out.scenes_per_short = SHORTS_ONLY_POLICY.scenes_per_short;
  out.publish_slots_cairo = (Array.isArray(out.publish_slots_cairo) && out.publish_slots_cairo.length > 0 && hasSovereignCount)
    ? [...out.publish_slots_cairo]
    : (out.daily_target_shorts === 0 ? [] : [...SHORTS_ONLY_POLICY.publish_slots_cairo].slice(0, Math.max(1, out.daily_target_shorts)));

  const normalizeSlot = (slot, fallbackDuration = 22) => {
    if (!slot || typeof slot !== 'object') return slot;
    const normalized = { ...slot };
    if (!allowLongOverride) {
      normalized.format = 'short';
      normalized.scenes_count = SHORTS_ONLY_POLICY.scenes_per_short;
      const dur = Number(normalized.target_duration_sec || fallbackDuration);
      normalized.target_duration_sec = Math.max(18, Math.min(26, Number.isFinite(dur) ? dur : fallbackDuration));
    }
    if (normalized.visual_engine === 'real_video_broll') {
      normalized.visual_engine = 'cinematic_ai_scenes';
    }
    if (!normalized.dialect) normalized.dialect = 'egyptian';
    return normalized;
  };

  if (out.today_primary_slot) out.today_primary_slot = normalizeSlot(out.today_primary_slot, 22);
  if (out.today_secondary_slot) out.today_secondary_slot = normalizeSlot(out.today_secondary_slot, 24);
  if (Array.isArray(out.autonomous_decisions_4) && !allowLongOverride) {
    out.autonomous_decisions_4 = out.autonomous_decisions_4.map((d) => ({
      ...d,
      format: 'short',
      scenes_count: SHORTS_ONLY_POLICY.scenes_per_short,
    }));
  }
  if (Array.isArray(out.outlier_ideas) && !allowLongOverride) {
    out.outlier_ideas = out.outlier_ideas.map((o) => ({
      ...o,
      format: 'short',
      target_duration_sec: Math.max(18, Math.min(26, Number(o.target_duration_sec || 22))),
    }));
  }
  return out;
}


export function describePinnedCouncilFailure({ qualifiedDual, reply, failure }) {
  const providerStatus = failure?.status;
  const busy = !qualifiedDual && providerStatus === 503;
  return {
    ok: false,
    retryable: busy,
    status: qualifiedDual ? 'COUNCIL_QUALIFIED_ROUTE_UNAVAILABLE'
      : busy ? 'HYDROGEN_BUSY_RETRY' : 'COUNCIL_PROVIDER_RESULT_REJECTED',
    provider_http_status: providerStatus ?? null,
    provider_error_code: failure?.error_code || (reply ? 'COUNCIL_INVALID_OR_UNVERIFIED_REPLY' : 'COUNCIL_MODEL_UNAVAILABLE'),
    retry_after: busy ? failure.retry_after ?? null : null,
  };
}

export const MORNING_COUNCIL_SLOTS = ['09:00_morning_briefing', '10:15_morning_briefing'];

export const HOLD_FOR_PRODUCTION_RELEASE = 'HOLD_FOR_PRODUCTION_RELEASE';
export const PUBLIC_COUNCIL_CHANNEL = 'tamanina_space';
export const PUBLIC_COUNCIL_SLOTS = new Set([
  ...MORNING_COUNCIL_SLOTS,
  '09:00_daily_council',
  'manual_1click_council',
  'telegram_founder_request',
  'autonomous_hold_remediation',
]);

