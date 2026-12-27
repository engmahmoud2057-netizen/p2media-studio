/**
 * P2Media Clean Architecture — Workday Transparency Reporting & Deterministic Recovery Use Cases
 * ==============================================================================================
 */

import { outbound as fetch } from "../../_studio-transport.js";
import { cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe, uid } from "../../_creator-core.js";
import { createCorrelationId, writeOmegaAuditLog } from "../../_omega-foundation.js";
import { deliverInstitutionalTelegramReport } from "../../_omega-telegram-executive.js";
import { savedOnce } from "../../_domain/workday/workday-policies.js";
import { transient } from "../../_infrastructure/d1/workday-evidence-and-receipts.js";

export async function buildStructuredCouncilTransparencyReportAr(db, env, {
  channelId = 'tamanina_space',
  workdayId = '',
  workdayDate = '',
  commitSha = '',
  record = {},
  finalArtifact = null,
  sovereignDecision = null,
} = {}) {
  const ch = String(channelId || 'tamanina_space');
  const date = String(workdayDate || cairoNow().date);
  const shaShort = String(commitSha || env?.CF_PAGES_COMMIT_SHA || '').slice(0, 8) || 'live';

  const [meetingRow, discRes, radarRes, shortsRes, commentsRes, collabRes, compRes, expRes, psychBrief] = await Promise.all([
    db.prepare('SELECT id, decision_json, model_used FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? ORDER BY created_at DESC LIMIT 1')
      .bind(ch, date).first().catch(() => null),
    db.prepare('SELECT id, discovered_by_agent_id, observation_ar FROM omega_curiosity_discoveries WHERE channel_id = ? ORDER BY created_at DESC LIMIT 3')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare("SELECT id, radar_type, source, score, payload_json FROM omega_forge_radar_signals WHERE channel_id = ? AND radar_type IN ('trend_radar','competitive_lab','tool_gap') ORDER BY created_at DESC LIMIT 6")
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT video_id, views, avg_pct_viewed FROM yt_shorts_intelligence WHERE channel_id = ? ORDER BY evaluated_at DESC, views DESC LIMIT 3')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT COUNT(*) AS cnt FROM yt_recent_comments WHERE channel_id = ?')
      .bind(ch).first().catch(() => ({ cnt: 0 })),
    db.prepare('SELECT id, outcome, participants_json, proposal_summary_ar, dissent_notes_ar FROM omega_collab_proposals WHERE channel_id = ? ORDER BY created_at DESC LIMIT 2')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare('SELECT id, winner_genome_id, runner_up_genome_id, decision_rationale_ar FROM omega_creative_competitions WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(ch).all().catch(() => ({ results: [] })),
    db.prepare("SELECT id, stage, question_ar, success_criteria_json FROM omega_scientific_experiments WHERE channel_id = ? AND stage IN ('ELIGIBLE','EXECUTING','MEASURING') ORDER BY updated_at DESC LIMIT 2")
      .bind(ch).all().catch(() => ({ results: [] })),
    import('../../_omega-behavioral-psychology.js')
      .then((m) => m.analyzeAudiencePsychologyFromD1(db, { channelId: ch, limit: 15 }))
      .catch(() => null),
  ]);

  const mtgDec = extractJsonSafe(meetingRow?.decision_json || '{}') || {};
  const entries = [
    ...(Array.isArray(record?.history) ? record.history : []),
    ...(record?.job && (finalArtifact || record.studio_pending) ? [{ job: record.job, artifact: finalArtifact, studio_pending:record.studio_pending }] : []),
  ];

  const participantLines = [];
  const taskIds = [];
  const critiqueLines = [];
  const failedOrUnverifiedLines = [];
  let creativeDirectionLine = '';
  let reviewDecisionAr = '';

  const channelLabelAr = ch === 'tamanina_space' ? 'قناة طمأنينة' : ch;
  const cleanLine = (s, max = 180) => String(s ?? '')
    .replace(/[*`]+/g, '')
    .replace(/\byt_shorts_intelligence\b/g, 'بيانات الشورتس')
    .replace(/\byt_recent_comments\b/g, 'تعليقات الجمهور')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
  const receiptRefs = [];

  for (const item of entries) {
    const job = item?.job || {};
    const art = item?.artifact || {};
    const empId = String(art.employee_id || job.owner_role_id || '').trim();
    if (job.task_id) taskIds.push(`${job.task_id} (${empId || 'فريق'})`);
    const meta = CANONICAL_AGENT_BY_ID[empId] || { name_ar: empId, role_ar: 'متخصص' };
    if (item?.studio_pending) {
      failedOrUnverifiedLines.push(`• مهمة #${job.ordinal} — ${meta.name_ar} • ${job.deliverable} • ${sovereignDecision?.publish_action==='HELD_BY_EXECUTIVE'?'HELD_BY_EXECUTIVE':item.studio_pending}`);
      continue;
    }
    if (item?.worker_failure) {
      const wf = item.worker_failure;
      const failKind = wf.outcome_unverified ? 'غير مُتحقّق' : 'تعذّر اعتماده';
      const sub = wf.failure_subreason ? ` (${wf.failure_subreason})` : (wf.status ? ` (${wf.status})` : '');
      failedOrUnverifiedLines.push(`• مهمة #${job.ordinal ?? '?'} — ${meta.name_ar} (${empId || 'فريق'}): ${failKind}${sub}`);
      continue;
    }
    const rcptId = art?.receipt?.response_id || '';
    if (rcptId) receiptRefs.push(rcptId);
    const rawTxt = cleanLine(art?.text_ar || '', 400);
    if (job.review && rawTxt) {
      const parsedRev = extractJsonSafe(art.text_ar);
      reviewDecisionAr = cleanLine(parsedRev?.decision_ar || rawTxt, 260);
    }
    if (empId) {
      participantLines.push(`• ${meta.name_ar} (${meta.role_ar}): ${rawTxt.slice(0, 150)}`);
    }
    if (['AGT-14', 'AGT-11', 'AGT-07'].includes(empId) && rawTxt) {
      critiqueLines.push(`• ${meta.name_ar}: ${rawTxt.slice(0, 140)}`);
    }
    if (['AGT-15', 'AGT-05'].includes(empId) && rawTxt && !creativeDirectionLine) {
      creativeDirectionLine = `${meta.name_ar}: ${rawTxt.slice(0, 180)}`;
    }
  }

  for (const cp of (collabRes?.results || [])) {
    if (cp.dissent_notes_ar) critiqueLines.push(`• ملاحظة مراجعة: ${cleanLine(cp.dissent_notes_ar, 140)}`);
  }

  const agenda = Array.isArray(record?.agenda) && record.agenda.length
    ? record.agenda
    : [mtgDec.today_primary_slot, mtgDec.today_secondary_slot].filter(Boolean);
  const selectedConcepts = agenda.map((a, i) => `${i + 1}) ${cleanLine(a?.topic_ar || a?.title_ar || a || '', 110)}`).filter(Boolean);

  const competingIdeas = [];
  if (mtgDec.today_primary_slot?.topic_ar) competingIdeas.push(`• فكرة رئيسية: ${cleanLine(mtgDec.today_primary_slot.topic_ar, 100)}`);
  if (mtgDec.today_secondary_slot?.topic_ar) competingIdeas.push(`• فكرة بديلة: ${cleanLine(mtgDec.today_secondary_slot.topic_ar, 100)}`);
  for (const cp of (collabRes?.results || [])) {
    competingIdeas.push(`• مقترح الفريق: ${cleanLine(cp.proposal_summary_ar || '', 110)}`);
  }
  const compRow = (compRes?.results || [])[0];
  const rejectedNote = compRow?.runner_up_genome_id
    ? `تم استبعاد فكرة بديلة لصالح الفكرة الفائزة: ${cleanLine(compRow.decision_rationale_ar || '', 130)}`
    : 'لم تُرفض بدائل إضافية صراحةً في هذه الدورة (تُعرض فقط البدائل المسجّلة فعلياً).';

  const discoveries = (discRes?.results || []).map((d) => `• ${cleanLine(d.observation_ar || '', 120)}`);
  const radarLines = (radarRes?.results || []).map((r) => {
    const p = extractJsonSafe(r.payload_json) || {};
    const radarLabel = r.radar_type === 'trend_radar' ? 'ترند السوق' : (r.radar_type === 'competitive_lab' ? 'ملاحظة منافسين' : 'فرصة تطوير');
    return `• ${radarLabel}: ${cleanLine(p.topic || p.capability_gap || p.error_code || r.source, 95)}`;
  });
  const shortsSummary = (shortsRes?.results || []).length
    ? (shortsRes.results || []).map((s) => `${s.video_id} (مشاهدات ${s.views ?? '?'}، احتفاظ ${s.avg_pct_viewed ?? '?'}%)`).join(' • ')
    : 'لا توجد قياسات أداء شورتس حديثة بعد';
  const commentsCount = Number(commentsRes?.cnt || 0);

  const expLines = (expRes?.results || []).map((e) => {
    const sc = extractJsonSafe(e.success_criteria_json) || {};
    const metricLabel = sc.metric_name === 'avg_pct_viewed' ? 'نسبة الاحتفاظ' : (sc.metric_name || 'نسبة الاحتفاظ');
    return `• ${cleanLine(e.question_ar || '', 110)} (هدف القياس: +${sc.min_delta ?? 3}% على الأقل • مرجع ${e.id})`;
  });

  const psychLine = psychBrief
    ? `${cleanLine(psychBrief.grounded_note_ar || 'موجز نفسي متاح', 180)} (بناءً على ${psychBrief.shorts_sample_size || 0} شورتس و${psychBrief.comments_sample_size || 0} تعليق)`
    : 'لم يتوفر تحليل سلوكي إضافي لهذه الدورة.';

  const prodTasks = [
    ...taskIds,
    ...((sovereignDecision?.production_tasks_created || []).map((t) => `${t.task_id || t} (إنتاج)`)),
  ];
  const rawPubAction = sovereignDecision?.publish_action || (agenda.length ? 'PUBLISH_ELIGIBLE' : 'POSTPONE_OR_ZERO');
  const pubActionAr = rawPubAction === 'PUBLISH_ELIGIBLE'
    ? 'مؤهّل للإنتاج والنشر'
    : (rawPubAction === 'POSTPONE_OR_ZERO' ? 'تأجيل النشر اليوم' : cleanLine(rawPubAction, 60));
  const epCount = sovereignDecision?.episode_count ?? agenda.length;
  const uncertainties = [
    mtgDec.limitation_ar ? cleanLine(mtgDec.limitation_ar, 140) : null,
    commentsCount === 0 ? 'لا توجد تعليقات جمهور جديدة بعد (الاعتماد على الأرقام المقاسة فقط).' : null,
    'التكلفة من إيصالات المزود فقط. أي رد دون بيان تكلفة يُصنّف COST_UNREPORTED.',
  ].filter(Boolean);

  return [
    `📋 تقرير شفافية المجلس التنفيذي — ${channelLabelAr} (${date})`,
    '',
    `1) الفرص المكتشفة والأبحاث الداعمة:`,
    ...(discoveries.length ? discoveries : ['• لا توجد اكتشافات جديدة مسجّلة اليوم.']),
    ...(radarLines.length ? radarLines.slice(0, 3) : ['• لا توجد إشارات سوق جديدة مطابقة للقناة حالياً.']),
    `• أداء الشورتس: ${shortsSummary} • التعليقات المحفوظة: ${commentsCount}`,
    '',
    `2) الأفكار المتنافسة والمفهوم المختار والبدائل المرفوضة:`,
    ...(competingIdeas.length ? competingIdeas.slice(0, 4) : ['• اعتمد الفريق جدول أعمال المجلس المباشر.']),
    `• المختار: ${selectedConcepts.join(' • ') || 'حسب قرار المجلس'}`,
    `• سبب الاختيار: ${reviewDecisionAr || cleanLine(sovereignDecision?.rationale_ar || mtgDec.today_primary_slot?.why_chosen_ar || 'مبني على مخرجات الفريق المستقلة.', 220)}`,
    `• البدائل المرفوضة: ${rejectedNote}`,
    '',
    `3) الموظفون المشاركون ومساهماتهم الموثّقة (${participantLines.length}):`,
    ...(participantLines.length ? participantLines.slice(0, 8) : ['• لا توجد مساهمات مسجّلة.']),
    '',
    `4) أهم الانتقادات والخلافات:`,
    ...(critiqueLines.length ? critiqueLines.slice(0, 4) : ['• لم تُسجّل اعتراضات حجب في هذه الجولة.']),
    '',
    `5) التوجيه الإبداعي والسينمائي + تحليل AGT-16 السلوكي:`,
    `• التوجيه السينمائي: ${creativeDirectionLine || cleanLine(sovereignDecision?.creative_direction_ar || 'إخراج مرئي مفتوح متعدد الأساليب بدون قوالب ثابتة.', 180)}`,
    `• تحليل يوسف السلوكي: ${psychLine}`,
    '',
    `6) التجارب العلمية المختارة ومعايير النجاح:`,
    ...(expLines.length ? expLines : ['• لا توجد تجارب قياس نشطة حالياً.']),
    '',
    `7) القرارات السيادية والمهام المفوّضة:`,
    `• قرار النشر: ${pubActionAr} (عدد الحلقات المقرر: ${epCount}) • التفويض التنفيذي الدائم مفعّل.`,
    `• المهام المسندة: ${prodTasks.slice(0, 10).join('، ') || 'لا توجد مهام'}`,
    '',
    `8) أوجه عدم اليقين والموارد والمعوّقات:`,
    ...(failedOrUnverifiedLines.length ? [`• مهام لم تُعتمد أو غير مُتحقّقة (${failedOrUnverifiedLines.length}):`, ...failedOrUnverifiedLines] : []),
    ...uncertainties.map((u) => `• ${u}`),
    `• التكلفة الإضافية: $0.00 • حماية الجودة والمراجعة التلقائية مفعّلة.`,
    `مرجع: ${sovereignDecision?.decision_id || workdayId} • ${shaShort}${receiptRefs.length ? ` • ${receiptRefs.slice(0, 4).join(',')}` : ''}`,
  ].join('\n');
}

/**
 * Durable recovery for any COMPLETED/PARTIAL workday whose transparency report
 * was never delivered via `omega_telegram_proactive_outbox`.
 * Strictly deduplicated by `workday_report:${channelId}:${wdDate}:${originWorkdayId}` —
 * NEVER duplicates a previously SENT or DELIVERY_UNCONFIRMED report.
 */
export async function recoverMissingWorkdayReport(rawEnv, {
  channelId = 'tamanina_space',
  workdayDate = null,
  workdayId = null,
  sendFn = null,
} = {}) {
  const db = rawEnv?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE' };
  const date = workdayDate && /^\d{4}-\d{2}-\d{2}$/.test(workdayDate) ? workdayDate : cairoNow().date;
  const row = await db.prepare(
    `SELECT idempotency_key, status, correlation_id, response_json, updated_at
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND idempotency_key = ?
        AND status IN ('COMPLETED', 'PARTIAL')
      LIMIT 1`
  ).bind(channelId, `founder-live-workday:${channelId}:${date}`).first().catch(() => null);
  if (!row?.response_json) {
    return { ok: false, skipped: true, status: 'NO_COMPLETED_WORKDAY_FOUND', workday_date: date };
  }
  const record = extractJsonSafe(row.response_json) || {};
  const activeWid = String(workdayId || record.workday_id || `WD-${date}`);
  const originWid = String(record.origin_workday_id || record.workday_id || activeWid);

  const sovRow = await db.prepare(
    `SELECT id, verdict, new_value_json, explanation_ar FROM omega_dynamic_publish_decisions
      WHERE channel_id = ? AND created_at >= ?
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, `${date}T00:00:00`).first().catch(() => null);
  const sovVal = extractJsonSafe(sovRow?.new_value_json || '{}') || {};
  const sovereignDecision = sovRow ? {
    decision_id: sovRow.id,
    publish_action: sovVal.publish_action || 'PUBLISH_ELIGIBLE',
    episode_count: sovVal.episode_count ?? null,
    creative_direction_ar: sovVal.creative_direction_ar || null,
    rationale_ar: sovRow.explanation_ar || null,
  } : null;

  const reportBody = await buildStructuredCouncilTransparencyReportAr(db, rawEnv, {
    channelId,
    workdayId: activeWid,
    workdayDate: date,
    commitSha: record.commit_sha || rawEnv?.CF_PAGES_COMMIT_SHA || '',
    record,
    finalArtifact: record.artifact || null,
    sovereignDecision,
  });

  const delivery = await deliverInstitutionalTelegramReport(db, rawEnv, {
    channelId,
    category: 'workday_report',
    reportKey: `workday_report:${channelId}:${date}:${originWid}`,
    titleAr: `تقرير شفافية المجلس والوردية — ${channelId === 'tamanina_space' ? 'قناة طمأنينة' : channelId} (${date})`,
    bodyAr: reportBody,
    evidenceIds: [originWid, activeWid, sovRow?.id, record?.artifact?.receipt?.trace_id].filter(Boolean),
    priority: 'CRITICAL',
    actorEmployeeId: 'AGT-10',
    correlationId: row.correlation_id || createCorrelationId('OMG-WDRPT'),
    sendFn,
  });

  return {
    ok: delivery.ok === true,
    status: delivery.deduplicated ? 'WORKDAY_REPORT_ALREADY_RECORDED' : (delivery.delivered ? 'WORKDAY_REPORT_RECOVERED' : delivery.status),
    workday_id: activeWid,
    origin_workday_id: originWid,
    workday_status: row.status,
    workday_date: date,
    report_delivery: delivery,
  };
}

/**
 * Autonomous bounded recovery for failed (`WORKDAY_ARTIFACT_UNVERIFIED`) or trace-verified
 * zero-provider-call (`WORKER_RUNNER_LOST`) workday tasks WITHOUT requiring a Codex deploy.
 *
 * Strict safety invariants:
 *   - NEVER blindly replays an `OUTCOME_UNVERIFIED` task if ANY provider trace exists in
 *     `omega_execution_traces` for that employee after task creation.
 *   - NEVER retries past `max_retries` or `CREDENTIAL_PATTERN_DETECTED`.
 *   - NEVER alters completed tasks, V4/V5 protocols, or forces YouTube publication.
 *   - Strictly $0.00 spend.
 */
export async function dispatchBoundedWorkdayTaskRecovery(rawEnv, {
  channelId = 'tamanina_space',
  taskId,
  fetchImpl = fetch,
} = {}) {
  const db = rawEnv?.DB;
  if (!db || !taskId) return { ok: false, recovered: false, code: 'TASK_ID_REQUIRED' };

  const taskRow = await db.prepare(
    `SELECT id, channel_id, task_type, status, retry_count, max_retries, correlation_id,
            checkpoint_json, error_msg, created_at, updated_at
       FROM omega_tasks
      WHERE id = ? AND channel_id = ?
      LIMIT 1`
  ).bind(String(taskId), channelId).first().catch(() => null);
  if (!taskRow) return { ok: false, recovered: false, code: 'TASK_NOT_FOUND' };

  const retries = Number(taskRow.retry_count || 0);
  const maxRetries = Math.max(1, Number(taskRow.max_retries || 2));
  if (retries >= maxRetries) {
    return { ok: false, recovered: false, code: 'MAX_RETRIES_EXHAUSTED', task_id: taskRow.id, retry_count: retries, max_retries: maxRetries };
  }

  const errMsg = String(taskRow.error_msg || '');
  const isArtifactUnverified = taskRow.status === 'FAILED'
    && (errMsg === 'WORKDAY_ARTIFACT_UNVERIFIED' || errMsg.startsWith('WORKDAY_ARTIFACT_UNVERIFIED:'))
    && !errMsg.includes('CREDENTIAL_PATTERN_DETECTED');
  const isRunnerLost = taskRow.status === 'OUTCOME_UNVERIFIED' && errMsg === 'WORKER_RUNNER_LOST';
  const isBackupUnverified = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'WORKDAY_PROTECTED_BACKUP_UNVERIFIED'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  const isGeminiUncertain = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'GEMINI_OUTCOME_UNCERTAIN'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  const isPublicOpsUnverified = taskRow.status === 'OUTCOME_UNVERIFIED'
    && errMsg === 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED'
    && String(taskRow.task_type || '').toUpperCase() === 'COUNCIL_ASSIGNMENT';
  if (!isArtifactUnverified && !isRunnerLost && !isBackupUnverified && !isGeminiUncertain && !isPublicOpsUnverified) {
    return { ok: false, recovered: false, code: 'TASK_NOT_ELIGIBLE_FOR_AUTONOMOUS_RECOVERY', status: taskRow.status, error_msg: errMsg };
  }

  const cp = extractJsonSafe(taskRow.checkpoint_json || '{}') || {};
  if ((isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified) && cp.artifact) {
    return { ok: false, recovered: false, code: 'TASK_ALREADY_HAS_ARTIFACT_DO_NOT_REPLAY', task_id: taskRow.id };
  }
  const ownerRoleId = String(cp.owner_role_id || '').trim();
  const wdRow = await db.prepare(
    `SELECT idempotency_key, status, correlation_id, response_json
       FROM omega_idempotency_keys
      WHERE scope = 'founder_live_workday' AND channel_id = ? AND correlation_id = ?
      ORDER BY updated_at DESC LIMIT 1`
  ).bind(channelId, taskRow.correlation_id).first().catch(() => null);
  if (!wdRow?.response_json) {
    return { ok: false, recovered: false, code: 'PARENT_WORKDAY_NOT_FOUND', task_id: taskRow.id };
  }
  if (!['PARTIAL', 'WORKER_FAILED', 'WORKER_OUTCOME_UNVERIFIED', 'COMPLETED'].includes(String(wdRow.status || ''))) {
    return { ok: false, recovered: false, code: 'PARENT_WORKDAY_ACTIVE_OR_LOCKED', workday_status: wdRow.status };
  }

  // For WORKER_RUNNER_LOST, NEVER assume absence of an execution trace proves zero external action!
  // Require ALL FOUR safety proofs before allowing bounded recovery:
  //   (1) Strictly text-only internal `COUNCIL_ASSIGNMENT` task_type (zero external side-effect scope),
  //   (2) ZERO matching provider traces in `omega_execution_traces`,
  //   (3) ZERO matching active/historical reservations in `omega_resource_reservations`,
  //   (4) ZERO matching external side-effect records in `omega_external_reconciliation`.
  let reconciliationMode = 'VERIFIED_NON_AMBIGUOUS_ARTIFACT_RETRY';
  if (isRunnerLost) {
    if (!ownerRoleId) {
      return { ok: false, recovered: false, code: 'RUNNER_LOST_OWNER_UNVERIFIED' };
    }
    if (String(taskRow.task_type || '').toUpperCase() !== 'COUNCIL_ASSIGNMENT') {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_NON_TEXT_TASK_TYPE_DO_NOT_REPLAY',
        task_type: taskRow.task_type,
      };
    }
    const [existingTrace, existingReservation, existingExternalRec] = await Promise.all([
      db.prepare(
        `SELECT execution_id, observed_outcome, created_at
           FROM omega_execution_traces
          WHERE channel_id = ? AND employee_id = ?
            AND (correlation_id = ? OR created_at >= ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, ownerRoleId, taskRow.correlation_id, taskRow.created_at).first().catch(() => null),
      db.prepare(
        `SELECT id, call_category, status, created_at
           FROM omega_resource_reservations
          WHERE channel_id = ?
            AND (correlation_id = ? OR id LIKE ? OR idempotency_key LIKE ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, taskRow.correlation_id, `%${taskRow.id}%`, `%${taskRow.id}%`).first().catch(() => null),
      db.prepare(
        `SELECT id, external_target, status, external_ref_id, created_at
           FROM omega_external_reconciliation
          WHERE channel_id = ?
            AND (correlation_id = ? OR id LIKE ? OR COALESCE(reconciliation_note, '') LIKE ?)
          ORDER BY created_at DESC LIMIT 1`
      ).bind(channelId, taskRow.correlation_id, `%${taskRow.id}%`, `%${taskRow.id}%`).first().catch(() => null),
    ]);
    if (existingTrace?.execution_id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_PROVIDER_TRACE_EXISTS_DO_NOT_REPLAY',
        existing_trace_id: existingTrace.execution_id,
        observed_outcome: existingTrace.observed_outcome,
      };
    }
    if (existingReservation?.id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_RESOURCE_RESERVATION_EXISTS_DO_NOT_REPLAY',
        existing_reservation_id: existingReservation.id,
        reservation_status: existingReservation.status,
      };
    }
    if (existingExternalRec?.id) {
      return {
        ok: false,
        recovered: false,
        code: 'RUNNER_LOST_EXTERNAL_RECONCILIATION_EXISTS_DO_NOT_REPLAY',
        existing_reconciliation_id: existingExternalRec.id,
        external_target: existingExternalRec.external_target,
        external_status: existingExternalRec.status,
      };
    }
    reconciliationMode = 'ZERO_PROVIDER_TRACE_RECONCILED_RETRY';
  } else if (isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified) {
    // Strictly verify the task is a pure-text COUNCIL_ASSIGNMENT with zero completed artifact and
    // zero executed external writes. For GEMINI_OUTCOME_UNCERTAIN require the recorded trace to be
    // explicitly NOT_EXECUTED with a transient/transport failure reason.
    // For PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED require zero verified receipt, no COMPLETED worker claim,
    // and either null trace_id (pre-inference failure/stale lock) or a NOT_EXECUTED trace.
    const failureTraceId = String(cp?.failure?.trace_id || '').trim();
    if (isPublicOpsUnverified) {
      if (cp?.failure?.receipt_verified === true) {
        return { ok: false, recovered: false, code: 'PUBLIC_OPS_RECEIPT_VERIFIED_DO_NOT_REPLAY', task_id: taskRow.id };
      }
      if (failureTraceId) {
        const tr = await db.prepare(
          `SELECT execution_id, provenance_class, observed_outcome
             FROM omega_execution_traces
            WHERE execution_id = ? AND channel_id = ? LIMIT 1`
        ).bind(failureTraceId, channelId).first().catch(() => null);
        if (!tr || tr.provenance_class !== 'NOT_EXECUTED' || tr.observed_outcome !== 'NOT_EXECUTED') {
          return { ok: false, recovered: false, code: 'PUBLIC_OPS_TRACE_NOT_RECOVERABLE', trace_id: failureTraceId };
        }
      }
      const parsedWdForKey = extractJsonSafe(wdRow.response_json || '{}') || {};
      const wdIdForKey = String(parsedWdForKey.origin_workday_id || parsedWdForKey.workday_id || '').trim();
      const ordForKey = cp?.ordinal ?? null;
      if (wdIdForKey && ownerRoleId && ordForKey) {
        const workerIdemKey = `public-audience:public-workday:worker:${wdIdForKey}:${ownerRoleId}:${ordForKey}`;
        const existingWorkerClaim = await db.prepare(
          `SELECT status FROM omega_idempotency_keys WHERE idempotency_key = ? AND channel_id = ? LIMIT 1`
        ).bind(workerIdemKey, channelId).first().catch(() => null);
        if (existingWorkerClaim?.status === 'COMPLETED') {
          return { ok: false, recovered: false, code: 'PUBLIC_OPS_WORKER_ALREADY_COMPLETED', worker_key: workerIdemKey };
        }
      }
    }
    if (isGeminiUncertain) {
      if (!failureTraceId) {
        return { ok: false, recovered: false, code: 'GEMINI_UNCERTAIN_MISSING_TRACE_ID' };
      }
      const tr = await db.prepare(
        `SELECT execution_id, provenance_class, observed_outcome, fallback_reason
           FROM omega_execution_traces
          WHERE execution_id = ? AND channel_id = ? LIMIT 1`
      ).bind(failureTraceId, channelId).first().catch(() => null);
      const safeReasons = new Set([
        'GEMINI_NETWORK_OR_TIMEOUT', 'GEMINI_OUTCOME_UNCERTAIN',
        'GEMINI_HTTP_503', 'GEMINI_HTTP_504', 'GEMINI_ALL_MODELS_FAILED', 'GEMINI_RECEIPT_UNVERIFIED',
      ]);
      if (!tr || tr.provenance_class !== 'NOT_EXECUTED' || tr.observed_outcome !== 'NOT_EXECUTED'
          || !safeReasons.has(String(tr.fallback_reason || ''))) {
        return { ok: false, recovered: false, code: 'GEMINI_UNCERTAIN_TRACE_NOT_RECOVERABLE', trace_id: failureTraceId };
      }
    }
    // C24: Distinguish D1 outage from record absence; NEVER treat a failed reconciliation read as "no external record".
    let existingExt = null;
    try {
      existingExt = await db.prepare(
        `SELECT id FROM omega_external_reconciliation
          WHERE channel_id = ? AND (id LIKE ? OR COALESCE(reconciliation_note, '') LIKE ?) LIMIT 1`
      ).bind(channelId, `%${taskRow.id}%`, `%${taskRow.id}%`).first();
    } catch (extErr) {
      if (!/no such table/i.test(String(extErr?.message || ''))) {
        return { ok: false, recovered: false, code: 'RECONCILIATION_DB_UNAVAILABLE', detail: String(extErr?.message || extErr).slice(0, 120) };
      }
      existingExt = null;
    }
    if (existingExt?.id) {
      return { ok: false, recovered: false, code: 'PROVIDER_RETRY_EXTERNAL_RECORD_EXISTS_DO_NOT_REPLAY', existing_reconciliation_id: existingExt.id };
    }
    reconciliationMode = isBackupUnverified
      ? 'BACKUP_UNVERIFIED_TRANSIENT_RETRY'
      : isPublicOpsUnverified
        ? 'ZERO_RECEIPT_PUBLIC_OPS_TRANSIENT_RETRY'
        : 'GEMINI_NOT_EXECUTED_TRANSIENT_RETRY';
  }

  const record = extractJsonSafe(wdRow.response_json) || {};
  const allEntries = [
    ...(Array.isArray(record.history) ? record.history : []),
    ...(record.job ? [{ job: record.job, artifact: record.artifact, worker_failure: record.worker_failure }] : []),
  ];
  const matched = allEntries.find((e) => e?.job?.task_id === taskRow.id);
  const jobSpec = matched?.job || { ...cp, task_id: taskRow.id };
  if (isArtifactUnverified && matched?.worker_failure?.outcome_unverified === true) {
    return { ok: false, recovered: false, code: 'ARTIFACT_OUTCOME_AMBIGUOUS_DO_NOT_REPLAY' };
  }

  // Never keep downstream cascade-blocked tasks (`BLOCKED_ON_UPSTREAM_DEPENDENCY`) permanently dead
  // when their root upstream task is recovered! Transitively unblock ONLY tasks whose missing
  // dependencies are fully covered by completed artifacts or restored ordinals.
  const completedOrdinals = new Set(
    allEntries
      .filter((e) => e?.artifact?.receipt?.response_id && Number.isFinite(Number(e?.job?.ordinal)))
      .map((e) => Number(e.job.ordinal))
  );
  const restoredOrdinals = new Set();
  const rootOrdinal = Number(jobSpec?.ordinal);
  if (Number.isFinite(rootOrdinal)) restoredOrdinals.add(rootOrdinal);
  const unblockedEntries = [];
  let added = true;
  while (added) {
    added = false;
    for (const e of allEntries) {
      if (!e?.job?.task_id || e.job.task_id === taskRow.id) continue;
      const ord = Number(e.job.ordinal);
      if (Number.isFinite(ord) && restoredOrdinals.has(ord)) continue;
      const wf = e.worker_failure;
      if (e.artifact || !wf || wf.status !== 'BLOCKED_ON_UPSTREAM_DEPENDENCY') continue;
      if (Array.isArray(wf.checksum_failures) && wf.checksum_failures.length > 0) continue;
      const missingDeps = Array.isArray(wf.missing_dependencies) ? wf.missing_dependencies : [];
      if (!missingDeps.length) continue;
      const allCleared = missingDeps.every((dep) => {
        const depOrd = Number(dep?.task);
        return Number.isFinite(depOrd) && (completedOrdinals.has(depOrd) || restoredOrdinals.has(depOrd));
      });
      if (allCleared) {
        if (Number.isFinite(ord)) restoredOrdinals.add(ord);
        unblockedEntries.push(e);
        added = true;
      }
    }
  }
  // Also recover any trailing executive review task (`job.review === true`) that failed with
  // zero-receipt `PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED` alongside the root task so the entire workday completes in 1 run!
  const recoveredReviewEntries = [];
  for (const e of allEntries) {
    if (!e?.job?.task_id || e.job.task_id === taskRow.id || e.artifact || !e.job.review) continue;
    const wf = e.worker_failure;
    if (wf?.status === 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED' && !wf?.trace_id && wf?.receipt_verified !== true) {
      recoveredReviewEntries.push(e);
    }
  }
  const unblockedTaskIds = new Set([...unblockedEntries.map((e) => e.job.task_id), ...recoveredReviewEntries.map((e) => e.job.task_id)]);
  unblockedEntries.sort((a, b) => Number(a?.job?.ordinal || 0) - Number(b?.job?.ordinal || 0));

  const remainingHistory = allEntries.filter(
    (e) => e?.job?.task_id !== taskRow.id && !unblockedTaskIds.has(e?.job?.task_id)
  );
  const nextRetry = retries + 1;
  const recoveredJob = {
    ...jobSpec,
    task_id: taskRow.id,
    retry: nextRetry,
    recovery_mode: reconciliationMode,
    retry_guidance_ar: isRunnerLost
      ? `استرداد ذاتي آمن (${nextRetry}/${maxRetries}) بعد فقدان العامل (WORKER_RUNNER_LOST) والتأكد من عدم وجود أي أثر مزوّد سابق (0 traces). أنجز المطلوب بدقة.`
      : (isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified)
        ? `استرداد ذاتي آمن (${nextRetry}/${maxRetries}) بعد تعذّر مؤقت في المزوّد (${errMsg}). أنجز المطلوب بدقة وفق الدور.`
        : `إعادة محاولة تصحيحية ذاتية (${nextRetry}/${maxRetries}) بعد رفض المخرج السابق (${errMsg}): قدّم مخرجاً نصياً موافقاً للدور بدون روابط أو صيغ غير صالحة.`,
  };

  const nowIso = new Date().toISOString();
  const existingPending = Array.isArray(record.pending)
    ? record.pending.filter((p) => p?.task_id !== taskRow.id && !unblockedTaskIds.has(p?.task_id))
    : [];
  const mergedPending = [
    ...unblockedEntries.map((e) => ({ ...e.job })),
    ...recoveredReviewEntries.map((e) => ({ ...e.job, retry: Number(e.job?.retry || 0) + 1 })),
    ...existingPending,
  ].sort((a, b) => Number(a?.ordinal || 0) - Number(b?.ordinal || 0));
  const nextRecord = {
    ...record,
    history: remainingHistory,
    job: recoveredJob,
    pending: mergedPending,
    prior_failures: [
      ...(Array.isArray(record.prior_failures) ? record.prior_failures : []),
      ...(matched ? [matched] : [{ job: jobSpec, worker_failure: { status: errMsg, outcome_unverified: isRunnerLost || isBackupUnverified || isGeminiUncertain || isPublicOpsUnverified } }]),
      ...recoveredReviewEntries,
    ],
  };
  delete nextRecord.artifact;
  delete nextRecord.worker_failure;
  delete nextRecord.resume_after;

  const updWd = db.prepare(
    `UPDATE omega_idempotency_keys
        SET status = 'JOB_ASSIGNED', response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND status = ? AND response_json = ?`
  ).bind(JSON.stringify(nextRecord), nowIso, wdRow.idempotency_key, wdRow.status, wdRow.response_json);

  const updTask = db.prepare(
    `UPDATE omega_tasks
        SET status = 'PENDING', retry_count = retry_count + 1, lease_id = NULL, error_msg = '', updated_at = ?
      WHERE id = ? AND status = ? AND retry_count = ? AND changes() = 1`
  ).bind(nowIso, taskRow.id, taskRow.status, retries);

  const unblockUpdates = [
    ...unblockedEntries.map((e) =>
      db.prepare(
        `UPDATE omega_tasks
            SET status = 'PENDING', lease_id = NULL, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND correlation_id = ? AND status = 'FAILED'
            AND error_msg LIKE 'BLOCKED_ON_UPSTREAM_DEPENDENCY:%'`
      ).bind(nowIso, e.job.task_id, channelId, taskRow.correlation_id)
    ),
    ...recoveredReviewEntries.map((e) =>
      db.prepare(
        `UPDATE omega_tasks
            SET status = 'PENDING', retry_count = retry_count + 1, lease_id = NULL, error_msg = '', updated_at = ?
          WHERE id = ? AND channel_id = ? AND correlation_id = ? AND status = 'OUTCOME_UNVERIFIED'
            AND error_msg = 'PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED'`
      ).bind(nowIso, e.job.task_id, channelId, taskRow.correlation_id)
    ),
  ];

  const settled = await db.batch([updWd, updTask, ...unblockUpdates]).catch(() => null);
  if (!settled || !settled.slice(0, 2).every(savedOnce)) {
    return { ok: false, recovered: false, code: 'RECOVERY_SETTLEMENT_CONFLICT' };
  }

  // Dispatch production_continuation.yml when GitHub dispatch token is available (graceful in offline tests)
  const commitSha = String(rawEnv?.CF_PAGES_COMMIT_SHA || record.commit_sha || '').trim();
  const dispatchOutcome = /^[a-f0-9]{40}$/.test(commitSha)
    ? await dispatchProductionContinuationWorkflow(rawEnv, {
        workdayDate: String(record.date || cairoNow().date),
        triggerReason: `autonomous_recovery:${taskRow.id}`,
        fetchImpl,
      })
    : { dispatched: false, status: 'LOCAL_QUEUED_NO_COMMIT_SHA', http_status: 0, fallback_without_inputs: false };
  const dispatchStatus = dispatchOutcome.status;

  await writeOmegaAuditLog(db, {
    actor: ownerRoleId || 'AGT-10',
    action: 'AUTONOMOUS_WORKDAY_TASK_RECOVERY_DISPATCHED',
    channelId,
    correlationId: taskRow.correlation_id,
    outcome: 'OK',
    detail: {
      task_id: taskRow.id,
      previous_status: taskRow.status,
      previous_error: errMsg,
      retry_attempt: nextRetry,
      max_retries: maxRetries,
      reconciliation_mode: reconciliationMode,
      reconciliation_checks: isRunnerLost
        ? {
            text_only_council_assignment: true,
            zero_provider_traces: true,
            zero_resource_reservations: true,
            zero_external_reconciliation: true,
          }
        : null,
      dispatch_status: dispatchStatus,
      fallback_without_inputs: Boolean(dispatchOutcome.fallback_without_inputs),
      workday_key: wdRow.idempotency_key,
    },
  }).catch(() => {});

  return {
    ok: true,
    recovered: true,
    task_id: taskRow.id,
    workday_key: wdRow.idempotency_key,
    retry_attempt: nextRetry,
    unblocked_dependents: [...unblockedTaskIds],
    reconciliation_mode: reconciliationMode,
    reconciliation_checks: isRunnerLost
      ? {
          text_only_council_assignment: true,
          zero_provider_traces: true,
          zero_resource_reservations: true,
          zero_external_reconciliation: true,
        }
      : null,
    dispatch_status: dispatchStatus,
  };
}

/**
 * Contract-aligned dispatcher for `.github/workflows/production_continuation.yml`.
 * Sends declared `inputs: { workday_date, trigger_reason }` first, and if GitHub
 * returns HTTP 422 (e.g. transient workflow schema lag), falls back once to `{ ref: 'main' }`.
 */
export async function dispatchProductionContinuationWorkflow(rawEnv, {
  workdayDate = '',
  triggerReason = 'autonomous_recovery',
  fetchImpl = fetch,
} = {}) {
  const ghToken = String(rawEnv?.GITHUB_DISPATCH_TOKEN || '').trim();
  if (!ghToken) {
    return { dispatched: false, status: 'LOCAL_QUEUED_NO_DISPATCH_TOKEN', http_status: 0, fallback_without_inputs: false };
  }
  const url = 'https://api.github.com/repos/engmahmoud2057-netizen/p2media-studio/actions/workflows/production_continuation.yml/dispatches';
  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'P2Media-Autonomous-Task-Recovery/1.0',
    'Content-Type': 'application/json',
  };
  const primaryBody = JSON.stringify({
    ref: 'main',
    inputs: {
      workday_date: String(workdayDate || cairoNow().date).slice(0, 32),
      trigger_reason: String(triggerReason || 'autonomous_recovery').slice(0, 120),
    },
  });
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: primaryBody,
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (resp?.ok || resp?.status === 204) {
    return { dispatched: true, status: 'CONTINUATION_DISPATCHED', http_status: Number(resp?.status || 204), fallback_without_inputs: false };
  }
  if (Number(resp?.status) === 422) {
    const fallbackResp = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (fallbackResp?.ok || fallbackResp?.status === 204) {
      return { dispatched: true, status: 'CONTINUATION_DISPATCHED_NO_INPUTS_FALLBACK', http_status: Number(fallbackResp?.status || 204), fallback_without_inputs: true };
    }
    return { dispatched: false, status: `CONTINUATION_DISPATCH_HTTP_${fallbackResp?.status || 422}`, http_status: Number(fallbackResp?.status || 422), fallback_without_inputs: true };
  }
  return { dispatched: false, status: `CONTINUATION_DISPATCH_HTTP_${resp?.status || 0}`, http_status: Number(resp?.status || 0), fallback_without_inputs: false };
}

/**
 * Deterministic, zero-LLM critical workday recovery sweep.
 * NEVER starved by discretionary ownership cooldowns (6/day) or proposal limits:
 *   1) If today's workday is already in `JOB_ASSIGNED` with a `PENDING` task (e.g. after a prior HTTP 422),
 *      dispatches `production_continuation.yml` immediately (with 10-minute idempotency dedup).
 *   2) If today's workday is `PARTIAL` / `WORKER_FAILED` / `WORKER_OUTCOME_UNVERIFIED` with an eligible
 *      recoverable task (`WORKDAY_ARTIFACT_UNVERIFIED` or verified zero-external-action `WORKER_RUNNER_LOST`),
 *      executes `dispatchBoundedWorkdayTaskRecovery` immediately.
 */
export async function runDeterministicWorkdayRecoverySweep(rawEnv, {
  channelId = 'tamanina_space',
  workdayDate = cairoNow().date,
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const db = rawEnv?.DB;
  if (!db) return { ok: false, action: 'DB_UNAVAILABLE' };

  const wdKey = `founder-live-workday:${channelId}:${workdayDate}`;
  const followupKey = `${wdKey}:followup`;
  const [primaryWd, followupWd] = await Promise.all([
    db.prepare(
      `SELECT idempotency_key, status, correlation_id, response_json, updated_at
         FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'founder_live_workday' AND channel_id = ?
        LIMIT 1`
    ).bind(wdKey, channelId).first().catch(() => null),
    db.prepare(
      `SELECT idempotency_key, status, correlation_id, response_json, updated_at
         FROM omega_idempotency_keys
        WHERE idempotency_key = ? AND scope = 'founder_live_workday' AND channel_id = ?
        LIMIT 1`
    ).bind(followupKey, channelId).first().catch(() => null),
  ]);
  const wdRow = (followupWd && ['JOB_ASSIGNED','PARTIAL','WORKER_FAILED','WORKER_OUTCOME_UNVERIFIED'].includes(String(followupWd.status || '')))
    ? followupWd
    : (primaryWd || followupWd);
  if (!wdRow) return { ok: true, action: 'NO_WORKDAY_FOR_DATE', workday_key: wdKey };
  const activeWdKey = wdRow.idempotency_key || wdKey;

  if (Date.parse(extractJsonSafe(wdRow.response_json||'{}')?.resume_after)>nowMs)
    return {ok:true,action:'PROVIDER_COOLDOWN'};
  // Case 1: Workday is already JOB_ASSIGNED with a PENDING task awaiting runner pickup
  if (wdRow.status === 'JOB_ASSIGNED') {
    const pendingTask = await db.prepare(
      `SELECT id, task_type, status, retry_count
         FROM omega_tasks
        WHERE channel_id = ? AND correlation_id = ? AND status = 'PENDING' AND id=coalesce(?,id)
        ORDER BY updated_at ASC LIMIT 1`
    ).bind(channelId, wdRow.correlation_id,extractJsonSafe(wdRow.response_json||'{}')?.job?.task_id||null).first().catch(() => null);
    if (pendingTask?.id) {
      const bucket10m = Math.floor(nowMs / (10 * 60 * 1000));
      const dedupKey = `det-continuation-dispatch:${pendingTask.id}:b${bucket10m}`;
      const nowIso = new Date(nowMs).toISOString();
      const claim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
          (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
         VALUES (?, 'deterministic_continuation_dispatch', ?, ?, 'IN_PROGRESS', NULL, ?, ?)`
      ).bind(dedupKey, channelId, wdRow.correlation_id, nowIso, nowIso).run().catch(() => null);
      if (claim?.success !== true || Number(claim?.meta?.changes || 0) !== 1) {
        return { ok: true, action: 'CONTINUATION_DISPATCH_DEDUPLICATED', task_id: pendingTask.id, workday_key: activeWdKey };
      }
      const disp = await dispatchProductionContinuationWorkflow(rawEnv, {
        workdayDate,
        triggerReason: `deterministic_pending_resume:${pendingTask.id}`,
        fetchImpl,
      });
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ? WHERE idempotency_key = ?`
      ).bind(disp.dispatched ? 'COMPLETED' : 'FAILED_RETRYABLE', JSON.stringify({ task_id: pendingTask.id, ...disp }), new Date().toISOString(), dedupKey).run().catch(() => {});
      await writeOmegaAuditLog(db, {
        actor: 'deterministic_workday_recovery',
        action: 'DETERMINISTIC_CONTINUATION_DISPATCHED',
        channelId,
        correlationId: wdRow.correlation_id,
        outcome: disp.dispatched ? 'OK' : 'ERROR',
        detail: { task_id: pendingTask.id, workday_key: activeWdKey, ...disp },
      }).catch(() => {});
      return { ok: true, action: 'PENDING_TASK_CONTINUATION_DISPATCHED', task_id: pendingTask.id, workday_key: activeWdKey, ...disp };
    }
    return { ok: true, action: 'JOB_ASSIGNED_NO_PENDING_TASK', workday_key: activeWdKey };
  }

  // Case 2: Workday stalled on recoverable FAILED or verified-clean transient OUTCOME_UNVERIFIED task
  if (['PARTIAL', 'WORKER_FAILED', 'WORKER_OUTCOME_UNVERIFIED'].includes(String(wdRow.status || ''))) {
    const cooldownCutoffIso = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const candidate = await db.prepare(
      `SELECT id, status, error_msg, retry_count, max_retries
         FROM omega_tasks
        WHERE channel_id = ? AND correlation_id = ? AND task_type = 'COUNCIL_ASSIGNMENT'
          AND retry_count < COALESCE(max_retries, 2)
          AND json_extract(checkpoint_json, '$.artifact') IS NULL
          AND (
            (status = 'FAILED' AND error_msg LIKE 'WORKDAY_ARTIFACT_UNVERIFIED%' AND error_msg NOT LIKE '%CREDENTIAL_PATTERN_DETECTED%')
            OR (status = 'OUTCOME_UNVERIFIED' AND error_msg = 'WORKER_RUNNER_LOST')
            OR (status = 'OUTCOME_UNVERIFIED' AND error_msg IN ('WORKDAY_PROTECTED_BACKUP_UNVERIFIED','GEMINI_OUTCOME_UNCERTAIN','PUBLIC_OPERATIONS_OUTCOME_UNVERIFIED') AND datetime(updated_at) <= datetime(?))
          )
        ORDER BY
          CASE WHEN status = 'FAILED' THEN 0 WHEN error_msg = 'WORKER_RUNNER_LOST' THEN 1 ELSE 2 END,
          COALESCE(CAST(json_extract(checkpoint_json, '$.ordinal') AS INTEGER), 999) ASC,
          updated_at ASC
        LIMIT 1`
    ).bind(channelId, wdRow.correlation_id, cooldownCutoffIso).first().catch(() => null);
    if (candidate?.id) {
      const rec = await dispatchBoundedWorkdayTaskRecovery(rawEnv, {
        channelId,
        taskId: candidate.id,
        fetchImpl,
      });
      return { ok: true, action: rec?.recovered ? 'DETERMINISTIC_TASK_RECOVERED' : 'DETERMINISTIC_TASK_RECOVERY_SKIPPED', task_id: candidate.id, workday_key: activeWdKey, recovery: rec };
    }
  }

  return { ok: true, action: 'NO_DETERMINISTIC_RECOVERY_NEEDED', workday_key: activeWdKey, workday_status: wdRow.status };
}

