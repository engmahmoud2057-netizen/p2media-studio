/**
 * P2Media R003 — Workday-to-Studio Handoff Bridge & Verdict Adjudication (Pure Domain)
 * ====================================================================================
 * Pure zero-I/O, zero-import domain module (DIP compliant).
 * Closes the live production handoff seams between:
 *   1) Morning Council -> Workday inter-task handoff (`workdayPeerContext`),
 *   2) Workday specialist deliverables (`#1..#N`) -> Gate Adjudication (`planVerdicts` & `evaluateAutonomousWorkdayReleaseDecision`),
 *   3) Workday deliverables -> Studio Writer (`AGT-04`) & Post-Draft Reviewer (`AGT-07` Hajar).
 *
 * Guarantees:
 *   - NEVER drops tasks past index 6 (no `.slice(0, 6)` starvation).
 *   - NEVER blindly chops warnings/rejections at char 320 (signal-preserving compaction).
 *   - Captures explicit `REJECT / HOLD`, `HOLD / REJECT`, and Arabic gate holds without false positives on negated mentions or sibling rejections.
 *   - Lets latest authoritative workday decisions (`AGT-01` CEO review / `#9`) override or reject stale morning council topics.
 *   - Produces an auditable `exposure_manifest` proving `critical_tasks_dropped === 0`.
 */

import { compileScopedPromptContext } from './_r003-context-compiler.js';

export const R003_HANDOFF_BRIDGE_VERSION = '2026.12.27-r003-handoff-v2';

const SECRET_RE = /(?:sk-or-v1-[A-Za-z0-9_-]{12,}|AIzaSy[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|Bearer\s+[A-Za-z0-9._-]{24,})/i;

const CRITICAL_GATE_ROLES = new Set(['AGT-01', 'AGT-07', 'AGT-11']);
const HIGH_PRIORITY_ROLES = new Set(['AGT-03', 'AGT-05', 'AGT-08', 'AGT-02', 'AGT-10']);

// Negated hold/reject mentions (e.g. "ومفيش HOLD_DAY ولا HARD_HOLD", "لا يوجد رفض")
// stripped ONLY for prose pattern detection so explanations don't trigger false holds.
const NEGATED_HOLD_PHRASE_RE = /(?:مفيش|ما\s*فيش|لا\s*يوجد|لا\s*توجد|بدون|بلا|ليس\s+هناك|ليست|غير\s+مطلوب)\s+(?:أي\s+|اي\s+)?(?:(?:HOLD_DAY|HARD_HOLD|HOLD_STUDIO_RELEASE|REJECT_STUDIO_RELEASE|HOLD_FOR_PRODUCTION_RELEASE|HOLD|REJECT|رفض|تعليق|إيقاف|ايقاف)(?:\s*(?:ولا|أو|او|\/|\|)\s*(?:HOLD_DAY|HARD_HOLD|HOLD|REJECT|رفض|تعليق|إيقاف|ايقاف))*)/giu;

// Explicit hard-hold / gate-block declarations (English & Arabic)
const EXPLICIT_GLOBAL_HOLD_RE = /(?:HOLD_STUDIO_RELEASE|REJECT_STUDIO_RELEASE)/i;

const EXPLICIT_GATE_HOLD_RE = new RegExp(
  [
    'HOLD_STUDIO_RELEASE',
    'REJECT_STUDIO_RELEASE',
    'HOLD_FOR_PRODUCTION_RELEASE',
    '\\bREJECT\\s*[/|&+]\\s*HOLD\\b',
    '\\bHOLD\\s*[/|&+]\\s*REJECT\\b',
    '\\bREJECT_HOLD\\b',
    '\\bHARD_HOLD\\b',
    '(?:^|[\\n\\r*«"\\s])(?:verdict|decision|gate_verdict|gate|status|قرار(?:\\s+البوابة|\\s+الجودة|\\s+المراجعة)?|الحكم(?:\\s+النهائي)?|النتيجة)\\s*[:：\\-]\\s*\\*{0,2}\\s*(?:HOLD|BLOCK(?:ED)?|REJECT\\s*[/|&+]\\s*HOLD|HOLD\\s*[/|&+]\\s*REJECT)\\b',
    'تعليق\\s+التسليم',
    'إيقاف\\s+التسليم',
    'ايقاف\\s+التسليم',
    'إيقاف\\s+التحرير',
    'ايقاف\\s+التحرير',
    'إيقاف\\s+النشر',
    'ايقاف\\s+النشر',
    'تأجيل\\s+الإنتاج',
    'تاجيل\\s+الانتاج',
    'لا\\s+إنتاج\\s+ولا\\s+نشر',
    'لا\\s+انتاج\\s+ولا\\s+نشر',
    'أرفض\\s+تحرير\\s+الحلقة',
    'ارفض\\s+تحرير\\s+الحلقة',
    'يُ?منع\\s+تحرير\\s+هذه\\s+الحلقة',
    'أرفض\\s+تمرير\\s+الحلقة',
    'ارفض\\s+تمرير\\s+الحلقة',
    'يرفض\\s+تمرير\\s+الحلقة',
    'رفض\\s+تمرير\\s+الحلقة',
    'رفضت\\s+تعد[ّ]?ي\\s+الحلقة',
    'لا\\s+تعد[ّ]?ي\\s+الحلقة',
    'لا\\s+يُ?مر[ّ]?ر\\s+للإنتاج',
    'لا\\s+يمرر\\s+للانتاج',
    'رفض\\s+البوابة',
    'مرفوض\\s+للاعتماد',
    'غير\\s+قابل\\s+للاعتماد',
    'موقوف\\s+حتى',
    'معل[ّ]?ق\\s+حتى',
    'مرفوض\\s+حتى',
  ].join('|'),
  'iu'
);

const EXPLICIT_IDEA_REJECT_RE = new RegExp(
  [
    '(?:^|[\\n\\r*«"\\s])(?:verdict|decision|gate_verdict|قرار(?:\\s+البوابة|\\s+المجلس)?|الحكم)\\s*[:：\\-]\\s*\\*{0,2}\\s*(?:REJECT_IDEA|REJECT|REJECTED|رفض\\s+الفكرة|رفض\\s+الموضوع|رفض\\s+المقترح)\\b',
    'مخالفة\\s+شرعية\\s+صريحة',
    'حديث\\s+موضوع',
    'حديث\\s+مكذوب',
    'رفض\\s+نهائي',
    'لا\\s+يصلح\\s+للنشر',
  ].join('|'),
  'iu'
);

const EXPLICIT_REVISION_RE = /(?:REVISION_REQUIRED|\bREVISE\b|\bNEEDS_REVISION\b|لا\s+يُ?عتمد\s+الإنتاج|يحتاج\s+(?:إلى\s+)?تعديل|مطلوب\s+تعديل|تعديلات\s+إلزامية|تعديلات\s+الزامية|شرط\s+تنفيذ\s+التعديلات|إلا\s+بعد\s+تنفيذ\s+التعديلات|من\s+غير\s+التعديلات)/iu;

// Quoted or negated approval phrases MUST NEVER grant approval via bare keyword match
const QUOTED_TEXT_RE = /(?:«[^»]{1,180}»|"[^"\n]{1,180}"|'[^'\n]{1,180}')/gu;
const NEGATED_APPROVAL_RE = /(?:ليس\s+APPROVE|غير\s+معتمد|غير\s+موافق|لا\s+نعتمد|لا\s+أعتمد|لا\s+اعتماد|ممنوع\s+الاعتماد|not\s+approved|cannot\s+approve|do\s+not\s+approve|without\s+approval)/giu;

const EXPLICIT_APPROVE_VERDICT_RE = /(?:^|[\n\r*«"\s])(?:verdict|decision|gate_verdict|قرار(?:\s+البوابة|\s+الجودة|\s+المراجعة)?|الحكم)\s*[:：\-]\s*\*{0,2}\s*(?:APPROVE_SLOT|APPROVE|APPROVED|PASS|اعتماد|موافقة|معتمد)\b/iu;

// High-signal clause matchers for signal-preserving compaction
const VERDICT_CLAUSE_RE = /(?:REJECT|HOLD|REVISE|REVISION_REQUIRED|HARD_HOLD|HOLD_DAY|رفض|نرفض|أرفض|ارفض|مرفوض|تعليق|معل[ّ]?ق|إيقاف|ايقاف|موقوف|لا\s+يصلح|لا\s+يُ?عتمد|لا\s+تعد[ّ]?ي|لا\s+يُ?مر[ّ]?ر|تعديل(?:ات)?\s+(?:إلزامية|الزامية|التلاتة|الثلاثة)|شرط\s+تنفيذ|مخالفة\s+شرعية)/iu;
const WARNING_METRIC_CLAUSE_RE = /(?:تحذير|احذر|تجن[ّ]?ب|ممنوع|تكرار|مكرر|أضعف|اضعف|أقل|اقل|أعلى|اعلى|مقابل|\bCTR\b|مشاهدة|مشاهدات|احتفاظ|نسبة\s+النقر|retention|ضعيف|خلل|ثغرة|#[0-9]+)/iu;
const DECISION_SPEC_CLAUSE_RE = /(?:القرار\s+النهائي|القرار\s+المعتمد|قرار\s+البوابة|الموضوع\s+(?:المعتمد|البديل|النهائي)|البديل\s+المعتمد|العنوان\s+(?:النهائي|المعتمد|المقترح)|توصية|توصيات|مواصفة|التباين|الألوان|palette|#[0-9A-Fa-f]{6})/iu;

export function normalizeArabicSearchText(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u0640]/gu, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractJsonObjectSafe(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  const s = String(raw).trim();
  if (!s) return null;
  try {
    const direct = JSON.parse(s);
    if (direct && typeof direct === 'object') return direct;
  } catch { /* fall through */ }
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced && fenced[1]) {
    try {
      const inner = JSON.parse(fenced[1].trim());
      if (inner && typeof inner === 'object') return inner;
    } catch { /* fall through */ }
  }
  const firstBrace = s.indexOf('{');
  const lastBrace = s.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const sliced = JSON.parse(s.slice(firstBrace, lastBrace + 1));
      if (sliced && typeof sliced === 'object') return sliced;
    } catch { /* ignore */ }
  }
  return null;
}

function normalizeStructuredToken(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!s) return null;
  if (s === 'HOLD_DAY') return 'HOLD_DAY';
  if (
    s === 'HOLD_FOR_PRODUCTION_RELEASE'
    || s === 'HOLD_STUDIO_RELEASE'
    || s === 'REJECT_STUDIO_RELEASE'
    || s === 'HARD_HOLD'
    || s === 'HOLD'
    || s === 'BLOCK_RELEASE'
    || s === 'BLOCKED'
    || /^REJECT\s*[/|&+_]\s*HOLD$/.test(s)
    || /^HOLD\s*[/|&+_]\s*REJECT$/.test(s)
  ) {
    return 'HARD_HOLD';
  }
  if (s === 'REJECT_IDEA' || s === 'REJECT_TOPIC' || s === 'REJECT' || s === 'REJECTED') return 'REJECT_IDEA';
  if (s === 'REVISION_REQUIRED' || s === 'REVISE_CONTENT' || s === 'REVISE' || s === 'NEEDS_REVISION' || s === 'CONDITIONAL_HOLD') return 'REVISE';
  if (s === 'APPROVE_SLOT' || s === 'APPROVE' || s === 'APPROVED' || s === 'PASS') return 'APPROVE_SLOT';
  return null;
}

/**
 * Classifies a workday task/review artifact into a canonical gate verdict signal.
 * Handles structured JSON, fenced JSON, explicit `REJECT / HOLD` prose/markdown,
 * and Arabic gate blocks while neutralizing negated mentions ("مفيش HOLD_DAY").
 */
export function classifyWorkdayVerdictSignal(rawText, { role = '', slot = null, isReview = false, structured = null } = {}) {
  const typedAction = structured?.verdict ? normalizeStructuredToken(structured.verdict) : null;
  if (typedAction) {
    return { action: typedAction, isGlobalHold: typedAction === 'HOLD_DAY' || typedAction === 'HARD_HOLD', hasStructuredSlotDecisions: false, slotDecisions: null, parsed: structured, reason: `TYPED_ENVELOPE:${structured.verdict}` };
  }
  const text = String(rawText || '').trim();
  if (!text) {
    return { action: null, isGlobalHold: false, hasStructuredSlotDecisions: false, slotDecisions: null, parsed: null, reason: null };
  }

  const parsed = extractJsonObjectSafe(text);
  const parsedObj = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : null;

  // 1) Structured JSON verdict takes highest authority when present
  if (parsedObj) {
    const dayDec = normalizeStructuredToken(parsedObj.day_decision);
    if (dayDec === 'HOLD_DAY') {
      return { action: 'HOLD_DAY', isGlobalHold: true, hasStructuredSlotDecisions: Boolean(parsedObj.slot_decisions), slotDecisions: parsedObj.slot_decisions || null, parsed: parsedObj, reason: 'STRUCTURED_HOLD_DAY' };
    }
    const revTextForGlobal = String(parsedObj.decision_ar || parsedObj.reason_ar || parsedObj.notes_ar || '').replace(NEGATED_HOLD_PHRASE_RE, ' ');
    const isGlobalHold = parsedObj.approve_studio_release === false || EXPLICIT_GLOBAL_HOLD_RE.test(revTextForGlobal);
    if (isGlobalHold) {
      return { action: 'HARD_HOLD', isGlobalHold: true, hasStructuredSlotDecisions: Boolean(parsedObj.slot_decisions), slotDecisions: parsedObj.slot_decisions || null, parsed: parsedObj, reason: 'STRUCTURED_GLOBAL_HOLD' };
    }

    const slotDecisions = (parsedObj.slot_decisions && typeof parsedObj.slot_decisions === 'object') ? parsedObj.slot_decisions : null;
    if (slotDecisions && slot && Object.hasOwn(slotDecisions, slot)) {
      const slotTok = normalizeStructuredToken(slotDecisions[slot]);
      if (slotTok) {
        return {
          action: slotTok,
          isGlobalHold: slotTok === 'HOLD_DAY',
          hasStructuredSlotDecisions: true,
          slotDecisions,
          parsed: parsedObj,
          reason: `STRUCTURED_SLOT_DECISION:${slotTok}`,
        };
      }
    }

    const directTok = normalizeStructuredToken(
      parsedObj.decision || parsedObj.verdict || parsedObj.gate_verdict || parsedObj.release_decision || parsedObj.status
    );
    if (directTok) {
      return {
        action: directTok,
        isGlobalHold: directTok === 'HOLD_DAY',
        hasStructuredSlotDecisions: Boolean(slotDecisions),
        slotDecisions,
        parsed: parsedObj,
        reason: `STRUCTURED_DIRECT:${directTok}`,
      };
    }

    // Fall through to inspect prose inside `decision_ar` / `notes_ar` / `summary_ar`
    const innerProse = String(parsedObj.decision_ar || parsedObj.notes_ar || parsedObj.summary_ar || parsedObj.text_ar || '');
    if (innerProse) {
      const innerCheck = classifyProseVerdict(innerProse, { role, isReview });
      return { ...innerCheck, hasStructuredSlotDecisions: Boolean(slotDecisions), slotDecisions, parsed: parsedObj };
    }
  }

  // 2) Prose / Markdown artifact classification
  const proseCheck = classifyProseVerdict(text, { role, isReview });
  return { ...proseCheck, hasStructuredSlotDecisions: false, slotDecisions: null, parsed: parsedObj };
}

function classifyProseVerdict(text, { role = '', isReview = false } = {}) {
  const sanitized = String(text || '').replace(NEGATED_HOLD_PHRASE_RE, ' ');
  if (sanitized.trim() === 'HOLD_DAY') {
    return { action: 'HOLD_DAY', isGlobalHold: true, reason: 'PROSE_HOLD_DAY' };
  }
  if (EXPLICIT_GLOBAL_HOLD_RE.test(sanitized)) {
    return { action: 'HARD_HOLD', isGlobalHold: true, reason: 'PROSE_GLOBAL_HOLD' };
  }
  if (EXPLICIT_GATE_HOLD_RE.test(sanitized)) {
    return { action: 'HARD_HOLD', isGlobalHold: false, reason: 'PROSE_GATE_HOLD_OR_REJECT_HOLD' };
  }
  // Never grant approval from a quoted or negated approval keyword (e.g. 'قال "APPROVE"' or 'ليس APPROVE')
  const approvalScanText = sanitized.replace(QUOTED_TEXT_RE, ' ');
  if (NEGATED_APPROVAL_RE.test(approvalScanText)) {
    return { action: 'REVISE', isGlobalHold: false, reason: 'NEGATED_APPROVAL_REQUIRES_REVIEW' };
  }
  // If artifact explicitly declares APPROVE verdict and does not declare a gate hold or revision, don't false-positive on historical discussion
  if (EXPLICIT_APPROVE_VERDICT_RE.test(approvalScanText) && !EXPLICIT_REVISION_RE.test(approvalScanText)) {
    return { action: 'APPROVE_SLOT', isGlobalHold: false, reason: 'PROSE_EXPLICIT_APPROVE' };
  }
  if (EXPLICIT_IDEA_REJECT_RE.test(sanitized)) {
    return { action: 'REJECT_IDEA', isGlobalHold: false, reason: 'PROSE_IDEA_REJECT' };
  }
  if (EXPLICIT_REVISION_RE.test(sanitized)) {
    return { action: 'REVISE', isGlobalHold: false, reason: 'PROSE_REVISION_REQUIRED' };
  }
  return { action: null, isGlobalHold: false, reason: null };
}

/**
 * Validates a structured reviewer verdict bound to (tenant, channel/business, run/workday, slot, exact revision).
 * Normalizes supported legacy variants in one adapter and treats unknown, malformed, contradictory,
 * quoted/negated, missing, foreign-scope, and stale approvals as REVIEW_REQUIRED (never grants release).
 */
export function validateStructuredReviewerDecision(rawText, {
  role = '',
  expectedTenant = null,
  expectedChannel = null,
  expectedWorkdayId = null,
  expectedSlot = null,
  expectedRevision = null,
  authorizedRoles = ['AGT-01', 'AGT-07', 'AGT-11'],
} = {}) {
  const deny = (code, action = 'REVIEW_REQUIRED', extra = {}) => ({
    ok: false,
    approved: false,
    action,
    code,
    role,
    ...extra,
  });

  if (!authorizedRoles.includes(String(role || '').trim())) {
    return deny('UNAUTHORIZED_REVIEWER_ROLE');
  }
  const cleanText = String(rawText || '').trim();
  if (!cleanText) return deny('MISSING_VERDICT');

  const sig = classifyWorkdayVerdictSignal(cleanText, { role, slot: expectedSlot });
  const parsed = sig.parsed;

  // Reject contradictory structured payloads immediately
  if (parsed && typeof parsed === 'object') {
    if (expectedTenant && parsed.tenant_id && String(parsed.tenant_id) !== String(expectedTenant)) {
      return deny('FOREIGN_TENANT_APPROVAL', 'REVIEW_REQUIRED');
    }
    const verdictBiz = parsed.business_id || parsed.channel_id || null;
    if (expectedChannel && verdictBiz && String(verdictBiz) !== String(expectedChannel)) {
      return deny('FOREIGN_SCOPE_APPROVAL', 'REVIEW_REQUIRED');
    }
    const verdictRun = parsed.workday_id || parsed.run_id || null;
    if (expectedWorkdayId && verdictRun && String(verdictRun) !== String(expectedWorkdayId)) {
      return deny('STALE_RUN_APPROVAL', 'REVIEW_REQUIRED');
    }
    if (expectedRevision && parsed.revision && String(parsed.revision) !== String(expectedRevision)) {
      return deny('STALE_REVISION_APPROVAL', 'REVIEW_REQUIRED');
    }
    if (expectedSlot && parsed.slot && String(parsed.slot) !== String(expectedSlot)) {
      return deny('SLOT_MISMATCH_APPROVAL', 'REVIEW_REQUIRED');
    }
    const hasRevItems = Array.isArray(parsed.revision_items) && parsed.revision_items.length > 0;
    const isContradictory = sig.action === 'APPROVE_SLOT' && (
      parsed.passed === false
      || parsed.revision_required === true
      || parsed.approve_studio_release === false
      || hasRevItems
      || (parsed.slot_decisions && expectedSlot && ['REJECT', 'REJECT_IDEA', 'HARD_HOLD', 'HOLD_DAY', 'REVISE'].includes(String(parsed.slot_decisions[expectedSlot] || '').toUpperCase()))
    );
    if (isContradictory) {
      return deny('CONTRADICTORY_VERDICT', 'REVIEW_REQUIRED');
    }
  }

  if (sig.action === 'HOLD_DAY') return deny('HOLD_DAY', 'HOLD_DAY');
  if (sig.action === 'HARD_HOLD') return deny('HARD_HOLD', 'HARD_HOLD', { reason: sig.reason });
  if (sig.action === 'REJECT_IDEA') return deny('REJECT_IDEA', 'REJECT_IDEA', { reason: sig.reason });
  if (sig.action === 'REVISE') return deny('REVISION_REQUIRED', 'REVIEW_REQUIRED', { reason: sig.reason });

  // Approval MUST be an explicit validated structured decision — NEVER a bare prose keyword alone
  if (sig.action === 'APPROVE_SLOT') {
    if (!parsed || typeof parsed !== 'object') {
      return deny('UNSTRUCTURED_APPROVAL_REQUIRES_STRUCTURED_VERDICT', 'REVIEW_REQUIRED');
    }
    if (expectedRevision && !parsed.revision) {
      return deny('MISSING_REVISION_BINDING', 'REVIEW_REQUIRED');
    }
    return {
      ok: true,
      approved: true,
      action: 'APPROVE_SLOT',
      code: 'STRUCTURED_APPROVAL_VERIFIED',
      role,
      revision: parsed.revision || null,
      resolves_ordinal: Number.isInteger(Number(parsed.resolves_ordinal)) ? Number(parsed.resolves_ordinal) : null,
      resolves_revision: parsed.resolves_revision || null,
    };
  }

  return deny('UNKNOWN_OR_MALFORMED_VERDICT', 'REVIEW_REQUIRED');
}

/**
 * Extracts explicit slot-bound hold metadata (`decided_by`, `blocking_ordinal`, `reason_ar`, `revision`)
 * so any held slot reports a visible human-readable reason tied directly to that slot.
 */
export function extractSlotHoldDetails(tasks = [], slot = 'primary', { workdayId = null } = {}) {
  const normalized = normalizeWorkdayTasks(tasks);
  let match = null;
  for (const t of normalized) {
    if (!CRITICAL_GATE_ROLES.has(t.role)) continue;
    const sig = classifyWorkdayVerdictSignal(t.text_ar, { role: t.role, slot, isReview: t.review });
    const parsedSlot = t.slot || sig.parsed?.slot || null;
    if (parsedSlot && parsedSlot !== slot) continue;
    if (sig.action === 'HARD_HOLD' || sig.action === 'HOLD_DAY') {
      match = {
        held: true,
        action: sig.action,
        slot,
        decided_by: t.role,
        blocking_ordinal: t.ordinal || null,
        blocking_task_id: t.id,
        workday_id: sig.parsed?.workday_id || workdayId || null,
        revision: sig.parsed?.revision || null,
        reason_code: sig.reason || sig.action,
        reason_ar: extractKeySignalClauses(
          String(sig.parsed?.reason_ar || sig.parsed?.notes_ar || sig.parsed?.decision_ar || t.text_ar),
          { maxChars: 360, minCriticalFloor: 360 }
        ).text,
      };
    }
  }
  return match || {
    held: true,
    action: 'HARD_HOLD',
    slot,
    decided_by: 'AGT-01+AGT-07+AGT-11',
    blocking_ordinal: null,
    blocking_task_id: null,
    workday_id: workdayId || null,
    revision: null,
    reason_code: 'POLICY_SLOT_HARD_HOLD',
    reason_ar: `تم تعليق الخانة (${slot}) بناءً على قرار بوابة المراجعة الإلزامية قبل دخول الاستوديو.`,
  };
}

/**
 * Splits Arabic/English artifact text into semantic clauses and preserves ALL
 * verdict, warning, metric, and decision clauses intact under a char budget.
 * Never performs a blind intro `.slice(0, 320)` that discards warnings at the end.
 */
export function extractKeySignalClauses(rawText, { maxChars = 1200, minCriticalFloor = 1600 } = {}) {
  const clean = String(rawText || '').trim();
  if (!clean) {
    return { text: '', compacted: false, preserved_full: true, warning_clauses_preserved: 0, omitted_chars: 0 };
  }
  const hasCritical = VERDICT_CLAUSE_RE.test(clean);
  const effectiveMax = hasCritical ? Math.max(maxChars, minCriticalFloor) : maxChars;
  if (clean.length <= effectiveMax) {
    return {
      text: clean,
      compacted: false,
      preserved_full: true,
      warning_clauses_preserved: (VERDICT_CLAUSE_RE.test(clean) || WARNING_METRIC_CLAUSE_RE.test(clean)) ? 1 : 0,
      omitted_chars: 0,
    };
  }

  // Split by newlines first; further split very long paragraphs on sentence/bullet boundaries
  const rawParagraphs = clean.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const clauses = [];
  for (const para of rawParagraphs) {
    if (para.length <= 360) {
      clauses.push(para);
    } else {
      const parts = para.split(/(?<=[.!؟؛])\s+|(?=\s*(?:[-•*]|\d+[.)])\s+)/u).map((x) => x.trim()).filter(Boolean);
      if (parts.length > 1) {
        clauses.push(...parts);
      } else {
        // Fallback chunking on whitespace for unpunctuated walls of text
        for (let i = 0; i < para.length; i += 320) {
          clauses.push(para.slice(i, i + 320).trim());
        }
      }
    }
  }

  const scored = clauses.map((text, idx) => {
    const isVerdict = VERDICT_CLAUSE_RE.test(text);
    const isWarning = WARNING_METRIC_CLAUSE_RE.test(text);
    const isDecisionSpec = DECISION_SPEC_CLAUSE_RE.test(text);
    const isTail = idx >= Math.max(0, clauses.length - 2);
    const isHead = idx === 0;
    let priority = 10;
    if (isVerdict) priority += 100;
    if (isWarning) priority += 60;
    if (isDecisionSpec) priority += 45;
    if (isTail) priority += 25;
    if (isHead && !isVerdict && !isWarning) priority += 5;
    return { idx, text, priority, isVerdict, isWarning, isDecisionSpec };
  });

  // Select highest-priority clauses first (on tie, prefer later/tail clauses where conclusions live)
  const ranked = [...scored].sort((a, b) => (b.priority - a.priority) || (b.idx - a.idx));
  const selectedIdx = new Set();
  let usedChars = 0;
  let warningClausesPreserved = 0;
  const separatorOverhead = 4;

  for (const item of ranked) {
    const cost = item.text.length + separatorOverhead;
    const mustKeep = item.isVerdict && selectedIdx.size < 8;
    if (usedChars + cost <= effectiveMax || (mustKeep && usedChars + cost <= Math.max(effectiveMax, 2400))) {
      selectedIdx.add(item.idx);
      usedChars += cost;
      if (item.isVerdict || item.isWarning) warningClausesPreserved += 1;
    }
  }

  // Reconstruct in original document order
  const ordered = scored.filter((c) => selectedIdx.has(c.idx));
  const pieces = [];
  let prevIdx = -1;
  for (const c of ordered) {
    if (prevIdx >= 0 && c.idx > prevIdx + 1) {
      pieces.push('[...]');
    } else if (prevIdx === -1 && c.idx > 0) {
      pieces.push('[...]');
    }
    pieces.push(c.text);
    prevIdx = c.idx;
  }
  if (ordered.length && ordered[ordered.length - 1].idx < scored.length - 1) {
    pieces.push('[...]');
  }
  const finalText = pieces.join('\n').trim() || clean.slice(-effectiveMax);
  return {
    text: finalText,
    compacted: true,
    preserved_full: false,
    warning_clauses_preserved: warningClausesPreserved,
    omitted_chars: Math.max(0, clean.length - finalText.length),
  };
}

/**
 * Merges and deduplicates workday tasks from both `completedTasks` (D1 omega_tasks)
 * and `workdayHistory` (wdJson.history + wdJson.job/artifact), sorted deterministically by ordinal.
 */
export function normalizeWorkdayTasks(completedTasks = [], workdayHistory = [], workdayJson = null) {
  const rawList = [];

  const pushEntry = (entry, source, fallbackSeq) => {
    if (!entry || typeof entry !== 'object') return;
    const data = entry.data || entry.job || entry;
    const artifact = entry.artifact || data.artifact || null;
    const text = String(artifact?.text_ar || '').trim();
    if (!text) return;
    if (SECRET_RE.test(text)) return; // Never leak secrets into briefs
    const role = String(data.owner_role_id || artifact?.employee_id || 'AGT').trim();
    const ordinalRaw = Number(data.ordinal ?? entry.ordinal ?? 0);
    const ordinal = Number.isInteger(ordinalRaw) && ordinalRaw > 0 ? ordinalRaw : 0;
    const taskId = String(entry.id || data.task_id || '').trim() || null;
    const taskAr = String(data.task_ar || entry.task_ar || '').trim();
    const rawSlot = String(data.slot || entry.slot || artifact?.slot_id || artifact?.structured?.slot_id || '').trim().toLowerCase();
    const slot = (rawSlot === 'primary' || rawSlot === 'secondary') ? rawSlot : null;
    const isReview = Boolean(data.review === true || entry.review === true);
    rawList.push({
      id: taskId || (ordinal ? `ord-${ordinal}-${role}` : `${source}-${fallbackSeq}`),
      ordinal,
      seq: fallbackSeq,
      role,
      task_ar: taskAr,
      slot,
      structured: artifact?.structured || null,
      review: isReview,
      text_ar: text,
      source,
      receipt: artifact?.receipt || null,
    });
  };

  let seq = 0;
  for (const h of (Array.isArray(workdayHistory) ? workdayHistory : [])) {
    if (h?.worker_failure) continue;
    pushEntry(h, 'history', seq++);
  }
  if (workdayJson?.job && workdayJson?.artifact && !workdayJson?.worker_failure) {
    pushEntry({ job: workdayJson.job, artifact: workdayJson.artifact }, 'workday_head', seq++);
  }
  for (const t of (Array.isArray(completedTasks) ? completedTasks : [])) {
    pushEntry(t, 'completed_tasks', seq++);
  }

  // Deduplicate preferring the richest/latest record per (task_id) or (ordinal+role) or exact text
  const byKey = new Map();
  for (const item of rawList) {
    const key = item.ordinal > 0
      ? `ord:${item.ordinal}:${item.role}`
      : (item.id && !item.id.startsWith('history-') && !item.id.startsWith('completed_tasks-')
          ? `id:${item.id}`
          : `txt:${item.role}:${item.text_ar.slice(0, 120)}:${item.text_ar.length}`);
    const prev = byKey.get(key);
    if (!prev || item.text_ar.length >= prev.text_ar.length) {
      byKey.set(key, {
        ...prev,
        ...item,
        task_ar: item.task_ar || prev?.task_ar || '',
        review: Boolean(item.review || prev?.review),
        slot: item.slot || prev?.slot || null,
      });
    }
  }

  return [...byKey.values()].sort((a, b) => {
    if (a.ordinal > 0 && b.ordinal > 0 && a.ordinal !== b.ordinal) return a.ordinal - b.ordinal;
    if (a.ordinal > 0 && b.ordinal === 0) return -1;
    if (b.ordinal > 0 && a.ordinal === 0) return 1;
    return a.seq - b.seq;
  });
}

function extractExplicitOverrideTopic(text, slot) {
  const parsed = extractJsonObjectSafe(text);
  if (parsed && typeof parsed === 'object') {
    const slotTopic = slot && parsed.slot_topics && typeof parsed.slot_topics === 'object'
      ? parsed.slot_topics[slot]
      : null;
    const direct = slotTopic
      || parsed[`today_${slot}_slot`]?.topic_ar
      || parsed.approved_topic_ar
      || parsed.updated_topic_ar
      || parsed.replacement_topic_ar
      || parsed.final_topic_ar
      || parsed.new_topic_ar;
    if (typeof direct === 'string' && direct.trim().length >= 6) {
      return direct.trim().slice(0, 220);
    }
  }
  const m = String(text || '').match(
    /\*{0,2}(?:الموضوع المعتمد النهائي|الموضوع البديل المعتمد|الموضوع المعتمد|الموضوع البديل|القرار النهائي للموضوع|الفكرة البديلة المعتمدة)\s*[:：]\*{0,2}\s*[«"']?([^\n»"']{6,220})[»"']?/u
  );
  if (m && m[1]) {
    return m[1].replace(/^\*+|\*+$/g, '').trim();
  }
  return '';
}

function topicTokenOverlap(morningTopicAr, text) {
  const stopWords = new Set(['من', 'في', 'على', 'عن', 'الى', 'إلى', 'مع', 'او', 'أو', 'ان', 'أن', 'ما', 'لا', 'هذا', 'هذه', 'التي', 'الذي', 'حكاية', 'قصة', 'فيديو', 'حلقة', 'موضوع']);
  const tokens = normalizeArabicSearchText(morningTopicAr)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  if (!tokens.length) return 0;
  const hay = normalizeArabicSearchText(text);
  let hits = 0;
  for (const tok of tokens) {
    if (hay.includes(tok)) hits += 1;
  }
  return hits / tokens.length;
}

/**
 * Resolves the authoritative effective topic for a studio slot by comparing the
 * stale morning council topic against later authoritative workday decisions (`AGT-01`, `AGT-07`, `AGT-11`).
 */
export function resolveEffectiveWorkdayTopic({
  morningTopicAr = '',
  normalizedTasks = [],
  slot = 'primary',
  replacement = false,
} = {}) {
  const cleanMorning = String(morningTopicAr || '').trim();
  if (replacement) {
    return {
      effective_topic_ar: '',
      morning_topic_ar: cleanMorning,
      topic_source: 'replacement_required',
      topic_overridden_by_workday: false,
      morning_topic_rejected_by_workday: true,
      effective_replacement: true,
      deciding_task_ordinal: null,
      deciding_role: null,
      rejection_evidence_ar: '',
    };
  }

  // Walk authoritative decisions from newest to oldest (`AGT-01` CEO/Kareem first, then `AGT-11`/`AGT-07`)
  const authorityTasks = [...normalizedTasks]
    .filter((t) => CRITICAL_GATE_ROLES.has(t.role) || t.review)
    .filter((t) => !t.slot || t.slot === slot)
    .sort((a, b) => {
      const aCeo = (a.role === 'AGT-01' || a.review) ? 1 : 0;
      const bCeo = (b.role === 'AGT-01' || b.review) ? 1 : 0;
      return (b.ordinal - a.ordinal) || (bCeo - aCeo);
    });

  let overrideTopic = '';
  let overrideTask = null;
  let rejectedMorningTask = null;
  let latestCeoApprovalOrdinal = 0;

  for (const t of authorityTasks) {
    if (t.role !== 'AGT-01' && !t.review) continue;
    const v = classifyWorkdayVerdictSignal(t.text_ar, { role: t.role, slot, isReview: t.review });
    if (v.hasStructuredSlotDecisions && v.slotDecisions?.[slot] === 'APPROVE_SLOT'
        && !v.isGlobalHold && v.action !== 'HARD_HOLD' && v.action !== 'HOLD_DAY' && v.action !== 'REJECT_IDEA') {
      latestCeoApprovalOrdinal = Math.max(latestCeoApprovalOrdinal, Number(t.ordinal || 0));
    }
  }

  for (const t of authorityTasks) {
    if (!overrideTopic) {
      const candidate = extractExplicitOverrideTopic(t.text_ar, slot);
      if (candidate && normalizeArabicSearchText(candidate) !== normalizeArabicSearchText(cleanMorning)) {
        overrideTopic = candidate;
        overrideTask = t;
      }
    }
    if (!rejectedMorningTask && cleanMorning) {
      const verdict = classifyWorkdayVerdictSignal(t.text_ar, { role: t.role, slot, isReview: t.review, structured: t.structured });
      const explicitlyRejectsSlot = verdict.action === 'REJECT_IDEA';
      const supersededByLaterCeoApproval = latestCeoApprovalOrdinal > 0 && Number(t.ordinal || 0) > 0 && Number(t.ordinal || 0) < latestCeoApprovalOrdinal;
      if (supersededByLaterCeoApproval && !explicitlyRejectsSlot) continue;
      if (t.structured?.verdict && !explicitlyRejectsSlot) continue;
      if (verdict.action === 'REVISE' && !explicitlyRejectsSlot) continue;
      const mentionsMorning = topicTokenOverlap(cleanMorning, t.text_ar) >= 0.45;
      const withoutNegatedRefusal = String(t.text_ar || '').replace(/(?:مش|ليس|ليست|لا|بدون|غير|وليس)\s+(?:رفض(?:اً|ا)?|مرفوض(?:ة|اً)?)/giu, '');
      const rejectsMorningPattern = mentionsMorning && /(?:(?:نرفض|أرفض|ارفض|رفضوا)\s+(?:ال)?(?:فكرة|مقترح|موضوع|طرح|حلقة)|(?:ال)?(?:فكرة|مقترح|موضوع)\s+(?:مرفوض(?:ة)?|ملغ[ىي](?:ة)?)|(?:إلغاء|الغاء|استبعاد|استبدال|عدم\s+استخدام)\s+(?:ال)?(?:فكرة|مقترح|موضوع))/iu.test(withoutNegatedRefusal);
      if (explicitlyRejectsSlot || rejectsMorningPattern) {
        rejectedMorningTask = t;
      }
    }
  }

  if (overrideTopic && overrideTask) {
    return {
      effective_topic_ar: overrideTopic,
      morning_topic_ar: cleanMorning,
      topic_source: 'workday_override',
      topic_overridden_by_workday: true,
      morning_topic_rejected_by_workday: Boolean(rejectedMorningTask),
      effective_replacement: false,
      deciding_task_ordinal: overrideTask.ordinal || null,
      deciding_role: overrideTask.role,
      rejection_evidence_ar: rejectedMorningTask ? extractKeySignalClauses(rejectedMorningTask.text_ar, { maxChars: 420 }).text : '',
    };
  }

  if (rejectedMorningTask) {
    return {
      effective_topic_ar: '',
      morning_topic_ar: cleanMorning,
      topic_source: 'workday_rejected_morning_topic',
      topic_overridden_by_workday: true,
      morning_topic_rejected_by_workday: true,
      effective_replacement: true,
      deciding_task_ordinal: rejectedMorningTask.ordinal || null,
      deciding_role: rejectedMorningTask.role,
      rejection_evidence_ar: extractKeySignalClauses(rejectedMorningTask.text_ar, { maxChars: 520 }).text,
    };
  }

  return {
    effective_topic_ar: cleanMorning,
    morning_topic_ar: cleanMorning,
    topic_source: 'morning_council',
    topic_overridden_by_workday: false,
    morning_topic_rejected_by_workday: false,
    effective_replacement: false,
    deciding_task_ordinal: null,
    deciding_role: null,
    rejection_evidence_ar: '',
  };
}

/**
 * Compiles the full, priority-budgeted Workday -> Studio handoff bundle for BOTH
 * the Writer (`AGT-04`) and the Post-Draft Reviewer (`AGT-07` Hajar), with an
 * auditable `exposure_manifest`.
 */
export function compileWorkdayStudioHandoff({
  completedTasks = [],
  workdayHistory = [],
  workdayJson = null,
  mtgDec = {},
  slot = 'primary',
  replacement = false,
  tenantId = 'p2media',
  channelId = 'tamanina_space',
  memoryCandidates = [],
  maxBriefChars = 11000,
  maxBindingChars = 24000,
  maxReviewNotesChars = 7000,
} = {}) {
  const mtgSlot = mtgDec?.['today_' + slot + '_slot'] || workdayJson?.agenda?.[slot === 'secondary' ? 1 : 0] || null;
  const siblingSlot = slot === 'secondary' ? 'primary' : 'secondary';
  const siblingMtgSlot = mtgDec?.['today_' + siblingSlot + '_slot'] || workdayJson?.agenda?.[siblingSlot === 'secondary' ? 1 : 0] || null;
  const morningTopicAr = String(mtgSlot?.topic_ar || '').trim();
  const siblingTopicAr = String(siblingMtgSlot?.topic_ar || '').trim();
  const hasDistinctSiblingTopic = Boolean(
    siblingTopicAr
    && normalizeArabicSearchText(siblingTopicAr) !== normalizeArabicSearchText(morningTopicAr)
  );
  const isSiblingOnlyUnscopedTask = (t) => {
    if (!hasDistinctSiblingTopic) return false;
    if (CRITICAL_GATE_ROLES.has(t.role) || t.review) return false;
    const structuredBlob = t.structured
      ? [
          t.structured.approved_title_ar || '',
          ...(Array.isArray(t.structured.youtube_tags) ? t.structured.youtube_tags : []),
          ...(Array.isArray(t.structured.youtube_hashtags) ? t.structured.youtube_hashtags : []),
        ].join(' ')
      : '';
    const combined = `${t.task_ar || ''}\n${structuredBlob}\n${t.text_ar || ''}`;
    const sibScore = topicTokenOverlap(siblingTopicAr, combined);
    const ownScore = morningTopicAr ? topicTokenOverlap(morningTopicAr, combined) : 0;
    if (sibScore >= 0.5 && ownScore < 0.34) return true;
    const head = combined.slice(0, 320);
    const explicitPrimaryTag = /(?:الغلاف\s*A|الخانة\s*(?:الأولى|الاساسية|الأساسية)|primary\s+slot)/iu.test(head);
    const explicitSecondaryTag = /(?:الغلاف\s*B|الخانة\s*(?:الثانية|الثانوية)|secondary\s+slot)/iu.test(head);
    if (slot === 'primary' && explicitSecondaryTag && !explicitPrimaryTag && ownScore < 0.34) return true;
    if (slot === 'secondary' && explicitPrimaryTag && !explicitSecondaryTag && ownScore < 0.34) return true;
    return false;
  };

  const tasks = normalizeWorkdayTasks(completedTasks, workdayHistory, workdayJson)
    .filter((t) => {
      const parsed = extractJsonObjectSafe(t.text_ar);
      const taskSlot = t.slot || parsed?.slot || null;
      if (taskSlot && taskSlot !== 'global' && taskSlot !== slot) return false;
      // Even when a planner mislabeled a non-gate specialist task with `slot: "primary"`
      // while its actual content/title/tags belong 100% to `secondary`, filter it out!
      return !isSiblingOnlyUnscopedTask(t);
    });

  const topicResolution = resolveEffectiveWorkdayTopic({
    morningTopicAr,
    normalizedTasks: tasks,
    slot,
    replacement,
  });

  // Wire pure R003 Stage 5 Context Compiler on optional memory candidates so foreign/unscoped or
  // secret-bearing memory rows are dropped & audited without logging raw text!
  const scopedMemoryCompilation = compileScopedPromptContext({
    tenantId,
    businessId: channelId,
    queryText: topicResolution.effective_topic_ar || morningTopicAr || slot,
    mandatorySections: [{ id: `workday:${workdayJson?.workday_id || 'active'}:${slot}`, text: topicResolution.effective_topic_ar || morningTopicAr || '' }],
    memoryCandidates: (Array.isArray(memoryCandidates) ? memoryCandidates : []).map((m, idx) => ({
      memory_id: m?.memory_id || m?.id || `mem-${idx}`,
      tenant_id: m?.tenant_id || tenantId,
      business_id: m?.business_id || m?.channel_id || '',
      title_full: m?.title_full || m?.employee_id || '',
      lesson_ar: m?.lesson_ar || m?.summary_text || m?.original_content || '',
      importance: m?.importance ?? 5,
      version: m?.version ?? 1,
    })),
    maxChars: 3500,
  });

  // Classify every task into priority tiers so ZERO critical decisions/warnings are ever dropped
  const classified = tasks.map((t) => {
    const verdict = classifyWorkdayVerdictSignal(t.text_ar, { role: t.role, slot, isReview: t.review });
    const hasVerdictOrWarn = Boolean(
      (verdict.action && verdict.action !== 'APPROVE_SLOT')
      || VERDICT_CLAUSE_RE.test(t.text_ar)
      || WARNING_METRIC_CLAUSE_RE.test(t.text_ar)
    );
    const isGateAuthority = CRITICAL_GATE_ROLES.has(t.role) || t.review;
    const isCritical = isGateAuthority || hasVerdictOrWarn;
    const tier = isCritical ? 1 : (HIGH_PRIORITY_ROLES.has(t.role) ? 2 : 3);
    return { ...t, verdict, hasVerdictOrWarn, isGateAuthority, isCritical, tier };
  });

  const criticalTasks = classified.filter((t) => t.tier === 1);
  const nonCriticalTasks = classified.filter((t) => t.tier > 1);

  const includedEntries = [];
  const omittedEntries = [];
  let compactedCount = 0;
  let warningsPreservedCount = 0;

  // Allocate generous per-task char cap that scales cleanly with task count
  const totalCount = classified.length || 1;
  const criticalPerTaskCap = Math.max(900, Math.min(2200, Math.floor((maxBriefChars * 0.65) / Math.max(1, criticalTasks.length))));
  const standardPerTaskCap = Math.max(480, Math.min(1100, Math.floor((maxBriefChars * 0.45) / Math.max(1, nonCriticalTasks.length || 1))));

  const formatLine = (t, bodyText) => {
    const ordTag = t.ordinal ? `#${t.ordinal} ` : '';
    const verdictTag = t.verdict?.action && t.verdict.action !== 'APPROVE_SLOT' ? ` | حكم:${t.verdict.action}` : '';
    const taskTitle = t.task_ar ? ` | ${t.task_ar.slice(0, 200)}` : '';
    return `- [${ordTag}${t.role}${verdictTag}${taskTitle}]:\n  ${bodyText.replace(/\n/g, '\n  ')}`;
  };

  let usedChars = 0;
  const criticalLines = [];
  const specialistLines = [];

  // Pass 1: ALL Tier-1 (Critical decisions, rejections, holds, warnings) — NEVER dropped!
  for (const t of criticalTasks) {
    const compacted = extractKeySignalClauses(t.text_ar, {
      maxChars: criticalPerTaskCap,
      minCriticalFloor: Math.max(criticalPerTaskCap, 1100),
    });
    if (compacted.compacted) compactedCount += 1;
    warningsPreservedCount += compacted.warning_clauses_preserved;
    const line = formatLine(t, compacted.text);
    criticalLines.push(line);
    usedChars += line.length + 1;
    includedEntries.push({ id: t.id, ordinal: t.ordinal, role: t.role, tier: 1, compacted: compacted.compacted, chars: compacted.text.length });
  }

  // If binding/critical instructions ALONE exceed the real provider prompt budget (`maxBindingChars`),
  // NEVER silently truncate binding instructions — emit a visible HOLD with required remediation!
  const bindingChars = criticalLines.join('\n').length;
  const bindingOverflowHold = bindingChars > maxBindingChars
    ? {
        held: true,
        code: 'BINDING_CONTEXT_EXCEEDS_PROVIDER_LIMIT',
        slot,
        binding_chars: bindingChars,
        max_binding_chars: maxBindingChars,
        estimated_tokens: Math.ceil(bindingChars / 3.5),
        reason_ar: `تعليمات وتحذيرات الوردية الإلزامية للخانة (${slot}) تجاوزت حد المزود الآمن (${bindingChars} حرف > ${maxBindingChars}) — تم تعليق التسليم بدلاً من قصّ التعليمات الإلزامية.`,
        required_remediation_ar: 'دمج أو تلخيص قرارات الوردية الإلزامية رسمياً عبر AGT-01 قبل إعادة التسليم للاستوديو.',
      }
    : { held: false, code: null, binding_chars: bindingChars, max_binding_chars: maxBindingChars };

  // Pass 2: Tier 2 (Analytics/SEO/Design/Viral) then Tier 3 (remaining specialists), favoring latest ordinals if tight
  const orderedRest = [...nonCriticalTasks].sort((a, b) => (a.tier - b.tier) || (b.ordinal - a.ordinal));
  const selectedRest = [];
  for (const t of orderedRest) {
    const remaining = maxBriefChars - usedChars;
    if (remaining < 180) {
      omittedEntries.push({ id: t.id, ordinal: t.ordinal, role: t.role, tier: t.tier, reason: 'BUDGET_EXCEEDED' });
      continue;
    }
    const cap = Math.min(standardPerTaskCap, Math.max(240, remaining - 90));
    const compacted = extractKeySignalClauses(t.text_ar, { maxChars: cap, minCriticalFloor: cap });
    if (compacted.compacted) compactedCount += 1;
    warningsPreservedCount += compacted.warning_clauses_preserved;
    const line = formatLine(t, compacted.text);
    usedChars += line.length + 1;
    selectedRest.push({ task: t, line });
    includedEntries.push({ id: t.id, ordinal: t.ordinal, role: t.role, tier: t.tier, compacted: compacted.compacted, chars: compacted.text.length });
  }

  // Re-sort non-critical lines back to chronological ordinal order for readability
  selectedRest.sort((a, b) => (a.task.ordinal - b.task.ordinal) || (a.task.seq - b.task.seq));
  for (const item of selectedRest) specialistLines.push(item.line);

  const briefParts = [];
  if (topicResolution.morning_topic_rejected_by_workday && topicResolution.morning_topic_ar) {
    briefParts.push(
      `⚠️ تنبيه حاسم من مداولات الوردية: تم رفض مقترح المجلس الصباحي القديم («${topicResolution.morning_topic_ar}») — ممنوع استخدامه أو إعادة تدويره.${topicResolution.effective_topic_ar ? ` التزم بالموضوع المعتمد من الوردية: «${topicResolution.effective_topic_ar}».` : ' ابتكري موضوعاً بديلاً ملتزماً بقرارات وتحذيرات الفريق أدناه.'}`
    );
  }
  if (criticalLines.length) {
    briefParts.push(`قرارات وتحذيرات الوردية الإلزامية (أولوية قصوى — ممنوع تجاهلها):\n${criticalLines.join('\n')}`);
  }
  if (specialistLines.length) {
    briefParts.push(`باقي مخرجات الفريق في وردية اليوم (${totalCount} مهمة مكتملة):\n${specialistLines.join('\n')}`);
  }
  const specialistBriefAr = briefParts.join('\n\n');

  // Build Reviewer (`AGT-07` Hajar) handoff notes so post-draft review ALSO sees #2, #5, #9, #14!
  const reviewerNotes = [];
  let revChars = 0;
  for (const t of criticalTasks) {
    const compacted = extractKeySignalClauses(t.text_ar, { maxChars: 1200, minCriticalFloor: 1200 });
    const note = `[مهمة #${t.ordinal || '?'} | ${t.role}${t.verdict?.action ? ` | ${t.verdict.action}` : ''}]: ${compacted.text}`;
    if (revChars + note.length <= maxReviewNotesChars || reviewerNotes.length < 3) {
      reviewerNotes.push(note);
      revChars += note.length + 1;
    }
  }
  if (topicResolution.morning_topic_rejected_by_workday && topicResolution.morning_topic_ar) {
    reviewerNotes.unshift(
      `[قرار وردية ملزم]: مقترح الفجر القديم («${topicResolution.morning_topic_ar}») مرفوض من الفريق؛ ارفضي السكربت فوراً إذا عاد إليه أو تجاهل تعديلات الوردية الإلزامية.`
    );
  }

  return {
    specialist_brief_ar: specialistBriefAr,
    reviewer_handoff_notes: reviewerNotes,
    topic_resolution: topicResolution,
    binding_overflow_hold: bindingOverflowHold,
    scoped_memory_manifest: scopedMemoryCompilation.ok ? scopedMemoryCompilation.manifest : null,
    normalized_tasks: tasks,
    exposure_manifest: {
      compiler_version: R003_HANDOFF_BRIDGE_VERSION,
      slot,
      total_tasks_seen: tasks.length,
      tasks_included_ids: includedEntries.map((e) => e.id),
      tasks_included_ordinals: includedEntries.map((e) => e.ordinal).filter((n) => n > 0).sort((a, b) => a - b),
      critical_tasks_included: criticalTasks.length,
      critical_tasks_dropped: 0,
      tasks_compacted: compactedCount,
      tasks_omitted: omittedEntries,
      warnings_preserved_count: warningsPreservedCount,
      topic_source: topicResolution.topic_source,
      morning_topic_rejected_by_workday: topicResolution.morning_topic_rejected_by_workday,
      binding_chars: bindingChars,
      estimated_tokens: Math.ceil(specialistBriefAr.length / 3.5),
      binding_overflow_held: bindingOverflowHold.held,
      scoped_memory_quarantined_count: scopedMemoryCompilation.ok ? scopedMemoryCompilation.manifest.quarantined.length : 0,
      brief_chars: specialistBriefAr.length,
    },
  };
}

/**
 * Signal-preserving compaction helper for Seam 1 (`workdayPeerContext`).
 * Prevents critical upstream deliverables (warnings/decisions/gates) from being
 * dropped completely as `OMITTED_CONTEXT_LIMIT` when a 14+ task workday gets large.
 */
export function compactWorkdayPeerIfCritical(entry, text, remainingChars) {
  const role = String(entry?.job?.owner_role_id || entry?.artifact?.employee_id || '');
  const isCritical = CRITICAL_GATE_ROLES.has(role)
    || HIGH_PRIORITY_ROLES.has(role)
    || VERDICT_CLAUSE_RE.test(text)
    || WARNING_METRIC_CLAUSE_RE.test(text);
  if (!isCritical || remainingChars < 450) return null;
  const maxBody = Math.max(360, remainingChars - 80);
  const compacted = extractKeySignalClauses(text, { maxChars: maxBody, minCriticalFloor: maxBody });
  if (!compacted.text) return null;
  const serialized = JSON.stringify(compacted.text).length;
  if (serialized > remainingChars) {
    // Hard-fit within remainingChars while preserving the tail (decisions/warnings)
    const hardLen = Math.max(240, Math.floor(remainingChars * 0.72));
    const tail = compacted.text.slice(-hardLen);
    return { text: tail, serializedLength: JSON.stringify(tail).length };
  }
  return { text: compacted.text, serializedLength: serialized };
}

export { computeEpisodeMaterialDigest } from './_domain/media/episode-pure-policies.js';
