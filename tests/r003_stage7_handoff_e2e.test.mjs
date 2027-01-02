import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { cairoNow, detectCrossChannelContamination } from '../functions/_creator-core.js';
import { ensureAudienceIntelligenceTables } from '../functions/_audience-intelligence.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { applyFounderLiveRiskDecision, ensureLiveActivationTables } from '../functions/_omega-live-orchestrator.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/api/episodes.js';
import { measuredRequest } from '../functions/_studio-transport.js';
import {
  validateStructuredReviewerDecision,
  compileWorkdayStudioHandoff,
} from '../functions/_r003-handoff-bridge.js';
import {
  WORKDAY_TASK_CONTRACT,
  evaluateSoftStyleAnswer,
  filterScopedSegmentsR003,
} from '../functions/_r003-validation-contracts.js';

function makeSqliteD1() {
  const sql = new DatabaseSync(':memory:');
  const DB = {
    prepare(query) {
      const wrap = (args = []) => ({
        _q: query,
        _a: args,
        async first() {
          return sql.prepare(query).get(...args) || null;
        },
        async all() {
          return { results: sql.prepare(query).all(...args) };
        },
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

async function seedLiveProductionDb({ sha = 'a'.repeat(40), activeChannelEnabled = 1 } = {}) {
  const { sql, DB } = makeSqliteD1();
  sql.exec(readFileSync(new URL('../migrations/0026_studio_integrity.sql', import.meta.url), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  const cairo = cairoNow();

  sql.exec(`
    UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
    INSERT OR REPLACE INTO omega_activation_state
      (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
      VALUES ('global', 'LIVE_ADAPTIVE', 'tamanina_space', 1, 0, '${sha}', '${cairo.iso}');
    CREATE TABLE IF NOT EXISTS creator_channels (
      id TEXT PRIMARY KEY,
      name TEXT,
      handle TEXT,
      niche_ar TEXT,
      default_dialect TEXT DEFAULT 'egyptian',
      character_bible_json TEXT DEFAULT '{}',
      auto_pilot_enabled INTEGER DEFAULT 1,
      subscribers INTEGER DEFAULT 120,
      views_28d INTEGER DEFAULT 4500,
      avg_pct_viewed REAL DEFAULT 71.2,
      ctr_percent REAL DEFAULT 5.4,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS creator_meetings (
      id TEXT PRIMARY KEY,
      channel_id TEXT,
      meeting_date TEXT,
      decision_json TEXT,
      model_used TEXT,
      created_at TEXT
    );
    INSERT INTO creator_channels (id, name, handle, niche_ar, character_bible_json, auto_pilot_enabled, updated_at)
    VALUES
      ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'خواطر إيمانية هادئة', '{"religious_policy":{"verified_quran_api_only":true}}', ${activeChannelEnabled}, '${cairo.iso}'),
      ('zozo_crew', 'عائلة زوزو', '@zozo_crew', 'كوميديا', '{}', 0, '${cairo.iso}');
  `);

  const env = {
    DB,
    P2MEDIA_RUNTIME_ENV: 'production',
    CF_PAGES_COMMIT_SHA: sha,
    GEMINI_API_KEY: 'offline-fixture-gemini-key',
    P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    P2MEDIA_GEMINI_SPARE_QUOTA_CONFIRMED: 'true',
    P2MEDIA_FF_OMEGA_ENABLED: 'true',
    P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
    P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
  };
  const liveBind = await applyFounderLiveRiskDecision(DB, env, {
    commitSha: sha,
    correlationId: 'OMG-STAGE7-LIVE-BIND',
  });
  assert.equal(liveBind.ok, true);
  return { sql, DB, env, cairo, sha };
}

function seedWorkdayWith14Tasks(sql, {
  cairo,
  sha,
  wdId,
  wdCorr,
  morningPrimaryTopic = 'حكاية جار قديم علّمني معنى الصبر في الشدة',
  morningSecondaryTopic = 'هدوء القلب قبل النوم في لحظة صمت صادقة',
  task14Override = null,
  includeTask14 = true,
  kareemTask9Override = null,
} = {}) {
  const mtgId = `CMTG-PUB:tamanina_space:${cairo.date}`;
  sql.prepare(
    `INSERT OR REPLACE INTO creator_meetings (id, channel_id, meeting_date, decision_json, model_used, created_at)
     VALUES (?, 'tamanina_space', ?, ?, 'gemini-3.8-flash', ?)`
  ).run(
    mtgId,
    cairo.date,
    JSON.stringify({
      model_generated: true,
      sovereign_episode_count: 2,
      provenance: { response_id: `mtg-${wdId}`, cost_usd: 0 },
      today_primary_slot: {
        topic_ar: morningPrimaryTopic,
        approved_title_ar: 'جار قديم علّمني سر الراحة',
        verse_mode: 'REFLECTION_ONLY',
      },
      today_secondary_slot: {
        topic_ar: morningSecondaryTopic,
        verse_mode: 'REFLECTION_ONLY',
      },
    }),
    cairo.iso,
  );

  sql.prepare(
    `INSERT OR REPLACE INTO omega_idempotency_keys
      (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'COMPLETED', ?, ?, ?)`
  ).run(
    `founder-live-workday:tamanina_space:${cairo.date}:${wdId}`,
    wdCorr,
    JSON.stringify({
      workday_id: wdId,
      date: cairo.date,
      commit_sha: sha,
      sovereign_episode_count: 2,
      council: { employee_id: 'AGT-01', receipt: { response_id: `wd-council-${wdId}`, cost_usd: 0 } },
    }),
    cairo.iso,
    cairo.iso,
  );

  // Salma #2 preamble strictly > 340 chars BEFORE binding warning; task_ar stays <= 320 chars!
  const salmaPreamble = 'ملاحظة حدود البيانات الموثقة: تم فحص آخر 10 حلقات منشورة على القناة بتوقيت القاهرة وفق الأرقام المتاحة فقط في سجل القياسات الرسمية بدون أي استنتاج غير موثق أو خلط بين القنوات. تم التحقق من حداثة البيانات واستبعاد الحلقات غير المنشورة وتصنيف الأداء حسب نوع القصة والهوك البصري والتباين اللوني ومدة المشاهدة الأولية في أول ثانيتين قبل استخلاص التحذير الإلزامي التالي. ';
  assert.ok(salmaPreamble.length > 340);

  const salmaText = `${salmaPreamble}\nتحذير إلزامي من سلمى (#2): نمط «جار قديم علّمني» حقق أضعف مشاهدات وCTR في القناة (154 و14 مشاهدة مقابل 846 لـ «ثانيتين سكوت»). يجب منع قصة الجار القديم وتطبيق تباين #101820 + #F5F1E8.`;
  const khaledText = `${'تحليل مقارن لآخر أسبوعين من الأداء والاحتفاظ في السوق المصري وفحص افتتاحيات الثواني الأولى بدقة وبدون تعميم أو افتراضات خارج البيانات المتاحة. '.repeat(3)}\nنؤيد تحذير سلمى (#2) ونرفض نمط الجار القديم.`;

  const defaultKareem9 = JSON.stringify({
    decision_ar: 'القرار النهائي من كريم (#9): نعتمد تحذير سلمى (#2) وخالد (#5) ونرفض قصة «جار قديم علّمني». التعديل المعتمد للخانة الأولى: استبدالها بموضوع «ثانيتين سكوت قبل الغضب يغيّروا اليوم» مع تباين #101820 + #F5F1E8 وهوك سؤال إنساني مباشر.',
    approved_topic_ar: 'ثانيتين سكوت قبل الغضب يغيّروا اليوم',
    slot_decisions: { primary: 'APPROVE_SLOT', secondary: 'APPROVE_SLOT' },
  });

  const defaultLayla14 = JSON.stringify({
    slot: 'primary',
    workday_id: wdId,
    revision: `${wdId}-rev1`,
    verdict: 'REJECT / HOLD',
    reason_ar: 'قرار البوابة (#14): رفض تمرير الخانة الأولى — REJECT / HOLD لحين تنفيذ التعديلات التلاتة بتوع كريم (#9) على السكربت.',
  });

  const tasks = [
    [1, 'AGT-12', 'جرد تشغيل الصباح وجاهزية الموارد', 'موارد القناة ضمن الحدود الآمنة بتكلفة 0.', null, false],
    [2, 'AGT-03', 'فحص أداء الفيديوهات وتحديد الأنماط الضعيفة والناجحة', salmaText, null, false],
    [3, 'AGT-06', 'توجيه هندسة الصوت الطبيعي بدون موسيقى', 'خلفية صوتية طبيعية هادئة فقط وصفر موسيقى.', null, false],
    [4, 'AGT-13', 'مراجعة العامية المصرية ومنع افتتاحيات AI المكررة', 'عامية مصرية دافئة بدون افتتاحيات روبوتية.', null, false],
    [5, 'AGT-02', 'تقييم هوك الانتشار والاحتفاظ', khaledText, null, false],
    [6, 'AGT-09', 'تحديد أنسب توقيت نشر بتوقيت القاهرة', 'توقيت مقترح للخانة الأولى 18:30 والثانية 21:30.', null, false],
    [7, 'AGT-08', 'باقة SEO والوسوم المصرية الدقيقة', 'وسوم SEO مرتبطة بالهدوء وضبط النفس. العنوان المقترح: «ثانيتين سكوت قبل الغضب»', null, false],
    [8, 'AGT-15', 'توجيه الإخراج السينمائي وحركة الكاميرا', 'كادر سينمائي هادئ بحركة push_in وإضاءة طبيعية.', null, false],
    [9, 'AGT-01', 'القرار التنفيذي النهائي للوردية بعد المداولات', kareemTask9Override || defaultKareem9, null, true],
    [10, 'AGT-14', 'تدقيق الامتثال العام وعزل القنوات', 'تدقيق سليم بدون روابط خارجية أو خلط قنوات.', null, false],
    [11, 'AGT-02', 'مراجعة مطابقة تعديلات #9 على المسودة', 'تأكيد إزالة نمط الجار القديم والالتزام بالهوك المباشر.', null, false],
    [12, 'AGT-04', 'مسودة مبدئية قبل التعديلات التلاتة', 'مسودة مبدئية مسجلة للمقارنة.', null, false],
    [13, 'AGT-05', 'مواصفة التصميم النهائية والغلاف', 'مواصفة يارا (#13): خلفية نظيفة #101820 ونص #F5F1E8 وتباين عالٍ بدون زحام.', null, false],
  ];
  if (includeTask14) {
    const t14 = task14Override || {
      text: defaultLayla14,
      slot: 'primary',
      taskAr: 'بوابة الجودة النهائية والتحقق من تعديلات #9 على الخانة الأولى',
    };
    tasks.push([14, 'AGT-11', t14.taskAr, t14.text, t14.slot, false]);
  }

  for (const [ord, role, taskAr, textAr, slot, review] of tasks) {
    assert.ok(taskAr.length <= WORKDAY_TASK_CONTRACT.max_task_chars, `Task #${ord} definition must stay <=320 chars`);
    const id = `OMG-TSK-${wdId}-${ord}-${role}`;
    sql.prepare(
      `INSERT INTO omega_tasks
        (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES (?, 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 1, 0, 2, ?, ?, '', ?, ?)`
    ).run(
      id,
      wdCorr,
      JSON.stringify({
        task_id: id,
        ordinal: ord,
        owner_role_id: role,
        task_ar: taskAr,
        slot,
        review,
        artifact: {
          employee_id: role,
          text_ar: textAr,
          receipt: { response_id: `rcpt-${wdId}-${ord}`, cost_usd: 0, provider: 'google_gemini', model: 'gemini-3.8-flash' },
        },
      }),
      cairo.iso,
      cairo.iso,
    );
  }
}

function makeFakeEpisodeJson({ title, topic, hook }) {
  return {
    format: 'short',
    topic_ar: topic,
    release_decision: 'APPROVE',
    title_ar: title,
    hook_ar: hook,
    description_ar: 'خاطرة مصرية دافئة وهادئة.\n#مساحة_طمأنينة #طمأنينة #shorts',
    pinned_comment_ar: 'شاركنا رأيك وصلِّ على النبي ﷺ في التعليقات',
    sharia_review: { passed: true, notes_ar: 'تأمل إنساني هادئ خالٍ من المخالفات وبدون موسيقى' },
    script: {
      verse_mode: 'REFLECTION_ONLY',
      surah_ayah_ref: null,
      production_engine: 'engine_d_hybrid',
      graphic_style: 'editorial_luxury',
      layout_style: 'editorial_luxury',
      thumbnail_style: 'modern_minimal_clean',
      thumbnail_hook_ar: 'ثانيتين سكوت',
      palette: { bg: '#101820', accent: '#E6C27A', text: '#F5F1E8' },
      scenes: [
        {
          scene_role: 'hook',
          character_id: 'tamanina_narrator',
          locked_voice: 'Charon',
          is_quran_recitation: false,
          visual_source: 'stock_footage',
          stock_query_en: 'calm dusk city window warm light',
          on_screen_title_ar: 'ثانيتين سكوت',
          voiceover: hook,
        },
        {
          scene_role: 'reflection',
          character_id: 'tamanina_narrator',
          locked_voice: 'Charon',
          is_quran_recitation: false,
          visual_source: 'flux_ai_scenic',
          flux_prompt_en: 'clean minimal dark slate room with warm golden dawn sunlight',
          on_screen_title_ar: 'لحظة وعي',
          voiceover: 'لحظة هدوء واحدة قبل الكلام بتغير رد فعلك وتحفظ لك سلامك الداخلي.',
        },
        {
          scene_role: 'closing_reflection',
          character_id: 'tamanina_narrator',
          locked_voice: 'Charon',
          is_quran_recitation: false,
          visual_source: 'motion_board',
          motion_mode: 'arabic_kinetic_typography',
          on_screen_title_ar: 'هدوء القلب',
          voiceover: 'اختار الصمت الواعي ثانيتين قبل الرد، وشاركنا تجربتك وصلِّ على النبي في التعليقات.',
        },
      ],
    },
  };
}

test('Stage 7 Mandatory Pair 1 (Real Entrypoint): 14-task D1 fixture with scoped Layla #14 REJECT / HOLD & Arabic refusal blocks primary (0 writer/fallback/render calls + visible reason) while independent secondary progresses cleanly', async (t) => {
  const { sql, env, cairo, sha } = await seedLiveProductionDb();
  try {
    const wdId = 'WD-STAGE7-PAIR1';
    const wdCorr = 'CORR-STAGE7-PAIR1';
    seedWorkdayWith14Tasks(sql, { cairo, sha, wdId, wdCorr });

    // Verify all 14 tasks actually persisted in SQLite D1
    const persistedCount = sql.prepare(`SELECT COUNT(*) AS cnt FROM omega_tasks WHERE correlation_id = ?`).get(wdCorr).cnt;
    assert.equal(persistedCount, 14, 'All 14 tasks must persist in D1');

    const writerRequests = [];
    const reviewRequests = [];
    const unexpectedUrls = [];

    t.mock.method(globalThis, 'fetch', async (url, init) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        const bodyStr = String(init?.body || '');
        if (bodyStr.includes('revision_items مصفوفة')) {
          reviewRequests.push({ url: u, body: bodyStr });
          return Response.json({
            responseId: `rev-${reviewRequests.length}`,
            candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'مراجعة هاجر سليمة للخانة الثانية' }) }] } }],
            usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40, totalTokenCount: 160 },
          });
        }
        writerRequests.push({ url: u, body: bodyStr });
        const ep = makeFakeEpisodeJson({
          title: 'لحظة هدوء قبل النوم تصفي بالك بالكامل',
          topic: 'هدوء القلب قبل النوم في لحظة صمت صادقة',
          hook: 'ليه دماغك بتفتكر كل الهموم أول ما تحط راسك على المخدة؟',
        });
        return Response.json({
          responseId: `writer-${writerRequests.length}`,
          candidates: [{ content: { parts: [{ text: JSON.stringify(ep) }] } }],
          usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 420, totalTokenCount: 1020 },
        });
      }
      if (u.includes('suggestqueries.google.com')) {
        return Response.json(['', ['هدوء القلب', 'طمأنينة قبل النوم']]);
      }
      unexpectedUrls.push(u);
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    });

    const result = await measuredRequest(env, () => releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space',
      workdayId: wdId,
      slots: ['primary', 'secondary'],
      missingOnly: true,
    }));

    assert.equal(unexpectedUrls.length, 0, `Unexpected network calls: ${JSON.stringify(unexpectedUrls)}`);
    const primaryRes = result.released.find((r) => r.slot === 'primary');
    const secondaryRes = result.released.find((r) => r.slot === 'secondary');

    // Primary MUST be held with visible slot-bound reason and ZERO writer/fallback calls!
    assert.ok(primaryRes, 'Primary result entry must exist');
    assert.equal(primaryRes.rejected, true);
    assert.equal(primaryRes.status, 'HOLD_FOR_PRODUCTION_RELEASE');
    assert.equal(primaryRes.decided_by, 'AGT-11');
    assert.equal(primaryRes.blocking_ordinal, 14);
    assert.match(String(primaryRes.reason_ar || ''), /رفض تمرير الخانة الأولى|REJECT \/ HOLD/, 'Held primary slot must carry visible reason tied to task #14');

    // Independent eligible secondary slot MUST progress cleanly!
    assert.ok(secondaryRes?.episode_id, `Secondary independent slot must progress, got ${JSON.stringify(secondaryRes)}`);
    assert.equal(secondaryRes.publish_status, 'ypp_approved_ready_to_render');

    // Exactly 1 writer call (ONLY for secondary; 0 for held primary, 0 fallback calls!)
    assert.equal(writerRequests.length, 1, `Expected exactly 1 writer call (secondary only), got ${writerRequests.length}`);
    assert.doesNotMatch(writerRequests[0].body, /مقترح المجلس غير الملزم primary/, 'Held primary slot must NEVER reach writer');
    assert.match(writerRequests[0].body, /secondary/, 'Only secondary slot may reach writer');

    // Zero creator_episodes committed for primary; exactly 1 for secondary
    const episodes = sql.prepare(`SELECT id, script_json FROM creator_episodes WHERE channel_id = 'tamanina_space'`).all();
    assert.equal(episodes.length, 1);
    assert.equal(JSON.parse(episodes[0].script_json).workday_provenance.slot, 'secondary');
  } finally {
    sql.close();
  }
});

test('Stage 7 Mandatory Pair 2 (Real Entrypoint): Distinct approved revision resolves earlier #14 rejection, captures serialized writer HTTP payload proving Salma #2 post-320 warning, Kareem #9 edited topic, references, no stale morning topic win, and exact exposure manifest match', async (t) => {
  const { sql, env, cairo, sha } = await seedLiveProductionDb();
  try {
    await ensureAudienceIntelligenceTables(env.DB);
    // 1) Earlier held workday revision (WD-REV1) exists in history
    seedWorkdayWith14Tasks(sql, { cairo, sha, wdId: 'WD-STAGE7-REV1', wdCorr: 'CORR-REV1' });

    // 2) Distinct approved revision (WD-STAGE7-REV2) explicitly resolves #14 while keeping active constraints & Kareem #9 edit!
    const wdId2 = 'WD-STAGE7-REV2';
    const wdCorr2 = 'CORR-REV2';
    seedWorkdayWith14Tasks(sql, {
      cairo,
      sha,
      wdId: wdId2,
      wdCorr: wdCorr2,
      task14Override: {
        slot: 'primary',
        taskAr: 'اعتماد المراجعة النهائية بعد تطبيق التعديلات التلاتة من #9',
        text: JSON.stringify({
          slot: 'primary',
          workday_id: wdId2,
          revision: 'WD-STAGE7-REV2-rev2',
          resolves_revision: 'WD-STAGE7-REV1-rev1',
          decision: 'APPROVE_SLOT',
          notes_ar: 'تم التحقق من تطبيق التعديلات التلاتة من #9 وإغلاق رفض النسخة السابقة؛ تحذير سلمى (#2) وتعديل كريم (#9) ساريان.',
        }),
      },
    });

    const capturedWriterBodies = [];
    const capturedReviewBodies = [];

    t.mock.method(globalThis, 'fetch', async (url, init) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        const bodyStr = String(init?.body || '');
        if (bodyStr.includes('revision_items مصفوفة')) {
          capturedReviewBodies.push(bodyStr);
          return Response.json({
            responseId: `rev-r2-${capturedReviewBodies.length}`,
            candidates: [{ content: { parts: [{ text: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'مطابق لقرار #9 وتحذير #2' }) }] } }],
            usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 40, totalTokenCount: 240 },
          });
        }
        capturedWriterBodies.push(bodyStr);
        const ep = makeFakeEpisodeJson({
          title: 'ثانيتين سكوت قبل الغضب يغيّروا يومك كله',
          topic: 'ثانيتين سكوت قبل الغضب يغيّروا اليوم',
          hook: 'جرّبت تسكت ثانيتين بس قبل ما ترد وإنت متعصب؟',
        });
        ep.script.tested_lesson = { id: '', lesson_ar: 'ابدأ بسؤال مباشر عن موقف شخصي', from: 'سلمى' };
        return Response.json({
          responseId: `writer-r2-${capturedWriterBodies.length}`,
          candidates: [{ content: { parts: [{ text: JSON.stringify(ep) }] } }],
          usageMetadata: { promptTokenCount: 820, candidatesTokenCount: 450, totalTokenCount: 1270 },
        });
      }
      if (u.includes('suggestqueries.google.com')) {
        return Response.json(['', ['ضبط الغضب', 'ثانيتين سكوت']]);
      }
      throw new Error(`R003_LIVE_EGRESS_BLOCKED:${u}`);
    });

    const res = await measuredRequest(env, () => releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space',
      workdayId: wdId2,
      slots: ['primary'],
      missingOnly: true,
    }));

    assert.equal(res.ok, true);
    const primaryRes = res.released.find((r) => r.slot === 'primary');
    assert.ok(primaryRes?.episode_id, `Approved revision must dispatch and commit primary episode, got ${JSON.stringify(primaryRes)}`);
    assert.equal(capturedWriterBodies.length, 1);

    // Inspect the EXACT serialized HTTP request captured at the fake transport boundary!
    const serializedRequest = JSON.parse(capturedWriterBodies[0]);
    const dispatchedPromptText = serializedRequest.contents[0].parts[0].text;

    assert.match(dispatchedPromptText, /154 و14 مشاهدة مقابل 846/, 'Serialized writer request MUST contain Salma #2 binding warning after char 320');
    assert.match(dispatchedPromptText, /مقترح المجلس غير الملزم primary: ثانيتين سكوت قبل الغضب يغيّروا اليوم/, 'Kareem #9 edited topic MUST override stale morning council topic');
    assert.doesNotMatch(dispatchedPromptText, /مقترح المجلس غير الملزم primary: حكاية جار قديم/, 'Superseded morning topic MUST NOT win as active slot topic');
    assert.doesNotMatch(dispatchedPromptText, /العنوان المعتمد نهائياً من AGT-08.*جار قديم علّمني سر الراحة/, 'Superseded morning approved_title_ar MUST NOT leak after workday override');
    assert.match(dispatchedPromptText, /#2 AGT-03/, 'Source reference #2 MUST be present');
    assert.match(dispatchedPromptText, /#9 AGT-01/, 'Source reference #9 MUST be present');
    assert.match(dispatchedPromptText, /#13 AGT-05/, 'Source reference #13 MUST be present');

    assert.match(dispatchedPromptText, /اقترحوا درساً جديداً واحداً/);
    const { tested_lesson: lesson } = JSON.parse(sql.prepare('SELECT script_json FROM creator_episodes WHERE id = ?').get(primaryRes.episode_id).script_json);
    assert.match(lesson.id, /^LES-/);
    assert.equal(lesson.lesson_ar, 'ابدأ بسؤال مباشر عن موقف شخصي');

    // Exposure manifest stored with the committed episode MUST match the dispatched payload
    const savedEp = sql.prepare(`SELECT script_json FROM creator_episodes WHERE id = ?`).get(primaryRes.episode_id);
    const savedScript = JSON.parse(savedEp.script_json);
    const manifest = savedScript.workday_provenance.handoff_exposure_manifest;
    assert.equal(manifest.slot, 'primary');
    assert.equal(manifest.total_tasks_seen, 14);
    assert.equal(manifest.critical_tasks_dropped, 0);
    assert.equal(manifest.topic_source, 'workday_override');
    assert.ok(manifest.tasks_included_ordinals.includes(2));
    assert.ok(manifest.tasks_included_ordinals.includes(9));
    assert.ok(manifest.tasks_included_ordinals.includes(13));
    assert.ok(manifest.tasks_included_ordinals.includes(14));

    // Post-draft reviewer (Hajar AGT-07) captured request MUST also contain Salma #2 & Kareem #9 context
    assert.equal(capturedReviewBodies.length, 1);
    const reviewPromptText = JSON.parse(capturedReviewBodies[0]).contents[0].parts[0].text;
    assert.match(reviewPromptText, /154 و14 مشاهدة مقابل 846/);
    assert.match(reviewPromptText, /ثانيتين سكوت قبل الغضب يغيّروا اليوم/);
  } finally {
    sql.close();
  }
});

test('Stage 7 Binding Provider-Limit Hold (Real Entrypoint): When binding instructions exceed provider limit, slot holds visibly with remediation and makes ZERO writer calls', async (t) => {
  const { sql, env, cairo, sha } = await seedLiveProductionDb();
  try {
    const wdId = 'WD-STAGE7-OVERFLOW';
    seedWorkdayWith14Tasks(sql, {
      cairo,
      sha,
      wdId,
      wdCorr: 'CORR-OVERFLOW',
      task14Override: {
        slot: 'primary',
        taskAr: 'مراجعة نهائية',
        text: JSON.stringify({ slot: 'primary', decision: 'APPROVE_SLOT', notes_ar: 'معتمد' }),
      },
    });

    let outboundCalls = 0;
    t.mock.method(globalThis, 'fetch', async () => {
      outboundCalls += 1;
      throw new Error('R003_UNEXPECTED_WRITER_CALL_ON_BINDING_OVERFLOW');
    });

    const tightEnv = { ...env, R003_MAX_BINDING_CHARS: '450' };
    const res = await releaseEpisodesFromCompletedWorkday(tightEnv, {
      channelId: 'tamanina_space',
      workdayId: wdId,
      slots: ['primary'],
      missingOnly: true,
    });

    assert.equal(outboundCalls, 0, 'Binding overflow MUST hold BEFORE calling any writer or fallback');
    const primaryRes = res.released.find((r) => r.slot === 'primary');
    assert.equal(primaryRes.rejected, true);
    assert.equal(primaryRes.status, 'HOLD_FOR_PRODUCTION_RELEASE');
    assert.equal(primaryRes.code, 'BINDING_CONTEXT_EXCEEDS_PROVIDER_LIMIT');
    assert.ok(primaryRes.reason_ar && primaryRes.required_remediation_ar, 'Hold must include visible reason and remediation');
  } finally {
    sql.close();
  }
});

test('Stage 7 Structured Verdict Security: quoted, negated, contradictory, malformed, unknown, foreign-scope, and stale-revision approvals ALL fail closed as REVIEW_REQUIRED', () => {
  const ctx = {
    role: 'AGT-11',
    expectedTenant: 'p2media',
    expectedChannel: 'tamanina_space',
    expectedWorkdayId: 'WD-CURRENT',
    expectedSlot: 'primary',
    expectedRevision: 'rev-2',
  };

  const mustFailClosed = [
    ['bare keyword prose', 'APPROVE'],
    ['quoted approval phrase', 'قال الكاتب في مسودته "APPROVE" لكن القرار الفعلي غير مكتمل'],
    ['negated approval Arabic', 'قرار البوابة: ليس APPROVE ولا نعتمد هذه النسخة حالياً'],
    ['contradictory passed=false', JSON.stringify({ decision: 'APPROVE', passed: false, revision: 'rev-2' })],
    ['contradictory revision_items', JSON.stringify({ decision: 'APPROVE', revision_items: ['أصلح الهوك'], revision: 'rev-2' })],
    ['foreign tenant', JSON.stringify({ decision: 'APPROVE_SLOT', tenant_id: 'other_tenant', channel_id: 'tamanina_space', revision: 'rev-2' })],
    ['foreign channel', JSON.stringify({ decision: 'APPROVE_SLOT', channel_id: 'zozo_crew', revision: 'rev-2' })],
    ['stale workday', JSON.stringify({ decision: 'APPROVE_SLOT', workday_id: 'WD-OLD', revision: 'rev-2' })],
    ['stale revision', JSON.stringify({ decision: 'APPROVE_SLOT', workday_id: 'WD-CURRENT', revision: 'rev-1' })],
    ['missing revision binding', JSON.stringify({ decision: 'APPROVE_SLOT', workday_id: 'WD-CURRENT' })],
    ['unknown token', JSON.stringify({ decision: 'MAYBE_LATER', revision: 'rev-2' })],
    ['malformed empty', ''],
  ];

  for (const [label, payload] of mustFailClosed) {
    const check = validateStructuredReviewerDecision(payload, ctx);
    assert.equal(check.approved, false, `Case "${label}" MUST NOT grant approval, got ${JSON.stringify(check)}`);
    assert.equal(check.ok, false);
  }

  // Exact matching authorized structured revision approval MUST pass
  const valid = validateStructuredReviewerDecision(
    JSON.stringify({
      tenant_id: 'p2media',
      channel_id: 'tamanina_space',
      workday_id: 'WD-CURRENT',
      slot: 'primary',
      revision: 'rev-2',
      decision: 'APPROVE_SLOT',
    }),
    ctx,
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.approved, true);
  assert.equal(valid.action, 'APPROVE_SLOT');
});

test('Stage 7 Exact Boundary Matrix (149/150/151/160 and 319/320/321 with Arabic, diacritics, URLs, emoji) — units documented, soft targets never trigger retries, chars not conflated with tokens', () => {
  // Unit: JavaScript String.prototype.length (UTF-16 code units), distinct from Unicode codepoints ([...s].length) and estimated tokens.
  const buildToUtf16Length = (prefix, targetLen) => {
    let s = prefix;
    while (s.length < targetLen) s += 'م';
    return s.slice(0, targetLen);
  };

  // 1) Soft style target matrix: 149 / 150 / 151 / 160 with Arabic diacritics, URL, and emoji (UTF-16 surrogate pair = 2 code units, 1 codepoint!)
  const richPrefix = 'تأمُّلٌ هادئٌ 🌙 تفاصيل https://example.test/p ';
  for (const len of [149, 150, 151, 160]) {
    const sample = buildToUtf16Length(richPrefix, len);
    assert.equal(sample.length, len, `UTF-16 length check for ${len}`);
    assert.ok([...sample].length < sample.length, 'Emoji surrogate pair proves UTF-16 code units != codepoints');
    const styleRes = evaluateSoftStyleAnswer(sample, { softMaxChars: 150 });
    assert.equal(styleRes.ok, true, `Soft style target at ${len} chars MUST be accepted`);
    assert.equal(styleRes.paid_regeneration_required, false, `Soft style target at ${len} chars MUST NEVER trigger automatic retry`);
    assert.equal(styleRes.advisories.length > 0, len > 150);
  }

  // 2) Task-definition contract boundary: 319 / 320 / 321 (owner: WORKDAY_TASK_CONTRACT in _r003-validation-contracts.js)
  const taskPrefix = 'مُهمَّةٌ إبداعيةٌ 🎬 مراجعة https://example.test/spec ';
  const len319 = buildToUtf16Length(taskPrefix, 319);
  const len320 = buildToUtf16Length(taskPrefix, 320);
  const len321 = buildToUtf16Length(taskPrefix, 321);
  assert.equal(len319.length <= WORKDAY_TASK_CONTRACT.max_task_chars, true);
  assert.equal(len320.length <= WORKDAY_TASK_CONTRACT.max_task_chars, true);
  assert.equal(len321.length <= WORKDAY_TASK_CONTRACT.max_task_chars, false);

  // 3) Handoff compiler reports chars and estimated_tokens separately (never conflating them)
  const compiled = compileWorkdayStudioHandoff({
    completedTasks: [{ id: 'T1', data: { ordinal: 1, owner_role_id: 'AGT-03', task_ar: len320, artifact: { employee_id: 'AGT-03', text_ar: 'نتيجة طويلة '.repeat(80) } } }],
  });
  assert.ok(compiled.exposure_manifest.brief_chars > compiled.exposure_manifest.estimated_tokens, 'Char count and estimated token count must remain distinct units');
});

test('Stage 7 Scope Isolation: benign foreign memory row (no suspicious words) is dropped & audited without logging raw text; disabled tenant blocked on real entrypoint; Arabic "بندقّ" does not false-block', async () => {
  // 1) Benign foreign row with ZERO suspicious words dropped & audited without raw text echo
  const benignForeignText = 'درس تشغيل عادي جداً حول تحسين الإضاءة الصباحية في الاستوديو.';
  const handoff = compileWorkdayStudioHandoff({
    tenantId: 'p2media',
    channelId: 'tamanina_space',
    completedTasks: [{ id: 'T1', data: { ordinal: 1, owner_role_id: 'AGT-04', task_ar: 'مهمة', artifact: { employee_id: 'AGT-04', text_ar: 'مخرج سليم' } } }],
    memoryCandidates: [
      { memory_id: 'MEM-FOREIGN-BENIGN', tenant_id: 'p2media', channel_id: 'biz_other_clean', lesson_ar: benignForeignText },
      { memory_id: 'MEM-LOCAL-OK', tenant_id: 'p2media', channel_id: 'tamanina_space', lesson_ar: 'درس محلي معتمد للقناة.' },
    ],
  });
  assert.equal(handoff.exposure_manifest.scoped_memory_quarantined_count, 1);
  assert.equal(handoff.scoped_memory_manifest.quarantined[0].memory_id, 'MEM-FOREIGN-BENIGN');
  assert.equal(JSON.stringify(handoff.scoped_memory_manifest).includes(benignForeignText), false, 'Audit log must NOT echo raw foreign text');

  // 2) Disabled tenant (auto_pilot_enabled=0) blocked on REAL releaseEpisodesFromCompletedWorkday
  const disabledCtx = await seedLiveProductionDb({ activeChannelEnabled: 0 });
  try {
    const blocked = await releaseEpisodesFromCompletedWorkday(disabledCtx.env, { channelId: 'tamanina_space' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.released.length, 0);
  } finally {
    disabledCtx.sql.close();
  }

  // 3) Common Arabic verb "بندقّ" with shadda MUST NOT block a task
  const seg = filterScopedSegmentsR003(
    [{ id: 'seg-1', channel_id: 'tamanina_space', text: 'نحن بندقّ على باب الأمل كل صباح بهدوء وطمأنينة.', mandatory: true }],
    { channelId: 'tamanina_space', foreignMarkers: ['بندق'] },
  );
  assert.equal(seg.ok, true, 'Arabic verb بندقّ with shadda must not false-trigger character marker بندق');
  assert.equal(seg.kept.length, 1);
  assert.equal(seg.skipped.length, 0);
  assert.equal(detectCrossChannelContamination('tamanina_space', 'بندقّ في التفاصيل بهدوء قبل النشر').contaminated, false);
});
