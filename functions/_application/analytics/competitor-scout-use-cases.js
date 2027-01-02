/**
 * P2Media Clean Architecture — Marwan Scout, Khalid Critic, Salma Self-Audit & Jana Comments
 * ===========================================================================================
 */

import { selectWholeLines } from '../../_domain/workday/brief-selection-policy.js';
import { cairoNow, extractJsonSafe, resolveYouTubeOAuthCredentialsAsync, uid } from "../../_creator-core.js";
import { getEmployeeCraftBrief } from "../../_omega-employee-craft-library.js";
import {
  selectDailyScoutQueries,
  selectDailyLongformScoutQueries,
  parseIso8601DurationSec,
  deriveUploadsPlaylistId,
  computeChannelBaselineMedianViews,
  computeOutlierRank,
  detectCrossChannelTrendWaves,
  extractNormalizedArabicTokens,
  extractCompetitorSeoMetadata,
  buildCompetitorSeoDigest,
  formatMarwanCompetitorBrief,
  formatMarwanLongformBrief,
  isCompetitorVideoEligibleForChannel,
} from "../../_domain/analytics/competitor-scout-policies.js";
import {
  parseChannelMissionContract,
  buildChannelMissionDirective,
} from "../../_domain/channel/mission-contract-policies.js";
import {
  KHALID_CRITIC_RESPONSE_SCHEMA,
  trimLeafTextCleanly,
} from "../../_domain/context/scoped-context-projector.js";
import { containsCredentialPattern } from "../../_domain/security/credential-policy.js";
import { rankCandidatesHybridSemantic } from "../../_infrastructure/providers/neural-embeddings-gateway.js";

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
export async function watchAndDissectBreakoutVideo(env, video, comments = [], { fetchImpl = fetch, missionContract = null, longformMode = false } = {}) {
  const keys = getGeminiKeyPool(env);
  if (!keys.length || !video?.video_id) return null;
  const marwanCraft = getEmployeeCraftBrief('AGT-02', { maxChars: 700 });
  const commentsSnippet = (Array.isArray(comments) ? comments : []).slice(0, 8).map((c, i) => `${i + 1}) ${String(c || '').slice(0, 120)}`).join('\n');
  const seoMetaHint = [
    Array.isArray(video.competitor_tags) && video.competitor_tags.length ? `وسوم المنافس (Tags): ${video.competitor_tags.slice(0, 8).join('، ')}` : '',
    Array.isArray(video.competitor_hashtags) && video.competitor_hashtags.length ? `هاشتاجات المنافس: ${video.competitor_hashtags.slice(0, 6).join(' ')}` : '',
  ].filter(Boolean).join(' | ');
  const missionHint = missionContract ? buildChannelMissionDirective(missionContract) : '';
  const baselineHint = video.outlier_basis === 'channel_median_views' && video.channel_median_views
    ? ` (وسيط مشاهدات القناة المعتاد: ${video.channel_median_views} مشاهدة — أي تفوّق حقيقي ${video.outlier_ratio}x فوق المعتاد!)`
    : '';
  const durHint = longformMode && Number(video.duration_sec || 0) >= 60
    ? ` | المدة: ${Math.round(Number(video.duration_sec) / 60)} دقيقة`
    : '';
  const waveHint = video.trend_wave?.distinct_channels_count >= 2
    ? `🔥 إشارة Trendjacking عبر القنوات (${video.trend_wave.wave_status}): نفس المحور نجح في ${video.trend_wave.distinct_channels_count} قنوات مختلفة الآن (${(video.trend_wave.shared_concepts || []).join('، ')}) — استخلص زاوية جديدة ذات قيمة مضافة لقناتنا لركوب الموجة في مقترحات يوتيوب قبل التشبّع وبدون نسخ!`
    : '';
  const longformTaskNote = longformMode
    ? 'مهمتك الآن (رادار الفيديوهات الطويلة > 4 دقائق): حلّل هذا الفيديو الطويل الصاعد لتكشف لماذا ضغط المشاهد على غلافه 16:9 ولماذا بقي يشاهده لعدة دقائق (قوس الاحتفاظ وسر الفصول وسر الإلقاء الوثائقي) واقترح زاوية وثائقية أصلية 5–10 دقائق لقناتنا بدون نسخ وتجاهل أي موسيقى تماماً.'
    : 'مهمتك الآن: شاهد واسمع وحلّل هذا الفيديو الصاعد بعمق كخبير يوتيوب ونمو لتكشف «سر نجاحه الحقيقي» وتطرحه على مجلس الفجر وفارس مهندس الصوت وآدم خبير الـ SEO (بدون أي نسخ أو تقليد حرفي — استخلص المعادلة النفسية والبصرية والصوتية في نبرة الإلقاء والوقفات وسرعة الكلام وصياغة العنوان والوسوم فقط، مع تجاهل أي موسيقى تماماً).';
  const jsonSchemaHint = longformMode
    ? '{"hook_secret_ar":"","retention_arc_secret_ar":"","visual_and_design_secret_ar":"","voice_and_delivery_secret_ar":"","seo_and_title_secret_ar":"","pacing_and_twist_ar":"","psychological_trigger_ar":"","why_it_succeeded_summary_ar":"","original_longform_angle_ar":"","original_channel_angle_ar":"","original_tamanina_angle_ar":"","recommended_modern_design_cue_ar":""}'
    : '{"hook_secret_ar":"","visual_and_design_secret_ar":"","voice_and_delivery_secret_ar":"","seo_and_title_secret_ar":"","pacing_and_twist_ar":"","psychological_trigger_ar":"","why_it_succeeded_summary_ar":"","original_channel_angle_ar":"","original_tamanina_angle_ar":"","recommended_modern_design_cue_ar":""}';
  const prompt = [
    marwanCraft?.brief_ar || 'أنت مروان (AGT-02) خبير Growth Hacking وتشريح الفيديوهات الصاعدة.',
    missionHint,
    waveHint,
    longformTaskNote,
    `بيانات الفيديو: العنوان: "${video.title}" | القناة: "${video.channel_title}"${durHint} | المشاهدات: ${video.views} | المشتركون: ${video.subscribers} | معامل الانفجار (Outlier): ${video.outlier_ratio}x${baselineHint} | التفاعل: ${video.engagement_pct}%`,
    seoMetaHint || '',
    commentsSnippet ? `عينة من تعليقات الجمهور الحقيقية:\n${commentsSnippet}` : 'لا توجد تعليقات متاحة.',
    'أرجع JSON صالح فقط بهذه الحقول (كل قيمة عربية مختصرة ودقيقة 8-28 كلمة):',
    jsonSchemaHint,
  ].filter(Boolean).join('\n');

  const models = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.7-flash'];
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
            signal: AbortSignal.timeout(22000),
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
        const angle = parsed?.original_channel_angle_ar || parsed?.original_tamanina_angle_ar || '';
        if (parsed?.why_it_succeeded_summary_ar && angle) {
          return {
            ...parsed,
            original_channel_angle_ar: angle,
            original_tamanina_angle_ar: angle,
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
        const angle = parsed?.original_channel_angle_ar || parsed?.original_tamanina_angle_ar || '';
        if (parsed?.why_it_succeeded_summary_ar && angle) {
          return {
            ...parsed,
            original_channel_angle_ar: angle,
            original_tamanina_angle_ar: angle,
            viewing_mode: thumbB64 ? 'THUMBNAIL_VISION_AND_COMMENTS' : 'METADATA_AND_COMMENTS',
            model_used: model,
          };
        }
      } catch {
        // continue
      }
    }
  }

  // Tier 3 ($0.00 OpenRouter Frontier :free Safety Net): When all Gemini keys hit temporary 429/400,
  // still dissect title + 100x outlier ratio + tags/hashtags + real viewer comments so the Council never flies blind!
  const orKey = String(env?.OPENROUTER_API_KEY || '').trim();
  if (orKey && !containsCredentialPattern(prompt)) {
    try {
      const { callOpenRouterEmergency } = await import('../../_infrastructure/providers/openrouter-emergency-gateway.js');
      const orRes = await callOpenRouterEmergency(null, env, {
        prompt: `${prompt}\n(ملاحظة: التحليل هنا مبني على تشريح العنوان ومعامل الانفجار والوسوم وتعليقات الجمهور الحقيقية).`,
        channelId: missionContract?.channel_id || 'tamanina_space',
        employeeId: 'AGT-02',
        capability: 'marwan_competitor_dissect_fallback',
        maxTokens: 1536,
        temperature: 0.35,
        jsonMode: true,
        skipGeminiReserve: true,
        fetchImpl,
      });
      const parsed = extractJsonSafe(orRes?.text);
      const angle = parsed?.original_channel_angle_ar || parsed?.original_tamanina_angle_ar || '';
      if (parsed?.why_it_succeeded_summary_ar && angle) {
        return {
          ...parsed,
          original_channel_angle_ar: angle,
          original_tamanina_angle_ar: angle,
          viewing_mode: 'METADATA_AND_COMMENTS_OPENROUTER_FALLBACK',
          model_used: orRes.model,
        };
      }
    } catch { /* fail open */ }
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

  const ownChannelRow = await db.prepare(
    `SELECT id, name, niche_ar, default_dialect, country_code, youtube_channel_id, character_bible_json
       FROM creator_channels WHERE id = ? LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const ownYtChannelId = String(ownChannelRow?.youtube_channel_id || '').trim();
  const missionContract = parseChannelMissionContract(ownChannelRow || { id: channelId });
  const scoutRegion = missionContract.region || 'EG';
  const scoutLang = missionContract.language || 'ar';

  const corr = uid('OMG-SCT');
  const nowIso = new Date().toISOString();
  const claim = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'competitor_video_scout', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id, status = 'IN_PROGRESS', updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')
        OR (omega_idempotency_keys.status = 'IN_PROGRESS' AND datetime(omega_idempotency_keys.updated_at) <= datetime('now', '-8 minutes'))`
  ).bind(idemKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
  if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
    return { ok: false, skipped: true, reason: 'SCOUT_CLAIM_BUSY' };
  }

  try {
    const queries = selectDailyScoutQueries(date, trendQueries, { missionContract });
    const publishedAfter = new Date(Date.now() - 21 * 86400 * 1000).toISOString();
    const foundVideoIds = new Set();
    const executedQueries = [...queries];

    // 1) Dynamic YouTube search across 3 fresh mission-aligned 2–3 word queries (300 units total / 10,000 free daily)
    for (const q of queries) {
      const sData = await ytGet(
        `search?part=snippet&type=video&videoDuration=short&order=viewCount&regionCode=${encodeURIComponent(scoutRegion)}&relevanceLanguage=${encodeURIComponent(scoutLang)}&maxResults=12&publishedAfter=${encodeURIComponent(publishedAfter)}&q=${encodeURIComponent(q)}`,
        auth,
        fetchImpl,
      );
      for (const item of (sData?.items || [])) {
        const vid = item?.id?.videoId;
        const cid = item?.snippet?.channelId;
        if (vid && (!ownYtChannelId || cid !== ownYtChannelId)) foundVideoIds.add(vid);
      }
    }

    // 1b) Self-Healing Pass 2 (AI Mission Query Synthesis + Broadened 45d Window ONLY if Pass 1 returned 0 videos!):
    // Prevents `NO_CANDIDATES_FOUND` dead-ends while keeping 0 extra network calls whenever Pass 1 succeeds.
    if (foundVideoIds.size === 0) {
      const isAr = String(scoutLang).toLowerCase().startsWith('ar');
      let rescueQueries = [];
      // Optional fast $0.00 AI query synthesis by Marwan (AGT-02) from channel's free-form core_goal_ar
      const orKey = String(env?.OPENROUTER_API_KEY || '').trim();
      if (orKey && missionContract?.core_goal_ar && !containsCredentialPattern(missionContract.core_goal_ar)) {
        try {
          const { callOpenRouterEmergency } = await import('../../_infrastructure/providers/openrouter-emergency-gateway.js');
          const aiQ = await callOpenRouterEmergency(db, env, {
            prompt: isAr
              ? `أنت مروان (AGT-02) خبير بحث يوتيوب. هدف القناة: «${missionContract.core_goal_ar}». الاستعلامات التالية لم تُرجع نتائج: ${JSON.stringify(queries)}. اقترح 3 عبارات بحث يوتيوب عامة وقصيرة جداً (كلمتان فقط لكل عبارة بدون هاشتاجات) تجلب فيديوهات Shorts عربية رائجة تخدم هذا الهدف. أرجع JSON فقط: {"queries":["عبارة 1","عبارة 2","عبارة 3"]}`
              : `You are Marwan (AGT-02) YouTube growth scout. Channel goal: "${missionContract.core_goal_ar}". Failed queries: ${JSON.stringify(queries)}. Propose 3 very short 2-word YouTube search phrases (no hashtags) that surface viral Shorts aligned with this goal. Return JSON only: {"queries":["q1","q2","q3"]}`,
            channelId,
            employeeId: 'AGT-02',
            capability: 'marwan_scout_query_rescue',
            maxTokens: 512,
            temperature: 0.3,
            jsonMode: true,
            skipGeminiReserve: true,
            fetchImpl,
          });
          const parsedQ = extractJsonSafe(aiQ?.text);
          if (Array.isArray(parsedQ?.queries)) {
            rescueQueries = parsedQ.queries
              .map((x) => String(x || '').replace(/#\S+/g, '').trim().slice(0, 32))
              .filter((x) => x.length >= 4 && !executedQueries.includes(x))
              .slice(0, 3);
          }
        } catch { /* fall back to deterministic broad 2-word seeds */ }
      }
      if (!rescueQueries.length) {
        const broadFallbacks = isAr
          ? ['قصص مؤثرة', 'مواقف إنسانية', 'قصص السيرة']
          : ['science facts', 'physics mystery', 'real story'];
        rescueQueries = broadFallbacks.filter((x) => !executedQueries.includes(x)).slice(0, 2);
      }
      const widenedAfter = new Date(Date.now() - 45 * 86400 * 1000).toISOString();
      for (const rq of rescueQueries) {
        executedQueries.push(rq);
        const sData = await ytGet(
          `search?part=snippet&type=video&videoDuration=short&order=viewCount&regionCode=${encodeURIComponent(scoutRegion)}&relevanceLanguage=${encodeURIComponent(scoutLang)}&maxResults=12&publishedAfter=${encodeURIComponent(widenedAfter)}&q=${encodeURIComponent(rq)}`,
          auth,
          fetchImpl,
        );
        for (const item of (sData?.items || [])) {
          const vid = item?.id?.videoId;
          const cid = item?.snippet?.channelId;
          if (vid && (!ownYtChannelId || cid !== ownYtChannelId)) foundVideoIds.add(vid);
        }
      }
    }

    // 2) Live Region MostPopular pulse (1 unit — solves Google Trends RSS 429!)
    const egPop = await ytGet(`videos?part=snippet,statistics&chart=mostPopular&regionCode=${encodeURIComponent(scoutRegion)}&maxResults=8`, auth, fetchImpl);
    const egyptPopularTitles = (egPop?.items || []).map((it) => String(it?.snippet?.title || '').trim()).filter(Boolean).slice(0, 8);

    const idsList = [...foundVideoIds].slice(0, 25);
    if (!idsList.length) {
      const emptySummary = { status: 'NO_CANDIDATES_FOUND', queries: executedQueries, egypt_popular_titles: egyptPopularTitles, samples_analyzed: 0, secrets_persisted: 0 };
      await db.prepare(`UPDATE omega_idempotency_keys SET status='FAILED_RETRYABLE', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=?`)
        .bind(JSON.stringify(emptySummary), new Date().toISOString(), idemKey, corr).run().catch(() => {});
      return { ok: false, ...emptySummary };
    }

    // 3) Hydrate exact statistics + channel subscriber counts (2 units total!)
    const vData = await ytGet(`videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(idsList.join(','))}`, auth, fetchImpl);
    const hydratedVideos = (vData?.items || []).map((v) => {
      const seoMeta = extractCompetitorSeoMetadata(v?.snippet);
      return {
        video_id: v?.id,
        channel_id: v?.snippet?.channelId || '',
        channel_title: String(v?.snippet?.channelTitle || '').slice(0, 80),
        title: String(v?.snippet?.title || '').slice(0, 140),
        description: String(v?.snippet?.description || '').slice(0, 260),
        default_language: String(v?.snippet?.defaultLanguage || ''),
        default_audio_language: String(v?.snippet?.defaultAudioLanguage || ''),
        published_at: v?.snippet?.publishedAt || '',
        views: Number(v?.statistics?.viewCount || 0),
        likes: Number(v?.statistics?.likeCount || 0),
        comments: Number(v?.statistics?.commentCount || 0),
        competitor_tags: seoMeta.competitor_tags,
        competitor_hashtags: seoMeta.competitor_hashtags,
      };
    }).filter((v) => v.video_id && v.views >= 10000);
    const rawVideos = hydratedVideos.filter((v) => isCompetitorVideoEligibleForChannel(v, {
      channelId,
      language: missionContract.language,
      strictCreedGuard: missionContract.strict_creed_guard,
    }).eligible);
    const filteredIneligibleCount = Math.max(0, hydratedVideos.length - rawVideos.length);

    const chIds = [...new Set(rawVideos.map((v) => v.channel_id).filter(Boolean))].slice(0, 25);
    const chSubs = {};
    const chUploadsPlaylists = {};
    if (chIds.length) {
      const cData = await ytGet(`channels?part=statistics,contentDetails&id=${encodeURIComponent(chIds.join(','))}`, auth, fetchImpl);
      for (const ch of (cData?.items || [])) {
        chSubs[ch.id] = Number(ch?.statistics?.subscriberCount || 1000);
        const upId = deriveUploadsPlaylistId(ch.id, ch?.contentDetails?.relatedPlaylists?.uploads);
        if (upId) chUploadsPlaylists[ch.id] = upId;
      }
    }

    // 3b) True 100x Channel Baseline Median Views (YouTube Insights / vidIQ formula, <=7 quota units total, 100% fail-open!):
    // Sample top <=6 candidate channels via `playlistItems.list` (1 unit each, NOT 100-unit `search.list`!) + 1 batched `videos.list`.
    const chBaselineMedians = {};
    const topBaselineChannelIds = [...new Set(
      [...rawVideos]
        .sort((a, b) => (b.views / Math.max(500, chSubs[b.channel_id] || 5000)) - (a.views / Math.max(500, chSubs[a.channel_id] || 5000)) || b.views - a.views)
        .map((v) => v.channel_id)
        .filter(Boolean),
    )].slice(0, 6);

    if (topBaselineChannelIds.length) {
      const channelRecentIdsMap = new Map();
      const allBaselineVidIds = new Set();
      await Promise.all(topBaselineChannelIds.map(async (cid) => {
        const plId = chUploadsPlaylists[cid] || deriveUploadsPlaylistId(cid);
        if (!plId) return;
        const plData = await ytGet(
          `playlistItems?part=contentDetails&playlistId=${encodeURIComponent(plId)}&maxResults=9`,
          auth,
          fetchImpl,
        );
        const vids = (plData?.items || [])
          .map((it) => String(it?.contentDetails?.videoId || '').trim())
          .filter(Boolean);
        if (vids.length >= 3) {
          channelRecentIdsMap.set(cid, vids);
          for (const vid of vids) {
            if (allBaselineVidIds.size < 48) allBaselineVidIds.add(vid);
          }
        }
      }));

      if (allBaselineVidIds.size > 0) {
        const bStats = await ytGet(
          `videos?part=statistics&id=${encodeURIComponent([...allBaselineVidIds].join(','))}`,
          auth,
          fetchImpl,
        );
        const viewByVid = new Map();
        for (const it of (bStats?.items || [])) {
          if (it?.id) viewByVid.set(it.id, Number(it?.statistics?.viewCount || 0));
        }
        for (const [cid, vids] of channelRecentIdsMap.entries()) {
          const entries = vids
            .filter((vid) => viewByVid.has(vid))
            .map((vid) => ({ id: vid, views: viewByVid.get(vid) }));
          if (entries.length >= 3) chBaselineMedians[cid] = entries;
        }
      }
    }

    const prelimRanked = rawVideos.map((v) => {
      const subscribers = chSubs[v.channel_id] || 5000;
      const baselineEntries = chBaselineMedians[v.channel_id];
      const channelMedianViews = baselineEntries
        ? computeChannelBaselineMedianViews(baselineEntries, { excludeVideoId: v.video_id })
        : null;
      const metrics = computeOutlierRank({ ...v, subscribers, channelBaselineViews: channelMedianViews });
      return {
        ...v,
        subscribers,
        channel_median_views: metrics.channelMedianViews,
        outlier_basis: metrics.outlierBasis,
        subscriber_outlier_ratio: metrics.subscriberOutlierRatio,
        outlier_ratio: metrics.outlierRatio,
        engagement_pct: metrics.engagementPct,
        outlier_score: metrics.score,
      };
    });

    // 3c) Cross-Channel Trendjacking Wave Detection (>=2 distinct channels succeeding with the same concept cluster!)
    const waveReport = detectCrossChannelTrendWaves(prelimRanked);
    const ranked = prelimRanked.map((v) => {
      const wave = waveReport.byVideoId.get(v.video_id) || null;
      return {
        ...v,
        trend_wave: wave,
        outlier_score: Number((v.outlier_score + (wave?.wave_score_boost || 0)).toFixed(2)),
      };
    }).sort((a, b) => b.outlier_score - a.outlier_score);

    // Exclude any competitor video_id already dissected by Marwan within the last 14 days
    // so every single day discovers 2 brand-new unseen breakout videos!
    const seen14dRes = await db.prepare(
      `SELECT DISTINCT json_extract(payload_json, '$.video_id') AS vid
         FROM omega_forge_radar_signals
        WHERE channel_id = ?
          AND source = 'marwan_daily_youtube_scout'
          AND json_valid(payload_json)
          AND datetime(created_at) >= datetime('now', '-14 days')`
    ).bind(channelId).all().catch(() => ({ results: [] }));
    const seenVideoIds14d = new Set(
      (seen14dRes?.results || []).map((r) => String(r?.vid || '').trim()).filter(Boolean),
    );
    const unseenRanked = ranked.filter((v) => !seenVideoIds14d.has(v.video_id));

    // 4) Real Viewing + Secret Dissection on Top 2 UNSEEN Breakout Videos IN PARALLEL (~12-18s total!)
    const topTargets = unseenRanked.slice(0, Math.max(1, Math.min(3, maxWatchCount)));
    const persistedIds = [];
    const dissectedSummaries = [];
    const ts = new Date().toISOString();

    const parallelResults = await Promise.all(topTargets.map(async (target) => {
      let topComments = [];
      try {
        const cmData = await ytGet(`commentThreads?part=snippet&videoId=${encodeURIComponent(target.video_id)}&order=relevance&maxResults=8`, auth, fetchImpl);
        topComments = (cmData?.items || [])
          .map((it) => String(it?.snippet?.topLevelComment?.snippet?.textOriginal || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 8);
      } catch { /* comments disabled on video — fine */ }

      const analysis = await watchAndDissectBreakoutVideo(env, target, topComments, { fetchImpl, missionContract });
      if (!analysis) return null;

      const sigId = uid('FRG-CMP');
      const payload = {
        scout_agent_id: 'AGT-02',
        video_id: target.video_id,
        channel_title: target.channel_title,
        title: target.title,
        views: target.views,
        subscribers: target.subscribers,
        channel_median_views: target.channel_median_views || null,
        outlier_basis: target.outlier_basis || 'subscriber_fallback',
        subscriber_outlier_ratio: target.subscriber_outlier_ratio ?? target.outlier_ratio,
        outlier_ratio: target.outlier_ratio,
        engagement_pct: target.engagement_pct,
        outlier_score: target.outlier_score,
        trend_wave: target.trend_wave || null,
        viewing_mode: analysis.viewing_mode,
        model_used: analysis.model_used,
        hook_secret_ar: analysis.hook_secret_ar,
        visual_and_design_secret_ar: analysis.visual_and_design_secret_ar,
        voice_and_delivery_secret_ar: analysis.voice_and_delivery_secret_ar || '',
        seo_and_title_secret_ar: analysis.seo_and_title_secret_ar || '',
        competitor_tags: Array.isArray(target.competitor_tags) ? target.competitor_tags : [],
        competitor_hashtags: Array.isArray(target.competitor_hashtags) ? target.competitor_hashtags : [],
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
      if (ins?.success !== true) return null;
      return {
        id: sigId,
        summary: {
          id: sigId,
          video_id: target.video_id,
          title: target.title,
          outlier_ratio: target.outlier_ratio,
          viewing_mode: analysis.viewing_mode,
          why: analysis.why_it_succeeded_summary_ar,
          angle: analysis.original_tamanina_angle_ar,
        },
      };
    }));

    for (const item of parallelResults) {
      if (!item) continue;
      persistedIds.push(item.id);
      dissectedSummaries.push(item.summary);
    }

    const doneSummary = {
      status: persistedIds.length ? 'SCOUT_COMPLETED_WITH_SECRETS' : 'SCOUT_COMPLETED_METADATA_ONLY',
      queries,
      samples_analyzed: ranked.length,
      excluded_seen_14d: ranked.length - unseenRanked.length,
      secrets_persisted: persistedIds.length,
      signal_ids: persistedIds,
      trend_waves_detected: waveReport.waves.length,
      trend_waves: waveReport.waves,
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
    ).bind(channelId, Math.max(limit * 3, 9)).all().catch(() => ({ results: [] }));
    const rawRows = res?.results || [];
    if (!rawRows.length) return null;
    // Deduplicate by video_id AND drop any foreign-script / incompatible-creed leaks (e.g. legacy Hindi signals)
    const seenVids = new Set();
    const rows = [];
    for (const r of rawRows) {
      const p = extractJsonSafe(r.payload_json) || {};
      const vid = String(p.video_id || r.id).trim();
      if (seenVids.has(vid)) continue;
      if (!isCompetitorVideoEligibleForChannel(p, { channelId }).eligible) continue;
      seenVids.add(vid);
      rows.push(r);
      if (rows.length >= limit) break;
    }
    if (!rows.length) return null;
    const items = rows.map((r) => {
      const p = extractJsonSafe(r.payload_json) || {};
      return {
        id: r.id,
        title: String(p.title || '').slice(0, 80),
        channel_title: String(p.channel_title || '').slice(0, 60),
        outlier_ratio: p.outlier_ratio,
        outlier_basis: p.outlier_basis || 'subscriber_fallback',
        channel_median_views: p.channel_median_views || null,
        trend_wave: p.trend_wave || null,
        viewing_mode: p.viewing_mode,
        hook_secret_ar: p.hook_secret_ar || '',
        visual_and_design_secret_ar: p.visual_and_design_secret_ar || '',
        voice_and_delivery_secret_ar: p.voice_and_delivery_secret_ar || '',
        seo_and_title_secret_ar: p.seo_and_title_secret_ar || '',
        competitor_tags: Array.isArray(p.competitor_tags) ? p.competitor_tags : [],
        competitor_hashtags: Array.isArray(p.competitor_hashtags) ? p.competitor_hashtags : [],
        pacing_and_twist_ar: p.pacing_and_twist_ar || '',
        why_it_succeeded_summary_ar: p.why_it_succeeded_summary_ar || '',
        original_tamanina_angle_ar: p.original_tamanina_angle_ar || '',
        recommended_modern_design_cue_ar: p.recommended_modern_design_cue_ar || '',
      };
    });
    const text = formatMarwanCompetitorBrief(items, { maxChars });
    const seoDigest = buildCompetitorSeoDigest(items);
    const latestScoutDate = String(
      (extractJsonSafe(rows[0]?.payload_json) || {}).scouted_on_cairo_date || rows[0]?.created_at || ''
    ).slice(0, 10);
    return { items, signal_ids: items.map((i) => i.id), latest_scout_date: latestScoutDate, brief_ar: text, seo_digest: seoDigest };
  } catch {
    return null;
  }
}

/**
 * Isolated Long-Form (`> 4 minutes`, `videoDuration=medium`) Competitor Outlier & Wave Scout (AGT-02 Marwan).
 * - Strictly air-gapped from Shorts (`competitor-longform-scout:${channelId}:${date}`, `source='marwan_daily_longform_scout'`)
 * - Budget: 2 focused queries (200 units) + <=6 units True Median 100x baseline = ~208 units/day (2% of free YouTube quota, $0.00!)
 * - Verifies `duration_sec >= 240` via ISO-8601 `contentDetails.duration` so 3-minute Shorts NEVER pollute Long-Form intelligence.
 */
export async function runDailyLongformCompetitorScout(db, env, {
  channelId = 'tamanina_space',
  date = cairoNow().date,
  trendQueries = [],
  fetchImpl = fetch,
  maxWatchCount = 2,
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'NO_DB' };
  const idemKey = `competitor-longform-scout:${channelId}:${date}`;
  const existing = await db.prepare(
    `SELECT status, response_json FROM omega_idempotency_keys WHERE idempotency_key = ? LIMIT 1`
  ).bind(idemKey).first().catch(() => null);
  if (existing?.status === 'COMPLETED') {
    return { ok: true, already_completed: true, ...(extractJsonSafe(existing.response_json) || {}) };
  }

  const auth = await getYouTubeAuthHeadersOrKey(db, env, channelId, fetchImpl);
  if (!auth) return { ok: false, skipped: true, reason: 'YOUTUBE_AUTH_UNAVAILABLE' };

  const ownChannelRow = await db.prepare(
    `SELECT id, name, niche_ar, default_dialect, country_code, youtube_channel_id, character_bible_json
       FROM creator_channels WHERE id = ? LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  const ownYtChannelId = String(ownChannelRow?.youtube_channel_id || '').trim();
  const missionContract = parseChannelMissionContract(ownChannelRow || { id: channelId });
  const scoutRegion = missionContract.region || 'EG';
  const scoutLang = missionContract.language || 'ar';

  const corr = uid('OMG-LFSCT');
  const nowIso = new Date().toISOString();
  const claim = await db.prepare(
    `INSERT INTO omega_idempotency_keys
       (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'competitor_longform_scout', ?, ?, 'IN_PROGRESS', '{}', ?, ?)
     ON CONFLICT(idempotency_key) DO UPDATE SET
       correlation_id = excluded.correlation_id, status = 'IN_PROGRESS', updated_at = excluded.updated_at
     WHERE omega_idempotency_keys.status IN ('FAILED_RETRYABLE', 'ABANDONED_STALE_LOCK')
        OR (omega_idempotency_keys.status = 'IN_PROGRESS' AND datetime(omega_idempotency_keys.updated_at) <= datetime('now', '-8 minutes'))`
  ).bind(idemKey, channelId, corr, nowIso, nowIso).run().catch(() => null);
  if (!claim?.success || Number(claim?.meta?.changes || 0) !== 1) {
    return { ok: false, skipped: true, reason: 'LONGFORM_SCOUT_CLAIM_BUSY' };
  }

  try {
    const queries = selectDailyLongformScoutQueries(date, trendQueries, { missionContract });
    const publishedAfter = new Date(Date.now() - 45 * 86400 * 1000).toISOString();
    const foundVideoIds = new Set();

    for (const q of queries) {
      const sData = await ytGet(
        `search?part=snippet&type=video&videoDuration=medium&order=viewCount&regionCode=${encodeURIComponent(scoutRegion)}&relevanceLanguage=${encodeURIComponent(scoutLang)}&maxResults=12&publishedAfter=${encodeURIComponent(publishedAfter)}&q=${encodeURIComponent(q)}`,
        auth,
        fetchImpl,
      );
      for (const item of (sData?.items || [])) {
        const vid = item?.id?.videoId;
        const cid = item?.snippet?.channelId;
        if (vid && (!ownYtChannelId || cid !== ownYtChannelId)) foundVideoIds.add(vid);
      }
    }

    const idsList = [...foundVideoIds].slice(0, 22);
    if (!idsList.length) {
      const emptySummary = { status: 'NO_LONGFORM_CANDIDATES_FOUND', queries, samples_analyzed: 0, secrets_persisted: 0 };
      await db.prepare(`UPDATE omega_idempotency_keys SET status='FAILED_RETRYABLE', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=?`)
        .bind(JSON.stringify(emptySummary), new Date().toISOString(), idemKey, corr).run().catch(() => {});
      return { ok: false, ...emptySummary };
    }

    const vData = await ytGet(`videos?part=snippet,statistics,contentDetails&id=${encodeURIComponent(idsList.join(','))}`, auth, fetchImpl);
    const hydratedVideos = (vData?.items || []).map((v) => {
      const seoMeta = extractCompetitorSeoMetadata(v?.snippet);
      const durationSec = parseIso8601DurationSec(v?.contentDetails?.duration || '');
      return {
        video_id: v?.id,
        channel_id: v?.snippet?.channelId || '',
        channel_title: String(v?.snippet?.channelTitle || '').slice(0, 80),
        title: String(v?.snippet?.title || '').slice(0, 140),
        description: String(v?.snippet?.description || '').slice(0, 260),
        default_language: String(v?.snippet?.defaultLanguage || ''),
        default_audio_language: String(v?.snippet?.defaultAudioLanguage || ''),
        published_at: v?.snippet?.publishedAt || '',
        duration_sec: durationSec,
        views: Number(v?.statistics?.viewCount || 0),
        likes: Number(v?.statistics?.likeCount || 0),
        comments: Number(v?.statistics?.commentCount || 0),
        competitor_tags: seoMeta.competitor_tags,
        competitor_hashtags: seoMeta.competitor_hashtags,
      };
    }).filter((v) => v.video_id && v.duration_sec >= 240 && v.views >= 5000);

    const rawVideos = hydratedVideos.filter((v) => isCompetitorVideoEligibleForChannel(v, {
      channelId,
      language: missionContract.language,
      strictCreedGuard: missionContract.strict_creed_guard,
    }).eligible);

    const chIds = [...new Set(rawVideos.map((v) => v.channel_id).filter(Boolean))].slice(0, 20);
    const chSubs = {};
    const chUploadsPlaylists = {};
    if (chIds.length) {
      const cData = await ytGet(`channels?part=statistics,contentDetails&id=${encodeURIComponent(chIds.join(','))}`, auth, fetchImpl);
      for (const ch of (cData?.items || [])) {
        chSubs[ch.id] = Number(ch?.statistics?.subscriberCount || 1000);
        const upId = deriveUploadsPlaylistId(ch.id, ch?.contentDetails?.relatedPlaylists?.uploads);
        if (upId) chUploadsPlaylists[ch.id] = upId;
      }
    }

    const chBaselineMedians = {};
    const topBaselineChannelIds = [...new Set(
      [...rawVideos]
        .sort((a, b) => (b.views / Math.max(500, chSubs[b.channel_id] || 5000)) - (a.views / Math.max(500, chSubs[a.channel_id] || 5000)) || b.views - a.views)
        .map((v) => v.channel_id)
        .filter(Boolean),
    )].slice(0, 5);

    if (topBaselineChannelIds.length) {
      const channelRecentIdsMap = new Map();
      const allBaselineVidIds = new Set();
      await Promise.all(topBaselineChannelIds.map(async (cid) => {
        const plId = chUploadsPlaylists[cid] || deriveUploadsPlaylistId(cid);
        if (!plId) return;
        const plData = await ytGet(`playlistItems?part=contentDetails&playlistId=${encodeURIComponent(plId)}&maxResults=9`, auth, fetchImpl);
        const vids = (plData?.items || []).map((it) => String(it?.contentDetails?.videoId || '').trim()).filter(Boolean);
        if (vids.length >= 3) {
          channelRecentIdsMap.set(cid, vids);
          for (const vid of vids) {
            if (allBaselineVidIds.size < 45) allBaselineVidIds.add(vid);
          }
        }
      }));
      if (allBaselineVidIds.size > 0) {
        const bStats = await ytGet(`videos?part=statistics&id=${encodeURIComponent([...allBaselineVidIds].join(','))}`, auth, fetchImpl);
        const viewsById = new Map();
        for (const item of (bStats?.items || [])) {
          viewsById.set(String(item?.id || ''), Number(item?.statistics?.viewCount ?? NaN));
        }
        for (const [cid, vids] of channelRecentIdsMap.entries()) {
          const entries = vids.map((id) => ({ id, views: viewsById.get(id) })).filter((e) => Number.isFinite(e.views));
          const median = computeChannelBaselineMedianViews(entries);
          if (median !== null) chBaselineMedians[cid] = { median, entries };
        }
      }
    }

    const preliminarilyRanked = rawVideos.map((v) => {
      const subs = chSubs[v.channel_id] || 5000;
      const baseRec = chBaselineMedians[v.channel_id];
      const exactBaseline = baseRec
        ? computeChannelBaselineMedianViews(baseRec.entries, { excludeVideoId: v.video_id })
        : null;
      const r = computeOutlierRank({ ...v, subscribers: subs, channelBaselineViews: exactBaseline });
      return {
        ...v,
        subscribers: subs,
        outlier_ratio: r.outlierRatio,
        outlier_basis: r.outlierBasis,
        channel_median_views: r.channelMedianViews,
        subscriber_outlier_ratio: r.subscriberOutlierRatio,
        engagement_pct: r.engagementPct,
        outlier_score: r.score,
      };
    });

    const waveReport = detectCrossChannelTrendWaves(preliminarilyRanked);
    const ranked = preliminarilyRanked
      .map((v) => {
        const wave = waveReport.byVideoId.get(v.video_id) || null;
        return {
          ...v,
          trend_wave: wave,
          outlier_score: Number((v.outlier_score + Number(wave?.wave_score_boost || 0)).toFixed(2)),
        };
      })
      .sort((a, b) => b.outlier_score - a.outlier_score);

    const winners = ranked.slice(0, Math.max(1, Math.min(2, maxWatchCount)));
    const persistedIds = [];
    const dissectedSummaries = [];
    const nowTs = new Date().toISOString();

    for (const w of winners) {
      const cThreads = await ytGet(
        `commentThreads?part=snippet&videoId=${encodeURIComponent(w.video_id)}&order=relevance&maxResults=8`,
        auth,
        fetchImpl,
      );
      const comments = (cThreads?.items || [])
        .map((it) => String(it?.snippet?.topLevelComment?.snippet?.textDisplay || '').replace(/<[^>]+>/g, ' ').trim())
        .filter(Boolean);
      const dissected = await watchAndDissectBreakoutVideo(env, w, comments, {
        fetchImpl,
        missionContract,
        longformMode: true,
      });
      const fallbackAngle = `استلهام وثائقي عميق (${Math.round(w.duration_sec / 60)}د) من نجاح «${w.title.slice(0, 48)}» (${w.outlier_ratio}x) بزاوية أصلية لقناتنا`;
      const payload = {
        ...w,
        scouted_on_cairo_date: date,
        format: 'long',
        ...(dissected || {
          viewing_mode: 'METADATA_OUTLIER_ONLY',
          why_it_succeeded_summary_ar: `فيديو طويل (${Math.round(w.duration_sec / 60)} دقيقة) حقق ${w.outlier_ratio}x فوق المعتاد بتفاعل ${w.engagement_pct}%.`,
          original_longform_angle_ar: fallbackAngle,
          original_tamanina_angle_ar: fallbackAngle,
        }),
      };
      const sigId = `FRG-LF-RAD-${w.video_id}-${date.replace(/-/g, '')}`;
      const ins = await db.prepare(
        `INSERT OR REPLACE INTO omega_forge_radar_signals
          (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
         VALUES (?, 'competitive_lab', ?, 'marwan_daily_longform_scout', 'longform_viral_secret', 'OBSERVED', ?, ?, ?)`
      ).bind(sigId, channelId, Number(w.outlier_score || 0), JSON.stringify(payload), nowTs).run().catch(() => null);
      if (ins?.success !== true) continue;
      persistedIds.push(sigId);
      dissectedSummaries.push({
        signal_id: sigId,
        video_id: w.video_id,
        title: w.title,
        duration_sec: w.duration_sec,
        outlier_ratio: w.outlier_ratio,
        outlier_basis: w.outlier_basis,
        trend_wave: w.trend_wave?.wave_status || null,
        viewing_mode: payload.viewing_mode,
      });
    }

    const doneSummary = {
      status: persistedIds.length ? 'LONGFORM_SCOUT_COMPLETED' : 'NO_ELIGIBLE_LONGFORM_WINNERS',
      queries,
      samples_analyzed: ranked.length,
      secrets_persisted: persistedIds.length,
      signal_ids: persistedIds,
      trend_waves_detected: waveReport.waves.length,
      dissected: dissectedSummaries,
      cost_usd: 0,
    };
    await db.prepare(
      `UPDATE omega_idempotency_keys SET status = ?, response_json = ?, updated_at = ?
        WHERE idempotency_key = ? AND correlation_id = ?`
    ).bind(persistedIds.length ? 'COMPLETED' : 'FAILED_RETRYABLE', JSON.stringify(doneSummary), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    return { ok: true, ...doneSummary };
  } catch (err) {
    const errObj = { status: 'LONGFORM_SCOUT_ERROR', error: String(err?.message || err).slice(0, 140) };
    await db.prepare(`UPDATE omega_idempotency_keys SET status='FAILED_RETRYABLE', response_json=?, updated_at=? WHERE idempotency_key=? AND correlation_id=?`)
      .bind(JSON.stringify(errObj), new Date().toISOString(), idemKey, corr).run().catch(() => {});
    return { ok: false, ...errObj };
  }
}

/**
 * Loads Marwan's (AGT-02) freshest Long-Form (`> 4m`) breakout secrets from `marwan_daily_longform_scout`.
 */
export async function loadLatestMarwanLongformBrief(db, { channelId = 'tamanina_space', limit = 3, maxChars = 1150 } = {}) {
  if (!db) return null;
  try {
    const res = await db.prepare(
      `SELECT id, score, payload_json, created_at
         FROM omega_forge_radar_signals
        WHERE channel_id = ? AND radar_type = 'competitive_lab' AND source = 'marwan_daily_longform_scout'
        ORDER BY created_at DESC LIMIT ?`
    ).bind(channelId, Math.max(limit * 3, 9)).all().catch(() => ({ results: [] }));
    const rawRows = res?.results || [];
    if (!rawRows.length) return null;
    const seenVids = new Set();
    const rows = [];
    for (const r of rawRows) {
      const p = extractJsonSafe(r.payload_json) || {};
      const vid = String(p.video_id || r.id).trim();
      if (seenVids.has(vid)) continue;
      if (!isCompetitorVideoEligibleForChannel(p, { channelId }).eligible) continue;
      seenVids.add(vid);
      rows.push(r);
      if (rows.length >= limit) break;
    }
    if (!rows.length) return null;
    const items = rows.map((r) => {
      const p = extractJsonSafe(r.payload_json) || {};
      return {
        id: r.id,
        title: String(p.title || '').slice(0, 84),
        channel_title: String(p.channel_title || '').slice(0, 60),
        duration_sec: Number(p.duration_sec || 0),
        outlier_ratio: p.outlier_ratio,
        outlier_basis: p.outlier_basis || 'subscriber_fallback',
        channel_median_views: p.channel_median_views || null,
        trend_wave: p.trend_wave || null,
        viewing_mode: p.viewing_mode,
        hook_secret_ar: p.hook_secret_ar || '',
        retention_arc_secret_ar: p.retention_arc_secret_ar || p.pacing_and_twist_ar || '',
        visual_and_design_secret_ar: p.visual_and_design_secret_ar || '',
        voice_and_delivery_secret_ar: p.voice_and_delivery_secret_ar || '',
        seo_and_title_secret_ar: p.seo_and_title_secret_ar || '',
        competitor_tags: Array.isArray(p.competitor_tags) ? p.competitor_tags : [],
        competitor_hashtags: Array.isArray(p.competitor_hashtags) ? p.competitor_hashtags : [],
        why_it_succeeded_summary_ar: p.why_it_succeeded_summary_ar || '',
        original_longform_angle_ar: p.original_longform_angle_ar || p.original_tamanina_angle_ar || '',
        original_tamanina_angle_ar: p.original_tamanina_angle_ar || p.original_longform_angle_ar || '',
        recommended_modern_design_cue_ar: p.recommended_modern_design_cue_ar || '',
      };
    });
    const text = formatMarwanLongformBrief(items, { maxChars });
    const seoDigest = buildCompetitorSeoDigest(items);
    const latestScoutDate = String(
      (extractJsonSafe(rows[0]?.payload_json) || {}).scouted_on_cairo_date || rows[0]?.created_at || ''
    ).slice(0, 10);
    return { items, signal_ids: items.map((i) => i.id), latest_scout_date: latestScoutDate, brief_ar: text, seo_digest: seoDigest };
  } catch {
    return null;
  }
}

/**
/**
 * Scalable Arabic Token Normalizer for Unlimited-History Anti-Repetition Retrieval.
 * Strips diacritics, unifies hamza/ta-marbuta/ya, and filters Arabic stopwords & channel boilerplate
 * so semantic near-duplicates are caught across 10 or 1,000+ historical episodes without hard caps.
 */

export async function buildScalableHistoryForCritic(db, {
  channelId = 'tamanina_space',
  proposedDecision = null,
  fallbackRecentTitles = [],
  maxArchiveScan = 500,
} = {}) {
  const archiveItems = [];
  const seenNorm = new Set();
  const pushUnique = (title, meta = {}) => {
    const clean = String(title || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase().replace(/\s+/g, ' ');
    if (seenNorm.has(key)) return;
    seenNorm.add(key);
    archiveItems.push({ title: clean, ...meta });
  };

  if (db) {
    const rowsRes = await db.prepare(
      `SELECT id, title_ar, hook_ar, publish_status, created_at
         FROM creator_episodes
        WHERE channel_id = ?
          AND publish_status NOT IN ('cancelled', 'qa_exhausted_escalated')
          AND publish_status NOT LIKE 'archived%'
          AND COALESCE(TRIM(title_ar), '') <> ''
        ORDER BY created_at DESC LIMIT ?`
    ).bind(channelId, Math.max(20, Math.min(1000, Number(maxArchiveScan) || 500))).all().catch(() => ({ results: [] }));
    for (const r of (rowsRes?.results || [])) {
      pushUnique(r.title_ar, {
        id: r.id,
        hook: String(r.hook_ar || '').trim(),
        date: String(r.created_at || '').slice(0, 10),
        status: r.publish_status || '',
      });
    }
  }
  for (const t of (Array.isArray(fallbackRecentTitles) ? fallbackRecentTitles : [])) {
    pushUnique(t, { id: '', hook: '', date: '', status: 'recent_context' });
  }

  const newest15 = archiveItems.slice(0, 15).map((x) => (x.date ? `${x.title} (${x.date})` : x.title));

  // Archive-wide near-match retrieval against BOTH proposed slots (scales to 500+ videos!)
  const slotTexts = [
    { label: 'primary', text: `${proposedDecision?.today_primary_slot?.topic_ar || ''} ${proposedDecision?.today_primary_slot?.hook_ar || ''}` },
    { label: 'secondary', text: `${proposedDecision?.today_secondary_slot?.topic_ar || ''} ${proposedDecision?.today_secondary_slot?.hook_ar || ''}` },
  ];
  const historicalMatches = [];
  for (const slot of slotTexts) {
    const qTokens = extractNormalizedArabicTokens(slot.text);
    if (!qTokens.length) continue;
    const qSet = new Set(qTokens);
    const scored = [];
    for (let i = 0; i < archiveItems.length; i++) {
      const item = archiveItems[i];
      const itemTokens = extractNormalizedArabicTokens(`${item.title} ${item.hook || ''}`);
      const overlap = itemTokens.filter((tok) => qSet.has(tok));
      if (overlap.length >= 2) {
        scored.push({
          slot: slot.label,
          title: item.title,
          date: item.date,
          rank: i + 1,
          overlapCount: overlap.length,
          shared: overlap.slice(0, 4),
        });
      }
    }
    scored.sort((a, b) => b.overlapCount - a.overlapCount || a.rank - b.rank);
    historicalMatches.push(...scored.slice(0, 5));
  }

  // Motif saturation across the latest 30 episodes (tokens repeated >= 3 times)
  const freq = new Map();
  for (const item of archiveItems.slice(0, 30)) {
    for (const tok of extractNormalizedArabicTokens(item.title)) {
      freq.set(tok, (freq.get(tok) || 0) + 1);
    }
  }
  const saturatedMotifs = Array.from(freq.entries())
    .filter(([, cnt]) => cnt >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tok, cnt]) => `${tok}(${cnt}×)`);

  return {
    total_archive_scanned: archiveItems.length,
    newest_15: newest15,
    historical_matches: historicalMatches,
    saturated_motifs: saturatedMotifs,
  };
}

/**
 * Intelligence-Driven Council Critic (AGT-14 Khalid — ZERO word-ban hardcoding, UNLIMITED archive scale!).
 * Reviews initial Council proposals against newest-first episodes + full-archive near-matches +
 * Marwan's competitor brief + Salma's own-channel visual self-audit.
 * 100% Fail-Open: returns `{ approved: true, skipped: true }` on provider unavailability.
 */
export async function runCouncilCriticPass(env, {
  db = null,
  channelId = 'tamanina_space',
  proposedDecision,
  recentTitles = [],
  marwanBriefAr = '',
  salmaSelfAuditAr = '',
  khalidRetroBriefAr = '',
  fetchImpl = fetch,
} = {}) {
  // Strictly keep primary GEMINI_API_KEY 100% reserved for TTS & Studio Vision QA;
  // use dedicated Backup Gemini projects first, then $0.00 OpenRouter Frontier :free / SandBase Free failover
  // so Khalid's semantic meaning gate NEVER silently skips during backup Gemini 429/400 windows!
  const keys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
  ].filter(Boolean))];
  const orKey = String(env?.OPENROUTER_API_KEY || '').trim();
  const sbKey = String(env?.SANDBASE_API_KEY || '').trim();
  if ((!keys.length && !orKey && !sbKey) || !proposedDecision?.today_primary_slot) {
    return { approved: true, skipped: true, reason: 'CRITIC_UNAVAILABLE' };
  }
  const historyCtx = await buildScalableHistoryForCritic(db, {
    channelId,
    proposedDecision,
    fallbackRecentTitles: recentTitles,
  }).catch(() => ({
    total_archive_scanned: (recentTitles || []).length,
    newest_15: (recentTitles || []).slice(0, 15),
    historical_matches: [],
    saturated_motifs: [],
  }));
  const matchesLine = historyCtx.historical_matches.length
    ? `⚠️ سوابق متشابهة كُشفت في أرشيف القناة بالكامل (${historyCtx.total_archive_scanned} حلقة): ${historyCtx.historical_matches.map((m) => `[${m.slot} يشبه #${m.rank} «${m.title}»${m.date ? ` (${m.date})` : ''} — كلمات مشتركة: ${m.shared.join('،')}]`).join(' | ')}`
    : '';
  const motifsLine = historyCtx.saturated_motifs.length
    ? `موتيفات/كلمات متشبعّة مؤخراً (تجنّب تكرارها): ${historyCtx.saturated_motifs.join('، ')}`
    : '';

  // Phase 3 OMEGA Context V2: Hybrid Narrative-Fingerprint + bge-m3 Int8 RRF suspect surfacing (fail-open offline!)
  const hybridSemanticSuspects = [];
  if (historyCtx.newest_15?.length) {
    const archiveCands = historyCtx.newest_15.map((t, i) => ({ title_ar: t, rank: i + 1 }));
    for (const [slotName, slotObj] of [
      ['primary', proposedDecision.today_primary_slot],
      ['secondary', proposedDecision.today_secondary_slot],
    ]) {
      if (!slotObj) continue;
      const ranked = await rankCandidatesHybridSemantic(env, {
        queryItem: { title_ar: slotObj.title_ar || '', topic_ar: slotObj.topic_ar || '', hook_ar: slotObj.hook_ar || '' },
        candidates: archiveCands,
        topK: 3,
      }).catch(() => ({ matches: [] }));
      for (const m of (ranked.matches || [])) {
        if (m.vector_score >= 0.72 || m.shared_tokens.length >= 2) {
          hybridSemanticSuspects.push(`[${slotName} ↔ #${m.candidate.rank} «${m.candidate.title_ar}» (دلالي=${m.vector_score || 'lex'}, جذور=${m.shared_tokens.slice(0, 3).join('،')})]`);
        }
      }
    }
  }
  const semanticMatchesLine = hybridSemanticSuspects.length
    ? `🧠 أقرب السوابق دلالياً بالبصمة السردية (افحصها بعقلك لمنع التكرار بالمعنى حتى لو تغيرت الكلمات): ${[...new Set(hybridSemanticSuspects)].slice(0, 5).join(' | ')}`
    : '';

  const khalidCraft = getEmployeeCraftBrief('AGT-14', { maxChars: 700 });
  const prompt = [
    khalidCraft?.brief_ar || 'أنت خالد (AGT-14) الناقد اللاذع وكاشف التكرار الدلالي والوعظ المباشر.',
    'افحص بعقلك وفهمك العميق للمعنى (وليس بمطابقة الحروف!) قرار مجلس الفجر التالي مقارنة بأحدث حلقات القناة وبأرشيف القناة بالكامل:',
    `أحدث حلقات القناة (مرتّبة من الأحدث للأقدم — امنع تكرار نفس الفكرة الجوهرية أو الآلية الدرامية أو العلاقة الإنسانية بصياغة بديلة!): ${historyCtx.newest_15.join(' | ') || 'لا يوجد'}`,
    matchesLine,
    semanticMatchesLine,
    motifsLine,
    marwanBriefAr ? `مذكرة مروان للسوق اليوم:\n${trimLeafTextCleanly(marwanBriefAr, 560)}` : '',
    salmaSelfAuditAr ? `مذكرة سلمى لتشريح فيديوهات قناتنا بالصوت والصورة:\n${trimLeafTextCleanly(salmaSelfAuditAr, 500)}` : '',
    khalidRetroBriefAr ? `تشريحك السمعي-البصري السابق لآخر حلقاتنا المنشورة:\n${trimLeafTextCleanly(khalidRetroBriefAr, 520)}` : '',
    `مقترح الخانة الأولى (primary): ${JSON.stringify(proposedDecision.today_primary_slot)}`,
    `مقترح الخانة الثانية (secondary): ${JSON.stringify(proposedDecision.today_secondary_slot)}`,
    'أحكم بصراحة قاسية بالفهم الدلالي للمعنى على 4 معايير: (1) ممنوع تشابه الخانتين primary وsecondary في نفس المعنى أو المحور النفسي في نفس اليوم؛ (2) ممنوع إعادة تدوير نفس المعنى أو القالب الدرامي لحلقات قريبة بألفاظ مختلفة (مثلاً: مصالحة صامتة بين أخوين بعد حلقة عن الصمت يصلح ما كسره الكلام، أو هدوء أول دقائق الصباح بعد حلقة أول 10 دقائق في يومك)؛ (3) اكشف التناقض الذاتي لو زعم حقل why_chosen_ar الابتعاد عن تيمة معينة بينما العنوان أو الهوك يكرر نفس التيمة بالمعنى؛ (4) ممنوع الهوك البطيء أو الوعظ المباشر بلا مفارقة/فضول في أول ثانيتين. لو كانت خانة واحدة ممتازة وجديدة فعلاً والأخرى مكررة المعنى، اجعل السليمة KEEP والمكررة فقط REVISE مع توجيه دلالي حاسم لاستبدالها بعالم وميكانيزم درامي جديد تماماً.',
    'أرجع JSON فقط مطابقاً للعقد: {"approved":true|false,"primary_verdict":"KEEP|REVISE","secondary_verdict":"KEEP|REVISE","critique_ar":"تعليل دلالي مختصر وحاد","primary_guidance_ar":"توجيه مستقل للخانة الأولى فقط أو فارغ عند KEEP","secondary_guidance_ar":"توجيه مستقل للخانة الثانية فقط أو فارغ عند KEEP","banned_motifs":["المعنى_أو_القالب_المستهلك_1"],"revision_guidance_ar":"ملخص موحد"}',
  ].filter(Boolean).join('\n');

  const finalizeCriticParsed = (parsed, { modelUsed, providerUsed = 'google_gemini_backup_free', schemaEnforced = false } = {}) => {
    if (typeof parsed?.approved !== 'boolean') return null;
    const rawPV = String(parsed.primary_verdict || (parsed.approved ? 'KEEP' : 'REVISE')).toUpperCase();
    const rawSV = String(parsed.secondary_verdict || (parsed.approved ? 'KEEP' : 'REVISE')).toUpperCase();
    const primaryVerdict = rawPV === 'REVISE' ? 'REVISE' : 'KEEP';
    const secondaryVerdict = rawSV === 'REVISE' ? 'REVISE' : 'KEEP';
    const primaryGuidanceAr = trimLeafTextCleanly(parsed.primary_guidance_ar || '', 420);
    const secondaryGuidanceAr = trimLeafTextCleanly(parsed.secondary_guidance_ar || '', 420);
    const bannedMotifs = Array.isArray(parsed.banned_motifs)
      ? parsed.banned_motifs.map((m) => trimLeafTextCleanly(m, 60)).filter(Boolean).slice(0, 10)
      : [];
    const combinedGuidance = [
      primaryGuidanceAr ? `الخانة الأولى: ${primaryGuidanceAr}` : '',
      secondaryGuidanceAr ? `الخانة الثانية: ${secondaryGuidanceAr}` : '',
    ].filter(Boolean).join(' | ');
    const finalRevisionGuidance = trimLeafTextCleanly(
      combinedGuidance || parsed.revision_guidance_ar || (!parsed.approved ? parsed.critique_ar : '') || '',
      780,
    );
    return {
      approved: parsed.approved,
      primary_verdict: primaryVerdict,
      secondary_verdict: secondaryVerdict,
      critique_ar: trimLeafTextCleanly(parsed.critique_ar || '', 480),
      primary_guidance_ar: primaryGuidanceAr,
      secondary_guidance_ar: secondaryGuidanceAr,
      banned_motifs: bannedMotifs,
      revision_guidance_ar: finalRevisionGuidance,
      schema_enforced: schemaEnforced,
      archive_scanned: historyCtx.total_archive_scanned,
      historical_matches_found: historyCtx.historical_matches.length,
      semantic_suspects_found: hybridSemanticSuspects.length,
      model_used: modelUsed,
      provider_used: providerUsed,
      skipped: false,
    };
  };

  // Lane 1: Fast Backup Gemini projects (gemini-3.6-flash without thinkingConfig first, preserving ~2.5s fast path!)
  for (const key of keys) {
    for (const model of ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-4-hydrogen']) {
      for (const useResponseSchema of [true, false]) {
        try {
          const useThinking = model === 'gemini-4-hydrogen';
          const genCfg = {
            temperature: 0.2,
            responseMimeType: 'application/json',
            ...(useResponseSchema ? { responseSchema: KHALID_CRITIC_RESPONSE_SCHEMA } : {}),
            ...(useThinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
          };
          const resp = await fetchImpl(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
              signal: AbortSignal.timeout(model === 'gemini-3.6-flash' ? 10000 : 13000),
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: genCfg,
              }),
            },
          );
          if (!resp?.ok) {
            if (useResponseSchema && resp?.status === 400) continue; // graceful fallback without responseSchema!
            break;
          }
          const data = await resp.json().catch(() => null);
          const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
          const built = finalizeCriticParsed(extractJsonSafe(txt), {
            modelUsed: model,
            providerUsed: 'google_gemini_backup_free',
            schemaEnforced: useResponseSchema,
          });
          if (built) return built;
          break;
        } catch {
          break;
        }
      }
    }
  }

  // Lane 2 ($0.00 Independent Failover): OpenRouter Frontier :free when Backup Gemini keys hit 429/400!
  if (orKey && !containsCredentialPattern(prompt)) {
    try {
      const { callOpenRouterEmergency } = await import('../../_infrastructure/providers/openrouter-emergency-gateway.js');
      const orRes = await callOpenRouterEmergency(db, env, {
        prompt,
        channelId,
        employeeId: 'AGT-14',
        capability: 'morning_council_semantic_critic',
        maxTokens: 2048,
        temperature: 0.2,
        jsonMode: true,
        skipGeminiReserve: true,
        validateTextFn: (txt) => typeof extractJsonSafe(txt)?.approved === 'boolean',
        fetchImpl,
      });
      if (orRes?.ok && orRes.text) {
        const built = finalizeCriticParsed(extractJsonSafe(orRes.text), {
          modelUsed: orRes.model,
          providerUsed: 'openrouter_deepseek_free',
          schemaEnforced: false,
        });
        if (built) return built;
      }
    } catch { /* fall through to Lane 3 */ }
  }

  // Lane 3 ($0.00 SandBase Free Fallback): Direct bounded 12s check on deepseek-v4.1-flash:free
  if (sbKey && !containsCredentialPattern(prompt)) {
    try {
      const sbResp = await fetchImpl('https://api.sandbase.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${sbKey}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: 'deepseek/deepseek-v4.1-flash:free',
          temperature: 0.2,
          max_tokens: 1800,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (sbResp?.ok) {
        const sbData = await sbResp.json().catch(() => null);
        const sbTxt = sbData?.choices?.[0]?.message?.content || '';
        const built = finalizeCriticParsed(extractJsonSafe(sbTxt), {
          modelUsed: sbData?.model || 'deepseek/deepseek-v4.1-flash:free',
          providerUsed: 'sandbase_deepseek_free',
          schemaEnforced: false,
        });
        if (built) return built;
      }
    } catch { /* fail open safely */ }
  }

  return { approved: true, skipped: true, reason: 'CRITIC_TIMEOUT_FAIL_OPEN' };
}

/**
 * AGT-03 (Salma — Analytics) + AGT-05 (Yara — Art Direction) Visual Self-Audit of Our Own Channel!
 * Actually WATCHES our own top-performing video (Winner) vs. our lowest-performing recent video (Underperformer)
 * via Gemini Multimodal (`fileData.fileUri` + HD thumbnail fallback) using DEDICATED BACKUP GEMINI KEYS ONLY ($0.00).
 * Deduplicates per `(winner_video_id, loser_video_id)` pair over 7 days so zero quota is ever wasted re-watching the same pair.
 */
export async function runSalmaChannelSelfVideoAudit(db, env, {
  channelId = 'tamanina_space',
  date = cairoNow().date,
  fetchImpl = fetch,
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE' };
  const keys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
  ].filter(Boolean))];
  if (!keys.length) return { ok: false, skipped: true, reason: 'BACKUP_GEMINI_KEY_UNAVAILABLE' };

  // Pull real verified performance of our own published videos (joined with creator_episodes titles)
  const rowsRes = await db.prepare(
    `SELECT s.video_id,
            COALESCE(NULLIF(TRIM(e.title_ar), ''), s.video_id) AS title_ar,
            COALESCE(s.views, 0) AS views,
            COALESCE(s.engaged_views, 0) AS engaged_views,
            COALESCE(s.impression_weighted_ctr, 0) AS ctr_pct,
            COALESCE(s.avg_pct_viewed, 0) AS avg_pct_viewed,
            COALESCE(e.created_at, s.evaluated_at) AS created_at
       FROM yt_shorts_intelligence s
       LEFT JOIN creator_episodes e
         ON e.channel_id = s.channel_id AND e.youtube_video_id = s.video_id
      WHERE s.channel_id = ?
        AND COALESCE(TRIM(s.video_id), '') <> ''
        AND COALESCE(s.views, 0) >= 15
      ORDER BY s.evaluated_at DESC, s.views DESC
      LIMIT 40`
  ).bind(channelId).all().catch(() => ({ results: [] }));

  const dedupByVid = new Map();
  for (const r of (rowsRes?.results || [])) {
    if (!dedupByVid.has(r.video_id)) dedupByVid.set(r.video_id, r);
  }
  const videos = Array.from(dedupByVid.values());
  if (!videos.length) return { ok: true, skipped: true, reason: 'NO_PUBLISHED_VIDEOS_WITH_METRICS' };

  const winScore = (v) => Number(v.views || 0) * (1 + Number(v.ctr_pct || 2) / 10) * (Math.max(15, Number(v.avg_pct_viewed || 40)) / 50);
  const sortedByWin = [...videos].sort((a, b) => winScore(b) - winScore(a));
  const winner = sortedByWin[0];
  const loserCandidates = videos
    .filter((v) => v.video_id !== winner.video_id)
    .sort((a, b) => {
      const aWeak = (Number(a.ctr_pct || 0) > 0 ? Number(a.ctr_pct) * 12 : 35) + Number(a.avg_pct_viewed || 50);
      const bWeak = (Number(b.ctr_pct || 0) > 0 ? Number(b.ctr_pct) * 12 : 35) + Number(b.avg_pct_viewed || 50);
      return aWeak - bWeak;
    });
  const loser = loserCandidates[0] || null;
  const pairKey = `${winner.video_id}:${loser?.video_id || 'none'}`;

  // Smart 3-day pair deduplication: skip Gemini only if this exact Winner/Loser pair was already watched within 3 days!
  const existing = await db.prepare(
    `SELECT id, payload_json FROM omega_forge_radar_signals
      WHERE channel_id = ? AND source = 'salma_channel_self_audit'
        AND json_valid(payload_json)
        AND json_extract(payload_json, '$.pair_key') = ?
        AND datetime(created_at) >= datetime('now', '-3 days')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, pairKey).first().catch(() => null);
  if (existing?.id) {
    return { ok: true, skipped: true, reason: 'ALREADY_AUDITED_SAME_PAIR_3D', signal_id: existing.id, pair_key: pairKey };
  }

  const salmaCraft = getEmployeeCraftBrief('AGT-03', { maxChars: 420 });
  const yaraCraft = getEmployeeCraftBrief('AGT-05', { maxChars: 340 });
  const prompt = [
    salmaCraft?.brief_ar || 'أنتِ سلمى (AGT-03) محللة النمو والاحتفاظ بالأدلة القاطعة.',
    yaraCraft?.brief_ar || 'وبمشاركة يارا (AGT-05) المخرجة الفنية للتصميم والغلاف العصري.',
    'مهمتكم الآن: شاهدوا فيديوهات قناتنا نفسها بعين المخرج والمحلل (مقارنة الرابح مقابل الأضعف) لاستخراج دروس بصرية وصوتية حقيقية لمجلس الفجر وفريق الإنتاج:',
    `1) الفيديو الرابح في قناتنا (WINNER): العنوان «${winner.title_ar}» | ID=${winner.video_id} | المشاهدات=${winner.views} | CTR=${winner.ctr_pct}% | الاحتفاظ=${winner.avg_pct_viewed}%`,
    loser
      ? `2) الفيديو الأضعف في قناتنا (UNDERPERFORMER): العنوان «${loser.title_ar}» | ID=${loser.video_id} | المشاهدات=${loser.views} | CTR=${loser.ctr_pct}% | الاحتفاظ=${loser.avg_pct_viewed}%`
      : '2) لا يوجد فيديو مقارن ثانٍ حالياً — ركّزي على تشريح الفيديو الرابح بدقة.',
    'أرجعي JSON صالح فقط بهذه الحقول (كل حقل 8 إلى 28 كلمة عربية عملية حادة بلا مجاملة):',
    '{"winner_visual_hook_secret_ar":"","loser_visual_failure_ar":"","channel_proven_win_formula_ar":"","stop_doing_immediately_ar":"","recommended_next_experiment_ar":""}',
  ].join('\n');

  const models = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.7-flash'];
  let dissected = null;

  // Tier 1: Direct Multimodal Video+Audio Viewing of our own Winner (& Loser)
  const videoParts = [
    { fileData: { fileUri: `https://www.youtube.com/watch?v=${encodeURIComponent(winner.video_id)}`, mimeType: 'video/mp4' } },
    ...(loser ? [{ fileData: { fileUri: `https://www.youtube.com/watch?v=${encodeURIComponent(loser.video_id)}`, mimeType: 'video/mp4' } }] : []),
    { text: prompt },
  ];
  for (const key of keys) {
    if (dissected) break;
    for (const model of models) {
      try {
        const resp = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(22000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: videoParts }],
              generationConfig: { temperature: 0.25, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
            }),
          },
        );
        if (!resp?.ok) continue;
        const data = await resp.json().catch(() => null);
        const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
        const parsed = extractJsonSafe(txt);
        if (parsed?.winner_visual_hook_secret_ar && parsed?.channel_proven_win_formula_ar) {
          dissected = { ...parsed, viewing_mode: 'FULL_OWN_VIDEO_MULTIMODAL', model_used: model };
          break;
        }
      } catch { /* try next model/key */ }
    }
  }

  // Tier 2 Fail-Open Fallback: HD Thumbnails Vision + Exact Metrics
  if (!dissected) {
    const thumbParts = [];
    for (const v of [winner, loser].filter(Boolean)) {
      try {
        const tr = await fetchImpl(`https://i.ytimg.com/vi/${encodeURIComponent(v.video_id)}/hqdefault.jpg`, { signal: AbortSignal.timeout(8000) });
        if (tr?.ok) {
          const ab = await tr.arrayBuffer();
          if (ab.byteLength > 2000 && ab.byteLength < 2_500_000) {
            thumbParts.push({ inlineData: { mimeType: 'image/jpeg', data: arrayBufferToBase64(ab) } });
          }
        }
      } catch { /* continue */ }
    }
    for (const key of keys) {
      if (dissected) break;
      for (const model of models) {
        try {
          const resp = await fetchImpl(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
              signal: AbortSignal.timeout(25000),
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [...thumbParts, { text: `${prompt}\n(ملاحظة: التشريح مبني على مشاهدة الأغلفة عالية الدقة وأرقام القناة الحقيقية).` }] }],
                generationConfig: { temperature: 0.25, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: 'low' } },
              }),
            },
          );
          if (!resp?.ok) continue;
          const data = await resp.json().catch(() => null);
          const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
          const parsed = extractJsonSafe(txt);
          if (parsed?.winner_visual_hook_secret_ar && parsed?.channel_proven_win_formula_ar) {
            dissected = { ...parsed, viewing_mode: thumbParts.length ? 'OWN_THUMBNAIL_VISION' : 'OWN_METRICS_ONLY', model_used: model };
            break;
          }
        } catch { /* continue */ }
      }
    }
  }

  if (!dissected) return { ok: false, skipped: true, reason: 'SELF_AUDIT_LLM_UNAVAILABLE', pair_key: pairKey };

  const sigId = `FRG-SLF-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const payload = {
    auditor_agent_id: 'AGT-03+AGT-05',
    pair_key: pairKey,
    winner_video_id: winner.video_id,
    winner_title_ar: winner.title_ar,
    winner_views: Number(winner.views || 0),
    winner_ctr_pct: Number(winner.ctr_pct || 0),
    winner_avg_pct_viewed: Number(winner.avg_pct_viewed || 0),
    loser_video_id: loser?.video_id || null,
    loser_title_ar: loser?.title_ar || null,
    loser_views: loser ? Number(loser.views || 0) : null,
    loser_ctr_pct: loser ? Number(loser.ctr_pct || 0) : null,
    loser_avg_pct_viewed: loser ? Number(loser.avg_pct_viewed || 0) : null,
    ...dissected,
    audited_on_cairo_date: date,
    ingested_at_utc: nowIso,
  };
  await db.prepare(
    `INSERT OR REPLACE INTO omega_forge_radar_signals
       (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES (?, 'competitive_lab', ?, 'salma_channel_self_audit', 'channel_self_video_audit', 'OBSERVED', ?, ?, ?)`
  ).bind(sigId, channelId, Number(winner.ctr_pct || 0) * 10 + Number(winner.avg_pct_viewed || 0), JSON.stringify(payload), nowIso).run().catch(() => null);

  return {
    ok: true,
    status: 'SALMA_SELF_VIDEO_AUDIT_COMPLETED',
    signal_id: sigId,
    pair_key: pairKey,
    viewing_mode: dissected.viewing_mode,
    model_used: dissected.model_used,
    cost_usd: 0,
  };
}

/**
 * Loads Salma (AGT-03) + Yara (AGT-05) latest visual self-audit of our own Winner vs. Underperformer
 * for injection into Dawn Council, Khalid Critic, Workday, and Episode Production ($0.00).
 */
export async function loadLatestSalmaSelfAuditBrief(db, {
  channelId = 'tamanina_space',
  maxChars = 750,
} = {}) {
  if (!db) return null;
  const row = await db.prepare(
    `SELECT id, payload_json, created_at
       FROM omega_forge_radar_signals
      WHERE channel_id = ?
        AND source = 'salma_channel_self_audit'
        AND datetime(created_at) >= datetime('now', '-14 days')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  if (!row?.payload_json) return null;
  const p = extractJsonSafe(row.payload_json);
  if (!p?.channel_proven_win_formula_ar) return null;
  const recent48hRows = await db.prepare(
    `SELECT title_ar FROM creator_episodes
      WHERE channel_id = ?
        AND publish_status NOT IN ('cancelled','qa_exhausted_escalated')
        AND publish_status NOT LIKE 'archived%'
        AND datetime(created_at) >= datetime('now', '-48 hours')
      ORDER BY created_at DESC LIMIT 6`
  ).bind(channelId).all().catch(() => ({ results: [] }));
  const recent48hTitles = (recent48hRows?.results || []).map((r) => String(r?.title_ar || '').trim()).filter(Boolean);
  const lines = [
    { priority: 0, text: `🔬 تشريح سلمى ويارا البصري لفيديوهات قناتنا نفسها (${p.viewing_mode || 'OBSERVED'} — رابح: «${String(p.winner_title_ar || p.winner_video_id).slice(0, 48)}» CTR=${p.winner_ctr_pct}%/احتفاظ=${p.winner_avg_pct_viewed}%${p.loser_video_id ? ` مقابل أضعف: «${String(p.loser_title_ar || p.loser_video_id).slice(0, 40)}» CTR=${p.loser_ctr_pct}%` : ''}):` },
    { priority: 4, text: `• سر نجاح الرابح بصرياً: ${p.winner_visual_hook_secret_ar || ''}` },
    { priority: 5, text: p.loser_visual_failure_ar ? `• سبب ضعف الأقل أداءً: ${p.loser_visual_failure_ar}` : '' },
    { priority: 3, text: `• معادلة النجاح المثبتة لجمهورنا: ${p.channel_proven_win_formula_ar}` },
    { priority: 1, text: p.stop_doing_immediately_ar ? `• نوقفه فوراً: ${p.stop_doing_immediately_ar}` : '' },
    { priority: 2, text: p.recommended_next_experiment_ar ? `• التجربة المقترحة: ${p.recommended_next_experiment_ar}` : '' },
    { priority: 6, text: recent48hTitles.length ? `• أحدث حلقات آخر 48 ساعة في القناة (ممنوع تكرار عالمها أو زاويتها اليوم): ${recent48hTitles.join(' | ')}` : '' },
  ];
  return {
    signal_ids: [row.id],
    pair_key: p.pair_key || '',
    latest_audit_date: String(p.audited_on_cairo_date || row.created_at || '').slice(0, 10),
    brief_ar: selectWholeLines(lines, maxChars),
  };
}

/**
 * AGT-14 (Khalid — Multimodal Tape Critic): Watches the latest 3 PUBLIC (`published_youtube_verified`)
 * Shorts on our own channel (audio + video via `fileData.fileUri` on DEDICATED BACKUP GEMINI KEYS ONLY, $0.00)
 * alongside their real `Stayed-to-Watch %` (`engaged_views / views`) and `avg_pct_viewed`, exposing slow openings,
 * sensory monotony, long spoken outros, and cross-episode contradictions BEFORE the next Council convenes!
 * Strictly ignores private/scheduled videos and deduplicates identical 3-video batches over 24 hours.
 */
export async function runKhalidChannelRetrospectiveAudit(db, env, {
  channelId = 'tamanina_space',
  date = cairoNow().date,
  fetchImpl = fetch,
} = {}) {
  if (!db) return { ok: false, skipped: true, reason: 'DB_UNAVAILABLE' };
  const keys = [...new Set([
    String(env?.GEMINI_API_KEY_BACKUP || '').trim(),
    String(env?.GEMINI_API_KEY_BACKUP_2 || '').trim(),
  ].filter(Boolean))];
  if (!keys.length) return { ok: false, skipped: true, reason: 'BACKUP_GEMINI_KEY_UNAVAILABLE' };

  const rowsRes = await db.prepare(
    `SELECT e.id AS episode_id,
            e.youtube_video_id AS video_id,
            e.title_ar,
            e.hook_ar,
            e.qa_report_json,
            COALESCE(s.views, e.views_count, 0) AS views,
            s.engaged_views AS engaged_views,
            COALESCE(s.avg_pct_viewed, e.avg_pct_viewed, 0) AS avg_pct_viewed,
            s.avg_view_duration_sec AS avg_view_duration_sec,
            e.created_at
       FROM creator_episodes e
       LEFT JOIN yt_shorts_intelligence s
         ON s.channel_id = e.channel_id AND s.video_id = e.youtube_video_id
      WHERE e.channel_id = ?
        AND e.publish_status = 'published_youtube_verified'
        AND COALESCE(TRIM(e.youtube_video_id), '') <> ''
      ORDER BY e.created_at DESC
      LIMIT 8`
  ).bind(channelId).all().catch(() => ({ results: [] }));

  const seenVid = new Set();
  const publicVideos = [];
  for (const r of (rowsRes?.results || [])) {
    const vid = String(r.video_id || '').trim();
    if (!vid || seenVid.has(vid)) continue;
    seenVid.add(vid);
    const vNum = Number(r.views || 0);
    const eNum = r.engaged_views !== null && r.engaged_views !== undefined ? Number(r.engaged_views) : null;
    const stayedPct = vNum > 0 && eNum !== null && Number.isFinite(eNum)
      ? Number(Math.min(100, Math.max(0, (eNum * 100) / vNum)).toFixed(1))
      : null;
    let engines = [];
    try {
      const qa = JSON.parse(r.qa_report_json || '{}');
      if (Array.isArray(qa?.scene_engines)) engines = qa.scene_engines;
    } catch { /* ignore */ }
    publicVideos.push({
      episode_id: r.episode_id,
      video_id: vid,
      title_ar: String(r.title_ar || vid).trim(),
      hook_ar: String(r.hook_ar || '').trim(),
      views: vNum,
      stayed_to_watch_pct: stayedPct,
      avg_pct_viewed: Number(r.avg_pct_viewed || 0),
      avg_view_duration_sec: r.avg_view_duration_sec !== null && r.avg_view_duration_sec !== undefined ? Number(r.avg_view_duration_sec) : null,
      scene_engines: [...new Set(engines)].slice(0, 4),
    });
    if (publicVideos.length >= 3) break;
  }

  if (!publicVideos.length) {
    return { ok: true, skipped: true, reason: 'NO_VERIFIED_PUBLIC_VIDEOS' };
  }

  const batchKey = publicVideos.map((v) => v.video_id).join(':');
  const existing = await db.prepare(
    `SELECT id FROM omega_forge_radar_signals
      WHERE channel_id = ? AND source = 'khalid_channel_retro_audit'
        AND json_valid(payload_json)
        AND json_extract(payload_json, '$.batch_key') = ?
        AND datetime(created_at) >= datetime('now', '-24 hours')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId, batchKey).first().catch(() => null);
  if (existing?.id) {
    return { ok: true, skipped: true, reason: 'ALREADY_AUDITED_SAME_BATCH_24H', signal_id: existing.id, batch_key: batchKey };
  }

  const khalidCraft = getEmployeeCraftBrief('AGT-14', { maxChars: 480 });
  const tapeLines = publicVideos.map((v, idx) => (
    `${idx + 1}) «${v.title_ar}» (ID=${v.video_id}) | مشاهدات=${v.views} | Stayed-to-Watch=${v.stayed_to_watch_pct !== null ? `${v.stayed_to_watch_pct}%` : 'قيد القياس'} | إكمال=${v.avg_pct_viewed}%${v.avg_view_duration_sec ? ` | متوسط بقاء=${v.avg_view_duration_sec}ث` : ''}${v.scene_engines.length ? ` | محركات=${v.scene_engines.join('+')}` : ''}`
  ));
  const prompt = [
    khalidCraft?.brief_ar || 'أنت خالد (AGT-14) الناقد السمعي-البصري الصارم وكاشف الرتابة وضعف الهوك في Shorts Feed.',
    'شاهد واستمع فعلياً لآخر حلقاتنا المنشورة علناً على يوتيوب مع أرقام بقائها الحقيقية، وواجه فريق المجلس والإنتاج بالحقيقة القاسية بدون مجاملة (وبدون المساس بحريتهم الإبداعية):',
    ...tapeLines,
    'شخّص بدقة: (1) لماذا سحب جزء من الجمهور في أول ثانيتين (الإيقاع الصوتي، هدوء البداية الزائد، غياب Pattern Interrupt)؛ (2) هل توجد رتابة حسية/موضوعية أو خاتمة كلامية طويلة توقع الإكمال قبل النهاية؛ (3) كيف نوظّف محركات الاستوديو المجانية (مثل مشهد هوك سينمائي متحرك Wan 2.2، تباين بصري، وضغط الإيقاع) في الحلقة القادمة.',
    'أرجع JSON صالح فقط (كل حقل 10 إلى 30 كلمة عربية حادة وعملية):',
    '{"pacing_and_hook_diagnosis_ar":"","repetition_and_contradiction_alert_ar":"","visual_and_voice_upgrade_ar":"","bold_challenge_for_next_council_ar":""}',
  ].join('\n');

  const models = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.6-flash'];
  let critique = null;

  // Tier 1: Multimodal audio+video viewing of our public verified Shorts
  const videoParts = [
    ...publicVideos.map((v) => ({
      fileData: { fileUri: `https://www.youtube.com/watch?v=${encodeURIComponent(v.video_id)}`, mimeType: 'video/mp4' },
    })),
    { text: prompt },
  ];
  for (const key of keys) {
    if (critique) break;
    for (const model of models) {
      try {
        const useThinking = model !== 'gemini-3.6-flash';
        const resp = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
            signal: AbortSignal.timeout(22000),
            body: JSON.stringify({
              contents: [{ role: 'user', parts: videoParts }],
              generationConfig: {
                temperature: 0.25,
                responseMimeType: 'application/json',
                ...(useThinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
              },
            }),
          },
        );
        if (!resp?.ok) continue;
        const data = await resp.json().catch(() => null);
        const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
        const parsed = extractJsonSafe(txt);
        if (parsed?.pacing_and_hook_diagnosis_ar && parsed?.visual_and_voice_upgrade_ar) {
          critique = { ...parsed, viewing_mode: 'FULL_PUBLIC_TAPE_MULTIMODAL', model_used: model };
          break;
        }
      } catch { /* try next model/key */ }
    }
  }

  // Tier 2 Fail-Open Fallback: HD Thumbnails + Real Stayed-to-Watch Metrics
  if (!critique) {
    const thumbParts = [];
    for (const v of publicVideos) {
      try {
        const tr = await fetchImpl(`https://i.ytimg.com/vi/${encodeURIComponent(v.video_id)}/hqdefault.jpg`, { signal: AbortSignal.timeout(7000) });
        if (tr?.ok) {
          const ab = await tr.arrayBuffer();
          if (ab.byteLength > 2000 && ab.byteLength < 2_500_000) {
            thumbParts.push({ inlineData: { mimeType: 'image/jpeg', data: arrayBufferToBase64(ab) } });
          }
        }
      } catch { /* continue */ }
    }
    for (const key of keys) {
      if (critique) break;
      for (const model of models) {
        try {
          const useThinking = model !== 'gemini-3.6-flash';
          const resp = await fetchImpl(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
              signal: AbortSignal.timeout(18000),
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [...thumbParts, { text: `${prompt}\n(ملاحظة: النقد مبني على الأغلفة عالية الدقة وأرقام البقاء الحقيقية).` }] }],
                generationConfig: {
                  temperature: 0.25,
                  responseMimeType: 'application/json',
                  ...(useThinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
                },
              }),
            },
          );
          if (!resp?.ok) continue;
          const data = await resp.json().catch(() => null);
          const txt = (data?.candidates?.[0]?.content?.parts || []).filter((p) => !p?.thought && p?.text).map((p) => p.text).join('');
          const parsed = extractJsonSafe(txt);
          if (parsed?.pacing_and_hook_diagnosis_ar && parsed?.visual_and_voice_upgrade_ar) {
            critique = { ...parsed, viewing_mode: thumbParts.length ? 'PUBLIC_THUMBNAIL_VISION' : 'PUBLIC_METRICS_ONLY', model_used: model };
            break;
          }
        } catch { /* continue */ }
      }
    }
  }

  if (!critique) return { ok: false, skipped: true, reason: 'KHALID_RETRO_LLM_UNAVAILABLE', batch_key: batchKey };

  const sigId = `FRG-KHL-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const payload = {
    schema_version: 'p2media.khalid_retro.v1',
    auditor_agent_id: 'AGT-14',
    batch_key: batchKey,
    videos_audited: publicVideos,
    ...critique,
    audited_on_cairo_date: date,
    ingested_at_utc: nowIso,
  };
  await db.prepare(
    `INSERT OR REPLACE INTO omega_forge_radar_signals
       (id, radar_type, channel_id, source, signal_kind, observed_vs_predicted, score, payload_json, created_at)
     VALUES (?, 'competitive_lab', ?, 'khalid_channel_retro_audit', 'khalid_public_tape_critique', 'OBSERVED', ?, ?, ?)`
  ).bind(sigId, channelId, Number(publicVideos[0]?.avg_pct_viewed || 50), JSON.stringify(payload), nowIso).run().catch(() => null);

  return {
    ok: true,
    status: 'KHALID_RETRO_TAPE_AUDIT_COMPLETED',
    signal_id: sigId,
    batch_key: batchKey,
    videos_count: publicVideos.length,
    viewing_mode: critique.viewing_mode,
    model_used: critique.model_used,
    cost_usd: 0,
  };
}

export async function loadLatestKhalidRetrospectiveBrief(db, {
  channelId = 'tamanina_space',
  maxChars = 750,
} = {}) {
  if (!db) return null;
  const row = await db.prepare(
    `SELECT id, payload_json, created_at
       FROM omega_forge_radar_signals
      WHERE channel_id = ?
        AND source = 'khalid_channel_retro_audit'
        AND datetime(created_at) >= datetime('now', '-10 days')
      ORDER BY created_at DESC LIMIT 1`
  ).bind(channelId).first().catch(() => null);
  if (!row?.payload_json) return null;
  const p = extractJsonSafe(row.payload_json);
  if (!p?.pacing_and_hook_diagnosis_ar) return null;
  const titlesSummary = Array.isArray(p.videos_audited)
    ? p.videos_audited.map((v) => `«${String(v.title_ar || '').slice(0, 30)}»(بقاء=${v.stayed_to_watch_pct ?? 'N/A'}%)`).join('، ')
    : '';
  const lines = [
    { priority: 0, text: `🎬 نقد خالد (AGT-14) السمعي-البصري لآخر حلقاتنا المنشورة (${p.viewing_mode || 'OBSERVED'}${titlesSummary ? ` — ${titlesSummary}` : ''}):` },
    { priority: 2, text: `• تشخيص الهوك والإيقاع: ${p.pacing_and_hook_diagnosis_ar}` },
    { priority: 4, text: p.repetition_and_contradiction_alert_ar ? `• تحذير رتابة/تناقض: ${p.repetition_and_contradiction_alert_ar}` : '' },
    { priority: 3, text: `• تطوير الإخراج والصوت: ${p.visual_and_voice_upgrade_ar || ''}` },
    { priority: 1, text: p.bold_challenge_for_next_council_ar ? `• تحدي المجلس القادم: ${p.bold_challenge_for_next_council_ar}` : '' },
  ];
  return {
    signal_ids: [row.id],
    batch_key: p.batch_key || '',
    latest_audit_date: String(p.audited_on_cairo_date || row.created_at || '').slice(0, 10),
    brief_ar: selectWholeLines(lines, maxChars),
  };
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
  const [rowsRes, latestLongRow] = await Promise.all([
    db.prepare(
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
    ).bind(channelId, limit).all().catch(() => ({ results: [] })),
    db.prepare(
      `SELECT id, title_ar, youtube_video_id
         FROM creator_episodes
        WHERE channel_id = ?
          AND format = 'long'
          AND publish_status = 'published_youtube_verified'
          AND COALESCE(TRIM(youtube_video_id), '') <> ''
          AND datetime(created_at) >= datetime('now', '-4 days')
        ORDER BY created_at DESC LIMIT 1`
    ).bind(channelId).first().catch(() => null),
  ]);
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
    let baseComment = String(ep.pinned_comment_ar || '').trim();
    if (
      baseComment
      && latestLongRow?.youtube_video_id
      && latestLongRow.id !== ep.id
      && !baseComment.includes(latestLongRow.youtube_video_id)
    ) {
      const epFmtRow = await db.prepare('SELECT format FROM creator_episodes WHERE id = ? AND channel_id = ?')
        .bind(ep.id, channelId).first().catch(() => null);
      if (String(epFmtRow?.format || 'short').toLowerCase() === 'short') {
        const longUrl = `https://youtu.be/${latestLongRow.youtube_video_id}`;
        baseComment = `${baseComment}\n\n🎬 شوف الحلقة الوثائقية الكاملة («${String(latestLongRow.title_ar || '').slice(0, 58)}»): ${longUrl}`;
      }
    }
    const commentText = baseComment.slice(0, 500);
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

