/**
 * P2Media OMEGA 12.0 — Khalid Semantic Meaning Gate Multi-Provider Failover,
 * Marwan Competitor Scout Compact Query & Pass-2 AI Rescue, and Studio Degraded Fast-Skip Tests
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  compactPhraseToYouTubeSearchQuery,
  buildMissionScoutQueries,
  parseChannelMissionContract,
} from '../functions/_domain/channel/mission-contract-policies.js';
import { selectDailyScoutQueries } from '../functions/_domain/analytics/competitor-scout-policies.js';
import { shouldFastSkipDegradedSandBaseForStudio } from '../functions/_domain/provider/dual-routing-policies.js';
import {
  runCouncilCriticPass,
  runDailyCompetitorVideoScout,
  loadLatestMarwanCompetitorBrief,
} from '../functions/_application/analytics/competitor-scout-use-cases.js';

function makeSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      return {
        _params: [],
        bind(...params) { this._params = params; return this; },
        async first() { return sql.prepare(query).get(...this._params) ?? null; },
        async all() { return { results: sql.prepare(query).all(...this._params) }; },
        async run() {
          const info = sql.prepare(query).run(...this._params);
          return { success: true, meta: { changes: Number(info.changes || 0) } };
        },
      };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
    async exec(stmt) { sql.exec(stmt); return { success: true }; },
  };
  return { sql, DB };
}

test('Marwan Query Compaction: turns verbose 9-word pillars into crisp 2–3 word YouTube queries without #shorts choke or Rizq trap', () => {
  const c1 = compactPhraseToYouTubeSearchQuery('مواقف من السيرة النبوية والصحابة بأسلوب قصصي عصري #shorts', { isArabic: true });
  assert.ok(!c1.includes('#shorts'), 'Must strip #shorts since videoDuration=short is already passed on search.list');
  assert.ok(!c1.includes('بأسلوب'), 'Must strip instructional filler words');
  assert.ok(c1.split(' ').length <= 3, `Expected <=3 words, got: "${c1}"`);

  const cEn = compactPhraseToYouTubeSearchQuery('quantum mechanics paradox explained visually in 30 seconds #shorts', { isArabic: false });
  assert.equal(cEn, 'quantum mechanics paradox');

  const tamMission = parseChannelMissionContract({
    id: 'tamanina_space',
    name: 'مساحة طمأنينة',
    character_bible_json: JSON.stringify({
      mission_contract: {
        core_goal_ar: 'كسب الحسنات والأجر الجاري بكل أبواب الخير والسيرة والعلم والأخلاق',
        language: 'ar',
        region: 'EG',
      },
    }),
  });
  const qs = selectDailyScoutQueries('2027-01-02', [], { missionContract: tamMission });
  assert.equal(qs.length, 3);
  for (const q of qs) {
    assert.ok(q.split(' ').length <= 3 && q.length <= 38, `Scout query must be concise for YouTube Search recall: "${q}"`);
    assert.ok(!q.includes('سر النجاح والرزق'));
  }

  const customVerboseMission = parseChannelMissionContract({
    id: 'history_ar',
    name: 'أثر التاريخ',
    character_bible_json: JSON.stringify({
      mission_contract: {
        core_goal_ar: 'قصص الحضارة والعلماء',
        language: 'ar',
        open_exploration_pillars: [
          'مواقف من تاريخ العلماء المسلمين في الأندلس بأسلوب قصصي عصري #shorts',
          'حكاية اختراعات علمية غيرت مسار العالم في التعامل اليومي #shorts',
          'رحلات استكشافية مذهلة عبر البحار في التاريخ القديم #shorts',
        ],
      },
    }),
  });
  const customQs = buildMissionScoutQueries({ missionContract: customVerboseMission, dateStr: '2027-01-02' });
  assert.equal(customQs.length, 3);
  assert.ok(customQs.every((q) => q.split(' ').length <= 3 && !q.includes('#shorts')));
});

test('Marwan Competitor Scout Pass-2 AI Rescue + Tier-3 OpenRouter Dissection: recovers automatically from 0 initial results and Gemini 429', async () => {
  const { sql, DB } = makeSqliteD1();
  try {
    const { ensureCreatorTables } = await import('../functions/_creator-core.js');
    const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
    await ensureCreatorTables(DB);
    await ensureOmegaTables(DB);
    sql.exec(`CREATE TABLE IF NOT EXISTS omega_forge_radar_signals (
      id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT, signal_kind TEXT,
      observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT
    )`);

    let ytSearchCount = 0;
    const mockFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes('googleapis.com/youtube/v3/search')) {
        ytSearchCount += 1;
        // Pass 1 (first 3 queries) returns 0 items -> simulates 2027-01-01 / 2027-01-02 NO_CANDIDATES_FOUND!
        if (ytSearchCount <= 3) return Response.json({ items: [] });
        // Pass 2 AI-synthesized rescue query returns a real viral breakout Short!
        return Response.json({
          items: [{ id: { videoId: 'VID_RESCUED_88X' }, snippet: { channelId: 'UC_COMP_88X000001' } }],
        });
      }
      if (u.includes('chart=mostPopular')) return Response.json({ items: [] });
      if (u.includes('googleapis.com/youtube/v3/videos')) {
        return Response.json({
          items: [{
            id: 'VID_RESCUED_88X',
            snippet: {
              channelId: 'UC_COMP_88X000001',
              channelTitle: 'قصص وعبر حقيقية',
              title: 'رد الأمانة بعد عشرين سنة… مفاجأة غير متوقعة!',
              description: 'قصة واقعية من الشارع المصري #الأمانة #قصص_واقعية',
              defaultLanguage: 'ar',
              publishedAt: new Date().toISOString(),
              tags: ['رد الأمانة', 'قصص واقعية'],
            },
            statistics: { viewCount: '185000', likeCount: '9400', commentCount: '310' },
          }],
        });
      }
      if (u.includes('googleapis.com/youtube/v3/channels')) {
        return Response.json({
          items: [{ id: 'UC_COMP_88X000001', statistics: { subscriberCount: '12000' }, contentDetails: { relatedPlaylists: { uploads: 'UU_COMP_88X000001' } } }],
        });
      }
      if (u.includes('playlistItems')) return Response.json({ items: [] });
      if (u.includes('commentThreads')) {
        return Response.json({
          items: [{ snippet: { topLevelComment: { snippet: { textOriginal: 'القصة دخلت قلبي من أول ثانية' } } } }],
        });
      }
      // Simulate ALL Backup Gemini keys returning 429
      if (u.includes('generativelanguage.googleapis.com')) {
        return new Response('quota exhausted', { status: 429 });
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        const body = JSON.parse(init.body || '{}');
        const prompt = (body.messages || []).map((m) => m.content).join('\n');
        if (prompt.includes('اقترح 3 عبارات بحث يوتيوب')) {
          return Response.json({
            id: 'gen-or-marwan-q-1',
            model: body.model,
            choices: [{ message: { content: JSON.stringify({ queries: ['قصص الأمانة', 'جبر الخواطر'] }) } }],
            usage: { prompt_tokens: 80, completion_tokens: 30, total_tokens: 110, cost: 0 },
          });
        }
        return Response.json({
          id: 'gen-or-marwan-dissect-1',
          model: body.model,
          choices: [{ message: { content: JSON.stringify({
            hook_secret_ar: 'مفارقة زمنية (عشرين سنة) تفتح فضولاً فورياً في أول ثانيتين بدون مقدمة وعظية.',
            visual_and_design_secret_ar: 'لقطات واقعية سريعة مع نص عربي مركزي واضح.',
            voice_and_delivery_secret_ar: 'إلقاء قصصي مباشر بنبرة دهشة هادئة.',
            seo_and_title_secret_ar: 'استخدام كلمة الأمانة مع فجوة زمنية يرفع CTR.',
            pacing_and_twist_ar: 'تصاعد سريع حتى لحظة رد الحق.',
            psychological_trigger_ar: 'الفضول الأخلاقي والدهشة الواقعية.',
            why_it_succeeded_summary_ar: 'جمع بين مفارقة زمنية صادمة وقيمة أخلاقية حقيقية بلا وعظ مباشر.',
            original_channel_angle_ar: 'قصة أمانة منسية في مهنة يومية مصرية تنتهي بمفارقة غير متوقعة.',
            recommended_modern_design_cue_ar: 'تباين دافئ مع عنوان مختصر من 3 كلمات.',
          }) } }],
          usage: { prompt_tokens: 200, completion_tokens: 180, total_tokens: 380, cost: 0 },
        });
      }
      return new Response('not found', { status: 404 });
    };

    const scout = await runDailyCompetitorVideoScout(
      DB,
      {
        YOUTUBE_API_KEY: 'yt-test-key',
        GEMINI_API_KEY_BACKUP: 'gem-429-key',
        OPENROUTER_API_KEY: 'sk-or-test-free-key',
      },
      { channelId: 'tamanina_space', date: '2027-01-02', fetchImpl: mockFetch, maxWatchCount: 1 },
    );
    assert.equal(scout.ok, true, JSON.stringify(scout));
    assert.equal(scout.secrets_persisted, 1);
    assert.equal(scout.dissected[0].video_id, 'VID_RESCUED_88X');
    assert.equal(scout.dissected[0].viewing_mode, 'METADATA_AND_COMMENTS_OPENROUTER_FALLBACK');

    const brief = await loadLatestMarwanCompetitorBrief(DB, { channelId: 'tamanina_space' });
    assert.ok(brief?.brief_ar?.includes('رد الأمانة بعد عشرين سنة'));
  } finally {
    sql.close();
  }
});

test('Khalid AGT-14 Semantic Meaning Gate: fails over to $0.00 OpenRouter when Backup Gemini returns 400/429 and catches semantic trope repetition', async () => {
  const { sql, DB } = makeSqliteD1();
  try {
    sql.exec(`CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER)`);
    sql.exec(`INSERT INTO omega_control_state VALUES ('global', 0)`);

    let geminiHits = 0;
    let openRouterHits = 0;
    const mockFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        geminiHits += 1;
        // Exact 2027-01-02 failure: 3.6 returns 400, 3.8 returns 429
        return new Response('backup key exhausted', { status: u.includes('3.8') ? 429 : 400 });
      }
      if (u.includes('openrouter.ai/api/v1/chat/completions')) {
        openRouterHits += 1;
        const body = JSON.parse(init.body || '{}');
        return Response.json({
          id: 'gen-or-khalid-sem-1',
          model: body.model,
          choices: [{ message: { content: JSON.stringify({
            approved: false,
            primary_verdict: 'KEEP',
            secondary_verdict: 'REVISE',
            critique_ar: 'الخانة الثانية تكرر نفس معنى وآلية المصالحة الصامتة بين الأخوين في حلقة أمس رغم ادعاء الابتعاد عن الصمت في why_chosen_ar.',
            primary_guidance_ar: '',
            secondary_guidance_ar: 'استبدل الخانة الثانية بمفهوم وموقف مختلف تماماً بالمعنى خارج المصالحة الصامتة.',
            banned_motifs: ['مصالحة الأخوين بالصمت', 'إصلاح الخلاف بسكوت'],
            revision_guidance_ar: 'ثبّت الخانة الأولى واستبدل الخانة الثانية بعالم ومعنى جديدين تماماً.',
          }) } }],
          usage: { prompt_tokens: 320, completion_tokens: 140, total_tokens: 460, cost: 0 },
        });
      }
      return new Response('err', { status: 500 });
    };

    const res = await runCouncilCriticPass(
      {
        GEMINI_API_KEY_BACKUP: 'bkp-429-key',
        OPENROUTER_API_KEY: 'sk-or-test-free-key',
        P2MEDIA_RUNTIME_ENV: 'production',
      },
      {
        db: DB,
        channelId: 'tamanina_space',
        proposedDecision: {
          today_primary_slot: { topic_ar: 'دعاء خفي يغير يومك قبل أن تبدأ', hook_ar: 'كلمة واحدة قبل الفجر' },
          today_secondary_slot: {
            topic_ar: 'موقف بسيط يعيد صلة رحم مقطوعة بصمت',
            hook_ar: 'سكوتك قد يصلح ما كسره الكلام لسنوات',
            why_chosen_ar: 'زوايا عائلية جديدة بعيداً عن الجار والصمت',
          },
        },
        recentTitles: ['الصمت اللي يصلح ما كسره الكلام', 'عشر ثواني صمت… رجّعت أخويا'],
        fetchImpl: mockFetch,
      },
    );

    assert.ok(geminiHits >= 1, 'Must still try fast Backup Gemini first');
    assert.equal(openRouterHits, 1, 'Must fail over cleanly to $0.00 OpenRouter when Backup Gemini 400/429s');
    assert.equal(res.skipped, false);
    assert.equal(res.approved, false);
    assert.equal(res.primary_verdict, 'KEEP');
    assert.equal(res.secondary_verdict, 'REVISE');
    assert.equal(res.provider_used, 'openrouter_deepseek_free');
    assert.match(res.critique_ar, /المصالحة الصامتة/);

    // Verify convene-executive-meeting-use-case.js locks KEEP slot surgically on partial revision
    const meetingSrc = fs.readFileSync(path.resolve('functions/_application/workday/convene-executive-meeting-use-case.js'), 'utf8');
    assert.match(meetingSrc, /keepPrimaryOnly/);
    assert.match(meetingSrc, /today_primary_slot:\s*proposed\.today_primary_slot/);
    assert.match(meetingSrc, /today_secondary_slot:\s*proposed\.today_secondary_slot/);
  } finally {
    sql.close();
  }
});

test('Studio Release Timeout Pacing: shouldFastSkipDegradedSandBaseForStudio skips recent 503/timeout DEGRADED pool and reserves >=22s for OpenRouter', () => {
  const nowMs = Date.now();
  const recentIso = new Date(nowMs - 3 * 60 * 1000).toISOString();
  const staleIso = new Date(nowMs - 25 * 60 * 1000).toISOString();

  // Healthy pool -> do NOT skip
  assert.deepEqual(
    shouldFastSkipDegradedSandBaseForStudio({
      isStudioTierFirst: true,
      hasStudioReserveBackup: true,
      remMs: 90000,
      dsHealth: { status: 'HEALTHY', last_error: null, updated_at: recentIso },
      nowMs,
    }),
    { skip: false, reason: null },
  );

  // Actively DEGRADED with sandbase_http_503 or sandbase_timeout_or_abort -> fast-skip in 0ms!
  assert.deepEqual(
    shouldFastSkipDegradedSandBaseForStudio({
      isStudioTierFirst: true,
      hasStudioReserveBackup: true,
      remMs: 90000,
      dsHealth: { status: 'DEGRADED', last_error: 'sandbase_http_503', updated_at: recentIso },
      nowMs,
    }),
    { skip: true, reason: 'SANDBASE_HTTP_503' },
  );

  // Stale DEGRADED (>15m ago) -> allow natural self-healing probe!
  assert.deepEqual(
    shouldFastSkipDegradedSandBaseForStudio({
      isStudioTierFirst: true,
      hasStudioReserveBackup: true,
      remMs: 90000,
      dsHealth: { status: 'DEGRADED', last_error: 'sandbase_timeout_or_abort', updated_at: staleIso },
      nowMs,
    }),
    { skip: false, reason: null },
  );

  const dualSrc = fs.readFileSync(path.resolve('functions/_application/provider/execute-dual-reasoning-use-case.js'), 'utf8');
  assert.match(dualSrc, /reserveBudgetFloorMs:\s*hasStudioOpenRouter\s*\?\s*22000\s*:\s*0/);
});
