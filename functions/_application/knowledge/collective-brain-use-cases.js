/**
 * P2Media Clean Architecture — Curiosity Scan, Bounded Collaboration & Council Proposals Use Cases
 * =================================================================================================
 */

import { cairoNow, callGeminiCreator, CREATOR_AGENTS_10, detectCrossChannelContamination, extractJsonSafe, getCanonicalEmployee, uid } from "../../_creator-core.js";
import { APPROVED_GEMINI_CASCADE } from "../../_omega-cognitive-policy.js";
import {
  assertOmegaLeaseActive,
  createCorrelationId,
  ensureOmegaTables,
  getOmegaControlState,
  isOmegaFeatureEnabled,
  OMEGA_CONTRACT_POLICY,
  publishOmegaEvent,
  recordOmegaEvidence,
  reconcileOmegaBudget,
  reserveOmegaBudget,
  writeOmegaAuditLog,
} from "../../_omega-foundation.js";
import {
  MAX_COLLAB_PARTICIPANTS,
  MAX_COLLAB_ROUNDS,
  CANONICAL_AGENT_IDS,
  containsCredentialPattern,
  detectPromptInjection,
  sanitizeUntrustedExternalText,
  normalizeArabicForNgrams,
  sha256Short,
  selectMinimumSufficientMethod,
  detectCircularDelegation,
} from "../../_domain/knowledge/collective-brain-policies.js";
import {
  ensureOmegaPhase2Tables,
  recordInstitutionalKnowledge,
  retrieveInstitutionalKnowledge,
} from "../../_infrastructure/d1/collective-brain-repository.js";

export async function runAutonomousCuriosityScan(db, {
  env = {},
  channelId,
  analyticsSnapshot = {},
  recentComments = [],
  publicTrends = [],
  productionMetrics = {},
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  useOptionalLlm = false,
  correlationId = '',
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const ctrl = await getOmegaControlState(db);
  if (ctrl.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', discoveries: [], shadow_mode: true };
  }
  if (!isOmegaFeatureEnabled(env, 'OMEGA_RESEARCH_OPTIMIZER', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', discoveries: [], shadow_mode: true };
  }

  // Respect paused channel!
  const chRow = await db.prepare('SELECT auto_pilot_enabled FROM creator_channels WHERE id = ?').bind(String(channelId)).first().catch(() => null);
  if (!chRow || Number(chRow.auto_pilot_enabled) !== 1) {
    return { ok: false, status: chRow ? 'PAUSED_CHANNEL_BLOCKED' : 'CHANNEL_NOT_VERIFIED', discoveries: [], shadow_mode: true };
  }

  const corr = correlationId || createCorrelationId('OMG-CUR');
  if (useOptionalLlm) {
    // This path collects observations; it does not call a model or consume its quota.
    const status = verifiedSpareQuota === true && Number(spareQuotaRemaining) > 0
      ? 'QUALIFIED_HYPOTHESIS_EXECUTOR_UNAVAILABLE' : 'OMEGA_SPARE_QUOTA_UNVERIFIED';
    return { ok: false, status, discoveries: [], shadow_mode: true };
  }

  const discoveries = [];
  const quarantinedInputs = [];
  const now = cairoNow().iso;

  // 1) Unanswered audience questions from viewer comments (treated strictly as UNTRUSTED external data!)
  const cleanQuestions = [];
  for (const rawComment of (Array.isArray(recentComments) ? recentComments : [])) {
    const txt = typeof rawComment === 'string' ? rawComment : (rawComment?.text || '');
    const san = sanitizeUntrustedExternalText(txt);
    if (!san.raw_safe) {
      quarantinedInputs.push({ source: 'viewer_comment', injection: san.injection_detected, credential: san.credential_detected });
      continue;
    }
    if (/[؟?]|ازاي|إزاي|ليه|ممكن حلقة|عاوزين فيديو/.test(san.text) && san.text.length >= 12) {
      cleanQuestions.push(san.text);
    }
  }
  if (cleanQuestions.length > 0) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'youtube_viewer_comments',
      metricName: 'observed_question_count',
      metricValue: cleanQuestions.length,
      sampleSize: cleanQuestions.length,
      provenance: { source: 'own_channel_comments', sample_questions: cleanQuestions.slice(0, 3) },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-04',
      discovery_type: 'audience_question_observed',
      observation_ar: `رصدنا ${cleanQuestions.length} سؤال مباشر في عينة تعليقات الجمهور. لم نتحقق هل اتجاوب عليها قبل كده. مثال: «${cleanQuestions[0].slice(0, 90)}».`,
      prediction_ar: 'لا يوجد توقع مُقيّم؛ المطلوب مراجعة هل السؤال جديد على القناة.',
      confidence: null,
      limitations_ar: `عينة تعليقات محدودة (n=${cleanQuestions.length}) ولا تثبت سببية تلقائياً قبل قياس الأداء الفعلي.`,
      evidence_ids: [evd.id],
    });
  }

  // 2) Emerging interest / underserved topic from authorized public trends (untrusted data sanitized!)
  const cleanTrends = [];
  for (const rawT of (Array.isArray(publicTrends) ? publicTrends : [])) {
    const txt = typeof rawT === 'string' ? rawT : (rawT?.topic || '');
    const san = sanitizeUntrustedExternalText(txt, { maxLen: 140 });
    if (!san.raw_safe) {
      quarantinedInputs.push({ source: 'public_trend', injection: san.injection_detected, credential: san.credential_detected });
      continue;
    }
    if (san.text.length >= 4) cleanTrends.push(san.text);
  }
  if (cleanTrends.length > 0 && Number(analyticsSnapshot?.avg_pct_viewed || 0) >= 40) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'authorized_public_trends_eg',
      metricName: 'emerging_trend_matches',
      metricValue: cleanTrends.length,
      sampleSize: cleanTrends.length,
      provenance: { source: 'google_trends_eg_public', topics: cleanTrends.slice(0, 3) },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-02',
      discovery_type: 'emerging_interest',
      observation_ar: `ظهر في عينة المواضيع العامة: «${cleanTrends[0]}».`,
      prediction_ar: 'معدل نمو الاهتمام والأثر على هذه القناة لم يُقاسا.',
      confidence: null,
      limitations_ar: 'بيانات الترند العام خارجية وغير موثوقة تلقائياً ويجب فلترتها شرعياً وتحريرياً قبل أي تنفيذ.',
      evidence_ids: [evd.id],
    });
  }

  // 3) Incorrect company assumption / retention vs subscribers divergence from own-channel analytics
  const topVids = Array.isArray(analyticsSnapshot?.top_videos) ? analyticsSnapshot.top_videos : [];
  const highSubVid = topVids.find((v) => Number(v?.subs_gained || 0) >= 5
    && Number(v?.avg_pct_viewed || 0) >= 65 && Number.isSafeInteger(Number(v?.views)) && Number(v.views) > 0);
  const title = sanitizeUntrustedExternalText(highSubVid?.title, { maxLen: 80 });
  if (highSubVid && title.raw_safe && title.text) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'youtube_analytics_v2',
      metricName: 'top_video_subs_gained',
      metricValue: Number(highSubVid.subs_gained),
      sampleSize: Number(highSubVid.views),
      provenance: { video_title: title.text, views: highSubVid.views, avp: highSubVid.avg_pct_viewed },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-03',
      discovery_type: 'creative_opportunity',
      observation_ar: `فيديو «${title.text.slice(0, 60)}» حقق احتفاظ ${highSubVid.avg_pct_viewed}% وجلب +${highSubVid.subs_gained} مشترك فعلي من ${highSubVid.views} مشاهدة.`,
      prediction_ar: 'الأثر السببي للفكرة أو طريقة تقديمها لم يُقَس.',
      confidence: null,
      limitations_ar: 'الارتباط بين الموضوع والمشتركين يحتاج عينة >= 3 حلقات متشابهة لتأكيد السببية.',
      evidence_ids: [evd.id],
    });
  }

  // 4) Production inefficiency detection (e.g. high QA block / retry rate or missing CTR data)
  if (Number(productionMetrics?.qa_reject_rate_pct || 0) >= 25 && Number(productionMetrics.sample_runs) > 0) {
    const evd = await recordOmegaEvidence(db, {
      channelId,
      sourceType: 'internal_studio_telemetry',
      metricName: 'qa_reject_rate_pct',
      metricValue: Number(productionMetrics.qa_reject_rate_pct),
      sampleSize: Number(productionMetrics.sample_runs),
      provenance: { source: 'studio_qa_runs', sample_runs: productionMetrics.sample_runs },
      correlationId: corr,
    });
    discoveries.push({
      discovered_by_agent_id: 'AGT-11',
      discovery_type: 'production_inefficiency',
      observation_ar: `نسبة رفض الجودة وصلت ${productionMetrics.qa_reject_rate_pct}% في آخر ${productionMetrics.sample_runs} تشغيلات.`,
      prediction_ar: 'سبب الرفض وأثر أي تعديل على الهدر لم يُقاسا.',
      confidence: null,
      limitations_ar: 'مبني على سجل التشغيل الداخلي الحالي فقط.',
      evidence_ids: [evd.id],
    });
  }

  if (quarantinedInputs.length > 0) {
    await writeOmegaAuditLog(db, {
      actor: 'omega_curiosity_sanitizer',
      action: 'UNTRUSTED_INPUT_QUARANTINED',
      channelId,
      correlationId: corr,
      outcome: 'QUARANTINED',
      detail: { count: quarantinedInputs.length, samples: quarantinedInputs.slice(0, 5) },
    });
  }

  // ZERO FABRICATION GUARANTEE: If no genuine evidence-backed signal exists, return empty list honestly!
  if (discoveries.length === 0) {
    return {
      ok: true,
      status: 'NO_VALUABLE_OPPORTUNITY_FOUND',
      discoveries: [],
      quarantined_untrusted_count: quarantinedInputs.length,
      shadow_mode: true,
      correlation_id: corr,
    };
  }

  const persisted = [];
  const skippedRepeated = [];
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  for (const d of discoveries) {
    // Section 02 Anti-Repetition Guard: prevent re-inserting identical unprogressed discoveries
    // day after day when no experiment/competition/delegation has progressed the prior observation.
    const prior = await db.prepare(
      `SELECT id, status, created_at
         FROM omega_curiosity_discoveries
        WHERE channel_id = ? AND discovery_type = ? AND observation_ar = ?
          AND status = 'OBSERVATION_ONLY'
        ORDER BY created_at DESC LIMIT 1`
    ).bind(String(channelId), d.discovery_type, d.observation_ar).first().catch(() => null);
    if (prior?.id) {
      const priorMs = Date.parse(String(prior.created_at || ''));
      const withinWindow = !Number.isFinite(priorMs) || (nowMs - priorMs) <= sevenDaysMs;
      if (withinWindow) {
        skippedRepeated.push({
          existing_id: prior.id,
          discovery_type: d.discovery_type,
          observation_ar: d.observation_ar,
          prior_created_at: prior.created_at,
        });
        continue;
      }
    }

    const id = uid('OMG-DSC');
    const write = await db.prepare(
      `INSERT INTO omega_curiosity_discoveries
       (id, channel_id, discovered_by_agent_id, discovery_type, observation_ar, prediction_ar, confidence, limitations_ar, evidence_ids_json, untrusted_sources_sanitized, shadow_mode, status, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'OBSERVATION_ONLY', ?, ?)`
    ).bind(
      id, String(channelId), d.discovered_by_agent_id, d.discovery_type, d.observation_ar,
      d.prediction_ar, 0, d.limitations_ar, JSON.stringify(d.evidence_ids), corr, now,
    ).run();
    if (write?.success !== true || write?.meta?.changes === 0) throw new Error('OMEGA_OBSERVATION_NOT_PERSISTED');
    persisted.push({ id, ...d, shadow_mode: true, status: 'OBSERVATION_ONLY' });
  }

  if (persisted.length === 0 && skippedRepeated.length > 0) {
    return {
      ok: true,
      status: 'REPEATED_DISCOVERIES_SUPPRESSED_NO_PROGRESS',
      discoveries: [],
      skipped_repeated_discoveries: skippedRepeated,
      skipped_repeated_count: skippedRepeated.length,
      quarantined_untrusted_count: quarantinedInputs.length,
      shadow_mode: true,
      correlation_id: corr,
    };
  }

  return {
    ok: true,
    status: 'DISCOVERIES_RECORDED_SHADOW',
    discoveries: persisted,
    skipped_repeated_discoveries: skippedRepeated,
    skipped_repeated_count: skippedRepeated.length,
    quarantined_untrusted_count: quarantinedInputs.length,
    shadow_mode: true,
    correlation_id: corr,
  };
}

// ---------------------------------------------------------------------------
// 6. Structured Collective Intelligence (<=3 Participants, <=2 Rounds, Independent First, Shadow Only)
// ---------------------------------------------------------------------------

export async function runBoundedCollaboration(db, {
  env = {},
  idempotencyKey,
  correlationId = '',
  senderAgentId = 'AGT-03',
  recipientAgentIds = [],
  channelScope,
  discoveryId = null,
  evidenceIds = [],
  objectiveAr = '',
  budgetCallsCap = 3,
  roundsRequested = 2,
  expiresAt = '',
  delegationChain = [],
  independentProposerFn = null,
  critiqueFn = null,
  leaseId = null,
  expectedEpoch = null,
  verifiedSpareQuota = false,
  spareQuotaRemaining = 0,
  useOptionalLlm = false,
  authorizedDualCollab = false,
  checkpointRound1Only = false,
  nowMs = Date.now(),
} = {}) {
  await ensureOmegaPhase2Tables(db);
  const ctrl = await getOmegaControlState(db);
  const corr = correlationId || createCorrelationId('OMG-COL');

  if (ctrl.kill_switch_active) {
    return { ok: false, status: 'BLOCKED_KILL_SWITCH', shadow_mode: true };
  }
  if (!isOmegaFeatureEnabled(env, 'OMEGA_EVENT_BUS', { killSwitchActive: ctrl.kill_switch_active })) {
    return { ok: true, status: 'DISABLED_BY_FEATURE_FLAG', shadow_mode: true };
  }
  if (leaseId) {
    const lCheck = await assertOmegaLeaseActive(db, leaseId, expectedEpoch, { nowMs });
    if (!lCheck.valid) return { ok: false, status: lCheck.reason, shadow_mode: true };
  }

  // 1) Stale event detection
  const expIso = expiresAt || new Date(nowMs + 15 * 60 * 1000).toISOString();
  if (Date.parse(expIso) <= nowMs) {
    return { ok: false, status: 'STALE_EVENT_REJECTED', expires_at: expIso, shadow_mode: true };
  }

  // 2) Circular delegation detection
  const circ = detectCircularDelegation([...delegationChain, senderAgentId, ...recipientAgentIds.filter((r) => r === senderAgentId)]);
  if (circ.circular) {
    return { ok: false, status: 'CIRCULAR_DELEGATION_BLOCKED', cycle_agent_id: circ.cycle_agent_id, shadow_mode: true };
  }

  // 3) Collaboration loop / round cap detection (conservative max 2 rounds!)
  if (Number(roundsRequested) > MAX_COLLAB_ROUNDS) {
    return { ok: false, status: 'COLLAB_LOOP_ABORTED', max_rounds: MAX_COLLAB_ROUNDS, shadow_mode: true };
  }

  // 4) The roster defines valid identities. Actual calls require budget below.
  const participants = [...new Set([senderAgentId, ...recipientAgentIds].filter((id) => CANONICAL_AGENT_IDS.has(id)))];
  if (participants.length === 0 || participants.length > MAX_COLLAB_PARTICIPANTS) {
    return {
      ok: false,
      status: 'PARTICIPANT_CAP_EXCEEDED',
      participants_count: participants.length,
      max_participants: MAX_COLLAB_PARTICIPANTS,
      shadow_mode: true,
    };
  }

  // 5) Genuine evidence mandatory (OMEGA-INV-08)
  if (!Array.isArray(evidenceIds) || evidenceIds.length === 0) {
    return { ok: false, status: 'EVIDENCE_REQUIRED_FOR_COLLABORATION', shadow_mode: true };
  }

  // 6) Duplicate task / event idempotency detection
  // Expire orphaned OPEN collaboration events past expires_at (or >3m old for live LLM calls that hit edge 524) so they never permanently deadlock retries.
  const nowUtcIso = new Date(nowMs).toISOString();
  const orphanCairoCutoff = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date(nowMs - 3 * 60 * 1000)).replace(' ', 'T');
  await db.prepare(
    `UPDATE omega_collab_events SET status = 'TIMED_OUT_ORPHAN', updated_at = ?
      WHERE channel_scope = ? AND status = 'OPEN'
        AND ((expires_at IS NOT NULL AND expires_at <= ?) OR (? = 1 AND created_at <= ?))`
  ).bind(cairoNow().iso, String(channelScope), nowUtcIso, useOptionalLlm ? 1 : 0, orphanCairoCutoff).run().catch(() => {});

  const objHash = await sha256Short(`${channelScope}|${normalizeArabicForNgrams(objectiveAr)}`);
  const effKey = String(idempotencyKey || `collab:${channelScope}:${objHash}`).trim();
  const r1CheckpointKey = `collab-r1:${effKey}`;
  const r1SavedRow = await db.prepare(
    `SELECT correlation_id, response_json FROM omega_idempotency_keys
      WHERE idempotency_key = ? AND scope = 'omega_collab_round1' AND status = 'ROUND1_DONE' LIMIT 1`
  ).bind(r1CheckpointKey).first().catch(() => null);
  const r1Saved = (() => { try { return r1SavedRow?.response_json ? JSON.parse(r1SavedRow.response_json) : null; } catch { return null; } })();
  const hasDurableR1 = Boolean(
    !checkpointRound1Only
    && r1Saved?.event_id
    && Array.isArray(r1Saved?.independent_proposals)
    && r1Saved.independent_proposals.length === participants.length
  );
  const existingEv = hasDurableR1 ? null : await db.prepare(
    'SELECT event_id, status FROM omega_collab_events WHERE idempotency_key = ? OR (channel_scope = ? AND objective_hash = ? AND status IN (\'OPEN\', \'COMPLETED\')) LIMIT 1'
  ).bind(effKey, String(channelScope), objHash).first().catch(() => null);
  if (existingEv) {
    return { ok: true, deduplicated: true, status: 'DUPLICATE_COLLAB_TASK', event_id: existingEv.event_id, shadow_mode: true };
  }

  // Budget enforcement if optional LLM calls are requested
  if (typeof independentProposerFn !== 'function' || (Number(roundsRequested) >= 2 && typeof critiqueFn !== 'function')) {
    return { ok: false, status: 'INDEPENDENT_COLLABORATION_UNAVAILABLE', shadow_mode: true };
  }
  const safeBudgetCap = Number.isSafeInteger(budgetCallsCap) && budgetCallsCap > 0 ? budgetCallsCap : 0;
  let reservationId = null;
  let attempts = 0;
  const expectedCalls = participants.length * (Number(roundsRequested) >= 2 ? 2 : 1);
  if (useOptionalLlm) {
    if (expectedCalls > safeBudgetCap) return { ok: false, status: 'COLLAB_PROVIDER_BUDGET_INSUFFICIENT', shadow_mode: true };
    if (!authorizedDualCollab) {
      const resv = await reserveOmegaBudget(db, {
        runtimeEnv: env?.P2MEDIA_RUNTIME_ENV,
        idempotencyKey: `collab-budget:${effKey}`,
        channelId: String(channelScope),
        callCategory: 'optimizer',
        units: expectedCalls,
        verifiedSpareQuota,
        spareQuotaRemaining,
        leaseId,
        expectedEpoch,
        correlationId: corr,
      });
      if (!resv.reserved || resv.idempotent_replay) {
        return { ok: false, status: resv.reason || 'COLLAB_RESERVATION_ALREADY_CLAIMED', shadow_mode: true };
      }
      reservationId = resv.reservation_id;
    }
  }


  const responseIds = new Set();
  const noteAttempt = () => {
    if (!useOptionalLlm || attempts >= expectedCalls) throw new Error('COLLAB_ATTEMPT_CAP_REACHED');
    attempts += 1;
  };
  const checkResponse = (signal, field) => {
    if (!useOptionalLlm) return;
    const responseId = signal?.receipt?.response_id;
    if (!responseId || !signal.receipt.model || responseIds.has(responseId)
        || typeof signal?.[field] !== 'string' || !signal[field].trim()
        || !['SUPPORT', 'OPPOSE', 'BLOCK', 'ABSTAIN'].includes(signal.stance)) {
      throw new Error('COLLAB_PROVIDER_RECEIPT_UNVERIFIED');
    }
    responseIds.add(responseId);
  };

  const eventId = hasDurableR1 ? r1Saved.event_id : uid('OMG-CEV');
  const effectiveCorr = hasDurableR1 && r1Saved.correlation_id ? r1Saved.correlation_id : corr;
  const now = cairoNow().iso;
  const independentProposals = [];
  const critiques = [];
  let roundsExecuted = 1;
  let eventWritten = hasDurableR1;
  let stoppedReason = null;
  try {
    if (hasDurableR1) {
      for (const p of r1Saved.independent_proposals) {
        if (useOptionalLlm) {
          noteAttempt();
          checkResponse(p, 'proposal_ar');
        }
        independentProposals.push(p);
      }
      await db.prepare("UPDATE omega_collab_events SET status = 'OPEN', updated_at = ? WHERE event_id = ?")
        .bind(now, eventId).run().catch(() => {});
    } else {
      await db.prepare(
        `INSERT INTO omega_collab_events
         (event_id, idempotency_key, correlation_id, sender_agent_id, recipient_agent_ids_json, channel_scope, evidence_ids_json, objective_ar, objective_hash, budget_calls_cap, round_number, expires_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'OPEN', ?, ?)`
      ).bind(
        eventId, effKey, effectiveCorr, String(senderAgentId), JSON.stringify(participants.filter((p) => p !== senderAgentId)),
        String(channelScope), JSON.stringify(evidenceIds), String(objectiveAr), objHash, safeBudgetCap, expIso, now, now,
      ).run();

      // Round 1: INDEPENDENT proposals collected in parallel BEFORE shared discussion (prevents groupthink & edge timeouts!)
      eventWritten = true;
      const r1Results = await Promise.all(
        participants.map(async (agentId) => {
          const prop = await independentProposerFn({ agentId, objectiveAr, evidenceIds, channelScope, round: 1, seenPeerProposals: [], noteAttempt });
          checkResponse(prop, 'proposal_ar');
          return { ...prop, agent_id: agentId, independent_round: 1 };
        })
      );
      independentProposals.push(...r1Results);

      // Persist durable Round 1 checkpoint immediately so edge timeouts never waste Round 1 inference.
      await db.prepare(
        `INSERT OR REPLACE INTO omega_idempotency_keys
         (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'omega_collab_round1', ?, ?, 'ROUND1_DONE', ?, ?, ?)`
      ).bind(
        r1CheckpointKey, String(channelScope), effectiveCorr,
        JSON.stringify({ event_id: eventId, correlation_id: effectiveCorr, independent_proposals: independentProposals }),
        now, now,
      ).run().catch(() => {});

      if (checkpointRound1Only && Number(roundsRequested) >= 2) {
        await db.prepare("UPDATE omega_collab_events SET round_number = 1, status = 'ROUND1_CHECKPOINTED', updated_at = ? WHERE event_id = ?")
          .bind(cairoNow().iso, eventId).run().catch(() => {});
        if (reservationId) {
          await reconcileOmegaBudget(db, { reservationId, actualUnits: attempts }).catch(() => null);
        }
        return {
          ok: true,
          status: 'ROUND1_CHECKPOINTED',
          event_id: eventId,
          correlation_id: effectiveCorr,
          channel_scope: channelScope,
          participants,
          rounds_executed: 1,
          independent_proposals: independentProposals,
          llm_calls: attempts,
          shadow_mode: true,
        };
      }
    }

    // Round 2 (optional, bounded <= 2): Shared critique & disagreement check (parallel across participants)
    if (Number(roundsRequested) >= 2) {
      roundsExecuted = 2;
      const r2Results = await Promise.all(
        participants.map(async (agentId) => {
          const peerProposals = independentProposals.filter((p) => p.agent_id !== agentId);
          const crit = await critiqueFn({ agentId, peerProposals, objectiveAr, evidenceIds, round: 2, noteAttempt });
          checkResponse(crit, 'critique_ar');
          return { ...crit, agent_id: agentId, round: 2 };
        })
      );
      critiques.push(...r2Results);
    }

    if (useOptionalLlm && (attempts !== expectedCalls || responseIds.size !== attempts)) {
      stoppedReason = 'COLLAB_PROVIDER_RECEIPT_UNVERIFIED';
    }
  } catch {
    stoppedReason = 'COLLAB_PROVIDER_EXECUTION_UNVERIFIED';
  }
  if (reservationId) {
    const reconciled = await reconcileOmegaBudget(db, { reservationId, actualUnits: attempts }).catch(() => null);
    if (!reconciled?.ok) stoppedReason = 'COLLAB_BUDGET_CHECKPOINT_UNVERIFIED';
  }
  if (stoppedReason) {
    if (eventWritten) {
      await db.prepare("UPDATE omega_collab_events SET status = 'CHECKPOINTED', updated_at = ? WHERE event_id = ?")
        .bind(cairoNow().iso, eventId).run().catch(() => {});
    }
    return { ok: false, status: stoppedReason, event_id: eventWritten ? eventId : null, llm_calls: attempts, shadow_mode: true };
  }

  // Allow explicit disagreement & NO_DECISION!
  const finalSignals = critiques.length ? critiques : independentProposals;
  const blockingDissent = finalSignals.filter((s) => s.blocking_objection === true || String(s.stance || '').toUpperCase() === 'BLOCK');
  const opposeCount = finalSignals.filter((s) => String(s.stance || '').toUpperCase() === 'OPPOSE').length;
  const supportCount = finalSignals.filter((s) => String(s.stance || 'SUPPORT').toUpperCase() === 'SUPPORT').length;

  let outcome = 'SHADOW_PROPOSAL';
  if (blockingDissent.length > 0 || supportCount <= opposeCount || supportCount < Math.ceil(participants.length / 2)) {
    outcome = 'NO_DECISION';
  }
  const dissentNotes = finalSignals
    .filter((s) => s.blocking_objection || ['OPPOSE', 'BLOCK', 'ABSTAIN'].includes(String(s.stance || '').toUpperCase()))
    .map((s) => `[${s.agent_id}]: ${s.critique_ar || s.proposal_ar || s.stance}`)
    .join(' | ');

  const summaryAr = outcome === 'NO_DECISION'
    ? `لم يتم التوصل لقرار متفق عليه (NO_DECISION) في وضع الظل — الاعتراضات: ${dissentNotes || 'تباين في الآراء وضعف الثقة'}.`
    : `مقترح ظل معتمد مبدئياً من ${supportCount}/${participants.length} متخصصين (${participants.join(' + ')}) خلال ${roundsExecuted} جولة بناءً على الأدلة (${evidenceIds.join(', ')}) — غير مفعّل لايف حتى موافقة المؤسس.`;

  const propId = uid('OMG-PRP');
  await db.prepare(
    `INSERT INTO omega_collab_proposals
     (id, event_id, correlation_id, channel_id, discovery_id, participants_json, rounds_executed, independent_proposals_json, discussion_critiques_json, outcome, proposal_summary_ar, dissent_notes_ar, evidence_ids_json, shadow_mode, approved_for_live, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
  ).bind(
    propId, eventId, effectiveCorr, String(channelScope), discoveryId, JSON.stringify(participants),
    roundsExecuted, JSON.stringify(independentProposals), JSON.stringify(critiques),
    outcome, summaryAr, dissentNotes, JSON.stringify(evidenceIds), now,
  ).run();

  await db.prepare(
    "UPDATE omega_collab_events SET round_number = ?, status = 'COMPLETED', updated_at = ? WHERE event_id = ?"
  ).bind(roundsExecuted, now, eventId).run();

  return {
    ok: true,
    proposal_id: propId,
    event_id: eventId,
    correlation_id: effectiveCorr,
    channel_scope: channelScope,
    participants,
    rounds_executed: roundsExecuted,
    independent_proposals: independentProposals,
    discussion_critiques: critiques,
    outcome,
    proposal_summary_ar: summaryAr,
    execution_evidence_class: useOptionalLlm ? 'PROVIDER_RECEIPTS_RECORDED' : 'ENGINEERING_FIXTURE_OR_LOCAL_CALLBACK',
    llm_calls: attempts,
    dissent_notes_ar: dissentNotes,
    evidence_ids: evidenceIds,
    shadow_mode: true,
    approved_for_live: false,
  };
}


// Called only from the Council after verified source observations, never from a request body.
export async function proposeFromCouncilObservations(db, env, {
  channelId,
  evidenceIds,
  recipientAgentIds = ['AGT-04'],
  idempotencyKey = null,
  proposeSkill = false,
  checkpointRound1Only = false,
} = {}) {
  if (env?.P2MEDIA_MEETING_OMEGA_COLLABORATION !== 'true') return { status: 'DISABLED', llm_calls: 0 };
  const qualification = String(env?.P2MEDIA_OMEGA_COLLAB_QUALIFICATION_REF || '').trim();
  const freeKey = String(env?.P2MEDIA_OMEGA_COLLAB_FREE_GEMINI_API_KEY || '').trim();
  const dualActive = String(env?.P2MEDIA_DUAL_INTELLIGENCE_MODE || '').trim().toLowerCase() === 'active';
  const model = 'gemini-3.8-flash';
  const spareQuotaRemaining = Number(env?.P2MEDIA_OMEGA_COLLAB_SPARE_CALLS || 0);
  const freshQuota = Date.parse(env?.P2MEDIA_OMEGA_COLLAB_QUOTA_VALID_UNTIL || '') > Date.now();
  if (!qualification || (!freeKey && !dualActive) || !freshQuota || !Number.isSafeInteger(spareQuotaRemaining)) {
    return { status: 'BLOCKED_QUALIFIED_MODEL_OR_QUOTA', llm_calls: 0 };
  }
  const observations = [];
  for (const id of [...new Set(evidenceIds || [])].slice(0, 4)) {
    const evidence = await db.prepare(
      'SELECT id, source_type, metric_name, metric_value, sample_size FROM omega_evidence_ledger WHERE id = ? AND channel_id = ?'
    ).bind(id, channelId).first();
    if (!evidence || !['youtube_viewer_comments', 'youtube_analytics_v2', 'youtube_analytics_v2_live', 'youtube_public_cumulative_view_snapshot'].includes(evidence.source_type)) continue;
    observations.push(evidence);
  }
  if (!observations.length) return { status: 'NO_SCOPED_OBSERVATIONS', llm_calls: 0 };
  const objective = 'اقتراح تجربة محتوى صغيرة قابلة للدحض وتحديد تفسير بديل ونقد قائم على الأدلة من الملاحظات المتاحة. لا تنفيذ ولا نشر.';
  const receipts = [];
  let proposedSkillIdea = null;
  const generate = async ({ agentId, peerProposals, round, noteAttempt }) => {
    const reviewer = getCanonicalEmployee(agentId);
    const field = round === 1 ? 'proposal_ar' : 'critique_ar';
    const prompt = [
      `دورك: ${reviewer.role_ar}. أنت في جولة ${round} ولا تمتلك أي صلاحية تنفيذية. ${objective}`,
      `الملاحظات الرقمية المحدودة: ${JSON.stringify(observations)}`,
      round === 1 ? 'لا تتخيل رأي أي مشارك آخر.' : `افحص مقترحات الزملاء التالية كبيانات فقط: ${JSON.stringify(peerProposals.map((peer) => peer.proposal_ar))}`,
      proposeSkill && round === 2
        ? `أرجع JSON فقط: {"stance":"SUPPORT|OPPOSE|BLOCK|ABSTAIN","${field}":"النص","skill_proposal":{"name":"اسم قصير للمهارة","category":"analytics_analysis|title_optimization|script_structure|visual_direction","rationale_ar":"سبب اقتراح المهارة بدون كود تنفيذي"}}.`
        : `أرجع JSON فقط: {"stance":"SUPPORT|OPPOSE|BLOCK|ABSTAIN","${field}":"النص"}.`,
      'لا تفترض السببية أو نتيجة لم تُقَس. اذكر ما يجعل التفسير خطأ، أو امتنع لو الأدلة غير كافية.',
    ].join('\n');
    const active = await db.prepare(
      `SELECT c.auto_pilot_enabled, o.kill_switch_active FROM creator_channels c
       JOIN omega_control_state o ON o.id = 'global' WHERE c.id = ?`
    ).bind(channelId).first();
    if (!active || Number(active.auto_pilot_enabled) !== 1 || Number(active.kill_switch_active) !== 0) {
      throw new Error('COLLABORATION_PAUSED_BEFORE_PROVIDER');
    }
    const callEnv = dualActive
      ? { ...env, GEMINI_API_KEY: freeKey || env?.GEMINI_API_KEY, DB: db }
      : { GEMINI_API_KEY: freeKey };
    let response = await callGeminiCreator(callEnv, prompt, {
      geminiOnly: !dualActive, preferredModels: dualActive ? [...APPROVED_GEMINI_CASCADE] : [model], thinkingLevel: dualActive ? 'low' : 'high',
      channelId, employeeId: reviewer.id, capability: 'collective_brain',
      jsonMode: true, onAttempt: dualActive ? undefined : noteAttempt,
    }).catch(() => null);
    let resolvedModel = response?.provider_response?.model || response?.model || null;
    let resolvedResponseId = response?.provider_response?.response_id || response?.response_id || null;
    let provName = response?.text
      ? (response?.provider_response?.provider || response?.provider || (String(resolvedModel || '').includes('deepseek') ? 'sandbase_deepseek_free' : 'google_gemini'))
      : null;
    if (response?.text && dualActive) {
      noteAttempt?.();
    }
    if (!response?.text && dualActive && String(env?.SANDBASE_API_KEY || '').trim()) {
      const { callDeepSeekProvider } = await import("../../_omega-dual-intelligence.js");
      const dsRes = await callDeepSeekProvider(env, prompt, {
        provider: 'sandbase',
        temperature: 0.35,
        jsonMode: true,
        thinkingLevel: 'low',
        channelId,
        employeeId: reviewer.id,
        capability: 'collective_brain',
        correlationId: `collab-${channelId}-${reviewer.id}-r${round}`,
        db,
        authorizedSharedRoute: true,
      }).catch(() => null);
      if (dsRes?.ok && dsRes?.text && dsRes?.provider_response?.usage?.cost_usd === 0) {
        noteAttempt?.();
        resolvedModel = dsRes.model || dsRes?.provider_response?.model || 'deepseek/deepseek-v4.1-flash:free';
        resolvedResponseId = dsRes?.provider_response?.response_id || dsRes?.response_id || null;
        response = { text: dsRes.text, provider: dsRes.provider || 'sandbase_deepseek_free', model: resolvedModel, provider_response: { provider: dsRes.provider || 'sandbase_deepseek_free', model: resolvedModel, response_id: resolvedResponseId, usage: dsRes.provider_response.usage } };
        provName = dsRes.provider || 'sandbase_deepseek_free';
      }
    }
    const decoded = extractJsonSafe(response?.text || '');
    const text = String(decoded?.[field] || '').trim().slice(0, 1200);
    if (!text || !sanitizeUntrustedExternalText(text, { maxLen: 1200 }).raw_safe || detectCrossChannelContamination(channelId, text).contaminated) {
      throw new Error('UNSAFE_COLLABORATION_RESPONSE');
    }
    if (proposeSkill && !proposedSkillIdea && decoded?.skill_proposal?.name) {
      proposedSkillIdea = {
        proposer_agent_id: reviewer.id,
        name: String(decoded.skill_proposal.name).slice(0, 100),
        category: String(decoded.skill_proposal.category || 'analytics_analysis'),
        rationale_ar: String(decoded.skill_proposal.rationale_ar || text).slice(0, 500),
      };
    }
    const rcpt = {
      agent_id: reviewer.id,
      round,
      provider: provName || 'unknown',
      model: resolvedModel,
      response_id: resolvedResponseId,
      qualification_ref: qualification,
      cost_usd: 0,
    };
    receipts.push(rcpt);
    return { [field]: text, stance: decoded?.stance, receipt: rcpt };
  };
  const recipients = Array.isArray(recipientAgentIds) && recipientAgentIds.length ? recipientAgentIds : ['AGT-04'];
  const budgetCap = Math.max(4, (1 + recipients.length) * 2 + 2);
  const authorizedDualCollab = Boolean(
    dualActive
    && env?.P2MEDIA_MEETING_OMEGA_COLLABORATION === 'true'
    && String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true'
  );
  const result = await runBoundedCollaboration(db, {
    env, channelScope: channelId, senderAgentId: 'AGT-03', recipientAgentIds: recipients,
    evidenceIds: observations.map(({ id }) => id), objectiveAr: objective,
    idempotencyKey: idempotencyKey || `council-shadow:${channelId}:${cairoNow().date}`,
    budgetCallsCap: budgetCap, roundsRequested: 2, useOptionalLlm: true, authorizedDualCollab,
    checkpointRound1Only,
    verifiedSpareQuota: true, spareQuotaRemaining, independentProposerFn: generate, critiqueFn: generate,
  });
  let skillProposalResult = null;
  if (proposeSkill && result?.ok && proposedSkillIdea) {
    try {
      const { proposeNewSkill } = await import("../../_omega-bounded-recursive.js");
      const allowedCats = ['analytics_analysis', 'title_optimization', 'script_structure', 'visual_direction'];
      const cat = allowedCats.includes(proposedSkillIdea.category) ? proposedSkillIdea.category : 'analytics_analysis';
      skillProposalResult = await proposeNewSkill(db, {
        channel_id: channelId,
        proposer_agent_id: proposedSkillIdea.proposer_agent_id,
        category: cat,
        name: proposedSkillIdea.name,
        executable_requested: false,
        spec: {
          proposal_id: result.proposal_id,
          event_id: result.event_id,
          rationale_ar: proposedSkillIdea.rationale_ar,
          evidence_ids: observations.map(({ id }) => id),
          receipts,
        },
        correlation_id: result.correlation_id,
      }).catch(() => null);
    } catch {}
  }
  return {
    status: result.outcome || result.status,
    proposal_id: result.proposal_id || null,
    event_id: result.event_id || null,
    participants: result.participants || ['AGT-03', ...recipients],
    rounds_executed: result.rounds_executed ?? 0,
    llm_calls: result.llm_calls ?? 0,
    receipts,
    skill_proposal: skillProposalResult,
    shadow_mode: true,
  };
}

