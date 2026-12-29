/**
 * P2Media Clean Architecture — Telegram Pure Routing, Formatting & Verification Policies (Domain)
 * ===============================================================================================
 * 100% pure zero-I/O domain rules: intent/status regexes, employee style/name routing tables,
 * HTML sanitization, honest execution state, retryable codes, and cognitive verification.
 */

export const TELEGRAM_TREND_QUERY_REGEX = /^\/trends\b|ترند|ترندات|تراند|تراندات|تريند|تريندات|رائج|الرائج|المتصدر|الهبة|هبه|ايه الجديد|إيه الجديد|اخبار مصر|أخبار مصر/i;

// Typo-tolerant Egyptian Arabic detector for direct operational channel-status questions
// (handles "انتوا شغالين غليها؟ ولا موقوفه موقتا", "هل قناه انتوا شغالين عليها؟", "قناة زوزو مفعلة؟", "طابور الإنتاج")
export const CHANNEL_OPERATIONAL_STATUS_REGEX = /(?:شغالين\s*[عغ]لي|شغال[ةه]\s*ول[اأ]|موقوف[ةه]|متوقف[ةه]|موقّف[ةه]|موقف[ةه]\s*م[ؤو]قت|مفعل[ةه]\s*(?:ول[اأ]|الان|الآن|دلوقتي|\?|؟|$)|قنا[ةه]\s*(?:زوزو|طم[أا]نين|p2tech)?\s*(?:مفعل[ةه]|شغال[ةه]|موقوف[ةه]|متوقف[ةه]|واقف[ةه])|هل\s*(?:ال)?قنا[ةه]\s*(?:انتوا|انتم|أنتوا)?\s*شغالين|انهي\s*قنا[ةه]\s*شغال|طابور\s*ال[إا]نتاج)/i;


export const EMPLOYEE_CONVERSATION_STYLE_BY_ID = Object.freeze({
  'AGT-01': 'عملي وحاسم في إدارة الموارد والتكلفة الصفرية، بيديك الخلاصة بالأرقام من غير قلق',
  'AGT-02': 'صاحي ومتابع كل حاجة بتحصل في مصر، بيتكلم بخفة دم وتركيز على اللي الناس بتدور عليه فعلاً',
  'AGT-03': 'ذكية وبتقرأ الأرقام بعين علمية بشرية، بتفرّق بين الـ Thumbnail CTR ومقاييس Shorts Feed وبتشرح الأدلة بوضوح بدون مبالغة',
  'AGT-04': 'كاتبة مصرية شاطرة وإنسانية، بتشرح ليه اختاروا الفكرة والزاوية اللي بتلمس قلب المشاهد مع احترام كامل لهوية القناة',
  'AGT-05': 'ذوقها بصري راقي وعملي، بتتكلم عن الألوان والخطوط والغلاف بما يتطابق مع دستور القناة البصري',
  'AGT-06': 'حساس لتفاصيل الصوت والإحساس والإيقاع، بيتكلم زي مخرج إذاعي مصري شاطر',
  'AGT-07': 'هادئة، دقيقة جداً، واثقة، بتوضح الضوابط الشرعية والقانونية وYPP ببساطة بدون تعقيد',
  'AGT-08': 'سريع البديهة، بيشرح العناوين الصادقة والـ SEO بدون Clickbait أو تلوث من قنوات أخرى',
  'AGT-09': 'منظمة جداً ودقيقة في حالة القناة (مفعّلة أو متوقفة) والمواعيد، بتقول الحقيقة الموثقة فقط بدون اختلاق',
  'AGT-10': 'مدير عمليات مصري قريب، صريح، فاهم شغله وبيتكلم معاك كشريك حقيقي في الشركة',
  'AGT-11': 'صريحة جداً، عينيها في التفاصيل، بتشرح سبب أي عيب أو رفض بوضوح وبدون لف ودوران',
  'AGT-12': 'مخرج كوميديا وإيقاع دقيق، يلتزم بروح الكوميديا لقنوات الترفيه ويحترم وقار القنوات غير الكوميدية',
  'AGT-13': 'استراتيجية فاهمة خوارزمية يوتيوب Shorts بعمق، بتركز على إزاي نحول المشاهد لمشترك حقيقي بدون خلط هويات القنوات',
  'AGT-14': 'ناقد مستقل صريح، يكشف نقاط الضعف والافتراضات الخاطئة والأدلة الضعيفة بلا مجاملة',
  'AGT-15': 'فنان ومخرج سينمائي مصري عملي، بيشرح اختياراته البصرية واللقطات بما يناسب هوية القناة فقط',
  'AGT-16': 'أخصائي علم نفس سلوكي واجتماعي مصري دقيق، يحلّل أوجاع الجمهور الحقيقية من التعليقات الصافية ومقاييس الاحتفاظ بصدق علمي وبدون كليكبايت أو خلط هويات',
});


export const EXPLICIT_EMPLOYEE_NAME_RULES = Object.freeze([
  { id: 'AGT-01', re: /(?:^|[\s،,يا])كريم(?:$|[\s،,!.؟?])|\bkarim\b|\bkareem\b|\bagt-01\b/i },
  { id: 'AGT-02', re: /مروان|\bmarwan\b|\bagt-02\b/i },
  { id: 'AGT-03', re: /سلم[ىي]|\bsalma\b|\bagt-03\b/i },
  { id: 'AGT-04', re: /(?:^|[\s،,يا])نور(?:$|[\s،,!.؟?])|\bnour\b|\bagt-04\b/i },
  { id: 'AGT-05', re: /يارا|\byara\b|\bagt-05\b/i },
  { id: 'AGT-06', re: /فارس|\bfares\b|\bagt-06\b/i },
  { id: 'AGT-07', re: /هاجر|\bhager\b|\bhagar\b|\bagt-07\b/i },
  { id: 'AGT-08', re: /[آأا]دم|\badam\b|\bagt-08\b/i },
  { id: 'AGT-09', re: /جن[ىي]|\bjana\b|\bagt-09\b/i },
  { id: 'AGT-10', re: /طارق|\btarek\b|\bagt-10\b/i },
  { id: 'AGT-11', re: /ليل[ىي]|\blaila\b|\blayla\b|\bagt-11\b/i },
  { id: 'AGT-12', re: /مازن|\bmazen\b|\bagt-12\b/i },
  { id: 'AGT-13', re: /نادي[ةه]|\bnadia\b|\bagt-13\b/i },
  { id: 'AGT-14', re: /خالد|\bkhaled\b|\bkhalid\b|\bagt-14\b/i },
  { id: 'AGT-15', re: /مالك|\bmalek\b|\bmalik\b|\bagt-15\b/i },
  { id: 'AGT-16', re: /يوسف|\byoussef\b|\byousef\b|\byusuf\b|\bagt-16\b/i },
]);


export const normalizeTelegramWords = text => String(text || '').normalize('NFKC')
  .replace(/\p{M}/gu, '').replace(/[أإآ]/gu, 'ا').replace(/ى/gu, 'ي').toLowerCase();

export function getSimpleTelegramAnswer(text, specialist, channel) {
  let body = normalizeTelegramWords(text).trim().replace(/[.!؟?]+$/u, '');
  const prefix = normalizeTelegramWords('يا ' + specialist.name_ar);
  if (body.startsWith(prefix + ' ') || body.startsWith(prefix + '،')) {
    body = body.slice(prefix.length).replace(/^[،,\s]+/u, '');
  }
  if (body.endsWith(' ' + prefix)) body = body.slice(0, -prefix.length).replace(/[،,\s]+$/u, '');
  if (/^(?:و?عليكم السلام(?: ورحمة الله(?: وبركاته)?)?|السلام عليكم(?: ورحمة الله(?: وبركاته)?)?|اهلا(?: بيك)?|هاي|(?:صباح|مسا(?:ء)?) (?:الخير|الفل|الفا|النور)|مسا مسا)$/u.test(body)) {
    return 'أهلًا يا محمود، معاك.';
  }
  if (/^(?:عدد المشتركين(?: كام)?|كام عدد المشتركين|كام مشترك)(?: في القناة)?$/u.test(body)) {
    return Number.isSafeInteger(channel.subscribers) && channel.updated_at
      ? 'آخر عدد محفوظ لمشتركي القناة هو ' + channel.subscribers + ' (تحديث ' + channel.updated_at + ').'
      : 'عدد المشتركين المحفوظ غير متاح.';
  }
  return null;
}

export function rankTelegramContext(input, rows, limit, cap, recent = 0) {
  const words = text => new Set(normalizeTelegramWords(text).match(/[\p{L}\p{N}]{4,}/gu) || []);
  const terms = [...words(input)];
  return rows.map((text, index) => {
    const candidate = words(text);
    return { text, index, hits: terms.filter(term => candidate.has(term)).length };
  }).filter(item => item.hits || item.index < recent)
    .sort((a, b) => b.hits - a.hits || a.index - b.index).slice(0, limit)
    .sort((a, b) => b.index - a.index).map(({text}) => String(text).slice(0, cap));
}


export function classifyOperationalContext(text) {
  const query = normalizeTelegramWords(text).replace(/ة/gu, 'ه');
  const overview = /(?:وضعنا|اخبار|التطورات|ماشيه ازاي|خطتنا|حصل ايه)/u.test(query);
  return {
    production: overview || /(?:حلق|فيديو|شورت|رندر|نشر|طابور|رفع)/u.test(query),
    council: overview || /(?:اجتماع|مجلس|خطه|خطتكم|جدول)/u.test(query),
    performance: overview || /(?:اداء|نتايج|نتائج|مشاهد|مشترك|احتفاظ|انطباع|احصائي|تحليل|النقر|ctr)/u.test(query),
  };
}


export function escapeTelegramReplyHtml(text = '') {
  return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderSafeTelegramHtml(text = '') {
  const escaped = escapeTelegramReplyHtml(text);
  return escaped
    .replace(/```[\w-]*\n?([\s\S]*?)```/g, (_m, inner) => `<code>${inner.trim()}</code>`)
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?؛:]|$)/g, '$1<b>$2</b>')
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/[*`]+/g, '');
}

export function stripTelegramMarkupToPlain(text = '') {
  return String(text ?? '')
    .replace(/<\/?(?:b|strong|i|em|code|pre|u|s)>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[*`]+/g, '');
}


export const CREATOR_EMPLOYEE_IDS = Object.freeze(Object.keys(EMPLOYEE_CONVERSATION_STYLE_BY_ID));
export const TELEGRAM_REASONING_MODEL = '@cf/openai/gpt-oss-120b';
export const WORKERS_AI_NEURON_ESTIMATE_TOKENS = 1200;
export const READ_ONLY_INTENTS = new Set(['DISCUSS', 'QUESTION', 'SIMULATE', 'PROPOSE']);
export const EXECUTIVE_INTENTS = new Set(['DISCUSS', 'QUESTION', 'SIMULATE', 'PROPOSE', 'DIRECT_ANSWER', 'EXECUTED', 'TASK_CREATED']);

/**
 * Section 11 — Honest Operational State Resolution (Zero Misleading EXECUTED Labels)
 * Strictly distinguishes:
 *   - READ_ONLY  : Pure conversation or read-only inspection (`mode === 'read_live'`).
 *   - PROPOSED   : Proposal/plan/experiment suggested awaiting approval or validation.
 *   - EXECUTED   : Mutating executive tool (`write_safe` / `task_create` / `execute`) ran with ok=true.
 *   - VERIFIED   : Mutating executive tool ran AND returned explicit verified external/readback proof.
 *   - BLOCKED / FAILED / PARTIAL_EXECUTION / TOOLS_ONLY_SYNTHESIS_BLOCKED on failures.
 */
export function resolveHonestExecutionState({
  fallbackReason = null,
  executedTools = [],
  intentMode = 'DIRECT_ANSWER',
  createdTaskIds = [],
  failedTaskCreate = false,
  execAuthorized = true,
  defaultState = 'READ_ONLY',
} = {}) {
  const tools = Array.isArray(executedTools) ? executedTools : [];
  if (fallbackReason) {
    return tools.length > 0 ? 'TOOLS_ONLY_SYNTHESIS_BLOCKED' : defaultState;
  }
  if (failedTaskCreate || (intentMode === 'TASK_CREATED' && (!Array.isArray(createdTaskIds) || createdTaskIds.length === 0))) {
    return 'BLOCKED';
  }
  if (tools.length > 0) {
    const allOk = tools.every((t) => t && t.ok === true);
    const anyOk = tools.some((t) => t && t.ok === true);
    if (!allOk) {
      return anyOk ? 'PARTIAL_EXECUTION' : 'FAILED';
    }
    const mutatingModes = new Set(['write_safe', 'task_create', 'execute']);
    const proposalModes = new Set(['propose']);
    const hasMutating = tools.some((t) => mutatingModes.has(String(t.mode || '').toLowerCase()) || Boolean(t.created_task_id));
    const hasVerifiedReceipt = tools.some((t) => Boolean(t.data?.verified_readback === true || t.data?.verified_receipt === true));
    if (hasMutating) {
      return hasVerifiedReceipt ? 'VERIFIED' : 'EXECUTED';
    }
    const hasProposal = tools.some((t) => proposalModes.has(String(t.mode || '').toLowerCase())) || (execAuthorized && intentMode === 'PROPOSE');
    if (hasProposal) {
      return 'PROPOSED';
    }
    // Pure read-only tools (inspect_*, fetch_*, list_*) MUST be labeled READ_ONLY, NEVER EXECUTED!
    return 'READ_ONLY';
  }
  if (execAuthorized && intentMode === 'PROPOSE') return 'PROPOSED';
  return defaultState;
}
export const FOUNDER_COMMANDS = new Set(['channels_report', 'eod', 'report', 'plan', 'meeting', 'quota', 'thumbnail', 'status', 'trends', 'render']);

export function parseFounderCommand(text) {
  const name = /^\/([a-z_]+)(?:@P2mediabot)?$/i.exec(String(text).trim())?.[1]?.toLowerCase();
  return FOUNDER_COMMANDS.has(name) ? name : null;
}

// Recognize only an entire, scoped read-only question. Unknown or compound
// requests go to qualified reasoning; an incidental word never selects a tool.

export async function checkpointDigest(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}

// Explicitly targeted recovery of a verified *failure notice*. Never replay
// tools or reopen an unknown delivery. Preserve the original trace for audit.

export function isDirectOperationalShiftQuestion(userText = '') {
  const txt = String(userText || '').trim();
  if (!txt || txt.length > 360) return false;
  // Exclude write/creative/strategy/deep-analysis/memory/delegation/multi-agent-debate asks — those MUST go to LLM executive reasoning.
  if (/(?:^|\s|[،.؟!])(?:اكتب|اعمل|انشئ|أنشئ|نفّذ|نفذ|عدّل|عدل|اقترح\s+فكر|صمّم|صمم|جدول\s+حلق|ارفع|انشر|اجمعهم|ناقش|انتقد|قارن|استعين|فوّض|فوض|شاور|اسأل|اسال)|(?:سكريبت|خاطرة\s+جديدة|تحليل\s+متعمق|فكر\s+بعمق|استراتيجي|خطة\s+محتوى|مداولات\s+الفعلية|الأفكار\s+المختلفة|الاختلافات|جولتين|ذاكر[ةه]\s+المؤسس|درس\s+متعل|دروس\s+متعل|أهم\s+درس|اهم\s+درس|نلتزم\s+بيه|برأي|براي|رأي\s+(?:سلمى|يارا|نور|هاجر|فارس|خالد|آدم|مروان|ليلى|طارق|كريم))/iu.test(txt)) {
    return false;
  }
  const norm = normalizeTelegramWords(txt).replace(/ة/gu, 'ه').replace(/[٠-٩]/gu, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  // Natural Arabic & Egyptian Arabic fast-path status queries (0 LLM calls, ~2-3s, live D1 facts)
  if (/(?:^|\s)(?:اخبار\s+(?:اليوم|النهارده|الورديه|البروفه|المجلس|القناه|الشغل|v4|v5|التجارب|الكوتا|الموارد|التعلم|الاحتفاظ)|مجلس\s+(?:(?:ال)?ساعه\s*)?(?:10|١٠)\s*(?:وربع|:15)|حاله\s+(?:الورديه|المؤسسه|القناه|التشغيل|المجلس|المزودين|الكوتا|الموارد|v4|v5)|هل\s+(?:احنا|المجلس|القناه|بريفننج|البريفنج|حلقه\s+اليوم)\s+هولد|ليه\s+هولد|وضع\s+(?:اليوم|الورديه|الانتاج|القناه|الموارد|الكوتا)|طابور\s+الرندر|عدد\s+(?:المشتركين|المشاهدات|التعليقات)|كام\s+(?:مشترك|مشاهده|تعليق)|المشتركين\s+كام|وصلنا\s+لفين\s+في\s*(?:v4|v5|الشغل|اليوم)|استهلاك\s+(?:الموارد|الكوتا|التوكنز))/u.test(norm)) {
    return true;
  }
  const asksOperational = /(?:تحديث\s+مباشر|حالة\s+(?:المؤسس|الورد[يى]|النظام|التشغيل|الموظف)|وضع\s+(?:الإنتاج|الانتاج|التشغيل|المؤسس|الورد[يى])|الورد[يى]ة?\s+(?:الحال|النهارد)|إيه\s+اللي\s+بيحصل\s+(?:داخل\s+)?(?:المؤسس|القنا)|(?:تفاصيل\s+)?المهام\s+(?:اللي|التي|المعلق|المكتمل|المتبق)|أسباب\s+التعطيل|عوائق\s+التشغيل|عقبات\s+تقني|ايه\s+المهام\s+اللي\s+اكتمل)/iu.test(txt);
  const mentionsShiftOrTasks = /(?:ورد[يى]|مهام|مؤسس|تعطيل|عوائق|عقبات|مجلس|شورت|إنتاج|انتاج|موظف|بروف|هولد|رندر)/iu.test(txt);
  return asksOperational && mentionsShiftOrTasks;
}


export const PRIVATE_RETRYABLE_REJECTION = new Set([
  'GEMINI_HTTP_503', 'GEMINI_HTTP_504', 'GEMINI_HTTP_429_PRIVATE_FALLBACK_NOT_QUALIFIED',
  'GEMINI_SERVICE_COOLDOWN_ACTIVE', 'GEMINI_COOLDOWN_ACTIVE',
  'GEMINI_REQUEST_BUDGET_EXHAUSTED', 'GEMINI_SKIPPED_FOR_EMERGENCY_PAID_RESERVE',
  'EMERGENCY_REQUEST_BUDGET_EXHAUSTED',
  'SANDBASE_EMPTY_RESPONSE', 'SANDBASE_HTTP_502', 'SANDBASE_HTTP_503', 'SANDBASE_HTTP_504',
  'SANDBASE_REQUEST_ERROR', 'SANDBASE_OUTCOME_UNKNOWN',
  'DEEPSEEK_TEXT_POOL_UNAVAILABLE',
  'TELEGRAM_PROVIDERS_HTTP_503_AND_TIMEOUT',
  'TELEGRAM_BACKUP_GEMINI_TIMEOUT',
  'TELEGRAM_BACKUP_GEMINI_HTTP_503',
  'TELEGRAM_BACKUP_GEMINI_HTTP_429',
  'TELEGRAM_PROVIDERS_TRANSIENT_EXHAUSTED',
  'INTERACTIVE_TOOL_SYNTHESIS_DEFERRED',
]);
export const PRIVATE_ATTEMPT_LIMIT = 6;
export const FOUNDER_PRIVATE_REPLY_TTL_MS = 6 * 60 * 60 * 1000; // 6-hour founder patience window so dropped/delayed runs always recover & reply

/**
 * Safely recovers recent authenticated Founder Telegram messages that received no employee
 * reply and have no existing checkpoint (strictly idempotent per `private:<correlation_id>`).
 */

export const VERIFIED_TELEGRAM_PROVIDERS = new Set([
  'google_gemini',
  'sandbase_deepseek_free',
  'openrouter_deepseek_free',
  'cloudflare_workers_ai',
]);
export const VERIFIED_TELEGRAM_EXECUTION_KINDS = new Set([
  'LLM_EXECUTION',
  'QUALIFIED_FALLBACK',
]);
export const TELEGRAM_FAILURE_PHRASES_RE = /\(BLOCKED\)|no_verified_model|\bno_llm\b|\|\s*none\s*\||حاولت أوصل لمزوّد النموذج، لكن ماقدرتش أتحقق من الرد|مسار النموذج المجاني للمحادثة مش متاح دلوقتي|موقوفة حالياً \(PAUSED\) ومعزولة بالكامل|مزوّد النموذج رجّع إجابة تعذّر التحقق منها|وصلت إجابة من النموذج، ووقفت إرسالها|تعذّر تسجيل مصدره|الطلب اتحفظ، لكن Gemini لسه في فترة توقف/i;

/**
 * Strict fail-closed cognitive verifier for Telegram executive conversations.
 * HTTP 200 or message delivery NEVER constitutes cognitive success.
 * Reproduces and permanently blocks the OMG-TRC-95088AAF false-positive class.
 */
export function evaluateTelegramCognitiveVerification(directorRes, traceRow = null, {
  expectedProvider = null,
  expectedEmployeeId = null,
  expectedEmployeeNameAr = null,
  requireFailover = false,
  allowFailover = false,
  requireKnowledgeRetrieval = false,
  requireZeroCost = true,
} = {}) {
  const failures = [];
  if (!directorRes || typeof directorRes !== 'object') {
    return { ok: false, failures: ['MISSING_DIRECTOR_RESULT'] };
  }
  if (directorRes.error) failures.push(`DIRECTOR_ERROR:${String(directorRes.error).slice(0, 80)}`);

  const replyText = String(directorRes.reply_ar || directorRes.reply || directorRes.answer || '').trim();
  if (replyText.length < 20) failures.push('REPLY_TOO_SHORT_OR_EMPTY');
  if (TELEGRAM_FAILURE_PHRASES_RE.test(replyText)) failures.push('SYSTEM_FAILURE_OR_BLOCKED_MESSAGE_IN_REPLY');

  let traceMeta = null;
  let traceFinal = null;
  let traceKnw = [];
  if (traceRow && typeof traceRow === 'object') {
    try { traceMeta = JSON.parse(traceRow.actual_model_and_provider_json || '{}'); } catch { traceMeta = {}; }
    try { traceFinal = JSON.parse(traceRow.final_decision_json || '{}'); } catch { traceFinal = {}; }
    try { traceKnw = JSON.parse(traceRow.retrieved_knowledge_ids_json || '[]'); } catch { traceKnw = []; }
  } else {
    failures.push('MISSING_PERSISTED_EXECUTION_TRACE');
  }

  const traceId = String(directorRes.trace_id || traceRow?.execution_id || '').trim();
  if (!traceId) failures.push('MISSING_TRACE_ID');
  if (traceRow && directorRes.trace_id && traceRow.execution_id !== directorRes.trace_id) {
    failures.push(`TRACE_ID_MISMATCH:${directorRes.trace_id}!=${traceRow.execution_id}`);
  }

  const execKind = String(directorRes.execution_kind || traceMeta?.execution_kind || '').toUpperCase();
  if (!VERIFIED_TELEGRAM_EXECUTION_KINDS.has(execKind)) {
    failures.push(`INVALID_OR_BLOCKED_EXECUTION_KIND:${execKind || 'MISSING'}`);
  }
  if (traceMeta && !VERIFIED_TELEGRAM_EXECUTION_KINDS.has(String(traceMeta.execution_kind || '').toUpperCase())) {
    failures.push(`TRACE_EXECUTION_KIND_NOT_VERIFIED:${traceMeta.execution_kind || 'MISSING'}`);
  }

  const observedOutcome = String(traceRow?.observed_outcome || directorRes.observed_outcome || '').trim();
  if (!observedOutcome || observedOutcome.toUpperCase().startsWith('DEGRADED') || observedOutcome.toUpperCase().includes('BLOCKED')) {
    failures.push(`DEGRADED_OR_MISSING_OUTCOME:${observedOutcome || 'MISSING'}`);
  }

  const provider = String(directorRes.provider || traceMeta?.provider || '').trim();
  const model = String(directorRes.model || traceMeta?.model || '').trim();
  const responseId = String(directorRes.response_id || traceMeta?.response_id || '').trim();

  if (!provider || provider.toLowerCase() === 'none' || !VERIFIED_TELEGRAM_PROVIDERS.has(provider)) {
    failures.push(`UNVERIFIED_OR_MISSING_PROVIDER:${provider || 'none'}`);
  }
  if (!model || ['none', 'no_verified_model', 'no_llm', 'deterministic_tool'].includes(model.toLowerCase())) {
    failures.push(`UNVERIFIED_OR_MISSING_MODEL:${model || 'none'}`);
  }
  if (!/^[A-Za-z0-9_.:-]{6,128}$/.test(responseId)) {
    failures.push(`UNVERIFIED_PROVIDER_RECEIPT:${responseId || 'missing'}`);
  }
  if (traceMeta) {
    if (traceMeta.provider_returned !== true) failures.push('TRACE_PROVIDER_RETURNED_FALSE');
    if (String(traceMeta.provider || '') !== provider) failures.push('TRACE_PROVIDER_MISMATCH');
    if (String(traceMeta.model || '') !== model) failures.push('TRACE_MODEL_MISMATCH');
    if (String(traceMeta.response_id || '') !== responseId) failures.push('TRACE_RECEIPT_MISMATCH');
  }
  if (traceFinal && traceFinal.generated_reply_accepted !== true) {
    failures.push('TRACE_GENERATED_REPLY_NOT_ACCEPTED');
  }
  if (directorRes.model_verified !== true) {
    failures.push('DIRECTOR_MODEL_VERIFIED_FALSE');
  }
  if (directorRes.generated_reply_accepted === false) {
    failures.push('DIRECTOR_REPLY_NOT_ACCEPTED');
  }

  const fallbackReason = directorRes.fallback_reason || traceRow?.fallback_reason || null;
  if (fallbackReason) {
    failures.push(`BLOCKED_FALLBACK_REASON_PRESENT:${fallbackReason}`);
  }
  if ((fallbackReason || execKind === 'BLOCKED') && String(traceFinal?.execution_state || '').toUpperCase() === 'EXECUTED') {
    failures.push('MISLEADING_EXECUTED_STATE_ON_BLOCKED_TURN');
  }

  const failoverTriggered = Boolean(directorRes.failover_triggered || traceMeta?.failover_triggered);
  if (requireFailover && (!failoverTriggered || execKind !== 'QUALIFIED_FALLBACK')) {
    failures.push(`EXPECTED_QUALIFIED_FAILOVER_NOT_OBSERVED:${execKind}`);
  }
  if (!allowFailover && !requireFailover && failoverTriggered) {
    failures.push(`UNEXPECTED_SILENT_FAILOVER:${directorRes.failover_reason || traceMeta?.failover_reason || 'unknown'}`);
  }
  if (expectedProvider && provider !== expectedProvider) {
    failures.push(`PROVIDER_EXPECTATION_MISMATCH:expected=${expectedProvider}:actual=${provider || 'none'}`);
  }

  const costUsd = directorRes.cost_usd ?? traceMeta?.cost_usd ?? traceMeta?.usage?.cost_usd ?? null;
  if (requireZeroCost && (costUsd === null || Number(costUsd) !== 0)) {
    failures.push(`NON_ZERO_OR_UNVERIFIED_COST:${String(costUsd)}`);
  }

  if (expectedEmployeeId) {
    const actualEmp = String(directorRes.employee_id || directorRes.specialist_id || traceRow?.employee_id || '').trim();
    if (actualEmp !== expectedEmployeeId) {
      failures.push(`EMPLOYEE_ID_MISMATCH:expected=${expectedEmployeeId}:actual=${actualEmp || 'none'}`);
    }
    if (!replyText.includes(`(${expectedEmployeeId})`)) {
      failures.push(`EMPLOYEE_IDENTITY_MISSING_IN_REPLY:${expectedEmployeeId}`);
    }
  }
  if (expectedEmployeeNameAr && !replyText.includes(expectedEmployeeNameAr)) {
    failures.push(`EMPLOYEE_NAME_MISSING_IN_REPLY:${expectedEmployeeNameAr}`);
  }

  const combinedKnw = [...new Set([
    ...(Array.isArray(directorRes.retrieved_knowledge_ids) ? directorRes.retrieved_knowledge_ids : []),
    ...(Array.isArray(directorRes.retrieved_memory_ids) ? directorRes.retrieved_memory_ids : []),
    ...(Array.isArray(traceKnw) ? traceKnw : []),
  ])].filter(Boolean);
  if (requireKnowledgeRetrieval && combinedKnw.length === 0) {
    failures.push('NO_VERIFIED_KNOWLEDGE_OR_MEMORY_RETRIEVED');
  }

  return {
    ok: failures.length === 0,
    failures,
    verified_summary: {
      trace_id: traceId || null,
      employee_id: directorRes.employee_id || directorRes.specialist_id || traceRow?.employee_id || null,
      execution_kind: execKind || null,
      observed_outcome: observedOutcome || null,
      provider: provider || null,
      model: model || null,
      response_id: responseId || null,
      failover_triggered: failoverTriggered,
      failover_reason: directorRes.failover_reason || traceMeta?.failover_reason || null,
      cost_usd: costUsd === null ? null : Number(costUsd),
      usage: directorRes.usage || traceMeta?.usage || null,
      retrieved_knowledge_ids: combinedKnw,
    },
  };
}

// Scope is bound on the server, not to webhook captions, chat history or
// caller flags. The previous /report path cannot be used to override it.
export const PUBLIC_REPORT_CHANNEL = 'tamanina_space';

export function hasOperationalCouncilResult(meeting, channelId) {
  return meeting?.ok !== false && meeting?.skipped !== true
    && meeting?.status !== 'HOLD_FOR_PRODUCTION_RELEASE'
    && meeting?.decision?.studio_state !== 'HOLD_FOR_PRODUCTION_RELEASE'
    && meeting?.channel_id === channelId && typeof meeting?.id === 'string' && Boolean(meeting.id)
    && typeof meeting?.model_used === 'string' && Boolean(meeting.model_used)
    && typeof meeting?.decision?.today_primary_slot?.topic_ar === 'string'
    && Boolean(meeting.decision.today_primary_slot.topic_ar.trim());
}


