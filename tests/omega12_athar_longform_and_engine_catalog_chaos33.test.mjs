import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

import {
  CANONICAL_STUDIO_ENGINE_CATALOG,
  listAvailableStudioEngines,
} from '../functions/_domain/media/studio-engine-catalog.js';
import { buildUnifiedVisualVoiceContractDirective } from '../functions/_domain/media/episode-pure-policies.js';
import { resolveChannelLongformPolicy } from '../functions/_domain/channel/mission-contract-policies.js';
import {
  releaseDailyLongformEpisode,
  checkDailyShortsCompletedGate,
  runMiniLongformCouncil,
} from '../functions/_application/media/release-longform-episode-use-case.js';
import {
  runDailyLongformCompetitorScout,
  loadLatestMarwanLongformBrief,
  parseIso8601DurationSec,
} from '../functions/_omega-competitor-scout.js';
import {
  adjudicateMiniLongformCouncilSelection,
} from '../functions/_domain/media/longform-council-policy.js';
import { maybeDispatchLateStudioRender } from '../functions/_application/institution/heartbeat-and-lifecycle-recovery-use-cases.js';
import { clipLongEpisodeToShorts } from '../functions/_application/media/remediation-and-analytics-use-cases.js';
import { postJanaFirstCommentsForPublicEpisodes } from '../functions/_application/analytics/competitor-scout-use-cases.js';
import { cairoNow } from '../functions/_creator-core.js';

function makeMemoryD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        async first() { return sql.prepare(query).get(...args) || null; },
        async all() { return { results: sql.prepare(query).all(...args) }; },
        async run() {
          const info = sql.prepare(query).run(...args);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      });
      return { ...wrap(), bind: (...args) => wrap(args) };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { sql, DB };
}

test('Chaos #33.1: Studio Engine Catalog stays in 1:1 parity with Python registry.py and dynamically exposes newly added $0.00 engines to employees', () => {
  const pyRegistrySrc = fs.readFileSync(path.resolve('studio/engines/registry.py'), 'utf8');
  for (const eng of CANONICAL_STUDIO_ENGINE_CATALOG) {
    assert.ok(
      pyRegistrySrc.includes(`"${eng.engine_id}"`),
      `JS catalog engine "${eng.engine_id}" MUST be registered in studio/engines/registry.py`,
    );
    assert.equal(eng.cost_usd, 0);
  }

  // Simulate adding a brand-new engine dynamically on a channel without editing prompt files
  const customBible = {
    registered_engines: [
      {
        engine_id: 'interactive_physics_diagram',
        title_ar: 'محرك محاكاة الفيزياء البصرية',
        kind: 'procedural_html',
        cost_usd: 0,
        supports_tamanina: true,
        supported_formats: ['short', 'long'],
        best_for_ar: 'تفكر علمي وكوني مذهل',
        scene_params_hint_ar: 'فعّله بـ "custom_engine_id": "interactive_physics_diagram"',
      },
      {
        engine_id: 'paid_forbidden_engine',
        title_ar: 'محرك مدفوع',
        cost_usd: 5,
      },
    ],
  };

  const available = listAvailableStudioEngines({
    channelId: 'tamanina_space',
    format: 'short',
    channelBible: customBible,
  });
  const ids = available.map((e) => e.engine_id);
  assert.ok(ids.includes('athar_cinema'), 'Built-in athar_cinema must be freely available in Shorts');
  assert.ok(ids.includes('modern_parallax_canvas'));
  assert.ok(ids.includes('interactive_physics_diagram'), 'Newly registered $0.00 engine must be auto-discovered');
  assert.ok(!ids.includes('paid_forbidden_engine'), 'Paid engines (cost_usd > 0) must be strictly rejected');

  const contract = buildUnifiedVisualVoiceContractDirective({
    channelId: 'tamanina_space',
    format: 'short',
    channelBible: customBible,
  });
  assert.ok(contract.directive_ar.includes('athar_cinema'));
  assert.ok(contract.directive_ar.includes('force_ratio'), 'Catalog must expose Omni V3 force_ratio primitive');
  assert.ok(contract.directive_ar.includes('map_duel'), 'Catalog must expose Omni V3 map_duel primitive');
  assert.ok(contract.directive_ar.includes('crescent|shield|drop'), 'Catalog must expose Omni V3 dynamic symbols');
  assert.ok(contract.directive_ar.includes('rain|descent'), 'Catalog must expose Omni V3 weather/light shaders');
  assert.ok(contract.directive_ar.includes('interactive_physics_diagram'));
});

test('Chaos #33.2: Zero-Regression Isolation — Daily Long-Form policy is opt-in and performs 0 LLM calls when disabled', async () => {
  const defaultPol = resolveChannelLongformPolicy('tamanina_space', {});
  assert.equal(defaultPol.enabled, false);

  const { sql, DB } = makeMemoryD1();
  try {
    const { ensureCreatorTables } = await import('../functions/_creator-core.js');
    await ensureCreatorTables(DB);
    sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`).run();
    let fetchCalled = 0;
    const res = await releaseDailyLongformEpisode(
      { DB, P2MEDIA_RUNTIME_ENV: 'production' },
      {
        channelId: 'tamanina_space',
        fetchImpl: async () => { fetchCalled += 1; return new Response('{}'); },
      },
    );
    assert.equal(res.ok, true);
    assert.equal(res.skipped, true);
    assert.equal(res.status, 'LONGFORM_DISABLED_FOR_CHANNEL');
    assert.equal(fetchCalled, 0);
  } finally {
    sql.close();
  }
});

test('Chaos #33.3: End-to-End 6-Chapter 5–10m Long-Form Release (`longform_daily`) + Promo Short & Jana Cross-Link Funnel', async () => {
  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  const sha = 'a'.repeat(40);
  const {
    DEEPSEEK_SANDBASE_FREE_MODEL_ID: sbModel,
    DEEPSEEK_SANDBASE_MODELS_URL: sbModelsUrl,
    DEEPSEEK_SANDBASE_CHAT_URL: sbChatUrl,
  } = await import('../functions/_omega-dual-intelligence.js');

  const makeChapterText = (n) =>
    Array.from({ length: 92 }, (_, i) => `فصل${n}_كلمة${i + 1}`).join(' ') + ' في مسار الرحلة والتأمل الهادئ.';

  const origFetch = globalThis.fetch;
  let sbCalls = 0;
  const postedYouTubeComments = [];

  const mockFetch = async (url, init) => {
    const u = String(url);
    if (u === sbModelsUrl) return Response.json({ data: [{ id: sbModel, context_length: 1048576 }] });
    if (u === `${sbModelsUrl}/${sbModel}`) {
      return Response.json({ id: sbModel, name: sbModel, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    }
    if (u.includes('/v1/account/history')) {
      return Response.json({ items: [{ id: new URL(u).searchParams.get('request_id'), model: sbModel, status: 'completed', user_cost: 0 }] });
    }
    if (u.includes('suggestqueries.google.com')) return Response.json(['الهجرة النبوية', ['الهجرة النبوية غار ثور']]);
    if (u.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'yt-test-token' });
    if (u.includes('youtube/v3/commentThreads')) {
      postedYouTubeComments.push(JSON.parse(init.body));
      return Response.json({ id: `cmt-${postedYouTubeComments.length}` });
    }
    if (u === sbChatUrl) {
      sbCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      if (prompt.includes('revision_items مصفوفة') || prompt.includes('راجعي JSON الحلقة الحالية فقط')) {
        return Response.json({
          id: `sb-lf-rev-${sbCalls}`,
          model: sbModel,
          choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'وثائقي رصين وموثق شرعياً وتاريخياً.' }) } }],
          usage: { prompt_tokens: 200, completion_tokens: 60, total_tokens: 260, cost: 0, cost_usd: 0 },
        });
      }
      if (prompt.includes('المجلس المصغّر للتخطيط الوثائقي')) {
        return Response.json({
          id: `sb-lf-pitch-${sbCalls}`,
          model: sbModel,
          choices: [{
            message: {
              content: JSON.stringify({
                pitches: [
                  {
                    title_ar: 'لماذا بدأت رحلة الشمال… بخطوةٍ نحو الجنوب؟',
                    topic_ar: 'التخطيط النبوي في خط سير الهجرة من مكة جنوباً إلى غار ثور ثم طريق الساحل',
                    hook_ar: 'لو كانت وجهتك شمال مكة… لماذا تسير ثلاث ليالٍ في الاتجاه المعاكس؟',
                    why_longform_not_stretched_short_ar: 'رحلة جغرافية وتخطيطية من 6 محطات على خريطة الحجاز تكشف فقه الأخذ بالأسباب.',
                    chapter_outline_ar: ['مكة قبل الرحلة', 'خداع البوصلة جنوباً', 'غار ثور ثلاث ليالٍ', 'طريق الساحل المجهول', 'مطاردة سراقة', 'دخول قباء والمدينة'],
                    visual_angle_ar: 'خريطة تضاريس 3D تفاعلية عبر محرك أثَر مع مسار ذهبي متحرك',
                    recommended_engine: 'engine_athar_cinema',
                    inspired_by_longform_signal: 'أصلية 100%',
                    estimated_watch_hours_appeal_ar: 'تساؤل جغرافي فضولي يتكشف محطة بعد محطة',
                  },
                  {
                    title_ar: 'المدينة التي بُنيت تحت الأرض لتنجو من الجفاف',
                    topic_ar: 'هندسة قنوات المياه والأفلاج الإسلامية القديمة وكيف أحيت الصحراء',
                    hook_ar: 'كيف نقل المهندسون الماء مئات الكيلومترات تحت الرمال بدون مضخة واحدة؟',
                    why_longform_not_stretched_short_ar: 'استكشاف هندسي وتاريخي متعدد المراحل',
                    chapter_outline_ar: ['أزمة العطش', 'اكتشاف العيون', 'حفر الأنفاق', 'الجاذبية', 'الزراعة', 'الإرث الباقي'],
                    visual_angle_ar: 'خرائط ومقاطع ضوئية عبر محرك أثَر',
                    recommended_engine: 'engine_athar_cinema',
                    inspired_by_longform_signal: 'أصلية 100%',
                    estimated_watch_hours_appeal_ar: 'فضول علمي وتاريخي عالٍ',
                  },
                  {
                    title_ar: 'فضل الصبر في الحياة اليومية',
                    topic_ar: 'موعظة عامة عن الصبر',
                    hook_ar: 'اصبر فإن الله مع الصابرين',
                    why_longform_not_stretched_short_ar: 'تأملات عامة',
                    chapter_outline_ar: ['مقدمة', 'معنى الصبر', 'ثمرة الصبر', 'أمثلة', 'خاتمة'],
                    visual_angle_ar: 'خلفيات هادئة',
                    recommended_engine: 'engine_athar_cinema',
                    inspired_by_longform_signal: 'عام',
                    estimated_watch_hours_appeal_ar: 'عادي',
                  },
                ],
              }),
            },
          }],
          usage: { prompt_tokens: 300, completion_tokens: 350, total_tokens: 650, cost: 0, cost_usd: 0 },
        });
      }
      if (prompt.includes('الناقد المستقل القاسي والمحايد في مجلس الفيديوهات الطويلة')) {
        return Response.json({
          id: `sb-lf-khalid-${sbCalls}`,
          model: sbModel,
          choices: [{
            message: {
              content: JSON.stringify({
                verdict: 'SELECT',
                winning_index: 0,
                winning_score: 91,
                summary_ar: 'الفكرة الأولى تجمع لغزاً جغرافياً حقيقياً وتستثمر خرائط أثَر 3D بكفاءة عالية، بينما الثالثة وعظ ممل.',
                pitch_audits: [
                  { pitch_index: 0, score: 91, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false, critique_ar: 'ممتازة لساعات المشاهدة وتنوع الفصول.' },
                  { pitch_index: 1, score: 83, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false, critique_ar: 'جيدة جداً كبديل.' },
                  { pitch_index: 2, score: 38, decision: 'VETO', is_stretched_short: true, is_preachy_or_boring: true, critique_ar: 'وعظ جاف وشورت ممطوط مرفوض.' },
                ],
                vetoed_reasons_ar: ['استبعاد الفكرة 3 لأنها وعظ جاف بدون قوس سردي.'],
                required_structural_fixes_ar: ['ابدأ الفصل الأول بسؤال البوصلة الجنوبية فوراً خلال أول 10 ثوانٍ.'],
              }),
            },
          }],
          usage: { prompt_tokens: 280, completion_tokens: 180, total_tokens: 460, cost: 0, cost_usd: 0 },
        });
      }
      const longDraft = {
        format: 'long',
        dialect: 'fusha',
        topic_ar: 'التخطيط النبوي في خط سير الهجرة من مكة جنوباً إلى غار ثور ثم طريق الساحل',
        release_decision: 'APPROVE',
        title_ar: 'لماذا بدأت رحلة الشمال… بخطوةٍ نحو الجنوب؟',
        hook_ar: 'لو كانت وجهتك شمال مكة… لماذا تسير ثلاث ليالٍ في الاتجاه المعاكس؟',
        description_ar: 'رحلة وثائقية بالخرائط ثلاثية الأبعاد في فقه التخطيط والأخذ بالأسباب. #السيرة_النبوية #الهجرة_النبوية #shorts',
        pinned_comment_ar: 'ما أكثر تفصيلة أدهشتك في تخطيط رحلة الهجرة؟ صلِّ على النبي ﷺ 🤍',
        seo: {
          youtube_tags: ['السيرة النبوية', 'الهجرة النبوية', 'غار ثور', 'مساحة طمأنينة', 'وثائقي تاريخي', 'طريق الساحل'],
          youtube_hashtags: ['#السيرة_النبوية', '#الهجرة_النبوية', '#shorts', '#مساحة_طمأنينة'],
        },
        sharia_review: { passed: true, notes_ar: 'موثق بدون تجسيد وبدون موسيقى.' },
        script: {
          production_engine: 'engine_athar_cinema',
          series_brand_ar: 'وثائقيات طمأنينة',
          dialect: 'fusha',
          voice_name: 'Orus',
          font_family: 'Amiri',
          palette: { bg: '#0B1622', accent: '#D9A45B', text: '#F7F3E8' },
          thumbnail_style: 'editorial_poster',
          thumbnail_hook_ar: 'لغز الاتجاه المعاكس',
          thumbnail_flux_prompt_en: '16:9 widescreen cinematic desert mountain ridge under starry night sky, glowing golden trail, no humans, no animals',
          recommended_publish_time_cairo: '21:00',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          music_allowed: false,
          illustrations_allowed: false,
          scenes: [1, 2, 3, 4, 5, 6].map((n) => ({
            scene_role: `chapter_${n}`,
            chapter_title_ar: `الفصل ${n}: المحطة رقم ${n}`,
            visual_source: 'athar_cinema',
            custom_engine_id: 'athar_cinema',
            voice_name: 'Orus',
            locked_voice: 'Orus',
            on_screen_title_ar: `الفصل ${n}`,
            on_screen_subtitle_ar: makeChapterText(n),
            voiceover: makeChapterText(n),
            sub_shots: [
              {
                athar_fx: n === 1 ? 'relief_map_turn' : 'celestial_night',
                line_ar: 'قراءة في الخريطة',
                hero_ar: `المحطة ${n}`,
                map_waypoints: ['مكّة', 'المدينة', 'غار ثور'],
              },
              {
                athar_fx: 'god_rays',
                line_ar: 'الأخذ بالأسباب',
                hero_ar: 'بصيرة التخطيط',
                flux_prompt_en: 'ancient stone mountain pass bathed in golden dawn sunbeams, widescreen 16:9',
              },
            ],
          })),
        },
      };
      return Response.json({
        id: `sb-lf-wr-${sbCalls}`,
        model: sbModel,
        choices: [{ message: { content: JSON.stringify(longDraft) } }],
        usage: { prompt_tokens: 500, completion_tokens: 600, total_tokens: 1100, cost: 0, cost_usd: 0 },
      });
    }
    return Response.json({ ok: true });
  };
  globalThis.fetch = mockFetch;

  try {
    const { ensureCreatorTables } = await import('../functions/_creator-core.js');
    const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
    const { ensureLiveActivationTables, applyFounderLiveRiskDecision } = await import('../functions/_omega-live-orchestrator.js');
    sql.exec(fs.readFileSync(path.resolve('migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    await ensureLiveActivationTables(DB);
    sql.exec("UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'");
    sql.prepare(`INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, datetime('now'))`).run();

    const enabledBible = {
      mission_contract: { core_goal_ar: 'كسب الحسنات بكل أبواب الخير والسيرة والعلم' },
      longform_daily: {
        enabled: true,
        target_minutes_min: 5,
        target_minutes_max: 10,
        chapters_min: 6,
        chapters_max: 9,
        preferred_engine: 'engine_athar_cinema',
        preferred_publish_time_cairo: '21:00',
      },
    };
    sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1, character_bible_json = ? WHERE id = 'tamanina_space'`)
      .run(JSON.stringify(enabledBible));

    const testEnv = {
      DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      P2MEDIA_DUAL_INTELLIGENCE_MODE: 'active',
      P2MEDIA_GEMINI_VISION_ONLY: 'true',
      P2MEDIA_DEEPSEEK_PROVIDER: 'sandbase',
      P2MEDIA_DEEPSEEK_QUALIFIED: 'true',
      P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS: 'verified-no-charge-429',
      P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED: 'true',
      P2MEDIA_SANDBASE_PRIVACY_VERIFIED: 'true',
      P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED: 'true',
      SANDBASE_API_KEY: 'fixture-sandbase-lf-33',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'gem-free-test-33',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
      TAMANINA_YOUTUBE_CLIENT_ID: 'yt-cid',
      TAMANINA_YOUTUBE_CLIENT_SECRET: 'yt-sec',
      TAMANINA_YOUTUBE_REFRESH_TOKEN: 'yt-ref',
    };
    await applyFounderLiveRiskDecision(DB, testEnv, { commitSha: sha, correlationId: 'OMG-GR-33' });

    // Strict Shorts-First Gate proof: while today has 0 completed Shorts, Long-Form MUST skip with 0 LLM calls!
    const preGateRes = await releaseDailyLongformEpisode(testEnv, {
      channelId: 'tamanina_space',
      workdayDate: today,
      fetchImpl: mockFetch,
    });
    assert.equal(preGateRes.ok, true);
    assert.equal(preGateRes.skipped, true);
    assert.equal(preGateRes.status, 'WAITING_FOR_DAILY_SHORTS_TO_FINISH');
    assert.equal(sbCalls, 0, 'Long-Form must execute ZERO LLM calls while daily Shorts have not finished');

    // Now simulate today's 2 daily Shorts BOTH finished & scheduled on YouTube (zero pending Shorts, zero locks)
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES (?, 'tamanina_space', 'short', ?, 'هوك شورت 1', 'وصف شورت 1', '{}', '{}', '{}', 'youtube_upload_scheduled', ?, ?, ?)`)
      .run('EP-SH-1', 'شورت اليوم الأول', 'SH1VID00001', `${today}T06:00:00Z`, `${today}T06:05:00Z`);
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES (?, 'tamanina_space', 'short', ?, 'هوك شورت 2', 'وصف شورت 2', '{}', '{}', '{}', 'youtube_upload_scheduled', ?, ?, ?)`)
      .run('EP-SH-2', 'شورت اليوم الثاني', 'SH2VID00002', `${today}T07:00:00Z`, `${today}T07:05:00Z`);

    const lfRes = await releaseDailyLongformEpisode(testEnv, {
      channelId: 'tamanina_space',
      workdayDate: today,
      fetchImpl: mockFetch,
    });
    assert.equal(lfRes.ok, true, JSON.stringify(lfRes));
    assert.equal(lfRes.format, 'long');
    assert.equal(lfRes.chapters_count, 6);
    assert.ok(lfRes.total_words >= 500);

    // Air-gapped idempotency proof: Long-Form uses `studio_longform_release`, NEVER colliding with `studio-workday-release:%`!
    const wdKeyCnt = sql.prepare(`SELECT COUNT(*) AS cnt FROM omega_idempotency_keys WHERE scope = 'studio_workday_release'`).get().cnt;
    const lfKeyRow = sql.prepare(`SELECT idempotency_key, scope, status FROM omega_idempotency_keys WHERE scope = 'studio_longform_release'`).get();
    assert.equal(wdKeyCnt, 0, 'Long-Form must NEVER write into studio_workday_release scope');
    assert.equal(lfKeyRow?.idempotency_key, `studio-longform-release:tamanina_space:${today}:daily`);
    assert.equal(lfKeyRow?.status, 'COMPLETED');

    const savedLong = sql.prepare('SELECT * FROM creator_episodes WHERE id = ?').get(lfRes.episode_id);
    assert.equal(savedLong.format, 'long');
    assert.equal(savedLong.publish_status, 'ypp_approved_ready_to_render');
    assert.equal(lfRes.khalid_score, 91, 'Mini Council Khalid score must be recorded in release receipt');
    const savedLongScript = JSON.parse(savedLong.script_json);
    assert.equal(savedLongScript.workday_provenance?.mini_council_provenance?.khalid_score, 91);
    assert.equal(savedLongScript.workday_provenance?.mini_council_provenance?.pitches_considered_count, 3);
    assert.ok(!savedLong.description_ar.toLowerCase().includes('#shorts'), 'Long-Form description must NEVER contain #shorts');
    const savedSeo = JSON.parse(savedLong.seo_json);
    assert.ok(!savedSeo.youtube_hashtags.some((h) => h.toLowerCase() === '#shorts'));

    // Simulate the Long-Form video becoming public on YouTube (`LONGVID9991`)
    sql.prepare(`UPDATE creator_episodes SET publish_status = 'published_youtube_verified', youtube_video_id = 'LONGVID9991' WHERE id = ?`)
      .run(lfRes.episode_id);

    // 1) Clip a 9:16 Promotional Teaser Short (`athar_cinema`) from the Long-Form documentary ($0.00!)
    const promoRes = await clipLongEpisodeToShorts(testEnv, {
      channelId: 'tamanina_space',
      episodeId: lfRes.episode_id,
      maxClips: 1,
    });
    assert.equal(promoRes.clipped_count, 1);
    const promoShortId = promoRes.shorts[0].id;
    const promoRow = sql.prepare('SELECT * FROM creator_episodes WHERE id = ?').get(promoShortId);
    assert.equal(promoRow.format, 'short');
    assert.match(promoRow.description_ar, /https:\/\/youtu\.be\/LONGVID9991/);
    const promoScript = JSON.parse(promoRow.script_json);
    assert.equal(promoScript.production_engine, 'engine_athar_cinema');
    assert.equal(promoScript.use_lip_sync, false);

    // 2) When the Short becomes public, Jana (AGT-09) automatically cross-links the Long-Form video in its first comment!
    sql.prepare(`UPDATE creator_episodes SET publish_status = 'published_youtube_verified', youtube_video_id = 'SHORTVID111', created_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
      .run(promoShortId);
    sql.prepare(`UPDATE creator_episodes SET created_at = datetime('now'), updated_at = datetime('now', '-1 minute') WHERE id = ?`)
      .run(lfRes.episode_id);

    const janaRes = await postJanaFirstCommentsForPublicEpisodes(DB, testEnv, {
      channelId: 'tamanina_space',
      fetchImpl: mockFetch,
      limit: 5,
    });
    assert.equal(janaRes.ok, true);
    const shortComment = postedYouTubeComments.find((c) => c?.snippet?.videoId === 'SHORTVID111');
    assert.ok(shortComment, 'Expected Jana to post first comment on public Short');
    assert.match(
      shortComment.snippet.topLevelComment.snippet.textOriginal,
      /https:\/\/youtu\.be\/LONGVID9991/,
      'Short first comment MUST cross-link to the published Long-Form documentary!',
    );
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('Chaos #33.4: Strict Shorts-First Render Dispatch Priority — Shorts always render before Long-Form, and Long-Form waits until Shorts finish', async () => {
  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  try {
    const { ensureCreatorTables } = await import('../functions/_creator-core.js');
    const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
    const { ensureLiveActivationTables } = await import('../functions/_omega-live-orchestrator.js');
    sql.exec(fs.readFileSync(path.resolve('migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    await ensureLiveActivationTables(DB);
    sql.exec("UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'");
    sql.prepare(`INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, datetime('now'))`).run();
    sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`).run();

    // Insert an OLDER ready Long-Form episode AND a NEWER ready Short episode — Short MUST STILL dispatch first!
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES ('EP-LONG-EARLY', 'tamanina_space', 'long', 'وثائقي قديم', 'هوك وثائقي', 'وصف وثائقي', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', ?, ?)`)
      .run(`${today}T05:00:00Z`, `${today}T05:00:00Z`);
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES ('EP-SHORT-LATER', 'tamanina_space', 'short', 'شورت جديد', 'هوك شورت', 'وصف شورت', '{}', '{}', '{}', 'ypp_approved_ready_to_render', '', ?, ?)`)
      .run(`${today}T06:00:00Z`, `${today}T06:00:00Z`);

    const dispatchedPayloads = [];
    const mockGhFetch = async (url, init) => {
      if (String(url).includes('/runs?')) return Response.json({ workflow_runs: [] });
      if (String(url).includes('/dispatches')) {
        dispatchedPayloads.push(JSON.parse(init.body));
        return new Response(null, { status: 204 });
      }
      return Response.json({});
    };

    const env = {
      DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      GITHUB_DISPATCH_TOKEN: 'gh-tok',
      GEMINI_API_KEY_BACKUP: 'gem-bak',
    };

    // 1) With both Long and Short ready, Short MUST win strictly!
    const d1 = await maybeDispatchLateStudioRender(env, {
      channelId: 'tamanina_space',
      cairo: { date: today, hhmm: '14:00' },
      fetchImpl: mockGhFetch,
    });
    assert.equal(d1.dispatched, true, JSON.stringify(d1));
    assert.equal(d1.episode_id, 'EP-SHORT-LATER');
    assert.equal(dispatchedPayloads[0]?.inputs?.format, 'short');

    // 2) Mark that 1 Short uploaded, leaving only 1 uploaded Short (and slots not terminal) -> Long-Form MUST still wait!
    sql.prepare(`UPDATE creator_episodes SET publish_status = 'youtube_upload_scheduled', youtube_video_id = 'SH1YTID0001' WHERE id = 'EP-SHORT-LATER'`).run();
    const gateMid = await checkDailyShortsCompletedGate(DB, 'tamanina_space', today);
    assert.equal(gateMid.ready, false);
    assert.equal(gateMid.reason, 'WAITING_FOR_DAILY_SHORTS_TO_FINISH');

    const d2 = await maybeDispatchLateStudioRender(env, {
      channelId: 'tamanina_space',
      cairo: { date: today, hhmm: '14:30' },
      fetchImpl: mockGhFetch,
    });
    assert.equal(d2.dispatched, false);
    assert.equal(d2.reason, 'WAITING_FOR_DAILY_SHORTS_TO_FINISH');

    // 3) Once the 2nd Short is also uploaded/scheduled -> gate opens and Long-Form dispatches with format='long'!
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES ('EP-SHORT-2', 'tamanina_space', 'short', 'شورت 2', 'هوك شورت 2', 'وصف شورت 2', '{}', '{}', '{}', 'youtube_upload_scheduled', 'SH2YTID0002', ?, ?)`)
      .run(`${today}T08:00:00Z`, `${today}T08:00:00Z`);
    const gateDone = await checkDailyShortsCompletedGate(DB, 'tamanina_space', today);
    assert.equal(gateDone.ready, true);
    assert.equal(gateDone.reason, 'DAILY_SHORTS_BOTH_UPLOADED');

    const d3 = await maybeDispatchLateStudioRender(env, {
      channelId: 'tamanina_space',
      cairo: { date: today, hhmm: '15:00' },
      fetchImpl: mockGhFetch,
    });
    assert.equal(d3.dispatched, true);
    assert.equal(d3.episode_id, 'EP-LONG-EARLY');
    assert.equal(dispatchedPayloads[1]?.inputs?.format, 'long');
  } finally {
    sql.close();
  }
});

test('Chaos #33.5: Marwan Isolated Long-Form (>4m) Outlier Radar filters <240s Shorts, computes True Median 100x & stays air-gapped from Shorts radar', async () => {
  assert.equal(parseIso8601DurationSec('PT8M32S'), 512);
  assert.equal(parseIso8601DurationSec('PT1H2M5S'), 3725);
  assert.equal(parseIso8601DurationSec('PT58S'), 58);

  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  try {
    const { ensureCreatorTables } = await import('../functions/_creator-core.js');
    const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
    const { ensureForgeTables } = await import('../functions/_omega-forge-core.js');
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    await ensureForgeTables(DB);

    const mockYtFetch = async (url) => {
      const u = String(url);
      if (u.includes('/youtube/v3/search')) {
        assert.ok(u.includes('videoDuration=medium'), 'Long-Form scout MUST query videoDuration=medium');
        return Response.json({
          items: [
            { id: { videoId: 'SHORTLEAK01' }, snippet: { channelId: 'UCshortleak00001' } },
            { id: { videoId: 'LONGHIT0001' }, snippet: { channelId: 'UClongdoc000001' } },
          ],
        });
      }
      if (u.includes('/youtube/v3/videos?part=snippet,statistics,contentDetails')) {
        return Response.json({
          items: [
            {
              id: 'SHORTLEAK01',
              snippet: { channelId: 'UCshortleak00001', channelTitle: 'قناة شورتس', title: 'شورت سريع متسلل', description: '' },
              contentDetails: { duration: 'PT55S' },
              statistics: { viewCount: '900000', likeCount: '40000', commentCount: '1000' },
            },
            {
              id: 'LONGHIT0001',
              snippet: {
                channelId: 'UClongdoc000001',
                channelTitle: 'وثائقيات التاريخ',
                title: 'كيف عبر المسلمون جبل طارق بالخرائط الكاملة؟',
                description: 'وثائقي تاريخي عميق #تاريخ_الإسلام #الأندلس',
                tags: ['تاريخ الإسلام', 'الأندلس', 'وثائقي'],
              },
              contentDetails: { duration: 'PT9M15S' },
              statistics: { viewCount: '450000', likeCount: '22000', commentCount: '1800' },
            },
          ],
        });
      }
      if (u.includes('/youtube/v3/channels?')) {
        return Response.json({
          items: [{ id: 'UClongdoc000001', statistics: { subscriberCount: '60000' }, contentDetails: { relatedPlaylists: { uploads: 'UUlongdoc000001' } } }],
        });
      }
      if (u.includes('/youtube/v3/playlistItems?')) {
        return Response.json({
          items: ['LONGHIT0001', 'B1', 'B2', 'B3', 'B4'].map((videoId) => ({ contentDetails: { videoId } })),
        });
      }
      if (u.includes('/youtube/v3/videos?part=statistics')) {
        return Response.json({
          items: [
            { id: 'LONGHIT0001', statistics: { viewCount: '450000' } },
            { id: 'B1', statistics: { viewCount: '4200' } },
            { id: 'B2', statistics: { viewCount: '4500' } },
            { id: 'B3', statistics: { viewCount: '4800' } },
            { id: 'B4', statistics: { viewCount: '5000' } },
          ],
        });
      }
      if (u.includes('/youtube/v3/commentThreads?')) {
        return Response.json({ items: [{ snippet: { topLevelComment: { snippet: { textDisplay: 'أروع وثائقي خرائط شاهدته!' } } } }] });
      }
      return Response.json({});
    };

    const res = await runDailyLongformCompetitorScout(DB, { YOUTUBE_API_KEY: 'yt-test-key' }, {
      channelId: 'tamanina_space',
      date: today,
      fetchImpl: mockYtFetch,
    });
    assert.equal(res.ok, true);
    assert.equal(res.secrets_persisted, 1);
    assert.equal(res.dissected[0].video_id, 'LONGHIT0001', 'Must keep >=240s Long-Form video and drop 55s Short');
    assert.equal(res.dissected[0].outlier_basis, 'channel_median_views');
    assert.ok(res.dissected[0].outlier_ratio >= 95, `Expected ~96.8x true median outlier, got ${res.dissected[0].outlier_ratio}`);

    const shortsRadarCnt = sql.prepare(`SELECT COUNT(*) AS cnt FROM omega_forge_radar_signals WHERE source = 'marwan_daily_youtube_scout'`).get().cnt;
    assert.equal(shortsRadarCnt, 0, 'Long-Form radar MUST NEVER pollute Shorts radar source');

    const lfBrief = await loadLatestMarwanLongformBrief(DB, { channelId: 'tamanina_space' });
    assert.ok(lfBrief?.brief_ar.includes('9د'));
    assert.ok(lfBrief?.brief_ar.includes('جبل طارق'));
  } finally {
    sql.close();
  }
});

test('Chaos #33.6: Khalid (AGT-14) Binding Veto blocks stretched-Short / weak documentary pitches BEFORE writing 800 words', () => {
  const pitches = [
    {
      pitch_index: 0,
      title_ar: 'فضل الصبر في الدنيا',
      topic_ar: 'الصبر العام',
      hook_ar: 'اصبر',
      chapter_outline_ar: ['1', '2', '3', '4', '5'],
    },
    {
      pitch_index: 1,
      title_ar: 'قصة طريق الحرير والعلماء المسلمين بالخرائط',
      topic_ar: 'كيف نقل المسلمون العلم عبر طريق الحرير',
      hook_ar: 'كيف انتقل الورق والطب من سمرقند إلى قرطبة؟',
      chapter_outline_ar: ['سمرقند', 'بغداد', 'دمشق', 'القاهرة', 'قرطبة', 'الأثر'],
    },
  ];

  // 1) Khalid issues REJECT_ALL -> binding veto blocks writing!
  const vetoAll = adjudicateMiniLongformCouncilSelection(pitches, {
    verdict: 'REJECT_ALL',
    summary_ar: 'الأفكار مكررة وضعيفة الاحتفاظ.',
    vetoed_reasons_ar: ['الفكرة 1 شورت ممطوط'],
  });
  assert.equal(vetoAll.approved, false);
  assert.equal(vetoAll.code, 'KHALID_LONGFORM_VETO_ALL');

  // 2) Khalid selects pitch 0, but pitch 0 collides deterministically with today's Short -> promotes Khalid-approved alternate pitch 1!
  const promoted = adjudicateMiniLongformCouncilSelection(pitches, {
    verdict: 'SELECT',
    winning_index: 0,
    winning_score: 82,
    pitch_audits: [
      { pitch_index: 0, score: 82, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false },
      { pitch_index: 1, score: 86, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false },
    ],
  }, {
    todaySiblings: [{ title_ar: 'فضل الصبر في الدنيا', topic_ar: 'الصبر العام', hook_ar: 'اصبر' }],
  });
  assert.equal(promoted.approved, true);
  assert.equal(promoted.winning_index, 1);
  assert.equal(promoted.promoted_alternate, true);
  assert.equal(promoted.winning_pitch.title_ar, 'قصة طريق الحرير والعلماء المسلمين بالخرائط');
});
