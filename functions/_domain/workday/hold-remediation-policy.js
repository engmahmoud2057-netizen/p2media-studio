/**
 * P2Media Clean Architecture — Autonomous Hold-Remediation Pure Policies (Domain)
 * ===============================================================================
 * Zero-I/O domain rules governing bounded autonomous recovery whenever a workday
 * slot or studio draft is held (`HOLD_FOR_PRODUCTION_RELEASE` / `HARD_HOLD`) by
 * Layla (AGT-11 #14) or Hajar (AGT-07).
 *
 * Core Invariants:
 *   1. NEVER bypass or mutate the rejected/held revision (R1 stays permanently HELD).
 *   2. Trigger a NEW distinct remediation revision (R1-rem-1, R1-rem-2) that must
 *      pass fresh structured verification before Studio release.
 *   3. Strictly bounded (max 2 rounds) with zero-progress duplicate-reason stop guard.
 *   4. NEVER auto-remediate executive day holds, billing/kill-switch blocks, or
 *      context-capacity overflow holds.
 */

export const MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS = 2;

export const NON_REMEDIABLE_HOLD_CODES = Object.freeze(new Set([
  'HOLD_DAY',
  'HELD_BY_EXECUTIVE',
  'BILLING_BLOCKED',
  'PROVIDER_HTTP_402',
  'DEEPSEEK_PAID_ROUTE_BLOCKED',
  'KILL_SWITCH_ACTIVE',
  'REVIEW_CONTEXT_CAPACITY_EXCEEDED',
  'BINDING_INSTRUCTIONS_EXCEED_PROVIDER_LIMIT',
  'STUDIO_COMMIT_NOT_AUTHORIZED',
  'CROSS_CHANNEL_CONTAMINATION_BLOCKED',
]));

const NON_REMEDIABLE_TEXT_RE = /\b(?:HOLD_DAY|REVIEW_CONTEXT_CAPACITY_EXCEEDED|BINDING_INSTRUCTIONS_EXCEED_PROVIDER_LIMIT|BILLING_BLOCKED|DEEPSEEK_PAID_ROUTE_BLOCKED)\b/i;

export function normalizeHoldReasonFingerprint({
  slot = 'primary',
  reasonCode = '',
  reasonAr = '',
  decidedBy = '',
  blockingOrdinal = null,
} = {}) {
  const cleanSlot = String(slot || 'primary').trim().toLowerCase();
  const cleanCode = String(reasonCode || 'HOLD_FOR_PRODUCTION_RELEASE').trim().toUpperCase();
  const cleanActor = String(decidedBy || 'UNKNOWN').trim().toUpperCase();
  const cleanOrd = Number.isInteger(blockingOrdinal) && blockingOrdinal > 0 ? String(blockingOrdinal) : '0';
  const cleanReason = String(reasonAr || '')
    .normalize('NFD')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 220);
  return `${cleanSlot}|${cleanCode}|${cleanActor}|${cleanOrd}|${cleanReason}`;
}

export function evaluateHoldRemediationEligibility({
  slotHold,
  priorRecord = null,
  operatingMode = 'LIVE_ADAPTIVE',
  killSwitchActive = false,
  autoPilotEnabled = true,
  maxRounds = MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS,
  nowMs = Date.now(),
  staleInProgressMs = 15 * 60 * 1000,
} = {}) {
  if (killSwitchActive || !autoPilotEnabled || String(operatingMode || '') !== 'LIVE_ADAPTIVE') {
    return {
      eligible: false,
      stop_code: 'RUNTIME_CONTROLS_BLOCKED',
      escalate: false,
      rounds_attempted: Number(priorRecord?.rounds || 0),
    };
  }
  const slot = String(slotHold?.slot || '').trim().toLowerCase();
  if (!['primary', 'secondary'].includes(slot)) {
    return {
      eligible: false,
      stop_code: 'INVALID_HOLD_SLOT',
      escalate: false,
      rounds_attempted: Number(priorRecord?.rounds || 0),
    };
  }

  const rawCode = String(slotHold?.reason_code || slotHold?.code || slotHold?.status || 'HOLD_FOR_PRODUCTION_RELEASE').trim().toUpperCase();
  const reasonAr = String(slotHold?.reason_ar || (Array.isArray(slotHold?.notes) ? slotHold.notes.join(' | ') : '') || '').trim();
  const notesBlob = [rawCode, reasonAr, ...(Array.isArray(slotHold?.notes) ? slotHold.notes : [])].join(' ');
  const priorRounds = Number(priorRecord?.rounds || 0);

  if (NON_REMEDIABLE_HOLD_CODES.has(rawCode) || NON_REMEDIABLE_TEXT_RE.test(notesBlob)) {
    return {
      eligible: false,
      stop_code: 'NON_REMEDIABLE_POLICY_HOLD',
      blocked_code: rawCode,
      escalate: rawCode !== 'HOLD_DAY' && rawCode !== 'HELD_BY_EXECUTIVE',
      rounds_attempted: priorRounds,
    };
  }

  if (priorRecord?.status === 'RESOLVED_AND_RELEASED') {
    return {
      eligible: false,
      stop_code: 'ALREADY_REMEDIATED',
      escalate: false,
      rounds_attempted: priorRounds,
    };
  }

  if (priorRecord?.status === 'IN_PROGRESS') {
    const startedMs = Date.parse(String(priorRecord?.updated_at || priorRecord?.started_at || ''));
    const isFresh = Number.isFinite(startedMs) && (nowMs - startedMs) < staleInProgressMs;
    if (isFresh) {
      return {
        eligible: false,
        stop_code: 'REMEDIATION_IN_PROGRESS',
        escalate: false,
        rounds_attempted: priorRounds,
      };
    }
  }

  const decidedBy = String(slotHold?.decided_by || 'AGT-11').trim();
  const blockingOrdinal = Number.isInteger(slotHold?.blocking_ordinal) ? slotHold.blocking_ordinal : null;
  const fingerprint = normalizeHoldReasonFingerprint({
    slot,
    reasonCode: rawCode,
    reasonAr,
    decidedBy,
    blockingOrdinal,
  });

  if (priorRounds >= 1 && priorRecord?.last_reason_fingerprint && priorRecord.last_reason_fingerprint === fingerprint) {
    return {
      eligible: false,
      stop_code: 'HOLD_REMEDIATION_ZERO_PROGRESS',
      escalate: true,
      rounds_attempted: priorRounds,
      reason_fingerprint: fingerprint,
    };
  }

  const boundedMax = Math.max(1, Math.min(3, Number(maxRounds || MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS)));
  if (priorRounds >= boundedMax) {
    return {
      eligible: false,
      stop_code: 'HOLD_REMEDIATION_EXHAUSTED',
      escalate: true,
      rounds_attempted: priorRounds,
      reason_fingerprint: fingerprint,
    };
  }

  const nextRound = priorRounds + 1;
  const heldWorkdayId = String(slotHold?.workday_id || '').trim() || null;
  const baseRevision = String(slotHold?.revision || (heldWorkdayId ? `${heldWorkdayId}-rev1` : `${slot}-rev1`)).trim();

  return {
    eligible: true,
    slot,
    next_round: nextRound,
    max_rounds: boundedMax,
    reason_fingerprint: fingerprint,
    held_workday_id: heldWorkdayId,
    held_revision: baseRevision,
    remediation_revision: `${baseRevision}-rem-${nextRound}`,
    decided_by: decidedBy,
    blocking_ordinal: blockingOrdinal,
    reason_code: rawCode,
    reason_ar: reasonAr || 'توقّف تحرير الخانة لعدم استيفاء شروط البوابة التحريرية أو الشرعية.',
  };
}

export function buildAutonomousHoldRemediationDirectiveAr({
  channelId = 'tamanina_space',
  workdayDate = '',
  slot = 'primary',
  eligibility,
} = {}) {
  const actorLabel = eligibility?.decided_by || 'AGT-11';
  const ordLabel = eligibility?.blocking_ordinal ? ` (مهمة #${eligibility.blocking_ordinal})` : '';
  const heldRev = eligibility?.held_revision || 'rev1';
  const nextRev = eligibility?.remediation_revision || `${heldRev}-rem-1`;
  const round = Number(eligibility?.next_round || 1);
  const maxRounds = Number(eligibility?.max_rounds || MAX_AUTONOMOUS_HOLD_REMEDIATION_ROUNDS);

  return [
    `[إعادة انعقاد تصحيحي ذاتي — جولة ${round}/${maxRounds} | القناة: ${channelId} | التاريخ: ${workdayDate || 'اليوم'} | الخانة: ${slot}]`,
    `• النسخة الموقوفة (تبقى موقوفة في سجل التدقيق ولا تُمرَّر للاستوديو): ${heldRev}`,
    `• النسخة التصحيحية الجديدة المطلوبة: ${nextRev} (resolves_revision=${heldRev})`,
    `• جهة الإيقاف: ${actorLabel}${ordLabel} | الرمز: ${eligibility?.reason_code || 'HOLD_FOR_PRODUCTION_RELEASE'}`,
    `• سبب الإيقاف الحرفي المطلوب معالجته بالكامل: ${eligibility?.reason_ar || 'غير محدد'}`,
    `• التفويض الإلزامي للمجلس والفريق: أصلِحوا كل أسباب الرفض المذكورة بالكامل أو استبدلوا زاوية هذه الخانة فقط بفكرة جديدة مطابقة تماماً، مع الحفاظ على كل التحذيرات الملزمة النشطة (مثل تحذيرات سلمى #2 وقرارات كريم #9)، ثم أصدِروا مراجعة جديدة مهيكلة ومعتمدة من ليلى (AGT-11) وهاجر (AGT-07) قبل أي رندر أو نشر. ممنوع تجاوز بوابات الجودة أو الشرع.`,
  ].join('\n');
}
