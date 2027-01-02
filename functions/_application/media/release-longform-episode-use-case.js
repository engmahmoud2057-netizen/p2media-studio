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

import { buildChannelVoiceDirective, pickChannelVoiceSamples, spokenDialectMismatchNote } from '../../_domain/media/spoken-dialect-policy.js';
import { buildDynamicEngineMenuDirective, rotateEngineChoices } from '../../_domain/media/studio-engine-catalog.js';
import { firstShortPublicAtMs } from '../../_domain/media/shorts-first-policy.js';
import { recallSoundDesign } from '../../_domain/media/sound-design-policy.js';
import { writeLongformShotList } from './longform-shot-list-use-case.js';
import {
  parseChannelMissionContract,
  buildChannelMissionDirective,
  resolveChannelLongformPolicy,
} from '../../_domain/channel/mission-contract-policies.js';
import { detectSameDaySiblingWorldCollision } from '../../_domain/context/scoped-context-projector.js';
import { selectTopicRelevantCompetitorSeo } from '../../_domain/analytics/competitor-scout-policies.js';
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
  planLongformSagaWaves,
  extractLongformSagaContinuity,
  assembleLongformSagaDraft,
} from '../../_domain/media/longform-council-policy.js';
import {
  applyTargetedRevision,
  carryOverLongformProgress,
  dropSpokenSubtitleCopies,
  nextRevisionBase,
  shouldYieldLongformStep,
  longformReleaseKey,
} from '../../_domain/media/longform-progress-policy.js';
import { longformRunsOfDay } from './longform-daily-runs.js';
import { requestContext } from '../../_studio-transport.js';
import { loadRecent14DayTopicsAndVerses } from '../../_infrastructure/d1/repetition-repository.js';
import { hydrateEnvConfig } from '../../_omega-env-config.js';
import {
  createCorrelationId,
  publishOmegaEvent,
  recordOmegaEvidence,
} from '../../_omega-foundation.js';
import {
  getOmegaActivationState,
  runEpisodeLifecycleIntelligenceHook,
} from '../../_omega-live-orchestrator.js';
import { retrieveInstitutionalKnowledge } from '../../_omega-collective-brain.js';
import {
  createCreativeGenome,
  evaluateGenomeIndependently,
  scanFutureRadarSignals,
} from '../../_omega-creative-evolution.js';
import { assignEpisodeToOperationalExperiment } from '../../_omega-artificial-scientist.js';
import { recordAutonomousLearning } from '../../_omega-synapse-layer.js';
import { loadActiveBanditSummaryForPrompt, loadLatestSalmaFeedbackForAgents } from '../../_audience-intelligence.js';
import { verifyFirstDraftLessonCompliance } from '../../_omega-learning-verifier.js';
import {
  loadIndividualEmployeeMemories,
  recordEmployeeDecision,
} from '../../_autonomous-company.js';
import { buildVerifiedOperationalContextForDecisions } from '../../_omega-autonomous-institution.js';
import { transitionEpisodeState } from '../../_budget-controller.js';
import {
  analyzeAudiencePsychologyFromD1,
  evaluateAndEnrichEpisodePsychology,
  persistPsychologyHookTag,
} from '../../_omega-behavioral-psychology.js';
import {
  loadLatestMarwanCompetitorBrief,
  loadLatestMarwanLongformBrief,
  runDailyLongformCompetitorScout,
  loadLatestSalmaSelfAuditBrief,
  buildScalableHistoryForCritic,
} from '../../_omega-competitor-scout.js';
import {
  getEmployeeCraftBrief,
  getCouncilCraftDigest,
} from '../../_omega-employee-craft-library.js';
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

function buildTargetedRevisionPrompt({ chRow, missionDirectiveAr, base }) {
  const { title_ar, hook_ar, description_ar, pinned_comment_ar, script } = base.draft;
  const chapters = script.scenes.map((scene, i) => ({ chapter: i + 1, ...scene }));
  return `${IMMUTABLE_HARD_RED_LINES_AR}
أنتِ نور الكاتبة (AGT-04) مع مالك (AGT-15) في قناة «${chRow.name}». المراجعة رفضت النسخة دي من الحلقة الطويلة، وده تعديل جديد هيتراجع من الأول.
${missionDirectiveAr}
أسباب الرفض بالنص (عالجيها كلها):
- ${base.reasons.join('\n- ')}

الحلقة المرفوضة (اللهجة ${script.dialect || 'egyptian'}، وضع الآيات ${script.verse_mode || 'REFLECTION_ONLY'}):
${JSON.stringify({ title_ar, hook_ar, description_ar, pinned_comment_ar, chapters })}

رجّعي اللي اتغيّر بس. أي فصل أو حقل مش مذكور هيفضل زي ما هو حرفياً. الفصل المعدّل يفضل من 95 إلى 150 كلمة في \`voiceover\`.
JSON صالح فقط:
{"title_ar": "لو اتغيّر", "hook_ar": "لو اتغيّر", "description_ar": "لو اتغيّر", "pinned_comment_ar": "لو اتغيّر", "chapters": [{"chapter": 3, "voiceover": "النص الجديد كامل", "shots": "لو الرفض بسبب صورة أو صوت: قائمة لقطات الفصل كاملة بعد التصليح"}]}`;
}

const LONGFORM_POD_CRAFT_SPECS = Object.freeze([
  ['AGT-04', 250],
  ['AGT-05', 270],
  ['AGT-06', 230],
  ['AGT-08', 250],
  ['AGT-09', 190],
  ['AGT-12', 210],
  ['AGT-15', 250],
  ['AGT-16', 230],
]);

function buildLongformPodCraftDirective() {
  const parts = [];
  const appliedIds = [];
  for (const [empId, cap] of LONGFORM_POD_CRAFT_SPECS) {
    const b = getEmployeeCraftBrief(empId, { maxChars: cap })?.brief_ar;
    if (b) {
      parts.push(b);
      appliedIds.push(empId);
    }
  }
  return {
    applied_ids: appliedIds,
    directive_ar: parts.length
      ? `=== مرجعية وكتب الفريق التنفيذي المتخصص (${appliedIds.join(' · ')}) ===\n${parts.join('\n')}`
      : '',
  };
}

function buildCompactAudiencePsychHintAr(psychBrief) {
  if (!psychBrief || !psychBrief.ok) return '';
  const pains = Array.isArray(psychBrief.top_pain_points) ? psychBrief.top_pain_points.slice(0, 3) : [];
  if (!pains.length && !psychBrief.grounded_note_ar) return '';
  const lines = ['=== تحليل يوسف (AGT-16 — علم النفس السلوكي من تعليقات وأداء الجمهور الحقيقي) ==='];
  if (pains.length) {
    lines.push(`• أبرز التوترات النفسية الموثقة لدى الجمهور: ${pains.map((p) => `${p.label_ar} (${p.mentions} إشارة، أسلوب هوك: ${p.recommended_archetype})`).join(' | ')}`);
  }
  if (psychBrief.grounded_note_ar) {
    lines.push(`• ملاحظة ميدانية موثقة: ${String(psychBrief.grounded_note_ar).slice(0, 220)}`);
  }
  return lines.join('\n');
}

const REQUEST_CLOCK_MS = 104000;
const REQUEST_CALL_LIMIT = 40;
const PROGRESS_KEYS = ['mini_council', 'pitches_checkpoint', 'wave_2a_checkpoint', 'script_checkpoint', 'draft_checkpoint', 'revision_base', 'revision_round', 'carried_from'];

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
      `SELECT COUNT(*) AS cnt, SUM(publish_status IN ('rendering', 'qa_recheck_pending')) AS in_studio FROM creator_episodes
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
  // The day's two Shorts are up. A spare one, or one held for a fix, is not a reason to keep the long episode waiting.
  if (uploadedShortsToday >= 2 && !Number(pendingShortsRow?.in_studio || 0)) {
    return { ready: true, reason: 'DAILY_SHORTS_BOTH_UPLOADED', ...summary };
  }
  if (pendingShorts > 0) {
    return { ready: false, reason: 'SHORTS_STILL_IN_RENDER_OR_QA_QUEUE', ...summary };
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
  omegaLayersBriefAr = '',
  recentTitles = [],
  recentRepWindow = null,
  todaySiblings = [],
  priorNotes = [],
  engineMenuAr = '',
  engineChoices = rotateEngineChoices(''),
  savedPitchesCheckpoint = null,
  orderName = '',
  onFailure = null,
  beforeCritic = async () => null,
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
  const councilCraftDigest = getCouncilCraftDigest({ maxChars: 920 });
  const salmaCraftBrief = getEmployeeCraftBrief('AGT-03', { maxChars: 240 })?.brief_ar || '';

  // Stage 1A — 3 Distinct High-Watch-Hours Long-Form Pitches (Kareem + Marwan + Salma + Full Council Craft & 11-Layer Context — 100% Creative Freedom!)
  const pitchPrompt = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت المجلس المصغّر للتخطيط الإبداعي للحلقات الطويلة لقناة «${chRow?.name || channelId}»: كريم المخرج التنفيذي (AGT-01) + مروان رادار الفيديوهات الطويلة (AGT-02) + سلمى عالمة الاحتفاظ وساعات المشاهدة (AGT-03) + نادية استراتيجية الخوارزمية (AGT-13) + يوسف عالم النفس السلوكي (AGT-16).
${missionDirectiveAr}
${councilCraftDigest}
${salmaCraftBrief}
${radarBlock}
${salmaBrief?.brief_ar || ''}
${omegaLayersBriefAr || ''}
${engineMenuAr}
عناوين منشورة سابقاً (ممنوع تكرارها): ${recentTitles.slice(0, 15).join(' | ') || 'لا يوجد'}
${siblingBlock}${notesBlock}

المطلوب: اقتراح **3 أفكار حلقات طويلة (5–10 دقائق) مختلفة جذرياً عن بعضها — بحرية إبداعية كاملة 100%** في النوع والأسلوب والمحرك البصري واللهجة (مصري أو فصحى) بما يحقق هدف القناة الأساسي ويرفع ساعات المشاهدة و\`Suggested Videos\`.
قواعد الحرية والجودة:
1) **حرية مطلقة في نوع الحلقة (لا يوجد نوع مفروض!):** يمكنكم ابتكار أي شكل يخدم هدف القناة: قصة درامية/إنسانية عميقة، وثائقي تاريخي أو جغرافي، رحلة تفكر علمي/كوني، تحليل نفسي وإيماني، تدبر قرآني، استكشاف عادات ومعاملات حياتية، مقارنة فكرية، أو أي فورمات جديد تبتكرونه — **القيد الوحيد هو عدم التكرار وعدم «مطّ شورت قصير» أو كتابة وعظ إنشائي ممل!**
2) **حرية مطلقة في المحرك البصري والأسلوب (لا يوجد محرك إجباري!):** اختاروا لكل فكرة المحرك الذي يخدمها فعلاً من سجل المحركات أو الاستوديو (${engineChoices.engines.map((id) => `\`${id}\``).join('، ')}، أو أي محرك مضاف للقناة — بشرط الحشمة التامة: صفر وجوه/رؤوس/حيوانات/موسيقى).
3) كل فكرة من الـ 3 تكون في **عالم وأسلوب مختلف تماماً** وتملك قوساً سردياً طبيعياً من **${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول** يجعل المشاهد يكمل حتى الدقيقة الأخيرة.

أرجع JSON صالح فقط:
{
  "pitches": [
    {
      "title_ar": "عنوان فضولي عالي الـ CTR أقل من 68 حرف",
      "topic_ar": "شرح دقيق لموضوع الحلقة وزاويتها الأصلية ونوعها المختار بحرية",
      "hook_ar": "سؤال أو مشهد افتتاحي يخطف المشاهد في أول 10 ثوانٍ",
      "why_longform_not_stretched_short_ar": "لماذا تستحق الفكرة 5–10 دقائق فعلاً دون ملل أو مطّ؟",
      "chapter_outline_ar": ["الفصل 1: ...", "الفصل 2: ...", "الفصل 3: ...", "الفصل 4: ...", "الفصل 5: ...", "الفصل 6: ..."],
      "visual_angle_ar": "الرؤية البصرية والإخراجية الحرة والمحرك/الأسلوب الأنسب لهذه الحلقة",
      "recommended_engine": "اختر بحرية: ${engineChoices.engines.join(' | ')}",
      "inspired_by_longform_signal": "معرّف الإشارة أو أصلية 100%",
      "estimated_watch_hours_appeal_ar": "لماذا سيكمل المشاهد حتى الدقيقة الأخيرة؟"
    }
  ]
}`;

  let norm = null;
  let pitchModelUsed = '';
  if (Array.isArray(savedPitchesCheckpoint?.pitches) && savedPitchesCheckpoint.pitches.length >= 2) {
    norm = { ok: true, pitches: savedPitchesCheckpoint.pitches };
    pitchModelUsed = String(savedPitchesCheckpoint.pitch_model || 'checkpoint_resumed');
  } else {
    const pitchRes = await callGeminiCreator(env, pitchPrompt, {
      ...(fetchImpl ? { fetchImpl } : {}),
      db,
      channelId,
      employeeId: 'AGT-01',
      capability: 'longform_mini_council_pitch',
      orderName,
      onFailure,
      checkpointOnDualFailure: false,
      temperature: 0.78,
      jsonMode: true,
      thinkingLevel: 'low',
      maxTokens: 3200,
      preferredModels: CREATIVE_WRITER_MODELS,
      forbidGroq: true,
    });

    const pitchParsed = extractJsonSafe(pitchRes?.text);
    norm = normalizeMiniLongformPitches(pitchParsed);
    if (!pitchRes?.model || !norm.ok) {
      return {
        ok: false,
        approved: false,
        stage: 'pitch',
        code: pitchRes?.model ? norm.reason : 'MINI_COUNCIL_PITCH_LLM_FAILED',
        retryable: true,
        notes_ar: pitchRes?.model ? ['تعذر توليد 3 أفكار وثائقية متميزة من المجلس المصغّر.'] : [],
      };
    }
    pitchModelUsed = String(pitchRes.model);
    const yielded = await beforeCritic({ pitches: norm.pitches, pitch_model: pitchModelUsed });
    if (yielded) return { ok: false, approved: false, yielded };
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

قيّم كل فكرة بقسوة على 4 معايير لساعات المشاهدة (مع احترام حرية الفريق الكاملة في نوع الحلقة والمحرك البصري — لا تشترط وثائقياً أو محركاً بعينه):
1) هل تستحق فعلاً 5–10 دقائق بقوس سردي متعدد المراحل أم مجرد «شورت ممطوط»؟ (\`is_stretched_short\`)
2) هل هي وعظ إنشائي ممل يغلق منه المشاهد بعد دقيقة؟ (\`is_preachy_or_boring\`)
3) هل هي أصلية 100% وبعيدة عن أرشيف القناة وشورتَي اليوم؟
4) هل قوس الفصول (${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول) والأسلوب البصري المختار يرفعان متوسط مدة المشاهدة (AVD) والـ CTR فعلاً؟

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
    onFailure,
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
      pitch_model: pitchModelUsed,
      notes_ar: [],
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
    pitch_model: pitchModelUsed,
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
  const existingClaim = (await longformRunsOfDay(db, channelId, wdDate)).at(-1) || null;
  const releaseKey = existingClaim?.idempotency_key || longformReleaseKey(channelId, wdDate);

  let prior = extractJsonSafe(existingClaim?.response_json) || {};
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
  if (!existingClaim) {
    // An episode the team already approved and started writing continues the next day instead of being thrown away at midnight.
    const lastDay = await db.prepare(
      `SELECT idempotency_key, status, response_json, updated_at FROM omega_idempotency_keys
        WHERE scope = 'studio_longform_release' AND channel_id = ? AND idempotency_key < ?
        ORDER BY idempotency_key DESC LIMIT 1`
    ).bind(channelId, releaseKey).first().catch(() => null);
    prior = carryOverLongformProgress(lastDay, { today: wdDate }) || {};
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
        OR (omega_idempotency_keys.status = 'IN_PROGRESS' AND datetime(omega_idempotency_keys.updated_at) <= datetime('now', '-5 minutes'))`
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

  const progress = Object.fromEntries(PROGRESS_KEYS.filter((k) => prior[k]).map((k) => [k, prior[k]]));
  const startedAt = requestContext()?.start;
  let stepsDone = 0;
  const orderFor = (step) => `${releaseKey}:${prevRevisions}:${step}`;
  let providerFailure = null;
  const onFailure = (info) => { providerFailure = String(info?.error_code || '').slice(0, 80) || null; };

  const storeProgress = async (status, extra = {}) => db.prepare(
    `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
      WHERE idempotency_key = ? AND correlation_id = ?`
  ).bind(
    status,
    JSON.stringify({ slot: 'longform_daily', attempts: prevAttempts + 1, revision_attempts: prevRevisions, notes: prior.notes || [], ...progress, ...extra }),
    new Date().toISOString(), releaseKey, corr,
  ).run();
  const checkpoint = async (patch) => {
    Object.assign(progress, patch);
    await storeProgress('IN_PROGRESS').catch(() => {});
  };
  /** Ends this request between two model calls; the scheduler opens a new one that starts at the saved step. */
  const yieldIfShort = async () => {
    const remainingMs = Number.isFinite(startedAt) ? REQUEST_CLOCK_MS - (Date.now() - startedAt) : Infinity;
    const callsLeft = Number.isFinite(startedAt) ? REQUEST_CALL_LIMIT - requestContext().count : Infinity;
    if (!shouldYieldLongformStep({ remainingMs, callsLeft, stepsDone })) return null;
    await storeProgress('RETRYABLE_ERROR', { attempts: prevAttempts, code: 'LONGFORM_STEP_SAVED', retryAt: 0 });
    return { ok: true, in_progress: true, continue_now: true, slot: 'longform_daily', status: 'LONGFORM_STEP_SAVED' };
  };

  const deferLongform = async (reasonCode, { isContentRevision = false, extraNote = '', statePatch = {} } = {}) => {
    const nextRev = isContentRevision ? (prevRevisions + 1) : prevRevisions;
    const nextAtt = prevAttempts + 1;
    const terminal = nextRev >= MAX_REVISIONS || nextAtt >= PERSISTENT_TRANSIENT_MAX_ATTEMPTS;
    // A rejected text takes its shot list with it; a model that did not answer takes nothing.
    Object.assign(progress, isContentRevision ? { script_checkpoint: null } : {}, statePatch);
    await storeProgress(terminal ? 'COMPLETED_REJECTED' : 'RETRYABLE_ERROR', {
      revision_attempts: nextRev,
      code: reasonCode,
      ...(providerFailure ? { provider_failure: providerFailure } : {}),
      notes: [...new Set([...(Array.isArray(prior.notes) ? prior.notes.slice(-4) : []), extraNote].filter(Boolean))],
      retryAt: Date.now() + (isContentRevision ? 60000 : 240000),
      ...(terminal ? { error: { terminal: true, code: reasonCode } } : {}),
    });
    return { ok: false, retryable: !terminal, slot: 'longform_daily', status: reasonCode, attempts: nextAtt, revision_attempts: nextRev, ...(providerFailure ? { provider_failure: providerFailure } : {}) };
  };
  /** The rejected draft stays rejected. The writer corrects the named points in a new revision that is reviewed from scratch. */
  const reviseDraft = async (reasonCode, draft, reasons, extraNote) => {
    const base = nextRevisionBase(draft, reasons, progress.revision_round);
    return deferLongform(reasonCode, {
      isContentRevision: true,
      extraNote,
      statePatch: { wave_2a_checkpoint: null, draft_checkpoint: null, revision_base: base, revision_round: base?.round || 0 },
    });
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

    const lfMeetingId = `CMTG-PUB:${channelId}:${wdDate}`;
    const [
      recentRepWindow,
      recentEpsRes,
      todayEpsRes,
      occupiedSlotsRes,
      marwanBrief,
      salmaBrief,
      salmaAgentFeedback,
      indivMemories,
      banditBriefAr,
      freshOpCtx,
      collectiveKnowledge,
      futureRadarRes,
      preHook,
      audiencePsychBrief,
    ] = await Promise.all([
      loadRecent14DayTopicsAndVerses(db, channelId),
      db.prepare(`SELECT title_ar, script_json, qa_report_json, avg_pct_viewed FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 15`).bind(channelId).all().catch(() => ({ results: [] })),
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
      loadLatestSalmaFeedbackForAgents(db, {
        channelId,
        agentIds: ['AGT-01', 'AGT-04', 'AGT-05', 'AGT-06', 'AGT-08', 'AGT-12', 'AGT-15', 'AGT-16'],
      }).catch(() => []),
      loadIndividualEmployeeMemories(db, { channelId, limit: 8, excludeStudioRevisions: true, diversifyByEmployee: true }).catch(() => []),
      loadActiveBanditSummaryForPrompt(db, { channelId }).catch(() => ''),
      buildVerifiedOperationalContextForDecisions(db, env, { channelId, includeLiveTrends: false }).catch(() => null),
      retrieveInstitutionalKnowledge(db, {
        channelId,
        queryAr: `${chRow.name || channelId} حلقة طويلة ساعات مشاهدة احتفاظ هوك سيرة تأمل`,
        topK: 3,
        includeCompanyWide: false,
      }).catch(() => []),
      scanFutureRadarSignals(db, { env, channelId, correlationId: corr }).catch(() => ({ signals: [] })),
      runEpisodeLifecycleIntelligenceHook(db, env, {
        stage: 'pre_generate',
        channelId,
        meetingId: lfMeetingId,
        targetEmployeeId: 'AGT-04',
        taskQueryAr: `${chRow.name || channelId} حلقة طويلة احتفاظ ساعات مشاهدة هوك شرعي`,
        correlationId: corr,
      }).catch(() => ({ promptHintAr: '', prompt_hint_ar: '' })),
      analyzeAudiencePsychologyFromD1(db, { channelId, limit: 15 }).catch(() => null),
    ]);

    const recentTitles = (recentEpsRes?.results || []).map((r) => r.title_ar).filter(Boolean);
    const todaySiblings = (todayEpsRes?.results || []).map((r) => {
      const sc = extractJsonSafe(r.script_json) || {};
      return { title_ar: r.title_ar, topic_ar: sc.topic_ar || r.title_ar, hook_ar: r.hook_ar || '', script: sc };
    });

    // Strict channel-isolated L02 + L03 + L05 + L09 + L10 + AGT-16 context assembly ($0.00, zero cross-channel bleed!)
    const safeKnowledge = (Array.isArray(collectiveKnowledge) ? collectiveKnowledge : [])
      .filter((k) => k?.scope_type === 'CHANNEL' && k?.channel_id === channelId && !detectCrossChannelContamination(channelId, JSON.stringify(k)).contaminated)
      .slice(0, 3);
    const safeIndivMems = (Array.isArray(indivMemories) ? indivMemories : [])
      .filter((m) => !String(m?.evidence_source || '').startsWith('studio-revision:') && !detectCrossChannelContamination(channelId, m?.lesson_ar || '').contaminated)
      .slice(0, 8);
    const safeSalmaFb = (Array.isArray(salmaAgentFeedback) ? salmaAgentFeedback : [])
      .filter((f) => f?.actionable_recommendation_ar && !detectCrossChannelContamination(channelId, f.actionable_recommendation_ar).contaminated)
      .slice(0, 8);
    const safeFutureSignals = (Array.isArray(futureRadarRes?.signals) ? futureRadarRes.signals : [])
      .filter((s) => !detectCrossChannelContamination(channelId, JSON.stringify(s)).contaminated)
      .slice(0, 3);
    const preHookHintAr = String(preHook?.promptHintAr || preHook?.prompt_hint_ar || '').trim().slice(0, 900);
    const freshMetricsBriefAr = freshOpCtx
      ? `حالة القناة الموثقة الآن (L09، حداثة: ${freshOpCtx.telemetry_freshness?.status || 'UNKNOWN'}): المشتركون=${freshOpCtx.subscribers?.value ?? '—'} | مشاهدات 28ي=${freshOpCtx.views_28d?.value ?? 'PENDING_DATA'} | الاحتفاظ=${freshOpCtx.avg_pct_viewed?.value ?? 'PENDING_DATA'}% | CTR الرسمي=${freshOpCtx.official_ctr?.status === 'MEASURED' ? `${freshOpCtx.official_ctr.value}%` : 'PENDING_DATA'}${freshOpCtx.tomorrow_focus_from_eod ? ` | تركيز اليوم: ${String(freshOpCtx.tomorrow_focus_from_eod).slice(0, 140)}` : ''}`
      : '';
    const salmaAgentBriefAr = safeSalmaFb.length
      ? `توصيات سلمى (AGT-03 / L09) الموجهة لكل موظف من بيانات الجمهور:\n${safeSalmaFb.map((f) => `- [${f.target_agent_id}]: ${String(f.actionable_recommendation_ar).slice(0, 140)}`).join('\n')}${banditBriefAr || ''}`
      : (banditBriefAr || '');
    const indivMemBriefAr = safeIndivMems.length
      ? `ذاكرة الموظفين الفردية المعتمدة (L02):\n${safeIndivMems.map((m) => `- [${m.employee_id}]: ${String(m.lesson_ar).slice(0, 140)}`).join('\n')}`
      : '';
    const collectiveKnowledgeBriefAr = safeKnowledge.length
      ? `العقل الجمعي والمعرفة المؤسسية للقناة (L02):\n${safeKnowledge.map((k) => `- [${k.knowledge_class || 'KNOWLEDGE'}] ${String(k.title_ar || '').slice(0, 70)}: ${String(k.content_ar || '').slice(0, 140)}`).join('\n')}`
      : '';
    const futureRadarBriefAr = safeFutureSignals.length
      ? `رادار المستقبل والتطور الإبداعي (L03):\n${safeFutureSignals.map((s) => `- ${String(s.title_ar || s.signal_ar || s.topic_ar || s.summary_ar || '').slice(0, 140)}`).filter((x) => x.length > 3).join('\n')}`
      : '';
    const audiencePsychHintAr = buildCompactAudiencePsychHintAr(audiencePsychBrief);
    const omegaLayersBriefAr = [
      freshMetricsBriefAr,
      salmaAgentBriefAr,
      audiencePsychHintAr,
      collectiveKnowledgeBriefAr,
      indivMemBriefAr,
      futureRadarBriefAr,
      preHookHintAr ? `=== طبقات SYNAPSE v2 (L05) + FRACTAL (L10) المعتمدة ===\n${preHookHintAr}` : '',
    ].filter(Boolean).join('\n').slice(0, 2600);

    const missionContract = parseChannelMissionContract(chRow);
    const voiceSamples = pickChannelVoiceSamples((recentEpsRes?.results || []).map((r) => ({ script: extractJsonSafe(r.script_json) || {} })));
    const missionDirectiveAr = [buildChannelMissionDirective(missionContract), buildChannelVoiceDirective(missionContract.dialect, voiceSamples)].filter(Boolean).join('\n');
    const engineChoices = rotateEngineChoices(wdDate);
    const activeRadarBrief = marwanLongformBrief || marwanBrief;
    const unifiedContract = buildUnifiedVisualVoiceContractDirective({
      marwanBrief: activeRadarBrief,
      salmaBriefAr: salmaBrief?.brief_ar || '',
      recentStyleRows: recentEpsRes?.results || [],
      channelId,
      format: 'long',
      channelBible: chRow,
    });

    // Step 1 — Mini Long-Form Council (3 Distinct Pitches + Independent Khalid AGT-14 Binding Veto, Checkpointed in D1!)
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
        engineChoices,
        marwanLongformBrief,
        marwanShortBrief: marwanBrief,
        salmaBrief,
        omegaLayersBriefAr,
        recentTitles,
        recentRepWindow,
        todaySiblings,
        priorNotes: prior.notes || [],
        engineMenuAr: unifiedContract.directive_ar,
        savedPitchesCheckpoint: prior.pitches_checkpoint || null,
        orderName: orderFor('pitch'),
        onFailure,
        beforeCritic: async (pitches) => {
          stepsDone += 1;
          await checkpoint({ pitches_checkpoint: pitches });
          return yieldIfShort();
        },
        fetchImpl,
      });
      if (mcRes.yielded) return mcRes.yielded;
      if (!mcRes.approved) {
        const isVetoRevision = ['KHALID_LONGFORM_VETO_ALL', 'KHALID_OR_DETERMINISTIC_ALL_REJECTED', 'INSUFFICIENT_DISTINCT_DOCUMENTARY_PITCHES'].includes(mcRes.code);
        const preservePitchesCheckpoint = (mcRes.code === 'KHALID_CRITIQUE_LLM_FAILED' && Array.isArray(mcRes.pitches) && mcRes.pitches.length >= 2)
          ? { pitches: mcRes.pitches, pitch_model: mcRes.pitch_model || '' }
          : null;
        return await deferLongform(mcRes.code || 'MINI_COUNCIL_FAILED', {
          isContentRevision: isVetoRevision,
          extraNote: (mcRes.notes_ar || []).join(' | '),
          statePatch: { mini_council: null, pitches_checkpoint: preservePitchesCheckpoint },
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
      stepsDone += 1;
      await checkpoint({ mini_council: miniCouncil, pitches_checkpoint: null });
      const paused = await yieldIfShort();
      if (paused) return paused;
    }

    const winningPitch = miniCouncil.winning_pitch;
    let seoTimer = null;
    const liveSeo = await Promise.race([
      researchLiveTagsAndHashtags(env, {
        topicAr: winningPitch?.topic_ar || winningPitch?.title_ar || 'قصص السيرة والتأمل الإيماني',
        titleAr: winningPitch?.title_ar || '',
        channel: chRow,
        dialect: missionContract.dialect || 'egyptian',
        format: 'long',
        skipAiSeo: true,
        db,
        enableOAuthCompetitorMining: true,
      }).catch(() => null),
      new Promise((resolve) => { seoTimer = setTimeout(() => resolve(null), 4500); }),
    ]).finally(() => { if (seoTimer) clearTimeout(seoTimer); });
    const topicCompSeo = selectTopicRelevantCompetitorSeo({
      topicAr: winningPitch?.topic_ar || '',
      titleAr: winningPitch?.title_ar || '',
      ownChannelName: chRow.name || '',
      liveCompetitorTags: liveSeo?.competitor_tags || [],
      liveCompetitorHashtags: liveSeo?.competitor_hashtags || [],
      liveChannelTitles: liveSeo?.competitor_channel_titles || [],
      marwanItems: [
        ...(marwanLongformBrief?.items || []),
        ...(marwanBrief?.items || []),
      ],
    });
    const compHashtags = topicCompSeo.competitor_hashtags;
    const compTags = topicCompSeo.competitor_tags
      .filter((t) => !detectCrossChannelContamination(channelId, t).contaminated);
    const podCraft = buildLongformPodCraftDirective();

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
      winningPitch.visual_angle_ar ? `• الرؤية البصرية للمحرك (${winningPitch.recommended_engine || (lfPolicy.preferred_engine || 'engine_d_hybrid')}): ${winningPitch.visual_angle_ar}` : '',
      miniCouncil.khalid_summary_ar ? `• حكم خالد (AGT-14): ${miniCouncil.khalid_summary_ar}` : '',
      (miniCouncil.required_structural_fixes_ar || []).length
        ? `• تعديلات خالد الإلزامية في الكتابة والإخراج:\n  - ${miniCouncil.required_structural_fixes_ar.join('\n  - ')}`
        : '',
    ].filter(Boolean).join('\n');

    // Runs on a fresh draft and on one saved on an earlier day: today's Shorts did not exist when that one was written.
    const findCollision = (ep, topicAr, verseRef) => {
      const repCheck = detect14DayMeetingRepetition(
        { today_primary_slot: { surah_ayah_ref: verseRef, title_ar: ep.title_ar, topic_ar: topicAr } },
        recentRepWindow,
      );
      const sibling = todaySiblings.find((sib) =>
        detectSameDaySiblingWorldCollision({ title_ar: ep.title_ar, topic_ar: topicAr, hook_ar: ep.hook_ar, script: ep.script }, sib).collided
      );
      if (sibling) return `الفكرة تتشابه مع حلقة شورت اليوم («${sibling.title_ar}») — ابتكر موضوعاً وعالماً وثائقياً مختلفاً تماماً.`;
      return repCheck.repeated ? `تجنب تكرار مواضيع/آيات آخر 14 يوماً (${(repCheck.reasons || []).join(', ')}).` : '';
    };
    const dropIdea = (extraNote) => deferLongform('ANTI_REPETITION_BLOCKED', {
      isContentRevision: true,
      extraNote,
      statePatch: { mini_council: null, wave_2a_checkpoint: null, draft_checkpoint: null, revision_base: null, revision_round: 0 },
    });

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
      const collision = prior.carried_from ? findCollision(finalEp, finalEp.script.topic_ar, finalEp.script.surah_ayah_ref) : '';
      if (collision) return await dropIdea(collision);
    } else {
      const saveScript = (text, corrections) => checkpoint({ wave_2a_checkpoint: null, script_checkpoint: { draft: text, genModelUsed, corrections } });
      let draft = progress.script_checkpoint?.draft || null;
      if (draft) {
        genModelUsed = String(progress.script_checkpoint.genModelUsed || 'script_resumed');
      } else if (progress.revision_base) {
        const base = progress.revision_base;
        const revisionRes = await callGeminiCreator(env, buildTargetedRevisionPrompt({ chRow, missionDirectiveAr, base }), {
          ...(fetchImpl ? { fetchImpl } : {}),
          db,
          channelId,
          employeeId: 'AGT-04',
          capability: 'production_workday_episode_release',
          orderName: orderFor('revision'),
          checkpointOnDualFailure: false,
          temperature: 0.5,
          jsonMode: true,
          thinkingLevel: 'low',
          maxTokens: 4096,
          preferredModels: CREATIVE_WRITER_MODELS,
          forbidGroq: true,
          onFailure,
        });
        const patch = extractJsonSafe(revisionRes?.text);
        if (!revisionRes?.model || !patch) return await deferLongform('LLM_CALL_FAILED_REVISION');
        const revised = applyTargetedRevision(base, patch);
        if (!revised.ok) {
          return await deferLongform('REVISION_WITHOUT_CHANGES', {
            isContentRevision: true,
            extraNote: base.reasons.join(' | '),
            statePatch: { revision_base: null, revision_round: 0 },
          });
        }
        stepsDone += 1;
        draft = revised.draft;
        genModelUsed = revisionRes.model;
      }
      if (!draft) {
        const wavePlan = planLongformSagaWaves(winningPitch, lfPolicy);
        const act1OutlineStr = wavePlan.act1_outlines.map((c, idx) => `${idx + 1}) ${c}`).join(' | ');
        const act2OutlineStr = wavePlan.act2_outlines.map((c, idx) => `${wavePlan.act1_count + idx + 1}) ${c}`).join(' | ');

        // Stage 2A (Multi-Wave Saga v2): Packaging + Act I (chapters 1..act1_count) — bounded ~1,800-2,400 output tokens!
        let wave2a = (prior.wave_2a_checkpoint?.wave2a?.title_ar && Array.isArray(prior.wave_2a_checkpoint?.wave2a?.script?.scenes) && prior.wave_2a_checkpoint.wave2a.script.scenes.length >= 2)
          ? prior.wave_2a_checkpoint.wave2a
          : null;
        let wave2aResumed = Boolean(wave2a);
        if (wave2a) {
          genModelUsed = String(prior.wave_2a_checkpoint.genModelUsed || 'wave2a_resumed');
        } else {
          const prompt2a = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت الفريق الإبداعي المتكامل لقناة «${chRow.name}» (${chRow.handle}): نور الكاتبة (AGT-04) + يارا المصممة (AGT-05) + فارس مخرج الصوت (AGT-06) + آدم خبير الـ SEO (AGT-08) + جنى مهندسة المجتمع (AGT-09) + مازن محرر الإيقاع (AGT-12) + مالك المخرج السينمائي (AGT-15) + يوسف عالم النفس السلوكي (AGT-16).
${missionDirectiveAr}
${miniCouncilMandateBlock}
${marwanLongformBrief?.brief_ar || marwanBrief?.brief_ar || ''}
${salmaBrief?.brief_ar || ''}
${omegaLayersBriefAr || ''}
${(compHashtags.length || compTags.length) ? `إشارات SEO موضوعية مطابقة لموضوع هذه الحلقة من منافسين صاعدين (للاستلهام الموضوعي فقط لتقوية Suggested Videos — اختر منها ما يطابق موضوع حلقة اليوم فقط وممنوع نقل تاج/هاشتاج لموضوع مختلف أو اسم قناة/سلسلة منافسة وبدون #shorts):${compHashtags.length ? ` هاشتاجات ${compHashtags.join(' ')}` : ''}${compTags.length ? ` | تاجات ${JSON.stringify(compTags)}` : ''}` : ''}
${unifiedContract.directive_ar}
${podCraft.directive_ar}
عناوين سابقة ممنوع تكرارها: ${recentTitles.slice(0, 12).join(' | ') || 'لا يوجد'}${siblingBlock}${priorNotesBlock}

المطلوب (الموجة الأولى 2A من بناء الحلقة الطويلة — \`format: "long"\` أبعاد 16:9 أفقية \`1920x1080\`، إجمالي الحلقة ${wavePlan.total_chapters} فصول بمدة ${lfPolicy.target_minutes_min}–${lfPolicy.target_minutes_max} دقائق):
اكتبي **التغليف الكامل للحلقة + فصول النصف الأول فقط (الفصول 1 إلى ${wavePlan.act1_count} من أصل ${wavePlan.total_chapters})**: ${act1OutlineStr}.
*(ستُكتب فصول النصف الثاني ${wavePlan.act1_count + 1} إلى ${wavePlan.total_chapters} في الموجة التالية 2B تلقائياً بنفس الصوت والهوية لضمان أعلى عمق وسرعة بدون قص!)*
قواعد الموجة الأولى (2A):
1) اكتبي **${wavePlan.act1_count} فصول سردية عميقة في \`scenes\`**؛ كل فصل يمثّل دقيقة تقريباً (**95 إلى 150 كلمة عربية غنية ومشوّقة في \`voiceover\`**).
2) لكل فصل ضع \`"chapter_title_ar"\` جذاب (2–5 كلمات لبناء فصول يوتيوب \`00:00\` تلقائياً). الصور والأصوات ليها خطوة لوحدها بعد ما الكلام يخلص (قائمة اللقطات)، فاكتبي كلام يتشاف: أماكن وأشياء وأفعال بتحصل قدام العين. ترجمة الشاشة بتتكتب تلقائياً من \`voiceover\`، فماتكرريهاش؛ ضيفي \`on_screen_subtitle_ar\` بس لو عايزة نص مختلف عن المنطوق.
3) التزم بضوابط الشرع والدقة التاريخية: صفر موسيقى (\`music_allowed: false\`)، صفر أحاديث ضعيفة، وفي القصص التاريخية والسيرة التزم بالثابت في المصادر الموثوقة ولا تخترع أعماراً أو تواريخ رقمية غير مؤكدة. في \`REFLECTION_ONLY\` اترك \`surah_ayah_ref: null\` بدون كتابة آيات في \`voiceover\` (أو في \`AYAH_ANCHORED\` اجعل فصل الآية \`is_quran_recitation: true, voiceover: "", reciter_edition: "ar.alafasy"\` برقم \`سورة:آية\` دقيق).
4) غلاف يوتيوب عريض 16:9 (\`1280x720\`) عالي الـ CTR في \`thumbnail_flux_prompt_en\` + \`thumbnail_hook_ar\` (2–4 كلمات خاطفة) + هاشتاجات بحثية قوية **بدون \`#shorts\`**.

أرجع JSON صالح فقط:
{
  "format": "long",
  "dialect": "egyptian | fusha",
  "dialect_reason_ar": "لو اخترتوا فصحى: السبب، وإلا فاضي",
  "topic_ar": "${winningPitch.topic_ar.replace(/"/g, '')}",
  "release_decision": "APPROVE",
  "title_ar": "عنوان فضولي عميق عالي الـ CTR أقل من 68 حرف",
  "hook_ar": "افتتاحية تخطف المشاهد في أول 5 ثوانٍ",
  "description_ar": "وصف غني للحلقة مع إفصاح صريح لو القصة تمثيلية رمزية",
  "pinned_comment_ar": "سؤال عميق للنقاش في التعليقات مع الصلاة على النبي ﷺ",
  "seo": {
    "youtube_tags": ["10 إلى 14 كلمة بحثية دقيقة مرتبطة بموضوع الحلقة"],
    "youtube_hashtags": ["#وسم_بحث_1", "#وسم_بحث_2", "#مساحة_طمأنينة"]
  },
  "sharia_review": {"passed": true, "notes_ar": "مراجعة المصادر والضوابط الشرعية"},
  "script": {
    "production_engine": "${winningPitch.recommended_engine || engineChoices.engines.join(' / ')}",
    "series_brand_ar": "اسم سلسلة اختياري أو اسم القناة (≤24 حرف)",
    "dialect": "egyptian | fusha",
    "voice_name": "اسم الصوت المختار بحرية من أصوات Gemini الـ 30 حسب روح الحلقة",
    "voice_acting_style_en": "Free English voice-acting direction tailored by Fares (AGT-06) to this episode's mood",
    "font_family": "اختر بحرية أي خط Google Fonts عربي (مثل Amiri | Alexandria | Cairo | Tajawal | El Messiri | Changa | Readex Pro | Reem Kufi | Beiruti | IBM Plex Sans Arabic)",
    "palette": {"bg": "#RRGGBB", "accent": "#RRGGBB", "text": "#RRGGBB"},
    "color_grade": "natural_clean | warm_amber | cool_night | daylight_clean | high_contrast | soft_film | none",
    "thumbnail_style": "اختر أسلوب غلاف 16:9 بحرية",
    "thumbnail_text_position": "top | center | bottom (طابقيه مع الفراغ في thumbnail_flux_prompt_en)",
    "thumbnail_text_align": "right | center | left",
    "thumbnail_text_hex": "#RRGGBB (لون خط عنوان الغلاف بحرية كاملة ليناسب تباين الخلفية)",
    "thumbnail_hook_ar": "2 إلى 4 كلمات للغلاف 16:9",
    "thumbnail_flux_prompt_en": "16:9 widescreen cinematic cover artwork in English (no faces/heads/animals, clean negative space, no text)",
    "recommended_publish_time_cairo": "HH:MM (ساعة النشر الأنسب للجمهور بتوقيت القاهرة بحرية 24 ساعة)",
    "verse_mode": "REFLECTION_ONLY",
    "surah_ayah_ref": null,
    "music_allowed": false,
    "illustrations_allowed": false,
    "scenes": [
      {
        "scene_role": "chapter_1_hook",
        "chapter_title_ar": "عنوان الفصل الأول",
        "voice_name": "نفس الصوت المختار بحرية أعلاه",
        "locked_voice": "نفس الصوت المختار بحرية أعلاه",
        "voice_acting_style_en": "Performance note for this chapter",
        "on_screen_title_ar": "عنوان الفصل الأول",
        "voiceover": "نص سردي غني من 95 إلى 150 كلمة لهذا الفصل..."
      }
    ]
  }
}`;

          const genRes2a = await callGeminiCreator(env, prompt2a, {
            ...(fetchImpl ? { fetchImpl } : {}),
            db,
            channelId,
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            orderName: orderFor('2a'),
            checkpointOnDualFailure: false,
            temperature: 0.72,
            jsonMode: true,
            thinkingLevel: 'low',
            maxTokens: 4096,
            preferredModels: CREATIVE_WRITER_MODELS,
            forbidGroq: true,
            onFailure,
          });

          wave2a = extractJsonSafe(genRes2a?.text);
          if (!genRes2a?.model || !wave2a?.title_ar || !Array.isArray(wave2a?.script?.scenes) || wave2a.script.scenes.length < 2) {
            return await deferLongform('LLM_CALL_FAILED', { statePatch: { wave_2a_checkpoint: null } });
          }
          genModelUsed = genRes2a.model;
          stepsDone += 1;
        }

        // Zero-Regression Short-Circuit: if Wave 2A already produced all >=chapters_min chapters cleanly, skip Wave 2B!
        const minRequiredChapters = Math.max(5, Number(lfPolicy.chapters_min || 6));
        if (wave2a.script.scenes.length >= minRequiredChapters) {
          draft = wave2a;
        } else {
          // Persist Wave 2A checkpoint immediately so any transient Stage 2B error resumes straight at Wave 2B!
          if (!wave2aResumed) await checkpoint({ wave_2a_checkpoint: { wave2a, genModelUsed } });
          const paused = await yieldIfShort();
          if (paused) return paused;

          const continuity = extractLongformSagaContinuity(wave2a.script.scenes);
          const lockedVoice = String(wave2a.script?.voice_name || 'Charon').trim();
          const lockedDialect = String(wave2a.script?.dialect || wave2a.dialect || 'egyptian').trim();
          const lockedEngine = String(wave2a.script?.production_engine || winningPitch.recommended_engine || (lfPolicy.preferred_engine || 'engine_d_hybrid')).trim();
          const prompt2b = `${IMMUTABLE_HARD_RED_LINES_AR}
أنت نور الكاتبة (AGT-04) + مالك المخرج السينمائي (AGT-15) لقناة «${chRow.name}».
${buildChannelVoiceDirective(lockedDialect, voiceSamples)}
هذه هي **الموجة الثانية والأخيرة (2B)** لاستكمال نفس الحلقة الطويلة بدون أي تكرار للفصول السابقة:
• العنوان المثبّت: «${wave2a.title_ar}»
• الموضوع: ${wave2a.topic_ar || winningPitch.topic_ar}
• اللهجة المثبّتة: \`${lockedDialect}\` | الصوت المثبّت: \`${lockedVoice}\` | المحرك المثبّت: \`${lockedEngine}\` | وضع الآيات: \`${wave2a.script?.verse_mode || 'REFLECTION_ONLY'}\`
• الفصول المكتوبة بالفعل في النصف الأول (ممنوع تكرارها): ${continuity.act1_chapter_titles_ar.join(' ← ')}
• نهاية آخر جملة في النصف الأول للاستكمال السلس: «${continuity.last_voiceover_tail_ar}»
• الفصول المطلوب كتابتها الآن (${wavePlan.act2_count} فصول متبقية بالترتيب حتى الخاتمة العميقة): ${act2OutlineStr}
${(miniCouncil.required_structural_fixes_ar || []).length ? `• تعديلات خالد (AGT-14) الملزمة: ${miniCouncil.required_structural_fixes_ar.join(' | ')}` : ''}

قواعد الموجة الثانية (2B):
1) اكتبي **${wavePlan.act2_count} فصول سردية عميقة في \`scenes\`**؛ كل فصل **95 إلى 150 كلمة عربية** متصلة عضوياً بما قبله وتُغلق الحلقة بخاتمة مؤثرة غير وعظية (بدون قفز أو تلخيص سريع).
2) حافظي على نفس الصوت (\`${lockedVoice}\`) ولكل فصل \`chapter_title_ar\`. الصور والأصوات ليها خطوة لوحدها بعد الكلام. ترجمة الشاشة بتتكتب تلقائياً من \`voiceover\`، فماتكرريهاش؛ ضيفي \`on_screen_subtitle_ar\` بس لو عايزة نص مختلف عن المنطوق.
3) الدقة التاريخية والشرعية: التزمي بالثابت في المصادر الموثوقة ولا تخترعي أعماراً أو تواريخ رقمية غير مؤكدة؛ وفي \`REFLECTION_ONLY\` لا تكتبي آيات داخل \`voiceover\`.

أرجع JSON صالح فقط بهذا الشكل:
{
  "scenes": [
    {
      "scene_role": "chapter_${wavePlan.act1_count + 1}",
      "chapter_title_ar": "عنوان الفصل التالي",
      "voice_name": "${lockedVoice}",
      "locked_voice": "${lockedVoice}",
      "voice_acting_style_en": "Performance direction matching Act I",
      "on_screen_title_ar": "عنوان الفصل",
      "voiceover": "نص سردي غني من 95 إلى 150 كلمة يكمل القصة حتى الخاتمة..."
    }
  ]
}`;

          const genRes2b = await callGeminiCreator(env, prompt2b, {
            ...(fetchImpl ? { fetchImpl } : {}),
            db,
            channelId,
            employeeId: 'AGT-04',
            capability: 'production_workday_episode_release',
            orderName: orderFor('2b'),
            checkpointOnDualFailure: false,
            temperature: 0.7,
            jsonMode: true,
            thinkingLevel: 'low',
            maxTokens: 4096,
            preferredModels: CREATIVE_WRITER_MODELS,
            forbidGroq: true,
            onFailure,
          });

          const wave2b = extractJsonSafe(genRes2b?.text);
          const assembled = assembleLongformSagaDraft(wave2a, wave2b, { winningPitch, lfPolicy });
          if (!genRes2b?.model || !assembled.ok || !assembled.draft) {
            return await deferLongform('LLM_CALL_FAILED_STAGE_2B');
          }
          stepsDone += 1;
          draft = assembled.draft;
          genModelUsed = genModelUsed === genRes2b.model ? genModelUsed : `${genModelUsed}+${genRes2b.model}`;
        }
      }
      draft.format = 'long';
      draft.script.scenes = dropSpokenSubtitleCopies(draft.script.scenes);

      // Measure non-recurrence of prior verified lessons on Long-Form first drafts ($0.00, fail-open!)
      await verifyFirstDraftLessonCompliance(db, {
        channelId,
        draftDate: wdDate,
        draftSourceId: `${releaseKey}:draft`,
        draftEpisode: draft,
        tagsTextAr: [...(draft?.seo?.youtube_tags || []), ...(draft?.seo?.youtube_hashtags || [])].join(' '),
      }).catch(() => null);

      const scenes = draft.script.scenes;
      totalWords = scenes.reduce((acc, s) => acc + (s?.is_quran_recitation ? 35 : countArabicWords(s?.voiceover || '')), 0);
      if (scenes.length < 5 || totalWords < 420) {
        return await deferLongform('LONGFORM_SCRIPT_TOO_SHORT', {
          isContentRevision: true,
          extraNote: `النص الحالي قصير جداً (${scenes.length} فصول، ${totalWords} كلمة فقط) — يجب أن يكون ${lfPolicy.chapters_min}–${lfPolicy.chapters_max} فصول بإجمالي 620–1150 كلمة لتحقيق فيديو وثائقي 5–10 دقائق.`,
          statePatch: { wave_2a_checkpoint: null, draft_checkpoint: null, revision_base: null, revision_round: 0 },
        });
      }

      // Asked once: the team chose Egyptian but the narration came back formal. It never blocks an episode twice.
      const dialectNote = progress.revision_round ? null : spokenDialectMismatchNote(draft);
      if (dialectNote) return await reviseDraft('SPOKEN_DIALECT_MISMATCH', draft, [dialectNote], dialectNote);
      const checked = await validateDraft(channelId, draft, parseValidSurahAyahRef);
      if (checked.error) {
        const note = `اضبط ضابط الآيات بدقة (${checked.error}): إما REFLECTION_ONLY بدون أي آية، أو AYAH_ANCHORED بتلاوة بشرية معتمدة.`;
        return await reviseDraft(checked.error, draft, [note], note);
      }

      const selectedTopic = String(draft.topic_ar || winningPitch.topic_ar || draft.title_ar).trim();
      const collision = findCollision(draft, selectedTopic, checked.ref);
      if (collision) return await dropIdea(collision);

      // Step 2C — every chapter of the accepted text becomes a list of shots with its own sounds.
      const shotList = await writeLongformShotList({
        env, db, fetchImpl, channelId, chRow, draft, onFailure, orderName: orderFor('shots'),
        corrections: Number(progress.script_checkpoint?.corrections || 0),
        sources: engineChoices.sources,
        engineMenuAr: buildDynamicEngineMenuDirective({ channelId, format: 'long', channelBible: chRow }),
        soundMemoryAr: recallSoundDesign(recentEpsRes?.results),
        pause: async () => {
          if (stepsDone && !progress.script_checkpoint) await saveScript(draft, 0);
          return yieldIfShort();
        },
        save: async (withShots, corrections) => {
          stepsDone += 1;
          await saveScript(withShots, corrections);
        },
      });
      if (shotList.paused) return shotList.paused;
      if (shotList.failed) return await deferLongform('LLM_CALL_FAILED_SHOT_LIST');
      draft = shotList.draft;
      const chaptersOnOnePicture = shotList.chaptersLeft;

      const blob = `${draft.title_ar} ${draft.hook_ar || ''} ${draft.description_ar || ''} ${JSON.stringify(draft.script.scenes)}`;
      if (detectCrossChannelContamination(channelId, blob)?.contaminated) {
        return await deferLongform('CROSS_CHANNEL_CONTAMINATION_BLOCKED', {
          isContentRevision: true,
          extraNote: 'أزل أي إشارة أو كلمة تخص قناة أخرى.',
          statePatch: { wave_2a_checkpoint: null, draft_checkpoint: null, revision_base: null, revision_round: 0 },
        });
      }
      const modesty = detectReligiousModestyViolation(draft, { channelId });
      if (modesty?.blocked) {
        const note = `التزم بضابط الحشمة الشرعية الكامل في كل الأوصاف البصرية. الألفاظ المرفوضة: ${(modesty.matched_terms || []).join('، ')}`;
        return await reviseDraft('POLICY_RELIGIOUS_MODESTY_GUARD', draft, [note], note);
      }

      const draftedLongTags = Array.isArray(draft.seo?.youtube_tags) ? draft.seo.youtube_tags.filter(Boolean) : [];
      const seoRaw = extractAgt08SeoPackage([], {
        channelId,
        channelName: chRow.name || channelId,
        titleAr: draft.title_ar,
        topicAr: selectedTopic,
        descriptionAr: draft.description_ar,
        pTamSeo: {
          ...(draft.seo || {}),
          // Only topic-matched, rival-brand-stripped `compTags` supplement AI-authored tags;
          // raw Google Autocomplete is already shown to Adam/writer in the prompt and is used ONLY as sparse fallback (<4 tags)!
          youtube_tags: [
            ...draftedLongTags,
            ...(draftedLongTags.length < 4 && Array.isArray(liveSeo?.live_autocomplete_samples)
              ? liveSeo.live_autocomplete_samples.slice(0, 6)
              : []),
            ...compTags.slice(0, 6),
          ],
        },
        finalAyahRef: checked.ref,
      });
      const longHashtags = (seoRaw.youtube_hashtags || []).filter((h) => h.toLowerCase() !== '#shorts').slice(0, 4);
      seoFinal = { ...seoRaw, youtube_hashtags: longHashtags };
      const cleanDesc = sanitizeEpisodeDescriptionWithHashtags(draft.description_ar || draft.title_ar, seoFinal);
      const normPal = normalizeEpisodePalette(draft.script?.palette);
      const occupiedUtcSlots = (occupiedSlotsRes?.results || []).map((r) => String(r?.sched_utc || '').trim()).filter(Boolean);
      const uploadedShorts = await db.prepare(
        `SELECT publish_status, updated_at, json_extract(script_json, '$.scheduled_publish_at') AS scheduled_publish_at,
                json_extract(script_json, '$.recommended_publish_time_cairo') AS recommended_time
           FROM creator_episodes
          WHERE channel_id = ? AND COALESCE(format, 'short') = 'short' AND json_valid(script_json)
            AND publish_status IN ('published_youtube_verified', 'youtube_upload_scheduled', 'youtube_upload_not_public_verified')
            AND COALESCE(TRIM(youtube_video_id), '') <> '' AND substr(created_at, 1, 10) = ?`
      ).bind(channelId, wdDate).all();
      const pubSchedule = resolveCollisionFreePublishSchedule({
        notBeforeMs: firstShortPublicAtMs(uploadedShorts.results),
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
          production_engine: draft.script.production_engine || winningPitch.recommended_engine || (lfPolicy.preferred_engine || 'engine_d_hybrid'),
          visual_engine: draft.script.visual_engine || draft.script.production_engine || winningPitch.recommended_engine || (lfPolicy.preferred_engine || 'engine_d_hybrid'),
          pinned_comment_ar: String(draft.pinned_comment_ar || 'شاركنا رأيك في التعليقات، وصلِّ على النبي ﷺ 🤍').trim(),
          scheduled_publish_at: pubSchedule?.scheduled_publish_at_utc || null,
          scheduled_publish_at_cairo: pubSchedule?.scheduled_publish_at_cairo || null,
          music_allowed: false,
          illustrations_allowed: false,
          use_lip_sync: false,
          requires_gpu: false,
          verse_mode: checked.mode,
          surah_ayah_ref: checked.ref,
          ...(chaptersOnOnePicture.length ? { chapters_on_one_picture: chaptersOnOnePicture } : {}),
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
        const note = 'تأكد من أصالة العنوان والوصف وخلوهما من أي عبارات مضللة لسياسات YPP.';
        return await reviseDraft('YPP_GATE_REVISION_REQUIRED', { ...finalEp, topic_ar: selectedTopic, seo: draft.seo }, [note], note);
      }

      // Saved before Hajar's review, so an interrupted review resumes on this exact draft.
      await checkpoint({ wave_2a_checkpoint: null, script_checkpoint: null, revision_base: null, draft_checkpoint: { finalEp, seoFinal, ypp, totalWords, genModelUsed } });
      const paused = await yieldIfShort();
      if (paused) return paused;
    }

    const hajarReview = await reviewStudioDraft(env, db, channelId, finalEp, [], fetchImpl).catch(() => null);
    if (!hajarReview || hajarReview.error || hajarReview.receipt?.decision !== 'APPROVE') {
      const reasons = Array.isArray(hajarReview?.notes) ? hajarReview.notes : [];
      const extraNote = reasons.length ? reasons.slice(-3).join(' | ') : 'مراجعة مطلوبة';
      if (!hajarReview || hajarReview.unknown || hajarReview.error === 'AGT07_REVIEW_UNVERIFIED') {
        return await deferLongform('REVIEW_DEFERRED', { extraNote: hajarReview ? extraNote : '' });
      }
      if (hajarReview.error === 'AGT07_REVISION_REQUIRED') {
        return await reviseDraft(hajarReview.error, { ...finalEp, topic_ar: finalEp.script.topic_ar, seo: seoFinal }, reasons, extraNote);
      }
      return await deferLongform(hajarReview.error || 'AGT07_REVISION_REQUIRED', {
        isContentRevision: true,
        extraNote,
        statePatch: { wave_2a_checkpoint: null, draft_checkpoint: null, revision_base: null, revision_round: 0 },
      });
    }

    const epId = uid('EP');

    // AGT-16 (يوسف) Behavioral Psychology deterministic enrichment & SYNAPSE v2 hook tagging ($0.00, 0 LLM calls)
    const agt16Psych = await evaluateAndEnrichEpisodePsychology({
      db,
      env,
      channelId,
      episode: { id: epId, channel_id: channelId, title_ar: finalEp.title_ar, hook_ar: finalEp.hook_ar, script: finalEp.script },
      audienceBrief: audiencePsychBrief,
      useLiveLlm: false,
    }).catch(() => null);
    if (agt16Psych?.ok) {
      finalEp.script.psychology_profile = {
        employee_id: agt16Psych.employee_id,
        hook_archetype: agt16Psych.hook_archetype,
        social_tension: agt16Psych.social_tension,
        enriched_hook_3s_ar: agt16Psych.enriched_hook_3s_ar,
        narrative_tension_arc_ar: agt16Psych.narrative_tension_arc_ar,
        synapse_metadata: agt16Psych.synapse_metadata,
      };
    }

    // L03 Creative Evolution diagnostic genome telemetry ($0.00, deterministic, non-blocking)
    let l03CreativeEval = null;
    try {
      const genome = createCreativeGenome({
        channel_id: channelId,
        creator_agent_id: 'AGT-04',
        topic: String(finalEp.script?.topic_ar || finalEp.title_ar),
        hook: String(finalEp.hook_ar || finalEp.title_ar),
        audience: 'arabic_longform_watchers',
        narrative_structure: `${finalEp.script.scenes.length}_chapter_longform_arc`,
        emotional_objective: String(agt16Psych?.social_tension || 'طمأنينة وتفكّر'),
        visual_identity: String(finalEp.script?.production_engine || 'free_choice'),
        voice_identity: String(finalEp.script?.voice_name || 'free_choice'),
        production_method: String(finalEp.script?.production_engine || 'free_choice'),
        estimated_resources: { llm_calls: 0, gpu_seconds: 0, estimated_cost_usd: 0, requires_genuine_motion: false },
        creative_constraints: { music_allowed: false, illustrations_allowed: false },
        evidence: miniCouncil.longform_signal_ids?.length ? miniCouncil.longform_signal_ids : [lfMeetingId],
      });
      const screen = evaluateGenomeIndependently(genome, { historicalTexts: recentTitles });
      l03CreativeEval = {
        evidence_class: 'DETERMINISTIC_SCREEN_ONLY',
        heuristic_screen_passed: Boolean(screen?.accepted),
        rejection_codes: Array.isArray(screen?.rejection_reasons) ? screen.rejection_reasons.map((r) => r.code) : [],
      };
    } catch { /* non-blocking telemetry */ }

    const omegaLayersActive = [
      'L01_FOUNDATION_ORCHESTRATION',
      'L02_COLLECTIVE_BRAIN_MEMORY',
      'L03_CREATIVE_EVOLUTION',
      'L04_ARTIFICIAL_SCIENTIST',
      'L05_SYNAPSE_EXPERIENCE_TRANSFER',
      'L06_BOUNDED_RECURSIVE_AUTONOMY',
      'L07_CHAOS_RESILIENCE_ROLLBACK',
      'L08_EXECUTION_DURABILITY_WORKDAYS',
      'L09_AUDIENCE_ANALYTICS_INTELLIGENCE',
      'L10_FRACTAL_SKILL_COMPOSITION',
      'L11_META_LEARNING_PORTABILITY',
      'L12_OMEGA_FORGE',
    ];

    const reviewedSha = await computeEpisodeMaterialDigest(finalEp);
    finalEp.script.workday_provenance = {
      slot: 'longform_daily',
      workday_date: wdDate,
      ...(progress.carried_from ? { carried_from: progress.carried_from } : {}),
      ...(progress.revision_round ? { targeted_revisions: progress.revision_round } : {}),
      generation_model: genModelUsed,
      reviewed_episode_sha256: reviewedSha,
      employee_craft_applied: [...new Set(['AGT-01', 'AGT-02', 'AGT-03', 'AGT-13', 'AGT-14', ...podCraft.applied_ids])],
      omega_layers_applied: {
        layers_active: omegaLayersActive,
        l02_knowledge_count: safeKnowledge.length,
        l02_employee_memories_count: safeIndivMems.length,
        l03_future_radar_signals_count: safeFutureSignals.length,
        l03_creative_genome: l03CreativeEval,
        l05_synapse_hints_injected: Boolean(preHookHintAr),
        l09_salma_agent_feedback_count: safeSalmaFb.length,
        l09_live_metrics_grounded: Boolean(freshOpCtx),
        l10_fractal_hook_active: Boolean(preHook?.active),
        l12_competitor_tags_used: compTags.length,
        l12_competitor_hashtags_used: compHashtags.length,
        agt16_psychology_enriched: Boolean(agt16Psych?.ok),
      },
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
        notes_ar: hajarReview.receipt?.notes_ar || 'معتمدة شرعياً وفنياً للحلقة الطويلة.',
        model: hajarReview.receipt?.model || genModelUsed,
        response_id: hajarReview.raw?.response_id || hajarReview.receipt?.trace_id || 'agt07-lf',
      },
    };

    const doneSummary = {
      slot: 'longform_daily',
      format: 'long',
      episode_id: epId,
      title_ar: finalEp.title_ar,
      chapters_count: finalEp.script.scenes.length,
      shots_count: finalEp.script.scenes.reduce((n, scene) => n + Math.max(1, scene?.shots?.length || 0), 0),
      total_words: totalWords,
      publish_status: 'ypp_approved_ready_to_render',
      ypp_score: ypp.score,
      generation_model: genModelUsed,
      khalid_score: miniCouncil.winning_score,
      mini_council_pitches_count: miniCouncil.pitches_count,
      longform_signal_ids: miniCouncil.longform_signal_ids || [],
      omega_layers_active: omegaLayersActive,
      employee_craft_applied: finalEp.script.workday_provenance.employee_craft_applied,
      psychology_hook_archetype: agt16Psych?.ok ? agt16Psych.hook_archetype : null,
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
        lfMeetingId,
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

    // Post-commit closed-loop OMEGA L01/L02/L04/L05/L08 + AGT-16 side effects (strictly fail-open, $0.00!)
    const [, , , expAssignment] = await Promise.all([
      // L08 Execution Durability — canonical production state machine transition
      transitionEpisodeState(db, {
        episodeId: epId,
        channelId,
        nextState: 'SCRIPT_APPROVED',
        checkpointKey: 'longform_studio_release',
        checkpointData: {
          slot: 'longform_daily',
          meeting_id: lfMeetingId,
          generation_model: genModelUsed,
          khalid_score: miniCouncil.winning_score,
          ypp_score: ypp.score,
        },
      }).catch(() => null),
      // L02 Individual Employee Decision Ledger (AGT-04 Writer + AGT-14 Independent Critic)
      recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-04',
        decisionType: 'longform_episode_studio_release',
        decisionSummaryAr: `تحرير حلقة طويلة (longform_daily) لطابور الاستوديو عبر الطبقات الـ 12: «${finalEp.title_ar}» (${epId})`,
        rationaleAr: String(miniCouncil.khalid_summary_ar || finalEp.script?.topic_ar || '').slice(0, 260),
        evidenceCited: {
          workday_date: wdDate,
          khalid_score: miniCouncil.winning_score,
          longform_signal_ids: miniCouncil.longform_signal_ids || [],
          layers_count: omegaLayersActive.length,
        },
        memoryIdsApplied: safeIndivMems.map((m) => m.id).filter(Boolean),
        outcomeStatus: 'RECORDED',
      }).catch(() => null),
      recordEmployeeDecision(db, {
        channelId,
        employeeId: 'AGT-14',
        decisionType: 'longform_mini_council_adjudication',
        decisionSummaryAr: `اعتماد خالد المستقل لفكرة الحلقة الطويلة (${miniCouncil.winning_score}/100) بعد نقد ${miniCouncil.pitches_count} أفكار: «${finalEp.title_ar}»`,
        rationaleAr: String(miniCouncil.khalid_summary_ar || '').slice(0, 260),
        evidenceCited: { episode_id: epId, winning_index: miniCouncil.winning_index, vetoed_count: (miniCouncil.vetoed_reasons_ar || []).length },
        memoryIdsApplied: [],
        outcomeStatus: 'RECORDED',
      }).catch(() => null),
      // L04 Artificial Scientist — automatic causal experiment enrollment when eligible
      assignEpisodeToOperationalExperiment(db, {
        channelId,
        episodeId: epId,
        correlationId: corr,
      }).catch(() => null),
      // AGT-16 SYNAPSE v2 behavioral hook tag persistence
      agt16Psych?.ok
        ? persistPsychologyHookTag(db, {
            channelId,
            episodeId: epId,
            enrichment: agt16Psych,
            correlationId: corr,
          }).catch(() => null)
        : Promise.resolve(null),
      // L05 SYNAPSE v2 continuous autonomous learning loop
      recordAutonomousLearning(db, {
        channelId,
        employeeId: 'AGT-01',
        problemContextAr: `تحرير الحلقة الطويلة اليومية (${wdDate}) لقناة ${channelId}`,
        lessonAr: `اجتازت الحلقة الطويلة (${epId} — ${finalEp.script.scenes.length} فصول، ${totalWords} كلمة) المجلس المصغّر بفيتو خالد (${miniCouncil.winning_score}/100) ومراجعة هاجر وبوابات YPP بالطبقات الكاملة.`,
        evidenceIds: [epId, ...(miniCouncil.longform_signal_ids || []).slice(0, 2)],
        confidence: 0.82,
        limitationsAr: 'تعلّم تشغيلي تراكمي لتحرير الحلقات الطويلة قبل رصد نتائج المشاهدة الرسمية على يوتيوب.',
      }).catch(() => null),
      // L01 Foundation Event Bus & Evidence Ledger
      publishOmegaEvent(db, {
        eventType: 'OMEGA_LONGFORM_EPISODE_RELEASED',
        channelId,
        producer: 'AGT-01',
        correlationId: corr,
        idempotencyKey: `omega_lf_rel:${epId}`,
        payload: {
          episode_id: epId,
          workday_date: wdDate,
          chapters_count: finalEp.script.scenes.length,
          total_words: totalWords,
          khalid_score: miniCouncil.winning_score,
          layers_count: omegaLayersActive.length,
        },
      }).catch(() => null),
      recordOmegaEvidence(db, {
        channelId,
        sourceType: 'omega_longform_release',
        metricName: 'longform_episode_released',
        metricValue: 1,
        sampleSize: 1,
        provenance: {
          episode_id: epId,
          workday_date: wdDate,
          khalid_score: miniCouncil.winning_score,
          ypp_score: ypp.score,
          layers_count: omegaLayersActive.length,
        },
        correlationId: corr,
      }).catch(() => null),
    ]);

    await deliverInstitutionalTelegramReport(db, env, {
      channelId,
      category: 'studio_release_report',
      reportKey: `studio_longform_release:${channelId}:${wdDate}:${epId}`,
      titleAr: `تحرير الحلقة الطويلة (16:9) — ${chRow.name || channelId}`,
      bodyAr: `🎬 تم اعتماد وتحرير الحلقة الطويلة لطابور الرندر (المجلس المصغّر + الـ 12 طبقة + اعتماد خالد ${miniCouncil.winning_score}/100 + هاجر — $0.00):\n• [longform_daily] ${epId} — «${finalEp.title_ar}»\n• الفصول: ${finalEp.script.scenes.length} فصول (${totalWords} كلمة)`,
    }).catch(() => null);

    return {
      ok: true,
      already_released: false,
      ...doneSummary,
      ...(expAssignment?.assigned ? { experiment_assignment: { experiment_id: expAssignment.experiment_id, arm: expAssignment.arm, stage: expAssignment.stage } } : {}),
    };
  } catch (err) {
    return await deferLongform(String(err?.message || 'STUDIO_STEP_INTERRUPTED').slice(0, 64));
  }
}
