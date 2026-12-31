import {readFileSync as readIntegrity} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { cairoNow } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import {
  applyFounderLiveRiskDecision,
  ensureLiveActivationTables,
  getOmegaActivationState,
} from '../functions/_omega-live-orchestrator.js';
import {
  buildDailyFounderIntelligenceBriefAr,
  collectDeterministicOperationalChecks,
  getAuthoritative22GateSummary,
  loadEmployeeKnowledgeProfile,
} from '../functions/_omega-founder-daily-brief.js';
import { releaseEpisodesFromCompletedWorkday } from '../functions/api/episodes.js';
import { onRequestPost as telegramWebhookPost } from '../functions/api/telegram.js';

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

test('Frozen Arena V4 files, rubrics, and 4 suite manifests match frozen e816eb6 SHA-256 fingerprints 100%', () => {
  const expectedFileHashes = {
    'studio/arena_confirmatory_suite.py': '44b22663c64b27e5d4e01f131203ff86e1bd021a2eb0f174483825bbc76e5524',
    'studio/arena_independent_evaluator.py': 'd6eb95e7d965f633ec6518157dc8069133c2d571372debe797ac2eca3befbcef',
    'studio/arena_score_worker.py': '643480995684177174a9405e262cdb29116cf9c1613903b0707e576fc1937ff3',
    'studio/arena_statistical_audit.py': '92b71ddbdc27ba05b4d84a8451a5cae15c7460dccab89add30c732e16fa785f9',
  };
  for (const [relPath, expectedHex] of Object.entries(expectedFileHashes)) {
    const content = readFileSync(new URL(`../${relPath}`, import.meta.url));
    const actualHex = createHash('sha256').update(content).digest('hex');
    assert.equal(actualHex, expectedHex, `Arena V4 file hash drifted for ${relPath}`);
  }

  const pyOut = execFileSync(
    'python3',
    [
      '-c',
      [
        'import hashlib, json, sys',
        'sys.path.insert(0, "studio")',
        'import arena_confirmatory_suite as acs',
        'import arena_independent_evaluator as aie',
        'rel = "e816eb6eca48ad9454686a39dd878c06db8c7228"',
        'bid = "CONF-20261215-V4"',
        'def msha(tag, cases):',
        '  return acs.diag._sha256({"release": rel, "batch": tag, "hashes": [acs.diag._sha256(c["prompt_ar"].strip()) for c in cases]})',
        'out = {',
        '  "SYN16": msha(f"{bid}-SYN16", acs.build_disjoint_cases(bid, acs.HOLDOUT_THEMES_V4_64[0:16])),',
        '  "FRA16": msha(f"{bid}-FRA16", acs.build_disjoint_cases(bid, acs.HOLDOUT_THEMES_V4_64[16:32])),',
        '  "PORT16": msha(f"{bid}-PORT16", acs.build_disjoint_cases(bid, acs.HOLDOUT_THEMES_V4_64[32:48])),',
        '  "MOT16": msha(f"{bid}-MOT16", acs.build_motion_board_cases(bid, acs.HOLDOUT_THEMES_V4_64[48:64])),',
        '  "STRICT_RUBRIC": acs.diag._sha256(acs.STRICT_NO_DEFAULT_RUBRIC),',
        '  "MOTION_RUBRIC": acs.diag._sha256(acs.MOTION_BOARD_MP4_RUBRIC),',
        '  "HOLDOUT_LEN": len(acs.HOLDOUT_THEMES_V4_64),',
        '}',
        'print(json.dumps(out))',
      ].join('\n'),
    ],
    { encoding: 'utf8' },
  );
  const parsed = JSON.parse(pyOut);
  assert.equal(parsed.HOLDOUT_LEN, 64);
  assert.equal(parsed.SYN16, '14afcae32802883d1b829fef84f8a34134fef21b79b535da67201caebdf853a4');
  assert.equal(parsed.FRA16, '91e6f877613859ac5254331da3e8e3115fec3007d548c40f5b0183cdeeae4614');
  assert.equal(parsed.PORT16, '2d3ecd9298c81cea5f19c4d59f8cde6e508bc169d7aefc3628f9b25bd340c529');
  assert.equal(parsed.MOT16, 'd08cd952e281212cac478544463bec6efbe6bdc13b32f949999b2fa973cc1934');
  assert.equal(parsed.STRICT_RUBRIC, '22eef4a0c396dbe9236f5aa46833b947d98096c71ef17394d82373ca3bdaeb55');
  assert.equal(parsed.MOTION_RUBRIC, '057dfdec7b84f1bbecca3ec27f62039038c24ee6b18b8acd631ea6c2c77b91d9');
});

for (const recoverStale of [false,true]) test((recoverStale ? 'Heartbeat renewal and abandoned scheduler recovery: ' : '')+'Workday-to-Studio Production Beta bridge enforces LIVE_ADAPTIVE, blocks zozo_crew, requires $0 receipts, and releases idempotently', async (t) => {
  const { sql, DB } = makeSqliteD1();
  try {
  sql.exec(readIntegrity('migrations/0026_studio_integrity.sql','utf8').split('INSERT OR IGNORE INTO omega_orphan_refs')[0]);
    await ensureOmegaTables(DB);
    await ensureLiveActivationTables(DB);
    const sha = 'a'.repeat(40);
    const cairo = cairoNow();

    sql.exec(`
      UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
      INSERT OR REPLACE INTO omega_activation_state
        (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
        VALUES ('global', 'SHADOW', 'tamanina_space', 1, 0, '${'b'.repeat(40)}', '${new Date().toISOString()}');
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
      INSERT INTO creator_channels (id, name, handle, niche_ar, character_bible_json, auto_pilot_enabled, updated_at)
      VALUES
        ('tamanina_space', 'مساحة طمأنينة', '@tamanina_space', 'خواطر إيمانية وتلاوات قرآنية هادئة', '{"religious_policy":{"verified_quran_api_only":true}}', 1, '${cairo.iso}'),
        ('zozo_crew', 'عائلة زوزو', '@zozo_crew', 'كوميديا', '{}', 0, '${cairo.iso}');
    `);

    const env = {
      DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      GEMINI_API_KEY: 'fixture-gemini-key',
      P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
    };

    // 1. Paused zozo_crew is always blocked
    const zozoBlocked = await releaseEpisodesFromCompletedWorkday(env, { channelId: 'zozo_crew' });
    assert.equal(zozoBlocked.ok, false);
    assert.equal(zozoBlocked.status, 'STUDIO_CHANNEL_NOT_ACTIVE');

    // 2. SHADOW mode (before Founder risk acceptance for current SHA) fails closed
    const shadowBlocked = await releaseEpisodesFromCompletedWorkday(env, { channelId: 'tamanina_space' });
    assert.equal(shadowBlocked.ok, false);
    assert.equal(shadowBlocked.status, 'LIVE_ADAPTIVE_ACTIVATION_REQUIRED');
    assert.equal(shadowBlocked.operating_mode, 'SHADOW');

    // 3. Bind LIVE_ADAPTIVE via applyFounderLiveRiskDecision for exact deployed SHA
    const liveBind = await applyFounderLiveRiskDecision(DB, env, {
      commitSha: sha,
      correlationId: 'OMG-TEST-LIVE-BIND',
    });
    assert.equal(liveBind.ok, true);
    assert.equal((await getOmegaActivationState(DB, env, { readOnly: true })).operating_mode, 'LIVE_ADAPTIVE');

    // 4. Without a verified completed workday, fails closed
    const noWorkday = await releaseEpisodesFromCompletedWorkday(env, { channelId: 'tamanina_space' });
    assert.equal(noWorkday.ok, false);
    assert.equal(noWorkday.status, 'VERIFIED_COMPLETED_WORKDAY_REQUIRED');

    // 5. Seed verified canonical Council + completed live workday + specialist deliverable with $0 receipts
    const wdId = `WD-${sha.slice(0, 8)}-101`;
    const wdCorr = 'OMG-WD-TEST-101';
    const mtgId = `CMTG-PUB:tamanina_space:${cairo.date}`;
    sql.prepare(`
      CREATE TABLE IF NOT EXISTS creator_meetings (
        id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT,
        chair_agent_id TEXT, live_stats_json TEXT, outliers_json TEXT, decision_json TEXT,
        model_used TEXT, created_at TEXT
      )
    `).run();
    sql.prepare(
      `INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
       VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'gemini-2.5-flash', ?)`
    ).run(
      mtgId,
      cairo.date,
      JSON.stringify({
        model_generated: true,
        scope: 'PUBLIC_YOUTUBE_AGGREGATES_ONLY',
        provenance: { response_id: 'mtg-resp-001', cost_usd: 0, model: 'gemini-2.5-flash', provider: 'google_gemini' },
        today_primary_slot: {
          topic_ar: 'السكينة القلبية عند قراءة سورة الطلاق وقت ضيق الرزق',
          surah_ayah_ref: '65:3',
          reciter_edition: 'ar.alafasy',
          motion_mode: 'islamic_geometric_patterns',
          recommended_publish_time_cairo: '18:30',
        },
        today_secondary_slot: {
          topic_ar: 'طمأنينة القلوب بذكر الله في زحام القلق اليومي',
          surah_ayah_ref: '13:28',
          reciter_edition: 'ar.husary',
          motion_mode: 'arabic_kinetic_typography',
          recommended_publish_time_cairo: '21:30',
        },
      }),
      cairo.iso,
    );

    sql.prepare(
      `INSERT INTO omega_idempotency_keys
        (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
       VALUES (?, 'founder_live_workday', 'tamanina_space', ?, 'COMPLETED', ?, ?, ?)`
    ).run(
      `founder-live-workday:tamanina_space:${cairo.date}`,
      wdCorr,
      JSON.stringify({
        workday_id: wdId,
        date: cairo.date,
        commit_sha: sha,
        council: { employee_id: 'AGT-01', receipt: { response_id: 'wd-council-001', cost_usd: 0 } },
      }),
      cairo.iso,
      cairo.iso,
    );

    sql.prepare(
      `INSERT INTO omega_tasks
        (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
       VALUES (?, 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 1, 0, 2, ?, ?, '', ?, ?)`
    ).run(
      `OMG-TSK-${wdId}-AGT-04-1`,
      wdCorr,
      JSON.stringify({
        task_id: `OMG-TSK-${wdId}-AGT-04-1`,
        owner_role_id: 'AGT-04',
        task_ar: 'بناء زاوية إنسانية هادئة تربط قلق الرزق بآية ومن يتوكل على الله',
        reason_ar: 'رفع الاحتفاظ في أول 3 ثوانٍ بمشهد صادق',
        artifact: {
          employee_id: 'AGT-04',
          text_ar: 'زاوية البداية: سؤال هادئ يلمس قلق الرزق يتبعه تلاوة خاشعة لآية ومن يتوكل على الله فهو حسبه.',
          receipt: { response_id: 'wd-task-001', cost_usd: 0, provider: 'google_gemini', model: 'gemini-2.5-flash' },
        },
      }),
      cairo.iso,
      cairo.iso,
    );

    let llmCalls = 0;
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      const u = String(url);
      if (u.includes('generativelanguage.googleapis.com')) {
        if (init?.body?.includes('revision_items مصفوفة')) return Response.json({
          responseId:'review-'+llmCalls,candidates:[{content:{parts:[{text:JSON.stringify({decision:'APPROVE',revision_items:[],notes_ar:'تم الفحص'})}]}}],
          usageMetadata:{promptTokenCount:50,candidatesTokenCount:30,totalTokenCount:80},
        });
        llmCalls += 1;
        const idx = llmCalls;
        const epJson = {
          format: 'short',
          title_ar: idx === 1
            ? 'ليه قلبك بيقلق على رزق بكرة والآية دي كفاية؟'
            : 'سر هدوء القلب وسط زحمة التفكير قبل النوم',
          hook_ar: idx === 1
            ? 'ساعات بتحس إنك شايل هم بكرة لوحدك رغم إن ربنا وعدك بالكفاية؟'
            : 'جربت تسمع الآية دي بهدوء لما دماغك تفضل شغالة بالليل؟',
          description_ar: 'خاطرة إيمانية هادئة وتلاوة قرآنية خاشعة من مساحة طمأنينة.\n#مساحة_طمأنينة #القرآن_الكريم #طمأنينة #shorts',
          pinned_comment_ar: 'صلِّ على النبي ﷺ في التعليقات وشاركنا أكثر آية بتطمن قلبك',
          sharia_review: { passed: true, notes_ar: 'آية موثقة وتلاوة بشرية معتمدة بدون موسيقى أو ذوات أرواح' },
          script: {
            production_engine: 'engine_d_hybrid',
            graphic_style: 'editorial_luxury',
            layout_style: 'editorial_luxury',
            thumbnail_style: 'curiosity_spotlight',
            thumbnail_hook_ar: idx === 1 ? 'وعد رباني بالكفاية' : 'آية تهدي قلبك',
            highlight_keywords_ar: ['طمأنينة', 'توكل'],
            viral_rationale_ar: 'بداية وجدانية تلمس هم المشاهد مباشرة وتقوده للآية الكريمة',
            motion_mode: idx === 1 ? 'islamic_geometric_patterns' : 'arabic_kinetic_typography',
            directing_style_ar: 'تايبوجرافي عربي هادئ مع مشاهد طبيعة صافية',
            scene_theme: 'calm_spiritual_reflection',
            surah_ayah_ref: idx === 1 ? '65:3' : '13:28',
            reciter_edition: idx === 1 ? 'ar.alafasy' : 'ar.husary',
            scenes: [
              {
                scene_role: 'hook',
                character_id: 'tamanina_narrator',
                character: 'الراوي الهادئ',
                locked_voice: 'Charon',
                is_quran_recitation: false,
                visual_source: 'stock_footage',
                stock_query_en: 'calm night sky stars horizon',
                on_screen_title_ar: 'همّ الرزق والتفكير',
                on_screen_subtitle_ar: 'لحظة صدق مع النفس',
                voiceover: idx === 1
                  ? 'ساعات بتحس إنك شايل هم بكرة لوحدك، مع إن الوعد الرباني واضح قدام عينك.'
                  : 'لما التفكير يسرق نومك بالليل، افتكر إن راحة القلب ليها باب واحد.',
              },
              {
                scene_role: 'verified_quran_ayah',
                character_id: 'quran_reciter',
                character: 'القارئ المعتمد',
                locked_voice: 'VERIFIED_HUMAN_RECITER_ONLY',
                is_quran_recitation: true,
                surah_ayah_ref: idx === 1 ? '65:3' : '13:28',
                reciter_edition: idx === 1 ? 'ar.alafasy' : 'ar.husary',
                visual_source: 'motion_board',
                motion_mode: 'islamic_geometric_patterns',
                on_screen_title_ar: 'تلاوة خاشعة',
                on_screen_subtitle_ar: '',
                voiceover: '',
              },
              {
                scene_role: 'closing_reflection',
                character_id: 'tamanina_narrator',
                character: 'الراوي الهادئ',
                locked_voice: 'Charon',
                is_quran_recitation: false,
                visual_source: 'stock_footage',
                stock_query_en: 'golden sunrise quiet sea',
                on_screen_title_ar: 'طمأنينة وتوكل',
                on_screen_subtitle_ar: 'صلِّ على النبي ﷺ',
                voiceover: 'سيب حمولك على ربك واشترك في مساحة طمأنينة وصلِّ على النبي في التعليقات.',
              },
            ],
          },
        };
        return Response.json({
          responseId: `gem-rel-${idx}`,
          candidates: [{ content: { parts: [{ text: JSON.stringify(epJson) }] } }],
          usageMetadata: { promptTokenCount: 410, candidatesTokenCount: 380, totalTokenCount: 790 },
        });
      }
      return Response.json({ ok: true });
    });

    const firstRelease = await releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space',
      workdayId: wdId,
    });
    assert.equal(firstRelease.ok, true);
    assert.equal(firstRelease.status, 'WORKDAY_EPISODES_RELEASED');
    assert.equal(firstRelease.released.length, 2);
    assert.equal(firstRelease.released.every((r) => r.already_released === false && Boolean(r.episode_id)), true);
    const callsAfterFirst = llmCalls;
    assert.ok(callsAfterFirst >= 2);

    // Verify Sharia & Studio queue invariants on persisted episodes
    const dbEps = sql.prepare("SELECT id, publish_status, script_json FROM creator_episodes WHERE channel_id = 'tamanina_space'").all();
    assert.equal(dbEps.length, 2);
    for (const ep of dbEps) {
      assert.equal(ep.publish_status, 'ypp_approved_ready_to_render');
      const sc = JSON.parse(ep.script_json);
      assert.equal(sc.music_allowed, false);
      assert.equal(sc.illustrations_allowed, false);
      assert.equal(sc.use_lip_sync, false);
      assert.ok(['ar.alafasy', 'ar.husary', 'ar.minshawi'].includes(sc.reciter_edition));
    }

    // 6. Second call is 100% idempotent: 0 additional LLM calls, 0 duplicate rows!
    const secondRelease = await releaseEpisodesFromCompletedWorkday(env, {
      channelId: 'tamanina_space',
      workdayId: wdId,
    });
    assert.equal(secondRelease.ok, true);
    assert.equal(secondRelease.released.length, 2);
    assert.equal(secondRelease.released.every((r) => r.already_released === true && r.llm_calls === 0), true);
    assert.equal(llmCalls, callsAfterFirst);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM creator_episodes WHERE channel_id = 'tamanina_space'").get().n, 2);

    await t.test('D1 rejected slot → full AGT-07 revision → free choice → approval or sealed third refusal', async () => {
      const {DEEPSEEK_SANDBASE_FREE_MODEL_ID:model,DEEPSEEK_SANDBASE_MODELS_URL:models,DEEPSEEK_SANDBASE_CHAT_URL:chat} =
        await import('../functions/_omega-dual-intelligence.js');
      const {writerContext,verseChoice,MAX_REVISIONS} = await import('../functions/_studio-remediation.js');
      const {parseValidSurahAyahRef:parse} = await import('../functions/api/meeting.js');
      assert.equal(parse('114:7'),null);
      assert.equal(parse('65:13'),null);
      assert.equal(parse('2:286').ref,'2:286');
      assert.equal(verseChoice('tamanina_space',{scenes:[]},parse).mode,'REFLECTION_ONLY');
      const draft=JSON.parse(dbEps[0].script_json);
      draft.surah_ayah_ref='1:3';
      assert.equal(verseChoice('tamanina_space',draft,parse).error,'MISSING_SURAH_AYAH_REF');
      const opts={...env,P2MEDIA_DUAL_INTELLIGENCE_MODE:'active',P2MEDIA_GEMINI_VISION_ONLY:'true',
        P2MEDIA_DEEPSEEK_PROVIDER:'sandbase',P2MEDIA_DEEPSEEK_QUALIFIED:'true',
        P2MEDIA_SANDBASE_SHARED_FREE_OPERATIONS:'verified-no-charge-429',
        P2MEDIA_SANDBASE_PUBLIC_NUMERIC_PRIVACY_APPROVED:'true',P2MEDIA_SANDBASE_PRIVACY_VERIFIED:'true',
        P2MEDIA_SANDBASE_FOUNDER_PRIVATE_AUTHORIZED:'true',SANDBASE_API_KEY:'fixture-sandbase-free-key'};
      const notes='ملاحظات تفصيلية '.repeat(90)+'\n- احذف الوعد بعد الهوك';
      sql.prepare("UPDATE omega_tasks SET checkpoint_json=json_set(checkpoint_json,'$.owner_role_id','AGT-07','$.artifact.text_ar',?) WHERE correlation_id=?").run(notes,wdCorr);
      // Recreate two old rejected claims. The earlier episodes remain in the historical window.
      sql.prepare("UPDATE omega_idempotency_keys SET status='COMPLETED_REJECTED',response_json=? WHERE scope='studio_workday_release'")
        .run(JSON.stringify({code:'ANTI_REPETITION_BLOCKED',reasons:['REPEATED_VERSE_14D:primary:65:3']}));
      let calls=0, reviews=0;
      const prompts=[];
      const item='غيّر الجملة التي تلي التلاوة حرفيًا';
      globalThis.fetch=async (url,init)=>{
        const u=String(url);
        if (u===models) return Response.json({data:[{id:model,context_length:1048576}]});
        if (u===models+'/'+model) return Response.json({id:model,name:model,enabled:true,model_card:{prompt_token_price:0,completion_token_price:0}});
        if (u.includes('/v1/account/history')) return Response.json({items:[{id:new URL(u).searchParams.get('request_id'),model,status:'completed',user_cost:0}]});
        if (u!==chat) return Response.json({ok:true});
        calls++;
        const prompt=JSON.parse(init.body).messages.at(-1).content;
        let response;
        if (prompt.includes('revision_items مصفوفة')) {
          reviews++;
          response=reviews===2 ? {decision:'APPROVE',revision_items:[],notes_ar:'مقبول'} :
            {decision:'REVISE',revision_items:[item],notes_ar:'مراجعة'};
        } else {
          prompts.push(prompt);
          draft.surah_ayah_ref='2:'+(100+prompts.length);
          if (prompts.length===1) draft.scenes.find(s=>s.is_quran_recitation).surah_ayah_ref=draft.surah_ayah_ref;
          if (prompts.length>1) {
            draft.verse_mode='REFLECTION_ONLY';
            draft.surah_ayah_ref=null;
            draft.reciter_edition=null;
            draft.scenes[1]={scene_role:'reflection',stock_query_en:'two neighbors sharing a meal',voiceover:'الكلمة الطيبة بتفرق في يوم غيرك.'};
          }
          response={format:'short',topic_ar:reviews<2?'حسن الكلام':'العدل في الميزان',title_ar:(reviews<2?'أثر الكلمة الطيبة في يومك ':'إزاي ننصف غيرنا وقت الخلاف ')+prompts.length,hook_ar:'فكرت مرة في أثر كلمة طيبة؟',
            description_ar:'تأمل هادئ مع تلاوة خاشعة',sharia_review:{passed:true},script:draft,release_decision:'APPROVE'};
        }
        return Response.json({id:'sb-revision-'+calls,model,choices:[{message:{content:JSON.stringify(response)}}],usage:{prompt_tokens:55,completion_tokens:45,total_tokens:100}});
      };
      const release=slot=>releaseEpisodesFromCompletedWorkday(opts,{channelId:'tamanina_space',workdayId:wdId,slots:[slot],missingOnly:true});
      const success=await release('primary');
      assert.ok(success.released[0]?.episode_id,JSON.stringify(success.released));
      assert.equal(success.released[0].attempts,3);
      const saved=JSON.parse(sql.prepare('SELECT script_json FROM creator_episodes WHERE id=?').get(success.released[0].episode_id).script_json);
      assert.equal(saved.verse_mode,'REFLECTION_ONLY');
      assert.equal(saved.surah_ayah_ref,null);
      assert.equal(saved.workday_provenance.agt07_review.decision,'APPROVE');
      assert.ok(prompts[0].includes(notes));
      assert.match(prompts[0],/BANNED_VERSES_14D=.*65:3/);
      assert.match(prompts[1],/COUNCIL_AYAH_LOCK/);
      assert.ok(prompts[2].includes(item) && prompts[2].includes('REVISION_ATTEMPT=3'));
      for (const prompt of prompts) {
        assert.match(prompt,/الموضوع والزاوية والشكل من اختياركم/);
        assert.doesNotMatch(prompt,/غيّر الزاوية|الموضوع المعتمد من المجلس|صحح الرفض|تعتمد زاوية/);
        assert.match(prompt,/REFLECTION_ONLY.*AYAH_ANCHORED/);
      }
      if (!recoverStale) {
        const stopped=await release('secondary');
        assert.equal(stopped.released[0].error.attempts,MAX_REVISIONS);
        assert.equal(stopped.released[0].error.terminal,true);
        assert.equal(reviews,2+MAX_REVISIONS);
      } else {
        const {reapStaleIdempotencyLocks,recoverAutonomousDailyProductionLifecycle} =
          await import('../functions/_omega-autonomous-institution.js');
        const {renewStudioLock,eligibleStudioRevision}=await import('../functions/_studio-remediation.js');
        const key='studio-workday-release:tamanina_space:'+cairo.date+':secondary';
        const stale={slot:'secondary',attempts:MAX_REVISIONS-1,notes:['prior literal note'],references:['9:51'],
          initial_rejection:{code:'ANTI_REPETITION_BLOCKED',reasons:['REPEATED_VERSE_14D:secondary:65:3']}};
        const now=Date.now();
        sql.prepare("UPDATE omega_idempotency_keys SET status='IN_PROGRESS',correlation_id='old',updated_at=?,response_json=? WHERE idempotency_key=?")
          .run(new Date(now-30*60000).toISOString(),JSON.stringify(stale),key);
        const read=()=>sql.prepare('SELECT status,response_json FROM omega_idempotency_keys WHERE idempotency_key=?').get(key);
        await renewStudioLock(DB,key,'old',now);
        await reapStaleIdempotencyLocks(DB,{nowMs:now+24*60000});
        assert.equal(read().status,'IN_PROGRESS');
        await reapStaleIdempotencyLocks(DB,{nowMs:now+26*60000});
        assert.equal(read().status,'ABANDONED_STALE_LOCK');
        assert.equal(eligibleStudioRevision(read().status,{...stale,attempts:MAX_REVISIONS},'secondary'),false);
        assert.equal(eligibleStudioRevision(read().status,{...stale,episode_id:'EP-1'},'secondary'),false);
        let picked;
        await recoverAutonomousDailyProductionLifecycle(opts,{channelId:'tamanina_space',triggerSlot:'cloudflare_heartbeat',
          releaseWorkdayFn:async (env,args)=>{picked=args;return {ok:true};},fetchImpl:globalThis.fetch});
        assert.ok(picked?.slots.includes('secondary'));
        const stopped=await releaseEpisodesFromCompletedWorkday(opts,picked);
        const terminal=stopped.released.find(r=>r.slot==='secondary');
        assert.equal(terminal.error.attempts,MAX_REVISIONS);
        assert.equal(terminal.error.terminal,true);
        assert.equal(reviews,3);
        assert.match(prompts.at(-1),/prior literal note/);
        assert.match(prompts.at(-1),new RegExp(`REVISION_ATTEMPT=${MAX_REVISIONS}`));
        await assert.rejects(renewStudioLock(DB,key,'old'),/REVISION_FENCE_LOST/);
        assert.equal(read().status,'COMPLETED_REJECTED');
      }
      const before=calls;
      await release('secondary');
      assert.equal(calls,before);
      assert.equal(sql.prepare("SELECT count(*) n FROM employee_individual_memory WHERE evidence_source LIKE 'studio-revision:%'").get().n,2);
      const next=await writerContext(DB,'tamanina_space','2099-01-01',{});
      assert.match(next,/revised_reference_and_script_approved_by_AGT07/);
      assert.match(next,/blocked:AGT07_REVISION_REQUIRED/);
      // Exercise the real picker in isolation: no calls for a day veto, and
      // one replacement (without the rejected title lock) on an idea veto.
      sql.exec("SAVEPOINT executive_verdict");
      prompts.length=0;calls=0;reviews=0;
      Object.assign(draft,JSON.parse(dbEps[0].script_json));
      try {
        sql.exec("DELETE FROM omega_idempotency_keys WHERE scope='studio_workday_release'");
        sql.exec("UPDATE creator_meetings SET decision_json=json_set(decision_json,'$.day_decision','HOLD_DAY')");
        assert.equal((await release('primary')).status,'HELD_BY_EXECUTIVE');
        assert.equal(calls,0);
        sql.exec("UPDATE creator_meetings SET decision_json=json_set(json_remove(decision_json,'$.day_decision'),'$.today_primary_slot.decision','REJECT_IDEA')");
        await release('primary');
        assert.ok(prompts.length>0);
        assert.match(prompts[0],/ابتكري فكرة جديدة/);
        assert.doesNotMatch(prompts[0],/العنوان المعتمد نهائياً/);
        assert.ok(reviews>0);
      } finally {
        sql.exec('ROLLBACK TO executive_verdict; RELEASE executive_verdict');

        prompts.length=0;calls=0;reviews=0;
      }
    });
  } finally {
    sql.close();
  }
});

test('15-Employee knowledge profile, 14-check assurance, 18-point Daily Brief, and 1-tap Founder Telegram /omega_live_risk_accept + /omega_daily_brief work deterministically at $0.00', async (t) => {
  const { sql, DB } = makeSqliteD1();
  const { sql: arenaSql, DB: ARENA_DB } = makeSqliteD1();
  try {
    await ensureOmegaTables(DB);
    await ensureLiveActivationTables(DB);
    await ensureOmegaTables(ARENA_DB);

    const sha = 'f'.repeat(40);
    const cairo = cairoNow();
    sql.exec(`
      UPDATE omega_control_state SET omega_enabled = 1, kill_switch_active = 0, kill_epoch = 1 WHERE id = 'global';
      INSERT OR REPLACE INTO omega_activation_state
        (id, operating_mode, canary_channel_id, p0_blockers_cleared, auto_protection_active, deployed_commit_sha, updated_at)
        VALUES ('global', 'SHADOW', 'tamanina_space', 1, 0, '${'e'.repeat(40)}', '${new Date().toISOString()}');
      CREATE TABLE IF NOT EXISTS creator_channels (
        id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, subscribers INTEGER,
        views_28d INTEGER, avg_pct_viewed REAL, ctr_percent REAL, updated_at TEXT
      );
      INSERT INTO creator_channels VALUES
        ('tamanina_space', 'مساحة طمأنينة', 1, 145, 5200, 72.5, 5.1, '${cairo.iso}'),
        ('zozo_crew', 'عائلة زوزو', 0, 19, 0, 0, 0, '${cairo.iso}');
      CREATE TABLE IF NOT EXISTS creator_episodes (
        id TEXT PRIMARY KEY, channel_id TEXT, title_ar TEXT, publish_status TEXT, youtube_video_id TEXT, created_at TEXT
      );
      INSERT INTO creator_episodes VALUES
        ('EP-TAM-01', 'tamanina_space', 'طمأنينة القلب', 'published_youtube_verified', 'ZB1835Dyh_0', '${cairo.iso}');
      CREATE TABLE IF NOT EXISTS employee_individual_memory (
        id TEXT PRIMARY KEY, channel_id TEXT, employee_id TEXT, lesson_ar TEXT, evidence_source TEXT, times_applied INTEGER, last_applied_at TEXT, created_at TEXT
      );
      INSERT INTO employee_individual_memory VALUES
        ('MEM-03', 'tamanina_space', 'AGT-03', 'الهوك الوجداني في أول ثانيتين يرفع البقاء فوق 70%', 'EP-TAM-01:24h', 2, NULL, '${cairo.iso}');
      CREATE TABLE IF NOT EXISTS omega_telegram_updates (
        update_id INTEGER PRIMARY KEY, chat_id TEXT, message_ts INTEGER, status TEXT, correlation_id TEXT, created_at TEXT
      );
    `);

    // Verify employee profile reports truth when zero discoveries exist (never invents discoveries!)
    const salmaProfile = await loadEmployeeKnowledgeProfile(DB, {
      channelId: 'tamanina_space',
      employeeId: 'AGT-03',
    });
    assert.equal(salmaProfile.available, true);
    assert.equal(salmaProfile.employee_id, 'AGT-03');
    assert.equal(salmaProfile.acquired_lessons.length, 1);
    assert.equal(salmaProfile.has_new_discoveries, false);
    assert.ok(salmaProfile.no_discovery_truth_ar.includes('لا توجد اكتشافات جديدة'));

    const env = {
      DB,
      ARENA_DB,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: sha,
      CREATOR_TELEGRAM_CHAT_ID: '778899',
      CREATOR_TELEGRAM_WEBHOOK_SECRET: 'sec-token-123',
      CREATOR_TELEGRAM_BOT_TOKEN: '778899:bot-token',
      P2MEDIA_FF_OMEGA_ENABLED: 'true',
      P2MEDIA_FF_OMEGA_CONTINUOUS_AUDIT: 'true',
    };

    // Verify 14 operational checks evaluate deterministically with 0 NOT_EXECUTED
    const checks = await collectDeterministicOperationalChecks(DB, env, 'tamanina_space');
    assert.equal(Object.keys(checks).length, 14);
    assert.equal(Object.values(checks).includes('NOT_EXECUTED'), false);
    assert.equal(checks.channel_isolation, 'PASS');
    assert.equal(checks.publishing_integrity, 'PASS');
    assert.equal(checks.security_controls, 'PASS');
    assert.equal(checks.feature_flag_integrity, 'PASS');

    // Verify 22-gate authoritative summary preserves strict 8 PASS / 0 FAIL / 10 INCONCLUSIVE / 4 PENDING
    const gates = getAuthoritative22GateSummary();
    assert.equal(gates.counts.PASS, 8);
    assert.equal(gates.counts.FAIL, 0);
    assert.equal(gates.counts.INCONCLUSIVE, 10);
    assert.equal(gates.counts.PENDING, 4);
    assert.equal(gates.full_omega_verdict, 'PARTIAL');

    const sentMessages = [];
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      assert.equal(new URL(url).hostname, 'api.telegram.org');
      const payload = JSON.parse(init.body);
      sentMessages.push(payload.text);
      return Response.json({
        ok: true,
        result: { message_id: 500 + sentMessages.length, chat: { id: 778899, type: 'private' } },
      });
    });

    // 1-tap /omega_live_risk_accept (without typing 40-char SHA) binds LIVE_ADAPTIVE cleanly via webhook auth
    const nowSec = Math.floor(Date.now() / 1000);
    const liveResp = await telegramWebhookPost({
      env,
      request: new Request('https://p2media-studio.pages.dev/api/telegram', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'sec-token-123' },
        body: JSON.stringify({
          update_id: 9001,
          message: {
            text: '/omega_live_risk_accept',
            date: nowSec,
            chat: { id: 778899, type: 'private' },
            from: { id: 778899 },
          },
        }),
      }),
    });
    assert.equal(liveResp.status, 200);
    const liveBody = await liveResp.json();
    assert.equal(liveBody.effective_mode, 'LIVE_ADAPTIVE');
    assert.equal(liveBody.commit_sha, sha);

    // /omega_daily_brief delivers the complete 18-point Arabic brief with 0 LLM calls and 0 ARENA_DB writes
    const arenaAuditBefore = arenaSql.prepare('SELECT COUNT(*) AS n FROM omega_audit_log').get().n;
    const briefResp = await telegramWebhookPost({
      env,
      request: new Request('https://p2media-studio.pages.dev/api/telegram', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'sec-token-123' },
        body: JSON.stringify({
          update_id: 9002,
          message: {
            text: '/omega_daily_brief',
            date: nowSec,
            chat: { id: 778899, type: 'private' },
            from: { id: 778899 },
          },
        }),
      }),
    });
    assert.equal(briefResp.status, 200);
    const briefBody = await briefResp.json();
    assert.equal(briefBody.operating_mode, 'LIVE_ADAPTIVE');
    for (let i = 1; i <= 18; i += 1) {
      assert.ok(briefBody.report_ar.includes(`${i})`), `Missing point ${i}) in 18-point Daily Founder Brief`);
    }
    assert.equal(arenaSql.prepare('SELECT COUNT(*) AS n FROM omega_audit_log').get().n, arenaAuditBefore);
    assert.equal(sentMessages.length, 2);
  } finally {
    sql.close();
    arenaSql.close();
  }
});

test('channel policy keeps optional recitation strict without imposing it on reflections or other channels', async () => {
  const {versePolicy,verseChoice,writerContext}=await import('../functions/_studio-remediation.js');
  const {parseValidSurahAyahRef:parse,detect14DayMeetingRepetition:check}=await import('../functions/api/meeting.js');
  const ch='tamanina_space';
  const scene={is_quran_recitation:true,surah_ayah_ref:'2:186',voiceover:''};
  const script={verse_mode:'AYAH_ANCHORED',surah_ayah_ref:'2:186',reciter_edition:'ar.husary',scenes:[scene]};
  const choice=changes=>verseChoice(ch,{...script,...changes},parse);
  assert.equal(versePolicy(ch),'OPTIONAL');
  assert.equal(choice({}).ref,'2:186');
  assert.equal(choice({surah_ayah_ref:null}).error,'MISSING_SURAH_AYAH_REF');
  assert.equal(choice({reciter_edition:'tts'}).error,'UNVERIFIED_RECITATION');
  assert.equal(choice({scenes:[{...scene,voiceover:'not allowed'}]}).error,'UNVERIFIED_RECITATION');
  assert.equal(choice({verse_mode:'REFLECTION_ONLY'}).error,'VERSE_MODE_CONFLICT');
  const topic_ar='تأملات في أثر الصدق في العمل';
  const history={verses_14d:['2:186'],verses_30d:['2:186'],topics:[topic_ar]};
  assert.ok(check({today_primary_slot:script},history).repeated);
  const plain={verse_mode:'REFLECTION_ONLY',topic_ar,surah_ayah_ref:null,scenes:[{voiceover:'نص'}]};
  assert.equal(verseChoice(ch,plain,parse).ref,null);
  assert.ok(check({today_primary_slot:plain},history).reasons.some(r=>r.startsWith('REPEATED_TOPIC_14D')));
  const empty={prepare:()=>({bind:()=>({all:async()=>({results:[]})})})};
  for (const channel of ['p2tech_yt','other']) {
    assert.equal(versePolicy(channel),'DISABLED');
    assert.equal(verseChoice(channel,{scenes:[]},parse).mode,'DISABLED');
    assert.doesNotMatch(await writerContext(empty,channel,'2026-12-19',history),/verse|surah|ayah|آية/i);
    assert.ok(check({today_primary_slot:plain},{...history,verse_policy:'DISABLED'}).repeated);
  }
});
