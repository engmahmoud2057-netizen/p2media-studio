/**
 * P2Media Clean Architecture — OMEGA FORGE Gate Actions, Tool Gaps & Proposal Delivery Use Cases
 * ===============================================================================================
 */

import {
  cairoNow,
  CANONICAL_AGENT_BY_ID,
  extractJsonSafe,
} from '../../_creator-core.js';
import {
  createCorrelationId,
  writeOmegaAuditLog,
} from '../../_omega-foundation.js';
import {
  configuredPrivateFounderChat,
} from '../../_omega-telegram-acceptance-report.js';
import {
  FORGE_LAYER_ID,
  FORGE_DAILY_CEILING_REQUESTS,
  FORGE_LAB_ALLOCATION,
  FORGE_MAX_SELF_REPAIR_ATTEMPTS,
  FORGE_CANARY_DEFAULT_PCT,
  FORGE_VISION_DEFER_CAIRO_SLOT,
  FORGE_LIFECYCLE_STAGES,
  FORGE_TERMINAL_STATES,
  forgeUid,
  sanitizeUntrustedForgeSignal,
  validatePayloadAgainstSchema,
  escapeTelegramHtml,
  cleanBusinessArabicText,
  humanizeForgeStageAr,
  buildForgeGate1TelegramMessage,
  buildForgeGate2TelegramMessage,
  buildGateReceiptAr,
  TOOL_GAP_REMEDY_CLASSES,
  IN_FLIGHT_STAGES,
  classifyInFlightOperationalFailure,
  computeForgeProposalFingerprint,
  computeForgeProposalSemanticSimilarity,
} from "../../_domain/forge/forge-policies.js";
import {
  ensureForgeTables,
  createForgeProposal,
  advanceForgeProposalStage,
  resolveLiveCommitCiStatus,
  dispatchForgeAutoBuilderWorkflow,
  mergeForgeApprovedPr,
} from "../../_infrastructure/d1/forge-repository.js";

export async function processForgeTelegramGateAction(db, env, {
  callbackData = '',
  chatId = '',
  callbackQueryId = '',
  currentPrSha = null,
  liveCiStatus = null,
  allowLiveCiLookup = false,
  fetchImpl = null,
} = {}) {
  await ensureForgeTables(db);
  const now = cairoNow().iso;
  const founderChat = configuredPrivateFounderChat(env);
  if (!founderChat || String(chatId || '').trim() !== founderChat) {
    return {
      ok: false,
      code: 'UNAUTHORIZED_FOUNDER_CHAT',
      verdict: 'REJECTED',
      toast_ar: '⛔ غير مصرح: هذا الإجراء محصور في محادثة المؤسس فقط.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const parts = String(callbackData || '').trim().split(':');
  if (parts[0] !== 'forge' || !['g1', 'g2'].includes(parts[1])) {
    return {
      ok: false,
      code: 'INVALID_FORGE_CALLBACK',
      verdict: 'REJECTED',
      toast_ar: '⛔ صيغة الزر غير صالحة.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  const gate = parts[1];
  const action = parts[2];
  const proposalId = parts[3];
  const prNumber = gate === 'g2' ? Number(parts[4] || 0) : null;
  const boundShaPrefix = gate === 'g2' ? String(parts[5] || '').trim() : null;

  const idemKey = callbackQueryId
    ? `forge-cb:${callbackQueryId}`
    : `forge-action:${gate}:${action}:${proposalId}:${prNumber || 0}:${boundShaPrefix || 'none'}`;
  const prior = await db.prepare('SELECT * FROM omega_forge_approvals WHERE idempotency_key = ?')
    .bind(idemKey).first().catch(() => null);
  if (prior) {
    return {
      ok: true,
      deduplicated: true,
      code: 'DUPLICATE_CALLBACK_IGNORED',
      verdict: prior.verdict,
      proposal_id: prior.proposal_id,
      toast_ar: `ℹ️ تم تسجيل القرار مسبقاً (${prior.proposal_id}: ${prior.verdict}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const prop = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first();
  if (!prop) {
    return {
      ok: false,
      code: 'PROPOSAL_NOT_FOUND',
      verdict: 'REJECTED',
      toast_ar: `⛔ المقترح غير موجود في قاعدة البيانات (${proposalId}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  const recordApproval = async (verdict, reason, shaUsed = null, ciUsed = null) => {
    await db.prepare(`
      INSERT INTO omega_forge_approvals (
        idempotency_key, proposal_id, gate, action, founder_chat_id, pr_number, commit_sha, ci_status, verdict, reason, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(idemKey, proposalId, gate, action, founderChat, prNumber, shaUsed, ciUsed, verdict, reason, now).run();
  };

  if (gate === 'g1') {
    if (prop.stage !== 'GATE1_IDEA_PENDING') {
      await recordApproval('BLOCKED', `UNEXPECTED_STAGE:${prop.stage}`);
      return {
        ok: false,
        code: `UNEXPECTED_STAGE:${prop.stage}`,
        verdict: 'BLOCKED',
        proposal_id: proposalId,
        toast_ar: `ℹ️ المقترح ${proposalId} لم يعد في انتظار بوابة 1 (الحالة: ${prop.stage}).`,
        receipt_ar: null,
        timestamp_cairo: now,
      };
    }
    if (action === 'approve') {
      await advanceForgeProposalStage(db, proposalId, 'ISOLATED_DEV');
      await recordApproval('APPROVED_BUILD', 'GATE1_FOUNDER_APPROVED');
      return {
        ok: true,
        gate: 'g1',
        verdict: 'APPROVED_BUILD',
        next_stage: 'ISOLATED_DEV',
        proposal_id: proposalId,
        timestamp_cairo: now,
        toast_ar: `✅ تم اعتماد بناء ${proposalId} بنجاح`,
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g1', decisionAr: 'اعتماد البناء في بيئة معزولة', nextStage: 'ISOLATED_DEV', nowIso: now }),
      };
    }
    if (action === 'reject') {
      await advanceForgeProposalStage(db, proposalId, 'REJECTED');
      await recordApproval('REJECTED', 'GATE1_FOUNDER_REJECTED');
      return {
        ok: true,
        gate: 'g1',
        verdict: 'REJECTED',
        next_stage: 'REJECTED',
        proposal_id: proposalId,
        timestamp_cairo: now,
        toast_ar: `❌ تم رفض التحديث ${proposalId}`,
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g1', decisionAr: 'رفض التحديث وإغلاقه', nextStage: 'REJECTED', nowIso: now }),
      };
    }
    return {
      ok: false,
      code: 'INVALID_G1_ACTION',
      verdict: 'REJECTED',
      toast_ar: '⛔ إجراء غير معروف لبوابة 1.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }

  // Gate 2: Merge Gate — strict PR number + commit SHA binding + live CI GREEN re-check!
  if (prop.stage !== 'GATE2_MERGE_PENDING') {
    await recordApproval('BLOCKED', `UNEXPECTED_STAGE:${prop.stage}`, boundShaPrefix, liveCiStatus);
    return {
      ok: false,
      code: `UNEXPECTED_STAGE:${prop.stage}`,
      verdict: 'BLOCKED',
      proposal_id: proposalId,
      toast_ar: `ℹ️ المقترح ${proposalId} لم يعد في انتظار بوابة 2 (الحالة: ${prop.stage}).`,
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  if (!prNumber || Number(prop.pr_number) !== prNumber) {
    await recordApproval('INVALIDATED', 'PR_NUMBER_MISMATCH', boundShaPrefix, liveCiStatus);
    return {
      ok: false,
      code: 'PR_NUMBER_MISMATCH',
      verdict: 'INVALIDATED',
      proposal_id: proposalId,
      toast_ar: '⛔ رقم الـ PR غير مطابق — تم إبطال الموافقة.',
      receipt_ar: null,
      timestamp_cairo: now,
    };
  }
  const effectiveSha = String(currentPrSha || prop.pr_commit_sha || '').trim();
  if (!boundShaPrefix || !effectiveSha.startsWith(boundShaPrefix) || (prop.pr_commit_sha && currentPrSha && prop.pr_commit_sha !== currentPrSha)) {
    await recordApproval('INVALIDATED', 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED', effectiveSha, liveCiStatus);
    return {
      ok: false,
      code: 'STALE_COMMIT_SHA_APPROVAL_INVALIDATED',
      verdict: 'INVALIDATED',
      proposal_id: proposalId,
      bound_sha_prefix: boundShaPrefix,
      current_pr_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: '⛔ تغيّرت نسخة التحديث — تم إبطال الزر القديم تلقائياً لحمايتك.',
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إبطال تلقائي لأن نسخة التحديث تغيّرت', nextStage: prop.stage, commitSha: effectiveSha, nowIso: now }),
    };
  }

  if (action === 'reject') {
    await advanceForgeProposalStage(db, proposalId, 'REJECTED');
    await recordApproval('REJECTED', 'GATE2_FOUNDER_REJECTED', effectiveSha, liveCiStatus);
    return {
      ok: true,
      gate: 'g2',
      verdict: 'REJECTED',
      next_stage: 'REJECTED',
      proposal_id: proposalId,
      verified_commit_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: `❌ تم رفض تفعيل ${proposalId}`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'رفض التفعيل وإغلاق التحديث', nextStage: 'REJECTED', commitSha: effectiveSha, nowIso: now }),
    };
  }
  if (action === 'revise') {
    await advanceForgeProposalStage(db, proposalId, 'ISOLATED_DEV');
    await recordApproval('REVISION_REQUESTED', 'GATE2_FOUNDER_REVISE', effectiveSha, liveCiStatus);
    return {
      ok: true,
      gate: 'g2',
      verdict: 'REVISION_REQUESTED',
      next_stage: 'ISOLATED_DEV',
      proposal_id: proposalId,
      verified_commit_sha: effectiveSha,
      timestamp_cairo: now,
      toast_ar: `🔄 تم إعادة ${proposalId} للتعديل`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إعادة التحديث للتعديل والمراجعة', nextStage: 'ISOLATED_DEV', commitSha: effectiveSha, nowIso: now }),
    };
  }
  if (action === 'approve') {
    const proof = extractJsonSafe(prop.metadata_json || '{}') || {};
    if (!proof.reviewer_agent_id || proof.reviewer_agent_id === prop.proposer_employee_id ||
        proof.review_verdict !== 'PASS' || !String(proof.test_proof_summary || '').endsWith(
          '; independent_behavior=PASS; tested_sha=' + effectiveSha)) {
      await recordApproval('BLOCKED', 'INDEPENDENT_BEHAVIOR_PROOF_REQUIRED', effectiveSha, liveCiStatus);
      return { ok: false, code: 'INDEPENDENT_BEHAVIOR_PROOF_REQUIRED', verdict: 'BLOCKED',
        toast_ar: 'مطلوب اختبار وظيفي مستقل لنفس الإصدار. اختَر تعديل.' };
    }
    const receipt = await db.prepare(`SELECT detail_json FROM omega_audit_log WHERE actor=? AND action='FORGE_CODE_REVIEW'
      AND correlation_id=? AND channel_id=? ORDER BY created_at DESC LIMIT 1`)
      .bind(proof.reviewer_agent_id,proposalId+':'+effectiveSha,prop.channel_id).first().catch(()=>null);
    const judgment=extractJsonSafe(receipt?.detail_json || '{}');
    if (!judgment?.ok || !judgment.trace || judgment.status!=='REVIEWED' ||
        !proof.test_proof_summary.includes('; reviewer_trace='+judgment.trace+';')) {
      await recordApproval('BLOCKED','MODEL_REVIEW_REQUIRED',effectiveSha,liveCiStatus);
      return {ok:false,code:'MODEL_REVIEW_REQUIRED',verdict:'BLOCKED',toast_ar:'لم تثبت المراجعة الذكية المستقلة لهذا الإصدار.'};
    }
    let resolvedCi = liveCiStatus;
    if (!resolvedCi && allowLiveCiLookup) {
      resolvedCi = await resolveLiveCommitCiStatus(effectiveSha, env, fetchImpl || fetch);
    }
    if (String(resolvedCi || '').toUpperCase() !== 'GREEN') {
      await recordApproval('BLOCKED', `CI_NOT_GREEN:${resolvedCi || 'UNKNOWN'}`, effectiveSha, resolvedCi);
      return {
        ok: false,
        code: 'CI_NOT_GREEN_MERGE_BLOCKED',
        verdict: 'BLOCKED',
        proposal_id: proposalId,
        ci_status: resolvedCi || 'UNKNOWN',
        timestamp_cairo: now,
        toast_ar: '⛔ تم إيقاف التفعيل تلقائياً لأن فحص الأمان لم ينجح بعد.',
        receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'إيقاف التفعيل مؤقتاً لحين نجاح فحص الأمان', nextStage: prop.stage, commitSha: effectiveSha, nowIso: now }),
      };
    }
    await advanceForgeProposalStage(db, proposalId, 'CANARY');
    await recordApproval('APPROVED_MERGE_CANARY', 'GATE2_SHA_AND_CI_VERIFIED', effectiveSha, 'GREEN');
    return {
      ok: true,
      gate: 'g2',
      verdict: 'APPROVED_MERGE_CANARY',
      next_stage: 'CANARY',
      proposal_id: proposalId,
      pr_number: prNumber,
      verified_commit_sha: effectiveSha,
      ci_status: 'GREEN',
      timestamp_cairo: now,
      toast_ar: `✅ تم اعتماد تفعيل ${proposalId} بأمان`,
      receipt_ar: buildGateReceiptAr({ proposalId, gate: 'g2', decisionAr: 'اعتماد التفعيل الكامل مع حماية التراجع التلقائي', nextStage: 'CANARY', commitSha: effectiveSha, nowIso: now }),
    };
  }
  return {
    ok: false,
    code: 'INVALID_G2_ACTION',
    verdict: 'REJECTED',
    toast_ar: '⛔ إجراء غير معروف لبوابة 2.',
    receipt_ar: null,
    timestamp_cairo: now,
  };
}

/**
 * Trigger isolated GitHub Actions Auto-Builder (`omega12_auto_builder.yml`) right after
 * Gate 1 Approval, Gate 2 Revise (`🔄 تعديل`), or automated PR CI RED Self-Repair.
 */

export async function executeForgeToolInCanary(db, {
  toolId,
  proposalId = null,
  channelId = 'tamanina_space',
  lastVerifiedRelease = '5b8bb02',
  canaryRunFn,
  coreStudioFallbackFn,
} = {}) {
  await ensureForgeTables(db);
  const now = cairoNow().iso;
  const runId = forgeUid('FRG-CNY');
  try {
    const canaryRes = await canaryRunFn();
    if (!canaryRes || canaryRes.ok !== true) {
      throw new Error(String(canaryRes?.error || 'CANARY_TOOL_RETURNED_NOT_OK'));
    }
    await db.prepare(`
      INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
      VALUES (?, ?, ?, 'cinema', 'CANARY', 'PASS', 0, ?, ?)
    `).bind(runId, proposalId, toolId, JSON.stringify({ canary_pct: FORGE_CANARY_DEFAULT_PCT }), now).run();
    return {
      ok: true,
      run_id: runId,
      rolled_back: false,
      canary_status: 'CANARY_PASS',
      result: canaryRes,
    };
  } catch (err) {
    const errMsg = String(err?.message || err).slice(0, 240);
    // Automatic L07 Chaos Rollback: mark tool ROLLED_BACK and preserve lastVerifiedRelease!
    await db.prepare(`UPDATE omega_forge_tools SET status = 'ROLLED_BACK', canary_pct = 0, updated_at = ? WHERE tool_id = ?`)
      .bind(now, toolId).run().catch(() => {});
    if (proposalId) {
      await db.prepare(`UPDATE omega_forge_proposals SET stage = 'ROLLED_BACK', last_verified_release = ?, updated_at = ? WHERE id = ?`)
        .bind(lastVerifiedRelease, now, proposalId).run().catch(() => {});
    }
    await db.prepare(`
      INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
      VALUES (?, ?, ?, 'cinema', 'CANARY', 'AUTO_ROLLED_BACK', 0, ?, ?)
    `).bind(runId, proposalId, toolId, JSON.stringify({ error: errMsg, restored_release: lastVerifiedRelease }), now).run();
    await writeOmegaAuditLog(db, {
      actor: 'omega_l07_chaos_canary',
      action: 'FORGE_CANARY_AUTO_ROLLBACK',
      channelId,
      correlationId: runId,
      outcome: 'ROLLED_BACK',
      detail: { tool_id: toolId, proposal_id: proposalId, error: errMsg, restored_release: lastVerifiedRelease },
    }).catch(() => {});

    const coreStudioResult = typeof coreStudioFallbackFn === 'function'
      ? await coreStudioFallbackFn()
      : { ok: true, mode: 'core_studio_preserved', release: lastVerifiedRelease };

    return {
      ok: false,
      run_id: runId,
      rolled_back: true,
      code: 'FORGE_CANARY_AUTO_ROLLBACK_TRIGGERED',
      error: errMsg,
      restored_release: lastVerifiedRelease,
      core_studio_preserved: Boolean(coreStudioResult?.ok),
      core_studio_result: coreStudioResult,
    };
  }
}

export async function getForgeOperationalSummary(db, channelId = 'tamanina_space') {
  await ensureForgeTables(db);
  const dayUtc = new Date().toISOString().slice(0, 10);
  const [tools, proposals, budgets, approvals, signals, outcomeRuns] = await Promise.all([
    db.prepare('SELECT tool_id, version, lab, category, status, canary_pct FROM omega_forge_tools ORDER BY updated_at DESC').all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, lab, title_ar, stage, self_repair_attempts, pr_number, pr_commit_sha, founder_notified_at, created_at, updated_at FROM omega_forge_proposals WHERE channel_id = ? ORDER BY updated_at DESC LIMIT 10').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT lab, requests_used, tokens_used, render_seconds, gh_actions_minutes, storage_bytes, cost_usd FROM omega_forge_budget_daily WHERE day_utc = ?').bind(dayUtc).all().catch(() => ({ results: [] })),
    db.prepare('SELECT gate, action, verdict, proposal_id, commit_sha, created_at FROM omega_forge_approvals ORDER BY created_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
    db.prepare('SELECT radar_type, COUNT(*) AS cnt FROM omega_forge_radar_signals WHERE channel_id = ? GROUP BY radar_type').bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at FROM omega_forge_runs ORDER BY created_at DESC LIMIT 10').all().catch(() => ({ results: [] })),
  ]);
  const parsedRuns = (outcomeRuns?.results || []).map((r) => {
    let detail = null;
    try { detail = JSON.parse(r.detail_json || 'null'); } catch { detail = null; }
    return {
      id: r.id,
      proposal_id: r.proposal_id,
      tool_id: r.tool_id,
      lab: r.lab,
      phase: r.phase,
      status: r.status,
      cost_usd: Number(r.cost_usd || 0),
      guard_module_invoked: Boolean(detail?.metrics_after?.guard_module_invoked || detail?.guard_module_invoked),
      detail,
      created_at: r.created_at,
    };
  });
  return {
    layer_id: FORGE_LAYER_ID,
    daily_ceiling_requests: FORGE_DAILY_CEILING_REQUESTS,
    lab_allocation: FORGE_LAB_ALLOCATION,
    day_utc: dayUtc,
    tools_count: (tools?.results || []).length,
    tools: tools?.results || [],
    proposals: proposals?.results || [],
    queued_proposals_awaiting_gate1: (proposals?.results || []).filter((p) => ['PROPOSAL', 'GATE1_IDEA_PENDING'].includes(p.stage) && !p.founder_notified_at).map((p) => p.id),
    budgets_today: budgets?.results || [],
    recent_approvals: approvals?.results || [],
    radar_signal_counts: signals?.results || [],
    recent_outcome_runs: parsedRuns,
  };
}

// ---------------------------------------------------------------------------
// Section 08 — In-Flight Operational Tool Gap Discovery & 4-Class Classifier
// ---------------------------------------------------------------------------

export async function recordInFlightToolGapIfJustified(db, env = {}, failureEvent = {}) {
  if (!db) return { ok: false, code: 'DB_UNAVAILABLE' };
  await ensureForgeTables(db);

  const channelId = String(failureEvent.channelId || failureEvent.channel_id || 'tamanina_space');
  const stage = IN_FLIGHT_STAGES.has(String(failureEvent.stage || '').toLowerCase())
    ? String(failureEvent.stage).toLowerCase()
    : 'research';
  const errorCode = String(failureEvent.error_code || 'UNKNOWN_FAILURE').trim().toUpperCase().slice(0, 80);
  const employeeId = Object.hasOwn(CANONICAL_AGENT_BY_ID, String(failureEvent.employeeId || ''))
    ? String(failureEvent.employeeId)
    : 'AGT-11';
  const now = cairoNow().iso;

  const [existingToolsRes, priorSignalsRes] = await Promise.all([
    db.prepare(`SELECT tool_id, lab, category, entrypoint, status FROM omega_forge_tools WHERE status != 'ROLLED_BACK'`).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM omega_forge_radar_signals
        WHERE radar_type = 'tool_gap' AND channel_id = ? AND source = ?
          AND json_extract(payload_json, '$.error_code') = ?
          AND julianday(created_at) >= julianday('now', '-1 day')`
    ).bind(channelId, `inflight:${stage}`, errorCode).first().catch(() => ({ cnt: 0 })),
  ]);

  const classification = classifyInFlightOperationalFailure(failureEvent, {
    existingTools: existingToolsRes?.results || [],
    priorSimilarFailures24h: Number(priorSignalsRes?.cnt || 0),
  });

  const signalId = forgeUid('FRG-GAP');
  const signalPayload = {
    stage,
    error_code: errorCode,
    remedy_class: classification.remedy_class,
    employee_id: employeeId,
    capability_gap: sanitizeUntrustedForgeSignal(failureEvent.capability_gap || failureEvent.error_message || '', { maxLen: 240 }).sanitized,
    score: Number.isFinite(Number(failureEvent.score)) ? Number(failureEvent.score) : null,
    occurrences_24h: classification.occurrences_24h,
    matched_existing_tool: classification.matched_existing_tool || null,
    evidence_ids: Array.isArray(failureEvent.evidence_ids) ? failureEvent.evidence_ids.slice(0, 8) : [],
  };

  await db.prepare(
    `INSERT INTO omega_forge_radar_signals
      (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES (?, 'tool_gap', ?, ?, ?, 'OBSERVED', ?, ?, ?)`
  ).bind(
    signalId,
    channelId,
    `inflight:${stage}`,
    classification.remedy_class,
    classification.should_create_forge_proposal ? 1.0 : 0.25,
    JSON.stringify(signalPayload),
    now,
  ).run().catch(() => {});

  let proposalResult = null;
  if (classification.should_create_forge_proposal) {
    // Deduplicate against already-open proposals for the same (channelId, errorCode)
    const openDup = await db.prepare(
      `SELECT id, stage FROM omega_forge_proposals
        WHERE channel_id = ? AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK', 'PRODUCTION', 'LEARNING')
          AND json_extract(metadata_json, '$.source_error_code') = ?
        LIMIT 1`
    ).bind(channelId, errorCode).first().catch(() => null);

    if (openDup?.id) {
      proposalResult = { ok: true, deduplicated: true, proposal_id: openDup.id, stage: openDup.stage };
    } else {
      const targetSlug = errorCode.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 42) || 'tool_gap';
      const lab = classification.recommended_lab || 'intelligence';
      const created = await createForgeProposal(db, {
        channelId,
        lab,
        titleAr: `سد فجوة تشغيلية (${stage}): ${String(failureEvent.capability_gap || errorCode).slice(0, 90)}`,
        summaryAr: `${classification.recommended_action_ar} | التفصيل المرصود: ${signalPayload.capability_gap || errorCode}. التكلفة الإضافية = $0.00.`,
        proposerEmployeeId: employeeId,
        evidenceIds: [signalId, ...(signalPayload.evidence_ids || [])],
        targetToolId: `forge.${lab}.${targetSlug}`,
        metadata: {
          source_signal_id: signalId,
          source_stage: stage,
          source_error_code: errorCode,
          remedy_class: classification.remedy_class,
          target_file_path: `forge/data_tools/${targetSlug}.mjs`,
          pricing_tier: 'free',
          estimated_cost_usd_monthly: 0,
          auto_spend_allowed: false,
        },
      });
      if (created?.ok && created.proposal_id) {
        // Immediately advance through lifecycle to GATE1_IDEA_PENDING and deliver to Founder Telegram
        // (zero daily cap, zero 24h cooldown, non-blocking durable retry on external Telegram failure).
        const delivery = await deliverForgeProposalToFounderImmediately(db, env, created.proposal_id, {
          sendTelegram: failureEvent.sendTelegram !== false,
          fetchImpl: failureEvent.fetchImpl || fetch,
        }).catch((err) => ({ ok: false, status: 'DELIVERY_QUEUED_FOR_RETRY', error: String(err?.message || err) }));
        proposalResult = {
          ok: true,
          deduplicated: false,
          proposal_id: created.proposal_id,
          stage: delivery?.stage || 'GATE1_IDEA_PENDING',
          delivered: Boolean(delivery?.delivered),
          telegram_message_id: delivery?.telegram_message_id || null,
          delivery_status: delivery?.status || null,
          gate1_code: delivery?.code || null,
        };
      }
    }
  }

  return {
    ok: true,
    signal_id: signalId,
    channel_id: channelId,
    stage,
    remedy_class: classification.remedy_class,
    should_create_forge_proposal: classification.should_create_forge_proposal,
    recommended_action_ar: classification.recommended_action_ar,
    matched_existing_tool: classification.matched_existing_tool || null,
    occurrences_24h: classification.occurrences_24h,
    proposal: proposalResult,
    cost_usd: 0,
  };
}

/**
 * Section 09 — Closes the final PRODUCTION -> LEARNING outcome measurement step of FORGE
 * after a Gate 2 approved invention executes in production (recording CANDIDATE experience only).
 */
export async function recordForgeProductionOutcomeMeasurement(db, {
  proposalId,
  toolId = null,
  channelId = 'tamanina_space',
  metricsBefore = {},
  metricsAfter = {},
  verdict = 'OBSERVED_STABLE',
  correlationId = '',
} = {}) {
  if (!db || !proposalId) return { ok: false, code: 'PROPOSAL_ID_REQUIRED' };
  await ensureForgeTables(db);
  const row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(String(proposalId)).first();
  if (!row) return { ok: false, code: 'PROPOSAL_NOT_FOUND' };

  if (row.stage === 'CANARY') {
    await advanceForgeProposalStage(db, row.id, 'PRODUCTION').catch(() => {});
  }
  const refreshed = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(row.id).first();
  if (refreshed?.stage === 'PRODUCTION') {
    await advanceForgeProposalStage(db, row.id, 'LEARNING').catch(() => {});
  }

  const now = cairoNow().iso;
  const runId = forgeUid('FRG-OUT');
  const corr = correlationId || createCorrelationId('FRG-OUT');
  await db.prepare(
    `INSERT INTO omega_forge_runs (id, proposal_id, tool_id, lab, phase, status, cost_usd, detail_json, created_at)
     VALUES (?, ?, ?, ?, 'OUTCOME_MEASUREMENT', ?, 0, ?, ?)`
  ).bind(
    runId, row.id, toolId || row.target_tool_id || null, row.lab || 'intelligence',
    String(verdict), JSON.stringify({ metrics_before: metricsBefore, metrics_after: metricsAfter }), now,
  ).run().catch(() => {});

  const { recordAutonomousLearning } = await import("../../_omega-synapse-layer.js");
  const learnRes = await recordAutonomousLearning(db, {
    channelId,
    employeeId: row.proposer_employee_id || 'AGT-11',
    problemContextAr: `قياس أثر اختراع FORGE في الإنتاج (${row.id}: ${row.title_ar})`,
    lessonAr: `النتيجة المقاسة بعد إطلاق ${row.target_tool_id || row.id} بحكم ${verdict}: قبل=${JSON.stringify(metricsBefore).slice(0, 120)} | بعد=${JSON.stringify(metricsAfter).slice(0, 120)}.`,
    evidenceIds: [row.id, runId],
    confidence: 0.72,
    limitationsAr: 'مرشح خبرة من قياس إنتاجي أولي (CANDIDATE) يخضع للتقييم المستقل.',
    correlationId: corr,
  }).catch(() => ({ ok: false, experience_id: null }));

  return {
    ok: true,
    run_id: runId,
    proposal_id: row.id,
    stage: 'LEARNING',
    verdict,
    learning_experience_id: learnRes?.experience_id || null,
    cost_usd: 0,
  };
}


export async function deliverForgeProposalToFounderImmediately(db, env = {}, proposalOrId, {
  fetchImpl = fetch,
  sendTelegram = true,
  nowMs = Date.now(),
} = {}) {
  if (!db) return { ok: false, delivered: false, status: 'DB_UNAVAILABLE', cost_usd: 0 };
  await ensureForgeTables(db);
  const proposalId = typeof proposalOrId === 'string'
    ? proposalOrId
    : String(proposalOrId?.id || proposalOrId?.proposal_id || '').trim();
  if (!proposalId) return { ok: false, delivered: false, status: 'PROPOSAL_ID_REQUIRED', cost_usd: 0 };

  let row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first().catch(() => null);
  if (!row) return { ok: false, delivered: false, status: 'PROPOSAL_NOT_FOUND', proposal_id: proposalId, cost_usd: 0 };

  // Walk stage cleanly to GATE1_IDEA_PENDING if currently earlier in lifecycle (no daily cap!).
  const walkOrder = ['DISCOVERY', 'RESEARCH', 'BRAINSTORMING', 'CRITICISM', 'PROPOSAL', 'GATE1_IDEA_PENDING'];
  const curIdx = walkOrder.indexOf(row.stage);
  if (curIdx >= 0 && curIdx < walkOrder.length - 1) {
    for (let i = curIdx + 1; i < walkOrder.length; i++) {
      await advanceForgeProposalStage(db, proposalId, walkOrder[i]).catch(() => {});
    }
    row = await db.prepare('SELECT * FROM omega_forge_proposals WHERE id = ?').bind(proposalId).first().catch(() => row);
  }

  // Already delivered -> strict duplicate prevention!
  const existingMeta = extractJsonSafe(row.metadata_json || '{}') || {};
  if (row.founder_notified_at) {
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      already_notified: true,
      status: 'ALREADY_DELIVERED_DEDUPLICATED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: existingMeta.gate1_telegram_message_id || null,
      founder_notified_at: row.founder_notified_at,
      cost_usd: 0,
    };
  }

  const idemKey = `forge-g1-notify:${proposalId}`;
  const nowIso = new Date(nowMs).toISOString();
  const staleClaimIso = new Date(nowMs - 2 * 60 * 1000).toISOString();
  const corrId = createCorrelationId('FRG-G1-DLV');

  // Check existing durable delivery claim (handles concurrent workers, 429 retry_after, and worker restarts)
  let priorClaim = await db.prepare(
    `SELECT status, response_json, updated_at FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);

  if (priorClaim?.status === 'COMPLETED') {
    const parsedPrev = extractJsonSafe(priorClaim.response_json || '{}') || {};
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      already_notified: true,
      status: 'ALREADY_DELIVERED_DEDUPLICATED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: parsedPrev.telegram_message_id || null,
      cost_usd: 0,
    };
  }

  if (priorClaim?.status === 'FAILED_RETRYABLE') {
    const prevState = extractJsonSafe(priorClaim.response_json || '{}') || {};
    const nextRetryMs = prevState.next_retry_at ? Date.parse(prevState.next_retry_at) : 0;
    if (Number.isFinite(nextRetryMs) && nextRetryMs > nowMs) {
      return {
        ok: true,
        delivered: false,
        retry_scheduled: true,
        status: 'DEFERRED_EXTERNAL_TELEGRAM_RATE_LIMIT',
        proposal_id: proposalId,
        stage: row.stage,
        retry_after_sec: Math.max(1, Math.ceil((nextRetryMs - nowMs) / 1000)),
        next_retry_at: prevState.next_retry_at,
        cost_usd: 0,
      };
    }
  }

  // Atomic claim (insert if new, or reclaim FAILED_RETRYABLE / stale crashed IN_PROGRESS > 2m)
  let claimAcquired = false;
  let retryCount = 0;
  if (!priorClaim) {
    const ins = await db.prepare(
      `INSERT OR IGNORE INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'forge_gate1_notification', ?, ?, 'IN_PROGRESS', ?, ?, ?)`
    ).bind(idemKey, row.channel_id || 'tamanina_space', corrId, JSON.stringify({ proposal_id: proposalId, retry_count: 0 }), nowIso, nowIso).run().catch(() => null);
    claimAcquired = Boolean(ins?.success && Number(ins?.meta?.changes || 0) === 1);
  } else if (priorClaim.status === 'FAILED_RETRYABLE' || (priorClaim.status === 'IN_PROGRESS' && String(priorClaim.updated_at || '') < staleClaimIso)) {
    const prevState = extractJsonSafe(priorClaim.response_json || '{}') || {};
    retryCount = Number(prevState.retry_count || 0);
    const upd = await db.prepare(
      `UPDATE omega_idempotency_keys
          SET status = 'IN_PROGRESS', correlation_id = ?, updated_at = ?
        WHERE idempotency_key = ? AND status = ? AND updated_at = ?`
    ).bind(corrId, nowIso, idemKey, priorClaim.status, priorClaim.updated_at).run().catch(() => null);
    claimAcquired = Boolean(upd?.success && Number(upd?.meta?.changes || 0) === 1);
  }

  if (!claimAcquired) {
    return {
      ok: true,
      delivered: false,
      deduplicated: true,
      status: 'DELIVERY_IN_PROGRESS_BY_PEER_WORKER',
      proposal_id: proposalId,
      stage: row.stage,
      cost_usd: 0,
    };
  }

  const botToken = String(env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(configuredPrivateFounderChat(env) || env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID || '').trim();
  if (!sendTelegram || !botToken || !chatId) {
    const reason = !sendTelegram ? 'SKIPPED_SUPPRESSED' : 'MISSING_TELEGRAM_CREDENTIALS';
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ? WHERE idempotency_key = ?`
    ).bind(JSON.stringify({ proposal_id: proposalId, retry_count: retryCount, last_error: reason }), nowIso, idemKey).run().catch(() => {});
    return {
      ok: true,
      delivered: false,
      retry_scheduled: true,
      status: reason,
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: null,
      cost_usd: 0,
    };
  }

  const card = buildForgeGate1TelegramMessage(row);
  let resp = null;
  let fetchError = null;
  try {
    resp = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: card.text,
        parse_mode: card.parse_mode,
        reply_markup: card.reply_markup,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    fetchError = String(err?.message || err);
  }

  const payload = resp ? await resp.json().catch(() => null) : null;
  if (resp?.ok && payload?.ok && payload?.result?.message_id) {
    const telegramMessageId = Number(payload.result.message_id);
    const updatedMeta = {
      ...existingMeta,
      gate1_telegram_message_id: telegramMessageId,
      gate1_delivered_at_utc: nowIso,
    };
    await db.prepare(
      `UPDATE omega_forge_proposals
          SET founder_notified_at = ?, metadata_json = ?, updated_at = ?
        WHERE id = ?`
    ).bind(nowIso, JSON.stringify(updatedMeta), nowIso, proposalId).run().catch(() => {});
    await db.prepare(
      `UPDATE omega_idempotency_keys
          SET status = 'COMPLETED', response_json = ?, updated_at = ?
        WHERE idempotency_key = ?`
    ).bind(JSON.stringify({
      proposal_id: proposalId,
      telegram_message_id: telegramMessageId,
      notified_at: nowIso,
      retry_count: retryCount,
    }), nowIso, idemKey).run().catch(() => {});
    await writeOmegaAuditLog(db, {
      actor: row.proposer_employee_id || 'forge_core',
      action: 'FORGE_PROPOSAL_DELIVERED_TO_FOUNDER',
      channelId: row.channel_id || 'tamanina_space',
      correlationId: corrId,
      outcome: 'SENT_VERIFIED',
      detail: {
        proposal_id: proposalId,
        target_tool_id: row.target_tool_id || null,
        proposer_employee_id: row.proposer_employee_id || null,
        telegram_message_id: telegramMessageId,
        retry_count: retryCount,
      },
    }).catch(() => {});
    return {
      ok: true,
      delivered: true,
      deduplicated: false,
      status: 'SENT_VERIFIED',
      proposal_id: proposalId,
      stage: row.stage,
      telegram_message_id: telegramMessageId,
      founder_notified_at: nowIso,
      cost_usd: 0,
    };
  }

  // Handle external Telegram API HTTP 429 rate limit or transient failure durably (NEVER drop proposal!)
  const httpStatus = Number(resp?.status || 0);
  const isRateLimited = httpStatus === 429;
  const retryAfterSec = isRateLimited
    ? Math.max(1, Number(payload?.parameters?.retry_after || 5))
    : Math.min(300, Math.pow(2, Math.min(6, retryCount + 1)) * 5);
  const nextRetryAt = new Date(nowMs + retryAfterSec * 1000).toISOString();
  const errSummary = fetchError || payload?.description || `TELEGRAM_HTTP_${httpStatus || 0}`;

  await db.prepare(
    `UPDATE omega_idempotency_keys
        SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
      WHERE idempotency_key = ?`
  ).bind(JSON.stringify({
    proposal_id: proposalId,
    retry_count: retryCount + 1,
    http_status: httpStatus,
    rate_limited: isRateLimited,
    retry_after_sec: retryAfterSec,
    next_retry_at: nextRetryAt,
    last_error: String(errSummary).slice(0, 200),
  }), nowIso, idemKey).run().catch(() => {});

  await writeOmegaAuditLog(db, {
    actor: row.proposer_employee_id || 'forge_core',
    action: isRateLimited ? 'FORGE_PROPOSAL_TELEGRAM_429_RETRY_SCHEDULED' : 'FORGE_PROPOSAL_DELIVERY_RETRY_SCHEDULED',
    channelId: row.channel_id || 'tamanina_space',
    correlationId: corrId,
    outcome: 'FAILED_RETRYABLE',
    detail: {
      proposal_id: proposalId,
      http_status: httpStatus,
      retry_after_sec: retryAfterSec,
      next_retry_at: nextRetryAt,
      retry_count: retryCount + 1,
      error: String(errSummary).slice(0, 180),
    },
  }).catch(() => {});

  return {
    ok: true,
    delivered: false,
    retry_scheduled: true,
    rate_limited: isRateLimited,
    status: isRateLimited ? 'TELEGRAM_RATE_LIMITED_RETRY_SCHEDULED' : 'DELIVERY_FAILED_RETRY_SCHEDULED',
    proposal_id: proposalId,
    stage: row.stage,
    retry_after_sec: retryAfterSec,
    next_retry_at: nextRetryAt,
    error: errSummary,
    cost_usd: 0,
  };
}


export async function proposeAndDeliverForgeInvention(db, env = {}, {
  channelId = 'tamanina_space',
  lab = 'intelligence',
  proposerEmployeeId = 'AGT-01',
  titleAr,
  problemOrOpportunityAr = '',
  summaryAr = '',
  expectedBenefitAr = '',
  technicalFeasibilityAr = '',
  requiredResourcesAr = '',
  risksAndLimitationsAr = '',
  pricingTier = 'free',
  estimatedCostUsdMonthly = 0,
  evidenceIds = [],
  targetToolId = null,
  metadata = {},
} = {}, {
  fetchImpl = fetch,
  sendTelegram = true,
  nowMs = Date.now(),
} = {}) {
  await ensureForgeTables(db);
  const cleanTitle = String(titleAr || '').trim();
  const cleanSummary = String(summaryAr || problemOrOpportunityAr || expectedBenefitAr || '').trim();
  if (!cleanTitle || !cleanSummary) {
    return { ok: false, code: 'PROPOSAL_FIELDS_REQUIRED', cost_usd: 0 };
  }
  const safeLab = ['cinema', 'intelligence', 'competitive'].includes(String(lab || '').toLowerCase())
    ? String(lab).toLowerCase()
    : 'intelligence';
  const fingerprint = await computeForgeProposalFingerprint(channelId, cleanTitle, targetToolId || '');

  // 1) Deduplicate exact fingerprint match against open proposals
  let dup = await db.prepare(
    `SELECT id, stage, title_ar, summary_ar, target_tool_id, founder_notified_at, metadata_json
       FROM omega_forge_proposals
      WHERE channel_id = ?
        AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK')
        AND json_extract(metadata_json, '$.proposal_fingerprint') = ?
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, fingerprint).first().catch(() => null);
  let dedupMode = dup?.id ? 'EXACT_FINGERPRINT' : null;
  let dedupSimilarity = dup?.id ? 1.0 : 0;

  // 2) Semantic deduplication against recent open proposals (prevents rephrased duplicate Telegram cards
  //    while allowing distinct proposals immediately with zero daily cap!)
  if (!dup?.id) {
    const openRows = (await db.prepare(
      `SELECT id, stage, title_ar, summary_ar, target_tool_id, founder_notified_at, metadata_json
         FROM omega_forge_proposals
        WHERE channel_id = ?
          AND stage NOT IN ('REJECTED', 'ABORTED_MAX_REPAIRS', 'ROLLED_BACK')
        ORDER BY created_at DESC LIMIT 40`
    ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
    const candCombined = `${cleanTitle} ${cleanSummary}`;
    const normTarget = String(targetToolId || '').trim().toLowerCase();
    for (const row of openRows) {
      const rowTarget = String(row.target_tool_id || '').trim().toLowerCase();
      // Two proposals explicitly targeting DIFFERENT tool IDs are distinct capabilities, never semantic duplicates!
      if (normTarget && rowTarget && normTarget !== rowTarget) continue;
      const titleSim = computeForgeProposalSemanticSimilarity(cleanTitle, row.title_ar || '');
      const fullSim = computeForgeProposalSemanticSimilarity(candCombined, `${row.title_ar || ''} ${row.summary_ar || ''}`);
      const bestSim = Math.max(titleSim, fullSim);
      const sameTool = Boolean(normTarget && rowTarget === normTarget);
      if (bestSim >= 0.72 || (sameTool && bestSim >= 0.55)) {
        dup = row;
        dedupMode = 'SEMANTIC_SIMILARITY';
        dedupSimilarity = Number(bestSim.toFixed(3));
        break;
      }
    }
  }

  if (dup?.id) {
    const dupMeta = extractJsonSafe(dup.metadata_json || '{}') || {};
    // If duplicate was created earlier but interrupted before Telegram delivery, complete its delivery now without creating a 2nd row!
    if (!dup.founder_notified_at) {
      const recoveryDelivery = await deliverForgeProposalToFounderImmediately(db, env, dup.id, { fetchImpl, sendTelegram, nowMs })
        .catch(() => ({ ok: false, delivered: false, status: 'RETRY_SCHEDULED' }));
      return {
        ok: true,
        deduplicated: true,
        dedup_mode: dedupMode,
        semantic_similarity: dedupSimilarity,
        proposal_id: dup.id,
        stage: recoveryDelivery.stage || dup.stage,
        delivery: recoveryDelivery,
        telegram_message_id: recoveryDelivery.telegram_message_id || null,
        cost_usd: 0,
      };
    }
    return {
      ok: true,
      deduplicated: true,
      dedup_mode: dedupMode,
      semantic_similarity: dedupSimilarity,
      proposal_id: dup.id,
      stage: dup.stage,
      delivery: {
        ok: true,
        delivered: false,
        deduplicated: true,
        status: 'ALREADY_DELIVERED_DEDUPLICATED',
        telegram_message_id: dupMeta.gate1_telegram_message_id || null,
      },
      telegram_message_id: dupMeta.gate1_telegram_message_id || null,
      cost_usd: 0,
    };
  }

  const fullMetadata = {
    ...(metadata && typeof metadata === 'object' ? metadata : {}),
    proposal_fingerprint: fingerprint,
    problem_or_opportunity_ar: String(problemOrOpportunityAr || cleanSummary).slice(0, 320),
    business_impact_ar: String(expectedBenefitAr || '').slice(0, 260),
    technical_feasibility_ar: String(technicalFeasibilityAr || '').slice(0, 260),
    required_resources_ar: String(requiredResourcesAr || '').slice(0, 180),
    risks_and_limitations_ar: String(risksAndLimitationsAr || '').slice(0, 260),
    pricing_tier: String(pricingTier || 'free'),
    estimated_cost_usd_monthly: Math.max(0, Number(estimatedCostUsdMonthly || 0)),
    auto_spend_allowed: false,
  };

  const created = await createForgeProposal(db, {
    channelId,
    lab: safeLab,
    titleAr: cleanTitle,
    summaryAr: cleanSummary,
    proposerEmployeeId,
    evidenceIds: Array.isArray(evidenceIds) ? evidenceIds : [],
    targetToolId,
    metadata: fullMetadata,
  });
  if (!created?.ok || !created.proposal_id) return { ok: false, code: created?.code || 'PROPOSAL_CREATE_FAILED', cost_usd: 0 };

  // Non-blocking immediate delivery: any Telegram outage/429 schedules durable retry without failing proposal creation!
  const delivery = await deliverForgeProposalToFounderImmediately(db, env, created.proposal_id, { fetchImpl, sendTelegram, nowMs })
    .catch((err) => ({ ok: true, delivered: false, retry_scheduled: true, status: 'DELIVERY_FAILED_RETRY_SCHEDULED', error: String(err?.message || err) }));

  return {
    ok: true,
    deduplicated: false,
    proposal_id: created.proposal_id,
    stage: delivery?.stage || 'GATE1_IDEA_PENDING',
    delivery,
    telegram_message_id: delivery?.telegram_message_id || null,
    cost_usd: 0,
  };
}

/**
 * Automatically delivers ALL legitimate pending/unnotified FORGE proposals (both `PROPOSAL`
 * and interrupted/429-queued `GATE1_IDEA_PENDING` rows with `founder_notified_at IS NULL`,
 * including historical pending proposals such as `FRG-PRP-8F796A3A`).
 * Zero daily cap, zero 24-hour wait, respects external Telegram HTTP 429 `retry_after`.
 */
export async function drainQueuedForgeProposalsToGate1(db, env = {}, {
  channelId = 'tamanina_space',
  fetchImpl = fetch,
  sendTelegram = true,
  limit = 20,
  nowMs = Date.now(),
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE', cost_usd: 0 };
  await ensureForgeTables(db);
  const safeLimit = Math.max(1, Math.min(50, Number(limit || 20)));
  const pendingRows = (await db.prepare(
    `SELECT * FROM omega_forge_proposals
      WHERE channel_id = ?
        AND stage IN ('PROPOSAL', 'GATE1_IDEA_PENDING')
        AND founder_notified_at IS NULL
        AND title_ar NOT LIKE 'اختبار حي%'
      ORDER BY created_at ASC
      LIMIT ?`
  ).bind(channelId, safeLimit).all().catch(() => ({ results: [] })))?.results || [];

  if (pendingRows.length === 0) {
    return {
      ok: true,
      status: 'NO_QUEUED_PROPOSALS',
      promoted_proposal_id: null,
      promoted_proposal_ids: [],
      delivered_count: 0,
      deliveries: [],
      cost_usd: 0,
    };
  }

  const deliveries = [];
  const promotedIds = [];
  let rateLimitedHit = false;
  for (const prop of pendingRows) {
    const dlv = await deliverForgeProposalToFounderImmediately(db, env, prop.id, {
      fetchImpl,
      sendTelegram,
      nowMs,
    }).catch((err) => ({ ok: false, delivered: false, proposal_id: prop.id, status: 'DELIVERY_ERROR', error: String(err?.message || err) }));
    deliveries.push(dlv);
    if (dlv?.delivered) promotedIds.push(prop.id);
    if (dlv?.rate_limited) {
      rateLimitedHit = true;
      break; // Respect Telegram's external retry_after immediately; remaining items stay queued for next tick
    }
  }

  const firstDelivered = deliveries.find((d) => d?.delivered) || deliveries[0] || null;
  return {
    ok: true,
    status: promotedIds.length > 0
      ? 'PROMOTED_TO_GATE1_IDEA_PENDING'
      : (rateLimitedHit ? 'TELEGRAM_RATE_LIMITED_RETRY_SCHEDULED' : (firstDelivered?.status || 'RETRY_SCHEDULED')),
    promoted_proposal_id: promotedIds[0] || null,
    promoted_proposal_ids: promotedIds,
    delivered_count: promotedIds.length,
    pending_scanned: pendingRows.length,
    rate_limited: rateLimitedHit,
    telegram_status: firstDelivered?.status || null,
    telegram_message_id: firstDelivered?.telegram_message_id || null,
    deliveries,
    cost_usd: 0,
  };
}


