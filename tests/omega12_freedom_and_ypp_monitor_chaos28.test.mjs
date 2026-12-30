import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isCompetitorVideoEligibleForChannel,
} from '../functions/_domain/analytics/competitor-scout-policies.js';
import {
  normalizeEpisodePalette,
  buildCompetitorAcousticMenu,
  buildUnifiedVisualVoiceContractDirective,
} from '../functions/_domain/media/episode-pure-policies.js';
import {
  runYppMonetizationAudit,
  evaluateYppEligibilityRadar,
  evaluatePostRenderYppOriginality,
} from '../functions/_domain/media/creator-core-policies.js';
import {
  YOUTUBE_OAUTH_SCOPES,
  YOUTUBE_MONETARY_SCOPE,
  buildYouTubeConnectUrl,
} from '../functions/api/oauth/youtube/start.js';
import { onRequestPost as visionQaPost } from '../functions/api/vision-qa.js';

test('Chaos #28.1: Competitor eligibility blocks Hindi/Ramayana leaks on Arabic tamanina_space while keeping English channels free', () => {
  const hindiLeak = isCompetitorVideoEligibleForChannel({
    title: 'Ramayana Battle AI Short #shorts',
    channel_title: 'Ai Bhaox',
    description: 'epic animation',
  }, { channelId: 'tamanina_space' });
  assert.equal(hindiLeak.eligible, false);

  const validArabic = isCompetitorVideoEligibleForChannel({
    title: 'قصة قصيرة عن الصبر والرضا في الشارع المصري #shorts',
    channel_title: 'حكايات هادئة',
  }, { channelId: 'tamanina_space' });
  assert.equal(validArabic.eligible, true);

  const validEnglish = isCompetitorVideoEligibleForChannel({
    title: 'Why Time Slows Down Near a Black Hole #shorts',
    channel_title: 'Physics Visualized',
  }, { channelId: 'physics_en', language: 'en' });
  assert.equal(validEnglish.eligible, true);
});

test('Chaos #28.2: Unified visual/voice contract normalizes array & object palettes and builds selectable competitor acoustic menu', () => {
  const fromArr = normalizeEpisodePalette(['#1F3A5F', '#D4A373', '#F5E6C8', '#2E8B57']);
  assert.deepEqual(fromArr, { bg: '#1F3A5F', accent: '#D4A373', text: '#F5E6C8' });

  const fromObj = normalizeEpisodePalette({ bg: '#0B1622', accent: '#E6C27A', text: '#FFFFFF' });
  assert.deepEqual(fromObj, { bg: '#0B1622', accent: '#E6C27A', text: '#FFFFFF' });

  const menu = buildCompetitorAcousticMenu({
    items: [{
      id: 'FRG-CMP-1',
      outlier_ratio: 42.5,
      voice_and_delivery_secret_ar: 'يبدأ بصمت نصف ثانية ثم همس دافئ متباطئ عند الجملة الأخيرة',
    }],
  }, 'احتفاظ أعلى عند إيقاع صوتي هادئ');
  assert.match(menu, /FRG-CMP-1/);
  assert.match(menu, /همس دافئ/);

  const contract = buildUnifiedVisualVoiceContractDirective({
    marwanBrief: { items: [{ id: 'FRG-CMP-1', outlier_ratio: 42.5, voice_and_delivery_secret_ar: 'نبرة هادئة بوقفة قصيرة' }] },
    recentStyleRows: [],
  });
  assert.match(contract.directive_ar, /\{\{BG_IMAGE\}\}/);
  assert.match(contract.directive_ar, /graphic_only/);
  assert.match(contract.directive_ar, /modern_parallax_canvas/);
  assert.equal(contract.has_acoustic_menu, true);
});

test('Chaos #28.3: YouTube OAuth keeps default 4 verified scopes untouched (zero consent block) and exposes opt-in include_monetary', async () => {
  assert.equal(YOUTUBE_OAUTH_SCOPES.includes(YOUTUBE_MONETARY_SCOPE), false);
  const env = { YOUTUBE_CLIENT_ID: 'cid-test', YOUTUBE_CLIENT_SECRET: 'sec-test' };

  const defaultBuilt = await buildYouTubeConnectUrl(env, 'https://p2media-studio.pages.dev/api/oauth/youtube/start?channel_id=tamanina_space', {
    channelId: 'tamanina_space',
  });
  assert.equal(defaultBuilt.include_monetary, false);
  assert.equal(defaultBuilt.auth_url.includes('yt-analytics-monetary.readonly'), false);

  const monetaryBuilt = await buildYouTubeConnectUrl(env, 'https://p2media-studio.pages.dev/api/oauth/youtube/start?channel_id=tamanina_space&include_monetary=1', {
    channelId: 'tamanina_space',
    includeMonetary: true,
  });
  assert.equal(monetaryBuilt.include_monetary, true);
  assert.equal(monetaryBuilt.auth_url.includes('yt-analytics-monetary.readonly'), true);
});

test('Chaos #28.4: Two-stage YPP eligibility radar, post-render originality audit, and backward-compatible pre-render audit', () => {
  const radar = evaluateYppEligibilityRadar({
    subscribers: 61,
    watchHours365d: 142.5,
    shortsViews90d: 48200,
    subsGained28d: 28,
    watchHours28d: 68.2,
    views28d: 16884,
  });
  assert.equal(radar.subscribers_progress_pct, 6.1);
  assert.equal(radar.subs_per_day_28d, 1);
  assert.equal(radar.eta_days_to_1000_subs, 939);
  assert.equal(radar.full_ypp_ad_revenue_eligible, false);
  assert.match(radar.summary_ar, /61\/1000/);

  const postBad = evaluatePostRenderYppOriginality({
    renderMeta: {
      cinema_vision_self_repair: {
        passed: false,
        defects: ['off_topic_visual_mismatch'],
        technical_checks: { thumbnail_luminance_stddev: 9.5 },
      },
    },
    qaReport: { verdict: 'NEEDS_POLISH' },
  });
  assert.equal(postBad.risk_level, 'HIGH');
  assert.ok(postBad.post_render_ypp_score <= 50);

  const preRepetitive = runYppMonetizationAudit({
    channel: { id: 'tamanina_space', audience_mode: 'NOT_MADE_FOR_KIDS', country_code: 'EG', ypp_status: 'growing_to_1000' },
    episode: {
      title_ar: 'حلقة اختبار أصيلة',
      hook_ar: 'سؤال حقيقي يوقفك في ثانيتين',
      description_ar: 'وصف قصير دافئ',
      format: 'short',
      seo: { youtube_hashtags: ['#مساحة_طمأنينة', '#shorts'], youtube_tags_chars: 120 },
      script: {
        production_engine: 'engine_d_hybrid',
        thumbnail_style: 'modern_minimal_clean',
        palette: { bg: '#1F3A5F' },
        scenes: [
          { voiceover: 'مشهد 1', stock_query_en: 'q1' },
          { voiceover: 'مشهد 2', stock_query_en: 'q2' },
          { voiceover: 'مشهد 3', stock_query_en: 'q3' },
        ],
      },
    },
    recentVisualFingerprints: [
      'engine_d_hybrid|modern_minimal_clean|#1f3a5f',
      'engine_d_hybrid|modern_minimal_clean|#1f3a5f',
    ],
  });
  assert.equal(preRepetitive.score, 90);
  assert.ok(preRepetitive.checks.some((c) => c.code === 'YPP_VISUAL_VARIETY_ADVISORY' && c.passed === false));
});

test('Chaos #28.5: /api/vision-qa starts with fast Flash cascade, rotates key after 2x 503s, and skips text-only DeepSeek directly to Workers AI', async () => {
  const origFetch = globalThis.fetch;
  const calledModels = [];
  const calledKeys = [];
  let sandbaseCalled = false;
  let workersAiCalled = false;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('api.sandbase.ai')) {
      sandbaseCalled = true;
      return new Response('text-only model', { status: 400 });
    }
    const m = u.match(/models\/([^:]+):generateContent/);
    if (m) calledModels.push(m[1]);
    calledKeys.push(init?.headers?.['x-goog-api-key'] || '');
    return new Response('overloaded', { status: 503 });
  };

  try {
    const req = new Request('https://p2media-studio.pages.dev/api/vision-qa', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-bridge' },
      body: JSON.stringify({
        mode: 'modern_graphic_art_review',
        channel_id: 'tamanina_space',
        episode_id: 'EP-CHAOS-28',
        contact_sheet_base64: Buffer.alloc(1200, 0x41).toString('base64'),
      }),
    });
    const resp = await visionQaPost({
      request: req,
      env: {
        STUDIO_BRIDGE_KEY: 'test-bridge',
        GEMINI_API_KEY: 'KEY_A',
        GEMINI_API_KEY_BACKUP: 'KEY_B',
        SANDBASE_API_KEY: 'sb-key-present-but-no-vision-model',
        AI: {
          async run() {
            workersAiCalled = true;
            return {
              response: JSON.stringify({
                art_score: 89,
                passed: true,
                needs_art_upgrade: false,
                severity: 'none',
                critique_ar: 'تصميم واضح ومتزن.',
                viral_ctr_verdict_ar: 'جذاب',
                panel_issues: [],
                art_upgrade_overrides: {},
              }),
            };
          },
        },
      },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.provider, 'workers_ai_vision');
    assert.equal(calledModels[0], 'gemini-3.8-flash', 'Fast Flash model MUST run before slower gemini-4-hydrogen');
    assert.ok(calledKeys.includes('KEY_A') && calledKeys.includes('KEY_B'), 'Must rotate to second Gemini key after 2 transient 503s');
    assert.equal(sandbaseCalled, false, 'Must NOT waste time sending images to text-only DeepSeek without SANDBASE_VISION_MODEL');
    assert.equal(workersAiCalled, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});
