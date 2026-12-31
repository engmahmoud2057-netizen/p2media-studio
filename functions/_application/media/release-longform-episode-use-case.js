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
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import { hydrateEnvConfig } from '../../_omega-env-config.js';
import { createCorrelationId } from '../../_omega-foundation.js';
import { getOmegaActivationState } from '../../_omega-live-orchestrator.js';
import { loadLatestMarwanCompetitorBrief, loadLatestSalmaSelfAuditBrief } from '../../_omega-competitor-scout.js';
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

  const deferLongform = async (reasonCode, { isContentRevision = false, extraNote = '' } = {}) => {
    const nextRev = isContentRevision ? (prevRevisions + 1) : prevRevisions;
    const nextAtt = prevAttempts + 1;
    const terminal = nextRev >= MAX_REVISIONS || nextAtt >= PERSISTENT_TRANSIENT_MAX_ATTEMPTS;
    const payload = {
      slot: 'longform_daily',
      attempts: nextAtt,
      revision_attempts: nextRev,
      code: reasonCode,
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
    const unifiedContract = buildUnifiedVisualVoiceContractDirective({
      marwanBrief,
      salmaBriefAr: salmaBrief?.brief_ar || '',
      recentStyleRows: recentEpsRes?.results || [],
      channelId,
      format: 'long',
      channelBible: chRow,
    });
    const liveSeo = await Promise.race([
      researchLiveTagsAndHashtags(env, {
        topicAr: missionContract.open_exploration_pillars?.[0]?.replace(/#shorts/gi, '') || 'قصص السيرة والتأمل الإيماني',
        channel: chRow,
        dialect: missionContract.dialect || 'egyptian',
        format: 'long',
        skipAiSeo: true,
      }).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    const compHashtags = filterTopicalCompetitorHashtags(
      [
        ...(Array.isArray(liveSeo?.competitor_hashtags) ? liveSeo.competitor_hashtags : []),
        ...(Array.isArray(marwanBrief?.seo_digest?.competitor_hashtags) ? marwanBrief.seo_digest.competitor_hashtags : []),
      ],
      {
        channelTitles: (marwanBrief?.items || []).map((it) => it.channel_title).filter(Boolean),
        ownChannelName: chRow.name || '',
      },
    ).slice(0, 6);

    const priorNotesBlock = Array.isArray(prior.notes) && prior.notes.length
      ? `\nملاحظات مراجعة إلزامية من المحاولة السابقة (عالجها بدقة):\n- ${prior.notes.slice(-3).join('\n- ')}`
      : '';
    const siblingBlock = todaySiblings.length
      ? `\nحلقات الشورتس المسجّلة اليوم (ممنوع تماماً تكرار موضوعها أو عالمها أو أداة الهوك فيها): ${todaySiblings.map((s) => `«${s.title_ar}»`).join(' | ')}`
      : '';

    const prompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت الفريق الإبداعي المتكامل لقناة «${chRow.name}» (${chRow.handle}): كريم المخرج التنفيذي (AGT-01) + نور الكاتبة (AGT-04) + يارا المصممة (AGT-05) + فارس مخرج الصوت (AGT-06) + مالك المخرج السينمائي (AGT-15) + آدم خبير الـ SEO (AGT-08) + هاجر مراجعة الشرع وYPP (AGT-07).
${missionDirectiveAr}
${marwanBrief?.brief_ar || ''}
${salmaBrief?.brief_ar || ''}
${compHashtags.length ? `هاشتاجات موضوعية من منافسين صاعدين للاستلهام الموضوعي (بدون نسخ أسماء قنوات وبدون #shorts): ${compHashtags.join(' ')}` : ''}
${unifiedContract.directive_ar}
${getEmployeeCraftBrief('AGT-04', { maxChars: 300 })?.brief_ar || ''}
عناوين سابقة ممنوع تكرارها: ${recentTitles.slice(0, 12).join(' | ') || 'لا يوجد'}${siblingBlock}${priorNotesBlock}

المطلوب: تأليف وإخراج **حلقة وثائقية إيمانية/إنسانية/تاريخية طويلة (format: "long"، أبعاد 16:9 أفقية 1920x1080، مدتها ${lfPolicy.target_minutes_min} إلى ${lfPolicy.target_minutes_max} دقائق)** باستخدام محرك **«أثَر» السينمائي C++17 (\`production_engine: "${lfPolicy.preferred_engine}"\`)** (أو مزجه بحرية مع أي محرك آخر من سجل المحركات).
قواعد الهندسة الوثائقية للحلقة الطويلة (5–10 دقائق بصفر تكلفة):
1) قسّم الحلقة إلى **${lfPolicy.chapters_min} إلى ${lfPolicy.chapters_max} فصول سردية عميقة (\`scenes\`)**؛ كل فصل يمثّل دقيقة تقريباً (**90 إلى 155 كلمة عربية غنية ومشوّقة في \`voiceover\`**، بإجمالي **620 إلى 1150 كلمة للحلقة كاملة** لتحقيق مدة 5–10 دقائق حقيقية!).
2) لكل فصل ضع \`"chapter_title_ar"\` جذاب (2–5 كلمات لبناء فصول يوتيوب \`00:00\` تلقائياً)، و\`"sub_shots"\` مكونة من **2 إلى 3 لوحات بصرية متتابعة** فوق صوت الفصل، بحيث تتغير اللوحة وحركة الكاميرا 2.5D كل 18–25 ثانية:
   - في كل عنصر داخل \`sub_shots\` ضع: \`"athar_fx"\` (\`god_rays | lantern_city | celestial_night | sanctuary_glow | sea_caustics | relief_map_turn | relief_map_route | clean_parallax\`)، و\`"line_ar"\` (سطر تمهيدي قصير ≤7 كلمات)، و\`"hero_ar"\` (عبارة ذهبية مركزة ≤5 كلمات)، و\`"flux_prompt_en"\` (وصف سينمائي عريض 16:9 بالإنجليزية للأشياء/المعمار/الطبيعة/الأيادي المحتشمة بدون وجوه أو رؤوس أو أشخاص كاملين أو حيوانات)، وعند استخدام خريطة \`relief_map_*\` ضع \`"map_waypoints": ["محطة1", "محطة2", "محطة3"]\`.
3) التزم بضوابط الشرع: صفر موسيقى (\`music_allowed: false\`)، صفر أحاديث ضعيفة أو غير موثقة، وفي \`REFLECTION_ONLY\` اترك \`surah_ayah_ref: null\` بدون كتابة آيات في \`voiceover\` (أو في \`AYAH_ANCHORED\` اجعل فصل الآية \`is_quran_recitation: true, voiceover: "", reciter_edition: "ar.alafasy"\` برقم \`سورة:آية\` دقيق).
4) غلاف يوتيوب عريض 16:9 (\`1280x720\`) عالي الـ CTR في \`thumbnail_flux_prompt_en\` + \`thumbnail_hook_ar\` (2–4 كلمات خاطفة) + هاشتاجات بحثية قوية **بدون \`#shorts\`**.

أرجع JSON صالح فقط:
{
  "format": "long",
  "dialect": "egyptian | fusha",
  "topic_ar": "موضوع الحلقة الوثائقية العميق",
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
    "production_engine": "engine_athar_cinema",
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
      return await deferLongform('LLM_CALL_FAILED');
    }
    draft.format = 'long';

    const scenes = draft.script.scenes;
    const totalWords = scenes.reduce((acc, s) => acc + (s?.is_quran_recitation ? 35 : countArabicWords(s?.voiceover || '')), 0);
    if (scenes.length < 5 || totalWords < 420) {
      return await deferLongform('LONGFORM_SCRIPT_TOO_SHORT', {
        isContentRevision: true,
        extraNote: `النص الحالي قصير جداً (${scenes.length} فصول، ${totalWords} كلمة فقط) — يجب أن يكون ${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول بإجمالي 620–1150 كلمة لتحقيق فيديو وثائقي 5–10 دقائق.`,
      });
    }

    const blob = `${draft.title_ar} ${draft.hook_ar || ''} ${draft.description_ar || ''} ${JSON.stringify(scenes)}`;
    if (detectCrossChannelContamination(channelId, blob)?.contaminated) {
      return await deferLongform('CROSS_CHANNEL_CONTAMINATION_BLOCKED', {
        isContentRevision: true,
        extraNote: 'أزل أي إشارة أو كلمة تخص قناة أخرى.',
      });
    }
    const modesty = detectReligiousModestyViolation(draft, { channelId });
    if (modesty?.blocked) {
      return await deferLongform('POLICY_RELIGIOUS_MODESTY_GUARD', {
        isContentRevision: true,
        extraNote: 'التزم بضابط الحشمة الشرعية الكامل في كل الأوصاف البصرية.',
      });
    }
    const checked = await validateDraft(channelId, draft, parseValidSurahAyahRef);
    if (checked.error) {
      return await deferLongform(checked.error, {
        isContentRevision: true,
        extraNote: `اضبط ضابط الآيات بدقة (${checked.error}): إما REFLECTION_ONLY بدون أي آية، أو AYAH_ANCHORED بتلاوة بشرية معتمدة.`,
      });
    }

    const selectedTopic = String(draft.topic_ar || draft.title_ar).trim();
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
    const seoFinal = { ...seoRaw, youtube_hashtags: longHashtags };
    const cleanDesc = sanitizeEpisodeDescriptionWithHashtags(draft.description_ar || draft.title_ar, seoFinal);
    const normPal = normalizeEpisodePalette(draft.script?.palette);
    const occupiedUtcSlots = (occupiedSlotsRes?.results || []).map((r) => String(r?.sched_utc || '').trim()).filter(Boolean);
    const pubSchedule = resolveCollisionFreePublishSchedule({
      preferredHhmm: draft.script?.recommended_publish_time_cairo || lfPolicy.preferred_publish_time_cairo,
      baseDateCairo: wdDate,
      occupiedUtcSlots,
      slot: 'secondary',
    });

    let finalEp = {
      format: 'long',
      title_ar: String(draft.title_ar).trim().slice(0, 92),
      hook_ar: String(draft.hook_ar || draft.title_ar).trim(),
      description_ar: cleanDesc,
      pinned_comment_ar: String(draft.pinned_comment_ar || 'شاركنا رأيك في التعليقات، وصلِّ على النبي ﷺ 🤍').trim(),
      script: {
        ...draft.script,
        ...(Object.keys(normPal).length ? { palette: normPal } : {}),
        topic_ar: selectedTopic,
        production_engine: draft.script.production_engine || lfPolicy.preferred_engine,
        visual_engine: draft.script.visual_engine || draft.script.production_engine || lfPolicy.preferred_engine,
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

    let ypp = runYppMonetizationAudit({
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
      });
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
      });
    }

    const reviewedSha = await computeEpisodeMaterialDigest(finalEp);
    finalEp.script.workday_provenance = {
      slot: 'longform_daily',
      workday_date: wdDate,
      generation_model: genRes.model,
      reviewed_episode_sha256: reviewedSha,
      agt07_review: {
        decision: 'APPROVE',
        notes_ar: hajarReview.receipt?.notes_ar || 'معتمدة شرعياً وفنياً للحلقة الوثائقية الطويلة.',
        model: hajarReview.receipt?.model || genRes.model,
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
      generation_model: genRes.model,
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
      bodyAr: `🎬 تم اعتماد وتحرير الحلقة الوثائقية الطويلة لطابور الرندر (محرك أثَر C++17 — $0.00):\n• [longform_daily] ${epId} — «${finalEp.title_ar}»\n• الفصول: ${finalEp.script.scenes.length} فصول (${totalWords} كلمة)`,
    }).catch(() => null);

    return { ok: true, already_released: false, ...doneSummary };
  } catch (err) {
    return await deferLongform(String(err?.message || 'STUDIO_STEP_INTERRUPTED').slice(0, 64));
  }
}
