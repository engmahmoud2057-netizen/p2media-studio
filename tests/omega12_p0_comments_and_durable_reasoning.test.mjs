import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

import { ensureCreatorTables, extractJsonSafe } from '../functions/_creator-core.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';
import { ensureDualIntelligenceTables } from '../functions/_omega-dual-intelligence.js';
import { ensureAudienceIntelligenceTables, syncYouTubeAudienceComments } from '../functions/_audience-intelligence.js';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  EXECUTIVE_TOOL_REGISTRY,
  parseExecutiveModelResponse,
  runAutonomousExecutiveLoop,
} from '../functions/_omega-executive-tools.js';
import { handleHumanDirectorMessage, onRequestPost as telegramPost } from '../functions/api/telegram.js';

function makeD1() {
  const raw = new DatabaseSync(':memory:');
  const norm = (v) => (v === undefined ? null : v);
  return {
    raw,
    prepare(sql) {
      const bound = (...args) => {
        const clean = args.map(norm);
        return {
          async first() { return raw.prepare(sql).get(...clean) ?? null; },
          async all() { return { results: raw.prepare(sql).all(...clean) }; },
          async run() {
            const info = raw.prepare(sql).run(...clean);
            return { success: true, meta: { changes: Number(info?.changes || 0) } };
          },
        };
      };
      return { ...bound(), bind: bound };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function seedFullDb() {
  const db = makeD1();
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  await ensureDualIntelligenceTables(db);
  await ensureAudienceIntelligenceTables(db);
  for (const st of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { db.raw.exec(st.sql || st); } catch { /* idempotent */ }
  }
  db.raw.exec(`
    UPDATE creator_channels SET auto_pilot_enabled = 1, youtube_channel_id = 'UCoB5AoiEPpWCSI0IWZ9b3IA' WHERE id = 'tamanina_space';
    UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global';
  `);
  return db;
}

test('P0-1: syncYouTubeAudienceComments scans top-10 videos including older high-view 3Eh7mU9h5bc, paginates, deduplicates, uses API key fallback, reports errors, never replies, and feeds AGT-10 & AGT-16', async () => {
  const db = await seedFullDb();
  // Insert 5 published videos where 3Eh7mU9h5bc is oldest (#5 by created_at) but #1 by views & comments!
  db.raw.exec(`
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_report_json, publish_status, youtube_video_id, views_count, created_at, updated_at)
    VALUES
      ('EP-1', 'tamanina_space', 'short', 'فيديو 1', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', 'ZB1835Dyh_0', 271, '2026-12-10T19:17:01', '2026-12-10T19:17:01'),
      ('EP-2', 'tamanina_space', 'short', 'فيديو 2', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', 'r0Z_zW8ubws', 231, '2026-12-10T16:16:57', '2026-12-10T16:16:57'),
      ('EP-3', 'tamanina_space', 'short', 'فيديو 3', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', 'aH8tGwIqbtw', 474, '2026-12-10T10:49:38', '2026-12-10T10:49:38'),
      ('EP-4', 'tamanina_space', 'short', 'فيديو 4', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', 'Ph20Ze_irQw', 216, '2026-12-10T10:49:27', '2026-12-10T10:49:27'),
      ('EP-5', 'tamanina_space', 'short', 'عمرك سألت نفسك ليه قلبك مش بيهدى؟', 'هوك', 'وصف', '{}', '{}', '{}', 'published_youtube_verified', '3Eh7mU9h5bc', 1139, '2026-12-09T19:16:59', '2026-12-09T19:16:59');
    INSERT INTO yt_shorts_intelligence (id, channel_id, video_id, window_label, views, comments, avg_pct_viewed, source, evaluated_at)
    VALUES
      ('SI-1', 'tamanina_space', '3Eh7mU9h5bc', 'rolling_28d', 1137, 2, 46.61, 'yt_analytics_v2', '2026-12-16T22:47:38'),
      ('SI-2', 'tamanina_space', 'aH8tGwIqbtw', 'rolling_28d', 414, 1, 35.35, 'yt_analytics_v2', '2026-12-16T22:47:38');
  `);

  const requests = [];
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    requests.push({ method: init.method || 'GET', url: u });
    // Enforce strictly read-only (NEVER POST/reply to comments!)
    assert.equal(init.method || 'GET', 'GET', 'Comment sync MUST NEVER issue mutating HTTP requests');
    if (u.includes('allThreadsRelatedToChannelId')) {
      // Simulate channel-wide OAuth 403 -> API key returning empty items (forcing top-10 per-video scan!)
      if (!u.includes('key=yt-pub-key')) {
        return new Response(JSON.stringify({ error: { code: 403, errors: [{ reason: 'insufficientPermissions' }], message: 'Request had insufficient authentication scopes.' } }), { status: 403 });
      }
      return Response.json({ items: [] });
    }
    if (u.includes('videoId=3Eh7mU9h5bc')) {
      if (!u.includes('pageToken=P2')) {
        return Response.json({
          nextPageToken: 'P2',
          items: [{
            id: 'cmt-3eh-1',
            snippet: {
              videoId: '3Eh7mU9h5bc',
              topLevelComment: {
                snippet: {
                  authorDisplayName: 'Viewer One',
                  textOriginal: 'والله القلق بالليل والتفكير الزائد تاعبني جداً، ربنا يريح قلوبنا user@test.com',
                  likeCount: 12,
                  publishedAt: '2026-12-14T21:00:00Z',
                },
              },
            },
          }],
        });
      }
      return Response.json({
        items: [{
          id: 'cmt-3eh-2',
          snippet: {
            videoId: '3Eh7mU9h5bc',
            topLevelComment: {
              snippet: {
                authorDisplayName: 'Viewer Two',
                textOriginal: 'الصوت والتلاوة فيها طمأنينة وسكينة جميلة جداً',
                likeCount: 7,
                publishedAt: '2026-12-13T18:00:00Z',
              },
            },
          },
        }],
      });
    }
    if (u.includes('videoId=aH8tGwIqbtw')) {
      return Response.json({
        items: [{
          id: 'cmt-ah8-1',
          snippet: {
            videoId: 'aH8tGwIqbtw',
            topLevelComment: {
              snippet: {
                authorDisplayName: 'Viewer Three',
                textOriginal: 'محتاجين فيديوهات أكتر عن التعلق بالبشر والخوف من بكرة',
                likeCount: 5,
                publishedAt: '2026-12-15T09:00:00Z',
              },
            },
          },
        }],
      });
    }
    if (u.includes('videoId=Ph20Ze_irQw')) {
      return new Response(JSON.stringify({ error: { code: 403, errors: [{ reason: 'commentsDisabled' }], message: 'Comments disabled' } }), { status: 403 });
    }
    return Response.json({ items: [] });
  };

  const env = { DB: db, YOUTUBE_API_KEY: 'yt-pub-key' };
  const r1 = await syncYouTubeAudienceComments(env, {
    channelId: 'tamanina_space',
    accessToken: 'oauth-ro-token',
    youtubeChannelId: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
    maxVideos: 10,
    maxPagesPerVideo: 3,
    fetchImpl: mockFetch,
  });

  assert.equal(r1.ok, true);
  assert.equal(r1.status, 'COMMENTS_SYNCED');
  assert.equal(r1.video_ids_scanned[0], '3Eh7mU9h5bc', 'Highest-comments/views video 3Eh7mU9h5bc must be scanned first');
  assert.ok(r1.video_ids_scanned.includes('aH8tGwIqbtw'));
  assert.equal(r1.comments_inserted, 3);
  assert.equal(r1.comments_deduplicated, 0);
  assert.equal(r1.total_stored_comments, 3);
  assert.ok(r1.errors.some((e) => e.video_id === 'Ph20Ze_irQw' && e.reason === 'commentsDisabled'), 'Explicit error reporting must capture commentsDisabled');

  // Re-run incremental sync -> deduplicates all 3 comments (0 new inserts, stops paginating!)
  const r2 = await syncYouTubeAudienceComments(env, {
    channelId: 'tamanina_space',
    accessToken: 'oauth-ro-token',
    youtubeChannelId: 'UCoB5AoiEPpWCSI0IWZ9b3IA',
    maxVideos: 10,
    maxPagesPerVideo: 3,
    fetchImpl: mockFetch,
  });
  assert.equal(r2.comments_inserted, 0);
  assert.ok(r2.comments_deduplicated >= 2);
  assert.equal(r2.total_stored_comments, 3);

  // Verify AGT-10 (inspect_audience_comments) & AGT-16 (inspect_audience_psychology_agt16) retrieve real sanitized comment text!
  const agt10 = await EXECUTIVE_TOOL_REGISTRY.inspect_audience_comments.execute({ db, env, channelId: 'tamanina_space' }, { limit: 10 });
  assert.equal(agt10.ok, true);
  assert.equal(agt10.data.sample_size, 3);
  assert.equal(agt10.data.evidence_empty_no_claims_allowed, false);
  assert.ok(agt10.data.recent_comments.some((c) => c.video_id === '3Eh7mU9h5bc' && c.text.includes('القلق بالليل') && !c.text.includes('user@test.com')));

  const agt16 = await EXECUTIVE_TOOL_REGISTRY.inspect_audience_psychology_agt16.execute({ db, env, channelId: 'tamanina_space' }, { limit: 10 });
  assert.equal(agt16.ok, true);
  assert.equal(agt16.data.comments_sample_size, 3);
  assert.ok(agt16.data.top_pain_points.length >= 1, 'AGT-16 must detect real emotional pain points from actual comments');
  assert.ok(agt16.data.sample_comments.length === 3, 'AGT-16 must expose actual sanitized comment excerpts');
});

test('P0-2a: extractJsonSafe repairs multiline Arabic JSON; parseExecutiveModelResponse & synthesis-repair eliminate TOOLS_ONLY_SYNTHESIS_BLOCKED; P0 D1 trigger honored cleanly', async () => {
  const db = await seedFullDb();
  // Install the EXACT production P0 trigger to verify we honor it cleanly without bypassing it!
  db.raw.exec(`
    CREATE TRIGGER omega_p0_block_conversational_telegram_tasks
    BEFORE INSERT ON omega_tasks
    WHEN NEW.correlation_id GLOB 'OMG-TG-EX-*'
    BEGIN
      SELECT RAISE(ABORT, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
    END;
  `);

  // 1) Multiline Arabic JSON repair
  const rawMultiline = '```json\n{"intent":"DIRECT_ANSWER","answer":"السطر الأول\nالسطر الثاني من التحليل"}\n```';
  const parsedMulti = extractJsonSafe(rawMultiline);
  assert.equal(parsedMulti?.intent, 'DIRECT_ANSWER');
  assert.match(parsedMulti?.answer || '', /السطر الأول/);

  // 2) Final round USE_TOOL + answer coercion & plain prose recovery
  const coerced = parseExecutiveModelResponse('{"intent":"USE_TOOL","tool_calls":[],"answer":"النتائج الموثقة توضح أن القناة مستقرة والخطوة التالية جاهزة."}', { allowMoreTools: false, executedTools: [{ ok: true }] });
  assert.equal(coerced.parsed?.intent, 'DIRECT_ANSWER');

  // 3) Reproducing OMG-TRC-DA9AB584: model hits P0 trigger on create_durable_executive_task, then tries USE_TOOL on final round -> bounded repair succeeds cleanly!
  let taskToolCalls = 0;
  let modelRoundCalls = 0;
  const loopRes = await runAutonomousExecutiveLoop(db, { DB: db }, {
    basePrompt: 'يا طارق وزّع المهام وحلّل الوضع',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: 'OMG-TG-EX-1836D032:resume:1',
    founderAuthorized: true,
    maxToolRounds: 2,
    invokeModel: async (_prompt, { round, synthesisRepair }) => {
      modelRoundCalls += 1;
      if (round === 0) {
        return { calls: 1, text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'create_durable_executive_task', args: { owner_employee_id: 'AGT-16', objective_ar: 'تحليل التعليقات' } }] }) };
      }
      if (round === 1) {
        // Model attempts to call the blocked tool again -> loop MUST block duplicate calls to non_retryable tool and move cleanly to synthesis!
        return { calls: 1, text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'create_durable_executive_task', args: { owner_employee_id: 'AGT-16', objective_ar: 'محاولة ثانية' } }] }) };
      }
      if (!synthesisRepair) {
        // Simulate DeepSeek emitting tool-only JSON on final round (exact OMG-TRC-DA9AB584 bug!)
        return { calls: 1, text: JSON.stringify({ intent: 'USE_TOOL', tool_calls: [{ tool: 'list_executive_tasks', args: {} }] }) };
      }
      // Bounded synthesis-only repair succeeds cleanly!
      return { calls: 1, text: JSON.stringify({ intent: 'DIRECT_ANSWER', answer: 'تم فحص الصلاحيات: بوابة P0 تمنع الكتابة المباشرة في جدول المهام من المحادثة، وتم تفعيل تفويض المتخصصين عبر المسار المعتمد.' }) };
    },
  });

  // Only ONE actual attempt hit the P0 trigger (second was blocked cleanly by blockedNonRetryableTools!)
  const blockedHits = loopRes.executed_tools.filter((t) => t.tool === 'create_durable_executive_task');
  assert.equal(blockedHits.length, 1);
  assert.equal(blockedHits[0].error, 'P0_TELEGRAM_CONVERSATIONAL_WRITE_BLOCKED');
  assert.equal(blockedHits[0].blocked_by_safety_gate, true);
  assert.equal(blockedHits[0].non_retryable, true);
  assert.equal(loopRes.parsed?.intent, 'DIRECT_ANSWER');
  assert.match(loopRes.parsed?.answer || '', /بوابة P0/);
  assert.ok(modelRoundCalls >= 3);
  assert.equal(taskToolCalls, 0);
});

test('P0-2b: Complex delegated task persists durable checkpoint stages, survives interruption, resumes without repeating completed tools or specialist subtasks, and delivers verified outcome', async () => {
  const db = await seedFullDb();
  const sha = 'a'.repeat(40);
  const corr = 'OMG-TG-EX-DURABLE1';
  const chkId = 'OMG-CHK-DURA0001';

  db.raw.exec(`
    INSERT INTO omega_telegram_conversations (id, chat_id, channel_id, employee_id, sender_role, intent_type, message_text, correlation_id, created_at)
    VALUES ('TGC-DUR-1', '6065493331', 'tamanina_space', 'AGT-10', 'founder', 'incoming', 'يا طارق افحص التعليقات وفوّض يوسف AGT-16 لتحليلها ولخّص النتيجة', '${corr}', datetime('now'));
  `);

  const initialPayload = JSON.stringify({
    schema_version: 2,
    corr,
    channelId: 'tamanina_space',
    employee: 'AGT-10',
    sha,
    expires: Date.now() + 900000,
    founderExecutiveAuthorized: true,
    prompt: 'تحقيق متعمق مع تفويض المتخصصين',
    knowledge: [],
    memories: [],
    skills: [],
    modules: ['executive_tools'],
  });
  db.raw.prepare(`
    INSERT INTO omega_reasoning_checkpoints (id, idempotency_key, channel_id, employee_id, capability, status, prompt_hash, payload_json, correlation_id, attempts, last_error, created_at, updated_at)
    VALUES (?, ?, 'tamanina_space', 'AGT-10', 'private_telegram', 'TG_WAITING', 'hash1', ?, ?, 0, 'CLOUD_REASONING_REQUEST', datetime('now'), datetime('now'))
  `).run(chkId, `private:${corr}`, initialPayload, corr);

  let toolExecCount = 0;
  let specialistExecCount = 0;
  const checkpointsSaved = [];

  // Attempt 1: executes tool + delegates AGT-16 specialist subtask -> persists durable stages -> then synthesis hits transient 503!
  const attempt1 = await runAutonomousExecutiveLoop(db, { DB: db }, {
    basePrompt: 'يا طارق افحص التعليقات وفوّض يوسف AGT-16',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: `${corr}:resume:1`,
    founderAuthorized: true,
    maxToolRounds: 2,
    toolImplOverrides: {
      inspect_audience_comments: async () => {
        toolExecCount += 1;
        return { ok: true, data: { sample_size: 2, recent_comments: [{ video_id: '3Eh7mU9h5bc', text: 'القلق بالليل' }] }, summary_ar: 'تمت قراءة تعليقين حقيقيين.' };
      },
    },
    invokeSpecialist: async ({ targetEmployeeId }) => {
      specialistExecCount += 1;
      return {
        ok: true,
        answer_ar: `تحليل ${targetEmployeeId}: المشاهدون يعانون من القلق المسائي ويحتاجون طمأنينة عملية في أول 3 ثوانٍ.`,
        trace_id: 'OMG-TRC-SPEC-AGT16',
        response_id: 'resp-spec-16',
        model: 'deepseek/deepseek-v4.1-flash:free',
        provider: 'sandbase_deepseek_free',
      };
    },
    onStageCheckpoint: async (snap) => {
      checkpointsSaved.push(snap);
    },
    invokeModel: async (_prompt, { round }) => {
      if (round === 0) {
        return {
          calls: 1,
          text: JSON.stringify({
            intent: 'USE_TOOL',
            tool_calls: [
              { tool: 'inspect_audience_comments', args: {} },
              { tool: 'delegate_specialist_subtask', args: { target_employee_id: 'AGT-16', subtask_key: 'night_anxiety_comments', subtask_objective_ar: 'حلّل تعليقات القلق المسائي' } },
            ],
          }),
        };
      }
      // Simulate interruption / provider outage right after stage 1 completed!
      return { calls: 1, reason: 'SANDBASE_HTTP_503', text: null };
    },
  });

  assert.equal(attempt1.inference.reason, 'SANDBASE_HTTP_503');
  assert.equal(toolExecCount, 1);
  assert.equal(specialistExecCount, 1);
  assert.ok(checkpointsSaved.length >= 1, 'Intermediate stages MUST be checkpointed immediately before synthesis');
  const savedSnap = checkpointsSaved[checkpointsSaved.length - 1];
  assert.equal(savedSnap.executedTools.length, 2);
  assert.equal(savedSnap.completedSubtasks.length, 1);
  assert.equal(savedSnap.completedSubtasks[0].target_employee_id, 'AGT-16');

  // Attempt 2 (Resume from durable checkpoint with synthesisOnly / maxToolRounds=0):
  // MUST NOT re-execute inspect_audience_comments OR delegate_specialist_subtask!
  let sawSavedSubtaskInSynthesis = false;
  const attempt2 = await runAutonomousExecutiveLoop(db, { DB: db }, {
    basePrompt: 'يا طارق افحص التعليقات وفوّض يوسف AGT-16',
    channelId: 'tamanina_space',
    employeeId: 'AGT-10',
    correlationId: `${corr}:resume:2`,
    founderAuthorized: true,
    maxToolRounds: 0,
    initialTools: savedSnap.executedTools,
    initialSubtasks: savedSnap.completedSubtasks,
    toolImplOverrides: {
      inspect_audience_comments: async () => {
        toolExecCount += 1;
        throw new Error('Completed read tool MUST NOT execute a second time on resume!');
      },
    },
    invokeSpecialist: async () => {
      specialistExecCount += 1;
      throw new Error('Completed specialist subtask MUST NOT execute a second time on resume!');
    },
    invokeModel: async (prompt) => {
      sawSavedSubtaskInSynthesis = prompt.includes('OMG-TRC-SPEC-AGT16') && prompt.includes('القلق المسائي');
      return {
        calls: 1,
        text: JSON.stringify({
          intent: 'DIRECT_ANSWER',
          answer: 'بناءً على التعليقات الحقيقية وتحليل يوسف (AGT-16)، أبرز ألم هو القلق المسائي وسنركز عليه في افتتاحية أول 3 ثوانٍ.',
        }),
      };
    },
  });

  assert.equal(toolExecCount, 1, 'Completed tool must execute ONCE across interruption + resume');
  assert.equal(specialistExecCount, 1, 'Completed specialist subtask must execute ONCE across interruption + resume');
  assert.equal(sawSavedSubtaskInSynthesis, true, 'Resumed synthesis must receive persisted specialist evidence');
  assert.equal(attempt2.parsed?.intent, 'DIRECT_ANSWER');
  assert.match(attempt2.parsed?.answer || '', /القلق المسائي/);
});
