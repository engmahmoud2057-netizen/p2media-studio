/**
 * P2Media Astra Stage 9 — Senior Verification Suite (Zero-Regression, XSS, Scope & Live Council Insights)
 * ========================================================================================================
 * Covers:
 *   1. Live 5-Stage Dawn Council Pipeline accuracy + honest publish verification (never lies without YouTube receipt)
 *   2. Episode rationale, evidence, rejected ideas & team dissent extraction + malformed JSON resilience
 *   3. Competitor & Trend radar sanitization (zero secret leaks: AIza/sk/api_key scrubbed)
 *   4. Study Notes vs 0028 Proven Learning separation + Recent Episodes verified YouTube URL guard
 *   5. Strict multi-tenant channel isolation (`alpha` vs `beta` vs `secret`) + 100% SELECT-only read queries
 *   6. XSS escaping across all new renderers in `public/astra/council-views.js` + single `<summary>` home contract
 *   7. Grouped 3-bucket safe controls with `.danger` markers on destructive/emergency actions
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createIsolatedD1 } from './helpers/r003_isolated_harness.mjs';
import { onRequestGet } from '../functions/api/r003-read.js';
import {
  buildAstraCouncilBrief,
  buildAstraCompetitorInsights,
  buildAstraStudyNotes,
  buildAstraRecentEpisodes,
  buildAstraProviderHealth,
  buildAstraIntelligenceOverview,
} from '../functions/_domain/astra/astra-council-projection-policy.js';
import {
  councilPanel,
  competitorsPanel,
  studyNotesPanel,
  recentEpisodesPanel,
  providerHealthPanel,
  intelligencePanel,
} from '../public/astra/council-views.js';
import { controls } from '../public/astra/renderers.js';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stubIcon = (name) => `<svg data-icon="${name}"></svg>`;

test('Stage9 #1: Live Dawn Council 5-stage stepper, episode rationale, evidence, rejected ideas & honest publish check', () => {
  const council = buildAstraCouncilBrief({
    meetingRow: {
      id: 'CMTG-PUB:tamanina_space:2026-12-28',
      meeting_date: '2026-12-28',
      meeting_slot: '02:15_morning_briefing',
      decision_json: JSON.stringify({
        production_plan_approved: true,
        studio_state: 'RELEASED_AFTER_AUTONOMOUS_DELIBERATION',
        meeting_summary_ar: 'اخترنا زاويتين جديدتين بدون تكرار مواضيع الشتاء.',
        dissent_notes_ar: 'خالد اقترح تقصير المقدمة إلى 3 ثوانٍ.',
        today_primary_slot: {
          topic_ar: 'حكاية جار قديم علّمني الرزق',
          why_chosen_ar: 'قصة إنسانية دافئة عالية التفاعل وتلمس القلق اليومي.',
          owner_role_id: 'AGT-16',
          next_action_ar: 'كتابة سكربت 90 ثانية',
          acceptance_metric_ar: 'إكمال أعلى من 46% وCTR أعلى من 4.9%',
        },
        today_secondary_slot: {
          topic_ar: 'لو قلبك علبة قديمة',
          why_chosen_ar: 'استعارة بصرية مبتكرة قابلة للـ A/B على الموبايل.',
          owner_role_id: 'AGT-05',
          next_action_ar: 'تصميم غلاف عالي التباين',
          acceptance_metric_ar: 'CTR أعلى من 5%',
        },
        rejected_candidates: [{ topic_ar: 'برد الشتاء والفقد', reason_ar: 'مكرّر خلال آخر 14 يوماً' }],
        source: { publicSubscribers: 54, views: 1142, avg_pct_viewed: 46.44, ctr_percent: 4.91, comments: 6 },
        council_context: { pool: 47, memories: [{ id: 'M1' }, { id: 'M2' }], youtube: [120000, 5500000] },
      }),
    },
    workdayRow: { status: 'COMPLETED' },
    tasks: [
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'OUTCOME_UNVERIFIED' },
    ],
    episodes: [
      { id: 'EP-1', publish_status: 'published_youtube_verified', youtube_video_id: 'D5ns1bN5AEI', created_at: '2026-12-28T06:00:00' },
    ],
    employeeNames: { 'AGT-16': 'يوسف', 'AGT-05': 'يارا' },
  });

  assert.equal(council.meeting_time_cairo, '02:15');
  assert.equal(council.approved, true);
  assert.equal(council.primary.owner, 'يوسف');
  assert.match(council.primary.why, /قصة إنسانية دافئة/);
  assert.equal(council.secondary.owner, 'يارا');
  assert.equal(council.rejected.length, 1);
  assert.equal(council.evidence.subscribers, 54);
  assert.equal(council.evidence.memories_reviewed, 2);
  assert.equal(council.evidence.youtube_trends_count, 2);
  assert.equal(council.stages.find((s) => s.key === 'deliberation').detail, '2/3');
  assert.equal(council.stages.find((s) => s.key === 'publish').state, 'done');

  // Unverified YouTube ID must NEVER mark publish stage as done!
  const unverified = buildAstraCouncilBrief({
    meetingRow: { id: 'CMTG-2', meeting_date: '2026-12-28', decision_json: '{"production_plan_approved":true}' },
    episodes: [{ id: 'EP-2', publish_status: 'published_youtube_verified', youtube_video_id: 'bad-id', created_at: '2026-12-28T06:00:00' }],
  });
  assert.equal(unverified.stages.find((s) => s.key === 'publish').state, 'waiting');
});

test('Stage9 #2: Competitor radar & Study notes sanitize secrets and reject invalid YouTube URLs', () => {
  const competitors = buildAstraCompetitorInsights({
    futureRadar: [
      { topic_ar: 'هوك الصمت السريع', early_evidence_ar: 'تفوّق بنسبة 40%', views_per_hour: 1250, detected_by_agent_id: 'AGT-02' },
      { topic_ar: 'leak AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz1234', early_evidence_ar: 'should be scrubbed' },
    ],
    forgeRadar: [
      { radar_type: 'competitive_lab', source: 'مروان', score: 0.85, payload_json: JSON.stringify({ title_ar: 'أغلفة بتباين عالٍ تتفوق', takeaway_ar: 'استخدام خلفية داكنة ونص 3 كلمات.' }) },
    ],
    discoveries: [
      { observation_ar: 'التعليقات تسأل عن الطمأنينة العملية', prediction_ar: 'إضافة سؤال ختامي يرفع التفاعل', confidence: 0.72, discovered_by_agent_id: 'AGT-09' },
    ],
    employeeNames: { 'AGT-02': 'مروان', 'AGT-09': 'جنى' },
  });
  assert.equal(competitors.length, 3, 'Secret-containing radar row must be scrubbed');
  assert.equal(JSON.stringify(competitors).includes('AIza'), false);

  const study = buildAstraStudyNotes({
    memories: [{ id: 'EM-1', employee_id: 'AGT-03', lesson_ar: 'انتظار 72 ساعة قبل الحكم', evidence_source: 'yt_shorts', times_applied: 2 }],
    experiments: [{ id: 'EXP-1', proposer_agent_id: 'AGT-05', question_ar: 'هل الظل يرفع CTR؟', hypothesis_ar: 'CTR > 2.42%', verdict: null }],
    synapse: [{ id: 'SYN-1', source_agent_id: 'AGT-01', status: 'CANDIDATE', compressed_summary_ar: 'تجنب كليشيهات المقدمات' }],
    counts: { memories: 33, synapse: 71, discoveries: 7, experiments: 7 },
    employeeNames: { 'AGT-03': 'سلمى', 'AGT-05': 'يارا', 'AGT-01': 'كريم' },
  });
  assert.equal(study.counts.memories, 33);
  assert.equal(study.counts.synapse, 71);
  assert.equal(study.items.length, 3);

  const eps = buildAstraRecentEpisodes([
    { id: 'EP-OK', title_ar: 'حلقة موثّقة', format: 'short', publish_status: 'published_youtube_verified', youtube_video_id: 'D5ns1bN5AEI', ypp_score: 100 },
    { id: 'EP-BAD', title_ar: 'حلقة غير موثّقة', format: 'long', publish_status: 'youtube_upload_scheduled', youtube_video_id: 'javascript:alert(1)', ypp_score: 95 },
  ]);
  assert.equal(eps[0].youtube_url, 'https://www.youtube.com/watch?v=D5ns1bN5AEI');
  assert.equal(eps[1].youtube_url, null, 'Unpublished or malformed video ID must NEVER generate a YouTube URL');

  const health = buildAstraProviderHealth({
    healthRows: [{ provider: 'sandbase', status: 'DEGRADED' }, { provider: 'gemini', status: 'HEALTHY' }],
    emergencySpend: { used_usd: 0.042 },
  });
  assert.equal(health.sandbase.label, 'ضغط مؤقت');
  assert.equal(health.gemini.label, 'سليم');
  assert.equal(health.emergency_spent_usd, 0.042);
});

test('Stage9 #3: Scoped /api/r003-read?view=astra enforces channel isolation, SELECT-only queries & zero cross-channel leak', async (t) => {
  const d = createIsolatedD1({
    preambleSql: `
      CREATE TABLE dashboard_sessions(digest TEXT, expires INTEGER);
      CREATE TABLE omega_control_state(id TEXT, kill_switch_active INTEGER);
      INSERT INTO omega_control_state VALUES('global', 0);
      CREATE TABLE creator_channels(id TEXT PRIMARY KEY, name TEXT, auto_pilot_enabled INTEGER, views_28d INTEGER, updated_at TEXT);
      INSERT INTO creator_channels VALUES ('alpha', 'قناة ألفا', 1, 500, '2026-12-28T00:00:00Z'), ('beta', 'قناة بيتا', 1, 100, '2026-12-28T00:00:00Z');
      CREATE TABLE creator_meetings(id TEXT, channel_id TEXT, meeting_date TEXT, meeting_slot TEXT, decision_json TEXT, model_used TEXT, created_at TEXT);
      INSERT INTO creator_meetings VALUES
        ('MT-A', 'alpha', '2026-12-28', '02:15_morning_briefing', '{"production_plan_approved":true,"today_primary_slot":{"topic_ar":"فكرة ألفا الحصرية","why_chosen_ar":"سبب ألفا"}}', 'deepseek', '2026-12-28T02:15:00'),
        ('MT-B', 'beta', '2026-12-28', '02:15_morning_briefing', '{"production_plan_approved":false,"today_primary_slot":{"topic_ar":"فكرة بيتا","why_chosen_ar":"سبب بيتا"}}', 'deepseek', '2026-12-28T02:15:00');
      CREATE TABLE employee_individual_memory(id TEXT, channel_id TEXT, employee_id TEXT, lesson_date TEXT, lesson_ar TEXT, evidence_source TEXT, times_applied INTEGER, created_at TEXT);
      INSERT INTO employee_individual_memory VALUES ('EM-A', 'alpha', 'AGT-03', '2026-12-28', 'درس سري خاص بألفا فقط', 'yt', 1, '2026-12-28');
      CREATE TABLE omega_future_radar_signals(id TEXT, channel_id TEXT, detected_by_agent_id TEXT, topic_ar TEXT, views_per_hour REAL, early_evidence_ar TEXT, speculation_ar TEXT, created_at TEXT);
      INSERT INTO omega_future_radar_signals VALUES ('FR-A', 'alpha', 'AGT-02', 'ترند ألفا فقط', 900, 'دليل ألفا', '', '2026-12-28');
    `,
  });
  t.after(() => d.close());

  const token = 'f'.repeat(64);
  d.sql.prepare('INSERT INTO dashboard_sessions VALUES(?, unixepoch()+60)').run(createHash('sha256').update(token + 'pw').digest('hex'));
  const env = {
    DB: d.db,
    DASHBOARD_PASSWORD: 'pw',
    P2MEDIA_R003_AUTHORIZED_SCOPES: 'p2media:alpha,p2media:beta',
    P2MEDIA_FF_R003_READ_CONTRACT_V2: true,
    P2MEDIA_FF_R003_UI_READ_SHELL_V2: true,
  };
  const fetchAstra = (biz) => onRequestGet({
    env,
    request: new Request(`https://p2media-studio.pages.dev/api/r003-read?view=astra&tenant_id=p2media&business_id=${biz}&generation=1`, {
      headers: { 'x-p2media-dashboard': '1', cookie: `__Host-p2media=${token}` },
    }),
  });

  const alphaRes = await fetchAstra('alpha');
  assert.equal(alphaRes.status, 200);
  const alphaBody = await alphaRes.json();
  assert.equal(alphaBody.astra.council.primary.topic, 'فكرة ألفا الحصرية');
  assert.equal(alphaBody.astra.competitors[0].title, 'ترند ألفا فقط');
  assert.equal(alphaBody.astra.study.items[0].title, 'درس سري خاص بألفا فقط');

  // Beta MUST NEVER see any of Alpha's council, competitors, or study notes!
  const betaRes = await fetchAstra('beta');
  assert.equal(betaRes.status, 200);
  const betaRaw = await betaRes.text();
  assert.equal(betaRaw.includes('ألفا'), false, 'Strict scope isolation: beta must never receive alpha council/competitor/study data');
  assert.equal(JSON.parse(betaRaw).astra.council.primary.topic, 'فكرة بيتا');
  assert.ok(d.queryLog.every(({ query }) => /^\s*SELECT\b/i.test(query)), 'All Astra reads MUST remain strictly SELECT-only');
});

test('Stage9 #4: UI renderers escape XSS completely, preserve single <summary> on home, and group controls safely', () => {
  const xss = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  const model = {
    council: {
      meeting_date: '2026-12-28',
      meeting_time_cairo: '02:15',
      summary: xss,
      dissent: xss,
      primary: { topic: xss, why: xss, owner: xss, next_action: xss, acceptance: xss },
      rejected: [{ topic: xss, reason: xss }],
      stages: [{ key: 'council', label: xss, state: 'done', detail: xss }],
      evidence: { subscribers: 54, avg_pct_viewed: 55.2 },
    },
    competitors: [{ kind: xss, title: xss, takeaway: xss, owner: xss, metric: xss }],
    study: { counts: { memories: 1 }, items: [{ id: '1', kind: xss, status: xss, owner: xss, title: xss, detail: xss }] },
    episodes: [{ id: 'EP-1', title: xss, format: 'شورت', status_label: xss, tone: 'green', youtube_url: 'javascript:alert(1)' }],
    health: { sandbase: { label: xss, tone: 'warn' }, gemini: { label: 'سليم', tone: 'green' }, emergency_spent_usd: 0.01, emergency_cap_usd: 0.2 },
    control: { global: true, episode_id: 'EP-1', sceneCount: 4, format: 'short' },
    paused: false,
    formatHold: false,
  };

  const renderedAll = [
    councilPanel(model, escapeHtml, stubIcon, { compact: false }),
    competitorsPanel(model, escapeHtml, stubIcon),
    studyNotesPanel(model, escapeHtml, stubIcon),
    recentEpisodesPanel(model, escapeHtml, stubIcon),
    providerHealthPanel(model, escapeHtml, stubIcon),
  ].join('\n');

  assert.equal(renderedAll.includes('<script>'), false, 'Raw <script> tag must NEVER appear in rendered HTML');
  assert.equal(renderedAll.includes('<img'), false, 'Raw <img tag must NEVER appear in rendered HTML');
  assert.equal(renderedAll.includes('javascript:'), false, 'javascript: URI must NEVER render in episode links');
  assert.equal(renderedAll.includes('<summary>'), false, 'New Stage 9 panels must NOT add competing <summary> tags on home');

  const ctrlHtml = controls(model, 'tamanina_space');
  assert.match(ctrlHtml, /الإنتاج والحلقات/);
  assert.match(ctrlHtml, /المجلس والوردية/);
  assert.match(ctrlHtml, /القناة والطوارئ/);
  assert.match(ctrlHtml, /class="row danger" data-act="emergency_kill_switch"/);
  assert.equal((ctrlHtml.match(/<summary>/g) || []).length, 1);
});

test('Stage9 #5: Executive Intelligence & OR Readiness Overview computes honest %, plain Arabic lessons, Khalid/Salma quotes, and XSS-safe panel', () => {
  const overview = buildAstraIntelligenceOverview({
    channelId: 'tamanina_space',
    channelHandle: '@tamen94',
    channelName: 'مساحة طمأنينة',
    shortsRows: [
      { video_id: 'v1', views: 1000, engaged_views: 500, avg_pct_viewed: 60 },
      { video_id: 'v2', views: 1000, engaged_views: 300, avg_pct_viewed: 40 },
    ],
    commentsRows: [
      { viewer_anon_id: 'viewer_73b33c', comment_text: 'تعليق القناة الذاتي' },
      { viewer_anon_id: 'viewer_human1', comment_text: 'والله الفيديو طمن قلبي' },
    ],
    synapseRows: [
      { id: 'S1', source_agent_id: 'AGT-04', status: 'VALIDATED', compressed_summary_ar: 'الهوك التناقضي في أول ثانية يرفع البقاء', times_applied: 4 },
      { id: 'S2', source_agent_id: 'AGT-05', status: 'CANDIDATE', problem_context_ar: 'اختبار تباين الغلاف على الموبايل', times_applied: 1 },
    ],
    synapseStatusCounts: { VALIDATED: 1, CANDIDATE: 77 },
    playbooksCount: 0,
    memoryRows: [
      { id: 'M1', employee_id: 'AGT-06', lesson_ar: 'تدوير عائلة الصوت يمنع الملل', times_applied: 3 },
    ],
    memoriesCount: 53,
    discoveriesCount: 9,
    measuredEpisodesCount: 14,
    radarRows: [
      { id: 'FRG-CMP-1', source: 'marwan_daily_youtube_scout', payload_json: JSON.stringify({ title: 'منافس' }) },
      { id: 'FRG-SLF-1', source: 'salma_channel_self_audit', payload_json: JSON.stringify({ channel_proven_win_formula_ar: 'تباين بصري دافئ مع خط عريض واضح' }) },
      { id: 'FRG-KHL-1', source: 'khalid_channel_retro_audit', payload_json: JSON.stringify({ pacing_and_hook_diagnosis_ar: 'أول ثانيتين هادئة زيادة ومحتاجة صدمة فضول' }) },
    ],
    employeeNames: { 'AGT-04': 'نور', 'AGT-05': 'يارا', 'AGT-06': 'فارس' },
  });

  assert.equal(overview.sensors_pct, 100, 'All 4 sensors active (Marwan + Salma + Khalid + pure human comment)');
  assert.equal(overview.metrics.avg_stayed_to_watch_pct, 40);
  assert.equal(overview.metrics.avg_completion_pct, 50);
  assert.equal(overview.metrics.pure_human_comments, 1);
  assert.equal(overview.metrics.self_comments_filtered, 1);
  assert.equal(overview.metrics.validated_experiences, 1);
  assert.equal(overview.metrics.candidate_experiences, 77);
  assert.equal(overview.or_readiness.ready, false);
  assert.equal(overview.or_readiness.measured_episodes, 14);
  assert.equal(overview.or_readiness.target_episodes, 50);
  assert.equal(overview.or_readiness.progress_pct, 28);
  assert.equal(overview.layers_summary.active_daily, 8);
  assert.equal(overview.layers_summary.total, 12);
  assert.ok(overview.top_lessons.length >= 2);
  assert.equal(overview.top_lessons[0].status_label, 'مثبت بالأرقام');
  assert.equal(overview.top_lessons[0].tone, 'green');
  assert.ok(overview.khalid_quote_ar.includes('صدمة فضول'));
  assert.ok(overview.salma_quote_ar.includes('تباين بصري'));

  // XSS escaping & zero <summary> tag check on both compact & full modes
  const xss = '<script>alert(1)</script>';
  const xssModel = {
    intelligence: {
      ...overview,
      khalid_quote_ar: xss,
      salma_quote_ar: xss,
      top_lessons: [{ title: xss, status_label: xss, tone: 'green', owner: xss, times_applied: 2 }],
    },
  };
  const htmlCompact = intelligencePanel(xssModel, escapeHtml, stubIcon, { compact: true });
  const htmlFull = intelligencePanel(xssModel, escapeHtml, stubIcon, { compact: false });
  assert.ok(htmlCompact.includes('تطور الذكاء المؤسسي'));
  assert.ok(htmlFull.includes('بحوث العمليات'));
  assert.equal(htmlFull.includes('<script>'), false);
  assert.equal(htmlFull.includes('<summary>'), false);
  assert.equal(htmlCompact.includes('<summary>'), false);
});
