/**
 * P2Media OMEGA — Institution-Wide Cognitive Quality Policy
 * ==========================================================
 * Permanent institution-wide model priority cascade & adaptive reasoning policy
 * governing ALL 15 canonical employees (AGT-01..AGT-15) and ALL 11 intelligence layers
 * across Production, Council, Workdays, Research, Curiosity, Scientific Discovery,
 * SYNAPSE, FRACTAL, Meta-Learning, Quality Evaluation, Telegram, and future CIA-100X.
 *
 * Authoritative Model Priority Cascade ($0.00 Free Tier Only):
 *   1. gemini-3.8-flash
 *   2. gemini-3.7-flash
 *   3. gemini-3.6-flash
 *   4. deepseek/deepseek-v4.1-flash:free (SandBase Silver — minimum qualified floor)
 *
 * Hard Invariants:
 *   - No hidden cognitive path may silently use a weaker or unapproved model
 *     (no GPT-OSS, Llama, GLM, Gemma, Gemini 2.5/3.5/lite/preview in Production).
 *   - Adaptive reasoning depth by task complexity (never globally forced to low).
 *   - Model-specific cooldowns (gemini_model:<id>) separated from shared provider quota.
 *   - Independent atomic 1-unit reservation per inference attempt.
 *   - Patient inference preserved (20-min safety ceiling); unknown outcomes reconciled before retry.
 *   - Frozen V4/V5 experimental protocols remain strictly untouched.
 */

export const COGNITIVE_POLICY_ID = 'OMEGA-COG-POLICY-2026.12.15-v1';
export const COGNITIVE_POLICY_VERSION = '2026.12.15-v1';

export const APPROVED_GEMINI_CASCADE = Object.freeze([
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
]);

export const APPROVED_DEEPSEEK_FLOOR_MODEL = 'deepseek/deepseek-v4.1-flash:free';

export const APPROVED_INSTITUTION_CASCADE = Object.freeze([
  ...APPROVED_GEMINI_CASCADE,
  APPROVED_DEEPSEEK_FLOOR_MODEL,
]);

export const FORBIDDEN_PRODUCTION_COGNITIVE_MODELS = Object.freeze([
  '@cf/openai/gpt-oss-120b',
  'openai/gpt-oss-120b',
  '@cf/zai-org/glm-4.7-flash',
  '@cf/google/gemma-4-26b-a4b-it',
  '@cf/nvidia/nemotron-3-120b-a12b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-3.3-70b-instruct:free',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
]);

export const MANDATORY_INSTITUTION_SCOPE = Object.freeze([
  'executive_council_and_deliberation',
  'independent_employee_reasoning',
  'strategic_planning_and_decisions',
  'creative_intelligence',
  'research_and_autonomous_curiosity',
  'brainstorming_and_adversarial_criticism',
  'scientific_discovery_and_experimentation',
  'synapse_knowledge_transfer',
  'fractal_procedural_skills',
  'meta_learning',
  'knowledge_synthesis',
  'skill_acquisition_and_transfer',
  'executive_tool_reasoning',
  'quality_evaluation',
  'production_intelligence',
  'telegram_conversations',
  'cia_100x_future_learning',
]);

const HIGH_COMPLEXITY_CAPABILITY_RE = /(?:council|deliberat|strateg|scientific|causal|experiment|adversar|critic|synapse|fractal|meta[_-]?learn|cia[_-]?100x|audit|qa|quality[_-]?eval|evaluat|authenticity|sharia|adjudicat|review|synthesis|reflection|eod|collective_brain|creative_evolution|artificial_scientist|continuous_assurance|challenge)/i;
const MEDIUM_COMPLEXITY_CAPABILITY_RE = /(?:workday|creative|script|episode|research|curios|discover|knowledge|skill|transfer|telegram|executive|tool|remediat|plan|seo|audience|trend|creator_core|general_reasoning|blueprint)/i;
const HIGH_COMPLEXITY_PROMPT_RE = /(?:تحليل\s+متعمق|فكر\s+بعمق|سببي|تجربة\s+علمية|مراجعة\s+شاملة|تقييم\s+منهجي|نقد\s+بناء|مقارنة\s+استراتيجية|خطة\s+استراتيجية|مغالطة|تدقيق|causal|adversarial|preregister|hypothesis|root\s*cause)/iu;

export function isCognitivePolicyEnforced(env = {}) {
  return String(env?.P2MEDIA_COGNITIVE_POLICY_ENFORCED || '').trim().toLowerCase() === 'true';
}

export function isComplexityRouterEnabled(env = {}) {
  return String(env?.P2MEDIA_COMPLEXITY_ROUTER_ENABLED || '').trim().toLowerCase() === 'true';
}

/**
 * Production GEMINI_VISION_ONLY isolation policy:
 * Excludes all Gemini models/pools from text-only requests in Production (Telegram, all 16 employees,
 * Morning Council, workday tasks, delegation, Intelligence Lab, Tool Gap Radar) and reserves
 * production GEMINI_API_KEY exclusively for Vision / multimodal inspection.
 */
export function isGeminiVisionOnlyPolicy(env = {}) {
  return String(env?.P2MEDIA_GEMINI_VISION_ONLY || '').trim().toLowerCase() === 'true';
}

export const COMPLEXITY_ROUTING_TIERS = Object.freeze({
  DEEPSEEK_FIRST: 'deepseek_first',
  GEMINI_RESERVED: 'gemini_reserved',
});

export const GEMINI_VISION_SOFT_RESERVE_MIN_CALLS = 8;
export const GEMINI_DAILY_SOFT_CEILING = 20;

const GEMINI_RESERVED_CAPABILITY_RE = /(?:vision|multimodal|thumbnail[_-]?qa|visual[_-]?qa|animate[_-]?being[_-]?visual|vision[_-]?self[_-]?repair|forge[_-]?pr[_-]?synthesis|forge[_-]?code[_-]?review|forge[_-]?auto[_-]?builder|council[_-]?tie[_-]?breaker|strategic[_-]?adjudication)/i;
const DEEPSEEK_FIRST_ROUTINE_RE = /(?:telegram|private_telegram|status|audit|trend[_-]?radar|competitive[_-]?lab|live_workday_task|workday|synapse|learning_extract|forge_discovery|forge_cinema_v[23]_author|script_draft|general_reasoning|creator_core|seo|audience|plan|research|behavioral[_-]?psychology|sociology|hook[_-]?enrichment|comment[_-]?psychology|agt[_-]?16)/i;

/**
 * Complexity-Based Gemini Quota Reservation Router (OMEGA-COG-POLICY-2026.12.15-v1 compliant, $0.00 spend):
 *  - Tier A (`deepseek_first`): Routine text/JSON tasks start on SandBase DeepSeek V4.1 Flash Free
 *    (2,000 free req/day) with automatic escalation to Gemini 3.8 -> 3.7 -> 3.6 Flash on error/complexity
 *    (unless `P2MEDIA_GEMINI_VISION_ONLY=true`, which strictly forbids Gemini on all text-only requests).
 *  - Tier B (`gemini_reserved`): Reserves Gemini strictly for Multimodal/Vision QA, complex Vision self-repair,
 *    multi-file Forge PR synthesis/review, and critical Council tie-breakers. Multimodal/Vision NEVER routes to DeepSeek.
 */
export function selectComplexityRoutingTier({
  capability = '',
  prompt = '',
  userText = '',
  isMultimodal = false,
  isVision = false,
  isVisionSelfRepair = false,
  isForgePrSynthesis = false,
  isCouncilTieBreaker = false,
  explicitTier = null,
  geminiVisionOnly = false,
} = {}) {
  const cap = String(capability || '').trim();
  const sample = String(userText || prompt || '').trim();
  const multimodal = Boolean(isMultimodal || isVision || /(?:vision|multimodal|thumbnail[_-]?qa|visual[_-]?qa|contact[_-]?sheet|video[_-]?frame|animate[_-]?being[_-]?visual)/i.test(cap));

  if (multimodal) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED,
      routing_reason: 'MULTIMODAL_VISION_GEMINI_ONLY',
      allow_deepseek_fallback: false,
      allow_gemini_escalation: true,
      gemini_vision_only: Boolean(geminiVisionOnly),
      preferred_order: [...APPROVED_GEMINI_CASCADE],
      gemini_soft_reserve_bypass: true,
    };
  }
  if (geminiVisionOnly) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
      routing_reason: `GEMINI_VISION_ONLY_TEXT_EXCLUDED:${cap || 'text'}`,
      allow_deepseek_fallback: true,
      allow_gemini_escalation: false,
      gemini_vision_only: true,
      preferred_order: [APPROVED_DEEPSEEK_FLOOR_MODEL],
      gemini_soft_reserve_bypass: false,
    };
  }
  if (explicitTier === COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED,
      routing_reason: 'EXPLICIT_GEMINI_RESERVED_REQUEST',
      allow_deepseek_fallback: true,
      preferred_order: [...APPROVED_INSTITUTION_CASCADE],
      gemini_soft_reserve_bypass: false,
    };
  }
  if (explicitTier === COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
      routing_reason: 'EXPLICIT_DEEPSEEK_FIRST_REQUEST',
      allow_deepseek_fallback: true,
      preferred_order: [APPROVED_DEEPSEEK_FLOOR_MODEL, ...APPROVED_GEMINI_CASCADE],
      gemini_soft_reserve_bypass: false,
    };
  }
  if (isVisionSelfRepair || isForgePrSynthesis || isCouncilTieBreaker || GEMINI_RESERVED_CAPABILITY_RE.test(cap)) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.GEMINI_RESERVED,
      routing_reason: isVisionSelfRepair
        ? 'COMPLEX_VISION_SELF_REPAIR'
        : isForgePrSynthesis
          ? 'MULTI_FILE_FORGE_PR_SYNTHESIS'
          : isCouncilTieBreaker
            ? 'CRITICAL_COUNCIL_TIE_BREAKER'
            : `GEMINI_RESERVED_CAPABILITY:${cap || 'complex'}`,
      allow_deepseek_fallback: true,
      preferred_order: [...APPROVED_INSTITUTION_CASCADE],
      gemini_soft_reserve_bypass: false,
    };
  }
  if (DEEPSEEK_FIRST_ROUTINE_RE.test(cap) || !HIGH_COMPLEXITY_PROMPT_RE.test(sample)) {
    return {
      routing_tier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
      routing_reason: `ROUTINE_TEXT_JSON_DEEPSEEK_FIRST:${cap || 'general'}`,
      allow_deepseek_fallback: true,
      preferred_order: [APPROVED_DEEPSEEK_FLOOR_MODEL, ...APPROVED_GEMINI_CASCADE],
      gemini_soft_reserve_bypass: false,
    };
  }
  return {
    routing_tier: COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
    routing_reason: `HIGH_COMPLEXITY_TEXT_TRY_DEEPSEEK_WITH_GEMINI_ESCALATION:${cap || 'general'}`,
    allow_deepseek_fallback: true,
    preferred_order: [APPROVED_DEEPSEEK_FLOOR_MODEL, ...APPROVED_GEMINI_CASCADE],
    gemini_soft_reserve_bypass: false,
  };
}

/**
 * Daily Gemini soft-reserve guard so non-Vision text calls never exhaust the free quota
 * reserved for Gemini Vision QA (`vision_scorecard.py` & animate-beings visual inspection).
 */
export async function evaluateGeminiSoftReserve(db, {
  routingTier = COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST,
  isVision = false,
  softCeiling = GEMINI_DAILY_SOFT_CEILING,
  visionReserveCalls = GEMINI_VISION_SOFT_RESERVE_MIN_CALLS,
} = {}) {
  if (isVision) {
    return { allowed: true, reason: 'VISION_PRIORITY_RESERVE_GRANTED', used_today: null, reserve_floor: visionReserveCalls };
  }
  if (!db || typeof db.prepare !== 'function') {
    return { allowed: true, reason: 'NO_DB_RESERVE_FALLBACK', used_today: 0, reserve_floor: visionReserveCalls };
  }
  const dayUtc = new Date().toISOString().slice(0, 10);
  const row = await db.prepare(`
    SELECT COUNT(*) AS cnt FROM omega_execution_traces
    WHERE created_at >= ?
      AND json_extract(actual_model_and_provider_json, '$.provider') = 'google_gemini'
  `).bind(`${dayUtc}T00:00:00`).first().catch(() => ({ cnt: 0 }));
  const used = Number(row?.cnt || 0);
  const nonVisionMax = Math.max(2, Number(softCeiling) - Number(visionReserveCalls));
  if (routingTier === COMPLEXITY_ROUTING_TIERS.DEEPSEEK_FIRST && used >= nonVisionMax) {
    return {
      allowed: false,
      reason: 'GEMINI_VISION_SOFT_RESERVE_PROTECTED',
      used_today: used,
      non_vision_max: nonVisionMax,
      reserve_floor: visionReserveCalls,
    };
  }
  return {
    allowed: true,
    reason: 'GEMINI_HEADROOM_AVAILABLE',
    used_today: used,
    non_vision_max: nonVisionMax,
    reserve_floor: visionReserveCalls,
  };
}

/**
 * Checks whether a model identifier is strictly approved under the institution-wide
 * Production Cognitive Quality Policy (exact cascade or versioned snapshot of 3.8/3.7/3.6).
 */
export function isApprovedProductionCognitiveModel(modelId) {
  const clean = String(modelId || '').trim().replace(/^models\//, '').toLowerCase();
  if (!clean) return false;
  if (clean === APPROVED_DEEPSEEK_FLOOR_MODEL) return true;
  if (FORBIDDEN_PRODUCTION_COGNITIVE_MODELS.includes(clean)) return false;
  if (/-lite\b|-tts\b|-image\b|-omni\b|preview\b/i.test(clean)) return false;
  return APPROVED_GEMINI_CASCADE.some((approved) => (
    clean === approved || new RegExp(`^${approved.replace(/\./g, '\\.')}-\\d{3,}$`).test(clean)
  ));
}

/**
 * Returns the per-model health key in `omega_provider_health`, strictly separated
 * from the shared provider key (`gemini_public_audience` / `gemini`).
 */
export function modelCooldownKey(modelId) {
  const clean = String(modelId || '').trim().replace(/^models\//, '').toLowerCase();
  return `gemini_model:${clean || 'unknown'}`;
}

/**
 * Distinguishes model-specific restrictions (high-demand 503/504, 404, per-model RPM)
 * from shared project/account quota limits so a restricted 3.8-flash cleanly cascades
 * to 3.7-flash and 3.6-flash without poisoning sibling models.
 */
export function classifyGeminiRestriction({ httpStatus, detail = '', retryAfter = null } = {}) {
  const status = Number(httpStatus || 0);
  const text = String(detail || '');
  const retryNum = /^\d+$/.test(String(retryAfter || '').trim())
    ? Number(retryAfter)
    : Math.ceil((Date.parse(String(retryAfter || '')) - Date.now()) / 1000);
  const parsedRetry = Number.isSafeInteger(retryNum) && retryNum > 0 ? Math.min(retryNum, 86400) : null;

  if (status === 404) {
    return {
      scope: 'model',
      errorCode: 'GEMINI_HTTP_404',
      cooldownSeconds: 86400,
      reason: 'Model identifier unavailable or deprecated (HTTP 404)',
    };
  }
  if (status === 503 || status === 504) {
    return {
      scope: 'model',
      errorCode: `GEMINI_HTTP_${status}`,
      cooldownSeconds: parsedRetry ?? 60,
      reason: 'Model experiencing temporary high demand (HTTP 503/504)',
    };
  }
  if (status === 429) {
    const isAccountWideDaily = /(?:free_tier_input_token_count|per_project_per_day|project.*daily|account.*quota|billing)/i.test(text)
      && !/per_model/i.test(text);
    const isDaily = /perday|daily|free_tier_requests|day/i.test(text);
    return {
      scope: isAccountWideDaily ? 'shared_provider' : 'model',
      errorCode: 'GEMINI_HTTP_429',
      cooldownSeconds: parsedRetry ?? (isDaily ? 600 : 60),
      reason: isAccountWideDaily
        ? 'Shared Gemini project quota limit (HTTP 429)'
        : (isDaily ? 'Model-specific daily quota limit (HTTP 429)' : 'Model-specific rate limit (HTTP 429)'),
    };
  }
  return {
    scope: 'model',
    errorCode: status ? `GEMINI_HTTP_${status}` : 'GEMINI_MODEL_UNAVAILABLE',
    cooldownSeconds: 45,
    reason: 'Model error',
  };
}

/**
 * Selects adaptive reasoning depth ('high' | 'medium' | 'low') based on task complexity.
 * Never globally forces 'low'. Respects explicit non-adaptive caller pins when provided.
 */
export function selectAdaptiveReasoningDepth({
  capability = '',
  prompt = '',
  userText = '',
  explicitThinkingLevel = null,
} = {}) {
  const rawExplicit = String(explicitThinkingLevel || '').trim().toLowerCase();
  if (['low', 'medium', 'high'].includes(rawExplicit)) {
    return rawExplicit;
  }
  const cap = String(capability || '').trim();
  const sample = String(userText || prompt || '').trim();

  if (HIGH_COMPLEXITY_CAPABILITY_RE.test(cap) || HIGH_COMPLEXITY_PROMPT_RE.test(sample)) {
    return 'high';
  }
  if (MEDIUM_COMPLEXITY_CAPABILITY_RE.test(cap) || sample.length >= 160) {
    return 'medium';
  }
  return 'low';
}

/**
 * Resolves the ordered Gemini cascade from explicit env/caller configuration,
 * defaulting to the authoritative 3.8 -> 3.7 -> 3.6 priority order and
 * filtering out deprecated/forbidden models when enforcing Production policy.
 */
export function resolveInstitutionGeminiCascade(env = {}, requestedModels = null, { enforceProductionWhitelist = false } = {}) {
  const fromRequested = Array.isArray(requestedModels)
    ? requestedModels
    : (typeof requestedModels === 'string' && requestedModels.trim() ? requestedModels.split(',') : []);

  const fromEnv = [
    env?.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL,
    ...String(env?.P2MEDIA_PUBLIC_GEMINI_FALLBACK_MODELS || '').split(','),
  ];

  const source = fromRequested.length > 0 ? fromRequested : fromEnv;
  const cleaned = [...new Set(
    source
      .map((m) => String(m || '').trim().replace(/^models\//, ''))
      .filter((m) => /^gemini-[a-z0-9.-]+$/i.test(m))
      .filter((m) => !enforceProductionWhitelist || isApprovedProductionCognitiveModel(m))
  )];

  if (cleaned.length > 0) return cleaned;
  return [...APPROVED_GEMINI_CASCADE];
}

export function buildCognitivePolicySummary(env = {}) {
  const geminiOrder = resolveInstitutionGeminiCascade(env, null, {
    enforceProductionWhitelist: String(env?.P2MEDIA_RUNTIME_ENV || '').toLowerCase() === 'production',
  });
  return {
    policy_id: COGNITIVE_POLICY_ID,
    version: COGNITIVE_POLICY_VERSION,
    priority_cascade: [
      ...geminiOrder.map((m, i) => ({ rank: i + 1, provider: 'google_gemini', model: m })),
      { rank: geminiOrder.length + 1, provider: 'sandbase_deepseek_free', model: APPROVED_DEEPSEEK_FLOOR_MODEL, floor: true },
    ],
    reasoning_depth_policy: 'adaptive_by_task_complexity (high: council/causal/QA/scientific/SYNAPSE/FRACTAL/meta; medium: scripts/workday/research/telegram; low: trivial formatting)',
    forbids_downgrade_below_deepseek: true,
    per_model_cooldown_isolation: true,
    independent_atomic_reservations: true,
    patient_inference_window_minutes: 20,
    scope_count: MANDATORY_INSTITUTION_SCOPE.length,
    frozen_v4_v5_untouched: true,
  };
}
