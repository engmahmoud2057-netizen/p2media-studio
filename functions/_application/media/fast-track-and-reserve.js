/**
 * P2Media Clean Architecture — Fast-Track Zero-Output & Evergreen Reserve Use Cases (Application)
 * ===============================================================================================
 */

import { finishDraft } from '../../_short-closing.js';
import { checkBeforeStudio, releasePolicy } from '../../_studio-reserve.js';
import { verifyFirstDraftLessonCompliance } from '../../_omega-learning-verifier.js';
import { getEmployeeCraftBrief } from '../../_omega-employee-craft-library.js';
import { loadLatestMarwanCompetitorBrief, loadLatestSalmaSelfAuditBrief } from '../../_omega-competitor-scout.js';
import { selectTopicRelevantCompetitorSeo } from '../../_domain/analytics/competitor-scout-policies.js';
import { validateDraft, verseChoice } from '../../_studio-remediation.js';
import {
  CREATIVE_WRITER_MODELS,
  cairoNow,
  callGeminiCreator,
  detectCrossChannelContamination,
  ensureCreatorTables,
  extractJsonSafe,
  getCairoSeasonContext,
  IMMUTABLE_HARD_RED_LINES_AR,
  researchLiveTagsAndHashtags,
  runYppMonetizationAudit,
  uid,
} from '../../_creator-core.js';
import { transitionEpisodeState } from '../../_budget-controller.js';
import { buildScheduledPublishAtIso } from '../../_audience-intelligence.js';
import { recordEmployeeDecision } from '../../_autonomous-company.js';
import { getOmegaActivationState } from '../../_omega-live-orchestrator.js';
import { hydrateEnvConfig } from '../../_omega-env-config.js';
import { createCorrelationId } from '../../_omega-foundation.js';
import { deliverInstitutionalTelegramReport } from '../../_omega-telegram-executive.js';
import {
  parseValidSurahAyahRef,
  detect14DayMeetingRepetition,
} from '../../_domain/media/repetition-and-scripture-policy.js';
import {
  normalizeEpisodePalette,
  buildUnifiedVisualVoiceContractDirective,
} from '../../_domain/media/episode-pure-policies.js';
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import {
  isProduction,
  extractAgt08SeoPackage,
  sanitizeEpisodeDescriptionWithHashtags,
  resolveCollisionFreePublishSchedule,
} from './episode-metadata-and-guards.js';
import { selfHealEpisodeForYpp, reviewStudioDraft } from './creative-polish-use-cases.js';

export async function releaseFastTrackZeroOutputEpisode(rawEnv, {
  channelId = 'tamanina_space',
  targetDate = cairoNow().date,
  fetchImpl = null,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db || !isProduction(env) || channelId !== 'tamanina_space') {
    return { ok: false, skipped: true, status: 'FAST_TRACK_NOT_APPLICABLE' };
  }
  if (String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').toLowerCase() !== 'true') {
    return { ok: false, skipped: true, status: 'STANDING_RELEASE_AUTH_DISABLED' };
  }
  await ensureCreatorTables(db);
  const actState = await getOmegaActivationState(db, env, { readOnly: true }).catch(() => null);
  if (!actState || actState.operating_mode !== 'LIVE_ADAPTIVE' || actState.kill_switch_active || actState.auto_protection_active) {
    return { ok: false, skipped: true, status: 'NOT_LIVE_ADAPTIVE_OR_PROTECTED' };
  }
  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (!chRow || Number(chRow.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'CHANNEL_PAUSED_OR_MISSING' };
  }

  let policy;
  try {
    policy = await releasePolicy(db, channelId, targetDate);
  } catch {
    return { ok: false, skipped: true, status: 'STUDIO_DECISION_READ_FAILED' };
  }
  if (policy.held || policy.followup) {
    return { ok: false, skipped: true, status: 'HELD_BY_EXECUTIVE' };
  }

  // Re-verify 0 active/ready/published Shorts for today right before claiming fast-track key (Long-Form never masks a 0-Shorts day!).
  const activeOrDone = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        AND COALESCE(format, 'short') = 'short'
        AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready', 'qa_recheck_pending', 'qa_blocked_needs_fix')
          OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
              AND COALESCE(TRIM(youtube_video_id), '') <> ''
              AND (substr(created_at, 1, 10) = ? OR substr(updated_at, 1, 10) = ?)))`
  ).bind(channelId, targetDate, targetDate).first().catch(() => db.prepare(
    `SELECT COUNT(*) AS cnt FROM creator_episodes
      WHERE channel_id = ?
        AND (publish_status IN ('ypp_approved_ready_to_render', 'remediated_ready_to_rerender', 'rendered_artifact_ready', 'qa_recheck_pending', 'qa_blocked_needs_fix')
          OR (publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
              AND COALESCE(TRIM(youtube_video_id), '') <> ''
              AND (substr(created_at, 1, 10) = ? OR substr(updated_at, 1, 10) = ?)))`
  ).bind(channelId, targetDate, targetDate).first().catch(() => ({ cnt: 1 })));
  if (Number(activeOrDone?.cnt || 0) > 0) {
    return { ok: true, skipped: true, status: 'TODAY_ALREADY_HAS_EPISODE', count: Number(activeOrDone.cnt) };
  }

  const fastTrackKey = `fast-track-zero-output-episode:${channelId}:${targetDate}`;
  const existing = await db.prepare(
    `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(fastTrackKey).first().catch(() => null);
  if (existing?.status === 'COMPLETED') {
    const prev = extractJsonSafe(existing.response_json) || {};
    return { ok: true, already_released: true, status: 'FAST_TRACK_ALREADY_COMPLETED', ...prev };
  }

  const corr = createCorrelationId('OMG-FTR');
  const nowIso = new Date().toISOString();
  const claim = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'fast_track_zero_output', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id,
       status = 'IN_PROGRESS',
       updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')`
  ).bind(fastTrackKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
  if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
    return { ok: false, skipped: true, status: 'FAST_TRACK_CLAIM_NOT_ACQUIRED' };
  }

  const markRetryableFail = async (code, detail = {}) => {
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND correlation_id = ? AND status = 'IN_PROGRESS'`
    ).bind(JSON.stringify({ status: code, ...detail }), new Date().toISOString(), fastTrackKey, corr).run().catch(() => {});
    return { ok: false, status: code, ...detail };
  };

  try {
    // 1) Try pre-approved Evergreen Reserve first ($0.00, 0 LLM calls) if available
    const hasReserveTable = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='evergreen_reserve'").first().catch(() => null);
    if (hasReserveTable) {
      const reserveRows = await db.prepare(
        `SELECT e.* FROM evergreen_reserve r JOIN creator_episodes e ON e.channel_id = r.channel_id AND e.id = r.episode_id
          WHERE r.channel_id = ? AND r.status = 'READY'
            AND e.publish_status = 'evergreen_reserved' AND e.script_json = r.approved_script_json
            AND e.ypp_verdict = 'MONETIZATION_SAFE'
            AND COALESCE(TRIM(e.youtube_video_id), '') = '' AND COALESCE(TRIM(e.tiktok_publish_id), '') = ''
          ORDER BY r.approved_at ASC LIMIT 3`
      ).bind(channelId).all().catch(() => ({ results: [] }));
      for (const rRow of (reserveRows?.results || [])) {
        const blockReason = await checkBeforeStudio(db, rRow, targetDate).catch(() => 'RESERVE_CHECK_ERROR');
        if (blockReason) continue;
        const doneJson = JSON.stringify({ episode_id: rRow.id, title_ar: rRow.title_ar, source: 'evergreen_reserve', publish_status: 'ypp_approved_ready_to_render' });
        const batch = [
          db.prepare("UPDATE omega_idempotency_keys SET status='COMPLETED', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=? AND status='IN_PROGRESS'")
            .bind(doneJson, nowIso, fastTrackKey, corr),
          db.prepare("UPDATE evergreen_reserve SET status='CONSUMED', consumed_key=?, consumed_at=? WHERE episode_id=? AND channel_id=? AND status='READY' AND changes()=1")
            .bind(fastTrackKey, nowIso, rRow.id, channelId),
          db.prepare("UPDATE creator_episodes SET publish_status='ypp_approved_ready_to_render', updated_at=? WHERE id=? AND channel_id=? AND changes()=1")
            .bind(nowIso, rRow.id, channelId),
        ];
        if (policy.id) {
          batch.push(db.prepare(`UPDATE omega_dynamic_publish_decisions
            SET new_value_json = json_set(new_value_json, '$.slot_decisions.fast_track_rescue', 'APPROVE_SLOT', '$.released.fast_track_rescue', ?, '$.publish_action', 'STUDIO_RELEASED_PER_SLOT'),
                verdict = 'STUDIO_RELEASED_PER_SLOT'
            WHERE id = ?`).bind(rRow.id, policy.id));
        }
        const resBatch = await db.batch(batch);
        if (resBatch.slice(0, 3).every((x) => x.success && Number(x.meta?.changes) === 1)) {
          return { ok: true, status: 'FAST_TRACK_EVERGREEN_RELEASED', episode_id: rRow.id, title_ar: rRow.title_ar, source: 'evergreen_reserve' };
        }
      }
    }

    // 2) Lean 2-Step Fast-Track Creative Generation (AGT-04) + Full Sharia/Modesty/Quran/YPP Gates + Independent AGT-07 Audit
    /* repetition & scripture helpers imported cleanly from _domain/_infrastructure */
    const [recentRowsRes, recentRepWindow, recentFastStyleRes, fastMarwanBrief, fastSalmaBrief] = await Promise.all([
      db.prepare('SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 12').bind(channelId).all().catch(() => ({ results: [] })),
      loadRecent14DayTopicsAndVerses(db, channelId, targetDate, { forEpisodeRelease: true }),
      db.prepare(
        `SELECT title_ar, script_json, qa_report_json, avg_pct_viewed FROM creator_episodes
          WHERE channel_id = ? AND publish_status NOT IN ('cancelled','qa_exhausted_escalated')
            AND json_valid(script_json)
          ORDER BY created_at DESC LIMIT 3`
      ).bind(channelId).all().catch(() => ({ results: [] })),
      loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 720 }).catch(() => null),
      loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 420 }).catch(() => null),
    ]);
    const recentTitles = (recentRowsRes?.results || []).map((r) => r.title_ar).filter(Boolean);
    const fastUnifiedContract = buildUnifiedVisualVoiceContractDirective({
      marwanBrief: fastMarwanBrief,
      salmaBriefAr: fastSalmaBrief?.brief_ar || '',
      recentStyleRows: recentFastStyleRes?.results || [],
    });
    const bible = extractJsonSafe(chRow.character_bible_json) || {};
    const cairoSeasonT = getCairoSeasonContext(targetDate);
    const cairoClock = cairoNow();
    const recHhmm = cairoClock.hhmm < '18:05' ? '18:30' : '21:30';
    const schedT = buildScheduledPublishAtIso(recHhmm, { baseDateCairo: targetDate, rollToNextDay: true });

    const fastPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت فريق الإنتاج السريع المعتمد (نور الكاتبة AGT-04 + آدم العناوين AGT-08 + مالك المخرج AGT-15) لقناة «${chRow.name}» (${chRow.handle}).
هوية القناة (بوصلة قيم لا قفص أفكار): ${bible.world_premise_ar || chRow.niche_ar}
توجيه بصري موسمي للإضاءة والمشاهد فقط: ${cairoSeasonT.season_ar}
عناوين ومواضيع الحلقات السابقة الممنوع تكرارها نهائياً: ${[...recentTitles.slice(0, 8), ...(recentRepWindow?.topics || []).slice(0, 6)].join(' | ') || 'لا يوجد'}

المطلوب: ابتكار حلقة شورت (short) واحدة جديدة تماماً وخارج الصندوق بعدد مشاهد يناسب الفكرة بأسلوب مصري صادق ودافئ يوقف الإبهام من أول ثانيتين بموقف إنساني حقيقي أو قصة واقع يومي ملموسة، مع توظيف الصلاة على النبي ﷺ بعفوية في اللحظة الدرامية الأنسب داخل السرد بدون صيغة محفوظة.
${fastUnifiedContract.directive_ar}
• التزم حصراً بـ \`"verse_mode": "REFLECTION_ONLY"\` و\`"surah_ayah_ref": null\` بدون أي تلاوة أو اقتباس قرآني حرفي في هذا المسار السريع خارج محضر المجلس، وممنوع TTS للقرآن وممنوع الأحاديث غير الموثقة أو الفتاوى أو الموسيقى (\`music_allowed: false\`) أو النساء غير المحجبات.
• اختر لمشاهد السرد صوت راوٍ رسمي مناسب من (\`Charon | Orus | Enceladus | Umbriel | Alnilam | Fenrir | Achird | Puck | Zephyr\`)، واكتب \`on_screen_subtitle_ar\` مطابقاً حرفياً لـ \`voiceover\` بلا أي خطأ إملائي.
أرجع JSON صالح فقط:
{
  "format": "short",
  "topic_ar": "فكرة الحلقة الجديدة خارج الصندوق",
  "release_decision": "APPROVE",
  "title_ar": "عنوان مصري جذاب وصادق أقل من 65 حرف",
  "hook_ar": "بداية قوية في أول ثانيتين",
  "description_ar": "وصف قصير دافئ مع هاشتاجات الموضوع والقناة",
  "pinned_comment_ar": "سؤال هادئ يحفّز التعليقات مع الصلاة على النبي ﷺ",
  "seo": {
    "youtube_tags": ["8 إلى 12 كلمة بحثية مصرية مرتبطة بموضوع الحلقة بدون تضليل"],
    "youtube_hashtags": ["#مساحة_طمأنينة", "#وسم_الموضوع_1", "#وسم_الموضوع_2", "#shorts"]
  },
  "sharia_review": {"passed": true, "notes_ar": "مراجعة الضوابط الشرعية والحشمة وعدم التكرار"},
  "script": {
    "production_engine": "engine_d_hybrid | flux_ai_scenic | engine_c_motion_board",
    "voice_acting_style_en": "وصف إنجليزي حر لأسلوب الإلقاء والنبرة والسرعة والمشاعر يليق بهذه الحلقة",
    "graphic_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "layout_style": "editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic",
    "thumbnail_style": "curiosity_spotlight | editorial_poster | split_contrast_badge | cinematic_minimal_glow",
    "thumbnail_hook_ar": "3 كلمات خاطفة",
    "highlight_keywords_ar": ["كلمة_1", "كلمة_2"],
    "motion_mode": "creative_cinematic_motion_graphics | arabic_kinetic_typography | timelines",
    "verse_mode": "REFLECTION_ONLY",
    "surah_ayah_ref": null,
    "reciter_edition": null,
    "palette": {"bg": "#RRGGBB_اصلي_مناسب_للحلقة", "accent": "#RRGGBB_تباين", "text": "#RRGGBB_نص"},
    "text_position": "top | center | bottom",
    "text_align": "right | center",
    "stock_nature_query": "...",
    "scenes": [
      {"scene_role":"hook","character_id":"tamanina_narrator","character":"الراوي الهادئ","locked_voice":"Charon | Orus | Enceladus | Umbriel | Alnilam | Fenrir","visual_source":"flux_ai_scenic | motion_director | motion_board | stock_footage","motion_brief_ar":"when visual_source=motion_director","camera_motion":"push_in | pull_out | pan_right | pan_left | tilt_up | tilt_down | dramatic_drift | whip_push | orbit_arc | dolly_zoom | handheld_breath | static_clean","ambient_sound":"none | room_tone | rain | wind | ocean | clock_tick | page_turn | fireplace | dawn_birds | night_crickets | quiet_street | courtyard_air | water_stream | tea_cafe_quiet | workshop_craft | footsteps_walk | desert_breeze","foley_cue":"none | air_whoosh | breath_swell | paper_flip | pen_write | tea_pour | water_drop | footstep_step | door_soft | wood_knock | heartbeat_soft | cloth_rustle | match_light","sound_query_en":"","flux_prompt_en":"detailed cinematic English prompt when visual_source=flux_ai_scenic","stock_query_en":"required: 3-6 English words for this exact scene","motion_mode":"...","on_screen_title_ar":"...","on_screen_subtitle_ar":"...","voiceover":"..."}
    ]
  }
}`;

    const genRes = await callGeminiCreator(env, fastPrompt, {
      fetchImpl,
      db,
      channelId,
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      checkpointOnDualFailure: false,
      temperature: 0.65,
      jsonMode: true,
      thinkingLevel: 'low',
      preferredModels: CREATIVE_WRITER_MODELS,
      forbidGroq: true,
    });
    const pTam = extractJsonSafe(genRes?.text);
    if (!genRes?.model || !pTam?.title_ar || !Array.isArray(pTam?.script?.scenes) || pTam.script.scenes.length < 2 || pTam?.sharia_review?.passed !== true) {
      return markRetryableFail('FAST_TRACK_GENERATION_UNVERIFIED');
    }
    const blobToCheck = `${pTam.title_ar} ${pTam.hook_ar || ''} ${pTam.description_ar || ''} ${JSON.stringify(pTam.script.scenes)}`;
    if (detectCrossChannelContamination(channelId, blobToCheck).contaminated) {
      return markRetryableFail('CROSS_CHANNEL_CONTAMINATION_BLOCKED');
    }
    const checked = await validateDraft(channelId, pTam, parseValidSurahAyahRef);
    if (checked.error) {
      return markRetryableFail(checked.error, { reason: checked.reason || null });
    }
    if (checked.mode !== 'REFLECTION_ONLY' || checked.ref !== null) {
      return markRetryableFail('COUNCIL_AYAH_LOCK', { reason: 'FAST_TRACK_REQUIRES_REFLECTION_ONLY' });
    }
    const selectedTopic = String(pTam.topic_ar || pTam.title_ar).trim();
    const repCheck = detect14DayMeetingRepetition({
      today_primary_slot: { surah_ayah_ref: checked.ref, title_ar: pTam.title_ar, topic_ar: selectedTopic },
    }, recentRepWindow);
    if (repCheck.repeated) {
      return markRetryableFail('ANTI_REPETITION_BLOCKED', { reasons: repCheck.reasons });
    }

    const seoT = extractAgt08SeoPackage([], {
      channelId,
      channelName: chRow.name || 'مساحة طمأنينة',
      titleAr: pTam.title_ar,
      topicAr: selectedTopic,
      descriptionAr: pTam.description_ar,
      pTamSeo: pTam.seo,
      finalAyahRef: null,
    });
    const baseFastDesc = String(pTam.description_ar || `${pTam.title_ar}`).trim();
    const fastNormPalette = normalizeEpisodePalette(pTam.script?.palette);
    let finalEpData = {
      format: 'short',
      title_ar: String(pTam.title_ar).trim().slice(0, 90),
      hook_ar: String(pTam.hook_ar || pTam.title_ar).trim(),
      description_ar: sanitizeEpisodeDescriptionWithHashtags(baseFastDesc, seoT),
      pinned_comment_ar: String(pTam.pinned_comment_ar || 'صلِّ على النبي ﷺ في التعليقات 🤍').trim(),
      script: {
        ...pTam.script,
        ...(Object.keys(fastNormPalette).length ? { palette: fastNormPalette } : {}),
        topic_ar: selectedTopic,
        seasonal_visual_mood_only: String(pTam.script.seasonal_visual_mood_only || pTam.script.scene_theme || '').trim(),
        production_engine: pTam.script.production_engine || 'engine_d_hybrid',
        visual_engine: pTam.script.visual_engine || pTam.script.production_engine || 'engine_d_hybrid',
        motion_mode: pTam.script.motion_mode || 'arabic_kinetic_typography',
        use_lip_sync: false,
        requires_gpu: false,
        music_allowed: false,
        illustrations_allowed: false,
        verse_mode: checked.mode,
        surah_ayah_ref: checked.ref,
        reciter_edition: checked.ref ? pTam.script.reciter_edition : null,
        recommended_publish_time_cairo: schedT.chosen_hhmm_cairo || recHhmm,
        ...(publishTimeRationaleAr ? { publish_time_rationale_ar: publishTimeRationaleAr } : {}),
        scheduled_publish_at: schedT.scheduled_publish_at_utc,
        publish_schedule_mode: schedT.mode,
        publish_time_collision_shifted: Boolean(schedT.collision_shifted),
        workday_provenance: {
          slot: 'fast_track_rescue',
          source: 'afternoon_zero_output_fast_track',
          target_date: targetDate,
        },
      },
    };

    finishDraft(finalEpData.script, finalEpData.format);
    let yppT = runYppMonetizationAudit({ channel: chRow, episode: { ...finalEpData, seo: seoT }, recentTitles });
    if (!yppT.can_auto_publish) {
      const healed = await selfHealEpisodeForYpp(env, {
        fetchImpl,
        channel: chRow,
        episodeData: finalEpData,
        format: 'short',
        seo: seoT,
        recentTitles,
        yppReport: yppT,
      }).catch(() => null);
      if (healed?.episodeData && !detectCrossChannelContamination(channelId, `${healed.episodeData.title_ar} ${healed.episodeData.hook_ar}`).contaminated) {
        finalEpData = { ...finalEpData, ...healed.episodeData, script: { ...finalEpData.script, ...(healed.episodeData.script || {}) } };
        yppT = healed.yppReport || runYppMonetizationAudit({ channel: chRow, episode: { ...finalEpData, seo: seoT }, recentTitles });
      }
    }
    if (!yppT.can_auto_publish) {
      return markRetryableFail('YPP_GATE_NOT_PASSED', { ypp_score: yppT.score });
    }

    // Independent Hager (AGT-07) Sharia, Quran, Modesty & YPP Final Gate (NEVER bypassed!)
    const review = await reviewStudioDraft(env, db, channelId, finalEpData, [], fetchImpl);
    if (review?.error || review?.receipt?.decision !== 'APPROVE') {
      return markRetryableFail(review?.error || 'AGT07_REVISION_REQUIRED', { notes: (review?.notes || []).slice(0, 3) });
    }
    finalEpData.script.workday_provenance.agt07_review = review.receipt;

    const rechecked = await validateDraft(channelId, finalEpData, parseValidSurahAyahRef);
    if (rechecked.error || rechecked.ref !== checked.ref || rechecked.mode !== checked.mode) {
      return markRetryableFail(rechecked.error || 'VERSE_MODE_CONFLICT');
    }

    const refreshedPolicy = await releasePolicy(db, channelId, targetDate);
    if (refreshedPolicy.held || refreshedPolicy.followup) {
      return markRetryableFail('HELD_BY_EXECUTIVE');
    }

    const epId = uid('EP');
    const createdIso = cairoNow().iso;
    const effectiveMeetingId = `CMTG-PUB:${channelId}:${targetDate}`;
    const summary = {
      episode_id: epId,
      slot: 'fast_track_rescue',
      source: 'afternoon_zero_output_fast_track',
      title_ar: finalEpData.title_ar,
      publish_status: 'ypp_approved_ready_to_render',
      ypp_score: yppT.score,
      generation_model: genRes.model,
      review_model: review.receipt.model,
      target_date: targetDate,
    };

    const writes = [
      db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ? AND status = 'IN_PROGRESS'`
      ).bind(JSON.stringify(summary), new Date().toISOString(), fastTrackKey, corr),
      db.prepare(
        `INSERT INTO creator_episodes (
           id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
           script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
           created_at, updated_at
         ) VALUES (?, ?, ?, 'short', 'egyptian', ?, ?, ?, ?, ?, ?, ?, ?, 'ypp_approved_ready_to_render', ?, ?)`
      ).bind(
        epId,
        channelId,
        effectiveMeetingId,
        finalEpData.title_ar,
        finalEpData.hook_ar,
        finalEpData.description_ar,
        JSON.stringify({ ...finalEpData.script, generation_model: genRes.model, pinned_comment_ar: finalEpData.pinned_comment_ar }),
        JSON.stringify(seoT),
        yppT.score,
        yppT.verdict,
        JSON.stringify(yppT),
        createdIso,
        createdIso,
      ),
    ];
    if (refreshedPolicy.id) {
      writes.push(db.prepare(
        `UPDATE omega_dynamic_publish_decisions
          SET new_value_json = json_set(new_value_json, '$.slot_decisions.fast_track_rescue', 'APPROVE_SLOT', '$.released.fast_track_rescue', ?, '$.publish_action', 'STUDIO_RELEASED_PER_SLOT'),
              verdict = 'STUDIO_RELEASED_PER_SLOT'
          WHERE id = ? AND EXISTS (SELECT 1 FROM creator_episodes WHERE id = ? AND channel_id = ?)`
      ).bind(epId, refreshedPolicy.id, epId, channelId));
    }
    const committed = await db.batch(writes);
    if (!committed.slice(0, 2).every((r) => r.success === true && Number(r.meta?.changes) === 1)) {
      return markRetryableFail('FAST_TRACK_COMMIT_FAILED');
    }

    await transitionEpisodeState(db, {
      episodeId: epId,
      channelId,
      nextState: 'SCRIPT_APPROVED',
      checkpointKey: 'fast_track_zero_output_release',
      checkpointData: summary,
    }).catch(() => null);

    await recordEmployeeDecision(db, {
      channelId,
      employeeId: 'AGT-07',
      decisionType: 'fast_track_zero_output_approved',
      decisionSummaryAr: `إنقاذ البث المسائي السريع (${targetDate}): اعتماد الحلقة ${epId} («${finalEpData.title_ar}») بعد مراجعة شرعية ومالية مستقلة`,
      rationaleAr: review.receipt.notes_ar,
      evidenceCited: { episode_id: epId, generation_model: genRes.model, review_trace_id: review.receipt.trace_id },
      memoryIdsApplied: [],
      outcomeStatus: 'RECORDED',
    }).catch(() => null);

    return { ok: true, status: 'FAST_TRACK_EPISODE_RELEASED', ...summary };
  } catch (err) {
    return markRetryableFail('FAST_TRACK_EXCEPTION', { error: String(err?.message || err).slice(0, 140) });
  }
}

/**
 * Phase 2 — Automatic Evergreen Reserve Replenishment (`replenishEvergreenReserveEpisode`):
 * Keeps `evergreen_reserve` stocked with up to 2 timeless, season-free, REFLECTION_ONLY Shorts
 * that have passed deterministic anti-repetition + YPP (`MONETIZATION_SAFE`) + independent live `AGT-07`
 * Sharia review (`reviewStudioDraft`), strictly satisfying the `0025_studio_reserve.sql` & `0026_studio_integrity.sql`
 * D1 triggers atomically. Runs at most 1 replenishment/day and leaves >= $0.08 headroom for primary production.
 */
export async function replenishEvergreenReserveEpisode(rawEnv, {
  channelId = 'tamanina_space',
  targetDate = cairoNow().date,
  targetReadyCount = 2,
  minRemainingBudgetUsd = 0.08,
  fetchImpl = null,
} = {}) {
  const env = hydrateEnvConfig(rawEnv);
  const db = env?.DB;
  if (!db || !isProduction(env) || channelId !== 'tamanina_space') {
    return { ok: false, skipped: true, status: 'RESERVE_REPLENISH_NOT_APPLICABLE' };
  }
  if (String(env?.P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH || '').toLowerCase() !== 'true') {
    return { ok: false, skipped: true, status: 'STANDING_RELEASE_AUTH_DISABLED' };
  }
  await ensureCreatorTables(db);
  const hasReserve = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='evergreen_reserve'").first().catch(() => null);
  if (!hasReserve) return { ok: false, skipped: true, status: 'EVERGREEN_TABLE_MISSING' };

  const actState = await getOmegaActivationState(db, env, { readOnly: true }).catch(() => null);
  if (!actState || actState.operating_mode !== 'LIVE_ADAPTIVE' || actState.kill_switch_active || actState.auto_protection_active) {
    return { ok: false, skipped: true, status: 'NOT_LIVE_ADAPTIVE_OR_PROTECTED' };
  }
  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first().catch(() => null);
  if (!chRow || Number(chRow.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'CHANNEL_PAUSED_OR_MISSING' };
  }

  const readyRow = await db.prepare(
    `SELECT COUNT(*) AS cnt FROM evergreen_reserve WHERE channel_id = ? AND status = 'READY'`
  ).bind(channelId).first().catch(() => ({ cnt: 0 }));
  const currentReady = Number(readyRow?.cnt || 0);
  if (currentReady >= targetReadyCount) {
    return { ok: true, skipped: true, status: 'RESERVE_ALREADY_FULL', ready_count: currentReady };
  }

  // Never cannibalize primary Council/Workday paid emergency budget!
  try {
    const { getEmergencyPaidDailyStatus, isEmergencyPaidEnabled } = await import('../../_omega-paid-emergency.js');
    if (isEmergencyPaidEnabled(env, { capability: 'production_workday_episode_release', channelId })) {
      const budget = await getEmergencyPaidDailyStatus(db, env);
      if (Number(budget?.remaining_usd ?? 0) < minRemainingBudgetUsd) {
        return {
          ok: false,
          skipped: true,
          status: 'RESERVE_DEFERRED_FOR_BUDGET_HEADROOM',
          remaining_usd: budget?.remaining_usd ?? 0,
          required_usd: minRemainingBudgetUsd,
        };
      }
    }
  } catch { /* proceed only on free routes if emergency ledger unavailable */ }

  const idemKey = `evergreen-replenish:${channelId}:${targetDate}`;
  const existing = await db.prepare(
    `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);
  if (existing?.status === 'COMPLETED') {
    return { ok: true, already_replenished: true, status: 'RESERVE_ALREADY_REPLENISHED_TODAY', ...(extractJsonSafe(existing.response_json) || {}) };
  }

  const corr = createCorrelationId('OMG-EVG');
  const nowIso = new Date().toISOString();
  const claim = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'evergreen_replenish', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id,
       status = 'IN_PROGRESS',
       updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')`
  ).bind(idemKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
  if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
    return { ok: false, skipped: true, status: 'RESERVE_CLAIM_NOT_ACQUIRED' };
  }

  const markFail = async (code, detail = {}) => {
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND correlation_id = ? AND status = 'IN_PROGRESS'`
    ).bind(JSON.stringify({ status: code, ...detail }), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    return { ok: false, status: code, ...detail };
  };

  try {
    /* repetition & scripture helpers imported cleanly from _domain/_infrastructure */
    const [recentRowsRes, recentRepWindow, recentEvStyleRes] = await Promise.all([
      db.prepare('SELECT title_ar FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15').bind(channelId).all().catch(() => ({ results: [] })),
      loadRecent14DayTopicsAndVerses(db, channelId, targetDate, { forEpisodeRelease: true }),
      db.prepare(
        `SELECT title_ar, script_json, qa_report_json, avg_pct_viewed FROM creator_episodes
          WHERE channel_id = ? AND publish_status NOT IN ('cancelled','qa_exhausted_escalated')
            AND json_valid(script_json)
          ORDER BY created_at DESC LIMIT 3`
      ).bind(channelId).all().catch(() => ({ results: [] })),
    ]);
    const recentTitles = (recentRowsRes?.results || []).map((r) => r.title_ar).filter(Boolean);
    const bible = extractJsonSafe(chRow.character_bible_json) || {};

    const [marwanEvBrief, salmaSelfEvBrief, evLiveAuto] = await Promise.all([
      loadLatestMarwanCompetitorBrief(db, { channelId, limit: 2, maxChars: 880 }).catch(() => null),
      loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 500 }).catch(() => null),
      Promise.race([
        researchLiveTagsAndHashtags(env, {
          topicAr: 'قصة إنسانية قصيرة حكمة وراحة نفسية',
          channel: chRow,
          dialect: 'egyptian',
          format: 'short',
          skipAiSeo: true,
          db,
          enableOAuthCompetitorMining: true,
        }).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 4500)),
      ]),
    ]);
    const evLiveAutoTags = Array.isArray(evLiveAuto?.live_autocomplete_samples) && evLiveAuto.live_autocomplete_samples.length
      ? evLiveAuto.live_autocomplete_samples.slice(0, 8)
      : (Array.isArray(evLiveAuto?.youtube_tags) ? evLiveAuto.youtube_tags.slice(0, 8) : []);
    const evTopicCompSeo = selectTopicRelevantCompetitorSeo({
      topicAr: 'قصة إنسانية قصيرة حكمة وراحة نفسية',
      ownChannelName: chRow.name || '',
      liveCompetitorTags: evLiveAuto?.competitor_tags || [],
      liveCompetitorHashtags: evLiveAuto?.competitor_hashtags || [],
      liveChannelTitles: evLiveAuto?.competitor_channel_titles || [],
      marwanItems: marwanEvBrief?.items || [],
    });
    const evCompHashtags = evTopicCompSeo.competitor_hashtags;
    const yaraCraftBrief = getEmployeeCraftBrief('AGT-05', { maxChars: 340 })?.brief_ar || '';
    const adamEvBrief = getEmployeeCraftBrief('AGT-08', { maxChars: 300 })?.brief_ar || '';
    const evUnifiedContract = buildUnifiedVisualVoiceContractDirective({
      marwanBrief: marwanEvBrief,
      salmaBriefAr: salmaSelfEvBrief?.brief_ar || '',
      recentStyleRows: recentEvStyleRes?.results || [],
      channelId,
      format: 'short',
      channelBible: chRow,
    });
    const evPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت نور الكاتبة (AGT-04) + يارا المصممة (AGT-05) + فارس الصوت (AGT-06) + مالك المخرج (AGT-15) + آدم التسويق والـ Growth Hacking SEO (AGT-08) لقناة «${chRow.name}» (${chRow.handle}).
هوية القناة (بوصلة قيم لا قفص أفكار): ${bible.world_premise_ar || chRow.niche_ar}
${yaraCraftBrief}
${adamEvBrief}
${evLiveAutoTags.length ? `كلمات بحث YouTube Egypt Autocomplete الحية للاستلهام: ${JSON.stringify(evLiveAutoTags)}` : ''}
${evCompHashtags.length ? `هاشتاجات موضوعية من منافسين صاعدين (للاستلهام الموضوعي فقط بدون نسخ اسم قناة): ${evCompHashtags.join(' ')}` : ''}
${marwanEvBrief?.brief_ar || ''}
${salmaSelfEvBrief?.brief_ar || ''}
المطلوب: ابتكار حلقة شورت (short) **احتياطية دائمة الصلاحية (evergreen)** صالحة للنشر في أي يوم وأي فصل بدون إشارة للشتاء أو الصيف أو تاريخ معين، ومبتكرة خارج الصندوق (قصة إنسانية/حرفية/موقف يومي/علم نفس عن الأمانة، إتقان العمل، الكلمة الطيبة، جبر الخواطر، أو الحكمة الهادئة — ابتعد تماماً عن تكرار موضوع «الفقد» أو «الشتاء» أو أي عنوان سابق!). وظّفوا الصلاة على النبي ﷺ بعفوية في اللحظة الدرامية الأنسب داخل السرد بدون صيغة محفوظة.
مواضيع وعناوين سابقة ممنوع تكرارها: ${[...recentTitles.slice(0, 10), ...(recentRepWindow?.topics || []).slice(0, 6)].join(' | ') || 'لا يوجد'}
${evUnifiedContract.directive_ar}
قواعد صارمة:
• التزم حصراً بـ \`"verse_mode": "REFLECTION_ONLY"\` و\`"surah_ayah_ref": null\` بدون أي اقتباس قرآني حرفي أو أحاديث غير موثقة أو موسيقى (\`music_allowed: false\`).
• إذا كانت القصة خيالية، اكتب إفصاحاً صريحاً في الوصف والتعليق المثبت وممنوع تماماً استخدام «قصص واقعية» أو «#قصص_من_الواقع».
• **إخراج واستوديو حر 100% (بدون قالب ثابت ولا شرائح سادة فاضية):** امزجوا بحرية بين \`ai_video_gen\` (مع \`flux_prompt_en\` و\`motion_prompt_en\` لمشهد الهوك المبتكر)، و\`flux_ai_scenic\` (مع \`camera_motion\`)، و\`stock_footage\` (مع إمكانية تركيب \`custom_svg_art\` شفاف فوقه)، و\`motion_board\` (مع رسم أنيميشن حر أقل من 2500 حرف بعلامات \`'...'\` في \`custom_svg_art\` أو \`custom_scene_html\` بدون \`<script>\`)، واختاروا تصميماً صوتياً طبيعياً حراً لكل مشهد (صفر موسيقى، وبلا تكرار \`dawn_birds/clock_tick\`): \`ambient_sound\` (\`none | room_tone | rain | wind | ocean | clock_tick | page_turn | fireplace | dawn_birds | night_crickets | quiet_street | courtyard_air | water_stream | tea_cafe_quiet | workshop_craft | footsteps_walk | desert_breeze\`) + مؤثر لحظي \`foley_cue\` (\`none | air_whoosh | breath_swell | paper_flip | pen_write | tea_pour | water_drop | footstep_step | door_soft | wood_knock | heartbeat_soft | cloth_rustle | match_light\`) + اختياري \`sound_query_en\`. اختاروا خطاً عربياً عصرياً (\`font_family\`: \`Cairo | Tajawal | IBM Plex Sans Arabic | Readex Pro | Alexandria | Almarai\`)، وتصميم غلاف عصري حر (\`thumbnail_flux_prompt_en\` + \`thumbnail_style\` أو \`custom_thumbnail_html\` مع \`{{BG_IMAGE}}\` و\`{{HEADLINE}}\` أو \`thumbnail_bg_mode:"graphic_only"\`) مع \`thumbnail_hook_ar\` (2–4 كلمات خاطفة) و\`show_ornament: false\`.
• **SEO حقيقي من آدم AGT-08:** اكتبوا في \`seo.youtube_tags\` من 8 إلى 14 كلمة بحثية مصرية مرتبطة بالحلقة + 3–4 هاشتاجات في \`seo.youtube_hashtags\`.
• اختر صوتاً رسمياً من (\`Charon | Orus | Enceladus | Umbriel | Alnilam | Fenrir | Achird | Puck | Zephyr\`) واكتب \`voice_acting_style_en\` لكل مشهد واجعل \`on_screen_subtitle_ar\` مطابقاً حرفياً لـ \`voiceover\`.
• أرجع JSON صالح فقط يحتوي: \`format:"short"\`, \`topic_ar\`, \`release_decision:"APPROVE"\`, \`title_ar\`, \`hook_ar\`, \`description_ar\`, \`pinned_comment_ar\`, \`seo:{"youtube_tags":[...],"youtube_hashtags":[...]}\`, \`sharia_review:{"passed":true,"notes_ar":"..."}\`, و\`script\` به \`production_engine:"engine_d_hybrid"\`, \`font_family\`, \`palette:{"bg":"#RRGGBB","accent":"#RRGGBB","text":"#RRGGBB"}\`, \`thumbnail_style\`, \`thumbnail_bg_mode\`, \`thumbnail_hook_ar\`, \`thumbnail_flux_prompt_en\`, \`custom_thumbnail_html\`, \`thumbnail_show_badge:false\`, \`thumbnail_cta_ar:""\`, \`hero_scene_index:0\`, \`show_ornament:false\`, وعدد مناسب من \`scenes\` (مع \`voiceover\`, \`voice_acting_style_en\`, \`on_screen_title_ar\`, \`on_screen_subtitle_ar\`, \`visual_source\`, \`motion_brief_ar\`, \`flux_prompt_en\`, \`motion_prompt_en\`, \`camera_motion\`, \`ambient_sound\`, \`foley_cue\`, \`sound_query_en\`, \`stock_query_en\`, \`custom_svg_art\`, \`custom_scene_html\`, \`custom_engine_id\`, \`locked_voice\`).`;

    const genRes = await callGeminiCreator(env, evPrompt, {
      fetchImpl,
      db,
      channelId,
      employeeId: 'AGT-04',
      capability: 'production_workday_episode_release',
      checkpointOnDualFailure: false,
      temperature: 0.7,
      jsonMode: true,
      thinkingLevel: 'low',
      preferredModels: CREATIVE_WRITER_MODELS,
      forbidGroq: true,
    });
    const pDraft = extractJsonSafe(genRes?.text);
    if (!genRes?.model || !pDraft?.title_ar || !Array.isArray(pDraft?.script?.scenes) || pDraft.script.scenes.length < 2 || pDraft?.sharia_review?.passed !== true) {
      return markFail('RESERVE_GENERATION_UNVERIFIED');
    }
    const blob = `${pDraft.title_ar} ${pDraft.hook_ar || ''} ${pDraft.description_ar || ''} ${JSON.stringify(pDraft.script.scenes)}`;
    if (detectCrossChannelContamination(channelId, blob).contaminated) {
      return markFail('CROSS_CHANNEL_CONTAMINATION_BLOCKED');
    }
    const checked = await validateDraft(channelId, pDraft, parseValidSurahAyahRef);
    if (checked.error || checked.mode !== 'REFLECTION_ONLY' || checked.ref !== null) {
      return markFail(checked.error || 'RESERVE_REQUIRES_REFLECTION_ONLY', { reason: checked.reason || null });
    }
    const selectedTopic = String(pDraft.topic_ar || pDraft.title_ar).trim();
    const rep = detect14DayMeetingRepetition({
      today_primary_slot: { surah_ayah_ref: null, title_ar: pDraft.title_ar, topic_ar: selectedTopic },
    }, recentRepWindow);
    if (rep.repeated) {
      return markFail('ANTI_REPETITION_BLOCKED', { reasons: rep.reasons });
    }

    const draftedEvTags = Array.isArray(pDraft.seo?.youtube_tags) ? pDraft.seo.youtube_tags.filter(Boolean) : [];
    const seoT = extractAgt08SeoPackage([], {
      channelId,
      channelName: chRow.name || 'مساحة طمأنينة',
      pTamSeo: {
        ...(pDraft.seo || {}),
        youtube_tags: [
          ...draftedEvTags,
          ...(draftedEvTags.length < 4 ? evLiveAutoTags : []),
        ],
      },
      descriptionAr: pDraft.description_ar || '',
      topicAr: selectedTopic,
      titleAr: pDraft.title_ar || '',
      finalAyahRef: null,
    });
    const evBaseDesc = String(pDraft.description_ar || `${pDraft.title_ar} #مساحة_طمأنينة #shorts`).trim();
    const evNormPalette = normalizeEpisodePalette(pDraft.script?.palette);
    const finalEp = {
      format: 'short',
      title_ar: String(pDraft.title_ar).trim().slice(0, 90),
      hook_ar: String(pDraft.hook_ar || pDraft.title_ar).trim(),
      description_ar: sanitizeEpisodeDescriptionWithHashtags(evBaseDesc, seoT),
      pinned_comment_ar: String(pDraft.pinned_comment_ar || 'صلِّ على النبي ﷺ في التعليقات 🤍').trim(),
      script: {
        ...pDraft.script,
        ...(Object.keys(evNormPalette).length ? { palette: evNormPalette } : {}),
        topic_ar: selectedTopic,
        production_engine: pDraft.script.production_engine || 'engine_d_hybrid',
        visual_engine: pDraft.script.visual_engine || pDraft.script.production_engine || 'engine_d_hybrid',
        motion_mode: pDraft.script.motion_mode || 'arabic_kinetic_typography',
        font_family: pDraft.script.font_family || 'Cairo',
        thumbnail_style: pDraft.script.thumbnail_style || 'modern_minimal_clean',
        use_lip_sync: false,
        requires_gpu: false,
        music_allowed: false,
        illustrations_allowed: false,
        verse_mode: 'REFLECTION_ONLY',
        surah_ayah_ref: null,
        reciter_edition: null,
        pinned_comment_ar: String(pDraft.pinned_comment_ar || '').trim(),
        workday_provenance: {
          source: 'evergreen_reserve',
          replenished_on: targetDate,
          seo_source: seoT.source,
          ...(marwanEvBrief?.signal_ids?.length ? { marwan_competitor_signal_ids: marwanEvBrief.signal_ids } : {}),
        },
      },
    };

    await verifyFirstDraftLessonCompliance(db, {
      channelId,
      draftDate: targetDate,
      draftSourceId: idemKey,
      draftEpisode: finalEp,
      tagsTextAr: seoT.youtube_tags.join(' '),
    }).catch(() => null);

    finishDraft(finalEp.script, finalEp.format);
    const yppT = runYppMonetizationAudit({ channel: chRow, episode: { ...finalEp, seo: seoT }, recentTitles });
    if (!yppT.can_auto_publish || yppT.verdict !== 'MONETIZATION_SAFE') {
      return markFail('RESERVE_YPP_NOT_SAFE', { ypp_score: yppT.score, verdict: yppT.verdict });
    }

    // Independent live AGT-07 Sharia/YPP review (MUST produce real trace row for `evergreen_require_approval` trigger!)
    const review = await reviewStudioDraft(env, db, channelId, finalEp, [], fetchImpl);
    if (review?.error || review?.receipt?.decision !== 'APPROVE' || !review?.receipt?.trace_id) {
      return markFail(review?.error || 'AGT07_REVISION_REQUIRED', { notes: (review?.notes || []).slice(0, 3) });
    }
    const traceOk = await db.prepare(
      `SELECT 1 AS ok FROM omega_execution_traces
        WHERE execution_id = ? AND channel_id = ? AND employee_id = 'AGT-07'
          AND json_extract(actual_model_and_provider_json, '$.provider_returned') = 1 LIMIT 1`
    ).bind(review.receipt.trace_id, channelId).first().catch(() => null);
    if (!traceOk?.ok) {
      return markFail('RESERVE_AGT07_TRACE_PROOF_MISSING');
    }

    finalEp.script.workday_provenance.agt07_review = review.receipt;
    const epId = uid('EP');
    const assetAuditId = uid('OMG-EVGA');
    const scriptJson = JSON.stringify({ ...finalEp.script, generation_model: genRes.model, pinned_comment_ar: finalEp.pinned_comment_ar });
    const scriptShaBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptJson)));
    const scriptShaHex = [...scriptShaBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const commitIso = cairoNow().iso;
    const summary = {
      episode_id: epId,
      title_ar: finalEp.title_ar,
      assets_receipt: assetAuditId,
      agt07_trace_id: review.receipt.trace_id,
      generation_model: genRes.model,
      ypp_score: yppT.score,
      ready_count_after: currentReady + 1,
    };

    const committed = await db.batch([
      db.prepare(
        `INSERT INTO creator_episodes (
           id, channel_id, meeting_id, format, dialect, title_ar, hook_ar, description_ar,
           script_json, seo_json, ypp_score, ypp_verdict, ypp_report_json, publish_status,
           created_at, updated_at
         ) VALUES (?, ?, '', 'short', 'egyptian', ?, ?, ?, ?, ?, ?, 'MONETIZATION_SAFE', ?, 'evergreen_reserved', ?, ?)`
      ).bind(
        epId, channelId, finalEp.title_ar, finalEp.hook_ar, finalEp.description_ar,
        scriptJson, JSON.stringify(seoT), yppT.score, JSON.stringify(yppT), commitIso, commitIso,
      ),
      db.prepare(
        `INSERT INTO omega_audit_log (id, actor, action, channel_id, correlation_id, outcome, detail_json, created_at)
         VALUES (?, 'studio', 'EVERGREEN_ASSETS_AND_REPETITION_VERIFIED', ?, ?, 'PASS', ?, ?)`
      ).bind(
        assetAuditId, channelId, epId,
        JSON.stringify({ script_sha256: scriptShaHex, agt07_trace_id: review.receipt.trace_id, verse_mode: 'REFLECTION_ONLY', ypp_score: yppT.score }),
        commitIso,
      ),
      db.prepare(
        `INSERT INTO evergreen_reserve (channel_id, episode_id, status, approved_script_json, assets_receipt, approved_at)
         VALUES (?, ?, 'READY', ?, ?, ?)`
      ).bind(channelId, epId, scriptJson, assetAuditId, commitIso),
      db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ? AND status = 'IN_PROGRESS'`
      ).bind(JSON.stringify(summary), new Date().toISOString(), idemKey, corr),
    ]);

    if (!committed.every((r) => r.success === true && Number(r.meta?.changes) === 1)) {
      return markFail('RESERVE_ATOMIC_COMMIT_FAILED');
    }

    return { ok: true, status: 'EVERGREEN_RESERVE_REPLENISHED', ...summary };
  } catch (err) {
    return markFail('RESERVE_REPLENISH_EXCEPTION', { error: String(err?.message || err).slice(0, 140) });
  }
}

