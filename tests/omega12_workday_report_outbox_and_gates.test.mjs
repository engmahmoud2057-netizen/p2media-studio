import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OMEGA_ADDITIVE_MIGRATION_STATEMENTS } from '../functions/_omega-migrations-bundle.js';
import {
  sanitizeWorkdayArtifactText,
  classifyWorkdayArtifactFailure,
  recoverMissingWorkdayReport,
} from '../functions/_omega-public-workday.js';
import {
  deliverInstitutionalTelegramReport,
  retryFailedProactiveOutbox,
} from '../functions/_omega-telegram-executive.js';
import {
  evaluateAutonomousWorkdayReleaseDecision,
  discoverLiveInstitutionalSignals,
} from '../functions/_omega-autonomous-institution.js';
import { diagnoseInstitutionalCognitiveFailures } from '../forge/intelligence/intelligence_lab.mjs';
import { classifyInFlightOperationalFailure } from '../functions/_omega-forge-core.js';

function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE creator_channels (id TEXT PRIMARY KEY, name TEXT, handle TEXT, niche_ar TEXT, youtube_channel_id TEXT, auto_pilot_enabled INTEGER DEFAULT 1, subscribers INTEGER DEFAULT 50, views_28d INTEGER DEFAULT 16970, avg_pct_viewed REAL DEFAULT 50.1, ctr_percent REAL DEFAULT 1.63, updated_at TEXT, character_bible_json TEXT DEFAULT '{}');
    CREATE TABLE creator_meetings (id TEXT PRIMARY KEY, channel_id TEXT, meeting_date TEXT, decision_json TEXT, model_used TEXT, created_at TEXT);
    CREATE TABLE creator_episodes (id TEXT PRIMARY KEY, channel_id TEXT, meeting_id TEXT, format TEXT DEFAULT 'short', dialect TEXT DEFAULT 'egyptian', title_ar TEXT, hook_ar TEXT, description_ar TEXT, script_json TEXT, seo_json TEXT, ypp_score INTEGER, ypp_verdict TEXT, ypp_report_json TEXT, publish_status TEXT, youtube_video_id TEXT DEFAULT '', remediation_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
    CREATE TABLE yt_shorts_intelligence (id TEXT PRIMARY KEY, channel_id TEXT, video_id TEXT, views INTEGER, avg_pct_viewed REAL, evaluated_at TEXT);
    CREATE TABLE yt_recent_comments (id TEXT PRIMARY KEY, channel_id TEXT, video_id TEXT, viewer_anon_id TEXT, comment_text TEXT, likes_count INTEGER DEFAULT 0, published_at TEXT);
  `);
  for (const mig of OMEGA_ADDITIVE_MIGRATION_STATEMENTS) {
    try { raw.exec(mig.sql); } catch { /* ignore idempotent duplicate index/alter */ }
  }
  const now = new Date().toISOString();
  raw.prepare(`INSERT INTO creator_channels (id, name, handle, niche_ar, youtube_channel_id, auto_pilot_enabled, updated_at) VALUES ('tamanina_space','مساحة طمأنينة','@TamaninaSpace','خواطر إيمانية','UCoB5AoiEPpWCSI0IWZ9b3IA',1,?)`).run(now);
  raw.prepare(`INSERT OR REPLACE INTO omega_control_state (id, omega_enabled, kill_switch_active, kill_epoch, global_llm_daily_cap, per_channel_llm_daily_cap, updated_at) VALUES ('global', 1, 0, 0, 10, 5, ?)`).run(now);
  raw.prepare(`INSERT OR REPLACE INTO omega_activation_state (id, operating_mode, p0_blockers_cleared, auto_protection_active, updated_at) VALUES ('global', 'LIVE_ADAPTIVE', 1, 0, ?)`).run(now);

  return {
    prepare(sql) {
      return {
        _params: [],
        bind(...args) { this._params = args; return this; },
        async first() { return raw.prepare(sql).get(...this._params) || null; },
        async all() { return { results: raw.prepare(sql).all(...this._params) || [] }; },
        async run() {
          const info = raw.prepare(sql).run(...this._params);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
      };
    },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

test('WDR-01 AGT-05 #17 root cause: redacts benign URLs in specialist deliverables while strictly blocking credentials and classifying failure subreasons', () => {
  const benignArtSpec = `تصميم ثمبنيل 1280x720 («اطمن… ربنا ماسكك») — تباين WCAG AAA وفق https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html وخط Amiri من https://fonts.google.com/specimen/Amiri.\n${'تفاصيل التصميم '.repeat(180)}`;
  const clean = sanitizeWorkdayArtifactText(benignArtSpec);
  assert.equal(clean.safe, true);
  assert.equal(clean.urls_redacted, 2);
  assert.equal(/https?:\/\//i.test(clean.text), false);
  assert.ok(clean.text.includes('[LINK_REDACTED]'));

  const bareUrlOnly = sanitizeWorkdayArtifactText('https://example.invalid');
  assert.equal(bareUrlOnly.safe, false);
  assert.equal(bareUrlOnly.reason, 'URL_ONLY_OR_INSUFFICIENT_CONTENT');

  const leakedSecret = sanitizeWorkdayArtifactText('مفتاح الاختبار AIzaSyD123456789012345678901234567890');
  assert.equal(leakedSecret.safe, false);
  assert.equal(leakedSecret.reason, 'CREDENTIAL_PATTERN_DETECTED');

  assert.equal(classifyWorkdayArtifactFailure({ readRequest: { tool_request: 'bad' }, selectedEvidence: null }), 'UNVERIFIED_TOOL_REQUEST');
  assert.equal(classifyWorkdayArtifactFailure({ receipt: null }), 'MISSING_RECEIPT');
  assert.equal(classifyWorkdayArtifactFailure({ receipt: { response_id: 'r1' }, validReview: false }), 'INVALID_REVIEW_JSON');
  assert.equal(classifyWorkdayArtifactFailure({ receipt: { response_id: 'r1' }, sanitized: { safe: false, reason: 'CREDENTIAL_PATTERN_DETECTED' } }), 'CREDENTIAL_PATTERN_DETECTED');
});

test('WDR-02 Durable institutional Telegram outbox: preserves full multi-chunk report, records tg_msg receipt, deduplicates, safely retries FAILED_RETRYABLE, and fails closed on DELIVERY_UNCONFIRMED', async () => {
  const db = makeDb();
  const env = { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true' };
  const longReport = `📋 تقرير شفافية المجلس التنفيذي — قناة طمأنينة (2026-12-17)\n${'تفاصيل المداولة المستقلة وإيصالات الفريق '.repeat(70)}`;
  assert.ok(longReport.length > 2500);

  let sendCalls = 0;
  let capturedText = '';
  const r1 = await deliverInstitutionalTelegramReport(db, env, {
    channelId: 'tamanina_space',
    category: 'workday_report',
    reportKey: 'workday_report:tamanina_space:2026-12-17:WD-ffc744a6-20261217',
    titleAr: 'تقرير شفافية المجلس والوردية — قناة طمأنينة (2026-12-17)',
    bodyAr: longReport,
    evidenceIds: ['WD-ffc744a6-20261217'],
    sendFn: async (text) => {
      sendCalls += 1;
      capturedText = text;
      return { ok: true, status: 'SENT_VERIFIED', message_id: 4242 };
    },
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.delivered, true);
  assert.equal(r1.deduplicated, false);
  assert.equal(r1.telegram_message_id, 4242);
  assert.equal(sendCalls, 1);
  assert.ok(capturedText.length > 2500, 'Institutional report must NOT be truncated to 900 chars');

  // 2nd call with same reportKey MUST deduplicate with ZERO extra Telegram sends
  const r2 = await deliverInstitutionalTelegramReport(db, env, {
    channelId: 'tamanina_space',
    category: 'workday_report',
    reportKey: 'workday_report:tamanina_space:2026-12-17:WD-ffc744a6-20261217',
    titleAr: 'تقرير شفافية المجلس والوردية — قناة طمأنينة (2026-12-17)',
    bodyAr: longReport,
    evidenceIds: ['WD-ffc744a6-20261217'],
    sendFn: async () => { sendCalls += 1; return { ok: true, message_id: 9999 }; },
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.deduplicated, true);
  assert.equal(r2.telegram_message_id, 4242);
  assert.equal(sendCalls, 1);

  // Retry-safe failure (HTTP 503 pre-send) -> FAILED_RETRYABLE -> recovered in-place via retryFailedProactiveOutbox
  const failRes = await deliverInstitutionalTelegramReport(db, env, {
    channelId: 'tamanina_space',
    category: 'studio_release_report',
    reportKey: 'studio_release_report:tamanina_space:2026-12-17:EP-1',
    titleAr: 'تحرير حلقات الاستوديو',
    bodyAr: 'تم تحرير الحلقة EP-1',
    evidenceIds: ['EP-1'],
    sendFn: async () => ({ ok: false, code: 'TELEGRAM_PROVIDER_REJECTED', provider_http_status: 503, chunks_sent: 0 }),
  });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.status, 'FAILED_RETRYABLE');
  assert.equal(failRes.retry_safe, true);

  const retried = await retryFailedProactiveOutbox(db, env, {
    channelId: 'tamanina_space',
    sendFn: async () => ({ ok: true, message_id: 4243 }),
  });
  assert.equal(retried.recovered_count, 1);
  assert.equal(retried.recovered[0].telegram_message_id, 4243);

  // Ambiguous transport timeout (retry_safe: false) -> DELIVERY_UNCONFIRMED -> NEVER blindly replayed
  let unconfirmedCalls = 0;
  const unconf1 = await deliverInstitutionalTelegramReport(db, env, {
    channelId: 'tamanina_space',
    category: 'council_report',
    reportKey: 'council_report:tamanina_space:2026-12-17:CMTG-1',
    titleAr: 'تقرير مجلس الصباح',
    bodyAr: 'ملخص المجلس الصباحي',
    evidenceIds: ['CMTG-1'],
    sendFn: async () => {
      unconfirmedCalls += 1;
      return { ok: false, code: 'TELEGRAM_TRANSPORT_UNCONFIRMED', retry_safe: false };
    },
  });
  assert.equal(unconf1.status, 'DELIVERY_UNCONFIRMED');
  assert.equal(unconf1.retry_safe, false);

  const unconf2 = await deliverInstitutionalTelegramReport(db, env, {
    channelId: 'tamanina_space',
    category: 'council_report',
    reportKey: 'council_report:tamanina_space:2026-12-17:CMTG-1',
    titleAr: 'تقرير مجلس الصباح',
    bodyAr: 'ملخص المجلس الصباحي',
    evidenceIds: ['CMTG-1'],
    sendFn: async () => { unconfirmedCalls += 1; return { ok: true, message_id: 7777 }; },
  });
  assert.equal(unconf2.status, 'DELIVERY_UNCONFIRMED');
  assert.equal(unconf2.deduplicated, true);
  assert.equal(unconfirmedCalls, 1, 'DELIVERY_UNCONFIRMED must NEVER be blindly replayed');
});

test('WDR-03 Mandatory review gate: episode release CANNOT bypass AGT-11 Arabic QA rejection or failed/unverified AGT-07/AGT-11/AGT-01 reviews', () => {
  // Exact Dec 17 AGT-11 #21 rejection text
  const qaReject = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: 'التعلق الزائد وخوف الفقد',
    workdayJson: {
      history: [
        {
          job: { ordinal: 21, owner_role_id: 'AGT-11', task_id: 'OMG-TSK-WD-ffc744a6-20261217-AGT-11-21' },
          artifact: { employee_id: 'AGT-11', text_ar: '**قرار بوابة QA — AGT-11: رفض نهائي للنسخة الحالية (إجرائي، قابل لإعادة التقديم عند اكتمال الأدلة). لا إنتاج ولا نشر.**' },
        },
      ],
    },
    completedTasks: [],
    allWorkdayTasks: [],
    recentTitles: [],
  });
  assert.equal(qaReject.decision, 'REJECT');
  assert.equal(qaReject.code, 'SPECIALIST_COMPLIANCE_VETO');
  assert.equal(qaReject.decided_by, 'AGT-11');

  // Exact Dec 17 AGT-07 #9 OUTCOME_UNVERIFIED (WORKER_RUNNER_LOST) with no later passing AGT-07 review
  const unverifiedAgt07 = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: 'طمأنينة القلب',
    workdayJson: {
      history: [
        {
          job: { ordinal: 9, owner_role_id: 'AGT-07', task_id: 'OMG-TSK-WD-ffc744a6-20261217-AGT-07-9' },
          worker_failure: { status: 'WORKER_RUNNER_LOST', outcome_unverified: true },
        },
      ],
    },
    completedTasks: [],
    allWorkdayTasks: [
      { id: 'OMG-TSK-WD-ffc744a6-20261217-AGT-07-9', status: 'OUTCOME_UNVERIFIED', data: { ordinal: 9, owner_role_id: 'AGT-07' } },
    ],
    recentTitles: [],
  });
  assert.equal(unverifiedAgt07.decision, 'REJECT');
  assert.equal(unverifiedAgt07.code, 'MANDATORY_REVIEW_FAILED_OR_UNVERIFIED');
  assert.equal(unverifiedAgt07.decided_by, 'AGT-07');

  // Once AGT-07 completes a later verified passing review (ordinal 15 > 9), release is eligible
  const supersededPass = evaluateAutonomousWorkdayReleaseDecision({
    slot: 'primary',
    proposedTopicAr: 'طمأنينة القلب',
    workdayJson: {
      history: [
        {
          job: { ordinal: 9, owner_role_id: 'AGT-07', task_id: 'T-9' },
          worker_failure: { status: 'WORKER_RUNNER_LOST', outcome_unverified: true },
        },
        {
          job: { ordinal: 15, owner_role_id: 'AGT-07', task_id: 'T-15' },
          artifact: { employee_id: 'AGT-07', text_ar: 'تمت مراجعة العنوان والضوابط الشرعية وYPP: سليم ومعتمد.' },
        },
      ],
    },
    completedTasks: [],
    allWorkdayTasks: [
      { id: 'T-9', status: 'OUTCOME_UNVERIFIED', data: { ordinal: 9, owner_role_id: 'AGT-07' } },
      { id: 'T-15', status: 'COMPLETED', data: { ordinal: 15, owner_role_id: 'AGT-07' } },
    ],
    recentTitles: [],
  });
  assert.equal(supersededPass.decision, 'APPROVE');
});

test('WDR-04 Autonomous detection & recovery: detects missing workday report + failed outbox rows across Signals/IntelligenceLab/ToolGapRadar, and recovers missing report idempotently once', async () => {
  const db = makeDb();
  const env = { DB: db, P2MEDIA_FF_OMEGA_ENABLED: 'true', P2MEDIA_FF_OMEGA_TELEGRAM_EXECUTIVE: 'true', CF_PAGES_COMMIT_SHA: 'a'.repeat(40) };
  const nowIso = new Date().toISOString();
  const wdDate = '2026-12-17';

  // Seed a PARTIAL Dec 17 workday with failed #9 AGT-07 & #17 AGT-05 + NO workday_report in outbox
  const wdJson = {
    workday_id: 'WD-fb81a444-20261217',
    origin_workday_id: 'WD-ffc744a6-20261217',
    date: wdDate,
    commit_sha: 'a'.repeat(40),
    agenda: [{ topic_ar: 'التعلّق الزائد وخوف الفقد' }],
    history: [
      { job: { ordinal: 9, owner_role_id: 'AGT-07', task_id: 'OMG-TSK-9' }, worker_failure: { status: 'WORKER_RUNNER_LOST', outcome_unverified: true } },
      { job: { ordinal: 17, owner_role_id: 'AGT-05', task_id: 'OMG-TSK-17' }, worker_failure: { status: 'WORKDAY_ARTIFACT_UNVERIFIED', failure_subreason: 'UNSANITIZED_URL_DETECTED', outcome_unverified: false } },
    ],
    job: { ordinal: 22, owner_role_id: 'AGT-01', task_id: 'OMG-TSK-22' },
    artifact: { employee_id: 'AGT-01', text_ar: 'قرار كريم الختامي', receipt: { response_id: 'r-22', trace_id: 'OMG-TRC-22', cost_usd: 0 } },
  };
  await db.prepare(
    `INSERT INTO omega_idempotency_keys (idempotency_key, scope, channel_id, correlation_id, status, response_json, created_at, updated_at)
     VALUES (?, 'founder_live_workday', 'tamanina_space', 'OMG-WD-TEST', 'PARTIAL', ?, ?, ?)`
  ).bind(`founder-live-workday:tamanina_space:${wdDate}`, JSON.stringify(wdJson), nowIso, nowIso).run();

  // Also seed 1 FAILED_RETRYABLE outbox row
  await db.prepare(
    `INSERT INTO omega_telegram_proactive_outbox (id, channel_id, category, priority, dedupe_hash, title_ar, body_ar, evidence_ids_json, status, retry_count, last_error, correlation_id, created_at)
     VALUES ('OMG-NOTIF-FAIL1', 'tamanina_space', 'studio_release_report', 'CRITICAL', 'hash-fail-1', 'تقرير فاشل', 'نص', '["EP-1"]', 'FAILED_RETRYABLE', 1, 'HTTP_503', 'OMG-CORR-1', ?)`
  ).bind(nowIso).run();

  const signals = await discoverLiveInstitutionalSignals(db, 'tamanina_space');
  const types = new Set(signals.map((s) => s.signal_type));
  assert.ok(types.has('report_delivery_failed'), 'Must autonomously detect failed outbox report delivery');
  assert.ok(types.has('missing_workday_report'), 'Must autonomously detect completed/partial workday missing its Telegram report');
  const missSig = signals.find((s) => s.signal_type === 'missing_workday_report');
  assert.equal(missSig.owner_employee_id, 'AGT-10');
  assert.equal(missSig.suggested_safe_action, 'RECOVER_MISSING_WORKDAY_REPORT');

  const labDiag = await diagnoseInstitutionalCognitiveFailures(db, { channelId: 'tamanina_space', lookbackHours: 24 });
  assert.ok(labDiag.recurring_reasoning_errors.some((e) => e.observed_outcome === 'REPORT_DELIVERY_FAILURE'));
  const gapClass = classifyInFlightOperationalFailure({ stage: 'ingestion', error_code: 'MISSING_WORKDAY_REPORT', error_message: 'report delivery missed' });
  assert.equal(gapClass.remedy_class, 'NEW_SOFTWARE_INVENTION');

  // Recover missing Dec 17 workday report ONCE -> verify honest failed-task transparency + deduplication on 2nd call
  let sentCount = 0;
  let sentBody = '';
  const rec1 = await recoverMissingWorkdayReport(env, {
    channelId: 'tamanina_space',
    workdayDate: wdDate,
    sendFn: async (txt) => {
      sentCount += 1;
      sentBody = txt;
      return { ok: true, message_id: 5511 };
    },
  });
  assert.equal(rec1.ok, true);
  assert.equal(rec1.status, 'WORKDAY_REPORT_RECOVERED');
  assert.equal(rec1.report_delivery.telegram_message_id, 5511);
  assert.equal(sentCount, 1);
  assert.ok(sentBody.includes('AGT-07') && sentBody.includes('AGT-05'), 'Recovered report must honestly list failed/unverified tasks');

  const rec2 = await recoverMissingWorkdayReport(env, {
    channelId: 'tamanina_space',
    workdayDate: wdDate,
    sendFn: async () => { sentCount += 1; return { ok: true, message_id: 9999 }; },
  });
  assert.equal(rec2.ok, true);
  assert.equal(rec2.status, 'WORKDAY_REPORT_ALREADY_RECORDED');
  assert.equal(rec2.report_delivery.deduplicated, true);
  assert.equal(sentCount, 1, 'Second recovery call MUST NOT send a duplicate Telegram message');
});
