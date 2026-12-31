import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

import { detectSameDaySiblingWorldCollision } from '../functions/_domain/context/scoped-context-projector.js';
import { filterTopicalCompetitorHashtags, formatMarwanCompetitorBrief } from '../functions/_domain/analytics/competitor-scout-policies.js';
import { detect14DayMeetingRepetition } from '../functions/_domain/media/repetition-and-scripture-policy.js';
import { extractAgt08SeoPackage, sanitizeEpisodeDescriptionWithHashtags } from '../functions/_application/media/episode-metadata-and-guards.js';
import { researchLiveTagsAndHashtags } from '../functions/_infrastructure/providers/gemini-creator-and-trends-gateway.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/_application/media/release-workday-episodes.js';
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

test('Chaos #32.1: Pure domain detectSameDaySiblingWorldCollision catches exact Dec-31 wood-piece + Rizq collision across distinct topic phrasings with zero false positives', () => {
  const committedSecondary = {
    title_ar: 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة',
    topic_ar: 'خطأ غير مقصود في ورشة نجارة يكشف حقيقة عن الرزق',
    hook_ar: 'المنشار غلط في سنتيمتر واحد… والغلطة دي علمتني حاجة عن الرزق عمر ما كتاب قالهالي.',
    script: {
      scenes: [
        { voiceover: 'المنشار غلط في سنتيمتر واحد… والغلطة دي علمتني حاجة عن الرزق عمر ما كتاب قالهالي.' },
        { voiceover: 'كنت بجهز قطعة خشب لطلب عميل، ومتخطط لها بالمسطرة والقلم.' },
      ],
    },
  };

  const woodCrackPrimary = {
    title_ar: 'الشرخ اللي مش باين… هو اللي بيسرّب الرزق',
    topic_ar: 'الأمانة المهنية وإصلاح عيوب النفس الخفية',
    hook_ar: 'قطعة الخشب اتكسرت في ثانية… عشان الشرخ كان مستخبي جوه من بدري!',
    script: {
      scenes: [
        { voiceover: 'القطعة اتكسرت في ثانية… مش عشان الضغطة كانت قوية، بس عشان الشرخ كان مستخبي جوه من بدري!' },
        { voiceover: 'في الشغل والحياة اليومية… بنقضي وقت طويل نلَمّع الظاهر ونطنش الشرخ الداخلي.' },
      ],
    },
  };

  const collision = detectSameDaySiblingWorldCollision(woodCrackPrimary, committedSecondary);
  assert.equal(collision.collided, true, `Expected wood-piece sibling collision to be caught, got ${JSON.stringify(collision)}`);
  assert.ok(collision.shared_world_tokens.includes('خشب') || collision.shared_world_tokens.includes('قطعه'));

  const distinctParentingEpisode = {
    title_ar: 'مكالمة تلات ثواني… جبرت خاطر أبويا طول اليوم',
    topic_ar: 'بر الوالدين وجبر الخاطر بمكالمة قصيرة وسط زحمة الشغل',
    hook_ar: 'رنّيت عليه من غير سبب… صوته اتغيّر في أول ثانية!',
    script: {
      scenes: [
        { voiceover: 'رنّيت على أبويا في نص اليوم من غير ما أكون عايز منه حاجة.' },
        { voiceover: 'نبرة صوته وهو بيقولي كنت لسه على بالي خلّتني أراجع حساباتي كلها.' },
      ],
    },
  };
  const cleanCheck = detectSameDaySiblingWorldCollision(distinctParentingEpisode, committedSecondary);
  assert.equal(cleanCheck.collided, false, `Distinct parenting episode must NOT collide: ${JSON.stringify(cleanCheck)}`);
});

test('Chaos #32.2: Reverse-order sibling guard — when secondary (EP-0A41701E) commits FIRST, primary discards its wood-piece checkpoint and invents a distinct world', async () => {
  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  const sha = '9'.repeat(40);
  const mtgId = `CMTG-PUB:tamanina_space:${today}`;

  const {
    DEEPSEEK_SANDBASE_FREE_MODEL_ID: sbModel,
    DEEPSEEK_SANDBASE_MODELS_URL: sbModelsUrl,
    DEEPSEEK_SANDBASE_CHAT_URL: sbChatUrl,
  } = await import('../functions/_omega-dual-intelligence.js');
  const origFetch = globalThis.fetch;
  const writerPrompts = [];
  let sbCalls = 0;

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u === sbModelsUrl) return Response.json({ data: [{ id: sbModel, context_length: 1048576 }] });
    if (u === `${sbModelsUrl}/${sbModel}`) {
      return Response.json({ id: sbModel, name: sbModel, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    }
    if (u.includes('/v1/account/history')) {
      return Response.json({ items: [{ id: new URL(u).searchParams.get('request_id'), model: sbModel, status: 'completed', user_cost: 0 }] });
    }
    if (u.includes('suggestqueries.google.com')) return Response.json(['بر الوالدين', ['بر الوالدين قصص']]);
    if (u === sbChatUrl) {
      sbCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      if (prompt.includes('revision_items مصفوفة') || prompt.includes('راجعي JSON الحلقة الحالية فقط')) {
        return Response.json({
          id: `sb-rev322-${sbCalls}`,
          model: sbModel,
          choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'حلقة بر والدين مستقلة تماماً عن عالم الخشب والرزق.' }) } }],
          usage: { prompt_tokens: 180, completion_tokens: 55, total_tokens: 235, cost: 0, cost_usd: 0 },
        });
      }
      writerPrompts.push(prompt);
      const distinctPrimary = {
        format: 'short',
        topic_ar: 'بر الوالدين وجبر خاطر الأب بمكالمة مفاجئة وسط اليوم',
        release_decision: 'APPROVE',
        title_ar: 'مكالمة تلات ثواني… جبرت خاطر أبويا طول اليوم',
        hook_ar: 'رنّيت على أبويا من غير سبب… اسمع نبرة صوته اتغيرت إزاي!',
        description_ar: 'موقف واقعي عن بر الوالدين وجبر الخاطر #مساحة_طمأنينة #بر_الوالدين #shorts',
        pinned_comment_ar: 'امتى آخر مرة كلّمت والدك أو والدتك من غير سبب؟ وصلِّ على النبي ﷺ.',
        seo: {
          youtube_tags: ['بر الوالدين', 'جبر الخواطر', 'مساحة طمأنينة'],
          youtube_hashtags: ['#مساحة_طمأنينة', '#بر_الوالدين', '#shorts'],
        },
        sharia_review: { passed: true, notes_ar: 'منضبطة شرعياً ومنفصلة تماماً عن الحلقة الشقيقة.' },
        script: {
          production_engine: 'engine_d_hybrid',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          font_family: 'Cairo',
          voice_name: 'Kore',
          palette: { bg: '#142430', accent: '#E2A856', text: '#F8FAFC' },
          thumbnail_style: 'editorial_poster',
          thumbnail_hook_ar: 'مكالمة من غير سبب',
          scenes: [
            { scene_role: 'hook', character: 'الراوي', locked_voice: 'Kore', stock_query_en: 'phone call warm sunlight desk', on_screen_title_ar: 'مكالمة من غير سبب', voiceover: 'رنّيت على أبويا في نص اليوم من غير ما أكون عايز منه أي طلب.' },
            { scene_role: 'body', character: 'الراوي', locked_voice: 'Kore', stock_query_en: 'elderly father smiling window light', on_screen_title_ar: 'كلمة جبرت خاطره', voiceover: 'أول ما ردّ قالي بدهشة وفرحة: كنت لسه على بالي والله يا ابني.' },
            { scene_role: 'closing', character: 'الراوي', locked_voice: 'Kore', stock_query_en: 'cup of tea sunset balcony', on_screen_title_ar: 'أبسط باب حسنات', voiceover: 'دقيقة واحدة بتطمن قلبهم وبتفتحلك باب بركة، واللهم صلِّ وسلِّم على نبينا محمد.' },
          ],
        },
      };
      return Response.json({
        id: `sb-wr322-${sbCalls}`,
        model: sbModel,
        choices: [{ message: { content: JSON.stringify(distinctPrimary) } }],
        usage: { prompt_tokens: 400, completion_tokens: 320, total_tokens: 720, cost: 0, cost_usd: 0 },
      });
    }
    return Response.json({ ok: true });
  };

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
    sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`).run();

    const nowIso = new Date().toISOString();
    sql.prepare(
      `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
       VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'nemotron', ?)`
    ).run(
      mtgId,
      today,
      JSON.stringify({
        model_generated: true,
        provenance: { response_id: 'mtg-322', cost_usd: 0 },
        sovereign_episode_count: 2,
        today_primary_slot: { topic_ar: 'صوت الضمير في زحام القاهرة', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
        today_secondary_slot: { topic_ar: 'نعمة التنفس التي ننساها', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
        council_context: {
          khalid_critic_review: {
            approved: false,
            primary_verdict: 'REVISE',
            secondary_verdict: 'REVISE',
            critique_ar: 'تكرار.',
            revision_guidance_ar: 'ابتكر عالمين مختلفين تماماً.',
            skipped: false,
          },
        },
      }),
      nowIso,
    );

    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-322', 'COMPLETED', ?, ?, ?)`
    ).run(
      `founder-live-workday:tamanina_space:${today}`,
      JSON.stringify({
        workday_id: 'WD-322',
        date: today,
        scheduledMeeting: mtgId,
        council: { receipt: { response_id: 'resp-wd322-c', cost_usd: 0 } },
        artifact: { employee_id: 'AGT-01', text_ar: 'اعتماد', receipt: { response_id: 'resp-wd322-a', cost_usd: 0 } },
        sovereign_episode_count: 2,
      }),
      nowIso,
      nowIso,
    );

    sql.prepare(
      `INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES ('OMG-TSK-322-AGT07', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'OMG-WD-322', ?, '', ?, ?)`
    ).run(
      JSON.stringify({
        ordinal: 11,
        owner_role_id: 'AGT-07',
        task_ar: 'مراجعة',
        artifact: { employee_id: 'AGT-07', text_ar: 'مراجعة', receipt: { response_id: 'resp-322-7', cost_usd: 0 } },
      }),
      nowIso,
      nowIso,
    );

    // 1) Seed secondary ALREADY COMMITTED in creator_episodes (`EP-0A41701E`)!
    const secScript = {
      topic_ar: 'خطأ غير مقصود في ورشة نجارة يكشف حقيقة عن الرزق',
      font_family: 'Alexandria',
      voice_name: 'Orus',
      scenes: [
        { voiceover: 'المنشار غلط في سنتيمتر واحد… والغلطة دي علمتني حاجة عن الرزق عمر ما كتاب قالهالي.' },
        { voiceover: 'كنت بجهز قطعة خشب لطلب عميل، ومتخطط لها بالمسطرة والقلم.' },
        { voiceover: 'اللهم صل وسلم على نبينا محمد، الطلب الصغير جابلي عميل جديد.' },
      ],
    };
    sql.prepare(
      `INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, script_json, description_ar, seo_json, publish_status, ypp_score, ypp_report_json, created_at, updated_at)
       VALUES ('EP-0A41701E', 'tamanina_space', 'short', 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة', 'المنشار غلط في سنتيمتر واحد…', ?, 'وصف', '{}', 'youtube_upload_scheduled', 96, '{}', ?, ?)`
    ).run(JSON.stringify(secScript), nowIso, nowIso);

    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'studio_workday_release', 'tamanina_space', 'REL-SEC-322', 'COMPLETED', ?, ?, ?)`
    ).run(
      `studio-workday-release:tamanina_space:${today}:secondary`,
      JSON.stringify({ slot: 'secondary', episode_id: 'EP-0A41701E', title_ar: 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة' }),
      nowIso,
      nowIso,
    );

    // 2) Seed primary's uncommitted wood-piece checkpoint (`REVIEW_DEFERRED`)!
    const woodPrimaryDraft = {
      format: 'short',
      topic_ar: 'الأمانة المهنية وإصلاح عيوب النفس الخفية',
      release_decision: 'APPROVE',
      title_ar: 'الشرخ اللي مش باين… هو اللي بيسرّب الرزق',
      hook_ar: 'قطعة الخشب اتكسرت في ثانية… عشان الشرخ كان مستخبي جوه من بدري!',
      description_ar: 'وصف #مساحة_طمأنينة #shorts',
      sharia_review: { passed: true, notes_ar: 'مقبول' },
      script: {
        production_engine: 'engine_d_hybrid',
        verse_mode: 'REFLECTION_ONLY',
        surah_ayah_ref: null,
        font_family: 'Readex Pro',
        voice_name: 'Enceladus',
        scenes: [
          { scene_role: 'hook', character: 'الراوي', locked_voice: 'Enceladus', stock_query_en: 'wood crack closeup', voiceover: 'القطعة اتكسرت في ثانية… مش عشان الضغطة كانت قوية، بس عشان الشرخ كان مستخبي جوه من بدري!' },
          { scene_role: 'body', character: 'الراوي', locked_voice: 'Enceladus', stock_query_en: 'carpenter workshop', voiceover: 'في الشغل بنقضي وقت نلمع قطعة الخشب من بره وننسى اللي جوه.' },
          { scene_role: 'closing', character: 'الراوي', locked_voice: 'Enceladus', stock_query_en: 'warm light', voiceover: 'اللهم صل وسلم على نبينا محمد.' },
        ],
      },
    };
    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'studio_workday_release', 'tamanina_space', 'REL-PRI-322', 'RETRYABLE_ERROR', ?, ?, ?)`
    ).run(
      `studio-workday-release:tamanina_space:${today}:primary`,
      JSON.stringify({
        slot: 'primary',
        attempts: 8,
        revision_attempts: 4,
        code: 'STUDIO_STEP_INTERRUPTED',
        failure: 'REVIEW_DEFERRED',
        checkpoint: {
          resumeCount: 1,
          draft: { text: JSON.stringify(woodPrimaryDraft), model: sbModel, dual_trace_id: 'OMG-TRC-WOOD' },
          episode: woodPrimaryDraft,
        },
      }),
      nowIso,
      nowIso,
    );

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
      SANDBASE_API_KEY: 'fixture-sandbase-free-key-322',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'gem-free-test-322',
      GEMINI_API_KEY_BACKUP: 'gem-bkp-test-322',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    };
    await applyFounderLiveRiskDecision(DB, testEnv, { commitSha: sha, correlationId: 'OMG-GR-322' });

    const res = await releaseEpisodesFromCompletedWorkday(
      testEnv,
      { channelId: 'tamanina_space', workdayDate: today, slots: ['primary'], maxSlots: 1 },
    );

    assert.equal(res.ok, true, JSON.stringify(res));
    const rel = res.released.find((r) => r.slot === 'primary' && r.episode_id);
    assert.ok(rel?.episode_id, `Expected primary wood-piece twin to be rejected & replaced by distinct episode, got ${JSON.stringify(res.released)}`);
    assert.match(rel.title_ar, /مكالمة تلات ثواني/);
    assert.ok(writerPrompts.length >= 1, 'Primary writer MUST be re-invoked after rejecting wood-piece twin');
    assert.ok(writerPrompts[0].includes('القطعة اللي اتقصت غلط'), 'Primary replacement writer must see committed secondary title');
    assert.ok(writerPrompts[0].includes('خشب') || writerPrompts[0].includes('قطعه'), 'Primary replacement writer must be warned against consumed wood/piece props');
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('Chaos #32.3: Generic Arabic discourse stems (حقيقة/موقف/قصة) never cause false DUPLICATE_FOCAL_CONCEPT_SAME_DAY blocks while real focal concepts still block', () => {
  const distinctSameDay = detect14DayMeetingRepetition(
    {
      today_primary_slot: {
        topic_ar: 'مكالمة أب في زحمة اليوم تكشف حقيقة جبر الخاطر وبر الوالدين',
        hook_ar: 'مكالمة تلات ثواني… جبرت خاطر أبويا',
        verse_mode: 'REFLECTION_ONLY',
      },
      today_secondary_slot: {
        topic_ar: 'خطأ غير مقصود في ورشة نجارة يكشف حقيقة عن الرزق',
        hook_ar: 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة',
        verse_mode: 'REFLECTION_ONLY',
      },
    },
    { verses: [], topics: [] },
  );
  assert.equal(distinctSameDay.repeated, false, `Generic stem "حقيقة" must NOT false-block distinct episode: ${JSON.stringify(distinctSameDay)}`);

  const sameCarpentryFocal = detect14DayMeetingRepetition(
    {
      today_primary_slot: {
        topic_ar: 'حكاية ورشة نجارة ثانية ومسطرة خشب',
        hook_ar: 'الورشة والنجارة',
        verse_mode: 'REFLECTION_ONLY',
      },
      today_secondary_slot: {
        topic_ar: 'خطأ في ورشة نجارة يكشف بركة العمل',
        hook_ar: 'القطعة اللي اتقصت غلط',
        verse_mode: 'REFLECTION_ONLY',
      },
    },
    { verses: [], topics: [] },
  );
  assert.equal(sameCarpentryFocal.repeated, true, `Real focal concept "نجاره/ورشه" MUST still block same-day duplicate: ${JSON.stringify(sameCarpentryFocal)}`);
  assert.ok(sameCarpentryFocal.reasons.some((r) => r.startsWith('DUPLICATE_FOCAL_CONCEPT_SAME_DAY:')));
});

test('Chaos #32.4: SEO Hygiene — skips long truncated niche bios, strips #قصص_واقعية from description_ar, and orders top-3 discovery hashtags before brand tag', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const longBioNiche = 'قناة إنسانية وإيمانية هدفها الحر كسب الحسنات ونشر الطمأنينة خارج أي قالب ثابت';
  const liveSeo = await researchLiveTagsAndHashtags({}, {
    topicAr: 'ورشة نجارة وبركة العمل',
    channel: { id: 'tamanina_space', name: 'مساحة طمأنينة', niche_ar: longBioNiche },
    skipAiSeo: true,
  });
  assert.ok(!liveSeo.youtube_tags.some((tag) => /هدفها الحر|كسب الح/.test(tag)), `Long bio niche leaked into youtube_tags: ${JSON.stringify(liveSeo.youtube_tags)}`);

  const pkg = extractAgt08SeoPackage([], {
    channelId: 'tamanina_space',
    channelName: 'مساحة طمأنينة',
    titleAr: 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة',
    topicAr: 'حكاية ورشة نجارة عن الرزق',
    descriptionAr: 'في ورشة صغيرة خطأ بسيط يقلب الخطة. #مساحة_طمأنينة #الرزق_على_الله #قصص_واقعية #حكمة_اليوم #shorts',
    pTamSeo: {
      youtube_tags: ['الرزق على الله', 'ورشة نجارة', longBioNiche],
      youtube_hashtags: ['#مساحة_طمأنينة', '#الرزق_على_الله', '#قصص_واقعية', '#حكمة_اليوم', '#shorts'],
    },
  });
  assert.ok(!pkg.youtube_tags.some((tag) => /هدفها الحر|كسب الح/.test(tag)), `Long bio must be excluded from youtube_tags: ${JSON.stringify(pkg.youtube_tags)}`);
  assert.ok(!pkg.youtube_hashtags.includes('#قصص_واقعية'), `Fictional story must strip #قصص_واقعية: ${JSON.stringify(pkg.youtube_hashtags)}`);
  assert.deepEqual(pkg.youtube_hashtags.slice(0, 3), ['#الرزق_على_الله', '#حكمة_اليوم', '#shorts'], 'Top 3 above-title hashtags must prioritize discovery + #shorts');
  assert.equal(pkg.youtube_hashtags[3], '#مساحة_طمأنينة', 'Channel brand hashtag stays indexed cleanly in slot 4');

  const cleanDesc = sanitizeEpisodeDescriptionWithHashtags(
    'في ورشة صغيرة خطأ بسيط يقلب الخطة. #مساحة_طمأنينة #الرزق_على_الله #قصص_واقعية #shorts',
    pkg,
  );
  assert.ok(!cleanDesc.includes('#قصص_واقعية'), `description_ar MUST strip #قصص_واقعية too: ${cleanDesc}`);
  assert.match(cleanDesc, /#الرزق_على_الله #حكمة_اليوم #shorts #مساحة_طمأنينة$/);
});

test('Chaos #32.5: Competitor Hashtags End-to-End — extracts topical hashtags from rival Shorts descriptions, filters rival brand names/spam, and injects into Marwan brief', async (t) => {
  const filtered = filterTopicalCompetitorHashtags(
    ['#Shorts', '#لحظة_إيمان', '#شكر_النعم', '#موعظة', '#أنجزلي', '#عادات', '#استمرارية', '#fyp', '#اكسبلور'],
    { channelTitles: ['لحظة إيمان', 'أنجزلي للعادات'], ownChannelName: 'مساحة طمأنينة' },
  );
  assert.deepEqual(filtered, ['#شكر_النعم', '#موعظة', '#عادات', '#استمرارية']);

  const brief = formatMarwanCompetitorBrief([
    {
      id: 'FRG-CMP-1',
      title: 'نعمة تفعلها كل دقيقة',
      channel_title: 'لحظة إيمان',
      outlier_ratio: 102.6,
      hook_secret_ar: 'هوك لغز مباشر',
      seo_and_title_secret_ar: 'عنوان فضولي',
      competitor_hashtags: ['#shorts', '#لحظة_إيمان', '#شكر_النعم', '#موعظة'],
      original_tamanina_angle_ar: 'زاوية شكر النعم',
    },
  ], { maxChars: 960 });
  assert.ok(brief.includes('#شكر_النعم'), `Marwan brief must include topical competitor hashtags: ${brief}`);
  assert.ok(!brief.includes('#لحظة_إيمان'), `Marwan brief must NEVER copy rival channel self-brand hashtag: ${brief}`);

  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = String(url);
    if (u.includes('suggestqueries.google.com')) return Response.json(['شكر', ['شكر النعم في الحياة']]);
    if (u.includes('youtube/v3/search')) return Response.json({ items: [{ id: { videoId: 'vid12345678' } }] });
    if (u.includes('youtube/v3/videos')) {
      return Response.json({
        items: [{
          id: 'vid12345678',
          snippet: {
            title: 'نعمة يومية ننساها #Shorts',
            channelTitle: 'قناة أنجزلي',
            description: 'تأمل سريع عن #شكر_النعم و #راحة_البال #أنجزلي #fyp',
            tags: [],
          },
          statistics: { viewCount: '180000', likeCount: '12000' },
        }],
      });
    }
    return new Response(null, { status: 404 });
  });
  const liveSeo = await researchLiveTagsAndHashtags(
    { YOUTUBE_API_KEY: 'yt-fixture-key' },
    { topicAr: 'شكر النعم', channel: { id: 'tamanina_space', name: 'مساحة طمأنينة' }, skipAiSeo: true },
  );
  assert.deepEqual(liveSeo.competitor_hashtags, ['#شكر_النعم', '#راحة_البال']);
});
