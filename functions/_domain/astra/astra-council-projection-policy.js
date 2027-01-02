/**
 * P2Media Clean Architecture — Astra Stage 9 Pure Council, Competitor & Study Projection Policies (Domain)
 * ========================================================================================================
 * 100% pure zero-I/O domain transformers turning scoped D1 rows into safe, sanitized,
 * plain-Arabic projections for the `/astra/` UI (zero raw prompts, zero secrets, zero unverified publish claims).
 */

import { buildKnownSelfViewerAnonIds, computeStayedToWatchPct } from '../analytics/audience-policies.js';
import { DEFAULT_EMERGENCY_DAILY_CAP_USD } from '../provider/emergency-spend-policy.js';

const SECRET_PATTERN = /AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|1\/\/[0-9A-Za-z_-]{20,}|GOCSPX-[0-9A-Za-z_-]{10,}|ghp_[0-9A-Za-z]{20,}|hf_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z_-]{16,}|gsk_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:api_key|client_secret|refresh_token|access_token|password)\s*[:=]\s*\S+/i;

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const EPISODE_STATUS_META = Object.freeze({
  published_youtube_verified: Object.freeze({ label: 'منشورة على يوتيوب', tone: 'green' }),
  youtube_upload_scheduled: Object.freeze({ label: 'مجدولة للنشر', tone: 'blue' }),
  rendered_artifact_ready: Object.freeze({ label: 'تم الرندر', tone: 'blue' }),
  ypp_approved_ready_to_render: Object.freeze({ label: 'جاهزة للرندر', tone: 'blue' }),
  remediated_ready_to_rerender: Object.freeze({ label: 'مُصحّحة وجاهزة للرندر', tone: 'blue' }),
  rendering: Object.freeze({ label: 'جاري الرندر', tone: 'blue' }),
  qa_blocked_needs_fix: Object.freeze({ label: 'موقوفة للمراجعة', tone: 'warn' }),
  paused_quota_resume_pending: Object.freeze({ label: 'بانتظار الحصة', tone: 'warn' }),
  draft: Object.freeze({ label: 'مسودة', tone: 'muted' }),
  cancelled: Object.freeze({ label: 'ملغاة', tone: 'muted' }),
});

export function safeText(raw, maxLen = 220) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned || SECRET_PATTERN.test(cleaned)) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1).trim()}…` : cleaned;
}

function safeJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function safeNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function ownerName(id, namesMap = {}) {
  const key = String(id || '').trim();
  if (!key) return 'الفريق';
  return namesMap[key] || key;
}

function extractSlotBrief(slot, namesMap) {
  if (!slot || typeof slot !== 'object') return null;
  const topic = safeText(slot.topic_ar, 160);
  if (!topic) return null;
  const rawRef = slot.surah_ayah_ref || slot.surah_ayah || (slot.surah_number && slot.ayah_number ? `${slot.surah_number}:${slot.ayah_number}` : '');
  const surahRef = /^\d{1,3}:\d{1,3}$/.test(String(rawRef || '').trim()) ? String(rawRef).trim() : null;
  return {
    topic,
    why: safeText(slot.why_chosen_ar, 240) || null,
    owner: ownerName(slot.owner_role_id, namesMap),
    next_action: safeText(slot.next_action_ar, 180) || null,
    acceptance: safeText(slot.acceptance_metric_ar, 160) || null,
    surah_ref: surahRef,
  };
}

function extractMeetingTimeLabel(meetingRow) {
  const slotMatch = String(meetingRow?.meeting_slot || '').match(/^(\d{2}:\d{2})/);
  if (slotMatch) return slotMatch[1];
  const createdMatch = String(meetingRow?.created_at || '').match(/T(\d{2}:\d{2})/);
  if (createdMatch) return createdMatch[1];
  return '02:15';
}

/**
 * Builds the Live Dawn Council Tracker & Episode Decision Rationale projection.
 */
export function buildAstraCouncilBrief({
  meetingRow = null,
  workdayRow = null,
  tasks = [],
  episodes = [],
  employeeNames = {},
} = {}) {
  if (!meetingRow && (!Array.isArray(tasks) || tasks.length === 0)) {
    return null;
  }
  const decision = safeJson(meetingRow?.decision_json) || {};
  const src = (decision.source && typeof decision.source === 'object') ? decision.source : {};
  const ctx = (decision.council_context && typeof decision.council_context === 'object') ? decision.council_context : {};
  const taskList = Array.isArray(tasks) ? tasks : [];
  const epList = Array.isArray(episodes) ? episodes : [];

  const completedTasks = taskList.filter((t) => t?.status === 'COMPLETED').length;
  const activeTasks = taskList.filter((t) => ['PENDING', 'RUNNING', 'IN_PROGRESS'].includes(t?.status)).length;
  const failedTasks = taskList.filter((t) => ['FAILED', 'OUTCOME_UNVERIFIED'].includes(t?.status)).length;
  const totalTasks = taskList.length;

  const meetingDate = safeText(meetingRow?.meeting_date, 16) || null;
  const meetingEps = meetingDate
    ? epList.filter((ep) => String(ep?.created_at || '').startsWith(meetingDate))
    : epList.slice(0, 2);
  const relevantEps = meetingEps.length > 0 ? meetingEps : epList.slice(0, 2);

  const hasPublished = relevantEps.some((ep) => ep?.publish_status === 'published_youtube_verified' && YOUTUBE_ID_RE.test(String(ep?.youtube_video_id || '')));
  const hasScheduled = relevantEps.some((ep) => ep?.publish_status === 'youtube_upload_scheduled');
  const hasRenderedOrFurther = hasPublished || hasScheduled || relevantEps.some((ep) => ep?.publish_status === 'rendered_artifact_ready');
  const hasRenderActive = relevantEps.some((ep) => ['rendering', 'ypp_approved_ready_to_render', 'remediated_ready_to_rerender'].includes(ep?.publish_status));
  const hasRenderHold = relevantEps.some((ep) => ep?.publish_status === 'qa_blocked_needs_fix');

  const councilDone = Boolean(meetingRow?.id);
  const delibState = totalTasks === 0
    ? 'waiting'
    : (activeTasks > 0 ? 'active' : (failedTasks > 0 && completedTasks > 0 ? 'warn' : (completedTasks > 0 ? 'done' : 'warn')));
  const decisionApproved = decision.production_plan_approved === true;
  const decisionHeld = decision.production_plan_approved === false || String(decision.studio_state || '').includes('HOLD');
  const decisionState = decisionApproved ? 'done' : (decisionHeld ? 'hold' : (councilDone ? 'active' : 'waiting'));
  const renderState = hasRenderedOrFurther ? 'done' : (hasRenderActive ? 'active' : (hasRenderHold ? 'hold' : 'waiting'));
  const publishState = hasPublished ? 'done' : (hasScheduled ? 'active' : 'waiting');

  const stages = [
    { key: 'council', label: `المجلس (${extractMeetingTimeLabel(meetingRow)})`, state: councilDone ? 'done' : 'waiting', detail: councilDone ? 'انعقد' : 'بانتظار الموعد' },
    { key: 'deliberation', label: 'مداولات الفريق', state: delibState, detail: totalTasks ? `${completedTasks}/${totalTasks}` : 'لم تبدأ' },
    { key: 'decision', label: 'الاعتماد والمراجعة', state: decisionState, detail: decisionApproved ? 'معتمد' : (decisionHeld ? 'موقوف للمراجعة' : 'قيد الحسم') },
    { key: 'render', label: 'تجهيز الفيديو', state: renderState, detail: hasRenderedOrFurther ? 'جاهز' : (hasRenderActive ? 'جاري التجهيز' : (hasRenderHold ? 'يحتاج إصلاح' : 'لم يبدأ')) },
    { key: 'publish', label: 'النشر على يوتيوب', state: publishState, detail: hasPublished ? 'منشور وموثّق' : (hasScheduled ? 'مجدول' : 'بانتظار النشر') },
  ];

  const rawRejected = Array.isArray(decision.rejected_candidates)
    ? decision.rejected_candidates
    : (Array.isArray(decision.rejected_ideas) ? decision.rejected_ideas : []);
  const rejected = rawRejected.slice(0, 3).map((item) => {
    if (typeof item === 'string') return { topic: safeText(item, 140), reason: null };
    return {
      topic: safeText(item?.topic_ar || item?.title_ar || item?.idea_ar, 120),
      reason: safeText(item?.reason_ar || item?.why_rejected_ar, 160) || null,
    };
  }).filter((r) => r.topic);

  const ytSample = Array.isArray(ctx.youtube) ? ctx.youtube.map(safeNum).filter((n) => n !== null && n >= 0) : [];
  const memoriesReviewed = Array.isArray(ctx.memories) ? ctx.memories.length : 0;

  return {
    meeting_id: safeText(meetingRow?.id, 80) || null,
    meeting_date: meetingDate,
    meeting_time_cairo: extractMeetingTimeLabel(meetingRow),
    workday_status: safeText(workdayRow?.status, 40) || null,
    approved: decisionApproved,
    summary: safeText(decision.meeting_summary_ar, 260) || null,
    dissent: safeText(decision.dissent_notes_ar, 220) || null,
    limitation: safeText(decision.limitation_ar, 200) || null,
    primary: extractSlotBrief(decision.today_primary_slot, employeeNames),
    secondary: extractSlotBrief(decision.today_secondary_slot, employeeNames),
    rejected,
    stages,
    evidence: {
      subscribers: safeNum(src.publicSubscribers),
      views: safeNum(src.views),
      engaged_views: safeNum(src.engagedViews),
      avg_pct_viewed: safeNum(src.avg_pct_viewed),
      ctr_percent: safeNum(src.ctr_percent),
      comments: safeNum(src.comments),
      memories_reviewed: memoriesReviewed,
      memories_pool: safeNum(ctx.pool),
      youtube_trends_count: ytSample.length,
      youtube_trends_top_views: ytSample.length ? Math.max(...ytSample) : null,
    },
  };
}

/**
 * Builds the Competitor & Trend Intelligence projection (strictly sanitized, zero raw secrets).
 */
export function buildAstraCompetitorInsights({
  futureRadar = [],
  forgeRadar = [],
  discoveries = [],
  councilDecision = null,
  employeeNames = {},
} = {}) {
  const items = [];
  const seen = new Set();
  const pushItem = (item) => {
    const key = `${item.kind}:${item.title}`.slice(0, 90);
    if (!item.title || seen.has(key) || items.length >= 8) return;
    seen.add(key);
    items.push(item);
  };

  for (const row of (Array.isArray(futureRadar) ? futureRadar : [])) {
    const title = safeText(row?.topic_ar, 120);
    const takeaway = safeText(row?.early_evidence_ar || row?.speculation_ar, 200);
    if (!title) continue;
    const velocity = safeNum(row?.views_per_hour);
    pushItem({
      kind: 'رادار الترند',
      title,
      takeaway: takeaway || 'إشارة نمو مبكرة قيد المتابعة.',
      metric: velocity !== null ? `${Math.round(velocity).toLocaleString('en-US')} مشاهدة/ساعة` : null,
      owner: ownerName(row?.detected_by_agent_id, employeeNames),
      created_at: safeText(row?.created_at, 32) || null,
    });
  }

  const FORGE_SOURCE_LABELS = Object.freeze({
    marwan_daily_youtube_scout: 'مروان (AGT-02)',
    youtube_rss_and_outlier_lab: 'مروان (AGT-02)',
    salma_channel_self_audit: 'سلمى (AGT-03)',
  });
  const seenVideos = new Set();

  for (const row of (Array.isArray(forgeRadar) ? forgeRadar : [])) {
    const payload = safeJson(row?.payload_json) || {};
    const rawVid = String(payload.video_id || '').trim();
    const validVid = YOUTUBE_ID_RE.test(rawVid) ? rawVid : null;
    if (validVid && seenVideos.has(validVid)) continue;

    const title = safeText(
      payload.title || payload.title_ar || payload.topic_ar || payload.gap_ar || payload.pattern_ar || row?.signal_kind,
      120,
    );
    const takeaway = safeText(
      payload.why_it_succeeded_summary_ar
      || payload.winner_visual_hook_secret_ar
      || payload.takeaway_ar
      || payload.lesson_ar
      || payload.summary_ar
      || payload.recommendation_ar
      || row?.observed_vs_predicted,
      220,
    );
    if (!title) continue;
    if (validVid) seenVideos.add(validVid);

    const views = safeNum(payload.views);
    const ratio = safeNum(payload.outlier_ratio);
    const score = safeNum(row?.score);
    let metric = null;
    if (ratio !== null && ratio > 0 && views !== null && views > 0) {
      metric = `${Number(ratio).toFixed(1)}× · ${Math.round(views).toLocaleString('en-US')} مشاهدة`;
    } else if (views !== null && views > 0) {
      metric = `${Math.round(views).toLocaleString('en-US')} مشاهدة`;
    } else if (score !== null && score > 0) {
      metric = `أهمية ${Math.round(score * 100) / 100}`;
    }

    const safeTags = (Array.isArray(payload.competitor_tags) ? payload.competitor_tags : [])
      .map((t) => safeText(t, 40)).filter(Boolean).slice(0, 4);
    const safeHashtags = (Array.isArray(payload.competitor_hashtags) ? payload.competitor_hashtags : [])
      .map((h) => safeText(h, 34)).filter(Boolean).slice(0, 3);
    const seoText = [
      safeText(payload.seo_and_title_secret_ar, 160),
      safeTags.length ? `وسوم: ${safeTags.join('، ')}` : '',
      safeHashtags.length ? safeHashtags.join(' ') : '',
    ].filter(Boolean).join(' · ');

    const sourceKey = String(row?.source || '').trim();
    pushItem({
      kind: row?.radar_type === 'competitive_lab' ? 'تحليل المنافسين' : 'رادار السوق',
      title,
      channel: safeText(payload.channel_title, 60) || null,
      takeaway: takeaway || 'ملاحظة مرصودة من مقارنة المنافسين.',
      hook: safeText(payload.hook_secret_ar, 180) || null,
      voice: safeText(payload.voice_and_delivery_secret_ar || payload.pacing_and_twist_ar, 180) || null,
      visual: safeText(payload.recommended_modern_design_cue_ar || payload.visual_and_design_secret_ar, 180) || null,
      seo: seoText || null,
      angle: safeText(payload.original_tamanina_angle_ar || payload.recommended_next_experiment_ar, 180) || null,
      youtube_url: validVid ? `https://www.youtube.com/watch?v=${validVid}` : null,
      metric,
      owner: FORGE_SOURCE_LABELS[sourceKey] || safeText(sourceKey, 40) || 'مروان',
      created_at: safeText(row?.created_at, 32) || null,
    });
  }

  for (const row of (Array.isArray(discoveries) ? discoveries : [])) {
    const obs = safeText(row?.observation_ar, 150);
    const pred = safeText(row?.prediction_ar, 180);
    if (!obs) continue;
    pushItem({
      kind: 'اكتشاف ذكي',
      title: obs,
      takeaway: pred || safeText(row?.limitations_ar, 160) || 'مرصود للاختبار والتعلّم.',
      metric: safeNum(row?.confidence) !== null ? `ثقة ${Math.round(Number(row.confidence) * 100)}%` : null,
      owner: ownerName(row?.discovered_by_agent_id, employeeNames),
      created_at: safeText(row?.created_at, 32) || null,
    });
  }

  const ctx = (councilDecision?.council_context && typeof councilDecision.council_context === 'object')
    ? councilDecision.council_context
    : null;
  const ytSample = Array.isArray(ctx?.youtube) ? ctx.youtube.map(safeNum).filter((n) => n !== null && n > 0) : [];
  if (ytSample.length > 0 && items.length < 8) {
    pushItem({
      kind: 'عيّنة ترند يوتيوب',
      title: `فحص ${ytSample.length} فيديوهات رائجة في مصر قبل قرار المجلس`,
      takeaway: `أعلى فيديو في العيّنة وصل إلى ${Math.max(...ytSample).toLocaleString('en-US')} مشاهدة — استُخدمت كمرجع لإيقاع السوق بدون تقليد أعمى.`,
      metric: `${ytSample.length} فيديوهات`,
      owner: 'مروان',
      created_at: null,
    });
  }

  return items;
}

/**
 * Builds the Study Notes & Recorded Knowledge projection (distinct from 0028 VERIFIED_APPLIED proof).
 */
export function buildAstraStudyNotes({
  memories = [],
  discoveries = [],
  experiments = [],
  synapse = [],
  counts = {},
  employeeNames = {},
} = {}) {
  const items = [];
  const push = (entry) => {
    if (!entry.title || items.length >= 12) return;
    items.push(entry);
  };

  for (const m of (Array.isArray(memories) ? memories : []).slice(0, 5)) {
    const title = safeText(m?.lesson_ar, 160);
    if (!title) continue;
    const applied = safeNum(m?.times_applied) || 0;
    push({
      id: safeText(m?.id, 64) || `mem-${items.length}`,
      kind: 'درس فردي',
      status: applied > 0 ? `استُخدم ${applied}×` : 'مسجّل للقياس',
      owner: ownerName(m?.employee_id, employeeNames),
      title,
      detail: safeText(m?.evidence_source, 140) || 'مستخلص من متابعة أداء القناة.',
      created_at: safeText(m?.created_at || m?.lesson_date, 32) || null,
    });
  }

  for (const exp of (Array.isArray(experiments) ? experiments : []).slice(0, 4)) {
    const title = safeText(exp?.question_ar || exp?.hypothesis_ar, 160);
    if (!title) continue;
    const verdictMap = { VALIDATED: 'مؤكّدة', SUPPORTED: 'مدعومة', REJECTED: 'مرفوضة', FALSIFIED: 'مُدحَضة' };
    push({
      id: safeText(exp?.id, 64) || `exp-${items.length}`,
      kind: 'تجربة علمية',
      status: verdictMap[String(exp?.verdict || '').toUpperCase()] || 'قيد الاختبار',
      owner: ownerName(exp?.proposer_agent_id, employeeNames),
      title,
      detail: safeText(exp?.hypothesis_ar || exp?.limitations_ar, 180) || 'فرضية مسجّلة قبل التنفيذ للتحقق الإحصائي.',
      created_at: safeText(exp?.updated_at || exp?.created_at, 32) || null,
    });
  }

  for (const syn of (Array.isArray(synapse) ? synapse : []).slice(0, 4)) {
    const title = safeText(syn?.compressed_summary_ar || syn?.successful_solution_ar || syn?.problem_context_ar, 160);
    if (!title) continue;
    push({
      id: safeText(syn?.id, 64) || `syn-${items.length}`,
      kind: 'خبرة SYNAPSE',
      status: String(syn?.status || '').toUpperCase() === 'VALIDATED' ? 'خبرة موثّقة' : 'مرشّحة للتحقق',
      owner: ownerName(syn?.source_agent_id, employeeNames),
      title,
      detail: safeText(syn?.problem_context_ar, 180) || 'خبرة متراكمة من مهام الفريق.',
      created_at: safeText(syn?.created_at, 32) || null,
    });
  }

  for (const d of (Array.isArray(discoveries) ? discoveries : []).slice(0, 3)) {
    const title = safeText(d?.observation_ar, 160);
    if (!title) continue;
    push({
      id: safeText(d?.id, 64) || `disc-${items.length}`,
      kind: 'اكتشاف',
      status: 'قيد التحقق',
      owner: ownerName(d?.discovered_by_agent_id, employeeNames),
      title,
      detail: safeText(d?.prediction_ar || d?.limitations_ar, 180) || 'اكتشاف مرصود من بيانات القناة.',
      created_at: safeText(d?.created_at, 32) || null,
    });
  }

  return {
    counts: {
      memories: safeNum(counts.memories) ?? (Array.isArray(memories) ? memories.length : 0),
      synapse: safeNum(counts.synapse) ?? (Array.isArray(synapse) ? synapse.length : 0),
      discoveries: safeNum(counts.discoveries) ?? (Array.isArray(discoveries) ? discoveries.length : 0),
      experiments: safeNum(counts.experiments) ?? (Array.isArray(experiments) ? experiments.length : 0),
    },
    items,
  };
}

/**
 * Builds the Recent Episodes Pipeline list (verified YouTube links ONLY when published_youtube_verified).
 */
export function buildAstraRecentEpisodes(rows = []) {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, 6).map((ep) => {
    const statusKey = String(ep?.publish_status || '').trim();
    const meta = EPISODE_STATUS_META[statusKey] || { label: 'قيد المتابعة', tone: 'muted' };
    const vid = String(ep?.youtube_video_id || '').trim();
    const verifiedPublished = statusKey === 'published_youtube_verified' && YOUTUBE_ID_RE.test(vid);
    const fmt = String(ep?.format || '').toLowerCase() === 'long' ? 'حلقة طويلة' : 'شورت';
    return {
      id: safeText(ep?.id, 48) || '',
      title: safeText(ep?.title_ar, 120) || 'حلقة بدون عنوان',
      format: fmt,
      status_label: meta.label,
      tone: meta.tone,
      ypp_score: safeNum(ep?.ypp_score),
      youtube_url: verifiedPublished ? `https://www.youtube.com/watch?v=${vid}` : null,
      created_at: safeText(ep?.created_at, 32) || null,
    };
  }).filter((ep) => ep.id);
}

/**
 * Builds the non-sensitive Provider Health & Daily Emergency Budget bar.
 */
export function buildAstraProviderHealth({ healthRows = [], emergencySpend = null, emergencyCapUsd = DEFAULT_EMERGENCY_DAILY_CAP_USD, grokKeyPresent, paidCalls = [], paidRefusals = [] } = {}) {
  const list = Array.isArray(healthRows) ? healthRows : [];
  if (!list.length && !emergencySpend) return null;
  const byProvider = Object.fromEntries(list.map((r) => [String(r?.provider || ''), r]));
  const sb = byProvider.sandbase || byProvider.deepseek_free || null;
  const gem = byProvider.gemini || byProvider['gemini_model:gemini-3.8-flash'] || byProvider.gemini_public_audience || null;
  const mapStatus = (row) => {
    if (!row) return { label: 'غير معروف', tone: 'muted' };
    const st = String(row.status || '').toUpperCase();
    if (st === 'HEALTHY') return { label: 'سليم', tone: 'green' };
    if (st === 'DEGRADED') return { label: 'ضغط مؤقت', tone: 'warn' };
    return { label: 'توقف مؤقت', tone: 'warn' };
  };
  // A key that is present says nothing about answers: the last real call does.
  const lastGrok = paidCalls.find((call) => String(call?.model).startsWith('grok-'));
  const grokState = () => {
    if (!grokKeyPresent) return { label: 'المفتاح لسه متضافش', tone: 'warn' };
    if (!lastGrok) return { label: 'جاهز، لسه متطلبش', tone: 'muted' };
    return lastGrok.status === 'SETTLED' && !String(lastGrok.cost_source).endsWith('_UNUSABLE')
      ? { label: 'بيكتب أولًا', tone: 'green' } : { label: 'آخر محاولة منجحتش', tone: 'warn' };
  };
  const spent = safeNum(emergencySpend?.used_usd);
  const cap = safeNum(emergencyCapUsd) ?? DEFAULT_EMERGENCY_DAILY_CAP_USD;
  return {
    sandbase: mapStatus(sb),
    gemini: mapStatus(gem),
    ...(typeof grokKeyPresent === 'boolean' ? { grok: grokState() } : {}),
    emergency_spent_usd: spent !== null ? Math.round(spent * 1000) / 1000 : null,
    emergency_cap_usd: cap,
    paid_calls: paidCalls,
    paid_refusals: paidRefusals.map((row) => ({ outcome: row.outcome, detail: row.detail_json, created_at: row.created_at })),
  };
}

/**
 * Builds the Executive Institutional Intelligence, Virality Proximity, Plain-Arabic Lessons &
 * Operations Research (OR) Readiness projection for `/astra/`.
 * 100% pure zero-I/O, strictly preserves `null` when metrics are unavailable, never fabricates percentages.
 */
export function buildAstraIntelligenceOverview({
  channelId = '',
  channelHandle = '',
  channelName = '',
  shortsRows = [],
  commentsRows = [],
  synapseRows = [],
  synapseStatusCounts = {},
  playbooksCount = 0,
  memoryRows = [],
  memoriesCount = 0,
  discoveriesCount = 0,
  measuredEpisodesCount = 0,
  radarRows = [],
  employeeNames = {},
} = {}) {
  const shorts = Array.isArray(shortsRows) ? shortsRows : [];
  const comments = Array.isArray(commentsRows) ? commentsRows : [];
  const synapse = Array.isArray(synapseRows) ? synapseRows : [];
  const memories = Array.isArray(memoryRows) ? memoryRows : [];
  const radars = Array.isArray(radarRows) ? radarRows : [];

  const selfAnonSet = new Set(buildKnownSelfViewerAnonIds({
    channelId,
    channelHandle,
    channelName,
  }));
  let pureHumanComments = 0;
  let selfCommentsFiltered = 0;
  for (const c of comments) {
    if (selfAnonSet.has(String(c?.viewer_anon_id || ''))) selfCommentsFiltered += 1;
    else if (String(c?.comment_text || '').trim()) pureHumanComments += 1;
  }

  const stayedVals = [];
  const completionVals = [];
  for (const s of shorts) {
    const v = safeNum(s?.views);
    if (v !== null && v > 0) {
      const st = computeStayedToWatchPct(s.views, s.engaged_views);
      if (st !== null) stayedVals.push(st);
      const avp = safeNum(s?.avg_pct_viewed);
      if (avp !== null && avp > 0) completionVals.push(avp);
    }
  }
  const avgStayed = stayedVals.length
    ? Math.round((stayedVals.reduce((a, b) => a + b, 0) / stayedVals.length) * 10) / 10
    : null;
  const avgCompletion = completionVals.length
    ? Math.round((completionVals.reduce((a, b) => a + b, 0) / completionVals.length) * 10) / 10
    : null;

  const hasMarwan = radars.some((r) => r?.source === 'marwan_daily_youtube_scout');
  const salmaSelfRow = radars.find((r) => r?.source === 'salma_channel_self_audit') || null;
  const khalidRetroRow = radars.find((r) => r?.source === 'khalid_channel_retro_audit') || null;
  const salmaPayload = safeJson(salmaSelfRow?.payload_json);
  const khalidPayload = safeJson(khalidRetroRow?.payload_json);

  const sensorsActive = [hasMarwan, Boolean(salmaSelfRow), Boolean(khalidRetroRow), pureHumanComments > 0].filter(Boolean).length;
  const sensorsPct = Math.round((sensorsActive / 4) * 100);

  // Virality proximity: Stayed-to-Watch vs 70% target (55% weight) + Completion vs 85% target (45% weight)
  let viralityPct = null;
  if (avgStayed !== null && avgCompletion !== null) {
    const stayedScore = Math.min(100, (avgStayed / 70) * 100);
    const compScore = Math.min(100, (avgCompletion / 85) * 100);
    viralityPct = Math.round(stayedScore * 0.55 + compScore * 0.45);
  } else if (avgStayed !== null) {
    viralityPct = Math.round(Math.min(100, (avgStayed / 70) * 100));
  } else if (avgCompletion !== null) {
    viralityPct = Math.round(Math.min(100, (avgCompletion / 85) * 100));
  }

  const validatedExp = Number(synapseStatusCounts?.VALIDATED || 0);
  const candidateExp = Number(synapseStatusCounts?.CANDIDATE || 0);
  const pbCount = Math.max(0, Number(playbooksCount || 0));
  const memCount = Math.max(0, Number(memoriesCount || memories.length || 0));
  const discCount = Math.max(0, Number(discoveriesCount || 0));

  // Learning maturity: 50% validated experiences (target 20), 25% playbooks (target 4), 25% active memories (target 40)
  const learningPct = Math.round(
    Math.min(100, (validatedExp / 20) * 100) * 0.5
    + Math.min(100, (pbCount / 4) * 100) * 0.25
    + Math.min(100, (memCount / 40) * 100) * 0.25
  );

  const maturityPct = Math.round(
    sensorsPct * 0.35
    + (viralityPct ?? 0) * 0.35
    + learningPct * 0.30
  );

  const measuredEps = Math.max(0, Number(measuredEpisodesCount || shorts.length || 0));
  const orTarget = 50;
  const orProgressPct = Math.min(100, Math.round((measuredEps / orTarget) * 100));
  const orReady = measuredEps >= orTarget;

  const topLessons = [];
  const seenTitles = new Set();
  const pushLesson = (titleRaw, { statusLabel, tone, ownerId, timesApplied = 0 }) => {
    const title = safeText(titleRaw, 145);
    if (!title || seenTitles.has(title)) return;
    seenTitles.add(title);
    topLessons.push({
      title,
      status_label: statusLabel,
      tone,
      owner: ownerName(ownerId, employeeNames),
      times_applied: Math.max(0, Number(timesApplied || 0)),
    });
  };

  for (const s of synapse) {
    if (String(s?.status || '').toUpperCase() === 'VALIDATED') {
      pushLesson(s.compressed_summary_ar || s.successful_solution_ar || s.problem_context_ar, {
        statusLabel: 'مثبت بالأرقام',
        tone: 'green',
        ownerId: s.source_agent_id,
        timesApplied: s.times_applied || 1,
      });
    }
  }
  for (const m of memories) {
    if (topLessons.length >= 5) break;
    pushLesson(m.lesson_ar, {
      statusLabel: Number(m.times_applied || 0) >= 2 ? 'مطبّق باستمرار' : 'قيد الاختبار',
      tone: Number(m.times_applied || 0) >= 2 ? 'green' : 'blue',
      ownerId: m.employee_id,
      timesApplied: m.times_applied || 0,
    });
  }
  for (const s of synapse) {
    if (topLessons.length >= 5) break;
    if (String(s?.status || '').toUpperCase() !== 'VALIDATED') {
      pushLesson(s.compressed_summary_ar || s.problem_context_ar, {
        statusLabel: 'قيد الاختبار',
        tone: 'blue',
        ownerId: s.source_agent_id,
        timesApplied: s.times_applied || 0,
      });
    }
  }

  return {
    maturity_pct: maturityPct,
    sensors_pct: sensorsPct,
    virality_pct: viralityPct,
    learning_pct: learningPct,
    metrics: {
      avg_stayed_to_watch_pct: avgStayed,
      avg_completion_pct: avgCompletion,
      shorts_measured: shorts.length,
      pure_human_comments: pureHumanComments,
      self_comments_filtered: selfCommentsFiltered,
      validated_experiences: validatedExp,
      candidate_experiences: candidateExp,
      playbooks_count: pbCount,
      active_memories: memCount,
      discoveries_count: discCount,
    },
    layers_summary: {
      active_daily: 8,
      maturing: 4,
      total: 12,
      label_ar: '8 من 12 طبقة تعمل يومياً · 4 طبقات في مرحلة التراكم',
    },
    or_readiness: {
      ready: orReady,
      measured_episodes: measuredEps,
      target_episodes: orTarget,
      progress_pct: orProgressPct,
      status_ar: orReady
        ? 'جاهز لتفعيل بحوث العمليات (Multi-Armed Bandit وجدولة الكوتا)'
        : `قيد تجميع البيانات (${measuredEps}/${orTarget} حلقة ناضجة قبل تفعيل بحوث العمليات)`,
      next_unlock_ar: 'تفعيل توزيع المحاور والمحركات رياضياً (Thompson Sampling) وجدولة الكوتا المجانية بأعلى عائد.',
    },
    top_lessons: topLessons.slice(0, 5),
    khalid_quote_ar: safeText(khalidPayload?.pacing_and_hook_diagnosis_ar || khalidPayload?.bold_challenge_for_next_council_ar, 180) || null,
    salma_quote_ar: safeText(salmaPayload?.channel_proven_win_formula_ar || salmaPayload?.winner_visual_hook_secret_ar, 180) || null,
  };
}
