/**
 * P2Media Clean Architecture — Executive Meeting HTTP Route Controller & Facade
 * ==============================================================================
 */

import {
  cairoNow,
  constantTimeEq,
  ensureCreatorTables,
  isStrictFounderAuthorized,
  jsonResponse,
} from "../_creator-core.js";
import { COUNCIL_RECEIPT_UUID } from "../_omega-dual-intelligence.js";
import {
  parseValidSurahAyahRef,
  DOMINANT_COOLDOWN_STEMS,
  detectDominantTitleKeywordRepetition,
  detect14DayMeetingRepetition,
} from "../_domain/media/repetition-and-scripture-policy.js";
import { loadRecent14DayTopicsAndVerses } from "../_infrastructure/d1/repetition-repository.js";
import { parsePublicCouncilDecision } from "../_application/workday/council-decision-parser.js";
import {
  SHORTS_ONLY_POLICY,
  enforceShortsOnly2PerDayPolicy,
  describePinnedCouncilFailure,
  PUBLIC_COUNCIL_CHANNEL,
  PUBLIC_COUNCIL_SLOTS,
} from "../_domain/workday/council-policies.js";
import {
  resolveCouncilModelPolicy,
  isChannelRecentlySynced,
  recordMeetingCuriosityObservations,
  runIsolatedPublicCouncil,
  conveneChannelExecutiveMeeting,
} from "../_application/workday/convene-executive-meeting-use-case.js";

export {
  parseValidSurahAyahRef,
  DOMINANT_COOLDOWN_STEMS,
  detectDominantTitleKeywordRepetition,
  detect14DayMeetingRepetition,
  loadRecent14DayTopicsAndVerses,
  parsePublicCouncilDecision,
  SHORTS_ONLY_POLICY,
  enforceShortsOnly2PerDayPolicy,
  resolveCouncilModelPolicy,
  describePinnedCouncilFailure,
  isChannelRecentlySynced,
  recordMeetingCuriosityObservations,
  runIsolatedPublicCouncil,
  conveneChannelExecutiveMeeting,
};

export async function onRequest({ request, env }) {
  if (!await isStrictFounderAuthorized(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (!env?.DB) return jsonResponse(503, { detail: 'D1 database binding missing' });

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    const row = await env.DB.prepare('SELECT * FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(channelId).first().catch(() => null);
    if (!row) return jsonResponse(404, { ok: false, status: 'COUNCIL_RECORD_NOT_FOUND', channel_id: channelId });
    return jsonResponse(200, {
      id: row.id,
      channel_id: row.channel_id,
      meeting_date: row.meeting_date,
      meeting_slot: row.meeting_slot,
      model_used: row.model_used,
      decision: JSON.parse(row.decision_json || '{}'),
      outliers: JSON.parse(row.outliers_json || '[]'),
      created_at: row.created_at,
    });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const channelId = String(body.channel_id || 'zozo_crew');
    const slot = String(body.meeting_slot || 'manual_1click_council').slice(0, 40);
    if (['arena_public_council', 'arena_public_qa'].includes(slot)) {
      if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)
          || channelId !== 'tamanina_space' || body.notify_telegram || body.strict_hydrogen
          || Object.keys(body).some(key => !['channel_id','meeting_slot','notify_telegram','strict_hydrogen'].includes(key))) {
        return jsonResponse(403, { ok: false, status: 'ARENA_EXACT_WORKFLOW_BRIDGE_REQUIRED' });
      }
      const result = await runIsolatedPublicCouncil(env, { independentQa: slot === 'arena_public_qa' }).catch(() => ({ ok: false, status: 'ARENA_OUTCOME_UNVERIFIED' }));
      return jsonResponse(result.ok ? 201 : 409, result);
    }
    const notify = Boolean(body.notify_telegram);
    const directiveAr = String(body.directive_ar || '');
    const previousDayOutcomeAr = String(body.previous_day_outcome_ar || '');
    const strictHydrogen = body.strict_hydrogen === true;
    const hasRecovery = Object.hasOwn(body || {}, 'recovery_receipt_id');
    const recoveryReceiptId = hasRecovery && typeof body.recovery_receipt_id === 'string' ? body.recovery_receipt_id : null;
    if (hasRecovery && (!recoveryReceiptId || !COUNCIL_RECEIPT_UUID.test(recoveryReceiptId)
        || channelId !== PUBLIC_COUNCIL_CHANNEL || strictHydrogen || notify || directiveAr || previousDayOutcomeAr
        || body.replay_of_meeting_id || !PUBLIC_COUNCIL_SLOTS.has(slot)
        || Object.keys(body).some(key => !['channel_id', 'meeting_slot', 'strict_hydrogen', 'notify_telegram', 'recovery_receipt_id'].includes(key)))) {
      return jsonResponse(422, { ok: false, status: 'COUNCIL_RECOVERY_SCOPE_REJECTED', retryable: false });
    }
    const replayOfMeetingId = body.replay_of_meeting_id ? String(body.replay_of_meeting_id).trim().slice(0, 64) : null;
    const res = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: slot, notifyTelegram: notify, directiveAr, previousDayOutcomeAr, strictHydrogen, replayOfMeetingId, recoveryReceiptId });
    if (env.P2MEDIA_RUNTIME_ENV==='production' && !strictHydrogen && !hasRecovery && !body.replay_of_meeting_id
        && slot==='10:15_morning_briefing' && channelId===PUBLIC_COUNCIL_CHANNEL && res?.ok===false
        && !res.skipped && res.status!=='COUNCIL_ALREADY_SAVED') {
      const {alertCouncil}=await import('../_council-watch.js');
      const day=cairoNow().date;
      const claim=await env.DB.prepare("SELECT json_extract(response_json,'$.trace_id') trace FROM omega_idempotency_keys WHERE idempotency_key=?")
        .bind('council-public:'+channelId+':'+day).first().catch(()=>null);
      const alert=await alertCouncil(env,day,res.status,claim?.trace).catch(()=>null);
      res.alert_status=alert?.status||'UNVERIFIED';
    }
    if (
      res?.status === 'HYDROGEN_BUSY_RETRY' ||
      res?.status === 'AI_COUNCIL_UNAVAILABLE_NO_CURATED_REPEAT' ||
      res?.status === 'REPEATED_14D_TOPIC_OR_VERSE_REJECTED'
    ) {
      return jsonResponse(503, res);
    }
    if (res?.skipped === true || res?.status === 'COUNCIL_PROVIDER_GOVERNANCE_UNVERIFIED' || res?.status?.startsWith('COUNCIL_RECOVERY_')) return jsonResponse(409, res);
    if (res?.ok === false) return jsonResponse(503, res);
    return jsonResponse(201, res);
  }

  return jsonResponse(405, { detail: 'Method not allowed' });
}

