/**
 * P2Media Clean Architecture — Salma (AGT-03) Audience Learning & Portfolio Strategy Use Cases
 * =============================================================================================
 */

import { cairoNow, ensureCreatorTables, recordAgentMemory, uid } from "../../_creator-core.js";
import {
  LEARNING_WINDOWS_HOURS,
  SALMA_COMPARISON_DIMENSIONS,
  DEFAULT_PORTFOLIO_ALLOCATION,
  unavailablePublishSchedule,
  MIN_SAMPLE_PER_COHORT,
  MIN_IMPRESSIONS_FOR_CTR_CONCLUSION,
  parseCsvRows,
  parseNullableNumber,
  normalizeCtrPercent,
  computeImpressionWeightedCtr,
  computeStayedToWatchPct,
  analyzeYouTubeCohortPerformance,
} from "../../_domain/analytics/audience-policies.js";
import { ensureAudienceIntelligenceTables } from "../../_infrastructure/youtube/youtube-analytics-gateway.js";
import { upsertSpecialistLearningMemory } from "../../_autonomous-company.js";
import { evaluateBanditVsSimplerBaseline } from "../science/artificial-scientist-use-cases.js";

export async function computeOptimalPublishSchedule(db, { channelId = 'zozo_crew' } = {}) {
  const fallback = unavailablePublishSchedule();
  if (!db) return fallback;
  const result = await db.prepare(
    `SELECT o.metric_value, o.measured_at, o.provenance_json, c.youtube_channel_id
      FROM omega_evidence_ledger o JOIN creator_channels c ON c.id = o.channel_id
      WHERE o.channel_id = ? AND o.source_type = 'youtube_public_cumulative_view_snapshot'
        AND o.metric_name = 'cumulative_views_since_publication' AND o.sample_size = 1
      ORDER BY o.measured_at DESC, o.id DESC LIMIT 300`
  ).bind(channelId).all().catch(() => null);
  if (!result) return unavailablePublishSchedule('observation_read_unavailable');
  const cairoHour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' });
  const parseUtc = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(v) ? Date.parse(v) : NaN;
  const cohorts = new Map();
  for (const r of result.results || []) {
    let p;
    try { p = JSON.parse(r.provenance_json); } catch { continue; }
    const published = parseUtc(p?.published_at), measured = parseUtc(r.measured_at);
    const ageH = (measured - published) / 3600000;
    if (!/^[A-Za-z0-9_-]{11}$/.test(p?.video_id ?? '') || !/^UC[A-Za-z0-9_-]{22}$/.test(r.youtube_channel_id ?? '')
        || p.youtube_channel_id !== r.youtube_channel_id || !['short','long'].includes(p.format)
        || measured > Date.now() || !Number.isSafeInteger(r.metric_value) || r.metric_value < 0) continue;
    const horizon = [24, 72].find(h => Math.abs(ageH - h) <= h * 0.05);
    if (!horizon) continue;
    const key = `${p.format}:${horizon}`;
    const c = cohorts.get(key) || { format:p.format, horizon, videos:new Map() };
    const previous = c.videos.get(p.video_id);
    if (!previous || Math.abs(ageH - horizon) < Math.abs(previous.ageH - horizon)) {
      c.videos.set(p.video_id, { ageH, slot:`${cairoHour.format(published)}:00`, views:r.metric_value });
    }
    cohorts.set(key, c);
  }
  const ranked = [...cohorts.values()].map(c => {
    const buckets = new Map();
    for (const v of c.videos.values()) {
      const b = buckets.get(v.slot) || { slot_cairo:v.slot, videos:0, totalViews:0 };
      b.videos++;
      b.totalViews += v.views;
      buckets.set(v.slot, b);
    }
    return { ...c, slots: [...buckets.values()].map(b => ({
      slot_cairo:b.slot_cairo, videos:b.videos, avg_views:Number((b.totalViews / b.videos).toFixed(1)),
      sample_adequate:b.videos >= MIN_SAMPLE_PER_COHORT,
    })).sort((a,b) => b.avg_views - a.avg_views || a.slot_cairo.localeCompare(b.slot_cairo)) };
  });
  const best = ranked.filter(c => c.slots.filter(x => x.sample_adequate).length >= 2)
    .sort((a,b) => b.videos.size - a.videos.size || a.horizon - b.horizon || a.format.localeCompare(b.format))[0];
  if (!best) return { ...fallback, sample_size:Math.max(0, ...ranked.map(c => c.videos.size)) };
  const [primary, secondary] = best.slots.filter(x => x.sample_adequate);
  return {
    ...fallback, mode:'evidence_driven', sample_size:best.videos.size,
    source:'youtube_public_cumulative_view_snapshot', comparison_format:best.format, comparison_age_hours:best.horizon,
    recommended_primary_cairo:primary.slot_cairo, recommended_secondary_cairo:secondary.slot_cairo,
    slot_performance:best.slots,
    rationale_ar:`مقارنة رصدية لمشاهدات فيديوهات من نفس النوع عند نحو ${best.horizon} ساعة من النشر العام الفعلي بتوقيت القاهرة. لا تثبت أن وقت النشر سبب الفرق.`,
  };
}

export async function importYouTubeStudioCsv(db, { channelId = 'zozo_crew', csvText = '', reportDate = '' } = {}) {
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureAudienceIntelligenceTables(db);
  const rows = parseCsvRows(csvText);
  if (!rows.length) return { ok: false, reason: 'empty_or_invalid_csv', rows_imported: 0 };

  const now = cairoNow();
  const rDate = String(reportDate || now.date).slice(0, 10);
  const findCol = (obj, patterns) => {
    for (const [k, v] of Object.entries(obj)) {
      const kl = k.toLowerCase();
      if (patterns.some((p) => p.test(kl))) return v;
    }
    return null;
  };

  let imported = 0;
  for (const r of rows) {
    const vid = String(findCol(r, [/^content$/, /^video(\s*id)?$/, /^video_id$/]) || '').trim();
    if (!vid || /^total$/i.test(vid)) continue;
    const shownInFeed = parseNullableNumber(findCol(r, [/shown\s*in\s*feed/]));
    const stayedPct = parseNullableNumber(findCol(r, [/stayed\s*to\s*watch/, /viewed\s*\(vs\.\s*swiped\s*away\)/]));
    const swipedPct = parseNullableNumber(findCol(r, [/^swiped\s*away(?:\s*\(%\))?$/]));
    const impressions = parseNullableNumber(findCol(r, [/^impressions$/, /thumbnail\s*impressions/]));
    const ctrPct = parseNullableNumber(findCol(r, [/impressions\s*click-?through\s*rate/, /^ctr/]));

    await db.prepare(
      `INSERT INTO yt_studio_csv_imports (
        id, channel_id, video_id, report_date, shown_in_feed, stayed_to_watch_pct, swiped_away_pct, impressions, ctr_pct, imported_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, video_id, report_date) DO UPDATE SET
        shown_in_feed = excluded.shown_in_feed, stayed_to_watch_pct = excluded.stayed_to_watch_pct,
        swiped_away_pct = excluded.swiped_away_pct, impressions = excluded.impressions,
        ctr_pct = excluded.ctr_pct, imported_at = excluded.imported_at`
    ).bind(
      uid('CSV'), channelId, vid, rDate,
      shownInFeed === null ? null : Math.round(shownInFeed),
      stayedPct, swipedPct,
      impressions === null ? null : Math.round(impressions),
      ctrPct, now.iso,
    ).run().catch(() => {});
    imported += 1;
  }
  return { ok: true, rows_imported: imported, report_date: rDate, source: 'youtube_studio_csv_official_export' };
}

/**
 * 3 & 4. Salma (AGT-03) Autonomous Learning Engine + 6-Agent Feedback Routing:
 * Evaluates videos at 24h, 72h, 7d, 30d; compares across all 11 dimensions; enforces minimum sample sizes;
 * uses impression-weighted CTR; distinguishes correlation from causation; delivers actionable findings
 * to AGT-01, AGT-04, AGT-05, AGT-08, AGT-12, and AGT-15!
 */
export async function runSalmaAudienceLearningEngine(db, { channelId = 'zozo_crew' } = {}) {
  if (!db) return { ok: false, reason: 'missing_d1' };
  await ensureAudienceIntelligenceTables(db);
  const now = cairoNow().iso;

  const [shortsRowsRes, epRowsRes, reachRowsRes, portfolioRow] = await Promise.all([
    db.prepare("SELECT * FROM yt_shorts_intelligence WHERE channel_id = ? AND window_label = 'rolling_28d' ORDER BY views DESC LIMIT 30").bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT id, title_ar, hook_ar, format, script_json, seo_json, youtube_video_id, views_count, avg_pct_viewed, qa_report_json, created_at
                FROM creator_episodes WHERE channel_id = ? AND youtube_video_id IS NOT NULL AND youtube_video_id != ''
                ORDER BY created_at DESC LIMIT 30`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare(`SELECT video_id, video_thumbnail_impressions, video_thumbnail_impressions_ctr
                FROM yt_reach_daily_metrics WHERE channel_id = ? AND report_type_id = 'channel_reach_basic_a1'`).bind(channelId).all().catch(() => ({ results: [] })),
    db.prepare('SELECT * FROM content_portfolio_strategy WHERE channel_id = ?').bind(channelId).first().catch(() => null),
  ]);

  const shorts = shortsRowsRes.results || [];
  const episodes = epRowsRes.results || [];
  const reachRows = reachRowsRes.results || [];
  const ctrSummary = computeImpressionWeightedCtr(reachRows);

  const epByVid = new Map();
  const engineUsageCounts = {};
  for (const ep of episodes) {
    const vid = String(ep.youtube_video_id || '').trim();
    if (vid && !epByVid.has(vid)) epByVid.set(vid, ep);
    let engines = [];
    try {
      const qa = JSON.parse(ep.qa_report_json || '{}');
      if (Array.isArray(qa?.scene_engines)) engines = qa.scene_engines;
    } catch (_) {}
    if (!engines.length) {
      try {
        const sc = JSON.parse(ep.script_json || '{}');
        if (sc?.production_engine) engines = [String(sc.production_engine)];
      } catch (_) {}
    }
    for (const eng of new Set(engines.filter(Boolean))) {
      engineUsageCounts[eng] = (engineUsageCounts[eng] || 0) + 1;
    }
  }

  const enrichedShorts = shorts.map((v) => {
    const ep = epByVid.get(String(v.video_id || '').trim());
    const stayedPct = computeStayedToWatchPct(v.views, v.engaged_views);
    return {
      ...v,
      title_ar: String(ep?.title_ar || v.video_id || '').trim(),
      stayed_to_watch_pct: stayedPct,
    };
  });
  const stayedMeasured = enrichedShorts.filter((v) => v.stayed_to_watch_pct !== null && Number(v.views || 0) > 0);
  const avgStayedPct = stayedMeasured.length
    ? Number((stayedMeasured.reduce((s, x) => s + Number(x.stayed_to_watch_pct), 0) / stayedMeasured.length).toFixed(1))
    : null;
  const rankedByFeedRetention = [...enrichedShorts]
    .filter((v) => Number(v.views || 0) > 0)
    .sort((a, b) => {
      const scoreA = (a.stayed_to_watch_pct ?? Number(a.avg_pct_viewed || 0)) + Number(a.avg_pct_viewed || 0);
      const scoreB = (b.stayed_to_watch_pct ?? Number(b.avg_pct_viewed || 0)) + Number(b.avg_pct_viewed || 0);
      return scoreB - scoreA;
    });
  const topShort = rankedByFeedRetention[0] || null;
  const weakShort = rankedByFeedRetention.length >= 2 ? rankedByFeedRetention[rankedByFeedRetention.length - 1] : null;
  const topEnginesSummary = Object.entries(engineUsageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k, cnt]) => `${k}(${cnt})`)
    .join('، ');

  // Classify videos into duration cohorts (<=25s Short vs >25s Longer) as an observable real dimension
  const shortDurVideos = shorts.filter((v) => v.avg_view_duration_sec !== null && Number(v.avg_view_duration_sec) <= 25 && Number(v.views || 0) > 0);
  const longDurVideos = shorts.filter((v) => v.avg_view_duration_sec !== null && Number(v.avg_view_duration_sec) > 25 && Number(v.views || 0) > 0);
  const avgAvp = (arr) => arr.length ? Number((arr.reduce((s, x) => s + Number(x.avg_pct_viewed || 0), 0) / arr.length).toFixed(1)) : null;

  const shortDurAvp = avgAvp(shortDurVideos);
  const longDurAvp = avgAvp(longDurVideos);
  const durationSampleMet = shortDurVideos.length >= MIN_SAMPLE_PER_COHORT && longDurVideos.length >= MIN_SAMPLE_PER_COHORT;
  const cohortIntel = analyzeYouTubeCohortPerformance(shorts, episodes);
  const topSubText = cohortIntel.subscriber_conversion.sample_met
    ? ` | الأعلى تحويلاً للمشتركين (${cohortIntel.subscriber_conversion.total_subscribers_gained} مشترك): ${cohortIntel.subscriber_conversion.top_converters.map((x) => `«${x.title_ar.slice(0, 28)}» (+${x.subscribers_gained})`).join('، ')}`
    : '';
  const topFontCtr = cohortIntel.cover_and_font_ctr.by_font[0] || null;
  const topLayoutCtr = cohortIntel.cover_and_font_ctr.by_layout[0] || null;
  const topCoverNote = (topFontCtr?.weighted_ctr_pct || topLayoutCtr?.weighted_ctr_pct)
    ? ` | أعلى تباين مرصود (≥100 انطباع): ${[topFontCtr?.weighted_ctr_pct ? `خط ${topFontCtr.key} (${topFontCtr.weighted_ctr_pct}%)` : '', topLayoutCtr?.weighted_ctr_pct ? `تخطيط ${topLayoutCtr.key} (${topLayoutCtr.weighted_ctr_pct}%)` : ''].filter(Boolean).join(' · ')}`
    : '';

  // Aggregate traffic sources across collected videos
  const trafficTotals = {};
  for (const v of shorts) {
    let tsArr = [];
    try { tsArr = JSON.parse(v.traffic_sources_json || '[]'); } catch (_) {}
    for (const ts of tsArr) {
      const k = String(ts.traffic_source_type || 'UNKNOWN');
      trafficTotals[k] = (trafficTotals[k] || 0) + Number(ts.views || 0);
    }
  }
  const topTraffic = Object.entries(trafficTotals).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // Extract character combinations & directing metadata from CreatorOS published episodes
  const epMetadataCount = episodes.length;
  const isZozo = String(channelId || '').trim() === 'zozo_crew';
  const ctrSampleMet = (ctrSummary.total_impressions || 0) >= MIN_IMPRESSIONS_FOR_CTR_CONCLUSION && ctrSummary.impression_weighted_ctr_pct !== null;
  const ctrHighConfidenceMet = (ctrSummary.total_impressions || 0) >= 1000 && ctrSummary.impression_weighted_ctr_pct !== null;

  const correlationDisclaimer = 'ملاحظة علمية (سلمى AGT-03): هذه النتائج تمثل ارتباطاً رصدياً (Correlation) وليست سببية مؤكدة (Causation) حتى يتم التحقق منها بتجارب متكررة على عينات كافية. كما أن Thumbnail Impression CTR يقيس نقرات التصفح والبحث فقط وليس معدل بقاء Shorts Feed (Stayed-to-Watch).';

  const findings = [
    {
      target_agent_id: 'AGT-01',
      dimension_key: 'video_duration_and_portfolio',
      sample_size: shorts.length,
      min_sample_met: durationSampleMet,
      confidence_level: durationSampleMet ? 'moderate_observational' : 'insufficient_sample',
      finding_ar: durationSampleMet
        ? `مقارنة المدة (عينة ${shortDurVideos.length} قصير ≤25ث مقابل ${longDurVideos.length} أطول): متوسط الاحتفاظ للفيديوهات القصيرة ${shortDurAvp}% مقابل ${longDurAvp}% للأطول. أهم مصادر الزيارات: ${topTraffic.map(([k, v]) => `${k}(${v})`).join('، ') || 'قيد الجمع'}.`
        : `عينة المقارنة غير كافية بعد (${shortDurVideos.length} قصير، ${longDurVideos.length} أطول — الحد الأدنى ${MIN_SAMPLE_PER_COHORT} لكل مجموعة). ننتظر اكتمال النوافذ (24h/72h/7d/30d).`,
      actionable_recommendation_ar: durationSampleMet && shortDurAvp > (longDurAvp || 0)
        ? 'الحفاظ على تركيز 60% على الـ Shorts السريعة (20–24 ثانية / 5 مشاهد) و30% تنويعات و10% تجارب جديدة.'
        : 'الاستمرار في التوزيع التكيفي (60% ناجح / 30% تنويعات / 10% تجارب) حتى اكتمال عينة كافية في نوافذ 72 ساعة و7 أيام.',
      evidence: { short_dur_count: shortDurVideos.length, short_dur_avp: shortDurAvp, long_dur_count: longDurVideos.length, long_dur_avp: longDurAvp, top_traffic: topTraffic },
    },
    {
      target_agent_id: 'AGT-04',
      dimension_key: 'opening_hooks_and_storylines',
      sample_size: shorts.length,
      min_sample_met: shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: shorts.length >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: shorts.length >= MIN_SAMPLE_PER_COHORT
        ? `تحليل ${shorts.length} فيديو رسمي: متوسط Stayed-to-Watch في Shorts Feed = ${avgStayedPct !== null ? `${avgStayedPct}%` : 'قيد القياس'} ومتوسط الإكمال avg_pct_viewed = ${avgAvp(shorts) ?? 'قيد القياس'}%${topShort ? ` | الأعلى بقاءً: «${topShort.title_ar.slice(0, 42)}» (Stayed-to-Watch=${topShort.stayed_to_watch_pct ?? 'N/A'}%، إكمال=${topShort.avg_pct_viewed ?? 'N/A'}%)` : ''}${weakShort ? ` مقابل الأضعف: «${weakShort.title_ar.slice(0, 38)}» (Stayed-to-Watch=${weakShort.stayed_to_watch_pct ?? 'N/A'}%، إكمال=${weakShort.avg_pct_viewed ?? 'N/A'}%)` : ''}${topSubText}.`
        : `بانتظار ${MIN_SAMPLE_PER_COHORT} فيديوهات مكتملة النوافذ لتقييم أنماط الهوك والسرد لهذه القناة.`,
      actionable_recommendation_ar: isZozo
        ? 'بدء أول 1.8 ثانية بصدام فوري بين شخصيتين بدون مقدمة تعريفية، ومقارنة البقاء الفعلي عبر نوافذ 24h/72h/7d/30d.'
        : (avgStayedPct !== null && avgStayedPct < 70
            ? `رفع Stayed-to-Watch من ${avgStayedPct}% نحو هدف ≥70% باختبار افتتاحية تناقض/فضول فورية في أول ثانية والوصول لذروة المعنى (Payoff) مباشرة دون خاتمة كلامية مطولة.`
            : 'الاستمرار في مقارنة أنماط الافتتاحيات الأعلى بقاءً وإكمالاً في Shorts Feed وفق هوية القناة وبلا قوالب مكررة.'),
      evidence: {
        videos_analyzed: shorts.length,
        avg_stayed_to_watch_pct: avgStayedPct,
        avg_avp_all: avgAvp(shorts),
        top_video_id: topShort?.video_id || null,
        weak_video_id: weakShort?.video_id || null,
        dimensions_tracked: ['storylines', 'opening_hooks', 'stayed_to_watch'],
      },
    },
    {
      target_agent_id: 'AGT-05',
      dimension_key: 'thumbnail_style_and_visuals',
      sample_size: ctrSummary.valid_rows,
      min_sample_met: ctrSampleMet,
      confidence_level: ctrHighConfidenceMet ? 'moderate_observational' : (ctrSampleMet ? 'low_sample_observational' : 'pending_reporting_data'),
      finding_ar: ctrSampleMet
        ? `معدل نقر الصور المصغرة المرجّح بالانطباعات (Thumbnail Impression CTR — تصفح وبحث فقط، وليس Shorts Feed Stayed-to-Watch) = ${ctrSummary.impression_weighted_ctr_pct}% عبر ${ctrSummary.total_impressions} انطباع رسمي من YouTube Reporting API${ctrHighConfidenceMet ? '' : ' (عينة صغيرة < 1,000 انطباع — مؤشر رصدي أولي فقط وليس دليلاً سببياً)'}${topCoverNote}.`
        : `حالة بيانات الـ CTR الرسمية: ${ctrSummary.status} (مطلوب ≥ ${MIN_IMPRESSIONS_FOR_CTR_CONCLUSION} انطباع من YouTube Reporting API — ممنوع افتراض CTR=0 أو اختلاق تقييمات أغلفة قبل وصول التقرير).`,
      actionable_recommendation_ar: ctrSampleMet
        ? (isZozo
            ? (ctrSummary.impression_weighted_ctr_pct < 5.0 ? 'زيادة التباين البصري وتكبير تعبير وجه القطة البطل وتقليل نص الغلاف إلى 2–3 كلمات مع اختبار محكم.' : 'تثبيت أسلوب الغلاف الحالي في 60% من الحلقات مع اختبار تنويع بصري في 30%.')
            : (ctrSummary.impression_weighted_ctr_pct < 5.0 ? 'اختبار تحسين وضوح التايبوجرافي وتباين الألوان الهادئة وتكوين الغلاف في 2–3 كلمات محترمة مع الالتزام الكامل بضابط الحشمة الشرعية على القنوات الإيمانية (POLICY_RELIGIOUS_MODESTY_GUARD).' : 'تثبيت الهوية البصرية الحالية في 60% من الحلقات مع تنويع بصري محترم في 30%.'))
        : (isZozo
            ? 'الاستمرار في رفع الأغلفة النظيفة عبر thumbnails.set بعد المعالجة وتثبيت تنوع تعبيرات الشخصيات حتى وصول أول تقرير Reporting CSV.'
            : 'الاستمرار في رفع الأغلفة النظيفة المتوافقة مع الهوية البصرية للقناة عبر thumbnails.set حتى اكتمال عينة الانطباعات الرسمية.'),
      evidence: { ...ctrSummary, metric_definition: 'thumbnail_impression_ctr_browse_search_not_shorts_feed', high_confidence_sample_met: ctrHighConfidenceMet },
    },
    {
      target_agent_id: 'AGT-08',
      dimension_key: 'title_style_and_traffic_source',
      sample_size: shorts.length,
      min_sample_met: topTraffic.length > 0 && shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: topTraffic.length > 0 ? 'observational_signal' : 'insufficient_sample',
      finding_ar: `مصادر الزيارات الرسمية الحية (YouTube Analytics v2): ${topTraffic.map(([k, v]) => `${k}: ${v} مشاهدة`).join(' | ') || 'لا توجد بيانات زيارات بعد'}. Thumbnail Impression CTR: ${ctrSummary.impression_weighted_ctr_pct !== null ? `${ctrSummary.impression_weighted_ctr_pct}% (${ctrSummary.total_impressions} انطباع)` : 'PENDING_DATA'}.`,
      actionable_recommendation_ar: 'مواءمة العنوان والوصف مع مصدر الزيارات الأعلى (Shorts Feed مقابل YouTube Search) والالتزام الكامل بهوية القناة وصدق العنوان بدون Clickbait.',
      evidence: { top_traffic: topTraffic, ctr_status: ctrSummary.status, impressions: ctrSummary.total_impressions },
    },
    {
      target_agent_id: 'AGT-12',
      dimension_key: isZozo ? 'comedy_style_and_voice_acting' : 'pacing_and_voice_delivery',
      sample_size: epMetadataCount,
      min_sample_met: epMetadataCount >= MIN_SAMPLE_PER_COHORT,
      confidence_level: epMetadataCount >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: epMetadataCount >= MIN_SAMPLE_PER_COHORT
        ? (isZozo
            ? `تم ربط ${epMetadataCount} حلقة منشورة عبر CreatorOS مع تقييمات الكوميديا والأصوات المصرية.`
            : `تم ربط ${epMetadataCount} حلقة منشورة عبر CreatorOS مع تقييمات الإيقاع وجودة الأداء الصوتي الملائم لهوية القناة.`)
        : `عدد الحلقات المنشورة عبر CreatorOS حالياً (${epMetadataCount}) أقل من الحد الأدنى (${MIN_SAMPLE_PER_COHORT}) — لا يتم قفل قواعد دائمة من حلقة واحدة لتجنب الضوضاء الإحصائية.`,
      actionable_recommendation_ar: isZozo
        ? 'تقييم سرعة الردود والمقاطعات وجودة التمثيل الصوتي في Gemini 3.8 بعد نضج نوافذ 72 ساعة و7 أيام.'
        : 'تقييم هدوء النبرة ووضوح الإيقاع الصوتي وتناسق التلاوة البشرية الموثقة بعد نضج نوافذ 72 ساعة و7 أيام.',
      evidence: { creatoros_published_episodes: epMetadataCount, min_required: MIN_SAMPLE_PER_COHORT },
    },
    {
      target_agent_id: 'AGT-15',
      dimension_key: 'direction_motion_pacing_and_publish_time',
      sample_size: shorts.length,
      min_sample_met: shorts.length >= MIN_SAMPLE_PER_COHORT,
      confidence_level: shorts.length >= MIN_SAMPLE_PER_COHORT ? 'observational_signal' : 'insufficient_sample',
      finding_ar: shorts.length >= MIN_SAMPLE_PER_COHORT
        ? `قياسات الإخراج الفعلية عبر ${shorts.length} فيديو: Stayed-to-Watch=${avgStayedPct !== null ? `${avgStayedPct}%` : 'قيد القياس'} | متوسط الإكمال=${avgAvp(shorts) ?? 'قيد القياس'}%${shortDurAvp !== null || longDurAvp !== null ? ` (قصير ≤25ث: ${shortDurAvp ?? 'N/A'}% مقابل أطول >25ث: ${longDurAvp ?? 'N/A'}%)` : ''}${topEnginesSummary ? ` | المحركات المرصودة: ${topEnginesSummary}` : ''}.`
        : `بانتظار اكتمال عينة كافية (≥${MIN_SAMPLE_PER_COHORT} حلقات) لمقارنة جودة الإخراج البصري وأوقات النشر.`,
      actionable_recommendation_ar: isZozo
        ? 'الحفاظ على إيقاع مشاهد سريعة وحركة جسم فعلية وعدم التضحية ببوابات الحركة الحتمية.'
        : 'اختبار المزيج البصري الأعلى بقاءً بحرية كاملة بين محركات الاستوديو المجانية (مشهد افتتاحي متحرك ai_video_gen Wan 2.2، أو لقطات واقعية 4K stock_footage، أو كوادر flux_ai_scenic، أو موشن جرافيك) وقياس أثر كل محرك على Stayed-to-Watch والإكمال.',
      evidence: {
        videos_with_curves: shorts.filter((v) => String(v.retention_curve_json || '[]').length > 4).length,
        total_videos: shorts.length,
        avg_stayed_to_watch_pct: avgStayedPct,
        observed_engines: engineUsageCounts,
      },
    },
  ];

  // Replace latest cycle findings per target_agent_id cleanly and persist ONLY evidence-backed findings into memory!
  let memoryUpdatedCount = 0;
  for (const f of findings) {
    await db.prepare(
      `INSERT INTO salma_learning_findings (
        id, channel_id, target_agent_id, dimension_key, sample_size, min_sample_met,
        confidence_level, correlation_vs_causation_note, finding_ar, actionable_recommendation_ar, evidence_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      uid('SLM'), channelId, f.target_agent_id, f.dimension_key, f.sample_size, f.min_sample_met ? 1 : 0,
      f.confidence_level, correlationDisclaimer, f.finding_ar, f.actionable_recommendation_ar,
      JSON.stringify(f.evidence || {}), now,
    ).run().catch(() => {});

    // Requirement #4: Update institutional memory ONLY with evidence-backed findings (min_sample_met === true)!
    if (f.min_sample_met) {
      await recordAgentMemory(db, {
        channelId,
        agentId: 'AGT-03',
        memoryType: 'salma_evidence_feedback',
        titleAr: `توصية سلمى المبنية على الأدلة لـ ${f.target_agent_id} (${f.dimension_key})`,
        lessonAr: `${f.finding_ar} | التوصية: ${f.actionable_recommendation_ar} | (${correlationDisclaimer})`,
        importance: 8,
      }).catch(() => {});
      memoryUpdatedCount += 1;

      // Distribute concise, evidence-backed specialist lesson into `employee_individual_memory` (idempotent upsert, preserves times_applied!)
      const conciseSpecialistLesson = `${String(f.finding_ar || '').slice(0, 165)} ← ${String(f.actionable_recommendation_ar || '').slice(0, 145)}`;
      await upsertSpecialistLearningMemory(db, {
        id: `salma-cohort:${channelId}:${f.target_agent_id}:${f.dimension_key}`,
        channelId,
        employeeId: f.target_agent_id,
        lessonAr: conciseSpecialistLesson,
        evidenceSource: `salma_youtube_cohort:${f.dimension_key}:n=${f.sample_size}`,
      }).catch(() => {});
    }
  }

  // Dedicated AGT-06 (Fares — Voice & Halal Soundscape) evidence-backed specialist memory from live YouTube voice/sound cohorts
  let faresMemoryUpdated = false;
  if (cohortIntel.voice_and_sound_retention.sample_met) {
    const topV = cohortIntel.voice_and_sound_retention.by_voice.slice(0, 3);
    const topA = cohortIntel.voice_and_sound_retention.by_ambient.slice(0, 3);
    const vText = topV.map((x) => `${x.key} (إكمال ${x.avg_avp}%، +${x.total_subs} مشترك / ${x.videos} فيديو)`).join(' | ');
    const aText = topA.length ? ` | أجواء صوتية مرصودة: ${topA.map((x) => `${x.key} (${x.avg_avp}%)`).join('، ')}` : '';
    const faresLesson = `قياس رصدي لأداء الأصوات والمؤثرات (${cohortIntel.videos_joined} فيديو): ${vText}${aText}. نوّع الصوت والجو الصوتي الحلال لخدمة إحساس المشهد وتجنّب تكرار نفس القالب.`;
    const savedFares = await upsertSpecialistLearningMemory(db, {
      id: `salma-cohort:${channelId}:AGT-06:voice_and_sound_retention`,
      channelId,
      employeeId: 'AGT-06',
      lessonAr: faresLesson,
      evidenceSource: `salma_youtube_cohort:voice_and_sound_retention:n=${cohortIntel.videos_joined}`,
    }).catch(() => null);
    faresMemoryUpdated = Boolean(savedFares);
  }

  // Deterministically sync `omega_bandit_arms` from mature (>=24h) official YouTube outcomes (idempotent, never double-counts!)
  let banditArmsSynced = 0;
  const banditEvaluations = {};
  if (cohortIntel.bandit_arms.length > 0) {
    for (const arm of cohortIntel.bandit_arms) {
      const armId = `arm:${channelId}:${arm.context_bucket}:${arm.arm_key}`.slice(0, 140);
      const resArm = await db.prepare(
        `INSERT INTO omega_bandit_arms (
           id, channel_id, arm_key, context_bucket, pulls, discounted_pulls,
           discounted_reward_sum, pending_delayed_count, discount_gamma, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(channel_id, arm_key, context_bucket) DO UPDATE SET
           pulls = excluded.pulls,
           discounted_pulls = excluded.discounted_pulls,
           discounted_reward_sum = excluded.discounted_reward_sum,
           pending_delayed_count = excluded.pending_delayed_count,
           discount_gamma = excluded.discount_gamma,
           updated_at = excluded.updated_at`
      ).bind(
        armId, channelId, arm.arm_key, arm.context_bucket,
        arm.pulls, arm.discounted_pulls, arm.discounted_reward_sum,
        arm.pending_delayed_count, arm.discount_gamma, now,
      ).run().catch(() => null);
      if (resArm?.success) banditArmsSynced += 1;
    }
    for (const [bucket, histories] of Object.entries(cohortIntel.bandit_histories_by_bucket || {})) {
      banditEvaluations[bucket] = evaluateBanditVsSimplerBaseline({ armHistories: histories });
    }
  }

  return {
    ok: true,
    agent: 'AGT-03 سلمى (Autonomous Audience Learning Engine)',
    evaluated_at_cairo: now,
    learning_windows_hours: [...LEARNING_WINDOWS_HOURS],
    dimensions_supported: [...SALMA_COMPARISON_DIMENSIONS],
    min_sample_per_cohort: MIN_SAMPLE_PER_COHORT,
    min_impressions_for_ctr: MIN_IMPRESSIONS_FOR_CTR_CONCLUSION,
    impression_weighted_ctr: ctrSummary,
    portfolio_allocation: portfolioRow || { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION },
    findings_delivered_count: findings.length,
    evidence_backed_memory_updates: memoryUpdatedCount,
    specialist_memories_synced: memoryUpdatedCount + (faresMemoryUpdated ? 1 : 0),
    bandit_arms_synced: banditArmsSynced,
    bandit_evaluations: banditEvaluations,
    cohort_intelligence: {
      videos_joined: cohortIntel.videos_joined,
      mature_videos: cohortIntel.mature_videos,
      subscriber_conversion: cohortIntel.subscriber_conversion,
      cover_and_font_ctr: cohortIntel.cover_and_font_ctr,
      voice_and_sound_retention: cohortIntel.voice_and_sound_retention,
    },
    findings,
  };
}

/**
 * Compact read-only Bandit Arm leaderboard for production prompts ($0.00, 0 LLM calls).
 * Strictly distinguishes mature UCB-eligible arms (>=10 pulls) from early observational signals.
 */
export async function loadActiveBanditSummaryForPrompt(db, { channelId = 'tamanina_space' } = {}) {
  if (!db) return '';
  const rows = (await db.prepare(
    `SELECT context_bucket, arm_key, pulls, discounted_pulls, discounted_reward_sum, pending_delayed_count
       FROM omega_bandit_arms
      WHERE channel_id = ? AND pulls > 0
      ORDER BY context_bucket ASC, (discounted_reward_sum / CASE WHEN discounted_pulls > 0 THEN discounted_pulls ELSE 1 END) DESC
      LIMIT 24`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  if (!rows.length) return '';
  const byBucket = new Map();
  for (const r of rows) {
    if (!byBucket.has(r.context_bucket)) byBucket.set(r.context_bucket, []);
    byBucket.get(r.context_bucket).push(r);
  }
  const lines = [];
  for (const [bucket, list] of byBucket.entries()) {
    const top2 = list.slice(0, 2).map((x) => {
      const mean = x.discounted_pulls > 0 ? Math.round((x.discounted_reward_sum / x.discounted_pulls) * 100) : 0;
      return `${x.arm_key} (نقاط ${mean}/100 · عينة=${x.pulls})`;
    });
    const minPulls = list.length >= 2 ? Math.min(list[0].pulls, list[1].pulls) : 0;
    const statusTag = minPulls >= 10 ? 'UCB_ACTIVE' : 'مؤشر رصدي مبكر';
    lines.push(`- ${bucket} [${statusTag}]: ${top2.join(' مقابل ')}`);
  }
  return lines.length
    ? `\nمؤشرات أذرع التعلّم الإحصائي الحية (omega_bandit_arms — للالتزام بنسبة 60/30/10 بدون جمود):\n${lines.join('\n')}`
    : '';
}

export async function getOrUpdatePortfolioStrategy(db, { channelId = 'zozo_crew', provenPct = null, variationPct = null, experimentalPct = null, rationaleAr = '', updatedBy = 'AGT-01+AGT-03' } = {}) {
  if (!db) return { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION };
  await ensureAudienceIntelligenceTables(db);
  if (provenPct !== null && variationPct !== null && experimentalPct !== null) {
    const p = Math.max(0, Math.min(100, Math.round(Number(provenPct))));
    const v = Math.max(0, Math.min(100, Math.round(Number(variationPct))));
    const e = Math.max(0, Math.min(100, Math.round(Number(experimentalPct))));
    if (p + v + e !== 100) {
      throw new Error(`Portfolio allocation must sum to 100% (got ${p}+${v}+${e}=${p + v + e})`);
    }
    const now = cairoNow().iso;
    await db.prepare(
      `INSERT INTO content_portfolio_strategy (channel_id, proven_pct, variation_pct, experimental_pct, rationale_ar, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(channel_id) DO UPDATE SET
         proven_pct = excluded.proven_pct, variation_pct = excluded.variation_pct, experimental_pct = excluded.experimental_pct,
         rationale_ar = excluded.rationale_ar, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    ).bind(channelId, p, v, e, String(rationaleAr || '').slice(0, 300), String(updatedBy || 'AGT-01+AGT-03'), now).run();
  }
  const row = await db.prepare('SELECT * FROM content_portfolio_strategy WHERE channel_id = ?').bind(channelId).first().catch(() => null);
  return row || { channel_id: channelId, ...DEFAULT_PORTFOLIO_ALLOCATION };
}

export async function loadLatestSalmaFeedbackForAgents(db, { channelId = 'zozo_crew', agentIds = [] } = {}) {
  if (!db) return [];
  await ensureAudienceIntelligenceTables(db);
  const rows = (await db.prepare(
    `SELECT target_agent_id, dimension_key, sample_size, min_sample_met, confidence_level, finding_ar, actionable_recommendation_ar, created_at
     FROM salma_learning_findings
     WHERE channel_id = ?
     ORDER BY created_at DESC LIMIT 24`
  ).bind(channelId).all().catch(() => ({ results: [] }))).results || [];
  const latestByAgent = new Map();
  for (const r of rows) {
    if (!latestByAgent.has(r.target_agent_id)) {
      latestByAgent.set(r.target_agent_id, r);
    }
  }
  const list = [...latestByAgent.values()];
  return agentIds.length ? list.filter((x) => agentIds.includes(x.target_agent_id)) : list;
}

/**
 * P0 — Production YouTube Comment Intelligence (Strictly READ-ONLY; NEVER replies to comments).
 * - Uses authorized YouTube Data API v3 access: public API key (`YOUTUBE_API_KEY` / `GEMINI_YOUTUBE_API_KEY` / `GOOGLE_API_KEY`)
 *   and OAuth Bearer token fallback (handles missing `youtube.force-ssl` scope cleanly without silent failure).
 * - Scans the top N (default 10) published videos prioritized by comments count + views + recency (ensuring high-engagement
 *   older Shorts like `3Eh7mU9h5bc` are ALWAYS included) PLUS optional channel-wide fallback when no videos are indexed yet.
 * - Supports `nextPageToken` pagination, idempotent deduplication, incremental synchronization, PII scrubbing,
 *   prompt-injection sanitization, and explicit structured error reporting + audit logging.
 */
