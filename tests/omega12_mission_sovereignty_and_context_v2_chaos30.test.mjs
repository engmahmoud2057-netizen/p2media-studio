import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseChannelMissionContract,
  buildMissionScoutQueries,
  buildChannelMissionDirective,
  resolveDynamicVersePolicy,
} from '../functions/_domain/channel/mission-contract-policies.js';
import {
  KHALID_CRITIC_RESPONSE_SCHEMA,
  projectScopedContext,
  buildNarrativeFingerprint,
  quantizeEmbeddingToInt8Base64,
  cosineInt8Quantized,
  computeHybridRrfRank,
  filterActiveBiTemporalLessons,
} from '../functions/_domain/context/scoped-context-projector.js';
import {
  selectDailyScoutQueries,
  isCompetitorVideoEligibleForChannel,
} from '../functions/_domain/analytics/competitor-scout-policies.js';
import { stageKey } from '../functions/_domain/workday/workday-policies.js';
import { versePolicy } from '../functions/_studio-remediation.js';
import { rankCandidatesHybridSemantic } from '../functions/_infrastructure/providers/neural-embeddings-gateway.js';
import { runCouncilCriticPass } from '../functions/_application/analytics/competitor-scout-use-cases.js';
import { createChannelOnboardingProject } from '../functions/_channel-factory.js';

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

test('Chaos #30.1: Mission Contract drives open Hasanat scouting on tamanina_space AND pure English Physics scouting on new channels (zero Rizq leak)', () => {
  const tamaninaMission = parseChannelMissionContract({
    id: 'tamanina_space',
    name: 'مساحة طمأنينة',
    default_dialect: 'egyptian',
    country_code: 'EG',
    character_bible_json: JSON.stringify({
      mission_contract: {
        core_goal_ar: 'كسب الحسنات والأجر الجاري بكل أبواب الخير والحياة والعلم والسيرة والأخلاق بدون التقيد بقالب الرزق',
        language: 'ar',
        region: 'EG',
        verse_policy: 'OPTIONAL',
      },
    }),
  });
  const tamQueries = selectDailyScoutQueries('2027-01-01', [], { missionContract: tamaninaMission });
  assert.equal(tamQueries.length, 3);
  assert.equal(tamQueries.some((q) => q.includes('سر النجاح والرزق')), false, 'Open Hasanat mission must NOT be trapped in hardcoded Rizq query');
  assert.match(buildChannelMissionDirective(tamaninaMission), /كسب الحسنات والأجر الجاري/);

  const physicsMission = parseChannelMissionContract({
    id: 'physics_en',
    name: 'Quantum Sparks',
    default_dialect: 'english',
    country_code: 'US',
    character_bible_json: JSON.stringify({
      mission_contract: {
        core_goal_ar: 'Explain counterintuitive physics and universe mysteries visually in English Shorts',
        language: 'en',
        region: 'US',
        verse_policy: 'DISABLED',
        open_exploration_pillars: [
          'quantum mechanics paradox explained visually',
          'black hole physics mind blowing fact',
          'everyday physics mystery explained',
        ],
      },
    }),
  });
  const physQueries = buildMissionScoutQueries({ missionContract: physicsMission, dateStr: '2027-01-01' });
  assert.equal(physQueries.length, 3);
  assert.equal(physQueries.every((q) => /[A-Za-z]{4,}/.test(q) && !/[\u0600-\u06FF]/.test(q)), true, 'English channel must get pure English scout queries');
  assert.equal(
    isCompetitorVideoEligibleForChannel(
      { title: 'Why Time Slows Down Near Black Holes', channel_title: 'Physics Lab', description: 'Relativity explained' },
      { channelId: 'physics_en', language: physicsMission.language, strictCreedGuard: physicsMission.strict_creed_guard },
    ).eligible,
    true,
  );
  assert.equal(resolveDynamicVersePolicy('physics_en', { mission_contract: { verse_policy: 'DISABLED' } }), 'DISABLED');
  assert.equal(versePolicy('physics_en', { mission_contract: { verse_policy: 'DISABLED' } }), 'DISABLED');
  assert.equal(versePolicy('tamanina_space'), 'OPTIONAL');
});

test('Chaos #30.2: _channel-factory persists full mission_contract (English/US or Arabic/Hasanat) without hardcoded Charon lock', async () => {
  const { sql, DB } = makeMemoryD1();
  try {
    const res = await createChannelOnboardingProject({ DB }, {
      ideaAr: 'Visual English physics experiments and counterintuitive laws of nature',
      coreGoalAr: 'Make people fall in love with physics through 30-second visual experiments',
      language: 'en',
      region: 'US',
      dialect: 'english',
      versePolicy: 'DISABLED',
      scheduleHourCairo: 14,
      skipLlm: true,
    });
    const createdChannelId = res?.channel_id || res?.project?.channel_id;
    assert.ok(createdChannelId, 'New channel must be created');
    const row = sql.prepare('SELECT country_code, default_dialect, character_bible_json FROM creator_channels WHERE id = ?').get(createdChannelId);
    assert.equal(row.country_code, 'US');
    assert.equal(row.default_dialect, 'english');
    const bible = JSON.parse(row.character_bible_json);
    assert.equal(bible.mission_contract.language, 'en');
    assert.equal(bible.mission_contract.region, 'US');
    assert.equal(bible.mission_contract.verse_policy, 'DISABLED');
    assert.equal(bible.mission_contract.schedule_hour_cairo, 14);
    assert.equal(bible.characters[0].locked_voice, null, 'New channel narrator must NOT be hardcoded to Charon');
  } finally {
    sql.close();
  }
});

test('Chaos #30.3: stageKey & execute-workday-use-cases support multi-channel parameterization with 100% tamanina_space backward compatibility', () => {
  assert.equal(stageKey('2027-01-01', true), 'founder-live-workday:tamanina_space:2027-01-01');
  assert.equal(stageKey('2027-01-01', false), 'founder-public-workday:tamanina_space:2027-01-01');
  assert.equal(stageKey('2027-01-01', true, 'physics_en'), 'founder-live-workday:physics_en:2027-01-01');

  const wdSrc = fs.readFileSync(path.resolve('functions/_application/workday/execute-workday-use-cases.js'), 'utf8');
  assert.match(wdSrc, /queueVerifiedFounderPublicWorkday\(env,\{channelId='tamanina_space'/);
  assert.match(wdSrc, /executePublicWorkdayCloudStage\(env,\{channelId='tamanina_space'/);
  assert.equal(wdSrc.includes("WHERE c.id='tamanina_space'"), false, 'SQL channel filter must be parameterized');
});

test('Chaos #30.4: projectScopedContext ALWAYS emits valid JSON under budget (zero broken JSON.stringify.slice)', () => {
  const huge = {
    employee_id: 'AGT-03',
    summary: 'تحليل شامل للأداء الحقيقي للقناة '.repeat(60),
    lessons: Array.from({ length: 20 }, (_, i) => ({ id: `L-${i}`, text: `قاعدة تفصيلية رقم ${i} `.repeat(25) })),
    extra_blob: 'بيانات طويلة جداً '.repeat(120),
  };
  const out = projectScopedContext(huge, { maxChars: 900, maxArrayItems: 4, maxLeafChars: 160 });
  assert.ok(out.length <= 900, `Projected JSON must stay <= 900 chars, got ${out.length}`);
  const parsed = JSON.parse(out); // MUST NEVER THROW!
  assert.equal(parsed.employee_id, 'AGT-03');
  assert.ok(Array.isArray(parsed.lessons) && parsed.lessons.length <= 4);

  const tgSrc = fs.readFileSync(path.resolve('functions/_application/telegram/handle-human-director-message-use-case.js'), 'utf8');
  assert.equal(tgSrc.includes('JSON.stringify(rCtx || {}).slice(0, 1400)'), false, 'Broken JSON slice in Telegram delegation must be gone');
});

test('Chaos #30.5: Narrative Fingerprint + 256-dim Int8 Quantized bge-m3 + Hybrid RRF catches twins (~344B) and fails open offline', async () => {
  const vecA = Array.from({ length: 1024 }, (_, i) => Math.sin(i * 0.17));
  const vecB = Array.from({ length: 1024 }, (_, i) => Math.sin(i * 0.17) + 0.02);
  const vecC = Array.from({ length: 1024 }, (_, i) => Math.cos(i * 0.31));
  const qA = quantizeEmbeddingToInt8Base64(vecA, 256);
  const qB = quantizeEmbeddingToInt8Base64(vecB, 256);
  const qC = quantizeEmbeddingToInt8Base64(vecC, 256);

  assert.ok(qA.length <= 360, `256-dim Int8 Base64 must stay ~344 bytes, got ${qA.length}`);
  assert.ok(cosineInt8Quantized(qA, qB) > 0.98, 'Near-identical vectors must keep >0.98 quantized cosine');
  assert.ok(cosineInt8Quantized(qA, qC) < 0.25, 'Orthogonal vectors must stay low cosine');

  const fpWorkshop = buildNarrativeFingerprint({
    title_ar: 'غلطة في الورشة كشفت رزق مستخبي وطمأنينة القلب',
    topic_ar: 'عامل نجارة يخطئ في قص الخشب',
  });
  assert.equal(fpWorkshop.concrete_tokens.includes('رزق'), false, 'Generic niche word رزق must be stripped to prevent false positives');
  assert.ok(fpWorkshop.concrete_tokens.includes('ورشه') || fpWorkshop.concrete_tokens.includes('نجاره'));

  // Mock Workers AI @cf/baai/bge-m3 batch embedding
  const mockAiEnv = {
    AI: {
      async run(model, payload) {
        assert.equal(model, '@cf/baai/bge-m3');
        return {
          data: payload.text.map((t) => (t.includes('ورشه') || t.includes('قطعه') || t.includes('اتقصت') ? vecA : vecC)),
        };
      },
    },
  };
  const rankedOnline = await rankCandidatesHybridSemantic(mockAiEnv, {
    queryItem: { title_ar: 'القطعة اللي اتقصت غلط طلعت أرزق من المظبوطة' },
    candidates: [
      { title_ar: 'سواق ميكروباص رجّع محفظة لصاحبها في الموقف' },
      { title_ar: 'غلطة في الورشة كشفت رزق مستخبي' },
    ],
    topK: 2,
  });
  assert.equal(rankedOnline.used_neural, true);
  assert.match(rankedOnline.matches[0].candidate.title_ar, /الورشة/, 'Neural RRF must rank paraphrased twin workshop #1 even with zero shared words');

  // Offline fail-open without env.AI
  const rankedOffline = await rankCandidatesHybridSemantic({}, {
    queryItem: { title_ar: 'مسمار في ورشة نجارة' },
    candidates: [{ title_ar: 'غلطة مسمار في ورشة نجارة قديمة' }],
    topK: 2,
  });
  assert.equal(rankedOffline.used_neural, false);
  assert.equal(rankedOffline.matches.length, 1);

  const rrfDirect = computeHybridRrfRank({
    queryText: 'مسمار ورشة نجارة',
    queryVectorB64: qA,
    candidates: [{ title_ar: 'قصة غلطة نجارة', vector_b64: qB }],
  });
  assert.equal(rrfDirect.length, 1);
});

test('Chaos #30.6: filterActiveBiTemporalLessons drops superseded/contradicted/expired rules and caps whole Core rules cleanly', () => {
  const rows = [
    { id: 'L-new', topic_key: 'duration', contradicts_id: 'L-old', lesson_ar: 'حلقات 20 ثانية تحقق 54.6% احتفاظ' },
    { id: 'L-old', topic_key: 'duration', lesson_ar: 'قاعدة قديمة: 11 ثانية أفضل' },
    { id: 'L-exp', topic_key: 'season', expires_at: '2020-01-01T00:00:00Z', lesson_ar: 'منتهية الصلاحية' },
    { id: 'L-q', topic_key: 'bad', quarantined: 1, lesson_ar: 'معزولة' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `L-ok-${i}`, topic_key: `axis_${i}`, lesson_ar: `قاعدة نشطة رقم ${i}` })),
  ];
  const active = filterActiveBiTemporalLessons(rows, { maxRules: 8, nowIso: '2026-12-31T04:00:00Z' });
  assert.equal(active.length, 8);
  assert.equal(active.some((r) => r.id === 'L-new'), true);
  assert.equal(active.some((r) => r.id === 'L-old'), false, 'Contradicted old rule MUST be suppressed');
  assert.equal(active.some((r) => r.id === 'L-exp'), false, 'Expired rule MUST be suppressed');
  assert.equal(active.some((r) => r.id === 'L-q'), false, 'Quarantined rule MUST be suppressed');
});

test('Chaos #30.7: Khalid critic uses native Gemini responseSchema, falls back on HTTP 400, and keeps full per-slot guidance (>260 chars)', async () => {
  assert.ok(KHALID_CRITIC_RESPONSE_SCHEMA.required.includes('primary_guidance_ar'));
  assert.ok(KHALID_CRITIC_RESPONSE_SCHEMA.required.includes('secondary_guidance_ar'));

  const seenBodies = [];
  const longPrimary = 'استبدل الخانة الأولى بحكاية من السيرة النبوية أو موقف أمانة حقيقي في محل ساعات بهوك بصري يبدأ في أول ثانية بعيداً تماماً عن القاهرة والوعظ المباشر وتأملات الزحام المكررة التي ظهرت في الأيام السابقة على القناة.';
  const longSecondary = 'استبدل الخانة الثانية بحقيقة علمية كونية مذهلة عن جسم الإنسان أو موقف بر والدين غير تقليدي بزاوية نفسية اجتماعية دافئة بعيداً تماماً عن التنفس والرزق والورش المهنية لضمان تنوع تام بين الحلقتين في نفس اليوم.';
  assert.ok((longPrimary.length + longSecondary.length) > 360);

  let callCount = 0;
  const mockFetch = async (_url, init) => {
    callCount += 1;
    const body = JSON.parse(init.body);
    seenBodies.push(body);
    // Simulate first call returning HTTP 400 on responseSchema -> verify automatic clean fallback without responseSchema!
    if (callCount === 1) {
      assert.ok(body.generationConfig.responseSchema, 'First Gemini critic attempt must send native responseSchema');
      return new Response(JSON.stringify({ error: { message: 'schema unsupported' } }), { status: 400 });
    }
    assert.equal(body.generationConfig.responseSchema, undefined, 'Fallback retry after HTTP 400 must omit responseSchema cleanly');
    return Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              approved: false,
              primary_verdict: 'REVISE',
              secondary_verdict: 'REVISE',
              critique_ar: 'الخانتان تدوران في قالب قديم ومكرر.',
              primary_guidance_ar: longPrimary,
              secondary_guidance_ar: longSecondary,
              banned_motifs: ['زحام القاهرة', 'التنفس', 'ورشة نجارة'],
            }),
          }],
        },
      }],
    });
  };

  const res = await runCouncilCriticPass(
    { GEMINI_API_KEY_BACKUP: 'test-bkp-key' },
    {
      channelId: 'tamanina_space',
      proposedDecision: {
        today_primary_slot: { topic_ar: 'صوت الضمير في زحام القاهرة' },
        today_secondary_slot: { topic_ar: 'نعمة التنفس التي ننساها' },
      },
      recentTitles: ['الشتا في القاهرة', 'نفس واحد… كان ممكن يكون آخر نفس'],
      fetchImpl: mockFetch,
    },
  );
  assert.equal(res.approved, false);
  assert.equal(res.primary_guidance_ar, longPrimary, 'Primary guidance must NOT be truncated at 260 chars');
  assert.equal(res.secondary_guidance_ar, longSecondary, 'Secondary guidance must NOT be truncated at 260 chars');
  assert.deepEqual(res.banned_motifs, ['زحام القاهرة', 'التنفس', 'ورشة نجارة']);
  assert.ok(res.revision_guidance_ar.length > 260, 'Synthesized revision_guidance_ar must exceed legacy 260-char cap');
});

test('The team serves the channel goal and is told to carry it to the widest audience, within its limits', () => {
  const text = buildChannelMissionDirective({ channel_name: 'قناة', core_goal_ar: 'نشر الخير' });
  assert.ok(text.indexOf('نشر الخير') < text.indexOf('لأكبر عدد من الناس'), 'the channel goal comes first');
  assert.match(text, /ولا يأتي على حساب الصدق أو الضوابط/);
});
