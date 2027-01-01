/**
 * P2Media OMEGA 12.0 — Long-Form Multi-Wave Saga v2, Paid Timeout Circuit Breaker,
 * StudioFallback maxTokens Propagation & Morning Short Technical QA Self-Healing Tests
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  planLongformSagaWaves,
  extractLongformSagaContinuity,
  assembleLongformSagaDraft,
} from '../functions/_domain/media/longform-council-policy.js';
import { isValidEpisodeTransition } from '../functions/_domain/media/episode-state-machine.js';
import { releaseDailyLongformEpisode } from '../functions/_application/media/release-longform-episode-use-case.js';
import {
  reviveTechnicalQaExhaustedEpisodes,
  runQaAutoRemediationSweep,
} from '../functions/_application/media/remediation-and-analytics-use-cases.js';
import {
  callEmergencyPaidSandBase,
  ensureEmergencySpendTable,
  EMERGENCY_PAID_SANDBASE_MODEL,
} from '../functions/_omega-paid-emergency.js';
import { claimStudioEpisode } from '../functions/_studio-atomic-claim.js';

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

const DISTINCT_CHAPTERS = [
  'حين كُتبت بنود صلح الحديبية في السنة السادسة للهجرة، بدا شرط واحد في ظاهر الأمر ثقيلاً على القلوب، وهو أن يُردَّ من جاء مسلماً من مكة إلى المدينة دون إذن وليه، بينما لا يُردّ من عاد من المدينة إلى مكة. وقف الصحابة يتأملون المشهد بقلوب مملوءة بالإيمان والانضباط، ليكتشف التاريخ بعد شهور قليلة أن ظاهر المشقة كان يحمل في طياته مفتاحاً استراتيجياً لم يخطر على بال أحد من زعماء قريش، وأن الرؤية النبوية البعيدة كانت تقرأ ما وراء اللحظة الراهنة بثقة كاملة في وعد الله.',
  'جاء أبو بصير رضي الله عنه من مكة فاراً بدينه إلى المدينة المنورة، فأرسلت قريش رجلين يطالبان بتسليمه وفاءً بالبند المكتوب في الوثيقة. وهنا تجلى أعظم درس في الالتزام بالعهد والوفاء بالمواثيق، فلم يُنقض العهد ولم تُبحث حيلة ملتوية، بل قيل له بوضوح وصدق إن الله سيجعل له ولمن معه فرجاً ومخرجاً قريباً، لأن الأخلاق الإسلامية في السلم والحرب لا تقبل الغدر أبداً مهما اشتد الضغط الظاهري.',
  'في الطريق الوعر بين المدينة ومكة، أدرك أبو بصير أن الموقف يتطلب شجاعة ويقظة لا استسلاماً للظلم، فاستخلص نفسه من الأسر وعاد يقف خارج نطاق المعاهدة دون أن يمسّ ذمة المدينة بأي التزام. اختار منطقة العيص على ساحل البحر الأحمر نقطة استقرار حرة بعيداً عن السيطرة المباشرة للطرفين، لتبدأ مرحلة جديدة تماماً في حسابات القوة والجغرافيا التي لم تحسب قريش حسابها وقت التوقيع.',
  'سرعان ما وصلت الأخبار إلى المستضعفين في مكة أن هناك ملاذاً حراً على طريق القوافل الساحلي، فبدأ الرجال يلتحقون بأبي بصير واحداً تلو الآخر حتى تشكلت جماعة متماسكة من أصحاب الهمم العالية. لم يعتدوا على عهد المدينة لأنهم خارج حدودها، لكنهم أصبحوا شوكة حقيقية على شريان التجارة القادم من الشام، فتغيّر ميزان الضغط الميداني والاقتصادي بصورة لم يتوقعها أحد من قبل.',
  'كلما تحركت قافلة لقريش نحو الشام عبر الساحل، وجدت الطريق غير آمن، فتوقفت المصالح التجارية التي كانت تعتمد عليها مكة طوال العام. هنا أدرك كبار قريش أن البند الذي أصروا على كتابته في الحديبية تحوّل بمرور الوقت إلى عبء ثقيل يهدد اقتصادهم أكثر مما يضيق على خصومهم، وأن العناد القصير النظر قد يرتد على صاحبه من حيث ظن أنه انتصر.',
  'أمام هذا التحول العملي المدهش، أرسلت قريش بنفسها رسلاً إلى المدينة تناشد بالله والرحم أن يُلغى ذلك الشرط وأن يُضمّ أبو بصير ومن معه إلى المدينة في أمان كامل. وهكذا سقط البند الأصعب في المعاهدة بطلب من الطرف الذي فرضه أصلاً، دون أن تُراق قطرة غدر أو يُنقض ميثاق واحد، في مشهد يبرهن أن الحق الثابت ينتصر في النهاية بأجمل صورة.',
  'تُعلّمنا هذه المحطة التاريخية الهادئة أن الوفاء بالمبدأ مع التوكل الصادق يفتح أبواباً لا تُرى في اللحظة الأولى. كثيراً ما نظن أن الضيق الظاهر هو نهاية الطريق، ثم تكشف الأيام أن الصبر المنضبط والأخذ بالأسباب يحوّلان العقبة نفسها إلى جسر نحو الفرج والتمكين الحقيقي في الحياة، فاجعل ثقتك بالله أكبر من قلق اللحظة العابرة.',
];

function makeChapterText(n) {
  return DISTINCT_CHAPTERS[(Math.max(1, Number(n)) - 1) % DISTINCT_CHAPTERS.length];
}

test('Saga v2 Domain: planLongformSagaWaves + extractLongformSagaContinuity + assembleLongformSagaDraft', () => {
  const plan7 = planLongformSagaWaves(
    { chapter_outline_ar: ['فصل 1', 'فصل 2', 'فصل 3', 'فصل 4', 'فصل 5', 'فصل 6', 'فصل 7'] },
    { chapters_min: 6, chapters_max: 9 },
  );
  assert.equal(plan7.total_chapters, 7);
  assert.equal(plan7.act1_count, 4);
  assert.equal(plan7.act2_count, 3);
  assert.deepEqual(plan7.act1_outlines, ['فصل 1', 'فصل 2', 'فصل 3', 'فصل 4']);
  assert.deepEqual(plan7.act2_outlines, ['فصل 5', 'فصل 6', 'فصل 7']);

  const plan6 = planLongformSagaWaves(
    { chapter_outline_ar: ['أ', 'ب', 'ج', 'د', 'هـ', 'و'] },
    { chapters_min: 6, chapters_max: 9 },
  );
  assert.equal(plan6.act1_count, 3);
  assert.equal(plan6.act2_count, 3);

  const act1Scenes = [1, 2, 3, 4].map((n) => ({
    scene_role: `chapter_${n}`,
    chapter_title_ar: `محطة ${n}`,
    visual_source: 'athar_cinema',
    voice_name: 'Charon',
    locked_voice: 'Charon',
    voiceover: makeChapterText(n),
  }));
  const cont = extractLongformSagaContinuity(act1Scenes);
  assert.equal(cont.act1_chapter_titles_ar.length, 4);
  assert.equal(cont.last_chapter_title_ar, 'محطة 4');
  assert.ok(cont.last_voiceover_tail_ar.length > 40);

  const wave2a = {
    format: 'long',
    dialect: 'egyptian',
    title_ar: 'الهروب اللي غيّر شروط صلح الحديبية',
    hook_ar: 'ليه قرار واحد غيّر المعادلة كلها؟',
    description_ar: 'وثائقي هادئ حول حكمة الصبر والالتزام بالعهد.',
    pinned_comment_ar: 'إيه أكتر درس لمسك؟ وصلِّ على النبي ﷺ 🤍',
    script: { production_engine: 'engine_athar_cinema', dialect: 'egyptian', voice_name: 'Charon', scenes: act1Scenes },
  };
  const wave2b = {
    scenes: [
      // Duplicate of chapter 4 must be cleanly deduplicated
      { chapter_title_ar: 'محطة 4 مكررة', voiceover: makeChapterText(4) },
      ...[5, 6, 7].map((n) => ({ chapter_title_ar: `محطة ${n}`, voiceover: makeChapterText(n) })),
    ],
  };

  const merged = assembleLongformSagaDraft(wave2a, wave2b, { lfPolicy: { chapters_max: 9 } });
  assert.equal(merged.ok, true);
  assert.equal(merged.act1_chapters, 4);
  assert.equal(merged.act2_chapters, 3);
  assert.equal(merged.total_chapters, 7);
  assert.equal(merged.draft.script.scenes[6].voice_name, 'Charon', 'Act II must inherit locked Act I voice');
  assert.equal(merged.draft.script.scenes[6].visual_source, 'athar_cinema', 'Act II must inherit Act I visual_source fallback');
  assert.equal(merged.draft.script.saga_multi_wave.mode, 'two_wave_checkpointed_v2');
});

test('Saga v2 E2E: Wave 2A checkpoints cleanly in D1 on Stage 2B outage and resumes straight at Wave 2B with 0 duplicate calls', async () => {
  const { sql, DB } = makeSqliteD1();
  const today = new Date().toISOString().slice(0, 10);
  const sha = 'a'.repeat(40);
  const origFetch = globalThis.fetch;

  const stageHits = { pitch: 0, khalid: 0, wave2a: 0, wave2b: 0, hajar: 0 };
  let failWave2bOnce = true;

  const sbModel = 'deepseek/deepseek-v4.1-flash:free';
  const sbModelsUrl = 'https://api.sandbase.ai/v1/models';
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    if (u === sbModelsUrl) return Response.json({ data: [{ id: sbModel, context_length: 1048576 }] });
    if (u === `${sbModelsUrl}/${sbModel}`) {
      return Response.json({ id: sbModel, name: sbModel, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    }
    if (u.includes('/v1/account/history')) {
      return Response.json({ items: [{ id: new URL(u).searchParams.get('request_id'), model: sbModel, status: 'completed', user_cost: 0 }] });
    }
    if (u.includes('suggestqueries.google.com')) return Response.json(['', ['صلح الحديبية', 'قصص السيرة']]);
    if (u.includes('googleapis.com/youtube/v3')) return Response.json({ items: [] });
    if (u.includes('api.sandbase.ai/v1/chat/completions')) {
      const body = JSON.parse(init.body || '{}');
      const promptText = (body.messages || []).map((m) => String(m.content || '')).join('\n');
      const model = body.model || sbModel;

      if (promptText.includes('revision_items مصفوفة') || promptText.includes('راجعي JSON الحلقة الحالية فقط')) {
        stageHits.hajar += 1;
        return Response.json({
          id: `sb-h-${stageHits.hajar}`, model,
          choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'وثائقي رصين وموثق شرعياً وتاريخياً.' }) } }],
          usage: { prompt_tokens: 300, completion_tokens: 120, total_tokens: 420, cost: 0, cost_usd: 0 },
        });
      }
      if (promptText.includes('الناقد المستقل القاسي والمحايد في مجلس الفيديوهات الطويلة') || promptText.includes('pitch_audits')) {
        stageHits.khalid += 1;
        return Response.json({
          id: `sb-k-${stageHits.khalid}`, model,
          choices: [{ message: { content: JSON.stringify({
            verdict: 'SELECT', winning_index: 0, winning_score: 88,
            summary_ar: 'فكرة تاريخية قوية وقوس سردي متماسك.',
            required_structural_fixes_ar: ['الالتزام بالمصادر الموثوقة'],
            vetoed_reasons_ar: [],
            pitch_audits: [{ pitch_index: 0, score: 88, decision: 'SELECT', is_stretched_short: false, is_preachy_or_boring: false }],
          }) } }],
          usage: { prompt_tokens: 300, completion_tokens: 200, total_tokens: 500, cost: 0, cost_usd: 0 },
        });
      }
      if (promptText.includes('المجلس المصغّر للتخطيط') || promptText.includes('اقتراح **3 أفكار حلقات طويلة')) {
        stageHits.pitch += 1;
        return Response.json({
          id: `sb-p-${stageHits.pitch}`, model,
          choices: [{ message: { content: JSON.stringify({
            pitches: [
              {
                title_ar: 'الهروب اللي غيّر شروط صلح الحديبية',
                topic_ar: 'قصة أبي بصير وثبات الوفاء بالعهد في صلح الحديبية',
                hook_ar: 'شرط واحد في المعاهدة كان شكله خسارة… وطلع مفتاح النصر.',
                why_longform_not_stretched_short_ar: 'قصة متعددة الفصول والمواقف التاريخية.',
                chapter_outline_ar: ['الشرط الصعب', 'قرار العودة', 'الطريق للساحل', 'نقطة التحول', 'موقف قريش', 'إلغاء الشرط', 'الدرس الباقي'],
                recommended_engine: 'engine_athar_cinema',
              },
              {
                title_ar: 'حكاية طريق الهجرة المنسي بين جبال الحجاز',
                topic_ar: 'التخطيط الدقيق في رحلة الهجرة النبوية',
                hook_ar: 'ليه الطريق مشي جنوباً بدل الشمال؟',
                why_longform_not_stretched_short_ar: 'خرائط ومراحل متعددة.',
                chapter_outline_ar: ['البداية', 'الغار', 'الدليل', 'الساحل', 'الوصول', 'العبرة'],
                recommended_engine: 'engine_athar_cinema',
              },
            ],
          }) } }],
          usage: { prompt_tokens: 300, completion_tokens: 300, total_tokens: 600, cost: 0, cost_usd: 0 },
        });
      }
      if (promptText.includes('الموجة الأولى 2A')) {
        stageHits.wave2a += 1;
        return Response.json({
          id: `sb-2a-${stageHits.wave2a}`, model,
          choices: [{ message: { content: JSON.stringify({
            format: 'long', dialect: 'egyptian',
            topic_ar: 'قصة أبي بصير وثبات الوفاء بالعهد في صلح الحديبية',
            release_decision: 'APPROVE',
            title_ar: 'الهروب اللي غيّر شروط صلح الحديبية',
            hook_ar: 'شرط واحد في المعاهدة كان شكله خسارة… وطلع مفتاح النصر.',
            description_ar: 'رحلة وثائقية هادئة تروي قصة أبي بصير وثبات الوفاء بالعهد في صلح الحديبية، وكيف تتحول الشدائد بالتخطيط الصادق والتوكل إلى فتح عظيم يغيّر مسار التاريخ. #السيرة_النبوية #صلح_الحديبية #مساحة_طمأنينة',
            pinned_comment_ar: 'إيه أكتر موقف أثر فيك في القصة؟ وصلِّ على النبي ﷺ 🤍',
            seo: { youtube_tags: ['صلح الحديبية', 'السيرة النبوية', 'أبو بصير', 'الوفاء بالعهد', 'مساحة طمأنينة', 'وثائقي إسلامي'], youtube_hashtags: ['#السيرة_النبوية', '#صلح_الحديبية', '#مساحة_طمأنينة'] },
            sharia_review: { passed: true, notes_ar: 'مراجعة شرعية سليمة.' },
            script: {
              production_engine: 'engine_athar_cinema', dialect: 'egyptian', voice_name: 'Charon',
              voice_acting_style_en: 'Calm documentary storyteller', font_family: 'Amiri',
              palette: { bg: '#0E1726', accent: '#E2B06B', text: '#F5F2EA' },
              thumbnail_style: 'cinematic_minimal', thumbnail_hook_ar: 'الشرط اللي انقلب',
              thumbnail_flux_prompt_en: '16:9 twilight desert mountain pass with warm lantern glow, no humans, no text',
              recommended_publish_time_cairo: '21:30', verse_mode: 'REFLECTION_ONLY', surah_ayah_ref: null,
              music_allowed: false, illustrations_allowed: false,
              scenes: [1, 2, 3, 4].map((n) => ({
                scene_role: `chapter_${n}`, chapter_title_ar: `الفصل ${n}`,
                visual_source: 'athar_cinema', voice_name: 'Charon', locked_voice: 'Charon',
                flux_prompt_en: `cinematic 16:9 Arabian desert documentary plate number ${n} with shifting dawn light and ancient mountain ridges, no humans, no text`,
                on_screen_title_ar: `الفصل ${n}`, on_screen_subtitle_ar: makeChapterText(n),
                voiceover: makeChapterText(n),
              })),
            },
          }) } }],
          usage: { prompt_tokens: 500, completion_tokens: 900, total_tokens: 1400, cost: 0, cost_usd: 0 },
        });
      }
      if (promptText.includes('الموجة الثانية والأخيرة (2B)')) {
        stageHits.wave2b += 1;
        if (failWave2bOnce) {
          failWave2bOnce = false;
          return new Response('temporary 503', { status: 503 });
        }
        return Response.json({
          id: `sb-2b-${stageHits.wave2b}`, model,
          choices: [{ message: { content: JSON.stringify({
            scenes: [5, 6, 7].map((n) => ({
              scene_role: `chapter_${n}`, chapter_title_ar: `الفصل ${n}`,
              visual_source: 'athar_cinema', voice_name: 'Charon', locked_voice: 'Charon',
              flux_prompt_en: `cinematic 16:9 Red Sea coastal trade route vista number ${n} at golden hour, dramatic clouds, no humans, no text`,
              on_screen_title_ar: `الفصل ${n}`, on_screen_subtitle_ar: makeChapterText(n),
              voiceover: makeChapterText(n),
            })),
          }) } }],
          usage: { prompt_tokens: 350, completion_tokens: 700, total_tokens: 1050, cost: 0, cost_usd: 0 },
        });
      }
      // Fallback for any other chat completion (e.g. Hajar review)
      stageHits.hajar += 1;
      return Response.json({
        id: `sb-h-fb-${stageHits.hajar}`, model,
        choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'وثائقي رصين وموثق شرعياً وتاريخياً.' }) } }],
        usage: { prompt_tokens: 300, completion_tokens: 120, total_tokens: 420, cost: 0, cost_usd: 0 },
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
    sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1, character_bible_json = ? WHERE id = 'tamanina_space'`)
      .run(JSON.stringify({ longform_daily: { enabled: true, chapters_min: 6, chapters_max: 9, target_minutes_min: 5, target_minutes_max: 10 } }));

    // Seed 2 finished daily Shorts to satisfy Shorts-first gate
    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES ('EP-S1', 'tamanina_space', 'short', 'شورت 1', 'هوك 1', 'وصف 1', '{}', '{}', '{}', 'youtube_upload_scheduled', 'VID1', ?, ?), ('EP-S2', 'tamanina_space', 'short', 'شورت 2', 'هوك 2', 'وصف 2', '{}', '{}', '{}', 'youtube_upload_scheduled', 'VID2', ?, ?)`)
      .run(`${today}T06:00:00Z`, `${today}T06:00:00Z`, `${today}T07:00:00Z`, `${today}T07:00:00Z`);

    const env = {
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
      SANDBASE_API_KEY: 'fixture-sb-saga-v2',
      GEMINI_API_KEY: 'gem-free-test-saga-v2',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
    };
    await applyFounderLiveRiskDecision(DB, env, { commitSha: sha, correlationId: 'OMG-GR-SAGA' });

    // Run 1: Stage 1A + 1B + 2A succeed, Stage 2B hits transient 503 -> wave_2a_checkpoint saved!
    const r1 = await releaseDailyLongformEpisode(env, { channelId: 'tamanina_space', workdayDate: today, fetchImpl: mockFetch });
    assert.equal(r1.ok, false);
    assert.equal(r1.status, 'LLM_CALL_FAILED_STAGE_2B');
    assert.deepEqual({ pitch: stageHits.pitch, khalid: stageHits.khalid, wave2a: stageHits.wave2a }, { pitch: 1, khalid: 1, wave2a: 1 });
    const ckptRow = sql.prepare(`SELECT response_json FROM omega_idempotency_keys WHERE scope = 'studio_longform_release'`).get();
    const ckpt = JSON.parse(ckptRow.response_json);
    assert.equal(ckpt.wave_2a_checkpoint?.wave2a?.script?.scenes?.length, 4, 'Wave 2A checkpoint must be persisted in D1');

    // Clear retryAt cooldown for immediate resume test
    ckpt.retryAt = Date.now() - 1000;
    sql.prepare(`UPDATE omega_idempotency_keys SET response_json = ? WHERE scope = 'studio_longform_release'`).run(JSON.stringify(ckpt));

    // Run 2: Resumes straight at Wave 2B with ZERO repeated pitch/khalid/2A calls!
    const r2 = await releaseDailyLongformEpisode(env, { channelId: 'tamanina_space', workdayDate: today, fetchImpl: mockFetch });
    assert.equal(r2.ok, true, JSON.stringify(r2));
    assert.equal(r2.chapters_count, 7);
    assert.equal(stageHits.pitch, 1, 'Stage 1A must NOT rerun after checkpoint');
    assert.equal(stageHits.khalid, 1, 'Stage 1B must NOT rerun after checkpoint');
    assert.equal(stageHits.wave2a, 1, 'Stage 2A must NOT rerun after wave_2a_checkpoint');
    assert.equal(stageHits.hajar, 1, 'Stage 3 Hajar review must run on assembled 7-chapter draft');
    const saved = sql.prepare('SELECT format, script_json FROM creator_episodes WHERE id = ?').get(r2.episode_id);
    assert.equal(saved.format, 'long');
    assert.equal(JSON.parse(saved.script_json).saga_multi_wave?.total_chapters, 7);
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('Paid Emergency Timeout Circuit Breaker: >=2 UNKNOWN_OUTCOME timeouts within 30m trips EMERGENCY_CONSECUTIVE_TIMEOUT_FUSE at $0.00', async () => {
  const { sql, DB } = makeSqliteD1();
  try {
    sql.exec(`CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER)`);
    sql.exec(`INSERT INTO omega_control_state VALUES ('global', 0, 1)`);
    await ensureEmergencySpendTable(DB);

    const dayUtc = new Date().toISOString().slice(0, 10);
    const recentIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    sql.prepare(`INSERT INTO omega_emergency_spend_ledger
      (id, day_utc, capability, channel_id, correlation_id, idempotency_key, model, estimated_usd, actual_usd, cost_source, status, created_at, updated_at)
      VALUES ('EMG-T1', ?, 'production_workday_episode_release', 'tamanina_space', 'C1', 'K1', ?, 0.008, NULL, 'RESERVED_ESTIMATE', 'UNKNOWN_OUTCOME', ?, ?),
             ('EMG-T2', ?, 'production_workday_episode_release', 'tamanina_space', 'C2', 'K2', ?, 0.008, NULL, 'RESERVED_ESTIMATE', 'UNKNOWN_OUTCOME', ?, ?)`)
      .run(dayUtc, EMERGENCY_PAID_SANDBASE_MODEL, recentIso, recentIso, dayUtc, EMERGENCY_PAID_SANDBASE_MODEL, recentIso, recentIso);

    const env = {
      P2MEDIA_RUNTIME_ENV: 'production',
      P2MEDIA_EMERGENCY_PAID_SANDBASE_ENABLED: 'true',
      P2MEDIA_EMERGENCY_DAILY_CAP_USD: '0.20',
      SANDBASE_API_KEY: 'fixture-key',
    };
    let networkCalls = 0;
    const tripped = await callEmergencyPaidSandBase(DB, env, {
      prompt: 'test',
      capability: 'production_workday_episode_release',
      channelId: 'tamanina_space',
      correlationId: 'CORR-FUSE-1',
      fetchImpl: async () => { networkCalls += 1; throw new Error('MUST_NOT_CALL_NETWORK'); },
    });
    assert.equal(tripped.ok, false);
    assert.equal(tripped.error_code, 'EMERGENCY_CONSECUTIVE_TIMEOUT_FUSE');
    assert.equal(tripped.cost_usd, 0);
    assert.equal(networkCalls, 0);

    // Unrelated capability (`live_workday_council`) is NOT tripped by release timeouts
    const otherRes = await callEmergencyPaidSandBase(DB, env, {
      prompt: 'council prompt',
      capability: 'live_workday_council',
      channelId: 'tamanina_space',
      correlationId: 'CORR-FUSE-2',
      fetchImpl: async () => Response.json({
        id: 'sb-ok-other',
        model: EMERGENCY_PAID_SANDBASE_MODEL,
        choices: [{ finish_reason: 'stop', message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 50, completion_tokens: 20, total_tokens: 70, cost: 0.001 },
      }),
    });
    assert.equal(otherRes.ok, true);
  } finally {
    sql.close();
  }
});

test('studioFallback propagates caller maxTokens up to 8192 across Paid, Backup Gemini, and OpenRouter lanes', () => {
  const src = fs.readFileSync(path.resolve('functions/_application/provider/execute-dual-reasoning-use-case.js'), 'utf8');
  assert.match(src, /const studioMaxTok = Math\.min\(\s*8192,\s*Math\.max\(Number\(maxTokens\) \|\| 0, capability === 'production_workday_episode_release' \? 4096 : 3072\)/);
  const matches = src.match(/maxTokens:\s*studioMaxTok/g) || [];
  assert.equal(matches.length, 3, 'All 3 studioFallback lanes (Paid, Backup Gemini, OpenRouter) must pass studioMaxTok');
});

test('Senior Morning Short Recovery: technical QA exhaustion revives cleanly after >=60m cooldown, respects Gemini health, blocks substantive defects, and allows bounded atomic claim', async () => {
  assert.equal(isValidEpisodeTransition('qa_exhausted_escalated', 'qa_recheck_pending'), true);

  const { sql, DB } = makeSqliteD1();
  try {
    sql.exec(`
      CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT, format_rules_json TEXT, character_bible_json TEXT, youtube_channel_id TEXT, tiktok_handle TEXT, daily_short_target INTEGER, auto_pilot_enabled INTEGER, created_at TEXT, updated_at TEXT);
      CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, format TEXT, title_ar TEXT, hook_ar TEXT, description_ar TEXT, pinned_comment_ar TEXT, script_json TEXT, seo_json TEXT, ypp_score INTEGER, qa_report_json TEXT, publish_status TEXT, youtube_video_id TEXT, youtube_url TEXT, tiktok_publish_id TEXT, remediation_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
      CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, agenda_ar TEXT, transcript_json TEXT, decision_json TEXT, created_at TEXT);
      CREATE TABLE creator_agent_memory (id TEXT PRIMARY KEY, channel_id TEXT, agent_id TEXT, memory_type TEXT, content_ar TEXT, metrics_json TEXT, created_at TEXT);
      CREATE TABLE creator_analytics_snapshots (id TEXT PRIMARY KEY, channel_id TEXT, snapshot_date TEXT, subscribers INTEGER, views_28d INTEGER, watch_hours_28d REAL, avg_view_duration_sec REAL, ctr_pct REAL, top_videos_json TEXT, raw_json TEXT, created_at TEXT);
      CREATE TABLE creator_learning_windows (id TEXT PRIMARY KEY, channel_id TEXT, window_type TEXT, start_date TEXT, end_date TEXT, insights_json TEXT, created_at TEXT);
      CREATE TABLE creator_telegram_chat (id TEXT PRIMARY KEY, chat_id TEXT, sender TEXT, message_text TEXT, agent_id TEXT, created_at TEXT);
      CREATE TABLE creator_production_state (episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, prev_state TEXT, publish_idempotency_key TEXT, published_external_id TEXT, checkpoints_json TEXT, last_error TEXT, updated_at TEXT);
      CREATE TABLE omega_provider_health (provider TEXT PRIMARY KEY, status TEXT, cooldown_until TEXT);
      CREATE TABLE omega_control_state (id TEXT PRIMARY KEY, kill_switch_active INTEGER, omega_enabled INTEGER, kill_epoch INTEGER);
      CREATE TABLE omega_activation_state (id TEXT PRIMARY KEY, operating_mode TEXT, auto_protection_active INTEGER);
      CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY, scope TEXT, channel_id TEXT, correlation_id TEXT, status TEXT, response_json TEXT, created_at TEXT, updated_at TEXT);
    `);
    const nowMs = Date.now();
    const oldEscIso = new Date(nowMs - 95 * 60 * 1000).toISOString();
    const freshEscIso = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const createdIso = new Date(nowMs - 4 * 60 * 60 * 1000).toISOString();
    const sha64 = 'd'.repeat(64);
    const deploySha = 'b'.repeat(40);
    const scriptJson = JSON.stringify({ scenes: [{ voiceover: 'نص صباحي' }] });

    sql.prepare(`INSERT INTO creator_channels (id, name, auto_pilot_enabled, created_at, updated_at) VALUES ('tamanina_space', 'مساحة طمأنينة', 1, ?, ?)`).run(createdIso, createdIso);
    sql.exec(`INSERT INTO omega_control_state VALUES ('global', 0, 1, 0)`);
    sql.exec(`INSERT INTO omega_activation_state VALUES ('global', 'LIVE_ADAPTIVE', 0)`);

    // 1) Eligible morning Short (like live EP-E94A8EA0): escalated 95m ago on technical outage, 0 defects, artifact present
    const eligibleQa = {
      verdict: 'QA_UNVERIFIED',
      is_technical_qa_failure: true,
      qa_failure_kind: 'technical_provider_unavailable',
      escalation_reason: 'TECHNICAL_QA_RECHECK_EXHAUSTED_3',
      escalated_at: oldEscIso,
      artifact_sha256: sha64,
      qa_recheck: { retries: 3, max_retries: 3, artifact_sha256: sha64, artifact_pointer: { github_run_id: '53076319602', artifact_name: 'creator-os-tamanina_space-146' } },
    };
    // 2) Ineligible: substantive defect
    const subQa = {
      verdict: 'FAIL', is_technical_qa_failure: false, escalation_reason: 'ZERO_PROGRESS_IDENTICAL_FAILED_CHECKS',
      escalated_at: oldEscIso, artifact_sha256: sha64,
    };
    // 3) Ineligible: fresh escalation (<60m)
    const freshQa = { ...eligibleQa, escalated_at: freshEscIso };
    // 4) Ineligible: already hit max 2 technical revivals
    const maxedQa = { ...eligibleQa, technical_revivals: 2 };

    sql.prepare(`INSERT INTO creator_episodes (id, channel_id, format, title_ar, script_json, qa_report_json, publish_status, youtube_video_id, remediation_count, created_at, updated_at) VALUES
      ('EP-MORNING-OK', 'tamanina_space', 'short', 'أول 10 دقايق', ?, ?, 'qa_exhausted_escalated', '', 0, ?, ?),
      ('EP-SUB-BLK', 'tamanina_space', 'short', 'عيب فعلي', ?, ?, 'qa_exhausted_escalated', '', 2, ?, ?),
      ('EP-FRESH-ESC', 'tamanina_space', 'short', 'تصعيد جديد', ?, ?, 'qa_exhausted_escalated', '', 0, ?, ?),
      ('EP-MAX-REV', 'tamanina_space', 'short', 'استنفد الإحياء', ?, ?, 'qa_exhausted_escalated', '', 0, ?, ?)`)
      .run(
        scriptJson, JSON.stringify(eligibleQa), createdIso, oldEscIso,
        scriptJson, JSON.stringify(subQa), createdIso, oldEscIso,
        scriptJson, JSON.stringify(freshQa), createdIso, freshEscIso,
        scriptJson, JSON.stringify(maxedQa), createdIso, oldEscIso,
      );

    // While Gemini is in active cooldown, ZERO episodes may be revived
    sql.prepare(`INSERT INTO omega_provider_health VALUES ('gemini', 'COOLDOWN', ?)`).run(new Date(nowMs + 15 * 60 * 1000).toISOString());
    const paused = await reviveTechnicalQaExhaustedEpisodes({ DB }, { channelId: 'tamanina_space' });
    assert.equal(paused.revived_count, 0);
    assert.equal(paused.skipped_reason, 'GEMINI_PROVIDER_COOLDOWN_ACTIVE');

    // Clear Gemini cooldown -> ONLY EP-MORNING-OK revives, preserving artifact pointer!
    sql.exec(`DELETE FROM omega_provider_health`);
    const dispatches = [];
    const sweep = await runQaAutoRemediationSweep(
      { DB, GITHUB_DISPATCH_TOKEN: 'offline-tok', P2MEDIA_RUNTIME_ENV: 'production' },
      {
        channelId: 'tamanina_space',
        maxRechecks: 4,
        maxSubstantive: 0,
        fetchImpl: async (url, opts) => {
          if (String(url).includes('/runs?')) return Response.json({ workflow_runs: [] });
          dispatches.push(JSON.parse(opts.body));
          return { ok: true, status: 204 };
        },
      },
    );
    assert.equal(sweep.technical_revivals, 1, JSON.stringify(sweep));
    assert.equal(sweep.technical_revival_details[0].episode_id, 'EP-MORNING-OK');
    assert.equal(sweep.rechecks_dispatched, 1, 'Revived episode must dispatch qa_recheck_only immediately');
    assert.equal(dispatches[0].inputs.episode_id, 'EP-MORNING-OK');
    assert.equal(dispatches[0].inputs.qa_recheck_only, 'true');
    assert.equal(dispatches[0].inputs.publish_youtube, 'true');

    // Non-eligible episodes MUST stay qa_exhausted_escalated
    assert.equal(sql.prepare(`SELECT publish_status FROM creator_episodes WHERE id = 'EP-SUB-BLK'`).get().publish_status, 'qa_exhausted_escalated');
    assert.equal(sql.prepare(`SELECT publish_status FROM creator_episodes WHERE id = 'EP-FRESH-ESC'`).get().publish_status, 'qa_exhausted_escalated');
    assert.equal(sql.prepare(`SELECT publish_status FROM creator_episodes WHERE id = 'EP-MAX-REV'`).get().publish_status, 'qa_exhausted_escalated');

    // Immediately calling sweep again in production respects 15m technical backoff (zero duplicate dispatch!)
    const sweep2 = await runQaAutoRemediationSweep(
      { DB, GITHUB_DISPATCH_TOKEN: 'offline-tok', P2MEDIA_RUNTIME_ENV: 'production' },
      { channelId: 'tamanina_space', maxRechecks: 4, maxSubstantive: 0, fetchImpl: async () => { throw new Error('SHOULD_BE_BACKED_OFF'); } },
    );
    assert.equal(sweep2.rechecks_dispatched, 0);
    assert.equal(sweep2.recheck_details[0].action, 'DEFERRED_TECHNICAL_BACKOFF');

    // Verify _studio-atomic-claim.js accepts the revived episode even after 3 prior technical rechecks
    const crypto = await import('node:crypto');
    const scriptHash = crypto.createHash('sha256').update(scriptJson).digest('hex');
    sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
      VALUES ('studio-upload:tamanina_space:EP-MORNING-OK', 'studio_episode_upload', 'tamanina_space', 'CORR-PREV-3', 'COMPLETED', ?, ?, ?)`)
      .run(JSON.stringify({
        outcome: 'qa_recheck_pending',
        external_id: null,
        script_sha256: scriptHash,
        kill_epoch: 0,
        run_id: '53076319602',
        qa_recovery: { mode: 'qa_recheck_only', cycle: 3, recheck_cycles: 3, remediation_cycles: 0 },
      }), oldEscIso, oldEscIso);

    const claim = await claimStudioEpisode(
      DB,
      { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: deploySha },
      {
        channelId: 'tamanina_space',
        episodeId: 'EP-MORNING-OK',
        runId: '53099999999',
        runAttempt: 1,
        deploySha,
        expectedScriptJson: scriptJson,
      },
    );
    assert.equal(claim.ok, true, `Revived morning Short claim must succeed after 3 prior technical rechecks: ${JSON.stringify(claim)}`);
  } finally {
    sql.close();
  }
});
