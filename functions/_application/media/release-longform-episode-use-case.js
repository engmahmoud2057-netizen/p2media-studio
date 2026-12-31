/**
 * P2Media Clean Architecture — Autonomous Daily 5–10m Long-Form Documentary Release Use Case
 * ===========================================================================================
 * Produces 1 isolated daily 16:9 (`1920x1080`) Long-Form Documentary (`5–10` minutes, `6–9` chapters)
 * powered by the generalized `Athar C++17` Cinema Engine (`engine_athar_cinema`) at `$0.00` spend:
 *   - Chapter-Chunked TTS: 1 free Gemini Acting TTS call per chapter (`6–9` calls total for 8 minutes!)
 *   - Multi-shot 2.5D parallax & procedural 3D topographic maps (`sub_shots` + `map_waypoints`)
 *   - Strict isolation:
 *       1) Air-gapped CAS namespace (`scope = 'studio_longform_release'`,
 *          `idempotency_key = 'studio-longform-release:${channelId}:${wdDate}:daily'`) so ZERO
 *          Shorts workday queries (`studio-workday-release:%`) can ever count or collide with it.
 *       2) Strict Shorts-First Gate (`checkDailyShortsCompletedGate`): Long-Form NEVER starts
 *          generating or rendering until today's daily Shorts have completely finished releasing,
 *          rendering, QA, and uploading/scheduling on YouTube with zero pending Shorts and zero
 *          active Studio locks!
 *       3) Opt-in channel flag (`character_bible_json.longform_daily.enabled === true`).
 */

import {
  parseChannelMissionContract,
  buildChannelMissionDirective,
  resolveChannelLongformPolicy,
} from '../../_domain/channel/mission-contract-policies.js';
import { detectSameDaySiblingWorldCollision } from '../../_domain/context/scoped-context-projector.js';
import { filterTopicalCompetitorHashtags } from '../../_domain/analytics/competitor-scout-policies.js';
import {
  parseValidSurahAyahRef,
  detect14DayMeetingRepetition,
} from '../../_domain/media/repetition-and-scripture-policy.js';
import {
  normalizeEpisodePalette,
  buildUnifiedVisualVoiceContractDirective,
  computeEpisodeMaterialDigest,
} from '../../_domain/media/episode-pure-policies.js';
import {
  normalizeMiniLongformPitches,
  adjudicateMiniLongformCouncilSelection,
} from '../../_domain/media/longform-council-policy.js';
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import { hydrateEnvConfig } from '../../_omega-env-config.js';
import { createCorrelationId } from '../../_omega-foundation.js';
import { getOmegaActivationState } from '../../_omega-live-orchestrator.js';
import {
  loadLatestMarwanCompetitorBrief,
  loadLatestMarwanLongformBrief,
  runDailyLongformCompetitorScout,
  loadLatestSalmaSelfAuditBrief,
  buildScalableHistoryForCritic,
} from '../../_omega-competitor-scout.js';
import { getEmployeeCraftBrief } from '../../_omega-employee-craft-library.js';
import { deliverInstitutionalTelegramReport } from '../../_omega-telegram-executive.js';
import {
  validateDraft,
  MAX_REVISIONS,
  PERSISTENT_TRANSIENT_MAX_ATTEMPTS,
} from '../../_studio-remediation.js';
import {
  CREATIVE_WRITER_MODELS,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  detectReligiousModestyViolation,
  ensureCreatorTables,
  extractJsonSafe,
  IMMUTABLE_HARD_RED_LINES_AR,
  researchLiveTagsAndHashtags,
  runYppMonetizationAudit,
  uid,
} from '../../_creator-core.js';
import {
  isProduction,
  productionChannelPaused,
  extractAgt08SeoPackage,
  sanitizeEpisodeDescriptionWithHashtags,
  resolveCollisionFreePublishSchedule,
} from './episode-metadata-and-guards.js';
import { selfHealEpisodeForYpp, reviewStudioDraft } from './creative-polish-use-cases.js';

function countArabicWords(text = '') {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

const TERMINAL_SHORT_SLOT_STATUSES = new Set(['COMPLETED', 'COMPLETED_REJECTED', 'OUTCOME_UNVERIFIED']);

/**
 * Strict Shorts-First Gate (`checkDailyShortsCompletedGate`, $0.00, 0 LLM calls):
 * Guarantees that Daily Long-Form production & render dispatch NEVER compete with,
 * delay, or consume quota ahead of the channel's daily Shorts (`primary` & `secondary`).
 *
 * Returns `{ ready: true }` ONLY when:
 *   1) Zero active Studio render locks exist (`studio-active:${channelId}:%`),
 *   2) Zero `format='short'` episodes are pending render/QA/remediation, AND
 *   3) Today already has `>= 2` Shorts uploaded/scheduled to YouTube, OR both daily
 *      Short slots (`primary`, `secondary`) reached terminal state AND `>= 1` Short
 *      is already uploaded/scheduled to YouTube today.
 */
export async function checkDailyShortsCompletedGate(db, channelId = 'tamanina_space', workdayDate = null) {
  if (!db) return { ready: false, reason: 'DB_UNAVAILABLE' };
  const wdDate = String(workdayDate || cairoNow().date).slice(0, 10);
  const hasFormatCol = await db.prepare('SELECT format FROM creator_episodes LIMIT 1').first().then(() => true).catch(() => false);
  const shortFmtSql = hasFormatCol ? "AND COALESCE(format, 'short') = 'short'" : '';

  const [slotRowsRes, pendingShortsRow, uploadedShortsRow, activeLockRow] = await Promise.all([
    db.prepare(
      `SELECT idempotency_key, status FROM omega_idempotency_keys
        WHERE scope = 'studio_workday_release'
          AND channel_id = ?
          AND idempotency_key IN (?, ?)`
    ).bind(
      channelId,
      `studio-workday-release:${channelId}:${wdDate}:primary`,
      `studio-workday-release:${channelId}:${wdDate}:secondary`,
    ).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          ${shortFmtSql}
          AND publish_status IN (
            'ypp_approved_ready_to_render', 'remediated_ready_to_rerender',
            'rendered_artifact_ready', 'paused_quota_resume_pending',
            'rendering', 'qa_recheck_pending', 'qa_blocked_needs_fix'
          )
          AND COALESCE(TRIM(youtube_video_id), '') = ''`
    ).bind(channelId).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT COUNT(*) AS cnt FROM creator_episodes
        WHERE channel_id = ?
          ${shortFmtSql}
          AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
          AND COALESCE(TRIM(youtube_video_id), '') <> ''
          AND substr(created_at, 1, 10) = ?`
    ).bind(channelId, wdDate).first().catch(() => ({ cnt: 0 })),
    db.prepare(
      `SELECT idempotency_key FROM omega_idempotency_keys
        WHERE idempotency_key LIKE ? AND status = 'IN_PROGRESS' LIMIT 1`
    ).bind(`studio-active:${channelId}:%`).first().catch(() => null),
  ]);

  const slotStatus = {};
  for (const r of (slotRowsRes?.results || [])) {
    const suffix = String(r.idempotency_key || '').split(':').pop();
    if (suffix) slotStatus[suffix] = String(r.status || '');
  }
  const primaryStatus = slotStatus.primary || 'MISSING';
  const secondaryStatus = slotStatus.secondary || 'MISSING';
  const primaryTerminal = TERMINAL_SHORT_SLOT_STATUSES.has(primaryStatus);
  const secondaryTerminal = TERMINAL_SHORT_SLOT_STATUSES.has(secondaryStatus);
  const pendingShorts = Number(pendingShortsRow?.cnt || 0);
  const uploadedShortsToday = Number(uploadedShortsRow?.cnt || 0);
  const hasActiveStudioLock = Boolean(activeLockRow?.idempotency_key);

  const summary = {
    workday_date: wdDate,
    uploaded_shorts_today: uploadedShortsToday,
    pending_shorts: pendingShorts,
    primary_slot_status: primaryStatus,
    secondary_slot_status: secondaryStatus,
    active_studio_lock: hasActiveStudioLock,
  };

  if (hasActiveStudioLock) {
    return { ready: false, reason: 'ACTIVE_STUDIO_LOCK_FOR_SHORTS', ...summary };
  }
  if (pendingShorts > 0) {
    return { ready: false, reason: 'SHORTS_STILL_IN_RENDER_OR_QA_QUEUE', ...summary };
  }
  if (uploadedShortsToday >= 2) {
    return { ready: true, reason: 'DAILY_SHORTS_BOTH_UPLOADED', ...summary };
  }
  if (primaryTerminal && secondaryTerminal && uploadedShortsToday >= 1) {
    return { ready: true, reason: 'DAILY_SHORTS_TERMINAL_WITH_UPLOADED_OUTPUT', ...summary };
  }
  return { ready: false, reason: 'WAITING_FOR_DAILY_SHORTS_TO_FINISH', ...summary };
}

/**
 * Isolated 2-Stage Mini Long-Form Council with Independent Khalid (AGT-14) Binding Veto ($0.00):
 *   Stage 1A (Kareem AGT-01 + Marwan AGT-02 + Salma AGT-03): Proposes 3 distinct high-watch-hours
 *            documentary pitches (`5–10` min, `6–9` chapters) grounded in Long-Form `>4m` Outliers.
 *   Stage 1B (Khalid AGT-14 Independent Adversarial Critic): Fresh-context audit against unlimited
 *            channel archive + today's Shorts; vetoes stretched-Short/boring/repeated pitches and
 *            returns a binding `SELECT` or `REJECT_ALL` verdict.
 */
export async function runMiniLongformCouncil(env, {
  db,
  channelId = 'tamanina_space',
  chRow,
  lfPolicy,
  missionDirectiveAr,
  marwanLongformBrief = null,
  marwanShortBrief = null,
  salmaBrief = null,
  recentTitles = [],
  recentRepWindow = null,
  todaySiblings = [],
  priorNotes = [],
  engineMenuAr = '',
  fetchImpl = null,
} = {}) {
  const radarBlock = marwanLongformBrief?.brief_ar
    || marwanShortBrief?.brief_ar
    || 'لا توجد إشارات رادار حديثة — ابتكر 3 أفكار وثائقية أصلية عالية الفضول والاحتفاظ.';
  const siblingBlock = todaySiblings.length
    ? `شورتات اليوم (ممنوع التشابه مع عالمها أو فكرتها): ${todaySiblings.map((s) => `«${s.title_ar}»`).join(' | ')}`
    : 'لا يوجد شورتات مشابهة مقيدة.';
  const notesBlock = Array.isArray(priorNotes) && priorNotes.length
    ? `\nملاحظات سابقة ملزمة من خالد/المراجعة:\n- ${priorNotes.slice(-3).join('\n- ')}`
    : '';

  // Stage 1A — 3 Distinct High-Watch-Hours Documentary Pitches (Kareem + Marwan + Salma)
  const pitchPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت المجلس المصغّر للتخطيط الوثائقي لقناة «${chRow?.name || channelId}»: كريم المخرج التنفيذي (AGT-01) + مروان رادار الفيديوهات الطويلة (AGT-02) + سلمى عالمة الاحتفاظ وساعات المشاهدة (AGT-03).
${missionDirectiveAr}
${radarBlock}
${salmaBrief?.brief_ar || ''}
${engineMenuAr}
عناوين منشورة سابقاً (ممنوع تكرارها): ${recentTitles.slice(0, 15).join(' | ') || 'لا يوجد'}
${siblingBlock}${notesBlock}

المطلوب: اقتراح **3 أفكار وثائقية طويلة ومختلفة جذرياً عن بعضها** (كل فكرة مصممة لفيديو **${lfPolicy.target_minutes_min}–${lfPolicy.target_minutes_max} دقائق** من **${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول** لرفع ساعات المشاهدة و\`Suggested Videos\` على يوتيوب).
شروط إلزامية لكل فكرة:
1) **ممنوع تماماً «الشورت الممطوط» أو الوعظ الإنشائي الجاف:** كل فكرة لازم يكون فيها لغز حقيقي، أو رحلة تاريخية/جغرافية/علمية/إنسانية متعددة المراحل، أو سؤال عميق يتكشف فصل بعد فصل.
2) اختر بحرية تامة المحرك البصري الأنسب لكل فكرة من سجل المحركات الحرة أعلاه (سواء **«أثَر-أومني V3»** بمكوناته القابلة للتركيب: \`cinema_plate\` بـ 7 كاميرات و7 مؤثرات جوية + \`map_duel\` خرائط بمسارين متلاقيين + \`force_ratio\` مقارنات جزيئية للأرقام + \`symbols\` رموز مضيئة \`star|crescent|shield|drop\`، أو \`engine_d_hybrid\`، أو \`stock\` 4K، أو \`flux_ai_scenic\`، أو \`modern_parallax_canvas\`، أو أي محرك مضاف للقناة — **لا يوجد محرك إجباري**، كل شيء بقراركم الحر بشرط الحشمة التامة: صفر وجوه/رؤوس/حيوانات/موسيقى).
3) كل فكرة من الـ 3 تكون في **عالم مختلف تماماً** (مثلاً: واحدة سيرة/تاريخ بالخرائط، واحدة تفكر علمي/كوني أو نفسي عميق، واحدة قصة إنسانية/حضارية موثقة).

أرجع JSON صالح فقط:
{
  "pitches": [
    {
      "title_ar": "عنوان وثائقي فضولي عالي الـ CTR أقل من 68 حرف",
      "topic_ar": "شرح دقيق لموضوع الوثائقي وزاويته الأصلية",
      "hook_ar": "سؤال أو مشهد افتتاحي يخطف المشاهد في أول 10 ثوانٍ",
      "why_longform_not_stretched_short_ar": "لماذا تستحق الفكرة 6–9 دقائق فعلاً دون ملل أو مطّ؟",
      "chapter_outline_ar": ["الفصل 1: ...", "الفصل 2: ...", "الفصل 3: ...", "الفصل 4: ...", "الفصل 5: ...", "الفصل 6: ..."],
      "visual_angle_ar": "كيف نستغل محرك أثَر (خرائط 3D / عمق 2.5D / لوحات بصرية) لخدمة القصة؟",
      "recommended_engine": "engine_athar_cinema",
      "inspired_by_longform_signal": "معرّف الإشارة أو أصلية 100%",
      "estimated_watch_hours_appeal_ar": "لماذا سيكمل المشاهد حتى الدقيقة الأخيرة؟"
    }
  ]
}`;

  const pitchRes = await callGeminiCreator(env, pitchPrompt, {
    ...(fetchImpl ? { fetchImpl } : {}),
    db,
    channelId,
    employeeId: 'AGT-01',
    capability: 'longform_mini_council_pitch',
    checkpointOnDualFailure: false,
    temperature: 0.78,
    jsonMode: true,
    thinkingLevel: 'low',
    maxTokens: 3200,
    preferredModels: CREATIVE_WRITER_MODELS,
    forbidGroq: true,
  });

  const pitchParsed = extractJsonSafe(pitchRes?.text);
  const norm = normalizeMiniLongformPitches(pitchParsed);
  if (!pitchRes?.model || !norm.ok) {
    return {
      ok: false,
      approved: false,
      stage: 'pitch',
      code: pitchRes?.model ? norm.reason : 'MINI_COUNCIL_PITCH_LLM_FAILED',
      retryable: true,
      notes_ar: ['تعذر توليد 3 أفكار وثائقية متميزة من المجلس المصغّر.'],
    };
  }

  // Stage 1B — Independent Adversarial Critique & Binding Veto by Khalid (AGT-14)
  const historyForKhalid = await buildScalableHistoryForCritic(db, {
    channelId,
    proposedDecision: {
      today_primary_slot: { title_ar: norm.pitches[0]?.title_ar, topic_ar: norm.pitches[0]?.topic_ar },
      today_secondary_slot: { title_ar: norm.pitches[1]?.title_ar, topic_ar: norm.pitches[1]?.topic_ar },
    },
    fallbackRecentTitles: recentTitles,
  }).catch(() => ({ summary_ar: `آخر العناوين: ${recentTitles.slice(0, 15).join(' | ')}` }));

  const khalidCraft = getEmployeeCraftBrief('AGT-14', { maxChars: 420 })?.brief_ar || '';
  const khalidPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت خالد (AGT-14 — الناقد المستقل القاسي والمحايد في مجلس الفيديوهات الطويلة لقناة «${chRow?.name || channelId}»).
${khalidCraft}
مهمتك مستقلة تماماً عن الفريق الذي اقترح الأفكار — لا تجامل أبداً! تملك **حق الفيتو المُلزِم (\`REJECT_ALL\`)** إن كانت كل الأفكار ضعيفة أو مكررة أو «شورتات ممطوطة».

أرشيف القناة (للتحقق الصارم من عدم التكرار):
${historyForKhalid?.summary_ar || recentTitles.slice(0, 15).join(' | ')}
${siblingBlock}

الأفكار الوثائقية الـ ${norm.pitches.length} المقترحة للحلقة الطويلة (5–10 دقائق):
${JSON.stringify(norm.pitches, null, 2)}

قيّم كل فكرة بقسوة على 4 معايير لساعات المشاهدة:
1) هل هي وثائقي حقيقي متعدد المراحل أم مجرد «شورت ممطوط»؟ (\`is_stretched_short\`)
2) هل هي وعظ إنشائي ممل يغلق منه المشاهد بعد دقيقة؟ (\`is_preachy_or_boring\`)
3) هل هي أصلية 100% وبعيدة عن أرشيف القناة وشورتَي اليوم؟
4) هل قوس الفصول (6–9 فصول) والخرائط/المشاهد البصرية ترفع متوسط مدة المشاهدة (AVD) والـ CTR فعلاً؟

أرجع JSON صالح فقط:
{
  "verdict": "SELECT | REJECT_ALL",
  "winning_index": 0,
  "winning_score": 88,
  "summary_ar": "قرار خالد التحريري الحاسم وسبب اختيار الفكرة الفائزة أو رفض الجميع",
  "pitch_audits": [
    {"pitch_index": 0, "score": 88, "decision": "SELECT | VETO", "is_stretched_short": false, "is_preachy_or_boring": false, "critique_ar": "نقد صريح للفكرة"}
  ],
  "vetoed_reasons_ar": ["سبب استبعاد الأفكار المرفوضة"],
  "required_structural_fixes_ar": ["تعديلات بنائية إلزامية لنور ومالك قبل كتابة الفصول"]
}`;

  const khalidRes = await callGeminiCreator(env, khalidPrompt, {
    ...(fetchImpl ? { fetchImpl } : {}),
    db,
    channelId,
    employeeId: 'AGT-14',
    capability: 'longform_mini_council_khalid_veto',
    checkpointOnDualFailure: false,
    temperature: 0.25,
    jsonMode: true,
    thinkingLevel: 'low',
    maxTokens: 2048,
    preferredModels: CREATIVE_WRITER_MODELS,
    forbidGroq: true,
  });

  const khalidParsed = extractJsonSafe(khalidRes?.text);
  if (!khalidRes?.model || !khalidParsed) {
    return {
      ok: false,
      approved: false,
      stage: 'khalid_critique',
      code: 'KHALID_CRITIQUE_LLM_FAILED',
      retryable: true,
      pitches: norm.pitches,
      notes_ar: ['تعذر استلام حكم خالد (AGT-14) المستقل بسبب عطل مزود مؤقت.'],
    };
  }

  const adjudicated = adjudicateMiniLongformCouncilSelection(norm.pitches, khalidParsed, {
    recentRepWindow,
    todaySiblings,
  });

  return {
    ok: true,
    ...adjudicated,
    pitches_considered: norm.pitches,
    pitch_model: pitchRes.model,
    khalid_model: khalidRes.model,
    longform_signal_ids: marwanLongformBrief?.signal_ids || [],
  };
}

export async function releaseDailyLongformEpisode(rawEnv, {
  channelId = 'tamanina_space',
  workdayDate = null,
  fetchImpl = null,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db) return { ok: false, status: 'DB_UNAVAILABLE', retryable: false };
  if (!isProduction(env)) {
    return { ok: false, skipped: true, status: 'STUDIO_RELEASE_REQUIRES_PRODUCTION' };
  }
  await ensureCreatorTables(db);
  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (!chRow || Number(chRow.auto_pilot_enabled) !== 1) {
    return { ...productionChannelPaused() };
  }

  const lfPolicy = resolveChannelLongformPolicy(channelId, chRow);
  if (!lfPolicy.enabled) {
    return { ok: true, skipped: true, status: 'LONGFORM_DISABLED_FOR_CHANNEL', channel_id: channelId };
  }

  const actState = await getOmegaActivationState(db, env, { readOnly: true });
  const standingAuth = String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').trim().toLowerCase() === 'true';
  if (actState.operating_mode !== 'LIVE_ADAPTIVE' || actState.kill_switch_active || !standingAuth) {
    return { ok: false, skipped: true, status: 'LIVE_ADAPTIVE_OR_STANDING_AUTH_INACTIVE' };
  }

  const wdDate = String(workdayDate || cairoNow().date).slice(0, 10);
  const releaseKey = `studio-longform-release:${channelId}:${wdDate}:daily`;
  const existingClaim = await db.prepare(
    `SELECT status, response_json, updated_at FROM omega_idempotency_keys WHERE idempotency_key = ? AND scope = 'studio_longform_release' LIMIT 1`
  ).bind(releaseKey).first().catch(() => null);

  const prior = extractJsonSafe(existingClaim?.response_json) || {};
  if (existingClaim?.status === 'COMPLETED' && prior.episode_id) {
    return {
      ok: true,
      already_released: true,
      slot: 'longform_daily',
      episode_id: prior.episode_id,
      title_ar: prior.title_ar || '',
    };
  }
  if (existingClaim?.status === 'COMPLETED_REJECTED') {
    return { ok: false, skipped: true, status: 'LONGFORM_SLOT_REJECTED', error: prior.error || null };
  }

  // Strict Shorts-First Barrier: NEVER claim, call LLMs, or consume quota until today's Shorts are completely finished!
  const shortsGate = await checkDailyShortsCompletedGate(db, channelId, wdDate);
  if (!shortsGate.ready) {
    return {
      ok: true,
      skipped: true,
      status: 'WAITING_FOR_DAILY_SHORTS_TO_FINISH',
      shorts_gate: shortsGate,
    };
  }
  if (Number(prior.retryAt || 0) > Date.now()) {
    return { ok: true, skipped: true, status: 'LONGFORM_BACKOFF_WAIT', retry_at: prior.retryAt };
  }
  const prevAttempts = Number(prior.attempts || 0);
  const prevRevisions = Number(prior.revision_attempts || 0);
  if (prevRevisions >= MAX_REVISIONS || prevAttempts >= PERSISTENT_TRANSIENT_MAX_ATTEMPTS) {
    return { ok: false, skipped: true, status: 'LONGFORM_ATTEMPTS_EXHAUSTED', attempts: prevAttempts };
  }

  const corr = createCorrelationId('OMG-LF');
  const nowIso = new Date().toISOString();
  const claimRes = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'studio_longform_release', ?, ?, 'IN_PROGRESS', ?, ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id,
       status = 'IN_PROGRESS',
       updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'RETRYABLE_ERROR', 'RETRYABLE_TIMEOUT', 'ABANDONED_STALE_LOCK')
        OR (omega_idempotency_keys.status = 'IN_PROGRESS' AND datetime(omega_idempotency_keys.updated_at) <= datetime('now', '-15 minutes'))`
  ).bind(
    releaseKey,
    channelId,
    corr,
    JSON.stringify({ ...prior, slot: 'longform_daily', attempts: prevAttempts + 1 }),
    nowIso,
    nowIso,
  ).run().catch(() => null);

  if (claimRes?.success !== true || Number(claimRes?.meta?.changes) !== 1) {
    return { ok: true, skipped: true, status: 'LONGFORM_CLAIM_IN_PROGRESS' };
  }

  const deferLongform = async (reasonCode, { isContentRevision = false, extraNote = '', statePatch = {} } = {}) => {
    const nextRev = isContentRevision ? (prevRevisions + 1) : prevRevisions;
    const nextAtt = prevAttempts + 1;
    const terminal = nextRev >= MAX_REVISIONS || nextAtt >= PERSISTENT_TRANSIENT_MAX_ATTEMPTS;
    const payload = {
      slot: 'longform_daily',
      attempts: nextAtt,
      revision_attempts: nextRev,
      code: reasonCode,
      ...(prior.mini_council ? { mini_council: prior.mini_council } : {}),
      ...(prior.draft_checkpoint ? { draft_checkpoint: prior.draft_checkpoint } : {}),
      ...statePatch,
      notes: [...new Set([...(Array.isArray(prior.notes) ? prior.notes.slice(-4) : []), extraNote].filter(Boolean))],
      retryAt: Date.now() + (isContentRevision ? 60000 : 240000),
      ...(terminal ? { error: { terminal: true, code: reasonCode } } : {}),
    };
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND correlation_id = ?`
    ).bind(terminal ? 'COMPLETED_REJECTED' : 'RETRYABLE_ERROR', JSON.stringify(payload), new Date().toISOString(), releaseKey, corr).run();
    return { ok: false, retryable: !terminal, slot: 'longform_daily', status: reasonCode, attempts: nextAtt, revision_attempts: nextRev };
  };

  try {
    // Step 0 — Ensure fresh Marwan Long-Form (>4m) Outlier Radar (isolated 1/day, $0.00, fail-open <=14s)
    let marwanLongformBrief = await loadLatestMarwanLongformBrief(db, { channelId, limit: 2, maxChars: 1150 }).catch(() => null);
    const lfBriefDate = String(marwanLongformBrief?.latest_scout_date || '');
    const lfBriefFresh = lfBriefDate && lfBriefDate >= new Date(Date.parse(`${wdDate}T00:00:00Z`) - 2 * 86400 * 1000).toISOString().slice(0, 10);
    if (!lfBriefFresh) {
      let scoutTimer = null;
      await Promise.race([
        runDailyLongformCompetitorScout(db, env, { channelId, date: wdDate, fetchImpl: fetchImpl || fetch, maxWatchCount: 2 }).catch(() => null),
        new Promise((resolve) => { scoutTimer = setTimeout(() => resolve(null), 14000); }),
      ]).finally(() => { if (scoutTimer) clearTimeout(scoutTimer); });
      marwanLongformBrief = await loadLatestMarwanLongformBrief(db, { channelId, limit: 2, maxChars: 1150 }).catch(() => marwanLongformBrief);
    }

    const [recentRepWindow, recentEpsRes, todayEpsRes, occupiedSlotsRes, marwanBrief, salmaBrief] = await Promise.all([
      loadRecent14DayTopicsAndVerses(db, channelId),
      db.prepare(`SELECT title_ar, script_json FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15`).bind(channelId).all().catch(() => ({ results: [] })),
      db.prepare(`SELECT id, title_ar, hook_ar, script_json FROM creator_episodes WHERE channel_id = ? AND substr(created_at, 1, 10) = ?`).bind(channelId, wdDate).all().catch(() => ({ results: [] })),
      db.prepare(
        `SELECT json_extract(script_json, '$.scheduled_publish_at') AS sched_utc
           FROM creator_episodes
          WHERE channel_id = ?
            AND publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready', 'youtube_upload_scheduled')
            AND json_valid(script_json)`
      ).bind(channelId).all().catch(() => ({ results: [] })),
      loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 960 }).catch(() => null),
      loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 500 }).catch(() => null),
    ]);

    const recentTitles = (recentEpsRes?.results || []).map((r) => r.title_ar).filter(Boolean);
    const todaySiblings = (todayEpsRes?.results || []).map((r) => {
      const sc = extractJsonSafe(r.script_json) || {};
      return { title_ar: r.title_ar, topic_ar: sc.topic_ar || r.title_ar, hook_ar: r.hook_ar || '', script: sc };
    });

    const missionContract = parseChannelMissionContract(chRow);
    const missionDirectiveAr = buildChannelMissionDirective(missionContract);
    const activeRadarBrief = marwanLongformBrief || marwanBrief;
    const unifiedContract = buildUnifiedVisualVoiceContractDirective({
      marwanBrief: activeRadarBrief,
      salmaBriefAr: salmaBrief?.brief_ar || '',
      recentStyleRows: recentEpsRes?.results || [],
      channelId,
      format: 'long',
      channelBible: chRow,
    });

    // Step 1 — Mini Long-Form Council (3 Documentary Pitches + Independent Khalid AGT-14 Binding Veto, Checkpointed in D1!)
    let miniCouncil = (prior.mini_council?.approved && prior.mini_council?.winning_pitch?.title_ar)
      ? prior.mini_council
      : null;

    if (!miniCouncil) {
      const mcRes = await runMiniLongformCouncil(env, {
        db,
        channelId,
        chRow,
        lfPolicy,
        missionDirectiveAr,
        marwanLongformBrief,
        marwanShortBrief: marwanBrief,
        salmaBrief,
        recentTitles,
        recentRepWindow,
        todaySiblings,
        priorNotes: prior.notes || [],
        engineMenuAr: unifiedContract.directive_ar,
        fetchImpl,
      });
      if (!mcRes.approved) {
        const isVetoRevision = ['KHALID_LONGFORM_VETO_ALL', 'KHALID_OR_DETERMINISTIC_ALL_REJECTED', 'INSUFFICIENT_DISTINCT_DOCUMENTARY_PITCHES'].includes(mcRes.code);
        return await deferLongform(mcRes.code || 'MINI_COUNCIL_FAILED', {
          isContentRevision: isVetoRevision,
          extraNote: (mcRes.notes_ar || []).join(' | '),
          statePatch: { mini_council: null },
        });
      }
      miniCouncil = {
        approved: true,
        code: mcRes.code,
        winning_index: mcRes.winning_index,
        winning_score: mcRes.winning_score,
        promoted_alternate: Boolean(mcRes.promoted_alternate),
        winning_pitch: mcRes.winning_pitch,
        khalid_summary_ar: mcRes.khalid_summary_ar,
        required_structural_fixes_ar: mcRes.required_structural_fixes_ar || [],
        vetoed_reasons_ar: mcRes.vetoed_reasons_ar || [],
        pitches_count: (mcRes.pitches_considered || []).length,
        pitch_model: mcRes.pitch_model,
        khalid_model: mcRes.khalid_model,
        longform_signal_ids: mcRes.longform_signal_ids || [],
      };
      // Persist checkpoint immediately so transient Stage 2/3 errors resume straight from Khalid's winning pitch!
      await db.prepare(
        `UPDATE omega_idempotency_keys SET response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(
        JSON.stringify({ ...prior, slot: 'longform_daily', attempts: prevAttempts + 1, mini_council: miniCouncil }),
        new Date().toISOString(),
        releaseKey,
        corr,
      ).run().catch(() => {});
    }

    const winningPitch = miniCouncil.winning_pitch;
    let seoTimer = null;
    const liveSeo = await Promise.race([
      researchLiveTagsAndHashtags(env, {
        topicAr: winningPitch?.topic_ar || winningPitch?.title_ar || 'قصص السيرة والتأمل الإيماني',
        channel: chRow,
        dialect: missionContract.dialect || 'egyptian',
        format: 'long',
        skipAiSeo: true,
      }).catch(() => null),
      new Promise((resolve) => { seoTimer = setTimeout(() => resolve(null), 3500); }),
    ]).finally(() => { if (seoTimer) clearTimeout(seoTimer); });
    const compHashtags = filterTopicalCompetitorHashtags(
      [
        ...(Array.isArray(liveSeo?.competitor_hashtags) ? liveSeo.competitor_hashtags : []),
        ...(Array.isArray(marwanLongformBrief?.seo_digest?.competitor_hashtags) ? marwanLongformBrief.seo_digest.competitor_hashtags : []),
        ...(Array.isArray(marwanBrief?.seo_digest?.competitor_hashtags) ? marwanBrief.seo_digest.competitor_hashtags : []),
      ],
      {
        channelTitles: [
          ...(marwanLongformBrief?.items || []).map((it) => it.channel_title),
          ...(marwanBrief?.items || []).map((it) => it.channel_title),
        ].filter(Boolean),
        ownChannelName: chRow.name || '',
      },
    ).slice(0, 6);

    const priorNotesBlock = Array.isArray(prior.notes) && prior.notes.length
      ? `\nملاحظات مراجعة إلزامية من المحاولة السابقة (عالجها بدقة):\n- ${prior.notes.slice(-3).join('\n- ')}`
      : '';
    const siblingBlock = todaySiblings.length
      ? `\nحلقات الشورتس المسجّلة اليوم (ممنوع تماماً تكرار موضوعها أو عالمها أو أداة الهوك فيها): ${todaySiblings.map((s) => `«${s.title_ar}»`).join(' | ')}`
      : '';
    const miniCouncilMandateBlock = [
      '=== قرار المجلس المصغّر المُلزِم (كريم + مروان + سلمى + اعتماد خالد AGT-14) ===',
      `• العنوان الفائز المعتمد: «${winningPitch.title_ar}» (درجة خالد: ${miniCouncil.winning_score}/100)`,
      `• الموضوع والزاوية الوثائقية: ${winningPitch.topic_ar}`,
      `• الافتتاحية المخططة (Hook): ${winningPitch.hook_ar}`,
      `• هيكل الفصول المقترح (${(winningPitch.chapter_outline_ar || []).length} فصول): ${(winningPitch.chapter_outline_ar || []).join(' ← ')}`,
      winningPitch.visual_angle_ar ? `• الرؤية البصرية للمحرك (${winningPitch.recommended_engine || lfPolicy.preferred_engine}): ${winningPitch.visual_angle_ar}` : '',
      miniCouncil.khalid_summary_ar ? `• حكم خالد (AGT-14): ${miniCouncil.khalid_summary_ar}` : '',
      (miniCouncil.required_structural_fixes_ar || []).length
        ? `• تعديلات خالد الإلزامية في الكتابة والإخراج:\n  - ${miniCouncil.required_structural_fixes_ar.join('\n  - ')}`
        : '',
    ].filter(Boolean).join('\n');

    let finalEp = null;
    let seoFinal = null;
    let ypp = null;
    let totalWords = 0;
    let genModelUsed = '';

    // Resume directly at Stage 3 (Hajar AGT-07 review) if a verified Stage 2 draft checkpoint already exists!
    if (prior.draft_checkpoint?.finalEp?.script?.scenes?.length >= 5 && prior.draft_checkpoint?.seoFinal && prior.draft_checkpoint?.ypp) {
      finalEp = prior.draft_checkpoint.finalEp;
      seoFinal = prior.draft_checkpoint.seoFinal;
      ypp = prior.draft_checkpoint.ypp;
      totalWords = Number(prior.draft_checkpoint.totalWords || 0);
      genModelUsed = String(prior.draft_checkpoint.genModelUsed || 'checkpoint_resumed');
    } else {
      const prompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت الفريق الإبداعي المتكامل لقناة «${chRow.name}» (${chRow.handle}): نور الكاتبة (AGT-04) + يارا المصممة (AGT-05) + فارس مخرج الصوت (AGT-06) + مالك المخرج السينمائي (AGT-15) + آدم خبير الـ SEO (AGT-08).
${missionDirectiveAr}
${miniCouncilMandateBlock}
${marwanLongformBrief?.brief_ar || marwanBrief?.brief_ar || ''}
${salmaBrief?.brief_ar || ''}
${compHashtags.length ? `هاشتاجات موضوعية من منافسين صاعدين للاستلهام الموضوعي (بدون نسخ أسماء قنوات وبدون #shorts): ${compHashtags.join(' ')}` : ''}
${unifiedContract.directive_ar}
${getEmployeeCraftBrief('AGT-04', { maxChars: 300 })?.brief_ar || ''}
عناوين سابقة ممنوع تكرارها: ${recentTitles.slice(0, 12).join(' | ') || 'لا يوجد'}${siblingBlock}${priorNotesBlock}

المطلوب: تنفيذ وكتابة **الحلقة الوثائقية الطويلة المعتمدة أعلاه من المجلس المصغّر وخالد (format: "long"، أبعاد 16:9 أفقية 1920x1080، مدتها ${lfPolicy.target_minutes_min} إلى ${lfPolicy.target_minutes_max} دقائق)** بالمحرك البصري الحر الذي يختاره المخرج مالك (AGT-15) ويارا (AGT-05) من سجل المحركات (سواء \`engine_athar_cinema\` بمكونات Omni V3 القابلة للتركيب، أو \`engine_d_hybrid\`، أو \`stock\`، أو \`flux_ai_scenic\`، أو \`modern_parallax_canvas\`، أو المزج بينها بحرية فصل بفصل — بدون أي فرض ثابت).
قواعد الهندسة الوثائقية للحلقة الطويلة (5–10 دقائق بصفر تكلفة):
1) التزم بفكرة وقوس الفصول المعتمد من خالد، وقسّم الحلقة إلى **${lfPolicy.chapters_min} إلى ${lfPolicy.chapters_max} فصول سردية عميقة (\`scenes\`)**؛ كل فصل يمثّل دقيقة تقريباً (**90 إلى 155 كلمة عربية غنية ومشوّقة في \`voiceover\`**، بإجمالي **620 إلى 1150 كلمة للحلقة كاملة** لتحقيق مدة 5–10 دقائق حقيقية!).
2) لكل فصل ضع \`"chapter_title_ar"\` جذاب (2–5 كلمات لبناء فصول يوتيوب \`00:00\` تلقائياً)، و\`"sub_shots"\` مكونة من **2 إلى 3 لقطات بصرية متتابعة** فوق صوت الفصل، بحيث تتغير اللوحة البصرية وحركة الكاميرا كل 18–25 ثانية. وعند اختيار محرك **«أثَر-أومني V3»** لأي لقطة، حرّكها بالكامل بتوجيهك بدون أي شيء ثابت:
   - \`"shot_type": "cinema_plate"\` مع \`"cam"\` (\`push|pull|pan_left|pan_right|tilt_up|tilt_down|orbit\`) + \`"fx"\` (\`none|rays|lanterns|stars|embers|rain|descent|sea_caustics\`) + \`"light_x"\`/\`"light_y"\` + \`"flux_prompt_en"\` (وصف سينمائي عريض 16:9 بالإنجليزية للأشياء/المعمار/الطبيعة/الأيادي المحتشمة بدون وجوه أو رؤوس أو حيوانات).
   - أو \`"shot_type": "map_duel"\` (خريطة 3D لمسارين متلاقيين مع \`"map": {"point_a":[x,y],"point_b":[x,y],"meet":[x,y],"label_a":"...","label_b":"...","label_meet":"...","label_dir":"...","compass_deg":...}\`) أو \`"athar_fx": "relief_map_turn|relief_map_route"\` مع \`"map_waypoints"\`.
   - أو \`"shot_type": "force_ratio"\` لمقارنة أي رقمين إحصائيين/تاريخيين (\`"force_ratio": {"left_count":...,"right_count":...,"left_label":"...","right_label":"..."}\`).
   - أو \`"shot_type": "symbols"\` مع \`"shape": "star|crescent|shield|drop"\` و\`"symbol_count": 1..12\`.
   - وضع لكل لقطة \`"line_ar"\` (تمهيد قصير ≤7 كلمات) و\`"hero_ar"\` (عبارة ذهبية مركزة ≤5 كلمات) و\`"hero_style": "default|quran"\`.
3) التزم بضوابط الشرع: صفر موسيقى (\`music_allowed: false\`)، صفر أحاديث ضعيفة أو غير موثقة، وفي \`REFLECTION_ONLY\` اترك \`surah_ayah_ref: null\` بدون كتابة آيات في \`voiceover\` (أو في \`AYAH_ANCHORED\` اجعل فصل الآية \`is_quran_recitation: true, voiceover: "", reciter_edition: "ar.alafasy"\` برقم \`سورة:آية\` دقيق).
4) غلاف يوتيوب عريض 16:9 (\`1280x720\`) عالي الـ CTR في \`thumbnail_flux_prompt_en\` + \`thumbnail_hook_ar\` (2–4 كلمات خاطفة) + هاشتاجات بحثية قوية **بدون \`#shorts\`**.

أرجع JSON صالح فقط:
{
  "format": "long",
  "dialect": "egyptian | fusha",
  "topic_ar": "${winningPitch.topic_ar.replace(/"/g, '')}",
  "release_decision": "APPROVE",
  "title_ar": "عنوان وثائقي عميق عالي الـ CTR أقل من 68 حرف",
  "hook_ar": "افتتاحية تخطف المشاهد في أول 5 ثوانٍ",
  "description_ar": "وصف وثائقي غني مع إفصاح صريح لو القصة تمثيلية رمزية",
  "pinned_comment_ar": "سؤال عميق للنقاش في التعليقات مع الصلاة على النبي ﷺ",
  "seo": {
    "youtube_tags": ["10 إلى 14 كلمة بحثية دقيقة مرتبطة بموضوع الحلقة"],
    "youtube_hashtags": ["#وسم_بحث_1", "#وسم_بحث_2", "#مساحة_طمأنينة"]
  },
  "sharia_review": {"passed": true, "notes_ar": "مراجعة المصادر والضوابط الشرعية"},
  "script": {
    "production_engine": "${winningPitch.recommended_engine || lfPolicy.preferred_engine}",
    "series_brand_ar": "اسم السلسلة الوثائقية (≤24 حرف)",
    "dialect": "egyptian | fusha",
    "voice_name": "صوت مختار بحرية من أصوات Gemini الـ 30 (مثل Orus أو Charon أو Enceladus)",
    "voice_acting_style_en": "وصف إنجليزي دقيق لأداء الراوي الوثائقي",
    "font_family": "Amiri | Alexandria | Cairo | Readex Pro",
    "palette": {"bg": "#0B1622", "accent": "#D9A45B", "text": "#F7F3E8"},
    "thumbnail_style": "editorial_poster | curiosity_spotlight | modern_minimal_clean | asymmetric_editorial",
    "thumbnail_hook_ar": "2 إلى 4 كلمات للغلاف 16:9",
    "thumbnail_flux_prompt_en": "16:9 widescreen cinematic documentary cover poster in English (no faces/heads/animals, clean negative space, no text)",
    "recommended_publish_time_cairo": "${lfPolicy.preferred_publish_time_cairo}",
    "verse_mode": "REFLECTION_ONLY",
    "surah_ayah_ref": null,
    "music_allowed": false,
    "illustrations_allowed": false,
    "scenes": [
      {
        "scene_role": "chapter_1_hook",
        "chapter_title_ar": "عنوان الفصل الأول",
        "visual_source": "athar_cinema",
        "custom_engine_id": "athar_cinema",
        "voice_name": "Orus",
        "locked_voice": "Orus",
        "voice_acting_style_en": "Calm, gripping documentary opening with measured pauses",
        "on_screen_title_ar": "عنوان الفصل الأول",
        "on_screen_subtitle_ar": "مطابق للنص المنطوق",
        "voiceover": "نص سردي غني من 95 إلى 150 كلمة لهذا الفصل...",
        "sub_shots": [
          {"athar_fx": "celestial_night", "line_ar": "تمهيد قصير", "hero_ar": "عبارة محورية", "flux_prompt_en": "..."},
          {"athar_fx": "god_rays", "line_ar": "تطور الفكرة", "hero_ar": "ذروة الفصل", "flux_prompt_en": "..."}
        ]
      }
    ]
  }
}`;

      const genRes = await callGeminiCreator(env, prompt, {
        ...(fetchImpl ? { fetchImpl } : {}),
        db,
        channelId,
        employeeId: 'AGT-04',
        capability: 'production_workday_episode_release',
        checkpointOnDualFailure: false,
        temperature: 0.72,
        jsonMode: true,
        thinkingLevel: 'low',
        maxTokens: 8192,
        preferredModels: CREATIVE_WRITER_MODELS,
        forbidGroq: true,
      });

      const draft = extractJsonSafe(genRes?.text);
      if (!genRes?.model || !draft?.title_ar || !Array.isArray(draft?.script?.scenes)) {
        return await deferLongform('LLM_CALL_FAILED', { statePatch: { mini_council: miniCouncil } });
      }
      genModelUsed = genRes.model;
      draft.format = 'long';

      const scenes = draft.script.scenes;
      totalWords = scenes.reduce((acc, s) => acc + (s?.is_quran_recitation ? 35 : countArabicWords(s?.voiceover || '')), 0);
      if (scenes.length < 5 || totalWords < 420) {
        return await deferLongform('LONGFORM_SCRIPT_TOO_SHORT', {
          isContentRevision: true,
          extraNote: `النص الحالي قصير جداً (${scenes.length} فصول، ${totalWords} كلمة فقط) — يجب أن يكون ${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول بإجمالي 620–1150 كلمة لتحقيق فيديو وثائقي 5–10 دقائق.`,
          statePatch: { mini_council: miniCouncil, draft_checkpoint: null },
        });
      }

      const blob = `${draft.title_ar} ${draft.hook_ar || ''} ${draft.description_ar || ''} ${JSON.stringify(scenes)}`;
      if (detectCrossChannelContamination(channelId, blob)?.contaminated) {
        return await deferLongform('CROSS_CHANNEL_CONTAMINATION_BLOCKED', {
          isContentRevision: true,
          extraNote: 'أزل أي إشارة أو كلمة تخص قناة أخرى.',
          statePatch: { mini_council: miniCouncil, draft_checkpoint: null },
        });
      }
      const modesty = detectReligiousModestyViolation(draft, { channelId });
      if (modesty?.blocked) {
        return await deferLongform('POLICY_RELIGIOUS_MODESTY_GUARD', {
          isContentRevision: true,
          extraNote: 'التزم بضابط الحشمة الشرعية الكامل في كل الأوصاف البصرية.',
          statePatch: { mini_council: miniCouncil, draft_checkpoint: null },
        });
      }
      const checked = await validateDraft(channelId, draft, parseValidSurahAyahRef);
      if (checked.error) {
        return await deferLongform(checked.error, {
          isContentRevision: true,
          extraNote: `اضبط ضابط الآيات بدقة (${checked.error}): إما REFLECTION_ONLY بدون أي آية، أو AYAH_ANCHORED بتلاوة بشرية معتمدة.`,
          statePatch: { mini_council: miniCouncil, draft_checkpoint: null },
        });
      }

      const selectedTopic = String(draft.topic_ar || winningPitch.topic_ar || draft.title_ar).trim();
      const repCheck = detect14DayMeetingRepetition(
        { today_primary_slot: { surah_ayah_ref: checked.ref, title_ar: draft.title_ar, topic_ar: selectedTopic } },
        recentRepWindow,
      );
      const siblingCollision = todaySiblings.find((sib) =>
        detectSameDaySiblingWorldCollision({ title_ar: draft.title_ar, topic_ar: selectedTopic, hook_ar: draft.hook_ar, script: draft.script }, sib).collided
      );
      if (repCheck.repeated || siblingCollision) {
        return await deferLongform('ANTI_REPETITION_BLOCKED', {
          isContentRevision: true,
          extraNote: siblingCollision
            ? `الفكرة تتشابه مع حلقة شورت اليوم («${siblingCollision.title_ar}») — ابتكر موضوعاً وعالماً وثائقياً مختلفاً تماماً.`
            : `تجنب تكرار مواضيع/آيات آخر 14 يوماً (${(repCheck.reasons || []).join(', ')}).`,
          statePatch: { mini_council: null, draft_checkpoint: null },
        });
      }

      const seoRaw = extractAgt08SeoPackage([], {
        channelId,
        channelName: chRow.name || 'مساحة طمأنينة',
        titleAr: draft.title_ar,
        topicAr: selectedTopic,
        descriptionAr: draft.description_ar,
        pTamSeo: {
          ...(draft.seo || {}),
          youtube_tags: [
            ...(Array.isArray(draft.seo?.youtube_tags) ? draft.seo.youtube_tags : []),
            ...(Array.isArray(liveSeo?.youtube_tags) ? liveSeo.youtube_tags.slice(0, 8) : []),
          ],
        },
        finalAyahRef: checked.ref,
      });
      const longHashtags = (seoRaw.youtube_hashtags || []).filter((h) => h.toLowerCase() !== '#shorts').slice(0, 4);
      seoFinal = { ...seoRaw, youtube_hashtags: longHashtags };
      const cleanDesc = sanitizeEpisodeDescriptionWithHashtags(draft.description_ar || draft.title_ar, seoFinal);
      const normPal = normalizeEpisodePalette(draft.script?.palette);
      const occupiedUtcSlots = (occupiedSlotsRes?.results || []).map((r) => String(r?.sched_utc || '').trim()).filter(Boolean);
      const pubSchedule = resolveCollisionFreePublishSchedule({
        preferredHhmm: draft.script?.recommended_publish_time_cairo || lfPolicy.preferred_publish_time_cairo,
        baseDateCairo: wdDate,
        occupiedUtcSlots,
        slot: 'secondary',
      });

      finalEp = {
        format: 'long',
        title_ar: String(draft.title_ar).trim().slice(0, 92),
        hook_ar: String(draft.hook_ar || draft.title_ar).trim(),
        description_ar: cleanDesc,
        pinned_comment_ar: String(draft.pinned_comment_ar || 'شاركنا رأيك في التعليقات، وصلِّ على النبي ﷺ 🤍').trim(),
        script: {
          ...draft.script,
          ...(Object.keys(normPal).length ? { palette: normPal } : {}),
          topic_ar: selectedTopic,
          production_engine: draft.script.production_engine || winningPitch.recommended_engine || lfPolicy.preferred_engine,
          visual_engine: draft.script.visual_engine || draft.script.production_engine || winningPitch.recommended_engine || lfPolicy.preferred_engine,
          pinned_comment_ar: String(draft.pinned_comment_ar || 'شاركنا رأيك في التعليقات، وصلِّ على النبي ﷺ 🤍').trim(),
          scheduled_publish_at: pubSchedule?.scheduled_publish_at_utc || null,
          scheduled_publish_at_cairo: pubSchedule?.scheduled_publish_at_cairo || null,
          music_allowed: false,
          illustrations_allowed: false,
          use_lip_sync: false,
          requires_gpu: false,
          verse_mode: checked.mode,
          surah_ayah_ref: checked.ref,
        },
      };

      ypp = runYppMonetizationAudit({
        channel: chRow,
        episode: { ...finalEp, seo: seoFinal },
        recentTitles,
      });
      if (!ypp.can_auto_publish) {
        finalEp = await selfHealEpisodeForYpp(env, {
          ...(fetchImpl ? { fetchImpl } : {}),
          channel: chRow,
          episodeData: finalEp,
          format: 'long',
          seo: seoFinal,
          recentTitles,
          yppReport: ypp,
        });
        ypp = runYppMonetizationAudit({ channel: chRow, episode: { ...finalEp, seo: seoFinal }, recentTitles });
      }
      if (!ypp.can_auto_publish) {
        return await deferLongform('YPP_GATE_REVISION_REQUIRED', {
          isContentRevision: true,
          extraNote: 'تأكد من أصالة العنوان والوصف وخلوهما من أي عبارات مضللة لسياسات YPP.',
          statePatch: { mini_council: miniCouncil, draft_checkpoint: null },
        });
      }

      // Checkpoint verified Stage 2 draft before Hajar review so transient 503s resume straight at review!
      await db.prepare(
        `UPDATE omega_idempotency_keys SET response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(
        JSON.stringify({
          ...prior,
          slot: 'longform_daily',
          attempts: prevAttempts + 1,
          mini_council: miniCouncil,
          draft_checkpoint: { finalEp, seoFinal, ypp, totalWords, genModelUsed },
        }),
        new Date().toISOString(),
        releaseKey,
        corr,
      ).run().catch(() => {});
    }

    const hajarReview = await reviewStudioDraft(env, db, channelId, finalEp, [], fetchImpl).catch(() => null);
    if (!hajarReview || hajarReview.error || hajarReview.receipt?.decision !== 'APPROVE') {
      const items = Array.isArray(hajarReview?.notes) && hajarReview.notes.length
        ? hajarReview.notes.slice(-3).join(' | ')
        : 'مراجعة مطلوبة';
      const isDeferred = Boolean(hajarReview?.unknown || hajarReview?.error === 'AGT07_REVIEW_UNVERIFIED');
      return await deferLongform(isDeferred ? 'REVIEW_DEFERRED' : (hajarReview?.error || 'AGT07_REVISION_REQUIRED'), {
        isContentRevision: !isDeferred,
        extraNote: items,
        statePatch: {
          mini_council: miniCouncil,
          draft_checkpoint: isDeferred ? { finalEp, seoFinal, ypp, totalWords, genModelUsed } : null,
        },
      });
    }

    const reviewedSha = await computeEpisodeMaterialDigest(finalEp);
    finalEp.script.workday_provenance = {
      slot: 'longform_daily',
      workday_date: wdDate,
      generation_model: genModelUsed,
      reviewed_episode_sha256: reviewedSha,
      mini_council_provenance: {
        pitches_considered_count: miniCouncil.pitches_count,
        winning_index: miniCouncil.winning_index,
        khalid_score: miniCouncil.winning_score,
        khalid_summary_ar: miniCouncil.khalid_summary_ar,
        vetoed_reasons_ar: miniCouncil.vetoed_reasons_ar || [],
        pitch_model: miniCouncil.pitch_model,
        khalid_model: miniCouncil.khalid_model,
        longform_signal_ids: miniCouncil.longform_signal_ids || [],
      },
      agt07_review: {
        decision: 'APPROVE',
        notes_ar: hajarReview.receipt?.notes_ar || 'معتمدة شرعياً وفنياً للحلقة الوثائقية الطويلة.',
        model: hajarReview.receipt?.model || genModelUsed,
        response_id: hajarReview.raw?.response_id || hajarReview.receipt?.trace_id || 'agt07-lf',
      },
    };

    const epId = uid('EP');
    const doneSummary = {
      slot: 'longform_daily',
      format: 'long',
      episode_id: epId,
      title_ar: finalEp.title_ar,
      chapters_count: finalEp.script.scenes.length,
      total_words: totalWords,
      publish_status: 'ypp_approved_ready_to_render',
      ypp_score: ypp.score,
      generation_model: genModelUsed,
      khalid_score: miniCouncil.winning_score,
      mini_council_pitches_count: miniCouncil.pitches_count,
      longform_signal_ids: miniCouncil.longform_signal_ids || [],
      attempts: prevAttempts + 1,
      revision_attempts: prevRevisions,
    };

    await db.batch([
      db.prepare(
        `INSERT INTO creator_episodes (
           id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
           script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
           created_at, updated_at
         ) VALUES (?, ?, ?, 'long', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ypp_approved_ready_to_render', ?, ?)`
      ).bind(
        epId,
        channelId,
        `CMTG-PUB:${channelId}:${wdDate}`,
        finalEp.script.dialect || 'egyptian',
        finalEp.title_ar,
        finalEp.hook_ar,
        finalEp.description_ar,
        JSON.stringify(finalEp.script),
        JSON.stringify(seoFinal),
        ypp.score,
        ypp.verdict,
        JSON.stringify(ypp),
        nowIso,
        nowIso,
      ),
      db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(JSON.stringify(doneSummary), nowIso, releaseKey, corr),
    ]);

    await deliverInstitutionalTelegramReport(db, env, {
      channelId,
      category: 'studio_release_report',
      reportKey: `studio_longform_release:${channelId}:${wdDate}:${epId}`,
      titleAr: `تحرير الحلقة الوثائقية الطويلة (16:9 أثَر) — ${chRow.name || channelId}`,
      bodyAr: `🎬 تم اعتماد وتحرير الحلقة الوثائقية الطويلة لطابور الرندر (المجلس المصغّر + اعتماد خالد ${miniCouncil.winning_score}/100 + هاجر — $0.00):\n• [longform_daily] ${epId} — «${finalEp.title_ar}»\n• الفصول: ${finalEp.script.scenes.length} فصول (${totalWords} كلمة)`,
    }).catch(() => null);

    return { ok: true, already_released: false, ...doneSummary };
  } catch (err) {
    return await deferLongform(String(err?.message || 'STUDIO_STEP_INTERRUPTED').slice(0, 64));
  }
}
