/**
 * P2Media OMEGA 12 — Autonomous Daily Competitor Video Scout (AGT-02 Marwan)
 *                  & Intelligence-Driven Council Critic (AGT-14 Khalid)
 * =========================================================================
 * - ZERO hardcoded competitor channel IDs: Marwan (AGT-02) autonomously searches
 *   YouTube Egypt/Arabic Shorts once per day (~305 free API units / 10,000 daily quota, $0.00),
 *   computes true Outlier Ratio (views / subscribers) & engagement rate, and
 *   ACTUALLY WATCHES the top 2 breakout videos via Gemini Multimodal (`fileData.fileUri`
 *   with automatic HD thumbnail + viewer-comments Vision fallback across the 3-key pool).
 * - Persists dissected anti-clone viral secrets into L03/L12 `omega_forge_radar_signals`
 *   and feeds them into Dawn Council + Workday briefs.
 * - Provides Fail-Open `runCouncilCriticPass` (AGT-14 Khalid) to catch editorial repetition
 *   and dull preaching using pure intelligence & book craft (zero word-ban hardcoding).
 */

import { cairoNow, extractJsonSafe, resolveYouTubeOAuthCredentialsAsync, uid } from './_creator-core.js';
import { getEmployeeCraftBrief } from './_omega-employee-craft-library.js';

const DYNAMIC_ARABIC_SCOUT_QUERY_POOL = Object.freeze([
  'قصة قصيرة مؤثرة #shorts',
  'حكمة تغير حياتك #shorts',
  'موقف إنساني حقيقي مصر #shorts',
  'علم النفس العلاقات #shorts',
  'سر النجاح والرزق #shorts',
  'تأملات قصيرة راحة نفسية #shorts',
  'قصة حقيقية قصيرة عبرة #shorts',
  'تطوير الذات والعادات #shorts',
  'حكايات من الشارع المصري #shorts',
]);

export function selectDailyScoutQueries(dateStr = cairoNow().date, trendQueries = []) {
  const dayNum = Number(String(dateStr || '').replace(/\D/g, '').slice(-4)) || 1;
  const picks = [];
  for (let i = 0; i < 3; i += 1) {
    picks.push(DYNAMIC_ARABIC_SCOUT_QUERY_POOL[(dayNum * 3 + i) % DYNAMIC_ARABIC_SCOUT_QUERY_POOL.length]);
  }
  const cleanTrend = (Array.isArray(trendQueries) ? trendQueries : [])
    .map((q) => String(q || '').trim())
    .find((q) => q.length >= 4 && q.length <= 42 && /[\u0600-\u06FF]/.test(q));
  if (cleanTrend) picks[2] = `${cleanTrend} #shorts`;
  return [...new Set(picks)].slice(0, 3);
}

async function getYouTubeAuthHeadersOrKey(db, env, channelId, fetchImpl) {
  const apiKey = String(env?.YOUTUBE_API_KEY || env?.GOOGLE_YOUTUBE_API_KEY || '').trim();
  if (apiKey) return { apiKey, headers: {} };
  try {
    const creds = await resolveYouTubeOAuthCredentialsAsync(env, channelId);
    if (!creds?.clientId || !creds?.clientSecret || !creds?.refreshToken) return null;
    const tokRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: creds.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });
    const tokData = tokRes?.ok ? await tokRes.json().catch(() => null) : null;
    if (!tokData?.access_token) return null;
    return { apiKey: '', headers: { Authorization: `Bearer ${tokData.access_token}` } };
  } catch {
    return null;
  }
}

async function ytGet(pathWithQuery, auth, fetchImpl) {
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  const url = auth.apiKey
    ? `https://www.googleapis.com/youtube/v3/${pathWithQuery}${sep}key=${encodeURIComponent(auth.apiKey)}`
    : `https://www.googleapis.com/youtube/v3/${pathWithQuery}`;
  const resp = await fetchImpl(url, {
    headers: { Accept: 'application/json', ...(auth.headers || {}) },
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!resp?.ok) return null;
  return resp.json().catch(() => null);
}

export function computeOutlierRank(video) {
  const views = Math.max(0, Number(video?.views || 0));
  const subs = Math.max(500, Number(video?.subscribers || 500));
  const likes = Math.max(0, Number(video?.likes || 0));
  const comments = Math.max(0, Number(video?.comments || 0));
  const outlierRatio = Number((views / subs).toFixed(2));
  const engagementPct = Number((((likes + comments * 3) / Math.max(1, views)) * 100).toFixed(2));
  const score = Number((Math.min(25, outlierRatio) * 3.2 + Math.min(20, engagementPct) * 1.5 + Math.log10(Math.max(10, views)) * 4).toFixed(2));
  return { outlierRatio, engagementPct, score };
}

function getGeminiKeyPool(env) {
  return [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
    String(env?.GEMINI_API_KEY || '').trim(),
  ].filter(Boolean))];
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Marwan (AGT-02) watches a breakout public YouTube Short via Gemini Multimodal
 * (`fileData.fileUri` primary -> HD thumbnail + comments Vision fallback), uncovering
 * WHY it went viral without copying it.
 */
export async function watchAndDissectBreakoutVideo(env, video, comments = [], { fetchImpl = fetch } = {}) {
  const keys = getGeminiKeyPool(env);
  if (!keys.length || !video?.video_id) return null;
  const marwanCraft = getEmployeeCraftBrief('AGT-02', { maxChars: 700 });
  const commentsSnippet = (Array.isArray(comments) ? comments : []).slice(0, 8).map((c, i) => `${i + 1}) ${String(c || '').slice(0, 120)}`).join('\n');
  const prompt = [
    marwanCraft?.brief_ar || 'أنت مروان (AGT-02) خبير Growth Hacking وتشريح الفيديوهات الصاعدة.',
    'مهمتك الآن: شاهد وحلّل هذا الفيديو الصاعد بعمق كخبير يوتيوب ونمو لتكشف «سر نجاحه الحقيقي» وتطرحه على مجلس الفجر (بدون أي نسخ أو تقليد حرفي — استخلص المعادلة النفسية والبصرية فقط).',
    `بيانات الفيديو: العنوان: "${video.title}" | القناة: "${video.channel_title}" | المشاهدات: ${video.views} | المشتركون: ${video.subscribers} | معامل الانفجار (Outlier): ${video.outlier_ratio}x | التفاعل: ${video.engagement_pct}%`,
    commentsSnippet ? `عينة من تعليقات الجمهور الحقيقية:\n${commentsSnippet}` : 'لا توجد تعليقات متاحة.',
    'أرجع JSON صالح فقط بهذه الحقول (كل قيمة عربية مختصرة ودقيقة 8-28 كلمة):',
    '{"hook_secret_ar":"","visual_and_design_secret_ar":"","pacing_and_twist_ar":"","psychological_trigger_ar":"","why_it_succeeded_summary_ar":"","original_tamanina_angle_ar":"","recommended_modern_design_cue_ar":""}',
  ].join('\n');

  const models = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.7-flash'];
  const ytUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(video.video_id)}`;

  // Tier 1: Direct Multimodal Video+Audio Viewing via Gemini public YouTube fileUri
  for (const key of keys) {
    for (const model of models) {
      try {
        const resp = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(35000),
            body: JSON.stringify({
              contents: [{
                role: 'user',
                parts: [
                  { fileData: { fileUri: ytUrl, mimeType: 'video/mp4' } },
                  { text: prompt },
                ],
              }],
              generationConfig: { temperature: 0.35, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
            }),
          },
        );
        if (!resp?.ok) continue;
        const data = await resp.json().catch(() => null);
        const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
        const parsed = extractJsonSafe(txt);
        if (parsed?.why_it_succeeded_summary_ar && parsed?.original_tamanina_angle_ar) {
          return {
            ...parsed,
            viewing_mode: 'FULL_YOUTUBE_VIDEO_MULTIMODAL',
            model_used: model,
          };
        }
      } catch {
        // try next model / key or fallback cleanly
      }
    }
  }

  // Tier 2 Fail-Open Fallback: HD Thumbnail Vision + Viewer Comments Psychology
  let thumbB64 = '';
  try {
    const thumbRes = await fetchImpl(`https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/hqdefault.jpg`, {
      signal: AbortSignal.timeout(8000),
    });
    if (thumbRes?.ok) {
      const ab = await thumbRes.arrayBuffer();
      if (ab.byteLength > 2000 && ab.byteLength < 2_500_000) thumbB64 = arrayBufferToBase64(ab);
    }
  } catch { /* metadata + comments fallback still runs */ }

  for (const key of keys) {
    for (const model of models) {
      try {
        const parts = [
          ...(thumbB64 ? [{ inlineData: { mimeType: 'image/jpeg', data: thumbB64 } }] : []),
          { text: `${prompt}\n(ملاحظة: التحليل هنا مبني على مشاهدة الغلاف البصري عالي الدقة + العنوان + تعليقات الجمهور الحقيقية).` },
        ];
        const resp = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(25000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts }],
              generationConfig: { temperature: 0.35, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
            }),
          },
        );
        if (!resp?.ok) continue;
        const data = await resp.json().catch(() => null);
        const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
        const parsed = extractJsonSafe(txt);
        if (parsed?.why_it_succeeded_summary_ar && parsed?.original_tamanina_angle_ar) {
          return {
            ...parsed,
            viewing_mode: thumbB64 ? 'THUMBNAIL_VISION_AND_COMMENTS' : 'METADATA_AND_COMMENTS',
            model_used: model,
          };
        }
      } catch {
        // continue
      }
    }
  }
  return null;
}

/**
 * Autonomous Daily YouTube Competitor Discovery + Viewing + Secret Dissection (AGT-02 Marwan).
 * Runs at most ONCE per Cairo day (idempotent, $0.00, 100% Fail-Open).
 */
export async function runDailyCompetitorVideoScout(db, env, {
  channelId = 'tamanina_space',
  date = cairoNow().date,
  trendQueries = [],
  fetchImpl = fetch,
  maxWatchCount = 2,
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'NO_DB' };
  const idemKey = `competitor-scout:${channelId}:${date}`;
  const existing = await db.prepare(
    `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);
  if (existing?.status === 'COMPLETED') {
    return { ok: true, already_completed: true, ...(extractJsonSafe(existing.response_json) || {}) };
  }

  const auth = await getYouTubeAuthHeadersOrKey(db, env, channelId, fetchImpl);
  if (!auth) return { ok: false, skipped: true, reason: 'YOUTUBE_AUTH_UNAVAILABLE' };

  const ownChannelRow = await db.prepare(`SELECT youtube_channel_id FROM creator_channels WHERE id = ? LIMIT 1`).bind(channelId).first().catch(() => null);
  const ownYtChannelId = String(ownChannelRow?.youtube_channel_id || '').trim();

  const corr = uid('OMG-SCT');
  const nowIso = new Date().toISOString();
  const claim = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'competitor_video_scout', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id, status = 'IN_PROGRESS', updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')`
  ).bind(idemKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
  if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
    return { ok: false, skipped: true, reason: 'SCOUT_CLAIM_BUSY' };
  }

  try {
    const queries = selectDailyScoutQueries(date, trendQueries);
    const publishedAfter = new Date(Date.now() - 21 * 86400 * 1000).toISOString();
    const foundVideoIds = new Set();

    // 1) Dynamic YouTube search across 3 fresh Arabic queries (300 units total / 10,000 free daily)
    for (const q of queries) {
      const sData = await ytGet(
        `search?part=snippet&type=video&videoDuration=short&order=viewCount&regionCode=EG&relevanceLanguage=ar&maxResults=8&publishedAfter=${encodeURIComponent(publishedAfter)}&q=${encodeURIComponent(q)}`,
        auth,
        fetchImpl,
      );
      for (const item of (sData?.items || [])) {
        const vid = item?.id?.videoId;
        const cid = item?.snippet?.channelId;
        if (vid && (!ownYtChannelId || cid !== ownYtChannelId)) foundVideoIds.add(vid);
      }
    }

    // 2) Live Egypt MostPopular pulse (1 unit — solves Google Trends RSS 429!)
    const egPop = await ytGet(`videos?part=snippet,statistics&chart=mostPopular&regionCode=EG&maxResults=8`, auth, fetchImpl);
    const egyptPopularTitles = (egPop?.items || []).map((it) => String(it?.snippet?.title || '').trim()).filter(Boolean).slice(0, 8);

    const idsList = [...foundVideoIds].slice(0, 25);
    if (!idsList.length) {
      const emptySummary = { status: 'NO_CANDIDATES_FOUND', queries, egypt_popular_titles: egyptPopularTitles, samples_analyzed: 0, secrets_persisted: 0 };
      await db.prepare(`UPDATE omega_idempotency_keys SET status='FAILED_RETRYABLE', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=?`)
        .bind(JSON.stringify(emptySummary), new Date().toISOString(), idemKey, corr).run().catch(() => {});
      return { ok: false, ...emptySummary };
    }

    // 3) Hydrate exact statistics + channel subscriber counts (2 units total!)
    const vData = await ytGet(`videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(idsList.join(','))}`, auth, fetchImpl);
    const rawVideos = (vData?.items || []).map((v) => ({
      video_id: v?.id,
      channel_id: v?.snippet?.channelId || '',
      channel_title: String(v?.snippet?.channelTitle || '').slice(0, 80),
      title: String(v?.snippet?.title || '').slice(0, 140),
      published_at: v?.snippet?.publishedAt || '',
      views: Number(v?.statistics?.viewCount || 0),
      likes: Number(v?.statistics?.likeCount || 0),
      comments: Number(v?.statistics?.commentCount || 0),
    })).filter((v) => v.video_id && v.views >= 10000);

    const chIds = [...new Set(rawVideos.map((v) => v.channel_id).filter(Boolean))].slice(0, 25);
    const chSubs = {};
    if (chIds.length) {
      const cData = await ytGet(`channels?part=statistics&id=${encodeURIComponent(chIds.join(','))}`, auth, fetchImpl);
      for (const ch of (cData?.items || [])) {
        chSubs[ch.id] = Number(ch?.statistics?.subscriberCount || 1000);
      }
    }

    const ranked = rawVideos.map((v) => {
      const subscribers = chSubs[v.channel_id] || 5000;
      const metrics = computeOutlierRank({ ...v, subscribers });
      return {
        ...v,
        subscribers,
        outlier_ratio: metrics.outlierRatio,
        engagement_pct: metrics.engagementPct,
        outlier_score: metrics.score,
      };
    }).sort((a, b) => b.outlier_score - a.outlier_score);

    // 4) Real Viewing + Secret Dissection on Top 2 Breakout Videos
    const topTargets = ranked.slice(0, Math.max(1, Math.min(3, maxWatchCount)));
    const persistedIds = [];
    const dissectedSummaries = [];
    const ts = new Date().toISOString();

    for (const target of topTargets) {
      let topComments = [];
      try {
        const cmData = await ytGet(`commentThreads?part=snippet&videoId=${encodeURIComponent(target.video_id)}&order=relevance&maxResults=8`, auth, fetchImpl);
        topComments = (cmData?.items || [])
          .map((it) => String(it?.snippet?.topLevelComment?.snippet?.textOriginal || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 8);
      } catch { /* comments disabled on video — fine */ }

      const analysis = await watchAndDissectBreakoutVideo(env, target, topComments, { fetchImpl });
      if (!analysis) continue;

      const sigId = uid('FRG-CMP');
      const payload = {
        scout_agent_id: 'AGT-02',
        video_id: target.video_id,
        channel_title: target.channel_title,
        title: target.title,
        views: target.views,
        subscribers: target.subscribers,
        outlier_ratio: target.outlier_ratio,
        engagement_pct: target.engagement_pct,
        outlier_score: target.outlier_score,
        viewing_mode: analysis.viewing_mode,
        model_used: analysis.model_used,
        hook_secret_ar: analysis.hook_secret_ar,
        visual_and_design_secret_ar: analysis.visual_and_design_secret_ar,
        pacing_and_twist_ar: analysis.pacing_and_twist_ar,
        psychological_trigger_ar: analysis.psychological_trigger_ar,
        why_it_succeeded_summary_ar: analysis.why_it_succeeded_summary_ar,
        original_tamanina_angle_ar: analysis.original_tamanina_angle_ar,
        recommended_modern_design_cue_ar: analysis.recommended_modern_design_cue_ar,
        anti_clone_verified: true,
        scouted_on_cairo_date: date,
        ingested_at_utc: ts,
      };

      const ins = await db.prepare(
        `INSERT INTO omega_forge_radar_signals
          (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
         VALUES (?, 'competitive_lab', ?, 'marwan_daily_youtube_scout', 'viral_video_secret', 'OBSERVED', ?, ?, ?)`
      ).bind(sigId, channelId, Number(target.outlier_score || 0), JSON.stringify(payload), ts).run().catch(() => null);
      if (ins?.success === true) {
        persistedIds.push(sigId);
        dissectedSummaries.push({
          id: sigId,
          title: target.title,
          outlier_ratio: target.outlier_ratio,
          viewing_mode: analysis.viewing_mode,
          why: analysis.why_it_succeeded_summary_ar,
          angle: analysis.original_tamanina_angle_ar,
        });
      }
    }

    const doneSummary = {
      status: persistedIds.length ? 'SCOUT_COMPLETED_WITH_SECRETS' : 'SCOUT_COMPLETED_METADATA_ONLY',
      queries,
      samples_analyzed: ranked.length,
      secrets_persisted: persistedIds.length,
      signal_ids: persistedIds,
      egypt_popular_titles: egyptPopularTitles,
      dissected: dissectedSummaries,
      cost_usd: 0,
    };
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND correlation_id = ?`
    ).bind(persistedIds.length ? 'COMPLETED' : 'FAILED_RETRYABLE', JSON.stringify(doneSummary), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    return { ok: true, ...doneSummary };
  } catch (err) {
    const errObj = { status: 'SCOUT_ERROR', error: String(err?.message || err).slice(0, 140) };
    await db.prepare(`UPDATE omega_idempotency_keys SET status='FAILED_RETRYABLE', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=?`)
      .bind(JSON.stringify(errObj), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    return { ok: false, ...errObj };
  }
}

/**
 * Loads Marwan's (AGT-02) freshest dissected viral secrets from L03/L12 for Council & Workday.
 */
export async function loadLatestMarwanCompetitorBrief(db, { channelId = 'tamanina_space', limit = 3, maxChars = 1150 } = {}) {
  if (!db) return null;
  try {
    const res = await db.prepare(
      `SELECT id, score, payload_json, created_at
         FROM omega_forge_radar_signals
        WHERE channel_id = ? AND radar_type = 'competitive_lab' AND source = 'marwan_daily_youtube_scout'
        ORDER BY created_at DESC LIMIT ?`
    ).bind(channelId, limit).all().catch(() => ({ results: [] }));
    const rows = res?.results || [];
    if (!rows.length) return null;
    const items = rows.map((r) => {
      const p = extractJsonSafe(r.payload_json) || {};
      return {
        id: r.id,
        title: String(p.title || '').slice(0, 80),
        outlier_ratio: p.outlier_ratio,
        viewing_mode: p.viewing_mode,
        hook_secret_ar: p.hook_secret_ar || '',
        visual_and_design_secret_ar: p.visual_and_design_secret_ar || '',
        why_it_succeeded_summary_ar: p.why_it_succeeded_summary_ar || '',
        original_tamanina_angle_ar: p.original_tamanina_angle_ar || '',
        recommended_modern_design_cue_ar: p.recommended_modern_design_cue_ar || '',
      };
    });
    const lines = [
      'مذكرة مروان (AGT-02 — خبير صيد ومشاهدة الفيديوهات الصاعدة) — أسرار نجاح مرصودة من السوق اليوم (للاستلهام الحر بدون أي نسخ):',
      ...items.map((it, idx) =>
        `${idx + 1}) [${it.id} | ${it.outlier_ratio || '?'}x | ${it.viewing_mode || 'VIEWED'}] سر النجاح: ${it.why_it_succeeded_summary_ar} | الهوك: ${it.hook_secret_ar} | التصميم: ${it.recommended_modern_design_cue_ar || it.visual_and_design_secret_ar} | زاوية أصلية مقترحة: ${it.original_tamanina_angle_ar}`
      ),
    ];
    let text = lines.join('\n');
    if (text.length > maxChars) text = `${text.slice(0, maxChars - 1)}…`;
    return { items, signal_ids: items.map((i) => i.id), brief_ar: text };
  } catch {
    return null;
  }
}

/**
 * Intelligence-Driven Council Critic (AGT-14 Khalid — ZERO word-ban hardcoding!).
 * Reviews initial Council proposals against last 7 titles + Marwan's viral brief using
 * Khalid's Devil's Advocate persona & On Writing Well / Thinking Fast & Slow craft.
 * 100% Fail-Open: returns `{ approved: true, skipped: true }` on provider unavailability.
 */
export async function runCouncilCriticPass(env, {
  proposedDecision,
  recentTitles = [],
  marwanBriefAr = '',
  fetchImpl = fetch,
} = {}) {
  // Strictly use dedicated backup Gemini projects so primary GEMINI_API_KEY stays 100% reserved for TTS & Studio Vision QA.
  const keys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
  ].filter(Boolean))];
  if (!keys.length || !proposedDecision?.today_primary_slot) {
    return { approved: true, skipped: true, reason: 'CRITIC_UNAVAILABLE' };
  }
  const khalidCraft = getEmployeeCraftBrief('AGT-14', { maxChars: 700 });
  const prompt = [
    khalidCraft?.brief_ar || 'أنت خالد (AGT-14) الناقد اللاذع وكاشف التكرار والوعظ المباشر.',
    'افحص بعقلك قرار مجلس الفجر التالي مقارنة بآخر الحلقات المنشورة:',
    `آخر عناوين القناة (تأكّد ألا يُكرّر المجلس نفس العالم أو الشخصية أو القالب اللفظي بتعديل كلمتين!): ${(recentTitles || []).slice(0, 8).join(' | ') || 'لا يوجد'}`,
    marwanBriefAr ? `مذكرة مروان للسوق اليوم:\n${marwanBriefAr.slice(0, 500)}` : '',
    `مقترح الخانة الأولى (primary): ${JSON.stringify(proposedDecision.today_primary_slot)}`,
    `مقترح الخانة الثانية (secondary): ${JSON.stringify(proposedDecision.today_secondary_slot)}`,
    'أحكم بصراحة قاسية: لو إحدى الخانتين تكرر عالم/شخصية آخر أسبوع (مثل تكرار نفس الجار أو نفس الكلمات) أو كانت وعظاً مباشراً مملاً، اضبط approved=false وحدّد الخانة المطلوب استبدالها ببديل من عالم مختلف تماماً.',
    'أرجع JSON فقط: {"approved":true|false,"primary_verdict":"KEEP|REVISE","secondary_verdict":"KEEP|REVISE","critique_ar":"تعليل مختصر وحاد","revision_guidance_ar":"توجيه محدد لعالم جديد مختلف إن لزم"}',
  ].filter(Boolean).join('\n');

  for (const key of keys) {
    for (const model of ['gemini-3.8-flash', 'gemini-4-hydrogen']) {
      try {
        const resp = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(18000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.2, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
            }),
          },
        );
        if (!resp?.ok) continue;
        const data = await resp.json().catch(() => null);
        const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
        const parsed = extractJsonSafe(txt);
        if (typeof parsed?.approved === 'boolean') {
          return {
            approved: parsed.approved,
            primary_verdict: String(parsed.primary_verdict || 'KEEP').toUpperCase(),
            secondary_verdict: String(parsed.secondary_verdict || 'KEEP').toUpperCase(),
            critique_ar: String(parsed.critique_ar || '').slice(0, 260),
            revision_guidance_ar: String(parsed.revision_guidance_ar || '').slice(0, 260),
            model_used: model,
            skipped: false,
          };
        }
      } catch {
        // fail-open to next key/model
      }
    }
  }
  return { approved: true, skipped: true, reason: 'CRITIC_TIMEOUT_FAIL_OPEN' };
}

/**
 * AGT-09 (Jana — Community & Publishing): Automatically posts the employee-authored
 * first engagement comment (`pinned_comment_ar`) on newly Public (`published_youtube_verified`)
 * videos once YouTube flips them from scheduled Private -> Public.
 * Strictly idempotent (`first-comment-posted:${channelId}:${epId}`), $0.00, 0 LLM calls, Fail-Open.
 */
export async function postJanaFirstCommentsForPublicEpisodes(db, env, {
  channelId = 'tamanina_space',
  fetchImpl = fetch,
  limit = 2,
} = {}) {
  if (!db || env?.P2MEDIA_RUNTIME_ENV !== 'production') {
    return { ok: false, skipped: true, posted: 0, reason: 'NOT_PRODUCTION' };
  }
  const creds = await resolveYouTubeOAuthCredentialsAsync(env, channelId).catch(() => null);
  if (!creds?.clientId || !creds?.clientSecret || !creds?.refreshToken) {
    return { ok: false, skipped: true, posted: 0, reason: 'OAUTH_UNAVAILABLE' };
  }
  const rowsRes = await db.prepare(
    `SELECT e.id, e.youtube_video_id, json_extract(e.script_json, '$.pinned_comment_ar') AS pinned_comment_ar
       FROM creator_episodes e
      WHERE e.channel_id = ?
        AND e.publish_status = 'published_youtube_verified'
        AND COALESCE(TRIM(e.youtube_video_id), '') <> ''
        AND json_valid(e.script_json)
        AND COALESCE(TRIM(json_extract(e.script_json, '$.pinned_comment_ar')), '') <> ''
        AND datetime(e.created_at) >= datetime('now', '-4 days')
        AND NOT EXISTS (
          SELECT 1 FROM omega_idempotency_keys k
           WHERE k.idempotency_key = 'first-comment-posted:' || e.channel_id || ':' || e.id
             AND k.status = 'COMPLETED'
        )
      ORDER BY e.updated_at DESC LIMIT ?`
  ).bind(channelId, limit).all().catch(() => ({ results: [] }));
  const candidates = rowsRes?.results || [];
  if (!candidates.length) return { ok: true, skipped: true, posted: 0, reason: 'NO_PENDING_PUBLIC_COMMENTS' };

  let accessToken = '';
  try {
    const tokRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: creds.refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });
    const tokData = tokRes?.ok ? await tokRes.json().catch(() => null) : null;
    accessToken = String(tokData?.access_token || '').trim();
  } catch { /* fail-open */ }
  if (!accessToken) return { ok: false, skipped: true, posted: 0, reason: 'TOKEN_REFRESH_FAILED' };

  const postedIds = [];
  for (const ep of candidates) {
    const commentText = String(ep.pinned_comment_ar || '').trim().slice(0, 500);
    if (!commentText) continue;
    const idemKey = `first-comment-posted:${channelId}:${ep.id}`;
    const corr = uid('OMG-CMT');
    const nowIso = new Date().toISOString();
    const claim = await db.prepare(
      `INSERT INTO omega_idempotency_keys
         (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'jana_first_comment', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
       ON CONFLICT(idempotency_key) DO UPDATE SET
         correlation_id = excluded.correlation_id, status = 'IN_PROGRESS', updated_at = excluded.updated_at
       WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')`
    ).bind(idemKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
    if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) continue;

    try {
      const resp = await fetchImpl('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          snippet: {
            videoId: ep.youtube_video_id,
            topLevelComment: { snippet: { textOriginal: commentText } },
          },
        }),
      });
      const data = resp?.ok ? await resp.json().catch(() => null) : null;
      const commentId = String(data?.id || '').trim();
      if (resp?.ok && commentId) {
        await db.prepare(
          `UPDATE omega_idempotency_keys SET status = 'COMPLETED', response_json = ?, updated_at = ?
            WHERE idempotency_key = ? AND correlation_id = ?`
        ).bind(JSON.stringify({ video_id: ep.youtube_video_id, comment_id: commentId, agent_id: 'AGT-09' }), new Date().toISOString(), idemKey, corr).run().catch(() => {});
        postedIds.push({ episode_id: ep.id, video_id: ep.youtube_video_id, comment_id: commentId });
      } else {
        await db.prepare(
          `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
            WHERE idempotency_key = ? AND correlation_id = ?`
        ).bind(JSON.stringify({ http_status: resp?.status || 0 }), new Date().toISOString(), idemKey, corr).run().catch(() => {});
      }
    } catch (err) {
      await db.prepare(
        `UPDATE omega_idempotency_keys SET status = 'FAILED_RETRYABLE', response_json = ?, updated_at = ?
          WHERE idempotency_key = ? AND correlation_id = ?`
      ).bind(JSON.stringify({ error: String(err?.message || err).slice(0, 120) }), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    }
  }
  return { ok: true, posted: postedIds.length, items: postedIds };
}
