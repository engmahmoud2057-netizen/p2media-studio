/**
 * P2Media Clean Architecture — Institutional Autonomy Pure Domain Policies
 * =========================================================================
 * 100% pure zero-I/O: freshness classification, metric classification, niche relevance
 * patterns, role focus maps, safe autonomous actions, and institutional objectives.
 */

export function computeFreshnessClassification(updatedAt, {
  nowMs = Date.now(),
  freshHours = 6,
  staleMaxHours = 48,
} = {}) {
  if (!updatedAt || typeof updatedAt !== 'string' || !updatedAt.trim()) {
    return { status: 'UNAVAILABLE', age_hours: null, is_fresh: false, is_stale: true };
  }
  const raw = updatedAt.trim();
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw : `${raw.replace(' ', 'T')}+02:00`;
  const parsedMs = Date.parse(normalized);
  if (!Number.isFinite(parsedMs)) {
    return { status: 'UNAVAILABLE', age_hours: null, is_fresh: false, is_stale: true };
  }
  const ageHours = Number(Math.max(0, (nowMs - parsedMs) / 3600000).toFixed(2));
  if (ageHours <= freshHours) {
    return { status: 'FRESH', age_hours: ageHours, is_fresh: true, is_stale: false };
  }
  if (ageHours <= staleMaxHours) {
    return { status: 'STALE', age_hours: ageHours, is_fresh: false, is_stale: true };
  }
  return { status: 'CRITICAL_STALE', age_hours: ageHours, is_fresh: false, is_stale: true };
}

export function classifyMetricValue(value, { pendingIfNull = true } = {}) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) {
    return { status: pendingIfNull ? 'PENDING_DATA' : 'UNAVAILABLE', value: null };
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return { status: 'UNAVAILABLE', value: null };
  }
  return { status: num === 0 ? 'ZERO' : 'MEASURED', value: num };
}

/**
 * Phase 4 & FD-01 / FD-08 — Deterministic ($0.00, 0 LLM calls) operational freshness sync:
 *   1. Syncs YouTube Data v3 + YouTube Analytics v2 + viewer comments when age > maxAgeMinutes.
 *   2. Syncs YouTube Reporting API Reach/CTR CSVs (preserving PENDING_DATA vs 0%).
 *   3. Collects per-Short official retention/traffic intelligence (`yt_shorts_intelligence`).
 *   4. Runs Salma's deterministic 24h/72h/7d/30d audience learning & publish schedule optimizer.
 *   5. Reconciles scheduled YouTube uploads (`youtube_upload_scheduled` -> `published_youtube_verified`).
 *   6. Runs once-daily autonomous curiosity & Future Radar scan from real synced telemetry
 *      and preregisters a bounded shadow experiment ONLY when a genuine measurable anomaly exists.
 */

export const TAMANINA_NICHE_RELEVANCE_RE = /(?:قرآن|رمضان|طمأنين|سكين|دعاء|تلاو|صبر|توكل|رزق|فجر|صلاة|ذكر|خشوع|مسجد|إيمان|قلق|نفس|تعلق|هموم|استغفار|تأمل|روحان|بركة|هدوء|عائلة|أسرة|ضغوط\s*الحياة|quran|ramadan|islamic|serenity|tranquility|calligraphy|arabic\s*typography|motion\s*graphics|cinema\s*lab|ffmpeg|playwright)/i;
export const TAMANINA_GITHUB_CRAFT_RE = /\b(?:ffmpeg|playwright|remotion|motion|cinema|typography|calligraphy|quran|subtitle|video|svg|canvas|render)\b/i;
export const TAMANINA_IRRELEVANT_NOISE_RE = /(?:ضد|مباراة|الدوري|كأس|نادي|الأهلي|الزمالك|المصري\s+ضد|غزل\s*المحلة|بيراميدز|الإسماعيلي|كورة|كرة\s*القدم|تشكيل\s+مباراة|أهداف\s+مباراة|ترتيب\s+الدوري|برشلونة|ريال\s*مدريد|ليفربول|\b(?:crypto|memecoin|bitcoin|nft|gambling|betting|poker|sportsbook|dating\s*app|celebrity\s*gossip|pop\s*album|nightclub|dj\s*remix|football|soccer|premier\s*league|nlp\s*datasets?|open-data|wolof|pulaar|soninke|kubernetes|terraform)\b)/i;


export const ROLE_FOCUS_MAP = Object.freeze({
  'AGT-01': ['executive_strategy', 'portfolio', 'approvals'],
  'AGT-02': ['trends', 'topics', 'discovery'],
  'AGT-03': ['analytics', 'retention', 'ctr', 'audience'],
  'AGT-04': ['script', 'hooks', 'storytelling'],
  'AGT-05': ['visual_art', 'thumbnails', 'contrast'],
  'AGT-06': ['voice', 'narration', 'pacing'],
  'AGT-07': ['sharia', 'quran_accuracy', 'compliance'],
  'AGT-08': ['seo', 'titles', 'metadata', 'publish_timing'],
  'AGT-09': ['publishing', 'readback', 'distribution'],
  'AGT-10': ['operations', 'memory', 'accountability', 'eod'],
  'AGT-11': ['qa', 'gates', 'verification', 'remediation'],
  'AGT-12': ['community', 'comments', 'audience_requests'],
  'AGT-13': ['competitors', 'outliers', 'growth'],
  'AGT-14': ['policy', 'ypp', 'monetization', 'safety'],
  'AGT-15': ['motion', 'rendering', 'visual_engineering'],
  'AGT-16': ['behavioral_psychology', 'sociology', 'emotional_hooks', 'retention_ctr_psychology', 'audience_pain_points'],
});


export const SAFE_AUTONOMOUS_ACTIONS = new Set([
  'HEAL_EXPIRED_COOLDOWN',
  'REAP_STALE_LOCK',
  'DISPATCH_WORKDAY_TASK_RECOVERY',
  'RECONCILE_STALE_TASK',
  'FOLLOWUP_INCOMPLETE_DELEGATION',
  'RETRY_FAILED_REPORT_DELIVERY',
  'RECOVER_MISSING_WORKDAY_REPORT',
  'RECORD_TOOL_GAP_AND_PROPOSAL',
  'ESCALATE_EXTERNAL_BOUNDARY',
  'OBSERVE_AND_LOG',
]);


export const INSTITUTIONAL_OBJECTIVES = Object.freeze({
  OBJ_OPERATIONAL_RELIABILITY: { id: 'OBJ_OPERATIONAL_RELIABILITY', title_ar: 'موثوقية التنفيذ الذاتي وصفر أعطال معلّقة', weight: 1.25 },
  OBJ_QUALITY_SHARIA: { id: 'OBJ_QUALITY_SHARIA', title_ar: 'الجودة البصرية والضوابط الشرعية والاحتشام', weight: 1.2 },
  OBJ_RESOURCE_STEWARDSHIP: { id: 'OBJ_RESOURCE_STEWARDSHIP', title_ar: 'كفاءة الموارد والالتزام الصارم بـ $0.00', weight: 1.15 },
  OBJ_PRODUCTION_GROWTH: { id: 'OBJ_PRODUCTION_GROWTH', title_ar: 'استمرارية الإنتاج الموثّق ونمو الاحتفاظ بالجمهور', weight: 1.1 },
  OBJ_VERIFIED_LEARNING: { id: 'OBJ_VERIFIED_LEARNING', title_ar: 'التعلم التراكمي المثبت وسد فجوات الأدوات', weight: 1.0 },
});

