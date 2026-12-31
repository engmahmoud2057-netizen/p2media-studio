import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

import { revisionCode, MAX_REVISIONS } from '../functions/_studio-remediation.js';
import { loadLatestSalmaSelfAuditBrief } from '../functions/_application/analytics/competitor-scout-use-cases.js';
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

test('Chaos #29.1: Council D1 freshness + Khalid 0ms fast backup revision + unapplied_critic_veto binding stamp are wired', () => {
  const mtgSrc = fs.readFileSync(path.resolve('functions/_application/workday/convene-executive-meeting-use-case.js'), 'utf8');
  const pubSrc = fs.readFileSync(path.resolve('functions/_application/provider/public-workday-council-use-cases.js'), 'utf8');

  assert.match(mtgSrc, /freshD1Titles/, 'Council Round 1 must prepend fresh D1 creator_episodes titles');
  assert.match(mtgSrc, /preferFastBackup:\s*Boolean\(result\?\.failover_triggered\)/, 'Khalid revision round must skip slow SandBase when primary already failed over');
  assert.match(mtgSrc, /unapplied_critic_veto\s*=\s*true/, 'Unapplied Khalid veto must be durably stamped');
  assert.match(pubSrc, /SANDBASE_PRIOR_FAILOVER_FAST_PATH/, 'Public council must route fast Khalid revision straight to backupProposal');
});

test('Chaos #29.2: revisionCode covers ALL ANTI_REPETITION_BLOCKED sub-reasons (including same-day duplicate concept/axis) up to MAX_REVISIONS', () => {
  assert.equal(
    revisionCode({ code: 'ANTI_REPETITION_BLOCKED', reasons: ['DUPLICATE_FOCAL_CONCEPT_SAME_DAY:نفس'], revision_attempts: 0 }),
    'ANTI_REPETITION_BLOCKED',
  );
  assert.equal(
    revisionCode({ code: 'ANTI_REPETITION_BLOCKED', reasons: ['DUPLICATE_THEME_AXIS_SAME_DAY:heart_peace_and_dua'], revision_attempts: 1 }),
    'ANTI_REPETITION_BLOCKED',
  );
  assert.equal(MAX_REVISIONS, 100, 'Content revision retry cap must be 100');
  assert.equal(
    revisionCode({ code: 'ANTI_REPETITION_BLOCKED', reasons: ['DUPLICATE_FOCAL_CONCEPT_SAME_DAY:نفس'], revision_attempts: 3 }),
    'ANTI_REPETITION_BLOCKED',
  );
  assert.equal(
    revisionCode({ code: 'ANTI_REPETITION_BLOCKED', reasons: ['DUPLICATE_FOCAL_CONCEPT_SAME_DAY:نفس'], revision_attempts: MAX_REVISIONS }),
    null,
  );
});

test('Chaos #29.3: Salma self-audit brief includes live 48h published episodes from D1 so yesterday episodes are never invisible', async () => {
  const { sql, DB } = makeMemoryD1();
  sql.exec(`
    CREATE TABLE omega_forge_radar_signals (id TEXT PRIMARY KEY, radar_type TEXT, channel_id TEXT, source TEXT, signal_kind TEXT, observed_vs_predicted TEXT, score REAL, payload_json TEXT, created_at TEXT);
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, created_at TEXT);
  `);
  const nowIso = new Date().toISOString();
  sql.prepare(`INSERT INTO omega_forge_radar_signals VALUES ('FRG-SLF-T29', 'competitive_lab', 'tamanina_space', 'salma_channel_self_audit', 'channel_self_video_audit', 'OBSERVED', 90, ?, ?)`).run(
    JSON.stringify({
      winner_video_id: 'V1',
      winner_title_ar: 'حكاية جار قديم',
      winner_ctr_pct: 8.5,
      winner_avg_pct_viewed: 59.1,
      winner_visual_hook_secret_ar: 'إضاءة دافئة قريبة',
      channel_proven_win_formula_ar: 'مشهد واقعي + جمل قصيرة',
      audited_on_cairo_date: '2026-12-30',
    }),
    nowIso,
  );
  sql.prepare(`INSERT INTO creator_episodes VALUES ('EP-YEST-1', 'tamanina_space', 'نفس واحد… كان ممكن يكون آخر نفس', 'published_youtube_verified', ?)`).run(nowIso);

  const brief = await loadLatestSalmaSelfAuditBrief(DB, { channelId: 'tamanina_space', maxChars: 900 });
  assert.ok(brief?.brief_ar);
  assert.match(brief.brief_ar, /نفس واحد… كان ممكن يكون آخر نفس/, 'Salma brief must surface 48h published episode titles');
  sql.close();
});

test('Chaos #29.4: Dec-31 Exact Reproducer — Unapplied Khalid critic veto forces Studio Release to discard the rejected topic and invent a BRAND-NEW idea until approved & released!', async () => {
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
  let writerCalls = 0;
  let hajarReviews = 0;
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
    if (u.includes('suggestqueries.google.com')) return Response.json(['طمأنينة', ['قصة أمانة قصيرة']]);
    if (u === sbChatUrl) {
      sbCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      if (prompt.includes('revision_items مصفوفة') || prompt.includes('راجعي JSON الحلقة الحالية فقط')) {
        hajarReviews += 1;
        // First review rejects with revision guidance -> loop MUST continue and invent a fresh idea on Attempt 2 until approved!
        const revObj = hajarReviews === 1
          ? { decision: 'REVISE', revision_items: ['موضوع مكرر — ابتكري فكرة جديدة عن حرفة مختلفة'], notes_ar: 'ابتكري فكرة جديدة أكثر عمقاً' }
          : { decision: 'APPROVE', revision_items: [], notes_ar: 'فكرة جديدة تماماً ومعتمدة شرعياً وفنياً' };
        return Response.json({
          id: `sb-rev-${sbCalls}`,
          model: sbModel,
          choices: [{ message: { content: JSON.stringify(revObj) } }],
          usage: { prompt_tokens: 180, completion_tokens: 60, total_tokens: 240, cost: 0, cost_usd: 0 },
        });
      }
      writerCalls += 1;
      writerPrompts.push(prompt);
      const isSecondFreshIdea = writerCalls >= 2;
      const epDraft = {
        format: 'short',
        topic_ar: isSecondFreshIdea
          ? 'صانع مفاتيح عجوز رفض ينسخ مفتاح مشكوك فيه'
          : 'ساعاتي قديم رفض يغش عقرب الثواني المستخبي',
        release_decision: 'APPROVE',
        title_ar: isSecondFreshIdea
          ? 'المفتاح اللي مرضيش يتنسخ… أنقذ بيت كامل'
          : 'العقرب المستخبي… اللي أنقذ سمعة دكان كامل',
        hook_ar: 'لو زبون دفعلك الضعف في شغلانة مش مريحاك… هتوافق؟',
        description_ar: 'قصة قصيرة عن الأمانة وإتقان العمل #مساحة_طمأنينة #shorts',
        pinned_comment_ar: 'قصة توضيحية — صلِّ على النبي ﷺ في التعليقات',
        seo: {
          youtube_tags: ['إتقان العمل', 'أمانة المهنة', 'حكاية مصرية', 'طمأنينة القلب', 'قصة قصيرة'],
          youtube_hashtags: ['#مساحة_طمأنينة', '#الأمانة', '#shorts'],
        },
        sharia_review: { passed: true, notes_ar: 'منضبط شرعاً وخالٍ من التكرار' },
        script: {
          production_engine: 'engine_d_hybrid',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          palette: { bg: '#132A3A', accent: '#E6C27A', text: '#FFFFFF' },
          thumbnail_style: 'modern_minimal_clean',
          thumbnail_hook_ar: 'المفتاح المستخبي',
          scenes: [
            {
              scene_role: 'hook',
              character: 'الراوي الهادئ',
              locked_voice: 'Charon',
              visual_source: 'stock_footage',
              stock_query_en: 'vintage craftsman hands brass key workshop warm light',
              on_screen_title_ar: 'أمانة مستخبية',
              on_screen_subtitle_ar: 'لو زبون دفعلك الضعف في شغلانة مش مريحاك… هتوافق ولا ضميرك هيوقفك؟',
              voiceover: 'لو زبون دفعلك الضعف في شغلانة مش مريحاك… هتوافق ولا ضميرك هيوقفك؟',
            },
            {
              scene_role: 'story_turn',
              character: 'الراوي الهادئ',
              locked_voice: 'Charon',
              visual_source: 'stock_footage',
              stock_query_en: 'quiet old Cairo street evening lantern reflection',
              on_screen_title_ar: 'لحظة القرار',
              on_screen_subtitle_ar: 'الرجل قفل الدرج بهدوء وقاله: الرزق اللي يسرق نومي بالليل مش رزقي.',
              voiceover: 'الرجل قفل الدرج بهدوء وقاله: الرزق اللي يسرق نومي بالليل مش رزقي.',
            },
            {
              scene_role: 'payoff',
              character: 'الراوي الهادئ',
              locked_voice: 'Charon',
              visual_source: 'stock_footage',
              stock_query_en: 'hand opening wooden door warm morning sunlight',
              on_screen_title_ar: 'بركة الأمانة',
              on_screen_subtitle_ar: 'صلِّ على النبي في قلبك واعرف إن الرزق الحلال بيحرس صاحبه.',
              voiceover: 'صلِّ على النبي في قلبك واعرف إن الرزق الحلال بيحرس صاحبه.',
            },
          ],
        },
      };
      return Response.json({
        id: `sb-writer-${sbCalls}`,
        model: sbModel,
        choices: [{ message: { content: JSON.stringify(epDraft) } }],
        usage: { prompt_tokens: 400, completion_tokens: 350, total_tokens: 750, cost: 0, cost_usd: 0 },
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

    // Insert Dec-31 style meeting where Khalid explicitly rejected secondary ("نعمة التنفس التي ننساها") & revised_applied was NOT set!
    sql.prepare(
      `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
       VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'nemotron', ?)`
    ).run(
      mtgId,
      today,
      JSON.stringify({
        model_generated: true,
        provenance: { response_id: 'mtg-dec31-resp', cost_usd: 0 },
        sovereign_episode_count: 1,
        today_primary_slot: {
          topic_ar: 'نعمة التنفس التي ننساها',
          hook_ar: 'تنفسك الآن أغلى من كل ما تملك',
          verse_mode: 'REFLECTION_ONLY',
          decision: 'APPROVE_SLOT',
        },
        council_context: {
          khalid_critic_review: {
            approved: false,
            primary_verdict: 'REVISE',
            critique_ar: 'يكرر حرفياً مفهوم نفس واحد… كان ممكن يكون آخر نفس المنشورة بالأمس!',
            revision_guidance_ar: 'استبدلها بعالم مهني ملموس بعيداً عن التنفس تماماً.',
            skipped: false,
          },
        },
      }),
      new Date().toISOString(),
    );

    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-DEC31', 'COMPLETED', ?, ?, ?)`
    ).run(
      `founder-live-workday:tamanina_space:${today}`,
      JSON.stringify({
        workday_id: 'WD-956e3158-20261231',
        date: today,
        scheduledMeeting: mtgId,
        council: { receipt: { response_id: 'resp-wd-c', cost_usd: 0 } },
        artifact: { employee_id: 'AGT-01', text_ar: 'اعتماد', receipt: { response_id: 'resp-wd-a', cost_usd: 0 } },
        sovereign_episode_count: 1,
      }),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES ('founder_live_adaptive_risk:t29', 'founder_live_adaptive_risk', 'tamanina_space', 'OMG-GR-29', 'FOUNDER_RISK_ACCEPTED', ?, ?, ?)`
    ).run(JSON.stringify({ kill_epoch: 0, actor: 'founder_authenticated', commit_sha: sha }), new Date().toISOString(), new Date().toISOString());

    sql.prepare(
      `INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES ('OMG-TSK-WD29-1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'OMG-WD-DEC31', ?, '', ?, ?)`
    ).run(
      JSON.stringify({ ordinal: 1, owner_role_id: 'AGT-04', task_ar: 'نص', artifact: { employee_id: 'AGT-04', text_ar: 'مسودة', receipt: { response_id: 'resp-t29', cost_usd: 0 } } }),
      new Date().toISOString(),
      new Date().toISOString(),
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
      SANDBASE_API_KEY: 'fixture-sandbase-free-key-29',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'gem-free-test-29',
      GEMINI_API_KEY_BACKUP: 'gem-bkp-test-29',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    };
    await applyFounderLiveRiskDecision(DB, testEnv, { commitSha: sha, correlationId: 'OMG-GR-29' });
    const res = await releaseEpisodesFromCompletedWorkday(
      testEnv,
      { channelId: 'tamanina_space', workdayDate: today, slots: ['primary'], maxSlots: 1 },
    );

    assert.equal(res.ok, true, JSON.stringify(res));
    const rel = res.released.find((r) => r.slot === 'primary' && r.episode_id);
    assert.ok(rel?.episode_id, `Expected fresh replacement episode to release in the same loop, got ${JSON.stringify(res.released)}`);
    assert.equal(rel.publish_status, 'ypp_approved_ready_to_render');
    assert.match(rel.title_ar, /المفتاح اللي مرضيش يتنسخ/);
    assert.equal(writerCalls, 2, 'Should keep looping for a fresh idea when Attempt 1 is rejected until Attempt 2 succeeds!');
    assert.ok(writerPrompts.every((p) => p.includes('المقترح مرفوض. ابتكري فكرة جديدة مستقلة تماماً')), 'Every replacement pass must receive explicit fresh-idea directive');
    assert.ok(writerPrompts[0].includes('توجيه إلزامي من الناقد خالد'), 'Writer must receive Khalid exact critique & guidance');
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('Chaos #29.5: Cross-heartbeat twin-workshop guard rejects secondary checkpoint duplicating primary uncommitted workshop, reads full Khalid secondary guidance, and strips stale rejected hashtags', async () => {
  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  const sha = '8'.repeat(40);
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
    if (u.includes('suggestqueries.google.com')) return Response.json(['طمأنينة', ['قرار مالي حكيم']]);
    if (u === sbChatUrl) {
      sbCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      if (prompt.includes('revision_items مصفوفة') || prompt.includes('راجعي JSON الحلقة الحالية فقط')) {
        return Response.json({
          id: `sb-rev295-${sbCalls}`,
          model: sbModel,
          choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'فكرة مالية اجتماعية جديدة ومتميزة عن الورشة' }) } }],
          usage: { prompt_tokens: 180, completion_tokens: 55, total_tokens: 235, cost: 0, cost_usd: 0 },
        });
      }
      writerPrompts.push(prompt);
      const distinctEp = {
        format: 'short',
        topic_ar: 'قرار مالي بسيط في السوبرماركت يكشف قيمة القناعة وراحة البال',
        release_decision: 'APPROVE',
        title_ar: 'رجّع الحاجة من على الكاشير… وكسب راحة باله',
        hook_ar: 'ليه بنشتري حاجات مش محتاجينها عشان نرضي ناس مش واخدة بالها؟',
        description_ar: 'قصة توضيحية عن القناعة والقرار المالي الحكيم #مساحة_طمأنينة #القناعة #shorts',
        pinned_comment_ar: 'قصة توضيحية — صلِّ على النبي ﷺ في التعليقات',
        seo: {
          youtube_tags: ['القناعة', 'راحة البال', 'قرار مالي', 'طمأنينة القلب', 'حكاية مصرية'],
          youtube_hashtags: ['#مساحة_طمأنينة', '#القناعة', '#shorts'],
        },
        sharia_review: { passed: true, notes_ar: 'محتوى أصلي متزن ومنفصل عن الخانة الأولى' },
        script: {
          production_engine: 'engine_d_hybrid',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          font_family: 'Tajawal',
          voice_name: 'Enceladus',
          palette: { bg: '#0F2537', accent: '#64B6AC', text: '#F7FAFC' },
          thumbnail_style: 'asymmetric_editorial',
          thumbnail_hook_ar: 'رجّعها من الكاشير',
          scenes: [
            {
              scene_role: 'hook',
              character: 'الراوي الهادئ',
              locked_voice: 'Enceladus',
              visual_source: 'stock_footage',
              stock_query_en: 'quiet evening supermarket aisle warm lighting calm',
              on_screen_title_ar: 'لحظة الكاشير',
              on_screen_subtitle_ar: 'ليه بنشتري حاجات مش محتاجينها عشان نرضي ناس مش واخدة بالها؟',
              voiceover: 'ليه بنشتري حاجات مش محتاجينها عشان نرضي ناس مش واخدة بالها؟',
            },
            {
              scene_role: 'story',
              character: 'الراوي الهادئ',
              locked_voice: 'Enceladus',
              visual_source: 'stock_footage',
              stock_query_en: 'calm night walk quiet street warm streetlamp',
              on_screen_title_ar: 'قرار بسيط',
              on_screen_subtitle_ar: 'لحظة ما رجّع الحاجة للرف حس إن قلبه خفّ قبل محفظته.',
              voiceover: 'لحظة ما رجّع الحاجة للرف حس إن قلبه خفّ قبل محفظته.',
            },
            {
              scene_role: 'payoff',
              character: 'الراوي الهادئ',
              locked_voice: 'Enceladus',
              visual_source: 'stock_footage',
              stock_query_en: 'peaceful warm tea cup home table evening light',
              on_screen_title_ar: 'غنى القناعة',
              on_screen_subtitle_ar: 'صلِّ على النبي في قلبك، الغنى مش في اللي في إيدك… الغنى في اللي مش محتاج تثبته لحد.',
              voiceover: 'صلِّ على النبي في قلبك، الغنى مش في اللي في إيدك… الغنى في اللي مش محتاج تثبته لحد.',
            },
          ],
        },
      };
      return Response.json({
        id: `sb-wr295-${sbCalls}`,
        model: sbModel,
        choices: [{ message: { content: JSON.stringify(distinctEp) } }],
        usage: { prompt_tokens: 410, completion_tokens: 340, total_tokens: 750, cost: 0, cost_usd: 0 },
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

    const longKhalidGuidance = 'استبدل الخانة الأولى بعالم مهني أو موقف حركي ملموس بعيداً عن القاهرة والوعظ الذاتي (مثلاً: خطأ غير مقصود في ورشة أو مطبخ يكشف حقيقة غير متوقعة) بهوك يبدأ بفعل صادم يشد الانتباه من أول ثانية وبأسلوب سردي واقعي دافئ. واستبدل الخانة الثانية بعالم مختلف تماماً عن التنفس والنعم العامة (مثلاً: قرار مالي أو اجتماعي بسيط يكشف قيمة القناعة وراحة البال).';
    sql.prepare(
      `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
       VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'nemotron', ?)`
    ).run(
      mtgId,
      today,
      JSON.stringify({
        model_generated: true,
        provenance: { response_id: 'mtg-295', cost_usd: 0 },
        sovereign_episode_count: 2,
        today_primary_slot: { topic_ar: 'صوت الضمير في زحام القاهرة', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
        today_secondary_slot: { topic_ar: 'نعمة التنفس التي ننساها', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
        council_context: {
          khalid_critic_review: {
            approved: false,
            primary_verdict: 'REVISE',
            secondary_verdict: 'REVISE',
            critique_ar: 'الخانتان سقطتا في فخ التكرار.',
            revision_guidance_ar: longKhalidGuidance,
            skipped: false,
          },
        },
      }),
      new Date().toISOString(),
    );

    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-295', 'COMPLETED', ?, ?, ?)`
    ).run(
      `founder-live-workday:tamanina_space:${today}`,
      JSON.stringify({
        workday_id: 'WD-295',
        date: today,
        scheduledMeeting: mtgId,
        council: { receipt: { response_id: 'resp-wd295-c', cost_usd: 0 } },
        artifact: { employee_id: 'AGT-01', text_ar: 'اعتماد', receipt: { response_id: 'resp-wd295-a', cost_usd: 0 } },
        sovereign_episode_count: 2,
      }),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    // Seed old morning AGT-08 task containing rejected hashtag #صوت_الضمير (MUST NOT leak into replacement!)
    sql.prepare(
      `INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES ('OMG-TSK-295-AGT08', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'OMG-WD-295', ?, '', ?, ?)`
    ).run(
      JSON.stringify({
        ordinal: 12,
        owner_role_id: 'AGT-08',
        task_ar: 'SEO',
        artifact: {
          employee_id: 'AGT-08',
          text_ar: JSON.stringify({ youtube_tags: ['صوت الضمير', 'زحام القاهرة'], youtube_hashtags: ['#صوت_الضمير', '#زحام_القاهرة'] }),
          receipt: { response_id: 'resp-295-agt08', cost_usd: 0 },
        },
      }),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    // Seed primary's LIVE UNCOMMITTED checkpoint (carpenter workshop draft) in omega_idempotency_keys
    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'studio_workday_release', 'tamanina_space', 'OMG-PRI-295', 'RETRYABLE_ERROR', ?, ?, ?)`
    ).run(
      `studio-workday-release:tamanina_space:${today}:primary`,
      JSON.stringify({
        slot: 'primary',
        attempts: 1,
        revision_attempts: 0,
        code: 'STUDIO_STEP_INTERRUPTED',
        failure: 'REVIEW_DEFERRED',
        checkpoint: {
          resumeCount: 1,
          episode: {
            title_ar: 'غلطة في الورشة… كشفت رزق مستخبي',
            script: {
              topic_ar: 'غلطة ثانية في ورشة نجارة تكشف حقيقة غير متوقعة عن الرزق',
              font_family: 'Alexandria',
              voice_name: 'Orus',
              palette: { bg: '#2E2A22', accent: '#C98A3B', text: '#F3EAD8' },
            },
          },
        },
      }),
      new Date().toISOString(),
      new Date().toISOString(),
    );

    // Seed secondary's TWIN workshop checkpoint (matching today's live state!) — MUST be caught & replaced automatically!
    const twinDraftJson = JSON.stringify({
      format: 'short',
      topic_ar: 'خطأ غير مقصود في ورشة نجارة يكشف حقيقة عن الرزق: القطعة اللي اتقصت غلط',
      release_decision: 'APPROVE',
      title_ar: 'القطعة اللي اتقصت غلط… طلعت أرزق من المظبوطة',
      hook_ar: 'المنشار غلط في سنتيمتر واحد…',
      description_ar: 'في ورشة صغيرة',
      sharia_review: { passed: true, notes_ar: 'ok' },
      script: {
        verse_mode: 'REFLECTION_ONLY',
        surah_ayah_ref: null,
        scenes: [
          { voiceover: 'مشهد 1', on_screen_subtitle_ar: 'مشهد 1' },
          { voiceover: 'مشهد 2 صلِّ على النبي', on_screen_subtitle_ar: 'مشهد 2 صلِّ على النبي' },
        ],
      },
    });
    sql.prepare(
      `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'studio_workday_release', 'tamanina_space', 'OMG-SEC-295', 'RETRYABLE_ERROR', ?, ?, ?)`
    ).run(
      `studio-workday-release:tamanina_space:${today}:secondary`,
      JSON.stringify({
        slot: 'secondary',
        attempts: 1,
        revision_attempts: 1,
        code: 'STUDIO_STEP_INTERRUPTED',
        failure: 'REVIEW_DEFERRED',
        checkpoint: {
          resumeCount: 0,
          draft: { text: twinDraftJson, model: sbModel, dual_trace_id: 'OMG-TRC-TWIN' },
          episode: JSON.parse(twinDraftJson),
        },
      }),
      new Date().toISOString(),
      new Date().toISOString(),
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
      SANDBASE_API_KEY: 'fixture-sandbase-free-key-295',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'gem-free-test-295',
      GEMINI_API_KEY_BACKUP: 'gem-bkp-test-295',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    };
    await applyFounderLiveRiskDecision(DB, testEnv, { commitSha: sha, correlationId: 'OMG-GR-295' });

    const res = await releaseEpisodesFromCompletedWorkday(
      testEnv,
      { channelId: 'tamanina_space', workdayDate: today, slots: ['secondary'], maxSlots: 1 },
    );

    assert.equal(res.ok, true, JSON.stringify(res));
    const rel = res.released.find((r) => r.slot === 'secondary' && r.episode_id);
    assert.ok(rel?.episode_id, `Expected twin workshop to be rejected & replaced by distinct secondary episode, got ${JSON.stringify(res.released)}`);
    assert.match(rel.title_ar, /رجّع الحاجة من على الكاشير/);
    assert.ok(writerPrompts.length >= 1, 'Writer must be called to replace the twin workshop checkpoint');
    assert.ok(writerPrompts[0].includes('غلطة في الورشة… كشفت رزق مستخبي'), 'Secondary writer must see primary uncommitted checkpoint title');
    assert.ok(writerPrompts[0].includes('قرار مالي أو اجتماعي'), 'Secondary writer must see FULL Khalid guidance beyond 260 chars');
    assert.ok(writerPrompts[0].includes('Alexandria') && writerPrompts[0].includes('Orus'), 'Secondary writer must see primary font/voice in anti-clone');

    const savedRow = sql.prepare('SELECT description_ar, seo_json FROM creator_episodes WHERE id = ?').get(rel.episode_id);
    assert.equal(savedRow.description_ar.includes('#صوت_الضمير'), false, 'Stale rejected morning hashtag #صوت_الضمير must NEVER leak into replacement episode');
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});

test('Chaos #29.6: Hajar (AGT-07) receives single-slot reviewer criterion (not writer order or stale dual-slot confusion) on Khalid-vetoed primary retry', async () => {
  const { sql, DB } = makeMemoryD1();
  const today = cairoNow().date;
  const nowIso = new Date().toISOString();
  const mtgId = `CMTG-PUB:tamanina_space:${today}`;

  const { ensureOmegaTables } = await import('../functions/_omega-foundation.js');
  const { ensureCreatorTables } = await import('../functions/_creator-core.js');
  const { ensureLiveActivationTables, applyFounderLiveRiskDecision } = await import('../functions/_omega-live-orchestrator.js');
  sql.exec(fs.readFileSync(path.resolve('migrations/0026_studio_integrity.sql'), 'utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
  await ensureCreatorTables(DB);
  await ensureOmegaTables(DB);
  await ensureLiveActivationTables(DB);
  sql.exec("UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'");
  sql.prepare(`INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, datetime('now'))`).run();
  sql.prepare(`UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'`).run();

  sql.prepare(
    `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
     VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'nemotron', ?)`
  ).run(
    mtgId,
    today,
    JSON.stringify({
      model_generated: true,
      provenance: { response_id: 'mtg-296', cost_usd: 0 },
      sovereign_episode_count: 2,
      today_primary_slot: { topic_ar: 'صوت الضمير في زحام القاهرة', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
      today_secondary_slot: { topic_ar: 'نعمة التنفس التي ننساها', verse_mode: 'REFLECTION_ONLY', decision: 'APPROVE_SLOT' },
      council_context: {
        khalid_critic_review: {
          approved: false,
          primary_verdict: 'REVISE',
          secondary_verdict: 'REVISE',
          critique_ar: 'تكرار القاهرة والتنفس.',
          revision_guidance_ar: 'استبدل الخانة الأولى بعالم مهني ملموس، واستبدل الخانة الثانية بعالم مالي أو اجتماعي مختلف.',
          skipped: false,
        },
      },
    }),
    nowIso,
  );

  sql.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-296', 'COMPLETED', ?, ?, ?)`
  ).run(
    `founder-live-workday:tamanina_space:${today}`,
    JSON.stringify({
      workday_id: 'WD-296',
      date: today,
      scheduledMeeting: mtgId,
      council: { receipt: { response_id: 'resp-wd296-c', cost_usd: 0 } },
      artifact: { employee_id: 'AGT-01', text_ar: 'اعتماد', receipt: { response_id: 'resp-wd296-a', cost_usd: 0 } },
      sovereign_episode_count: 2,
    }),
    nowIso,
    nowIso,
  );

  sql.prepare(
    `INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
     VALUES ('OMG-TSK-296-AGT07', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'OMG-WD-296', ?, '', ?, ?)`
  ).run(
    JSON.stringify({
      ordinal: 11,
      owner_role_id: 'AGT-07',
      task_ar: 'مراجعة شرعية',
      artifact: {
        employee_id: 'AGT-07',
        text_ar: 'مراجعة الفجر القديمة لصوت الضمير في القاهرة',
        receipt: { response_id: 'resp-296-agt07', cost_usd: 0 },
      },
    }),
    nowIso,
    nowIso,
  );

  // Seed LIVE Dec 31 04:17 primary failure state: revision_attempts=2 + Hajar's confused dual-slot rejection in state.notes!
  const confusedPrimaryPrior = {
    slot: 'primary',
    attempts: 4,
    revision_attempts: 2,
    code: 'STUDIO_STEP_INTERRUPTED',
    initial_rejection: { code: 'STUDIO_STEP_INTERRUPTED' },
    notes: [
      JSON.stringify({
        decision: 'REVISE',
        notes_ar: 'القرار إلزامي من الناقد خالد (AGT-14) للخانة الأولى: JSON الحلقة الحالية المرفق لا يمثل الحلتين الجديدتين المطلوبتين.',
      }),
    ],
    checkpoint: { resumeCount: 0 },
  };
  sql.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'studio_workday_release', 'tamanina_space', 'REL-P-296', 'RETRYABLE_TIMEOUT', ?, ?, ?)`
  ).run(`studio-workday-release:tamanina_space:${today}:primary`, JSON.stringify(confusedPrimaryPrior), nowIso, nowIso);

  const {
    DEEPSEEK_SANDBASE_FREE_MODEL_ID: sbModel,
    DEEPSEEK_SANDBASE_MODELS_URL: sbModelsUrl,
    DEEPSEEK_SANDBASE_CHAT_URL: sbChatUrl,
  } = await import('../functions/_omega-dual-intelligence.js');
  const reviewPrompts = [];
  let sbCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url || '');
    if (u === sbModelsUrl) {
      return Response.json({ data: [{ id: sbModel, context_length: 1048576 }] });
    }
    if (u === `${sbModelsUrl}/${sbModel}`) {
      return Response.json({ id: sbModel, name: sbModel, enabled: true, model_card: { prompt_token_price: 0, completion_token_price: 0 } });
    }
    if (u.includes('/v1/account/history')) {
      return Response.json({ items: [{ id: new URL(u).searchParams.get('request_id'), model: sbModel, status: 'completed', user_cost: 0 }] });
    }
    if (u.includes('suggestqueries.google.com')) return Response.json(['الأمانة', ['قصة أمانة حقيقية']]);
    if (u === sbChatUrl) {
      sbCalls += 1;
      const prompt = JSON.parse(init.body).messages.at(-1).content;
      if (prompt.includes('revision_items مصفوفة') || prompt.includes('راجعي JSON الحلقة الحالية فقط')) {
        reviewPrompts.push(prompt);
        return Response.json({
          id: `sb-rev-296-${sbCalls}`,
          model: sbModel,
          choices: [{ message: { content: JSON.stringify({ decision: 'APPROVE', revision_items: [], notes_ar: 'بديل نظيف ومطابق بالكامل للخانة الأولى.' }) } }],
          usage: { prompt_tokens: 180, completion_tokens: 55, total_tokens: 235, cost: 0, cost_usd: 0 },
        });
      }
      const freshPrimary = {
        format: 'short',
        dialect: 'egyptian',
        topic_ar: 'مسمار مكسور في محل تصليح ساعات يفتح باب أمانة غير متوقع',
        release_decision: 'APPROVE',
        release_rejection_reason_ar: '',
        title_ar: 'ساعة قديمة… كشفت أمانة محدش شافها',
        hook_ar: 'لما فتح ضهر الساعة القديمة، لقى ورقة عمرها عشرين سنة.',
        description_ar: 'قصة حقيقية عن الأمانة في الشغل لما محدش شايفك. #مساحة_طمأنينة #الأمانة #shorts',
        pinned_comment_ar: 'عمرك مريت بموقف أمانة فرق في حياتك؟ وصلى الله على نبينا محمد ﷺ.',
        seo: { youtube_tags: ['الأمانة', 'قصص واقعية', 'مساحة طمأنينة'], youtube_hashtags: ['#مساحة_طمأنينة', '#الأمانة', '#shorts'] },
        sharia_review: { passed: true, notes_ar: 'منضبطة شرعياً بالكامل.' },
        script: {
          production_engine: 'engine_d_hybrid',
          dialect: 'egyptian',
          voice_name: 'Kore',
          voice_acting_style_en: 'Warm steady Cairo storyteller',
          font_family: 'Cairo',
          graphic_style: 'editorial_luxury',
          thumbnail_style: 'editorial_poster',
          thumbnail_hook_ar: 'أمانة عشرين سنة',
          thumbnail_flux_prompt_en: 'Macro vintage brass pocket watch open on warm wooden desk in soft golden sunlight, no people',
          verse_mode: 'REFLECTION_ONLY',
          surah_ayah_ref: null,
          palette: { bg: '#16212C', accent: '#E0A458', text: '#F8FAFC' },
          scenes: [
            { scene_role: 'hook', character: 'الراوي', voice_name: 'Kore', visual_source: 'flux_ai_scenic', flux_prompt_en: 'Vintage watch gears glowing under desk lamp, no people', on_screen_title_ar: 'أمانة محدش شافها', voiceover: 'لما فتح ضهر الساعة القديمة، لقى ورقة مطوية بقالها عشرين سنة.' },
            { scene_role: 'body', character: 'الراوي', voice_name: 'Kore', visual_source: 'stock_footage', stock_query_en: 'watchmaker brass tools closeup', on_screen_title_ar: 'الاختبار الحقيقي', voiceover: 'صاحبها كان نسيها ومحدش في الدنيا كان هيعرف لو خباها، لكنه اختار يرجعها كاملة.' },
            { scene_role: 'closing', character: 'الراوي', voice_name: 'Kore', visual_source: 'flux_ai_scenic', flux_prompt_en: 'Warm lantern light through window at dusk, no people', on_screen_title_ar: 'البركة في الصدق', voiceover: 'الأمانة مش لما الناس تبصلك، الأمانة لما ربنا بس اللي شايفك. اللهم صل وسلّم على نبينا محمد.' },
          ],
        },
      };
      return Response.json({
        id: `sb-wr-296-${sbCalls}`,
        model: sbModel,
        choices: [{ message: { content: JSON.stringify(freshPrimary) } }],
        usage: { prompt_tokens: 300, completion_tokens: 280, total_tokens: 580, cost: 0, cost_usd: 0 },
      });
    }
    return Response.json({ ok: true });
  };

  try {
    const sha = '956e3158d491c85e84fb7f6b97ad6afa640e1745';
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
      SANDBASE_API_KEY: 'fixture-sandbase-free-key-296',
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'gem-free-test-296',
      GEMINI_API_KEY_BACKUP: 'gem-bkp-test-296',
      P2MEDIA_GEMINI_CONFIRMED_FREE_TIER: 'true',
    };
    await applyFounderLiveRiskDecision(DB, testEnv, { commitSha: sha, correlationId: 'OMG-GR-296' });

    const res = await releaseEpisodesFromCompletedWorkday(
      testEnv,
      { channelId: 'tamanina_space', workdayDate: today, slots: ['primary'], maxSlots: 1 },
    );

    assert.equal(res.ok, true, JSON.stringify(res));
    const rel = res.released.find((r) => r.slot === 'primary' && r.episode_id);
    assert.ok(rel?.episode_id, `Expected primary to self-heal from Hajar dual-slot confusion and commit, got ${JSON.stringify(res.released)}`);
    assert.ok(reviewPrompts.length >= 1, 'Hajar review must have executed');
    const reviewPrompt = reviewPrompts[0];
    assert.ok(reviewPrompt.includes('معيار مراجعة هاجر (AGT-07) للخانة الواحدة (primary فقط'), 'Hajar must receive explicit single-slot reviewer criterion');
    assert.equal(reviewPrompt.includes('لا يمثل الحلتين الجديدتين'), false, 'Stale dual-slot confusion note MUST be stripped from Hajar review notes');
    assert.equal(reviewPrompt.includes('توجيه إلزامي من الناقد خالد'), false, 'Writer imperative must NEVER be forwarded raw to Hajar reviewer');
  } finally {
    globalThis.fetch = origFetch;
    sql.close();
  }
});
