/**
 * P2Media OMEGA 11 — Versioned Authoritative Architecture & Resource-Isolation Registry
 * ======================================================================================
 * Provides all 15 canonical employees (AGT-01..AGT-15) with provenance-verified,
 * code-anchored architectural facts (NOT hardcoded prompt replies):
 *   1. Strict provider-specific resource isolation (Cloudflare Workers JS runtime vs
 *      Cloudflare Workers AI neurons vs external Google Gemini API vs external
 *      SandBase DeepSeek Silver API vs GitHub Actions render vs YouTube API).
 *   2. Exact dependency map for every Production stage.
 *   3. Exact standing authorization scope (`FOUNDER_STANDING_RELEASE_AUTH`).
 *   4. Exact UTC <-> Africa/Cairo (UTC+2) timezone contract & reset math.
 *   5. Epistemic reasoning hygiene (facts vs hypotheses vs unknown, mistake correction).
 */

import { buildCognitivePolicySummary } from './_omega-cognitive-policy.js';

export const ARCHITECTURE_KNOWLEDGE_ID = 'ARCH-SPEC-OMEGA-11-v2';
export const ARCHITECTURE_KNOWLEDGE_VERSION = '2026.12.16-v3-omega12-forge';
export const ARCHITECTURE_OMEGA12_FORGE_VERSION = 'OMEGA-12-FORGE-v1';
export const CAIRO_UTC_OFFSET_HOURS = 2; // Standard winter Africa/Cairo UTC+2 (Dec 2026)

export const OMEGA_12_LAYERS_REGISTRY = Object.freeze([
  { id: 'L01', code: 'L01_FOUNDATION_ORCHESTRATION', name_ar: 'التأسيس والتنسيق التنفيذي والحوكمة', module: 'functions/_omega-foundation.js' },
  { id: 'L02', code: 'L02_COLLECTIVE_BRAIN_MEMORY', name_ar: 'العقل الجمعي والذاكرة المؤسسية', module: 'functions/_omega-collective-brain.js' },
  { id: 'L03', code: 'L03_CREATIVE_EVOLUTION', name_ar: 'التطور الإبداعي ورادار المستقبل', module: 'functions/_omega-creative-evolution.js' },
  { id: 'L04', code: 'L04_ARTIFICIAL_SCIENTIST', name_ar: 'العالم الاصطناعي والتجارب السببية', module: 'functions/_omega-artificial-scientist.js' },
  { id: 'L05', code: 'L05_SYNAPSE_EXPERIENCE_TRANSFER', name_ar: 'نقل الخبرات المعرفية SYNAPSE', module: 'functions/_omega-synapse-layer.js' },
  { id: 'L06', code: 'L06_BOUNDED_RECURSIVE_AUTONOMY', name_ar: 'الاستقلالية المتكررة المنضبطة والتعاون', module: 'functions/_omega-bounded-recursive.js' },
  { id: 'L07', code: 'L07_CHAOS_RESILIENCE_ROLLBACK', name_ar: 'المرونة والكناري والاسترجاع التلقائي', module: 'functions/_omega-continuous-assurance.js' },
  { id: 'L08', code: 'L08_EXECUTION_DURABILITY_WORKDAYS', name_ar: 'ديمومة التنفيذ والورديات والاستدلال الصبور', module: 'functions/_omega-public-workday.js' },
  { id: 'L09', code: 'L09_AUDIENCE_ANALYTICS_INTELLIGENCE', name_ar: 'ذكاء الجمهور والتحليلات والاحتفاظ', module: 'functions/_audience-intelligence.js' },
  { id: 'L10', code: 'L10_FRACTAL_SKILL_COMPOSITION', name_ar: 'تركيب المهارات الإجرائية FRACTAL', module: 'functions/_omega-fractal-engine.js' },
  { id: 'L11', code: 'L11_META_LEARNING_PORTABILITY', name_ar: 'التعلّم الفوقي وقابلية النقل عبر النماذج', module: 'functions/_omega-dual-intelligence.js' },
  {
    id: 'L12',
    code: 'L12_OMEGA_FORGE',
    name_ar: 'محرك الاختراع المؤسسي OMEGA FORGE (المختبرات الثلاثة + الراداران)',
    module: 'functions/_omega-forge-core.js',
    laboratories: ['OMEGA_CINEMA_LAB', 'OMEGA_INTELLIGENCE_LAB', 'OMEGA_COMPETITIVE_LAB'],
    shared_radars: ['TREND_RADAR', 'TOOL_GAP_RADAR'],
    resource_ceiling_req_per_day: 100,
    lab_planning_allocation: { cinema: 35, intelligence: 40, competitive: 25 },
    immutable_kernel_ref: 'forge/IMMUTABLE_KERNEL.json',
    tool_graph_ref: 'forge/registry.json',
  },
]);

export function computeUtcCairoTimeContract(nowInput = new Date()) {
  const nowMs = nowInput instanceof Date ? nowInput.getTime() : Date.parse(String(nowInput));
  const safeMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const utcDate = new Date(safeMs);
  const cairoDate = new Date(safeMs + CAIRO_UTC_OFFSET_HOURS * 3600 * 1000);
  const nextUtcMidnightMs = Date.UTC(
    utcDate.getUTCFullYear(),
    utcDate.getUTCMonth(),
    utcDate.getUTCDate() + 1,
    0, 0, 0, 0
  );
  const minutesUntilUtcReset = Math.max(0, Math.round((nextUtcMidnightMs - safeMs) / 60000));
  const hoursUntilUtcReset = Number((minutesUntilUtcReset / 60).toFixed(2));
  return {
    utc_iso: utcDate.toISOString(),
    utc_hhmm: utcDate.toISOString().slice(11, 16),
    cairo_date: cairoDate.toISOString().slice(0, 10),
    cairo_hhmm: cairoDate.toISOString().slice(11, 16),
    cairo_utc_offset: 'UTC+2',
    utc_midnight_in_cairo: '02:00 Africa/Cairo',
    next_utc_reset_iso: new Date(nextUtcMidnightMs).toISOString(),
    minutes_until_utc_reset: minutesUntilUtcReset,
    hours_until_utc_reset: hoursUntilUtcReset,
  };
}

export const PROVIDER_RESOURCE_ISOLATION = Object.freeze({
  cloudflare_workers_runtime: Object.freeze({
    role: 'Edge JS execution, HTTP routing, D1 SQL reads/writes, outbound fetch() to external APIs',
    uses_workers_ai_neurons: false,
    independent_of: ['cloudflare_workers_ai_neurons', 'google_gemini_api', 'sandbase_deepseek_silver_api', 'youtube_data_api'],
    verified_code_path: 'functions/api/*.js',
  }),
  google_gemini_api: Object.freeze({
    role: 'Primary free-tier external LLM cascade (1: gemini-3.8-flash -> 2: gemini-3.7-flash -> 3: gemini-3.6-flash, adaptive reasoning depth), Gemini TTS audio, and Gemini Vision QA',
    uses_workers_ai_neurons: false,
    accounting_tables: ['omega_resource_reservations', 'omega_provider_health'],
    minimum_fallback_floor: 'sandbase_deepseek_silver_api',
    verified_code_paths: ['functions/_omega-cognitive-policy.js', 'functions/_omega-dual-intelligence.js', 'functions/api/tts.js', 'functions/api/vision-qa.js'],
  }),
  sandbase_deepseek_silver_api: Object.freeze({
    role: 'Minimum qualified free fallback LLM (deepseek/deepseek-v4.1-flash:free, Silver 2,000 req/day, 60 RPM, $0.00)',
    uses_workers_ai_neurons: false,
    accounting_tables: ['omega_resource_reservations', 'omega_deepseek_quota_daily', 'omega_provider_health'],
    verified_code_paths: ['functions/_omega-dual-intelligence.js'],
  }),
  cloudflare_workers_ai_neurons: Object.freeze({
    role: 'Scoped EXCLUSIVELY to Cloudflare Workers AI models (Production: FLUX scene-image generation only; Arena: isolated cross-provider cohorts only)',
    uses_workers_ai_neurons: true,
    daily_safe_ceiling_neurons: 9000,
    does_not_block: ['cloudflare_workers_runtime', 'google_gemini_api', 'sandbase_deepseek_silver_api', 'telegram_conversations', 'morning_council', 'workday_text_tasks', 'gemini_tts', 'vision_qa', 'github_actions_render', 'youtube_upload'],
    accounting_tables: ['creator_budget_daily', 'creator_budget_ledger'],
    verified_code_paths: ['functions/_budget-controller.js', 'functions/api/scene-image.js', 'functions/_omega-workers-ai.js'],
  }),
  github_actions_render: Object.freeze({
    role: 'Autonomous cloud runner for patient inference orchestration, FFmpeg/Remotion 1080x1920 video rendering, and Studio delivery',
    uses_workers_ai_neurons: false,
    verified_code_paths: ['.github/workflows/creator_os_morning_briefing.yml', '.github/workflows/creator_os_studio.yml', 'studio/hydrogen_patient_client.py'],
  }),
  youtube_data_api: Object.freeze({
    role: 'Channel telemetry sync and verified YouTube Shorts upload/publication',
    uses_workers_ai_neurons: false,
    verified_code_paths: ['functions/api/channels.js', 'functions/api/episodes.js'],
  }),
});

export const PRODUCTION_STAGE_DEPENDENCIES = Object.freeze([
  { stage: 'telegram_conversation', providers: ['cloudflare_workers_runtime', 'google_gemini_api', 'sandbase_deepseek_silver_api'], requires_workers_ai_neurons: false },
  { stage: 'morning_council_and_workday_tasks', providers: ['cloudflare_workers_runtime', 'github_actions_render', 'google_gemini_api', 'sandbase_deepseek_silver_api'], requires_workers_ai_neurons: false },
  { stage: 'script_and_authenticity_validation', providers: ['google_gemini_api', 'sandbase_deepseek_silver_api', 'alquran_cloud_api'], requires_workers_ai_neurons: false },
  { stage: 'scene_image_generation_flux', providers: ['cloudflare_workers_ai_neurons'], requires_workers_ai_neurons: true },
  { stage: 'voiceover_tts_audio', providers: ['google_gemini_api'], requires_workers_ai_neurons: false },
  { stage: 'motion_and_ffmpeg_video_render', providers: ['github_actions_render'], requires_workers_ai_neurons: false },
  { stage: 'independent_vision_qa', providers: ['google_gemini_api'], requires_workers_ai_neurons: false },
  { stage: 'youtube_publication_and_analytics', providers: ['youtube_data_api', 'github_actions_render'], requires_workers_ai_neurons: false },
]);

export const STANDING_AUTHORIZATION_CONTRACT = Object.freeze({
  active_channel: 'tamanina_space',
  other_channels_paused: true,
  frozen_initiatives: ['GENESIS'],
  standing_release_basis: 'FOUNDER_STANDING_RELEASE_AUTH',
  pre_authorized_within_standing_grant: [
    'Morning Council & 15-employee autonomous task execution for the active channel',
    'Drafting scripts, authenticity checks, QA, remediation, and verified Studio release at $0.00',
    'Patient inference failover strictly within Gemini primary -> DeepSeek minimum floor',
    'Automatic cloud recovery and orphan reservation reconciliation without duplicate execution',
  ],
  still_requires_explicit_founder_decision: [
    'Any paid spending > $0.00, paid fallback, or billing tier change',
    'Unpausing any paused channel or unfreezing GENESIS',
    'Revoking/re-issuing kill_epoch after an emergency kill switch',
    'Promoting Arena experimental knowledge into live Production',
  ],
});

export function buildAuthoritativeArchitectureKnowledge(env = {}, { nowUtc = new Date() } = {}) {
  const sha = String(env?.CF_PAGES_COMMIT_SHA || 'local').trim();
  const timeContract = computeUtcCairoTimeContract(nowUtc);
  return {
    id: ARCHITECTURE_KNOWLEDGE_ID,
    version: ARCHITECTURE_KNOWLEDGE_VERSION,
    provenance: {
      source: 'code_verified_architecture_registry',
      commit_sha: sha,
      verified_at_utc: timeContract.utc_iso,
      verified_code_paths: [
        'functions/_omega-cognitive-policy.js',
        'functions/_budget-controller.js',
        'functions/_omega-dual-intelligence.js',
        'functions/_omega-inference-window.js',
        'functions/api/scene-image.js',
        'functions/api/tts.js',
        'functions/api/vision-qa.js',
        'functions/api/telegram.js',
        'functions/_omega-forge-core.js',
        'forge/IMMUTABLE_KERNEL.json',
        'forge/registry.json',
      ],
    },
    omega_layers: OMEGA_12_LAYERS_REGISTRY,
    cognitive_quality_policy: buildCognitivePolicySummary(env),
    timezone_contract: timeContract,
    provider_resource_isolation: PROVIDER_RESOURCE_ISOLATION,
    production_stage_dependencies: PRODUCTION_STAGE_DEPENDENCIES,
    standing_authorization: STANDING_AUTHORIZATION_CONTRACT,
    epistemic_rules_ar: [
      'فرّق صراحةً بين الحقيقة المثبتة بأثر/أداة حية وبين الفرضية أو السبب غير المتحقق.',
      'قبل عزو أي فشل (مثل OUTCOME_UNVERIFIED أو DUAL_PROVIDERS_UNAVAILABLE) إلى سبب، افحص trace fallback_reason الفعلي ولا تفترض علاقة سببية من مجرد تزامن أرقام.',
      'موارد كل مزوّد مستقلة تمامًا: نيرونات Cloudflare Workers AI تخص نماذج Workers AI فقط (مثل صور FLUX) ولا تمنع Cloudflare Workers من استدعاء Gemini أو SandBase DeepSeek أو TTS أو Vision QA أو GitHub Actions.',
      'عند حساب مواعيد التصفير: 00:00 UTC يساوي 02:00 بتوقيت القاهرة (UTC+2) — احسب الفارق بالاعتماد على utc_hhmm وminutes_until_utc_reset بدقة.',
      'إذا تبيّن خطأ في تحليل سابق لك أو لزميل، اعترف به صراحةً وصحّحه بالدليل.',
    ],
  };
}

/**
 * Compact token-efficient digest injected into all 15 employees' context.
 */
export function buildCompactArchitectureDigest(env = {}, { nowUtc = new Date() } = {}) {
  const full = buildAuthoritativeArchitectureKnowledge(env, { nowUtc });
  return {
    id: full.id,
    version: full.version,
    layers_count: OMEGA_12_LAYERS_REGISTRY.length,
    forge_layer_active: true,
    commit_sha: full.provenance.commit_sha.slice(0, 12),
    timezone: {
      utc: full.timezone_contract.utc_hhmm,
      cairo: full.timezone_contract.cairo_hhmm,
      offset: full.timezone_contract.cairo_utc_offset,
      utc_midnight_cairo: full.timezone_contract.utc_midnight_in_cairo,
      hours_until_utc_reset: full.timezone_contract.hours_until_utc_reset,
    },
    resource_isolation: {
      workers_runtime_uses_neurons: false,
      gemini_uses_neurons: false,
      deepseek_uses_neurons: false,
      tts_and_vision_qa_use_neurons: false,
      github_render_uses_neurons: false,
      youtube_api_uses_neurons: false,
      only_stage_using_neurons_in_prod: 'scene_image_generation_flux',
      cognitive_cascade: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'deepseek/deepseek-v4.1-flash:free'],
      reasoning_depth: 'adaptive (high for council/causal/QA/SYNAPSE/FRACTAL/meta; medium for scripts/workday/research/telegram)',
      llm_quality_floor: 'google_gemini (3.8->3.7->3.6) -> sandbase_deepseek_free (no GPT-OSS/Llama downgrade)',
      inference_ceiling: '20m cloud safety window (no short artificial timeouts)',
    },
    standing_auth: {
      active_channel: full.standing_authorization.active_channel,
      other_channels_paused: true,
      frozen: full.standing_authorization.frozen_initiatives,
      routine_ops_need_founder_reapproval: false,
    },
    schedule: {
      morning_council_cairo: '02:15',
      daily_audit_cairo: '23:45',
      heartbeat_interval: 'every 15 minutes (p2media-cron-dispatcher)',
      utc_quota_reset_cairo: '02:00',
    },
    creative_capabilities: {
      visual_router: 'Modest human scenes/covers requested by Yara (AGT-05) are preserved first via licensed real-camera Pexels/Pixabay Stock (REROUTE_TO_REAL_STOCK); FLUX/Wan2.2 renders architecture, nature, light & symbolic compositions with zero AI-generated living beings.',
      voice_sovereignty: 'Nour/Fares/Malek freely choose from all 30 official Gemini TTS voices with zero hardcoded Charon lock, preserving the channel dialect pronunciation anchor; Quran recitations use api.alquran.cloud + verified human reciters ONLY.',
    },
    epistemic_rules_ar: full.epistemic_rules_ar,
  };
}
