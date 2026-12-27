import { normalizeRef } from '../_studio-remediation.js';
import { requestContext } from '../_studio-transport.js';
import { choicePrompt, verseChoice, versePolicy } from '../_studio-remediation.js';
import { councilInputs, readMinutes, draftWarnings } from '../_council-minutes.js';
import { ensureOmegaTables } from '../_omega-foundation.js';
import { queueVerifiedFounderPublicWorkday } from '../_omega-public-workday.js';
import {
  CANONICAL_AGENT_BY_ID,
  CREATIVE_WRITER_MODELS,
  TASK_HELPER_PODS,
  cairoNow,
  callGeminiCreator,
  ensureCreatorTables,
  constantTimeEq,
  extractJsonSafe,
  fetchLiveArabicTrends,
  formatHelperPodBrief,
  getCairoSeasonContext,
  isStrictFounderAuthorized,
  jsonResponse,
  loadAgentMemoryContext,
  researchLiveTagsAndHashtags,
  uid,
} from '../_creator-core.js';
import { probeLiveCapabilities } from './resources.js';
import { proposeFromCouncilObservations, runAutonomousCuriosityScan } from '../_omega-collective-brain.js';
import { isOmegaFeatureEnabled } from '../_omega-foundation.js';
import { publicAlternates,COUNCIL_RECEIPT_UUID, DEEPSEEK_SANDBASE_FREE_MODEL_ID, executePublicCouncilQaChallenge, executePublicCouncilDecision, matchesQualifiedGeminiModel, parseQualifiedGeminiModels } from '../_omega-dual-intelligence.js';
import { fetchPublicAudienceCountsDetailed } from '../_omega-telegram-public-report.js';
import { containsCredentialPattern, sanitizeUntrustedExternalText } from '../_omega-collective-brain.js';
import { syncLiveYouTubeChannelStats } from './channels.js';
import {
  buildScheduledPublishAtIso,
  collectOfficialShortsIntelligence,
  computeOptimalPublishSchedule,
  unavailablePublishSchedule,
  getOrUpdatePortfolioStrategy,
  loadLatestSalmaFeedbackForAgents,
  runSalmaAudienceLearningEngine,
  syncYouTubeAudienceComments,
  syncYouTubeReportingJobsAndReports,
} from '../_audience-intelligence.js';
import {
  loadIndividualEmployeeMemories,
} from '../_autonomous-company.js';
import {
  loadLatestMarwanCompetitorBrief,
  loadLatestSalmaSelfAuditBrief,
  runCouncilCriticPass,
  runDailyCompetitorVideoScout,
  runSalmaChannelSelfVideoAudit,
} from '../_omega-competitor-scout.js';
import {
  runPostMeetingIntelligenceRecording,
  runPreMeetingIntelligenceEnrichment,
} from '../_omega-live-orchestrator.js';
import {
  analyzeAudiencePsychologyFromD1,
  summarizePsychologyBriefForPrompt,
} from '../_omega-behavioral-psychology.js';

export const SHORTS_ONLY_POLICY = Object.freeze({
  strategy_mode: 'shorts_only_2_per_day',
  daily_target_shorts: 2,
  scenes_per_short: 5,
  target_duration_sec: 22,
  publish_slots_cairo: ['18:00', '21:00'],
  free_quota_envelope: {
    hf_zerogpu_video_sec_per_day: 206,
    hf_zerogpu_daily_free_sec: 300,
    hf_zerogpu_audio_sec: 0,
    gemini_38_tts_lines_per_day: 10,
    gemini_38_tts_daily_free_lines: 20,
    cf_flux_neurons_per_day: 1096,
    cf_flux_daily_safe_ceiling: 9000,
    paid_usd: 0.0,
  },
});

export function enforceShortsOnly2PerDayPolicy(decision = {}, { allowLongOverride = false } = {}) {
  const out = { ...(decision || {}) };
  // Institutional Decision Sovereignty: if the autonomous council explicitly chose a sovereign
  // episode count (including 0!), publish action (PUBLISH|POSTPONE|CANCEL|RESCHEDULE), or schedule,
  // honor the council's decision instead of overwriting it with a hardcoded quota.
  const hasSovereignCount = Boolean(out.sovereign_override)
    || (Number.isInteger(out.autonomous_episode_count) && out.autonomous_episode_count >= 0 && out.autonomous_episode_count <= 4);
  const resolvedTarget = hasSovereignCount
    ? (Number.isInteger(out.autonomous_episode_count) ? out.autonomous_episode_count : Number(out.daily_target_shorts ?? 0))
    : SHORTS_ONLY_POLICY.daily_target_shorts;
  const sovereignAction = ['PUBLISH', 'POSTPONE', 'CANCEL', 'RESCHEDULE'].includes(String(out.publish_action || '').toUpperCase())
    ? String(out.publish_action).toUpperCase()
    : (resolvedTarget === 0 ? 'POSTPONE' : 'PUBLISH');
  out.strategy_mode = allowLongOverride
    ? (out.strategy_mode || 'mixed_override')
    : (hasSovereignCount ? (out.strategy_mode || 'autonomous_council_sovereign') : SHORTS_ONLY_POLICY.strategy_mode);
  out.daily_target_shorts = Math.max(0, Math.min(4, resolvedTarget));
  out.publish_action = sovereignAction;
  out.scenes_per_short = SHORTS_ONLY_POLICY.scenes_per_short;
  out.publish_slots_cairo = (Array.isArray(out.publish_slots_cairo) && out.publish_slots_cairo.length > 0 && hasSovereignCount)
    ? [...out.publish_slots_cairo]
    : (out.daily_target_shorts === 0 ? [] : [...SHORTS_ONLY_POLICY.publish_slots_cairo].slice(0, Math.max(1, out.daily_target_shorts)));

  const normalizeSlot = (slot, fallbackDuration = 22) => {
    if (!slot || typeof slot !== 'object') return slot;
    const normalized = { ...slot };
    if (!allowLongOverride) {
      normalized.format = 'short';
      normalized.scenes_count = SHORTS_ONLY_POLICY.scenes_per_short;
      const dur = Number(normalized.target_duration_sec || fallbackDuration);
      normalized.target_duration_sec = Math.max(18, Math.min(26, Number.isFinite(dur) ? dur : fallbackDuration));
    }
    if (normalized.visual_engine === 'real_video_broll') {
      normalized.visual_engine = 'cinematic_ai_scenes';
    }
    if (!normalized.dialect) normalized.dialect = 'egyptian';
    return normalized;
  };

  if (out.today_primary_slot) out.today_primary_slot = normalizeSlot(out.today_primary_slot, 22);
  if (out.today_secondary_slot) out.today_secondary_slot = normalizeSlot(out.today_secondary_slot, 24);
  if (Array.isArray(out.autonomous_decisions_4) && !allowLongOverride) {
    out.autonomous_decisions_4 = out.autonomous_decisions_4.map((d) => ({
      ...d,
      format: 'short',
      scenes_count: SHORTS_ONLY_POLICY.scenes_per_short,
    }));
  }
  if (Array.isArray(out.outlier_ideas) && !allowLongOverride) {
    out.outlier_ideas = out.outlier_ideas.map((o) => ({
      ...o,
      format: 'short',
      target_duration_sec: Math.max(18, Math.min(26, Number(o.target_duration_sec || 22))),
    }));
  }
  return out;
}

export function isChannelRecentlySynced(updatedAtRaw, nowCairoIso = cairoNow().iso, windowMinutes = 30, nowEpochMs = Date.now()) {
  const raw = String(updatedAtRaw || '').trim();
  if (!raw) return false;
  const windowMs = Math.max(1, Number(windowMinutes || 30)) * 60 * 1000;
  const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  if (hasExplicitTz) {
    const syncMs = Date.parse(raw);
    if (!Number.isFinite(syncMs) || syncMs <= 0) return false;
    const ageMs = nowEpochMs - syncMs;
    return ageMs >= 0 && ageMs < windowMs;
  }
  // Both `creator_channels.updated_at` and `cairoNow().iso` are Africa/Cairo local ISO strings without offset.
  // Compare both on the exact same Cairo wall clock instead of falsely tagging Cairo time as UTC (`Z`)!
  const syncCairoMs = Date.parse(`${raw.replace(' ', 'T')}Z`);
  const nowCairoMs = Date.parse(`${String(nowCairoIso || '').replace(' ', 'T')}Z`);
  if (!Number.isFinite(syncCairoMs) || !Number.isFinite(nowCairoMs)) return false;
  const ageMs = nowCairoMs - syncCairoMs;
  return ageMs >= 0 && ageMs < windowMs;
}

function normalizeArabicDedupTokens(text = '') {
  const norm = String(text || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064Aa-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stops = new Set(['في', 'من', 'على', 'الي', 'عن', 'مع', 'ان', 'ما', 'لا', 'ده', 'دي', 'اللي', 'ضوء', 'سوره', 'ايه', 'ليه', 'ازاي', 'و']);
  return norm.split(' ').filter((w) => w.length >= 2 && !stops.has(w));
}

function topicSimilarityJaccard(a = '', b = '') {
  const ta = new Set(normalizeArabicDedupTokens(a));
  const tb = new Set(normalizeArabicDedupTokens(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const w of ta) if (tb.has(w)) inter += 1;
  return inter / (ta.size + tb.size - inter);
}

// Standard Hafs verse numbering, indexed by surah.
const AYAH_COUNT = [0,7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,
  112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,
  38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,
  56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,
  8,3,9,5,4,7,3,6,3,5,4,5,6];

export function parseValidSurahAyahRef(ref = '') {
  const m = /^\s*(\d{1,3})\s*[:：]\s*(\d{1,3})\s*$/.exec(normalizeRef(ref));
  if (!m) return null;
  const surah = Number(m[1]);
  const ayah = Number(m[2]);
  if (!Number.isSafeInteger(surah) || surah < 1 || surah > 114) return null;
  if (!Number.isSafeInteger(ayah) || ayah < 1 || ayah > AYAH_COUNT[surah]) return null;
  return { ref: `${surah}:${ayah}`, surah, ayah };
}

function normalizeVerseRef(ref = '') {
  const m = /(\d{1,3})\s*[:：]\s*(\d{1,3})/.exec(normalizeRef(ref));
  if (!m) return '';
  const s = Number(m[1]);
  const a = Number(m[2]);
  if (s < 1 || s > 114 || a < 1 || a > 286) return '';
  return `${s}:${a}`;
}

function extractSurahNumber(ref = '') {
  const norm = normalizeVerseRef(ref);
  return norm ? Number(norm.split(':')[0]) : null;
}

export const DOMINANT_COOLDOWN_STEMS = new Set([
  'برد', 'شتاء', 'الشتاء', 'فقد', 'الفقد', 'تعلق', 'التعلق', 'قاهره', 'القاهره', 'بكره', 'بكرة',
]);

function normalizeKeywordStem(word = '') {
  const base = String(word || '')
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A]/g, '');
  return base.startsWith('ال') && base.length >= 5 ? base.slice(2) : base;
}

export function detectDominantTitleKeywordRepetition(candidateTitle = '', last5PublishedTitles = []) {
  const published = (Array.isArray(last5PublishedTitles) ? last5PublishedTitles : []).filter(Boolean).slice(0, 5);
  if (!candidateTitle || !published.length) return { repeated: false, matched_keywords: [] };
  const candStems = new Set(normalizeArabicDedupTokens(candidateTitle).map(normalizeKeywordStem).filter((w) => w.length >= 3));
  if (!candStems.size) return { repeated: false, matched_keywords: [] };

  const pubCounts = new Map();
  for (const title of published) {
    const uniq = new Set(normalizeArabicDedupTokens(title).map(normalizeKeywordStem).filter((w) => w.length >= 3));
    for (const stem of uniq) pubCounts.set(stem, (pubCounts.get(stem) || 0) + 1);
  }

  const matched = [];
  for (const stem of candStems) {
    const count = pubCounts.get(stem) || 0;
    const isTrackedDominant = DOMINANT_COOLDOWN_STEMS.has(stem) || DOMINANT_COOLDOWN_STEMS.has(`ال${stem}`);
    if ((isTrackedDominant && count >= 1) || count >= 2) {
      matched.push(stem);
    }
  }
  return { repeated: matched.length > 0, matched_keywords: matched };
}

export async function loadRecent14DayTopicsAndVerses(
  db,
  channelId,
  nowCairoDate = cairoNow().date,
  { excludeMeetingId = null, excludeEpisodeId = null, forEpisodeRelease = false } = {},
) {
  const enabled = versePolicy(channelId)==='OPTIONAL';
  const verses30d = new Set();
  const verses14d = new Set();
  const surahs14d = new Set();
  const topics = [];
  const last5PublishedTitles = [];
  if (!db) {
    return {
      verse_policy:versePolicy(channelId), verses: [],
      verses_30d: [],
      verses_14d: [],
      surahs_14d: [],
      topics: [],
      last_5_published_titles: [],
    };
  }

  const baseMs = Date.parse(`${String(nowCairoDate || '').slice(0, 10)}T00:00:00Z`);
  const cutoff14d = Number.isFinite(baseMs)
    ? new Date(baseMs - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : '2000-01-01';
  const cutoff30d = Number.isFinite(baseMs)
    ? new Date(baseMs - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : '2000-01-01';

  const [mtgRows, epRows, pubRows] = await Promise.all([
    db.prepare(
          `SELECT id, decision_json, meeting_date, created_at FROM creator_meetings
           WHERE channel_id = ? AND (meeting_date >= ? OR created_at >= ?)
           ORDER BY created_at DESC`
        ).bind(channelId, cutoff30d, cutoff30d).all(),
    db.prepare(
      `SELECT id,title_ar, script_json, publish_status, created_at FROM creator_episodes
       WHERE channel_id = ? AND created_at >= ?
         AND publish_status != 'cancelled'
         AND publish_status NOT LIKE 'archived%'
         AND publish_status NOT IN ('qa_exhausted_escalated','evergreen_reserved')
       ORDER BY created_at DESC`
    ).bind(channelId, cutoff30d).all(),
    db.prepare(
      `SELECT title_ar FROM creator_episodes
       WHERE channel_id = ? AND publish_status = 'published_youtube_verified'
       ORDER BY created_at DESC LIMIT 5`
    ).bind(channelId).all().catch(() => ({ results: [] })),
  ]);

  for (const r of (pubRows?.results || [])) {
    if (r?.title_ar) last5PublishedTitles.push(String(r.title_ar).trim());
  }

  for (const m of (mtgRows?.results || [])) {
    if (excludeMeetingId && m.id === excludeMeetingId) continue;
    const day=String(m.meeting_date||m.created_at||'').slice(0,10);
    const recent=!day || day>=cutoff14d;
    const dec = (() => { try { return JSON.parse(m.decision_json || '{}'); } catch { return {}; } })();
    for (const slot of [dec.today_primary_slot, dec.today_secondary_slot]) {
      if (!slot || typeof slot !== 'object') continue;
      const v = enabled && slot.verse_mode!=='REFLECTION_ONLY' && normalizeVerseRef(slot.surah_ayah_ref || '');
      if (v) {
        verses30d.add(v);
        if (!recent) continue;
        verses14d.add(v);
        const s = extractSurahNumber(v);
        if (s) surahs14d.add(s);
      }
      if (!recent) continue;
      if (slot.topic_ar) topics.push(String(slot.topic_ar).trim());
      if (slot.hook_ar) topics.push(String(slot.hook_ar).trim());
    }
  }
  // An older approved buffer item enters the window on consumption, without
  // rewriting the original creation timestamp. Keep pre-migration DBs readable.
  const releasedBuffer=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").bind('evergreen_reserve').first()
    ? await db.prepare(`SELECT e.id,e.title_ar,e.script_json,r.consumed_at AS created_at FROM evergreen_reserve r
        JOIN creator_episodes e ON e.channel_id=r.channel_id AND e.id=r.episode_id
        WHERE r.channel_id=? AND r.status='CONSUMED' AND r.consumed_at>=?`).bind(channelId,cutoff30d).all()
    : null;
  for (const e of [...(epRows?.results || []),...(releasedBuffer?.results||[])]) {
    if (excludeEpisodeId && e.id===excludeEpisodeId) continue;
    const createdDay = String(e.created_at || '').slice(0, 10);
    const within14d = !createdDay || createdDay >= cutoff14d;
    if (within14d && e.title_ar) topics.push(String(e.title_ar).trim());
    const sc = (() => { try { return JSON.parse(e.script_json || '{}'); } catch { return {}; } })();
    const scenes = Array.isArray(sc.scenes) ? sc.scenes : [];
    const qScene = scenes.find((s) => s && (s.is_quran_recitation || s.surah_ayah_ref));
    const v = enabled && sc.verse_mode!=='REFLECTION_ONLY' && normalizeVerseRef(sc.surah_ayah_ref || qScene?.surah_ayah_ref || '');
    if (v) {
      verses30d.add(v);
      if (within14d) {
        verses14d.add(v);
        const s = extractSurahNumber(v);
        if (s) surahs14d.add(s);
      }
    }
  }
  return {
    verse_policy:versePolicy(channelId), verses: Array.from(verses30d),
    verses_30d: Array.from(verses30d),
    verses_14d: Array.from(verses14d),
    surahs_14d: Array.from(surahs14d),
    topics: Array.from(new Set(topics)).slice(0, 40),
    last_5_published_titles: last5PublishedTitles,
  };
}

export function detect14DayMeetingRepetition(parsedDecision = {}, recent14d = { verses: [], topics: [] }) {
  const reasons = [];
  const advisoryWarnings = [];
  const p1 = parsedDecision?.today_primary_slot || {};
  const p2 = parsedDecision?.today_secondary_slot || {};
  const rawVerses30d = Array.isArray(recent14d?.verses_30d) ? recent14d.verses_30d : (recent14d?.verses || []);
  const bannedVerses30d = new Set(rawVerses30d.map(normalizeVerseRef).filter(Boolean));
  const banned14=new Set((recent14d.verses_14d||rawVerses30d).map(normalizeVerseRef));
  const recentSurahs14d = new Set(
    Array.isArray(recent14d?.surahs_14d)
      ? recent14d.surahs_14d.map((n) => Number(n)).filter((n) => Number.isSafeInteger(n) && n >= 1 && n <= 114)
      : (recent14d?.verses || []).map(extractSurahNumber).filter(Boolean)
  );
  const bannedTopics = Array.isArray(recent14d?.topics) ? recent14d.topics : [];
  const last5Published = Array.isArray(recent14d?.last_5_published_titles) ? recent14d.last_5_published_titles : [];

  const v1 = recent14d.verse_policy!=='DISABLED' && p1.verse_mode!=='REFLECTION_ONLY' && normalizeVerseRef(p1.surah_ayah_ref || '');
  const v2 = recent14d.verse_policy!=='DISABLED' && p2.verse_mode!=='REFLECTION_ONLY' && normalizeVerseRef(p2.surah_ayah_ref || '');
  const s1 = extractSurahNumber(v1);
  const s2 = extractSurahNumber(v2);

  // HARD FAIL-CLOSED: Exact same surah:ayah within 30 days.
  // SOFT ADVISORY (historical memory, NOT hard block): Different ayah from a Surah used within 14 days.
  if (v1 && bannedVerses30d.has(v1)) {
    if (banned14.has(v1)) reasons.push(`REPEATED_VERSE_14D:primary:${v1}`);
    reasons.push(`REPEATED_VERSE_30D:primary:${v1}`);
  } else if (s1 && recentSurahs14d.has(s1)) {
    advisoryWarnings.push(`REPEATED_SURAH_14D:primary:surah_${s1}(${v1})`);
  }

  if (v2 && bannedVerses30d.has(v2)) {
    if (banned14.has(v2)) reasons.push(`REPEATED_VERSE_14D:secondary:${v2}`);
    reasons.push(`REPEATED_VERSE_30D:secondary:${v2}`);
  } else if (s2 && recentSurahs14d.has(s2)) {
    advisoryWarnings.push(`REPEATED_SURAH_14D:secondary:surah_${s2}(${v2})`);
  }

  if (v1 && v2 && v1 === v2) reasons.push(`DUPLICATE_VERSE_SAME_DAY:${v1}`);
  else if (s1 && s2 && s1 === s2) advisoryWarnings.push(`DUPLICATE_SURAH_SAME_DAY:surah_${s1}`);

  const t1 = String(p1.topic_ar || '').trim();
  const t2 = String(p2.topic_ar || '').trim();
  if (t1 && t2 && topicSimilarityJaccard(t1, t2) >= 0.65) {
    reasons.push('DUPLICATE_TOPIC_SAME_DAY');
  }
  for (const [label, slotObj, topic] of [['primary', p1, t1], ['secondary', p2, t2]]) {
    if (topic) {
      for (const prev of bannedTopics) {
        if (topicSimilarityJaccard(topic, prev) >= 0.65) {
          reasons.push(`REPEATED_TOPIC_14D:${label}:${prev.slice(0, 45)}`);
          break;
        }
      }
    }
    const kwCheck = detectDominantTitleKeywordRepetition(String(slotObj?.title_ar || slotObj?.hook_ar || topic || ''), last5Published);
    if (kwCheck.repeated) {
      advisoryWarnings.push(`REPEATED_TITLE_KEYWORD_LAST5:${label}:${kwCheck.matched_keywords.join(',')}`);
    }
  }
  return { repeated: reasons.length > 0, reasons, advisory_warnings: advisoryWarnings };
}

// Observations reuse the Council's channel-verified, already fetched analytics.
export async function recordMeetingCuriosityObservations(env, { channel, sync }) {
  if (env?.P2MEDIA_MEETING_OMEGA_OBSERVATIONS !== 'true' || !isOmegaFeatureEnabled(env, 'OMEGA_RESEARCH_OPTIMIZER')) {
    return { status: 'DISABLED', discovery_ids: [] };
  }
  if (!channel?.id || Number(channel.auto_pilot_enabled) !== 1) return { status: 'CHANNEL_NOT_ACTIVE', discovery_ids: [] };
  if (sync?.ok !== true || sync?.synced !== true || !channel.youtube_channel_id
      || sync.youtube_channel_id !== channel.youtube_channel_id) {
    return { status: 'SOURCE_NOT_VERIFIED', discovery_ids: [] };
  }
  const scan = await runAutonomousCuriosityScan(env.DB, {
    env, channelId: channel.id,
    analyticsSnapshot: {
      avg_pct_viewed: sync.analytics_28d?.avg_pct_viewed,
      top_videos: sync.video_analytics_synced === true ? sync.top_videos : [],
    },
    recentComments: sync.recent_comments,
  });
  return {
    status: scan.status,
    discovery_ids: scan.discoveries.map((item) => item.id),
    evidence_ids: scan.discoveries.flatMap((item) => item.evidence_ids),
    evidence_class: 'OBSERVATION_ONLY',
  };
}

// The scheduled workflow pins Hydrogen. Only an explicitly enabled, already
// qualified dual route may satisfy that request via DeepSeek, not legacy fallback.
export function resolveCouncilModelPolicy(env = {}, strictHydrogen = false) {
  const qualifiedDual = strictHydrogen === true
    && env.P2MEDIA_COUNCIL_QUALIFIED_DUAL === 'true'
    && env.P2MEDIA_DUAL_INTELLIGENCE_MODE === 'active';
  return {
    qualifiedDual,
    strictHydrogen: strictHydrogen === true && !qualifiedDual,
    preferredModels: strictHydrogen ? ['gemini-4-hydrogen'] : CREATIVE_WRITER_MODELS,
    forbidGroq: strictHydrogen === true || String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production' || String(env?.P2MEDIA_COGNITIVE_POLICY_ENFORCED || '').trim().toLowerCase() === 'true',
  };
}

export function describePinnedCouncilFailure({ qualifiedDual, reply, failure }) {
  const providerStatus = failure?.status;
  const busy = !qualifiedDual && providerStatus === 503;
  return {
    ok: false,
    retryable: busy,
    status: qualifiedDual ? 'COUNCIL_QUALIFIED_ROUTE_UNAVAILABLE'
      : busy ? 'HYDROGEN_BUSY_RETRY' : 'COUNCIL_PROVIDER_RESULT_REJECTED',
    provider_http_status: providerStatus ?? null,
    provider_error_code: failure?.error_code || (reply ? 'COUNCIL_INVALID_OR_UNVERIFIED_REPLY' : 'COUNCIL_MODEL_UNAVAILABLE'),
    retry_after: busy ? failure.retry_after ?? null : null,
  };
}

const MORNING_COUNCIL_SLOTS = ['09:00_morning_briefing', '10:15_morning_briefing'];

const HOLD_FOR_PRODUCTION_RELEASE = 'HOLD_FOR_PRODUCTION_RELEASE';
const PUBLIC_COUNCIL_CHANNEL = 'tamanina_space';
const PUBLIC_COUNCIL_SLOTS = new Set([...MORNING_COUNCIL_SLOTS, '09:00_daily_council', 'manual_1click_council', 'telegram_founder_request']);

function alreadySavedCouncil(row) {
  const decision = extractJsonSafe(row?.decision_json);
  return { ok: false, skipped: true, retryable: false, status: 'COUNCIL_ALREADY_SAVED', meeting_id: row.id,
    held_for_production_release: decision?.studio_state === HOLD_FOR_PRODUCTION_RELEASE
      && decision?.production_plan_approved === false,
    already_approved_for_production: decision?.production_plan_approved === true
      && decision?.independent_employee_deliberation_verified === true };
}

export function parsePublicCouncilDecision(result, channelId='tamanina_space') {
  let raw;
  try { raw = JSON.parse(result?.text); } catch { return null; }
  const field = value => typeof value === 'string' && value.trim().length >= 8 && value.length <= 220 && value.trim().split(/\s+/u).length <= 16
    && !containsCredentialPattern(value) && !/https?:|[\u0000-\u001f]/i.test(value);
  const textFields = ['meeting_summary_ar', 'limitation_ar', 'pre_release_check_ar'];
  const plans = ['today_primary_slot', 'today_secondary_slot'];
  const planFields = ['topic_ar', 'hook_ar', 'why_chosen_ar', 'next_action_ar', 'acceptance_metric_ar'];
  if (!raw || Object.keys(raw).some(k=>![...textFields,...plans,'dissent_notes_ar','rejected_candidates','day_decision'].includes(k)) || !textFields.every(key => field(raw[key]))) return null;
  const staged = Object.fromEntries(textFields.map(key => [key, raw[key].trim()]));
  if(raw.day_decision==='HOLD_DAY') staged.day_decision='HOLD_DAY';
  if(Object.hasOwn(raw,'dissent_notes_ar')){
    if(!field(raw.dissent_notes_ar)) return null;
    staged.dissent_notes_ar=raw.dissent_notes_ar.trim();
  }
  if(Object.hasOwn(raw,'rejected_candidates')){
    const list=raw.rejected_candidates;
    if(!Array.isArray(list)||list.length>4||!list.every(v=>field(v)||(v&&Object.keys(v).length===2&&field(v.topic_ar)&&field(v.reason_ar)))) return null;
    staged.rejected_candidates=list;
  }
  for (const key of plans) {
    const plan = raw[key];
    if (!plan || Object.keys(plan).some(k=>![...planFields,'decision','owner_role_id','surah_ayah_ref','verse_mode','recommended_publish_time_cairo','publish_time_rationale_ar'].includes(k)) || !Object.hasOwn(CANONICAL_AGENT_BY_ID, plan.owner_role_id)
        || !planFields.every(name => field(plan[name]))) return null;
    staged[key] = { ...Object.fromEntries(planFields.map(name => [name, plan[name].trim()])), owner_role_id: plan.owner_role_id };
    if (plan.decision!==undefined) {
      if (!['APPROVE_SLOT','REJECT_IDEA','HOLD_DAY'].includes(plan.decision)) return null;
      staged[key].decision=plan.decision;
    }
    if (plan.recommended_publish_time_cairo!==undefined) {
      const hmMatch = String(plan.recommended_publish_time_cairo || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (!hmMatch) return null;
      staged[key].recommended_publish_time_cairo = `${hmMatch[1].padStart(2, '0')}:${hmMatch[2]}`;
    }
    if (plan.publish_time_rationale_ar!==undefined) {
      if (!field(plan.publish_time_rationale_ar)) return null;
      staged[key].publish_time_rationale_ar = plan.publish_time_rationale_ar.trim();
    }
    const choice = verseChoice(channelId,plan,parseValidSurahAyahRef);
    if (choice.error) return null;
    if (plan.verse_mode) staged[key].verse_mode=choice.mode;
    if (choice.ref) staged[key].surah_ayah_ref=choice.ref;
  }
  const compact = value => value.normalize('NFKC').replace(/[\p{P}\p{Z}\p{M}]/gu, '');
  if (['topic_ar', 'next_action_ar'].some(key => compact(staged[plans[0]][key]) === compact(staged[plans[1]][key]))) return null;
  return staged;
}

// Use the public Council entry with a separate ledger. Keep dispatch and
// publication credentials out of the experimental environment entirely.
export async function runIsolatedPublicCouncil(env, { independentQa = false } = {}) {
  const isolated = env.ARENA_DB;
  if (env.P2MEDIA_RUNTIME_ENV !== 'production' || !isolated || isolated === env.DB) {
    return { ok: false, status: 'ARENA_DATABASE_UNAVAILABLE' };
  }
  const marker = await isolated.prepare("SELECT purpose FROM arena_isolation WHERE id=1").first().catch(() => null);
  if (marker?.purpose !== 'p2media-public-arena') return { ok: false, status: 'ARENA_ISOLATION_UNVERIFIED' };
  const production = await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
  if (production?.kill_switch_active !== 0) return { ok: false, status: 'OMEGA_KILL_SWITCH_ACTIVE' };
  await ensureCreatorTables(isolated);
  await ensureOmegaTables(isolated);
  const sandbox = {
    DB: isolated, P2MEDIA_RUNTIME_ENV: 'preview', P2MEDIA_PREVIEW_ISOLATED: 'true',
    P2MEDIA_DEEPSEEK_PROVIDER: env.P2MEDIA_DEEPSEEK_PROVIDER,
    P2MEDIA_DEEPSEEK_QUALIFIED: env.P2MEDIA_DEEPSEEK_QUALIFIED,
    P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: env.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS,
    P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: env.P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED,
    SANDBASE_API_KEY: env.SANDBASE_API_KEY,
    TAMANINA_YOUTUBE_CLIENT_ID: env.TAMANINA_YOUTUBE_CLIENT_ID,
    TAMANINA_YOUTUBE_CLIENT_SECRET: env.TAMANINA_YOUTUBE_CLIENT_SECRET,
    TAMANINA_YOUTUBE_REFRESH_TOKEN: env.TAMANINA_YOUTUBE_REFRESH_TOKEN,
  };
  if (independentQa) {
    const day = cairoNow().date;
    const prior = await isolated.prepare(`SELECT id, live_stats_json FROM creator_meetings
      WHERE channel_id='tamanina_space' AND meeting_date=? AND meeting_slot='arena_public_council'
        AND json_valid(decision_json)
        AND json_extract(decision_json,'$.provenance.cost_usd')=0`).bind(day).first();
    if (!prior) return { ok: false, status: 'ARENA_COUNCIL_CHECKPOINT_REQUIRED' };
    const source = JSON.parse(prior.live_stats_json);
    const result = await executePublicCouncilQaChallenge(isolated, sandbox, {
      councilDate: day, publicSubscribers: source.publicSubscribers, publicVideoCount: source.publicVideoCount,
    });
    const receipt = result?.provider_response;
    if (!result?.ok || receipt?.provider !== 'sandbase_deepseek_free' || receipt.model !== DEEPSEEK_SANDBASE_FREE_MODEL_ID
        || receipt.usage?.cost_usd !== 0 || !COUNCIL_RECEIPT_UUID.test(receipt.response_id || '') || !result.trace_id) {
      return { ok: false, status: result?.status || 'ARENA_QA_RECEIPT_UNVERIFIED' };
    }
    const response = sanitizeUntrustedExternalText(result.text, { maxLen: 1000 });
    if (!response?.raw_safe || !response.text?.trim() || containsCredentialPattern(response.text)) {
      return { ok: false, status: 'ARENA_QA_OUTPUT_INVALID' };
    }
    const stillActive = await env.DB.prepare("SELECT kill_switch_active FROM omega_control_state WHERE id='global'").first();
    if (stillActive?.kill_switch_active !== 0) return { ok: false, status: 'OMEGA_KILL_SWITCH_ACTIVE' };
    const artifact = { employee_id: 'AGT-11', text_ar: response.text, council_id: prior.id,
      trace_id: result.trace_id, model: receipt.model, response_id: receipt.response_id, cost_usd: 0 };
    const saved = await isolated.prepare(`INSERT INTO omega_audit_log
      (id,actor,action,channel_id,correlation_id,outcome,detail_json,created_at)
      VALUES (?, 'AGT-11', 'ARENA_INDEPENDENT_QA', 'tamanina_space', ?, 'RECORDED', ?, datetime('now'))`)
      .bind('ARENA-QA-' + result.trace_id, result.trace_id, JSON.stringify(artifact)).run();
    return saved?.success && saved.meta?.changes === 1
      ? { ok: true, status: 'ARENA_QA_RECORDED', artifact }
      : { ok: false, status: 'ARENA_QA_SETTLEMENT_UNVERIFIED' };
  }
  return runPublicCouncilOnExistingPath(sandbox, {
    channelId: 'tamanina_space', cairo: cairoNow(), meetingSlot: 'arena_public_council',
  });
}

async function runPublicCouncilOnExistingPath(env, { channelId, cairo, meetingSlot, recoveryReceiptId }) {
  const db = env.DB;
  const blocked = (status) => ({ ok: false, status, retryable: false });
  // Separate Telegram founder-request meetings (`CMTG-TG:...`) from scheduled 10:15 morning councils (`CMTG-PUB:...`)
  // so a pre-10:15 Telegram request NEVER suppresses the 10:15 Council with COUNCIL_ALREADY_SAVED or hides Telegram minutes.
  const isTelegramAdhocSlot = meetingSlot === 'telegram_founder_request';
  const id = isTelegramAdhocSlot ? `CMTG-TG:${channelId}:${cairo.date}` : `CMTG-PUB:${channelId}:${cairo.date}`;
  try {
    const prior = await db.prepare('SELECT id, decision_json FROM creator_meetings WHERE id = ? AND channel_id = ? LIMIT 1')
      .bind(id, channelId).first();
    if (prior) return alreadySavedCouncil(prior);
    const [scope, control] = await Promise.all([
      db.prepare('SELECT youtube_channel_id FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1').bind(channelId).first(),
      db.prepare("SELECT kill_switch_active, kill_epoch FROM omega_control_state WHERE id = 'global'").first(),
    ]);
    if (!scope || control?.kill_switch_active !== 0) return blocked('COUNCIL_PUBLIC_PROTECTION_UNVERIFIED');
    const source = await fetchPublicAudienceCountsDetailed(env, channelId, scope.youtube_channel_id);
    if (!source.counts) return blocked('COUNCIL_PUBLIC_SOURCE_UNVERIFIED');
    if (cairoNow().date !== cairo.date) return blocked('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED');

    const recent14d = await loadRecent14DayTopicsAndVerses(db, channelId, cairo.date).catch(()=>null);
    if (!recent14d) return blocked('REPETITION_WINDOW_UNVERIFIED');
    const scheduled = meetingSlot === '10:15_morning_briefing' && !recoveryReceiptId;
    const founderFollowup=isTelegramAdhocSlot && !recoveryReceiptId && env.P2MEDIA_RUNTIME_ENV==='production';
    const inputs = (scheduled || founderFollowup) ? await councilInputs(db,channelId,await fetchLiveArabicTrends(env,{channelId}).catch(()=>null))
      .catch(()=>null) : null;
    let [marwanBrief, salmaSelfBrief] = (scheduled || founderFollowup)
      ? await Promise.all([
          loadLatestMarwanCompetitorBrief(db, { channelId, limit: 3, maxChars: 1100 }).catch(() => null),
          loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 750 }).catch(() => null),
        ])
      : [null, null];
    const hasBackupGemini = Boolean(String(env?.GEMINI_API_KEY_BACKUP || env?.GEMINI_API_KEY_BACKUP_2 || '').trim());
    const marwanFreshToday = Boolean(marwanBrief?.latest_scout_date === cairo.date);
    const salmaFreshRecent = Boolean(salmaSelfBrief?.signal_ids?.length > 0);
    // Essential Pre-Council Intelligence: Marwan same-day competitor viral video study + Salma own-channel visual self-audit.
    // Run in parallel (bounded <=24s) whenever EITHER is missing/stale for today so no Council convenes on stale/missing intelligence!
    if (scheduled && env?.P2MEDIA_RUNTIME_ENV === 'production' && hasBackupGemini && (!marwanFreshToday || !salmaFreshRecent)) {
      await Promise.race([
        Promise.all([
          !marwanFreshToday
            ? runDailyCompetitorVideoScout(db, env, {
                channelId,
                date: cairo.date,
                trendQueries: inputs?.audience?.queries || [],
              }).catch(() => null)
            : Promise.resolve(null),
          !salmaFreshRecent
            ? runSalmaChannelSelfVideoAudit(db, env, {
                channelId,
                date: cairo.date,
              }).catch(() => null)
            : Promise.resolve(null),
        ]),
        new Promise((resolve) => setTimeout(resolve, 24000)),
      ]);
      [marwanBrief, salmaSelfBrief] = await Promise.all([
        loadLatestMarwanCompetitorBrief(db, { channelId, limit: 3, maxChars: 1100 }).catch(() => marwanBrief),
        loadLatestSalmaSelfAuditBrief(db, { channelId, maxChars: 750 }).catch(() => salmaSelfBrief),
      ]);
    }
    const antiRepetitionContext = {
      google: inputs?.google, youtube: inputs?.youtube, audience:inputs?.audience,metrics:inputs?.metrics,channelFallback:inputs?.channelFallback,
      recentTitles: Array.from(new Set([...(inputs?.rows || []).map(m=>m.published_title), ...(recent14d.last_5_published_titles || []), ...(recent14d.topics || [])])).filter(Boolean).slice(0, 15),
      blockedVerses14d: recent14d.verses_14d || [],
      blockedVerses30d: Array.isArray(recent14d.verses_30d) ? recent14d.verses_30d : [],
      blockedSurahs14d: Array.isArray(recent14d.surahs_14d) ? recent14d.surahs_14d : [],
      dominantCooldownKeywords: Array.from(DOMINANT_COOLDOWN_STEMS),
      marwanCompetitorBrief: marwanBrief?.brief_ar || '',
      marwanSignalIds: marwanBrief?.signal_ids || [],
      salmaSelfAuditBrief: salmaSelfBrief?.brief_ar || '',
      salmaSelfAuditSignalIds: salmaSelfBrief?.signal_ids || [],
    };
    let result = await executePublicCouncilDecision(db, env, { councilDate: cairo.date, ...source.counts, recoveryReceiptId,
      founderFollowup, resumeScheduledCouncil: meetingSlot === '10:15_morning_briefing', antiRepetitionContext });
    if (!result?.ok) {
      const providerReason = result?.deepseek_failure?.error_code;
      if (['SANDBASE_COUNCIL_OUTPUT_TRUNCATED', 'SANDBASE_COUNCIL_TIMEOUT_OUTCOME_UNVERIFIED',
        'SANDBASE_COST_RECEIPT_UNVERIFIED'].includes(providerReason)) return blocked(providerReason);
      return blocked(result?.status || 'COUNCIL_PUBLIC_MODEL_UNVERIFIED');
    }
    const receipt = result.provider_response;
    const allowedGeminiModels = parseQualifiedGeminiModels(env, env.P2MEDIA_PUBLIC_GEMINI_QUALIFIED_MODEL);
    const geminiPrimary = !recoveryReceiptId && receipt?.provider === 'google_gemini'
      && allowedGeminiModels.length > 0
      && matchesQualifiedGeminiModel(receipt.model, allowedGeminiModels) && receipt.provider_returned === true
      && result.failover_triggered === false && result.llm_calls >= 1 && result.llm_calls <= allowedGeminiModels.length;
    const deepseekSecondary = receipt?.provider === 'sandbase_deepseek_free'
      && [DEEPSEEK_SANDBASE_FREE_MODEL_ID,...publicAlternates].includes(receipt.model) || receipt?.provider==='runcrate' && receipt.provider_returned===true;
    const protectedCouncil=(scheduled || founderFollowup) && result.scheduled_backup===true && result.failover_triggered===true
      && receipt?.provider==='cloudflare_workers_ai' && receipt.model==='@cf/openai/gpt-oss-120b'
      && receipt.provider_returned===true && receipt.usage?.cost_usd===0 && result.prior_trace_id;
    const emergencyPaidCouncil=(scheduled || founderFollowup) && result.scheduled_backup===true && result.failover_triggered===true
      && receipt?.provider==='sandbase_deepseek_paid_emergency'
      && String(env?.P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED || '').trim().toLowerCase() === 'true'
      && receipt.provider_returned===true
      && ['PROVIDER_REPORTED','TOKEN_ESTIMATED'].includes(receipt.usage?.cost_evidence_source)
      && typeof receipt.usage?.cost_usd==='number' && receipt.usage.cost_usd>=0 && receipt.usage.cost_usd<=0.05
      && result.prior_trace_id;
    const geminiBackupCouncil=(scheduled || founderFollowup) && result.scheduled_backup===true && result.failover_triggered===true
      && receipt?.provider==='google_gemini_backup_free'
      && ['gemini-3.8-flash','gemini-4-hydrogen','gemini-3.7-flash','gemini-3.6-flash'].includes(receipt.model)
      && receipt.provider_returned===true
      && receipt.usage?.cost_usd===0
      && receipt.usage?.cost_evidence_source==='GOOGLE_GEMINI_BACKUP_FREE_TIER'
      && result.prior_trace_id;
    if ((!geminiPrimary && !deepseekSecondary && !protectedCouncil && !emergencyPaidCouncil && !geminiBackupCouncil) || result.provider !== receipt.provider
        || result.model !== receipt.model || (!emergencyPaidCouncil && receipt.usage?.cost_usd !== 0) || !result.trace_id
        || !/^[A-Za-z0-9_.:-]{1,128}$/.test(receipt.response_id || '') || containsCredentialPattern(receipt.response_id)
        || receipt.response_id === env.SANDBASE_API_KEY
        || receipt.response_id === env.P2MEDIA_TELEGRAM_FREE_GEMINI_API_KEY
        || receipt.response_id === env.GEMINI_API_KEY_BACKUP
        || receipt.response_id === env.GEMINI_API_KEY_BACKUP_2) return blocked('COUNCIL_PUBLIC_RECEIPT_UNVERIFIED');
    let proposed = parsePublicCouncilDecision(result,channelId);
    if (!proposed) return blocked('COUNCIL_PUBLIC_DECISION_INCOMPLETE');
    let khalidCriticReview = null;
    const remBeforeCriticMs = requestContext() ? (104000 - (Date.now() - requestContext().start)) : 60000;
    // Run Khalid (AGT-14) Critic on ALL scheduled Councils (including DeepSeek Paid / Google Gemini Backup!)
    // whenever >=34s remain in the request budget so repetitive ideas are rejected & rewritten BEFORE saving!
    if (scheduled && !recoveryReceiptId && env?.P2MEDIA_RUNTIME_ENV === 'production' && hasBackupGemini && (antiRepetitionContext.recentTitles?.length > 0) && remBeforeCriticMs >= 34000) {
      khalidCriticReview = await runCouncilCriticPass(env, {
        db,
        channelId,
        proposedDecision: proposed,
        recentTitles: antiRepetitionContext.recentTitles,
        marwanBriefAr: antiRepetitionContext.marwanCompetitorBrief,
        salmaSelfAuditAr: antiRepetitionContext.salmaSelfAuditBrief,
      }).catch(() => ({ approved: true, skipped: true }));
      const remAfterCriticMs = requestContext() ? (104000 - (Date.now() - requestContext().start)) : 60000;
      if (khalidCriticReview && khalidCriticReview.approved === false && khalidCriticReview.revision_guidance_ar && remAfterCriticMs >= 26000) {
        const revResult = await executePublicCouncilDecision(db, env, {
          councilDate: cairo.date,
          ...source.counts,
          recoveryReceiptId,
          founderFollowup,
          resumeScheduledCouncil: true,
          khalidRevisionRound: 1,
          antiRepetitionContext: {
            ...antiRepetitionContext,
            khalidCriticFeedback: `${khalidCriticReview.critique_ar} | التوجيه: ${khalidCriticReview.revision_guidance_ar}`,
          },
        }).catch(() => null);
        const revProposed = revResult?.ok ? parsePublicCouncilDecision(revResult, channelId) : null;
        if (revProposed && revResult?.provider_response?.response_id) {
          // Adopt Khalid's revised editorial proposal while keeping canonical primary Council provenance trace_id synced
          proposed = revProposed;
          khalidCriticReview.revised_applied = true;
          khalidCriticReview.revision_trace_id = revResult.trace_id || null;
        }
      }
    }
    if (cairoNow().date !== cairo.date) return blocked('COUNCIL_PUBLIC_SOURCE_DATE_UNVERIFIED');

    const decision = {
      ...proposed, studio_state: HOLD_FOR_PRODUCTION_RELEASE, production_plan_approved: false,
      scope: 'PUBLIC_YOUTUBE_AGGREGATES_ONLY', model_generated: true, independent_employee_deliberation_verified: false,
      independent_private_analysis_verified: false,
      source: { platform: 'youtube', fetched_on_cairo_date: cairo.date, ...source.counts },
      provenance: { model: result.model, provider: receipt.provider, response_id: receipt.response_id,
        trace_id: result.trace_id, cost_usd: emergencyPaidCouncil ? receipt.usage.cost_usd : 0, llm_calls: result.llm_calls,
        ...(result.resumed_public_council ? { source_snapshot_refreshed: true } : {}),
        ...(protectedCouncil || emergencyPaidCouncil || geminiBackupCouncil ? { prior_trace_id: result.prior_trace_id, failover_reason: result.failover_reason } : {}),
        routing: emergencyPaidCouncil ? 'EMERGENCY_PAID_SANDBASE' : geminiBackupCouncil ? 'EMERGENCY_BACKUP_GEMINI_FREE' : protectedCouncil?'PROTECTED_WORKERS_AI':receipt.provider==='runcrate'?'RUNCRATE_FREE':result.resumed_public_council ? 'RESUMED_WITH_DEEPSEEK' : geminiPrimary ? 'GEMINI_PRIMARY'
          : result.gemini_skipped_cooldown ? 'DEEPSEEK_AFTER_GEMINI_COOLDOWN'
            : result.gemini_skipped_reason ? 'DEEPSEEK_WITHOUT_GEMINI_ATTEMPT' : 'GEMINI_TO_DEEPSEEK',
        ...(result.gemini_skipped_reason ? { gemini_skipped_reason: result.gemini_skipped_reason } : {}),
        ...(result.reconciled_previous_receipt ? { reconciled_previous_receipt: result.reconciled_previous_receipt } : {}) },
    };
    if (scheduled || founderFollowup) {
      const signals = result.councilSignals || {};
      if(signals.metrics) Object.assign(decision.source,signals.metrics,{comments:signals.commentSample,
        comments_status:signals.commentSample?'عينة منقحة':'غير متاح'});
      decision.council_context = { ...signals, pool: inputs?.rows[0]?.pool ?? null,
        marwan_competitor_signal_ids: antiRepetitionContext.marwanSignalIds || [],
        salma_self_audit_signal_ids: antiRepetitionContext.salmaSelfAuditSignalIds || [],
        ...(khalidCriticReview && !khalidCriticReview.skipped ? { khalid_critic_review: khalidCriticReview } : {}),
        memories: (inputs?.rows || []).filter(m=>signals.titles?.includes(m.published_title))
          .map(m=>({id:m.id,title_ar:m.title_ar,injected:m.published_title})),
        warnings: await draftWarnings(db,channelId,cairo.date,decision).catch(()=>null) };
    }
    const saved = await db.prepare(`INSERT OR IGNORE INTO creator_meetings
      (id,channel_id,meeting_date,meeting_slot,chair_agent_id,live_stats_json,outliers_json,decision_json,model_used,created_at)
      SELECT ?, ?, ?, ?, 'AGT-01', ?, '[]', ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM creator_channels WHERE id = ? AND auto_pilot_enabled = 1)
        AND EXISTS (SELECT 1 FROM omega_control_state WHERE id = 'global' AND kill_switch_active = 0 AND kill_epoch = ?)
        AND NOT EXISTS (SELECT 1 FROM creator_meetings WHERE id = ? AND channel_id = ?)
        AND date('now', ?) = ?`)
      .bind(id, channelId, cairo.date, meetingSlot, JSON.stringify(decision.source), JSON.stringify(decision),
        result.model, cairoNow().iso, channelId, control.kill_epoch, id, channelId, cairo.offset, cairo.date).run();
    if (saved?.success !== true || saved?.meta?.changes !== 1) return blocked('RECONCILIATION_REQUIRED');
    // Only a newly persisted scheduled Council may hand off public work.
    // A founder follow-up never restarts a workday or grants a release.
    const handoff = MORNING_COUNCIL_SLOTS.includes(meetingSlot) && !recoveryReceiptId
      ? await queueVerifiedFounderPublicWorkday(env,{updateId:Number(cairo.date.replaceAll('-','')),commitSha:env.CF_PAGES_COMMIT_SHA,scheduledMeeting:id})
      : null;
    const minutes = scheduled ? await readMinutes(db,channelId,cairo.date).catch(()=>null) : null;
    return { ok: true, id, channel_id: channelId, meeting_date: cairo.date, meeting_slot: meetingSlot,
      ...(minutes ? { council_report_ar: minutes } : {}),
      workday_status:handoff?.status, status: HOLD_FOR_PRODUCTION_RELEASE, model_used: result.model, decision, queued: false, scheduled: false, published: false,
      notify_telegram: false, retryable: false };
  } catch { return blocked('COUNCIL_PUBLIC_OUTCOME_UNVERIFIED'); }
}

export async function conveneChannelExecutiveMeeting(env, { channelId = 'zozo_crew', meetingSlot = '09:00_daily_council', notifyTelegram = false, directiveAr = '', previousDayOutcomeAr = '', strictHydrogen = false, replayOfMeetingId = null, recoveryReceiptId = null } = {}) {
  const db = env?.DB;
  const cairo = cairoNow();
  // The legacy implementation constructs a private prompt regardless of
  // the meeting label. A manual label must not bypass production checks.
  const requiresTrustedIngress = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  if (recoveryReceiptId && (!requiresTrustedIngress || channelId !== PUBLIC_COUNCIL_CHANNEL
      || !COUNCIL_RECEIPT_UUID.test(recoveryReceiptId))) {
    return { ok: false, status: 'COUNCIL_RECOVERY_NOT_AUTHORIZED', retryable: false };
  }
  if (!requiresTrustedIngress) await ensureCreatorTables(db);
  const channelState = await db.prepare('SELECT auto_pilot_enabled, updated_at FROM creator_channels WHERE id = ?')
    .bind(channelId).first().catch(() => null);
  if (!channelState) return { ok: false, status: 'COUNCIL_CHANNEL_UNVERIFIED', retryable: false };
  if (channelId === 'zozo_crew' || Number(channelState.auto_pilot_enabled) !== 1) {
    return { ok: false, skipped: true, status: 'COUNCIL_CHANNEL_PAUSED', retryable: false };
  }
  const scheduled = !replayOfMeetingId && MORNING_COUNCIL_SLOTS.includes(meetingSlot);
  const savedMorningCouncil = () => db.prepare(
    `SELECT id, decision_json FROM creator_meetings WHERE channel_id = ? AND meeting_date = ? AND meeting_slot IN (?, ?)
      ORDER BY created_at ASC LIMIT 1`
  ).bind(channelId, cairo.date, ...MORNING_COUNCIL_SLOTS).first();
  if (scheduled) {
    const existing = await savedMorningCouncil();
    if (existing?.id) return alreadySavedCouncil(existing);
  }
  // This release has no trusted Council-specific ingress for the pinned
  // account or a governor reservation for the dual path. Neither a generic
  // key nor enablement flags establish privacy, model qualification or quota.
  if (requiresTrustedIngress) {
    if (!strictHydrogen && channelId === PUBLIC_COUNCIL_CHANNEL && PUBLIC_COUNCIL_SLOTS.has(meetingSlot)
        && !replayOfMeetingId && !directiveAr.trim() && !previousDayOutcomeAr.trim()
        && env.P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS === 'verified-no-charge-429'
        && env.P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED === 'true'
        && env.P2MEDIA_DEEPSEEK_QUALIFIED === 'true') {
      return runPublicCouncilOnExistingPath(env, { channelId, cairo, meetingSlot, recoveryReceiptId });
    }
    return {
      ok: false,
      status: 'COUNCIL_PROVIDER_GOVERNANCE_UNVERIFIED',
      retryable: false,
      blocked_on: ['CURRENT_COUNCIL_MODEL_QUALIFICATION', 'COUNCIL_PROVIDER_PRIVACY_SCOPE', 'SERVER_VERIFIED_CAPACITY_RESERVATION'],
    };
  }
  if (!env?.GEMINI_API_KEY) return { ok: false, status: 'COUNCIL_MODEL_UNAVAILABLE', retryable: false };
  // Guard Cloudflare Pages' 50-subrequest Free-Tier ceiling:
  // Only run heavy YouTube Analytics + Reporting sync if channel wasn't already synced within the last 30 minutes!
  const recentlySynced = isChannelRecentlySynced(channelState.updated_at, cairo.iso, 30);
  const [liveSync, reportingSync] = recentlySynced
    ? [null, null]
    : await Promise.all([
        syncLiveYouTubeChannelStats(env, channelId).catch(() => null),
        syncYouTubeReportingJobsAndReports(env, { channelId, maxDownloadsPerRun: 1 }).catch(() => null),
      ]);
  const shortsIntel = {
    videos_collected: Number((await db.prepare("SELECT COUNT(*) AS c FROM yt_shorts_intelligence WHERE channel_id = ? AND window_label = 'rolling_28d'").bind(channelId).first().catch(() => ({ c: 0 })))?.c || 0),
  };
  const salmaLearning = await runSalmaAudienceLearningEngine(db, { channelId }).catch(() => null);
  const persistedCommentsRows = (await db.prepare(
    `SELECT video_id, viewer_anon_id, comment_text, likes_count, published_at
       FROM yt_recent_comments
      WHERE channel_id = ?
      ORDER BY published_at DESC, likes_count DESC
      LIMIT 8`
  ).bind(channelId).all().catch(() => ({ results: [] })))?.results || [];
  let effectiveComments = (liveSync?.recent_comments || []).length
    ? liveSync.recent_comments
    : persistedCommentsRows.map((r) => ({ text: r.comment_text, author: r.viewer_anon_id, video_id: r.video_id, likes: r.likes_count }));
  if (effectiveComments.length === 0 && !recentlySynced) {
    const cSync = await syncYouTubeAudienceComments(env, { channelId, maxVideos: 10, maxPagesPerVideo: 2 }).catch(() => null);
    if (Array.isArray(cSync?.recent_comments) && cSync.recent_comments.length) {
      effectiveComments = cSync.recent_comments;
    }
  }
  const agt16PsychBrief = await analyzeAudiencePsychologyFromD1(db, { channelId, limit: 20 }).catch(() => null);
  const agt16PsychPromptLine = summarizePsychologyBriefForPrompt(agt16PsychBrief);
  const publishOptimizer = await computeOptimalPublishSchedule(db, { channelId }).catch(() => unavailablePublishSchedule('observation_read_unavailable'));
  const portfolioStrategy = await getOrUpdatePortfolioStrategy(db, { channelId }).catch(() => ({ proven_pct: 60, variation_pct: 30, experimental_pct: 10 }));
  const salmaFeedbackList = await loadLatestSalmaFeedbackForAgents(db, { channelId }).catch(() => []);
  const salmaFeedbackStr = salmaFeedbackList.map((f) => `[${f.target_agent_id}] ${f.actionable_recommendation_ar}`).join(' | ') || 'قيد جمع العينات';
  const liveCtrDisplay = reportingSync?.impression_weighted_summary?.impression_weighted_ctr_pct !== null && reportingSync?.impression_weighted_summary?.impression_weighted_ctr_pct !== undefined
    ? `${reportingSync.impression_weighted_summary.impression_weighted_ctr_pct}% (مرجّح عبر ${reportingSync.impression_weighted_summary.total_impressions} انطباع من YouTube Reporting API)`
    : 'PENDING_DATA (تم إنشاء مهام channel_reach_basic_a1 و channel_reach_combined_a1 — بانتظار أول تقرير CSV رسمي من Google بدون افتراض صفر!)';
  const liveCountriesStr = (liveSync?.top_countries || []).length
    ? liveSync.top_countries.slice(0, 5).map((g) => `${g.country} ${g.share_pct}%`).join('، ')
    : 'غير متاح حالياً من API';
  const liveTopVideosStr = (liveSync?.top_videos || []).length
    ? liveSync.top_videos.slice(0, 5).map((v) => `«${v.title}» (${v.views} مشاهدة، احتفاظ ${v.avg_pct_viewed}%، +${v.subs_gained || 0} مشترك، ${v.likes} لايك)`).join(' | ')
    : 'غير متاح حالياً من API';
  const liveCommentsStr = effectiveComments.length
    ? effectiveComments.slice(0, 6).map((c) => `«${String(c.text || '').slice(0, 90)}» [${c.video_id || 'ch'}]`).join(' | ')
    : 'لا توجد تعليقات محفوظة بعد';

  const chRow = await db.prepare('SELECT * FROM creator_channels WHERE id = ?').bind(channelId).first();
  if (!chRow) throw new Error(`Channel ${channelId} not found`);
  const bible = JSON.parse(chRow.character_bible_json || '{}');

  const recentEps = (await db.prepare(
    'SELECT title_ar, format, dialect, script_json, ypp_score, publish_status, views_count, ctr_percent, avg_pct_viewed FROM creator_episodes WHERE channel_id = ? ORDER BY created_at DESC LIMIT 10'
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];

  const recentDirectingStyles = recentEps.slice(0, 5).map((e) => {
    const s = (() => { try { return JSON.parse(e.script_json || '{}'); } catch { return {}; } })();
    return `${s.directing_style_ar || s.scene_theme || 'auto'} (${s.visual_engine || 'auto'}, lip=${Boolean(s.use_lip_sync)})`;
  }).join(' | ') || 'لا يوجد بعد';

  const agentMemory = await loadAgentMemoryContext(db, {
    channelId,
    limit: 12,
    queryAr: `${directiveAr || ''} ${previousDayOutcomeAr || ''}`.trim(),
  });
  const individualMemories = await loadIndividualEmployeeMemories(db, {
    channelId,
    limit: 6,
  }).catch(() => []);
  const individualMemoryBrief = individualMemories.length
    ? `\nذاكرة الموظفين الفردية (Individual Employee Memory — أضف دليل تطبيقها في قرارات اليوم):\n${individualMemories.map((m) => `- [${m.id} | ${m.employee_id} | طُبّق ${m.times_applied}×]: ${m.lesson_ar}`).join('\n')}\n`
    : '';

  const qaBlockedEps = (await db.prepare(
    `SELECT id, title_ar, format, qa_report_json, COALESCE(remediation_count, 0) AS remediation_count
     FROM creator_episodes WHERE channel_id = ? AND publish_status = 'qa_blocked_needs_fix'
     ORDER BY updated_at DESC LIMIT 4`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const qaBlockedSummary = qaBlockedEps.map((b) => {
    const q = (() => { try { return JSON.parse(b.qa_report_json || '{}'); } catch { return {}; } })();
    const issues = Array.isArray(q.issues) ? q.issues.join('، ') : 'يحتاج إصلاح جودة';
    return `${b.id} («${b.title_ar}» | format=${b.format} | score=${q.score ?? '?'}/100 | عيوب ليلى: ${issues})`;
  }).join(' || ');

  // Live SEO + Real-Time Egypt Trends (skip heavy 10-subrequest probeLiveCapabilities inside /api/meeting so we NEVER hit Cloudflare's 50-subrequest 1101 ceiling!)
  const [seoProbe, trendRadar] = await Promise.all([
    researchLiveTagsAndHashtags(env, {
      topicAr: chRow.niche_ar,
      channel: chRow,
      dialect: 'egyptian',
      format: 'short',
      skipAiSeo: true,
    }),
    fetchLiveArabicTrends(env),
  ]);
  const sysDiag = {
    probes: {
      cloudflare_flux_images: { status: env?.AI ? 'active_free_tier' : 'cloud_worker' },
      gemini_tts_voices: { status: env?.GEMINI_API_KEY ? 'active_free_tier_20rpd' : 'missing' },
      gemini_image_api: { status: 'paid_tier_only_skipped' },
      gemini_omni_video_api: { status: 'paid_tier_only_skipped' },
    },
    credit_bottlenecks_detected: ['Zero-Cost Mode ($0): Cloudflare FLUX.2 Klein + HF ZeroGPU + CPU Lip-Sync + Gemini Free Tier'],
  };
  const liveTrendsStr = (trendRadar.trends || []).map((t) => `[مصر] ${t.topic}`).join(' | ') || 'غير متاح حالياً';
  const liveYtTrendEgStr = (trendRadar.youtube_trending_eg || []).slice(0, 5).map((v) => `«${v.title.slice(0, 55)}» (${v.views.toLocaleString('en-US')} مشاهدة)`).join(' | ') || 'غير متاح حالياً';
  const liveResourcesStr = JSON.stringify({
    gemini_image_api: sysDiag.probes?.gemini_image_api?.status,
    gemini_omni_video_api: sysDiag.probes?.gemini_omni_video_api?.status,
    cloudflare_flux_images: sysDiag.probes?.cloudflare_flux_images?.status,
    gemini_tts_voices: sysDiag.probes?.gemini_tts_voices?.status,
    bottlenecks: sysDiag.credit_bottlenecks_detected,
  });

  const charsSummary = (bible.characters || []).map((c) => `${c.name_ar} (صوت ثابت: ${c.locked_voice}, شكل ثابت: ${c.locked_appearance_en})`).join(' | ');
  const recent14d = await loadRecent14DayTopicsAndVerses(db, channelId, cairo.date);
  const recentTitles = Array.from(new Set([...recentEps.map((e) => e.title_ar), ...recent14d.topics])).filter(Boolean).join(' | ') || 'لا توجد حلقات جديدة بعد عبر CreatorOS';
  const bannedVerses14dStr = (recent14d.verses_30d || recent14d.verses || []).length ? (recent14d.verses_30d || recent14d.verses).join('، ') : 'لا توجد آيات محظورة حالياً';
  const bannedSurahs14dStr = (recent14d.surahs_14d || []).length ? recent14d.surahs_14d.join('، ') : 'لا توجد سور محظورة حالياً';
  const dominantCooldownKeywordsStr = Array.from(DOMINANT_COOLDOWN_STEMS).join('، ');

  const isTamanina = chRow.id !== 'zozo_crew' && chRow.id !== 'p2tech_yt';
  const isReligiousChannel = versePolicy(chRow.id)==='OPTIONAL';
  let decision = null;
  let modelUsed = null;

  const omegaObservations = replayOfMeetingId
    ? { status: 'REPLAY_NO_OBSERVATION_COLLECTION', discovery_ids: [] }
    : await recordMeetingCuriosityObservations(env, { channel: chRow, sync: liveSync })
        .catch(() => ({ status: 'OBSERVATION_PERSISTENCE_UNVERIFIED', discovery_ids: [] }));
  const omegaCollaboration = omegaObservations.evidence_ids?.length
    ? await proposeFromCouncilObservations(db, env, { channelId, evidenceIds: omegaObservations.evidence_ids })
        .catch(() => ({ status: 'COLLABORATION_UNVERIFIED', llm_calls: null }))
    : { status: 'NO_SCOPED_OBSERVATIONS', llm_calls: 0 };
  const cairoSeason = getCairoSeasonContext(cairo.date);
  const omegaEnrichment = await runPreMeetingIntelligenceEnrichment(db, env, {
    channelId,
    meetingSlot,
    replayOfMeetingId: replayOfMeetingId || null,
    directiveAr,
    recentEps,
    chRow,
  }).catch(() => ({ active: false, operating_mode: 'LEGACY', drives_live: false, prompt_injection_block_ar: '' }));
  const omegaPromptBlock = omegaEnrichment?.prompt_injection_block_ar
    ? `\n${omegaEnrichment.prompt_injection_block_ar}\n`
    : '';
  if (env?.GEMINI_API_KEY) {
    const prompt = isTamanina
      ? `أنت مجلس الخبراء التنفيذي المستقل (16 موظفاً في P2Media) لقناة «${chRow.name}» (${chRow.handle}) بتاريخ ${cairo.date}.
هوية القناة: ${bible.world_premise_ar || chRow.niche_ar}
مبدأ القيادة والحرية المطلقة للموظفين (توجيه المؤسس الصريح — عقلية الانتشار الفيروسي وأعلى Modern Graphic):
- لكم **مطلق الحرية الإبداعية الكاملة 100%** في الكتابة (3 إلى 6 مشاهد، اختيار الموضوع والأسلوب والإيقاع) والإخراج (فيديوهات طبيعة/عمارة/كون/مشاهد سينمائية هادئة مرخّصة من Pixabay/Pexels/Wikimedia، أو لوحات أصلية بـ Cloudflare FLUX مع الالتزام بضابط الحشمة الشرعية، أو موشن جرافيك/تايبوجرافي/وايت بورد/إنفوجرافيك، وتصميم الكادر بحرية بدون أي قوالب مكررة!).
- **معيار الانتشار الفيروسي والإبداع البصري (عقلية خبير نمو ومصمم Modern Graphic — مروان AGT-02 + يارا AGT-05 + مالك AGT-15):**
  • كل فكرة، هوك، كادر، وThumbnail لازم يتصمّم بعقلية **«إيه اللي يوقف إبهام المشاهد في 0.3 ثانية ويخلّيه يكمل الفيديو للآخر ويبعته لغيره على واتساب ويشترك في القناة؟»** (Curiosity Gap + صدق إنساني + تشويق بصري عصري بمستوى قنوات 2026 الرائدة مثل ثمانية وأرقى قنوات الـ Shorts العالمية — ممنوع تماماً الشكل التقليدي الممل!).
  • **يارا (AGT-05)** تختار بحرية لكل حلقة نظام Modern Graphic (\`editorial_luxury | kinetic_spotlight | modern_bento_glass | split_cinematic\`) + نمط Viral Thumbnail (\`curiosity_spotlight | editorial_poster | split_contrast_badge | cinematic_minimal_glow\`) + عبارة غلاف فيرال قصيرة تخطف العين (3–6 كلمات) + كلمتين بارزتين (\`highlight_keywords_ar\`)، وهتراجع الفريمات بعينها عبر Vision قبل النشر وترفع جودتها تلقائياً لو أقل من 85/100!
- **مراجعة الضوابط الشرعية ومنع الشبهات (مسؤولية هاجر AGT-07 وليلى AGT-11 — معمّمة على كل القنوات):**
  1) خلوّ المحتوى تماماً من أي شبهة شرعية أو أخلاقية أو فتاوى خلافية أو أحاديث غير موثّقة أو تنجيم/أبراج أو طائفية.
  2) ${isReligiousChannel ? choicePrompt+' عند اختيار التلاوة فقط: الآية القرآنية تُكتب رقمها الصحيح فقط في `surah_ayah_ref` وتُجلب تلقائياً بالرسم العثماني وتلاوة قارئ بشري معتمد (`ar.alafasy` / `ar.husary` / `ar.minshawi`) — ممنوع TTS للقرآن نهائياً! وصفر موسيقى، والالتزام بضابط الحشمة الشرعية (POLICY_RELIGIOUS_MODESTY_GUARD: يُسمح بالرجال والأشخاص والظلال والطيور والحيوانات والطبيعة، ويُمنع فقط الصور غير المحتشمة أو النساء غير المحجبات).' : 'مراعاة دستور القناة والضوابط الشرعية والأخلاقية، وصفر سرقة محتوى من تيك توك أو إنستجرام.'}
  3) اختاروا بحرية مطلقة \`visual_engine\` (\`"engine_b_stock_footage"\` أو \`"flux_ai_scenic"\` أو \`"engine_c_motion_board"\` أو \`"engine_d_hybrid"\`) بدون أي تقييد بقالب ثابت.
- **هدف النمو وزيادة المشتركين (YPP Growth Mission):** القناة الآن عند **${chRow.subscribers} مشترك** و **${chRow.views_28d} مشاهدة (28 يوم)** و **${chRow.watch_hours_28d} ساعة مشاهدة** ومتوسط احتفاظ **${chRow.avg_pct_viewed}%** — الهدف الأساسي لكل اجتماع هو **مضاعفة المشتركين نحو 500 ثم 1,000 مشترك (YPP)** عبر:
  • تحليل الفيديوهات اللي جابت أعلى مشتركين واحتفاظ ومشاركات أدناه والبناء على أسباب نجاحها (باستراتيجية ${portfolioStrategy.proven_pct}% أنماط ناجحة + ${portfolioStrategy.variation_pct}% تنويعات + ${portfolioStrategy.experimental_pct}% تجارب جديدة).
  • وضع دعوة هادئة وطبيعية للتعليق أو المتابعة في آخر الحلقة وفي التعليق المثبّت بدون إلحاح مزعج.
- **أنجح فيديوهات القناة الحقيقية (مع عدد المشتركين الجدد لكل فيديو):** ${liveTopVideosStr}
- **أعلى دول الجمهور:** ${liveCountriesStr} | **الـ CTR الحقيقي:** ${liveCtrDisplay}
- **آخر تعليقات الجمهور الحية (لاستلهام أسئلتهم ومشاكلهم):** ${liveCommentsStr}
- **توصيات سلمى (AGT-04 تحليل الجمهور):** ${salmaFeedbackStr}
${agt16PsychPromptLine ? `${agt16PsychPromptLine}\n` : ''}- **الواقع الزمني الآن (${cairoSeason.season_ar} — ${cairo.date}):** ${cairoSeason.guidance_ar}
- **ترندات الشارع المصري الحية الآن للاستلهام الإنساني الهادئ إن ناسبت:** ${liveTrendsStr.slice(0, 260)} | ${liveYtTrendEgStr.slice(0, 260)}
- **آخر العناوين والمواضيع في آخر 14 يوم (حظر صارم للتكرار):** ${recentTitles.slice(0, 520)}
${isReligiousChannel ? 'BANNED_VERSES_14D='+JSON.stringify(recent14d.verses_14d)+' BANNED_VERSES_30D='+bannedVerses14dStr : ''}
- **الكلمات المهيمنة في آخر العناوين المنشورة (للسياق فقط):** ${dominantCooldownKeywordsStr}${omegaPromptBlock}
أرجع JSON صالح مختصر فقط:
{
  "autonomy_mode": "FULL_EXECUTIVE_AUTONOMY",
  "meeting_summary_ar": "ملخص قرارات الموظفين اليوم ولماذا اختاروا هاتين الفكرتين والشكلين البصريين لزيادة المشتركين والاحتفاظ",
  "growth_diagnosis_ar": "تحليل نمو المشتركين والاحتفاظ والمشاركات بناءً على أرقام القناة الحية",
  "algorithm_cohesion_note_ar": "توجيه نادية AGT-13",
  "credit_crisis_solution_ar": "تشغيل 100% على CPU بدون GPU ($0.00)",
  "autonomous_actions": ["قرار 1", "قرار 2"],
  "today_primary_slot": {"format": "اختيار الفريق", "dialect": "egyptian", "scene_theme": "اسم_إنجليزي_حر", "directing_style_ar": "وصف بشري بسيط للشكل البصري المختار بدون مصطلحات تقنية", "hud_badge_ar": "", "visual_engine": "engine_b_stock_footage | engine_c_motion_board | engine_d_hybrid | flux_ai_scenic", "motion_mode": "islamic_geometric_patterns | arabic_kinetic_typography | infographics | timelines | animated_diagrams | whiteboard_animation | creative_cinematic_motion_graphics", "use_lip_sync": false, "target_duration_sec": 28, "recommended_publish_time_cairo": "أي ساعة تختارها نادية وسلمى بحرية على مدار الـ 24 ساعة بصيغة HH:MM القاهرة مثل 05:30 أو 14:00 أو 19:00 أو 23:00 (توصية البيانات الحالية: ${publishOptimizer.recommended_primary_cairo || 'غير متاح من البيانات'})", "topic_ar": "...", "hook_ar": "سؤال إنساني دافئ في أول ثانيتين", "goal_ar": "الهدف الواضح من الحلقة (مثلاً زيادة المشتركين أو رفع الإكمال والمشاركات) بكلام بشري بسيط", "why_chosen_ar": "ليه الفريق اختار الحلقة دي النهارده بالذات بناءً على بيانات الجمهور والواقع، بلغة مصرية بشرية طبيعية مفهومة"},
  "today_secondary_slot": {"format": "اختيار الفريق", "dialect": "egyptian", "scene_theme": "اسم_إنجليزي_حر_مختلف", "directing_style_ar": "وصف بشري بسيط لشكل بصري مختلف ومبتكر", "hud_badge_ar": "", "visual_engine": "engine_b_stock_footage | engine_c_motion_board | engine_d_hybrid | flux_ai_scenic", "motion_mode": "arabic_kinetic_typography | infographics | timelines | animated_diagrams | islamic_geometric_patterns | whiteboard_animation | creative_cinematic_motion_graphics", "use_lip_sync": false, "target_duration_sec": 28, "recommended_publish_time_cairo": "ساعة مختلفة تختارها نادية وسلمى بحرية على مدار الـ 24 ساعة بصيغة HH:MM القاهرة (توصية البيانات الحالية: ${publishOptimizer.recommended_secondary_cairo || 'غير متاح من البيانات'})", "topic_ar": "...", "hook_ar": "سؤال إنساني دافئ مختلف", "goal_ar": "الهدف الواضح من الحلقة التانية بكلام بشري بسيط", "why_chosen_ar": "ليه الفريق اختار الحلقة التانية دي بالذات، بلغة مصرية بشرية طبيعية مفهومة"},
  "autonomous_initiative": {"proposed_by_agent_id": "معرّف صاحب المبادرة الفعلي من ${Object.keys(CANONICAL_AGENT_BY_ID).join(', ')}", "scope_category": "visual_direction | hook_technique | pacing_style | creative_method", "title_ar": "...", "rationale_ar": "...", "evidence_basis_ar": "..."},
  "memory_lesson_to_save_ar": "درس واحد مهم يُحفظ لذاكرة مساحة طمأنينة",
  "ypp_priority_ar": "أصالة بصرية وموشن جرافيك فريد لكل حلقة"
}`
      : `أنت مجلس الخبراء التنفيذي المستقل (13 Agents + 3 إيجنتس مساعدين متخصصين بعقل gemini-4-hydrogen) في P2Media لقناة «${chRow.name}» (${chRow.handle}) بتاريخ ${cairo.date}.
${formatHelperPodBrief('strategy_meeting')}
مبدأ القيادة والحرية المطلقة:
- أنتم فريق من 13 خبيراً محترفاً ولكم **مطلق الحرية الإخراجية والإبداعية** مكان صاحب القناة من التخطيط حتى التنفيذ والنتائج بدون أي قوالب مبرمجة أو تكرار!
- **القيد الوحيد الثابت:** فيديوهات قناة «عائلة زوزو» **بالعامية المصرية الكوميدية 100%** (dialect="egyptian" دائماً — ممنوع تماماً عناوين الفصحى الجامدة مثل «كيف تتجنب / كيف تدير» وممنوع الخليجي أو أي لهجة أخرى!).
- **الواقع الزمني والمناخي الآن (${cairoSeason.season_ar} — ${cairo.date}):** ${cairoSeason.guidance_ar}
- **الاعتماد الذكي على ترندات مصر الحية (توجيه مروان AGT-02):** اجعلوا **واحدة على الأقل** من حلقتي اليوم تستلهم أو تسخر بلطف من ترند مصري حي مناسب للكوميديا من قائمة Google Trends EG أو YouTube Trending EG أدناه بلمسة عائلة زوزو البيتية (تجاهلوا السياسة والأخبار الحزينة أو المثيرة للجدل تماماً).
- **سياسة المؤسس المعتمدة (Shorts-Only — 2 Shorts يومياً × 5 مشاهد بـ 0 جنيه):**
  • **التركيز الكامل على Shorts فقط (format="short"، scenes_count=5، مدة 20–25 ثانية)** لكل من today_primary_slot (الساعة 6 مساءً بتوقيت القاهرة) و today_secondary_slot (الساعة 9 مساءً بتوقيت القاهرة).
  • **ممنوع اقتراح فيديوهات طويلة (format="long") حالياً** لأن كوتا **HF ZeroGPU (~300s/day)** و **Gemini 3.8 Acting TTS (20 جملة/يوم)** مصممة بدقة لـ **2 Shorts × 5 مشاهد = 10 مشاهد يومياً (~206s GPU + 10 جمل تمثيل + 1,096 Neurons = $0.00)** مع هامش أمان للـ retries!
  • ابتكروا بحرية مطلقة في كل Short أسلوباً وموقفاً بيتياً واقعياً جديداً للقطط الحقيقية يناسب ${cairoSeason.season_ar} وترندات الشارع المصري اليوم بدون تكرار!
- اختاروا لكل حلقة:
  1) visual_engine: "cinematic_ai_scenes" دائماً (صور بيتية واقعية 1:1 بالصور المرجعية الحقيقية للأربع قطط + تحريك Wan2.2-Fast على ZeroGPU؛ ممنوع تماماً "real_video_broll").
  2) use_lip_sync: false دائماً في مشاهد الـ Short السينمائية المتحركة بـ Wan2.2-Fast (وفعّل true فقط في البودكاست podcast_studio).
  3) directing_style_ar: وصف حر لأسلوب الإخراج الواقعي للحلقة (5 مشاهد سريعة بإيقاع Shorts).
  4) hud_badge_ar: اتركوه فارغاً "" لسينما بيتية صافية بدون شارات فوق الشاشة إلا عند الضرورة القصوى.
${previousDayOutcomeAr ? `\nنتائج وتغذية راجعة حقيقية من الشغل السابق (تحمّلوا المسؤولية كاملة وعالجوا أي تقصير فوراً في خطة اليوم): ${String(previousDayOutcomeAr).slice(0, 700)}\n` : ''}
${qaBlockedSummary ? `\nإنذار جودة حقيقي من ليلى (AGT-11) — حلقات مرفوضة في الريندر وتحتاج تعديل وتصحيح فوري لقراراتكم (ممنوع تجاهلها أو تكرار نفس العيب!): ${qaBlockedSummary.slice(0, 600)}\n` : ''}
${agentMemory.formatted_ar ? `\nذاكرة الفريق طويلة المدى (Persistent Memory — توجيهات المؤسس ودروس ليلى والجمهور من الأيام السابقة، يجب البناء عليها وعدم نسيانها أبداً!):\n${agentMemory.formatted_ar.slice(0, 1400)}\n` : ''}${individualMemoryBrief}
${directiveAr ? `\nتوجيه/موقف تشغيلي حالي: ${String(directiveAr).slice(0, 700)}\n` : ''}
آخر أساليب إخراج استُخدمت مؤخراً (ممنوع تكرار نفس الأسلوب حرفياً اليوم — ابتكروا تنويعاً حقيقياً!): ${recentDirectingStyles.slice(0, 420)}
قرروا بحرية كاملة لكل فكرة: الفورمات الأنسب (short للانتشار السريع أو long فقط إذا كانت الحلقة طويلة فعلاً) + العالم البصري (scene_theme حر من ابتكاركم) + حركة الكاميرا (motion_reference_style) + درجة الألوان (color_grade: warm_cairo_cinema | cctv_night_vision | neon_street_night | documentary_crisp | studio_dramatic).
بيانات القناة الحية الآن من YouTube Data v3 + Analytics v2 + Reporting API v1 (صفر أرقام ثابتة!):
- المشتركون: ${chRow.subscribers} من 1,000 | مشاهدات آخر 28 يوم: ${chRow.views_28d} | ساعات المشاهدة: ${chRow.watch_hours_28d} من 4,000 | الاحتفاظ الحقيقي (AVP): ${chRow.avg_pct_viewed}% | CTR الرسمي المرجّح بالانطباعات: ${liveCtrDisplay}
- استراتيجية محفظة المحتوى التكيفية الحالية (توزيع مرن قابل لتعديل المجلس حسب الأداء بدون تقييد إبداع الموظفين!): **${portfolioStrategy.proven_pct}% قوالب ناجحة مثبتة بالبيانات / ${portfolioStrategy.variation_pct}% تنويعات على القوالب الناجحة / ${portfolioStrategy.experimental_pct}% أفكار تجريبية جديدة** (يمكن للمجلس اقتراح تعديل النسب في حقل portfolio_allocation_adjustment إذا أثبتت البيانات ضرورة ذلك).
- ميزة تغيير مواعيد النشر التلقائي (YouTube Native publishAt): للمجلس الحرية الكاملة في اختيار أفضل ساعتي نشر للجمهور المصري اليوم بين 16:30 و23:30 القاهرة عبر حقل recommended_publish_time_cairo (بصيغة HH:MM) داخل today_primary_slot وtoday_secondary_slot! توصية سلمى الحالية (${publishOptimizer.mode}): الأساسي **${publishOptimizer.recommended_primary_cairo || 'غير متاح من البيانات'}** والثانوي **${publishOptimizer.recommended_secondary_cairo || 'غير متاح من البيانات'}** (${publishOptimizer.rationale_ar}).
- توصيات سلمى (AGT-03) الموجهة للموظفين (AGT-01/04/05/08/12/15 — بناءً على عينات حقيقية وفصل الارتباط عن السببية): ${salmaFeedbackStr.slice(0, 650)}
- أعلى الدول الحية (28 يوم): ${liveCountriesStr}
- أنجح فيديوهات القناة حالياً (ابنوا على نفس الروح بدون تكرار!): ${liveTopVideosStr}
- آخر تعليقات الجمهور الحية: ${liveCommentsStr}
- ترندات جوجل مصر الحية الآن (تركيز 100% على الشارع المصري — تجاهل أي أخبار سياسية/عسكرية): ${liveTrendsStr.slice(0, 280)}
- ترندات يوتيوب مصر الحية الآن (YouTube Most Popular EG): ${liveYtTrendEgStr.slice(0, 320)}
- اقتراحات بحث يوتيوب مصر الحية: ${(seoProbe.live_autocomplete_samples || []).slice(0, 6).join(' | ')}
حالة الموارد والكريديت الحية: ${liveResourcesStr}
آخر 10 عناوين (ممنوع تماماً تكرار نفس الموضوع أو الكلمات المحورية!): ${recentTitles.slice(0, 520)}${omegaPromptBlock}

أرجع JSON صالح مختصر فقط يظهر تفكير كل قسم (البيانات، الخوارزمية نادية AGT-13، الكوميديا مازن AGT-12، الإخراج الحر يارا AGT-05، الأرباح هاجر):
{
  "autonomy_mode": "FULL_EXECUTIVE_AUTONOMY",
  "meeting_summary_ar": "ملخص تنفيذي حاسم لقرارات اليوم ولماذا اخترتم أساليب الإخراج دي",
  "growth_diagnosis_ar": "تشخيص الأرقام الحقيقية (CTR وساعات المشاهدة والمشتركين)",
  "algorithm_cohesion_note_ar": "تأكيد نادية AGT-13 على الهوية المصرية 100% مع تنويع أساليب الإخراج",
  "credit_crisis_solution_ar": "قرار استغلال الموارد الحية المتاحة بـ 0 جنيه",
  "agent_accountability_ar": "تعهد تنفيذي من كريم ويارا ومازن ونادية وليلى وهاجر بمسؤوليتهم الكاملة عن الإخراج والجودة",
  "autonomous_actions": ["قرار تنفيذي 1", "قرار تنفيذي 2"],
  "autonomous_decisions_4": [
    {"decision_no": 1, "title_ar": "عنوان مصري كوميدي ناري (ممنوع الفصحى!)", "format": "short أو long", "dialect": "egyptian", "scene_theme": "اسم_عالم_مبتكر_بالإنجليزية", "directing_style_ar": "أسلوب إخراج حر مختار خصيصاً للفكرة", "hud_badge_ar": "شارة اختيارية أو فارغ لسينما صافية", "visual_engine": "real_video_broll | cinematic_ai_scenes | hybrid_per_scene | podcast_lip_sync", "use_lip_sync": false, "motion_reference_style": "comedy_punch_zoom | handheld_vlog_sway | dramatic_court_tilt | news_breaking_push | cctv_night_scan | podcast_hard_cut", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "ليه أسلوب الإخراج ده هو الأنسب للفكرة؟"},
    {"decision_no": 2, "title_ar": "...", "format": "...", "dialect": "egyptian", "scene_theme": "...", "directing_style_ar": "...", "hud_badge_ar": "", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."},
    {"decision_no": 3, "title_ar": "...", "format": "...", "dialect": "egyptian", "scene_theme": "...", "directing_style_ar": "...", "hud_badge_ar": "", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."},
    {"decision_no": 4, "title_ar": "...", "format": "...", "dialect": "egyptian", "scene_theme": "...", "directing_style_ar": "...", "hud_badge_ar": "", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "credit_workaround_ar": "...", "topic_ar": "...", "hook_ar": "...", "rationale_ar": "..."}
  ],
  "today_primary_slot": {"format": "...", "dialect": "egyptian", "scene_theme": "...", "directing_style_ar": "...", "hud_badge_ar": "", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "target_duration_sec": 24, "recommended_publish_time_cairo": "${publishOptimizer.recommended_primary_cairo || 'غير متاح من البيانات'}", "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "today_secondary_slot": {"format": "...", "dialect": "egyptian", "scene_theme": "...", "directing_style_ar": "...", "hud_badge_ar": "", "visual_engine": "...", "use_lip_sync": false, "motion_reference_style": "...", "target_duration_sec": 24, "recommended_publish_time_cairo": "${publishOptimizer.recommended_secondary_cairo || 'غير متاح من البيانات'}", "topic_ar": "...", "hook_ar": "...", "why_chosen_ar": "..."},
  "helper_pod_contributions": ["د. سيف: ...", "رنا: ...", "طه: ..."],
  "autonomous_initiative": {"proposed_by_agent_id": "معرّف صاحب المبادرة الفعلي من ${Object.keys(CANONICAL_AGENT_BY_ID).join(', ')}", "scope_category": "hook_technique | pacing_style | comedy_craft | visual_direction | thumbnail_experiment | seo_packaging | publish_time_experiment | portfolio_rebalance | creative_method", "title_ar": "مبادرة ذاتية ضمن الصلاحيات المسموحة بدون مساس بالميزانية ($0) أو الجودة أو السياسات", "rationale_ar": "سبب اقتراحها بناءً على أرقام اليوم", "evidence_basis_ar": "المصدر أو الدليل الفعلي من القناة"},
  "memory_lesson_to_save_ar": "درس واحد مهم يتعلمه الفريق ويُحفظ في الذاكرة الدائمة للأيام الجاية",
  "ypp_priority_ar": "..."
}`;
    const councilPolicy = resolveCouncilModelPolicy(env, strictHydrogen);
    const acceptsPinnedReply = (reply) => !strictHydrogen || Boolean(reply?.provider_response?.response_id
      && reply.provider_response.model === reply.model
      && (!councilPolicy.qualifiedDual
        ? reply.model === 'gemini-4-hydrogen'
        : reply.dual_trace_id && (reply.model === 'gemini-4-hydrogen'
            || (reply.failover_triggered && /^deepseek\/deepseek-v4\.1-flash(?:-1017)?:free$/.test(reply.model)))));
    const validDecision = (parsed, reply) => Boolean(parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar
      && (!strictHydrogen || parsed?.today_secondary_slot?.topic_ar) && acceptsPinnedReply(reply));
    let failure = null;
    const askCouncil = (input, capability, temperature) => callGeminiCreator(env, input, {
      maxTokens: 4096,
      temperature,
      jsonMode: true,
      thinkingLevel: 'adaptive',
      preferredModels: councilPolicy.preferredModels,
      strictHydrogen: councilPolicy.strictHydrogen,
      forbidGroq: councilPolicy.forbidGroq,
      geminiOnly: councilPolicy.strictHydrogen,
      onFailure: (info) => { failure = info; },
      capability,
      channelId,
    });
    let g = await askCouncil(prompt, 'council_planning', 0.58);
    let parsed = extractJsonSafe(g?.text);
    if (strictHydrogen && !validDecision(parsed, g)) {
      return describePinnedCouncilFailure({ qualifiedDual: councilPolicy.qualifiedDual, reply: g, failure });
    }

    // 14-Day Anti-Repetition Enforcement: if AI repeated a verse or topic from the last 14 days, retry ONCE with explicit rejection!
    if (parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) {
      const repCheck1 = detect14DayMeetingRepetition(parsed, recent14d);
      if (repCheck1.repeated) {
        const retryPrompt = `${prompt}\n\n⚠️ تم رفض المسودة السابقة تلقائياً بسبب التكرار (${repCheck1.reasons.join(' | ')}). راجعوا المسودة بحرية وفق هوية القناة.`;
        const gRetry = await askCouncil(retryPrompt, 'council_novelty_retry', 0.72);
        const parsedRetry = extractJsonSafe(gRetry?.text);
        if (validDecision(parsedRetry, gRetry)) {
          g = gRetry;
          parsed = parsedRetry;
        }
      }
    }

    const repCheckFinal = parsed?.today_primary_slot?.topic_ar ? detect14DayMeetingRepetition(parsed, recent14d) : { repeated: false, reasons: [] };

    // NEVER silently fall back to hardcoded repeated `creator_council_curated` (65:3 / 13:28) when GEMINI_API_KEY is configured!
    if (!(parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) || repCheckFinal.repeated) {
      const failureReason = repCheckFinal.repeated
        ? `AI repeated 14-day blocked topics/verses (${repCheckFinal.reasons.join(' | ')}) — refused to save duplicate council.`
        : 'All Gemini models failed or returned invalid JSON — refused silent fallback to hardcoded curated template.';
      if (notifyTelegram) {
        const botToken = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
        const chatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
        if (botToken && chatId) {
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: AbortSignal.timeout(7000),
            body: JSON.stringify({
              chat_id: chatId,
              text: `⚠️ لم يُعتمد اجتماع «${chRow.name}» الآن: ${repCheckFinal.repeated ? 'الموديل حاول تكرار آية/موضوع من آخر 14 يوم وتم رفضه لحماية التنوع' : 'ماوصلتش إجابة صالحة من المزوّد، ولم نحفظ قرارًا بديلًا غير مدعوم'}.`,
            }),
          }).catch(() => {});
        }
      }
      return {
        ok: false,
        retryable: true,
        status: repCheckFinal.repeated ? 'REPEATED_14D_TOPIC_OR_VERSE_REJECTED' : 'AI_COUNCIL_UNAVAILABLE_NO_CURATED_REPEAT',
        repeated_reasons: repCheckFinal.reasons,
        detail: failureReason,
      };
    }

    if (parsed?.today_primary_slot?.topic_ar && parsed?.meeting_summary_ar) {
      const derivedOutliers = Array.isArray(parsed.outlier_ideas) && parsed.outlier_ideas.length
        ? parsed.outlier_ideas
        : (parsed.autonomous_decisions_4 || []).slice(0, 3).map((d) => ({
            title_ar: d.title_ar,
            format: d.format || 'short',
            dialect: d.dialect || 'egyptian',
            scene_theme: d.scene_theme || 'custom_story_world',
            visual_engine: d.visual_engine || 'cinematic_ai_scenes',
            use_lip_sync: Boolean(d.use_lip_sync),
            motion_reference_style: d.motion_reference_style || 'comedy_punch_zoom',
            target_duration_sec: 24,
            why_viral_ar: d.rationale_ar || d.credit_workaround_ar || d.topic_ar || '',
          }));
      decision = { autonomy_mode: 'FULL_EXECUTIVE_AUTONOMY', ...parsed, outlier_ideas: derivedOutliers };
      if (strictHydrogen) {
        decision.provider_receipt = {
          model: g.provider_response.model,
          response_id: g.provider_response.response_id,
          dual_trace_id: g.dual_trace_id || null,
        };
      }
      modelUsed = g.model;
    }
  }

  if (!decision || !modelUsed) return { ok: false, status: 'COUNCIL_RESULT_NOT_VERIFIED', retryable: false };
  const allowLongOverride = /\ballow_long_form\b|فيديو طويل إجباري/i.test(String(directiveAr || ''));
  decision = enforceShortsOnly2PerDayPolicy(decision, { allowLongOverride });
  decision.employee_execution_evidence = {
    evidence_class: 'SINGLE_COUNCIL_MODEL_PROPOSAL', independently_receipted_employee_ids: [],
    verified_memory_application_ids: [],
  };
  // Resolve agent-chosen Cairo publish times (full 24h freedom: 00:00..23:59) into safe YouTube `publishAt` timestamps!
  const attachSlotSchedule = (slotObj, fallbackHhmm) => {
    if (!slotObj || typeof slotObj !== 'object') return;
    const rawTime = String(slotObj.recommended_publish_time_cairo || fallbackHhmm || '18:30').trim();
    const mTime = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(rawTime);
    const validHhmm = mTime ? `${String(Number(mTime[1])).padStart(2, '0')}:${mTime[2]}` : fallbackHhmm;
    slotObj.recommended_publish_time_cairo = validHhmm;
    const sched = buildScheduledPublishAtIso(validHhmm, { baseDateCairo: cairo.date, rollToNextDay: true });
    slotObj.scheduled_publish_at = sched.scheduled_publish_at_utc;
    slotObj.publish_schedule_mode = sched.mode;
    slotObj.scheduled_cairo = sched.scheduled_cairo;
  };
  attachSlotSchedule(decision.today_primary_slot, publishOptimizer.recommended_primary_cairo || '18:30');
  attachSlotSchedule(decision.today_secondary_slot, publishOptimizer.recommended_secondary_cairo || '21:30');
  decision.publish_time_optimizer = publishOptimizer;
  decision.portfolio_allocation = portfolioStrategy;
  decision.audience_intelligence_snapshot = {
    ctr_ingestion_status: reportingSync?.ctr_ingestion_status || 'PENDING_DATA',
    impression_weighted_ctr: reportingSync?.impression_weighted_summary || null,
    shorts_videos_analyzed: shortsIntel?.videos_collected || 0,
    salma_findings_count: salmaLearning?.findings_delivered_count || salmaFeedbackList.length,
    omega_observations: omegaObservations,
    omega_collaboration: omegaCollaboration,
  };
  if (decision?.portfolio_allocation_adjustment && Number(decision.portfolio_allocation_adjustment.proven_pct) + Number(decision.portfolio_allocation_adjustment.variation_pct) + Number(decision.portfolio_allocation_adjustment.experimental_pct) === 100) {
    decision.portfolio_allocation = await getOrUpdatePortfolioStrategy(db, {
      channelId,
      provenPct: decision.portfolio_allocation_adjustment.proven_pct,
      variationPct: decision.portfolio_allocation_adjustment.variation_pct,
      experimentalPct: decision.portfolio_allocation_adjustment.experimental_pct,
      rationaleAr: decision.portfolio_allocation_adjustment.rationale_ar || 'تحديث تكيفي بواسطة المجلس التنفيذي',
      updatedBy: 'council_model_proposal',
    }).catch(() => portfolioStrategy);
  }

  const mtgId = uid('CMTG');
  const saved = await db.prepare(
    `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
     SELECT ?, ?, ?, ?, 'AGT-01', ?, ?, ?, ?, ?
     WHERE NOT EXISTS (
       SELECT 1 FROM creator_meetings WHERE ? = 1 AND channel_id = ? AND meeting_date = ? AND meeting_slot IN (?, ?)
     )`
  ).bind(
    mtgId, channelId, cairo.date, meetingSlot,
    JSON.stringify({ subscribers: chRow.subscribers, views_28d: chRow.views_28d, ctr_percent: chRow.ctr_percent, avg_pct_viewed: chRow.avg_pct_viewed }),
    JSON.stringify(decision.outlier_ideas || []),
    JSON.stringify(decision), modelUsed, cairo.iso,
    Number(scheduled), channelId, cairo.date, ...MORNING_COUNCIL_SLOTS
  ).run();
  if (saved?.meta?.changes !== 1) {
    const existing = scheduled ? await savedMorningCouncil() : null;
    if (existing?.id) return alreadySavedCouncil(existing);
    return { ok: false, retryable: false, status: 'RECONCILIATION_REQUIRED' };
  }

  if (notifyTelegram) {
    const botToken = env?.CREATOR_TELEGRAM_BOT_TOKEN || env?.TELEGRAM_BOT_TOKEN;
    const chatId = env?.CREATOR_TELEGRAM_CHAT_ID || env?.TELEGRAM_FOUNDER_CHAT_ID;
    if (botToken && chatId) {
      const p1 = decision.today_primary_slot || {};
      const p2 = decision.today_secondary_slot || {};
      const pPort = decision.portfolio_allocation || { proven_pct: 60, variation_pct: 30, experimental_pct: 10 };
      const ctrVal = reportingSync?.impression_weighted_summary?.impression_weighted_ctr_pct;
      const ctrStr = ctrVal !== null && ctrVal !== undefined
        ? `${ctrVal}% (${reportingSync.impression_weighted_summary.total_impressions} انطباع)`
        : 'PENDING_DATA (مهام Reporting API نشطة)';
      const egTopTrends = (trendRadar.trends || []).slice(0, 4).map((t) => t.topic).join(' • ') || 'غير متاح';
      const ytTopTrends = (trendRadar.youtube_trending_eg || []).slice(0, 2).map((v) => v.title.slice(0, 38)).join(' • ') || 'غير متاح';
      const salmaTopBullets = (salmaFeedbackList || [])
        .filter((f) => Object.hasOwn(CANONICAL_AGENT_BY_ID, f.target_agent_id))
        .slice(0, 3)
        .map((f) => `• [${f.target_agent_id} | n=${f.sample_size}]: ${String(f.actionable_recommendation_ar || '').slice(0, 110)}`)
        .join('\n') || '• جاري جمع العينات الكافية (نوافذ 24h/72h/7d/30d).';
      const learnedToday = String(decision.memory_lesson_to_save_ar || decision.growth_diagnosis_ar || '').slice(0, 220);

      const formatEngineHuman = (eng) => {
        if (eng === 'engine_b_stock_footage') return 'فيديوهات طبيعة حقيقية مرخّصة مع خط عربي هادئ';
        if (eng === 'engine_d_hybrid') return 'مزيج بين فيديوهات طبيعة مرخّصة وموشن جرافيك';
        if (eng === 'engine_c_motion_board') return 'موشن جرافيك وتايبوجرافي عربي هادئ';
        return 'إنتاج سينمائي مخصّص للقناة';
      };
      const formatSlotHuman = (slot, numEmoji, defaultTime) => {
        const lines = [
          `${numEmoji} الحلقة (${slot.recommended_publish_time_cairo || defaultTime} بتوقيت القاهرة): ${slot.topic_ar || ''}`,
          `• البداية اللي هتشد المشاهد: «${slot.hook_ar || ''}»`,
          `• ليه اخترناها النهارده؟ ${slot.why_chosen_ar || decision.growth_diagnosis_ar || 'مناسبة جداً لاهتمام جمهور القناة دلوقتي.'}`,
          `• الهدف منها: ${slot.goal_ar || 'زيادة المشتركين الجدد ورفع نسبة إكمال الفيديو والمشاركات.'}`,
          `• الشكل البصري: ${slot.directing_style_ar || formatEngineHuman(slot.visual_engine)}`,
        ];
        if (slot.surah_ayah_ref) {
          lines.push(`• الآية والقارئ: سورة/آية (${slot.surah_ayah_ref}) بتلاوة بشرية معتمدة`);
        }
        return lines.join('\n');
      };
      const quotaLine = isTamanina
        ? `⚡ الموارد والتكلفة: تشغيل على المعالج فقط بدون GPU • التكلفة $0.00`
        : `⚡ الموارد والتكلفة: ~206ث/300ث ZeroGPU | صوت Gemini 3.8 | التكلفة $0.00`;

      const humanMsg = [
        `أهلاً يا محمود 👋 أنا طارق — خلّصنا دلوقتي اجتماع الفريق الصباحي لقناة «${chRow.name}» (${cairo.date})، وده قرارنا النهارده بالسبب والهدف:`,
        ``,
        `📊 وضع القناة الحقيقي دلوقتي:`,
        `• عندك ${chRow.subscribers} مشترك (هدفنا الجاي 500 ثم 1,000 مشترك) | ${chRow.views_28d} مشاهدة و${chRow.watch_hours_28d} ساعة مشاهدة آخر 28 يوم`,
        `• الناس بتكمل متوسط ${chRow.avg_pct_viewed}% من الفيديوهات | نسبة النقر (CTR): ${ctrStr}`,
        ``,
        `💡 إيه تفسير الفريق المبدئي، اللي لسه تحت الاختبار؟`,
        `• ${decision.growth_diagnosis_ar || learnedToday}`,
        ``,
        `🎬 الحلقات اللي الفريق اختارها النهارده وليه:`,
        formatSlotHuman(p1, '1️⃣', '18:30'),
        ``,
        formatSlotHuman(p2, '2️⃣', '21:30'),
        ``,
        `🎯 خطتنا عشان نزوّد المشتركين الفترة الجاية:`,
        `• بنمشي بنسبة ${pPort.proven_pct}% أفكار من النوع اللي جابلك مشتركين فعلاً + ${pPort.variation_pct}% تنويعات جديدة + ${pPort.experimental_pct}% تجارب إبداعية.`,
        `• ترندات الشارع المصري اللي راجعناها النهارده: ${egTopTrends}`,
        quotaLine,
        ``,
        `دي خطة الاجتماع. كتابة السكريبتات والرندر خطوات تانية ومش محسوبة كتنفيذ هنا.`,
      ].join('\n');

      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({ chat_id: chatId, text: humanMsg.slice(0, 3900) }),
      }).catch(() => {});
      await db.prepare('INSERT INTO creator_telegram_chat (id, channel_id, sender_role, message_text, action_taken, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(uid('MSG'), channelId, 'agent_gm', humanMsg, `meeting:${mtgId}`, cairo.iso).run().catch(() => {});
    }
  }

  // Keep proposed lessons in the decision record; they are not independent observations.

  // One Council model can suggest a role or initiative. Without independent
  // employee receipts, those remain proposals in this meeting's decision JSON.
  const omegaPostRec = await runPostMeetingIntelligenceRecording(db, env, {
    channelId,
    meetingId: mtgId,
    replayOfMeetingId: replayOfMeetingId || null,
    modelUsed,
    decision,
    enrichment: omegaEnrichment,
  }).catch(() => ({ recorded: false }));

  return {
    id: mtgId,
    channel_id: channelId,
    meeting_date: cairo.date,
    meeting_slot: meetingSlot,
    replay_of_meeting_id: replayOfMeetingId || null,
    model_used: modelUsed,
    omega_intelligence: {
      active: Boolean(omegaEnrichment?.active),
      operating_mode: omegaEnrichment?.operating_mode || 'LEGACY',
      drives_live: Boolean(omegaEnrichment?.drives_live),
      pre_execution_record_id: omegaEnrichment?.execution_record_id || null,
      post_execution_record_id: omegaPostRec?.execution_record_id || null,
      evidence_id: omegaPostRec?.evidence_id || omegaEnrichment?.evidence_id || null,
    },
    neon_used: modelUsed === 'gemini-4-neon',
    gemini4_used: modelUsed.startsWith('gemini-4'),
    hydrogen_used: modelUsed === 'gemini-4-hydrogen',
    helper_pod: TASK_HELPER_PODS.strategy_meeting.map((h) => `${h.name_ar} (${h.id} — ${h.role_ar})`),
    memory_items_loaded: agentMemory.items.length,
    live_seo_probe: seoProbe,
    live_trend_radar: trendRadar,
    live_system_diagnostics: sysDiag,
    qa_blocked_episodes: qaBlockedEps.map((b) => ({ id: b.id, title_ar: b.title_ar, format: b.format, remediation_count: b.remediation_count })),
    decision,
    created_at: cairo.iso,
  };
}

export async function onRequest({ request, env }) {
  if (!await isStrictFounderAuthorized(request, env)) return jsonResponse(401, { detail: 'Unauthorized' });
  if (!env?.DB) return jsonResponse(503, { detail: 'D1 database binding missing' });

  const url = new URL(request.url);
  if (request.method === 'GET') {
    const channelId = url.searchParams.get('channel_id') || 'zozo_crew';
    const row = await env.DB.prepare('SELECT * FROM creator_meetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 1')
      .bind(channelId).first().catch(() => null);
    if (!row) return jsonResponse(404, { ok: false, status: 'COUNCIL_RECORD_NOT_FOUND', channel_id: channelId });
    return jsonResponse(200, {
      id: row.id,
      channel_id: row.channel_id,
      meeting_date: row.meeting_date,
      meeting_slot: row.meeting_slot,
      model_used: row.model_used,
      decision: JSON.parse(row.decision_json || '{}'),
      outliers: JSON.parse(row.outliers_json || '[]'),
      created_at: row.created_at,
    });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const channelId = String(body.channel_id || 'zozo_crew');
    const slot = String(body.meeting_slot || 'manual_1click_council').slice(0, 40);
    if (['arena_public_council', 'arena_public_qa'].includes(slot)) {
      if (!env.STUDIO_BRIDGE_KEY || !await constantTimeEq(request.headers.get('authorization'), `Bearer ${env.STUDIO_BRIDGE_KEY}`)
          || channelId !== 'tamanina_space' || body.notify_telegram || body.strict_hydrogen
          || Object.keys(body).some(key => !['channel_id','meeting_slot','notify_telegram','strict_hydrogen'].includes(key))) {
        return jsonResponse(403, { ok: false, status: 'ARENA_EXACT_WORKFLOW_BRIDGE_REQUIRED' });
      }
      const result = await runIsolatedPublicCouncil(env, { independentQa: slot === 'arena_public_qa' }).catch(() => ({ ok: false, status: 'ARENA_OUTCOME_UNVERIFIED' }));
      return jsonResponse(result.ok ? 201 : 409, result);
    }
    const notify = Boolean(body.notify_telegram);
    const directiveAr = String(body.directive_ar || '');
    const previousDayOutcomeAr = String(body.previous_day_outcome_ar || '');
    const strictHydrogen = body.strict_hydrogen === true;
    const hasRecovery = Object.hasOwn(body || {}, 'recovery_receipt_id');
    const recoveryReceiptId = hasRecovery && typeof body.recovery_receipt_id === 'string' ? body.recovery_receipt_id : null;
    if (hasRecovery && (!recoveryReceiptId || !COUNCIL_RECEIPT_UUID.test(recoveryReceiptId)
        || channelId !== PUBLIC_COUNCIL_CHANNEL || strictHydrogen || notify || directiveAr || previousDayOutcomeAr
        || body.replay_of_meeting_id || !PUBLIC_COUNCIL_SLOTS.has(slot)
        || Object.keys(body).some(key => !['channel_id', 'meeting_slot', 'strict_hydrogen', 'notify_telegram', 'recovery_receipt_id'].includes(key)))) {
      return jsonResponse(422, { ok: false, status: 'COUNCIL_RECOVERY_SCOPE_REJECTED', retryable: false });
    }
    const replayOfMeetingId = body.replay_of_meeting_id ? String(body.replay_of_meeting_id).trim().slice(0, 64) : null;
    const res = await conveneChannelExecutiveMeeting(env, { channelId, meetingSlot: slot, notifyTelegram: notify, directiveAr, previousDayOutcomeAr, strictHydrogen, replayOfMeetingId, recoveryReceiptId });
    if (env.P2MEDIA_RUNTIME_ENV==='production' && !strictHydrogen && !hasRecovery && !body.replay_of_meeting_id
        && slot==='10:15_morning_briefing' && channelId===PUBLIC_COUNCIL_CHANNEL && res?.ok===false
        && !res.skipped && res.status!=='COUNCIL_ALREADY_SAVED') {
      const {alertCouncil}=await import('../_council-watch.js');
      const day=cairoNow().date;
      const claim=await env.DB.prepare("SELECT json_extract(response_json,'$.trace_id') trace FROM omega_idempotency_keys WHERE idempotency_key=?")
        .bind('council-public:'+channelId+':'+day).first().catch(()=>null);
      const alert=await alertCouncil(env,day,res.status,claim?.trace).catch(()=>null);
      res.alert_status=alert?.status||'UNVERIFIED';
    }
    if (
      res?.status === 'HYDROGEN_BUSY_RETRY' ||
      res?.status === 'AI_COUNCIL_UNAVAILABLE_NO_CURATED_REPEAT' ||
      res?.status === 'REPEATED_14D_TOPIC_OR_VERSE_REJECTED'
    ) {
      return jsonResponse(503, res);
    }
    if (res?.skipped === true || res?.status === 'COUNCIL_PROVIDER_GOVERNANCE_UNVERIFIED' || res?.status?.startsWith('COUNCIL_RECOVERY_')) return jsonResponse(409, res);
    if (res?.ok === false) return jsonResponse(503, res);
    return jsonResponse(201, res);
  }

  return jsonResponse(405, { detail: 'Method not allowed' });
}
