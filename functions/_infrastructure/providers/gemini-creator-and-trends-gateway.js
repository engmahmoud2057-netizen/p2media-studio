/**
 * P2Media Clean Architecture — Gemini Creator LLM & Live Arabic Trends/SEO Gateway (Infrastructure)
 * ==================================================================================================
 */

import { outbound as fetch } from "../../_studio-transport.js";
import { inferenceDeadline, inferenceSignal } from "../../_omega-inference-window.js";
import {
  APPROVED_GEMINI_CASCADE,
  isApprovedProductionCognitiveModel,
  isCognitivePolicyEnforced,
  selectAdaptiveReasoningDepth,
} from "../../_omega-cognitive-policy.js";
import {
  TASK_HELPER_PODS,
  formatHelperPodBrief,
  cairoNow,
  uid,
  detectCrossChannelContamination,
  extractJsonSafe,
  resolveYouTubeOAuthCredentials,
} from "../../_domain/media/creator-core-policies.js";
import { resolveChannelGeminiApiKeyAsync, resolveYouTubeOAuthCredentialsAsync } from "../d1/creator-core-repository.js";
import {
  extractCompetitorSeoMetadata,
  extractNormalizedArabicTokens,
  filterTopicalCompetitorHashtags,
  filterTopicalCompetitorTags,
  isCompetitorVideoEligibleForChannel,
} from "../../_domain/analytics/competitor-scout-policies.js";

export const GEMINI_MODELS = [...APPROVED_GEMINI_CASCADE];
export const CREATIVE_WRITER_MODELS = [...APPROVED_GEMINI_CASCADE];
export const PAID_TIER_FLAGSHIP_MODELS = ['gemini-4-carbon', 'gemini-4-neon'];
export const GROQ_MODELS = ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b'];

export async function callGeminiCreator(env, prompt, { maxTokens = null, temperature = 0.45, jsonMode = false, thinkingLevel = 'adaptive', preferredModels = null, strictHydrogen = false, strictNeon = false, fastInteractive = false, forbidGroq = false, channelId = '', geminiOnly = false, onAttempt = null, fetchImpl = null, onFailure = null, employeeId = 'AGT-01', capability = 'creator_core_reasoning', db = null, checkpointOnDualFailure = true, orderName = '', deadline: explicitDeadline = null } = {}) {
  const deadline = Number.isSafeInteger(explicitDeadline) && explicitDeadline > Date.now()
    ? explicitDeadline
    : inferenceDeadline();
  const policyEnforced = isCognitivePolicyEnforced(env);
  const isProduction = String(env?.P2MEDIA_RUNTIME_ENV || '').trim().toLowerCase() === 'production';
  const resolvedThinking = (thinkingLevel && thinkingLevel !== 'adaptive')
    ? String(thinkingLevel).trim().toLowerCase()
    : (policyEnforced || String(env?.P2MEDIA_COGNITIVE_REASONING_DEPTH || '').trim().toLowerCase() === 'adaptive' || thinkingLevel === 'adaptive')
      ? selectAdaptiveReasoningDepth({ capability, prompt, explicitThinkingLevel: null })
      : 'low';
  const preferGroqDirect = !isProduction && !policyEnforced && Array.isArray(preferredModels) && preferredModels.length === 1 && String(preferredModels[0] || '').startsWith('groq:');
  const dualModeActive = String(env?.P2MEDIA_DUAL_INTELLIGENCE_MODE || '').trim().toLowerCase() === 'active';
  if (dualModeActive && !geminiOnly && !strictHydrogen && !strictNeon && !preferGroqDirect) {
    const { executeDualReasoning } = await import("../../_omega-dual-intelligence.js");
    const dual = await executeDualReasoning(db || env?.DB || null, env, {
      prompt,
      channelId,
      employeeId,
      capability,
      maxTokens,
      temperature,
      jsonMode,
      thinkingLevel: resolvedThinking,
      preferredGeminiModels: preferredModels,
      fetchImpl,
      checkpointOnDualFailure,
      orderName,
    }).catch(() => null);
    if (dual?.ok && dual?.text) {
      return {
        text: dual.text,
        model: dual.model,
        provider: dual.provider,
        provider_response: dual.provider_response,
        dual_trace_id: dual.trace_id,
        failover_triggered: Boolean(dual.failover_triggered),
        gemini_skipped_cooldown: Boolean(dual.gemini_skipped_cooldown),
        neon_used: dual.model === 'gemini-4-neon',
        gemini4_used: String(dual.model || '').startsWith('gemini-4'),
        hydrogen_used: dual.model === 'gemini-4-hydrogen',
      };
    }
    onFailure?.({ error_code: dual?.status || 'DUAL_TRANSPORT_UNKNOWN',
      uncertain: !dual || dual.deepseek_failure?.reconcile_before_retry === true ||
        /UNCERTAIN|UNKNOWN|SETTLEMENT|RECONCILIATION|UNVERIFIED/.test(dual.status || '') });
    return null;
  }
  const apiKey = await resolveChannelGeminiApiKeyAsync(env, channelId);
  if (!apiKey && (forbidGroq || !env?.GROQ_API_KEY) && !env?.OPENROUTER_API_KEY) {
    if (geminiOnly) onFailure?.({ status: null, quota_exhausted: false, error_code: 'GEMINI_API_KEY_MISSING' });
    return null;
  }
  const rawModelList = strictNeon
    ? ['gemini-4-neon']
    : strictHydrogen
      ? ['gemini-4-hydrogen']
      : (Array.isArray(preferredModels) && preferredModels.length
          ? preferredModels
          : GEMINI_MODELS);
  const baseModelList = policyEnforced && !strictNeon && !strictHydrogen
    ? (() => {
        const approved = rawModelList.filter((m) => isApprovedProductionCognitiveModel(m));
        return approved.length ? approved : [...APPROVED_GEMINI_CASCADE];
      })()
    : rawModelList;
  const modelList = (!policyEnforced && !geminiOnly && !strictNeon && !strictHydrogen && String(env?.GEMINI_PAID_TIER || '').trim().toLowerCase() === 'true')
    ? [...PAID_TIER_FLAGSHIP_MODELS, ...baseModelList.filter((m) => !PAID_TIER_FLAGSHIP_MODELS.includes(m))]
    : (geminiOnly ? baseModelList.slice(0, Array.isArray(preferredModels) && preferredModels.length > 1 ? Math.min(3, preferredModels.length) : 1) : baseModelList);
  const fetchFn = typeof fetchImpl === 'function' ? fetchImpl : fetch;
  let lastFailure = null;
  for (let mIdx = 0; apiKey && !preferGroqDirect && mIdx < modelList.length; mIdx++) {
    const model = modelList[mIdx];
    const isLastModel = mIdx === modelList.length - 1;
    const isGemini4 = model.startsWith('gemini-4');
    // Keep 1 fail-fast attempt on Hydrogen unless strictHydrogen=true so we NEVER waste the 20 RPD Free-Tier quota!
    const maxAttempts = (!geminiOnly && strictHydrogen && model === 'gemini-4-hydrogen') ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        onAttempt?.(model);
        if (isGemini4) {
          // Official Gemini 4 (Hydrogen / Neon / Carbon) Interactions API (POST /v1beta/interactions)
          const effLevel = fastInteractive
            ? 'low'
            : ((model === 'gemini-4-hydrogen' || model === 'gemini-4-neon')
                ? (thinkingLevel || 'medium')
                : (thinkingLevel === 'medium' ? 'low' : (thinkingLevel || 'low')));
          const intBody = {
            model,
            input: prompt,
            store: false,
            generation_config: {
              temperature,
              ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_output_tokens: maxTokens } : {}),
              thinking_level: effLevel,
            },
          };
          const resp = await fetchFn('https://generativelanguage.googleapis.com/v1beta/interactions', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': apiKey,
              'Api-Revision': '2026-05-20',
            },
            signal: inferenceSignal(deadline),
            body: JSON.stringify(intBody),
          });
          if ([429, 503, 504].includes(resp.status)) {
            const errBody = await resp.text().catch(() => '');
            lastFailure = {
              status: resp.status,
              quota_exhausted: resp.status === 429,
              error_code: `GEMINI_HTTP_${resp.status}`,
              model,
              retry_after: resp.headers.get('retry-after'),
              detail: errBody.slice(0, 240),
            };
            if (lastFailure.retry_after) { onFailure?.(lastFailure); return null; }
            if (resp.status === 429 && /limit:\s*0|free_tier|not available|billing|quota/i.test(errBody)) {
              break;
            }
            if (attempt < maxAttempts - 1) {
              await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
              continue;
            }
          }
          if (!resp.ok) {
            if (!lastFailure || lastFailure.model !== model) {
              lastFailure = { status: resp.status, quota_exhausted: resp.status === 429, error_code: `GEMINI_HTTP_${resp.status}`, model };
            }
            break;
          }
          const data = await resp.json();
          const stepTexts = [];
          for (const st of (data?.steps || [])) {
            if (st?.type === 'model_output') {
              for (const blk of (st?.content || [])) {
                if (blk?.type === 'text' && blk?.text) stepTexts.push(blk.text);
              }
            }
          }
          if (!stepTexts.length && Array.isArray(data?.outputs)) {
            for (const o of data.outputs) {
              if (o?.text) stepTexts.push(o.text);
            }
          }
          const text = stepTexts.join('\n').trim();
          if (text) return { text, model, provider_response: {
            model: data.modelVersion || (typeof data.model === 'string' ? data.model : null),
            response_id: data.responseId || data.id || resp.headers.get('x-request-id'),
            usage: data.usageMetadata || data.usage || null,
          }, neon_used: model === 'gemini-4-neon', gemini4_used: true, hydrogen_used: model === 'gemini-4-hydrogen' };
          break;
        }

        const isThinkingModel = !model.includes('lite');
        const effLevel = ['low', 'medium', 'high'].includes(resolvedThinking) ? resolvedThinking : 'medium';
        // Omit maxOutputTokens unless caller explicitly passed a bounded cap so models run freely up to their natural provider ceiling.
        const gcfg = {
          temperature,
          ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { maxOutputTokens: maxTokens } : {}),
        };
        if (jsonMode) gcfg.responseMimeType = 'application/json';
        if (isThinkingModel && !model.startsWith('gemini-2.5')) {
          gcfg.thinkingConfig = { thinkingLevel: effLevel };
        }
        const resp = await fetchFn(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
            signal: inferenceSignal(deadline),
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: gcfg }),
          }
        );
        if ([429, 503, 504].includes(resp.status)) {
          const errBody = await resp.text().catch(() => '');
          lastFailure = {
            status: resp.status,
            quota_exhausted: resp.status === 429,
            error_code: `GEMINI_HTTP_${resp.status}`,
            model,
            retry_after: resp.headers.get('retry-after'),
            detail: errBody.slice(0, 240),
          };
          // If another qualified Flash model is available on transient 503/504, try it before giving up;
          // only short-circuit immediately on 429 with explicit Retry-After or on the last model.
          if (lastFailure.retry_after && (resp.status === 429 || isLastModel)) {
            onFailure?.(lastFailure);
            return null;
          }
          if (attempt < maxAttempts - 1 && !(resp.status === 429 && /limit|quota/i.test(errBody))) {
            await new Promise((r) => setTimeout(r, 2500));
            continue;
          }
          break;
        }
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          lastFailure = { status: resp.status, quota_exhausted: false, error_code: `GEMINI_HTTP_${resp.status}`, model, detail: errBody.slice(0, 200) };
          break;
        }
        const data = await resp.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const finishReason = data?.candidates?.[0]?.finishReason || null;
        const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join('\n').trim();
        if (text) return {
          text,
          model,
          finish_reason: finishReason,
          provider_max_tokens_reached: finishReason === 'MAX_TOKENS',
          provider_response: {
            provider: 'google_gemini',
            model: data.modelVersion || null,
            response_id: data.responseId || resp.headers.get('x-request-id'),
            finish_reason: finishReason,
            ...(finishReason === 'MAX_TOKENS' ? { truncation_code: 'PROVIDER_MAX_TOKENS_REACHED' } : {}),
            usage: data.usageMetadata || null,
          },
          neon_used: false, gemini4_used: false, hydrogen_used: false,
        };
        lastFailure = {
          status: resp.status,
          quota_exhausted: false,
          finish_reason: finishReason,
          error_code: finishReason === 'MAX_TOKENS' ? 'PROVIDER_MAX_TOKENS_REACHED' : 'GEMINI_EMPTY_NON_THOUGHT_RESPONSE',
          model,
          detail: JSON.stringify({ finishReason, usage: data?.usageMetadata || null }).slice(0, 220),
        };
        break;
      } catch (err) {
        lastFailure = { status: null, quota_exhausted: false, error_code: 'GEMINI_NETWORK_OR_TIMEOUT', model, detail: String(err?.message || err).slice(0, 180) };
        onFailure?.(lastFailure);
        return null; // No HTTP rejection. The provider may already have consumed the request.
      }
    }
  }

  if (geminiOnly || isProduction || policyEnforced) {
    onFailure?.(lastFailure || { status: null, quota_exhausted: false, error_code: 'GEMINI_ALL_MODELS_FAILED' });
    return null;
  }

  // Multi-Provider Resilience Fallback (skipped when forbidGroq=true so Egyptian scripts stay strictly on Gemini!)
  // 1) Groq Free Tier (1,000 RPD free, no card required — llama-3.3-70b-versatile first, then openai/gpt-oss-120b)
  const groqKey = env?.GROQ_API_KEY;
  if (groqKey && !strictHydrogen && !strictNeon && !forbidGroq) {
    for (const gModel of GROQ_MODELS) {
      try {
        const gBody = {
          model: gModel,
          messages: [{ role: 'user', content: prompt }],
          temperature,
          ...(gModel.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
          ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_tokens: maxTokens } : {}),
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        };
        const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${groqKey}` },
          signal: inferenceSignal(deadline),
          body: JSON.stringify(gBody),
        });
        if (resp.ok) {
          const data = await resp.json();
          const rawText = String(data?.choices?.[0]?.message?.content || '').trim();
          const text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          if (text) return { text, model: `groq:${gModel}`, neon_used: false, gemini4_used: false, hydrogen_used: false };
        }
      } catch (_) { return null; }
    }
  }

  // 2) OpenRouter :free fallback (when configured)
  const orKey = env?.OPENROUTER_API_KEY;
  if (orKey && !strictHydrogen && !strictNeon) {
    try {
      const oBody = {
        model: 'meta-llama/llama-3.3-70b-instruct:free',
        messages: [{ role: 'user', content: prompt }],
        temperature,
        ...(Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { max_tokens: maxTokens } : {}),
      };
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${orKey}`,
          'HTTP-Referer': 'https://p2media-studio.pages.dev',
          'X-Title': 'P2Media Studio',
        },
        signal: inferenceSignal(deadline),
        body: JSON.stringify(oBody),
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (text) return { text, model: 'openrouter:llama-3.3-70b:free', neon_used: false, gemini4_used: false, hydrogen_used: false };
      }
    } catch (_) {}
  }

  return null;
}


export const NON_COMEDY_NEWS_RE = /(?:سي إن إن|الجزيرة|العربية نت|سكاي نيوز|بي بي سي|حرب|قصف|قتلى|انتحار|اغتيال|مجزرة|غزة|إسرائيل|سياسة|برلمان|وزير|cnn|bbc|al\s*jazeera)/i;

export async function fetchLiveArabicTrends(env = null, { channelId = 'zozo_crew', youtubeOnly = false } = {}) {
  const trends = [];
  const youtubeTrendingEg = [];
  const sourcesStatus = { google_trends_eg: 'pending', youtube_trending_eg: 'skipped_no_oauth' };

  const tasks = youtubeOnly ? [] : [
    // 1. Google Trends Egypt RSS (100% Egypt — up to 10 live breaking Egyptian searches)
    (async () => {
      try {
        const r = await fetch('https://trends.google.com/trending/rss?geo=EG', {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; P2Media-TrendRadar/1.0)' },
          signal: AbortSignal.timeout(6000), redirect: 'manual',
        });
        if (!r.ok || r.redirected) {
          sourcesStatus.google_trends_eg = `http_${r.status}`;
          return;
        }
        const xml = await r.text();
        const matches = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?<\/title>/gi)];
        for (const m of matches.slice(0, 12)) {
          const title = String(m[1] || '').trim();
          if (title && title.length >= 2) {
            trends.push({
              geo: 'EG',
              country_ar: 'مصر',
              source: 'google_trends_eg',
              comedy_safe: !NON_COMEDY_NEWS_RE.test(title),
              topic: title,
            });
          }
        }
        sourcesStatus.google_trends_eg = `ok_${trends.length}`;
      } catch (e) {
        sourcesStatus.google_trends_eg = `err:${String(e).slice(0, 40)}`;
      }
    })(),
  ];

  // 2. YouTube Egypt Most Popular / Trending Videos LIVE via permanent OAuth token (`youtube.readonly`)!
  const { clientId: cid, clientSecret: csec, refreshToken: rtok } = resolveYouTubeOAuthCredentials(env,channelId);
  if (cid && csec && rtok) {
    tasks.push((async () => {
      try {
        const tokResp = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          signal: AbortSignal.timeout(7000), redirect: 'manual',
          body: new URLSearchParams({
            client_id: cid,
            client_secret: csec,
            refresh_token: rtok,
            grant_type: 'refresh_token',
          }).toString(),
        });
        if (!tokResp.ok || tokResp.redirected) {
          sourcesStatus.youtube_trending_eg = `oauth_http_${tokResp.status}`;
          return;
        }
        const tokJson = await tokResp.json();
        const accessToken = String(tokJson?.access_token || '').trim();
        if (!accessToken) {
          sourcesStatus.youtube_trending_eg = 'missing_access_token';
          return;
        }
        const ytUrl = 'https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=EG&maxResults=8';
        const yr = await fetch(ytUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(7000), redirect: 'manual',
        });
        if (!yr.ok || yr.redirected) {
          sourcesStatus.youtube_trending_eg = `yt_http_${yr.status}`;
          return;
        }
        const yj = await yr.json();
        for (const v of (yj?.items || [])) {
          const title = String(v?.snippet?.title || '').trim();
          if (!title) continue;
          const count = v?.statistics?.viewCount;
          const measured = typeof count === 'string' && /^\d+$/.test(count) && Number.isSafeInteger(Number(count))
            ? Number(count) : null;
          const views = measured ?? 0;
          const item = {
            video_id: String(v.id || ''),
            title: title.slice(0, 90),
            channel: String(v?.snippet?.channelTitle || '').slice(0, 40),
            views,
            verified_public_view_count: measured,
            comedy_safe: !NON_COMEDY_NEWS_RE.test(title),
          };
          youtubeTrendingEg.push(item);
        }
        sourcesStatus.youtube_trending_eg = `ok_${youtubeTrendingEg.length}`;
      } catch (e) {
        sourcesStatus.youtube_trending_eg = `err:${String(e).slice(0, 40)}`;
      }
    })());
  }

  await Promise.all(tasks);
  const safeGoogleEg = trends.filter((t) => t.comedy_safe);
  const safeYtEg = youtubeTrendingEg.filter((v) => v.comedy_safe);

  return {
    agent: 'AGT-02 مروان (100% Egypt Live Trend Radar — Google Trends EG + YouTube Trending EG)',
    region: 'EG',
    count: trends.length + youtubeTrendingEg.length,
    google_trends_count: trends.length,
    youtube_trending_count: youtubeTrendingEg.length,
    trends: (safeGoogleEg.length ? safeGoogleEg : trends).slice(0, 10),
    all_google_trends_eg: trends.slice(0, 10),
    youtube_trending_eg: (safeYtEg.length ? safeYtEg : youtubeTrendingEg).slice(0, 8),
    sources_status: sourcesStatus,
    fetched_at: cairoNow().iso,
  };
}

// AGT-08 (آدم): Live YouTube Egypt Autocomplete + Topic-Matched Competitor SEO + AI-Decided Tags/Hashtags (ZERO hardcoded spam!)
export async function researchLiveTagsAndHashtags(env, {
  topicAr,
  titleAr = '',
  directingStyleAr = '',
  channel,
  dialect = 'egyptian',
  format = 'short',
  skipAiSeo = false,
  db = null,
  enableOAuthCompetitorMining = false,
}) {
  const isZozo = channel?.id === 'zozo_crew';
  const isP2Tech = channel?.id === 'p2tech_yt';
  const rawName = typeof channel?.name === 'string' ? channel.name.trim() : '';
  const rawNiche = typeof channel?.niche_ar === 'string' ? channel.niche_ar.trim() : '';
  // Never dump long descriptive channel bios/mission paragraphs into YouTube tags (they get chopped mid-word at 40 chars!).
  // Only include concise <=32-char, <=4-word niche phrases as tag anchors.
  const conciseNiche = (rawNiche && rawNiche.length <= 32 && rawNiche.split(/\s+/).length <= 4) ? rawNiche : '';
  const channelTerms = [rawName.slice(0, 40), conciseNiche].filter(Boolean);
  const focusPhrase = String(titleAr || topicAr || '').replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ').trim();
  const seedQueries = isZozo
    ? [
        'قطط مضحكة مصري',
        'دبلجة قطط مضحكة',
        format === 'long' ? 'بودكاست قطط مضحك' : 'قطط بتتكلم مصري',
        focusPhrase.split(/\s+/).slice(0, 3).join(' '),
      ]
    : [
        focusPhrase.split(/\s+/).slice(0, 3).join(' '),
        ...(isP2Tech ? ['الذكاء الاصطناعي للمشاريع', 'زيادة مبيعات المتاجر'] : channelTerms),
      ];

  const liveSuggestions = new Set();
  await Promise.all(seedQueries.filter(Boolean).slice(0, 4).map(async (q) => {
    try {
      const u = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=ar&gl=EG&q=${encodeURIComponent(q)}`;
      const r = await fetch(u, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'ar-EG,ar;q=0.9',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const arr = await r.json().catch(() => null);
        if (Array.isArray(arr) && Array.isArray(arr[1])) {
          for (const item of arr[1].slice(0, 6)) {
            if (typeof item === 'string' && item.trim().length >= 3) liveSuggestions.add(item.trim());
          }
        }
      }
    } catch (_) {}
  }));

  // Live YouTube Data API v3 viral competitor tags & topical hashtags mining:
  // Supports BOTH `YOUTUBE_API_KEY` AND (when `enableOAuthCompetitorMining && db`) channel YouTube OAuth
  // with 24h D1 caching in `omega_idempotency_keys` (max 101 units ONCE per topic/day, 0 units on retries!).
  const competitorTags = new Set();
  const rawCompetitorHashtags = [];
  const competitorChannelTitles = [];
  const outlierVideos = [];
  const resolvedChannelId = String(channel?.id || 'tamanina_space').trim() || 'tamanina_space';
  const cleanTopicPhrase = String(topicAr || titleAr || '').replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const searchQ = (cleanTopicPhrase.split(/\s+/).slice(0, 5).join(' ') || String(seedQueries[0] || '').trim()).trim();
  const searchTopicTokens = new Set(extractNormalizedArabicTokens(searchQ));
  const normalizedCacheSlug = searchQ
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const cacheKey = (db && normalizedCacheSlug)
    ? `seo-topic-comp:v2:${resolvedChannelId}:${format}:${cairoNow().date}:${normalizedCacheSlug}`
    : '';
  let servedFromCache = false;
  if (cacheKey && enableOAuthCompetitorMining) {
    try {
      const cached = await db.prepare(
        `SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key = ? AND status = 'COMPLETED' LIMIT 1`
      ).bind(cacheKey).first().catch(() => null);
      const parsed = extractJsonSafe(cached?.response_json);
      if (parsed && (Array.isArray(parsed.competitor_tags) || Array.isArray(parsed.competitor_hashtags))) {
        servedFromCache = true;
        for (const t of (parsed.competitor_tags || [])) competitorTags.add(String(t));
        rawCompetitorHashtags.push(...(parsed.competitor_hashtags || []));
        if (Array.isArray(parsed.channel_titles)) competitorChannelTitles.push(...parsed.channel_titles);
        if (Array.isArray(parsed.outlier_videos)) outlierVideos.push(...parsed.outlier_videos);
      }
    } catch (_) {}
  }

  if (!servedFromCache && searchQ) {
    let ytAuth = null;
    const ytApiKey = String(env?.YOUTUBE_API_KEY || env?.GOOGLE_YOUTUBE_API_KEY || '').trim();
    if (ytApiKey) {
      ytAuth = { apiKey: ytApiKey, headers: {} };
    } else if (enableOAuthCompetitorMining) {
      try {
        const creds = await resolveYouTubeOAuthCredentialsAsync(
          db && !env?.DB ? { ...env, DB: db } : env,
          resolvedChannelId,
        );
        if (creds?.clientId && creds?.clientSecret && creds?.refreshToken) {
          const tokRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            signal: AbortSignal.timeout(4500),
            body: new URLSearchParams({
              client_id: creds.clientId,
              client_secret: creds.clientSecret,
              refresh_token: creds.refreshToken,
              grant_type: 'refresh_token',
            }).toString(),
          });
          const tokData = tokRes?.ok ? await tokRes.json().catch(() => null) : null;
          if (tokData?.access_token) {
            ytAuth = { apiKey: '', headers: { Authorization: `Bearer ${tokData.access_token}` } };
          }
        }
      } catch (_) {}
    }

    if (ytAuth) {
      try {
        const durParam = format === 'long' ? '&videoDuration=medium' : (format === 'short' ? '&videoDuration=short' : '');
        const keySuffix = ytAuth.apiKey ? `&key=${encodeURIComponent(ytAuth.apiKey)}` : '';
        const sUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=relevance&relevanceLanguage=ar${durParam}&maxResults=6&q=${encodeURIComponent(searchQ)}${keySuffix}`;
        const sr = await fetch(sUrl, { headers: ytAuth.headers, signal: AbortSignal.timeout(6000) });
        if (sr.ok) {
          const sd = await sr.json();
          const ids = (sd.items || []).map((i) => i?.id?.videoId).filter(Boolean);
          if (ids.length) {
            const vUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.join(',')}${keySuffix}`;
            const vr = await fetch(vUrl, { headers: ytAuth.headers, signal: AbortSignal.timeout(6000) });
            if (vr.ok) {
              const vd = await vr.json();
              for (const v of vd.items || []) {
                const candidateCheck = isCompetitorVideoEligibleForChannel({
                  title: v.snippet?.title || '',
                  channel_title: v.snippet?.channelTitle || '',
                  description: v.snippet?.description || '',
                  default_language: v.snippet?.defaultLanguage || '',
                  default_audio_language: v.snippet?.defaultAudioLanguage || '',
                }, { channelId: resolvedChannelId });
                if (!candidateCheck.eligible) continue;
                // Topic-coherence shield: prevent off-topic viral news/politics clips (e.g. Trump news)
                // from entering channel SEO tags/hashtags when YouTube broad-matches a generic word.
                if (searchTopicTokens.size >= 2) {
                  const vidText = `${v.snippet?.title || ''} ${v.snippet?.description || ''}`;
                  const vidTokens = new Set(extractNormalizedArabicTokens(vidText));
                  const overlap = [...searchTopicTokens].filter((tok) => vidTokens.has(tok)).length;
                  const minRequired = searchTopicTokens.size >= 3 ? 2 : 1;
                  if (overlap < minRequired) continue;
                }
                const chTitle = String(v.snippet?.channelTitle || '').trim();
                if (chTitle) competitorChannelTitles.push(chTitle);
                outlierVideos.push({
                  id: v.id,
                  title: v.snippet?.title || '',
                  channel_title: chTitle,
                  views: Number(v.statistics?.viewCount || 0),
                  likes: Number(v.statistics?.likeCount || 0),
                });
                const meta = extractCompetitorSeoMetadata(v.snippet || {});
                for (const t of meta.competitor_tags.slice(0, 8)) competitorTags.add(String(t));
                rawCompetitorHashtags.push(...meta.competitor_hashtags);
              }
            }
          }
          if (cacheKey && enableOAuthCompetitorMining && db) {
            const cachePayload = {
              query: searchQ,
              competitor_tags: Array.from(competitorTags).slice(0, 12),
              competitor_hashtags: rawCompetitorHashtags.slice(0, 12),
              channel_titles: competitorChannelTitles.slice(0, 6),
              outlier_videos: outlierVideos.slice(0, 4),
            };
            const tsNow = new Date().toISOString();
            await db.prepare(
              `INSERT INTO omega_idempotency_keys
                 (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
               VALUES (?, 'seo_topic_competitor_cache', ?, ?, 'COMPLETED', ?, ?, ?)
               ON CONFLICT(idempotency_key) DO UPDATE SET
                 status = 'COMPLETED', response_json = excluded.response_json, updated_at = excluded.updated_at`
            ).bind(cacheKey, resolvedChannelId, uid('SEO-CMP'), JSON.stringify(cachePayload), tsNow, tsNow).run().catch(() => {});
          }
        }
      } catch (_) {}
    }
  }
  const competitorHashtags = filterTopicalCompetitorHashtags(rawCompetitorHashtags, {
    channelTitles: competitorChannelTitles,
    ownChannelName: channel?.name || '',
  });
  const filteredCompetitorTags = filterTopicalCompetitorTags(Array.from(competitorTags), {
    channelTitles: competitorChannelTitles,
    ownChannelName: channel?.name || '',
  });

  // Fallback baseline ONLY if Gemini API is offline or skipAiSeo=true
  let mergedTags = Array.from(new Set([
    ...(isZozo
      ? ['عائلة زوزو', 'قطط مصرية', 'دبلجة قطط مضحكة', 'زوزو وسمبو وبندق وتوتة', format === 'long' ? 'بودكاست القطط' : 'قطط مضحكة شورتس']
      : isP2Tech ? ['P2Tech', 'الذكاء الاصطناعي في مصر', 'زيادة المبيعات'] : channelTerms),
    ...(focusPhrase && focusPhrase.length <= 90 ? [focusPhrase] : []),
    ...Array.from(liveSuggestions).slice(0, 8),
    ...filteredCompetitorTags.slice(0, 5),
  ])).slice(0, 14);

  const scopedHashtags = [...new Set(channelTerms.map((v) => v.replace(/[^\p{L}\p{N}_ ]/gu, '')
    .trim().replace(/ +/g, '_').slice(0, 35)).filter(Boolean).map((v) => `#${v}`))];
  let youtubeHashtags = isZozo
    ? (format === 'short' ? ['#shorts', '#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_قطط'] : ['#عائلة_زوزو', '#بودكاست_القطط', '#قطط_مصرية', '#كوميديا_مصرية'])
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#الذكاء_الاصطناعي'] : scopedHashtags;
  let tiktokHashtags = isZozo
    ? ['#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_مضحكة', '#كوميديا_مصرية', '#قطط_بتتكلم']
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#تسويق_رقمي', '#ذكاء_اصطناعي'] : scopedHashtags;
  let fbReelsHashtags = isZozo
    ? ['#عائلة_زوزو', '#قطط_مصرية', '#دبلجة_مضحكة', '#كوميديا_مصرية']
    : isP2Tech ? ['#P2Tech', '#مشاريع_مصر', '#أتمتة_المبيعات'] : scopedHashtags;
  const source = liveSuggestions.size ? 'live_autocomplete' : competitorTags.size ? 'competitor_metadata' : 'deterministic_channel_fallback';
  let seoRationaleAr = source === 'deterministic_channel_fallback'
    ? 'وسوم أساسية من القناة والموضوع. لم تتوفر اقتراحات بحث أو وسوم منافسين.'
    : 'وسوم أساسية للقناة والموضوع مع اقتراحات البحث أو وسوم المنافسين المتاحة.';
  let seoAgentModel = source;

  let helperNotesAr = [];
  // Agent-Decided Dynamic SEO (AGT-08 آدم + 3 Specialist Hydrogen Helpers: داليا + عمر + نيرة!)
  if (!skipAiSeo && env?.GEMINI_API_KEY) {
    const seoPrompt = `أنت «آدم» (AGT-08 خبير SEO وتاجات وهاشتاجات يوتيوب وتيك توك) لقناة «${channel?.name || 'عائلة زوزو'}» (${channel?.handle || '@ZozoAndCrew'}).
${formatHelperPodBrief('seo_packaging')}

مهمتكم المشتركة اختيار أفضل التاجات والهاشتاجات **خصيصاً لهذه الحلقة بالذات** بناءً على موضوعها وأسلوب إخراجها وبحث الجمهور المصري الحقيقي (بدون قوالب مكررة وبدون هاشتاجات عشوائية زي #اكسبلور!).

بيانات الحلقة:
- العنوان/الموضوع: ${titleAr || topicAr}
- أسلوب الإخراج: ${directingStyleAr || 'إخراج حر'}
- النوع: ${format} | الجمهور: كبار 25-44 سنة في مصر والعالم العربي (عامية مصرية 100%)
- اقتراحات بحث يوتيوب الحية الآن في مصر: ${Array.from(liveSuggestions).slice(0, 10).join(' | ') || 'لم تُجمع اقتراحات بحث حية'}
- تاجات منافسين متصدرين: ${Array.from(competitorTags).slice(0, 8).join(' | ') || 'غير متاح'}
- هاشتاجات موضوعية لمنافسين متصدرين (للاستلهام الموضوعي فقط — ممنوع نسخ أسماء قنوات منافسة): ${competitorHashtags.slice(0, 6).join(' ') || 'غير متاح'}

قواعد SEO صارمة:
1. youtube_tags: من 10 إلى 14 تاج عربي دقيق يجمع بين بحث يوتيوب الحي + موضوع الحلقة + أسماء القطط (زوزو، سمبو، بندق، توتة) + أسلوب الإخراج (مثلاً بودكاست/تحقيق/مطبخ) بدون حشو مخالف لـ YPP.
2. youtube_hashtags: 3 إلى 4 هاشتاجات مركزة جداً فقط (تبدأ بـ # بدون مسافات، استعمل _): منها #عائلة_زوزو + هاشتاجات خاصة بموضوع وأسلوب الحلقة دي${format === 'short' ? ' + #shorts' : ''}.
3. tiktok_hashtags: 4 إلى 6 هاشتاجات مستهدفة للجمهور المصري الكبار والقطط الكوميدية وموضوع الحلقة (ممنوع #اكسبلور أو #fyp العشوائية!).
4. facebook_reels_hashtags: 3 إلى 5 هاشتاجات مصرية مناسبة لفيسبوك ريلز.

أرجع JSON صالح فقط:
{
  "youtube_tags": ["..."],
  "youtube_hashtags": ["#..."],
  "tiktok_hashtags": ["#..."],
  "facebook_reels_hashtags": ["#..."],
  "helper_pod_notes": ["داليا: ...", "عمر: ...", "نيرة: ..."],
  "seo_rationale_ar": "ليه آدم وفريقه الـ 3 اختاروا التاجات والهاشتاجات دي تحديداً للحلقة دي"
}`;
    const g = await callGeminiCreator(env, seoPrompt, { temperature: 0.45, jsonMode: true, thinkingLevel: 'adaptive', employeeId: 'AGT-08', capability: 'seo_metadata_reasoning', channelId: channel?.id || '' });
    const p = extractJsonSafe(g?.text);
    const normHash = (arr, max) => Array.from(new Set(
      (Array.isArray(arr) ? arr : [])
        .map((x) => String(x || '').trim().replace(/\s+/g, '_'))
        .map((x) => (x.startsWith('#') ? x : `#${x}`))
        .filter((x) => x.length >= 3 && x.length <= 36 && !/^#(اكسبلور|explore|fyp|viral|for_?you)$/i.test(x))
    )).slice(0, max);

    if (p) {
      if (Array.isArray(p.youtube_tags) && p.youtube_tags.length >= 6) {
        mergedTags = Array.from(new Set(p.youtube_tags.map((t) => String(t || '').trim()).filter((t) => t.length >= 2))).slice(0, 14);
      }
      const ytH = normHash(p.youtube_hashtags, 4);
      if (ytH.length >= 3) youtubeHashtags = ytH;
      const tkH = normHash(p.tiktok_hashtags, 6);
      if (tkH.length >= 4) tiktokHashtags = tkH;
      const fbH = normHash(p.facebook_reels_hashtags, 5);
      if (fbH.length >= 3) fbReelsHashtags = fbH;
      if (p.seo_rationale_ar) seoRationaleAr = String(p.seo_rationale_ar).trim();
      if (Array.isArray(p.helper_pod_notes)) helperNotesAr = p.helper_pod_notes.slice(0, 3);
      seoAgentModel = g?.model || 'provider_model_unreported';
    }
  }

  return {
    agent: `AGT-08 آدم (${seoAgentModel})`,
    seo_evidence_source: source,
    helper_pod: TASK_HELPER_PODS.seo_packaging.map((h) => `${h.name_ar} (${h.id})`),
    helper_pod_notes: helperNotesAr,
    live_autocomplete_count: liveSuggestions.size,
    live_autocomplete_samples: Array.from(liveSuggestions).slice(0, 10),
    competitor_videos_scanned: outlierVideos.length,
    competitor_tags: filteredCompetitorTags,
    competitor_hashtags: competitorHashtags,
    competitor_channel_titles: competitorChannelTitles.slice(0, 6),
    competitor_cache_hit: servedFromCache,
    top_competitors: outlierVideos.slice(0, 4),
    youtube_tags: mergedTags,
    youtube_tags_chars: mergedTags.reduce((acc, t, i) => acc + String(t).length + (i > 0 ? 1 : 0) + (/\s/.test(String(t)) ? 2 : 0), 0),
    youtube_hashtags: youtubeHashtags,
    tiktok_hashtags: tiktokHashtags,
    facebook_reels_hashtags: fbReelsHashtags,
    seo_rationale_ar: seoRationaleAr,
  };
}

