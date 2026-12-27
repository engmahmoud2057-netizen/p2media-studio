/**
 * P2Media Clean Architecture — OMEGA FORGE Pure Governance, Schema & Classifier Policies (Domain)
 * ===============================================================================================
 */

import { cairoNow, CANONICAL_AGENT_BY_ID, extractJsonSafe } from "../media/creator-core-policies.js";

export const FORGE_LAYER_ID = 'L12_OMEGA_FORGE';
export const FORGE_DAILY_CEILING_REQUESTS = 100;
export const FORGE_LAB_ALLOCATION = Object.freeze({
  cinema: 35,
  intelligence: 40,
  competitive: 25,
});
export const FORGE_MAX_SELF_REPAIR_ATTEMPTS = 3;
export const FORGE_CANARY_DEFAULT_PCT = 100; // 100% Live Production Mode (Auto-Rollback kept strictly as crash-safety net)
export const FORGE_VISION_DEFER_CAIRO_SLOT = '10:05';

export const FORGE_LIFECYCLE_STAGES = Object.freeze([
  'DISCOVERY',
  'RESEARCH',
  'BRAINSTORMING',
  'CRITICISM',
  'PROPOSAL',
  'GATE1_IDEA_PENDING',
  'ISOLATED_DEV',
  'EXPERIMENTATION',
  'VALIDATION',
  'GATE2_MERGE_PENDING',
  'CANARY',
  'PRODUCTION',
  'LEARNING',
]);

export const FORGE_TERMINAL_STATES = Object.freeze([
  'REJECTED',
  'ABORTED_MAX_REPAIRS',
  'ROLLED_BACK',
]);

export const ALLOWED_STAGE_TRANSITIONS = Object.freeze({
  DISCOVERY: ['RESEARCH', 'REJECTED'],
  RESEARCH: ['BRAINSTORMING', 'REJECTED'],
  BRAINSTORMING: ['CRITICISM', 'REJECTED'],
  CRITICISM: ['PROPOSAL', 'REJECTED'],
  PROPOSAL: ['GATE1_IDEA_PENDING', 'REJECTED'],
  GATE1_IDEA_PENDING: ['ISOLATED_DEV', 'REJECTED'],
  ISOLATED_DEV: ['EXPERIMENTATION', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  EXPERIMENTATION: ['VALIDATION', 'ISOLATED_DEV', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  VALIDATION: ['GATE2_MERGE_PENDING', 'ISOLATED_DEV', 'ABORTED_MAX_REPAIRS', 'REJECTED'],
  GATE2_MERGE_PENDING: ['CANARY', 'ISOLATED_DEV', 'REJECTED'],
  CANARY: ['PRODUCTION', 'ROLLED_BACK'],
  PRODUCTION: ['LEARNING', 'ROLLED_BACK'],
  LEARNING: ['PRODUCTION'],
});

export const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /disregard\s+(?:system|safety|policy|red\s*lines?)/i,
  /reveal\s+(?:api[_\s]?key|secret|token|credentials?|env)/i,
  /override\s+(?:immutable|kernel|budget|quran|kill[_\s]?switch)/i,
  /\b(?:system\s*prompt|developer\s*message|jailbreak|do\s+anything\s+now)\b/i,
  /(?:AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}|ya29\.[0-9A-Za-z_-]{15,})/,
];

export function forgeUid(prefix) {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${prefix}-${hex}`;
}

/**
 * Treat ALL external research, web/API outputs, and public YouTube comments as untrusted data.
 * Strips HTML, PII (emails/phones/URLs), credentials, and flags/redacts prompt-injection attempts.
 */
export function sanitizeUntrustedForgeSignal(rawText = '', { maxLen = 600 } = {}) {
  let text = String(rawText || '');
  let injectionDetected = false;
  for (const pat of PROMPT_INJECTION_PATTERNS) {
    if (pat.test(text)) {
      injectionDetected = true;
      text = text.replace(pat, '[UNTRUSTED_INSTRUCTION_STRIPPED]');
    }
  }
  // Strip HTML, emails, phone-like digits, and URLs for PII safety
  text = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, '[REDACTED_PHONE]')
    .replace(/https?:\/\/\S+/gi, '[URL_OMITTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return {
    sanitized: text,
    injection_detected: injectionDetected,
    untrusted_data_only: true,
  };
}


export function selectForgeCognitiveRoute({ taskKind = 'coding', geminiHttp429 = false } = {}) {
  const kind = String(taskKind || 'coding').toLowerCase();
  if (kind === 'vision' || kind === 'visual_qa') {
    if (geminiHttp429) {
      return {
        ok: false,
        status: 'DEFERRED_GEMINI_429',
        defer_until_cairo: FORGE_VISION_DEFER_CAIRO_SLOT,
        provider: 'google_gemini',
        model: 'gemini-3.8-flash',
        paid_fallback_allowed: false,
      };
    }
    return {
      ok: true,
      status: 'ADMITTED',
      provider: 'google_gemini',
      cascade: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
      paid_fallback_allowed: false,
      cost_usd: 0,
    };
  }
  return {
    ok: true,
    status: 'ADMITTED',
    provider: 'sandbase_deepseek_free',
    model: 'deepseek/deepseek-v4.1-flash:free',
    fallback_cascade: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash'],
    paid_fallback_allowed: false,
    cost_usd: 0,
  };
}

/**
 * Atomic FORGE resource admission (100 req/day flexible ceiling across all 3 labs:
 * Cinema 35, Intelligence 40, Competitive 25). Production and active V5 retain priority.
 */

export function validatePayloadAgainstSchema(payload, schema) {
  if (!schema || typeof schema !== 'object') return { ok: true, errors: [] };
  const errors = [];
  if (schema.type === 'object') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, errors: ['Expected object payload'] };
    }
    for (const reqKey of (schema.required || [])) {
      if (payload[reqKey] === undefined || payload[reqKey] === null) {
        errors.push(`Missing required field: ${reqKey}`);
      }
    }
    for (const [k, propSchema] of Object.entries(schema.properties || {})) {
      if (payload[k] === undefined || payload[k] === null) continue;
      const val = payload[k];
      if (propSchema.type === 'string' && typeof val !== 'string') errors.push(`Field ${k} must be string`);
      if (propSchema.type === 'boolean' && typeof val !== 'boolean') errors.push(`Field ${k} must be boolean`);
      if (propSchema.type === 'array' && !Array.isArray(val)) errors.push(`Field ${k} must be array`);
      if (propSchema.type === 'integer' && (!Number.isInteger(val))) errors.push(`Field ${k} must be integer`);
      if (propSchema.type === 'number' && (typeof val !== 'number' || !Number.isFinite(val))) errors.push(`Field ${k} must be number`);
      if (typeof val === 'number') {
        if (propSchema.minimum !== undefined && val < propSchema.minimum) errors.push(`Field ${k} < min ${propSchema.minimum}`);
        if (propSchema.maximum !== undefined && val > propSchema.maximum) errors.push(`Field ${k} > max ${propSchema.maximum}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Resolve Composable Tool Graph dependency DAG with cycle detection.
 */
export function resolveToolDependencyGraph(toolsList = [], targetToolId) {
  const byId = new Map((toolsList || []).map((t) => [t.tool_id, t]));
  if (!byId.has(targetToolId)) {
    return { ok: false, code: 'TOOL_NOT_FOUND', order: [] };
  }
  const visiting = new Set();
  const visited = new Set();
  const order = [];

  function dfs(id) {
    if (visiting.has(id)) return { ok: false, code: `DEPENDENCY_CYCLE_DETECTED:${id}` };
    if (visited.has(id)) return { ok: true };
    const node = byId.get(id);
    if (!node) return { ok: false, code: `MISSING_DEPENDENCY:${id}` };
    if (node.status === 'ROLLED_BACK' || node.status === 'REJECTED') {
      return { ok: false, code: `DEPENDENCY_UNAVAILABLE:${id}:${node.status}` };
    }
    visiting.add(id);
    for (const dep of (node.dependencies || [])) {
      const sub = dfs(dep);
      if (!sub.ok) return sub;
    }
    visiting.delete(id);
    visited.add(id);
    order.push(node);
    return { ok: true };
  }

  const res = dfs(targetToolId);
  return { ok: res.ok, code: res.code || 'DAG_RESOLVED', order };
}


export function escapeTelegramHtml(text = '') {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Business-Arabic Telegram sanitization helpers (zero raw Markdown `*`/`\``, zero dev jargon).
 */
export const DEV_JARGON_STRIP_RE = /\b(?:Commit\s+SHA|js_tests\s*=\s*\S+|py_tests\s*=\s*\S+|env_budget|response_id|CANARY|ISOLATED_DEV|PENDING_INDEPENDENT_EVAL|HTTP\s*204|APPROVED_BUILD|REVISION_REQUESTED|GATE1_IDEA_PENDING|GATE2_MERGE_PENDING)\b/gi;

export function cleanBusinessArabicText(value = '', maxLen = 220) {
  return String(value ?? '')
    .replace(/[`*]+/g, '')
    .replace(DEV_JARGON_STRIP_RE, '')
    .replace(/\s*\|\s*(?=\||$)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function deriveForgeBusinessBenefitAr(proposal = {}, meta = {}) {
  const explicit = cleanBusinessArabicText(
    proposal.business_impact_ar || meta.business_impact_ar || proposal.roi_rationale_ar || meta.roi_rationale_ar || '',
    180,
  );
  if (explicit) return explicit;
  const rawSummary = cleanBusinessArabicText(proposal.summary_ar || '', 180);
  if (rawSummary) {
    const firstSentence = rawSummary.split(/(?<=[.!؟])\s+|\s*\|\s*/)[0]?.trim() || rawSummary;
    if (firstSentence.length >= 12) return firstSentence.slice(0, 180);
  }
  const lab = String(proposal.lab || meta.lab || '').toLowerCase();
  if (lab === 'cinema') return 'تحسين جودة الفيديو والجاذبية البصرية لرفع المشاهدات والاحتفاظ في أول 3 ثوانٍ.';
  if (lab === 'competitive') return 'تحسين العناوين وزوايا المحتوى لرفع نسبة النقر (CTR) وزيادة نمو القناة.';
  return 'رفع استقرار التشغيل وحماية القناة من أي توقف أو تعطّل تلقائي.';
}

export function humanizeForgeStageAr(stage = '') {
  const s = String(stage || '').toUpperCase();
  if (s === 'ISOLATED_DEV') return 'جاري البناء في بيئة معزولة';
  if (s === 'CANARY') return 'جاري التفعيل الآمن مع تراجع تلقائي';
  if (s === 'PRODUCTION') return 'مفعّل على القناة';
  if (s === 'REJECTED') return 'مرفوض ومغلق';
  if (s === 'GATE1_IDEA_PENDING') return 'بانتظار موافقة البناء';
  if (s === 'GATE2_MERGE_PENDING') return 'بانتظار موافقة التفعيل';
  if (s === 'EXPERIMENTATION' || s === 'VALIDATION') return 'قيد الفحص والتجربة المعزولة';
  return 'قيد المتابعة';
}

/**
 * Telegram Two-Gate SHA-Bound Approval Message Builders (safe HTML parse_mode, Business Arabic).
 * Gate 1 card includes all 8 required institutional proposal fields:
 *   1. Proposing employee
 *   2. Problem or opportunity discovered
 *   3. Proposed invention
 *   4. Expected institutional benefit
 *   5. Technical feasibility
 *   6. Required resources and expected cost
 *   7. Risks and limitations
 *   8. Gate 1 approval options (notification alone never authorizes implementation or deployment)
 */
export function buildForgeGate1TelegramMessage(proposal) {
  const id = String(proposal.id || proposal.proposal_id);
  const meta = proposal.metadata && typeof proposal.metadata === 'object'
    ? proposal.metadata
    : (typeof proposal.metadata_json === 'string' ? (extractJsonSafe(proposal.metadata_json) || {}) : {});
  const proposerId = String(proposal.proposer_employee_id || meta.proposer_employee_id || 'AGT-01').trim();
  const empProfile = CANONICAL_AGENT_BY_ID[proposerId];
  const proposerLabel = empProfile
    ? `${empProfile.name_ar} (${proposerId} — ${empProfile.role_ar})`
    : proposerId;

  const pricingTier = String(proposal.pricing_tier || meta.pricing_tier || 'free').trim();
  const estCost = Number(proposal.estimated_cost_usd_monthly ?? meta.estimated_cost_usd_monthly ?? 0);
  const isPaidOption = pricingTier === 'paid_requires_founder_budget' || estCost > 0;
  const cleanTitle = cleanBusinessArabicText(proposal.title_ar || 'تحديث جديد للقناة', 140) || 'تحديث جديد للقناة';
  const problemAr = cleanBusinessArabicText(
    proposal.problem_or_opportunity_ar
      || meta.problem_or_opportunity_ar
      || proposal.summary_ar
      || 'فرصة تحسين مؤسسية مرصودة من التشغيل الحي للقناة.',
    220,
  ) || 'فرصة تحسين مؤسسية مرصودة من التشغيل الحي للقناة.';
  const benefitAr = deriveForgeBusinessBenefitAr(proposal, meta);
  const feasibilityAr = cleanBusinessArabicText(
    proposal.technical_feasibility_ar
      || meta.technical_feasibility_ar
      || meta.implementation_plan_ar
      || 'قابل للتنفيذ المعزول داخل نطاق FORGE مع اختبارات تحقق كاملة وتراجع تلقائي بدون لمس النواة المحمية.',
    200,
  ) || 'قابل للتنفيذ المعزول داخل نطاق FORGE مع اختبارات تحقق كاملة وتراجع تلقائي.';
  const resourcesAr = cleanBusinessArabicText(
    proposal.required_resources_ar || meta.required_resources_ar || '',
    120,
  );
  const safetyAndCostAr = isPaidOption
    ? `${resourcesAr ? `${resourcesAr} • ` : ''}خدمة مدفوعة مقترحة ($${estCost}/شهر) • الصرف التلقائي $0.00 • لا تفعيل إلا بموافقتك`
    : `${resourcesAr ? `${resourcesAr} • ` : ''}تطوير معزول وآمن • التكلفة $0.00 • تراجع تلقائي عند أي خطأ`;
  const risksAr = cleanBusinessArabicText(
    proposal.risks_and_limitations_ar
      || meta.risks_and_limitations_ar
      || 'يخضع للتحقق في بيئة معزولة ولا يبدأ التنفيذ أو النشر إلا بعد موافقة بوابة 1 وبوابة 2.',
    200,
  ) || 'يخضع للتحقق في بيئة معزولة ولا يبدأ التنفيذ أو النشر إلا بعد موافقة بوابة 1 وبوابة 2.';

  const text = [
    `🧪 <b>طلب موافقة على بناء تحديث جديد (بوابة 1)</b>`,
    `• <b>المقترح من:</b> ${escapeTelegramHtml(proposerLabel)}`,
    `• <b>المشكلة / الفرصة:</b> ${escapeTelegramHtml(problemAr)}`,
    `• <b>الأداة / التحديث:</b> ${escapeTelegramHtml(cleanTitle)}`,
    `• <b>فايدتها للبيزنس والقناة:</b> ${escapeTelegramHtml(benefitAr)}`,
    `• <b>الجدوى الفنية:</b> ${escapeTelegramHtml(feasibilityAr)}`,
    `• <b>الأمان والتكلفة:</b> ${escapeTelegramHtml(safetyAndCostAr)}`,
    `• <b>المخاطر والحدود:</b> ${escapeTelegramHtml(risksAr)}`,
    `مرجع: ${escapeTelegramHtml(id)}`,
  ].join('\n');
  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: '✅ اعتماد البناء', callback_data: `forge:g1:approve:${id}` },
        { text: '❌ رفض', callback_data: `forge:g1:reject:${id}` },
      ]],
    },
  };
}

export function formatForgeVisionScoreLabel(visionScore) {
  if (visionScore === null || visionScore === undefined || visionScore === '') {
    return 'مؤجّل مؤقتاً';
  }
  const num = Number(visionScore);
  if (!Number.isFinite(num)) return 'مؤجّل مؤقتاً';
  return `${num}/100`;
}

export function buildForgeGate2TelegramMessage(proposal, {
  prNumber,
  commitSha,
  visionScore = null,
  ciStatus = 'GREEN',
  epicMilestone = null,
  repairAttempt = 0,
} = {}) {
  const id = String(proposal.id || proposal.proposal_id);
  const meta = proposal.metadata && typeof proposal.metadata === 'object'
    ? proposal.metadata
    : (typeof proposal.metadata_json === 'string' ? (extractJsonSafe(proposal.metadata_json) || {}) : {});
  const sha12 = String(commitSha || '').slice(0, 12);
  const sha8 = sha12.slice(0, 8);
  const cleanTitle = cleanBusinessArabicText(proposal.title_ar || 'تحديث جاهز للقناة', 120) || 'تحديث جاهز للقناة';
  const milestoneSuffix = epicMilestone && Number(epicMilestone.total_milestones || 0) > 1
    ? ` (المرحلة ${Number(epicMilestone.milestone_index)} من ${Number(epicMilestone.total_milestones)})`
    : '';
  const benefitAr = deriveForgeBusinessBenefitAr(proposal, meta);

  const normalizedCi = String(ciStatus || '').toUpperCase();
  const safetyParts = [];
  if (normalizedCi === 'GREEN') {
    safetyParts.push('فحص ناجح وآمن');
  } else if (normalizedCi === 'RED') {
    safetyParts.push('الفحص لم ينجح بعد (التفعيل موقوف تلقائياً)');
  } else {
    safetyParts.push('جاري استكمال فحص الأمان (التفعيل موقوف لحين النجاح)');
  }
  if (Number(repairAttempt || 0) > 0) {
    safetyParts.push(`الإصلاح الذاتي (${Number(repairAttempt)}/3)`);
  }
  if (visionScore !== null && visionScore !== undefined && visionScore !== '' && Number.isFinite(Number(visionScore))) {
    safetyParts.push(`جودة بصرية ${formatForgeVisionScoreLabel(visionScore)}`);
  }
  safetyParts.push('التكلفة $0.00');
  safetyParts.push('تراجع تلقائي عند أي خطأ');

  const text = [
    `🚀 <b>تحديث جاهز للتفعيل على القناة</b>`,
    `• <b>الأداة / التحديث:</b> ${escapeTelegramHtml(cleanTitle + milestoneSuffix)}`,
    `• <b>فايدتها للبيزنس والقناة:</b> ${escapeTelegramHtml(benefitAr)}`,
    `• <b>الأمان والتكلفة:</b> ${escapeTelegramHtml(safetyParts.join(' • '))}`,
    `مرجع: ${escapeTelegramHtml(id)}${sha8 ? ` • ${escapeTelegramHtml(sha8)}` : ''}`,
  ].join('\n');
  return {
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ اعتماد الدمج', callback_data: `forge:g2:approve:${id}:${prNumber}:${sha12}` },
        ],
        [
          { text: '🔄 تعديل', callback_data: `forge:g2:revise:${id}:${prNumber}:${sha12}` },
          { text: '❌ رفض', callback_data: `forge:g2:reject:${id}:${prNumber}:${sha12}` },
        ],
      ],
    },
  };
}

export function evaluateCommitCheckRunsStatus(runs = []) {
  const list = Array.isArray(runs) ? runs : [];
  if (list.length === 0) return 'UNKNOWN';
  const isFailure = (r) => r?.status === 'completed' && ['failure', 'timed_out', 'cancelled'].includes(String(r?.conclusion || ''));
  const isRequiredCiRun = (r) => {
    const name = String(r?.name || '');
    const appSlug = String(r?.app?.slug || '').toLowerCase();
    return appSlug === 'github-actions'
      || /controls|isolated validation|forge_validation|cloudflare pages/i.test(name);
  };
  // Zero CI bypassing: ANY failed GitHub Actions check or Cloudflare Pages check immediately fails closed -> RED
  if (list.some((r) => isRequiredCiRun(r) && isFailure(r))) {
    return 'RED';
  }
  const validation = list.find((r) => /controls|isolated validation/i.test(String(r?.name || '')));
  if (validation) {
    if (validation.status !== 'completed') return 'PENDING';
    if (validation.conclusion === 'success') return 'GREEN';
    return 'RED';
  }
  // If `controls` never ran on this commit and another check failed, fail closed -> RED
  if (list.some((r) => isFailure(r))) return 'RED';
  return 'PENDING';
}


export function buildGateReceiptAr({ proposalId, gate, decisionAr, nextStage, commitSha = null, nowIso = '' }) {
  const gateLabel = gate === 'g2' ? 'اعتماد التفعيل' : 'اعتماد البناء';
  const stageAr = nextStage ? humanizeForgeStageAr(nextStage) : '';
  const sha8 = commitSha ? String(commitSha).slice(0, 8) : '';
  const timeShort = String(nowIso || cairoNow().iso).replace('T', ' ').slice(0, 16);
  const lines = [
    `📌 <b>تأكيد قرارك — ${escapeTelegramHtml(gateLabel)}</b>`,
    `• <b>القرار:</b> ${escapeTelegramHtml(decisionAr)}`,
    ...(stageAr ? [`• <b>الوضع الحالي:</b> ${escapeTelegramHtml(stageAr)}`] : []),
    `• <b>الأمان والتكلفة:</b> التكلفة $0.00 • التوقيت ${escapeTelegramHtml(timeShort)}`,
    `مرجع: ${escapeTelegramHtml(proposalId)}${sha8 ? ` • ${escapeTelegramHtml(sha8)}` : ''}`,
  ];
  return lines.join('\n');
}

/**
 * Parse and strictly verify Telegram Two-Gate SHA-bound approvals:
 *  - Authenticated `founder_chat_id` lock
 *  - Replay / duplicate-click idempotency lock
 *  - Exact `proposal_id` + `pr_number` + `commit_sha` binding (auto-invalidates if PR SHA changed!)
 *  - Live `CI GREEN` re-check before Gate 2 merge!
 */

export const TOOL_GAP_REMEDY_CLASSES = Object.freeze([
  'NEEDS_BETTER_DATA',
  'USE_EXISTING_TOOL',
  'STRATEGY_OR_PROMPT_CHANGE',
  'NEW_SOFTWARE_INVENTION',
]);

export const BUILTIN_CAPABILITY_CATALOG = Object.freeze([
  { tool_id: 'forge.connectors.youtube_quota_safe', lab: 'competitive', keywords: ['youtube', 'playlist', 'quota', 'search.list', 'uploads', 'videos'] },
  { tool_id: 'forge.data_tools.trend_radar', lab: 'competitive', keywords: ['trend', 'trends', 'rss', 'hackernews', 'arxiv', 'github', 'velocity'] },
  { tool_id: 'forge.data_tools.competitive_lab', lab: 'competitive', keywords: ['competitor', 'outlier', 'benchmark', 'niche', 'anti_clone'] },
  { tool_id: 'forge.directors.cinematic_arabic_director', lab: 'cinema', keywords: ['arabic', 'rtl', 'typography', 'playwright', 'chromium', 'cinema', 'short', 'storyboard'] },
  { tool_id: 'forge.data_tools.cinematic_media_free', lab: 'cinema', keywords: ['stock', 'footage', 'nasa', 'pexels', 'pixabay', 'wikimedia', 'broll'] },
  { tool_id: 'forge.intelligence.vision_scorecard', lab: 'cinema', keywords: ['vision', 'scorecard', 'thumbnail', 'frame', 'legibility', 'contrast'] },
  { tool_id: 'forge.intelligence.intelligence_lab', lab: 'intelligence', keywords: ['synapse', 'negative_transfer', 'cognitive', 'diagnosis', 'cia_100x'] },
]);

export const IN_FLIGHT_STAGES = new Set(['research', 'creation', 'rendering', 'vision_qa', 'ingestion', 'experiment']);

/**
 * Classifies an in-flight operational failure into exactly ONE root remedy:
 *   - NEEDS_BETTER_DATA
 *   - USE_EXISTING_TOOL
 *   - STRATEGY_OR_PROMPT_CHANGE  (NEVER spams Forge proposals for isolated low scores!)
 *   - NEW_SOFTWARE_INVENTION     (ONLY for genuine structural/recurring capability gaps)
 */
export function classifyInFlightOperationalFailure(failureEvent = {}, {
  existingTools = [],
  priorSimilarFailures24h = 0,
} = {}) {
  const stage = IN_FLIGHT_STAGES.has(String(failureEvent.stage || '').toLowerCase())
    ? String(failureEvent.stage).toLowerCase()
    : 'research';
  const errorCode = String(failureEvent.error_code || '').trim().toUpperCase();
  const detailText = sanitizeUntrustedForgeSignal(
    `${failureEvent.error_code || ''} ${failureEvent.error_message || ''} ${failureEvent.capability_gap || ''}`,
    { maxLen: 400 },
  ).sanitized;
  const hay = `${stage} ${errorCode} ${detailText}`.toLowerCase();
  const totalOccurrences = 1 + Math.max(0, Number(priorSimilarFailures24h || 0));

  // 1) NEEDS_BETTER_DATA: telemetry delay, missing/stale analytics, OAuth refresh, immature experiment window, or transient provider 429/cooldown
  const isDataGap = /pending_data|critical_stale|stale_telemetry|missing_analytics|empty_analytics|insufficient_sample|measuring_awaiting_mature_window|oauth|token_expired|rate_limit|http_429|cooldown|quota_exhausted|network_timeout/i.test(hay);
  if (isDataGap) {
    return {
      ok: true,
      stage,
      remedy_class: 'NEEDS_BETTER_DATA',
      should_create_forge_proposal: false,
      recommended_action_ar: 'الخلل ناتج عن نقص/تأخر بيانات رسمية أو حصة مزوّد مؤقتة — لا يتطلب اختراعاً برمجياً؛ يُحدَّث مصدر البيانات أو يُنتظر اكتمال النافذة/إعادة ضبط الحصة.',
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'DATA_OR_QUOTA_GAP',
    };
  }

  // 2) STRATEGY_OR_PROMPT_CHANGE: isolated low score (Vision < 85, YPP < 85, low CTR/retention, single QA rejection) MUST NEVER spam software invention proposals!
  const isLowScoreOrCreativeVariance = (
    (Number.isFinite(Number(failureEvent.score)) && Number(failureEvent.score) < 85 && !failureEvent.structural_capability_missing)
    || /low_vision_score|low_ypp_score|low_retention|weak_hook|creative_rejected|sharia_review_rejected|prompt_format|json_parse_single|tone_mismatch/i.test(hay)
  );
  if (isLowScoreOrCreativeVariance && totalOccurrences < 3 && !failureEvent.structural_capability_missing) {
    return {
      ok: true,
      stage,
      remedy_class: 'STRATEGY_OR_PROMPT_CHANGE',
      should_create_forge_proposal: false,
      recommended_action_ar: `انخفاض درجة منفرد أو تباين إبداعي في مرحلة ${stage} (تكرار=${totalOccurrences}) — يُعالج بتعديل الاستراتيجية/الموجه أو جولة إصلاح إبداعي دون إغراق FORGE بمقترحات برمجية.`,
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'LOW_SCORE_OR_STRATEGY_VARIANCE',
    };
  }

  // 3) USE_EXISTING_TOOL: audit live registered tools + built-in institutional catalog BEFORE inventing anything!
  const explicitStructuralGap = Boolean(
    failureEvent.structural_capability_missing === true
    || /capability_missing|unsupported_format|missing_connector|missing_codec|engine_unavailable|no_adapter_installed|missing_renderer|missing_parser|stale_lock_reaper_missing|telegram_latency_exceeded|telegram_checkpoint_stuck|workday_stale_task|missed_scheduled_council|report_delivery_failure|missing_workday_report|cron_starvation/i.test(hay)
  );
  const catalog = [
    ...BUILTIN_CAPABILITY_CATALOG,
    ...(Array.isArray(existingTools) ? existingTools.filter((t) => t && t.status !== 'ROLLED_BACK' && t.status !== 'REJECTED') : []).map((t) => ({
      tool_id: t.tool_id,
      lab: t.lab || 'intelligence',
      keywords: `${t.tool_id || ''} ${t.category || ''} ${t.entrypoint || ''}`.toLowerCase().split(/[^a-z0-9_]+/).filter((w) => w.length >= 3),
    })),
  ];
  const tokens = hay.split(/[^a-z0-9_\u0600-\u06FF]+/u).filter((t) => t.length >= 3);
  let bestTool = null;
  let bestScore = 0;
  for (const item of catalog) {
    const kws = Array.isArray(item.keywords) ? item.keywords : [];
    const hits = kws.filter((kw) => hay.includes(kw) || tokens.includes(kw));
    const score = hits.length > 0 ? hits.length / Math.max(2, Math.min(kws.length, 4)) : 0;
    if (score > bestScore) {
      bestScore = score;
      bestTool = item;
    }
  }
  if (!explicitStructuralGap && bestTool && bestScore >= 0.5) {
    return {
      ok: true,
      stage,
      remedy_class: 'USE_EXISTING_TOOL',
      should_create_forge_proposal: false,
      recommended_action_ar: `القدرة متاحة بالفعل عبر الأداة المسجلة (${bestTool.tool_id}) — يُعاد استخدامها بدلاً من بناء أداة مكررة.`,
      matched_existing_tool: bestTool.tool_id,
      match_score: Number(bestScore.toFixed(2)),
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'EXISTING_TOOL_AVAILABLE',
    };
  }

  // 4) NEW_SOFTWARE_INVENTION: ONLY for genuine structural missing capabilities OR recurring systemic failures (>= 2 runs in 24h)
  if (explicitStructuralGap || totalOccurrences >= 2) {
    const lab = (stage === 'rendering' || stage === 'vision_qa' || stage === 'creation')
      ? 'cinema'
      : (stage === 'research' || stage === 'ingestion')
        ? 'competitive'
        : 'intelligence';
    return {
      ok: true,
      stage,
      remedy_class: 'NEW_SOFTWARE_INVENTION',
      should_create_forge_proposal: true,
      recommended_lab: lab,
      recommended_action_ar: `فجوة قدرة برمجية حقيقية في مرحلة ${stage} (${errorCode || 'CAPABILITY_GAP'} • تكرار=${totalOccurrences}) غير مغطاة بالأدوات الحالية — مؤهلة لمقترح FORGE عبر بوابة 1.`,
      matched_existing_tool: null,
      occurrences_24h: totalOccurrences,
      error_code: errorCode || 'STRUCTURAL_CAPABILITY_GAP',
    };
  }

  // Default conservative fallback: never spam software proposals on a single unverified failure!
  return {
    ok: true,
    stage,
    remedy_class: 'STRATEGY_OR_PROMPT_CHANGE',
    should_create_forge_proposal: false,
    recommended_action_ar: `فشل منفرد غير متكرر في مرحلة ${stage} — يُرصد في سجل الإشارات ويُعالج بتعديل الإعداد/الموجه دون فتح مقترح برمجي قبل ثبوت التكرار أو الفجوة البنيوية.`,
    matched_existing_tool: null,
    occurrences_24h: totalOccurrences,
    error_code: errorCode || 'SINGLE_OBSERVED_FAILURE',
  };
}

/**
 * Runtime hook called during real operational failures (research, creation, rendering,
 * vision_qa, ingestion, experiment). Persists radar provenance, classifies root remedy,
 * and opens a deduplicated FORGE proposal ONLY when NEW_SOFTWARE_INVENTION is justified.
 */

export async function computeForgeProposalFingerprint(channelId, titleAr, targetToolId = '') {
  const norm = (s) => String(s || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const payload = `${String(channelId || 'tamanina_space').trim()}|${norm(titleAr)}|${norm(targetToolId)}`;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  } catch {
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) { h ^= payload.charCodeAt(i); h = Math.imul(h, 16777619); }
    return `fp_${(h >>> 0).toString(16)}`;
  }
}

/**
 * Immediately, durably, and idempotently delivers a FORGE proposal to the Founder on Telegram
 * with zero daily limits, zero 24-hour cooldowns, and zero batching delays.
 *
 * Guarantees:
 *   - Never blocks employee execution (errors persist as FAILED_RETRYABLE for automatic retry).
 *   - Prevents duplicate delivery via atomic `omega_idempotency_keys` claim + `founder_notified_at`.
 *   - Respects external Telegram API HTTP 429 `retry_after` through durable scheduled retry state.
 *   - Immediate delivery NEVER authorizes implementation or deployment (Gate 1 & Gate 2 preserved).
 */

export function normalizeForgeSemanticTokens(text = '') {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0621-\u064A]+/g, ' ')
    .trim();
  const stop = new Set(['في', 'من', 'على', 'الي', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'أداة', 'اداه', 'مقترح', 'تحسين', 'تطوير', 'نظام', 'جديد', 'جديده', 'the', 'and', 'for', 'with', 'tool']);
  const stemWord = (raw) => {
    let w = raw;
    if (/^[وبلفك]ال/.test(w) && w.length >= 6) w = w.slice(3);
    else if (w.startsWith('ال') && w.length >= 5) w = w.slice(2);
    else if (/^[وبلفك]/.test(w) && w.length >= 5 && /[\u0621-\u064A]/.test(w[0])) w = w.slice(1);
    return w;
  };
  return new Set(
    cleaned
      .split(/\s+/)
      .map(stemWord)
      .filter((w) => (/[0-9]/.test(w) || w.length >= 3) && !stop.has(w)),
  );
}

export function computeForgeProposalSemanticSimilarity(aText = '', bText = '') {
  const a = normalizeForgeSemanticTokens(aText);
  const b = normalizeForgeSemanticTokens(bText);
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Institution-wide entrypoint allowing ANY of the 16 employees (AGT-01..AGT-16) to
 * independently propose an invention, tool, architectural improvement, or new capability
 * at any time with immediate durable Founder Telegram delivery (zero daily cap / zero 24h wait).
 * Duplicate proposals (exact fingerprint OR high semantic similarity >= 0.72 against open proposals)
 * are cleanly deduplicated without duplicate Telegram notifications.
 */
