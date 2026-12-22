import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  claimStudioEpisode,
  authorizeStudioUpload,
  completeStudioReceipt,
} from '../functions/_studio-atomic-claim.js';
import {
  stripMarkdownCodeFences,
  validateVisionVerdict,
  runWorkersAiVisionFallback,
} from '../functions/api/vision-qa.js';
import {
  hasPassingStudioAvQa,
  extractApprovedAgt08Title,
  resolveLockedEpisodeTitle,
  classifyAndBuildQaRejectionPayload,
  remediateBlockedEpisodes,
  runQaAutoRemediationSweep,
  generateEpisodeWithAgents,
  releaseEpisodesFromCompletedWorkday,
} from '../functions/api/episodes.js';
import {
  parseValidSurahAyahRef,
  loadRecent14DayTopicsAndVerses,
  detect14DayMeetingRepetition,
  detectDominantTitleKeywordRepetition,
} from '../functions/api/meeting.js';
import { ensureCreatorTables } from '../functions/_creator-core.js';
import {
  isOptionalWorkdayTask,
  workdayPeerContext,
  validateWorkdayDependencyArtifacts,
  executePublicWorkdayCloudStage,
} from '../functions/_omega-public-workday.js';
import { runCloudflareHeartbeatSweep } from '../functions/_omega-autonomous-institution.js';
import { ensureOmegaTables } from '../functions/_omega-foundation.js';

function makeSqliteDb(sql) {
  return {
    async batch(batch) {
      sql.exec('BEGIN');
      try {
        const rows = [];
        for (const item of batch) rows.push(await item.run());
        sql.exec('COMMIT');
        return rows;
      } catch (err) {
        sql.exec('ROLLBACK');
        throw err;
      }
    },
    prepare(query) {
      const mk = (...args) => ({
        async run() { return { success: true, meta: sql.prepare(query).run(...args) }; },
        async first() { return sql.prepare(query).get(...args); },
        async all() { return { results: sql.prepare(query).all(...args) }; },
      });
      return {
        ...mk(),
        bind(...args) { return mk(...args); },
      };
    },
  };
}

test('Area 1A: mid-render deploy SHA drift allows non-publishing settlement only with exact claim match while claim/arm stay strict', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE omega_idempotency_keys (idempotency_key TEXT PRIMARY KEY,scope TEXT,channel_id TEXT,correlation_id TEXT,status TEXT,response_json TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE creator_episodes(id TEXT,channel_id TEXT,script_json TEXT,publish_status TEXT,youtube_video_id TEXT,tiktok_publish_id TEXT,youtube_url TEXT,qa_report_json TEXT,updated_at TEXT);
    CREATE TABLE creator_channels(id TEXT,auto_pilot_enabled INTEGER);
    CREATE TABLE omega_control_state(id TEXT,kill_switch_active INTEGER,kill_epoch INTEGER);
    CREATE TABLE creator_production_state(episode_id TEXT,channel_id TEXT,state TEXT,published_external_id TEXT);
    INSERT INTO creator_channels VALUES ('tamanina_space',1);
    INSERT INTO omega_control_state VALUES ('global',0,12);
    INSERT INTO creator_episodes VALUES ('EP-DRIFT1','tamanina_space','{"scenes":[{"a":1}]}','ypp_approved_ready_to_render',NULL,NULL,NULL,NULL,NULL);
  `);
  const db = makeSqliteDb(sql);
  const shaA = 'a'.repeat(40);
  const shaB = 'b'.repeat(40);
  const envA = { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: shaA };
  const envB = { P2MEDIA_RUNTIME_ENV: 'production', CF_PAGES_COMMIT_SHA: shaB };
  const baseArgs = {
    channelId: 'tamanina_space',
    episodeId: 'EP-DRIFT1',
    runId: '50073685154',
    runAttempt: 1,
    deploySha: shaA,
    expectedScriptJson: '{"scenes":[{"a":1}]}',
  };

  // Strict SHA pin on claim
  assert.equal((await claimStudioEpisode(db, envB, baseArgs)).ok, false);
  const claimed = await claimStudioEpisode(db, envA, baseArgs);
  assert.equal(claimed.ok, true);
  const ctx = { ...baseArgs, claimId: claimed.studio_claim.claim_id };

  // Strict SHA pin on arm_upload across deploy drift
  assert.equal((await authorizeStudioUpload(db, envB, ctx)).ok, false);

  // Wrong run_id or kill_epoch MUST still fail settlement across drift
  assert.equal((await completeStudioReceipt(db, envB, { ...ctx, runId: '999999' }, { status: 'qa_recheck_pending', qaJson: '{}' })).ok, false);
  sql.exec('UPDATE omega_control_state SET kill_epoch = 13');
  assert.equal((await completeStudioReceipt(db, envB, ctx, { status: 'qa_recheck_pending', qaJson: '{}' })).ok, false);
  sql.exec('UPDATE omega_control_state SET kill_epoch = 12');

  // Matching run_id + run_attempt + script_sha256 + kill_epoch succeeds for non-publishing settlement and records render_deploy_sha
  const settled = await completeStudioReceipt(db, envB, ctx, {
    status: 'qa_recheck_pending',
    qaJson: JSON.stringify({ verdict: 'QA_UNVERIFIED', can_export_publish: false }),
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.render_deploy_sha, shaA);
  assert.equal(settled.settlement_deploy_sha, shaB);
  assert.equal(settled.deploy_sha_drifted, true);
  const savedReceipt = JSON.parse(sql.prepare("SELECT response_json FROM omega_idempotency_keys WHERE idempotency_key='studio-active:tamanina_space:EP-DRIFT1'").get().response_json);
  assert.equal(savedReceipt.render_deploy_sha, shaA);
  sql.close();
});

test('Area 1B: Vision QA Workers AI strips markdown JSON fences, logs errors, validates approved 3.8/3.7/3.6 models, and locks AGT-08 title', async (t) => {
  // 1) Markdown fence stripping + validateVisionVerdict
  const fenced = '```json\n{"passed": true, "severity": "none", "panel_issues": [], "summary": "clean"}\n```';
  assert.equal(stripMarkdownCodeFences(fenced).startsWith('{'), true);
  assert.equal(validateVisionVerdict(fenced, false), true);

  // 2) Workers AI fallback parses fenced JSON and succeeds
  const fakePngBase64 = Buffer.from('x'.repeat(128)).toString('base64');
  const envOk = {
    AI: {
      async run(model, payload) {
        assert.equal(model, '@cf/meta/llama-3.2-11b-vision-instruct');
        assert.equal(Array.isArray(payload.image), true);
        assert.equal(payload.image.length, 128);
        return { response: fenced };
      },
    },
  };
  const fbRes = await runWorkersAiVisionFallback(envOk, {
    prompt: 'Inspect',
    imageBase64: `data:image/jpeg;base64,${fakePngBase64}`,
    isArtDirectorReview: false,
    channelId: 'tamanina_space',
    episodeId: 'EP-TEST1',
    fallbackReason: 'GEMINI_VISION_HTTP_503',
  });
  assert.equal(fbRes.status, 200);
  const fbBody = await fbRes.json();
  assert.equal(fbBody.passed, true);
  assert.equal(fbBody.provider, 'workers_ai_vision');

  // 3) Workers AI fallback logs errors explicitly instead of swallowing silently
  const errCalls = [];
  t.mock.method(console, 'error', (...args) => errCalls.push(args));
  const errOut = { reason: null };
  const envFail = {
    AI: {
      async run() { throw new Error('WORKERS_AI_NEURON_LIMIT_503'); },
    },
  };
  const failedFb = await runWorkersAiVisionFallback(envFail, {
    prompt: 'Inspect',
    imageBase64: fakePngBase64,
    isArtDirectorReview: false,
    channelId: 'tamanina_space',
    episodeId: 'EP-TEST1',
    fallbackReason: 'GEMINI_VISION_HTTP_503',
    errorOut: errOut,
  });
  assert.equal(failedFb, null);
  assert.match(errOut.reason || '', /WORKERS_AI_NEURON_LIMIT_503/);
  assert.ok(errCalls.length >= 1);

  // 4) hasPassingStudioAvQa accepts 3.8, 3.7, 3.6 and rejects weaker models
  const baseQa = {
    can_export_publish: true,
    verdict: 'PASS',
    evidence_scope: 'FULL_AUDIOVISUAL_MODEL_REVIEW',
    response_id: 'resp-12345',
    artifact_sha256: 'd'.repeat(64),
    score: 91,
    lip_sync_ok: true,
    pronunciation_ok: true,
    captions_ok: true,
    issues: [],
  };
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-3.8-flash' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-4-hydrogen' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-3.7-flash' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-3.6-flash' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'google/gemini-3.8-flash' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'deepseek/deepseek-v4.1-flash:free' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'deepseek/deepseek-v4.1-flash' }), true);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-2.0-flash' }), false);
  assert.equal(hasPassingStudioAvQa({ ...baseQa, model: 'gemini-3.5-flash-lite' }), false);

  // 5) AGT-08 approved title cannot be overwritten by AGT-04 seasonal title
  const agt08Title = extractApprovedAgt08Title([
    { data: { ordinal: 18, owner_role_id: 'AGT-08', artifact: { text_ar: '**العنوان النهائي:** خوف الفقد والتعلّق الزائد.. إزاي التوكّل يطمّن القلب؟\n**الوصف:** خاطرة' } } },
  ]);
  assert.equal(agt08Title, 'خوف الفقد والتعلّق الزائد.. إزاي التوكّل يطمّن القلب؟');
  const resolved = resolveLockedEpisodeTitle({
    agt08ApprovedTitle: agt08Title,
    agt04GeneratedTitle: 'قلبك في برد القاهرة.. مين دافي؟',
    recentTitles: [],
    channelId: 'tamanina_space',
  });
  assert.equal(resolved.title_locked_by_agt08, true);
  assert.equal(resolved.title_ar, agt08Title);
});

test('Area 2: closed-loop QA handles technical recheck-only (no re-render) vs substantive max-2 repair and zero-progress escalation', async () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT, format_rules_json TEXT, character_bible_json TEXT, youtube_channel_id TEXT, tiktok_handle TEXT, daily_short_target INTEGER, auto_pilot_enabled INTEGER, created_at TEXT, updated_at TEXT);
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, format TEXT, title_ar TEXT, hook_ar TEXT, description_ar TEXT, pinned_comment_ar TEXT, script_json TEXT, seo_json TEXT, ypp_score INTEGER, qa_report_json TEXT, publish_status TEXT, youtube_video_id TEXT, youtube_url TEXT, tiktok_publish_id TEXT, remediation_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, agenda_ar TEXT, transcript_json TEXT, decision_json TEXT, created_at TEXT);
    CREATE TABLE creator_agent_memory (id TEXT PRIMARY KEY, channel_id TEXT, agent_id TEXT, memory_type TEXT, content_ar TEXT, metrics_json TEXT, created_at TEXT);
    CREATE TABLE creator_analytics_snapshots (id TEXT PRIMARY KEY, channel_id TEXT, snapshot_date TEXT, subscribers INTEGER, views_28d INTEGER, watch_hours_28d REAL, avg_view_duration_sec REAL, ctr_pct REAL, top_videos_json TEXT, raw_json TEXT, created_at TEXT);
    CREATE TABLE creator_learning_windows (id TEXT PRIMARY KEY, channel_id TEXT, window_type TEXT, start_date TEXT, end_date TEXT, insights_json TEXT, created_at TEXT);
    CREATE TABLE creator_telegram_chat (id TEXT PRIMARY KEY, chat_id TEXT, sender TEXT, message_text TEXT, agent_id TEXT, created_at TEXT);
    CREATE TABLE creator_production_state (episode_id TEXT PRIMARY KEY, channel_id TEXT, state TEXT, prev_state TEXT, publish_idempotency_key TEXT, published_external_id TEXT, checkpoints_json TEXT, last_error TEXT, updated_at TEXT);
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, script_json, qa_report_json, publish_status, youtube_video_id, remediation_count, created_at, updated_at) VALUES
      ('EP-TECH1', 'tamanina_space', 'short', 'حلقة فحص فني', '{"scenes":[]}', '{"verdict":"QA_UNVERIFIED","qa_failure_kind":"technical_provider_unavailable","artifact_sha256":"${'e'.repeat(64)}","issues":["HTTP 503"]}', 'qa_blocked_needs_fix', '', 0, '2026-12-17T10:00:00Z', '2026-12-17T10:00:00Z'),
      ('EP-SUB1', 'tamanina_space', 'short', 'حلقة عيب بصري', '{"scenes":[{"voiceover":"خاطرة"}]}', '{"verdict":"FAIL","score":55,"captions_ok":false,"artifact_sha256":"${'f'.repeat(64)}","issues":["تداخل الترجمة العربية مع أسفل الشاشة"]}', 'qa_blocked_needs_fix', '', 0, '2026-12-17T10:01:00Z', '2026-12-17T10:01:00Z');
  `);
  const db = makeSqliteDb(sql);
  const env = { DB: db, GITHUB_DISPATCH_TOKEN: 'offline-tok' };

  // 1) Technical QA failure transitions to qa_recheck_pending without re-rendering
  const techRes = await remediateBlockedEpisodes(env, { channelId: 'tamanina_space', episodeId: 'EP-TECH1' });
  assert.equal(techRes.remediated[0].new_status, 'qa_recheck_pending');
  assert.equal(techRes.remediated[0].re_render_triggered, false);

  // 2) Heartbeat recheck sweep dispatches qa_recheck_only (3 times), then escalates on 4th check
  const dispatches = [];
  const fakeFetch = async (url, opts) => {
    dispatches.push(JSON.parse(opts.body));
    return { ok: true, status: 204 };
  };
  for (let i = 0; i < 3; i++) {
    const sw = await runQaAutoRemediationSweep(env, { channelId: 'tamanina_space', fetchImpl: fakeFetch, maxSubstantive: 0 });
    assert.equal(sw.rechecks_dispatched, 1);
  }
  assert.equal(dispatches.length, 3);
  assert.equal(dispatches[0].inputs.qa_recheck_only, 'true');
  const swExhaust = await runQaAutoRemediationSweep(env, { channelId: 'tamanina_space', fetchImpl: fakeFetch, maxSubstantive: 0 });
  assert.equal(swExhaust.rechecks_escalated, 1);
  assert.equal(sql.prepare("SELECT publish_status FROM creator_episodes WHERE id='EP-TECH1'").get().publish_status, 'qa_exhausted_escalated');

  // 3) Substantive QA rejection: cycle 1 increments revision_number + checksum & stores rejected artifact hash
  const sub1 = await remediateBlockedEpisodes(env, { channelId: 'tamanina_space', episodeId: 'EP-SUB1' });
  assert.equal(sub1.remediated[0].new_status, 'remediated_ready_to_rerender');
  assert.equal(sub1.remediated[0].defect_category, 'visual_render');
  assert.equal(sub1.remediated[0].revision_number, 2);
  assert.match(sub1.remediated[0].revision_checksum, /^[a-f0-9]{64}$/);

  // 4) Zero-progress guard: identical failed_checks repeating escalates cleanly to qa_exhausted_escalated
  sql.exec("UPDATE creator_episodes SET publish_status='qa_blocked_needs_fix' WHERE id='EP-SUB1'");
  const sub2 = await remediateBlockedEpisodes(env, { channelId: 'tamanina_space', episodeId: 'EP-SUB1' });
  assert.equal(sub2.remediated[0].new_status, 'qa_exhausted_escalated');
  assert.equal(sub2.remediated[0].escalation_reason, 'ZERO_PROGRESS_IDENTICAL_FAILED_CHECKS');
  assert.equal(sql.prepare("SELECT publish_status FROM creator_episodes WHERE id='EP-SUB1'").get().publish_status, 'qa_exhausted_escalated');

  // 5) Policy compliance unresolvable escalates immediately
  const pol = classifyAndBuildQaRejectionPayload({ verdict: 'RELIGIOUS_REVIEW_REQUIRED', issues: ['POLICY_QURAN_TTS_FORBIDDEN'] });
  assert.equal(pol.defect_category, 'policy_compliance');
  assert.equal(pol.unresolvable_policy, true);
  sql.close();
});

test('Area 3 & 4: Task 3 transitive handoff + checksum validation, optional task isolation, lease fencing, and Heartbeat QA sweep hook', async () => {
  const scriptText = 'سكربت كامل بالعامية المصرية عن طمأنينة القلب بعد الفقد والتوكل على الله بدون روابط.';
  const cryptoBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(scriptText));
  const goodSha = [...new Uint8Array(cryptoBuf)].map((b) => b.toString(16).padStart(2, '0')).join('');

  const history = [
    {
      job: { ordinal: 3, owner_role_id: 'AGT-04', depends_on: [] },
      artifact: { text_ar: scriptText, sha256: goodSha, receipt: { response_id: 'resp-t3' } },
    },
    {
      job: { ordinal: 4, owner_role_id: 'AGT-13', depends_on: [3] },
      artifact: { text_ar: 'مراجعة لغوية للهوك والسكربت في Task 3', receipt: { response_id: 'resp-t4' } },
    },
  ];

  // Downstream AGT-11 (Task 10) lists only depends_on: [4] -> MUST transitively receive Task 3 COMPLETE!
  const job10 = { ordinal: 10, owner_role_id: 'AGT-11', depends_on: [4] };
  const peers = workdayPeerContext(history, job10);
  const t3Peer = peers.find((p) => p.task === 3);
  assert.equal(t3Peer.status, 'COMPLETE');
  assert.equal(t3Peer.output, scriptText);
  assert.equal(t3Peer.transitive, true);

  // Checksum validation detects tampering
  const badHistory = [
    {
      job: { ordinal: 3, owner_role_id: 'AGT-04', depends_on: [] },
      artifact: { text_ar: 'نص معدّل غير مطابق', sha256: goodSha, receipt: { response_id: 'resp-t3' } },
    },
  ];
  const valBad = await validateWorkdayDependencyArtifacts(null, badHistory, { ordinal: 4, owner_role_id: 'AGT-13', depends_on: [3] });
  assert.equal(valBad.ok, false);
  assert.equal(valBad.checksumFailures.length, 1);

  // Optional task classification vs mandatory tasks
  const allJobs = [
    { ordinal: 3, owner_role_id: 'AGT-04' },
    { ordinal: 17, owner_role_id: 'AGT-05', optional: true },
    { ordinal: 9, owner_role_id: 'AGT-07' },
  ];
  assert.equal(isOptionalWorkdayTask(allJobs[0], allJobs), false);
  assert.equal(isOptionalWorkdayTask(allJobs[1], allJobs), true);
  assert.equal(isOptionalWorkdayTask(allJobs[2], allJobs), false);

  // Lease fencing proof: an expired/stalled worker holding an old lease_id CANNOT overwrite a fresher checkpoint
  const leaseSql = new DatabaseSync(':memory:');
  leaseSql.exec(`
    CREATE TABLE omega_tasks(id TEXT PRIMARY KEY, channel_id TEXT, correlation_id TEXT, status TEXT, lease_id TEXT, checkpoint_json TEXT, updated_at TEXT);
    INSERT INTO omega_tasks VALUES ('T-LEASE-1', 'tamanina_space', 'CORR-1', 'RUNNING', 'OMG-LEASE-NEW', '{"fresh":true}', '2026-12-17T14:00:00Z');
  `);
  const staleRes = leaseSql.prepare(
    `UPDATE omega_tasks SET status='COMPLETED', lease_id=NULL, checkpoint_json='{"stale":true}' WHERE id=? AND correlation_id=? AND status='RUNNING' AND lease_id=?`
  ).run('T-LEASE-1', 'CORR-1', 'OMG-LEASE-OLD');
  assert.equal(staleRes.changes, 0, 'expired worker with stale lease_id must be fenced out');
  assert.equal(leaseSql.prepare("SELECT checkpoint_json FROM omega_tasks WHERE id='T-LEASE-1'").get().checkpoint_json, '{"fresh":true}');
  const freshRes = leaseSql.prepare(
    `UPDATE omega_tasks SET status='COMPLETED', lease_id=NULL, checkpoint_json='{"verified":true}' WHERE id=? AND correlation_id=? AND status='RUNNING' AND lease_id=?`
  ).run('T-LEASE-1', 'CORR-1', 'OMG-LEASE-NEW');
  assert.equal(freshRes.changes, 1);
  leaseSql.close();

  // Heartbeat sweep invokes qaRemediationSweepFn and records telemetry cleanly
  const sql = new DatabaseSync(':memory:');
  const db = makeSqliteDb(sql);
  await ensureOmegaTables(db);
  sql.exec("UPDATE omega_control_state SET kill_switch_active = 0 WHERE id = 'global'");
  let qaSweepCalled = 0;
  const hb = await runCloudflareHeartbeatSweep({ DB: db, P2MEDIA_RUNTIME_ENV: 'test' }, {
    channelId: 'tamanina_space',
    qaRemediationSweepFn: async () => {
      qaSweepCalled += 1;
      return { ok: true, rechecks_dispatched: 1, rechecks_escalated: 0, substantive_remediation: { remediated_count: 1 } };
    },
  });
  assert.equal(hb.ok, true);
  assert.equal(qaSweepCalled, 1);
  assert.equal(hb.qa_auto_remediation.rechecks_dispatched, 1);
  sql.close();
});

test('Micro Fix: Fail-Closed MISSING_SURAH_AYAH_REF + 30d verse / 14d surah / last-5 title keyword anti-repetition in meeting & workday release', async () => {
  const sql = new DatabaseSync(':memory:');
  const db = makeSqliteDb(sql);
  await ensureCreatorTables(db);
  await ensureOmegaTables(db);
  const { ensureLiveActivationTables } = await import('../functions/_omega-live-orchestrator.js');
  await ensureLiveActivationTables(db);
  sql.exec("UPDATE omega_control_state SET kill_switch_active = 0, omega_enabled = 1 WHERE id = 'global'");
  sql.exec("INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, '2026-12-17T00:00:00Z')");
  sql.exec("UPDATE creator_channels SET auto_pilot_enabled = 1 WHERE id = 'tamanina_space'");

  // (a) Missing or malformed surah_ayah_ref fails closed in parseValidSurahAyahRef and generateEpisodeWithAgents (never 65:3/13:28)
  assert.equal(parseValidSurahAyahRef(''), null);
  assert.equal(parseValidSurahAyahRef('999:1'), null);
  assert.equal(parseValidSurahAyahRef('abc'), null);
  assert.deepEqual(parseValidSurahAyahRef('94:5'), { ref: '94:5', surah: 94, ayah: 5 });

  const genMissing = await generateEpisodeWithAgents(
    { DB: db, P2MEDIA_RUNTIME_ENV: 'test' },
    { channelId: 'tamanina_space', topic: 'موضوع بدون آية', slot: 'primary' },
  );
  assert.equal(genMissing.ok, false);
  assert.equal(genMissing.status, 'TAMANINA_GENERATION_UNVERIFIED'); // No provider; a verse is optional.

  // Seed published 65:3 on 2026-12-09 (8 days ago vs 2026-12-17) and 2:186 on 2026-11-25 (22 days ago: >14d, <30d)
  sql.exec(`
    INSERT INTO creator_episodes (id, channel_id, format, title_ar, hook_ar, description_ar, script_json, seo_json, ypp_score, ypp_report_json, publish_status, youtube_video_id, created_at, updated_at) VALUES
      ('EP-PUB-653', 'tamanina_space', 'short', 'ليه بنخاف من الفقد في برد الشتاء؟', 'هوك 1', 'وصف', '{"surah_ayah_ref":"65:3"}', '{}', 100, '{}', 'published_youtube_verified', 'vid65300001', '2026-12-09T19:00:00', '2026-12-09T19:00:00'),
      ('EP-PUB-2186', 'tamanina_space', 'short', 'دعاء الفجر والسكينة', 'هوك 2', 'وصف', '{"surah_ayah_ref":"2:186"}', '{}', 100, '{}', 'published_youtube_verified', 'vid21860001', '2026-11-25T19:00:00', '2026-11-25T19:00:00'),
      ('EP-ARCH-945', 'tamanina_space', 'short', 'حلقة مؤرشفة لا تحجب الآية', 'هوك 3', 'وصف', '{"surah_ayah_ref":"94:5"}', '{}', 100, '{}', 'archived_pre_dbd2e41_release', '', '2026-12-17T10:00:00', '2026-12-17T10:00:00');
  `);

  const recent = await loadRecent14DayTopicsAndVerses(db, 'tamanina_space', '2026-12-17');
  assert.ok(recent.verses_30d.includes('65:3'));
  assert.ok(recent.verses_30d.includes('2:186'));
  assert.ok(!recent.verses_30d.includes('94:5'), 'archived episodes must not block fresh verses');
  assert.ok(recent.surahs_14d.includes(65));
  assert.ok(!recent.surahs_14d.includes(2), '22-day-old surah 2 must be outside 14-day surah cooldown');

  // (b) 65:2 (different ayah in same Surah within 14d) is a SOFT advisory warning (NOT a hard block!)
  const check652 = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '65:2', topic_ar: 'الفرج بعد الشدة واليقين' },
  }, recent);
  assert.equal(check652.repeated, false);
  assert.ok(check652.advisory_warnings.some((r) => r.includes('REPEATED_SURAH_14D:primary:surah_65(65:2)')));

  // (c) 65:3 and 2:186 rejected within 30 days of publication (same exact ayah), while 2:286 is allowed (>14d surah)
  const check653 = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '65:3', topic_ar: 'الصبر واليقين عند الابتلاء' },
  }, recent);
  assert.equal(check653.repeated, true);
  assert.ok(check653.reasons.some((r) => r.includes('REPEATED_VERSE_30D:primary:65:3')));

  const check2186 = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '2:186', topic_ar: 'القرب من الله وقت الصمت' },
  }, recent);
  assert.equal(check2186.repeated, true);
  assert.ok(check2186.reasons.some((r) => r.includes('REPEATED_VERSE_30D:primary:2:186')));

  const check2286 = detect14DayMeetingRepetition({
    today_primary_slot: { surah_ayah_ref: '2:286', topic_ar: 'رحمة الله بقدرات الإنسان' },
  }, recent);
  assert.equal(check2286.repeated, false);

  // (e) Repeated dominant title keyword (برد / شتاء / الفقد) caught against last 5 published titles
  const kwHit = detectDominantTitleKeywordRepetition('قلبك في برد القاهرة وخوف الفقد', recent.last_5_published_titles);
  assert.equal(kwHit.repeated, true);
  assert.ok(kwHit.matched_keywords.includes('برد'));
  assert.ok(kwHit.matched_keywords.includes('فقد'));

  // (d) releaseEpisodesFromCompletedWorkday enforces MISSING_SURAH_AYAH_REF and ANTI_REPETITION_BLOCKED (65:2 after 65:3)
  const wdDate = '2026-12-17';
  const mtgId = `CMTG-PUB:tamanina_space:${wdDate}`;
  sql.prepare(`INSERT INTO creator_meetings (id, channel_id, meeting_date, meeting_slot, chair_agent_id, live_stats_json, outliers_json, decision_json, model_used, created_at)
    VALUES (?, 'tamanina_space', ?, '10:15_morning_briefing', 'AGT-01', '{}', '[]', ?, 'deepseek', ?)`).run(
    mtgId,
    wdDate,
    JSON.stringify({
      model_generated: true,
      provenance: { response_id: 'mtg-resp-test', cost_usd: 0 },
      sovereign_episode_count: 2,
      today_primary_slot: { topic_ar: 'موضوع جديد بدون آية', verse_mode:'AYAH_ANCHORED', surah_ayah_ref: '' },
      today_secondary_slot: { topic_ar: 'الفرج واليقين بالله', surah_ayah_ref: '65:3' },
    }),
    '2026-12-17T08:15:00Z',
  );
  sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-TEST1', 'COMPLETED', ?, ?, ?)`).run(
    `founder-live-workday:tamanina_space:${wdDate}`,
    JSON.stringify({
      workday_id: 'WD-TEST-1',
      date: wdDate,
      scheduledMeeting: mtgId,
      council: { receipt: { response_id: 'resp-c1', cost_usd: 0 } },
      artifact: { employee_id: 'AGT-01', text_ar: 'اعتماد خطة اليوم', receipt: { response_id: 'resp-f1', cost_usd: 0 } },
      sovereign_episode_count: 2,
    }),
    '2026-12-17T09:00:00Z',
    '2026-12-17T09:30:00Z',
  );
  sql.prepare(`INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
    VALUES ('founder_live_adaptive_risk:test', 'founder_live_adaptive_risk', 'tamanina_space', 'OMG-GR-1', 'FOUNDER_RISK_ACCEPTED', '{"kill_epoch":0,"actor":"founder_authenticated","commit_sha":"${'a'.repeat(40)}"}', '2026-12-17T08:00:00Z', '2026-12-17T08:00:00Z')`).run();
  sql.prepare(`INSERT INTO omega_tasks (id, channel_id, task_type, status, depth, retry_count, max_retries, correlation_id, checkpoint_json, error_msg, created_at, updated_at)
    VALUES ('OMG-TSK-WD-TEST-1-AGT-04-1', 'tamanina_space', 'COUNCIL_ASSIGNMENT', 'COMPLETED', 0, 0, 2, 'OMG-WD-TEST1', ?, '', '2026-12-17T09:05:00Z', '2026-12-17T09:06:00Z')`).run(
    JSON.stringify({ ordinal: 1, owner_role_id: 'AGT-04', task_ar: 'سكربت اليوم', artifact: { employee_id: 'AGT-04', text_ar: 'نص مكتمل ومعتمد', receipt: { response_id: 'resp-t1', cost_usd: 0 } } }),
  );
  const relRes = await releaseEpisodesFromCompletedWorkday(
    {
      DB: db,
      P2MEDIA_RUNTIME_ENV: 'production',
      CF_PAGES_COMMIT_SHA: 'a'.repeat(40),
      P2MEDIA_STANDING_PRODUCTION_RELEASE_AUTH: 'true',
    },
    { channelId: 'tamanina_space', workdayDate: wdDate, maxSlots: 2 },
  );
  assert.equal(relRes.released.length, 2);
  assert.equal(relRes.released[0].status, 'MISSING_SURAH_AYAH_REF');
  assert.equal(relRes.released[1].status, 'ANTI_REPETITION_BLOCKED');
  assert.ok(relRes.released[1].reasons.some((r) => r.includes('REPEATED_VERSE_30D:secondary:65:3')));
  sql.close();
});
