/**
 * P2Media Studio V5 — Autonomous Company Governance, Decision Ledger, Individual Employee Memory,
 * Proactive Problem Watchdog, Safe-Scope Initiative Validator, and 11:00 PM Cairo Founder Report ($0.00).
 *
 * Strictly preserves the existing 15 employees (AGT-01..AGT-15) — ZERO new employees added.
 * Strictly forbids fabricating achievements, metrics, or lessons that did not happen in real D1 logs.
 * Strictly blocks any employee from modifying $0 budget, YPP/safety policies, immutable quality gates,
 * or deploying unapproved code changes.
 */
import {
  CREATOR_AGENTS_10,
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  extractJsonSafe,
  IMMUTABLE_HARD_RED_LINES_AR,
  recordAgentMemory,
  uid,
} from './_creator-core.js';
import {
  computeImpressionWeightedCtr,
  computeOptimalPublishSchedule,
  unavailablePublishSchedule,
  ensureAudienceIntelligenceTables,
  getOrUpdatePortfolioStrategy,
  loadLatestSalmaFeedbackForAgents,
} from './_audience-intelligence.js';
import { getVerifiedLearningScorecard } from './_omega-learning-verifier.js';
import { probeLiveCapabilities } from './api/resources.js';
import { sendPrivateFounderAcceptanceReport } from './_omega-telegram-acceptance-report.js';
import { getOmegaActivationState } from './_omega-live-orchestrator.js';

export const ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES = Object.freeze([
  'creative_method',
  'hook_technique',
  'pacing_style',
  'comedy_craft',
  'visual_direction',
  'thumbnail_experiment',
  'seo_packaging',
  'publish_time_experiment',
  'portfolio_rebalance',
]);

export const FORBIDDEN_AUTONOMOUS_SCOPES = Object.freeze([
  'budget_change',
  'paid_spend',
  'quality_gate_weakening',
  'policy_override',
  'unapproved_code_deploy',
  'character_dna_mutation',
  'security_bypass',
]);

const FORBIDDEN_TEXT_RE = /(?:تخفيف معيار الجودة|خفض حد الجودة|إلغاء فحص ليلى|تعديل الميزانية|صرف مدفوع|دفع دولارات|تغيير سياسة|تجاوز YPP|نشر كود|تعديل الكود بدون موافقة|weaken\s+quality|lower\s+threshold|increase\s+budget|spend\s+money|bypass\s+(?:qa|policy|ypp)|deploy\s+code)/i;

/**
 * Hard Governance Boundary:
 * Employees may autonomously refine creative/operational methods within approved scopes,
 * NEVER budget ($0), policies, immutable quality gates, or unapproved code changes.
 */
export function validateAutonomousImprovementScope(proposal = {}) {
  const scope = String(proposal?.scope_category || '').trim().toLowerCase();
  const textBlob = `${proposal?.title_ar || ''} ${proposal?.rationale_ar || ''} ${proposal?.proposed_change_ar || ''}`;
  if (FORBIDDEN_AUTONOMOUS_SCOPES.includes(scope)) {
    throw new Error(`GOVERNANCE_SCOPE_VIOLATION: scope "${scope}" is strictly forbidden for autonomous employee changes.`);
  }
  if (!ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES.includes(scope)) {
    throw new Error(`GOVERNANCE_SCOPE_VIOLATION: unknown or unauthorized scope "${scope || 'empty'}".`);
  }
  if (FORBIDDEN_TEXT_RE.test(textBlob)) {
    throw new Error('GOVERNANCE_SCOPE_VIOLATION: proposal text attempts to alter budget, quality gates, policies, or unapproved code.');
  }
  return { approved: true, scope_category: scope };
}

const _ensuredAutonomousCompanyDbs = new WeakSet();
export async function ensureAutonomousCompanyTables(db) {
  if (!db) return;
  if (_ensuredAutonomousCompanyDbs.has(db)) return;
  await ensureCreatorTables(db);
  await ensureAudienceIntelligenceTables(db);
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS company_decision_ledger (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      decision_date TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      decision_type TEXT NOT NULL,
      decision_summary_ar TEXT NOT NULL,
      rationale_ar TEXT NOT NULL,
      evidence_cited_json TEXT NOT NULL DEFAULT '{}',
      memory_ids_applied_json TEXT NOT NULL DEFAULT '[]',
      outcome_status TEXT NOT NULL DEFAULT 'RECORDED',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS company_initiatives (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      proposal_date TEXT NOT NULL,
      proposed_by_agent_id TEXT NOT NULL,
      title_ar TEXT NOT NULL,
      rationale_ar TEXT NOT NULL,
      evidence_basis_ar TEXT NOT NULL,
      scope_category TEXT NOT NULL,
      governance_approved INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'PROPOSED',
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS employee_individual_memory (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      lesson_date TEXT NOT NULL,
      lesson_ar TEXT NOT NULL,
      evidence_source TEXT NOT NULL,
      times_applied INTEGER NOT NULL DEFAULT 0,
      last_applied_decision_id TEXT DEFAULT '',
      last_applied_at TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(channel_id, employee_id, lesson_ar)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS company_incidents_and_accountability (
      id TEXT PRIMARY KEY,
      channel_id TEXT NOT NULL,
      incident_date TEXT NOT NULL,
      detected_by_agent_id TEXT NOT NULL,
      owner_agent_id TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      problem_ar TEXT NOT NULL,
      root_cause_ar TEXT NOT NULL,
      remediation_action_ar TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at TEXT NOT NULL
    )`),
  ]);
  _ensuredAutonomousCompanyDbs.add(db);
}

export async function recordEmployeeDecision(db, {
  channelId = 'zozo_crew',
  employeeId = 'AGT-01',
  decisionType = 'operational_decision',
  decisionSummaryAr = '',
  rationaleAr = '',
  evidenceCited = {},
  memoryIdsApplied = [],
  outcomeStatus = 'RECORDED',
} = {}) {
  if (!db || !String(decisionSummaryAr || '').trim()) return null;
  await ensureAutonomousCompanyTables(db);
  const cairo = cairoNow();
  const id = uid('DEC');
  const cleanMemIds = Array.isArray(memoryIdsApplied) ? [...new Set(memoryIdsApplied.filter(Boolean))] : [];

  const recorded = await db.prepare(
    `INSERT INTO company_decision_ledger (
      id, channel_id, decision_date, employee_id, decision_type, decision_summary_ar,
      rationale_ar, evidence_cited_json, memory_ids_applied_json, outcome_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, channelId, cairo.date, String(employeeId), String(decisionType),
    String(decisionSummaryAr).slice(0, 320),
    String(rationaleAr || 'بناءً على بيانات القناة الحية.').slice(0, 360),
    JSON.stringify(evidenceCited || {}),
    JSON.stringify(cleanMemIds),
    String(outcomeStatus || 'RECORDED'),
    cairo.iso,
  ).run();
  if (!recorded?.success) return null;

  // Explicitly trace how individual employee memories influenced this decision!
  for (const memId of cleanMemIds) {
    await db.prepare(
      `UPDATE employee_individual_memory
       SET times_applied = times_applied + 1, last_applied_decision_id = ?, last_applied_at = ?
       WHERE id = ? AND channel_id = ?`
    ).bind(id, cairo.iso, String(memId), channelId).run().catch(() => {});
  }
  return { id, employee_id: employeeId, decision_date: cairo.date, memory_ids_applied: cleanMemIds };
}

export async function recordIndividualEmployeeMemory(db, {
  channelId = 'zozo_crew',
  employeeId = 'AGT-03',
  lessonAr = '',
  evidenceSource = '',
} = {}) {
  if (!db || !String(lessonAr || '').trim() || !String(evidenceSource || '').trim()) return null;
  await ensureAutonomousCompanyTables(db);
  const cairo = cairoNow();
  const id = uid('EMEM');
  const cleanLesson = String(lessonAr).trim().slice(0, 320);
  const inserted = await db.prepare(
    `INSERT OR IGNORE INTO employee_individual_memory (
      id, channel_id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(id, channelId, String(employeeId), cairo.date, cleanLesson, String(evidenceSource).slice(0, 180), cairo.iso).run();
  if (!inserted?.success || inserted.meta?.changes === 0) return null;
  return { id, employee_id: employeeId, lesson_ar: cleanLesson, evidence_source: evidenceSource };
}

export async function upsertSpecialistLearningMemory(db, {
  id = '',
  channelId = 'zozo_crew',
  employeeId = 'AGT-03',
  lessonAr = '',
  evidenceSource = '',
} = {}) {
  if (!db || !String(id || '').trim() || !String(lessonAr || '').trim() || !String(evidenceSource || '').trim()) return null;
  await ensureAutonomousCompanyTables(db);
  const cairo = cairoNow();
  const cleanId = String(id).trim().slice(0, 140);
  const cleanLesson = String(lessonAr).trim().slice(0, 320);
  const cleanEvidence = String(evidenceSource).trim().slice(0, 180);
  const existing = await db.prepare(
    'SELECT id, lesson_ar, times_applied FROM employee_individual_memory WHERE id = ? AND channel_id = ? LIMIT 1'
  ).bind(cleanId, channelId).first().catch(() => null);
  if (existing?.id) {
    if (existing.lesson_ar === cleanLesson) {
      await db.prepare(
        'UPDATE employee_individual_memory SET lesson_date = ?, evidence_source = ? WHERE id = ? AND channel_id = ?'
      ).bind(cairo.date, cleanEvidence, cleanId, channelId).run().catch(() => null);
    } else {
      await db.prepare(
        'UPDATE employee_individual_memory SET lesson_date = ?, lesson_ar = ?, evidence_source = ? WHERE id = ? AND channel_id = ?'
      ).bind(cairo.date, cleanLesson, cleanEvidence, cleanId, channelId).run().catch(() => null);
    }
    return { id: cleanId, employee_id: employeeId, lesson_ar: cleanLesson, evidence_source: cleanEvidence, updated: true };
  }
  const inserted = await db.prepare(
    `INSERT OR IGNORE INTO employee_individual_memory (
      id, channel_id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(cleanId, channelId, String(employeeId), cairo.date, cleanLesson, cleanEvidence, cairo.iso).run().catch(() => null);
  if (!inserted?.success) return null;
  return { id: cleanId, employee_id: employeeId, lesson_ar: cleanLesson, evidence_source: cleanEvidence, inserted: true };
}

export async function loadIndividualEmployeeMemories(db, {
  channelId = 'zozo_crew',
  employeeIds = [],
  limit = 12,
  excludeStudioRevisions = false,
  diversifyByEmployee = false,
} = {}) {
  if (!db) return [];
  await ensureAutonomousCompanyTables(db);
  const whereExtra = excludeStudioRevisions ? "AND COALESCE(evidence_source, '') NOT LIKE 'studio-revision:%'" : '';
  const orderSql = excludeStudioRevisions
    ? "ORDER BY CASE WHEN id LIKE 'salma-cohort:%' THEN 0 ELSE 1 END, lesson_date DESC, created_at DESC"
    : 'ORDER BY created_at DESC';
  const rows = (await db.prepare(
    `SELECT id, employee_id, lesson_date, lesson_ar, evidence_source, times_applied, last_applied_decision_id, last_applied_at
     FROM employee_individual_memory
     WHERE channel_id = ? ${whereExtra}
     ${orderSql} LIMIT ?`
  ).bind(channelId, Math.max(24, limit * 4)).all().catch(() => ({ results: [] }))).results || [];
  const filtered = employeeIds.length ? rows.filter((r) => employeeIds.includes(r.employee_id)) : rows;
  if (!diversifyByEmployee) return filtered.slice(0, limit);
  // Round-robin across employees so every specialist (AGT-01/04/05/06/08/12/15) gets represented!
  const buckets = new Map();
  for (const r of filtered) {
    const k = String(r.employee_id || 'UNKNOWN');
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(r);
  }
  const diverse = [];
  let added = true;
  while (diverse.length < limit && added) {
    added = false;
    for (const list of buckets.values()) {
      if (list.length && diverse.length < limit) {
        diverse.push(list.shift());
        added = true;
      }
    }
  }
  return diverse;
}

export async function proposeAutonomousInitiative(db, {
  channelId = 'zozo_crew',
  proposedByAgentId = 'AGT-03',
  titleAr = '',
  rationaleAr = '',
  evidenceBasisAr = '',
  scopeCategory = 'creative_method',
} = {}) {
  if (!db) return null;
  await ensureAutonomousCompanyTables(db);
  validateAutonomousImprovementScope({ title_ar: titleAr, rationale_ar: rationaleAr, scope_category: scopeCategory });
  const cairo = cairoNow();
  const id = uid('INIT');
  const saved = await db.prepare(
    `INSERT INTO company_initiatives (
      id, channel_id, proposal_date, proposed_by_agent_id, title_ar, rationale_ar,
      evidence_basis_ar, scope_category, governance_approved, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'APPROVED_WITHIN_SCOPE', ?)`
  ).bind(
    id, channelId, cairo.date, String(proposedByAgentId),
    String(titleAr).slice(0, 140),
    String(rationaleAr).slice(0, 320),
    String(evidenceBasisAr || '').slice(0, 260),
    String(scopeCategory),
    cairo.iso,
  ).run();
  if (!saved?.success) return null;
  return { id, proposed_by_agent_id: proposedByAgentId, title_ar: titleAr, scope_category: scopeCategory, status: 'APPROVED_WITHIN_SCOPE' };
}

/**
 * Proactive Problem Detection Watchdog (Capability #9 + #7 Accountability):
 * Scans REAL D1 state & live provider health for actual anomalies — ZERO fake incidents!
 */
export async function runProactiveProblemDetection(env, { channelId = 'zozo_crew' } = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, incidents: [] };
  await ensureAutonomousCompanyTables(db);
  const cairo = cairoNow();
  const todayPrefix = `${cairo.date}%`;

  const [todayEpsRes, qaBlockedRes, jobsRes, dlRes, sysDiag] = await Promise.all([
    db.prepare(`SELECT id, title_ar, publish_status, youtube_url, created_at FROM creator_episodes WHERE channel_id = ? AND created_at LIKE ? ORDER BY created_at DESC`)
      .bind(channelId, todayPrefix).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, title_ar, qa_report_json, remediation_count FROM creator_episodes WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix' ORDER BY updated_at DESC LIMIT 5`)
      .bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT report_type_id, job_id, create_time FROM yt_reporting_jobs WHERE channel_id = ?`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT COUNT(*) AS c FROM yt_reporting_downloads WHERE channel_id = ?`).bind(channelId).first().catch(() => ({ c: 0 })),
    probeLiveCapabilities(env).catch(() => ({ credit_bottlenecks_detected: [], probes: {} })),
  ]);

  const todayEps = todayEpsRes.results || [];
  const qaBlocked = qaBlockedRes.results || [];
  const jobs = jobsRes.results || [];
  const dlCount = Number(dlRes?.c || 0);
  const detected = [];

  // 1. Detect quota_wait_retry episodes from today
  const quotaWaiting = todayEps.filter((e) => e.publish_status === 'quota_wait_retry');
  if (quotaWaiting.length) {
    detected.push({
      detected_by_agent_id: 'AGT-01',
      owner_agent_id: 'AGT-04',
      severity: 'medium',
      problem_ar: `رصد ${quotaWaiting.length} حلقة اليوم توقفت بحالة quota_wait_retry (${quotaWaiting.map((e) => e.id).join('، ')}) بسبب ضغط كوتا نماذج التوليد.`,
      root_cause_ar: 'حالة الانتظار وحدها لا تحدد المزوّد أو رمز الخطأ؛ يلزم ربطها بإيصال المحاولة.',
      remediation_action_ar: 'راجع إيصال المحاولة والحصة قبل الاستئناف؛ المراقب لم يشغّل بديلًا.',
      status: 'OBSERVED_QUOTA_WAIT',
    });
  }

  // 2. Detect active QA-blocked episodes (Accountability to owner!)
  for (const b of qaBlocked) {
    let qa = {};
    try { qa = JSON.parse(b.qa_report_json || '{}'); } catch (_) {}
    detected.push({
      detected_by_agent_id: 'AGT-11',
      owner_agent_id: 'AGT-15',
      severity: 'high',
      problem_ar: `الحلقة ${b.id} («${String(b.title_ar || '').slice(0, 45)}») مرفوضة في بوابة جودة ليلى (score=${qa.score ?? '?'}/100).`,
      root_cause_ar: Array.isArray(qa.issues) && qa.issues.length ? qa.issues.slice(0, 2).join(' | ') : 'فشل في أحد معايير الجودة الحتمية.',
      remediation_action_ar: `سجل الحلقة يحمل حالة حظر النشر؛ إرسال ملاحظات الإصلاح غير مثبت هنا (محاولات إصلاح: ${b.remediation_count || 0}).`,
      status: 'BLOCKED_AWAITING_RERENDER',
    });
  }

  // 3. Detect YouTube Reporting API pending > 48h vs normal SLA window
  if (jobs.length && dlCount === 0) {
    const oldestCreateMs = Math.min(...jobs.map((j) => Date.parse(j.create_time || '')).filter(Number.isFinite));
    const ageHours = Number.isFinite(oldestCreateMs) ? (Date.now() - oldestCreateMs) / 3600000 : 0;
    if (ageHours > 48) {
      detected.push({
        detected_by_agent_id: 'AGT-03',
        owner_agent_id: 'AGT-03',
        severity: 'medium',
        problem_ar: `مرّ أكثر من ${Math.round(ageHours)} ساعة على إنشاء مهام YouTube Reporting API دون صدور أول ملف CSV.`,
        root_cause_ar: 'تأخر معالجة تقارير Google أو عدم وجود انطباعات كافية على القناة خلال الفترة.',
        remediation_action_ar: 'الإبقاء على حالة CTR = PENDING_DATA بدون اختلاق 0% مع إعادة الفحص اليومي التلقائي في jobs.reports.list.',
        status: 'MONITORING_PENDING_GOOGLE',
      });
    }
  }

  // 4. Detect live infrastructure bottlenecks
  const bottlenecks = Array.isArray(sysDiag?.credit_bottlenecks_detected) ? sysDiag.credit_bottlenecks_detected : [];
  if (bottlenecks.length) {
    detected.push({
      detected_by_agent_id: 'AGT-01',
      owner_agent_id: 'AGT-01',
      severity: 'low',
      problem_ar: `ملاحظات موارد مجانية مرصودة: ${bottlenecks.slice(0, 2).join(' | ')}`,
      root_cause_ar: 'راجع حالة الخدمة في نتيجة الفحص؛ السجل لا يثبت استنفاد الحصة أو تكلفة الحساب.',
      remediation_action_ar: 'تحقق من إعدادات الخدمة والحصة قبل الاستئناف.',
      status: 'RESOURCE_SIGNALS_OBSERVED',
    });
  }

  // Deduplicate by (incident_date, owner_agent_id, problem_ar) before storing
  const existingToday = (await db.prepare(
    `SELECT problem_ar FROM company_incidents_and_accountability WHERE channel_id = ? AND incident_date = ?`
  ).bind(channelId, cairo.date).all().catch(() => ({ results: [] }))).results || [];
  const existingSet = new Set(existingToday.map((r) => r.problem_ar));

  const saved = [];
  for (const inc of detected) {
    if (!existingSet.has(inc.problem_ar)) {
      const id = uid('INC');
      await db.prepare(
        `INSERT INTO company_incidents_and_accountability (
          id, channel_id, incident_date, detected_by_agent_id, owner_agent_id, severity,
          problem_ar, root_cause_ar, remediation_action_ar, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id, channelId, cairo.date, inc.detected_by_agent_id, inc.owner_agent_id, inc.severity,
        inc.problem_ar, inc.root_cause_ar, inc.remediation_action_ar, inc.status, cairo.iso,
      ).run().catch(() => {});
      saved.push({ id, ...inc });
    } else {
      saved.push({ id: 'existing_today', ...inc });
    }
  }
  return { ok: true, date_cairo: cairo.date, incidents_count: saved.length, incidents: saved, sys_diagnostics: sysDiag };
}

/**
 * 11:00 PM Cairo End-of-Day Autonomous Company Review & Executive Founder Report (Capability #1..#10):
 * Aggregates ONLY REAL D1 records from today — NEVER fabricates achievements or lessons!
 * Generates grounded autonomous initiatives (within safe scope), logs per-employee memories & accountability,
 * and sends Tarek's (AGT-10) 11:00 PM Cairo Founder Report to Telegram.
 */
export async function runEndOfDayCompanyReview(env, { channelId = 'zozo_crew', sendTelegram = true } = {}) {
  const db = env?.DB;
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureAutonomousCompanyTables(db);
  const cairo = cairoNow();
  const todayPrefix = `${cairo.date}%`;
  const production = String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production';

  const [
    chRow,
    todayEpsRes,
    todayMtgsRes,
    todayDecsRes,
    todayInitsRes,
    salmaFindings,
    portfolio,
    publishOpt,
    reachRowsRes,
    empMems,
    watchdog,
  ] = await Promise.all([
    db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null),
    db.prepare(`SELECT id, title_ar, format, publish_status, youtube_url, views_count, avg_pct_viewed, ypp_score, qa_report_json, created_at
                FROM creator_episodes WHERE channel_id = ? AND created_at LIKE ? ORDER BY created_at DESC`).bind(channelId, todayPrefix).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, meeting_slot, model_used, decision_json, created_at FROM creator_meetings WHERE channel_id = ? AND created_at LIKE ? ORDER BY created_at DESC`).bind(channelId, todayPrefix).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT * FROM company_decision_ledger WHERE channel_id = ? AND decision_date = ? ORDER BY created_at DESC LIMIT 20`).bind(channelId, cairo.date).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT * FROM company_initiatives WHERE channel_id = ? AND proposal_date = ? ORDER BY created_at DESC LIMIT 10`).bind(channelId, cairo.date).all().catch(() => ({ results: [] })),
    loadLatestSalmaFeedbackForAgents(db, { channelId }).catch(() => []),
    getOrUpdatePortfolioStrategy(db, { channelId }).catch(() => null),
    computeOptimalPublishSchedule(db, { channelId }).catch(() => unavailablePublishSchedule('observation_read_unavailable')),
    db.prepare(`SELECT video_thumbnail_impressions, video_thumbnail_impressions_ctr FROM yt_reach_daily_metrics WHERE channel_id = ? AND report_type_id = 'channel_reach_basic_a1'`).bind(channelId).all().catch(() => ({ results: [] })),
    loadIndividualEmployeeMemories(db, { channelId, limit: 10 }).catch(() => []),
    runProactiveProblemDetection(env, { channelId }),
  ]);

  const todayEps = todayEpsRes.results || [];
  const todayPublished = todayEps.filter((e) => e.publish_status === 'published_youtube_verified' && e.youtube_url);
  const todayMtgs = todayMtgsRes.results || [];
  const latestMtg = todayMtgs[0] || null;
  const latestDec = latestMtg ? (() => { try { return JSON.parse(latestMtg.decision_json || '{}'); } catch { return {}; } })() : {};
  const ctrSummary = computeImpressionWeightedCtr(reachRowsRes.results || []);

  // Grounded Autonomous Reflection & Initiative Generation (ONLY from today's REAL D1 evidence!)
  const newInitiatives = [];
  const newEmployeeLessons = [];
  let reflectionSummaryAr = '';

  // Under LIVE_ADAPTIVE in Production (with governed $0.00 Dual Intelligence Gemini -> SandBase DeepSeek),
  // enable genuine nightly EOD reflection, employee lessons, and tomorrow planning without Founder prompts.
  const actState = production ? await getOmegaActivationState(db, env, { readOnly: true }).catch(() => null) : null;
  const liveProdEligible = production
    && channelId !== 'zozo_crew'
    && Number(chRow?.auto_pilot_enabled ?? 1) === 1
    && actState?.operating_mode === 'LIVE_ADAPTIVE'
    && !actState?.kill_switch_active
    && Boolean(env?.GEMINI_API_KEY || env?.SANDBASE_API_KEY);

  if ((!production && (env?.GEMINI_API_KEY || env?.GROQ_API_KEY)) || liveProdEligible) {
    const factsJson = JSON.stringify({
      date_cairo: cairo.date,
      channel: { name: chRow?.name, subscribers: chRow?.subscribers, views_28d: chRow?.views_28d, watch_hours_28d: chRow?.watch_hours_28d, avg_pct_viewed: chRow?.avg_pct_viewed },
      ctr_status: ctrSummary.status,
      ctr_pct: ctrSummary.impression_weighted_ctr_pct,
      published_today: todayPublished.map((e) => ({ id: e.id, title: e.title_ar, url: e.youtube_url, views: e.views_count })),
      non_published_today: todayEps.filter((e) => e.publish_status !== 'published_youtube_verified').map((e) => ({ id: e.id, status: e.publish_status })),
      meetings_today_count: todayMtgs.length,
      latest_meeting_summary: latestDec?.meeting_summary_ar || null,
      incidents_today: watchdog.incidents.map((i) => ({ owner: i.owner_agent_id, problem: i.problem_ar, status: i.status })),
      salma_findings: salmaFindings.slice(0, 6).map((f) => ({ agent: f.target_agent_id, n: f.sample_size, met: Boolean(f.min_sample_met), rec: f.actionable_recommendation_ar })),
      portfolio_allocation: portfolio,
      publish_optimizer: publishOpt,
    });

    const reflectPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت اجتماع المراجعة المسائية المستقل لشركة P2Media (الساعة 11 مساءً بتوقيت القاهرة) الموظفون المتاحون حسب الحاجة: ${CREATOR_AGENTS_10.map(a => a.id + ' ' + a.name_ar).join('، ')}.
قواعد صارمة لا تقبل التهاون:
1. ممنوع اختلاق أي إنجاز أو درس مستفاد أو أرقام غير موجودة في بيانات اليوم الحقيقية أدناه!
2. لو لم توجد بيانات ناضجة لدرس جديد، اكتب بصراحة أن الدرس بانتظار اكتمال نوافذ 24h/72h/7d.
3. إذا كانت توصية سلمى تحمل met=false أو عينة صغيرة (n<3)، ممنوع تماماً القول إنها «أثبتت» — اكتب صراحةً أنها «فرضية قيد الاختبار حتى اكتمال العينة».
4. اقترح ما تدعمه الأدلة من مبادرات أو أعد قائمة فارغة ضمن الصلاحيات المسموحة (${ALLOWED_AUTONOMOUS_IMPROVEMENT_SCOPES.join(', ')}) — ممنوع تماماً المساس بالميزانية ($0) أو السياسات أو معايير الجودة الحتمية أو نشر كود.

البيانات الحقيقية لليوم من D1:
${factsJson}

أرجع JSON صالح فقط:
{
  "reflection_summary_ar": "خلاصة صادقة لمراجعة اليوم الذاتية في جملتين (مبنية فقط على الأرقام والأحداث فوق)",
  "initiatives": [
    {"proposed_by_agent_id": "معرّف الموظف المعني من القائمة", "scope_category": "hook_technique | pacing_style | thumbnail_experiment | publish_time_experiment | creative_method | seo_packaging | comedy_craft | visual_direction | portfolio_rebalance", "title_ar": "عنوان مبادرة عملية قصيرة", "rationale_ar": "لماذا يقترحها الموظف؟", "evidence_basis_ar": "الدليل الفعلي من بيانات اليوم"}
  ],
  "employee_lessons": [
    {"employee_id": "معرّف الموظف المعني من القائمة", "lesson_ar": "درس حقيقي مستخلص من واقعة اليوم فقط", "evidence_source": "معرف الحلقة أو التقرير أو الواقعة الحقيقية"}
  ],
  "tomorrow_focus_ar": "خطة الغد التنفيذية ولماذا (مربوطة بمحفظة 60/30/10 ومواعيد publishAt)"
}`;
    const g = await callGeminiCreator(env, reflectPrompt, {
      db,
      channelId,
      employeeId: 'AGT-10',
      capability: 'production_eod_reflection',
      forbidGroq: production,
      temperature: 0.35,
      jsonMode: true,
      thinkingLevel: 'adaptive',
    });
    const parsed = extractJsonSafe(g?.text);
    if (parsed) {
      reflectionSummaryAr = String(parsed.reflection_summary_ar || '').trim();
      if (Array.isArray(parsed.initiatives)) {
        for (const item of parsed.initiatives) {
          if (!CREATOR_AGENTS_10.some(a => a.id === item?.proposed_by_agent_id) || !item.evidence_basis_ar) continue;
          try {
            const savedInit = await proposeAutonomousInitiative(db, {
              channelId,
              proposedByAgentId: item.proposed_by_agent_id,
              titleAr: item.title_ar,
              rationaleAr: item.rationale_ar,
              evidenceBasisAr: item.evidence_basis_ar,
              scopeCategory: item.scope_category || 'creative_method',
            });
            if (savedInit) newInitiatives.push(savedInit);
          } catch (_) {
            // Governance scope violation cleanly rejected!
          }
        }
      }
      if (Array.isArray(parsed.employee_lessons)) {
        for (const l of parsed.employee_lessons) {
          if (!CREATOR_AGENTS_10.some(a => a.id === l?.employee_id)) continue;
          const savedMem = await recordIndividualEmployeeMemory(db, {
            channelId,
            employeeId: l.employee_id,
            lessonAr: l.lesson_ar,
            evidenceSource: l.evidence_source,
          });
          if (savedMem) newEmployeeLessons.push(savedMem);
        }
      }
      if (parsed.tomorrow_focus_ar) {
        await recordEmployeeDecision(db, {
          channelId,
          employeeId: 'AGT-01',
          decisionType: 'eod_tomorrow_plan',
          decisionSummaryAr: String(parsed.tomorrow_focus_ar),
          rationaleAr: reflectionSummaryAr || 'مراجعة نهاية اليوم المبنية على بيانات D1 الحقيقية.',
          evidenceCited: { published_today: todayPublished.length, incidents_today: watchdog.incidents.length, ctr_status: ctrSummary.status },
          outcomeStatus: 'PROPOSED_FOR_TOMORROW',
        });
      }
    }
  }

  // Reload today's full ledgers after reflection pass
  const [finalDecsRes, finalInitsRes, finalEmpMems, learningScorecard] = await Promise.all([
    db.prepare(`SELECT employee_id, decision_type, decision_summary_ar, rationale_ar, memory_ids_applied_json FROM company_decision_ledger WHERE channel_id = ? AND decision_date = ? ORDER BY created_at DESC LIMIT 8`).bind(channelId, cairo.date).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT proposed_by_agent_id, title_ar, rationale_ar, scope_category, status FROM company_initiatives WHERE channel_id = ? AND proposal_date = ? ORDER BY created_at DESC LIMIT 5`).bind(channelId, cairo.date).all().catch(() => ({ results: [] })),
    loadIndividualEmployeeMemories(db, { channelId, limit: 8 }).catch(() => []),
    getVerifiedLearningScorecard(db, { channelId, lookbackDays: 14 }).catch(() => null),
  ]);

  const finalDecs = finalDecsRes.results || [];
  const finalInits = finalInitsRes.results || [];

  // Build Tarek's (AGT-10) 11:00 PM Cairo Executive Founder Report (100% real D1 evidence!)
  const achievementsBlock = todayPublished.length
    ? todayPublished.map((e) => `• ✅ نُشر لايف: ${e.id} «${e.title_ar}» (${e.views_count} مشاهدة حتى الآن)\n  🔗 ${e.youtube_url}`).join('\n')
    : '• لم يتم نشر فيديوهات جديدة على يوتيوب اليوم بعد (لا توجد إنجازات مختلقة).';

  const decisionsBlock = finalDecs.length
    ? finalDecs.slice(0, 4).map((d) => `• [${d.employee_id}] ${String(d.decision_summary_ar).slice(0, 95)}\n  السبب: ${String(d.rationale_ar).slice(0, 95)}`).join('\n')
    : (latestMtg ? `• محضر اجتماع ${latestMtg.id}: ${String(latestDec?.meeting_summary_ar || '').slice(0, 140)}` : '• لا توجد قرارات مسجلة اليوم.');

  const initiativesBlock = finalInits.length
    ? finalInits.slice(0, 3).map((i) => `• [${i.proposed_by_agent_id} | ${i.scope_category}]: ${i.title_ar} — ${String(i.rationale_ar).slice(0, 90)}`).join('\n')
    : '• لا توجد مبادرات مستقلة جديدة مسجلة اليوم.';

  const incidentsBlock = watchdog.incidents.length
    ? watchdog.incidents.slice(0, 4).map((inc) => `• [فحص آلي → مسؤول: ${inc.owner_agent_id} | ${inc.status}]: ${String(inc.problem_ar).slice(0, 100)}\n  الإجراء: ${String(inc.remediation_action_ar).slice(0, 100)}`).join('\n')
    : '• لم يتضمن نتيجة الفحص حوادث؛ لا يثبت ذلك سلامة كل المسارات.';

  const lessonsBlock = (learningScorecard && learningScorecard.total_observations > 0)
    ? `• التعلّم المثبت من أول مسودة (آخر 14 يوم): ${learningScorecard.verified_non_recurrence_count}/${learningScorecard.total_observations} ملاحظات لم تتكرر (${learningScorecard.non_recurrence_rate_pct}%) | دروس مهيكلة نشطة: ${learningScorecard.active_structured_lessons}`
    : production
      ? '• سجلات الذاكرة وحدها لا تثبت التعلّم أو تحسّن الأداء؛ بانتظار أول ملاحظات مسودة أولى مستقلة.'
      : finalEmpMems.length
        ? finalEmpMems.slice(0, 4).map((m) => `• [${m.employee_id} | ذاكرة مسجلة]: ${String(m.lesson_ar).slice(0, 105)} (المصدر: ${m.evidence_source})`).join('\n')
        : '• لا توجد سجلات ذاكرة في العينة.';


  const ctrLine = ctrSummary.impression_weighted_ctr_pct !== null
    ? `${ctrSummary.impression_weighted_ctr_pct}% (${ctrSummary.total_impressions} انطباع رسمي)`
    : 'لا توجد بيانات كافية لقياس CTR';

  // Explicit EOD (23:15 Cairo) HOLD escalation alert if today's council meeting remains stuck in HOLD_FOR_PRODUCTION_RELEASE.
  let holdEscalationAlert = null;
  let holdAlertLine = '';
  const todayHoldMtg = await db.prepare(
    `SELECT id, json_extract(decision_json,'$.studio_state') AS studio_state,
            json_extract(decision_json,'$.production_plan_approved') AS approved
       FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1`
  ).bind(`CMTG-PUB:${channelId}:${cairo.date}`, channelId).first().catch(() => null);
  if (todayHoldMtg && todayHoldMtg.studio_state === 'HOLD_FOR_PRODUCTION_RELEASE' && Number(todayHoldMtg.approved) !== 1) {
    const [wdRow, lastFailTrace] = await Promise.all([
      db.prepare(`SELECT status, json_extract(response_json,'$.workday_id') AS wid FROM omega_idempotency_keys WHERE idempotency_key=? AND channel_id=? LIMIT 1`)
        .bind(`founder-live-workday:${channelId}:${cairo.date}`, channelId).first().catch(() => null),
      db.prepare(`SELECT execution_id, employee_id, observed_outcome, fallback_reason FROM omega_execution_traces WHERE channel_id=? AND (fallback_reason IS NOT NULL OR observed_outcome IN ('BLOCKED','FAILED','NOT_EXECUTED')) ORDER BY created_at DESC LIMIT 1`)
        .bind(channelId).first().catch(() => null),
    ]);
    holdEscalationAlert = {
      meeting_id: todayHoldMtg.id,
      workday_id: wdRow?.wid || null,
      workday_status: wdRow?.status || null,
      last_failure_trace_id: lastFailTrace?.execution_id || null,
      blocker_cause: lastFailTrace?.fallback_reason || lastFailTrace?.observed_outcome || 'HOLD_UNRESOLVED_AT_EOD',
    };
    holdAlertLine = `\n⚠️ تنبيه تصعيد نهاية اليوم (23:15): الاجتماع ${todayHoldMtg.id} ما زال في HOLD_FOR_PRODUCTION_RELEASE (الوردية: ${holdEscalationAlert.workday_id || 'غير مسجلة'} / ${holdEscalationAlert.workday_status || 'NONE'} | آخر أثر تعثّر: ${holdEscalationAlert.last_failure_trace_id || 'لا يوجد'} — ${holdEscalationAlert.blocker_cause}).`;
    await db.prepare(
      `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
       VALUES (?, 'AGT-10', 'EOD_HOLD_ESCALATION_ALERT', ?, ?, 'ALERT', ?, ?)`
    ).bind(uid('OMG-HLD'), channelId, `EOD:${channelId}:${cairo.date}`, JSON.stringify(holdEscalationAlert), cairo.iso).run().catch(() => {});
  }

  const founderReportText = [
    `🌙 التقرير الإداري اليومي للمؤسس — شركة P2Media`,
    `القناة: ${chRow?.name || channelId}${chRow?.handle ? ` (${chRow.handle})` : ''} | التاريخ: ${cairo.date} | التكلفة الإجمالية غير مقاسة هنا`,
    ...(holdAlertLine ? [holdAlertLine] : []),
    ``,
    `1️⃣ إنجازات الشركة اليوم (حقائق D1 فقط):`,
    achievementsBlock,
    `• الاجتماعات المنعقدة اليوم: ${todayMtgs.length} | إجمالي المشتركين الآن: ${chRow?.subscribers ?? '—'} | مشاهدات 28 يوم: ${chRow?.views_28d ?? '—'} | الاحتفاظ الحقيقي: ${chRow?.avg_pct_viewed ?? '—'}% | CTR: ${ctrLine}`,
    ``,
    `2️⃣ قرارات الموظفين اليوم وأسبابها:`,
    decisionsBlock,
    ``,
    `3️⃣ المبادرات المستقلة المقترحة من الموظفين (ضمن الصلاحيات المعتمدة):`,
    initiativesBlock,
    ``,
    `4️⃣ المشكلات رصدها الفحص الآلي والمسؤول عن المتابعة:`,
    incidentsBlock,
    ``,
    `5️⃣ أدلة التعلّم:`,
    lessonsBlock,
    ``,
    `6️⃣ حالة الموارد المرصودة:`,
    '• الفحص لا يقيس الحصة المتبقية أو التكلفة الفعلية للحساب.',
    ``,
    `7️⃣ خطة الغد ولماذا:`,
    `• محفظة المحتوى التكيفية: ${portfolio && [portfolio.proven_pct, portfolio.variation_pct, portfolio.experimental_pct].every(Number.isFinite) ? `${portfolio.proven_pct}% أساليب مثبتة | ${portfolio.variation_pct}% تنويعات | ${portfolio.experimental_pct}% تجارب` : 'لا توجد قراءة موثقة'}`,
    `• تحليل أوقات النشر (لا يغيّر الجدول): ${publishOpt.recommended_primary_cairo && publishOpt.recommended_secondary_cairo ? `${publishOpt.recommended_primary_cairo} و${publishOpt.recommended_secondary_cairo} القاهرة` : 'لا توجد توصية مقاسة'} (وضع ${publishOpt.mode})`,
  ].join('\n');

  let telegramDelivery = { sent: false, status: 'NOT_REQUESTED' };
  if (sendTelegram) {
    const reportText = founderReportText;
    const action = `eod_founder_report:${cairo.date}`;
    const claimId = `EOD:${channelId}:${cairo.date}`;
    let claim;
    try {
      const existing = await db.prepare(
        'SELECT id FROM creator_telegram_chat WHERE channel_id = ? AND action_taken = ? LIMIT 1'
      ).bind(channelId, action).first();
      if (existing) {
        return { ok: false, code: 'EOD_LEGACY_DELIVERY_UNVERIFIED', telegram_delivery: { sent: false, retry_safe: false } };
      }
      claim = await db.prepare(
        `INSERT OR IGNORE INTO omega_idempotency_keys
         (idempotency_key,scope,channel_id,correlation_id,status,response_json,created_at,updated_at)
         SELECT ?, 'evening_founder_report', ?, ?, 'IN_PROGRESS', '{}', ?, ? FROM creator_channels c
         JOIN omega_control_state o ON o.id='global' AND o.kill_switch_active=0
         WHERE c.id=? AND c.auto_pilot_enabled=1`
      ).bind(claimId, channelId, claimId, cairo.iso, cairo.iso, channelId).run();
    } catch {
      return { ok: false, code: 'EOD_DELIVERY_CLAIM_UNVERIFIED' };
    }
    if (claim?.success !== true || claim.meta?.changes !== 1) {
      const prior = await db.prepare(
        "SELECT status,response_json FROM omega_idempotency_keys WHERE idempotency_key=? AND scope='evening_founder_report' AND channel_id=?"
      ).bind(claimId, channelId).first().catch(() => null);
      let receipt;
      try { receipt = JSON.parse(prior?.response_json || '{}'); } catch {}
      if (prior?.status === 'DELIVERED' && Number.isSafeInteger(receipt?.message_id) && receipt.message_id > 0) {
        return { ok: true, code: 'EOD_ALREADY_DELIVERED', telegram_delivery: { ...receipt, sent: true } };
      }
      return { ok: false, code: 'EOD_DELIVERY_NOT_ADMITTED_OR_ALREADY_CLAIMED', telegram_delivery: { sent: false, retry_safe: false } };
    }
    const delivery = await sendPrivateFounderAcceptanceReport(env, reportText);
    telegramDelivery = { ...delivery, sent: delivery.ok === true };
    const persisted = await db.prepare(
      "UPDATE omega_idempotency_keys SET status=?,response_json=?,updated_at=? WHERE idempotency_key=? AND status='IN_PROGRESS'"
    ).bind(delivery.ok ? 'DELIVERED' : 'DELIVERY_UNVERIFIED', JSON.stringify(delivery), new Date().toISOString(), claimId)
      .run().catch(() => null);
    if (persisted?.success !== true || persisted.meta?.changes !== 1) {
      return { ok: false, code: 'EOD_DELIVERY_LEDGER_UNVERIFIED', telegram_delivery: { ...telegramDelivery, retry_safe: false } };
    }
    if (!delivery.ok) {
      return { ok: false, code: 'EOD_TELEGRAM_UNVERIFIED', telegram_delivery: telegramDelivery };
    }
  }

  return {
    ok: true,
    agent: 'AGT-10 طارق (11:00 PM Cairo Executive Founder Report)',
    date_cairo: cairo.date,
    published_today_count: todayPublished.length,
    decisions_today_count: finalDecs.length,
    initiatives_today_count: finalInits.length,
    incidents_detected_count: watchdog.incidents.length,
    individual_memories_count: finalEmpMems.length,
    new_initiatives_created: newInitiatives,
    new_employee_lessons_created: newEmployeeLessons,
    reflection_summary_ar: reflectionSummaryAr,
    incidents: watchdog.incidents,
    telegram_delivery: telegramDelivery,
    report_preview_ar: founderReportText,
  };
}
